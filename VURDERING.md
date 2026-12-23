# Ny vurdering, 22. desember 2026

Produktet er sett på nytt etter tre måneder: hva som er bygget, hva markedet
har gjort, og hva jeg ville gjort annerledes. Der dette dokumentet er uenig med
et eldre notat, gjelder dette. Steffen har bestemt retningen i punkt 4 og prisen i punkt 5,
og den er bygget i `server/`. Feilene i punkt 2 gjelder den gamle koden.

## 1. Det markedet har gjort

**Muse er i EU.** Meta åpnet den 7. desember for alle over 18, på iOS, Android,
nett og WhatsApp. Den jobber videre etter at appen er lukket, og den husker.
Meta nevner selv ukeplan for familien. Norge står ikke i Metas egen melding;
det er bare uoffisielle oversikter som sier 10. desember. Vinduet `MUSE.md`
regnet med, er i praksis borte. Det samme er forskjellen «Muse svarer, vi sier
fra selv».

To forskjeller står igjen. Jeg fant ingen beskrivelse av at Muse spør en annen
person og kommer tilbake med svaret. Og ifølge MadRobot, som siterer
personvernerklæringen for EU, er trening på samtalene slått på fra start.

**Det finnes norske konkurrenter, og ingen av notatene våre nevnte dem.**

| | Pris | Leser bilde, PDF eller e-post | Får svar fra noen uten appen |
|---|---|---|---|
| Zenframe | 99 kr/mnd, 14 dager gratis | Ja, alle tre. Spør før den lagrer | Ikke nevnt |
| Ukeplan | Gratis med Premium | Bilde og PDF | Deler lenke. Svar ikke nevnt |
| FamiliePluss | 79 kr/mnd | Ikke beskrevet for ukeplaner | Ikke nevnt |
| MinFamiliePlan | 49 kr/mnd (ifølge Zenframe) | Ikke undersøkt | Ikke undersøkt |
| KLASO | Venteliste, 119–169 kr/mnd | Ikke beskrevet | Bursdagssvar, kanal ikke oppgitt |
| Daybird | Venteliste, gratis | Ikke beskrevet | Ikke nevnt |

Daybird ble omtalt i Shifter 18. desember og kommer fra mannen bak Hudd.
«Ikke nevnt» betyr at det ikke står på sidene jeg leste. Det er ikke bevis for
at det ikke finnes.

**Det betyr:** «slipp inn et bilde, få en avtale» er hyllevare på norsk til en
tredel av prisen vår. En bedre modell gjør den delen bedre for alle samtidig.

## 2. Det siden lover, og det koden gjør

Prøvd ved å kjøre serveren mot en etterligning av modellen.

| Løftet | Det som skjer |
|---|---|
| «Svarte 2, lagt i kalenderen hans» | Svaret lagres. Ingenting legges i noen kalender. |
| «Jeg minner ham onsdag kveld» | Finnes ikke. |
| «Minn meg 20. mars», frister den holder øye med | Finnes ikke. Den svarer «ja», og så skjer det ingenting. |
| «Har han ikke svart innen i kveld, spør jeg en gang til» | Finnes ikke. |
| Morgenmeldingen kl. 07.02 | Legges i tråden. Telefonen hennes sier ikke fra. |
| Beskjed når Marius har svart | Samme sak. Hun må åpne appen for å se det. |
| «Hva skjer i morgen?» | Modellen får ikke se kalenderen, bare de siste meldingene. |

Det tredje punktet er det farligste. Hun slutter å huske fordi vi sa at vi gjør
det, og så glemmer vi.

**Må rettes uansett retning:**

- Telefonnummeret kommer fra modellen. Bommer den på ett siffer, går en beskjed
  om et barn til en fremmed.
- Hvem som helst kan opprette en familie, bruke modellnøkkelen og sende SMS.
  Svar inn har ingen kontroll av hvem som sender dem.
- To åpne spørsmål til samme nummer: «2» treffer alltid det nyeste. Har mormor
  to døtre som begge er kunder, kan svaret havne hos feil familie.
- Svar fra Twilio avvises, fordi de kommer i et annet format enn koden leser.
- SMS-en sier «Fra Familien Nyhus», ikke «Fra Kristin».
- En avtale kan ikke flyttes eller avlyses.
- Allergi i en SMS er helseopplysninger om et barn. Det må avklares.

**Rettet nå:** kalenderen ødela æ, ø og å når en linje ble brutt, i halvparten
av tilfellene jeg prøvde. Middagskortet foreslo laktosefri rømme til et barn
med melkeproteinallergi, enda minneskjermen skiller mellom de to. Allergien til
Emma var nøtter ett sted og melk et annet. Skjermene i Claude Design-lerretet er
ikke oppdatert.

## 3. Hullet i ideen

30 situasjoner og 32 skjermer, og ingen av dem viser hva som skjer når Marius
**ikke svarer**. Én skjerm lover at vi spør en gang til, og det er alt. Det
kommer til å skje ofte, og det er da hun trenger oss mest. Svarer han, er det en hyggelig kvittering. Svarer han ikke, er
hun tilbake der hun var, og hun betaler for det.

Årsaken ligger i datamodellen. Den har meldinger, minne, avtaler og spørsmål,
men ingenting som er *åpent*. Derfor finnes det heller ingenting å følge opp.

## 4. Forslaget

**Bygg produktet rundt saken, ikke rundt samtalen.** En sak har én som har tatt
den, noe som gjenstår, og et tidspunkt da Jajumi ser på den igjen. Den ligger
der til den er i boks. Purring, frister og «hvem har hva» følger av det.
Regelen om rutiner står: Jajumi foreslår når den skal sjekke, og hun sier ja.

**La svaret komme gjennom en lenke, ikke på SMS.**

1. Jajumi skriver beskjeden. Hun sender den fra sin egen telefon, i den kanalen
   de alt bruker.
2. Marius trykker på lenken. Én side, ingen innlogging, de fire svarene Steffen
   foreslo i september som knapper.
3. Svaret går rett i tråden hennes, og telefonen sier fra.

Det gir oss dette:

- Han svarer kona si, ikke et ukjent nummer.
- Ingen SMS-avtale, ingen meldingskostnad, ingen ventetid før første test.
- «Legg den i kalenderen min» kan bli sant, for siden åpnes på hans telefon.
- Modellen rører aldri et telefonnummer. Hun velger mottakeren selv.
- Allergien står på siden og kan slettes etterpå, ikke i en SMS for alltid.

Det koster dette:

- Hun må trykke send selv, også når han skal purres på.
- Mormor må tørre å trykke på en lenke.
- Meldingsapper henter lenker for å vise forhåndsvisning. Svar må derfor kreve et
  trykk, og siden må ikke røpe noe i forhåndsvisningen.
- Kalenderknappen må prøves på ekte telefoner, også inne i Messenger.

SMS fra eget nummer kommer tilbake når noen har betalt, og da for purringen.

**Vis aldri at han har åpnet lenken.** Det ville gjort Jajumi til overvåking.

## 5. Prisen

Zenframe har satt ankeret på 99 kr. Forslag: start på **149**. Høyere pris må
sløyfa forsvare, og det har den ikke gjort ennå.

Regnestykket vårt var også for pent. 299 kr er med mva, så 239 er våre. Med
modell, SMS og betalingsgebyr sitter vi igjen med rundt 82–91 %, ikke «rundt
90 %». Årsinntekten per kunde i `MARKED.md` er 2 870 kr, ikke 3 600, og alle
beløpene der er like mye for høye. Gebyret er et anslag.

## 6. Testen som avgjør

To uker fra mandag 4. januar, hjemme hos Steffen. Han er Marius.

| | Gå videre | Tenk nytt |
|---|---|---|
| Saker han svarer på samme dag, uten at hun maser utenom | 7 av 10 | Under 5 av 10 |
| Ting hun sender inn i uke to uten at noen ber henne | Minst 3 | 0 |

Grensene er mitt skjønn, og én familie beviser ingenting. Men holder det ikke
her, er det liten grunn til å tro at det holder hos fremmede.

## Kilder

- [Meta: Muse i EU](https://about.fb.com/news/2026/12/meet-muse-your-personal-ai-agent-now-in-the-eu/)
- [MadRobot: Muse og trening på samtaler](https://madrobot.blog/2026/12/08/meta-muse-eu-launch-chat-training-on/)
- [Shifter: Daybird](https://www.shifter.no/nyheter/hudd-gruenderen-starter-ai-studio-forst-ut-er-en-familieapp/486470)
- [Zenframe: ukeplan](https://www.zenframe.no/ukeplan-i-kalenderen) og [priser](https://www.zenframe.no/pricing)
- [Ukeplan](https://ukeplan.app/funksjoner/), [FamiliePluss](https://familiepluss.no/), [KLASO](https://myklaso.app/)
- [Google Play: regler for SMS-tilgang](https://support.google.com/googleplay/android-developer/answer/10208820)
