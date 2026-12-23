/* «Skann»: pek kameraet på en QR-kode, eller skriv nummeret, og få opp bestillingen.
     #skann                  finn en bestilling
     #skann/pakke            pakk: skann hamsterlappen på hamsteren, se at hamster, ord og navn stemmer, og bekreft
     #skann/pakke/TEST-101   pakk akkurat den: hører lappen til en annen bestilling, sier siden stopp
   Kameraet leses med BarcodeDetector der den finnes, ellers med jsQR (iPhone). Bildet forlater aldri telefonen. */
'use strict';
(function () {
  var esc = V.esc, strom = null, runde = 0, leser = null;
  var skjerm = 0;            // går opp hver gang vi viser noe nytt, så et sent svar aldri bytter ut det man ser på
  var nettopp = '';          // koden på den som nettopp ble pakket. Den ligger gjerne foran kameraet litt til

  // ---------- Kameraet ----------
  function lastJsQR() {
    return new Promise(function (ok, nei) {
      var s = document.createElement('script'); s.src = '../js/vendor/jsqr.js'; s.onload = ok; s.onerror = function () { s.remove(); nei({ egen: 'Fikk ikke hentet QR-leseren. Sjekk nettet, eller skriv nummeret i stedet.' }); }; document.head.appendChild(s);
    });
  }
  /* Gir en funksjon som leser ett bilde fra videoen og svarer med teksten i QR-koden, eller ''. */
  function hentLeser() {
    if (leser) return Promise.resolve(leser);
    var innebygd = 'BarcodeDetector' in window ? BarcodeDetector.getSupportedFormats().then(function (f) { return f.indexOf('qr_code') >= 0; }, function () { return false; }) : Promise.resolve(false);
    return innebygd.then(function (kan) {
      if (kan) { var d = new BarcodeDetector({ formats: ['qr_code'] }); return (leser = function (v) { return d.detect(v).then(function (r) { return r.length ? r[0].rawValue : ''; }, function () { return ''; }); }); }
      return (window.jsQR ? Promise.resolve() : lastJsQR()).then(function () {
        var c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
        return (leser = function (v) {
          var side = Math.min(v.videoWidth, v.videoHeight), maal = Math.min(side, 600);       // midten av bildet holder, og går fort nok på gamle telefoner
          c.width = c.height = maal;
          g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, maal, maal);
          var r = window.jsQR(g.getImageData(0, 0, maal, maal).data, maal, maal, { inversionAttempts: 'dontInvert' });
          return Promise.resolve(r ? r.data : '');
        });
      });
    });
  }
  function stopp() { runde++; if (strom) strom.getTracks().forEach(function (t) { t.stop(); }); strom = null; }
  function kameraFeil(e) {
    return e.egen ? e.egen : e.name === 'NotAllowedError' ? 'Nettsiden får ikke bruke kameraet. Slå det på i innstillingene på telefonen, eller skriv nummeret i stedet.'
      : e.name === 'NotFoundError' || !navigator.mediaDevices ? 'Fant ikke noe kamera her. Skriv nummeret i stedet.'
      : e.name === 'NotReadableError' ? 'Et annet program bruker kameraet. Lukk det og åpne siden på nytt, eller skriv nummeret i stedet.' : 'Kameraet ville ikke starte. Åpne siden på nytt, eller skriv nummeret i stedet.';
  }
  /* Starter kameraet i rot og kaller funnet(tekst) når det ser en kode. Bildet fryser mens vi slår opp.
     Svarer funnet 'fremmed', overses den koden og vi leter videre. Svarer den 'feil', prøver vi samme kode om litt. */
  function start(rot, funnet) {
    stopp();
    var min = runde, fremmed = '', v = rot.querySelector('video'), sier = rot.querySelector('.kamera-sier');
    sier.textContent = 'Starter kameraet …';
    var kamera = navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 1280 } } }) : Promise.reject(Object.assign(new Error(), { name: 'NotFoundError' }));
    return Promise.all([kamera.then(function (s) { if (min !== runde) { s.getTracks().forEach(function (t) { t.stop(); }); return; } strom = s; v.srcObject = s; return v.play().catch(function () {}); }), hentLeser()]).then(function (r) {
      if (min !== runde) return;
      sier.textContent = ''; rot.querySelector('.kamera').classList.add('er-paa');
      (function les() {
        if (min !== runde) return;
        (v.readyState >= 2 && v.videoWidth && !document.hidden ? r[1](v) : Promise.resolve('')).then(function (t) {
          if (min !== runde) return;
          if (!t || t === nettopp || t === fremmed) return setTimeout(les, 140);
          if (navigator.vibrate) navigator.vibrate(60);
          v.pause();
          return funnet(t).then(function (svar) {
            if (min !== runde) return;
            if (svar === 'fremmed') fremmed = t;
            v.play().catch(function () {}); setTimeout(les, svar === 'fremmed' ? 140 : 1500);
          });
        });
      })();
    }).catch(function (e) {
      if (min !== runde) return;
      stopp(); rot.querySelector('.kamera').classList.add('er-av'); sier.innerHTML = '<span>' + esc(kameraFeil(e)) + '</span>';
    });
  }

  // ---------- Skanneren ----------
  /* valg: { tittel, tekst, under: HTML under feltet, funnet: function (svar fra «finn», det som ble lest) } */
  function skanner(rot, valg) {
    var min = ++skjerm;
    rot.innerHTML = '<div class="skann"><div class="side-hode"><div><h1>' + valg.tittel + '</h1><p>' + valg.tekst + '</p></div></div><div class="skann-felt">' +
      '<div class="kamera"><video muted playsinline aria-label="Bildet fra kameraet"></video><i class="sikte" aria-hidden="true"></i><p class="kamera-sier" role="status"></p></div>' +
      '<div class="lapp"><p class="feil" id="skannFeil" role="alert" hidden></p><form id="nummer" novalidate><div class="felt"><label for="nr">Eller skriv nummeret</label><input id="nr" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TEST-101" maxlength="200"></div><button type="submit" class="knapp">Finn bestillingen</button></form>' + (valg.under || '') + '</div></div></div>';
    var feil = rot.querySelector('#skannFeil'), skjema = rot.querySelector('#nummer'), felt = rot.querySelector('#nr');
    function slaaOpp(tekst, igjen) {
      feil.hidden = true;
      return V.api('finn', { tekst: tekst }).then(function (f) { if (min === skjerm) return valg.funnet(f, tekst); }).catch(function (e) {
        if (e.status === 401 || min !== skjerm) return;
        feil.textContent = e.kode === 'finnes_ikke' ? (igjen ? 'Dette er ikke en av våre koder. Prøv lappen på hamsteren.' : 'Fant ingen bestilling med det nummeret.') : e.message; feil.hidden = false;
        if (!igjen) felt.select();
        return e.kode === 'finnes_ikke' ? 'fremmed' : 'feil';
      });
    }
    skjema.onsubmit = function (e) { e.preventDefault(); if (felt.value.trim()) slaaOpp(felt.value.trim()); else felt.focus(); };
    if (valg.tegnet) valg.tegnet();
    start(rot.querySelector('.skann'), function (t) { return slaaOpp(t, true); });
  }

  // ---------- Pakke ----------
  function klarTilPakking(o) {
    var s = o.steg;
    if (s === 'avbestilt') return ['Denne er avbestilt', 'Den skal ikke pakkes. Legg hamsteren tilbake på hylla.'];
    if (s === 'sendt') return ['Denne er allerede sendt', 'Er du sikker på at du har riktig lapp?'];
    if (s === 'sende') return ['Denne er allerede pakket', 'Den venter bare på å bli sendt.'];
    if (o.vent) return ['Denne står på vent', o.vent];
    if (s === 'hekle') return ['Denne er ikke ferdig heklet', 'Trykk «Ferdig heklet» på bestillingen først, hvis den er det.'];
    if (s === 'brodere') return ['Denne er ikke ferdig brodert', 'Trykk «Ferdig brodert» på bestillingen først, hvis den er det.'];
    if (s === 'sjekk') return ['Ordene er ikke sjekket ennå', 'Sjekk ordene på bestillingen først.'];
    if (s !== 'pakke') return ['Denne kan ikke pakkes nå', V.steg[s].skal + '.'];
    if (o.lappGammel) return ['Lappene gjelder ikke lenger', 'Noe er endret etter at de ble skrevet ut. Kast dem, og skriv ut nye.', 'utskrift/' + o.id, 'Skriv ut nye lapper'];
    return null;
  }
  function pakkeskanner(rot, ventet) {
    skanner(rot, ventet ? { tittel: 'Skann hamsterlappen', tekst: 'Den som skal henge på ' + esc(ventet.hamster.navn) + ' til ' + esc(ventet.mottaker) + ' (' + esc(ventet.nr) + ').',
      under: '<p class="hjelp">Får du ikke skannet? <button type="button" class="lenke" id="uten">Se etter selv</button></p>', tegnet: function () { rot.querySelector('#uten').onclick = function () { stopp(); kontroll(rot, ventet, false); }; },
      funnet: function (f, kode) {
        if (f.id !== ventet.id) return feilLapp(rot, ventet, f.nr);
        return kontroll(rot, ventet, f.treff === 'hilsen', kode);
      } } : { tittel: 'Pakke', tekst: (nettopp ? 'Klar for neste. ' : '') + 'Skann QR-koden som henger på hamsteren.', funnet: function (f, kode) { var min = skjerm; return V.api('ordre', { id: f.id }).then(function (o) { if (min === skjerm) return kontroll(rot, o, f.treff === 'hilsen', kode); }); } });
  }
  function feilLapp(rot, ventet, nr) {
    stopp(); var min = ++skjerm;
    return V.api('ordre', { id: nr }).then(function (o) {
      if (min !== skjerm) return;
      rot.innerHTML = '<div class="skann"><div class="lapp stoppskilt" role="alert"><h1>Stopp. Feil lapp</h1><p>Denne hilsenen hører til ' + esc(o.nr) + ': ' + esc(o.hamster.navn) + ' til ' + esc(o.mottaker) + '.</p><p>Du skal pakke ' + esc(ventet.nr) + ': ' + esc(ventet.hamster.navn) + ' til ' + esc(ventet.mottaker) + '.</p><p>Finn riktig lapp, og skann den.</p><div class="knapper"><button type="button" class="knapp knapp-hoved" id="igjen">Skann en gang til</button></div></div></div>';
      var b = rot.querySelector('#igjen'); b.onclick = function () { pakkeskanner(rot, ventet); }; b.focus({ preventScroll: true });
    });
  }
  /* Siste blikk: ser hamsteren, ordene og navnet i hånden ut som her? */
  function kontroll(rot, o, hilsenSett, kode) {
    stopp(); var min = ++skjerm;
    return V.hentHamstere().catch(function () { return []; }).then(function (alle) {
      if (min !== skjerm) return;
      var nei = klarTilPakking(o);
      rot.innerHTML = nei ? '<div class="skann"><div class="lapp stoppskilt" role="alert"><h1>' + nei[0] + '</h1><p>' + esc(o.nr) + ', ' + esc(o.hamster.navn) + (o.mottaker ? ' til ' + esc(o.mottaker) : '') + '.</p><p>' + esc(nei[1]) + '</p><div class="knapper"><a class="knapp" href="#' + (nei[2] || 'ordre/' + encodeURIComponent(o.nr)) + '">' + (nei[3] || 'Åpne bestillingen') + '</a><button type="button" class="knapp knapp-hoved" id="igjen">Skann en annen</button></div></div></div>'
        : '<div class="skann"><div class="side-hode"><div><h1>Stemmer alt?</h1><p>Se på hamsteren du har i hånden, og på pakken.</p></div></div><div class="lapp kontroll">' + V.hamsterfigur(o, alle) + '<div>' +
          '<h2>' + esc(o.hamster.navn) + (o.laget ? ', nr. ' + o.laget.nr : '') + '</h2>' + (o.brodering ? '<p class="lin">' + esc(o.brodering) + '</p>' : '<p class="uten-ord">Uten ord på magen</p>') +
          '<p class="hjelp">Dette skal stå på pakken:</p><address class="adresse"><b>' + esc(o.mottaker) + '</b>' + (o.harAdresse ? '<br>' + esc(o.adresse) + '<br>' + esc(o.postnr) + ' ' + esc(o.sted) : '<br>Vi mangler adressen. Pakk den gjerne, men vent med å sende.') + '</address>' +
          (o.meldt ? '<p class="feil">Hilsenen er meldt av den som fikk den. Se på den før pakken sendes.</p>' : '') +
          V.notat(o) +
          (o.harAdresse && !o.skrevetUt && V.kan('utskrift') ? '<p class="feil">' + 'Det er ikke skrevet ut lapp til denne adressen.' + ' <a href="#utskrift/' + esc(o.id) + '">Skriv ut nå</a></p>' : '') +
          (hilsenSett ? '<p class="stemmer">Hamsterlappen hører til ' + esc(o.nr) + '</p>' : '<p class="feil">Hamsterlappen er ikke skannet. Se at det står ' + esc(o.nr) + ' på papirene, eller skann QR-koden på hamsteren.</p>') +
          '<div class="knapper"><button type="button" class="knapp knapp-hoved" id="riktig">Riktig hamster, riktig ord, riktig adresse</button>' + (hilsenSett ? '' : '<button type="button" class="knapp" id="skannHilsen">Skann hamsterlappen</button>') + '<a class="knapp" href="#ordre/' + encodeURIComponent(o.nr) + '">Noe er feil</a></div></div></div></div>';
      window.scrollTo(0, 0);
      var h = rot.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
      if (nei) { rot.querySelector('#igjen').onclick = function () { pakkeskanner(rot); }; return; }
      if (!hilsenSett) rot.querySelector('#skannHilsen').onclick = function () { pakkeskanner(rot, o); };
      rot.querySelector('#riktig').onclick = function (e) {
        var b = e.target; b.disabled = true;
        V.api('steg', { ids: [o.id], steg: 'pakke', rev: V.rev([o]) }).then(function () { return V.api('idag'); }).then(function (d) {
          var igjen = d.ordrer.filter(function (x) { return x.steg === 'pakke' && !x.vent && x.harAdresse; }).length, her = location.hash === '#skann/pakke';
          nettopp = kode || '';
          if (min === skjerm) { if (!igjen) V.ga('idag', 'sende'); else if (her) pakkeskanner(rot); else V.ga('skann', 'pakke'); }
          V.si(o.nr + ' er pakket.' + (igjen ? ' ' + igjen + ' igjen.' : ' Det var den siste.'), { angre: function () { V.api('steg', { ids: [o.id], steg: 'pakke', angre: true }).then(function () { nettopp = ''; V.si('Angret. ' + o.nr + ' skal pakkes.'); }).catch(V.siFeil); } });
        }).catch(function (err) {
          b.disabled = false; V.siFeil(err);
          if (V.utdatert(err)) V.api('ordre', { id: o.id }).then(function (ny) { if (min === skjerm) return kontroll(rot, ny, hilsenSett, kode); }).catch(V.siFeil);      // vis det som gjelder nå
        });
      };
    });
  }

  V.side('skann', { tittel: 'Skann', meny: 'Skann', tegn: function (rot, param) {
    var pakke = V.meg.rolle !== 'hekler' && /^pakke(\/|$)/.test(param), nr = param.slice(6);
    var min = ++skjerm; stopp();
    if (pakke && nr) return V.api('ordre', { id: nr }).then(function (o) { if (min !== skjerm) return; nettopp = ''; if (klarTilPakking(o)) return kontroll(rot, o, false); pakkeskanner(rot, o); });
    if (pakke) return pakkeskanner(rot);
    nettopp = '';
    skanner(rot, { tittel: 'Skann en lapp', tekst: 'Pek kameraet på QR-koden på hamsteren eller på verkstedlappen.', funnet: function (f) { stopp(); V.ga('ordre', f.nr); } });
  }, forlat: function () { stopp(); skjerm++; nettopp = ''; } });
  document.addEventListener('visibilitychange', function () {       // kameraet skal ikke stå på når ingen ser
    var rot = document.querySelector('.skann'); if (!rot || !V.meg) return;
    if (document.hidden) { if (strom) { stopp(); rot.dataset.pause = '1'; } } else if (rot.dataset.pause) { delete rot.dataset.pause; V.oppdater(); }
  });
})();
