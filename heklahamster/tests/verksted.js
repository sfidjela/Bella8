/* Prøver verkstedet i nettleseren, på mobil og desktop: hele løpet fra ny bestilling til sendt pakke,
   med ekte QR-lesing fra et kamera som filmer en QR-kode vi lager selv.
   Kjør:  node tools/lokal.mjs --port 4201
          node tests/verksted.js http://localhost:4201 <koden fra «Første eier»-lenken> [skjermbildemappe]
   Er koden brukt fra før, logger testen inn med eieren den lagde sist.
   Krever Playwright. Testen lager egne bestillinger, og bryr seg ikke om dem som ligger der. */
'use strict';
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const merke = require('./merke');

const BASE = (process.argv[2] || 'http://localhost:4201').replace(/\/$/, ''), OPPSETT = process.argv[3] || '', shots = process.argv[4] || null;
const KODE = process.env.HH_KODE || 'hamster', EPOST = 'eier@eksempel.no', PASSORD = 'garn-og-tre-noster';
const mappe = fs.mkdtempSync(path.join(os.tmpdir(), 'hh-verksted-'));
if (shots) fs.mkdirSync(shots, { recursive: true });
let failed = 0;
const check = (ok, name, extra) => {
  if (!ok) failed++;
  console.log((ok ? '  ok   ' : '  FEIL ') + name + (extra !== undefined && !ok ? '  → ' + extra : ''));
};
/* Prøver på nytt til det stemmer, i stedet for å vente en fast tid. */
const til = async (fn, ms = 6000) => { const slutt = Date.now() + ms; let v; do { v = await fn().catch(() => null); if (v) return v; await new Promise(r => setTimeout(r, 60)); } while (Date.now() < slutt); return v; };

async function run(label, vis) {
  console.log('\n== ' + label + ' ==');
  const video = path.join(mappe, label + '.mjpeg'), ip = '10.9.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250);
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + video];
  const errors = [];
  const lagSide = async (browser, tilstand) => {
    const ctx = await browser.newContext({ ...vis, locale: 'nb-NO', timezoneId: 'Europe/Oslo', storageState: tilstand });
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
    await ctx.route('**/api/**', r => r.continue({ headers: { ...r.request().headers(), 'x-test-ip': ip } }));     // egen adresse, så bremsen ikke slår inn
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ contentType: 'text/css', body: '' }));
    const p = await ctx.newPage();
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/status of (401|403|404|409|400)/.test(m.text())) errors.push(m.text()); });     // svar vi ber om selv, som feil passord, er ikke feil i siden
    p.on('response', r => { if (r.status() === 404 && !/\/api\//.test(r.url())) errors.push('mangler: ' + r.url()); });
    return p;
  };
  const browser = await chromium.launch();
  let page = await lagSide(browser);
  const shot = async (name, hel) => { if (shots) { await page.waitForTimeout(150); await page.screenshot({ path: path.join(shots, label + '-' + name + '.png'), fullPage: !!hel }); } };
  // Man går via menyen, så siste trykk er et annet sted enn den neste knappen. Ellers tror siden det er et dobbelttrykk (kjerne.js).
  const ga = async (h) => { await page.mouse.click(1, 1); await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(50); };
  const beskjed = t => til(async () => t.test(await page.locator('#beskjed').innerText()));
  const smal = async (navn) => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(o <= 0, 'ingen sidelengs rulling: ' + navn, o + 'px'); };
  const antall = steg => page.locator('.maal a', { hasText: steg }).locator('b').innerText().then(Number);
  const lapp = (nr, steg) => page.locator('.slip[data-steg="' + steg + '"]', { hasText: nr });
  const boks = () => page.locator('dialog.boks[open]');

  // ---------- Inn ----------
  await page.goto(BASE + '/verksted/' + (OPPSETT ? '#inviter=' + OPPSETT : ''));
  if (await til(() => page.locator('#dNavn').isVisible(), 1500)) {
    await page.fill('#dNavn', 'Eva Eier'); await page.fill('#dEpost', EPOST); await page.fill('#dPass', PASSORD);
    await page.locator('#dorInnhold [type=submit]').click();
  } else {
    if (await page.locator('#dInn').isVisible()) await page.click('#dInn');
    await page.fill('#dEpost', EPOST); await page.fill('#dPass', 'feil passord'); await page.locator('#dorInnhold [type=submit]').click();
    check(await til(async () => /stemmer ikke/.test(await page.locator('#dorInnhold .feil').innerText())), 'feil passord sier fra');
    await page.fill('#dPass', PASSORD); await page.locator('#dorInnhold [type=submit]').click();
  }
  check(await til(() => page.locator('.idag').isVisible()), 'eieren er inne, og ser «I dag»');

  // ---------- Bestille slik nettsiden gjør det ----------
  const iButikken = async () => { const b = await lagSide(browser); await b.goto(BASE + '/'); if (await b.locator('#kode').count()) { await b.fill('#kode', KODE); await b.locator('[type=submit]').click(); await b.waitForLoadState('load'); } return b; };
  const butikk = await iButikken();
  const bestill = (mer, b = butikk) => b.evaluate(d => { HH.store.clearDraft(); return HH.store.createOrder(Object.assign({ product: 'stripe', embroidery: 'Du er savnet', buyerName: 'Kjersti Kjøpersen', email: 'prove@eksempel.no', greetType: 'tekst', greetText: 'Dette er en privat hilsen', reveal: false, addrMode: 'har', toName: 'Ingrid Prøve', toAddress: 'Eksempelveien 4', toZip: '7030', toCity: 'Trondheim' }, d)); }, mer || {}).then(r => ({ nr: r.order.id, token: r.order.greetingToken }));
  const o = await bestill(), feilOrdre = await bestill({ product: 'glis', embroidery: 'Hvorfor?', toName: 'Jonas Prøve' }), spor = await bestill({ product: 'bust', embroidery: 'God bedring', toName: 'Aud Prøve', addrMode: 'spor', toPhone: '40000001' });
  check(/^(TEST|HH)-\d+$/.test(o.nr), 'bestillingen er sendt fra nettsiden', o.nr);
  await butikk.context().close();

  // ---------- Sjekke ordene ----------
  await page.evaluate(() => V.oppdater());
  check(await til(async () => await page.locator('.forseg', { hasText: 'Mangler adresse' }).filter({ hasText: spor.nr }).count() === 1), 'den uten adresse ligger for seg'); await smal('I dag'); await shot('1-idag', true);
  await ga('#idag/sjekk');
  check(await til(() => lapp(o.nr, 'sjekk').isVisible()), 'bestillingen ligger i bunken som skal sjekkes');
  check(await lapp(o.nr, 'sjekk').locator('.ruter i').count() === 10 && /Du er savnet/.test(await lapp(o.nr, 'sjekk').locator('.ruter .kun-lest').innerText()), 'ordene vises tegn for tegn');
  await smal('Sjekke ordene');
  const for_ = await antall('Sjekk');
  await lapp(o.nr, 'sjekk').locator('[data-gjor]').click();
  check(await beskjed(new RegExp(o.nr + ' er sjekket')), 'ett trykk, og steget er ferdig');
  check(await antall('Sjekk') === for_ - 1 && await lapp(o.nr, 'sjekk').locator('.slip-gjort').isVisible(), 'lappen blir liggende med et klipp i, så knappene ikke flytter seg');
  await page.locator('#beskjed button').click();
  check(await til(() => lapp(o.nr, 'sjekk').locator('[data-gjor]').isVisible()) && await antall('Sjekk') === for_, '«Angre» i beskjeden legger den tilbake');
  await lapp(o.nr, 'sjekk').locator('[data-gjor]').click(); await beskjed(/er sjekket/);

  // ---------- Hekle, brodere ----------
  await ga('#idag/hekle');
  check(await til(async () => await page.locator('.stasjon').count() === 1 && await lapp(o.nr, 'hekle').isVisible()), 'målebåndet viser bare det som skal hekles');
  await lapp(o.nr, 'hekle').locator('[data-gjor]').click(); check(await beskjed(/er heklet.*brodere/), 'heklet, og siden sier hva som er neste');
  await ga('#idag/brodere'); await til(() => lapp(o.nr, 'brodere').isVisible());
  await lapp(o.nr, 'brodere').locator('[data-kopier]').click();
  check(await til(() => page.evaluate(() => navigator.clipboard.readText()).then(t => t === 'Du er savnet')), 'ordene kopieres nøyaktig');
  await smal('Brodere'); await shot('2-brodere');
  await lapp(o.nr, 'brodere').locator('[data-gjor]').click(); await beskjed(/er brodert/);

  // ---------- Pakke med kamera ----------
  await page.goto(BASE + '/verksted/#idag/pakke'); await til(() => lapp(o.nr, 'pakke').isVisible());
  check(await page.locator('.stasjon a', { hasText: 'Skann for å pakke' }).isVisible(), '«Skann for å pakke» ligger øverst i bunken');
  await shot('3-pakke');
  const bilder = await page.evaluate(tekst => {        // en film av QR-koden, som JPEG-bilder etter hverandre
    const q = qrcode(0, 'M'), c = document.createElement('canvas'), g = c.getContext('2d'); q.addData(tekst); q.make();
    c.width = 640; c.height = 480; const n = q.getModuleCount(), m = Math.floor(330 / n), x0 = (640 - n * m) / 2, y0 = (480 - n * m) / 2;
    g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.fillRect(x0 - 24, y0 - 24, n * m + 48, n * m + 48); g.fillStyle = '#111';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(x0 + k * m, y0 + r * m, m, m);
    return c.toDataURL('image/jpeg', .92).split(',')[1];
  }, BASE + '/hilsen.html#' + o.token);
  fs.writeFileSync(video, Buffer.concat(Array(10).fill(Buffer.from(bilder, 'base64'))));
  const tilstand = await page.context().storageState(); await page.context().close();
  const medKamera = await chromium.launch({ args });
  page = await lagSide(medKamera, tilstand);
  await page.goto(BASE + '/verksted/#skann/pakke/' + feilOrdre.nr);
  check(await til(async () => /ordene er ikke sjekket/i.test(await page.locator('.stoppskilt').innerText())), 'en som ikke er klar, kan ikke pakkes');
  await ga('#skann/pakke');
  check(await til(async () => /Stemmer alt/.test(await page.locator('#innhold h1').innerText()), 15000), 'kameraet leser QR-koden på hamsteren');
  const k = await page.locator('.kontroll').innerText().catch(() => '');
  check(/Stripehamsteren/.test(k) && /Du er savnet/.test(k) && /Ingrid Prøve/.test(k) && /Eksempelveien 4/.test(k) && k.includes('hører til ' + o.nr), 'hamster, ord, navn og adresse vises samlet');
  check(await til(() => page.evaluate(() => { const b = [...document.querySelectorAll('.kontroll img')]; return b.length > 0 && b.every(i => i.complete && i.naturalWidth > 0); })), 'bildet av hamsteren er lastet');
  await smal('Pakke'); await shot('4-stemmer-alt', true);
  // Lappen til en annen bestilling: gjør den andre klar, og skann feil lapp
  await page.evaluate(async nr => { const id = (await V.api('ordre', { id: nr })).id; for (const steg of ['sjekk', 'hekle', 'brodere']) await V.api('steg', { ids: [id], steg }); }, feilOrdre.nr);
  await ga('#skann/pakke/' + feilOrdre.nr);
  check(await til(async () => /Feil lapp/.test(await page.locator('#innhold h1').innerText()), 15000) && (await page.locator('.stoppskilt').innerText()).includes(o.nr), 'feil lapp på feil hamster stoppes');
  await shot('5-feil-lapp');
  await ga('#skann/pakke/' + o.nr); await til(async () => /Stemmer alt/.test(await page.locator('#innhold h1').innerText()), 15000);
  await page.click('#riktig'); check(await beskjed(new RegExp(o.nr + ' er pakket')), 'bekreftet og pakket');
  await page.waitForTimeout(900); check(/^Pakke$/.test(await page.locator('#innhold h1').innerText()), 'koden som fortsatt ligger foran kameraet, leses ikke om igjen');
  await ga('#skann'); check(await til(async () => (await page.locator('#innhold h1').innerText()) === o.nr, 15000), 'vanlig skanning åpner bestillingen');
  const blind = await lagSide(browser, tilstand); await blind.goto(BASE + '/verksted/#skann/pakke/' + feilOrdre.nr);      // en maskin uten kamera
  check(await til(async () => /ikke noe kamera/.test(await blind.locator('.kamera').innerText())), 'uten kamera sier siden hva man gjør i stedet');
  await blind.click('#uten'); check(await til(async () => /ikke skannet/.test(await blind.locator('.kontroll').innerText())), 'da kan man se etter selv, og siden sier at lappen ikke er skannet'); await blind.context().close();

  // ---------- Sende ----------
  await ga('#idag/sende'); await til(() => lapp(o.nr, 'sende').isVisible());
  await lapp(o.nr, 'sende').locator('[data-sporing]').fill('7035 1234 no'); await shot('6-sende');
  await lapp(o.nr, 'sende').locator('[data-gjor]').click(); check(await beskjed(new RegExp(o.nr + ' er sendt')), 'sendt');
  await ga('#ordre/' + o.nr); await til(() => page.locator('.klippekort').isVisible());
  check(await page.locator('.klippekort .er-klippet').count() === 5, 'klippekortet har fem klipp');
  check(/70351234NO/.test(await page.locator('.neste').innerText()), 'sporingsnummeret er med');
  check(/Hamsteren er sendt/.test(await page.locator('.ordre').innerText()), 'meldingen til kjøperen er skrevet');
  check(!/privat hilsen/.test(await page.locator('.ordre').innerText()), 'innholdet i hilsenen vises ikke');
  await smal('bestillingen'); await shot('7-sendt', true);
  await page.locator('[data-gjor=angre]').click();
  check(await til(async () => /Neste: sende/.test(await page.locator('.neste').innerText())), '«Sendt» kan angres');

  // ---------- Meldt hilsen ----------
  await ga('#ordre/' + feilOrdre.nr); await til(async () => (await page.locator('.ordre h1').innerText()) === feilOrdre.nr);
  check(await page.locator('[data-gjor=hilsen]').count() === 0 && /privat/.test(await page.locator('#hilsenen').innerText()), 'en hilsen ingen har meldt, kan ikke åpnes');
  await page.evaluate(n => fetch('/api/hilsen/meld', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hh': '1' }, body: JSON.stringify({ nokkel: n, grunn: 'Dette er ubehagelig' }) }), feilOrdre.token);
  await ga('#idag'); check(await til(async () => (await page.locator('.forst').innerText()).includes('Hilsenen i ' + feilOrdre.nr + ' er meldt')), 'en meldt hilsen ligger øverst på «I dag»');
  await page.locator('.forst .rad', { hasText: feilOrdre.nr }).locator('a').click(); await page.locator('[data-gjor=hilsen]').click();
  check(await til(async () => /Dette er en privat hilsen/.test(await boks().innerText())), 'da kan en eier se den');
  await boks().locator('[type=submit]').click(); check(await til(async () => /er tatt bort/.test(await page.locator('#hilsenen').innerText())), 'og ta den bort');
  await page.locator('#beskjed button').click(); check(await til(async () => /Meldt av den som fikk den/.test(await page.locator('#hilsenen').innerText())), 'og angre. Den er fortsatt meldt til noen har bestemt seg');
  await page.locator('[data-gjor=hilsen]').click(); await boks().getByText('Den er grei, behold den').click();
  check(await til(async () => /Innholdet er privat/.test(await page.locator('#hilsenen').innerText())), 'eller beholde den');

  // ---------- Rette opp, vente og avbestille ----------
  await ga('#ordre/' + spor.nr); await til(async () => (await page.locator('#innhold h1').innerText()) === spor.nr);
  await page.locator('[data-gjor=adresse]').click(); await boks().locator('[name=adresse]').fill('Skogveien 2'); await boks().locator('[name=postnr]').fill('12'); await boks().locator('[name=sted]').fill('Bergen');
  await boks().locator('[type=submit]').click();
  check(await til(async () => /Fire sifre/.test(await boks().innerText())), 'feil i adressen vises ved riktig felt');
  await shot('8-adresse'); await boks().locator('[name=postnr]').fill('5003'); await boks().locator('[type=submit]').click();
  check(await til(async () => /Skogveien 2\s+5003 Bergen/.test(await page.locator('.ordre').innerText())), 'adressen er lagt inn');
  await page.locator('[data-gjor=ord]').click(); await boks().locator('[name=brodering]').fill('God bedring, Aud'); await boks().locator('[type=submit]').click();
  check(await til(async () => /Ordene er endret/.test(await page.locator('#beskjed').innerText()) && await page.locator('.magefigur span').innerText() === 'God bedring, Aud'), 'ordene er rettet, også på bildet');
  await page.locator('#beskjed button').click(); check(await til(async () => await page.locator('.magefigur span').innerText() === 'God bedring'), 'og kan angres');
  await page.locator('[data-gjor=vent]').click(); await boks().locator('[type=submit]').click();
  check(await til(async () => /Skriv noen ord/.test(await boks().innerText())), 'på vent må ha en grunn');
  await boks().locator('[name=vent]').fill('Tomt for gult garn'); await boks().locator('[type=submit]').click();
  check(await til(async () => /På vent\s+Tomt for gult garn/.test(await page.locator('.neste').innerText())), 'satt på vent');
  await page.locator('[data-gjor=fortsett]').click(); check(await til(async () => /Neste: sjekk/.test(await page.locator('.neste').innerText())), 'tatt av vent');
  await page.fill('#notatTekst', 'Mor ringte.\nVil ha <b>rød</b> nese.'); await page.locator('#notat button').click();
  check(await til(async () => (await page.locator('.notater').innerText()).includes('Vil ha <b>rød</b> nese.')), 'notatet er lagret, og vises som det ble skrevet');
  await page.locator('[data-gjor=avbestill]').click(); await shot('9-avbestill'); await boks().locator('[type=submit]').click();
  check(await til(async () => /Avbestilt/.test(await page.locator('.neste h2').innerText())), 'avbestilt');
  await page.locator('#beskjed button').click(); check(await til(async () => /Neste: sjekk/.test(await page.locator('.neste').innerText())), 'avbestillingen kan angres');

  // ---------- Flere om gangen, og en ferdig fra hylla ----------
  await page.evaluate(async () => { for (const h of ['stripe', 'glis']) await V.api('laget_lagre', { hamster: h, lagetAv: 'Test' }); });
  const nye = []; { const b = await lagSide(browser); await b.goto(BASE + '/'); if (await b.locator('#kode').count()) { await b.fill('#kode', KODE); await b.locator('[type=submit]').click(); await b.waitForLoadState('load'); }
    for (const hamster of ['stripe', 'glis']) nye.push(await b.evaluate(h => { HH.store.clearDraft(); return HH.store.createOrder({ product: h, embroidery: '', buyerName: 'Kjersti Kjøpersen', email: 'prove@eksempel.no', greetType: 'tekst', greetText: '', reveal: false, addrMode: 'har', toName: 'Bo Prøve', toAddress: 'Vei 1', toZip: '0150', toCity: 'Oslo' }).then(r => r.order.id); }, hamster)); await b.context().close(); }
  await ga('#idag'); await ga('#idag/sjekk'); await til(() => lapp(nye[1], 'sjekk').isVisible());
  await page.locator('[data-velger=sjekk]').click();
  for (const nr of nye) await page.locator('.slip', { hasText: nr }).locator('[data-velg]').check();
  await merke.legg(page); check(!(await merke.under(page)).length, 'merket fra Netlify dekker verken menyen eller knappen til de valgte', (await merke.under(page)).join(', ')); await merke.bort(page);
  check(/2 valgt/.test(await page.locator('.valglinje').innerText()), 'to er valgt'); await smal('velg flere'); await shot('10-velg-flere');
  await page.locator('[data-gjorvalgte]').click(); check(await beskjed(/2 bestillinger er sjekket/), 'to gjøres ferdig sammen');
  await ga('#idag/hekle'); await til(() => lapp(nye[0], 'hekle').isVisible());
  const hylle = page.locator('.slip', { has: page.locator('[data-hylle]') }).first(), hyllenr = await hylle.locator('.slip-topp a').innerText(); await shot('11-hylla');
  await hylle.locator('[data-hylle]').click(); check(await beskjed(new RegExp(hyllenr + ' fikk nr\\. \\d+ fra hylla')), 'en ferdig fra hylla brukes til bestillingen');
  await page.locator('#beskjed button').click(); check(await til(() => lapp(hyllenr, 'hekle').locator('[data-gjor]').isVisible()), 'og kan legges tilbake');

  // ---------- Prisen ----------
  const pris = async t => { await page.evaluate(() => { location.hash = '#nettsiden/pris'; }); await page.locator('#s_hamster').waitFor();      // uten et trykk imellom, som når man går tilbake i nettleseren
    await page.fill('#s_hamster', String(t)); await page.locator('.lapp [type=submit]').click(); };
  const visMeg = () => page.evaluate(() => fetch('/js/innhold.js?side=varm&fersk=' + Date.now()).then(r => r.text()).then(t => Number(t.match(/"priser":\{[^}]*"hamster":(\d+)/)[1])));
  await pris(459); check(await beskjed(/^Lagret/) && await visMeg() === 459, 'ny pris gjelder på nettsiden med en gang');
  await pris(469); check(await til(async () => await visMeg() === 469), 'og den kan endres en gang til rett etterpå');      // ble tatt for et dobbelttrykk
  await page.locator('#beskjed button').click(); check(await til(async () => await visMeg() === 459), '«Angre» gir den forrige prisen tilbake');
  await pris(449); check(await til(async () => await visMeg() === 449), 'og så er den som før');

  // ---------- Hvor lenge vi lagrer ----------
  const lagring = async (a, h) => { await ga('#nettsiden/lagring'); await page.locator('#s_adresseDager').waitFor(); await page.selectOption('#s_adresseDager', a); await page.selectOption('#s_hilsenDager', h); await page.locator('.lapp [type=submit]').click(); };
  await ga('#nettsiden'); check(await til(async () => /Adresser: 1 år\. Hilsener: 1 år\./.test(await page.locator('.nt-liste').innerText())), 'begge deler lagres i ett år');
  for (const [a, h] of [['90', '365'], ['365', '']]) { await lagring(a, h);
    check(/minst like lenge som hilsenene/.test(await page.locator('.lapp .feil').innerText()) && await page.locator('#s_adresseDager').getAttribute('aria-invalid') === 'true', 'adressene kan ikke slettes før hilsenene: ' + a + ' og ' + (h || 'aldri')); }
  await shot('12-lagring');
  await lagring('90', '90'); await boks().locator('[type=submit]').click(); check(await beskjed(/^Lagret/) && await til(async () => /Adresser: 3 måneder\. Hilsener: 3 måneder\./.test(await page.locator('.nt-liste').innerText())), 'kortere tid lagres etter et spørsmål');
  await lagring('365', '365'); check(await til(async () => /Adresser: 1 år\. Hilsener: 1 år\./.test(await page.locator('.nt-liste').innerText())), 'og så er det som før');

  // ---------- Slette når noen ber om det ----------
  const butikk2 = await iButikken(), bort = await bestill({ embroidery: 'Slett meg', toName: 'Sletta Prøve', buyerName: 'Kjersti Slettesen', email: 'sletta@eksempel.no' }, butikk2), kladd = await bestill({ embroidery: '' }, butikk2); await butikk2.context().close();
  await ga('#ordre/' + bort.nr); await til(async () => (await page.locator('.ordre h1').innerText()) === bort.nr);
  check(/Ingen angrerett, for ordene er kjøperens egne/.test(await page.locator('#prisen').innerText()), 'bestillingen sier om kjøperen har angrerett');
  await page.locator('[data-gjor=hilsenSlett]').click(); await shot('13-slett-hilsen'); await boks().locator('[data-nei]').click(); check(await til(async () => await boks().count() === 0) && /Innholdet er privat/.test(await page.locator('#hilsenen').innerText()), '«Behold den» sletter ingenting');
  await page.locator('[data-gjor=hilsenSlett]').click(); await boks().locator('[type=submit]').click();
  check(await til(async () => /slettet for godt/.test(await page.locator('#hilsenen').innerText())) && await page.locator('#hilsenen button').count() === 0, 'en eier kan slette hilsenen, og den kan ikke legges tilbake');
  check(await page.locator('[data-gjor=slettAlt]').count() === 0, 'alt om en åpen bestilling kan ikke slettes');
  await page.locator('[data-gjor=avbestill]').click(); await boks().locator('[type=submit]').click(); await til(async () => /Avbestilt/.test(await page.locator('.neste h2').innerText()));
  await page.locator('[data-gjor=slettAlt]').click(); await boks().locator('[type=submit]').click(); check(await til(async () => /Ordene er slettet/.test(await page.locator('.ordre').innerText())), 'alt om en avbestilt kan slettes');
  { const t = await page.locator('.ordre').innerText(); check(!/Slett meg|Sletta|sletta@|Slettesen|til Slettet|Ta den opp igjen/.test(t) && /Navnet og e-posten er slettet/.test(t) && /449 kr/.test(t) && await page.locator('[data-gjor=slettAlt], [data-gjor=kjoper], [data-gjor=kopierAdresse]').count() === 0, 'da står bare det regnskapet trenger', t.slice(0, 300)); }
  await smal('slettet bestilling'); await shot('14-slettet');

  // Lange e-poster: nettlesere på Windows åpner ikke lenker over 2048 tegn. Da kopieres teksten i stedet.
  { const c = await browser.newContext({ ...vis, locale: 'nb-NO', timezoneId: 'Europe/Oslo', storageState: await page.context().storageState(), userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', permissions: ['clipboard-read', 'clipboard-write'] }), w = await c.newPage();
    const lenken = async p => { await p.goto(BASE + '/verksted/#meldinger'); const l = p.locator('.mel', { hasText: kladd.nr }); await l.waitFor(); return [l, await l.locator('[data-apne]').getAttribute('href')]; };
    const [l, kort] = await lenken(w); await l.locator('[data-apne]').evaluate(a => { a.addEventListener('click', e => e.preventDefault()); }); await l.locator('[data-apne]').click();
    check(!/body=/.test(kort) && kort.length < 300 && await til(async () => /14 dagers angrerett/.test(await w.evaluate(() => navigator.clipboard.readText()))), 'på Windows kopieres en lang tekst, i stedet for en lenke som ikke virker', kort.slice(0, 200)); await c.close();
    const [, hel] = await lenken(page); check(/body=/.test(hel) && /Angreskjema/.test(decodeURIComponent(hel)), 'ellers er e-posten ferdig utfylt, med angreskjemaet i'); }

  // ---------- Finne en bestilling ----------
  await ga('#ordrer'); await til(() => page.locator('.ordreliste').isVisible()); await page.selectOption('#filter', 'alle'); await page.fill('#sok', o.nr);
  check(await til(async () => await page.locator('.ordrerad').count() === 1 && (await page.locator('.ordrerad').innerText()).includes('Ingrid Prøve')), 'søk på nummer finner den ene'); await smal('Ordrer');
  await page.fill('#sok', '<img src=x onerror=alert(1)>'); check(await til(async () => /Ingen treff/.test(await page.locator('#treff').innerText())) && await page.locator('#treff img').count() === 0, 'rare søk gir et rolig svar');
  await page.fill('#sok', ''); await til(async () => await page.locator('.ordrerad').count() > 1); await shot('12-ordrer');
  await page.locator('.ordrerad').first().click(); check(await til(() => page.locator('.klippekort').isVisible()), 'en rad åpner bestillingen');

  // ---------- Flere pakker på en gang, gamle lapper og notater ----------
  await page.evaluate(async nye => { for (const nr of nye) { const o = await V.api('ordre', { id: nr }); for (const steg of ['hekle', 'pakke']) await V.api('steg', { ids: [o.id], steg }); } }, nye);
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('notat', { id: o.id, tekst: 'Sløyfe rundt' }); }, nye[0]);
  await ga('#idag'); await ga('#idag/sende'); await til(() => lapp(nye[0], 'sende').isVisible());
  check(/Sløyfe rundt/.test(await page.locator('.slip', { hasText: nye[0] }).innerText()), 'det nyeste notatet står på lappen');
  await page.locator('[data-velger=sende]').click(); const felt = nr => page.locator('.slip', { hasText: nr }).locator('[data-sporing]');
  await felt(nye[0]).fill('CS 100 200 300 NO'); await felt(nye[1]).fill('CS 100 200 400 NO');
  check(/2 valgt/.test(await page.locator('.valglinje').innerText()), 'et sporingsnummer krysser av pakken'); await smal('velg flere pakker'); await shot('15-flere-pakker');
  await page.locator('[data-gjorvalgte]').click(); check(await beskjed(/2 bestillinger er sendt/), 'to pakker sendes sammen');
  const nummer = await page.evaluate(async nye => Promise.all(nye.map(nr => V.api('ordre', { id: nr }).then(o => o.sporing))), nye);
  check(nummer.join() === 'CS100200300NO,CS100200400NO', 'og hver får sitt eget sporingsnummer', nummer.join());
  await page.locator('#beskjed button').click(); check(await til(() => lapp(nye[0], 'sende').isVisible()), 'begge kan angres på en gang');
  await lapp(nye[0], 'sende').locator('[data-sporing]').fill('123'); await lapp(nye[0], 'sende').locator('[data-gjor]').click();
  check(await til(async () => await boks().isVisible() && /123/.test(await boks().innerText())), 'et rart sporingsnummer spørres det om'); await shot('16-rart-nummer'); await page.keyboard.press('Escape'); await boks().waitFor({ state: 'hidden' });

  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('lapper', { ids: [o.id], skrevetUt: true }); await V.api('ordre_endre', { id: o.id, adresse: 'Ny gate 7', postnr: '0155', sted: 'Oslo' }); }, nye[1]);
  await ga('#idag/pakke'); check(await til(async () => /må skrives ut på nytt/.test(await page.locator('.slip', { hasText: nye[1] }).innerText())), 'bunken sier at lappen som er skrevet ut, er gammel'); await shot('17-gammel-lapp');
  await ga('#skann/pakke/' + nye[1]); check(await til(async () => /Lappene gjelder ikke lenger/.test(await page.locator('.stoppskilt').innerText())), 'en gammel lapp kan ikke pakkes'); await shot('18-gammel-lapp-stopp');
  await ga('#ordre/' + nye[1]); await til(() => page.locator('.klippekort').isVisible());
  const kjop = () => page.locator('#prisen').innerText(), rettKjoper = async (felt, v) => { await page.locator('[data-gjor=kjoper]').click(); await boks().locator('[name=' + felt + ']').fill(v); await boks().locator('[type=submit]').click(); };
  check(/Kjersti Kjøpersen/.test(await kjop()) && /Bare vi ser hvem det er\. Ikke gi navnet videre/.test(await kjop()), 'bestillingen sier hvem som har bestilt, og at det blir hos oss'); await page.locator('#prisen').scrollIntoViewIfNeeded(); await shot('18b-kjoper');
  await rettKjoper('epost', 'rettet@eksempel.no'); check(await til(async () => /rettet@eksempel\.no/.test(await kjop()) && /Kjersti Kjøpersen/.test(await kjop())), 'en feil e-postadresse kan rettes');
  await rettKjoper('kjoper', ' '); check(await til(async () => /Skriv navnet til kjøperen/.test(await boks().innerText())), 'navnet til kjøperen kan ikke tas bort'); await shot('18c-rett-kjoper'); await page.keyboard.press('Escape'); await boks().waitFor({ state: 'hidden' });
  await rettKjoper('kjoper', 'Kjersti Rettetsen'); check(await til(async () => /Kjersti Rettetsen/.test(await kjop())), 'men det kan rettes');
  await page.locator('#beskjed button').click(); check(await til(async () => /Kjersti Kjøpersen/.test(await kjop()) && /rettet@eksempel\.no/.test(await kjop())), 'og angres'); await smal('kjøperen');
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('avbestill', { id: o.id }); }, nye[1]);
  await ga('#idag'); check(await til(async () => new RegExp(nye[1] + ' er avbestilt\\. Hamsteren er nr\\. \\d+ på hylla').test((await page.locator('.idag').innerText()).replace(/\s+/g, ' '))), '«I dag» sier hvor hamsteren til en avbestilt ligger'); await shot('19-avbestilt-i-dag');
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('avbestill', { id: o.id, angre: true }); }, nye[1]);

  // ---------- Utskriften: begge lappene må ut før den er merket ----------
  await page.evaluate(() => { window.print = () => { window.skrevet = (window.skrevet || 0) + 1; }; }); const idNy = await page.evaluate(nr => V.api('ordre', { id: nr }).then(o => o.id), nye[1]);
  await ga('#utskrift/' + idNy); check(await til(() => page.locator('.ut-lapp').first().isVisible()), 'lappene vises på skjermen'); await smal('utskrift'); await shot('20-utskrift', true);
  check(!/Kjersti|Kjøpersen/.test(await page.locator('body').innerText()), 'navnet til kjøperen står ikke på lappene, og ikke på siden der de skrives ut');

  // ---------- Økta går ut mens man jobber ----------
  await ga('#ordre/' + nye[0]); await til(() => page.locator('.klippekort').isVisible()); await page.fill('#notatTekst', 'Dette må ikke bli borte');
  const kaker = await page.context().cookies(), okt = kaker.filter(c => /okt/.test(c.name)); await page.context().clearCookies({ name: okt[0].name });
  await page.locator('#notat button').click(); check(await til(() => page.locator('#dPass').isVisible()), 'er økta ute, kommer innloggingen opp oppå siden'); await shot('21-inn-igjen');
  if (await page.locator('#dEpost').isVisible() && !await page.inputValue('#dEpost')) await page.fill('#dEpost', EPOST); await page.fill('#dPass', PASSORD); await page.locator('dialog[open] [type=submit]').click();
  check(await til(async () => /Dette må ikke bli borte/.test(await page.locator('.ordre').innerText() + await page.inputValue('#notatTekst').catch(() => ''))), 'og det man skrev, er der ennå');

  // ---------- Menyen ----------
  const bred = vis.viewport.width > 900;
  check(await page.locator('#meny').evaluate((e, b) => { const r = e.getBoundingClientRect(); return b ? r.top < 80 : Math.abs(innerHeight - r.bottom) < 2; }, bred), bred ? 'menyen ligger øverst' : 'menyen ligger nederst, ved tommelen');
  const sma = await page.evaluate(() => [...document.querySelectorAll('.ordre button, .ordre a, #meny a, #meny button')].filter(e => e.offsetParent && !e.closest('address, .rad p, .slip-topp')).map(e => [e.textContent.trim().slice(0, 30), Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44 && !/@/.test(x[0])));
  check(!sma.length, 'alt man trykker på er minst 44 px høyt', JSON.stringify(sma));

  // ---------- Verkstedlappen skannet med mobilkameraet, uten å være logget inn ----------
  const ute = await lagSide(browser); await ute.goto(BASE + '/verksted/#ordre/' + o.nr);
  await ute.locator('#dEpost').waitFor(); await ute.fill('#dEpost', EPOST); await ute.fill('#dPass', PASSORD); await ute.locator('#dorInnhold [type=submit]').click();
  check(await til(async () => (await ute.locator('.ordre h1').innerText()) === o.nr), 'etter innlogging kommer bestillingen opp'); await ute.context().close();

  // ---------- Den som hekler ----------
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('steg', { ids: [o.id], steg: 'hekle', angre: true }); }, nye[1]);
  const lenke = await page.evaluate(() => V.api('inviter', { navn: 'Hanne Hekler', rolle: 'hekler' }).then(r => r.lenke)), hun = 'hanne-' + label + '-' + Date.now() + '@eksempel.no';
  const eier = page; page = await lagSide(browser); await page.goto(lenke); await page.locator('#dEpost').waitFor();
  check(await page.inputValue('#dNavn') === 'Hanne Hekler', 'invitasjonen kjenner navnet'); await page.fill('#dEpost', hun); await page.fill('#dPass', 'strikkepinne og kaffe'); await page.locator('#dorInnhold [type=submit]').click();
  check(await til(() => page.locator('.idag').isVisible()), 'hekleren er inne');
  const h = await page.locator('body').innerText();
  check(await page.locator('.maal a').count() === 2 && !/undefined|null|NaN/.test(h), 'hekleren ser bare hekling og brodering');
  check(!/Prøve,|Ingrid|Jonas|Kjersti|Kjøpersen|eksempel\.no|\d kr/.test(h), 'og ingen navn, adresser eller priser'); await smal('hekleren'); await shot('13-hekler', true);
  await ga('#idag/hekle'); await til(() => lapp(nye[1], 'hekle').isVisible());
  await lapp(nye[1], 'hekle').locator('[data-gjor]').click(); check(await beskjed(/er heklet/), 'hekleren gjør ferdig');
  await page.locator('#beskjed button').click(); check(await beskjed(/Angret/), 'og kan angre');
  await ga('#ordre/' + nye[1]); check(await til(() => page.locator('.klippekort').isVisible()) && !/undefined|null|NaN|Kjersti|Kjøpersen/.test(await page.locator('.ordre').innerText()), 'bestillingen vises uten hull, og uten hvem som har bestilt'); await smal('hekleren, bestillingen'); await shot('14-hekler-ordre', true);
  await page.fill('#notatTekst', 'Garnet er litt tykkere'); await page.locator('#notat button').click(); check(await til(async () => /litt tykkere/.test(await page.locator('.notater').innerText())), 'hekleren kan skrive et notat');
  await ga('#skann/pakke'); check(await til(async () => /Skann en lapp/.test(await page.locator('#innhold h1').innerText())), 'hekleren kan skanne, men ikke pakke');
  await ga('#ordrer'); check(await til(() => page.locator('.idag').isVisible()), 'sider hekleren ikke har, går til «I dag»');
  await page.click('#loggUt'); check(/Vil du logge ut/.test(await boks().innerText()), 'spør før den logger ut'); await boks().locator('[type=submit]').click(); check(await til(() => page.locator('#dEpost').isVisible()), 'logget ut');
  // Den som er ny, har bare koden til nettsidene, og prøver den. Da skal siden si hvor de må gå.
  { let sendt = 0; page.on('request', r => { if (/\/api\/inn$/.test(r.url())) sendt++; });
    await page.fill('#dEpost', 'heklahamster'); await page.fill('#dPass', KODE); await page.locator('#dorInnhold [type=submit]').click();
    check(await til(async () => /må du bruke lenken du har fått/.test(await page.locator('#dorInnhold .feil').innerText())) && sendt === 0 && await page.evaluate(() => document.activeElement.id) === 'dEpost', 'den som er ny og prøver koden til nettsidene, får vite at de må bruke lenken');
    check(/Koden til nettsidene virker ikke her/.test(await page.locator('#dorInnhold').innerText()), 'det står også under innloggingen'); await smal('innloggingen'); await shot('15-innlogging', true);
    await page.fill('#dEpost', EPOST); await page.fill('#dPass', ''); await page.locator('#dorInnhold [type=submit]').click(); check(await til(async () => /Skriv passordet ditt/.test(await page.locator('#dorInnhold .feil').innerText())) && sendt === 0, 'glemmer man passordet, sier siden det'); }
  await page.context().close(); page = eier;

  check(errors.length === 0, 'ingen feil i nettleseren', [...new Set(errors)].join(' | '));
  await medKamera.close(); await browser.close();
}

(async () => {
  await run('mobil', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await run('desktop', { viewport: { width: 1280, height: 860 } });
  fs.rmSync(mappe, { recursive: true, force: true });
  console.log(failed ? '\n' + failed + ' feil' : '\nAlt i orden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
