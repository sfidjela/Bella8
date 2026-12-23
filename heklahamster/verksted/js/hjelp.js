/* Hjelp: oppskriften fra ny bestilling til pakke i posten, og hva man gjør når noe ikke går etter planen.
   Endrer du en knapp eller en regel et annet sted, må teksten her følge med. */
'use strict';
(function () {
  var til = function (vei, tekst) { return '<a class="knapp knapp-liten" href="#' + vei + '">' + tekst + '</a>'; };

  /* [tittel, hva man gjør, lenke] */
  var RADER = [
    ['Sjekk ordene', 'Les dem høyt. Ser noe ut som en skrivefeil, spør dere kjøperen før noen begynner å sy. Er alt greit, trykker du «Ordene er greie».', til('idag', 'Gå til «I dag»')],
    ['Hekle hamsteren', 'Se på bildet og lag en som ligner. Den skal ikke bli helt lik. Skriv gjerne ut verkstedlappen og la den ligge sammen med hamsteren, så er det ingen tvil om hvem som er hvem. Trykk «Ferdig heklet».', ''],
    ['Sy ordene', 'Skriv ut broderilisten, eller trykk «Kopier ordene» og lim dem inn på maskinen. Store og små bokstaver skal være akkurat slik kjøperen skrev dem. Når du har trykket «Ferdig brodert», kan ikke kjøperen endre ordene lenger.', ''],
    ['Pakk den', 'Skriv ut hamsterlappen og adresselappen. Heng hamsterlappen rundt halsen, og skann koden på den. Da ser du om riktig hamster går til riktig person. Bytter to lapper plass, får noen en hilsen som var til en annen.', til('skann', 'Skann for å pakke')],
    ['Send den', 'Lever pakken på posten. Har den sporingsnummer, skriver du det inn. Trykk «Sendt». Da ligger det en melding til kjøperen klar, som du sender fra telefonen eller e-posten din.', til('meldinger', 'Se meldingene')]
  ];
  var HEKLER = [
    ['Finn den som haster mest', 'Under «I dag» ligger de som skal hekles. Den øverste skal være ferdig først. Du ser hvilken hamster det er, og hva som skal stå på magen.', til('idag', 'Gå til «I dag»')],
    ['Hekle hamsteren', 'Se på bildet og lag en som ligner. Den skal ikke bli helt lik. Mangler du garn, eller lurer du på noe, åpner du bestillingen og skriver et notat til de andre.', ''],
    ['Si fra at den er ferdig', 'Trykk «Ferdig heklet». Da vet de andre at de kan begynne på ordene. Legg verkstedlappen sammen med hamsteren hvis dere bruker dem.', ''],
    ['Ta et bilde', 'Har du laget en uten at noen har bestilt den, tar du bilde av den. Da får den sitt eget nummer og står på hylla til noen vil ha den.', til('laget', 'Gå til «Laget»')]
  ];

  /* [spørsmål, svar, hvem det gjelder (tomt = alle)] */
  var GALT = [
    ['Jeg trykket feil', 'Trykk «Angre» nederst på skjermen. Er den borte, åpner du bestillingen og angrer der.'],
    ['Vi vet ikke hvor pakken skal', 'Mottakeren kan skrive adressen selv. Under «I dag» ser dere hvem som mangler. Trykk «Spør om adressen», så «Se meldingen», og send den. Fristen begynner først når vi har adressen.', 'pakker'],
    ['Kjøperen vil endre noe', 'Kjøperen kan rette ordene og adressen selv, med lenken i den første e-posten. Er det for sent, åpner du bestillingen og retter det der.', 'pakker'],
    ['Kjøperen vil avbestille', 'Åpne bestillingen og trykk «Avbestill». Er hamsteren alt heklet, legger den seg på hylla med et nummer. Er den pakket, tar du av lappene. Ta gjerne et bilde av den under «Laget», så er den lett å kjenne igjen.', 'pakker'],
    ['Kjøperen angrer etter at pakken er sendt', 'På bestillingen står det om kjøperen har angrerett. Det har de når magen er tom, og når ordene er et av forslagene i butikken. Da har de 14 dager på seg fra pakken kom frem, og dere betaler returen. Når hamsteren er tilbake, åpner du bestillingen, angrer at den er sendt, og trykker «Avbestill». Da legger den seg på hylla. Betal tilbake hele beløpet og portoen når hamsteren er kommet, eller når kjøperen viser at den er sendt, det som skjer først. Meldingen som legges klar, er for vanlig avbestilling, så skriv heller noen ord selv.', 'pakker'],
    ['En lapp ble borte eller ødelagt', 'Åpne bestillingen og trykk «Skriv ut lappene» en gang til. QR-koden er den samme som før.', 'pakker'],
    ['Det står at lappene må skrives ut på nytt', 'Da har noen rettet navnet, adressen eller ordene etter at lappene kom ut av skriveren. Kast de gamle, og skriv ut nye før du pakker.', 'pakker'],
    ['Pakken kom i retur', 'Åpne bestillingen, angre at den er sendt, og rett adressen. Skriv ut en ny adresselapp, og send den en gang til.', 'pakker'],
    ['Vi rekker ikke fristen', 'Åpne bestillingen og endre fristen. Kjøperen ser den nye datoen på sin side, men får ingen melding. Skriv til dem, for det har vi lovet i vilkårene. Kommer det inn mer enn dere klarer, kan en eier stenge butikken en stund under «Nettsidene».', 'pakker'],
    ['Mottakeren er støtt eller krenket', 'Tar de kontakt fra hilsensiden, står det på bestillingen, sammen med det de skrev. Bare en eier kan åpne hilsenen. Er den ikke grei, tar eieren den bort, og QR-koden viser ingenting. Ta det opp med kjøperen på e-post. Navnet og e-posten står under «Kjøper og pris». Har mottakeren skrevet hvordan vi når dem, svarer vi dem også. Vi sier aldri hvem kjøperen er. Krever mottakeren å få vite det, tar en eier seg av det.', 'pakker'],
    ['Noen vil ha opplysningene sine slettet', 'Åpne bestillingen. «Slett hilsenen» tar bort tekst, lyd og video for godt. Er pakken sendt eller avbestilt, kan du trykke «Slett alt om den» nederst. Da forsvinner navn, adresse, e-post, ord, hilsen og meldinger. Ordrenummer, dato og beløp blir stående til regnskapet. Slett også SMS-ene og e-postene om bestillingen, der dere sendte dem fra.', 'eier'],
    ['Gamle SMS-er og e-poster', 'Verkstedet sletter av seg selv når tiden er ute, men det når ikke telefonen og e-posten dere sender fra. Gå gjennom dem to ganger i året, og slett det som er eldre enn det vi lover på personvernsiden.', 'pakker'],
    ['Kameraet vil ikke skanne', 'Skriv bestillingsnummeret i feltet under kameraet. Det står på verkstedlappen.'],
    ['Jeg har glemt passordet mitt', 'Si fra til en eier. Eieren lager en ny lenke til deg under «Folk», og der velger du et nytt passord.'],
    ['Noen har sluttet', 'Gå til «Folk» og trykk «Steng tilgangen». Da blir de logget ut med en gang.', 'eier']
  ];
  var HEMMELIG = [
    ['Hilsenen er privat.', 'Den er mellom den som sender og den som får. Vi leser den ikke.'],
    ['Avsenderen kan være hemmelig.', 'Navnet til kjøperen står på bestillingen, men det er bare for oss. Ringer noen og spør hvem den er fra, svarer vi at vi ikke kan si det.'],
    ['Pakken skal ikke røpe noe.', 'Det skal ikke stå utenpå at det er en hamster inni.']
  ];

  V.side('hjelp', { tittel: 'Hjelp', tegn: function (rot) {
    var rolle = V.meg.rolle, hekler = rolle === 'hekler';
    var rader = hekler ? HEKLER : RADER.map(function (r) { return V.meg.epostGaarSelv ? [r[0], r[1].replace('Da ligger det en melding til kjøperen klar, som du sender fra telefonen eller e-posten din.', 'Da får kjøperen en e-post av seg selv.'), r[2]] : r; }), galt = GALT.filter(function (g) { return !g[2] || (g[2] === 'pakker' && !hekler) || g[2] === rolle; });
    rot.innerHTML = '<div class="side-hode"><div><h1>Slik gjør vi det</h1><p>' + (hekler ? 'Fra nøste til ferdig hamster.' : 'Fra ny bestilling til pakke i posten.') + ' Står du fast, finner du som regel svaret her.</p></div></div>' +
      '<div class="hj-to"><section class="lapp"><h2>Oppskriften</h2><ol class="hj-rader">' + rader.map(function (r) {
        return '<li><h3>' + r[0] + '</h3><p>' + r[1] + '</p>' + (r[2] ? '<p>' + r[2] + '</p>' : '') + '</li>';
      }).join('') + '</ol></section><div><section class="lapp"><h2>Når noe går galt</h2><div class="hj-galt">' + galt.map(function (g) {
        return '<details><summary>' + g[0] + '</summary><p>' + g[1] + '</p></details>';
      }).join('') + '</div></section>' + (hekler ? '' : '<section class="lapp"><h2>Det vi holder for oss selv</h2><ul class="hj-hemmelig">' + HEMMELIG.map(function (h) { return '<li><b>' + h[0] + '</b> ' + h[1] + '</li>'; }).join('') + '</ul></section>') + '</div></div>';
  } });
})();
