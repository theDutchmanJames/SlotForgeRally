'use strict';
// The SlotForge Rally boards of a computer (renderer/rallyboards.ts) with virtual boards: crossings and status events in the engine's shape (ENGINE-SPEC §1),
// the engine's commands as ARM and START, which slot times which stage, new boards, an older sketch.
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rallylink.js'),
  Sim = require('../renderer/rallysim.js'),
  Boards = require('../renderer/rallyboards.js');
const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b} ± ${by}`);

// a hall of virtual boards on one fake clock; every line takes delayMs on the way to the app
function hall(boards: Record<string, unknown>[], o: Record<string, unknown> = {}) {
  let now = 0;
  const crossings: any[] = [], // any: the engine's crossings, status events and hints
    status: any[] = [],
    hints: any[] = [];
  const B = Boards.create({
    now: () => now,
    random: () => 0.5,
    onCrossing: (c: unknown) => crossings.push(c),
    onStatus: (s: unknown) => status.push(s),
    onHint: (h: unknown) => hints.push(h),
    ...o
  });
  const units = boards.map(b => {
    const sim = Sim.createSim({ now: () => now, ...b }),
      link = K.createLink({ now: () => now }),
      wire: { at: number; b: Uint8Array }[] = [];
    sim.onData((x: Uint8Array) => wire.push({ at: now + 2, b: x }));
    link.setSender((x: Uint8Array) => sim.write(x));
    B.add(link);
    sim.start();
    link.setConnected(true);
    return { sim, link, wire };
  });
  const run = (ms: number) => {
    for (const end = now + ms; now < end;) {
      now = Math.min(end, now + 1);
      for (const u of units) {
        u.sim.tick();
        while (u.wire.length && u.wire[0].at <= now) u.link.feed(u.wire.shift()!.b);
      }
      B.tick();
    }
  };
  run(50);
  return { B, units, run, now: () => now, crossings, status, hints };
}
const A = () => ({ board: 'mega', layout: K.readyLayouts('mega')[0].layout, id: 'A', uid: '7F3A12C4', name: 'Hall board' }),
  BB = () => ({ board: 'esp32', layout: K.readyLayouts('esp32')[0].layout, id: 'B', uid: '1C88E05B' });
const DATA = {
  1: { uid: '7F3A12C4', slot: 1 },
  2: { uid: '7F3A12C4', slot: 2 },
  3: { uid: '7F3A12C4', slot: 3 },
  5: { uid: '1C88E05B', slot: 1 }
};

test('a standing start on Stage 2: green, the passes, power off at the finish, all in the shape of the engine', () => {
  const h = hall([A(), BB()], { sources: DATA });
  h.B.setStage(2, { type: 'pointToPoint', startType: 'standing', clockFrom: 'green', power: 'countdown' });
  assert.equal(h.B.command({ cmd: 'arm', stage: 2, maxCutUs: 120e6 }).text, 'ARM 2 beg=g fin=f n=1 max=120000 add=200 cut=1 pf=1 go=1');
  const s = h.B.command({
    cmd: 'countdown',
    stage: 2,
    schedule: { reds: 5, intervalMs: 1000, delayMs: 700 },
    onJump: 'abort',
    maxCutUs: 120e6
  });
  assert.equal(s.text, 'START 2 G 1000 700 j=a jb=b pw=n r=5');
  h.units[0].sim.drive(
    2,
    [
      { role: 'start', ms: 214 },
      { role: 'split1', ms: 8420 },
      { role: 'split2', ms: 17950 },
      { role: 'finish', ms: 26312.48 }
    ],
    {
      fromGo: true
    }
  );
  h.run(35000);
  const go = h.status.find(x => x.kind === 'green');
  assert.deepEqual(Object.keys(go).sort(), ['kind', 'source', 'stage', 'tUs']);
  assert.ok(Number.isInteger(go.tUs));
  near(go.tUs, 50000 + 4700000, 2500);
  // (beside the shape of the engine a crossing says which pin of the board saw it, for the binding of the stage)
  assert(h.crossings.every(c => /^[A-Z0-9]+$/.test(c.input)));
  assert.deepEqual(
    h.crossings.map(({ input, ...c }) => ({ ...c, tUs: c.tUs - go.tUs })),
    [
      { stage: 2, role: 'start', tUs: 214000, source: 'board:A' },
      { stage: 2, role: 'split1', tUs: 8420000, source: 'board:A' },
      { stage: 2, role: 'split2', tUs: 17950000, source: 'board:A' },
      { stage: 2, role: 'finish', tUs: 26312480, source: 'board:A' }
    ]
  );
  assert.deepEqual(
    h.status.map(x => x.kind),
    ['powerOn', 'green', 'powerOff']
  );
});

test('two stages on two boards at once; the lanes of a crossover', () => {
  const h = hall([A(), BB()], { sources: DATA });
  h.B.setStage(3, { type: 'crossover', laps: 2, startType: 'flying' });
  assert.equal(h.B.command({ cmd: 'arm', stage: 3, maxCutUs: 0 }).text, 'ARM 3 beg=l fin=l n=4 max=0 add=200 cut=0 pf=0 go=0');
  h.units[0].sim.beam(3, 'lap1', true);
  h.units[1].sim.beam(1, 'start', true);
  h.run(10);
  h.units[0].sim.beam(3, 'lap2', true);
  h.run(1);
  h.units[0].sim.beam(1, 'lap1', true);
  h.units[0].sim.marshal(1, true);
  h.run(30);
  assert.deepEqual(
    h.crossings.map(({ tUs, input, ...c }) => c),
    [
      { stage: 3, role: 'lap', lane: 1, source: 'board:A' },
      { stage: 5, role: 'start', source: 'board:B' },
      { stage: 3, role: 'lap', lane: 2, source: 'board:A' },
      { stage: 1, role: 'lap', source: 'board:A' },
      { stage: 1, role: 'marshal', source: 'board:A' }
    ]
  );
});

test('a jump, and the board cutting at max time', () => {
  const h = hall([A()], { sources: DATA });
  h.B.setStage(2, { type: 'pointToPoint', startType: 'standing', clockFrom: 'departure', power: 'green' });
  const cd = (onJump: string) =>
    h.B.command({ cmd: 'countdown', stage: 2, schedule: { reds: 3, intervalMs: 200, delayMs: 500 }, onJump, maxCutUs: 2e6 });
  cd('abort');
  h.units[0].sim.drive(2, [{ role: 'start', ms: -130 }], { fromGo: true });
  h.run(1500);
  assert.deepEqual(
    h.status.map(x => x.kind),
    ['jump']
  );
  near(h.status[0].tUs, 50000 + 770000, 2500);
  h.status.length = 0;
  assert.equal(cd('abort').ok, true, 'armed again after a jump');
  h.units[0].sim.drive(2, [{ role: 'start', ms: 100 }], { fromGo: true });
  h.run(5000);
  assert.deepEqual(
    h.status.map(x => x.kind),
    ['green', 'powerOn', 'maxCut', 'powerOff']
  );
  near(h.status[2].tUs - h.crossings.at(-1).tUs, 2200000, 3);
});

test("a run's times are the board's own times its rate: 120 s on a Nano that is 0.3 % off", () => {
  const uid = '0000AAAA',
    h = hall([{ board: 'nano', layout: K.readyLayouts('nano')[0].layout, id: 'C', uid, ppm: 3000 }], { sources: { 1: { uid, slot: 1 } } });
  const drive = () => {
    h.B.command({ cmd: 'arm', stage: 1, maxCutUs: 0 });
    h.units[0].sim.drive(1, [
      { role: 'start', ms: 100 * 1.003 },
      { role: 'finish', ms: 120100 * 1.003 }
    ]);
    h.run(121000);
    const [a, b] = h.crossings.splice(0);
    return (b.tUs - a.tUs) / 1000;
  };
  h.run(130000);
  near(drive(), 120000, 0.5);
  const [k] = h.B.known();
  near(k.ppm, 3000, 5);
  // the same board tomorrow: right from its first run
  const h2 = hall([{ board: 'nano', layout: k.layout || K.readyLayouts('nano')[0].layout, id: 'C', uid, ppm: 3000 }], {
    sources: { 1: { uid, slot: 1 } },
    known: [k]
  });
  h2.B.command({ cmd: 'arm', stage: 1, maxCutUs: 120e6 });
  assert.match(h2.units[0].link.lastLines.filter((l: { out: boolean }) => l.out).at(-1).text, /max=1203[56]\d /);
  h2.units[0].sim.drive(1, [
    { role: 'start', ms: 1000 },
    { role: 'finish', ms: 11030 }
  ]);
  h2.run(12000);
  near((h2.crossings[1].tUs - h2.crossings[0].tUs) / 1000, 10000, 0.2);
});

test('ARM from the stage and the rulebook', () => {
  const arm = (s: Record<string, unknown>, us = 60e6, o = {}) => {
    const a = Boards.armFor(s, us, o);
    return [a.beg, a.fin, a.n, a.waitForGo].join(' ');
  };
  const st = { startType: 'standing' };
  assert.equal(arm({ type: 'lapLoop', laps: 3, ...st }), 'g l 4 true', 'behind the line: the first pass is the departure');
  assert.equal(arm({ type: 'lapLoop', laps: 3, standingLine: 'past', ...st }), 'g l 3 true');
  assert.equal(arm({ type: 'lapLoop', laps: 3, clockFrom: 'departure', ...st }), 'l l 3 true');
  assert.equal(arm({ type: 'lapLoop', laps: 3, startType: 'flying' }), 'l l 3 false');
  assert.equal(arm({ type: 'lapLoop', laps: 3, startType: 'power' }), 'p l 4 false');
  assert.equal(arm({ type: 'crossover', laps: 2, startType: 'flying' }), 'l l 4 false');
  assert.equal(arm({ type: 'longLoop', laps: 9, startType: 'flying' }), 'l l 1 false');
  assert.equal(arm({ type: 'lapLoop', laps: 300, startType: 'flying' }), 'l - 1 false', 'more than the board counts: the app ends it');
  const a = Boards.armFor({ type: 'pointToPoint', startType: 'flying' }, 120e6, { factor: 1 / 1.003 });
  assert.deepEqual([a.maxMs, a.addMs, a.cut, a.powerOffAtFinish], [120360, 200, true, true], 'in board milliseconds');
  assert.equal(Boards.armFor({ type: 'lapLoop', startType: 'flying' }, 120e6).powerOffAtFinish, false);
  const st8 = Boards.startFor({}, { schedule: { reds: 8, intervalMs: 500, delayMs: 100 }, onJump: 'continue' });
  assert.deepEqual([st8.reds, st8.holdMs], [5, 1600], 'the green at the moment of the engine');
  assert.equal(Boards.armFor({ type: 'lapLoop', startType: 'power', power: 'always' }, 60e6).cut, false, 'the board cannot see that begin');
  assert.equal(Boards.armFor({ type: 'lapLoop', ...st }, null).cut, false);
});

test('the cut at max time on the board: up to an hour, and only of a run it sees begin', () => {
  const cut = (s: object, sec: number, factor = 1) => {
    const a = Boards.armFor({ type: 'pointToPoint', startType: 'standing', ...s }, sec * 1e6, { factor });
    return [a.cut, a.maxMs, a.addMs];
  };
  assert.deepEqual(cut({}, 3600), [true, 3600000, 200]);
  assert.deepEqual(cut({}, 3601), [false, 0, 200], 'longer: the app cuts, the board does not do it an hour after the start');
  assert.deepEqual(cut({}, 3600, 1 / 1.0003), [true, 3600000, 1280], 'a fast clock: the rest goes with the margin, never too early');
  assert.equal(Boards.cutOf({ type: 'pointToPoint', startType: 'standing' }, 3601e6).why, 'long');
  // a stage that is driven the other way round, or that has beams somewhere else: the go is enough, a crossing is not
  const away = { mapped: true, startElsewhere: true };
  assert.deepEqual(cut(away, 60), [true, 60000, 200]);
  assert.equal(Boards.armFor({ type: 'pointToPoint', startType: 'standing', ...away }, 60e6).fin, '-');
  assert.deepEqual(cut({ ...away, startType: 'flying' }, 60), [false, 0, 200]);
  assert.deepEqual(cut({ ...away, clockFrom: 'departure' }, 60), [false, 0, 200]);
  assert.deepEqual(cut({ mapped: true, startType: 'flying' }, 60), [true, 60000, 200], 'only the finish is somewhere else');
});

test('which slot times which stage: one source per stage, one stage per slot', () => {
  const h = hall([A()], { sources: DATA });
  assert.deepEqual(h.B.conflict(4, { uid: '7F3A12C4', slot: 2 }), { source: null, stage: 2 });
  assert.deepEqual(h.B.conflict(1, { uid: '7F3A12C4', slot: 4 }), { source: { uid: '7F3A12C4', slot: 1 }, stage: null });
  h.B.setSource(4, { uid: '7F3A12C4', slot: 2 });
  assert.equal(h.B.sourceOf(2), null);
  assert.equal(h.B.stageOf('7F3A12C4', 2), 4);
  assert.equal(h.B.command({ cmd: 'power', stage: 2, on: true }).ok, false);
  assert.match(h.B.command({ cmd: 'power', stage: 5, on: true }).text, /not connected/);
  assert.deepEqual(
    h.B.instances().map((i: { label: string; feeds: number[]; connected: boolean }) => [i.label, i.feeds, i.connected]),
    [['Hall board', [1, 3, 4], true]]
  );
});

test('a new board gets the next letter and a uid; two boards A are told apart', async () => {
  const h = hall([A(), { board: 'nano' }, { board: 'uno', id: 'A', uid: '22222222' }]);
  const [first, fresh] = h.B.instances();
  assert.equal(first.label, 'Hall board');
  assert.deepEqual([fresh.key, fresh.label], ['new:2', 'New Rally board']);
  const w = h.B.welcome(h.units[1].link, 'Start box');
  h.run(1);
  for (let i = 0; i < 20; i++) {
    await null;
    h.run(5);
  }
  assert.equal((await w).ok, true);
  assert.deepEqual(h.units[1].sim.identity(), { id: 'B', uid: '80000000', name: 'Start box' });
  assert.deepEqual(h.B.sameLetters(), [{ id: 'A', uids: ['7F3A12C4', '22222222'] }]);
  assert.equal(Boards.nextLetter(['A', 'B', 'D', null]), 'C');
});

test('an older sketch without a countdown: the app drives the lights and judges the jump', () => {
  const h = hall([{ ...A(), version: '0.9.0', features: ['seq', 'held', 'xb', 'finder', 'test', 'chain', 'name'] }], { sources: DATA });
  assert.ok(h.B.instances()[0].degraded.includes(K.DEGRADE.start) && h.B.instances()[0].degraded.includes(K.DEGRADE.cut));
  h.B.setStage(2, { type: 'pointToPoint', startType: 'standing', power: 'green' });
  const c = { cmd: 'countdown', stage: 2, schedule: { reds: 3, intervalMs: 200, delayMs: 500 }, onJump: 'abort', maxCutUs: 0 };
  assert.equal(h.B.command(c).ok, true);
  h.run(450);
  assert.equal(h.units[0].sim.slot(2).lights, '3');
  h.run(460);
  assert.equal(h.units[0].sim.slot(2).lights, 'G');
  assert.equal(h.units[0].sim.slot(2).outputs.power, true);
  assert.deepEqual(
    h.status.map(x => x.kind),
    ['green', 'powerOn']
  );
  h.B.command({ cmd: 'disarm', stage: 2 });
  h.run(10);
  h.status.length = 0;
  h.B.command(c);
  h.run(300);
  h.units[0].sim.beam(2, 'start', true);
  h.run(1000);
  assert.deepEqual(
    h.status.map(x => x.kind),
    ['jump']
  );
  assert.equal(h.units[0].sim.slot(2).lights, 'S');
});

test('the slowest lights of the rulebook: the green comes when the engine expects it, also from a sketch that cannot wait that long', () => {
  const Lights = require('../renderer/rally/lights.js');
  for (const reds of [0, 1, 5, 6, 10])
    for (const intervalMs of [200, 3000])
      for (const delayMs of [0, 5000]) {
        const st = Boards.startFor(
          { type: 'lapLoop', startType: 'standing' },
          { schedule: { reds, intervalMs, delayMs }, onJump: 'abort' }
        );
        assert.equal((Math.max(0, st.reds - 1) * st.stepMs + st.holdMs) * 1000, Lights.greenUs({ reds, intervalMs, delayMs }));
        assert.ok(K.C.start(1, st).includes(` ${st.stepMs} ${st.holdMs} `), 'nothing cut off on the way');
      }
  for (const version of [undefined, '1.0.0']) {
    const h = hall([{ ...A(), version }], { sources: DATA });
    h.B.setStage(2, { type: 'pointToPoint', startType: 'standing', clockFrom: 'green', power: 'countdown' });
    const schedule = { reds: 10, intervalMs: 3000, delayMs: 5000 };
    assert.equal(h.B.command({ cmd: 'countdown', stage: 2, schedule, onJump: 'abort', maxCutUs: 0 }).ok, true);
    h.run(20000);
    assert.equal(h.units[0].sim.slot(2).lights, '5');
    h.run(14000);
    const go = h.status.find(x => x.kind === 'green');
    near(go?.tUs, 50000 + 32e6, 2500);
    assert.equal(h.units[0].sim.slot(2).lights, 'G');
    assert.ok(!h.hints.some(x => x.kind === 'refused' || x.kind === 'countdownLost'));
  }
});

test('hints: a double pulse, a car on the line, a restart with a run on it, a silent board', () => {
  const h = hall([A()], { sources: DATA });
  h.run(3000);
  h.units[0].sim.drive(3, [{ role: 'lap2', ms: 0, bounceMs: 14 }]);
  h.run(50);
  assert.deepEqual(
    h.hints.map(x => [x.kind, x.stage, x.role]),
    [['double', 3, 'lap2']]
  );
  h.units[0].sim.beam(1, 'lap1', true);
  h.run(400);
  assert.equal(h.hints.at(-1).kind, 'held');
  h.B.command({ cmd: 'arm', stage: 2, maxCutUs: 0 });
  h.run(50);
  h.hints.length = 0;
  h.units[0].sim.start();
  h.run(50);
  assert.deepEqual(h.hints.map(x => [x.kind, x.stage]).slice(0, 2), [
    ['restart', undefined],
    ['runLost', 2]
  ]);
  h.hints.length = 0;
  h.units[0].sim.stop();
  h.run(2000);
  assert.deepEqual(
    h.hints.map(x => x.kind),
    ['silent']
  );
});

test('PINS.txt of a board, from what the app knows of it', async () => {
  const h = hall([A()], { sources: DATA });
  const l = h.units[0].link.readLayout();
  h.run(20);
  assert.ok(await l);
  const t = h.B.pinsFor('7F3A12C4', { 2: 'Quarry Climb' });
  assert.match(t, /Slot 2: Stage 2 Quarry Climb/);
  assert.match(t, /A11 +Split 2 +active LOW, 50 ms blackout/);
  assert.equal(h.B.pinsFor('00000000'), null);
});

// ---- two cars at once: a slot for each lane (ss03) ----
// (a Nano with two groups of pins: also the smallest board can do it)
const lanes = () => {
  const layout = K.readyLayouts('nano').find((x: { key: string; layout: { slots: { inputs: Record<string, unknown> }[] } }) => x.layout.slots.every(s => s.inputs.lap1)).layout, // prettier-ignore
    h = hall([{ board: 'nano', layout, id: 'N', uid: '00C0FFEE' }], { sources: { 4: { uid: '00C0FFEE', slot: 1, lane2: 2 } } });
  h.B.setStage(4, {
    type: 'crossover',
    laps: 2,
    parallel: true,
    startType: 'standing',
    clockFrom: 'green',
    power: 'countdown',
    boardLights: true
  });
  return { ...h, sim: h.units[0].sim };
};
const START = { reds: 3, intervalMs: 200, delayMs: 100 };
test('two cars at once: each lane has its own start lights, power, laps and max time on the board', () => {
  const h = lanes();
  for (const [lane, max] of [[1, 60e6], [2, 5e6]]) assert.equal(h.B.command({ cmd: 'arm', stage: 4, lane, startType: 'standing', maxCutUs: max }).ok, true); // prettier-ignore
  assert.equal(h.B.command({ cmd: 'countdown', stage: 4, lane: 2, schedule: START, onJump: 'abort', maxCutUs: 5e6 }).ok, true);
  h.run(700);
  assert.equal(h.sim.slot(2).outputs.green, true, 'the green of lane 2');
  assert.equal(!!h.sim.slot(1).outputs.green, false, 'lane 1 stays dark');
  assert.deepEqual([!!h.sim.slot(1).outputs.power, h.sim.slot(2).outputs.power], [false, true]);
  assert.deepEqual(h.status.map((s: any) => [s.kind, s.lane]), [['powerOn', 2], ['green', 2]]); // prettier-ignore
  assert.equal(h.B.command({ cmd: 'countdown', stage: 4, lane: 1, schedule: START, onJump: 'abort', maxCutUs: 60e6 }).ok, true);
  h.run(700);
  h.sim.beam(1, 'lap1', true);
  h.run(300);
  h.sim.beam(2, 'lap1', true);
  h.run(5);
  assert.deepEqual(h.crossings.map((c: any) => [c.stage, c.role, c.lane]), [[4, 'lap', 1], [4, 'lap', 2]]); // prettier-ignore
  h.run(6000);
  assert.deepEqual(h.status.filter((s: any) => s.kind === 'maxCut').map((s: any) => s.lane), [2], 'only lane 2 is over its max time'); // prettier-ignore
  assert.deepEqual([h.sim.slot(1).outputs.power, h.sim.slot(2).outputs.power], [true, false]);
});
test('two cars at once: the power of one lane leaves the other alone, and a marshal stops the lanes his button is for', () => {
  const h = lanes();
  for (const lane of [1, 2]) h.B.command({ cmd: 'power', stage: 4, lane, on: true });
  h.run(20);
  h.B.command({ cmd: 'power', stage: 4, lane: 1, on: false });
  h.run(20);
  assert.deepEqual([h.sim.slot(1).outputs.power, h.sim.slot(2).outputs.power], [false, true]);
  h.sim.marshal(2, true);
  h.run(60);
  assert.deepEqual(h.crossings.filter((c: any) => c.role === 'marshal').map((c: any) => c.lane), [2], 'each lane has a button of its own'); // prettier-ignore
});
test('two cars at once on one group of pins: the board says what is missing, and one relay stays on while either lane needs it', () => {
  const h = hall([A()], { sources: DATA });
  h.B.setStage(3, { type: 'crossover', laps: 2, parallel: true, startType: 'standing' });
  const no = h.B.command({ cmd: 'countdown', stage: 3, lane: 1, schedule: START, onJump: 'abort', maxCutUs: 5e6 });
  assert.equal(no.ok, false);
  assert.match(no.text, /Give lane 2 a group of pins of its own/);
  for (const lane of [1, 2]) h.B.command({ cmd: 'power', stage: 3, lane, on: true });
  h.B.command({ cmd: 'power', stage: 3, lane: 1, on: false });
  h.run(20);
  assert.equal(h.units[0].sim.slot(3).outputs.power, true);
  h.B.command({ cmd: 'power', stage: 3, lane: 2, on: false });
  h.run(20);
  assert.equal(h.units[0].sim.slot(3).outputs.power, false);
});
test('PINS.txt names the lane of each group of pins', () => {
  assert.match(lanes().B.pinsFor('00C0FFEE'), /Slot 1: Stage 4 lane 1[^]*Slot 2: Stage 4 lane 2/);
});

test('a countdown the board no longer has is told: its safe state, a START it refused, a restart; a green that is only late is not', () => {
  const go = { cmd: 'countdown', stage: 2, schedule: { reds: 5, intervalMs: 1000, delayMs: 700 }, onJump: 'abort', maxCutUs: 120e6 },
    ready = () => {
      const h = hall([A()], { sources: DATA });
      h.B.setStage(2, { type: 'pointToPoint', startType: 'standing', clockFrom: 'green', power: 'countdown' });
      h.run(3000);
      return h;
    },
    kinds = (h: ReturnType<typeof hall>) =>
      h.status.filter(s => s.stage === 2 && s.kind !== 'powerOn' && s.kind !== 'powerOff').map(s => s.kind);
  // the page stands still, so the board hears nothing for longer than its safe time
  const still = (h: ReturnType<typeof hall>, ms: number) => {
    const { keepalive } = h.units[0].link;
    h.units[0].link.keepalive = () => {};
    h.run(ms);
    h.units[0].link.keepalive = keepalive;
  };
  const safe = ready();
  safe.B.command(go);
  safe.run(1500);
  still(safe, 3000);
  safe.run(9000);
  assert.deepEqual(kinds(safe), ['countdownLost']);
  assert.equal(safe.hints.filter(x => x.kind === 'countdownLost').length, 1, 'once');
  // and it starts again
  safe.B.command({ cmd: 'abortCountdown', stage: 2 });
  safe.B.command(go);
  safe.run(6500);
  assert.deepEqual(kinds(safe), ['countdownLost', 'green']);

  const refused = ready();
  still(refused, 2600);
  refused.B.command(go);
  refused.run(50);
  assert.deepEqual(kinds(refused), ['countdownLost']);

  const restart = ready();
  restart.B.command(go);
  restart.run(1500);
  restart.units[0].sim.start();
  restart.run(9000);
  assert.deepEqual(kinds(restart), ['countdownLost']);

  // the page hears the green almost four seconds late, together with the lines before it
  const late = ready();
  late.B.command(go);
  late.run(5000);
  const { feed } = late.units[0].link,
    kept: Uint8Array[] = [];
  late.units[0].link.feed = (b: Uint8Array) => kept.push(b);
  late.run(4400);
  late.units[0].link.feed = feed;
  kept.forEach(b => feed(b));
  late.run(3000);
  assert.deepEqual(kinds(late), ['green']);
});
