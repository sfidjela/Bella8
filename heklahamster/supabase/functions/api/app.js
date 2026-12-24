// Heklahamster – serverfunksjonen «api». Tynn med vilje: reglene ligger i databasen (supabase/migrations).
// Her: hvem spør, hvor ofte, og filer. Samme kode kjører hos Supabase (index.ts) og lokalt (tools/lokal.mjs).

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
const STATUS = { logg_inn: 401, ingen_tilgang: 403, finnes_ikke: 404, lenke: 404, pris_endret: 409, for_sent: 409, rekkefolge: 409, stengt: 409, i_bruk: 409, endret: 409, opptatt: 409, besvart: 409 };

/** sql: postgres.js. lager: filene. auth: passordene. epost: null til en avsender er koblet til.
 * @param {{ sql: any, lager: any, auth: any, epost?: ((m: any) => Promise<void>) | null, senere?: (p: Promise<unknown>) => Promise<unknown> }} deler */
export function lagApp({ sql, lager, auth, epost = null, senere = (p) => p }) {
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
      const r = await kall(sql`select hh.place_order(${sql.json(inn)}) as r`);
      senere(sendEpost());
      return svar(r, 201);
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
      const r = await kall(sql`select hh.buyer_view(${String(inn.nokkel || '')}) as r`);
      if (!r) throw new Feil(404, 'lenke', 'Vi fant ikke bestillingen.');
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
      const n = req.headers.get('x-hh-rydd') || '';
      if (n.length < 20 || !await kall(sql`select (hh.setting('rydd') #>> '{}') = ${n} as r`)) throw new Feil(403, 'ingen_tilgang', 'Nei.');
      const r = await kall(sql`select hh.tidy() as r`);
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

  async function verksted(handling, { okt, inn }) {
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
      const rydd = sti === 'rydd';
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
