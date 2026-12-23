// Saken er kjernen. Den har én som har tatt den, og et tidspunkt da vi ser på den
// igjen, og den ligger her til den er i boks. Alt i denne fila er regler, ikke
// modellkall: det hun får beskjed om, skal komme hver gang.
import { nyId, hemmelig } from "./db.mjs";
import { fraOslo, harKlokke, dato, naer, klokke, dagPluss, dagerTil, deler, stor, datonokkel } from "./public/tid.js";

const TIME = 36e5, DAG = 864e5;
const kutt = (s, n) => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null);

export async function rør(db, familie, naa) {
  await db.kjor("UPDATE familier SET endret=? WHERE id=?", naa.toISOString() + ":" + nyId().slice(-6), familie);
}

export async function tur(db, familie, { rolle = "jajumi", tekst, kort = null, medlem = null }, naa) {
  const id = nyId();
  await db.kjor("INSERT INTO turer (id,familie,medlem,rolle,tekst,kort,tid) VALUES (?,?,?,?,?,?,?)",
    id, familie, medlem, rolle, tekst, kort?.length ? JSON.stringify(kort) : null, naa.toISOString());
  await rør(db, familie, naa);
  return id;
}

// --- når vi ser på den igjen -------------------------------------------------
// Frist: kvelden før. Avtale: kvelden før. Er det for sent til det, blir det ingen.
export function standardSjekk({ start, frist }, naa) {
  const maal = frist ?? start;
  if (!maal) return null;
  const kveld = dagPluss(maal, -1, frist ? 18 : 19);
  if (+kveld > +naa + TIME) return kveld;
  const om = new Date(+naa + 2 * TIME);
  return +new Date(maal) - +om > TIME ? om : null;
}

// Hvor lenge hun lar det gå før vi sier at ingen har svart.
export function svarfrist(sak, naa) {
  let k = deler(naa).time < 15 ? dagPluss(naa, 0, 19) : dagPluss(naa, 1, 19);
  const maal = sak.frist ?? sak.start;
  if (maal) {
    const senest = new Date(+new Date(maal) - 12 * TIME);
    if (+k > +senest) k = senest;
  }
  return +k < +naa + TIME ? new Date(+naa + TIME) : k;
}

// --- lagre og endre ----------------------------------------------------------
export function rens(s, naa) {
  const feil = [];
  const les = (felt) => {
    if (!s[felt]) return null;
    const d = fraOslo(s[felt]);
    if (!d) { feil.push(`${felt}: «${s[felt]}» er ikke en gyldig dato`); return null; }
    if (+d < +naa - 400 * DAG || +d > +naa + 800 * DAG) { feil.push(`${felt}: ${s[felt]} er langt unna i tid`); return null; }
    return d;
  };
  const start = les("start"), heldag = start && !harKlokke(s.start) ? 1 : 0;
  let slutt = les("slutt"), frist = les("frist"), sjekk = les("sjekk");
  if (slutt && start && +slutt < +start) { feil.push("slutt er før start"); slutt = null; }
  if (frist && !harKlokke(s.frist)) frist = dagPluss(frist, 0, 23, 59);
  if (sjekk && !harKlokke(s.sjekk)) sjekk = dagPluss(sjekk, 0, 9);
  if (sjekk && +sjekk <= +naa) sjekk = null;
  const tittel = kutt(s.tittel, 120);
  if (!tittel) feil.push("tittel mangler");
  const fakta = (Array.isArray(s.fakta) ? s.fakta : []).filter((f) => Array.isArray(f) && kutt(f[0], 40) && kutt(String(f[1] ?? ""), 300))
    .slice(0, 8).map(([a, b]) => [kutt(a, 40), kutt(String(b), 300)]);
  sjekk ??= standardSjekk({ start, frist }, naa);
  const iso = (d) => d?.toISOString() ?? null;
  return { feil, sak: { tittel, gjelder: kutt(s.gjelder, 60), start: iso(start), slutt: iso(slutt), heldag, sted: kutt(s.sted, 120),
    frist: iso(frist), fakta: fakta.length ? JSON.stringify(fakta) : null, sjekk: iso(sjekk), sjekk_tekst: kutt(s.sjekk_tekst, 240) } };
}

export async function nySak(db, familie, sak, status, naa) {
  const id = nyId(), iso = naa.toISOString();
  const { nr } = await db.en("SELECT COALESCE(MAX(nr),0)+1 AS nr FROM saker WHERE familie=?", familie);
  await db.kjor(`INSERT INTO saker (id,familie,nr,status,tittel,gjelder,start,slutt,heldag,sted,frist,fakta,eier,sjekk,sjekk_tekst,opprettet,endret)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, id, familie, Number(nr), status, sak.tittel, sak.gjelder, sak.start, sak.slutt, sak.heldag,
    sak.sted, sak.frist, sak.fakta, null, sak.sjekk, sak.sjekk_tekst, iso, iso);
  return id;
}
export const sak = (db, familie, id) => db.en("SELECT * FROM saker WHERE familie=? AND id=?", familie, id);
export const sakNr = (db, familie, nr) => db.en("SELECT * FROM saker WHERE familie=? AND nr=?", familie, Number(nr) || 0);

export async function endreSak(db, s, felt, naa) {
  const lov = ["status", "tittel", "gjelder", "start", "slutt", "heldag", "sted", "frist", "fakta", "eier", "sjekk", "sjekk_tekst", "lukket"];
  const n = Object.keys(felt).filter((k) => lov.includes(k));
  await db.kjor(`UPDATE saker SET ${n.map((k) => k + "=?").join(",")}, endret=? WHERE id=?`, ...n.map((k) => felt[k]), naa.toISOString(), s.id);
}
export async function lukk(db, s, status, naa) {
  await endreSak(db, s, { status, lukket: naa.toISOString(), sjekk: null }, naa);
  await db.kjor("UPDATE sporsmal SET status='trukket', sjekk=NULL WHERE sak=? AND status IN ('utkast','sendt')", s.id);
}

export async function nyttSporsmal(db, s, { fra, til, tekst }, naa) {
  const id = nyId();
  const sist = Math.max(+new Date(s.slutt ?? s.start ?? s.frist ?? naa), +naa);
  // Et nytt utkast til samme person erstatter det gamle.
  await db.kjor("DELETE FROM sporsmal WHERE sak=? AND til=? AND status='utkast'", s.id, til);
  await db.kjor(`INSERT INTO sporsmal (id,familie,sak,fra,til,tekst,token,status,opprettet,sjekk,utloper) VALUES (?,?,?,?,?,?,?,'utkast',?,?,?)`,
    id, s.familie, s.id, fra, til.slice(0, 40), tekst.slice(0, 400), hemmelig(16), naa.toISOString(), null, new Date(sist + 30 * DAG).toISOString());
  return id;
}

// Hun har delt meldingen fra sin egen telefon.
export async function sendt(db, q, s, naa) {
  await db.kjor("UPDATE sporsmal SET status='sendt', sendt=?, sjekk=? WHERE id=? AND status IN ('utkast','sendt')",
    naa.toISOString(), svarfrist(s, naa).toISOString(), q.id);
  if (s.status === "forslag") await endreSak(db, s, { status: "aapen" }, naa);
}

// --- når noen svarer -----------------------------------------------------------
export const SVAR = {
  ja: "Forstått, jeg tar den",
  kalender: "Forstått, og legg den i kalenderen min",
  nei: "Passer ikke",
  annet: "Noe annet",
};
export async function besvar(db, varsle, q, { svar, tekst }, naa) {
  if (!SVAR[svar] || !["utkast", "sendt", "besvart"].includes(q.status)) return false;
  const s = await db.en("SELECT * FROM saker WHERE id=?", q.sak);
  if (!s || s.status === "iboks" || s.status === "droppet") return false;
  const ord = kutt(tekst, 500);
  if (q.svar === svar && (q.svar_tekst ?? null) === ord) return true;           // samme trykk to ganger
  await db.kjor("UPDATE sporsmal SET status='besvart', svar=?, svar_tekst=?, besvart=?, sjekk=NULL WHERE id=?", svar, ord, naa.toISOString(), q.id);
  const ja = svar === "ja" || svar === "kalender", endret = !!q.svar;
  await endreSak(db, s, { eier: ja ? q.til : s.eier === q.til ? null : s.eier, ...(s.status === "forslag" ? { status: "aapen" } : {}) }, naa);
  const hva = s.gjelder ? `${s.gjelder}: ${s.tittel}` : s.tittel;
  const sitat = ord ? ` «${ord}»` : "";
  const linje = ja ? (endret ? `${q.til} har ombestemt seg og tar den likevel.${sitat}` : `${q.til} tar den.${sitat || " Du trenger ikke gjøre noe mer."}`)
    : svar === "nei" ? `${q.til} ${endret ? "har ombestemt seg og kan ikke likevel" : "kan ikke"}.${sitat}`
    : `${q.til} skrev: «${ord ?? "(ingenting)"}»`;
  await tur(db, q.familie, { tekst: linje, kort: [{ t: ja ? "svart" : "ikke", id: q.id }] }, naa);
  await varsle(q.familie, { tittel: ja ? `${q.til} tar den` : svar === "nei" ? `${q.til} kan ikke` : `${q.til} har svart`, tekst: ord ? `${hva}. «${ord}»` : hva });
  return true;
}

// --- hvert minutt -------------------------------------------------------------
export async function hvertMinutt(db, varsle, naa) {
  const iso = naa.toISOString(), gjort = { taushet: 0, sjekk: 0, lukket: 0, rutiner: 0 };

  for (const q of await db.alle("SELECT * FROM sporsmal WHERE status='sendt' AND sjekk IS NOT NULL AND sjekk<=? LIMIT 200", iso)) {
    if (!await db.en("UPDATE sporsmal SET sjekk=NULL WHERE id=? AND sjekk=? RETURNING id", q.id, q.sjekk)) continue;   // en annen tok den
    const s = await db.en("SELECT * FROM saker WHERE id=?", q.sak);
    if (s?.status !== "aapen") continue;
    await tur(db, q.familie, { tekst: `${q.til} har ikke svart ennå. Hva vil du gjøre?`, kort: [{ t: "taushet", id: q.id }] }, naa);
    await varsle(q.familie, { tittel: `${q.til} har ikke svart`, tekst: q.tekst });
    gjort.taushet++;
  }

  for (const s of await db.alle("SELECT * FROM saker WHERE status='aapen' AND sjekk IS NOT NULL AND sjekk<=? LIMIT 200", iso)) {
    if (!await db.en("UPDATE saker SET sjekk=NULL, varslet=? WHERE id=? AND sjekk=? RETURNING id", iso, s.id, s.sjekk)) continue;
    const tekst = paaminnelse(s, naa);
    await tur(db, s.familie, { tekst, kort: [{ t: "paaminnelse", id: s.id }] }, naa);
    await varsle(s.familie, { tittel: s.gjelder ? `${s.gjelder}: ${s.tittel}` : s.tittel, tekst });
    gjort.sjekk++;
  }

  // Avtaler som er over, er i boks. Frister blir liggende til noen sier at det er gjort.
  for (const s of await db.alle("SELECT * FROM saker WHERE status='aapen' AND start IS NOT NULL AND start<=? LIMIT 200", new Date(+naa - 3 * TIME).toISOString())) {
    const over = +new Date(s.slutt ?? s.start) + (s.heldag ? DAG : 0) + 3 * TIME;
    if (over > +naa || (s.frist && +new Date(s.frist) > +naa)) continue;
    await lukk(db, s, "iboks", naa); await rør(db, s.familie, naa); gjort.lukket++;
  }

  gjort.rutiner = await rutiner(db, varsle, naa);
  // Svaret slettes også der det er gjengitt i samtalen.
  for (const q of await db.alle("SELECT id, familie FROM sporsmal WHERE utloper<=? LIMIT 200", iso)) {
    for (const t of ["svart", "ikke"]) await db.kjor("UPDATE turer SET tekst=? WHERE familie=? AND kort=?", "Svaret er slettet.", q.familie, JSON.stringify([{ t, id: q.id }]));
    await db.kjor("DELETE FROM sporsmal WHERE id=?", q.id);
  }
  await db.kjor("DELETE FROM engangslenker WHERE utloper<=?", iso);
  await db.kjor("DELETE FROM koder WHERE utloper<=?", iso);
  await db.kjor("DELETE FROM grenser WHERE utloper<=?", iso);
  return gjort;
}

export function paaminnelse(s, naa) {
  const deler = [];
  if (s.eier) deler.push(`${s.eier} har tatt denne.`);
  if (s.sjekk_tekst) deler.push(s.sjekk_tekst);
  else if (s.frist) {
    const n = dagerTil(s.frist, naa);
    deler.push(n < 0 ? `Fristen gikk ut ${naer(s.frist, naa)}.` : `Fristen er ${naer(s.frist, naa)}.`);
  } else if (s.start) {
    deler.push(`${stor(naer(s.start, naa))}${s.heldag ? "" : ` kl. ${klokke(s.start)}`}: ${s.tittel}.`);
    const med = (s.fakta ? JSON.parse(s.fakta) : []).find(([a]) => /ta med|husk|utstyr/i.test(a));
    if (med) deler.push(`${med[0]}: ${med[1]}.`.replace("..", "."));
  } else deler.push("Du ba meg ta den opp igjen nå.");
  if (s.eier && (s.frist || !s.start)) deler.push("Er den gjort?");
  return deler.join(" ");
}

// --- rutinene: av til hun har sagt ja -----------------------------------------
const UKEDAG = ["søn", "man", "tir", "ons", "tor", "fre", "lør"];
const ANTALL = ["Ingenting", "Én ting", "To ting", "Tre ting", "Fire ting", "Fem ting", "Seks ting"];
export const DAGSETT = { morgen: "man,tir,ons,tor,fre", uke: "søn" };
export const gyldigKlokke = (k) => /^([01]\d|2[0-3])[:.][0-5]\d$/.test(String(k ?? ""));

export async function settRutine(db, familie, { type, aktiv, klokke: k, dager }) {
  if (!DAGSETT[type]) return false;
  const f = await db.en("SELECT * FROM rutiner WHERE familie=? AND type=?", familie, type);
  const kl = gyldigKlokke(k) ? String(k).replace(".", ":") : f?.klokke ?? (type === "uke" ? "19:00" : "07:00");
  const dg = String(dager ?? "").split(",").map((d) => d.trim().toLowerCase()).filter((d) => UKEDAG.includes(d)).join(",") || (f?.dager ?? DAGSETT[type]);
  await db.kjor("INSERT INTO rutiner (familie,type,aktiv,klokke,dager) VALUES (?,?,?,?,?) ON CONFLICT(familie,type) DO UPDATE SET aktiv=excluded.aktiv, klokke=excluded.klokke, dager=excluded.dager",
    familie, type, aktiv ? 1 : 0, kl, dg);
  return true;
}
async function rutiner(db, varsle, naa) {
  const p = deler(naa), i_dag = datonokkel(naa); let n = 0;
  for (const r of await db.alle("SELECT * FROM rutiner WHERE aktiv=1")) {
    const [t, m] = r.klokke.split(":").map(Number), siden = p.time * 60 + p.min - (t * 60 + m);
    if (siden < 0 || siden > 120 || r.sist === i_dag || !r.dager.split(",").includes(UKEDAG[p.ukedag])) continue;
    if (!await db.en("UPDATE rutiner SET sist=? WHERE familie=? AND type=? AND (sist IS NULL OR sist<>?) RETURNING type", i_dag, r.familie, r.type, i_dag)) continue;
    const fra = dagPluss(naa, r.type === "uke" ? 1 : 0, 0), til = dagPluss(naa, r.type === "uke" ? 8 : 1, 0);
    const saker = (await db.alle("SELECT * FROM saker WHERE familie=? AND status='aapen'", r.familie))
      .filter((s) => [s.start, s.frist].some((d) => d && +new Date(d) >= +fra && +new Date(d) < +til))
      .sort((a, b) => (a.start ?? a.frist).localeCompare(b.start ?? b.frist));
    const mengde = ANTALL[saker.length] ?? `${saker.length} ting`;
    const naar = r.type === "uke" ? "neste uke" : "i dag";
    const tekst = (r.type === "uke" ? "" : "God morgen. ") + (saker.length ? `${mengde} ${naar}.` : `Det ligger ingenting her for ${naar}.`);
    await tur(db, r.familie, { tekst, kort: saker.length ? [{ t: "liste", ider: saker.map((s) => s.id) }] : null }, naa);
    await varsle(r.familie, { tittel: saker.length ? `${mengde} ${naar}` : "God morgen", tekst: saker.map((s) => s.tittel).join(" · ") || tekst });
    n++;
  }
  return n;
}
// Forslaget kommer én gang, midt i bruken, og aldri igjen.
export async function kanskjeForeslaaMorgen(db, familie, naa) {
  const f = await db.en("SELECT * FROM familier WHERE id=?", familie);
  if (f.rutine_foreslatt || +naa - +new Date(f.opprettet) < 3 * DAG) return false;
  const { n } = await db.en("SELECT COUNT(*) AS n FROM saker WHERE familie=? AND status IN ('aapen','iboks')", familie);
  if (Number(n) < 5 || await db.en("SELECT type FROM rutiner WHERE familie=? AND type='morgen'", familie)) return false;
  await db.kjor("UPDATE familier SET rutine_foreslatt=? WHERE id=?", naa.toISOString(), familie);
  await tur(db, familie, { tekst: "Vil du ha dagens ting på telefonen hver morgen klokka sju? Jeg begynner ikke med det før du har sagt ja.", kort: [{ t: "rutineforslag" }] }, naa);
  return true;
}
export { dato };
