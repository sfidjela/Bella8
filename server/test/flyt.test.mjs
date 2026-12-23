import test from "node:test"; import a from "node:assert/strict"; import { createHmac } from "node:crypto";
import { rigg, blokk, BASER, TUR } from "./hjelp.mjs";
const siste = (d) => d.turer.at(-1);

for (const base of Object.keys(BASER)) test(base, { concurrency: false }, async (t) => {
  const klar = async (env) => { const r = await rigg(base, env); t.after(() => r.db.lukk()); return r; };
  const medTur = async () => { const r = await klar(), n = await r.start(); await r.varsle(n); const d = (await r.si(n, "kan du ta denne?", "Turen er torsdag 14. januar." + blokk({ saker: [TUR] }))).j; return { r, n, d, s: d.saker[0], q: d.sporsmal[0], alt: async () => (await r.kall("/api/alt", undefined, n)).j }; };

  await t.test("siden er stengt til alt er på plass, men ventelista virker", async () => {
    const r = await klar({ SALG: "apent" });
    a.equal((await r.kall("/helse")).j.salg, "venteliste");
    a.equal((await r.kall("/api/start", { navn: "X", epost: "x@test.no", godtar: true })).kode, 403);
    a.equal((await r.kall("/api/venteliste", { epost: "Mor@Test.no" })).kode, 200); a.equal((await r.kall("/api/venteliste", { epost: "tull" })).kode, 400);
    a.equal((await r.db.en("SELECT epost FROM venteliste")).epost, "mor@test.no");
    a.match((await r.kall("/")).tekst, /"salg":"venteliste"/);
  });

  await t.test("ingenting gjelder før hun har trykket", async () => {
    const { r, n, s, q, d } = await medTur();
    a.equal(s.status, "forslag"); a.equal(q.status, "utkast"); a.equal(r.pushet(), 0);
    const kal = d.kalender.replace("https://jajumi.test", "");
    a.doesNotMatch((await r.kall(kal)).tekst, /VEVENT/);
    await r.gaa("2027-01-13T19:00:00Z"); a.equal(r.pushet(), 0);
    r.naa = new Date("2027-01-05T09:05:00Z");
    a.equal((await r.kall(`/api/sak/${s.id}`, { handling: "behold" }, n)).j.saker[0].status, "aapen");
    a.match((await r.kall(kal)).tekst, /SUMMARY:Emma: Tur til Sognsvann/);
  });

  await t.test("Marius tar den: hun får beskjed, og ingen maser etterpå", async () => {
    const { r, n, q, alt } = await medTur();
    let d = (await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n)).j;
    a.equal(d.saker[0].status, "aapen"); a.equal(d.sporsmal[0].sjekk, "2027-01-05T18:00:00.000Z");           // i kveld kl. 19
    const side = await r.kall(q.lenke.replace("https://jajumi.test", ""));
    a.match(side.tekst, /Kristin spør deg/); a.match(side.tekst, /<title>Kan du svare\?<\/title>/); a.doesNotMatch(side.tekst.split("</head>")[0], /Emma|Sognsvann/);
    a.equal((await alt()).sporsmal[0].status, "sendt");                                                         // å åpne lenken er ikke et svar
    a.equal((await r.svarPaa(q, "kalender")).kode, 303);
    d = await alt(); a.equal(d.saker[0].eier, "Marius"); a.match(siste(d).tekst, /^Marius tar den\. Du trenger ikke gjøre noe mer\.$/); a.equal(r.pushet(), 1);
    a.match((await r.kall(q.lenke.replace("https://jajumi.test", ""))).tekst, /Legg den i kalenderen/);
    a.match((await r.kall(q.lenke.replace("https://jajumi.test", "") + "/avtale.ics")).tekst, /DTSTART:20270114T073000Z/);
    const g = await r.gaa("2027-01-05T18:01:00Z"); a.equal(g.taushet, 0); a.equal(r.pushet(), 1);
  });

  await t.test("Marius svarer ikke: det sies fra én gang, og hun får valg", async () => {
    const { r, n, s, q, alt } = await medTur(); await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n);
    a.equal((await r.gaa("2027-01-05T17:59:00Z")).taushet, 0); a.equal((await r.gaa("2027-01-05T18:00:00Z")).taushet, 1); a.equal((await r.gaa("2027-01-05T18:01:00Z")).taushet, 0);
    let d = await alt(); a.equal(siste(d).tekst, "Marius har ikke svart ennå. Hva vil du gjøre?"); a.equal(siste(d).kort[0].t, "taushet"); a.equal(r.pushet(), 1);
    await r.kall(`/api/sporsmal/${q.id}`, { handling: "vent" }, n); a.equal((await r.gaa("2027-01-06T18:00:00Z")).taushet, 1);
    d = (await r.kall(`/api/sak/${s.id}`, { handling: "spor", til: "Mormor" }, n)).j; const m = d.sporsmal.find((x) => x.til === "Mormor"); a.equal(m.tekst, TUR.sporsmal.tekst); a.equal(m.status, "utkast");
    await r.svarPaa(q, "ja"); a.equal((await alt()).saker[0].eier, "Marius");                                    // et sent svar gjelder fortsatt
  });

  await t.test("Marius kan ikke, og ombestemmer seg", async () => {
    const { r, n, s, q, alt } = await medTur(); await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n);
    await r.svarPaa(q, "nei", "Er i Bergen. <b>Fredag</b> går"); let d = await alt();
    a.equal(siste(d).tekst, "Marius kan ikke. «Er i Bergen. <b>Fredag</b> går»"); a.equal(siste(d).kort[0].t, "ikke"); a.equal(d.saker[0].eier, null);
    a.doesNotMatch((await r.kall(q.lenke.replace("https://jajumi.test", ""))).tekst, /<b>Fredag/);
    await r.svarPaa(q, "ja"); d = await alt(); a.match(siste(d).tekst, /^Marius har ombestemt seg og tar den likevel/); a.equal(d.saker[0].eier, "Marius");
    await r.kall(`/api/sak/${s.id}`, { handling: "iboks" }, n); a.match((await r.kall(q.lenke.replace("https://jajumi.test", ""))).tekst, /Denne er ordnet/);
  });

  await t.test("to spørsmål til samme person havner på hver sin sak", async () => {
    const { r, n, q, alt } = await medTur();
    const d = (await r.si(n, "og fredag", "Klart." + blokk({ saker: [{ tittel: "Hente Jakob", start: "2027-01-15T16:00", sporsmal: { til: "Marius", tekst: "Kan du hente Jakob?" } }] }))).j, q2 = d.sporsmal.find((x) => x.id !== q.id);
    for (const x of [q, q2]) await r.kall(`/api/sporsmal/${x.id}`, { handling: "sendt" }, n);
    await r.svarPaa(q, "ja"); const e = await alt(); a.equal(e.saker.find((x) => x.id === q.sak).eier, "Marius"); a.equal(e.saker.find((x) => x.id === q2.sak).eier, null);
  });

  await t.test("to klokker samtidig gir ikke to beskjeder", async () => {
    const { r, n, q } = await medTur(); await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n); r.naa = new Date("2027-01-05T18:00:00Z");
    const g = await Promise.all([r.app.hvertMinutt(), r.app.hvertMinutt(), r.app.hvertMinutt()]); a.equal(g.reduce((s, x) => s + x.taushet, 0), 1); a.equal(r.pushet(), 1);
  });

  await t.test("en frist langt fram blir tatt opp igjen", async () => {
    const r = await klar(), n = await r.start(); await r.varsle(n);
    const d = (await r.si(n, "minn meg på sommer-SFO 15. mars", "Jeg tar den opp igjen mandag 15. mars." + blokk({ saker: [{ tittel: "Melde på sommer-SFO", gjelder: "Jakob", frist: "2027-04-01", sjekk: "2027-03-15T09:00", bekreftet: true }] }))).j;
    a.equal(d.saker[0].status, "aapen"); a.equal(r.modellkall.length, 1);
    a.equal((await r.gaa("2027-03-15T07:59:00Z")).sjekk, 0); a.equal((await r.gaa("2027-03-15T08:00:00Z")).sjekk, 1); a.equal(r.pushet(), 1);
    let e = (await r.kall("/api/alt", undefined, n)).j; a.equal(siste(e).tekst, "Fristen er torsdag 1. april.");
    await r.kall(`/api/sak/${d.saker[0].id}`, { handling: "utsett", dager: 7 }, n); a.equal((await r.gaa("2027-03-22T08:01:00Z")).sjekk, 1);
    await r.kall(`/api/sak/${d.saker[0].id}`, { handling: "iboks" }, n); a.equal((await r.gaa("2027-03-31T18:00:00Z")).sjekk, 0);
  });

  await t.test("avtaler som er over, legger seg selv i boks", async () => {
    const { r, n, s, alt } = await medTur(); await r.kall(`/api/sak/${s.id}`, { handling: "behold" }, n);
    await r.gaa("2027-01-14T15:00:00Z"); a.equal((await alt()).saker[0].status, "aapen"); await r.gaa("2027-01-14T16:30:00Z"); a.equal((await alt()).saker[0].status, "iboks");
  });

  await t.test("et løfte uten sak bak seg når aldri fram uimotsagt", async () => {
    const r = await klar(), n = await r.start();
    let d = (await r.si(n, "minn meg på tannlegen mandag", ["Jeg minner deg på det mandag.", "Klart." + blokk({ saker: [{ tittel: "Ringe tannlegen", sjekk: "2027-01-11T09:00", bekreftet: true }] })])).j;
    a.equal(r.modellkall.length, 2); a.equal(d.saker.length, 1);
    d = (await r.si(n, "og frisøren", ["Jeg minner deg på det.", "Jeg minner deg på det."])).j;
    a.match(siste(d).tekst, /fikk ikke lagret det/); a.equal(d.saker.length, 1);
  });

  await t.test("den kan ikke påstå at den har sendt noe", async () => {
    const r = await klar(), n = await r.start(), t1 = "Jeg har sendt meldingen til Marius." + blokk({ saker: [TUR] });
    const d = (await r.si(n, "spør marius", [t1, t1])).j; a.equal(r.modellkall.length, 2); a.match(siste(d).tekst, /Ingenting er sendt før du har trykket/); a.equal(d.sporsmal[0].status, "utkast");
  });

  await t.test("gale datoer og ødelagt svar lagres ikke", async () => {
    const r = await klar(), n = await r.start();
    let d = (await r.si(n, "x", ["Dugnad fredag 14. januar." + blokk({ saker: [{ tittel: "Dugnad", start: "2027-01-14" }] }), "Dugnad torsdag 14. januar." + blokk({ saker: [{ tittel: "Dugnad", start: "2027-01-14" }] })])).j;
    a.match(siste(d).tekst, /torsdag/); a.match(r.modellkall[1].at(-1).content, /14\. januar 2027 er en torsdag/);
    d = (await r.si(n, "y", ["Ja." + blokk({ saker: [{ tittel: "Tull", start: "2027-02-31" }] }), "Ja." + blokk({ saker: [{ tittel: "Tull", start: "2027-02-31" }] })])).j; a.equal(d.saker.length, 1);
    d = (await r.si(n, "z", ["Hei\n```jajumi\n{\"saker\":[{", "Hei\n```jajumi\n{\"saker\":[{"])).j; a.match(siste(d).tekst, /ikke lagret/); a.doesNotMatch(siste(d).tekst, /```/);
    const f = await r.si(n, "nettbrudd", new Error("nede")); a.equal(f.kode, 502); a.ok(!(await r.kall("/api/alt", undefined, n)).j.turer.some((x) => x.tekst === "nettbrudd"));
  });

  await t.test("modellen får se kalenderen, svarene og bildet", async () => {
    const { r, n, q } = await medTur(); await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n);
    await r.si(n, "hva skjer neste uke", "Torsdag 14. januar er det tur.", ["data:image/jpeg;base64,AAAA", "https://ond.no/x.jpg"]);
    const m = r.modellkall.at(-1); a.match(m[0].content, /Emma: Tur til Sognsvann \| torsdag 14\. januar kl\. 08\.30/); a.match(m[0].content, /venter på svar fra Marius/); a.match(m[0].content, /uke 2: mandag 11\. januar/);
    a.equal(m.at(-1).content.filter((x) => x.type === "image_url").length, 1);
    a.ok(m.every((x, i) => i < 2 || x.role !== m[i - 1].role));
  });

  await t.test("nytt tidspunkt spør den som alt har sagt ja", async () => {
    const { r, n, q } = await medTur(); await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n); await r.svarPaa(q, "ja");
    const d = (await r.si(n, "turen er flyttet til fredag", "Flyttet til fredag 15. januar." + blokk({ endre: [{ nr: 1, start: "2027-01-15T08:30" }] }))).j;
    a.equal(d.saker[0].start, "2027-01-15T07:30:00.000Z"); a.equal(d.saker[0].slutt, "2027-01-15T13:00:00.000Z"); const u = d.sporsmal.find((x) => x.status === "utkast"); a.equal(u.til, "Marius"); a.match(u.tekst, /fredag 15\. januar kl\. 08\.30/);
  });

  await t.test("rutiner er av til hun sier ja, og foreslås bare én gang", async () => {
    const r = await klar(), n = await r.start(); await r.varsle(n);
    for (let i = 0; i < 6; i++) { const d = (await r.si(n, "x", "Ok." + blokk({ saker: [{ tittel: "Ting " + i, start: "2027-01-12T10:00" }] }))).j; r.naa = new Date(+r.naa + 864e5); await r.kall(`/api/sak/${d.saker[0].id}`, { handling: "behold" }, n); }
    let d = (await r.kall("/api/alt", undefined, n)).j; a.equal(d.turer.filter((x) => x.kort[0]?.t === "rutineforslag").length, 1);
    r.nett.length = 0; a.equal((await r.gaa("2027-01-12T06:01:00Z")).rutiner, 0);
    await r.kall("/api/rutine", { type: "morgen", aktiv: true, klokke: "07:15" }, n); a.equal((await r.gaa("2027-01-12T06:10:00Z")).rutiner, 0); a.equal((await r.gaa("2027-01-12T06:15:00Z")).rutiner, 1); a.equal((await r.gaa("2027-01-12T06:16:00Z")).rutiner, 0);
    d = (await r.kall("/api/alt", undefined, n)).j; a.equal(siste(d).tekst, "God morgen. Seks ting i dag."); a.equal((await r.gaa("2027-01-16T06:15:00Z")).rutiner, 0);     // lørdag
    await r.kall("/api/rutine", { type: "morgen", aktiv: false }, n); a.equal((await r.gaa("2027-01-18T06:15:00Z")).rutiner, 0);
  });

  await t.test("prøvetiden, betalingen, og det hun alt har bedt om", async () => {
    const r = await klar({ STRIPE_NOKKEL: "sk", STRIPE_WEBHOOK: "whsec" }), n = await r.start(); await r.db.kjor("UPDATE familier SET pilot=0"); await r.varsle(n);
    await r.si(n, "x", "Ok." + blokk({ saker: [{ tittel: "Frist", frist: "2027-02-10", bekreftet: true }] }));
    r.naa = new Date("2027-01-20T09:00:00Z"); a.equal((await r.si(n, "mer", [])).kode, 402); a.equal((await r.gaa("2027-02-09T17:00:00Z")).sjekk, 1); a.equal(r.pushet(), 1);
    const fam = (await r.db.en("SELECT id FROM familier")).id, send = (o, nokkel = "whsec") => { const t2 = Math.floor(+r.naa / 1000), b = JSON.stringify(o); return r.kall("/api/stripe", b, undefined, { "stripe-signature": `t=${t2},v1=${createHmac("sha256", nokkel).update(`${t2}.${b}`).digest("hex")}` }); };
    const betalt = { type: "invoice.paid", data: { object: { customer: "cus", parent: { subscription_details: { metadata: { familie: fam } } }, lines: { data: [{ period: { end: Math.floor(+r.naa / 1000) + 30 * 86400 } }] } } } };
    a.equal((await send(betalt, "feil")).kode, 400); a.equal((await r.si(n, "mer", [])).kode, 402);
    await send({ type: "checkout.session.completed", data: { object: { client_reference_id: fam, customer: "cus", subscription: "sub" } } }); a.equal((await send(betalt)).kode, 200);
    a.equal((await r.si(n, "mer", "Greit.")).kode, 200); a.equal((await r.kall("/api/alt", undefined, n)).j.tilgang.status, "betalt");
  });

  await t.test("familier ser aldri hverandre, og alt kan slettes", async () => {
    const { r, n, s, q } = await medTur(), b = await r.start("Hanne");
    for (const [u, o] of [[`/api/sak/${s.id}`, { handling: "iboks" }], [`/api/sporsmal/${q.id}`, { handling: "sendt" }]]) a.equal((await r.kall(u, o, b)).kode, 404);
    a.equal((await r.kall("/api/alt", undefined, b)).j.saker.length, 0); a.equal((await r.kall("/api/alt")).kode, 401); a.equal((await r.kall("/api/klokke")).kode, 401);
    a.equal((await r.kall("/api/varsler", { endpoint: "https://169.254.169.254/", keys: { p256dh: "x", auth: "y" } }, n)).kode, 400);
    a.equal((await r.kall("/api/slett", {}, n)).kode, 400); a.equal((await r.kall("/api/slett", { bekreft: "slett alt" }, n)).kode, 200);
    a.equal((await r.kall("/api/alt", undefined, n)).kode, 401); a.equal((await r.kall(q.lenke.replace("https://jajumi.test", ""))).kode, 404);
    for (const tab of ["turer", "saker", "sporsmal", "minne", "push"]) a.equal(Number((await r.db.en(`SELECT COUNT(*) AS n FROM ${tab} WHERE familie NOT IN (SELECT id FROM familier)`)).n), 0, tab);
    a.equal((await r.kall("/api/alt", undefined, b)).kode, 200);
  });

  await t.test("innlogging med kode, og lenker som virker én gang", async () => {
    const r = await klar(), n = await r.start();
    await r.kall("/api/kode", { epost: "kristin@test.no" }); await r.kall("/api/kode", { epost: "ukjent@test.no" }); a.equal(r.epost.length, 1); const kode = r.epost[0][1].slice(0, 6);
    a.equal((await r.kall("/api/kode/bruk", { epost: "kristin@test.no", kode: "000000" === kode ? "111111" : "000000" })).kode, 400); const n2 = (await r.kall("/api/kode/bruk", { epost: "kristin@test.no", kode })).j.nokkel; a.ok(n2); a.equal((await r.kall("/api/kode/bruk", { epost: "kristin@test.no", kode })).kode, 400);
    const sti = (await r.kall("/api/lenke", { type: "bli_med" }, n)).j.lenke.split("/inn/")[1]; a.equal((await r.kall("/api/inn/" + sti)).j.fra, "Kristin");
    const m = (await r.kall("/api/inn/" + sti, { navn: "Marius", godtar: true })).j.nokkel; a.equal((await r.kall("/api/inn/" + sti, { navn: "Ond", godtar: true })).kode, 404);
    a.deepEqual((await r.kall("/api/alt", undefined, m)).j.folk.map((x) => x.navn), ["Kristin", "Marius"]);
    a.equal((await r.db.alle("SELECT hash FROM okter")).some((x) => x.hash === n), false);                         // nøkler lagres aldri i klartekst
  });

  await t.test("svaret fra andre slettes når tiden er ute", async () => {
    const { r, n, q, alt } = await medTur(); await r.kall(`/api/sporsmal/${q.id}`, { handling: "sendt" }, n); await r.svarPaa(q, "nei", "Hemmelig grunn");
    await r.gaa("2027-02-14T12:00:00Z"); const d = await alt(); a.equal(d.sporsmal.length, 0); a.doesNotMatch(JSON.stringify(d), /Hemmelig grunn/);
  });
});
