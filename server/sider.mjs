// Sidene som lages på serveren: svarsiden, personvern og vilkår.
// Svarsiden virker uten JavaScript, for den åpnes inne i Messenger og alt mulig annet.
import { naarTekst } from "./public/tid.js";
import { SVAR } from "./saker.mjs";
import { PRIS, PROVEDAGER } from "./betaling.mjs";

const e = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const ramme = (tittel, kropp, { klasse = "lese", beskrivelse = "", indeks = false } = {}) => `<!DOCTYPE html>
<html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(tittel)}</title>${indeks ? "" : '<meta name="robots" content="noindex,nofollow">'}
<meta property="og:title" content="${e(tittel)}"><meta property="og:description" content="${e(beskrivelse)}">
<link rel="icon" href="/ikon-192.png"><link rel="stylesheet" href="/stil.css"></head>
<body class="${klasse}">${kropp}</body></html>`;

export function svarside(q, s, naa, { endre = false } = {}) {
  const T = { beskrivelse: "Trykk for å svare. Du trenger ikke logge inn.", klasse: "svar" };
  const bunn = `<footer><p>Du svarer til ${e(q.fra)} gjennom Jajumi. Vi lagrer svaret ditt så ${e(q.fra)} kan lese det, og sletter det senest 30 dager etter avtalen. Vi har ikke nummeret ditt, og vi viser ikke at du har åpnet siden.</p><p><a href="/personvern">Personvern</a></p></footer>`;
  const fakta = [["Når", naarTekst(s, naa)], ["Hvor", s.sted], ...(s.fakta ? JSON.parse(s.fakta) : [])].filter(([, v]) => v);
  const kort = `<section class="kort"><div><h2>${e(s.tittel)}</h2>${s.gjelder ? `<p class="under">${e(s.gjelder)}</p>` : ""}</div>${fakta.length ? `<dl>${fakta.map(([a, b]) => `<div><dt>${e(a)}</dt><dd>${e(b).replace("–", "\u2060–\u2060")}</dd></div>`).join("")}</dl>` : ""}</section>`;

  if (s.status === "iboks" || s.status === "droppet" || q.status === "trukket")
    return ramme("Allerede ordnet", `<main><h1>Denne er ordnet.</h1><p class="ingress">Du trenger ikke gjøre noe.</p></main>${bunn}`, T);

  if (q.status === "besvart" && !endre) {
    const ja = q.svar === "ja" || q.svar === "kalender";
    const g = s.start && new URLSearchParams({ action: "TEMPLATE", text: s.gjelder ? `${s.gjelder}: ${s.tittel}` : s.tittel,
      dates: gdato(s), location: s.sted ?? "" });
    return ramme("Takk for svaret", `<main><h1>Takk. ${e(q.fra)} får beskjed nå.</h1>
      <p class="ingress">Du svarte: ${e(SVAR[q.svar])}.${q.svar_tekst ? ` «${e(q.svar_tekst)}»` : ""}</p>
      ${q.svar === "kalender" && s.start ? `<div class="valg"><a class="knapp" href="/s/${q.token}/avtale.ics">Legg den i kalenderen</a><a class="knapp lys" href="https://calendar.google.com/calendar/render?${e(g)}">Jeg bruker Google Kalender</a></div>` : ""}
      ${kort}<p><a href="/s/${q.token}?endre=1">${ja ? "Kan du ikke likevel? Endre svaret" : "Endre svaret"}</a></p></main>${bunn}`, T);
  }
  const felt = (id, v, sporsmal, krav) => `<details><summary class="knapp lys">${SVAR[v]}</summary><form method="post" action="/s/${q.token}">
      <label for="${id}">${sporsmal}</label><textarea id="${id}" name="tekst" rows="3" maxlength="500"${krav ? " required" : ""}></textarea>
      <button class="knapp" name="svar" value="${v}">Send til ${e(q.fra)}</button></form></details>`;
  return ramme("Kan du svare?", `<main><p class="fra">${e(q.fra)} spør deg</p><h1>${e(q.tekst)}</h1>${kort}
    <div class="valg"><form method="post" action="/s/${q.token}"><button class="knapp" name="svar" value="ja">${SVAR.ja}</button>
    ${s.start ? `<button class="knapp lys" name="svar" value="kalender">${SVAR.kalender}</button>` : ""}</form>
    ${felt("n", "nei", "Hva passer bedre? Du kan la det stå tomt.", false)}${felt("a", "annet", `Hva vil du si til ${e(q.fra)}?`, true)}</div></main>${bunn}`, T);
}
function gdato(s) {
  const z = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, "");
  if (s.heldag) { const f = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Oslo" }); const d = (x) => f.format(new Date(x)).replaceAll("-", "");
    return `${d(s.start)}/${d(+new Date(s.slutt ?? s.start) + 36 * 36e5)}`; }
  return `${z(s.start)}/${z(s.slutt ?? +new Date(s.start) + 36e5)}`;
}
export const lenkeDod = () => ramme("Lenken virker ikke lenger", `<main><h1>Lenken virker ikke lenger.</h1><p class="ingress">Ta kontakt med den som sendte den.</p></main>`, { klasse: "svar" });

export function personvern(env) {
  const f = env.SELSKAP ? `${e(env.SELSKAP)}, org.nr. ${e(env.ORGNR)}` : "selskapet bak Jajumi (navn og org.nr. kommer her før vi åpner)";
  const m = env.EPOST_KONTAKT ? `<a href="mailto:${e(env.EPOST_KONTAKT)}">${e(env.EPOST_KONTAKT)}</a>` : "e-postadressen som kommer her før vi åpner";
  return ramme("Personvern i Jajumi", `<main><p><a href="/">Jajumi</a></p><h1>Personvern</h1>
<p class="ingress">Kortversjonen: vi leser bare det du sender inn, bildene blir ikke lagret hos oss, og du kan slette alt selv når du vil.</p>
<h2>Hvem som har ansvaret</h2><p>${f}. Spørsmål går til ${m}.</p>
<h2>Hva vi lagrer</h2><ul><li>Navnet og e-postadressen din, og navnet på dem du inviterer.</li><li>Det du skriver, og svarene du får.</li><li>Sakene: hva, når, hvor, hvem det gjelder og hvem som har tatt dem.</li><li>Det du har bedt oss huske om familien, også allergier hvis du skriver dem.</li><li>En adresse til telefonen din, hvis du slår på varsler.</li></ul>
<p>Bilder leses én gang og blir ikke lagret hos oss. Vi har ingen tilgang til meldingene, kontaktene eller kalenderen din.</p>
<h2>Hvem som leser det</h2><p>En språkmodell leser det du sender, ikke et menneske. Den drives av ${e(env.MODELL_LEVERANDOR ?? "en leverandør som blir navngitt her før vi åpner")}, som får teksten og bildet for å kunne svare.${env.MODELL_TRENER_IKKE === "ja" ? " Etter avtalen vår kan de ikke bruke det til å trene modeller." : ""} ${env.LAGRINGSSTED ? `Alt annet ligger i ${e(env.LAGRINGSSTED)}.` : ""}</p>
<h2>Hvorfor vi har lov</h2><p>Vi trenger opplysningene for å levere det du har bestilt. For allergier og annen helseinformasjon bygger vi på samtykket du gir når du starter. Det trekker du tilbake ved å slette opplysningen eller kontoen.</p>
<h2>Når noen svarer deg</h2><p>Den som får en lenke, trenger ingen konto. Vi lagrer svaret og sletter det senest 30 dager etter avtalen. Vi får ikke telefonnummeret, og vi forteller deg ikke om lenken er åpnet.</p>
<h2>Sletting og innsyn</h2><p>Under innstillinger kan du laste ned alt, slette enkeltting vi husker, og slette hele kontoen. Kontoen slettes med en gang. Sikkerhetskopier forsvinner av seg selv etterpå.</p><p>Mener du at vi gjør noe galt, kan du klage til <a href="https://www.datatilsynet.no">Datatilsynet</a>.</p></main>`,
  { indeks: true, beskrivelse: "Vi leser bare det du sender inn. Bildene lagres ikke hos oss. Du kan slette alt selv." });
}

export function vilkar(env) {
  return ramme("Vilkår for Jajumi", `<main><p><a href="/">Jajumi</a></p><h1>Vilkår</h1>
<h2>Hva du får</h2><p>Jajumi leser beskjeder du sender inn, foreslår hva som må gjøres, hjelper deg å spørre andre, og minner deg på det du har bedt om.</p>
<h2>Pris</h2><p>${PRIS} kr i måneden med mva, for hele familien. De første ${PROVEDAGER} dagene er gratis, og du oppgir ikke kort før du velger å fortsette. Gjør du ingenting, blir du ikke trukket for noe.</p>
<h2>Oppsigelse</h2><p>Du sier opp selv under innstillinger. Du beholder tilgangen ut måneden du har betalt for.</p>
<h2>Angrerett</h2><p>Du kan angre kjøpet innen 14 dager etter første betaling og få pengene tilbake. Skriv til ${env.EPOST_KONTAKT ? e(env.EPOST_KONTAKT) : "oss"}.</p>
<h2>Når prøvetiden er over</h2><p>Du kan fortsatt lese, laste ned og slette alt. Det du alt har bedt oss minne deg på, minner vi deg på.</p>
<h2>Den kan ta feil</h2><p>Jajumi er en maskin. Sjekk det som ikke tåler å bli feil, som allergier, medisiner og frister med store følger.</p>
<h2>Vanlig bruk</h2><p>Abonnementet er for én familie. Det er en grense for hvor mye som kan sendes inn per dag, og den er satt langt over vanlig bruk.</p></main>`,
  { indeks: true, beskrivelse: `${PRIS} kr i måneden for hele familien. ${PROVEDAGER} dager gratis, uten kort.` });
}
