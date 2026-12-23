// En liten etterligning av Vipps ePayment til prøver på egen maskin. Streng med vilje: følger typene i @vippsmobilepay/sdk 2.4.2,
// og sier nei til det Vipps ville sagt nei til. Startes av  node tools/lokal.mjs --vipps  på port + 2000.
//   GET  /betal/<ref>        siden kunden kommer til, med «Godkjenn» og «Avbryt»
//   POST /_styr {…}          nede, treg (ms), feil500, feil401 (antall kall), stille (ingen beskjed), dobbel (to beskjeder), nullstill
//   POST /_kunde {ref, gjor} godkjenn, avbryt, utlop, bankenSlipper (uten nettleser). belop: godkjenner et annet beløp
//   GET  /_logg              betalingene, beskjedene som er meldt på, og alle kall
import http from 'node:http';
import crypto from 'node:crypto';
import { signer } from '../supabase/functions/api/vipps.js';

export const PROVENOKLER = { VIPPS_CLIENT_ID: 'prove-klient', VIPPS_CLIENT_SECRET: 'prove-klienthemmelighet', VIPPS_SUBSCRIPTION_KEY: 'prove-abonnement', VIPPS_MSN: '123456' };
const kr = (value, currency = 'NOK') => ({ currency, value });
const slutt = ['ABORTED', 'EXPIRED', 'TERMINATED'];

export function startVipps({ port, nokler = PROVENOKLER, varsle = () => {} }) {
  const base = `http://localhost:${port}`, betalinger = new Map(), kroker = new Map(), tokens = new Set(), idem = new Map(), kall = [];
  const blank = () => ({ nede: false, treg: 0, feil500: 0, feil401: 0, stille: false, dobbel: false }); let styr = blank();

  async function beskjed(b, navn, belop, nokkel = null) {
    if (styr.stille) return;
    const kropp = JSON.stringify({ msn: nokler.VIPPS_MSN, reference: b.reference, pspReference: b.psp, name: navn, amount: belop, timestamp: new Date().toISOString(), idempotencyKey: nokkel, success: true });
    for (const k of kroker.values()) if (k.events.includes(`epayments.payment.${navn.toLowerCase()}.v1`)) {
      for (let i = 0; i < (styr.dobbel ? 2 : 1); i++) {
        await fetch(k.url, { method: 'POST', body: kropp, headers: { 'content-type': 'application/json', ...await signer({ url: k.url, hemmelighet: k.secret, kropp, dato: new Date().toUTCString() }) } })
          .then((r) => { kall.push({ metode: 'BESKJED', vei: navn, svar: r.status, ref: b.reference }); }, (e) => varsle('beskjeden kom ikke frem', e.message));
      }
    }
  }
  const vis = (b) => ({ aggregate: { authorizedAmount: kr(b.a), cancelledAmount: kr(b.x), capturedAmount: kr(b.c), refundedAmount: kr(b.r) }, amount: b.amount, state: b.state, paymentMethod: { type: 'WALLET' }, profile: {}, pspReference: b.psp, redirectUrl: b.url, reference: b.reference });
  const nei = (status, detail) => ({ status, j: { type: 'https://developer.vippsmobilepay.com/docs/knowledge-base/errors', title: { 400: 'Bad Request', 401: 'Unauthorized', 404: 'Not Found', 409: 'Conflict' }[status] || 'Error', detail, status, traceId: crypto.randomUUID() } });

  function kunde(ref, gjor, belop) {
    const b = betalinger.get(ref); if (!b) return null;
    if (gjor === 'bankenSlipper') { b.sluppetAvBanken = true; return b; }
    if (b.state === 'CREATED') {
      if (Date.now() - b.laget > 10 * 60000 || gjor === 'utlop') { b.state = 'EXPIRED'; beskjed(b, 'EXPIRED', b.amount); }
      else if (gjor === 'godkjenn') { b.state = 'AUTHORIZED'; b.a = belop ?? b.amount.value; beskjed(b, 'AUTHORIZED', b.amount); }
      else { b.state = 'ABORTED'; beskjed(b, 'ABORTED', b.amount); }
    }
    return b;
  }

  function api(metode, vei, h, kropp) {
    // Hodene alle kall skal ha
    for (const n of ['ocp-apim-subscription-key', 'merchant-serial-number', 'vipps-system-name', 'vipps-system-version', 'vipps-system-plugin-name', 'vipps-system-plugin-version']) if (!h[n]) return nei(400, 'Mangler hodet ' + n);
    if (h['ocp-apim-subscription-key'] !== nokler.VIPPS_SUBSCRIPTION_KEY) return nei(401, 'Access denied due to invalid subscription key.');
    if (h['merchant-serial-number'] !== nokler.VIPPS_MSN) return nei(401, 'Ukjent salgssted');
    if (vei === '/accesstoken/get') {
      if (metode !== 'POST') return nei(405, 'POST');
      if (h.client_id !== nokler.VIPPS_CLIENT_ID || h.client_secret !== nokler.VIPPS_CLIENT_SECRET) return nei(401, 'invalid_client');
      const t = crypto.randomBytes(20).toString('hex'); tokens.add(t);
      return { status: 200, j: { token_type: 'Bearer', expires_in: '3599', ext_expires_in: '3599', expires_on: String(Math.floor(Date.now() / 1000) + 3599), not_before: String(Math.floor(Date.now() / 1000)), resource: 'prove', access_token: t } };
    }
    if (styr.feil401 > 0) { styr.feil401--; tokens.clear(); return nei(401, 'Tilgangsnøkkelen er utløpt'); }
    if (!tokens.has((h.authorization || '').replace(/^Bearer /, ''))) return nei(401, 'Ugyldig tilgangsnøkkel');
    if (metode !== 'GET' && metode !== 'DELETE' && h['content-type'] !== 'application/json') return nei(400, 'Content-Type må være application/json');

    let m;
    if (vei === '/webhooks/v1/webhooks') {
      if (metode === 'GET') return { status: 200, j: { webhooks: [...kroker.values()].map(({ id, url, events }) => ({ id, url, events })) } };
      if (!/^https:\/\/|^http:\/\/localhost[:/]/.test(kropp?.url || '')) return nei(400, 'url må være https');
      if (!Array.isArray(kropp.events) || !kropp.events.length || !kropp.events.every((e) => /^epayments\.payment\.(created|authorized|aborted|expired|terminated|captured|cancelled|refunded)\.v1$/.test(e))) return nei(400, 'Ukjent hendelse');
      if (kroker.size >= 5) return nei(400, 'For mange er meldt på');
      const k = { id: crypto.randomUUID(), url: kropp.url, events: kropp.events, secret: crypto.randomBytes(32).toString('base64') }; kroker.set(k.id, k);
      return { status: 201, j: { id: k.id, secret: k.secret } };
    }
    if ((m = vei.match(/^\/webhooks\/v1\/webhooks\/([\w-]+)$/)) && metode === 'DELETE') return kroker.delete(m[1]) ? { status: 204 } : nei(400, 'Finnes ikke');

    if (metode === 'POST') {
      const n = h['idempotency-key'] || '';
      if (!n || n.length > 50) return nei(400, 'Idempotency-Key må ha 1–50 tegn');
      const for_ = idem.get(n), hva = vei + JSON.stringify(kropp ?? null);
      if (for_) return for_.hva === hva ? for_.svar : nei(409, 'Idempotency-Key er brukt til noe annet');
      const svar = endre(vei, kropp, n); if (svar.status < 300) idem.set(n, { hva, svar });
      return svar;
    }
    if ((m = vei.match(/^\/epayment\/v1\/payments\/([\w-]+)$/)) && metode === 'GET') { const b = betalinger.get(m[1]); return b ? { status: 200, j: vis(b) } : nei(404, 'Betalingen finnes ikke'); }
    return nei(404, 'Ukjent adresse');
  }
  function endre(vei, k, nokkel) {
    if (vei === '/epayment/v1/payments') {
      const ukjent = Object.keys(k || {}).filter((f) => !['amount', 'customer', 'minimumUserAge', 'customerInteraction', 'industryData', 'paymentMethod', 'profile', 'reference', 'returnUrl', 'userFlow', 'expiresAt', 'qrFormat', 'paymentDescription', 'receipt', 'metadata', 'receiptUrl'].includes(f));
      if (ukjent.length) return nei(400, 'Ukjent felt: ' + ukjent);
      if (k?.amount?.currency !== 'NOK' || !Number.isInteger(k.amount.value) || k.amount.value < 100) return nei(400, 'Beløpet må være minst 100 øre');
      if (k.paymentMethod?.type !== 'WALLET' || k.userFlow !== 'WEB_REDIRECT') return nei(400, 'paymentMethod eller userFlow');
      if (!/^[a-zA-Z0-9-]{8,64}$/.test(k.reference || '')) return nei(400, 'reference er ugyldig');
      if (!/^https:\/\/|^http:\/\/localhost[:/]/.test(k.returnUrl || '')) return nei(400, 'returnUrl må være https');
      if (k.paymentDescription !== undefined && (k.paymentDescription.length < 3 || k.paymentDescription.length > 100)) return nei(400, 'paymentDescription må ha 3–100 tegn');
      if (betalinger.has(k.reference)) return nei(409, 'reference er brukt før');
      const b = { reference: k.reference, amount: k.amount, state: 'CREATED', a: 0, x: 0, c: 0, r: 0, psp: crypto.randomUUID(), retur: k.returnUrl, tekst: k.paymentDescription || '', url: `${base}/betal/${k.reference}`, laget: Date.now() };
      betalinger.set(k.reference, b);
      return { status: 201, j: { redirectUrl: b.url, reference: b.reference } };
    }
    const m = vei.match(/^\/epayment\/v1\/payments\/([\w-]+)\/(capture|refund|cancel)$/), b = m && betalinger.get(m[1]);
    if (!b) return nei(404, 'Betalingen finnes ikke');
    if (m[2] === 'cancel') {
      if (b.state === 'CREATED') { b.state = 'TERMINATED'; beskjed(b, 'TERMINATED', b.amount, nokkel); return { status: 200, j: vis(b) }; }
      if (slutt.includes(b.state) || b.a - b.c - b.x <= 0) return nei(400, 'Det er ingenting å slippe');
      const n = b.a - b.c - b.x; b.x += n; beskjed(b, 'CANCELLED', kr(n), nokkel); return { status: 200, j: vis(b) };
    }
    const n = k?.modificationAmount?.value;
    if (k?.modificationAmount?.currency !== 'NOK' || !Number.isInteger(n) || n < 100) return nei(400, 'modificationAmount');
    if (b.state !== 'AUTHORIZED') return nei(400, 'Betalingen er ikke godkjent');
    if (m[2] === 'capture') {
      if (b.sluppetAvBanken) return nei(400, 'The reservation has expired');
      if (n > b.a - b.c - b.x) return nei(400, 'Mer enn det som er reservert');
      b.c += n; beskjed(b, 'CAPTURED', kr(n), nokkel);
    } else {
      if (n > b.c - b.r) return nei(400, 'Mer enn det som er trukket');
      b.r += n; beskjed(b, 'REFUNDED', kr(n), nokkel);
    }
    return { status: 200, j: vis(b) };
  }
  const side = (b) => `<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Etterligning av Vipps</title>
<body style="font:18px/1.5 system-ui;max-width:26rem;margin:15vh auto;padding:0 20px"><p>Etterligning. Ingen penger.</p><h1>${b.amount.value / 100} kr</h1><p>${b.tekst.replace(/[<&]/g, '')}<br>${b.reference}</p>
<form method="post"><button name="gjor" value="godkjenn" style="font:inherit;padding:12px 24px">Godkjenn</button> <button name="gjor" value="avbryt" style="font:inherit;padding:12px 24px">Avbryt</button></form></body></html>`;

  const server = http.createServer(async (q, s) => {
    const biter = []; for await (const b of q) biter.push(b);
    const rå = Buffer.concat(biter).toString(), u = new URL(q.url, base), json = (st, j) => { s.writeHead(st, { 'content-type': 'application/json' }); s.end(j === undefined ? undefined : JSON.stringify(j)); };
    let m, kropp; try { kropp = rå && q.headers['content-type'] === 'application/json' ? JSON.parse(rå) : undefined; } catch { return json(400, {}); }
    if (u.pathname === '/_styr') { styr = kropp.nullstill ? blank() : { ...styr, ...kropp }; return json(200, styr); }
    if (u.pathname === '/_kunde') { const b = kunde(kropp.ref, kropp.gjor, kropp.belop); return b ? json(200, { ...vis(b), retur: b.retur }) : json(404, {}); }
    if (u.pathname === '/_logg') return json(200, { betalinger: [...betalinger.values()].map((b) => ({ ...vis(b), retur: b.retur })), kroker: [...kroker.values()], kall });
    if ((m = u.pathname.match(/^\/betal\/([\w-]+)$/)) && betalinger.has(m[1])) {
      const b = betalinger.get(m[1]);
      if (q.method === 'POST') { kunde(m[1], new URLSearchParams(rå).get('gjor')); s.writeHead(303, { location: b.retur }); return s.end(); }
      if (b.state !== 'CREATED') { s.writeHead(303, { location: b.retur }); return s.end(); }
      s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return s.end(side(b));
    }
    if (styr.treg) await new Promise((r) => setTimeout(r, styr.treg));
    if (styr.nede) { kall.push({ metode: q.method, vei: u.pathname, svar: 'nede', idem: q.headers['idempotency-key'] }); return q.socket.destroy(); }
    let r;
    if (styr.feil500 > 0) { styr.feil500--; r = nei(500, 'Noe gikk galt hos Vipps'); } else r = api(q.method, u.pathname, q.headers, kropp);
    kall.push({ metode: q.method, vei: u.pathname, svar: r.status, idem: q.headers['idempotency-key'], ...(r.status >= 400 ? { feil: r.j?.detail } : {}) });
    json(r.status, r.j);
  });
  return new Promise((ok) => server.listen(port, () => ok({ base, server })));
}
