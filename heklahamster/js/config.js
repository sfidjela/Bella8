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
  // look: utsnittene i «Se nærmere» på forsiden, som [x %, y %, forstørrelse]. Uten look vises hele bildet.
  // bred: hvor bred lappen er i forhold til høyden. Smale hamstere får smale lapper. Uten bred brukes 0.8.
  hamsterTexts: {
    skjev: { line: 'Det ene øyet ser på deg. Det andre ser etter kaffe.', bred: 0.8, look: { oyne: [48, 25, 1.9], nese: [53, 33, 3.4], fot: [54, 85, 1.7] } },
    polse: { line: 'Står ikke rett. Prøver ikke heller.', bred: 0.6, look: { oyne: [56, 24, 2.6], nese: [54, 29, 3.8], fot: [48, 89, 2] } },
    glis: { line: 'Vet noe om deg. Sier det ikke til noen.', bred: 0.78, look: { oyne: [52, 33, 2.1], nese: [52, 39, 3.6], fot: [50, 84, 1.9] } },
    stripe: { line: 'Har kledd seg pent. Står fortsatt på skrå.', bred: 0.72, look: { oyne: [41, 30, 2.5], nese: [43, 34, 3.8], fot: [58, 87, 2] } },
    lang: { line: 'Nesten bare mage.', bred: 0.5, look: { oyne: [52, 15, 2.4], nese: [53, 19, 3.6], fot: [52, 93, 2] } },
    tann: { line: 'Har én tann og viser den til alle.', bred: 0.76, look: { oyne: [49, 29, 2.2], nese: [50, 34, 3.6], fot: [50, 85, 1.8] } },
    banan: { line: 'Skulle bare bøye seg litt. Ble stående sånn.', bred: 0.62, look: { oyne: [53, 28, 2.4], nese: [51, 35, 3.8], fot: [49, 86, 1.9] } },
    bust: { line: 'Har ikke gredd seg i dag. Eller i går.', bred: 0.86, look: { oyne: [48, 35, 2.2], nese: [53, 38, 3.4], fot: [56, 95, 1.7] } },
    klump: { line: 'Rød på nesen. Sier at det er pollen.', bred: 0.8, look: { oyne: [49, 33, 2.4], nese: [51, 39, 3.6], fot: [55, 83, 1.9] } },
    rest: { line: 'Har genseren på innendørs også.', bred: 0.7, look: { oyne: [48, 28, 2.3], nese: [51, 33, 3.8], fot: [52, 85, 1.9] } },
    feit: { line: 'Har noe i kinnene og vil ikke si hva.', bred: 1.02, look: { oyne: [52, 37, 2.6], nese: [52, 42, 3.8], fot: [53, 75, 2] } },
    trott: { line: 'Sover litt mens du leser dette.', bred: 0.68, look: { oyne: [46, 31, 2.5], nese: [48, 37, 3.8], fot: [52, 85, 1.9] } }
  },

  embroiderySuggestions: ['Glad i deg', 'Du er savnet', 'Takk for deg', 'God bedring', 'Heia deg', 'Klem fra meg']
};
