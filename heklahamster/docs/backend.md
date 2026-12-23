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
* **Betaling er av.** Da blir alt prøvebestillinger (`TEST-101`), merket overalt. Innstillingen `betaling` kan ikke slås på fra verkstedet.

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
| `lapper` | `ids[]` | `lapper` med adresse og `hilsenLenke` (til QR). Merker dem som skrevet ut |
| `finn` | `tekst` (skannet QR, lenke eller nummer) | `id, nr, steg, treff` hilsen/lenke/nummer |
| `meldinger`, `melding` | `status` / `id, status` klar/sendt/droppet | |
| `melding_ny` | `id, type` bekreftelse/spor_adresse/purring_adresse/sendt/avbestilt | meldingen, klar til å sendes |
| `maler`, `mal_lagre` | `type, side, emne, tekst` | `maler`. Felter: `{{mottaker}} {{fornavn}} {{ordre}} {{hamster}} {{ord}} {{sum}} {{sendes}} {{sporing}} {{adresselenke}} {{bestillingslenke}}` |
| `hamstere`, `hamster_lagre`, `hamster_rekkefolge`, `hamster_slett` | `id` (tom = ny), `navn, bildePath, utklippPath, mage{x,y,w} (prosent), bred, farge, tekster{varm{line},frekk{line,mark,alibi}}, aktiv` / `ids[]` / `id` | `hamstere` |
| `laget`, `laget_lagre`, `laget_slett` | `id` (tom = ny), `hamster, navn, lagetAv, notat, bildePath, publisert, ordre` (id, eller tom = tilbake på hylla) | `laget` |
| `bilde` | `mime` | `path, url` (PUT), `bilde` |
| `innstillinger`, `innstilling_lagre` | `nokkel, verdi`: priser, levering, butikk, firma, forslag_varm, forslag_frekk, storrelse_cm, lagring | |
| `tekster`, `tekst_lagre` | `side, tekster{nøkkel: tekst, eller null = originalen}` | |
| `folk`, `inviter`, `folk_endre` | `navn, rolle` eller `bruker` (nytt passord) / `id, rolle, aktiv, navn, slettInvitasjon` | `lenke` virker én gang, i sju dager |
| `tall`, `eksport`, `rydd_prove` | `prove` true/false, `fra, til` | |
| `hilsen_vis`, `hilsen_skjul` | `id` / `id, skjul` | bare meldte hilsener, bare eier |

Stegene: `sjekk` (er ordene greie?) → `hekle` → `brodere` (bare med ord) → `pakke` → `sende` → `sendt`. `steg` på en ordre er alltid det neste som skal gjøres.
