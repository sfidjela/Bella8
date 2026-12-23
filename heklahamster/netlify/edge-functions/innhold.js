// Det som er endret i verkstedet (priser, tekster, hamstere), servert som en liten skriptfil før nettsiden tegnes.
// Netlify husker svaret i ett minutt og fornyer det i bakgrunnen, så ingen kunde venter på databasen.
// Svarer ikke Supabase, bruker nettsiden det som står i js/config.js.
const API = 'https://wtfjeflnyuofarpopzjy.supabase.co/functions/v1/api/';
const js = (data, hoder) => new Response('window.HH=window.HH||{};HH.innhold=' + JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, '') + ';', {
  headers: { 'content-type': 'text/javascript; charset=utf-8', ...hoder }
});

export default async (request) => {
  const url = new URL(request.url), side = url.searchParams.get('side') === 'frekk' ? 'frekk' : 'varm';
  const fersk = url.searchParams.has('fersk');       // forhåndsvisningen i verkstedet skal se endringen med en gang
  try {
    const r = await fetch((Netlify.env.get('HH_API') || API) + 'innhold?side=' + side, {
      signal: AbortSignal.timeout(2500), headers: { 'x-hh-dor': Netlify.env.get('HH_DOR') || '' }
    });
    if (!r.ok) throw new Error(String(r.status));
    return js(await r.json(), fersk ? { 'cache-control': 'no-store' } : {
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': 'public, s-maxage=60, stale-while-revalidate=86400', 'netlify-vary': 'query=side|fersk'
    });
  } catch (e) {
    console.error('innhold', e?.message || e);
    return js(null, { 'cache-control': 'no-store' });
  }
};
export const config = { path: '/js/innhold.js', cache: 'manual' };
