// Porten til hele nettstedet: kodelås så lenge vi ikke har åpnet, og veien inn til serverfunksjonen hos Supabase.
// HH_KODE (koden) og HH_DOR (hemmeligheten Supabase krever) ligger som miljøvariabler hos Netlify. Mangler koden, slipper ingen inn.

const API = 'https://wtfjeflnyuofarpopzjy.supabase.co/functions/v1/api/';

// Dette kommer den som har fått en hamster til uten kode. Hver lenke har sin egen, lange nøkkel etter #.
// Verkstedet har egen innlogging. Filene i css, js og assets er ikke hemmelige.
const APENT = [
  /^\/(frekk\/)?(css|js|assets)\//, /^\/bilder\//, /^\/verksted(\/|$)/,
  /^\/(frekk\/)?(hilsen|adresse|bestilling|personvern)(\.html)?$/, /^\/(robots\.txt|favicon\.ico)$/,
  /^\/api\/(hilsen|adresse|min|inn|ut|meg|invitasjon|verksted|venteliste)(\/|$)/, /^\/api\/betaling\/(retur|ny)$/      // Vipps kan åpne en annen nettleser enn den kunden handlet i
];

const esc = (s) => String(s).replace(/[&<>"']/g, (t) => '&#' + t.charCodeAt(0) + ';');

/* Døra: det første alle ser til butikken åpner. Her setter folk seg på ventelisten, og den som har en kode, slipper inn. Hver nettside har sin egen, og hamsteren spør på magen. */
const DORER = {
  varm: { rot: '/', farge: '#e2e8da', alt: 'En trøtt, heklet hamster med «Hvem der?» brodert på magen', b: 800, h: 1000, tittel: 'Hvem er det som banker på?',
    tekst: 'Snart kan du få heklet en hamster med dine egne ord på magen. Legg igjen e-posten din, så sier vi fra når du kan bestille.', meld: 'Si fra til meg', takk: 'Så hyggelig. Vi skriver til deg når vi åpner.', harKode: 'Har du fått en kode?', knapp: 'Kom inn', feil: 'Den koden stemte ikke. Prøv en gang til.',
    stil: `.dor{background:var(--lav)}.dor-bilde{background:#d5ccc0}.dor-bilde img{width:100%;height:100%;object-fit:cover;object-position:50% 60%}
@media(max-width:799px){.dor-bilde{height:46svh;min-height:270px}.dor-bilde img{object-position:50% 50%}}@media(max-width:799px) and (max-height:720px){.dor-bilde img{object-position:50% 36%}}
.dor{position:relative}
.dor::before{content:"";position:absolute;z-index:2;background:var(--traad);left:0;right:0;top:calc(max(46svh,270px) - 12px);height:23px;-webkit-mask:var(--som) repeat-x;mask:var(--som) repeat-x}
@media(min-width:560px) and (max-width:799px){.dor-bilde{height:54svh}.dor-bilde img{object-position:50% 56%}.dor::before{top:calc(max(54svh,270px) - 12px)}}
@media(min-width:800px){.dor-bilde{height:100svh;position:sticky;top:0}.dor-inn{max-width:52rem}.dor .field{max-width:26rem}.dor h1{font-size:clamp(2.5rem,4.4vw,4.6rem)}.dor::before{left:calc(50% - 12px);right:auto;top:0;bottom:0;width:23px;height:auto;-webkit-mask:var(--som-ned) repeat-y;mask:var(--som-ned) repeat-y}}` },
  frekk: { rot: '/frekk/', farge: '#ff8db7', alt: 'En heklet hamster i oppstilling, med «Kode?» brodert på magen', b: 636, h: 900, tittel: 'Ingen kode? Ingen hamster.',
    tekst: 'Ikke ennå, i hvert fall. Snart kan du sende en hamster som sier det du ikke tør. Legg igjen e-posten din, så tipser vi deg når vi åpner.', meld: 'Tips meg', takk: 'Notert. Du hører fra oss når vi åpner. Ikke forlat byen.', harKode: 'Jeg har en kode', knapp: 'Slipp meg inn', feil: 'Feil kode. Prøv igjen, den ser på.',
    stil: `.dor{background:var(--gul)}.dor-bilde{--rad:74px;display:grid;grid-template-rows:100%;place-items:end center;background:repeating-linear-gradient(to top,transparent 0 calc(var(--rad) - 4px),var(--blekk) calc(var(--rad) - 4px) var(--rad)) var(--rosa);border-bottom:var(--strek)}
.dor-bilde img{height:88%;width:auto;max-width:86%;object-fit:contain;object-position:50% 100%}.dor h1{font-size:clamp(2.6rem,11vw,4.4rem)}
@media(max-width:799px){.dor-bilde{height:46svh;min-height:270px}}@media(min-width:800px){.dor-bilde{--rad:150px;border-bottom:0;border-right:var(--strek)}.dor-bilde img{height:78%}}` }
};
const side = (url, feil, til = '/', skrev = '') => {
  const d = /^\/frekk(\/|$)/.test(til) ? DORER.frekk : DORER.varm;
  return `<!doctype html><html lang="nb"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="${d.farge}">
<title>${d.tittel} | Heklahamster.no</title>
<meta property="og:title" content="${d.tittel}"><meta property="og:description" content="${d.tekst}"><meta property="og:image" content="${url.origin}${d.rot}assets/del.jpg">
<link rel="icon" href="${d.rot}assets/ikon.svg" type="image/svg+xml"><link rel="apple-touch-icon" href="${d.rot}assets/ikon-180.png">
<link rel="stylesheet" href="${d.rot}css/skrifter.css"><link rel="stylesheet" href="${d.rot}css/style.css">
<style>
@view-transition{navigation:none}
.dor{min-height:100svh;display:grid;grid-template-rows:auto 1fr}.dor-bilde{overflow:hidden}.dor-bilde img{display:block}
.dor-inn,.dor form{display:flex;flex-direction:column;align-items:flex-start;gap:16px;width:100%}.dor-inn{max-width:30rem;box-sizing:border-box;padding:26px max(24px,env(safe-area-inset-right)) 40px max(24px,env(safe-area-inset-left))}
.dor h1{margin:6px 0 0}.dor p{margin:0}.dor .field{width:100%;margin-top:6px}.dor .btn{margin-top:6px}.dor .err,.dor .takk{font-weight:600}.dor .smaa{font-size:.95rem}.dor .smaa a{color:inherit}.dor .hel{white-space:nowrap}.dor [hidden]{display:none}
.dor details{width:100%}.dor summary{display:inline-block;padding:10px 0;font-weight:600;cursor:pointer;text-decoration:underline;text-underline-offset:4px;list-style:none}.dor summary::-webkit-details-marker{display:none}
@media(min-width:800px){.dor{grid-template:1fr/minmax(0,1fr) minmax(0,1fr)}.dor-inn{align-self:center;padding:48px clamp(32px,6vw,96px);max-width:38rem;gap:20px}}
@media(min-width:1200px){.dor-inn>p:not(.logo){font-size:1.2rem;line-height:1.5}}
${d.stil}
</style></head><body><main class="dor"><div class="dor-bilde"><img src="${d.rot}assets/dor.webp" width="${d.b}" height="${d.h}" alt="${d.alt}"></div>
<div class="dor-inn">
<p class="logo">heklahamster<span>.</span>no</p><h1>${d.tittel.replace('? ', '?<br>')}</h1><p>${d.tekst.replace('e-posten', '<span class="hel">e-posten</span>')}</p>
<form id="vent" novalidate><div class="field"><label for="epost">E-posten din</label><input id="epost" name="epost" type="email" autocomplete="email" inputmode="email" maxlength="254" enterkeyhint="send" required></div>
<p class="err" id="ventFeil" role="alert" hidden></p><button class="btn btn-ink btn-big" type="submit">${d.meld}</button>
<p class="smaa">Vi bruker den bare til å si fra når vi åpner, og sletter den etterpå. <a href="/personvern.html${d.rot === '/' ? '' : '?frekk'}">Personvern</a></p></form>
<p class="takk" id="ventTakk" role="status"></p>
<details${feil ? ' open' : ''}><summary>${d.harKode}</summary><form method="post" action="/__kode">
<div class="field"><label for="kode">Koden du har fått</label><input id="kode" name="kode" type="text" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="go" required value="${esc(skrev.slice(0, 60))}"${feil ? ' autofocus aria-invalid="true" aria-describedby="kodeFeil"' : ''}></div>
${feil ? `<p class="err" id="kodeFeil" role="alert">${d.feil}</p>` : ''}
<input type="hidden" name="til" id="til" value="${esc(til)}"><button class="btn btn-ink btn-big" type="submit">${d.knapp}</button></form></details>
<p class="smaa">Bildet er en illustrasjon.</p></div></main>
<script>(function(){var f=document.getElementById('vent'),i=f.elements.epost,e=document.getElementById('ventFeil'),b=f.querySelector('button');
function vis(t){e.textContent=t;e.hidden=!t;if(t){i.setAttribute('aria-invalid','true');i.setAttribute('aria-describedby','ventFeil')}else i.removeAttribute('aria-invalid')}
f.addEventListener('submit',function(h){h.preventDefault();vis('');b.disabled=true;
fetch('/api/venteliste',{method:'POST',headers:{'content-type':'application/json','x-hh':'1'},body:JSON.stringify({epost:i.value,fra:new URLSearchParams(location.search).get('fra')||'',side:'${d.rot === '/' ? 'varm' : 'frekk'}'})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw j.feil})}).then(function(){f.hidden=true;document.getElementById('ventTakk').textContent=${JSON.stringify(d.takk)}}).catch(function(x){b.disabled=false;vis(x&&x.melding||'Vi får ikke kontakt akkurat nå. Prøv igjen om litt.');i.focus()})})})();
if (location.pathname !== '/__kode') document.getElementById('til').value = location.pathname + location.search + location.hash;</script></body></html>`;
};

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
    return feil(502, 'server', 'Vi får ikke kontakt akkurat nå. Det du har skrevet, er trygt. Prøv igjen om litt.');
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

  // HH_APEN=ja hos Netlify åpner butikken for alle. Til da må man ha koden.
  if (Netlify.env.get('HH_APEN') !== 'ja' && !APENT.some((m) => m.test(url.pathname))) {
    const kode = Netlify.env.get('HH_KODE');
    if (!kode) return html(side(url, false, url.pathname), 503);
    const nokkel = await hash('heklahamster:' + kode);
    if (url.pathname === '/__kode') {
      if (request.method !== 'POST') return Response.redirect(url.origin + '/', 303);
      const skjema = await request.formData();
      // Tilbake til siden de ville til. Bare stier på vårt eget nettsted.
      let til = '/';
      try { const u = new URL(String(skjema.get('til') || '/'), url.origin); if (u.origin === url.origin && !u.pathname.startsWith('//')) til = u.pathname + u.search + u.hash; } catch { /* til forsiden */ }
      const skrev = String(skjema.get('kode') || '').trim();
      if (skrev !== kode) return html(side(url, true, til, skrev), 401);
      return new Response(null, { status: 303, headers: {
        location: til, 'cache-control': 'no-store',
        'set-cookie': `hh_kode=${nokkel}; Path=/; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax`
      } });
    }
    if (kake(request, 'hh_kode') !== nokkel) return erApi ? feil(401, 'kode', 'Du må ha koden for å bestille. Last siden på nytt.') : html(side(url, false, url.pathname + url.search), 200);      // 200, ellers viser ikke Messenger og SMS bilde og tekst når noen deler lenken
  }
  return erApi ? api(request, context, url) : context.next();
};

export const config = { path: '/*' };
