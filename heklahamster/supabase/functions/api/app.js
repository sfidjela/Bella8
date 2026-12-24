// Heklahamster – serverfunksjonen «api». Tynn med vilje: reglene ligger i databasen (supabase/migrations).
// Her: hvem spør, hvor ofte, og filer. Samme kode kjører hos Supabase (index.ts) og lokalt (tools/lokal.mjs).

import { ekteBeskjed, tall, VippsFeil } from './vipps.js';

const MIME = { lyd: /^audio\/[\w.+-]+$/, video: /^video\/[\w.+-]+$/ };
const MAKS = { lyd: 10 * 1024 * 1024, video: 50 * 1024 * 1024 };
const BILDE = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

class Feil extends Error {
  constructor(status, kode, melding, felt = '', ekstra = {}) { super(melding); Object.assign(this, { status, kode, felt, ekstra }); }
}
// Bremsen trenger å kjenne igjen avsenderen, men ikke å vite hvem det er: bare et avtrykk av IP-adressen lagres, i to dager.
const spor = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].slice(0, 10).map((b) => b.toString(16).padStart(2, '0')).join('');
const svar = (data, status = 200, hoder = {}) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...hoder }
});
// Kodene databasen svarer med, og hva nettleseren skal få.
// Synlige tegn: «ø» og 🐹 teller som ett. Samme grense som i nettsidenes config.js.
const ORD_MAKS = 20;
const tegn = (t) => [...new Intl.Segmenter('nb', { granularity: 'grapheme' }).segment(String(t ?? '').trim())].length;
// Nålen kan bokstaver, tall og vanlige tegn. Samme regel som HH.stitchable i js/felles.js.
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\u200D\uFE0F\u20E3]/u;
const sjekkOrd = (inn) => {
  if (EMOJI.test(String(inn.brodering ?? ''))) throw new Feil(400, 'emoji', 'Nålen kan bokstaver, tall og tegn, men ikke emoji. Legg dem i hilsenen.', 'brodering');
  if (tegn(inn.brodering) > ORD_MAKS) throw new Feil(400, 'for_langt', `Det er plass til ${ORD_MAKS} tegn på magen.`, 'brodering');
};
const STATUS = { logg_inn: 401, ingen_tilgang: 403, finnes_ikke: 404, lenke: 404, pris_endret: 409, for_sent: 409, rekkefolge: 409, stengt: 409, i_bruk: 409, endret: 409, opptatt: 409, besvart: 409, alt_betalt: 409, refundert: 409, betaling: 503 };

/** sql: postgres.js. lager: filene. auth: passordene. epost: null til en avsender er koblet til.
 * vipps: null til nøklene er lagt inn. nokler: hvilke som er på plass. adresse: der Vipps når denne funksjonen utenfra.
 * @param {{ sql: any, lager: any, auth: any, epost?: ((m: any) => Promise<void>) | null, vipps?: any, nokler?: any, adresse?: string, senere?: (p: Promise<unknown>) => Promise<unknown> }} deler */
export function lagApp({ sql, lager, auth, epost = null, vipps = null, nokler = null, adresse = '', senere = (p) => p }) {
  const kall = async (rad) => { const r = await rad; return r[0]?.r ?? null; };
  // To som tar i de samme bestillingene samtidig, kan låse hverandre. Da stopper databasen den ene uten å endre noe, og den kan prøves på nytt.
  const igjen = (jobb) => jobb().catch((e) => { if (e.code !== '40P01') throw e; return jobb(); });
  const brems = async (ip, hva, maks, sekunder, melding = 'Det gikk litt fort. Vent et par minutter og prøv igjen.') => {
    const ok = await kall(sql`select hh.hit(${hva + ':' + ip}, ${maks}, ${sekunder}) as r`);
    if (!ok) throw new Feil(429, 'for_mange', melding);
  };
  // Et sted noen av oss har vært innlogget fra de siste dagene. Der teller ikke det andre har gjettet på e-posten, ellers kunne hvem som helst stengt oss ute.
  const huskSted = (ip) => sql`select hh.hit(${'kjent:' + ip}, 1, 86400)`;
  const kjentSted = (ip) => kall(sql`select exists (select 1 from hh.hits where key = ${'kjent:' + ip}) as r`);

  async function sendEpost() {
    if (!epost) return;
    for (const m of await kall(sql`select hh.mail_take() as r`) || []) {
      const feil = await epost(m).then(() => null, (e) => String(e?.message || e));
      await sql`select hh.mail_done(${m.id}::uuid, ${feil})`.catch((e) => console.error('epost', e.message));      // én som feiler, skal ikke stoppe de andre
    }
  }
  // Går det galt, prøver nattens rydding igjen: hh.tidy() finner alle filer ingen bestilling peker på.
  async function slettFiler(stier) { if (stier?.length) await lager.slett('hilsener', stier).catch((e) => console.error('filer', e.message)); }
  const medFil = async (h) => {
    if (h.mediePath) h.medieUrl = await lager.les('hilsener', h.mediePath, 2 * 3600);
    delete h.mediePath;
    return h;
  };

  // ---------- Betaling. En bestilling er betalt bare når vi selv har spurt Vipps. ----------
  /* uavklart: kunden kan ha godkjent et forsøk vi ikke har fått svar om. Da kan vi ikke love at ingenting er trukket. */
  const nede = (uavklart) => new Feil(503, 'vipps', 'Vi får ikke kontakt med Vipps akkurat nå. Bestillingen din er lagret' + (uavklart ? '. Godkjente du betalingen, er alt i orden, og du skal ikke betale en gang til. Hvis ikke, prøver du igjen om litt.' : ', og ingen penger er trukket. Prøv igjen om litt.'));
  async function sporVipps(ref) {
    let s;
    try { s = await vipps.hent(ref); } catch (e) { if (e.status === 404) await sql`select hh.payment_unknown(${ref})`; throw e; }
    const t = tall(s), status = await kall(sql`select hh.payment_seen(${ref}, ${sql.json(t)}) as r`);
    return { ...t, url: s.redirectUrl, status };
  }
  /* Adressen kunden skal til for å betale, eller null når den alt er betalt. */
  async function betal(nokkel) {
    const miljo = vipps?.miljo || '', a = await kall(sql`select hh.payment_open(${nokkel}, ${miljo}) as r`);
    if (a.betalt) return null;
    try {
      for (const f of a.apne) {      // står det et forsøk åpent, brukes det. Da kan ingen godkjenne to.
        const s = await sporVipps(f.ref);
        if (s.status === 'betalt') return null;
        if (s.state === 'CREATED' && f.fersk && f.url) return f.url;
      }
      const kode = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const n = await kall(sql`select hh.payment_new(${nokkel}, ${miljo}, ${kode}) as r`);
      const v = await vipps.opprett({ ref: n.ref, ore: n.ore, retur: n.retur, tekst: 'Heklahamster ' + n.nr });
      if (!/^https?:\/\//.test(v?.redirectUrl || '')) throw new VippsFeil('Vipps ga oss ingen betalingsside');
      await sql`select hh.payment_created(${n.ref}, ${v.redirectUrl})`;
      return v.redirectUrl;
    } catch (e) { if (!(e instanceof VippsFeil)) throw e; console.error('vipps', e.message); throw nede(a.apne.length > 0); }
  }
  /* Trekk eller slipp. Spør alltid først, så det som alt er gjort, ikke gjøres en gang til. */
  async function gjorJobb(j) {
    let s = await sporVipps(j.ref);
    const noter = async (r) => { if (!r?.aggregate) return; const t = tall(r); await sql`select hh.payment_seen(${j.ref}, ${sql.json(t)})`; s = t; };
    if (j.type === 'trekk') {
      if (s.trukket < j.ore) {
        if (s.reservert - s.sluppet < j.ore) throw new VippsFeil('Reservasjonen er borte hos Vipps', 400);
        if (!await kall(sql`select hh.job_ok(${j.id}::uuid) as r`)) return;
        await noter(await vipps.trekk(j.ref, j.ore));
      }
      if (s.trukket < j.ore) throw new VippsFeil('Vipps har ikke bekreftet trekket ennå');
      return;
    }
    if (s.trukket > s.tilbake) await noter(await vipps.tilbake(j.ref, s.trukket - s.tilbake));
    if (s.reservert - s.trukket - s.sluppet > 0) await noter(await vipps.slipp(j.ref));
    if (s.reservert - s.sluppet - s.tilbake > 0) throw new VippsFeil('Vipps har ikke bekreftet det ennå');
  }
  async function gjorJobber() {      // fem om gangen til det er tomt, men ikke mer enn 20 sekunder. Resten tas neste gang.
    const slutt = Date.now() + 20000; let n = 0, jobber;
    do {
      jobber = await kall(sql`select hh.jobs_take(${vipps.miljo}) as r`) || [];
      for (const j of jobber) {
        const feil = await gjorJobb(j).then(() => null, (e) => e?.message || String(e));
        if (feil) console.error('betaling', j.type, j.ref, feil);
        await sql`select hh.job_done(${j.id}::uuid, ${feil})`; n++;
      }
    } while (jobber.length && Date.now() < slutt);
    return n;
  }
  const kreverRydd = async (req) => {
    const n = req.headers.get('x-hh-rydd') || '';
    if (n.length < 20 || !await kall(sql`select (hh.setting('rydd') #>> '{}') = ${n} as r`)) throw new Feil(403, 'ingen_tilgang', 'Nei.');
  };

  const ruter = {
    // ---------- Nettsidene ----------
    'GET innhold': async ({ url }) => svar(await kall(sql`select hh.public_content(${url.searchParams.get('side') === 'frekk' ? 'frekk' : 'varm'}) as r`)),

    'POST opplasting': async ({ ip, inn }) => {
      await brems(ip, 'fil', 60, 600);
      const mime = String(inn.mime || '').split(';')[0].trim().toLowerCase(), type = inn.type === 'video' ? 'video' : 'lyd';
      if (!MIME[type].test(mime)) throw new Feil(400, 'filtype', type === 'lyd' ? 'Dette er ikke en lydfil. Prøv en annen.' : 'Dette er ikke en video. Prøv en annen.', 'hilsen');
      if (!(inn.storrelse > 0) || inn.storrelse > MAKS[type]) throw new Feil(400, 'for_stor', 'Filen er for stor.', 'hilsen');
      const sti = crypto.randomUUID() + '/' + crypto.randomUUID();
      const id = await kall(sql`insert into hh.uploads (path, kind) values (${sti}, ${type}) returning id as r`);
      return svar({ id, url: await lager.skriv('hilsener', sti), mime });
    },
    'POST bestilling': async ({ ip, inn }) => {
      // Romslig: en hel gjeng kan sitte på samme nett.
      await brems(ip, 'bestill', 60, 600, 'Det er mange som bestiller fra dette nettet akkurat nå. Vent ti minutter, eller bruk mobilnettet.');
      sjekkOrd(inn);
      const r = await kall(sql`select hh.place_order(${sql.json({ ...inn, betalingsmiljo: vipps?.miljo || '' })}) as r`);
      if (r.ubetalt) {
        const url = await betal(r.bestillingNokkel);
        if (url) return svar({ ...r, betal: url }, 201);
        delete r.ubetalt;
      }
      senere(sendEpost());
      return svar(r, 201);
    },
    'POST betaling/retur': async ({ ip, inn }) => {
      await brems(ip, 'les', 120, 600);
      const kode = String(inn.kode || ''), hent = () => kall(sql`select hh.payment_return(${kode}) as r`);
      let r = await hent(), status = 'venter';
      if (!r) throw new Feil(404, 'lenke', 'Lenken fra Vipps gjelder ikke lenger.');
      if (r.slutt) status = 'avbrutt';
      else if (!r.betalt && vipps) {
        status = await sporVipps(r.ref).then((s) => s.status, (e) => { if (!(e instanceof VippsFeil)) throw e; return 'venter'; });
        if (status === 'betalt') { r = await hent(); senere(sendEpost()); }
      }
      return svar(r.betalt ? { status: 'betalt', kvittering: r.kvittering } : { status, nokkel: r.nokkel, side: r.side });
    },
    'POST betaling/ny': async ({ ip, inn }) => {
      await brems(ip, 'betal', 20, 600);
      const url = await betal(String(inn.nokkel || ''));
      senere(sendEpost());
      return svar(url ? { betal: url } : { betalt: true });
    },
    /* Jobben hvert tiende minutt: spør om forsøk vi ikke har hørt noe om, og gjør det som står i utboksen. */
    'POST betaling/sjekk': async ({ req }) => {
      await kreverRydd(req);
      if (!vipps) return svar({ spurt: 0, gjort: 0 });      // da melder den seg ikke, og «I dag» sier fra
      await sql`insert into hh.settings (key, value) values ('betaling_jobb', to_jsonb(now())) on conflict (key) do update set value = excluded.value, updated_at = now()`;
      const refs = await kall(sql`select hh.payments_waiting(${vipps.miljo}) as r`);
      for (const ref of refs) await sporVipps(ref).catch((e) => console.error('vipps', ref, e.message));
      const gjort = await gjorJobber();
      await sendEpost();
      return svar({ spurt: refs.length, gjort });
    },

    // ---------- Ventelisten på døra. Svaret er likt enten adressen sto der fra før eller ikke. ----------
    'POST venteliste': async ({ ip, inn }) => { await brems(ip, 'vent', 30, 600); await sql`select hh.waitlist_join(${sql.json(inn)})`; return svar({ ok: true }); },
    'POST venteliste/bort': async ({ ip, inn }) => { await brems(ip, 'vent', 30, 600); await sql`select hh.waitlist_leave(${sql.json(inn)})`; return svar({ ok: true }); },

    // ---------- Mottakeren. Nøkkelen sendes i kroppen, aldri i adressen, så den ikke havner i logger. ----------
    'POST hilsen': async ({ ip, inn }) => {
      await brems(ip, 'les', 600, 600);
      const h = await kall(sql`select hh.open_greeting(${String(inn.nokkel || '')}) as r`);
      if (!h) throw new Feil(404, 'lenke', 'Vi fant ikke denne hilsenen.');
      return svar(await medFil(h));
    },
    'POST hilsen/meld': async ({ ip, inn }) => {
      await brems(ip, 'meld', 10, 600);
      if (!await kall(sql`select hh.report_greeting(${String(inn.nokkel || '')}, ${String(inn.grunn || '')}) as r`)) throw new Feil(404, 'lenke', 'Vi fant ikke denne hilsenen.');
      return svar({ ok: true });
    },
    'POST adresse': async ({ ip, inn }) => {
      await brems(ip, 'les', 600, 600);
      const r = await kall(sql`select hh.address_request(${String(inn.nokkel || '')}) as r`);
      if (!r) throw new Feil(404, 'lenke', 'Denne lenken virker ikke.');
      return svar(r);
    },
    'POST adresse/lagre': async ({ ip, inn }) => {
      await brems(ip, 'skriv', 30, 600);
      await kall(sql`select hh.save_address(${String(inn.nokkel || '')}, ${sql.json(inn)}) as r`);
      return svar({ ok: true });
    },

    // ---------- Kjøperen ----------
    'POST min': async ({ ip, inn }) => {
      await brems(ip, 'les', 600, 600);
      const nokkel = String(inn.nokkel || ''), hent = () => kall(sql`select hh.buyer_view(${nokkel}) as r`);
      let r = await hent();
      if (!r) throw new Feil(404, 'lenke', 'Vi fant ikke bestillingen.');
      const apne = r.betaling?.status === 'ubetalt' ? await kall(sql`select hh.payment_refs(${nokkel}) as r`) : [];
      if (apne.length) {      // kunden kan ha godkjent uten at vi har hørt det. Vipps svarer 404 når forsøket aldri kom frem.
        const svarte = await Promise.all(apne.map((ref) => vipps ? sporVipps(ref).then(() => true, (e) => { if (!(e instanceof VippsFeil)) throw e; return e.status === 404; }) : false));
        r = await hent();
        if (r.betaling.status === 'ubetalt' && svarte.includes(false)) r.betaling.status = 'uavklart'; else senere(sendEpost());
      }
      return svar(r);
    },
    'POST min/endre': async ({ ip, inn }) => {
      await brems(ip, 'skriv', 30, 600);      // basen løfter dette til 300 (hh.hit), for et helt verksted svarer gjerne fra det samme nettet
      const { nokkel, ...endring } = inn;
      sjekkOrd(endring);
      const r = await igjen(() => kall(sql`select hh.buyer_change(${String(nokkel || '')}, ${sql.json(endring)}) as r`));
      senere(sendEpost());
      return svar(r);
    },

    // ---------- Inn og ut av verkstedet ----------
    'POST inn': async ({ ip, inn }) => {
      const e = String(inn.epost || '').trim().toLowerCase(), hvem = await spor(e), vent = 'Det ble for mange forsøk. Vent et kvarter, eller be en av eierne om en ny lenke under «Folk».';
      await brems(ip + hvem, 'inn', 15, 900, vent);      // per person og sted, så kolleger på samme nett ikke stenger hverandre ute
      await brems(ip, 'inn-sted', 60, 900, vent);
      if (!await kjentSted(ip)) await brems(hvem, 'inn-epost', 20, 900, vent);
      const kjent = await kall(sql`select hh.login_name(${e}) as r`);
      const bruker = await auth.sjekk(e, String(inn.passord || ''));
      if (!kjent || bruker !== kjent) throw new Feil(401, 'feil_passord', 'E-posten eller passordet stemmer ikke.');
      return start(bruker, ip);
    },
    'POST ut': async ({ okt }) => { await sql`select hh.session_end(${okt})`; return svar({ ok: true }, 200, { 'x-hh-okt': 'slett' }); },
    'GET meg': async ({ ip, okt }) => {
      const r = okt && await kall(sql`select hh.me(${okt}) as r`);
      if (!r) throw new Feil(401, 'logg_inn', 'Logg inn for å fortsette.');
      await huskSted(ip);
      return svar({ ...r, epostGaarSelv: !!epost }, 200, { 'x-hh-okt': okt });      // kaken varer i 30 dager fra sist den ble brukt, akkurat som økta
    },
    'POST invitasjon': async ({ ip, inn }) => {
      await brems(ip, 'inv', 20, 900);
      return svar(await kall(sql`select hh.invite_check(${String(inn.kode || '')}) as r`));
    },
    'POST invitasjon/bruk': async ({ ip, inn }) => {
      await brems(ip, 'inv', 20, 900);
      const kode = String(inn.kode || ''), passord = String(inn.passord || '');
      if (passord.length < 10) throw new Feil(400, 'mangler', 'Passordet må ha minst ti tegn. Tre–fire ord etter hverandre er fint.', 'passord');
      if (passord.length > 72) throw new Feil(400, 'for_langt', 'Passordet kan ha høyst 72 tegn.', 'passord');
      const b = await kall(sql`select hh.invite_begin(${kode}, ${String(inn.epost || '')}) as r`);
      if (b.bruker) await auth.nyttPassord(b.bruker, passord);
      else b.bruker = await auth.opprett(b.epost, passord);
      await kall(sql`select hh.invite_finish(${kode}, ${b.bruker}::uuid, ${String(inn.navn || '')}, ${b.epost}) as r`);
      return start(b.bruker, ip);
    },

    'POST rydd': async ({ req }) => {
      await kreverRydd(req);
      const r = await kall(sql`select hh.tidy() as r`);
      if (vipps) r.slettFiler.push(...(await kall(sql`select hh.payment_tidy() as r`)).slettFiler);
      await slettFiler(r.slettFiler);
      await sendEpost();
      return svar({ slettet: r.slettFiler.length });
    }
  };

  async function start(bruker, ip) {
    await huskSted(ip);
    const okt = await kall(sql`select hh.session_start(${bruker}::uuid) as r`);
    return svar({ ...await kall(sql`select hh.me(${okt}) as r`), epostGaarSelv: !!epost }, 200, { 'x-hh-okt': okt });
  }

  /* Beskjed fra Vipps. Ingen dør her, bare signaturen. Vi stoler ikke på innholdet: det er bare en grunn til å spørre. */
  async function beskjed(req) {
    const h = req.headers;
    if (!vipps || Number(h.get('content-length') || 0) > 20000) throw new Feil(404, 'finnes_ikke', 'Finnes ikke.');
    await brems(await spor('vipps' + (h.get('x-forwarded-for') || '').split(',')[0]), 'vipps', 300, 600);
    const kropp = await req.text(), k = await kall(sql`select hh.hook_get() as r`);
    if (kropp.length > 20000 || !k || k.miljo !== vipps.miljo || !await ekteBeskjed({ hoder: h, kropp, url: k.url, hemmelighet: k.hemmelighet })) throw new Feil(401, 'signatur', 'Nei.');
    let ref = ''; try { ref = String(JSON.parse(kropp).reference || ''); } catch { /* tom */ }
    if (/^[\w-]{8,64}$/.test(ref) && await kall(sql`select exists (select 1 from hh.payments where ref = ${ref}) as r`)) senere(sporVipps(ref).then(sendEpost));
    return svar({ ok: true });
  }

  /* «Koble til Vipps»: henter tilgangsnøkkel, og melder oss på beskjedene. Gamle påmeldinger til samme adresse tas bort. */
  async function koble() {
    try {
      await vipps.prov();
      const url = adresse + 'vipps', gamle = (await vipps.beskjeder()).filter((b) => b.url === url);
      const ny = await vipps.meldPa(url).catch(async (e) => {      // er det fullt hos Vipps, må de gamle bort først
        if (!gamle.length || !e.fast) throw e;
        for (const b of gamle.splice(0)) await vipps.meldAv(b.id);
        return vipps.meldPa(url);
      });
      await sql`select hh.hook_save(${vipps.miljo}, ${vipps.msn}, ${ny.id}, ${url}, ${ny.secret})`;
      for (const b of gamle) await vipps.meldAv(b.id).catch(() => {});
    } catch (e) {
      if (!(e instanceof VippsFeil)) throw e;
      throw new Feil(502, 'vipps', e.status === 401 || e.status === 403 ? 'Vipps kjenner ikke igjen nøklene. Se at alle fire er fra samme salgssted, og at de hører til ' + (vipps.miljo === 'test' ? 'testmiljøet.' : 'drift, ikke test.') : 'Det gikk ikke å koble til. ' + e.message + '.');
    }
  }
  async function betaling(handling, { okt, inn }) {
    const server = { klar: !!vipps, miljo: nokler?.miljo || 'test', miljoGyldig: nokler?.gyldig !== false, nokler: nokler?.har || {}, msn: vipps?.msn || '', epost: !!epost };
    const be = (h) => kall(sql`select hh.payment_admin(${okt}, ${h}, ${sql.json(inn)}, ${sql.json(server)}) as r`);
    let r = await be(handling);
    if (handling === 'betaling_koble') { await koble(); r = await be('betaling'); }
    if (['betaling_tilbake', 'betaling_igjen'].includes(handling) && vipps) { await gjorJobber(); r = await be('betaling_ordre'); }
    return svar(r);
  }

  async function verksted(handling, { okt, inn }) {
    if (/^betaling(_|$)/.test(handling)) return betaling(handling, { okt, inn });
    if (handling === 'bilde') {        // plass til et nytt bilde i den åpne bøtta
      const meg = okt && await kall(sql`select hh.me(${okt}) as r`);
      if (!meg) throw new Feil(401, 'logg_inn', 'Du er logget ut. Logg inn igjen.');
      const ende = BILDE[inn.mime];
      if (!ende) throw new Feil(400, 'filtype', 'Bruk et vanlig bilde (JPG, PNG eller WebP).', 'bilde');
      const sti = new Date().toISOString().slice(0, 7) + '/' + crypto.randomUUID() + '.' + ende;
      return svar({ path: sti, url: await lager.skriv('bilder', sti), bilde: '/bilder/' + sti });
    }
    if (handling === 'venteliste') return svar(await kall(sql`select hh.a_venteliste(${okt}, ${sql.json(inn)}) as r`));
    if (handling === 'ordre_endre') sjekkOrd(inn);
    const r = await igjen(() => kall(sql`select hh.admin_by_session(${okt}, ${handling}, ${sql.json(inn)}) as r`));
    if (handling === 'innstillinger') r.epostGaarSelv = !!epost;
    if (r?.mediePath !== undefined) return svar(await medFil(r));
    if (r?.slettFiler) { await slettFiler(r.slettFiler); delete r.slettFiler; }
    if (['steg', 'avbestill', 'melding_ny'].includes(handling)) senere(sendEpost());
    return svar(r);
  }

  return async function app(req) {
    const url = new URL(req.url), sti = url.pathname.replace(/^.*?\/api\//, '').replace(/\/+$/, '');
    try {
      if (sti === 'vipps' && req.method === 'POST') return await beskjed(req);
      const rydd = sti === 'rydd' || sti === 'betaling/sjekk';      // jobbene har sin egen nøkkel
      if (!rydd && !await kall(sql`select hh.door_ok(${req.headers.get('x-hh-dor') || ''}) as r`)) throw new Feil(403, 'ingen_tilgang', 'Bruk nettsiden.');
      let inn = {};
      if (req.method === 'POST') {
        const tekst = await req.text();
        if (tekst.length > 65536) throw new Feil(413, 'for_stor', 'Det var for mye på én gang.');
        try { inn = tekst ? JSON.parse(tekst) : {}; } catch { throw new Feil(400, 'ugyldig', 'Vi forsto ikke det nettsiden sendte. Last siden på nytt.'); }
        if (!inn || typeof inn !== 'object' || Array.isArray(inn)) throw new Feil(400, 'ugyldig', 'Vi forsto ikke det nettsiden sendte. Last siden på nytt.');
      }
      const k = { req, url, inn, ip: await spor(req.headers.get('x-hh-dor') + (req.headers.get('x-hh-ip') || '')), okt: req.headers.get('x-hh-okt') || '' };
      const m = sti.match(/^verksted\/([a-z_]+)$/);
      if (m && req.method === 'POST') return await verksted(m[1], k);
      const rute = ruter[req.method + ' ' + sti];
      if (!rute) throw new Feil(404, 'finnes_ikke', 'Finnes ikke.');
      return await rute(k);
    } catch (e) {
      if (e instanceof Feil) return svar({ feil: { kode: e.kode, melding: e.message, felt: e.felt } }, e.status);
      if (e?.code === 'P0001' && e.hint) return svar({ feil: { kode: e.hint, melding: e.message, felt: e.detail || '' } }, STATUS[e.hint] || 400);
      if (/^(22|23)/.test(e?.code || '')) { console.error(sti, e.code, e.message); return svar({ feil: { kode: 'ugyldig', melding: 'Noe av det som ble sendt var feil. Se over og prøv igjen.', felt: '' } }, 400); }
      console.error(sti, e?.code || '', e?.message || e);
      return svar({ feil: { kode: 'server', melding: 'Noe gikk galt hos oss. Det du har skrevet, er trygt. Prøv en gang til.', felt: '' } }, 500);
    }
  };
}

/* Filer og passord hos Supabase, med vanlige HTTP-kall. */
// De nye nøklene (sb_secret_…) skal bare stå i apikey. De gamle er JWT-er og må stå begge steder.
const hoder = (nokkel) => ({ apikey: nokkel, 'content-type': 'application/json', ...(nokkel.startsWith('sb_') ? {} : { authorization: 'Bearer ' + nokkel }) });
export function supabaseLager(base, nokkel, utad = base) {
  const h = hoder(nokkel);
  const sti = (s) => s.split('/').map(encodeURIComponent).join('/');
  const be = async (vei, metode, kropp) => {
    const r = await fetch(base + '/storage/v1' + vei, { method: metode, headers: h, body: JSON.stringify(kropp || {}) });
    if (!r.ok) throw new Error('lager ' + metode + ' ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return r.json();
  };
  return {
    skriv: async (b, s) => utad + '/storage/v1' + (await be('/object/upload/sign/' + b + '/' + sti(s), 'POST')).url,
    les: async (b, s, sek) => utad + '/storage/v1' + (await be('/object/sign/' + b + '/' + sti(s), 'POST', { expiresIn: sek })).signedURL,
    slett: (b, stier) => be('/object/' + b, 'DELETE', { prefixes: stier })
  };
}
export function supabaseAuth(base, nokkel) {
  const h = hoder(nokkel);
  const be = (vei, metode, kropp) => fetch(base + '/auth/v1' + vei, { method: metode, headers: h, body: JSON.stringify(kropp) });
  return {
    sjekk: async (email, password) => {
      const r = await be('/token?grant_type=password', 'POST', { email, password });
      const j = await r.json().catch(() => ({}));
      if (r.ok) return j.user?.id || null;
      if (r.status === 429) throw new Feil(429, 'for_mange', 'For mange forsøk. Vent litt og prøv igjen.');
      if (r.status >= 500) throw new Error('auth ' + r.status);
      return null;
    },
    opprett: async (email, password) => {
      const r = await be('/admin/users', 'POST', { email, password, email_confirm: true });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw svarFeil(r.status, j);
      return j.id;
    },
    nyttPassord: async (id, password) => {
      const r = await be('/admin/users/' + id, 'PUT', { password });
      if (!r.ok) throw svarFeil(r.status, await r.json().catch(() => ({})));
    }
  };
  function svarFeil(status, j) {
    const kode = j.error_code || j.code || '';
    if (/weak_password/.test(kode)) return new Feil(400, 'mangler', 'Passordet er for lett å gjette. Prøv et lengre.', 'passord');
    if (/email_exists|user_already/.test(kode)) return new Feil(409, 'finnes', 'Den e-postadressen er allerede i bruk.', 'epost');
    if (/email_address_invalid|validation_failed/.test(kode)) return new Feil(400, 'mangler', 'Skriv en e-postadresse som finnes.', 'epost');
    return new Error('auth ' + status + ' ' + kode + ' ' + (j.msg || j.message || ''));
  }
}
/* E-post gjennom Resend. Brukes bare når nøkkelen er lagt inn hos Supabase. */
export function resendEpost(nokkel, fra) {
  return async (m) => {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { authorization: 'Bearer ' + nokkel, 'content-type': 'application/json', 'idempotency-key': m.id },
      body: JSON.stringify({ from: fra, to: [m.til], subject: m.emne, text: m.tekst }) });
    if (!r.ok) throw new Error('epost ' + r.status + ' ' + (await r.text()).slice(0, 200));
  };
}
