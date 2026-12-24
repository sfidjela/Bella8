// Tegner bildene til filmene: node film/kilde/tegn.mjs <mappe til bildene> [prøve]. Trenger Playwright med Chromium.
// Bildene settes sammen med klipp og lyd i klipp.sh.
import { createRequire } from 'module'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url';
const her = path.dirname(fileURLToPath(import.meta.url)), rot = path.resolve(her, '../..'), ut = path.resolve(process.argv[2] || 'bilder'), prove = process.argv[3];
let pw; for (const fra of [import.meta.url, '/opt/']) { try { pw = createRequire(fra)('playwright'); break; } catch { /* prøv neste */ } }
if (!pw) { console.log('Fant ikke Playwright.'); process.exit(1); }
const type = { html: 'text/html', css: 'text/css', js: 'text/javascript', webp: 'image/webp', woff2: 'font/woff2', svg: 'image/svg+xml' };
const tekster = {
  varm: { merkv: '', v1: '38 skoleuker.', v2: 'Fem dager i uka.', v3: 'I ti år.', v4: 'Og noen smurte dem.', v5: '«Hei, mamma. Det er meg.»', v6: '«Takk for alle matpakkene.»', v7: '«Også de med makrell.»', p1: 'Her skal det henge jakker.', p2: 'Her skal noen klage på kaffen.', p3: 'Og her skal noen sitte og hekle.', p4: 'Foreløpig holder en hamster av plassen.' },
  frekk: { merkf: '', f1: 'Du får en hamster i posten.', f2: '«Vi må snakke.»', f3: 'Broren din nektet, og lo i samme setning.', f4: 'Den rosa sier at den bare er forkjølet.', f5: 'Ingen vil si hvem som sendte den.' },
};
const filmer = { varm: ['telle', 'slutt', 'plass'], frekk: ['si', 'bytt', 'hvemslutt'] };
const b = await pw.chromium.launch(), c = await b.newContext({ viewport: { width: 1080, height: 1920 } });
await c.route('**/*', (r) => {
  const f = rot + decodeURIComponent(new URL(r.request().url()).pathname);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.fulfill({ status: 404, body: '' });
  r.fulfill({ body: fs.readFileSync(f), contentType: type[path.extname(f).slice(1)] || 'text/plain' });
});
fs.mkdirSync(ut, { recursive: true });
for (const s of ['varm', 'frekk']) {
  const p = await c.newPage(); p.on('pageerror', (e) => console.log(s, 'feil:', e.message));
  await p.goto(`http://hekla.test/film/kilde/${s}.html`, { waitUntil: 'load' });
  // Tegn alt én gang først, så skrifter og bilder er lastet før det tas bilde.
  const lengde = await p.evaluate(async (fs) => { for (const f of fs) for (let t = 0; t < window.lengde[f]; t += .5) { tegn(f, t); await Promise.all([...document.images].map((i) => i.decode().catch(() => 0))); } await document.fonts.ready; return window.lengde; }, filmer[s]);
  for (const [n, t] of Object.entries(tekster[s])) { await p.evaluate((x) => tekst(x), t); await p.screenshot({ path: `${ut}/${n}.png`, omitBackground: true }); }
  for (const f of filmer[s]) {
    fs.mkdirSync(`${ut}/${f}`, { recursive: true });
    for (let i = 0; i < Math.round(lengde[f] * 12); i += prove ? 14 : 1) {
      await p.evaluate(async ([a, t]) => { tegn(a, t); await Promise.all([...document.images].map((i) => i.decode().catch(() => 0))); }, [f, i / 12]);
      await p.screenshot({ path: `${ut}/${f}/${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 });
    }
  }
}
await b.close();
