// Prøver hele API-et gjennom porten, slik nettsidene gjør. Krever at tools/lokal.mjs kjører.
//   node tests/api.mjs http://localhost:4173 <koden fra «Første eier»-lenken>
import postgres from '../tools/node_modules/postgres/src/index.js';
import loypa from './loypa.mjs';
const BASE = process.argv[2] || 'http://localhost:4173', OPPSETT = process.argv[3], PORT = new URL(BASE).port;
// HH_SB og HH_DB brukes når serverfunksjonen kjører for seg selv, for eksempel i Deno (docs/backend.md).
const SB = process.env.HH_SB || `http://localhost:${+PORT + 1000}`, db = postgres(`postgres://postgres@127.0.0.1:5439/${process.env.HH_DB || 'hh_' + PORT}`, { max: 1 });
let ok = 0, feil = 0, ipNr = 0;
const er = (navn, sant, mer = '') => { if (sant) ok++; else { feil++; console.log('FEIL  ' + navn, mer); } };
const fast = (v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, fast(v[k])])) : v;   // rekkefølgen på feltene teller ikke
const lik = (navn, a, b) => er(navn, JSON.stringify(fast(a)) === JSON.stringify(fast(b)), `fikk ${JSON.stringify(a)}, ventet ${JSON.stringify(b)}`);

class Klient {
  static alle = [];
  constructor() { this.kaker = {}; this.ip = '10.0.0.' + (++ipNr); this.saKjoper = []; Klient.alle.push(this); }
  async kall(vei, kropp, hoder = {}, metode) {
    const r = await fetch(BASE + vei, { method: metode || (kropp === undefined ? 'GET' : 'POST'), redirect: 'manual', body: typeof kropp === 'string' || kropp instanceof URLSearchParams ? kropp : kropp && JSON.stringify(kropp),
      headers: { ...(kropp && !(kropp instanceof URLSearchParams) ? { 'content-type': 'application/json', 'x-hh': '1' } : {}), 'x-test-ip': this.ip, cookie: Object.entries(this.kaker).map((k) => k.join('=')).join('; '), ...hoder } });
    this.satt = r.headers.getSetCookie();
    for (const k of this.satt) { const [n, v] = k.split(';')[0].split('='); if (v) this.kaker[n] = v; else delete this.kaker[n]; }
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    if (/kjøpersen/i.test(t)) this.saKjoper.push(vei);      // hvem får se navnet til kjøperen? Se «Kjøperens navn» nederst
    return { s: r.status, j, h: r.headers };
  }
  api(vei, kropp) { return this.kall('/api/' + vei, kropp); }
  v(h, kropp = {}) { return this.kall('/api/verksted/' + h, kropp); }
}
const ordre = (mer = {}) => ({ klientRef: crypto.randomUUID(), side: 'varm', hamster: 'skjev', brodering: 'Glad i deg', visteSum: 449, kjoper: ' Kjersti\n Kjøpersen ', epost: 'Kari@Eksempel.no',
  hilsen: { type: 'tekst', tekst: 'Hei!\nJeg tenker på deg.', visAvsender: false, avsender: 'Hemmelig Kari' }, mottaker: { navn: 'Ola Nordmann', modus: 'har', adresse: 'Storgata 1', postnr: '0155', sted: 'Oslo' }, ...mer });

const { papir, riktig, skriv, pakk, TRINN } = loypa((h, p) => eier.v(h, p));

// ---------- Porten ----------
const gjest = new Klient(), k = new Klient();
// Døra svarer 200, ellers får ikke lenken bilde og tekst når noen deler den. Men den skal ikke vise noe annet enn seg selv.
for (const v of ['/', '/index.html', '/frekk/', '/vilkar.html', '/products.json', '/finnes-ikke']) { const r = await gjest.kall(v); er('uten kode viser bare døra: ' + v, r.s === 200 && /id="kode"/.test(r.j) && /noindex/.test(r.h.get('x-robots-tag')) && !/js\/app\.js|Kjøpsvilkår/.test(r.j), r.s); }
for (const v of ['/hilsen.html', '/adresse.html', '/frekk/hilsen.html', '/personvern.html', '/css/style.css', '/js/felles.js', '/js/innhold.js?side=varm']) lik('åpen uten kode: ' + v, (await gjest.kall(v)).s, 200);
lik('bestille uten kode', (await gjest.api('bestilling', ordre())).s, 401);
lik('laste opp uten kode', (await gjest.api('opplasting', { type: 'lyd', mime: 'audio/webm', storrelse: 5 })).s, 401);
lik('verkstedet uten innlogging', (await gjest.v('idag')).s, 401);
lik('feil kode', (await k.kall('/__kode', new URLSearchParams({ kode: 'feil' }))).s, 401);
for (const [til, mot] of [['/frekk/#ord', '/frekk/#ord'], ['//ond.no', '/'], ['https://ond.no/', '/'], ['/\\ond.no', '/'], ['javascript:alert(1)', '/']]) {
  const r = await k.kall('/__kode', new URLSearchParams({ kode: 'hamster', til })); lik('riktig kode sender videre: ' + til, [r.s, r.h.get('location')], [303, mot]);
}
{ const r = await k.kall('/'); er('inne med kode', r.s === 200 && /js\/app\.js/.test(r.j), r.s); }
{ const r = await k.kall('/finnes-ikke'); er('egen side for adresser som ikke finnes', r.s === 404 && /ingen hamster/.test(r.j), r.s); }
er('sikkerhetshoder', /frame-ancestors 'self'/.test((await k.kall('/')).h.get('content-security-policy')));
lik('uten x-hh', (await k.kall('/api/bestilling', JSON.stringify(ordre()), { 'x-hh': '' })).s, 403);
lik('annet opphav', (await k.kall('/api/bestilling', JSON.stringify(ordre()), { origin: 'https://ond.no' })).s, 403);
lik('rett på serverfunksjonen', (await fetch(SB + '/functions/v1/api/innhold')).status, 403);
lik('for stor kropp', (await k.api('bestilling', { x: 'a'.repeat(70000) })).s, 413);
lik('ugyldig json', (await k.kall('/api/bestilling', '{nei')).s, 400);

// ---------- Innhold og bestilling ----------
const inn = (await k.api('innhold?side=varm')).j;
lik('prisen er 449, alt inkludert', inn.priser, { hamster: 449, brodering: 0, frakt: 0 });
er('hamsterne er der', inn.hamstere.length >= 12 && inn.butikk.apen === true);
er('ingen hemmeligheter i innholdet', !/"dor"|"rydd"|user_id/.test(JSON.stringify(inn)));
lik('adresser og hilsener lagres i ett år', inn.lagring, { adresseDager: 365, hilsenDager: 365 });
const o1 = ordre(), r1 = await k.api('bestilling', o1);
lik('bestilling', [r1.s, r1.j.pris?.sum, r1.j.prove, r1.j.nr?.slice(0, 5)], [201, 449, true, 'TEST-']);
er('hemmelig avsender lagres ikke', r1.j.hilsen.avsender === '');
lik('samme bestilling to ganger gir én', (await k.api('bestilling', o1)).j.nr, r1.j.nr);
const to = ordre(), par = await Promise.all([k.api('bestilling', to), k.api('bestilling', to), k.api('bestilling', to)]);
lik('tre samtidige gir én', new Set(par.map((x) => x.j.nr)).size, 1);
const pris = await k.api('bestilling', ordre({ visteSum: 299 }));
lik('feil vist pris stoppes', [pris.s, pris.j.feil?.kode, pris.j.feil?.felt], [409, 'pris_endret', '449']);
for (const [navn, mer, felt] of [
  ['uten navn', { mottaker: { navn: ' ', modus: 'har', adresse: 'A', postnr: '0155', sted: 'Oslo' } }, 'navn'], ['feil postnr', { mottaker: { navn: 'A', modus: 'har', adresse: 'A', postnr: '15', sted: 'Oslo' } }, 'postnr'],
  ['feil mobil', { mottaker: { navn: 'A', modus: 'spor', mobil: '22334455' } }, 'mobil'], ['feil e-post', { epost: 'a@b' }, 'epost'], ['ukjent hamster', { hamster: 'finnesikke' }, 'hamster'],
  ['uten navnet til kjøperen', { kjoper: ' \u200b ' }, 'kjoper'], ['bare fornavnet til kjøperen', { kjoper: ' Kjersti ' }, 'kjoper'], ['for langt navn på kjøperen', { kjoper: 'Kjersti ' + 'x'.repeat(80) }, 'kjoper'],
  ['navn mangler når det skal vises', { hilsen: { type: 'tekst', visAvsender: true, avsender: '' } }, 'avsender'], ['lyd uten fil', { hilsen: { type: 'lyd' } }, 'hilsen'], ['for lang brodering', { brodering: 'x'.repeat(21) }, 'brodering']
]) { const r = await k.api('bestilling', ordre(mer)); lik(navn, [r.s, r.j.feil?.felt], [400, felt]); k.ip = '10.0.1.' + (++ipNr); }
for (const kjoper of [undefined, null]) lik('en fane fra før vi spurte om navnet, må lastes på nytt', (({ kode, melding }) => [kode, /Last siden på nytt/.test(melding)])((await k.api('bestilling', ordre({ kjoper }))).j.feil), ['ugyldig', true]);
const styre = await k.api('bestilling', ordre({ brodering: ' Hei\u202e\n\tdu ', epost: 'a@b.no' })); lik('styretegn fjernes fra magen', styre.j.brodering, 'Hei du');
er('20 tegn med æøå og vanlige tegn går', (await k.api('bestilling', ordre({ brodering: 'æøå é #1! *100 & Ø?' }))).s === 201);
for (const t of ['Hei 🐹', 'Hei ♥', '👩‍👩‍👧', '🇳🇴']) lik('emoji kan ikke broderes: ' + t, (await k.api('bestilling', ordre({ brodering: t }))).j.feil?.kode, 'emoji');
er('i hilsenen går de fint', (await k.api('bestilling', ordre({ hilsen: { type: 'tekst', tekst: 'Klem 👩‍👩‍👧 ♥', visAvsender: false } }))).j.hilsen?.tekst === 'Klem 👩‍👩‍👧 ♥');
const uten = await k.api('bestilling', ordre({ brodering: '' })); lik('uten ord koster det samme', uten.j.pris.sum, 449);

// ---------- Lyd ----------
const lyd = Buffer.from(Array.from({ length: 5000 }, (_, i) => i % 251));
const opp = (await k.api('opplasting', { type: 'lyd', mime: 'audio/webm;codecs=opus', storrelse: lyd.length })).j;
lik('fil til lageret', (await fetch(opp.url, { method: 'PUT', body: lyd, headers: { 'content-type': opp.mime } })).status, 200);
lik('samme lenke kan ikke overskrive', (await fetch(opp.url, { method: 'PUT', body: lyd, headers: { 'content-type': opp.mime } })).status, 400);
lik('video som lyd', (await k.api('opplasting', { type: 'lyd', mime: 'video/mp4', storrelse: 9 })).s, 400);
lik('for stor lyd', (await k.api('opplasting', { type: 'lyd', mime: 'audio/mp4', storrelse: 11e6 })).s, 400);
const o2 = (await k.api('bestilling', ordre({ side: 'frekk', hamster: 'polse', brodering: 'Hvorfor?', hilsen: { type: 'lyd', opplasting: opp.id, visAvsender: true, avsender: 'Broren din' }, mottaker: { navn: 'Per Hansen', modus: 'spor', mobil: '+47 412 34 567' } }))).j;
er('lydbestilling med spørsmål om adresse', o2.adresseNokkel?.length === 32 && o2.mottaker.mobil === '41234567' && o2.frist === null, JSON.stringify(o2));
lik('samme fil kan ikke brukes to ganger', (await k.api('bestilling', ordre({ hilsen: { type: 'lyd', opplasting: opp.id } }))).j.feil?.kode, 'opplasting');
const h2 = (await gjest.api('hilsen', { nokkel: o2.hilsenNokkel })).j;
er('mottakeren får lyden', h2.type === 'lyd' && h2.avsender === 'Broren din' && !('mediePath' in h2));
const del = await fetch(h2.medieUrl, { headers: { range: 'bytes=0-99' } }); lik('lyden kan spoles', [del.status, (await del.arrayBuffer()).byteLength], [206, 100]);
er('hilsenen røper verken adresse, e-post eller ordre', !/Storgata|eksempel|TEST-|41234567|Per/i.test(JSON.stringify(h2)));
lik('feil nøkkel', (await gjest.api('hilsen', { nokkel: 'f'.repeat(32) })).s, 404);

// ---------- Adressen fra mottakeren ----------
lik('siden får bare fornavnet', (await gjest.api('adresse', { nokkel: o2.adresseNokkel })).j, { fornavn: 'Per', ferdig: false, kanEndre: true, prove: true });
lik('ufullstendig adresse', (await gjest.api('adresse/lagre', { nokkel: o2.adresseNokkel, adresse: 'Vei 1', postnr: '12', sted: 'X' })).j.feil?.felt, 'postnr');
lik('adressen lagres', (await gjest.api('adresse/lagre', { nokkel: o2.adresseNokkel, adresse: 'Bryggen 5', postnr: '5003', sted: 'Bergen' })).s, 200);
// Kunne kjøperen se den, kunne hvem som helst bestilt en hamster for å finne ut hvor noen bor.
const sett = await gjest.api('min', { nokkel: o2.bestillingNokkel });
er('kjøperen får ikke se adressen mottakeren skrev', sett.s === 200 && sett.j.venterAdresse === false && !/Bryggen|5003|Bergen/.test(JSON.stringify(sett.j)), JSON.stringify(sett.j));
er('siden sier ikke hva som er skrevet fra før', !/Bryggen|5003|Bergen/.test(JSON.stringify((await gjest.api('adresse', { nokkel: o2.adresseNokkel })).j)));
await db`update hh.orders set printed_at = now() where no = ${o2.nr}`;
lik('mottakeren retter en skrivefeil', (await gjest.api('adresse/lagre', { nokkel: o2.adresseNokkel, adresse: 'Bryggen 15', postnr: '5003', sted: 'Bergen' })).s, 200);
lik('da må lappene skrives ut på nytt', (({ address: a, printed_at: b }) => [a, b])((await db`select address, printed_at from hh.orders where no = ${o2.nr}`)[0]), ['Bryggen 15', null]);
await db`update hh.orders set packed_at = now() where no = ${o2.nr}`;
lik('men ikke når pakken er lukket', (await gjest.api('adresse/lagre', { nokkel: o2.adresseNokkel, adresse: 'Ond vei 9', postnr: '0001', sted: 'Oslo' })).j.feil?.kode, 'for_sent');
lik('og svaret røper ikke om adressen er riktig', (await gjest.api('adresse/lagre', { nokkel: o2.adresseNokkel, adresse: 'Bryggen 15', postnr: '5003', sted: 'Bergen' })).j.feil?.kode, 'for_sent');
lik('og da står adressen', (await db`update hh.orders set packed_at = null where no = ${o2.nr} returning address`)[0].address, 'Bryggen 15');
// Verkstedet kan pakke mens de venter på adressen. Da må den kunne skrives etterpå, av mottakeren eller av kjøperen.
for (const [hvem, skriv] of [['mottakeren', (o) => gjest.api('adresse/lagre', { nokkel: o.adresseNokkel, adresse: 'Fjellveien 2', postnr: '5700', sted: 'Voss' })], ['kjøperen', (o) => gjest.api('min/endre', { nokkel: o.bestillingNokkel, navn: 'Kari Lie', adresse: 'Fjellveien 2', postnr: '5700', sted: 'Voss', ventet: true })]]) {
  const o = (await k.api('bestilling', ordre({ mottaker: { navn: 'Kari Lie', modus: 'spor', mobil: '41234567' } }))).j; await db`update hh.orders set packed_at = now(), printed_at = now() where no = ${o.nr}`;
  lik('pakket uten adresse: siden lar ' + hvem + ' skrive den', [(await gjest.api('adresse', { nokkel: o.adresseNokkel })).j.kanEndre, (await gjest.api('min', { nokkel: o.bestillingNokkel })).j.kanEndreAdresse], [true, true]);
  lik('pakket uten adresse: ' + hvem + ' skriver den', [(await skriv(o)).s, ...Object.values((await db`select address, printed_at from hh.orders where no = ${o.nr}`)[0])], [200, 'Fjellveien 2', null]);
  lik('så er den låst', (await gjest.api('min', { nokkel: o.bestillingNokkel })).j.kanEndreAdresse, false);
}
for (const side of ['varm', 'frekk']) { const o = (await k.api('bestilling', ordre({ side, mottaker: { navn: 'Christopher Lie', modus: 'spor', mobil: '41234567' } }))).j, t = (await db`select m.body from hh.messages m join hh.orders o on o.id = m.order_id where o.no = ${o.nr} and m.kind = 'spor_adresse'`)[0].body;
  er('spørsmålet om adressen er én SMS, og sier at det er en prøve: ' + side, t.startsWith('Prøve: Hei Christopher! ') && t.replace('Prøve: ', '').replace(BASE, 'https://heklahamster.no').length <= 160, t); }
lik('kjøperen ser adressen de skrev selv', (await gjest.api('min', { nokkel: r1.j.bestillingNokkel })).j.adresse, 'Storgata 1');

// ---------- Første eier ----------
const eier = new Klient();
lik('ugyldig lenke', (await eier.api('invitasjon', { kode: 'a'.repeat(32) })).s, 404);
lik('gyldig lenke', (await eier.api('invitasjon', { kode: OPPSETT })).j.rolle, 'eier');
lik('for kort passord', (await eier.api('invitasjon/bruk', { kode: OPPSETT, epost: 'eier@eksempel.no', navn: 'Eva Eier', passord: 'kort' })).j.feil?.felt, 'passord');
const e1 = await eier.api('invitasjon/bruk', { kode: OPPSETT, epost: 'Eier@Eksempel.no', navn: 'Eva Eier', passord: 'garn-og-tre-nøster' });
lik('eieren er inne', [e1.s, e1.j.rolle, e1.j.epost], [200, 'eier', 'eier@eksempel.no']);
er('økta er en låst informasjonskapsel', /hh_okt=.{64}; Path=\/api; .*HttpOnly; Secure; SameSite=Strict/.test(eier.satt[0] || ''), eier.satt[0]);
lik('lenken virker bare én gang', (await gjest.api('invitasjon/bruk', { kode: OPPSETT, epost: 'x@y.no', navn: 'X', passord: 'langt-nok-passord' })).s, 404);
er('ingen kan registrere seg selv', await db`insert into auth.users (email) values ('inntrenger@ond.no')`.then(() => false, (e) => /stengt/.test(e.message)));
const inn2 = new Klient();
lik('feil passord', (await inn2.api('inn', { epost: 'eier@eksempel.no', passord: 'feil' })).s, 401);
lik('logge inn', (await inn2.api('inn', { epost: ' EIER@eksempel.no ', passord: 'garn-og-tre-nøster' })).j.navn, 'Eva Eier');
er('innloggingen varer i 30 dager fra sist den ble brukt', (await inn2.api('meg')).s === 200 && /hh_okt=.{64}; .*Max-Age=\d{7}/i.test(inn2.satt[0] || ''), inn2.satt[0]);
await inn2.api('ut', {}); lik('logget ut', (await inn2.api('meg')).s, 401);

// ---------- Fra ny til sendt ----------
const idag = (await eier.v('idag')).j, a = idag.ordrer.find((x) => x.nr === r1.j.nr);
er('bestillingen ligger i dag-lista', a?.steg === 'sjekk' && a.dagerIgjen > 0 && a.mottaker === 'Ola Nordmann');
const bekreft = (await eier.v('ordre', { id: a.id })).j.meldinger.find((m) => m.type === 'bekreftelse');
er('e-posten til kjøperen er skrevet', bekreft && ['klar', 'sendt'].includes(bekreft.status) && /Ola Nordmann/.test(bekreft.tekst) && /449 kr/.test(bekreft.tekst) && /prøvebestilling/.test(bekreft.tekst) && !/\{\{/.test(bekreft.tekst));
const steg = (s, mer = {}) => eier.v('steg', { ids: [a.id], steg: s, ...mer });
for (const s of ['sjekk', 'hekle']) lik('de to første stegene går ikke videre med et trykk: ' + s, (({ kode, melding }) => [kode, /Verkstedet er oppdatert/.test(melding)])((await steg(s)).j.feil || {}), ['ugyldig', true]);
lik('kan ikke pakkes før arket er skrevet ut', (await TRINN.pakke(a.id)).j.feil?.kode, 'rekkefolge'); await db`update hh.orders set printed_at = null where id = ${a.id}`; await db`delete from hh.events where order_id = ${a.id} and kind = 'utskrift'`;

// ---------- Arket: alt den som hekler trenger ----------
const [arket] = await papir(a.id), merkelapp = arket.lappLenke.split('#')[1];
er('forhåndsvisning merker ingenting', arket.steg === 'sjekk' && arket.gjort.sjekk === null && !arket.arkGammelt && (await eier.v('ordre', { id: a.id })).j.steg === 'sjekk');
er('arket har hamster, ord, oppskrift og siste dag', arket.hamster.id === 'skjev' && !!arket.hamster.bilde && arket.brodering === 'Glad i deg' && /Kropp og hode/.test(arket.oppskrift) && arket.ferdigSenest < arket.frist && arket.ferdigSenest >= idag.idag, JSON.stringify(arket).slice(0, 400));
er('koden på merkelappen er en annen enn lenken til hilsenen, og den får ikke Verkstedet', arket.lappLenke.startsWith(BASE + '/hilsen.html#') && /^[0-9a-f]{38}$/.test(merkelapp) && !JSON.stringify([arket, (await eier.v('ordre', { id: a.id })).j]).includes(r1.j.hilsenNokkel));
lik('hver type har en oppskrift som får plass', (await eier.v('hamstere')).j.hamstere.filter((h) => !(h.oppskrift.length > 1500 && h.oppskrift.length <= 6000)).map((h) => h.id), []);
lik('et ark som viste noe annet, kan ikke merkes', (await eier.v('lapper', { ids: [a.id], skrevetUt: 'ark', koder: { [a.id]: '000000' } })).j.feil?.kode, 'endret');
lik('en gammel fane som ikke sier hva den skrev ut, må lastes på nytt', (await eier.v('lapper', { ids: [a.id], skrevetUt: true })).j.feil?.kode, 'ugyldig');
lik('arket er ute: nå lages den', [(await skriv('ark', a.id)).j.lapper[0].steg, (await eier.v('ordre', { id: a.id })).j.gjort.sjekk !== null], ['hekle', true]);
lik('da kan ikke kjøperen endre ordene, men avbestille', (({ kanEndreOrd, kanAvbestille }) => [kanEndreOrd, kanAvbestille])((await gjest.api('min', { nokkel: r1.j.bestillingNokkel })).j), [false, true]);

// ---------- Merkelappen: sjekkes av den som har hamsteren i hånden, uten innlogging ----------
const ute = new Klient(), skann = async (k = merkelapp) => ute.api('hilsen', { nokkel: k }), svar = async (s, k = merkelapp) => { ute.ip = '10.0.3.' + (++ipNr); return ute.api('min/endre', { nokkel: k, lapp: s }); }, naa = async (id = a.id) => (await eier.v('ordre', { id })).j;
const m1 = (await skann()).j.lapp;
lik('merkelappen viser hva som skal lages', [m1.tilstand, m1.nr, m1.hamster.id, m1.brodering, m1.oppskrift === arket.oppskrift, m1.ferdigSenest === arket.ferdigSenest], ['lages', a.nr, 'skjev', 'Glad i deg', true, true]);
er('men aldri hvem den er til, hvem den er fra eller hva hilsenen sier', !/Nordmann|\bOla\b|Storgata|0155|Oslo|\bKari\b|Kjersti|eksempel|Jeg tenker på deg/i.test(JSON.stringify(m1)) && !JSON.stringify(m1).includes(r1.j.hilsenNokkel), JSON.stringify(m1).slice(0, 500));
er('tre hamstere og tre tekster å velge mellom, og de riktige er med', m1.valg.hamstere.length === 3 && new Set(m1.valg.hamstere.map((h) => h.id)).size === 3 && m1.valg.hamstere.every((h) => h.bilde && h.navn) && m1.valg.hamstere.some((h) => h.id === 'skjev') && m1.valg.ord.length === 3 && m1.valg.ord.includes('Glad i deg'), JSON.stringify(m1.valg));
lik('i samme rekkefølge hver gang', (await skann()).j.lapp.valg, m1.valg);
{ const v = (await db`select hh.tag_choices(o, 'x' || i) v from hh.orders o, generate_series(1, 300) i where o.id = ${a.id}`).map((x) => x.v), plasser = (finn) => [0, 1, 2].map((p) => v.filter((x) => finn(x) === p).length), p = [plasser((x) => x.hamstere.findIndex((h) => h.id === 'skjev')), plasser((x) => x.ord.indexOf('Glad i deg'))];
  er('det riktige svaret står like ofte på hver plass', p.flat().every((n) => n > 65 && n < 135), JSON.stringify(p));
  const byttet = (t) => t.length === 'Glad i deg'.length ? [...t].filter((c, i) => c !== 'Glad i deg'[i]).length : 99; er('ett av svarene er de samme ordene med én bokstav byttet ut', v.every((x) => x.ord.length === 3 && x.ord.filter((t) => byttet(t) === 1).length === 1), JSON.stringify(v.find((x) => x.ord.filter((t) => byttet(t) === 1).length !== 1)?.ord)); }
lik('alle bokstaver og tall blir til noe annet, og bare tegn gir ingenting', (await db`select (select count(*)::int from regexp_split_to_table('aeiouyæøåbdfgkmnprtvlAEIOUYÆØÅBDFGKMNPRTVL0123456789', '') c where hh.almost(c, 'x') is distinct from c and char_length(hh.almost(c, 'x')) = 1) n, hh.almost('?! :)', 'x') t, hh.almost('', 'x') u`)[0], { n: 52, t: null, u: null });
lik('halve koden virker ikke', [(await skann(merkelapp.slice(0, 32))).s, (await svar({ svar: {} }, merkelapp.slice(0, 32))).s, (await svar({ svar: {} }, 'f'.repeat(38))).s, (await svar({ svar: {} }, r1.j.bestillingNokkel)).s], [404, 404, 404, 404]);
for (const [navn, s, galt] of [['feil ord', { hamster: 'skjev', ord: 'Savner deg' }, ['ord']], ['feil hamster', { hamster: 'polse', ord: 'Glad i deg' }, ['hamster']], ['«ingen av disse» og «noe annet»', {}, ['hamster', 'ord']], ['nesten riktige ord', { hamster: 'skjev', ord: 'glad i deg' }, ['ord']]]) {
  const r = (await svar({ svar: s })).j; lik('stopper ved ' + navn, [r.stemmer, r.galt, r.lapp.tilstand, (await naa()).steg], [false, galt, 'lages', 'hekle']); }
er('«I dag» sier at noe ikke stemte, og loggen sier hva, uten å gjenta ordene', (await eier.v('idag')).j.ordrer.find((x) => x.id === a.id).lappFeil !== null && /Lappen stemte ikke da den ble skannet: ordene på magen var andre/.test(JSON.stringify((await naa()).logg)) && !/Savner deg/.test(JSON.stringify((await naa()).logg)));
{ const r = (await svar({ svar: riktig(arket) })).j, o = await naa(); lik('alt stemmer: ferdig laget', [r.stemmer, r.lapp.tilstand, o.steg, o.lappFeil, o.erHeklet], [true, 'ferdig', 'pakke', null, true]); }
lik('ett trykk til gjør ingenting', [(await svar({ svar: riktig(arket) })).j.stemmer, (await naa()).logg.filter((l) => /Ferdig laget/.test(l.tekst)).length], [true, 1]);
lik('når den er ferdig, kan den ikke avbestilles av kjøperen', (await gjest.api('min', { nokkel: r1.j.bestillingNokkel })).j.kanAvbestille, false);
lik('den som svarte, kan angre', [(await svar({ angre: true })).j.lapp.tilstand, (await naa()).steg, (await naa()).erHeklet], ['lages', 'hekle', false]); await svar({ svar: riktig(arket) });
await eier.v('ordre_endre', { id: a.id, brodering: 'Savner deg' });
{ const r = (await skann()).j.lapp; lik('nye ord: arket gjelder ikke, og lappen sier det uten å vise noe', [(await naa()).steg, (await naa()).arkGammelt, r.tilstand, 'brodering' in r, (await svar({ svar: riktig(arket) })).j.lapp.tilstand, (await eier.v('finn', { tekst: arket.lappLenke })).j.gammel], ['sjekk', true, 'gammel', false, 'gammel', true]); }
await eier.v('ordre_endre', { id: a.id, brodering: 'Glad i deg' }); lik('settes ordene tilbake, stemmer alt igjen', [(await naa()).steg, (await skann()).j.lapp.tilstand], ['pakke', 'ferdig']);

// ---------- Pakkingen: lappen en gang til, og kontrolltallet på adresselappen ----------
await eier.v('ordre_endre', { id: a.id, vent: 'Tomt for garn' });
lik('står på vent', [(await TRINN.pakke(a.id)).j.feil?.kode, (await skann()).j.lapp.tilstand, 'valg' in (await skann()).j.lapp && (await skann()).j.lapp.valg], ['vent', 'vent', null]);
await eier.v('ordre_endre', { id: a.id, vent: '' }); await db`update hh.orders set printed_at = null where id = ${a.id}`; await db`delete from hh.events where order_id = ${a.id} and kind = 'utskrift'`;
const [andre] = await papir((await db`select id from hh.orders where no = ${uten.j.nr}`)[0].id);
for (const [navn, mer, kode] of [['uten å skanne lappen', { lapp: '' }, 'mangler'], ['med lappen til en annen', { lapp: andre.lappLenke }, 'feil_lapp'], ['med lenken til hilsenen i stedet for lappen', { lapp: r1.j.hilsenNokkel }, 'feil_lapp'], ['med en gammel lapp', { lapp: merkelapp.slice(0, 32) + '000000' }, 'feil_lapp'], ['når ordene er andre', { svar: { hamster: 'skjev', ord: 'Savner deg' } }, 'stemmer_ikke'], ['uten svar', { svar: undefined }, 'stemmer_ikke'], ['uten adresselapp', {}, 'rekkefolge']])
  lik('kan ikke pakkes ' + navn, [(await pakk(a.id, mer)).j.feil?.kode, (await naa()).steg], [kode, 'pakke']);
lik('to om gangen går ikke', (await eier.v('steg', { ids: [a.id, andre.id], steg: 'pakke' })).j.feil?.kode, 'ugyldig');
await skriv('adresse', a.id);
for (const nr of ['', andre.nr, andre.kontroll, a.nr, '1']) { const f = (await pakk(a.id, { adresselapp: nr })).j.feil; lik('feil nummer på adresselappen: «' + nr + '»', [f?.kode, f?.felt, f?.melding.includes(a.nr)], ['feil_adresselapp', 'adresselapp', false]); }
lik('feil postnummer på lappen fra Posten', (await pakk(a.id, { postnr: '0001' })).j.feil?.kode, 'feil_adresselapp');
{ const r = (await eier.v('lapp_svar', { id: a.id, pakke: true, svar: { hamster: 'glis', ord: 'Glad i deg' } })).j; lik('den som pakker, sier at hamsteren er en annen', [r.stemmer, r.galt, (await naa()).steg, (await naa()).lappFeil !== null, /da den skulle pakkes: det var en annen hamster/.test(JSON.stringify((await naa()).logg))], [false, ['hamster'], 'pakke', true, true]); }
lik('da sier ikke merkelappen at alt stemte, men spør på nytt', [(await skann()).j.lapp.tilstand, (await skann()).j.lapp.valg.ord.length], ['lages', 3]);
lik('og hilsenen kan ikke meldes før pakken er lukket', (await gjest.api('hilsen/meld', { nokkel: merkelapp, grunn: 'Nei' })).s, 404);
er('den som pakker, får andre svar å velge mellom enn den som heklet', JSON.stringify((await eier.v('lapp', { id: a.id, pakke: true })).j.lapp.valg) !== JSON.stringify(m1.valg));
lik('merkelappen åpner ikke hilsenen før pakken er lukket', 'tekst' in (await skann()).j, false);
lik('pakket, med mellomrom i tallet', (({ steg, lappFeil }) => [steg, lappFeil])((await pakk(a.id, { adresselapp: (await papir(a.id))[0].kontroll.replace(/^../, '$& ') + ' ' })).j.ordrer?.[0] || {}), ['sende', null]);
{ const r = (await skann()).j; lik('nå åpner merkelappen hilsenen', [r.tekst, r.hamster, r.brodering], ['Hei!\nJeg tenker på deg.', 'skjev', 'Glad i deg']); er('uten adresse, e-post eller ordre', !/Storgata|eksempel|TEST-/i.test(JSON.stringify(r))); }
lik('men siden i Verkstedet får den ikke', (({ lapp, tekst }) => [lapp?.tilstand, tekst])((await skann(merkelapp + '.lapp')).j), ['pakket', undefined]);
lik('og lappen kan ikke svare mer', [(await svar({ svar: riktig(arket) })).j.lapp.tilstand, (await svar({ angre: true })).j.lapp.tilstand, (await naa()).steg], ['pakket', 'pakket', 'sende']);
lik('sendt', (await steg('sende', { sporing: ' 7035 abc ' })).j.ordrer?.[0].steg, 'sendt');
let d = (await eier.v('ordre', { id: a.nr })).j;
er('sporing og melding til kjøperen', d.sporing === '7035ABC' && d.meldinger.some((m) => m.type === 'sendt' && /sporing\/7035ABC/.test(m.tekst)));
er('hilsenen vises ikke for verkstedet', d.hilsen.tegn > 0 && !JSON.stringify(d).includes('Jeg tenker på deg'));
lik('hilsenen kan ikke åpnes', (await eier.v('hilsen_vis', { id: a.id })).s, 403);
await gjest.api('hilsen', { nokkel: r1.j.hilsenNokkel }); lik('mottakeren melder fra', (await gjest.api('hilsen/meld', { nokkel: r1.j.hilsenNokkel, grunn: 'Ekkel' })).s, 200);
lik('meldt hilsen kan ses, og loggføres', (await eier.v('hilsen_vis', { id: a.id })).j.tekst, 'Hei!\nJeg tenker på deg.');
await eier.v('hilsen_skjul', { id: a.id, skjul: true }); lik('skjult hilsen er borte', (await gjest.api('hilsen', { nokkel: r1.j.hilsenNokkel })).s, 404);
d = (await eier.v('ordre', { id: a.id })).j; er('loggen viser alt', ['apnet', 'meldt', 'hilsen', 'steg', 'vent'].every((t) => d.logg.some((l) => l.type === t)));
lik('angre sending', (await steg('sende', { angre: true })).j.ordrer?.[0].steg, 'sende');
lik('finn fra skannet merkelapp', (({ nr, treff, gammel }) => [nr, treff, gammel])((await eier.v('finn', { tekst: arket.lappLenke })).j), [a.nr, 'lapp', false]);
lik('en lapp fra før arkene kom, finnes også', (({ nr, treff }) => [nr, treff])((await eier.v('finn', { tekst: `${BASE}/hilsen.html#${r1.j.hilsenNokkel}` })).j), [a.nr, 'lenke']);
lik('finn fra nummer', (await eier.v('finn', { tekst: a.nr.slice(5) })).j.id, a.id);
lik('søk', (await eier.v('ordrer', { filter: 'alle', sok: 'bergen' })).j.ordrer.map((x) => x.nr), [o2.nr]);
lik('søk på den som har bestilt', (await eier.v('ordrer', { filter: 'alle', sok: 'KJØPERSEN' })).j.ordrer.some((x) => x.nr === r1.j.nr && x.kjoper === 'Kjersti Kjøpersen'), true);
lik('søk med prosenttegn', (await eier.v('ordrer', { filter: 'alle', sok: '%' })).j.antall, 0);

// ---------- Kjøperen ----------
const min = uten.j.bestillingNokkel, min2 = styre.j.bestillingNokkel;
lik('en tom mage kan få ord', [(await gjest.api('min', { nokkel: min })).j.kanEndreOrd, (await gjest.api('min/endre', { nokkel: min, brodering: 'Hei' })).j.brodering], [true, 'Hei']);
lik('emoji stoppes også når ordene endres', (await gjest.api('min/endre', { nokkel: min, brodering: 'Hei 🐹' })).j.feil?.felt, 'brodering');
lik('siden sier hva slags hilsen som ble med, men ikke hva som står der', (({ hilsen: h, ...r }) => [h, /tenker på deg/.test(JSON.stringify(r))])((await gjest.api('min', { nokkel: min2 })).j), ['tekst', false]);
er('min bestilling', (await gjest.api('min', { nokkel: min2 })).j.kanEndreOrd === true);
lik('endre ordene', (await gjest.api('min/endre', { nokkel: min2, brodering: 'Unnskyld' })).j.brodering, 'Unnskyld');
const mid = (await db`select id from hh.orders where no = ${styre.j.nr}`)[0].id;
await TRINN.sjekk(mid); { const r = await gjest.api('min/endre', { nokkel: min2, brodering: 'Nei' }); lik('for sent å endre ordene når arket er skrevet ut', [r.s, /begynt å lage den/.test(r.j.feil?.melding)], [409, true]); }
const melding = async (nr, type) => (await eier.v('ordre', { id: nr })).j.meldinger.find((m) => m.type === type);
await eier.v('ordre_endre', { id: mid, brodering: 'Sett deg', epost: 'ny@eksempel.no' });
const klar = await melding(styre.j.nr, 'bekreftelse');
er('en melding som venter, følger endringene', klar.status === 'sendt' || (/«Sett deg»/.test(klar.tekst) && klar.til === 'ny@eksempel.no'), klar.tekst);
await TRINN.sjekk(mid); await eier.v('avbestill', { id: mid, grunn: 'Prøve' });
lik('avbestilt mens arket er ute: «I dag» sier at noen må hente det', (await eier.v('idag')).j.stoppet.find((x) => x.nr === styre.j.nr), { nr: styre.j.nr, hylle: null });
await eier.v('avbestill', { id: mid, angre: true }); lik('tatt opp igjen: arket skrives ut på nytt', (await eier.v('ordre', { id: mid })).j.steg, 'sjekk');
er('angret avbestilling får meldingene sine tilbake', ['klar', 'sendt'].includes((await melding(styre.j.nr, 'bekreftelse')).status) && (await melding(styre.j.nr, 'avbestilt'))?.status !== 'klar');
lik('avbestille', (await gjest.api('min/endre', { nokkel: min, avbestill: true })).j.steg, 'avbestilt');
lik('avbestilt hilsen er stengt', (await gjest.api('hilsen', { nokkel: uten.j.hilsenNokkel })).s, 404);

// ---------- Roller ----------
const lenke = (await eier.v('inviter', { navn: 'Hanne Hekler', rolle: 'hekler' })).j, hekler = new Klient();
await hekler.api('invitasjon/bruk', { kode: lenke.kode, epost: 'hanne@eksempel.no', navn: '', passord: 'enda-et-langt-passord' });
lik('hekleren er inne', (await hekler.api('meg')).j, { ...(await hekler.api('meg')).j, navn: 'Hanne Hekler', rolle: 'hekler' });
const hi = await hekler.v('idag'); er('hekleren ser ikke personopplysninger', hi.s === 200 && !/Nordmann|Hansen|eksempel\.no|Storgata|Bryggen|"sum"/.test(JSON.stringify(hi.j)), JSON.stringify(hi.j).slice(0, 300));
for (const h of ['ordrer', 'lapper', 'innstillinger', 'folk', 'meldinger', 'tall', 'eksport', 'ordre_endre', 'avbestill', 'hilsen_vis', 'inviter', 'rydd_prove']) lik('hekleren får ikke: ' + h, (await hekler.v(h, { id: a.id, ids: [a.id] })).s, 403);
{ const r = await hekler.v('ordre', { id: a.id }), t = JSON.stringify(r.j.logg); er('hekleren ser i loggen at den er sendt, men ikke sporingsnummeret', r.s === 200 && /"Sendt"/.test(t) && !/7035/.test(t), t.slice(0, 400)); }
lik('hekleren får ikke sende', (await hekler.v('steg', { ids: [a.id], steg: 'sende' })).s, 403);
{ const o = (await k.api('bestilling', ordre({ hamster: 'glis', brodering: 'Takk for deg' }))).j, id = (await db`select id from hh.orders where no = ${o.nr}`)[0].id, ser = async () => (await hekler.v('idag')).j.ordrer.some((x) => x.id === id);
  lik('hekleren ser den ikke før arket er skrevet ut', await ser(), false); await TRINN.sjekk(id); lik('men da ser de den', await ser(), true);
  const l = (await hekler.v('lapp', { id })).j; er('hekleren får oppskriften og svarene, men ikke hvem den er til', /Kropp og hode/.test(l.lapp.oppskrift) && l.lapp.valg.ord.length === 3 && !/Nordmann|Storgata|eksempel/.test(JSON.stringify(l)));
  lik('hekleren kan ikke svare for den som pakker', (await hekler.v('lapp_svar', { id, pakke: true, svar: riktig(l.lapp) })).s, 403);
  const s = (await hekler.v('lapp_svar', { id, svar: riktig(l.lapp) })).j; lik('hekleren skanner, og den er ferdig', [s.stemmer, s.steg, s.lapp.tilstand, await ser()], [true, 'pakke', 'ferdig', false]);
  lik('loggen sier hvem', (await eier.v('ordre', { id })).j.logg.find((x) => /Ferdig laget/.test(x.tekst)).hvem, 'Hanne Hekler');
  lik('og de kan angre', (await hekler.v('steg', { ids: [id], steg: 'hekle', angre: true })).j.ordrer?.[0].steg, 'hekle');
  await eier.v('avbestill', { id }); k.ip = '10.0.1.' + (++ipNr); }
const hid = (await eier.v('folk')).j.folk.find((f) => f.rolle === 'hekler').id;
await eier.v('folk_endre', { id: hid, aktiv: false }); lik('stengt ute med en gang', (await hekler.v('idag')).s, 401);
lik('siste eier kan ikke fjernes', (await eier.v('folk_endre', { id: e1.j.id, rolle: 'verksted' })).s, 400);
const bytt = (await eier.v('inviter', { bruker: e1.j.id })).j; const e2 = new Klient();
lik('nytt passord med lenke', (await e2.api('invitasjon/bruk', { kode: bytt.kode, passord: 'helt-nytt-langt-passord' })).s, 200);
lik('gamle økter stenges', (await eier.api('meg')).s, 401); eier.kaker = e2.kaker;

// ---------- CMS ----------
const bilde = (await eier.v('bilde', { mime: 'image/webp', storrelse: 10 })).j;
await fetch(bilde.url, { method: 'PUT', body: Buffer.from('RIFFxxxxWEBP'), headers: { 'content-type': 'image/webp' } });
lik('bildet vises', (await gjest.kall(bilde.bilde)).s, 200);
lik('ikke bilde', (await eier.v('bilde', { mime: 'image/svg+xml' })).s, 400);
lik('hamster uten bilde kan ikke vises', (await eier.v('hamster_lagre', { navn: 'Rarehamsteren', aktiv: true })).j.feil?.felt, 'bilde');
const ny = (await eier.v('hamster_lagre', { navn: 'Rarehamsteren', bildePath: bilde.path, mage: { x: 50, y: 60, w: 40 }, aktiv: true, tekster: { varm: { line: 'Er litt rar.' }, frekk: { line: 'Rar.', mark: 'x' } } })).j;
er('ny hamster i butikken', (await k.api('innhold?side=varm')).j.hamstere.some((h) => h.id === ny.id && h.tekst.line === 'Er litt rar.' && h.bilde === bilde.bilde));
const laget = (await eier.v('laget_lagre', { hamster: 'polse', bildePath: bilde.path, publisert: true, lagetAv: 'Hanne' })).j, vist = (await k.api('innhold?side=frekk')).j;
er('laget hamster vises på nettsiden, uten navn på den som laget den', vist.laget.length === 1 && !JSON.stringify(vist).includes('Hanne'));
await eier.v('laget_lagre', { id: laget.id, ordre: (await db`select id from hh.orders where no = ${o2.nr}`)[0].id });
lik('fra hylla til bestilling', (await eier.v('ordre', { id: o2.nr })).j.laget?.nr, laget.nr);
await eier.v('laget_lagre', { id: laget.id, ordre: '' }); const uh = (await eier.v('ordre', { id: o2.nr })).j;
lik('tilbake på hylla: bestillingen må hekles igjen', [uh.laget, uh.gjort.hekle], [null, null]);
lik('oppskriften kan rettes, og kommer ikke ut i butikken', [(await eier.v('hamster_lagre', { id: ny.id, oppskrift: 'Kropp\r\n1. omg: 6 fm (6)' })).j.oppskrift, /omg: 6 fm|oppskrift/.test(JSON.stringify((await k.api('innhold?side=varm')).j))], ['Kropp\n1. omg: 6 fm (6)', false]);
lik('men ikke bli for lang til arket', (await eier.v('hamster_lagre', { id: ny.id, oppskrift: 'x'.repeat(6001) })).j.feil?.felt, 'oppskrift');
await eier.v('tekst_lagre', { side: 'varm', tekster: { 'topp.tittel': 'Ny <b>tittel</b>' } }); lik('tekst endret', (await k.api('innhold?side=varm')).j.tekster, { 'topp.tittel': 'Ny <b>tittel</b>' });
await eier.v('tekst_lagre', { side: 'varm', tekster: { 'topp.tittel': null } }); lik('tilbake til originalen', (await k.api('innhold?side=varm')).j.tekster, {});
await eier.v('innstilling_lagre', { nokkel: 'priser', verdi: { hamster: 499, brodering: 0, frakt: 0 } }); lik('ny pris gjelder', (await k.api('bestilling', ordre())).j.feil?.felt, '499');
await eier.v('innstilling_lagre', { nokkel: 'priser', verdi: { hamster: 449, brodering: 0, frakt: 0 } });
lik('betaling kan ikke slås på herfra', (await eier.v('innstilling_lagre', { nokkel: 'betaling', verdi: { aktiv: true } })).s, 403);
await eier.v('innstilling_lagre', { nokkel: 'butikk', verdi: { apen: false, melding: 'Juleferie' } }); lik('stengt butikk', (await k.api('bestilling', ordre())).j.feil?.melding, 'Juleferie');
await eier.v('innstilling_lagre', { nokkel: 'butikk', verdi: { apen: true, melding: '', maks: '' } });
const mal = (await eier.v('maler')).j.maler.find((m) => m.type === 'spor_adresse' && m.side === 'varm');
const spor = await k.api('bestilling', ordre({ mottaker: { modus: 'spor', navn: 'Liv Hansen', mobil: '900 00 000' } }));
lik('adressen: skrevet, ikke spurt ennå', (({ adresseMeldingKlar: a, adresseSpurt: b }) => [a, b])((await eier.v('ordre', { id: spor.j.nr })).j), [true, null]);
const etter = (await eier.v('mal_lagre', { type: 'spor_adresse', side: 'varm', emne: '', tekst: 'Hei {{fornavn}}! {{adresselenke}}' })).j.maler.find((m) => m.type === 'spor_adresse' && m.side === 'varm');
er('ny mal gjelder også det som ligger klart, og originalen huskes', /^Prøve: Hei Liv! http/.test((await melding(spor.j.nr, 'spor_adresse')).tekst) && etter.originalTekst === mal.tekst);
await eier.v('melding', { id: (await melding(spor.j.nr, 'spor_adresse')).id, status: 'sendt' });
er('adressen: spurt', (await eier.v('ordre', { id: spor.j.nr })).j.adresseSpurt !== null);
const lur = await k.api('bestilling', ordre({ brodering: '{{adresselenke}}' })); er('kunden kan ikke skrive felter inn i meldingene', !/adresse\.html/.test((await melding(lur.j.nr, 'bekreftelse')).tekst));
er('ingen hemmeligheter i innstillingene', !/"dor"|"rydd"/.test(JSON.stringify((await eier.v('innstillinger')).j)));
er('tall', (await eier.v('tall', { prove: true })).j.bestillinger > 3); er('eksport', (await eier.v('eksport', { prove: true })).j.rader.every((r) => /hamsteren$/.test(r.type) && r.hamster === 449));
lik('ukjent handling', (await eier.v('finnes_ikke')).s, 400);

// ---------- To som jobber samtidig ----------
const nyordre = async (mer) => { k.ip = '10.0.2.' + (++ipNr); const r = (await k.api('bestilling', ordre(mer))).j; return { ...r, id: (await db`select id from hh.orders where no = ${r.nr}`)[0].id }; };
const se = async (o) => (await eier.v('ordre', { id: o.id })).j, gjor = async (o, ...s) => { let r; for (const x of s) r = await TRINN[x](o.id); return r; };
const p1 = await nyordre({ mottaker: { navn: 'Aud Berg', modus: 'spor', mobil: '41234567' } }); await gjor(p1, 'sjekk', 'hekle'); const forst = await se(p1);
lik('uten adresse kan den lages, men ikke pakkes', (await pakk(p1.id)).j.feil?.kode, 'mangler_adresse');
await gjest.api('adresse/lagre', { nokkel: p1.adresseNokkel, adresse: 'Rett vei 1', postnr: '5003', sted: 'Bergen' });
lik('siden sto åpen: pakkingen stoppes når adressen er ny', (await pakk(p1.id, { rev: { [p1.id]: forst.rev } })).j.feil?.kode, 'endret'); lik('men det som er laget, gjelder fortsatt', (await se(p1)).steg, 'pakke');
lik('og kjøperen skriver ikke over det mottakeren svarte', (await gjest.api('min/endre', { nokkel: p1.bestillingNokkel, navn: 'Aud Berg', adresse: 'Feil vei 9', postnr: '0155', sted: 'Oslo', ventet: true })).j.feil?.kode, 'besvart');
lik('adressen er mottakerens', (await se(p1)).adresse, 'Rett vei 1');
const lest = await se(p1); lik('med riktig stempel går det', [(await eier.v('lapper', { ids: [p1.id], skrevetUt: 'adresse', rev: { [p1.id]: lest.rev } })).s, (await pakk(p1.id, { rev: { [p1.id]: lest.rev } })).j.ordrer?.[0].steg], [200, 'sende']);
await eier.v('ordre_endre', { id: p1.id, adresse: 'Ny vei 2', postnr: '5003', sted: 'Bergen' }); const flyttet = await se(p1);
lik('ny adresse etter pakking: ny adresselapp og pakkes på nytt', [flyttet.steg, flyttet.skrevetUt, flyttet.adresselappGammel], ['pakke', null, true]);
er('den gamle adressen står i loggen', flyttet.logg.some((l) => /før: Aud Berg, Rett vei 1, 5003 Bergen/.test(l.tekst)));
lik('en gammel adresselapp kan ikke merkes som skrevet ut', (await eier.v('lapper', { ids: [p1.id], skrevetUt: 'adresse', rev: { [p1.id]: lest.rev } })).j.feil?.kode, 'endret');
lik('gammel adresselapp: kan ikke pakkes, heller ikke fra en fersk side', (await pakk(p1.id)).j.feil?.kode, 'rekkefolge'); lik('men lappen fra Posten kan brukes', (await pakk(p1.id, { postnr: '5003', navn: (await se(p1)).mottaker, adresselapp: '' })).j.ordrer?.[0].steg, 'sende'); await eier.v('steg', { ids: [p1.id], steg: 'pakke', angre: true }); await skriv('adresse', p1.id);
await gjor(p1, 'pakke', 'sende'); lik('en sendt pakke kan ikke få ny adresse', (await eier.v('ordre_endre', { id: p1.id, adresse: 'X', postnr: '0155', sted: 'Oslo' })).j.feil?.kode, 'sendt');
lik('men sporingsnummeret kan legges til', (await eier.v('ordre_endre', { id: p1.id, sporing: 'CS 1' })).j.sporing, 'CS1');
const p2 = await nyordre({}); await gjor(p2, 'sjekk', 'hekle', 'pakke');
lik('bare det siste steget kan angres', (await eier.v('steg', { ids: [p2.id], steg: 'hekle', angre: true })).j.feil?.kode, 'rekkefolge');
for (const [navn, frist] of [['en dag som er passert', '2026-01-05'], ['en søndag', '2027-08-01']]) lik('fristen kan ikke være ' + navn, (await eier.v('ordre_endre', { id: p2.id, frist })).j.feil?.felt, 'frist');

{ const x = await nyordre({}); await gjor(x, 'sjekk', 'hekle', 'pakke'); const f = await se(x), rett = (d) => eier.v('ordre_endre', { id: x.id, ...d }), naa = async () => (await se(x)).steg, ut = [];
  await rett({ mottaker: 'Feil Navn' }); ut.push(await naa()); await rett({ mottaker: f.mottaker, angre: true }); ut.push(await naa(), (await se(x)).adresselappGammel);
  await rett({ brodering: 'Andre ord' }); ut.push(await naa()); await rett({ brodering: f.brodering, angre: true }); ut.push(await naa());
  lik('endret etter pakking og angret med en gang: esken er i orden slik den er', ut, ['pakke', 'sende', false, 'sjekk', 'sende']);
  await eier.v('steg', { ids: [x.id], steg: 'sende' }); await eier.v('steg', { ids: [x.id], steg: 'sende', angre: true }); await rett({ mottaker: 'Feil Navn' }); await rett({ mottaker: f.mottaker, angre: true }); lik('også når den var meldt sendt ved en feil først', await naa(), 'sende');
  await rett({ mottaker: 'Feil Navn' }); await eier.v('lapper', { ids: [x.id], skrevetUt: 'adresse', rev: { [x.id]: (await se(x)).rev } }); await rett({ mottaker: f.mottaker, angre: true }); lik('men ikke når en ny adresselapp er skrevet ut', await naa(), 'pakke'); await pakk(x.id, { postnr: f.postnr, adresselapp: '' }); lik('pakket med lappen fra Posten', await naa(), 'sende');
  await rett({ mottaker: 'Feil Navn' }); await rett({ adresse: 'Annen vei 3', postnr: '5003', sted: 'Bergen' }); await rett({ mottaker: f.mottaker, angre: true }); lik('men ikke når noe mer er endret', await naa(), 'pakke'); await eier.v('avbestill', { id: x.id }); }

// ---------- Hylla: en heklet hamster forsvinner ikke ----------
const hylla = async () => (await eier.v('laget')).j.laget;
const bort = (await eier.v('avbestill', { id: p2.id, grunn: 'Angret seg' })).j, paa = (await hylla()).find((m) => m.nr === bort.paaHylla);
lik('avbestilt etter at den var ferdig: på hylla med ordene på', [paa?.ord, paa?.hamster, paa?.ordre], ['Glad i deg', 'skjev', null]);
const p3 = await nyordre({ brodering: 'Noe annet' }), p4 = await nyordre({}), p5 = await nyordre({ hamster: 'polse' });
lik('den passer ikke til andre ord', (await eier.v('laget_lagre', { id: paa.id, ordre: p3.id })).j.feil?.kode, 'opptatt');
lik('og ikke til en annen hamster', (await eier.v('laget_lagre', { id: paa.id, ordre: p5.id })).j.feil?.kode, 'opptatt');
await eier.v('laget_lagre', { id: paa.id, ordre: p4.id }); lik('fra hylla: arket sier hvilken som skal hentes, og lappen må skannes likevel', (({ steg, erHeklet, laget }) => [steg, erHeklet, laget.nr, laget.ord])(await se(p4)), ['sjekk', true, paa.nr, 'Glad i deg']);
await gjor(p4, 'sjekk', 'hekle'); lik('en fra hylla går videre når lappen stemmer', (await se(p4)).steg, 'pakke');
await eier.v('steg', { ids: [p4.id], steg: 'hekle', angre: true }); lik('angres det, er den fortsatt heklet', (({ steg, erHeklet }) => [steg, erHeklet])(await se(p4)), ['hekle', true]);
{ const x = await nyordre({}); await gjor(x, 'sjekk'); const h = (await eier.v('laget_lagre', { hamster: 'skjev' })).j; await eier.v('laget_lagre', { id: h.id, ordre: x.id }); lik('får den en fra hylla etter at arket er skrevet ut, må arket skrives ut på nytt', (({ steg, arkGammelt }) => [steg, arkGammelt])(await se(x)), ['sjekk', true]);
  await gjor(x, 'sjekk'); await eier.v('laget_lagre', { id: h.id, ordre: '' }); lik('og en gang til når den legges tilbake', (({ steg, arkGammelt, erHeklet }) => [steg, arkGammelt, erHeklet])(await se(x)), ['sjekk', true, false]);
  await gjor(x, 'sjekk'); await eier.v('laget_lagre', { hamster: 'skjev', ordre: x.id }); lik('men et bilde av den man lager, endrer ikke arket', (({ steg, arkGammelt }) => [steg, arkGammelt])(await se(x)), ['hekle', false]); await eier.v('avbestill', { id: x.id }); }
lik('samme hamster kan ikke gå til to', (await eier.v('laget_lagre', { id: paa.id, ordre: p2.id })).s, 404);
await eier.v('avbestill', { id: p2.id, angre: true }); lik('tatt opp igjen, men hamsteren er brukt: må hekles på nytt', (({ steg, erHeklet }) => [steg, erHeklet])(await se(p2)), ['sjekk', false]);
await eier.v('avbestill', { id: p4.id }); await eier.v('avbestill', { id: p4.id, angre: true }); lik('angret med en gang: får hamsteren sin tilbake', (await se(p4)).laget?.nr, paa.nr);

// ---------- Kjøperen angrer på kjøpet, og hamsteren kommer i retur ----------
const retur = await nyordre({ brodering: '' }); await gjor(retur, 'sjekk', 'hekle', 'pakke', 'sende');
lik('en sendt bestilling kan ikke avbestilles før den er tilbake', (await eier.v('avbestill', { id: retur.id })).j.feil?.kode, 'sendt');
await eier.v('steg', { ids: [retur.id], steg: 'sende', angre: true }); const tilbake = (await eier.v('avbestill', { id: retur.id, grunn: 'Angret på kjøpet' })).j, hjemme = (await hylla()).find((m) => m.nr === tilbake.paaHylla);
lik('i retur: på hylla, uten ord', [hjemme?.ord, hjemme?.hamster, hjemme?.ordre], ['', 'skjev', null]);
lik('og hilsenen kan ikke åpnes lenger', (await gjest.api('hilsen', { nokkel: retur.hilsenNokkel })).s, 404);
const nesteKunde = await nyordre({ brodering: '' }); lik('hamsteren kan brukes til neste kunde', (await eier.v('laget_lagre', { id: hjemme.id, ordre: nesteKunde.id })).s, 200);
await gjor(p3, 'sjekk', 'hekle'); const foer = (await hylla()).length, byttetTil = (await eier.v('ordre_endre', { id: p3.id, hamster: 'polse' })).j;
lik('svaret sier hvilket nummer den gamle fikk på hylla', byttetTil.paaHylla, Math.max(...(await hylla()).map((m) => m.nr)));
lik('byttet hamster: den gamle på hylla, og en ny må hekles', [(await hylla()).length - foer, (await se(p3)).erHeklet, (await se(p3)).steg], [1, false, 'sjekk']);
await eier.v('ordre_endre', { id: p3.id, hamster: 'skjev' }); lik('byttet tilbake: den som var heklet, er der ennå, men lappen må skannes igjen', [(await se(p3)).erHeklet, (await se(p3)).steg], [true, 'hekle']);
await gjor(p3, 'sjekk', 'hekle'); { const kode = (await papir(p3.id))[0].lappLenke.split('#')[1]; lik('angres skanningen, er den fortsatt heklet', [(await svar({ angre: true }, kode)).j.lapp.tilstand, (await se(p3)).erHeklet, (await se(p3)).steg], ['lages', true, 'hekle']); }

// ---------- Lappen fra Posten: flere pakker til det samme postnummeret ----------
{ const til = (navn) => nyordre({ mottaker: { navn, modus: 'har', adresse: 'Fabrikken 1', postnr: '9170', sted: 'Longyearbyen' } }), o = await til('Berit Berg'); await gjor(o, 'sjekk', 'hekle');
  const posten = async (mer) => { const r = (await pakk(o.id, { postnr: '9170', adresselapp: '', ...mer })).j; return r.feil ? [r.feil.kode, r.feil.felt, /Flere pakker|Stopp|passer på flere/.exec(r.feil.melding)?.[0]] : r.ordrer[0].steg; };
  lik('er den alene om postnummeret, er det nok', await posten(), 'sende'); await eier.v('steg', { ids: [o.id], steg: 'pakke', angre: true });
  await til('Berit Bakke'); lik('skal to dit, trengs navnet også', [await posten(), await posten({ navn: 'b' }), await posten({ navn: 'Bakke' }), await posten({ navn: 'berit' })], [['feil_adresselapp', 'navn', 'Flere pakker'], ['feil_adresselapp', 'navn', 'Flere pakker'], ['feil_adresselapp', 'navn', 'Stopp'], ['feil_adresselapp', 'navn', 'passer på flere']]);
  lik('så mye som skiller dem, er nok', await posten({ navn: ' berit  BERG ' }), 'sende');
  await eier.v('ordre_endre', { id: o.id, adresse: 'Fabrikken 2', postnr: '9170', sted: 'Longyearbyen' }); lik('med ny adresse er lappen fra Posten også gammel', [(await se(o)).steg, (await se(o)).adresselappGammel, (await se(o)).apnes], ['pakke', true, true]); }
// ---------- Kontrolltallet følger navnet og adressen, og to kan ikke pakke den samme ----------
{ const vidar = new Klient(), til = { navn: 'Kari Kontroll', modus: 'har', adresse: 'Lillegata 2', postnr: '0450', sted: 'Oslo' }, o = await nyordre({ mottaker: til }), lapp = async () => (await papir(o.id))[0], ny = (adresse) => eier.v('ordre_endre', { id: o.id, adresse, postnr: '0450', sted: 'Oslo' });
  await vidar.api('invitasjon/bruk', { kode: (await eier.v('inviter', { navn: 'Vidar Verksted', rolle: 'verksted' })).j.kode, epost: 'vidar@eksempel.no', navn: '', passord: 'nok-et-langt-passord' });
  await gjor(o, 'sjekk', 'hekle'); await skriv('adresse', o.id); const gml = (await lapp()).kontroll; er('kontrolltallet er fire sifre, og bare den som skriver ut, får det', /^\d{4}$/.test(gml) && !/"kontroll"/.test(JSON.stringify([await se(o), (await eier.v('idag')).j, (await eier.v('lapp', { id: o.id, pakke: true })).j])), gml);
  await ny('Nygata 99'); await skriv('adresse', o.id); const x = await lapp(), galt = String((+x.kontroll + 1) % 10000).padStart(4, '0');
  const av = async (hvem, adresselapp) => { const r = (await hvem.v('steg', { ids: [o.id], steg: 'pakke', rev: { [o.id]: x.rev }, lapp: x.lappLenke, svar: riktig(x), adresselapp })).j; return r.feil ? /ordrenummeret|Stopp|alt pakket av \S+/.exec(r.feil.melding)?.[0] || r.feil.kode : r.ordrer[0].steg; };
  lik('en gammel lapp med feil adresse stoppes, også når den nye er skrevet ut', [await av(eier, gml), await av(eier, o.nr)], ['Stopp', 'ordrenummeret']);
  lik('to trykk på samme knapp er ett steg, men to som står med hver sin hamster, får vite det', [await av(eier, x.kontroll), await av(eier, x.kontroll), await av(vidar, galt), await av(vidar, x.kontroll)], ['sende', 'sende', 'Stopp', 'alt pakket av ' + (await eier.api('meg')).j.navn.split(' ')[0]]);
  lik('og den er pakket én gang', (await se(o)).logg.filter((l) => l.tekst === 'Pakket').length, 1);
  const sende = (mer) => eier.v('steg', { ids: [o.id], steg: 'sende', ...mer }); await sende({ sporing: 'CS111222333NO' }); await sende({ angre: true }); const for_ = await se(o); await ny('Tilbake 1'); const under = await se(o); await TRINN.pakke(o.id); const etter = await se(o);
  lik('pakken kom i retur: esken må åpnes, og den får nytt sporingsnummer', [for_.sporing, for_.apnes, under.apnes, etter.steg, etter.apnes, etter.sporing], ['CS111222333NO', false, true, 'sende', false, null]); await eier.v('folk_endre', { id: (await vidar.api('meg')).j.id, aktiv: false }); }
{ const for_ = (await db`select value from hh.settings where key = 'forslag_varm'`)[0].value; await db`update hh.settings set value = '["Noe nytt"]' where key = 'forslag_varm'`; const ut = [];
  for (const brodering of ['Savner deg', '', 'Hsss!']) { const o = await nyordre({ brodering }); await skriv('ark', o.id); ut.push(new Set((await eier.v('lapp', { id: o.id })).j.lapp.valg.ord).size); }
  await db`update hh.settings set value = ${db.json(for_)} where key = 'forslag_varm'`; lik('med ett forslag i butikken er det fortsatt tre ord å velge mellom', ut, [3, 3, 3]); }
{ const o = await nyordre(), nett = new Klient(); await skriv('ark', o.id); nett.ip = '10.0.9.9'; const kode = (await papir(o.id))[0].lappLenke.split('#')[1], r = await Promise.all(Array.from({ length: 60 }, () => nett.api('min/endre', { nokkel: kode, lapp: { svar: {} } })));
  lik('et helt verksted kan svare fra det samme nettet', r.filter((x) => x.s === 429).length, 0); }
{ const o = await nyordre(); lik('to skriver ut det samme arket: den siste får vite det', [(await skriv('ark', o.id)).j.dobbelt, (await skriv('ark', o.id)).j.dobbelt], [[], [o.nr]]); }
// ---------- En gammel merkelapp kan henge på en hamster fra hylla, og havne hos en annen ----------
{ const o = await nyordre({ brodering: '', hilsen: { type: 'tekst', tekst: 'Bare til deg', visAvsender: false } }), lapp = async () => (await papir(o.id))[0].lappLenke.split('#')[1]; await gjor(o, 'sjekk', 'hekle'); const gml = await lapp();
  await eier.v('ordre_endre', { id: o.id, hamster: 'polse' }); await gjor(o, 'sjekk', 'hekle', 'pakke'); const ny = await lapp(), hva = async (k) => { const r = await gjest.api('hilsen', { nokkel: k }); return [r.s, r.j.tekst]; };
  lik('pakket: den nye merkelappen åpner hilsenen, den gamle gjør det ikke', [await hva(ny), await hva(gml), (await skann(gml + '.lapp')).j.lapp.tilstand], [[200, 'Bare til deg'], [404, undefined], 'gammel']);
  await gjor(o, 'sende'); lik('det samme når den er sendt', [await hva(ny), await hva(gml)], [[200, 'Bare til deg'], [404, undefined]]); }

// ---------- Mottakeren skanner, men ingen har merket den som pakket ----------
{ const o = await nyordre({ mottaker: { navn: 'Anne-Grethe Lie', modus: 'har', adresse: 'Lia 3', postnr: '5003', sted: 'Bergen' }, hilsen: { type: 'tekst', tekst: 'Bare til deg', visAvsender: false } }); await gjor(o, 'sjekk'); const kode = (await papir(o.id))[0].lappLenke.split('#')[1], jeg = (gave) => svar({ gave }, kode);
  er('siden viser arbeidet, og røper ingenting', (await skann(kode)).j.lapp.tilstand === 'lages' && !/Anne|Lie|Bare til deg/.test(JSON.stringify((await skann(kode)).j)));
  lik('feil postnummer, tomt felt og navnet på magen åpner ingenting', [(await jeg('5004')).j, (await jeg(' ')).j, (await jeg('Anne-Grethe')).j], [{ gave: false }, { gave: false }, { gave: false }]);
  { const r = (await jeg(' 5003 ')).j; lik('postnummeret på esken åpner hilsenen', [r.gave, r.side, r.nokkel === o.hilsenNokkel], [true, 'varm', true]); } er('loggen sier at den ikke var merket som pakket', /ikke merket som pakket/.test(JSON.stringify((await se(o)).logg)));
  lik('riktig svar bruker ikke opp forsøkene', [(await jeg('5003')).j.gave, (await jeg('5003')).j.gave, (await jeg('5003')).j.gave], [true, true, true]);
  for (const nr of ['0001', '0002', '0003', '0004', '0005']) await jeg(nr); lik('men etter fem gale er det slutt', (await jeg('5003')).j, { gave: false, forMange: true });
  lik('at den ble åpnet, slettes sammen med hilsenen', (await db`select kind, count(*)::int n from hh.events where order_id = ${o.id} and text like 'Mottakeren har hamsteren%' group by 1`)[0], { kind: 'apnet', n: 4 });
  await gjor(o, 'hekle', 'pakke'); lik('mottakeren kan melde fra med koden på lappen', [(await gjest.api('hilsen/meld', { nokkel: kode, grunn: 'Ekkel' })).s, (await se(o)).meldt], [200, true]); }

// ---------- Tapt svar, og meldinger ----------
const tapt = ordre({ brodering: 'Første' }); await k.api('bestilling', tapt); const rettet = ordre({ brodering: 'Andre', forrigeRef: [tapt.klientRef] }), sv = (await k.api('bestilling', rettet)).j;
lik('tapt svar og rettet innhold gir én hamster, den rettede', [sv.brodering, 'forste' in sv, (await db`select count(*)::int n from hh.orders where cancelled_at is null and client_ref in (${tapt.klientRef}, ${rettet.klientRef})`)[0].n], ['Andre', false, 1]);
{ const a1 = ordre({ brodering: 'Første' }), r1 = (await k.api('bestilling', a1)).j; await db`update hh.orders set checked_at = now() where no = ${r1.nr}`; const r2 = (await k.api('bestilling', ordre({ brodering: 'Andre', forrigeRef: [a1.klientRef] }))).j; lik('er noen i gang med den første, er det den som gjelder', [r2.nr, r2.brodering, r2.forste], [r1.nr, 'Første', true]); }
const kom = (await k.api('bestilling', ordre({ brodering: 'Andre', forrigeRef: [crypto.randomUUID()] }))).j; lik('kom den første aldri frem, gjelder den nye', [kom.brodering, 'forste' in kom], ['Andre', false]);
const p6 = await nyordre({ mottaker: { navn: 'Siv Dahl', modus: 'spor', mobil: '41234567' } }); await Promise.all([1, 2, 3].map(() => eier.v('melding_ny', { id: p6.id, type: 'spor_adresse' })));
lik('tre trykk gir ikke tre meldinger', (await se(p6)).meldinger.filter((m) => m.type === 'spor_adresse' && m.status === 'klar').length, 1);
lik('en melding som ikke passer, kan ikke lages', (await eier.v('melding_ny', { id: p6.id, type: 'sendt' })).j.feil?.kode, 'ugyldig');
lik('felt med feil i klammene lagres ikke', (await eier.v('mal_lagre', { type: 'bekreftelse', side: 'varm', emne: 'Hei', tekst: 'Hei {fornavn}} {{bestillingslenke}}' })).j.feil?.felt, 'tekst');
await Promise.all([p3, p4, p5, p6].flatMap((o) => [skriv('ark', p3.id, p4.id, p5.id, p6.id), skriv('ark', p6.id, p5.id, p4.id, p3.id), skriv('ark', o.id)])).then((r) => lik('mange på en gang i ulik rekkefølge', r.map((x) => x.s).filter((s) => s !== 200), []));

// ---------- Det som gjør hverdagen trygg: sporing, gamle lapper, notater og hylla ----------
const q1 = await nyordre({}), q2 = await nyordre({}), q3 = await nyordre({}); for (const q of [q1, q2, q3]) await gjor(q, 'sjekk', 'hekle', 'pakke');
lik('«Takk for bestillingen» venter fortsatt', (await se(q1)).meldinger.map((m) => [m.type, m.status]), [['bekreftelse', 'klar']]);
const alle = (await eier.v('steg', { ids: [q1.id, q2.id], steg: 'sende', sporinger: { [q1.id]: 'cs 111 222 333 no', [q2.id]: 'CS444555666NO' } })).j;
lik('to sendt samtidig, med hvert sitt sporingsnummer', [(await se(q1)).sporing, (await se(q2)).sporing, alle.sammeSpor], ['CS111222333NO', 'CS444555666NO', []]);
lik('når den er sendt, kommer ikke «takk» etterpå', (await se(q1)).meldinger.map((m) => [m.type, m.status]).sort(), [['bekreftelse', 'droppet'], ['sendt', 'klar']]);
await eier.v('steg', { ids: [q1.id], steg: 'sende', angre: true }); lik('angret: «takk» er tilbake, og «sendt» er borte', (await se(q1)).meldinger.map((m) => [m.type, m.status]), [['bekreftelse', 'klar']]);
lik('samme sporingsnummer på to pakker sies fra om', (await eier.v('steg', { ids: [q3.id], steg: 'sende', sporing: 'CS444555666NO' })).j.sammeSpor.map((x) => x.nr ?? x), [q2.nr]);
await eier.v('steg', { ids: [q1.id], steg: 'sende', sporinger: { [q1.id]: '' } }); lik('et tomt felt tar bort det gamle nummeret', (await se(q1)).sporing, null);

const q4 = await nyordre({}); await gjor(q4, 'sjekk'); await skriv('adresse', q4.id); lik('adresselappen er god', [(await se(q4)).skrevetUt !== null, (await se(q4)).adresselappGammel], [true, false]);
await eier.v('ordre_endre', { id: q4.id, adresse: 'Ny gate 7', postnr: '0155', sted: 'Oslo' }); lik('ny adresse: adresselappen er gammel, men arket er like godt', [(await se(q4)).skrevetUt, (await se(q4)).adresselappGammel, (await se(q4)).arkGammelt, (await se(q4)).steg], [null, true, false, 'hekle']);
await eier.v('ordre_endre', { id: q4.id, adresse: 'Storgata 1', postnr: '0155', sted: 'Oslo', angre: true }); lik('angret med en gang: adresselappen gjelder igjen', (await se(q4)).adresselappGammel, false);
await eier.v('notat', { id: q4.id, tekst: 'Rød nese' }); await eier.v('notat', { id: q4.id, tekst: 'Nei, blå' });
const iBunken = (await eier.v('idag')).j.ordrer.find((o) => o.id === q4.id); lik('det nyeste notatet står på lappen i bunken', [iBunken.notat?.tekst, iBunken.notat?.hvem], ['Nei, blå', 'Eva Eier']);
const q5 = await nyordre({ hamster: 'polse', brodering: 'Hylla' }), q6 = await nyordre({}); await gjor(q5, 'sjekk', 'hekle', 'pakke'); await eier.v('avbestill', { id: q5.id });
await skriv('ark', q5.id, q6.id).then((r) => lik('ett ark ble gammelt mens man skrev ut, det andre er godt', [r.j.endret, r.j.lapper.map((x) => x.steg).sort()], [[q5.nr], ['avbestilt', 'hekle']]));
const stoppet = (await eier.v('idag')).j.stoppet.find((x) => x.nr === q5.nr); er('avbestilt etter pakking: «I dag» sier hvor hamsteren er', stoppet && stoppet.hylle > 0 && stoppet.hylle === (await se(q5)).paaHylla, JSON.stringify(stoppet));
const nr = q4.nr.replace(/\D/g, ''); for (const sok of ['test ' + nr, 'TEST' + nr, 'test-' + nr]) lik('søk og skann forstår «' + sok + '»', [(await eier.v('ordrer', { filter: 'alle', sok })).j.ordrer[0]?.nr, (await eier.v('finn', { tekst: sok })).j.nr], [q4.nr, q4.nr]);

const lenke2 = (await eier.v('inviter', { navn: 'Hedda Hekler', rolle: 'hekler' })).j, hedda = new Klient(); await hedda.api('invitasjon/bruk', { kode: lenke2.kode, epost: 'hedda@eksempel.no', navn: '', passord: 'enda-et-langt-passord' });
lik('siden får vite om e-posten går av seg selv', typeof (await hedda.api('meg')).j.epostGaarSelv, 'boolean');
const hennes = (await hedda.v('laget_lagre', { hamster: 'skjev' })).j, andres = (await eier.v('laget_lagre', { hamster: 'skjev' })).j;
lik('den som hekler, kan ikke slette det andre har laget', (await hedda.v('laget_slett', { id: andres.id })).s, 403);
lik('men sin egen fra i dag', (await hedda.v('laget_slett', { id: hennes.id })).s, 200); await eier.v('laget_slett', { id: andres.id });
await gjest.api('hilsen/meld', { nokkel: q6.hilsenNokkel, grunn: 'Ubehagelig' }); await eier.v('hilsen_skjul', { id: q6.id, skjul: true });
await eier.v('hilsen_skjul', { id: q6.id, skjul: false, tilbake: true }); er('angret: hilsenen er tilbake, men fortsatt meldt', (await se(q6)).meldt !== null && (await eier.v('idag')).j.meldt.some((o) => o.id === q6.id));
await eier.v('hilsen_skjul', { id: q6.id, skjul: false }); er('«den er grei» tar den ut av lista', !(await eier.v('idag')).j.meldt.some((o) => o.id === q6.id));

// ---------- Dato, rydding og brems ----------
lik('virkedager i romjula', (await db`select hh.add_workdays('2026-12-23', 5)::text as r`)[0].r, '2027-01-05');
lik('virkedager i påsken', (await db`select hh.add_workdays('2027-03-24', 1)::text as r`)[0].r, '2027-03-30');
await db`insert into hh.uploads (path, kind, created_at) values ('gammel/fil', 'lyd', now() - interval '2 days')`;
const nokkel = (await db`select value #>> '{}' as r from hh.settings where key = 'rydd'`)[0].r;
lik('rydding', await (await fetch(SB + '/functions/v1/api/rydd', { method: 'POST', body: '{}', headers: { 'x-hh-rydd': nokkel } })).json(), { slettet: 1 });
// Når fristen for navn og adresse er ute, skal det ikke stå igjen noe om noen. Regnskapet beholder nummer, dato og pris.
const natt = async () => (await fetch(SB + '/functions/v1/api/rydd', { method: 'POST', body: '{}', headers: { 'x-hh-rydd': nokkel } })).json();
await db`insert into storage.objects (bucket_id, name, created_at) values ('hilsener', 'glemt/fil', now() - interval '2 days'), ('hilsener', 'fersk/fil', now())`;
lik('en glemt fil ryddes, en fersk får være', [await natt(), (await db`select name from storage.objects where bucket_id = 'hilsener' and name in ('glemt/fil', 'fersk/fil')`).map((r) => r.name)], [{ slettet: 1 }, ['fersk/fil']]);
await eier.v('notat', { id: p1.id, tekst: 'Aud ringte fra 41234567' });
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: 30, hilsenDager: 30 } }); await natt();
lik('nettsiden sier det samme som nattjobben gjør', (await k.api('innhold?side=frekk')).j.lagring, { adresseDager: 30, hilsenDager: 30 });
er('før fristen står alt', (await se(p1)).adresse === 'Ny vei 2');
await db`update hh.orders set shipped_at = now() - interval '40 days' where id = ${p1.id}`; await natt(); const rest = await se(p1);
er('etter fristen er alt om personene borte', !/Aud|Berg|vei|Bergen|41234567|eksempel|Glad i deg/i.test(JSON.stringify(rest)) && rest.nr === p1.nr && rest.priser.sum === 449, JSON.stringify(rest));
const g1 = (await db`select body, sender_name, media_path from hh.greetings where order_id = ${p1.id}`)[0]; lik('og hilsenen er borte', [g1.body, g1.sender_name, g1.media_path], ['', '', null]);
const sl = (await gjest.api('min', { nokkel: p1.bestillingNokkel })).j; lik('kjøperens side sier at det er slettet', [sl.slettet, sl.steg, sl.mottaker, sl.brodering], [true, 'sendt', '', '']);
const paaHylla = async (id) => (await db`select words from hh.made where from_order = ${id} and order_id is null`)[0]?.words, brukt = async (id) => (await db`select words from hh.made where order_id = ${id}`)[0]?.words;
lik('ordene står også på hamsteren som ble avbestilt, og på den som gikk fra hylla til en kunde', [await paaHylla(q5.id), await brukt(p4.id)], ['Hylla', 'Glad i deg']);
await db`update hh.orders set cancelled_at = now() - interval '40 days' where id = ${q5.id}`; await db`update hh.orders set shipped_at = now() - interval '40 days' where id = ${p4.id}`; await natt();
lik('etter fristen er de borte begge steder, men den på hylla er ikke bar', [await paaHylla(q5.id), await brukt(p4.id)], ['Ordene er slettet', '']);
// ---------- Angrerett og sletting ----------
// Hvor i databasen noe står. Når noe er slettet, skal det ikke finnes igjen i noen tabell, heller ikke i logger og meldinger.
const TABELLER = (await db`select table_name as n from information_schema.tables where table_schema = 'hh' and table_type = 'BASE TABLE'`).map((r) => r.n);
const finnes = async (...ord) => { const treff = []; for (const n of TABELLER) for (const o of ord) if ((await db`select 1 from ${db('hh.' + n)} x where x::text ilike ${'%' + o + '%'} limit 1`).length) treff.push(n + ': ' + o); return treff; };
const kvittering = async (o) => (await se(o)).meldinger.find((m) => m.type === 'bekreftelse')?.tekst || '', minSide = async (o) => (await gjest.api('min', { nokkel: o.bestillingNokkel })).j;
const gammel = (o, kol, dager) => db`update hh.orders set ${db(kol)} = now() - ${dager} * interval '1 day' where id = ${o.id}`;
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: 365, hilsenDager: 365 } });
const bar = await nyordre({ brodering: '' }), valgt = await nyordre({ brodering: ' glad  I deg' }), egne = await nyordre({ brodering: 'Bare vår' });
lik('angreretten gjelder uten ord og med våre forslag, ikke med egne ord', [(await minSide(bar)).egneOrd, (await minSide(valgt)).egneOrd, (await minSide(egne)).egneOrd, (await se(egne)).egneOrd], [false, false, true, true]);
{ const a = await kvittering(bar), b = await kvittering(egne);
  er('kvitteringen har angreretten og skjemaet i seg', /14 dagers angrerett/.test(a) && /Vi betaler returen/.test(a) && /Angreskjema/.test(a) && a.includes(bar.nr) && /vilkar\.html/.test(a), a);
  er('med egne ord sier den at angreretten ikke gjelder', /Da gjelder ikke angreretten/.test(b) && !/Angreskjema|14 dagers/.test(b) && /Forbrukertilsynet/.test(b), b); }
await gjest.api('min/endre', { nokkel: bar.bestillingNokkel, brodering: 'Vår egen' });
er('egne ord skrevet etterpå tar angreretten, og kvitteringen følger med', (await minSide(bar)).egneOrd === true && /Da gjelder ikke angreretten/.test(await kvittering(bar)));
await gjest.api('min/endre', { nokkel: bar.bestillingNokkel, brodering: 'Glad i deg' }); lik('bytter de til et forslag, er den tilbake', (await minSide(bar)).egneOrd, false);
{ const for_ = (await db`select value from hh.settings where key = 'forslag_varm'`)[0].value; await db`update hh.settings set value = '["Noe nytt"]' where key = 'forslag_varm'`;
  await eier.v('ordre_endre', { id: valgt.id, frist: null }); lik('bytter butikken forslag, mister ikke gamle kunder angreretten', (await minSide(valgt)).egneOrd, false); await db`update hh.settings set value = ${db.json(for_)} where key = 'forslag_varm'`; }
er('ingen meldinger til andre har kjøpsvilkårene i seg', !(await db`select 1 from hh.messages where kind <> 'bekreftelse' and body like '%Angrerett:%'`).length);

lik('adressene kan ikke ha kortere tid enn hilsenene, heller ikke rett på serveren', (await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: 60, hilsenDager: 90 } })).j.feil?.felt, 'lagring');
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: 365, hilsenDager: 30 } });
const kort = await nyordre({ brodering: 'Kortvarig', mottaker: { navn: 'Fia Frist', modus: 'har', adresse: 'Fristveien 7', postnr: '5003', sted: 'Bergen' } }), kortLapp = (await papir(kort.id))[0].lappLenke.split('#')[1]; await gjor(kort, 'sjekk', 'hekle', 'pakke', 'sende'); await gammel(kort, 'shipped_at', 40);
const tom = await nyordre({ brodering: '', hilsen: { type: 'tekst', tekst: '', visAvsender: false, avsender: '' } }); await gammel(tom, 'shipped_at', 40); await natt();
{ const m = await minSide(kort); lik('hilsenen har egen frist: ordene er borte, adressen står', [m.brodering, m.ordSlettet, m.hilsenSlettet, m.slettet, m.adresse], ['', true, true, false, 'Fristveien 7']); }
lik('ordene står ikke igjen noe sted', await finnes('Kortvarig'), []); lik('heller ikke koden som er regnet ut av dem', Object.values((await db`select sheet_code, tag_ok_code from hh.orders where id = ${kort.id}`)[0]), [null, null]);
lik('koden rundt halsen virker ikke lenger, heller ikke når hilsenen var tom', [(await gjest.api('hilsen', { nokkel: kort.hilsenNokkel })).s, (await gjest.api('hilsen', { nokkel: kortLapp })).s, (await gjest.api('hilsen/meld', { nokkel: kortLapp, grunn: 'x' })).s, (await gjest.api('hilsen', { nokkel: tom.hilsenNokkel })).s], [404, 404, 404, 404]);
lik('en slettet hilsen kan ikke legges tilbake', (await eier.v('hilsen_skjul', { id: kort.id, skjul: false })).j.feil?.kode, 'slettet');
lik('en gammel fane kan ikke klage på den', (await gjest.api('hilsen/meld', { nokkel: kort.hilsenNokkel, grunn: 'x' })).s, 404);

// En klage ingen har sett på, holder alt til noen har det.
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: 365, hilsenDager: 365 } });
const klaget = await nyordre({ brodering: 'Klageord', mottaker: { navn: 'Klara Klage', modus: 'har', adresse: 'Klageveien 1', postnr: '5003', sted: 'Bergen' } });
await gjest.api('hilsen/meld', { nokkel: klaget.hilsenNokkel, grunn: 'Ring meg på 98765432' }); await gammel(klaget, 'shipped_at', 400); await natt();
lik('en klage ingen har sett på, sletter vi ikke', [(await se(klaget)).adresse, (await eier.v('hilsen_vis', { id: klaget.id })).j.grunn], ['Klageveien 1', 'Ring meg på 98765432']);
await eier.v('hilsen_skjul', { id: klaget.id, skjul: false }); await natt(); lik('når en eier har sett på den, slettes alt', await finnes('Klageord', 'Klara', 'Klageveien', '98765432'), []);

// Ble den aldri sendt, begynner ikke tiden å gå av seg selv. Da avbestilles den etter et år.
const glemt = await nyordre({ brodering: 'Glemsomt', mottaker: { navn: 'Gro Glemt', modus: 'spor', mobil: '45454545' } }), fersk = await nyordre({ brodering: 'Fersking' });
await gammel(glemt, 'created_at', 364); await natt(); lik('dagen før står den', (await se(glemt)).steg === 'avbestilt', false);
await gammel(glemt, 'created_at', 366); await natt();
{ const g = await se(glemt), sist = JSON.stringify(g.logg); lik('etter et år er den avbestilt, og alt er borte', [g.steg, g.slettet, await finnes('Glemsomt', 'Gro Glemt', '45454545')], ['avbestilt', true, []]); er('loggen sier hvorfor', /Avbestilt av seg selv/.test(sist), sist.slice(0, 400)); }
lik('og ingen melding ligger klar om den', (await db`select 1 from hh.messages where order_id = ${glemt.id}`).length, 0); er('en ny bestilling er urørt', (await se(fersk)).brodering === 'Fersking');

// Når noen ber om det, kan en eier slette før tiden.
const fil2 = (await k.api('opplasting', { type: 'lyd', mime: 'audio/webm', storrelse: 5 })).j; await fetch(fil2.url, { method: 'PUT', headers: { 'content-type': 'audio/webm' }, body: 'hallo' });
const hemm = await nyordre({ brodering: 'Slettemeg', epost: 'slett@meg.no', mottaker: { navn: 'Sletta Person', modus: 'har', adresse: 'Sletteveien 2', postnr: '5003', sted: 'Bergen' }, hilsen: { type: 'lyd', opplasting: fil2.id, tekst: '', visAvsender: true, avsender: 'Avsender Slett' }, kjoper: 'Slettine Kjøpersen' });
const filer = async () => (await db`select count(*)::int as n from storage.objects where bucket_id = 'hilsener' and name = (select media_path from hh.greetings where order_id = ${hemm.id})`)[0].n; const for_ = await filer();
await eier.v('notat', { id: hemm.id, tekst: 'Sletta ringte' });
for (const [navn, hvem] of [['hekleren', hedda]]) lik(navn + ' kan ikke slette', (await hvem.v('ordre_slett', { id: hemm.id, hva: 'hilsen' })).s, 403);
lik('en åpen bestilling må avbestilles først', (await eier.v('ordre_slett', { id: hemm.id, hva: 'alt' })).j.feil?.kode, 'rekkefolge'); lik('ukjent sletting', (await eier.v('ordre_slett', { id: hemm.id, hva: 'x' })).j.feil?.kode, 'ugyldig');
const sti = (await db`select media_path from hh.greetings where order_id = ${hemm.id}`)[0].media_path, sletta = (await eier.v('ordre_slett', { id: hemm.id, hva: 'hilsen' })).j;
lik('hilsenen er slettet med fil og avsender, resten står', [for_, (await db`select 1 from storage.objects where name = ${sti}`).length, sletta.hilsen.slettet !== null, sletta.brodering, 'slettFiler' in sletta, await finnes('Avsender Slett')], [1, 0, true, 'Slettemeg', false, []]);
lik('koden viser ingenting', (await gjest.api('hilsen', { nokkel: hemm.hilsenNokkel })).s, 404); lik('kjøperen ser at hilsenen er slettet', (await minSide(hemm)).hilsenSlettet, true);
await gjor(hemm, 'sjekk', 'hekle', 'pakke'); await eier.v('steg', { ids: [hemm.id], steg: 'sende', sporing: 'CS123456789NO' });
er('før sletting står det flere steder', (await finnes('Slettemeg', 'slett@meg.no', 'Slettine', 'Sletta', 'Sletteveien', 'CS123456789NO')).length > 6, await finnes('Slettemeg', 'slett@meg.no', 'Sletta', 'Sletteveien', 'CS123456789NO')); await eier.v('ordre_slett', { id: hemm.id, hva: 'alt' });
lik('alt er borte fra alle tabeller', await finnes('Slettemeg', 'slett@meg.no', 'Slettine', 'Sletta', 'Sletteveien', 'CS123456789NO'), []);
{ const r = await se(hemm); lik('regnskapet står', [r.nr, r.priser.sum, r.steg, r.slettet], [hemm.nr, 449, 'sendt', true]); lik('to ganger går også bra', (await eier.v('ordre_slett', { id: hemm.id, hva: 'alt' })).s, 200); }
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: '', hilsenDager: '' } }); await db`delete from storage.objects where name = 'fersk/fil'`;
lik('rydding uten nøkkel', (await fetch(SB + '/functions/v1/api/rydd', { method: 'POST', body: '{}' })).status, 403);

// ---------- Kjøperens navn: bare for oss ----------
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: 365, hilsenDager: 365 } });
{ const o = await nyordre({ kjoper: 'Kjell Kjøpersen', hilsen: { type: 'tekst', tekst: 'Hei', visAvsender: true, avsender: 'Onkel' } }), logg = async () => JSON.stringify((await se(o)).logg);
  lik('eieren ser hvem som har bestilt', (await se(o)).kjoper, 'Kjell Kjøpersen');
  lik('mottakeren ser bare det kjøperen skrev til dem', (await gjest.api('hilsen', { nokkel: o.hilsenNokkel })).j.avsender, 'Onkel');
  const rett = (mer) => eier.v('ordre_endre', { id: o.id, ...mer });
  lik('navnet kan rettes', (await rett({ kjoper: ' Kjell  Åge Kjøpersen ' })).j.kjoper, 'Kjell Åge Kjøpersen'); er('loggen sier at det er rettet, men ikke hva det var', /Endret navnet på kjøperen/.test(await logg()) && !/Kjøpersen/.test(await logg()), await logg());
  lik('det kan ikke tas bort', (await rett({ kjoper: ' ' })).j.feil?.felt, 'kjoper'); lik('eller være for langt', (await rett({ kjoper: 'x'.repeat(81) })).j.feil?.felt, 'kjoper');
  await rett({ mottaker: 'Ola Ny' }); er('loggen skiller mellom mottakeren og kjøperen', /Endret navnet på mottakeren/.test(await logg()));
  await db`update hh.orders set buyer_name = '' where id = ${o.id}`; lik('en gammel bestilling uten navn kan rettes ellers', (await rett({ epost: 'kjell@eksempel.no' })).j.epost, 'kjell@eksempel.no');
  await rett({ kjoper: 'Kjell Feil' }); lik('og «Angre» kan sette tilbake at navnet manglet', (await rett({ kjoper: '', angre: true })).j.kjoper, '');
  await rett({ kjoper: 'Kjell Kjøpersen' }); await gammel(o, 'shipped_at', 364); await natt(); lik('navnet står dagen før fristen', (await se(o)).kjoper, 'Kjell Kjøpersen');
  await gammel(o, 'shipped_at', 366); await natt(); lik('og er borte etter ett år, sammen med resten', [(await se(o)).kjoper, (await db`select buyer_name from hh.orders where id = ${o.id}`)[0].buyer_name, await finnes('Kjell')], ['', '', []]);
  lik('en gammel fane kan ikke skrive det inn igjen', [(await rett({ kjoper: 'Kjell Kjøpersen', angre: true })).j.feil?.kode, (await se(o)).kjoper], ['slettet', '']);
  lik('meldingene sier aldri hvem som har bestilt', (await db`select 1 from hh.messages where concat(subject, body, recipient) ilike '%kjøpersen%'`).length, 0);
  await eier.v('eksport', { fra: '2020-01-01', til: '2100-01-01', prove: true }); await eier.v('meldinger', { status: 'klar' }); await eier.v('tall', { prove: true }); await hedda.v('idag'); await hedda.v('ordre', { id: egne.id });
  const inne = (v) => v.startsWith('/api/verksted/'), lekk = Klient.alle.flatMap((x) => x.saKjoper.filter((v) => !inne(v) || x === hekler || x === hedda || /eksport|meldinger|tall/.test(v)));
  lik('ingen andre enn eiere og medarbeidere har fått navnet i et svar', lekk, []); er('og prøven ville sett det', eier.saKjoper.includes('/api/verksted/ordre') && hedda.saKjoper.length === 0); }
await eier.v('innstilling_lagre', { nokkel: 'lagring', verdi: { adresseDager: '', hilsenDager: '' } });

const plage = new Klient(); let sperret = 0; for (let i = 0; i < 18; i++) if ((await plage.api('inn', { epost: 'eier@eksempel.no', passord: 'gjett' + i })).s === 429) sperret++;
er('gjetting av passord bremses', sperret >= 3, sperret);
const plage2 = new Klient(); for (let i = 0; i < 12; i++) await plage2.api('inn', { epost: 'eier@eksempel.no', passord: 'gjett' + i });
// ---------- Ventelisten ----------
const vg = new Klient(), venter = async () => (await eier.v('venteliste')).j.venteliste.map((v) => [v.epost, v.side]);
lik('ventelisten er åpen uten kode', (await vg.api('venteliste', { epost: ' Ola@Eksempel.no ', side: 'frekk', fra: 'Post5-a' })).s, 200);
lik('to ganger gir samme svar, og én rad', [(await vg.api('venteliste', { epost: 'ola@eksempel.no', side: 'varm' })).j, await venter()], [{ ok: true }, [['ola@eksempel.no', 'frekk']]]);
for (const e of ['', 'ola', 'a@b', 'a@b.no,c@d.no']) lik('tar ikke imot «' + e + '»', (await vg.api('venteliste', { epost: e })).j.feil?.felt, 'epost');
lik('merket fra lenken er med', (await eier.v('venteliste')).j.venteliste[0].fra, 'post5-a');
await vg.api('venteliste', { epost: 'kari@eksempel.no', side: 'varm', fra: '<b>x' }); lik('et rart merke blir tomt', (await eier.v('venteliste')).j.venteliste[1].fra, '');
 await vg.api('venteliste/bort', { epost: 'OLA@eksempel.no' });
lik('man kan ta seg av listen selv', await venter(), [['kari@eksempel.no', 'varm']]);
lik('andre får ikke se den', (await vg.v('venteliste')).s, 401);
await vg.api('venteliste', { epost: 'ny@eksempel.no' }); await eier.v('venteliste', { slett: ['kari@eksempel.no'] });
lik('eieren sletter bare det som ble vist', await venter(), [['ny@eksempel.no', 'varm']]);

const eva = { epost: 'eier@eksempel.no', passord: 'helt-nytt-langt-passord' }, kjent = new Klient(), ukjent = new Klient(); kjent.ip = eier.ip;
lik('andre kan ikke stenge oss ute der vi pleier å være', (await kjent.api('inn', eva)).s, 200);
const nei = await ukjent.api('inn', eva); er('fra et nytt sted må man vente, og får vite hva man kan gjøre', nei.s === 429 && /Vent et kvarter/.test(nei.j.feil.melding), JSON.stringify(nei.j));
const antall = (await db`select count(*)::int as n from hh.orders`)[0].n, rydd = await eier.v('rydd_prove');
lik('prøvebestillinger kan ryddes bort', [rydd.j.slettet, (await eier.v('idag')).j.ordrer.length], [antall, 0]);
lik('filene er også borte', (await db`select count(*)::int as n from storage.objects where bucket_id = 'hilsener'`)[0].n, 0);

console.log(`${ok} ok, ${feil} feil`); await db.end(); process.exit(feil ? 1 : 0);
