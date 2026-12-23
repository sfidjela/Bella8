// Kjører hele Heklahamster lokalt: nettsidene slik Netlify serverer dem, API-et, og en liten etterligning av Supabase.
//   npm i --prefix tools        (én gang)
//   sh tools/lokal-pg.sh        (starter en egen Postgres på port 5439)
//   node tools/lokal.mjs --port 4173 [--rot dist] [--behold] [--apen] [--vipps [drift]]
// --apen: uten kodelås, slik det blir når butikken åpner. --vipps: en etterligning av Vipps på port + 2000, og nøkler til den (tools/vipps-etterligning.mjs).
// Nettsiden: http://localhost:4173 (kode: hamster). Første eier lages på lenken som skrives ut.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import postgres from 'postgres';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const HER = path.dirname(fileURLToPath(import.meta.url)), ROT = path.resolve(HER, '..', String(arg('rot', '.')));
const PORT = Number(arg('port', 4173)), SBPORT = PORT + 1000;
const PG = process.env.HH_PG || 'postgres://postgres@127.0.0.1:5439/', DB = 'hh_' + PORT;
const NETT = `http://localhost:${PORT}`, SB = `http://localhost:${SBPORT}`, EKTE = 'https://wtfjeflnyuofarpopzjy.supabase.co';
const env = { HH_KODE: 'hamster', HH_DOR: 'lokal-dor', HH_API: SB + '/functions/v1/api/', HH_APEN: arg('apen', false) ? 'ja' : '' };
const NOKKEL = 'lokal-hemmelig-nokkel';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

// ---------- Databasen ----------
const rot = postgres(PG + 'postgres', { max: 1, onnotice() {} });
const finnes = (await rot`select 1 from pg_database where datname = ${DB}`).length > 0;
if (!arg('behold', false) && finnes) await rot.unsafe(`drop database ${DB} with (force)`);
const ny = !finnes || !arg('behold', false);
if (ny) await rot.unsafe(`create database ${DB}`);
await rot.end();
const sql = postgres(PG + DB, { prepare: false, max: 6, onnotice() {} });
const oppsett = crypto.randomBytes(16).toString('hex');
if (ny) {
  await sql.unsafe(fs.readFileSync(HER + '/lokal.sql', 'utf8'));
  const mappe = path.resolve(HER, '../supabase/migrations');
  for (const f of fs.readdirSync(mappe).sort()) if (!/jobb\.sql$/.test(f)) await sql.unsafe(fs.readFileSync(path.join(mappe, f), 'utf8'));
  await sql`update hh.settings set value = ${sql.json(sha(env.HH_DOR))} where key = 'dor'`;
  await sql`update hh.settings set value = ${sql.json(NETT)} where key = 'nettsted'`;
}
await sql`insert into hh.invites (code_hash, name, role, expires_at) values (${sha(oppsett)}, '', 'eier', now() + interval '1 day')`;

// ---------- Etterligning av Supabase: filer, passord og serverfunksjonen ----------
const { lagApp, supabaseLager, supabaseAuth } = await import(pathToFileURL(path.resolve(HER, '../supabase/functions/api/app.js')));
let betaling = {};
if (arg('vipps', false)) {
  const { startVipps, PROVENOKLER } = await import('./vipps-etterligning.mjs'), { vippsFraMiljo } = await import(pathToFileURL(path.resolve(HER, '../supabase/functions/api/vipps.js')));
  const { base } = await startVipps({ port: PORT + 2000, varsle: (...t) => console.error(...t) }), n = { ...PROVENOKLER, VIPPS_MILJO: arg('vipps') === 'drift' ? 'drift' : 'test' };
  betaling = { ...vippsFraMiljo((k) => n[k] || '', { base, frist: 3000 }), adresse: SB + '/functions/v1/api/' };
}
const post = [];   // e-postene som ville gått ut. Skrives ut på /_post
const app = lagApp({ sql, lager: supabaseLager(SB, NOKKEL), auth: supabaseAuth(SB, NOKKEL), epost: arg('epost', false) ? async (m) => { post.push(m); } : null,
  ...betaling, senere: (p) => Promise.resolve(p).catch((e) => console.error('senere', e.message)) });
const filer = new Map(), signert = new Map();
const signer = (hva) => { const t = crypto.randomBytes(12).toString('hex'); signert.set(t, hva); return t; };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS' };
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { ...cors, 'content-type': 'application/json' } });
function gi(f, req) {
  if (!f) return json({ statusCode: '404', error: 'not_found' }, 400);
  const h = { ...cors, 'content-type': f.mime, 'accept-ranges': 'bytes', 'cache-control': 'max-age=3600' }, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  if (!m) return new Response(f.data, { headers: { ...h, 'content-length': String(f.data.length) } });
  const a = m[1] ? +m[1] : f.data.length - +m[2], b = m[1] && m[2] ? Math.min(+m[2], f.data.length - 1) : f.data.length - 1;
  return new Response(f.data.subarray(a, b + 1), { status: 206, headers: { ...h, 'content-range': `bytes ${a}-${b}/${f.data.length}`, 'content-length': String(b - a + 1) } });
}
async function supabase(req) {
  const u = new URL(req.url), p = decodeURIComponent(u.pathname);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (p.startsWith('/functions/v1/api')) return app(req);
  const inne = req.headers.get('apikey') === NOKKEL;
  let m;
  if ((m = p.match(/^\/storage\/v1\/object\/upload\/sign\/([^/]+)\/(.+)$/))) {
    if (req.method === 'POST') return inne ? json({ url: `/object/upload/sign/${m[1]}/${m[2]}?token=${signer('w' + m[1] + '/' + m[2])}` }) : json({ error: 'nei' }, 403);
    if (signert.get(u.searchParams.get('token')) !== 'w' + m[1] + '/' + m[2]) return json({ error: 'InvalidJWT' }, 400);
    const [b] = await sql`select * from storage.buckets where id = ${m[1]}`, data = Buffer.from(await req.arrayBuffer()), mime = req.headers.get('content-type') || '';
    if (data.length > Number(b.file_size_limit)) return json({ statusCode: '413', error: 'Payload too large' }, 400);
    if (!b.allowed_mime_types.some((t) => t === mime || (t.endsWith('/*') && mime.startsWith(t.slice(0, -1))))) return json({ statusCode: '415', error: 'invalid_mime_type', message: mime }, 400);
    if (filer.has(m[1] + '/' + m[2])) return json({ statusCode: '409', error: 'Duplicate' }, 400);
    filer.set(m[1] + '/' + m[2], { data, mime });
    await sql`insert into storage.objects (bucket_id, name, metadata) values (${m[1]}, ${m[2]}, ${sql.json({ size: data.length, mimetype: mime })})`;
    return json({ Key: m[1] + '/' + m[2] });
  }
  if ((m = p.match(/^\/storage\/v1\/object\/sign\/([^/]+)\/(.+)$/))) {
    const n = m[1] + '/' + m[2];
    if (req.method === 'POST') return inne && filer.has(n) ? json({ signedURL: `/object/sign/${n}?token=${signer('r' + n)}` }) : json({ statusCode: '404', error: 'not_found' }, 400);
    return signert.get(u.searchParams.get('token')) === 'r' + n ? gi(filer.get(n), req) : json({ error: 'InvalidJWT' }, 400);
  }
  if ((m = p.match(/^\/storage\/v1\/object\/public\/bilder\/(.+)$/))) return gi(filer.get('bilder/' + m[1]), req);
  if ((m = p.match(/^\/storage\/v1\/object\/([^/]+)$/)) && req.method === 'DELETE' && inne) {
    for (const s of (await req.json()).prefixes) { filer.delete(m[1] + '/' + s); await sql`delete from storage.objects where bucket_id = ${m[1]} and name = ${s}`; }
    return json([]);
  }
  if (p === '/auth/v1/admin/users' && inne) {
    const { email, password } = await req.json();
    if (password.length < 6) return json({ error_code: 'weak_password' }, 422);
    try { const [r] = await sql`insert into auth.users (email, encrypted_password) values (${email}, extensions.crypt(${password}, extensions.gen_salt('bf', 6))) returning id`; return json(r); }
    catch (e) { return json({ error_code: e.code === '23505' ? 'email_exists' : 'unexpected_failure', msg: e.message }, e.code === '23505' ? 422 : 500); }
  }
  if ((m = p.match(/^\/auth\/v1\/admin\/users\/(.+)$/)) && inne) { await sql`update auth.users set encrypted_password = extensions.crypt(${(await req.json()).password}, extensions.gen_salt('bf', 6)) where id = ${m[1]}`; return json({}); }
  if (p === '/auth/v1/token') {
    const { email, password } = await req.json();
    const [r] = await sql`select id from auth.users where email = ${email} and encrypted_password = extensions.crypt(${password}, encrypted_password)`;
    return r ? json({ user: { id: r.id } }) : json({ error_code: 'invalid_credentials' }, 400);
  }
  if (p === '/_post') return json(post);
  return json({ error: 'finnes ikke' }, 404);
}

// ---------- Etterligning av Netlify: porten, innhold.js, filene og hodene ----------
globalThis.Netlify = { env: { get: (k) => env[k] } };
const port = (await import(pathToFileURL(path.resolve(HER, '../netlify/edge-functions/port.js')))).default;
const innhold = (await import(pathToFileURL(path.resolve(HER, '../netlify/edge-functions/innhold.js')))).default;
const hoder = fs.readFileSync(fs.existsSync(ROT + '/_headers') ? ROT + '/_headers' : HER + '/hoder.txt', 'utf8').split('\n').slice(1).filter((l) => l.includes(':')).map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim().replaceAll(EKTE, SB)]);
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript', json: 'application/json', webp: 'image/webp', jpg: 'image/jpeg', png: 'image/png', svg: 'image/svg+xml', glb: 'model/gltf-binary', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json' };
async function statisk(req) {
  const u = new URL(req.url);
  if (u.pathname.startsWith('/bilder/')) return supabase(new Request(SB + '/storage/v1/object/public' + u.pathname, { headers: req.headers }));
  if (u.pathname === '/admin.html') return new Response(null, { status: 302, headers: { location: '/verksted/' } });
  if (u.pathname === '/js/innhold.js') return innhold(req);
  let f = path.join(ROT, path.normalize(decodeURIComponent(u.pathname)));
  if (!f.startsWith(ROT)) return new Response('nei', { status: 400 });
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) { if (!u.pathname.endsWith('/')) return new Response(null, { status: 301, headers: { location: u.pathname + '/' + u.search } }); f = path.join(f, 'index.html'); }
  if (!fs.existsSync(f) && fs.existsSync(f + '.html')) f += '.html';
  if (!fs.existsSync(f)) return new Response(fs.existsSync(ROT + '/404.html') ? fs.readFileSync(ROT + '/404.html') : 'Finnes ikke', { status: 404, headers: { 'content-type': TYPE.html } });      // som hos Netlify
  return new Response(fs.readFileSync(f), { headers: [...hoder, ['content-type', TYPE[f.split('.').pop()] || 'application/octet-stream'], ['cache-control', 'no-cache']] });
}

const server = (fn, base) => http.createServer(async (q, s) => {
  try {
    const biter = []; for await (const b of q) biter.push(b);
    const req = new Request(base + q.url, { method: q.method, headers: Object.entries(q.headers).filter(([k]) => k !== 'connection'), body: ['GET', 'HEAD'].includes(q.method) ? undefined : Buffer.concat(biter) });
    const r = await fn(req);
    s.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => k !== 'set-cookie')).constructor === Object ? { ...Object.fromEntries(r.headers), ...(r.headers.getSetCookie().length ? { 'set-cookie': r.headers.getSetCookie() } : {}) } : {});
    s.end(r.body ? Buffer.from(await r.arrayBuffer()) : undefined);
  } catch (e) { console.error(q.method, q.url, e); if (!s.headersSent) s.writeHead(500); s.end('feil'); }
});
server((r) => port(r, { ip: r.headers.get('x-test-ip') || '127.0.0.1', next: () => statisk(r) }), NETT).listen(PORT);
server(supabase, SB).listen(SBPORT, () => {
  console.log(`Nettsiden:  ${NETT}   (kode: ${env.HH_KODE})\nFrekk:      ${NETT}/frekk/\nVerkstedet: ${NETT}/verksted/\nFørste eier: ${NETT}/verksted/#inviter=${oppsett}`);
});
