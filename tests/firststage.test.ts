// Early in the evening (ENGINE-SPEC 7.3, k = 0): some cars have a time, but no group has finished a stage, so nobody has a place or a total. Every
// screen, page and export says when the standings start, shows the time so far as such, and nowhere a total of 0.00 (renderer/firststage.ts).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { Scene, session, book, plain } = require('./resultsscene.ts'),
  Fs = require('../renderer/firststage.js'),
  Frames = require('../renderer/rallyframe.js'),
  Sample = require('../renderer/rallysample.js'),
  R = require('../renderer/rallywidgets.js'),
  Phones = require('../renderer/livephones.js'),
  S = require('../renderer/screenset.js'),
  Over = require('../renderer/rallyover.js'),
  V = require('../renderer/rallyvalues.js'),
  Boards = require('../renderer/home/homeboards.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Strip = require('../renderer/hall/hallstrip.js'),
  Pages = require('../renderer/results/resultspages.js'),
  Report = require('../renderer/results/resultsreport.js'),
  Share = require('../renderer/results/resultsshare.js');
type Any = any; // the engine's records and the frame, read field by field
const LINE = 'Standings start when every group has finished its first stage';
const m = Sample.hall('19:12:00'),
  frame: Any = structuredClone(Frames.create({ hall: m.hall, records: () => Sample.records, championship: () => Sample.championship, devices: () => Sample.devices }).frame(m.nowUs)); // prettier-ignore
frame.event.id = 'club-night'; // (the widgets give the sample rally game data of its own)
const s = session(Scene.early()),
  b = book(s);
const says = (html: string, where: string) => {
  const text = plain(html);
  assert.ok(text.includes(LINE), `${where}: ${text.slice(0, 300)}`);
  assert.doesNotMatch(text, /(^|[^\d:.])0\.00/, `${where}: no total of nothing`);
};

test('the scene: some cars have a time, nobody has a place', () => {
  assert.equal(frame.event.after, 0);
  assert.ok(frame.standings.overall.some((r: Any) => r.done === 1 && r.soFarUs > 0));
  assert.ok(frame.standings.overall.every((r: Any) => r.pos === null && r.totalUs === 0));
  assert.ok(Fs.ofFrame(frame) && Fs.ofScene(s.scene()));
  for (const x of ['now', 'final']) assert.equal(Fs.ofFrame(Sample.frame(x).frame), false);
  assert.equal(Fs.words(false), 'Standings start when every car has finished its first stage');
});
test('the widgets: the line, and the time so far marked as such', () => {
  const draw = (type: string, opt: Any = {}) => R.content({ type, opt }, { ...R.sampleState('now', 1), rally: frame, nowUs: m.nowUs }).html;
  for (const [type, opt] of [['rastandings'], ['raclasses'], ['raclasses', { look: 'cycle' }], ['raline'], ['rabattle'], ['raoverview'], ['raleaders'], ['ramatrix'], ['rapodium'], ['rapodium', { what: 'class' }], ['rapodium', { what: 'winners' }], ['rawall']] as [string, Any][]) says(draw(type, opt), type + JSON.stringify(opt || {})); // prettier-ignore
  const ran = frame.standings.overall.find((r: Any) => r.done);
  assert.match(plain(draw('rastandings')), new RegExp(`– ${frame.cars[ran.entryId].no} .*? \\d+\\.\\d\\d so far`));
  assert.match(plain(draw('raclasses')), /\d+\.\d\d so far/);
  assert.match(plain(draw('ramatrix')), /So far Gap/);
  assert.match(plain(draw('raleaders')), /Stage bests so far/);
});
test('the phone: standings, matrix, My car and the hall', () => {
  const v = (more: Any) => ({ f: frame, now: m.nowUs, me: null, tab: 'all', pages: S.pages({}), buzz: true, ...more }),
    ran = frame.standings.overall.find((r: Any) => r.done).entryId;
  for (const page of ['standings', 'matrix']) says(Phones.DRAW[page](v({})), page);
  says(Phones.DRAW.mycar(v({ me: ran })), 'mycar');
  assert.ok(plain(Phones.DRAW.hall(v({}))).includes(LINE)); // (a stage before its start does show 0.00)
  assert.match(plain(Phones.DRAW.standings(v({}))), /1\/5 run \d+\.\d\d so far/);
});
test('the results screens and the values of texts and rows', () => {
  says(Over.html(frame, { view: 'result' }), 'result');
  says(Over.html(frame, { view: 'classes' }), 'classes');
  assert.doesNotMatch(plain(Over.html(frame, { view: 'matrix' })), /\b0\.00/);
  for (const r of frame.standings.overall) assert.equal(V.read(frame, null, m.nowUs, r.entryId).total, null);
});
test('Home and the strip of Hall Control', () => {
  const sc = s.scene(3),
    draw = (by: string) => {
      const o = Boards.DRAW.standings({ scene: sc } as Any, { c: 1, r: 1, w: 1, h: 1, opt: { card: 'standings', by } });
      return `${o.head} ${o.tag} ${o.body} ${o.foot}`;
    };
  for (const by of ['overall', 'class', 'group']) says(draw(by), 'home ' + by);
  assert.match(plain(draw('overall')), /So far Gap/);
  assert.doesNotMatch(Strip.text(sc, {}), /Leader|\b0\.00/);
  assert.equal(Run.standingsText(sc), LINE + '.'); // (the announcement)
});
test('Results: the pages, the PDF, the CSV, the text and the picture', () => {
  const view = (more: object = {}) => ({ by: 'overall', only: '', find: '', stage: 1, cell: 'stage', champ: '', ...more });
  for (const by of ['overall', 'class', 'group']) says(Pages.standings(b, view({ by })), 'standings ' + by);
  says(Pages.matrix(b, view()), 'matrix');
  assert.match(plain(Pages.standings(b, view())), /No stage is finished by everyone yet · \d+ of 105 runs/);
  says(Report.report(b), 'the PDF');
  const [head, ...rows] = Share.matrixRows(b),
    at = (k: string) => head.indexOf(k);
  assert.ok(rows.some((r: Any[]) => r[at('stages')] === 1));
  for (const r of rows) assert.deepEqual([r[at('pos')], r[at('total')], r[at('total_s')], r[at('gap_s')]], ['', '', '', '']);
  for (const id of ['overall', 'class:classic']) says(Share.text(b, id), id);
});
