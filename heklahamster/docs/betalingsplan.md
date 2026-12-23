# Betaling med Vipps

**Status:** alt er bygget og prøvd mot en etterligning på egen maskin, men slått av. Ingenting er prøvd mot Vipps ennå, for det krever nøkler. Til en eier slår på i Verkstedet, er alle bestillinger prøvebestillinger, og ingenting av dette kalles.

Vi bruker Vipps MobilePay ePayment («Vipps på nett») direkte. Kasseløsningen Vipps Checkout legges ned 30. april 2027, så den bygger vi ikke på.

## Dette gjør eieren, i denne rekkefølgen

1. **Firmaet.** Fyll inn navn, organisasjonsnummer, adresse, telefon og e-post i Verkstedet under Nettsidene → Firmaet.
2. **Vilkårene.** Skriv ferdig det som er merket i `vilkar.html` og `personvern.html` (se listen nederst). Vipps ser på nettsiden før de godkjenner.
3. **Avtalen.** Bestill «Vipps på nett» hos Vipps. Godkjenningen kan ta noen dager. Står kodelåsen fortsatt på nettsiden, må Vipps få koden. Spør samtidig om dette:
   - Vi trekker først når hamsteren er sendt, og det kan ta opptil åtte virkedager. Banken kan slippe reservasjonen før det: Visa etter 5 til 7 dager, BankAxept etter 7, Mastercard etter 30. Hva anbefaler de? Alternativene er å hekle raskere, eller å trekke ved kjøp, og da må de godkjenne det.
4. **Databasen og serveren.** Kjør `07_betaling.sql` og `08_betalingsjobb.sql`, og legg ut serverfunksjonen `api` på nytt med alle filene i mappen. Den må tåle kall uten innlogging hos Supabase (`verify_jwt` av), ellers når ikke beskjedene fra Vipps frem.
5. **Testnøklene.** Hent dem i portalen til Vipps under «For utviklere». Legg dem inn hos Supabase under Edge Functions → Secrets: `VIPPS_CLIENT_ID`, `VIPPS_CLIENT_SECRET`, `VIPPS_SUBSCRIPTION_KEY` og `VIPPS_MSN`. La `VIPPS_MILJO` stå tom, eller skriv `test`. Send aldri nøklene i chat eller e-post.
6. **Prøv i testmiljøet.** Verkstedet → Nettsidene → Betaling: «Koble til Vipps», så «Slå på i testmiljøet». Kjøp en hamster med testappen, merk den som sendt, vent til pengene er trukket, og trykk «Betal tilbake». Prøv også å avbryte. Slå av igjen.
7. **De ekte nøklene.** Bytt ut alle fire hos Supabase, og legg inn `VIPPS_MILJO` med verdien `drift`. Trykk «Koble til på nytt».
8. **E-post.** Kvitteringen må gå av seg selv (`RESEND_API_KEY` og `EPOST_FRA`). Ellers får dere ikke slått på.
9. **Slå på.** Samme side. Dere må bekrefte at det trekkes ekte penger fra nå av.
10. **Kjøp én hamster selv** med ekte penger, merk den som sendt, og betal den tilbake.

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

Går noe galt, prøver vi igjen med lengre og lengre mellomrom, og det står øverst på «I dag» til det er i orden.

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
