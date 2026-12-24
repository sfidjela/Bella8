/* Røyktest av den frekke nettsiden i mobil- og desktopstørrelse, mot hele systemet på egen maskin.
   Kjør:  node tools/lokal.mjs --port 4173
          node tests/smoke-frekk.js http://localhost:4173 [skjermbildemappe]
   Testen skriver koden i porten selv og lager egne bestillinger. Priser, åpningstid, tekster og bilder den endrer, settes tilbake til slutt.
   Ingenting utenfor maskinen blir kalt: adresseregisteret er etterlignet, og alt annet utenfra blir en feil.
   Krever Playwright. Kjør ikke to samtidig mot samme base. HH_BARE=mobil|desktop kjører bare den ene. */
'use strict';
const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path');
const merke = require('./merke');
const postgres = require('../tools/node_modules/postgres');

const arg = process.argv.slice(2);
const BASE = (arg.find(a => /^http/.test(a)) || process.env.HH_URL || 'http://localhost:4173').replace(/\/$/, '') + '/';
const SIDE = BASE + 'frekk/', KODE = process.env.HH_KODE || 'hamster';
const shots = arg.find(a => !/^http/.test(a)) || null;
if (shots) fs.mkdirSync(shots, { recursive: true });
const db = postgres((process.env.HH_PG || 'postgres://postgres@127.0.0.1:5439/') + 'hh_' + new URL(BASE).port, { max: 1, onnotice() {} });
const EPOST = 'prove-frekk@example.com';
const BILDE = fs.readFileSync(path.join(__dirname, '../assets/lang.webp'));      // står inn for bilder lastet opp i verkstedet

let failed = 0;
const check = (ok, name, extra) => {
  if (!ok) failed++;
  console.log((ok ? '  ok   ' : '  FEIL ') + name + (extra ? '  → ' + extra : ''));
};
/* Prøver på nytt til det stemmer, i stedet for å vente en fast tid. */
const til = async (fn, ms = 6000) => {
  const slutt = Date.now() + ms; let v;
  do { v = await fn().catch(() => null); if (v) return v; await new Promise(r => setTimeout(r, 60)); } while (Date.now() < slutt);
  return v;
};

// ---------- Det verkstedet kan endre, rett i testbasen ----------
const innstilling = (key, value) => db`update hh.settings set value = ${db.json(value)} where key = ${key}`;
const PRISER = { hamster: 449, brodering: 0, frakt: 0 }, APEN = { apen: true, melding: '', maks: null };
let forrige = null;
async function klargjor() {
  const rader = await db`select key, value from hh.settings where key in ('priser', 'butikk')`;
  forrige = {
    innstillinger: rader, laget: (await db`select id from hh.made where published`).map(r => r.id),
    tekster: await db`select brand, key, value from hh.texts where brand = 'frekk'`
  };
  await innstilling('priser', PRISER); await innstilling('butikk', APEN);
  await db`update hh.made set published = false where published`;
  await db`delete from hh.texts where brand = 'frekk'`;
}
async function rydd() {
  for (const r of forrige.innstillinger) await innstilling(r.key, r.value);
  await db`delete from hh.made where image_path like 'laget/prove-%'`;
  if (forrige.laget.length) await db`update hh.made set published = true where id = any(${forrige.laget})`;
  await db`delete from hh.texts where brand = 'frekk'`;
  for (const t of forrige.tekster) await db`insert into hh.texts ${db(t)}`;
  await db`delete from hh.orders where buyer_email = ${EPOST}`;
  await db`delete from hh.hamsters where id = 'provehamsteren' or id like 'provefyll%'`;
}
const laget = async n => {
  await db`delete from hh.made where image_path like 'laget/prove-%'`;
  for (let i = 1; i <= n; i++) await db`insert into hh.made (hamster_id, name, image_path, published) values (${i % 3 ? 'polse' : null}, ${i % 2 ? 'Kåre <b>den ' + i + '.</b>' : ''}, ${'laget/prove-' + i + '.webp'}, true)`;
};
const ordre = async nr => (await db`select * from hh.orders where no = ${nr}`)[0];

async function run(label, contextOpts) {
  console.log('\n== ' + label + ' ==');
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const errors = [], utenfra = new Set(), ip = '10.7.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250);
  const kontekst = async mer => {
    const c = await browser.newContext({ locale: 'nb-NO', timezoneId: 'Europe/Oslo', permissions: ['clipboard-read', 'clipboard-write', 'microphone'], ...contextOpts, ...mer });
    // Adresseregisteret simuleres, så testen ikke er avhengig av nettet.
    await c.route('https://ws.geonorge.no/**', route => {
      const u = new URL(route.request().url());
      const zip = u.searchParams.get('postnummer');
      const adresser = zip
        ? ({ '5003': [{ adressetekst: 'Torget 1', postnummer: '5003', poststed: 'BERGEN' }], '0155': [{ adressetekst: 'Storgata 1', postnummer: '0155', poststed: 'OSLO' }] }[zip] || [])
        : [{ adressetekst: 'Storgata 1', postnummer: '0155', poststed: 'OSLO' }, { adressetekst: 'Storgata 10', postnummer: '9008', poststed: 'TROMSØ' }];
      route.fulfill({ contentType: 'application/json', body: JSON.stringify({ adresser }) });
    });
    await c.route(u => /^https?:$/.test(u.protocol) && u.hostname !== new URL(BASE).hostname && u.hostname !== 'ws.geonorge.no', r => { utenfra.add(r.request().url()); r.abort(); });      // ingen andre skal få vite hvem som er innom
    await c.route('**/api/**', r => r.continue({ headers: { ...r.request().headers(), 'x-test-ip': ip } }));      // egen adresse, så bremsen mot masseutsendelser ikke slår inn
    await c.route('**/bilder/laget/prove-*', r => r.fulfill({ contentType: 'image/webp', body: BILDE }));
    await c.route('**/bilder/hamstere/prove*', r => r.fulfill({ contentType: 'image/webp', body: BILDE }));
    c.on('page', p => {
      p.on('pageerror', e => errors.push(e.message));
      p.on('console', m => { if (m.type() === 'error' && !/status of (400|401|404|409|503)|ERR_FAILED|ERR_INTERNET/.test(m.text())) errors.push(m.text()); });   // svar vi ber om selv, er ikke feil i siden
      p.on('response', r => { if (r.status() === 404 && !/\/api\//.test(r.url())) errors.push('mangler: ' + r.url()); });
    });
    // Porten: hele siden ligger bak en kode til den åpner.
    const p = await c.newPage();
    await p.goto(SIDE); await p.click('.dor summary'); await p.fill('#kode', KODE); await p.keyboard.press('Enter');
    await p.waitForSelector('#heroForm');
    return [c, p];
  };
  const [ctx, page] = await kontekst();
  const shot = async (name, p, fullPage) => { if (shots) await (p || page).screenshot({ path: path.join(shots, label + '-' + name + '.png'), fullPage: !!fullPage }); };
  const bredde = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const tekst = async (sel, p) => (await (p || page).locator(sel).innerText()).replace(/\u00ad/g, '');
  const fokus = p => p.evaluate(() => document.activeElement.id);

  await page.goto(SIDE + 'index.html');
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForLoadState('load');

  // Bilder: bla gjennom hele siden slik at også lazy-bilder lastes.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 40)); }
    window.scrollTo(0, 0);
    await Promise.all([...document.images].map(i => i.decode().catch(() => {})));
  });
  const imgs = await page.evaluate(() => [...document.querySelectorAll('#site img')].map(i => ({ src: i.currentSrc.split('/').pop(), ok: i.complete && i.naturalWidth > 0 })));
  check(imgs.length >= 6 && imgs.every(i => i.ok), 'alle bilder på forsiden lastes (' + imgs.length + ')', imgs.filter(i => !i.ok).map(i => i.src).join(', '));
  const iButikken = (await db`select count(*)::int as n from hh.hamsters where active`)[0].n;
  check(iButikken >= 12 && await page.locator('#products .product').count() === iButikken, 'alle ' + iButikken + ' hamstere i produktlisten');
  check(/12 cm/.test(await page.locator('#facts').textContent()) && /ville blitt sendt senest [a-zø]+dag \d+\.\s[a-z]+\. Så bruker posten noen dager\./.test(await page.locator('#facts').textContent()), 'størrelsen og datoen den ville blitt sendt, står på forsiden', await page.locator('#facts').textContent());
  check(/ingen penger trekkes/.test(await tekst('.hero-prove')) && await page.locator('.hero-prove').isVisible(), 'toppen av forsiden sier at alt er prøver');
  check(/ikke en leke/.test(await page.locator('#facts').textContent()), 'forsiden sier at hamsteren er pynt, ikke leke');
  check(/Tjukkhamsteren/.test(await tekst('#products')), 'Tjukkhamsteren har nytt navn');
  check(await bredde(page) <= 0, 'ingen sidelengs rulling på forsiden', await bredde(page) + 'px');
  const skrifter = await page.evaluate(async () => { await document.fonts.ready; return [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/["']/g, '')))]; });
  check(['Bagel Fat One', 'Familjen Grotesk', 'Gochi Hand'].every(f => skrifter.includes(f)), 'de tre skriftene kommer fra oss selv', skrifter.join(', '));
  await shot('forside', page, true);

  // Prisen: én sum, alt er med
  check(/449\s*kr/.test(await tekst('#prisSum')) && /ordene på magen er med.*hilsenen er med.*frakten er med/i.test(await tekst('#prisOrd')), 'forsiden sier 449 kr, og at alt er med');
  check(!/249|79 kr|59 kr/.test(await tekst('#site')), 'de gamle prisene er borte');
  check(!/denne nettleseren|demo/i.test(await tekst('body')), 'ikke noe demosnakk igjen');
  check(await page.locator('#laget').isHidden(), 'uten bilder av ekte hamstere finnes ikke den delen');

  // Tekstene eierne kan endre i verkstedet
  const nokler = await page.evaluate(() => [...document.querySelectorAll('[data-tekst]')].map(e => ({ n: e.dataset.tekst, barn: [...e.children].filter(b => b.tagName !== 'BR').length })));
  check(nokler.length >= 15 && nokler.length <= 40 && new Set(nokler.map(t => t.n)).size === nokler.length && nokler.every(t => /^[a-z0-9.-]{1,60}$/.test(t.n) && !t.barn), nokler.length + ' tekster kan endres i verkstedet, med gyldige nøkler',
    nokler.filter(t => t.barn).map(t => t.n).join(', '));

  // Toppen: skriv rett på hamsteren
  await page.locator('#heroText').fill('Dette er altfor lang tekst til en hamster');
  const ht = await page.locator('#heroText').inputValue();
  check(ht.length === 20 && (await page.locator('#heroCut .cut-lapp').textContent()) === ht, 'teksten i toppen havner på hamsteren og stopper på 20 tegn');
  check((await page.locator('#sceneHam .cut-lapp').textContent()) === ht, 'samme tekst følger med inn i eskeåpningen');
  check(/Magen er full/.test(await tekst('#heroSi')) && await page.locator('#heroCount.is-full').count() === 1, 'er det ikke plass til mer, får kunden vite det');
  await page.locator('#heroText').fill('Hei 🐹du');
  check((await page.locator('#heroText').inputValue()) === 'Hei du' && /Nålen kan bokstaver, tall og tegn/.test(await tekst('#heroSi')), 'emoji tas bort i toppen, med forklaring');
  await page.locator('#heroText').fill(ht);
  check(await page.locator('#heroSi').textContent() === '', 'og beskjeden er borte når det er plass igjen');
  // Koden på merkelappen i eska, og det kunden deler, går til denne siden og ikke den varme
  const kode = await page.evaluate(url => {
    const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
    const c = document.getElementById('sceneQr'), n = qr.getModuleCount(), s = c.width / (n + 6), x = c.getContext('2d');
    let likt = Number.isInteger(s);
    for (let r = 0; r < n && likt; r++) for (let k = 0; k < n; k++) if ((x.getImageData((k + 3.5) * s, (r + 3.5) * s, 1, 1).data[0] < 128) !== qr.isDark(r, k)) likt = false;
    return { likt, deles: HH.config.shopUrl };
  }, SIDE);
  check(kode.likt && kode.deles === SIDE, 'koden i eskebildet og lenken man deler, går til den frekke siden', JSON.stringify(kode));
  await page.locator('[data-hero="bust"]').click();
  await page.waitForFunction(() => /kutt-bust/.test(document.querySelector('#heroCut img').src), null, { timeout: 1500 });
  await page.waitForTimeout(600);
  await page.locator('#heroGo').click();
  check((await page.locator('#emb').inputValue()) === ht && /Buste/.test(await page.locator('#preview').innerText()), 'knappen i toppen går rett til steg 2 med tekst og hamster på plass');
  await page.locator('#flowClose').click();

  // Magen med teksten skal alltid være synlig i toppen, for alle hamsterne
  const dekket = await page.evaluate(async () => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    const feil = [];
    for (const b of document.querySelectorAll('[data-hero]')) {
      b.click(); await new Promise(r => setTimeout(r, 750));
      window.scrollTo({ top: 0, behavior: 'instant' });
      const l = document.querySelector('#heroCut .cut-lapp'), r = l.getBoundingClientRect();
      l.style.pointerEvents = 'auto';
      const pkt = [[.5, .5], [.2, .5], [.8, .5], [.5, .15], [.5, .85]];
      if (r.bottom > innerHeight || !pkt.every(([x, y]) => document.elementFromPoint(r.left + r.width * x, r.top + r.height * y) === l)) feil.push(b.dataset.hero);
    }
    return feil;
  });
  check(dekket.length === 0, 'teksten på magen er aldri dekket i toppen', dekket.join(', '));

  // Rekka og de mistenkte
  await page.locator('[data-suspect="trott"]').click();
  check(/Sovnet under avhøret/.test(await page.locator('#dossier').innerText()) && await page.locator('#dossier [data-pick="trott"]').isVisible(), 'å peke ut en hamster åpner mappen dens');
  check(await page.locator('.note-card').first().locator('em').isVisible() && /Fire igjen/.test(await tekst('#verdict')) && await page.locator('.note-card u:visible').count() === 4, 'den første mistenkte er alt avhørt, så man ser hva de andre gjør');
  for (let i = 1; i < 5; i++) await page.locator('.note-card').nth(i).click();
  check(/Alle nekter/.test(await page.locator('#verdict').innerText()), 'alle mistenkte nekter når de blir spurt');

  // Eskeåpningen: spill gjennom med rulling
  const sc = await page.evaluate(() => { const r = document.querySelector('.scene').getBoundingClientRect(); return { top: r.top + scrollY, span: r.height - innerHeight }; });
  const seen = [];
  for (const f of [0.1, 0.5, 0.95]) {
    await page.evaluate(y => window.scrollTo({ top: y, behavior: 'instant' }), sc.top + sc.span * f);
    await page.waitForTimeout(120);
    seen.push(await page.evaluate(() => [...document.querySelectorAll('.scene-caps li')].map((l, i) => getComputedStyle(l).visibility === 'visible' && +getComputedStyle(l).opacity > 0.9 ? i + 1 : 0).filter(Boolean).join('')));
  }
  check(seen.join(',') === '1,2,3', 'eskeåpningen viser én tekst om gangen, i rekkefølge', seen.join(','));
  // «Avhør en nå»: et eksempel på hilsenen, rett fra forsiden. Tilbake lukker avhøret, ikke siden.
  await page.locator('#avhorEn').click();
  await page.locator('#grOpen').click();
  check(await page.locator('#grViewBody .gr-text span').first().evaluate(e => +getComputedStyle(e).opacity) === 1, 'det første ordet står der med en gang, så kortet er aldri tomt');
  check(/tenkte på deg/.test(await page.locator('#grViewBody .gr-text').textContent()) && await page.locator('#grViewBody .gr-report').count() === 0 && (await page.locator('#grViewBody [data-stitch]').textContent()) === ht, 'avhøret kan prøves fra forsiden, med ordene kunden har skrevet');
  check(/Vi sletter hilsenen ett år etter at hamsteren ble sendt\./.test(await page.locator('#grOpened').innerText()), 'mottakeren får vite hvor lenge hilsenen ligger der');
  await shot('avhor-forside');
  await page.goBack();
  check(await til(async () => page.locator('#grView').isHidden()) && page.url().startsWith(SIDE) && await page.evaluate(() => !document.getElementById('site').inert && scrollY > 0), 'Tilbake lukker avhøret, og kunden står der hen sto på forsiden');
  await page.evaluate(() => { window.scrollTo({ top: 0, behavior: 'instant' }); localStorage.clear(); });
  await page.reload(); await page.waitForLoadState('load');

  // Hver «Send en hamster»-knapp åpner bestillingen
  const starts = await page.locator('[data-start]').count();
  let startOk = true;
  for (let i = 0; i < starts; i++) {
    const b = page.locator('[data-start]').nth(i);
    if (!(await b.isVisible())) continue;
    await b.click();
    startOk = startOk && await page.locator('#flow').isVisible();
    await page.locator('#flowClose').click();
  }
  check(startOk, 'alle ' + starts + ' handlingsknapper åpner bestillingen');

  // Steg 1: ett trykk velger hamster og går videre
  await page.locator('[data-start]').first().click();
  check(await page.locator('.fstep[data-step="1"]').isVisible(), 'steg 1 vises');
  const pickImgs = await page.evaluate(() => [...document.querySelectorAll('#pick img')].every(i => i.complete && i.naturalWidth > 0));
  check(pickImgs, 'alle hamsterbildene i steg 1 lastes');
  await shot('steg1');
  await page.locator('#pick [data-pick="skjev"]').click();
  await page.locator('.fstep[data-step="2"]').waitFor({ timeout: 1500 }).catch(() => {});   // View Transitions bytter etter neste bilde
  check(await page.locator('.fstep[data-step="2"]').isVisible(), 'ett trykk på hamster → steg 2');
  // 3D-visningen tar over forhåndsvisningen når den er lastet. Lås til bilde mens broderingen testes.
  const has3d = await page.locator('#preview [data-pv="foto"]').count() > 0;
  if (has3d) await page.locator('#preview [data-pv="foto"]').click();

  // Steg 2: brodering maks 20 tegn, vises i forhåndsvisningen
  check(await page.locator('#embPrice').isHidden(), 'ordene på magen har ingen egen pris');
  await page.locator('#emb').fill('');
  await page.locator('#emb').pressSequentially('Dette er altfor lang tekst til en hamster');
  const emb = await page.locator('#emb').inputValue();
  check([...emb].length === 20, 'brodering kuttes på 20 tegn', JSON.stringify(emb));
  check((await page.locator('#preview [data-stitch]').textContent()) === emb, 'broderingen vises på hamsteren');
  check((await page.locator('#embCount').textContent()) === '20/20', 'tegntelleren viser 20/20');
  check(/Magen er full/.test(await tekst('#embHelp')) && /Trusler og hets broderer vi ikke/.test(await tekst('#embHelp')), 'fullt felt sies med ord, og grensen for hva vi broderer står der');
  await page.locator('#emb').fill('🐹🐹🐹');
  check((await page.locator('#emb').inputValue()) === '' && (await page.locator('#embCount').textContent()) === '0/20' && /Emoji legger du i hilsenen/.test(await tekst('#embErr')), 'emoji på magen tas bort, og kunden får vite hvorfor');
  await page.locator('#embChips .chip').first().click();
  check((await page.locator('#emb').inputValue()) === 'Din lille idiot', 'forslag fyller inn brodering');
  const stitchBox = await page.locator('#preview [data-stitch]').boundingBox();
  const figBox = await page.locator('#preview .hamster').boundingBox();
  check(stitchBox && stitchBox.x >= figBox.x && stitchBox.x + stitchBox.width <= figBox.x + figBox.width, 'broderingen holder seg innenfor bildet');
  await shot('steg2');

  // 3D-visning
  if (has3d) {
    await page.locator('#preview [data-pv="3d"]').click();
    const loaded = await page.waitForFunction(() => { const v = document.querySelector('#preview model-viewer'); return v && v.loaded; }, null, { timeout: 60000 }).then(() => true, () => false);
    check(loaded, '3D-modellen lastes');
    if (loaded) {
      await page.locator('#preview [data-pv="3d"]').click();
      check(await page.locator('#preview .pv3d').isVisible() && !(await page.locator('#preview .hamster').isVisible()), '«Snurr i 3D» bytter til 3D-visning');
      check((await page.locator('#preview .stitch3d').textContent()) === 'Din lille idiot', 'broderingen følger med over på 3D-modellen');
      await shot('steg2-3d');
    }
    await page.locator('#preview [data-pv="foto"]').click();
  } else { console.log('  (3D ikke testet: WebGL er ikke tilgjengelig i denne nettleseren)'); }

  // Hilsentyper
  await page.locator('#gtLyd').check({ force: true });
  check(await page.locator('#panelLyd').isVisible() && !(await page.locator('#panelTekst').isVisible()), 'lydhilsen viser opplasting');
  check(/Vi sletter det etter ett år\. Hamsteren blir de ikke kvitt\./.test(await page.locator('.field-lead').first().innerText()), 'den som lager hilsenen, får vite hvor lenge den ligger der');
  await page.locator('#flowNext').click();
  check(await page.locator('#mediaErr').isVisible(), 'lyd uten fil stoppes med feilmelding');
  await page.locator('#audioFile').setInputFiles({ name: 'notat.txt', mimeType: 'text/plain', buffer: Buffer.from('hei') });
  check(/ikke en lydfil/.test(await page.locator('#mediaErr').textContent()), 'feil filtype avvises');
  await page.locator('#audioFile').setInputFiles({ name: 'hilsen.wav', mimeType: 'audio/wav', buffer: wav() });
  check(await page.locator('#audioPreview audio').isVisible(), 'lydfil kan lastes opp og spilles av');
  await page.locator('#gtVideo').check({ force: true });
  check(await page.locator('#panelVideo').isVisible(), 'videohilsen viser opplasting');
  await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File(['x'], 'IMG_0001.MOV')); const f = document.getElementById('videoFile'); f.files = d.files; f.dispatchEvent(new Event('change', { bubbles: true })); });
  check(await page.locator('#mediaErr').isHidden() && await page.locator('#videoPreview video').count() === 1, 'en film uten oppgitt filtype kjennes igjen på navnet');
  await page.locator('#gtTekst').check({ force: true });
  await page.locator('#greetText').fill('Jeg så denne og tenkte på deg. Beklager.');
  check(/merkelapp rundt halsen/.test(await tekst('.field-lead')), 'steg 2 forklarer koden der hilsenen skrives');

  // Avhøret slik mottakeren får det, med kundens egen tekst eller lyd, før noe er sendt
  const proev = async hva => { await page.locator('#seForst').click(); await page.locator('#grOpen').click(); return hva(); };
  check(await proev(async () => (await page.locator('#grViewBody .gr-text').textContent()) === 'Jeg så denne og tenkte på deg. Beklager.' && (await page.locator('#grViewBody [data-stitch]').textContent()) === 'Din lille idiot' && await page.locator('#grViewBody .gr-report').count() === 0), '«Se det slik mottakeren får det» viser kundens egne ord');
  await page.goBack();
  check(await til(async () => page.locator('#grView').isHidden()) && await page.locator('.fstep[data-step="2"]').isVisible() && await fokus(page) === 'seForst', 'Tilbake lukker avhøret og blir i steg 2');
  await page.locator('#gtLyd').check({ force: true });
  check(await proev(() => til(async () => page.evaluate(() => { const m = document.getElementById('grMedia'); return m && m.readyState > 0 && m.src.startsWith('blob:'); }))), 'og lyden kan høres der også');
  await page.locator('#grViewClose').click();
  check(await til(async () => page.evaluate(() => (history.state.hhSteps || []).slice(-1)[0] === 2)) && await page.locator('.fstep[data-step="2"]').isVisible(), 'krysset gjør det samme');
  await page.locator('#gtTekst').check({ force: true });
  const veksler = await page.evaluate(() => { document.getElementById('flowBody').scrollTop = 0; const b = document.querySelector('#preview [data-pv="3d"]'); return !b || innerWidth < 861 || b.getBoundingClientRect().bottom <= document.getElementById('flowBar').getBoundingClientRect().top; });
  check(veksler, '«Se rundt» ligger over knappelinja på stor skjerm');

  // Avsender
  const viVet = async () => await page.locator('#viVet').isVisible() && /Vi vet hvem du er.*støtt eller krenket, kan de ta kontakt med oss/.test(await page.locator('#viVet').innerText());
  check(await page.locator('#revealNo').isChecked() && await viVet() && !/lagrer ikke navnet/.test(await page.locator('.fstep[data-step="2"]').innerText()), 'den hemmelige får vite at vi vet hvem de er, og at mottakeren kan ta kontakt');
  await page.locator('#revealYes').check({ force: true });
  check(await viVet(), 'og det står der også når navnet skal vises');
  await merke.legg(page); check(!(await merke.under(page)).length, 'merket fra Netlify dekker ingen knapper i steg 2', (await merke.under(page)).join(', '));
  await page.locator('#flowNext').click();
  check(await page.locator('#senderErr').isVisible(), 'avsløring uten navn stoppes');
  await page.locator('#senderName').fill('Tante Bjørg');
  await page.locator('#flowNext').click();
  check(await page.locator('.fstep[data-step="3"]').isVisible(), 'gyldig steg 2 → steg 3');
  check(!(await merke.under(page)).length && await merke.bort(page), 'eller i steg 3, og plassen er borte når merket er det');

  // Steg 3
  check(/^449 kr, alt er med\. En ekte bestilling ville blitt sendt senest [a-zø]+dag \d+\.\s[a-z]+\./.test(await tekst('#sendInfo')), 'prisen og datoen står rett under tittelen i steg 3', await tekst('#sendInfo'));
  await page.locator('#toName').press('Enter');
  check(await fokus(page) === 'addrHave', 'Enter går til neste felt, ikke rett til bestilling');
  await page.locator('#flowNext').click();
  check(await page.locator('#toNameErr').isVisible() && await page.locator('.fstep[data-step="3"]').isVisible(), 'tom adresse stopper betaling');
  await page.locator('#toName').fill('Ola Nordmann');
  check(await page.locator('#toNameErr').isHidden() && await page.locator('#toAddressErr').isVisible(), 'feilen forsvinner når feltet blir fylt ut, og de andre blir stående');
  await page.locator('#toAddress').pressSequentially('Storg');
  await page.locator('#toAddressSuggest li').first().waitFor();
  let luft; await til(async () => { luft = await page.evaluate(() => document.getElementById('toAddressSuggest').getBoundingClientRect().top - document.getElementById('toAddress').getBoundingClientRect().bottom); return Math.abs(luft) <= 4; }, 1500);
  check(Math.abs(luft) <= 4, 'forslagene henger rett under adressefeltet', luft.toFixed(1) + ' px');
  check(await page.locator('#toAddressSuggest li').count() === 2, 'adresseforslag vises mens man skriver');
  await page.locator('#toAddressSuggest li').first().click();
  check((await page.locator('#toAddress').inputValue()) === 'Storgata 1' && (await page.locator('#toZip').inputValue()) === '0155' && (await page.locator('#toCity').inputValue()) === 'Oslo',
    'valgt forslag fyller ut adresse, postnummer og sted');
  check(await page.locator('#toAddressErr').isHidden() && await page.locator('#toZipErr').isHidden() && await page.locator('#toCityErr').isHidden(), 'og da er feilene ved de tre feltene borte');
  await page.locator('#toZip').fill('');
  await page.locator('#toZip').pressSequentially('01x55');
  check((await page.locator('#toZip').inputValue()) === '0155', 'postnummer tar bare sifre');
  // Kjøperen skriver alltid navnet sitt, og bare vi får se det
  check(/Skriv navnet ditt\. Bare vi får se det/.test(await tekst('#buyerNameErr')) && /Bare vi får se det\. Mottakeren får se «Tante Bjørg»\./.test(await tekst('#buyerNameHelp')), 'kjøperen må skrive navnet sitt, og får vite hvem som ser det');
  await page.locator('#buyerName').fill(' Kari '); await page.locator('#flowNext').click();
  check(/Det er bare halve navnet/.test(await tekst('#buyerNameErr')) && await page.locator('.fstep[data-step="3"]').isVisible(), 'bare fornavnet er ikke nok');
  await page.locator('#buyerName').fill('Kari Kjøpersen'); check(await page.locator('#buyerNameErr').isHidden(), 'beskjeden er borte når navnet er skrevet');
  const epostFeil = [];
  for (const [v, sier] of [['', /Skriv e-postadressen/], ['ola nordmann@example.com', /mellomrom/], ['ola.example.com', /krøllalfa/], ['ola@example', /ikke ferdig/]]) { await page.locator('#email').fill(v); await page.locator('#flowNext').click(); if (!sier.test(await tekst('#emailErr'))) epostFeil.push(v); }
  check(!epostFeil.length, 'feil i e-posten sier hva som er galt', epostFeil.join(', '));
  await page.locator('#toZip').fill('7777');
  check(await til(async () => /Vi finner ikke postnummer 7777/.test(await tekst('#toZipNote'))), 'et ukjent postnummer gir en myk advarsel');
  await page.locator('#toZip').fill('0155');
  check(await page.locator('#toZipNote').textContent() === '', 'som er borte når nummeret rettes');
  await page.locator('#email').fill(EPOST);
  check(await page.locator('.pay-terms a[href*="vilkar.html"]').isVisible() && await page.locator('.pay-terms a[href*="personvern.html"]').isVisible(), 'vilkår og personvern er lenket ved betalingen');
  const sum = await tekst('#summary');
  check(/Skjevehamsteren/.test(sum) && /Din lille idiot/.test(sum) && /Tante Bjørg/.test(sum) && /449 kr/.test(sum), 'oppsummeringen viser valgene');
  check(/14 dagers angrerett/.test(sum), 'et av forslagene våre tar ikke angreretten');
  check(/Ordene på magen\s*er med/.test(sum) && /Hilsenen\s*er med/.test(sum) && /Frakt i Norge\s*er med/.test(sum) && /I alt\s*449 kr/.test(sum), 'ordene, hilsenen og frakten er med: 449 kr');
  check(/prøve/i.test(await tekst('#payNote')), 'steg 3 sier at det er en prøve');
  await shot('steg3');

  // Tilbake: ingenting forsvinner
  await page.locator('#flowBack').click();
  check((await page.locator('#emb').inputValue()) === 'Din lille idiot' && (await page.locator('#senderName').inputValue()) === 'Tante Bjørg'
    && (await page.locator('#greetText').inputValue()).startsWith('Jeg så'), 'tilbake til steg 2 beholder alt');
  await page.locator('#flowBack').click();
  check((await page.locator('#pick [data-pick="skjev"]').getAttribute('aria-pressed')) === 'true', 'tilbake til steg 1 husker valgt hamster');
  await page.locator('#flowNext').click();
  await page.locator('#flowNext').click();
  check((await page.locator('#toAddress').inputValue()) === 'Storgata 1' && (await page.locator('#email').inputValue()) === EPOST && (await page.locator('#buyerName').inputValue()) === 'Kari Kjøpersen', 'steg 3 beholder adressen, navnet og e-posten');

  // Lukk + last siden på nytt: kladden overlever
  await page.locator('#flowClose').click();
  await page.reload();
  check(await page.locator('#resume').isVisible(), '«Fortsett»-knapp vises etter ny innlasting');
  const gjemt = await page.evaluate(() => ['#heroText', '#heroGo', '#products .product', '.foot a'].filter(s => { const e = document.querySelector(s); e.scrollIntoView({ block: 'end', behavior: 'instant' }); const r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + Math.min(r.width / 2, 60), r.bottom - 8); return !t || !(e.contains(t) || t.contains(e)) || t.closest('#resume'); }));
  check(!gjemt.length, 'og den dekker verken feltet, knappen, rekka eller bunnen', gjemt.join(', '));
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await shot('apen-sak');
  await page.locator('#resume').click();
  check((await page.locator('#toName').inputValue()) === 'Ola Nordmann', 'kladden overlever ny innlasting');

  // Steglinja slipper ikke forbi et uferdig steg 2
  await page.locator('[data-goto="2"]').click();
  await page.locator('#gtLyd').check({ force: true });
  await page.locator('[data-goto="3"]').click();
  check(await page.locator('.fstep[data-step="2"]').isVisible() && await page.locator('#mediaErr').isVisible(), 'steglinja slipper ikke forbi en lydhilsen uten lyd');
  check(await fokus(page) === 'mediaErr', 'feilen om manglende lyd får fokus');
  await page.locator('#gtTekst').check({ force: true });
  await page.locator('[data-goto="3"]').click();
  check(await page.locator('.fstep[data-step="3"]').isVisible(), 'med teksthilsen virker steglinja igjen');

  // Tilbakeknappen: ett trykk etter lukking forlater ikke butikken til fordel for døde steg
  await page.locator('#flowClose').click();
  await page.waitForTimeout(150);
  check(await page.evaluate(() => !(history.state && history.state.hhSteps)), 'historikken er ryddet når bestillingen lukkes');
  await page.locator('#resume').click();
  await page.locator('#flowBack').click();
  check(await page.locator('.fstep[data-step="2"]').isVisible(), 'tilbake fra steg 3 gir steg 2');
  await page.locator('#flowNext').click();
  await page.waitForTimeout(150);
  await page.goBack();
  check(await page.locator('.fstep[data-step="2"]').isVisible(), 'nettleserens tilbakeknapp går ett steg tilbake');
  await page.goForward();
  check(await page.locator('.fstep[data-step="3"]').isVisible(), 'og fram igjen');

  // Send bestillingen
  check(/prøve/i.test(await page.locator('#flowNext').textContent()), 'knappen sier at det er en prøvebestilling');
  await page.locator('#flowNext').click();
  await page.locator('.done-title').waitFor();
  const kvitt = await tekst('#done');
  check(/Ingen penger er trukket/.test(kvitt) && /ingen hamster blir sendt/.test(kvitt), 'bekreftelsen sier tydelig at det er en prøve');
  const nr = (kvitt.match(/TEST-\d+/) || [])[0], o1 = await ordre(nr);
  check(o1 && o1.recipient_name === 'Ola Nordmann' && o1.address === 'Storgata 1' && o1.price_total === 449 && o1.brand === 'frekk' && o1.buyer_name === 'Kari Kjøpersen', 'bestillingen ' + nr + ' ligger hos oss, med riktig mottaker, kjøper og sum');
  check(!/Kjøpersen/.test(kvitt), 'navnet til kjøperen står ikke på kvitteringen');
  check(/ville [A-Za-zæøå]+ blitt sendt senest [a-zø]+dag \d+\. [a-z]+\./.test(kvitt) && !/skal til Ola/.test(kvitt), 'kvitteringen sier når den ville blitt sendt', (kvitt.match(/blitt sendt[^.]*\.[^.]*\./) || [])[0]);
  const qrDark = await page.evaluate(() => {
    const c = document.getElementById('qrCanvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80) dark++; return dark / (d.length / 4);
  });
  check(qrDark > 0.2 && qrDark < 0.7, 'QR-koden er tegnet', qrDark.toFixed(2));
  const href = await page.locator('#openGreeting').getAttribute('href');
  check(/hilsen\.html#[0-9a-f]{32}$/.test(href), 'hilsenlenken har 128-bits tilfeldig nøkkel');
  const sakHref = await page.locator('#followOrder').getAttribute('href');
  check(/frekk\/bestilling\.html#[0-9a-f]{32}$/.test(sakHref) && !sakHref.includes(href.split('#')[1]), '«Følg saken» har sin egen nøkkel');
  await page.locator('#copyOrder').click();
  check(await til(async () => (await page.evaluate(() => navigator.clipboard.readText())) === sakHref), 'lenken til saken kan kopieres');
  const lagret = await page.evaluate(() => JSON.stringify(localStorage));
  check(!/Storgata|Nordmann|Kjøpersen|example\.com/.test(lagret), 'ingenting om mottakeren eller kjøperen ligger igjen i nettleseren');

  // Kvitteringen er eneste vei til saken. Den tåler ny lasting, Tilbake fra saken, og at noen lukker den.
  const oppe = async () => { await page.locator('.done-title').waitFor({ timeout: 4000 }).catch(() => {}); return await page.locator('.done-title').isVisible() && (await tekst('#done')).includes(nr); };
  await page.reload();
  check(await oppe() && await page.locator('#followOrder').getAttribute('href') === sakHref, 'kvitteringen står der etter ny lasting');
  await page.locator('#followOrder').click(); await page.locator('#sakTittel').waitFor(); await page.goBack();
  check(await oppe(), 'og når kunden går tilbake fra «Følg saken»');
  await page.locator('#flowClose').click();
  check(/Hamsteren til Ola\.\s+Se kvitteringen/.test(await tekst('#sisteSak')) && await page.locator('#sisteSak').isVisible() && await page.locator('#resume').isHidden(), 'etter at den er lukket, ligger den i stripa på forsiden');
  check(!/Storgata|example\.com|Kjøpersen|Jeg så/.test(await page.evaluate(() => JSON.stringify(sessionStorage))), 'adressen, navnet, e-posten og hilsenen blir ikke liggende i fanen');
  await shot('stripa');
  await page.goto(SIDE); await page.waitForLoadState('load');
  check(await page.locator('#flow').isHidden() && await page.locator('#sisteSak').isVisible(), 'kommer kunden inn på nytt, åpner den seg ikke av seg selv');
  await page.locator('#sisteSak').click();
  check(await oppe(), 'stripa åpner kvitteringen igjen');
  await shot('ferdig', page, true);

  // Se som mottaker (i butikken)
  await page.locator('#openGreeting').click();
  await page.locator('#grOpen').click();
  check(/Jeg så denne/.test(await page.locator('#grViewBody .gr-text').innerText()), 'mottakervisning viser teksthilsenen');
  await page.locator('#grWhoBtn').click();
  check(/tante bjørg/i.test(await page.locator('#grWho').innerText()), 'avsender avsløres når kunden har valgt det');
  await shot('mottaker-i-butikk');
  await page.locator('#grViewClose').click();

  // Den ekte hilsensiden (QR-lenken)
  const g = await ctx.newPage();
  await g.goto(href);
  await g.locator('#grOpen').click();
  check(await g.locator('a[href="../personvern.html?frekk"]').isVisible(), 'mottakeren finner personvernet');
  check(await g.locator('.gr-hamster img').evaluate(i => i.complete && i.naturalWidth > 0), 'hilsen.html viser hamsterbildet');
  check((await g.locator('.gr-hamster [data-stitch]').textContent()) === 'Din lille idiot', 'hilsen.html viser broderingen');
  const html = await g.content();
  check(!/Storgata|example\.com|Ola Nordmann/.test(html), 'hilsen.html inneholder ikke adresse eller kjøpers e-post');
  check(await g.locator('meta[name="robots"]').getAttribute('content') === 'noindex,nofollow,noarchive', 'hilsen.html er merket noindex');
  await shot('hilsen', g);
  check(await fokus(g) === 'grCard', 'fokus følger med inn i hilsenen');
  await g.locator('#grWhoBtn').click();
  await g.waitForTimeout(700);
  check(await bredde(g) <= 0, 'ingen sidelengs rulling på hilsensiden etter avsløringen');
  check(await fokus(g) === 'grWho', 'fokus følger med til avsenderen');
  check(await g.locator('.gr-report summary').isVisible() && /støtt eller krenket\? Ta kontakt med oss/.test(await g.locator('.gr-report summary').innerText()), 'mottakeren ser at de kan ta kontakt hvis de er støtt eller krenket');
  await g.locator('.gr-report summary').click();
  check(/Vi vet hvem som sendte den/.test(await tekst('#grReportForm', g)) && await g.locator('#grReportForm a').count() === 0 && await bredde(g) <= 0, 'og at vi vet hvem avsenderen er, uten en e-postadresse som ikke finnes');
  await g.locator('#grReason').fill('Prøve fra testen');
  await g.locator('#grReport').click();
  check(await til(async () => /Takk/.test(await tekst('#grReportStatus', g))), '«Meld fra» gir tilbakemelding');
  check((await db`select reported_at from hh.greetings where order_id = ${o1.id}`)[0].reported_at, 'og meldingen er kommet fram til oss');
  await g.goto(SIDE + 'hilsen.html#' + 'a'.repeat(32));
  await g.reload();
  check(await til(async () => /ingen hilsen/i.test(await tekst('#greetingRoot', g))), 'ukjent nøkkel gir «finnes ikke», ikke innhold');
  const svar = JSON.stringify(await (await ctx.request.post(BASE + 'api/hilsen', { data: { nokkel: href.split('#')[1] }, headers: { 'x-hh': '1', 'x-test-ip': ip } })).json());
  check(/Jeg så denne/.test(svar) && !/Storgata|example\.com|Nordmann|TEST-/.test(svar), 'svaret bak hilsenen inneholder ikke adresse, e-post eller ordrenummer');

  // Uten nett: si det som det er, og prøv igjen
  await g.route('**/api/hilsen', r => r.abort());
  await g.goto('about:blank'); await g.goto(href);
  check(await til(async () => /får ikke kontakt/i.test(await tekst('#greetingRoot', g))), 'uten nett sier hilsensiden at det er nettet, ikke at hilsenen er borte');
  await shot('hilsen-uten-nett', g);
  await g.unroute('**/api/hilsen');
  await g.getByRole('button', { name: 'Prøv igjen' }).click();
  check(await g.locator('#grOpen').waitFor().then(() => true, () => false), '«Prøv igjen» henter hilsenen');

  // Ny bestilling: anonym + standardtekst, kladden er tømt
  await page.locator('#oneMore').click();
  check(await page.locator('.fstep[data-step="1"]').isVisible(), '«Send en til» starter på nytt');
  await page.locator('#pick [data-pick="lang"]').click();
  await page.locator('.fstep[data-step="2"]').waitFor({ timeout: 1500 });
  check((await page.locator('#emb').inputValue()) === '' && await page.locator('#revealNo').isChecked(), 'ny bestilling starter blank og anonym');
  await page.locator('#flowNext').click();   // uten brodering
  check((await page.locator('#toName').inputValue()) === '', 'forrige mottaker er ikke lagret videre');
  check(/Naken mage/.test(await page.locator('#summary').innerText()) && /I alt\s*449 kr/.test(await tekst('#summary')), 'uten brodering koster den det samme: 449 kr');
  check(/14 dagers angrerett/.test(await page.locator('#summary').innerText()), 'uten brodering opplyses det om angrerett');
  await page.locator('#flowBack').click(); await page.locator('#emb').fill('Fant på selv'); await page.locator('#flowNext').click();
  check(/Med dine egne ord på magen har du ikke angrerett/.test(await page.locator('#summary').innerText()), 'med egne ord opplyses det om at angreretten faller bort');
  await page.locator('#flowBack').click(); await page.locator('#emb').fill(''); await page.locator('#flowNext').click();
  await page.locator('#toName').fill('Per ' + 'Maximilianus'.repeat(6));   // langt navn uten mellomrom
  await page.locator('#toZip').pressSequentially('5003');
  await page.waitForFunction(() => document.getElementById('toCity').value === 'Bergen', null, { timeout: 5000 }).catch(() => {});
  check((await page.locator('#toCity').inputValue()) === 'Bergen', 'poststed fylles ut fra postnummer');
  // Avsender har ikke adressen: spør mottakeren
  await page.locator('#addrAsk').check({ force: true });
  check(await page.locator('#toPhone').isVisible() && !(await page.locator('#toAddress').isVisible()), '«Spør mottakeren» bytter adressefelt mot mobilnummer');
  check(/Bare vi får se det\. Mottakeren må fortsatt gjette\./.test(await tekst('#buyerNameHelp')), 'er avsenderen hemmelig, sier feltet at mottakeren fortsatt må gjette');
  await page.locator('#buyerName').fill('Kari Kjøpersen'); await page.locator('#email').fill(EPOST);
  await page.locator('#toPhone').fill('123');
  await page.locator('#flowNext').click();
  check(/åtte sifre. Her står det 3/.test(await tekst('#toPhoneErr')), 'ugyldig mobilnummer stoppes, med hva som er galt');
  await page.locator('#toPhone').fill('+47 912 34 567');
  await page.locator('#flowNext').click();
  await page.locator('#addrLink').waitFor();
  const addrHref = await page.locator('#addrLink').getAttribute('href'), kvitt2 = await tekst('#done'), nr2 = (kvitt2.match(/TEST-\d+/) || [])[0];
  check(/adresse\.html#[0-9a-f]{32}$/.test(addrHref), 'mottakeren får en egen, tilfeldig adresselenke');
  check(/Vi mangler adressen til Per/.test(kvitt2) && /Når vi har åpnet, spør vi Per på SMS til 912\s34\s567/.test(kvitt2) && /etter at vi hadde fått adressen/.test(kvitt2), 'kvitteringen sier at vi spør på SMS, og hva fristen avhenger av');
  await page.locator('#copyAddr').click();
  check(await til(async () => (await page.evaluate(() => navigator.clipboard.readText())) === addrHref), 'adresselenken kan kopieres');
  check(await page.evaluate(() => { const b = document.getElementById('flowBody'); return b.scrollWidth - b.clientWidth; }) <= 0, 'langt mottakernavn gir ikke sidelengs rulling på bekreftelsen');
  await shot('ferdig-spor', page, true);
  const sak2 = await page.locator('#followOrder').getAttribute('href');

  // Kjøperen ser at mottakeren ikke har svart
  const s = await ctx.newPage();
  await s.goto(sak2);
  await s.locator('#sakTittel').waitFor();
  check(/Vi mangler adressen til Per/.test(await tekst('#sak', s)) && /Når vi har åpnet, spør vi på SMS/.test(await tekst('#sak', s)) && /Adressen mangler/.test(await tekst('#sak', s)), 'saken viser at vi mangler adressen');
  check(/Hilsen\s*Ingen\. Da må magen si alt/.test(await tekst('#sak', s)), 'og at det ikke ble noen hilsen');
  await db`update hh.orders set packed_at = now() where no = ${nr2}`;
  await s.reload(); await s.locator('[data-apne="adresse"]').click();
  await s.locator('#bPostnr').fill('7777');
  check(await til(async () => /Vi finner ikke postnummer 7777/.test(await tekst('#bPostnrNote', s))), 'er den pakket uten adresse, kan kjøperen fortsatt skrive den');
  await db`update hh.orders set packed_at = null where no = ${nr2}`;
  await s.reload(); await s.locator('#sakTittel').waitFor();
  await s.locator('#bKopier').click();
  check(await til(async () => (await s.evaluate(() => navigator.clipboard.readText())) === addrHref), 'adresselenken kan kopieres fra saken også');
  check(await bredde(s) <= 0, 'langt navn gir ikke sidelengs rulling på saken');
  await shot('sak-venter', s, true);

  // Adressesiden
  const a = await ctx.newPage();
  await a.route('**/api/adresse', r => r.abort());
  await a.goto(addrHref);
  check(await til(async () => /får ikke kontakt/i.test(await tekst('#ask', a))), 'uten nett sier adressesiden det');
  await a.unroute('**/api/adresse');
  await a.getByRole('button', { name: 'Prøv igjen' }).click();
  await a.locator('#askForm').waitFor();
  const askText = await tekst('#ask', a);
  check(/Per/.test(askText) && !/Langhamsteren|example\.com|hilsen/i.test(askText), 'adressesiden røper verken hamster, hilsen eller avsender');
  check(/Dette er en prøve, så det kommer ingen pakke/.test(askText), 'adressesiden sier at det er en prøve');
  check(/Det koster deg ingenting/.test(askText) && /aldri om kort, passord eller BankID/.test(askText) && /ikke lov å si hvem det er fra/.test(askText), 'og at vi aldri spør om kort eller BankID');
  await shot('adresse', a, true);
  const langtNavn = await a.evaluate(() => { document.querySelector('.ask-name').textContent = 'Maximilianus'.repeat(3) + ','; return document.documentElement.scrollWidth - document.documentElement.clientWidth; });
  check(langtNavn <= 0, 'langt fornavn gir ikke sidelengs rulling på adressesiden');
  await a.locator('#askForm button[type=submit]').click();
  check(await a.locator('#aAddressErr').isVisible(), 'adressesiden krever adresse');
  await a.locator('#aAddress').fill('Veien 2'); await a.locator('#aZip').fill('5003'); await a.locator('#aCity').fill('Bergen');
  check(await a.locator('#askForm .err:visible').count() === 0, 'og feilene forsvinner når feltene blir fylt ut');
  await a.locator('#aZip').fill('7777');
  check(await til(async () => /Vi finner ikke postnummer 7777/.test(await tekst('#aZipNote', a))), 'adressesiden sier fra om et ukjent postnummer');
  await a.locator('#aZip').fill('5003');
  await a.route('**/api/adresse/lagre', r => r.abort());
  await a.locator('#askForm button[type=submit]').click();
  check(await til(async () => a.locator('#askErr').isVisible()) && (await a.locator('#aAddress').inputValue()) === 'Veien 2', 'går det ikke å sende, står adressen der fortsatt');
  await a.unroute('**/api/adresse/lagre');
  await a.locator('#askForm button[type=submit]').click();
  check(await til(async () => /Takk/.test(await tekst('#ask', a))), 'mottakeren kan lagre adressen sin');
  const o2 = await ordre(nr2);
  check(o2.address === 'Veien 2' && o2.zip === '5003' && o2.due_date, 'adressen fra mottakeren er koblet til riktig ordre');
  await a.goto('about:blank'); await a.goto(addrHref);
  check(await til(async () => /Takk/.test(await tekst('#ask', a))) && !/Veien 2/.test(await a.content()), 'åpnes lenken igjen, står det takk, uten adressen');
  await shot('adresse-takk', a, true);
  // Mottakeren kan rette adressen til pakken er lukket, men siden viser aldri den vi har fra før: lenken kan ligge hos avsenderen også
  const rettAdr = async (gate, foer) => { await a.locator('#askFix').click(); const sto = await a.locator('#aAddress').inputValue(); await a.locator('#aAddress').fill(gate); await a.locator('#aZip').fill('5003'); await a.locator('#aCity').fill('Bergen'); if (foer) await foer(); await a.locator('#askForm button[type=submit]').click(); return sto; };
  await a.locator('#askFix').click();
  check(await fokus(a) === 'aAddress' && (await a.locator('#aAddress').inputValue()) === '' && !/Veien 2/.test(await a.content()), 'adressen kan rettes senere, uten at siden viser den vi har');
  await shot('adresse-rett', a, true);
  await a.goto('about:blank'); await a.goto(addrHref); await a.locator('#askFix').waitFor();
  await rettAdr('Veien 3');
  check(await til(async () => a.locator('#askFix').isVisible()) && (await ordre(nr2)).address === 'Veien 3', 'den rettede adressen er den som gjelder');
  const sto = await rettAdr('Veien 4', () => db`update hh.orders set packed_at = now() where no = ${nr2}`);
  check(sto === 'Veien 3', 'retter mottakeren med en gang, står det hen nettopp skrev, i feltet');
  check(await til(async () => /For sent/.test(await tekst('#ask', a))) && (await ordre(nr2)).address === 'Veien 3', 'er pakken lukket, får mottakeren vite det, og adressen står');
  await shot('adresse-for-sent', a, true);
  await a.goto('about:blank'); await a.goto(addrHref);
  check(await til(async () => /Takk/.test(await tekst('#ask', a))) && await a.locator('#askFix').count() === 0, 'da kan den heller ikke rettes på nytt');
  await db`update hh.orders set packed_at = null, address = 'Veien 2' where no = ${nr2}`;
  await a.goto(SIDE + 'adresse.html#' + 'b'.repeat(32)); await a.reload();
  check(await til(async () => /virker ikke/.test(await tekst('#ask', a))), 'ukjent adresselenke gir en forklaring');
  await a.close();

  await page.locator('#openGreeting').click();
  await page.locator('#grOpen').click();
  await page.locator('#grWhoBtn').click();
  check(/hemmelig/i.test(await page.locator('#grWho').innerText()), 'anonym avsender forblir hemmelig');
  await page.locator('#grViewClose').click();
  await page.keyboard.press('Escape');
  check(!(await page.locator('#flow').isVisible()), 'Escape lukker bestillingen');

  // ---------- Følg saken ----------
  const aapne = async url => { await s.goto('about:blank'); await s.goto(url); await s.locator('#sakTittel, .gr-missing').first().waitFor(); };
  const steg = async felt => { await db.unsafe(`update hh.orders set ${felt} where no = '${nr}'`); await aapne(sakHref); return tekst('#sak', s); };
  await aapne(sakHref);
  const sak = await tekst('#sak', s);
  check(sak.includes(nr) && /Leses nå/.test(sak) && /Storgata 1/.test(sak) && /Din lille idiot/.test(sak) && /449 kr, alt er med/.test(sak), 'saken viser hvor langt den er kommet, ordene, adressen og prisen');
  check(/prøvebestilling/.test(sak) && await s.locator('meta[name="robots"]').getAttribute('content') === 'noindex,nofollow,noarchive', 'saken er merket som prøve, og holdes unna søkemotorer');
  check(await bredde(s) <= 0, 'ingen sidelengs rulling på saken');
  check(/Hilsen\s*Tekst\. Den venter bak koden/.test(sak) && !/Jeg så denne/.test(await s.content()), 'saken sier at det er en hilsen, men aldri hva den sier');
  await shot('sak', s, true);
  check(!/forsinket/i.test(await steg(`due_date = '2026-01-02'`)), 'en prøve er aldri forsinket');

  await s.locator('[data-apne="ord"]').click();
  check(await fokus(s) === 'bOrd', '«Endre ordene» åpner feltet, klart til å skrive');
  check(/Angrerett\s*14 dager fra pakken er kommet frem\. Vi betaler returen/.test(sak) && /mister du angreretten/.test(await tekst('#bAngre', s)), 'saken sier at kunden har angrerett, og hva som tar den bort');
  await s.locator('#bOrd').fill('');
  await s.locator('#fOrd [type=submit]').click();
  check(await til(async () => s.locator('#bOrdErr').isVisible()), 'tomme ord stoppes, med feilen ved feltet');
  await s.locator('#bOrd').fill('Dette er altfor lang tekst til en hamster');
  check((await s.locator('#bOrd').inputValue()).length === 20 && (await s.locator('#sakHam .lapp').textContent()) === 'Dette er altfor lang' && /Magen er full/.test(await tekst('#bHjelp', s)), 'nye ord stopper på 20 tegn, og vises på hamsteren mens man skriver');
  await s.locator('#bOrd').fill('Ok 🐹');
  check((await s.locator('#bOrd').inputValue()) === 'Ok ' && /ikke emoji/.test(await tekst('#bHjelp', s)), 'emoji tas bort her også, med forklaring');
  await s.locator('#bOrd').fill('Ok, du er grei');
  await shot('sak-ord', s, true);
  await s.locator('#fOrd [type=submit]').click();
  check(await til(async () => /Lagret/.test(await tekst('#sakSi', s))) && (await ordre(nr)).embroidery === 'Ok, du er grei', 'nye ord blir lagret');
  check(/Det fant du på selv, så angreretten gjelder ikke lenger/.test(await tekst('#sakSi', s)) && /Angrerett\s*Nei\. Ordene fant du på selv/.test(await tekst('#sak', s)), 'og saken sier at angreretten er borte');

  await s.locator('[data-apne="adresse"]').click();
  await s.locator('#bAdr').fill(''); await s.locator('#fAdr [type=submit]').click();
  check(await til(async () => s.locator('#bAdrErr').isVisible()) && await fokus(s) === 'bAdr', 'tom adresse stoppes, med feilen ved feltet');
  await s.locator('#bAdr').fill('Nyveien 7'); await s.locator('#bPostnr').fill(''); await s.locator('#bPostnr').pressSequentially('5003');
  check(await til(async () => (await s.locator('#bSted').inputValue()) === 'Bergen'), 'poststedet følger postnummeret her også');
  await s.locator('#fAdr [type=submit]').click();
  check(await til(async () => /Lagret/.test(await tekst('#sakSi', s))) && (await ordre(nr)).address === 'Nyveien 7', 'rettet adresse blir lagret');

  // Arket skrives ut mens kunden skriver nye ord
  await s.locator('[data-apne="ord"]').click(); await s.locator('#bOrd').fill('For sent');
  await db`update hh.orders o set checked_at = now(), sheet_code = hh.sheet_for(o) where no = ${nr}`;
  await s.locator('#fOrd [type=submit]').click();
  check(await til(async () => /begynt å lage den/.test(await tekst('#sakSi', s))) && /Lages nå/.test(await tekst('#sak', s)) && await s.locator('.sak-steg .er-gjort').count() === 2 && (await ordre(nr)).embroidery === 'Ok, du er grei', 'er det for sent å endre ordene, får kunden vite det');
  check(await s.locator('[data-apne="ord"]').count() === 0 && await s.locator('[data-apne="avbestill"]').count() === 1 && await s.locator('[data-apne="adresse"]').count() === 1, 'men avbestille og rette adressen kan de fortsatt');
  check(/Pakkes nå/.test(await steg(`made_at = now(), stitched_at = now(), tag_ok_at = now(), tag_ok_code = sheet_code`)) && await s.locator('[data-apne="ord"], [data-apne="avbestill"]').count() === 0 && await s.locator('[data-apne="adresse"]').count() === 1, 'er den ferdig, kan bare adressen rettes');
  await db`insert into hh.made (hamster_id, image_path, published, order_id) values ('skjev', 'laget/prove-min.webp', false, ${o1.id})`;
  await aapne(sakHref);
  check(await s.locator('#sakHam img').evaluate(i => /\/bilder\/laget\/prove-min\.webp$/.test(i.src) && i.decode().then(() => i.naturalWidth > 0)), 'bildet av akkurat denne hamsteren vises når det finnes');
  await shot('sak-dittbilde', s, true);
  check(/ligger i esken/.test(await steg(`packed_at = now()`)) && await s.locator('[data-apne]').count() === 0, 'når den er pakket, kan ingenting endres');
  check(/forlatt åstedet/.test(await steg(`shipped_at = now()`)) && await s.locator('a[href*="posten.no"]').count() === 0, 'sendt uten sporing viser ingen sporingslenke');
  await steg(`tracking = 'LX 1"<b>9NO'`);
  check(/^https:\/\/sporing\.posten\.no\/sporing\/LX%201%22%3Cb%3E9NO$/.test(await s.locator('a[href*="posten.no"]').getAttribute('href')) && await s.locator('#sak a b').count() === 0, 'sendt med sporing gir en trygg lenke til Posten');
  await shot('sak-sendt', s, true);

  // Avbestill den andre
  await aapne(sak2);
  check(/Vi har adressen\. Den viser vi ikke her/.test(await tekst('#sak', s)) && !/Vi mangler|Veien 2/.test(await tekst('#sak', s)), 'når mottakeren har svart, er beskjeden borte, og adressen vises ikke');
  await s.getByRole('button', { name: 'Skriv ord på magen' }).click();
  await s.locator('#bOrd').fill('Hvorfor ikke?'); await s.locator('#fOrd [type=submit]').click();
  check(await til(async () => (await ordre(nr2)).embroidery === 'Hvorfor ikke?' && /Endre ordene/.test(await tekst('#sak', s))), 'den som valgte naken mage, kan ombestemme seg');
  await s.locator('[data-apne="avbestill"]').click();
  check(await fokus(s) === 'bAvbTittel' && /hilsenen slutter å virke\. Dette kan ikke angres/.test(await tekst('#fAvb', s)), 'avbestilling spør om du er sikker, og sier hva som skjer');
  await s.locator('[data-lukk]').click();
  check(!(await ordre(nr2)).cancelled_at && await s.evaluate(() => document.activeElement.dataset.apne) === 'avbestill', '«Nei, hekle den» avbestiller ikke');
  await s.locator('[data-apne="avbestill"]').click();
  await s.locator('#fAvb [type=submit]').click();
  check(await til(async () => /henlagt/i.test(await tekst('#sakTittel', s))) && (await ordre(nr2)).cancelled_at, 'saken kan avbestilles');
  await shot('sak-avbestilt', s, true);
  await s.goto('about:blank'); await s.goto(addrHref);
  check(await til(async () => /virker ikke/.test(await tekst('#ask', s))), 'adresselenken til en avbestilt sak virker ikke lenger');
  await aapne(SIDE + 'bestilling.html#' + 'c'.repeat(32));
  check(/Den saken har vi ikke/.test(await tekst('#sak', s)), 'ukjent sak gir en forklaring');
  await s.route('**/api/min', r => r.abort());
  await aapne(sakHref);
  check(/får ikke kontakt/i.test(await tekst('#sak', s)), 'uten nett sier saken det');
  await s.unroute('**/api/min');
  await s.getByRole('button', { name: 'Prøv igjen' }).click();
  check(await til(async () => /forlatt åstedet/.test(await tekst('#sak', s))), '«Prøv igjen» henter saken');

  // ---------- Bestillinger som ikke går på skinner ----------
  /* Fyller ut en hel bestilling fram til knappen i steg 3. */
  const fyllUt = async o => {
    await page.goto(SIDE + 'index.html'); await page.evaluate(() => localStorage.clear()); await page.reload();
    await page.locator('[data-start]').first().click();
    await page.locator('#pick [data-pick="' + (o.hamster || 'polse') + '"]').click();
    await page.locator('.fstep[data-step="2"]').waitFor();
    await page.locator('#emb').fill(o.ord == null ? 'Hvorfor?' : o.ord);
    await page.waitForFunction(() => !document.getAnimations().some(a => a.effect && a.effect.pseudoElement && /view-transition/.test(a.effect.pseudoElement)));   // hamsteren flyr på plass
    if (o.lyd) { await page.locator('#gtLyd').check({ force: true }); await page.locator('#audioFile').setInputFiles({ name: 'hilsen.wav', mimeType: 'audio/wav', buffer: o.lyd }); }
    if (o.video) { await page.locator('#gtVideo').check({ force: true }); await page.locator('#videoFile').setInputFiles({ name: 'hilsen.webm', mimeType: 'video/webm', buffer: o.video }); }
    if (o.fra) { await page.locator('#revealYes').check({ force: true }); await page.locator('#senderName').fill(o.fra); }
    await page.locator('#flowNext').click();
    await page.locator('.fstep[data-step="3"]').waitFor();
    for (const [felt, v] of [['toName', 'Marte Prøve'], ['toAddress', 'Liksomveien 8'], ['toZip', '5006'], ['toCity', 'Bergen'], ['buyerName', 'Kari Kjøpersen'], ['email', EPOST]]) await page.locator('#' + felt).fill(v);
  };
  const send = () => page.locator('#flowNext').click();
  const ferdig = () => page.locator('.done-title').waitFor({ timeout: 20000 }).then(() => true, () => false);
  const antall = async () => (await db`select count(*)::int as n from hh.orders where buyer_email = ${EPOST}`)[0].n;

  // Mens saken åpnes, er alle dører låst: ellers går bestillingen gjennom uten kvittering, og kunden sender en til
  await fyllUt({});
  const foerLaas = await antall();
  await page.route('**/api/bestilling', async r => { await new Promise(v => setTimeout(v, 900)); await r.continue({ headers: { ...r.request().headers(), 'x-test-ip': ip } }); });
  await send();
  const krysset = await page.locator('#flowClose').isDisabled();
  await page.keyboard.press('Escape'); await page.goBack().catch(() => {});
  check(krysset && await page.locator('.fstep[data-step="3"]').isVisible(), 'krysset, Esc og Tilbake gjør ingenting mens saken åpnes');
  check(await ferdig() && await antall() === foerLaas + 1, 'og kvitteringen kommer, med bare én bestilling');
  await page.unroute('**/api/bestilling');
  // Henlegges saken, finnes det ingen kvittering å gå tilbake til
  await page.locator('#followOrder').click(); await page.locator('[data-apne="avbestill"]').click(); await page.locator('#fAvb [type=submit]').click();
  await til(async () => /henlagt/i.test(await tekst('#sakTittel')));
  await page.goBack(); await page.waitForLoadState('load'); await page.waitForTimeout(300);
  check(await page.locator('.done-title:visible').count() === 0 && await page.locator('#sisteSak').isHidden(), 'er saken henlagt, er kvitteringen borte fra forsiden også');

  // «Videre» midt i et opptak stopper opptaket og tar med lyden
  await fyllUt({}); await page.locator('#flowBack').click();
  await page.locator('#gtLyd').check({ force: true }); await page.locator('#recBtn').click();
  await til(async () => page.locator('#recBtn.is-rec').isVisible()); await page.waitForTimeout(500);
  await send();
  check(await til(async () => page.locator('.fstep[data-step="3"]').isVisible()) && /Lydhilsen/.test(await tekst('#summary')), '«Videre» midt i et opptak tar med lyden');

  // Lyd: fremdrift, avspilling etter ett trykk, og ny lenke når den gamle er gått ut
  await fyllUt({ lyd: wav(5) });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: 900000 });
  await page.evaluate(() => { const b = document.getElementById('flowNext'); window.sagt = []; new MutationObserver(() => window.sagt.push(b.textContent + '|' + document.getElementById('sendThread').getAttribute('aria-valuenow'))).observe(b, { childList: true, characterData: true, subtree: true }); });
  await send();
  await page.waitForFunction(() => window.sagt.some(t => /%/.test(t)), null, { timeout: 15000 }).catch(() => {});
  await shot('sender-lyd');
  check(await ferdig(), 'en lydhilsen kan sendes');
  const sagt = await page.evaluate(() => window.sagt);
  check(sagt.some(t => /^Sender lyden, (\d+) %\|\1$/.test(t)), 'kunden ser hvor mye av lyden som er sendt', sagt.filter(t => /%/.test(t)).slice(0, 3).join('  '));
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await cdp.detach();
  const lydHref = await page.locator('#openGreeting').getAttribute('href');
  let foerste = true, hentet = 0;
  g.on('request', r => { if (/api\/hilsen$/.test(r.url())) hentet++; });
  await g.route('**/storage/v1/object/sign/**', r => { if (foerste) { foerste = false; return r.fulfill({ status: 400, body: '{}' }); } return r.continue(); });
  await g.goto('about:blank'); await g.goto(lydHref);
  await g.locator('#grOpen').click();
  check(await til(async () => g.evaluate(() => { const m = document.getElementById('grMedia'); return !m.paused && m.currentTime > 0.2; }), 9000), 'lyden starter etter ett trykk');
  check(!foerste && hentet === 2 && await g.locator('#grMediaErr').isHidden(), 'er lenken til lyden gått ut, hentes en ny uten at mottakeren merker det', hentet + ' hentinger');
  await shot('hilsen-lyd', g);
  await g.locator('#grPlay').click();
  check(await g.evaluate(() => document.getElementById('grMedia').paused) && await g.locator('#grPlay').getAttribute('aria-label') === 'Spill av', 'lyden kan settes på pause');
  await g.unroute('**/storage/v1/object/sign/**');
  await g.route('**/storage/v1/object/sign/**', r => r.fulfill({ status: 400, body: '{}' }));
  await g.goto('about:blank'); await g.goto(lydHref); await g.locator('#grOpen').click();
  check(await til(async () => g.locator('#grMediaErr button').isVisible()), 'går det ikke å spille av, får mottakeren beskjed og kan prøve igjen');
  await g.unroute('**/storage/v1/object/sign/**');
  await g.locator('#grMediaErr button').click();
  check(await til(async () => g.evaluate(() => document.getElementById('grMedia').currentTime > 0.2), 9000), 'og da spiller den');

  // Video
  const film = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 240; const x = c.getContext('2d');
    const rec = new MediaRecorder(c.captureStream(15), { mimeType: 'video/webm' }), biter = []; rec.ondataavailable = e => biter.push(e.data);
    const slutt = new Promise(r => { rec.onstop = r; }); rec.start();
    for (let i = 0; i < 24; i++) { x.fillStyle = i % 2 ? '#c8200f' : '#f7e93d'; x.fillRect(0, 0, 320, 240); await new Promise(r => setTimeout(r, 60)); }
    rec.stop(); await slutt; return [...new Uint8Array(await new Blob(biter).arrayBuffer())];
  });
  await fyllUt({ video: Buffer.from(film), fra: 'Lillebror' });
  await send();
  check(await ferdig(), 'en videohilsen kan sendes');
  await g.goto('about:blank'); await g.goto(await page.locator('#openGreeting').getAttribute('href')); await g.locator('#grOpen').click();
  check(await til(async () => g.evaluate(() => { const m = document.getElementById('grMedia'); return m.tagName === 'VIDEO' && m.currentTime > 0.1 && m.hasAttribute('playsinline'); }), 9000), 'videoen starter etter ett trykk, inne på siden');
  await shot('hilsen-video', g);

  // En ny sak er påbegynt mens den gamle kvitteringen ligger i stripa: begge er å få tak i, og ingen av dem forsvinner
  await page.locator('#flowClose').click();
  await page.locator('#heroText').fill('Neste offer'); await page.locator('#heroGo').click(); await page.locator('#greetText').fill('Du er den neste.'); await page.locator('#flowClose').click();
  check(await page.locator('#resume').isVisible() && await page.locator('#sisteSak').isVisible() && await bredde(page) <= 0, 'den nye saken og den gamle kvitteringen ligger begge på forsiden');
  await shot('to-striper');
  await page.locator('#sisteSak').click(); await page.locator('.done-title').waitFor(); await page.locator('#flowClose').click(); await page.locator('#resume').click();
  check((await page.locator('#emb').inputValue()) === 'Neste offer' && (await page.locator('#greetText').inputValue()) === 'Du er den neste.', 'å se på kvitteringen tømmer ikke den nye saken');

  // Uten nett, og et svar som blir borte på veien
  await fyllUt({});
  const foer = await antall();
  await page.route('**/api/bestilling', r => r.abort());
  await send();
  check(await til(async () => /får ikke kontakt/i.test(await tekst('#sendMsg'))) && await page.locator('#flowNext').isEnabled() && (await page.locator('#toName').inputValue()) === 'Marte Prøve', 'uten nett: beskjed over knappen, og alt som er skrevet, står der');
  await shot('uten-nett');
  await page.unroute('**/api/bestilling');
  await page.route('**/api/bestilling', async r => { await r.fetch({ headers: { ...r.request().headers(), 'x-test-ip': ip } }); await r.abort(); });
  await send();
  await til(async () => (await antall()) === foer + 1);
  await til(async () => page.locator('#flowNext').isEnabled());
  await page.unroute('**/api/bestilling');
  await send();
  check(await ferdig() && await antall() === foer + 1, 'kom bestillingen fram, men ikke svaret, blir det likevel bare én hamster');

  // Feil fra serveren havner ved riktig felt, også når feltet er i steg 2
  const svarFeil = { navn: 'toName', adresse: 'toAddress', postnr: 'toZip', sted: 'toCity', kjoper: 'buyerName', epost: 'email', avsender: 'senderName', brodering: 'emb' };
  await fyllUt({ fra: 'Lillebror' });
  const feilsted = [];
  for (const [felt, id] of Object.entries(svarFeil)) {
    await page.route('**/api/bestilling', r => r.fulfill({ status: 400, json: { feil: { kode: 'mangler', felt, melding: 'Prøve på feil i ' + felt } } }));
    await send();
    const err = id === 'senderName' ? '#senderErr' : '#' + id + 'Err';
    if (!await til(async () => await page.locator(err).isVisible() && (await page.locator(err).textContent()) === 'Prøve på feil i ' + felt && await fokus(page) === id, 3000)) feilsted.push(felt);
    await page.unroute('**/api/bestilling');
    if (await page.locator('.fstep[data-step="2"]').isVisible()) { await send(); await page.locator('.fstep[data-step="3"]').waitFor(); }
  }
  check(!feilsted.length, 'feil fra serveren vises ved riktig felt, i steg 2 og 3', feilsted.join(', '));
  await page.route('**/api/bestilling', r => r.fulfill({ status: 400, json: { feil: { kode: 'mangler', felt: 'hilsen', melding: 'Lyden er borte.' } } }));
  await send();
  check(await til(async () => page.locator('#mediaErr').isVisible()) && await fokus(page) === 'mediaErr', 'feil i lyd eller video vises ved hilsenen i steg 2');
  await page.unroute('**/api/bestilling');

  // Prisen endres mens kunden skriver
  await fyllUt({});
  await innstilling('priser', { hamster: 499, brodering: 0, frakt: 0 });
  await send();
  check(await til(async () => /fra 449 kr til 499 kr/.test(await tekst('#sendMsg'))) && /I alt\s*499 kr/.test(await tekst('#summary')), 'endres prisen underveis, vises den nye, og kunden må si ja');
  await shot('ny-pris');
  await send();
  check(await ferdig() && (await ordre((await tekst('#done')).match(/TEST-\d+/)[0])).price_total === 499, 'andre trykk godtar den nye prisen');

  // Tillegg over null er egne linjer
  await innstilling('priser', { hamster: 249, brodering: 79, frakt: 59 });
  await fyllUt({});
  const medTillegg = await tekst('#summary');
  check(/249 kr/.test(medTillegg) && /Ordene på magen\s*79 kr/.test(medTillegg) && /Frakt i Norge\s*59 kr/.test(medTillegg) && /I alt\s*387 kr/.test(medTillegg), 'med tillegg: hamster 249 + ord 79 + frakt 59 = 387 kr');
  await page.locator('#flowBack').click();
  check(/79 kr/.test(await page.locator('#embPrice').textContent()) && await page.locator('#embPrice').isVisible(), 'broderingstillegget vises ved feltet når det finnes');
  await page.locator('#emb').fill(''); await send();
  check(/I alt\s*308 kr/.test(await tekst('#summary')), 'uten ord: 249 + frakt 59 = 308 kr');
  await page.locator('#flowClose').click();
  check(/249\s*kr/.test(await tekst('#prisSum')) && /79 kr/.test(await tekst('#prisOrd')) && /59 kr/.test(await tekst('#prisOrd')) && /79 kr/.test(await tekst('#heroFine')) && !/alt er med/i.test(await page.locator('#heroPris').textContent()), 'da sier forsiden også hva som kommer i tillegg');
  await page.locator('#pris').scrollIntoViewIfNeeded(); await shot('pris-tillegg');
  await innstilling('priser', PRISER);

  // Stengt
  await fyllUt({});
  await innstilling('butikk', { apen: false, melding: 'Vi hekler unna køen til 5. januar.', maks: null });
  await send();
  check(await til(async () => /rakk å stenge/.test(await tekst('#sendMsg'))) && await page.locator('#flowNext').isDisabled(), 'stenger vi mens kunden skriver, får hen vite det');
  await page.goto(SIDE + 'index.html');
  check(/Vi hekler unna køen til 5\. januar/.test(await tekst('.sperret:visible')), 'er det stengt, står det øverst på forsiden');
  await shot('stengt');
  await page.locator('[data-start]').first().click();
  check(await page.locator('#flow .sperret').isVisible() && /5\. januar/.test(await tekst('#flow .sperret')), 'og i bestillingen, før noen har skrevet noe');
  await innstilling('butikk', APEN);

  // En hamster fra verkstedet: bare et vanlig bilde, uten utklipp og uten historie
  await db`insert into hh.hamsters (id, name, image_path, belly, sort) values ('provehamsteren', 'Onkel Reidar på hytta i Sirdal', 'hamstere/prove.webp', ${db.json({ x: 50, y: 66, w: 36 })}, 200) on conflict (id) do update set active = true`;      // mobilrunden skjuler den
  await page.goto(SIDE + 'index.html'); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.locator('[data-suspect="provehamsteren"]').click();
  const mappe = await tekst('#dossier');
  check(/Onkel Reidar/.test(mappe) && !/undefined|null/.test(mappe) && await page.locator('[data-suspect="provehamsteren"] .er-foto').count() === 1, 'en hamster uten utklipp står på rekka som et bilde');
  await page.locator('#dossier').scrollIntoViewIfNeeded(); await shot('verkstedhamster-mappe');
  check(await bredde(page) <= 0, 'langt navn fra verkstedet gir ikke sidelengs rulling');
  await page.locator('[data-hero="provehamsteren"]').evaluate(b => b.click()); await page.waitForTimeout(500);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' })); await shot('verkstedhamster-topp');
  await fyllUt({ hamster: 'provehamsteren', ord: 'Din feil' });
  check(!/undefined|null/.test(await tekst('#flow')) && await page.locator('#summary .hamster img').evaluate(i => i.decode().then(() => i.naturalWidth > 0)), 'den kommer seg gjennom alle stegene');
  await page.locator('#flowBack').click(); await shot('verkstedhamster-steg2'); await send();
  await send(); check(await ferdig(), 'og kan bestilles');
  const reidar = await page.locator('#openGreeting').getAttribute('href');
  await db`update hh.hamsters set active = false where id = 'provehamsteren'`;
  await g.goto('about:blank'); await g.goto(reidar); await g.locator('#grOpen').waitFor();
  check(await g.locator('.gr-hamster img').evaluate(i => /\/bilder\/hamstere\/prove\.webp$/.test(i.src) && i.decode().then(() => i.naturalWidth > 0)) && (await g.locator('.gr-hamster [data-stitch]').textContent()) === 'Din feil', 'hilsenen viser riktig hamster, også etter at den er tatt ut av butikken');
  await shot('verkstedhamster-hilsen', g);

  // Blir det mange i butikken, brytes rekka, og alle er fortsatt å få tak i
  await db`insert into hh.hamsters ${db(Array.from({ length: 11 }, (_, i) => ({ id: 'provefyll' + String.fromCharCode(97 + i), name: 'Prøve ' + (i + 1), image_path: 'hamstere/prove.webp', belly: db.json({ x: 50, y: 66, w: 36 }), sort: 300 + i })))}`;
  await page.goto(SIDE + 'index.html'); await page.waitForLoadState('load');
  const rekke = await page.evaluate(() => { const b = document.documentElement.clientWidth, p = [...document.querySelectorAll('#products .product')].map(e => e.getBoundingClientRect()); return { n: p.length, utenfor: p.filter(r => r.left < -1 || r.right > b + 1).length, smale: p.filter(r => r.width < 44 || r.height < 44).length }; });
  check(rekke.n >= 23 && !rekke.utenfor && !rekke.smale && await bredde(page) <= 0, rekke.n + ' hamstere får plass på rekka, uten sideveis rulling', JSON.stringify(rekke));
  await page.locator('#products').scrollIntoViewIfNeeded(); await page.locator('#products').screenshot(shots ? { path: path.join(shots, label + '-mange.png') } : {});
  await db`delete from hh.hamsters where id like 'provefyll%'`;

  // Bilder av hamstere som er laget
  for (const n of [1, 3, 24]) {
    await laget(n);
    await page.goto(SIDE + 'index.html');
    await page.locator('#laget').scrollIntoViewIfNeeded();
    const film2 = page.locator('#lagetFilm button');
    check(await page.locator('#laget').isVisible() && (n === 1 ? await page.locator('#lagetFilm').isHidden() : await film2.count() === n) && await bredde(page) <= 0, n === 1 ? 'ett bilde av en ekte hamster vises alene' : n + ' bilder av ekte hamstere vises, uten sideveis rulling');
    if (n === 3) {
      await film2.nth(1).click();
      const valgt = (await film2.nth(1).getAttribute('aria-label')).match(/nummer (\d+)/)[1];
      check(new RegExp('Nr\\. ' + valgt + '\\b').test(await tekst('#lagetStor')), 'å trykke på et bilde viser det stort, med nummeret');
      check(await page.locator('#laget b b, #lagetStor .pen b').count() === 0, 'navn på hamstere kan ikke smugle inn kode');
    }
    await shot('laget-' + n);
  }
  await laget(0);

  // Tekster endret i verkstedet
  await db`insert into hh.texts ${db([{ brand: 'frekk', key: 'topp.tittel1', value: 'Supermegalangtordher' }, { brand: 'frekk', key: 'hilsen.tittel', value: 'Den vil <i>snakke</i>.' }])}`;
  await page.goto(SIDE + 'index.html');
  check(/Supermegalangtordher/.test(await tekst('#heroTitle')) && await bredde(page) <= 0 && await page.evaluate(() => { const h = document.getElementById('heroTitle'); return [...h.children].every(e => e.scrollWidth <= h.clientWidth + 1); }), 'en lang overskrift fra verkstedet krymper i stedet for å renne ut');
  await shot('lang-overskrift');
  await g.goto('about:blank'); await g.goto(reidar); await g.locator('#grOpen').waitFor();
  check((await g.locator('.gr-title').textContent()) === 'Den vil <i>snakke</i>.', 'tekster på hilsensiden kan endres, og kan ikke smugle inn kode');
  await db`delete from hh.texts where brand = 'frekk'`;

  // ---------- Universell utforming ----------
  // Trykkflater: alt man trykker på i bestillingen og på saken, er minst 44 px høyt (lenker inne i en setning er unntatt)
  const smaa = p => p.evaluate(() => [...document.querySelectorAll('button, a.btn, input:not([type=radio]):not([type=file]):not([type=range]), textarea, summary, label.seg')].filter(e => {
    const r = e.getBoundingClientRect(); if (!r.width || e.closest('[inert], [hidden]') || getComputedStyle(e).visibility === 'hidden') return false;
    const iSetning = e.matches('.link') && e.closest('p, dd'); return !iSetning && r.height < 43.5;
  }).map(e => (e.id || e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().height)));
  const forSmaa = [];
  await page.goto(SIDE + 'index.html'); await page.evaluate(() => localStorage.clear()); await page.reload(); forSmaa.push(...await smaa(page));
  await fyllUt({}); forSmaa.push(...await smaa(page)); await page.locator('#flowBack').click(); forSmaa.push(...await smaa(page)); await page.locator('#flowBack').click(); forSmaa.push(...await smaa(page));
  await aapne(sak2); forSmaa.push(...await smaa(s));
  check(!forSmaa.length, 'alle trykkflater er minst 44 px høye', [...new Set(forSmaa)].join(', '));

  // 360 px er den smaleste telefonen vi lover
  for (const p of [page, s, g]) await p.setViewportSize({ width: 360, height: 640 });
  const brede = [];
  for (const [navn, p, url] of [['forsiden', page, SIDE + 'index.html'], ['saken', s, sakHref], ['hilsenen', g, href], ['adressen', g, SIDE + 'adresse.html#' + 'd'.repeat(32)]]) {
    await p.goto('about:blank'); await p.goto(url); await p.waitForLoadState('load'); await p.waitForTimeout(400);
    if (await bredde(p) > 0) brede.push(navn);
  }
  await fyllUt({ fra: 'Lillebror' });
  for (const n of [3, 2, 1]) {
    if (await page.evaluate(() => { const b = document.getElementById('flowBody'); return b.scrollWidth - b.clientWidth; }) > 0 || await bredde(page) > 0) brede.push('steg ' + n);
    if (n > 1) await page.locator('#flowBack').click();
  }
  check(!brede.length, 'ingenting går utenfor på 360 px', brede.join(', '));

  // Tastatur: hele veien fra toppen til steg 2 uten mus, med synlig fokus
  await page.goto(SIDE + 'index.html'); await page.evaluate(() => localStorage.clear()); await page.reload();
  await page.locator('#heroText').focus(); await page.keyboard.type('Hei'); await page.keyboard.press('Enter');
  check(await til(async () => page.locator('.fstep[data-step="2"]').isVisible()) && (await page.locator('#emb').inputValue()) === 'Hei', 'bestillingen kan startes med tastaturet');
  await page.locator('#emb').focus(); await page.keyboard.press('Tab');
  const ring = await page.evaluate(() => { const c = getComputedStyle(document.activeElement); return { hvem: document.activeElement.className, bredde: parseFloat(c.outlineWidth), stil: c.outlineStyle, skygge: c.boxShadow }; });
  check((ring.stil !== 'none' && ring.bredde >= 2) || ring.skygge !== 'none', 'fokus er synlig', JSON.stringify(ring));

  // Mindre bevegelse: hele hilsenen står der med en gang
  const [rolig, r] = await kontekst({ reducedMotion: 'reduce' });
  await r.goto(href); await r.locator('#grOpen').click(); await r.waitForTimeout(150);
  check(await r.evaluate(() => [...document.querySelectorAll('.gr-text span')].every(e => +getComputedStyle(e).opacity === 1)), 'med «mindre bevegelse» står hele hilsenen der med en gang');
  await rolig.close();

  check(!utenfra.size, 'ingen andre enn oss og adresseregisteret får vite hvem som er innom', [...utenfra].slice(0, 4).join(' | '));
  check(errors.length === 0, 'ingen JavaScript-feil, ingen brudd på sikkerhetsreglene, ingen filer som mangler', [...new Set(errors)].slice(0, 8).join(' | '));
  await browser.close();
}

/* Stillhet i så mange deler av et halvt minutt som du vil (0,1 s uten tall). */
function wav(deler) {
  const n = deler ? deler * 240000 : 800, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}

(async () => {
  const bare = process.env.HH_BARE;
  try {
    await klargjor();
    if (!bare || bare === 'mobil') await run('mobil', { ...devices['iPhone 13'] });
    if (!bare || bare === 'desktop') await run('desktop', { viewport: { width: 1280, height: 800 } });
  } catch (e) { failed++; console.error(e); }
  if (forrige) await rydd();
  await db.end();
  console.log(failed ? '\n' + failed + ' sjekk(er) feilet.' : '\nAlt i orden.');
  process.exit(failed ? 1 : 0);
})();
