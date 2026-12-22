// SlotForge Rally engine: the countdown and jump starts (renderer/rally/lights.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const L = require('../renderer/rally/lights.js'),
  B = require('../renderer/rally/rulebook.js'),
  Rng = require('../renderer/rally/rng.js');
const RUN = B.DEFAULT.run;

test('schedule: 5 reds 1 s apart, green after the random delay within range', () => {
  for (const u of [0, 0.25, 0.5, 0.999999]) {
    const s = L.schedule(RUN.lights, u);
    assert.deepEqual([s.reds, s.intervalMs], [5, 1000]);
    assert.ok(s.delayMs >= 500 && s.delayMs <= 2000);
    assert.deepEqual(L.changes(s).slice(0, 5), [0, 1e6, 2e6, 3e6, 4e6]);
    assert.equal(L.greenUs(s), 4000000 + s.delayMs * 1000);
  }
  assert.equal(L.schedule(RUN.lights, 0).delayMs, 500);
  assert.equal(L.schedule(RUN.lights, 0.9999999).delayMs, 2000);
  const s = L.schedule(RUN.lights, 0);
  assert.deepEqual(
    [-1, 0, 1.2e6, 4e6, 4.4e6, 4.5e6].map(t => L.bulbs(s, t)),
    [
      { reds: 0, green: false },
      { reds: 1, green: false },
      { reds: 2, green: false },
      { reds: 5, green: false },
      { reds: 5, green: false },
      { reds: 0, green: true }
    ]
  );
  const green = L.schedule({ reds: 0, intervalMs: 1000, randomDelayMs: [700, 700] }, 0.3);
  assert.deepEqual([L.greenUs(green), L.changes(green)], [700000, [700000]]);
});

test('the delay is reproducible from its key', () => {
  const draw = (run: string, n: number) => L.schedule(RUN.lights, Rng.draw(48213, 'lights', 5, L.drawSubject(run, n))).delayMs;
  assert.equal(draw('e5@5', 1), draw('e5@5', 1));
  const all = new Set([1, 2, 3, 4, 5, 6].map(n => draw('e5@5', n)));
  assert.ok(all.size > 3, 'every attempt has a wait of its own');
});

test('jump: departure before green minus tolerance', () => {
  assert.equal(L.isJump(4999999, 5000000), true);
  assert.equal(L.isJump(4949999, 5000000, 50), true);
});

test('departure inside the tolerance is not a jump', () => {
  assert.equal(L.isJump(5000000, 5000000), false);
  assert.equal(L.isJump(4950000, 5000000, 50), false);
});

test('what a jump leads to', () => {
  const to = (mode: string, restarts: number) => [1, 2, 3].map(n => L.jumpLeadsTo({ mode, restarts }, n));
  assert.deepEqual(to('restartThenPenalty', 1), ['restart', 'penalty', 'penalty']);
  assert.deepEqual(to('restartThenPenalty', 0), ['penalty', 'penalty', 'penalty']);
  assert.deepEqual(to('restart', 1), ['restart', 'restart', 'restart']);
  assert.deepEqual(to('penalty', 1), ['penalty', 'penalty', 'penalty']);
  assert.deepEqual(to('ignore', 1), ['note', 'note', 'note']);
  assert.deepEqual(
    [0, 1].map(n => L.onJump({ mode: 'restartThenPenalty', restarts: 1 }, n)),
    ['abort', 'continue']
  );
});
