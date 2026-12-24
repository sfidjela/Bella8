/* Tall: et korsstingsmønster der ett kryss er én bestilling. Rødt garn er den varme nettsiden, blått er den frekke.
   Tabellene er selve mønsteret, så antallet står alltid ved siden av kryssene. #tall/ekte og #tall/prove. Bare for eiere. */
'use strict';
(function () {
  var esc = V.esc, DAGER = ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag'];

  function pluss(dato, n) { var d = new Date(dato + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function kryss(n, farge, pr) { return ('<i class="k-' + farge + '"></i>').repeat(Math.ceil(n / pr)); }
  /* Mange bestillinger: da er ett kryss fem eller ti, så rekka ikke blir uendelig lang. */
  function skala(tall) { var m = Math.max.apply(null, tall.concat(0)); return m > 400 ? 10 : m > 120 ? 5 : 1; }
  function delt(rader, pr) { var v = rader.filter(function (r) { return r.side === 'varm'; }).length; return kryss(v, 'varm', pr) + kryss(rader.length - v, 'frekk', pr); }
  function sum(rader) { return rader.reduce(function (s, r) { return s + (r.betaling === 'refundert' ? 0 : r.sum); }, 0); }
  function rekke(navn, under, kryssene, antall, etter, cls) {
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><th scope="row">' + navn + (under ? '<span>' + under + '</span>' : '') + '</th><td class="kryss" aria-hidden="true">' + kryssene + '</td><td class="tall-n">' + antall + (etter ? '<span>' + etter + '</span>' : '') + '</td></tr>';
  }
  function tabell(tittel, rader) { return '<table class="monster"><caption class="kun-lest">' + tittel + '</caption><tbody>' + rader.join('') + '</tbody></table>'; }

  function ukedatoer(fra) {
    var til = pluss(fra, 6), kort = { day: 'numeric', month: 'short' };
    return (fra.slice(5, 7) === til.slice(5, 7) ? +fra.slice(8) + '.' : V.dato(fra, kort)) + '–' + V.dato(til, kort);
  }
  var GARN = '<p class="tall-garn"><span><i class="k-varm"></i>Den varme siden</span><span><i class="k-frekk"></i>Den frekke siden</span></p>';

  // ---------- Fila til regnskapet ----------
  var BETALING = { test: 'Prøve, ingen betaling', venter: 'Ikke betalt', betalt: 'Betalt', refundert: 'Betalt tilbake' };
  /* Semikolon og BOM, så norsk Excel åpner den rett. Felt som kan leses som formler, får en apostrof foran. */
  function celle(v) { v = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[";\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function norsk(d) { return d ? d.slice(8, 10) + '.' + d.slice(5, 7) + '.' + d.slice(0, 4) : ''; }
  V.regnskap = function (rader) {
    return '\ufeff' + [['Ordrenummer', 'Dato', 'Nettside', 'Hvilken hamster', 'Pris hamster', 'Pris ord', 'Pris frakt', 'Sum', 'Betaling', 'Betalingsreferanse', 'Sendt', 'Avbestilt']].concat(rader.map(function (r) {
      return [r.nr, norsk(r.dato), r.side === 'frekk' ? 'Den frekke' : 'Den varme', r.type, r.hamster, r.brodering, r.frakt, r.sum, BETALING[r.betaling] || r.betaling, r.betalingsref, norsk(r.sendt), norsk(r.avbestilt)];
    })).map(function (l) { return l.map(celle).join(';'); }).join('\r\n') + '\r\n';
  };
  function perioder(idag) {
    var aar = +idag.slice(0, 4), mnd = +idag.slice(5, 7), ut = [];
    for (var i = 0; i < 4; i++) {
      var forste = new Date(Date.UTC(aar, mnd - 1 - i, 1)), siste = new Date(Date.UTC(aar, mnd - i, 0)), navn = forste.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
      ut.push([forste.toISOString().slice(0, 10) + ' ' + siste.toISOString().slice(0, 10), navn.charAt(0).toUpperCase() + navn.slice(1)]);
    }
    return ut.concat([[aar + '-01-01 ' + aar + '-12-31', 'Hele ' + aar], [(aar - 1) + '-01-01 ' + (aar - 1) + '-12-31', 'Hele ' + (aar - 1)], ['', 'Alt fra begynnelsen']]);
  }

  // ---------- Ventelisten ----------
  function venteliste(rot) {
    return V.api('venteliste').then(function (r) {
      var l = r.venteliste, n = l.length, frekk = l.filter(function (v) { return v.side === 'frekk'; }).length, kilder = {}, el = document.createElement('section');
      l.forEach(function (v) { kilder[v.fra] = (kilder[v.fra] || 0) + 1; });
      var navn = Object.keys(kilder).sort(function (a, b) { return kilder[b] - kilder[a]; }), prK = skala(navn.map(function (k) { return kilder[k]; }));
      el.className = 'lapp tall-vent'; el.setAttribute('aria-labelledby', 'tVent');
      el.innerHTML = '<h2 id="tVent">Ventelisten</h2>' + (!n ? '<p>Ingen har skrevet seg på ennå. De gjør det på forsiden, så lenge butikken er stengt med kode.</p>' :
        '<p class="tall-setning">' + V.flertall(n, 'person', 'personer') + ' vil vite når dere åpner. ' + (n - frekk) + ' fra den varme siden og ' + frekk + ' fra den frekke.</p>' +
        (navn.length > 1 || navn[0] ? '<h3>Hvor de kom fra</h3>' + tabell('Påmeldinger per post', navn.map(function (k) { return rekke(k ? esc(k) : 'Uten merke', '', kryss(kilder[k], 'mose', prK), kilder[k]); })) +
          (prK > 1 ? '<p class="hjelp">Her er ett kryss ' + (prK === 5 ? 'fem' : 'ti') + ' påmeldinger.</p>' : '') : '') +
        '<p class="hjelp">Vil dere vite hvilken post som virker, legger dere til et merke i lenken: <b>?fra=post5-a</b>. Bruk små bokstaver, tall og bindestrek.</p>' +
        '<p>Skriv til dem når dere åpner. Lim adressene inn i feltet for <b>blindkopi</b>, så ser de ikke hverandre. Slett listen etterpå, for det har vi lovet dem.</p>' +
        '<div class="knapper"><button type="button" class="knapp" data-kopi>Kopier adressene</button><button type="button" class="knapp knapp-farlig" data-slett>Slett listen</button></div>');
      rot.appendChild(el); if (!n) return;
      el.querySelector('[data-kopi]').onclick = function () {
        navigator.clipboard.writeText(l.map(function (v) { return v.epost; }).join(', ')).then(function () { V.si('Kopiert ' + V.flertall(n, 'adresse', 'adresser') + '.'); }, V.siFeil);
      };
      el.querySelector('[data-slett]').onclick = function () {
        V.sporr({ tittel: 'Slette ventelisten?', farlig: true, ja: 'Slett for godt', nei: 'Behold den', html: '<p>' + V.flertall(n, 'adresse', 'adresser') + ' slettes. <b>Dette kan ikke angres.</b> Har dere skrevet til alle?</p>',
          utfor: function () { return V.api('venteliste', { slett: l.map(function (v) { return v.epost; }) }); }
        }).then(function (svar) { if (svar) { el.remove(); V.si('Listen er slettet.'); return venteliste(rot); } }).catch(V.siFeil);
      };
    });
  }

  // ---------- Siden ----------
  function tegn(rot, param) {
    return Promise.all([V.api('tall', { prove: param === 'prove' }), V.api('hamstere'), V.api('idag')]).then(function (r) {
      var t = r[0], prove = param === 'prove' || (param !== 'ekte' && !t.harEkte);
      return Promise.all([prove === (param === 'prove') ? t : V.api('tall', { prove: prove })]).then(function (s) {
        return V.api('eksport', { prove: prove, fra: s[0].uker[0].fra }).then(function (e) { bygg(rot, prove, s[0], r[1].hamstere, r[2], e.rader); return venteliste(rot).catch(V.siFeil); });
      });
    });
  }
  function bygg(rot, prove, t, hamstere, idag, alle) {
    var i = function (rader, fra, til) { return rader.filter(function (r) { return r.dato >= fra && r.dato <= til; }); };
    var rader = alle.filter(function (r) { return !r.avbestilt; }), denne = t.uker[t.uker.length - 1], uka = i(rader, denne.fra, pluss(denne.fra, 6));
    var sendtUka = rader.filter(function (r) { return r.sendt >= denne.fra; }).length;
    // Mønsteret begynner den uka den første bestillingen kom, så det ikke er fullt av tomme rekker.
    var forste = t.uker.findIndex(function (u) { return u.bestillinger; }), uker = t.uker.slice(forste < 0 ? 11 : forste).reverse();
    var pr = skala(uker.map(function (u) { return u.bestillinger; })), prH = skala(t.hamstere.map(function (h) { return h.antall; })), prS = skala([t.sider.varm, t.sider.frekk]);
    var over = idag.ordrer.filter(function (o) { return o.prove === prove && !o.vent && o.dagerIgjen !== null && o.dagerIgjen < 0; }).length, iTide = t.sendt - t.forSent;
    var ett = function (n) { return n === 1 ? '' : '<p class="hjelp">Her er ett kryss ' + (n === 5 ? 'fem' : 'ti') + ' bestillinger.</p>'; };
    var uvalgt = hamstere.filter(function (h) { return h.aktiv && !t.hamstere.some(function (v) { return v.id === h.id; }); }), bilder = {};
    hamstere.forEach(function (h) { bilder[h.id] = h.bilde; });

    rot.innerHTML = '<div class="side-hode"><div><h1>Tall</h1><p>' + (prove ? 'Ett kryss er én prøvebestilling. Kronene er ikke ekte, for ingen har betalt.' : 'Ett kryss er én bestilling. De som er avbestilt, er ikke med, og heller ikke kroner som er betalt tilbake.') + '</p></div></div>' +
      '<div class="faner"><button type="button" data-vis="ekte" aria-pressed="' + !prove + '">Ekte bestillinger</button><button type="button" data-vis="prove" aria-pressed="' + prove + '">Prøvebestillinger</button></div>' +
      (!t.bestillinger ? '<div class="tomt"><h2>' + (prove ? 'Ingen prøvebestillinger' : 'Ingen ekte bestillinger ennå') + '</h2><p>' + (prove ? 'Bestill en hamster på nettsiden for å prøve, så kommer det første krysset her.' : 'Det første krysset kommer når noen har bestilt og betalt.') + '</p></div>' :

      '<div class="tall-ark"><div><section class="lapp" aria-labelledby="tUka"><h2 id="tUka">Uka så langt</h2><p class="tall-setning">' + V.flertall(uka.length, 'bestilling', 'bestillinger') + ' for ' + V.kr(sum(uka)) + '. ' + (sendtUka ? V.flertall(sendtUka, 'pakke', 'pakker') + ' sendt.' : 'Ingen pakker sendt ennå.') + '</p>' + GARN +
        tabell('Bestillinger per dag denne uka', DAGER.map(function (d, n) { var dato = pluss(denne.fra, n), dag = i(uka, dato, dato); return dato > idag.idag ? rekke(d, '', '', '', '', 'er-senere') : rekke(d, '', delt(dag, pr), dag.length, '', dato === idag.idag ? 'er-idag' : ''); })) + '</section>' +

      '<section class="lapp tall-hamstere" aria-labelledby="tHam"><h2 id="tHam">Hamsterne folk velger</h2>' + ett(prH) +
        tabell('Bestillinger per hamster', t.hamstere.map(function (h) { return rekke('<div class="tall-hamster">' + (bilder[h.id] ? '<img src="' + esc(bilder[h.id]) + '" alt="" width="36" height="44" loading="lazy">' : '') + esc(h.navn) + '</div>', '', kryss(h.antall, 'mose', prH), h.antall); })) +
        (uvalgt.length ? '<p class="hjelp">Ikke valgt ennå: ' + uvalgt.map(function (h) { return esc(h.navn); }).join(', ') + '.</p>' : '') + '</section></div>' +

      '<div><section class="lapp" aria-labelledby="tUker"><h2 id="tUker">Uke for uke</h2>' + GARN + ett(pr) +
        tabell('Bestillinger per uke', uker.map(function (u) { return rekke('Uke ' + u.uke, ukedatoer(u.fra), delt(i(rader, u.fra, pluss(u.fra, 6)), pr), u.bestillinger, V.kr(u.sum)); })) +
        (uker.length < 3 ? '<p class="hjelp">Mønsteret får en ny rekke hver uke, og viser de siste tolv.</p>' : '') + '</section>' +

      '<section class="lapp" aria-labelledby="tSide"><h2 id="tSide">Den varme eller den frekke?</h2>' + ett(prS) + tabell('Bestillinger per nettside', [rekke('Den varme', '', kryss(t.sider.varm, 'varm', prS), t.sider.varm), rekke('Den frekke', '', kryss(t.sider.frekk, 'frekk', prS), t.sider.frekk)]) + '</section>' +

      '<section class="lapp" aria-labelledby="tFrist"><h2 id="tFrist">Holder vi fristen?</h2>' + (t.sendt
        ? '<p class="tall-setning">' + (t.forSent ? iTide + ' av ' + t.sendt + ' ble sendt i tide.' : t.sendt === 1 ? 'Ja. Den ene som er sendt, gikk i tide.' : 'Ja. Alle ' + t.sendt + ' som er sendt, gikk i tide.') + '</p>' + (t.snittDager !== null ? '<p>Det tar ' + String(t.snittDager).replace('.', ',') + (+t.snittDager === 1 ? ' dag' : ' dager') + ' i snitt fra vi har adressen til pakken er sendt.</p>' : '')
        : '<p>Det vet vi når den første pakken er sendt.</p>') +
        (over ? '<p class="feil">' + V.flertall(over, 'bestilling', 'bestillinger') + ' er over fristen nå. <a href="#idag">Se ' + (over === 1 ? 'den' : 'dem') + '</a></p>' : '<p>Ingen er over fristen nå.</p>') + '</section>' +

      '<section class="lapp" aria-labelledby="tRegn"><h2 id="tRegn">Til regnskapet</h2><form><p>' + (prove ? 'Prøvebestillinger skal ikke i regnskapet, men du kan se hvordan fila blir.' : 'En fil som åpnes i Excel, eller sendes til den som fører regnskapet. Uten navn og adresser.') + '</p>' +
        '<div class="felt"><label for="tPer">Hvilken periode?</label><select id="tPer" name="periode">' + perioder(idag.idag).map(function (p) { return '<option value="' + p[0] + '">' + p[1] + '</option>'; }).join('') + '</select><p class="feil" role="alert" hidden></p></div><div class="knapper"><button type="submit" class="knapp">Last ned fila</button></div></form></section></div></div>') +

      (prove && (t.bestillinger || t.avbestilt) ? '<section class="tall-rydd" aria-labelledby="tRydd"><div><h2 id="tRydd">Ferdig med å prøve?</h2><p>Rydd bort prøvene før dere åpner for ekte bestillinger. Da er matta tom og klar.</p></div><button type="button" class="knapp knapp-farlig" data-rydd>Rydd bort alle prøvebestillinger</button></section>' : '');

    [].forEach.call(rot.querySelectorAll('[data-vis]'), function (b) { b.onclick = function () { V.ga('tall', b.dataset.vis); }; });
    var form = rot.querySelector('form'), rydd = rot.querySelector('[data-rydd]');
    if (form) form.onsubmit = function (e) {
      e.preventDefault();
      var p = form.elements.periode.value.split(' '), b = form.querySelector('[type=submit]'), f = form.querySelector('.feil'), navn = form.elements.periode.selectedOptions[0].textContent;
      b.disabled = true; f.hidden = true;
      V.api('eksport', p[1] ? { prove: prove, fra: p[0], til: p[1] } : { prove: prove }).then(function (svar) {
        b.disabled = false;
        if (!svar.rader.length) { f.textContent = 'Ingen bestillinger i denne perioden. Velg en annen.'; f.hidden = false; return; }
        var a = document.createElement('a'), url = URL.createObjectURL(new Blob([V.regnskap(svar.rader)], { type: 'text/csv;charset=utf-8' }));
        a.href = url; a.download = (prove ? 'prove-' : '') + 'heklahamster-' + navn.toLowerCase().replace(/ /g, '-') + '.csv'; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
        V.si('Lastet ned ' + V.flertall(svar.rader.length, 'bestilling', 'bestillinger') + '.');
      }).catch(function (feil) { b.disabled = false; V.siFeil(feil); });
    };
    if (rydd) rydd.onclick = function () {
      var n = t.bestillinger + t.avbestilt;
      V.sporr({
        tittel: n === 1 ? 'Slette prøvebestillingen?' : 'Slette alle ' + n + ' prøvebestillingene?', farlig: true, ja: 'Slett dem for godt', nei: 'Behold dem',
        html: '<p>Navn, adresser, hilsener og meldinger slettes for godt. <b>Dette kan ikke angres.</b> Lappene med QR-koder som er skrevet ut, slutter å virke.</p><p class="hjelp">Ekte bestillinger og hamsterne på hylla blir ikke rørt.</p>',
        felt: [{ navn: 'ord', ledetekst: 'Skriv «rydd» for å være sikker', maks: 10 }],
        utfor: function (v) {
          if (!/^\s*«?rydd»?\s*$/i.test(v.ord)) { var f = new Error('Skriv ordet rydd, så sletter vi dem.'); f.felt = 'ord'; return Promise.reject(f); }
          return V.api('rydd_prove');
        }
      }).then(function (svar) { if (svar) return V.oppdater().then(function () { V.si(V.flertall(svar.slettet, 'prøvebestilling', 'prøvebestillinger') + ' er borte.'); V.tegnMeny(); var h = rot.querySelector('h1'); h.tabIndex = -1; h.focus(); }); }).catch(V.siFeil);
    };
  }

  V.side('tall', { tittel: 'Tall', meny: 'Tall', roller: ['eier'], tegn: tegn });
})();
