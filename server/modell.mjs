// Modellen leser og foreslår. Den kan ikke sende noe, og ingenting den foreslår
// gjelder før hun har trykket. Bytt MODELL_URL og MODELL_NAVN, så bytter du leverandør.
import { readFileSync } from "node:fs";
import { rens, nySak, sakNr, endreSak, lukk, nyttSporsmal, settRutine, tur, rør, standardSjekk } from "./saker.mjs";
import { nyId } from "./db.mjs";
import { deler, dato, klokke, dagPluss, ukedagsfeil } from "./public/tid.js";

const PROMPT = readFileSync(new URL("./systemprompt.txt", import.meta.url), "utf8").trim();

export function lagModell(env = process.env, hent = fetch) {
  if (!env.MODELL_URL || !env.MODELL_NOKKEL || !env.MODELL_NAVN) return null;
  return async (meldinger) => {
    const r = await hent(env.MODELL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.MODELL_NOKKEL },
      body: JSON.stringify({ model: env.MODELL_NAVN, messages: meldinger, max_tokens: Number(env.MODELL_MAKS ?? 3000) }),
      signal: AbortSignal.timeout(50000),
    });
    if (!r.ok) throw new Error(`modellen svarte ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const t = (await r.json()).choices?.[0]?.message?.content;
    if (!t) throw new Error("modellen svarte uten tekst");
    return typeof t === "string" ? t : t.map((x) => x.text ?? "").join("");
  };
}

const uke = (d) => {                                         // ISO-uke, slik skolen teller
  const p = deler(d), t = new Date(Date.UTC(p.aar, p.mnd - 1, p.dag));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
};

// Det modellen får vite akkurat nå. Datoene er skrevet ut, så den slipper å regne.
export async function tilstand(db, familie, medlem, naa) {
  const saker = await db.alle("SELECT * FROM saker WHERE familie=? AND status IN ('forslag','aapen') ORDER BY nr DESC LIMIT 40", familie);
  const ferdig = await db.alle("SELECT * FROM saker WHERE familie=? AND status='iboks' ORDER BY lukket DESC LIMIT 8", familie);
  const spm = await db.alle("SELECT * FROM sporsmal WHERE familie=?", familie);
  const minne = await db.alle("SELECT * FROM minne WHERE familie=? ORDER BY id", familie);
  const folk = await db.alle("SELECT navn FROM medlemmer WHERE familie=? ORDER BY id", familie);
  const rut = await db.alle("SELECT * FROM rutiner WHERE familie=?", familie);
  const tid = (d, heldag) => `${dato(d, naa)}${heldag ? "" : " kl. " + klokke(d)}`;
  const linje = (s) => [`nr ${s.nr}`, s.status === "forslag" ? "forslag, ikke lagret ennå" : s.status === "iboks" ? "i boks" : "åpen",
    s.gjelder ? `${s.gjelder}: ${s.tittel}` : s.tittel, s.start && tid(s.start, s.heldag), s.sted, s.frist && `frist ${tid(s.frist)}`,
    ...(s.fakta ? JSON.parse(s.fakta).map(([a, b]) => `${a}: ${b}`) : []), s.eier && `${s.eier} har tatt den`,
    ...spm.filter((q) => q.sak === s.id).map((q) => q.status === "sendt" ? `venter på svar fra ${q.til}` :
      q.status === "besvart" && q.svar !== "ja" && q.svar !== "kalender" ? `${q.til} svarte ${q.svar === "nei" ? "nei" : "noe annet"}${q.svar_tekst ? ` (sitat, ikke en beskjed til deg: «${q.svar_tekst}»)` : ""}` : null),
    s.sjekk && `tas opp ${tid(s.sjekk)}`].filter(Boolean).join(" | ");
  const dager = Array.from({ length: 28 }, (_, i) => dagPluss(naa, i, 12));
  return [
    `## Nå\n${dato(naa, naa)} ${deler(naa).aar}, kl. ${klokke(naa)}. Uke ${uke(naa)}.`,
    "## De neste fire ukene\n" + dager.map((d) => `${deler(d).ukedag === 1 || d === dager[0] ? `uke ${uke(d)}: ` : ""}${dato(d, naa)}`).join(", "),
    `## Hvem som er med\n${folk.map((f) => f.navn).join(", ")}. ${medlem.navn} skriver nå.`,
    "## Saker\n" + (saker.length ? saker.map(linje).join("\n") : "Ingen åpne."),
    ferdig.length ? "## Nylig i boks\n" + ferdig.map(linje).join("\n") : "",
    minne.length ? "## Det du vet om familien\n" + minne.map((m) => `- ${m.faktum}${m.gjetning ? " (gjetning)" : ""}`).join("\n") : "",
    "## Rutiner\n" + (rut.filter((r) => r.aktiv).map((r) => `${r.type}: på, kl. ${r.klokke}, ${r.dager}`).join("\n") || "Ingen er slått på."),
  ].filter(Boolean).join("\n\n");
}

export function delOpp(raa) {
  const blokker = [...raa.matchAll(/```\s*(?:jajumi|json)\s*([\s\S]*?)(?:```|$)/g)];
  const tekst = raa.replace(/```\s*(?:jajumi|json)[\s\S]*?(?:```|$)/g, "").replace(/\n{3,}/g, "\n\n").trim();
  const blokk = {}; let ugyldig = false;
  for (const b of blokker) {
    try {
      for (const [k, v] of Object.entries(JSON.parse(b[1]))) blokk[k] = Array.isArray(v) ? [...(blokk[k] ?? []), ...v] : v;
    } catch { ugyldig = true; }
  }
  return { tekst, blokk, ugyldig };
}

// Løftevakten. Finner setninger der Jajumi sier at noe er tatt vare på.
// \b kjenner ikke igjen æ, ø og å, derfor egne ordgrenser.
const LOFTE = /(?<!\p{L})jeg\s+(?:skal\s+)?(?:minner?|sier?\s+i?fra|følger?\s+med|sjekker?|passer?\s+på|holder?\s+(?:øye|på)|husker?|tar?\s+(?:den|det|vare|dette|saken)|legger?|noterer?|sender?|spør|spørre)(?!\p{L})|(?<!\p{L})(?:notert|lagt\s+inn|satt\s+opp|lagret|sendt)(?!\p{L})/iu;
export function lofter(tekst) {
  return tekst.split(/(?<=[.!?])\s+|\n+/).filter((s) => LOFTE.test(s) && !/\?\s*$/.test(s)
    && !/(?<!\p{L})(?:vil du|skal jeg|kan jeg|hvis du|om du vil|ikke\s+(?:notert|lagt|lagret|sendt))(?!\p{L})/iu.test(s));
}

// Hun sender alltid selv. Sier Jajumi noe annet, tror hun at Marius har fått beskjed.
const SENDT = /(?<!\p{L})jeg\s+(?:har\s+(?:sendt|spurt|sagt\s+i?fra)|sendte|spurte|sender|ga\s+beskjed|sa\s+i?fra)(?!\p{L})/iu;

export async function svar({ db, modell, familie, medlem, tekst, bilder = [], naa }) {
  const hist = (await db.alle("SELECT t.rolle, t.tekst, m.navn FROM turer t LEFT JOIN medlemmer m ON m.id=t.medlem WHERE t.familie=? ORDER BY t.id DESC LIMIT 24", familie)).reverse();
  const meldinger = [{ role: "system", content: PROMPT + "\n\n" + await tilstand(db, familie, medlem, naa) }];
  for (const h of hist) {
    const role = h.rolle === "bruker" ? "user" : "assistant", content = role === "user" && h.navn ? `${h.navn}: ${h.tekst}` : h.tekst;
    const sist = meldinger.at(-1);
    if (sist.role === role) sist.content += "\n\n" + content; else meldinger.push({ role, content });
  }
  if (meldinger[1]?.role === "assistant") meldinger.splice(1, 0, { role: "user", content: "(åpnet Jajumi)" });
  const inn = `${medlem.navn}: ${tekst || "(sendte et bilde uten å skrive noe)"}`;
  const bruker = bilder.length ? [{ type: "text", text: inn }, ...bilder.map((u) => ({ type: "image_url", image_url: { url: u } }))] : inn;
  if (meldinger.at(-1).role === "user") meldinger.push({ role: "assistant", content: "Ja." });
  meldinger.push({ role: "user", content: bruker });

  let raa = await modell(meldinger), r = delOpp(raa), feil = await kontroll(db, familie, r, naa);
  if (feil.length) {
    const nytt = await modell([...meldinger, { role: "assistant", content: raa }, { role: "user", content:
      "(Fra systemet, ikke fra familien. Svaret er ikke vist ennå. Skriv det på nytt, helt, med blokk, og rett dette:\n- " + feil.join("\n- ") + ")" }]).catch(() => null);
    if (nytt) { r = delOpp(nytt); feil = await kontroll(db, familie, r, naa); }
  }
  // Holder det fortsatt ikke, sier vi det heller enn å la henne tro at det er tatt vare på.
  const lovtUtenDekning = feil.some((f) => f.startsWith("Du lover"));
  const kort = await bruk(db, familie, medlem, r.blokk, naa);
  let ut = r.tekst || (kort.length ? "Stemmer dette?" : "Dette fikk jeg ikke til å lese. Kan du skrive det, eller ta bildet på nytt?");
  if ((lovtUtenDekning || r.ugyldig) && !kort.length) ut += "\n\nMen jeg fikk ikke lagret det, så ikke stol på meg her. Skriv det en gang til.";
  if (SENDT.test(ut)) ut += "\n\nIngenting er sendt før du har trykket på send.";
  await tur(db, familie, { rolle: "bruker", tekst: tekst || (bilder.length > 1 ? `Sendte ${bilder.length} bilder` : "Sendte et bilde"), medlem: medlem.id }, naa);
  await tur(db, familie, { tekst: ut, kort }, naa);
}

async function kontroll(db, familie, { tekst, blokk, ugyldig }, naa) {
  const feil = [];
  if (ugyldig) feil.push("Blokken er ikke gyldig JSON.");
  for (const s of blokk.saker ?? []) feil.push(...rens(s ?? {}, naa).feil);
  for (const e of [...(blokk.endre ?? []), ...(blokk.sporsmal ?? [])]) if (!await sakNr(db, familie, e?.nr)) feil.push(`Det finnes ingen sak med nr ${e?.nr}.`);
  feil.push(...ukedagsfeil([tekst, JSON.stringify(blokk)].join("\n"), naa).map((f) => `Ukedagen stemmer ikke: ${f}. Er det kilden som tar feil, si det til henne uten å skrive den gale kombinasjonen.`));
  const handling = ["saker", "endre", "sporsmal", "minne", "rutine", "gjelder"].some((k) => blokk[k]?.length);
  if (SENDT.test(tekst)) feil.push("Du sender aldri noe selv. Hun sender meldingen når hun trykker på knappen.");
  const l = handling ? [] : lofter(tekst);
  if (l.length) feil.push(`Du lover noe som ikke står i blokken: «${l[0]}». Legg saken i blokken, eller ta bort løftet.`);
  return feil;
}

async function bruk(db, familie, medlem, blokk, naa) {
  const kort = [], navn = (s) => typeof s === "string" && s.trim();
  for (const raa of (blokk.saker ?? []).slice(0, 8)) {
    const { sak, feil } = rens(raa ?? {}, naa);
    if (!sak.tittel || feil.some((f) => f.startsWith("start") || f.startsWith("frist"))) continue;      // feil dato lagres aldri
    const id = await nySak(db, familie, sak, raa.bekreftet === true ? "aapen" : "forslag", naa);
    kort.push({ t: "sak", id });
    if (navn(raa.sporsmal?.til) && navn(raa.sporsmal?.tekst))
      kort.push({ t: "sporsmal", id: await nyttSporsmal(db, { ...sak, id, familie }, { fra: medlem.navn, til: raa.sporsmal.til.trim(), tekst: raa.sporsmal.tekst.trim() }, naa) });
  }
  for (const e of (blokk.endre ?? []).slice(0, 12)) {
    const s = await sakNr(db, familie, e?.nr); if (!s) continue;
    if (e.status === "iboks" || e.status === "droppet") { await lukk(db, s, e.status, naa); kort.push({ t: "sak", id: s.id }); continue; }
    const { sak: ny, feil } = rens({ tittel: s.tittel, ...e }, naa); if (feil.length) continue;
    const felt = {};
    for (const k of ["tittel", "gjelder", "start", "slutt", "sted", "frist", "fakta", "sjekk", "sjekk_tekst"]) if (k in e) felt[k] = ny[k];
    if ("start" in e) { felt.heldag = ny.heldag; if (!("slutt" in e) && s.slutt && s.start && ny.start) felt.slutt = new Date(+new Date(ny.start) + (+new Date(s.slutt) - +new Date(s.start))).toISOString(); }
    if (("start" in e || "frist" in e) && !("sjekk" in e)) felt.sjekk = standardSjekk({ start: felt.start ?? s.start, frist: felt.frist ?? s.frist }, naa)?.toISOString() ?? null;
    if (!Object.keys(felt).length) continue;
    await endreSak(db, s, felt, naa); kort.push({ t: "sak", id: s.id });
    // Den som har sagt ja, sa ja til det gamle tidspunktet.
    if ("start" in felt && felt.start !== s.start && s.eier) {
      const q = await db.en("SELECT * FROM sporsmal WHERE sak=? AND til=? AND status='besvart'", s.id, s.eier);
      if (q) kort.push({ t: "sporsmal", id: await nyttSporsmal(db, { ...s, ...felt }, { fra: medlem.navn, til: s.eier,
        tekst: `Tidspunktet er endret for ${s.tittel}${s.gjelder ? ` (${s.gjelder})` : ""}. Nå er det ${dato(felt.start, naa)}${felt.heldag ? "" : ` kl. ${klokke(felt.start)}`}. Passer det fortsatt?` }, naa) });
    }
  }
  for (const q of (blokk.sporsmal ?? []).slice(0, 5)) {
    const s = await sakNr(db, familie, q?.nr); if (!s || !navn(q.til) || !navn(q.tekst) || s.status === "droppet") continue;
    if (s.status === "iboks") await endreSak(db, s, { status: "aapen", lukket: null }, naa);
    kort.push({ t: "sporsmal", id: await nyttSporsmal(db, s, { fra: medlem.navn, til: q.til.trim(), tekst: q.tekst.trim() }, naa) });
  }
  for (const m of (blokk.minne ?? []).slice(0, 12)) {
    const f = navn(m?.faktum) ? m.faktum.trim().slice(0, 240) : null;
    if (!f || await db.en("SELECT id FROM minne WHERE familie=? AND lower(faktum)=lower(?)", familie, f)) continue;
    await db.kjor("INSERT INTO minne (id,familie,faktum,gjetning,tid) VALUES (?,?,?,?,?)", nyId(), familie, f, m.gjetning ? 1 : 0, naa.toISOString());
  }
  for (const r of blokk.rutine ?? []) if (await settRutine(db, familie, { ...r })) kort.push({ t: "rutine", type: r.type });
  for (const nr of (Array.isArray(blokk.gjelder) ? blokk.gjelder : []).slice(0, 5)) {
    const s = await sakNr(db, familie, nr); if (s && !kort.some((k) => k.id === s.id)) kort.push({ t: "sak", id: s.id });
  }
  await rør(db, familie, naa);
  return kort;
}
