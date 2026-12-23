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
