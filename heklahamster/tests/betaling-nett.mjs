// Nettleserdelen av tests/betaling.mjs: begge nettsidene på mobil og desktop, og Verkstedet. Kjøres derfra, ikke alene.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium, devices } = createRequire(import.meta.url)('playwright');

const wav = () => { const n = 8000, b = Buffer.alloc(44 + n, 128); b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40); return b; };
const KLADD = { step: 3, reached: 3, product: 'skjev', embroidery: 'Glad i deg', greetType: 'tekst', greetText: 'Hei du.', reveal: false, senderName: '', toName: 'Ola Nordmann', addrMode: 'har', toPhone: '', toAddress: 'Storgata 1', toZip: '0155', toCity: 'Oslo', email: 'kari@eksempel.no' };
const STORRELSER = { mobil: devices['iPhone 13'], desktop: { viewport: { width: 1360, height: 860 } } };

export default async function nett({ start, folk, er, lik, til, PORT, MAPPE, BARE, refAv, EIER }) {
  const t = await start(PORT, '--vipps'), { k: kunde, eier } = await folk(t);
  if (MAPPE) fs.mkdirSync(MAPPE, { recursive: true });
  const browser = await chromium.launch(); let nr = 0;
  async function vindu(storrelse) {
    const { defaultBrowserType, ...o } = STORRELSER[storrelse], ctx = await browser.newContext({ ...o, extraHTTPHeaders: {} }), ip = '10.8.0.' + (++nr);
    await ctx.route(t.base + '/**', (r) => r.continue({ headers: { ...r.request().headers(), 'x-test-ip': ip } }));
    await ctx.route('https://ws.geonorge.no/**', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"adresser":[]}' }));
    // «Transition was …» er Chrome sin egen beskjed når en myk sideovergang avbrytes
    const feil = [], lytt = (p) => { p.on('pageerror', (e) => { if (!/^Transition was/.test(e.message)) feil.push(e.message); }); p.on('console', (m) => { if (m.type() === 'error' && !/status of (4\d\d|50[23])|ERR_/.test(m.text())) feil.push(m.text()); }); };
    ctx.on('page', lytt); const p = await ctx.newPage(); p.feil = feil; return p;
  }
  const bilde = async (p, navn, hel) => { if (MAPPE) { await p.waitForTimeout(500); await p.screenshot({ path: path.join(MAPPE, navn + '.png'), fullPage: !!hel }); } };
  const bredde = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  // ---------- Butikken med betaling av ----------
  const innom = async (p, side) => { await p.goto(t.base + side); if (await p.locator('#kode').count()) { await p.locator('#kode').fill('hamster'); await p.keyboard.press('Enter'); await p.locator('#products').waitFor({ state: 'attached' }); } };
  const medKladd = async (p, side, mer) => { await p.evaluate(([n, k]) => localStorage.setItem(n, JSON.stringify(k)), [side === '/' ? 'hh_kladd' : 'hh_kladd-frekk', { ...KLADD, ...mer }]); await p.reload(); await p.locator('#resume').click(); };
  const gammel = await vindu('mobil'); await innom(gammel, '/'); await medKladd(gammel, '/', { toName: 'Gammel Side' });
  lik('av: knappen er som før', await gammel.locator('#flowNext').textContent(), 'Send prøvebestillingen');

  await eier.v('betaling_koble'); lik('slått på', (await eier.v('betaling_paa')).s, 200);
  await gammel.locator('#flowNext').click();
  er('slått på mens siden sto åpen: kunden får lest det først', await til(async () => /Nå betaler du med Vipps/.test(await gammel.locator('#barErr').textContent()) && await gammel.locator('#flowNext').textContent() === 'Betal 449 kr') && gammel.url().startsWith(t.base));
  await gammel.context().close();

  if (BARE !== 'verksted') for (const side of ['/', '/frekk/']) for (const st of ['mobil', 'desktop']) {
    const navn = (side === '/' ? 'varm' : 'frekk') + '-' + st + ' ', N = navn.trim(), varm = side === '/', p = await vindu(st);
    await t.styr({ nullstill: true });
    const melding = varm ? '#barErr' : '#sendMsg', knapp = p.locator('#flowNext'), tittel = () => p.locator('.done-title').textContent();
    const tilVipps = async () => { await knapp.click(); await p.waitForURL(/\/betal\//, { timeout: 8000 }).catch(async (e) => { await bilde(p, 'feil'); throw e; }); return refAv(p.url()); };
    await innom(p, side); await medKladd(p, side);
    lik(navn + 'knappen sier prisen', await knapp.textContent(), 'Betal 449 kr');
    er(navn + 'sier at det er testmiljøet', /testmiljøet til Vipps\. Ingen ekte penger trekkes/.test(await p.locator('#payNote').textContent()));
    await p.locator('#payNote').scrollIntoViewIfNeeded(); await bilde(p, N + '-1-betaling'); er(navn + 'ikke for bred', await bredde(p) <= 0);

    // Vipps er nede
    await t.styr({ nede: true }); await knapp.click();
    er(navn + 'Vipps nede: sier det pent', await til(async () => /Bestillingen din er lagret, og ingen penger er trukket/.test(await p.locator(melding).textContent())));
    await bilde(p, N + '-2-nede'); await t.styr({ nede: false });

    // Avbryt
    await tilVipps(); await p.getByRole('button', { name: 'Avbryt' }).click(); await p.waitForURL(/bestilling\.html#/);
    await p.locator(varm ? '#betal' : '#bBetal').waitFor();
    const tekst = await p.locator('main').innerText(); er(navn + 'avbrutt: ingen penger er trukket', /ingen penger er trukket/.test(tekst) && /Betal 449 kr/.test(tekst) && !/Avbestill|Rett adressen/.test(tekst), tekst);
    er(navn + 'avbrutt: knappen synes uten å rulle', await p.locator(varm ? '#betal' : '#bBetal').evaluate((b) => b.getBoundingClientRect().bottom <= innerHeight)); await bilde(p, N + '-3-avbrutt'); er(navn + 'ikke for bred', await bredde(p) <= 0);

    // Tilbake for å endre: alt står der
    await p.getByRole('link', { name: 'Endre bestillingen' }).click(); await p.waitForURL((u) => !/bestilling/.test(u.pathname));
    er(navn + 'alt står der', await til(async () => await p.locator('#toName').inputValue() === 'Ola Nordmann' && await p.locator('#toName').isVisible()));
    await p.locator('#toName').fill('Berit Berntsen'); await tilVipps();
    // Nettleserens tilbakeknapp fra Vipps, og en endring til
    await p.goBack(); er(navn + 'tilbake fra Vipps: samme sted', await til(async () => await p.locator('#toName').isVisible() && await p.locator('#toName').inputValue() === 'Berit Berntsen' && await knapp.isEnabled() && await knapp.textContent() === 'Betal 449 kr'));
    er(navn + 'og sier hvordan det står til', await til(async () => /ingen penger er trukket/.test(await p.locator(melding).textContent())));
    await p.locator('#toName').fill('Cecilie Dahl'); await tilVipps();
    await p.getByRole('button', { name: 'Godkjenn' }).click();
    er(navn + 'betalt: kvitteringen', await til(async () => await tittel() === (varm ? 'Slik blir det.' : 'Nå er det gjort.')) && /Cecilie Dahl/.test(await p.locator('#done').innerText()), await p.locator('#done').innerText());
    er(navn + 'koden er borte fra adressen', !/retur/.test(p.url())); lik(navn + 'kladden er tømt', await p.evaluate((n) => localStorage.getItem(n), varm ? 'hh_kladd' : 'hh_kladd-frekk'), null);
    await bilde(p, N + '-4-betalt'); er(navn + 'ikke for bred', await bredde(p) <= 0);
    await p.reload(); er(navn + 'kvitteringen tåler at siden lastes på nytt', await til(async () => /Cecilie Dahl/.test(await p.locator('#done').innerText())));
    await p.locator('#flowClose').click(); await p.reload(); er(navn + 'og er borte når den er lukket', !await p.locator('#flow').isVisible());

    // Venter: ingen beskjed, og Vipps svarer ikke
    await medKladd(p, side); await tilVipps(); const vent = p.url(), ref = refAv(vent); await t.styr({ nede: true, stille: true });
    await p.getByRole('button', { name: 'Godkjenn' }).click();
    er(navn + 'venter rolig', await til(async () => (varm ? 'Et lite øyeblikk' : 'Vi spør Vipps.') === await tittel())); await bilde(p, N + '-5-venter');
    if (st === 'mobil') {      // skru klokka fram i stedet for å vente i et minutt
      await p.evaluate(() => { const n = Date.now; Date.now = () => n() + 60000; });
      er(navn + 'sier etter hvert hva kunden kan gjøre', await til(async () => await p.getByRole('button', { name: 'Sjekk igjen' }).isVisible(), 9000)); await bilde(p, N + '-6-lenge');
      await t.styr({ nede: false }); await p.getByRole('button', { name: 'Sjekk igjen' }).click();
    } else await t.styr({ nede: false });
    er(navn + 'betalt når Vipps svarer', await til(async () => await tittel() === (varm ? 'Slik blir det.' : 'Nå er det gjort.'), 9000));
    lik(navn + 'reservert én gang', (await t.vipps()).betalinger.find((b) => b.reference === ref).aggregate.authorizedAmount.value, 44900);
    await p.locator('#flowClose').click();

    // Lyd overlever turen, og returen virker i en annen nettleser
    await t.styr({ nullstill: true }); await medKladd(p, side, { step: 2, greetType: 'lyd' });
    await p.locator('#audioFile').setInputFiles({ name: 'hilsen.wav', mimeType: 'audio/wav', buffer: wav() }); await knapp.click();
    er(navn + 'lyd: til siste steg', await til(async () => await knapp.textContent() === 'Betal 449 kr')); await tilVipps();
    await p.goto(t.base + side); await p.locator('#resume').click();
    if (await knapp.textContent() !== 'Betal 449 kr') await knapp.click();
    await til(async () => await knapp.textContent() === 'Betal 449 kr'); let puts = 0; p.on('request', (r) => { if (r.method() === 'PUT') puts++; });
    await p.locator('#toName').fill('Lyd Lydersen'); const r2 = await tilVipps(); lik(navn + 'lyden sendes ikke på nytt', puts, 0); lik(navn + 'den endrede bestillingen tok plassen til den gamle', (await t.db`select count(*)::int n from hh.orders where payment = 'venter' and cancelled_at is null and recipient_name <> 'Gammel Side'`)[0].n, 1);
    const k = await t.kunde(r2, 'godkjenn'), q = await vindu(st); await innom(q, side); await q.goto(k.retur);
    er(navn + 'returen virker i en annen nettleser', await til(async () => /Lyd Lydersen/.test(await q.locator('#done').innerText())));
    await p.goto(t.base + side + 'index.html'); await p.goto(t.base + side); await p.waitForTimeout(200);
    er(navn + 'ingen feil i konsollen', !p.feil.length && !q.feil.length, [...p.feil, ...q.feil]);
    await q.context().close(); await p.context().close();
  }
  await verkstedet({ t, eier, kunde, refAv, er, lik, til, bilde, bredde, vindu, EIER });
  await browser.close(); await t.stopp();
}

async function verkstedet({ t, eier, kunde, refAv, er, lik, til, bilde, bredde, vindu, EIER }) {
  const { db } = t, naa = () => db`update hh.payment_jobs set next_at = now() where done_at is null`, V = t.base + '/verksted/';
  await t.styr({ nullstill: true });
  const nye = []; for (let i = 0; i < 3; i++) { const r = (await kunde.bestill()).j; nye.push(r.nr); await t.kunde(refAv(r.betal), 'godkjenn'); }
  const hent = () => db`select id, no, payment_ref from hh.orders where payment = 'betalt' and no in ${db(nye)} order by created_at`; await til(async () => (await hent()).length === 3);
  const [a, b, c] = await hent(); await eier.v('betaling_av');
  const send = async (o) => { for (const s of ['sjekk', 'hekle', 'brodere', 'pakke', 'sende']) await eier.v('steg', { ids: [o.id], steg: s }); };
  for (const st of ['mobil', 'desktop']) {
    const n = 'verksted-' + st + ' ', N = n.trim(), p = await vindu(st), boks = p.locator('dialog.boks');
    await p.goto(V); if (await p.locator('#dInn').isVisible()) await p.click('#dInn'); await p.locator('#dEpost').fill(EIER.epost); await p.locator('#dPass').fill(EIER.passord); await p.locator('#dorInnhold [type=submit]').click(); await p.locator('.idag').waitFor();
    await p.goto(V + '#nettsiden'); await p.getByRole('link', { name: /^Betaling Av/ }).click();
    er(n + 'betaling er av', await til(async () => /Betaling er av/.test(await p.locator('.nt-om').textContent())));
    if (st === 'mobil') { await db`delete from hh.payment_hook`; await p.reload(); await p.getByRole('button', { name: 'Koble til Vipps' }).click(); er(n + 'koblet til', await til(async () => await p.getByRole('button', { name: 'Koble til på nytt' }).isVisible())); }
    const side = await p.evaluate(() => document.body.innerText); er(n + 'viser navnene på nøklene, aldri nøklene', /VIPPS_CLIENT_SECRET/.test(side) && !/prove-|123456/.test(side), side.slice(0, 200));
    await p.getByRole('button', { name: 'Slå på i testmiljøet' }).click(); er(n + 'slått på', await til(async () => /på i testmiljøet/.test(await p.locator('.nt-om').textContent())));
    await bilde(p, N + '-1-betaling', true); er(n + 'ikke for bred', await bredde(p) <= 0);

    const o = st === 'mobil' ? a : b;
    await p.goto(V + '#ordre/' + o.no); er(n + 'bestillingen viser reservasjonen', await til(async () => /449 kr reservert/.test(await p.locator('#betalingen').innerText()) && /trekkes når pakken er merket som sendt/.test(await p.locator('#betalingen').innerText())));
    await bilde(p, N + '-2-reservert', true);
    await send(o); await naa(); await t.styr({ nede: true }); await t.sjekk();
    await p.goto(V + '#idag'); er(n + 'I dag sier fra', await til(async () => new RegExp('ikke trukket pengene for ' + o.no).test(await p.locator('.forst').innerText()))); await bilde(p, N + '-3-idag', false); er(n + 'ikke for bred', await bredde(p) <= 0);
    await p.locator('.forst').getByRole('link', { name: 'Se på den' }).first().click(); await p.getByRole('button', { name: 'Prøv igjen nå' }).waitFor(); await bilde(p, N + '-4-feil', true);
    await t.styr({ nede: false }); await p.getByRole('button', { name: 'Prøv igjen nå' }).click(); er(n + 'trukket', await til(async () => /Trukket/.test(await p.locator('#betalingen').innerText())));
    await p.getByRole('button', { name: 'Betal tilbake' }).click(); await boks.waitFor(); await bilde(p, N + '-5-sporsmal'); await boks.locator('[type=submit]').click();
    er(n + 'betalt tilbake', await til(async () => /Betalt tilbake/.test(await p.locator('#betalingen').innerText()) && !await p.getByRole('button', { name: 'Betal tilbake' }).count())); await bilde(p, N + '-6-tilbake', true);
    lik(n + 'og hos Vipps', (await t.vipps()).betalinger.find((x) => x.reference === o.payment_ref).aggregate.refundedAmount.value, 44900);
    await p.goto(V + '#nettsiden/betaling'); await p.getByRole('button', { name: 'Slå av betaling' }).click(); await boks.locator('[type=submit]').click(); er(n + 'slått av igjen', await til(async () => /Betaling er av/.test(await p.locator('.nt-om').textContent())));
    er(n + 'ingen feil i konsollen', !p.feil.length, p.feil); await p.context().close();
  }
  await eier.v('avbestill', { id: c.id }); await naa(); await t.sjekk(); const p = await vindu('mobil');
  await p.goto(V); await p.locator('#dEpost').fill(EIER.epost); await p.locator('#dPass').fill(EIER.passord); await p.locator('#dorInnhold [type=submit]').click(); await p.locator('.idag').waitFor();
  await p.goto(V + '#ordre/' + c.no); er('verksted avbestilt: sluppet', await til(async () => /Reservasjonen ble sluppet/.test(await p.locator('#betalingen').innerText())));
  await p.getByRole('button', { name: 'Ta den opp igjen' }).click(); er('verksted og kan ikke tas opp igjen', await til(async () => /alt gitt tilbake/.test(await p.locator('#beskjed').innerText()))); await p.context().close();
}
