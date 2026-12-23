// Vipps: klienten mot ePayment og sjekken av beskjedene de sender oss.
// Skrevet etter typene i Vipps sin egen pakke (@vippsmobilepay/sdk 2.4.2). Reglene for hva som er betalt ligger i databasen (08_betaling.sql).

export const NOKLER = ['VIPPS_CLIENT_ID', 'VIPPS_CLIENT_SECRET', 'VIPPS_SUBSCRIPTION_KEY', 'VIPPS_MSN'];
const BASE = { test: 'https://apitest.vipps.no', drift: 'https://api.vipps.no' };
export const HENDELSER = ['authorized', 'aborted', 'expired', 'terminated', 'captured', 'cancelled', 'refunded'].map((n) => `epayments.payment.${n}.v1`);

/* status 0: vi fikk ikke svar. fast: det hjelper ikke å prøve igjen uten at noen gjør noe. */
export class VippsFeil extends Error {
  constructor(melding, status = 0) { super(melding); this.status = status; this.fast = status >= 400 && status < 500 && status !== 429 && status !== 408; }
}
const kroner = (ore) => ({ currency: 'NOK', value: ore });

/* Hvilke nøkler som er på plass, og klienten når alle er det. env(navn) gir verdien eller tom tekst.
   valg.base brukes bare av etterligningen på egen maskin. */
export function vippsFraMiljo(env, valg = {}) {
  const har = Object.fromEntries(NOKLER.map((n) => [n, !!env(n).trim()])), m = env('VIPPS_MILJO').trim().toLowerCase();
  const miljo = m === 'drift' ? 'drift' : 'test', gyldig = !m || m === 'drift' || m === 'test';
  const nokler = { har, miljo, gyldig };
  if (!gyldig || !NOKLER.every((n) => har[n])) return { nokler, vipps: null };
  const [id, hemmelighet, abonnement, msn] = NOKLER.map((n) => env(n).trim());
  return { nokler, vipps: lagVipps({ id, hemmelighet, abonnement, msn, miljo, ...valg }) };
}

export function lagVipps({ id, hemmelighet, abonnement, msn, miljo, base = BASE[miljo], frist = 10000 }) {
  let nokkel = null, henter = null;      // tilgangsnøkkelen: { verdi, til }
  const faste = {
    'content-type': 'application/json', 'ocp-apim-subscription-key': abonnement, 'merchant-serial-number': msn,
    'vipps-system-name': 'heklahamster', 'vipps-system-version': '1.0.0', 'vipps-system-plugin-name': 'heklahamster-api', 'vipps-system-plugin-version': '1.0.0'
  };
  async function send(vei, metode, hoder, kropp) {
    let r, tekst;
    try {
      r = await fetch(base + vei, { method: metode, headers: { ...faste, ...hoder }, body: kropp && JSON.stringify(kropp), signal: AbortSignal.timeout(frist), redirect: 'error' });
      tekst = await r.text();
    } catch (e) { throw new VippsFeil(e?.name === 'TimeoutError' ? 'Vipps brukte for lang tid' : 'Vi fikk ikke kontakt med Vipps'); }
    let j = null; try { j = tekst ? JSON.parse(tekst) : null; } catch { /* ikke JSON */ }
    if (!r.ok) throw new VippsFeil(`Vipps svarte ${r.status}` + (j?.detail || j?.title ? ': ' + String(j.detail || j.title).slice(0, 160) : ''), r.status);
    return j;
  }
  async function tilgang(ny) {
    if (!ny && nokkel && nokkel.til > Date.now()) return nokkel.verdi;
    henter ||= send('/accesstoken/get', 'POST', { client_id: id, client_secret: hemmelighet }).then((j) => {
      if (!j?.access_token) throw new VippsFeil('Vipps ga oss ingen tilgangsnøkkel');
      nokkel = { verdi: j.access_token, til: Date.now() + Math.max(30, Number(j.expires_in || 0) - 120) * 1000 };
      return nokkel.verdi;
    }).finally(() => { henter = null; });
    return henter;
  }
  async function be(vei, metode = 'GET', kropp, idem) {
    const hoder = idem ? { 'idempotency-key': idem } : {}, med = async (ny) => send(vei, metode, { ...hoder, authorization: 'Bearer ' + await tilgang(ny) }, kropp);
    try { return await med(false); } catch (e) { if (e.status !== 401) throw e; nokkel = null; return med(true); }
  }
  const betaling = (ref) => '/epayment/v1/payments/' + encodeURIComponent(ref);
  return {
    miljo, msn,
    prov: () => tilgang(true),
    /* Fast nøkkel per handling: samme forsøk sendt to ganger blir én handling hos Vipps. */
    opprett: ({ ref, ore, retur, tekst }) => be('/epayment/v1/payments', 'POST',
      { amount: kroner(ore), paymentMethod: { type: 'WALLET' }, reference: ref, returnUrl: retur, userFlow: 'WEB_REDIRECT', paymentDescription: tekst }, ref + '-opprett'),
    hent: (ref) => be(betaling(ref)),
    trekk: (ref, ore) => be(betaling(ref) + '/capture', 'POST', { modificationAmount: kroner(ore) }, ref + '-trekk'),
    tilbake: (ref, ore) => be(betaling(ref) + '/refund', 'POST', { modificationAmount: kroner(ore) }, ref + '-tilbake'),
    slipp: (ref) => be(betaling(ref) + '/cancel', 'POST', undefined, ref + '-slipp'),
    beskjeder: async () => (await be('/webhooks/v1/webhooks'))?.webhooks || [],
    meldPa: (url) => be('/webhooks/v1/webhooks', 'POST', { url, events: HENDELSER }, crypto.randomUUID()),
    meldAv: (hookId) => be('/webhooks/v1/webhooks/' + encodeURIComponent(hookId), 'DELETE', undefined, crypto.randomUUID())
  };
}

/* Det Vipps svarte, slik databasen vil ha det. */
export const tall = (s) => ({
  state: s.state, psp: s.pspReference || null, valuta: s.aggregate?.authorizedAmount?.currency || s.amount?.currency || null,
  reservert: s.aggregate?.authorizedAmount?.value || 0, sluppet: s.aggregate?.cancelledAmount?.value || 0, trukket: s.aggregate?.capturedAmount?.value || 0, tilbake: s.aggregate?.refundedAmount?.value || 0
});

// ---------- Beskjedene ----------
const tekst = (t) => new TextEncoder().encode(t), b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b)));
async function likt(a, b) {      // konstant tid: avtrykkene har alltid samme lengde
  const [x, y] = await Promise.all([a, b].map(async (t) => new Uint8Array(await crypto.subtle.digest('SHA-256', tekst(t)))));
  let ulik = 0; for (let i = 0; i < x.length; i++) ulik |= x[i] ^ y[i];
  return ulik === 0;
}
/* Hodene Vipps setter på en beskjed. url er adressen vi registrerte. Brukes av sjekken her og av etterligningen. */
export async function signer({ url, hemmelighet, kropp, dato }) {
  const u = new URL(url), sum = b64(await crypto.subtle.digest('SHA-256', tekst(kropp)));
  const k = await crypto.subtle.importKey('raw', tekst(hemmelighet), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sign = b64(await crypto.subtle.sign('HMAC', k, tekst(`POST\n${u.pathname}${u.search}\n${dato};${u.host};${sum}`)));
  return { 'x-ms-date': dato, 'x-ms-content-sha256': sum, authorization: `HMAC-SHA256 SignedHeaders=x-ms-date;host;x-ms-content-sha256&Signature=${sign}` };
}
export async function ekteBeskjed({ hoder, kropp, url, hemmelighet, na = Date.now(), minutter = 5 }) {
  const dato = hoder.get('x-ms-date') || '', tid = Date.parse(dato);
  if (!url || !hemmelighet || !Number.isFinite(tid) || Math.abs(na - tid) > minutter * 60000) return false;
  const riktig = await signer({ url, hemmelighet, kropp, dato });
  const a = await likt(hoder.get('x-ms-content-sha256') || '', riktig['x-ms-content-sha256']), b = await likt(hoder.get('authorization') || '', riktig.authorization);
  return a && b;
}
