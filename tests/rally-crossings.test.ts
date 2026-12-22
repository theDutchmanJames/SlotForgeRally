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
