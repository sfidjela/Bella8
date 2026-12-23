/* Hjelp: oppskriften fra ny bestilling til pakke i posten, og hva man gjør når noe ikke går etter planen.
   Endrer du en knapp eller en regel et annet sted, må teksten her følge med. */
'use strict';
(function () {
  var til = function (vei, tekst) { return '<a class="knapp knapp-liten" href="#' + vei + '">' + tekst + '</a>'; };

  /* [tittel, hva man gjør, lenke] */
  var RADER = [
    ['Gjør klar', 'Les ordene på magen. Ser noe ut som en skrivefeil, spør dere kjøperen først. Er alt riktig, skriver du ut arket. Der står det den som hekler trenger: bilde, ord, oppskrift og merkelapp med QR-kode. Gi arket videre sammen med lappen med ordene, hvis dere broderer den her. Fra nå av kan ikke kjøperen endre ordene.', til('idag', 'Gå til «I dag»')],
    ['Lages', 'Den som hekler, følger arket og knyter merkelappen rundt halsen. Så skannes koden med et vanlig mobilkamera, uten innlogging. Man svarer på to spørsmål: Hvilken ligner den på, og hva står det på magen? Stemmer det, går hamsteren videre av seg selv.', ''],
    ['Pakk', 'Skann merkelappen en gang til, og svar på de to spørsmålene. Legg hamsteren i esken, lim på adresselappen, og skriv av de fire sifrene på den. Stemmer noe ikke, sier siden stopp. Bytter to lapper plass, får noen en hilsen som var til en annen.', til('skann/pakke', 'Skann for å pakke')],
    ['Send', 'Lever pakken på posten. Har den sporingsnummer, skriver du det inn. Trykk «Sendt». Da ligger det en melding til kjøperen klar, som du sender fra telefonen eller e-posten din.', til('meldinger', 'Se meldingene')]
  ];
  var HEKLER = [
    ['Finn den som haster mest', 'Du får et ark for hver hamster. De samme hamsterne ligger under «I dag», og den øverste skal være ferdig først. Arket viser hvilken du skal lage, og hva som skal stå på magen.', til('idag', 'Gå til «I dag»')],
    ['Hekle, og sett på ordene', 'Følg oppskriften på arket. Hamsteren skal ligne på bildet, men ikke bli helt lik. Sy lappen med ordene midt på magen. Mangler du garn, eller lurer du på noe, åpner du bestillingen og skriver et notat til de andre.', ''],
    ['Knyt på merkelappen, og skann den', 'Klipp den ut av arket, og knyt den rundt halsen på hamsteren. Skann koden, og svar på to spørsmål. Da får du vite om alt stemmer.', til('skann', 'Skann merkelappen')],
    ['Lever hamsteren og arket', 'Gi begge deler til den som ga deg arket.', '']
  ];

  /* [spørsmål, svar, hvem det gjelder (tomt = alle)] */
  var GALT = [
    ['Det står stopp når jeg skanner', 'Da hører ikke hamsteren og merkelappen sammen. Har du flere hamstere foran deg, kan merkelappene være byttet om. Finn den som hører til, og skann på nytt. Står det feil på magen, må ordene sys på nytt.'],
    ['Jeg trykket feil', 'Trykk «Angre» i beskjeden som kommer opp. Er den borte, åpner du bestillingen og angrer der.'],
    ['Den som hekler, har ikke mobil', 'Da settes det et kryss nederst på arket. Den som tar imot hamsteren, skanner merkelappen og svarer på spørsmålene i stedet.', 'pakker'],
    ['Oppskriften stemmer ikke', 'Skriv nederst på arket hva som var galt, og hvilken omgang det gjaldt. Den som tar imot hamsteren, retter oppskriften under «I butikken». Oppskriftene er utkast til noen har heklet etter dem.'],
    ['Jeg har laget en uten bestilling', 'Ta bilde av den under «Laget». Da får den sitt eget nummer og står på hylla til noen vil ha den.'],
    ['Det ligger en eske i bunken som ikke står under «Send»', 'Den skal ikke sendes. Noe er endret etter at den ble pakket. Åpne bestillingen, så ser du hva som må gjøres.', 'pakker'],
    ['Det står at noe er endret, og at arket ikke gjelder', 'Da har noen byttet hamster eller ord etter at arket ble skrevet ut. Ta det tilbake, kast det, og skriv ut et nytt. Er det ordene som er endret på en hamster som alt er laget, må de sys på nytt.', 'pakker'],
    ['Vi vet ikke hvor pakken skal', 'Mottakeren kan skrive adressen selv. Under «I dag» ser dere hvem som mangler. Trykk «Spør om adressen», så «Se meldingen», og send den. Fristen begynner først når vi har adressen.', 'pakker'],
    ['Kjøperen vil endre noe', 'Med lenken i den første e-posten kan kjøperen rette ordene til arket er skrevet ut, og adressen til pakken er lukket. Er det for sent, åpner du bestillingen og retter det der. Da må dere skrive ut et nytt ark eller en ny adresselapp.', 'pakker'],
    ['Kjøperen vil avbestille', 'Åpne bestillingen og trykk «Avbestill». Ta tilbake arket. Er hamsteren alt laget, legger den seg på hylla med et nummer. Ta av merkelappen, og adresselappen hvis den er pakket. Ta gjerne et bilde av den under «Laget», så er den lett å kjenne igjen.', 'pakker'],
    ['Kjøperen angrer etter at pakken er sendt', 'På bestillingen står det om kjøperen har angrerett. Det har de når magen er tom, og når ordene er et av forslagene i butikken. Da har de 14 dager på seg fra pakken kom frem, og dere betaler returen. Når hamsteren er tilbake, åpner du bestillingen, angrer at den er sendt, og trykker «Avbestill». Da legger den seg på hylla. Betal tilbake hele beløpet og portoen når hamsteren er kommet, eller når kjøperen viser at den er sendt, det som skjer først. Meldingen som legges klar, er for vanlig avbestilling, så skriv heller noen ord selv.', 'pakker'],
    ['Arket eller en lapp ble borte', 'Åpne bestillingen og trykk «Se arket og lappene». Velg det du mangler, og skriv det ut en gang til. QR-koden er den samme som før.', 'pakker'],
    ['Det står at adresselappen ikke gjelder', 'Da har noen rettet navnet eller adressen etter at den ble skrevet ut. Kast den, skriv ut en ny, og pakk på nytt.', 'pakker'],
    ['Pakken kom i retur', 'Åpne bestillingen, angre at den er sendt, og rett adressen. Skriv ut en ny adresselapp, pakk den på nytt, og send den. Den får et nytt sporingsnummer.', 'pakker'],
    ['Vi rekker ikke fristen', 'Åpne bestillingen og endre fristen. Kjøperen ser den nye datoen på sin side, men får ingen melding. Skriv til dem, for det har vi lovet i vilkårene. Kommer det inn mer enn dere klarer, kan en eier stenge butikken en stund under «Nettsidene».', 'pakker'],
    ['Mottakeren er støtt eller krenket', 'Tar de kontakt fra hilsensiden, står det på bestillingen, sammen med det de skrev. Bare en eier kan åpne hilsenen. Er den ikke grei, tar eieren den bort, og QR-koden viser ingenting. Ta det opp med kjøperen på e-post. Navnet og e-posten står under «Kjøper og pris». Har mottakeren skrevet hvordan vi når dem, svarer vi dem også. Vi sier aldri hvem kjøperen er. Krever mottakeren å få vite det, tar en eier seg av det.', 'pakker'],
    ['Noen vil ha opplysningene sine slettet', 'Åpne bestillingen. «Slett hilsenen» tar bort tekst, lyd og video for godt. Er pakken sendt eller avbestilt, kan du trykke «Slett alt om den» nederst. Da forsvinner navn, adresse, e-post, ord, hilsen og meldinger. Ordrenummer, dato og beløp blir stående til regnskapet. Slett også SMS-ene og e-postene om bestillingen, der dere sendte dem fra.', 'eier'],
    ['Gamle SMS-er og e-poster', 'Verkstedet sletter av seg selv når tiden er ute, men det når ikke telefonen og e-posten dere sender fra. Gå gjennom dem to ganger i året, og slett det som er eldre enn det vi lover på personvernsiden.', 'pakker'],
    ['Kameraet vil ikke skanne', 'Skriv nummeret i feltet ved kameraet. Det står på merkelappen, øverst til venstre.'],
    ['Jeg har glemt passordet mitt', 'Si fra til en eier. Eieren lager en ny lenke til deg under «Folk», og der velger du et nytt passord.'],
    ['Noen har sluttet', 'Gå til «Folk» og trykk «Steng tilgangen». Da blir de logget ut med en gang.', 'eier']
  ];
  var HEMMELIG = [
    ['Hilsenen er privat.', 'Den er mellom den som sender og den som får. Vi åpner den ikke, heller ikke når vi har merkelappen i hånden.'],
    ['Arket sier ikke hvem den er til.', 'Slik skal det være. Den som hekler, trenger ikke vite det.'],
    ['Avsenderen kan være hemmelig.', 'Navnet til kjøperen står på bestillingen, men det er bare for oss. Ringer noen og spør hvem den er fra, svarer vi at vi ikke kan si det.'],
    ['Pakken skal ikke røpe noe.', 'Det skal ikke stå utenpå at det er en hamster inni.']
  ];

  V.side('hjelp', { tittel: 'Hjelp', tegn: function (rot) {
    var rolle = V.meg.rolle, hekler = rolle === 'hekler';
    var rader = hekler ? HEKLER : RADER.map(function (r) { return V.meg.epostGaarSelv ? [r[0], r[1].replace('Da ligger det en melding til kjøperen klar, som du sender fra telefonen eller e-posten din.', 'Da får kjøperen en e-post av seg selv.'), r[2]] : r; }), galt = GALT.filter(function (g) { return !g[2] || (g[2] === 'pakker' && !hekler) || g[2] === rolle; });
    rot.innerHTML = '<div class="side-hode"><div><h1>Slik gjør vi det</h1><p>' + (hekler ? 'Fra nøste til ferdig hamster.' : 'Fire steg fra ny bestilling til pakke i posten.') + ' Står du fast, finner du som regel svaret her.</p></div></div>' +
      '<div class="hj-to"><section class="lapp"><h2>De fire stegene</h2><ol class="hj-rader">' + rader.map(function (r) {
        return '<li><h3>' + r[0] + '</h3><p>' + r[1] + '</p>' + (r[2] ? '<p>' + r[2] + '</p>' : '') + '</li>';
      }).join('') + '</ol></section><div><section class="lapp"><h2>Når noe går galt</h2><div class="hj-galt">' + galt.map(function (g) {
        return '<details><summary>' + g[0] + '</summary><p>' + g[1] + '</p></details>';
      }).join('') + '</div></section>' + (hekler ? '' : '<section class="lapp"><h2>Det vi holder for oss selv</h2><ul class="hj-hemmelig">' + HEMMELIG.map(function (h) { return '<li><b>' + h[0] + '</b> ' + h[1] + '</li>'; }).join('') + '</ul></section>') + '</div></div>';
  } });
})();
