/* Røyktest av den varme nettsiden i mobil- og desktopstørrelse: butikken, kvitteringen, hilsenen, adressesiden og «Følg bestillingen».
   Kjør:  node tools/lokal.mjs --port 4173   (nettsidene, API-et og en egen database, se toppen av filen)
          node tests/smoke.js [skjermbildemappe]
   HH_URL peker på en annen adresse, HH_KODE er koden i døra, og HH_BARE=mobil eller desktop kjører bare den ene.
   Prøvene lager ordentlige prøvebestillinger, så de skal aldri kjøres mot den ekte databasen. Krever Playwright. */
'use strict';
const { chromium, devices } = require('playwright');
const path = require('path');
const merke = require('./merke');

const arg = process.argv.slice(2), BASE = (arg.find(a => /^http/.test(a)) || process.env.HH_URL || 'http://localhost:4173').replace(/\/$/, '') + '/', KODE = process.env.HH_KODE || 'hamster';
const shots = arg.find(a => !/^http/.test(a)) || null;
let failed = 0;
const check = (ok, name, extra) => {
  if (!ok) failed++;
  console.log((ok ? '  ok   ' : '  FEIL ') + name + (extra ? '  → ' + extra : ''));
};
const til = async (fn, ms = 5000) => { for (const slutt = Date.now() + ms; Date.now() < slutt; await new Promise(r => setTimeout(r, 50))) if (await fn().catch(() => false)) return true; return false; };
const utenMyk = t => t.replace(/\u00ad/g, '');

async function run(label, contextOpts) {
  console.log('\n== ' + label + ' ==');
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  // Egen avsenderadresse per kjøring, så bremsen mot for mange bestillinger ikke slår inn når prøvene kjøres flere ganger.
  const ip = '10.' + [1, 2, 3].map(() => Math.floor(Math.random() * 250) + 1).join('.');
  const ctx = await browser.newContext({ ...contextOpts, extraHTTPHeaders: { 'x-test-ip': ip } });
  const page = await ctx.newPage();
  const errors = [];
  // Også brudd på Content-Security-Policy havner her. Unntakene er svarene prøvene selv ber om (ukjent lenke, for sent og lignende).
  const lytt = p => {
    p.on('pageerror', e => errors.push(e.message));
    p.on('console', m => {
      const t = m.text(), url = m.location().url;
      if (m.type() !== 'error' || /fonts\.g|ERR_/.test(t) || (/status of 4\d\d/.test(t) && /\/api\//.test(url))) return;
      errors.push(t + ' (' + url + ')');
    });
  };
  ctx.on('page', lytt); lytt(page);
  const shot = async name => { if (shots) await page.screenshot({ path: path.join(shots, label + '-' + name + '.png'), fullPage: name === 'forside' }); };

  // Adresseregisteret simuleres, så testen ikke er avhengig av nettet.
  await ctx.route('https://ws.geonorge.no/**', route => {
    const u = new URL(route.request().url());
    const zip = u.searchParams.get('postnummer');
    const adresser = zip
      ? ({ 5003: [{ adressetekst: 'Torget 1', postnummer: '5003', poststed: 'BERGEN' }], '0155': [{ adressetekst: 'Storgata 1', postnummer: '0155', poststed: 'OSLO' }] }[zip] || [])
      : /kirke/i.test(u.search) ? ['0155 OSLO', '5003 BERGEN', '9008 TROMSØ', '6413 MOLDE', '8006 BODØ'].map(s => ({ adressetekst: 'Kirkegata 1', postnummer: s.slice(0, 4), poststed: s.slice(5) }))
      : [{ adressetekst: 'Storgata 1', postnummer: '0155', poststed: 'OSLO' }, { adressetekst: 'Storgata 10', postnummer: '9008', poststed: 'TROMSØ' }];
    route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ adresser }) });
  });
  // Innholdet fra verkstedet. Med «verksted» kan prøvene late som eierne har endret noe, uten å røre databasen.
  let verksted = null; const hentet = [];
  await ctx.route('**/js/innhold.js*', async r => { hentet.push(r.request().url()); const s = await r.fetch(); await r.fulfill({ response: s, body: await s.text() + (verksted ? ';(' + verksted + ')(HH.innhold);' : '') }); });
  const bilder = r => r.fulfill({ path: path.join(__dirname, '../assets', r.request().url().match(/prove-(\w+)/)[1] + '.webp') });
  await ctx.route('**/bilder/prove-*.webp', bilder);
  const bredde = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  const hemmelig = () => page.locator('label:has(#revealNo)').click();      // avsenderen vil være hemmelig

  // Døra: siden er stengt til man har skrevet koden
  const lukket = await page.goto(BASE + 'index.html');
  // Døra svarer 200, så lenken får bilde og tekst når noen deler den. API-et svarer fortsatt 401.
  check(lukket.status() === 200 && await page.locator('#epost').isVisible() && await page.locator('#products').count() === 0 && (await page.request.get(BASE + 'api/innhold?side=varm')).status() === 401, 'uten kode vises bare døra');
  await page.locator('.dor summary').click(); await page.locator('#kode').fill(KODE); await page.keyboard.press('Enter');
  await page.locator('#products').waitFor();
  await page.evaluate(() => { localStorage.clear(); });
  await page.reload();
  await page.waitForLoadState('load');
  const forsiden = utenMyk(await page.locator('#site').innerText());
  check(/449 kr/.test(await page.locator('#heroFine').textContent()) && /449 kr/.test(await page.locator('#facts').textContent()) && /med/.test(await page.locator('#heroFine').textContent()), 'prisen er 449 kr, og alt er med');
  check(!/\b(249|387|308|79|59) kr/.test(forsiden), 'de gamle prisene er borte');
  check((forsiden.match(/ingen hamster sendes/gi) || []).length === 1, 'forsiden sier én gang at dette bare er på prøve');
  check(!/—|demo\b|i denne nettleseren/i.test(forsiden), 'ingen tankestrek og ikke noe demo-snakk');
  const nokler = await page.evaluate(() => [...document.querySelectorAll('[data-tekst]')].map(e => [e.dataset.tekst, e.children.length, e.textContent.trim().length]));
  check(nokler.length >= 15 && nokler.length <= 36 && new Set(nokler.map(n => n[0])).size === nokler.length && nokler.every(n => /^[a-z0-9.-]+$/.test(n[0]) && !n[1] && n[2]), nokler.length + ' tekster kan endres i verkstedet');

  // Bilder: bla gjennom hele siden slik at også lazy-bilder lastes.
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 400) { window.scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 40)); }
    window.scrollTo(0, 0);
    await Promise.all([...document.querySelectorAll('#site img')].map(i => i.decode().catch(() => {})));   // de i bestillingen lastes først når den åpnes
  });
  const imgs = await page.evaluate(() => [...document.querySelectorAll('#site img')].map(i => ({ src: i.currentSrc.split('/').pop(), ok: i.complete && i.naturalWidth > 0 })));
  check(imgs.length >= 6 && imgs.every(i => i.ok), 'alle bilder på forsiden lastes (' + imgs.length + ')', imgs.filter(i => !i.ok).map(i => i.src).join(', '));
  check(await page.locator('#products .product').count() === 12, 'tolv hamstere i produktlisten');
  const naar = (await page.locator('#naarDato').textContent()).match(/senest (\S+dag \d+\. [a-z]+)\.$/);
  check(/12 cm/.test(await page.locator('#facts').textContent()) && naar && (await page.locator('#facts').textContent()).includes('Sendes senest ' + naar[1]), 'størrelse og siste dag for sending vises på forsiden', naar && naar[1]);
  check(/Hvem står bak\?/.test(forsiden) && /Navn, adresse og e-post kommer her før vi åpner/.test(forsiden) && !/hei@heklahamster/.test(forsiden), 'uten firma sier siden det som det er, og ber ingen skrive til en adresse som ikke virker');
  check((await page.locator('#sporBilde [data-stitch]').textContent()) === 'Bare spør' && await page.title() === 'Noen fortjener å bli tenkt på | Heklahamster.no', 'en hamster tar imot spørsmålene');
  check(/ikke en leke/.test(await page.locator('#facts').textContent()), 'forsiden sier at hamsteren er pynt, ikke leke');
  check(/Tjukkhamsteren/.test((await page.locator('#products').innerText()).replace(/\u00ad/g, '')), 'Tjukkhamsteren har nytt navn');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  check(overflow <= 0, 'ingen sidelengs rulling på forsiden', overflow + 'px');
  await shot('forside');

  // Toppen: skriv rett på hamsteren
  await page.locator('#heroText').fill('Dette er altfor lang tekst til en hamster');
  const ht = await page.locator('#heroText').inputValue();
  check(ht.length === 20 && (await page.locator('#heroCut [data-stitch]').textContent()) === ht, 'teksten i toppen havner på hamsteren og stopper på 20 tegn');
  check(/lappen full/.test(await page.locator('#heroHint').innerText()), 'er lappen full, sier siden fra');
  await page.locator('#heroText').fill('Klem 🐹');
  check((await page.locator('#heroText').inputValue()) === 'Klem ' && /Nålen kan bokstaver/.test(await page.locator('#heroHint').innerText()), 'emoji kan ikke broderes, og siden sier hvorfor');
  await page.locator('#heroText').fill(ht);
  await page.locator('[data-hero="bust"]').click();
  await page.waitForFunction(() => /bust/.test(document.querySelector('#heroCut img').src), null, { timeout: 1500 });
  await page.waitForTimeout(600);
  await page.locator('#heroGo').click();
  check((await page.locator('#emb').inputValue()) === ht && /Buste/.test(await page.locator('#preview').innerText()), 'knappen i toppen går rett til steg 2 med tekst og hamster på plass');
  await page.locator('#flowClose').click();

  // Tilbakeknappen lukker hilsenen som er åpnet fra forsiden, og kunden er fortsatt på siden
  await page.locator('#seHilsen').click(); await page.locator('#grOpen').click();
  check(await page.locator('#grOpened h1').textContent() === 'Hilsenen til deg', 'den åpne hilsenen har en overskrift for skjermlesere');
  await page.goBack();
  check(await til(async () => !(await page.locator('#grView').isVisible())) && await page.locator('#products').count() === 1, 'Tilbake lukker hilsenen på forsiden, og ikke hele siden');
  await page.locator('#seHilsen').click(); await page.locator('#grViewClose').click();
  check(await til(() => page.evaluate(() => !(history.state && history.state.hhVis))) && !(await page.locator('#grView').isVisible()), '✕ rydder opp etter seg i historikken');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

  // Den røde tråden syr seg frem når man ruller
  await page.evaluate(() => { window.synlig = () => [...document.querySelectorAll('.traad')].filter(t => t.offsetParent)[1]; });
  const klipp = () => page.evaluate(() => getComputedStyle(synlig()).clipPath);
  // Rullestyrte animasjoner oppdateres i neste bilde, også rett etter at bestillingen er lukket. Derfor venter vi på begge tilstandene: først usydd, så sydd.
  const usydd = await til(async () => /100%/.test(await klipp()), 3000);
  await page.evaluate(() => synlig().scrollIntoView({ block: 'start', behavior: 'instant' }));
  const sydd = await til(async () => !/100%/.test(await klipp()), 3000);
  check(usydd && sydd, 'den røde tråden syr seg frem når man ruller', usydd + ' ' + sydd);
  check(/arbeidslivet/.test(await page.locator('#folkene').innerText()), 'forsiden forteller om menneskene bak');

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
  await page.evaluate(async () => { const b = document.getElementById('flowBody'); for (let y = 0; y < b.scrollHeight; y += 300) { b.scrollTop = y; await new Promise(r => setTimeout(r, 40)); } b.scrollTop = 0; });
  const pickImgs = await til(() => page.evaluate(() => [...document.querySelectorAll('#pick img')].every(i => i.complete && i.naturalWidth > 0)));
  check(pickImgs, 'alle hamsterbildene i steg 1 lastes');
  await shot('steg1');
  await page.locator('#pick [data-pick="skjev"]').click();
  await page.locator('.fstep[data-step="2"]').waitFor({ timeout: 1500 }).catch(() => {});   // View Transitions bytter etter neste bilde
  check(await page.locator('.fstep[data-step="2"]').isVisible(), 'ett trykk på hamster → steg 2');
  // 3D-visningen tar over forhåndsvisningen når den er lastet. Lås til bilde mens broderingen testes.
  const has3d = await page.locator('#preview [data-pv="foto"]').count() > 0;
  if (has3d) await page.locator('#preview [data-pv="foto"]').click();

  // Steg 2: brodering maks 20 tegn, vises i forhåndsvisningen
  check(!/\d+ kr/.test(await page.locator('#embPrice').textContent()), 'ordene koster ikke ekstra, så det står ingen pris ved feltet', await page.locator('#embPrice').textContent());
  await page.locator('#emb').fill('');
  await page.locator('#emb').pressSequentially('Dette er altfor lang tekst til en hamster');
  const emb = await page.locator('#emb').inputValue();
  check([...emb].length === 20, 'brodering kuttes på 20 tegn', JSON.stringify(emb));
  check((await page.locator('#preview [data-stitch]').textContent()) === emb, 'broderingen vises på hamsteren');
  check((await page.locator('#embCount').textContent()) === '20/20', 'tegntelleren viser 20/20');
  await page.locator('#emb').fill('🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹🐹');
  check((await page.locator('#emb').inputValue()) === '' && (await page.locator('#embCount').textContent()) === '0/20' && /Nålen kan bokstaver/.test(await page.locator('#embLang').innerText()), 'emoji hører hjemme i hilsenen, og det sier feltet');
  check((await page.locator('#embChips .chip').first().getAttribute('data-chip')) === 'Tenker på deg', 'det første forslaget passer til alle');
  await page.locator('#embChips [data-chip="Glad i deg"]').click();
  check((await page.locator('#emb').inputValue()) === 'Glad i deg', 'forslag fyller inn brodering');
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
      check(await page.locator('#preview .pv3d').isVisible() && !(await page.locator('#preview .hamster').isVisible()), '«Se rundt» bytter til 3D-visning');
      check((await page.locator('#preview .stitch3d').textContent()) === 'Glad i deg', 'broderingen følger med over på 3D-modellen');
      await shot('steg2-3d');
    }
    await page.locator('#preview [data-pv="foto"]').click();
  } else { console.log('  (3D ikke testet: WebGL er ikke tilgjengelig i denne nettleseren)'); }

  // Hilsentyper
  // På mobil står bildet fast mens ordene skrives, og slipper når man ruller videre. Det skjer i neste bilde.
  await page.locator('#gtLyd').scrollIntoViewIfNeeded();
  await page.waitForFunction(() => { const r = document.getElementById('gtLyd').getBoundingClientRect(); return !!document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2).closest('#greetSeg'); }, null, { timeout: 1500 });
  await page.locator('#gtLyd').check({ force: true });
  check(await page.locator('#panelLyd').isVisible() && !(await page.locator('#panelTekst').isVisible()), 'lydhilsen viser opplasting');
  check(/Den kan åpnes i ett år\./.test(await page.locator('.field-om').first().innerText()), 'den som lager hilsenen, får vite hvor lenge den ligger der');
  await page.locator('#flowNext').click();
  check(await page.locator('#mediaErr').isVisible(), 'lyd uten fil stoppes med feilmelding');
  await page.locator('#audioFile').setInputFiles({ name: 'notat.txt', mimeType: 'text/plain', buffer: Buffer.from('hei') });
  check(/ikke en lydfil/.test(await page.locator('#mediaErr').textContent()), 'feil filtype avvises');
  await page.locator('#audioFile').setInputFiles({ name: 'tom.wav', mimeType: 'audio/wav', buffer: Buffer.alloc(0) });
  check(/Filen er tom/.test(await page.locator('#mediaErr').textContent()), 'tom fil avvises');
  await page.locator('#audioFile').setInputFiles({ name: 'hilsen.wav', mimeType: 'audio/wav', buffer: wav() });
  check(await page.locator('#audioPreview audio').isVisible(), 'lydfil kan lastes opp og spilles av');
  await page.locator('#gtVideo').check({ force: true });
  check(await page.locator('#panelVideo').isVisible(), 'videohilsen viser opplasting');
  await page.locator('#gtTekst').check({ force: true });
  await page.locator('#greetText').fill('Jeg så denne og tenkte på deg. Beklager.');

  // Avsender: ingenting er valgt på forhånd
  await page.locator('#flowNext').click();
  check(await page.locator('#revealErr').isVisible() && !(await page.locator('#revealYes').isChecked()) && !(await page.locator('#revealNo').isChecked()) && await page.locator('.fstep[data-step="2"]').isVisible(), 'kunden må selv velge om avsenderen skal være hemmelig');
  const viVet = async () => await page.locator('#viVet').isVisible() && /Vi vet hvem du er.*støtt eller krenket, kan de ta kontakt med oss/.test(await page.locator('#viVet').innerText());
  await hemmelig();
  check(await viVet() && /men ikke hvem/.test(await page.locator('#revealHelp').innerText()), 'den som vil være hemmelig, får vite at vi vet hvem de er, og at mottakeren kan ta kontakt');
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
  await page.locator('#flowNext').click();
  check(await page.locator('#toNameErr').isVisible() && await page.locator('.fstep[data-step="3"]').isVisible(), 'tom adresse stopper betaling');
  await page.locator('#toName').fill('Ola Nordmann');
  await page.locator('#toAddress').pressSequentially('Kirke');
  check(await til(() => page.locator('#toAddressSuggest .suggest-tips').isVisible()) && await page.locator('#toAddressSuggest [role=option]').count() === 5, 'er det mange treff, får kunden et råd under listen');
  await page.locator('#toAddress').fill(''); await page.locator('#toAddress').pressSequentially('Storg');
  await page.locator('#toAddressSuggest li').first().waitFor();
  check(await til(async () => await page.locator('#toAddressSuggest li').count() === 2), 'adresseforslag vises mens man skriver');
  await page.locator('#toAddressSuggest li').first().click();
  check((await page.locator('#toAddress').inputValue()) === 'Storgata 1' && (await page.locator('#toZip').inputValue()) === '0155' && (await page.locator('#toCity').inputValue()) === 'Oslo',
    'valgt forslag fyller ut adresse, postnummer og sted');
  await page.locator('#toZip').fill('9999');
  check(await til(async () => (await page.locator('#toZipErr').innerText()) === 'Vi finner ikke 9999. Stemmer det?') && (await page.locator('#toZip').getAttribute('aria-invalid')) !== 'true', 'et ukjent postnummer gir et spørsmål, ikke en stopp');
  await page.locator('#toZip').fill('');
  await page.locator('#toZip').pressSequentially('01x55');
  check((await page.locator('#toZip').inputValue()) === '0155' && !(await page.locator('#toZipErr').isVisible()), 'postnummer tar bare sifre');
  // Kjøperen skriver alltid navnet sitt, og bare vi får se det
  check(/Skriv navnet ditt\. Bare vi får se det/.test(await page.locator('#buyerNameErr').innerText()) && /Bare vi får se det\. Mottakeren får se «Tante Bjørg»\./.test(await page.locator('#buyerNameHelp').innerText()), 'kjøperen må skrive navnet sitt, og får vite hvem som ser det');
  check(await page.locator('#buyerName').getAttribute('autocomplete') === 'name' && await page.locator('#senderName').getAttribute('autocomplete') === 'nickname', 'nettleseren foreslår det fulle navnet bare der det er for oss');
  await page.locator('#buyerName').fill(' Kari '); await page.locator('#flowNext').click();
  check(/Skriv både fornavn og etternavn/.test(await page.locator('#buyerNameErr').innerText()) && await page.locator('.fstep[data-step="3"]').isVisible(), 'bare fornavnet er ikke nok');
  await page.locator('#buyerName').fill('Kari Kjøpersen'); check(await page.locator('#buyerNameErr').isHidden(), 'beskjeden er borte når navnet er skrevet');
  await page.locator('#email').fill('kari@example'); await page.locator('#flowNext').click();
  check(/Det mangler noe i e-postadressen/.test(await page.locator('#emailErr').innerText()), 'en halv e-postadresse får en presis beskjed');
  await page.locator('#email').fill('kari@example.com');
  // Det som bestilles, står også rett over knappen
  const linje = await page.locator('#barSum').boundingBox(), knapp = await page.locator('#flowNext').boundingBox();
  check(/«Glad i deg» på magen, fra Tante Bjørg\.\s*449 kr, alt er med\./.test(await page.locator('#barSum').innerText()) && linje.y + linje.height <= knapp.y + knapp.height + 1, 'ordene, avsenderen og prisen står ved knappen');
  const sum = (await page.locator('#summary').innerText()).replace(/\u00ad/g, '');
  check(/Skjevehamsteren/.test(sum) && /Glad i deg/.test(sum) && /Tante Bjørg/.test(sum) && /449 kr/.test(sum), 'oppsummeringen viser valgene');
  check(/Å betale\s*449 kr/.test(sum) && /Alt er med/.test(sum) && (sum.match(/\d+ kr/g) || []).length === 1, 'å betale 449 kr, uten tillegg');
  check(/Du har 14 dagers angrerett, og vi betaler returen/.test(sum) && !/ingen angrerett/.test(sum) && /sendt senest \S+dag \d+\. [a-z]+\./.test(sum), 'et av forslagene våre tar ikke angreretten');
  await shot('steg3');

  // Tilbake: ingenting forsvinner
  await page.locator('#flowBack').click();
  check((await page.locator('#emb').inputValue()) === 'Glad i deg' && (await page.locator('#senderName').inputValue()) === 'Tante Bjørg'
    && (await page.locator('#greetText').inputValue()).startsWith('Jeg så'), 'tilbake til steg 2 beholder alt');
  await page.locator('#flowBack').click();
  check((await page.locator('#pick [data-pick="skjev"]').getAttribute('aria-pressed')) === 'true', 'tilbake til steg 1 husker valgt hamster');
  await page.locator('#flowNext').click();
  await page.locator('#flowNext').click();
  check((await page.locator('#toAddress').inputValue()) === 'Storgata 1' && (await page.locator('#email').inputValue()) === 'kari@example.com' && (await page.locator('#buyerName').inputValue()) === 'Kari Kjøpersen', 'steg 3 beholder adressen, navnet og e-posten');

  // Lukk + last siden på nytt: kladden overlever
  await page.locator('#flowClose').click();
  await page.reload();
  check(await page.locator('#resume').isVisible(), '«Fortsett»-knapp vises etter ny innlasting');
  await page.locator('#resume').click();
  check((await page.locator('#toName').inputValue()) === 'Ola Nordmann', 'kladden overlever ny innlasting');

  // Bestill (prøve)
  check(/prøvebestilling/i.test(await page.locator('#flowNext').textContent()) && /Ingen penger trekkes/.test(await page.locator('#payNote').textContent()), 'knappen og teksten over sier at det er en prøvebestilling');
  await page.locator('#flowNext').click();
  await page.locator('.done-title').waitFor();
  check(/Ingen penger er trukket/.test(await page.locator('#done').innerText()), 'bekreftelsen sier tydelig at ingenting er betalt');
  check(!/Kjøpersen/.test(await page.locator('#done').innerText() + await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))), 'navnet til kjøperen står ikke på kvitteringen, og blir ikke liggende i nettleseren');
  const qrDark = await page.evaluate(() => {
    const c = document.getElementById('qrCanvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let dark = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 80) dark++; return dark / (d.length / 4);
  });
  check(qrDark > 0.2 && qrDark < 0.7, 'QR-koden er tegnet', qrDark.toFixed(2));
  const href = await page.locator('#openGreeting').getAttribute('href');
  check(/hilsen\.html#[0-9a-f]{32}$/.test(href), 'hilsenlenken har 128-bits tilfeldig nøkkel');
  const kvitt = await page.locator('.kvitt').innerText(), folg = await page.locator('#followOrder').getAttribute('href');
  check(/TEST-\d+/.test(kvitt) && /senest \S+ \d+\. \S+/.test(kvitt) && /449 kr/.test(kvitt), 'kvitteringen har nummer, dato og pris', kvitt.replace(/\s+/g, ' '));
  check(/bestilling\.html#[0-9a-f]{32}$/.test(folg) && folg.split('#')[1] !== href.split('#')[1], 'lenken til «Følg bestillingen» har sin egen nøkkel');
  await shot('ferdig');
  await page.reload();
  check(await til(() => page.locator('.done-title').isVisible()) && (await page.locator('#followOrder').getAttribute('href')) === folg, 'kvitteringen er der fortsatt når siden lastes på nytt');

  // Se som mottaker (i butikken)
  await page.locator('#openGreeting').click();
  await page.locator('#grOpen').click();
  check(await page.locator('#grViewBody #grReport').count() === 0, 'avsenderen kan ikke melde fra om sin egen hilsen');
  check(/Jeg så denne/.test(await page.locator('#grViewBody .gr-text').innerText()), 'mottakervisning viser teksthilsenen');
  await page.locator('#grWhoBtn').click();
  check(/tante bjørg/i.test(await page.locator("#grWho").innerText()), 'avsender avsløres når kunden har valgt det');
  await shot('mottaker-i-butikk');
  await page.locator('#grViewClose').click();

  // Den ekte hilsensiden (QR-lenken), åpnet av en som ikke har koden til nettsiden
  const gjest = await browser.newContext({ ...contextOpts, extraHTTPHeaders: { 'x-test-ip': ip } });
  gjest.on('page', lytt);
  await gjest.route('**/bilder/prove-*.webp', bilder);
  await gjest.route('https://ws.geonorge.no/**', r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"adresser":[]}' }));
  const g = await gjest.newPage();
  await g.goto(href);
  await g.locator('#grOpen').waitFor();
  check(!/Jeg så denne/.test(await g.locator('#greetingRoot').innerText()), 'hilsenen er lukket til man åpner den');
  await g.locator('#grOpen').click();
  check(await g.locator('.gr-hamster img').evaluate(i => i.complete && i.naturalWidth > 0), 'hilsen.html viser hamsterbildet');
  check((await g.locator('.gr-hamster [data-stitch]').textContent()) === 'Glad i deg', 'hilsen.html viser broderingen');
  check(/Hilsenen kan åpnes i ett år etter at hamsteren ble sendt\./.test(await g.locator('.gr-slutt').innerText()), 'mottakeren får vite hvor lenge hilsenen ligger der');
  const html = await g.content();
  check(!/Storgata|kari@example\.com|Ola Nordmann/.test(html), 'hilsen.html inneholder ikke adresse eller kjøpers e-post');
  check(await g.locator('meta[name="robots"]').getAttribute('content') === 'noindex,nofollow,noarchive', 'hilsen.html er merket noindex');
  check(await bredde(g) <= 0, 'ingen sidelengs rulling på hilsensiden');
  if (shots) await g.screenshot({ path: path.join(shots, label + '-hilsen.png') });
  check(await g.locator('.gr-report summary').isVisible() && /støtt eller krenket\? Ta kontakt med oss/.test(await g.locator('.gr-report summary').innerText()), 'mottakeren ser at de kan ta kontakt hvis de er støtt eller krenket');
  check(await g.locator('a[href="personvern.html"]').isVisible(), 'mottakeren finner hvordan vi tar vare på opplysninger om dem');
  await g.locator('.gr-report summary').click();
  check(/Vi vet hvem som har sendt/.test(await g.locator('#grReportForm').innerText()) && await g.locator('#grReportForm a').count() === 0, 'og at vi vet hvem avsenderen er, uten en e-postadresse som ikke finnes');
  check(JSON.stringify(await g.evaluate(() => ['', 'hei@eksempel.no', '"><img src=x>@a.no'].map(e => { HH.config.company = { epost: e }; return HH.contactLine(); }))) === JSON.stringify(['', ' Du kan også skrive til <span data-firma="epost"><a href="mailto:hei@eksempel.no">hei@eksempel.no</a></span>.', '']), 'e-postadressen vår kommer med når den er lagt inn');
  await g.locator('#grGrunn').fill('Prøve fra testen');
  await g.locator('#grReport').click();
  check(await til(async () => /Takk/.test(await g.locator('#grReportStatus').innerText())), '«Meld fra» gir tilbakemelding');
  // Uten nett: siden sier det som det er, og prøver igjen når man trykker
  await g.route('**/api/hilsen', r => r.abort());
  await g.reload();
  check(await til(async () => /får ikke kontakt/.test(await g.locator('#greetingRoot').innerText())), 'uten nett sier hilsensiden fra');
  await g.unroute('**/api/hilsen');
  await g.locator('[data-igjen]').click();
  check(await til(() => g.locator('#grOpen').isVisible()), '«Prøv igjen» henter hilsenen');
  await g.goto(BASE + 'hilsen.html#' + 'a'.repeat(32));
  await g.reload();
  check(await til(async () => /ingen hilsen/i.test(await g.locator('#greetingRoot').innerText())), 'ukjent nøkkel gir «finnes ikke», ikke innhold');

  // «Følg bestillingen»: heller ikke her trengs koden
  await g.goto(folg);
  await g.locator('.min').waitFor();
  const min = await g.locator('#minRoot').innerText();
  check(/TEST-\d+/.test(min) && /Vi har fått bestillingen/.test(min) && await g.locator('.min-steg li').count() === 4 && await g.locator('.min-steg .er-naa').count() === 1, 'bestillingen viser hvor langt hamsteren er kommet');
  check(!/kari@example\.com|Jeg så denne/.test(await g.content()), 'e-posten og hilsenen vises ikke på bestillingssiden');
  check(await bredde(g) <= 0, 'ingen sidelengs rulling på bestillingssiden');
  if (shots) await g.screenshot({ path: path.join(shots, label + '-bestilling.png'), fullPage: true });
  await g.locator('[data-aapne="ordSkjema"]').click();
  check(/Angrerett\s*14 dager fra pakken er kommet frem\. Vi betaler returen/.test(min) && /Skriver du dine egne ord, har du ikke angrerett lenger/.test(await g.locator('#ordAngre').innerText()), 'kjøperen ser at de har angrerett, og hva som tar den bort');
  await g.locator('#emb').fill('');
  await g.locator('#ordSkjema [type=submit]').click();
  check(await g.locator('#embErr').isVisible(), 'tomme ord stoppes');
  await g.locator('#emb').pressSequentially('Dette er altfor lang tekst til en hamster');
  check((await g.locator('#emb').inputValue()).length === 20 && (await g.locator('#ordLapp').textContent()) === await g.locator('#emb').inputValue(), 'ordene stopper på 20 tegn og sys på lappen mens man skriver');
  await g.locator('#emb').fill('Savner deg ❤️🐹');
  check((await g.locator('#emb').inputValue()).trim() === 'Savner deg' && /Nålen kan bokstaver/.test(await g.locator('#embHint').innerText()), 'emoji tas bort også når ordene endres');
  await g.locator('#emb').fill('Savner deg');
  await g.locator('#ordSkjema [type=submit]').click();
  check(await til(async () => /står det «Savner deg»/.test(await g.locator('#beskjed').innerText())) && (await g.locator('#minRamme [data-stitch]').textContent()) === 'Savner deg' && await g.locator('#beskjed').evaluate(b => b === document.activeElement), 'kjøperen kan endre ordene, og skjermlesere får vite det');
  check(/Det er dine egne ord, så angreretten gjelder ikke lenger\./.test(await g.locator('#beskjed').innerText()) && /Angrerett\s*Nei, siden ordene er dine egne/.test(await g.locator('.min-lapp').innerText()) && await g.locator('#ordAngre').count() === 0, 'med egne ord er angreretten borte, og siden sier det');
  await g.locator('[data-aapne="adrSkjema"]').click();
  const lappen = (await g.locator('.min-lapp').innerText()).replace(/\s+/g, ' '), gate = await g.locator('#mAddress').inputValue();
  check(gate.length > 3 && lappen.includes(gate), 'kjøperen ser adressen de skrev, og kan rette den', gate);
  await g.locator('#mAddress').fill(''); await g.locator('#mZip').fill('');
  await g.locator('#adrSkjema [type=submit]').click();
  check(await g.locator('#mAddressErr').isVisible() && await g.locator('#mZipErr').isVisible(), 'tom adresse stoppes');
  await g.locator('#mAddress').fill('Nyveien 3'); await g.locator('#mZip').fill('5003'); await g.locator('#mCity').fill('Bergen');
  check(await til(async () => /Vi finner ikke 5003/.test(await g.locator('#mZipErr').innerText())), 'også her spør vi bare når postnummeret er ukjent');
  await g.locator('#adrSkjema [type=submit]').click();
  check(await til(async () => /Nyveien 3, 5003 Bergen/.test(await g.locator('#beskjed').innerText())), 'kjøperen kan rette adressen');
  // Stegene lengre fremme: verkstedet flytter dem, så her endres bare svaret
  let steg = null;
  await gjest.route('**/api/min', async r => { const s = await r.fetch(), j = await s.json(); if (steg) steg(j); await r.fulfill({ response: s, json: j }); });
  const vis = async f => { steg = f; await g.reload(); await g.locator('.min').waitFor(); return g.locator('#minRoot').innerText(); };
  const naa = new Date().toISOString();
  let t = await vis(o => { o.steg = 'hekle'; o.gjort = { sjekk: naa }; o.kanEndreOrd = false; });
  check(/Nå lages den/.test(t) && await g.locator('.er-gjort').count() === 1 && await g.locator('[data-aapne="ordSkjema"]').count() === 0 && await g.locator('[data-aapne="adrSkjema"]').count() === 1, 'når vi broderer kan ordene ikke endres lenger, men adressen kan');
  t = await vis(o => { o.steg = 'sendt'; o.gjort = { sjekk: naa, hekle: naa, pakke: naa, sende: naa }; o.sporing = 'AB 12&3"'; o.dittBilde = '/bilder/prove-stripe.webp'; o.kanEndreOrd = o.kanEndreAdresse = o.kanAvbestille = false; });
  check(/på vei til Ola/.test(t) && (await g.locator('.min-topp a').getAttribute('href')).endsWith('/sporing/AB%2012%263%22') && await g.locator('#endre').count() === 0, 'sendt: lenke til sporing, og ingenting å endre');
  check(await til(() => g.locator('#minRamme img').evaluate(i => i.naturalWidth > 0 && /prove-stripe/.test(i.src))) && /bare én av den/.test(t), 'kjøperen ser bildet av akkurat sin hamster');
  t = await vis(o => { o.steg = 'sjekk'; o.brodering = ''; o.kanEndreOrd = false; o.prove = false; o.frist = '2020-01-01'; });
  check(await g.locator('.min-steg li').count() === 4 && /på etterskudd/.test(t), 'uten ord er det fire steg, og går fristen ut sier vi fra');
  t = await vis(o => { o.brodering = ''; o.kanEndreOrd = true; o.hilsen = 'lyd'; });
  check(/Skriv ord på magen/.test(t) && !/Endre ordene/.test(t) && /Hilsen\s*Lyd/.test(t), 'er magen tom, kan kjøperen skrive ord på den etterpå');
  t = await vis(o => { o.brodering = ''; o.ordSlettet = o.hilsenSlettet = true; o.steg = 'sendt'; o.kanEndreOrd = o.kanEndreAdresse = o.kanAvbestille = false; });
  check(/På magen\s*Slettet/.test(t) && !/Angrerett/.test(t), 'når ordene er slettet, står det det');
  t = await vis(o => { o.prove = true; o.frist = '2027-01-05'; });
  check(/En ekte bestilling ville blitt sendt senest tirsdag 5\. januar/.test(t) && /ingen hamster sendes/.test(t), 'en prøvebestilling lover ikke at noe blir sendt');
  steg = null;
  await g.route('**/api/min', r => r.abort()); await g.reload();
  check(await til(async () => /får ikke kontakt/.test(await g.locator('#minRoot').innerText())), 'uten nett sier bestillingssiden fra');
  await g.unroute('**/api/min'); await g.locator('[data-igjen]').click();
  check(await til(() => g.locator('.min').isVisible()), '«Prøv igjen» henter bestillingen');
  // Avbestille: må bekreftes, og hilsenen slutter å virke
  await g.locator('[data-aapne="avbSkjema"]').click();
  check(/kan ikke gjøres om/.test(await g.locator('#avbSkjema').innerText()) && await g.locator('#avbSkjema [data-lukk]').evaluate(b => b === document.activeElement), 'avbestilling må bekreftes, og «Nei» er valgt først');
  await g.locator('#avbSkjema [type=submit]').click();
  check(await til(async () => /Den er avbestilt/.test(await g.locator('h1').innerText())) && await g.locator('h1').evaluate(h => h === document.activeElement) && await g.locator('#endre').count() === 0, 'kjøperen kan avbestille');
  await g.goto(href); await g.reload();
  check(await til(async () => /ingen hilsen/i.test(await g.locator('#greetingRoot').innerText())), 'hilsenen til en avbestilt hamster kan ikke åpnes');
  await g.goto(BASE + 'bestilling.html#' + 'b'.repeat(32)); await g.reload();
  check(await til(async () => /virker ikke/.test(await g.locator('h1').innerText())), 'ukjent bestillingslenke sier fra');

  // Ny bestilling: anonym + standardtekst, kladden er tømt
  await page.locator('#oneMore').click();
  check(await page.locator('.fstep[data-step="1"]').isVisible(), '«Send en til» starter på nytt');
  await page.locator('#pick [data-pick="lang"]').click();
  await page.locator('.fstep[data-step="2"]').waitFor({ timeout: 1500 });
  check((await page.locator('#emb').inputValue()) === '' && !(await page.locator('#revealNo').isChecked()) && !(await page.locator('#revealYes').isChecked()), 'ny bestilling starter blank');
  await hemmelig();
  await page.locator('#flowNext').click();   // uten brodering
  check(/ingenting på magen ennå/.test(await page.locator('#embErr').innerText()) && await page.locator('.fstep[data-step="2"]').isVisible() && await page.evaluate(() => {
    const f = document.getElementById('embErr').getBoundingClientRect(), b = document.getElementById('flowBar').getBoundingClientRect(); return document.activeElement.id === 'emb' && f.bottom <= b.top + 1;
  }), 'tom mage: første trykk sier fra, og beskjeden synes over knappene');
  await shot('tom-mage');
  await page.locator('#emb').fill('Hei'); await page.locator('#emb').fill('');
  await page.locator('#flowNext').click();
  check(await page.locator('#embErr').isVisible(), 'har kunden vært innom med noen ord, spør vi på nytt');
  await page.locator('#flowNext').click();   // neste trykk: ja, den skal være tom
  check((await page.locator('#toName').inputValue()) === '', 'forrige mottaker er ikke lagret videre');
  check(/Ord på magen\s*Ingen/.test(await page.locator('#summary').innerText()) && /Å betale\s*449 kr/.test(await page.locator('#summary').innerText()), 'uten ord på magen koster den det samme');
  check(/14 dagers angrerett/.test(await page.locator('#summary').innerText()), 'uten brodering opplyses det om angrerett');
  await page.locator('#flowBack').click(); await page.locator('#emb').fill('Vårt eget ord'); await page.locator('#flowNext').click();
  check(/ingen angrerett, siden hamsteren er laget med dine egne ord/.test(await page.locator('#summary').innerText()), 'med egne ord opplyses det om at angreretten faller bort');
  await page.locator('#flowBack').click(); await page.locator('#emb').fill(''); await page.locator('#flowNext').click(); if (await page.locator('.fstep[data-step="2"]').isVisible()) await page.locator('#flowNext').click();
  await page.locator('#toName').fill('Per Hansen');
  await page.locator('#toZip').pressSequentially('5003');
  await page.waitForFunction(() => document.getElementById('toCity').value === 'Bergen', null, { timeout: 5000 }).catch(() => {});
  check((await page.locator('#toCity').inputValue()) === 'Bergen', 'poststed fylles ut fra postnummer');
  // Avsender har ikke adressen: spør mottakeren
  await page.locator('#addrAsk').check({ force: true });
  check(await page.locator('#toPhone').isVisible() && !(await page.locator('#toAddress').isVisible()), '«Spør mottakeren» bytter adressefelt mot mobilnummer');
  check(/Bare vi får se det\.$/.test((await page.locator('#buyerNameHelp').innerText()).trim()) && !(await page.locator('#buyerName').inputValue()), 'er avsenderen hemmelig, sier feltet bare at det er for oss');
  await page.locator('#buyerName').fill('Kari Kjøpersen'); await page.locator('#email').fill('a@b.no');
  await page.locator('#toPhone').fill('123');
  await page.locator('#flowNext').click();
  check(/ikke et mobilnummer/.test(await page.locator('#toPhoneErr').innerText()), 'ugyldig mobilnummer stoppes, og beskjeden sier hvorfor');
  check(/Ingen ord på magen, fra en hemmelig avsender/.test(await page.locator('#barSum').innerText()), 'linjen over knappen sier fra når magen er tom');
  await page.locator('#toPhone').fill('+47 912 34 567');
  await page.locator('#flowNext').click();
  await page.locator('#addrLink').waitFor();
  const addrHref = await page.locator('#addrLink').inputValue(), folg2 = await page.locator('#followOrder').getAttribute('href');
  check(/SMS til 912 34 567/.test(await page.locator('.ask-note').innerText()) && /etter at Per har svart/.test(await page.locator('.kvitt').innerText()), 'kvitteringen sier at vi spør mottakeren på SMS');
  check(/adresse\.html#[0-9a-f]{32}$/.test(addrHref), 'mottakeren får en egen, tilfeldig adresselenke');
  if (label === 'desktop') {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.locator('[data-kopier="addrLink"]').click();
    check(await til(async () => (await page.evaluate(() => navigator.clipboard.readText())) === addrHref), 'lenken kan kopieres');
  }
  await g.goto(folg2); await g.reload(); await g.locator('.min').waitFor();
  check(/Vi venter på adressen/.test(await g.locator('h1').innerText()) && (await g.locator('#addrLink').inputValue()) === addrHref, 'mens vi venter kan kjøperen sende adresselenken selv');
  const a = await gjest.newPage();
  await a.goto(addrHref);
  await a.locator('#askForm').waitFor();
  const askText = await a.locator('#askRoot').innerText();
  check(/Per, noen tenker/.test(askText) && !/Langhamsteren|a@b\.no|hilsen/i.test(askText), 'adressesiden røper verken hamster, hilsen eller avsender');
  await a.locator('#askForm button[type=submit]').click();
  check(await a.locator('#aAddressErr').isVisible(), 'adressesiden krever adresse');
  await a.locator('#aAddress').fill('Veien 2'); await a.locator('#aZip').fill('5003'); await a.locator('#aCity').fill('Bergen');
  check(await til(async () => /Vi finner ikke 5003/.test(await a.locator('#aZipErr').innerText())), 'adressesiden spør når postnummeret er ukjent, og stopper ingen');
  await a.route('**/api/adresse/lagre', r => r.abort());
  await a.locator('#askForm button[type=submit]').click();
  check(await til(() => a.locator('#askErr').isVisible()) && (await a.locator('#aAddress').inputValue()) === 'Veien 2', 'uten nett beholdes adressen, og siden sier fra');
  await a.unroute('**/api/adresse/lagre');
  if (shots) await a.screenshot({ path: path.join(shots, label + '-adresse.png'), fullPage: true });
  await a.locator('#askForm button[type=submit]').click();
  check(await til(async () => /Takk/.test(await a.locator('#askRoot').innerText())), 'mottakeren kan lagre adressen sin');
  await a.locator('#askRett').click();
  check(await a.locator('#aAddress').inputValue() === 'Veien 2', 'mottakeren kan rette en skrivefeil med en gang');
  await a.locator('#aAddress').fill('Veien 22'); await a.locator('#askForm button[type=submit]').click();
  check(await til(async () => /Takk/.test(await a.locator('h1').innerText()) && /Veien 22, 5003/.test((await a.locator('#askRoot').innerText()).replace(/\u00a0/g, ' '))), 'rettelsen er lagret');
  await a.reload();
  check(await til(async () => /Vi har adressen/.test(await a.locator('#askRoot').innerText())) && !/Veien/.test(await a.content()), 'åpnes lenken igjen, sier siden at adressen er på plass, men ikke hvilken');
  await a.goto(BASE + 'adresse.html#' + 'c'.repeat(32)); await a.reload();
  check(await til(async () => /virker ikke/.test(await a.locator('#askRoot').innerText())), 'ukjent adresselenke sier fra');
  await a.close();
  await g.reload(); await g.locator('.min').waitFor();
  const sett = await g.evaluate(k => fetch('/api/min', { method: 'POST', headers: { 'content-type': 'application/json', 'x-hh': '1' }, body: JSON.stringify({ nokkel: k }) }).then(r => r.text()), folg2.split('#')[1]);
  check(await g.locator('#addrLink').count() === 0 && !/Veien/.test(await g.content()) && /venterAdresse":false/.test(sett) && !/Veien|5003|Bergen/.test(sett), 'når mottakeren har svart, får kjøperen ikke adressen, heller ikke bak kulissene');
  await page.locator('#openGreeting').click();
  await page.locator('#grOpen').click();
  await page.locator('#grWhoBtn').click();
  check(/hemmelig/i.test(await page.locator('#grWho').innerText()), 'anonym avsender forblir hemmelig');
  const svar = await page.evaluate(k => HH.store.getGreeting(k).then(JSON.stringify), (await page.locator('#openGreeting').getAttribute('href')).split('#')[1]);
  check(!/Veien 2|a@b\.no|912|Kjøpersen/.test(svar), 'svaret om hilsenen inneholder ikke adresse, mobilnummer, e-post eller hvem som har bestilt');
  await page.locator('#grViewClose').click();
  await page.keyboard.press('Escape');
  check(!(await page.locator('#flow').isVisible()), 'Escape lukker bestillingen');
  check((await page.locator('#resume').textContent()) === 'Se bestillingen til Per →' && await page.locator('#resume').isVisible(), 'når kvitteringen er lukket, viser forsiden veien til bestillingen');
  await shot('se-bestillingen');
  await page.locator('#resume').click(); await page.locator('.min').waitFor();
  check(page.url().endsWith(folg2.split('/').pop()), '… og knappen fører dit');

  // ---------- Når noe ikke går som det skal ----------
  const blank = async () => { await page.goto('about:blank'); await page.goto(BASE); await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await page.reload(); await page.waitForLoadState('load'); };
  const steg3 = async fil => {            // fyller ut alt frem til den siste knappen
    await blank();
    await page.locator('#heroText').fill('Glad i deg'); await page.locator('#heroGo').click(); await page.locator('.fstep[data-step="2"]').waitFor();
    if (fil) { await page.locator('#gt' + fil[0]).check({ force: true }); await page.locator('#' + fil[1]).setInputFiles(fil[2]); await page.locator('#' + fil[3]).waitFor(); }
    await hemmelig(); await page.locator('#flowNext').click(); await page.locator('#toName').waitFor();
    for (const [id, v] of [['toName', 'Ola Nordmann'], ['toAddress', 'Storgata 1'], ['toZip', '0155'], ['toCity', 'Oslo'], ['buyerName', 'Kari Kjøpersen'], ['email', 'kari@example.com']]) await page.locator('#' + id).fill(v);
  };
  const svarMed = feil => page.route('**/api/bestilling', r => r.fulfill({ status: feil.status || 400, contentType: 'application/json', body: JSON.stringify({ feil }) }), { times: 1 });

  // Feil fra serveren havner ved feltet det gjelder, også når det står i et tidligere steg
  await steg3();
  let riktig = [];
  for (const [felt, id, i] of [['navn', 'toNameErr', 3], ['adresse', 'toAddressErr', 3], ['postnr', 'toZipErr', 3], ['sted', 'toCityErr', 3], ['kjoper', 'buyerNameErr', 3], ['epost', 'emailErr', 3], ['brodering', 'embErr', 2], ['avsender', 'senderErr', 2], ['hilsen', 'mediaErr', 2]]) {
    await svarMed({ kode: 'mangler', melding: 'Prøve: feil i ' + felt, felt });
    if (await page.locator('.fstep[data-step="2"]').isVisible()) await page.locator('#flowNext').click();
    await page.locator('#toName').waitFor(); await page.locator('#flowNext').click();
    const traff = await til(async () => (await page.locator('#' + id).textContent()) === 'Prøve: feil i ' + felt && await page.locator('.fstep[data-step="' + i + '"]').isVisible(), 3000);
    if (felt === 'avsender') await hemmelig();
    if (!traff) riktig.push(felt);
  }
  check(!riktig.length, 'feil fra serveren vises ved riktig felt, i riktig steg', riktig.join(', '));
  await steg3(); await page.locator('#addrAsk').check({ force: true }); await page.locator('#toPhone').fill('41234567');
  await svarMed({ kode: 'mangler', melding: 'Prøve: feil i mobil', felt: 'mobil' }); await page.locator('#flowNext').click();
  check(await til(async () => (await page.locator('#toPhoneErr').textContent()) === 'Prøve: feil i mobil' && await page.locator('#toPhoneErr').isVisible()), 'feil i mobilnummeret vises ved mobilnummeret');
  await steg3(); await svarMed({ kode: 'hamster', melding: 'Prøve: ikke i butikken', felt: 'hamster' }); await page.locator('#flowNext').click();
  check(await til(() => page.locator('#pickErr').isVisible()) && await page.locator('.fstep[data-step="1"]').isVisible(), 'er hamsteren tatt ut av butikken, kan kunden velge en annen');

  // Prisen endres mens kunden handler: den nye vises, og kunden må trykke en gang til
  await steg3();
  await page.route('**/api/innhold?*', async r => { const v = await r.fetch(), j = await v.json(); j.priser = { hamster: 479, brodering: 49, frakt: 0 }; await r.fulfill({ response: v, json: j }); });
  await svarMed({ status: 409, kode: 'pris_endret', melding: 'Prisen er endret til 528 kr. Se over, og trykk en gang til.', felt: 528 });
  await page.locator('#flowNext').click();
  check(await til(async () => /528 kr/.test(await page.locator('#barErr').textContent()) && /Å betale\s*528 kr/.test(await page.locator('#summary').innerText())) && await page.locator('#toName').isVisible(), 'ny pris vises før noe er bestilt');
  check(/Ord på magen\s*49 kr/.test(await page.locator('.summary-sum').innerText()), 'koster ordene ekstra, står de på en egen linje');
  let vist = 0;
  await page.route('**/api/bestilling', r => { vist = JSON.parse(r.request().postData()).visteSum; r.fulfill({ status: 400, contentType: 'application/json', body: '{"feil":{"kode":"annet","melding":"Stopp","felt":""}}' }); }, { times: 1 });
  await page.locator('#flowNext').click();
  check(await til(async () => vist === 528), 'neste trykk bestiller til den nye prisen');
  await page.unroute('**/api/innhold?*');

  // Uten nett: alt er på plass, og samme trykk virker når nettet er tilbake
  await steg3(); await page.route('**/api/bestilling', r => r.abort(), { times: 1 }); await page.locator('#flowNext').click();
  check(await til(async () => /får ikke kontakt/.test(await page.locator('#barErr').textContent())) && (await page.locator('#toAddress').inputValue()) === 'Storgata 1' && (await page.locator('#flowNext').textContent()) === 'Prøv igjen', 'uten nett: siden sier fra, og ingenting er borte');
  await page.locator('#flowNext').click();
  check(await til(() => page.locator('.done-title').isVisible(), 8000), '… og «Prøv igjen» fullfører bestillingen');

  // Kvitteringen kommer tilbake med Tilbake-knappen, men ikke når kunden trykker på logoen
  await page.locator('#followOrder').click(); await page.locator('.min').waitFor();
  await page.goBack();
  check(await til(() => page.locator('.done-title').isVisible()), 'Tilbake fra bestillingen viser kvitteringen igjen');
  await page.locator('#followOrder').click(); await page.locator('.min').waitFor();
  await page.locator('.top .logo').click(); await page.locator('#products').waitFor();
  check(!(await page.locator('#flow').isVisible()) && (await page.locator('#resume').textContent()) === 'Se bestillingen til Ola →', 'logoen fører til forsiden, ikke til den gamle kvitteringen');
  await page.locator('#resume').click(); await page.locator('[data-aapne="avbSkjema"]').click(); await page.locator('#avbSkjema [type=submit]').click();
  await til(async () => /Den er avbestilt/.test(await page.locator('h1').innerText()));
  await page.locator('.top .logo').click(); await page.locator('#products').waitFor();
  check(!(await page.locator('#flow').isVisible()) && !(await page.locator('#resume').isVisible()), 'er den avbestilt, er knappen borte');

  // Et opptak som går, tas med videre
  await blank();
  await page.locator('#heroText').fill('Glad i deg'); await page.locator('#heroGo').click(); await page.locator('.fstep[data-step="2"]').waitFor();
  await hemmelig(); await page.locator('#gtLyd').check({ force: true });
  await page.locator('#flowNext').click();
  const mangler = await page.locator('#mediaErr').isVisible();
  await page.locator('#recBtn').click(); await til(async () => /Stopp opptak/.test(await page.locator('#recBtn').textContent()));
  await page.waitForTimeout(700); await page.locator('#recBtn').click();
  check(mangler && await til(() => page.locator('#audioPreview audio').isVisible()) && !(await page.locator('#mediaErr').isVisible()), 'når opptaket er på plass, er feilen borte');
  await page.locator('[data-remove-media="lyd"]').click(); await page.locator('#recBtn').click(); await til(async () => /Stopp opptak/.test(await page.locator('#recBtn').textContent()));
  await page.waitForTimeout(700); await page.locator('#flowNext').click();
  check(await til(() => page.locator('.fstep[data-step="3"]').isVisible()) && /Lyd/.test(await page.locator('#summary').innerText()), '«Videre» midt i et opptak stopper det og tar det med');

  // Lyd: fremdriften vises mens filen sendes, og mottakeren kan høre den etter ett trykk
  await page.addInitScript(() => {       // gjør opplastingen langsom nok til å se
    const send = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (b) {
      if (!b || !b.size) return send.call(this, b);
      let i = 0; const t = setInterval(() => { this.upload.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: ++i * 20, total: 100 })); if (i === 4) { clearInterval(t); send.call(this, b); } }, 150);
    };
  });
  await steg3(['Lyd', 'audioFile', { name: 'hilsen.wav', mimeType: 'audio/wav', buffer: wav(3) }, 'audioPreview']);
  await page.locator('#flowNext').click();
  check(await til(async () => /^Sender lyden … [1-9]\d? %$/.test(await page.locator('#flowNext').textContent()) && Number(await page.locator('#fremdrift').getAttribute('aria-valuenow')) > 0), 'fremdriften vises mens lyden sendes');
  check(await page.locator('#flowNext').isDisabled() && await page.locator('#flowClose').isDisabled(), 'knappene er låst mens den sendes, så det blir bare én bestilling');
  await shot('sender');
  await page.locator('.done-title').waitFor();
  const lyd = await gjest.newPage(), lydLenke = await page.locator('#openGreeting').getAttribute('href');
  await lyd.goto(lydLenke); await lyd.locator('#grOpen').click();
  check(await til(() => lyd.locator('#grAudio').evaluate(el => el.currentTime > 0.1 && !el.error), 8000), 'lydhilsenen spilles etter ett trykk');
  // Lenken til lydfilen virker i to timer. Er den gått ut, hentes en ny av seg selv.
  let gammel = 1;
  await lyd.route('**/api/hilsen', async r => { const v = await r.fetch(), j = await v.json(); if (gammel-- > 0) j.medieUrl = j.medieUrl.replace(/token=[^&]*/, 'token=utgaatt'); else await new Promise(f => setTimeout(f, 1200)); await r.fulfill({ response: v, json: j }); });      // den nye kommer først etter at noen har trykket
  await lyd.reload(); await lyd.locator('#grOpen').click();
  check(await til(() => lyd.locator('#grAudio').evaluate(el => el.currentTime > 0.1), 8000) && gammel === -1, 'er lenken til lyden gått ut, hentes en ny');
  await lyd.close();

  // Video laget av nettleseren selv, så prøven ikke trenger filer
  await blank();
  const film = Buffer.from(await page.evaluate(() => new Promise(ferdig => {
    const c = document.createElement('canvas'); c.width = c.height = 120; const x = c.getContext('2d'); let n = 0;
    const tegn = setInterval(() => { x.fillStyle = 'hsl(' + (n += 20) + ' 60% 60%)'; x.fillRect(0, 0, 120, 120); }, 40), r = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), biter = [];
    r.ondataavailable = e => biter.push(e.data);
    r.onstop = async () => { clearInterval(tegn); ferdig(btoa(Array.from(new Uint8Array(await new Blob(biter).arrayBuffer()), b => String.fromCharCode(b)).join(''))); };
    r.start(); setTimeout(() => r.stop(), 1500);
  })), 'base64');
  await steg3(['Video', 'videoFile', { name: 'hilsen.webm', mimeType: 'video/webm', buffer: film }, 'videoPreview']);
  await page.locator('#flowNext').click(); await page.locator('.done-title').waitFor();
  const vid = await gjest.newPage(); await vid.goto(await page.locator('#openGreeting').getAttribute('href')); await vid.locator('#grOpen').click();
  check(await til(() => vid.locator('#grVideo').evaluate(el => el.currentTime > 0.1 && el.videoWidth > 0), 8000), 'videohilsenen spilles etter ett trykk');
  await vid.close();

  // ---------- Det eierne kan endre i verkstedet ----------
  const medInnhold = async f => { verksted = f && f.toString(); await blank(); };
  await medInnhold(i => { i.butikk = { apen: false, melding: 'Vi hekler oss gjennom julen. Tilbake 4. januar.' }; });
  check(/Tilbake 4\. januar/.test(await page.locator('#stengt').innerText()) && !(await page.locator('#heroGo').isVisible()) && await page.evaluate(() => { const r = document.getElementById('stengt').getBoundingClientRect(); return r.bottom <= innerHeight; }), 'stengt butikk sies øverst på siden, før noen begynner');
  await page.locator('#products [data-pick]').first().click();
  check(!(await page.locator('#flow').isVisible()) && await page.locator('#stengt').isVisible(), 'når det er stengt, kan ingen begynne på en bestilling');
  await shot('stengt');

  await medInnhold(i => { i.priser = { hamster: 399, brodering: 49, frakt: 39 }; });
  check(/399 kr/.test(await page.locator('#facts').innerText()) && /49 kr/.test(await page.locator('#facts').innerText()) && /39 kr/.test(await page.locator('#facts').innerText()) && !/alt er med|alt inkludert/i.test(await page.locator('#site').innerText()), 'legger eierne på tillegg, vises de hver for seg');

  await medInnhold(i => { i.laget = []; });
  check(!(await page.locator('#laget').isVisible()), 'uten bilder finnes ikke delen med hamstere som er laget');
  for (const antall of [1, 3, 24]) {
    await medInnhold('i => { i.laget = Array.from({ length: ' + antall + ' }, (_, n) => ({ nr: ' + antall + ' - n, navn: n % 2 ? "" : "Fru <b>Mo</b>", bilde: "/bilder/prove-" + ["stripe", "glis", "trott"][n % 3] + ".webp", hamster: "stripe" })); }');
    await page.locator('#laget').scrollIntoViewIfNeeded();
    await page.evaluate(() => document.querySelectorAll('.lagd img').forEach(b => b.loading = 'eager'));
    check(await page.locator('.lagd').count() === antall && await til(() => page.evaluate(() => [...document.querySelectorAll('.lagd img')].every(b => b.naturalWidth > 0))) && await bredde(page) <= 0 && await page.locator('.lagd b b').count() === 0, antall + ' av hamstrene som er laget vises som lapper');
  }

  await medInnhold(i => {
    i.hamstere.push({ id: 'ny-1', navn: 'Kaffehamsteren', bilde: '/bilder/prove-trott.webp', utklipp: '', mage: { x: 50, y: 66, w: 34 }, farge: '', bred: null, linje: '' });
    i.hamstere = i.hamstere.filter(h => h.id !== 'glis');
    i.tekster = { 'topp.tittel': 'Hei <i>du</i>', 'finnes.ikke': 'x' };
    i.firma = { navn: 'Prøvefirma AS', orgnr: '999 888 777', epost: 'hei@eksempel.no', adresse: 'Garnveien 1', postnr: '0150', sted: 'Oslo', telefon: '', mva: true };
  });
  check(await page.locator('#products .product').count() === 12 && await page.locator('#products [data-pick="glis"]').count() === 0, 'en hamster lagt til, og en tatt ut');
  check((await page.locator('h1').first().textContent()) === 'Hei <i>du</i>', 'endrede tekster vises, og er alltid bare tekst');
  check(/Firmaet heter Prøvefirma AS, org\.nr\. 999 888 777, og holder til i Garnveien 1, 0150 Oslo\. Skriv til hei@eksempel\.no\./.test((await page.locator('#hvemFirma').innerText()).replace(/\u00a0/g, ' ')), 'når firmaet er fylt ut, står det under «Hvem står bak?»');
  check(await page.locator('#sporBilde [data-stitch]').count() === 1 && !/glis/.test(await page.locator('#sporBilde img').getAttribute('src')), 'er Glishamsteren ute av butikken, tar en annen imot spørsmålene');
  check(/Prøvefirma AS/.test(await page.locator('.foot').innerText()) && /hei@eksempel\.no/.test(await page.locator('.foot').innerText()), 'firmaet står nederst på siden');
  await page.locator('#products [data-pick="ny-1"]').click(); await page.locator('#emb').waitFor(); await page.locator('#emb').fill('God morgen');
  const ny = await page.locator('#preview').evaluate(el => { const b = el.querySelector('img').getBoundingClientRect(), o = el.querySelector('[data-stitch]').getBoundingClientRect(); return { bilde: el.querySelector('img').naturalWidth, inni: o.width > 0 && o.left >= b.left && o.right <= b.right && o.bottom <= b.bottom }; });
  check(ny.bilde > 0 && ny.inni && /Kaffehamsteren/.test(utenMyk(await page.locator('#preview').innerText())) && await page.locator('#preview [data-pv="3d"]').count() === 0, 'en hamster fra verkstedet virker i bestillingen, uten 3D');
  await shot('ny-hamster');

  for (const side of ['vilkar', 'personvern']) {
    await page.goto(BASE + side + '.html');
    const tekst = await page.locator('body').innerText();
    check(/Prøvefirma AS/.test(tekst) && /999 888 777/.test(tekst) && await bredde(page) <= 0 && !/—|i denne nettleseren|\[|Telefon:|Firmaopplysningene kommer/.test(tekst), side + '.html viser firmaet, og bare det som er fylt ut');
    check(/(vet vi|vi vet) hvem du er/i.test(tekst) && /støtt eller krenket/.test(tekst), side + '.html sier at vi vet hvem avsenderen er, og hva som skjer når noen blir krenket');
    check(side === 'vilkar' ? /449 kr/.test(tekst) && /angrerett/i.test(tekst) : /Stockholm/.test(tekst) && /Netlify/.test(tekst) && /Første gang hilsenen åpnes.*lagrer vi tidspunktet/.test(tekst) && /Vi lagrer ikke hvem/.test(tekst), side + '.html sier det som gjelder nå');
    check(side === 'vilkar' ? /Vi betaler returen\./.test(tekst) && /Hilsenen kan åpnes i ett år etter/.test(tekst) && /eller et av forslagene våre, har du 14 dagers angrerett/.test(tekst) && /hvis du skriver egne ord på en hamster du alt har bestilt/.test(tekst) && /Etter ett år er det bare det vi kan finne kjøpet igjen med/.test(tekst) : (tekst.match(/Slettes ett år etter at hamsteren er sendt/g) || []).length === 2 && /fem år etter at regnskapsåret/.test(tekst) && /Blir hamsteren aldri sendt, slettes alt ett år etter at du bestilte/.test(tekst) && /protestere/.test(tekst) && /amerikanske selskaper/.test(tekst) && !/tar vare på adresser og hilsener, står her/.test(tekst), side + '.html sier hvem som betaler returen, og hvor lenge vi lagrer');
  }
  // Angreskjemaet: fylles ut på siden, og blir til en ferdig e-post eller et ark
  await page.goto(BASE + 'vilkar.html'); await page.locator('main a[href="angreskjema.html"]').click(); await page.locator('#vare').waitFor();
  for (const [id, t] of [['vare', 'Skjevehamsteren, 1042'], ['mottatt', '3. januar'], ['navn', 'Åse Øvrebø'], ['adresse', 'Vei 1, 0150 Oslo'], ['dato', '5. januar']]) await page.locator('#' + id).fill(t);
  const brev = await page.evaluate(() => { document.addEventListener('click', e => e.preventDefault(), { once: true }); const a = document.getElementById('sendEpost'); a.click(); return a.hidden ? '' : decodeURIComponent(a.href); });
  check(/^mailto:hei@eksempel\.no\?subject=Angreskjema&body=/.test(brev) && /gå fra min\/vår avtale/.test(brev) && /Skjevehamsteren, 1042/.test(brev) && /mottatt den \(dato\): 3\. januar/.test(brev) && /Forbrukerens navn: Åse Øvrebø/.test(brev), 'angreskjemaet blir til en ferdig e-post', brev);
  check(/Prøvefirma AS\s+Garnveien 1, 0150 Oslo/.test(await page.locator('.jus-firma').innerText()) && await bredde(page) <= 0, 'angreskjemaet viser hvem det skal til'); await shot('angreskjema');
  await page.emulateMedia({ media: 'print' });
  check(!(await page.locator('#skrivUt').isVisible()) && !(await page.locator('.logo').isVisible()) && await page.locator('#navn').evaluate(e => getComputedStyle(e).borderBottomWidth) === '1px', 'på papir er det bare skjemaet, med linjer å skrive på');
  await page.emulateMedia({ media: 'screen' });
  verksted = i => { i.firma = {}; i.lagring = { adresseDager: null, hilsenDager: null }; }; verksted = verksted.toString();
  for (const side of ['vilkar', 'personvern']) {
    await page.goto(BASE + side + '.html?frekk');
    const tekst = await page.locator('body').innerText();
    check(!/\[|\]/.test(tekst) && /Firmaopplysningene kommer her før vi åpner/.test(tekst) && !/org\.nr\./.test(tekst), side + '.html: mangler firmaet, sier siden det med vanlige ord');
    check((await page.locator('.logo').getAttribute('href')) === 'frekk/' && await bredde(page) <= 0, side + '.html: kommer man fra den frekke siden, fører logoen tilbake dit');
    check(side === 'vilkar' ? !/Hilsenen kan åpnes i|finne kjøpet igjen/.test(tekst) : !/aldri sendt|klaget på hilsenen/.test(tekst) && /Hvor lenge vi tar vare på adresser og hilsener, står her før vi åpner\./.test(tekst) && !/Slettes/.test(tekst), side + '.html: er ikke tiden bestemt, lover siden ingenting');
  }
  await page.goto(BASE + 'vilkar.html?frekk'); await page.locator('[data-angreskjema]').click(); await page.locator('#vare').waitFor();
  check(/angreskjema\.html\?frekk$/.test(page.url()) && (await page.locator('.logo').getAttribute('href')) === 'frekk/' && !(await page.locator('#sendEpost').isVisible()) && /e-posten vår kommer her før vi åpner/.test(await page.locator('main').innerText()) && await bredde(page) <= 0, 'angreskjemaet fra den frekke siden, før firmaet er fylt ut');
  verksted = null;

  // Forhåndsvisningen i verkstedet ber om ferskt innhold
  hentet.length = 0; await page.goto(BASE + '?fersk'); await page.waitForLoadState('load');
  check(hentet.some(u => /side=varm/.test(u) && /fersk/.test(u)), '?fersk henter innholdet på nytt');

  // Raske trykk på flere hamstere, og så fra side til side med vanlige klikk. Avbryter nettleseren en overgang, skriver den en feil i konsollen.
  const foer = errors.length;
  await page.evaluate(async () => { for (const b of document.querySelectorAll('[data-hero]')) { b.click(); await new Promise(r => setTimeout(r, 35)); } });
  await page.waitForTimeout(500);
  for (const [lenke, url] of [['.foot a[href="vilkar.html"]', /vilkar\.html$/], ['.top .logo', /index\.html$/], ['.foot a[href="personvern.html"]', /personvern\.html$/]]) {
    await page.locator(lenke).click(); await page.waitForURL(url); await page.waitForLoadState('load'); await page.waitForTimeout(300);
  }
  await page.goBack(); await page.waitForLoadState('load'); await page.waitForTimeout(300);
  check(errors.length === foer, 'raske trykk og klikk fra side til side gir ingen feil', errors.slice(foer).join(' | '));

  // Den minste telefonen vi støtter, og store trykkflater
  await page.setViewportSize({ width: 360, height: 640 });
  await blank();
  const smalt = [['forsiden', await bredde(page)]];
  await page.locator('[data-start]:visible').first().click(); await page.locator('#pick [data-pick="stripe"]').click(); await page.locator('#emb').waitFor(); await page.locator('#emb').fill('Du er savnet'); smalt.push(['steg 2', await bredde(page)]);
  check(await page.evaluate(() => { const f = document.getElementById('emb').getBoundingClientRect(), b = document.getElementById('flowBar').getBoundingClientRect(); return f.top > 64 && f.bottom <= b.top; }), 'feltet for ordene synes mellom bildet og knappene på 360 x 640');
  await hemmelig();
  await page.locator('#flowNext').click(); await page.locator('#toName').waitFor(); smalt.push(['steg 3', await page.evaluate(() => { const b = document.getElementById('flowBody'); return b.scrollWidth - b.clientWidth; })]);
  const smaa = await page.evaluate(() => [...document.querySelectorAll('#flow button, #flow input:not([type=radio]):not([type=file]), #flow textarea')].filter(e => e.offsetParent && !e.classList.contains('link')).map(e => [e.id || e.className, Math.round(e.getBoundingClientRect().height)]).filter(e => e[1] < 44));
  await g.setViewportSize({ width: 360, height: 640 });
  for (const [navn, url, venter] of [['hilsenen', lydLenke, '#grOpen'], ['bestillingen', folg2, '.min']]) { await g.goto('about:blank'); await g.goto(url); await g.locator(venter).waitFor(); if (venter === '#grOpen') await g.locator(venter).click(); smalt.push([navn, await bredde(g)]); }
  check(smalt.every(x => x[1] <= 0), 'ingen sidelengs rulling på 360 px', smalt.filter(x => x[1] > 0).map(x => x.join(' ')).join(', '));
  check(!smaa.length, 'alt man trykker på i bestillingen er minst 44 px høyt', smaa.map(x => x.join(' ')).join(', '));

  check(errors.length === 0, 'ingen JavaScript-feil', errors.join(' | '));
  await browser.close();
}

function wav(sek = .1) { // stillhet
  const n = 8000 * sek, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34);
  b.write('data', 36); b.writeUInt32LE(n, 40); b.fill(128, 44);
  return b;
}

(async () => {
  // HH_BARE=mobil|desktop kjører bare den ene (kjekt for å kjøre dem samtidig).
  const bare = process.env.HH_BARE;
  if (!bare || bare === 'mobil') await run('mobil', { ...devices['iPhone 13'] });
  if (!bare || bare === 'desktop') await run('desktop', { viewport: { width: 1280, height: 800 } });
  console.log(failed ? '\n' + failed + ' sjekk(er) feilet.' : '\nAlt i orden.');
  process.exit(failed ? 1 : 0);
})();
