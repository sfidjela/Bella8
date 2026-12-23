/* «I dag»: hva gjør jeg nå? Bestillingene ligger på matta, samlet etter neste steg, med eldste frist først.
   #idag viser alt. #idag/hekle viser bare det som skal hekles.
   En lapp som er gjort ferdig blir liggende der den lå, med et klipp i kanten, til man kommer tilbake til siden.
   Da flytter ikke knappene seg under fingeren, og «Angre» er lett å finne. */
'use strict';
(function () {
  var esc = V.esc;
  function maks() { return window.innerWidth < 700 ? 3 : 6; }      // så mange lapper per steg når alt vises. Resten ligger bak «Vis alle»
  var D = null, bare = '';               // siste svar fra serveren, og steget som vises alene
  var ferdig = {}, hoyde = {};           // «id steg» → gjort på dette besøket, og hvor høy lappen var
  var velger = '', valgt = {};           // steget man velger flere i, og hvilke
  var sporing = {};                      // det som er skrevet i sporingsfeltene

  function stegene() { return V.meg.rolle === 'hekler' ? ['hekle', 'brodere'] : V.stegrekke; }
  function finn(id) { return D.ordrer.filter(function (o) { return o.id === id; })[0]; }
  function iKo(o) { return !o.vent && o.harAdresse && stegene().indexOf(o.steg) >= 0; }
  /* Det som ligger på et steg nå, pluss det som nettopp ble gjort ferdig der. */
  function bunke(steg) { return D.ordrer.filter(function (o) { return ferdig[o.id + ' ' + steg] || (iKo(o) && o.steg === steg); }); }
  function antall(steg) { return D.ordrer.filter(function (o) { return iKo(o) && o.steg === steg; }).length; }
  /* En pakke der hilsenen er meldt, må ses på for seg selv og kan ikke sendes sammen med andre. */
  function velgbare(steg) { return D.ordrer.filter(function (o) { return iKo(o) && o.steg === steg && !(steg === 'sende' && o.meldt); }); }
  function sitat(o) { return o.brodering ? '«' + esc(o.brodering) + '»' : 'Uten ord'; }
  function spor(o) { return sporing[o.id] != null ? sporing[o.id] : o.sporing || ''; }
  /* Det siste noen skrev til de andre om bestillingen. */
  V.notat = function (o) { return o.notat ? '<p class="slip-notat"><b>' + esc(String(o.notat.hvem || 'Notat').split(' ')[0]) + ':</b> ' + esc(o.notat.tekst) + '</p>' : ''; };
  function lenke(o, tekst) { return '<a href="#ordre/' + encodeURIComponent(o.nr) + '">' + esc(tekst || o.nr) + '</a>'; }

  /* En hamster som alt har ord på magen, passer bare til en bestilling med de samme ordene. Er det en slik, er det den som skal brukes. */
  function fraHylla(hylla, o) {
    var passer = hylla.filter(function (h) { return h.hamster === o.hamster.id && (!h.ord || h.ord === o.brodering); });
    return passer.filter(function (h) { return h.ord; })[0] || passer[0] || null;
  }

  // ---------- Lappene ----------
  /* Ordene rute for rute, så det er lett å se om noe er feil. */
  V.rutetekst = function (ord) {
    var deler = String(ord).split(' '), lengst = Math.max.apply(null, deler.map(function (d) { return V.tegn(d).length; }));
    return '<p class="ruter" style="--n:' + Math.max(lengst, 7) + '"><span class="kun-lest">' + esc(ord) + '</span>' + deler.map(function (d) {
      return '<span aria-hidden="true">' + V.tegn(d).map(function (t) { return '<i>' + esc(t) + '</i>'; }).join('') + '</span>';
    }).join(' ') + '</p>';
  };
  function rare(ord) { return V.tegn(ord).filter(function (t, i, alle) { return !/^[A-Za-zÆØÅæøåÉéÈèÊêÓóÒòÔôÄäÖöÜü0-9 .,:;!?'"’&+()\/-]$/.test(t) && alle.indexOf(t) === i; }); }
  function bilde(o) { return o.hamster.bilde ? '<img src="' + esc(o.hamster.bilde) + '" alt="" width="96" height="120" loading="lazy">' : '<span class="uten-bilde"></span>'; }

  var INNHOLD = {
    sjekk: function (o) {
      var r = rare(o.brodering);
      return (o.brodering ? V.rutetekst(o.brodering) : '<p class="uten-ord">Uten ord på magen</p>') +
        '<p class="hjelp">' + (o.brodering ? V.flertall(V.tegn(o.brodering).length, 'tegn', 'tegn') + ', på ' : 'På ') + esc(o.hamster.navn) + '</p>' +
        (r.length ? '<p class="hjelp"><b>' + esc(r.join(' ')) + '</b> finnes kanskje ikke på broderimaskinen.</p>' : '');
    },
    hekle: function (o, tilbud) {
      return '<div class="slip-kropp">' + bilde(o) + '<div><h3>' + V.delbart(o.hamster.navn) + '</h3><p>' + (o.brodering ? 'Får ' + sitat(o) + ' på magen' : 'Uten ord på magen') + '</p></div></div>' +
        (tilbud ? '<div class="hylletilbud">' + (tilbud.bilde ? '<img src="' + esc(tilbud.bilde) + '" alt="" width="56" height="56" loading="lazy">' : '') +
          '<p>Nr. ' + tilbud.nr + (tilbud.navn ? ', ' + esc(tilbud.navn) + ',' : '') + ' ligger ferdig på hylla' + (tilbud.ord ? ', med de samme ordene på magen' : '') + '.' + (tilbud.notat ? '<br>«' + esc(tilbud.notat) + '»' : '') + '</p><button type="button" class="knapp knapp-liten" data-hylle="' + esc(tilbud.id) + '">Bruk nr. ' + tilbud.nr + V.hvem('til ' + o.nr) + '</button></div>' : '');
    },
    brodere: function (o) {
      return '<p class="lin">' + esc(o.brodering) + '</p><div class="slip-under"><p class="hjelp">På ' + esc(o.hamster.navn) + '</p><button type="button" class="knapp knapp-liten" data-kopier>Kopier ordene' + V.hvem('til ' + o.nr) + '</button></div>';
    },
    pakke: function (o) {
      return '<div class="slip-kropp">' + bilde(o) + '<div><h3>Til ' + esc(o.mottaker) + '</h3><p>' + esc(o.hamster.navn) + '<br>' + sitat(o) + '</p><p class="hjelp">' + (o.skrevetUt ? 'Lappene er skrevet ut' : (o.lappGammel ? '<b class="haster">Noe er endret, så lappene må skrives ut på nytt.</b> ' : 'Lappene er ikke skrevet ut ennå. ') + (V.kan('utskrift') ? '<a href="#utskrift/' + esc(o.id) + '">Skriv dem ut' + V.hvem('til ' + o.nr) + '</a>' : '')) + '</p></div></div>';
    },
    sende: function (o) {
      return '<h3>Til ' + esc(o.mottaker) + ', ' + esc(o.sted) + '</h3>' + (o.meldt
        ? '<p class="feil">Hilsenen er meldt av den som fikk den. ' + lenke(o, 'Se på den først') + '.</p>'
        : '<div class="felt"><label for="sp-' + esc(o.id) + '">Sporingsnummer, hvis den har det</label><input id="sp-' + esc(o.id) + '" data-sporing autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" value="' + esc(spor(o)) + '"></div>');
    }
  };
  var KNAPP = {
    pakke: function (o) { return '<a class="knapp" href="#skann/' + encodeURIComponent('pakke/' + o.nr) + '">Pakk denne' + V.hvem(o.nr) + '</a>'; },
    sjekk: function (o) { return '<button type="button" class="knapp knapp-hoved" data-gjor>' + (o.brodering ? V.steg.sjekk.knapp : 'Det stemmer') + V.hvem('i ' + o.nr) + '</button><a class="lenke" href="#ordre/' + encodeURIComponent(o.nr) + '">Rett opp' + V.hvem(o.nr) + '</a>'; }
  };
  function slip(o, steg, tilbud) {
    var n = o.id + ' ' + steg, f = V.frist(o), merke = '<b>' + lenke(o) + '</b>' + (D.blandet && o.prove ? ' <span class="prove">Prøve</span>' : '');
    if (ferdig[n]) return '<li class="lapp slip er-ferdig" data-id="' + esc(o.id) + '" data-steg="' + steg + '" tabindex="-1" style="min-height:' + (hoyde[n] || 0) + 'px"><p>' + merke + '</p><p class="slip-gjort">' + V.steg[steg].gjort + '</p><button type="button" class="lenke" data-angre>Angre' + V.hvem(o.nr) + '</button></li>';
    var topp = '<div class="slip-topp"><p>' + merke + '</p><p class="frist' + (f.haster ? ' haster' : '') + '">' + f.tekst + '</p></div>';
    if (velger === steg) return '<li class="lapp slip" data-id="' + esc(o.id) + '" data-steg="' + steg + '"><label class="slip-velg"><input type="checkbox" data-velg="' + esc(o.id) + '"' + (valgt[o.id] ? ' checked' : '') + '><span class="kun-lest">Velg ' + esc(o.nr) + '</span></label>' + topp + INNHOLD[steg](o).replace(/<button[\s\S]*?<\/button>/g, '').replace(/<a [\s\S]*?<\/a>/g, '') + V.notat(o) + '</li>';
    return '<li class="lapp slip" data-id="' + esc(o.id) + '" data-steg="' + steg + '" tabindex="-1">' + topp + INNHOLD[steg](o, tilbud) + V.notat(o) +
      '<div class="slip-bunn">' + (KNAPP[steg] ? KNAPP[steg](o) : o.meldt && steg === 'sende' ? '' : '<button type="button" class="knapp knapp-hoved" data-gjor>' + V.steg[steg].knapp + V.hvem(o.nr) + '</button>') + '</div></li>';
  }

  // ---------- Delene av siden ----------
  function forst() {
    var ut = [], haster = D.ordrer.filter(function (o) { return iKo(o) && o.dagerIgjen !== null && o.dagerIgjen <= 1; });
    var stopp = V.meg.rolle === 'hekler' ? [] : D.betalingStopp || []; if (stopp.length) ut.push(V.betalingStopp(stopp));
    (D.meldt || []).forEach(function (o) { ut.push('<li class="rad"><p><b>Hilsenen i ' + esc(o.nr) + ' er meldt</b> av den som fikk den.</p><a class="knapp knapp-liten" href="#ordre/' + encodeURIComponent(o.nr) + '">Se på den' + V.hvem(o.nr) + '</a></li>'); });
    (D.stoppet || []).forEach(function (s) { ut.push('<li class="rad"><p><b>' + esc(s.nr) + ' er avbestilt.</b> Hamsteren er nr. ' + s.hylle + ' på hylla nå. Er den pakket, tar du av lappene.</p><a class="knapp knapp-liten" href="#laget/' + s.hylle + '">Se på den' + V.hvem('nr. ' + s.hylle) + '</a></li>'); });
    if (haster.length) ut.push('<li class="hast"><p class="haster">Dette haster</p>' + haster.slice(0, 5).map(function (o) { return '<a href="#ordre/' + encodeURIComponent(o.nr) + '"><b>' + esc(o.nr) + '</b><span>' + V.frist(o).tekst + '</span><span>' + V.steg[o.steg].skal + '</span></a>'; }).join('') + (haster.length > 5 ? '<p>Og ' + (haster.length - 5) + ' til. De ligger først i bunkene under.</p>' : '') + '</li>');
    if ((D.meldinger || []).length) ut.push('<li class="rad"><p><b>' + V.flertall(D.meldinger.length, 'melding', 'meldinger') + '</b> ' + (D.meldinger.length === 1 ? 'er klar' : 'er klare') + ' til å sendes.</p><a class="knapp knapp-liten" href="#meldinger">Se på ' + (D.meldinger.length === 1 ? 'den' : 'dem') + '</a></li>');
    if (D.butikk && !D.butikk.apen) ut.push('<li class="rad"><p><b>Nettbutikken tar ikke imot bestillinger nå.</b> Kundene leser: «' + esc(D.butikk.melding) + '»</p></li>');
    return ut.length ? '<ul class="lapp forst' + (haster.length || stopp.length || (D.meldt || []).length ? ' har-hast' : '') + '" aria-label="Se på dette først">' + ut.join('') + '</ul>' : '';
  }
  /* Målebåndet: hvor mange bestillinger som ligger på hvert steg. */
  function maalebaand() {
    return '<nav class="maal" aria-label="Stegene">' + stegene().map(function (s) {
      var n = antall(s);
      return '<a href="#idag' + (bare === s ? '' : '/' + s) + '"' + (bare === s ? ' aria-current="true"' : '') + (n ? '' : ' class="er-tom"') + '><b>' + n + '</b>' + V.steg[s].kort + '</a>';
    }).join('') + '</nav>';
  }
  function stasjon(steg) {
    var b = bunke(steg), igjen = antall(steg), vis = bare ? b : b.slice(0, maks()), hylla = D.hylla.slice(), knapper = '';
    if (!b.length) return bare ? '<div class="tomt"><h2>' + V.steg[steg].gjor + '</h2><p>Her er det tomt akkurat nå.</p><a class="knapp" href="#idag">Se alt</a></div>' : '';
    if (velger !== steg && igjen) {
      if (steg === 'pakke') knapper = '<a class="knapp knapp-liten knapp-hoved" href="#skann/pakke">Skann for å pakke</a>' + (V.kan('utskrift') ? '<button type="button" class="knapp knapp-liten" data-skriv="' + steg + '">Skriv ut lappene</button>' : '');
      if (steg === 'brodere' && V.kan('utskrift')) knapper = '<a class="knapp knapp-liten" href="#utskrift/brodere">Skriv ut broderilisten</a>';
      if (velgbare(steg).length > 1) knapper += '<button type="button" class="knapp knapp-liten" data-velger="' + steg + '">Velg flere</button>';
    }
    if (velger === steg) vis = velgbare(steg);
    return '<section class="stasjon" aria-labelledby="h-' + steg + '"><div class="stasjon-hode"><h2 id="h-' + steg + '">' + V.steg[steg].gjor + '</h2><div class="stasjon-knapper">' + knapper + '</div></div>' +
      '<ul class="bunke">' + vis.map(function (o) {
        var t = null;
        if (steg === 'hekle' && !ferdig[o.id + ' hekle']) { t = fraHylla(hylla, o); hylla = hylla.filter(function (h) { return h !== t; }); }
        return slip(o, steg, t);
      }).join('') + '</ul>' + (b.length > vis.length && velger !== steg ? '<p class="flere"><a class="knapp" href="#idag/' + steg + '">Vis alle ' + b.length + '</a></p>' : '') + '</section>';
  }
  /* Det som ikke skal gjøres noe med akkurat nå. */
  function forSeg() {
    var hekler = V.meg.rolle === 'hekler';
    var adresse = D.ordrer.filter(function (o) { return !o.vent && !o.harAdresse; }), vent = D.ordrer.filter(function (o) { return o.vent; });
    var hvem = function (o) { return '<p><b>' + lenke(o) + '</b> ' + (o.mottaker ? 'til ' + esc(o.mottaker) + ', ' : '') + esc(o.hamster.navn); };
    return (adresse.length ? '<section class="lapp forseg"><h2>Mangler adresse</h2><p class="hjelp">' + (hekler ? 'Vent med disse. Vi vet ikke hvor de skal ennå.' : 'Mottakeren skriver adressen selv. Så kommer bestillingen opp i bunken over.') + '</p><ul>' + adresse.map(function (o) {
      return '<li class="rad">' + hvem(o) + (hekler ? '' : '<br><span class="hjelp">' + (o.adresseMeldingKlar ? 'Meldingen er skrevet, men ikke sendt ennå' : o.adresseSpurt ? 'Spurt ' + V.dato(o.adresseSpurt, { weekday: 'long', day: 'numeric', month: 'long' }) + '. Ikke svart ennå' : 'Ikke spurt ennå') + '</span>') + '</p>' + (hekler ? '' : o.adresseMeldingKlar ? '<a class="knapp knapp-liten" href="#meldinger">Se meldingen</a>' : '<button type="button" class="knapp knapp-liten" data-purr="' + esc(o.id) + '" data-type="' + (o.adresseSpurt ? 'purring_adresse' : 'spor_adresse') + '">' + (o.adresseSpurt ? 'Spør en gang til' : 'Spør om adressen') + V.hvem('for ' + o.nr) + '</button>') + '</li>';
    }).join('') + '</ul></section>' : '') +
    (vent.length ? '<section class="lapp forseg"><h2>På vent</h2><ul>' + vent.map(function (o) {
      return '<li class="rad">' + hvem(o) + '<br>' + esc(o.vent) + '</p>' + (hekler ? '' : '<button type="button" class="knapp knapp-liten" data-fortsett="' + esc(o.id) + '">Ta av vent' + V.hvem(o.nr) + '</button>') + '</li>';
    }).join('') + '</ul></section>' : '');
  }
  function valglinje() {
    if (!velger) return '';
    var n = Object.keys(valgt).length, alle = velgbare(velger).length;
    return '<div class="valglinje" role="region" aria-label="Valgte bestillinger"><p aria-live="polite">' + (n ? n + ' valgt' : 'Trykk på dem du vil velge') + '</p>' +
      (n < alle ? '<button type="button" class="lenke" data-alle>Velg alle ' + alle + '</button>' : '') + '<button type="button" class="lenke" data-ferdigvalgt>Avbryt</button>' +
      (velger === 'pakke' && V.kan('utskrift') ? '<button type="button" class="knapp knapp-liten" data-skrivvalgte' + (n ? '' : ' disabled') + '>Skriv ut lappene</button>' : '') +
      '<button type="button" class="knapp knapp-liten knapp-hoved" data-gjorvalgte' + (n ? '' : ' disabled') + '>' + V.steg[velger].knapp + '</button></div>';
  }

  function bygg(rot) {
    var iArbeid = D.ordrer.filter(iKo), neste = iArbeid.filter(function (o) { return o.frist; })[0], prover = D.ordrer.filter(function (o) { return o.prove; }).length;
    D.blandet = prover > 0 && prover < D.ordrer.length;
    var innledning = V.dato(D.idag, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, function (b) { return b.toUpperCase(); }) + (D.erVirkedag ? '. ' : ', en fridag. Fristene teller bare virkedager. ') +
      (iArbeid.length ? V.flertall(iArbeid.length, 'bestilling skal gjøres', 'bestillinger skal gjøres') + '.' + (neste && neste.dagerIgjen > 1 ? ' Den første skal sendes senest ' + V.dato(neste.frist, { weekday: 'long', day: 'numeric', month: 'long' }) + '.' : '') : '');
    var stasjoner = (bare ? [bare] : stegene()).map(stasjon).join('');
    rot.innerHTML = '<div class="idag"><div class="side-hode"><div><h1>I dag</h1><p>' + innledning + '</p>' + (prover && !D.blandet ? '<p><span class="prove">Prøve</span> Alle bestillingene er prøver. Ingen hamster skal sendes i posten.</p>' : '') + '</div></div>' +
      (bare ? '' : forst()) + maalebaand() + (stasjoner || '<div class="tomt"><h2>Alt er gjort</h2><p>Nye bestillinger legger seg her av seg selv.' + (D.sendtUka ? ' ' + V.flertall(D.sendtUka, 'hamster er sendt', 'hamstere er sendt') + ' denne uka.' : '') + '</p></div>') + (bare ? '' : forSeg()) + valglinje() + '</div>';
    lytt(rot, rot.firstChild);
    V.teller('meldinger', (D.meldinger || []).length);
  }

  // ---------- Det man kan gjøre ----------
  function oppdatert(ordrer) { ordrer.forEach(function (ny) { D.ordrer = D.ordrer.map(function (o) { return o.id === ny.id ? ny : o; }); }); }
  function lytt(rot, el) {
    var lapp = function (id, steg) { return el.querySelector('.slip[data-id="' + id + '"][data-steg="' + steg + '"]'); };
    var tegn = function (id, steg) { bygg(rot); var l = id && rot.querySelector('.slip[data-id="' + id + '"][data-steg="' + steg + '"]'); if (l) l.focus({ preventScroll: true }); };
    /* Meldingene og hylla endrer seg også når noe gjøres. Hentes i bakgrunnen, uten å flytte på noe. */
    var hentResten = function () { return V.api('idag').then(function (d) { D.meldinger = d.meldinger; D.hylla = d.hylla; D.sendtUka = d.sendtUka; D.stoppet = d.stoppet; V.teller('meldinger', (d.meldinger || []).length); }).catch(function () {}); };

    function gjor(ids, steg, mer) {
      var data = Object.assign({ ids: ids, steg: steg, rev: V.rev(ids.map(finn)) }, mer);
      ids.forEach(function (id) { var l = lapp(id, steg); if (l) hoyde[id + ' ' + steg] = l.offsetHeight; });
      return V.api('steg', data).then(function (r) {
        oppdatert(r.ordrer); ids.forEach(function (id) { ferdig[id + ' ' + steg] = true; if (steg === 'sende') delete sporing[id]; });
        velger = ''; valgt = {}; tegn(ids.length === 1 && ids[0], steg);
        var neste = ids.length === 1 && r.ordrer[0].steg;
        V.si((ids.length === 1 ? r.ordrer[0].nr : V.flertall(ids.length, 'bestilling', 'bestillinger')) + ' er ' + V.steg[steg].gjort.toLowerCase() + '.' + (neste && V.steg[neste].gjor ? ' Neste: ' + V.steg[neste].gjor.toLowerCase() + '.' : '') + V.sammeSpor(r), { angre: function () { angre(ids, steg); } });
        if (steg === 'sende') hentResten();
      });
    }
    function angre(ids, steg) {
      var hylle = ids.map(function (id) { return finn(id); }).filter(function (o) { return o && steg === 'hekle' && o.laget; });
      return Promise.all(hylle.map(function (o) { return V.api('laget_lagre', { id: o.laget.id, ordre: '' }); })).then(function () { return V.api('steg', { ids: ids, steg: steg, angre: true }); }).then(function (r) {
        ids.forEach(function (id) { delete ferdig[id + ' ' + steg]; });
        if (!rot.isConnected) { V.friskOpp(); return V.si('Angret.' + V.varslet(r.varslet)); }     // man har gått videre til en annen side
        oppdatert(r.ordrer); tegn(ids[0], steg); V.si('Angret. ' + (ids.length === 1 ? r.ordrer[0].nr : 'Bestillingene') + ' ligger der igjen.' + V.varslet(r.varslet));
        if (steg === 'sende' || steg === 'hekle') hentResten();
      }).catch(V.siFeil);
    }
    var feilet = function (b) { return function (e) { if (b.isConnected) { b.disabled = false; if (document.activeElement === document.body) b.focus({ preventScroll: true }); } V.siFeil(e); if (V.utdatert(e) && rot.isConnected) V.oppdater(); }; };
    var skriv = function (ordrer) { V.ga('utskrift', ordrer.map(function (o) { return o.id; }).join(',')); };

    el.addEventListener('input', function (e) { if (!e.target.hasAttribute('data-sporing')) return;
      var l = e.target.closest('.slip'), kryss = l.querySelector('[data-velg]'); sporing[l.dataset.id] = e.target.value;
      if (kryss && !kryss.checked && e.target.value) { kryss.checked = true; kryss.dispatchEvent(new Event('change', { bubbles: true })); }      // skriver man nummeret, skal den være med
    });
    el.addEventListener('change', function (e) {
      var id = e.target.dataset.velg; if (!id) return;
      if (e.target.checked) valgt[id] = true; else delete valgt[id];
      var linje = el.querySelector('.valglinje'), ny = document.createElement('div'); ny.innerHTML = valglinje(); linje.replaceWith(ny.firstChild);
    });
    el.addEventListener('keydown', function (e) { if (e.key === 'Enter' && e.target.hasAttribute('data-sporing')) { e.preventDefault(); var g = e.target.closest('.slip').querySelector('[data-gjor]'); if (g) g.click(); } });
    /* Send bare hvis sporingsnumrene ser riktige ut, eller den som jobber sier at de er det. */
    var medSpor = function (b, ids, steg, mer) {
      b.disabled = true;
      return (steg === 'sende' ? V.sporStemmer(ids.map(function (i) { return spor(finn(i)); })) : Promise.resolve(true)).then(function (ja) {
        if (ja) return gjor(ids, steg, mer).catch(function (e) { b.disabled = false; throw e; });
        b.disabled = false; var f = ids.length === 1 && lapp(ids[0], steg); if (f) f.querySelector('[data-sporing]').focus();
      });
    };
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      var d = b.dataset, l = b.closest('.slip'), id = l && l.dataset.id, steg = l && l.dataset.steg;
      if ('gjor' in d) medSpor(b, [id], steg, steg === 'sende' ? { sporing: spor(finn(id)) } : null).catch(feilet(b));
      else if ('angre' in d) { b.disabled = true; angre([id], steg); }
      else if ('kopier' in d) V.kopier(finn(id).brodering, b);
      else if (d.hylle) {
        b.disabled = true; hoyde[id + ' hekle'] = l.offsetHeight;
        V.api('laget_lagre', { id: d.hylle, ordre: id }).then(function (m) { return V.api('ordre', { id: id }).then(function (o) {
          oppdatert([o]); D.hylla = D.hylla.filter(function (h) { return h.id !== m.id; }); ferdig[id + ' hekle'] = true; tegn(id, 'hekle');
          V.si(o.nr + ' fikk nr. ' + m.nr + ' fra hylla.', { angre: function () { angre([id], 'hekle'); } });
        }); }).catch(feilet(b));
      }
      else if (d.velger) { velger = d.velger; valgt = {}; bygg(rot); var f = rot.querySelector('[data-velg]'); if (f) f.focus({ preventScroll: true }); }
      else if ('alle' in d) { velgbare(velger).forEach(function (o) { valgt[o.id] = true; }); bygg(rot); }
      else if ('ferdigvalgt' in d) { velger = ''; valgt = {}; bygg(rot); }
      else if ('skrivvalgte' in d) skriv(D.ordrer.filter(function (o) { return valgt[o.id]; }));
      else if (d.skriv) skriv(D.ordrer.filter(function (o) { return iKo(o) && o.steg === d.skriv; }));
      else if ('gjorvalgte' in d) {
        var ids = Object.keys(valgt), s = velger, numre = {}; if (s === 'sende') ids.forEach(function (i) { numre[i] = spor(finn(i)); });
        var gaa = function () { return medSpor(b, ids, s, s === 'sende' ? { sporinger: numre } : null).catch(function (f) { if (!V.utdatert(f)) throw f; feilet(b)(f); }); };
        if (s === 'pakke') V.sporr({ tittel: 'Er alle ' + ids.length + ' pakket?', tekst: 'Har du sett at riktig lapp henger på riktig hamster, og at navnet og adressen på pakken stemmer? Er du i tvil, bruk «Skann for å pakke».', ja: 'Ja, alle er pakket', utfor: gaa });
        else gaa().catch(feilet(b));
      }
      else if (d.purr) { b.disabled = true; V.api('melding_ny', { id: d.purr, type: d.type }).then(function () { finn(d.purr).adresseMeldingKlar = true; return hentResten(); }).then(function () { bygg(rot); V.si('Meldingen er skrevet. Send den under «Meldinger».'); }).catch(feilet(b)); }
      else if (d.fortsett) {
        var o = finn(d.fortsett), grunn = o.vent; b.disabled = true;
        V.api('ordre_endre', { id: o.id, vent: '' }).then(function (ny) { oppdatert([ny]); bygg(rot); V.si(o.nr + ' er ikke lenger på vent.', { angre: function () { V.api('ordre_endre', { id: o.id, vent: grunn }).then(function () { return rot.isConnected ? V.oppdater() : V.friskOpp(); }).catch(V.siFeil); } }); }).catch(feilet(b));
      }
    });
  }

  var gang = 0;
  V.side('idag', { tittel: 'I dag', meny: 'I dag', frisk: true, tegn: function (rot, param) {
    var min = ++gang;
    return V.api('idag').then(function (d) {
      if (min !== gang) return;              // et nyere svar er på vei
      D = d; ferdig = {}; hoyde = {};
      var ny = stegene().indexOf(param) >= 0 ? param : '';
      if (ny !== bare) { velger = ''; valgt = {}; }
      bare = ny;
      if (velger) { var kan = velgbare(velger).map(function (o) { return o.id; }); Object.keys(valgt).forEach(function (id) { if (kan.indexOf(id) < 0) delete valgt[id]; }); if (!kan.length) velger = ''; }
      bygg(rot);
    });
  }, forlat: function () { velger = ''; valgt = {}; } });
})();
