import { aapneSqlite, aapnePostgres } from "../db.mjs";
import { lagApp } from "../app.mjs";
import { lagBetaling } from "../betaling.mjs";

export const blokk = (o) => "\n```jajumi\n" + JSON.stringify(o) + "\n```";
export const BASER = { sqlite: () => aapneSqlite(":memory:"), postgres: async () => {
  const { PGlite } = await import("@electric-sql/pglite"); const p = new PGlite();
  return aapnePostgres({ query: async (q, v) => (await p.query(q, v)).rows, lukk: () => p.close() });
} };
// En hel Jajumi med styrbar klokke, en modell som svarer det testen sier, og et nett som bare noterer.
export async function rigg(base = "sqlite", env = {}) {
  const r = { naa: new Date("2027-01-05T09:00:00Z"), modellkall: [], svar: [], nett: [], epost: [] };
  const hent = async (u, o) => { r.nett.push({ u: String(u), o }); return new Response("{}", { status: 201 }); };
  const e = { PILOTKODE: "forst", BASE_URL: "https://jajumi.test", CRON_SECRET: "klokke", TEST: "1", ...env };
  r.db = await BASER[base]();
  r.app = lagApp({ db: r.db, env: e, hent, klokka: () => r.naa, betaling: lagBetaling(e, hent), epost: { klar: !!env.RESEND_NOKKEL, send: async (...a) => { r.epost.push(a); } },
    modell: async (m) => { r.modellkall.push(structuredClone(m)); const s = r.svar.shift(); if (s instanceof Error) throw s; return s ?? "Greit."; } });
  r.kall = async (sti, data, nokkel, hoder = {}) => {
    const x = await r.app(new Request("https://jajumi.test" + sti, { method: data === undefined ? "GET" : "POST", headers: { ...(nokkel ? { authorization: "Bearer " + nokkel } : {}), ...hoder }, body: data === undefined ? undefined : typeof data === "string" ? data : JSON.stringify(data) }));
    const t = await x.text(); let j; try { j = JSON.parse(t); } catch { /* ikke json */ }
    return { kode: x.status, tekst: t, j, hoder: x.headers };
  };
  r.start = async (navn = "Kristin", epost = navn.toLowerCase() + "@test.no") => (await r.kall("/api/start", { navn, epost, godtar: true, kode: "forst" })).j.nokkel;
  r.si = async (n, tekst, svar, bilder) => { r.svar.push(...[svar].flat()); return (await r.kall("/api/melding", { tekst, bilder }, n)); };
  r.gaa = async (iso) => { r.naa = new Date(iso); return r.app.hvertMinutt(); };
  r.varsle = (n) => r.kall("/api/varsler", { endpoint: "https://web.push.apple.com/" + n.slice(0, 8), keys: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" } }, n);
  r.pushet = () => r.nett.filter((x) => x.u.includes("push.apple")).length;
  r.svarPaa = (q, svar, tekst = "") => r.kall(q.lenke.replace("https://jajumi.test", ""), new URLSearchParams({ svar, tekst }).toString());
  return r;
}
export const TUR = { tittel: "Tur til Sognsvann", gjelder: "Emma", start: "2027-01-14T08:30", slutt: "2027-01-14T14:00", sted: "Oppmøte i barnehagen",
  fakta: [["Ta med", "Matpakke; drikke, skift"]], sporsmal: { til: "Marius", tekst: "Kan du levere Emma torsdag 14. januar? Hun må være der senest 08.15." } };
