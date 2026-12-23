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

/* ---------- Det skjemaene deler ---------- */
/* Ordene på magen, slik nålen kan sy dem. Retter feltet mens kunden skriver, og sier fra om noe ikke ble med. */
HH.sew = function (input, max) {
  var raw = input.value, text = HH.stitchable(raw, max), at = input.selectionStart;
  if (text !== raw) {
    input.value = text;
    at = HH.stitchable(raw.slice(0, at), max).length;      // skriveren blir stående der den var
    try { input.setSelectionRange(at, at); } catch (e) { /* feltet har ikke fokus */ }
  }
  return { text: text, note: HH.hasEmoji(raw) ? 'Nålen kan bokstaver, tall og tegn. Emoji legger du i hilsenen.' : text !== raw ? 'Magen er full.' : '' };
};
/* Postnummeret: bare sifre, og stedet kommer av seg selv. Finner vi det ikke, sier vi fra uten å stoppe noen, for postbokser har numre uten gater. */
HH.zipField = function (zip, tips, onCity) {
  zip.addEventListener('input', function () {
    var v = zip.value = zip.value.replace(/\D/g, '').slice(0, 4);
    tips.textContent = '';
    if (v.length === 4) HH.postalLookup(v).then(function (city) {
      if (!zip.isConnected || zip.value !== v) return;
      if (city) onCity(city);
      if (city === '') tips.textContent = 'Vi finner ikke postnummer ' + v + '. Sjekk at det stemmer.';
    });
  });
};
/* Kvitteringen ligger i fanen til fanen lukkes, så den tåler ny lasting og Tilbake. Ikke lenger enn det:
   deler man maskin med den som skal overraskes, skal ingenting stå der dagen etter. */
HH.sak = (function () {
  var KEY = 'hh_kvittering-frekk', mem = null, blocked = false;      // mem: reserve når nettleseren blokkerer lagring
  function les() { try { return JSON.parse(sessionStorage.getItem(KEY)) || (blocked ? mem : null); } catch (e) { return mem; } }
  function husk(k) {
    mem = k;
    try { if (k) sessionStorage.setItem(KEY, JSON.stringify(k)); else sessionStorage.removeItem(KEY); } catch (e) { blocked = true; }
  }
  return { les: les, husk: husk,
    /* «Følg saken» vet mer enn kvitteringen. Er saken henlagt, er det ingen kvittering å gå tilbake til. */
    oppdater: function (token, o) {
      var k = les(); if (!k || k.order.orderToken !== token) return;
      if (o.steg === 'avbestilt') return husk(null);
      k.order.embroidery = o.brodering; k.order.recipient.name = o.mottaker; k.order.dueDate = o.frist;
      if (!o.venterAdresse) k.order.addressToken = '';
      husk(k);
    } };
})();

/* ---------- Sidene man kommer til fra en lenke (hilsen, adresse, følg saken) ---------- */
/* Når det ikke er noen der: den tomme veggen, med omrisset fra «Her er det en ledig plass». */
HH.nobody = function (title, text, button) {
  return '<div class="gr gr-tom"><div class="gr-wall">' + HH.brandLine() + '<div class="hamster gr-hamster"></div><svg class="gr-omriss" viewBox="15 15 511 742" aria-hidden="true"><path class="y1" d="M293 723Q302 722 306 720Q311 718 315 717Q320 716 324 714Q329 713 333 712Q338 712 342 712Q347 712 351 712Q356 713 360 714Q365 715 369 715Q374 715 378 715Q383 716 387 717Q392 718 396 718Q401 719 405 719Q410 720 414 720Q419 721 423 722Q428 723 432 723Q437 724 441 724Q446 725 450 725Q455 725 459 725Q464 726 468 726Q473 726 477 725Q482 725 486 724Q491 723 495 721Q500 719 504 714Q508 710 510 705Q512 701 513 696Q515 692 515 687Q515 683 512 678Q510 674 506 669Q502 665 498 660Q494 656 490 651Q487 647 487 642Q487 638 489 633Q491 629 493 624Q495 620 498 615Q501 611 503 606Q505 602 506 597Q507 593 508 588Q510 584 511 579Q513 575 513 570Q514 566 514 561Q514 557 514 552Q514 548 514 543Q514 539 514 534Q514 530 514 525Q515 521 514 516Q514 512 514 507Q514 503 513 498Q513 494 513 489Q513 485 512 480Q511 476 510 471Q509 467 508 462Q507 458 506 453Q506 449 506 444Q506 440 507 435Q509 431 512 426Q515 422 517 417Q519 413 519 408Q519 404 517 399Q516 395 514 390Q512 386 509 381Q507 377 503 373Q499 369 494 366Q490 364 485 362Q481 360 477 356Q473 352 471 347Q470 343 468 338Q467 334 466 329Q465 325 464 320Q463 316 462 311Q461 307 460 302Q460 298 459 293Q459 289 458 284Q458 280 457 275Q457 271 455 266Q454 262 452 257Q451 253 450 248Q449 244 448 239Q447 235 445 230Q443 226 441 221Q439 217 437 212Q436 208 434 203Q433 199 431 194Q429 190 427 185Q425 181 422 176Q420 172 417 167Q415 163 412 158Q409 154 406 149Q403 145 398 140Q394 136 391 131Q388 127 387 122Q386 118 387 113Q388 109 391 104Q394 100 397 95Q400 91 401 86Q402 82 402 77Q402 73 402 68Q402 64 400 59Q399 55 396 50Q394 46 390 41Q387 37 383 32Q379 28 374 26Q370 25 365 24Q361 23 356 22Q352 22 350 22Q348 22 343 23Q339 25 334 27Q330 29 325 31Q321 33 317 37Q314 41 312 45Q310 50 308 54Q306 59 304 63Q302 68 298 71Q294 75 289 75Q285 76 280 75Q276 75 271 74Q267 74 262 74Q258 74 253 73Q249 73 244 73Q240 73 235 73Q231 73 226 73Q222 74 217 75Q213 76 208 77Q204 78 199 79Q195 81 190 83Q186 85 181 86Q177 88 172 89Q168 90 163 92Q159 94 154 96Q150 98 145 100Q141 103 136 104Q132 106 127 106Q123 107 118 104Q114 102 109 99Q105 97 100 95Q96 94 91 92Q87 91 82 90Q78 90 73 90Q69 90 64 91Q60 93 55 96Q51 99 46 101Q42 103 38 107Q34 111 31 115Q28 120 26 124Q24 129 23 133Q22 138 22 142Q22 147 23 151Q25 156 27 160Q29 165 31 169Q34 174 38 177Q43 180 47 181Q52 183 56 184Q61 186 65 189Q69 193 69 197Q69 202 67 206Q66 211 65 215Q65 220 64 224Q63 229 62 233Q61 238 60 242Q59 247 59 251Q59 256 59 260Q59 265 58 269Q58 274 58 278Q59 283 60 287Q61 292 61 296Q61 301 61 305Q62 310 63 314Q64 319 65 323Q66 328 67 332Q68 337 68 341Q69 346 69 350Q70 355 70 359Q71 364 71 368Q71 373 70 377Q69 382 68 386Q67 391 66 395Q65 400 64 404Q63 409 62 413Q61 418 59 422Q58 427 56 431Q55 436 54 440Q54 445 52 449Q51 454 49 458Q48 463 47 467Q47 472 46 476Q46 481 44 485Q43 490 42 494Q42 499 42 503Q43 508 42 512Q42 517 41 521Q41 526 41 530Q41 535 41 539Q42 544 42 548Q42 553 42 557Q43 562 44 566Q45 571 46 575Q48 580 49 584Q50 589 50 593Q51 598 53 602Q55 607 56 611Q58 616 59 620Q61 625 63 629Q66 634 70 638Q74 643 77 647Q80 652 84 656Q88 661 92 664Q97 668 101 671Q106 674 109 678Q113 683 114 687Q116 692 115 696Q115 701 115 705Q115 710 115 714Q116 719 116 723Q116 728 117 732Q118 737 121 741Q125 745 129 747Q134 749 138 749Q143 750 147 750Q152 750 156 749Q161 749 165 748Q170 748 174 747Q179 746 183 745Q188 744 192 742Q197 740 200 735Q204 731 208 727Q212 724 216 723Q221 722 225 722Q230 723 234 723Q239 724 243 723Q248 723 252 722Q257 722 261 722Q266 723 270 723Q275 723 279 723q30 14 60 2t70 8"/><path class="y2" d="M293 723Q302 722 306 720Q311 718 315 717Q320 716 324 714Q329 713 333 712Q338 712 342 712Q347 712 351 712Q356 713 360 714Q365 715 369 715Q374 715 378 715Q383 716 387 717Q392 718 396 718Q401 719 405 719Q410 720 414 720Q419 721 423 722Q428 723 432 723Q437 724 441 724Q446 725 450 725Q455 725 459 725Q464 726 468 726Q473 726 477 725Q482 725 486 724Q491 723 495 721Q500 719 504 714Q508 710 510 705Q512 701 513 696Q515 692 515 687Q515 683 512 678Q510 674 506 669Q502 665 498 660Q494 656 490 651Q487 647 487 642Q487 638 489 633Q491 629 493 624Q495 620 498 615Q501 611 503 606Q505 602 506 597Q507 593 508 588Q510 584 511 579Q513 575 513 570Q514 566 514 561Q514 557 514 552Q514 548 514 543Q514 539 514 534Q514 530 514 525Q515 521 514 516Q514 512 514 507Q514 503 513 498Q513 494 513 489Q513 485 512 480Q511 476 510 471Q509 467 508 462Q507 458 506 453Q506 449 506 444Q506 440 507 435Q509 431 512 426Q515 422 517 417Q519 413 519 408Q519 404 517 399Q516 395 514 390Q512 386 509 381Q507 377 503 373Q499 369 494 366Q490 364 485 362Q481 360 477 356Q473 352 471 347Q470 343 468 338Q467 334 466 329Q465 325 464 320Q463 316 462 311Q461 307 460 302Q460 298 459 293Q459 289 458 284Q458 280 457 275Q457 271 455 266Q454 262 452 257Q451 253 450 248Q449 244 448 239Q447 235 445 230Q443 226 441 221Q439 217 437 212Q436 208 434 203Q433 199 431 194Q429 190 427 185Q425 181 422 176Q420 172 417 167Q415 163 412 158Q409 154 406 149Q403 145 398 140Q394 136 391 131Q388 127 387 122Q386 118 387 113Q388 109 391 104Q394 100 397 95Q400 91 401 86Q402 82 402 77Q402 73 402 68Q402 64 400 59Q399 55 396 50Q394 46 390 41Q387 37 383 32Q379 28 374 26Q370 25 365 24Q361 23 356 22Q352 22 350 22Q348 22 343 23Q339 25 334 27Q330 29 325 31Q321 33 317 37Q314 41 312 45Q310 50 308 54Q306 59 304 63Q302 68 298 71Q294 75 289 75Q285 76 280 75Q276 75 271 74Q267 74 262 74Q258 74 253 73Q249 73 244 73Q240 73 235 73Q231 73 226 73Q222 74 217 75Q213 76 208 77Q204 78 199 79Q195 81 190 83Q186 85 181 86Q177 88 172 89Q168 90 163 92Q159 94 154 96Q150 98 145 100Q141 103 136 104Q132 106 127 106Q123 107 118 104Q114 102 109 99Q105 97 100 95Q96 94 91 92Q87 91 82 90Q78 90 73 90Q69 90 64 91Q60 93 55 96Q51 99 46 101Q42 103 38 107Q34 111 31 115Q28 120 26 124Q24 129 23 133Q22 138 22 142Q22 147 23 151Q25 156 27 160Q29 165 31 169Q34 174 38 177Q43 180 47 181Q52 183 56 184Q61 186 65 189Q69 193 69 197Q69 202 67 206Q66 211 65 215Q65 220 64 224Q63 229 62 233Q61 238 60 242Q59 247 59 251Q59 256 59 260Q59 265 58 269Q58 274 58 278Q59 283 60 287Q61 292 61 296Q61 301 61 305Q62 310 63 314Q64 319 65 323Q66 328 67 332Q68 337 68 341Q69 346 69 350Q70 355 70 359Q71 364 71 368Q71 373 70 377Q69 382 68 386Q67 391 66 395Q65 400 64 404Q63 409 62 413Q61 418 59 422Q58 427 56 431Q55 436 54 440Q54 445 52 449Q51 454 49 458Q48 463 47 467Q47 472 46 476Q46 481 44 485Q43 490 42 494Q42 499 42 503Q43 508 42 512Q42 517 41 521Q41 526 41 530Q41 535 41 539Q42 544 42 548Q42 553 42 557Q43 562 44 566Q45 571 46 575Q48 580 49 584Q50 589 50 593Q51 598 53 602Q55 607 56 611Q58 616 59 620Q61 625 63 629Q66 634 70 638Q74 643 77 647Q80 652 84 656Q88 661 92 664Q97 668 101 671Q106 674 109 678Q113 683 114 687Q116 692 115 696Q115 701 115 705Q115 710 115 714Q116 719 116 723Q116 728 117 732Q118 737 121 741Q125 745 129 747Q134 749 138 749Q143 750 147 750Q152 750 156 749Q161 749 165 748Q170 748 174 747Q179 746 183 745Q188 744 192 742Q197 740 200 735Q204 731 208 727Q212 724 216 723Q221 722 225 722Q230 723 234 723Q239 724 243 723Q248 723 252 722Q257 722 261 722Q266 723 270 723Q275 723 279 723q30 14 60 2t70 8"/></svg></div>' +
    '<div class="gr-side"><div class="gr-missing"><h1 class="gr-title">' + title + '</h1><p class="gr-lead">' + text + '</p>' + button + '</div></div></div>';
};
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
