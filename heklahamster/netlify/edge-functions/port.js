// Porten til hele nettstedet: kodelås så lenge vi ikke har åpnet, og veien inn til serverfunksjonen hos Supabase.
// HH_KODE (koden) og HH_DOR (hemmeligheten Supabase krever) ligger som miljøvariabler hos Netlify. Mangler koden, slipper ingen inn.

const API = 'https://wtfjeflnyuofarpopzjy.supabase.co/functions/v1/api/';

// Dette kommer den som har fått en hamster til uten kode. Hver lenke har sin egen, lange nøkkel etter #.
// Verkstedet har egen innlogging. Filene i css, js og assets er ikke hemmelige.
const APENT = [
  /^\/(frekk\/)?(css|js|assets)\//, /^\/bilder\//, /^\/verksted(\/|$)/,
  /^\/(frekk\/)?(hilsen|adresse|bestilling|personvern)(\.html)?$/, /^\/(robots\.txt|favicon\.ico)$/,
  /^\/api\/(hilsen|adresse|min|inn|ut|meg|invitasjon|verksted)(\/|$)/
];

const side = (feil) => `<!doctype html><html lang="nb"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Heklahamster – lukket forhåndsvisning</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600&family=Young+Serif&display=swap">
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e7ece1;color:#26342c;font:1.0625rem/1.6 Figtree,'Helvetica Neue',Arial,sans-serif;padding:24px;box-sizing:border-box}
form{width:min(100%,380px);display:flex;flex-direction:column;gap:14px}
h1{font-family:'Young Serif',Georgia,serif;font-weight:400;font-size:2.4rem;line-height:1.12;margin:0}
p{margin:0}
input,button{font:inherit;padding:14px 16px;border-radius:10px;border:1.5px solid #6f7f73}
input{background:#fff}
button{background:#34503f;border-color:#34503f;color:#fff;font-weight:600;cursor:pointer}
.feil{color:#9a2f3a;font-weight:600}
</style></head><body><form method="post" action="/__kode">
<h1>Vi er snart klare</h1><p>Heklahamster.no er under arbeid. Har du fått en kode, er du hjertelig velkommen inn.</p>
${feil ? '<p class="feil" role="alert">Den koden stemte ikke. Prøv en gang til.</p>' : ''}
<label for="kode"><b>Kode</b></label><input id="kode" name="kode" type="password" autocomplete="off" autofocus required>
<input type="hidden" name="til" id="til">
<button type="submit">Kom inn</button></form>
<script>document.getElementById('til').value = location.pathname === '/__kode' ? '/' : location.pathname + location.search + location.hash;</script></body></html>`;

const hash = async (tekst) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tekst));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const html = (body, status) => new Response(body, {
  status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' }
});
const feil = (status, kode, melding) => new Response(JSON.stringify({ feil: { kode, melding, felt: '' } }), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const kake = (request, navn) => {
  for (const del of (request.headers.get('cookie') || '').split(/;\s*/)) if (del.startsWith(navn + '=')) return del.slice(navn.length + 1);
  return '';
};

async function api(request, context, url) {
  if (request.method !== 'GET' && request.method !== 'POST') return feil(405, 'ugyldig', 'Det går ikke.');
  let kropp;
  if (request.method === 'POST') {
    // Bare vår egen nettside kan be om endringer: eget felt i hodet, og samme opphav.
    const fra = request.headers.get('origin');
    if (request.headers.get('x-hh') !== '1' || (fra && fra !== url.origin)) return feil(403, 'ingen_tilgang', 'Bruk nettsiden.');
    kropp = await request.text();
    if (kropp.length > 65536) return feil(413, 'for_stor', 'Det var for mye på én gang.');
  }
  const base = Netlify.env.get('HH_API') || API;
  let svar;
  try {
    svar = await fetch(base + url.pathname.slice(5) + url.search, {
      method: request.method, body: kropp, signal: AbortSignal.timeout(20000),
      headers: { 'content-type': 'application/json', 'x-hh-dor': Netlify.env.get('HH_DOR') || '', 'x-hh-ip': context.ip || '', 'x-hh-okt': kake(request, 'hh_okt') }
    });
  } catch {
    return feil(502, 'server', 'Vi får ikke kontakt akkurat nå. Det du har skrevet er trygt. Prøv igjen om litt.');
  }
  const hoder = new Headers({ 'content-type': svar.headers.get('content-type') || 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' });
  const okt = svar.headers.get('x-hh-okt');
  if (okt) hoder.set('set-cookie', okt === 'slett'
    ? 'hh_okt=; Path=/api; Max-Age=0; HttpOnly; Secure; SameSite=Strict'
    : `hh_okt=${okt}; Path=/api; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict`);
  return new Response(svar.body, { status: svar.status, headers: hoder });
}

export default async (request, context) => {
  const url = new URL(request.url);
  const erApi = url.pathname.startsWith('/api/');

  if (!APENT.some((m) => m.test(url.pathname))) {
    const kode = Netlify.env.get('HH_KODE');
    if (!kode) return html(side(false), 503);
    const nokkel = await hash('heklahamster:' + kode);
    if (url.pathname === '/__kode') {
      if (request.method !== 'POST') return Response.redirect(url.origin + '/', 303);
      const skjema = await request.formData();
      if (String(skjema.get('kode') || '').trim() !== kode) return html(side(true), 401);
      // Tilbake til siden de ville til. Bare stier på vårt eget nettsted.
      let til = '/';
      try { const u = new URL(String(skjema.get('til') || '/'), url.origin); if (u.origin === url.origin && !u.pathname.startsWith('//')) til = u.pathname + u.search + u.hash; } catch { /* til forsiden */ }
      return new Response(null, { status: 303, headers: {
        location: til, 'cache-control': 'no-store',
        'set-cookie': `hh_kode=${nokkel}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`
      } });
    }
    if (kake(request, 'hh_kode') !== nokkel) return erApi ? feil(401, 'kode', 'Du må ha koden for å bestille. Last siden på nytt.') : html(side(false), 401);
  }
  return erApi ? api(request, context, url) : context.next();
};

export const config = { path: '/*' };
