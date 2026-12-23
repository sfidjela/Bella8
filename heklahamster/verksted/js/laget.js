/* Laget: hver ekte hamster som er laget. Ta bilde, trykk på den den ligner, ferdig.
   Hamsterne står på målekanten av matta, og tallet på kanten er nummeret deres. */
'use strict';
(function () {
  var esc = V.esc, laget = [], typer = [], visning = 'hylla', rot = null, gang = 0;

  // ---------- Felles for «Laget», «I butikken» og «Nettsidene» ----------
  /* Det som står i filene til nettsidene: omtaler, mål og lappen med ordene. Databasen har bare det som er endret.
     De lastes i en skjult ramme, så de ikke blander seg med verkstedet. Gir { HH, varm, frekk }. */
  var filer = null;
  V.nettfiler = function () {
    if (!filer) {
      filer = new Promise(function (ok, nei) {
        var f = document.createElement('iframe'), js = function (src) { return '<script src="' + src + '"><\/script>'; };
        f.hidden = true;
        f.srcdoc = '<!doctype html><title>Nettfiler</title>' + js('../js/config.js') + '<script>var varm = HH.config;<\/script>' + js('../frekk/js/config.js') + '<script>var frekk = HH.config; HH.config = varm;<\/script>' +
          js('../js/hamstere.js') + js('../js/felles.js') + js('../js/greeting.js');
        f.onload = function () { var w = f.contentWindow; if (w.HH && w.HH.broder && w.varm && w.frekk) ok({ HH: w.HH, varm: w.varm, frekk: w.frekk }); else { f.remove(); nei(new Error('Fikk ikke hentet nettsiden. Sjekk nettet og prøv igjen.')); } };
        document.body.appendChild(f);
      });
      filer.catch(function () { filer = null; });
    }
    return filer;
  };
  /* Hamsterne i butikken, slik kunden ser dem: .lappen, .bredde og .tekst. Originalen fra filene ligger i .orig. */
  V.butikkhamstere = function () {
    return Promise.all([V.api('hamstere'), V.nettfiler()]).then(function (r) {
      return r[0].hamstere.map(function (h) {
        var f = r[1].HH.hamsters.filter(function (x) { return x.id === h.id; })[0], v = r[1].varm.hamsterTexts[h.id] || {}, k = r[1].frekk.hamsterTexts[h.id] || {}, t = h.tekster || {};
        h.orig = { mage: f && f.belly, varm: { line: v.line || '' }, frekk: { line: k.line || '', mark: k.mark || '', alibi: k.alibi || '' } };
        h.lappen = h.mage || h.orig.mage || { x: 50, y: 66, w: 36 };
        h.bredde = h.bred || v.bred || .8;
        h.tekst = { varm: Object.assign({}, h.orig.varm, t.varm), frekk: Object.assign({}, h.orig.frekk, t.frekk) };
        return h;
      });
    });
  };
  /* «Pølsehamsteren» kan deles foran «hamsteren» når det er trangt. */
  V.delbart = function (navn) { return esc(navn).replace(/(.{3,})(hamsteren)$/, '$1&shy;$2'); };

  // ---------- Hylla ----------
  var KAMERA = '<svg viewBox="0 0 48 40" width="48" height="40" aria-hidden="true"><path d="M4 10.5h9.5l3.6-6h13.8l3.6 6H44v25H4z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/><circle cx="24" cy="22" r="8.2" fill="none" stroke="currentColor" stroke-width="2.6"/></svg>';
  var kanPublisere = function () { return V.meg.rolle !== 'hekler'; };
  var VISNINGER = [['hylla', 'På hylla', function (m) { return !m.ordre; }], ['brukt', 'Brukt', function (m) { return !!m.ordre; }], ['nett', 'På nettsiden', function (m) { return m.publisert; }]];
  var utvalg = function (v) { return laget.filter(VISNINGER.filter(function (x) { return x[0] === v; })[0][2]); };
  // Smale hamstere får smale plasser, men aldri så smalt at et vanlig mobilbilde blir kuttet stygt.
  function bredde(m) { var t = typer.filter(function (h) { return h.id === m.hamster; })[0]; return Math.max(.62, Math.min(.95, t ? t.bredde : .75)); }

  function flis(m) {
    var navn = m.navn || m.hamsterNavn || 'Helt sin egen';
    return '<li class="hy" style="--b:' + bredde(m) + '">' +
      '<button type="button" class="hy-bilde" data-apne="' + esc(m.id) + '" aria-label="Åpne nummer ' + m.nr + ', ' + esc(navn) + '">' + (m.bilde ? '<img src="' + esc(m.bilde) + '" alt="" loading="lazy">' : '<span>Uten bilde</span>') + '</button>' +
      '<p class="hy-kant"><b>' + m.nr + '</b><span>' + V.delbart(navn) + (m.ordre ? '<br>Til ' + esc(m.ordre.nr) : m.ord ? '<br>«' + esc(m.ord) + '»' : '') + '</span></p>' +
      (kanPublisere() && m.bilde ? '<button type="button" class="hy-vis" data-vis="' + esc(m.id) + '" aria-pressed="' + m.publisert + '" aria-label="' + (m.publisert ? 'Nummer ' + m.nr + ' vises på nettsiden. Ta den bort' : 'Vis nummer ' + m.nr + ' på nettsiden') + '">' + (m.publisert ? 'På nettsiden' : 'Vis på nett<span>siden</span>') + '</button>' : '') + '</li>';
  }
  function kamera(tekst, klasse) { return '<label class="' + klasse + '">' + tekst + '<input class="kun-lest" type="file" accept="image/*" capture="environment" data-nye></label>'; }
  function tegnHylle() {
    if (!rot || !rot.isConnected || !rot.querySelector('.hylle')) return;
    var liste = utvalg(visning), tomt = { brukt: 'Når en hamster fra hylla får en bestilling, står den her.', nett: 'Ingen vises på nettsiden ennå. Trykk «Vis på nettsiden» under en hamster på hylla.' }[visning];
    [].forEach.call(rot.querySelectorAll('[data-visning]'), function (b) { b.setAttribute('aria-pressed', String(b.dataset.visning === visning)); b.querySelector('b').textContent = utvalg(b.dataset.visning).length || ''; });
    rot.querySelector('.hylle').innerHTML = (visning === 'hylla' ? '<li class="hy hy-ny" style="--b:.75">' + kamera(KAMERA + '<span class="knapp knapp-hoved">Ta bilde</span>', 'hy-bilde') +
      '<p class="hy-kant"><b>' + (laget.length ? Math.max.apply(null, laget.map(function (m) { return m.nr; })) + 1 : 1) + '</b><span>ledig plass</span></p></li>' : '') +
      liste.map(flis).join('') + (visning === 'nett' && liste.length > 24 ? '<li class="hy-mange">Nettsiden viser de 24 nyeste av disse.</li>' : '') + (liste.length || visning === 'hylla' ? '<li class="hy-rest" aria-hidden="true"></li>' : '<li class="tomt">' + tomt + '</li>');
  }

  V.side('laget', {
    tittel: 'Laget', meny: 'Laget', roller: ['eier', 'verksted', 'hekler'],
    tegn: function (r, param) {
      var min = ++gang;
      return Promise.all([V.api('laget'), V.butikkhamstere()]).then(function (s) {
        if (min !== gang) return;      // man rakk å gå videre før svaret kom
        rot = r; laget = s[0].laget; typer = s[1];
        rot.innerHTML = '<div class="side-hode"><div><h1>Laget</h1><p>Ta bilde av hamstere som ingen har bestilt ennå. De får hvert sitt nummer og står på hylla til noen bestiller.</p></div>' +
          '<label class="knapp">Hent bilder du har tatt<input class="kun-lest" type="file" accept="image/*" multiple data-nye></label></div>' +
          '<div class="faner" role="group" aria-label="Vis">' + VISNINGER.map(function (v) { return '<button type="button" data-visning="' + v[0] + '">' + v[1] + ' <b></b></button>'; }).join('') + '</div><ol class="hylle"></ol>';
        tegnHylle();
        rot.onclick = klikk;
        rot.onchange = function (e) { if (e.target.matches('[data-nye]')) { var f = [].slice.call(e.target.files); e.target.value = ''; taImot(f); } };
        if (ko.length) visKo();          // økta gikk ut midt i: bildene er ikke borte
        else if (param) { var m = laget.filter(function (x) { return String(x.nr) === param; })[0]; if (m) apne(m); }
      });
    },
    forlat: function () { gang++; if (rot) rot.onclick = rot.onchange = null; }
  });
  function finn(id) { return laget.filter(function (m) { return m.id === id; })[0]; }
  function bytt(m) { laget = laget.map(function (x) { return x.id === m.id ? m : x; }); tegnHylle(); return m; }
  function klikk(e) {
    var b = e.target.closest('[data-visning],[data-apne],[data-vis]'); if (!b) return;
    if (b.dataset.visning) { visning = b.dataset.visning; tegnHylle(); }
    else if (b.dataset.apne) apne(finn(b.dataset.apne));
    else visPaNett(finn(b.dataset.vis), b);
  }
  function visPaNett(m, knapp) {
    var pa = !m.publisert; knapp.disabled = true;
    return V.api('laget_lagre', { id: m.id, publisert: pa }).then(function (ny) {
      bytt(ny); var b = rot.querySelector('[data-vis="' + m.id + '"]'); if (b) b.focus();
      V.si(pa ? 'Nummer ' + m.nr + ' vises på nettsiden innen ett minutt. Står det en kundes ord på magen, må kunden ha sagt ja. Merkelappen må ikke være med på bildet.' : 'Nummer ' + m.nr + ' er tatt bort fra nettsiden.', { angre: function () { V.api('laget_lagre', { id: m.id, publisert: !pa }).then(bytt, V.siFeil); } });
    }, function (e) { knapp.disabled = false; V.siFeil(e); });
  }

  // ---------- Nye bilder: ett trykk per hamster. Sendingen går i bakgrunnen, så man kan ta neste med en gang. ----------
  var ko = [], nye = [], antall = 0, igang = 0, boks = null, lagetAv = '', sending = Promise.resolve(), lagring = Promise.resolve();
  function taImot(liste, istedet) {
    if (!ko.length && !istedet) { antall = 0; nye = []; }
    liste.forEach(function (fil) {
      var b = { fil: fil, url: URL.createObjectURL(fil) };
      b.sendt = sending = sending.catch(function () {}).then(function () { return V.lagreBilde(fil); });
      b.sendt.catch(function (e) { if (e.kode === 'kode') { b.stopp = e.message; if (boks && ko[0] === b) visKo(); } });       // andre feil vises når den skal på hylla
      ko.push(b); antall++;
    });
    if (ko.length) visKo();
  }
  function lagre(b, type) {
    igang++;
    var jobb = lagring = lagring.catch(function () {}).then(function () { return b.sendt.catch(function () { return V.lagreBilde(b.fil); }); }).then(function (r) {
      return V.api('laget_lagre', { hamster: type, bildePath: r.path, lagetAv: b.av });
    }).then(function (m) { URL.revokeObjectURL(b.url); laget.unshift(m); nye.push(m.nr); tegnHylle(); return m; });
    jobb.catch(function () {}).then(function () { igang--; });
    return jobb;
  }
  function visKo() {
    if (!boks) {
      boks = document.createElement('dialog'); boks.className = 'boks hy-boks'; boks.setAttribute('aria-labelledby', 'hyT'); document.body.appendChild(boks);
      boks.addEventListener('close', function () { boks.remove(); boks = null; ko.forEach(function (b) { URL.revokeObjectURL(b.url); }); ko = V.meg ? [] : ko; });
      boks.addEventListener('change', function (e) { if (!e.target.matches('[data-nye]')) return; var f = [].slice.call(e.target.files), bort = f.length && ko[0] && ko[0].stopp; e.target.value = ''; if (bort) { URL.revokeObjectURL(ko.shift().url); antall--; } taImot(f, bort); });
      boks.showModal();
    }
    var b = ko[0], nr = antall - ko.length + 1, navn = laget.map(function (m) { return m.lagetAv; }).filter(function (n, i, a) { return n && a.indexOf(n) === i; });
    if (V.meg.rolle === 'hekler' && !lagetAv) lagetAv = V.meg.navn.slice(0, 40);
    var hopp = '<button type="button" class="knapp" data-hopp>' + (ko.length > 1 ? 'Hopp over dette' : 'Avbryt') + '</button>';
    if (b.stopp) boks.innerHTML = '<div class="hy-velg"><img class="hy-foto" src="' + b.url + '" alt="Bildet du tok"><div><h2 id="hyT" tabindex="-1">Dette bildet kan ikke brukes</h2><p>' + esc(b.stopp) + '</p></div></div><div class="boks-knapper">' + kamera('Ta et nytt bilde', 'knapp knapp-hoved') + hopp + '</div>';
    else boks.innerHTML = '<div class="hy-velg"><img class="hy-foto" src="' + b.url + '" alt="Bildet du tok"><div>' + (antall > 1 ? '<p>Bilde ' + nr + ' av ' + antall + '</p>' : '') + '<h2 id="hyT" tabindex="-1">Hvem ligner den mest på?</h2><p class="hjelp">Trykk på én, så står den på hylla.</p>' + (b.feil ? '<p class="feil" role="alert">' + esc(b.feil) + '</p>' : '') + '</div></div>' +
      '<div class="hy-typer">' + typer.map(function (h) { return '<button type="button" data-type="' + esc(h.id) + '"><img src="' + esc(h.bilde) + '" alt=""><span>' + esc(h.navn.replace(/hamsteren$/, '')) + '</span></button>'; }).join('') + '<button type="button" data-type="" class="hy-egen"><span>Den ligner ingen av dem</span></button></div>' +
      '<div class="felt"><label for="hyAv">Laget av (valgfritt)</label><input id="hyAv" aria-describedby="hyAvH" list="hyNavn" maxlength="40" autocomplete="off" value="' + esc(lagetAv) + '"><datalist id="hyNavn">' + navn.map(function (n) { return '<option value="' + esc(n) + '">'; }).join('') + '</datalist><p class="hjelp" id="hyAvH">Vises bare her i verkstedet.</p></div>' +
      '<div class="boks-knapper">' + hopp + '</div>';
    boks.scrollTop = 0; boks.querySelector('h2').focus();
    boks.onclick = function (e) {
      var t = e.target.closest('[data-type],[data-hopp]'); if (!t) return;
      var av = boks.querySelector('#hyAv'); if (av) b.av = lagetAv = av.value.trim();
      ko.splice(ko.indexOf(b), 1);       // ikke bare den første, for et bilde som ikke kom frem, kan ha lagt seg foran
      if (t.hasAttribute('data-hopp')) { if (!ko.length && !nye.length && !igang) return boks.close(); return ko.length ? visKo() : ferdig(); }
      b.jobb = lagre(b, t.dataset.type);
      // Kom det ikke frem, ligger bildet først i bunken igjen. Var man logget ut, venter det til man er inne.
      b.jobb.catch(function (e) { ko.unshift(b); b.feil = b.stopp || e.status === 401 ? '' : e.message; if (!boks || boks.querySelector('.hy-ferdig')) V.naarInne(visKo); V.siFeil(e); });
      if (ko.length) visKo(); else ferdig(b.jobb);
    };
  }
  // «4», «4 og 5», «4 til 7» eller «4, 5 og 7» når noen andre fikk et nummer midt imellom
  function numrene() {
    var n = nye.slice().sort(function (a, b) { return a - b; }), siste = n[n.length - 1];
    return n.length > 2 && siste - n[0] === n.length - 1 ? n[0] + ' til ' + siste : n.join(', ').replace(/, (\d+)$/, ' og $1');
  }
  function ferdig(jobb) {
    var n = antall;
    boks.innerHTML = '<div class="hy-ferdig"><p class="hy-kant hy-stor"><b>…</b></p><h2 id="hyT" tabindex="-1" role="status">Setter ' + (n > 1 ? 'dem' : 'den') + ' på hylla …</h2><p class="hy-si"></p>' +
      '<div class="boks-knapper">' + kamera('Ta bilde av neste', 'knapp knapp-hoved') + '<button type="button" class="knapp" data-lukk>Ferdig</button></div></div>';
    boks.querySelector('h2').focus();
    boks.onclick = function (e) { if (e.target.closest('[data-lukk]')) boks.close(); };
    var side = boks.firstChild;
    (jobb || lagring).then(function () {
      if (!side.isConnected) return;
      side.querySelector('b').textContent = numrene();
      side.querySelector('.hy-stor').classList.toggle('hy-flere', nye.length > 1);
      side.querySelector('h2').textContent = nye.length > 1 ? nye.length + ' nye står på hylla.' : 'Den fikk nummer ' + nye[0] + '.';
      side.querySelector('.hy-si').textContent = nye.length > 1 ? 'Skriv tallene på hver sin lapp og fest dem på hamsterne, så finner dere dem igjen.' : 'Skriv tallet på en lapp og fest den på hamsteren, så finner dere den igjen.';
    }, function () { /* vises av visKo */ });
  }

  // ---------- Én hamster ----------
  function apne(m) {
    var d = document.createElement('dialog'), sjef = kanPublisere(); d.className = 'boks hy-en'; d.setAttribute('aria-labelledby', 'heT'); d.setAttribute('aria-describedby', 'heOm');
    d.innerHTML = '<form method="dialog" novalidate>' + (m.bilde ? '<img src="' + esc(m.bilde) + '" alt="Bilde av nummer ' + m.nr + '">' : '') + '<div class="hy-en-felt"><h2 id="heT">Nummer ' + m.nr + '</h2>' +
      '<p id="heOm">' + (m.ordre ? 'Brukt til bestilling <a href="#ordre/' + esc(m.ordre.id) + '" data-lukk>' + esc(m.ordre.nr) + '</a>.' : 'Står på hylla. Når noen bestiller en som ligner' + (m.ord ? ', med akkurat de samme ordene' : '') + ', får dere tilbud om å bruke den.') + '</p>' +
      '<div class="felt"><label for="heType">Ligner mest på</label><select id="heType" name="hamster"><option value="">Ingen av dem</option>' + typer.map(function (h) { return '<option value="' + esc(h.id) + '"' + (h.id === m.hamster ? ' selected' : '') + '>' + esc(h.navn) + '</option>'; }).join('') + '</select></div>' +
      (m.ordre ? '' : '<div class="felt"><label for="heOrd">Står det noe på magen?</label><input id="heOrd" aria-describedby="heOrdH" name="ord" maxlength="40" autocomplete="off" spellcheck="false" value="' + esc(m.ord) + '"><p class="hjelp" id="heOrdH">Skriv ordene akkurat slik de er brodert. La det stå tomt hvis magen er bar.</p></div>') +
      '<div class="felt"><label for="heNavn">Navn (valgfritt)</label><input id="heNavn" aria-describedby="heNavnH" name="navn" maxlength="40" autocomplete="off" value="' + esc(m.navn) + '"><p class="hjelp" id="heNavnH">Står under bildet på nettsiden.</p></div>' +
      '<div class="felt"><label for="heAv">Laget av (valgfritt)</label><input id="heAv" aria-describedby="heAvH" name="lagetAv" maxlength="40" autocomplete="off" value="' + esc(m.lagetAv) + '"><p class="hjelp" id="heAvH">Vises bare her i verkstedet.</p></div>' +
      '<div class="felt"><label for="heNotat">Notat (valgfritt)</label><textarea id="heNotat" name="notat" rows="2" maxlength="500">' + esc(m.notat) + '</textarea></div>' +
      (sjef && m.bilde ? '<div class="felt"><label class="hake"><input type="checkbox" name="publisert"' + (m.publisert ? ' checked' : '') + '> Vis på nettsiden</label><p class="hjelp">Står det en kundes ord på magen, må kunden ha sagt ja først. Merkelappen må ikke være med på bildet, for koden på den åpner hilsenen.</p></div>' : '') +
      '<p class="feil" role="alert" hidden></p>' +
      '<div class="boks-knapper"><button type="button" class="knapp" data-lukk>Lukk</button><button type="submit" class="knapp knapp-hoved">Lagre</button></div>' +
      '<div class="hy-mer"><label class="lenke">Bytt bilde<input class="kun-lest" type="file" accept="image/*" data-bytt></label>' +
      (sjef && m.bilde ? '<a class="lenke" href="#hamstere/_ny/' + m.nr + '" data-lukk>Bruk som eksempel i butikken</a>' : '') +
      (m.ordre && ['sendt', 'avbestilt'].indexOf(m.ordre.steg) < 0 ? '<button type="button" class="lenke" data-tilbake>Sett tilbake på hylla</button>' : '') +
      (!m.ordre && (sjef || (m.lagtInnAv === V.meg.id && Date.now() - new Date(m.laget) < 864e5)) ? '<button type="button" class="lenke" data-slett>Slett</button>' : '') + '</div></div></form>';
    document.body.appendChild(d);
    var f = d.querySelector('form'), feil = f.querySelector('.feil');
    var send = function (data, sagt) {
      feil.hidden = true;
      return V.api('laget_lagre', Object.assign({ id: m.id }, data)).then(function (ny) { bytt(ny); d.close(); if (sagt) V.si(sagt); return ny; }, function (e) { if (e.status === 401) return; feil.textContent = e.message; feil.hidden = false; });
    };
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var v = {}; [].forEach.call(f.elements, function (el) { if (el.name) v[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
      send(v, 'Lagret.');
    });
    d.addEventListener('click', function (e) {
      var t = e.target.closest('[data-lukk],[data-tilbake],[data-slett]'); if (!t) return;
      if (t.hasAttribute('data-lukk')) d.close();
      else if (t.hasAttribute('data-tilbake')) { var gammel = m.ordre.id; send({ ordre: '' }).then(function (ny) { if (ny) V.si('Nummer ' + m.nr + ' står på hylla igjen.', { angre: function () { V.api('laget_lagre', { id: m.id, ordre: gammel }).then(bytt, V.siFeil); } }); }); }
      else V.api('laget_slett', { id: m.id }).then(function (r) {
        laget = r.laget; tegnHylle(); d.close();
        V.si('Nummer ' + m.nr + ' er slettet.', { angre: function () { V.api('laget_lagre', { hamster: m.hamster, navn: m.navn, ord: m.ord, lagetAv: m.lagetAv, notat: m.notat, bildePath: m.bildePath }).then(function (ny) { laget.unshift(ny); tegnHylle(); V.si('Den er tilbake, nå som nummer ' + ny.nr + '.'); }, V.siFeil); } });
      }, function (e) { if (e.status === 401) return; feil.textContent = e.message; feil.hidden = false; });
    });
    f.querySelector('[data-bytt]').addEventListener('change', function (e) {
      var fil = e.target.files[0]; if (!fil) return; e.target.parentNode.firstChild.data = 'Sender bildet …';
      V.lagreBilde(fil).then(function (r) { return send({ bildePath: r.path }, 'Nummer ' + m.nr + ' har fått nytt bilde.'); }).catch(function (er) { e.target.parentNode.firstChild.data = 'Bytt bilde'; if (er.status === 401) return; feil.textContent = er.message; feil.hidden = false; });
    });
    d.addEventListener('close', function () { d.remove(); });
    d.showModal(); d.querySelector('h2').tabIndex = -1; d.querySelector('h2').focus();
  }
})();
