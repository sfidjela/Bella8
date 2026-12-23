// Legger inn noen prøvebestillinger gjennom det samme API-et som nettsidene bruker, så verkstedet ikke er tomt.
//   node tools/demo-ordrer.mjs http://localhost:4173 hamster
const [base = 'http://localhost:4173', kode = 'hamster'] = process.argv.slice(2);
const inn = await fetch(base + '/__kode', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ kode }) });
const cookie = inn.headers.getSetCookie().map((k) => k.split(';')[0]).join('; ');
if (!cookie) throw new Error('Koden stemte ikke');
const post = async (vei, d) => { const r = await fetch(base + '/api/' + vei, { method: 'POST', body: JSON.stringify(d), headers: { 'content-type': 'application/json', 'x-hh': '1', cookie } }); const j = await r.json(); if (!r.ok) throw new Error(vei + ': ' + JSON.stringify(j)); return j; };
const har = (navn, adresse, postnr, sted) => ({ modus: 'har', navn, adresse, postnr, sted }), spor = (navn, mobil) => ({ modus: 'spor', navn, mobil });
const tekst = (t, avsender) => ({ type: 'tekst', tekst: t, visAvsender: !!avsender, avsender: avsender || '' });
const liste = [
  ['varm', 'stripe', 'Du er savnet', har('Ingrid Prøve', 'Eksempelveien 4', '7030', 'Trondheim'), tekst('Hei Ingrid!\nVi tenker på deg i nybygget.', 'Alle i fjerde etasje')],
  ['frekk', 'glis', 'Dette er din feil', har('Jonas Prøve', 'Testgata 12', '0170', 'Oslo'), tekst('Du vet hva dette gjelder.')],
  ['varm', 'bust', 'God bedring', spor('Aud Prøve', '40000001'), tekst('Klem fra oss alle.', 'Søstrene')],
  ['frekk', 'polse', 'Hvorfor?', har('Marte Prøve', 'Liksomveien 8', '5006', 'Bergen'), tekst('')],
  ['varm', 'trott', '', har('Per-Arne Prøve', 'Eksempelstien 22', '9008', 'Tromsø'), tekst('Hvil deg litt.', 'Mona')],
  ['varm', 'skjev', 'Takk for deg', har('Leila Prøve', 'Testbakken 3', '4010', 'Stavanger'), tekst('Du er den beste kollegaen.')]
];
const ut = [];
for (const [side, hamster, brodering, mottaker, hilsen] of liste) ut.push(await post('bestilling', { klientRef: crypto.randomUUID(), side, hamster, brodering, visteSum: (await (await fetch(base + '/api/innhold?side=' + side, { headers: { cookie } })).json()).priser.hamster, kjoper: 'Kari Prøve', epost: 'prove@eksempel.no', hilsen, mottaker }));
console.log(ut.map((o) => o.nr + '  ' + o.side + '  ' + o.hamster + '  «' + o.brodering + '»').join('\n'));
if (process.argv[4] === '--lenker') console.log(JSON.stringify(ut.map((o) => ({ nr: o.nr, hilsen: o.hilsenNokkel, adresse: o.adresseNokkel, min: o.bestillingNokkel }))));
