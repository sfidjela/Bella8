// Slik går en bestilling gjennom Verkstedet: arket kommer ut av skriveren, merkelappen skannes med riktig svar, og kontrolltallet leses av adresselappen.
//   const { papir, riktig, skriv, pakk, TRINN, steg, sendAlt } = loypa((handling, kropp) => eier.v(handling, kropp));      kallet gir { s, j }
export default function loypa(v) {
  const papir = async (...ids) => (await v('lapper', { ids })).j.lapper, riktig = (x) => ({ hamster: x.hamster.id, ord: x.brodering });
  const skriv = async (hva, ...ids) => { const l = await papir(...ids), av = (felt) => Object.fromEntries(l.map((x) => [x.id, x[felt]])); return v('lapper', { ids, skrevetUt: hva, ...(hva === 'ark' ? { koder: av('kode') } : { rev: av('rev') }) }); };
  const pakk = async (id, mer = {}) => { const [x] = await papir(id); return v('steg', { ids: [id], steg: 'pakke', rev: { [id]: x.rev }, lapp: x.lappLenke, svar: riktig(x), adresselapp: x.kontroll, ...mer }); };
  const TRINN = { sjekk: (id) => skriv('ark', id), hekle: async (id) => v('lapp_svar', { id, svar: riktig((await papir(id))[0]) }), pakke: async (id) => { if (!(await papir(id))[0].skrevetUt) await skriv('adresse', id); return pakk(id); }, sende: (id) => v('steg', { ids: [id], steg: 'sende' }) };
  const steg = (id, navn, mer) => mer ? v('steg', { ids: [id], steg: navn, ...mer }) : TRINN[navn](id);
  const sendAlt = async (id) => { let r; for (const navn of Object.keys(TRINN)) r = await TRINN[navn](id); return r; };
  return { papir, riktig, skriv, pakk, TRINN, steg, sendAlt };
}
