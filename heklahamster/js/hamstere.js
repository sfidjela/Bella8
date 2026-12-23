/* Heklahamster – hamsterne, felles for begge nettsidene.
   Hver hamster hekles for seg, så listen viser eksempler. Slik legger du inn en ny som er laget:
   1. Legg bildet i assets/<id>.webp (800 × 1000, hamsteren midt i) og et utklipp uten bakgrunn i frekk/assets/kutt-<id>.webp.
   2. Legg til en linje her, og en tekst i js/config.js og frekk/js/config.js.
   belly: hvor teksten ligger på bildet (prosent). cut: det samme på utklippet (frekk/js/config.js har egne mål).
   I js/config.js kan «bred» settes: lappens bredde delt på høyden i teppet. Uten verdi brukes 0.8.
   model: hvor teksten festes på 3D-modellen. Uten model vises bare bildet. */
'use strict';
window.HH = window.HH || {};
HH.hamsters = [
  { id: 'skjev', name: 'Skjevehamsteren', nameHtml: 'Skjeve&shy;hamsteren', tint: 'blaa',
    belly: { x: 53, y: 68, w: 36 }, cut: { ar: '590 / 885', x: 49, y: 71, w: 50 }, model: { pos: '0 -0.26 0.59', normal: '0 0 1' } },
  { id: 'polse', name: 'Pølsehamsteren', nameHtml: 'Pølse&shy;hamsteren', tint: 'blaa',
    belly: { x: 45, y: 65, w: 30 }, cut: { ar: '486 / 864', x: 41, y: 68, w: 55 }, model: { pos: '-0.09 -0.34 0.35', normal: '0 0 1' } },
  { id: 'glis', name: 'Glishamsteren', nameHtml: 'Glis&shy;hamsteren', tint: 'gul',
    belly: { x: 50, y: 67, w: 42 }, cut: { ar: '551 / 772', x: 50, y: 72, w: 68 }, model: { pos: '0 -0.43 0.56', normal: '0 0 1' } },
  { id: 'stripe', name: 'Stripehamsteren', nameHtml: 'Stripe&shy;hamsteren', tint: 'rosa',
    belly: { x: 57, y: 67, w: 38 }, cut: { ar: '549 / 816', x: 61, y: 71, w: 62 }, model: { pos: '0.14 -0.40 0.45', normal: '0 0 1' } },
  { id: 'lang', name: 'Langhamsteren', nameHtml: 'Lang&shy;hamsteren', tint: 'rosa',
    belly: { x: 50, y: 60, w: 30 }, cut: { ar: '348 / 943', x: 50, y: 57, w: 66 }, model: { pos: '0 -0.17 0.19', normal: '0 0 1' } },
  { id: 'tann', name: 'Tannhamsteren', nameHtml: 'Tann&shy;hamsteren', tint: 'gul',
    belly: { x: 51, y: 67, w: 44 }, cut: { ar: '515 / 777', x: 50, y: 71, w: 77 }, model: { pos: '0.01 -0.40 0.52', normal: '0 0 1' } },
  { id: 'banan', name: 'Bananhamsteren', nameHtml: 'Banan&shy;hamsteren', tint: 'blaa',
    belly: { x: 47, y: 67, w: 29 }, cut: { ar: '467 / 826', x: 47, y: 71, w: 56 }, model: { pos: '-0.03 -0.40 0.34', normal: '0 0 1' } },
  { id: 'bust', name: 'Bustehamsteren', nameHtml: 'Buste&shy;hamsteren', tint: 'gul',
    belly: { x: 50, y: 66, w: 42 }, cut: { ar: '670 / 913', x: 50, y: 64, w: 52 }, model: { pos: '0 -0.32 0.48', normal: '0 0 1' } },
  { id: 'klump', name: 'Klumphamsteren', nameHtml: 'Klump&shy;hamsteren', tint: 'fersken',
    belly: { x: 51, y: 66, w: 46 }, cut: { ar: '509 / 734', x: 51, y: 70, w: 81 }, model: { pos: '0.01 -0.38 0.59', normal: '0 0 1' } },
  { id: 'rest', name: 'Resthamsteren', nameHtml: 'Rest&shy;hamsteren', tint: 'fersken',
    belly: { x: 51, y: 71, w: 42 }, cut: { ar: '505 / 797', x: 50, y: 76, w: 75 }, model: { pos: '-0.01 -0.49 0.55', normal: '0 0 1' } },
  { id: 'feit', name: 'Tjukkhamsteren', nameHtml: 'Tjukk&shy;hamsteren', tint: 'fersken',
    belly: { x: 50, y: 69, w: 32 }, cut: { ar: '671 / 673', x: 50, y: 68, w: 48 }, model: { pos: '0 -0.27 0.88', normal: '0 0 1' } },
  { id: 'trott', name: 'Trøtthamsteren', nameHtml: 'Trøtt&shy;hamsteren', tint: 'rosa',
    belly: { x: 52, y: 68, w: 36 }, cut: { ar: '485 / 777', x: 57, y: 73, w: 67 }, model: { pos: '0.08 -0.44 0.50', normal: '0 0 1' } }
];
