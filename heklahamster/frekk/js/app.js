/* Heklahamster – forside og bestillingsflyt. */
'use strict';
(function () {
  var cfg = HH.config, esc = HH.esc;
  var $ = function (id) { return document.getElementById(id); };
  var price = cfg.priceNok + ' kr';                       // «fra»-pris på forsiden
  var total = function () { return HH.priceOf(state).total + ' kr'; };

  // Bilder i den statiske HTML-en
  document.querySelectorAll('img[data-img]').forEach(function (img) { img.src = cfg.img(img.dataset.img); });
  if (!cfg.demo) document.querySelectorAll('[data-demo-note]').forEach(function (el) { el.hidden = true; });

  // ---------- Tilstand ----------
  var blank = function () {
    return { step: 1, reached: 1, product: null, embroidery: '', greetType: 'tekst', greetText: '',
             reveal: false, senderName: '', toName: '', addrMode: 'har', toPhone: '', toAddress: '', toZip: '', toCity: '', email: '' };
  };
  var saved = HH.store.loadDraft();
  var state = Object.assign(blank(), saved || {});
  if (!HH.product(state.product)) { state.product = null; state.step = 1; state.reached = 1; }
  var media = { lyd: null, video: null };   // valgte filer (i minnet + IndexedDB for aktiv type)
  var mediaUrls = { lyd: '', video: '' };
  var lastOrder = null;
  var flowOpen = false;

  function save() { HH.store.saveDraft(state); updateResume(); }

  HH.store.loadDraftMedia().then(function (file) {
    if (file && (state.greetType === 'lyd' || state.greetType === 'video')) {
      media[state.greetType] = file;
      renderMedia(state.greetType);
    }
  });

  $('facts').textContent = 'Ca. ' + cfg.sizeCm + ' cm høy. Pynt for voksne, ikke en leke. Sendes innen ' + cfg.shipWithinDays + ' virkedager. Frakt ' + cfg.shippingNok + ' kr i hele Norge. Brodering + ' + cfg.embroideryPriceNok + ' kr.';

  // ---------- Forside: produktene ----------
  // Alle står på rekke. Den kunden trykker på, tar et skritt fram.
  $('products').innerHTML = cfg.products.map(function (p, i) {
    return '<button class="product" type="button" data-suspect="' + p.id + '" style="--b:' + parseInt(p.cut.ar, 10) + ';--ar:' + p.cut.ar + '">' +
      '<img src="' + cfg.img('kutt-' + p.id) + '" alt="" loading="lazy">' +
      '<span class="product-no" aria-hidden="true">' + (i + 1) + '</span><span class="visually-hidden">' + p.nameHtml + '</span>' +
    '</button>';
  }).join('');
  function pointAt(id) {
    var i = cfg.products.findIndex(function (p) { return p.id === id; }), p = cfg.products[i];
    document.querySelectorAll('[data-suspect]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.suspect === id)); });
    $('dossier').innerHTML =
      '<div class="dossier-photo"><img src="' + cfg.img(id) + '" alt="' + esc(p.name) + ', heklet hamster" width="800" height="1000"><span class="dossier-no" aria-hidden="true">' + (i + 1) + '</span></div>' +
      '<div class="dossier-text">' +
        '<h3>' + p.nameHtml + '</h3><p class="dossier-line">' + esc(p.line) + '</p>' +
        '<dl><div><dt>Kjennetegn</dt><dd>' + esc(p.mark) + '</dd></div><div><dt>Sier selv</dt><dd class="pen">' + esc(p.alibi) + '</dd></div></dl>' +
        '<button class="btn btn-big" type="button" data-pick="' + p.id + '">Ta den. ' + price + '</button>' +
      '</div>';
  }
  $('products').addEventListener('click', function (e) { var b = e.target.closest('[data-suspect]'); if (b) pointAt(b.dataset.suspect); });
  pointAt('stripe');

  // ---------- Ingen er like: et nytt avtrykk for hvert trykk ----------
  var printNo = 0;
  function newPrint() {
    $('bigPrint').innerHTML = HH.yarnPrint('avtrykk' + printNo, ['#d92b1c', '#314ee8', '#171717', '#7f8f45', '#c8922f'][printNo % 5]);
    printNo++;
  }
  $('newPrint').addEventListener('click', newPrint);
  newPrint();

  // Den ledige plassen nederst: to som venter, og et omriss av tråd.
  document.querySelectorAll('[data-kutt]').forEach(function (el) { el.innerHTML = '<img src="' + cfg.img('kutt-' + el.dataset.kutt) + '" alt="">'; });

  // ---------- Mistenk alle ----------
  $('notes').innerHTML = cfg.suspects.map(function (s, i) {
    return '<li><button type="button" class="note-card" data-ask="' + i + '"><b><i>' + (i + 1) + '</i> ' + esc(s.who) + '</b>' +
      '<span>Motiv: ' + esc(s.why) + '</span><em class="pen" hidden>' + esc(s.says) + '</em></button></li>';
  }).join('');
  $('notes').addEventListener('click', function (e) {
    var b = e.target.closest('[data-ask]'); if (!b) return;
    b.querySelector('em').hidden = false; b.classList.add('is-asked');
    var left = document.querySelectorAll('.note-card:not(.is-asked)').length, s = cfg.suspects[Number(b.dataset.ask)];
    $('verdict').textContent = left ? s.who + ': ' + s.says : 'Alle nekter. Én av dem lyver, og hamsteren sier ingenting.';
  });

  // Samme mål for alle: 967 piksler er den høyeste, så høyden på veggen stemmer mellom dem.
  $('pick').innerHTML = cfg.products.map(function (p) {
    return '<button class="pick-card" type="button" aria-pressed="false" data-pick="' + p.id + '">' +
      '<span class="pick-ham"><img src="' + cfg.img('kutt-' + p.id) + '" alt="" style="height:' + (parseInt(p.cut.ar.split('/')[1], 10) / 9.67).toFixed(1) + '%"></span>' +
      '<span class="pick-name">' + p.nameHtml + '</span>' +
      '<span class="pick-line">' + esc(p.line) + '</span>' +
    '</button>';
  }).join('');

  $('embChips').innerHTML = cfg.embroiderySuggestions.map(function (s) {
    return '<button type="button" class="chip" data-chip="' + esc(s) + '">' + esc(s) + '</button>';
  }).join('');

  document.addEventListener('click', function (e) {
    var pick = e.target.closest('[data-pick]');
    if (pick) { choose(pick.dataset.pick, pick.querySelector('.pick-ham img')); return; }
    if (e.target.closest('[data-start]')) { openFlow(state.product ? Math.min(state.step, 3) : 1); }
  });

  /* «from» er bildet kunden trykket på. Der nettleseren støtter View Transitions, flyr det
     samme bildet inn i forhåndsvisningen i steg 2. Ellers byttes det rett over. */
  function choose(id, from) {
    state.product = id;
    state.reached = Math.max(state.reached, 2);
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
  var heroId = state.product || 'skjev', heroIdle = 0, heroTimer = null;
  $('heroThumbs').innerHTML = cfg.products.map(function (p) {
    return '<button type="button" data-hero="' + p.id + '" aria-label="' + esc(p.name) + '"><img src="' + cfg.img('kutt-' + p.id) + '" alt=""></button>';
  }).join('');
  $('heroFine').textContent = cfg.priceNok + ' kr for hamsteren, ' + cfg.embroideryPriceNok + ' kr for ord på magen og ' + cfg.shippingNok + ' kr i frakt. Heklet for hånd i Norge.';
  $('sceneHam').innerHTML = HH.lapp({ x: 51.3, y: 63.5, w: 18, h: 9.6, rot: -17 }, ' ', 'eske', 'cut-lapp');
  var shownHero = '';
  function renderHero() {
    var p = HH.product(heroId), text = state.embroidery.trim() || cfg.embroiderySuggestions[heroIdle % cfg.embroiderySuggestions.length];
    if (shownHero !== heroId) {   // bare når hamsteren byttes, så skjermlesere ikke får samme linje om igjen
      shownHero = heroId;
      $('heroCut').innerHTML = HH.cutout(p, text);
      $('heroSign').innerHTML = '<b>' + p.nameHtml + '</b> ' + esc(p.line);
      document.querySelectorAll('[data-hero]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.hero === heroId)); });
    } else HH.setLapp($('heroCut').querySelector('.lapp'), text);
    HH.setLapp($('sceneHam').querySelector('.lapp'), text);
    if (document.activeElement !== $('heroText')) $('heroText').value = state.embroidery;
    $('heroCount').textContent = countEmb() + '/' + cfg.embroideryMax;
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
    var v = HH.clampChars(e.target.value, cfg.embroideryMax);
    if (v !== e.target.value) e.target.value = v;
    state.embroidery = v; renderHero(); save();
  });
  $('heroThumbs').addEventListener('click', function (e) { var b = e.target.closest('[data-hero]'); if (b) setHero(b.dataset.hero); });
  $('heroCut').addEventListener('click', function () {
    var i = cfg.products.findIndex(function (p) { return p.id === heroId; });
    setHero(cfg.products[(i + 1) % cfg.products.length].id);
  });
  $('heroForm').addEventListener('submit', function (e) { e.preventDefault(); choose(heroId, null); });
  // Til kunden skriver selv, viser lappen eksempler (aldri lagret som bestilling).
  heroTimer = setInterval(function () {
    if (state.embroidery || flowOpen || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    heroIdle++; renderHero();
  }, 2800);

  // ---------- «Fortsett bestillingen» ----------
  function updateResume() {
    var p = HH.product(state.product);
    var btn = $('resume');
    btn.hidden = !p || flowOpen;
    if (p) btn.textContent = 'Fortsett med ' + p.name + ' →';
  }
  $('resume').addEventListener('click', function () { openFlow(Math.min(state.step, 3)); });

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
    if (state.step === 4) resetAfterOrder();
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
  var steps = [], ignorePop = 0, queued = null;
  function record(how) { try { history[how]({ hhSteps: steps }, ''); } catch (e) { /* sandkasse */ } }
  function pushStep(step) {
    steps = steps.concat(step);
    if (ignorePop) { queued = steps; return; }   // vent til forrige forflytning er ferdig
    record('pushState');
  }
  function travel(n) { ignorePop++; queued = null; history.go(n); }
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
    if (step > 1 && !state.product) step = 1;
    if (step === 4 && !lastOrder) step = 3;
    // Ingen vei til steg 3 går utenom sjekken av steg 2, heller ikke steglinja eller fram-knappen.
    var missing = step === 3 && !step2Ok();
    if (missing) step = 2;
    if (step === 3) { state.embroidery = state.embroidery.trim(); state.senderName = state.senderName.trim(); }
    state.step = step;
    if (step < 4) state.reached = Math.max(state.reached, step);
    if (step < 4) save();

    document.querySelectorAll('.fstep').forEach(function (s) { s.hidden = Number(s.dataset.step) !== step; });
    $('flowSteps').classList.toggle('is-finished', step === 4);
    if (step !== 2) stopRec();
    document.querySelectorAll('#flowSteps button').forEach(function (b) {
      var n = Number(b.dataset.goto);
      b.disabled = step === 4 || n > state.reached || (n > 1 && !state.product);
      b.classList.toggle('is-current', n === step);
      b.classList.toggle('is-done', n < step || step === 4);
      if (n === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });

    if (step === 1) renderPick();
    if (step === 2) renderStep2();
    if (step === 3) renderStep3();
    renderBar();

    $('flowBody').scrollTop = 0;
    var title = document.querySelector('.fstep[data-step="' + step + '"] .fstep-title');
    if (title && !opts.keepFocus) title.focus({ preventScroll: true });

    if (opts.push && steps[steps.length - 1] !== step) pushStep(step);
    if (missing) validate2();
  }

  window.addEventListener('popstate', function (e) {
    if (ignorePop) {
      ignorePop--;
      if (!ignorePop && queued) { steps = queued; queued = null; record('pushState'); }
      return;
    }
    if (!flowOpen) return;
    steps = (e.state && e.state.hhSteps) || [];
    if (!$('grView').hidden) { closeGreetingView(); pushStep(4); return; }
    var s = steps[steps.length - 1];
    if (s && s < 4 && state.step !== 4) go(Math.min(s, state.reached)); else closeFlow(!steps.length);
  });

  $('flowSteps').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-goto]');
    if (!b || b.disabled) return;
    var n = Number(b.dataset.goto);
    if (n < state.step) backTo(n); else go(n, { push: true });
  });

  $('flowBack').addEventListener('click', function () { backTo(state.step - 1); });
  $('flowNext').addEventListener('click', next);

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !flowOpen) return;
    if (!$('grView').hidden) closeGreetingView(); else closeFlow();
  });

  function renderBar() {
    var bar = $('flowBar'), nextBtn = $('flowNext'), back = $('flowBack');
    var p = HH.product(state.product);
    bar.hidden = state.step === 4 || (state.step === 1 && !p);
    back.hidden = state.step === 1;
    nextBtn.disabled = false;
    if (state.step === 1 && p) nextBtn.textContent = 'Videre med ' + p.name + ' →';
    if (state.step === 2) nextBtn.textContent = 'Videre →';
    if (state.step === 3) nextBtn.textContent = cfg.paymentEnabled ? 'Betal ' + total() : 'Betal ' + total() + ' (demo)';
  }

  function next() {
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
    $('embPrice').textContent = '+ ' + cfg.embroideryPriceNok + ' kr';
    $('embPrice').classList.toggle('is-on', n > 0);
    $('greetCount').textContent = HH.chars(state.greetText).length + '/' + cfg.greetingTextMax;
    $('panelTekst').hidden = state.greetType !== 'tekst';
    $('panelLyd').hidden = state.greetType !== 'lyd';
    $('panelVideo').hidden = state.greetType !== 'video';
    $('panelSender').hidden = !state.reveal;
    $('revealHelp').firstElementChild.textContent = state.reveal
      ? 'Navnet vises først når mottakeren trykker «Hvem sendte den?».'
      : 'Mottakeren får bare vite at noen står bak. Vi lagrer ikke navnet ditt på hilsenen.';
    document.querySelectorAll('#embChips .chip').forEach(function (c) {
      c.classList.toggle('is-on', c.dataset.chip === state.embroidery);
    });
  }

  function setEmbroidery(value, fromInput) {
    var clamped = HH.clampChars(value, cfg.embroideryMax);
    state.embroidery = clamped;
    if (!fromInput || clamped !== value) $('emb').value = clamped;
    var stitch = $('preview').querySelector('[data-stitch]');
    if (stitch) HH.setLapp(stitch, clamped);
    if (HH.view3d) HH.view3d.setText(clamped.trim());
    clearErr('emb');
    syncStep2(); save();
  }
  $('emb').addEventListener('input', function (e) { setEmbroidery(e.target.value, true); });
  $('embChips').addEventListener('click', function (e) {
    var c = e.target.closest('[data-chip]');
    if (c) setEmbroidery(c.dataset.chip, false);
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
    var okType = file.type.indexOf(kind === 'lyd' ? 'audio/' : 'video/') === 0;
    if (!okType) return showErr(null, 'mediaErr', kind === 'lyd' ? 'Det der er ikke en lydfil. Prøv en annen.' : 'Det der er ikke en video. Prøv en annen.');
    if (file.size > max) return showErr(null, 'mediaErr', 'Filen er for stor (' + mb(file.size) + '). Maks er ' + mb(max) + '.');
    clearErr(null, 'mediaErr');
    media[kind] = file;
    HH.store.saveDraftMedia(file);
    renderMedia(kind);
  }
  function mb(bytes) {
    if (bytes < 104858) return Math.max(1, Math.round(bytes / 1024)) + ' kB';
    return (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0).replace('.', ',') + ' MB';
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
      rec = new MediaRecorder(stream);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        $('recBtn').textContent = 'Ta opp på nytt';
        $('recBtn').classList.remove('is-rec');
        if (!chunks.length) return;
        var type = rec.mimeType || 'audio/webm';
        var file = new File(chunks, 'opptak.' + (type.indexOf('mp4') > -1 ? 'm4a' : 'webm'), { type: type });
        media.lyd = file; HH.store.saveDraftMedia(file); renderMedia('lyd');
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
    ['email', function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : 'Skriv e-postadressen din, så du får kvittering.'; }]
  ];
  fields3.forEach(function (f) {
    $(f[0]).addEventListener('input', function (e) {
      var v = e.target.value;
      if (f[0] === 'toZip') { v = v.replace(/\D/g, '').slice(0, 4); e.target.value = v; }
      state[f[0]] = v; clearErr(f[0]); save();
    });
  });
  // Har kunden adressen, eller skal vi spørre mottakeren på SMS?
  function syncAddrMode() {
    var ask = state.addrMode === 'spor';
    $('addrAsk').checked = ask; $('addrHave').checked = !ask;
    $('panelAsk').hidden = !ask; $('panelAddr').hidden = ask;
  }
  $('addrAsk').addEventListener('change', function () { state.addrMode = 'spor'; syncAddrMode(); save(); renderBar(); $('toPhone').focus(); });
  $('addrHave').addEventListener('change', function () { state.addrMode = 'har'; syncAddrMode(); save(); renderBar(); });
  $('toPhone').addEventListener('input', function (e) { state.toPhone = e.target.value; clearErr('toPhone'); save(); });

  // Adresseforslag mens kunden skriver, og poststed fra postnummer.
  HH.addressLookup($('toAddress'), function (a) {
    state.toAddress = a.address; state.toZip = a.zip; state.toCity = a.city;
    $('toAddress').value = a.address; $('toZip').value = a.zip; $('toCity').value = a.city;
    ['toAddress', 'toZip', 'toCity'].forEach(function (id) { clearErr(id); });
    save(); $('email').focus();
  });
  $('toZip').addEventListener('input', function (e) {
    var zip = e.target.value;
    if (!/^\d{4}$/.test(zip)) return;
    HH.postalLookup(zip).then(function (city) {
      if (!city || $('toZip').value !== zip) return;
      state.toCity = city; $('toCity').value = city; clearErr('toCity'); save();
    });
  });

  function validate3() {
    var ok = true;
    var ask = state.addrMode === 'spor';
    if (ask) {
      var phone = HH.cleanPhone(state.toPhone);
      if (!phone) ok = showErr('toPhone', 'toPhoneErr', 'Skriv et norsk mobilnummer med åtte sifre.');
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
    var p = HH.product(state.product);
    fields3.forEach(function (f) { $(f[0]).value = state[f[0]]; });
    $('toPhone').value = state.toPhone;
    syncAddrMode();
    var pr = HH.priceOf(state);
    $('summary').innerHTML =
      '<h3 class="summary-title">Saksmappe</h3>' +
      '<div class="summary-top">' + HH.hamsterFigure(p, state.embroidery, { cls: 'summary-fig' }) +
        '<div><p class="summary-name">' + p.nameHtml + '</p><p class="summary-line">Sier selv: <span class="pen">' + esc(p.alibi) + '</span></p></div>' +
        '<div class="summary-print" aria-hidden="true">' + HH.yarnPrint(p.id, p.garn) + '</div></div>' +
      '<dl class="summary-list">' +
        row('Brodering', state.embroidery ? '«' + esc(state.embroidery) + '»' : 'Ingen. Naken mage.', 2) +
        row('QR-hilsen', esc(greetLabel()), 2) +
        row('Avsender', state.reveal ? 'Avsløres: ' + esc(state.senderName) : 'Hemmelig', 2) +
      '</dl>' +
      '<dl class="summary-list summary-sum">' +
        '<div><dt>Hamster med QR-hilsen</dt><dd>' + pr.base + ' kr</dd></div>' +
        (pr.embroidery ? '<div><dt>Brodering</dt><dd>' + pr.embroidery + ' kr</dd></div>' : '') +
        '<div><dt>Frakt i Norge</dt><dd>' + pr.shipping + ' kr</dd></div>' +
        '<div class="summary-total"><dt>Å betale</dt><dd>' + pr.total + ' kr</dd></div>' +
      '</dl>' +
      '<p class="fineprint">Sendes innen ' + cfg.shipWithinDays + ' virkedager. Hver hamster hekles for seg, så din blir ikke helt lik den på bildet. ' + (pr.embroidery ? 'Brodert vare har ikke angrerett, siden den er laget for én person.' : 'Du har 14 dagers angrerett.') + ' Pynt for voksne, ikke en leke for barn.</p>' +
      (cfg.priceIsPlaceholder ? '<p class="fineprint">Konseptpris. Endelig pris settes før butikken åpner.</p>' : '');
    $('payNote').textContent = cfg.paymentEnabled ? '' :
      'Demo: Knappen trekker ingen penger og sender ingen hamster. Du får se bekreftelsen og hilsenen.';
    $('payNote').hidden = cfg.paymentEnabled;
  }
  function row(label, value, goto) {
    return '<div><dt>' + label + '</dt><dd>' + value + ' <button type="button" class="link" data-edit="' + goto + '">Endre</button></dd></div>';
  }
  $('summary').addEventListener('click', function (e) {
    var b = e.target.closest('[data-edit]');
    if (b) backTo(Number(b.dataset.edit));
  });

  // ---------- Betaling (demo) ----------
  function pay() {
    var btn = $('flowNext');
    btn.disabled = true;
    if (cfg.paymentEnabled) {
      // Her kobles Vipps/Stripe på: opprett ordrekladd på server, send kunden til betaling,
      // og vis bekreftelsen først når betalingen er bekreftet av betalingsleverandøren.
      btn.disabled = false;
      $('payNote').hidden = false;
      $('payNote').textContent = 'Betalingsløsningen er ikke konfigurert.';
      return;
    }
    btn.textContent = 'Lager bestillingen …';
    HH.store.createOrder(state, media[state.greetType] || null).then(function (res) {
      lastOrder = res;
      renderDone();
      go(4, { keepFocus: true });
      HH.store.clearDraft();
      var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
    }).catch(function () {
      btn.disabled = false; renderBar();
      $('payNote').hidden = false;
      $('payNote').textContent = 'Noe gikk galt da bestillingen skulle lagres. Det du har fylt ut er trygt. Prøv en gang til.';
    });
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
    var o = lastOrder.order, g = lastOrder.greeting, p = HH.product(o.productId);
    var url = HH.store.greetingUrl(g.token);
    $('done').innerHTML =
      '<p class="case-no">' + (cfg.demo ? 'Demo-bestilling ' : 'Bestilling ') + esc(o.id) + '</p>' +
      '<h2 class="done-title" tabindex="-1">' + (cfg.demo ? 'Slik blir det.' : 'Den er på vei.') + '</h2>' +
      '<p class="done-lead">' + (cfg.demo
        ? 'Ingen penger er trukket, og ingen hamster er sendt. Når butikken åpner, går ' + esc(p.name) + ' til ' + esc(o.recipient.name) + ' med denne QR-koden rundt halsen.'
        : esc(p.name) + ' sendes til ' + esc(o.recipient.name) + '. Kvittering kommer på e-post.') + '</p>' +
      (o.addressToken
        ? '<div class="note ask-note"><p><b>Vi mangler adressen.</b> Når butikken er åpen, får ' + esc(o.recipient.name) + ' denne SMS-en på ' + esc(o.recipient.phone) + ':</p>' +
          '<p class="sms">Hei! Noen vil sende deg en pakke fra Heklahamster.no. Vi kan ikke si hva det er, men vi trenger adressen din: ' +
          '<a href="' + esc(HH.store.addressUrl(o.addressToken)) + '" target="_blank" rel="noopener" id="addrLink">Skriv adressen din</a></p>' +
          (cfg.demo ? '<p class="fineprint">Demo: ingen SMS er sendt. Lenken virker i denne nettleseren.</p>' : '') + '</div>'
        : '') +
      '<div class="done-grid">' +
        '<div class="tag-wrap"><svg class="tag-thread" viewBox="0 0 1000 60" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M0 6C200 70 340 -20 560 26S900 56 1000 40"/></svg>' +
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
        '<a class="btn btn-big" id="openGreeting" href="' + esc(url) + '" target="_blank" rel="noopener">Se hilsenen som mottakeren</a>' +
        '<button class="link" type="button" id="oneMore">Send en hamster til</button>' +
        '<button class="link" type="button" id="shareBtn">Del siden uten å innrømme noe</button>' +
        '<p class="fineprint" id="shareStatus" role="status" hidden></p>' +
      '</div>' +
      '<p class="fineprint">Lenken bak QR-koden er tilfeldig og kan ikke gjettes. Bare den som har lenken, kommer inn.' +
        (cfg.demo ? ' I demoen ligger hilsenen kun i denne nettleseren.' : '') + '</p>';
    drawQr($('qrCanvas'), url);
    $('openGreeting').addEventListener('click', function (e) {
      // Vis i et mobilstort vindu oppå butikken. Den ekte QR-lenken går til hilsen.html.
      e.preventDefault();
      openGreetingView(g.token);
    });
    $('oneMore').addEventListener('click', function () { resetAfterOrder(); go(1, { push: true }); });
    $('shareBtn').addEventListener('click', function () {
      // Deler butikken, aldri den private hilsenlenken.
      var shopUrl = cfg.shopUrl, status = $('shareStatus');
      var copied = function () { status.hidden = false; status.textContent = 'Lenken er kopiert: ' + shopUrl; };
      var manual = function () { status.hidden = false; status.textContent = 'Del denne: ' + shopUrl; };
      if (navigator.share) {
        navigator.share({ title: 'Ingen ba om dette.', text: 'Noen kommer til å få en heklet hamster i posten. Det var ikke meg.', url: shopUrl }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          if (navigator.clipboard) navigator.clipboard.writeText(shopUrl).then(copied, manual); else manual();
        });
      } else if (navigator.clipboard) { navigator.clipboard.writeText(shopUrl).then(copied, manual); } else { manual(); }
    });
  }

  function resetAfterOrder() {
    lastOrder = null;
    state = blank();
    media = { lyd: null, video: null };
    ['lyd', 'video'].forEach(renderMedia);
    HH.store.clearDraft();
    updateResume();
  }

  // ---------- «Se som mottaker» ----------
  function openGreetingView(token) {
    HH.store.getGreeting(token).then(function (data) {
      $('grView').hidden = false;
      $('flow').setAttribute('inert', '');
      HH.renderGreeting($('grViewBody'), data, { onHome: closeGreetingView });
      $('grViewClose').focus();
    });
  }
  function closeGreetingView() {
    $('grView').hidden = true;
    $('grViewBody').innerHTML = '';
    $('flow').removeAttribute('inert');
    var b = $('openGreeting'); if (b) b.focus();
  }
  $('grViewClose').addEventListener('click', closeGreetingView);

  renderHero();
  updateResume();
})();
