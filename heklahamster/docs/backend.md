# Bak nettsidene: ordre, hilsener og innhold

Begge nettsidene og verkstedet snakker bare med `/api/…` på sitt eget nettsted.

```
nettleser ──► Netlify (netlify/edge-functions/port.js: kodelås, opphav, økt) ──► Supabase (supabase/functions/api) ──► Postgres (skjemaet hh)
     └──────── lyd og video rett til fillageret med en engangslenke ────────────────────────────────────────────────► bøtta «hilsener» (privat)
```

* **Reglene ligger i databasen** (`supabase/migrations`): pris, hva som kan endres når, hvem som får se hva. Serverfunksjonen er tynn. En ny handling i verkstedet er en ny `when` i `hh.admin()`, ikke mer.
* **Ingenting er åpent.** Skjemaet `hh` vises ikke i Supabase sitt REST-grensesnitt, alle tabeller har radsikring uten åpninger, og serverfunksjonen svarer bare den som kjenner hemmeligheten `HH_DOR` (ligger hos Netlify, kontrollsummen i `hh.settings`).
* **Nøkler i lenker** (hilsen, adresse, min bestilling) er 128 bit, står etter `#` og sendes i kroppen, så de ikke havner i logger.
* **Hilsener er private.** Verkstedet ser bare at den finnes. Innholdet kan åpnes når mottakeren har meldt fra, bare av en eier, og det loggføres.
* **Betaling er av.** Da blir alt prøvebestillinger (`TEST-101`), merket overalt. En eier slår den på under Nettsidene → Betaling når Vipps er koblet til (`docs/betalingsplan.md`).

## Kjøre lokalt

```
npm i --prefix tools && sh tools/lokal-pg.sh
node tools/lokal.mjs --port 4173        # nettsiden på 4173 (kode: hamster), Supabase-etterligning på 5173, egen database hh_4173
node tests/api.mjs http://localhost:4173 <kode fra «Første eier»>
```
Lenken «Første eier» lager brukeren din. `--behold` beholder databasen fra sist. `--epost` later som en e-postavsender er koblet til (se `http://localhost:5173/_post`).

## Det nettsidene bruker (gjennom `HH.store`, js/store.js)

| Kall | Inn | Ut |
|---|---|---|
| `GET innhold?side=varm\|frekk` | | priser, levering, butikk, firma, forslag, tekster, hamstere, laget |
| `POST opplasting` | `type` lyd/video, `mime`, `storrelse` | `id`, `url` (PUT filen dit), `mime` |
| `POST bestilling` | `klientRef, forrigeRef[], side, hamster, brodering, visteSum, kjoper, epost, hilsen{type,tekst,opplasting,visAvsender,avsender}, mottaker{modus har/spor,navn,mobil,adresse,postnr,sted}` | kvittering med nøkler |
| `POST hilsen`, `hilsen/meld` | `nokkel`, `grunn` | hilsenen, `medieUrl` virker i to timer |
| `POST venteliste`, `venteliste/bort` | `epost, side, fra` (merket fra `?fra=` i lenken: små bokstaver, tall og bindestrek) | `ok`. Åpent uten kode. Svaret røper ikke om adressen sto der fra før |
| `POST adresse`, `adresse/lagre` | `nokkel, adresse, postnr, sted` | `fornavn, ferdig` |
| `POST hilsen` med koden fra en merkelapp | `nokkel` = 38 tegn + `.lapp` | `lapp`: det den som hekler trenger (se «Merkelappen»). Er pakken lukket, kommer hilsenen i stedet |
| `POST min/endre` med koden fra en merkelapp | `nokkel`, `lapp`: `{svar: {hamster, ord}}` / `{angre: true}` / `{gave: postnummer}` | `lapp`, eller nøkkelen til hilsenen når postnummeret er det pakken ble sendt til |
| `POST min`, `min/endre` | `nokkel` + `brodering` / `navn,adresse,postnr,sted,ventet` / `avbestill: true` | bestillingen slik kjøperen ser den. `egneOrd: true` = kjøperen fant på ordene selv, og har ikke angrerett. `slettet`, `ordSlettet` og `hilsenSlettet` sier hva som er borte |

`forrigeRef` er referansene til tidligere forsøk på den samme bestillingen. Kom et av dem frem likevel (svaret ble borte på veien), tar den rettede plassen, så det blir én hamster. Er noen alt i gang med den første, er det den som gjelder, og svaret har `forste: true`. `ventet: true` betyr at kjøperen trodde mottakeren ikke hadde svart. Har mottakeren svart i mellomtiden, blir svaret `besvart`, så ingen skriver over adressen uten å vite det.

Feil: `{"feil": {"kode", "melding", "felt"}}`. Meldingen er skrevet for den som leser den. Koder å kjenne: `pris_endret` (409, `felt` = ny sum), `stengt` (409), `for_sent` (409), `lenke` (404), `opplasting`, `mangler`, `for_mange` (429), `kode` (401: kodelåsen), `besvart`, `endret` (noen andre endret den imens), `opptatt` (hamsteren på hylla er brukt), `emoji` (den kan ikke broderes).

Døra (kodelåsen) svarer 200 på vanlige sider, så lenken får bilde og tekst når noen deler den. API-et svarer 401 uten kode.

## Det verkstedet bruker: `POST verksted/<handling>`

Roller: **eier** (alt), **verksted** (ordre, hamstere, meldinger), **hekler** (bare det som skal lages, uten navn, adresse, e-post og pris). Den som hekler, trenger ikke være bruker: arket og merkelappen er nok.

**Kjøperen.** `kjoper` er for- og etternavnet til den som bestilte. Det er påkrevd, og ligger i `orders.buyer_name`. Bare eier og verksted får det. Det er ikke med i kvitteringen, på kjøperens egen side, i meldingene, på lappene eller i eksporten. `hilsen.avsender` er noe annet: det kjøperen selv har valgt å fortelle mottakeren. Bestillinger fra før 23. desember 2026 har tomt navn.

| Handling | Inn | Ut |
|---|---|---|
| `idag` | | `ordrer` (alle åpne, sortert på frist), `hylla`, `meldinger` (klare), `meldt`, `stoppet` (avbestilt de siste to dagene, med nummeret på hylla), `butikk`, `sendtUka`, `nyeUka`, `idag`, `erVirkedag` |
| `ordrer` | `filter` aktive/alle/vent/adresse/sjekk/hekle/pakke/sende/sendt/avbestilt, `sok, fra, antall` | `antall, ordrer` |
| `ordre` | `id` (id eller nummer) | alt om én |
| `steg`, `sende` | `ids[], steg: 'sende', rev{id: tall}`, `sporing` (alle) eller `sporinger{id: nummer}` | `ordrer`, `varslet` (kjøpere som alt har fått beskjed), `sammeSpor` (andre pakker med samme nummer) |
| `steg`, `pakke` | én `ids`, `rev`, `lapp` (det som ble skannet, eller nummeret), `svar{hamster, ord}`, og `adresselapp` (kontrolltallet på adresselappen, `kontroll` fra `lapper`) eller `postnr` (når Posten skriver ut lappen). Skal flere til det samme postnummeret, trengs `navn` på lappen også, så mye som skiller dem | `ordrer`. Feil: `feil_lapp`, `stemmer_ikke`, `feil_adresselapp`, `mangler_adresse`, `rekkefolge` (også når en annen alt har pakket den) |
| `steg` med `angre` | `ids[], steg` sjekk/hekle/pakke/sende | `ordrer`. Bare det siste som er gjort, kan angres. `sjekk` og `hekle` kan ikke settes for hånd. De kommer av utskriften og av merkelappen |
| `lapp` | `id` (id eller nummer), `pakke` når den skal pakkes | `id, steg, rev, lapp` |
| `lapp_svar` | `id, svar{hamster, ord}`, `pakke`, eller `angre` | `stemmer, galt` (hamster/ord), `lapp` |
| `ordre_endre` | `id` + `mottaker, mobil, kjoper, epost, adresse+postnr+sted, brodering, hamster, frist, sporing, tildelt, vent` (tom = ikke på vent) | ordren |
| `avbestill` | `id, grunn` eller `angre` | ordren |
| `ordre_slett` | `id, hva` hilsen (når som helst) / alt (bare sendt eller avbestilt) | ordren og `slettFiler`. Bare eier, og kan ikke angres |
| `notat` | `id, tekst` | ordren |
| `lapper` | `ids[]`. Etter utskrift: `skrevetUt: 'ark'` med `koder{id: kode}`, eller `skrevetUt: 'adresse'` med `rev{id: tall}` | `lapper` med adresse, `lappLenke` (til QR), `kode`, `ferdigSenest` og `oppskrift`, `endret` (numrene som ble endret mens man skrev ut, og må skrives ut på nytt) og `dobbelt` (numrene som alt hadde et ark på papir). Uten `skrevetUt` merkes ingenting |
| `finn` | `tekst` (skannet QR, lenke eller nummer, også «test 107») | `id, nr, steg, treff` lapp/lenke/nummer, og `gammel` når merkelappen ikke gjelder lenger |
| `meldinger`, `melding` | `status` / `id, status` klar/sendt/droppet | |
| `melding_ny` | `id, type` bekreftelse/spor_adresse/purring_adresse/sendt/avbestilt | meldingen, klar til å sendes |
| `maler`, `mal_lagre` | `type, side, emne, tekst` | `maler` med `originalEmne` og `originalTekst`. En ny mal gjelder også det som ligger klart. Felter: `{{mottaker}} {{fornavn}} {{ordre}} {{hamster}} {{ord}} {{sum}} {{sendes}} {{sporing}} {{adresselenke}} {{bestillingslenke}}` |
| `hamstere`, `hamster_lagre`, `hamster_rekkefolge`, `hamster_slett` | `id` (tom = ny), `navn, bildePath, utklippPath, mage{x,y,w} (prosent), bred, farge, tekster{varm{line},frekk{line,mark,alibi}}, oppskrift, aktiv` / `ids[]` / `id` | `hamstere` |
| `laget`, `laget_lagre`, `laget_slett` | `id` (tom = ny), `hamster, navn, lagetAv, notat, bildePath, publisert, ordre` (id, eller tom = tilbake på hylla, og da må bestillingen hekles igjen) | `laget`. Den som hekler, kan bare slette sine egne fra i dag |
| `bilde` | `mime` | `path, url` (PUT), `bilde` |
| `innstillinger`, `innstilling_lagre` | `nokkel, verdi`: priser, levering, butikk, firma, forslag_varm, forslag_frekk, storrelse_cm, lagring | |
| `tekster`, `tekst_lagre` | `side, tekster{nøkkel: tekst, eller null = originalen}` | |
| `folk`, `inviter`, `folk_endre` | `navn, rolle` eller `bruker` (nytt passord) / `id, rolle, aktiv, navn, slettInvitasjon` | `lenke` virker én gang, i sju dager |
| `venteliste` | `slett[]` (e-postadresser), eller ingenting | `venteliste` med `epost, side, fra, dato`. Bare eier. Går til `hh.a_venteliste`, ikke `hh.admin` |
| `tall`, `eksport`, `rydd_prove` | `prove` true/false, `fra, til` | |
| `hilsen_vis`, `hilsen_skjul` | `id` / `id, skjul`, `tilbake: true` (angre: den er fortsatt meldt) | bare meldte hilsener, bare eier |

En ordre har `adresseMeldingKlar` (meldingen som spør om adressen er skrevet, men ikke sendt) og `adresseSpurt` (når den sist ble sendt), `notat` (det nyeste), `arkGammelt` og `adresselappGammel` (skrevet ut, men endret etterpå), `lappFeil` (når det sist ikke stemte), `erHeklet` og `paaHylla` (nummeret til hamsteren som ble heklet til ordren, når ordren er avbestilt eller hamsteren er byttet). Meldinger som ligger klare, skrives om når ordren endres.

**To som jobber samtidig.** `rev` er stempelet på ordren. Det øker når hamsteren, ordene eller adressen endres. Sender siden med `rev` og noe er endret imens, blir svaret `endret`. Den som hekler, stoppes ikke av en ny adresse, for det er merkelappen som sier om arket fortsatt gjelder.

**Arket og merkelappen.** Det er ett ark per hamster, og på det sitter merkelappen som skal følge hamsteren helt til mottakeren. QR-koden på den er lenken til hilsenen pluss seks tegn: et avtrykk av hamstertypen og ordene (`hh.sheet_for`). Endres typen eller ordene, stemmer ikke avtrykket lenger. Da er både arket og merkelappen gamle, og bestillingen går tilbake til «Gjør klar».

**Merkelappen skannes tre ganger**, med det samme trykket:

1. Den som hekler, skanner den med mobilkameraet når hamsteren er ferdig, uten å logge inn (`verksted/lapp.html`). Siden spør hvilken hamster den ligner på, og hva som står på magen, uten å røpe svaret. Stemmer begge, går bestillingen videre. Stemmer noe ikke, sier siden stopp, og det står øverst på «I dag». Den siste sjekken gjelder: stopper det i pakkingen, må merkelappen skannes på nytt. Ett av de gale svarene er de riktige ordene med én bokstav byttet ut (`hh.almost`), så man må lese alt.
2. Den som pakker, skanner den i Verkstedet og får de samme spørsmålene. Så må kontrolltallet på adresselappen stemme.
3. Når pakken er lukket, åpner koden hilsenen for mottakeren. Mobilen som laget hamsteren, får ikke se den, og heller ikke en mobil som er logget inn i Verkstedet. Er pakken sendt uten at noen har sagt fra i Verkstedet, kan mottakeren skrive postnummeret på esken og få hilsenen likevel. Navnet holder ikke, for det står ofte på magen.

Et bilde der koden er til å lese, blir ikke tatt imot (`V.lagreBilde`), for da kunne alle som så bildet, åpne hilsenen.

Tilstandene til en merkelapp (`tag_state`): `lages`, `ferdig`, `vent`, `gammel`, `avbestilt`, `pakket`. Siden bak merkelappen viser aldri hvem hamsteren er til, hvem den er fra, eller at det finnes en hilsen med innhold.

**Adresselappen** har navn, adresse og bestillingsnummer, og ingenting om hva som er i pakken. Den har også et kontrolltall på fire sifre, regnet ut av navnet og adressen (`hh.label_code`). Den som pakker, skriver det av. Da stopper både lappen til en annen og en gammel lapp med feil adresse. Tallet vises bare på papiret, for ellers er det ingen sjekk. Endres noe etter at esken er lukket, er `apnes` sann, og siden ber den som står med bunken, om å ta den ut.

**Hylla.** En heklet hamster forsvinner aldri. Avbestilles ordren, eller byttes hamsteren, går den til hylla med ordene på. Den tilbys bare til ordrer med samme hamster og samme ord. Tas ordren opp igjen, får den hamsteren tilbake hvis den fortsatt ligger der.

**Innlogging.** Økta varer i 30 dager fra den sist ble brukt. Mange feil passord gir et kvarters pause (429). Feil passord fra andre steder kan ikke stenge en ansatt ute der de pleier å logge inn. `meg` svarer med `epostGaarSelv`, så tekstene stemmer enten e-posten går av seg selv eller ikke.

Stegene: `sjekk` («Gjør klar»: les ordene, og skriv ut arket) → `hekle` («Lages») → `pakke` → `sende` → `sendt`. `steg` på en ordre er alltid det neste som skal gjøres. Det regnes ut hver gang (`hh.stage`), så det kan aldri være uenig med arket.

## Legge ut

**Databasen:** filene i `supabase/migrations` legges inn i rekkefølge, én gang. 01 til 09 er inne hos Supabase. 10 og 11 er betalingen, og legges inn når den skal ut. Andre endringer legges i en ny fil (`12_…sql`), aldri i de gamle. Databasen først, og nettsiden rett etter. Vil du kunne gå tilbake, lagrer du svaret på dette før en endring, og kjører det igjen sammen med den gamle nettsiden: `select pg_get_functiondef(oid) || ';' from pg_proc where pronamespace = 'hh'::regnamespace and prokind = 'f'`.

Etter den første gangen:

```sql
-- kontrollsummen (SHA-256) av HH_DOR hos Netlify, og adressen lenkene i meldingene skal ha
update hh.settings set value = to_jsonb('<kontrollsum>'::text) where key = 'dor';
update hh.settings set value = to_jsonb('https://…'::text) where key = 'nettsted';
-- den første eieren: kontrollsummen av en lang, tilfeldig kode. Lenken er https://…/verksted/#inviter=<koden>
insert into hh.invites (code_hash, name, role, expires_at) values ('<kontrollsum>', '', 'eier', now() + interval '14 days');
```

**Serverfunksjonen:** `api`, med `index.ts`, `app.js` og `deno.json`. `verify_jwt` skal være av, for funksjonen har sin egen dør og egne økter. Den trenger ingen egne nøkler; Supabase gir den det den skal ha.

**Netlify:** miljøvariablene `HH_KODE` (koden til nettsidene) og `HH_DOR` (hemmeligheten serverfunksjonen krever). Den dagen butikken åpner, legges `HH_APEN` med verdien `ja` inn også. Da er kodelåsen borte, og søkemotorene slipper til. Alle trer i kraft ved neste publisering. `sh tools/build-site.sh` lager `dist/` med bare det som skal ut.

**E-post som går av seg selv:** legg `RESEND_API_KEY` og `EPOST_FRA` (`Heklahamster <hei@heklahamster.no>`) inn som hemmeligheter på serverfunksjonen. Da sendes e-postene med en gang, og SMS-ene sendes fortsatt for hånd.

## Betaling

Alt er i `10_betaling.sql`, `supabase/functions/api/vipps.js` og avsnittet «Betaling» i `app.js`. Er betaling av, brukes ingenting av det.

* `hh.payments` er ett forsøk per rad. `hh.payment_jobs` er utboksen med `trekk` og `slipp`; en utløser på `hh.orders` fyller den når noe sendes eller avbestilles.
* Rutene er `POST bestilling` (svarer med `betal` når kunden skal til Vipps), `POST betaling/retur {kode}`, `POST betaling/ny {nokkel}`, `POST vipps` (beskjeder, med signatur) og `POST betaling/sjekk` (jobben, med samme nøkkel som `rydd`).
* I Verkstedet går handlingene som begynner på `betaling`, til `hh.payment_admin`: `betaling`, `betaling_koble`, `betaling_paa`, `betaling_av` og `betaling_tilbake` er for eiere, `betaling_ordre` og `betaling_igjen` også for verksted.
* `11_betalingsjobb.sql` kjøres bare hos Supabase. Jobben går hvert tiende minutt, og vekker serveren bare når noe venter. Er vi koblet til Vipps, melder den seg minst én gang i timen (`betaling_jobb` i `hh.settings`). Gjør den ikke det, sier «I dag» fra, og ekte betaling kan ikke slås på.
* `POST min` spør Vipps når kunden har et åpent forsøk. Svarer ikke Vipps, er `betaling.status` `uavklart`, og siden lover ingenting. De andre verdiene står i `hh.payment_buyer`.

```sh
node tools/lokal.mjs --port 4173 --vipps     # med en etterligning av Vipps på port 6173 (tools/vipps-etterligning.mjs)
node tests/betaling.mjs 4246                 # alle prøvene. Starter alt selv
```

**Hver natt** kjører `hh-rydd` (pg_cron): sletter opplastinger som aldri ble brukt, personopplysninger og hilsener som er eldre enn fristen (`lagring` i innstillingene), og prøver e-poster som ikke kom frem på nytt. En bestilling som aldri blir sendt, avbestilles og slettes når den lengste fristen er ute. Har mottakeren klaget på hilsenen, blir alt stående til en eier har svart på klagen.

## Prøve i samme miljø som når det er lagt ut

Supabase og Netlify kjører Deno. `tests/api.mjs` kan peke på en serverfunksjon som kjører der:

```
SUPABASE_URL=http://localhost:5174 SUPABASE_SERVICE_ROLE_KEY=lokal-hemmelig-nokkel SUPABASE_DB_URL=postgres://postgres@127.0.0.1:5439/hh_4174 DENO_SERVE_ADDRESS=tcp:127.0.0.1:8123 deno run -A supabase/functions/api/index.ts
HH_SB=http://127.0.0.1:8123 HH_DB=hh_4174 node tests/api.mjs <nettsiden som bruker den> <kode>
```
