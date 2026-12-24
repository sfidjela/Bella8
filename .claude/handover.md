# Overlevering: Heklahamster

Sist oppdatert 24. desember 2026. Repoet er åpent på GitHub. Koder, lenker med nøkler, navn og adresser skal derfor aldri stå her. Eieren har dem.

## Mål
Selge heklede hamstere med ord på magen og en privat hilsen bak en QR-kode, fra to nettsider med samme firma bak: en varm og en frekk.

## Status
**Ferdig, og på nett bak en kode** (versjon `ff80991`, https://heklahamster-demo.netlify.app):
- Begge nettsidene: bestilling i tre steg, og hilsen med tekst, lyd eller film.
- Verkstedet: ordre, ett ferdig ark per hamster, merkelapp som sjekkes to ganger, og alle priser og tekster.
- Oppskrifter på tolv typer. Ingen har heklet etter dem ennå.
- Sju poster til sosiale medier med tekster, i `heklahamster/poster/`.

**Halvveis:**
- Domenet heklahamster.no peker fortsatt til parkeringssiden hos Uniweb. Eieren gjør det første selv, se «Neste steg».
- Betaling med Vipps er bygget og prøvd mot en etterligning, men slått av. Det mangler org.nr., avtale og nøkler.
- `vilkar.html` og `personvern.html` er utkast.

**Ikke prøvd:** ekte skriver, skanning av en lapp på papir, oppskriftene, og Verkstedet på nett med innlogging.

## Beslutninger
- Ingen hamstere er helt like. Nettsidene sier aldri hvor mange slag det er. Bilder av ferdige hamstere legges inn i Verkstedet.
- Hamsterne hekles i Norge. Målet er jobb til folk som har stått utenfor arbeidslivet. Si aldri at noen er ansatt før det er sant, og lag aldri vitser om dem som hekler.
- 449 kr, alt inkludert. Prisen endres i Verkstedet.
- Kjøperen skriver alltid navnet sitt, men bare vi ser det. Mottakeren kan kontakte oss hvis de er støtt eller krenket. Vi gir ikke navnet videre.
- Gratis retur ved angring. Personopplysninger slettes etter ett år.
- Egen løsning på Netlify og Supabase, begge på gratisplan.
- Den varme siden er rolig, den frekke er frekk. De blandes ikke, heller ikke i sosiale medier.
- Hjemmelaget, litt skjevt og «pølsete». Ikke for pent, ikke 3D, og ikke tekst som høres ut som AI.
- Bildene er illustrasjoner til de første er heklet, og det skal stå på dem.
- Ferdige filer (poster, trykkfiler, ark) lagres også i eierens mappe HeklaHamster på PC-en. Ordre blir i Verkstedet, for der slettes navn og adresser av seg selv.
- Eieren vil ha korte svar på enkel norsk, få spørsmål og lavt forbruk. Ingen store runder med mange agenter uten et ja.

## Fallgruver
- Standardgrenen i repoet er en annen. Heklahamster ligger bare på `ccr-adedf2d3-ftmuko`.
- Ikke legg ut siste versjon av grenen som den er. Alt etter `ff80991` trenger `10_betaling.sql`, `11_betalingsjobb.sql` og ny serverfunksjon først. Små rettelser bygges på `ff80991`.
- `tests/api.mjs`, `verksted.js` og `smoke*.js` lager bestillinger. Kjør dem aldri mot nettsiden. `tests/live-etter.mjs` er trygg.
- Prøveordrene TEST-113 til TEST-118 skal bli liggende.
- `tests/verksted.js` stopper på hylla på stor skjerm, også i `ff80991` (sett 24. desember). Årsaken er ikke funnet.
- Netlify-verktøyet kan ikke legge til et domene. Uniweb og Netlify sine kontrollpaneler er sperret fra skyen.
- Opplastingskommandoen fra Netlify-verktøyet inneholder en hemmelig nøkkel og varer kort. Hent en ny hver gang, og ikke skriv den ut.
- Tråder i prosjektet når mappen HeklaHamster på PC-en. Vanlige skysamtaler gjør det ikke, fordi PC-en kjører Windows på ARM.
- Prosjektet må ha skymiljøet «Bella8 Heklahamster» valgt i innstillingene. Uten det er heklahamster-demo.netlify.app og opplasting til Netlify sperret.
- Synkes mappen med Drive, bør ikke git-kopien ligge i den. Filene i `.git` kan bli ødelagt.

## Neste steg
1. **Domenet.** Eieren legger til `heklahamster.no` hos Netlify, og setter dette hos Uniweb: A-post uten vertsnavn til `75.2.60.5` (i stedet for `104.37.39.71`), og CNAME `www` til `heklahamster-demo.netlify.app`. Når eieren skriver «ferdig»:
   - Se at adressene peker riktig.
   - Kjør `update hh.settings set value = to_jsonb('https://heklahamster.no'::text) where key = 'nettsted';`
   - Bygg med `URL=https://heklahamster.no sh tools/bygg-versjon.sh ff80991`, legg ut, og kjør `tests/live-etter.mjs`.
   - Si fra at koden og innloggingen må skrives inn på nytt på den nye adressen. Netlify lager sertifikatet selv.
2. **Finne to eller tre som kan prøvehekle.** Heftet med oppskrifter og tidsskjema er ferdig (`tools/provehekling/`, og på PC-en under «Prøvehekling»). Ta tiden på hver hamster. Pris og opplag bestemmes etter det.
3. **Venteliste på døra til begge nettsidene.** Eieren sa ja 24. desember. Den er bygget og prøvd lokalt i versjon `0122d28`, som er `ff80991` pluss ventelisten, uten betaling. Den er ikke lagt ut. Eieren må først ha sett den, og firmanavn og e-post må stå under Nettsidene → Firmaet, for folk må vite hvem som lagrer adressen. Slik legges den ut:
   - Kjør `12_venteliste.sql` og `13_ventelistejobb.sql` hos Supabase. De trenger ikke 10 og 11.
   - Legg ut serverfunksjonen `api` fra `0122d28`, med `verify_jwt` av.
   - Bygg med `URL=https://heklahamster.no sh tools/bygg-versjon.sh 0122d28` og legg ut. Fra da av er det den versjonen små rettelser bygges på, også når domenet kobles til.
   - Lenker i poster får et merke, for eksempel `heklahamster.no/frekk/?fra=post5-a`. Verkstedet viser antall per merke under «Tall».
4. **Ekte bilder** inn i Verkstedet og i postene.
5. **Firma, org.nr., Vipps-avtale, vilkår og personvern.** Så betalingen, etter `docs/betalingsplan.md`.
6. **Åpne** med `HH_APEN=ja` hos Netlify, først når eieren sier fra. Målet er rundt 20. januar, så folk rekker å bestille til 14. februar.

## Filer
- `heklahamster/README.md`: start her. Viser hvor alt ligger, og hvordan det kjøres lokalt.
- `heklahamster/docs/backend.md` og `docs/betalingsplan.md`: databasen, serverfunksjonen og betalingen.
- `heklahamster/index.html`, `frekk/`, `verksted/`, `supabase/`: de to nettsidene, Verkstedet og databasen.
- `heklahamster/tools/bygg-versjon.sh` og `tests/live-etter.mjs`: bygge en versjon, og se at den virker på nett.
- `heklahamster/poster/`: postene, tekstene og kilden de tegnes fra.

Start neste økt med: les .claude/handover.md
