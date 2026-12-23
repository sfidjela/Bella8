# Heklahamster.no

Nettbutikk for heklede hamstere med egne ord på magen og en personlig QR-hilsen. Målet er en bedrift som gir arbeid til folk som har stått utenfor arbeidslivet.

To nettsider fra samme selskap, med de samme hamsterne:

- **Varm** (roten): et lappeteppe der én rød tråd syr sammen hamsteren, ordene og pakken.
- **Frekk** (`frekk/`): noen har sendt en hamster anonymt, og siden er etterforskningen. Det spøkes aldri med dem som lager hamsterne.

Hamsterne ligger i `js/hamstere.js`, og kommentaren øverst sier hvordan en ny legges inn. Tekstene ligger i hver sides `config.js`.
`vilkar.html` og `personvern.html` er utkast med markerte felt, og må kvalitetssikres før salg.

Ren HTML, CSS og JavaScript. Ingen byggesteg, ingen avhengigheter.

**Status: fungerende demo.** Hele bestillingsflyten virker, men ingenting sendes til en server.
Betaling er slått av. Bildene er AI-genererte konseptbilder. Prisene er besluttet: hamster 249 kr, brodering 79 kr, frakt 59 kr.

## Kjør lokalt

```
cd heklahamster
python3 -m http.server 4173
```

Åpne http://localhost:4173. Hilsensiden (`hilsen.html`) må åpnes via samme adresse, ikke som fil.

## Innhold

| Fil | Hva |
|---|---|
| `index.html` | Forside og bestilling i tre steg (velg, tilpass, send) |
| `hilsen.html` | Siden mottakeren ser når QR-koden skannes. `noindex`, nøkkelen ligger etter `#` |
| `adresse.html` | Siden mottakeren får på SMS når avsenderen ikke har adressen |
| `admin.html`, `js/admin.js` | Ordreoversikt med status, brodering, adresse og utskrift av QR-lapper |
| `js/lookup.js` | Adresseforslag og poststed fra Kartverkets åpne adresseregister |
| `docs/betalingsplan.md` | Plan for betaling (Vipps anbefalt), steg for steg |
| `css/style.css` | All stil. Farger og skrifter ligger som variabler øverst |
| `js/config.js` | Produkter, pris, grenser og flagg. **Start her for å endre tekst, pris eller hamstere** |
| `js/store.js` | Datalaget. Lagrer lokalt i dag, byttes mot Supabase senere |
| `js/app.js` | Forside og bestillingsflyt |
| `js/view3d.js` | 3D-visning av hamsteren i steg 2 (modeller i `assets/3d/`, laget med Meshy) |
| `js/greeting.js` | Hilsenvisningen (brukes både av `hilsen.html` og «se som mottaker») |
| `products.json` | Produktfeed for søk og AI-assistenter |
| `docs/supabase-schema.sql` | Forslag til tabeller og tilgangsregler |
| `docs/handoff/` | Opprinnelige overleveringsnotater |
| `tests/smoke.js` | Automatisk test av hele flyten på mobil og desktop |
| `tools/build-preview.py` | Pakker alt til én HTML-fil for deling |

## Test

```
npm i -D playwright
python3 -m http.server 4173 &
node tests/smoke.js
node tests/smoke-frekk.js
```

Testen sjekker blant annet at alle bilder lastes, at brodering stopper på 20 tegn, at ingenting
forsvinner når kunden går tilbake eller laster siden på nytt, og at hilsensiden aldri inneholder
adresse eller e-post.

## Adresse, pris og ordreflyt

- **Adresseforslag:** når kunden skriver gateadresse, hentes forslag fra Kartverket (`ws.geonorge.no`, gratis og uten nøkkel).
  Postnummer og sted fylles ut. Skriver kunden bare postnummer, hentes poststedet.
- **Har ikke adressen:** kunden velger «Spør mottakeren» og oppgir mobilnummer. Mottakeren får en SMS med lenke til
  `adresse.html#<nøkkel>` og skriver adressen selv. Siden røper verken avsender eller innhold. SMS-utsending er ikke koblet til ennå.
- **Oppslag på navn eller telefon:** finnes ikke som åpen tjeneste i Norge. 1881 og Gule Sider selger slike oppslag,
  men det krever avtale, koster per søk, og gir adresser til folk som ikke har bedt om det. «Spør mottakeren» løser det samme uten det.
- **Pris og fakta:** `priceNok`, `embroideryPriceNok`, `shippingNok`, `sizeCm` og `shipWithinDays` i `js/config.js`. Brodering er valgfritt.
- **Ordreoversikt:** `admin.html` viser alle ordre med status (venter på adresse → ny → brodert → sendt). I demoen leses de fra nettleseren.
- **QR-lapp per ordre:** «Skriv ut QR-lapp» gir en lapp til hamsteren og en pakkseddel med samme ordrenummer.
  Skanner du lappen i søkefeltet i ordreoversikten (QR-leser eller mobil), kommer riktig ordre opp.

## Slik er personvernet tenkt

- Hver hilsen får en tilfeldig nøkkel på 128 bit. Lenken er `hilsen.html#<nøkkel>`.
- Hilsen og leveringsadresse lagres hver for seg. Hilsensiden får aldri adressen eller kjøperens e-post.
- Velger avsender å være hemmelig, lagres ikke navnet på hilsenen i det hele tatt.
- Mottakeren kan melde fra om en hilsen. I demoen registreres det bare lokalt.
- En lenke som ikke kan gjettes er likevel en nøkkel: den som har lenken, kommer inn. Vurder PIN for sensitive hilsener.

## Før butikken kan åpne

Dette mangler, i anbefalt rekkefølge:

1. **Godkjente produktbilder og pris.** Bytt bildene i `assets/` og sett `priceNok` og `priceIsPlaceholder` i `js/config.js`.
2. **Supabase.** Opprett prosjekt, kjør `docs/supabase-schema.sql`, og bytt innmaten i `js/store.js`
   (`createOrder`, `getGreeting`, `reportGreeting`) mot kall til serverfunksjoner. Lyd og video lastes opp
   til en privat bøtte med signerte lenker. Broderingsgrensen på 20 tegn må også håndheves på serveren.
3. **Betaling (Vipps eller Stripe).** Krever avtale og nøkler. Flyten skal være: ordrekladd på server → betaling hos
   leverandør → webhook setter ordren til betalt. Sett først da `paymentEnabled: true`. Koblingspunktet er `pay()` i `js/app.js`.
4. **Frakt.** Avtale med fraktleverandør og sporingsnummer (Bring/Posten). Fraktprisen (59 kr) er satt.
5. **Administrasjon.** En enkel side over ordre med status (betalt → brodert → sendt), broderingstekst og utskrift av QR-etikett.
   Tabellen `orders` har allerede statusfeltet.
6. **API for AI-assistenter.** `products.json` er første byggekloss. Neste er et endepunkt som tar imot en ordrekladd
   og svarer med en betalingslenke kunden selv må bekrefte.
7. **Juridisk.** Firmaopplysninger, kjøpsvilkår, angrerett for personaliserte varer, og personvernerklæring.

Nøkler som trengs (ingen finnes i koden): Supabase URL og nøkler, Vipps eller Stripe-nøkler, fraktleverandørens API-nøkkel.

## Publisering

Demoen ligger på Netlify (prosjektet `heklahamster-demo`) bak en kode.

- `netlify.toml` kjører `tools/build-site.sh`, som lager `dist/` med bare det som skal ut.
- `netlify/edge-functions/kode.js` stopper alle forespørsler uten gyldig kode, også bilder, skript og 3D-modeller.
- Koden ligger som miljøvariabelen `HH_KODE` hos Netlify, ikke i koden. Bytt den der for å stenge ute alle som har den gamle.
  Mangler variabelen, slipper ingen inn.
- Hele demoen er merket `noindex`.

Kodelåsen er for å dele en forhåndsvisning med noen få. Den erstatter ikke innlogging på ordreoversikten når ekte ordre kommer.
Fjern kodelåsen (slett edge-funksjonen) først når pris, bilder, backend og betaling er på plass.
