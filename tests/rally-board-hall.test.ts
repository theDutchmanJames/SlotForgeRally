'use strict';
// The Rally boards and the rally engine together: two virtual boards (renderer/rallysim.ts: the Mega of DATA.md §9 at stages 1–3, the ESP32 at stage 5) on
// their links, RallyBoards.connect() and a real RallyHall. Cars break beams, the desk presses its buttons, and the engine's own commands drive the boards.
// Every message takes 2 ms on the way, both ways. Nothing a board refuses goes unseen: each test ends with a look at the errors.
const test = require('node:test'),
  assert = require('node:assert/strict');
const K = require('../renderer/rallylink.js'),
  Sim = require('../renderer/rallysim.js'),
  Boards = require('../renderer/rallyboards.js'),
  H = require('../renderer/rally/hall.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // the engine's records and the boards as the test reads them
const SEC = 1e6,
  WAY = 2; // ms
const near = (a: number, b: number, by: number, what = '') => assert.ok(Math.abs(a - b) <= by, `${what} ${a} is not ${b} ± ${by}`);

const UID_A = '7F3A12C4',
  UID_B = '1C88E05B';
const SOURCES = { 1: { uid: UID_A, slot: 1 }, 2: { uid: UID_A, slot: 2 }, 3: { uid: UID_A, slot: 3 }, 5: { uid: UID_B, slot: 1 } };

const TWIN = { board: 'nano', layout: K.readyLayouts('nano').find((x: Any) => x.layout.slots.every((s: Any) => s.inputs.lap1)).layout };

// run: the rulebook's run settings; stage: changes per stage number; ppm: how far the boards' clocks run off
// twin: stage 3 is two cars at once on a board of its own kind, a slot for each lane
// mb: what the marshal's buttons of the Mega do
function rig(o: { run?: object; timing?: object; stage?: Record<number, object>; ppm?: number; twin?: boolean; mb?: 'cut' | 'rep' } = {}) {
  let ms = 0,
    frozen = false;
  const start = W.at('20:00'),
    now = () => ms;
  const boards = [
    {
      ...(o.twin ? TWIN : { board: 'mega', layout: K.readyLayouts('mega')[0].layout }),
      id: 'A',
      uid: UID_A,
      name: 'Hall board',
      ppm: o.ppm
    },
    { board: 'esp32', layout: K.readyLayouts('esp32')[0].layout, id: 'B', uid: UID_B, ppm: o.ppm && -o.ppm }
  ].map(b => {
    if (o.mb) {
      b.layout = structuredClone(b.layout);
      for (const s of b.layout.slots) s.mb = o.mb;
    }
    const sim = Sim.createSim({ now, ...b }),
      link = K.createLink({ now });
    return { sim, link, toApp: [] as Any[], toBoard: [] as Any[], cut: false };
  });
  const hints: Any[] = [],
    refused: Any[] = [],
    notices: Any[] = [];
  const B = Boards.create({
    now,
    sources: o.twin ? { 3: { uid: UID_A, slot: 1, lane2: 2 }, 5: SOURCES[5] } : SOURCES,
    onHint: (h: Any) => hints.push(h)
  });
  for (const u of boards) {
    // (a cut cable loses what is on it)
    u.sim.onData((b: Uint8Array) => !u.cut && u.toApp.push({ at: ms + WAY, b }));
    u.link.setSender((b: Uint8Array) => !u.cut && u.toBoard.push({ at: ms + WAY, b }));
    B.add(u.link);
    u.sim.start();
    u.link.setConnected(true);
  }
  const event = {
    ...W.event('now'),
    state: 'running',
    stages: W.STAGES.map((s: Any) => ({ ...s, lightsBy: s.stage === 4 ? 'none' : 'board', ...(o.stage?.[s.stage] || {}) }))
  };
  const rulebook = { run: { practice: { mode: 'none' }, autoAcceptSec: 0, ...o.run }, timing: { ...o.timing } };
  const hall = H.create({ event, rulebook, nowUs: 0, wall: start, context: 'practice' });
  const J = Boards.connect(B, hall, {
    now,
    onOutput: (r: Any) => notices.push(...r.notices),
    onRefused: (c: Any, why: string) => refused.push([c.cmd, c.stage, why])
  });
  const T = {
    B,
    J,
    hall,
    boards,
    hints,
    refused,
    notices,
    us: () => Math.round(ms * 1000),
    freeze: (on: boolean) => (frozen = on),
    wait(sec: number) {
      for (const end = ms + sec * 1000; ms < end - 1e-6;) {
        ms = Math.min(end, ms + 1);
        for (const u of boards) {
          while (u.toBoard.length && u.toBoard[0].at <= ms) u.sim.write(u.toBoard.shift().b);
          u.sim.tick();
          while (!frozen && u.toApp.length && u.toApp[0].at <= ms) u.link.feed(u.toApp.shift().b);
        }
        // (the app looks every 10 ms)
        if (!frozen && Math.round(ms) % 10 === 0) J.tick();
      }
    },
    press(stage: number, name: string, args: object = {}, by = 'Desk') {
      const r = J.command(stage, name, args, { nowUs: T.us(), wall: start + ms, by });
      assert.equal(r.error, undefined, `stage ${stage} ${name}: ${r.error}`);
      return r;
    },
    call(stage: number, no: number) {
      T.press(stage, 'call', { entryId: 'e' + no });
      T.press(stage, 'arm');
      T.wait(0.1);
    },
    sim: (stage: number) => (stage === 5 ? boards[1] : boards[0]).sim,
    slot: (stage: number) => T.sim(stage).slot(stage === 5 ? 1 : stage),
    // passes: [role, seconds after the go (or from now)]
    drive(stage: number, passes: [string, number][], fromGo = true) {
      const f = 1 + ((stage === 5 ? -1 : 1) * (o.ppm || 0)) / 1e6; // (real seconds in the board's own)
      T.sim(stage).drive(
        stage === 5 ? 1 : stage,
        passes.map(([role, s]) => ({ role, ms: s * 1000 * f })),
        { fromGo }
      );
    },
    state: (stage: number) => hall.desk(stage).data.state,
    attempt: (stage: number, no: number) =>
      hall
        .runs()
        .find((r: Any) => r.runId === `e${no}@${stage}`)
        ?.attempts.at(-1),
    time: (stage: number, no: number) => hall.results().find((r: Any) => r.runId === `e${no}@${stage}`)?.measuredUs,
    // nothing was refused on either side
    clean(allow: RegExp = /$^/) {
      assert.deepEqual(refused, []);
      assert.deepEqual(
        hints.filter(h => h.kind === 'refused' && !allow.test(h.text)),
        []
      );
      for (const u of boards)
        assert.deepEqual(
          u.link.lastLines.filter((l: Any) => l.out && l.text.length > 62),
          []
        );
    }
  };
  T.wait(0.5);
  return T;
}
const P2P: [string, number][] = [
  ['start', 0.214],
  ['split1', 8.42],
  ['split2', 17.95],
  ['finish', 26.31]
];

test('a climb: practice first, then the countdown on the board, the run, and the next car', () => {
  const t = rig({ run: { practice: { mode: 'laps', laps: 2 } } });
  t.press(2, 'call', { entryId: 'e7' });
  t.press(2, 'practice');
  t.wait(0.1);
  assert.equal(t.slot(2).outputs.power, true);
  t.drive(
    2,
    [
      ['start', 1],
      ['split1', 9],
      ['split2', 19],
      ['finish', 27],
      ['start', 40],
      ['split1', 48],
      ['split2', 58],
      ['finish', 66.5]
    ],
    false
  );
  t.wait(67);
  assert.equal(t.state(2), 'Ready', 'two practice runs, then ready by itself');
  const practice = t.hall.runs()[0].attempts[0];
  assert.equal(practice.kind, 'practice');
  t.wait(0.1);
  assert.deepEqual([t.slot(2).state, t.slot(2).outputs.power], ['a', false]);
  t.press(2, 'start');
  t.wait(0.5);
  assert.deepEqual([t.slot(2).state, t.slot(2).lights, t.slot(2).outputs.power], ['c', '1', true]);
  t.drive(2, P2P);
  t.wait(6);
  assert.deepEqual([t.state(2), t.slot(2).lights], ['Running', 'G']);
  const a = t.attempt(2, 7);
  near(a.greenUs, a.countdownUs + (4 * 1000 + a.schedule.delayMs) * 1000, 5000, 'the green on the schedule of the engine');
  t.wait(26);
  assert.equal(t.state(2), 'Finished');
  near(t.time(2, 7), 26.31 * SEC, 5, 'the stage time');
  near(t.attempt(2, 7).timing.reactionUs, 214000, 5);
  assert.deepEqual(
    t.attempt(2, 7).timing.splits.map((s: Any) => Math.round(s.cumUs / 1000)),
    [8420, 17950]
  );
  t.wait(0.1);
  assert.deepEqual([t.slot(2).state, t.slot(2).outputs.power], ['f', false]);
  t.press(2, 'accept');
  t.wait(0.1);
  assert.equal(t.slot(2).lights, '0', 'the green of the last run is out');
  t.call(2, 8);
  assert.deepEqual([t.state(2), t.slot(2).state], ['Ready', 'a']);
  t.clean();
});

test('a jump start: the board stops the countdown, the restart runs, a second jump goes on with +5 s', () => {
  const t = rig();
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [['start', -0.13]]);
  t.wait(7);
  assert.equal(t.state(2), 'JumpStart');
  assert.deepEqual([t.slot(2).state, t.slot(2).lights, t.slot(2).outputs.power], ['j', 'S', false]);
  assert.equal(t.notices.filter(n => n.kind === 'jumpStart').length, 1, 'the crossing and the board told of one jump');
  t.press(2, 'restartJump');
  t.wait(0.1);
  assert.equal(t.slot(2).state, 'c');
  t.drive(2, [
    ['start', -0.05],
    ['split1', 8.42],
    ['split2', 17.95],
    ['finish', 26.31]
  ]);
  t.wait(33);
  assert.equal(t.state(2), 'Finished');
  const r = t.hall.results().find((x: Any) => x.runId === 'e7@2');
  near(r.measuredUs, 26.31 * SEC, 5);
  assert.equal(r.stageUs - r.measuredUs, 5 * SEC);
  t.clean();
});

test('the tolerance of the rulebook: the engine judges the jump, and stops the board', () => {
  const t = rig({ run: { jump: { mode: 'restart', restarts: 1, penaltySec: 5, toleranceMs: 100 } } });
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [
    ['start', -0.05],
    ['split1', 8],
    ['split2', 17],
    ['finish', 26]
  ]);
  t.wait(33);
  assert.equal(t.state(2), 'Finished', '0.05 s early is no jump here');
  t.press(2, 'accept');
  t.call(2, 8);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [['start', -0.3]]);
  t.wait(7);
  assert.equal(t.state(2), 'JumpStart');
  assert.deepEqual([t.slot(2).state, t.slot(2).outputs.power, t.slot(2).outputs.green], ['x', false, false]);
  t.clean();
});

test('a jump that has to start again, in a rulebook that leaves the power on: it never goes off, and the lights still stop', () => {
  // (toleranceMs: the engine judges the jump instead of the board)
  for (const mode of ['always', 'countdown', 'green'])
    for (const [early, toleranceMs] of [
      [0.13, 0],
      [0.002, 0],
      [0.3, 100]
    ]) {
      const t = rig({
          run: { jump: { mode: 'restart', restarts: 1, penaltySec: 5, toleranceMs }, power: { mode, cutAt: 'maxOnly', cutOnJump: false, boardMaxCut: true } } // prettier-ignore
        }),
        what = `${mode}, ${early} s early`,
        on = mode !== 'green';
      t.call(2, 7);
      t.press(2, 'start');
      t.wait(0.1);
      t.drive(2, [['start', -early]]);
      let off = 0;
      for (let i = 0; i < 70; i++) {
        t.wait(0.1);
        if (!t.slot(2).outputs.power) off++;
      }
      assert.equal(t.state(2), 'JumpStart', what);
      assert.deepEqual([t.slot(2).state, t.slot(2).lights, t.slot(2).outputs.power], ['f', 'S', on], what);
      if (on) assert.equal(off, 0, what);
      t.press(2, 'restartJump');
      t.wait(0.1);
      assert.deepEqual([t.slot(2).state, t.slot(2).outputs.power], ['c', on], what);
      t.drive(2, P2P);
      t.wait(33);
      near(t.time(2, 7), 26.31 * SEC, 5, what);
      t.clean();
    }
});

test('a jump with the power left on by the rulebook: the board has it on again for the restart', () => {
  const t = rig({ run: { power: { mode: 'always', cutAt: 'maxOnly', cutOnJump: false, boardMaxCut: true } } });
  t.call(2, 7);
  assert.equal(t.slot(2).outputs.power, true);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [['start', -0.13]]);
  t.wait(7);
  assert.equal(t.state(2), 'JumpStart');
  t.press(2, 'restartJump');
  t.wait(0.1);
  assert.equal(t.slot(2).outputs.power, true);
  t.drive(2, P2P);
  t.wait(33);
  assert.equal(t.state(2), 'Finished');
  assert.equal(t.slot(2).outputs.power, true, 'only max time cuts');
  t.clean();
});

test('flying on the crossover while the ESP32 runs a standing start: each its own time', () => {
  const t = rig({ stage: { 3: { overrides: { run: { startType: 'flying' } } } } });
  t.call(3, 7);
  t.call(5, 9);
  assert.equal(t.slot(3).outputs.power, true, 'the car comes round');
  t.press(5, 'start');
  t.wait(0.1);
  t.drive(
    3,
    [
      ['lap1', 1],
      ['lap2', 6],
      ['lap1', 11.2],
      ['lap2', 16.1],
      ['lap1', 21.4]
    ],
    false
  );
  t.drive(5, [
    ['start', 0.2],
    ['split1', 7],
    ['finish', 15.123]
  ]);
  t.wait(25);
  assert.deepEqual([t.state(3), t.state(5)], ['Finished', 'Finished']);
  near(t.time(3, 7), 20.4 * SEC, 5);
  near(t.time(5, 9), 15.123 * SEC, 5);
  assert.deepEqual(
    t.attempt(3, 7).raw.map((c: Any) => [c.lane, c.source]),
    [1, 2, 1, 2, 1].map(l => [l, 'board:A'])
  );
  assert.equal(t.attempt(5, 9).raw[0].source, 'board:B');
  t.wait(0.1);
  assert.deepEqual([t.slot(3).state, t.slot(5).state], ['f', 'f'], 'the boards saw the finish too');
  t.clean();
});

test('a lap loop: standing behind the line, and past it; on power; by hand', () => {
  for (const [run, passes, start, sec] of [
    [{}, [0.3, 10, 19, 28.5], 'start', 28.5],
    [{ standingLine: 'past' }, [10, 19, 28.5], 'start', 28.5],
    [{ standingClockFrom: 'departure' }, [0.3, 10, 19, 28.5], 'start', 28.2]
  ] as [object, number[], string, number][]) {
    const t = rig({ run });
    t.call(1, 7);
    t.press(1, start);
    t.wait(0.1);
    t.drive(
      1,
      passes.map(p => ['lap1', p])
    );
    t.wait(36);
    assert.equal(t.state(1), 'Finished', JSON.stringify(run));
    near(t.time(1, 7), sec * SEC, 5);
    t.wait(0.1);
    assert.equal(t.slot(1).state, 'f', 'the board counted the same laps');
    t.clean();
  }
  for (const startType of ['power', 'manual']) {
    const t = rig({ run: { startType } });
    t.call(1, 7);
    assert.equal(t.slot(1).outputs.power, false);
    const at = t.us();
    t.press(1, 'start');
    t.wait(0.01);
    assert.equal(t.slot(1).outputs.power, true);
    t.drive(
      1,
      (startType === 'power' ? [0.4] : []).concat([10, 20, 30]).map(p => ['lap1', p]),
      false
    );
    t.wait(31);
    assert.equal(t.state(1), 'Finished', startType);
    // (on power the clock starts when the relay pulls in, by hand at the button)
    const a = t.attempt(1, 7);
    // (a board time on the app's clock is late by the shortest way of a message, here 2 ms: against the app's own moments that shows)
    if (startType === 'power') near(a.powerUs, at + 2 * WAY * 1000, 1000);
    near(t.time(1, 7), 30.01 * SEC - (startType === 'power' ? WAY * 1000 : -WAY * 1000), 1000);
    t.wait(0.1);
    assert.equal(t.slot(1).state, 'f');
    t.clean();
  }
});

test('max time: the engine and the board agree, whoever is first', () => {
  const t = rig({ run: { maxTimeSec: 10, maxWarnBeforeSec: 2 } });
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [['start', 0.2]]);
  t.wait(16.5);
  assert.equal(t.state(2), 'MaxTime');
  assert.equal(t.attempt(2, 7).cut.by, 'timer');
  assert.equal(t.time(2, 7), 10 * SEC);
  assert.equal(t.slot(2).outputs.power, false);
  const told = t.hall.desk(2).data.log.filter((l: Any) => l.kind === 'maxCut' && l.source === 'board:A');
  assert.equal(told.length, 1, 'the cut of the board is only noted');
  near(told[0].tUs, t.attempt(2, 7).greenUs + 10.2 * SEC, 5);
  t.press(2, 'accept');
  t.wait(0.1);
  assert.equal(t.slot(2).lights, '0');

  // the computer hangs for a second around the max time: the board cuts by itself
  t.call(2, 8);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [['start', 0.2]]);
  while (t.state(2) !== 'Running') t.wait(0.1);
  t.wait(9.4);
  t.freeze(true);
  while (t.us() < t.attempt(2, 8).greenUs + 10.19 * SEC) t.wait(0.002);
  assert.equal(t.slot(2).outputs.power, true);
  t.wait(0.02);
  assert.equal(t.slot(2).outputs.power, false);
  t.wait(0.5);
  t.freeze(false);
  t.wait(0.1);
  assert.equal(t.state(2), 'MaxTime');
  assert.equal(t.attempt(2, 8).cut.by, 'board');
  assert.equal(t.time(2, 8), 10 * SEC);
  t.clean();
});

test('a finish on the last moment of the max time counts, also when the message is late', () => {
  const t = rig({ run: { maxTimeSec: 10 } });
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(0.1);
  t.drive(2, [
    ['start', 0.2],
    ['split1', 3],
    ['split2', 6],
    ['finish', 9.999]
  ]);
  t.wait(17);
  assert.equal(t.state(2), 'Finished');
  near(t.time(2, 7), 9.999 * SEC, 5);
  assert.ok(!t.hall.desk(2).data.log.some((l: Any) => l.kind === 'maxCut'), 'the board saw the finish and cuts nothing');
  t.clean();
});

test('a lap line with double pulses: the board does not take them for laps, and its own cut at max time stays', () => {
  for (const startType of ['standing', 'flying']) {
    const t = rig({ run: { maxTimeSec: 30, startType } });
    t.call(1, 7);
    if (startType === 'standing') t.press(1, 'start');
    t.wait(0.1);
    // (three laps to go; every pass gives a second pulse, 40 ms later: the board's own blackout is 20 ms)
    const passes = [0.3, 0.34, 8, 8.04, 16, 16.04].map((s): [string, number] => ['lap1', s]);
    t.drive(1, passes, startType === 'standing');
    t.wait(startType === 'standing' ? 23 : 17);
    assert.deepEqual([t.state(1), t.slot(1).state], ['Running', 'r'], startType);
    t.wait(16);
    assert.equal(t.state(1), 'MaxTime', startType);
    assert.equal(t.slot(1).outputs.power, false, startType);
    assert.ok(
      t.hall.desk(1).data.log.some((l: Any) => l.kind === 'maxCut'),
      startType + ': the board cut as well'
    );
    t.clean();
  }
});

test('no cut by the board when the rulebook says so, and none after a stop by hand', () => {
  const t = rig({ run: { maxTimeSec: 10, power: { mode: 'countdown', cutAt: 'maxOnly', cutOnJump: true, boardMaxCut: true } } });
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(6.5);
  t.press(2, 'stop');
  t.wait(0.1);
  assert.equal(t.slot(2).state, 'f', 'the board heard that the run is over');
  assert.equal(t.slot(2).outputs.power, true);
  t.wait(12);
  assert.deepEqual([t.slot(2).outputs.power, t.slot(2).state], [true, 'f']);
  t.clean();

  const n = rig({ run: { maxTimeSec: 10, power: { mode: 'countdown', cutAt: 'finishAndMax', cutOnJump: true, boardMaxCut: false } } });
  n.call(2, 7);
  n.press(2, 'start');
  n.wait(17);
  assert.equal(n.state(2), 'MaxTime');
  assert.ok(!n.hall.desk(2).data.log.some((l: Any) => l.kind === 'maxCut'));
  n.clean();
});

test('a marshal stop: held and going on, a re-run after it, and a rulebook that ignores the button', () => {
  const t = rig();
  const running = (no: number) => {
    t.call(2, no);
    t.press(2, 'start');
    t.wait(0.1);
    t.drive(2, P2P);
    t.wait(12);
    assert.equal(t.state(2), 'Running');
  };
  const push = () => {
    t.sim(2).marshal(2, true);
    t.wait(0.1);
    t.sim(2).marshal(2, false);
    t.wait(0.1);
  };
  running(7);
  push();
  assert.equal(t.hall.desk(2).data.held, true);
  assert.deepEqual([t.slot(2).outputs.power, t.slot(2).lights, t.slot(2).outputs.power], [false, 'S', false]);
  assert.equal(t.slot(3).lights, '0', 'only its own stage');
  t.press(2, 'continueRun');
  t.wait(0.1);
  assert.deepEqual([t.slot(2).outputs.power, t.slot(2).lights], [true, 'G']);
  t.wait(20);
  assert.equal(t.state(2), 'Finished');
  near(t.time(2, 7), 26.31 * SEC, 5, 'the clock never stopped');
  t.press(2, 'accept');
  t.wait(5);

  running(8);
  push();
  t.press(2, 'rerun', { reason: 'Barrier on the track' });
  t.wait(20);
  t.press(2, 'call');
  t.press(2, 'arm');
  t.wait(0.1);
  assert.deepEqual([t.slot(2).state, t.slot(2).lights, t.slot(2).outputs.power], ['a', '0', false]);
  t.press(2, 'start');
  t.wait(0.1);
  assert.deepEqual([t.slot(2).state, t.slot(2).outputs.power], ['c', true]);
  t.clean();

  const i = rig({ run: { marshalButton: 'ignore' } });
  i.call(2, 7);
  i.press(2, 'start');
  i.wait(6.5);
  i.sim(2).marshal(2, true);
  i.wait(0.1);
  assert.deepEqual([i.state(2), i.slot(2).outputs.power, i.slot(2).lights], ['Running', true, 'G']);
  i.clean();
});

test('a marshal press in practice stays a stop until somebody gives the power back', () => {
  const t = rig({ run: { practice: { mode: 'laps', laps: 2 } } });
  t.press(1, 'call', { entryId: 'e7' });
  t.press(1, 'practice');
  t.wait(0.1);
  t.sim(1).marshal(1, true);
  t.wait(0.5);
  t.sim(1).marshal(1, false);
  t.wait(2);
  assert.equal(t.slot(1).outputs.power, false);
  assert.ok(t.hints.some(h => h.kind === 'marshalStop' && h.stage === 1));
  assert.equal(t.B.restorePower(1).ok, true);
  t.wait(0.1);
  assert.equal(t.slot(1).outputs.power, true);
  t.clean();
});

test('a marshal press during the start lights: no board and no rulebook leaves the desk waiting for a green', () => {
  for (const marshalButton of ['askDirector', 'maxTime', 'ignore'])
    for (const mb of ['cut', 'rep'] as const) {
      const t = rig({ run: { marshalButton }, mb }),
        what = `${marshalButton}, ${mb}`;
      t.call(2, 7);
      t.press(2, 'start');
      t.wait(2);
      t.sim(2).marshal(2, true);
      t.wait(0.1);
      t.sim(2).marshal(2, false);
      t.wait(0.1);
      if (marshalButton === 'ignore' && mb === 'rep') {
        assert.equal(t.state(2), 'Countdown', what + ': nothing stopped it');
        t.wait(6);
        assert.equal(t.state(2), 'Running', what);
        continue;
      }
      assert.deepEqual([t.state(2), t.slot(2).state, t.slot(2).outputs.power], ['Ready', 'a', false], what);
      assert.deepEqual(t.notices.filter(n => n.kind === 'marshalStop').map(n => n.stopped), ['start'], what); // prettier-ignore
      t.wait(20);
      assert.ok(!t.notices.some(n => n.kind === 'noGreen'), what);
      t.press(2, 'start');
      t.wait(6.5);
      assert.deepEqual([t.state(2), t.slot(2).outputs.power], ['Running', true], what);
      t.clean();
    }
});

test('a marshal press in practice on a board that only reports it, and in a rulebook that lets it pass', () => {
  const run = { practice: { mode: 'laps', laps: 9 } };
  const practice = (o: object) => {
    const t = rig(o);
    t.press(1, 'call', { entryId: 'e7' });
    t.press(1, 'practice');
    t.wait(0.1);
    t.sim(1).marshal(1, true);
    t.wait(0.3);
    t.sim(1).marshal(1, false);
    t.wait(0.5);
    return t;
  };
  const t = practice({ run, mb: 'rep' });
  assert.equal(t.slot(1).outputs.power, false);
  assert.deepEqual(t.notices.filter(n => n.kind === 'marshalStop').map(n => n.stopped), ['practice']); // prettier-ignore
  assert.equal(t.B.restorePower(1).ok, true);
  t.wait(0.1);
  assert.deepEqual([t.slot(1).outputs.power, t.hall.desk(1).data.powerLost], [true, undefined]);
  t.clean();
  for (const mb of ['cut', 'rep'] as const) {
    const i = practice({ run: { ...run, marshalButton: 'ignore' }, mb });
    assert.equal(i.slot(1).outputs.power, true, mb);
    i.clean();
  }
});

test('the port is lost during a run: the board times on, and the run keeps its time', () => {
  for (const gone of [1, 6]) {
    const t = rig(),
      u = t.boards[1];
    t.call(5, 9);
    t.press(5, 'start');
    t.wait(0.1);
    t.drive(5, [
      ['start', 0.2],
      ['split1', 5],
      ['finish', 9.5]
    ]);
    while (t.state(5) !== 'Running') t.wait(0.1);
    t.wait(gone === 1 ? 9 : 4.5);
    u.cut = true;
    u.toApp.length = u.toBoard.length = 0;
    u.link.setConnected(false);
    t.wait(gone);
    // (longer than its safe time: no power, but it goes on timing)
    assert.equal(t.slot(5).lights, gone === 6 ? 'S' : t.slot(5).lights);
    assert.equal(t.state(5), 'Running');
    u.cut = false;
    u.link.setConnected(true);
    t.wait(1.5);
    assert.equal(t.state(5), 'Finished', `gone for ${gone} s`);
    near(t.time(5, 9), 9.5 * SEC, 5);
    assert.deepEqual(t.attempt(5, 9).timing.flags, []);
    assert.equal(t.slot(5).outputs.power, false);
    assert.ok(!t.hints.some(h => ['restart', 'runLost', 'checkRun'].includes(h.kind)));
    // and the next car runs as if nothing happened
    t.press(5, 'accept');
    t.call(5, 10);
    t.press(5, 'start');
    t.wait(0.5);
    assert.deepEqual([t.slot(5).state, t.slot(5).outputs.power], ['c', true]);
    t.clean();
  }
});

test('an Arduino restarts when its port opens: the run on it is told as lost, the other stages go on', () => {
  const t = rig(),
    u = t.boards[0];
  t.call(2, 7);
  t.call(5, 9);
  t.press(2, 'start');
  t.press(5, 'start');
  t.wait(0.1);
  t.drive(5, [
    ['start', 0.2],
    ['split1', 5],
    ['finish', 12]
  ]);
  t.wait(8);
  u.cut = true;
  u.toApp.length = u.toBoard.length = 0;
  u.link.setConnected(false);
  t.wait(1);
  u.cut = false;
  u.sim.start();
  u.link.setConnected(true);
  t.wait(1);
  assert.deepEqual(
    t.hints.filter(h => h.kind === 'runLost').map(h => h.stage),
    [2]
  );
  assert.equal(t.state(2), 'Running', 'what happens to the run is for the Director');
  t.sim(2).beam(2, 'finish', true);
  t.wait(0.1);
  assert.equal(t.attempt(2, 7).raw.length, 1, 'the first event of the new boot is not taken for an old one');
  t.wait(10);
  assert.equal(t.state(5), 'Finished');
  near(t.time(5, 9), 12 * SEC, 5);
  t.clean();
});

test('clocks 0.3 % off, one fast and one slow: the same stage times, and the cut at the same real moment', () => {
  const t = rig({ ppm: 3000, run: { maxTimeSec: 60 } });
  t.wait(130);
  for (const [stage, no] of [
    [2, 7],
    [5, 9]
  ]) {
    t.call(stage, no);
    t.press(stage, 'start');
    t.wait(0.1);
    t.drive(
      stage,
      stage === 2
        ? [
            ['start', 0.2],
            ['split1', 12],
            ['split2', 30],
            ['finish', 55]
          ]
        : [
            ['start', 0.2],
            ['split1', 20],
            ['finish', 55]
          ]
    );
    t.wait(62);
    assert.equal(t.state(stage), 'Finished');
    near(t.time(stage, no), 55 * SEC, 1000, `stage ${stage}`);
    t.press(stage, 'accept');
    // and one that never comes back
    t.call(stage, no + 1);
    t.press(stage, 'start');
    t.wait(67.5);
    assert.equal(t.state(stage), 'MaxTime');
    const cut = t.hall.desk(stage).data.log.find((l: Any) => l.kind === 'maxCut' && /^board/.test(l.source));
    near(cut.tUs, t.attempt(stage, no + 1).greenUs + 60.2 * SEC, 3000);
    t.press(stage, 'accept');
  }
  t.clean();
});

test('more reds than the board has: five lamps, and the green at the moment of the engine', () => {
  for (const reds of [0, 3, 8]) {
    const t = rig({ run: { lights: { reds, intervalMs: 500, randomDelayMs: [700, 700] } } });
    t.call(2, 7);
    t.press(2, 'start');
    t.wait(0.1);
    t.drive(2, P2P);
    t.wait(Math.max(0, reds - 1) * 0.5 + 0.3);
    assert.equal(t.slot(2).lights, String(Math.min(5, reds)));
    t.wait(1);
    const a = t.attempt(2, 7);
    near(a.greenUs, a.countdownUs + (Math.max(0, reds - 1) * 500 + 700) * 1000, 5000);
    t.wait(27);
    assert.equal(t.state(2), 'Finished');
    near(t.time(2, 7), 26.31 * SEC, 5);
    t.clean();
  }
});

test('software lights on a stage of the board: the app lights the lamps, the board times', () => {
  const t = rig({ stage: { 2: { lightsBy: 'software' } }, run: { maxTimeSec: 15 } });
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(2.5);
  assert.equal(t.slot(2).lights, '3');
  while (t.state(2) !== 'Running') t.wait(0.01);
  t.wait(0.02);
  assert.equal(t.slot(2).lights, 'G');
  const go = t.attempt(2, 7).greenUs;
  t.drive(
    2,
    [
      ['start', 0.2],
      ['split1', 5],
      ['split2', 8],
      ['finish', 11]
    ],
    false
  );
  const from = t.us();
  t.wait(12);
  assert.equal(t.state(2), 'Finished');
  near(t.time(2, 7), 11 * SEC + from - go + WAY * 1000, 1000);
  t.clean();
});

test('hall stop: every board stage without power, and an aborted countdown can start again', () => {
  const t = rig();
  t.call(1, 7);
  t.call(5, 9);
  t.press(1, 'start');
  t.wait(1.5);
  t.J.apply(t.hall.hallStop({ nowUs: t.us(), wall: W.at('20:01'), by: 'Director' }));
  t.wait(0.1);
  for (const s of [1, 2, 3, 5]) assert.equal(t.slot(s).outputs.power, false, 'stage ' + s);
  assert.deepEqual([t.state(1), t.slot(1).state, t.slot(1).lights], ['Ready', 'a', '0']);
  t.press(1, 'start');
  t.wait(0.1);
  assert.equal(t.slot(1).state, 'c');
  t.clean();
});

// ---- a restart: the run on the board ends with the one on the desk ----
const RESTART = { restartsAllowed: 1, maxTimeSec: 20 };
test('a restart of a standing start: from the run, a run the Director ended, and a max time only the engine knows', () => {
  for (const how of ['Running', 'DNF', 'MaxTime'] as const) {
    const t = rig({
      run: { ...RESTART, power: { mode: 'countdown', cutAt: 'finishAndMax', cutOnJump: true, boardMaxCut: how !== 'MaxTime' } }
    });
    t.call(2, 7);
    t.press(2, 'start');
    t.wait(0.1);
    t.drive(2, [['start', 0.2]]);
    while (t.state(2) !== 'Running') t.wait(0.1);
    t.wait(how === 'MaxTime' ? 21 : 10);
    if (how === 'DNF') t.press(2, 'dnf', { reason: 'Off the road' }, 'Director');
    assert.equal(t.state(2), how);
    t.press(2, 'restart', { reason: 'Barrier on the track' }, 'Director');
    t.wait(0.1);
    assert.deepEqual([t.state(2), t.slot(2).state, t.slot(2).outputs.power, t.slot(2).lights], ['Ready', 'a', false, '0'], how);
    t.press(2, 'start');
    t.wait(0.5);
    assert.deepEqual([t.slot(2).state, t.slot(2).lights, t.slot(2).outputs.power], ['c', '1', true], how);
    t.drive(2, [['start', 0.2], ['split1', 6], ['split2', 12], ['finish', 19.5]]); // prettier-ignore
    t.wait(27);
    assert.equal(t.state(2), 'Finished', how);
    near(t.time(2, 7), 19.5 * SEC, 5, how);
    t.clean();
  }
});
test('a restart of a flying start: the new run has its whole max time, and the car comes round under power', () => {
  const t = rig({ run: { ...RESTART, startType: 'flying' } });
  t.call(1, 7);
  t.drive(1, [['lap1', 1]], false);
  t.wait(17);
  assert.deepEqual([t.state(1), t.slot(1).state], ['Running', 'r']);
  t.press(1, 'restart', { reason: 'Barrier on the track' }, 'Director');
  t.wait(0.1);
  assert.deepEqual([t.slot(1).state, t.slot(1).outputs.power], ['a', true]);
  t.drive(1, [['lap1', 2], ['lap1', 8], ['lap1', 14], ['lap1', 21]], false); // prettier-ignore
  t.wait(22);
  assert.equal(t.state(1), 'Finished');
  near(t.time(1, 7), 19 * SEC, 5);
  // (and the car that does not come back is cut by the board after the whole max time)
  t.press(1, 'accept');
  t.call(1, 8);
  t.drive(1, [['lap1', 1]], false);
  t.wait(10);
  t.press(1, 'restart', { reason: 'Barrier on the track' }, 'Director');
  t.drive(1, [['lap1', 2]], false);
  t.wait(23);
  assert.equal(t.state(1), 'MaxTime');
  assert.equal(t.time(1, 8), 20 * SEC);
  const told = t.hall.desk(1).data.log.filter((l: Any) => l.kind === 'maxCut' && l.source === 'board:A');
  near(told.at(-1).tUs, t.attempt(1, 8).timing.startUs + 20.2 * SEC, 5);
  t.clean();
});

test('the power always on: a track that lost it has it again for the next car, whoever took it away', () => {
  const run = { power: { mode: 'always', cutAt: 'maxOnly', cutOnJump: true, boardMaxCut: true } };
  const goes = (t: ReturnType<typeof rig>, what: string) => {
    t.press(2, 'start');
    t.wait(0.1);
    t.drive(2, P2P);
    while (t.state(2) !== 'Running') t.wait(0.1);
    assert.equal(t.slot(2).outputs.power, true, what);
    t.wait(27);
    assert.equal(t.state(2), 'Finished', what);
    t.press(2, 'accept');
    t.wait(0.1);
  };
  const t = rig({ run });
  t.call(2, 7);
  goes(t, 'the first car');
  assert.equal(t.slot(2).outputs.power, true, 'always');
  // "Power off" between two cars
  const ctx = { nowUs: t.us(), wall: W.at('20:02'), by: 'Desk' };
  t.J.apply(t.hall.powerOff(2, undefined, ctx));
  t.wait(0.1);
  assert.deepEqual([t.slot(2).outputs.power, t.hall.desk(2).data.power], [false, false]);
  t.call(2, 8);
  assert.equal(t.slot(2).outputs.power, true);
  goes(t, 'after Power off');
  // the page stands still while the car is ready: the board goes to its safe state
  t.call(2, 9);
  t.freeze(true);
  t.wait(3);
  assert.equal(t.slot(2).outputs.power, false);
  t.freeze(false);
  t.wait(0.5);
  assert.equal(t.slot(2).outputs.power, false, 'not by itself');
  assert.equal(t.hall.view(t.us()).desks.find((d: Any) => d.stage === 2).power, false, 'and the desk says so');
  goes(t, 'after the safe state');
  // the board restarts between two cars
  t.sim(2).start();
  t.wait(1);
  assert.equal(t.slot(2).outputs.power, false);
  t.call(2, 10);
  goes(t, 'after a restart of the board');
  t.clean();
});

// ---- a page that stands still ----
test('the page stands still for 7 s around the finish: the same time, every crossing once, and no word of a restart', () => {
  for (const [from, still] of [
    [9, 7],
    [9.13, 6.5],
    [11.9, 7],
    [9.4, 20]
  ]) {
    // prettier-ignore
    const t = rig();
    t.call(2, 7);
    t.press(2, 'start');
    t.wait(0.1);
    t.drive(2, [['start', 0.2], ['split1', 5], ['split2', 9], ['finish', 14]]); // prettier-ignore
    while (t.state(2) !== 'Running') t.wait(0.01);
    t.wait(from);
    t.freeze(true);
    t.wait(still);
    t.freeze(false);
    t.wait(3);
    assert.equal(t.state(2), 'Finished', `${still} s`);
    near(t.time(2, 7), 14 * SEC, 5, `${from} s, for ${still} s`);
    assert.equal(t.attempt(2, 7).raw.length, 4);
    assert.equal(t.boards[0].link.boot, 1);
    assert.ok(!t.hints.some(h => ['restart', 'runLost'].includes(h.kind)));
    t.wait(8);
    assert.equal(t.boards[0].link.boot, 1, 'nor later');
    t.clean();
  }
});
test('a board that really restarts while the page stands still is found', () => {
  const t = rig();
  t.call(2, 7);
  t.press(2, 'start');
  t.wait(9);
  t.freeze(true);
  t.wait(3);
  t.sim(2).start();
  t.wait(5);
  t.freeze(false);
  t.wait(1);
  assert.deepEqual(t.hints.filter(h => h.kind === 'runLost').map(h => h.stage), [2]); // prettier-ignore
  assert.equal(t.boards[0].link.boot, 2);
  t.sim(2).beam(2, 'finish', true);
  const at = t.us();
  t.wait(0.1);
  near(t.attempt(2, 7).raw.at(-1).tUs, at, 5000, 'on the clock of the new start');
});
test('a car that is put on the line in the moment before Start is no jump', () => {
  const t = rig();
  t.call(2, 7);
  t.sim(2).beam(2, 'start', true);
  t.press(2, 'start'); // (the board has seen the car, the app has not heard of it yet)
  t.wait(0.5);
  t.sim(2).beam(2, 'start', false);
  assert.equal(t.state(2), 'Countdown');
  t.drive(2, P2P);
  t.wait(33);
  assert.equal(t.state(2), 'Finished');
  near(t.time(2, 7), 26.31 * SEC, 5);
});

// ---- two cars at once, a slot for each lane ----
test('two cars at once: a restart in one lane, the cable out in the middle, and each car keeps its own time', () => {
  const t = rig({ twin: true, run: { ...RESTART, maxTimeSec: 30 }, stage: { 3: { crossoverMode: 'parallel' } } }),
    b = t.boards[0],
    desk = (lane: number) => t.hall.desk(3, lane).data,
    press = (lane: number, name: string, args: object = {}, by = 'Desk') => t.press(3, name, { lane, ...args }, by),
    laps = (slot: number, at: number[], fromGo = true) => b.sim.drive(slot, at.map(s => ({ role: 'lap1', ms: s * 1000 })), { fromGo }); // prettier-ignore
  for (const lane of [1, 2]) {
    press(lane, 'call', { entryId: lane === 1 ? 'e7' : 'e8' });
    press(lane, 'arm');
  }
  t.wait(0.1);
  press(1, 'start');
  t.wait(0.7);
  press(2, 'start');
  t.wait(0.1);
  const n = t.hall.cfgOf(3).stage.laps;
  laps(
    2,
    Array.from({ length: n + 1 }, (_, i) => 0.3 + i * 5)
  );
  while (desk(1).state !== 'Running' || desk(2).state !== 'Running') t.wait(0.1);
  t.wait(2);
  press(1, 'restart', { reason: 'Barrier on the track' }, 'Director');
  t.wait(0.1);
  assert.deepEqual([b.sim.slot(1).state, b.sim.slot(2).state], ['a', 'r'], 'the other lane goes on');
  press(1, 'start');
  t.wait(0.1);
  laps(
    1,
    Array.from({ length: n + 1 }, (_, i) => 0.4 + i * 4)
  );
  t.wait(6.5);
  assert.equal(desk(1).state, 'Running');
  // (a port that closes without a restart of the board)
  b.cut = true;
  b.toApp.length = b.toBoard.length = 0;
  b.link.setConnected(false);
  t.wait(1); // (less than the safe time: the power stays on)
  b.cut = false;
  b.link.setConnected(true);
  t.wait(5 * n + 2);
  assert.deepEqual([desk(1).state, desk(2).state], ['Finished', 'Finished']);
  near(t.time(3, 7), (0.4 + n * 4) * SEC, 5, 'lane 1');
  near(t.time(3, 8), (0.3 + n * 5) * SEC, 5, 'lane 2');
  assert.ok(!t.hints.some(h => ['restart', 'runLost', 'checkRun'].includes(h.kind)));
  t.clean();
});

test('a crossover with a missed beam, and stages that start on power or by hand, on a restart', () => {
  for (const startType of ['power', 'manual']) {
    const t = rig({ run: { ...RESTART, maxTimeSec: 40, startType } });
    t.call(1, 7);
    t.press(1, 'start');
    t.wait(0.1);
    t.drive(1, [['lap1', 9]], false);
    t.wait(12);
    assert.equal(t.state(1), 'Running', startType);
    t.press(1, 'restart', { reason: 'Barrier on the track' }, 'Director');
    t.wait(0.1);
    assert.deepEqual([t.state(1), t.slot(1).state, t.slot(1).outputs.power], ['Ready', 'a', false], startType);
    t.press(1, 'start');
    t.drive(1, (startType === 'power' ? [0.4] : []).concat([10, 20, 30]).map(p => ['lap1', p]), false); // prettier-ignore
    t.wait(32);
    assert.equal(t.state(1), 'Finished', startType);
    near(t.time(1, 7), 30 * SEC, 5000, startType);
    t.clean();
  }
  const x = rig({ stage: { 3: { overrides: { run: { startType: 'flying' } } } } });
  x.call(3, 7);
  // (lap2 is missed the first time round)
  x.drive(3, [['lap1', 1], ['lap1', 11], ['lap2', 16], ['lap1', 21]], false); // prettier-ignore
  x.wait(25);
  assert.deepEqual([x.state(3), x.time(3, 7), x.attempt(3, 7).timing.flags], ['Finished', 20 * SEC, ['beamMiss']]);
  // (the desk stops the board, which waits for one more pass)
  assert.deepEqual([x.slot(3).state, x.slot(3).outputs.power], ['f', false]);
  x.clean();
});
