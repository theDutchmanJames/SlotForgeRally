// SlotForge Rally engine: what becomes of every raw crossing (renderer/rally/crossings.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const X = require('../renderer/rally/crossings.js'),
  S = require('../renderer/rally/stage.js');
interface Raw {
  role: string;
  tUs: number;
  source: string;
  lane?: number;
}
const G = 5000000;
const at = (role: string, sec: number, more: object = {}): Raw => ({ role, tUs: G + Math.round(sec * 1e6), source: 'board:A', ...more });
const key = (sec: number) => at('next', sec, { source: 'keyboard' });
const rc = (stage: object, overrides: object = {}) => S.runCfg(S.cfgFor({ ...stage, overrides }));
const LOOP = { type: 'lapLoop', laps: 3 },
  CLIMB = { type: 'pointToPoint', splits: 2 };
const verdicts = (raw: Raw[], c: unknown, begin: object = { goUs: G }) => X.walk(raw, c, begin).verdicts;

test('double pulse inside the blackout is debounced', () => {
  const w = X.walk([at('lap', 0.2), at('lap', 12), at('lap', 12.03), at('lap', 24)], rc(LOOP), { goUs: G });
  assert.deepEqual(w.verdicts, ['departure', 'lap', 'debounced', 'lap']);
  assert.equal(w.done, 2);
  // DATA: Twin Ridge lane 2 showed a double pulse 30 ms later
  const twin = rc({ type: 'crossover', laps: 2 });
  assert.deepEqual(verdicts([at('lap', 0.2, { lane: 1 }), at('lap', 12.96, { lane: 2 }), at('lap', 12.99, { lane: 2 })], twin), [
    'departure',
    'lap',
    'debounced'
  ]);
});

test('double pulse just outside the blackout counts', () => {
  const c = rc(LOOP, { timing: { blackoutMs: 500, minLapSec: 0 } });
  assert.deepEqual(verdicts([at('lap', 0.2), at('lap', 12), at('lap', 12.499999)], c), ['departure', 'lap', 'debounced']);
  assert.deepEqual(verdicts([at('lap', 0.2), at('lap', 12), at('lap', 12.5)], c), ['departure', 'lap', 'lap']);
});

test('ghost lap under minLapSec ignored and kept raw', () => {
  const raw = [at('lap', 0.2), at('lap', 12), at('lap', 13.5), at('lap', 24)];
  const w = X.walk(raw, rc(LOOP), { goUs: G });
  assert.deepEqual(w.verdicts, ['departure', 'lap', 'ghost', 'lap']);
  assert.equal(raw.length, 4);
  assert.equal(w.verdicts.length, 4, 'every raw crossing keeps a verdict');
  assert.equal(X.walk(raw, rc(LOOP, { timing: { minLapSec: 1 } }), { goUs: G }).done, 3);
});

test('keyboard crossing merged with a hardware crossing, either order', () => {
  const c = rc(LOOP);
  assert.deepEqual(verdicts([at('lap', 0.2), at('lap', 12), key(12.4)], c), ['departure', 'lap', 'merged']);
  assert.deepEqual(verdicts([at('lap', 0.2), key(11.7), at('lap', 12)], c), ['departure', 'merged', 'lap']);
  assert.deepEqual(verdicts([at('lap', 0.2), key(10.5), at('lap', 13)], c), ['departure', 'lap', 'lap'], 'too far apart: both count');
  // the key arrived first, but its press was later
  assert.deepEqual(verdicts([key(12.4), at('lap', 0.2), at('lap', 12)], c), ['merged', 'departure', 'lap']);
});

test('keyboard next role follows the stage', () => {
  const flying = rc(CLIMB, { run: { startType: 'flying' } });
  const raw: Raw[] = [],
    seen: string[] = [];
  for (const sec of [0, 8, 17, 26]) {
    seen.push(X.nextRole(raw, flying, { armUs: G - 1 }).role);
    raw.push(key(sec));
  }
  assert.deepEqual(seen, ['start', 'split1', 'split2', 'finish']);
  assert.deepEqual(verdicts(raw, flying, { armUs: G - 1 }), ['start', 'split', 'split', 'finish']);
  assert.equal(X.nextRole(raw, flying, { armUs: G - 1 }), null);
  // a crossover expects the other lane; splits that are not used are skipped
  assert.deepEqual(X.nextRole([at('lap', 0.2, { lane: 1 })], rc({ type: 'crossover', laps: 2 }), { goUs: G }), { role: 'lap', lane: 2 });
  assert.equal(X.nextRole([at('start', 0.2)], rc(CLIMB, { timing: { splits: 'none' } }), { goUs: G }).role, 'finish');
});

test('a keyboard crossing is never a departure and never a jump', () => {
  assert.deepEqual(verdicts([key(-0.5)], rc(LOOP)), ['beforeStart']);
  const w = X.walk([key(12)], rc(LOOP), { goUs: G });
  assert.deepEqual([w.verdicts[0], w.departureUs, w.done], ['lap', null, 1]);
});

// a car that left before the green and is put back: what its next crossing of the line is (ENGINE-SPEC §3.6)
test('free lap: rolled over the line at −39 s, away 1.05 s after the green: that is the start, and all laps are still to be driven', () => {
  const raw = [at('lap', -39), at('lap', 1.05), at('lap', 12), at('lap', 23), at('lap', 34)],
    w = X.walk(raw, rc(LOOP), { goUs: G });
  assert.deepEqual(w.verdicts, ['departure', 'startAgain', 'lap', 'lap', 'finish']);
  assert.deepEqual([w.startUs, w.departureUs, w.finishUs], [G, G - 39e6, G + 34e6], 'the clock is that of the green, the jump that of the early crossing'); // prettier-ignore
  assert.deepEqual(w.flags, ['startAfterEarly']);
  assert.deepEqual(w.marks.map((m: { lap: number }) => m.lap), [1, 2, 3]); // prettier-ignore
});
test('free lap: a car that jumped and drove on has its laps counted; the limit itself is a lap', () => {
  assert.deepEqual(verdicts([at('lap', -0.3), at('lap', 10), at('lap', 20), at('lap', 30)], rc(LOOP)), ['departure', 'lap', 'lap', 'finish']); // prettier-ignore
  assert.deepEqual(verdicts([at('lap', -39), at('lap', 1.999999)], rc(LOOP)), ['departure', 'startAgain']);
  assert.deepEqual(verdicts([at('lap', -39), at('lap', 2)], rc(LOOP)), ['departure', 'lap']);
});
test('free lap: only once, only on the start line, only after an early crossing', () => {
  assert.deepEqual(verdicts([at('lap', -39), at('lap', 0.4), at('lap', 1.3), at('lap', 12)], rc(LOOP)), ['departure', 'startAgain', 'ghost', 'lap']); // prettier-ignore
  assert.deepEqual(verdicts([at('lap', 0.2), at('lap', 1.3), at('lap', 12)], rc(LOOP)), ['departure', 'ghost', 'lap']);
  assert.deepEqual(verdicts([at('start', -9), at('start', 0.5), at('split1', 8), at('split2', 16), at('finish', 26)], rc(CLIMB)), ['departure', 'startAgain', 'split', 'split', 'finish']); // prettier-ignore
  const past = rc(LOOP, { run: { standingLine: 'past' } });
  assert.deepEqual(verdicts([at('lap', -39), at('lap', 1.05), at('lap', 12)], past), ['beforeStart', 'ghost', 'lap'], 'the car stands past the line: no departure at all'); // prettier-ignore
});
test('free lap: a crossover is on the start lane again, and its half-laps are all still to be driven', () => {
  const twin = rc({ type: 'crossover', laps: 1 });
  assert.deepEqual(verdicts([at('lap', -20, { lane: 1 }), at('lap', 1, { lane: 1 }), at('lap', 13, { lane: 2 }), at('lap', 26, { lane: 1 })], twin), ['departure', 'startAgain', 'lap', 'finish']); // prettier-ignore
});
test('free lap: a car that rolls over the line twice before the green has started once', () => {
  assert.deepEqual(verdicts([at('lap', -9), at('lap', -3), at('lap', 10), at('lap', 20), at('lap', 30)], rc(LOOP)), ['departure', 'beforeStart', 'lap', 'lap', 'finish']); // prettier-ignore
  assert.deepEqual(verdicts([at('lap', -45), at('lap', -44), at('lap', 1), at('lap', 15)], rc(LOOP)), ['departure', 'beforeStart', 'startAgain', 'lap']); // prettier-ignore
});
test('free lap: timed from the departure, the clock starts at the second crossing', () => {
  const w = X.walk([at('lap', -39), at('lap', 1.05), at('lap', 12)], rc(LOOP, { run: { standingClockFrom: 'departure' } }), { goUs: G });
  assert.deepEqual([w.startUs, w.done], [G + 1050000, 1]);
});
test('free lap: the limit is the shortest lap of the rulebook or the stage; without one it follows the length of the stage', () => {
  const free = (stage: object, book: object = {}) => S.runCfg(S.cfgFor(stage, book)).freeUs / 1e6;
  assert.equal(free({ ...LOOP, lengthM: 13.4 }), 2);
  assert.equal(free({ ...LOOP, lengthM: 45 }), 3);
  assert.equal(free({ type: 'longLoop', lengthM: 60 }), 4);
  assert.equal(free({ ...LOOP, lengthM: 45 }, { timing: { minLapSec: 6 } }), 6);
  assert.equal(free({ ...LOOP, lengthM: 45, overrides: { timing: { minLapSec: 1 } } }, { timing: { minLapSec: 6 } }), 1);
  assert.equal(free({ ...LOOP, lengthM: 45 }, { timing: { minLapSec: 0 } }), 3, 'the ghost filter is off: that says nothing about a lap');
});
test('free lap: what a person said goes before the rule', () => {
  const raw = [at('lap', -39), at('lap', 1.05), at('lap', 12)],
    late = [at('lap', -39), at('lap', 3.5), at('lap', 14)];
  assert.deepEqual(verdicts(raw, rc(LOOP), { goUs: G, early: 'lap' }), ['departure', 'lap', 'lap']);
  assert.deepEqual(verdicts(late, rc(LOOP)), ['departure', 'lap', 'lap']);
  assert.deepEqual(verdicts(late, rc(LOOP), { goUs: G, early: 'start' }), ['departure', 'startAgain', 'lap']);
});

test('free lap: a crossing that counts as a lap after an early departure is in question; not when it was said, nor from point to point', () => {
  const flags = (list: object[], cfg: object) => X.walk(list, cfg, { goUs: G }).flags;
  const raw = [at('lap', -2), at('lap', 4), at('lap', 15), at('lap', 26)],
    of = (more: object = {}, stage: object = LOOP) => X.walk(raw, rc(stage), { goUs: G, ...more });
  assert.deepEqual([of().verdicts, of().flags, of().finishUs], [['departure', 'lap', 'lap', 'finish'], ['lapAfterEarly'], G + 26e6]);
  assert.deepEqual([of({ early: 'lap' }).verdicts, of({ early: 'lap' }).flags], [['departure', 'lap', 'lap', 'finish'], []]);
  assert.deepEqual([of({ early: 'start' }).verdicts, of({ early: 'start' }).flags], [['departure', 'startAgain', 'lap', 'lap'], ['startAfterEarly']]); // prettier-ignore
  // (a crossover on its start lane again: the other beam missed the car, or it was put back)
  const twin = [at('lap', -2, { lane: 1 }), at('lap', 5, { lane: 1 })];
  assert.ok(flags(twin, rc({ type: 'crossover', laps: 1 })).includes('lapAfterEarly'));
  // a beam further on saw the car first: that is a lap, and from point to point there are none
  assert.ok(!flags([at('lap', -2), at('split1', 5), at('lap', 11)], rc({ ...LOOP, splits: 1 })).includes('lapAfterEarly'));
  assert.ok(!flags([at('start', -2), at('start', 5), at('split1', 12)], rc(CLIMB)).includes('lapAfterEarly'));
});

test('from point to point with the clock from the departure: over the start again after an early departure is in question', () => {
  const raw = [at('start', -2), at('start', 4), at('split1', 12), at('split2', 20), at('finish', 30)],
    of = (more: object = {}, from = 'departure') => X.walk(raw, rc(CLIMB, { run: { standingClockFrom: from } }), { goUs: G, ...more });
  assert.deepEqual([of().startUs, of().verdicts[1], of().flags, of().finishUs], [G, 'extra', ['againAfterEarly'], G + 30e6]);
  assert.deepEqual([of({ early: 'start' }).startUs, of({ early: 'start' }).verdicts[1]], [G + 4e6, 'startAgain']);
  assert.deepEqual([of({ early: 'lap' }).startUs, of({ early: 'lap' }).flags], [G, []]);
  assert.deepEqual([of({}, 'green').startUs, of({}, 'green').flags], [G, []], 'the clock from the green: it makes no difference');
  // a split saw the car before: it was on its way
  const on = [at('start', -2), at('split1', 6), at('start', 7), at('split2', 14), at('finish', 22)];
  assert.deepEqual(X.walk(on, rc(CLIMB, { run: { standingClockFrom: 'departure' } }), { goUs: G }).flags, []);
});

test('unknown role kept as unknownRole', () => {
  const raw = [at('lap', 0.2), at('finish', 5), at('split1', 6), at('lap', 12)];
  assert.deepEqual(verdicts(raw, rc(LOOP)), ['departure', 'unknownRole', 'unknownRole', 'lap']);
  assert.deepEqual(verdicts([at('start', 0.2), at('lap', 3), at('split3', 4)], rc(CLIMB)), ['departure', 'unknownRole', 'unknownRole']);
});

test('a pulse of the lane next to it is a double trigger', () => {
  const twin = rc({ type: 'crossover', laps: 1 });
  const d = at('lap', 0.2, { lane: 1 });
  assert.deepEqual(verdicts([d, at('lap', 13, { lane: 2 }), at('lap', 13.01, { lane: 1 }), at('lap', 26, { lane: 1 })], twin), ['departure', 'lap', 'doubleTrigger', 'finish']); // prettier-ignore
  assert.deepEqual(verdicts([d, at('lap', 12.99, { lane: 1 }), at('lap', 13, { lane: 2 }), at('lap', 26, { lane: 1 })], twin), ['departure', 'doubleTrigger', 'lap', 'finish']); // prettier-ignore
});

test('late, marshal and after the end', () => {
  const raw = [at('lap', 0.2), at('marshal', 3), at('lap', 12), at('lap', 24), at('lap', 36, { late: true }), at('lap', 37), at('lap', 50)];
  assert.deepEqual(verdicts(raw, rc(LOOP)), ['departure', 'marshal', 'lap', 'lap', 'late', 'finish', 'afterEnd']);
  assert.deepEqual(verdicts([at('lap', 0.2), at('lap', 130)], rc(LOOP)), ['departure', 'overTime']);
});

// ---- a late first crossing on a lap stage: a late start, or a lap whose start beam missed the car ----
test('late start: the first crossing after the green that can be a whole lap is in question; without an answer it stays the departure', () => {
  const raw = [at('lap', 12.3), at('lap', 24.1), at('lap', 36.2)],
    walk = (begin: object = {}) => X.walk(raw, rc(LOOP), { goUs: G, ...begin });
  const open = walk();
  assert.deepEqual([open.verdicts, open.flags, open.done, open.ended], [['departure', 'lap', 'lap'], ['lateStart'], 2, null]);
  const lap = walk({ early: 'lap' });
  assert.deepEqual([lap.verdicts, lap.flags, lap.startUs, lap.finishUs], [['lap', 'lap', 'finish'], ['noDeparture'], G, G + 36200000]);
  const start = walk({ early: 'start' });
  assert.deepEqual([start.verdicts, start.flags, start.done], [['departure', 'lap', 'lap'], [], 2]);
});
test('late start: the limit is the setting, else two thirds of the fastest lap that is known, else the shortest lap the length allows', () => {
  const asks = (sec: number, stage: object = LOOP, overrides: object = {}, lapSec = 0) =>
    X.walk([at('lap', sec)], rc(stage, overrides), { goUs: G, ...(lapSec ? { lapUs: lapSec * 1e6 } : {}) }).flags.includes('lateStart');
  assert.deepEqual([asks(1.999999), asks(2)], [false, true], 'no length and no laps: 2 s');
  assert.deepEqual([asks(2.999999, { ...LOOP, lengthM: 45 }), asks(3, { ...LOOP, lengthM: 45 })], [false, true], '45 m at 15 m/s: 3 s');
  assert.deepEqual([asks(5.999999, LOOP, {}, 9), asks(6, LOOP, {}, 9)], [false, true], 'a lap of 9 s: 6 s');
  assert.deepEqual([asks(1.999999, LOOP, {}, 2.4), asks(2, LOOP, {}, 2.4)], [false, true], 'a very short lap: never below 2 s');
  assert.deepEqual([asks(3.999999, LOOP, { timing: { minLapSec: 4 } }, 4.5), asks(4, LOOP, { timing: { minLapSec: 4 } }, 4.5)], [false, true], 'never below the shortest lap of the rulebook'); // prettier-ignore
  assert.deepEqual([asks(4.999999, LOOP, { timing: { lateStartSec: 5 } }, 30), asks(5, LOOP, { timing: { lateStartSec: 5 } }, 30)], [false, true], 'the setting goes first'); // prettier-ignore
});
test('late start: a long loop asks too, and as a lap it is its finish', () => {
  const long = rc({ type: 'longLoop', lengthM: 45 }),
    raw = [at('lap', 31.4)];
  assert.deepEqual([X.walk(raw, long, { goUs: G }).flags, X.walk(raw, long, { goUs: G }).ended], [['lateStart'], null]);
  assert.equal(X.walk(raw, long, { goUs: G, early: 'lap' }).finishUs, G + 31400000);
});
test('late start: a crossover that both beams missed on the first double lap', () => {
  const twin = rc({ type: 'crossover', laps: 2 }),
    raw = [at('lap', 24, { lane: 1 }), at('lap', 36, { lane: 2 }), at('lap', 48, { lane: 1 })],
    open = X.walk(raw, twin, { goUs: G }),
    lap = X.walk(raw, twin, { goUs: G, early: 'lap' });
  assert.deepEqual([open.verdicts, open.flags, open.ended], [['departure', 'lap', 'lap'], ['lateStart'], null]);
  assert.deepEqual([lap.verdicts, lap.finishUs], [['lap', 'lap', 'finish'], G + 48000000]);
  assert.ok(lap.flags.includes('beamMiss'), 'the first half-lap has no time');
});
test('late start: never asked from point to point, just past the line, for a key press, or after another beam saw the car', () => {
  const flags = (raw: Raw[], c: unknown) => X.walk(raw, c, { goUs: G }).flags;
  assert.deepEqual(flags([at('start', 9)], rc(CLIMB)), []);
  assert.deepEqual(flags([at('lap', 12)], rc(LOOP, { run: { standingLine: 'past' } })), []);
  assert.ok(!flags([key(12)], rc(LOOP)).includes('lateStart'));
  assert.deepEqual(X.walk([at('split1', 5), at('lap', 12)], rc({ ...LOOP, splits: 1 }), { goUs: G }).verdicts, ['split', 'lap']);
  assert.ok(!flags([at('split1', 5), at('lap', 12)], rc({ ...LOOP, splits: 1 })).includes('lateStart'));
});
test('late start: timed from the departure, a lap counts from the green; a start on power asks the same', () => {
  const raw = [at('lap', 12), at('lap', 24), at('lap', 36)],
    from = rc(LOOP, { run: { standingClockFrom: 'departure' } });
  assert.equal(X.walk(raw, from, { goUs: G }).startUs, G + 12000000);
  assert.deepEqual(
    [X.walk(raw, from, { goUs: G, early: 'lap' }).startUs, X.walk(raw, from, { goUs: G, early: 'lap' }).finishUs],
    [G, G + 36000000]
  );
  assert.deepEqual(X.walk(raw, rc(LOOP, { run: { startType: 'power' } }), { goUs: G }).flags, ['lateStart']);
});
test('flying start: from point to point a beam further on tells that the start beam missed the car, until the car starts', () => {
  const c = rc(CLIMB, { run: { startType: 'flying' } }),
    begin = { armUs: G };
  assert.deepEqual(X.walk([at('split1', -0.5)], c, begin).flags, [], 'before the arming');
  const missed = X.walk([at('split1', 8), at('split2', 17), at('finish', 26)], c, begin);
  assert.deepEqual([missed.startUs, missed.flags], [null, ['startMissed']]);
  assert.deepEqual(X.walk([at('finish', 3), at('start', 9), at('split1', 17), at('split2', 26), at('finish', 35)], c, begin).flags, []);
  assert.deepEqual(X.walk([at('split1', 3)], rc({ ...LOOP, splits: 1 }, { run: { startType: 'flying' } }), begin).flags, [], 'on a loop the split comes before the line'); // prettier-ignore
});

test('a long loop with one line: a car behind it that leaves after the start does not finish at its first crossing', () => {
  const LONG = { type: 'longLoop', lengthM: 45 }, // (3 s at the least)
    manual = rc(LONG, { run: { startType: 'manual' } });
  // started by the desk, and by a key
  assert.deepEqual(verdicts([at('lap', 0.55), at('lap', 41)], manual, { manualUs: G }), ['ghost', 'finish']);
  const w = X.walk([key(0), at('lap', 1.95), at('lap', 41)], manual, {});
  assert.deepEqual([w.verdicts, w.finishUs - w.startUs], [['start', 'ghost', 'finish'], 41000000]);
  // a car past the line, and one that a split saw: as they were
  assert.deepEqual(verdicts([at('lap', 41)], manual, { manualUs: G }), ['finish']);
  const split = rc({ ...LONG, splits: 1 }, { run: { startType: 'manual' } });
  assert.deepEqual(verdicts([at('split1', 1.5), at('lap', 2.9)], split, { manualUs: G }), ['split', 'finish']);
  // on the green or the power: past the line as the rulebook says, or behind it
  for (const startType of ['standing', 'power']) {
    const past = rc(LONG, { run: { startType, standingLine: 'past' } }),
      behind = rc(LONG, { run: { startType, standingLine: 'behind' } });
    assert.deepEqual(verdicts([at('lap', 0.4), at('lap', 41)], past), ['ghost', 'finish'], startType);
    assert.deepEqual(verdicts([at('lap', 0.4), at('lap', 41)], behind), ['departure', 'finish'], startType);
  }
  // a flying start is a crossing itself: nothing changes
  const flying = rc(LONG, { run: { startType: 'flying' } });
  assert.deepEqual(verdicts([at('lap', 0), at('lap', 2.5)], flying, { armUs: G - 1 }), ['start', 'finish']);
  // the shortest lap that the stage sets counts for it as before
  const own = rc(LONG, { run: { startType: 'manual' }, timing: { minLapSec: 1 } });
  assert.deepEqual(verdicts([at('lap', 0.55), at('lap', 1.5)], own, { manualUs: G }), ['ghost', 'finish']);
});
