// Inngangen på Vercel. Alt som ikke er en fil i public/, går hit. Se vercel.json.
import { aapne } from "../db.mjs";
import { lagApp } from "../app.mjs";
import { lagModell } from "../modell.mjs";
import { lagEpost } from "../epost.mjs";
import { lagBetaling } from "../betaling.mjs";

let klar;
const app = () => (klar ??= aapne().then((db) => lagApp({ db, modell: lagModell(), epost: lagEpost(), betaling: lagBetaling() }))
  .catch((e) => { klar = undefined; throw e; }));

// Omskrivingen legger den opprinnelige stien i __sti, så ruten er den samme overalt.
export function rett(req) {
  const u = new URL(req.url), sti = u.searchParams.get("__sti");
  if (sti == null) return req;
  u.searchParams.delete("__sti"); u.pathname = sti;
  return new Request(u, req);
}
export default { fetch: async (req) => (await app())(rett(req)) };
