/* På gratisplanen legger Netlify et merke nederst til høyre på alle sidene (#nl-badge-frame).
   legg() setter inn et som er like stort og ligger på samme sted. under() gir navnet på alt man ikke får trykket på fordi merket ligger over. */
'use strict';
const STIL = 'position:fixed;bottom:0;right:0;border:0;margin:0;padding:0;background:none;z-index:2147483645;width:201px;height:64px;clip-path:path("M 3 3 H 188 V 51 H 3 Z")';
const legg = page => page.evaluate(s => { const f = document.createElement('iframe'); f.id = 'nl-badge-frame'; f.title = 'Powered by Netlify'; f.style.cssText = s; document.body.appendChild(f); return new Promise(ok => setTimeout(ok, 120)); }, STIL);
const bort = page => page.evaluate(() => { document.getElementById('nl-badge-frame').remove(); return new Promise(ok => setTimeout(() => ok(!document.documentElement.classList.contains('har-merke')), 60)); });
const under = page => page.evaluate(() => {
  const m = document.getElementById('nl-badge-frame'), ut = []; if (!m) return ['merket er ikke der'];
  const utenMerke = (e, x, y) => { m.style.visibility = 'hidden'; const t = document.elementFromPoint(x, y); m.style.visibility = ''; return t && (e.contains(t) || t.contains(e)) && t !== document.body && t !== document.documentElement; };      // ligger det bak menyen uansett, er det bare rullet dit
  for (const e of document.querySelectorAll('button, a[href], input, textarea, select, label, summary')) {
    if (e.closest('[inert]') || (e.closest('details:not([open])') && e.tagName !== 'SUMMARY')) continue;
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    let topp = 0, bunn = innerHeight;      // det som er rullet ut av syne inni en boks, teller ikke
    for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(a).overflowY)) { const q = a.getBoundingClientRect(); topp = Math.max(topp, q.top); bunn = Math.min(bunn, q.bottom); }
    if ([[r.left + r.width / 2, r.top + r.height / 2], [r.right - 6, r.top + r.height / 2], [r.right - 6, r.bottom - 4]].some(([x, y]) => y > topp && y < bunn && document.elementFromPoint(x, y) === m && utenMerke(e, x, y))) ut.push((e.id || e.className || e.tagName) + ' «' + (e.innerText || '').trim().slice(0, 24) + '»');
  }
  return ut;
});
module.exports = { legg, bort, under };
