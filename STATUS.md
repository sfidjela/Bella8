# Status, 23. desember 2026

## Virker, og er prøvd

Prøvd med 47 automatiske tester mot SQLite og Postgres, og som Kristin og Marius i nettleser.

- Bilde eller tekst inn, forslag ut. Ingenting lagres før hun har trykket.
- Hun sender meldingen fra sin egen telefon. Den andre svarer på en side uten innlogging.
- Beskjed når noen svarer, når ingen har svart, og når en frist nærmer seg.
- Kalender hun abonnerer på, og en kalenderfil til den som svarer.
- Dagens ting og uka som kommer, av til hun sier ja.
- Den andre forelderen kan være med. Innlogging med kode på e-post.
- 14 dager gratis, så 149 kr i måneden gjennom Stripe. Oppsigelse, nedlasting og sletting gjør hun selv.
- Salgsside der den besøkende får svare som Marius, eller la være.

## Ikke prøvd ennå

- **En ekte modell.** Hvor godt den leser, vet vi ikke før `server/test/prov-modell.mjs` er kjørt.
- **Ekte telefoner.** Hjemskjerm, varsler og deling på iPhone er skrevet etter reglene, men ikke sett.
- **Vercel, Stripe og Resend på ordentlig.** Koden er testet, tjenestene er ikke koblet til.

## Det som skal til

| For å prøve hjemme | For å ta betalt |
|---|---|
| Modellnøkkel | Alt til venstre |
| Et sted å kjøre den | Stripe-konto og e-postleverandør |
| | Selskap og org.nr. i personvernerklæringen |
| | Databehandleravtaler, og en jurist som leser utkastene |

Siden er en venteliste til alt i høyre kolonne er fylt ut. Den bytter selv.
