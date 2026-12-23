/* Heklahamster – «Følg saken»: kjøperen ser hvor langt hamsteren er kommet, og kan rette opp.
   Nøkkelen står etter # i lenken fra kvitteringen og e-posten. */
'use strict';
(function () {
  var cfg = HH.config, esc = HH.esc, root = document.getElementById('sak');
  var $ = function (id) { return document.getElementById(id); };
  var token = '', o = null, open = '';          // open: skjemaet som er åpent ('ord', 'adresse' eller 'avbestill')

  // [steget, når det er gjort, mens det pågår]
  var STEPS = [['sjekk', 'Lest', 'Leses nå'], ['hekle', 'Heklet', 'Hekles nå'], ['brodere', 'Brodert', 'Broderes nå'], ['pakke', 'Pakket', 'Pakkes nå'], ['sende', 'Sendt', 'Skal av gårde']];
  var first = function () { return o.mottaker.trim().split(/\s+/)[0]; };
  var day = function (iso) { return new Date(iso).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }); };

  var status = function () { return (o.betaling || {}).status; };
  /* Overskrift og én linje for der saken er nå. */
  function story() {
    var ord = !!o.brodering;
    if (status() === 'uavklart') return ['Vipps har ikke svart.', 'Godkjente du betalingen, er alt i orden, og du skal ikke betale en gang til. Vi spør igjen hele tiden, og sender kvitteringen på e-post når svaret kommer.'];
    if (status() === 'aldri') return ['Den ble ikke betalt.', HH.paymentText(o)];
    return ({
      venter_betaling: ['Den er ikke betalt.', 'Vi har ikke fått noen betaling, og ingen penger er trukket. Saken ligger her i et døgn, og vi begynner så snart den er betalt.'],
      sjekk: ['Saken er åpnet.', ord ? 'Vi leser ordene dine før vi hekler. ' + first() + ' vet ingenting.' : 'Vi leser gjennom bestillingen før vi hekler. ' + first() + ' vet ingenting.'],
      hekle: ['Den hekles nå.', 'Den har ikke fått øyne ennå, så den har ikke sett noe.'],
      brodere: ['Nå får den ordene på magen.', 'Angrer du på noe, er dette siste sjanse.'],
      pakke: ord ? ['Ordene sitter.', 'Nå pakkes den. Det er for sent å ta noe tilbake.'] : ['Den er ferdig heklet.', 'Nå pakkes den, med hilsenen rundt halsen.'],
      sende: ['Den ligger i esken.', 'Der øver den på å se uskyldig ut.'],
      sendt: ['Den har forlatt åstedet.', o.slettet ? 'Det er en stund siden, så vi har slettet navnet, adressen og ordene. Nå vet vi heller ingenting.' : 'Når ' + first() + ' ringer, vet du ingenting.'],
      avbestilt: ['Saken er henlagt.', 'Ingen hamster blir sendt' + (first() ? ' til ' + first() : '') + '. Den går fri.']
    })[o.steg] || ['Saken er i gang.', ''];
  }
  function when() {
    if (o.steg === 'venter_betaling') return '';
    if (o.steg === 'avbestilt') return status() === 'aldri' ? '' : HH.paymentText(o);
    if (o.steg === 'sendt') return 'Sendt ' + HH.dateText(o.gjort.sende) + '.';
    var ute = 'innen ' + cfg.shipWithinDays + ' virkedager etter at vi har fått adressen.';
    if (o.prove) return 'En ekte bestilling ville blitt sendt ' + (o.frist ? 'senest ' + HH.dateText(o.frist) + '.' : ute);
    if (!o.frist) return 'Vi sender den ' + ute;
    var late = new Date(o.frist + 'T23:59:59') < new Date();
    return late ? 'Vi er forsinket. Den skulle vært sendt ' + HH.dateText(o.frist) + '. Beklager.' : 'Den sendes senest ' + HH.dateText(o.frist) + '.';
  }

  /* Veggen: hver målestrek er et steg. Hamsteren er en ukjent skikkelse til den er heklet, og når den er sendt, står bare skyggen igjen. */
  function wall() {
    var p = HH.known[o.hamster.id], henlagt = o.steg === 'avbestilt', ubetalt = o.steg === 'venter_betaling', hidden = /^(venter_betaling|sjekk|hekle)$/.test(o.steg), fig;
    var line = function (text, date, now) {
      return '<li class="' + (now ? 'er-naa' : date ? 'er-gjort' : '') + '"' + (now ? ' aria-current="step"' : '') + '><span>' + text + '</span>' +
        (now ? '' : date ? ' <small>' + day(date) + '</small>' : ' <span class="visually-hidden">(ikke ennå)</span>') + '</li>';
    };
    var steps = STEPS.filter(function (s) { return (s[0] !== 'brodere' || o.brodering) && !ubetalt && (!henlagt || o.gjort[s[0]]); });
    var lines = line('Bestilt', o.bestilt) + steps.map(function (s) { var now = o.steg === s[0]; return line(now ? s[2] : s[1], o.gjort[s[0]], now); }).join('') + (henlagt ? line('Henlagt', '', true) : ubetalt ? line(status() === 'uavklart' ? 'Venter på Vipps' : 'Ikke betalt', '', true) : '');
    for (var i = steps.length + (henlagt || ubetalt ? 2 : 1); i < 6; i++) if (henlagt || ubetalt) lines += '<li aria-hidden="true"></li>';   // veggen er like høy selv om saken stoppet
    if (HH.safeImg(o.dittBilde)) fig = HH.polaroid(o.dittBilde, o.steg === 'sendt' ? 'Siste kjente bilde' : 'Dette er din', '', 'Bilde av hamsteren som er laget' + (first() ? ' til ' + first() : ''));
    else if (hidden && !p.cut) fig = HH.polaroid(HH.config.img(p.id), 'Ikke fremkalt ennå', HH.lapp(p.belly, o.brodering, p.id, 'cut-lapp'), p.name + ', ikke heklet ennå');
    else fig = HH.cutout(p, o.brodering, p.name + (hidden ? ', ikke heklet ennå' : ', heklet hamster'));
    return '<div class="gr-wall sak-vegg' + (ubetalt ? ' er-ubetalt' : '') + '">' + HH.brandLine() + '<ol class="sak-steg">' + lines + '</ol>' +
      '<div class="sak-ham er-' + esc(o.steg) + (o.dittBilde ? ' har-bilde' : '') + '" id="sakHam">' + fig + '</div></div>';
  }

  function input(id, label, value, more) {
    return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" type="text" value="' + esc(value) + '" autocomplete="off" aria-describedby="' + id + 'Err" ' + (more || '') + '><p class="err" id="' + id + 'Err" role="alert" hidden></p></div>';
  }
  var foot = function (yes, no) { return '<p class="err" id="sakErr" role="alert" hidden></p><div class="sak-knapper"><button class="btn" type="submit">' + yes + '</button><button class="link" type="button" data-lukk>' + no + '</button></div></form>'; };

  /* Skjemaet står der raden sto, så saksmappen fortsatt er én liste. */
  var inList = function (label, html) { return '<div><dt class="visually-hidden">' + label + '</dt><dd>' + html + '</dd></div>'; };

  function wordsRow() {
    if (open === 'ord') return inList('På magen', '<form class="form sak-skjema" id="fOrd" novalidate>' + input('bOrd', 'Hva skal det stå på magen?', o.brodering, 'class="er-ord" autocapitalize="sentences" spellcheck="false"') +
      '<p class="field-meta"><span id="bHjelp" role="status"></span><span class="count" id="bCount"></span></p>' + (o.egneOrd ? '' : '<p class="note" id="bAngre">Finner du på noe selv, mister du angreretten. Avbestille kan du helt til det er brodert.</p>') + (o.brodering ? foot('Bruk de nye ordene', 'La det stå') : foot('Broder dette', 'La den være naken')));
    return '<div class="sak-rad"><dt>På magen</dt><dd>' + (o.brodering ? '<span class="sak-ord">' + esc(o.brodering) + '</span>' : o.slettet || o.ordSlettet ? 'Slettet' : 'Ingenting. Naken mage.') + (o.kanEndreOrd ? '<button class="link" type="button" data-apne="ord">' + (o.brodering ? 'Endre ordene' : 'Skriv ord på magen') + '</button>' : '') + '</dd></div>';
  }
  /* Bare at den finnes og hva slags. Hva den sier, vet kunden, og ingen andre har noe med det. */
  function greetingRow() {
    if (o.hilsen == null) return '';
    var kind = { tekst: 'Tekst', lyd: 'Lyd', video: 'Video' }[o.hilsen];
    return '<div class="sak-rad"><dt>Hilsen</dt><dd>' + (o.slettet || o.hilsenSlettet ? 'Slettet' : kind ? kind + (o.steg === 'avbestilt' ? '' : '. Den venter bak koden.') : 'Ingen. Da må magen si alt.') + '</dd></div>';
  }
  function addressRow() {
    if (open === 'adresse') return inList('Skal til', '<form class="form sak-skjema" id="fAdr" novalidate>' + input('bNavn', 'Hvem skal ha den?', o.mottaker, 'maxlength="80"') + input('bAdr', 'Gateadresse', o.adresse, 'maxlength="120"') +
      '<div class="field-row">' + input('bPostnr', 'Postnr.', o.postnr, 'maxlength="4" inputmode="numeric"') + input('bSted', 'Sted', o.sted, 'maxlength="60"') + '</div><p class="note zip-note" id="bPostnrNote" role="status"></p>' + foot('Send den hit', 'Ikke endre noe'));
    return '<div class="sak-rad"><dt>Skal til</dt><dd>' + (o.slettet ? 'Slettet' : esc(o.mottaker) + '<br>') + (o.slettet ? '' : o.adresse ? esc(o.adresse) + '<br>' + esc(o.postnr + ' ' + o.sted) : o.venterAdresse ? 'Adressen mangler' : 'Vi har adressen. Den viser vi ikke her.') +
      (o.kanEndreAdresse && o.adresse ? '<button class="link" type="button" data-apne="adresse">Rett adressen</button>' : '') + '</dd></div>';
  }
  function regretRow() {
    if (o.slettet || o.ordSlettet || o.steg === 'avbestilt') return '';
    return '<div class="sak-rad"><dt>Angrerett</dt><dd>' + (o.egneOrd ? 'Nei. Ordene fant du på selv.' : '14 dager fra pakken er kommet frem. Vi betaler returen.<br><a href="../vilkar.html?frekk">Slik gjør du</a>') + '</dd></div>';
  }
  function missing() {
    if (!o.venterAdresse || o.steg === 'avbestilt' || open === 'adresse') return '';
    return '<div class="sak-mangler"><h2>Vi mangler adressen til ' + esc(first()) + '.</h2><p>' + (o.prove ? 'Når vi har åpnet, spør vi på SMS.' : 'Vi spør på SMS.') + ' Kjenner du ' + esc(first()) + ' rett, er det raskere å gjøre det selv.</p>' +
      '<div class="sak-knapper">' + (o.adresseNokkel ? '<button class="btn btn-small" type="button" id="bKopier">Kopier lenken</button>' : '') + (o.kanEndreAdresse ? '<button class="link" type="button" data-apne="adresse">Skriv adressen selv</button>' : '') + '</div>' +
      '<p id="bKopiert" role="status"></p></div>';
  }
  function cancelRow() {
    if (!o.kanAvbestille) {
      var mail = cfg.company && cfg.company.epost;
      return o.steg === 'avbestilt' || o.steg === 'sendt' ? '' : '<p class="fineprint">Den er kommet for langt til å avbestilles her.' + (mail ? ' Skriv til <a href="mailto:' + esc(encodeURI(mail)) + '">' + esc(mail) + '</a> hvis noe er galt.' : '') + '</p>';
    }
    if (open === 'avbestill') return '<form class="form sak-skjema" id="fAvb" novalidate><h2 tabindex="-1" id="bAvbTittel">Vil du henlegge saken?</h2><p>Da blir det ingen hamster til ' + esc(first()) + ', og hilsenen slutter å virke. Dette kan ikke angres.' + HH.cancelText(o) + '</p>' +
      '<p class="err" id="sakErr" role="alert" hidden></p><div class="sak-knapper"><button class="btn" type="button" data-lukk>Nei, hekle den</button><button class="link" type="submit">Ja, avbestill</button></div></form>';      // den store knappen er den som kan gjøres om
    return '<button class="link" type="button" data-apne="avbestill">Avbestill</button>';
  }

  function unpaid() {
    if (o.steg !== 'venter_betaling') return '';
    if (status() === 'uavklart') return '<div class="sak-knapper"><button class="btn btn-big" type="button" id="bSjekk">Sjekk igjen</button></div>';
    return '<div class="sak-knapper"><button class="btn btn-big" type="button" id="bBetal">Betal ' + esc(o.sum) + ' kr</button>' + (HH.store.pendingOrder() === token ? '<a class="link" href="index.html#fortsett">Endre bestillingen</a>' : '') + '</div>' +
      '<p class="err" id="bBetalErr" role="alert" hidden></p>' + (o.prove ? '' : '<p class="fineprint">Du betaler med Vipps. Pengene reserveres nå, og trekkes først når hamsteren er sendt.</p>');
  }

  function draw(message) {
    var s = story(), wait = o.steg === 'venter_betaling';
    HH.store.syncReceipt(token, o);      // så kvitteringen på forsiden ikke viser gamle ord, eller en sak som er henlagt
    if (wait) o.kanEndreOrd = o.kanEndreAdresse = false;      // endringer gjøres i bestillingen til den er betalt
    document.title = s[0].replace(/\.$/, '') + ' (' + o.nr + ')';
    root.innerHTML = '<div class="gr sak">' + wall() + '<div class="gr-side">' +
      '<div class="sak-topp"><p class="case-no">Sak <b>' + esc(o.nr) + '</b></p><h1 class="gr-title" tabindex="-1" id="sakTittel">' + esc(s[0]) + '</h1><p class="gr-lead">' + esc(s[1]) + ' ' + esc(when()) + '</p>' +
        (o.prove ? '<p class="note prove">Dette er en prøvebestilling' + (o.betaling ? ' i testmiljøet til Vipps. Ingen ekte penger trekkes' : '. Ingen penger er trukket') + ', og ingen hamster blir sendt.</p>' : '') +
        (o.sporing ? '<p><a class="btn" href="https://sporing.posten.no/sporing/' + esc(encodeURIComponent(o.sporing)) + '" target="_blank" rel="noopener">Følg pakken hos Posten</a></p>' : '') +
        '<p class="sak-si" id="sakSi" role="status" tabindex="-1">' + esc(message || '') + '</p>' + (wait ? unpaid() : missing()) + '</div>' +
      '<div class="summary sak-mappe"><h2 class="summary-title">Saksmappe</h2><dl>' + wordsRow() + greetingRow() + addressRow() +
        '<div class="sak-rad"><dt>Pris</dt><dd>' + esc(o.sum) + ' kr' + (cfg.allInclusive ? ', alt er med' : '') + '</dd></div>' + (!wait && o.steg !== 'avbestilt' && HH.paymentText(o) ? '<div class="sak-rad"><dt>Betaling</dt><dd>' + esc(HH.paymentText(o)) + '</dd></div>' : '') + regretRow() + '</dl>' + (wait ? '' : cancelRow()) + '</div>' +
      (o.steg === 'avbestilt' || o.steg === 'sendt' ? '<a class="btn" href="index.html">' + (o.steg === 'sendt' ? 'Du slapp unna. Send en til.' : 'Send en annen') + '</a>' : '') +
      '</div></div>';
    if (message) $('sakSi').focus();
    if (open) openForm();
    if (status() === 'uavklart') askAgain();
  }
  /* Vipps svarte ikke. Spør igjen hvert tiende sekund så lenge siden er fremme, og tegn på nytt først når noe er nytt. */
  function askAgain() {
    var mine = o;
    setTimeout(function () {
      if (o !== mine) return;
      if (document.hidden) return askAgain();
      HH.store.getOrder(token).then(function (r) { if (o !== mine) return; if (r && (r.betaling || {}).status !== 'uavklart') { o = r; draw(); } else askAgain(); }, askAgain);
    }, 10000);
  }

  // ---------- Endringer ----------
  function openForm() {
    if (open === 'ord') {
      var i = $('bOrd'), max = cfg.embroideryMax, lapp = $('sakHam').querySelector('.lapp');
      // Hilsenen er alt levert, så her sier vi bare hva nålen ikke kan.
      var show = function () {
        var sewn = HH.sew(i, max), n = HH.chars(sewn.text).length;
        $('bCount').textContent = n + '/' + max; $('bCount').classList.toggle('is-full', n >= max);
        $('bHjelp').innerHTML = n >= max ? '<b>Magen er full.</b>' : sewn.note ? '<b>Nålen kan bokstaver, tall og tegn, men ikke emoji.</b>' : 'Maks ' + max + ' tegn. Vi leser dem før vi broderer.';
        if (lapp) HH.setLapp(lapp, sewn.text);
      };
      i.addEventListener('input', show); show(); i.focus();
      $('fOrd').addEventListener('submit', function (e) { e.preventDefault(); if (i.value.trim() === o.brodering) return shut(); var hadde = !o.egneOrd; change({ brodering: i.value.trim() }, { brodering: 'bOrd' }, function () { return 'Lagret. Nå skal det stå «' + o.brodering + '».' + (hadde && o.egneOrd ? ' Det fant du på selv, så angreretten gjelder ikke lenger.' : ''); }); });
    }
    if (open === 'adresse') {
      HH.addressLookup($('bAdr'), function (a) { $('bAdr').value = a.address; $('bPostnr').value = a.zip; $('bSted').value = a.city; $('bPostnrNote').textContent = ''; ['bAdr', 'bPostnr', 'bSted'].forEach(fine); });
      HH.zipField($('bPostnr'), $('bPostnrNote'), function (city) { $('bSted').value = city; fine('bSted'); });
      $('fAdr').addEventListener('submit', function (e) {
        e.preventDefault();
        var street = $('bAdr').value.trim();      // svaret viser den ikke når mottakeren også kan ha skrevet den
        change({ navn: $('bNavn').value, adresse: $('bAdr').value, postnr: $('bPostnr').value, sted: $('bSted').value, ventet: o.venterAdresse }, { navn: 'bNavn', adresse: 'bAdr', postnr: 'bPostnr', sted: 'bSted' }, function () { return 'Lagret. Den skal til ' + (o.adresse || street) + '.'; });
      });
      $(o.adresse ? 'bNavn' : 'bAdr').focus();
    }
    if (open === 'avbestill') { $('bAvbTittel').focus(); $('fAvb').addEventListener('submit', function (e) { e.preventDefault(); change({ avbestill: true }, {}, function () { return ''; }); }); }
  }
  /* Feilen har gjort jobben sin når kunden begynner å rette. */
  function fine(id) { var p = $(id + 'Err'); if (p) { p.hidden = true; $(id).removeAttribute('aria-invalid'); } }
  root.addEventListener('input', function (e) { if (e.target.id) fine(e.target.id); });
  function shut() { var was = open; open = ''; draw(); var b = root.querySelector('[data-apne="' + was + '"]'); if (b) b.focus(); }

  /* felt: navnet serveren bruker → feltet i skjemaet, så feilen havner på riktig sted. */
  function change(what, felt, done) {
    var btn = root.querySelector('.sak-skjema [type=submit]'), label = btn.textContent;
    root.querySelectorAll('.sak-skjema .err').forEach(function (p) { p.hidden = true; });
    root.querySelectorAll('.sak-skjema [aria-invalid]').forEach(function (i) { i.removeAttribute('aria-invalid'); });
    btn.disabled = true; btn.textContent = 'Lagrer …';
    HH.store.changeOrder(token, what).then(function (r) {
      o = r; open = ''; draw(done() || undefined);
      if (what.avbestill) { $('sakTittel').focus(); window.scrollTo({ top: 0 }); }
    }, function (e) {
      if (e.kode === 'for_sent' || e.kode === 'besvart') return HH.store.getOrder(token).then(function (r) { o = r || o; open = ''; draw(e.message); }, function () { stay(e); });
      stay(e);
    });
    function stay(e) {
      btn.disabled = false; btn.textContent = label;
      var id = felt[e.felt], p = $(id ? id + 'Err' : 'sakErr');
      p.textContent = e.message; p.hidden = false;
      if (id) { $(id).setAttribute('aria-invalid', 'true'); $(id).focus(); }
    }
  }

  root.addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.apne) { open = b.dataset.apne; draw(); }
    if (b.hasAttribute('data-lukk')) shut();
    if (b.id === 'bSjekk') load();
    if (b.id === 'bBetal') {
      var label = b.textContent, err = $('bBetalErr'); b.disabled = true; b.textContent = 'Åpner Vipps …'; err.hidden = true;
      HH.store.payAgain(token).then(function (r) { if (r.betal) location.assign(r.betal); else load(); }, function (x) { b.disabled = false; b.textContent = label; err.textContent = x.message.replace('Det du har skrevet, er trygt. ', ''); err.hidden = false; });
    }
    if (b.id === 'bKopier') HH.copy(HH.store.addressUrl(o.adresseNokkel), $('bKopiert'));
  });

  function load() {
    token = location.hash.replace(/^#/, ''); open = '';
    var wait = '<div class="gr sak"><div class="gr-wall sak-vegg">' + HH.brandLine() + '<ol class="sak-steg"><li></li><li></li><li></li><li></li><li></li><li></li></ol></div><div class="gr-side"><p class="gr-title gr-wait" role="status">Finner fram saken …</p></div></div>';
    HH.fetchInto(root, wait, function () {
      return HH.store.getOrder(token).then(function (r) {
        if (!r) return null;
        return HH.cutsReady([HH.productOf(r.hamster.id, r.hamster.navn, r.hamster.bilde)]).then(function () { return r; });
      });
    }, function (r) {
      o = r;
      if (o) return draw();
      root.innerHTML = HH.nobody('Den saken har vi ikke.', 'Lenken er feil eller ikke hel. Åpne den der du fant den en gang til, og få med hele.', '<a class="btn" href="index.html">Til heklahamster.no</a>');
    });
  }
  window.addEventListener('hashchange', load);
  window.addEventListener('pageshow', function (e) { if (e.persisted) load(); });     // tilbake fra Vipps
  load();
})();
