/* Nettsidene: tekstene, prisen og alt det andre kunden ser. Bare for eiere.
   #nettsiden er oversikten. #nettsiden/tekst og #nettsiden/tekst/frekk endrer tekstene der de står. Resten er én side per ting. */
'use strict';
(function () {
  var esc = V.esc, rot = null, inn = null, HHs = null, gang = 0;
  var MINUTT = 'Nettsiden viser det innen ett minutt.', PAUSE = 'Vi tar en liten pause. Kom gjerne tilbake om noen dager.';
  var TILBAKE = '<a class="bu-tilbake" href="#nettsiden">Nettsidene</a>';
  var tall = function (n) { return Number(String(n).replace(/\s/g, '')) || 0; };
  var virkedager = function (n) { return n + (n === 1 ? ' virkedag' : ' virkedager'); };
  function side(html) { rot.innerHTML = '<div>' + html + '</div>'; return rot.firstChild; }

  V.side('nettsiden', {
    tittel: 'Nettsidene', meny: 'Nettsidene', roller: ['eier'],
    tegn: function (r, param) {
      rot = r; if (param === 'betaling') { gang++; return V.betalingside(r, TILBAKE).then(function () { r.querySelector('h1').focus({ preventScroll: true }); }); }
      var vei = param.split('/'), min = ++gang, ord = vei[0] === 'ord', forside = !SIDER[vei[0]] && vei[0] !== 'tekst';
      return Promise.all([V.api('innstillinger'), vei[0] === 'tekst' || forside ? V.api('tekster') : null, forside ? V.api('hamstere') : null, ord ? V.nettfiler() : null]).then(function (s) {
        if (min !== gang) return;      // man rakk å gå videre før svaret kom
        inn = s[0]; HHs = s[3] && s[3].HH;
        if (forside) oversikt(s[1], s[2].hamstere); else if (SIDER[vei[0]]) skjema(SIDER[vei[0]]()); else tekster(vei[1] === 'frekk' ? 'frekk' : 'varm', s[1]);
        if (param) { var h = rot.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true }); }
      });
    },
    forlat: function () { gang++; window.removeEventListener('resize', maal); }
  });

  // ---------- Oversikten ----------
  function oversikt(t, hamstere) {
    var f = inn.firma, p = inn.priser, l = inn.lagring, endret = Object.keys(t.varm).length + Object.keys(t.frekk).length, venter = Object.keys(kladd.varm).length + Object.keys(kladd.frekk).length;
    var rad = function (vei, navn, naa) { return '<li><a href="#nettsiden/' + vei + '"><b>' + navn + '</b> <span>' + naa + '</span></a></li>'; };
    var tid = function (d) { return d ? lengde(d) : 'ikke bestemt'; };
    side('<div class="side-hode"><div><h1>Nettsidene</h1><p>Alt kunden ser. Det du endrer her, vises på nettsiden innen ett minutt.</p></div></div>' +
      '<section class="lapp"><h2>Slik er det nå</h2><ul class="nt-liste">' +
      rad('tekst', 'Tekstene', venter ? 'Du har endringer som ikke er lagret' : endret ? V.flertall(endret, 'tekst er endret', 'tekster er endret') : 'Trykk på en tekst på siden og skriv en ny') +
      rad('pris', 'Prisen', V.kr(p.hamster) + (p.brodering || p.frakt ? ', pluss ' + [p.brodering && V.kr(p.brodering) + ' for ordene', p.frakt && V.kr(p.frakt) + ' i frakt'].filter(Boolean).join(' og ') : ', alt er med')) +
      rad('levering', 'Levering og høyde', 'Sendes innen ' + virkedager(inn.levering.virkedager) + '. Ca. ' + inn.storrelse_cm + ' cm høy.') +
      rad('ord', 'Forslag til ord', inn.forslag_varm.slice(0, 3).map(esc).join(', ') + (inn.forslag_varm.length > 3 ? ' …' : '')) +
      rad('butikk', 'Åpent eller stengt', inn.butikk.apen ? 'Åpent. Kunden kan bestille.' : '<strong>Stengt. Ingen kan bestille.</strong>') +
      rad('firma', 'Firmaet', f.navn ? esc(f.navn) : 'Ikke fylt ut') +
      rad('betaling', 'Betaling', !inn.betaling.aktiv ? 'Av. Alle bestillinger er prøvebestillinger.' : inn.betaling.prove ? 'På i testmiljøet til Vipps. Ingen ekte penger.' : 'På. Kunden betaler med Vipps.') +
      rad('lagring', 'Hvor lenge vi lagrer', 'Adresser: ' + tid(l.adresseDager) + '. Hilsener: ' + tid(l.hilsenDager) + '.') + '</ul></section>' + sjekkliste(hamstere));
  }
  /* Ærlig liste. En hake er sydd når det er i orden. Det vi ikke kan se herfra, står som «Må avklares». */
  function sjekkliste(hamstere) {
    var f = inn.firma, mangler = [['adresse', 'adressen'], ['postnr', 'postnummeret'], ['sted', 'stedet'], ['epost', 'e-posten']].filter(function (x) { return !f[x[0]]; }).map(function (x) { return x[1]; });
    var synlige = hamstere.filter(function (h) { return h.aktiv; }), tegnet = synlige.filter(function (h) { return !h.bildePath; }).length;
    var til = function (vei, tekst) { return '</p><p class="nt-videre"><a href="' + vei + '">' + tekst + '</a>'; }, ny = function (vei, tekst) { return '<a href="' + vei + '" target="_blank" rel="noopener">' + tekst + '</a>'; };
    var domene = /^(www\.)?heklahamster\.no$/.test(location.hostname);
    var punkt = [
      [!!f.orgnr, 'Organisasjonsnummer', f.orgnr ? 'Står i vilkårene og nederst på sidene.' : 'Firmaet må være registrert før dere kan ta betalt.' + til('#nettsiden/firma', 'Fyll inn nummeret')],
      [domene, 'Domenet', domene ? 'Nettsiden ligger på heklahamster.no. Skann en ny lapp, og se at koden går dit også.' : 'Nettsiden ligger på en midlertidig adresse, og det er dit kodene på lappene går. heklahamster.no er registrert, men ikke koblet til ennå. Det må gjøres før dere sender ut den første hamsteren.'],
      [!mangler.length, 'Adresse og e-post', mangler.length ? 'Dere mangler ' + mangler.join(', ').replace(/, ([^,]*)$/, ' og $1') + '. Kunden har krav på å vite hvem de handler med.' + til('#nettsiden/firma', 'Fyll ut') : 'Prøv at e-posten virker, og at noen leser den.'],
      [inn.betaling.aktiv && !inn.betaling.prove, 'Betaling', (inn.betaling.aktiv && !inn.betaling.prove ? 'Kunden betaler med Vipps når de bestiller.' : 'Nå er alle bestillinger prøvebestillinger. For å ta betalt trenger dere organisasjonsnummer og en avtale med Vipps. Godkjenningen kan ta noen dager.') + til('#nettsiden/betaling', 'Se hva som må gjøres')],
      [inn.epostGaarSelv, 'E-post som går av seg selv', inn.epostGaarSelv ? 'Kvitteringen går til kunden med en gang. SMS-er sender dere fortsatt selv, under «Meldinger».' : 'Nå skrives meldingene ferdig, og dere sender dem fra egen telefon og e-post. Det går fint i starten. Når kunden betaler, bør kvitteringen gå med en gang. Da trenger dere en avsender for e-post. Den kan ikke slås på herfra.'],
      [null, 'CE-merking', 'Dere har bestemt at hamsterne skal CE-merkes. Spør DSB skriftlig hvilke krav som gjelder, og be et testlaboratorium om én pris for alle modellene. De har samme garn og fyll, så kanskje kan noen av prøvene deles. Regn med 7 000 til 20 000 kr per modell til dere har fått tilbudet.'],
      [null, 'Vilkår og personvern', 'Begge er utkast. Firmaet fylles inn av seg selv. Der det står «før vi åpner», må dere bestemme hva som skal gjelde. Godta databehandleravtalene hos Supabase og Netlify. La noen som kan det, lese gjennom.</p><p class="nt-videre">' + ny('/vilkar.html', 'Les vilkårene') + ny('/personvern.html', 'Les om personvern')],
      [!!(inn.lagring.adresseDager && inn.lagring.hilsenDager), 'Hvor lenge dere lagrer', inn.lagring.adresseDager && inn.lagring.hilsenDager ? 'Gamle adresser og hilsener slettes av seg selv.' : 'Loven krever at dere ikke tar vare på adresser lenger enn dere trenger.' + til('#nettsiden/lagring', 'Bestem hvor lenge')],
      [!tegnet, 'Bilder av ekte hamstere', tegnet ? (tegnet === synlige.length ? 'Alle bildene i butikken' : tegnet + ' av ' + synlige.length + ' bilder i butikken') + ' er konseptbilder. Bytt dem ut etter hvert som dere lager hamstere.' + til('#hamstere', 'Gå til butikken') : 'Alle i butikken har bilder dere har lagt inn.'],
      [null, 'Koden på nettsiden', 'Siden er låst med en kode, så bare de som har den, kommer inn. Koden tas bort helt til slutt, når resten er i orden.']
    ];
    return '<section class="lapp"><h2>Før butikken kan åpne for alvor</h2><p>' + punkt.filter(function (x) { return x[0]; }).length + ' av ' + punkt.length + ' er i orden.</p><ul class="nt-sjekk">' + punkt.map(function (x) {
      return '<li><svg viewBox="0 0 30 30" width="30" height="30" aria-hidden="true"><path d="M2 2h26v26H2z"/>' + (x[0] ? '<path class="nt-sting" d="M7 16l6 6L24 8"/>' : '') + '</svg><div><h3>' + x[1] + ' <span' + (x[0] === false ? ' class="nt-mangler"' : '') + '>' + (x[0] ? 'I orden' : x[0] === null ? 'Må avklares' : 'Mangler') + '</span></h3><p>' + x[2] + '</p></div></li>';
    }).join('') + '</ul></section>';
  }

  // ---------- Én side per ting ----------
  /* o: { tittel, om, felt (html), vis(v) gir det kunden ser, lagre(v) gir { nøkkel: verdi } eller kaster feil med .felt, spor(v, ny) kan spørre først } */
  function skjema(o) {
    var d = side(TILBAKE + '<h1>' + o.tittel + '</h1>' + (o.om ? '<p class="nt-om">' + o.om + '</p>' : '') + '<div class="nt-to' + (o.vis ? '' : ' er-smal') + '"><form class="lapp" novalidate>' + o.felt +
      '<p class="feil" role="alert" hidden></p><div class="knapper"><button type="submit" class="knapp knapp-hoved">Lagre</button><a class="knapp" href="#nettsiden">Avbryt</a></div></form>' + (o.vis ? '<section class="nt-vis"><h2>' + (o.visTittel || 'Slik ser kunden det') + '</h2><div></div></section>' : '') + '</div>');
    var f = d.querySelector('form'), feil = f.querySelector('.feil'), vis = d.querySelector('.nt-vis > div'), knapp = f.querySelector('[type=submit]');
    function les() { var v = {}; [].forEach.call(f.elements, function (el) { if (!el.name || (el.type === 'radio' && !el.checked)) return; if (/\[\]$/.test(el.name)) (v[el.name] = v[el.name] || []).push(el.value.trim()); else v[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); }); return v; }
    function tegn() { if (vis) { vis.innerHTML = o.vis(les()); if (HHs) HHs.broder(vis); } }
    function siFra(e) { if (e.status === 401) return; feil.textContent = e.message; feil.hidden = false; var el = e.felt && f.querySelector('[name="' + e.felt + '"]'); if (el) { var bak = el.closest('details'); if (bak) bak.open = true; el.setAttribute('aria-invalid', 'true'); el.focus(); } }
    f.addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); feil.hidden = true; tegn(); });
    if (o.klikk) f.addEventListener('click', function (e) { if (o.klikk(e, f)) tegn(); });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); feil.hidden = true; var v = les(), ny;
      try { ny = o.lagre(v); } catch (er) { return siFra(er); }
      var gammel = {}; Object.keys(ny).forEach(function (k) { gammel[k] = inn[k]; });
      var klar = function (l) { knapp.disabled = !l; knapp.textContent = l ? 'Lagre' : 'Lagrer …'; }; klar(false);
      Promise.resolve(o.spor ? o.spor(ny) : true).then(function (ja) {
        if (!ja) return klar(true);
        return lagre(ny).then(function () { if (f.isConnected) V.ga('nettsiden'); V.si('Lagret. ' + MINUTT, { angre: function () { lagre(gammel).then(function () { V.si('Det er som før igjen.'); V.oppdater(); }, V.siFeil); } }); });
      }).catch(function (er) { klar(true); siFra(er); });
    });
    tegn();
  }
  function lagre(alle) {
    return Object.keys(alle).reduce(function (p, k) { return p.then(function () { return V.api('innstilling_lagre', { nokkel: k, verdi: alle[k] }); }).then(function (v) { inn[k] = v; }); }, Promise.resolve());
  }
  function stopp(felt, tekst) { var e = new Error(tekst); e.felt = felt; throw e; }
  function felt(navn, ledetekst, verdi, mer) {
    mer = mer || {}; var h = mer.hjelp ? ' aria-describedby="h_' + navn + '"' : '';
    return '<div class="felt' + (mer.enhet ? ' nt-tall' : '') + '"><label for="s_' + navn + '">' + ledetekst + '</label>' + (mer.enhet ? '<span>' : '') +
      (mer.rader ? '<textarea id="s_' + navn + '" name="' + navn + '" rows="' + mer.rader + '" maxlength="' + mer.maks + '" placeholder="' + esc(mer.eksempel || '') + '"' + h + '>' + esc(verdi) + '</textarea>'
        : '<input id="s_' + navn + '" name="' + navn + '" type="' + (mer.type || 'text') + '" maxlength="' + (mer.maks || 120) + '" autocomplete="' + (mer.auto || 'off') + '"' + (mer.enhet || mer.siffer ? ' inputmode="numeric"' : '') + ' value="' + esc(verdi == null ? '' : verdi) + '"' + h + '>') +
      (mer.enhet ? ' ' + mer.enhet + '</span>' : '') + (mer.hjelp ? '<p class="hjelp" id="h_' + navn + '">' + mer.hjelp + '</p>' : '') + '</div>';
  }
  var heltall = function (v, felt, tekst) { if (!/^\d+$/.test(String(v).replace(/\s/g, ''))) stopp(felt, tekst); return tall(v); };
  var LENGDER = [[30, '30 dager'], [90, '3 måneder'], [180, '6 måneder'], [365, '1 år'], [730, '2 år'], [1825, '5 år']];
  function lengde(d) { var l = LENGDER.filter(function (x) { return x[0] === Number(d); })[0]; return l ? l[1] : d + ' dager'; }

  var SIDER = {
    pris: function () {
      var p = inn.priser;
      return {
        tittel: 'Prisen', om: 'Bestillinger som allerede er gjort, beholder prisen sin.',
        felt: felt('hamster', 'Hva en hamster koster', p.hamster, { enhet: 'kr', maks: 6, hjelp: 'Alt er med: hamsteren, ordene på magen, hilsenen og frakten.' }) +
          '<details class="nt-mer"' + (p.brodering || p.frakt ? ' open' : '') + '><summary>Ta betalt for ord eller frakt i tillegg</summary><p class="hjelp">Skriv 0 på det som er med i prisen.</p>' + felt('brodering', 'Ord på magen', p.brodering, { enhet: 'kr', maks: 5 }) + felt('frakt', 'Frakt', p.frakt, { enhet: 'kr', maks: 4 }) + '</details>',
        vis: function (v) {
          var h = tall(v.hamster), b = tall(v.brodering), f = tall(v.frakt), rad = function (n, k) { return '<div><dt>' + n + '</dt><dd>' + k + '</dd></div>'; };
          return '<div class="nt-prislapp">' + (b || f ? '<dl>' + rad('Hamster med hilsen', V.kr(h)) + (b ? rad('Ord på magen', V.kr(b)) : '') + rad('Frakt i hele Norge', f ? V.kr(f) : 'er med') + '</dl>' : '') + '<p class="nt-sum"><span>Å betale</span> ' + V.kr(h + b + f) + '</p>' +
            (b || f ? (b ? '<p>Uten ord på magen: ' + V.kr(h + f) + '.</p>' : '') : '<p>Alt er med: hamsteren, ordene på magen, hilsenen og frakten.</p>') + '</div>';
        },
        lagre: function (v) { var r = { hamster: heltall(v.hamster, 'hamster', 'Skriv prisen som hele kroner.'), brodering: heltall(v.brodering || 0, 'brodering', 'Skriv prisen som hele kroner, eller 0.'), frakt: heltall(v.frakt || 0, 'frakt', 'Skriv prisen som hele kroner, eller 0.') }; if (!r.hamster) stopp('hamster', 'Prisen kan ikke være 0 kr.'); return { priser: r }; },
        spor: function (ny) {
          var sum = function (x) { return x.hamster + x.brodering + x.frakt; }, a = sum(p), b = sum(ny.priser);
          return b >= a / 2 && b <= a * 2 ? true : V.sporr({ tittel: V.kr(b) + ' for en hamster?', tekst: 'Prisen er ' + V.kr(a) + ' nå. Dette er en stor endring, så se over at du ikke har fått et siffer for mye eller for lite.', ja: 'Ja, ' + V.kr(b), nei: 'Gå tilbake' });
        }
      };
    },
    levering: function () {
      return {
        tittel: 'Levering og høyde',
        felt: felt('virkedager', 'Sendes senest etter', inn.levering.virkedager, { enhet: 'virkedager', maks: 2, hjelp: 'Sett heller litt god tid. Fristen i «I dag» regnes ut fra dette. De som allerede har bestilt, beholder fristen sin.' }) + felt('cm', 'Hvor høy den er', inn.storrelse_cm, { enhet: 'cm', maks: 2 }),
        vis: function (v) { return '<div class="nt-prislapp"><dl><div><dt>Høyde</dt><dd>ca. ' + esc(v.cm || '?') + ' cm</dd></div><div><dt>Heklet i</dt><dd>Norge</dd></div><div><dt>Sendes innen</dt><dd>' + (v.virkedager === '1' ? '1 virkedag' : esc(v.virkedager || '?') + ' virkedager') + '</dd></div></dl></div>'; },
        lagre: function (v) { var d = heltall(v.virkedager, 'virkedager', 'Skriv antall virkedager.'), c = heltall(v.cm, 'cm', 'Skriv høyden i hele centimeter.'); if (!d) stopp('virkedager', 'Det må være minst én virkedag.'); if (!c) stopp('cm', 'Skriv høyden i hele centimeter.'); return { levering: { virkedager: d }, storrelse_cm: c }; }
      };
    },
    ord: function () {
      var rad = function (n, t) { return '<li><input type="text" name="' + n + '[]" maxlength="20" autocomplete="off" aria-label="Forslag" value="' + esc(t) + '"><button type="button" class="nt-bort" data-bort aria-label="' + (t ? 'Ta bort «' + esc(t) + '»' : 'Ta bort det tomme forslaget') + '"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 2l12 12M14 2 2 14" stroke="currentColor" stroke-width="2.4"/></svg></button></li>'; };
      var liste = function (n, tittel) { return '<fieldset class="felt" data-liste="' + n + '"><legend>' + tittel + '</legend><ul class="nt-ord">' + inn[n].map(function (t) { return rad(n, t); }).join('') + '</ul><button type="button" class="lenke" data-til>Legg til et forslag</button></fieldset>'; };
      var rens = function (l) { return (l || []).filter(Boolean); };
      return {
        tittel: 'Forslag til ord', om: 'Kunden kan trykke på et av forslagene i stedet for å finne på noe selv. Det er plass til 20 tegn.',
        felt: liste('forslag_varm', 'På den varme siden') + liste('forslag_frekk', 'På den frekke siden'),
        klikk: function (e, f) {
          var b = e.target.closest('[data-bort],[data-til]'); if (!b) return false; var l = b.closest('[data-liste]'), ul = l.querySelector('ul'), n = l.dataset.liste;
          if (b.hasAttribute('data-til')) { ul.insertAdjacentHTML('beforeend', rad(n, '')); ul.lastChild.firstChild.focus(); } else { var li = b.parentNode, neste = li.nextElementSibling || li.previousElementSibling; li.remove(); (neste ? neste.querySelector('input') : l.querySelector('[data-til]')).focus(); }
          l.querySelector('[data-til]').hidden = ul.children.length >= 12; return true;
        },
        vis: function (v) { return [['forslag_varm', 'Den varme'], ['forslag_frekk', 'Den frekke']].map(function (s) { return '<h3>' + s[1] + '</h3><div class="nt-lapper">' + (rens(v[s[0] + '[]']).map(function (t) { return '<span data-sting>' + esc(t) + '</span>'; }).join('') || '<p>Ingen forslag.</p>') + '</div>'; }).join(''); },
        lagre: function (v) { var r = {}; [['forslag_varm', 'varme'], ['forslag_frekk', 'frekke']].forEach(function (s) { var l = rens(v[s[0] + '[]']); if (!l.length) stopp('', 'Skriv minst ett forslag til den ' + s[1] + ' siden.'); r[s[0]] = l; }); return r; }
      };
    },
    butikk: function () {
      var b = inn.butikk, valg = function (v, navn, om) { return '<label class="nt-valg"><input type="radio" name="apen" value="' + v + '"' + (String(b.apen) === v ? ' checked' : '') + '><span><b>' + navn + '</b>' + om + '</span></label>'; };
      return {
        tittel: 'Åpent eller stengt',
        felt: '<fieldset class="felt"><legend class="kun-lest">Åpent eller stengt</legend>' + valg('true', 'Åpent', 'Kunden kan bestille.') + valg('false', 'Stengt', 'Kunden kan se på hamsterne, men ikke bestille. Bestillinger dere har fått, gjør dere ferdig som vanlig.') + '</fieldset>' +
          felt('melding', 'Det kunden leser når det er stengt', b.melding, { rader: 3, maks: 200, eksempel: PAUSE }) +
          felt('maks', 'Steng av seg selv når det venter', b.maks, { enhet: 'bestillinger', maks: 4, hjelp: 'La feltet stå tomt hvis dere heller vil stenge selv. Butikken åpner igjen når dere har sendt nok. Prøvebestillinger telles ikke, så dette begynner å virke når dere tar betalt.' }),
        vis: function (v) { return v.apen === 'false' ? '<div class="nt-prislapp"><p class="nt-stengt">' + esc(v.melding || PAUSE) + '</p></div>' : '<div class="nt-prislapp"><p class="nt-stengt">Butikken er åpen som vanlig.</p>' + (v.maks ? '<p>Venter det ' + esc(v.maks) + ' bestillinger, står det: ' + (v.melding ? '«' + esc(v.melding) + '»' : '«Vi har mer enn nok å hekle akkurat nå. Kom gjerne tilbake om noen dager.»') + '</p>' : '') + '</div>'; },
        lagre: function (v) { if (v.maks && !tall(v.maks)) stopp('maks', 'Skriv et helt tall, eller la feltet stå tomt.'); return { butikk: { apen: v.apen === 'true', melding: v.melding, maks: v.maks ? tall(v.maks) : '' } }; }
      };
    },
    firma: function () {
      var f = inn.firma;
      return {
        tittel: 'Firmaet', om: 'Står i vilkårene, i personvernet og nederst på begge sidene.', visTittel: 'Slik blir det stående',
        felt: felt('navn', 'Navnet på firmaet', f.navn, { maks: 80, auto: 'organization' }) + felt('orgnr', 'Organisasjonsnummer', f.orgnr, { maks: 11, siffer: true, hjelp: 'Ni sifre. Det står i brevet fra Brønnøysund.' }) +
          '<div class="felt"><label class="hake"><input type="checkbox" name="mva"' + (f.mva ? ' checked' : '') + '> Firmaet er registrert for merverdiavgift</label></div>' +
          felt('adresse', 'Adresse', f.adresse, { auto: 'street-address' }) + '<div class="felt-par">' + felt('postnr', 'Postnummer', f.postnr, { maks: 4, siffer: true, auto: 'postal-code' }) + felt('sted', 'Sted', f.sted, { maks: 60, auto: 'address-level2' }) + '</div>' +
          felt('epost', 'E-post kundene kan skrive til', f.epost, { type: 'email', auto: 'email' }) + felt('telefon', 'Telefon', f.telefon, { type: 'tel', maks: 30, auto: 'tel', hjelp: 'Kan stå tomt nå, men Vipps krever det før dere kan ta betalt.' }),
        vis: function (v) {
          var nr = v.orgnr.replace(/\s/g, '').replace(/(\d{3})(?=\d)/g, '$1 '), tomt = function (t) { return '<mark>[' + t + ']</mark>'; };
          return '<div class="nt-prislapp"><p>' + (esc(v.navn) || tomt('Firmanavn')) + ', org.nr. ' + (esc(nr) || tomt('000 000 000')) + '<br>' + (esc(v.adresse) || tomt('Adresse')) + ', ' + (esc(v.postnr) || tomt('0000')) + ' ' + (esc(v.sted) || tomt('Sted')) + '<br>' + (esc(v.epost) || tomt('e-post')) + (v.telefon ? '<br>' + esc(v.telefon) : '') + '</p>' +
            '<p>' + (v.mva ? 'Merverdiavgift er med i prisen.' : 'Vi er ikke registrert for merverdiavgift, så det er ingen avgift i prisen.') + '</p></div>';
        },
        lagre: function (v) {
          var nr = v.orgnr.replace(/\s/g, ''), sum = [3, 2, 7, 6, 5, 4, 3, 2].reduce(function (s, x, i) { return s + x * Number(nr[i]); }, 0) % 11;
          if (nr && !/^\d{9}$/.test(nr)) stopp('orgnr', 'Organisasjonsnummeret har ni sifre.');
          if (nr && (sum ? 11 - sum : 0) !== Number(nr[8])) stopp('orgnr', 'Det nummeret finnes ikke. Se over at sifrene er riktige.');
          if (v.postnr && !/^\d{4}$/.test(v.postnr)) stopp('postnr', 'Postnummeret har fire sifre.');
          if (v.epost && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(v.epost)) stopp('epost', 'E-posten ser ikke riktig ut. Se over at den har @ og punktum.');
          v.orgnr = nr; return { firma: v };
        }
      };
    },
    lagring: function () {
      var l = inn.lagring, velg = function (n, tittel, naa, hjelp) {
        var alle = LENGDER.slice(); if (naa && !alle.some(function (x) { return x[0] === naa; })) alle.push([naa, naa + ' dager']);
        return '<div class="felt"><label for="s_' + n + '">' + tittel + '</label><select id="s_' + n + '" name="' + n + '" aria-describedby="h_' + n + '"><option value="">Ikke bestemt ennå</option>' + alle.map(function (x) { return '<option value="' + x[0] + '"' + (x[0] === naa ? ' selected' : '') + '>' + x[1] + '</option>'; }).join('') + '</select><p class="hjelp" id="h_' + n + '">' + hjelp + '</p></div>';
      };
      return {
        tittel: 'Hvor lenge vi lagrer', om: 'Tiden regnes fra hamsteren er sendt eller bestillingen er avbestilt. Etterpå slettes det av seg selv. Så lenge det ikke er bestemt, slettes ingenting. Kunden leser det dere velger, i vilkårene, om personvern og der hilsenen lages.',
        felt: velg('adresseDager', 'Adresser', l.adresseDager, 'Navnet, mobilnummeret og adressen til mottakeren, e-posten til kjøperen, notatene og meldingene. Dere trenger dem til pakken har kommet frem og en stund til, i tilfelle noe er galt. Ordrenummer, dato og pris blir stående til regnskapet.') +
          velg('hilsenDager', 'Hilsener', l.hilsenDager, 'Teksten, lyden eller videoen, og ordene på magen. Når hilsenen er slettet, kan ikke mottakeren åpne den lenger, selv om koden fortsatt henger rundt halsen.'),
        lagre: function (v) {
          var a = Number(v.adresseDager) || Infinity, h = Number(v.hilsenDager) || Infinity;      // tomt: slettes aldri
          if (a < h) stopp('adresseDager', 'Adressene må lagres minst like lenge som hilsenene. Ellers vet dere ikke hvem kjøperen er hvis en mottaker klager.');
          return { lagring: { adresseDager: v.adresseDager || '', hilsenDager: v.hilsenDager || '' } };
        },
        spor: function (ny) {
          var n = ny.lagring, kortere = function (k) { return n[k] && (!l[k] || Number(n[k]) < l[k]); }; if (!kortere('adresseDager') && !kortere('hilsenDager')) return true;
          return V.sporr({ tittel: 'Slette det som er eldre?', tekst: [kortere('adresseDager') && 'Adresser som er eldre enn ' + lengde(n.adresseDager) + ', slettes.', kortere('hilsenDager') && 'Hilsener som er eldre enn ' + lengde(n.hilsenDager) + ', slettes.', 'Det som er slettet, kan ikke hentes tilbake.'].filter(Boolean).join(' '), ja: 'Ja, lagre dette', nei: 'Gå tilbake' });
        }
      };
    }
  };

  // ---------- Tekstene, der de står ----------
  /* Nettsiden vises i en ramme. Alt som er merket data-tekst kan endres. Det man skriver, vises med en gang, men lagres først når man trykker Lagre.
     kladd holder på det som ikke er lagret, også om man går en tur til en annen side. null betyr tilbake til originalen. */
  var kladd = { varm: {}, frekk: {} }, lagret = null, bredde = window.innerWidth > 900 ? 'pc' : 'mobil', maal = function () {};
  var NETT = { varm: ['Den varme', '/'], frekk: ['Den frekke', '/frekk/'] };
  var TRAAD = '[data-tekst]{outline:2px dashed #c04a50;outline-color:color-mix(in srgb,currentColor 40%,#d8545c);outline-offset:4px;cursor:text!important}[data-tekst]:hover,[data-tekst]:focus{outline:3px solid #a93138;background-color:rgba(244,205,85,.4)}[data-tekst].vt-valgt{outline:3px solid #a93138;background-color:rgba(244,205,85,.4)}';
  var igjen = function (o) { return Object.keys(o).length; };
  window.addEventListener('beforeunload', function (e) { if (igjen(kladd.varm) || igjen(kladd.frekk)) e.preventDefault(); });

  /* Fra HTML til det man skriver: <br> er linjeskift, og mellomrommene i filen teller ikke. */
  function tilTekst(el) {
    var gaa = function (n) { return n.nodeName === 'BR' ? '\n' : n.nodeType === 3 ? n.data.replace(/[ \t\r\n]+/g, ' ') : [].map.call(n.childNodes, gaa).join(''); };
    return gaa(el).replace(/ *\n */g, '\n').trim();
  }

  function tekster(s, t) {
    lagret = t; var orig = {}, rekke = [], valgt = null, doc = null;
    var fane = function (n) { return '<a href="#nettsiden/tekst' + (n === 'frekk' ? '/frekk' : '') + '"' + (n === s ? ' aria-current="page"' : '') + '>' + NETT[n][0] + '</a>'; };
    rot.innerHTML = '<div class="nt-tekst">' + TILBAKE + '<div class="nt-topp"><h1>Tekstene</h1><nav class="faner" aria-label="Hvilken nettside">' + fane('varm') + fane('frekk') + '</nav>' +
      '<div class="faner" role="group" aria-label="Vis som på"><button type="button" data-bredde="mobil">Mobil</button><button type="button" data-bredde="pc">PC</button></div></div>' +
      '<div class="nt-bord"><section class="lapp nt-panel" aria-label="Endre teksten"></section><div class="nt-scene"><iframe title="' + NETT[s][0] + ' nettsiden" src="' + NETT[s][1] + '?fersk=1"></iframe></div></div></div>';
    var d = rot.firstChild, panel = d.querySelector('.nt-panel'), scene = d.querySelector('.nt-scene'), ramme = d.querySelector('iframe');

    window.removeEventListener('resize', maal);
    maal = function () {
      var b = bredde === 'pc' && !scene.classList.contains('er-laast') ? 1280 : 390, r = scene.getBoundingClientRect(), k = Math.min(1, r.width / b);
      ramme.style.width = b + 'px'; ramme.style.height = r.height / k + 'px'; ramme.style.transform = 'scale(' + k + ')'; ramme.style.left = Math.max(0, (r.width - b * k) / 2) + 'px';
      [].forEach.call(d.querySelectorAll('[data-bredde]'), function (x) { x.setAttribute('aria-pressed', String(x.dataset.bredde === bredde)); });
    };
    window.addEventListener('resize', maal); maal();

    var naa = function (k) { return k in kladd[s] ? (kladd[s][k] === null ? orig[k].tekst : kladd[s][k]) : k in lagret[s] ? lagret[s][k] : orig[k].tekst; };
    var erEndret = function (k) { return k in kladd[s] ? kladd[s][k] !== null : k in lagret[s]; };
    function vis(k) {
      if (!doc) return;
      [].forEach.call(doc.querySelectorAll('[data-tekst="' + CSS.escape(k) + '"]'), function (el) { if (erEndret(k)) el.innerHTML = esc(naa(k)).replace(/\n/g, '<br>'); else el.innerHTML = orig[k].html; });
    }
    function tilTeksten(k, rull) {
      var r = doc.querySelector('[data-tekst="' + CSS.escape(k) + '"]').getBoundingClientRect(), w = ramme.contentWindow;
      if (rull && r.height || r.top < 0 || r.bottom > w.innerHeight) w.scrollTo({ top: w.scrollY + r.top - 110, behavior: 'instant' });
    }
    function velg(k, rull) {
      valgt = k; if (doc) [].forEach.call(doc.querySelectorAll('[data-tekst]'), function (el) { el.classList.toggle('vt-valgt', el.dataset.tekst === k); });
      tegn(); if (!k) return;
      tilTeksten(k, rull);
      var ta = panel.querySelector('textarea'); ta.focus({ preventScroll: true }); if (window.innerWidth <= 900) panel.scrollIntoView({ block: 'start' });
    }
    var utdrag = function (k) { var x = naa(k).replace(/\s+/g, ' '); return esc(x.length > 70 ? x.slice(0, 68) + '…' : x) || '(tom)'; };
    var knapper = function () { var n = igjen(kladd[s]); return n ? '<button type="button" class="knapp knapp-hoved" data-lagre>' + (n > 1 ? 'Lagre ' + n + ' endringer' : 'Lagre') + '</button><button type="button" class="knapp" data-angre>' + (n > 1 ? 'Angre alle' : 'Angre') + '</button>' : ''; };
    function tegn() {
      var endret = rekke.filter(erEndret), el = valgt && doc.querySelector('[data-tekst="' + CSS.escape(valgt) + '"]'), borte = el && !el.getClientRects().length;
      var liste = function (l) { return '<ul class="nt-alle">' + l.map(function (k) { return '<li><button type="button" data-velg="' + esc(k) + '"' + (k === valgt ? ' aria-current="true"' : '') + '>' + utdrag(k) + (k in kladd[s] ? ' <i>ikke lagret</i>' : '') + '</button></li>'; }).join('') + '</ul>'; };
      panel.innerHTML = (valgt ? '<div class="felt"><label for="ntT">Skriv den nye teksten</label><textarea id="ntT" rows="' + Math.max(3, Math.min(9, Math.ceil(naa(valgt).length / 28))) + '" maxlength="2000">' + esc(naa(valgt)) + '</textarea></div>' +
          (borte ? '<p class="hjelp">Denne teksten vises ikke på siden akkurat nå.</p>' : '') + (orig[valgt].delt ? '<p class="hjelp">Noe i originalen er uthevet eller en lenke. Det blir vanlig tekst når du endrer.</p>' : '') +
          '<div class="nt-orig"' + (erEndret(valgt) ? '' : ' hidden') + '><p class="hjelp">Originalen: ' + esc(orig[valgt].tekst) + '</p><button type="button" class="lenke" data-original>Tilbake til originalen</button></div>'
        : '<h2>Trykk på en tekst på siden</h2><p>Alt med rød tråd rundt kan du skrive om. Kundene ser det når du har lagret.</p>') +
        '<div class="knapper" data-knapper>' + knapper() + '</div>' + (valgt ? '<button type="button" class="lenke" data-lukk>Velg en annen tekst</button>' : '') +
        (valgt ? '' : (endret.length ? '<h3>Endret</h3>' + liste(endret) : '') + '<details class="nt-mer"><summary>Alle tekstene</summary>' + liste(rekke) + '</details>');
    }
    panel.addEventListener('input', function (e) {
      if (e.target.id !== 'ntT') return; var v = e.target.value.replace(/\r/g, ''), var_ = valgt in lagret[s] ? lagret[s][valgt] : orig[valgt].tekst;
      if (v === var_) delete kladd[s][valgt]; else kladd[s][valgt] = v === orig[valgt].tekst ? null : v;
      vis(valgt); panel.querySelector('[data-knapper]').innerHTML = knapper(); panel.querySelector('.nt-orig').hidden = !erEndret(valgt);
    });
    function send(endringer) { return V.api('tekst_lagre', { side: s, tekster: endringer }).then(function (r) { var berort = Object.keys(endringer); lagret[s] = r; if (d.isConnected) { berort.forEach(function (k) { if (orig[k]) vis(k); }); tegn(); } }); }
    panel.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.velg) velg(b.dataset.velg, true);
      else if (b.hasAttribute('data-lukk')) velg(null);
      else if (b.hasAttribute('data-original')) { if (valgt in lagret[s]) kladd[s][valgt] = null; else delete kladd[s][valgt]; vis(valgt); tegn(); panel.querySelector('textarea').focus(); }
      else if (b.hasAttribute('data-angre')) { var k = Object.keys(kladd[s]); kladd[s] = {}; k.forEach(vis); tegn(); }
      else if (b.hasAttribute('data-lagre')) {
        var nytt = Object.assign({}, kladd[s]), tom = Object.keys(nytt).filter(function (x) { return nytt[x] !== null && !nytt[x].trim(); })[0], for_ = {};
        if (tom) { velg(tom, true); return V.si('Teksten kan ikke være tom. Skriv noe, eller velg «Tilbake til originalen».', { feil: true }); }
        Object.keys(nytt).forEach(function (x) { for_[x] = x in lagret[s] ? lagret[s][x] : null; }); b.disabled = true;
        V.api('tekst_lagre', { side: s, tekster: nytt }).then(function (r) {
          lagret[s] = r; kladd[s] = {}; if (d.isConnected) { valgt = null; velg(null); }
          V.si('Lagret. ' + MINUTT, { angre: function () { send(for_).then(function () { V.si('Teksten er som før igjen.'); }, V.siFeil); } });
        }, function (er) { b.disabled = false; V.siFeil(er); });
      }
    });
    d.addEventListener('click', function (e) { var b = e.target.closest('[data-bredde]'); if (b) { bredde = b.dataset.bredde; maal(); if (valgt) setTimeout(function () { tilTeksten(valgt, true); }, 60); } });

    // Lenker, knapper og skjemaer på siden skal ikke gjøre noe mens man redigerer.
    function koble() {
      try { doc = ramme.contentDocument; } catch (e) { doc = null; }
      if (!doc || !doc.body || !doc.body.firstChild) { doc = null; panel.innerHTML = '<h2>Siden svarte ikke</h2><p>Sjekk at du har nett.</p><button type="button" class="knapp" id="ntIgjen">Prøv igjen</button>'; document.getElementById('ntIgjen').onclick = function () { ramme.src = ramme.src; }; return; }
      var laast = !!doc.querySelector('form[action="/__kode"]'); scene.classList.toggle('er-laast', laast); maal();
      if (laast) { doc = null; panel.innerHTML = '<h2>Siden er låst</h2><p>Nettsiden har en kode til dere åpner. Skriv den samme koden som dere gir til dem som skal prøve siden, så åpner den seg her.</p>'; return; }
      return fetch(NETT[s][1] + '?fersk=1').then(function (r) { return r.text(); }).then(function (html) {
        rekke = []; [].forEach.call(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('[data-tekst]'), function (el) { var k = el.dataset.tekst; if (!orig[k] || rekke.indexOf(k) < 0) { orig[k] = { html: el.innerHTML, tekst: tilTekst(el), delt: !!el.querySelector(':not(br)') }; rekke.push(k); } });
        rekke = rekke.filter(function (k) { return doc.querySelector('[data-tekst="' + CSS.escape(k) + '"]'); });
        var st = doc.createElement('style'); st.textContent = TRAAD; doc.head.appendChild(st);
        var w = ramme.contentWindow, treff = function (e) { var x = e.target.closest && e.target.closest('[data-tekst]'); return x && orig[x.dataset.tekst] ? x : null; }, stans = function (e) { e.preventDefault(); e.stopImmediatePropagation(); };
        ['click', 'dblclick', 'auxclick', 'submit', 'mousedown', 'dragstart', 'change', 'input'].forEach(function (n) { w.addEventListener(n, function (e) { stans(e); var x = n === 'click' && treff(e); if (x) velg(x.dataset.tekst); }, true); });
        w.addEventListener('keydown', function (e) { if (e.key !== 'Enter' && e.key !== ' ') return; var x = treff(e); if (x || e.target !== doc.body) stans(e); if (x) velg(x.dataset.tekst); }, true);
        [].forEach.call(doc.querySelectorAll('[data-tekst]'), function (el) { el.tabIndex = 0; });
        Object.keys(kladd[s]).forEach(function (k) { if (orig[k]) vis(k); }); tegn();
      }).catch(V.siFeil);
    }
    panel.innerHTML = '<p class="venter">Henter siden …</p>';
    ramme.addEventListener('load', koble);
  }
})();
