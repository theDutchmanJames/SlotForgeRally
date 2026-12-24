// Two cars at once on a stage (a two-lane stage with a car on each lane): everything that shows the car on a stage shows both, each with its lane, its own
// clock and its state; with one car it draws what it drew before. The desks and the frame of such a stage are in tests/hallrun.test.ts.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/rallyframe.js'),
  Sample = require('../renderer/rallysample.js'),
  RW = require('../renderer/rallywidgets.js'),
  W = require('../renderer/widgets.js'),
  A = require('../renderer/rallyadapt.js'),
  T = require('../renderer/timing.js'),
  V = require('../renderer/rallyvalues.js'),
  B = require('../renderer/stagebinding.js'),
  E = require('../renderer/rallyeditor.js'),
  Track = require('../renderer/stagetrack.js'),
  Charts = require('../renderer/chartwidgets.js'),
  Phones = require('../renderer/livephones.js'),
  P = require('../renderer/liveplayer.js'),
  S = require('../renderer/screenset.js'),
  Cut = require('../main/rally-cut.js');
type Any = any; // widgets, frames changed by hand, and what is drawn
RW.register(W);
A.register(W);

const both = Sample.frame('two'),
  state = (f: Any = both.frame, more = {}): Any => ({ rally: f, nowUs: both.nowUs, rallyScreen: { ...B.screen(3), classId: null }, eng: {}, layout: { widgets: [], laneColors: [] }, ...more }), // prettier-ignore
  text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(), // prettier-ignore
  html = (type: string, opt: Any = {}, s = state()): string => RW.content({ type, opt }, s).html,
  // the frame with other stages (its cars, standings and clock stay)
  withStage = (f: Any, change: (s: Any) => Any): Any => ({ ...f, stages: f.stages.map((s: Any) => (s.stage === 3 ? change(s) : s)) });
// one of the two is gone: its lane is free
const oneLeft = (lane: number) =>
  withStage(both.frame, s => {
    const lanes = s.lanes.map((x: Any) => (x.lane === lane ? { ...x, state: 'Idle', run: null } : x));
    return { ...lanes.find((x: Any) => x.lane !== lane), lanes };
  });

test('every widget about the car on a stage draws both cars: the lane, the driver, the own clock and the own state', () => {
  const PER_CAR: [string, Any][] = [['rastagecard', {}], ['raonstage', { show: 'one' }], ['racar', {}], ['raclock', {}], ['raclock', { style: 'led' }], ['ramaxtime', {}], ['ralights', {}], ['ratime', {}], ['rasplitbar', {}], ['raprov', {}], ['raprov', { look: 'big' }], ['rastate', {}], ['raprogress', { what: 'car' }], ['ratimecard', {}], ['rarow', {}], ['rabuttons', {}]]; // prettier-ignore
  for (const [type, opt] of PER_CAR) {
    const x = html(type, opt);
    assert.equal(x.match(/class="rw-ln"/g)?.length, 2, type);
    assert.match(text(x), /^Lane 1 .*Lane 2 /, type);
  }
  assert.match(
    text(html('rastagecard')),
    /Lane 1 3 L1 Twin Ridge Running 15 Daan Vos .* 21\.40 .*Lane 2 3 L2 Twin Ridge Running 19 Sem Willems .* 17\.80 /
  );
  // each clock is patched from its own lane
  assert.deepEqual([...html('raclock').matchAll(/data-lv="clock (\S+) /g)].map(m => m[1]), ['3/1', '3/2']); // prettier-ignore
  // their states are their own
  const mixed = withStage(both.frame, s => ({ ...s, lanes: [{ ...s.lanes[0], state: 'Countdown', lights: { ...s.lanes[0].lights, how: 'standing', startUs: both.nowUs - 1500000 } }, s.lanes[1]] })); // prettier-ignore
  assert.match(text(html('ralights', {}, state(mixed))), /^Lane 1 3 L1 Twin Ridge · \d of 5 Lane 2 3 L2 Twin Ridge · waiting/);
  assert.match(text(html('rastate', {}, state(mixed))), /Lane 1 .*Countdown .*Lane 2 .*Running/);
  // what is about the stage or the hall stays one drawing
  for (const [type, opt] of [['rastageinfo', {}], ['rastageresults', {}], ['ranext', {}], ['ramarshal', {}], ['rasplitboard', {}], ['rarunorder', {}], ['raclock', { what: 'day' }]] as [string, Any][]) assert.ok(!html(type, opt).includes('rw-two'), type); // prettier-ignore
});

test('the lists of the hall have a line for each lane, and lists of one stage mark both cars', () => {
  for (const opt of [{}, { look: 'strip' }]) {
    const x = html('raonstage', opt);
    assert.equal(x.match(/class="rw-ost /g)?.length, 6, 'five stages, one of them twice');
    assert.match(text(x), /L1 .*(Daan )?Vos .*21\.40.*L2 .*(Sem )?Willems .*17\.80/);
  }
  assert.match(text(html('rafeed', { look: 'line' })), /3 L1 Car 15 Daan Vos · lap 1 of 2 3 L2 Car 19 Sem Willems · lap 1 of 2/);
  assert.match(text(html('rarunorder')), /2 15 Daan Vos on stage 3 19 Sem Willems on stage 4 20 Julia de Graaf next/);
  // a car on lane 2 that has a time (a run again) is marked in the split board
  const again = withStage(both.frame, s => ({ ...s, lanes: [s.lanes[0], { ...s.lanes[1], run: { ...s.lanes[1].run, entryId: 'e17' } }] })); // prettier-ignore
  assert.equal(html('rasplitboard', { rows: 5 }, state(again)).match(/<tr class="[^"]*rw-now/g)?.length, 1);
  assert.equal(html('ramatrix', { rows: 30 }).match(/data-lv="clock 3\/[12] /g)?.length, 2);
});

test('with one car a stage with two lanes is drawn as any other stage', () => {
  // (the same stage without its lanes: what it was before there were two)
  for (const gone of [1, 2]) {
    const f = oneLeft(gone),
      plain = withStage(f, ({ lanes: _l, lane: _n, ...s }) => s);
    const same = (type: string, opt = {}) => assert.equal(html(type, opt, state(f)).replace(/(data-lv="\w+ 3)\/\d/g, '$1').replace(/ data-rally-lane="\d"/g, ''), html(type, opt, state(plain)), type); // prettier-ignore
    for (const k of RW.KINDS) same(k.type);
    same('raonstage', { show: 'one' });
    same('raonstage', { look: 'strip' });
    same('raclock', { style: 'led' });
  }
  for (const type of ['rastagecard', 'raclock', 'racar']) assert.ok(!html(type, { stageFrom: 'fixed', stageNo: 4 }).includes('rw-two'), 'a stage with one lane'); // prettier-ignore
});

test('a widget can be set to one lane; a widget with one value shows the lane where most is going on until then', () => {
  assert.deepEqual([1, 2].map(n => text(html('racar', { stageLane: String(n) })).slice(0, 11)), ['15 Daan Vos', '19 Sem Will']); // prettier-ignore
  assert.ok(!html('racar', { stageLane: '1' }).includes('rw-two'));
  assert.match(text(html('rastagecard', { stageLane: '2' })), /^3 L2 Twin Ridge/);
  const value = (type: string, opt = {}) => text(T.content({ type, opt }, state()).html);
  assert.deepEqual([value('name'), value('name', { stageLane: '1' }), value('name', { stageLane: '2' })], ['Daan Vos', 'Daan Vos', 'Sem Willems']); // prettier-ignore
  assert.deepEqual(['1', '2'].map(stageLane => value('clock', { stageLane })), ['21.40', '17.80']); // prettier-ignore
  // the choice is saved with the widget, and only when it is one
  const w = { type: 'racar', opt: { stageFrom: 'fixed', stageNo: 3 } } as Any;
  assert.deepEqual(B.set(w, { lane: 2 }).opt, { stageFrom: 'fixed', stageNo: 3, stageLane: '2' });
  assert.deepEqual(B.set(B.set(w, { lane: 2 }), { lane: 0 }), w);
  assert.ok(E.click({ dataset: { rlLane: '2' } } as Any, [w]));
  assert.equal(w.opt.stageLane, '2');
  assert.match(E.stagePanel([w]), /data-rl-lane="2" aria-pressed="true"/);
  assert.match(E.stagePanel([w]), /A widget with one value, such as a name, shows the lane where most is going on, unless you choose one/);
  const plugin = E.stagePanel([{ type: 'pluginlane', opt: {} }]);
  assert.ok(!plugin.includes('data-rl-lane') && plugin.includes('the plugin gets both lanes'));
});

test('a row of a leaderboard, and the values of a car, are about the lane the car is on', () => {
  const [a, b] = [15, 19].map(no => Object.keys(both.frame.cars).find(id => both.frame.cars[id].no === no));
  assert.deepEqual([a, b].map(id => V.read(both.frame, null, both.nowUs, id).time), [21.4, 17.8]); // prettier-ignore
  const row = (id: string | undefined) =>
    V.rowStates(
      both.frame,
      both.frame.standings.overall.find((r: Any) => r.entryId === id)
    );
  assert.ok(
    [a, b].every(id => row(id).includes('pit')),
    'both are on a stage'
  );
});

test('Live Track: both cars on one road, above each other, with a line of words each', () => {
  const d = (more = {}) => Charts.clean({ id: 'x', name: 'Live Track', style: 'track', trackStage: '3', ...more }),
    x = Track.html(both.frame, d(), 600, 400, null, both.nowUs);
  assert.deepEqual([...x.matchAll(/data-lv="road (\S+) /g)].map((m: Any) => m[1]), ['3/1', '3/2']); // prettier-ignore
  assert.match(text(x), /Lane 1 · 15 Daan Vos .*21\.40 .*Lane 2 · 19 Sem Willems .*17\.80/);
  const one = Track.html(oneLeft(2), d(), 600, 400, null, both.nowUs);
  assert.equal(one.match(/ltk-car/g)?.length, 1);
  assert.ok(!one.includes('Lane 1 ·'));
  assert.ok(!Track.html(both.frame, d({ drivers: 'hand', numbers: '19' }), 600, 400, null, both.nowUs).includes('Daan Vos'), 'only the cars that were chosen'); // prettier-ignore
});

test('the phones: a clock and a state for each lane, and My car knows its own', () => {
  const page = (id: string, more = {}) =>
    Phones.DRAW[id]({ f: both.frame, now: both.nowUs, tab: '3', me: null, pages: S.pages({}), buzz: false, ...more });
  // (the page writes the running times itself, ten times a second: it finds the lane by data-run)
  const runs = (id: string) => [...page(id).matchAll(/data-run="([^"]+)"/g)].map(m => m[1]).filter(k => k.startsWith('3'));
  assert.match(text(page('stage')), /Lane 1 Running 15 Daan Vos .*Lane 2 Running 19 Sem Willems /);
  assert.match(text(page('next')), /Lane 1 15 Daan Vos .*Lane 2 19 Sem Willems /);
  assert.match(text(page('hall')), /Lane 1 Running .*Lane 2 Running/);
  for (const id of ['stage', 'hall']) assert.equal(new Set(runs(id)).size, 2, id);
  const me = Object.keys(both.frame.cars).find(id => both.frame.cars[id].no === 19);
  assert.match(text(page('mycar', { me, tab: 'time' })), /On the stage now/);
});

test('a finish on either lane jumps in, also while the other car drives; the same car starting again ends it', () => {
  const screen: Any = { ...S.make({ others: [], layout: 'rally-hall-overview', stage: null }), finish: true, finishSec: 8 },
    p = P.create(screen, () => false);
  const step = (ms: number, a: Any, b: Any) => {
    const f = withStage(both.frame, s => ({ ...s, lanes: [{ ...s.lanes[0], ...a }, { ...s.lanes[1], ...b }] })); // prettier-ignore
    return p.step(ms, f).what;
  };
  const run = (n: number) => ({ state: 'Running', change: { n, us: 0, kind: 'split' } }),
    end = (n: number) => ({ state: 'Finished', change: { n, us: 5, kind: 'finish' } });
  assert.equal(step(0, run(1), run(1)), 'layout');
  assert.equal(step(100, end(2), run(1)), 'finish');
  assert.equal(step(200, end(2), run(2)), 'finish', 'the other car passes a split');
  assert.equal(step(300, run(3), run(2)), 'layout');
  assert.equal(step(400, run(3), end(3)), 'finish', 'the other lane');
});

test('the buttons of the Run screen are there for both lanes all the time, and say which one', () => {
  const s = state(oneLeft(2), { commands: true });
  s.rally.stages[2].lanes[1].commands = ['call'];
  const x = html('rarow', {}, s);
  assert.equal(x.match(/class="rw-ln"/g)?.length, 2, 'the second car can be called while the first one drives');
  assert.match(x, /data-rally-cmd="call" data-rally-stage="3" data-rally-lane="2"/);
  const at = (dataset: Any) => RW.commandOf({ closest: () => ({ disabled: false, dataset }) });
  assert.deepEqual(at({ rallyCmd: 'call', rallyStage: '3', rallyLane: '2' }), { stage: 3, command: 'call', lane: 2 });
  assert.deepEqual(at({ rallyCmd: 'call', rallyStage: '4' }), { stage: 4, command: 'call' });
});

test('names are escaped in both halves, and the cut for a screen keeps what both need', () => {
  const f = { ...both.frame, cars: Object.fromEntries(Object.entries(both.frame.cars).map(([id, c]: Any) => [id, { ...c, name: '<img src=x>' }])) }; // prettier-ignore
  assert.ok(!/<img src=x>/.test(html('racar', {}, state(f)) + Track.html(f, Charts.clean({ id: 'x', style: 'track', trackStage: '3' }), 600, 400, null, both.nowUs))); // prettier-ignore
  const cut = Cut.cutter(['run'])(both.frame).stages[2];
  assert.equal(F.bothOf(cut)?.length, 2);
});
