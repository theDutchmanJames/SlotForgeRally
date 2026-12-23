// SlotForge Rally: seeded, keyed randomness (renderer/rally/rng.ts, ENGINE-SPEC §9.2).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/rally/rng.js');

test('same seed and key give the same draw', () => {
  assert.equal(R.draw(48213, 'puncture', 3, 'e5'), R.draw(48213, 'puncture', 3, 'e5'));
  for (let s = 1; s < 500; s++) {
    const u = R.draw(48213, 'puncture', s, 'e5');
    assert.ok(u >= 0 && u < 1);
  }
  assert.notEqual(R.draw(48213, 'puncture', 3, 'e5'), R.draw(48214, 'puncture', 3, 'e5'));
  assert.notEqual(R.draw(48213, 'puncture', 3, 'e5'), R.draw(48213, 'puncture', 4, 'e5'));
});

test('the hash and the generator are the published ones', () => {
  // FNV-1a 32 test vectors
  assert.equal(R.fnv1a(''), 0x811c9dc5);
  assert.equal(R.fnv1a('a'), 0xe40c292c);
  assert.equal(R.fnv1a('foobar'), 0xbf9cf968);
  // mulberry32, and a draw is its first number for the hash of the key
  assert.equal(R.draw(1, 'wx', 2, 'x'), R.mulberry32(R.fnv1a('1|wx|2|x'))());
  // the numbers of the published generator, written out (SlotForge Timing gives the same)
  const a = R.mulberry32(48213),
    b = (function* (s: number) {
      for (;;) {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        yield ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      }
    })(48213);
  for (let i = 0; i < 3; i++) assert.equal(a(), b.next().value);
});

test('different kinds give independent draws', () => {
  const kinds = ['puncture', 'puncturePos', 'fail:engine', 'failPos:engine', 'failLevel:engine', 'dmgPart', 'wx', 'wxDir', 'fc', 'lights'];
  assert.equal(new Set(kinds.map(k => R.draw(48213, k, 3, 'e5'))).size, kinds.length);
  // no correlation between two kinds over many subjects, and each spread evenly
  const n = 4000;
  const xs = Array.from({ length: n }, (_, i) => R.draw(7, 'puncture', 1, 'e' + i)),
    ys = Array.from({ length: n }, (_, i) => R.draw(7, 'puncturePos', 1, 'e' + i));
  const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  const mx = mean(xs),
    my = mean(ys);
  assert.ok(Math.abs(mx - 0.5) < 0.03 && Math.abs(my - 0.5) < 0.03);
  assert.ok(Math.abs(mean(xs.map((x, i) => (x - mx) * (ys[i] - my))) * 12) < 0.06);
});

test('draw order does not matter', () => {
  const s3 = R.draw(48213, 'puncture', 3, 'e5'),
    s1 = R.draw(48213, 'puncture', 1, 'e5');
  const again1 = R.draw(48213, 'puncture', 1, 'e5'),
    again3 = R.draw(48213, 'puncture', 3, 'e5');
  assert.deepEqual([s1, s3], [again1, again3]);
});

test('equal draw gives every car in a class the same u', () => {
  const cars = [
    { entryId: 'e1', classId: 'classic' },
    { entryId: 'e4', classId: 'classic' },
    { entryId: 'e6', classId: 'classic' },
    { entryId: 'e3', classId: 'modern' }
  ];
  const u = (equal: boolean) => cars.map(c => R.draw(48213, 'puncture', 1, R.subjectOf(c, equal)));
  const eq = u(true),
    own = u(false);
  assert.ok(eq[0] === eq[1] && eq[1] === eq[2] && eq[2] !== eq[3]);
  assert.equal(new Set(own).size, 4);
});

test('a seed is a whole number 1 to 2^32 − 1: new per event, or fixed by the rulebook', () => {
  const a = R.newSeed(1766430000000, 'ev1');
  assert.ok(R.validSeed(a));
  assert.equal(a, R.newSeed(1766430000000, 'ev1'));
  assert.notEqual(a, R.newSeed(1766430000001, 'ev1'));
  assert.equal(R.eventSeed({ seed: 'fixed', fixedSeed: 48213 }, 1, 'ev1'), 48213);
  assert.equal(R.eventSeed({ seed: 'fixed', fixedSeed: 0 }, 1, 'ev1'), R.newSeed(1, 'ev1'));
  assert.equal(R.eventSeed({ seed: 'newPerEvent', fixedSeed: 5 }, 1, 'ev1'), R.newSeed(1, 'ev1'));
  for (const bad of [0, -1, 1.5, 4294967296, NaN, '5']) assert.equal(R.validSeed(bad), false);
});

test('shuffle keeps every item, leaves the list alone and repeats with its key', () => {
  const list = [1, 2, 3, 4, 5, 6, 7, 8];
  const a = R.shuffle(list, R.keyed(5, 'groups', 0, 'x'));
  assert.deepEqual(a, R.shuffle(list, R.keyed(5, 'groups', 0, 'x')));
  assert.deepEqual(a.slice().sort(), list);
  assert.deepEqual(list, [1, 2, 3, 4, 5, 6, 7, 8]);
});
export type {};
