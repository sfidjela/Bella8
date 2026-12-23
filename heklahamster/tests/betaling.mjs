// Prøver betalingen med Vipps, på serveren og i nettleseren, mot etterligningen i tools/vipps-etterligning.mjs. Ingenting går ut av maskinen.
//   node tests/betaling.mjs [port] [skjermbildemappe]        (starter og stopper tools/lokal.mjs selv, på port og port + 1. Postgres må kjøre.)
//   HH_BARE=server eller nett kjører bare den ene delen.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from '../tools/node_modules/postgres/src/index.js';
import { signer } from '../supabase/functions/api/vipps.js';
import { PROVENOKLER } from '../tools/vipps-etterligning.mjs';

const PORT = Number(process.argv[2] || 4246), MAPPE = process.argv[3] || null, BARE = process.env.HH_BARE || '', ROT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let ok = 0, feil = 0, ipNr = 0; const barn = [];
const er = (navn, sant, mer = '') => { if (sant) ok++; else { feil++; console.log('FEIL  ' + navn, typeof mer === 'string' ? mer : JSON.stringify(mer)); } };
const fast = (v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, fast(v[k])])) : v;
const lik = (navn, a, b) => er(navn, JSON.stringify(fast(a)) === JSON.stringify(fast(b)), `fikk ${JSON.stringify(a)}, ventet ${JSON.stringify(b)}`);
const sov = (ms) => new Promise((r) => setTimeout(r, ms));
const til = async (fn, ms = 6000) => { const slutt = Date.now() + ms; let v; do { v = await fn(); if (v) return v; await sov(60); } while (Date.now() < slutt); return v; };
process.on('exit', () => barn.forEach((b) => b.kill()));

async function start(port, ...flagg) {
  const b = spawn(process.execPath, ['tools/lokal.mjs', '--port', String(port), ...flagg], { cwd: ROT }); barn.push(b);
  let ut = ''; b.stdout.on('data', (d) => { ut += d; }); b.stderr.on('data', (d) => { ut += d; });
  const kode = await til(async () => (ut.match(/#inviter=(\w+)/) || [])[1], 30000);
  if (!kode) throw new Error('lokal.mjs startet ikke: ' + ut);
  const db = postgres(`postgres://postgres@127.0.0.1:5439/hh_${port}`, { max: 2, onnotice() {} }), VIPPS = `http://localhost:${port + 2000}`, SB = `http://localhost:${port + 1000}`;
  const vipps = (vei, d) => fetch(VIPPS + '/' + vei, d ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) } : {}).then((r) => r.json());
  const nokkel = (await db`select value #>> '{}' as r from hh.settings where key = 'rydd'`)[0].r;
  return {
    base: `http://localhost:${port}`, SB, db, kode, logg: () => ut, styr: (d) => vipps('_styr', d), kunde: (ref, gjor, belop) => vipps('_kunde', { ref, gjor, belop }), vipps: () => vipps('_logg'),
    sjekk: (vei = 'betaling/sjekk', n = nokkel) => fetch(SB + '/functions/v1/api/' + vei, { method: 'POST', body: '{}', headers: { 'x-hh-rydd': n } }).then(async (r) => ({ s: r.status, j: await r.json() })),
    stopp: async () => { await db.end(); b.kill(); }
  };
}
class Klient {
  constructor(base) { this.base = base; this.kaker = {}; this.ip = '10.7.0.' + (++ipNr); }
  async kall(vei, kropp) {
    const r = await fetch(this.base + vei, { method: kropp === undefined ? 'GET' : 'POST', redirect: 'manual', body: kropp instanceof URLSearchParams ? kropp : kropp && JSON.stringify(kropp),
      headers: { ...(kropp && !(kropp instanceof URLSearchParams) ? { 'content-type': 'application/json', 'x-hh': '1' } : {}), 'x-test-ip': this.ip, cookie: Object.entries(this.kaker).map((k) => k.join('=')).join('; ') } });
    for (const k of r.headers.getSetCookie()) { const [n, v] = k.split(';')[0].split('='); if (v) this.kaker[n] = v; else delete this.kaker[n]; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { s: r.status, j };
  }
  api(vei, kropp) { return this.kall('/api/' + vei, kropp); }
  v(h, kropp = {}) { return this.kall('/api/verksted/' + h, kropp); }
  bestill(mer) { this.ip = '10.7.1.' + (++ipNr % 250); return this.api('bestilling', ordre(mer)); }
}
const ordre = (mer = {}) => ({ klientRef: crypto.randomUUID(), side: 'varm', hamster: 'skjev', brodering: 'Glad i deg', visteSum: 449, epost: 'kari@eksempel.no',
  hilsen: { type: 'tekst', tekst: 'Hei!', visAvsender: false, avsender: '' }, mottaker: { navn: 'Ola Nordmann', modus: 'har', adresse: 'Storgata 1', postnr: '0155', sted: 'Oslo' }, ...mer });
const SPOR = { navn: 'Ola Nordmann', modus: 'spor', mobil: '40000001' };
const EIER = { epost: 'eier@eksempel.no', passord: 'garn-og-tre-noster' };
async function folk(t) {
  const k = new Klient(t.base), eier = new Klient(t.base); await k.kall('/__kode', new URLSearchParams({ kode: 'hamster' }));
  lik('eieren kommer inn', (await eier.api('invitasjon/bruk', { kode: t.kode, navn: 'Eier', ...EIER })).s, 200);
  return { k, eier };
}
const refAv = (url) => url.split('/').pop();
const koden = (retur) => new URL(retur).searchParams.get('retur');
const naa = (t) => t.db`update hh.payment_jobs set next_at = now() where done_at is null`;      // de fem minuttene til å angre er gått

async function server() {
  const t = await start(PORT, '--vipps'), { db } = t, { k, eier } = await folk(t);
  const forsok = (nr) => db`select b.* from hh.payments b join hh.orders o on o.id = b.order_id where o.no = ${nr} order by b.created_at`;
  const ordren = async (nr) => (await db`select * from hh.orders where no = ${nr}`)[0];
  const kjop = async (mer) => { const r = (await k.bestill(mer)).j, ref = refAv(r.betal), v = await t.kunde(ref, 'godkjenn'); const s = (await k.api('betaling/retur', { kode: koden(v.retur) })).j; return { ...r, ref, retur: koden(v.retur), svar: s }; };

  // ---------- Av: som før ----------
  lik('innholdet sier at betaling er av', (await k.api('innhold?side=varm')).j.betaling, { aktiv: false, prove: false });
  const av = await k.bestill(); lik('av: vanlig prøvebestilling', [av.s, av.j.nr.slice(0, 5), av.j.betal, av.j.ubetalt], [201, 'TEST-', undefined, undefined]);
  lik('av: ingen kall til Vipps', (await t.vipps()).kall, []);

  // ---------- Verkstedet: nøkler, tilkobling, på ----------
  const s0 = (await eier.v('betaling')).j;
  lik('status før', [s0.aktiv, s0.klar, s0.miljo, s0.koblet, s0.mangler], [false, true, 'test', null, ['å koble til Vipps']]);
  lik('kan ikke slås på uten tilkobling', (await eier.v('betaling_paa')).s, 400);
  lik('kan fortsatt ikke slås på som en innstilling', (await eier.v('innstilling_lagre', { nokkel: 'betaling', verdi: { aktiv: true } })).s, 403);
  await t.styr({ nede: true }); const nedeK = await eier.v('betaling_koble'); lik('koble når Vipps er nede', [nedeK.s, nedeK.j.feil.kode], [502, 'vipps']); await t.styr({ nullstill: true });
  const kobl = await eier.v('betaling_koble'); er('koblet til', kobl.s === 200 && kobl.j.koblet && !kobl.j.mangler.length, kobl.j);
  await eier.v('betaling_koble'); lik('koblet to ganger gir én påmelding', (await t.vipps()).kroker.length, 1);
  const paa = await eier.v('betaling_paa'); lik('slått på med testnøkler', [paa.s, paa.j.aktiv, paa.j.prove, paa.j.passer], [200, true, true, true]);
  const hemmelige = [...Object.values(PROVENOKLER).slice(0, 3), (await t.vipps()).kroker[0].secret];
  const alleSvar = JSON.stringify([kobl.j, paa.j, (await eier.v('innstillinger')).j, (await k.api('innhold?side=varm')).j]);
  er('ingen hemmeligheter i svarene', !hemmelige.some((h) => alleSvar.includes(h)));
  lik('innholdet sier at betaling er på, i test', (await k.api('innhold?side=frekk')).j.betaling, { aktiv: true, prove: true });
  const inv = (await eier.v('inviter', { navn: 'Verk', rolle: 'verksted' })).j, verk = new Klient(t.base); await verk.api('invitasjon/bruk', { kode: inv.kode, navn: 'Verk', epost: 'v@eksempel.no', passord: 'garn-og-tre-noster' });
  const inh = (await eier.v('inviter', { navn: 'Hek', rolle: 'hekler' })).j, hek = new Klient(t.base); await hek.api('invitasjon/bruk', { kode: inh.kode, navn: 'Hek', epost: 'h@eksempel.no', passord: 'garn-og-tre-noster' });
  lik('bare eieren styrer betaling', [(await verk.v('betaling')).s, (await verk.v('betaling_av')).s, (await verk.v('betaling_koble')).s, (await hek.v('betaling_ordre', { id: 'x' })).s, (await new Klient(t.base).v('betaling')).s], [403, 403, 403, 403, 401]);

  // ---------- Et kjøp ----------
  const inn = ordre({ mottaker: SPOR }), a = (await k.api('bestilling', inn)).j;
  er('svarer med adressen til Vipps', /^http:\/\/localhost:\d+\/betal\/TEST-\d+-[0-9a-f]{8}$/.test(a.betal), a);
  let o = await ordren(a.nr); lik('ordren venter', [o.payment, o.is_test, o.paid_at], ['venter', true, null]);
  lik('ingen meldinger før det er betalt', (await db`select count(*)::int n from hh.messages where order_id = ${o.id}`)[0].n, 0);
  lik('beløpet er i øre og fra databasen', (await t.vipps()).betalinger.at(-1).amount, { currency: 'NOK', value: 44900 });
  const igjen = (await k.api('bestilling', inn)).j; lik('samme innhold gir samme ordre og samme betaling', [igjen.nr, igjen.betal], [a.nr, a.betal]);
  er('ubetalte ligger ikke på «I dag»', !(await eier.v('idag')).j.ordrer.some((x) => x.nr === a.nr));
  er('ubetalte ligger ikke blant de aktive', !(await eier.v('ordrer', { filter: 'aktive' })).j.ordrer.some((x) => x.nr === a.nr));
  lik('ubetalt kan ikke lages', (await eier.v('steg', { ids: [o.id], steg: 'sjekk' })).j.feil?.kode, 'ikke_betalt');
  lik('hilsenen kan ikke åpnes før det er betalt', (await k.api('hilsen', { nokkel: a.hilsenNokkel })).s, 404);
  const [f1] = await forsok(a.nr); er('koden lagres bare som avtrykk', f1.return_hash.length === 64 && f1.state === 'CREATED');
  const kode1 = koden((await t.vipps()).betalinger.at(-1).retur);
  lik('tilbake uten å ha godkjent: venter', (await k.api('betaling/retur', { kode: kode1 })).j, { status: 'venter', nokkel: a.bestillingNokkel, side: 'varm' });
  await t.styr({ stille: true }); await t.kunde(f1.ref, 'godkjenn');
  lik('godkjent, men vi har ikke spurt ennå', (await ordren(a.nr)).payment, 'venter');
  const ti = await Promise.all(Array.from({ length: 6 }, () => k.api('betaling/retur', { kode: kode1 })));
  er('seks samtidige spørsmål gir samme svar', ti.every((x) => x.j.status === 'betalt' && x.j.kvittering.nr === a.nr && x.j.kvittering.epost === 'kari@eksempel.no'), ti[0].j);
  o = await ordren(a.nr); lik('betalt', [o.payment, !!o.paid_at, o.payment_ref, o.due_date], ['betalt', true, f1.ref, null]);
  lik('meldingene er lagt i kø, én av hver', (await db`select kind, count(*)::int n from hh.messages where order_id = ${o.id} group by 1 order by 1`).map((x) => [x.kind, x.n]), [['bekreftelse', 1], ['spor_adresse', 1]]);
  lik('samme bestilling en gang til når den er betalt', [(await k.api('bestilling', inn)).j.nr, (await k.api('bestilling', inn)).j.betal], [a.nr, undefined]);
  lik('ny betaling på en betalt', (await k.api('betaling/ny', { nokkel: a.bestillingNokkel })).j, { betalt: true });
  lik('annet innhold når den forrige er betalt', (await k.api('bestilling', { ...inn, brodering: 'Ny' })).j.feil?.kode, 'alt_betalt');
  lik('ukjent og feil kode', [(await k.api('betaling/retur', { kode: 'f'.repeat(32) })).s, (await k.api('betaling/retur', { kode: "' or 1=1" })).s, (await k.api('betaling/ny', { nokkel: 'x' })).s], [404, 404, 404]);
  await db`update hh.payments set created_at = now() - interval '3 hours' where ref = ${f1.ref}`; lik('koden gjelder i to timer', (await k.api('betaling/retur', { kode: kode1 })).s, 404);

  // ---------- Beskjedene ----------
  await t.styr({ nullstill: true });
  const b = (await k.bestill()).j; await t.kunde(refAv(b.betal), 'godkjenn');
  er('en beskjed er nok: betalt uten at kunden kom tilbake', await til(async () => (await ordren(b.nr)).payment === 'betalt'));
  er('fristen regnes fra betalingen', (await ordren(b.nr)).due_date !== null);
  await t.styr({ dobbel: true }); const d = (await k.bestill()).j; await t.kunde(refAv(d.betal), 'godkjenn'); await til(async () => (await ordren(d.nr)).payment === 'betalt'); await sov(200);
  lik('to like beskjeder gir én kvittering', (await db`select count(*)::int n from hh.messages m join hh.orders o on o.id = m.order_id where o.no = ${d.nr}`)[0].n, 1);
  await t.styr({ nullstill: true });
  const krok = (await t.vipps()).kroker[0], e = (await k.bestill()).j, ref = refAv(e.betal), kropp = JSON.stringify({ msn: '123456', reference: ref, name: 'AUTHORIZED', success: true, amount: { currency: 'NOK', value: 44900 } });
  const send = async (mer = {}, o2 = {}) => (await fetch(krok.url, { method: 'POST', body: o2.kropp || kropp, headers: { ...await signer({ url: krok.url, hemmelighet: krok.secret, kropp, dato: new Date().toUTCString(), ...o2.sign }), ...mer } })).status;
  lik('falske beskjeder avvises', [await send({ authorization: 'HMAC-SHA256 Signature=x' }), await send({}, { kropp: kropp + ' ' }), await send({}, { sign: { hemmelighet: 'feil' } }), await send({}, { sign: { dato: new Date(Date.now() - 6e5).toUTCString() } }), await send({ 'x-ms-date': '' })], [401, 401, 401, 401, 401]);
  lik('for stor beskjed', (await fetch(krok.url, { method: 'POST', body: 'x'.repeat(30000) })).status, 404);
  lik('ekte signatur, men ikke godkjent hos Vipps', await send(), 200); await sov(300); lik('beskjeden alene gjør ingenting betalt', (await ordren(e.nr)).payment, 'venter');

  // ---------- Avbrutt, utløpt, nytt forsøk, feil beløp ----------
  await t.styr({ stille: true });
  const kodeE = koden((await t.kunde(ref, 'avbryt')).retur); lik('avbrutt', (await k.api('betaling/retur', { kode: kodeE })).j.status, 'avbrutt');
  const ny = (await k.api('betaling/ny', { nokkel: e.bestillingNokkel })).j; er('nytt forsøk får en ny betaling', ny.betal && ny.betal !== e.betal);
  await t.kunde(refAv(ny.betal), 'utlop'); const ny2 = (await k.api('betaling/ny', { nokkel: e.bestillingNokkel })).j; er('utløpt gir også et nytt', ny2.betal && ny2.betal !== ny.betal);
  await t.kunde(refAv(ny2.betal), 'godkjenn', 100); await k.api('betaling/retur', { kode: koden((await t.vipps()).betalinger.at(-1).retur) });
  lik('for lite godkjent er ikke betalt', (await ordren(e.nr)).payment, 'venter'); await t.sjekk();
  lik('og det slippes', (await t.vipps()).betalinger.at(-1).aggregate.cancelledAmount.value, 100);

  // ---------- Betalt to ganger, og betalt etter endring ----------
  const g = (await k.bestill()).j; await db`update hh.payments set created_at = now() - interval '8 minutes' where ref = ${refAv(g.betal)}`;
  const g2 = (await k.api('betaling/ny', { nokkel: g.bestillingNokkel })).j; er('et gammelt forsøk brukes ikke om igjen', g2.betal !== g.betal);
  await t.kunde(refAv(g2.betal), 'godkjenn'); await t.sjekk(); await db`update hh.payments set created_at = now() - interval '2 minutes' where state = 'CREATED'`; await t.sjekk();
  await t.kunde(refAv(g.betal), 'godkjenn'); await t.sjekk(); await t.sjekk();
  const gg = (await t.vipps()).betalinger, x1 = gg.find((x) => x.reference === refAv(g.betal)), x2 = gg.find((x) => x.reference === refAv(g2.betal));
  lik('to godkjente forsøk: det siste slippes, det første står', [x1.aggregate.cancelledAmount.value, x2.aggregate.cancelledAmount.value, (await ordren(g.nr)).payment, (await ordren(g.nr)).payment_ref], [44900, 0, 'betalt', refAv(g2.betal)]);
  const inn2 = ordre(), h1 = (await k.api('bestilling', inn2)).j, h2 = (await k.api('bestilling', { ...inn2, brodering: 'Endret' })).j;
  lik('endret innhold gir ny ordre', [h1.nr !== h2.nr, h2.brodering, !!(await ordren(h1.nr)).cancelled_at, (await ordren(h2.nr)).cancelled_at], [true, 'Endret', true, null]);
  lik('den gamle avbestilles stille', (await db`select count(*)::int n from hh.messages m join hh.orders o on o.id = m.order_id where o.no = ${h1.nr}`)[0].n, 0);
  await t.kunde(refAv(h1.betal), 'godkjenn'); await db`update hh.payments set created_at = now() - interval '2 minutes' where ref = ${refAv(h1.betal)}`; await t.sjekk(); await t.sjekk();
  lik('betalt etter at den var erstattet: slippes', [(await t.vipps()).betalinger.find((x) => x.reference === refAv(h1.betal)).aggregate.cancelledAmount.value, (await ordren(h1.nr)).payment], [44900, 'venter']);
  lik('kan ikke betale en erstattet bestilling', (await k.api('betaling/ny', { nokkel: h1.bestillingNokkel })).j.feil?.kode, 'for_sent');

  // ---------- Lyd følger med når bestillingen endres ----------
  const lyd = Buffer.alloc(4000, 7), opp = (await k.api('opplasting', { type: 'lyd', mime: 'audio/webm', storrelse: 4000 })).j; await fetch(opp.url, { method: 'PUT', body: lyd, headers: { 'content-type': 'audio/webm' } });
  const l = ordre({ hilsen: { type: 'lyd', opplasting: opp.id } }), l1 = (await k.api('bestilling', l)).j, l2 = (await k.api('bestilling', { ...l, brodering: 'Lyd' })).j;
  er('samme fil brukes i den nye', l1.betal && l2.betal && l1.nr !== l2.nr, l2); await t.kunde(refAv(l2.betal), 'godkjenn'); await k.api('betaling/retur', { kode: koden((await t.vipps()).betalinger.at(-1).retur) });
  const hil = (await k.api('hilsen', { nokkel: l2.hilsenNokkel })).j; lik('lyden kan spilles', (await fetch(hil.medieUrl || 'http://localhost:1').catch(() => ({}))).status, 200);

  // ---------- Vipps er nede, treg, og nøkkelen er utløpt ----------
  for (const [navn, st] of [['nede', { nede: true }], ['svarer 500', { feil500: 9 }], ['treg', { treg: 3500 }]]) {
    await t.styr({ nullstill: true }); await t.styr(st);
    const i = ordre(), r = await k.api('bestilling', i); lik(navn + ': sier det pent', [r.s, r.j.feil?.kode], [503, 'vipps']);
    er(navn + ': bestillingen er lagret', (await db`select payment from hh.orders where client_ref = ${i.klientRef}`)[0]?.payment === 'venter');
    await t.styr({ nullstill: true }); const r2 = await k.api('bestilling', i); er(navn + ': samme knapp virker etterpå', r2.s === 201 && !!r2.j.betal, r2.j);
    lik(navn + ': fortsatt én bestilling', (await db`select count(*)::int n from hh.orders where client_ref = ${i.klientRef}`)[0].n, 1);
  }
  await t.styr({ feil401: 1 }); er('utløpt tilgangsnøkkel fornyes av seg selv', !!(await k.bestill()).j.betal);

  // ---------- Sendt: trekk. Angret. Avbestilt: slipp. Betalt tilbake. ----------
  await t.styr({ stille: true });
  const agg = async (r) => { const v = (await t.vipps()).betalinger.find((x) => x.reference === r).aggregate; return [v.authorizedAmount.value, v.capturedAmount.value, v.cancelledAmount.value, v.refundedAmount.value]; };
  const p1 = await kjop(), id1 = (await ordren(p1.nr)).id, steg = (id, s, mer) => eier.v('steg', { ids: [id], steg: s, ...mer });
  for (const s of ['sjekk', 'hekle', 'brodere', 'pakke', 'sende']) await steg(id1, s);
  lik('sendt legger et trekk i utboksen', (await eier.v('betaling_ordre', { id: id1 })).j.jobber.map((j) => j.type), ['trekk']);
  await t.sjekk(); lik('de første fem minuttene kan man angre', await agg(p1.ref), [44900, 0, 0, 0]);
  await steg(id1, 'sende', { angre: true }); lik('angret: ingen jobb igjen', (await eier.v('betaling_ordre', { id: id1 })).j.jobber, []);
  await steg(id1, 'sende'); await naa(t); await t.styr({ nede: true }); await t.sjekk();
  const stopp = (await eier.v('idag')).j.betalingStopp; lik('Vipps nede: står på «I dag»', stopp.map((x) => [x.nr, x.type]), [[p1.nr, 'trekk']]);
  await t.styr({ nede: false }); const igj = (await eier.v('betaling_igjen', { id: id1 })).j; lik('Prøv igjen', [igj.jobber, !!igj.trukket], [[], true]);
  lik('trukket én gang', await agg(p1.ref), [44900, 44900, 0, 0]); await t.sjekk(); await eier.v('betaling_igjen', { id: id1 }); lik('og ikke flere', await agg(p1.ref), [44900, 44900, 0, 0]);
  lik('I dag er rent', (await eier.v('idag')).j.betalingStopp, []);
  lik('verkstedet kan ikke betale tilbake', (await verk.v('betaling_tilbake', { id: id1 })).s, 403);
  const tb = (await eier.v('betaling_tilbake', { id: id1 })).j; lik('betalt tilbake', [tb.betaling, tb.kanTilbake, await agg(p1.ref)], ['refundert', false, [44900, 44900, 0, 44900]]);
  lik('ikke to ganger', (await eier.v('betaling_tilbake', { id: id1 })).s, 409);

  const p2 = await kjop(), id2 = (await ordren(p2.nr)).id;
  lik('før sending må den avbestilles', (await eier.v('betaling_tilbake', { id: id2 })).s, 409);
  await eier.v('avbestill', { id: id2, grunn: 'prøve' }); await eier.v('avbestill', { id: id2, angre: true }); await naa(t); await t.sjekk(); lik('angret avbestilling slipper ingenting', await agg(p2.ref), [44900, 0, 0, 0]);
  await k.api('min/endre', { nokkel: p2.bestillingNokkel, avbestill: true }); await naa(t); await t.sjekk();
  lik('avbestilt av kjøperen: sluppet', [await agg(p2.ref), (await ordren(p2.nr)).payment], [[44900, 0, 44900, 0], 'refundert']);
  const ang = await eier.v('avbestill', { id: id2, angre: true }); lik('da kan den ikke tas opp igjen', [ang.s, ang.j.feil?.kode, !!(await ordren(p2.nr)).cancelled_at], [409, 'refundert', true]);

  const p3 = await kjop(), id3 = (await ordren(p3.nr)).id; for (const s of ['sjekk', 'hekle', 'brodere', 'pakke', 'sende']) await steg(id3, s);
  await naa(t); await t.sjekk(); await steg(id3, 'sende', { angre: true }); await eier.v('avbestill', { id: id3 }); await naa(t); await t.sjekk();
  lik('trukket, så avbestilt: betalt tilbake', await agg(p3.ref), [44900, 44900, 0, 44900]);
  const p4 = await kjop(), id4 = (await ordren(p4.nr)).id; await t.kunde(p4.ref, 'bankenSlipper'); for (const s of ['sjekk', 'hekle', 'brodere', 'pakke', 'sende']) await steg(id4, s); await naa(t); await t.sjekk();
  er('banken slapp reservasjonen: feilen vises', /reservation has expired/.test((await eier.v('betaling_ordre', { id: id4 })).j.jobber[0]?.feil), (await eier.v('betaling_ordre', { id: id4 })).j);
  await steg(id4, 'sende', { angre: true });
  await db`update hh.payments set authorized_at = now() - interval '6 days' where ref = ${p4.ref}`; er('gammel reservasjon sier fra', (await eier.v('idag')).j.betalingStopp.some((x) => x.nr === p4.nr && x.type === 'gammel'));

  // ---------- Jobben, ryddingen, og butikken som stenger av seg selv ----------
  lik('jobben krever nøkkel', [(await t.sjekk('betaling/sjekk', 'x')).s, (await k.api('betaling/sjekk', {})).s], [403, 403]);
  const u = (await k.bestill()).j; await t.kunde(refAv(u.betal), 'godkjenn'); await db`update hh.payments set created_at = now() - interval '2 minutes' where ref = ${refAv(u.betal)}`;
  er('jobben vet at noe venter', (await db`select hh.payment_work() r`)[0].r); await t.sjekk(); lik('jobben finner betalingen når alt annet uteble', (await ordren(u.nr)).payment, 'betalt');
  const v1 = (await k.bestill({ hilsen: { type: 'lyd', opplasting: await (async () => { const op = (await k.api('opplasting', { type: 'lyd', mime: 'audio/webm', storrelse: 4000 })).j; await fetch(op.url, { method: 'PUT', body: lyd, headers: { 'content-type': 'audio/webm' } }); return op.id; })() } })).j;
  await db`update hh.orders set created_at = now() - interval '25 hours' where no = ${v1.nr}`; await db`update hh.payments set created_at = now() - interval '25 hours' where ref = ${refAv(v1.betal)}`; await t.sjekk('rydd');
  lik('ubetalt i et døgn legges bort uten melding', [(await ordren(v1.nr)).cancel_reason, (await db`select count(*)::int n from hh.messages m join hh.orders o on o.id = m.order_id where o.no = ${v1.nr}`)[0].n], ['Ikke betalt', 0]);
  await t.kunde(refAv(v1.betal), 'utlop'); await t.sjekk(); await db`update hh.orders set created_at = now() - interval '8 days' where no = ${v1.nr}`; const filer = async () => (await db`select count(*)::int n from storage.objects`)[0].n, forR = await filer(); await t.sjekk('rydd');
  lik('etter sju dager er den borte, med filen', [await ordren(v1.nr), forR - await filer()], [undefined, 1]);
  await eier.v('betaling_av'); const etter = await k.bestill(); lik('slått av: prøvebestilling igjen', [etter.s, etter.j.betal, etter.j.prove], [201, undefined, true]);
  const venter = (await db`select buyer_token t from hh.orders where payment = 'venter' and cancelled_at is null limit 1`)[0]; lik('ubetalte kan ikke betales når det er av', (await k.api('betaling/ny', { nokkel: venter.t })).s, 503);
  lik('prøvebestillinger kan ryddes bort', (await eier.v('rydd_prove')).s, 200); lik('med betalingene', (await db`select count(*)::int n from hh.payments`)[0].n, 0);
  const kallene = (await t.vipps()).kall; er('alle endringer har fast nøkkel', kallene.filter((x) => /payments/.test(x.vei) && x.metode === 'POST').every((x) => /-(opprett|trekk|slipp|tilbake)$/.test(x.idem)));
  er('ingen nøkler i loggen', !hemmelige.some((x) => t.logg().includes(x)));
  await t.stopp();

  // ---------- Driftsnøkler ----------
  const dr = await start(PORT + 1, '--vipps', 'drift', '--epost'), D = await folk(dr);
  await dr.db`update hh.settings set value = '{"aktiv": true, "prove": true}' where key = 'betaling'`;
  const feilN = await D.k.bestill(); lik('testinnstilling med driftsnøkler: ingen bestilling', [feilN.s, feilN.j.feil?.kode, (await dr.db`select count(*)::int n from hh.orders`)[0].n], [503, 'betaling', 0]);
  await D.eier.v('betaling_av'); await D.eier.v('betaling_koble');
  const m1 = (await D.eier.v('betaling')).j; lik('mangler firmaopplysninger', m1.mangler, ['firmanavnet', 'organisasjonsnummeret', 'adressen', 'postnummeret', 'stedet', 'telefonnummeret', 'e-postadressen']);
  lik('kan ikke slås på', (await D.eier.v('betaling_paa', { bekreft: 'ekte penger' })).s, 400);
  await D.eier.v('innstilling_lagre', { nokkel: 'firma', verdi: { navn: 'Prøve AS', orgnr: '999999999', adresse: 'Gata 1', postnr: '0155', sted: 'Oslo', epost: 'hei@eksempel.no', telefon: '40000000', mva: false } });
  lik('uten bekreftelse', (await D.eier.v('betaling_paa')).j.feil?.kode, 'bekreft');
  lik('med bekreftelse', [(await D.eier.v('betaling_paa', { bekreft: 'ekte penger' })).j.prove, (await D.k.api('innhold?side=varm')).j.betaling], [false, { aktiv: true, prove: false }]);
  const ek = (await D.k.bestill()).j; lik('ekte bestilling', [ek.nr.slice(0, 3), ek.prove, /\/betal\/HH-/.test(ek.betal)], ['HH-', false, true]);
  await dr.db`update hh.settings set value = '{"apen": true, "melding": "", "maks": 1}' where key = 'butikk'`; er('ubetalte stenger ikke butikken', (await D.k.api('innhold?side=varm')).j.butikk.apen);
  await dr.kunde(refAv(ek.betal), 'godkjenn'); er('betalte teller', await til(async () => !(await D.k.api('innhold?side=varm')).j.butikk.apen));
  er('kvitteringen er sendt', await til(async () => (await (await fetch(dr.SB + '/_post')).json()).some((m) => m.til === 'kari@eksempel.no' && !/prøvebestilling/i.test(m.tekst))));
  await dr.stopp();
}

if (BARE !== 'nett') await server();
if (BARE !== 'server') await (await import('./betaling-nett.mjs').catch(() => ({ default: () => {} }))).default?.({ start, folk, er, lik, til, sov, PORT, MAPPE, refAv, EIER });
console.log(`${ok} ok, ${feil} feil`); process.exit(feil ? 1 : 0);
