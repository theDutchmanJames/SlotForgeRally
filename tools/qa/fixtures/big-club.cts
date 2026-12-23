'use strict';
// A big club for the checks of the Database pages: 40 stages, 300 cars, 150 drivers and 60 rallies with 2500 runs, copied from the sample rally
// (load-rally.cts), with long names and without a picture. 'one': a club with one stage and nothing else.
//   node tools/node-ts.cts tools/qa/fixtures/big-club.cts <new profile folder> [big|one]
const { load, bundle } = require('./load-rally.cts');
type Any = any; // the rows of an export file
const LONG = ['of the Grand Northern Winter Series', 'Llanfairpwllgwyngyllgogerychwyrndrobwll', 'van den Bovenkamp-Oosterwijk', '<b>&"quoted" class</b>']; // prettier-ignore

function big(rallies = 60): Any {
  const file = bundle('final'),
    { tracks, slotcars, drivers, ...others } = file.items,
    COPIES = { tracks: 8, slotcars: 15, drivers: 10 };
  // (copy 0 is the sample itself; a copy of a rally uses one of the copies of each)
  const id = (k: number, x: string) => (k ? `c${k}-${x}` : x);
  const copies = (rows: Any[], n: number, max: number, name: (r: Any, k: number) => object) =>
    Array.from({ length: n }, (_, k) => rows.map(r => ({ ...r, id: id(k, r.id), ...(k ? name(r, k) : {}) })))
      .flat()
      .slice(0, max);
  const items = {
    ...others,
    tracks: copies(tracks, COPIES.tracks, 40, (r, k) => ({ name: `${r.name} ${LONG[k % 4]} ${k}` })),
    slotcars: copies(slotcars, COPIES.slotcars, 300, (r, k) => ({ model: `${r.model} ${LONG[k % 4]} ${k}` })),
    drivers: copies(drivers, COPIES.drivers, 150, (r, k) => ({ name: `${r.name} ${LONG[k % 4]} ${k}` }))
  };
  const events: Any[] = [];
  for (let k = 0; k < rallies / 3; k++) {
    // (a copy that is cut off by the numbers above is not used)
    const to = new Map<string, string>([
      ...tracks.map((r: Any) => [r.id, id(k % 8, r.id)]),
      ...slotcars.map((r: Any) => [r.id, id(k % 14, r.id)]),
      ...drivers.map((r: Any) => [r.id, id(k % 9, r.id)])
    ]);
    for (const e of file.rally.events) {
      let s = JSON.stringify(e);
      if (k) {
        for (const [a, b] of to) s = s.replaceAll(`"${a}"`, `"${b}"`);
        s = s.replaceAll(`"${e.event.id}"`, `"c${k}-${e.event.id}"`);
      }
      const copy = JSON.parse(s);
      if (k) {
        copy.event.championship = null;
        copy.event.name += ` ${LONG[k % 4]} ${k}`;
        copy.event.date = `${2025 - Math.floor(k / 4)}-${String(1 + (k % 12)).padStart(2, '0')}-15`;
      }
      events.push(copy);
    }
  }
  const keep = Object.fromEntries(Object.entries<Any[]>(items as Any).map(([e, rows]) => [e, Object.fromEntries(rows.map(r => [r.id, r.id]))])); // prettier-ignore
  return { ...file, items, keep: { ...file.keep, ...keep }, rally: { ...file.rally, events } };
}
function one(): Any {
  const file = bundle('final');
  return { ...file, items: { tracks: file.items.tracks.slice(0, 1) }, rally: { ...file.rally, events: [] } };
}
module.exports = { big, one };
if (require.main === module) {
  const [folder, kind = 'big'] = process.argv.slice(2);
  load(folder, 'final', kind === 'one' ? one() : big()).then(
    (r: unknown) => console.log(JSON.stringify(r)),
    (error: Error) => {
      console.error(error.stack);
      process.exitCode = 1;
    }
  );
}

