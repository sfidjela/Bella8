/* Tegner ett bilde av gangen: window.tegn(film, sekund). Tidene følger stemmen i film/lyd. */
(function () {
  var S = document.getElementById('s');
  var GUL = '#f7e83d', ROSA = '#ff8db7', BLAA = '#314ee8', HVIT = '#fffdf5', SVART = '#171717';
  // Hakkete som dukkefilm: alt som beveger seg, står i 1/12 sekund om gangen, og hamsterne sitter aldri helt stille.
  function hakk(t) { return Math.floor(t * 12 + 1e-6); }
  function rist(n, k) { var x = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }
  function klem(x) { return Math.max(0, Math.min(1, x)); }
  function myk(x) { x = klem(x); return x * x * (3 - 2 * x); }
  var minne = {};
  function figur(id, tekst) {
    var k = id + '|' + tekst;
    if (!minne[k]) minne[k] = HH.cutout(HH.config.products.filter(function (p) { return p.id === id; })[0], tekst);
    return minne[k];
  }
  // inn: sekunder siden hamsteren kom. Den spretter opp nedenfra og setter seg.
  function hamster(id, tekst, midt, bunn, hoyde, t, inn, ekstra) {
    var p = HH.config.products.filter(function (q) { return q.id === id; })[0], a = p.cut.ar.split('/'), b = hoyde * a[0] / a[1];
    var n = Math.floor(hakk(t) / 2), steg = Math.floor(inn * 12), y = [900, 380, -60, -34, 0][Math.min(steg, 4)], sy = [1.12, 1.1, 1.04, .93, 1][Math.min(steg, 4)];
    if (steg < 0) return '';
    var rot = rist(n, id.length + midt) * .9 + (ekstra && ekstra.rot || 0), x = (ekstra && ekstra.x || 0);
    return '<div class="h" style="--hh:' + hoyde + 'px;left:' + (midt - b / 2) + 'px;top:' + (bunn - hoyde) + 'px;width:' + b + 'px;transform:translate(' + (x + rist(n, 7) * 1.5) + 'px,' + y + 'px) rotate(' + rot + 'deg) scale(' + (2 - sy) + ',' + sy + ')">' + figur(id, tekst) + '</div>';
  }
  function tittel(tekst, top, px, stil) { return '<h1 style="left:64px;right:40px;top:' + top + 'px;font-size:' + px + 'px;' + (stil || '') + '">' + tekst + '</h1>'; }
  function fot(stil) { return '<div class="fot" style="' + (stil || '') + '"><span>heklahamster.no/frekk</span><span>Fantomtegninger</span></div>'; }

  var filmer = {
    si: function (t) {
      var kutt = [[0, 'trott', 'Øh', GUL, SVART], [3.55, 'polse', 'Du snorker', ROSA, SVART], [5.5, 'stripe', 'Det var meg', BLAA, HVIT], [7.2, 'skjev', 'Ring moren din', GUL, SVART], [8.95, 'tann', 'Du skylder meg', ROSA, SVART], [10.85, 'klump', 'Unnskyld', BLAA, HVIT]];
      if (t < 12.35) {
        var i = kutt.length - 1; while (t < kutt[i][0]) i--;
        var k = kutt[i], over = i ? '«' + k[2] + '»' : 'Noen ting\ner vanskelige\nå si.';
        S.style.background = k[3]; S.style.color = k[4];
        return tittel(over, i ? 250 : 200, i ? (k[2].length > 11 ? 124 : 150) : 148, i ? 'text-align:center;left:20px;right:20px' : '') + hamster(k[1], k[2], 540, 1540, i ? 1010 : 860, t, t - k[0] + (i ? 0 : 1)) + (i ? '' : fot());
      }
      S.style.background = GUL; S.style.color = SVART;
      if (t < 14.55) return tittel('Si det med\nen hamster.', 230, 184) + hamster('polse', 'Du snorker', 178, 1500, 640, t, t - 12.35) + hamster('stripe', 'Det var meg', 528, 1500, 620, t, t - 12.5) + hamster('skjev', 'Ring moren din', 884, 1500, 580, t, t - 12.65) + fot();
      var skrevet = 'Hva hadde din sagt?'.slice(0, Math.max(0, Math.floor((t - 15.9) * 16)));
      return tittel('Du har\n20 tegn.', 220, 210) + hamster('glis', skrevet, 540, 1500, 830, t, t - 14.55) +
        fot();
    },
    bytt: function (t) {
      S.style.background = 'linear-gradient(90deg,' + ROSA + ' 50%,' + GUL + ' 50%)'; S.style.color = SVART;
      var ut = '', b = 0;                                       // b: 0 = skiltene står rett, 1 = byttet
      if (t > 5.45) b = myk((t - 5.45) / .5); if (t > 8.25) b = 1 - myk((t - 8.25) / .6);
      b = Math.round(b * 6) / 6;
      var feil = t > 6.2 && t < 8.3, x = feil ? rist(hakk(t), 3) * 14 : 0, bue = Math.sin(b * Math.PI) * 150;
      if (t < 10.2) ut += '<div class="tl" style="line-height:1.03;top:240px;font-size:' + (feil ? 146 : 128) + 'px;color:#171717">' + (feil ? 'Nei, nei, nei.' : t < 3.1 ? 'Denne er til mor.' : t < 5.45 ? 'Denne er ikke til mor.' : t > 8.9 ? 'Sånn.' : '') + '</div>';
      else if (t < 14.75) ut += '<div class="tl" style="line-height:1.03;top:220px;font-size:102px;color:#171717">14. februar er både morsdag og valentins&shy;dag.</div>';
      else ut += '<div class="tl" style="line-height:1.03;top:220px;font-size:178px;color:#171717">Ikke bytt om på dem.</div>';
      ut += hamster('tann', 'Takk for matpakkene', 272, 1340, 740, t, t + 1, { x: x }) + hamster('klump', 'Du er deilig', 808, 1340, 740, t, t - 2.95, { x: -x });
      var mor = 272 + 536 * b, ikke = 808 - 536 * b;
      ut += '<div class="skilt" style="width:300px;left:' + (mor - 150) + 'px;top:' + (1376 - bue) + 'px;z-index:3">Mor</div>';
      if (t > 3.2) ut += '<div class="skilt" style="width:420px;left:' + (ikke - 210) + 'px;top:' + (1376 + bue * .5) + 'px;z-index:2">Ikke mor</div>';
      if (t > 14.75) ut += '<div class="fot" style="bottom:345px;justify-content:center;font-size:40px"><span>Bestill senest mandag 1. februar</span></div>';
      return ut + '<div class="fot" style="bottom:285px;font-size:34px"><span>heklahamster.no/frekk</span><span style="font-weight:500">Fantomtegninger</span></div>';
    },
    hvemslutt: function (t) {
      S.style.background = BLAA; S.style.color = GUL;
      return tittel('Hvem\nmistenker\ndu?', 220, 208) + hamster('polse', 'Vi må snakke', 540, 1530, 640, t, t - .1) + fot('color:#fffdf5');
    }
  };
  window.lengde = { si: 18.6, bytt: 18.2, hvemslutt: 3.6 };
  window.tegn = function (film, t) { S.innerHTML = filmer[film](Math.floor(t * 12 + 1e-6) / 12); };
  window.tekst = function (s) { S.style.background = 'transparent'; S.innerHTML = s ? '<div class="tl"><b>' + s + '</b></div>' : '<div class="fot" style="bottom:300px;color:#fffdf5;text-shadow:0 0 8px #000"><span style="font-size:30px">Fantomtegninger</span></div>'; };
  window.klar = 1;
})();
