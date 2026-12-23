// Stripe uten pakker. 149 kr i måneden, med mva, for hele familien.
import { createHmac, timingSafeEqual } from "node:crypto";
export const PRIS = 149, PROVEDAGER = 14;

export function lagBetaling(env = process.env, hent = fetch) {
  const klar = !!(env.STRIPE_NOKKEL && env.STRIPE_WEBHOOK);
  const kall = async (sti, felt) => {
    const r = await hent("https://api.stripe.com/v1/" + sti, {
      method: felt ? "POST" : "GET",
      headers: { Authorization: "Bearer " + env.STRIPE_NOKKEL, "Content-Type": "application/x-www-form-urlencoded" },
      body: felt ? new URLSearchParams(felt).toString() : undefined,
    });
    const d = await r.json();
    if (!r.ok) throw new Error("Stripe: " + (d.error?.message ?? r.status));
    return d;
  };
  return {
    klar,
    async kasse(fam, epost, base) {
      const d = await kall("checkout/sessions", {
        mode: "subscription", locale: "nb", client_reference_id: fam.id,
        success_url: base + "/app?betalt=1", cancel_url: base + "/app",
        "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "nok",
        "line_items[0][price_data][unit_amount]": String(PRIS * 100),
        "line_items[0][price_data][recurring][interval]": "month",
        "line_items[0][price_data][tax_behavior]": "inclusive",
        "line_items[0][price_data][product_data][name]": "Jajumi for hele familien",
        "subscription_data[metadata][familie]": fam.id,
        ...(fam.stripe_kunde ? { customer: fam.stripe_kunde } : epost ? { customer_email: epost } : {}),
      });
      return d.url;
    },
    async portal(fam, base) { return (await kall("billing_portal/sessions", { customer: fam.stripe_kunde, return_url: base + "/app" })).url; },
    async avslutt(fam) {
      if (!klar || !fam.stripe_abonnement) return;
      const r = await hent("https://api.stripe.com/v1/subscriptions/" + encodeURIComponent(fam.stripe_abonnement),
        { method: "DELETE", headers: { Authorization: "Bearer " + env.STRIPE_NOKKEL } });
      if (!r.ok && r.status !== 404) throw new Error("Stripe avviste oppsigelsen: " + r.status);
    },
    // Uten gyldig signatur er det ikke Stripe som ringer.
    les(raa, signatur, naa = Date.now()) {
      const d = Object.groupBy(String(signatur ?? "").split(",").map((x) => x.split("=")), ([k]) => k);
      const t = d.t?.[0]?.[1];
      if (!klar || !t || Math.abs(naa / 1000 - Number(t)) > 300) return null;
      const rett = createHmac("sha256", env.STRIPE_WEBHOOK).update(`${t}.${raa}`).digest();
      const ok = (d.v1 ?? []).some(([, v]) => { const b = Buffer.from(v ?? "", "hex"); return b.length === rett.length && timingSafeEqual(b, rett); });
      return ok ? JSON.parse(raa) : null;
    },
    async bruk(db, h) {
      const o = h.data.object, iso = (s) => new Date(s * 1000).toISOString();
      if (h.type === "checkout.session.completed" && o.client_reference_id)
        await db.kjor("UPDATE familier SET stripe_kunde=?, stripe_abonnement=? WHERE id=?", o.customer, o.subscription, o.client_reference_id);
      if (h.type === "invoice.paid") {
        const slutt = Math.max(0, ...(o.lines?.data ?? []).map((l) => l.period?.end ?? 0));
        const fam = o.parent?.subscription_details?.metadata?.familie ?? o.subscription_details?.metadata?.familie;
        if (slutt) await db.kjor("UPDATE familier SET betalt_til=?, stripe_kunde=? WHERE id=? OR stripe_kunde=?", iso(slutt + 3 * 86400), o.customer, fam ?? "", o.customer);   // tre dagers slingringsmonn
      }
      if (h.type === "customer.subscription.deleted")
        await db.kjor("UPDATE familier SET stripe_abonnement=NULL WHERE stripe_kunde=?", o.customer);
    },
  };
}

export function tilgang(fam, naa) {
  if (fam.pilot) return { status: "pilot" };
  if (fam.betalt_til && fam.betalt_til > naa.toISOString()) return { status: "betalt", til: fam.betalt_til, abonnement: !!fam.stripe_abonnement };
  if (fam.prove_til > naa.toISOString()) return { status: "prove", til: fam.prove_til, dager: Math.ceil((new Date(fam.prove_til) - naa) / 864e5) };
  return { status: "utlopt" };
}
