/* Heklahamster – konfigurasjon.
   Alt som skal byttes ut før lansering står her: pris, flagg, grenser og produktene. */
'use strict';
window.HH = window.HH || {};

HH.config = {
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

  /* belly: hvor broderingen plasseres på bildet (prosent av bildet).
     model: hvor broderingen festes på 3D-modellen (punkt og retning på magen). */
  products: [
    {
      id: 'lang', name: 'Langhamsteren', nameHtml: 'Lang&shy;hamsteren',
      line: 'Litt for lang. Litt for stolt.',
      grade: '3−', remark: 'Fulgte ikke oppskriften.',
      tint: 'rosa', belly: { x: 50, y: 60, w: 30 }, model: { pos: '0 -0.17 0.19', normal: '0 0 1' },
      cut: { ar: '348 / 943', x: 50, y: 57, w: 66 }
    },
    {
      id: 'skjev', name: 'Skjevehamsteren', nameHtml: 'Skjeve&shy;hamsteren',
      line: 'Noe gikk galt. Vi vet ikke hva.',
      grade: '2+', remark: 'Ser i to retninger. Finner ingen av dem.',
      tint: 'blaa', belly: { x: 53, y: 68, w: 36 }, model: { pos: '0 -0.26 0.59', normal: '0 0 1' },
      cut: { ar: '590 / 885', x: 49, y: 71, w: 50 }
    },
    {
      id: 'bust', name: 'Bustehamsteren', nameHtml: 'Buste&shy;hamsteren',
      line: 'Har hatt en vanskelig uke.',
      grade: '2', remark: 'Garnet tok slutt. Tålmodigheten også.',
      tint: 'gul', belly: { x: 50, y: 66, w: 42 }, model: { pos: '0 -0.32 0.48', normal: '0 0 1' },
      cut: { ar: '670 / 913', x: 50, y: 64, w: 52 }
    },
    {
      id: 'feit', name: 'Tjukkhamsteren', nameHtml: 'Tjukk&shy;hamsteren',
      line: 'Liten kropp. Store problemer.',
      grade: '4−', remark: 'Overraskende rund. Mistenkelig fornøyd.',
      tint: 'fersken', belly: { x: 50, y: 69, w: 32 }, model: { pos: '0 -0.27 0.88', normal: '0 0 1' },
      cut: { ar: '671 / 673', x: 50, y: 68, w: 48 }
    }
  ],

  embroiderySuggestions: ['Din lille idiot', 'Hvorfor?', 'Unnskyld', 'Gratulerer, antar vi', 'Dette er din feil', 'Jeg prøvde']
};

/* Prisen for en bestilling. Samme regnestykke må gjøres på serveren. */
HH.priceOf = function (draft) {
  var emb = String(draft.embroidery || '').trim() ? HH.config.embroideryPriceNok : 0;
  var c = HH.config;
  return { base: c.priceNok, embroidery: emb, shipping: c.shippingNok, total: c.priceNok + emb + c.shippingNok };
};

HH.product = function (id) {
  return HH.config.products.find(function (p) { return p.id === id; }) || null;
};

/* Teller synlige tegn (ikke UTF-16-enheter), slik at emoji og æøå telles som ett tegn. */
HH.chars = function (text) {
  if (window.Intl && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter('nb', { granularity: 'grapheme' }).segment(text), function (s) { return s.segment; });
  }
  return Array.from(text);
};
HH.clampChars = function (text, max) {
  var c = HH.chars(text.replace(/[\r\n]+/g, ' '));
  return c.length > max ? c.slice(0, max).join('') : c.join('');
};

HH.esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};

/* Skriftstørrelse for broderingen: kort tekst broderes stort, lang tekst smått.
   Enhet: prosent av bildebredden. */
HH.stitchSize = function (product, text) {
  var w = product.belly.w;
  var longest = String(text || '').split(/\s+/).reduce(function (m, word) { return Math.max(m, HH.chars(word).length); }, 3);
  return Math.max(6.5, Math.min(13, (2.3 * w) / longest)).toFixed(2);
};

/* Hamsterbilde med brodert tekst. Brukes i forhåndsvisning, oppsummering og på hilsensiden. */
HH.hamsterFigure = function (product, embroidery, opts) {
  opts = opts || {};
  var b = product.belly;
  var text = embroidery || '';
  return '<figure class="hamster tint-' + product.tint + (opts.cls ? ' ' + opts.cls : '') + '">' +
    '<img src="' + HH.config.img(product.id) + '" alt="' + HH.esc(product.name) + ', en rar heklet hamster" width="800" height="1000"' + (opts.lazy ? ' loading="lazy"' : '') + '>' +
    '<span class="stitch" data-stitch style="left:' + b.x + '%;top:' + b.y + '%;max-width:' + b.w + '%;width:max-content;--fs:' + HH.stitchSize(product, text) + '"' + (text ? '' : ' hidden') + '>' + HH.esc(text) + '</span>' +
    '</figure>';
};

/* Frittstående hamster (uten bakgrunn) med tekst på magelappen. Brukes i toppen og i eskeåpningen. */
HH.cutout = function (product, text) {
  var c = product.cut;
  var longest = String(text || '').split(/\s+/).reduce(function (m, w) { return Math.max(m, HH.chars(w).length); }, 4);
  return '<span class="cut" style="--ar:' + c.ar + '"><img src="' + HH.config.img('kutt-' + product.id) + '" alt="' + HH.esc(product.name) + '">' +
    '<span class="cut-lapp"' + (text ? '' : ' hidden') + ' style="--x:' + c.x + '%;--y:' + c.y + '%;--w:' + c.w + '%;--fs:' + Math.min(13, 1.35 * c.w / longest).toFixed(2) + '">' + HH.esc(text) + '</span></span>';
};
