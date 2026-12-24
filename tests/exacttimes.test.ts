// A device that measures by itself (the DS and Trackmate boxes, the Rally boards, the virtual hall): the time of a run is exactly the sum of what it
// measured, whatever moment of the computer's clock the run began at, also between two whole microseconds.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/devices.js'),
  LB = require('../renderer/lapboxes.js'),
  VH = require('../renderer/virtualhall.js'),
  Boards = require('../renderer/rallyboards.js'),
  SimBoard = require('../renderer/rally/simboard.js'),
  Trackmate = require('../renderer/trackmate.js'),
  Ds = require('../renderer/dstiming.js'),
  DsSim = require('../renderer/dssim.js'),
  R = require('../renderer/rally/run.js'),
  S = require('../renderer/rally/stage.js'),
  Rng = require('../renderer/rally/rng.js');

type Any = any; // the records of the devices and the engine as the test reads them
const RUNS = 300,
  MAX_US = 120000000;
// (drawn from a seed: a run that fails once fails every time)
const draw = (...key: (string | number)[]): number => Rng.draw(20260101, 'exact', 1, key.join('|')),
  whole = (min: number, max: number, ...key: (string | number)[]) => min + Math.floor(draw(...key) * (max - min + 1)),
  sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
// a moment of the computer's clock (ms): whole, half a microsecond, or any fraction
const moment = (i: number) => {
  const ms = whole(1000, 9000000, 'moment', i);
  return i % 4 === 0 ? ms : i % 4 === 1 ? ms + 0.0005 : ms + draw('part', i);
};
const loop = (laps: number, more: object = {}): Any =>
  S.clean({ stage: 1, id: 'loop', name: 'Loop', type: 'lapLoop', laps, overrides: { run: { startType: 'flying' }, timing: { minLapSec: 0 } }, ...more }); // prettier-ignore
// the crossings as the hall gets them
function hall() {
  const got: Any[] = [],
    status: Any[] = [];
  const sink: Any = {
    crossing: (c: Any) => void got.push(c),
    status: (s: Any) => void status.push(s),
    nowUs: () => Math.round(performance.now() * 1000) + 5000000
  };
  return { sink, got, status };
}
// the time of a run the way the engine works it out, and that its laps and splits add up to it
function timed(raw: Any[], stage: Any, more: object = {}) {
  for (const c of raw) assert.ok(Number.isSafeInteger(c.tUs), `a crossing is a whole microsecond: ${c.tUs}`);
  const t = R.derive({ n: 1, kind: 'timed', raw, end: 'open', notes: [], wall: 0, ...more }, S.cfgFor(stage));
  if (t.end === 'finished' && t.laps.length) {
    assert.equal(sum(t.laps.map((l: Any) => l.us)), t.measuredUs, 'the laps add up to the stage time');
    assert.equal(t.laps[t.laps.length - 1].cumUs, t.measuredUs);
  }
  if (t.halves.length && t.end === 'finished') assert.equal(sum(t.halves.map((h: Any) => h.us)), t.measuredUs, 'and so do the half-laps');
  if (t.finishSectorUs !== undefined) assert.equal(sum(t.splits.map((s: Any) => s.sectorUs)) + t.finishSectorUs, t.measuredUs, 'and the sectors'); // prettier-ignore
  return t;
}

// ---- the boxes ----
function dsBox() {
  let now = 0,
    seq = 0;
  const link = Ds.createLink({ now: () => now }),
    reg = D.create();
  reg.register(LB.ds({ link, settings: () => ({ dsType: 'ds300' }), lanes: Ds.lanes, typeName: () => 'DS-300' }));
  link.setConnected(true, 'ds300');
  const counters = [0, 0];
  const say = (at: number, lane: number, ms?: number) => {
    now = at;
    const n = (counters[lane - 1] = ms ? counters[lane - 1] + 1 : 0);
    link.feed(DsSim.frame({ model: 'ds300', seq: ++seq % 256, lane, counter: n, ...(ms ? { ms } : { marker: true }) }));
  };
  return { reg, say };
}
const lapRole = (device: string, n = 1, lane?: number): Any => ({ role: 'lap', device, input: 'lane:' + n, ...(lane ? { lane } : {}) });
const ARM: Any = { cmd: 'arm', stage: 1, startType: 'flying', maxCutUs: null };

// one run on the DS: laps in µs (the box measures tenths of a millisecond), each message a little late
function dsRun(i: number, laps: number[], stage = loop(laps.length)) {
  const { reg, say } = dsBox(),
    h = hall(),
    b = reg.bindStage(stage, [lapRole('ds')], h.sink);
  b.command(ARM, 0);
  const t0 = moment(i);
  say(t0, 1);
  laps.forEach((us, k) => say(t0 + sum(laps.slice(0, k + 1)) / 1000 + draw('late', i, k) * 60, 1, us / 1000));
  b.off();
  return timed(h.got, stage);
}
test('DS: a run is exactly the sum of its laps, at every starting moment', () => {
  for (let i = 0; i < RUNS; i++) {
    const laps = Array.from({ length: whole(1, 8, 'n', i) }, (_, k) => whole(40000, 140000, 'lap', i, k) * 100);
    assert.equal(dsRun(i, laps).measuredUs, sum(laps), `run ${i}: ${laps.join(' + ')} from ${moment(i)} ms`);
  }
});

function trackmateRun(i: number, laps: number[], stage = loop(laps.length)) {
  let now = moment(i);
  const link = Trackmate.createLink({ now: () => now }),
    reg = D.create(),
    h = hall();
  reg.register(LB.trackmate({ link, settings: () => ({ tmLanes: 2 }), laneMap: Trackmate.laneMap }));
  link.setConnected(true);
  const say = (s: string) => link.feed(Array.from(s, x => x.charCodeAt(0)));
  // (it counts the milliseconds between its messages: a tick every 200 ms, the last one before a hit is shorter)
  const wait = (ms: number) => {
    for (let left = ms; left > 0; left -= 200) {
      now += Math.min(200, left);
      say(Math.min(200, left) + '\n\r');
    }
  };
  const b = reg.bindStage(stage, [lapRole('trackmate')], h.sink);
  wait(1000);
  b.command(ARM, 0);
  say('A');
  for (const us of laps) {
    wait(us / 1000);
    say('A');
  }
  b.off();
  return timed(h.got, stage);
}
test('Trackmate: a run is exactly the milliseconds the box counted, at every starting moment', () => {
  for (let i = 0; i < RUNS; i++) {
    const laps = Array.from({ length: whole(1, 5, 'n', i) }, (_, k) => whole(4000, 9000, 'lap', i, k) * 1000);
    assert.equal(trackmateRun(i, laps).measuredUs, sum(laps), `run ${i}: ${laps.join(' + ')} from ${moment(i)} ms`);
  }
});

test('a DS on both lanes of a crossover: every lane keeps the clock of the box', () => {
  const two = (more: object) => loop(2, { type: 'crossover', ...more }),
    roles = [lapRole('ds', 1, 1), lapRole('ds', 2, 2)];
  for (let i = 0; i < RUNS; i++) {
    // one car over both lanes in turn: it starts and ends on lane 1, whose laps the box measured
    const { reg, say } = dsBox(),
      stage = two({}),
      h = hall(),
      b = reg.bindStage(stage, roles, h.sink),
      t0 = moment(i),
      [one, both] = [whole(80000, 120000, 'one', i) * 100, whole(80000, 120000, 'both', i) * 100],
      late = (k: string) => draw(k, i) * 60;
    b.command(ARM, 0);
    say(t0, 1);
    say(t0 + 4000 + late('a'), 2);
    say(t0 + one / 1000 + late('b'), 1, one / 1000);
    say(t0 + 4000 + one / 1000 + late('c'), 2, one / 1000);
    say(t0 + (one + both) / 1000 + late('d'), 1, both / 1000);
    assert.equal(timed(h.got, stage).measuredUs, one + both, `run ${i}`);
    // two cars at once, each on a lane of its own, their laps through each other
    const box = dsBox(),
      g = hall(),
      c = box.reg.bindStage(two({ crossoverMode: 'parallel' }), roles, g.sink);
    c.command(ARM, 0);
    box.say(t0, 1);
    box.say(t0 + 300.0004, 2);
    box.say(t0 + one / 1000 + late('e'), 1, one / 1000);
    box.say(t0 + 300 + both / 1000 + late('f'), 2, both / 1000);
    const lap = (l: number) => g.got.filter(x => x.lane === l).map(x => x.tUs);
    assert.deepEqual([lap(1)[1] - lap(1)[0], lap(2)[1] - lap(2)[0]], [one, both], `two cars, run ${i}`);
  }
});

// ---- the Rally boards ----
// a link of a board that only gives its events: the moment on the computer's clock is the estimate a real link makes, a little different every time
function board(factor: number, setup: Any, known = () => true) {
  const hear = new Set<(m: Any) => void>();
  const link: Any = {
    connected: true,
    version: { uid: 'U1', id: 'A', board: 'mega' },
    name: 'Hall board',
    layout: null,
    boot: 1,
    slots: [{ state: 'running' }],
    clock: { known, factor: () => factor, seed() {} },
    has: () => true,
    sketch: () => ({ usable: true }),
    send: () => true,
    on: (f: (m: Any) => void) => (hear.add(f), () => hear.delete(f))
  };
  const h = hall(),
    toHall = D.create().toHall(h.sink),
    B = Boards.create({
      now: () => 0,
      sources: { 1: { uid: 'U1', slot: 1 } },
      // (as rallyboard.ts hands them on)
      onCrossing: (c: Any) => h.sink.crossing({ ...c, tUs: toHall(c.tUs / 1000) }),
      onStatus: (s: Any) => h.sink.status({ ...s, tUs: toHall(s.tUs / 1000) })
    });
  B.add(link);
  B.setStage(1, setup);
  let seq = 0;
  const say = (type: string, boardUs: number, at: number, more: object = {}) =>
    [...hear].forEach(f => f({ type, uid: 'U1', boot: 1, slot: 1, seq: ++seq, boardUs, at, ...more }));
  return { B, link, h, say };
}
const FLYING = { type: 'lapLoop', startType: 'flying' };
const FACTORS = [1, 1.0000123, 0.99987, 1.0031];
// one run on a board: the sectors in µs of its own clock; the start lights or a stray event before the first pass
function boardRun(i: number, laps: number[], factor: number, stage = loop(laps.length)) {
  const { B, h, say } = board(factor, FLYING),
    us0 = whole(1000000, 4000000000, 'board', i),
    t0 = moment(i),
    pc = (us: number) => t0 + ((us - us0) / 1000) * factor + draw('estimate', i, us) * 0.4;
  B.command(ARM);
  let us = us0 + whole(1, 5000000, 'first', i);
  // (something the board says before the car comes, and in the middle of a lap: it moves nothing)
  if (i % 2) say('held', us0, pc(us0), { role: 'lap1', on: false });
  say('pass', us, pc(us), { role: 'lap1' });
  laps.forEach((lap, k) => {
    if ((i + k) % 3 === 0) say('double', us + 30000, pc(us + 30000), { role: 'lap1' });
    us += lap;
    say('pass', us, pc(us), { role: 'lap1' });
  });
  return timed(h.got, stage);
}
test('a Rally board: a run is exactly the sum of its laps on its own clock, with the drift taken out of every lap', () => {
  for (const factor of FACTORS)
    for (let i = 0; i < RUNS; i++) {
      const laps = Array.from({ length: whole(1, 8, 'n', i) }, (_, k) => whole(4000000, 14000000, 'lap', i, k)),
        want = laps.map(us => Math.round(us * factor)),
        t = boardRun(i, laps, factor);
      assert.equal(t.measuredUs, sum(want), `run ${i} at ${factor}`);
      assert.deepEqual(t.laps.map((l: Any) => l.us), want, `the laps of run ${i} at ${factor}`); // prettier-ignore
    }
});
test('a Rally board from point to point: green, splits and finish add up, also when the green is the clock', () => {
  const stage = S.clean({ stage: 1, id: 'q', name: 'Climb', type: 'pointToPoint', splits: 2 });
  for (const factor of FACTORS)
    for (let i = 0; i < RUNS; i++) {
      const { B, h, say } = board(factor, { type: 'pointToPoint', startType: 'standing' }),
        us0 = whole(1000000, 4000000000, 'board', i),
        t0 = moment(i),
        parts = [whole(150000, 400000, 'r', i), ...[1, 2, 3].map(k => whole(5000000, 9000000, 's', i, k))];
      B.command({ ...ARM, startType: 'standing' });
      say('green', us0, t0);
      ['start', 'split1', 'split2', 'finish'].forEach((role, k) => {
        const us = us0 + sum(parts.slice(0, k + 1));
        say('pass', us, t0 + (us - us0) / 1000 + draw('estimate', i, k) * 0.4, { role });
      });
      const t = timed(h.got, stage, { greenUs: h.status[0].tUs });
      assert.equal(t.measuredUs, sum(parts.map(us => Math.round(us * factor))), `run ${i} at ${factor}`);
    }
});
test('a Rally board, two cars on one group of pins: the passes of the one do not move the laps of the other, however long a lap is', () => {
  for (const factor of FACTORS)
    for (let i = 0; i < RUNS; i++) {
      const { B, link, h, say } = board(factor, { type: 'crossover', startType: 'flying', parallel: true });
      link.slots = [{ state: 'idle' }]; // (the board is not armed for this)
      const us0 = whole(1000000, 4000000000, 'board', i),
        t0 = moment(i),
        lap = whole(31000000, 45000000, 'lap', i);
      for (const lane of [1, 2]) B.command({ ...ARM, lane });
      // (the estimate of the link wanders half a millisecond)
      const pass = (us: number, role: string) => say('pass', us, t0 + ((us - us0) / 1000) * factor + draw('e', i, us, role), { role });
      pass(us0, 'lap1');
      pass(us0 + 700001, 'lap2');
      pass(us0 + lap, 'lap1');
      pass(us0 + 700001 + lap, 'lap2');
      const of = (l: number) => h.got.filter(x => x.lane === l).map(x => x.tUs);
      const want = Math.round(lap * factor);
      assert.deepEqual([of(1)[1] - of(1)[0], of(2)[1] - of(2)[0]], [want, want], `run ${i} at ${factor}`);
    }
});
test('a board whose clock is not known yet at the start of a run keeps its own differences all the same', () => {
  let known = false;
  const { B, h, say } = board(1, FLYING, () => known);
  B.command(ARM);
  say('pass', 5000000, 1000.0004, { role: 'lap1' }); // (4 ms late: the moment it came in)
  known = true;
  say('pass', 17100000, 13096.2, { role: 'lap1' });
  assert.equal(timed(h.got, loop(1)).measuredUs, 12100000);
});

// ---- the virtual hall ----
function virtualRun(startUs: number, laps: number) {
  const stage = loop(laps),
    h = hall(),
    b = VH.bind(stage, { ...h.sink, nowUs: () => startUs }, { seed: 7, noise: SimBoard.EXACT, entries: [{ entryId: 'e1' }], references: { 1: { lapSec: 12.1234567 } } }, { on: () => true, seen() {} }); // prettier-ignore
  b.command(ARM, startUs);
  b.desk!({ stage: 1, state: 'Ready', entryId: 'e1', attempt: 1, startUs: null, held: false } as Any);
  b.tick!(startUs + 200e6);
  b.off();
  return timed(h.got, stage);
}
test('the virtual hall: the same drive takes exactly as long whenever it starts', () => {
  for (const laps of [1, 3, 5]) {
    const want = virtualRun(0, laps);
    assert.equal(want.end, 'finished');
    for (let i = 0; i < RUNS; i++) {
      const t = virtualRun(moment(i) * 1000, laps);
      assert.deepEqual([t.measuredUs, t.laps.map((l: Any) => l.us)], [want.measuredUs, want.laps.map((l: Any) => l.us)], `run ${i}`);
    }
  }
});

// ---- what depends on one microsecond ----
test('exactly the max time is a finish and one step more is not, two cars with equal laps are a tie, at every starting moment', () => {
  const laps = [40000000, 40000000, 40000000],
    over = (step: number) => [laps[0], laps[1], laps[2] + step];
  const sources: [string, number, (i: number, l: number[]) => Any][] = [
    ['DS', 100, dsRun],
    ['Trackmate', 1000, trackmateRun],
    ['board', 1, (i, l) => boardRun(i, l, 1)]
  ];
  for (const [name, step, run] of sources)
    for (let i = 0; i < 60; i++) {
      const at = run(i, laps);
      assert.deepEqual([at.end, at.measuredUs], ['finished', MAX_US], `${name}: 120.00 is in time (${i})`);
      assert.equal(run(i, over(step)).end, 'maxTime', `${name}: ${step} µs over is not (${i})`);
      const equal = [11860000, 12100000, 11900000];
      assert.equal(run(i, equal).measuredUs, run(i + 1000, equal).measuredUs, `${name}: a tie (${i})`);
    }
  // (the board also with a drift: equal laps on its clock are equal times)
  for (let i = 0; i < 60; i++)
    assert.equal(boardRun(i, laps.map(x => x / 4), 1.0000123).measuredUs, boardRun(i + 1000, laps.map(x => x / 4), 1.0000123).measuredUs); // prettier-ignore
});

test('a computer that is busy for a moment does not move the clock of the hall in the middle of a run', () => {
  const busy = (ms: number) => {
    for (const end = performance.now() + ms; performance.now() < end;);
  };
  let slow = 0;
  const at = D.create().toHall({
    nowUs() {
      const us = Math.round(performance.now() * 1000);
      busy(slow);
      return us;
    }
  });
  const a = at(100);
  slow = 8; // (the reading is 4 ms beside the truth, and the clock can tell that it took so long)
  assert.equal(at(112.5) - a, 12500);
});
