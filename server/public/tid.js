// Alt lagres i UTC og vises i Oslo-tid. Modellen skriver klokkeslett slik de står
// på lappen, uten tidssone, og gjør derfor aldri feil på sommertid.
const SONE = "Europe/Oslo";
const DAGER = ["søndag", "mandag", "tirsdag", "onsdag", "torsdag", "fredag", "lørdag"];
const MND = ["januar", "februar", "mars", "april", "mai", "juni", "juli", "august",
  "september", "oktober", "november", "desember"];
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: SONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});

export function deler(d) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(d)).map((x) => [x.type, x.value]));
  const aar = +p.year, mnd = +p.month, dag = +p.day;
  return { aar, mnd, dag, time: +p.hour, min: +p.minute, sek: +p.second,
    ukedag: new Date(Date.UTC(aar, mnd - 1, dag)).getUTCDay() };
}

function lokalTilUtc(aar, mnd, dag, time = 0, min = 0) {
  const onsket = Date.UTC(aar, mnd - 1, dag, time, min);
  let t = onsket;
  for (let i = 0; i < 2; i++) {                        // to runder treffer også rundt sommertid
    const p = deler(t);
    t += onsket - Date.UTC(p.aar, p.mnd - 1, p.dag, p.time, p.min);
  }
  return new Date(t);
}

// «2027-01-14» eller «2027-01-14T08:30». Gir null hvis datoen ikke finnes.
export function fraOslo(s) {
  if (typeof s !== "string") return null;
  if (/(Z|[+-]\d\d:?\d\d)$/.test(s) && s.includes("T")) {
    const d = new Date(s); return isNaN(d) ? null : d;
  }
  const m = s.trim().match(/^(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d)?)?$/);
  if (!m) return null;
  const [aar, mnd, dag, time, min] = m.slice(1).map((x) => Number(x ?? 0));
  if (mnd < 1 || mnd > 12 || time > 23 || min > 59) return null;
  if (dag < 1 || dag > new Date(Date.UTC(aar, mnd, 0)).getUTCDate()) return null;
  return lokalTilUtc(aar, mnd, dag, time, min);
}

export const harKlokke = (s) => /[T ]\d\d:\d\d/.test(String(s ?? ""));
const to = (n) => String(n).padStart(2, "0");
export const klokke = (d) => { const p = deler(d); return `${to(p.time)}.${to(p.min)}`; };
export const datonokkel = (d) => { const p = deler(d); return `${p.aar}-${to(p.mnd)}-${to(p.dag)}`; };

export function dato(d, naa = new Date()) {
  const p = deler(d);
  return `${DAGER[p.ukedag]} ${p.dag}. ${MND[p.mnd - 1]}` + (Math.abs(new Date(d) - naa) > 300 * 864e5 ? ` ${p.aar}` : "");
}
export function dagerTil(d, naa) {
  const a = deler(d), b = deler(naa);
  return Math.round((Date.UTC(a.aar, a.mnd - 1, a.dag) - Date.UTC(b.aar, b.mnd - 1, b.dag)) / 864e5);
}
export function naer(d, naa) {
  const n = dagerTil(d, naa);
  return n === 0 ? "i dag" : n === 1 ? "i morgen" : n === -1 ? "i går" : dato(d, naa);
}
export function dagPluss(d, dager, time, min = 0) {
  const p = deler(d);
  const k = new Date(Date.UTC(p.aar, p.mnd - 1, p.dag + dager));
  return lokalTilUtc(k.getUTCFullYear(), k.getUTCMonth() + 1, k.getUTCDate(), time ?? p.time, time === undefined ? p.min : min);
}
export const stor = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// «torsdag 25. september» når den 25. er en fredag. Returnerer det som er galt.
export function ukedagsfeil(tekst, naa) {
  const re = new RegExp(`(${DAGER.join("|")})\\s+(?:den\\s+)?(\\d{1,2})\\.\\s*(${MND.join("|")})(?:\\s+(\\d{4}))?`, "gi");
  const feil = [];
  for (const m of String(tekst).matchAll(re)) {
    const dag = +m[2], mnd = MND.indexOf(m[3].toLowerCase());
    const her = deler(naa).aar;
    const aar = m[4] ? +m[4] : [her - 1, her, her + 1].sort((a, b) =>
      Math.abs(Date.UTC(a, mnd, dag) - naa) - Math.abs(Date.UTC(b, mnd, dag) - naa))[0];
    const d = new Date(Date.UTC(aar, mnd, dag));
    if (d.getUTCMonth() !== mnd) { feil.push(`${m[0]} finnes ikke`); continue; }
    const rett = DAGER[d.getUTCDay()];
    if (rett !== m[1].toLowerCase()) feil.push(`${dag}. ${MND[mnd]} ${aar} er en ${rett}, ikke en ${m[1].toLowerCase()}`);
  }
  return feil;
}

// «Torsdag 14. januar kl. 08.30–14.00»
export function naarTekst(s, naa) {
  if (!s.start) return s.frist ? `Senest ${dato(s.frist, naa)}` : null;
  if (s.heldag) return stor(dato(s.start, naa)) + (s.slutt && s.slutt !== s.start ? ` til ${dato(s.slutt, naa)}` : "");
  const sammeDag = s.slutt && dato(s.slutt, naa) === dato(s.start, naa);
  return `${stor(dato(s.start, naa))} kl. ${klokke(s.start)}` + (s.slutt ? sammeDag ? `–${klokke(s.slutt)}` : ` til ${dato(s.slutt, naa)} kl. ${klokke(s.slutt)}` : "");
}
