// What of a rally goes over the network (rally-cut.ts): every phone page and every widget draws the same from its own cut as from the whole rally, so
// nothing is missing; a part that a page does not name is not in its cut; and a frame that is cut to nothing can still be drawn.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const C = require('../main/rally-cut.js'),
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
  WHO = { club: 'Club', nickname: 'Nick', callsign: 'CS', team: 'Team', make: 'Make', avatar: 'a.png', flag: 'nl', makeLogo: 'l.png', teamPicture: 't.png', picture: 'p.png' }; // prettier-ignore
// (the last two with the game systems on: shown only, and on the clock. Another event id, because the widgets give the sample rally game data of its own)
const moments = [
  ...Object.keys(Sample.MOMENTS).map(m => ({ m, x: Sample.frame(m) })),
  ...['show', 'clock'].map(mode => ({ m: 'game ' + mode, x: Sample.gameFrame('now', Sample.gameEvent(mode)) }))
].map(({ m, x }: Any) => {
  const frame = structuredClone(x.frame);
  for (const c of Object.values(frame.cars) as Any[]) Object.assign(c, WHO);
  frame.event.id = 'club-night';
  frame.classes.forEach((c: Any, i: number) => i < 2 && (c.badge = i ? { picture: 'data:image/png;base64,QQ==' } : { text: '<b>' }));
  for (const s of frame.stages) s.picture = 'data:image/png;base64,' + s.stage;
  return { m, frame, now: x.nowUs };
});
const played = moments.slice(-2);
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
    for (const opt of looksOf(k)) {
      const cut = C.cutter(C.partsOf({ type: k.type, opt }));
      for (const { m, frame, now } of moments)
        for (const stage of [1, 4])
          assert.equal(widget(k.type, opt, cut(frame), now, stage), widget(k.type, opt, frame, now, stage), `${k.type} ${JSON.stringify(opt)} at ${m}`); // prettier-ignore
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
test('the places after every slot go only to a screen with a chart, also one inside a canvas widget', () => {
  const f = moments[0].frame,
    has = (w: Any) => !!C.cutter(C.partsOf(w))(f).standings.places;
  assert.ok(f.standings.places.slot.length);
  assert.ok(
    has({ type: 'racechart', opt: {} }) && has({ type: 'textrace', opt: { composition: { nodes: [{ component: 'racechart' }] } } })
  );
  assert.ok(!has({ type: 'textrace', opt: {} }) && !has({ type: 'rastandings', opt: {} }) && !has({ type: 'leaderboard', opt: {} }));
});
test('the pictures of the stages go only where Stage Info draws them', () => {
  const f = moments[0].frame,
    has = (parts: string[]) => C.cutter(parts)(f).stages.some((s: Any) => s.picture);
  assert.ok(has(C.partsOf({ type: 'rastageinfo', opt: {} })));
  assert.ok(widget('rastageinfo', {}, f, moments[0].now, 1).includes('src="data:image/png;base64,1"'));
  assert.ok(!has(C.ofPages(all, true)) && !has(C.partsOf({ type: 'rastandings', opt: {} })) && !has(C.VALUES));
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
test('the rally game: a phone page gets nothing of it, a widget only what it draws', () => {
  const SYSTEMS = ['effects', 'fuel', 'tyres', 'damage', 'service', 'weather'];
  for (const { m, frame } of played) {
    const whole = JSON.stringify(frame); // (it is all there to begin with)
    assert.ok(Object.values(frame.game.cars).some((c: Any) => c.damage?.parts.length) && frame.game.weather.length, m);
    assert.ok(whole.includes('"fx":'));
    for (const on of [...S.PAGES.map((p: string[]) => ({ [p[0]]: true })), all]) {
      const parts = C.ofPages(on, true),
        out = C.cutter(parts)(frame);
      assert.ok(!parts.some((p: string) => SYSTEMS.includes(p)), Object.keys(on).join());
      assert.equal(out.game, null);
      assert.ok(!/"(fx|shown|fuelL|weightPct|slots)":/.test(JSON.stringify(out)), `${m}: ${Object.keys(on)}`);
      for (const s of out.stages) for (const r of [s.last, s.run?.result]) if (r) assert.deepEqual(r.effects, []);
    }
    const game = (type: string, opt = {}) => C.cutter(C.partsOf({ type, opt }))(frame).game,
      first = (g: Any): Any => Object.values(g.cars).find((c: Any) => c.service),
      has = (g: Any, k: string) => Object.values(g.cars).some((c: Any) => c[k] !== null);
    for (const [type, mine] of [
      ['rafuel', 'fuel'],
      ['ratyres', 'tyres'],
      ['radamage', 'damage']
    ]) {
      const g = game(type);
      for (const k of ['fuel', 'tyres', 'damage']) assert.equal(has(g, k), k === mine, `${type}: ${k}`);
      assert.deepEqual([g.weather, g.seed, first(g).service.tyres, first(g).service.fuelL], [[], 0, '', 0], type);
    }
    const card = game('rafuel', { look: 'service' });
    assert.ok(first(card).service.tyres && !['fuel', 'tyres', 'puncture', 'damage'].some(k => has(card, k)));
    const sky = game('raweather');
    assert.deepEqual([sky.cars, sky.weather], [{}, frame.game.weather]);
    for (const type of ['rastandings', 'raresult', 'rallyvalue', 'leaderboard']) assert.equal(game(type), null, type);
  }
});
test('a cut that did not change makes no patch of the game either', () => {
  const f = played[0].frame,
    cut = C.cutter(['cells', 'weather']),
    a = cut(f),
    b = cut({ ...f, rev: f.rev + 1, game: structuredClone(f.game), cells: structuredClone(f.cells) });
  assert.deepEqual(Object.keys(Frames.diff(a, b).set), []);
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
