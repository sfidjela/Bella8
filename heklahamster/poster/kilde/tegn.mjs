// Tegner postene på nytt fra varm.html og frekk.html: node poster/kilde/tegn.mjs (trenger Playwright med Chromium).
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const her = path.dirname(fileURLToPath(import.meta.url)), rot = path.resolve(her, '../..'), ut = path.resolve(her, '..');
let pw; for (const fra of [import.meta.url, '/opt/']) { try { pw = createRequire(fra)('playwright'); break; } catch { /* prøv neste */ } }
if (!pw) { console.log('Fant ikke Playwright.'); process.exit(1); }
const navn = { hekle: '1-kan-du-hekle', null: '2-vi-har-0-ansatte', matpakker: '3-1900-matpakker', tenkt: '4-noen-fortjener', sidet: '5-si-det-med-en-hamster', bytt: '6-ikke-bytt-om', hvem: '7-hvem-sendte-den' };
const type = { html: 'text/html', css: 'text/css', js: 'text/javascript', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', svg: 'image/svg+xml' };
const b = await pw.chromium.launch(), c = await b.newContext({ viewport: { width: 1100, height: 1400 } });
await c.route('**/*', (r) => {
  const u = new URL(r.request().url()), f = /^\/(varm|frekk)\.html$/.test(u.pathname) ? her + u.pathname : rot + decodeURIComponent(u.pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ body: fs.readFileSync(f), contentType: type[path.extname(f).slice(1)] || 'text/plain' });
});
for (const s of ['varm', 'frekk']) {
  const p = await c.newPage(); p.on('pageerror', (e) => console.log(s, 'feil:', e.message));
  await p.goto('http://hekla.test/' + s + '.html', { waitUntil: 'load' });
  await p.evaluate(async () => { await document.fonts.ready; await new Promise((r) => setTimeout(r, 500)); });
  for (const e of await p.$$('.post')) await e.screenshot({ path: `${ut}/${s}/${navn[await e.getAttribute('id')]}.jpg`, type: 'jpeg', quality: 90 });
}
await b.close();
