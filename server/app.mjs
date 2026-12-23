// Hele produktet som én funksjon: inn med en Request, ut med en Response.
// start.mjs kjører den på egen maskin, api/index.mjs på Vercel.
import { readFile } from "node:fs/promises";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { nyId, hemmelig, hash, innenfor } from "./db.mjs";
import * as S from "./saker.mjs";
import { svar as modellsvar } from "./modell.mjs";
import { lagPush, nokler, gyldigEndepunkt } from "./push.mjs";
import { kalender, enkelt } from "./ics.mjs";
import { svarside, lenkeDod, personvern, vilkar } from "./sider.mjs";
import { tilgang, PRIS, PROVEDAGER } from "./betaling.mjs";
import { dagPluss } from "./public/tid.js";

const DAG = 864e5, MAKS_KROPP = 4.4e6, MAKS_PER_DAG = 80;
class Feil extends Error { constructor(kode, tekst, mer) { super(tekst); this.kode = kode; this.mer = mer; } }
const TYPER = { css: "text/css", js: "text/javascript", woff2: "font/woff2", jpg: "image/jpeg", png: "image/png", txt: "text/plain", svg: "image/svg+xml" };

export function lagApp({ db, modell, epost, betaling, env = process.env, klokka = () => new Date(), hent = fetch }) {
  const varsle = lagPush({ db, kontakt: env.EPOST_KONTAKT ? "mailto:" + env.EPOST_KONTAKT : "https://" + (env.DOMENE ?? "example.com"), hent });

  // Siden selger ikke noe som ikke kan leveres. Mangler én ting, er det venteliste.
  const mangler = Object.entries({ "SALG=apent": env.SALG === "apent", modell: !!modell, "Stripe": betaling.klar, "e-post": epost.klar,
    SELSKAP: !!env.SELSKAP, ORGNR: !!env.ORGNR, EPOST_KONTAKT: !!env.EPOST_KONTAKT, MODELL_LEVERANDOR: !!env.MODELL_LEVERANDOR }).filter(([, v]) => !v).map(([k]) => k);
  const apent = !mangler.length;

  const base = (req) => { if (env.BASE_URL) return env.BASE_URL.replace(/\/$/, ""); const u = new URL(req.url); return u.origin; };
  const hode = (nonce) => ({
    "Content-Security-Policy": `default-src 'none'; script-src 'self'${nonce ? ` 'nonce-${nonce}'` : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Strict-Transport-Security": "max-age=31536000",
  });
  const json = (d, kode = 200) => new Response(JSON.stringify(d), { status: kode, headers: { ...hode(), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" } });
  const html = (t, kode = 200, nonce) => new Response(t, { status: kode, headers: { ...hode(nonce), "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  const fil = async (navn) => { try { return await readFile(new URL("./" + navn, import.meta.url)); } catch { return null; } };
  const side = async (navn, data) => {
    const nonce = randomBytes(12).toString("base64");
    const t = (await fil("web/" + navn)).toString("utf8")
      .replace(/<script id="oppsett" type="application\/json">[^<]*<\/script>/, () => `<script id="oppsett" type="application/json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`)
      .replace(/<script(?=(?: type="module")?>)/g, `<script nonce="${nonce}"`);
    return html(t, 200, nonce);
  };
  const kropp = async (req) => {
    const t = await req.text();
    if (t.length > MAKS_KROPP) throw new Feil(413, "Bildene er for store. Prøv ett om gangen.");
    try { return t ? JSON.parse(t) : {}; } catch { throw new Feil(400, "Ugyldig innhold"); }
  };
  const ip = (req) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "ukjent";
  const grense = async (n, maks, sek, tekst = "Det gikk litt fort. Vent litt og prøv igjen.") => {
    if (!await innenfor(db, n, maks, sek, klokka())) throw new Feil(429, tekst);
  };
  const gyldigEpost = (s) => typeof s === "string" && s.length < 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.trim()) ? s.trim().toLowerCase() : null;
  const navnet = (s) => { const n = typeof s === "string" ? s.trim().replace(/\s+/g, " ").slice(0, 40) : ""; if (!n) throw new Feil(400, "Skriv navnet ditt."); return n; };

  async function innlogget(req) {
    const t = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const o = t && await db.en("SELECT medlem FROM okter WHERE hash=?", hash(t));
    const meg = o && await db.en("SELECT * FROM medlemmer WHERE id=?", o.medlem);
    if (!meg) throw new Feil(401, "Du er ikke logget inn.");
    return { meg, fam: await db.en("SELECT * FROM familier WHERE id=?", meg.familie) };
  }
  const nyOkt = async (medlem) => { const t = hemmelig(); await db.kjor("INSERT INTO okter (hash,medlem,opprettet) VALUES (?,?,?)", hash(t), medlem, klokka().toISOString()); return t; };
  const nyttMedlem = async (familie, navn, ep) => { const id = nyId(); await db.kjor("INSERT INTO medlemmer (id,familie,navn,epost,opprettet) VALUES (?,?,?,?,?)", id, familie, navn, ep, klokka().toISOString()); return id; };

  async function alt(req, meg, fam) {
    const f = fam.id, naa = klokka();
    const [turer, saker, spm, minne, rut, folk, varsler] = await Promise.all([
      db.alle("SELECT t.id,t.rolle,t.tekst,t.kort,t.tid,m.navn FROM turer t LEFT JOIN medlemmer m ON m.id=t.medlem WHERE t.familie=? ORDER BY t.id DESC LIMIT 120", f),
      db.alle("SELECT * FROM saker WHERE familie=? ORDER BY nr DESC LIMIT 300", f),
      db.alle("SELECT * FROM sporsmal WHERE familie=? ORDER BY id", f),
      db.alle("SELECT id,faktum,gjetning FROM minne WHERE familie=? ORDER BY id", f),
      db.alle("SELECT type,aktiv,klokke,dager FROM rutiner WHERE familie=?", f),
      db.alle("SELECT id,navn FROM medlemmer WHERE familie=? ORDER BY id", f),
      db.en("SELECT COUNT(*) AS n FROM push WHERE medlem=?", meg.id),
    ]);
    const b = base(req);
    return {
      versjon: fam.endret, naa: naa.toISOString(), meg: { id: meg.id, navn: meg.navn, epost: meg.epost }, folk,
      turer: turer.reverse().map((t) => ({ ...t, kort: t.kort ? JSON.parse(t.kort) : [] })),
      saker: saker.map((s) => ({ ...s, fakta: s.fakta ? JSON.parse(s.fakta) : [] })),
      sporsmal: spm.map(({ token, familie, ...q }) => ({ ...q, lenke: `${b}/s/${token}`,
        sjekk: q.sjekk ?? (q.status === "utkast" ? S.svarfrist(saker.find((s) => s.id === q.sak) ?? {}, naa).toISOString() : null) })),
      minne, rutiner: rut, tilgang: tilgang(fam, naa), pris: PRIS, betaling: betaling.klar, varsler: Number(varsler.n) > 0,
      kalender: `${b}/kal/${fam.kal_token}.ics`, vapid: (await nokler(db)).offentlig,
    };
  }

  // --- det hun kan gjøre med en sak eller et spørsmål ---
  async function sakHandling(fam, meg, id, b) {
    const s = await S.sak(db, fam.id, id), naa = klokka();
    if (!s) throw new Feil(404, "Fant ikke saken.");
    const h = b.handling;
    if (h === "behold") { if (s.status === "forslag") await S.endreSak(db, s, { status: "aapen" }, naa); await S.kanskjeForeslaaMorgen(db, fam.id, naa); }
    else if (h === "iboks") await S.lukk(db, s, "iboks", naa);
    else if (h === "dropp") await S.lukk(db, s, "droppet", naa);
    else if (h === "aapne") await S.endreSak(db, s, { status: "aapen", lukket: null, sjekk: S.standardSjekk(s, naa)?.toISOString() ?? null }, naa);
    else if (h === "jegtar") {
      await S.endreSak(db, s, { eier: meg.navn, status: "aapen" }, naa);
      await db.kjor("UPDATE sporsmal SET status='trukket', sjekk=NULL WHERE sak=? AND status IN ('utkast','sendt')", s.id);
    } else if (h === "utsett") {
      const d = [1, 2, 7].includes(b.dager) ? dagPluss(naa, b.dager, 9) : null;
      if (!d) throw new Feil(400, "Velg når.");
      await S.endreSak(db, s, { sjekk: d.toISOString(), status: "aapen" }, naa);
    } else if (h === "spor") {
      const til = navnet(b.til);
      const forrige = await db.en("SELECT tekst FROM sporsmal WHERE sak=? ORDER BY id DESC LIMIT 1", s.id);
      const tekst = (typeof b.tekst === "string" && b.tekst.trim()) || (b.gjort ? `Er dette gjort? ${s.gjelder ? s.gjelder + ": " : ""}${s.tittel}` : forrige?.tekst) || `Kan du ta denne? ${s.gjelder ? s.gjelder + ": " : ""}${s.tittel}`;
      const q = await S.nyttSporsmal(db, s, { fra: meg.navn, til, tekst }, naa);
      await S.tur(db, fam.id, { tekst: `Klart til å sendes til ${til}.`, kort: [{ t: "sporsmal", id: q }] }, naa);
    } else throw new Feil(400, "Ukjent handling");
    await S.rør(db, fam.id, naa);
  }
  async function sporsmalHandling(fam, id, b) {
    const q = await db.en("SELECT * FROM sporsmal WHERE familie=? AND id=?", fam.id, id), naa = klokka();
    if (!q) throw new Feil(404, "Fant ikke meldingen.");
    if (b.handling === "sendt") await S.sendt(db, q, await S.sak(db, fam.id, q.sak), naa);
    else if (b.handling === "tekst") {
      const t = String(b.tekst ?? "").trim().slice(0, 400);
      if (t && q.status === "utkast") await db.kjor("UPDATE sporsmal SET tekst=? WHERE id=?", t, q.id);
    } else if (b.handling === "vent") await db.kjor("UPDATE sporsmal SET sjekk=? WHERE id=? AND status='sendt'", dagPluss(naa, 1, 19).toISOString(), q.id);
    else if (b.handling === "trekk") await db.kjor("UPDATE sporsmal SET status='trukket', sjekk=NULL WHERE id=? AND status IN ('utkast','sendt')", q.id);
    else throw new Feil(400, "Ukjent handling");
    await S.rør(db, fam.id, naa);
  }
  async function slett(fam) {
    await betaling.avslutt(fam);
    await db.kjor("DELETE FROM okter WHERE medlem IN (SELECT id FROM medlemmer WHERE familie=?)", fam.id);
    for (const t of ["turer", "saker", "sporsmal", "minne", "rutiner", "push", "engangslenker", "medlemmer"]) await db.kjor(`DELETE FROM ${t} WHERE familie=?`, fam.id);
    await db.kjor("DELETE FROM familier WHERE id=?", fam.id);
  }

  async function api(req, sti, metode) {
    const naa = klokka(), iso = naa.toISOString();
    if (sti === "klokke") {
      const a = Buffer.from(req.headers.get("authorization") ?? ""), r = Buffer.from("Bearer " + (env.CRON_SECRET ?? ""));
      if (!env.CRON_SECRET || a.length !== r.length || !timingSafeEqual(a, r)) throw new Feil(401, "Nei");
      return json(await S.hvertMinutt(db, varsle, naa));
    }
    if (sti === "stripe" && metode === "POST") {
      const h = betaling.les(await req.text(), req.headers.get("stripe-signature"), +naa);
      if (!h) throw new Feil(400, "Ugyldig signatur");
      await betaling.bruk(db, h); return json({ ok: true });
    }
    if (sti === "venteliste" && metode === "POST") {
      await grense("vl:" + ip(req), 10, 3600);
      const ep = gyldigEpost((await kropp(req)).epost); if (!ep) throw new Feil(400, "Sjekk at e-postadressen er riktig.");
      await db.kjor("INSERT INTO venteliste (epost,tid) VALUES (?,?) ON CONFLICT(epost) DO NOTHING", ep, iso); return json({ ok: true });
    }
    if (sti === "start" && metode === "POST") {
      await grense("st:" + ip(req), 10, 3600);
      const b = await kropp(req), pilot = !!env.PILOTKODE && b.kode === env.PILOTKODE;
      if (!pilot && !apent) throw new Feil(403, "Jajumi er ikke åpen for alle ennå. Skriv deg på ventelista, så får du beskjed.");
      const navn = navnet(b.navn), ep = gyldigEpost(b.epost);
      if (!ep) throw new Feil(400, "Sjekk at e-postadressen er riktig.");
      if (b.godtar !== true) throw new Feil(400, "Du må godta vilkårene for å starte.");
      if (await db.en("SELECT id FROM medlemmer WHERE epost=?", ep)) throw new Feil(409, "Den e-postadressen er i bruk. Logg inn i stedet.");
      const fam = nyId();
      await db.kjor("INSERT INTO familier (id,opprettet,endret,prove_til,pilot,kal_token) VALUES (?,?,?,?,?,?)", fam, iso, iso, new Date(+naa + PROVEDAGER * DAG).toISOString(), pilot ? 1 : 0, hemmelig());
      const id = await nyttMedlem(fam, navn, ep);
      await S.tur(db, fam, { tekst: `Hei, ${navn}. Hva er det du ikke har rukket å følge opp? Send et bilde av beskjeden, eller bare skriv det.` }, naa);
      return json({ nokkel: await nyOkt(id) });
    }
    if (sti === "kode" && metode === "POST") {
      const ep = gyldigEpost((await kropp(req)).epost); if (!ep) throw new Feil(400, "Sjekk at e-postadressen er riktig.");
      if (!epost.klar && !env.TEST) throw new Feil(503, "Innlogging med e-post er ikke satt opp ennå. Åpne Jajumi på den gamle telefonen, og velg «Åpne på en annen telefon».");
      await grense("k:" + ip(req), 20, 3600); await grense("k:" + ep, 4, 900);
      if (await db.en("SELECT id FROM medlemmer WHERE epost=?", ep)) {
        const kode = String(randomInt(0, 1e6)).padStart(6, "0");
        await db.kjor("INSERT INTO koder (epost,hash,utloper,forsok) VALUES (?,?,?,0) ON CONFLICT(epost) DO UPDATE SET hash=excluded.hash, utloper=excluded.utloper, forsok=0", ep, hash(ep + kode), new Date(+naa + 9e5).toISOString());
        await epost.send(ep, `${kode} er koden din til Jajumi`, `Koden din er ${kode}. Den virker i et kvarter.\n\nHar du ikke bedt om den, kan du se bort fra denne e-posten.`);
      }
      return json({ ok: true });                                                     // samme svar enten adressen finnes eller ikke
    }
    if (sti === "kode/bruk" && metode === "POST") {
      const b = await kropp(req), ep = gyldigEpost(b.epost) ?? "";
      await grense("kb:" + ip(req), 30, 3600);
      const k = await db.en("UPDATE koder SET forsok=forsok+1 WHERE epost=? AND utloper>? AND forsok<5 RETURNING hash", ep, iso);
      if (!k || k.hash !== hash(ep + String(b.kode ?? "").replace(/\D/g, ""))) throw new Feil(400, "Koden stemmer ikke, eller så er den for gammel.");
      await db.kjor("DELETE FROM koder WHERE epost=?", ep);
      return json({ nokkel: await nyOkt((await db.en("SELECT id FROM medlemmer WHERE epost=? ORDER BY id", ep)).id) });
    }
    if (sti.startsWith("inn/")) {
      await grense("inn:" + ip(req), 40, 3600);
      const h = hash(sti.slice(4)), l = await db.en("SELECT * FROM engangslenker WHERE hash=? AND utloper>?", h, iso);
      if (!l) throw new Feil(404, "Lenken er brukt opp eller for gammel. Be om en ny.");
      if (metode === "GET") return json({ type: l.type, fra: (await db.en("SELECT navn FROM medlemmer WHERE familie=? ORDER BY id", l.familie)).navn });
      const b = await kropp(req), navn = l.type === "bli_med" ? navnet(b.navn) : null;
      if (l.type === "bli_med" && b.godtar !== true) throw new Feil(400, "Du må godta vilkårene for å bli med.");
      if (!await db.en("DELETE FROM engangslenker WHERE hash=? RETURNING hash", h)) throw new Feil(404, "Lenken er brukt opp.");
      const medlem = l.medlem ?? await nyttMedlem(l.familie, navn, gyldigEpost(b.epost));
      if (navn) await S.tur(db, l.familie, { tekst: `${navn} er med nå. Dere ser det samme her.` }, naa);
      return json({ nokkel: await nyOkt(medlem) });
    }

    const { meg, fam } = await innlogget(req);
    if (sti === "versjon") return json({ versjon: fam.endret });
    if (sti === "alt") return json(await alt(req, meg, fam));
    if (sti === "eksport") {
      const { vapid, kalender: _, versjon, ...d } = await alt(req, meg, fam);
      d.turer = await db.alle("SELECT rolle,tekst,tid FROM turer WHERE familie=? ORDER BY id", fam.id);
      d.saker = await db.alle("SELECT * FROM saker WHERE familie=? ORDER BY nr", fam.id);
      return new Response(JSON.stringify(d, null, 2), { headers: { ...hode(), "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="jajumi.json"' } });
    }
    if (metode !== "POST") throw new Feil(404, "Finnes ikke");
    if (sti === "melding") {
      if (tilgang(fam, naa).status === "utlopt") throw new Feil(402, "Prøvetiden er over. Du kan lese alt, men ikke legge fra deg noe nytt.");
      if (!modell) throw new Feil(503, "Jajumi er ikke koblet til noen som kan lese ennå.");
      const b = await kropp(req), tekst = String(b.tekst ?? "").trim().slice(0, 6000);
      const bilder = (Array.isArray(b.bilder) ? b.bilder : []).slice(0, 4).filter((u) => typeof u === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(u));
      if (!tekst && !bilder.length) throw new Feil(400, "Skriv noe, eller velg et bilde.");
      await grense("m:" + fam.id, MAKS_PER_DAG, 86400, "Det er kommet mye på én dag, så jeg må ta en pause. Prøv igjen i morgen.");
      try { await modellsvar({ db, modell, familie: fam.id, medlem: meg, tekst, bilder, naa }); }
      catch (e) { console.error("modellen:", e.message); throw new Feil(502, "Jeg fikk ikke lest det nå. Det du skrev, ligger fortsatt i feltet. Prøv igjen."); }
      return json(await alt(req, meg, await db.en("SELECT * FROM familier WHERE id=?", fam.id)));
    }
    const b = await kropp(req), [del, id, hva] = sti.split("/");
    if (del === "sak" && id) await sakHandling(fam, meg, id, b);
    else if (del === "sporsmal" && id) await sporsmalHandling(fam, id, b);
    else if (del === "minne" && id && hva === "slett") { await db.kjor("DELETE FROM minne WHERE familie=? AND id=?", fam.id, id); await S.rør(db, fam.id, naa); }
    else if (sti === "rutine") {
      if (!await S.settRutine(db, fam.id, { type: b.type, aktiv: !!b.aktiv, klokke: b.klokke, dager: b.dager })) throw new Feil(400, "Ukjent rutine");
      await db.kjor("UPDATE familier SET rutine_foreslatt=COALESCE(rutine_foreslatt,?) WHERE id=?", iso, fam.id); await S.rør(db, fam.id, naa);
    } else if (sti === "varsler") {
      if (!gyldigEndepunkt(b.endpoint) || !b.keys?.p256dh || !b.keys?.auth) throw new Feil(400, "Telefonen ga ikke en gyldig adresse for varsler.");
      await db.kjor("INSERT INTO push (endepunkt,familie,medlem,p256dh,auth,tid) VALUES (?,?,?,?,?,?) ON CONFLICT(endepunkt) DO UPDATE SET familie=excluded.familie, medlem=excluded.medlem, p256dh=excluded.p256dh, auth=excluded.auth",
        b.endpoint, fam.id, meg.id, b.keys.p256dh, b.keys.auth, iso);
      await S.rør(db, fam.id, naa);
    } else if (sti === "varsler/av") { await db.kjor("DELETE FROM push WHERE medlem=?", meg.id); await S.rør(db, fam.id, naa); }
    else if (sti === "varsler/prov") return json({ levert: await varsle(fam.id, { tittel: "Det virker", tekst: "Slik sier jeg fra når noe trenger deg." }) });
    else if (sti === "lenke") {
      const type = b.type === "bli_med" ? "bli_med" : "nytelefon", t = hemmelig(16);
      await db.kjor("INSERT INTO engangslenker (hash,familie,medlem,type,utloper) VALUES (?,?,?,?,?)", hash(t), fam.id, type === "bli_med" ? null : meg.id, type, new Date(+naa + (type === "bli_med" ? 7 * DAG : 9e5)).toISOString());
      return json({ lenke: `${base(req)}/inn/${t}` });
    } else if (sti === "betal") { if (!betaling.klar) throw new Feil(503, "Betaling er ikke satt opp ennå."); return json({ lenke: await betaling.kasse(fam, meg.epost, base(req)) }); }
    else if (sti === "abonnement") { if (!betaling.klar || !fam.stripe_kunde) throw new Feil(400, "Du har ikke noe abonnement."); return json({ lenke: await betaling.portal(fam, base(req)) }); }
    else if (sti === "loggut") { await db.kjor("DELETE FROM okter WHERE hash=?", hash((req.headers.get("authorization") ?? "").slice(7))); return json({ ok: true }); }
    else if (sti === "slett") { if (b.bekreft !== "slett alt") throw new Feil(400, "Bekreft først."); await slett(fam); return json({ ok: true }); }
    else throw new Feil(404, "Finnes ikke");
    return json(await alt(req, meg, await db.en("SELECT * FROM familier WHERE id=?", fam.id)));
  }

  async function svarrute(req, sti, metode, url) {
    const [token, avtale] = sti.split("/"), naa = klokka();
    const q = token && await db.en("SELECT * FROM sporsmal WHERE token=? AND utloper>?", token, naa.toISOString());
    const s = q && await db.en("SELECT * FROM saker WHERE id=?", q.sak);
    if (!s) return html(lenkeDod(), 404);
    if (avtale === "avtale.ics" && s.start) return new Response(enkelt(s), { headers: { ...hode(), "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="avtale.ics"' } });
    if (metode === "POST") {                                                            // bare et trykk svarer, aldri at lenken åpnes
      await grense("s:" + token, 20, 3600);
      const f = new URLSearchParams(await req.text());
      if (!await S.besvar(db, varsle, q, { svar: f.get("svar"), tekst: f.get("tekst") }, naa) && !["iboks", "droppet"].includes(s.status)) throw new Feil(400, "Ukjent svar");
      return new Response(null, { status: 303, headers: { ...hode(), Location: `/s/${token}` } });
    }
    return html(svarside(q, s, naa, { endre: url.searchParams.has("endre") }));
  }

  async function rute(req) {
    const url = new URL(req.url), sti = decodeURIComponent(url.pathname), metode = req.method === "HEAD" ? "GET" : req.method;
    if (sti.startsWith("/api/")) return api(req, sti.slice(5), metode);
    if (sti.startsWith("/s/")) return svarrute(req, sti.slice(3), metode, url);
    if (metode !== "GET") throw new Feil(405, "Nei");
    if (sti === "/") return side("index.html", { salg: apent ? "apent" : "venteliste", selskap: env.SELSKAP ?? null, orgnr: env.ORGNR ?? null, epost: env.EPOST_KONTAKT ?? null });
    if (sti === "/app" || sti === "/start" || sti.startsWith("/inn/")) return side("app.html", { salg: apent ? "apent" : "venteliste", pilot: !!env.PILOTKODE, epost: epost.klar || !!env.TEST, pris: PRIS, provedager: PROVEDAGER });
    if (sti === "/app.webmanifest") {                                                   // på iPhone deler ikke ikonet lager med Safari, så nøkkelen følger med
      const n = url.searchParams.get("n") ?? "";
      return new Response(JSON.stringify({ name: "Jajumi", short_name: "Jajumi", lang: "nb", start_url: "/app" + (/^[\w-]{20,60}$/.test(n) ? "?n=" + n : ""), scope: "/", id: "/app",
        display: "standalone", background_color: "#FBFAF6", theme_color: "#2E4036", icons: [192, 512].map((x) => ({ src: `/ikon-${x}.png`, sizes: `${x}x${x}`, type: "image/png", purpose: "any maskable" })) }),
        { headers: { ...hode(), "Content-Type": "application/manifest+json", "Cache-Control": "no-store" } });
    }
    if (sti === "/personvern") return html(personvern(env));
    if (sti === "/vilkar") return html(vilkar(env));
    if (sti === "/helse") { await db.en("SELECT 1 AS n"); return json({ ok: true, salg: apent ? "apent" : "venteliste", mangler }); }
    const k = sti.match(/^\/kal\/([\w-]{20,60})\.ics$/);
    if (k) {
      const f = await db.en("SELECT id FROM familier WHERE kal_token=?", k[1]);
      if (!f) throw new Feil(404, "Ukjent kalender");
      return new Response(kalender(await db.alle("SELECT * FROM saker WHERE familie=? AND status IN ('aapen','iboks') ORDER BY start", f.id)), { headers: { ...hode(), "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-cache" } });
    }
    const m = sti.match(/^\/((?:bilder\/|skrift\/)?[\w-]+(?:x\d+)?\.(css|js|woff2|jpg|png|txt|svg))$/);
    const innhold = m && await fil("public/" + m[1]);
    if (innhold) return new Response(innhold, { headers: { ...hode(), "Content-Type": TYPER[m[2]] + (["css", "js", "txt"].includes(m[2]) ? "; charset=utf-8" : ""), "Cache-Control": m[2] === "woff2" || m[2] === "jpg" ? "public, max-age=604800" : "no-cache" } });
    return html(lenkeDod().replaceAll("Lenken virker ikke lenger", "Siden finnes ikke").replace("Ta kontakt med den som sendte den.", '<a href="/">Til forsiden</a>'), 404);
  }

  const app = async (req) => {
    try { return await rute(req); }
    catch (e) {
      if (!(e instanceof Feil)) { console.error(e); e = new Feil(500, "Noe gikk galt hos oss. Prøv igjen om litt."); }
      return json({ feil: e.message, ...e.mer }, e.kode);
    }
  };
  app.hvertMinutt = () => S.hvertMinutt(db, varsle, klokka());
  app.mangler = mangler;
  return app;
}
