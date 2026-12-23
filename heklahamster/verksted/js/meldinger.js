/* Meldinger: det som er skrevet og klart til å sendes. Den som jobber her sender fra sin egen telefon eller e-post,
   og sier fra når det er gjort. #meldinger, #meldinger/sendt og #meldinger/tekster (faste tekster, bare eier). */
'use strict';
(function () {
  var esc = V.esc, DAG = 864e5, HUSK = 'v_apnet';
  var kladd = {}, blandet = false;                         // endringer i faste tekster som ikke er lagret, og om det er både prøver og ekte

  // ---------- Hva meldingene er, sagt med vanlige ord ----------
  var SLAG = {
    spor_adresse: { navn: 'Spør om adressen', gjor: function (m) { return 'Spør ' + m + ' om adressen'; }, hvorfor: function (f) { return 'Vi vet ikke hvor pakken skal. ' + f + ' trykker på lenken i meldingen og skriver adressen selv.'; }, om: 'Går til mottakeren når kjøperen ikke vet adressen.' },
    purring_adresse: { navn: 'Minn om adressen', gjor: function (m) { return 'Minn ' + m + ' om adressen'; }, hvorfor: function (f) { return f + ' har ikke skrevet adressen ennå, og pakken blir liggende til vi får den.'; }, om: 'Går til mottakeren når det har gått to dager uten svar.' },
    bekreftelse: { navn: 'Takk for bestillingen', gjor: function (m) { return 'Takk den som bestilte til ' + m; }, hvorfor: function () { return 'Kjøperen får vite at vi er i gang, og en lenke for å følge med eller rette opp.'; }, om: 'Går til kjøperen når bestillingen er kommet inn.' },
    sendt: { navn: 'Pakken er sendt', gjor: function (m) { return 'Fortell at pakken til ' + m + ' er sendt'; }, hvorfor: function () { return 'Kjøperen får vite at hamsteren er på vei.'; }, om: 'Går til kjøperen når pakken er sendt.' },
    avbestilt: { navn: 'Bestillingen er avbestilt', gjor: function (m) { return 'Bekreft at bestillingen til ' + m + ' er stoppet'; }, hvorfor: function () { return 'Kjøperen får det skriftlig at bestillingen er avbestilt.'; }, om: 'Går til kjøperen når bestillingen er avbestilt.' }
  };
  var REKKE = Object.keys(SLAG), OM_ADRESSE = /_adresse$/;
  function slag(m) { return SLAG[m.type] || { gjor: function () { return m.emne || 'Melding'; }, hvorfor: function () { return ''; } }; }
  function prove(m) { return m.ordre.prove; }
  function fornavn(m) { return String(m.ordre.mottaker || '').split(' ')[0]; }
  function mobil(t) { t = String(t || '').replace(/\D/g, '').slice(-8); return t.replace(/(\d{3})(\d\d)(\d{3})/, '$1 $2 $3'); }
  function til(m) { return m.kanal === 'sms' ? 'SMS til ' + mobil(m.til) : 'E-post til ' + m.til; }
  function siden(iso) { var d = Math.floor((Date.now() - new Date(iso)) / DAG); return d < 1 ? 'i dag' : d === 1 ? 'i går' : 'for ' + d + ' dager siden'; }
  /* Åpner meldingsappen eller e-postprogrammet, ferdig utfylt. */
  function lenke(m) {
    if (m.kanal === 'sms') return 'sms:+47' + String(m.til).replace(/\D/g, '').slice(-8) + '?&body=' + encodeURIComponent(m.tekst);
    return 'mailto:' + encodeURIComponent(m.til).replace('%40', '@') + '?subject=' + encodeURIComponent(m.emne) + (limes(m) ? '' : innhold(m));
  }
  function innhold(m) { return '&body=' + encodeURIComponent(m.tekst.replace(/\r?\n/g, '\r\n')); }
  /* Nettlesere på Windows åpner ikke lenker over 2048 tegn, og sier ikke fra. Er teksten så lang, kopierer vi den i stedet. */
  function limes(m) { return m.kanal !== 'sms' && /Windows/.test(navigator.userAgent) && innhold(m).length > 1700; }
  // Hvilke meldinger som er åpnet, men ikke bekreftet sendt. Må tåle at mobilen laster siden på nytt når man kommer tilbake.
  function apnet(id, verdi) {
    var a = {}; try { a = JSON.parse(sessionStorage.getItem(HUSK)) || {}; } catch (e) { /* privat modus */ }
    if (verdi === undefined) return !!a[id];
    if (verdi) a[id] = 1; else delete a[id];
    try { sessionStorage.setItem(HUSK, JSON.stringify(a)); } catch (e) { /* privat modus */ }
  }

  function faner(her) {
    var f = [['', 'Skal sendes'], ['sendt', 'Sendt']]; if (V.meg.rolle === 'eier') f.push(['tekster', 'Faste tekster']);
    return '<div class="faner">' + f.map(function (x) { return '<button type="button" data-fane="' + x[0] + '" aria-pressed="' + (x[0] === her) + '">' + x[1] + '</button>'; }).join('') + '</div>';
  }
  function hode(tekst, her) { return '<div class="side-hode"><div><h1>Meldinger</h1><p>' + tekst + '</p></div></div>' + faner(her); }
  function kobleFaner(rot) { [].forEach.call(rot.querySelectorAll('[data-fane]'), function (b) { b.onclick = function () { V.ga('meldinger', b.dataset.fane); }; }); }

  // ---------- Klar til å sendes ----------
  function lapp(m) {
    var s = slag(m), app = m.kanal === 'sms' ? 'meldinger' : 'e-post', spor = apnet(m.id), sms = m.kanal === 'sms', om = V.hvem('om ' + m.ordre.nr);
    return '<li class="lapp mel" data-id="' + esc(m.id) + '"><div class="mel-hva"><h2 tabindex="-1">' + esc(s.gjor(m.ordre.mottaker)) + '</h2>' +
      '<p class="mel-til">' + esc(til(m)) + '</p><p>' + esc(s.hvorfor(fornavn(m))) + ' <a href="#ordre/' + encodeURIComponent(m.ordre.nr) + '">' + esc(m.ordre.nr) + '</a>' + (blandet && prove(m) ? ' <span class="prove">Prøve</span>' : '') + '</p>' +
      (m.feil ? '<p class="feil">Den skulle gått av seg selv, men kom ikke frem. Send den herfra.</p>' : '') + '</div>' +
      (sms ? '<p class="mel-tekst">' + esc(m.tekst) + '</p>' : '<details class="mel-tekst"><summary>Les den: <b>' + esc(m.emne) + '</b></summary><p>' + esc(m.tekst) + '</p></details>') +
      '<div class="mel-gjor">' + (spor ? '<div class="mel-spor"><p><b>Fikk du sendt den?</b></p><div class="knapper"><button type="button" class="knapp knapp-hoved" data-ja>Ja, den er sendt' + om + '</button><button type="button" class="knapp" data-nei>Nei, ikke ennå' + om + '</button></div></div>'
        : '<div class="knapper"><a class="knapp knapp-hoved" href="' + esc(lenke(m)) + '" data-apne>Åpne i ' + app + om + '</a><button type="button" class="knapp" data-kopier="tekst">Kopier teksten' + om + '</button></div>' + (limes(m) ? '<p class="hjelp">Teksten blir kopiert når du åpner e-posten. Lim den inn der.</p>' : '')) +
      '<div class="mel-mer"><button type="button" class="lenke" data-kopier="til">Kopier ' + (sms ? 'nummeret' : 'e-postadressen') + om + '</button>' + (sms ? '' : '<button type="button" class="lenke" data-kopier="emne">Kopier emnet' + om + '</button>') + '<button type="button" class="lenke" data-dropp>Skal ikke sendes' + om + '</button></div></div></li>';
  }
  /* Bestillinger uten adresse der ingen melding ligger klar: enten har det gått to dager, eller så er ingen spurt. */
  function utenSvar(ordrer, klare, sendte) {
    return ordrer.filter(function (o) { return !o.harAdresse && !klare.some(function (m) { return m.ordre.id === o.id && OM_ADRESSE.test(m.type); }); }).map(function (o) {
      var spurt = sendte.filter(function (m) { return m.ordre.id === o.id && OM_ADRESSE.test(m.type); });      // nyeste først
      return { o: o, sist: o.adresseSpurt, minnet: spurt.filter(function (m) { return m.type === 'purring_adresse'; }).length };
    }).filter(function (p) { return !p.sist || Date.now() - new Date(p.sist) >= 2 * DAG; });
  }
  function ventelapp(liste) {
    return !liste.length ? '' : '<section class="lapp"><h2>Har ikke svart</h2><ul>' + liste.map(function (p) {
      var o = p.o, nok = p.minnet >= 2;
      return '<li class="rad"><p><b>' + esc(o.mottaker) + '</b> ' + (!p.sist ? 'er ikke spurt om adressen.' : nok ? 'er minnet to ganger. Kanskje den som bestilte har adressen?' : 'ble ' + (p.minnet ? 'minnet' : 'spurt') + ' om adressen ' + siden(p.sist) + '.') + ' <a href="#ordre/' + encodeURIComponent(o.nr) + '">' + esc(o.nr) + '</a></p>' +
        (nok ? '<a class="knapp knapp-liten" href="mailto:' + esc(encodeURIComponent(o.epost).replace('%40', '@')) + '?subject=' + encodeURIComponent('Adressen til ' + o.mottaker + ', ' + o.nr) + '">Skriv til kjøperen' + V.hvem('av ' + o.nr) + '</a>'
          : '<button type="button" class="knapp knapp-liten" data-ny="' + esc(o.id) + '" data-type="' + (p.sist ? 'purring_adresse' : 'spor_adresse') + '">' + (p.sist ? 'Lag en påminnelse' : 'Lag en melding') + V.hvem('til ' + o.mottaker) + '</button>') + '</li>';
    }).join('') + '</ul></section>';
  }

  function tegnKlare(rot) {
    return Promise.all([V.api('meldinger', { status: 'klar' }), V.api('meldinger', { status: 'sendt' }), V.api('idag')]).then(function (r) {
      var klare = r[0].meldinger.sort(function (a, b) { return OM_ADRESSE.test(b.type) - OM_ADRESSE.test(a.type) || (a.laget < b.laget ? -1 : 1); }), vent = utenSvar(r[2].ordrer, klare, r[1].meldinger);
      var prover = klare.filter(prove).length; blandet = prover > 0 && prover < klare.length;
      V.teller('meldinger', klare.length);
      rot.innerHTML = hode('De er skrevet ferdig. Du åpner dem i telefonen eller e-posten din og sender dem derfra.' + (prover && !blandet ? '</p><p><span class="prove">Prøve</span> Alle hører til prøvebestillinger. Send dem bare hvis du vil prøve.' : ''), '') + ventelapp(vent) +
        (klare.length ? '<ul class="mel-liste">' + klare.map(lapp).join('') + '</ul>' : '<div class="tomt"><h2>Ingen meldinger venter</h2><p>Når noen bestiller, eller når dere sender en pakke, legger meldingen seg her.</p></div>');
      kobleFaner(rot);

      // Siden tegnes på nytt når noe er gjort. Da skal de som bruker tastatur eller skjermleser, ikke miste plassen sin.
      function fokus(id) { var h = (id && rot.querySelector('[data-id="' + id + '"] h2')) || rot.querySelector('.mel h2') || rot.querySelector('h1'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: !id }); } }
      function marker(m, status, sagt) {
        return V.api('melding', { id: m.id, status: status }).then(function () {
          apnet(m.id, false);
          var etter = function (id) { return rot.isConnected ? V.oppdater().then(function () { fokus(id); }) : V.friskOpp(); };      // er man gått videre, blir man der
          return Promise.resolve(etter()).then(function () {
            V.si(sagt, { angre: function () { V.api('melding', { id: m.id, status: 'klar' }).then(function () { return etter(m.id); }).catch(V.siFeil); } });
          });
        });
      }
      rot.querySelector('.mel-liste') && (rot.querySelector('.mel-liste').onclick = function (e) {
        var k = e.target.closest('button, a'), li = e.target.closest('.mel'); if (!k || !li) return;
        var m = klare.find(function (x) { return x.id === li.dataset.id; }), d = k.dataset;
        // Spørsmålet kommer først når appen har fått åpne seg, så knappen ikke bytter plass under fingeren.
        var spor = function () { apnet(m.id, true); setTimeout(function () { if (!li.isConnected) return; li.outerHTML = lapp(m); var ny = rot.querySelector('[data-id="' + m.id + '"] [data-ja]'); if (ny) ny.focus({ preventScroll: true }); }, 900); };
        if ('apne' in d) { spor(); if (limes(m)) V.kopier(m.tekst).then(function () { V.si('Teksten er kopiert. Lim den inn i e-posten.'); }); }
        else if (d.kopier) V.kopier(d.kopier === 'til' && m.kanal === 'sms' ? mobil(m.til) : m[d.kopier], k).then(function () { if (d.kopier === 'tekst') spor(); });
        else if ('nei' in d) { apnet(m.id, false); li.outerHTML = lapp(m); rot.querySelector('[data-id="' + m.id + '"] [data-apne]').focus({ preventScroll: true }); }
        else if ('ja' in d) { k.disabled = true; marker(m, 'sendt', 'Merket som sendt.').catch(function (f) { k.disabled = false; V.siFeil(f); }); }
        else if ('dropp' in d) { k.disabled = true; marker(m, 'droppet', 'Tatt bort. Den blir ikke sendt.').catch(function (f) { k.disabled = false; V.siFeil(f); }); }
      });
      [].forEach.call(rot.querySelectorAll('[data-ny]'), function (b) {
        b.onclick = function () { b.disabled = true; V.api('melding_ny', { id: b.dataset.ny, type: b.dataset.type }).then(function (m) { return V.oppdater().then(function () { var l = rot.querySelector('[data-id="' + m.id + '"] h2'); if (l) { l.focus(); l.scrollIntoView({ block: 'center' }); } }); }).catch(function (f) { b.disabled = false; V.siFeil(f); }); };
      });
    });
  }

  // ---------- Sendt ----------
  function tegnSendt(rot) {
    return V.api('meldinger', {}).then(function (r) {
      var ferdig = r.meldinger.filter(function (m) { return m.status !== 'klar'; }).sort(function (a, b) { return (b.sendt || b.laget) < (a.sendt || a.laget) ? -1 : 1; });
      V.teller('meldinger', r.meldinger.length - ferdig.length);
      rot.innerHTML = hode('Det som er sendt, og det dere valgte å ikke sende.', 'sendt') + (ferdig.length ? '<ul class="lapp">' + ferdig.map(function (m) {
        return '<li class="rad"><div><b>' + esc((SLAG[m.type] || {}).navn || m.emne) + '</b>' + (m.status === 'droppet' ? ' (ikke sendt)' : '') + '<br>' + esc(til(m)) + '<br><span class="hjelp">' + (m.sendt ? (m.auto ? 'Gikk av seg selv ' : 'Sendt ') + esc(V.tid(m.sendt)) + ', ' : '') + '<a href="#ordre/' + encodeURIComponent(m.ordre.nr) + '">' + esc(m.ordre.nr) + '</a></span></div>' +
          (m.auto ? '' : '<button type="button" class="knapp knapp-liten" data-tilbake="' + esc(m.id) + '">' + (m.sendt ? 'Ble ikke sendt likevel' : 'Send den likevel') + V.hvem('til ' + til(m) + ' om ' + m.ordre.nr) + '</button>') + '</li>';
      }).join('') + '</ul>' : '<div class="tomt"><h2>Ingen er sendt ennå</h2><p>Her ligger meldingene når de er sendt.</p></div>');
      kobleFaner(rot);
      [].forEach.call(rot.querySelectorAll('[data-tilbake]'), function (b) {
        b.onclick = function () { b.disabled = true; V.api('melding', { id: b.dataset.tilbake, status: 'klar' }).then(function () { V.si('Den ligger klar til å sendes igjen.'); return V.oppdater(); }).catch(function (f) { b.disabled = false; V.siFeil(f); }); };
      });
    });
  }

  // ---------- Faste tekster ----------
  // Feltene som fylles ut av seg selv, hva de blir til i eksempelet, og hvilke meldinger de passer i.
  // Mottakeren skal ikke få vite hva som kommer, så meldingene om adressen har bare de fire første.
  var KJOPER = ['bekreftelse', 'sendt', 'avbestilt'], FELT = [
    ['fornavn', 'Fornavnet til mottakeren', 'Ingrid'], ['mottaker', 'Hele navnet til mottakeren', 'Ingrid Prøve'], ['ordre', 'Ordrenummeret', 'HH-1042'], ['adresselenke', 'Lenken der mottakeren skriver adressen', '/adresse.html#…', ['spor_adresse', 'purring_adresse']],
    ['hamster', 'Navnet på hamsteren', 'Stripehamsteren', KJOPER], ['ord', 'Setningen om ordene på magen', 'På magen står det «Du er savnet».', KJOPER], ['sum', 'Prisen', '449 kr', KJOPER], ['betaling', 'At beløpet er reservert. Tom når kunden ikke har betalt', 'Beløpet er reservert i Vipps, og trekkes når hamsteren er sendt.', ['bekreftelse']], ['sendes', 'Når den sendes', 'Den sendes senest tirsdag 5. januar.', ['bekreftelse']],
    ['sporing', 'Lenke for å følge pakken, hvis den har det', 'Følg pakken her: https://sporing.posten.no/sporing/CS123456789NO', ['sendt']], ['bestillingslenke', 'Lenken der kjøperen følger med', '/bestilling.html#…', KJOPER]
  ];
  function felt(type) { return FELT.filter(function (f) { return !f[3] || f[3].indexOf(type) >= 0; }); }
  var MAA = { spor_adresse: 'adresselenke', purring_adresse: 'adresselenke', bekreftelse: 'bestillingslenke' };
  function eksempel(t, mal) {
    return esc(t).replace(/\{\{[^}]*\}\}/g, function (hel) { var f = felt(mal.type).find(function (x) { return '{{' + x[0] + '}}' === hel; }); return f ? '<mark>' + (f[2].charAt(0) === '/' ? location.origin + (mal.side === 'frekk' ? '/frekk' : '') : '') + esc(f[2]) + '</mark>' : '<mark class="er-feil">' + hel + '</mark>'; });
  }
  function tegnTekster(rot, valg) {
    return V.api('maler').then(function (r) {
      var maler = r.maler, d = valg && valg.split('.'), mal = d && maler.find(function (m) { return m.type === d[0] && m.side === d[1]; });
      if (!mal) {
        rot.innerHTML = hode('Slik begynner alle meldingene. Navn, ordrenummer og lenker settes inn av seg selv.', 'tekster') + '<ul class="lapp">' + REKKE.map(function (t) {
          return '<li class="rad"><div><b>' + SLAG[t].navn + '</b><br><span class="hjelp">' + SLAG[t].om + '</span></div>' + maler.filter(function (m) { return m.type === t; }).sort(function (a) { return a.side === 'varm' ? -1 : 1; }).map(function (m) {
            return '<a class="knapp knapp-liten" href="#meldinger/' + encodeURIComponent('tekster.' + t + '.' + m.side) + '">Endre den ' + (m.side === 'varm' ? 'varme' : 'frekke') + '</a>';
          }).join('') + '</li>';
        }).join('') + '</ul>';
        return kobleFaner(rot);
      }
      var n = mal.type + '.' + mal.side, naa = kladd[n] || mal, epost = mal.kanal === 'epost';
      rot.innerHTML = hode('Meldinger som ligger klare, men ikke er sendt, får den nye teksten med en gang.', 'tekster') +
        '<div class="mal"><form class="lapp" novalidate><h2>' + SLAG[mal.type].navn + ', ' + (mal.side === 'varm' ? 'den varme siden' : 'den frekke siden') + '</h2><p class="hjelp">' + SLAG[mal.type].om + '</p>' +
        (epost ? '<div class="felt"><label for="mEmne">Emne</label><input id="mEmne" name="emne" maxlength="150" autocomplete="off"></div>' : '') +
        '<div class="felt"><label for="mTekst">Tekst</label><textarea id="mTekst" name="tekst" rows="' + (epost ? 16 : 6) + '" maxlength="3000"></textarea><p class="feil" role="alert" hidden></p></div>' +
        '<div class="knapper"><button type="submit" class="knapp knapp-hoved">Lagre teksten</button><a class="knapp" href="#meldinger/tekster" data-forkast>Avbryt</a><button type="button" class="knapp" data-original hidden>Hent den opprinnelige teksten</button></div>' +
        '<h3 class="mal-felt">Det som fylles ut av seg selv</h3><p class="hjelp">Ordene i {{klammer}} byttes ut i hver melding. Trykk på en linje for å sette den inn der du skriver.</p><ul>' + felt(mal.type).map(function (f) { return '<li><button type="button" class="mal-sett" data-sett="' + f[0] + '"><b>{{' + f[0] + '}}</b> ' + f[1] + '</button></li>'; }).join('') + '</ul></form>' +
        '<section class="lapp mal-vis" aria-label="Eksempel"><h2>Slik blir den</h2><div class="mel-tekst"><p data-emne></p><p data-tekst></p></div>' + (epost ? '<p class="hjelp">På prøvebestillinger står det øverst at det er en prøve.' + (mal.type === 'bekreftelse' ? ' Nederst legger vi til det loven krever: hvem som selger, angreretten, hva kunden gjør hvis noe er galt, og lenken til vilkårene.' : '') + '</p>' : '') + '</section></div>';
      kobleFaner(rot);
      var form = rot.querySelector('form'), el = form.elements, p = form.querySelector('.feil');
      if (epost) el.emne.value = naa.emne; el.tekst.value = naa.tekst;
      var sist = el.tekst;                                 // feltet man skrev i sist
      function vis() {
        rot.querySelector('[data-emne]').innerHTML = epost ? '<b>' + eksempel(el.emne.value, mal) + '</b>' : ''; rot.querySelector('[data-emne]').hidden = !epost;
        rot.querySelector('[data-tekst]').innerHTML = eksempel(el.tekst.value.trim(), mal);
        form.querySelector('[data-original]').hidden = el.tekst.value.trim() === mal.originalTekst && (!epost || el.emne.value.trim() === mal.originalEmne);
      }
      form.querySelector('[data-original]').onclick = function () {      // settes bare inn i feltene. Lagres når man trykker «Lagre teksten»
        if (epost) el.emne.value = mal.originalEmne; el.tekst.value = mal.originalTekst; el.tekst.focus(); form.oninput({ target: el.tekst });
      };
      form.oninput = function (e) { sist = e.target; p.hidden = true; kladd[n] = { emne: epost ? el.emne.value : '', tekst: el.tekst.value }; vis(); };
      form.addEventListener('focusin', function (e) { if (e.target.name) sist = e.target; });
      form.onclick = function (e) {
        var b = e.target.closest('[data-sett]'); if (e.target.closest('[data-forkast]')) delete kladd[n]; if (!b) return;
        sist.setRangeText('{{' + b.dataset.sett + '}}', sist.selectionStart, sist.selectionEnd, 'end'); sist.focus(); form.oninput({ target: sist });
      };
      form.onsubmit = function (e) {
        e.preventDefault();
        var ny = { emne: epost ? el.emne.value : '', tekst: el.tekst.value }, ukjent = ((ny.emne + ny.tekst).match(/\{\{[^}]*\}\}/g) || []).filter(function (x) { return !felt(mal.type).some(function (f) { return '{{' + f[0] + '}}' === x; }); });
        var si = function (t) { p.textContent = t; p.hidden = false; el.tekst.focus(); };
        if (ukjent.length) return si(ukjent[0] + ' kan ikke brukes i denne meldingen' + (OM_ADRESSE.test(mal.type) && FELT.some(function (f) { return '{{' + f[0] + '}}' === ukjent[0]; }) ? ', for da røper vi hva som er i pakken' : '') + '. Ta det bort, eller velg en av linjene under.');
        if (/[{}]/.test((ny.emne + ny.tekst).replace(/\{\{[^{}]*\}\}/g, ''))) return si('Et av feltene med klammer er ikke skrevet riktig. Ta det bort, og velg det fra linjene under.');
        if (MAA[mal.type] && ny.tekst.indexOf('{{' + MAA[mal.type] + '}}') < 0) return si('Lenken mangler. Sett inn {{' + MAA[mal.type] + '}}, ellers kommer ikke den som får meldingen videre.');
        if (epost && !ny.emne.trim()) return si('Skriv et emne.');
        var lagre = function (v) { return V.api('mal_lagre', { type: mal.type, side: mal.side, emne: v.emne, tekst: v.tekst }); };
        form.querySelector('[type=submit]').disabled = true;
        lagre(ny).then(function () {
          delete kladd[n]; V.ga('meldinger', 'tekster');
          V.si('Lagret. Den nye teksten brukes fra nå av.', { angre: function () { lagre(mal).then(function () { V.si('Den gamle teksten er tilbake.'); }).catch(V.siFeil); } });
        }).catch(function (f) { form.querySelector('[type=submit]').disabled = false; si(f.message); });
      };
      vis();
    });
  }

  // Tallet i menyen skal stemme uansett hvilken side man begynner på.
  var tegnMeny = V.tegnMeny;
  V.tegnMeny = function () { tegnMeny(); if (V.kan('meldinger')) V.api('meldinger', { status: 'klar' }).then(function (r) { V.teller('meldinger', r.meldinger.length); }, function () {}); };

  V.side('meldinger', { tittel: 'Meldinger', meny: 'Meldinger', roller: ['eier', 'verksted'], frisk: true, tegn: function (rot, param) {
    if (param === 'sendt') return tegnSendt(rot);
    if (/^tekster/.test(param) && V.meg.rolle === 'eier') return tegnTekster(rot, param.slice(8));
    return tegnKlare(rot);
  } });
})();
