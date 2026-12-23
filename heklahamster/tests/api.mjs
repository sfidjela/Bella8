// Prøver hele API-et gjennom porten, slik nettsidene gjør. Krever at tools/lokal.mjs kjører.
//   node tests/api.mjs http://localhost:4173 <koden fra «Første eier»-lenken>
import postgres from '../tools/node_modules/postgres/src/index.js';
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
lik('kan ikke pakke før den er heklet', (await steg('pakke')).j.feil?.kode, 'rekkefolge');
await steg('sjekk'); await steg('hekle');
lik('kan ikke pakke før den er brodert', (await steg('pakke')).j.feil?.kode, 'rekkefolge');
await steg('brodere'); await eier.v('ordre_endre', { id: a.id, vent: 'Tomt for garn' });
lik('står på vent', (await steg('pakke')).j.feil?.kode, 'vent');
await eier.v('ordre_endre', { id: a.id, vent: '' });
lik('pakket', (await steg('pakke')).j.ordrer?.[0].steg, 'sende');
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
er('forhåndsvisning merker ingenting som skrevet ut', (await eier.v('lapper', { ids: [a.id] })).j.lapper[0].skrevetUt === null && (await eier.v('ordre', { id: a.id })).j.skrevetUt === null);
er('utskrift merkes når den er gjort', (await eier.v('lapper', { ids: [a.id], skrevetUt: true })).j.lapper[0].skrevetUt !== null);
const lapp = (await eier.v('lapper', { ids: [a.id] })).j.lapper[0]; er('lappen har QR-lenken', lapp.hilsenLenke === `${BASE}/hilsen.html#${r1.j.hilsenNokkel}` && lapp.adresse === 'Storgata 1');
lik('finn fra skannet QR', (await eier.v('finn', { tekst: lapp.hilsenLenke })).j.nr, a.nr);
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
lik('nye ord må sjekkes før de broderes', (await eier.v('steg', { ids: [mid], steg: 'hekle' }), await eier.v('steg', { ids: [mid], steg: 'brodere' })).j.feil?.kode, 'rekkefolge');
await eier.v('steg', { ids: [mid], steg: 'sjekk' }); await eier.v('steg', { ids: [mid], steg: 'brodere' });
lik('for sent å endre ordene', (await gjest.api('min/endre', { nokkel: min2, brodering: 'Nei' })).s, 409);
const melding = async (nr, type) => (await eier.v('ordre', { id: nr })).j.meldinger.find((m) => m.type === type);
await eier.v('ordre_endre', { id: mid, brodering: 'Sett deg', epost: 'ny@eksempel.no' });
const klar = await melding(styre.j.nr, 'bekreftelse');
er('en melding som venter, følger endringene', klar.status === 'sendt' || (/«Sett deg»/.test(klar.tekst) && klar.til === 'ny@eksempel.no'), klar.tekst);
await eier.v('avbestill', { id: mid, grunn: 'Prøve' }); await eier.v('avbestill', { id: mid, angre: true });
er('angret avbestilling får meldingene sine tilbake', ['klar', 'sendt'].includes((await melding(styre.j.nr, 'bekreftelse')).status) && (await melding(styre.j.nr, 'avbestilt'))?.status !== 'klar');
lik('avbestille', (await gjest.api('min/endre', { nokkel: min, avbestill: true })).j.steg, 'avbestilt');
lik('avbestilt hilsen er stengt', (await gjest.api('hilsen', { nokkel: uten.j.hilsenNokkel })).s, 404);

// ---------- Roller ----------
const lenke = (await eier.v('inviter', { navn: 'Hanne Hekler', rolle: 'hekler' })).j, hekler = new Klient();
await hekler.api('invitasjon/bruk', { kode: lenke.kode, epost: 'hanne@eksempel.no', navn: '', passord: 'enda-et-langt-passord' });
lik('hekleren er inne', (await hekler.api('meg')).j, { ...(await hekler.api('meg')).j, navn: 'Hanne Hekler', rolle: 'hekler' });
const hi = await hekler.v('idag'); er('hekleren ser ikke personopplysninger', hi.s === 200 && !/Nordmann|Hansen|eksempel\.no|Storgata|Bryggen|"sum"/.test(JSON.stringify(hi.j)), JSON.stringify(hi.j).slice(0, 300));
for (const h of ['ordrer', 'lapper', 'innstillinger', 'folk', 'meldinger', 'tall', 'eksport', 'ordre_endre', 'avbestill', 'hilsen_vis', 'inviter', 'rydd_prove']) lik('hekleren får ikke: ' + h, (await hekler.v(h, { id: a.id, ids: [a.id] })).s, 403);
lik('hekleren får ikke sende', (await hekler.v('steg', { ids: [a.id], steg: 'sende' })).s, 403);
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
const se = async (o) => (await eier.v('ordre', { id: o.id })).j, gjor = async (o, ...s) => { let r; for (const x of s) r = await eier.v('steg', { ids: [o.id], steg: x }); return r; };
const p1 = await nyordre({ mottaker: { navn: 'Aud Berg', modus: 'spor', mobil: '41234567' } }), forst = await se(p1);
await gjest.api('adresse/lagre', { nokkel: p1.adresseNokkel, adresse: 'Rett vei 1', postnr: '5003', sted: 'Bergen' });
lik('siden sto åpen: pakkingen stoppes når adressen er ny', (await eier.v('steg', { ids: [p1.id], steg: 'pakke', rev: { [p1.id]: forst.rev } })).j.feil?.kode, 'endret');
lik('men heklingen stoppes ikke av en ny adresse', (await eier.v('steg', { ids: [p1.id], steg: 'hekle', rev: { [p1.id]: forst.rev } })).s, 200); await eier.v('steg', { ids: [p1.id], steg: 'hekle', angre: true });
lik('og kjøperen skriver ikke over det mottakeren svarte', (await gjest.api('min/endre', { nokkel: p1.bestillingNokkel, navn: 'Aud Berg', adresse: 'Feil vei 9', postnr: '0155', sted: 'Oslo', ventet: true })).j.feil?.kode, 'besvart');
lik('adressen er mottakerens', (await se(p1)).adresse, 'Rett vei 1');
const lest = await se(p1); lik('med riktig stempel går det', (await eier.v('steg', { ids: [p1.id], steg: 'sjekk', rev: { [p1.id]: lest.rev } })).s, 200);
await gjor(p1, 'hekle', 'brodere'); await eier.v('lapper', { ids: [p1.id], skrevetUt: true, rev: { [p1.id]: lest.rev } }); await gjor(p1, 'pakke');
await eier.v('ordre_endre', { id: p1.id, adresse: 'Ny vei 2', postnr: '5003', sted: 'Bergen' }); const flyttet = await se(p1);
lik('ny adresse etter pakking: ny lapp og pakkes på nytt', [flyttet.steg, flyttet.skrevetUt], ['pakke', null]);
er('den gamle adressen står i loggen', flyttet.logg.some((l) => /før: Aud Berg, Rett vei 1, 5003 Bergen/.test(l.tekst)));
lik('gamle lapper kan ikke merkes som skrevet ut', (await eier.v('lapper', { ids: [p1.id], skrevetUt: true, rev: { [p1.id]: lest.rev } })).j.feil?.kode, 'endret');
lik('gammel lapp: kan ikke pakkes, heller ikke fra en fersk side', (await gjor(p1, 'pakke')).j.feil?.kode, 'rekkefolge'); await eier.v('lapper', { ids: [p1.id], skrevetUt: true });
await gjor(p1, 'pakke', 'sende'); lik('en sendt pakke kan ikke få ny adresse', (await eier.v('ordre_endre', { id: p1.id, adresse: 'X', postnr: '0155', sted: 'Oslo' })).j.feil?.kode, 'sendt');
lik('men sporingsnummeret kan legges til', (await eier.v('ordre_endre', { id: p1.id, sporing: 'CS 1' })).j.sporing, 'CS1');
const p2 = await nyordre({}); await gjor(p2, 'sjekk', 'hekle', 'brodere', 'pakke');
lik('bare det siste steget kan angres', (await eier.v('steg', { ids: [p2.id], steg: 'hekle', angre: true })).j.feil?.kode, 'rekkefolge');
for (const [navn, frist] of [['en dag som er passert', '2026-01-05'], ['en søndag', '2027-08-01']]) lik('fristen kan ikke være ' + navn, (await eier.v('ordre_endre', { id: p2.id, frist })).j.feil?.felt, 'frist');

// ---------- Hylla: en heklet hamster forsvinner ikke ----------
const hylla = async () => (await eier.v('laget')).j.laget;
const bort = (await eier.v('avbestill', { id: p2.id, grunn: 'Angret seg' })).j, paa = (await hylla()).find((m) => m.nr === bort.paaHylla);
lik('avbestilt etter brodering: på hylla med ordene på', [paa?.ord, paa?.hamster, paa?.ordre], ['Glad i deg', 'skjev', null]);
const p3 = await nyordre({ brodering: 'Noe annet' }), p4 = await nyordre({}), p5 = await nyordre({ hamster: 'polse' });
lik('den passer ikke til andre ord', (await eier.v('laget_lagre', { id: paa.id, ordre: p3.id })).j.feil?.kode, 'opptatt');
lik('og ikke til en annen hamster', (await eier.v('laget_lagre', { id: paa.id, ordre: p5.id })).j.feil?.kode, 'opptatt');
await eier.v('laget_lagre', { id: paa.id, ordre: p4.id }); lik('samme ord: heklet og brodert på én gang', (({ hekle, brodere }) => [!!hekle, !!brodere])((await se(p4)).gjort), [true, true]);
lik('samme hamster kan ikke gå til to', (await eier.v('laget_lagre', { id: paa.id, ordre: p2.id })).s, 404);
await eier.v('avbestill', { id: p2.id, angre: true }); lik('tatt opp igjen, men hamsteren er brukt: må hekles på nytt', (await se(p2)).gjort.hekle, null);
await eier.v('avbestill', { id: p4.id }); await eier.v('avbestill', { id: p4.id, angre: true }); lik('angret med en gang: får hamsteren sin tilbake', (await se(p4)).laget?.nr, paa.nr);

// ---------- Kjøperen angrer på kjøpet, og hamsteren kommer i retur ----------
const retur = await nyordre({ brodering: '' }); await gjor(retur, 'sjekk', 'hekle', 'pakke', 'sende');
lik('en sendt bestilling kan ikke avbestilles før den er tilbake', (await eier.v('avbestill', { id: retur.id })).j.feil?.kode, 'sendt');
await eier.v('steg', { ids: [retur.id], steg: 'sende', angre: true }); const tilbake = (await eier.v('avbestill', { id: retur.id, grunn: 'Angret på kjøpet' })).j, hjemme = (await hylla()).find((m) => m.nr === tilbake.paaHylla);
lik('i retur: på hylla, uten ord', [hjemme?.ord, hjemme?.hamster, hjemme?.ordre], ['', 'skjev', null]);
lik('og hilsenen kan ikke åpnes lenger', (await gjest.api('hilsen', { nokkel: retur.hilsenNokkel })).s, 404);
const nesteKunde = await nyordre({ brodering: '' }); lik('hamsteren kan brukes til neste kunde', (await eier.v('laget_lagre', { id: hjemme.id, ordre: nesteKunde.id })).s, 200);
await gjor(p3, 'sjekk', 'hekle'); const foer = (await hylla()).length; await eier.v('ordre_endre', { id: p3.id, hamster: 'polse' });
lik('byttet hamster: den gamle på hylla, og en ny må hekles', [(await hylla()).length - foer, (await se(p3)).gjort.hekle], [1, null]);
await eier.v('ordre_endre', { id: p3.id, hamster: 'skjev' }); er('byttet tilbake: den som var heklet, er der ennå', (await se(p3)).gjort.hekle !== null);

// ---------- Tapt svar, og meldinger ----------
const tapt = ordre({ brodering: 'Første' }); await k.api('bestilling', tapt); const rettet = ordre({ brodering: 'Andre', forrigeRef: [tapt.klientRef] }), sv = (await k.api('bestilling', rettet)).j;
lik('tapt svar og rettet innhold gir én hamster, den rettede', [sv.brodering, 'forste' in sv, (await db`select count(*)::int n from hh.orders where cancelled_at is null and client_ref in (${tapt.klientRef}, ${rettet.klientRef})`)[0].n], ['Andre', false, 1]);
{ const a1 = ordre({ brodering: 'Første' }), r1 = (await k.api('bestilling', a1)).j; await db`update hh.orders set checked_at = now() where no = ${r1.nr}`; const r2 = (await k.api('bestilling', ordre({ brodering: 'Andre', forrigeRef: [a1.klientRef] }))).j; lik('er noen i gang med den første, er det den som gjelder', [r2.nr, r2.brodering, r2.forste], [r1.nr, 'Første', true]); }
const kom = (await k.api('bestilling', ordre({ brodering: 'Andre', forrigeRef: [crypto.randomUUID()] }))).j; lik('kom den første aldri frem, gjelder den nye', [kom.brodering, 'forste' in kom], ['Andre', false]);
const p6 = await nyordre({ mottaker: { navn: 'Siv Dahl', modus: 'spor', mobil: '41234567' } }); await Promise.all([1, 2, 3].map(() => eier.v('melding_ny', { id: p6.id, type: 'spor_adresse' })));
lik('tre trykk gir ikke tre meldinger', (await se(p6)).meldinger.filter((m) => m.type === 'spor_adresse' && m.status === 'klar').length, 1);
lik('en melding som ikke passer, kan ikke lages', (await eier.v('melding_ny', { id: p6.id, type: 'sendt' })).j.feil?.kode, 'ugyldig');
lik('felt med feil i klammene lagres ikke', (await eier.v('mal_lagre', { type: 'bekreftelse', side: 'varm', emne: 'Hei', tekst: 'Hei {fornavn}} {{bestillingslenke}}' })).j.feil?.felt, 'tekst');
await Promise.all([p3, p4, p5, p6].flatMap((o) => [eier.v('steg', { ids: [p3.id, p4.id, p5.id, p6.id], steg: 'sjekk' }), eier.v('steg', { ids: [p6.id, p5.id, p4.id, p3.id], steg: 'sjekk' }), eier.v('steg', { ids: [o.id], steg: 'sjekk' })])).then((r) => lik('mange på en gang i ulik rekkefølge', r.map((x) => x.s).filter((s) => s !== 200), []));

// ---------- Det som gjør hverdagen trygg: sporing, gamle lapper, notater og hylla ----------
const q1 = await nyordre({}), q2 = await nyordre({}), q3 = await nyordre({}); for (const q of [q1, q2, q3]) await gjor(q, 'sjekk', 'hekle', 'brodere', 'pakke');
lik('«Takk for bestillingen» venter fortsatt', (await se(q1)).meldinger.map((m) => [m.type, m.status]), [['bekreftelse', 'klar']]);
const alle = (await eier.v('steg', { ids: [q1.id, q2.id], steg: 'sende', sporinger: { [q1.id]: 'cs 111 222 333 no', [q2.id]: 'CS444555666NO' } })).j;
lik('to sendt samtidig, med hvert sitt sporingsnummer', [(await se(q1)).sporing, (await se(q2)).sporing, alle.sammeSpor], ['CS111222333NO', 'CS444555666NO', []]);
lik('når den er sendt, kommer ikke «takk» etterpå', (await se(q1)).meldinger.map((m) => [m.type, m.status]).sort(), [['bekreftelse', 'droppet'], ['sendt', 'klar']]);
await eier.v('steg', { ids: [q1.id], steg: 'sende', angre: true }); lik('angret: «takk» er tilbake, og «sendt» er borte', (await se(q1)).meldinger.map((m) => [m.type, m.status]), [['bekreftelse', 'klar']]);
lik('samme sporingsnummer på to pakker sies fra om', (await eier.v('steg', { ids: [q3.id], steg: 'sende', sporing: 'CS444555666NO' })).j.sammeSpor.map((x) => x.nr ?? x), [q2.nr]);
await eier.v('steg', { ids: [q1.id], steg: 'sende', sporinger: { [q1.id]: '' } }); lik('et tomt felt tar bort det gamle nummeret', (await se(q1)).sporing, null);

const q4 = await nyordre({}); await gjor(q4, 'sjekk'); await eier.v('lapper', { ids: [q4.id], skrevetUt: true }); lik('lappen er god', [(await se(q4)).skrevetUt !== null, (await se(q4)).lappGammel], [true, false]);
await eier.v('ordre_endre', { id: q4.id, adresse: 'Ny gate 7', postnr: '0155', sted: 'Oslo' }); lik('ny adresse: lappen er gammel', [(await se(q4)).skrevetUt, (await se(q4)).lappGammel], [null, true]);
await eier.v('ordre_endre', { id: q4.id, adresse: 'Storgata 1', postnr: '0155', sted: 'Oslo', angre: true }); lik('angret med en gang: lappen gjelder igjen', (await se(q4)).lappGammel, false);
await eier.v('notat', { id: q4.id, tekst: 'Rød nese' }); await eier.v('notat', { id: q4.id, tekst: 'Nei, blå' });
const iBunken = (await eier.v('idag')).j.ordrer.find((o) => o.id === q4.id); lik('det nyeste notatet står på lappen i bunken', [iBunken.notat?.tekst, iBunken.notat?.hvem], ['Nei, blå', 'Eva Eier']);
const q5 = await nyordre({ hamster: 'polse', brodering: 'Hylla' }), q6 = await nyordre({}); await gjor(q5, 'sjekk', 'hekle', 'brodere', 'pakke'); await eier.v('avbestill', { id: q5.id }); await eier.v('lapper', { ids: [q6.id], skrevetUt: true });
await eier.v('lapper', { ids: [q5.id, q6.id], skrevetUt: true, rev: { [q5.id]: 99, [q6.id]: (await se(q6)).rev } }).then((r) => lik('én lapp ble gammel mens man skrev ut, den andre er god', r.j.endret, [q5.nr]));
const stoppet = (await eier.v('idag')).j.stoppet.find((x) => x.nr === q5.nr); er('avbestilt etter pakking: «I dag» sier hvor hamsteren er', stoppet && stoppet.hylle === (await se(q5)).paaHylla, JSON.stringify(stoppet));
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
const kort = await nyordre({ brodering: 'Kortvarig', mottaker: { navn: 'Fia Frist', modus: 'har', adresse: 'Fristveien 7', postnr: '5003', sted: 'Bergen' } }); await gammel(kort, 'shipped_at', 40);
const tom = await nyordre({ brodering: '', hilsen: { type: 'tekst', tekst: '', visAvsender: false, avsender: '' } }); await gammel(tom, 'shipped_at', 40); await natt();
{ const m = await minSide(kort); lik('hilsenen har egen frist: ordene er borte, adressen står', [m.brodering, m.ordSlettet, m.hilsenSlettet, m.slettet, m.adresse], ['', true, true, false, 'Fristveien 7']); }
lik('ordene står ikke igjen noe sted', await finnes('Kortvarig'), []);
lik('koden rundt halsen virker ikke lenger, heller ikke når hilsenen var tom', [(await gjest.api('hilsen', { nokkel: kort.hilsenNokkel })).s, (await gjest.api('hilsen', { nokkel: tom.hilsenNokkel })).s], [404, 404]);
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
await gjor(hemm, 'sjekk', 'hekle', 'brodere', 'pakke'); await eier.v('steg', { ids: [hemm.id], steg: 'sende', sporing: 'CS123456789NO' });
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
const eva = { epost: 'eier@eksempel.no', passord: 'helt-nytt-langt-passord' }, kjent = new Klient(), ukjent = new Klient(); kjent.ip = eier.ip;
lik('andre kan ikke stenge oss ute der vi pleier å være', (await kjent.api('inn', eva)).s, 200);
const nei = await ukjent.api('inn', eva); er('fra et nytt sted må man vente, og får vite hva man kan gjøre', nei.s === 429 && /Vent et kvarter/.test(nei.j.feil.melding), JSON.stringify(nei.j));
const antall = (await db`select count(*)::int as n from hh.orders`)[0].n, rydd = await eier.v('rydd_prove');
lik('prøvebestillinger kan ryddes bort', [rydd.j.slettet, (await eier.v('idag')).j.ordrer.length], [antall, 0]);
lik('filene er også borte', (await db`select count(*)::int as n from storage.objects where bucket_id = 'hilsener'`)[0].n, 0);

console.log(`${ok} ok, ${feil} feil`); await db.end(); process.exit(feil ? 1 : 0);
