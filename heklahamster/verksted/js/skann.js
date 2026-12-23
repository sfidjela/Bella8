/* «Skann»: pek kameraet på merkelappen rundt halsen, eller skriv nummeret på den. Siden vet selv hva som er det neste.
     #skann                  er hamsteren nettopp laget, kommer de to spørsmålene. Skal den pakkes, går det videre til pakkingen
     #skann/pakke            pakk den ene etter den andre
     #skann/pakke/TEST-101   pakk akkurat den: hører merkelappen til en annen bestilling, sier siden stopp
   Merkelappen sjekkes to ganger: når hamsteren er ferdig, og når den legges i esken. Begge gangene svarer man på hva man ser, uten å få fasiten (se merkelapp.js).
   Kameraet leses med BarcodeDetector der den finnes, ellers med jsQR (iPhone). Bildet forlater aldri telefonen. */
'use strict';
(function () {
  var esc = V.esc, strom = null, runde = 0, leser = null;
  var skjerm = 0;            // går opp hver gang vi viser noe nytt, så et sent svar aldri bytter ut det man ser på
  var nettopp = '';          // koden på den som nettopp ble sjekket eller pakket. Den ligger gjerne foran kameraet litt til
  var sett = null;           // hamsteren som alt er sjekket mens man skriver ut adresselappen: { id, rev, svar, kode, tid }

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
  /* valg: { tittel, tekst, ventet: bestillingen man skal pakke, hvis det er en bestemt } */
  function skanner(rot, valg) {
    var min = ++skjerm;
    rot.innerHTML = '<div class="skann"><div class="side-hode"><div><h1>' + valg.tittel + '</h1><p>' + valg.tekst + '</p></div></div><div class="skann-felt">' +
      '<div class="kamera"><video muted playsinline aria-label="Bildet fra kameraet"></video><i class="sikte" aria-hidden="true"></i><p class="kamera-sier" role="status"></p></div>' +
      '<div class="lapp"><p class="feil" id="skannFeil" role="alert" hidden></p><form id="nummer" novalidate><div class="felt"><label for="nr">Får du ikke skannet? Skriv nummeret på merkelappen</label><input id="nr" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="TEST-101" maxlength="200"></div><button type="submit" class="knapp">Gå videre</button></form></div></div></div>';
    var feil = rot.querySelector('#skannFeil'), skjema = rot.querySelector('#nummer'), felt = rot.querySelector('#nr');
    function slaaOpp(tekst, igjen) {
      feil.hidden = true;
      return V.api('finn', { tekst: tekst }).then(function (f) { if (min === skjerm) return videre(rot, f, tekst, valg.ventet); }).catch(function (e) {
        if (e.status === 401 || min !== skjerm) return;
        feil.textContent = e.kode === 'finnes_ikke' ? (igjen ? 'Dette er ikke en av våre koder. Skann merkelappen som henger rundt halsen.' : 'Fant ingen bestilling med det nummeret.') : e.message; feil.hidden = false;
        if (!igjen) felt.select();
        return e.kode === 'finnes_ikke' ? 'fremmed' : 'feil';
      });
    }
    skjema.onsubmit = function (e) { e.preventDefault(); if (felt.value.trim()) slaaOpp(felt.value.trim()); else felt.focus(); };
    start(rot.querySelector('.skann'), function (t) { return slaaOpp(t, true); });
  }
  function paNytt(rot, ventet) {
    skanner(rot, ventet ? { tittel: 'Pakk ' + esc(ventet.nr), tekst: 'Finn hamsteren, og skann merkelappen som henger rundt halsen på den.', ventet: ventet }
      : /^#skann\/pakke/.test(location.hash) ? { tittel: 'Pakk', tekst: (nettopp ? 'Klar for neste. ' : '') + 'Skann merkelappen på hamsteren du skal pakke.' }
      : { tittel: 'Skann merkelappen', tekst: 'Pek kameraet på koden som henger rundt halsen på hamsteren.' });
  }

  // ---------- Fra lappen til det som skal gjøres ----------
  /* f: svaret fra «finn». kode: det som ble skannet eller skrevet, og det samme sendes med når den pakkes. */
  function videre(rot, f, kode, ventet) {
    if (f.treff === 'lenke') {
      if (!ventet && !/^#skann\/pakke/.test(location.hash)) { stopp(); V.ga('ordre', f.nr); return; }
      var e = new Error('Dette er ikke merkelappen. Skann den som henger rundt halsen.'); throw e;
    }
    var min = skjerm;
    return V.api('ordre', { id: f.id }).then(function (o) {
      if (min !== skjerm) return;
      if (ventet && f.id !== ventet.id) return feilLapp(rot, ventet, o);
      var nei = hvorforIkke(o, f); if (nei) return stoppskilt(rot, nei, o, ventet);
      return o.steg === 'pakke' ? pakk(rot, o, kode) : ferdig(rot, o, kode);
    });
  }
  /* [overskrift, hva man gjør, side, knapp] når lappen ikke kan brukes til noe nå. */
  function hvorforIkke(o, f) {
    var s = o.steg, hekler = V.meg.rolle === 'hekler', ark = !hekler && 'utskrift/' + encodeURIComponent('ark/' + o.id);
    if (f.gammel && (s === 'sende' || s === 'sendt')) return ['Dette er en gammel merkelapp', 'Den ble byttet ut med en ny før ' + o.nr + ' ble pakket. Ta den av hamsteren, og kast den.'];
    if (s === 'avbestilt') return ['Denne er avbestilt', hekler ? 'Ikke lag mer på den. Lever hamsteren til den som ga deg arket.' : 'Den skal ikke sendes. Ta av merkelappen, og legg hamsteren på hylla.'];
    if (s === 'sendt') return ['Denne er alt sendt', 'Sitter merkelappen på feil hamster? Se etter om to er byttet om.'];
    if (s === 'sende') return ['Denne er alt pakket', hekler ? 'Du trenger ikke gjøre noe.' : 'Den venter bare på å bli sendt.', hekler ? '' : 'idag/sende', 'Gå til «Send»'];
    if (s === 'venter_betaling') return ['Denne er ikke betalt ennå', 'Vent med den.'];
    if (o.vent) return ['Denne står på vent', o.vent];
    if (f.gammel) return ['Merkelappen gjelder ikke lenger', 'Noe er endret etter at den ble skrevet ut. ' + (hekler ? 'Spør den som ga deg arket, om et nytt.' : o.arkGammelt ? 'Skriv ut et nytt ark, og bytt merkelappen.' : 'Det er skrevet ut et nytt ark. Finn det, og bytt merkelappen.'), o.arkGammelt && ark, 'Skriv ut nytt ark'];
    if (s === 'sjekk' && f.treff !== 'lapp') return [o.arkGammelt ? 'Arket gjelder ikke lenger' : 'Arket er ikke skrevet ut ennå', hekler ? 'Spør den som ga deg arket.' : 'Skriv ut arket, og bruk merkelappen på det.', ark, 'Skriv ut arket'];
    if (s === 'pakke' && hekler) return ['Denne er ferdig laget', 'La merkelappen henge på, og lever hamsteren til den som pakker.'];
    if (s === 'pakke' && !o.harAdresse) return ['Vent med å pakke denne', 'Hamsteren er ferdig, men vi mangler adressen. Den kommer frem under «I dag» når mottakeren har svart.'];
    return null;
  }
  /* Én overskrift, det man gjør, og knappene. knapper: [[tekst, gjør eller lenke, gul], …] */
  function side(rot, html, knapper) {
    var min = ++skjerm; stopp();
    rot.innerHTML = '<div class="skann">' + html.replace('%knapper%', '<div class="knapper">' + knapper.filter(Boolean).map(function (k, i) {
      var klasse = 'knapp' + (k[2] ? ' knapp-hoved' : '');
      return typeof k[1] === 'string' ? '<a class="' + klasse + '" href="#' + k[1] + '">' + k[0] + '</a>' : '<button type="button" class="' + klasse + '" data-k="' + i + '">' + k[0] + '</button>';
    }).join('') + '</div>') + '</div>';
    knytt(rot, knapper); window.scrollTo(0, 0);
    var h = rot.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
    return min;
  }
  function knytt(rot, knapper) {
    knapper.filter(Boolean).forEach(function (k, i) {
      var b = rot.querySelector('[data-k="' + i + '"]'); if (!b) return;
      b.onclick = function () { var r = k[1](); if (r && r.then) { b.disabled = true; r.catch(function (e) { b.disabled = false; V.siFeil(e); }); } };
    });
  }
  function apne(o) { return 'ordre/' + encodeURIComponent(o.nr); }
  function hvem(o) { return esc(o.nr) + ', ' + esc(o.hamster.navn) + (o.mottaker ? ' til ' + esc(o.mottaker) : ''); }
  function stoppskilt(rot, nei, o, ventet) {
    side(rot, '<div class="lapp stoppskilt" role="alert"><h1>' + nei[0] + '</h1><p>' + hvem(o) + '.</p><p>' + esc(nei[1]) + '</p>%knapper%</div>',
      [nei[2] ? [nei[3], nei[2], true] : null, ['Skann en annen', function () { paNytt(rot, ventet && ventet.id !== o.id ? ventet : null); }, !nei[2]], ['Åpne bestillingen', apne(o)]]);
  }
  function feilLapp(rot, ventet, o) {
    side(rot, '<div class="lapp stoppskilt" role="alert"><h1>Stopp. Feil merkelapp</h1><p>Denne merkelappen hører til <b>' + esc(o.nr) + '</b>. Du skal pakke <b>' + esc(ventet.nr) + '</b>.</p><p>Legg hamsteren til side. Finn den med ' + esc(ventet.nr) + ' på merkelappen, og skann den.</p>%knapper%</div>',
      [['Skann en gang til', function () { paNytt(rot, ventet); }, true], ['Pakk ' + esc(o.nr) + ' i stedet', 'skann/' + encodeURIComponent('pakke/' + o.nr)]]);
  }

  // ---------- De to spørsmålene ----------
  /* Spør, sender svaret og går videre til riktig(svar) når alt stemmer. pakkes: andre svar å velge mellom, og en annen hjelp når det ikke stemmer. */
  function spor(rot, o, pakkes, riktig) {
    var min = ++skjerm; stopp();
    rot.innerHTML = '<div class="skann"><p class="venter" role="status">Henter …</p></div>';
    return V.api('lapp', { id: o.id, pakke: pakkes }).then(function (r) {
      if (min !== skjerm) return;
      if (!r.lapp.valg) return V.oppdater();            // noe er endret mens man skannet
      rot.innerHTML = '<div class="skann"><p class="skann-hva">' + (pakkes ? 'Pakker ' : '') + esc(o.nr) + (o.prove ? ' <span class="prove">Prøve</span>' : '') + '</p><div class="lapp skann-spor"></div></div>';
      var boks = rot.querySelector('.skann-spor');
      Merkelapp.spor(boks, r.lapp).then(function send(svar) {
        if (min !== skjerm) return;
        return V.api('lapp_svar', { id: o.id, svar: svar, pakke: pakkes }).then(function (s) {
          if (min !== skjerm) return;
          return s.stemmer ? riktig(svar, s) : stemmerIkke(rot, boks, o, r.lapp, svar, s.galt, pakkes, riktig);
        }).catch(function (e) {
          if (min !== skjerm) return; V.siFeil(e);
          boks.innerHTML = '<h1>Svaret kom ikke frem</h1><p>' + esc(e.message) + '</p><div class="knapper"><button type="button" class="knapp knapp-hoved" data-k="0">Send svaret på nytt</button></div>';
          knytt(boks, [['', function () { return send(svar); }]]);
        });
      });
    });
  }
  function stemmerIkke(rot, boks, o, lapp, svar, galt, pakkes, riktig) {
    var hekler = V.meg.rolle === 'hekler', knapper = [['Sjekk en gang til', function () { return spor(rot, o, pakkes, riktig); }], pakkes ? ['Den må lages om', function () {
      return V.api('steg', { ids: [o.id], steg: 'hekle', angre: true }).then(function () { V.si(o.nr + ' er tilbake på «Lages». Skann merkelappen på nytt når hamsteren er rettet.'); V.ga('idag'); });
    }] : null];
    Merkelapp.stopp(boks, lapp, svar, galt, (pakkes ? ['<b>Ikke pakk denne.</b>'] : []).concat(['Har du flere hamstere foran deg, kan merkelappene være byttet om. Finn den som hører til denne, og sjekk den.'], galt.indexOf('ord') >= 0 ? ['Står det feil på magen, må ordene sys på nytt.'] : [], hekler ? ['Er du i tvil, spør den som ga deg arket.'] : []),
      '<button type="button" class="knapp knapp-hoved" data-k="0">Sjekk en gang til</button>' + (pakkes ? '<button type="button" class="knapp" data-k="1">Den må lages om</button>' : '') + '<a class="knapp" href="#' + apne(o) + '">Åpne bestillingen</a>');
    knytt(boks, knapper);
  }

  // ---------- Hamsteren er laget ----------
  function ferdig(rot, o, kode) {
    return spor(rot, o, false, function () {
      nettopp = kode; var hekler = V.meg.rolle === 'hekler', kan = !hekler && o.harAdresse;
      side(rot, '<div class="lapp ml-ok skann-ok" role="status"><h1>Alt stemmer</h1><p><b>' + esc(o.nr) + ' er ferdig laget.</b> La merkelappen henge på.' + (hekler ? ' Lever hamsteren og arket til den som pakker.' : o.harAdresse ? '' : ' Vi mangler adressen, så vent med å pakke den.') + '</p>%knapper%</div>',
        [kan ? ['Pakk den nå', 'skann/' + encodeURIComponent('pakke/' + o.nr), true] : null, ['Skann en til', function () { paNytt(rot); }, !kan], ['Til «I dag»', 'idag'], ['Angre, den er ikke ferdig', function () {
          return V.api('lapp_svar', { id: o.id, angre: true }).then(function () { nettopp = ''; V.si('Angret. ' + o.nr + ' er ikke ferdig likevel.'); V.ga('idag'); });
        }]]);
    });
  }

  // ---------- Pakke ----------
  function pakk(rot, o, kode) {
    return spor(rot, o, true, function (svar) { sett = { id: o.id, rev: o.rev, svar: svar, kode: kode, tid: Date.now() }; return adresselapp(rot, o); });
  }
  /* Hamsteren stemmer. Nå er det adresselappen: nummeret på den skrives av, så den ikke kommer på feil eske. */
  function adresselapp(rot, o) {
    var ut = 'utskrift/' + encodeURIComponent('adresse/' + o.id), posten = false, flere = false, bilde = (o.laget && o.laget.bilde) || o.hamster.bilde;
    var min = side(rot, '<div class="side-hode"><div><h1>Nå adresselappen</h1><p class="stemmer">Hamsteren og merkelappen hører sammen</p></div></div><div class="lapp skann-pakk">' +
      '<div class="skann-denne">' + (bilde ? '<img src="' + esc(bilde) + '" alt="" width="64" height="80">' : '') + '<p><b>' + esc(o.nr) + '</b><br>' + esc(o.hamster.navn) + '<br>' + (o.brodering ? '«' + esc(o.brodering) + '»' : 'Uten ord på magen') + '</p></div>' +
      (o.meldt ? '<p class="feil">Hilsenen er meldt av den som fikk den. Se på den før pakken sendes.</p>' : '') + V.notat(o) + '<ol class="lp-steg"></ol><form novalidate></form></div>', []);
    var liste = rot.querySelector('.lp-steg'), form = rot.querySelector('.skann-pakk form');
    function tegn() {
      var klar = o.skrevetUt || posten;
      liste.innerHTML = '<li><b>Legg hamsteren i esken</b><br>Merkelappen skal henge på.</li>' + (posten && flere ? '<li><b>Se på lappen som sitter på esken</b><br>Flere pakker skal til det samme postnummeret.</li><li><b>Skriv av postnummeret og navnet</b><br>Fornavnet er nok, hvis det bare passer på én.</li>'
        : klar ? '<li><b>' + (posten ? 'Lim på lappen fra Posten' : 'Finn adresselappen, og lim den på') + '</b><br>Den skal være til ' + esc(o.mottaker) + ', ' + esc(o.sted) + '.</li><li><b>Skriv av ' + (posten ? 'postnummeret' : 'nummeret') + ' på lappen</b><br>' + (posten ? 'De fire sifrene i adressen.' : 'Det står nederst til høyre. Skriv det du ser på lappen på esken.') + '</li>'
        : '<li><b>Skriv ut adresselappen</b><br>' + (o.adresselappGammel ? '<span class="haster">Navnet eller adressen er endret. Kast den gamle lappen.</span>' : 'Den til ' + esc(o.nr) + ' er ikke skrevet ut ennå.') + ' Du kan gjøre det her eller på en PC. Siden går videre når den er skrevet ut.</li>');
      form.innerHTML = (klar ? '<div class="felt"><label for="aNr">' + (posten ? 'Postnummeret på lappen' : 'Nummeret på adresselappen') + '</label><input id="aNr" inputmode="numeric" autocomplete="off" maxlength="12"><p class="feil" id="aFeil" role="alert" hidden></p></div>' : '') +
        (posten && flere ? '<div class="felt"><label for="aNavn">Navnet på lappen</label><input id="aNavn" autocomplete="off" autocapitalize="words" maxlength="80"><p class="feil" id="aNavnFeil" role="alert" hidden></p></div>' : '') +
        '<div class="knapper">' + (klar ? '<button type="submit" class="knapp knapp-hoved">Ferdig pakket</button>' : V.kan('utskrift') ? '<a class="knapp knapp-hoved" href="#' + ut + '">Skriv ut adresselappen</a>' : '') + '</div><p class="skann-ellers">' + (posten ? '<button type="button" class="lenke" data-posten>Bruk vår egen adresselapp</button>' : '<button type="button" class="lenke" data-posten>Jeg bruker en lapp fra Posten</button>') + (o.skrevetUt && !posten ? ' <a href="#' + ut + '">Skriv ut lappen på nytt</a>' : '') + '</p>';
      form.querySelector('[data-posten]').onclick = function () { posten = !posten; flere = false; tegn(); var f = form.querySelector('#aNr'); if (f) f.focus(); };
    }
    tegn();
    /* Lappen skrives gjerne ut på en PC mens man står her med mobilen. */
    (function folg() {
      if (min !== skjerm || o.skrevetUt) return;
      setTimeout(function () {
        if (min !== skjerm || o.skrevetUt) return; if (document.hidden) return folg();
        V.api('ordre', { id: o.id }).then(function (ny) {
          if (min !== skjerm) return; if (ny.rev !== o.rev || ny.steg !== 'pakke') return V.oppdater();
          if (ny.skrevetUt) { o.skrevetUt = ny.skrevetUt; o.adresselappGammel = false; if (!posten) tegn(); }
          folg();
        }, folg);
      }, 3000);
    })();
    form.onsubmit = function (e) {
      e.preventDefault();
      var felt = form.querySelector('#aNr'), navn = form.querySelector('#aNavn'), b = form.querySelector('[type=submit]'), nr = felt.value.trim();
      var si = function (t, hvor) { hvor = hvor || felt; var p = form.querySelector('#' + hvor.id + 'Feil') || form.querySelector('#aFeil'); p.textContent = t; p.hidden = false; hvor.setAttribute('aria-invalid', 'true'); hvor.select(); };
      if (!nr) return si(posten ? 'Skriv postnummeret som står på lappen.' : 'Skriv nummeret som står på adresselappen.');
      if (navn && !navn.value.trim()) return si('Skriv navnet som står på lappen.', navn);
      [].forEach.call(form.querySelectorAll('.feil'), function (p) { p.hidden = true; }); [].forEach.call(form.querySelectorAll('input'), function (i) { i.removeAttribute('aria-invalid'); }); b.disabled = true;
      var data = { ids: [o.id], steg: 'pakke', rev: V.rev([o]), lapp: sett.kode, svar: sett.svar }; data[posten ? 'postnr' : 'adresselapp'] = nr; if (navn) data.navn = navn.value;
      V.api('steg', data).then(function () { return V.api('idag'); }).then(function (d) {
        var igjen = d.ordrer.filter(function (x) { return x.steg === 'pakke' && !x.vent && x.harAdresse; }).length;
        nettopp = sett.kode; sett = null;
        if (min === skjerm) { if (!igjen) V.ga('idag', 'sende'); else if (location.hash === '#skann/pakke') paNytt(rot); else V.ga('skann', 'pakke'); }
        V.si(o.nr + ' er pakket.' + (igjen ? ' ' + igjen + ' igjen.' : ' Det var den siste.'), { angre: function () { V.api('steg', { ids: [o.id], steg: 'pakke', angre: true }).then(function () { nettopp = ''; V.si('Angret. ' + o.nr + ' skal pakkes.'); V.friskOpp(); }).catch(V.siFeil); } });
      }).catch(function (err) {
        if (min !== skjerm) return V.siFeil(err); b.disabled = false;
        if (err.felt === 'adresselapp') return si(err.message);
        if (err.felt === 'navn' && navn) return si(err.message, navn);
        if (err.felt === 'navn') { flere = true; tegn(); form.querySelector('#aNr').value = nr; form.querySelector('#aNavn').focus(); return; }      // flere skal til det samme postnummeret. Navnet på skjermen tas bort, så det leses av lappen
        V.siFeil(err); if (V.utdatert(err)) { sett = null; V.oppdater(); }      // noe er endret imens. Vis det som gjelder nå
      });
    };
  }

  V.side('skann', { tittel: 'Skann', meny: 'Skann', tegn: function (rot, param) {
    if (param && V.meg.rolle === 'hekler') return V.ga('skann');
    var pakke = /^pakke(\/|$)/.test(param), nr = pakke && param.slice(6), min = ++skjerm; stopp();
    if (!nr) { if (!pakke) nettopp = ''; return paNytt(rot); }
    return V.api('ordre', { id: nr }).then(function (o) {
      if (min !== skjerm) return; nettopp = '';
      var nei = hvorforIkke(o, { treff: 'nummer' }); if (nei) return stoppskilt(rot, nei, o);
      if (sett && sett.id === o.id && sett.rev === o.rev && Date.now() - sett.tid < 9e5 && o.steg === 'pakke') return adresselapp(rot, o);      // tilbake fra skriveren
      sett = null; paNytt(rot, o);
    });
  }, forlat: function () { stopp(); skjerm++; nettopp = ''; } });
  document.addEventListener('visibilitychange', function () {       // kameraet skal ikke stå på når ingen ser
    var rot = document.querySelector('.skann'); if (!rot || !V.meg) return;
    if (document.hidden) { if (strom) { stopp(); rot.dataset.pause = '1'; } } else if (rot.dataset.pause) { delete rot.dataset.pause; V.oppdater(); }
  });
})();
