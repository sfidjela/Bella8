/* Heklahamster – konfigurasjon.
   Alt som skal byttes ut før lansering står her: pris, flagg, grenser og produktene. */
'use strict';
window.HH = window.HH || {};

HH.config = {
  brand: 'frekk',              // hvilken nettside: 'varm' (roten) eller 'frekk' (frekk/)
  view3dFirst: false,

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
    return (HH.assets && HH.assets[name]) || (/^(kutt-|mistenkte|filt)/.test(name) ? 'assets/' : '../assets/') + name + '.webp';
  },

  // 3D-modeller og visningsbiblioteket (lastes først i steg 2).
  modelViewerSrc: '../js/vendor/model-viewer.min.js',
  model: function (id) { return '../assets/3d/' + id + '.glb'; },

  // Tekstene denne nettsiden bruker om hver hamster. Bilder og mål for den varme siden ligger i js/hamstere.js.
  // Vitsen er alltid hamsteren, avsenderen eller mottakeren, aldri den som har heklet den.
  // line: kort omtale. mark: kjennetegn. alibi: hva den sier selv. garn: fargen på garnavtrykket.
  // cut: utklippet i frekk/assets. ar: bredde / høyde. x, y, w (og h): plassen på magen, i prosent av bredden.
  hamsterTexts: {
    skjev: { line: 'Så ingenting. Så det to steder.', mark: 'Ett øye på deg, ett på døra.', alibi: '«Jeg så ingenting. Og jeg så det fra to kanter.»', garn: '#b4622a',
      cut: { ar: '594 / 866', x: 56, y: 71, w: 58 } },
    polse: { line: 'Nekter for å være en pølse. Vi hadde ikke spurt.', mark: 'Lang, grå og litt for nær deg i køen.', alibi: '«Jeg lå i kjøleskapet.» Angret på formuleringen.', garn: '#85837f',
      cut: { ar: '468 / 851', x: 41, y: 73, w: 55 } },
    glis: { line: 'Smiler på en måte som får folk til å kjenne etter lommeboka.', mark: 'Samme uttrykk i bryllup og begravelse.', alibi: 'Smilte i stedet for å svare.', garn: '#7f8f45',
      cut: { ar: '549 / 777', x: 48, y: 74, w: 66 } },
    stripe: { line: 'Hevder at stripene er en genser.', mark: 'Røde striper fra øre til fot.', alibi: 'Hadde akkurat gått da det skjedde, som alltid.', garn: '#b0402f',
      cut: { ar: '544 / 807', x: 62, y: 74, w: 58 } },
    lang: { line: 'Kommer inn i rommet i to omganger.', mark: 'To tenner og ingen midje.', alibi: 'Var på kjøkkenet og i stua samtidig.', garn: '#d9b48a',
      cut: { ar: '367 / 967', x: 46, y: 65, w: 66, h: 86 } },
    tann: { line: 'Har én tann og bruker den på det meste.', mark: 'Én tann, litt til høyre.', alibi: 'Var hos tannlegen. Det gikk fort.', garn: '#c8922f',
      cut: { ar: '508 / 775', x: 49, y: 74, w: 68 } },
    banan: { line: 'Lener seg inn når du spiser.', mark: 'Bøyd som en banan, men blå.', alibi: '«Jeg bare sto sånn.»', garn: '#5d7690',
      cut: { ar: '462 / 821', x: 44, y: 72, w: 52 } },
    bust: { line: 'Har nettopp våknet. Klokka er fire.', mark: 'Frisyre som etter en ferjetur på dekk.', alibi: 'Lå og sov, og det tror vi på.', garn: '#dcb676',
      cut: { ar: '769 / 942', x: 52, y: 74, w: 50 } },
    klump: { line: 'Gråter ikke, den er bare forkjølet.', mark: 'Rød nese hele året.', alibi: 'Var hjemme med snue hele juli.', garn: '#cf8f86',
      cut: { ar: '504 / 733', x: 51, y: 73, w: 74 } },
    rest: { line: 'Kledde på seg i mørket og står for det.', mark: 'Brun, grønn og hvit, og mener at det er et antrekk.', alibi: 'Har tre forklaringer, én per farge.', garn: '#6f8f70',
      cut: { ar: '483 / 798', x: 51, y: 75, w: 68 } },
    feit: { line: 'Har noe i kinnene som den ikke vil snakke om.', mark: 'Fulle kinn og rolig puls.', alibi: '«Mmmf.»', garn: '#a85b20',
      cut: { ar: '527 / 510', x: 51, y: 71, w: 52, h: 29 } },
    trott: { line: 'Skulle bare hvile øynene, og det var i mars.', mark: 'Øynene åpner klokka ti.', alibi: 'Sovnet under avhøret.', garn: '#cdbfa6',
      cut: { ar: '483 / 780', x: 57, y: 75, w: 64 } }
  },

  // Seksjonen «Mistenk alle», fra venstre mot høyre i bildet.
  suspects: [
    { who: 'Broren din', why: 'Du fikk det største rommet.', says: 'Nektet og lo i samme setning.' },
    { who: 'Kollegaen', why: 'Du tok den siste kaffen og sa ingenting.', says: 'Skylder på regnskap.' },
    { who: 'Naboen', why: 'Hekken.', says: 'Sier den vokser av seg selv.' },
    { who: 'Bestevennen', why: 'Trenger ikke motiv.', says: 'Har gjort det før.' },
    { who: 'Mamma', why: 'Du ringer for sjelden.', says: 'Spurte om du spiser nok.' }
  ],

  embroiderySuggestions: ['Din lille idiot', 'Hvorfor?', 'Du vet hva du gjorde', 'Unnskyld', 'Gratulerer, antar vi', 'Dette er din feil', 'Det var ikke meg']
};
