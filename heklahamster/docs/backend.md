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
| `POST bestilling` | `klientRef, side, hamster, brodering, visteSum, epost, hilsen{type,tekst,opplasting,visAvsender,avsender}, mottaker{modus har/spor,navn,mobil,adresse,postnr,sted}` | kvittering med nøkler |
| `POST hilsen`, `hilsen/meld` | `nokkel`, `grunn` | hilsenen, `medieUrl` virker i to timer |
| `POST adresse`, `adresse/lagre` | `nokkel, adresse, postnr, sted` | `fornavn, ferdig` |
| `POST min`, `min/endre` | `nokkel` + `brodering` / `navn,adresse,postnr,sted` / `avbestill: true` | bestillingen slik kjøperen ser den |

Feil: `{"feil": {"kode", "melding", "felt"}}`. Meldingen er skrevet for den som leser den. Koder å kjenne: `pris_endret` (409, `felt` = ny sum), `stengt` (409), `for_sent` (409), `lenke` (404), `opplasting`, `mangler`, `for_mange` (429), `kode` (401: kodelåsen).

## Det verkstedet bruker: `POST verksted/<handling>`

Roller: **eier** (alt), **verksted** (ordre, hamstere, meldinger), **hekler** (bare hva som skal hekles og broderes, uten navn, adresse, e-post og pris).

| Handling | Inn | Ut |
|---|---|---|
| `idag` | | `ordrer` (alle åpne, sortert på frist), `hylla`, `meldinger` (klare), `meldt`, `butikk`, `sendtUka`, `nyeUka`, `idag`, `erVirkedag` |
| `ordrer` | `filter` aktive/alle/vent/adresse/sjekk/hekle/brodere/pakke/sende/sendt/avbestilt, `sok, fra, antall` | `antall, ordrer` |
| `ordre` | `id` (id eller nummer) | alt om én |
| `steg` | `ids[], steg` sjekk/hekle/brodere/pakke/sende, `angre`, `sporing` | `ordrer` |
| `ordre_endre` | `id` + `mottaker, mobil, epost, adresse+postnr+sted, brodering, hamster, frist, sporing, tildelt, vent` (tom = ikke på vent) | ordren |
| `avbestill` | `id, grunn` eller `angre` | ordren |
| `notat` | `id, tekst` | ordren |
| `lapper` | `ids[]`, `skrevetUt: true` når utskriften er gjort | `lapper` med adresse og `hilsenLenke` (til QR). Uten `skrevetUt` merkes ingenting |
| `finn` | `tekst` (skannet QR, lenke eller nummer) | `id, nr, steg, treff` hilsen/lenke/nummer |
| `meldinger`, `melding` | `status` / `id, status` klar/sendt/droppet | |
| `melding_ny` | `id, type` bekreftelse/spor_adresse/purring_adresse/sendt/avbestilt | meldingen, klar til å sendes |
| `maler`, `mal_lagre` | `type, side, emne, tekst` | `maler` med `originalEmne` og `originalTekst`. En ny mal gjelder også det som ligger klart. Felter: `{{mottaker}} {{fornavn}} {{ordre}} {{hamster}} {{ord}} {{sum}} {{sendes}} {{sporing}} {{adresselenke}} {{bestillingslenke}}` |
| `hamstere`, `hamster_lagre`, `hamster_rekkefolge`, `hamster_slett` | `id` (tom = ny), `navn, bildePath, utklippPath, mage{x,y,w} (prosent), bred, farge, tekster{varm{line},frekk{line,mark,alibi}}, aktiv` / `ids[]` / `id` | `hamstere` |
| `laget`, `laget_lagre`, `laget_slett` | `id` (tom = ny), `hamster, navn, lagetAv, notat, bildePath, publisert, ordre` (id, eller tom = tilbake på hylla, og da må bestillingen hekles igjen) | `laget` |
| `bilde` | `mime` | `path, url` (PUT), `bilde` |
| `innstillinger`, `innstilling_lagre` | `nokkel, verdi`: priser, levering, butikk, firma, forslag_varm, forslag_frekk, storrelse_cm, lagring | |
| `tekster`, `tekst_lagre` | `side, tekster{nøkkel: tekst, eller null = originalen}` | |
| `folk`, `inviter`, `folk_endre` | `navn, rolle` eller `bruker` (nytt passord) / `id, rolle, aktiv, navn, slettInvitasjon` | `lenke` virker én gang, i sju dager |
| `tall`, `eksport`, `rydd_prove` | `prove` true/false, `fra, til` | |
| `hilsen_vis`, `hilsen_skjul` | `id` / `id, skjul` | bare meldte hilsener, bare eier |

En ordre har `adresseMeldingKlar` (meldingen som spør om adressen er skrevet, men ikke sendt) og `adresseSpurt` (når den sist ble sendt). Meldinger som ligger klare, skrives om når ordren endres.

Stegene: `sjekk` (er ordene greie?) → `hekle` → `brodere` (bare med ord) → `pakke` → `sende` → `sendt`. `steg` på en ordre er alltid det neste som skal gjøres.

## Legge ut

**Databasen:** filene i `supabase/migrations` legges inn i rekkefølge, én gang. Endringer etterpå legges i en ny fil (`06_…sql`), aldri i de gamle. Etterpå:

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

Alt er i `07_betaling.sql`, `supabase/functions/api/vipps.js` og avsnittet «Betaling» i `app.js`. Er betaling av, brukes ingenting av det.

* `hh.payments` er ett forsøk per rad. `hh.payment_jobs` er utboksen med `trekk` og `slipp`; en utløser på `hh.orders` fyller den når noe sendes eller avbestilles.
* Rutene er `POST bestilling` (svarer med `betal` når kunden skal til Vipps), `POST betaling/retur {kode}`, `POST betaling/ny {nokkel}`, `POST vipps` (beskjeder, med signatur) og `POST betaling/sjekk` (jobben, med samme nøkkel som `rydd`).
* I Verkstedet går handlingene som begynner på `betaling`, til `hh.payment_admin`: `betaling`, `betaling_koble`, `betaling_paa`, `betaling_av` og `betaling_tilbake` er for eiere, `betaling_ordre` og `betaling_igjen` også for verksted.
* `08_betalingsjobb.sql` kjøres bare hos Supabase. Jobben går hvert tiende minutt, og vekker serveren bare når noe venter. Er vi koblet til Vipps, melder den seg minst én gang i timen (`betaling_jobb` i `hh.settings`). Gjør den ikke det, sier «I dag» fra, og ekte betaling kan ikke slås på.
* `POST min` spør Vipps når kunden har et åpent forsøk. Svarer ikke Vipps, er `betaling.status` `uavklart`, og siden lover ingenting. De andre verdiene står i `hh.payment_buyer`.

```sh
node tools/lokal.mjs --port 4173 --vipps     # med en etterligning av Vipps på port 6173 (tools/vipps-etterligning.mjs)
node tests/betaling.mjs 4246                 # alle prøvene. Starter alt selv
```

**Hver natt** kjører `hh-rydd` (pg_cron): sletter opplastinger som aldri ble brukt, personopplysninger som er eldre enn fristen, og prøver e-poster som ikke kom frem på nytt.

## Prøve i samme miljø som når det er lagt ut

Supabase og Netlify kjører Deno. `tests/api.mjs` kan peke på en serverfunksjon som kjører der:

```
SUPABASE_URL=http://localhost:5174 SUPABASE_SERVICE_ROLE_KEY=lokal-hemmelig-nokkel SUPABASE_DB_URL=postgres://postgres@127.0.0.1:5439/hh_4174 DENO_SERVE_ADDRESS=tcp:127.0.0.1:8123 deno run -A supabase/functions/api/index.ts
HH_SB=http://127.0.0.1:8123 HH_DB=hh_4174 node tests/api.mjs <nettsiden som bruker den> <kode>
```
