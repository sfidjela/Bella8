/* Heklahamster – det som bare den frekke nettsiden trenger. Lastes etter ../js/felles.js. */
'use strict';

/* ---------- Hamstere fra verkstedet ----------
   De første har et utklipp uten bakgrunn (cut, i config.js). De som er lagt inn i verkstedet, har ofte bare et vanlig bilde.
   Da henger det et polaroidbilde på politilinja i stedet: den møtte ikke opp, den sendte bilde. */
(function () {
  var GARN = { fersken: '#cf8f86', blaa: '#5d7690', gul: '#c8922f', rosa: '#b0402f' };
  var felles = HH.applyContent, klippet = {};   // klippet: ferdig beskårne utklipp fra verkstedet, per adresse (null = kan ikke brukes)
  function tilpass() {
    var byttet = {};
    ((HH.innhold && HH.innhold.hamstere) || []).forEach(function (h) { byttet[h.id] = h.bilde || h.utklipp; });
    Object.keys(HH.known).forEach(function (id) {
      var p = HH.known[id], m = p.belly;
      p.belly = { x: +m.x || 50, y: +m.y || 66, w: +m.w || 36 };
      if (p.added || byttet[id]) p.cut = klippet[p.cutImage] || null;   // nytt bilde: det gamle utklippet passer ikke lenger
      p.mark = p.mark || 'Se bildet.'; p.alibi = p.alibi || 'Ingen kommentar.'; p.garn = p.garn || GARN[p.tint] || GARN.fersken;
    });
    if (!HH.config.products.length) {           // alle er tatt ut: vis dem vi kjenner, men ta ikke imot bestillinger
      HH.config.products = HH.hamsters.map(function (h) { return HH.known[h.id]; });
      HH.config.shop = { apen: false, melding: 'Alle hamsterne er opptatt akkurat nå. Kom tilbake om noen dager.' };
    }
  }
  HH.applyContent = function () { felles(); tilpass(); };
  tilpass();

  /* Klipper bort luften rundt et utklipp, så hamsteren står på gulvet som de andre, og regner om hvor magen er. */
  function klipp(p) {
    return new Promise(function (ferdig) {
      var img = new Image(), src = p.cutImage;
      img.onerror = function () { klippet[src] = null; ferdig(); };
      img.onload = function () {
        klippet[src] = null;
        try {
          var W = img.naturalWidth, H = img.naturalHeight, c = document.createElement('canvas'), x = c.getContext('2d');
          c.width = W; c.height = H; x.drawImage(img, 0, 0);
          var d = x.getImageData(0, 0, W, H).data, l = W, t = H, r = 0, b = 0, n = 0;
          for (var i = 3, k = 0; i < d.length; i += 4, k++) if (d[i] > 40) {
            var px = k % W, py = (k - px) / W; n++;
            if (px < l) l = px; if (px > r) r = px; if (py < t) t = py; if (py > b) b = py;
          }
          var w = r - l + 1, h = b - t + 1;
          if (n && n < W * H * .97) {            // uten gjennomsiktig bakgrunn er det ikke et utklipp, og bildet brukes i stedet
            c.width = w; c.height = h; x.drawImage(img, -l, -t);
            // Er det luft rundt, er utklippet laget i samme utsnitt som bildet, og magen kan regnes om. Ellers gjetter vi midt på magen.
            var luft = w < W * .94 && h < H * .97, m = p.belly;
            klippet[src] = luft ? { ar: w + ' / ' + h, x: (m.x / 100 * W - l) / w * 100, y: (m.y / 100 * H - t) / h * 100, w: Math.min(80, m.w * W / w * 1.2) } : { ar: w + ' / ' + h, x: 50, y: 72, w: 58 };
            HH.assets = HH.assets || {}; HH.assets['kutt-' + p.id] = c.toDataURL('image/webp', .9);
          }
        } catch (e) { /* da brukes det vanlige bildet */ }
        ferdig();
      };
      img.src = src;
    });
  }
  /* Klargjør utklippene fra verkstedet. Løftet gir true hvis noe må tegnes på nytt. */
  HH.cutsReady = function (products) {
    var nye = products.filter(function (p) { return p.cutImage && !(p.cutImage in klippet); });
    return Promise.all(nye.map(klipp)).then(function () { if (nye.length) tilpass(); return nye.length > 0; });
  };
  // Polaroidrammen følger formatet på bildet.
  document.addEventListener('load', function (e) {
    var f = e.target.closest && e.target.closest('.er-foto'), i = e.target;
    if (f && i.naturalWidth) f.style.setProperty('--ar', (100 / (22 + 90 * i.naturalHeight / i.naturalWidth)).toFixed(4));
  }, true);
})();

/* ---------- Magelappen: filt som er sydd fast, med bokstaver i tråd ----------
   Tegnes som SVG. Målene regnes ut fra teksten, så lappen aldri blir større enn plassen på magen
   (w og h, i prosent av bildebredden) og skriften blir så stor som mulig. */
var LAPP_FONT = '"Gochi Hand", "Comic Sans MS", "Bradley Hand", cursive';
HH.textWidth = (function () {
  var ctx = null;
  return function (t) {
    ctx = ctx || document.createElement('canvas').getContext('2d');
    ctx.font = '100px ' + LAPP_FONT;
    return ctx.measureText(t).width / 100;
  };
})();
/* Deler teksten i linjer. Lange ord deles på midten, for ellers blir skriften uleselig liten. */
HH.lappLines = function (text, w, h, max) {
  var parts = [];
  text.trim().split(/\s+/).forEach(function (word) {
    var c = HH.chars(word);
    if (c.length > 12) { var m = Math.ceil(c.length / 2); parts.push({ t: c.slice(0, m).join(''), s: '' }, { t: c.slice(m).join(''), s: ' ' }); }
    else parts.push({ t: word, s: ' ' });
  });
  var best = { fs: 0 }, n = parts.length;
  for (var mask = 0; mask < 1 << Math.min(n - 1, 9); mask++) {   // alle måter å dele linjene på
    var lines = [[parts[0]]];
    for (var i = 1; i < n; i++) if (mask >> (i - 1) & 1) lines.push([parts[i]]); else lines[lines.length - 1].push(parts[i]);
    var str = lines.map(function (l) { return l.map(function (p, k) { return p.t + (k < l.length - 1 ? p.s : ''); }).join(''); });
    var wide = Math.max.apply(null, str.map(HH.textWidth));
    var fs = Math.min(w / (wide + .95), h / (lines.length * .86 + .72), max);
    if (fs > best.fs * 1.02) best = { fs: fs, wide: wide, lines: str, gap: lines.map(function (l) { return l[l.length - 1].s; }) };
  }
  return best;
};
function lappSvg(el, text) {
  var w = Number(el.dataset.w), h = Number(el.dataset.h), L = HH.lappLines(text, w, h, w * .27), k = 600 / w;
  var fs = L.fs * k, n = L.lines.length, W = Math.max(fs * (L.wide + .95), fs * 1.9), H = fs * (n * .86 + .72), i;
  var seed = 0; String(el.dataset.seed).split('').forEach(function (c) { seed = seed * 31 + c.charCodeAt(0) >>> 0; });
  function rnd(a, b) { seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 >>> 0; return a + (seed >>> 8) / 16777216 * (b - a); }
  // Klippet for hånd: en oval-aktig firkant der ingen side er helt rett.
  var pts = [], N = 44, a = W / 2, b = H / 2, w1 = rnd(0, 6), w2 = rnd(0, 6);
  for (i = 0; i < N; i++) {
    var t = i / N * 6.2832, c = Math.cos(t), s = Math.sin(t), e = 2 / 3.6;
    var r = 1 + .012 * Math.sin(3 * t + w1) + .012 * Math.sin(5 * t + w2) + rnd(-.004, .004);
    pts.push([Math.sign(c) * Math.pow(Math.abs(c), e) * a * r, Math.sign(s) * Math.pow(Math.abs(s), e) * b * r]);
  }
  var d = pts.map(function (p, j) { var q = pts[(j + 1) % N]; return (j ? 'Q' : 'M' + (pts[N - 1][0] + p[0]) / 2 + ' ' + (pts[N - 1][1] + p[1]) / 2 + 'Q') + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ' ' + ((p[0] + q[0]) / 2).toFixed(1) + ' ' + ((p[1] + q[1]) / 2).toFixed(1); }).join('') + 'Z';
  // Kastesting rundt kanten, i jevn avstand langs omkretsen.
  var sting = '', left = 14, step = 33;
  for (i = 0; i < N; i++) {
    var p = pts[i], q = pts[(i + 1) % N], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1;
    for (; left < len; left += step + rnd(-5, 5)) {
      var x = p[0] + dx * left / len, y = p[1] + dy * left / len, nx = -dy / len, ny = dx / len, sk = rnd(-.45, -.1), inn = rnd(12, 17), ut = rnd(5, 8);
      sting += 'M' + (x + (nx + sk * dx / len) * inn).toFixed(1) + ' ' + (y + (ny + sk * dy / len) * inn).toFixed(1) + 'L' + (x - nx * ut).toFixed(1) + ' ' + (y - ny * ut).toFixed(1);
    }
    left -= len;
  }
  var m = 16, y0 = -(n - 1) / 2 * .86 * fs + .31 * fs;
  el.style.setProperty('--lw', ((W + m * 2) / k).toFixed(2) + '%');
  el.innerHTML = '<svg viewBox="' + [-a - m, -b - m, W + m * 2, H + m * 2].map(function (v) { return v.toFixed(1); }).join(' ') + '">' +
    '<path class="l-skygge" d="' + d + '"/><path fill="url(#filt)" d="' + d + '"/><path fill="url(#rund)" d="' + d + '"/>' +
    '<path class="l-hull" d="' + sting + '"/><path class="l-sting" d="' + sting + '"/>' +
    '<text class="l-tekst" font-size="' + fs.toFixed(1) + '" stroke-width="' + (fs * .035).toFixed(1) + '">' + L.lines.map(function (l, j) {
      return '<tspan x="0" y="' + (y0 + j * .86 * fs).toFixed(1) + '">' + HH.esc(l) + '</tspan>' + (j < n - 1 && L.gap[j] ? '<tspan font-size="0"> </tspan>' : '');
    }).join('') + '</text></svg>';
}
HH.setLapp = function (el, text) {
  text = String(text || '').trim();
  el.hidden = !text; el.dataset.text = text;
  if (text) lappSvg(el, text); else el.innerHTML = '';
};
/* box: { x, y, w, h?, rot? } i prosent av bildet. */
HH.lapp = function (box, text, seed, cls) {
  var el = document.createElement('span');
  el.className = 'lapp' + (cls ? ' ' + cls : ''); el.setAttribute('data-stitch', '');
  el.dataset.w = box.w; el.dataset.h = box.h || box.w * .62; el.dataset.seed = seed;
  el.style.cssText = '--x:' + box.x + '%;--y:' + box.y + '%;--rot:' + (box.rot == null ? -4 : box.rot) + 'deg';
  HH.setLapp(el, text);
  return el.outerHTML;
};
// Tråd, filt og skygge som alle lappene på siden deler.
document.body.insertAdjacentHTML('afterbegin', '<svg class="defs" aria-hidden="true" width="0" height="0"><defs>' +
  '<pattern id="filt" width="230" height="230" patternUnits="userSpaceOnUse"><image href="' + HH.config.img('filt') + '" width="231" height="231"/></pattern>' +
  '<radialGradient id="rund" cx=".42" cy=".34" r=".74"><stop offset=".45" stop-color="#5a3a1c" stop-opacity="0"/><stop offset="1" stop-color="#5a3a1c" stop-opacity=".34"/></radialGradient>' +
  '<pattern id="traad" width="31" height="10.4" patternUnits="userSpaceOnUse" patternTransform="rotate(-62)"><rect width="31" height="10.4" fill="#2c1a12"/>' +
    '<path d="M0 1.6H31M0 6.9H31" stroke="#8a6048" stroke-width="1.3"/><path d="M0 4.4H31M0 9.7H31" stroke="#0d0604" stroke-width="1.1"/><path d="M4 1.4H14M19 6.7H29" stroke="#c39a7c" stroke-width="1"/></pattern>' +
  '</defs></svg>');
// Når skriften er lastet, måles lappene på nytt.
if (document.fonts && document.fonts.load) document.fonts.load('40px "Gochi Hand"', 'aå').then(function () {
  document.querySelectorAll('.lapp').forEach(function (el) { HH.setLapp(el, el.dataset.text); });
}).catch(function () {});

/* Skriftstørrelsen på 3D-modellen (js/view3d.js), i prosent av bildebredden. */
HH.stitchSize = function (product, text) {
  var t = String(text || '').trim(); if (!t) return '8';
  return HH.lappLines(t, product.belly.w, product.belly.w * .7, 11).fs.toFixed(2);
};

/* Polaroidbilde. inni: det som ligger oppå bildet (magelappen). alt: tom når navnet allerede står ved siden av. */
HH.polaroid = function (src, name, inni, alt) {
  return '<span class="cut er-foto" style="--n:' + HH.chars(name).length + '"><span class="foto' + (src ? '' : ' er-tom') + '">' + (src ? '<img src="' + HH.esc(src) + '" alt="' + HH.esc(alt) + '">' : '?') + (inni || '') + '</span><span class="foto-navn" aria-hidden="true">' + HH.esc(name) + '</span></span>';
};
/* Hamsteren for seg selv, med tekst på magen: utklipp uten bakgrunn når det finnes, ellers polaroid. */
HH.cutout = function (product, text, alt) {
  var c = product.cut, foto = (HH.assets && HH.assets[product.id]) || (product.added ? '' : HH.config.img(product.id));
  if (alt == null) alt = product.name + ', heklet hamster';
  if (!c) return HH.polaroid(foto, product.name, HH.lapp(product.belly, text, product.id, 'cut-lapp'), alt);
  return '<span class="cut" data-h="' + (product.cutImage ? '' : HH.esc(product.id)) + '" style="--ar:' + c.ar + '"><img src="' + HH.esc(HH.config.img('kutt-' + product.id)) + '" alt="' + HH.esc(alt) + '">' + HH.lapp(c, text, product.id, 'cut-lapp') + '</span>';
};
/* På denne siden står hamsteren alltid foran politilinja, også i bestillingen og hos mottakeren. */
HH.hamsterFigure = function (product, text, opts) {
  return '<figure class="hamster' + (opts && opts.cls ? ' ' + opts.cls : '') + '">' + HH.cutout(product, text) + '</figure>';
};

/* Garnavtrykk: hamsterne hekles i én lang spiral, så avtrykket er også én tråd.
   Samme «seed» gir alltid samme avtrykk, og ingen seed gir samme avtrykk som en annen. */
HH.yarnPrint = function (seed, color) {
  var h = 2166136261;
  String(seed).split('').forEach(function (ch) { h = Math.imul(h ^ ch.charCodeAt(0), 16777619); });
  function rnd() { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
  rnd();
  var a2 = .1 + rnd() * .16, a3 = .04 + rnd() * .1, a5 = rnd() * .05, p2 = rnd() * 6.3, p3 = rnd() * 6.3, p5 = rnd() * 6.3;
  var tall = 1.12 + rnd() * .16, lean = (rnd() - .5) * 44, dx = (rnd() - .5) * 26, dy = (rnd() - .5) * 40, turns = 6.3 + rnd() * .7, start = rnd() * 6.3;
  var pts = [], steps = Math.round(turns * 30);
  for (var i = 0; i <= steps; i++) {
    var t = i / 30 * 6.2832, k = i / steps, th = t + start;
    var r = (5 + 74 * k) * (1 + (a2 * Math.sin(2 * th + p2) + a3 * Math.sin(3 * th + p3) + a5 * Math.sin(5 * th + p5)) * (1 - k * .55));
    pts.push((110 + dx * (1 - k) + r * Math.cos(th)).toFixed(1) + ' ' + (125 + dy * (1 - k) + r * tall * Math.sin(th)).toFixed(1));
  }
  var last = pts[pts.length - 1].split(' ').map(Number), out = last[0] > 110 ? 1 : -1;   // tråden som henger igjen
  var d = 'M' + pts.join('L') + 'q' + out * 14 + ' 22 ' + out * 4 + ' 38t' + out * 12 + ' 26';
  return '<svg viewBox="0 0 220 250" class="yarn" style="--garn:' + color + ';rotate:' + (lean / 3).toFixed(1) + 'deg"><path class="y1" d="' + d + '"/><path class="y2" d="' + d + '"/></svg>';
};

/* ---------- Sidene man kommer til fra en lenke (hilsen, adresse, følg saken) ---------- */
/* Kopierer, og sier fra. Uten utklippstavle vises lenken, så den kan merkes for hånd. */
HH.copy = function (text, status) {
  var ok = function () { status.textContent = 'Kopiert.'; };
  var nei = function () { status.innerHTML = 'Merk og kopier: <span class="selectable">' + HH.esc(text) + '</span>'; };
  if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, nei); else nei();
};
/* Hva vi sier når noe ikke lot seg hente. Den som bare skal lese, har ikke skrevet noe som må være trygt. */
HH.whyNot = function (e) {
  if (e.kode === 'nett') return navigator.onLine === false ? 'Du er uten nett akkurat nå.' : 'Nettet svikter et sted mellom deg og oss.';
  return e.kode === 'server' ? 'Noe gikk galt hos oss. Vent litt, og prøv igjen.' : e.message;
};
/* Henter noe og tegner det. wait: HTML mens vi venter. Uten kontakt får man vite hvorfor og kan prøve igjen.
   Kommer nettet tilbake, prøver siden av seg selv. */
HH.fetchInto = function (root, wait, load, draw) {
  root.innerHTML = wait;
  root.setAttribute('aria-busy', 'true');
  return load().then(function (r) { root.removeAttribute('aria-busy'); draw(r); }, function (e) {
    root.removeAttribute('aria-busy');
    root.innerHTML = '<div class="gr-missing">' + HH.brandLine() + '<h1 class="gr-title" tabindex="-1">Vi får ikke kontakt.</h1><p class="gr-lead">' + HH.esc(HH.whyNot(e)) + '</p><button class="btn btn-big" type="button">Prøv igjen</button></div>';
    var again = function () { window.removeEventListener('online', again); HH.fetchInto(root, wait, load, draw); };
    root.querySelector('button').addEventListener('click', again);
    window.addEventListener('online', again);
    root.querySelector('h1').focus();
  });
};
HH.brandLine = function () { return '<p class="logo gr-brand">heklahamster<span>.</span>no</p>'; };
