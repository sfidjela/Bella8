/* «I dag»: hva gjør jeg nå? Fire steg, alltid i samme rekkefølge: gjør klar, lages, pakk og send.
   #idag viser alle. #idag/pakke viser bare det som skal pakkes.
   Bestillingene flytter seg av seg selv: når arket er skrevet ut, når merkelappen er skannet, når esken er lukket og når den er sendt.
   Det som er sendt, blir liggende der det lå, med et klipp i kanten, til man kommer tilbake til siden. Da er «Angre» lett å finne. */
'use strict';
(function () {
  var esc = V.esc;
  function maks() { return window.innerWidth < 700 ? 3 : 6; }      // så mange lapper per steg når alt vises. Resten ligger bak «Vis alle»
  var D = null, bare = '';               // siste svar fra serveren, og steget som vises alene
  var ferdig = {}, hoyde = {};           // id → sendt på dette besøket, og hvor høy lappen var
  var velger = false, valgt = {};        // om man velger flere å sende, og hvilke
  var sporing = {};                      // det som er skrevet i sporingsfeltene

  function hekler() { return V.meg.rolle === 'hekler'; }
  function stegene() { return hekler() ? ['hekle'] : V.stegrekke; }
  function finn(id) { return D.ordrer.filter(function (o) { return o.id === id; })[0]; }
  function iKo(o) { return !o.vent && o.harAdresse && stegene().indexOf(o.steg) >= 0; }
  function paa(steg) { return D.ordrer.filter(function (o) { return iKo(o) && o.steg === steg; }); }
  /* Det som ligger på et steg nå, pluss det som nettopp ble sendt. */
  function bunke(steg) { return steg === 'sende' ? D.ordrer.filter(function (o) { return ferdig[o.id] || (iKo(o) && o.steg === 'sende'); }) : paa(steg); }
  /* En pakke der hilsenen er meldt, må ses på for seg selv og kan ikke sendes sammen med andre. */
  function velgbare() { return paa('sende').filter(function (o) { return !o.meldt; }); }
  function sitat(o, midt) { return o.brodering ? '«' + esc(o.brodering) + '»' : midt ? 'uten ord' : 'Uten ord'; }
  function spor(o) { return sporing[o.id] != null ? sporing[o.id] : o.sporing || ''; }
  /* Det siste noen skrev til de andre om bestillingen. */
  V.notat = function (o) { return o.notat ? '<p class="slip-notat"><b>' + esc(String(o.notat.hvem || 'Notat').split(' ')[0]) + ':</b> ' + esc(o.notat.tekst) + '</p>' : ''; };
  function til(o) { return '#ordre/' + encodeURIComponent(o.nr); }
  function lenke(o, tekst) { return '<a href="' + til(o) + '">' + esc(tekst || o.nr) + '</a>'; }
  function skriv(hva, ordrer) { return '#utskrift/' + encodeURIComponent(hva + '/' + ordrer.map(function (o) { return o.id; }).join(',')); }

  /* En hamster som alt har ord på magen, passer bare til en bestilling med de samme ordene. Er det en slik, er det den som skal brukes. */
  function fraHylla(hylla, o) {
    var passer = hylla.filter(function (h) { return h.hamster === o.hamster.id && (!h.ord || h.ord === o.brodering); });
    return passer.filter(function (h) { return h.ord; })[0] || passer[0] || null;
  }

  // ---------- Lappene ----------
  function rare(ord) { return V.tegn(ord).filter(function (t, i, alle) { return !/^[A-Za-zÆØÅæøåÉéÈèÊêÓóÒòÔôÄäÖöÜü0-9 .,:;!?'"’&+()\/-]$/.test(t) && alle.indexOf(t) === i; }); }
  function bilde(o) { var b = (o.laget && o.laget.bilde) || o.hamster.bilde; return b ? '<img src="' + esc(b) + '" alt="" width="96" height="120" loading="lazy">' : '<span class="uten-bilde"></span>'; }
  function hvilken(o, mer) { return '<div class="slip-kropp">' + bilde(o) + '<div><h3>' + V.delbart(o.hamster.navn) + '</h3>' + mer + '</div></div>'; }

  var INNHOLD = {
    sjekk: function (o, tilbud) {
      var r = rare(o.brodering);
      return (o.arkGammelt ? '<p class="feil slip-stopp">Noe er endret' + (o.apnes ? ' etter at den ble pakket. Ta esken ut av bunken, og åpne den. Kast det gamle arket.' : '. Ta tilbake arket som er skrevet ut, og kast det.') + '</p>' : o.apnes ? '<p class="feil slip-stopp">' + V.esken(o) + '</p>' : '') +
        V.ordpaamagen(o) + hvilken(o, '<p class="hjelp">' + (o.laget ? 'Nr. ' + o.laget.nr + ' fra hylla. Den er ferdig heklet.' : o.erHeklet ? 'Den er alt heklet.' : o.brodering ? V.flertall(V.tegn(o.brodering).length, 'tegn', 'tegn') + ' på magen' : 'Magen skal være bar') + '</p>') +
        (r.length ? '<p class="hjelp"><b>' + esc(r.join(' ')) + '</b> finnes kanskje ikke på broderimaskinen.</p>' : '') +
        (tilbud ? '<div class="hylletilbud">' + (tilbud.bilde ? '<img src="' + esc(tilbud.bilde) + '" alt="" width="56" height="56" loading="lazy">' : '') +
          '<p>Nr. ' + tilbud.nr + (tilbud.navn ? ', ' + esc(tilbud.navn) + ',' : '') + ' ligger ferdig på hylla' + (tilbud.ord ? ', med de samme ordene på magen' : '') + '.' + (tilbud.notat ? '<br>«' + esc(tilbud.notat) + '»' : '') + '</p><button type="button" class="knapp knapp-liten" data-hylle="' + esc(tilbud.id) + '">Bruk nr. ' + tilbud.nr + V.hvem('til ' + o.nr) + '</button></div>' : '');
    },
    hekle: function (o) { return hvilken(o, o.laget ? '<p>Nr. ' + o.laget.nr + ' fra hylla</p>' : '') + V.ordpaamagen(o); },
    pakke: function (o) {
      return '<div class="slip-kropp">' + bilde(o) + '<div><h3>Til ' + esc(o.mottaker) + '</h3><p>' + esc(o.hamster.navn) + '<br>' + sitat(o) + '</p><p class="hjelp">' + (o.skrevetUt ? 'Adresselappen er skrevet ut.' : (o.adresselappGammel ? '<b class="haster">Navnet eller adressen er endret. ' + (o.apnes ? 'Ta esken ut av bunken, og kast den gamle adresselappen.' : 'Kast den gamle adresselappen.') + '</b> ' : '') + '<a href="' + skriv('adresse', [o]) + '">Skriv ut adresselappen' + V.hvem('til ' + o.nr) + '</a>') + '</p></div></div>';
    },
    sende: function (o) {
      return '<h3>Til ' + esc(o.mottaker) + ', ' + esc(o.sted) + '</h3>' + (o.meldt
        ? '<p class="feil">Hilsenen er meldt av den som fikk den. ' + lenke(o, 'Se på den først') + '.</p>'
        : '<div class="felt"><label for="sp-' + esc(o.id) + '">Sporingsnummer, hvis den har det</label><input id="sp-' + esc(o.id) + '" data-sporing autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" value="' + esc(spor(o)) + '"></div>');
    }
  };
  V.ordpaamagen = function (o) { return o.brodering ? V.rutetekst(o.brodering) : '<p class="uten-ord">Ingen ord på magen</p>'; };
  /* Den gule knappen er det neste man gjør. Er det flere på steget, ligger den øverst og gjelder alle. */
  var KNAPP = {
    sjekk: function (o, alene) { return '<a class="knapp' + (alene ? ' knapp-hoved' : '') + '" href="' + skriv('ark', [o]) + '">Skriv ut ' + (o.arkGammelt ? 'nytt ark' : 'arket') + V.hvem('til ' + o.nr) + '</a><a class="lenke" href="' + til(o) + '">Rett opp' + V.hvem(o.nr) + '</a>'; },
    hekle: function (o) { return '<a class="knapp" href="' + til(o) + '">Se arket' + V.hvem('til ' + o.nr) + '</a>'; },
    pakke: function (o, alene) { return '<a class="knapp' + (alene ? ' knapp-hoved' : '') + '" href="#skann/' + encodeURIComponent('pakke/' + o.nr) + '">Pakk denne' + V.hvem(o.nr) + '</a>'; },
    sende: function (o) { return o.meldt ? '' : '<button type="button" class="knapp knapp-hoved" data-gjor>' + V.steg.sende.knapp + V.hvem(o.nr) + '</button>'; }
  };
  function slip(o, steg, alene, tilbud) {
    var f = V.frist(o), merke = '<b>' + lenke(o) + '</b>' + (D.blandet && o.prove ? ' <span class="prove">Prøve</span>' : '');
    if (ferdig[o.id]) return '<li class="lapp slip er-ferdig" data-id="' + esc(o.id) + '" tabindex="-1" style="min-height:' + (hoyde[o.id] || 0) + 'px"><p>' + merke + '</p><p class="slip-gjort">' + V.steg.sende.gjort + '</p><button type="button" class="lenke" data-angre>Angre' + V.hvem(o.nr) + '</button></li>';
    var topp = '<div class="slip-topp"><p>' + merke + '</p><p class="frist' + (f.haster ? ' haster' : '') + '">' + f.tekst + '</p></div>';
    if (velger && steg === 'sende') return '<li class="lapp slip" data-id="' + esc(o.id) + '"><label class="slip-velg"><input type="checkbox" data-velg="' + esc(o.id) + '"' + (valgt[o.id] ? ' checked' : '') + '><span class="kun-lest">Velg ' + esc(o.nr) + '</span></label>' + topp + INNHOLD.sende(o) + V.notat(o) + '</li>';
    return '<li class="lapp slip" data-id="' + esc(o.id) + '" tabindex="-1">' + topp + INNHOLD[steg](o, tilbud) + V.notat(o) + '<div class="slip-bunn">' + KNAPP[steg](o, alene) + '</div></li>';
  }
  /* Det som er ute hos dem som hekler, er en liste. Der er det ingenting å gjøre før hamsteren kommer inn. */
  function ute(o) {
    var f = V.frist(o);
    return '<li class="rad">' + (o.hamster.bilde ? '<img src="' + esc(o.hamster.bilde) + '" alt="" width="48" height="60" loading="lazy">' : '<span class="uten-bilde"></span>') + '<p><b>' + lenke(o) + '</b>' + (D.blandet && o.prove ? ' <span class="prove">Prøve</span>' : '') + '<br>' + esc(o.hamster.navn) + ', ' + sitat(o, true) + '<br><span class="hjelp' + (f.haster ? ' haster' : '') + '">' + f.tekst + '</span>' + (o.apnes ? '<br><b class="haster">' + V.esken(o) + '</b>' : '') + '</p></li>';
  }

  // ---------- Delene av siden ----------
  function forst() {
    var ut = [], haster = D.ordrer.filter(function (o) { return iKo(o) && o.dagerIgjen !== null && o.dagerIgjen <= 1; }), feil = D.ordrer.filter(function (o) { return o.lappFeil && !o.vent; });
    var stopp = V.meg.rolle === 'hekler' ? [] : D.betalingStopp || []; if (stopp.length) ut.push(V.betalingStopp(stopp));
    feil.forEach(function (o) { ut.push('<li class="rad"><p><b>' + esc(o.nr) + ' stemte ikke</b> da merkelappen ble skannet ' + V.tid(o.lappFeil) + '. Se på hamsteren, og skann den på nytt.</p><a class="knapp knapp-liten" href="' + til(o) + '">Se på den' + V.hvem(o.nr) + '</a></li>'); });
    (D.meldt || []).forEach(function (o) { ut.push('<li class="rad"><p><b>Hilsenen i ' + esc(o.nr) + ' er meldt</b> av den som fikk den.</p><a class="knapp knapp-liten" href="' + til(o) + '">Se på den' + V.hvem(o.nr) + '</a></li>'); });
    (D.stoppet || []).forEach(function (s) {
      ut.push('<li class="rad"><p><b>' + esc(s.nr) + ' er avbestilt.</b> ' + (s.hylle ? 'Hamsteren er nr. ' + s.hylle + ' på hylla nå. ' + V.tilHylla(s.hylle) : 'Arket er skrevet ut. Ta det tilbake, og kast det.') + '</p>' +
        (s.hylle ? '<a class="knapp knapp-liten" href="#laget/' + s.hylle + '">Se på den' + V.hvem('nr. ' + s.hylle) + '</a>' : '<a class="knapp knapp-liten" href="#ordre/' + encodeURIComponent(s.nr) + '">Åpne' + V.hvem(s.nr) + '</a>') + '</li>');
    });
    if (haster.length) ut.push('<li class="hast"><p class="haster">Dette haster</p>' + haster.slice(0, 5).map(function (o) { return '<a href="' + til(o) + '"><b>' + esc(o.nr) + '</b><span>' + V.frist(o).tekst + '</span><span>' + V.steg[o.steg].skal + '</span></a>'; }).join('') + (haster.length > 5 ? '<p>Og ' + (haster.length - 5) + ' til. De ligger først i bunkene under.</p>' : '') + '</li>');
    if ((D.meldinger || []).length) ut.push('<li class="rad"><p><b>' + V.flertall(D.meldinger.length, 'melding', 'meldinger') + '</b> ' + (D.meldinger.length === 1 ? 'er klar' : 'er klare') + ' til å sendes.</p><a class="knapp knapp-liten" href="#meldinger">Se på ' + (D.meldinger.length === 1 ? 'den' : 'dem') + '</a></li>');
    if (D.butikk && !D.butikk.apen) ut.push('<li class="rad"><p><b>Nettbutikken tar ikke imot bestillinger nå.</b> Kundene leser: «' + esc(D.butikk.melding) + '»</p></li>');
    return ut.length ? '<ul class="lapp forst' + (haster.length || feil.length || stopp.length || (D.meldt || []).length ? ' har-hast' : '') + '" aria-label="Se på dette først">' + ut.join('') + '</ul>' : '';
  }
  /* Målebåndet: hvor mange bestillinger som ligger på hvert steg. */
  function maalebaand() {
    return stegene().length < 2 ? '' : '<nav class="maal" aria-label="Stegene">' + stegene().map(function (s) {
      var n = paa(s).length;
      return '<a href="#idag' + (bare === s ? '' : '/' + s) + '"' + (bare === s ? ' aria-current="true"' : '') + (n ? '' : ' class="er-tom"') + '><b>' + n + '</b>' + V.steg[s].kort + '</a>';
    }).join('') + '</nav>';
  }
  function stasjon(steg) {
    var b = bunke(steg), igjen = paa(steg), n = igjen.length, vis = bare ? b : b.slice(0, maks()), hylla = D.hylla.slice(), knapper = '', uten = igjen.filter(function (o) { return !o.skrevetUt; }), velg = velger && steg === 'sende';
    if (steg === 'sjekk' && n > 1) knapper = '<a class="knapp knapp-hoved" href="' + skriv('ark', igjen) + '">Skriv ut ' + (n === 2 ? 'begge' : 'alle ' + n) + ' arkene</a>';
    if (steg === 'hekle' && n) knapper = '<a class="knapp knapp-hoved" href="#skann">Ferdig? Skann merkelappen</a>';
    if (steg === 'pakke' && n > 1) knapper = '<a class="knapp knapp-hoved" href="#skann/pakke">Skann for å pakke</a>' + (uten.length > 1 ? '<a class="knapp" href="' + skriv('adresse', uten) + '">Skriv ut ' + uten.length + ' adresselapper</a>' : '');
    if (steg === 'sende' && !velger && velgbare().length > 1) knapper = '<button type="button" class="knapp" data-velger>Velg flere</button>';
    if (velg) vis = velgbare();
    return '<section class="stasjon" aria-labelledby="h-' + steg + '"><div class="stasjon-hode"><div><h2 id="h-' + steg + '">' + (hekler() ? 'Dette skal lages' : '<b class="steg-nr">' + (V.stegrekke.indexOf(steg) + 1) + '</b> ' + V.steg[steg].kort) + '</h2>' + (n ? '<p>' + (hekler() ? 'Den øverste haster mest. Når hamsteren er ferdig, skanner du merkelappen.' : steg === 'sende' ? 'Ta bare med esker som står her. Lever dem på posten, skriv nummeret fra kvitteringen, og trykk «Sendt».' : V.steg[steg].hva) + '</p>' : '') + '</div><div class="stasjon-knapper">' + knapper + '</div></div>' +
      (!b.length ? '<p class="steg-tom">Ingenting her nå.</p>' : steg === 'hekle' && !hekler() ? '<ul class="lapp bunke-ute">' + vis.map(ute).join('') + '</ul>' : '<ul class="bunke">' + vis.map(function (o) {
        var t = null;
        if (steg === 'sjekk' && !o.laget && !o.erHeklet) { t = fraHylla(hylla, o); hylla = hylla.filter(function (h) { return h !== t; }); }
        return slip(o, steg, n === 1, t);
      }).join('') + '</ul>') + (b.length > vis.length && !velg ? '<p class="flere"><a class="knapp" href="#idag/' + steg + '">Vis alle ' + b.length + '</a></p>' : '') + '</section>';
  }
  /* Det som ikke skal gjøres noe med akkurat nå. */
  function forSeg() {
    var adresse = D.ordrer.filter(function (o) { return !o.vent && !o.harAdresse; }), vent = D.ordrer.filter(function (o) { return o.vent; });
    var hvem = function (o) { return '<p><b>' + lenke(o) + '</b> ' + (o.mottaker ? 'til ' + esc(o.mottaker) + ', ' : '') + esc(o.hamster.navn); };
    return (adresse.length ? '<section class="lapp forseg"><h2>Mangler adresse</h2><p class="hjelp">' + (hekler() ? 'Vent med disse. Vi vet ikke hvor de skal ennå.' : 'Mottakeren skriver adressen selv. Så kommer bestillingen opp over.') + '</p><ul>' + adresse.map(function (o) {
      return '<li class="rad">' + hvem(o) + (hekler() ? '' : '<br><span class="hjelp">' + (o.adresseMeldingKlar ? 'Meldingen er skrevet, men ikke sendt ennå' : o.adresseSpurt ? 'Spurt ' + V.dato(o.adresseSpurt, { weekday: 'long', day: 'numeric', month: 'long' }) + '. Ikke svart ennå' : 'Ikke spurt ennå') + '</span>') + '</p>' + (hekler() ? '' : o.adresseMeldingKlar ? '<a class="knapp knapp-liten" href="#meldinger">Se meldingen</a>' : '<button type="button" class="knapp knapp-liten" data-purr="' + esc(o.id) + '" data-type="' + (o.adresseSpurt ? 'purring_adresse' : 'spor_adresse') + '">' + (o.adresseSpurt ? 'Spør en gang til' : 'Spør om adressen') + V.hvem('for ' + o.nr) + '</button>') + '</li>';
    }).join('') + '</ul></section>' : '') +
    (vent.length ? '<section class="lapp forseg"><h2>På vent</h2><ul>' + vent.map(function (o) {
      return '<li class="rad">' + hvem(o) + '<br>' + esc(o.vent) + (!hekler() && V.esken(o) ? '<br><b class="haster">' + V.esken(o) + '</b>' : '') + '</p>' + (hekler() ? '' : '<button type="button" class="knapp knapp-liten" data-fortsett="' + esc(o.id) + '">Ta av vent' + V.hvem(o.nr) + '</button>') + '</li>';
    }).join('') + '</ul></section>' : '');
  }
  function valglinje() {
    if (!velger) return '';
    var n = Object.keys(valgt).length, alle = velgbare().length;
    return '<div class="valglinje" role="region" aria-label="Valgte bestillinger"><p aria-live="polite">' + (n ? n + ' valgt' : 'Trykk på dem du vil velge') + '</p>' +
      (n < alle ? '<button type="button" class="lenke" data-alle>Velg alle ' + alle + '</button>' : '') + '<button type="button" class="lenke" data-ferdigvalgt>Avbryt</button>' +
      '<button type="button" class="knapp knapp-liten knapp-hoved" data-gjorvalgte' + (n ? '' : ' disabled') + '>' + V.steg.sende.knapp + '</button></div>';
  }

  function bygg(rot) {
    var iArbeid = D.ordrer.filter(iKo), venter = hekler() ? 0 : D.ordrer.filter(function (o) { return o.vent || !o.harAdresse; }).length, neste = iArbeid.filter(function (o) { return o.frist; })[0], prover = D.ordrer.filter(function (o) { return o.prove; }).length;
    D.blandet = prover > 0 && prover < D.ordrer.length;
    var innledning = V.dato(D.idag, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, function (b) { return b.toUpperCase(); }) + (D.erVirkedag ? '. ' : ', en fridag. Fristene teller bare virkedager. ') +
      (iArbeid.length ? V.flertall(iArbeid.length, 'bestilling er i gang', 'bestillinger er i gang') + (venter ? ', og ' + venter + ' venter' : '') + '.' + (neste && neste.dagerIgjen > 1 ? ' Den første skal sendes senest ' + V.dato(neste.frist, { weekday: 'long', day: 'numeric', month: 'long' }) + '.' : '')
        : 'Alt er gjort. Nye bestillinger legger seg her av seg selv.' + (D.sendtUka ? ' ' + V.flertall(D.sendtUka, 'hamster er sendt', 'hamstere er sendt') + ' denne uka.' : ''));
    rot.innerHTML = '<div class="idag"><div class="side-hode"><div><h1>I dag</h1><p>' + innledning + '</p>' + (prover && !D.blandet ? '<p><span class="prove">Prøve</span> Alle bestillingene er prøver. Ingen hamster skal sendes i posten.</p>' : '') + '</div></div>' +
      (bare ? '' : forst()) + maalebaand() + (bare ? [bare] : stegene()).map(stasjon).join('') + (bare ? '<p><a class="knapp" href="#idag">Se alle stegene</a></p>' : forSeg()) + valglinje() + '</div>';
    lytt(rot, rot.firstChild);
    V.teller('meldinger', (D.meldinger || []).length);
  }

  // ---------- Det man kan gjøre ----------
  function oppdatert(ordrer) { ordrer.forEach(function (ny) { D.ordrer = D.ordrer.map(function (o) { return o.id === ny.id ? ny : o; }); }); }
  function lytt(rot, el) {
    var lapp = function (id) { return el.querySelector('.slip[data-id="' + id + '"]'); };
    var tegn = function (id) { bygg(rot); var l = id && rot.querySelector('.slip[data-id="' + id + '"]'); if (l) l.focus({ preventScroll: true }); };
    /* Meldingene og hylla endrer seg også når noe gjøres. Hentes i bakgrunnen, uten å flytte på noe. */
    var hentResten = function () { return V.api('idag').then(function (d) { D.meldinger = d.meldinger; D.hylla = d.hylla; D.sendtUka = d.sendtUka; D.stoppet = d.stoppet; V.teller('meldinger', (d.meldinger || []).length); }).catch(function () {}); };

    function send(ids, mer) {
      var data = Object.assign({ ids: ids, steg: 'sende', rev: V.rev(ids.map(finn)) }, mer);
      ids.forEach(function (id) { var l = lapp(id); if (l) hoyde[id] = l.offsetHeight; });
      return V.api('steg', data).then(function (r) {
        oppdatert(r.ordrer); ids.forEach(function (id) { ferdig[id] = true; delete sporing[id]; });
        velger = false; valgt = {}; tegn(ids.length === 1 && ids[0]);
        V.si((ids.length === 1 ? r.ordrer[0].nr + ' er sendt.' : V.flertall(ids.length, 'bestilling', 'bestillinger') + ' er sendt.') + V.sammeSpor(r), { angre: function () { angre(ids); } });
        hentResten();
      });
    }
    function angre(ids) {
      return V.api('steg', { ids: ids, steg: 'sende', angre: true }).then(function (r) {
        ids.forEach(function (id) { delete ferdig[id]; });
        if (!rot.isConnected) { V.friskOpp(); return V.si('Angret.' + V.varslet(r.varslet)); }     // man har gått videre til en annen side
        oppdatert(r.ordrer); tegn(ids[0]); V.si('Angret. ' + (ids.length === 1 ? r.ordrer[0].nr : 'Bestillingene') + ' ligger der igjen.' + V.varslet(r.varslet));
        hentResten();
      }).catch(V.siFeil);
    }
    var feilet = function (b) { return function (e) { if (b.isConnected) { b.disabled = false; if (document.activeElement === document.body) b.focus({ preventScroll: true }); } V.siFeil(e); if (V.utdatert(e) && rot.isConnected) V.oppdater(); }; };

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
    var medSpor = function (b, ids, mer) {
      b.disabled = true;
      return V.sporStemmer(ids.map(function (i) { return spor(finn(i)); })).then(function (ja) {
        if (ja) return send(ids, mer).catch(function (e) { b.disabled = false; throw e; });
        b.disabled = false; var f = ids.length === 1 && lapp(ids[0]); if (f) f.querySelector('[data-sporing]').focus();
      });
    };
    el.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      var d = b.dataset, l = b.closest('.slip'), id = l && l.dataset.id;
      if ('gjor' in d) medSpor(b, [id], { sporing: spor(finn(id)) }).catch(feilet(b));
      else if ('angre' in d) { b.disabled = true; angre([id]); }
      else if (d.hylle) {
        b.disabled = true;
        V.api('laget_lagre', { id: d.hylle, ordre: id }).then(function (m) { return V.api('ordre', { id: id }).then(function (o) {
          oppdatert([o]); D.hylla = D.hylla.filter(function (h) { return h.id !== m.id; }); tegn(id);
          V.si(o.nr + ' får nr. ' + m.nr + ' fra hylla. Skriv ut arket, så følger merkelappen med.', { angre: function () { V.api('laget_lagre', { id: m.id, ordre: '' }).then(function () { return rot.isConnected ? V.oppdater() : V.friskOpp(); }).catch(V.siFeil); } });
        }); }).catch(feilet(b));
      }
      else if ('velger' in d) { velger = true; valgt = {}; bygg(rot); var f = rot.querySelector('[data-velg]'); if (f) f.focus({ preventScroll: true }); }
      else if ('alle' in d) { velgbare().forEach(function (o) { valgt[o.id] = true; }); bygg(rot); }
      else if ('ferdigvalgt' in d) { velger = false; valgt = {}; bygg(rot); }
      else if ('gjorvalgte' in d) { var ids = Object.keys(valgt), numre = {}; ids.forEach(function (i) { numre[i] = spor(finn(i)); }); medSpor(b, ids, { sporinger: numre }).catch(feilet(b)); }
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
      var ny = stegene().length > 1 && stegene().indexOf(param) >= 0 ? param : '';
      if (ny !== bare) { velger = false; valgt = {}; }
      bare = ny;
      if (velger) { var kan = velgbare().map(function (o) { return o.id; }); Object.keys(valgt).forEach(function (id) { if (kan.indexOf(id) < 0) delete valgt[id]; }); if (!kan.length) velger = false; }
      bygg(rot);
    });
  }, forlat: function () { velger = false; valgt = {}; } });
})();
