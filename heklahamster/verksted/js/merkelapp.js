/* Merkelappen rundt halsen, og arket den er klippet ut av.
   Den som har hamsteren i hånden, svarer på to spørsmål uten å se fasiten, og serveren sier om det stemmer.
   Brukes av siden som åpnes når lappen skannes (lapp.html, uten innlogging), av «Skann» i Verkstedet og av utskriften. */
'use strict';
(function () {
  var M = window.Merkelapp = {};
  var esc = M.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  /* Synlige tegn, så æ, é og hjerter teller som ett. */
  M.tegn = function (t) { return window.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter('nb', { granularity: 'grapheme' }).segment(t || ''), function (s) { return s.segment; }) : Array.from(t || ''); };
  /* Så mange ruter er det å telle. Mellomrommene er ikke noe man ser på magen. */
  M.antall = function (ord) { return M.tegn(String(ord || '').replace(/\s/g, '')).length; };
  /* Ordene rute for rute, som på et ruteark. Da er det lett å se om noe er feil. */
  M.ruter = function (ord) {
    var deler = String(ord).split(' '), lengst = Math.max.apply(null, deler.map(function (d) { return M.tegn(d).length; }));
    return '<p class="ruter" style="--n:' + Math.max(lengst, 7) + '"><span class="kun-lest">' + esc(ord) + '</span>' + deler.map(function (d) {
      return '<span aria-hidden="true">' + M.tegn(d).map(function (t) { return '<i>' + esc(t) + '</i>'; }).join('') + '</span>';
    }).join(' ') + '</p>';
  };
  M.ordene = function (ord) { return ord ? M.ruter(ord) : '<p class="uten-ord">Ingen ord. Magen skal være bar.</p>'; };

  /* Det den som hekler skal gjøre, i rekkefølge. Arket og siden på mobilen sier det samme.
     l: { brodering, laget, erHeklet }, slik de kommer fra «lapp» og «lapper». */
  M.steg = function (l, papir) {
    var h = l.laget, ut = [];
    ut.push(h ? ['Finn hamster nr. ' + h.nr, 'Den er ferdig heklet og står på hylla. Ta av lappen med tallet, og den gamle merkelappen hvis det henger en på den.']
      : l.erHeklet ? ['Finn hamsteren', 'Den er alt heklet, og det står ' + esc(l.nr) + ' på merkelappen. Ta av den gamle merkelappen' + (l.brodering ? ', og ordene hvis de er andre enn disse.' : ', og ordene på magen.')]
      : ['Hekle hamsteren', 'Oppskriften står ' + (papir ? 'på neste side.' : 'lenger ned.')]);
    if (l.brodering) ut.push(h && h.ord ? ['Les ordene på magen', 'De skal være helt like disse.'] : ['Sett på ordene', 'Fikk du et ferdig broderi? Sy det midt på magen. Hvis ikke, broderer du ordene rett på magen.']);
    ut.push(['Knyt på merkelappen', 'Klipp den ut' + (papir ? ' her nede' : ' av arket') + ', lag hull i ringen, og knyt den rundt halsen.']);
    ut.push(['Skann merkelappen', 'Pek mobilkameraet på koden, og svar på to spørsmål. Da får du vite om alt stemmer.']);
    ut.push(['Lever hamsteren', 'Gi hamsteren og arket til den som ga deg det.']);
    return ut;
  };
  /* Det som står ved bildet: hva man skal gjøre med hamsteren, og litt om den. */
  M.hva = function (l) {
    return l.laget ? ['Finn denne', 'Det er nr. ' + l.laget.nr + ' på hylla. Den er ferdig heklet.'] : l.erHeklet ? ['Dette er', 'Den er alt heklet.'] : ['Lag denne', 'Den trenger ikke bli helt lik bildet. Ingen er helt like.'];
  };
  /* Oppskriften som en flat rekke av linjer. Første linje i hver del er en overskrift, «- » er et punkt, og «3. omg:» er en omgang. */
  M.oppskrift = function (tekst) {
    return String(tekst || '').trim().split(/\n\s*\n/).filter(Boolean).map(function (del) {
      return del.split('\n').map(function (l, i) {
        var omg = /^(\d+(?:\s*[-–]\s*\d+)?\. omg):\s*(.*)$/.exec(l);
        return i === 0 ? '<h4>' + esc(l) + '</h4>' : /^- /.test(l) ? '<p class="op-punkt">' + esc(l.slice(2)) + '</p>' : omg ? '<p class="op-omg"><b>' + esc(omg[1].replace(/\s*-\s*/, '–')) + '</b> ' + esc(omg[2]) + '</p>' : '<p>' + esc(l) + '</p>';
      }).join('');
    }).join('');
  };

  // ---------- De to spørsmålene ----------
  /* Trykker man to ganger, ligger neste skjermbilde alt under fingeren, og da ville det andre trykket svart på noe man ikke har lest.
     Derfor tar et nytt skjermbilde imot trykk først etter ett sekund, og så lenge er knappene bleke. */
  M.hvil = function (flate) {
    var k = Array.prototype.filter.call(flate.querySelectorAll('button'), function (b) { return !b.disabled; });
    k.forEach(function (b) { b.disabled = true; }); flate.classList.add('ml-hviler');
    setTimeout(function () { k.forEach(function (b) { b.disabled = false; }); flate.classList.remove('ml-hviler'); }, 1000);
  };
  function vis(rot, html) {
    rot.innerHTML = html; window.scrollTo(0, 0); M.hvil(rot.firstChild);
    var h = rot.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
  }
  /* Ett spørsmål om gangen. Gir { hamster, ord }: null betyr «noe annet», og tomme ord betyr bar mage. */
  M.spor = function (rot, lapp) {
    var v = lapp.valg, svar = {};
    return new Promise(function (ferdig) {
      var knapp = function (klasse, i, inni) { return '<button type="button" class="' + klasse + '" data-svar="' + i + '">' + inni + '</button>'; };
      function ta(velg) {
        rot.querySelector('.ml-spor').addEventListener('click', function (e) {
          var b = e.target.closest('button'); if (!b) return;
          if ('tilbake' in b.dataset) en(); else velg(b.dataset.svar);
        });
      }
      function en() {
        vis(rot, '<section class="ml-spor"><p class="ml-nr">Spørsmål 1 av 2</p><h1>Hvilken ligner den på?</h1><p>Se på hamsteren du har foran deg. Den er ikke helt lik bildet, men du ser hvilken den skal være.</p>' +
          '<ul class="ml-bilder">' + v.hamstere.map(function (h, i) { return '<li>' + knapp('ml-bilde', i, '<img src="' + esc(h.bilde) + '" alt="' + esc(h.navn) + '">') + '</li>'; }).join('') + '</ul><div class="knapper">' + knapp('knapp', '', 'Ingen av disse') + '</div></section>');
        ta(function (i) { svar.hamster = i === '' ? null : v.hamstere[i].id; to(); });
      }
      function to() {
        vis(rot, '<section class="ml-spor"><p class="ml-nr">Spørsmål 2 av 2</p><h1>Hva står det på magen?</h1><p>Les det som er sydd på hamsteren, bokstav for bokstav. Svarene kan være nesten like.</p>' +
          '<ul class="ml-ord">' + v.ord.map(function (o, i) { return '<li>' + knapp('ml-ordet', i, esc(o)) + '</li>'; }).join('') + '</ul><div class="knapper">' + knapp('knapp', 'bar', 'Ingenting, magen er bar') + knapp('knapp', '', 'Noe annet') + '</div>' +
          '<p><button type="button" class="lenke" data-tilbake>Tilbake til bildene</button></p></section>');
        ta(function (i) { svar.ord = i === '' ? null : i === 'bar' ? '' : v.ord[i]; vis(rot, '<section class="ml-spor"><h1>Sjekker …</h1></section>'); ferdig(svar); });
      }
      en();
    });
  };

  // ---------- Stopp ----------
  /* Det man svarte, ved siden av det som skulle vært der. hjelp: hva man gjør nå, som korte setninger. */
  M.stopp = function (rot, lapp, svar, galt, hjelp, knapper) {
    var valgt = lapp.valg.hamstere.filter(function (h) { return h.id === svar.hamster; })[0], feil = function (hva) { return galt.indexOf(hva) >= 0; };
    var figur = function (tekst, h) { return '<figure><figcaption>' + tekst + '</figcaption>' + (h ? '<img src="' + esc(h.bilde) + '" alt=""><b>' + esc(h.navn).replace(/(.{3,})(hamsteren)$/, '$1&shy;$2') + '</b>' : '<span class="ml-ukjent">Ingen av dem</span>') + '</figure>'; };
    vis(rot, '<section class="ml-stopp" role="alert"><h1>Stopp. Dette stemmer ikke</h1><p>Merkelappen hører til ' + esc(lapp.nr) + '.</p>' +
      (feil('hamster') ? '<div class="ml-par">' + figur('Du har', valgt) + figur('Det skal være', lapp.hamster) + '</div>' : '') +
      (feil('ord') ? '<div class="ml-feilord"><p><b>Du leste</b><br>' + (svar.ord === null ? 'Noe annet' : svar.ord ? '«' + esc(svar.ord) + '»' : 'Ingenting, magen er bar') + '</p><div><b>Det skal stå</b>' + (lapp.brodering ? M.ruter(lapp.brodering) : '<p>Ingenting. Magen skal være bar.</p>') + '</div></div>' : '') +
      '<h2>Hva nå?</h2><ul class="ml-hjelp">' + hjelp.map(function (h) { return '<li>' + h + '</li>'; }).join('') + '</ul><div class="knapper">' + knapper + '</div></section>');
  };
})();
