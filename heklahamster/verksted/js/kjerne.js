/* Verkstedet – kjernen: innlogging, veien mellom sidene, kall til API-et og små hjelpere.
   Hver side ligger i sin egen fil og melder seg med V.side(...). Se docs/backend.md for hva API-et kan. */
'use strict';
(function () {
  var V = window.V = {}, $ = function (id) { return document.getElementById(id); };
  V.sider = {}; V.rekkefolge = []; V.meg = null;

  // ---------- Små hjelpere ----------
  V.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var dag = function (d) { return d instanceof Date ? d : new Date(/^\d{4}-\d\d-\d\d$/.test(d) ? d + 'T12:00:00' : d); };
  V.dato = function (d, valg) { return d ? dag(d).toLocaleDateString('nb-NO', valg || { weekday: 'short', day: 'numeric', month: 'short' }).replace('.,', '') : ''; };
  V.tid = function (d) { return d ? dag(d).toLocaleString('nb-NO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; };
  V.kr = function (n) { return Number(n || 0).toLocaleString('nb-NO') + ' kr'; };
  V.flertall = function (n, en, flere) { return n + ' ' + (n === 1 ? en : flere); };
  V.tegn = Merkelapp.tegn; V.rutetekst = Merkelapp.ruter;      // se merkelapp.js
  /* Kopierer tekst, og sier fra på knappen. */
  V.kopier = function (tekst, knapp) {
    var reserve = function () { var t = document.createElement('textarea'), vert = document.querySelector('dialog[open]') || document.body; t.value = tekst; t.className = 'kun-lest'; vert.appendChild(t); t.select(); var ok = document.execCommand('copy'); t.remove(); if (!ok) throw feil('kopier', 'Fikk ikke kopiert. Hold fingeren på teksten og velg Kopier.'); };
    return (navigator.clipboard ? navigator.clipboard.writeText(tekst).catch(reserve) : Promise.resolve().then(reserve)).then(function () {
      if (!knapp) return V.si('Kopiert');
      var for_ = knapp.hhFor || (knapp.hhFor = knapp.innerHTML); knapp.textContent = 'Kopiert'; if (knapp.focus) knapp.focus({ preventScroll: true });
      setTimeout(function () { knapp.innerHTML = for_; }, 2000);
    }).catch(V.siFeil);
  };
  /* Hva knappen gjelder, for dem som får siden lest opp. Uten dette heter alle knappene i en bunke det samme. */
  V.hvem = function (tekst) { return ' <span class="kun-lest">' + V.esc(tekst) + '</span>'; };

  // ---------- Stegene og fristen, sagt med vanlige ord ----------
  /* kort: på målebåndet og klippekortet. hva: det man gjør, i én setning. gjort: når det er unna. */
  V.stegrekke = ['sjekk', 'hekle', 'pakke', 'sende'];
  V.steg = {
    sjekk: { kort: 'Gjør klar', skal: 'Skal gjøres klar', gjort: 'Gjort klar', hva: 'Les ordene. Er de riktige, skriver du ut arket og gir det til den som skal hekle.' },
    hekle: { kort: 'Lages', skal: 'Lages nå', gjort: 'Laget', hva: 'Arket er hos den som hekler. Når hamsteren er ferdig, skannes merkelappen, og da går den videre av seg selv.' },
    pakke: { kort: 'Pakk', skal: 'Skal pakkes', gjort: 'Pakket', hva: 'Skann merkelappen på hamsteren. Siden sier hva du gjør.' },
    sende: { kort: 'Send', skal: 'Skal sendes', knapp: 'Sendt', gjort: 'Sendt', hva: 'Lever pakken på posten. Skriv nummeret fra kvitteringen, og trykk «Sendt».' },
    sendt: { skal: 'Sendt' }, avbestilt: { skal: 'Avbestilt' }, venter_betaling: { skal: 'Ikke betalt ennå' }
  };
  /* Når bestillingen skal være sendt: { tekst, haster }. */
  V.frist = function (o) {
    var d = o.dagerIgjen;
    if (!o.frist) return { tekst: o.harAdresse === false ? 'Fristen begynner når vi har adressen' : 'Ingen frist', haster: false };
    return { tekst: d < 0 ? V.flertall(-d, 'dag', 'dager') + ' over fristen' : d === 0 ? 'Sendes i dag' : d === 1 ? 'Sendes i morgen' : 'Sendes senest ' + V.dato(o.frist), haster: d <= 1 };
  };

  // ---------- API ----------
  /* Alle feil har .kode, .felt og en melding som kan vises rett til den som jobber. */
  function feil(kode, melding, felt, status) { var e = new Error(melding); e.kode = kode; e.felt = felt || ''; e.status = status || 0; return e; }
  V.kall = function (vei, data) {
    return fetch('/api/' + vei, { method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined, credentials: 'same-origin', cache: 'no-store', headers: data ? { 'content-type': 'application/json', 'x-hh': '1' } : {}, signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined })
      .catch(function () { throw feil('nett', 'Får ikke kontakt. Sjekk nettet og prøv igjen.'); })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) {
        if (r.ok && j) return j;
        var f = (j || {}).feil || {};
        throw feil(f.kode || 'server', f.melding || 'Noe gikk galt. Prøv igjen.', f.felt, r.status);
      }); });
  };
  /* V.api('steg', {ids: [...], steg: 'hekle'}). Er økta gått ut, vises innloggingen, og siden kommer tilbake etterpå. */
  V.api = function (handling, data) {
    return V.kall('verksted/' + handling, data || {}).catch(function (e) { if (e.status === 401) V.loggInn(); throw e; });
  };
  /* Stempelet på bestillingene slik de vises her. Er en av dem endret i mellomtiden, svarer API-et «endret», og den må ses over på nytt. */
  V.rev = function (ordrer) { var r = {}; ordrer.forEach(function (o) { if (o) r[o.id] = o.rev; }); return r; };
  /* Feil som betyr at skjermen viser noe gammelt. Da hentes siden på nytt. */
  V.utdatert = function (e) { return /^(endret|rekkefolge|avbestilt|sendt|vent|opptatt|finnes_ikke|ikke_betalt|meldt)$/.test(e.kode); };
  /* Bilde fra kamera eller filer → krympet til maks `kant` piksler, uten sted og annen skjult informasjon → lagret. Gir {path, bilde}. */
  /* QR-leseren hentes første gang den trengs. */
  V.qrLeser = function () {
    return window.jsQR ? Promise.resolve() : new Promise(function (ok, nei) {
      var s = document.createElement('script'); s.src = '../js/vendor/jsqr.js'; s.onload = ok; s.onerror = function () { s.remove(); nei(new Error('Fikk ikke hentet QR-leseren. Sjekk nettet, eller skriv nummeret i stedet.')); }; document.head.appendChild(s);
    });
  };
  function lesKode(c) { try { return (window.jsQR(c.getContext('2d').getImageData(0, 0, c.width, c.height).data, c.width, c.height) || {}).data || ''; } catch (e) { return ''; } }
  /* Det man gjør med en hamster som går på hylla, så den er til å kjenne igjen. */
  V.tilHylla = function (nr) { return 'Ta av merkelappen, og adresselappen hvis den er pakket. Fest en lapp med tallet ' + nr + ' på hamsteren.'; };
  /* En lukket eske ser klar ut der den ligger. Er noe endret etterpå, må den som står med bunken, få vite det. */
  V.esken = function (o) { return o.vent && o.gjort.pakke ? 'Den er alt pakket. Ta esken ut av bunken.' : o.apnes ? 'Den har vært pakket. Ta esken ut av bunken, og åpne den.' : ''; };
  V.lagreBilde = function (fil, kant) {
    return createImageBitmap(fil, { imageOrientation: 'from-image' }).catch(function () { throw feil('filtype', 'Dette bildet klarte vi ikke å åpne. Prøv et vanlig bilde (JPG eller PNG).'); }).then(function (b) {
      var m = Math.min(1, (kant || 1600) / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * m); c.height = Math.round(b.height * m);
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
      return V.qrLeser().then(function () { return lesKode(c); }, function () { return ''; }).then(function (kode) { if (kode) throw feil('kode', 'Koden på merkelappen er med på bildet, og den åpner hilsenen. Snu merkelappen, og ta et nytt bilde.'); return c; });
    }).then(function (c) {
      return new Promise(function (ok) { c.toBlob(function (webp) { if (webp && webp.type === 'image/webp') ok(webp); else c.toBlob(ok, fil.type === 'image/png' ? 'image/png' : 'image/jpeg', .86); }, 'image/webp', .86); });
    }).then(function (blob) {
      return V.api('bilde', { mime: blob.type }).then(function (p) {
        return fetch(p.url, { method: 'PUT', body: blob, headers: { 'content-type': blob.type } }).catch(function () { return { ok: false }; }).then(function (r) {
          if (!r.ok) throw feil('opplasting', 'Bildet kom ikke frem. Prøv en gang til.');
          return { path: p.path, bilde: p.bilde };
        });
      });
    });
  };

  // ---------- Beskjed nederst, gjerne med «Angre» ----------
  var beskjedTid = null;
  V.si = function (tekst, valg) {
    var el = $('beskjed'); clearTimeout(beskjedTid);
    el.innerHTML = '<span>' + V.esc(tekst) + '</span>' + (valg && valg.angre ? '<button type="button">Angre</button>' : '');
    el.className = 'beskjed' + (valg && valg.feil ? ' er-feil' : ''); el.hidden = false;
    var b = el.querySelector('button'); if (b) b.onclick = function () { el.hidden = true; valg.angre(); };
    beskjedTid = setTimeout(function () { el.hidden = true; }, valg && (valg.angre || valg.feil) ? 8000 : 3500);
  };
  /* Bare feil vi har skrevet selv, er til å forstå for den som jobber her. */
  V.siFeil = function (e) { if (e.status !== 401) V.si(e.name === 'Error' && e.message ? e.message : 'Noe gikk galt. Last siden på nytt, og prøv igjen.', { feil: true }); };

  /* Spørsmål i en egen boks. felt: [{navn, ledetekst, type, verdi, hjelp, valg: [[verdi, tekst]]}]. Gir null hvis man angrer.
     utfor(verdier) kan gi et løfte: boksen står til det er ferdig, og viser feilen ved riktig felt hvis noe er galt. */
  var boksNr = 0;
  V.sporr = function (o) {
    return new Promise(function (ok) {
      var d = document.createElement('dialog'), svar = null, n = 'boks' + (++boksNr); d.className = 'boks';
      d.setAttribute('aria-labelledby', n + 't'); if (o.tekst || o.html) d.setAttribute('aria-describedby', n + 'b');
      d.innerHTML = '<form method="dialog" novalidate><h2 id="' + n + 't">' + V.esc(o.tittel) + '</h2>' + (o.tekst ? '<p id="' + n + 'b">' + V.esc(o.tekst) + '</p>' : '') + (o.html ? '<div class="boks-inni"' + (o.tekst ? '' : ' id="' + n + 'b"') + '>' + o.html + '</div>' : '') +
        (o.felt || []).map(function (f) {
          var id = 'sp_' + f.navn, a = ' id="' + id + '" name="' + f.navn + '" aria-describedby="' + (f.hjelp ? id + '_h ' : '') + id + '_f"' + (f.maks ? ' maxlength="' + f.maks + '"' : '') + (f.modus ? ' inputmode="' + f.modus + '"' : '') + ' autocomplete="off"';
          return '<div class="felt"><label for="' + id + '">' + V.esc(f.ledetekst) + '</label>' +
            (f.type === 'tekst' ? '<textarea rows="' + (f.rader || 3) + '"' + a + '>' + V.esc(f.verdi) + '</textarea>'
              : f.valg ? '<select' + a + '>' + f.valg.map(function (v) { return '<option value="' + V.esc(v[0]) + '"' + (v[0] === f.verdi ? ' selected' : '') + '>' + V.esc(v[1]) + '</option>'; }).join('') + '</select>'
              : '<input type="' + (f.type || 'text') + '"' + a + ' value="' + V.esc(f.verdi) + '">') +
            (f.hjelp ? '<p class="hjelp" id="' + id + '_h">' + V.esc(f.hjelp) + '</p>' : '') + '<p class="feil" id="' + id + '_f" role="alert" hidden></p></div>';
        }).join('') + '<p class="feil" data-feil role="alert" hidden></p>' +
        '<div class="boks-knapper"><button type="button" class="knapp" data-nei>' + V.esc(o.nei || 'Avbryt') + '</button><button type="submit" class="knapp knapp-hoved' + (o.farlig ? ' knapp-farlig' : '') + '">' + V.esc(o.ja || 'Lagre') + '</button></div></form>';
      document.body.appendChild(d);
      var form = d.querySelector('form'), hoved = d.querySelector('[type=submit]'), nei = d.querySelector('[data-nei]');
      nei.onclick = function () { d.close(); };
      d.addEventListener('close', function () { d.remove(); ok(svar); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = {}; [].forEach.call(form.elements, function (el) { if (el.name) v[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
        [].forEach.call(form.querySelectorAll('.feil'), function (p) { p.hidden = true; });
        [].forEach.call(form.querySelectorAll('[aria-invalid]'), function (el) { el.removeAttribute('aria-invalid'); });
        hoved.disabled = true;
        Promise.resolve().then(function () { return o.utfor ? o.utfor(v) : v; }).then(function (r) { svar = r === undefined ? v : r; d.close(); }, function (err) {
          if (V.utdatert(err)) { d.close(); V.siFeil(err); return V.oppdater(); }      // det man svarte på, gjelder ikke lenger
          hoved.disabled = false;
          if (err.status === 401) return;            // innloggingen ligger oppå. Etterpå er det bare å trykke en gang til
          var inn = err.felt && form.elements[err.felt], p = inn ? inn.closest('.felt').querySelector('.feil') : form.querySelector('[data-feil]');
          p.textContent = err.message; p.hidden = false; if (inn) { inn.setAttribute('aria-invalid', 'true'); inn.focus(); }
        });
      });
      d.showModal();
      (form.querySelector('input,textarea,select') || (o.farlig ? nei : hoved)).focus();
    });
  };

  /* Et sporingsnummer som ser rart ut, spør vi om. Kanskje er det riktig likevel. Et mobilnummer er kortere enn et sporingsnummer. */
  V.sporStemmer = function (numre) {
    var rart = numre.map(function (n) { return String(n || '').replace(/[^A-Za-z0-9]/g, ''); }).filter(function (n) { return n && (n.length < 9 || !/\d{6}/.test(n)); })[0];
    return !rart ? Promise.resolve(true) : V.sporr({ tittel: 'Stemmer sporingsnummeret?', tekst: '«' + rart + '» ser ikke ut som et sporingsnummer. Det står på kvitteringen fra posten.', ja: 'Ja, det stemmer', nei: 'Rett det' });
  };
  V.sammeSpor = function (r) { return r.sammeSpor && r.sammeSpor.length ? ' Men ' + r.sammeSpor[0] + ' har det samme sporingsnummeret. Se over det.' : ''; };

  // ---------- Sider ----------
  /* V.side('idag', { tittel: 'I dag', meny: 'I dag', roller: ['eier', 'verksted', 'hekler'], tegn: function (rot, param) {…}, forlat: function () {…} })
     Adressen er #navn eller #navn/param. tegn() kan gi et løfte. Meny utelates for sider som ikke skal stå i menyen.
     under: menypunktet siden hører til. frisk: true henter siden på nytt når fanen kommer frem igjen. */
  V.side = function (navn, s) { V.sider[navn] = s; V.rekkefolge.push(navn); };
  V.ga = function (navn, param) { frem = Date.now(); location.hash = navn + (param ? '/' + encodeURIComponent(param) : ''); };
  V.kan = function (navn) { var s = V.sider[navn]; return !!s && !!V.meg && (!s.roller || s.roller.indexOf(V.meg.rolle) >= 0); };
  var naa = null, nr = 0, tegnet = 0, flate = null, frem = 0, her = null, rull = {}, ventet = false;
  V.oppdater = function () { return vis(true); };
  /* Sider med frisk: true hentes på nytt når fanen kommer frem igjen, og hvert minutt når ingen rører dem. Da viser en skjerm som
     står fremme i verkstedet, det som er riktig nå. Aldri mens noen holder på med å skrive eller svare. */
  function friskOpp() {
    var a = document.activeElement;
    if (document.hidden || !V.meg || !naa || !V.sider[naa].frisk || Date.now() - tegnet < 5000 || document.querySelector('dialog[open]') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox')) return;
    return vis(true);
  }
  V.friskOpp = function () { tegnet = 0; return friskOpp(); };      // når noe er gjort fra en side man har gått fra
  document.addEventListener('visibilitychange', friskOpp);
  window.addEventListener('focus', friskOpp);
  var rort = 0; ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach(function (t) { document.addEventListener(t, function () { rort = Date.now(); }, { capture: true, passive: true }); });
  setInterval(function () { if (Date.now() - rort > 60000) friskOpp(); }, 60000);
  /* Går man tilbake, er lista der man forlot den. */
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href^="#"]')) frem = Date.now(); }, true);

  function vis(stille, tilbake) {
    var h = location.hash.replace(/^#/, ''), i = h.indexOf('/'), navn = i < 0 ? h : h.slice(0, i), param = i < 0 ? '' : h.slice(i + 1);
    try { param = decodeURIComponent(param); } catch (e) { param = ''; }
    if (/^inviter=/.test(h)) return V.bliMed(h.slice(8));
    if (!V.meg) return V.loggInn();
    if (!V.kan(navn)) { navn = V.rekkefolge.filter(V.kan)[0]; param = ''; }
    var s = V.sider[navn], min = ++nr;
    if (naa && naa !== navn && V.sider[naa].forlat) V.sider[naa].forlat();
    var byttet = naa !== navn; naa = navn; tegnet = Date.now();
    document.body.dataset.side = navn; if (!stille) document.title = s.tittel + ' – Verkstedet';
    [].forEach.call(document.querySelectorAll('#meny a'), function (a) { if (a.dataset.side === (s.under || navn)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if ($('merKnapp')) $('merKnapp').classList.toggle('er-her', !!document.querySelector('#merListe [aria-current]'));
    /* Hver side man går til, får sin egen flate. Kommer et svar sent, tegnes det på flaten man har gått fra, og ikke over den man ser på. */
    if (!stille || !flate || !flate.isConnected) {
      if (her !== null) rull[her] = window.scrollY;
      her = location.hash;
      [].forEach.call(document.querySelectorAll('dialog[open]:not(.boks-inn)'), function (d) { d.close(); });      // et spørsmål hører til siden det ble stilt på
      flate = document.createElement('div'); flate.innerHTML = '<p class="venter">Henter …</p>';
      $('innhold').replaceChildren(flate); window.scrollTo(0, 0);
    }
    var rot = flate;
    return Promise.resolve().then(function () { return s.tegn(rot, param); }).then(function () {
      if (min !== nr || stille) return;
      if (tilbake && rull[her]) window.scrollTo(0, rull[her]);
      if (tilbake && plasser[her] && finnPlassen()) return;
      var a = document.activeElement, t = rot.querySelector('h1');
      if (t && !rot.contains(a) && (byttet || !a || a === document.body)) { t.tabIndex = -1; t.focus({ preventScroll: true }); }
    }, function (e) {
      if (min !== nr) return;
      var tom = !!rot.querySelector('.venter');
      if (e.status === 401) { ventet = ventet || tom; return; }
      if (stille && !tom) return V.siFeil(e);
      rot.innerHTML = '<div class="tomt"><h1>Det stoppet opp</h1><p>' + V.esc(e.message) + '</p><button type="button" class="knapp" id="provIgjen">Prøv igjen</button></div>';
      $('provIgjen').onclick = function () { vis(); };
    });
  }

  // ---------- Plassen sin: fokus skal ikke forsvinne når siden tegnes på nytt ----------
  /* Siden tegnes på nytt når noe er lagret, og knappen man trykket på, er da en ny. Den som bruker tastatur eller skjermleser,
     settes tilbake på den samme knappen, eller på overskriften den sto under hvis den er borte. */
  var plasser = {};
  function merke(el) {
    var inni = $('innhold'), del = el.closest('section, li, form'), over = del && del.closest('section, .idag, .ordre'), h = over && over.querySelector('h1, h2, h3');
    var velg = function (x, hva) { return x.tagName.toLowerCase() + [].map.call(x.attributes, function (a) { return hva.test(a.name) ? '[' + a.name + '="' + CSS.escape(a.value) + '"]' : ''; }).join(''); };
    var eier = el.parentNode.closest('[data-id]'), v = (eier ? velg(eier, /^data-(id|steg)$/) + ' ' : '') + (el.id ? '#' + CSS.escape(el.id) : velg(el, /^(data-.*|name|href|type)$/));
    return { velg: v, nr: Math.max(0, [].indexOf.call(inni.querySelectorAll(v), el)), over: h ? h.textContent : '' };
  }
  function finnPlassen() {
    var a = document.activeElement, inni = $('innhold'), p = plasser[location.hash];
    if (!p || (a && a !== document.body) || document.querySelector('dialog[open]') || !inni.firstChild || inni.querySelector('.venter')) return false;
    var el = inni.querySelectorAll(p.velg)[p.nr];
    if (!el || el.disabled) el = [].filter.call(inni.querySelectorAll('h1, h2, h3'), function (h) { return h.textContent === p.over; })[0] || inni.querySelector('.neste h2') || inni.querySelector('h1');
    if (!el) return false;
    if (/^H\d$/.test(el.tagName)) el.tabIndex = -1;
    el.focus({ preventScroll: true }); return true;
  }
  document.addEventListener('focusin', function (e) { if ($('innhold').contains(e.target) && !/^H\d$/.test(e.target.tagName)) plasser[location.hash] = merke(e.target); });
  /* Trykker man utenfor alt med vilje, skal fokus få være borte. */
  document.addEventListener('focusout', function (e) {
    var el = e.target, sted = location.hash; if (e.relatedTarget) return;
    setTimeout(function () { if (el.isConnected && !el.disabled && document.hasFocus() && document.activeElement === document.body && !document.querySelector('dialog[open]')) delete plasser[sted]; }, 0);
  });
  document.addEventListener('close', function () { setTimeout(finnPlassen, 0); }, true);

  // ---------- Det andre trykket ----------
  /* Trykker man to ganger, har siden ofte tegnet seg på nytt i mellomtiden, og da ligger det neste steget under fingeren.
     Er knappen man traff først, borte, gjelder ikke et nytt trykk på samme sted før man har rukket å se hva som står der. */
  var trykk = null, endret = 0;
  document.addEventListener('click', function (e) {
    if (!e.isTrusted) return;
    var na = performance.now(), b = e.target.closest ? e.target.closest('button, a, label, input') || e.target : e.target, mus = e.detail > 0;
    var borte = trykk && !trykk.el.isConnected, nar = !mus || !trykk || !trykk.mus || Math.hypot(e.clientX - trykk.x, e.clientY - trykk.y) < 48;
    if (borte && nar && b.closest('button, a') && na - trykk.tid < 15000 && (na - endret < 600 || (mus && na - trykk.tid < 1000))) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    trykk = { el: b, x: e.clientX, y: e.clientY, tid: na, mus: mus };
  }, true);
  /* Har man skrevet eller valgt noe siden sist, har man sett siden, og da er det neste trykket ment. */
  document.addEventListener('input', function () { trykk = null; }, true);

  // ---------- Merket fra Netlify ----------
  /* Ligger nederst til høyre når prosjektet står på gratisplanen. Vi skjuler det ikke, men flytter menyen og knappene så ingen havner under (.har-merke i stilarkene). */
  document.addEventListener('DOMContentLoaded', function () {
    var se = function () { document.documentElement.classList.toggle('har-merke', !!$('nl-badge-frame')); };
    se(); new MutationObserver(se).observe(document.body, { childList: true });
  });
  document.addEventListener('DOMContentLoaded', function () {
    new MutationObserver(function () { endret = performance.now(); finnPlassen(); }).observe($('innhold'), { childList: true, subtree: true });
  });

  /* På mobil ligger menyen nederst. Der er det plass til de fire man bruker mest, og resten ligger under «Mer». */
  var FORST = ['idag', 'ordrer', 'skann', 'meldinger'];
  V.tegnMeny = function () {
    var alle = V.rekkefolge.filter(function (n) { return V.sider[n].meny && V.kan(n); });
    var forst = alle.length > 5 ? FORST.filter(function (n) { return alle.indexOf(n) >= 0; }) : alle, resten = alle.filter(function (n) { return forst.indexOf(n) < 0; });
    var punkt = function (n) { return '<a href="#' + n + '" data-side="' + n + '">' + V.esc(V.sider[n].meny) + '<b class="teller" data-teller="' + n + '" hidden></b></a>'; };
    $('meny').innerHTML = forst.map(punkt).join('') + (resten.length ? '<button type="button" class="mer-knapp" id="merKnapp" aria-expanded="false" aria-controls="merListe">Mer</button><div class="mer-liste" id="merListe">' + resten.map(punkt).join('') + '</div>' : '');
    if (resten.length) $('merKnapp').onclick = function () { mer($('merKnapp').getAttribute('aria-expanded') !== 'true'); };
    $('megNavn').textContent = V.meg ? V.meg.navn : '';
  };
  function mer(apen) { var k = $('merKnapp'); if (!k) return; k.setAttribute('aria-expanded', apen); $('merListe').classList.toggle('er-apen', apen); if (apen) $('merListe').querySelector('a').focus({ preventScroll: true }); }
  document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('#merKnapp')) mer(false); });
  document.addEventListener('keydown', function (e) { var k = $('merKnapp'); if (e.key === 'Escape' && k && k.getAttribute('aria-expanded') === 'true') { mer(false); k.focus(); } });
  /* Lite tall ved menypunktet, f.eks. V.teller('meldinger', 3). */
  V.teller = function (navn, n) { var b = document.querySelector('[data-teller="' + navn + '"]'); if (b) { b.hidden = !n; b.textContent = n || ''; } };

  // ---------- Inn og ut ----------
  function dor(html) { document.body.classList.add('er-ute'); $('dor').hidden = false; $('dorInnhold').innerHTML = html; var f = $('dorInnhold').querySelector('input:not([readonly])'); if (f) f.focus(); }
  /* Skanner man en merkelapp med kameraet på mobilen, åpnes lapp.html. Den viser veien til pakkingen for dem som jobber her. */
  function husk(rolle) { try { if (rolle) localStorage.setItem('hh_rolle', rolle); else localStorage.removeItem('hh_rolle'); } catch (e) { /* privat modus */ } }
  function inne(meg) {
    V.meg = meg; husk(meg.rolle); document.body.classList.remove('er-ute'); $('dor').hidden = true; $('dorInnhold').innerHTML = ''; document.body.dataset.rolle = meg.rolle; V.tegnMeny();
    if (/^#inviter=/.test(location.hash)) history.replaceState(null, '', location.pathname);
    vis();
  }
  function skjema(send, vert, ferdig) {
    var f = (vert || $('dorInnhold')).querySelector('form'), p = f.querySelector('.feil'), b = f.querySelector('[type=submit]');
    f.addEventListener('submit', function (e) {
      e.preventDefault(); p.hidden = true; b.disabled = true;
      send(f.elements).then(ferdig || inne, function (err) { b.disabled = false; p.textContent = err.message; p.hidden = false; var i = err.felt && f.elements[err.felt]; if (i) i.focus(); });
    });
  }
  /* Den som er ny, har bare fått koden til nettsidene, og prøver ofte den her. Da må vi si hvor de skal i stedet. */
  var LOGGINN = function (el) {
    var mangler = !/\S@\S/.test(el.epost.value) ? { felt: 'epost', message: 'Skriv e-postadressen din.' + (V.meg ? '' : ' Har du ikke logget inn her før, må du bruke lenken du har fått.') } : !el.passord.value ? { felt: 'passord', message: 'Skriv passordet ditt.' } : null;
    return mangler ? Promise.reject(mangler) : V.kall('inn', { epost: el.epost.value, passord: el.passord.value });
  }, etterpaa = [];
  /* Gjør noe med en gang, eller når den som ble logget ut, er inne igjen. */
  V.naarInne = function (gjor) { if (document.querySelector('.boks-inn')) etterpaa.push(gjor); else gjor(); };
  /* Går økta ut midt i arbeidet, legger innloggingen seg oppå siden. Det man har skrevet, står der fortsatt etterpå. */
  function innIgjen() {
    if (document.querySelector('.boks-inn')) return;
    var d = document.createElement('dialog'), inni = false; d.className = 'boks boks-inn'; d.setAttribute('aria-labelledby', 'innT'); d.setAttribute('aria-describedby', 'innB');
    d.innerHTML = '<form novalidate><h2 id="innT">Logg inn igjen</h2><p id="innB">Du var logget ut. Det du skrev, er her fortsatt.</p><div class="felt"><label for="dEpost">E-post</label><input id="dEpost" name="epost" type="email" autocomplete="username" inputmode="email"></div>' +
      '<div class="felt"><label for="dPass">Passord</label><input id="dPass" name="passord" type="password" autocomplete="current-password"></div><p class="feil" role="alert" hidden></p><div class="boks-knapper"><button class="knapp knapp-hoved" type="submit">Logg inn</button></div></form>';
    document.body.appendChild(d);
    skjema(LOGGINN, d, function (meg) {
      if (V.meg && meg.id !== V.meg.id) return location.reload();        // en annen person skal ikke overta det som står på siden
      inni = true; V.meg = meg; d.close();
    });
    d.addEventListener('close', function () {
      d.remove();
      if (!inni) { if (ventet) { ventet = false; V.meg = null; V.loggInn(); } return; }
      var gjor = etterpaa.splice(0);
      if (ventet) { ventet = false; vis().then(function () { gjor.forEach(function (g) { g(); }); }); }
      else { V.si('Du er inne igjen. Prøv en gang til.'); gjor.forEach(function (g) { g(); }); }
    });
    d.showModal(); $('dEpost').focus();
  }
  V.loggInn = function () {
    if (V.meg) return innIgjen();
    dor('<h1>Verkstedet</h1><form novalidate><label for="dEpost">E-post</label><input id="dEpost" name="epost" type="email" autocomplete="username" inputmode="email"><label for="dPass">Passord</label><input id="dPass" name="passord" type="password" autocomplete="current-password">' +
      '<p class="feil" role="alert" hidden></p><button class="knapp knapp-hoved" type="submit">Logg inn</button></form><p class="hjelp">Første gang? Åpne lenken du har fått. Der lager du passordet ditt. Koden til nettsidene virker ikke her.</p><p class="hjelp">Glemt passordet? En av eierne kan lage en ny lenke til deg under «Folk».</p>');
    skjema(LOGGINN);
  };
  V.bliMed = function (kode) {
    return V.kall('invitasjon', { kode: kode }).then(function (i) {
      dor('<h1>' + (i.nyttPassord ? 'Nytt passord' : 'Velkommen til verkstedet') + '</h1><form novalidate>' +
        (i.nyttPassord ? '' : '<label for="dNavn">Navnet ditt</label><input id="dNavn" name="navn" autocomplete="name" maxlength="60" value="' + V.esc(i.navn) + '">') +
        '<label for="dEpost">E-post</label><input id="dEpost" name="epost" type="email" autocomplete="username" inputmode="email"' + (i.nyttPassord ? ' readonly value="' + V.esc(i.epost) + '"' : '') + '>' +
        '<label for="dPass">Lag et passord</label><input id="dPass" name="passord" type="password" autocomplete="new-password" minlength="10"><p class="hjelp">Minst ti tegn. Tre–fire ord etter hverandre er lett å huske.</p>' +
        '<p class="feil" role="alert" hidden></p><button class="knapp knapp-hoved" type="submit">' + (i.nyttPassord ? 'Lagre og logg inn' : 'Kom i gang') + '</button></form>');
      skjema(function (el) { return V.kall('invitasjon/bruk', { kode: kode, navn: el.navn ? el.navn.value : '', epost: el.epost.value, passord: el.passord.value }); });
    }, function (e) {
      if (!e.status || e.status >= 500) return ikkeNett(e, function () { V.bliMed(kode); });      // lenken er like god når nettet er tilbake
      // Mange lagrer lenken og bruker den hver gang. Er man inne fra før, er det bare å gå rett inn.
      return V.kall('meg').then(function (m) { history.replaceState(null, '', location.pathname); inne(m); }, function () {
        dor(e.kode === 'lenke' ? '<h1>Lenken er brukt</h1><p>Eller så er den for gammel. Har du laget deg et passord, logger du inn som vanlig. Har du ikke det, ber du en av eierne om en ny lenke.</p><p><a class="knapp knapp-hoved" href="#" id="dInn">Logg inn</a></p>'
          : '<h1>Lenken virker ikke</h1><p>' + V.esc(e.message) + '</p><p><a class="knapp" href="#" id="dInn">Til innloggingen</a></p>');
        $('dInn').onclick = function (ev) { ev.preventDefault(); history.replaceState(null, '', location.pathname); V.start(); };
      });
    });
  };
  /* Det som sto på skjermen, og det man hadde skrevet, skal ikke ligge igjen til den neste. */
  V.loggUt = function () {
    V.sporr({ tittel: 'Vil du logge ut?', ja: 'Logg ut', nei: 'Bli her', utfor: function () { return V.kall('ut', {}).then(function () { return true; }, function (e) { if (!e.status) throw e; return true; }); } }).then(function (ja) {      // uten nett er man fortsatt logget inn, og det skal man få vite
      if (!ja) return;
      husk(''); V.meg = null; history.replaceState(null, '', location.pathname); location.reload(); setTimeout(V.loggInn, 1500);
    });
  };
  function ikkeNett(e, igjen) {
    dor('<h1>Får ikke kontakt</h1><p>' + V.esc(e.message) + '</p><p><button type="button" class="knapp" id="dIgjen">Prøv igjen</button></p>'); $('dIgjen').onclick = igjen;
  }

  V.start = function () {
    if (/^#inviter=/.test(location.hash)) return vis();
    V.kall('meg').then(inne, function (e) { if (e.status === 401) V.loggInn(); else ikkeNett(e, V.start); });
  };
  window.addEventListener('hashchange', function () {
    var tilbake = Date.now() - frem > 1000; frem = 0;
    if (V.meg || /^#inviter=/.test(location.hash)) vis(false, tilbake);
  });
  document.addEventListener('DOMContentLoaded', function () { $('loggUt').onclick = V.loggUt; V.start(); });
})();
