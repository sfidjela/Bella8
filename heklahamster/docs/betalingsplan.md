# Betaling med Vipps

**Status:** alt er bygget og prøvd mot en etterligning på egen maskin, men slått av. Ingenting er prøvd mot Vipps ennå, for det krever nøkler. Til en eier slår på i Verkstedet, er alle bestillinger prøvebestillinger, og ingenting av dette kalles.

Vi bruker Vipps MobilePay ePayment («Vipps på nett») direkte. Kasseløsningen Vipps Checkout legges ned 30. april 2027, så den bygger vi ikke på.

## Slik kommer dere i gang, i denne rekkefølgen

**Eieren** gjør det som ikke krever koding. **Drift** er den som har tilgang til koden, Supabase og Netlify. Start på 1 til 4 samtidig: det er der ventetiden ligger. Verkstedet viser hele tiden hva som gjenstår, under Nettsidene → Betaling.

1. **Firmaet (eieren).** Fyll inn navn, organisasjonsnummer, adresse, telefon og e-post i Verkstedet under Nettsidene → Firmaet.
2. **Vilkårene (eieren bestemmer, drift legger inn).** Verkstedet viser hva som mangler i vilkårene og på personvernsiden. Bestem hva som skal stå, la en som kan det lese over, og send teksten til drift. Drift skriver den inn i `vilkar.html` og `personvern.html`, tar bort `data-mangler` der teksten er ferdig, og publiserer. Så lenge et slikt merke står igjen, kan ekte betaling ikke slås på. Vipps ser på nettsiden før de godkjenner, så dette må være ferdig før avtalen kan bli det.
3. **Avtalen (eieren).** Bestill «Vipps på nett» hos Vipps. Godkjenningen kan ta noen dager. Står kodelåsen fortsatt på nettsiden, må Vipps få koden. Spør samtidig om dette:
   - «Vi trekker pengene først når hamsteren er sendt. Vi lover fem virkedager, og det er vanligvis en uke i kalenderen, men opptil to uker over jul og påske. Holder reservasjonen så lenge?» Banken kan slippe den før: Visa etter 5 til 7 dager, BankAxept etter 7, Mastercard etter 30. Alternativene er å hekle raskere, eller å trekke ved kjøp, og da må Vipps godkjenne det.
4. **E-post (eieren bestiller, drift kobler til).** Kunden må få kvitteringen med en gang, så e-postene må gå av seg selv. Det gjør vi med Resend (resend.com), en tjeneste som sender e-post fra nettsider. Eieren lager en konto der. Drift legger inn `heklahamster.no` som avsender hos Resend og de linjene Resend ber om der domenet er registrert. Når Resend sier at domenet er godkjent, vanligvis innen et døgn, legger drift inn `RESEND_API_KEY` og `EPOST_FRA` (`Heklahamster <hei@heklahamster.no>`) hos Supabase, under Edge Functions → Secrets. Det er i orden når steget «E-post» i Verkstedet er krysset av.
5. **Databasen og serveren (drift).** Hos Supabase, under SQL Editor: kjør `supabase/migrations/10_betaling.sql`, så `11_betalingsjobb.sql`, én gang hver. Legg så ut serverfunksjonen `api` på nytt med alle filene i `supabase/functions/api`, med `verify_jwt` av. Ellers når ikke beskjedene fra Vipps frem. Det gikk bra når Nettsidene → Betaling åpner seg i Verkstedet, og prøvebestillinger virker som før.
6. **Testnøklene (eieren, gjerne sammen med drift).** Hent dem i portalen til Vipps under «For utviklere». Legg dem inn hos Supabase, samme sted som i steg 4: `VIPPS_CLIENT_ID`, `VIPPS_CLIENT_SECRET`, `VIPPS_SUBSCRIPTION_KEY` og `VIPPS_MSN`. La `VIPPS_MILJO` stå tom, eller skriv `test`. Send aldri nøklene i chat eller e-post.
7. **Prøv i testmiljøet (eieren).** Verkstedet → Nettsidene → Betaling: «Koble til Vipps», så «Slå på i testmiljøet». Kjøp en hamster med testappen, merk den som sendt, vent til pengene er trukket, og trykk «Betal tilbake». Prøv også å avbryte. Slå av igjen.
8. **De ekte nøklene (eieren, gjerne sammen med drift).** Bytt ut alle fire hos Supabase, og legg inn `VIPPS_MILJO` med verdien `drift`. Trykk «Koble til Vipps». Vent så et kvarter: den faste jobben som trekker pengene, må ha meldt seg før dere får slå på. Steget «Koble til Vipps» viser når den gikk sist.
9. **Slå på (eieren).** Samme side. Dere må bekrefte at vilkårene er ferdige, og at det trekkes ekte penger fra nå av.
10. **Kjøp én hamster selv (eieren)** med ekte penger, merk den som sendt, vent til pengene er trukket, og trykk «Betal tilbake». Kodelåsen står fortsatt på, så ingen andre kan kjøpe ennå.
11. **Ta bort kodelåsen (drift).** Først når steg 10 gikk bra, og resten av listen «Før dere åpner» i README er gjort. Legg inn `HH_APEN` med verdien `ja` hos Netlify, og publiser på nytt. Nå kan alle bestille.

Slå av er alltid lov. Da blir nye bestillinger prøvebestillinger, og de som er betalt, går som vanlig så lenge nøklene ligger der.
Bytt ikke tilbake til testnøkler mens det finnes ekte bestillinger som ikke er sendt: da får vi verken trukket eller betalt tilbake.

## Slik går pengene

| Det som skjer | Pengene |
|---|---|
| Kunden godkjenner i Vipps | Reserveres. Bestillingen havner på «I dag», og kvitteringen sendes |
| Pakken merkes som sendt | Trekkes, noen minutter etterpå. Angres «Sendt» før det, trekkes ingenting |
| Bestillingen avbestilles før sending | Slippes. Etter det kan den ikke tas opp igjen |
| Eieren trykker «Betal tilbake» på en sendt bestilling | Hele summen betales tilbake |
| Kunden avbryter, eller bare går | Ingenting. Kladden ligger der, og bestillingen kan betales i et døgn. Etter sju dager slettes den |
| To forsøk godkjennes, eller en erstattet bestilling betales | Det som er for mye, slippes av seg selv |

Går noe galt, prøver vi igjen med lengre og lengre mellomrom, og det står øverst på «I dag» til det er i orden. Det gjør det også når ingen har prøvd: hvis den faste jobben stopper, nøklene blir borte, eller de er byttet til feil miljø.

En bestilling der pengene er gitt tilbake, kan verken pakkes eller sendes. En som aldri ble betalt, kan ikke tas opp igjen.

## Reglene i koden

- En bestilling er betalt bare når vår server har spurt Vipps og sett `AUTHORIZED`, NOK og hele summen (`hh.payment_seen`). At kunden kommer tilbake, beskjeden fra Vipps og jobben hvert tiende minutt er tre grunner til å spørre, aldri et bevis.
- Prisen kommer fra databasen.
- Hver handling har en fast `Idempotency-Key` (`<ref>-opprett`, `-trekk`, `-slipp`, `-tilbake`), så samme handling sendt to ganger blir én.
- Testnøkler gir bare `TEST-…`. `HH-…` betales bare med driftsnøkler. Passer ikke nøklene med det som er slått på, tar butikken ikke imot bestillingen.
- Nøklene ligger bare hos Supabase. Hemmeligheten for beskjedene får vi av Vipps når vi kobler til. Den ligger i `hh.payment_hook` og kommer aldri med i et svar.

## Det Vipps krever av nettsiden

Listen: vippsmobilepay.com/nb-NO/legal/krav-til-nettside. Slik står det til i `vilkar.html`:

| Krav | Status |
|---|---|
| Firmanavn, organisasjonsnummer, adresse, telefon, e-post | Fylles inn fra Verkstedet. Mangler nå |
| Levering, reklamasjon, konfliktløsning | Står der |
| Betaling: hvordan, og når pengene trekkes | Mangler. Merket i teksten |
| Merverdiavgift | Mangler. Merket i teksten |
| Angrerett | Står der, men angreskjemaet mangler |
| Retur: hvordan, og hvem som betaler | Mangler. Merket i teksten |

`personvern.html` må også si at Vipps behandler betalingen. Teksten bør leses av noen som kan det.
