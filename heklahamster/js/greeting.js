/* Heklahamster – hilsenen slik mottakeren ser den.
   Brukes av hilsen.html (QR-lenken) og av «se som mottaker» i bestillingsflyten. */
'use strict';
(function () {
  var esc = HH.esc;

  /* Korssting: bokstaver og en hamster tegnet rute for rute, som på en navneduk.
     Et element med data-korssting="LINJE|LINJE" får et brodert bilde. Teksten blir stående for skjermlesere. */
  var ALFABET = {
    A: '...#...|..#.#..|..#.#..|.#...#.|.#####.|.#...#.|###.###', D: '#####.|.#...#|.#...#|.#...#|.#...#|.#...#|#####.',
    E: '######|.#...#|.#.#..|.###..|.#.#..|.#...#|######', G: '.####.|#....#|#.....|#..###|#....#|#....#|.####.',
    H: '###.###|.#...#.|.#...#.|.#####.|.#...#.|.#...#.|###.###', S: '.####|#...#|#....|.###.|....#|#...#|####.',
    J: '..###|...#.|...#.|...#.|...#.|#..#.|.##..', K: '###.##|.#..#.|.#.#..|.##...|.#.#..|.#..#.|###.##',
    L: '###...|.#....|.#....|.#....|.#....|.#...#|######', M: '##...##|.##.##.|.#.#.#.|.#.#.#.|.#...#.|.#...#.|###.###',
    I: '###|.#.|.#.|.#.|.#.|.#.|###', N: '##..###|.##..#.|.##..#.|.#.#.#.|.#..##.|.#..##.|###..#.',
    O: '.###.|#...#|#...#|#...#|#...#|#...#|.###.', P: '#####.|.#...#|.#...#|.####.|.#....|.#....|###...',
    R: '#####.|.#...#|.#...#|.####.|.#.#..|.#..#.|###.##', T: '#######|#..#..#|...#...|...#...|...#...|...#...|..###..',
    V: '###.###|.#...#.|.#...#.|.#...#.|..#.#..|..#.#..|...#...'
  };
  var HAMSTER = ['..bb.......bb..', '.bppb.....bppb.', '.bppbbbbbbbppb.', '..bbbbbbbbbbb..', '..bbsbbbbbsbb..', '..bbbbbpbbbbb..', '..bbbbbhbbbbb..', '...bbbbhbbbb...',
    '...bbbbbbbbb...', '.p.bbkkkkkbb.p.', '.pbbkkkkkkkbbp.', '..bbkkkkkkkbb..', '..bbkkkkkkkbb..', '..bbkkkkkkkbb..', '..bbbkkkkkbbb..', '...bbbbbbbbb...', '..ppp.....ppp..'];
  var GARN = { '#': 'currentColor', b: '#a5683a', p: '#c9727b', k: '#fbf4e2', s: '#22302a', h: '#fff' };
  function sting(ruter, bredde, hoyde) {
    return '<svg viewBox="0 0 ' + bredde + ' ' + hoyde + '" aria-hidden="true" focusable="false">' + Object.keys(ruter).map(function (f) {
      return '<path d="' + ruter[f] + '" fill="none" stroke="' + GARN[f] + '" stroke-width=".36" stroke-linecap="round"/>';
    }).join('') + '</svg>';
  }
  function kryss(x, y) { return 'M' + (x + .16).toFixed(2) + ' ' + (y + .16).toFixed(2) + 'l.68 .68m0-.68l-.68 .68'; }
  HH.korsstingHamster = function () {
    var r = {};
    HAMSTER.forEach(function (rad, y) { rad.split('').forEach(function (c, x) { if (c !== '.') r[c] = (r[c] || '') + kryss(x, y); }); });
    return sting(r, 15, HAMSTER.length);
  };
  HH.korssting = function (root) {
    root.querySelectorAll('[data-korssting]').forEach(function (el) {
      var d = '', bredde = 0, y = 0;
      el.dataset.korssting.split('|').forEach(function (linje, nr) {
        var x = 0;
        if (nr) y += 4;   // luft mellom linjene, og plass til ringen over Å
        linje.split('').forEach(function (b) {
          if (b === ' ') { x += 3; return; }
          var rader = (ALFABET[b === 'Å' ? 'A' : b] || '...').split('|');
          if (b === 'Å') d += kryss(x + 3, y - 3) + kryss(x + 2, y - 2) + kryss(x + 4, y - 2) + kryss(x + 3, y - 1);
          rader.forEach(function (rad, r) { rad.split('').forEach(function (c, k) { if (c === '#') d += kryss(x + k, y + r); }); });
          x += rader[0].length + 1;
        });
        bredde = Math.max(bredde, x - 1); y += 7;
      });
      el.innerHTML = sting({ '#': d }, bredde, y) + '<span class="visually-hidden">' + el.textContent + '</span>';
    });
  };

  /* Brodering: hver bokstav er én tegnet strek som sys med etterstikk, slik det gjøres med nål og tråd.
     Tegnene er [bredde, strek]. Høyden er 10 for store bokstaver, og 0 er øverst. */
  var LITEN_O = 'M2.7 3.7C1.1 3.7 .2 5 .2 6.9C.2 8.8 1.1 10 2.7 10C4.3 10 5.2 8.8 5.2 6.9C5.2 5 4.3 3.7 2.7 3.7';
  var STOR_O = 'M3.7 0C1.5 0 .2 2 .2 5C.2 8 1.5 10 3.7 10C5.9 10 7.2 8 7.2 5C7.2 2 5.9 0 3.7 0';
  var LITEN_A = 'M5 5.2C4.3 4 3.4 3.7 2.5 3.7C1 3.7 .2 5.2 .2 6.9C.2 8.7 1.1 10 2.5 10C3.8 10 4.7 8.9 5 7.5M5 3.8V8.6C5 9.6 5.5 10 6.1 9.8';
  var STREK = {
    a: [6, LITEN_A], b: [5.3, 'M.4 0V10M.4 6C1 4.4 2 3.7 3 3.7C4.5 3.7 5.2 5.1 5.2 6.8C5.2 8.7 4.3 10 2.9 10C1.8 10 .9 9.3 .4 8.2'],
    c: [4.8, 'M4.7 4.9C4.2 4 3.5 3.7 2.8 3.7C1.2 3.7 .2 5.1 .2 6.9C.2 8.8 1.2 10 2.8 10C3.6 10 4.3 9.6 4.8 8.9'],
    d: [6, 'M5 0V8.6C5 9.6 5.5 10 6.1 9.8M5 5.3C4.3 4 3.4 3.7 2.5 3.7C1 3.7 .2 5.2 .2 6.9C.2 8.7 1.1 10 2.5 10C3.8 10 4.7 8.9 5 7.6'],
    e: [5, 'M.3 6.9H5C5 5 4.1 3.7 2.7 3.7C1.2 3.7 .2 5 .2 6.9C.2 8.8 1.2 10 2.8 10C3.7 10 4.5 9.6 4.9 8.8'],
    f: [3.7, 'M3.9 .4C2.4 -.3 1.5 .6 1.5 2.2V10M.1 3.9H3.4'],
    g: [5.3, 'M5 3.8V10.8C5 12.6 4 13.4 2.6 13.4C1.6 13.4 .8 13 .4 12.4M5 5.3C4.3 4 3.4 3.7 2.5 3.7C1 3.7 .2 5.1 .2 6.7C.2 8.4 1.1 9.6 2.5 9.6C3.8 9.6 4.7 8.6 5 7.4'],
    h: [5.2, 'M.4 0V10M.4 6.2C1 4.5 2 3.7 3 3.7C4.3 3.7 4.9 4.6 4.9 6.1V10'], i: [1.1, 'M.6 3.8V10M.6 1.1V1.4'],
    j: [2, 'M1.6 3.8V11.4C1.6 12.9 .9 13.5 -.3 13.2M1.6 1.1V1.4'], k: [4.9, 'M.4 0V10M4.5 3.8L.6 7.2M1.8 6.2L4.8 10'],
    l: [1.8, 'M.5 0V8.6C.5 9.6 1 10 1.8 9.8'],
    m: [8.3, 'M.4 3.8V10M.4 6C.9 4.4 1.7 3.7 2.6 3.7C3.8 3.7 4.2 4.6 4.2 6V10M4.2 6C4.7 4.4 5.5 3.7 6.4 3.7C7.6 3.7 8 4.6 8 6V10'],
    n: [5.2, 'M.4 3.8V10M.4 6.2C1 4.5 2 3.7 3 3.7C4.3 3.7 4.9 4.6 4.9 6.1V10'], o: [5.4, LITEN_O],
    p: [5.3, 'M.4 3.8V13.3M.4 6C1 4.4 2 3.7 3 3.7C4.5 3.7 5.2 5.1 5.2 6.8C5.2 8.7 4.3 10 2.9 10C1.8 10 .9 9.3 .4 8.2'],
    q: [5.3, 'M5 3.8V13.3M5 5.3C4.3 4 3.4 3.7 2.5 3.7C1 3.7 .2 5.2 .2 6.9C.2 8.7 1.1 10 2.5 10C3.8 10 4.7 8.9 5 7.6'],
    r: [3.7, 'M.4 3.8V10M.4 6.4C.9 4.6 2.1 3.5 3.7 3.9'],
    s: [4.4, 'M4.1 4.7C3.6 4 3 3.7 2.3 3.7C1.2 3.7 .5 4.3 .5 5.2C.5 7.2 4.3 6.2 4.3 8.3C4.3 9.3 3.5 10 2.3 10C1.3 10 .6 9.6 .2 8.9'],
    t: [3.6, 'M1.5 1.4V8.3C1.5 9.6 2.3 10.2 3.5 9.7M.1 3.9H3.4'], u: [5.2, 'M.4 3.8V7.6C.4 9.1 1.1 10 2.3 10C3.5 10 4.5 9.1 4.9 7.5M4.9 3.8V10'],
    v: [5, 'M.2 3.8L2.5 10L4.8 3.8'], w: [7.8, 'M.2 3.8L2 10L3.9 4.6L5.8 10L7.6 3.8'], x: [4.9, 'M.3 3.8L4.6 10M4.6 3.8L.3 10'],
    y: [5, 'M.2 3.8L2.7 9.8M4.9 3.8L2.2 11.6C1.7 13 1 13.5 0 13.2'], z: [4.8, 'M.4 3.8H4.4L.3 10H4.6'],
    'æ': [8.6, 'M4.4 5.4C4 4.2 3.2 3.7 2.4 3.7C1 3.7 .2 5.2 .2 6.9C.2 8.7 1 10 2.3 10C3.6 10 4.4 8.8 4.4 6.9H8.5C8.5 5 7.7 3.7 6.5 3.7C5.2 3.7 4.4 5 4.4 6.9C4.4 8.8 5.2 10 6.6 10C7.4 10 8.1 9.6 8.5 8.8'],
    'ø': [5.4, LITEN_O + 'M5 3L.4 10.8'], 'å': [6, LITEN_A + 'M2.8 -.3C2 -.3 1.6 .2 1.6 .9C1.6 1.6 2 2.1 2.8 2.1C3.6 2.1 4 1.6 4 .9C4 .2 3.6 -.3 2.8 -.3'],
    A: [6.8, 'M.2 10L3.4 0L6.6 10M1.4 6.6H5.5'], B: [5.8, 'M.4 0V10H3.1C4.8 10 5.7 8.9 5.7 7.4C5.7 5.8 4.7 4.8 3 4.8H.5M.4 0H2.9C4.4 0 5.1 1 5.1 2.4C5.1 3.8 4.3 4.8 2.9 4.8'],
    C: [6.5, 'M6.4 1.8C5.8 .6 4.8 0 3.7 0C1.5 0 .2 2 .2 5C.2 8 1.5 10 3.7 10C4.9 10 5.9 9.4 6.5 8.2'], D: [6.4, 'M.4 0V10H2.6C5 10 6.3 8 6.3 5C6.3 2 5 0 2.6 0H.4'],
    E: [5.1, 'M5 0H.4V10H5.1M.5 4.9H4.3'], F: [4.8, 'M4.9 0H.4V10M.5 4.9H4.2'], G: [6.8, 'M6.4 1.8C5.8 .6 4.8 0 3.7 0C1.5 0 .2 2 .2 5C.2 8 1.5 10 3.7 10C5.4 10 6.5 8.8 6.5 6.6V5.4H4.1'],
    H: [6.3, 'M.4 0V10M6 0V10M.5 4.9H5.9'], I: [1, 'M.5 0V10'], J: [4.3, 'M3.9 0V7.2C3.9 9 3.1 10 1.9 10C1 10 .4 9.6 0 8.7'], K: [6, 'M.4 0V10M5.6 0L.6 5.8M2.2 4L5.9 10'],
    L: [4.7, 'M.4 0V10H4.7'], M: [7.8, 'M.4 10V0L3.9 6.4L7.4 0V10'], N: [6.3, 'M.4 10V0L6 10V0'], O: [7.3, STOR_O], P: [5.5, 'M.4 10V0H3C4.6 0 5.5 1.1 5.5 2.8C5.5 4.5 4.6 5.6 3 5.6H.5'],
    Q: [7.3, STOR_O + 'M4.6 7.4L7 10.6'], R: [5.9, 'M.4 10V0H3C4.6 0 5.5 1.1 5.5 2.8C5.5 4.5 4.6 5.6 3 5.6H.5M2.8 5.7L5.8 10'],
    S: [5.5, 'M5.2 1.5C4.7 .5 3.9 0 2.8 0C1.4 0 .5 .9 .5 2.3C.5 5.4 5.4 4.2 5.4 7.4C5.4 9 4.3 10 2.8 10C1.6 10 .6 9.4 .1 8.2'], T: [6.3, 'M.1 0H6.3M3.2 0V10'],
    U: [6.3, 'M.4 0V6.4C.4 8.8 1.4 10 3.2 10C5 10 6 8.8 6 6.4V0'], V: [6.7, 'M.2 0L3.4 10L6.6 0'], W: [9.9, 'M.2 0L2.6 10L5 1.6L7.4 10L9.8 0'], X: [6, 'M.3 0L5.8 10M5.8 0L.3 10'],
    Y: [6.3, 'M.2 0L3.2 5.2L6.2 0M3.2 5.2V10'], Z: [5.9, 'M.4 0H5.6L.2 10H5.9'], 'Æ': [9, 'M8.7 0H4.4L.2 10M4.7 0V10H8.9M4.7 4.9H8.1M1.7 6.7H4.6'],
    'Ø': [7.3, STOR_O + 'M6.6 -.9L.8 10.9'], 'Å': [6.8, 'M.2 10L3.4 .6L6.6 10M1.4 6.7H5.5M3.4 -2.8C2.6 -2.8 2.2 -2.3 2.2 -1.6C2.2 -.9 2.6 -.4 3.4 -.4C4.2 -.4 4.6 -.9 4.6 -1.6C4.6 -2.3 4.2 -2.8 3.4 -2.8'],
    0: [5.6, 'M2.8 0C1.1 0 .2 2 .2 5C.2 8 1.1 10 2.8 10C4.5 10 5.4 8 5.4 5C5.4 2 4.5 0 2.8 0'], 1: [2.6, 'M.2 2L2.2 0V10'], 2: [5.2, 'M.4 2.2C.6 .8 1.5 0 2.7 0C4.1 0 5 .9 5 2.5C5 4.8 2.6 6.6 .3 10H5.2'],
    3: [5.2, 'M.4 1.5C.9 .5 1.6 0 2.6 0C4 0 4.8 .9 4.8 2.3C4.8 3.8 3.9 4.7 2.3 4.7C4.1 4.7 5.1 5.7 5.1 7.3C5.1 9 4 10 2.5 10C1.4 10 .6 9.4 .2 8.3'], 4: [5.6, 'M4.1 10V0L.2 6.9H5.6'],
    5: [5.2, 'M4.8 0H1L.6 4.6C1.2 4 1.9 3.8 2.6 3.8C4.2 3.8 5.1 5 5.1 6.8C5.1 8.8 4 10 2.4 10C1.3 10 .6 9.5 .2 8.6'], 6: [5.4, 'M4.6 .6C2 .2 .2 2.6 .2 6.4C.2 8.8 1.2 10 2.8 10C4.3 10 5.2 8.7 5.2 7C5.2 5.2 4.3 4.2 2.9 4.2C1.6 4.2 .6 5 .2 6.4'],
    7: [5.2, 'M.2 0H5.1L1.8 10'], 8: [5.4, 'M2.7 4.7C1.4 4.7 .6 3.7 .6 2.4C.6 1 1.4 0 2.7 0C4 0 4.8 1 4.8 2.4C4.8 3.7 4 4.7 2.7 4.7C1.1 4.7 .2 5.8 .2 7.3C.2 8.9 1.1 10 2.7 10C4.3 10 5.2 8.9 5.2 7.3C5.2 5.8 4.3 4.7 2.7 4.7'],
    9: [5.4, 'M.8 9.4C3.4 9.8 5.2 7.4 5.2 3.6C5.2 1.2 4.2 0 2.6 0C1.1 0 .2 1.3 .2 3C.2 4.8 1.1 5.8 2.5 5.8C3.8 5.8 4.8 5 5.2 3.6'],
    '.': [1, 'M.5 9.6V9.9'], ',': [1.2, 'M.8 9.4L.2 11.4'], '!': [1, 'M.5 0V6.8M.5 9.6V9.9'], '?': [4.6, 'M.3 2C.5 .8 1.3 0 2.4 0C3.7 0 4.5 .9 4.5 2.2C4.5 4.2 2.3 4.4 2.3 6.8M2.3 9.6V9.9'],
    '-': [3.4, 'M.2 6.6H3.2'], "'": [1, 'M.5 0V2.4'], '"': [2.6, 'M.5 0V2.4M2.2 0V2.4'], ':': [1, 'M.5 5V5.3M.5 9.6V9.9'], '+': [5, 'M2.5 4V9.4M0 6.7H5'], '=': [4.6, 'M.2 5.4H4.4M.2 8.2H4.4'],
    '/': [4.2, 'M.2 11L4 -.6'], '(': [2.4, 'M2.2 -.6C.6 1.6 .2 3.4 .2 5.2C.2 7 .6 8.8 2.2 11'], ')': [2.4, 'M.2 -.6C1.8 1.6 2.2 3.4 2.2 5.2C2.2 7 1.8 8.8 .2 11'],
    '&': [6.4, 'M6.2 10L1.6 3.4C.7 2 1.2 0 2.8 0C4.4 0 4.8 2 3.6 3.2L1.4 5C-.4 6.6 .3 10 2.8 10C4.8 10 6 8.4 6.2 6'],
    '♥': [7.6, 'M3.8 9.8C1.6 7.6 .2 5.8 .2 3.8C.2 2.2 1.1 1.2 2.2 1.2C3 1.2 3.6 1.8 3.8 2.8C4 1.8 4.6 1.2 5.4 1.2C6.5 1.2 7.4 2.2 7.4 3.8C7.4 5.8 6 7.6 3.8 9.8']
  };
  STREK['❤'] = STREK['❤️'] = STREK['♡'] = STREK['♥'];
  STREK['’'] = STREK["'"]; STREK['–'] = STREK['—'] = STREK['-']; STREK['”'] = STREK['“'] = STREK['"'];
  // Aksenter legges over bokstaven, så é, ü og ñ også kan sys.
  var AKSENT = { '\u0301': 'M1.4 -.4L2.6 -2', '\u0300': 'M1.4 -2L2.6 -.4', '\u0308': 'M.9 -1V-.8M3.5 -1V-.8', '\u0302': 'M.8 -.4L2.2 -1.8L3.6 -.4', '\u0303': 'M.6 -.8C1.6 -2.2 2.6 .2 3.8 -1.2' };
  function flytt(d, dx, dy) {   // flytter en strek. Bare M, L, C, H og V brukes over.
    return d.replace(/([MLCHV])([^MLCHV]*)/g, function (m, k, tall) {
      var n = (tall.match(/-?(?:\d+\.?\d*|\.\d+)/g) || []).map(Number);
      return k + n.map(function (v, i) { return +(v + (k === 'V' ? dy : k === 'H' ? dx : i % 2 ? dy : dx)).toFixed(2); }).join(' ');
    });
  }
  function tegn(b) {
    if (STREK[b]) return { w: STREK[b][0], d: STREK[b][1] };
    var deler = b.normalize('NFD'), g = STREK[deler[0]];
    if (g && deler.length > 1 && AKSENT[deler[1]]) return { w: g[0], d: g[1] + flytt(AKSENT[deler[1]], g[0] / 2 - 2.2, deler[0] === deler[0].toUpperCase() ? 0 : 3) };
    return { w: 9, annet: b };   // emoji og andre skrifttegn vises som de er
  }
  function ordbredde(tegnene) { return tegnene.reduce(function (s, t) { return s + t.w + 1.5; }, -1.5); }
  // Alle måter å dele ordene på linjer. Teksten er høyst 20 tegn, så det er få. Er det likevel mange ord, slås de siste sammen på én linje.
  function delinger(ord) {
    if (ord.length === 1) return [[ord]];
    if (ord.length > 10) return [ord.reduce(function (l, o, i) { if (i % 4) l[l.length - 1].push(o); else l.push([o]); return l; }, [])];
    return delinger(ord.slice(1)).reduce(function (ut, l) {
      ut.push([[ord[0]]].concat(l), [[ord[0]].concat(l[0])].concat(l.slice(1))); return ut;
    }, []);
  }
  var MELLOM = 4.4, LINJE = 14.2, KANT = 4.6;
  function linjebredde(l) { return l.reduce(function (s, o) { return s + o.w + MELLOM; }, -MELLOM); }

  /* Tegner en stofflapp med teksten sydd på. maksB og maksH er plassen på magen; uten dem blir det én linje. */
  function stofflapp(text, maksB, maksH, enhet) {
    var ord = text.trim().split(/\s+/).map(function (o) { var t = HH.chars(o).map(tegn); return { t: t, w: ordbredde(t) }; });
    var best = null;
    (maksB ? delinger(ord) : [[ord]]).forEach(function (l) {
      var b = Math.max(12, Math.max.apply(null, l.map(linjebredde))) + KANT * 2, h = l.length * LINJE + KANT * 1.3;
      var s = maksB ? Math.min(enhet, maksB / b, maksH / h) : 1;
      if (!best || s > best.s + .001 || (s > best.s - .001 && l.length < best.l.length)) best = { l: l, b: b, h: h, s: s };
    });
    var fro = 7; for (var i = 0; i < text.length && !maksB; i++) fro = (fro * 31 + text.charCodeAt(i)) % 9973;
    var r = function () { fro = (fro * 137 + 71) % 9973; return fro / 9973 - .5; };
    var b = best.b, h = best.h, pkt = [];
    var side = function (x1, y1, x2, y2, ux, uy) {   // klippet for hånd: kanten buer og hakker litt
      var n = Math.max(3, Math.round(Math.hypot(x2 - x1, y2 - y1) / 7));
      for (var k = 0; k < n; k++) { var f = k / n, u = Math.sin(f * Math.PI) * 1 + r() * .9; pkt.push([(x1 + (x2 - x1) * f + ux * u).toFixed(1), (y1 + (y2 - y1) * f + uy * u).toFixed(1)]); }
    };
    side(1.6, 1, b - .8, 1.8, 0, -1); side(b - .8, 1.8, b - 1.7, h - .8, 1, 0); side(b - 1.7, h - .8, .9, h - 1.6, 0, 1); side(.9, h - 1.6, 1.6, 1, -1, 0);
    var flate = 'M' + pkt.map(function (p) { return p.join(' '); }).join('L') + 'Z';
    var d = '', annet = '';
    best.l.forEach(function (l, nr) {
      var x = (b - linjebredde(l)) / 2, y = KANT * .65 + 2.6 + nr * LINJE - (best.l.length === 1 ? .2 : 0);
      l.forEach(function (o) {
        o.t.forEach(function (t) {
          if (t.annet) annet += '<text x="' + x.toFixed(1) + '" y="' + (y + 9.4).toFixed(1) + '" font-size="8.6">' + esc(t.annet) + '</text>';
          else d += flytt(t.d, x, y + r() * .5);
          x += t.w + 1.5;
        });
        x += MELLOM - 1.5;
      });
    });
    var vev = '', x; for (x = 2.6; x < h - 2; x += .9) vev += 'M2.4 ' + x.toFixed(1) + 'H' + (b - 2.6).toFixed(1); for (x = 3; x < b - 2.4; x += .9) vev += 'M' + x.toFixed(1) + ' 2.4V' + (h - 2.4).toFixed(1);
    var fest = [[2.2, 2.4, -1, -1], [b - 2.6, 3, 1, -1], [b - 3, h - 2.6, 1, 1], [2.4, h - 3, -1, 1]].map(function (f) {
      return 'M' + f[0].toFixed(1) + ' ' + f[1].toFixed(1) + 'l' + (f[2] * 2.9 + r() * .8).toFixed(1) + ' ' + (f[3] * 2.7 + r() * .8).toFixed(1);
    }).join('');
    var lo = ''; for (x = 0; x < 10; x++) { var q = pkt[Math.floor((r() + .5) * pkt.length)]; lo += 'M' + q[0] + ' ' + q[1] + 'q' + (r() * 3).toFixed(1) + ' ' + (r() * 3).toFixed(1) + ' ' + (r() * 5).toFixed(1) + ' ' + (r() * 4).toFixed(1); }
    return { b: b, s: best.s, svg: '<svg class="lapp-svg" viewBox="-2 -2 ' + (b + 4).toFixed(1) + ' ' + (h + 4).toFixed(1) + '" aria-hidden="true" focusable="false">' +
      '<path class="l-skygge" d="' + flate + '" transform="translate(.3 .8)"/><path class="l-flate" d="' + flate + '"/><path class="l-vev" d="' + vev + '"/><path class="l-lo" d="' + lo + '"/>' +
      '<path class="l-under" d="' + d + '" transform="translate(.12 .42)"/><path class="l-traad" d="' + d + '"/><g class="l-annet">' + annet + '</g>' +
      '<path class="l-under l-fest" d="' + fest + '" transform="translate(.1 .45)"/><path class="l-traad l-fest" d="' + fest + '"/></svg>' };
  }

  /* Syr teksten i alle [data-stitch] (magen) og [data-sting] (løse lapper). Teksten blir stående for skjermlesere. */
  HH.broder = function (root, product) {
    (root.matches && root.matches('[data-stitch], [data-sting]') ? [root] : [].slice.call(root.querySelectorAll('[data-stitch], [data-sting], .stitch3d'))).forEach(function (el) {
      var text = el.textContent;
      if (el.querySelector('svg')) return;
      if (!text.trim()) { el.hidden = !el.classList.contains('stitch3d'); el.textContent = text.trim(); return; }
      el.hidden = false;
      var mage = !el.hasAttribute('data-sting'), w = mage ? (parseFloat(el.style.maxWidth) || (product || HH.config.products[0]).belly.w) : 0;
      if (mage) el.dataset.w = w = Number(el.dataset.w) || w;
      var l = stofflapp(text, w && w * 1.06, 25, .64);
      if (mage) { el.style.maxWidth = 'none'; el.style.width = ((l.b + 4) * l.s).toFixed(2) + 'cqw'; } else el.style.setProperty('--b', (l.b + 4).toFixed(1));
      el.innerHTML = l.svg + '<span class="visually-hidden">' + esc(text) + '</span>';
    });
  };

  /* En lenke som ikke fører noe sted, får den samme sydde hamsteren som en lukket hilsen. sydd: linjene i korssting, tittel: det samme for skjermlesere. */
  HH.ingenting = function (root, sydd, tittel, tekst, knapp) {
    root.innerHTML = '<div class="gr"><section class="gr-closed"><div class="gr-motiv">' + HH.korsstingHamster() + '</div>' +
      '<div class="gr-duk"><h1 class="korssting" data-korssting="' + sydd + '">' + tittel + '</h1><p class="gr-lead">' + tekst + '</p>' + knapp + '</div></section></div>';
    HH.korssting(root);
  };
  function notFound(root, opts) {
    HH.ingenting(root, 'INGEN|HILSEN|HER', 'Vi fant ingen hilsen her', 'Hold kameraet over koden på hamsteren en gang til, og få med hele koden. Virker det fortsatt ikke, finnes ikke hilsenen lenger.',
      '<a class="btn" href="' + (opts.homeHref || 'index.html') + '" data-gr-home>Til heklahamster.no</a>');
  }

  /* Avspilleren for lyd: én tråd som sys mens stemmen snakker. Dra i den for å spole.
     Lenken til filen virker i to timer. Er den gått ut, henter vi en ny (fornyUrl) og fortsetter der vi var. */
  function klokke(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); }
  function avspiller(root, el, fornyUrl) {
    var knapp = root.querySelector('[data-spill]'), traad = root.querySelector('[data-spol]'), tid = root.querySelector('[data-tid]'), feil = root.querySelector('[data-mediefeil]');
    var fornyet = false, vil = false, drar = false, maaler = false;      // vil: noen har trykket, og venter på å få høre
    function lengde() { return isFinite(el.duration) && el.duration > 0 ? el.duration : 0; } 
    function tegn() {
      if (!knapp || maaler) return;
      var l = lengde(), n = el.currentTime || 0;
      knapp.textContent = el.paused ? (n > 0 && !el.ended ? 'Fortsett' : el.ended ? 'Hør en gang til' : 'Hør hilsenen') : 'Pause';
      if (!drar) { traad.value = l ? Math.round(n / l * 1000) : 0; }
      traad.disabled = !l;
      traad.style.setProperty('--sydd', traad.value / 10 + '%');
      traad.setAttribute('aria-valuetext', klokke(n) + (l ? ' av ' + klokke(l) : ''));
      tid.textContent = klokke(n) + (l ? ' / ' + klokke(l) : '');
    }
    function spill() { vil = true; if (maaler) { maaler = false; el.currentTime = 0; } var p = el.play(); if (p && p.catch) p.catch(function () { tegn(); }); }   // sier telefonen nei, står knappen der fortsatt
    if (knapp) {
      knapp.addEventListener('click', function () { if (el.paused) spill(); else el.pause(); });
      traad.addEventListener('input', function () { drar = true; if (lengde()) el.currentTime = traad.value / 1000 * lengde(); tegn(); });
      traad.addEventListener('change', function () { drar = false; });
      // Opptak rett fra nettleseren mangler ofte lengden. Den blir kjent når vi hopper til slutten og tilbake.
      el.addEventListener('loadedmetadata', function () { if (el.duration === Infinity && el.paused) { maaler = true; el.currentTime = 1e7; } });
      ['durationchange', 'timeupdate', 'seeked'].forEach(function (h) { el.addEventListener(h, function () { if (maaler && lengde()) { maaler = false; el.currentTime = 0; } }); });
      ['play', 'pause', 'ended', 'timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach(function (h) { el.addEventListener(h, tegn); });
      tegn();
    }
    el.addEventListener('playing', function () { feil.hidden = true; fornyet = false; });
    el.addEventListener('pause', function () { vil = false; });
    el.addEventListener('error', function () {
      var her = el.currentTime || 0, spilte = !el.paused;
      if (fornyet || !fornyUrl) {
        feil.textContent = navigator.onLine === false ? 'Du er uten nett akkurat nå. Prøv igjen når du er på nett.' : 'Denne telefonen klarer ikke å spille av filen. Prøv lenken på en annen telefon eller en datamaskin.';
        feil.hidden = false; return;
      }
      fornyet = true;
      fornyUrl().then(function (url) {
        if (!url) throw new Error();
        el.src = url; el.load();
        el.addEventListener('loadedmetadata', function () { if (her) el.currentTime = her; }, { once: true });
        if (spilte || her || vil) spill();      // trykket de mens vi hentet den nye lenken, starter den nå
      }).catch(function () { fornyet = false; feil.textContent = 'Vi får ikke hentet hilsenen akkurat nå. Sjekk nettet, og prøv igjen.'; feil.hidden = false; });
    });
    return spill;
  }

  /* data: { greeting, mediaUrl }. opts: { homeHref, onHome, fornyUrl, prove (avsenderen ser på sin egen) } */
  HH.renderGreeting = function (root, data, opts) {
    opts = opts || {};
    if (!data || !data.greeting) { notFound(root, opts); bindHome(root, opts); return; }

    var g = data.greeting, type = /^(lyd|video)$/.test(g.type) ? g.type : 'tekst';
    var product = HH.productOf(g.productId, g.productName, g.image);
    var mediaUrl = data.mediaUrl || '', feilfelt = '<p class="err" data-mediefeil role="alert" hidden></p>';

    var body;
    if (type !== 'tekst' && !mediaUrl) {
      body = '<p class="gr-text">' + (type === 'lyd' ? 'Lyden' : 'Videoen') + ' er dessverre borte. Men noen tenkte på deg, og det gjelder fortsatt.</p>';
    } else if (type === 'lyd') {
      body = '<div class="gr-lyd"><audio id="grAudio" preload="metadata" src="' + esc(mediaUrl) + '"></audio>' +
        '<button class="btn btn-blaa btn-big" type="button" data-spill>Hør hilsenen</button>' +
        '<input class="gr-spol" type="range" min="0" max="1000" value="0" step="1" aria-label="Hvor i hilsenen" data-spol>' +
        '<span class="gr-tid" data-tid aria-hidden="true"></span></div>' + feilfelt;
    } else if (type === 'video') {
      body = '<video id="grVideo" controls playsinline preload="metadata" src="' + esc(mediaUrl) + '"></video>' + feilfelt;
    } else {
      body = '<p class="gr-text' + (HH.chars(g.text || '').length > 160 ? ' er-lang' : '') + '">' + esc(g.text || 'Noen tenker på deg.').replace(/\n/g, '<br>') + '</p>';
    }

    var who = g.revealSender && g.senderName
      ? '<p class="gr-who-label">Den er fra</p><p class="gr-who-name">' + esc(g.senderName) + '</p>'
      : '<p class="gr-who-label">Avsenderen vil være hemmelig.</p><p class="gr-who-name">Men noen er glad i deg.</p>';

    root.innerHTML =
      '<div class="gr">' +
        '<section class="gr-closed" id="grClosed">' +
          '<div class="gr-motiv">' + HH.korsstingHamster() + '</div>' +
          '<div class="gr-duk"><h1 class="korssting" data-korssting="NOEN|TENKER|PÅ DEG">Noen tenker på deg</h1>' +
          '<p class="gr-lead">Derfor fikk du en hamster. Det følger en ' + ({ lyd: 'stemme', video: 'film' }[type] || 'hilsen') + ' med.</p>' +
          '<button class="btn btn-blaa btn-big" type="button" id="grOpen">' + ({ lyd: 'Hør hilsenen', video: 'Se hilsenen' }[type] || 'Åpne hilsenen') + '</button>' +
          '<p class="gr-brand">heklahamster.no</p></div>' +
        '</section>' +
        '<section class="gr-open" id="grOpened" tabindex="-1" aria-labelledby="grTittel" hidden><h1 class="visually-hidden" id="grTittel">Hilsenen til deg</h1>' +
          HH.hamsterFigure(product, g.embroidery, { cls: 'gr-hamster' }) +
          '<div class="gr-ord"><div class="gr-card gr-' + type + '">' + body + '</div>' +
          '<button class="btn btn-big" type="button" id="grWhoBtn">Hvem er den fra?</button>' +
          '<div class="gr-who" id="grWho" tabindex="-1" hidden>' + who + '</div>' +
          '<div class="gr-slutt"><p>Hamsteren din er heklet for hånd i Norge. Ingen andre har en helt lik.</p>' +
          '<a class="btn" href="' + (opts.homeHref || 'index.html') + '" data-gr-home>Send en hamster til noen du er glad i</a>' +
          '<p class="fineprint" data-lagring-om>Hilsenen kan åpnes i <span data-lagring="hilsen"></span> etter at hamsteren ble sendt. Hamsteren beholder du.</p>' +
          (opts.prove ? '' : '<p class="fineprint"><a href="personvern.html">Slik tar vi vare på opplysninger om deg</a></p>') +
          (opts.prove ? '' : g.reported ? '<p class="fineprint">Du har meldt fra om denne hilsenen. En av oss ser på saken.</p>' :
          '<details class="gr-report">' +
            '<summary>Ble du støtt eller krenket? Ta kontakt med oss</summary>' +
            '<form id="grReportForm"><p>Vi vet hvem som har sendt hilsenen. Skriv til oss her, så åpner en av oss den og ser på saken. Vi kan også slette den.' + HH.contactLine() + '</p>' +
            '<div class="field"><label for="grGrunn">Hva vil du si til oss?</label><textarea id="grGrunn" rows="3" maxlength="500" placeholder="Du kan også la det stå tomt" aria-describedby="grSvar"></textarea><p class="field-meta" id="grSvar">Vil du ha svar, skriver du også hvordan vi når deg.</p></div>' +
            '<button class="btn" type="submit" id="grReport">Send til oss</button></form>' +
            '<p id="grReportStatus" role="status"></p>' +
          '</details>') + '</div></div>' +
        '</section>' +
      '</div>';

    HH.korssting(root);
    HH.broder(root);
    HH.applyKeep(root);
    var $ = function (id) { return root.querySelector('#' + id); };
    var media = $('grAudio') || $('grVideo'), spill = media && avspiller(root, media, opts.fornyUrl);
    $('grOpen').addEventListener('click', function () {
      $('grClosed').hidden = true;
      $('grOpened').hidden = false;
      if (spill) spill();        // må skje i selve trykket, ellers sier iPhone nei
      root.scrollTop = 0; window.scrollTo(0, 0);
      $('grOpened').focus({ preventScroll: true });
    });
    $('grWhoBtn').addEventListener('click', function () {
      $('grWhoBtn').hidden = true;
      $('grWho').hidden = false;
      $('grWho').focus({ preventScroll: true });
    });
    if ($('grReportForm')) $('grReportForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var b = $('grReport'), status = $('grReportStatus');
      b.disabled = true; status.textContent = 'Sender …';
      HH.store.reportGreeting(g.token, $('grGrunn').value.trim()).then(function () {
        $('grReportForm').hidden = true; status.textContent = 'Takk for at du sa fra. En av oss ser på saken.';
      }, function (err) { b.disabled = false; status.textContent = err.kode === 'nett' ? 'Vi får ikke kontakt akkurat nå. Prøv en gang til.' : err.message; });
    });
    bindHome(root, opts);
  };

  function bindHome(root, opts) {
    if (!opts.onHome) return;
    root.querySelectorAll('[data-gr-home]').forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); opts.onHome(); });
    });
  }
})();
