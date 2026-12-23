// SlotForge Rally engine: µs units, rounding and the texts of times and gaps (renderer/rally/units.ts).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const U = require('../renderer/rally/units.js');
const s = U.fromSec;

test('round and truncate at dp 1/2/3', () => {
  const show = (sec: number, dp: number, display: string) => U.fmt(s(sec), { dp, display });
  assert.equal(show(42.315, 2, 'round'), '42.32');
  assert.equal(show(42.315, 2, 'truncate'), '42.31');
  assert.equal(show(42.315, 1, 'round'), '42.3');
  assert.equal(show(42.315, 3, 'round'), '42.315');
  assert.equal(show(52.184, 2, 'round'), '52.18');
  assert.equal(show(52.184, 2, 'truncate'), '52.18');
  assert.equal(show(52.184, 1, 'round'), '52.2');
  assert.equal(show(52.184, 3, 'round'), '52.184');
  assert.equal(show(119.9996, 2, 'round'), '120.00');
  assert.equal(show(119.9996, 2, 'truncate'), '119.99');
  assert.equal(show(119.9996, 1, 'round'), '120.0');
  assert.equal(show(119.9996, 3, 'round'), '120.000');
  assert.equal(U.q(52184000), 52180000);
  assert.equal(U.unit(2), 10000);
});

test('half away from zero for negative values', () => {
  assert.equal(U.fmt(s(-0.005)), '-0.01');
  assert.equal(U.fmt(s(-0.005), { display: 'truncate' }), '0.00');
  assert.equal(U.fmt(s(-0.004999)), '0.00');
  assert.equal(U.fmt(s(-0.004999), { dp: 1 }), '0.0');
  assert.equal(U.fmt(s(-0.004999), { dp: 3 }), '-0.005');
  assert.ok(Object.is(U.q(-4999), 0), 'no negative zero');
  assert.equal(U.fromSec(-0.0000005), -1);
  assert.ok(Object.is(U.fromSec(-0.0000001), 0));
});

test('fmt seconds for stage cells and clock for totals', () => {
  assert.equal(U.fmtStage(s(120)), '120.00');
  assert.equal(U.fmtTotal(s(188.12)), '3:08.12');
  assert.equal(U.fmtTotal(s(188.12), { longTimes: 'seconds' }), '188.12');
  assert.equal(U.fmt(s(59.9996), { dp: 3, style: 'clock' }), '1:00.000');
  assert.equal(U.fmtTotal(s(120.5)), '2:00.50');
  assert.equal(U.fmtStage(s(599.994)), '599.99');
  assert.equal(U.fmtStage(s(599.996)), '10:00.00');
  assert.equal(U.fmtStage(s(725.5)), '12:05.50');
  assert.equal(U.fmt(null), '–');
});

test('gap text', () => {
  assert.equal(U.fmtGap(s(0.71)), '+0.71');
  assert.equal(U.fmtGap(s(71.73)), '+1:11.73');
  assert.equal(U.fmtGap(0), '0.00');
  assert.equal(U.fmtGap(-3000), '0.00');
  assert.equal(U.fmtGap(3000), '0.00');
  assert.equal(U.fmtGap(s(-0.13)), '-0.13');
  assert.equal(U.fmtGap(undefined), '–');
});

test('scale km', () => {
  assert.equal(U.scaleKm(35.6, 32), 1.1392);
  assert.equal(U.scaleKm(7.6, 32), 0.2432);
  assert.equal(Math.round(U.scaleKmh(35.6, 32, s(48.21))), 85);
  assert.equal(U.scaleKmh(35.6, 32, 0), null);
});

test('from which time a stage time is written as a clock is a rule: ten minutes unless the rulebook says otherwise', () => {
  const R = require('../renderer/rally/rulebook.js');
  assert.equal(R.DEFAULT.timing.clockFromMin, 10);
  const at = (min: number) => U.fmtStage(119790000, { dp: 2, clockFromMin: min });
  assert.deepEqual([at(10), at(2), at(1)], ['119.79', '119.79', '1:59.79']);
  assert.equal(U.fmtStage(59990000, { clockFromMin: 1 }), '59.99');
  const { timing } = R.resolve({ timing: { clockFromMin: 1 } }, {}).cfg;
  assert.deepEqual(
    [U.fmtStage(119790000, timing), U.fmtTotal(119790000, timing)],
    ['1:59.79', '1:59.79'],
    'a stage time and a total alike'
  );
});
