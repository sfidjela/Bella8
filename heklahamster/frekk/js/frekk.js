/* Heklahamster – det som bare den frekke nettsiden trenger. Lastes etter ../js/felles.js. */
'use strict';

/* Skriftstørrelse for broderingen: kort tekst broderes stort, lang tekst smått.
   Enhet: prosent av bildebredden. */
HH.stitchSize = function (product, text) {
  var w = product.belly.w;
  var longest = String(text || '').split(/\s+/).reduce(function (m, word) { return Math.max(m, HH.chars(word).length); }, 3);
  return Math.max(6.5, Math.min(13, (2.3 * w) / longest)).toFixed(2);
};

/* Frittstående hamster (uten bakgrunn) med tekst på magelappen. Brukes i toppen og i eskeåpningen. */
HH.cutout = function (product, text) {
  var c = product.cut;
  var longest = String(text || '').split(/\s+/).reduce(function (m, w) { return Math.max(m, HH.chars(w).length); }, 4);
  return '<span class="cut" style="--ar:' + c.ar + '"><img src="' + HH.config.img('kutt-' + product.id) + '" alt="' + HH.esc(product.name) + '">' +
    '<span class="cut-lapp"' + (text ? '' : ' hidden') + ' style="--x:' + c.x + '%;--y:' + c.y + '%;--w:' + c.w + '%;--fs:' + Math.min(13, 1.35 * c.w / longest).toFixed(2) + '">' + HH.esc(text) + '</span></span>';
};
