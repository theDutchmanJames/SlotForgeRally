// Hall Control: the running hall (renderer/hall/hallrun.ts) with its storage and sources: saving, failing and trying again, the checkpoint after a crash,
// the virtual hall and the backup keys, and the calls of the app's storage (hallstore.ts).
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict');
const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Bar = require('../renderer/hall/hallbar.js'),
  Src = require('../renderer/stagesources.js'),
  D = require('../renderer/devices.js'),
  DF = require('../renderer/devicefacts.js'),
  Keys = require('../renderer/keyboarddevice.js'),
  Virtual = require('../renderer/virtualhall.js'),
  LapBoxes = require('../renderer/lapboxes.js'),
  Ds = require('../renderer/dstiming.js'),
  DsSim = require('../renderer/dssim.js'),
  Hardware = require('../renderer/hardware.js'),
  Fake = require('./fixtures/rally/fakeboard.ts'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0);
// the devices of the evening: two boards, a DS-200, the virtual hall and the keyboard
let settings: Any = {};
const boards = Fake.create([Fake.HALL, Fake.B], DF.of('board')),
  ds = Ds.createLink({ now: () => performance.now() }),
  virtual = Virtual.create(),
  keys = Keys.create({ settings: () => settings });
D.register(boards.kind);
D.register(LapBoxes.ds({ link: ds, settings: () => ({ dsType: 'ds200' }), lanes: Ds.lanes, typeName: Hardware.dsTypeName }));
D.register(virtual.kind);
D.register(keys.kind);
ds.setConnected(true, 'ds200');
virtual.set(true);
const open: Any[] = [];
const quiet: Any[] = []; // (without devices)
after(() => Promise.all([...open, ...quiet].map(s => s.stop())));
// a hall on a clock that is moved by hand; who: what times stage 1, 2, …
function demo(who: string[] = [], more: Any = {}) {
  open.at(-1)?.timing.stop(); // (the devices belong to one hall at a time)
  let steady = 0;
  const clock = Run.clock({ wall: T0, us: 0, steady: () => steady }),
    event = { ...Demo.event(T0), ...more.event },
    hall = H.create({ event, nowUs: 0, wall: T0 }),
    store = more.store || Store.memory();
  settings = {};
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: Tm.fallback(event), mayChange: (n: number) => s.mayChange(n), changed: () => s.rewire() }); // prettier-ignore
  who.forEach((device, i) => device && give(event, i + 1, device));
  const s: Any = Run.create({ hall, clock, store, timing: { settings: () => settings, press: keys.press, noise: { beamMiss: 0 } } });
  s.start();
  open.push(s);
  return { s, hall, store, event, go: (ms: number) => { for (let t = 0; t < ms; t += 20) { steady += 20; s.tick(); } } }; // prettier-ignore
}
function give(event: Any, stage: number, device: string) {
  const list = event.stages.map(Tm.own);
  settings = { ...settings, stageSources: Src.assign(settings, list[stage - 1], { device }, list) };
  settings = { ...settings, stageSources: Src.patch(settings, list[stage - 1], { tested: 1 }) };
}
const stateOf = (hall: Any, n: number) => hall.desk(n).data.state;

test('the virtual hall drives every kind of stage from the call to the result', async () => {
  const { s, hall, store, go } = demo();
  assert.deepEqual(s.scene(1).sources.map((p: Any) => [p.name, p.stages]), [['Virtual hall', [1, 2, 3, 4, 5]]]); // prettier-ignore
  store.kept.events[hall.event().id] = { event: hall.event() };
  for (const n of [1, 2, 3, 4]) assert.equal(s.commands(n, ['next', 'practice']).error, undefined);
  go(70000); // (two practice runs of the hill take about a minute)
  for (const n of [1, 2, 3]) assert.equal(stateOf(hall, n), 'Ready', `stage ${n} after practice`);
  assert.notEqual(stateOf(hall, 4), 'Practice', 'a flying start goes on by itself');
  for (const n of [1, 2, 3]) s.command(n, 'start');
  go(90000);
  for (const n of [1, 2, 3, 4]) assert.equal(stateOf(hall, n), 'Finished', `stage ${n}`);
  for (const n of [1, 2, 3, 4]) s.command(n, 'accept');
  await s.saved();
  assert.equal(Object.keys(store.kept.runs).length, 4);
  assert.ok(
    Object.values(store.kept.runs).every((r: Any) => r.accepted && r.sim),
    'marked as simulated'
  );
});
// one run on a stage of the demo rally, its crossings given by hand: seconds after the arming (flying) or the green, and the lane
function oneRun(
  stage: number,
  list: [number, number?][],
  say: Record<number, 'start' | 'lap'> = {},
  more: object = {},
  look?: (x: Any) => void
) {
  const Desk = require('../renderer/hall/stagedesk.js'),
    Review = require('../renderer/hall/runreview.js'),
    Book = require('../renderer/results/resultsbook.js'),
    Share = require('../renderer/results/resultsshare.js'),
    Frame = require('../renderer/rallyframe.js'),
    plain = (html: string) =>
      html
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
  let sec = 0;
  const hall = H.create({ event: { ...Demo.event(T0), ...more }, nowUs: 0, wall: T0 }),
    s: Any = Run.create({ hall, clock: Run.clock({ wall: T0, us: 0, steady: () => sec * 1000 }), store: Store.memory() });
  const to = (t: number) => ((sec = Math.max(sec, t)), s.tick()),
    screens = () => ({
      desk: plain(Desk.html(stage, s.scene(stage))),
      frame: JSON.stringify(Frame.create({ hall }).frame(s.clock.nowUs()))
    });
  to(1);
  s.commands(stage, ['next']);
  to(2);
  assert.equal(s.command(stage, 'arm').error, undefined);
  let zero = 2;
  if (stage !== 4) {
    s.command(stage, 'start');
    to((zero = 8));
    s.take(hall.status({ stage, kind: 'green', tUs: 8e6, source: 'board:A' }));
  }
  const seen: Any[] = [];
  for (const [t, lane] of list) {
    to(zero + t + 0.02);
    s.take(hall.crossing({ stage, role: 'lap', ...(lane ? { lane } : {}), tUs: Math.round((zero + t) * 1e6), source: 'board:A' }));
    seen.push({ state: hall.desk(stage).data.state, ...screens(), says: s.scene(stage).message(stage)?.text || '' });
    const was = say[seen.length - 1]; // (the button pressed after this crossing)
    if (was) assert.equal(s.command(stage, 'startWas', { was }).error, undefined);
    look?.({ s, hall });
    if (was) Object.assign(seen[seen.length - 1], { said: Desk.html(stage, s.scene(stage)) });
  }
  const id = hall.runs()[0].runId,
    review = () => {
      const sc = s.scene(stage),
        x = hall.detail(id);
      return { story: Review.story(x, sc.cfgOf(stage)), chart: plain(Review.chart(x, sc.cfgOf(stage), sc.cfg.timing)), crossings: plain(Review.crossings(x, sc.cfg.timing)) }; // prettier-ignore
    },
    before = review();
  s.command(stage, 'accept');
  const book = Book.make({ sc: s.scene(1), audit: hall.audit(), runs: hall.runs(), wall: s.clock.wall() }),
    { wall: _wall, ...result } = hall.results().find((r: Any) => r.runId === id);
  return {
    s,
    hall,
    id,
    html: () => Desk.html(stage, s.scene(stage)),
    Review,
    seen,
    ...before,
    result,
    after: screens(),
    files: [Share.runRows(book), Share.matrixRows(book), Share.text(book, 'overall')]
  };
}
test('a crossing from before the arming that is reported after it is shown nowhere as a start or a lap: desk, frame of the screens and phones, run detail, files', () => {
  const laps: [number][] = [[2.5], [11.4], [20.4], [29.1], [38.1]],
    without = oneRun(4, laps),
    withIt = oneRun(4, [[-0.01], ...laps]);
  assert.equal(without.result.measuredUs, 35600000);
  assert.equal(withIt.seen[0].state, 'Ready', 'the desk still waits for the car');
  assert.match(withIt.seen[0].desk, /the first crossing starts the clock/);
  assert.deepEqual(withIt.seen.slice(1), without.seen, 'every screen, at every crossing');
  for (const k of ['result', 'after', 'files', 'story', 'chart'] as const) assert.deepEqual(withIt[k], without[k], k);
  assert.match(withIt.crossings, /^-2\.510 lap line .*before the start, ignored 0\.000 lap line .*started the clock/, 'only the list of crossings has it, and says so'); // prettier-ignore
});
test('a crossover whose start beam missed the car: the time and the laps are right, and the desk and the run detail say so', () => {
  const rest: [number, number][] = [[11.83, 2], [23.86, 1], [35.5, 2], [47.53, 1]], // prettier-ignore
    seen = oneRun(3, [[0.25, 1], ...rest]),
    missed = oneRun(3, rest);
  assert.deepEqual([missed.result.status, missed.result.measuredUs, missed.result.laps], ['ok', seen.result.measuredUs, seen.result.laps]);
  assert.match(missed.seen[0].says, /start beam did not see the car leave/, 'at the first beam that sees it');
  assert.match(missed.seen[3].desk, /The start beam did not see the car leave/, 'and before it is accepted');
  assert.equal(missed.story, 'The start beam did not see the car leave.');
  assert.deepEqual([seen.result.flags, seen.story], [[], 'Every beam saw the car.']);
  assert.doesNotMatch(seen.seen[4].desk, /did not see/);
});
test('a late first crossing on a lap loop: the desk asks which of the two it was, and the run detail as well', () => {
  const laps: [number][] = [[14.2], [28.1], [42.3]],
    lap = oneRun(1, laps, { 0: 'lap' });
  assert.match(lap.seen[0].says, /Late start, or the start beam missed the car/);
  assert.match(lap.seen[0].desk, /Running · lap 1 of 3 Late start, or the start beam missed the car .*It was a late start It was a lap/);
  assert.match(lap.seen[0].said, /data-was="lap" aria-pressed="true"/, 'what was said stays to be seen');
  assert.match(lap.seen[1].desk, /Running · lap 3 of 3/);
  assert.equal(lap.seen[2].state, 'Finished');
  // by hand: from the green to the third crossing
  assert.deepEqual([lap.result.status, lap.result.measuredUs, lap.result.laps.map((l: Any) => l.cumUs)], ['ok', 42300000, [14200000, 28100000, 42300000]]); // prettier-ignore
  assert.doesNotMatch(lap.html(), /data-was/, 'an accepted run is corrected in its detail');
  // a late start is a run with all its laps after it
  const start = oneRun(1, [...laps, [56.5]], { 0: 'start' });
  assert.deepEqual([start.result.status, start.result.measuredUs, start.story], ['ok', 56500000, 'Every beam saw the car.']);
  // nobody says anything: the question is there before accepting, and in the detail
  const open = oneRun(1, [...laps, [56.5]]);
  assert.deepEqual([open.result.measuredUs, open.seen[3].state], [56500000, 'Finished']);
  assert.match(open.seen[3].desk, /Finished · check it Late start, or the start beam missed the car .*It was a late start It was a lap/);
  assert.equal(open.story, 'Late start, or the start beam missed the car.');
  const { Review } = open,
    x = open.hall.detail(open.id),
    draft = { ...Review.fresh(), mode: 'more', more: 'lap', reason: 'The start beam missed the car' };
  assert.deepEqual(Review.lateOf(x, open.hall.cfgOf(1)), { early: false, was: null, open: true });
  assert.match(
    Review.left(x, open.s.scene(1), draft),
    /data-late="start" aria-pressed="false">It was a late start.*data-late="lap" aria-pressed="true">It was a lap/
  );
  const o = open.s.take(open.hall.correct(open.id, Review.correctionOf(draft, true), open.s.ctx()));
  assert.equal(o.error, undefined);
  assert.equal(open.hall.results().find((r: Any) => r.runId === open.id).measuredUs, 42300000);
  assert.deepEqual(
    Review.lateOf(open.hall.detail(open.id), open.hall.cfgOf(1)),
    { early: false, was: 'lap', open: false },
    'and it can be said the other way again'
  );
});
test('after an early departure the desk, the run detail and the Director page of a phone ask the same, and a phone can answer', () => {
  const r = oneRun(1, [[-1.5], [4], [15.1], [26.3]], {}, { overrides: { run: { jump: { mode: 'penalty' } } } }), // (green at 8; early at 6.5)
    asks = /Left early: was its next crossing of the line the start, or a lap\?/;
  assert.match(r.seen[1].desk, asks);
  assert.match(r.seen[1].desk, /It was the start It was a lap/);
  assert.match(r.seen[1].says, /Was its next crossing of the line the start, or a lap/);
  assert.match(r.seen[3].desk, /Finished/);
  assert.match(r.seen[3].desk, asks, 'and before it is accepted');
  assert.match(r.story, asks);
  // by hand: two laps and the crossing at 4 s are three; 26.3 s, and 5 s for leaving early
  assert.deepEqual([r.result.measuredUs, r.result.stageUs], [26300000, 31300000]);
  const x = r.hall.detail(r.id),
    draft = { ...r.Review.fresh(), mode: 'more', more: 'start', reason: 'It was put back' };
  assert.deepEqual(r.Review.lateOf(x, r.hall.cfgOf(1)), { early: true, was: null, open: true });
  assert.match(
    r.Review.left(x, r.s.scene(1), draft),
    /data-late="start" aria-pressed="true">It was the start.*data-late="lap" aria-pressed="false">It was a lap/
  );
});
test('the first crossing on the Director page of a phone: two buttons below the others, and an answer for the car and the attempt it shows', () => {
  const Pages = require('../renderer/livephones.js'),
    Phone = require('../renderer/hall/hallphone.js'),
    Frame = require('../renderer/rallyframe.js'),
    Cut = require('../main/rally-cut.ts'),
    Set = require('../renderer/screenset.js');
  const answers: Any[] = [];
  const r = oneRun(1, [[14.2], [28.1], [42.3]], {}, {}, ({ s, hall }: Any) => {
    const frame = Frame.create({ hall }).frame(s.clock.nowUs()),
      page = (f: Any) => Pages.DRAW.director({ f, now: 0, me: null, tab: '1', pages: Set.pages({}), buzz: false }),
      html = page(frame),
      { entryId, attempt } = hall.desk(1).data,
      say = (args: Any, seen = entryId) => Phone.run(s, { stage: 1, commands: ['startWas'], args, seen });
    if (answers.length) return void answers.push(html);
    assert.deepEqual(frame.stages[0].run.first, { early: false, was: null, open: true });
    assert.ok(html.indexOf('data-was') > html.lastIndexOf('data-cap'), 'the buttons of the stage never move');
    assert.match(
      html,
      /Late start, or the start beam missed the car<\/p>.*data-was="start"[^>]*>It was a late start.*data-was="lap"[^>]*>It was a lap/
    );
    assert.match(html, /<small>Question<\/small>/, 'the tab of the stage says it, also when the question is out of view');
    assert.match(say({ was: 'lap', attempt }, 'e99').error, /moved on/);
    assert.match(say({ was: 'lap', attempt: attempt + 1 }).error, /started again/);
    assert.equal(hall.runs()[0].attempts.at(-1).startWas, undefined, 'a refused answer changes nothing');
    assert.deepEqual(say({ was: 'lap', attempt }), { ok: true });
    assert.ok(hall.audit().some((a: Any) => a.action === 'startWas' && a.by === 'Director (phone)'));
    // (who has no buttons is not asked)
    const board = Cut.cutter(['run'])(frame);
    assert.ok(board.stages[0].run && !('first' in board.stages[0].run));
    answers.push(html);
  });
  assert.ok(!answers[1].includes('<small>Question<'), 'answered');
  assert.match(answers[1], /data-was="lap"[^>]*aria-pressed="true"/, 'what was said stays to be seen');
  assert.ok(!Pages.DRAW.director({ f: Frame.create({ hall: r.hall }).frame(r.s.clock.nowUs()), now: 0, me: null, tab: '1', pages: Set.pages({}), buzz: false }).includes('data-was'), 'gone when the run is accepted'); // prettier-ignore
});
test('a late first crossing: the laps of the cars before it set the limit', () => {
  const r = oneRun(1, [[0.3], [14.2], [28.1], [42.3]]);
  assert.equal(r.hall.desk(1).host.bestLap(1), 13900000); // 28.1 - 14.2
  assert.equal(r.hall.desk(2).host.bestLap(2), null);
});
test('a stage timed by the keyboard: its key is every beam, and a press can be taken back', () => {
  const { s, hall, go } = demo(['', 'keyboard']);
  assert.equal(hall.cfgOf(2).stage.lightsBy, 'software');
  s.commands(2, ['next', 'arm', 'start']);
  go(8000);
  assert.equal(stateOf(hall, 2), 'Running', 'the lights on the screen give the green');
  for (let i = 0; i < 3; i++) {
    s.key(2);
    go(7000);
  }
  assert.equal(stateOf(hall, 2), 'Finished');
  assert.equal(hall.results().find((r: Any) => r.stage === 2).marks.M, true, 'a manual time');
  s.undoKey(2);
  assert.equal(stateOf(hall, 2), 'Running', 'that was not the finish');
  go(1000);
  s.key(2);
  assert.equal(stateOf(hall, 2), 'Finished');
  assert.equal(hall.runs().find((r: Any) => r.stage === 2).attempts.at(-1).raw.filter((c: Any) => c.undone).length, 1, 'it is still in the list'); // prettier-ignore
});

test('a night with a board on stages 1 to 3, a DS on 4, the key on 5: starts, lights, power and the words on the screens', () => {
  boards.commands.length = 0;
  const { s, hall, go } = demo(['board:A', 'board:A', 'board:A', 'ds', 'keyboard'], { event: { simulated: false } }),
    sc = s.scene(1),
    of = (n: number) => sc.source(n);
  assert.deepEqual([1, 2, 3, 4, 5].map(n => hall.cfgOf(n).run.startType), ['standing', 'standing', 'standing', 'flying', 'standing']); // prettier-ignore
  assert.deepEqual([1, 2, 3, 4, 5].map(n => hall.cfgOf(n).stage.lightsBy), ['board', 'board', 'board', 'none', 'software']); // prettier-ignore
  assert.deepEqual([of(2).name, of(2).inputs, of(2).outputs, of(2).text], ['Hall board', 'start · split 1 · split 2 · finish', 'lights · power', '4 ms']); // prettier-ignore
  assert.deepEqual([of(4).inputs, of(4).outputs], ['lap line', 'no lights/power']);
  assert.deepEqual([of(5).inputs, of(5).outputs, of(5).keyNow], ['F5 is every beam', 'lights on the screen', true]);
  assert.deepEqual(sc.sources.map((p: Any) => [p.name, p.stages, p.state]), [['Hall board', [1, 2, 3], 'ok'], ['DS-200', [4], 'ok'], ['Keyboard', [5], 'ok']]); // prettier-ignore
  assert.deepEqual(Src.views(settings, s.timing.stages).map((x: Any) => x.level), ['ok', 'ok', 'ok', 'ok', 'ok'], 'the Status Light says the same'); // prettier-ignore
  assert.match(Bar.pills(sc), /Hall board<\/b> Mega · COM3 · S1–3/);
  // the lights and the power of stage 2 are the board's; stage 5 has its lights on the screen
  s.commands(2, ['next', 'arm', 'start']);
  s.command(5, 'call', { entryId: 'e13', override: true, reason: 'free stage' });
  s.commands(5, ['arm', 'start']);
  const sent = (n: number) => boards.commands.filter((x: Any) => x.c.stage === n).map((x: Any) => x.c.cmd);
  assert.ok(sent(2).includes('power') && sent(2).includes('countdown'), sent(2).join());
  assert.deepEqual(sent(5), []);
  boards.status('A', 2, 'green', performance.now());
  go(8000);
  assert.deepEqual([stateOf(hall, 2), stateOf(hall, 5)], ['Running', 'Running']);
  // the box times a flying start with its own laps
  s.commands(4, ['next', 'arm']);
  go(1000);
  ds.feed(DsSim.frame({ model: 'ds200', seq: 1, lane: 1, counter: 0, marker: true }));
  assert.equal(stateOf(hall, 4), 'Running', 'the first crossing starts the clock');
  assert.equal(Bar.stageLive(s.scene(1), 4, s.clock.nowUs()).text, 'Running');
});

test('a device that is lost and comes back during a run: the desk says it, the key counts only in between', () => {
  boards.commands.length = 0;
  const { s, hall, go } = demo(['board:A', 'board:A']);
  s.commands(2, ['next', 'arm', 'start']);
  boards.status('A', 2, 'green', performance.now());
  assert.equal(stateOf(hall, 2), 'Running');
  const raw = () =>
    hall
      .runs()
      .find((r: Any) => r.stage === 2)
      .attempts.at(-1).raw;
  go(3000);
  s.key(2);
  assert.equal(raw().length, 0, 'the board answers: the key does nothing');
  assert.match(s.scene(2).message(2).text, /Hall board times this stage: the key only counts while it does not answer/);
  boards.set('A', false);
  assert.match(s.scene(2).message(2).text, /Hall board does not answer.*F2 times this stage until it is back/);
  const lost = s.scene(2).source(2);
  assert.deepEqual([lost.state, lost.text, lost.keyNow], ['bad', 'lost · F2 times it', true]);
  assert.equal(s.scene(2).sources[0].state, 'bad');
  assert.equal(Src.views(settings, s.timing.stages)[1].level, 'bad');
  go(1000);
  s.key(2);
  assert.equal(raw().length, 1);
  boards.commands.length = 0;
  boards.set('A', true);
  assert.match(s.scene(2).message(2).text, /is back/);
  assert.deepEqual(boards.commands.filter((x: Any) => x.c.stage === 2).map((x: Any) => [x.c.cmd, x.c.on]), [['power', true]], 'it hears that the power is on'); // prettier-ignore
  assert.equal(s.scene(2).source(2).state, 'ok');
});

test('another source for a stage during the event: only when no car is on it', () => {
  const { s, hall, event, go } = demo(['board:A', 'board:A']);
  s.commands(1, ['next', 'arm', 'start']);
  boards.status('A', 1, 'green', performance.now());
  // the Timing Desk asks first
  const list = event.stages.map(Tm.own),
    next = Src.assign(settings, list[0], { device: 'ds' }, list);
  assert.match(Src.refused(settings, next, list)[0].why, /^Car \d+ is on stage 1\. Change what times it when that car is done\.$/);
  assert.deepEqual(Src.refused(settings, Src.assign(settings, list[1], { device: 'ds' }, list), list), [], 'stage 2 is free');
  // and a change that came in anyway waits for the car
  settings = { ...settings, stageSources: next };
  s.rewire();
  assert.equal(hall.cfgOf(1).run.startType, 'standing');
  go(5000);
  s.command(1, 'stop');
  s.command(1, 'accept');
  const before = hall.results().find((r: Any) => r.stage === 1).measuredUs;
  assert.equal(hall.cfgOf(1).run.startType, 'standing', 'a DS: the lights are on the screen from now on');
  assert.equal(s.scene(1).source(1).kind, 'ds');
  assert.equal(hall.audit().find((a: Any) => a.action === 'stageSource').reason, 'Timed by DS-200');
  // the run that was driven with the lights keeps its time, also when everything is worked out again
  hall.recalculate({ overrides: {} }, s.ctx());
  assert.equal(hall.results().find((r: Any) => r.stage === 1).measuredUs, before);
  // and back: the stage is what it was
  settings = { ...settings, stageSources: Src.assign(settings, list[0], { device: 'board:A' }, list) };
  s.rewire();
  assert.deepEqual([hall.cfgOf(1).run.startType, hall.cfgOf(1).stage.lightsBy], ['standing', 'board']);
});

const scene = Scene.at2043();
function at2043(store: Any = Store.memory()) {
  const x = structuredClone(scene),
    s = Run.create({ hall: H.restore(x.snapshot, x.snapshot.nowUs), clock: Run.clock({ wall: x.wall, us: x.snapshot.nowUs, rate: 0 }), store }); // prettier-ignore
  store.kept.events['winter-3'] = { event: x.snapshot.event, rulebook: null };
  return { s, store };
}
test('a run is saved when it is accepted, and again when it is corrected, with its audit lines', async () => {
  const { s, store } = at2043();
  s.command(4, 'stop');
  await s.saved();
  assert.equal(store.kept.runs['e12@4'], undefined, 'not before it is accepted');
  s.command(4, 'accept');
  await s.saved();
  assert.equal(store.kept.runs['e12@4'].accepted, true);
  s.take(s.hall.correct('e12@4', { kind: 'editTime', value: { us: 48210000 }, reason: 'stopwatch' }, s.ctx()));
  await s.saved();
  assert.equal(store.kept.runs['e12@4'].corrections.length, 2);
  assert.deepEqual(store.kept.corrected, ['e12@4'], 'only the correction is sent, not the whole run');
  // undone: the line that is undone is sent again, with who undid it
  const edit = s.hall.audit().find((a: Any) => a.action === 'editTime');
  s.take(s.hall.undo(edit.id, s.ctx(), 'typing error'));
  await s.saved();
  assert.ok(store.kept.audit[edit.id].undoneBy);
  assert.deepEqual(store.kept.runs['e12@4'].corrections, s.hall.runs().find((r: Any) => r.runId === 'e12@4').corrections);
  assert.deepEqual(Object.values(store.kept.audit).filter((a: Any) => a.runId === 'e12@4').map((a: Any) => a.action), ['stop', 'accept', 'editTime', 'undo']); // prettier-ignore
});
test('a save that fails is kept, put in a file once, and tried again in order', async () => {
  let full = true;
  const store = Store.memory({ fail: (w: string) => full && w === 'run' }),
    { s } = at2043(store);
  s.commands(4, ['stop', 'accept']);
  await s.saved();
  assert.deepEqual([s.unsaved(), store.rescued.length, s.saveError()], [1, 1, 'The disk is full.']);
  s.take(s.hall.correct('e12@4', { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late' }, s.ctx()));
  await s.saved();
  assert.equal(store.rescued.length, 1, 'one file');
  full = false;
  await s.retry();
  await s.saved();
  assert.equal(s.unsaved(), 0);
  assert.equal(store.kept.runs['e12@4'].corrections.length, 2, 'the newest one is the last');
  await s.stop();
});
test('a save that is refused for good does not hold up the others', async () => {
  let once = true;
  const store = Store.memory({ fail: (w: string) => (w === 'run' && once ? ((once = false), 'refused') : false) }),
    { s } = at2043(store);
  s.commands(4, ['stop', 'accept']);
  s.take(s.hall.correct('e7@4', { kind: 'editTime', value: { us: 47700000 }, reason: 'x' }, s.ctx()));
  await s.saved();
  assert.equal(store.kept.runs['e7@4'].corrections.length, 2, 'a run this storage does not know is sent whole');
  assert.deepEqual([s.unsaved(), store.rescued.length], [1, 1]);
});

test('after a crash the hall goes on: nothing that was accepted is lost, cars that were driving start again', async () => {
  const { s, store } = at2043();
  s.command(5, 'abort');
  s.commands(5, ['arm']);
  await s.checkpoint();
  const c = await store.loadCheckpoint(),
    later = c.snapshot.nowUs + 10 * 60e6, // ten minutes with the app closed
    r = Run.resume(c, later, scene.wall + 600000);
  assert.deepEqual([1, 2, 3, 4, 5].map(n => stateOf(r.hall, n)), ['CarCalled', 'Idle', 'CarCalled', 'Void', 'CarCalled']); // prettier-ignore
  assert.deepEqual(r.cars.map((x: Any) => [x.stage, x.entryId, x.was]), [[1, 'e14', 'waiting'], [4, 'e12', 'running'], [5, 'e5', 'waiting']]); // prettier-ignore
  assert.equal(r.hall.results().filter((x: Any) => x.status).length, 74);
  assert.deepEqual(r.hall.audit().slice(r.savedAudit).filter((a: Any) => a.action === 'void').map((a: Any) => [a.runId, a.by, a.reason]), [['e12@4', 'System', Run.STOPPED]]); // prettier-ignore
  r.hall.tick(later + 1000);
  assert.equal(stateOf(r.hall, 4), 'Void', 'no max time for the time the app was closed');
  assert.equal(r.hall.desk(3).data.calls, c.snapshot.desks[2].calls, 'and no calls to make up for');
  // the car that was running: call it again, or type its time
  assert.equal(r.hall.command(4, 'typeTime', { us: 48210000, reason: 'stopwatch' }, { nowUs: later + 2000, wall: scene.wall, by: 'Director' }).error, undefined); // prettier-ignore
});
// the evening with everything saved, then the app stops: the hall as it was kept last, opened again with what the storage has
async function evening(more: Any = {}) {
  const store = Store.memory(more),
    { s } = at2043(store);
  s.start('all');
  await s.saved();
  await s.checkpoint();
  quiet.push(s);
  return { s, store };
}
async function again(store: Any, c: Any = null) {
  c ??= await store.loadCheckpoint();
  const wall = scene.wall + 600000,
    us = c.snapshot.nowUs + 600e6,
    r = Run.resume(c, us, wall, await store.loadEvent('winter-3')),
    s = Run.create({ hall: r.hall, clock: Run.clock({ wall, us, rate: 0 }), store, savedAudit: r.savedAudit, unsavedAudit: r.unsaved });
  s.start([...r.changed, ...r.cars.filter((x: Any) => x.was === 'running').map((x: Any) => `${x.entryId}@${x.stage}`)]);
  await s.saved();
  quiet.push(s);
  return { s, r };
}
const runIn = (s: Any, id: string) => s.hall.runs().find((r: Any) => r.runId === id);
const plain = (x: Any) => JSON.parse(JSON.stringify(x));
const byId = (list: Any[]) => Object.fromEntries(list.map(a => [a.id, plain(a)]));
test('after a crash the hall saves what the storage never got: runs, corrections, a late change of the event, and their audit lines', async () => {
  let down = false;
  const { s, store } = await evening({ fail: (w: string) => down && w !== 'checkpoint' });
  down = true;
  s.commands(4, ['stop', 'accept']);
  s.take(s.hall.correct('e7@4', { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late' }, s.ctx()));
  s.take(s.hall.change((e: Any) => ({ event: { ...e, name: 'Another name' }, audit: { wall: scene.wall, by: 'Director', action: 'rename', before: null, after: null, reason: '' } }), s.ctx())); // prettier-ignore
  await s.saved();
  await s.checkpoint();
  assert.equal(store.kept.runs['e12@4'], undefined);
  down = false;
  const { s: s2, r } = await again(store);
  assert.deepEqual([r.changed.includes('e12@4'), r.changed.includes('e7@4'), r.changed.includes('e5@1'), r.other], [true, true, false, []]);
  assert.equal(s2.unsaved(), 0);
  assert.deepEqual(store.kept.runs['e12@4'], plain(runIn(s2, 'e12@4')));
  assert.equal(store.kept.runs['e7@4'].corrections.length, 2);
  assert.equal(store.kept.events['winter-3'].event.name, 'Another name');
  assert.deepEqual(plain(store.kept.audit), byId(s2.hall.audit()), 'every line, each once');
  // nothing of it is in the storage (or it cannot be read): all of it is saved
  const bare = Store.memory(),
    c = await store.loadCheckpoint();
  const { s: s3 } = await again(bare, c);
  assert.equal(s3.unsaved(), 0);
  assert.equal(Object.keys(bare.kept.runs).length, s3.hall.runs().filter((x: Any) => x.accepted || x.corrections.length).length);
  assert.deepEqual(plain(bare.kept.audit), byId(s3.hall.audit()));
});
test('a crash between a save and the checkpoint: the hall goes on with the result that was saved, and its desk is free', async () => {
  for (const before of [[], ['stop']]) {
    const { s, store } = await evening();
    s.commands(4, before);
    await s.checkpoint();
    const c = await store.loadCheckpoint();
    assert.equal(c.snapshot.desks.find((d: Any) => d.stage === 4).state, before.length ? 'Finished' : 'Running');
    s.commands(4, before.length ? ['accept'] : ['stop', 'accept']);
    s.take(s.hall.lateEntry({ ...s.hall.event().entries[0], entryId: 'late', no: 99, driverId: 'new', driverName: 'New', carId: 'newcar', groupId: s.hall.event().groups[0].id }, s.ctx(), { anyway: true })); // prettier-ignore
    await s.saved();
    const stored = plain(store.kept.runs['e12@4']),
      { s: s2, r } = await again(store, c);
    assert.deepEqual([stateOf(s2.hall, 4), s2.hall.desk(4).data.entryId, r.other], ['Idle', null, []]);
    assert.ok(!r.cars.some((x: Any) => x.stage === 4), 'no re-run');
    assert.deepEqual(plain(runIn(s2, 'e12@4')), stored);
    assert.ok(
      s2.hall.event().entries.some((e: Any) => e.entryId === 'late'),
      'the event that was saved last'
    );
    assert.deepEqual(plain(store.kept.audit), byId(s2.hall.audit()));
    // and it can be corrected and saved
    s2.take(s2.hall.correct('e12@4', { kind: 'editTime', value: { us: 55000000 }, reason: 'stopwatch' }, s2.ctx()));
    await s2.saved();
    assert.deepEqual([s2.unsaved(), store.kept.runs['e12@4'].corrections.length], [0, 2]);
  }
});
test('a stored run with a penalty but without an accept keeps its desk; a stored re-run waits for its car', async () => {
  const { s, store } = await evening(),
    c = await store.loadCheckpoint();
  s.commands(4, ['stop']);
  s.take(s.hall.correct('e12@4', { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late' }, s.ctx()));
  await s.saved();
  const one = await again(store, c);
  assert.equal(stateOf(one.s.hall, 4), 'Finished');
  one.s.command(4, 'accept');
  await one.s.saved();
  const read = (await store.loadEvent('winter-3')).runs.find((r: Any) => r.runId === 'e12@4');
  assert.deepEqual([one.s.unsaved(), store.kept.runs['e12@4'].corrections.length, read.accepted], [0, 2, true]);
  const b = await evening(),
    c2 = await b.store.loadCheckpoint();
  b.s.commands(4, ['stop']);
  b.s.command(4, 'rerun', { reason: 'deslot by a marshal' });
  await b.s.saved();
  const two = await again(b.store, c2);
  assert.deepEqual([stateOf(two.s.hall, 4), two.s.hall.desk(4).data.entryId, runIn(two.s, 'e12@4').corrections.length], ['Void', 'e12', 1]);
});
test('another result of a run in the storage stays, and the hall says which; its own lines go along without an undo', async () => {
  const { s, store } = await evening(),
    c = await store.loadCheckpoint();
  s.commands(4, ['stop', 'accept']);
  await s.saved();
  // (the checkpoint of a hall that went on from the older one: the car drove again)
  const old = Run.resume(c, c.snapshot.nowUs + 1e6, scene.wall);
  old.hall.command(
    4,
    'typeTime',
    { us: 55000000, reason: 'again' },
    { nowUs: c.snapshot.nowUs + 2e6, wall: scene.wall + 5, by: 'Director' }
  );
  const { s: s2, r } = await again(store, { ...c, snapshot: old.hall.snapshot() });
  assert.deepEqual(r.other, ['e12@4']);
  assert.deepEqual(plain(runIn(s2, 'e12@4')), plain(store.kept.runs['e12@4']));
  assert.equal(runIn(s2, 'e12@4').accepted, true);
  assert.equal(s2.unsaved(), 0);
  const ids = s2.hall.audit().map((a: Any) => a.id);
  assert.equal(new Set(ids).size, ids.length, 'every line has a number of its own');
  assert.equal(s2.hall.audit().find((a: Any) => a.action === 'typeTime' && a.runId === 'e12@4').correctionId, undefined);
});
test('while saves keep failing the rescue file has all that is not saved, and the hall says when there is no file', async () => {
  let down = false,
    noFile = false;
  const { s, store } = await evening({ fail: (w: string) => down && w !== 'checkpoint' }),
    write = store.rescue;
  store.rescue = async (what: Any) => {
    if (noFile) throw Error('no room');
    return write(what);
  };
  // (the store is read by the hall at each call)
  const h = Run.create({ hall: s.hall, clock: s.clock, store });
  down = true;
  const inFile = () => store.rescued.at(-1).runs.map((r: Any) => r.runId).sort(); // prettier-ignore
  h.commands(4, ['stop', 'accept']);
  await h.saved();
  assert.deepEqual([h.unsaved() > 0, inFile()], [true, ['e12@4']]);
  for (const id of ['e7@4', 'e5@1'])
    h.take(h.hall.correct(id, { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late' }, h.ctx()));
  const why = await h.secure();
  assert.deepEqual([store.rescued.length, inFile()], [1, ['e12@4', 'e5@1', 'e7@4']]);
  assert.match(why, /The disk is full\.[^]*was put in a file .*rescued\.json/);
  assert.equal(h.filed(), true);
  // the file cannot be written either: nothing is promised
  noFile = true;
  h.take(h.hall.correct('e3@1', { kind: 'penalty', value: { sec: 5, label: 'Late' }, reason: 'late' }, h.ctx()));
  assert.match(await h.secure(), /could not be put in a file either/);
  assert.equal(h.filed(), false);
  noFile = down = false;
  assert.equal(await h.secure(), '');
  // what fails after everything was saved gets a file of its own
  down = true;
  h.take(h.hall.correct('e7@4', { kind: 'penalty', value: { sec: 1, label: 'Late' }, reason: 'late' }, h.ctx()));
  await h.secure();
  assert.deepEqual([store.rescued.length, inFile()], [2, ['e7@4']]);
  down = false;
  await h.stop();
});
test('a stored event is opened as far as it was run', async () => {
  const { s, store } = at2043();
  s.commands(4, ['stop', 'accept']);
  await s.saved();
  const snapshot = await store.loadEvent('winter-3'),
    hall = H.restore({ ...snapshot, wallAt0: T0 }, 0);
  assert.equal(hall.results().filter((r: Any) => r.status).length, 1, 'the one that is in this storage');
  assert.deepEqual([stateOf(hall, 4), hall.event().slot], ['Idle', 4]);
  // the audit goes on counting where it was
  hall.correct('e12@4', { kind: 'penalty', value: { sec: 1 }, reason: 'x' }, { nowUs: 1, wall: T0, by: 'Director' });
  const ids = hall.audit().map((a: Any) => a.id);
  assert.equal(new Set(ids).size, ids.length);
});
test('the clock follows its rate and never jumps back', () => {
  let steady = 0;
  const c = Run.clock({ wall: 1000, us: 5e6, steady: () => steady });
  steady = 100;
  assert.deepEqual([c.nowUs(), c.wall()], [5100000, 1100]);
  c.rate(0);
  steady = 5000;
  assert.equal(c.nowUs(), 5100000);
  c.advance(250);
  c.rate(10);
  steady = 5010;
  assert.equal(c.nowUs(), 5450000);
});

test('the store of the app: an answer that is not ok is an error, and the records of another kind of run are left out', async () => {
  const calls: Any[] = [],
    ok = (name: string, r: Any = { ok: true }) => [name, async (v: Any) => (calls.push([name, v]), r)],
    row = (more: object) => ({ stageId: 'forest-loop', variant: 'lapLoop/3/standing', classId: '', us: 41520000, driverName: 'Pieter Jansen', carName: 'Impreza', driverId: 'x', wall: T0, current: true, ...more }); // prettier-ignore
  const api = Object.fromEntries([ok('rallyEventSave'), ok('rallyRunSave', { ok: false, error: 'Busy', code: 'RALLY_STORAGE', retry: true }), ok('rallyCheckpointSave'), ok('rallyCheckpointLoad', null), ok('rallyCheckpointClear'), ok('rallyRescue', { saved: true, path: 'x.json' }), ok('rallyCorrectionAdd'), ok('rallyEvents', []), ok('rallyEvent', null), ok('rallyStandingsInput', null), ok('rallyStatus', { available: true, message: '' }), ok('rallyRecords', [row({}), row({ variant: 'lapLoop/5/standing', us: 1 }), row({ classId: 'classic', us: 42610000 }), row({ current: false, us: 43e6 })])]); // prettier-ignore
  assert.equal(Store.canApp(api), true);
  assert.equal((await Store.choose({}, null)).store.kind, 'memory');
  const { store } = await Store.choose(api, null);
  const old = await Store.choose({ ...api, rallyStatus: async () => ({ available: false, message: 'Needs SQLite.' }) }, null);
  assert.deepEqual([old.store.kind, old.why], ['memory', 'Needs SQLite.']);
  assert.equal(store.kind, 'app');
  await store.saveEvent({ saveKey: 'k', event: {}, rulebook: null, audit: [] });
  await assert.rejects(store.saveRun({ saveKey: 'k' }), (e: Any) => e.message === 'Busy' && e.retry === true);
  assert.equal(await store.rescue({ event: {}, rulebook: null, runs: [{ runId: 'a' }], audit: [] }), 'x.json');
  assert.deepEqual(calls.find(c => c[0] === 'rallyRescue')[1].runs, [{ run: { runId: 'a' } }]);
  const rec = await store.records(scene.snapshot.event);
  assert.deepEqual(rec[1].map((r: Any) => [r.classId, r.us]), [[null, 41520000], ['classic', 42610000]]); // prettier-ignore
});
export type {};

test('records to beat: only the ones driven on the length of the stage tonight', () => {
  const Store = require('../renderer/hall/hallstore.js'),
    event = { stages: [{ stage: 1, id: 'q', type: 'pointToPoint', lengthM: 9.8 }, { stage: 2, id: 'x', type: 'crossover', laps: 2, lengthM: 11.2 }], overrides: {}, entries: [] }, // prettier-ignore
    row = (stageId: string, variant: string, us: number, lapM: number | null) => ({ stageId, variant, us, lapM, classId: '', driverName: 'A', carName: 'B', wall: 0, current: true }); // prettier-ignore
  const of = (...rows: object[]) => Store.recordsOf(event, rows);
  assert.deepEqual(of(row('q', 'pointToPoint/1/standing', 25e6, 12)), {});
  assert.equal(of(row('q', 'pointToPoint/1/standing', 25e6, 9.8))[1][0].us, 25e6);
  assert.equal(of(row('q', 'pointToPoint/1/standing', 25e6, null))[1][0].us, 25e6, 'a length nobody wrote down');
  assert.equal(of(row('x', 'crossover/2/standing', 51e6, 22.4))[2][0].us, 51e6, 'a crossover: both lanes');
});

test('records to beat: with the start type of the rulebook, one per class, and never the ones of tonight', async () => {
  const Store = require('../renderer/hall/hallstore.js'),
    event = { id: 'tonight', stages: [{ stage: 1, id: 'q', type: 'lapLoop', laps: 3 }], overrides: {}, entries: [] },
    rulebook = { run: { startType: 'flying' } },
    row = (us: number, eventId: string, current: boolean, more: object = {}) => ({ stageId: 'q', variant: 'lapLoop/3/flying', us, lapM: null, classId: '', eventId, driverName: eventId, carName: 'B', wall: 0, current, ...more }),
    asked: Any[] = [],
    rows = [row(40e6, 'tonight', true), row(42e6, 'last month', false), row(45e6, 'last year', false), row(43e6, 'last month', true, { classId: 'classic' }), row(30e6, 'last year', true, { variant: 'lapLoop/3/standing' })]; // prettier-ignore
  const { store } = await Store.choose(
    new Proxy(
      {},
      {
        get: (_, name) =>
          name === 'rallyRecords'
            ? async (o: Any) => (asked.push(o), rows)
            : name === 'rallyStatus'
              ? async () => ({ available: true })
              : async () => null
      }
    ),
    null
  );
  assert.equal(store.kind, 'app');
  assert.deepEqual((await store.records(event, rulebook))[1].map((r: Any) => [r.classId, r.us, r.name]), [[null, 42e6, 'last month'], ['classic', 43e6, 'last month']]); // prettier-ignore
  assert.deepEqual(asked, [{ history: true }]);
  assert.deepEqual(
    (await store.records(event))[1].map((r: Any) => r.us),
    [30e6],
    'without the rulebook it would be another way of driving'
  );
});

test('two cars at once in Hall Control: the desk shows the lane that is chosen, both lanes run to their results (ss03)', () => {
  const stages = Demo.event(T0).stages.map((x: Any) => (x.stage === 1 ? { ...x, type: 'crossover', laps: 2, crossoverMode: 'parallel', startFinish: false, splits: 0 } : x)), // prettier-ignore
    { s, hall, go } = demo([], { event: { stages } }),
    desk = () => s.scene(1).view.desks.filter((d: Any) => d.stage === 1);
  assert.deepEqual([s.laneOf(1), s.laneOf(2)], [1, undefined]);
  assert.equal(desk().length, 1);
  assert.equal(s.scene(1).lanes(1).length, 2);
  const [a, b] = desk()[0].order;
  for (const [lane, entryId] of [
    [1, a],
    [2, b]
  ]) {
    s.setLane(1, lane);
    for (const [c, args] of [['call', { entryId, override: true, reason: 'test' }], ['arm', {}], ['start', {}]] as [string, Any][]) assert.equal(s.command(1, c, args).error, undefined, `${c} on lane ${lane}`); // prettier-ignore
    assert.deepEqual([desk()[0].lane, desk()[0].entryId], [lane, entryId]);
  }
  go(1500);
  assert.equal(hall.desk(1, 1).data.entryId, a, 'the other car is still there');
  go(120000);
  assert.deepEqual([hall.desk(1, 1).data.state, hall.desk(1, 2).data.state], ['Finished', 'Finished']);
  const us = [a, b].map(id => hall.results().find((r: Any) => r.entryId === id && r.stage === 1).measuredUs);
  assert.ok(us.every(x => x > 1e6) && us[0] !== us[1], us.join());
  // a source that knows no lanes means the lane on the page
  s.setLane(1, 1);
  assert.equal(s.command(1, 'accept').error, undefined);
  assert.deepEqual([hall.desk(1, 1).data.state, hall.desk(1, 2).data.state], ['Idle', 'Finished']);
});
test('two cars at once on the screens and on the Director page: one stage with both lanes, and a command for one of them (ss03)', () => {
  const F = require('../renderer/rallyframe.js'),
    Cut = require('../main/rally-cut.js'),
    Net = require('../main/rally-net.js'),
    Phone = require('../renderer/hall/hallphone.js');
  const stages = Demo.event(T0).stages.map((x: Any) => (x.stage === 2 ? { ...x, type: 'crossover', laps: 2, crossoverMode: 'parallel', startFinish: false, splits: 0 } : x)), // prettier-ignore
    { s, hall } = demo([], { event: { stages } }),
    frames = F.create({ hall }),
    frame = () => frames.frame(s.clock.nowUs());
  assert.deepEqual(frame().stages.map((x: Any) => x.stage), stages.map((x: Any) => x.stage), 'the columns of the cells stay right'); // prettier-ignore
  const [a, b] = hall.view(0).desks.find((d: Any) => d.stage === 2).order;
  const send = (c: Any) => Phone.run(s, Net.cleanRallyCommand(c));
  const call = (lane: number, entryId: string) => send({ stage: 2, lane, commands: ['call'], args: { entryId, override: true, reason: 'test' }, seen: '' }); // prettier-ignore
  assert.deepEqual([call(1, a), call(2, b)], [{ ok: true }, { ok: true }]);
  assert.equal(send({ stage: 2, lane: 2, commands: ['arm'], args: {}, seen: b }).ok, true);
  assert.deepEqual([hall.desk(2, 1).data.state, hall.desk(2, 2).data.state], ['CarCalled', 'Ready']);
  const x = frame().stages[1];
  assert.deepEqual([x.lane, x.run.entryId], [2, b], 'the lane where most is going on');
  assert.deepEqual(x.lanes.map((l: Any) => [l.lane, l.run?.entryId]), [[1, a], [2, b]]); // prettier-ignore
  const cut = Cut.cutter(['run'])(frame()).stages[1];
  assert.deepEqual([cut.lanes.length, cut.lanes[0].commands], [2, []], 'a lane is cut as its stage is');
  assert.equal(Net.cleanRallyCommand({ stage: 2, lane: 3, commands: ['arm'], args: {} }), null);
});
