# Jajumi

Familien legger fra seg beskjeder, lapper og frister. Jajumi finner ut hva som må gjøres,
hjelper henne å spørre den som kan ta det, og følger med til det er i boks. 149 kr i måneden.

```bash
npm install
cp .env.example .env      # fyll inn modellen og PILOTKODE
node start.mjs            # http://localhost:8080
npm test                  # alt, mot både SQLite og Postgres
node --env-file=.env test/prov-modell.mjs   # prøver den ekte modellen på ti situasjoner
```

Første familie: åpne `/start?kode=<PILOTKODE>`. Den som starter slik, betaler ikke.

## Slik henger det sammen

| Fil | Hva den gjør |
|---|---|
| `app.mjs` | Alle ruter. `start.mjs` kjører den på egen maskin, `api/index.mjs` på Vercel |
| `saker.mjs` | Reglene: når noe tas opp igjen, hva som skjer når noen svarer eller lar være |
| `modell.mjs`, `systemprompt.txt` | Leser det hun sender og foreslår. Kan ikke sende eller lagre noe selv |
| `sider.mjs` | Svarsiden (`/s/…`), personvern og vilkår |
| `push.mjs`, `ics.mjs`, `epost.mjs`, `betaling.mjs` | Varsler, kalender, innloggingskode, Stripe |
| `public/kort.js` | Kortene. Samme kode i appen og på forsiden |

Fire regler koden holder, uansett hva modellen finner på:

1. Ingenting lagres før hun har trykket, bortsett fra det hun selv har bedt om ordrett.
2. Ingenting sendes av oss. Hun deler meldingen fra sin egen telefon.
3. Sier Jajumi at noe er tatt vare på uten at det finnes en sak, blir svaret stoppet.
4. Feil ukedag eller umulig dato blir oppdaget før hun ser den.

## Legge den ut

**Vercel** (det `vercel.json` er satt opp for): rotmappe `server`, `DATABASE_URL` til en
Postgres-base i EU, og resten fra `.env.example`. Klokka krever Pro, for den går hvert minutt.

**Egen maskin**: `docker build -t jajumi . && docker run -p 8080:8080 -v jajumi:/data --env-file .env jajumi`
bak noe som gir HTTPS. Ta kopi av `/data`.

`/helse` viser hva som mangler før siden går fra venteliste til salg.

## Før noen betaler

- [ ] `test/prov-modell.mjs` er grønn med modellen du velger
- [ ] Prøvd på en ekte iPhone og en Android: hjemskjerm, varsel, deling, kalenderknappen i Messenger
- [ ] Databehandleravtaler med modelleverandøren, databasen, Resend og Stripe
- [ ] En jurist har lest `/personvern` og `/vilkar`. De er utkast
- [ ] Stripe: webhook til `/api/stripe` med `checkout.session.completed`, `invoice.paid` og
      `customer.subscription.deleted`, og kundeportalen slått på med oppsigelse
