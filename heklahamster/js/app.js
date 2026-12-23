/* Heklahamster – forside og bestillingsflyt. */
'use strict';
(function () {
  var cfg = HH.config, esc = HH.esc;
  var $ = function (id) { return document.getElementById(id); };
  var total = function () { return HH.priceOf(state).total + ' kr'; };
  var rolig = function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; };

  // Bilder i den statiske HTML-en
  document.querySelectorAll('img[data-img]').forEach(function (img) { img.src = cfg.img(img.dataset.img); });
  if (!cfg.demo) document.querySelectorAll('[data-demo-note]').forEach(function (el) { el.hidden = true; });
  if (cfg.company && cfg.company.navn && cfg.company.orgnr) $('bunnFirma').hidden = false;

  // Bare mellomrom teller som tomt: ingen lapp og ingen pris.
  function tegnBrukt() { return state.embroidery.trim() ? HH.chars(state.embroidery).length : 0; }

  // ---------- Tilstand ----------
  // utenOrd: kunden har fått vite at magen er tom, og vil ha den slik. reveal: null til kunden selv har valgt.
  var blank = function () {
    return { step: 1, reached: 1, product: null, embroidery: '', utenOrd: false, greetType: 'tekst', greetText: '',
             reveal: null, senderName: '', toName: '', addrMode: 'har', toPhone: '', toAddress: '', toZip: '', toCity: '', buyerName: '', email: '' };
  };
  var saved = HH.store.loadDraft();
  var state = Object.assign(blank(), saved || {});
  if (!HH.product(state.product)) { state.product = null; state.step = 1; state.reached = 1; }
  var media = { lyd: null, video: null };   // valgte filer (i minnet + IndexedDB for aktiv type)
  var mediaUrls = { lyd: '', video: '' };
  var lastOrder = null;
  var flowOpen = false;
  var venter = false;     // vi spør Vipps om betalingen, og siste steg viser det

  function save() { HH.store.saveDraft(state); updateResume(); }

  var mediaKlar = false;
  var mediaLastet = HH.store.loadDraftMedia().catch(function () { return null; }).then(function (file) {
    mediaKlar = true;
    if (file && (state.greetType === 'lyd' || state.greetType === 'video')) {
      media[state.greetType] = file;
      renderMedia(state.greetType);
    }
  });

  // ---------- Prisen ----------
  // Er alt med i prisen, sier vi det. Koster ordene eller frakten noe for seg, står de som egne linjer.
  function dager() { return cfg.shipWithinDays + (cfg.shipWithinDays === 1 ? ' virkedag' : ' virkedager'); }
  function tegnPriser() {
    var alt = cfg.allInclusive, dato = HH.dateText(cfg.shipLatest), tillegg = [[cfg.embroideryPriceNok, 'for ordene'], [cfg.shippingNok, 'i frakt']].filter(function (t) { return t[0]; }).map(function (t) { return t[0] + ' kr ' + t[1]; }).join(' og ');
    $('heroFine').innerHTML = '<b>' + cfg.priceNok + ' kr' + (alt ? '.</b> Alt er med, også frakten.' : '</b>, pluss ' + tillegg + '.');
    var rad = function (r) { return '<div><dt>' + r[0] + '</dt> <dd>' + r[1] + '</dd></div>'; };
    $('facts').innerHTML =
      (alt ? '<p class="vask-pris">' + cfg.priceNok + ' kr</p><p>Alt er med: hamsteren, ordene på magen, hilsenen og frakten.</p>' : '') + '<dl>' +
      (alt ? [] : [['Hamster med hilsen', cfg.priceNok + ' kr'], cfg.embroideryPriceNok && ['Ord på magen', cfg.embroideryPriceNok + ' kr'], ['Frakt i hele Norge', cfg.shippingNok ? cfg.shippingNok + ' kr' : 'er med']]).filter(Boolean)
        .concat([['Høyde', 'ca. ' + cfg.sizeCm + ' cm'], ['Heklet i', 'Norge'], dato ? ['Sendes senest', dato] : ['Sendes innen', dager()]]).map(rad).join('') +
      '</dl><p>Pynt for voksne, ikke en leke.</p>';
    // Til vi har åpnet, blir ingen hamster sendt. Da viser vi hvilken dag det ville blitt, uten å love den.
    $('naarDato').textContent = !dato ? 'Den sendes innen ' + dager() + '.' : (cfg.demo ? 'En ekte bestilling i dag ville blitt sendt senest ' : 'Bestiller du i dag, sendes den senest ') + dato + '.';
  }
  tegnPriser();

  // «Hvem står bak?» får navn, adresse og e-post når de er fylt inn i verkstedet.
  (function () {
    var f = cfg.company || {}, felt = function (n) { return '<span data-firma="' + n + '"></span>'; };
    if (!f.navn) return;
    $('hvemFirma').innerHTML = 'Firmaet heter ' + felt('navn') + (f.orgnr ? ', org.nr. ' + felt('orgnr') : '') + (f.adresse && f.sted ? ', og holder til i ' + felt('adresse') : f.sted ? ', og holder til i ' + esc(f.sted) : '') + '.' +
      (f.epost ? ' Skriv til ' + felt('epost') + '.' : '');
    HH.applyCompany($('hvemFirma'));
  })();

  // ---------- Forside: produktene ----------
  // Lappen klippes etter hamsteren: --bred styrer bredden, og utsnittet settes med utsnitt().
  function lappFigur(p, lazy) { return '<span class="sydd">' + HH.hamsterFigure(p, '', { cls: 'utsnitt', lazy: lazy }) + '</span>'; }
  function utsnitt(el, l) {
    el.style.setProperty('--x', l ? l[0] / 100 : .5);
    el.style.setProperty('--y', l ? l[1] / 100 : .58);
    el.style.setProperty('--z', l ? l[2] : 1);
  }
  // Hamstere som er lagt inn i verkstedet har ikke egne utsnitt. Da regner vi ut fra magen omtrent hvor øyne, nese og føtter er.
  function sted(p, del) {
    if (p.look) return p.look[del];
    var b = p.belly;
    return { oyne: [b.x, Math.max(18, b.y - 36), 2.1], nese: [b.x, Math.max(22, b.y - 30), 3.2], fot: [b.x, Math.min(90, b.y + 20), 1.8] }[del];
  }
  function tegnHamstere() {
    $('products').innerHTML = cfg.products.map(function (p) {
      return '<button class="product" type="button" data-pick="' + p.id + '" style="--bred:' + (p.bred || .8) + '" aria-label="Velg ' + esc(p.name + (p.line ? '. ' + p.line : '')) + '">' +
        lappFigur(p, true) + '<span class="product-name">' + p.nameHtml + '</span></button>';
    }).join('') +
      '<button class="din" type="button" data-start><b>Her er det plass til din.</b><span>Den blir ikke helt lik noen av disse.</span></button>';

    $('pick').innerHTML = cfg.products.map(function (p) {
      return '<button class="pick-card" type="button" aria-pressed="false" data-pick="' + p.id + '" style="--bred:' + (p.bred || .8) + '">' +
        lappFigur(p, true) +
        '<span class="pick-name">' + p.nameHtml + '</span>' +
        '<span class="pick-line">' + esc(p.line) + '</span>' +
      '</button>';
    }).join('') + '<p class="din din-fast"><b>Din hekles for hånd.</b><span>Den blir litt annerledes enn på bildet.</span></p>';
    document.querySelectorAll('#pick .hamster').forEach(function (el) { utsnitt(el, null); });
  }
  tegnHamstere();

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
      utsnitt(el.querySelector('.hamster'), sted(p, del));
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
    if (ord) { state.embroidery = ord.dataset.ord; save(); renderHero(); if (stengt()) tilStengt(); else openFlow(1); return; }
    if (e.target.closest('[data-start]')) { if (state.product) fortsett(); else openFlow(1); }
  });

  /* «from» er bildet kunden trykket på. Der nettleseren støtter View Transitions, flyr det
     samme bildet inn i forhåndsvisningen i steg 2. Ellers byttes det rett over. */
  function choose(id, from) {
    if (stengt()) { heroId = id; renderHero(); tilStengt(); return; }
    state.product = id; clearErr('pick');
    state.reached = Math.max(state.reached, 2);
    var show = function () { openFlow(2); document.dispatchEvent(new CustomEvent('hh:picked')); };
    if (!from || !document.startViewTransition || rolig()) { show(); return; }
    from.style.viewTransitionName = 'hamster';
    var target = null;
    var vt = document.startViewTransition(function () {
      from.style.viewTransitionName = '';
      show();
      target = $('preview').querySelector('.hamster');
      if (target) target.style.viewTransitionName = 'hamster';
    });
    var done = function () { if (target) target.style.viewTransitionName = ''; };
    vt.finished.then(done, done); vt.ready.catch(function () {});   // starter en ny overgang før denne er i gang, hopper nettleseren over den. Det er greit.
  }

  // ---------- Toppen: skriv rett på hamsteren ----------
  // Teksten er den samme som broderingen i steg 2.
  // Noen få å prøve ordene på. Alle ligger i teppet like under, og et trykk på bildet blar gjennom dem.
  var heroValg = ['stripe', 'skjev', 'bust', 'polse', 'trott'].map(HH.product).filter(Boolean);
  cfg.products.forEach(function (p) { if (heroValg.length < 5 && heroValg.indexOf(p) < 0) heroValg.push(p); });
  var heroId = state.product || heroValg[0].id, heroIdle = 0;
  $('heroThumbs').hidden = heroValg.length < 2;
  $('heroThumbs').innerHTML = heroValg.map(function (p) {
    return '<button type="button" data-hero="' + p.id + '" aria-label="' + esc(p.name) + '" class="utsnitt"><img src="' + esc(cfg.img(p.id)) + '" alt="" width="800" height="1000"></button>';
  }).join('');
  document.querySelectorAll('[data-hero]').forEach(function (b) { utsnitt(b, sted(HH.product(b.dataset.hero), 'oyne')); });   // velgeren viser bare øynene
  function renderHero(skrevet) {
    var p = HH.product(heroId) || heroValg[0], text = state.embroidery.trim() ? state.embroidery : cfg.embroiderySuggestions[heroIdle % cfg.embroiderySuggestions.length] || 'Glad i deg';
    $('heroCut').innerHTML = HH.hamsterFigure(p, text);
    $('heroNavn').innerHTML = '<b>' + esc(p.name) + '</b>' + (p.line ? '<span>. ' + esc(p.line) + '</span>' : '');
    $('slikLapp').textContent = text;
    HH.broder($('heroCut')); HH.broder($('slikLapp'));
    if (document.activeElement !== $('heroText')) $('heroText').value = state.embroidery;
    $('heroCount').textContent = tegnBrukt() + '/' + cfg.embroideryMax;
    si('heroHint', ordHint(skrevet));
    document.querySelectorAll('[data-hero]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.hero === heroId)); });
  }
  function setHero(id) {
    heroId = id;
    if (document.startViewTransition && !flowOpen && !rolig()) {
      $('heroCut').style.viewTransitionName = 'hero-hamster';
      var vt = document.startViewTransition(function () { renderHero(); }), off = function () { $('heroCut').style.viewTransitionName = ''; };
      vt.finished.then(off, off); vt.ready.catch(function () {});
    } else renderHero();
  }
  /* Det som er verdt å si om ordene mens de skrives. «skrevet» er det kunden nettopp skrev, før emoji ble tatt bort. */
  function ordHint(skrevet) { return typeof skrevet === 'string' && HH.hasEmoji(skrevet) ? cfg.emojiText : tegnBrukt() >= cfg.embroideryMax ? cfg.fullText : ''; }
  function settOrd(v) { state.embroidery = v; if (v.trim()) state.utenOrd = false; }
  function si(id, tekst) { if ($(id).textContent !== tekst) $(id).textContent = tekst; }   // leses opp bare når den er ny
  $('heroText').addEventListener('input', function (e) {
    var skrevet = e.target.value, v = HH.stitchable(skrevet, cfg.embroideryMax);
    if (v !== skrevet) e.target.value = v;
    settOrd(v); renderHero(skrevet); save();
  });
  $('heroThumbs').addEventListener('click', function (e) { var b = e.target.closest('[data-hero]'); if (b) setHero(b.dataset.hero); });
  $('heroCut').addEventListener('click', function () {
    var i = cfg.products.findIndex(function (p) { return p.id === heroId; });
    setHero(cfg.products[(i + 1) % cfg.products.length].id);
  });
  $('heroForm').addEventListener('submit', function (e) { e.preventDefault(); choose(heroId, null); });
  // Til kunden skriver selv, viser lappen eksempler (aldri lagret som bestilling).
  setInterval(function () {
    if (state.embroidery.trim() || flowOpen || document.hidden || rolig()) return;
    heroIdle++; renderHero();
  }, 5000);

  // ---------- Stengt ----------
  // Når verkstedet tar en pause, sier vi det i toppen. Ordene kan prøves på hamsterne, men ingen kommer inn i en bestilling som ikke går.
  function stengt() { return !!cfg.shop && cfg.shop.apen === false; }
  function visStengt() {
    var pause = stengt();
    $('site').classList.toggle('er-stengt', pause);
    $('stengt').hidden = !pause;
    if (pause) $('stengt').textContent = cfg.shop.melding || 'Vi tar en liten pause. Kom gjerne tilbake om noen dager.';
    updateResume();
  }
  function tilStengt() {
    $('stengt').scrollIntoView({ block: 'center', behavior: rolig() ? 'instant' : 'smooth' });
    $('stengt').focus({ preventScroll: true });
  }

  // ---------- «Fortsett bestillingen», eller veien tilbake til den som er sendt ----------
  function updateResume() {
    var p = !stengt() && HH.product(state.product), sist = !p && hentSist(), btn = $('resume');
    btn.hidden = !(p || sist) || flowOpen;
    btn.textContent = p ? 'Fortsett med ' + p.name + ' →' : sist ? 'Se bestillingen til ' + sist.navn + ' →' : '';
  }
  $('resume').addEventListener('click', function () {
    if (!stengt() && HH.product(state.product)) fortsett(); else if (hentSist()) location.href = hentSist().lenke;
  });
  function fortsett() {
    var s = Math.min(state.step, 3);
    // Lyd og video hentes fra nettleserens lager. Er de ikke klare ennå, begynner vi i steg 2.
    openFlow(s === 3 && (!gyldig2() || !mediaKlar && state.greetType !== 'tekst') ? 2 : s);
  }

  // ---------- Åpne / lukke / navigere ----------
  var lastFocus = null;
  function openFlow(step) {
    if (stengt() && step < 4) { tilStengt(); return; }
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
  function lukk() {
    if (sender) return;                     // bestillingen er på vei. Kvitteringen kommer straks.
    glemSiste();
    closeFlow();
  }
  $('flowClose').addEventListener('click', lukk);

  function go(step, opts) {
    opts = opts || {};
    if (step === 4 && !lastOrder && !venter) step = 3;
    if (step > 1 && step < 4 && !state.product) step = 1;   // kvitteringen står seg selv om kladden er tømt
    state.step = step;
    if (step < 4) state.reached = Math.max(state.reached, step);
    if (step < 4) save();

    document.querySelectorAll('.fstep').forEach(function (s) { s.hidden = Number(s.dataset.step) !== step; });
    $('flowSteps').classList.toggle('is-finished', step === 4);
    if (step !== 2) stopRec();
    clearErr('bar');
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
    if (visApen) { visApen = false; closeGreetingView(); return; }   // hilsenen fra forsiden: tilbake lukker bare den
    if (!flowOpen) return;
    if (sender) { egnePop++; try { history.forward(); } catch (err) { egnePop--; } return; }
    her = (e.state && e.state.hhNr) || 0;
    if ($('grView').hidden === false) { closeGreetingView(); return; }
    var s = e.state && e.state.hhStep;
    if (s === 3 && state.step < 3) { if (!tilSteg3({})) merkSteg(2); }
    else if (s && state.step !== 4) go(Math.min(s, state.reached)); else { glemSiste(); closeFlow(); }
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
    if (e.key !== 'Escape') return;
    if (!$('grView').hidden) closeGreetingView(); else if (flowOpen) lukk();
  });

  function renderBar() {
    var bar = $('flowBar'), nextBtn = $('flowNext'), back = $('flowBack');
    var p = HH.product(state.product);
    bar.hidden = state.step === 4 || (state.step === 1 && !p);
    back.hidden = state.step === 1;
    nextBtn.disabled = false;
    if (state.step === 1 && p) nextBtn.textContent = 'Videre med ' + p.name + ' →';
    if (state.step === 2) nextBtn.textContent = 'Videre →';
    if (state.step === 3) nextBtn.textContent = cfg.paymentEnabled ? 'Betal ' + total() : 'Send prøvebestillingen';
    // På mobil ligger oppsummeringen langt under feltene. Ordene, avsenderen og prisen står derfor her også, der kunden trykker.
    $('barSum').hidden = state.step !== 3;
    $('barSum').innerHTML = state.step !== 3 ? '' : '<span>' + (state.embroidery ? '«' + esc(state.embroidery) + '» på magen' : 'Ingen ord på magen') + ', fra ' + (state.reveal ? esc(state.senderName) : 'en hemmelig avsender') + '.</span> <b>' + total() + (cfg.allInclusive ? ', alt er med.' : '.') + '</b>';
  }

  /* Eneste vei inn i steg 3. Mangler noe i steg 2, havner kunden der med feilmeldingen.
     opts = null sjekker bare, uten å bytte steg når alt er i orden. */
  function tilSteg3(opts) {
    if (opts && opts.push && etterOpptak(function () { tilSteg3(opts); })) return true;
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
      (p.line ? '<p class="preview-line">' + esc(p.line) + '</p>' : '');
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
    $('revealYes').checked = state.reveal === true;
    $('revealNo').checked = state.reveal === false;
    syncStep2();
    renderMedia('lyd'); renderMedia('video');
  }

  function syncStep2(skrevet) {
    var n = tegnBrukt();
    $('embCount').textContent = n + '/' + cfg.embroideryMax;
    $('embCount').classList.toggle('is-full', n >= cfg.embroideryMax);
    $('embPrice').textContent = cfg.embroideryPriceNok ? '+ ' + cfg.embroideryPriceNok + ' kr' : 'er med i prisen';
    $('embHelp').textContent = 'Maks ' + cfg.embroideryMax + ' tegn.' + (cfg.embroideryPriceNok ? ' Magen kan også være tom, uten tillegg.' : '');
    var langt = state.embroidery.split(/\s+/).some(function (o) { return HH.chars(o).length > 12; });
    si('embLang', ordHint(skrevet) || (langt ? 'Lange ord blir små på magen. Del det gjerne i to.' : ''));
    $('greetCount').textContent = HH.chars(state.greetText).length + '/' + cfg.greetingTextMax;
    $('panelTekst').hidden = state.greetType !== 'tekst';
    $('panelLyd').hidden = state.greetType !== 'lyd';
    $('panelVideo').hidden = state.greetType !== 'video';
    $('panelSender').hidden = !state.reveal;
    $('revealHelp').hidden = state.reveal === null;
    $('revealHelp').textContent = state.reveal
      ? 'Navnet vises først når mottakeren trykker «Hvem er den fra?».'
      : 'Mottakeren får vite at noen tenker på dem, men ikke hvem. Skriv da ikke navnet ditt i hilsenen heller.';
    document.querySelectorAll('#embChips .chip').forEach(function (c) {
      c.classList.toggle('is-on', c.dataset.chip === state.embroidery);
    });
  }

  function setEmbroidery(value, fromInput) {
    var clamped = HH.stitchable(value, cfg.embroideryMax);
    settOrd(clamped);
    if (!fromInput || clamped !== value) $('emb').value = clamped;
    var stitch = $('preview').querySelector('[data-stitch]');
    if (stitch) {
      stitch.textContent = clamped;
      HH.broder(stitch);
    }
    if (HH.view3d) HH.view3d.setText(clamped);
    clearErr('emb');
    syncStep2(value); save();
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
  // Med tastatur skal forslaget man står på, ligge under det faste bildet og ikke bak det.
  $('embChips').addEventListener('focusin', function (e) { if (e.target.matches(':focus-visible')) e.target.scrollIntoView({ block: 'end', behavior: 'instant' }); });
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
    stopRec();
    state.greetType = e.target.value;
    clearErr('media', 'mediaErr');
    HH.store.saveDraftMedia(media[state.greetType] || null);
    syncStep2(); save();
  });
  $('revealYes').addEventListener('change', function () { state.reveal = true; clearErr(null, 'revealErr'); syncStep2(); save(); $('senderName').focus(); });
  $('revealNo').addEventListener('change', function () { state.reveal = false; clearErr(null, 'revealErr'); clearErr('senderName', 'senderErr'); syncStep2(); save(); });
  $('senderName').addEventListener('input', function (e) { state.senderName = e.target.value; clearErr('senderName', 'senderErr'); save(); });

  // Lyd / video
  function onFile(kind, input) {
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    var max = kind === 'lyd' ? cfg.audioMaxBytes : cfg.videoMaxBytes;
    var okType = HH.mimeOf(file).indexOf(kind === 'lyd' ? 'audio/' : 'video/') === 0;
    if (!okType) return showErr(null, 'mediaErr', kind === 'lyd' ? 'Dette er ikke en lydfil. Prøv en annen.' : 'Dette er ikke en video. Prøv en annen.');
    if (!file.size) return showErr(null, 'mediaErr', 'Filen er tom. Velg en annen.');
    if (file.size > max) return showErr(null, 'mediaErr', 'Filen er for stor (' + mb(file.size) + '). Maks er ' + mb(max) + '.');
    clearErr(null, 'mediaErr');
    media[kind] = file;
    HH.store.saveDraftMedia(file);
    renderMedia(kind);
  }
  function mb(bytes) {
    if (bytes < 104858) return Math.max(1, Math.round(bytes / 1024)) + ' kB';
    return String(Math.ceil(bytes / 104857.6) / 10).replace('.', ',') + ' MB';      // rundes opp, så en fil som er litt for stor, aldri ser ut som den får plass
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
  /* Går kunden videre midt i et opptak, stopper vi det og tar det med. */
  function etterOpptak(gjor) {
    if (!rec || rec.state !== 'recording') return false;
    rec.addEventListener('stop', gjor, { once: true }); stopRec();
    return true;
  }
  $('recBtn').addEventListener('click', function () {
    if (rec && rec.state === 'recording') { stopRec(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      return showErr(null, 'mediaErr', 'Opptak støttes ikke her. Velg en lydfil i stedet.');
    }
    clearErr(null, 'mediaErr');
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var chunks = [];
      // iPhone spiller ikke alltid av det Chrome tar opp til vanlig. Vi velger formatet flest telefoner kan spille.
      var format = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'].filter(function (f) { return MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(f); })[0];
      rec = format ? new MediaRecorder(stream, { mimeType: format }) : new MediaRecorder(stream);
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        $('recBtn').textContent = 'Ta opp på nytt';
        $('recBtn').classList.remove('is-rec');
        if (!chunks.length) return;
        var type = rec.mimeType || 'audio/webm';
        var file = new File(chunks, 'opptak.' + (type.indexOf('mp4') > -1 ? 'm4a' : 'webm'), { type: type });
        media.lyd = file; renderMedia('lyd');
        if (state.greetType !== 'lyd') return;      // byttet til tekst eller video midt i opptaket
        HH.store.saveDraftMedia(file); clearErr(null, 'mediaErr');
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

  function gyldig2() { return (!!state.embroidery.trim() || state.utenOrd) && state.reveal !== null && (state.greetType === 'tekst' || !!media[state.greetType]) && (!state.reveal || !!state.senderName.trim()); }
  /* Ordene er det kunden betaler for. Er magen tom, sier vi fra én gang. Trykker kunden videre etter det, skal den være tom.
     tomOk: kunden vil bare se hilsenen, og da gjør det ikke noe. */
  function validate2(tomOk) {
    var ok = true;
    state.embroidery = HH.stitchable(state.embroidery, cfg.embroideryMax).trim();
    state.senderName = state.senderName.trim();
    if (state.embroidery) state.utenOrd = false;
    else if (!state.utenOrd && !tomOk) {
      state.utenOrd = state.step === 2;      // kommer kunden fra et annet steg, sjekkes det en gang til når steg 2 vises
      ok = showErr('emb', 'embErr', 'Det står ingenting på magen ennå. Skriv noen ord, eller trykk «Videre» en gang til hvis den skal være tom.');
    } else clearErr('emb');
    if (state.greetType !== 'tekst' && !media[state.greetType]) {
      ok = showErr(null, 'mediaErr', state.greetType === 'lyd'
        ? 'Vi mangler lyden. Ta opp noe, eller bytt til tekst.'
        : 'Vi mangler videoen. Legg ved en, eller bytt til tekst.');
    }
    if (state.reveal === null) ok = showErr(null, 'revealErr', 'Velg om mottakeren skal få vite hvem du er.');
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
    ['buyerName', function (v) { return !v ? 'Skriv navnet ditt. Bare vi får se det.' : /\s/.test(v) ? '' : 'Skriv både fornavn og etternavn.'; }],
    ['email', function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? '' : v ? 'Det mangler noe i e-postadressen. Den skal se ut som navn@eksempel.no.' : 'Skriv e-postadressen din, så du får kvittering.'; }]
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
  $('addrAsk').addEventListener('change', function () { state.addrMode = 'spor'; syncAddrMode(); save(); tegnOppsummering(); $('toPhone').focus(); });
  $('addrHave').addEventListener('change', function () { state.addrMode = 'har'; syncAddrMode(); save(); tegnOppsummering(); });
  $('toPhone').addEventListener('input', function (e) { state.toPhone = e.target.value; clearErr('toPhone'); save(); });

  // Adresseforslag mens kunden skriver, og poststed fra postnummer.
  HH.addressLookup($('toAddress'), function (a) {
    state.toAddress = a.address; state.toZip = a.zip; state.toCity = a.city;
    $('toAddress').value = a.address; $('toZip').value = a.zip; $('toCity').value = a.city;
    ['toAddress', 'toZip', 'toCity'].forEach(function (id) { clearErr(id); });
    save(); $('buyerName').focus();
  });
  $('toZip').addEventListener('input', function (e) {
    var zip = e.target.value;
    if (!/^\d{4}$/.test(zip)) return;
    HH.postalLookup(zip).then(function (city) {
      if ($('toZip').value !== zip) return;
      // Kan være en postboks, så dette stopper ingen. Kom det ikke noe svar (null), sier vi ingenting.
      if (city === '') { $('toZipErr').textContent = 'Vi finner ikke ' + zip + '. Stemmer det?'; $('toZipErr').hidden = false; }
      if (!city) return;
      state.toCity = city; $('toCity').value = city; clearErr('toCity'); save();
    });
  });

  function validate3() {
    var ok = true;
    var ask = state.addrMode === 'spor';
    if (ask) {
      var phone = HH.cleanPhone(state.toPhone);
      if (!phone) ok = showErr('toPhone', 'toPhoneErr', state.toPhone.trim() ? 'Dette er ikke et mobilnummer. Det har åtte sifre og begynner på 4 eller 9.' : 'Skriv et norsk mobilnummer med åtte sifre.');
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
    if (state.greetType === 'lyd') return 'Lyd';
    if (state.greetType === 'video') return 'Video';
    return state.greetText.trim() ? 'Tekst' : '«Noen tenker på deg.»';
  }
  function renderStep3() {
    fields3.forEach(function (f) { $(f[0]).value = state[f[0]]; });
    $('toPhone').value = state.toPhone;
    $('buyerNameHelp').firstElementChild.textContent = 'Fornavn og etternavn. Bare vi får se det.' + (state.reveal ? ' Mottakeren får se «' + state.senderName + '».' : '');
    syncAddrMode();
    tegnOppsummering();
  }
  function tegnOppsummering() {
    var p = HH.product(state.product), pr = HH.priceOf(state);
    $('summary').innerHTML =
      '<h3 class="summary-title">Bestillingen din</h3>' +
      '<div class="summary-top">' + HH.hamsterFigure(p, state.embroidery, { cls: 'summary-fig' }) +
        '<div><p class="summary-name">' + p.nameHtml + '</p>' + (p.line ? '<p class="summary-line">' + esc(p.line) + '</p>' : '') + '</div></div>' +
      '<dl class="summary-list">' +
        row('Ord på magen', state.embroidery ? '«' + esc(state.embroidery) + '»' : 'Ingen', 2) +
        row('Hilsen', esc(greetLabel()), 2) +
        row('Avsender', state.reveal ? esc(state.senderName) : 'Hemmelig', 2) +
      '</dl>' +
      '<dl class="summary-list summary-sum">' +
        (cfg.allInclusive ? '' : '<div><dt>Hamster med hilsen</dt><dd>' + pr.base + ' kr</dd></div>' +
          (pr.embroidery ? '<div><dt>Ord på magen</dt><dd>' + pr.embroidery + ' kr</dd></div>' : '') +
          '<div><dt>Frakt i Norge</dt><dd>' + (pr.shipping ? pr.shipping + ' kr' : 'er med') + '</dd></div>') +
        '<div class="summary-total"><dt>Å betale</dt><dd>' + pr.total + ' kr</dd></div>' +
      '</dl>' +
      (cfg.allInclusive ? '<p class="summary-alt">Alt er med: hamsteren, ordene, hilsenen og frakten.</p>' : '') +
      '<p class="fineprint">' + (cfg.demo ? 'En ekte bestilling ville blitt sendt ' : 'Sendes ') +
        (state.addrMode === 'spor' ? 'innen ' + dager() + ' etter at vi har fått adressen' : cfg.shipLatest ? 'senest ' + HH.dateText(cfg.shipLatest) : 'innen ' + dager()) + '. ' +
        (HH.ownWords(state.embroidery) ? 'Du kan endre ordene til vi begynner å lage den, og avbestille helt til den er ferdig. Etter det er det ingen angrerett, siden hamsteren er laget med dine egne ord.' : 'Du har 14 dagers angrerett, og vi betaler returen.') + ' Pynt for voksne, ikke en leke.</p>';
    HH.broder($('summary'));
    $('payNote').innerHTML = cfg.paymentTest ? 'Dette er en prøvebestilling i testmiljøet til Vipps. Ingen ekte penger trekkes, og ingen hamster blir sendt. Du trenger testappen til Vipps for å betale.'
      : cfg.paymentEnabled ? 'Du betaler med Vipps. Pengene reserveres nå, og trekkes først når hamsteren er sendt.'
      : 'Dette er en prøvebestilling. Ingen penger trekkes, og ingen hamster blir sendt. <span class="hel">E-post</span> og SMS går ikke av seg selv ennå. Bruk gjerne oppdiktede navn og en oppdiktet adresse.';
  }
  function row(label, value, goto) {
    return '<div><dt>' + label + '</dt><dd>' + value + ' <button type="button" class="link" data-edit="' + goto + '">Endre</button></dd></div>';
  }
  $('summary').addEventListener('click', function (e) {
    var b = e.target.closest('[data-edit]');
    if (b) tilbakeTil(Number(b.dataset.edit));
  });

  // ---------- Bestille ----------
  var sender = false, tilVipps = false;   // to raske trykk skal aldri gi to ordrer
  function settSender(paa) {
    sender = paa;
    ['flowBody', 'flowSteps'].forEach(function (id) { if (paa) $(id).setAttribute('inert', ''); else $(id).removeAttribute('inert'); });
    ['flowClose', 'flowBack', 'flowNext'].forEach(function (id) { $(id).disabled = paa; });
    $('fremdrift').hidden = true;
  }
  // Mens lyden eller videoen sendes, sys en tråd over knappen. Den er hel når filen er fremme.
  function fremdrift(del) {
    var pst = Math.min(100, Math.round(del * 100)), hva = state.greetType === 'lyd' ? 'lyden' : 'videoen';
    $('fremdrift').hidden = false;
    $('fremdrift').style.setProperty('--sydd', pst + '%');
    $('fremdrift').setAttribute('aria-valuenow', pst);
    $('fremdrift').setAttribute('aria-label', 'Sender ' + hva);
    $('flowNext').textContent = pst < 100 ? 'Sender ' + hva + ' … ' + pst + ' %' : 'Lager bestillingen …';
  }
  window.addEventListener('beforeunload', function (e) { if (sender && !tilVipps) { e.preventDefault(); e.returnValue = ''; } });

  function pay() {
    if (sender) return;
    clearErr('bar');
    settSender(true);
    $('flowNext').textContent = 'Lager bestillingen …';
    if (state.greetType !== 'tekst') fremdrift(0);
    HH.store.createOrder(state, media[state.greetType] || null, { onProgress: fremdrift }).then(function (res) {
      if (res.betal && !cfg.paymentEnabled) {      // betaling ble slått på mens siden sto åpen: kunden skal ha lest det først
        return HH.store.refreshContent().then(function () { settSender(false); tegnOppsummering(); renderBar(); showErr(null, 'barErr', 'Nå betaler du med Vipps. Se over bestillingen, og trykk en gang til.'); });
      }
      if (res.betal) { tilVipps = true; $('fremdrift').hidden = true; $('flowNext').textContent = 'Åpner Vipps …'; location.assign(res.betal); return; }
      settSender(false);
      lastOrder = res; HH.store.saveReceipt(res);
      renderDone();
      go(4, { keepFocus: true });
      HH.store.clearDraft(true);      // referansen huskes litt til, så samme kladd i en annen fane ikke blir en bestilling til
      var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
    }).catch(function (e) {
      settSender(false); renderBar(); $('flowNext').focus({ preventScroll: true }); visFeil(e);
    });
  }

  // Feltet som er feil, i det steget der kunden kan rette det: [steg, felt, feilmelding].
  var FELT = {
    hamster: [1, null, 'pickErr'], brodering: [2, 'emb', 'embErr'], hilsen: [2, null, 'mediaErr'], avsender: [2, 'senderName', 'senderErr'],
    navn: [3, 'toName', 'toNameErr'], adresse: [3, 'toAddress', 'toAddressErr'], postnr: [3, 'toZip', 'toZipErr'], sted: [3, 'toCity', 'toCityErr'], mobil: [3, 'toPhone', 'toPhoneErr'],
    kjoper: [3, 'buyerName', 'buyerNameErr'], epost: [3, 'email', 'emailErr']
  };
  function visFeil(e) {
    var f = e.kode !== 'nett' && FELT[e.felt];
    if (f) {
      if (e.felt === 'hamster') {            // tatt ut av butikken mens kunden handlet
        state.product = null; state.reached = 1; save();
        HH.store.refreshContent().then(function () { tegnHamstere(); setNaer('hel'); }, function () {});
      }
      tilbakeTil(f[0]);
      showErr(f[1], f[2], e.message);
      if (f[1]) focusFirstInvalid(document.querySelector('.fstep[data-step="' + f[0] + '"]')); else $(f[2]).scrollIntoView({ block: 'center', behavior: 'instant' });
      return;
    }
    if (e.kode === 'stengt') { cfg.shop = { apen: false, melding: e.message }; visStengt(); $('flowNext').disabled = true; $('flowNext').textContent = 'Stengt akkurat nå'; }
    if (e.kode === 'pris_endret') {     // hent den nye prisen, vis den, og la kunden trykke en gang til
      HH.store.refreshContent().then(function () { tegnPriser(); tegnOppsummering(); renderBar(); }, function () {}).then(function () { showErr(null, 'barErr', e.message); $('summary').querySelector('.summary-total').classList.add('er-ny'); });
      return;
    }
    showErr(null, 'barErr', e.message || 'Noe gikk galt. Det du har skrevet, er trygt. Prøv en gang til.');
    if (e.kode === 'nett' || e.kode === 'server' || e.kode === 'vipps') $('flowNext').textContent = 'Prøv igjen';
  }

  // Når kvitteringen er lukket, husker fanen veien til bestillingen. Uten e-post er det den eneste veien tilbake.
  function huskSist(o) { try { sessionStorage.setItem('hh_sist', JSON.stringify({ navn: o.recipient.name.split(' ')[0], lenke: HH.store.orderUrl(o.orderToken) })); } catch (e) { /* privat modus */ } }
  function hentSist() { try { var s = JSON.parse(sessionStorage.getItem('hh_sist')); return s && s.lenke ? s : null; } catch (e) { return null; } }

  // ---------- Tilbake fra Vipps ----------
  /* Betalt gir kvitteringen. Avbrutt går til bestillingen, der kunden kan betale på nytt. Ellers venter vi litt, og spør igjen. */
  function sjekkBetaling(kode) {
    venter = true;
    tegnVenter('venter'); if (!flowOpen || state.step !== 4) openFlow(4);
    var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
    HH.store.followPayment(kode, function (status, svar) {
      if (status === 'betalt') {
        venter = false; HH.store.forgetReturn();
        if (HH.store.pendingOrder() === svar.order.orderToken) HH.store.clearDraft();      // kladden kan være en annen hamster
        lastOrder = svar; HH.store.saveReceipt(svar); renderDone();
        if (!flowOpen) openFlow(4); else { $('flowBody').scrollTop = 0; renderBar(); }
        var t = document.querySelector('.done-title'); if (t) t.focus({ preventScroll: true });
      } else if (!venter) { /* kunden har lukket. Kvitteringen kommer på e-post. */
      } else if (status === 'avbrutt') { HH.store.forgetReturn(); location.replace(HH.store.orderUrl(svar)); }
      else tegnVenter(status, svar, kode);
    });
  }
  function tegnVenter(status, nokkel, kode) {
    if (status === 'venter' && $('done').querySelector('[data-status="venter"]')) return;
    var borte = status === 'borte';
    if (borte) HH.store.forgetReturn();
    $('done').innerHTML = '<div class="betaler" data-status="' + status + '">' +
      '<h2 class="done-title" tabindex="-1">' + (borte ? 'Denne lenken er brukt opp' : status === 'lenge' ? 'Vi har ikke fått svar ennå' : 'Et lite øyeblikk') + '</h2>' +
      '<p class="done-lead" role="status">' + (borte ? 'Er bestillingen betalt, ligger kvitteringen i e-posten din, med lenke til bestillingen.'
        : status === 'lenge' ? 'Godkjente du betalingen, er alt i orden. Da sender vi kvitteringen på e-post så snart Vipps har bekreftet den. Godkjente du den ikke, er ingen penger trukket.'
        : 'Vi spør Vipps om betalingen er i orden. Det tar vanligvis noen få sekunder.') + '</p>' +
      (status === 'venter' ? '<div class="betaler-traad" aria-hidden="true"></div>' : '<p class="betaler-valg">' +
        (borte ? '<button class="btn btn-blaa btn-big" type="button" data-lukk>Til forsiden</button>' : '<button class="btn btn-blaa btn-big" type="button" data-igjen>Sjekk igjen</button>' + (nokkel ? '<a class="btn btn-big" href="' + esc(HH.store.orderUrl(nokkel)) + '">Se bestillingen</a>' : '')) + '</p>') + '</div>';
    var b = $('done').querySelector('[data-igjen]'), l = $('done').querySelector('[data-lukk]');
    if (b) b.addEventListener('click', function () { $('done').innerHTML = ''; sjekkBetaling(kode); });
    if (l) l.addEventListener('click', lukk);
  }
  function glemSiste() { if (venter) { venter = false; state.step = 3; HH.store.forgetReturn(); } else if (state.step === 4) resetAfterOrder(); }

  /* Kunden trykket tilbake i stedet for å betale. Alt står her, og kan endres. Er den betalt i en annen nettleser, viser vi bestillingen. */
  function tilbakeUbetalt() {
    var nokkel = HH.store.pendingOrder();
    sender = tilVipps = false; settSender(false); renderBar();
    if (!nokkel) return;
    HH.store.getOrder(nokkel).then(function (o) {
      if (o && o.steg !== 'venter_betaling' && o.steg !== 'avbestilt') { location.replace(HH.store.orderUrl(nokkel)); return; }
      if (flowOpen && state.step === 3) showErr(null, 'barErr', o && o.betaling && o.betaling.status === 'uavklart' ? 'Vi har ikke fått svar fra Vipps ennå. Godkjente du betalingen, er alt i orden, og kvitteringen kommer på e-post.'
        : 'Du har ikke betalt ennå, og ingen penger er trukket. Du kan endre på alt før du betaler.');
    }, function () {});
  }
  window.addEventListener('pageshow', function (e) { if (e.persisted && tilVipps) tilbakeUbetalt(); });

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
    var hy = (nese[1] * .62 + p.belly.y * .38) / 100 * h, hx = (nese[0] + p.belly.x) / 200 * b, halv = (p.bred || .8) * b * (p.id === 'feit' ? .26 : .3);
    var hals = 'M' + (hx - halv) + ' ' + (hy - 2) + 'C' + (hx - halv * .5) + ' ' + (hy + 2.6) + ' ' + (hx + halv * .5) + ' ' + (hy + 2.6) + ' ' + (hx + halv) + ' ' + (hy - 2);
    var kx = hx + halv * .45, ky = hy + 1;
    var ned = 'M' + kx + ' ' + ky + 'C' + (kx + 8) + ' ' + (ky + 9) + ' ' + 66 + ' ' + (ky - 4) + ' 76 47.5';
    var sloyfe = 'M' + kx + ' ' + ky + 'c-5 -4 -6 1 0 0c5 -5 7 0 0 0c-.4 1.6 -1.4 2.4 -2 3.6';
    document.querySelectorAll('.snor path').forEach(function (el) { el.setAttribute('d', hals + ned + sloyfe); });
  }

  function renderDone() {
    var o = lastOrder.order, g = lastOrder.greeting, p = HH.productOf(o.productId);
    var url = HH.store.greetingUrl(g.token), navn = esc(o.recipient.name), fornavn = esc(o.recipient.name.split(' ')[0]);
    var linje = function (t, v) { return '<div><dt>' + t + '</dt><dd>' + v + '</dd></div>'; };
    $('done').innerHTML =
      '<h2 class="done-title" tabindex="-1">' + (o.test ? 'Slik blir det.' : 'Takk. Nå hekles den.') + '</h2>' +
      '<p class="done-lead">' + (o.test
        ? 'Dette var en prøvebestilling. Ingen penger er trukket, og ingen hamster blir sendt. Alt under er slik det blir når vi åpner.'
        : 'Kvitteringen kommer til ' + esc(o.buyerEmail) + '. ' + o.priceNok + ' kr er reservert i Vipps, og trekkes når hamsteren er sendt.') + '</p>' +
      (lastOrder.forste ? '<p class="note">Den første bestillingen din kom frem likevel, så vi lager bare én. Det du rettet etterpå, er ikke med. Rett det på «Følg bestillingen».</p>' : '') +
      '<div class="done-grid"><div class="heng">' +
        HH.hamsterFigure(p, o.embroidery, { cls: 'done-fig' }) +
        '<svg class="snor" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path/><path/></svg>' +
        '<div class="tag">' +
          '<span class="tag-hole" aria-hidden="true"></span>' +
          '<canvas id="qrCanvas" role="img" aria-label="QR-kode til den private hilsenen"></canvas>' +
          '<p class="tag-text">Hold mobilkameraet<br>over meg. Det er<br>en hilsen til deg</p>' +
        '</div></div>' +
        '<div class="done-side">' +
          '<dl class="kvitt">' + linje('Bestilling', esc(o.id)) + linje('Til', navn) +
            linje('Sendes', o.dueDate ? 'senest ' + HH.dateText(o.dueDate) : 'innen ' + dager() + ' etter at ' + fornavn + ' har svart') +
            linje('Pris', o.priceNok + ' kr' + (o.priceLines.embroidery || o.priceLines.shipping ? '' : ', alt er med')) + '</dl>' +
          '<a class="btn btn-blaa btn-big" id="openGreeting" href="' + esc(url) + '" target="_blank" rel="noopener">Se det mottakeren får se</a>' +
          '<a class="btn btn-big" id="followOrder" href="' + esc(HH.store.orderUrl(o.orderToken)) + '">Følg bestillingen</a>' +
          '<p class="fineprint">På den siden kan du endre ordene, rette adressen eller avbestille.' + (o.test ? ' Vi sender ikke kvittering på e-post ennå, så ta vare på lenken hvis du vil tilbake.' : ' Lenken står også i kvitteringen på e-post.') + '</p>' +
        '</div>' +
      '</div>' +
      (o.addressToken
        ? '<section class="ask-note"><h3>Så spør vi ' + fornavn + ' om adressen.</h3>' +
          '<p>Vi sender en SMS til ' + esc(o.recipient.phone.replace(/(\d{3})(\d{2})(\d{3})/, '$1 $2 $3')) + '. Den sier at noen vil sende en liten pakke, men ikke hvem du er. Vil du heller spørre selv, kan du sende denne lenken:</p>' +
          HH.copyField('addrLink', HH.store.addressUrl(o.addressToken), 'Kopier lenken') + '</section>'
        : '') +
      '<p class="done-slutt">Ikke legg ut bilde av koden. Alle som har den, kan åpne hilsenen.</p>' +
      '<p class="done-lenker"><button class="link" type="button" id="oneMore">Send enda en hamster</button>' +
        (o.test ? '' : '<button class="link" type="button" id="shareBtn">Fortell andre om hamsterne</button>') + '</p>' +
      '<p class="fineprint" id="shareStatus" role="status" hidden></p>';
    HH.broder($('done'));
    tegnSnor(p);
    drawQr($('qrCanvas'), url);
    $('openGreeting').addEventListener('click', function (e) {
      // Vis i et mobilstort vindu oppå butikken. Den ekte QR-lenken går til hilsen.html.
      e.preventDefault();
      openGreetingView(function () { return HH.store.getGreeting(g.token); });
    });
    $('oneMore').addEventListener('click', function () { resetAfterOrder(); go(1); merkSteg(1); });
    if ($('shareBtn')) $('shareBtn').addEventListener('click', function () {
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
    if (lastOrder) huskSist(lastOrder.order);
    lastOrder = null; HH.store.saveReceipt(null);
    state = blank();
    media = { lyd: null, video: null };
    ['lyd', 'video'].forEach(renderMedia);
    HH.store.clearDraft();
    updateResume();
  }

  // ---------- «Se som mottakeren» ----------
  /* hent() gir hilsenen: den som er lagret (kvitteringen), eller et utkast som bare finnes her (steg 2 og forsiden). */
  var grFra = null, visApen = false;      // visApen: åpnet fra forsiden, med sitt eget trinn i historikken
  function openGreetingView(hent) {
    grFra = document.activeElement;
    if (!flowOpen) { try { history.pushState({ hhVis: 1 }, ''); visApen = true; } catch (e) { /* sandkasse */ } }
    $('grView').hidden = false;
    $('flow').setAttribute('inert', ''); $('site').setAttribute('inert', '');
    document.documentElement.classList.add('locked');
    HH.openLink($('grViewBody'), hent, function (data) { HH.renderGreeting($('grViewBody'), data, { onHome: closeGreetingView, prove: true }); }, 'Hilsenen er lagret.');
    $('grViewClose').focus();
  }
  function closeGreetingView() {
    if (visApen) { visApen = false; egnePop++; history.back(); }
    $('grView').hidden = true;
    $('grViewBody').innerHTML = '';
    $('flow').removeAttribute('inert');
    if (!flowOpen) { $('site').removeAttribute('inert'); document.documentElement.classList.remove('locked'); }
    if (grFra && grFra.focus) grFra.focus();
  }
  $('grViewClose').addEventListener('click', closeGreetingView);
  function utkast(type, tekst) {
    return function () {
      return Promise.resolve({ mediaUrl: mediaUrls[type] || '', greeting: { productId: state.product || heroId, embroidery: state.embroidery.trim(), type: type, text: tekst, revealSender: state.reveal === true, senderName: state.senderName.trim() } });
    };
  }
  function seForst() { if (!etterOpptak(seForst) && validate2(true)) openGreetingView(utkast(state.greetType, state.greetText)); }
  $('seForst').addEventListener('click', seForst);
  $('seHilsen').addEventListener('click', function () { openGreetingView(utkast('tekst', state.greetText || 'Så denne og tenkte på deg.\nHåper dagen blir fin.')); });

  // ---------- Hamstere som er laget ----------
  // Hvert bilde er en lapp i teppet. Bredden varierer litt fra lapp til lapp, og den siste ruten er ledig.
  (function () {
    var laget = (cfg.made || []).filter(function (m) { return HH.safeImg(m.bilde); });
    if (!laget.length) return;
    $('laget').hidden = false; $('omBilder').hidden = true; $('omLaget').hidden = false;
    $('lagetTeppe').classList.add(laget.length < 2 ? 'er-en' : laget.length < 4 ? 'er-fa' : laget.length < 10 ? 'er-noen' : 'er-mange');
    $('lagetTeppe').insertAdjacentHTML('beforeend', laget.map(function (m) {
      var hva = (HH.known[m.hamster] || {}).name;
      return '<figure class="lagd" style="--bred:' + [.8, .92, .74, .86, .98, .7, .84][m.nr % 7] + '"><img src="' + esc(m.bilde) + '" alt="' + esc((m.navn || hva || 'Heklet hamster') + ', laget i verkstedet vårt') + '" loading="lazy">' +
        '<figcaption><b>Nr. ' + Number(m.nr) + '</b>' + (m.navn ? ' ' + esc(m.navn) : '') + '</figcaption></figure>';
    }).join('') + '<button class="din" type="button" data-start><b>Neste lapp er ledig.</b><span>Den kan bli din.</span></button>');
  })();

  // Til søkemotorene: hamsterne slik de står i butikken nå. Pris og lagerstatus legges til når vi åpner.
  var ld = document.createElement('script'); ld.type = 'application/ld+json';
  ld.textContent = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ItemList', name: 'Heklahamstere', itemListElement: cfg.products.map(function (p, i) {
    return { '@type': 'ListItem', position: i + 1, item: { '@type': 'Product', name: p.name, description: ('Heklet hamster med dine ord på magen og en personlig hilsen. ' + p.line).trim(), brand: { '@type': 'Brand', name: 'Heklahamster' } } };
  }) });
  document.head.appendChild(ld);

  // Glishamsteren vet noe om deg, så den tar imot spørsmålene. Er den ute av butikken, overtar den første.
  $('sporBilde').innerHTML = HH.hamsterFigure(HH.product('glis') || cfg.products[0], 'Bare spør', { lazy: true });
  HH.korssting(document);
  HH.broder(document);
  renderHero();
  visStengt();
  HH.applyTexts();
  // Kvitteringen åpner seg selv når siden lastes på nytt, og når kunden kommer tilbake til den. Trykker hun på logoen, vil hun til forsiden.
  var returKode = HH.store.returnCode(), kvitt = HH.store.loadReceipt(), nav = performance.getEntriesByType('navigation')[0];
  if (kvitt && (returKode || !nav || nav.type === 'navigate')) { huskSist(kvitt.order); HH.store.saveReceipt(null); kvitt = null; updateResume(); }
  if (returKode) sjekkBetaling(returKode);
  else if (kvitt) { lastOrder = kvitt; renderDone(); openFlow(4); HH.store.checkReceipt(kvitt); }
  else if (HH.store.pendingOrder() && state.product && (location.hash === '#fortsett' || (history.state && history.state.hhStep === 3))) mediaLastet.then(function () { fortsett(); tilbakeUbetalt(); });
})();
