/* Heklahamster – det som er likt for begge nettsidene (den varme i roten, den frekke i frekk/).
   Lastes etter hamstere.js og nettsidens egen config.js. */
'use strict';

/* Setter sammen nettsiden: det som står i config.js og hamstere.js, og oppå det alt som er endret i verkstedet (HH.innhold).
   Kjøres én gang når siden lastes, og en gang til hvis prisen har endret seg mens kunden handlet. */
HH.applyContent = function () {
  var c = HH.config, i = HH.innhold;
  if (i) {
    c.priceNok = i.priser.hamster; c.embroideryPriceNok = i.priser.brodering; c.shippingNok = i.priser.frakt;
    c.shipWithinDays = i.levering.virkedager; c.shipLatest = i.levering.senest; c.sizeCm = i.storrelseCm;
    c.embroiderySuggestions = i.forslag; c.shop = i.butikk; c.company = i.firma; c.made = i.laget;
    c.paymentEnabled = i.betaling.aktiv; c.demo = !i.betaling.aktiv;
  }
  c.allInclusive = !c.embroideryPriceNok && !c.shippingNok;
  // Alle hamstere vi kjenner, også de som er tatt ut av butikken: en gammel hilsen skal fortsatt vise riktig hamster.
  var kjent = {};
  HH.hamsters.forEach(function (h) { kjent[h.id] = Object.assign({ line: '' }, h, c.hamsterTexts[h.id]); });
  var rekke = HH.hamsters.map(function (h) { return h.id; });
  if (i) rekke = i.hamstere.map(function (h) {
    var p = kjent[h.id] || { id: h.id, tint: h.farge || 'fersken', line: '', added: true };
    p.name = h.navn;
    p.nameHtml = HH.esc(h.navn).replace(/(.{3,})(hamsteren)$/, '$1&shy;$2');
    if (h.bilde) { HH.assets = HH.assets || {}; HH.assets[h.id] = h.bilde; delete p.model; }     // nytt bilde: 3D-modellen passer ikke lenger
    if (h.mage) p.belly = h.mage;
    if (h.bred) p.bred = h.bred;
    p.cutImage = h.utklipp || null;
    p.belly = p.belly || { x: 50, y: 66, w: 36 };
    Object.keys(h.tekst || {}).forEach(function (k) { if (h.tekst[k]) p[k] = h.tekst[k]; });
    kjent[h.id] = p;
    return h.id;
  });
  HH.known = kjent;
  c.products = rekke.map(function (id) { return kjent[id]; });
};
HH.esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
HH.applyContent();

/* Tekster som er endret i verkstedet. Elementer merket data-tekst="nøkkel" får ny tekst; linjeskift blir <br>. */
HH.applyTexts = function (root) {
  var t = (HH.innhold && HH.innhold.tekster) || {};
  (root || document).querySelectorAll('[data-tekst]').forEach(function (el) {
    var ny = t[el.dataset.tekst];
    if (ny != null) el.innerHTML = HH.esc(ny).replace(/\n/g, '<br>');
  });
};
HH.applyTexts();

/* Prisen for en bestilling. Serveren regner ut den samme, og det er den som gjelder. */
HH.priceOf = function (draft) {
  var emb = String(draft.embroidery || '').trim() ? HH.config.embroideryPriceNok : 0;
  var c = HH.config;
  return { base: c.priceNok, embroidery: emb, shipping: c.shippingNok, total: c.priceNok + emb + c.shippingNok };
};
/* «tirsdag 5. januar» */
HH.dateText = function (iso) {
  var d = iso && new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return d && !isNaN(d) ? d.toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
};
/* Hamsteren til en hilsen eller bestilling, også når den er tatt ut av butikken etterpå. */
HH.productOf = function (id, name, image) {
  var p = HH.known[id];
  if (!p) {
    p = HH.known[id] = { id: id, name: name || 'Hamsteren din', nameHtml: HH.esc(name || 'Hamsteren din'), line: '', tint: 'fersken', belly: { x: 50, y: 66, w: 36 }, added: true };
    if (image) { HH.assets = HH.assets || {}; HH.assets[id] = image; }
  }
  return p;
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

/* Skriftstørrelse for broderingen, i prosent av bildebredden. Regnes ut slik at det lengste ordet
   alltid får plass på lappen, og kort tekst helst deles på to linjer. */
HH.stitchSize = function (product, text) {
  var t = String(text || '').trim();
  var longest = t.split(/\s+/).reduce(function (m, word) { return Math.max(m, HH.chars(word).length); }, 3);
  var perLine = Math.max(longest, Math.ceil(HH.chars(t).length / 2) + 1);
  return Math.max(2.6, Math.min(10, product.belly.w / (0.5 * perLine + 1.9))).toFixed(2);
};

/* Hamsterbilde med brodert tekst. Brukes i forhåndsvisning, oppsummering og på hilsensiden. */
HH.hamsterFigure = function (product, embroidery, opts) {
  opts = opts || {};
  var b = product.belly;
  var text = embroidery || '';
  return '<figure class="hamster tint-' + product.tint + (opts.cls ? ' ' + opts.cls : '') + '">' +
    '<img src="' + HH.config.img(product.id) + '" alt="' + HH.esc(product.name) + ', heklet hamster" width="800" height="1000"' + (opts.lazy ? ' loading="lazy"' : '') + '>' +
    '<span class="stitch" data-stitch style="left:' + b.x + '%;top:' + b.y + '%;max-width:' + b.w + '%;width:max-content;--fs:' + HH.stitchSize(product, text) + '"' + (text ? '' : ' hidden') + '>' + HH.esc(text) + '</span>' +
    '</figure>';
};

