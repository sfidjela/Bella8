// Kodelås for demoen: hele nettstedet ligger bak én delt kode.
// Koden står ikke her. Den ligger som miljøvariabelen HH_KODE hos Netlify, og mangler den, slipper ingen inn.
const side = (feil) => `<!doctype html><html lang="nb"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>Heklahamster – lukket forhåndsvisning</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600&family=Young+Serif&display=swap">
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e7ece1;color:#26342c;font:1.0625rem/1.6 Figtree,'Helvetica Neue',Arial,sans-serif;padding:24px;box-sizing:border-box}
form{width:min(100%,380px);display:flex;flex-direction:column;gap:14px}
h1{font-family:'Young Serif',Georgia,serif;font-weight:400;font-size:2.4rem;line-height:1.12;margin:0}
p{margin:0}
input,button{font:inherit;padding:14px 16px;border-radius:10px;border:1.5px solid #8b998e}
input{background:#fff}
button{background:#34503f;border-color:#34503f;color:#fff;font-weight:600;cursor:pointer}
.feil{color:#9a2f3a;font-weight:600}
</style></head><body><form method="post" action="/__kode">
<h1>Vi er snart klare</h1><p>Heklahamster.no er under arbeid. Har du fått en kode, er du hjertelig velkommen inn.</p>
${feil ? '<p class="feil" role="alert">Den koden stemte ikke. Prøv en gang til.</p>' : ''}
<label for="kode"><b>Kode</b></label><input id="kode" name="kode" type="password" autocomplete="off" autofocus required>
<button type="submit">Kom inn</button></form></body></html>`;

const hash = async (tekst) => {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(tekst));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
};
const html = (body, status, extra = {}) => new Response(body, {
  status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', ...extra }
});

export default async (request, context) => {
  const kode = Netlify.env.get('HH_KODE');
  if (!kode) return html(side(false), 503);
  const nokkel = await hash('heklahamster:' + kode);
  const url = new URL(request.url);

  if (url.pathname === '/__kode' && request.method === 'POST') {
    const skjema = await request.formData();
    if (String(skjema.get('kode') || '').trim() !== kode) return html(side(true), 401);
    return new Response(null, { status: 303, headers: {
      location: '/', 'set-cookie': `hh_kode=${nokkel}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`
    } });
  }
  const cookie = request.headers.get('cookie') || '';
  if (cookie.split(/;\s*/).includes('hh_kode=' + nokkel)) return context.next();
  return html(side(false), 401);
};

export const config = { path: '/*' };
