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
  /* Synlige tegn, så æ, é og hjerter teller som ett. */
  V.tegn = function (t) { return window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter('nb', { granularity: 'grapheme' }).segment(t || ''), function (s) { return s.segment; }) : Array.from(t || ''); };
  /* Kopierer tekst, og sier fra på knappen. */
  V.kopier = function (tekst, knapp) {
    var reserve = function () { var t = document.createElement('textarea'), vert = document.querySelector('dialog[open]') || document.body; t.value = tekst; t.className = 'kun-lest'; vert.appendChild(t); t.select(); var ok = document.execCommand('copy'); t.remove(); if (!ok) throw feil('kopier', 'Fikk ikke kopiert. Hold fingeren på teksten og velg Kopier.'); };
    return (navigator.clipboard ? navigator.clipboard.writeText(tekst).catch(reserve) : Promise.resolve().then(reserve)).then(function () {
      if (!knapp) return V.si('Kopiert');
      var for_ = knapp.dataset.tekst || (knapp.dataset.tekst = knapp.textContent); knapp.textContent = 'Kopiert'; if (knapp.focus) knapp.focus({ preventScroll: true });
      setTimeout(function () { knapp.textContent = for_; }, 2000);
    }).catch(V.siFeil);
  };

  // ---------- Stegene og fristen, sagt med vanlige ord ----------
  V.stegrekke = ['sjekk', 'hekle', 'brodere', 'pakke', 'sende'];
  V.steg = {
    sjekk: { kort: 'Sjekk', gjor: 'Sjekk ordene', skal: 'Ordene skal sjekkes', knapp: 'Ordene er greie', gjort: 'Sjekket' },
    hekle: { kort: 'Hekle', gjor: 'Hekle', skal: 'Skal hekles', knapp: 'Ferdig heklet', gjort: 'Heklet' },
    brodere: { kort: 'Brodere', gjor: 'Brodere', skal: 'Skal broderes', knapp: 'Ferdig brodert', gjort: 'Brodert' },
    pakke: { kort: 'Pakke', gjor: 'Pakke', skal: 'Skal pakkes', knapp: 'Pakket', gjort: 'Pakket' },
    sende: { kort: 'Sende', gjor: 'Sende', skal: 'Skal sendes', knapp: 'Sendt', gjort: 'Sendt' },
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
    return fetch('/api/' + vei, { method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined, credentials: 'same-origin', cache: 'no-store', headers: data ? { 'content-type': 'application/json', 'x-hh': '1' } : {} })
      .catch(function () { throw feil('nett', 'Får ikke kontakt. Sjekk nettet og prøv igjen.'); })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.ok) return j;
        var f = j.feil || {};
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
  V.lagreBilde = function (fil, kant) {
    return createImageBitmap(fil, { imageOrientation: 'from-image' }).catch(function () { throw feil('filtype', 'Dette bildet klarte vi ikke å åpne. Prøv et vanlig bilde (JPG eller PNG).'); }).then(function (b) {
      var m = Math.min(1, (kant || 1600) / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * m); c.height = Math.round(b.height * m);
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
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
  V.siFeil = function (e) { if (e.status !== 401) V.si(e.message || 'Noe gikk galt.', { feil: true }); };

  /* Spørsmål i en egen boks. felt: [{navn, ledetekst, type, verdi, hjelp, valg: [[verdi, tekst]]}]. Gir null hvis man angrer.
     utfor(verdier) kan gi et løfte: boksen står til det er ferdig, og viser feilen ved riktig felt hvis noe er galt. */
  V.sporr = function (o) {
    return new Promise(function (ok) {
      var d = document.createElement('dialog'), svar = null; d.className = 'boks';
      d.innerHTML = '<form method="dialog" novalidate><h2>' + V.esc(o.tittel) + '</h2>' + (o.tekst ? '<p>' + V.esc(o.tekst) + '</p>' : '') + (o.html || '') +
        (o.felt || []).map(function (f) {
          var id = 'sp_' + f.navn, a = ' id="' + id + '" name="' + f.navn + '"' + (f.maks ? ' maxlength="' + f.maks + '"' : '') + (f.modus ? ' inputmode="' + f.modus + '"' : '') + ' autocomplete="off"';
          return '<div class="felt"><label for="' + id + '">' + V.esc(f.ledetekst) + '</label>' +
            (f.type === 'tekst' ? '<textarea rows="' + (f.rader || 3) + '"' + a + '>' + V.esc(f.verdi) + '</textarea>'
              : f.valg ? '<select' + a + '>' + f.valg.map(function (v) { return '<option value="' + V.esc(v[0]) + '"' + (v[0] === f.verdi ? ' selected' : '') + '>' + V.esc(v[1]) + '</option>'; }).join('') + '</select>'
              : '<input type="' + (f.type || 'text') + '"' + a + ' value="' + V.esc(f.verdi) + '">') +
            (f.hjelp ? '<p class="hjelp">' + V.esc(f.hjelp) + '</p>' : '') + '<p class="feil" role="alert" hidden></p></div>';
        }).join('') + '<p class="feil" data-feil role="alert" hidden></p>' +
        '<div class="boks-knapper"><button type="button" class="knapp" data-nei>' + V.esc(o.nei || 'Avbryt') + '</button><button type="submit" class="knapp knapp-hoved' + (o.farlig ? ' knapp-farlig' : '') + '">' + V.esc(o.ja || 'Lagre') + '</button></div></form>';
      document.body.appendChild(d);
      var form = d.querySelector('form'), hoved = d.querySelector('[type=submit]');
      d.querySelector('[data-nei]').onclick = function () { d.close(); };
      d.addEventListener('close', function () { d.remove(); ok(svar); });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var v = {}; [].forEach.call(form.elements, function (el) { if (el.name) v[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
        [].forEach.call(form.querySelectorAll('.feil'), function (p) { p.hidden = true; });
        hoved.disabled = true;
        Promise.resolve().then(function () { return o.utfor ? o.utfor(v) : v; }).then(function (r) { svar = r === undefined ? v : r; d.close(); }, function (err) {
          if (err.kode === 'endret') { d.close(); V.siFeil(err); return V.oppdater(); }      // det man svarte på, gjelder ikke lenger
          hoved.disabled = false;
          var inn = err.felt && form.elements[err.felt], p = inn ? inn.parentNode.querySelector('.feil') : form.querySelector('[data-feil]');
          p.textContent = err.message; p.hidden = false; if (inn) { inn.setAttribute('aria-invalid', 'true'); inn.focus(); }
        });
      });
      d.showModal();
      var forste = form.querySelector('input,textarea,select'); if (forste) forste.focus(); else hoved.focus();
    });
  };

  // ---------- Sider ----------
  /* V.side('idag', { tittel: 'I dag', meny: 'I dag', roller: ['eier', 'verksted', 'hekler'], tegn: function (rot, param) {…}, forlat: function () {…} })
     Adressen er #navn eller #navn/param. tegn() kan gi et løfte. Meny utelates for sider som ikke skal stå i menyen.
     under: menypunktet siden hører til. frisk: true henter siden på nytt når fanen kommer frem igjen. */
  V.side = function (navn, s) { V.sider[navn] = s; V.rekkefolge.push(navn); };
  V.ga = function (navn, param) { location.hash = navn + (param ? '/' + encodeURIComponent(param) : ''); };
  V.kan = function (navn) { var s = V.sider[navn]; return !!s && !!V.meg && (!s.roller || s.roller.indexOf(V.meg.rolle) >= 0); };
  var naa = null, nr = 0, tegnet = 0;
  V.oppdater = function () { return vis(true); };
  /* Sider med frisk: true hentes på nytt når fanen kommer frem igjen, men ikke mens noen holder på med å skrive eller svare. */
  function friskOpp() {
    var a = document.activeElement;
    if (document.hidden || !V.meg || !naa || !V.sider[naa].frisk || Date.now() - tegnet < 5000 || document.querySelector('dialog[open]') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox')) return;
    vis(true);
  }
  document.addEventListener('visibilitychange', friskOpp);
  window.addEventListener('focus', friskOpp);
  function vis(stille) {
    var h = location.hash.replace(/^#/, ''), i = h.indexOf('/'), navn = i < 0 ? h : h.slice(0, i), param = i < 0 ? '' : h.slice(i + 1);
    try { param = decodeURIComponent(param); } catch (e) { param = ''; }
    if (/^inviter=/.test(h)) return V.bliMed(h.slice(8));
    if (!V.meg) return V.loggInn();
    if (!V.kan(navn)) { navn = V.rekkefolge.filter(V.kan)[0]; param = ''; }
    var s = V.sider[navn], rot = $('innhold'), min = ++nr;
    if (naa && naa !== navn && V.sider[naa].forlat) V.sider[naa].forlat();
    var byttet = naa !== navn; naa = navn; tegnet = Date.now();
    document.body.dataset.side = navn; document.title = s.tittel + ' – Verkstedet';
    [].forEach.call(document.querySelectorAll('#meny a'), function (a) { if (a.dataset.side === (s.under || navn)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    if ($('merKnapp')) $('merKnapp').classList.toggle('er-her', !!document.querySelector('#merListe [aria-current]'));
    if (!stille) { rot.innerHTML = '<p class="venter">Henter …</p>'; window.scrollTo(0, 0); }
    return Promise.resolve().then(function () { return s.tegn(rot, param); }).then(function () {
      if (min !== nr) return;
      if (!stille && byttet) { var t = rot.querySelector('h1'); if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }); } }
    }, function (e) {
      if (min !== nr || e.status === 401) return;
      if (stille) return V.siFeil(e);
      rot.innerHTML = '<div class="tomt"><h1>Det stoppet opp</h1><p>' + V.esc(e.message) + '</p><button type="button" class="knapp" id="provIgjen">Prøv igjen</button></div>';
      $('provIgjen').onclick = function () { vis(); };
    });
  }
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
  function inne(meg) {
    V.meg = meg; document.body.classList.remove('er-ute'); $('dor').hidden = true; document.body.dataset.rolle = meg.rolle; V.tegnMeny();
    if (/^#inviter=/.test(location.hash)) history.replaceState(null, '', location.pathname);
    vis();
  }
  function skjema(send) {
    var f = $('dorInnhold').querySelector('form'), p = f.querySelector('.feil'), b = f.querySelector('[type=submit]');
    f.addEventListener('submit', function (e) {
      e.preventDefault(); p.hidden = true; b.disabled = true;
      send(f.elements).then(inne, function (err) { b.disabled = false; p.textContent = err.message; p.hidden = false; var i = err.felt && f.elements[err.felt]; if (i) i.focus(); });
    });
  }
  V.loggInn = function () {
    V.meg = null;
    dor('<h1>Verkstedet</h1><form novalidate><label for="dEpost">E-post</label><input id="dEpost" name="epost" type="email" autocomplete="username" inputmode="email"><label for="dPass">Passord</label><input id="dPass" name="passord" type="password" autocomplete="current-password">' +
      '<p class="feil" role="alert" hidden></p><button class="knapp knapp-hoved" type="submit">Logg inn</button></form><p class="hjelp">Glemt passordet? En av eierne kan lage en ny lenke til deg under «Folk».</p>');
    skjema(function (el) { return V.kall('inn', { epost: el.epost.value, passord: el.passord.value }); });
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
      dor('<h1>Lenken virker ikke</h1><p>' + V.esc(e.message) + '</p><p><a class="knapp" href="#" id="dInn">Til innloggingen</a></p>');
      $('dInn').onclick = function (ev) { ev.preventDefault(); history.replaceState(null, '', location.pathname); V.start(); };
    });
  };
  V.loggUt = function () { V.kall('ut', {}).catch(function () {}).then(function () { V.meg = null; location.hash = ''; V.loggInn(); }); };

  V.start = function () {
    if (/^#inviter=/.test(location.hash)) return vis();
    V.kall('meg').then(inne, function (e) { if (e.status === 401) V.loggInn(); else { dor('<h1>Får ikke kontakt</h1><p>' + V.esc(e.message) + '</p><p><button type="button" class="knapp" id="dIgjen">Prøv igjen</button></p>'); $('dIgjen').onclick = V.start; } });
  };
  window.addEventListener('hashchange', function () { if (V.meg || /^#inviter=/.test(location.hash)) vis(); });
  document.addEventListener('DOMContentLoaded', function () { $('loggUt').onclick = V.loggUt; V.start(); });
})();
