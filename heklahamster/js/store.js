/* Heklahamster – datalag.
   Nettsidene snakker bare med HH.store. Kladden ligger i nettleseren til den er sendt. Alt annet går til /api/ (se docs/backend.md). */
'use strict';
(function () {
  var BRAND = HH.config.brand || 'varm';
  var NAVN = BRAND === 'varm' ? '' : '-' + BRAND;      // hver nettside har sin egen kladd
  var DRAFT_KEY = 'hh_kladd' + NAVN, REF_KEY = 'hh_ref' + NAVN, MEDIA_KEY = 'fil' + NAVN, OPP_KEY = 'hh_opp' + NAVN, RETUR_KEY = 'hh_retur' + NAVN, KVITT_KEY = 'hh_kvittering' + NAVN;
  var ROT = BRAND === 'varm' ? '' : '../';
  var mem = {}, sperret = false, dbPromise = null;       // mem: reserve når nettleseren blokkerer lagring

  function lsGet(key) { try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : (mem[key] || null); } catch (e) { return mem[key] || null; } }
  function lsSet(key, value) { mem[key] = value; try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* privat modus e.l. */ } }
  function lsDel(key) { delete mem[key]; try { localStorage.removeItem(key); } catch (e) { /* ignorer */ } }
  /* Et avtrykk av bestillingen, så vi kjenner den igjen uten å la navn, adresse og hilsen bli liggende i nettleseren. */
  function avtrykk(s) { var a = 0xdeadbeef, b = 0x41c6ce57; for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 2654435761); b = Math.imul(b ^ s.charCodeAt(i), 1597334677); } return s.length + '-' + (a >>> 0) + '-' + (b >>> 0); }

  // Lyd og video er for store for localStorage.
  function db() {
    if (!dbPromise) dbPromise = new Promise(function (resolve) {
      try {
        var req = indexedDB.open('hh', 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = req.onblocked = function () { resolve(null); };
      } catch (e) { resolve(null); }
    });
    return dbPromise;
  }
  function kv(mode, fn) {
    return db().then(function (d) {
      if (!d) return undefined;
      return new Promise(function (resolve) {
        try {
          var tx = d.transaction('kv', mode), req = fn(tx.objectStore('kv'));
          tx.oncomplete = function () { resolve(req && req.result); };
          tx.onerror = tx.onabort = function () { resolve(undefined); };
        } catch (e) { resolve(undefined); }
      });
    });
  }

  /* Alle feil fra HH.store har .kode (f.eks. 'pris_endret'), .felt (hvilket felt det gjelder) og en melding kunden kan lese. */
  function feil(kode, melding, felt, status) { var e = new Error(melding); e.kode = kode; e.felt = felt || ''; e.status = status || 0; return e; }
  function api(vei, data) {
    var ctrl = window.AbortController ? new AbortController() : null, t = ctrl && setTimeout(function () { ctrl.abort(); }, 25000);
    return fetch(ROT + 'api/' + vei, {
      method: data ? 'POST' : 'GET', body: data ? JSON.stringify(data) : undefined, credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer',
      signal: ctrl ? ctrl.signal : undefined, headers: data ? { 'content-type': 'application/json', 'x-hh': '1' } : {}
    }).catch(function () {
      throw feil('nett', navigator.onLine === false ? 'Du er uten nett akkurat nå. Det du har skrevet, er trygt.' : 'Vi får ikke kontakt akkurat nå. Det du har skrevet, er trygt. Prøv en gang til.');
    }).then(function (r) {
      return r.json().catch(function () { throw feil('server', 'Noe gikk galt hos oss. Det du har skrevet, er trygt. Prøv en gang til.', '', r.status); }).then(function (j) {
        if (r.ok) return j;
        var f = j.feil || {};
        throw feil(f.kode || 'server', f.melding || 'Noe gikk galt hos oss. Prøv en gang til.', f.felt, r.status);
      });
    }).then(function (j) { clearTimeout(t); return j; }, function (e) { clearTimeout(t); throw e; });
  }
  // Ukjent eller utløpt lenke er et svar, ikke en feil. Alt annet (uten nett, serverfeil) må vises som det.
  function ellerNull(e) { if (e.status === 404) return null; throw e; }
  var erNokkel = function (t) { return /^[0-9a-f]{32}$/.test(t || ''); };

  HH.mimeOf = function (file) {
    var t = String(file.type || '').split(';')[0].toLowerCase();
    if (t) return t;
    var ende = (String(file.name || '').match(/\.(\w+)$/) || [])[1];
    return ({ m4a: 'audio/mp4', mp3: 'audio/mpeg', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', amr: 'audio/amr', mov: 'video/quicktime', mp4: 'video/mp4', webm: 'video/webm', '3gp': 'video/3gpp' })[(ende || '').toLowerCase()] || '';
  };

  // Rett fra nettleseren til fillageret, med fremdrift. En fil som er kommet frem, sendes ikke på nytt om bestillingen må prøves igjen.
  var sendt = { file: null, id: null };
  function lastOpp(type, file, onProgress) {
    if (sendt.file === file && sendt.id) return Promise.resolve(sendt.id);
    var for_ = lsGet(OPP_KEY);      // sendt før kunden dro til Vipps og kom tilbake
    if (for_ && file && for_.type === type && for_.size === file.size) return Promise.resolve(for_.id);
    return api('opplasting', { type: type, mime: HH.mimeOf(file), storrelse: file.size }).then(function (o) {
      return new Promise(function (resolve, reject) {
        var x = new XMLHttpRequest();
        x.open('PUT', o.url);
        x.setRequestHeader('content-type', o.mime);
        x.upload.onprogress = function (e) { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
        x.onload = function () { if (x.status >= 200 && x.status < 300) { sendt = { file: file, id: o.id }; resolve(o.id); } else reject(feil('opplasting', 'Filen kom ikke frem. Prøv en gang til.', 'hilsen', x.status)); };
        x.onerror = x.ontimeout = x.onabort = function () { reject(feil('nett', 'Forbindelsen ble brutt mens filen ble sendt. Prøv en gang til.', 'hilsen')); };
        x.send(file);
      });
    });
  }

  /* Kvitteringen, slik sidene vil ha den. */
  function kvittering(r, epost) {
    return {
      order: { id: r.nr, brand: r.side, createdAt: r.opprettet, test: r.prove, productId: r.hamster, embroidery: r.brodering, priceNok: r.pris.sum,
        priceLines: { base: r.pris.hamster, embroidery: r.pris.brodering, shipping: r.pris.frakt, total: r.pris.sum },
        greetingToken: r.hilsenNokkel, greetingType: r.hilsen.type, addressToken: r.adresseNokkel || '', orderToken: r.bestillingNokkel,
        recipient: { name: r.mottaker.navn, phone: r.mottaker.mobil || '' }, buyerEmail: epost, dueDate: r.frist },
      greeting: { token: r.hilsenNokkel, brand: r.side, productId: r.hamster, embroidery: r.brodering, type: r.hilsen.type, text: r.hilsen.tekst, revealSender: r.hilsen.visAvsender, senderName: r.hilsen.avsender }
    };
  }

  HH.store = {
    // ----- Kladd (det kunden holder på å fylle ut) -----
    loadDraft: function () { return lsGet(DRAFT_KEY); },
    saveDraft: function (draft) { lsSet(DRAFT_KEY, draft); },
    /* huskRef: rett etter at bestillingen er sendt. Ligger den samme kladden åpen i en fane til, blir den ikke bestilt to ganger. */
    clearDraft: function (huskRef) { lsDel(DRAFT_KEY); if (!huskRef) lsDel(REF_KEY); lsDel(OPP_KEY); return HH.store.saveDraftMedia(null); },
    saveDraftMedia: function (file) { lsDel(OPP_KEY); mem[MEDIA_KEY] = file; return kv('readwrite', function (s) { return file ? s.put(file, MEDIA_KEY) : s.delete(MEDIA_KEY); }); },
    loadDraftMedia: function () { return kv('readonly', function (s) { return s.get(MEDIA_KEY); }).then(function (v) { return v === undefined ? (mem[MEDIA_KEY] || null) : v; }); },

    /* ----- Bestill -----
       opts.onProgress(0–1) mens lyd eller video sendes. Avvises med en feil som har .kode, .felt og en lesbar melding.
       Samme innhold sendt to ganger (dobbelttrykk, dårlig nett) gir samme bestilling. Skal den betales, er svaret bare { betal: adressen til Vipps }.
       Fikk vi aldri svar, og kunden rettet noe før neste forsøk, spør vi om den første likevel kom frem. Da er svaret den, med .forste = true. */
    createOrder: function (draft, mediaFile, opts) {
      opts = opts || {};
      var spor = draft.addrMode === 'spor', type = draft.greetType;
      return (type === 'tekst' ? Promise.resolve(null) : lastOpp(type, mediaFile, opts.onProgress)).then(function (fil) {
        var inn = {
          side: BRAND, hamster: draft.product, brodering: draft.embroidery, visteSum: HH.priceOf(draft).total, kjoper: draft.buyerName, epost: draft.email,
          hilsen: { type: type, tekst: type === 'tekst' ? draft.greetText : '', opplasting: fil, visAvsender: !!draft.reveal, avsender: draft.reveal ? draft.senderName : '' },
          mottaker: spor ? { modus: 'spor', navn: draft.toName, mobil: draft.toPhone } : { modus: 'har', navn: draft.toName, adresse: draft.toAddress, postnr: draft.toZip, sted: draft.toCity }
        };
        // Filen får nytt nummer når den lastes opp på nytt. Den er likevel den samme.
        var innhold = avtrykk(JSON.stringify(inn, function (k, v) { return k === 'opplasting' && v ? mediaFile.size + mediaFile.type : v; })), ref = lsGet(REF_KEY);
        if (ref && !ref.sendt && ref.innhold !== innhold && (ref.nokkel || HH.config.paymentEnabled)) {      // ikke betalt ennå: den endrede bestillingen tar plassen til den gamle
          ref.innhold = innhold; lsSet(REF_KEY, ref);
        } else if (!ref || ref.innhold !== innhold || (ref.sendt && Date.now() - ref.sendt > 6e5)) {
          ref = { innhold: innhold, ubesvart: ref ? (ref.ubesvart || []).concat(ref.venter ? ref.id : []).slice(-5) : [], id: crypto.randomUUID ? crypto.randomUUID() : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, function (c) { return (+c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> +c / 4).toString(16); }) };
          lsSet(REF_KEY, ref);
        }
        inn.klientRef = ref.id; if (ref.ubesvart && ref.ubesvart.length) inn.forrigeRef = ref.ubesvart;
        return api('bestilling', inn).catch(function (e) {
          if (e.kode === 'nett' || e.kode === 'server') { ref.venter = true; lsSet(REF_KEY, ref); }      // den kan ha kommet frem
          throw e;
        });
      }).then(function (r) {
        if (r.betal) {      // ikke betalt ennå: kladden blir liggende til pengene er på plass
          lsSet(REF_KEY, Object.assign(lsGet(REF_KEY) || {}, { nokkel: r.bestillingNokkel }));
          if (mediaFile && type !== 'tekst') lsSet(OPP_KEY, { type: type, size: mediaFile.size, id: sendt.id || (lsGet(OPP_KEY) || {}).id });
          return { betal: r.betal };
        }
        var brukt = lsGet(REF_KEY); if (brukt) lsSet(REF_KEY, { innhold: brukt.innhold, id: brukt.id, sendt: Date.now() });      // gjelder i ti minutter, se clearDraft
        sendt = { file: null, id: null };
        return Object.assign({ forste: !!r.forste }, kvittering(r, draft.email));
      }).catch(function (e) { if (e.kode === 'opplasting' || e.kode === 'alt_betalt') { sendt = { file: null, id: null }; lsDel(OPP_KEY); }
        if (e.kode === 'alt_betalt') lsDel(REF_KEY);
        throw e;
      });
    },
    /* Prisen er endret mens kunden handlet: hent den nye, og tegn oppsummeringen på nytt. */
    refreshContent: function () { return api('innhold?side=' + BRAND).then(function (i) { HH.innhold = i; HH.applyContent(); return i; }); },

    // ----- Betalingen -----
    /* Koden i adressen når kunden kommer tilbake fra Vipps. Den tas bort med en gang, og huskes i fanen til vi vet hvordan det gikk. */
    returnCode: function () {
      var u = new URL(location.href), k = u.searchParams.get('retur');
      if (k != null) {
        u.searchParams.delete('retur');
        try { history.replaceState(history.state, '', u.pathname + u.search + u.hash); } catch (e) { /* sandkasse */ }
        if (erNokkel(k)) try { sessionStorage.setItem(RETUR_KEY, k); } catch (e) { /* privat modus */ }
        return erNokkel(k) ? k : '';
      }
      try { return sessionStorage.getItem(RETUR_KEY) || ''; } catch (e) { return ''; }
    },
    forgetReturn: function () { try { sessionStorage.removeItem(RETUR_KEY); } catch (e) { /* privat modus */ } },
    /* Spør hvert tredje sekund i ett minutt. paa(status, svar): 'betalt' (kvitteringen), 'avbrutt', 'venter' og 'lenge' (nøkkelen til bestillingen, eller tom), 'borte'. */
    followPayment: function (kode, paa) {
      var start = Date.now(), nokkel = '';
      function spor() {
        api('betaling/retur', { kode: kode }).then(function (r) {
          nokkel = r.nokkel || '';
          if (r.status === 'betalt') paa('betalt', kvittering(r.kvittering, r.kvittering.epost)); else if (r.status === 'avbrutt') paa('avbrutt', nokkel); else vent();
        }, function (e) { if (e.status === 404) paa('borte'); else vent(); });
      }
      function vent() { var lenge = Date.now() - start > 57000; paa(lenge ? 'lenge' : 'venter', nokkel); if (!lenge) setTimeout(spor, 3000); }
      spor();
    },
    /* Kvitteringen ligger i fanen til fanen lukkes, så den tåler ny lasting og Tilbake. Ikke lenger enn det:
       deler man maskin med den som skal overraskes, skal ingenting stå der dagen etter. */
    saveReceipt: function (k) { mem[KVITT_KEY] = k; try { if (k) sessionStorage.setItem(KVITT_KEY, JSON.stringify(k)); else sessionStorage.removeItem(KVITT_KEY); } catch (e) { sperret = true; } },
    loadReceipt: function () { try { return JSON.parse(sessionStorage.getItem(KVITT_KEY)) || (sperret ? mem[KVITT_KEY] : null); } catch (e) { return mem[KVITT_KEY] || null; } },
    /* «Følg bestillingen» vet mer enn kvitteringen. Er den avbestilt, er det ingen kvittering å gå tilbake til. */
    syncReceipt: function (token, o) {
      var k = HH.store.loadReceipt(); if (!k || k.order.orderToken !== token) return;
      if (o.steg === 'avbestilt') return HH.store.saveReceipt(null);
      k.order.embroidery = o.brodering; k.order.recipient.name = o.mottaker; k.order.dueDate = o.frist;
      if (!o.venterAdresse) k.order.addressToken = '';
      HH.store.saveReceipt(k);
    },
    /* Avbestilt på en annen telefon i mellomtiden? Da viser vi bestillingen i stedet for kvitteringen. */
    checkReceipt: function (k) {
      HH.store.getOrder(k.order.orderToken).then(function (o) {
        if (o && (o.steg === 'avbestilt' || (o.betaling || {}).status === 'tilbake')) { HH.store.saveReceipt(null); location.replace(HH.store.orderUrl(k.order.orderToken)); }
      }, function () {});
    },
    payAgain: function (token) { return api('betaling/ny', { nokkel: token }); },
    /* Nøkkelen til bestillingen kladden hører til, når den er sendt til Vipps men ikke betalt så vidt vi vet. */
    pendingOrder: function () { return (lsGet(REF_KEY) || {}).nokkel || ''; },

    // ----- Mottakeren -----
    /* null når lenken ikke finnes. Avvises når vi ikke får kontakt, så siden kan si det som det er. */
    getGreeting: function (token) {
      var lapp = /^[0-9a-f]{38}$/.test(token);
      if (!erNokkel(token) && !lapp) return Promise.resolve(null);
      /* Koden på merkelappen åpner hilsenen når pakken er lukket. Før det går den til siden for dem som lager hamsteren.
         En mobil som skannet den mens hamsteren ble laget, kommer alltid dit, og det gjør også alle som er logget inn i Verkstedet. Hilsenen er ikke til dem (se verksted/js/lapp.js). */
      var tilLappen = function () {
        addEventListener('pageswap', function (e) { if (e.viewTransition) e.viewTransition.skipTransition(); });      // denne siden er kanskje ikke tegnet ennå, og da kan den ikke gli over i den neste
        location.replace(ROT + 'verksted/lapp.html#' + token); return new Promise(function () {});
      };
      try { if (lapp && (localStorage.getItem('hh_rolle') || (localStorage.getItem('hh_laget') || '').indexOf(token.slice(0, 10)) >= 0)) return tilLappen(); } catch (e) { /* privat modus */ }
      return api('hilsen', { nokkel: token }).then(function (h) {
        if (h.lapp) return tilLappen();
        return { mediaUrl: h.medieUrl || '', greeting: { token: token, brand: h.side, productId: h.hamster, productName: h.hamsterNavn, image: h.bilde, embroidery: h.brodering,
          type: h.type, text: h.tekst, revealSender: h.visAvsender, senderName: h.avsender, reported: h.meldt } };
      }, ellerNull);
    },
    reportGreeting: function (token, reason) { return api('hilsen/meld', { nokkel: token, grunn: reason || '' }); },
    getAddressRequest: function (token) {
      if (!erNokkel(token)) return Promise.resolve(null);
      return api('adresse', { nokkel: token }).then(function (r) { return { firstName: r.fornavn, done: r.ferdig, canFix: !!r.kanEndre, test: r.prove }; }, ellerNull);
    },
    saveAddress: function (token, addr) { return api('adresse/lagre', { nokkel: token, adresse: addr.address, postnr: addr.zip, sted: addr.city }); },

    // ----- Kjøperen følger med på bestillingen sin (bestilling.html#<nøkkel>) -----
    getOrder: function (token) {
      return !erNokkel(token) ? Promise.resolve(null) : api('min', { nokkel: token }).then(function (o) {
        if (HH.store.pendingOrder() === token && o.steg !== 'venter_betaling' && o.steg !== 'avbestilt') HH.store.clearDraft();      // betalt: kladden er brukt opp
        return o;
      }, ellerNull);
    },
    changeOrder: function (token, endring) { return api('min/endre', Object.assign({ nokkel: token }, endring)); },

    greetingUrl: function (token) { return new URL('hilsen.html', location.href).href.split('#')[0] + '#' + token; },
    addressUrl: function (token) { return new URL('adresse.html', location.href).href.split('#')[0] + '#' + token; },
    orderUrl: function (token) { return new URL('bestilling.html', location.href).href.split('#')[0] + '#' + token; }
  };
})();
