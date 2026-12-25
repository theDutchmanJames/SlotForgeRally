// What times each stage (renderer/stagesources.ts): the checks, the changes, and a whole evening bound to its devices.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Src = require('../renderer/stagesources.js'),
  D = require('../renderer/devices.js'),
  DF = require('../renderer/devicefacts.js'),
  K = require('../renderer/keyboarddevice.js'),
  VH = require('../renderer/virtualhall.js'),
  LB = require('../renderer/lapboxes.js'),
  S = require('../renderer/rally/stage.js'),
  Ev = require('../renderer/rally/event.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  H = require('../renderer/rally/hall.js'),
  Trackmate = require('../renderer/trackmate.js'),
  Hardware = require('../renderer/hardware.js'),
  Ds = require('../renderer/dstiming.js'),
  DsSim = require('../renderer/dssim.js'),
  RaceCheck = require('../renderer/racecheck.js'),
  Check = require('../renderer/home/rallycheck.js'),
  Fake = require('./fixtures/rally/fakeboard.ts'),
  W = require('./fixtures/rally/winter-event.ts');

type Any = any; // the records of the devices and the engine as the test reads them
const STAGES: Any[] = W.STAGES.map((s: Any) => S.clean(s));
const [FOREST, QUARRY, TWIN, SNOW, HARBOUR] = STAGES;
let settings: SF.Settings = {},
  dsNow = 0;
// the hall of DATA.md §9: two boards, a DS-200 and a Trackmate, the keyboard and the virtual hall
const boards = Fake.create([Fake.HALL, Fake.B], DF.of('board')),
  dsLink = Ds.createLink({ now: () => dsNow }),
  tmLink = Trackmate.createLink(),
  keys = K.create({ settings: () => settings }),
  virtual = VH.create();
D.register(boards.kind);
D.register(LB.ds({ link: dsLink, settings: () => ({ ...settings, dsType: 'ds200' }), lanes: Ds.lanes, typeName: Hardware.dsTypeName }));
D.register(LB.trackmate({ link: tmLink, settings: () => settings, laneMap: Trackmate.laneMap }));
D.register(virtual.kind);
D.register(keys.kind);
dsLink.setConnected(true, 'ds200');

const at = (role: Any, device: string, input: string, lane?: Any): Any => ({ role, device, input, ...(lane ? { lane } : {}) }); // prettier-ignore
const codes = (s: Any, src: Any | null, all: SF.Settings = {}) =>
  Src.check(s, src, { stages: STAGES, settings: all }).map((i: Any) => i.code);
const give = (list: [Any, string][]) => {
  let s: SF.Settings = {};
  for (const [stage, device] of list) s = { ...s, stageSources: Src.assign(s, stage, { device }, STAGES) };
  return s;
};
const NIGHT = () => give([[FOREST, 'board:A'], [QUARRY, 'board:A'], [TWIN, 'board:A'], [SNOW, 'ds'], [HARBOUR, 'board:B']]); // prettier-ignore

test('a stage is given to a device: a board by what its pins are, a lap counter by its first free lane', () => {
  const s = NIGHT().stageSources!;
  assert.deepEqual(
    s['quarry-climb'].roles.map((r: Any) => [r.role, r.input]),
    [
      ['start', 'A9'],
      ['split1', 'A10'],
      ['split2', 'A11'],
      ['finish', 'A12'],
      ['marshal', 'D3']
    ]
  );
  assert.deepEqual(
    s['twin-ridge'].roles.map((r: Any) => [r.role, r.lane, r.input]),
    [
      ['lap', 1, 'A13'],
      ['lap', 2, 'A14'],
      ['marshal', undefined, 'D18']
    ]
  );
  assert.deepEqual(s['forest-loop'].outputs, { lights: true, power: true, marshal: true });
  assert.deepEqual(s['snow-pass'], { device: 'ds', roles: [at('lap', 'ds', 'lane:1')] }, 'Snow Pass has a flying start of its own');
  STAGES.forEach((x: Any) => assert.deepEqual(codes(x, s[x.id], { stageSources: s }), [], x.name));
});

test('checks: a role or a sensor used twice, also by two stages', () => {
  const quarry = NIGHT().stageSources!['quarry-climb'];
  assert.deepEqual(codes(QUARRY, { ...quarry, roles: [...quarry.roles, at('finish', 'board:A', 'A8')] }), ['roleTwice']);
  assert.deepEqual(codes(QUARRY, { ...quarry, roles: quarry.roles.map((r: Any) => (r.role === 'finish' ? { ...r, input: 'A9' } : r)) }), [
    'inputTwice'
  ]);
  const two = { stageSources: { 'forest-loop': { device: 'ds', roles: [at('lap', 'ds', 'lane:1')], flying: true }, 'snow-pass': { device: 'ds', roles: [at('lap', 'ds', 'lane:1')] } } }; // prettier-ignore
  const [i] = Src.check(FOREST, two.stageSources['forest-loop'], { stages: STAGES, settings: two });
  assert.equal(i.code, 'inputTwice');
  assert.match(i.text, /already times stage 4 Snow Pass/);
});

test('checks: a DS times a lap line, nothing else; a Trackmate every timing point; with a standing or a flying start', () => {
  for (const d of ['ds', 'trackmate']) {
    const lap = at('lap', d, 'lane:1');
    assert.deepEqual(codes(SNOW, { device: d, roles: [lap] }), []);
    assert.deepEqual(codes(FOREST, { device: d, roles: [lap] }), [], 'a standing start: the lights are on the screen');
    assert.deepEqual(codes({ ...FOREST, overrides: { run: { startType: 'power' } } }, { device: d, roles: [lap] }), ['needsFlying']);
    assert.deepEqual(codes(FOREST, { device: d, roles: [lap], flying: true }), []);
    const p2p = codes(QUARRY, { device: d, roles: [at('start', d, 'lane:1'), at('finish', d, 'lane:2')] });
    if (d === 'ds') {
      assert.deepEqual(p2p.slice(0, 2), ['lapLineOnly', 'lapLineOnly']);
      assert.deepEqual(codes(HARBOUR, { device: d, roles: [] })[0], 'lapLineOnly', 'a point-to-point stage, whatever is set');
    } else {
      assert.equal(p2p.includes('lapLineOnly'), false);
    }
    assert.deepEqual(
      codes(TWIN, { device: d, roles: [at('lap', d, 'lane:1', 1)], flying: true }),
      ['roleMissing'],
      'the crossover needs both lanes'
    );
    assert.deepEqual(codes(TWIN, { device: d, roles: [at('lap', d, 'lane:1', 1), at('lap', d, 'lane:2', 2)], flying: true }), []);
  }
  assert.deepEqual(codes(SNOW, { device: 'ds', roles: [at('lap', 'ds', 'lane:9')] }), ['unknownInput']);
  // a board that is not there, with pins that nobody remembers: only that it is not connected is said
  const gone = (inputs: Any[]) => (id: string) => (id === 'board:Z' ? { id, name: 'Hall board', connected: false, status: { state: 'off', text: 'Not connected' }, facts: DF.of('board'), inputs: () => inputs } : null), // prettier-ignore
    src = { device: 'board:Z', roles: [at('lap', 'board:Z', 'A8')] },
    of = (inputs: Any[]) => Src.check(FOREST, src, { get: gone(inputs) }).map((i: Any) => i.code);
  assert.equal(of([]).includes('unknownInput'), false);
  assert.ok(of([{ id: 'A9', label: 'A9' }]).includes('unknownInput'), 'its pins are known, and this one is not among them');
  assert.deepEqual(codes(SNOW, { device: 'trackmate', roles: [at('lap', 'trackmate', 'lane:1'), at('marshal', 'trackmate', 'call')] }), []);
});

test('checks: a DS asked for lights, power or a marshal button; a role without a sensor; nothing at all', () => {
  const lap = { device: 'ds', roles: [at('lap', 'ds', 'lane:1')] };
  const r = Src.check(SNOW, { ...lap, outputs: { lights: true, power: true, marshal: true } });
  assert.deepEqual(r.map((i: Any) => i.code), ['noLights', 'noPower', 'noMarshal']); // prettier-ignore
  assert.equal(r[0].text, 'The DS has no start lights');
  assert.deepEqual(codes(SNOW, null), ['noSource']);
  assert.deepEqual(codes(SNOW, { device: 'board:Z', roles: [] })[0], 'unknownDevice');
  const q = NIGHT().stageSources!['quarry-climb'],
    without = (role: string) =>
      Src.check(QUARRY, { ...q, roles: q.roles.filter((x: Any) => x.role !== role) }).map((i: Any) => [i.code, i.level]);
  assert.deepEqual(without('finish'), [['roleMissing', 'bad']]);
  assert.deepEqual(without('split1'), [['roleMissing', 'warn']], 'a run without a split still has a time');
});

test('the keyboard and the virtual hall time every stage as it is', () => {
  for (const s of STAGES)
    for (const device of ['keyboard', 'virtual']) assert.deepEqual(codes(s, { device, roles: [] }), [], `${s.name} by ${device}`);
  assert.equal(Src.apply(QUARRY, { device: 'keyboard', roles: [] }, DF.of('keyboard')).keyboard, true);
});

test('the stages come from the provider; a slow answer never comes over a newer one', async () => {
  let slow: (l: Any[]) => void = () => {};
  Src.setProvider({ list: () => new Promise(r => (slow = r)) });
  const old = Src.load();
  Src.setProvider({ list: () => STAGES });
  await Src.load();
  slow([]);
  await old;
  assert.equal(Src.stages().length, 5);
  assert.deepEqual(
    Src.fromRecords([{ id: 't', name: 'Track 1', lanes: 4 }]).map((s: Any) => [s.stage, s.id, s.type, s.lanes]),
    [[1, 't', 'lapLoop', 1]]
  );
});

test('a stage of the Database as its editor saves it: the length, the scale and yes/no are read, not dropped', () => {
  const rec = { id: 'q', name: 'Quarry Climb', type: 'pointToPoint', length: '9.8', scale: '1:24', splits: '2', surface: 'tarmac' };
  const Rec = require('../renderer/rallyrecords.js'); // (it hangs itself on the page, where StageSources finds it)
  const s = Src.fromRecords([rec])[0];
  assert.deepEqual([s.type, s.lengthM, s.splits, s.surface], ['pointToPoint', 9.8, 2, 'tarmac']);
  assert.deepEqual(s, Rec.stageOf(rec, 1), 'one reading of a stage in the whole app');
});

test('a stage of the Database keeps its length, its lights and its own start and finish', () => {
  const [s] = Src.fromRecords([
    { id: 'l', name: 'Long', type: 'longLoop', length: '42,5', lights: 'yes', startFinish: 'yes', overrides: { 'run.maxTimeSec': 600 } }
  ]);
  assert.deepEqual([s.lengthM, s.lightsBy, s.startFinish, s.stage], [42.5, 'board', true, 1]);
  assert.equal(S.cfgFor(s).run.maxTimeSec, 600);
  const roles = Src.beams(s).map((r: Any) => r.role);
  assert(roles.includes('start') && roles.includes('finish') && !roles.includes('lap'), roles.join());
});

test('a stage is a flying start for a lap counter when somebody asks for it, only while it is the source', () => {
  let s = give([[FOREST, 'ds']]);
  assert.equal(Src.view(FOREST, s, STAGES).startType, 'standing');
  assert.equal(Src.view(FOREST, s, STAGES).source.flying, undefined);
  s = { stageSources: Src.assign(s, FOREST, { flying: true }, STAGES) };
  assert.equal(Src.assign(s, FOREST, { roles: s.stageSources!['forest-loop'].roles }, STAGES)['forest-loop'].flying, true, 'kept'); // prettier-ignore
  assert.equal(Src.assign(s, FOREST, { flying: false }, STAGES)['forest-loop'].flying, undefined);
  assert.equal(s.stageSources!['forest-loop'].flying, true);
  assert.equal(Src.view(FOREST, s, STAGES).startType, 'flying');
  assert.equal(Src.startOf(FOREST), 'standing', 'the stage itself is not changed');
  const odd = S.clean({ ...FOREST, overrides: { 'run.startType': 'standing', run: { maxTimeSec: 90 } } });
  const cfg = S.cfgFor(Src.apply(odd, s.stageSources!['forest-loop']));
  assert.deepEqual([cfg.run.startType, cfg.run.maxTimeSec], ['flying', 90]);
  s = { stageSources: Src.assign(s, FOREST, { device: 'board:A' }, STAGES) };
  assert.equal(Src.view(FOREST, s, STAGES).startType, 'standing');
});

test('changes: an input that is taken leaves its old stage; a change has to be tested again; a key stays', () => {
  let s = give([[SNOW, 'ds']]);
  s = { stageSources: Src.patch(s, SNOW, { tested: 1 }) };
  s = { stageSources: Src.patch(s, SNOW, { key: 'K' }) };
  assert.deepEqual([s.stageSources!['snow-pass'].tested, s.stageSources!['snow-pass'].key], [1, 'K']);
  s = { stageSources: Src.assign(s, FOREST, { device: 'ds', roles: [at('lap', 'ds', 'lane:1')] }, STAGES) };
  assert.deepEqual([s.stageSources!['snow-pass'].roles, s.stageSources!['snow-pass'].tested], [[], undefined]);
  s = { stageSources: Src.assign(s, SNOW, null, STAGES) };
  assert.equal(Src.sourceOf(SNOW, s), null);
  assert.equal(K.keyOf(SNOW, s), 'K');
  s = { stageSources: Src.patch(s, SNOW, { key: 'F4' }) };
  assert.equal(s.stageSources!['snow-pass'].key, undefined, 'the usual key again');
});

test('how the evening stands, and the Timing light', () => {
  let s = NIGHT();
  for (const x of STAGES) s = { stageSources: Src.patch(s, x, { tested: 1 }) };
  const v = Src.views(s, STAGES);
  assert.deepEqual(v.map((x: Any) => x.level), ['ok', 'ok', 'ok', 'ok', 'warn']); // prettier-ignore
  assert.deepEqual(v[1].roles.map((r: Any) => [r.label, r.where]), [['Start', 'A9'], ['Split 1', 'A10'], ['Split 2', 'A11'], ['Finish', 'A12']]); // prettier-ignore
  assert.equal(v[4].issues[0].text, 'Board B: older sketch');
  assert.equal(Src.describe(v[2].stage, v[2].startType), 'Two lanes, crossover · 2 double laps · standing start');
  assert.equal(Src.numbers([3, 1, 2]), '1–3');
  assert.equal(Src.numbers([1, 4, 5]), '1, 4 and 5');
  // (the lines of the light: rallycheck.ts, what Home gives the main menu)
  const lines = (o: SF.Settings) => Check.timing(Src.views(o, STAGES)),
    worst = (o: SF.Settings) => RaceCheck.worst(lines(o));
  assert.equal(worst(s), 'warn');
  boards.set('B', false);
  assert.equal(worst(s), 'bad');
  const five = lines(s).find((i: Any) => /Harbour/.test(i.title))!;
  assert.deepEqual(
    [five.level, five.title, five.sub],
    ['bad', 'Stage 5 Harbour Sprint · Board B is not connected', 'F5 times it by hand until it is back']
  );
  boards.set('B', true);
  const forest = lines(NIGHT()).find((i: Any) => /Forest/.test(i.title))!;
  assert.deepEqual([forest.level, forest.fix!.go], ['warn', 'stagetest'], 'not tested yet: amber');
});

// a hall with an event of one car per stage
function evening(s: SF.Settings, stages = STAGES) {
  settings = s;
  const applied = stages.map((x: Any) => Src.view(x, s, stages).stage),
    event = { ...W.event('now'), stages: applied, state: 'running' },
    hall = H.create({ event, rulebook: { groups: { mode: 'free' }, run: { practice: { mode: 'none' } } }, nowUs: 0, wall: W.at('20:43') }),
    base = Math.round(performance.now() * 1000),
    us = () => Math.round(performance.now() * 1000) - base,
    notices: Any[] = [];
  const take = (o: Any) => o.out.forEach((c: Any) => E.command(c, us()));
  const E = Src.bindAll(stages, () => settings, {
    nowUs: us,
    crossing: (c: Any) => take(hall.crossing(c)),
    status: (x: Any) => take(hall.status(x)),
    notice: (n: Any) => void notices.push(n)
  });
  const go = (stage: number, name: Any, args = {}) => {
    const r = hall.command(stage, name, args, { nowUs: us(), wall: 0, by: 'Director' });
    assert.equal(r.error, undefined, `${name} on stage ${stage}`);
    take(r);
  };
  return { hall, E, go, notices, state: (n: number) => hall.desk(n)!.data.state, run: (id: string, n: number) => hall.runs().find((r: Any) => r.runId === `${id}@${n}`) }; // prettier-ignore
}

test('an evening on all devices at once: a board and a DS time their own stages through the real hall, the key takes over when a board goes', (c: Any) => {
  // (a clock of its own, that stands still: moments between two whole microseconds, which once made the run on the DS 1 µs longer or shorter; and others)
  let clock = 0;
  c.mock.method(performance, 'now', () => clock);
  for (const start of [18536.0005, 84072.0025, 215144.0005, 215145.0015, 477288.0025, 600000, 800000.1234567]) {
    clock = start;
    allDevices();
  }
});
function allDevices() {
  boards.commands.length = 0;
  const x = evening(NIGHT());
  // stage 4 on the DS (flying), stage 5 on Board B (its lights), at the same time
  x.go(4, 'call', { entryId: 'e12', override: true });
  x.go(5, 'call', { entryId: 'e5', override: true });
  x.go(4, 'arm');
  x.go(5, 'arm');
  x.go(5, 'start');
  const t = performance.now();
  const sent = boards.commands.map((c: { board: string; c: { cmd: string } }) => c.board + ' ' + c.c.cmd);
  assert.ok(sent.includes('B countdown') && !sent.some((c: string) => c.startsWith('A')), sent.join());
  let seq = 0;
  const lap = (n: number, ms?: number) => dsLink.feed(DsSim.frame({ model: 'ds200', seq: ++seq, lane: 1, counter: n, ...(ms ? { ms } : { marker: true }) })); // prettier-ignore
  dsNow = t + 100;
  lap(0);
  assert.equal(x.state(4), 'Running');
  assert.equal(x.state(5), 'Countdown', 'a crossing of stage 4 does nothing on stage 5');
  boards.status('B', 1, 'green', t + 200);
  assert.equal(x.state(5), 'Running');
  boards.pass('B', 'GPIO 34', t + 400);
  boards.pass('B', 'GPIO 35', t + 9000);
  [12100, 11860, 11900, 12000].forEach((ms, i) => {
    dsNow += ms + (i % 2 ? 40 : -10);
    lap(i + 1, ms);
  });
  assert.equal(x.state(4), 'Finished');
  assert.equal(x.run('e12', 4)!.attempts[0].timing!.measuredUs, 47860000, 'the sum of the laps the box measured');
  // Board B goes in the middle of the run: F5 takes over
  keys.press(5, t + 9500);
  assert.equal(x.state(5), 'Running', 'the key does nothing while the board answers');
  boards.set('B', false);
  assert.deepEqual([x.notices[0].kind, x.notices[0].stage], ['lost', 5]);
  keys.press(4, t + 20000);
  keys.press(5, t + 20200);
  assert.equal(x.state(5), 'Finished');
  const five = x.run('e5', 5)!.attempts[0].timing!;
  assert.ok(Math.abs(five.measuredUs! - 20000000) < 2000);
  assert.equal(five.manual, true, 'a time by hand is marked');
  boards.set('B', true);
  x.E.off();
  boards.pass('A', 'A8', t);
}

test('the virtual hall times stages 1 to 3 and 5 while the DS times stage 4', () => {
  virtual.set(true);
  const x = evening(give([[FOREST, 'virtual'], [QUARRY, 'virtual'], [TWIN, 'virtual'], [SNOW, 'ds'], [HARBOUR, 'virtual']])); // prettier-ignore
  assert.deepEqual(
    [1, 4].map((n: Any) => [x.E.facts(n)!.virtual, x.E.facts(n)!.lights]),
    [
      [true, true],
      [false, false]
    ]
  );
  x.go(2, 'call', { entryId: 'e7', override: true });
  x.go(2, 'arm');
  x.go(2, 'start');
  // (played faster than the clock on the wall: the virtual hall only knows the time it is given)
  let now = Math.round(performance.now() * 1000);
  for (let i = 0; i < 5000 && x.state(2) !== 'Finished'; i++) {
    now += 20000;
    const d = x.hall.desk(2)!.data;
    x.E.desk({
      stage: 2,
      state: d.state,
      entryId: d.entryId,
      attempt: d.attempt,
      startUs: x.run('e7', 2)?.attempts[0]?.timing?.startUs ?? null,
      held: d.held
    });
    x.hall.tick(now).out.forEach((c: Any) => x.E.command(c, now));
    x.E.tick(now);
  }
  assert.equal(x.state(2), 'Finished');
  assert.equal(x.run('e7', 2)!.attempts[0].timing!.splits.length, 2);
  assert.equal(x.state(4), 'Idle');
  x.E.off();
  virtual.set(false);
});

/** the stages from a provider of the test, with what it takes back afterwards */
function provide(p: Any, f: () => void) {
  const old = Src.provider();
  Src.setProvider(p);
  try {
    f();
  } finally {
    Src.setProvider(old);
  }
}
test('refused: a stage that may not change now, with why; only when it really gets another source', () => {
  const now = NIGHT(),
    asked: number[] = [],
    to = (stage: Any, device: string) => Src.assign(now, stage, { device }, STAGES);
  provide({ list: () => STAGES, mayChange: (n: number) => (asked.push(n), n === 1 ? 'Car 7 is on stage 1.' : '') }, () => {
    const no = Src.refused(now, to(FOREST, 'ds'), STAGES);
    assert.deepEqual(no.filter((x: Any) => x.stage.id === FOREST.id).map((x: Any) => x.why), ['Car 7 is on stage 1.']); // prettier-ignore
    assert.deepEqual(Src.refused(now, to(HARBOUR, 'virtual'), STAGES), [], 'a free stage');
    asked.length = 0;
    // a key and a test are not another source, and nobody is asked
    assert.deepEqual(Src.refused(now, Src.patch(now, FOREST, { key: 'F9', tested: 5 }), STAGES), []);
    assert.deepEqual(Src.refused(now, now.stageSources!, STAGES), []);
    assert.deepEqual(asked, []);
    // taking the source away is a change, and so is taking its input for another stage
    const { [FOREST.id]: gone, ...rest } = now.stageSources!;
    assert.ok(gone);
    assert.equal(Src.refused(now, rest, STAGES)[0].stage.id, FOREST.id);
    const taken = { ...now.stageSources!, [FOREST.id]: { ...gone, roles: [] } };
    assert.equal(Src.refused(now, taken, STAGES).length, 1);
  });
  provide({ list: () => STAGES }, () => assert.deepEqual(Src.refused(now, to(FOREST, 'ds'), STAGES), [], 'without an event nothing is refused')); // prettier-ignore
});

test('forHall: a stage as its source makes it; without one it is timed by the keys', () => {
  const now = NIGHT(),
    look = (s: Any, all: SF.Settings) => {
      const x = Src.forHall(s, all);
      return [
        x.lightsBy,
        x.powerRelay,
        x.marshalButton,
        x.keyboard,
        Ev.stageCfg({ stages: [x] }, Rules.resolve(null).cfg, x.stage).run.startType
      ];
    };
  assert.deepEqual(look(QUARRY, now).slice(0, 4), ['board', true, true, false], 'a board');
  assert.deepEqual(look(SNOW, now), ['software', false, false, false, 'flying'], 'a lap counter: no lights, a flying start');
  assert.deepEqual(look(QUARRY, {}).slice(0, 4), ['software', false, false, true], 'nothing: by hand, the lights on the screen');
  assert.deepEqual(
    look(QUARRY, { stageSources: { [QUARRY.id]: { device: 'gone', roles: [] } } })[0],
    'software',
    'a device that is not there'
  );
  const before = structuredClone(SNOW);
  Src.forHall(SNOW, now);
  assert.deepEqual(SNOW, before, 'the stage of the Database stays as it is');
});

test('rewire: a stage gets the source it has now, the old one is let go; the others stay bound', () => {
  settings = NIGHT();
  const heard: Any[] = [],
    before = settings,
    E = Src.bindAll(STAGES, () => settings, { nowUs: () => Math.round(performance.now() * 1000), crossing: (c: Any) => heard.push([c.stage, c.role, c.source]), status() {} }); // prettier-ignore
  try {
    boards.pass('A', 'A9', performance.now());
    boards.pass('B', 'GPIO 34', performance.now());
    assert.deepEqual(heard.map(x => x[0]), [2, 5]); // prettier-ignore
    assert.notEqual(E.last(2), null);
    settings = { ...settings, stageSources: Src.assign(settings, QUARRY, { device: 'virtual' }, STAGES) };
    assert.deepEqual([E.moved(2), E.moved(5), E.facts(2)!.virtual], [true, false, false], 'changed, not bound yet');
    E.rewire(2);
    assert.deepEqual([E.moved(2), E.facts(2)!.virtual, E.last(2)], [false, true, null], 'bound to the new one, with a clean slate');
    heard.length = 0;
    boards.pass('A', 'A9', performance.now());
    boards.pass('B', 'GPIO 34', performance.now());
    assert.deepEqual(heard.map(x => x[0]), [5], 'the old source is not heard any more, the other stage is'); // prettier-ignore
    settings = before;
    E.rewire(2);
    heard.length = 0;
    boards.pass('A', 'A9', performance.now());
    assert.deepEqual(heard.map(x => x[0]), [2], 'and back, once'); // prettier-ignore
    E.rewire(99);
    assert.equal(E.view(99), null, 'a stage that is not there: nothing happens');
  } finally {
    E.off();
    settings = {};
  }
});
