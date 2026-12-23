/* Heklahamster – det som er likt for begge nettsidene (den varme i roten, den frekke i frekk/).
   Lastes etter hamstere.js og nettsidens egen config.js. */
'use strict';

/* Setter sammen hamsterne: felles bilde og mål fra hamstere.js, egne tekster fra config.js. */
HH.config.products = HH.hamsters.map(function (h) { return Object.assign({ line: '' }, h, HH.config.hamsterTexts[h.id]); });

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

