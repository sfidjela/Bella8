/* Siden som åpnes når noen skanner merkelappen før pakken er lukket (lapp.html#koden). Uten innlogging, for den som hekler trenger ikke å være bruker.
   Den viser hva som skal lages, og sjekker at hamsteren og merkelappen hører sammen. Den vet ikke hvem hamsteren er til.
   Når pakken er lukket, åpner den samme koden hilsenen i stedet (se getGreeting i js/store.js). */
'use strict';
(function () {
  var M = Merkelapp, esc = M.esc, $ = function (id) { return document.getElementById(id); };
  var rot = $('lapp'), kode = '', l = null, omgang = 0;

  function api(vei, data) {
    return fetch('../api/' + vei, { method: 'POST', body: JSON.stringify(data), credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer', headers: { 'content-type': 'application/json', 'x-hh': '1' }, signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined })
      .catch(function () { throw { melding: 'Vi får ikke kontakt. Sjekk at mobilen har nett, og prøv igjen.' }; })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { if (r.ok && j) return j; throw { status: r.status, melding: ((j || {}).feil || {}).melding || 'Noe gikk galt hos oss. Vent litt, og prøv igjen.' }; }); });
  }
  var svar = function (s) { return api('min/endre', { nokkel: kode, lapp: s }).then(function (r) { if (r.lapp) l = r.lapp; return r; }); };
  /* Den som har vært innlogget i Verkstedet på denne mobilen, kan gå rett til pakkingen (se kjerne.js). */
  function rolle() { try { return localStorage.getItem('hh_rolle') || ''; } catch (e) { return ''; } }
  function pakker() { return /^(eier|verksted)$/.test(rolle()); }
  /* Denne mobilen har sett arbeidet, og skal ikke få opp hilsenen når lappen skannes igjen etter at pakken er lukket. Bare begynnelsen av koden huskes. */
  function husk() {
    try { var alle = (localStorage.getItem('hh_laget') || '').split(' ').filter(Boolean), min = kode.slice(0, 10); if (alle.indexOf(min) < 0) localStorage.setItem('hh_laget', alle.concat(min).slice(-300).join(' ')); } catch (e) { /* privat modus */ }
  }
  function glem() { try { localStorage.setItem('hh_laget', (localStorage.getItem('hh_laget') || '').split(' ').filter(function (k) { return k && k !== kode.slice(0, 10); }).join(' ')); } catch (e) { /* privat modus */ } }
  function dag(d) { return new Date(d + 'T12:00:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' }); }

  var trykket = -1e4; document.addEventListener('click', function () { trykket = Date.now(); }, true);
  function vis(html, tittel) {
    rot.innerHTML = '<div class="lapp">' + html + '</div>'; window.scrollTo(0, 0); if (Date.now() - trykket < 15000) M.hvil(rot.firstChild);
    var h = rot.querySelector('h1'); h.tabIndex = -1; h.focus({ preventScroll: true });
    document.title = (tittel || h.textContent) + ' – Merkelappen';
  }
  function trykk(velger, gjor) {
    var b = rot.querySelector(velger); if (!b) return;
    b.onclick = function () {
      var r = gjor(); if (!r || !r.then) return;
      b.disabled = true; r.catch(function (e) { b.disabled = false; feil(b, e); });
    };
  }
  function feil(etter, e) {
    var p = rot.querySelector('.feil') || document.createElement('p'); p.className = 'feil'; p.setAttribute('role', 'alert'); p.textContent = e.melding || 'Noe gikk galt. Prøv igjen.';
    etter.parentNode.after(p);
  }

  // ---------- Det siden kan si ----------
  var SIER = {
    lages: function () {
      vis('<h1>Er hamsteren ferdig?</h1><p>Da skal den ha ' + (l.brodering ? 'ordene på magen og ' : '') + 'merkelappen rundt halsen. Ha den foran deg når du svarer.</p>' +
        '<div class="knapper"><button type="button" class="knapp knapp-hoved" id="ferdig">Ja, sjekk at alt stemmer</button><button type="button" class="knapp" id="hva">Nei, vis hva jeg skal lage</button></div>');
      trykk('#ferdig', sjekk); trykk('#hva', visArket);
    },
    ferdig: function () {
      vis('<h1>' + esc(l.nr) + ' er ferdig</h1><p>Alt stemte da merkelappen ble skannet. La den henge på, og lever hamsteren og arket til den som ga deg det.</p><div class="knapper">' +
        (pakker() ? '<a class="knapp knapp-hoved" href="./#skann/' + encodeURIComponent('pakke/' + l.nr) + '">Pakk den nå</a>' : '') + '<button type="button" class="knapp" id="hva">Vis arket</button><button type="button" class="knapp" id="angre">Den er ikke ferdig likevel</button></div>');
      rot.firstChild.classList.add('ml-ok'); trykk('#hva', visArket); trykk('#angre', function () { return svar({ angre: true }).then(tegn); });
    },
    vent: function () { vis('<h1>Vent med denne</h1><p>Spør den som ga deg arket, før du lager mer på ' + esc(l.nr) + '.</p><div class="knapper"><button type="button" class="knapp" id="hva">Vis arket</button></div>'); trykk('#hva', visArket); },
    gammel: function () { vis('<h1>Dette arket gjelder ikke lenger</h1><p>Noe er endret etter at det ble skrevet ut. Ikke lag mer. Spør den som ga deg arket, om et nytt, og kast dette.</p>'); },
    avbestilt: function () { vis('<h1>Denne er avbestilt</h1><p>Ikke lag mer på ' + esc(l.nr) + '. Lever tilbake arket, og hamsteren hvis du har begynt på den.</p>'); },
    pakket: function () { vis('<h1>Denne er pakket</h1><p>' + esc(l.nr) + ' er ferdig, og esken er lukket. Du trenger ikke gjøre noe. Hilsenen er bare til den som får hamsteren.</p>' + (rolle() ? '<p>Du er logget inn i Verkstedet på denne mobilen, så her åpnes den ikke. Vil du prøve hele løpet selv, skanner du med en mobil som ikke er logget inn.</p>' : '')); }
  };
  function tegn() {
    $('lpNr').textContent = l.nr + (l.prove ? ' (prøve)' : '');
    SIER[l.tilstand](); gave();
  }

  // ---------- Arket, slik det står på papiret ----------
  function visArket() {
    var h = l.laget && l.laget.bilde ? l.laget.bilde : l.hamster.bilde;
    vis('<h1>' + esc(l.hamster.navn).replace(/(.{3,})(hamsteren)$/, '$1&shy;$2') + '</h1>' + (l.ferdigSenest ? '<p><b>Ferdig senest ' + dag(l.ferdigSenest) + '</b></p>' : '') +
      '<div class="lp-hva">' + (h ? '<img src="' + esc(h) + '" alt="' + esc(l.hamster.navn) + '">' : '<span></span>') + '<div><p>' + M.hva(l)[1] + '</p><p style="margin-top:14px"><b>På magen</b></p>' + M.ordene(l.brodering) + (l.brodering ? '<p class="hjelp">' + M.antall(l.brodering) + ' tegn. Store og små bokstaver, akkurat slik.</p>' : '') + '</div></div>' +
      (l.tilstand !== 'lages' ? '' : '<h2 style="margin-top:28px">Slik gjør du</h2><ol class="lp-steg">' + M.steg(l).map(function (s) { return '<li><b>' + s[0] + '</b><br>' + s[1] + '</li>'; }).join('') + '</ol>' +
        '<div class="knapper"><button type="button" class="knapp knapp-hoved" id="ferdig">Den er ferdig. Sjekk at alt stemmer</button></div>') +
      (l.laget || l.erHeklet ? '' : '<div class="op" style="margin-top:34px">' + (l.oppskrift ? M.oppskrift(l.oppskrift) : '<h4>Oppskriften</h4><p>Den er ikke skrevet ennå. Spør den som ga deg arket.</p>') + '</div>') +
      '<div class="knapper"><button type="button" class="knapp" id="tilbake">Tilbake</button></div>');
    trykk('#ferdig', sjekk); trykk('#tilbake', tegn);
  }

  // ---------- Sjekken ----------
  function sjekk() {
    var boks = document.createElement('div'); boks.className = 'lapp'; rot.replaceChildren(boks); $('gave').innerHTML = '';
    M.spor(boks, l).then(function send(s) {
      var for_ = l;
      return svar({ svar: s }).then(function (r) {
        if (l.tilstand !== 'lages' && l.tilstand !== 'ferdig') return tegn();
        if (!r.stemmer) return stopp(boks, for_, s, r.galt);
        vis('<h1>Alt stemmer</h1><p>' + esc(l.nr) + ' er ferdig. Takk!</p><p>La merkelappen henge på, og lever hamsteren og arket til den som ga deg det.</p><div class="knapper">' + (pakker() ? '<a class="knapp knapp-hoved" href="./#skann/' + encodeURIComponent('pakke/' + l.nr) + '">Pakk den nå</a>' : '') + '<button type="button" class="knapp" id="angre">Jeg trykket feil, den er ikke ferdig</button></div>');
        rot.firstChild.classList.add('ml-ok'); trykk('#angre', function () { return svar({ angre: true }).then(tegn); });
      }).catch(function (e) {
        vis('<h1>Svaret kom ikke frem</h1><p>' + esc(e.melding || 'Prøv en gang til.') + '</p><div class="knapper"><button type="button" class="knapp knapp-hoved" id="send">Send svaret på nytt</button></div>');
        trykk('#send', function () { return send(s); });
      });
    });
  }
  function stopp(boks, fasit, s, galt) {
    M.stopp(boks, fasit, s, galt, ['Har du flere hamstere foran deg, kan merkelappene være byttet om. Finn den som hører til denne, og sjekk den.']
      .concat(galt.indexOf('ord') >= 0 ? ['Står det feil på magen, må ordene sys på nytt.'] : []).concat(['Er du i tvil, spør den som ga deg arket. Ikke lever hamsteren før alt stemmer.']),
      '<button type="button" class="knapp knapp-hoved" id="igjen">Sjekk en gang til</button><button type="button" class="knapp" id="hva">Vis arket</button>');
    trykk('#igjen', sjekk); trykk('#hva', function () { visArket(); gave(); });
  }

  // ---------- Noen glemte å si fra at den er pakket, og nå står mottakeren her ----------
  function gave() {
    $('gave').innerHTML = '<details class="lp-gave"><summary>Har du fått denne hamsteren i gave?</summary><form novalidate><p>Så hyggelig! Skriv postnummeret som sto på esken, så åpner vi hilsenen din.</p>' +
      '<div class="felt"><label for="lpPost">Postnummeret på esken</label><input id="lpPost" inputmode="numeric" autocomplete="postal-code" maxlength="4" aria-describedby="lpFeil"></div><p class="feil" id="lpFeil" role="alert" hidden></p><button type="submit" class="knapp">Åpne hilsenen</button></form></details>';
    var f = $('gave').querySelector('form'), p = $('lpFeil'), b = f.querySelector('button'), si = function (t) { p.textContent = t; p.hidden = false; };
    f.onsubmit = function (e) {
      e.preventDefault(); p.hidden = true; if (!/^\d{4}$/.test($('lpPost').value.trim())) { si('Skriv de fire sifrene i postnummeret.'); return $('lpPost').focus(); }
      b.disabled = true;
      api('min/endre', { nokkel: kode, lapp: { gave: $('lpPost').value } }).then(function (r) {
        if (r.gave) glem();      // mobilen er mottakerens, så neste gang åpner lappen hilsenen med en gang
        if (r.gave) return location.assign('../' + (r.side === 'frekk' ? 'frekk/' : '') + 'hilsen.html#' + r.nokkel);
        b.disabled = !!r.forMange; si(r.forMange ? 'Det var for mange forsøk. Prøv igjen i morgen.' : 'Det er ikke postnummeret på denne pakken. Se etter på esken den kom i.'); $('lpPost').select();
      }).catch(function (x) { b.disabled = false; si(x.melding || 'Prøv en gang til.'); });
    };
  }

  function start() {
    var min = ++omgang; kode = location.hash.slice(1).toLowerCase(); $('gave').innerHTML = ''; $('lpNr').textContent = '';
    if (!/^[0-9a-f]{38}$/.test(kode)) return ukjent();
    rot.innerHTML = '<p class="venter" role="status">Henter …</p>';
    api('hilsen', { nokkel: kode + '.lapp' }).then(function (r) { if (min === omgang) { l = r.lapp; if (l.tilstand !== 'pakket') husk(); tegn(); } }).catch(function (e) {
      if (min !== omgang) return; if (e.status === 404) return ukjent();
      vis('<h1>Det stoppet opp</h1><p>' + esc(e.melding || 'Prøv igjen.') + '</p><div class="knapper"><button type="button" class="knapp knapp-hoved" id="igjen">Prøv igjen</button></div>'); trykk('#igjen', start);
    });
  }
  function ukjent() { vis('<h1>Vi kjenner ikke denne koden</h1><p>Skann merkelappen en gang til. Virker den fortsatt ikke, spør den som ga deg arket.</p>'); }
  window.addEventListener('hashchange', start);
  /* Merket fra Netlify, se kjerne.js. */
  var se = function () { document.documentElement.classList.toggle('har-merke', !!$('nl-badge-frame')); }; se(); new MutationObserver(se).observe(document.body, { childList: true });
  start();
})();
