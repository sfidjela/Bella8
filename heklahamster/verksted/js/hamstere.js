/* I butikken: eksemplene kunden velger mellom. Tallene på matta er plassene i rekka. De står stille, og det er lappene som flyttes. */
'use strict';
(function () {
  var esc = V.esc, hamstere = [], rot = null, HHs = null, kladder = {}, vent = 0, forrige = null, gang = 0;
  var MINUTT = ' Nettsiden viser det innen ett minutt.';
  var klem = function (n, a, b) { return Math.max(a, Math.min(b, n)); };
  var ider = function () { return hamstere.map(function (h) { return h.id; }); };
  var finn = function (id) { return hamstere.filter(function (h) { return h.id === id; })[0]; };
  function side(html) { rot.innerHTML = '<div>' + html + '</div>'; return rot.firstChild; }
  function tilTittel(d) { var h = d.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); window.scrollTo(0, 0); }

  V.side('hamstere', {
    tittel: 'I butikken', meny: 'I butikken', roller: ['eier', 'verksted'],
    tegn: function (r, param) {
      rot = r; lagreRekke(); var min = ++gang;
      return Promise.all([V.butikkhamstere(), V.nettfiler()]).then(function (s) {
        if (min !== gang) return;      // man rakk å gå videre før svaret kom
        hamstere = s[0]; HHs = s[1].HH;
        if (/^_ny(\/|$)/.test(param)) return ny(param.slice(4), min);     // understrek: ingen hamster kan ha den adressen
        var h = param && finn(param);
        if (h) { rediger(h); tilTittel(rot); } else { tegnRekke(); if (param) tilTittel(rot); }
      });
    },
    forlat: function () { gang++; lagreRekke(); }
  });

  // ---------- Rekka ----------
  var PIL = '<svg viewBox="0 0 20 12" width="20" height="12" aria-hidden="true"><path d="M2 10 10 2l8 8" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>', GREP = '<svg viewBox="0 0 20 14" width="20" height="14" aria-hidden="true"><path d="M1 2h18M1 7h18M1 12h18" stroke="currentColor" stroke-width="2"/></svg>';
  function lapp(h) {
    var til = '#hamstere/' + encodeURIComponent(h.id);
    return '<div class="lapp bu-lapp" data-id="' + esc(h.id) + '"><a class="bu-foto" href="' + til + '" tabindex="-1" aria-hidden="true"><img src="' + esc(h.bilde) + '" alt="" loading="lazy"></a>' +
      '<div class="bu-navn"><h2>' + V.delbart(h.navn) + '</h2>' + (h.oppskrift ? '' : '<p class="feil">Mangler oppskrift</p>') + '<div><label class="hake"><input type="checkbox" data-aktiv' + (h.aktiv ? ' checked' : '') + ' aria-label="' + esc(h.navn) + ' vises i butikken"> <span>Vises<span class="bu-lang"> i butikken</span></span></label><a href="' + til + '">Endre<span class="kun-lest"> ' + esc(h.navn) + '</span></a></div></div>' +
      '<div class="bu-ord"><p>' + esc(h.tekst.varm.line) + '</p><p>' + esc(h.tekst.frekk.line) + '</p></div>' +
      '<div class="bu-flytt"><button type="button" data-flytt="-1">' + PIL + '</button><button type="button" class="bu-grep" data-grep>' + GREP + '</button><button type="button" data-flytt="1">' + PIL + '</button></div></div>';
  }
  function tegnRekke() {
    var d = side('<div class="side-hode"><div><h1>I butikken</h1><p>Dette er hamsterne kunden velger mellom. Nummer 1 vises først.</p></div><a class="knapp knapp-hoved" href="#hamstere/_ny">Legg til en hamster</a></div>' +
      '<div class="bu-hode" aria-hidden="true"><span>Den varme siden sier</span><span>Den frekke siden sier</span></div>' +
      '<ol class="bu-rekke">' + hamstere.map(function (h, i) { return '<li><b class="bu-nr" aria-hidden="true">' + (i + 1) + '</b>' + lapp(h) + '</li>'; }).join('') + '</ol><p class="kun-lest" role="status" id="buSagt"></p>');
    merk();
    d.addEventListener('click', function (e) { var b = e.target.closest('[data-flytt]'); if (b) { var i = plassTil(b); flytt(i, i + Number(b.dataset.flytt), '[data-flytt="' + b.dataset.flytt + '"]'); } });
    d.addEventListener('keydown', function (e) {
      var g = e.target.closest('[data-grep]'); if (!g) return; var i = plassTil(g), til = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: hamstere.length - 1 }[e.key];
      if (til !== undefined) { e.preventDefault(); flytt(i, til, '[data-grep]'); }
    });
    d.addEventListener('pointerdown', function (e) { var g = e.target.closest('[data-grep]'); if (g && !e.button) dra(e, g); });
    d.addEventListener('change', function (e) { if (e.target.matches('[data-aktiv]')) visIButikken(finn(e.target.closest('.bu-lapp').dataset.id), e.target); });
  }
  function plassTil(el) { return ider().indexOf(el.closest('.bu-lapp').dataset.id); }
  function merk() {
    [].forEach.call(rot.querySelectorAll('.bu-lapp'), function (l, i) {
      var h = hamstere[i], b = l.querySelectorAll('button'); l.classList.toggle('er-skjult', !h.aktiv);
      b[0].disabled = !i; b[2].disabled = i === hamstere.length - 1;
      b[0].setAttribute('aria-label', 'Flytt ' + h.navn + ' opp'); b[2].setAttribute('aria-label', 'Flytt ' + h.navn + ' ned');
      b[1].setAttribute('aria-label', h.navn + ' er nummer ' + (i + 1) + ' av ' + hamstere.length + '. Dra for å flytte, eller bruk piltastene.');
    });
  }
  function ordne() {
    var li = rot.querySelectorAll('.bu-rekke > li'), l = {}; if (!li.length) return;
    [].forEach.call(rot.querySelectorAll('.bu-lapp'), function (x) { l[x.dataset.id] = x; });
    hamstere.forEach(function (h, i) { li[i].appendChild(l[h.id]); });
    merk();
  }
  function flytt(fra, til, fokus) {
    if (til < 0 || til >= hamstere.length || til === fra) return;
    forrige = forrige || ider(); var h = hamstere.splice(fra, 1)[0]; hamstere.splice(til, 0, h); ordne();
    var l = rot.querySelector('.bu-lapp[data-id="' + CSS.escape(h.id) + '"]'), f = l.querySelector(fokus); (f.disabled ? l.querySelector('[data-grep]') : f).focus({ preventScroll: true });
    l.scrollIntoView({ block: 'nearest' }); document.getElementById('buSagt').textContent = h.navn + ' er nå nummer ' + (til + 1) + '.';
    clearTimeout(vent); vent = setTimeout(lagreRekke, 900);
  }
  /* Lagres når man har flyttet ferdig, eller når man går videre. */
  function lagreRekke() {
    clearTimeout(vent); if (!forrige) return;
    var gammel = forrige, tilbake = function () { hamstere.sort(function (a, b) { return gammel.indexOf(a.id) - gammel.indexOf(b.id); }); ordne(); }; forrige = null;
    V.api('hamster_rekkefolge', { ids: ider() }).then(function () {
      V.si('Rekkefølgen er lagret.', { angre: function () { V.api('hamster_rekkefolge', { ids: gammel }).then(tilbake, V.siFeil); } });
    }, function (e) { tilbake(); V.siFeil(e); });
  }
  function dra(e, g) {
    var alle = [].slice.call(rot.querySelectorAll('.bu-lapp')), el = g.closest('.bu-lapp'), fra = alle.indexOf(el), til = fra, y = e.clientY, start = y + window.scrollY, gar = true;
    var steg = alle.length > 1 ? alle[1].parentNode.offsetTop - alle[0].parentNode.offsetTop : 1, folg = function (ev) { y = ev.clientY; };
    e.preventDefault(); g.focus({ preventScroll: true }); g.setPointerCapture(e.pointerId); el.classList.add('er-loftet');
    (function tikk() {
      if (!gar) return;
      if (y < 80) window.scrollBy(0, -12); else if (y > window.innerHeight - 110) window.scrollBy(0, 12);
      var d = y + window.scrollY - start; til = klem(fra + Math.round(d / steg), 0, alle.length - 1);
      alle.forEach(function (l, i) { l.style.transform = l === el ? 'translateY(' + d + 'px) rotate(-.6deg)' : i > fra && i <= til ? 'translateY(' + -steg + 'px)' : i < fra && i >= til ? 'translateY(' + steg + 'px)' : ''; });
      requestAnimationFrame(tikk);
    })();
    function slipp(ev) {
      gar = false; g.removeEventListener('pointermove', folg); g.removeEventListener('pointerup', slipp); g.removeEventListener('pointercancel', slipp);
      alle.forEach(function (l) { l.style.transform = ''; }); el.classList.remove('er-loftet');
      if (ev.type === 'pointerup') flytt(fra, til, '[data-grep]');
    }
    g.addEventListener('pointermove', folg); g.addEventListener('pointerup', slipp); g.addEventListener('pointercancel', slipp);
  }
  function visIButikken(h, boks) {
    var pa = boks.checked, sett = function (v) { return V.api('hamster_lagre', { id: h.id, aktiv: v }).then(function () { h.aktiv = v; boks.checked = v; if (boks.isConnected) merk(); }); };
    sett(pa).then(function () { V.si(h.navn + (pa ? ' vises i butikken.' : ' er skjult for kundene.'), { angre: function () { sett(!pa).catch(V.siFeil); } }); }, function (e) { boks.checked = !pa; V.siFeil(e); });
  }

  // ---------- Utsnittet: bildet tegnes rett på et lerret i 4:5, så det man ser er det som lagres ----------
  /* Store bilder krympes først, så mobilen henger med. */
  function les(fil) {
    return createImageBitmap(fil, { imageOrientation: 'from-image' }).then(function (b) {
      var s = Math.min(1, 2400 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * s); c.height = Math.round(b.height * s);
      c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); if (b.close) b.close(); return c;
    }, function () { throw new Error('Vi fikk ikke åpnet bildet. Ta et nytt, eller velg et annet.'); });
  }
  function hent(url) { return fetch(url).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(les, function () { throw new Error('Vi fikk ikke hentet bildet. Prøv igjen.'); }); }
  /* ferdig(jobb, url): jobb er opplastingen, url er bildet med en gang. */
  function beskjaer(bilde, navn, ferdig, avbryt) {
    var W = 1000, H = 1250, grunn = Math.max(W / bilde.width, H / bilde.height), k = 1, cx = bilde.width / 2, cy = bilde.height / 2, fingre = {}, trykk = null;
    var d = side('<div class="side-hode"><div><h1>' + esc(navn) + '</h1><p>Dra i bildet, eller trykk der midten skal være. Hele hamsteren skal være med, og magen skal synes godt.</p></div></div>' +
      '<section class="lapp ut"><canvas width="' + W + '" height="' + H + '" tabindex="0" role="application" aria-label="Utsnittet av bildet. Flytt med piltastene, pluss og minus går nærmere og lenger bort."></canvas>' +
      '<div class="felt"><label for="utK">Gå nærmere</label><input id="utK" type="range" min="1" max="4" step="0.01" value="1"></div>' +
      '<div class="knapper"><button type="button" class="knapp knapp-hoved" data-bruk>Bruk dette utsnittet</button><button type="button" class="knapp" data-annet>Velg et annet bilde</button></div></section>');
    var c = d.querySelector('canvas'), x = c.getContext('2d'), glid = d.querySelector('#utK');
    function tegn() {
      var s = grunn * k, b = W / 2 / s, h = H / 2 / s; cx = klem(cx, b, bilde.width - b); cy = klem(cy, h, bilde.height - h); glid.value = k;
      x.drawImage(bilde, W / 2 - cx * s, H / 2 - cy * s, bilde.width * s, bilde.height * s);
    }
    var avstand = function () { var p = Object.keys(fingre).map(function (i) { return fingre[i]; }); return p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0; };
    c.addEventListener('pointerdown', function (e) { c.setPointerCapture(e.pointerId); fingre[e.pointerId] = { x: e.clientX, y: e.clientY }; trykk = Object.keys(fingre).length === 1 ? { x: e.clientX, y: e.clientY } : null; });
    c.addEventListener('pointermove', function (e) {
      var f = fingre[e.pointerId]; if (!f) return; if (trykk) { if (Math.hypot(e.clientX - trykk.x, e.clientY - trykk.y) < 6) return; trykk = null; } var for_ = avstand(), n = Object.keys(fingre).length, m = W / c.clientWidth / (grunn * k) / n;
      cx -= (e.clientX - f.x) * m; cy -= (e.clientY - f.y) * m; f.x = e.clientX; f.y = e.clientY; if (for_) k = klem(k * avstand() / for_, 1, 4); tegn();
    });
    ['pointerup', 'pointercancel'].forEach(function (t) { c.addEventListener(t, function (e) {
      if (trykk && t === 'pointerup') {        // et trykk uten å dra: det stedet blir midten
        var r = c.getBoundingClientRect(), m = W / r.width / (grunn * k);
        cx += (e.clientX - r.left - r.width / 2) * m; cy += (e.clientY - r.top - r.height / 2) * m; tegn();
      }
      trykk = null; delete fingre[e.pointerId];
    }); });
    c.addEventListener('wheel', function (e) { e.preventDefault(); k = klem(k * (e.deltaY < 0 ? 1.06 : .94), 1, 4); tegn(); }, { passive: false });
    c.addEventListener('keydown', function (e) {
      var p = 40 / (grunn * k), t = { ArrowLeft: [-p, 0, 1], ArrowRight: [p, 0, 1], ArrowUp: [0, -p, 1], ArrowDown: [0, p, 1], '+': [0, 0, 1.08], '-': [0, 0, .925] }[e.key];
      if (t) { e.preventDefault(); cx += t[0]; cy += t[1]; k = klem(k * t[2], 1, 4); tegn(); }
    });
    glid.addEventListener('input', function () { k = Number(glid.value); tegn(); });
    d.querySelector('[data-annet]').onclick = avbryt;
    d.querySelector('[data-bruk]').onclick = function () {
      this.disabled = true;
      c.toBlob(function (blob) { var jobb = V.lagreBilde(blob, H); jobb.catch(function () {}); ferdig(function () { return jobb.catch(function () { return V.lagreBilde(blob, H); }); }, URL.createObjectURL(blob)); }, 'image/jpeg', .93);
    };
    tegn(); tilTittel(d);
  }

  // ---------- Lappen på bildet ----------
  /* Rammen er plassen ordene får. x og y er midten og w er bredden, i prosent av bildet. Høyden er en femdel av bildet. */
  function lappflate(vert, url, m, ord, endret) {
    vert.innerHTML = '<figure class="pl-bilde"><img src="' + esc(url) + '" alt=""><span class="stitch" data-stitch></span><div class="pl-ramme" tabindex="0" role="application" aria-label="Lappen med ordene. Flytt med piltastene, pluss og minus endrer størrelsen."><i></i></div></figure>' +
      '<div class="felt"><label for="plW">Størrelsen på lappen</label><input id="plW" type="range" min="16" max="76" step="1"></div>' +
      '<div class="felt"><label for="plO">Prøv med andre ord</label><input id="plO" type="text" maxlength="20" autocomplete="off" value="' + esc(ord) + '"><p class="hjelp">Bare for å se. Kunden skriver sine egne.</p></div>';
    var fig = vert.firstChild, st = fig.querySelector('.stitch'), ra = fig.querySelector('.pl-ramme'), gl = vert.querySelector('#plW'), o = vert.querySelector('#plO');
    function tegn(ny) {
      [st, ra].forEach(function (el) { el.style.left = m.x + '%'; el.style.top = m.y + '%'; }); ra.style.width = m.w * 1.06 + 3 + '%'; gl.value = m.w;
      if (ny) { delete st.dataset.w; st.style.width = 'max-content'; st.style.maxWidth = m.w + '%'; st.textContent = o.value; HHs.broder(st); }
    }
    function sett(x, y, w) { var stor = w !== m.w; m.w = Math.round(klem(w, 16, 76) * 10) / 10; m.x = Math.round(klem(x, m.w / 2 + 2, 98 - m.w / 2) * 10) / 10; m.y = Math.round(klem(y, 11, 89) * 10) / 10; tegn(stor); endret(); }
    var pst = function (e) { var r = fig.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * 100, y: (e.clientY - r.top) / r.height * 100 }; };
    fig.addEventListener('click', function (e) { if (!e.target.closest('.pl-ramme')) { var p = pst(e); sett(p.x, p.y, m.w); } });
    ra.addEventListener('pointerdown', function (e) {
      if (e.button) return; e.preventDefault(); ra.focus({ preventScroll: true }); ra.setPointerCapture(e.pointerId);
      var hjorne = e.target !== ra, p = pst(e), dx = m.x - p.x, dy = m.y - p.y, dw = m.w - Math.abs(p.x - m.x) * 2;
      ra.onpointermove = function (ev) { var q = pst(ev); if (hjorne) sett(m.x, m.y, Math.abs(q.x - m.x) * 2 + dw); else sett(q.x + dx, q.y + dy, m.w); };
      ra.onpointerup = ra.onpointercancel = function () { ra.onpointermove = null; };
    });
    ra.addEventListener('keydown', function (e) {
      var s = e.shiftKey ? 5 : 1, t = { ArrowLeft: [-s, 0, 0], ArrowRight: [s, 0, 0], ArrowUp: [0, -s, 0], ArrowDown: [0, s, 0], '+': [0, 0, 2], '-': [0, 0, -2] }[e.key];
      if (t) { e.preventDefault(); sett(m.x + t[0], m.y + t[1], m.w + t[2]); }
    });
    gl.addEventListener('input', function () { sett(m.x, m.y, Number(gl.value)); });
    o.addEventListener('input', function () { tegn(true); });
    tegn(true);
  }

  // ---------- Endre én, eller legge til en ny ----------
  var FELT = [['varm', 'line', 'Setningen om den'], ['frekk', 'line', 'Setningen om den'], ['frekk', 'mark', 'Kjennetegn', 'Se bildet.'], ['frekk', 'alibi', 'Sier selv', 'Ingen kommentar.']];
  function rediger(h) {
    var nokkel = h.id || '_ny', k = kladder[nokkel], funnet = !!k && !!h.id;
    if (!k) k = kladder[nokkel] = { navn: h.navn, mage: Object.assign({}, h.lappen), tekst: { varm: Object.assign({}, h.tekst.varm), frekk: Object.assign({}, h.tekst.frekk) }, aktiv: h.id ? h.aktiv : true, oppskrift: h.oppskrift || '', url: h.bilde, urort: true };
    var felt = function (f) {
      var id = 'f_' + f[0] + f[1], o = h.orig[f[0]][f[1]] || f[3] || '';
      return '<div class="felt"><label for="' + id + '">' + f[2] + '</label><textarea id="' + id + '" rows="2" maxlength="120" data-t="' + f[0] + '.' + f[1] + '" placeholder="' + esc(o) + '">' + esc(k.tekst[f[0]][f[1]] || '') + '</textarea></div>';
    };
    var d = side('<a class="bu-tilbake" href="#hamstere">Tilbake til rekka</a><h1>' + (h.id ? V.delbart(h.navn) : 'Ny hamster i butikken') + '</h1>' +
      '<div class="bu-to"><section class="lapp"><h2>Hvor skal ordene sitte?</h2><p>Dra lappen dit den skal sys på. Dra i hjørnet for å gjøre den større eller mindre.</p><div class="pl"></div>' +
      '<div class="hy-mer"><label class="lenke">Bytt bilde<input class="kun-lest" type="file" accept="image/*" data-bilde></label>' + (h.innebygd && (h.bildePath || k.sti) ? '<button type="button" class="lenke" data-forste>Bruk det første bildet igjen</button>' : '') + '</div></section>' +
      '<form class="lapp" novalidate>' + (funnet ? '<p class="bu-kladd">Du har endringer her som ikke er lagret. <button type="button" class="lenke" data-glem>Hent det som er lagret</button></p>' : '') +
      '<div class="felt"><label for="f_navn">Navn</label><input id="f_navn" maxlength="40" autocomplete="off" value="' + esc(k.navn) + '"></div>' +
      '<fieldset class="bu-side"><legend>På den varme siden</legend>' + felt(FELT[0]) + '</fieldset><fieldset class="bu-side"><legend>På den frekke siden</legend>' + FELT.slice(1).map(felt).join('') + '</fieldset>' +
      '<p class="hjelp">' + (h.innebygd ? 'Tømmer du et felt, kommer den opprinnelige teksten tilbake.' : 'Lar du et felt stå tomt, bruker nettsiden det som står i grått.') + '</p>' +
      '<div class="felt"><label for="f_opp">Oppskriften til den som hekler</label><textarea id="f_opp" rows="14" maxlength="6000" spellcheck="false">' + esc(k.oppskrift) + '</textarea><p class="hjelp">Står på arket, ikke på nettsiden. En tom linje gir en ny del, og den første linja i hver del blir overskrift. En linje som begynner med «- », blir et punkt.</p></div>' +
      '<div class="felt"><label class="hake"><input type="checkbox" id="f_aktiv"' + (k.aktiv ? ' checked' : '') + '> Vises i butikken</label></div>' +
      '<p class="feil" role="alert" hidden></p><div class="knapper"><button type="submit" class="knapp knapp-hoved">' + (h.id ? 'Lagre' : 'Legg i butikken') + '</button><a class="knapp" href="#hamstere" data-glem>Avbryt</a></div>' +
      (h.id && !h.innebygd && !h.bestilt ? '<div class="hy-mer"><button type="button" class="lenke" data-slett>Slett hamsteren</button></div>' : '') + '</form></div>');
    var f = d.querySelector('form'), feil = f.querySelector('.feil'), rort = function () { k.urort = false; };
    lappflate(d.querySelector('.pl'), k.url, k.mage, HHs.config.embroiderySuggestions[0] || 'Glad i deg', rort);
    f.addEventListener('input', function (e) { rort(); if (e.target.id === 'f_navn') { k.navn = e.target.value; e.target.removeAttribute('aria-invalid'); } else if (e.target.id === 'f_opp') k.oppskrift = e.target.value; else if (e.target.dataset.t) { var t = e.target.dataset.t.split('.'); k.tekst[t[0]][t[1]] = e.target.value; } else k.aktiv = e.target.checked; });
    d.addEventListener('change', function (e) {
      if (!e.target.matches('[data-bilde]') || !e.target.files[0]) return; var fil = e.target.files[0]; e.target.value = '';
      les(fil).then(function (b) { beskjaer(b, 'Nytt bilde', function (jobb, url) { k.jobb = jobb; k.url = url; k.sti = 'ny'; k.urort = false; rediger(h); tilTittel(rot); }, function () { rediger(h); }); }).catch(V.siFeil);
    });
    d.addEventListener('click', function (e) {
      var b = e.target.closest('[data-glem],[data-slett],[data-forste]'); if (!b) return;
      if (b.hasAttribute('data-forste')) { k.sti = ''; k.jobb = null; k.url = '/assets/' + encodeURIComponent(h.id) + '.webp'; if (h.orig.mage) k.mage = Object.assign({}, h.orig.mage); rort(); rediger(h); }
      else if (b.hasAttribute('data-glem')) { delete kladder[nokkel]; if (b.tagName === 'BUTTON') rediger(h); }
      else V.sporr({ tittel: 'Slette ' + h.navn + '?', tekst: 'Den forsvinner fra butikken. Vil du bare ta en pause fra den, kan du skjule den i stedet.', ja: 'Slett', nei: 'Behold', farlig: true }).then(function (ja) { if (ja) return V.api('hamster_slett', { id: h.id }).then(function () { delete kladder[nokkel]; V.ga('hamstere'); V.si(h.navn + ' er slettet.'); }); }).catch(V.siFeil);
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var kn = f.querySelector('[type=submit]'); feil.hidden = true;
      if (k.navn.trim().length < 2) { feil.textContent = 'Gi hamsteren et navn.'; feil.hidden = false; f.querySelector('#f_navn').setAttribute('aria-invalid', 'true'); f.querySelector('#f_navn').focus(); return; }
      var sto = kn.textContent; kn.disabled = true; kn.textContent = 'Lagrer …';
      Promise.resolve(k.jobb ? k.jobb() : null).then(function (b) {
        var data = { navn: k.navn, mage: k.mage, aktiv: k.aktiv, oppskrift: k.oppskrift, tekster: { varm: {}, frekk: {} } };
        // Bare det som er annerledes enn originalen lagres, så originalen fortsatt kan hentes tilbake.
        FELT.forEach(function (x) { var v = (k.tekst[x[0]][x[1]] || '').trim(); if (v && v !== h.orig[x[0]][x[1]]) data.tekster[x[0]][x[1]] = v; });
        if (h.id) data.id = h.id; if (b) data.bildePath = b.path; else if (k.sti === '') data.bildePath = '';
        return V.api('hamster_lagre', data);
      }).then(function (ny) {
        delete kladder[nokkel]; if (f.isConnected) V.ga('hamstere');      // er man gått videre, blir man der
        V.si(h.id ? 'Lagret.' + MINUTT : ny.navn + (ny.aktiv ? ' ligger i butikken.' + MINUTT : ' er lagret, men vises ikke i butikken ennå.'), h.id ? { angre: function () {
          V.api('hamster_lagre', { id: h.id, navn: h.navn, mage: h.lappen, aktiv: h.aktiv, oppskrift: h.oppskrift || '', tekster: h.tekster || {}, bildePath: h.bildePath || '' }).then(V.oppdater).catch(V.siFeil);
        } } : undefined);
      }).catch(function (er) { kn.disabled = false; kn.textContent = sto; if (er.status === 401) return; feil.textContent = er.message; feil.hidden = false; if (er.felt === 'navn') f.querySelector('#f_navn').focus(); if (er.felt === 'oppskrift') f.querySelector('#f_opp').focus(); });
    });
  }

  function ny(nr, min) {
    var k = kladder._ny, tom = { id: '', navn: '', lappen: { x: 50, y: 66, w: 36 }, tekst: { varm: {}, frekk: {} }, orig: { varm: {}, frekk: {} } };
    var klar = function (jobb, url) { delete kladder._ny; rediger(Object.assign({}, tom, { bilde: url })); kladder._ny.jobb = jobb; kladder._ny.urort = false; tilTittel(rot); };
    var start = function (b) { beskjaer(b, 'Ny hamster i butikken', klar, function () { velg(); }); };
    return V.api('laget').then(function (r) {
      if (min !== gang) return;
      var laget = r.laget.filter(function (m) { return m.bilde; });
      function velg() {
        var d = side('<a class="bu-tilbake" href="#hamstere">Tilbake til rekka</a><h1>Ny hamster i butikken</h1><section class="lapp bu-velg"><h2>Først et bilde</h2><p>Hele hamsteren bør være med, og magen bør synes godt. Dagslys er best.</p>' +
          '<div class="knapper"><label class="knapp knapp-hoved">Ta bilde<input class="kun-lest" type="file" accept="image/*" capture="environment" data-bilde></label><label class="knapp">Velg et bilde<input class="kun-lest" type="file" accept="image/*" data-bilde></label></div>' +
          (laget.length ? '<h3>Eller bruk en dere har laget</h3><div class="hy-typer">' + laget.slice(0, 24).map(function (m) { return '<button type="button" data-laget="' + m.nr + '"><img src="' + esc(m.bilde) + '" alt="" loading="lazy"><span>Nummer ' + m.nr + '</span></button>'; }).join('') + '</div>' : '') + '</section>');
        d.addEventListener('change', function (e) { var fil = e.target.files && e.target.files[0]; if (fil) les(fil).then(start).catch(V.siFeil); });
        d.addEventListener('click', function (e) { var b = e.target.closest('[data-laget]'); if (b) { b.disabled = true; hent(b.querySelector('img').src).then(start).catch(function (er) { b.disabled = false; V.siFeil(er); }); } });
        tilTittel(d);
      }
      var m = nr && laget.filter(function (x) { return String(x.nr) === nr; })[0];
      if (m) return hent(m.bilde).then(function (b) { if (min === gang) start(b); });
      if (k && !k.urort) { rediger(Object.assign({}, tom, { bilde: k.url })); tilTittel(rot); } else velg();
    });
  }
  window.addEventListener('beforeunload', function (e) { if (Object.keys(kladder).some(function (n) { return kladder[n] && !kladder[n].urort; })) e.preventDefault(); });
})();
