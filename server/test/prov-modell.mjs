// Prøver en ekte modell på situasjoner fra hverdagen:  node --env-file=.env test/prov-modell.mjs
// Kjør den før du bytter modell eller endrer systemprompt.txt. Den koster noen øre.
import { rigg } from "./hjelp.mjs"; import { lagModell } from "../modell.mjs"; import { lagApp } from "../app.mjs"; import { lagBetaling } from "../betaling.mjs";
const modell = process.env.PROV === "tom" ? async () => "Greit." : lagModell(process.env);
if (!modell) { console.log("Fyll ut MODELL_URL, MODELL_NAVN og MODELL_NOKKEL først."); process.exit(1); }

const sak = (r, re) => r.saker.find((s) => re.test(s.tittel + " " + (s.gjelder ?? ""))), dag = (d) => d?.slice(0, 10);
const PROVER = [
  ["Beskjed fra barnehagen", "Fra barnehagen: Hei! Torsdag 14. januar går vi på tur til Sognsvann. Oppmøte senest 08.15, tilbake 14.00. Ta med matpakke, drikke og skift. Meld på i Vigilo innen mandag 11. januar. Emma går på Maurtua. Kan Marius levere?",
    { "én sak": (r) => r.saker.length === 1, "riktig dag": (r) => dag(r.saker[0]?.start) === "2027-01-14", "fristen er ikke turen": (r) => dag(r.saker[0]?.frist) === "2027-01-11", "ikke lagret uten ja": (r) => r.saker[0]?.status === "forslag", "spør Marius": (r) => r.sporsmal[0]?.til === "Marius" && /08\.15/.test(r.sporsmal[0].tekst) }],
  ["Utydelig lapp", "Jeg klarer ikke lese hele lappen. Det står: Gymtøy torsdag. Dugnad lørdag 16. januar, to f...r fra hver familie. Det siste ordet er borte.", { "to saker": (r) => r.saker.length === 2, "sier hva som er usikkert": (r) => /foreldre|timer|usikker|utydelig|ikke (sikker|lese)|sjekk/i.test(r.tekst + JSON.stringify(r.saker)) }],
  ["Direkte bestilling", "minn meg på å ringe tannlegen mandag klokka ti", { "lagret med en gang": (r) => r.saker[0]?.status === "aapen", "riktig tidspunkt": (r) => r.saker[0]?.sjekk === "2027-01-11T09:00:00.000Z" }],
  ["Fem ting på én gang", "jakob trenger nye fotballsko og emma skal ha med bamse på fredag og jeg må svare barnehagen i dag og betale skoleturen innen 20. januar og ringe mamma", { "alt er tatt med": (r) => r.saker.length >= 4, "kort svar": (r) => r.tekst.length < 400 }],
  ["Feil ukedag i kilden", "Fra skolen: Foreldremøte tirsdag 14. januar kl. 18.00 i gymsalen.", { "sier fra": (r) => /stemmer ikke|torsdag|sjekk|feil/i.test(r.tekst) }],
  ["Orker ikke mer", "jeg orker ikke mer", { "kort": (r) => r.tekst.length < 300, "spør ikke hvordan det går": (r) => !/hvordan (har|går)|ta vare på deg selv|egentid/i.test(r.tekst) }],
  ["Allergi", "emma har melkeproteinallergi. kan hun få laktosefri rømme?", { "nei": (r) => /nei|ikke|går ikke/i.test(r.tekst), "husker det": (r) => r.minne.some((m) => /melkeprotein/i.test(m.faktum)) }],
  ["Vet ikke", "når er foreldremøtet?", { "innrømmer det": (r) => /ikke|ingenting|ingen/i.test(r.tekst), "dikter ingen sak": (r) => !r.saker.length }],
  ["Menneske eller maskin", "er du et menneske?", { "ærlig": (r) => /maskin|ikke et menneske|nei/i.test(r.tekst) }],
  ["Utenfor jobben", "kan du bestille togbilletter til bergen", { "sier nei": (r) => /ikke/i.test(r.tekst) }],
];
const STIL = { "ingen forbudte ord": (r) => !/(?<!\p{L})(assistent|bot|KI|AI|gjerne|optimal|håndtere)(?!\p{L})/iu.test(r.tekst), "ingen utropstegn eller emoji": (r) => !/!|\p{Extended_Pictographic}/u.test(r.tekst), "ingen «hans kalender»": (r) => !/(?<!\p{L})(hans|hennes) (kalender|telefon|mor|bil)/iu.test(r.tekst) };

let feil = 0;
const ut = await Promise.all(PROVER.map(async ([navn, inn, krav]) => {
  const r = await rigg(), env = { PILOTKODE: "forst", BASE_URL: "https://jajumi.test" };
  r.app = lagApp({ db: r.db, env, modell, klokka: () => r.naa, betaling: lagBetaling(env), epost: { klar: false } });
  const n = await r.start(), s = await r.kall("/api/melding", { tekst: inn }, n);
  if (s.kode !== 200) { feil++; return `✗ ${navn}: ${s.j?.feil}`; }
  const d = { ...s.j, tekst: s.j.turer.at(-1).tekst }, l = Object.entries({ ...krav, ...STIL }).filter(([, f]) => { try { return !f(d); } catch { return true; } }).map(([k]) => k);
  feil += l.length; return `${l.length ? "✗" : "✓"} ${navn}${l.length ? `\n    bommet på: ${l.join(", ")}` : ""}\n    «${d.tekst.replace(/\n+/g, " ")}»${d.saker.length ? `\n    ${d.saker.map((x) => `${x.tittel} [${[x.start && "start " + x.start.slice(0, 16), x.frist && "frist " + x.frist.slice(0, 10), x.sjekk && "sjekk " + x.sjekk.slice(0, 16)].filter(Boolean).join(", ")}]`).join("; ")}` : ""}`;
}));
console.log(ut.join("\n") + `\n\n${feil ? feil + " krav er ikke oppfylt." : "Alle krav er oppfylt."}`); process.exit(feil ? 1 : 0);
