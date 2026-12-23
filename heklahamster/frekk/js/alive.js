/* Heklahamster – litt liv i hamsterne. Hører sammen med css/alive.css.
   Ren pynt: skriptet hekter seg på via hendelser på document og en MutationObserver,
   og rører ikke tilstanden i app.js. Uten dette skriptet virker alt som før.
   Ingenting her går i løkke når ingenting skjer på skjermen. */
'use strict';
(function () {
  if (!window.HH || !HH.config || !document.querySelector) return;

  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
  function still() { return mq.matches; }
  function rnd(a, b) { return a + Math.random() * (b - a); }

  /* ---------- Skjevehamsterens øyne ----------
     Piksler i utklippet (594 × 866). x, y, r = den påsydde pupillen; cx, cy = midten av
     øyehviten; reach = hvor langt pupillen kan flytte seg fra midten; sx, sy, pr = hvor vi henter
     hvitt garn til å dekke den gamle pupillen; lift = hvor mye lappen lysnes (garnet er hentet
     fra skyggesiden); lag = hvor fort øyet henger med. Øynene er med vilje ikke i takt. */
  var EYES = [
    { x: 156, y: 239, r: 18, cx: 185, cy: 240, reach: 27, sx: 201, sy: 244, pr: 25, lift: 0.06, lag: '.16s' },
    { x: 420, y: 128, r: 24, cx: 390, cy: 141, reach: 33, sx: 363, sy: 154, pr: 34, lift: 0.24, lag: '.42s' }
  ];
  var skjevSrc = HH.config.img('kutt-skjev');
  var skjevFigs = [];          // { fig, pupils: [el, el] }
  var patchStyleDone = false;

  function addEyes(fig, body) {
    if (!patchStyleDone) {
      // Én felles regel, så bildet (som kan være en lang data-URI) ikke kopieres per figur.
      var st = document.createElement('style');
      st.textContent = '.al-patch{background-image:linear-gradient(rgba(255,255,255,var(--lys,0)),rgba(255,255,255,var(--lys,0))),url("' + skjevSrc + '")}';
      document.head.appendChild(st);
      patchStyleDone = true;
    }
    var pupils = EYES.map(function (e) {
      var patch = document.createElement('span');
      patch.className = 'al-patch';
      patch.setAttribute('aria-hidden', 'true');
      patch.style.cssText = '--x:' + e.x + ';--y:' + e.y + ';--r:' + e.pr + ';--sx:' + e.sx + ';--sy:' + e.sy + ';--lys:' + e.lift;
      var pupil = document.createElement('span');
      pupil.className = 'al-pupil';
      pupil.setAttribute('aria-hidden', 'true');
      pupil.style.cssText = '--x:' + e.x + ';--y:' + e.y + ';--r:' + e.r + ';--pt:' + e.lag;
      body.appendChild(patch);
      body.appendChild(pupil);
      return pupil;
    });
    skjevFigs.push({ fig: fig, pupils: pupils });
  }

  /* Flytter én pupill mot et punkt (i bildepiksler). Langt unna = helt ut i kanten av øyet. */
  function aim(pupil, e, tx, ty) {
    var dx = tx - e.cx, dy = ty - e.cy;
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var m = e.reach * Math.min(1, d / 220);
    pupil.style.setProperty('--px', (e.cx + dx / d * m - e.x).toFixed(1));
    pupil.style.setProperty('--py', (e.cy + dy / d * m - e.y).toFixed(1));
  }
  function visibleSkjev() {
    skjevFigs = skjevFigs.filter(function (s) { return s.fig.isConnected; });
    return skjevFigs.filter(function (s) { return s.fig.classList.contains('al-on'); });
  }

  var ptr = null, ptrQueued = false, lastPtr = 0;
  function onPointer(ev) {
    ptr = { x: ev.clientX, y: ev.clientY };
    lastPtr = Date.now();
    if (ptrQueued || still()) return;
    ptrQueued = true;
    requestAnimationFrame(function () {
      ptrQueued = false;
      visibleSkjev().forEach(function (s) {
        var b = s.fig.getBoundingClientRect();
        if (!b.width) return;
        var k = 594 / b.width;
        s.pupils.forEach(function (p, i) { aim(p, EYES[i], (ptr.x - b.left) * k, (ptr.y - b.top) * k); });
      });
    });
  }
  document.addEventListener('pointermove', onPointer, { passive: true });
  document.addEventListener('pointerdown', onPointer, { passive: true });

  /* ---------- Pakk inn figurene ---------- */
  var io = window.IntersectionObserver ? new IntersectionObserver(function (entries) {
    entries.forEach(function (en) { en.target.classList.toggle('al-on', en.isIntersecting); });
    schedule();
  }) : null;

  function enhance(fig) {
    fig.setAttribute('data-al', '');
    var img = fig.querySelector('img');
    if (!img || still()) return;
    var body = document.createElement('span');
    body.className = 'al-body';
    while (fig.firstChild) body.appendChild(fig.firstChild);   // bilde + brodering flyttes samlet
    fig.appendChild(body);
    fig.style.setProperty('--al-dur', rnd(7, 10.5).toFixed(1) + 's');
    fig.style.setProperty('--al-delay', (-rnd(0, 9)).toFixed(1) + 's');
    if (io) io.observe(fig); else fig.classList.add('al-on');
  }

  /* Spiller en engangseffekt (boing, squish, hop) på en figur. */
  function fx(fig, name) {
    if (!fig || still()) return;
    ['boing', 'squish', 'hop', 'twitch-a', 'twitch-b'].forEach(function (n) { fig.classList.remove('al-fx-' + n); });
    void fig.offsetWidth;        // start på nytt selv om samme effekt nettopp gikk
    fig.classList.add('al-fx-' + name);
  }
  document.addEventListener('animationend', function (e) {
    var n = e.animationName;
    if (n === 'al-stamp') { e.target.remove(); return; }
    if (n === 'al-boing' || n === 'al-squish' || n === 'al-hop') {
      var fig = e.target.closest && e.target.closest('.hamster');
      if (fig) fig.classList.remove('al-fx-boing', 'al-fx-squish', 'al-fx-hop');
    }
  });

  /* Trykk på en hamster: den klemmes sammen. */
  document.addEventListener('pointerdown', function (e) {
    var fig = e.target.closest && e.target.closest('.hamster');
    if (fig) fx(fig, 'squish');
  }, { passive: true });

  /* ---------- Av seg selv: et hopp og et sideblikk i ny og ne ----------
     Én tidtaker som bare går mens minst én hamster er synlig og fanen er framme. */
  var timer = 0;
  function schedule() {
    var any = !still() && !document.hidden && document.querySelector('.al-on');
    if (!any) { clearTimeout(timer); timer = 0; return; }
    if (!timer) timer = setTimeout(tick, rnd(2600, 5200));
  }
  function tick() {
    timer = 0;
    var on = document.querySelectorAll('.hamster.al-on');
    if (on.length && Math.random() < 0.6) fx(on[Math.floor(Math.random() * on.length)], 'hop');
    // Øynene vandrer hver for seg når pekeren har ligget i ro (alltid på mobil).
    if (Date.now() - lastPtr > 2500) {
      visibleSkjev().forEach(function (s) {
        s.pupils.forEach(function (p, i) {
          if (Math.random() < 0.3) return;
          var e = EYES[i];
          if (Math.random() < 0.3) aim(p, e, e.x + (e.x - e.cx) * 9, e.y + (e.y - e.cy) * 9);   // tilbake til skjeling
          else aim(p, e, e.cx + rnd(-300, 300), e.cy + rnd(-300, 300));
        });
      });
    }
    schedule();
  }
  document.addEventListener('visibilitychange', schedule);

  /* ---------- Brodering: hamsteren rykker til for hvert sting ---------- */
  var flip = false;
  function sew() {
    if (still()) return;
    flip = !flip;
    fx(document.querySelector('#preview .hamster'), flip ? 'twitch-a' : 'twitch-b');
  }
  document.addEventListener('input', function (e) { if (e.target.id === 'emb') sew(); });

  /* ---------- Klikk: forslag, og valg av hamster ---------- */
  var STAMPS = ['Den tilstår.', 'Notert.', 'Den, ja.', 'Følger frivillig med.', 'Ditt ansvar nå.'];
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    if (t.closest('[data-chip]')) { sew(); return; }
  });

  // app.js sier fra når steg 2 er tegnet, også når bildet flyr inn med View Transitions.
  document.addEventListener('hh:picked', function () {
    requestAnimationFrame(function () {
      var fig = document.querySelector('#preview .hamster');
      if (!fig || still() || !fig.offsetWidth) return;
      fx(fig, 'boing');
      var old = fig.querySelector('.al-stamp'); if (old) old.remove();
      var s = document.createElement('span');
      s.className = 'al-stamp pen';
      s.setAttribute('aria-hidden', 'true');
      s.textContent = STAMPS[Math.floor(Math.random() * STAMPS.length)];
      fig.appendChild(s);
    });
  });

  /* ---------- Følg med på nye figurer ---------- */
  var scanQueued = false;
  function scan() {
    scanQueued = false;
    var figs = document.querySelectorAll('figure.hamster:not([data-al])');
    for (var i = 0; i < figs.length; i++) enhance(figs[i]);
    document.querySelectorAll('.cut[data-h="skjev"]:not([data-al])').forEach(function (cut) {
      cut.setAttribute('data-al', '');
      if (still()) return;
      addEyes(cut, cut);
      if (io) io.observe(cut); else cut.classList.add('al-on');
    });
    schedule();
  }
  function queueScan() {
    if (scanQueued) return;
    scanQueued = true;
    Promise.resolve().then(scan);
  }
  if (window.MutationObserver) new MutationObserver(queueScan).observe(document.body, { childList: true, subtree: true });
  scan();
})();
