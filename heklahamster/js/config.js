/* Heklahamster – konfigurasjon.
   Alt som skal byttes ut før lansering står her: pris, flagg, grenser og produktene. */
'use strict';
window.HH = window.HH || {};

HH.config = {
  brand: 'varm',              // hvilken nettside: 'varm' (roten) eller 'frekk' (frekk/)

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
    return (HH.assets && HH.assets[name]) || 'assets/' + name + '.webp';
  },

  // 3D-modeller og visningsbiblioteket (lastes først i steg 2).
  modelViewerSrc: 'js/vendor/model-viewer.min.js',
  model: function (id) { return 'assets/3d/' + id + '.glb'; },

  // Tekstene denne nettsiden bruker om hver hamster. Bilder og mål ligger i js/hamstere.js.
  hamsterTexts: {
    skjev: { line: 'Går sine egne veier, og finner alltid hjem.' },
    polse: { line: 'Lener seg gjerne på noen.' },
    glis: { line: 'Blir glad av å se deg.' },
    stripe: { line: 'Går i sin fineste genser hver dag.' },
    lang: { line: 'Strekker seg litt lenger for andre.' },
    tann: { line: 'Én tann, og et stort smil.' },
    banan: { line: 'Bøyer seg etter dem den er glad i.' },
    bust: { line: 'Bustete på utsiden, myk hele veien inn.' },
    klump: { line: 'Laget for å bli holdt rundt.' },
    rest: { line: 'Alt garnet som ble til overs, fikk bli med.' },
    feit: { line: 'Rund i formen og varm i hjertet.' },
    trott: { line: 'Hviler litt. Det er lov.' }
  },

  embroiderySuggestions: ['Glad i deg', 'Du er savnet', 'Takk for deg', 'God bedring', 'Heia deg', 'Tenker på deg']
};
