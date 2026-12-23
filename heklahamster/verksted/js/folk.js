/* Folk: hvem som kommer inn i verkstedet, og hva de får se. Bare for eiere.
   For hver rolle ligger det en bestilling der det de ikke får se, er klippet ut av papiret. */
'use strict';
(function () {
  var esc = V.esc, ny = null;                              // lenken som nettopp er laget. Vises til man er ferdig med den.

  var ROLLER = {
    eier: { navn: 'Eier', flere: 'Eiere', legg: 'Ny eier', om: 'Ser og bestemmer alt: bestillinger, priser, nettsidene, tallene, og hvem som får komme inn her.' },
    verksted: { navn: 'Verksted', flere: 'Verksted', legg: 'Ny i verkstedet', om: 'Lager, pakker og sender, og svarer kundene. Ser navn og adresse, for det må stå på pakken. Kan ikke endre priser eller tekstene på nettsidene, og ser ikke tallene.' },
    hekler: { navn: 'Hekler', flere: 'Heklere', legg: 'Ny hekler', om: 'Ser hvilken hamster som skal lages, ordene på magen og når den skal være ferdig. Ser aldri hvem den er til, hvor den skal eller hva den koster.' }
  };
  function slip(rolle) {     // eksempelet
    var skjul = rolle === 'hekler', bit = function (t) { return skjul ? '<span class="folk-hull">' + t + '</span>' : '<span>' + t + '</span>'; };
    return '<div class="folk-slip" role="img" aria-label="' + (skjul ? 'Eksempel: heklere ser ordrenummer, frist, hamster og ord. Navn, adresse, e-post og pris er klippet bort.' : 'Eksempel: hele bestillingen vises, også navn, adresse, e-post og pris.') + '"><p><b>HH-1042</b><span>Sendes senest 5. januar</span></p>' +
      '<p class="folk-hva">Stripehamsteren<br>«Du er savnet»</p><p>' + bit('Til Ingrid Prøve') + bit('Eksempelveien 4, 7030 Trondheim') + bit('449 kr, kari@eksempel.no') + '</p></div>';
  }
  function sist(d) {
    if (!d) return 'Har ikke vært inne ennå';
    var dager = Math.round((new Date(new Date().toDateString()) - new Date(new Date(d).toDateString())) / 864e5);
    return 'Sist inne ' + (dager < 1 ? 'i dag' : dager === 1 ? 'i går' : V.dato(d, { day: 'numeric', month: 'long' }));
  }

  function lenkelapp() {
    var hvem = esc(ny.navn.split(' ')[0]);
    return '<section class="lapp folk-lenke" aria-labelledby="fLenke"><h2 id="fLenke" tabindex="-1">Lenken til ' + esc(ny.navn) + ' er klar</h2><p>Send den til ' + hvem + ' og ingen andre. ' + (ny.passord ? 'Der lages det nye passordet. Det gamle virker til lenken er brukt.' : 'Der lager ' + hvem + ' sitt eget passord.') + ' Den virker én gang, i sju dager.</p>' +
      '<div class="felt"><label for="fUrl">Lenken</label><input id="fUrl" readonly value="' + esc(ny.lenke) + '"></div><div class="knapper">' + (navigator.share ? '<button type="button" class="knapp knapp-hoved" data-del>Send lenken</button>' : '') +
      '<button type="button" class="knapp' + (navigator.share ? '' : ' knapp-hoved') + '" data-kopier>Kopier lenken</button><button type="button" class="knapp" data-ferdig>Jeg har sendt den</button></div><p class="hjelp">Vi kan ikke vise lenken igjen. Blir den borte, lager du en ny.</p></section>';
  }
  function person(p) {
    var deg = p.id === V.meg.id, hvem = V.hvem(p.navn);
    return '<li class="rad"><p><b>' + esc(p.navn) + '</b>' + (deg ? ' (deg)' : '') + '<br>' + esc(p.epost) + '<br><span class="hjelp">' + sist(p.sistInne) + '</span></p>' + (p.aktiv
      ? '<button type="button" class="knapp knapp-liten" data-endre="' + esc(p.id) + '">Endre' + hvem + '</button><button type="button" class="knapp knapp-liten" data-passord="' + esc(p.id) + '">Nytt passord' + V.hvem('til ' + p.navn) + '</button>' + (deg ? '' : '<button type="button" class="knapp knapp-liten knapp-farlig" data-steng="' + esc(p.id) + '">Steng tilgangen' + V.hvem('for ' + p.navn) + '</button>')
      : '<button type="button" class="knapp knapp-liten" data-apne="' + esc(p.id) + '">Slipp inn igjen' + hvem + '</button>') + '</li>';
  }
  function venter(i) {
    return '<li class="rad"><p><b>' + esc(i.navn || 'Uten navn') + '</b><br>' + (i.nyttPassord ? 'Har fått lenke til nytt passord' : 'Har fått lenke, men ikke brukt den ennå') + '<br><span class="hjelp">Virker til ' + V.dato(i.utloper, { weekday: 'long', day: 'numeric', month: 'long' }) + '</span></p><button type="button" class="knapp knapp-liten" data-trekk="' + esc(i.id) + '">Trekk tilbake' + V.hvem('lenken til ' + (i.navn || 'den uten navn')) + '</button></li>';
  }

  function tegn(rot) {
    return V.api('folk').then(function (r) {
      var finn = function (id) { return r.folk.find(function (p) { return p.id === id; }); }, stengt = r.folk.filter(function (p) { return !p.aktiv; });
      rot.innerHTML = '<div class="side-hode"><div><h1>Folk</h1><p>Hver person har sin egen innlogging. Gi aldri bort din egen. Hilsenene er private for alle: bare en eier kan åpne en, og bare hvis den som fikk den har meldt fra.</p></div></div>' + (ny ? lenkelapp() : '') +
        Object.keys(ROLLER).map(function (n) {
          var x = ROLLER[n], her = r.folk.filter(function (p) { return p.aktiv && p.rolle === n; }), inv = r.invitasjoner.filter(function (i) { return i.rolle === n; });
          return '<section class="lapp folk-rolle" aria-labelledby="f-' + n + '"><div><h2 id="f-' + n + '">' + x.flere + '</h2><p>' + x.om + '</p>' + (n === 'eier' ? '' : slip(n)) + '</div><div>' + (her.length + inv.length ? '<ul>' + her.map(person).join('') + inv.map(venter).join('') + '</ul>' : '<p class="folk-ingen">Ingen her ennå.</p>') +
            '<div class="knapper"><button type="button" class="knapp" data-ny="' + n + '">' + x.legg + '</button></div></div></section>';
        }).join('') + (stengt.length ? '<section class="lapp"><h2>Har ikke tilgang lenger</h2><ul>' + stengt.map(person).join('') + '</ul></section>' : '');

      // Tegner siden på nytt, og setter de som bruker tastatur eller skjermleser tilbake på samme person.
      var igjen = function (id) { return V.oppdater().then(function () { var t = (typeof id === 'string' && rot.querySelector('[data-endre="' + id + '"], [data-apne="' + id + '"]')) || rot.querySelector('h1'); if (t) { if (t.tagName === 'H1') t.tabIndex = -1; t.focus({ preventScroll: true }); } }); };
      // Boksen må være lukket før siden tegnes på nytt, ellers tar den ikke imot fokus.
      var lagLenke = function (boks, inn, passord) {
        boks.ja = 'Lag lenken'; boks.utfor = function (v) { return V.api('inviter', inn(v)); };
        V.sporr(boks).then(function (l) {
          if (!l) return;
          ny = { navn: l.navn, lenke: l.lenke, passord: passord };
          return V.oppdater().then(function () { window.scrollTo(0, 0); rot.querySelector('#fLenke').focus({ preventScroll: true }); });
        }).catch(V.siFeil);
      };
      rot.onclick = function (e) {
        var b = e.target.closest('button'); if (!b || b.disabled) return;
        var d = b.dataset, p;
        if ('kopier' in d) V.kopier(ny.lenke, b);
        else if ('del' in d) navigator.share({ title: 'Verkstedet hos Heklahamster', text: 'Hei ' + ny.navn + '! Her er lenken din til verkstedet. Den virker én gang.', url: ny.lenke }).catch(function () {});
        else if ('ferdig' in d) { ny = null; igjen(); }
        else if (d.ny) lagLenke({ tittel: ROLLER[d.ny].legg, tekst: ROLLER[d.ny].om, felt: [{ navn: 'navn', ledetekst: 'Hva heter personen?', maks: 60, hjelp: 'Vi lager en lenke som du sender videre.' }] }, function (v) { return { navn: v.navn, rolle: d.ny }; });
        else if (d.passord) { p = finn(d.passord); var meg = p.id === V.meg.id; lagLenke({ tittel: 'Nytt passord til ' + (meg ? 'deg selv' : p.navn) + '?', tekst: 'Vi lager en lenke som du ' + (meg ? 'åpner selv' : 'sender til ' + p.navn) + '. Når den er brukt, må ' + (meg ? 'du' : p.navn) + ' logge inn på nytt overalt.' }, function () { return { bruker: p.id }; }, true); }
        else if (d.endre) {
          p = finn(d.endre);
          V.sporr({ tittel: 'Endre ' + p.navn, felt: [{ navn: 'navn', ledetekst: 'Navn', verdi: p.navn, maks: 60 }, { navn: 'rolle', ledetekst: 'Hva slags tilgang?', verdi: p.rolle, valg: [['eier', 'Eier, bestemmer alt'], ['verksted', 'Verksted, lager og sender'], ['hekler', 'Hekler, ser bare hva som skal lages']] }],
            utfor: function (v) { return V.api('folk_endre', { id: p.id, navn: v.navn, rolle: v.rolle }); } }).then(function (v) { if (v) return igjen(p.id).then(function () { V.si('Lagret.', { angre: function () { V.api('folk_endre', { id: p.id, navn: p.navn, rolle: p.rolle }).then(function () { return igjen(p.id); }).catch(V.siFeil); } }); }); }).catch(V.siFeil);
        }
        else if (d.steng || d.apne) {
          p = finn(d.steng || d.apne); b.disabled = true;
          var sett = function (aktiv) { return V.api('folk_endre', { id: p.id, aktiv: aktiv }).then(function () { return igjen(p.id); }); };
          sett(!!d.apne).then(function () { V.si(d.apne ? p.navn + ' kan logge inn igjen med det gamle passordet.' : p.navn + ' er logget ut og kommer ikke inn igjen.', { angre: function () { sett(!d.apne).then(function () { V.si('Angret.'); }).catch(V.siFeil); } }); }).catch(function (f) { b.disabled = false; V.siFeil(f); });
        }
        else if (d.trekk) { b.disabled = true; V.api('folk_endre', { slettInvitasjon: d.trekk }).then(function () { ny = null; return igjen(); }).then(function () { V.si('Lenken virker ikke lenger.'); }).catch(function (f) { b.disabled = false; V.siFeil(f); }); }
      };
    });
  }

  V.side('folk', { tittel: 'Folk', meny: 'Folk', roller: ['eier'], tegn: tegn, forlat: function () { ny = null; } });
})();
