/* Betaling med Vipps: oppskriften under «Nettsidene», det som står på bestillingen, og linjene øverst på «I dag».
   Nøklene ligger hos Supabase og kommer aldri hit. Vi får bare vite hvilke som er på plass. */
'use strict';
(function () {
  var esc = V.esc, dag = function (d) { return V.dato(d, { day: 'numeric', month: 'long' }); };
  var NOKLER = [['VIPPS_CLIENT_ID', 'client_id'], ['VIPPS_CLIENT_SECRET', 'client_secret'], ['VIPPS_SUBSCRIPTION_KEY', 'Ocp-Apim-Subscription-Key'], ['VIPPS_MSN', 'salgsstedets nummer (MSN)']];
  var og = function (l) { return l.join(', ').replace(/, ([^,]*)$/, ' og $1'); };

  // ---------- Oppskriften ----------
  V.betalingside = function (rot, tilbake) {
    var s = null, kort = function () {
      return !s.aktiv ? 'Betaling er av. Alle bestillinger er prøvebestillinger.' : s.prove ? 'Betaling er på i testmiljøet til Vipps. Ingen ekte penger trekkes, og alle bestillinger er prøvebestillinger.' : 'Betaling er på. Kunden betaler med ekte penger.';
    };
    function tegn() {
      var test = s.miljo === 'test', alle = NOKLER.every(function (n) { return s.nokler[n[0]]; }), firma = s.firmaMangler, k = s.provekjop, runde = !!(k && k.trukket && k.tilbake), ekte = s.aktiv && !s.prove;
      var knapp = function (gjor, tekst, hoved) { return '<p class="knapper"><button type="button" class="knapp' + (hoved ? ' knapp-hoved' : '') + '" data-bet="' + gjor + '">' + tekst + '</button></p>'; };
      var steg = [
        [!firma.length, 'Firmaet', firma.length ? '<p>Vipps krever at kunden ser hvem de handler med. Dere mangler ' + og(firma) + '.</p><p class="nt-videre"><a href="#nettsiden/firma">Fyll ut</a></p>' : '<p>Alt Vipps krever, står på nettsidene.</p>'],
        [(alle && !test) || null, 'Avtale med Vipps', '<p>Bestill «Vipps på nett» hos Vipps. De ser på nettsiden før de godkjenner, og det kan ta noen dager. Vilkårene må være skrevet ferdig først.</p>'],
        [alle && s.miljoGyldig, 'Nøklene', '<p>De ligger i portalen til Vipps, under «For utviklere». Legg dem inn hos Supabase, under «Edge Functions» og «Secrets». Ikke send dem til noen, og ikke skriv dem her.</p><ul class="bet-nokler">' + NOKLER.map(function (n) { return '<li><code>' + n[0] + '</code> <span>' + n[1] + '</span> <b' + (s.nokler[n[0]] ? '' : ' class="nt-mangler"') + '>' + (s.nokler[n[0]] ? 'På plass' : 'Mangler') + '</b></li>'; }).join('') + '</ul><p>' +
          (!s.miljoGyldig ? '<b class="nt-mangler">VIPPS_MILJO må være «test» eller «drift».</b>' : test ? 'Nå er det testmiljøet som gjelder. Når dere bytter til de ekte nøklene, legger dere også inn <code>VIPPS_MILJO</code> med verdien <code>drift</code>.' : '<code>VIPPS_MILJO</code> er <code>drift</code>. Dette er de ekte nøklene.') + '</p>'],
        [!!s.koblet, 'Koble til Vipps', '<p>' + (s.koblet ? 'Koblet til ' + (test ? 'testmiljøet' : 'drift') + ' ' + dag(s.koblet) + '.' : 'Vi prøver nøklene, og ber Vipps si fra når noen har betalt.' + (alle ? '' : ' Nøklene må være på plass først.')) + '</p>' + (alle && s.miljoGyldig ? knapp('koble', s.koblet ? 'Koble til på nytt' : 'Koble til Vipps', !s.koblet) : '')]
      ];
      var kjop = function (hva) { return [runde, 'Prøvekjøp', '<p>' + hva + '</p>' + (k ? '<p>Siste kjøp: <a href="#ordre/' + encodeURIComponent(k.nr) + '">' + esc(k.nr) + '</a>. Betalt ' + dag(k.betalt) + (k.trukket ? ', trukket ' + dag(k.trukket) : ', ikke trukket ennå') + (k.tilbake ? ', gitt tilbake ' + dag(k.tilbake) : '') + '.</p>' : '')]; };
      if (test) {
        steg.push([s.aktiv && s.prove, 'Slå på i testmiljøet', '<p>Da går alle bestillinger innom Vipps, men uten ekte penger. Den som bestiller, trenger testappen til Vipps.</p>' + (!s.aktiv && !s.mangler.length ? knapp('paa', 'Slå på i testmiljøet', true) : '')]);
        steg.push(kjop('Kjøp en hamster med testappen, merk den som sendt, vent til pengene er trukket, og trykk «Betal tilbake» på bestillingen.'));
        steg.push([false, 'Slå på for alvor', '<p>Bytt til de ekte nøklene, koble til på nytt, og kom tilbake hit.</p>']);
      } else {
        steg.push([ekte, 'Slå på', '<p>' + (ekte ? 'Kunden betaler når de bestiller.' : s.mangler.length ? 'Før dere kan slå på, mangler ' + esc(og(s.mangler)) + '.' : 'Alt er på plass. Fra dere slår på, trekkes det ekte penger.') + '</p>' + (!ekte && !s.mangler.length ? knapp('paa', 'Slå på betaling', true) : '')]);
        steg.push(kjop('Kjøp én hamster selv så snart dere har slått på. Merk den som sendt, vent til pengene er trukket, og trykk «Betal tilbake» på bestillingen. Da vet dere at alt virker.'));
      }
      rot.innerHTML = '<div>' + tilbake + '<h1 tabindex="-1">Betaling</h1><p class="nt-om">' + kort() + '</p>' +
        (s.passer ? '' : '<p class="lapp feil bet-galt">Nøklene passer ikke med det som er slått på, så butikken tar ikke imot bestillinger nå. ' + (test ? 'Slå av, eller legg tilbake de ekte nøklene.' : 'Slå av, koble til på nytt, og slå på igjen.') + '</p>') +
        (s.stopp.length ? '<section class="lapp"><h2>Dette har stoppet</h2><ul>' + V.betalingStopp(s.stopp) + '</ul></section>' : '') +
        '<section class="lapp"><h2>Slik kommer dere i gang</h2><ol class="nt-sjekk bet-steg">' + steg.map(function (x) {
          return '<li><svg viewBox="0 0 30 30" width="30" height="30" aria-hidden="true"><path d="M2 2h26v26H2z"/>' + (x[0] ? '<path class="nt-sting" d="M7 7l16 16M23 7 7 23"/>' : '') + '</svg><div><h3>' + x[1] + ' <span' + (x[0] ? '' : ' class="nt-mangler"') + '>' + (x[0] ? 'I orden' : x[0] === null ? 'Må avklares' : 'Ikke gjort') + '</span></h3>' + x[2] + '</div></li>';
        }).join('') + '</ol></section>' +
        '<section class="lapp"><h2>Slik går pengene</h2><p>Pengene reserveres når kunden bestiller, og trekkes noen minutter etter at pakken er merket som sendt. Avbestilles den før det, slippes de av seg selv. Avbestilles den etterpå, betales de tilbake. Noen banker slipper en reservasjon etter fem til sju dager. Derfor sier «I dag» fra når en betalt hamster begynner å bli gammel.</p>' +
          (s.aktiv ? '<p>Slår dere av, blir nye bestillinger prøvebestillinger igjen. De som alt er betalt, går som vanlig.</p>' + knapp('av', 'Slå av betaling') : '') + '</section></div>';
      rot.firstChild.onclick = function (e) { var b = e.target.closest('[data-bet]'); if (b) gjor(b); };
    }
    function gjor(b) {
      var hva = b.dataset.bet, tekst = b.textContent;
      var sporsmal = hva === 'paa' && s.miljo === 'drift' ? V.sporr({ tittel: 'Ta betalt med ekte penger?', tekst: 'Fra nå av betaler alle som bestiller med ekte penger, og dere må lage og sende det de har kjøpt. Dere kan slå av igjen når som helst.', ja: 'Ja, ta betalt', nei: 'Ikke ennå', utfor: function () { return V.api('betaling_paa', { bekreft: 'ekte penger' }); } })
        : hva === 'av' ? V.sporr({ tittel: 'Slå av betaling?', tekst: 'Nye bestillinger blir prøvebestillinger, og ingen betaler. Skal ingen bestille i mellomtiden, stenger dere butikken i stedet.', ja: 'Slå av', nei: 'La den stå på', utfor: function () { return V.api('betaling_av'); } })
        : (b.disabled = true, b.textContent = hva === 'koble' ? 'Kobler til …' : 'Slår på …', V.api(hva === 'koble' ? 'betaling_koble' : 'betaling_paa'));
      sporsmal.then(function (ny) {
        if (!ny || !rot.isConnected) return; s = ny; tegn(); rot.querySelector('h1').focus({ preventScroll: true });
        V.si(hva === 'koble' ? 'Koblet til Vipps' : hva === 'av' ? 'Betaling er slått av' : s.prove ? 'Slått på i testmiljøet' : 'Betaling er slått på');
      }, function (e) { b.disabled = false; b.textContent = tekst; V.siFeil(e); });
    }
    return V.api('betaling').then(function (r) {
      s = r; tegn();
    });
  };

  // ---------- «I dag» ----------
  V.betalingStopp = function (l) {
    var TEKST = { trekk: ['Vi fikk ikke trukket pengene for ', '. Vi prøver igjen av oss selv.'], slipp: ['Vi fikk ikke gitt tilbake pengene for ', '. Vi prøver igjen av oss selv.'], borte: ['Pengene for ', ' er borte. Ikke send den før dere har snakket med kjøperen.'], gammel: ['', ' er betalt for over fem dager siden, og banken kan slippe pengene. Send den så fort dere kan.'] };
    return l.map(function (x) { var t = TEKST[x.type]; return '<li class="rad"><p class="haster"><b>' + t[0] + esc(x.nr) + '</b>' + t[1] + '</p><a class="knapp knapp-liten" href="#ordre/' + encodeURIComponent(x.nr) + '">Se på den</a></li>'; }).join('');
  };

  // ---------- Bestillingen ----------
  /* Fyller ut avsnittet «Betaling» på en bestilling som er betalt. */
  V.betalingOrdre = function (el, id) {
    function tegn(b) {
      var trekk = b.jobber.filter(function (j) { return !j.ekstra && j.type === 'trekk'; })[0], slipp = b.jobber.filter(function (j) { return !j.ekstra && j.type === 'slipp'; })[0], feil = b.jobber.filter(function (j) { return j.feil; })[0], t = [];
      if (b.reservert) t.push(V.kr(b.sum) + ' reservert ' + V.tid(b.reservert) + '.');
      if (b.trukket) t.push('Trukket ' + V.tid(b.trukket) + '.');
      if (b.tilbake) t.push(b.bleTrukket ? 'Betalt tilbake ' + V.tid(b.tilbake) + '.' : 'Reservasjonen ble sluppet ' + V.tid(b.tilbake) + ', så kunden er ikke trukket for noe.');
      if (feil) t.push(''); else if (slipp) t.push('Pengene gis tilbake om noen minutter.'); else if (trekk) t.push('Pengene trekkes om noen minutter.');
      else if (b.betaling === 'betalt' && !b.trukket) t.push('Pengene trekkes når pakken er merket som sendt.');
      el.innerHTML = '<h3>Betaling' + (b.prove ? ' i testmiljøet' : '') + '</h3><p>' + t.filter(Boolean).join('<br>') + '</p>' +
        (b.betaling === 'betalt' && !b.trukket && b.dager >= 5 ? '<p class="feil">Reservasjonen er ' + b.dager + ' dager gammel. Noen banker slipper pengene etter fem til sju dager, så send den så fort dere kan.</p>' : '') +
        (feil ? '<p class="feil">' + (feil.type === 'trekk' ? 'Vi fikk ikke trukket pengene. ' : 'Vi fikk ikke gitt tilbake pengene. ') + esc(feil.feil.replace(/\.?$/, '.')) + ' Vi prøver igjen ' + V.tid(feil.neste) + '.</p>' : '') +
        '<div class="knapper">' + (feil ? '<button type="button" class="knapp knapp-liten" data-bet="igjen">Prøv igjen nå</button>' : '') + (b.kanTilbake && V.meg.rolle === 'eier' ? '<button type="button" class="knapp knapp-liten" data-bet="tilbake">Betal tilbake</button>' : '') + '</div>' +
        '<p class="hjelp">Hos Vipps heter den <span class="velgbar">' + esc(b.ref) + '</span></p>';
      el.onclick = function (e) {
        var k = e.target.closest('[data-bet]'); if (!k) return;
        if (k.dataset.bet === 'igjen') { k.disabled = true; V.api('betaling_igjen', { id: b.id }).then(function (ny) { tegn(ny); if (ny.jobber.some(function (j) { return j.feil; })) V.si('Det gikk ikke denne gangen heller.', { feil: true }); else V.si('Det gikk bra'); }, function (er) { k.disabled = false; V.siFeil(er); }); return; }
        V.sporr({ tittel: 'Betale tilbake ' + V.kr(b.sum) + '?', tekst: 'Kunden får hele summen tilbake i Vipps. Det kan ikke angres.', ja: 'Betal tilbake', nei: 'Avbryt', farlig: true, utfor: function () { return V.api('betaling_tilbake', { id: b.id }); } }).then(function (ny) { if (ny) { tegn(ny); V.si(ny.betaling === 'refundert' ? 'Pengene er betalt tilbake' : 'Pengene er på vei tilbake'); } });
      };
    }
    V.api('betaling_ordre', { id: id }).then(tegn, function (e) { el.innerHTML = '<p class="hjelp">Vi fikk ikke hentet betalingen. ' + esc(e.message || '') + '</p>'; });
  };
})();
