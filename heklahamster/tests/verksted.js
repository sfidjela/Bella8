/* Prøver verkstedet i nettleseren, på mobil og desktop: hele løpet fra ny bestilling til sendt pakke.
   QR-koden leses av arket som kommer på skjermen, og et kamera filmer den samme koden. Den som hekler, går gjennom siden på merkelappen uten innlogging.
   Kjør:  node tools/lokal.mjs --port 4201
          node tests/verksted.js http://localhost:4201 <koden fra «Første eier»-lenken> [skjermbildemappe]
   Er koden brukt fra før, logger testen inn med eieren den lagde sist.
   HH_BARE=mobil eller desktop kjører bare den ene.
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
    p.on('console', m => { if (m.type() === 'error' && !/status of (401|403|404|409|400)/.test(m.text()) && !(p.utenNett && /ERR_FAILED/.test(m.text()))) errors.push(m.text()); });     // svar vi ber om selv, som feil passord, er ikke feil i siden
    p.on('response', r => { if (r.status() === 404 && !/\/api\//.test(r.url())) errors.push('mangler: ' + r.url()); });
    return p;
  };
  const browser = await chromium.launch();
  let page = await lagSide(browser);
  const shot = async (name, hel, p = page) => { if (shots) { await p.waitForTimeout(150); await p.screenshot({ path: path.join(shots, label + '-' + name + '.png'), fullPage: !!hel }); } };
  // Man går via menyen, så siste trykk er et annet sted enn den neste knappen. Ellers tror siden det er et dobbelttrykk (kjerne.js).
  const ga = async (h) => { await page.mouse.click(1, 1); await page.evaluate(x => { location.hash = x; }, h); await page.waitForTimeout(50); };
  const beskjed = t => til(async () => t.test(await page.locator('#beskjed').innerText()));
  const smal = async (navn, p = page) => { const o = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); check(o <= 0, 'ingen sidelengs rulling: ' + navn, o + 'px'); };
  const antall = steg => page.locator('.maal a', { hasText: steg }).locator('b').innerText().then(Number);
  const lapp = (nr, steg) => page.locator('.stasjon[aria-labelledby="h-' + steg + '"]').locator('.slip, .rad', { hasText: nr });
  const boks = () => page.locator('dialog.boks[open]');
  const tittel = (p = page) => p.locator('h1').last().innerText().then(t => t.replace(/[\u00ad\s]+/g, ' ').trim());
  const tilTittel = (re, ms, p = page) => til(async () => re.test(await tittel(p)), ms);
  const hent = nr => page.evaluate(n => V.api('ordre', { id: n }), nr);
  /* De to spørsmålene. navn: hamsteren man ser (null: ingen av dem). ord: det man leser ('': bar mage, null: noe annet). Et trykk rett etter det forrige teller ikke, derfor pausene. */
  const svar = async (navn, ord, p = page) => {
    await p.locator('.ml-bilder').waitFor(); await p.waitForTimeout(1050); await (navn ? p.locator('.ml-bilde img[alt="' + navn + '"]') : p.locator('.ml-spor .knapper button')).click();
    await p.locator('.ml-ord').waitFor(); await p.waitForTimeout(1050); await (ord ? p.locator('.ml-ordet').getByText(ord, { exact: true }) : p.locator('.ml-spor .knapper button').nth(ord === '' ? 0 : 1)).click();
  };
  /* Trykker «Skriv ut» og svarer på om papiret kom ut. */
  const skrivUt = async (ja) => {
    await page.locator('.ut-bord .ut-ark').first().waitFor(); await page.waitForTimeout(1050); await page.evaluate(() => { window.print = () => { window.skrevet = (window.skrevet || 0) + 1; setTimeout(() => dispatchEvent(new Event('afterprint')), 30); }; });
    await page.locator('.ut-valg [type=submit]').click(); await boks().waitFor(); await boks().locator(ja ? '[type=submit]' : '[data-nei]').click(); await til(async () => await boks().count() === 0);
  };
  /* Det samme uten å gå gjennom sidene, for bestillinger som bare skal være kommet et stykke på vei. */
  const lagFerdig = (nr, bare) => page.evaluate(async ([nr, bare]) => {
    const o = await V.api('ordre', { id: nr }), l = (await V.api('lapper', { ids: [o.id] })).lapper[0]; await V.api('lapper', { ids: [o.id], skrevetUt: 'ark', koder: { [o.id]: l.kode } }); if (bare) return l.lappLenke;
    await V.api('lapp_svar', { id: o.id, svar: { hamster: o.hamster.id, ord: o.brodering } }); return l.lappLenke;
  }, [nr, bare]);
  const pakkDen = nr => page.evaluate(async nr => {
    const o = await V.api('ordre', { id: nr }); if (!o.skrevetUt) await V.api('lapper', { ids: [o.id], skrevetUt: 'adresse', rev: { [o.id]: o.rev } });
    await V.api('steg', { ids: [o.id], steg: 'pakke', lapp: nr, svar: { hamster: o.hamster.id, ord: o.brodering }, adresselapp: (await V.api('lapper', { ids: [o.id] })).lapper[0].kontroll });
  }, nr);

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
  const iButikken = async () => { const b = await lagSide(browser); await b.goto(BASE + '/'); if (await b.locator('#kode').count()) { await b.click('.dor summary'); await b.fill('#kode', KODE); await b.locator('.dor details [type=submit]').click(); await b.waitForLoadState('load'); } return b; };
  const butikk = await iButikken();
  const bestill = (mer, b = butikk) => b.evaluate(d => { HH.store.clearDraft(); return HH.store.createOrder(Object.assign({ product: 'stripe', embroidery: 'Du er savnet', buyerName: 'Kjersti Kjøpersen', email: 'prove@eksempel.no', greetType: 'tekst', greetText: 'Dette er en privat hilsen', reveal: false, addrMode: 'har', toName: 'Ingrid Prøve', toAddress: 'Eksempelveien 4', toZip: '7030', toCity: 'Trondheim' }, d)); }, mer || {}).then(r => ({ nr: r.order.id, token: r.order.greetingToken }));
  const o = await bestill(), feilOrdre = await bestill({ product: 'glis', embroidery: 'Hvorfor?', toName: 'Jonas Prøve' }), spor = await bestill({ product: 'bust', embroidery: 'God bedring', toName: 'Aud Prøve', addrMode: 'spor', toPhone: '40000001' });
  check(/^(TEST|HH)-\d+$/.test(o.nr), 'bestillingen er sendt fra nettsiden', o.nr);
  await butikk.context().close();

  // ---------- Gjør klar: les ordene, og skriv ut arket ----------
  check((await page.locator('.stasjon h2').allInnerTexts()).map(x => x.replace(/\s+/g, ' ')).join(', ') === '1 Gjør klar, 2 Lages, 3 Pakk, 4 Send', 'de fire stegene står alltid i samme rekkefølge');
  await ga('#idag/sjekk');
  check(await til(() => lapp(o.nr, 'sjekk').isVisible()), 'bestillingen ligger under «Gjør klar»');
  check(await lapp(o.nr, 'sjekk').locator('.ruter i').count() === 10 && /Du er savnet/.test(await lapp(o.nr, 'sjekk').locator('.ruter .kun-lest').innerText()), 'ordene vises tegn for tegn'); check(/10 tegn på magen/.test(await lapp(o.nr, 'sjekk').innerText()), 'med det samme antallet som på arket');
  await smal('Gjør klar'); await shot('2-gjor-klar');
  await lapp(o.nr, 'sjekk').getByText('Skriv ut arket').click();
  check(await til(async () => await page.locator('.ut-ark').count() === 2), 'ett ark til den som hekler, med to sider');
  { const foran = (await page.locator('.ut-ark').nth(0).innerText()).replace(/\u00ad/g, ''), bak = (await page.locator('.ut-ark').nth(1).innerText()).replace(/\u00ad/g, '');
    check(foran.includes(o.nr) && /Stripehamsteren/.test(foran) && /Du er savnet/.test(foran) && /10 tegn/.test(foran) && /Ferdig senest/.test(foran), 'foran står nummeret, hamsteren, ordene og når den skal være ferdig');
    check(/Hekle hamsteren[\s\S]*Sett på ordene[\s\S]*Knyt på merkelappen[\s\S]*Skann merkelappen[\s\S]*Lever hamsteren/.test(foran) && await page.locator('.ut-ark').nth(0).locator('.ut-hals .ut-qr').count() === 1, 'og stegene og merkelappen med QR-koden');
    check(await page.locator('.uj').first().evaluate(e => { const r = s => e.querySelector(s).getBoundingClientRect(), n = r('.uj-notat'), a = e.closest('.ut-ark').getBoundingClientRect(); return /Stemte ikke oppskriften/.test(e.querySelector('.uj-notat').innerText) && n.left >= r('.uj-ved').right && n.right <= a.right && n.top >= r('.uj-steg').bottom && n.bottom <= a.bottom; }), 'den som hekler, kan skrive hva som ikke stemte i oppskriften');
    check(/Kropp og hode/.test(bak) && /1\. omg/.test(bak) && /Sett den sammen/.test(bak) && await page.locator('.uo-spalter > div').evaluateAll(d => d.every(s => s.scrollHeight <= s.clientHeight + 1)), 'oppskriften står bak, og hele får plass');
    check(!/Ingrid|Eksempelveien|Trondheim|Kjersti|Kjøpersen|eksempel\.no|privat hilsen|\d kr\b/.test(foran + bak), 'arket sier ikke hvem den er til, hvem den er fra eller hva hilsenen sier'); }
  await smal('utskriften'); await shot('3-arket', true);
  await skrivUt(false); check((await hent(o.nr)).steg === 'sjekk', 'kom ikke arket ut, er ingenting skjedd');
  await skrivUt(true); check(await til(() => page.locator('.ut-neste').isVisible()) && /Gi arket til den som skal hekle/.test(await page.locator('.ut-neste').innerText()), 'når arket er ute, sier siden hvem som skal ha det'); await shot('4-skrevet-ut');
  const koden = await page.locator('.ut-hals .ut-qr').first().evaluate(async svg => {      // leser koden av arket, slik et kamera gjør
    await new Promise(ok => { const s = document.createElement('script'); s.src = '../js/vendor/jsqr.js'; s.onload = ok; document.head.appendChild(s); });
    const i = new Image(), c = document.createElement('canvas'), g = c.getContext('2d'); svg = svg.cloneNode(true); svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); svg.setAttribute('width', 400); svg.setAttribute('height', 400);
    window.qr = svg.outerHTML; i.src = 'data:image/svg+xml,' + encodeURIComponent(svg.outerHTML); await i.decode(); c.width = c.height = 400; g.drawImage(i, 0, 0, 400, 400); const r = window.jsQR(g.getImageData(0, 0, 400, 400).data, 400, 400); return r ? r.data : '';
  });
  const qr = await page.evaluate(() => window.qr); check(/\/hilsen\.html#[0-9a-f]{38}$/.test(koden), 'QR-koden på arket kan leses', koden); const her = u => u.replace(/^https?:\/\/[^/]+/, BASE);
  await page.locator('.ut-neste a').click(); check(await til(() => lapp(o.nr, 'hekle').isVisible()), 'da ligger den under «Lages»');

  // ---------- Lages: den som hekler, skanner merkelappen med mobilkameraet, uten å være logget inn ----------
  let heklers = await lagSide(browser); const apne = (p, u) => p.goto('about:blank').then(() => p.goto(u));
  await apne(heklers, her(koden)); check(await tilTittel(/Er hamsteren ferdig/, 6000, heklers) && /\/verksted\/lapp\.html#[0-9a-f]{38}$/.test(heklers.url()), 'merkelappen åpner arbeidet, uten innlogging og uten koden til nettsiden', heklers.url());
  await smal('merkelappen', heklers); page = [heklers, heklers = page][0]; await shot('5-lapp', true);
  await page.click('#hva'); { const alt = (await page.locator('body').innerText()).replace(/\u00ad/g, '');
    check(/Stripehamsteren/.test(alt) && /10 tegn/.test(alt) && /Slik gjør du/.test(alt) && /Kropp og hode/.test(alt) && /1\. omg/.test(alt), 'der står det samme som på arket');
    check(!/Ingrid|Eksempelveien|Trondheim|Kjersti|Kjøpersen|eksempel\.no|privat hilsen|\d kr\b/.test(alt), 'og heller ikke der hvem den er til'); }
  await smal('arket på mobilen'); await shot('6-lapp-arket', true);
  await page.click('#ferdig'); await page.locator('.ml-bilder').waitFor();
  check(await page.locator('.ml-bilde').count() === 3 && !/Stripehamsteren|Du er savnet/.test(await page.locator('#lapp').innerText()), 'det første spørsmålet røper ikke svaret'); await smal('det første spørsmålet'); await shot('7-lapp-hvilken');
  { await page.waitForTimeout(1050); await page.locator('.ml-bilde img[alt="Stripehamsteren"]').click(); await page.locator('.ml-ord').waitFor(); const b = await page.locator('.ml-ordet').first().boundingBox();
    for (const ms of [50, 300, 300]) { await page.waitForTimeout(ms); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    await page.waitForTimeout(200); check(await page.locator('.ml-ord').isVisible() && /Spørsmål 2/.test(await page.locator('#lapp').innerText()), 'raske trykk på bildet svarer ikke på det neste spørsmålet også'); await page.getByText('Tilbake til bildene').click(); }
  { const feil = await page.locator('.ml-bilde img').evaluateAll(b => b.map(i => i.alt).filter(a => a !== 'Stripehamsteren')[0]); await svar(feil, 'Du er savnet');
    check(await tilTittel(/^Stopp\. Dette stemmer ikke/) && new RegExp('Du har\\s+' + feil + '[\\s\\S]*Det skal være\\s+Stripehamsteren').test((await page.locator('.ml-stopp').innerText()).replace(/\u00ad/g, '')) && !/Det skal stå/.test(await page.locator('.ml-stopp').innerText()), 'feil hamster til merkelappen: siden sier stopp, og viser hva som er galt'); }
  await smal('stopp'); await shot('8-lapp-stopp', true);
  await page.click('#igjen'); await svar('Stripehamsteren', null); check(await til(async () => /Det skal stå/.test(await page.locator('.ml-stopp').innerText())) && !/Det skal være/.test(await page.locator('.ml-stopp').innerText()), 'feil ord på magen: siden viser hva som skal stå');
  page = [heklers, heklers = page][0]; check((await hent(o.nr)).steg === 'hekle', 'den går ikke videre når noe ikke stemmer');
  await ga('#idag'); await page.evaluate(() => V.oppdater()); check(await til(async () => (await page.locator('.forst').innerText()).includes(o.nr + ' stemte ikke')), 'og det står øverst på «I dag»'); await shot('9-stemte-ikke');
  page = [heklers, heklers = page][0]; await page.click('#igjen');
  { let gang = 0; page.utenNett = true; const tregt = async r => { gang++; if (gang > 1) return r.fallback(); await new Promise(f => setTimeout(f, 900)); await r.abort(); }; await page.route('**/api/min/endre', tregt); await svar('Stripehamsteren', 'Du er savnet');
    check(await tilTittel(/^Sjekker …$/, 800), 'mens svaret sendes, står det «Sjekker …»'); check(await tilTittel(/^Svaret kom ikke frem$/), 'er nettet borte, sier siden det, og ikke at noe er feil'); await page.locator('#send').click(); }
  check(await tilTittel(/^Alt stemmer$/), 'riktig hamster og riktige ord: alt stemmer'); await shot('10-lapp-stemmer');
  await page.waitForTimeout(1050); await page.click('#angre'); check(await tilTittel(/Er hamsteren ferdig/), 'den som trykket feil, kan angre'); await page.waitForTimeout(1050); await page.click('#ferdig'); await svar('Stripehamsteren', 'Du er savnet'); await tilTittel(/^Alt stemmer$/);
  { const sma = await page.evaluate(() => [...document.querySelectorAll('button, a, summary')].filter(e => e.offsetParent).map(e => [e.textContent.trim().slice(0, 30), Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44)); check(!sma.length, 'alt man trykker på der, er minst 44 px høyt', JSON.stringify(sma)); }
  page = [heklers, heklers = page][0]; await page.evaluate(() => V.oppdater()); await ga('#idag/pakke');
  check(await til(() => lapp(o.nr, 'pakke').isVisible()) && await page.locator('.forst').count() === 0, 'da ligger den under «Pakk»'); await ga('#idag'); check(!/stemte ikke/.test(await page.locator('.idag').innerText()), 'og beskjeden øverst er borte');
  // Pakken er sendt, men ingen har sagt fra i Verkstedet. Mottakeren skal likevel få hilsenen.
  { const m = await lagSide(browser); await apne(m, her(koden)); await m.locator('.lp-gave summary').click(); await m.fill('#lpPost', '7031'); await m.locator('.lp-gave [type=submit]').click();
    check(await til(async () => /Det er ikke postnummeret på denne pakken/.test(await m.locator('#lpFeil').innerText())), 'den som ikke vet hvem den er til, får ikke hilsenen'); await smal('gave', m);
    await m.fill('#lpPost', '7030'); await m.locator('.lp-gave [type=submit]').click(); check(await til(async () => /\/hilsen\.html#[0-9a-f]{32}$/.test(m.url())), 'men mottakeren får den med postnummeret på esken', m.url()); await m.context().close(); }

  // ---------- Pakk, med kamera ----------
  const bilder = await page.evaluate(tekst => {        // en film av QR-koden, som JPEG-bilder etter hverandre
    const q = qrcode(0, 'M'), c = document.createElement('canvas'), g = c.getContext('2d'); q.addData(tekst); q.make();
    c.width = 640; c.height = 480; const n = q.getModuleCount(), m = Math.floor(330 / n), x0 = (640 - n * m) / 2, y0 = (480 - n * m) / 2;
    g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#fff'; g.fillRect(x0 - 24, y0 - 24, n * m + 48, n * m + 48); g.fillStyle = '#111';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) g.fillRect(x0 + k * m, y0 + r * m, m, m);
    return c.toDataURL('image/jpeg', .92).split(',')[1];
  }, koden);
  fs.writeFileSync(video, Buffer.concat(Array(10).fill(Buffer.from(bilder, 'base64'))));
  const tilstand = await page.context().storageState(); await page.context().close();
  const medKamera = await chromium.launch({ args });
  page = await lagSide(medKamera, tilstand);
  await page.goto(BASE + '/verksted/#skann/pakke/' + feilOrdre.nr);
  check(await til(async () => /Arket er ikke skrevet ut ennå/.test(await page.locator('.stoppskilt').innerText())), 'en som ikke er laget, kan ikke pakkes');
  await lagFerdig(feilOrdre.nr); await ga('#skann'); await ga('#skann/pakke/' + feilOrdre.nr);
  check(await tilTittel(/^Stopp\. Feil merkelapp$/, 15000) && (await page.locator('.stoppskilt').innerText()).includes('hører til ' + o.nr), 'feil merkelapp på hamsteren man skal pakke, stoppes'); await smal('feil merkelapp'); await shot('11-feil-merkelapp');
  await ga('#skann/pakke'); check(await tilTittel(/^Hvilken ligner den på\?$/, 15000), 'kameraet leser merkelappen, og den som pakker, får de samme spørsmålene');
  check(!/Stripehamsteren|Du er savnet|Ingrid/.test(await page.locator('#innhold').innerText()), 'heller ikke her røper siden svaret'); await smal('spørsmålet når den pakkes');
  await svar('Stripehamsteren', null); check(await til(async () => /Ikke pakk denne/.test(await page.locator('.ml-stopp').innerText())), 'stemmer ikke ordene, skal den ikke pakkes'); await shot('12-ikke-pakk', true);
  await page.waitForTimeout(1050); await page.getByText('Sjekk en gang til').click(); await svar('Stripehamsteren', 'Du er savnet');
  check(await tilTittel(/^Nå adresselappen$/) && /ikke skrevet ut ennå/.test(await page.locator('.skann-pakk').innerText()) && await page.locator('#aNr').count() === 0, 'hamsteren stemmer. Så kommer adresselappen, og den må skrives ut først'); check(/Stripehamsteren[\s\S]*«Du er savnet»/.test(await page.locator('.skann-denne').innerText()) && await page.locator('.skann-denne img').isVisible(), 'og siden viser hvilken hamster det gjelder');
  await page.waitForTimeout(1050); await page.locator('.skann-pakk .knapp-hoved').click(); await page.locator('.ut-adresse').waitFor();
  const kontroll = await page.locator('.ut-adresse-nr b').innerText(); check(/^\d{4}$/.test(kontroll), 'adresselappen har et kontrolltall', kontroll);
  { const a = await page.locator('.ut-adresse').innerText(); check(/Ingrid Prøve/.test(a) && /Eksempelveien 4/.test(a) && /7030 TRONDHEIM/.test(a) && a.includes(o.nr) && !/hamster|savnet|Kjersti/i.test(a), 'adresselappen har navn, adresse og nummer, og sier ikke hva som er inni', a); }
  await skrivUt(true); await page.locator('.ut-neste a').click(); check(await til(() => page.locator('#aNr').isVisible()), 'etter utskriften fortsetter pakkingen der den slapp'); await smal('adresselappen'); await shot('13-adresselappen', true);
  await page.fill('#aNr', o.nr); await page.locator('.skann-pakk [type=submit]').click(); check(await til(async () => /Det er ordrenummeret/.test(await page.locator('#aFeil').innerText())), 'ordrenummeret er ikke nok, for det kan man huske'); await page.waitForTimeout(1050);
  await page.fill('#aNr', String((+kontroll + 1) % 10000).padStart(4, '0')); await page.locator('.skann-pakk [type=submit]').click(); check(await til(async () => /Tallet stemmer ikke/.test(await page.locator('#aFeil').innerText())) && (await hent(o.nr)).steg === 'pakke', 'tallet fra en annen adresselapp stoppes'); await shot('14-feil-adresselapp');
  await page.waitForTimeout(1050); await page.fill('#aNr', kontroll); await page.locator('.skann-pakk [type=submit]').click(); check(await beskjed(new RegExp(o.nr + ' er pakket\\. \\d+ igjen')), 'riktig tall, og den er pakket');
  await page.waitForTimeout(900); check(await tilTittel(/^Pakk$/), 'koden som fortsatt ligger foran kameraet, leses ikke om igjen');
  await ga('#skann'); check(await til(async () => /Denne er alt pakket/.test(await page.locator('.stoppskilt').innerText()), 15000), 'skannes den en gang til, sier siden at den er pakket');
  const blind = await lagSide(browser, tilstand); await blind.goto(BASE + '/verksted/#skann/pakke/' + feilOrdre.nr);      // en maskin uten kamera
  check(await til(async () => /ikke noe kamera/.test(await blind.locator('.kamera').innerText())), 'uten kamera sier siden hva man gjør i stedet');
  await blind.fill('#nr', feilOrdre.nr); await blind.locator('#nummer [type=submit]').click(); check(await tilTittel(/^Hvilken ligner den på\?$/, 6000, blind), 'nummeret på merkelappen kan skrives inn. Spørsmålene er de samme');
  await svar('Glishamsteren', 'Hvorfor?', blind); await tilTittel(/^Nå adresselappen$/, 6000, blind);
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }), l = (await V.api('lapper', { ids: [o.id] })).lapper[0]; await V.api('lapper', { ids: [o.id], skrevetUt: 'adresse', rev: { [o.id]: l.rev } }); }, feilOrdre.nr);
  check(await til(() => blind.locator('#aNr').isVisible(), 9000), 'skrives lappen ut på en annen maskin, går siden videre av seg selv'); await blind.waitForTimeout(1050); await blind.locator('[data-posten]').click(); await blind.fill('#aNr', '0155'); await blind.locator('.skann-pakk [type=submit]').click();
  check(await til(async () => /Stopp/.test(await blind.locator('#aFeil').innerText())), 'med en lapp fra Posten er det postnummeret som må stemme', await blind.locator('#aFeil').innerText().catch(() => ''));
  await blind.fill('#aNr', '7030'); await blind.locator('.skann-pakk [type=submit]').click(); check(await til(() => blind.locator('#aNavn').isVisible()) && await blind.inputValue('#aNr') === '7030' && !/Jonas/.test(await blind.locator('.skann-pakk').innerText()), 'skal flere til det samme postnummeret, må navnet leses av lappen også. Da står det ikke på skjermen'); await smal('navnet på lappen', blind); await shot('11b-navnet-paa-lappen', true, blind);
  await blind.fill('#aNavn', 'Ingrid'); await blind.locator('.skann-pakk [type=submit]').click(); check(await til(async () => /Stopp/.test(await blind.locator('#aNavnFeil').innerText())) && (await hent(feilOrdre.nr)).steg === 'pakke', 'og lappen til en annen stopper');
  await page.context().close(); page = blind;      // resten uten kamera, ellers leser det den samme koden om og om igjen

  // ---------- Lukket pakke: nå åpner merkelappen hilsenen ----------
  { const m = await lagSide(browser); await apne(m, her(koden)); await m.waitForTimeout(700); check(/\/hilsen\.html#/.test(m.url()), 'når pakken er lukket, åpner den samme koden hilsenen', m.url()); await m.getByText('Åpne hilsenen').first().click(); check(await til(async () => /Dette er en privat hilsen/.test(await m.locator('body').innerText())), 'og mottakeren får lese den'); await m.context().close();
    await apne(heklers, her(koden)); check(await tilTittel(/^Denne er pakket$/, 6000, heklers) && !/privat hilsen/.test(await heklers.locator('body').innerText()), 'men ikke mobilen til den som laget hamsteren'); await heklers.context().close();
    const jobb = await page.context().newPage(); await jobb.goto(her(koden)); check(await tilTittel(/^Denne er pakket$/, 6000, jobb) && /logget inn i Verkstedet på denne mobilen/.test(await jobb.locator('body').innerText()) && !/privat hilsen/.test(await jobb.locator('body').innerText()), 'og ikke en mobil som er logget inn i Verkstedet'); await jobb.close(); }

  // ---------- Sende ----------
  await ga('#idag/sende'); await til(() => lapp(o.nr, 'sende').isVisible());
  await lapp(o.nr, 'sende').locator('[data-sporing]').fill('7035 1234 no'); await shot('6-sende');
  await lapp(o.nr, 'sende').locator('[data-gjor]').click(); check(await beskjed(new RegExp(o.nr + ' er sendt')), 'sendt');
  await ga('#ordre/' + o.nr); await til(() => page.locator('.klippekort').isVisible());
  check(await page.locator('.klippekort .er-klippet').count() === 4, 'klippekortet har fire klipp');
  check(/70351234NO/.test(await page.locator('.neste').innerText()), 'sporingsnummeret er med');
  check(/Hamsteren er sendt/.test(await page.locator('.ordre').innerText()), 'meldingen til kjøperen er skrevet');
  check(!/privat hilsen/.test(await page.locator('.ordre').innerText()), 'innholdet i hilsenen vises ikke');
  await smal('bestillingen'); await shot('7-sendt', true);
  await page.locator('[data-gjor=angre]').click();
  check(await til(async () => /^Skal sendes$/.test(await page.locator('.neste h2').innerText())), '«Sendt» kan angres');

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
  await page.locator('[data-gjor=fortsett]').click(); check(await til(async () => /^Skal gjøres klar$/.test(await page.locator('.neste h2').innerText())), 'tatt av vent');
  await page.fill('#notatTekst', 'Mor ringte.\nVil ha <b>rød</b> nese.'); await page.locator('#notat button').click();
  check(await til(async () => (await page.locator('.notater').innerText()).includes('Vil ha <b>rød</b> nese.')), 'notatet er lagret, og vises som det ble skrevet');
  await page.locator('[data-gjor=avbestill]').click(); await shot('9-avbestill'); await boks().locator('[type=submit]').click();
  check(await til(async () => /Avbestilt/.test(await page.locator('.neste h2').innerText())), 'avbestilt');
  await page.locator('#beskjed button').click(); check(await til(async () => /^Skal gjøres klar$/.test(await page.locator('.neste h2').innerText())), 'avbestillingen kan angres');

  // ---------- Bilder til hylla: koden på merkelappen må ikke være med, for den åpner hilsenen ----------
  { const foto = (kode) => page.evaluate(async ([k, svg]) => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1500; c.height = 2000; g.fillStyle = '#b9835a'; g.fillRect(0, 0, 1500, 2000); g.fillStyle = '#e8d9b8'; g.beginPath(); g.arc(750, 900, 520, 0, 7); g.fill();
      if (k) { const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await i.decode(); g.fillStyle = '#fff'; g.translate(880, 1300); g.rotate(.18); g.fillRect(-20, -20, 340, 340); g.drawImage(i, 0, 0, 300, 300); } return c.toDataURL('image/jpeg', .8).split(',')[1]; }, [kode, qr]).then(b => ({ name: 'hamster.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b, 'base64') }));
    await ga('#laget'); await page.locator('.hylle').waitFor(); const foer = await page.locator('.hylle > li').count(); await page.locator('[data-nye]').first().setInputFiles(await foto(true));
    check(await til(async () => /Dette bildet kan ikke brukes/.test(await boks().locator('h2').innerText())) && /åpner hilsenen/.test(await boks().innerText()), 'er koden på merkelappen med på bildet, sier siden nei'); await shot('16b-koden-paa-bildet');
    await boks().locator('[data-nye]').setInputFiles(await foto(false)); await boks().locator('[data-type=stripe]').click(); check(await til(async () => /Den fikk nummer \d+/.test(await boks().locator('h2').innerText())), 'et nytt bilde uten koden går bra', await boks().innerText().catch(() => '')); await boks().locator('[data-lukk]').click(); check(await til(async () => await page.locator('.hylle > li').count() === foer + 1), 'og bare det kom på hylla');
    await page.evaluate(async () => { for (const m of (await V.api('laget')).laget.filter(m => !m.ordre)) await V.api('laget_slett', { id: m.id }); });
    check(await page.evaluate(() => V.nettfiler().then(f => f.frekk.hamsterTexts.stripe.line !== f.varm.hamsterTexts.stripe.line)), 'Verkstedet kjenner tekstene på begge nettsidene'); }

  // ---------- Flere om gangen, og en ferdig fra hylla ----------
  await page.evaluate(async () => { for (const h of ['stripe', 'glis']) await V.api('laget_lagre', { hamster: h, lagetAv: 'Test' }); });
  const nye = []; { const b = await lagSide(browser); await b.goto(BASE + '/'); if (await b.locator('#kode').count()) { await b.click('.dor summary'); await b.fill('#kode', KODE); await b.locator('.dor details [type=submit]').click(); await b.waitForLoadState('load'); }
    for (const hamster of ['stripe', 'glis']) nye.push(await b.evaluate(h => { HH.store.clearDraft(); return HH.store.createOrder({ product: h, embroidery: '', buyerName: 'Kjersti Kjøpersen', email: 'prove@eksempel.no', greetType: 'tekst', greetText: '', reveal: false, addrMode: 'har', toName: 'Bo Prøve', toAddress: 'Vei 1', toZip: '0150', toCity: 'Oslo' }).then(r => r.order.id); }, hamster)); await b.context().close(); }
  await ga('#idag'); await ga('#idag/sjekk'); await til(() => lapp(nye[1], 'sjekk').isVisible());
  const hylle = lapp(nye[0], 'sjekk'); check(await til(() => hylle.locator('[data-hylle]').isVisible()), 'ligger det en ferdig på hylla, får man tilbud om den før arket skrives ut'); await shot('16-hylla');
  await hylle.locator('[data-hylle]').click(); check(await beskjed(new RegExp(nye[0] + ' får nr\\. \\d+ fra hylla')) && /fra hylla\. Den er ferdig heklet/.test(await hylle.innerText()), 'den brukes til bestillingen');
  await page.locator('#beskjed button').click(); check(await til(() => hylle.locator('[data-hylle]').isVisible()), 'og kan legges tilbake'); await page.waitForTimeout(1050);
  await hylle.locator('[data-hylle]').click(); await beskjed(/fra hylla/);
  check(new RegExp('Skriv ut (begge|alle ' + await antall('Gjør klar') + ') arkene').test(await page.locator('.stasjon-hode').innerText()), 'alle arkene kan skrives ut på en gang');
  await ga('#utskrift/' + encodeURIComponent('ark/' + (await page.evaluate(nye => Promise.all(nye.map(nr => V.api('ordre', { id: nr }).then(o => o.id))), nye)).join(','))); await til(async () => await page.locator('.ut-ark').count() === 4);
  { const t = (await page.locator('.ut-bord').innerText()).replace(/\u00ad/g, ''); check(/Finn hamster nr\. \d+/.test(t) && /Denne siden er tom med vilje/.test(t) && /Ingenting\. Magen skal være bar/.test(t), 'arket til en fra hylla sier hvilken som skal hentes, i stedet for å gi en oppskrift'); }
  await smal('to ark'); await skrivUt(true); await page.locator('.ut-neste a').click(); check(await til(() => lapp(nye[0], 'hekle').isVisible()) && await lapp(nye[1], 'hekle').isVisible(), 'begge går videre sammen');
  // Ordene endres etter at arket er skrevet ut. Da gjelder verken arket eller merkelappen.
  { const b = await iButikken(), x = await bestill({ embroidery: 'Hipp hurra' }, b); await b.context().close(); const lenke = her(await lagFerdig(x.nr, true)), m = await lagSide(browser);
    await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('ordre_endre', { id: o.id, brodering: 'Hipp hurra!' }); }, x.nr);
    await apne(m, lenke); check(await tilTittel(/^Dette arket gjelder ikke lenger$/, 6000, m), 'endres ordene, sier merkelappen at arket er gammelt'); await m.context().close();
    await ga('#idag'); await ga('#idag/sjekk'); check(await til(async () => /Ta tilbake arket som er skrevet ut, og kast det[\s\S]*Skriv ut nytt ark/.test(await lapp(x.nr, 'sjekk').innerText())), '«Gjør klar» ber om et nytt ark'); await shot('17-gammelt-ark');
    await ga('#skann/pakke/' + x.nr); check(await til(async () => /Arket gjelder ikke lenger/.test(await page.locator('.stoppskilt').innerText())), 'og den gamle merkelappen kan ikke brukes i Verkstedet heller');
    await lagFerdig(x.nr, true); await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('avbestill', { id: o.id }); }, x.nr);
    await ga('#idag'); check(await til(async () => (await page.locator('.forst').innerText()).replace(/\s+/g, ' ').includes(x.nr + ' er avbestilt. Arket er skrevet ut. Ta det tilbake')), 'avbestilles den mens den lages, står det øverst at arket skal tilbake'); }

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
  for (const nr of nye) { await lagFerdig(nr); await pakkDen(nr); }
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('notat', { id: o.id, tekst: 'Sløyfe rundt' }); }, nye[0]);
  await ga('#idag'); await ga('#idag/sende'); await til(() => lapp(nye[0], 'sende').isVisible());
  check(/Sløyfe rundt/.test(await page.locator('.slip', { hasText: nye[0] }).innerText()), 'det nyeste notatet står på lappen');
  await page.locator('[data-velger]').click(); const felt = nr => page.locator('.slip', { hasText: nr }).locator('[data-sporing]');
  await felt(nye[0]).fill('CS 100 200 300 NO'); await felt(nye[1]).fill('CS 100 200 400 NO');
  check(/2 valgt/.test(await page.locator('.valglinje').innerText()), 'et sporingsnummer krysser av pakken'); await smal('velg flere pakker');
  await merke.legg(page); check(!(await merke.under(page)).length, 'merket fra Netlify dekker verken menyen eller knappen til de valgte', (await merke.under(page)).join(', ')); await merke.bort(page); await shot('15-flere-pakker');
  await page.locator('[data-gjorvalgte]').click(); check(await beskjed(/2 bestillinger er sendt/), 'to pakker sendes sammen');
  const nummer = await page.evaluate(async nye => Promise.all(nye.map(nr => V.api('ordre', { id: nr }).then(o => o.sporing))), nye);
  check(nummer.join() === 'CS100200300NO,CS100200400NO', 'og hver får sitt eget sporingsnummer', nummer.join());
  await page.locator('#beskjed button').click(); check(await til(() => lapp(nye[0], 'sende').isVisible()), 'begge kan angres på en gang');
  await lapp(nye[0], 'sende').locator('[data-sporing]').fill('123'); await lapp(nye[0], 'sende').locator('[data-gjor]').click();
  check(await til(async () => await boks().isVisible() && /123/.test(await boks().innerText())), 'et rart sporingsnummer spørres det om'); await shot('16-rart-nummer'); await page.keyboard.press('Escape'); await boks().waitFor({ state: 'hidden' });

  // Navnet rettes etter at pakken er lukket. Angres det med en gang, er esken i orden slik den er.
  await ga('#ordre/' + nye[0]); await til(() => page.locator('.klippekort').isVisible()); await page.locator('[data-gjor=adresse]').click(); await boks().locator('[name=mottaker]').fill('Bo Feilskrevet'); await boks().locator('[type=submit]').click();
  check(await beskjed(/Ta esken ut av bunken\. Skriv ut en ny adresselapp, og pakk den på nytt/) && /Ta esken ut av bunken, og åpne den/.test(await page.locator('.neste').innerText()), 'nytt navn etter pakking: siden sier hva som må gjøres'); await page.waitForTimeout(1050); await page.locator('#beskjed button').click(); check(await beskjed(/Pakken er i orden slik den er/) && (await hent(nye[0])).steg === 'sende', 'og «Angre» gjør pakken klar til å sendes igjen');
  // Byttes hamsteren etter at esken er lukket, står alt som må gjøres, øverst til det er gjort.
  await page.locator('[data-gjor=hamster]').click(); await boks().locator('select').selectOption({ index: 7 }); await boks().locator('[type=submit]').click(); await beskjed(/Hamsteren er byttet\. Øverst står det hva du må gjøre nå/);
  { const g = (await page.locator('.gjor-forst').innerText().catch(() => '')).replace(/\s+/g, ' '); check(await page.locator('.gjor-forst li').count() === 3 && /Gjør dette først: Den har vært pakket\. Ta esken ut av bunken, og åpne den\. Den som var heklet, er nr\. (\d+) på hylla nå\..* Fest en lapp med tallet \1 på hamsteren\. Ta tilbake arket som er skrevet ut, og kast det\./.test(g), 'byttes hamsteren etter pakking, står alt som må gjøres, i en liste øverst', g); }
  check(await page.evaluate(() => document.querySelector('.gjor-forst').getBoundingClientRect().top < innerHeight - 80), 'og man ser den uten å rulle'); await smal('gjør dette først'); await shot('17b-gjor-forst'); await page.waitForTimeout(1050);
  await page.locator('#beskjed button').click(); check(await beskjed(/Angret\. Skann merkelappen på nytt, så kan den pakkes/) && await page.locator('.gjor-forst').count() === 0, '«Angre» gir den samme hamsteren tilbake'); await lagFerdig(nye[0]); await page.evaluate(() => V.oppdater());
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('ordre_endre', { id: o.id, adresse: 'Ny gate 7', postnr: '0155', sted: 'Oslo' }); }, nye[1]);
  await ga('#idag'); await ga('#idag/pakke'); check(await til(async () => /Ta esken ut av bunken, og kast den gamle adresselappen/.test(await lapp(nye[1], 'pakke').innerText())), '«Pakk» sier at adresselappen er gammel'); await shot('18-gammel-adresselapp');
  await ga('#skann/pakke/' + nye[1]); await tilTittel(/^Pakk /); await page.fill('#nr', nye[1]); await page.locator('#nummer [type=submit]').click(); await svar('Glishamsteren', '');
  check(await til(async () => /Kast den gamle lappen/.test(await page.locator('.skann-pakk').innerText())) && await page.locator('#aNr').count() === 0, 'og den kan ikke pakkes med den gamle'); await shot('18b-gammel-adresselapp');
  await ga('#ordre/' + nye[1]); await til(() => page.locator('.klippekort').isVisible());
  const kjop = () => page.locator('#prisen').innerText(), rettKjoper = async (felt, v) => { await page.locator('[data-gjor=kjoper]').click(); await boks().locator('[name=' + felt + ']').fill(v); await boks().locator('[type=submit]').click(); };
  check(/Kjersti Kjøpersen/.test(await kjop()) && /Bare vi ser hvem det er\. Ikke gi navnet videre/.test(await kjop()), 'bestillingen sier hvem som har bestilt, og at det blir hos oss'); await page.locator('#prisen').scrollIntoViewIfNeeded(); await shot('18b-kjoper');
  await rettKjoper('epost', 'rettet@eksempel.no'); check(await til(async () => /rettet@eksempel\.no/.test(await kjop()) && /Kjersti Kjøpersen/.test(await kjop())), 'en feil e-postadresse kan rettes');
  await rettKjoper('kjoper', ' '); check(await til(async () => /Skriv navnet til kjøperen/.test(await boks().innerText())), 'navnet til kjøperen kan ikke tas bort'); await shot('18c-rett-kjoper'); await page.keyboard.press('Escape'); await boks().waitFor({ state: 'hidden' });
  await rettKjoper('kjoper', 'Kjersti Rettetsen'); check(await til(async () => /Kjersti Rettetsen/.test(await kjop())), 'men det kan rettes');
  await page.locator('#beskjed button').click(); check(await til(async () => /Kjersti Kjøpersen/.test(await kjop()) && /rettet@eksempel\.no/.test(await kjop())), 'og angres'); await smal('kjøperen');
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('avbestill', { id: o.id }); }, nye[1]);
  await ga('#idag'); check(await til(async () => new RegExp(nye[1] + ' er avbestilt\\. Hamsteren er nr\\. (\\d+) på hylla nå\\..*Fest en lapp med tallet \\1 på hamsteren').test((await page.locator('.idag').innerText()).replace(/\s+/g, ' '))), '«I dag» sier hvor hamsteren til en avbestilt ligger'); await shot('19-avbestilt-i-dag');
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('avbestill', { id: o.id, angre: true }); }, nye[1]); check((await hent(nye[1])).steg === 'sjekk', 'tas den opp igjen, må arket skrives ut på nytt');
  await ga('#utskrift/' + encodeURIComponent('ark/' + (await hent(nye[1])).id)); await page.locator('.ut-bord .ut-ark').first().waitFor(); check(!/er skrevet ut før/.test(await page.locator('.ut-merk').innerText()), 'er arket ikke skrevet ut, sies det ingenting om det');
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }), l = (await V.api('lapper', { ids: [o.id] })).lapper[0]; await V.api('lapper', { ids: [o.id], skrevetUt: 'ark', koder: { [o.id]: l.kode } }); }, nye[1]);
  await skrivUt(true); check(await beskjed(/Noen andre skrev også ut arket til .*kast det ene/), 'skriver to ut det samme arket, får den siste vite det');
  await page.evaluate(() => V.oppdater()); check(await til(async () => /er skrevet ut før.*kan det bli laget to/.test(await page.locator('.ut-merk').innerText())), 'og neste gang står det på siden før man skriver ut'); await lagFerdig(nye[1]);

  // ---------- Utskriften ----------
  await ga('#utskrift/' + (await hent(nye[1])).id); check(await til(() => page.locator('.ut-adresse').isVisible()) && await page.locator('.ut-kryss [name=ark]').isChecked() === false, 'utskriften foreslår det man trenger nå: adresselappen når den skal pakkes');
  for (const navn of ['ark', 'hals', 'broder']) await page.locator('.ut-kryss [name=' + navn + ']').check(); check(await page.locator('.ut-ark').count() === 3, 'og resten kan krysses av'); await smal('utskrift'); await shot('20-utskrift', true);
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

  // ---------- En lenke til en bestilling, uten å være logget inn ----------
  const ute = await lagSide(browser); await ute.goto(BASE + '/verksted/#ordre/' + o.nr);
  await ute.locator('#dEpost').waitFor(); await ute.fill('#dEpost', EPOST); await ute.fill('#dPass', PASSORD); await ute.locator('#dorInnhold [type=submit]').click();
  check(await til(async () => (await ute.locator('.ordre h1').innerText()) === o.nr), 'etter innlogging kommer bestillingen opp'); await ute.context().close();

  // ---------- Den som hekler, med egen bruker ----------
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('steg', { ids: [o.id], steg: 'hekle', angre: true }); }, nye[1]);
  const lenke = await page.evaluate(() => V.api('inviter', { navn: 'Hanne Hekler', rolle: 'hekler' }).then(r => r.lenke)), hun = 'hanne-' + label + '-' + Date.now() + '@eksempel.no';
  const eier = page; page = await lagSide(browser); await page.goto(lenke); await page.locator('#dEpost').waitFor();
  check(await page.inputValue('#dNavn') === 'Hanne Hekler', 'invitasjonen kjenner navnet'); await page.fill('#dEpost', hun); await page.fill('#dPass', 'strikkepinne og kaffe'); await page.locator('#dorInnhold [type=submit]').click();
  check(await til(() => page.locator('.idag').isVisible()), 'hekleren er inne');
  const h = await page.locator('body').innerText();
  check(await page.locator('.maal').count() === 0 && /Dette skal lages/.test(h) && !/undefined|null|NaN/.test(h), 'hekleren ser bare det som skal lages');
  check(!/Prøve,|Ingrid|Jonas|Kjersti|Kjøpersen|eksempel\.no|\d kr\b/.test(h), 'og ingen navn, adresser eller priser'); await smal('hekleren'); await shot('13-hekler', true);
  await page.waitForTimeout(1050); await lapp(nye[1], 'hekle').getByText('Se arket').click(); { const synlig = await til(() => page.locator('.klippekort').isVisible()), t = await page.locator('.ordre').innerText().catch(() => ''); check(synlig && /Slik gjør du/.test(t) && !/undefined|null|NaN|Kjersti|Kjøpersen/.test(t), 'bestillingen viser arket, uten hull og uten hvem som har bestilt', synlig + ' ' + (/.{0,40}(undefined|null|NaN|Kjersti|Kjøpersen).{0,40}/.exec(t) || [t.slice(0, 300)])[0]); } await smal('hekleren, bestillingen'); await shot('14-hekler-ordre', true);
  { const alle = await page.evaluate(async () => { const ut = []; for (const o of (await V.api('idag')).ordrer.filter(o => o.steg === 'hekle' && !o.vent)) { const f = await V.api('ordre', { id: o.id }); ut.push([f.nr, !!(f.laget || f.erHeklet)]); } return ut; }), feil = [];
    for (const [nr, klar] of [alle.find(a => a[1]), alle.find(a => !a[1])].filter(Boolean)) { await ga('#ordre/' + nr); if (!await til(async () => (await page.locator('.neste h2').innerText()) === (klar ? 'Denne skal du gjøre klar' : 'Denne skal du lage') && (await page.locator('.ordre').innerText()).includes(nr))) feil.push(nr); }
    check(alle.length && !feil.length, 'overskriften sier om den skal hekles, eller bare gjøres klar', JSON.stringify([alle, feil])); }
  await ga('#skann'); await til(() => page.locator('#nr').isVisible()); await page.fill('#nr', nye[1]); await page.locator('#nummer [type=submit]').click(); await svar('Glishamsteren', ''); check(await tilTittel(/^Alt stemmer$/) && /Lever hamsteren og arket til den som pakker/.test(await page.locator('.skann').innerText()), 'hekleren skanner, og den er ferdig'); await shot('14b-hekler-ferdig');
  // Stemte den ikke da den skulle pakkes, får den som heklet, den tilbake. Da må den sjekkes på nytt, og siden kan ikke si at den er ferdig.
  await page.evaluate(async nr => { const o = await V.api('ordre', { id: nr }); await V.api('lapp_svar', { id: o.id, svar: { hamster: 'en annen', ord: '' } }); }, nye[1]);
  await ga('#idag'); await ga('#skann'); await til(() => page.locator('#nr').isVisible()); await page.fill('#nr', nye[1]); await page.locator('#nummer [type=submit]').click(); check(await tilTittel(/^Hvilken ligner den på/), 'stemte den ikke sist, får hekleren spørsmålene på nytt'); await svar('Glishamsteren', ''); check(await tilTittel(/^Alt stemmer$/), 'og riktig svar gjør den ferdig igjen');
  await page.waitForTimeout(1050); await page.getByText('Angre, den er ikke ferdig').click(); check(await beskjed(/Angret/), 'og kan angre'); await ga('#ordre/' + nye[1]); await til(() => page.locator('.klippekort').isVisible());
  await page.fill('#notatTekst', 'Garnet er litt tykkere'); await page.locator('#notat button').click(); check(await til(async () => /litt tykkere/.test(await page.locator('.notater').innerText())), 'hekleren kan skrive et notat');
  await ga('#skann/pakke'); check(await tilTittel(/^Skann merkelappen$/), 'hekleren kan skanne, men ikke pakke');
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
  const bare = process.env.HH_BARE;
  if (bare !== 'desktop') await run('mobil', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  if (bare !== 'mobil') await run('desktop', { viewport: { width: 1280, height: 860 } });
  fs.rmSync(mappe, { recursive: true, force: true });
  console.log(failed ? '\n' + failed + ' feil' : '\nAlt i orden');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
