/* Heklahamster – hilsenen slik mottakeren ser den.
   Brukes av hilsen.html (QR-lenken), på kvitteringen, og som smakebit i steg 2 og på forsiden (opts.utkast: den er ikke sendt).
   Mottakeren møter hamsteren på politilinja. Når avhøret starter, slukkes lyset, lampa tennes, og den forklarer seg. */
'use strict';
(function () {
  var esc = HH.esc;

  /* opts: { homeHref, onHome, utkast } */
  HH.openGreeting = function (root, token, opts) {
    // Veggen står klar mens vi henter, så ingenting hopper når hamsteren kommer.
    var wait = '<div class="gr"><div class="gr-wall">' + HH.brandLine() + '<div class="hamster gr-hamster"></div></div><div class="gr-side"><p class="gr-title gr-wait" role="status">Et øyeblikk. Den kremter.</p></div></div>';
    return HH.fetchInto(root, wait, function () {
      return HH.store.getGreeting(token).then(function (data) {
        if (!data) return null;
        var g = data.greeting;
        data.product = HH.productOf(g.productId, g.productName, g.image);
        return HH.cutsReady([data.product]).then(function () { data.product = HH.known[data.product.id]; return data; });
      });
    }, function (data) { HH.renderGreeting(root, data, opts); });
  };

  function notFound(root, opts) {
    root.innerHTML = HH.nobody('Her var det ingen hilsen.', 'Lenken er feil, eller hilsenen er slettet. Skann koden på hamsteren en gang til, og få med hele.',
      '<a class="btn" href="' + esc(opts.homeHref || 'index.html') + '" data-gr-home>Til heklahamster.no</a>');
  }

  // Teksten kommer ord for ord, slik den som blir avhørt, forklarer seg. Hele teksten ligger der fra start for skjermlesere.
  function spoken(text) {
    var n = 0;
    return text.split('\n').map(function (line) {
      return line.split(/(\s+)/).map(function (w) { return /\S/.test(w) ? '<span style="--i:' + (n++) + '">' + esc(w) + '</span>' : w; }).join('');
    }).join('<br>');
  }
  var words = function (t) { return t.split(/\s+/).filter(Boolean).length; };
  var clock = function (s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2); };
  var LINE = 'M4 22C24 6 40 34 62 22S98 8 120 22 158 36 180 22 216 8 238 22 276 36 298 22 334 9 356 22 384 28 396 22';

  function bodyOf(g, url) {
    if (g.type === 'tekst') {
      var t = g.text || 'Noen syntes du trengte en hamster. Mer sier den ikke.', n = words(t);
      return '<p class="gr-text' + (HH.chars(t).length > 170 ? ' er-lang' : '') + '" style="--takt:' + Math.min(110, Math.round(4200 / n)) + 'ms">' + spoken(t) + '</p>';
    }
    if (!url) return '<p class="gr-text">' + (g.type === 'lyd' ? 'Lyden' : 'Videoen') + ' ble borte på veien. Hamsteren husker ikke hva den gikk ut på.</p>';
    if (g.type === 'video') return '<video id="grMedia" controls playsinline preload="metadata" src="' + esc(url) + '"></video><p class="err" id="grMediaErr" role="alert" hidden></p>';
    return '<div class="opptak" id="grTape">' +
        '<button class="opptak-knapp" type="button" id="grPlay" aria-label="Spill av"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-spill" d="M7 4.5v15l13-7.5z"/><path class="i-pause" d="M6 4.5h4.4v15H6zM13.6 4.5H18v15h-4.4z"/></svg></button>' +
        '<div class="opptak-linje"><svg viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden="true"><path d="' + LINE + '"/></svg><svg class="o-gaatt" viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden="true"><path d="' + LINE + '"/></svg>' +
          '<input type="range" id="grSeek" min="0" max="100" step="0.5" value="0" aria-label="Hvor i opptaket"></div>' +
        '<p class="opptak-tekst"><span id="grSays">Opptak fra avhøret</span><span id="grTime">0:00</span></p>' +
        '<audio id="grMedia" preload="metadata" src="' + esc(url) + '"></audio></div><p class="err" id="grMediaErr" role="alert" hidden></p>';
  }

  HH.renderGreeting = function (root, data, opts) {
    opts = opts || {};
    if (!data || !data.greeting) { notFound(root, opts); bindHome(root, opts); return; }
    var g = data.greeting;

    var who = g.revealSender && g.senderName
      ? '<p class="gr-who-label">Har tilstått:</p><p class="gr-who-name">' + esc(g.senderName) + '</p>'
      : '<p class="gr-who-label">Avsenderen vil være hemmelig.</p><p class="gr-who-name">Mistenk alle.</p>' +
        '<img src="' + esc(HH.config.img('mistenkte')) + '" alt="Fem hamstere på rekke foran en vegg med målestreker" width="1344" height="756">';

    // Mottakerens egen hamster står der hele veien. Bare vitnemålet ved siden av skifter.
    root.innerHTML =
      '<div class="gr" id="grRoot">' +
        '<div class="gr-wall">' + HH.brandLine() + '<svg class="gr-lampe" viewBox="0 0 120 90" aria-hidden="true"><path d="M60 0V34"/><path class="skjerm" d="M22 78C22 48 40 32 60 32s38 16 38 46z"/><path class="paere" d="M46 78a14 11 0 0 0 28 0z"/></svg>' +
          HH.hamsterFigure(data.product, g.embroidery, { cls: 'gr-hamster' }) + '</div>' +
        '<div class="gr-side">' +
        '<section class="gr-closed" id="grClosed">' +
          '<h1 class="gr-title" data-tekst="hilsen.tittel">Den har noe å si deg.</h1>' +
          '<p class="gr-lead" data-tekst="hilsen.tekst">Noen har sendt deg denne hamsteren med vilje, og lagt igjen en beskjed hos den.</p>' +
          '<button class="btn btn-big" type="button" id="grOpen" data-tekst="hilsen.knapp">Avhør hamsteren</button>' +
        '</section>' +
        '<section class="gr-open" id="grOpened" hidden>' +
          '<div class="gr-card" id="grCard" tabindex="-1">' + bodyOf(g, data.mediaUrl) + '</div>' +
          '<button class="btn btn-gul btn-big" type="button" id="grWhoBtn">Hvem sendte den?</button>' +
          '<div class="gr-who" id="grWho" tabindex="-1" hidden>' + who + '</div>' +
          '<a class="btn" href="' + esc(opts.homeHref || 'index.html') + '" data-gr-home>' + (g.revealSender && g.senderName ? 'Ta hevn. Send en tilbake.' : 'Ta hevn på den du mistenker.') + '</a>' +
          '<p class="fineprint" data-lagring-om>Vi sletter hilsenen <span data-lagring="hilsen"></span> etter at hamsteren ble sendt. Da må du ta hamsterens ord for det.</p>' +
          (opts.utkast ? '' : '<p class="fineprint"><a href="../personvern.html?frekk">Personvern</a></p>') +
          (opts.utkast ? '' : '<details class="gr-report">' +
            '<summary>Ble du støtt eller krenket? Ta kontakt med oss</summary>' +
            (g.reported ? '<p>Du har meldt fra om denne. En av oss ser på saken.</p>'
              : '<form id="grReportForm"><p>Vi vet hvem som sendte den. Skriv til oss her, så åpner en av oss hilsenen og ser på saken. Vi kan også slette den.' + HH.contactLine() + '</p>' +
                '<label for="grReason">Hva vil du si til oss? (valgfritt)</label><textarea id="grReason" rows="3" maxlength="500" aria-describedby="grReply"></textarea><p class="field-meta" id="grReply">Vil du ha svar, skriver du også hvordan vi når deg.</p>' +
                '<button class="btn btn-small" type="submit" id="grReport">Send til oss</button></form>') +
            '<p id="grReportStatus" role="status"></p>' +
          '</details>') +
        '</section>' +
        '</div>' +
      '</div>';
    HH.applyTexts(root);
    HH.applyKeep(root);

    var $ = function (id) { return root.querySelector('#' + id); }, gr = $('grRoot');
    var talk = function (on) { gr.classList.toggle('snakker', on); };
    var media = $('grMedia'), play = media ? mediaPlayer(media, g, $, talk) : null;

    $('grOpen').addEventListener('click', function () {
      $('grClosed').hidden = true;
      $('grOpened').hidden = false;
      gr.classList.add('avhor');
      if (play) play();                          // rett i trykket, ellers nekter iPhone å spille
      else { talk(true); setTimeout(talk, Math.min(4200, words(g.text || 'a a a a a a a a a a') * 110) + 300, false); }
      $('grCard').focus({ preventScroll: true });
      $('grCard').scrollIntoView({ block: 'nearest' });
    });
    $('grWhoBtn').addEventListener('click', function () {
      $('grWhoBtn').hidden = true;
      $('grWho').hidden = false;
      $('grWho').focus({ preventScroll: true });
      $('grWho').scrollIntoView({ block: 'nearest' });
    });
    if ($('grReportForm')) $('grReportForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var b = $('grReport'), st = $('grReportStatus');
      b.disabled = true; st.textContent = '';
      HH.store.reportGreeting(g.token, $('grReason').value).then(function () {
        $('grReportForm').hidden = true;
        st.textContent = 'Takk. En av oss ser på saken.';
      }, function (err) { b.disabled = false; st.textContent = HH.whyNot(err) + ' Meldingen er ikke sendt.'; });
    });
    bindHome(root, opts);
  };

  /* Lyd og video. Lenken til fila virker i to timer: er den gått ut, henter vi en ny og fortsetter der vi var.
     Gir en funksjon som starter avspillingen, og som må kalles rett fra et trykk. */
  function mediaPlayer(m, g, $, talk) {
    var tape = $('grTape'), err = $('grMediaErr'), fresh = false, wanted = false;
    function start() {
      wanted = true; err.hidden = true;
      if (m.error) { fresh = false; m.load(); }     // gikk det galt før trykket, prøver vi på nytt nå
      var p = m.play(); if (p && p.catch) p.catch(function () { /* «error» under tar seg av resten */ });
    }
    m.addEventListener('playing', function () { fresh = false; });
    m.addEventListener('error', function () {
      var at = m.currentTime || 0;
      if (!g.token) return fail('Vi får ikke spilt av ' + (g.type === 'lyd' ? 'lyden' : 'videoen') + ' her. Velg heller en annen fil, så er du trygg.');      // et utkast ligger bare i denne nettleseren
      if (fresh) return fail(m.error && m.error.code === 4 ? 'Denne telefonen klarer ikke å spille av ' + (g.type === 'lyd' ? 'lyden' : 'videoen') + '. Prøv å skanne koden med en annen.' : 'Avspillingen stoppet.');
      fresh = true;
      HH.store.getGreeting(g.token).then(function (d) {
        if (!d || !d.mediaUrl) return fail('Hilsenen er ikke tilgjengelig lenger.');
        m.src = d.mediaUrl; m.load();
        if (at) m.addEventListener('loadedmetadata', function () { m.currentTime = at; }, { once: true });
        if (wanted) start();
      }, function (e) { fresh = false; fail(HH.whyNot(e)); });
    });
    function fail(text) {
      talk(false); wanted = false; err.hidden = false; err.textContent = text + ' ';
      var b = document.createElement('button'); b.type = 'button'; b.className = 'link'; b.textContent = 'Prøv igjen';
      b.addEventListener('click', start);
      err.appendChild(b);
    }
    if (!tape) return start;

    // Lyd: den røde tråden er tidslinja, og hamsteren snakker så lenge det er lyd.
    var says = $('grSays'), btn = $('grPlay'), seek = $('grSeek'), time = $('grTime');      // holdes fast: lyden melder fra en siste gang etter at avhøret er lukket
    // Opptak rett fra en telefon mangler ofte lengden i fila. Da bruker vi så langt vi har fått lastet.
    var length = function () { return isFinite(m.duration) && m.duration ? m.duration : (m.buffered.length ? m.buffered.end(m.buffered.length - 1) : 0); };
    function tick() {
      var d = length(), part = d ? Math.min(1, m.currentTime / d) : 0;
      tape.style.setProperty('--del', part.toFixed(4)); seek.value = part * 100;
      seek.setAttribute('aria-valuetext', clock(m.currentTime) + ' av ' + clock(d));
      time.textContent = m.paused && !m.currentTime ? clock(d) : clock(m.currentTime) + ' / ' + clock(d);
    }
    function set(on, text) { tape.classList.toggle('spiller', on); btn.setAttribute('aria-label', on ? 'Pause' : 'Spill av'); talk(on); if (text) says.textContent = text; tick(); }
    m.addEventListener('play', function () { set(true, 'Den forklarer seg'); });
    m.addEventListener('pause', function () { if (!m.ended) set(false, 'Den tenker seg om'); });
    m.addEventListener('ended', function () { wanted = false; set(false, 'Mer sier den ikke'); });
    ['timeupdate', 'loadedmetadata', 'durationchange', 'progress'].forEach(function (n) { m.addEventListener(n, tick); });
    btn.addEventListener('click', function () { if (m.paused) start(); else { wanted = false; m.pause(); set(false, 'Den tenker seg om'); } });   // knappen svarer med en gang
    seek.addEventListener('input', function () { var d = length(); if (d) { m.currentTime = seek.value / 100 * d; tick(); } });
    return start;
  }

  function bindHome(root, opts) {
    if (!opts.onHome) return;
    root.querySelectorAll('[data-gr-home]').forEach(function (a) {
      a.addEventListener('click', function (e) { e.preventDefault(); opts.onHome(); });
    });
  }
})();
