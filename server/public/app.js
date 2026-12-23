import { el, tegnTrad, sakKort } from "./kort.js";
import { datonokkel, naer, stor, dato } from "./tid.js";

const oppsett = JSON.parse(document.getElementById("oppsett").textContent || "{}"), rot = document.getElementById("rot");
const lager = { les: (k) => { try { return localStorage.getItem("jajumi." + k); } catch { return null; } }, skriv: (k, v) => { try { v == null ? localStorage.removeItem("jajumi." + k) : localStorage.setItem("jajumi." + k, v); } catch { /* privat vindu */ } } };
const url = new URL(location.href), frittstaaende = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let nokkel = url.searchParams.get("n") || lager.les("nokkel"), d = null, fane = "samtale", bilder = [], opptatt = false;

const svg = (p) => { const t = document.createElement("template"); t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`; return t.content.firstChild; };
const IKON = { bilde: "M4 7.5A1.5 1.5 0 0 1 5.5 6H8l1.5-2h5L16 6h2.5A1.5 1.5 0 0 1 20 7.5v10a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5ZM12 15.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5Z", send: "M12 19V5M6 11l6-6 6 6", meny: "M5 7h14M5 12h14M5 17h14", lukk: "M6 6l12 12M18 6 6 18" };

async function kall(sti, data, { metode } = {}) {
  let r;
  try { r = await fetch("/api/" + sti, { method: metode ?? (data ? "POST" : "GET"), headers: { ...(nokkel ? { Authorization: "Bearer " + nokkel } : {}), ...(data ? { "Content-Type": "application/json" } : {}) }, body: data ? JSON.stringify(data) : undefined }); }
  catch { throw new Error("Du er uten nett. Prøv igjen når du har dekning."); }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && nokkel) { loggUt(); throw new Error("Du er logget ut."); }
  if (!r.ok) throw Object.assign(new Error(j.feil || "Noe gikk galt. Prøv igjen."), { kode: r.status });
  return j;
}
function loggInn(n) { nokkel = n; lager.skriv("nokkel", n); merkManifest(); hent(true); }
function loggUt() { nokkel = null; d = null; lager.skriv("nokkel", null); history.replaceState(null, "", "/app"); inngang(); }
// På iPhone deler ikke ikonet på hjemskjermen lager med Safari. Derfor ligger nøkkelen i adressen ikonet åpner.
function merkManifest() { document.getElementById("manifest").href = "/app.webmanifest?n=" + encodeURIComponent(nokkel); history.replaceState(null, "", "/app"); }
// Nøkkelen står i adressefeltet bare mens hun legger Jajumi på hjemskjermen, så hun ikke deler den ved et uhell.
function visHjemskjerm() {
  history.replaceState(null, "", "/app?n=" + encodeURIComponent(nokkel));
  vindu("Legg Jajumi på hjemskjermen", el("section", {}, el("p", {}, "1. La dette vinduet stå. Trykk på del-knappen i Safari, firkanten med pil opp."), el("p", {}, "2. Bla ned og velg «Legg til på Hjem-skjerm»."), el("p", {}, "3. Åpne Jajumi fra ikonet, og slå på varsler der.")))
    .addEventListener("close", () => history.replaceState(null, "", "/app"));
}

// --- før hun er inne ---------------------------------------------------------
function skjema(tittel, ingress, felt, knapp, send) {
  const feil = el("p", { klasse: "feil", role: "alert" }), k = el("button", { klasse: "knapp" }, knapp);
  return [el("h1", {}, tittel), ingress && el("p", {}, ingress), el("form", { onsubmit: async (e) => {
    e.preventDefault(); feil.textContent = ""; k.disabled = true;
    try { await send(new FormData(e.target)); } catch (x) { feil.textContent = x.message; }
    k.disabled = false;
  } }, felt, feil, k)];
}
const felt = (navn, tekst, mer = {}) => el("label", {}, tekst, el("input", { name: navn, id: "f-" + navn, required: true, ...mer }));
const vis = (...barn) => rot.replaceChildren(el("div", { klasse: "inngang" }, el("div", {}, barn.flat())));
const vilkarHake = (t) => el("label", { klasse: "hake" }, el("input", { type: "checkbox", name: "godtar", id: "f-godtar", required: true }), el("span", {}, t, " ", el("a", { href: "/vilkar", target: "_blank" }, "vilkårene"), " og ", el("a", { href: "/personvern", target: "_blank" }, "personvernerklæringen"), "."));

function inngang(del) {
  const kode = url.searchParams.get("kode");
  if (del === "logginn") {
    return vis(...skjema("Logg inn", "Vi sender en kode til e-posten din.", felt("epost", "E-post", { type: "email", autocomplete: "email" }), "Send kode", async (f) => {
      const epost = f.get("epost"); await kall("kode", { epost });
      vis(...skjema("Skriv koden", `Vi har sendt seks tall til ${epost}, hvis den adressen har en konto.`, felt("kode", "Kode", { inputmode: "numeric", autocomplete: "one-time-code", maxlength: 7 }), "Logg inn",
        async (g) => loggInn((await kall("kode/bruk", { epost, kode: g.get("kode") })).nokkel)), el("button", { klasse: "lenkeknapp", onclick: () => inngang("logginn") }, "Send en ny kode"));
    }), el("button", { klasse: "lenkeknapp", onclick: () => inngang() }, "Tilbake"));
  }
  const logginn = el("button", { klasse: "lenkeknapp", onclick: () => inngang("logginn") }, "Har du brukt Jajumi før? Logg inn");
  if (oppsett.salg !== "apent" && !(kode && oppsett.pilot)) return vis(el("h1", {}, "Ikke åpen for alle ennå"), el("p", {}, "Skriv deg på ventelista, så får du beskjed når du kan begynne."), el("a", { klasse: "knapp", href: "/#start" }, "Til ventelista"), logginn);
  vis(...skjema("Kom i gang", kode ? "Du er blant de første som prøver. Det koster ingenting." : `Gratis i ${oppsett.provedager} dager. Vi spør ikke om kort.`,
    [felt("navn", "Fornavn", { autocomplete: "given-name", maxlength: 40 }), felt("epost", "E-post", { type: "email", autocomplete: "email" }), vilkarHake("Det er greit at Jajumi lagrer det jeg skriver om familien, også allergier og annet om helse hvis jeg skriver det. Jeg godtar")], "Start",
    async (f) => loggInn((await kall("start", { navn: f.get("navn"), epost: f.get("epost"), godtar: !!f.get("godtar"), kode })).nokkel)), logginn);
}
async function innlenke(kode) {
  try {
    const l = await kall("inn/" + kode);
    if (l.type === "nytelefon") return vis(...skjema(`Hei igjen, ${l.fra}`, "Trykk for å åpne Jajumi på denne telefonen.", [], "Åpne", async () => loggInn((await kall("inn/" + kode, {})).nokkel)));
    vis(...skjema(`${l.fra} vil ha deg med`, "Dere ser de samme sakene, og begge kan legge inn og svare.", [felt("navn", "Fornavn", { autocomplete: "given-name", maxlength: 40 }), felt("epost", "E-post, så du kan logge inn igjen", { type: "email", autocomplete: "email" }), vilkarHake("Jeg godtar")], "Bli med",
      async (f) => loggInn((await kall("inn/" + kode, { navn: f.get("navn"), epost: f.get("epost"), godtar: !!f.get("godtar") })).nokkel)));
  } catch (x) { vis(el("h1", {}, "Lenken virker ikke"), el("p", {}, x.message), el("a", { klasse: "knapp", href: "/app" }, "Til Jajumi")); }
}

// --- inne --------------------------------------------------------------------
async function hent(ned) { try { d = await kall("alt"); tegnAlt(ned); } catch (x) { if (nokkel && !d) vis(el("h1", {}, "Jajumi svarer ikke"), el("p", {}, x.message), el("button", { klasse: "knapp", onclick: () => location.reload() }, "Prøv igjen")); } }

let deler = null;
function bygg() {
  const tekst = el("textarea", { id: "tekst", rows: 1, placeholder: "Legg det fra deg her", "aria-label": "Legg det fra deg her", oninput: () => { hoyde(); lager.skriv("utkast", tekst.value || null); },
    onkeydown: (e) => { if (e.key === "Enter" && !e.shiftKey && matchMedia("(hover:hover)").matches) { e.preventDefault(); sendInn(); } },
    onpaste: (e) => { const f = [...e.clipboardData.files].filter((x) => x.type.startsWith("image/")); if (f.length) { e.preventDefault(); leggTil(f); } } });
  const hoyde = () => { tekst.style.height = "auto"; tekst.style.height = tekst.scrollHeight + 2 + "px"; };
  tekst.value = lager.les("utkast") ?? "";
  const fil = el("input", { type: "file", accept: "image/*", multiple: true, klasse: "skjult", id: "fil", onchange: () => { leggTil([...fil.files]); fil.value = ""; } });
  const fane1 = el("button", { role: "tab", onclick: () => bytt("samtale") }, "Samtalen"), fane2 = el("button", { role: "tab", onclick: () => bytt("saker") }, "Sakene");
  deler = { tekst, hoyde, fane1, fane2, stripe: el("div"), rull: el("main", { klasse: "rull", tabindex: -1 }), mini: el("div", { klasse: "mini", hidden: true }), feil: el("p", { klasse: "feil", role: "alert", hidden: true }) };
  deler.send = el("button", { klasse: "knapp send", type: "submit", "aria-label": "Send" }, svg(IKON.send));
  deler.skriv = el("form", { klasse: "skriv", onsubmit: (e) => { e.preventDefault(); sendInn(); } }, deler.feil, deler.mini, el("label", { klasse: "bilde" }, svg(IKON.bilde), el("span", {}, "Bilde"), fil), tekst, deler.send);
  rot.replaceChildren(el("div", { klasse: "skall" },
    el("header", { klasse: "topp" }, el("h1", {}, "Jajumi"), el("div", { klasse: "faner", role: "tablist" }, fane1, fane2), el("button", { klasse: "rundt", "aria-label": "Innstillinger", onclick: innstillinger }, svg(IKON.meny))),
    deler.stripe, deler.rull, deler.skriv));
  requestAnimationFrame(hoyde);
}
function bytt(f) { fane = f; tegnAlt(true); }
const feilmelding = (t) => { deler.feil.textContent = t ?? ""; deler.feil.hidden = !t; };

function tegnAlt(ned) {
  if (!d) return;
  if (!deler || !deler.rull.isConnected) bygg();
  const { rull } = deler, bunn = rull.scrollHeight - rull.scrollTop - rull.clientHeight < 120, topp = rull.scrollTop;
  const aapne = d.saker.filter((s) => s.status === "aapen").length;
  deler.fane1.setAttribute("aria-selected", fane === "samtale"); deler.fane2.setAttribute("aria-selected", fane === "saker");
  deler.fane2.textContent = aapne ? `Sakene ${aapne}` : "Sakene";
  stripe();
  if (fane === "saker") rull.replaceChildren(sakene());
  else {
    let forrige = null; const naa = new Date(d.naa), t = el("div", { klasse: "trad", role: "log" }), kort = tegnTrad(d.turer, d, gjor);
    for (const [i, x] of d.turer.entries()) {
      const dag = datonokkel(x.tid);
      if (dag !== forrige) { t.append(el("p", { klasse: "dag" }, stor(naer(x.tid, naa)))); forrige = dag; }
      t.append(x.rolle === "bruker" ? el("div", { klasse: "min" }, d.folk.length > 1 && x.navn ? el("small", {}, x.navn) : null, x.tekst) : el("p", { klasse: "jajumi" }, x.tekst), ...kort[i]);
    }
    if (!d.turer.some((x) => x.rolle === "bruker")) t.append(el("div", { klasse: "forst" }, el("button", { klasse: "knapp", type: "button", onclick: () => document.getElementById("fil").click() }, svg(IKON.bilde), "Velg et bilde"), el("button", { klasse: "knapp lys", type: "button", onclick: () => deler.tekst.focus() }, "Skriv det")));
    if (varselkort()) t.append(varselkort());
    rull.replaceChildren(t);
  }
  rull.scrollTop = ned || (bunn && fane === "samtale") ? (fane === "samtale" ? rull.scrollHeight : 0) : topp;
}
function stripe() {
  const t = d.tilgang, betal = () => el("button", { klasse: "knapp", onclick: () => gaaTil("betal") }, `Fortsett for ${d.pris} kr i måneden`);
  let i = null;
  if (t.status === "utlopt") i = ["Prøvetiden er over. Du kan lese alt, og det du har bedt meg minne deg på, kommer.", d.betaling && betal()];
  else if (t.status === "prove" && t.dager <= 4) i = [t.dager === 1 ? "Siste dag av prøvetiden." : `${t.dager} dager igjen av prøvetiden.`, d.betaling && betal()];
  deler.stripe.className = i ? "stripe" : ""; deler.stripe.replaceChildren(...(i ? [el("span", {}, i[0]), i[1]].filter(Boolean) : []));
  deler.skriv.hidden = t.status === "utlopt"; deler.skriv.style.display = deler.skriv.hidden ? "none" : "";
}
const gaaTil = async (sti) => { try { location.href = (await kall(sti, {})).lenke; } catch (x) { feilmelding(x.message); } };

function sakene() {
  const naar = (s) => s.frist && (!s.start || s.frist < s.start) ? s.frist : s.start ?? s.frist ?? "9", o = (l) => l.sort((a, b) => naar(a).localeCompare(naar(b)));
  const aapne = d.saker.filter((s) => s.status === "aapen"), andre = aapne.filter((s) => (s.eier && s.eier !== d.meg.navn) || d.sporsmal.some((q) => q.sak === s.id && q.status === "sendt"));
  const mine = aapne.filter((s) => !andre.includes(s)), ferdig = d.saker.filter((s) => s.status === "iboks").slice(0, 30), forslag = d.saker.filter((s) => s.status === "forslag").slice(0, 10);
  const del = (t, l) => l.length ? [el("h2", {}, t), ...o(l).map((s) => sakKort(s, d, gjor))] : [];
  return el("div", { klasse: "saker" }, ...del("Hos deg", mine), ...del("Hos andre", andre), ...del("Ikke lagret ennå", forslag),
    !aapne.length && !forslag.length && el("p", { klasse: "tomt" }, "Ingenting ligger her nå. Send et bilde av en beskjed, eller skriv det du går og husker på."),
    ferdig.length ? el("details", {}, el("summary", {}, `I boks (${ferdig.length})`), el("div", {}, ferdig.map((s) => sakKort(s, d, gjor)))) : null);
}

// --- det hun trykker på --------------------------------------------------------
async function gjor(h) {
  try {
    if (h.hva === "del") return await del(h.sporsmal);
    if (h.hva === "melding") { deler.tekst.value = h.tekst; return await sendInn(); }
    const ny = await kall(h.hva === "rutine" ? "rutine" : `${h.hva}/${h.id}`, h);
    d = ny; if (!h.stille) tegnAlt(h.handling === "spor");
  } catch (x) { feilmelding(x.message); }
}
// Meldingen går fra hennes egen telefon, i den appen hun velger.
async function del(q) {
  const tekst = `${q.tekst}\n\nSvar her: ${q.lenke}`;
  const lagret = async () => { if (q.status === "utkast") await kall(`sporsmal/${q.id}`, { handling: "tekst", tekst: q.tekst }); d = await kall(`sporsmal/${q.id}`, { handling: "sendt" }); tegnAlt(true); };
  if (navigator.share) {
    try { await navigator.share({ text: tekst }); } catch (x) { if (x.name === "AbortError") return; return forHaand(q, tekst, lagret); }
    return lagret();
  }
  forHaand(q, tekst, lagret);
}
function forHaand(q, tekst, lagret) {
  const f = el("textarea", { rows: 6, readonly: true, id: "delt" }), k = el("button", { klasse: "knapp", onclick: async () => { try { await navigator.clipboard.writeText(tekst); k.textContent = "Kopiert"; } catch { f.select(); } } }, "Kopier meldingen");
  f.value = tekst; f.style.width = "100%";
  const v = vindu(`Send til ${q.til}`, el("section", {}, el("p", {}, "Kopier meldingen og send den slik du pleier."), f, k, el("button", { klasse: "knapp lys", onclick: async () => { v.close(); await lagret(); } }, "Nå er den sendt")));
}

async function sendInn() {
  const tekst = deler.tekst.value.trim(); if (opptatt || (!tekst && !bilder.length)) return;
  opptatt = true; feilmelding(); deler.send.disabled = true; fane = "samtale"; tegnAlt(true);
  const mine = bilder, t = deler.rull.firstChild, midl = [el("div", { klasse: "min" }, tekst || (mine.length > 1 ? `Sendte ${mine.length} bilder` : "Sendte et bilde")), el("p", { klasse: "jajumi leser" }, mine.length ? "Leser …" : "Ser på det …")];
  t.append(...midl); deler.rull.scrollTop = deler.rull.scrollHeight;
  deler.tekst.value = ""; bilder = []; tegnMini(); deler.hoyde();
  try { d = await kall("melding", { tekst, bilder: mine }); lager.skriv("utkast", null); opptatt = false; tegnAlt(true); }
  catch (x) { midl.forEach((n) => n.remove()); deler.tekst.value = tekst; bilder = mine; tegnMini(); deler.hoyde(); feilmelding(x.message); }
  opptatt = false; deler.send.disabled = false;
}
// Bildet krympes på telefonen, så det går fort også på dårlig nett.
async function leggTil(filer) {
  for (const f of filer.slice(0, 4 - bilder.length)) {
    try {
      const b = await createImageBitmap(f), m = Math.min(1, 1700 / Math.max(b.width, b.height)), c = el("canvas"); c.width = Math.round(b.width * m); c.height = Math.round(b.height * m);
      c.getContext("2d").drawImage(b, 0, 0, c.width, c.height); let u = c.toDataURL("image/jpeg", 0.82); if (u.length > 1.05e6) u = c.toDataURL("image/jpeg", 0.6); bilder.push(u);
    } catch { feilmelding("Det bildet fikk jeg ikke åpnet. Prøv et skjermbilde av det."); }
  }
  tegnMini(); deler.tekst.focus();
}
function tegnMini() { deler.mini.hidden = !bilder.length; deler.mini.replaceChildren(...bilder.map((u, i) => el("button", { type: "button", "aria-label": `Ta bort bilde ${i + 1}`, onclick: () => { bilder.splice(i, 1); tegnMini(); } }, el("img", { src: u, alt: "" }), el("span", {}, "Ta bort")))); }

// --- varsler -------------------------------------------------------------------
const kanVarsle = "serviceWorker" in navigator && "PushManager" in window;
function varselkort() {
  if (d.varsler || lager.les("ikkevarsel") || !d.saker.some((s) => s.status === "aapen")) return null;
  const nei = el("button", { klasse: "knapp lys", onclick: () => { lager.skriv("ikkevarsel", "1"); tegnAlt(true); } }, "Ikke nå");
  if (kanVarsle && Notification.permission !== "denied") return el("article", { klasse: "kort" }, el("p", {}, "Skal jeg si fra på telefonen når noen svarer, eller når noe haster? Ellers ser du det bare når du åpner Jajumi."), el("div", { klasse: "knapper" }, el("button", { klasse: "knapp", onclick: varslerPaa }, "Slå på varsler"), nei));
  if (iPhone && !frittstaaende) return el("article", { klasse: "kort" }, el("p", {}, "Legg Jajumi på hjemskjermen, så kan jeg si fra når noen svarer, eller når noe haster."), el("div", { klasse: "knapper" }, el("button", { klasse: "knapp", onclick: visHjemskjerm }, "Vis meg hvordan"), nei));
  return null;
}
async function varslerPaa() {
  try {
    if (await Notification.requestPermission() !== "granted") throw new Error("Telefonen sa nei til varsler. Du kan endre det i innstillingene på telefonen.");
    const r = await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready;
    const a = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(d.vapid.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)) });
    d = await kall("varsler", a.toJSON()); await kall("varsler/prov", {}); tegnAlt(true);
  } catch (x) { feilmelding(x.message); }
}

// --- innstillinger ---------------------------------------------------------------
function vindu(tittel, ...innhold) {
  const v = el("dialog", { "aria-label": tittel }, el("header", {}, el("h2", {}, tittel), el("button", { klasse: "rundt", "aria-label": "Lukk", onclick: () => v.close() }, svg(IKON.lukk))), ...innhold);
  v.addEventListener("close", () => v.remove()); v.addEventListener("click", (e) => { if (e.target === v) v.close(); });
  document.body.append(v); v.showModal(); return v;
}
function innstillinger() {
  const k = (t, f, lys = true) => el("button", { klasse: "knapp" + (lys ? " lys" : ""), onclick: f }, t), feil = el("p", { klasse: "feil", role: "alert" });
  const prov = (f) => async () => { feil.textContent = ""; try { await f(); } catch (x) { feil.textContent = x.message; feil.scrollIntoView({ block: "center" }); } };
  const igjen = async (sti, data) => { d = await kall(sti, data); tegnAlt(); v.close(); innstillinger(); };
  const rutine = (type, tittel, forklar, std) => { const r = d.rutiner.find((x) => x.type === type), t = el("input", { type: "time", id: "r-" + type, "aria-label": "Klokkeslett for " + tittel.toLowerCase(), value: r?.klokke ?? std });
    return el("section", {}, el("h3", {}, tittel), el("p", {}, forklar), el("div", { klasse: "rad" }, t, k(r?.aktiv ? "Lagre tidspunktet" : "Slå på", prov(() => igjen("rutine", { type, aktiv: true, klokke: t.value }))), r?.aktiv ? k("Slå av", prov(() => igjen("rutine", { type, aktiv: false }))) : null)); };
  const delLenke = async (type, tekst) => { const { lenke } = await kall("lenke", { type }); if (navigator.share) { try { await navigator.share({ text: `${tekst} ${lenke}` }); } catch { /* ombestemte seg */ } } else { await navigator.clipboard.writeText(lenke).catch(() => {}); feil.textContent = "Lenken er kopiert: " + lenke; } };
  const t = d.tilgang, abo = { pilot: "Du er med som en av de første. Det koster ingenting.", prove: `Gratis til ${t.til ? dato(t.til, new Date(d.naa)) : ""}. Etterpå koster det ${d.pris} kr i måneden, hvis du vil fortsette.`, betalt: t.abonnement ? `${d.pris} kr i måneden for hele familien.` : `Sagt opp. Du kan bruke Jajumi til ${t.til ? dato(t.til, new Date(d.naa)) : ""}.`, utlopt: "Prøvetiden er over." }[t.status];
  const v = vindu("Innstillinger", feil,
    el("section", {}, el("h3", {}, "Varsler"), el("p", {}, d.varsler ? "Jeg sier fra på telefonen din." : kanVarsle ? "Slått av. Du ser det bare når du åpner Jajumi." : "Legg Jajumi på hjemskjermen først, så virker det."), el("div", { klasse: "rad" }, !kanVarsle && iPhone && !frittstaaende ? k("Vis meg hvordan", () => { v.close(); visHjemskjerm(); }, false) : null, d.varsler ? [k("Send et prøvevarsel", prov(() => kall("varsler/prov", {}))), k("Slå av", prov(() => igjen("varsler/av", {})))] : kanVarsle && k("Slå på varsler", async () => { v.close(); await varslerPaa(); }, false))),
    el("section", {}, el("h3", {}, "Kalenderen din"), el("p", {}, "Alt med et tidspunkt dukker opp i kalenderen du alt bruker. Du gjør dette én gang."), el("div", { klasse: "rad" }, el("a", { klasse: "knapp lys", href: d.kalender.replace(/^https?:/, "webcal:") }, "Legg til i kalenderen"))),
    rutine("morgen", "Dagens ting", "Hver morgen fra mandag til fredag, hvis du vil.", "07:00"), rutine("uke", "Uka som kommer", "Søndag kveld, hvis du vil.", "19:00"),
    el("section", {}, el("h3", {}, "Hvem som er med"), el("p", {}, d.folk.map((f) => f.navn).join(" og ") + ". De som er med, ser alt her."), el("div", { klasse: "rad" }, k("Inviter en til", prov(() => delLenke("bli_med", "Bli med i Jajumi:"))), k("Åpne på en annen telefon", prov(() => delLenke("nytelefon", "Åpne Jajumi:"))))),
    el("section", {}, el("h3", {}, "Det jeg vet om dere"), d.minne.length ? el("ul", {}, d.minne.map((m) => el("li", {}, el("span", {}, m.faktum + (m.gjetning ? " (gjetning)" : "")), el("button", { onclick: prov(() => igjen(`minne/${m.id}/slett`, {})) }, "Glem dette")))) : el("p", {}, "Ingenting ennå. Det kommer etter hvert som du legger inn ting.")),
    el("section", {}, el("h3", {}, "Abonnement"), el("p", {}, abo), el("div", { klasse: "rad" }, d.betaling && ["prove", "utlopt"].includes(t.status) && k(`Fortsett for ${d.pris} kr i måneden`, prov(async () => { location.href = (await kall("betal", {})).lenke; }), false), t.status === "betalt" && t.abonnement && k("Endre kort eller si opp", prov(async () => { location.href = (await kall("abonnement", {})).lenke; })))),
    el("section", {}, el("h3", {}, "Alt som er lagret"), el("div", { klasse: "rad" }, k("Last ned alt", prov(async () => { const b = await (await fetch("/api/eksport", { headers: { Authorization: "Bearer " + nokkel } })).blob(), a = el("a", { href: URL.createObjectURL(b), download: "jajumi.json" }); a.click(); })), k("Logg ut", prov(async () => { await kall("loggut", {}); v.close(); loggUt(); })), k("Slett alt", (e) => { e.target.replaceWith(el("div", { klasse: "rad" }, el("p", {}, `Alt blir borte for ${d.folk.map((f) => f.navn).join(" og ")}, med en gang.${t.abonnement ? " Abonnementet sies opp." : ""}`), k("Ja, slett alt", prov(async () => { await kall("slett", { bekreft: "slett alt" }); v.close(); loggUt(); }), false))); })), el("p", {}, el("a", { href: "/personvern", target: "_blank" }, "Personvern"), " · ", el("a", { href: "/vilkar", target: "_blank" }, "Vilkår"))));
}

// --- hold den fersk --------------------------------------------------------------
async function sjekk() { if (!nokkel || !d || opptatt || document.hidden || document.querySelector("dialog,.kort input:focus,.kort textarea:focus")) return; try { if ((await kall("versjon")).versjon !== d.versjon) await hent(); } catch { /* prøver igjen */ } }
setInterval(sjekk, 7000); document.addEventListener("visibilitychange", sjekk); navigator.serviceWorker?.addEventListener("message", sjekk);

if (location.pathname.startsWith("/inn/")) innlenke(location.pathname.slice(5));
else if (nokkel) { lager.skriv("nokkel", nokkel); merkManifest(); hent(true); if (kanVarsle) navigator.serviceWorker.register("/sw.js").catch(() => {}); }
else inngang(location.hash === "#logginn" ? "logginn" : undefined);
