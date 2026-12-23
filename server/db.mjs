// Lagring. Samme SQL mot SQLite (én fil, for lokal kjøring og egen maskin) og
// Postgres (for Vercel med Supabase eller lignende). Spørsmålstegn er parametere.
import { randomBytes, createHash } from "node:crypto";

const SKJEMA = `
CREATE TABLE IF NOT EXISTS familier (
  id TEXT PRIMARY KEY, opprettet TEXT NOT NULL, endret TEXT NOT NULL, prove_til TEXT NOT NULL,
  betalt_til TEXT, pilot INTEGER NOT NULL DEFAULT 0, stripe_kunde TEXT, stripe_abonnement TEXT,
  kal_token TEXT NOT NULL UNIQUE, rutine_foreslatt TEXT
);
CREATE TABLE IF NOT EXISTS medlemmer (
  id TEXT PRIMARY KEY, familie TEXT NOT NULL, navn TEXT NOT NULL, epost TEXT, opprettet TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS okter (hash TEXT PRIMARY KEY, medlem TEXT NOT NULL, opprettet TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS engangslenker (
  hash TEXT PRIMARY KEY, familie TEXT NOT NULL, medlem TEXT, type TEXT NOT NULL, utloper TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS koder (epost TEXT PRIMARY KEY, hash TEXT NOT NULL, utloper TEXT NOT NULL, forsok INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS turer (
  id TEXT PRIMARY KEY, familie TEXT NOT NULL, medlem TEXT, rolle TEXT NOT NULL,
  tekst TEXT NOT NULL, kort TEXT, tid TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saker (
  id TEXT PRIMARY KEY, familie TEXT NOT NULL, nr INTEGER NOT NULL, status TEXT NOT NULL,
  tittel TEXT NOT NULL, gjelder TEXT, start TEXT, slutt TEXT, heldag INTEGER NOT NULL DEFAULT 0,
  sted TEXT, frist TEXT, fakta TEXT, eier TEXT, sjekk TEXT, sjekk_tekst TEXT,
  varslet TEXT, opprettet TEXT NOT NULL, lukket TEXT, endret TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sporsmal (
  id TEXT PRIMARY KEY, familie TEXT NOT NULL, sak TEXT NOT NULL, fra TEXT NOT NULL, til TEXT NOT NULL,
  tekst TEXT NOT NULL, token TEXT NOT NULL UNIQUE, status TEXT NOT NULL,
  opprettet TEXT NOT NULL, sendt TEXT, sjekk TEXT, svar TEXT, svar_tekst TEXT, besvart TEXT, utloper TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS minne (
  id TEXT PRIMARY KEY, familie TEXT NOT NULL, faktum TEXT NOT NULL, gjetning INTEGER NOT NULL DEFAULT 0, tid TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rutiner (
  familie TEXT NOT NULL, type TEXT NOT NULL, aktiv INTEGER NOT NULL DEFAULT 0,
  klokke TEXT NOT NULL, dager TEXT NOT NULL, sist TEXT, PRIMARY KEY (familie, type)
);
CREATE TABLE IF NOT EXISTS push (
  endepunkt TEXT PRIMARY KEY, familie TEXT NOT NULL, medlem TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, tid TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS venteliste (epost TEXT PRIMARY KEY, tid TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS grenser (nokkel TEXT PRIMARY KEY, antall INTEGER NOT NULL, utloper TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS innstillinger (nokkel TEXT PRIMARY KEY, verdi TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS i_turer ON turer(familie, id);
CREATE INDEX IF NOT EXISTS i_saker ON saker(familie, status);
CREATE INDEX IF NOT EXISTS i_saker_sjekk ON saker(sjekk);
CREATE INDEX IF NOT EXISTS i_sporsmal_sjekk ON sporsmal(sjekk);
CREATE INDEX IF NOT EXISTS i_medlem ON medlemmer(familie);
CREATE INDEX IF NOT EXISTS i_epost ON medlemmer(epost)
`.split(";").map((s) => s.trim()).filter(Boolean);

let teller = 0;
export function nyId() {                                  // sorterbar: nyere id er alltid større
  teller = (teller + 1) % 46656;
  return Date.now().toString(36).padStart(9, "0") + teller.toString(36).padStart(3, "0") + randomBytes(6).toString("hex");
}
export const hemmelig = (n = 24) => randomBytes(n).toString("base64url");
export const hash = (s) => createHash("sha256").update(String(s)).digest("hex");

export async function aapneSqlite(fil) {
  const { DatabaseSync } = await import("node:sqlite");
  const d = new DatabaseSync(fil);
  if (fil !== ":memory:") d.exec("PRAGMA journal_mode = WAL");
  for (const s of SKJEMA) d.exec(s);
  return {
    alle: async (sql, ...p) => d.prepare(sql).all(...p),
    en: async (sql, ...p) => d.prepare(sql).get(...p) ?? null,
    kjor: async (sql, ...p) => { d.prepare(sql).run(...p); },
    lukk: async () => d.close(),
  };
}

// klient: noe med query(sql, params) → rader. Holder både til postgres.js og til testene.
export async function aapnePostgres(klient) {
  const om = (sql) => { let n = 0; return sql.replace(/\?/g, () => "$" + ++n); };
  // Kaldstart: er skjemaet lagt inn før, holder det med ett oppslag.
  const v = hash(SKJEMA.join(";")).slice(0, 12);
  const har = await klient.query("SELECT verdi FROM innstillinger WHERE nokkel='skjema'", []).catch(() => []);
  if (har[0]?.verdi !== v) {
    for (const s of SKJEMA) await klient.query(s, []);
    // Supabase legger ut alt i public på nett. Radsikkerhet uten regler stenger det for alle andre enn oss.
    for (const s of SKJEMA) { const t = s.match(/^CREATE TABLE IF NOT EXISTS (\w+)/)?.[1]; if (t) await klient.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`, []); }
    await klient.query("INSERT INTO innstillinger (nokkel,verdi) VALUES ('skjema',$1) ON CONFLICT(nokkel) DO UPDATE SET verdi=excluded.verdi", [v]);
  }
  return {
    alle: (sql, ...p) => klient.query(om(sql), p),
    en: async (sql, ...p) => (await klient.query(om(sql), p))[0] ?? null,
    kjor: async (sql, ...p) => { await klient.query(om(sql), p); },
    lukk: async () => klient.lukk?.(),
  };
}

export async function aapne(env = process.env) {
  if (!env.DATABASE_URL) return aapneSqlite(env.DB_FIL ?? "./jajumi.db");
  const { default: postgres } = await import("postgres");
  const sql = postgres(env.DATABASE_URL, { max: 3, idle_timeout: 20, prepare: false, onnotice() {} });
  return aapnePostgres({ query: (q, p) => sql.unsafe(q, p), lukk: () => sql.end() });
}

// Én verdi som lages første gang den trengs, og er den samme siden.
export async function fast(db, nokkel, lag) {
  const r = await db.en("SELECT verdi FROM innstillinger WHERE nokkel=?", nokkel);
  if (r) return r.verdi;
  await db.kjor("INSERT INTO innstillinger (nokkel,verdi) VALUES (?,?) ON CONFLICT(nokkel) DO NOTHING", nokkel, await lag());
  return (await db.en("SELECT verdi FROM innstillinger WHERE nokkel=?", nokkel)).verdi;
}

// Teller i et tidsvindu. true = innenfor grensen.
export async function innenfor(db, nokkel, maks, sekunder, naa) {
  const iso = naa.toISOString();
  await db.kjor("DELETE FROM grenser WHERE nokkel=? AND utloper<=?", nokkel, iso);
  const r = await db.en(
    "INSERT INTO grenser (nokkel,antall,utloper) VALUES (?,1,?) ON CONFLICT(nokkel) DO UPDATE SET antall=grenser.antall+1 RETURNING antall",
    nokkel, new Date(+naa + sekunder * 1000).toISOString());
  return Number(r.antall) <= maks;
}
