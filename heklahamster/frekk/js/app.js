/* Heklahamster – forside og bestillingsflyt. */
'use strict';
(function () {
  var cfg = HH.config, esc = HH.esc;
  var $ = function (id) { return document.getElementById(id); };
  var total = function () { return HH.priceOf(state).total + ' kr'; };
  var closed = function () { return !!cfg.shop && cfg.shop.apen === false; };
  var firstName = function (n) { return String(n || '').trim().split(/\s+/)[0]; };

  // Bilder i den statiske HTML-en
  document.querySelectorAll('img[data-img]').forEach(function (img) { img.src = cfg.img(img.dataset.img); });
  document.querySelectorAll('[data-kutt]').forEach(function (el) { el.innerHTML = '<img src="' + esc(cfg.img('kutt-' + el.dataset.kutt)) + '" alt="">'; });
  if (!cfg.demo) document.querySelectorAll('[data-demo-note]').forEach(function (el) { el.hidden = true; });
  $('bunnFirma').hidden = !(cfg.company && cfg.company.navn);
  $('bunnKontakt').hidden = !(cfg.company && cfg.company.epost);

  // Overskriften kan endres i verkstedet. Blir en linje for lang, krymper alle tre i stedet for å renne ut.
  function fitTitle() {
    var h = $('heroTitle'), marg = parseFloat(getComputedStyle(h).paddingLeft), room = h.clientWidth - marg - Math.min(marg, 24);
    h.style.removeProperty('--krymp');
    var widest = Math.max.apply(null, [].map.call(h.children, function (el) {     // selve teksten, ikke linja den står på
      var r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width;
    }));
    if (widest > room + 1) h.style.setProperty('--krymp', (room / widest).toFixed(3));
  }
  fitTitle();
  window.addEventListener('resize', fitTitle);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTitle);

  // ---------- Tilstand ----------
  var blank = function () {
    return { step: 1, reached: 1, product: null, embroidery: '', greetType: 'tekst', greetText: '',
             reveal: false, senderName: '', toName: '', addrMode: 'har', toPhone: '', toAddress: '', toZip: '', toCity: '', buyerName: '', email: '' };
  };
  var saved = HH.store.loadDraft();
  var state = Object.assign(blank(), saved || {});
  if (!HH.product(state.product)) { state.product = null; state.step = 1; state.reached = 1; }
  state.embroidery = HH.stitchable(state.embroidery || '', cfg.embroideryMax);
  var media = { lyd: null, video: null };   // valgte filer (i minnet + IndexedDB for aktiv type)
  var mediaUrls = { lyd: '', video: '' };
  var lastOrder = null, closedReceipt = null;      // kvitteringen som vises, og den som er lukket og ligger bak stripa på forsiden
  var flowOpen = false;
  var waiting = false;     // vi spør Vipps om betalingen, og siste steg viser det

  // En ny sak får ny referanse først når kunden begynner på den. Til da kan ikke samme kladd i en annen fane bli en bestilling til.
  var brandNew = !saved;
  function save() { if (brandNew) { brandNew = false; HH.store.clearDraft(); } HH.store.saveDraft(state); updateResume(); }

  var mediaReady = HH.store.loadDraftMedia().then(function (file) {
    if (file && (state.greetType === 'lyd' || state.greetType === 'video')) {
      media[state.greetType] = file;
      renderMedia(state.greetType);
    }
  });

  // ---------- Forsiden ----------
  /* Tegner alt som avhenger av verkstedet: hamsterne, prisen og om butikken er åpen.
     Kjøres når siden åpnes, når utklipp fra verkstedet er klare, og hvis prisen endrer seg underveis. */
  function drawFront() {
    if (!HH.product(heroId)) heroId = cfg.products[0].id;
    // Alle står på rekke. Den kunden trykker på, tar et skritt fram. De uten utklipp har sendt et bilde.
    $('products').innerHTML = cfg.products.map(function (p, i) {
      return '<button class="product' + (p.cut ? '' : ' har-foto') + '" type="button" data-suspect="' + esc(p.id) + '" style="--b:' + (p.cut ? parseInt(p.cut.ar, 10) : 560) + ';--ar:' + (p.cut ? p.cut.ar : 'auto') + '">' +
        (p.cut ? '<img src="' + esc(cfg.img('kutt-' + p.id)) + '" alt="" loading="lazy">' : HH.cutout(p, '', '')) +
        '<span class="product-no" aria-hidden="true">' + (i + 1) + '</span><span class="visually-hidden">' + p.nameHtml + '</span>' +
      '</button>';
    }).join('');
    // Blir de mange, står de i flere rader på stor skjerm også.
    ['products', 'heroThumbs'].forEach(function (id) { $(id).classList.toggle('er-mange', cfg.products.length > 14); });
    $('products').style.setProperty('--kol', Math.min(14, Math.ceil(cfg.products.length / 2)));
    pointAt(pointed);

    // Samme mål for alle: 967 piksler er den høyeste, så høyden på veggen stemmer mellom dem.
    $('pick').innerHTML = cfg.products.map(function (p) {
      var h = p.cut && (p.cut.ar.split('/')[1] / (p.cutImage ? p.cut.ar.split('/')[1] * 1.15 : 967) * 100).toFixed(1);
      return '<button class="pick-card" type="button" aria-pressed="false" data-pick="' + esc(p.id) + '">' +
        '<span class="pick-ham' + (p.cut ? '' : ' har-foto') + '">' + (p.cut ? '<img src="' + esc(cfg.img('kutt-' + p.id)) + '" alt="" style="height:' + h + '%">' : HH.cutout(p, '', '')) + '</span>' +
        '<span class="pick-name">' + p.nameHtml + '</span>' +
        '<span class="pick-line">' + esc(p.line) + '</span>' +
      '</button>';
    }).join('');
    renderPick();

    $('heroThumbs').innerHTML = cfg.products.map(function (p) {
      return '<button type="button" data-hero="' + esc(p.id) + '" aria-label="' + esc(p.name) + '" aria-pressed="' + (p.id === heroId) + '"><img fetchpriority="low" src="' + esc(cfg.img((p.cut ? 'kutt-' : '') + p.id)) + '"' + (p.cut ? '' : ' class="er-bilde"') + ' alt=""></button>';
    }).join('');
    shownHero = ''; renderHero();

    $('facts').textContent = 'Ca. ' + cfg.sizeCm + ' cm høy. Pynt for voksne, ikke en leke. ' + sendes(false, true);
    $('heroFine').textContent = (cfg.allInclusive ? cfg.priceNok + ' kr. Hamsteren, ordene, hilsenen og frakten er med.'
      : cfg.priceNok + ' kr, pluss ' + accomplices().map(function (m) { return m[1] + ' kr for ' + m[0]; }).join(' og ') + '.') + ' Heklet for hånd i Norge.';
    drawPrice(); drawClosed();
  }
  /* Når pakken går. Så lenge alt er prøver, sier vi hva som ville skjedd. «ask»: vi må ha adressen fra mottakeren først. */
  function sendes(ask, iDag) {
    var naar = ask || !cfg.shipLatest ? 'innen ' + cfg.shipWithinDays + ' virkedager' + (ask ? ' etter at vi har fått adressen' : '') : 'senest ' + HH.dateText(cfg.shipLatest).replace('. ', '.\u00a0');      // «5. januar» holdes på én linje
    return (cfg.demo ? 'En ekte bestilling' + (iDag ? ' i dag' : '') + ' ville blitt sendt ' : iDag ? 'Bestiller du i dag, sender vi den ' : 'Vi sender den ') + naar + '. Så bruker posten noen dager.';
  }
  /* Det som eventuelt kommer i tillegg til grunnprisen. */
  function accomplices() {
    return [['ord på magen', cfg.embroideryPriceNok], ['frakten', cfg.shippingNok]].filter(function (m) { return m[1] > 0; });
  }
  // Prisen står selv i oppstillingen, og er den eneste som har tilstått.
  function drawPrice() {
    var m = accomplices();
    $('pris').style.setProperty('--n', String(cfg.priceNok).length);
    $('prisSum').innerHTML = '<b>' + esc(cfg.priceNok) + '</b> <span>kr</span>';
    $('heroPris').innerHTML = esc(cfg.priceNok) + ' kr' + (m.length ? '' : ',<br>alt er<br>med.');
    $('prisOrd').innerHTML = m.length
      ? 'Hamsteren og hilsenen er med. Jeg hadde ' + (m.length > 1 ? 'to medskyldige' : 'én medskyldig') + ':' + m.map(function (x) { return '<br>' + x[0] + ', ' + esc(x[1]) + ' kr'; }).join('')
      : 'Hamsteren er med. Ordene på magen er med. Hilsenen er med. Frakten er med. Jeg hadde ingen medskyldige.';
  }
  function drawClosed() {
    var on = closed();
    document.querySelectorAll('[data-stengt]').forEach(function (el) {
      el.hidden = !on;
      if (on) el.querySelector('p').textContent = cfg.shop.melding || 'Vi tar en liten pause. Kom gjerne tilbake om noen dager.';
    });
  }
  var pointed = (HH.product('stripe') || cfg.products[0]).id;
  function pointAt(id) {
    var i = cfg.products.findIndex(function (p) { return p.id === id; });
    if (i < 0) i = 0;
    var p = cfg.products[i]; pointed = p.id;
    document.querySelectorAll('[data-suspect]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.suspect === p.id)); });
    $('dossier').innerHTML =
      '<div class="dossier-photo"><img src="' + esc(cfg.img(p.id)) + '" alt="' + esc(p.name) + ', heklet hamster" width="800" height="1000"><span class="dossier-no" aria-hidden="true">' + (i + 1) + '</span></div>' +
      '<div class="dossier-text">' +
        '<h3>' + p.nameHtml + '</h3>' + (p.line ? '<p class="dossier-line">' + esc(p.line) + '</p>' : '') +
        '<dl><div><dt>Kjennetegn</dt><dd>' + esc(p.mark) + '</dd></div><div><dt>Sier selv</dt><dd class="pen">' + esc(p.alibi) + '</dd></div></dl>' +
        '<button class="btn btn-big" type="button" data-pick="' + esc(p.id) + '">Ta den. ' + cfg.priceNok + ' kr</button>' +
      '</div>';
  }
  $('products').addEventListener('click', function (e) { var b = e.target.closest('[data-suspect]'); if (b) pointAt(b.dataset.suspect); });

  // ---------- Tatt på fersk gjerning: bilder av hamstere som er laget ----------
  (function () {
    var made = (cfg.made || []).filter(function (m) { return HH.safeImg(m.bilde); }), root = $('laget');
    root.hidden = !made.length;
    if (!made.length) return;
    $('konseptNote').textContent = 'Bildene på rekka er fantomtegninger. De ekte ser du rett under.';
    function show(i, move) {
      var m = made[i], kin = HH.known[m.hamster];
      $('lagetStor').innerHTML = '<img src="' + esc(m.bilde) + '" alt="Hamster nummer ' + esc(m.nr) + (m.navn ? ', ' + esc(m.navn) : '') + '">' +
        '<figcaption><b>Nr. ' + esc(m.nr) + '</b>' + (m.navn ? '<span class="pen">' + esc(m.navn) + '</span>' : '') + (kin ? '<span>I slekt med ' + esc(kin.name) + '</span>' : '') + '</figcaption>';
      $('lagetFilm').querySelectorAll('button').forEach(function (b, k) { b.setAttribute('aria-pressed', String(k === i)); });
      if (move && matchMedia('(max-width: 860px)').matches) $('lagetStor').scrollIntoView({ block: 'nearest' });
    }
    // Én film er ett ark: med bare ett bilde trengs ikke filmen.
    $('lagetFilm').hidden = made.length < 2;
    $('lagetFilm').innerHTML = made.map(function (m, i) {
      return '<li><button type="button" data-made="' + i + '" aria-label="Vis hamster nummer ' + esc(m.nr) + (m.navn ? ', ' + esc(m.navn) : '') + '"><img src="' + esc(m.bilde) + '" alt="" loading="lazy"><i aria-hidden="true">' + esc(m.nr) + '</i></button></li>';
    }).join('');
    $('lagetFilm').classList.toggle('er-faa', made.length < 5);
    $('lagetFilm').addEventListener('click', function (e) { var b = e.target.closest('[data-made]'); if (b) show(Number(b.dataset.made), true); });
    show(0);
  })();

  // ---------- Ingen er like: et nytt avtrykk for hvert trykk ----------
  var printNo = 0;
  function newPrint() {
    $('bigPrint').innerHTML = HH.yarnPrint('avtrykk' + printNo, ['#d92b1c', '#314ee8', '#171717', '#7f8f45', '#c8922f'][printNo % 5]);
    printNo++;
  }
  $('newPrint').addEventListener('click', newPrint);
  newPrint();

  // ---------- Mistenk alle ----------
  $('notes').innerHTML = cfg.suspects.map(function (s, i) {
    // Den første er alt avhørt, så man ser hva som skjer når man trykker på de andre
    return '<li><button type="button" class="note-card' + (i ? '' : ' is-asked') + '" data-ask="' + i + '"><b><i>' + (i + 1) + '</i> ' + esc(s.who) + '</b>' +
      '<span>Motiv: ' + esc(s.why) + '</span><em class="pen"' + (i ? ' hidden' : '') + '>' + esc(s.says) + '</em>' + (i ? '<u>Avhør</u>' : '') + '</button></li>';
  }).join('');
  function tally() {
    var left = document.querySelectorAll('.note-card:not(.is-asked)').length;
    $('verdict').textContent = !left ? 'Alle nekter. Én av dem lyver, og hamsteren sier ingenting.' : ['Én', 'To', 'Tre', 'Fire', 'Fem'][left - 1] ? ['Én', 'To', 'Tre', 'Fire', 'Fem'][left - 1] + ' igjen.' : left + ' igjen.';
  }
  tally();
  $('notes').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ask]'); if (!b) return;
    b.querySelector('em').hidden = false; b.classList.add('is-asked');
    tally();
  });

  $('embChips').innerHTML = cfg.embroiderySuggestions.map(function (s) {
    return '<button type="button" class="chip" data-chip="' + esc(s) + '">' + esc(s) + '</button>';
  }).join('');

  document.addEventListener('click', function (e) {
    var pick = e.target.closest('[data-pick]');
    if (pick) { choose(pick.dataset.pick, pick.querySelector('.pick-ham .cut, .pick-ham img')); return; }
    if (e.target.closest('[data-start]')) { openFlow(state.product ? Math.min(state.step, 3) : 1); }
  });

  /* «from» er bildet kunden trykket på. Der nettleseren støtter View Transitions, flyr det
     samme bildet inn i forhåndsvisningen i steg 2. Ellers byttes det rett over. */
  function choose(id, from) {
    state.product = id;
    state.reached = Math.max(state.reached, 2);
    clearErr(null, 'pickErr');
    var show = function () { openFlow(2); document.dispatchEvent(new CustomEvent('hh:picked')); };
    if (!from || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { show(); return; }
    from.style.viewTransitionName = 'hamster';
    var target = null;
    var vt = document.startViewTransition(function () {
      from.style.viewTransitionName = '';
      show();
      target = $('preview').querySelector('.cut');
      if (target) target.style.viewTransitionName = 'hamster';
    });
    var done = function () { if (target) target.style.viewTransitionName = ''; };
    vt.finished.then(done, done);
  }

  // ---------- Toppen: skriv rett på hamsteren ----------
  // Teksten er den samme som broderingen i steg 2, og følger med gjennom eskeåpningen.
  var heroId = (HH.product(state.product) || HH.product('skjev') || cfg.products[0]).id, heroIdle = 0, shownHero = '';
  $('sceneHam').innerHTML = HH.lapp({ x: 51.3, y: 63.5, w: 18, h: 9.6, rot: -17 }, ' ', 'eske', 'cut-lapp');
  function renderHero() {
    var p = HH.product(heroId), text = state.embroidery.trim() || cfg.embroiderySuggestions[heroIdle % cfg.embroiderySuggestions.length];
    if (shownHero !== heroId) {   // bare når hamsteren byttes, så skjermlesere ikke får samme linje om igjen
      shownHero = heroId;
      $('heroCut').innerHTML = HH.cutout(p, text);
      $('heroSign').innerHTML = '<b>' + p.nameHtml + '</b> ' + esc(p.line || p.mark);
      document.querySelectorAll('[data-hero]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.hero === heroId)); });
    } else HH.setLapp($('heroCut').querySelector('.lapp'), text);
    HH.setLapp($('sceneHam').querySelector('.lapp'), text);
    if (document.activeElement !== $('heroText')) $('heroText').value = state.embroidery;
    var n = countEmb();
    $('heroCount').textContent = n + '/' + cfg.embroideryMax;
    $('heroCount').classList.toggle('is-full', n >= cfg.embroideryMax);
  }
  function countEmb() { return state.embroidery.trim() ? HH.chars(state.embroidery).length : 0; }
  // Lappen i eskeåpningen er pynt: koden går til butikken, aldri til en ekte hilsen.
  drawQr($('sceneQr'), cfg.shopUrl);
  function setHero(id) {
    heroId = id;
    if (document.startViewTransition && !flowOpen && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      $('heroCut').style.viewTransitionName = 'hero-hamster';
      var vt = document.startViewTransition(renderHero), off = function () { $('heroCut').style.viewTransitionName = ''; };
      vt.finished.then(off, off);
    } else renderHero();
  }
  $('heroText').addEventListener('input', function (e) {
    var sewn = HH.sew(e.target, cfg.embroideryMax);
    state.embroidery = sewn.text; $('heroSi').textContent = sewn.note; renderHero(); save();
  });
  $('heroText').addEventListener('blur', function () { $('heroSi').textContent = ''; });
  $('heroThumbs').addEventListener('click', function (e) { var b = e.target.closest('[data-hero]'); if (b) setHero(b.dataset.hero); });
  $('heroCut').addEventListener('click', function () {
    var i = cfg.products.findIndex(function (p) { return p.id === heroId; });
    setHero(cfg.products[(i + 1) % cfg.products.length].id);
  });
  $('heroForm').addEventListener('submit', function (e) { e.preventDefault(); choose(heroId, null); });
  // Til kunden skriver selv, viser lappen eksempler (aldri lagret som bestilling).
  setInterval(function () {
    if (state.embroidery || flowOpen || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    heroIdle++; renderHero();
  }, 2800);

  // ---------- «Fortsett bestillingen» ----------
  function updateResume() {
    var p = HH.product(state.product);
    var btn = $('resume');
    var hide = !p || flowOpen;
    if (btn.hidden !== hide) { btn.hidden = hide; fitTitle(); }     // stripa tar plass fra toppen, så overskriften måles på nytt
    if (p) btn.innerHTML = '<span>Du har en åpen sak.</span> <b>Fortsett med ' + esc(p.name) + ' →</b>';
    // Kvitteringen er eneste vei til «Følg saken», så den ligger her etter at den er lukket.
    var old = $('sisteSak'), gone = !closedReceipt || flowOpen;
    if (closedReceipt) old.innerHTML = '<span>Hamsteren til ' + esc(firstName(closedReceipt.order.recipient.name)) + '.</span> <b>Se kvitteringen →</b>';
    if (old.hidden !== gone) { old.hidden = gone; fitTitle(); }
  }
  $('resume').addEventListener('click', function () { openFlow(Math.min(state.step, 3)); });
  $('sisteSak').addEventListener('click', function () { showReceipt(closedReceipt); });

  // ---------- Åpne / lukke / navigere ----------
  var lastFocus = null;
  function openFlow(step) {
    if (!flowOpen) { lastFocus = document.activeElement; }
    flowOpen = true;
    $('flow').hidden = false;
    $('site').setAttribute('inert', '');
    document.documentElement.classList.add('locked');
    go(step, { push: true });
  }
  // skipHistory: nettleseren har allerede gått tilbake (popstate).
  function closeFlow(skipHistory) {
    if (waiting) { waiting = false; state.step = onward(); HH.store.forgetReturn(); } else if (state.step === 4) shelveReceipt();
    flowOpen = false;
    $('flow').hidden = true;
    $('site').removeAttribute('inert');
    document.documentElement.classList.remove('locked');
    if (state.product) heroId = state.product;
    renderHero(); updateResume();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    if (!skipHistory && steps.length) { var n = steps.length; steps = []; travel(-n); }
  }
  $('flowClose').addEventListener('click', function () { closeFlow(); });

  // ---------- Historikk ----------
  // steps er stegene som ligger i nettleserens historikk. Når flyten lukkes, ryddes de bort,
  // så tilbakeknappen alltid gjør det kunden venter.
  var steps = [], ignorePop = 0, queued = null, later = 0;
  function record(how) { try { history[how]({ hhSteps: steps }, ''); } catch (e) { /* sandkasse */ } }
  function pushStep(step) {
    steps = steps.concat(step);
    if (ignorePop) { queued = steps; return; }   // vent til forrige forflytning er ferdig
    record('pushState');
  }
  // Én forflytning om gangen: ber noen om en til før den første er framme, tas den rett etterpå.
  function travel(n) { queued = null; if (ignorePop) { later += n; return; } ignorePop++; history.go(n); }
  function backTo(step) {
    var i = steps.lastIndexOf(step, steps.length - 2), n = i - (steps.length - 1);
    if (i >= 0 && !ignorePop) { steps = steps.slice(0, i + 1); go(step); travel(n); return; }
    go(step);
    steps = steps.slice(0, -1).concat(step); record('replaceState');
  }
  function step2Ok() {
    return (state.greetType === 'tekst' || !!media[state.greetType]) && (!state.reveal || !!state.senderName.trim());
  }

  function go(step, opts) {
    opts = opts || {};
    if (step > 1 && step < 4 && !HH.product(state.product)) step = 1;   // ikke valgt, eller tatt ut av butikken underveis
    if (step === 4 && !lastOrder && !waiting) step = 3;
    // Ingen vei til steg 3 går utenom sjekken av steg 2, heller ikke steglinja eller fram-knappen.
    var missing = step === 3 && !step2Ok();
    if (missing || (step === 3 && closed() && state.step !== 3)) step = 2;
    if (step === 3) { state.embroidery = state.embroidery.trim(); state.senderName = state.senderName.trim(); }
    state.step = step;
    if (step < 4) state.reached = Math.max(state.reached, step);
    if (step < 4) save();

    document.querySelectorAll('.fstep').forEach(function (s) { s.hidden = Number(s.dataset.step) !== step; });
    $('flowSteps').classList.toggle('is-finished', step === 4);
    if (step !== 2) stopRec();
    document.querySelectorAll('#flowSteps button').forEach(function (b) {
      var n = Number(b.dataset.goto);
      b.disabled = step === 4 || n > state.reached || (n > 1 && !state.product) || (n === 3 && step !== 3 && closed());
      b.classList.toggle('is-current', n === step);
      b.classList.toggle('is-done', n < step || step === 4);
      if (n === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });

    if (step === 1) renderPick();
    if (step === 2) renderStep2();
    if (step === 3) renderStep3();
    renderBar();
    $('flowClose').setAttribute('aria-label', step === 4 ? 'Lukk kvitteringen. Den ligger på forsiden.' : 'Lukk. Det du har fylt ut, blir lagret.');

    $('flowBody').scrollTop = 0;
    var title = document.querySelector('.fstep[data-step="' + step + '"] .fstep-title');
    if (title && !opts.keepFocus) title.focus({ preventScroll: true });

    if (opts.push && steps[steps.length - 1] !== step) pushStep(step);
    if (missing) validate2();
  }

  window.addEventListener('popstate', function (e) {
    if (ignorePop) {
      ignorePop--;
      if (later) { var n = later; later = 0; travel(n); return; }
      if (!ignorePop && queued) { steps = queued; queued = null; record('pushState'); }
      return;
    }
    if (!$('grView').hidden) { closeGreetingView(true); return; }      // avhøret har sitt eget skritt, også på forsiden
    if (!flowOpen) return;
    if (busy) { travel(1); return; }                                    // saken er på vei. Da går ingen noe sted.
    steps = (e.state && e.state.hhSteps) || [];
    var s = steps[steps.length - 1];
    if (s && s === state.step) return;
    if (s && s < 4 && state.step !== 4) go(Math.min(s, state.reached)); else closeFlow(!steps.length);
  });

  $('flowSteps').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-goto]');
    if (!b || b.disabled) return;
    var n = Number(b.dataset.goto);
    var forward = function () { go(n, { push: true }); };
    if (n < state.step) backTo(n); else if (!recFirst(forward)) forward();
  });

  $('flowBack').addEventListener('click', function () { backTo(state.step - 1); });
  $('flowNext').addEventListener('click', next);

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (!$('grView').hidden) closeGreetingView(); else if (flowOpen && !busy) closeFlow();
  });

  function renderBar() {
    var bar = $('flowBar'), nextBtn = $('flowNext'), back = $('flowBack');
    var p = HH.product(state.product);
    bar.hidden = state.step === 4 || (state.step === 1 && !p);
    back.hidden = state.step === 1;
    nextBtn.disabled = closed() && state.step > 1;
    if (state.step === 1 && p) nextBtn.textContent = 'Videre med ' + p.name + ' →';
    if (state.step === 2) nextBtn.textContent = 'Videre →';
    if (state.step === 3) nextBtn.textContent = cfg.paymentEnabled ? 'Betal ' + total() : 'Send prøvebestillingen';
    if (nextBtn.disabled) nextBtn.textContent = 'Stengt akkurat nå';
  }

  // Trykker kunden videre midt i et opptak, stopper det først, og lyden blir med.
  var afterRec = null;
  function recFirst(then) {
    if (state.step !== 2 || !rec || rec.state !== 'recording') return false;
    afterRec = then; stopRec(); return true;
  }
  function next() {
    if (recFirst(next)) return;
    if (state.step === 1) return go(2, { push: true });
    if (state.step === 2) { if (validate2()) go(3, { push: true }); return; }
    if (state.step === 3) { if (!step2Ok()) go(3); else if (validate3()) pay(); }
  }

  // ---------- Steg 1 ----------
  function renderPick() {
    document.querySelectorAll('.pick-card').forEach(function (c) {
      c.setAttribute('aria-pressed', String(c.dataset.pick === state.product));
    });
  }

  // ---------- Steg 2 ----------
  function renderPreview() {
    var p = HH.product(state.product);
    $('preview').innerHTML =
      HH.hamsterFigure(p, state.embroidery) +
      '<p class="preview-cap"><b>' + p.nameHtml + '</b><span>ca. ' + cfg.sizeCm + ' cm</span><button type="button" class="link" data-goto-pick>Bytt hamster</button></p>';
    if (HH.view3d) HH.view3d.mount($('preview'), p, state.embroidery);
  }
  $('preview').addEventListener('click', function (e) {
    if (e.target.closest('[data-goto-pick]')) backTo(1);
  });

  function renderStep2() {
    renderPreview();
    $('emb').value = state.embroidery;
    $('greetText').value = state.greetText;
    $('senderName').value = state.senderName;
    clearErr('emb');
    $('gtTekst').checked = state.greetType === 'tekst';
    $('gtLyd').checked = state.greetType === 'lyd';
    $('gtVideo').checked = state.greetType === 'video';
    $('revealYes').checked = state.reveal;
    $('revealNo').checked = !state.reveal;
    syncStep2();
    renderMedia('lyd'); renderMedia('video');
  }

  function syncStep2() {
    var n = countEmb();
    $('embCount').textContent = n + '/' + cfg.embroideryMax;
    $('embCount').classList.toggle('is-full', n >= cfg.embroideryMax);
    $('embPrice').hidden = !cfg.embroideryPriceNok;
    $('embPrice').textContent = '+ ' + cfg.embroideryPriceNok + ' kr';
    $('embPrice').classList.toggle('is-on', n > 0);
    $('embHelp').innerHTML = (n >= cfg.embroideryMax ? '<b>Magen er full.</b>' : 'Maks ' + cfg.embroideryMax + ' tegn. Tomt felt gir naken mage' + (cfg.embroideryPriceNok ? ' uten tillegg.' : '.')) + ' Frekt er greit. Trusler og hets broderer vi ikke.';
    $('greetCount').textContent = HH.chars(state.greetText).length + '/' + cfg.greetingTextMax;
    $('panelTekst').hidden = state.greetType !== 'tekst';
    $('panelLyd').hidden = state.greetType !== 'lyd';
    $('panelVideo').hidden = state.greetType !== 'video';
    $('panelSender').hidden = !state.reveal;
    $('revealHelp').firstElementChild.textContent = state.reveal
      ? 'Navnet vises først når mottakeren trykker «Hvem sendte den?».'
      : 'Mottakeren får bare vite at noen står bak, ikke hvem.';
    document.querySelectorAll('#embChips .chip').forEach(function (c) {
      c.classList.toggle('is-on', c.dataset.chip === state.embroidery);
    });
  }

  function setEmbroidery() {
    var sewn = HH.sew($('emb'), cfg.embroideryMax);
    state.embroidery = sewn.text;
    var stitch = $('preview').querySelector('[data-stitch]');
    if (stitch) HH.setLapp(stitch, sewn.text);
    if (HH.view3d) HH.view3d.setText(sewn.text.trim());
    syncStep2(); save();
    clearErr('emb');
    if (sewn.note && countEmb() < cfg.embroideryMax) showErr(null, 'embErr', sewn.note);      // er magen full, står det alt rett under feltet
  }
  $('emb').addEventListener('input', setEmbroidery);
  $('embChips').addEventListener('click', function (e) {
    var c = e.target.closest('[data-chip]');
    if (c) { $('emb').value = c.dataset.chip; setEmbroidery(); }
  });

  $('greetText').addEventListener('input', function (e) {
    var v = e.target.value, c = HH.chars(v);
    if (c.length > cfg.greetingTextMax) { v = c.slice(0, cfg.greetingTextMax).join(''); e.target.value = v; }
    state.greetText = v; syncStep2(); save();
  });
  $('greetSeg').addEventListener('change', function (e) {
    state.greetType = e.target.value;
    clearErr('media', 'mediaErr');
    HH.store.saveDraftMedia(media[state.greetType] || null);
    syncStep2(); save();
  });
  $('revealYes').addEventListener('change', function () { state.reveal = true; syncStep2(); save(); $('senderName').focus(); });
  $('revealNo').addEventListener('change', function () { state.reveal = false; clearErr('senderName', 'senderErr'); syncStep2(); save(); });
  $('senderName').addEventListener('input', function (e) { state.senderName = e.target.value; clearErr('senderName', 'senderErr'); save(); });

  // Lyd / video
  function onFile(kind, input) {
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    var max = kind === 'lyd' ? cfg.audioMaxBytes : cfg.videoMaxBytes;
    var okType = HH.mimeOf(file).indexOf(kind === 'lyd' ? 'audio/' : 'video/') === 0;   // noen telefoner sier ikke hva slags fil det er
    if (!okType) return showErr(null, 'mediaErr', kind === 'lyd' ? 'Det der er ikke en lydfil. Prøv en annen.' : 'Det der er ikke en video. Prøv en annen.');
    if (!file.size) return showErr(null, 'mediaErr', 'Den fila er tom. Prøv en annen.');
    if (file.size > max) return showErr(null, 'mediaErr', (kind === 'lyd' ? 'Lyden' : 'Videoen') + ' er for stor (' + mb(file.size) + '). Maks er ' + mb(max) + ', så klipp den litt.');
    clearErr(null, 'mediaErr');
    media[kind] = file;
    HH.store.saveDraftMedia(file);
    renderMedia(kind);
  }
  function mb(bytes) {
    if (bytes < 104858) return Math.max(1, Math.round(bytes / 1024)) + ' kB';
    return String(Math.round(bytes / 104857.6) / 10).replace('.', ',') + ' MB';      // 10,5 MB skal ikke leses som 10
  }

  function renderMedia(kind) {
    var box = $(kind === 'lyd' ? 'audioPreview' : 'videoPreview');
    var file = media[kind];
    if (mediaUrls[kind]) { URL.revokeObjectURL(mediaUrls[kind]); mediaUrls[kind] = ''; }
    box.hidden = !file;
    if (!file) { box.innerHTML = ''; return; }
    mediaUrls[kind] = URL.createObjectURL(file);
    var player = kind === 'lyd'
      ? '<audio controls preload="metadata" src="' + mediaUrls[kind] + '"></audio>'
      : '<video controls playsinline preload="metadata" src="' + mediaUrls[kind] + '"></video>';
    box.innerHTML = player +
      '<p class="media-meta"><span>' + esc(file.name || 'Opptak') + ' · ' + mb(file.size) + '</span>' +
      '<button type="button" class="link" data-remove-media="' + kind + '">Fjern</button></p>';
  }
  $('audioFile').addEventListener('change', function (e) { onFile('lyd', e.target); });

  // Opptak direkte i nettleseren (lyd). Virker ikke overalt; da brukes filvalget.
  var rec = null, recTimer = null, recStarted = 0;
  function recLabel() {
    var left = Math.max(0, cfg.audioMaxSeconds - Math.floor((Date.now() - recStarted) / 1000));
    $('recBtn').textContent = 'Stopp opptak (' + left + ' s igjen)';
    if (left <= 0) stopRec();
  }
  function stopRec() {
    clearInterval(recTimer); recTimer = null;
    if (rec && rec.state !== 'inactive') rec.stop();
  }
  $('recBtn').addEventListener('click', function () {
    if (rec && rec.state === 'recording') { stopRec(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return showErr(null, 'mediaErr', 'Opptak støttes ikke her. Velg en lydfil i stedet.');
    }
    clearErr(null, 'mediaErr');
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var chunks = [];
      // Opptaket skal kunne spilles på alle telefoner, også iPhone. mp4 virker overalt, webm gjør ikke det.
      var mime = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm'].filter(function (m) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m); })[0];
      rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      var mine = rec;
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        $('recBtn').textContent = 'Ta opp på nytt';
        $('recBtn').classList.remove('is-rec');
        var then = afterRec; afterRec = null;
        if (!chunks.length) return;
        var type = (mine.mimeType || 'audio/webm').split(';')[0];
        var file = new File(chunks, 'opptak.' + (type.indexOf('mp4') > -1 ? 'm4a' : 'webm'), { type: type });
        media.lyd = file; HH.store.saveDraftMedia(file); renderMedia('lyd'); clearErr(null, 'mediaErr');
        if (then) then();
      };
      rec.start();
      recStarted = Date.now();
      $('recBtn').classList.add('is-rec');
      recLabel(); recTimer = setInterval(recLabel, 500);
    }).catch(function () {
      showErr(null, 'mediaErr', 'Fikk ikke tilgang til mikrofonen. Gi tillatelse, eller velg en lydfil i stedet.');
    });
  });
  $('videoFile').addEventListener('change', function (e) { onFile('video', e.target); });
  $('form2').addEventListener('click', function (e) {
    var r = e.target.closest('[data-remove-media]');
    if (!r) return;
    media[r.dataset.removeMedia] = null;
    HH.store.saveDraftMedia(null);
    renderMedia(r.dataset.removeMedia);
  });
  // Enter er «Neste» på mobiltastaturet: videre til neste felt, ikke rett til bestilling.
  ['form2', 'form3'].forEach(function (id) {
    $(id).addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.defaultPrevented || !e.target.matches('input:not([type="radio"]):not([type="file"])')) return;
      e.preventDefault();
      var fields = [].filter.call($(id).querySelectorAll('input:not([type="file"]), textarea'), function (f) { return f.offsetParent && (f.type !== 'radio' || f.checked); });
      (fields[fields.indexOf(e.target) + 1] || $('flowNext')).focus();
    });
  });
  // Smakebit: avhøret slik mottakeren får det, med det kunden har skrevet eller spilt inn så langt.
  $('seForst').addEventListener('click', function tryOut() {
    if (recFirst(tryOut) || !validate2()) return;
    preview({ type: state.greetType, text: state.greetText.trim(), embroidery: state.embroidery, revealSender: state.reveal, senderName: state.senderName }, state.product, mediaUrls[state.greetType]);
  });
  $('avhorEn').addEventListener('click', function () {
    preview({ type: 'tekst', text: 'Jeg så denne og tenkte på deg. Beklager.', embroidery: state.embroidery.trim() || cfg.embroiderySuggestions[heroIdle % cfg.embroiderySuggestions.length], revealSender: false, senderName: '' }, heroId, '');
  });
  $('form2').addEventListener('submit', function (e) { e.preventDefault(); next(); });
  $('form3').addEventListener('submit', function (e) { e.preventDefault(); next(); });

  // ---------- Validering ----------
  function showErr(inputId, errId, msg) {
    var err = $(errId); err.textContent = msg; err.hidden = false;
    if (inputId) $(inputId).setAttribute('aria-invalid', 'true');
    return false;
  }
  function clearErr(inputId, errId) {
    var err = $(errId || inputId + 'Err'); if (err) { err.hidden = true; err.textContent = ''; }
    if (inputId && $(inputId)) $(inputId).removeAttribute('aria-invalid');
  }
  function focusFirstInvalid(form) {
    var el = form.querySelector('[aria-invalid="true"]') || form.querySelector('.err:not([hidden])');
    if (el) { el.scrollIntoView({ block: 'center' }); if (el.focus) el.focus({ preventScroll: true }); }
  }

  function validate2() {
    var ok = true;
    state.embroidery = state.embroidery.trim();
    state.senderName = state.senderName.trim();
    if (state.greetType !== 'tekst' && !media[state.greetType]) {
      ok = showErr(null, 'mediaErr', state.greetType === 'lyd'
        ? 'Lydhilsen uten lyd. Ta opp noe, eller bytt til tekst.'
        : 'Videohilsen uten video. Legg ved en, eller bytt til tekst.');
    }
    if (state.reveal && !state.senderName) ok = showErr('senderName', 'senderErr', 'Skriv navnet mottakeren skal få se, eller velg å være hemmelig.');
    save();
    if (!ok) focusFirstInvalid($('form2'));
    return ok;
  }

  var fields3 = [
    ['toName', function (v) { return v ? '' : 'Hvem skal få hamsteren? Skriv navnet.'; }],
    ['toAddress', function (v) { return v ? '' : 'Vi trenger en gateadresse å sende den til.'; }],
    ['toZip', function (v) { return /^\d{4}$/.test(v) ? '' : 'Fire sifre.'; }],
    ['toCity', function (v) { return v ? '' : 'Skriv poststedet.'; }],
    ['buyerName', function (v) { return !v ? 'Skriv navnet ditt. Bare vi får se det.' : /\s/.test(v) ? '' : 'Det er bare halve navnet. Skriv etternavnet også.'; }],
    ['email', emailErr]
  ];
  // Si hva som er galt, ikke bare at noe er det.
  function emailErr(v) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return '';
    if (!v) return cfg.demo ? 'Skriv e-postadressen din.' : 'Skriv e-postadressen din, så du får kvittering.';
    if (/\s/.test(v)) return 'Det er et mellomrom i e-postadressen. Ta det bort.';
    if (v.indexOf('@') < 0) return 'E-postadressen mangler en krøllalfa (@).';
    return 'E-postadressen er ikke ferdig. Sjekk slutten.';
  }
  function phoneErr(v) {
    var d = String(v).replace(/\D/g, '');
    if (!d) return 'Skriv mobilnummeret til mottakeren.';
    if (/^\s*(\+|00)/.test(v) && !/^(00)?47/.test(d)) return 'Vi får bare sendt SMS til norske numre.';
    d = d.replace(/^00/, ''); if (d.length > 8) d = d.replace(/^47/, '');
    return d.length === 8 ? 'Norske mobilnumre begynner med 4 eller 9.' : 'Et norsk mobilnummer har åtte sifre. Her står det ' + d.length + '.';
  }
  // Poststedet kommer fra postnummeret. Står først, så feltet er renset før det lagres under.
  HH.zipField($('toZip'), $('toZipNote'), function (city) { state.toCity = city; $('toCity').value = city; clearErr('toCity'); save(); });
  fields3.forEach(function (f) {
    $(f[0]).addEventListener('input', function (e) {
      var v = e.target.value;
      state[f[0]] = v; clearErr(f[0]); save();
    });
  });
  // Har kunden adressen, eller skal vi spørre mottakeren på SMS?
  function syncAddrMode() {
    var ask = state.addrMode === 'spor';
    $('addrAsk').checked = ask; $('addrHave').checked = !ask;
    $('panelAsk').hidden = !ask; $('panelAddr').hidden = ask;
  }
  $('addrAsk').addEventListener('change', function () { state.addrMode = 'spor'; syncAddrMode(); save(); renderSummary(); $('toPhone').focus(); });
  $('addrHave').addEventListener('change', function () { state.addrMode = 'har'; syncAddrMode(); save(); renderSummary(); });
  $('toPhone').addEventListener('input', function (e) { state.toPhone = e.target.value; clearErr('toPhone'); save(); });

  // Adresseforslag mens kunden skriver.
  HH.addressLookup($('toAddress'), function (a) {
    state.toAddress = a.address; state.toZip = a.zip; state.toCity = a.city;
    $('toAddress').value = a.address; $('toZip').value = a.zip; $('toCity').value = a.city;
    ['toAddress', 'toZip', 'toCity'].forEach(function (id) { clearErr(id); });
    $('toZipNote').textContent = '';
    save(); $('buyerName').focus();
  });

  function validate3() {
    var ok = true;
    var ask = state.addrMode === 'spor';
    if (ask) {
      var phone = HH.cleanPhone(state.toPhone);
      if (!phone) ok = showErr('toPhone', 'toPhoneErr', phoneErr(state.toPhone));
      else { state.toPhone = phone; $('toPhone').value = phone; clearErr('toPhone'); }
    }
    fields3.forEach(function (f) {
      if (ask && (f[0] === 'toAddress' || f[0] === 'toZip' || f[0] === 'toCity')) { clearErr(f[0]); return; }
      state[f[0]] = String(state[f[0]] || '').trim();
      var msg = f[1](state[f[0]]);
      if (msg) ok = showErr(f[0], f[0] + 'Err', msg); else clearErr(f[0]);
    });
    save();
    if (!ok) focusFirstInvalid($('form3'));
    return ok;
  }

  // ---------- Steg 3 ----------
  function greetLabel() {
    if (state.greetType === 'lyd') return 'Lydhilsen';
    if (state.greetType === 'video') return 'Videohilsen';
    return state.greetText.trim() ? 'Teksthilsen' : 'Teksthilsen (vi skriver noe vagt)';
  }
  function renderStep3() {
    fields3.forEach(function (f) { $(f[0]).value = state[f[0]]; });
    $('toPhone').value = state.toPhone; $('toZipNote').textContent = '';
    $('buyerNameHelp').firstElementChild.textContent = 'Fornavn og etternavn. Bare vi får se det. ' + (state.reveal ? 'Mottakeren får se «' + state.senderName + '».' : 'Mottakeren må fortsatt gjette.');
    syncAddrMode(); renderSummary(); say('');
    if (cfg.paymentEnabled) $('payNote').textContent = cfg.paymentTest ? 'Dette er en prøvebestilling i testmiljøet til Vipps. Ingen ekte penger trekkes, og ingen hamster sendes. Du trenger testappen til Vipps for å betale.'
      : 'Du betaler med Vipps. Pengene reserveres nå, og trekkes først når hamsteren er sendt.';
  }
  function renderSummary() {
    var p = HH.product(state.product), pr = HH.priceOf(state), ask = state.addrMode === 'spor';
    $('sendInfo').textContent = pr.total + ' kr' + (pr.total === pr.base && cfg.allInclusive ? ', alt er med. ' : ' i alt. ') + sendes(ask);
    var line = function (label, kr) { return '<div><dt>' + label + '</dt><dd>' + (kr ? kr + ' kr' : 'er med') + '</dd></div>'; };
    $('summary').innerHTML =
      '<h3 class="summary-title">Saksmappe</h3>' +
      '<div class="summary-top">' + HH.hamsterFigure(p, state.embroidery, { cls: 'summary-fig' }) +
        '<div><p class="summary-name">' + p.nameHtml + '</p><p class="summary-line">Sier selv: <span class="pen">' + esc(p.alibi) + '</span></p></div>' +
        '<div class="summary-print" aria-hidden="true">' + HH.yarnPrint(p.id, p.garn) + '</div></div>' +
      '<dl class="summary-list">' +
        row('På magen', state.embroidery ? '«' + esc(state.embroidery) + '»' : 'Ingenting. Naken mage.', 2) +
        row('QR-hilsen', esc(greetLabel()), 2) +
        row('Avsender', state.reveal ? 'Avsløres: ' + esc(state.senderName) : 'Hemmelig', 2) +
      '</dl>' +
      '<dl class="summary-list summary-sum">' +
        line(p.nameHtml, pr.base) + (state.embroidery ? line('Ordene på magen', pr.embroidery) : '') + line('Hilsenen', 0) + line('Frakt i Norge', pr.shipping) +
        '<div class="summary-total"><dt>I alt</dt><dd>' + pr.total + ' kr</dd></div>' +
      '</dl>' +
      (cfg.allInclusive ? '<p class="pen summary-pen">Prisen jobbet alene. Ingen tillegg.</p>' : '') +
      '<p class="fineprint">Hver hamster hekles for hånd, så din blir ikke helt lik den på bildet. ' +
        (HH.ownWords(state.embroidery) ? 'Med dine egne ord på magen har du ikke angrerett. Men du kan endre ordene til vi begynner å lage den, og avbestille helt til den er ferdig.' : 'Du har 14 dagers angrerett, og vi betaler returen.') + ' Pynt for voksne, ikke en leke for barn.</p>';
  }
  function row(label, value, goto) {
    return '<div><dt>' + label + '</dt><dd>' + value + ' <button type="button" class="link" data-edit="' + goto + '">Endre</button></dd></div>';
  }
  $('summary').addEventListener('click', function (e) {
    var b = e.target.closest('[data-edit]');
    if (b) backTo(Number(b.dataset.edit));
  });

  // ---------- Bestillingen sendes ----------
  /* Beskjed rett over knappen: feil, eller at noe er endret. */
  function say(text) {
    var el = $('sendMsg');
    el.hidden = !text; el.textContent = text || '';
    if (text) el.focus();
  }
  /* Den røde tråden over knappen viser hvor mye av lyden eller videoen som er kommet fram. */
  function progress(part) {
    var el = $('sendThread'), pct = Math.round((part || 0) * 100);
    el.hidden = part == null;
    if (part == null) return;
    el.style.setProperty('--del', part); el.setAttribute('aria-valuenow', pct);
    $('flowNext').textContent = part < 1 ? 'Sender ' + (state.greetType === 'lyd' ? 'lyden' : 'videoen') + ', ' + pct + ' %' : 'Åpner saken …';
  }
  function sending(on) {
    $('flowNext').disabled = on; $('flowBack').disabled = on; $('flowClose').disabled = on; $('form3').inert = on; $('summary').inert = on;
    document.querySelectorAll('#flowSteps button').forEach(function (b) { if (on) b.disabled = true; });
  }

  // Lukkes vinduet mens saken åpnes, går bestillingen gjennom uten at kunden får vite det. Derfor er alle dører låst imens.
  var busy = false, leaving = false;
  window.addEventListener('beforeunload', function (e) { if (busy && !leaving) { e.preventDefault(); e.returnValue = ''; } });
  function pay() {
    if (busy) return;
    busy = true; say(''); sending(true);
    $('flowNext').textContent = 'Åpner saken …';
    HH.store.createOrder(state, media[state.greetType] || null, { onProgress: progress }).then(function (res) {
      if (res.betal && !cfg.paymentEnabled) {      // betaling ble slått på mens siden sto åpen: kunden skal ha lest det først
        return HH.store.refreshContent().then(function () { done(); go(3, { keepFocus: true }); say('Nå betaler du med Vipps. Se over bestillingen, og trykk en gang til.'); }, function (e) { done(); orderFailed(e); });
      }
      if (res.betal) { leaving = true; progress(null); $('flowNext').textContent = 'Åpner Vipps …'; location.assign(res.betal); return; }
      done(); lastOrder = res; keepReceipt(res); closedReceipt = null;
      startOver();
      renderDone();
      go(4, { keepFocus: true });
      var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
    }, function (e) { done(); orderFailed(e); });
    function done() { busy = false; progress(null); sending(false); }
  }

  // Feltnavnene serveren bruker → feltet i skjemaet, hvilket steg det står i, og hvor feilen skrives om det ikke er <felt>Err.
  var FIELDS = { navn: ['toName', 3], adresse: ['toAddress', 3], postnr: ['toZip', 3], sted: ['toCity', 3], mobil: ['toPhone', 3], kjoper: ['buyerName', 3], epost: ['email', 3],
                 avsender: ['senderName', 2, 'senderErr'], brodering: ['emb', 2], hilsen: ['media', 2], hamster: ['pick', 1] };
  function orderFailed(e) {
    go(3, { keepFocus: true });
    if (e.kode === 'pris_endret') {
      var before = HH.priceOf(state).total;
      return HH.store.refreshContent().then(function () {
        drawFront(); go(3, { keepFocus: true });
        say('Prisen ble endret mens du skrev, fra ' + before + ' kr til ' + total() + '. Er det greit, trykker du en gang til.');
      }, function (err) { say(err.message); });
    }
    if (e.kode === 'stengt') { cfg.shop = { apen: false, melding: e.message }; drawClosed(); renderBar(); say('Vi rakk å stenge før du ble ferdig. Det du har skrevet, ligger her til vi åpner igjen.'); return; }
    var f = e.kode !== 'nett' && FIELDS[e.felt];     // ble forbindelsen brutt, er det bare å prøve igjen her
    if (!f) { say(e.message); return; }
    if (f[0] === 'pick') { state.product = null; state.reached = 1; HH.store.refreshContent().then(drawFront, function () {}); }
    if (f[1] < 3) backTo(f[1]);
    showErr(f[0] === 'media' || f[0] === 'pick' ? null : f[0], f[2] || f[0] + 'Err', e.message);
    var el = $(f[0] === 'media' || f[0] === 'pick' ? f[0] + 'Err' : f[0]);
    el.scrollIntoView({ block: 'center' }); el.focus({ preventScroll: true });
  }

  // ---------- Tilbake fra Vipps ----------
  /* Betalt gir kvitteringen. Avbrutt går til saken, der kunden kan betale på nytt. Ellers venter vi litt, og spør igjen. */
  function checkPayment(code) {
    waiting = true;
    drawWaiting('venter'); if (state.step !== 4 || !flowOpen) openFlow(4);
    var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
    HH.store.followPayment(code, function (status, res) {
      if (status === 'betalt') {
        waiting = false; HH.store.forgetReturn();
        if (HH.store.pendingOrder() === res.order.orderToken) startOver(true);      // kladden kan være en annen hamster
        lastOrder = res; keepReceipt(res); closedReceipt = null; renderDone();
        if (!flowOpen) openFlow(4); else go(4, { keepFocus: true });
        var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
      } else if (!waiting) { /* kunden har lukket. Kvitteringen kommer på e-post. */
      } else if (status === 'avbrutt') { HH.store.forgetReturn(); location.replace(HH.store.orderUrl(res)); }
      else drawWaiting(status, res, code);
    });
  }
  function drawWaiting(status, token, code) {
    if (status === 'venter' && $('done').querySelector('[data-status="venter"]')) return;
    var gone = status === 'borte';
    if (gone) HH.store.forgetReturn();
    $('done').innerHTML = '<div class="betaler" data-status="' + status + '">' +
      '<h2 class="done-title" tabindex="-1">' + (gone ? 'Lenken er brukt opp.' : status === 'lenge' ? 'Vipps har ikke svart.' : 'Vi spør Vipps.') + '</h2>' +
      '<p class="done-lead" role="status">' + (gone ? 'Er bestillingen betalt, ligger kvitteringen i e-posten din, med lenke til saken.'
        : status === 'lenge' ? 'Godkjente du betalingen, er alt i orden. Kvitteringen kommer på e-post så snart Vipps har bekreftet den. Godkjente du den ikke, er ingen penger trukket.'
        : 'Vi hører om betalingen er i orden. Det tar som regel noen sekunder.') + '</p>' +
      (status === 'venter' ? '<div class="betaler-traad" aria-hidden="true"></div>' : '<p class="betaler-valg">' +
        (gone ? '<button class="btn btn-big" type="button" data-lukk>Til forsiden</button>' : '<button class="btn btn-big" type="button" data-igjen>Sjekk igjen</button>' + (token ? '<a class="btn btn-big btn-gul" href="' + esc(HH.store.orderUrl(token)) + '">Se saken</a>' : '')) + '</p>') + '</div>';
    var b = $('done').querySelector('[data-igjen]'), l = $('done').querySelector('[data-lukk]');
    if (b) b.addEventListener('click', function () { $('done').innerHTML = ''; checkPayment(code); });
    if (l) l.addEventListener('click', function () { closeFlow(); });
  }
  /* Kunden trykket tilbake i stedet for å betale. Alt står her, og kan endres. Er den betalt i en annen nettleser, viser vi saken. */
  function backUnpaid() {
    var token = HH.store.pendingOrder();
    busy = leaving = false; progress(null); sending(false); renderBar();
    if (!token) return;
    HH.store.getOrder(token).then(function (o) {
      if (o && o.steg !== 'venter_betaling' && o.steg !== 'avbestilt') { location.replace(HH.store.orderUrl(token)); return; }
      if (flowOpen && state.step === 3) say(o && o.betaling && o.betaling.status === 'uavklart' ? 'Vi har ikke fått svar fra Vipps ennå. Godkjente du betalingen, er alt i orden, og kvitteringen kommer på e-post.'
        : 'Du har ikke betalt ennå, og ingen penger er trukket. Du kan endre på alt før du betaler.');
    }, function () {});
  }

  function drawQr(canvas, text) {
    var qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    var n = qr.getModuleCount(), quiet = 3, scale = Math.max(4, Math.floor(480 / (n + quiet * 2)));
    var size = (n + quiet * 2) * scale;
    canvas.width = canvas.height = size;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#171717';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) {
      if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
  }

  function renderDone() {
    var o = lastOrder.order, g = lastOrder.greeting, p = HH.productOf(o.productId), first = firstName(o.recipient.name);
    var url = HH.store.greetingUrl(g.token), addr = o.addressToken && HH.store.addressUrl(o.addressToken);
    $('done').innerHTML =
      '<p class="case-no">Sak <b>' + esc(o.id) + '</b></p>' +
      '<h2 class="done-title" tabindex="-1">Nå er det gjort.</h2>' +
      '<p class="done-lead">' + (o.test
        ? esc(o.recipient.name) + ' vet ingenting. Hadde dette vært ekte, ville ' + esc(p.name) + ' blitt sendt ' + (o.dueDate ? 'senest ' + HH.dateText(o.dueDate) + '.' : 'innen ' + cfg.shipWithinDays + ' virkedager etter at vi hadde fått adressen.')
        : esc(p.name) + ' skal til ' + esc(o.recipient.name) + ', som ikke vet noe ennå. ' + (o.dueDate ? 'Den sendes senest ' + HH.dateText(o.dueDate) + '.' : 'Den sendes innen ' + cfg.shipWithinDays + ' virkedager etter at vi har fått adressen.')) + '</p>' +
      (lastOrder.forste ? '<p class="note">Det første forsøket ditt kom frem likevel. Du slipper å sende to. Det du rettet etterpå, er ikke med, så rett det under «Følg saken».</p>' : '') +
      (o.test ? '<p class="note prove">Dette er en prøvebestilling. Ingen penger er trukket, og ingen hamster blir sendt.</p>' : '<p class="done-betalt">' + o.priceNok + ' kr er reservert i Vipps, og trekkes når hamsteren er sendt. Kvitteringen kommer ' + (o.buyerEmail ? 'til ' + esc(o.buyerEmail) : 'på e-post') + '.</p>') +
      (addr
        ? '<div class="ask-note"><h3>Vi mangler adressen til ' + esc(first) + '.</h3><p>' + (o.test ? 'Når vi har åpnet, spør vi ' : 'Vi spør ') + esc(first) + ' på SMS til ' + esc(o.recipient.phone.replace(/(\d{3})(\d{2})(\d{3})/, '$1\u00a0$2\u00a0$3')) + '. Vi sier at noen vil sende en liten pakke. Vi har ikke lov å si hvem.</p>' +
          '<p>Går det fortere å spørre selv? Send denne lenken:<br><a href="' + esc(addr) + '" target="_blank" rel="noopener" id="addrLink">' + esc(addr.replace(/^https?:\/\//, '').replace(/#(.{6}).*/, '#$1…')) + '</a></p>' +
          '<p><button class="btn btn-small" type="button" id="copyAddr">Kopier lenken</button> <span id="copyStatus" role="status"></span></p></div>'
        : '') +
      '<div class="done-grid">' +
        '<div class="tag-wrap"><svg class="tag-thread" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6C200 70 340 -20 560 26S900 56 1000 40"/></svg>' +
        '<div class="tag">' +
          '<span class="tag-hole" aria-hidden="true"></span>' +
          '<canvas id="qrCanvas" role="img" aria-label="QR-kode til den private hilsenen"></canvas>' +
          '<p class="tag-text">Skann meg.<br>Jeg kan forklare.</p>' +
        '</div></div>' +
        '<div class="done-side">' +
          HH.hamsterFigure(p, o.embroidery, { cls: 'done-fig' }) +
        '</div>' +
      '</div>' +
      '<div class="done-next">' +
        '<a class="btn btn-big" id="openGreeting" href="' + esc(url) + '" target="_blank" rel="noopener">Se det slik mottakeren får det</a>' +
        '<a class="btn btn-big btn-gul" id="followOrder" href="' + esc(HH.store.orderUrl(o.orderToken)) + '">Følg saken</a>' +
        '<p>Der ser du hvor langt vi er kommet, og der kan du endre ordene, rette adressen og avbestille. Lenken er bare din, så ta vare på den. ' + (o.test ? 'Vi sender den ikke på e-post ennå. ' : '') + '<button class="link" type="button" id="copyOrder">Kopier lenken</button> <span id="copyOrderStatus" role="status"></span></p>' +
        '<button class="link" type="button" id="oneMore">Send en hamster til</button>' +
        '<button class="link" type="button" id="shareBtn">Del siden uten å innrømme noe</button>' +
        '<p class="fineprint" id="shareStatus" role="status" hidden></p>' +
      '</div>' +
      '<p class="fineprint">Lenken bak QR-koden er tilfeldig og kan ikke gjettes. Alle som har koden, kan åpne hilsenen.</p>';
    $('copyOrder').addEventListener('click', function () { HH.copy(HH.store.orderUrl(o.orderToken), $('copyOrderStatus')); });
    if (addr) $('copyAddr').addEventListener('click', function () { HH.copy(addr, $('copyStatus')); });
    drawQr($('qrCanvas'), url);
    $('openGreeting').addEventListener('click', function (e) {
      // Vis i et mobilstort vindu oppå butikken. Den ekte QR-lenken går til hilsen.html.
      e.preventDefault();
      openGreetingView(function (root, opts) { HH.openGreeting(root, g.token, opts); });
    });
    $('oneMore').addEventListener('click', function () { shelveReceipt(); go(1, { push: true }); });
    $('shareBtn').addEventListener('click', function () {
      // Deler butikken, aldri den private hilsenlenken.
      var shopUrl = cfg.shopUrl, status = $('shareStatus');
      var copy = function () { status.hidden = false; HH.copy(shopUrl, status); };
      if (navigator.share) {
        navigator.share({ title: 'Ingen ba om dette.', text: 'Noen kommer til å få en heklet hamster i posten. Det var ikke meg.', url: shopUrl }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          copy();
        });
      } else copy();
    });
  }

  /* Bare det kvitteringen viser, og bare i denne fanen. Da tåler den ny lasting og Tilbake fra «Følg saken». */
  function keepReceipt(k, closed) {
    var o = k.order, small = { order: { id: o.id, orderToken: o.orderToken, addressToken: o.addressToken, productId: o.productId, embroidery: o.embroidery, dueDate: o.dueDate, test: o.test, priceNok: o.priceNok,
      recipient: { name: o.recipient.name, phone: o.recipient.phone } }, greeting: { token: k.greeting.token }, forste: k.forste, lukket: !!closed };
    HH.store.saveReceipt(small); return small;
  }
  function onward() { return state.product ? Math.min(state.reached, 3) : 1; }      // en påbegynt sak ligger der den lå
  function showReceipt(k) { closedReceipt = null; lastOrder = keepReceipt(k); renderDone(); openFlow(4); }
  function shelveReceipt() {
    closedReceipt = HH.store.loadReceipt() && keepReceipt(lastOrder, true);      // er saken henlagt fra «Følg saken», er den borte herfra også
    lastOrder = null;
    state.step = onward();
    updateResume();
  }
  /* Skjemaet tømmes med en gang saken er åpnet. Kvitteringen klarer seg selv. */
  function startOver(paid) {
    state = blank(); brandNew = true;
    media = { lyd: null, video: null };
    ['lyd', 'video'].forEach(renderMedia);
    HH.store.clearDraft(!paid);
  }

  // ---------- «Se som mottaker» ----------
  var viewFocus = null;
  function openGreetingView(draw) {
    viewFocus = document.activeElement;
    $('grView').hidden = false;
    $('flow').setAttribute('inert', ''); $('site').setAttribute('inert', '');
    document.documentElement.classList.add('locked');
    draw($('grViewBody'), { onHome: function () { closeGreetingView(); } });
    if (ignorePop) queued = steps; else record('pushState');      // eget skritt i historikken, så Tilbake lukker avhøret og ikke siden
    $('grViewClose').focus();
  }
  function closeGreetingView(viaBack) {
    $('grView').hidden = true;
    $('grViewBody').innerHTML = '';
    $('flow').removeAttribute('inert');
    if (!flowOpen) { $('site').removeAttribute('inert'); document.documentElement.classList.remove('locked'); }
    if (viaBack !== true) travel(-1);
    if (viewFocus && viewFocus.isConnected) viewFocus.focus({ preventScroll: true });
  }
  $('grViewClose').addEventListener('click', function () { closeGreetingView(); });
  function preview(greeting, productId, url) {
    openGreetingView(function (root, opts) { opts.utkast = true; HH.renderGreeting(root, { greeting: greeting, mediaUrl: url, product: HH.product(productId) }, opts); });
  }

  // Utklipp fra verkstedet må klippes til først. Til de er klare, vises bildet.
  drawFront();
  HH.cutsReady(cfg.products).then(function (nye) { if (nye) drawFront(); });
  updateResume();
  // Kvitteringen kommer fram igjen av seg selv ved ny lasting og Tilbake. Den som trykker seg hit på nytt, får stripa.
  (function () {
    var code = HH.store.returnCode(), kept = HH.store.loadReceipt(), nav = performance.getEntriesByType('navigation')[0];
    if (kept && (code || kept.lukket || !nav || nav.type === 'navigate')) { closedReceipt = keepReceipt(kept, true); kept = null; updateResume(); }
    if (code) checkPayment(code);
    else if (kept) { steps = (history.state && history.state.hhSteps) || []; showReceipt(kept); HH.store.checkReceipt(kept); }
    else if (HH.store.pendingOrder() && state.product && (location.hash === '#fortsett' || (history.state && (history.state.hhSteps || []).indexOf(3) >= 0))) mediaReady.then(function () { steps = []; openFlow(3); backUnpaid(); });
  })();
  // Noen nettlesere henter hele siden fra minnet når man går tilbake. Da kan saken ha endret seg imens.
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted || waiting) return;
    if (leaving) return backUnpaid();
    var kept = HH.store.loadReceipt();
    if (flowOpen && state.step === 4) { if (kept) { lastOrder = kept; renderDone(); } else closeFlow(); }
    else { closedReceipt = kept; updateResume(); }
  });
})();
