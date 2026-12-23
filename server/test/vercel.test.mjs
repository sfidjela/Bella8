import test from "node:test"; import a from "node:assert/strict";
process.env.DB_FIL = ":memory:"; process.env.CRON_SECRET = "x"; delete process.env.DATABASE_URL;
const { default: v, rett } = await import("../api/index.mjs");
test("Vercel: omskrevet sti treffer riktig rute, og nøkler i adressen overlever", async () => {
  a.equal(new URL(rett(new Request("https://j.no/api/index?__sti=/app.webmanifest&n=abc")).url).toString(), "https://j.no/app.webmanifest?n=abc");
  a.equal((await v.fetch(new Request("https://j.no/api/index?__sti=/helse"))).status, 200);
  a.match(await (await v.fetch(new Request("https://j.no/"))).text(), /Legg det fra deg/);
  a.equal((await v.fetch(new Request("https://j.no/api/index?__sti=/api/venteliste", { method: "POST", body: '{"epost":"a@b.no"}' }))).status, 200);
  a.equal((await v.fetch(new Request("https://j.no/api/index?__sti=/api/klokke", { headers: { authorization: "Bearer x" } }))).status, 200);
  a.equal((await v.fetch(new Request("https://j.no/../../db.mjs"))).status, 404); a.equal((await v.fetch(new Request("https://j.no/.env"))).status, 404);
});
