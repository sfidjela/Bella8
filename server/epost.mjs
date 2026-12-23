// E-post brukes bare til innloggingskoden. Uten leverandør skrives koden i loggen.
export function lagEpost(env = process.env, hent = fetch) {
  const klar = !!(env.RESEND_NOKKEL && env.EPOST_FRA);
  const send = async (til, emne, tekst) => {
    if (!klar) { console.log(`\n--- e-post, ikke sendt ---\ntil: ${til}\n${emne}\n${tekst}\n---`); return; }
    const r = await hent("https://api.resend.com/emails", {
      method: "POST", headers: { Authorization: "Bearer " + env.RESEND_NOKKEL, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EPOST_FRA, to: [til], subject: emne, text: tekst }),
    });
    if (!r.ok) throw new Error("e-posten ble avvist: " + r.status);
  };
  return { klar, send };
}
