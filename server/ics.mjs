// Kalender. Hun abonnerer én gang. Den som svarer får én enkelt avtale som fil.
const pad = (n) => String(n).padStart(2, "0");
const stempel = (iso) => { const d = new Date(iso);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`; };
const esc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

// ICS krever linjer under 75 oktetter. Æ, ø og å er to, og må ikke deles på midten.
function brett(linje) {
  const b = Buffer.from(linje, "utf8");
  if (b.length <= 73) return linje;
  const ut = []; let i = 0;
  while (i < b.length) {
    let j = Math.min(i + 72, b.length);
    while (j < b.length && (b[j] & 0xc0) === 0x80) j--;
    ut.push(b.subarray(i, j).toString("utf8")); i = j;
  }
  return ut.join("\r\n ");
}
import { datonokkel, dagPluss } from "./public/tid.js";

function hendelse(s) {
  const l = ["BEGIN:VEVENT", `UID:${s.id}@jajumi`, `DTSTAMP:${stempel(s.endret)}`, `LAST-MODIFIED:${stempel(s.endret)}`];
  if (s.heldag) {
    const slutt = dagPluss(s.slutt ?? s.start, 1, 12);
    l.push(`DTSTART;VALUE=DATE:${datonokkel(s.start).replaceAll("-", "")}`, `DTEND;VALUE=DATE:${datonokkel(slutt).replaceAll("-", "")}`);
  } else {
    l.push(`DTSTART:${stempel(s.start)}`, `DTEND:${stempel(s.slutt ?? new Date(+new Date(s.start) + 36e5))}`);
  }
  l.push(brett("SUMMARY:" + esc(s.gjelder ? `${s.gjelder}: ${s.tittel}` : s.tittel)));
  if (s.sted) l.push(brett("LOCATION:" + esc(s.sted)));
  const notat = (s.fakta ? JSON.parse(s.fakta) : []).map(([a, b]) => `${a}: ${b}`).join("\n");
  if (notat) l.push(brett("DESCRIPTION:" + esc(notat)));
  l.push("END:VEVENT");
  return l;
}
const pakk = (inn) => ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jajumi//NO", "CALSCALE:GREGORIAN",
  "METHOD:PUBLISH", ...inn, "END:VCALENDAR"].join("\r\n") + "\r\n";

export const kalender = (saker) => pakk(["X-WR-CALNAME:Jajumi", "X-PUBLISHED-TTL:PT30M",
  "REFRESH-INTERVAL;VALUE=DURATION:PT30M", ...saker.filter((s) => s.start).flatMap(hendelse)]);
export const enkelt = (sak) => pakk(hendelse(sak));
