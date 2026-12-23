/* Heklahamster – forside og bestillingsflyt. */
'use strict';
(function () {
  var cfg = HH.config, esc = HH.esc;
  var $ = function (id) { return document.getElementById(id); };
  var total = function () { return HH.priceOf(state).total + ' kr'; };

  // Bilder i den statiske HTML-en
  document.querySelectorAll('img[data-img]').forEach(function (img) { img.src = cfg.img(img.dataset.img); });
  if (!cfg.demo) document.querySelectorAll('[data-demo-note]').forEach(function (el) { el.hidden = true; });

  // Bare mellomrom teller som tomt: ingen lapp og ingen pris.
  function tegnBrukt() { return state.embroidery.trim() ? HH.chars(state.embroidery).length : 0; }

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

  var mediaKlar = false;
  HH.store.loadDraftMedia().catch(function () { return null; }).then(function (file) {
    mediaKlar = true;
    if (file && (state.greetType === 'lyd' || state.greetType === 'video')) {
      media[state.greetType] = file;
      renderMedia(state.greetType);
    }
  });

  $('facts').innerHTML = '<dl>' +
    [['Hamster med hilsen', cfg.priceNok + ' kr'], ['Ord på magen', cfg.embroideryPriceNok + ' kr'], ['Frakt i hele Norge', cfg.shippingNok + ' kr'],
     ['Høyde', 'ca. ' + cfg.sizeCm + ' cm'], ['Heklet i', 'Norge'], ['Sendes innen', cfg.shipWithinDays + ' virkedager']]
      .map(function (r) { return '<div><dt>' + r[0] + '</dt> <dd>' + r[1] + '</dd></div>'; }).join('') +
    '</dl><p>Pynt for voksne, ikke en leke.</p>';

  // ---------- Forside: produktene ----------
  // Lappen klippes etter hamsteren: --bred styrer bredden, og utsnittet settes med utsnitt().
  function lappFigur(p, lazy) { return '<span class="sydd">' + HH.hamsterFigure(p, '', { cls: 'utsnitt', lazy: lazy }) + '</span>'; }
  function utsnitt(el, l) {
    el.style.setProperty('--x', l ? l[0] / 100 : .5);
    el.style.setProperty('--y', l ? l[1] / 100 : .58);
    el.style.setProperty('--z', l ? l[2] : 1);
  }
  $('products').innerHTML = cfg.products.map(function (p) {
    return '<button class="product" type="button" data-pick="' + p.id + '" style="--bred:' + (p.bred || .8) + '" aria-label="Velg ' + esc(p.name) + '. ' + esc(p.line) + '">' +
      lappFigur(p, true) + '<span class="product-name">' + p.nameHtml + '</span></button>';
  }).join('') +
    '<button class="din" type="button" data-start><b>Her er det plass til din.</b><span>Den blir ikke helt lik noen av disse.</span></button>';

  $('pick').innerHTML = cfg.products.map(function (p) {
    return '<button class="pick-card" type="button" aria-pressed="false" data-pick="' + p.id + '" style="--bred:' + (p.bred || .8) + '">' +
      lappFigur(p) +
      '<span class="pick-name">' + p.nameHtml + '</span>' +
      '<span class="pick-line">' + esc(p.line) + '</span>' +
    '</button>';
  }).join('') + '<p class="din din-fast"><b>Din hekles for seg.</b><span>Den blir litt annerledes enn på bildet.</span></p>';
  document.querySelectorAll('#pick .hamster').forEach(function (el) { utsnitt(el, null); });

  // «Se nærmere»: hele teppet går inn på det samme stedet samtidig, så forskjellene blir synlige.
  var naerTekst = {
    hel: 'Trykk på den du liker best.',
    oyne: 'Noen ser stort på det. Én hviler.',
    nese: 'Alle har nese. Der stopper likheten.',
    fot: 'De står støtt, på hver sin måte.'
  };
  function setNaer(del) {
    document.querySelectorAll('#products .product').forEach(function (el) {
      var p = HH.product(el.dataset.pick);
      utsnitt(el.querySelector('.hamster'), p.look && p.look[del]);
    });
    document.querySelectorAll('[data-naer]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.naer === del)); });
    $('naerTekst').textContent = naerTekst[del];
  }
  setNaer('hel');
  $('naer').addEventListener('click', function (e) { var b = e.target.closest('[data-naer]'); if (b) setNaer(b.dataset.naer); });

  $('embChips').innerHTML = cfg.embroiderySuggestions.map(function (s) {
    return '<button type="button" class="chip" data-chip="' + esc(s) + '" data-sting>' + esc(s) + '</button>';
  }).join('');

  $('ordChips').innerHTML = cfg.embroiderySuggestions.map(function (s) {
    return '<button type="button" class="chip" data-ord="' + esc(s) + '" data-sting>' + esc(s) + '</button>';
  }).join('');

  document.addEventListener('click', function (e) {
    var pick = e.target.closest('[data-pick]');
    if (pick) { choose(pick.dataset.pick, pick.querySelector('.hamster')); return; }
    var ord = e.target.closest('[data-ord]');
    if (ord) { state.embroidery = ord.dataset.ord; save(); renderHero(); openFlow(1); return; }
    if (e.target.closest('[data-start]')) { if (state.product) fortsett(); else openFlow(1); }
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
      target = $('preview').querySelector('.hamster');
      if (target) target.style.viewTransitionName = 'hamster';
    });
    var done = function () { if (target) target.style.viewTransitionName = ''; };
    vt.finished.then(done, done);
  }

  // ---------- Toppen: skriv rett på hamsteren ----------
  // Teksten er den samme som broderingen i steg 2.
  var heroId = state.product || 'stripe', heroIdle = 0, heroTimer = null;
  // Noen få å prøve ordene på. Alle ligger i teppet like under, og et trykk på bildet blar gjennom dem.
  $('heroThumbs').innerHTML = ['stripe', 'skjev', 'bust', 'polse', 'trott'].map(HH.product).filter(Boolean).map(function (p) {
    return '<button type="button" data-hero="' + p.id + '" aria-label="' + esc(p.name) + '" class="utsnitt"><img src="' + cfg.img(p.id) + '" alt="" width="800" height="1000"></button>';
  }).join('');
  // Velgeren viser bare øynene.
  document.querySelectorAll('[data-hero]').forEach(function (b) { var l = HH.product(b.dataset.hero).look; utsnitt(b, l && l.oyne); });
  $('heroFine').textContent = cfg.priceNok + ' kr, pluss ' + cfg.embroideryPriceNok + ' kr for ordene og ' + cfg.shippingNok + ' kr i frakt.';
  function renderHero() {
    var p = HH.product(heroId), text = state.embroidery.trim() ? state.embroidery : cfg.embroiderySuggestions[heroIdle % cfg.embroiderySuggestions.length];
    $('heroCut').innerHTML = HH.hamsterFigure(p, text);
    $('heroNavn').innerHTML = '<b>' + esc(p.name) + '</b><span>. ' + esc(p.line) + '</span>';
    $('slikLapp').textContent = text;
    HH.broder($('heroCut')); HH.broder($('slikLapp'));
    if (document.activeElement !== $('heroText')) $('heroText').value = state.embroidery;
    $('heroCount').textContent = tegnBrukt() + '/' + cfg.embroideryMax;
    document.querySelectorAll('[data-hero]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.hero === heroId)); });
  }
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
    if (state.embroidery.trim() || flowOpen || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    heroIdle++; renderHero();
  }, 5000);

  // ---------- «Fortsett bestillingen» ----------
  function updateResume() {
    var p = HH.product(state.product);
    var btn = $('resume');
    btn.hidden = !p || flowOpen;
    if (p) btn.textContent = 'Fortsett med ' + p.name + ' →';
  }
  $('resume').addEventListener('click', fortsett);
  function fortsett() {
    var s = Math.min(state.step, 3);
    // Lyd og video hentes fra nettleserens lager. Er de ikke klare ennå, begynner vi i steg 2.
    openFlow(s === 3 && (!gyldig2() || !mediaKlar && state.greetType !== 'tekst') ? 2 : s);
  }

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
  function closeFlow() {
    flowOpen = false;
    spol(0); spor = [0];
    $('flow').hidden = true;
    $('site').removeAttribute('inert');
    document.documentElement.classList.remove('locked');
    if (state.product) heroId = state.product;
    renderHero(); updateResume();
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  $('flowClose').addEventListener('click', function () {
    if (state.step === 4) resetAfterOrder();
    closeFlow();
  });

  function go(step, opts) {
    opts = opts || {};
    if (step > 1 && !state.product) step = 1;
    if (step === 4 && !lastOrder) step = 3;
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

    if (opts.push) {
      spor = spor.slice(0, her + 1); spor.push(step); her = spor.length - 1;
      try { history.pushState({ hhStep: step, hhNr: her }, ''); } catch (e) { /* sandkasse */ }
    }
  }

  /* Nettleserens tilbakeknapp skal gå ett steg om gangen, uten døde trykk. «spor» er stegene vi har lagt i
     historikken siden bestillingen ble åpnet (0 er forsiden), og «her» er hvor vi står. */
  var spor = [0], her = 0, egnePop = 0;
  function spol(til) {   // flytter historikken uten at popstate skal gjøre noe
    if (til === her) return;
    egnePop++; var n = til - her; her = til;
    try { history.go(n); } catch (e) { egnePop--; }
  }
  function merkSteg(step) { spor[her] = step; try { history.replaceState({ hhStep: step, hhNr: her }, ''); } catch (e) { /* sandkasse */ } }
  function tilbakeTil(step) {
    var i = spor.slice(0, her).lastIndexOf(step);
    if (step === state.step) return;
    go(step, step > state.step ? { push: true } : {});
    if (step < 1 || her === spor.length - 1 && spor[her] === step) return;
    if (i > 0) spol(i); else merkSteg(step);
  }

  window.addEventListener('popstate', function (e) {
    if (egnePop) { egnePop--; return; }
    if (!flowOpen) return;
    her = (e.state && e.state.hhNr) || 0;
    if ($('grView').hidden === false) { closeGreetingView(); return; }
    var s = e.state && e.state.hhStep;
    if (s === 3 && state.step < 3) { if (!tilSteg3({})) merkSteg(2); }
    else if (s && state.step !== 4) go(Math.min(s, state.reached)); else { if (state.step === 4) resetAfterOrder(); closeFlow(); }
  });

  $('flowSteps').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-goto]');
    if (!b || b.disabled) return;
    var til = Number(b.dataset.goto);
    if (til === 3 && state.step < 3) tilSteg3({ push: true }); else tilbakeTil(til);
  });

  $('flowBack').addEventListener('click', function () { tilbakeTil(state.step - 1); });
  $('flowNext').addEventListener('click', next);

  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !flowOpen) return;
    if (!$('grView').hidden) closeGreetingView(); else { if (state.step === 4) resetAfterOrder(); closeFlow(); }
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

  /* Eneste vei inn i steg 3. Mangler noe i steg 2, havner kunden der med feilmeldingen.
     opts = null sjekker bare, uten å bytte steg når alt er i orden. */
  function tilSteg3(opts) {
    if (validate2()) { if (opts) go(3, opts); return true; }
    if (state.step !== 2) { go(2, opts || {}); if (!opts) merkSteg(2); validate2(); }
    return false;
  }

  function next() {
    if (state.step === 1) return go(2, { push: true });
    if (state.step === 2) return tilSteg3({ push: true });
    if (state.step === 3 && tilSteg3(null) && validate3()) pay();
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
      '<div class="pv-ramme" style="--mid:' + (((p.look ? p.look.oyne[1] : 32) + p.belly.y) / 200).toFixed(3) + '">' + HH.hamsterFigure(p, state.embroidery) + '</div>' +
      '<p class="preview-cap"><b>' + p.nameHtml + '</b><button type="button" class="link" data-goto-pick>Bytt<span class="bytt-hva"> hamster</span></button></p>' +
      '<p class="preview-line">' + esc(p.line) + '</p>';
    HH.broder($('preview'));
    if (HH.view3d) HH.view3d.mount($('preview'), p, state.embroidery);
  }
  // 3D-visningen setter inn ren tekst. Her sys den på samme måte som på bildet.
  new MutationObserver(function () {
    var el = $('preview').querySelector('.stitch3d');
    if (el && el.textContent && !el.querySelector('svg')) HH.broder(el.parentNode, HH.product(state.product));
  }).observe($('preview'), { childList: true, subtree: true });
  $('preview').addEventListener('click', function (e) {
    if (e.target.closest('[data-goto-pick]')) tilbakeTil(1);
  });

  function renderStep2() {
    $('preview').parentNode.classList.remove('er-ord');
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
    var n = tegnBrukt();
    $('embCount').textContent = n + '/' + cfg.embroideryMax;
    $('embCount').classList.toggle('is-full', n >= cfg.embroideryMax);
    $('embPrice').textContent = '+ ' + cfg.embroideryPriceNok + ' kr';
    $('embPrice').classList.toggle('is-on', n > 0);
    var langt = state.embroidery.split(/\s+/).some(function (o) { return HH.chars(o).length > 12; });
    var hint = langt ? 'Lange ord blir små på magen. Del det gjerne i to.' : '';
    if ($('embLang').textContent !== hint) $('embLang').textContent = hint;
    $('greetCount').textContent = HH.chars(state.greetText).length + '/' + cfg.greetingTextMax;
    $('panelTekst').hidden = state.greetType !== 'tekst';
    $('panelLyd').hidden = state.greetType !== 'lyd';
    $('panelVideo').hidden = state.greetType !== 'video';
    $('panelSender').hidden = !state.reveal;
    $('revealHelp').firstElementChild.textContent = state.reveal
      ? 'Navnet vises først når mottakeren trykker «Hvem er den fra?».'
      : 'Mottakeren får vite at noen tenker på dem, men ikke hvem. Vi lagrer ikke navnet ditt på hilsenen.';
    document.querySelectorAll('#embChips .chip').forEach(function (c) {
      c.classList.toggle('is-on', c.dataset.chip === state.embroidery);
    });
  }

  function setEmbroidery(value, fromInput) {
    var clamped = HH.clampChars(value, cfg.embroideryMax);
    state.embroidery = clamped;
    if (!fromInput || clamped !== value) $('emb').value = clamped;
    var stitch = $('preview').querySelector('[data-stitch]');
    if (stitch) {
      stitch.textContent = clamped;
      HH.broder(stitch);
    }
    if (HH.view3d) HH.view3d.setText(clamped);
    clearErr('emb');
    syncStep2(); save();
  }
  // På mobil står bildet fast øverst mens ordene skrives. Da må feltet ligge under det, ikke bak.
  $('emb').addEventListener('focus', function () { $('preview').parentNode.classList.add('er-ord'); requestAnimationFrame(function () { $('emb').scrollIntoView({ block: 'nearest', behavior: 'instant' }); }); });
  // Bildet slipper først når kunden går til et annet felt, så knappene under det ikke flytter seg midt i et trykk.
  $('flowBody').addEventListener('scroll', function () {   // … eller ruller forbi ordene
    var v = $('preview');
    if (v.parentNode.classList.contains('er-ord') && document.querySelector('.field-ord').getBoundingClientRect().bottom < v.getBoundingClientRect().bottom) v.parentNode.classList.remove('er-ord');
  }, { passive: true });
  $('form2').addEventListener('focusin', function (e) { if (!e.target.closest('.field-ord')) $('preview').parentNode.classList.remove('er-ord'); });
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
    if (!okType) return showErr(null, 'mediaErr', kind === 'lyd' ? 'Dette er ikke en lydfil. Prøv en annen.' : 'Dette er ikke en video. Prøv en annen.');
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
  // Enter går til neste felt. I siste felt går den til knappen, så ingen betaler ved et uhell.
  ['form2', 'form3'].forEach(function (id) {
    $(id).addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.defaultPrevented || !e.target.matches('input:not([type="radio"]):not([type="file"])')) return;
      e.preventDefault();
      var felt = [].filter.call($(id).querySelectorAll('input:not([type="file"]), textarea'), function (f) { return f.offsetParent && (f.type !== 'radio' || f.checked); });
      (felt[felt.indexOf(e.target) + 1] || $('flowNext')).focus();
    });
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
    if (el) { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (el.focus) el.focus({ preventScroll: true }); }
  }

  function gyldig2() { return (state.greetType === 'tekst' || !!media[state.greetType]) && (!state.reveal || !!state.senderName.trim()); }
  function validate2() {
    var ok = true;
    state.embroidery = state.embroidery.trim();
    state.senderName = state.senderName.trim();
    if (state.greetType !== 'tekst' && !media[state.greetType]) {
      ok = showErr(null, 'mediaErr', state.greetType === 'lyd'
        ? 'Vi mangler lyden. Ta opp noe, eller bytt til tekst.'
        : 'Vi mangler videoen. Legg ved en, eller bytt til tekst.');
    }
    if (state.reveal && !state.senderName) ok = showErr('senderName', 'senderErr', 'Skriv navnet mottakeren skal få se, eller velg å holde det hemmelig.');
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
    return state.greetText.trim() ? 'Teksthilsen' : '«Noen tenker på deg.»';
  }
  function renderStep3() {
    var p = HH.product(state.product);
    fields3.forEach(function (f) { $(f[0]).value = state[f[0]]; });
    $('toPhone').value = state.toPhone;
    syncAddrMode();
    var pr = HH.priceOf(state);
    $('summary').innerHTML =
      '<h3 class="summary-title">Bestillingen din</h3>' +
      '<div class="summary-top">' + HH.hamsterFigure(p, state.embroidery, { cls: 'summary-fig' }) +
        '<div><p class="summary-name">' + p.nameHtml + '</p><p class="summary-line">' + esc(p.line) + '</p></div></div>' +
      '<dl class="summary-list">' +
        row('Brodering', state.embroidery ? '«' + esc(state.embroidery) + '»' : 'Ingen', 2) +
        row('QR-hilsen', esc(greetLabel()), 2) +
        row('Avsender', state.reveal ? 'Fra ' + esc(state.senderName) : 'Hemmelig', 2) +
      '</dl>' +
      '<dl class="summary-list summary-sum">' +
        '<div><dt>Hamster med QR-hilsen</dt><dd>' + pr.base + ' kr</dd></div>' +
        (pr.embroidery ? '<div><dt>Brodering</dt><dd>' + pr.embroidery + ' kr</dd></div>' : '') +
        '<div><dt>Frakt i Norge</dt><dd>' + pr.shipping + ' kr</dd></div>' +
        '<div class="summary-total"><dt>Å betale</dt><dd>' + pr.total + ' kr</dd></div>' +
      '</dl>' +
      '<p class="fineprint">Sendes innen ' + cfg.shipWithinDays + ' virkedager. ' + (pr.embroidery ? 'Brodert vare har ikke angrerett, siden den er laget for én person.' : 'Du har 14 dagers angrerett.') + ' Pynt for voksne, ikke en leke.</p>' +
      (cfg.priceIsPlaceholder ? '<p class="fineprint">Konseptpris. Endelig pris settes før butikken åpner.</p>' : '');
    HH.broder($('summary'));
    $('payNote').textContent = cfg.paymentEnabled ? '' :
      'Demo: Knappen trekker ingen penger og sender ingen hamster. Du får se bekreftelsen og hilsenen.';
    $('payNote').hidden = cfg.paymentEnabled;
  }
  function row(label, value, goto) {
    return '<div><dt>' + label + '</dt><dd>' + value + ' <button type="button" class="link" data-edit="' + goto + '">Endre</button></dd></div>';
  }
  $('summary').addEventListener('click', function (e) {
    var b = e.target.closest('[data-edit]');
    if (b) tilbakeTil(Number(b.dataset.edit));
  });

  // ---------- Betaling (demo) ----------
  var betaler = false;   // to raske trykk skal aldri gi to ordrer
  function pay() {
    var btn = $('flowNext');
    if (betaler) return;
    btn.disabled = true;
    if (cfg.paymentEnabled) {
      // Her kobles Vipps/Stripe på: opprett ordrekladd på server, send kunden til betaling,
      // og vis bekreftelsen først når betalingen er bekreftet av betalingsleverandøren.
      btn.disabled = false;
      $('payNote').hidden = false;
      $('payNote').textContent = 'Betalingsløsningen er ikke konfigurert.';
      return;
    }
    betaler = true;
    btn.textContent = 'Lager bestillingen …';
    HH.store.createOrder(state, media[state.greetType] || null).then(function (res) {
      betaler = false;
      lastOrder = res;
      renderDone();
      go(4, { keepFocus: true });
      HH.store.clearDraft();
      var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
    }).catch(function () {
      betaler = false; btn.disabled = false; renderBar();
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

  // Snora går rundt halsen, midt mellom nesen og magen, og ned til hullet i lappen.
  function tegnSnor(p) {
    var nese = p.look ? p.look.nese : [50, 36], b = 62, h = b * 1.25;   // bildet er 62 % av bredden, og svg-en er kvadratisk
    var hy = (nese[1] * .62 + p.belly.y * .38) / 100 * h, hx = (nese[0] + p.belly.x) / 200 * b, halv = p.bred * b * (p.id === 'feit' ? .26 : .3);
    var hals = 'M' + (hx - halv) + ' ' + (hy - 2) + 'C' + (hx - halv * .5) + ' ' + (hy + 2.6) + ' ' + (hx + halv * .5) + ' ' + (hy + 2.6) + ' ' + (hx + halv) + ' ' + (hy - 2);
    var kx = hx + halv * .45, ky = hy + 1;
    var ned = 'M' + kx + ' ' + ky + 'C' + (kx + 8) + ' ' + (ky + 9) + ' ' + 66 + ' ' + (ky - 4) + ' 76 47.5';
    var sloyfe = 'M' + kx + ' ' + ky + 'c-5 -4 -6 1 0 0c5 -5 7 0 0 0c-.4 1.6 -1.4 2.4 -2 3.6';
    document.querySelectorAll('.snor path').forEach(function (el) { el.setAttribute('d', hals + ned + sloyfe); });
  }

  function renderDone() {
    var o = lastOrder.order, g = lastOrder.greeting, p = HH.product(o.productId);
    var url = HH.store.greetingUrl(g.token);
    $('done').innerHTML =
      '<h2 class="done-title" tabindex="-1">' + (cfg.demo ? 'Slik blir det' : 'Den er snart på vei') + '</h2>' +
      '<p class="done-lead">' + (cfg.demo
        ? 'Dette er en demo. Ingen penger er trukket, og ingen hamster er sendt. Når butikken åpner, går ' + esc(p.name) + ' til ' + esc(o.recipient.name) + ' med denne QR-koden rundt halsen.'
        : esc(p.name) + ' sendes til ' + esc(o.recipient.name) + '. Kvittering kommer på e-post.') + '</p>' +
      (o.addressToken
        ? '<div class="note ask-note"><p><b>Vi mangler adressen.</b> Når butikken er åpen, får ' + esc(o.recipient.name) + ' denne SMS-en på ' + esc(o.recipient.phone) + ':</p>' +
          '<p class="sms">Hei! Noen tenker på deg og vil sende en liten pakke fra Heklahamster.no. Hvor skal den? ' +
          '<a href="' + esc(HH.store.addressUrl(o.addressToken)) + '" target="_blank" rel="noopener" id="addrLink">Skriv adressen din</a></p>' +
          (cfg.demo ? '<p class="fineprint">Demo: ingen SMS er sendt. Lenken virker i denne nettleseren.</p>' : '') + '</div>'
        : '') +
      '<div class="done-grid"><div class="heng">' +
        HH.hamsterFigure(p, o.embroidery, { cls: 'done-fig' }) +
        '<svg class="snor" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>' +
        '<div class="tag">' +
          '<span class="tag-hole" aria-hidden="true"></span>' +
          '<canvas id="qrCanvas" role="img" aria-label="QR-kode til den private hilsenen"></canvas>' +
          '<p class="tag-text">Skann meg, det er<br>en hilsen til deg</p>' +
        '</div></div>' +
        '<div class="done-side">' +
          '<a class="btn btn-blaa btn-big" id="openGreeting" href="' + esc(url) + '" target="_blank" rel="noopener">Se hilsenen som mottakeren</a>' +
          '<button class="link" type="button" id="shareBtn">Fortell andre om hamsterne</button>' +
          '<p class="fineprint" id="shareStatus" role="status" hidden></p>' +
          '<button class="link" type="button" id="oneMore">Send en hamster til</button>' +
          '<p class="fineprint">Lenken er tilfeldig og kan ikke gjettes. Alle som har koden, kan åpne hilsenen, så ikke legg ut bilde av den.' +
          (cfg.demo ? ' I demoen ligger hilsenen bare i denne nettleseren.' : '') + '</p>' +
          '<p class="fineprint">' + (cfg.demo ? 'Demobestilling ' : 'Bestilling ') + esc(o.id) + '</p>' +
        '</div>' +
      '</div>';
    HH.broder($('done'));
    tegnSnor(p);
    drawQr($('qrCanvas'), url);
    $('openGreeting').addEventListener('click', function (e) {
      // Vis i et mobilstort vindu oppå butikken. Den ekte QR-lenken går til hilsen.html.
      e.preventDefault();
      openGreetingView(g.token);
    });
    $('oneMore').addEventListener('click', function () { resetAfterOrder(); go(1); merkSteg(1); });
    $('shareBtn').addEventListener('click', function () {
      // Deler butikken, aldri den private hilsenlenken.
      var shopUrl = cfg.shopUrl, status = $('shareStatus');
      var copied = function () { status.hidden = false; status.textContent = 'Lenken er kopiert: ' + shopUrl; };
      var manual = function () { status.hidden = false; status.textContent = 'Del denne: ' + shopUrl; };
      if (navigator.share) {
        navigator.share({ title: 'Noen fortjener å bli tenkt på', text: 'Jeg har sendt en heklet hamster til en jeg er glad i.', url: shopUrl }).catch(function (err) {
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

  HH.korssting(document);
  HH.broder(document);
  renderHero();
  updateResume();
})();
