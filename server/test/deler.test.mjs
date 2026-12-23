import test from "node:test"; import a from "node:assert/strict";
import { createECDH, createHmac, createDecipheriv } from "node:crypto";
import { fraOslo, dagPluss, dato, naer, ukedagsfeil, naarTekst } from "../public/tid.js";
import { krypter, gyldigEndepunkt } from "../push.mjs";
import { kalender } from "../ics.mjs"; import { lofter } from "../modell.mjs";

test("norsk tid, også over sommertid", () => {
  a.equal(fraOslo("2027-01-14T08:30").toISOString(), "2027-01-14T07:30:00.000Z");
  a.equal(fraOslo("2027-07-01T08:30").toISOString(), "2027-07-01T06:30:00.000Z");
  a.equal(dagPluss(fraOslo("2027-03-27T19:00"), 1, 19).toISOString(), "2027-03-28T17:00:00.000Z");
  for (const s of ["2027-02-30", "2027-13-01", "2027-01-14T25:00", "i morgen", "", null]) a.equal(fraOslo(s), null);
  const n = fraOslo("2026-12-22T10:00");
  a.equal(dato(fraOslo("2027-01-14"), n), "torsdag 14. januar"); a.equal(naer(fraOslo("2026-12-23T23:30"), n), "i morgen");
  a.equal(naarTekst({ start: fraOslo("2027-01-14T08:30"), slutt: fraOslo("2027-01-14T14:00") }, n), "Torsdag 14. januar kl. 08.30–14.00");
});
test("feil ukedag blir oppdaget", () => {
  const n = fraOslo("2026-12-22");
  a.deepEqual(ukedagsfeil("torsdag 14. januar, lørdag 23. januar", n), []);
  a.equal(ukedagsfeil("torsdag 15. januar", n).length, 1); a.equal(ukedagsfeil("fredag 31. april", n).length, 1);
});
test("varselet er kryptert etter RFC 8291", () => {
  const p = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth = "BTBZMqHH6r4Tts7J_aSIgg";
  a.equal(krypter("When I grow up, I want to be a watermelon", p, auth, { egen: Buffer.from("yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw", "base64url"), salt: Buffer.from("DGv6ra1nlYgDCS1FRnbzlw", "base64url") }).toString("base64url"),
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});
test("varsler går bare til ekte varseltjenester", () => {
  for (const u of ["https://web.push.apple.com/x", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/x"]) a.ok(gyldigEndepunkt(u));
  for (const u of ["http://web.push.apple.com/x", "https://169.254.169.254/", "https://web.push.apple.com.ond.no/", "https://localhost/", "tull"]) a.ok(!gyldigEndepunkt(u));
});
test("kalenderen ødelegger ikke æ, ø, å eller skilletegn", () => {
  for (let i = 0; i < 90; i++) {
    const tittel = "x".repeat(i) + "æøå 😀 ; , \\ ".repeat(12);
    const f = kalender([{ id: "1", tittel, start: "2027-01-01T08:00:00Z", endret: "2027-01-01T08:00:00Z" }]);
    a.ok(!f.includes("\ufffd")); a.ok(f.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
    a.ok(f.replaceAll("\r\n ", "").includes("SUMMARY:" + tittel.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,")));
  }
  a.match(kalender([{ id: "1", tittel: "Fri", heldag: 1, start: "2027-01-03T23:00:00Z", endret: "2027-01-01T08:00:00Z" }]), /DTSTART;VALUE=DATE:20270104\r\nDTEND;VALUE=DATE:20270105/);
});
test("løftevakten skiller løfter fra spørsmål", () => {
  for (const t of ["Jeg minner deg på det mandag.", "Notert.", "Jeg passer på det.", "Greit. Jeg sier ifra i mars.", "Jeg spør Marius."]) a.equal(lofter(t).length, 1, t);
  for (const t of ["Skal jeg minne deg på det?", "Det er ikke lagret.", "Lag taco.", "Vil du at jeg spør Marius?"]) a.equal(lofter(t).length, 0, t);
});
