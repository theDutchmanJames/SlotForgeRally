// What of a rally goes over the network (rally-cut.ts): every phone page and every widget draws the same from its own cut as from the whole rally, so
// nothing is missing; a part that a page does not name is not in its cut; and a frame that is cut to nothing can still be drawn.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../rally-cut.js'),
  Sample = require('../renderer/rallysample.js'),
  Frames = require('../renderer/rallyframe.js'),
  Pages = require('../renderer/livephones.js'),
  S = require('../renderer/screenset.js'),
  W = require('../renderer/widgets.js'),
  R = require('../renderer/rallywidgets.js'),
  { code } = require('./source.cts');
R.register(W);
type Any = any; // frames and widgets, read field by field
const all = S.pages({ rules: true }),
  WHO = { nickname: 'Nick', callsign: 'CS', team: 'Team', make: 'Make', avatar: 'a.png', flag: 'nl', makeLogo: 'l.png', teamPicture: 't.png', picture: 'p.png' }; // prettier-ignore
const moments = Object.keys(Sample.MOMENTS).map(m => {
  const x = Sample.frame(m),
    frame = structuredClone(x.frame);
  for (const c of Object.values(frame.cars) as Any[]) Object.assign(c, WHO);
  return { m, frame, now: x.nowUs };
});
const page = (name: string, f: Any, now: number, me: string | null, tab: string, pages = all) => Pages.DRAW[name]({ f, now, me, tab, pages, buzz: true }); // prettier-ignore
const widget = (type: string, opt: Any, f: Any, now: number, stage: number) => R.content({ type, opt }, { ...R.sampleState('now', stage), rally: f, nowUs: now })?.html; // prettier-ignore
const looksOf = (k: Any): Any[] => [{}, ...k.options.flatMap((o: Any) => (o.type === 'select' ? o.choices.map((c: Any) => ({ [o.key]: c[0] })) : typeof o.default === 'boolean' ? [{ [o.key]: !o.default }] : []))].map(o => (k.type === 'raresult' ? { when: 'always', ...o } : o)); // prettier-ignore

test('every phone page draws the same from its own cut', () => {
  for (const [name, parts] of Object.entries(C.PAGE) as [string, string[]][]) {
    if (!Pages.DRAW[name]) continue;
    const cut = C.cutter(parts);
    for (const { m, frame, now } of moments)
      for (const me of [null, 'e7', 'e12'])
        for (const tab of ['all', '1', '4', 'c:' + frame.classes[0].id])
          assert.equal(page(name, cut(frame), now, me, tab), page(name, frame, now, me, tab), `${name} at ${m}, ${me}, ${tab}`);
  }
});
test('the first page needs no more than the pages that are on', () => {
  for (const off of [null, ...S.PAGES.map((p: string[]) => p[0])]) {
    const pages = { ...all, ...(off ? { [off]: false } : {}) },
      cut = C.cutter(C.ofPages(pages, false));
    for (const { m, frame, now } of moments.slice(0, 4))
      assert.equal(
        page('desk', cut(frame), now, 'e7', 'all', pages),
        page('desk', frame, now, 'e7', 'all', pages),
        `without ${off} at ${m}`
      );
  }
});
test('every widget draws the same from its own cut, with every choice of its settings', () => {
  for (const k of R.KINDS) {
    assert.ok(Object.hasOwn(C.WIDGET, k.type), k.type + ' is in the table');
    const cut = C.cutter(C.WIDGET[k.type]);
    for (const { m, frame, now } of moments) {
      const f = cut(frame);
      for (const stage of [1, 4])
        for (const opt of looksOf(k))
          assert.equal(widget(k.type, opt, f, now, stage), widget(k.type, opt, frame, now, stage), `${k.type} ${JSON.stringify(opt)} at ${m}`); // prettier-ignore
    }
  }
});
test('a widget of Timing or a value gets everything but the hardware and the buttons; a widget that is not of a rally nothing', () => {
  const screen = { finish: false, between: 'layout' };
  for (const type of ['name', 'avatar', 'rallyvalue', 'leaderboard'])
    assert.deepEqual(C.ofScreen(screen, [{ widgets: [{ type }] }]), C.VALUES);
  for (const type of ['lanes', 'constructor', '']) assert.deepEqual(C.ofScreen(screen, [{ widgets: [{ type }] }, null]), []);
  for (const part of ['device', 'power', 'commands']) assert.ok(!C.VALUES.includes(part));
});
test('cut to nothing: no name, no time, no button; every page and widget can still be drawn', () => {
  for (const { frame, now } of moments) {
    const f = C.cutter([])(frame);
    assert.deepEqual([f.cars, f.cells, f.feed, f.awards, f.standings.overall, f.rotation, f.champ], [{}, {}, [], [], [], null, null]);
    assert.ok(!JSON.stringify(f).includes('Sanne'));
    for (const s of f.stages) assert.deepEqual([s.run, s.last, s.rows, s.next, s.commands, s.record], [null, null, [], [], [], null]);
    for (const name of Object.keys(Pages.DRAW)) page(name, f, now, 'e7', 'all');
    for (const k of R.KINDS) widget(k.type, {}, f, now, 1);
  }
});
test('something new in the rally goes to nobody until it has its part; everything there is now has one', () => {
  const f = moments[0].frame,
    more = { ...f, later: { secret: 1 }, stages: f.stages.map((s: Any) => ({ ...s, later: 'secret' })) };
  assert.ok(!JSON.stringify(C.cutter(C.PARTS)(more)).includes('secret'));
  for (const { frame } of moments) assert.deepEqual(C.cutter(C.PARTS)(frame), frame);
});
test('the Director part is only for a login; My car alone brings its own part', () => {
  assert.ok(!C.ofPages(all, false).includes('commands'));
  assert.ok(C.ofPages(all, true).includes('commands'));
  assert.ok(!C.ofPages({ ...all, director: false }, true).includes('commands'));
  assert.deepEqual(C.ofPages({}, true), []);
  assert.ok(!C.ofPages(all, true).includes('people'), 'no page shows who a driver is beyond the name');
});
test('a cut that did not change makes no patch of it', () => {
  const f = moments[0].frame,
    cut = C.cutter(['standings']),
    a = cut(f),
    next = {
      ...f,
      rev: f.rev + 1,
      feed: [...f.feed],
      cars: { ...f.cars },
      stages: f.stages.map((s: Any) => ({ ...s, rows: [...s.rows] }))
    },
    patch = Frames.diff(a, cut(next));
  assert.deepEqual([Object.keys(patch.set), patch.stages], [[], undefined]);
});
test('the screens between two cars: the widgets in the table are the ones liveshow.ts draws', () => {
  const text = code('renderer/liveshow.js'),
    of = (title: string) =>
      [...new RegExp(`'${title}', \\[([\\s\\S]*?)\\n\\s*\\]\\)`).exec(text)![1].matchAll(/\['(ra\w+)'/g)].map(x => x[1]);
  assert.deepEqual(of('Run Result'), C.FINISH);
  assert.deepEqual(of('Stage results'), C.BETWEEN);
});
