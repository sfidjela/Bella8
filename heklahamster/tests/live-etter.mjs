// Ser at det nye er ute, uten å lage noen bestilling. node live-etter.mjs <adresse> <kode>
const [base, kode] = process.argv.slice(2); let feil = 0; const er = (navn, ok, mer) => { if (!ok) feil++; console.log((ok ? '  ok   ' : '  FEIL ') + navn + (ok ? '' : ' → ' + JSON.stringify(mer).slice(0, 300))); };
const inn = await fetch(base + '/__kode', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ kode }) }), cookie = inn.headers.getSetCookie().map((k) => k.split(';')[0]).join('; ');
const hent = async (vei) => { const r = await fetch(base + vei, { headers: { cookie } }); return { s: r.status, t: await r.text(), h: r.headers }; };
const post = async (vei, d) => { const r = await fetch(base + '/api/' + vei, { method: 'POST', body: JSON.stringify(d), headers: { 'content-type': 'application/json', 'x-hh': '1', cookie } }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
er('koden slipper inn', !!cookie, inn.status);
for (const side of ['varm', 'frekk']) { const r = await post('innhold', {}), g = await hent('/api/innhold?side=' + side), j = JSON.parse(g.t); er('innholdet kommer fra databasen: ' + side, g.s === 200 && j.priser?.hamster === 449 || /449/.test(g.t), g.t.slice(0, 200)); }
const varm = await hent('/'), frekk = await hent('/frekk/'); er('begge nettsidene spør om navnet', /buyerName|kjoper|Navnet ditt/i.test(varm.t) && /buyerName|kjoper|Navnet ditt/i.test(frekk.t), [varm.s, frekk.s]);
const v = await hent('/verksted/js/ordrer.js'), u = await hent('/verksted/js/utskrift.js'), l = await hent('/verksted/lapp.html'); er('Verkstedet er det nye', /gjor-forst/.test(v.t) && /uj-notat/.test(u.t) && l.s === 200, [v.s, u.s, l.s]);
// Verken navn eller e-post: den nye basen spør om navnet, den gamle ville spurt om e-posten. Ingen bestilling blir laget.
const b = await post('bestilling', { klientRef: crypto.randomUUID(), side: 'varm', hamster: 'stripe', brodering: '', visteSum: 449, kjoper: '', epost: '', hilsen: { type: 'tekst', tekst: '', visAvsender: false, avsender: '' }, mottaker: { modus: 'har', navn: 'x', adresse: 'x', postnr: '0150', sted: 'Oslo' } });
er('databasen krever navnet til kjøperen', b.s === 400 && b.j.feil?.felt === 'kjoper', b);
const h = await post('hilsen', { nokkel: '0'.repeat(38) + '.lapp' }); er('en ukjent merkelapp sier fra', h.s === 404, h);
const m = await post('verksted/lapper', { ids: [] }); er('arkene er bare for dem som er logget inn', m.s === 401, m);
console.log(feil ? feil + ' feil' : 'alt i orden'); process.exit(feil ? 1 : 0);
