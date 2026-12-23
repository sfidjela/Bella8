// Prøver nettstedet slik det er lagt ut, uten tilgang til databasen. Trygg å kjøre: lager bare prøvebestillinger, og avbestiller dem igjen.
//   HH_KODE=<koden til nettsidene> node tests/live.mjs https://heklahamster-demo.netlify.app
//   Er butikken åpnet (HH_APEN=ja hos Netlify), kjøres den med HH_APEN=ja her også.
//   Med HH_EPOST og HH_PASSORD (en bruker i Verkstedet) prøves også løpet fra ny ordre til sendt.
const BASE = (process.argv[2] || 'http://localhost:4173').replace(/\/$/, ''), KODE = process.env.HH_KODE || 'hamster', APEN = process.env.HH_APEN === 'ja';
let ok = 0, feil = 0, hoppet = 0;
const er = (navn, sant, mer = '') => { if (sant) { ok++; console.log('  ok   ' + navn); } else { feil++; console.log('  FEIL ' + navn, typeof mer === 'string' ? mer : JSON.stringify(mer)); } return !!sant; };
const hopp = (navn, hvorfor) => { hoppet++; console.log('  hopp ' + navn + ': ' + hvorfor); };
class Klient {
  kaker = {};
  async kall(vei, kropp, mer = {}) {
    const skjema = kropp instanceof URLSearchParams, t0 = Date.now();
    const r = await fetch(BASE + vei, { method: kropp === undefined ? 'GET' : 'POST', redirect: 'manual', body: kropp === undefined || skjema ? kropp : JSON.stringify(kropp), ...mer,
      headers: { ...(kropp === undefined || skjema ? {} : { 'content-type': 'application/json', 'x-hh': '1' }), cookie: Object.entries(this.kaker).map((k) => k.join('=')).join('; '), ...mer.headers } });
    for (const k of r.headers.getSetCookie()) { const [n, v] = k.split(';')[0].split('='); if (v) this.kaker[n] = v; else delete this.kaker[n]; }
    const tekst = await r.text(); let j = null; try { j = JSON.parse(tekst); } catch { /* ikke json */ }
    return { s: r.status, j, t: tekst, h: r.headers, ms: Date.now() - t0 };
  }
  api(vei, kropp) { return this.kall('/api/' + vei, kropp); }
}
const gjest = new Klient(), k = new Klient();

console.log('Porten');
if (APEN) {
  for (const v of ['/', '/frekk/', '/index.html', '/vilkar.html']) { const r = await gjest.kall(v); er('åpen for alle: ' + v, r.s === 200 && !/noindex/.test(r.h.get('x-robots-tag') || ''), [r.s, r.h.get('x-robots-tag')]); }
  const kart = await gjest.kall('/sitemap.xml'); er('søkemotorene får en liste over sidene', kart.s === 200 && kart.t.includes('/frekk/') && !/hilsen|adresse|bestilling|verksted/.test(kart.t), kart.t.slice(0, 200));
  er('søkemotorene slipper til', /Sitemap: http/.test((await gjest.kall('/robots.txt')).t));
} else {
  for (const v of ['/', '/frekk/', '/index.html', '/vilkar.html', '/products.json']) { const r = await gjest.kall(v); er('uten kode vises bare døra: ' + v, r.s === 200 && /id="kode"/.test(r.t) && !/js\/app\.js/.test(r.t), r.s); }
  er('bestille uten kode går ikke', (await gjest.api('bestilling', {})).s === 401);
  er('feil kode', (await gjest.kall('/__kode', new URLSearchParams({ kode: 'feil' }))).s === 401);
  er('riktig kode', (await k.kall('/__kode', new URLSearchParams({ kode: KODE }))).s === 303);
}
for (const v of ['/hilsen.html', '/adresse.html', '/bestilling.html', '/personvern.html', '/frekk/hilsen.html', '/frekk/adresse.html', '/frekk/bestilling.html', '/verksted/', '/css/skrifter.css', '/js/store.js']) er('åpen uten kode: ' + v, (await gjest.kall(v)).s === 200);
for (const v of ['/hilsen.html', '/adresse.html', '/bestilling.html', '/frekk/hilsen.html', '/frekk/adresse.html', '/frekk/bestilling.html', '/verksted/']) er('aldri i søk: ' + v, /<meta name="robots" content="noindex/.test((await gjest.kall(v)).t));
const forside = await k.kall('/');
er('forsiden', forside.s === 200 && /<main/.test(forside.t)); er('den frekke forsiden', (await k.kall('/frekk/')).s === 200);
if (!APEN) er('siden er ikke i søk', /noindex/.test(forside.h.get('x-robots-tag') || ''), forside.h.get('x-robots-tag'));
er('sikkerhetsregler i hodet', /default-src 'self'/.test(forside.h.get('content-security-policy') || ''));
for (const v of ['/tests/api.mjs', '/supabase/migrations/01_tabeller.sql', '/tools/lokal.mjs', '/docs/backend.md', '/README.md', '/netlify.toml']) er('ligger ikke ute: ' + v, (await k.kall(v)).s === 404, (await k.kall(v)).s);
{ const r = await k.kall('/finnes-ikke'); er('egen side for adresser som ikke finnes', r.s === 404 && /ingen hamster/.test(r.t), r.s); }
er('gammel lenke til ordreoversikten', (await k.kall('/admin.html')).h.get('location')?.endsWith('/verksted/'));

console.log('Innholdet fra Verkstedet');
for (const side of ['varm', 'frekk']) { const i = await gjest.kall('/js/innhold.js?side=' + side); er(side, /^window\.HH=.*"priser"/.test(i.t), i.t.slice(0, 90)); }
const c = (await k.api('innhold?side=varm')).j;
if (!er('svar fra databasen', c?.priser?.hamster > 0, c)) { console.log('\nLageret svarer ikke. Resten kan ikke prøves.'); process.exit(1); }
er('betaling er av', c.betaling?.aktiv === false, c.betaling);

console.log('Bestilling');
const sum = c.priser.hamster + c.priser.brodering + c.priser.frakt;
const bestill = (mer) => k.api('bestilling', { klientRef: crypto.randomUUID(), side: 'varm', hamster: c.hamstere[0].id, brodering: 'Prøve æøå', visteSum: sum, kjoper: 'Prøve Prøvesen', epost: 'prove@eksempel.no',
  hilsen: { type: 'tekst', tekst: 'Hei!\nHemmelig 4711.', visAvsender: false, avsender: 'Skal ikke vises' }, mottaker: { modus: 'har', navn: 'Per Prøve', adresse: 'Eksempelveien 1', postnr: '0150', sted: 'Oslo' }, ...mer });
const a = await bestill({}); er('med tekst', a.s === 201 && /^TEST-/.test(a.j.nr), a.j); console.log('       ' + a.ms + ' ms');
er('feil pris blir stoppet', (await bestill({ visteSum: 1 })).j?.feil?.kode === 'pris_endret');
er('21 tegn blir stoppet', (await bestill({ brodering: 'a'.repeat(21) })).j?.feil?.felt === 'brodering');
const h = await gjest.api('hilsen', { nokkel: a.j.hilsenNokkel });
er('mottakeren ser hilsenen, og bare den', h.j?.tekst === 'Hei!\nHemmelig 4711.' && !/Skal ikke vises|Eksempelveien|eksempel\.no|449/.test(h.t), h.t);
er('ukjent nøkkel', (await gjest.api('hilsen', { nokkel: 'f'.repeat(32) })).s === 404);
const min = await gjest.api('min', { nokkel: a.j.bestillingNokkel }); er('kjøperen ser bestillingen', min.j?.nr === a.j.nr, min.t.slice(0, 200));
er('kjøperen endrer ordene', (await gjest.api('min/endre', { nokkel: a.j.bestillingNokkel, brodering: 'Ny tekst' })).j?.brodering === 'Ny tekst');
const b = await bestill({ mottaker: { modus: 'spor', navn: 'Siv Prøve', mobil: '40000001' } });
er('mottakeren blir spurt', (await gjest.api('adresse', { nokkel: b.j.adresseNokkel })).j?.fornavn === 'Siv');
er('mottakeren skriver adressen', (await gjest.api('adresse/lagre', { nokkel: b.j.adresseNokkel, adresse: 'Testgata 2', postnr: '5003', sted: 'Bergen' })).s === 200);
er('kjøperen får ikke se den', !/Testgata|5003/.test((await gjest.api('min', { nokkel: b.j.bestillingNokkel })).t));

console.log('Lyd');
const lyd = Buffer.from('RIFF$\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0@\x1f\0\0@\x1f\0\0\x01\0\b\0data\0\0\0\0', 'latin1');
const opp = await k.api('opplasting', { type: 'lyd', mime: 'audio/wav', storrelse: lyd.length });
if (er('plass til fila', opp.j?.url, opp.j)) {
  const put = await fetch(opp.j.url, { method: 'PUT', body: lyd, headers: { 'content-type': 'audio/wav' } }).catch((e) => ({ status: 0, e }));
  if (put.status === 0 || put.status === 403 || put.status === 407) hopp('laste opp', 'fikk ikke kontakt med ' + new URL(opp.j.url).host + ' herfra');
  else if (er('laste opp', put.status === 200, put.status)) {
    const l = await bestill({ hilsen: { type: 'lyd', opplasting: opp.j.id, visAvsender: true, avsender: 'Ola' } }); er('bestilling med lyd', l.s === 201, l.j);
    const lh = await gjest.api('hilsen', { nokkel: l.j.hilsenNokkel }); er('mottakeren får lenken til lyden', /token=/.test(lh.j?.medieUrl || ''), lh.j);
    er('lyden spilles av', (await fetch(lh.j.medieUrl)).status === 200); await gjest.api('min/endre', { nokkel: l.j.bestillingNokkel, avbestill: true });
  }
}
er('lyd som ikke er lastet opp, blir stoppet', (await bestill({ hilsen: { type: 'lyd', opplasting: crypto.randomUUID() } })).s === 400);

console.log('Verkstedet');
er('stengt uten innlogging', (await gjest.api('verksted/idag', {})).s === 401);
if (!process.env.HH_EPOST) hopp('fra ny til sendt', 'sett HH_EPOST og HH_PASSORD');
else {
  const v = new Klient(), inn = await v.api('inn', { epost: process.env.HH_EPOST, passord: process.env.HH_PASSORD });
  if (er('logge inn', inn.s === 200, inn.j)) {
    const o = (await v.api('verksted/ordre', { id: a.j.nr })).j; er('ordren er kommet frem', o?.nr === a.j.nr && o.brodering === 'Ny tekst', o);
    er('hilsenen er skjult for verkstedet', !JSON.stringify(o).includes('4711'));
    const lapp = (await v.api('verksted/lapper', { ids: [o.id] })).j?.lapper?.[0], svar = { hamster: o.hamster.id, ord: o.brodering }, lappen = (d) => gjest.api('min/endre', { nokkel: lapp.lappLenke.split('#')[1], lapp: d });
    er('merkelappen peker hit', lapp?.lappLenke?.startsWith(BASE + '/hilsen.html#'), lapp?.lappLenke);
    er('arket er skrevet ut', (await v.api('verksted/lapper', { ids: [o.id], skrevetUt: 'ark', koder: { [o.id]: lapp.kode } })).s === 200);
    er('skannet merkelapp finner ordren', (await v.api('verksted/finn', { tekst: lapp.lappLenke })).j?.nr === o.nr);
    er('feil ord stoppes, uten innlogging', (await lappen({ svar: { ...svar, ord: 'Noe annet' } })).j?.lapp?.tilstand === 'lages'); er('riktig svar: ferdig', (await lappen({ svar })).j?.lapp?.tilstand === 'ferdig');
    er('pakket', (await v.api('verksted/steg', { ids: [o.id], steg: 'pakke', lapp: lapp.lappLenke, svar, postnr: o.postnr })).s === 200);
    er('nå åpner merkelappen hilsenen', !!(await gjest.api('hilsen', { nokkel: lapp.lappLenke.split('#')[1] })).j?.tekst); er('sendt', (await v.api('verksted/steg', { ids: [o.id], steg: 'sende' })).s === 200);
    const m = (await v.api('verksted/ordre', { id: o.id })).j.meldinger; er('meldingene er skrevet', m.length >= 2 && m.every((x) => !/\{\{/.test(x.tekst)), m.map((x) => x.type));
    er('kjøperen ser at den er sendt', (await gjest.api('min', { nokkel: a.j.bestillingNokkel })).j?.steg === 'sendt');
    er('ute igjen', (await v.api('ut', {})).s === 200 && (await v.api('meg')).s === 401);
  }
}
for (const n of [a, b]) await gjest.api('min/endre', { nokkel: n.j.bestillingNokkel, avbestill: true });
console.log(`\n${ok} ok, ${feil} feil${hoppet ? ', ' + hoppet + ' ikke prøvd' : ''}`); process.exit(feil ? 1 : 0);
