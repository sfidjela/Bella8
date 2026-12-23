/* Utskrift: #utskrift/<id,id,…> og #utskrift/brodere.
   Fire slags papir: lappen rundt halsen, adresselappen, verkstedlappen og broderilisten. Alt på arkene er målt i --mm,
   så det man ser på skjermen er det som kommer ut av skriveren.
   Etter utskriften spør siden om lappene kom ut. Først da merkes bestillingen som skrevet ut. */
'use strict';
(function () {
  var esc = V.esc, LANG = { weekday: 'long', day: 'numeric', month: 'long' };
  var PAPIR = [
    { id: 'hals', navn: 'Hamsterlapp', om: 'Henger rundt halsen. QR-koden åpner hilsenen.', rad: 3, hoyde: 85, privat: true },
    { id: 'adresse', navn: 'Adresselapp', om: 'Limes på pakken. Sier ikke hva som er inni.', rad: 2, hoyde: 68, privat: true },
    { id: 'gang', navn: 'Verkstedlapp', om: 'Følger hamsteren mens den lages. Uten navn og adresse.', rad: 2, hoyde: 136 },
    { id: 'broder', navn: 'Broderiliste', om: 'Alle ordene som skal sys, store og med rute til å krysse av.' }
  ];
  var ARKHOYDE = 272, PER_LISTE = 9;                       // millimeter til lapper på et A4-ark, og linjer på broderilisten
  var ordrer = [], valgt = {}, lenker = {}, firma = {}, visFirma = true, liste = false, papir = {};      // papir: hvilke av de to lappene hver bestilling har fått på dette besøket

  // ---------- Små deler ----------
  /* QR-koden som én svart flate, så det ikke blir glipper mellom rutene på papiret. Den hvite kanten er med. */
  function qr(tekst) {
    var q = qrcode(0, 'M'), d = '', n, r, c, fra;
    q.addData(tekst); q.make(); n = q.getModuleCount();
    for (r = 0; r < n; r++) for (c = 0; c < n; c++) if (q.isDark(r, c)) {
      fra = c; while (c < n && q.isDark(r, c)) c++;
      d += 'M' + fra + ' ' + r + 'h' + (c - fra) + 'v1h' + (fra - c) + 'z';
    }
    return '<svg class="ut-qr" viewBox="-4 -4 ' + (n + 8) + ' ' + (n + 8) + '" shape-rendering="crispEdges" role="img" aria-label="QR-kode"><path fill="#fff" d="M-4-4h' + (n + 8) + 'v' + (n + 8) + 'h-' + (n + 8) + 'z"/><path fill="#000" d="' + d + '"/></svg>';
  }
  function bilde(v) { return /^\/(assets|bilder)\/[\w./-]+$/.test(v || '') ? v : ''; }     // bare våre egne bilder
  function stempel(o) { return o.prove ? '<p class="ut-prove">PRØVE</p>' : ''; }
  function frist(o) { return o.frist ? V.dato(o.frist, LANG) : ''; }
  /* Tekst som gjøres mindre til den får plass: største og minste skrift, og høyden den kan bruke, i millimeter. */
  function pass(cls, tekst, maks, min, hoyde) { return '<p class="' + cls + '" data-maks="' + maks + '" data-min="' + min + '" data-hoyde="' + hoyde + '" style="--fs:' + maks + '">' + esc(tekst) + '</p>'; }

  // ---------- Lappen rundt halsen: lappen er en hamster, og koden er magen ----------
  function straaler() {      // knapphullsting rundt hullet
    var d = 'M30.05 6.4a2.55 2.55 0 1 0 0 .01', i, v; for (i = 0; i < 20; i++) { v = i * Math.PI / 10; d += 'M' + (27.5 + Math.cos(v) * 2.55).toFixed(2) + ' ' + (6.4 + Math.sin(v) * 2.55).toFixed(2) + 'L' + (27.5 + Math.cos(v) * 3.5).toFixed(2) + ' ' + (6.4 + Math.sin(v) * 3.5).toFixed(2); }
    return d;
  }
  var HULL = '<circle cx="27.5" cy="6.4" r="2.1" fill="#fff" stroke="#7d7d7d" stroke-width=".25" stroke-dasharray=".8 .6"/>';
  // Den varme er sydd med én rød tråd, som starter i hullet.
  var VARM = '<svg class="ut-tegning" viewBox="0 0 55 85" aria-hidden="true">' + HULL +
    '<g fill="none" stroke="#b0353a" stroke-width=".72" stroke-linecap="round"><path d="' + straaler() + '" stroke-width=".5"/><g stroke-dasharray="2.1 1.35">' +
    '<path d="M27.7 11.6C34.4 11.5 39.2 13.6 41.6 17.8C47.6 23.4 50.6 32 50.7 43C50.8 56 48.6 65.4 41 66.6C32 67.7 22.8 67.7 14.2 66.7C6.6 65.6 4.2 56.4 4.3 43.4C4.4 32.2 7.2 23.8 13.2 18C15.6 13.8 21 11.7 27.7 11.6"/>' +
    '<path d="M12.6 18.6C8.2 17.6 6.9 12 10.8 9.9C14 8.3 17.2 10.2 18.1 13.2M42.3 18.3C46.8 17.2 47.8 11.4 43.8 9.6C40.6 8.2 37.7 10 36.9 12.9"/>' +
    '<path d="M12.4 67.3C10.6 71 19.4 71.6 21 67.9M33.8 67.9C35.4 71.4 44.4 70.8 42.6 67.1"/></g></g>' +
    '<circle cx="20.4" cy="19.6" r="1.25" fill="#22302a"/><circle cx="34.9" cy="19" r="1.25" fill="#22302a"/><circle cx="20.8" cy="19.2" r=".36" fill="#fff"/><circle cx="35.3" cy="18.6" r=".36" fill="#fff"/>' +
    '<path d="M26.2 20.5C27 19.9 28.3 19.9 29.1 20.5C28.9 21.6 28.2 22.1 27.6 22.1C27 22.1 26.4 21.6 26.2 20.5Z" fill="#b0353a"/><path d="M26.5 23.2H27.5V25H26.5ZM27.8 23.2H28.8V24.8H27.8Z" fill="#fff" stroke="#22302a" stroke-width=".3"/>' +
    '<path d="M14.6 21.2L17.6 21.7M14.8 23.6L17.7 23.2M37.6 21.4L40.6 20.8M37.7 23L40.7 23.3" stroke="#22302a" stroke-width=".32" stroke-linecap="round"/></svg>';
  // Den frekke står oppstilt foran målestreken (ekte centimeter) og holder skiltet sitt.
  var FREKK = '<svg class="ut-tegning" viewBox="0 0 55 85" aria-hidden="true"><g stroke="#171717" stroke-width=".35">' +
    [1, 2, 3, 4, 5].map(function (i) { return '<path d="M0 ' + (67 - i * 10) + 'H55"/>'; }).join('') + '</g>' +
    '<g font-family="Familjen Grotesk, Arial, sans-serif" font-size="2.5" font-weight="700" fill="#171717">' + [2, 3, 4, 5].map(function (i) { return '<text x="1.2" y="' + (66.2 - i * 10) + '">' + i + '</text><text x="53.8" y="' + (66.2 - i * 10) + '" text-anchor="end">' + i + '</text>'; }).join('') + '</g>' +
    '<g fill="#fff" stroke="#171717" stroke-width="1.15" stroke-linejoin="round" stroke-linecap="round">' +
    '<path d="M13.4 17.6C8.4 17.2 6.8 10.8 11 8.9C14.6 7.4 18 10 18.6 13.6M41.8 17.2C46.8 16.4 47.6 10.2 43.4 8.6C39.8 7.3 36.8 10 36.4 13.4"/>' +
    '<path d="M27.6 11.4C36 11.2 41 14 43.2 19C49.4 26 50.2 36 50 46C49.9 54 49 60 46.4 63.4H8.6C6 60 5.1 54.4 5 46.4C4.8 36.2 5.8 26.6 12 19.6C14.2 14.4 19.4 11.6 27.6 11.4Z"/>' +
    '<path d="M12.2 64C11 67.6 20.8 67.8 20.8 64ZM34.2 64C34.2 67.8 44 67.6 42.8 64Z"/></g>' + HULL +
    // tunge øyelokk, et skrått øyebryn og én tann
    '<g fill="#fff" stroke="#171717" stroke-width=".85" stroke-linecap="round" stroke-linejoin="round"><circle cx="20.6" cy="18.8" r="2.5"/><circle cx="34.6" cy="18.8" r="2.5"/></g>' +
    '<circle cx="21.9" cy="19.4" r="1.05" fill="#171717"/><circle cx="35.9" cy="19.4" r="1.05" fill="#171717"/>' +
    '<path d="M18.1 18.8A2.5 2.5 0 0 1 23.1 18.8ZM32.1 18.8A2.5 2.5 0 0 1 37.1 18.8Z" fill="#171717"/><path d="M31.6 14.6L37.4 13.2" stroke="#171717" stroke-width="1" stroke-linecap="round"/>' +
    '<path d="M26.4 20.6H29L27.7 22.1Z" fill="#171717" stroke="#171717" stroke-width=".5" stroke-linejoin="round"/><path d="M27.1 22.9H29V25H27.1Z" fill="#fff" stroke="#171717" stroke-width=".55"/>' +
    '<rect x="8.2" y="26.2" width="38.6" height="38.6" rx=".8" fill="#fff" stroke="#171717" stroke-width="1"/>' +
    '<g fill="#fff" stroke="#171717" stroke-width=".9" stroke-linejoin="round" stroke-linecap="round"><path d="M12.4 26.9C11.6 23.6 13 22.6 14.6 23.2C16 22.3 17.4 22.6 18 23.6C19.8 23.4 20 25.2 19.4 26.9M35.6 26.9C35 25.2 35.2 23.4 37 23.6C37.6 22.6 39 22.3 40.4 23.2C42 22.6 43.4 23.6 42.6 26.9"/></g></svg>';
  function halslapp(o) {
    var f = o.side === 'frekk';
    return '<article class="ut-lapp ut-hals' + (f ? ' er-frekk' : '') + '">' + (f ? FREKK : VARM) +
      (lenker[o.id] ? qr(lenker[o.id]) : '<p class="ut-qr ut-venter">QR-koden settes inn når du skriver ut</p>') +
      '<p class="ut-hals-ord">' + (f ? '<b>Skann meg,</b> det er en hilsen til deg.<small>Jeg vet hvem som sendte meg.</small>' : 'Skann meg, det er en hilsen til deg.') + '</p>' +
      '<p class="ut-hals-nr">' + esc(o.nr) + '</p>' + stempel(o) + '</article>';
  }

  // ---------- Adresselappen: ingenting som røper hva som er i pakken, eller hvem den er fra ----------
  function adresselapp(o) {
    var fra = [visFirma && firma.navn, firma.adresse, [firma.postnr, firma.sted].filter(Boolean).join(' ')].filter(Boolean);
    return '<article class="ut-lapp ut-adresse">' + (fra.length ? '<p class="ut-fra"><b>Avsender</b>' + fra.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</p>' : '') +
      '<div class="ut-til">' + pass('ut-til-navn', o.mottaker, 6.4, 3.2, 15) + pass('ut-til-gate', o.adresse, 5.6, 3.2, 13.4) + pass('ut-til-sted', o.postnr + ' ' + String(o.sted || '').toUpperCase(), 6.8, 3.4, 8.4) + '</div>' +
      '<p class="ut-adresse-nr">' + esc(o.nr) + '</p>' + stempel(o) + '</article>';
  }

  // ---------- Verkstedlappen: et klippekort, likt det på skjermen ----------
  function ganglapp(o) {
    var steg = [['hekle', 'Heklet'], ['brodere', 'Brodert'], ['pakke', 'Pakket']].filter(function (s) { return s[0] !== 'brodere' || o.brodering; }), b = bilde(o.hamster.bilde);
    return '<article class="ut-lapp ut-gang"><ol class="ut-hakk">' + steg.map(function (s) { return '<li' + (o.gjort[s[0]] ? ' class="er-gjort"' : '') + '><svg viewBox="0 0 14 9" aria-hidden="true"><path d="M.4 0L7 8.4L13.6 0"/></svg>' + s[1] + '</li>'; }).join('') + '</ol>' +
      '<p class="ut-klipp">Klipp bort trekanten når det er gjort.</p>' +
      '<div class="ut-gang-topp"><div><p class="ut-gang-nr">' + esc(o.nr) + '</p><p class="ut-gang-navn">' + esc(o.hamster.navn) + '</p><p class="ut-gang-frist">' + (o.frist ? 'Sendes senest<b>' + esc(frist(o)) + '</b>' : 'Fristen kommer når vi har adressen') + '</p></div>' + (b ? '<img src="' + b + '" alt="">' : '') + '</div>' +
      (o.brodering ? '<div class="ut-gang-ord"><p>Ordene på magen</p>' + pass('ut-sydd', o.brodering, 13, 3.4, 38) + '</div>' : '<div class="ut-gang-ord er-tom"><p>Ingen ord på magen</p></div>') +
      '<div class="ut-gang-bunn">' + qr(location.origin + '/verksted/#ordre/' + encodeURIComponent(o.nr)) + '<p>Skann koden, så åpnes bestillingen i verkstedet.</p></div>' + stempel(o) + '</article>';
  }

  // ---------- Broderilisten ----------
  function broderiark(del, side, av) {
    return '<header class="ut-liste-topp"><h2>Skal broderes</h2><p>' + esc(V.dato(new Date(), LANG)) + (av > 1 ? '<br>Ark ' + side + ' av ' + av : '') + '</p></header><p class="ut-liste-hjelp">Skriv ordene nøyaktig slik de står, med store og små bokstaver og tegn. Tell gjerne til slutt.</p>' +
      '<ol class="ut-liste">' + del.map(function (o) {
        return '<li><i class="ut-rute"></i>' + pass('ut-sydd', o.brodering, 10, 3.4, 24) + '<p class="ut-liste-om"><b>' + esc(o.nr) + '</b>' + (o.prove ? '<b class="ut-liste-prove">PRØVE</b>' : '') + '<span>' + esc(o.hamster.navn) + '</span><span>' + V.flertall(V.tegn(o.brodering).length, 'tegn', 'tegn') + '</span>' + (o.frist ? '<span>Sendes senest ' + esc(V.dato(o.frist, { day: 'numeric', month: 'short' })) + '</span>' : '') + '</p></li>';
      }).join('') + '</ol>';
  }

  // ---------- Arkene ----------
  function del(a, n) { var ut = []; for (var i = 0; i < a.length; i += n) ut.push(a.slice(i, i + n)); return ut; }
  function med(id) {
    return ordrer.filter(function (o) { return !o.avbestilt && (id !== 'adresse' || o.harAdresse) && (id !== 'broder' || o.brodering); });
  }
  /* Lappene legges i rader nedover arket, og slag etter slag. Én bestilling får dermed plass på ett ark. */
  function ark() {
    var lag = { hals: halslapp, adresse: adresselapp, gang: ganglapp }, ut = [], igjen = 0;
    PAPIR.forEach(function (p) {
      if (!valgt[p.id] || !p.hoyde) return;
      del(med(p.id), p.rad).forEach(function (rad) {
        if (p.hoyde > igjen) { ut.push(''); igjen = ARKHOYDE; }
        ut[ut.length - 1] += '<div class="ut-rad ut-rad-' + p.id + '">' + rad.map(lag[p.id]).join('') + '</div>'; igjen -= p.hoyde;
      });
    });
    ut = ut.map(function (h) { return h + '<p class="ut-maal"><span></span>Streken skal være 5 cm. Er den kortere, velg 100 % i utskriftsvinduet og skriv ut på nytt.</p>'; });
    if (valgt.broder) { var deler = del(med('broder'), PER_LISTE); deler.forEach(function (d, i) { ut.push(broderiark(d, i + 1, deler.length)); }); }
    return ut;
  }
  function tilpass(bord) {
    bord.classList.add('er-maalt');                       // samme mål hver gang, uansett hvor stor skjermen er
    [].forEach.call(bord.querySelectorAll('[data-maks]'), function (el) {
      var fs = +el.dataset.maks, min = +el.dataset.min;
      el.classList.remove('er-delt'); el.style.setProperty('--fs', fs);
      while (fs > min && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.dataset.hoyde * 4)) { fs = Math.max(min, fs * .95); el.style.setProperty('--fs', fs.toFixed(2)); }
      if (fs === min) el.classList.add('er-delt');
    });
    bord.classList.remove('er-maalt');
  }
  function merknader() {
    var ut = [], nr = function (a) { return a.map(function (o) { return o.nr; }).join(', '); };
    var av = ordrer.filter(function (o) { return o.avbestilt; }), uten = ordrer.filter(function (o) { return !o.avbestilt && !o.harAdresse; });
    if (av.length) ut.push(nr(av) + ' er avbestilt og er ikke med.');
    if (valgt.adresse && uten.length) ut.push(nr(uten) + ' mangler adresse og får ingen adresselapp ennå.');
    if (valgt.adresse && !firma.adresse) ut.push(V.meg.rolle === 'eier' ? 'Lappen er uten avsender, fordi dere ikke har skrevet inn adressen deres ennå. Kommer pakken i retur, vet ikke posten hvor den skal.' : 'Lappen er uten avsender. En av eierne må skrive inn adressen først.');
    return ut;
  }

  function tegnArk(rot) {
    var a = ark(), bord = rot.querySelector('.ut-bord'), knapp = rot.querySelector('[type=submit]'), linjal = '<p class="ut-linjal" aria-hidden="true">' + Array.from({ length: 21 }, function (x, i) { return '<i>' + (i + 1) + '</i>'; }).join('') + '</p>';
    bord.innerHTML = a.length ? linjal + a.map(function (h, i) { return '<section class="ut-ark" aria-label="Ark ' + (i + 1) + '">' + h + '</section>'; }).join('') : '<div class="tomt"><h2>Ingenting å skrive ut</h2><p>Kryss av for det du trenger.</p></div>';
    knapp.disabled = !a.length; knapp.textContent = a.length ? 'Skriv ut ' + a.length + ' ark' : 'Skriv ut';
    rot.querySelector('.ut-merk').innerHTML = merknader().map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('');
    rot.querySelector('.ut-kodehjelp').hidden = !valgt.hals; rot.querySelector('.ut-firmavalg').hidden = !valgt.adresse || !firma.navn;
    tilpass(bord);
  }
  function klart(bord) {     // skrift og bilder må være på plass før skriveren får arket
    return Promise.all([document.fonts ? document.fonts.ready : null].concat([].map.call(bord.querySelectorAll('img'), function (i) { return i.decode().catch(function () {}); })));
  }
  function skrivUt(rot) {
    var knapp = rot.querySelector('[type=submit]'), bord = rot.querySelector('.ut-bord'), spurt = false, gamle = [], slag = ['hals', 'adresse'].filter(function (s) { return valgt[s]; });
    var nye = !slag.length ? [] : ordrer.filter(function (o) { return !o.avbestilt && !o.skrevetUt; });
    /* Pakken trenger begge lappene. Først når begge har kommet ut, er bestillingen skrevet ut. */
    function merk() {
      nye.forEach(function (o) { slag.forEach(function (s) { if (s === 'hals' || o.harAdresse) (papir[o.id] = papir[o.id] || {})[s] = true; }); });
      var hele = nye.filter(function (o) { return papir[o.id].hals && papir[o.id].adresse; });
      if (!hele.length) return hele;
      return V.api('lapper', { ids: hele.map(function (o) { return o.id; }), rev: V.rev(hele), skrevetUt: true }).then(function (r) { gamle = r.endret || []; return hele.filter(function (o) { return gamle.indexOf(o.nr) < 0; }); });
    }
    function spor() {
      if (spurt || !nye.length || !bord.isConnected) return; spurt = true;
      V.sporr({ tittel: 'Kom lappene ut av skriveren?', tekst: nye.length === 1 ? 'De hører til ' + nye[0].nr + '.' : 'De hører til ' + V.flertall(nye.length, 'bestilling', 'bestillinger') + '.', ja: 'Ja, alt kom ut', nei: 'Nei, ikke ennå', utfor: merk }).then(function (hele) {
        if (!hele) return;
        hele.forEach(function (o) { o.skrevetUt = true; });
        if (gamle.length) { V.siFeil(new Error(gamle.join(' og ') + ' ble endret mens du skrev ut. Kast lappene til ' + (gamle.length > 1 ? 'dem' : 'den') + ', og skriv dem ut på nytt.')); return V.oppdater(); }
        V.si(hele.length === nye.length ? 'Merket som skrevet ut.' : !slag[1] ? (slag[0] === 'hals' ? 'Fint. Nå mangler bare adresselappen.' : 'Fint. Nå mangler bare hamsterlappen.') : 'Fint. De som mangler adresse, skriver du ut når dere har den.');
        var pakkes = ordrer.filter(function (o) { return o.steg === 'pakke' && o.skrevetUt; }), n = rot.querySelector('.ut-neste');
        if (n && pakkes.length && V.kan('skann')) { n.hidden = false; n.innerHTML = '<a class="knapp knapp-hoved" href="#skann/' + (pakkes.length === 1 ? encodeURIComponent('pakke/' + pakkes[0].nr) : 'pakke') + '">Pakk ' + (pakkes.length === 1 ? 'den' : 'dem') + ' nå</a>'; n.firstChild.focus({ preventScroll: true }); }
      });
    }
    knapp.disabled = true;
    return klart(bord).then(function () {
      tilpass(bord);
      window.addEventListener('afterprint', spor, { once: true });
      window.print();
      setTimeout(spor, 1500);          // mobiler som ikke sier fra når utskriften er ferdig
    }).then(function () { knapp.disabled = false; });
  }

  // ---------- Siden ----------
  function hent(param) {
    var ids = param === 'brodere' ? V.api('idag').then(function (d) { return d.ordrer.filter(function (o) { return o.steg === 'brodere'; }).map(function (o) { return o.id; }); }) : Promise.resolve(param.split(',').filter(Boolean));
    return ids.then(function (l) { return Promise.all(l.map(function (id) { return V.api('ordre', { id: id }); })); }).then(function (l) {
      return l.sort(function (a, b) { return (a.frist || '9') < (b.frist || '9') ? -1 : (a.frist || '9') > (b.frist || '9') ? 1 : a.bestilt < b.bestilt ? -1 : 1; });
    });
  }
  V.side('utskrift', {
    tittel: 'Utskrift', under: 'ordrer', roller: ['eier', 'verksted', 'hekler'],
    forlat: function () { lenker = {}; ordrer = []; papir = {}; },
    tegn: function (rot, param) {
      var hekler = V.meg.rolle === 'hekler', slag = PAPIR.filter(function (p) { return !hekler || !p.privat; });
      liste = param === 'brodere';
      return Promise.all([hent(param), hekler ? {} : V.api('innstillinger')]).then(function (r) {
        var ids = hekler ? [] : r[0].filter(function (o) { return !o.avbestilt; }).map(function (o) { return o.id; });
        return Promise.resolve(ids.length ? V.api('lapper', { ids: ids }) : { lapper: [] }).then(function (l) { return r.concat(l); });
      }).then(function (r) {
        ordrer = r[0]; firma = r[1].firma || {}; visFirma = !/hamster/i.test(firma.navn || ''); lenker = {};
        r[2].lapper.forEach(function (l) { lenker[l.id] = l.hilsenLenke; });
        if (!ordrer.length) {
          rot.innerHTML = '<div class="tomt"><h1>' + (liste ? 'Ingen ord å brodere' : 'Ingen bestillinger valgt') + '</h1><p>' + (liste ? 'Når en hamster er ferdig heklet og skal ha ord på magen, kommer den på listen.' : 'Åpne en bestilling, eller velg flere i listen, og trykk «Skriv ut».') + '</p>' + (V.kan('ordrer') && !liste ? '<a class="knapp" href="#ordrer">Til bestillingene</a>' : '<a class="knapp" href="#idag">Til «I dag»</a>') + '</div>';
          return;
        }
        // Forslaget følger hvor hamsteren er: verkstedlapp mens den lages, de to andre når den skal pakkes.
        var lages = ordrer.some(function (o) { return /sjekk|hekle|brodere/.test(o.steg); }), ferdig = ordrer.some(function (o) { return !/sjekk|hekle|brodere|avbestilt/.test(o.steg); });
        valgt = { broder: liste, gang: !liste && lages, hals: !liste && !hekler && ferdig, adresse: !liste && !hekler && ferdig };
        rot.innerHTML = '<style>@page{size:A4;margin:0}</style><link rel="stylesheet" href="../frekk/css/skrifter.css">' +
          '<div class="side-hode"><div><h1>Utskrift</h1><p>' + (ordrer.length === 1 ? 'Bestilling ' + esc(ordrer[0].nr) + ', ' + esc(ordrer[0].hamster.navn) + '.' : V.flertall(ordrer.length, 'bestilling', 'bestillinger') + '. Den som haster mest, ligger først.') + '</p></div></div>' +
          '<div class="ut-side"><form class="lapp ut-valg"><fieldset><legend>Hva skal på papir?</legend>' + slag.map(function (p) {
            return '<label class="ut-kryss"><input type="checkbox" name="' + p.id + '"' + (valgt[p.id] ? ' checked' : '') + '><span><b>' + p.navn + '</b>' + p.om + '</span></label>';
          }).join('') + '</fieldset><label class="ut-kryss ut-firmavalg" hidden><input type="checkbox" name="firma"' + (visFirma ? ' checked' : '') + '><span><b>Firmanavnet på pakken</b>La det være av hvis navnet røper hva som er inni.</span></label>' +
          '<ul class="ut-merk"></ul><button type="submit" class="knapp knapp-hoved">Skriv ut</button><p class="ut-neste" hidden></p>' +
          '<p class="hjelp">Velg 100 % i utskriftsvinduet, ikke «Tilpass til siden». Da blir lappene riktig store.</p>' +
          '<p class="hjelp ut-kodehjelp">Ikke prøv koden med kameraet på mobilen. Da åpner du en privat hilsen.' + (V.kan('skann') ? ' <a href="#skann">Skann den her i verkstedet</a> i stedet.' : '') + '</p></form><div class="ut-bord" role="region" aria-label="Slik blir arkene"></div></div>';
        var form = rot.querySelector('.ut-valg');
        form.onchange = function (e) { if (e.target.name === 'firma') visFirma = e.target.checked; else valgt[e.target.name] = e.target.checked; tegnArk(rot); };
        form.onsubmit = function (e) { e.preventDefault(); skrivUt(rot); };
        tegnArk(rot);
        klart(rot).then(function () { var b = rot.querySelector('.ut-bord'); if (b) tilpass(b); });
      });
    }
  });
})();
