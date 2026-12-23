/* Heklahamster – det som er likt for begge nettsidene (den varme i roten, den frekke i frekk/).
   Lastes etter hamstere.js og nettsidens egen config.js. */
'use strict';

/* Setter sammen nettsiden: det som står i config.js og hamstere.js, og oppå det alt som er endret i verkstedet (HH.innhold).
   Kjøres én gang når siden lastes, og en gang til hvis prisen har endret seg mens kunden handlet. */
HH.applyContent = function () {
  var c = HH.config, i = HH.innhold;
  if (i) {
    c.priceNok = i.priser.hamster; c.embroideryPriceNok = i.priser.brodering; c.shippingNok = i.priser.frakt;
    c.shipWithinDays = i.levering.virkedager; c.shipLatest = i.levering.senest; c.sizeCm = i.storrelseCm;
    c.embroiderySuggestions = i.forslag; c.shop = i.butikk; c.company = i.firma; c.made = i.laget;
    c.paymentEnabled = i.betaling.aktiv; c.paymentTest = !!i.betaling.prove; c.demo = !i.betaling.aktiv || c.paymentTest;     // i testmiljøet til Vipps er alt fortsatt på prøve
    if (i.firma && i.firma.epost) c.contactEmail = i.firma.epost;
  }
  c.allInclusive = !c.embroideryPriceNok && !c.shippingNok;
  // Hvor mange dager vi tar vare på adresser og hilsener etter at hamsteren er sendt. Tomt: ikke bestemt.
  var l = i && i.lagring;
  c.keepDays = l ? { adresse: l.adresseDager, hilsen: l.hilsenDager } : { adresse: 365, hilsen: 365 };
  c.keepDays.usendt = c.keepDays.adresse && Math.max(365, c.keepDays.adresse, c.keepDays.hilsen || 0);      // ble den aldri sendt, regnes tiden fra den ble bestilt
  // Alle hamstere vi kjenner, også de som er tatt ut av butikken: en gammel hilsen skal fortsatt vise riktig hamster.
  var kjent = {};
  HH.hamsters.forEach(function (h) { kjent[h.id] = Object.assign({ line: '' }, h, c.hamsterTexts[h.id]); });
  var rekke = HH.hamsters.map(function (h) { return h.id; });
  if (i) rekke = i.hamstere.map(function (h) {
    var p = kjent[h.id] || { id: h.id, tint: /^[a-z]{2,12}$/.test(h.farge || '') ? h.farge : 'fersken', line: '', added: true };
    p.name = h.navn;
    p.nameHtml = HH.esc(h.navn).replace(/(.{3,})(hamsteren)$/, '$1&shy;$2');
    if (HH.safeImg(h.bilde)) { HH.assets = HH.assets || {}; HH.assets[h.id] = h.bilde; delete p.model; delete p.look; }     // nytt bilde: 3D-modellen og utsnittene passer ikke lenger
    if (h.mage) p.belly = h.mage;
    if (h.bred) p.bred = h.bred;
    p.cutImage = HH.safeImg(h.utklipp) || null;
    p.belly = p.belly || { x: 50, y: 66, w: 36 };
    Object.keys(h.tekst || {}).forEach(function (k) { if (h.tekst[k]) p[k] = h.tekst[k]; });
    kjent[h.id] = p;
    return h.id;
  });
  HH.known = kjent;
  c.products = rekke.map(function (id) { return kjent[id]; });
};
HH.esc = function (s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
};
/* Bare bilder fra vårt eget nettsted. Alt annet blir tomt. */
HH.safeImg = function (url) { return /^\/(bilder|assets)\/[\w./-]+$/.test(url || '') ? url : ''; };
HH.applyContent();

/* Tekster som er endret i verkstedet. Elementer merket data-tekst="nøkkel" får ny tekst; linjeskift blir <br>. */
HH.applyTexts = function (root) {
  var t = (HH.innhold && HH.innhold.tekster) || {};
  (root || document).querySelectorAll('[data-tekst]').forEach(function (el) {
    var ny = t[el.dataset.tekst];
    if (ny != null) el.innerHTML = HH.esc(ny).replace(/\n/g, '<br>');
  });
};
HH.applyTexts();

/* Firmaopplysningene fra verkstedet. <span data-firma="navn"> beholder det som står der til feltet er fylt inn. */
HH.applyCompany = function (root) {
  var f = HH.config.company || {}, e = HH.esc;
  var epost = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(f.epost || '') ? f.epost : '';
  var v = {
    navn: e(f.navn), orgnr: e(String(f.orgnr || '').replace(/(\d{3})(?=\d)/g, '$1 ')), telefon: e(f.telefon),
    adresse: f.adresse && f.sted ? e(f.adresse + ', ' + ((f.postnr || '') + ' ' + f.sted).trim()) : '',
    epost: epost && '<a href="mailto:' + e(epost) + '">' + e(epost) + '</a>',
    mva: f.orgnr ? (f.mva ? 'Merverdiavgift er med i prisen.' : 'Vi er ikke registrert for merverdiavgift, så det er ingen avgift i prisen.') : ''
  };
  (root || document).querySelectorAll('[data-firma]').forEach(function (el) { if (v[el.dataset.firma]) el.innerHTML = v[el.dataset.firma]; });
};
HH.applyCompany();
/* Hvor lenge vi lagrer, slik det er bestemt i verkstedet. <span data-lagring="hilsen"> får tiden. Er den ikke bestemt, skjules hele [data-lagring-om],
   og det som er merket data-lagring-mangler, vises i stedet. */
HH.keepText = function (dager) { return { 30: '30 dager', 90: 'tre måneder', 180: 'seks måneder', 365: 'ett år', 730: 'to år', 1825: 'fem år' }[dager] || dager + ' dager'; };
HH.applyKeep = function (root) {
  var t = HH.config.keepDays; root = root || document;
  root.querySelectorAll('[data-lagring]').forEach(function (el) {
    var dager = t[el.dataset.lagring];
    if (dager) el.textContent = HH.keepText(dager); else (el.closest('[data-lagring-om]') || el).hidden = true;
  });
  root.querySelectorAll('[data-lagring-mangler]').forEach(function (el) { el.hidden = !!(t.adresse && t.hilsen); });
};
HH.applyKeep();
/* Har kunden skrevet ordene selv? Et av forslagene våre kan alle velge, og da gjelder angreretten. Serveren gjør det samme (hh.our_words). */
HH.ownWords = function (ord) {
  var rens = function (t) { return String(t || '').replace(/\s+/g, ' ').trim().toLowerCase(); }, o = rens(ord);
  return !!o && !(HH.config.embroiderySuggestions || []).some(function (f) { return rens(f) === o; });
};
/* Til skjemaet der mottakeren kan ta kontakt: e-postadressen vår, når den er lagt inn i verkstedet. */
HH.contactLine = function () {
  var p = document.createElement('p'); p.innerHTML = ' Du kan også skrive til <span data-firma="epost"></span>.';
  HH.applyCompany(p);
  return p.querySelector('a') ? p.innerHTML : '';
};

/* Prisen for en bestilling. Serveren regner ut den samme, og det er den som gjelder. */
HH.priceOf = function (draft) {
  var emb = String(draft.embroidery || '').trim() ? HH.config.embroideryPriceNok : 0;
  var c = HH.config;
  return { base: c.priceNok, embroidery: emb, shipping: c.shippingNok, total: c.priceNok + emb + c.shippingNok };
};
/* «tirsdag 5. januar» */
HH.dateText = function (iso) {
  var d = iso && new Date(String(iso).slice(0, 10) + 'T12:00:00');
  return d && !isNaN(d) ? d.toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
};
/* Det kjøperen får vite om pengene sine. Likt på begge nettsidene. Tom når det ikke er noe å si. */
HH.paymentText = function (o) {
  var b = o.betaling || {}, kr = Number(o.sum) + ' kr', dag = b.dato ? ' ' + HH.dateText(b.dato) : '';
  var t = {
    reservert: kr + ' er reservert i Vipps, og trekkes når hamsteren er sendt.',
    trukket: 'Betalt med Vipps. ' + kr + ' ble trukket' + dag + '.',
    slippes: kr + ' var bare reservert i Vipps. Reservasjonen slippes av seg selv, og du blir ikke trukket.',
    sluppet: 'Reservasjonen i Vipps er sluppet. Du er ikke trukket for noe.',
    paa_vei: 'Du får ' + kr + ' tilbake i Vipps.',
    tilbake: kr + ' er betalt tilbake i Vipps' + dag + '.',
    aldri: 'Den ble ikke betalt i tide, og ingen penger er trukket. Du kan bestille på nytt.'
  }[b.status];
  return t ? (o.prove && b.status !== 'aldri' ? 'I testmiljøet: ' : '') + t : '';
};
/* Hva som skjer med pengene hvis kjøperen avbestiller nå. */
HH.cancelText = function (o) {
  var s = (o.betaling || {}).status;
  return s === 'reservert' ? ' Pengene er bare reservert, og slippes av seg selv.' : s === 'trukket' ? ' Du får pengene tilbake i Vipps.' : '';
};
/* Hamsteren til en hilsen eller bestilling, også når den er tatt ut av butikken etterpå. */
HH.productOf = function (id, name, image) {
  var p = HH.known[id];
  if (!p) {
    p = HH.known[id] = { id: id, name: name || 'Hamsteren din', nameHtml: HH.esc(name || 'Hamsteren din'), line: '', tint: 'fersken', belly: { x: 50, y: 66, w: 36 }, added: true };
    if (HH.safeImg(image)) { HH.assets = HH.assets || {}; HH.assets[id] = image; }
  }
  return p;
};

HH.product = function (id) {
  return HH.config.products.find(function (p) { return p.id === id; }) || null;
};

/* Teller synlige tegn (ikke UTF-16-enheter), slik at emoji og æøå telles som ett tegn. */
HH.chars = function (text) {
  if (window.Intl && Intl.Segmenter) {
    return Array.from(new Intl.Segmenter('nb', { granularity: 'grapheme' }).segment(text), function (s) { return s.segment; });
  }
  return Array.from(text);
};
/* Nålen kan bokstaver, tall og vanlige tegn, men ikke emoji. De tas bort mens kunden skriver, og serveren sier også nei til dem. */
var EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\p{Emoji_Modifier}|[\u200D\uFE0F\u20E3]/gu;
HH.hasEmoji = function (text) { return String(text).search(EMOJI) >= 0; };
HH.stitchable = function (text, max) { return HH.clampChars(String(text).replace(EMOJI, ''), max); };
HH.clampChars = function (text, max) {
  var c = HH.chars(text.replace(/[\r\n]+/g, ' '));
  return c.length > max ? c.slice(0, max).join('') : c.join('');
};

/* Skriftstørrelse for broderingen, i prosent av bildebredden. Regnes ut slik at det lengste ordet
   alltid får plass på lappen, og kort tekst helst deles på to linjer. */
HH.stitchSize = function (product, text) {
  var t = String(text || '').trim();
  var longest = t.split(/\s+/).reduce(function (m, word) { return Math.max(m, HH.chars(word).length); }, 3);
  var perLine = Math.max(longest, Math.ceil(HH.chars(t).length / 2) + 1);
  return Math.max(2.6, Math.min(10, product.belly.w / (0.5 * perLine + 1.9))).toFixed(2);
};

/* Hamsterbilde med brodert tekst. Brukes i forhåndsvisning, oppsummering og på hilsensiden. */
HH.hamsterFigure = function (product, embroidery, opts) {
  opts = opts || {};
  var b = product.belly;
  var text = embroidery || '';
  return '<figure class="hamster tint-' + product.tint + (opts.cls ? ' ' + opts.cls : '') + '">' +
    '<img src="' + HH.esc(HH.config.img(product.id)) + '" alt="' + HH.esc(product.name) + ', heklet hamster" width="800" height="1000"' + (opts.lazy ? ' loading="lazy"' : '') + '>' +
    '<span class="stitch" data-stitch style="left:' + b.x + '%;top:' + b.y + '%;max-width:' + b.w + '%;width:max-content;--fs:' + HH.stitchSize(product, text) + '"' + (text ? '' : ' hidden') + '>' + HH.esc(text) + '</span>' +
    '</figure>';
};

/* Sidene som åpnes med en lenke (hilsen, adresse, bestilling): henter, og sier fra når det ikke går.
   hent() gir et løfte. tegn(svar) tegner siden. Kommer nettet tilbake, prøver vi igjen av oss selv. */
HH.openLink = function (root, hent, tegn, trygt) {
  root.innerHTML = '<p class="venter" role="status"></p>';
  var sakte = setTimeout(function () { var v = root.querySelector('.venter'); if (v) v.textContent = 'Henter …'; }, 600);
  function igjen() { window.removeEventListener('online', igjen); HH.openLink(root, hent, tegn, trygt); }
  return hent().then(function (svar) { clearTimeout(sakte); tegn(svar); }, function (e) {
    clearTimeout(sakte);
    var nett = e.kode === 'nett';
    root.innerHTML = '<div class="gr gr-missing"><h1 class="gr-title" tabindex="-1">' + (nett ? 'Vi får ikke kontakt' : 'Det stoppet opp') + '</h1>' +
      '<p>' + HH.esc(nett ? 'Sjekk at du har nett, og prøv igjen.' + (trygt ? ' ' + trygt : '') : e.kode === 'for_mange' ? e.message : 'Feilen ligger hos oss. Vent litt, og prøv igjen.' + (trygt ? ' ' + trygt : '')) + '</p>' +
      '<button class="btn btn-blaa btn-big" type="button" data-igjen>Prøv igjen</button></div>';
    root.querySelector('[data-igjen]').addEventListener('click', igjen);
    root.querySelector('h1').focus({ preventScroll: true });
    if (nett) window.addEventListener('online', igjen);
  });
};

/* Knapper med data-kopier kopierer lenken i feltet rett foran. Går ikke det, merkes teksten så den kan kopieres for hånd. */
document.addEventListener('click', function (e) {
  var b = e.target.closest && e.target.closest('[data-kopier]'); if (!b) return;
  var felt = document.getElementById(b.dataset.kopier), for_ = b.dataset.tekstFor || (b.dataset.tekstFor = b.textContent);
  var si = function (t) { b.textContent = t; clearTimeout(b._t); b._t = setTimeout(function () { b.textContent = for_; }, 3000); };
  var merk = function () { felt.focus(); felt.select(); si('Merket. Kopier den nå'); };
  if (navigator.clipboard) navigator.clipboard.writeText(felt.value).then(function () { si('Kopiert'); }, merk); else merk();
});
HH.copyField = function (id, url, knapp) {
  return '<p class="kopi"><input id="' + id + '" type="text" readonly value="' + HH.esc(url) + '" aria-label="Lenken"><button class="btn" type="button" data-kopier="' + id + '">' + HH.esc(knapp) + '</button></p>';
};

/* Netlify legger et merke nederst til høyre når prosjektet står på gratisplanen. Vi skjuler det ikke, men flytter knappene våre så ingen havner under (.har-merke i stilarkene). */
(function () {
  function start() {
    var se = function () { document.documentElement.classList.toggle('har-merke', !!document.getElementById('nl-badge-frame')); };
    se(); new MutationObserver(se).observe(document.body, { childList: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
