/* «Ordrer»: finn en bestilling (#ordrer), og alt om den på én side (#ordre/TEST-101).
   Øverst på bestillingen ligger klippekortet: ett klipp i kanten for hvert steg som er ferdig, og det neste som skal gjøres.
   Den som hekler, ser det samme som står på arket. Felter som mangler i svaret, blir ikke tegnet. */
'use strict';
(function () {
  var esc = V.esc;
  var lenkeTil = function (o) { return '#ordre/' + encodeURIComponent(o.nr); };
  V.sitat = function (o) { return o.brodering ? '«' + o.brodering + '»' : 'uten ord'; };
  /* Når noe angres etter at e-posten er gått, må kjøperen få vite det av oss. nr: ordrenumrene det gjelder. */
  V.varslet = function (nr) { return !nr || !nr.length ? '' : ' Kjøperen' + (nr.length > 1 ? ' av ' + nr.join(' og ') : '') + ' har alt fått beskjed om at den er sendt.'; };

  // ---------- Hamsteren med ordene på magen ----------
  /* Hvor magen er på bildene som fulgte med: x, y og bredde i prosent. Tallene står i js/hamstere.js. */
  var MAGE = {}; HH.hamsters.forEach(function (h) { MAGE[h.id] = [h.belly.x, h.belly.y, h.belly.w]; });
  var hamstere = null, hentet = 0;             // huskes et minutt, så en ny hamster eller et flyttet skilt kommer med
  V.hentHamstere = function () { if (Date.now() - hentet > 60000) { hamstere = null; hentet = Date.now(); } return hamstere || (hamstere = V.api('hamstere').then(function (r) { return r.hamstere; }).catch(function (e) { hamstere = null; throw e; })); };
  /* Er hamsteren tatt fra hylla og har eget bilde, er det den man skal finne igjen, og da vises den. */
  V.hamsterfigur = function (o, alle) {
    if (o.laget && o.laget.bilde) return '<figure class="magefigur"><img src="' + esc(o.laget.bilde) + '" alt="Hamster nr. ' + o.laget.nr + ' fra hylla"></figure>';
    if (!o.hamster.bilde) return '<figure class="magefigur uten-bilde"></figure>';
    var h = (alle || []).filter(function (x) { return x.id === o.hamster.id; })[0] || {}, m = h.mage ? [h.mage.x, h.mage.y, h.mage.w] : (!h.bildePath && MAGE[o.hamster.id]) || [50, 66, 36];
    var lengst = String(o.brodering).split(' ').reduce(function (n, d) { return Math.max(n, V.tegn(d).length); }, 3), linje = Math.max(lengst, Math.ceil(V.tegn(o.brodering).length / 2) + 1);
    return '<figure class="magefigur"><img src="' + esc(o.hamster.bilde) + '" alt="' + esc(o.hamster.navn) + '">' + (o.brodering ? '<span aria-hidden="true" style="left:' + (+m[0]) + '%;top:' + (+m[1]) + '%;max-width:' + (+m[2]) + '%;font-size:' + Math.max(2.6, Math.min(9.5, m[2] / (.5 * linje + 1.9))).toFixed(2) + 'cqw">' + esc(o.brodering) + '</span>' : '') + '</figure>';
  };

  // ---------- Listen ----------
  var FILTER = [['aktive', 'Det vi jobber med'], ['sjekk', 'Skal gjøres klare'], ['hekle', 'Lages nå'], ['pakke', 'Skal pakkes'], ['sende', 'Skal sendes'], ['adresse', 'Mangler adresse'], ['vent', 'På vent'], ['sendt', 'Sendt'], ['avbestilt', 'Avbestilt'], ['alle', 'Alle']];
  var L = { filter: 'aktive', sok: '', antall: 50 };
  function rad(o) {
    var f = V.frist(o), apen = o.steg !== 'sendt' && o.steg !== 'avbestilt';
    return '<li><a class="rad ordrerad" href="' + lenkeTil(o) + '">' + (o.hamster.bilde ? '<img src="' + esc(o.hamster.bilde) + '" alt="" width="48" height="60" loading="lazy">' : '<span class="uten-bilde"></span>') +
      '<span class="rad-navn"><b>' + esc(o.mottaker) + '</b>' + (o.sted ? ', ' + esc(o.sted) : '') + '<br><span class="hjelp">' + esc(o.nr) + ', ' + esc(o.hamster.navn) + ', ' + esc(V.sitat(o)) + (L.sok.trim() && String(o.kjoper || '').toLowerCase().indexOf(L.sok.trim().toLowerCase()) >= 0 ? ', bestilt av ' + esc(o.kjoper) : '') + '</span></span>' +
      '<span class="rad-steg"><span class="stegnavn">' + (o.vent && apen ? 'På vent' : !o.harAdresse && apen ? 'Mangler adresse' : V.steg[o.steg].skal) + '</span>' + (apen && o.frist ? '<br><span class="hjelp' + (f.haster ? ' haster' : '') + '">' + f.tekst + '</span>' : '') + '</span></a></li>';
  }
  /* Serveren gir høyst 200 om gangen, så lange lister hentes i flere omganger. */
  function hentTil(n, alt) {
    alt = alt || [];
    return V.api('ordrer', { filter: L.filter, sok: L.sok, fra: alt.length, antall: Math.min(200, n - alt.length) }).then(function (r) {
      alt = alt.concat(r.ordrer); return r.ordrer.length && alt.length < Math.min(n, r.antall) ? hentTil(n, alt) : { antall: r.antall, ordrer: alt };
    });
  }
  function hentListe(rot) {
    var min = L.nr = (L.nr || 0) + 1;
    return hentTil(L.antall).then(function (r) {
      if (min !== L.nr || !rot.querySelector('#treff')) return;
      rot.querySelector('#treff').innerHTML = r.antall ? '<p class="treff" role="status">' + V.flertall(r.antall, 'bestilling', 'bestillinger') + '</p><ul class="lapp ordreliste">' + r.ordrer.map(rad).join('') + '</ul>' + (r.antall > r.ordrer.length ? '<button type="button" class="knapp" id="flere">Vis flere</button>' : '')
        : '<div class="tomt" role="status"><h2>Ingen treff</h2><p>' + (L.sok ? 'Vi fant ingenting på «' + esc(L.sok) + '». Søk på navn, nummer, sted eller ord, eller velg «Alle».' : 'Her er det tomt akkurat nå.') + '</p></div>';
      var f = rot.querySelector('#flere'); if (f) f.onclick = function () {
        var sist = r.ordrer.length; f.disabled = true; L.antall += 50;
        hentListe(rot).then(function () { var ny = rot.querySelectorAll('.ordrerad')[sist]; if (ny) ny.focus({ preventScroll: true }); }, function (e) { L.antall -= 50; f.disabled = false; f.focus(); V.siFeil(e); });
      };
    });
  }
  V.side('ordrer', { tittel: 'Ordrer', meny: 'Ordrer', roller: ['eier', 'verksted'], frisk: true, tegn: function (rot, param) {
    if (FILTER.some(function (f) { return f[0] === param; })) L.filter = param;
    if (rot.querySelector('#treff')) return hentListe(rot);        // oppfriskning: behold søket og det man skriver
    rot.innerHTML = '<div class="side-hode"><div><h1>Ordrer</h1></div></div><form class="sok" role="search"><div class="felt"><label for="sok">Søk</label><input id="sok" type="search" autocomplete="off" placeholder="Navn, nummer, sted eller ord" value="' + esc(L.sok) + '"></div>' +
      '<div class="felt"><label for="filter">Vis</label><select id="filter">' + FILTER.map(function (f) { return '<option value="' + f[0] + '"' + (f[0] === L.filter ? ' selected' : '') + '>' + f[1] + '</option>'; }).join('') + '</select></div></form><div id="treff"></div>';
    var vent = null, sok = rot.querySelector('#sok'), hent = function () { L.antall = 50; hentListe(rot).catch(V.siFeil); };
    sok.oninput = function () { clearTimeout(vent); vent = setTimeout(function () { L.sok = sok.value.trim(); hent(); }, 250); };
    rot.querySelector('#filter').onchange = function (e) { L.filter = e.target.value; hent(); };
    rot.querySelector('.sok').onsubmit = function (e) { e.preventDefault(); clearTimeout(vent); L.sok = sok.value.trim(); hent(); sok.blur(); };
    return hentListe(rot);
  } });

  // ---------- Én bestilling ----------
  var TYPE = { tekst: 'Skrevet hilsen', lyd: 'Lydhilsen', video: 'Videohilsen' };
  var MELDING = { bekreftelse: 'Takk for bestillingen', spor_adresse: 'Spørsmål om adressen', purring_adresse: 'Påminnelse om adressen', sendt: 'Hamsteren er sendt', avbestilt: 'Bestillingen er avbestilt' };
  var STATUS = { klar: 'Ikke sendt ennå', sendt: 'Sendt', droppet: 'Ikke sendt, trengs ikke lenger' };

  /* Notatet og sporingsnummeret man holder på med på hver bestilling. Siden tegnes på nytt når noe annet lagres, og da skal ikke det være borte. */
  var utkast = {};
  function husk(id, felt, verdi) { var u = utkast[id] = utkast[id] || {}; if (verdi) u[felt] = verdi; else delete u[felt]; }
  /* På PC ligger lappene i to spalter, på mobil i én. De flyttes i selve siden, så Tab følger det man ser. */
  var BRED = window.matchMedia('(min-width: 901px)');
  function ordne(ark) {
    if (!ark) return;
    [].slice.call(ark.querySelectorAll('[data-plass]')).sort(function (a, b) { return a.dataset.plass - b.dataset.plass; }).forEach(function (d) { ark.children[BRED.matches && /[235]/.test(d.dataset.plass) ? 1 : 0].appendChild(d); });
  }
  BRED.addEventListener('change', function () { ordne(document.querySelector('.ordre-ark')); });

  V.side('ordre', { tittel: 'Bestilling', under: 'ordrer', frisk: true, tegn: function (rot, param) {
    return Promise.all([V.api('ordre', { id: param }), V.hentHamstere().catch(function () { return []; }), V.meg.rolle === 'hekler' ? V.api('lapp', { id: param }) : null]).then(function (r) { bygg(rot, r[0], r[1], r[2] && r[2].lapp); });
  } });

  /* lapp: det som står på arket. Bare den som hekler, får det her. De andre åpner arket under «Utskrift». */
  function bygg(rot, o, alle, lapp) {
    var hekler = V.meg.rolle === 'hekler', eier = V.meg.rolle === 'eier', ferdig = o.steg === 'sendt', av = o.steg === 'avbestilt', apen = !ferdig && !av;
    var kan = !hekler && apen;                                     // kan rette opp
    var steg = V.stegrekke, siste = steg.filter(function (s) { return o.gjort[s]; }).pop();       // bare det siste som er gjort, kan angres
    if (hekler && siste !== 'hekle') siste = null;
    var skriv = function (hva) { return '#utskrift/' + encodeURIComponent(hva + '/' + o.id); };
    var gul = function (vei, tekst) { return '<a class="knapp knapp-hoved" href="' + vei + '">' + tekst + '</a>'; };
    var knapp = function (gjor, tekst, mer) { return '<button type="button" class="knapp knapp-liten' + (mer || '') + '" data-gjor="' + gjor + '">' + tekst + '</button>'; };
    if (rot.isConnected) document.title = o.nr + ' – Verkstedet';

    function neste() {
      if (av) return '<h2>Avbestilt</h2><p>' + (o.avbestilt ? V.dato(o.avbestilt, { day: 'numeric', month: 'long' }) + (o.avbestiltGrunn ? ': ' + esc(o.avbestiltGrunn) : '') + '. ' : '') + 'Ikke lag eller send denne.</p>' + (o.paaHylla ? '<p>Hamsteren er nr. ' + o.paaHylla + ' på hylla nå. ' + V.tilHylla(o.paaHylla) + '</p>' : o.gjort.sjekk ? '<p>Arket er skrevet ut. Ta det tilbake, og kast det.</p>' : '') + 
        (hekler || o.slettet ? '' : o.betaling === 'venter' ? '<p>Den ble aldri betalt, så den kan ikke tas opp igjen.</p>' : '<div class="knapper"><button type="button" class="knapp" data-gjor="gjenopprett">Ta den opp igjen</button></div>');
      if (ferdig) return '<h2>Sendt ' + V.dato(o.gjort.sende, { weekday: 'long', day: 'numeric', month: 'long' }) + '</h2><p>' + (o.sporing ? 'Sporingsnummer <span class="velgbar">' + esc(o.sporing) + '</span>' : 'Uten sporingsnummer') + '</p><div class="knapper">' + knapp('sporing', o.sporing ? 'Endre sporingsnummeret' : 'Legg til sporingsnummer') + knapp('angre', 'Angre «Sendt»') + '</div>';
      if (o.vent) return '<h2>På vent</h2><p>' + esc(o.vent) + '</p>' + (!hekler && V.esken(o) ? '<p class="feil">' + V.esken(o) + '</p>' : '') + (hekler ? '<p class="hjelp">Vent med denne til den er tatt av vent.</p>' : '<div class="knapper"><button type="button" class="knapp knapp-hoved" data-gjor="fortsett">Ta av vent</button></div>');
      if (!V.steg[o.steg].kort) return '<h2>' + V.steg[o.steg].skal + '</h2><p>Vent med denne til den er betalt.</p>';
      var f = V.frist(o), s = o.steg, angre = siste ? knapp('angre', 'Angre «' + V.steg[siste].gjort + '»') : '';
      // Er noe endret mens arket, hamsteren eller esken er ute, står alt som må gjøres her til det er gjort.
      var gjor = hekler ? [] : [V.esken(o), o.paaHylla ? 'Den som var heklet, er nr. ' + o.paaHylla + ' på hylla nå. ' + V.tilHylla(o.paaHylla) : '', o.arkGammelt ? 'Ta tilbake arket som er skrevet ut, og kast det.' : ''].filter(Boolean);
      var ut = '<h2>' + (hekler && s === 'hekle' ? (o.laget || o.erHeklet ? 'Denne skal du gjøre klar' : 'Denne skal du lage') : V.steg[s].skal) + '</h2><p class="' + (f.haster ? 'haster' : '') + '">' + f.tekst + (f.haster && o.dagerIgjen < 0 ? '. Skulle vært sendt ' + V.dato(o.frist) : '') + '</p>' +
        (hekler && o.arkGammelt ? '<p class="feil">Noe er endret. Spør den som ga deg arket, om et nytt.</p>' : gjor.length > 1 ? '<div class="feil gjor-forst"><p>Noe er endret. Gjør dette først:</p><ol>' + gjor.map(function (g) { return '<li>' + g + '</li>'; }).join('') + '</ol></div>' : gjor.length ? '<p class="feil">' + (o.arkGammelt ? 'Noe er endret. ' : '') + gjor[0] + '</p>' : '') +
        (o.lappFeil ? '<p class="feil">Det stemte ikke da merkelappen ble skannet ' + V.tid(o.lappFeil) + '. Se på hamsteren, og skann den på nytt.</p>' : '');
      if (hekler && s !== 'hekle') return ut + '<p class="hjelp">' + (s === 'sjekk' ? 'Vent med denne. Arket er ikke klart.' : 'Du trenger ikke gjøre mer med denne.') + '</p>' + (angre ? '<div class="knapper">' + angre + '</div>' : '');
      if (s === 'sjekk') return ut + '<p>' + V.steg.sjekk.hva + '</p><div class="knapper">' + gul(skriv('ark'), o.arkGammelt ? 'Skriv ut nytt ark' : 'Skriv ut arket') + '</div>';
      if (s === 'hekle') return ut + '<p>Når hamsteren er ferdig, skannes merkelappen rundt halsen. Da går den videre av seg selv.</p><div class="knapper">' + gul('#skann', 'Skann merkelappen') + (hekler ? '' : '<a class="knapp knapp-liten" href="' + skriv('ark') + '">Skriv ut arket på nytt</a>' + angre) + '</div>';
      if (s === 'pakke' && !o.harAdresse) return ut + '<p class="feil">Vi mangler adressen. Vent med å pakke den.</p><div class="knapper">' + angre + '</div>';
      if (s === 'pakke') return ut + '<p>' + V.steg.pakke.hva + '</p><div class="knapper">' + gul('#skann/' + encodeURIComponent('pakke/' + o.nr), 'Pakk denne') + (o.skrevetUt ? '' : '<a class="knapp knapp-liten" href="' + skriv('adresse') + '">Skriv ut adresselappen</a>') + angre + '</div>';
      if (o.meldt) return ut + '<p class="feil">Hilsenen er meldt. ' + (eier ? 'Se på den under før pakken sendes.' : 'Si fra til en eier, og vent med å sende pakken.') + '</p>';
      return ut + '<div class="felt"><label for="spor">Sporingsnummer, hvis den har det</label><input id="spor" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" value="' + esc((utkast[o.id] || {}).spor || o.sporing) + '"></div>' +
        '<div class="knapper"><button type="button" class="knapp knapp-hoved" data-gjor="ferdig">' + V.steg.sende.knapp + '</button>' + angre + '</div>';
    }
    var kort = '<section class="klippekort" aria-label="Hvor den er"><ol>' + steg.map(function (s) {
      return '<li class="' + (o.gjort[s] ? 'er-klippet' : s === o.steg ? 'er-naa' : '') + '"' + (s === o.steg ? ' aria-current="step"' : '') + '><b>' + (o.gjort[s] ? V.steg[s].gjort : V.steg[s].kort) + '</b>' + (o.gjort[s] ? '<span>' + V.dato(o.gjort[s], { day: 'numeric', month: 'short' }) + '</span>' : '') + '</li>';
    }).join('') + '</ol><div class="neste">' + neste() + '</div></section>';

    var hamster = '<section class="lapp ordre-hamster" data-plass="1">' + V.hamsterfigur(o, alle) + '<div><h2>' + V.delbart(o.hamster.navn) + '</h2>' + (o.laget ? '<p>Nr. ' + o.laget.nr + ' fra hylla' + (o.laget.navn ? ', ' + esc(o.laget.navn) : '') + '</p>' : '') +
      (o.brodering ? V.rutetekst(o.brodering) + '<p class="hjelp">' + Merkelapp.antall(o.brodering) + ' tegn på magen</p>' : '<p class="uten-ord">' + (o.ordSlettet ? 'Ordene er slettet' : 'Uten ord på magen') + '</p>') +
      '<div class="knapper">' + (o.brodering ? knapp('kopierOrd', 'Kopier ordene') : '') + (kan ? knapp('ord', o.brodering ? 'Rett opp ordene' : 'Legg til ord') + knapp('hamster', 'Bytt hamster') : '') + (o.laget && apen && !o.gjort.pakke ? knapp('hylla', 'Legg tilbake på hylla') : '') + '</div></div></section>';
    if (lapp && lapp.hamster) hamster += '<section class="lapp" data-plass="2"><h2>Slik gjør du</h2><ol class="lp-steg">' + Merkelapp.steg(lapp).map(function (s) { return '<li><b>' + s[0] + '</b><br>' + s[1] + '</li>'; }).join('') + '</ol></section>' +
      (lapp.laget || lapp.erHeklet ? '' : '<section class="lapp op" data-plass="3">' + (lapp.oppskrift ? Merkelapp.oppskrift(lapp.oppskrift) : '<h4>Oppskriften</h4><p>Den er ikke skrevet ennå. Spør den som ga deg arket.</p>') + '</section>');

    function mottaker() {
      if (o.slettet) return '<p>Navn, adresse og mobilnummer er slettet.</p>';
      if (o.harAdresse) return '<address class="adresse velgbar">' + esc(o.mottaker) + '<br>' + esc(o.adresse) + '<br>' + esc(o.postnr) + ' ' + esc(o.sted) + '</address>' + (o.mobil ? '<p>Mobil ' + esc(o.mobil) + '</p>' : '') +
        '<div class="knapper">' + knapp('kopierAdresse', 'Kopier adressen') + (kan ? knapp('adresse', 'Rett opp') : '') + '</div>';
      var klar = o.adresseMeldingKlar, spurt = o.adresseSpurt;
      return '<p class="adresse">' + esc(o.mottaker) + '</p><p>' + (klar ? 'Meldingen som spør om adressen er skrevet, men ikke sendt ennå.' : spurt ? 'Spurt på mobil ' + esc(o.mobil) + ' ' + V.dato(spurt, { day: 'numeric', month: 'long' }) + '. Ikke svart ennå.' : 'Vi har ikke adressen, og mottakeren er ikke spurt ennå.') + '</p>' +
        (kan ? '<div class="knapper">' + (klar ? '<a class="knapp knapp-liten" href="#meldinger">Se meldingen</a>' : o.adresseLenke ? knapp('purr', spurt ? 'Spør en gang til' : 'Spør mottakeren') : '') + (o.adresseLenke ? knapp('kopierLenke', 'Kopier lenken til skjemaet') : '') + knapp('adresse', 'Skriv inn adressen') + '</div>' : '');
    }
    function hilsen() {
      var h = o.hilsen, slett = eier ? knapp('hilsenSlett', 'Slett hilsenen') : '';
      if (h.slettet) return '<section class="lapp" id="hilsenen" data-plass="3"><h2>Hilsenen</h2><p>Hilsenen er slettet for godt. QR-koden viser ikke noe lenger.</p>' + (h.meldtGrunn ? '<p>Mottakeren skrev:</p><blockquote>' + esc(h.meldtGrunn) + '</blockquote>' : '') + '</section>';
      return '<section class="lapp' + (o.meldt ? ' er-meldt' : '') + '" id="hilsenen" data-plass="3"><h2>Hilsenen</h2><p>' + TYPE[h.type] + (h.type === 'tekst' ? (h.tegn ? ', ' + h.tegn + ' tegn' : ', uten tekst') : '') + '. ' + (h.apnet ? 'Åpnet første gang ' + V.tid(h.apnet) + '.' : 'Ikke åpnet ennå.') + '</p><p class="hjelp">' + (h.visAvsender ? 'Mottakeren får se hvem den er fra.' : 'Avsenderen er hemmelig. Ikke røp hvem som har bestilt.') + (o.meldt || h.skjult ? '' : ' Innholdet er privat, også for oss.') + '</p>' +
        (h.skjult ? '<p><b>Hilsenen er tatt bort.</b> QR-koden viser ikke noe lenger.</p>' + (eier ? '<div class="knapper">' + knapp('hilsenTilbake', 'Legg den tilbake') + slett + '</div>' : '')
          : o.meldt ? '<p class="feil">Meldt av den som fikk den ' + V.tid(h.meldt) + '.</p>' + (h.meldtGrunn ? '<blockquote>' + esc(h.meldtGrunn) + '</blockquote>' : '') + (eier ? '<p>Du kan åpne den for å se om den er grei. Det blir skrevet i loggen. Har mottakeren skrevet hvordan vi når dem, svarer du dem, men ikke røp hvem kjøperen er.</p><div class="knapper">' + knapp('hilsen', 'Se hilsenen', ' knapp-hoved') + '</div>' : '<p>Bare en eier kan åpne den, så si fra til en av dem.</p>') : slett && '<div class="knapper">' + slett + '</div>') + '</section>';
    }
    function pris() {
      var p = o.priser, linje = function (t, n) { return '<div class="rad"><span>' + t + '</span><span>' + V.kr(n) + '</span></div>'; };
      return '<section class="lapp" id="prisen" data-plass="6"><h2>Kjøper og pris</h2>' + (o.slettet ? '<p>Navnet og e-posten er slettet.</p>' : '<p>' + (o.kjoper ? '<b>' + esc(o.kjoper) + '</b><br>' : '') + '<a href="mailto:' + encodeURIComponent(o.epost).replace('%40', '@') + '?subject=' + encodeURIComponent('Bestilling ' + o.nr) + '">' + esc(o.epost) + '</a></p><p class="hjelp">' + (o.kjoper ? 'Bare vi ser hvem det er. Ikke gi navnet videre.' : 'Navnet mangler. Bestillingen kom før vi spurte om det.') + '</p>') +
        (p.brodering || p.frakt ? '<div class="prislinjer">' + linje('Hamster', p.hamster) + (o.brodering ? linje('Ordene på magen', p.brodering) : '') + linje('Frakt', p.frakt) + linje('<b>Til sammen</b>', p.sum) + '</div>' : '<p>' + V.kr(p.sum) + ', alt inkludert</p>') +
        (o.betaling === 'betalt' || o.betaling === 'refundert' ? '<div class="bet-ordre" id="betalingen"></div>' : '<p class="hjelp">' + ({ test: 'Prøvebestilling. Ingen penger er trukket.', venter: 'Ikke betalt ennå.' }[o.betaling] || '') + '</p>') + (av || o.slettet || o.ordSlettet ? '' : '<p class="hjelp">' + (o.egneOrd ? 'Ingen angrerett, for ordene er kjøperens egne.' : 'Kjøperen har 14 dagers angrerett fra pakken er kommet frem. Vi betaler returen.') + '</p>') + '<div class="knapper">' + knapp('kopierKjoper', 'Kopier lenken til kjøperens side') + (av || o.slettet ? '' : knapp('kjoper', 'Rett opp navn eller e-post')) + '</div></section>';
    }
    /* Gjelder meldingen fortsatt, kan den sendes en gang til. */
    function passer(type) { return type === 'avbestilt' ? av : !av && (/_adresse$/.test(type) ? !o.harAdresse : type !== 'sendt' || ferdig); }
    function meldinger() {
      if (o.slettet) return '';
      return '<section class="lapp" id="meldingene" data-plass="4"><h2>Meldinger</h2><ul>' + o.meldinger.map(function (m) {
        var hvilken = V.hvem('«' + (MELDING[m.type] || m.type) + '»');
        return '<li class="rad"><p><b>' + (MELDING[m.type] || esc(m.type)) + '</b><br><span class="hjelp">' + (m.kanal === 'sms' ? 'SMS' : 'E-post') + ' til ' + esc(m.til) + '. ' + (m.feil && m.status === 'klar' ? 'Kom ikke frem' : STATUS[m.status]) + (m.sendt ? ' ' + V.tid(m.sendt) : '') + '</span></p><span class="rad-knapper"><button type="button" class="knapp knapp-liten" data-se="' + esc(m.id) + '">Les' + hvilken + '</button>' +
          (m.status === 'klar' ? '<a class="knapp knapp-liten" href="#meldinger">Send den' + hvilken + '</a>' : m.status === 'sendt' && passer(m.type) ? '<button type="button" class="knapp knapp-liten" data-igjen="' + esc(m.type) + '">Send på nytt' + hvilken + '</button>' : '') + '</span></li>';
      }).join('') + '</ul></section>';
    }
    var notater = o.logg.filter(function (l) { return l.type === 'notat'; });
    var logg = '<section class="lapp" id="notatene" data-plass="5"><h2>Notater</h2>' + (notater.length ? '<ul class="notater">' + notater.map(function (l) { return '<li><p>' + esc(l.tekst).replace(/\n/g, '<br>') + '</p><p class="hjelp">' + esc(l.hvem) + ', ' + V.tid(l.tid) + '</p></li>'; }).join('') + '</ul>' : '') +
      '<form id="notat"><div class="felt"><label for="notatTekst">Skriv et notat til de andre</label><textarea id="notatTekst" rows="2" maxlength="1000" aria-describedby="notatHjelp">' + esc((utkast[o.id] || {}).notat) + '</textarea><p class="hjelp" id="notatHjelp">Alle som jobber her, ser det, også de som hekler. Ikke skriv navn eller adresse.</p></div><button type="submit" class="knapp knapp-liten">Lagre notatet</button></form>' +
      '<details class="logg"' + (rot.querySelector('.logg[open]') ? ' open' : '') + '><summary>Alt som har skjedd</summary><ul>' + o.logg.filter(function (l) { return l.type !== 'notat'; }).map(function (l) { return '<li><span>' + V.tid(l.tid) + '</span> ' + esc(l.tekst) + (l.hvem ? ', ' + esc(l.hvem) : '') + '</li>'; }).join('') + '</ul></details></section>';

    rot.innerHTML = '<div class="ordre"><p class="tilbake"><a href="' + (hekler ? '#idag' : '#ordrer') + '">' + (hekler ? 'I dag' : 'Alle ordrer') + '</a></p><div class="side-hode"><div><h1>' + esc(o.nr) + '</h1><p>' + esc(o.hamster.navn) + (o.mottaker && !o.slettet ? ' til ' + esc(o.mottaker) : '') + '. Bestilt ' + V.dato(o.bestilt, { day: 'numeric', month: 'long' }) + ' på den ' + (o.side === 'frekk' ? 'frekke' : 'varme') + ' nettsiden.</p>' +
      (o.prove ? '<p><span class="prove">Prøve</span> Ingen hamster skal sendes i posten.</p>' : '') + '</div>' + (kan && V.kan('utskrift') ? '<a class="knapp" href="#utskrift/' + encodeURIComponent(o.id) + '">Se arket og lappene</a>' : '') + '</div>' +
      kort + '<div class="ordre-ark"><div>' + hamster + (hekler ? '' : '<section class="lapp" id="mottakeren" data-plass="2"><h2>Mottaker</h2>' + mottaker() + '</section>' + hilsen() + meldinger()) + logg + (hekler ? '' : pris()) + '</div><div></div></div>' +
      (kan ? '<div class="knapper ordre-bunn">' + (o.vent ? '' : '<button type="button" class="knapp" data-gjor="vent">Sett på vent</button>') + (o.frist ? '<button type="button" class="knapp" data-gjor="frist">Endre fristen</button>' : '') + '<button type="button" class="knapp knapp-farlig" data-gjor="avbestill">Avbestill</button></div>' : eier && !o.slettet ? '<div class="knapper ordre-bunn"><button type="button" class="knapp knapp-farlig" data-gjor="slettAlt">Slett alt om den</button></div>' : '') + '</div>';
    ordne(rot.querySelector('.ordre-ark'));

    var bet = rot.querySelector('#betalingen'); if (bet) V.betalingOrdre(bet, o.id);

    // ---------- Det man kan gjøre ----------
    var vis = function (ny) { bygg(rot, ny, alle, lapp); return ny; };
    var hent = function () { return V.api('ordre', { id: o.id }).then(vis); };
    var her = function () { return rot.isConnected; };                 // er man gått videre, skal ikke denne siden tegnes over den nye
    var hentHer = function () { return her() ? hent() : V.friskOpp(); };
    /* Lagrer bare hvis bestillingen fortsatt er slik den vises her. */
    function endre(felter) { return V.api('ordre_endre', Object.assign({ id: o.id, rev: V.rev([o]) }, felter)); }
    /* Det som må gjøres nå. Er det mer enn arket, står det i lappen øverst. Er noe satt tilbake til det som står på papiret, er det ingenting som skal kastes. */
    function etterpaa(ny) {
      if (o.gjort.pakke || (o.erHeklet && ny.paaHylla)) { if (her()) window.scrollTo(0, 0); return ' Øverst står det hva du må gjøre nå.'; }
      return o.arkGammelt && !ny.arkGammelt && ny.gjort.sjekk ? ' Arket fra før gjelder igjen. Er det kastet, skriver du det ut på nytt.' : o.gjort.sjekk ? ' Kast det gamle arket, og skriv ut et nytt.' : '';
    }
    /* Tegner det som ble lagret, og lar det angres med de gamle verdiene. Arket og lappene som gjaldt før, gjelder da igjen. */
    function lagret(tekst, gamle) {
      return function (ny) {
        if (!ny) return; vis(ny);
        V.si(typeof tekst === 'function' ? tekst(ny) : tekst, gamle && { angre: function () {
          V.api('ordre_endre', Object.assign({ id: o.id, rev: V.rev([ny]), angre: true }, gamle)).then(function (igjen) { return hentHer().then(function () { V.si(igjen.steg !== o.steg ? 'Angret. ' + ({ sjekk: 'Skriv ut arket på nytt.', hekle: 'Skann merkelappen på nytt, så kan den pakkes.', pakke: 'Den må pakkes på nytt.' }[igjen.steg] || '') : o.gjort.pakke && !ny.gjort.pakke ? 'Angret. Pakken er i orden slik den er.' : 'Angret'); }); }).catch(V.siFeil);
        } });
      };
    }
    function settSteg(s, angre, mer) { return V.api('steg', Object.assign({ ids: [o.id], steg: s, angre: !!angre }, mer)); }
    var GJOR = {
      ferdig: function () {
        var s = o.steg, spor = rot.querySelector('#spor'), nr = spor ? spor.value : '', samme = '';
        return V.sporStemmer([nr]).then(function (ja) {
          if (!ja) { setTimeout(function () { if (spor.isConnected) spor.focus(); }); return null; }
          return settSteg(s, false, Object.assign({ rev: V.rev([o]) }, spor ? { sporing: nr } : null)).then(function (r) { samme = V.sammeSpor(r); return hent(); });
        }).then(function (ny) {
          if (!ny) return;
          V.si(V.steg[s].gjort + '.' + samme, { angre: function () { var v = ''; settSteg(s, true).then(function (r) { v = V.varslet(r.varslet); return hentHer(); }).then(function () { V.si('Angret.' + v); }).catch(V.siFeil); } });
          husk(o.id, 'spor', ''); if (!her()) return;
          var h = rot.querySelector('.neste h2'); h.tabIndex = -1; h.focus({ preventScroll: true });
        });
      },
      angre: function () { return settSteg(siste, true).then(hent).then(function (ny) { V.si('Angret. ' + { sjekk: 'Ta tilbake arket som er skrevet ut.', hekle: 'Skann merkelappen på nytt når hamsteren er ferdig.', pakke: 'Den må pakkes på nytt.', sende: '«Sendt» er tatt bort.' }[siste] + (siste === 'sende' && ny.meldinger.some(function (m) { return m.type === 'sendt' && m.status === 'sendt'; }) ? V.varslet([ny.nr]) : '')); }); },
      fortsett: function () { return endre({ vent: '' }).then(lagret('Ikke lenger på vent', { vent: o.vent })); },
      gjenopprett: function () { return V.api('avbestill', { id: o.id, angre: true }).then(function (ny) { if (her()) vis(ny); else V.friskOpp(); V.si('Bestillingen er tatt opp igjen.' + (ny.varslet ? ' Kjøperen får en ny «Takk for bestillingen», så de vet at den lages likevel.' : '')); }); },
      kopierOrd: function (b) { return V.kopier(o.brodering, b); },
      kopierAdresse: function (b) { return V.kopier(o.mottaker + '\n' + o.adresse + '\n' + o.postnr + ' ' + o.sted, b); },
      kopierLenke: function (b) { return V.kopier(o.adresseLenke, b); },
      kopierKjoper: function (b) { return V.kopier(o.bestillingLenke, b); },
      purr: function () { return V.api('melding_ny', { id: o.id, type: o.adresseSpurt ? 'purring_adresse' : 'spor_adresse' }).then(hent).then(function () { V.si('Meldingen er skrevet. Send den under «Meldinger».'); }); },
      hylla: function () { return V.api('laget_lagre', { id: o.laget.id, ordre: '' }).then(hent).then(function (ny) { V.si('Nr. ' + o.laget.nr + ' ligger på hylla igjen. Henger det en merkelapp på den, tar du den av.' + (ny.arkGammelt ? ' Kast arket til ' + o.nr + ', og skriv ut et nytt.' : '')); }); },
      ord: function () {
        var gammelt = o.brodering;
        return V.sporr({ tittel: 'Ordene på magen', tekst: o.gjort.hekle ? 'Hamsteren er alt ' + (o.gjort.pakke ? 'pakket' : 'laget') + '. Endrer du ordene, må de sys på nytt, og den må få nytt ark og ny merkelapp.' : o.gjort.sjekk ? 'Arket er alt skrevet ut. Endrer du ordene, må du ta det tilbake og skrive ut et nytt.' : '', felt: [{ navn: 'brodering', ledetekst: 'Slik skal det stå', verdi: o.brodering, hjelp: 'Høyst 20 tegn. Store og små bokstaver blir akkurat slik du skriver dem.' }],
          utfor: function (f) { return f.brodering.trim() === gammelt ? null : endre({ brodering: f.brodering }); } })
          .then(lagret(function (ny) { return 'Ordene er endret.' + etterpaa(ny); }, { brodering: gammelt }));
      },
      hamster: function () {
        var valg = alle.filter(function (h) { return h.aktiv || h.id === o.hamster.id; }).map(function (h) { return [h.id, h.navn]; });
        return V.sporr({ tittel: 'Bytt hamster', tekst: o.erHeklet ? 'Den er alt heklet. Bytter du, tar du av merkelappen og legger den på hylla, og det må hekles en ny til ' + o.nr + '.' : o.gjort.sjekk ? 'Arket er alt skrevet ut. Bytter du, må du ta det tilbake og skrive ut et nytt.' : '', felt: [{ navn: 'hamster', ledetekst: 'Hvilken skal lages?', valg: valg, verdi: o.hamster.id }], ja: 'Bytt',
          utfor: function (f) { return f.hamster === o.hamster.id ? null : endre({ hamster: f.hamster }); } }).then(lagret(function (ny) { return 'Hamsteren er byttet.' + etterpaa(ny); }, { hamster: o.hamster.id }));
      },
      adresse: function () {
        var gamle = {}, sted = ['adresse', 'postnr', 'sted'];      // bare det som er rettet, sendes. Da overskriver vi ikke noe mottakeren har skrevet imens
        return V.sporr({ tittel: 'Hvem og hvor', tekst: o.gjort.pakke ? 'Pakken er alt pakket. Endrer du navnet eller adressen, må den ha ny adresselapp og pakkes på nytt.' : '', felt: [{ navn: 'mottaker', ledetekst: 'Navn', verdi: o.mottaker, maks: 80 }, { navn: 'adresse', ledetekst: 'Gateadresse', verdi: o.adresse, maks: 120 }, { navn: 'postnr', ledetekst: 'Postnummer', verdi: o.postnr, modus: 'numeric', maks: 4 }, { navn: 'sted', ledetekst: 'Poststed', verdi: o.sted, maks: 60 }, { navn: 'mobil', ledetekst: 'Mobil, hvis vi har det', verdi: o.mobil, modus: 'tel', maks: 20 }],
          utfor: function (f) {
            var nye = {}, rettet = function (k) { return f[k].trim() !== (o[k] || ''); }, ta = function (k) { nye[k] = f[k]; gamle[k] = o[k] || ''; };
            gamle = {}; ['mottaker', 'mobil'].filter(rettet).forEach(ta); if (sted.some(rettet)) sted.forEach(ta);
            return Object.keys(nye).length ? endre(nye) : null;
          } }).then(function (ny) {
          // En adresse vi ikke hadde fra før, kan ikke angres bort.
          lagret(ny && !ny.gjort.pakke && o.gjort.pakke ? 'Lagret. Ta esken ut av bunken. Skriv ut en ny adresselapp, og pakk den på nytt.' : ny && ny.adresselappGammel && o.skrevetUt ? 'Lagret. Kast den gamle adresselappen, og skriv ut en ny.' : 'Lagret', 'adresse' in gamle && !o.harAdresse ? null : gamle)(ny);
        });
      },
      sporing: function () {
        return V.sporr({ tittel: 'Sporingsnummer', felt: [{ navn: 'sporing', ledetekst: 'Nummeret fra posten', verdi: o.sporing, maks: 40 }], utfor: function (f) { return f.sporing.trim() === (o.sporing || '') ? null : V.sporStemmer([f.sporing]).then(function (ja) { if (ja) return endre({ sporing: f.sporing }); var e = new Error('Rett nummeret, og lagre.'); e.felt = 'sporing'; throw e; }); } }).then(function (ny) {
          var fikk = ny && ny.meldinger.some(function (m) { return m.type === 'sendt' && m.status === 'sendt'; });
          lagret(fikk ? 'Lagret. Kjøperen har fått en melding uten dette nummeret. Trykk «Send på nytt» under «Meldinger».' : 'Sporingsnummeret er lagret', { sporing: o.sporing || '' })(ny);
        });
      },
      kjoper: function () {
        var gamle = {};
        return V.sporr({ tittel: 'Kjøperen', felt: [{ navn: 'kjoper', ledetekst: 'Navn', verdi: o.kjoper, maks: 80, hjelp: 'Bare vi ser det.' }, { navn: 'epost', ledetekst: 'E-post', type: 'email', verdi: o.epost, maks: 120 }], utfor: function (f) {
          var nye = {}; gamle = {}; ['kjoper', 'epost'].forEach(function (k) { if (f[k].trim() !== o[k]) { nye[k] = f[k]; gamle[k] = o[k]; } });
          return Object.keys(nye).length ? endre(nye) : null;
        } }).then(function (ny) {
          var gikk = ny && 'epost' in gamle && ny.meldinger.some(function (m) { return m.kanal === 'epost' && m.status === 'sendt'; });
          lagret(gikk ? 'Lagret. Meldinger som alt er sendt, gikk til den gamle e-posten. Trykk «Send på nytt» på dem som fortsatt gjelder.' : 'Lagret', gamle)(ny);
        });
      },
      frist: function () {
        return V.sporr({ tittel: 'Ny frist', felt: [{ navn: 'frist', ledetekst: 'Skal være sendt senest', type: 'date', verdi: o.frist, hjelp: 'Kjøperen ser den nye datoen på sin side, men får ingen melding. Skriv til dem hvis det blir senere enn lovet.' }],
          utfor: function (f) { if (!f.frist) { var e = new Error('Velg en dato.'); e.felt = 'frist'; return Promise.reject(e); } return f.frist === o.frist ? null : endre({ frist: f.frist }); } }).then(lagret('Fristen er endret', { frist: o.frist }));
      },
      vent: function () {
        return V.sporr({ tittel: 'Sett på vent', tekst: 'Den legges for seg til du tar den av vent.', felt: [{ navn: 'vent', ledetekst: 'Hva venter vi på?', maks: 200, hjelp: 'For eksempel: tomt for rødt garn. Kjøperen ser ikke dette, men det gjør de som hekler. Ikke skriv navn eller adresse.' }], ja: 'Sett på vent',
          utfor: function (f) { if (!f.vent.trim()) { var e = new Error('Skriv noen ord, så de andre forstår hvorfor.'); e.felt = 'vent'; return Promise.reject(e); } return endre({ vent: f.vent }); } }).then(lagret(o.gjort.pakke ? 'Satt på vent. Ta esken ut av bunken.' : 'Satt på vent', { vent: '' }));
      },
      avbestill: function () {
        return V.sporr({ tittel: 'Avbestille ' + o.nr + '?', tekst: 'Da skal den verken lages eller sendes. ' + (V.meg.epostGaarSelv ? 'Kjøperen får en e-post om det med en gang.' : 'En melding til kjøperen legges klar.') + (o.betaling === 'betalt' ? ' Pengene gis tilbake av seg selv etter noen minutter, og da kan den ikke tas opp igjen.' : '') + (o.erHeklet ? ' Hamsteren er alt heklet og legges på hylla.' : o.gjort.sjekk ? ' Arket er skrevet ut, så husk å ta det tilbake.' : ''), felt: [{ navn: 'grunn', ledetekst: 'Hvorfor? Kan stå tomt', maks: 200 }], ja: 'Avbestill', nei: 'Behold den', farlig: true,
          utfor: function (f) { return V.api('avbestill', { id: o.id, grunn: f.grunn }); } }).then(function (ny) {
          if (!ny) return; vis(ny); if (her()) window.scrollTo(0, 0);
          V.si(o.nr + ' er avbestilt.' + (ny.paaHylla ? ' Hamsteren er nr. ' + ny.paaHylla + ' på hylla nå. Øverst står det hva du må gjøre.' : ''), { angre: function () { GJOR.gjenopprett().catch(V.siFeil); } });
        });
      },
      hilsen: function () {
        return V.api('hilsen_vis', { id: o.id }).then(function (h) {
          var inn = (h.tekst ? '<blockquote>' + esc(h.tekst).replace(/\n/g, '<br>') + '</blockquote>' : h.medieUrl && /^https?:\/\//.test(h.medieUrl) ? (h.type === 'video' ? '<video controls playsinline src="' + esc(h.medieUrl) + '"></video>' : '<audio controls src="' + esc(h.medieUrl) + '"></audio>') : '<p>Hilsenen er tom.</p>') +
            (h.avsender ? '<p>Fra: ' + esc(h.avsender) + '</p>' : '<p>Avsenderen er hemmelig.</p>') + '<p class="hjelp">Bestilt av ' + esc((o.kjoper ? o.kjoper + ', ' : '') + o.epost) + '. Det sier vi ikke til mottakeren.</p>' + (h.grunn ? '<p class="hjelp">Mottakeren skrev: «' + esc(h.grunn) + '»</p>' : '');
          var valgt = null, d = V.sporr({ tittel: 'Hilsenen til ' + o.mottaker, html: inn + '<p>Er den grei, beholder vi den. Er den det ikke, tar du den bort. Da viser QR-koden ingenting.</p>', ja: 'Ta den bort', nei: 'Lukk', farlig: true, utfor: function () { valgt = 'bort'; } });
          var boks = document.querySelector('dialog.boks:last-of-type'), b = document.createElement('button'); b.type = 'button'; b.className = 'knapp'; b.textContent = 'Den er grei, behold den'; b.onclick = function () { valgt = 'behold'; boks.close(); };
          boks.querySelector('.boks-knapper').insertBefore(b, boks.querySelector('[type=submit]'));
          return d.then(function () { if (valgt) return V.api('hilsen_skjul', { id: o.id, skjul: valgt === 'bort' }).then(vis).then(function () { V.si(valgt === 'bort' ? 'Hilsenen er tatt bort' : 'Hilsenen er beholdt', valgt === 'bort' ? { angre: function () { GJOR.hilsenTilbake().catch(V.siFeil); } } : null); }); return hent(); });
        });
      },
      hilsenSlett: function () {
        return V.sporr({ tittel: 'Slette hilsenen?', tekst: 'Tekst, lyd og video slettes for godt, og QR-koden viser ikke noe lenger. Det kan ikke angres.', ja: 'Slett for godt', nei: 'Behold den', farlig: true, utfor: function () { return V.api('ordre_slett', { id: o.id, hva: 'hilsen' }); } })
          .then(function (ny) { if (!ny) return; if (her()) vis(ny); V.si('Hilsenen er slettet'); });
      },
      slettAlt: function () {
        return V.sporr({ tittel: 'Slette alt om ' + o.nr + '?', tekst: 'Navn, adresse, e-post, ord, hilsen, notater og meldinger slettes for godt. Ordrenummer, dato og beløp blir stående til regnskapet. Det kan ikke angres.', ja: 'Slett for godt', nei: 'Behold det', farlig: true, utfor: function () { return V.api('ordre_slett', { id: o.id, hva: 'alt' }); } })
          .then(function (ny) { if (!ny) return; if (her()) { vis(ny); window.scrollTo(0, 0); } V.si('Alt om ' + o.nr + ' er slettet. Slett også SMS-er og e-poster om den.'); });
      },
      hilsenTilbake: function () { return V.api('hilsen_skjul', { id: o.id, skjul: false, tilbake: true }).then(function (ny) { if (her()) vis(ny); V.si('Hilsenen er lagt tilbake' + (ny.meldt ? ', og er fortsatt meldt' : '')); }); }
    };
    rot.querySelector('.ordre').addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b || b.disabled) return;
      var gjor = b.dataset.gjor, m;
      var lov = gjor ? GJOR[gjor](b) : null;
      if (b.dataset.se) { m = o.meldinger.filter(function (x) { return x.id === b.dataset.se; })[0]; V.sporr({ tittel: m.emne || 'SMS til ' + m.til, html: '<p class="meldingstekst">' + esc(m.tekst).replace(/\n/g, '<br>') + '</p>', ja: 'Kopier teksten', nei: 'Lukk', utfor: function () { return V.kopier(m.tekst); } }); }
      if (b.dataset.igjen) lov = V.api('melding_ny', { id: o.id, type: b.dataset.igjen }).then(hent).then(function () { V.si(V.meg.epostGaarSelv && b.dataset.igjen.indexOf('adresse') < 0 ? 'Den går av seg selv om et øyeblikk' : 'Meldingen er skrevet på nytt og ligger under «Meldinger»'); });
      var klar = function () { b.disabled = false; if (b.isConnected && document.activeElement === document.body) b.focus({ preventScroll: true }); };
      if (lov) { b.disabled = true; lov.then(klar, function (err) { klar(); V.siFeil(err); if (V.utdatert(err) && her()) V.oppdater(); }); }
    });
    var notatFelt = rot.querySelector('#notatTekst'), sporFelt = rot.querySelector('#spor');
    notatFelt.oninput = function () { husk(o.id, 'notat', notatFelt.value); };
    rot.querySelector('#notat').addEventListener('submit', function (e) {
      e.preventDefault(); var b = e.target.querySelector('button'), tekst = notatFelt.value; b.disabled = true;
      V.api('notat', { id: o.id, tekst: tekst }).then(function (ny) { if ((utkast[o.id] || {}).notat === tekst) husk(o.id, 'notat', ''); return vis(ny); }).then(function () { V.si('Notatet er lagret'); }, function (err) { b.disabled = false; notatFelt.focus(); V.siFeil(err); });
    });
    if (sporFelt) {
      sporFelt.oninput = function () { husk(o.id, 'spor', sporFelt.value); };
      sporFelt.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); rot.querySelector('[data-gjor=ferdig]').click(); } };
    }
  }
})();
