# Heklahamster.no

Nettbutikk for heklede hamstere med egne ord på magen og en personlig QR-hilsen. Målet er en bedrift som gir arbeid til folk som har stått utenfor arbeidslivet.

Tre deler, samme selskap og samme hamstere:

- **Den varme nettsiden** (roten): et lappeteppe der én rød tråd syr sammen hamsteren, ordene og pakken.
- **Den frekke nettsiden** (`frekk/`): noen har sendt en hamster anonymt, og siden er etterforskningen. Det spøkes aldri med dem som lager hamsterne.
- **Verkstedet** (`verksted/`): der dere jobber. Ordre fra ny til sendt, meldinger, utskrift, hamstere, tekster og priser.

Slik går en bestilling: **gjør klar** (les ordene, og skriv ut arket) → **lages** (den som hekler, har alt på arket, og skanner merkelappen når hamsteren er ferdig) → **pakk** (den som pakker, sjekker det samme en gang til) → **send**. Stemmer noe ikke, stopper det der.

Ingen hamstere er helt like. De som er laget, fotograferes og legges inn under «Laget» i Verkstedet, og kan vises på nettsidene.

**Status:** Alt virker med prøvebestillinger. Betaling med Vipps er bygget og prøvd mot en etterligning, men slått av til Vipps er godkjent og koblet til. Prisen er 449 kr, alt inkludert.
Bildene av hamsterne er konseptbilder til de første ekte er heklet. `vilkar.html` og `personvern.html` er utkast. Det som ikke er bestemt ennå, har `data-mangler` i koden. Ta bort merket når teksten er ferdig.

**Før koden legges ut neste gang:** Versjonen på nett er `ff80991`, uten betaling. Alt etter den trenger `10_betaling.sql`, `11_betalingsjobb.sql` og den nye serverfunksjonen hos Supabase først, se `docs/betalingsplan.md`. Haster det med en liten rettelse, bygger du den på `ff80991`.

## Hvor ting er

| Fil | Hva |
|---|---|
| `index.html`, `js/app.js`, `css/style.css` | Den varme forsiden og bestillingen i tre steg |
| `hilsen.html`, `js/greeting.js` | Det mottakeren ser når QR-koden skannes. Nøkkelen står etter `#` |
| `adresse.html` | Der mottakeren skriver adressen selv, når avsenderen ikke har den |
| `bestilling.html` | Kjøperens egen side: se status, rette ord og adresse, avbestille |
| `frekk/` | Det samme på den frekke siden, med egne tekster og eget utseende |
| `js/hamstere.js` | Hamsterne som følger med. Nye legges inn i Verkstedet |
| `js/config.js`, `frekk/js/config.js` | Det som vises hvis lageret ikke svarer. Priser og tekster endres i Verkstedet |
| `js/store.js` | Det eneste stedet nettsidene snakker med lageret |
| `js/felles.js` | Legger inn det som er endret i Verkstedet |
| `verksted/` | Verkstedet |
| `verksted/lapp.html` | Det den som hekler ser når merkelappen skannes, uten innlogging |
| `supabase/` | Databasen og serverfunksjonen |
| `netlify/edge-functions/` | Porten (kodelås og veien inn til lageret) og innholdet fra Verkstedet |
| `docs/backend.md` | **Slik henger det sammen bak nettsidene**, og hvordan det kjøres og legges ut |
| `docs/betalingsplan.md` | Betaling med Vipps: hva eieren gjør, i rekkefølge |
| `docs/produksjon-og-brodering.md`, `docs/kostnadsoverslag.md` | Produksjon, brodering, CE-merking og kostnader |
| `products.json` | Produktfeed for søk og AI-assistenter |
| `poster/` | Poster til sosiale medier med tekster, og kilden de tegnes fra |
| `tools/bygg-versjon.sh` | Bygger en lagret versjon, klar til å legges ut |

Ren HTML, CSS og JavaScript. Ingen byggesteg og ingen rammeverk. Skriftene ligger i `assets/skrifter/`, så ingen andre får vite hvem som er innom.

## Kjøre og prøve lokalt

```
npm i --prefix tools && sh tools/lokal-pg.sh
node tools/lokal.mjs --port 4173
```

Nettsiden ligger på http://localhost:4173 (kode: `hamster`), og Verkstedet på http://localhost:4173/verksted/. Lenken «Første eier» som skrives ut, lager brukeren din.

| Prøve | Hva |
|---|---|
| `node tests/api.mjs <adresse> <kode>` | Reglene: pris, hvem som får se hva, hva som kan endres når |
| `node tests/betaling.mjs [port]` | Betalingen, på serveren, begge nettsidene og i Verkstedet, mot en etterligning av Vipps. Starter alt selv |
| `node tests/verksted.js <adresse> <kode>` | Verkstedet fra ny ordre til sendt pakke, på mobil og stor skjerm |
| `node tests/smoke.js <adresse>`, `node tests/smoke-frekk.js <adresse>` | Begge nettsidene, hele veien fra forsiden til hilsenen |
| `node tests/live-etter.mjs <adresse> <kode>` | Ser at en ny versjon virker på nett. Lager ingen bestillinger |

Koden er den som står etter `inviter=` i «Første eier»-lenken. Alle prøvene unntatt den siste lager bestillinger, så bruk dem bare på en testbase.

## Personvern

- Nøklene i lenkene er på 128 bit og kan ikke gjettes. De står etter `#`, så de havner ikke i logger.
- Hilsenen er privat. I Verkstedet ser dere bare at den finnes. En eier kan åpne den hvis mottakeren har tatt kontakt, og det blir loggført.
- Kjøperen må skrive for- og etternavn i steg 3. Det navnet ser bare eiere og medarbeidere i Verkstedet. I steg 2 får de vite at dere vet hvem de er. Mottakeren kan skrive til dere fra hilsensiden hvis de blir støtt eller krenket. Dere gir ikke navnet videre.
- Adresse og hilsen ligger hver for seg. Hilsensiden får aldri adresse, e-post eller navnet kjøperen bestilte med. Den viser bare det kjøperen selv har valgt å fortelle mottakeren.
- Den som hekler, ser ikke navn, adresse eller pris. Notater og grunnen til at noe står på vent, ser de, så ikke skriv navn eller adresse der.
- Personopplysninger slettes av seg selv etter fristen under «Nettsidene» i Verkstedet: navn, adresse, mobil, e-post, notater og meldinger. Hilsenen og ordene på magen har sin egen frist. Begge er ett år, regnet fra sending eller avbestilling, og nettsidene viser det som er valgt. Ordrenummer, dato, pris og steg blir stående.
- Kartverket får det kunden skriver i adressefeltet, for å foreslå adresser. Ellers går ingenting til andre.

## Før dere åpner

1. **Firma:** org.nr og kontaktopplysninger, under «Nettsidene» i Verkstedet. Da fylles de inn overalt.
2. **Betaling:** avtale med Vipps, og følg `docs/betalingsplan.md`. Slås på i Verkstedet når alt er på plass.
3. **CE-merking:** eierne har bestemt at hamsterne skal CE-merkes. Regn med test per modell (`docs/kostnadsoverslag.md`, del 5). Til det er gjort, står det «Pynt for voksne, ikke en leke» på nettsidene. Når merket er på plass, endres setningen i `index.html`, `vilkar.html`, `js/app.js` og `frekk/js/app.js`.
4. **Juridisk:** kjøpsvilkår, angrerett for personlige varer og personvernerklæring må leses av en som kan det. Godta også databehandleravtalene hos Supabase og Netlify.
5. **E-post og SMS:** Meldingene skrives ferdig i Verkstedet, og dere sender dem fra egen telefon og e-post. Skal de gå av seg selv, trengs en avsender (se `docs/backend.md`).
6. **Supabase Pro:** gratisversjonen settes på pause når den ikke brukes, og har ingen sikkerhetskopi.
7. **Ekte bilder** av hamsterne som faktisk er heklet.
8. **Åpne:** rydd bort prøvene under «Tall» i Verkstedet. Legg inn `HH_APEN` med verdien `ja` hos Netlify, og publiser på nytt. Da er kodelåsen borte, og søkemotorene slipper til. Tar dere den bort igjen og publiserer, er siden låst som før.
