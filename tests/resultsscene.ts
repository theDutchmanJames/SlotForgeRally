// The sample night as an open book, for the tests of Results (rallyresults, finalcheck, rallyexport): the hall engine without a page or a clock that runs.
const Scene = require('../tools/qa/fixtures/results-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Book = require('../renderer/results/resultsbook.js');
type Any = any; // the engine's records

/** a session on a scene (frozen clock) */
function session(x: Any, store: Any = Store.memory()) {
  const us = Math.max(x.snapshot.nowUs, 1e6),
    clock = Run.clock({ wall: x.wall, us, rate: 0 }),
    snapshot = x.snapshot.wallAt0 ? x.snapshot : { ...x.snapshot, wallAt0: x.wall - us / 1000 };
  return Run.create({ hall: H.restore(structuredClone(snapshot), us), clock, store, records: x.records });
}
/** what a page would read now */
function book(s: Any, more: Any = {}) {
  const c = Scene.championship(),
    cfg = Rules.resolve({ ...s.hall.cfg() }, c.overrides).cfg;
  return Book.make({
    sc: s.scene(),
    audit: s.hall.audit(),
    runs: s.hall.runs(),
    wall: s.clock.wall(),
    championship: { ...c, cfg },
    ...more
  });
}
const plain = (html: string) =>
  html
    .replace(/<style>[\s\S]*?<\/style>/g, '')
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
/** the text of a table, row by row */
const rows = (html: string) => [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(m => plain(m[1]));
module.exports = { Scene, session, book, plain, rows };
export type {};
