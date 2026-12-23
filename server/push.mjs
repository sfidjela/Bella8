// Varsel til telefonen hennes. Web Push uten pakker: VAPID (RFC 8292) og
// kryptert innhold (RFC 8291), så verken Apple eller Google kan lese det.
import { createECDH, createHmac, createCipheriv, createPrivateKey, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { fast } from "./db.mjs";

const b64 = (b) => Buffer.from(b).toString("base64url");
const fra = (s) => Buffer.from(s, "base64url");
const hmac = (n, d) => createHmac("sha256", n).update(d).digest();

export async function nokler(db) {
  const jwk = JSON.parse(await fast(db, "vapid", () =>
    JSON.stringify(generateKeyPairSync("ec", { namedCurve: "prime256v1" }).privateKey.export({ format: "jwk" }))));
  return { privat: createPrivateKey({ key: jwk, format: "jwk" }), offentlig: b64(Buffer.concat([Buffer.from([4]), fra(jwk.x), fra(jwk.y)])) };
}

export function krypter(tekst, p256dh, auth, { egen, salt = randomBytes(16) } = {}) {
  const ecdh = createECDH("prime256v1");
  if (egen) ecdh.setPrivateKey(egen); else ecdh.generateKeys();
  const mottaker = fra(p256dh), avsender = ecdh.getPublicKey();
  const ikm = hmac(hmac(fra(auth), ecdh.computeSecret(mottaker)),
    Buffer.concat([Buffer.from("WebPush: info\0"), mottaker, avsender, Buffer.from([1])]));
  const prk = hmac(salt, ikm);
  const nokkel = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12);
  const c = createCipheriv("aes-128-gcm", nokkel, nonce);
  const lukket = Buffer.concat([c.update(Buffer.concat([Buffer.from(tekst), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const hode = Buffer.alloc(5); hode.writeUInt32BE(4096); hode[4] = avsender.length;
  return Buffer.concat([salt, hode, avsender, lukket]);
}

// Bare de ekte varseltjenestene. Ellers kunne noen fått serveren til å kalle hva som helst.
const TJENESTER = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];
export function gyldigEndepunkt(u) {
  try { const x = new URL(u); return x.protocol === "https:" && !x.port && TJENESTER.some((r) => r.test(x.hostname)); }
  catch { return false; }
}

export function lagPush({ db, kontakt, hent = fetch }) {
  return async function varsle(familie, { tittel, tekst, lenke = "/app" }, { unntatt = null } = {}) {
    const mål = (await db.alle("SELECT * FROM push WHERE familie=?", familie)).filter((m) => m.medlem !== unntatt);
    if (!mål.length) return 0;
    const { privat, offentlig } = await nokler(db);
    let levert = 0;
    await Promise.all(mål.map(async (m) => {
      try {
        const krav = b64(JSON.stringify({ typ: "JWT", alg: "ES256" })) + "." +
          b64(JSON.stringify({ aud: new URL(m.endepunkt).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: kontakt }));
        const jwt = krav + "." + b64(sign("sha256", Buffer.from(krav), { key: privat, dsaEncoding: "ieee-p1363" }));
        const r = await hent(m.endepunkt, {
          method: "POST",
          headers: { Authorization: `vapid t=${jwt}, k=${offentlig}`, "Content-Encoding": "aes128gcm",
            "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
          body: krypter(JSON.stringify({ tittel, tekst, lenke }), m.p256dh, m.auth),
        });
        if (r.ok) levert++;
        else if (r.status === 404 || r.status === 410) await db.kjor("DELETE FROM push WHERE endepunkt=?", m.endepunkt);
        else console.error("varsel avvist", r.status);
      } catch (e) { console.error("varsel feilet:", e.message); }
    }));
    return levert;
  };
}
