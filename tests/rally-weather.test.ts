// SlotForge Rally: the weather system (renderer/rally/systems/weather.ts, ENGINE-SPEC §9.7).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/rally/systems/weather.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Weather {
  state: string;
  fog: boolean;
}
const cfg = (weather: Record<string, unknown> = {}) => F.cfg({ game: { weather: { mode: 'show', ...weather } } });
const gravel = { stage: 1, surface: 'gravel' },
  snow = { stage: 4, surface: 'snow' };
const states = (l: Weather[]) => l.map(x => x.state);

test('weather timeline reproducible from the seed; forecast accurate vs uncertain', () => {
  const c = cfg();
  assert.deepEqual(W.timeline(snow, 5, c, 48213), W.timeline(snow, 5, c, 48213));
  assert.notDeepEqual(
    [1, 2, 3, 4, 5].map(s => W.timeline({ ...gravel, stage: s }, 8, c, 48213)),
    [1, 2, 3, 4, 5].map(s => W.timeline({ ...gravel, stage: s }, 8, c, 48214))
  );
  // asking for a later slot does not change the earlier ones
  assert.deepEqual(W.timeline(gravel, 9, c, 7).slice(0, 4), W.timeline(gravel, 4, c, 7));
  const ev = F.event('now'),
    acc = cfg({ forecast: 'accurate' });
  let right = 0,
    n = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const e = { ...ev, seed };
    for (const stage of [1, 4]) {
      const real = W.at(e, stage, 4, c),
        said = W.forecast(e, stage, 4, c);
      assert.deepEqual(W.forecast(e, stage, 4, acc), real);
      n++;
      if (said.state === real.state) right++;
      else {
        const scale = stage === 4 ? W.SNOW : W.RAIN;
        assert.equal(Math.abs(scale.indexOf(said.state) - scale.indexOf(real.state)), 1, 'a neighbouring state');
      }
    }
  }
  assert.ok(right / n > 0.64 && right / n < 0.76, 'right in about 70 %: ' + right / n);
});

test('the scales: rain on gravel, snow on snow, one step at a time', () => {
  const c = cfg({ changePct: 100 });
  for (let seed = 1; seed < 60; seed++)
    for (const [stage, scale] of [
      [gravel, W.RAIN],
      [snow, W.SNOW]
    ]) {
      const at = states(W.timeline(stage, 10, c, seed)).map(s => scale.indexOf(s));
      assert.ok(at.every(i => i >= 0));
      for (let i = 1; i < at.length; i++) assert.equal(Math.abs(at[i] - at[i - 1]), 1, 'it changes every slot, by one step');
    }
  assert.equal(new Set(states(W.timeline(gravel, 10, cfg({ changePct: 0 }), 5))).size, 1);
});

test('the start weather follows its weights, fog is 5 % a slot', () => {
  const count: Record<string, number> = {};
  let fog = 0;
  for (let seed = 1; seed <= 3000; seed++) {
    const w = W.timeline(gravel, 1, cfg(), seed)[0];
    count[w.state] = (count[w.state] || 0) + 1;
    if (w.fog) fog++;
  }
  const near = (n: number, pct: number) => assert.ok(Math.abs(n / 30 - pct) < 3, `${n / 30} % for ${pct} %`);
  near(count.dry, 60);
  near(count.damp, 25);
  near(count.wet, 15);
  assert.equal(count.heavyRain, undefined);
  near(fog, 5);
});

test('set by hand, per stage or per slot; off is dry', () => {
  const ev = { ...F.event('now'), weather: { 4: ['dry', 'dry', 'lightSnow', 'lightSnow', 'snow'], 5: 'damp', 1: 'fog' } },
    hand = cfg({ from: 'hand' });
  assert.deepEqual([W.at(ev, 4, 4, hand).state, W.at(ev, 4, 5, hand).state, W.at(ev, 5, 1, hand).state], ['lightSnow', 'snow', 'damp']);
  assert.deepEqual(W.at(ev, 1, 1, hand), { state: 'dry', fog: true });
  assert.deepEqual(W.at(ev, 2, 1, hand), { state: 'dry', fog: false });
  assert.deepEqual(W.at(ev, 4, 5, F.cfg()), { state: 'dry', fog: false });
  assert.equal(W.text({ state: 'damp', fog: true }), 'Damp, fog');
  // the % of the rulebook, all 0 by default
  assert.equal(W.costUs({ state: 'snow', fog: false }, F.us(48), hand), 0);
  assert.equal(W.costUs({ state: 'snow', fog: true }, F.us(50), cfg({ timePct: { snow: 4, fog: 2 } })), F.us(3));
});
export type {};
