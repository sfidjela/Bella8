// Kjører Jajumi på egen maskin eller lokalt:  node start.mjs
import { createServer } from "node:http";
import { aapne } from "./db.mjs";
import { lagApp } from "./app.mjs";
import { lagModell } from "./modell.mjs";
import { lagEpost } from "./epost.mjs";
import { lagBetaling } from "./betaling.mjs";

try { process.loadEnvFile(new URL("./.env", import.meta.url)); } catch { /* ingen .env er greit */ }
const env = process.env, PORT = Number(env.PORT ?? 8080);
const app = lagApp({ db: await aapne(env), modell: lagModell(env), epost: lagEpost(env), betaling: lagBetaling(env), env });

createServer(async (inn, ut) => {
  try {
    const biter = []; let n = 0;
    for await (const b of inn) { n += b.length; if (n > 5e6) { ut.writeHead(413).end(); return inn.destroy(); } biter.push(b); }
    const vert = env.BASE_URL ?? `http://${inn.headers.host ?? "localhost:" + PORT}`;
    const hoder = Object.entries(inn.headers).filter(([, v]) => typeof v === "string");
    if (!inn.headers["x-forwarded-for"]) hoder.push(["x-forwarded-for", inn.socket.remoteAddress ?? ""]);
    const r = await app(new Request(new URL(inn.url, vert), { method: inn.method, headers: hoder, body: biter.length ? Buffer.concat(biter) : undefined }));
    ut.writeHead(r.status, Object.fromEntries(r.headers));
    ut.end(inn.method === "HEAD" ? undefined : Buffer.from(await r.arrayBuffer()));
  } catch (e) { console.error(e); if (!ut.headersSent) ut.writeHead(500); ut.end(); }
}).listen(PORT, () => {
  console.log(`Jajumi kjører på ${env.BASE_URL ?? "http://localhost:" + PORT}`);
  console.log(app.mangler.length ? `Siden viser venteliste. Mangler: ${app.mangler.join(", ")}` : "Åpen for salg.");
});
let opptatt = false;
setInterval(async () => { if (opptatt) return; opptatt = true; try { await app.hvertMinutt(); } catch (e) { console.error("klokka:", e.message); } opptatt = false; }, 60_000);
