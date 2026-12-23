// Kortene. Appen og forsiden tegner dem med den samme koden, så det folk ser
// før de kjøper, er det de får.
import { naarTekst, naer, klokke, stor, dagerTil } from "./tid.js";

export function el(navn, attr = {}, ...barn) {
  const n = document.createElement(navn);
  for (const [k, v] of Object.entries(attr)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else if (k === "klasse") n.className = v; else n.setAttribute(k, v === true ? "" : v);
  }
  n.append(...barn.flat().filter((b) => b != null && b !== false));
  return n;
}
function ikon(d) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); return s;
}
const KLOKKE = "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z";
export const naarKl = (d, naa) => `${naer(d, naa)} kl. ${klokke(d)}`;
// «innen kl. 19.00 i dag», «innen onsdag 6. januar kl. 19.00»
const innen = (d, naa) => { const n = dagerTil(d, naa); return n === 0 || n === 1 ? `innen kl. ${klokke(d)} ${naer(d, naa)}` : `innen ${naarKl(d, naa)}`; };
const samlet = (t) => t && t.replaceAll("–", "\u2060–\u2060");                      // ikke bryt linja midt i 08.30–14.00
export const hvaMed = (s) => (s.gjelder ? `${s.gjelder}: ${s.tittel}` : s.tittel);
const folger = (t) => el("p", { klasse: "folger" }, ikon(KLOKKE), el("span", {}, t));
const knapp = (t, f, lys) => el("button", { type: "button", klasse: "knapp" + (lys ? " lys" : ""), onclick: f }, t);

export function merke(s, d) {
  const v = d.sporsmal.find((q) => q.sak === s.id && q.status === "sendt");
  if (s.status === "iboks") return el("span", { klasse: "merke boks" }, "I boks");
  if (s.status === "droppet") return el("span", { klasse: "merke" }, "Lagt bort");
  if (s.status === "forslag") return el("span", { klasse: "merke" }, "Ikke lagret ennå");
  if (v) return el("span", { klasse: "merke venter" }, `Venter på ${v.til}`);
  if (s.eier && s.eier !== d.meg.navn) return el("span", { klasse: "merke" }, `${s.eier} har tatt den`);
  return el("span", { klasse: "merke meg" }, "Ligger hos deg");
}
function detaljer(s, naa) {
  const gikk = s.frist && new Date(s.frist) < naa;
  const r = [["Når", s.start && samlet(naarTekst(s, naa))], ["Hvor", s.sted],
    ["Frist", s.frist && stor(naer(s.frist, naa)) + (klokke(s.frist) === "23.59" ? "" : ` kl. ${klokke(s.frist)}`) + (gikk ? ", gikk ut" : ""), "frist"], ...s.fakta].filter(([, v]) => v);
  return r.length ? el("dl", {}, r.map(([a, b, k]) => el("div", {}, el("dt", {}, a), el("dd", { klasse: k }, b)))) : null;
}
const tittel = (s) => el("div", {}, el("h3", {}, s.tittel), s.gjelder && el("p", { klasse: "under" }, s.gjelder));

// Hvem hun kan spørre: de hun har spurt før, og den andre som er med.
function sporForm(s, d, gjor, ikkeDenne) {
  const navn = [...new Set([...d.sporsmal.map((q) => q.til), ...d.folk.map((f) => f.navn)])].filter((n) => n !== d.meg.navn && n !== ikkeDenne).slice(0, 5);
  const felt = el("input", { type: "text", maxlength: 40, autocomplete: "off", id: "til-" + s.id });
  const f = el("form", { onsubmit: (e) => { e.preventDefault(); if (felt.value.trim()) gjor({ hva: "sak", id: s.id, handling: "spor", til: felt.value.trim() }); } },
    navn.length ? el("div", { klasse: "navn" }, navn.map((n) => el("button", { type: "button", onclick: () => gjor({ hva: "sak", id: s.id, handling: "spor", til: n }) }, n))) : null,
    el("label", { for: felt.id }, navn.length ? "Eller skriv et navn" : "Hvem vil du spørre?", felt), el("button", { klasse: "knapp" }, "Lag en melding"));
  f.style.cssText = "display:grid;gap:.6em";
  return f;
}
const aapneForm = (tekst, lag) => (e) => { const k = e.currentTarget.closest(".kort"); k.querySelector(".knapper")?.replaceWith(lag()); k.querySelector("input")?.focus(); };

export function sakKort(s, d, gjor, { knapper = true, medSporsmal = false } = {}) {
  const naa = new Date(d.naa), sak = (handling, mer) => () => gjor({ hva: "sak", id: s.id, handling, ...mer });
  const k = el("article", { klasse: "kort" + (["iboks", "droppet"].includes(s.status) ? " ferdig" : "") }, merke(s, d), tittel(s));
  if (s.status === "iboks" || s.status === "droppet") { if (knapper) k.append(el("div", { klasse: "knapper" }, knapp("Åpne igjen", sak("aapne"), true))); return k; }
  k.append(...[detaljer(s, naa), s.sjekk && folger(`Jeg tar den opp igjen ${naarKl(s.sjekk, naa)}.`)].filter(Boolean));
  const spor = knapp("Spør noen", aapneForm("", () => sporForm(s, d, gjor)), true);
  const harUtkast = d.sporsmal.some((q) => q.sak === s.id && q.status === "utkast");
  if (knapper) k.append(el("div", { klasse: "knapper" }, s.status === "forslag"
    ? [knapp("Ta vare på den", sak("behold"), medSporsmal), !harUtkast && spor, knapp("Nei takk", sak("dropp"), true)]
    : [knapp("I boks", sak("iboks")), !harUtkast && spor]));
  return k;
}

function sporsmalKort(q, s, d, gjor) {
  const naa = new Date(d.naa);
  if (q.status === "trukket") return null;
  if (q.status === "besvart") return el("article", { klasse: "kort ferdig" }, el("span", { klasse: "merke boks" }, `${q.til} har svart`), el("p", { klasse: "sitat" }, q.tekst));
  const del = () => gjor({ hva: "del", sporsmal: q });
  if (q.status === "sendt") return el("article", { klasse: "kort" }, el("span", { klasse: "merke venter" }, `Venter på ${q.til}`), el("p", { klasse: "sitat" }, q.tekst),
    q.sjekk && folger(`Har ikke ${q.til} svart ${innen(q.sjekk, naa)}, sier jeg fra til deg.`),
    el("div", { klasse: "knapper" }, knapp("Send på nytt", del, true), knapp("Trekk tilbake", () => gjor({ hva: "sporsmal", id: q.id, handling: "trekk" }), true)));
  const felt = el("textarea", { rows: 3, maxlength: 400, id: "q-" + q.id, onchange: () => gjor({ hva: "sporsmal", id: q.id, handling: "tekst", tekst: felt.value, stille: true }) });
  felt.value = q.tekst;
  return el("article", { klasse: "kort melding" }, el("label", { for: felt.id }, `Melding til ${q.til}`, felt),
    folger(`${q.til} svarer med ett trykk, uten app. Har ikke ${q.til} svart ${innen(q.sjekk, naa)}, sier jeg fra til deg.`),
    el("div", { klasse: "knapper" }, knapp(`Send til ${q.til}`, () => { q.tekst = felt.value.trim() || q.tekst; del(); })));
}

const kompakt = (s, d) => el("article", { klasse: "kort liten" }, merke(s, d), el("p", {}, hvaMed(s)));
const sakTil = (k, d) => d.sporsmal.find((x) => x.id === k.id)?.sak ?? k.id;

// Hele samtalen. En sak har knapper bare det siste stedet den er nevnt, så hun aldri lurer på hvilken som gjelder.
export function tegnTrad(turer, d, gjor) {
  const sist = new Map();
  turer.forEach((t, i) => (t.kort ?? []).forEach((k) => k.id && sist.set(sakTil(k, d), i)));
  return turer.map((t, i) => {
    const vist = new Set(), kort = t.kort ?? [];
    return kort.map((k, n) => {
      const id = k.id && sakTil(k, d), s = id && d.saker.find((x) => x.id === id);
      if (s && sist.get(id) !== i) { if (vist.has(id)) return null; vist.add(id); return kompakt(s, d); }
      const medSporsmal = k.t === "sak" && kort.slice(n + 1).some((x) => x.t === "sporsmal" && sakTil(x, d) === id && d.sporsmal.find((q) => q.id === x.id)?.status !== "trukket");
      return tegn(k, d, gjor, { medSporsmal });
    }).filter(Boolean);
  });
}

// k er det som står i samtalen. Selve innholdet hentes alltid fra saken slik den er nå.
export function tegn(k, d, gjor, { medSporsmal = false } = {}) {
  const q = d.sporsmal.find((x) => x.id === k.id), s = d.saker.find((x) => x.id === (q ? q.sak : k.id));
  const lukket = s && ["iboks", "droppet"].includes(s.status);
  if (k.t === "sak") return s ? sakKort(s, d, gjor, { medSporsmal, knapper: !medSporsmal || s.status !== "aapen" }) : null;
  if (k.t === "sporsmal") return q && s ? sporsmalKort(q, s, d, gjor) : null;
  if (k.t === "svart") return s ? el("article", { klasse: "kort ferdig" }, merke(s, d), tittel(s)) : null;
  if (k.t === "liste") {
    const l = k.ider.map((id) => d.saker.find((x) => x.id === id)).filter(Boolean), naa = new Date(d.naa);
    return l.length ? el("article", { klasse: "kort" }, el("ul", {}, l.map((x) => el("li", {}, hvaMed(x),
      el("span", {}, [x.start ? (x.heldag ? stor(naer(x.start, naa)) : stor(naarKl(x.start, naa))) : x.frist ? `Frist ${naer(x.frist, naa)}` : "", x.eier && x.eier !== d.meg.navn ? `${x.eier} har tatt den` : ""].filter(Boolean).join(". ")))))) : null;
  }
  if (k.t === "taushet" || k.t === "ikke") {
    if (!q || !s) return null;
    const apen = !lukket && !(s.eier && s.eier !== q.til) && (k.t === "taushet" ? q.status === "sendt" && !q.sjekk : q.status === "besvart" && q.svar !== "ja" && q.svar !== "kalender")
      && !d.sporsmal.some((x) => x.sak === s.id && x.id > q.id && x.status !== "trukket");
    const kort = el("article", { klasse: "kort" + (apen ? " venter" : " ferdig") }, tittel(s), el("p", { klasse: "sitat" }, q.tekst));
    if (!apen) { kort.append(merke(s, d)); return kort; }
    kort.append(el("div", { klasse: "knapper" },
      k.t === "taushet" && knapp("Send på nytt", () => gjor({ hva: "del", sporsmal: q })),
      knapp("Spør noen andre", aapneForm("", () => sporForm(s, d, gjor, q.til)), k.t === "taushet"),
      knapp("Jeg tar den selv", () => gjor({ hva: "sak", id: s.id, handling: "jegtar" }), true),
      k.t === "taushet" ? knapp("Vent til i morgen", () => gjor({ hva: "sporsmal", id: q.id, handling: "vent" }), true)
        : knapp("Hva gjør vi?", () => gjor({ hva: "melding", tekst: `${q.til} kan ikke. Hva gjør vi?` }), true)));
    return kort;
  }
  if (k.t === "paaminnelse") {
    if (!s) return null;
    const utsatt = !!s.sjekk, kort = el("article", { klasse: "kort" + (lukket || utsatt ? " ferdig" : " venter") }, tittel(s), !lukket && detaljer(s, new Date(d.naa)));
    if (lukket || utsatt) { kort.append(lukket ? merke(s, d) : folger(`Jeg tar den opp igjen ${naarKl(s.sjekk, new Date(d.naa))}.`)); return kort; }
    const sak = (handling, mer) => () => gjor({ hva: "sak", id: s.id, handling, ...mer }), dager = s.frist ? dagerTil(s.frist, new Date(d.naa)) : 99;
    kort.append(el("div", { klasse: "knapper" }, knapp("I boks", sak("iboks")),
      s.eier && s.eier !== d.meg.navn && knapp(`Spør ${s.eier}`, sak("spor", { til: s.eier, gjort: true }), true),
      dager > 0 && knapp("I morgen", sak("utsett", { dager: 1 }), true), dager > 7 && knapp("Om en uke", sak("utsett", { dager: 7 }), true)));
    return kort;
  }
  if (k.t === "rutineforslag") {
    if (d.rutiner.some((r) => r.type === "morgen")) return null;
    const sett = (aktiv, kl) => gjor({ hva: "rutine", type: "morgen", aktiv, klokke: kl });
    return el("article", { klasse: "kort" }, el("div", { klasse: "knapper" }, knapp("Ja, klokka sju", () => sett(true, "07:00")),
      knapp("Et annet tidspunkt", aapneForm("", () => { const f = el("input", { type: "time", value: "06:45", id: "rk" });
        const g = el("div", {}, el("label", { for: "rk" }, "Når?", f), knapp("Lagre", () => sett(true, f.value))); g.style.cssText = "display:grid;gap:.6em"; return g; }), true),
      knapp("Nei takk", () => sett(false, "07:00"), true)));
  }
  if (k.t === "rutine") {
    const r = d.rutiner.find((x) => x.type === k.type); if (!r) return null;
    return el("article", { klasse: "kort" }, folger(`${r.type === "uke" ? "Uka som kommer" : "Dagens ting"}: ${r.aktiv ? `${r.dager.replaceAll(",", ", ")} kl. ${r.klokke.replace(":", ".")}` : "slått av"}.`),
      r.aktiv && el("div", { klasse: "knapper" }, knapp("Slå av", () => gjor({ hva: "rutine", type: r.type, aktiv: false }), true)));
  }
  return null;
}
