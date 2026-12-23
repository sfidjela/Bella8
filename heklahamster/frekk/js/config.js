/* Heklahamster – konfigurasjon.
   Alt som skal byttes ut før lansering står her: pris, flagg, grenser og produktene. */
'use strict';
window.HH = window.HH || {};

HH.config = {
  brand: 'frekk',              // hvilken nettside: 'varm' (roten) eller 'frekk' (frekk/)
  view3dFirst: true,

  // FUNKSJONSFLAGG
  paymentEnabled: false,      // Ikke sett til true før Vipps/Stripe er konfigurert og godkjent.
  demo: true,                 // Viser demo-merking og lagrer alt lokalt i nettleseren.

  // PRIS (besluttet 16.11.2026)
  priceNok: 249,             // hamster med QR-hilsen
  embroideryPriceNok: 79,     // tillegg for brodering
  shippingNok: 59,            // frakt i hele Norge

  // PRODUKTFAKTA
  sizeCm: 12,
  shipWithinDays: 5,          // virkedager fra bestilling til den sendes

  // Adresseoppslag: Kartverkets åpne adresseregister. Tom streng slår det av.
  addressApi: 'https://ws.geonorge.no/adresser/v1/sok',
  priceIsPlaceholder: false,

  // GRENSER – må også valideres på serveren når backend kobles til.
  embroideryMax: 20,
  greetingTextMax: 500,
  audioMaxSeconds: 60,
  audioMaxBytes: 10 * 1024 * 1024,
  videoMaxBytes: 50 * 1024 * 1024,

  // QR-lenker. Tom streng = samme mappe som nettsiden (hilsen.html#<token>).
  greetingBaseUrl: '',
  addressBaseUrl: '',         // tilsvarende for adresse.html#<token>
  // Settes til true av forhåndsvisningsbygget, der alt ligger i én fil.
  singleFile: false,

  shopUrl: 'https://heklahamster.no',   // det kunden deler videre
  contactEmail: 'hei@heklahamster.no', // eksempel – ikke opprettet ennå

  // Bildestier. Forhåndsvisningsbygget bytter disse ut med innebygde bilder.
  img: function (name) {
    return (HH.assets && HH.assets[name]) || (/^kutt-/.test(name) ? 'assets/' : '../assets/') + name + '.webp';
  },

  // 3D-modeller og visningsbiblioteket (lastes først i steg 2).
  modelViewerSrc: '../js/vendor/model-viewer.min.js',
  model: function (id) { return '../assets/3d/' + id + '.glb'; },

  // Tekstene denne nettsiden bruker om hver hamster. Bilder og mål ligger i js/hamstere.js.
  hamsterTexts: {
    skjev: { line: 'Noe gikk galt. Vi vet ikke hva.', grade: '2+', remark: 'Ser i to retninger. Finner ingen av dem.' },
    polse: { line: 'En pølse med ører. Vi sier det som det er.', grade: '3', remark: 'Mistenkt for å være en sokk.' },
    glis: { line: 'Smiler. Ingen har spurt hvorfor.', grade: '4−', remark: 'Ser alt. Forstår lite.' },
    stripe: { line: 'Rømte fra noe. Trolig med god grunn.', grade: '3+', remark: 'Klarte ikke å stå rett til fotografering.' },
    lang: { line: 'Litt for lang. Litt for stolt.', grade: '3−', remark: 'Fulgte ikke oppskriften.' },
    tann: { line: 'Én tann. Null planer.', grade: '2+', remark: 'Tannlegen har gitt opp.' },
    banan: { line: 'Bøyd av livet. Og av fyllet.', grade: '3−', remark: 'Garnenden er en del av designet. Nå.' },
    bust: { line: 'Har hatt en vanskelig uke.', grade: '2', remark: 'Garnet tok slutt. Tålmodigheten også.' },
    klump: { line: 'Er dette en hamster? Vi har stemt over det.', grade: '2', remark: 'Nesen kom fra et annet prosjekt.' },
    rest: { line: 'Vi gikk tom for garn. Tre ganger.', grade: '3', remark: 'Tydelig laget av flere som ikke snakket sammen.' },
    feit: { line: 'Liten kropp. Store problemer.', grade: '4−', remark: 'Overraskende rund. Mistenkelig fornøyd.' },
    trott: { line: 'Orker ikke dette heller.', grade: '4', remark: 'Sovnet under vurderingen.' }
  },

  embroiderySuggestions: ['Din lille idiot', 'Hvorfor?', 'Unnskyld', 'Gratulerer, antar vi', 'Dette er din feil', 'Jeg prøvde']
};
