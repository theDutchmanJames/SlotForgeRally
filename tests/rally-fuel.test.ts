// SlotForge Rally: fuel load (renderer/rally/systems/fuel.ts, ENGINE-SPEC §9.4).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Fuel = require('../renderer/rally/systems/fuel.js'),
  Fx = require('../renderer/rally/systems/effects.js'),
  S = require('../renderer/rally/standings.js'),
  F = require('./fixtures/rally/winter-event.ts');

const cfg = (fuel: Record<string, unknown> = {}, service: Record<string, unknown> = {}) =>
  F.cfg({ game: { fuel: { mode: 'show', ...fuel }, service: { mode: 'clock', ...service } } });
const stage = (n: number) => F.STAGES[n - 1];
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.005, `${a} is not ${b}`);

test('fuel advisor 12 L for group A loop 2', () => {
  near(Fuel.need(stage(4), '80s90s', cfg()), 5.13);
  near(Fuel.need(stage(5), '80s90s', cfg()), 1.09);
  assert.equal(Fuel.advisor([stage(4), stage(5)], '80s90s', cfg()), 12);
  // per class, and a whole number of litres stays that number
  const per = cfg({ useLPerScaleKm: { modern: 9, default: 4.5 } });
  near(Fuel.need(stage(4), 'modern', per), 10.25);
  near(Fuel.need(stage(4), 'classic', per), 5.13);
  assert.equal(Fuel.advisor([{ ...stage(5), lengthM: 31.25 }], 'x', cfg({ useLPerScaleKm: 7, reserveL: 5 })), 12);
  // a crossover drives both lanes in every double lap: 44.8 m
  near(Fuel.km(stage(3)), 1.4336);
});

const car7 = (c: ReturnType<typeof cfg>) => {
  const ev = { ...F.event(), service: { 'e7@1': { tyres: 'keep', fuelL: 18, repair: [] } } };
  return { ev, game: Fx.compute(ev, F.results(), c) };
};
test('fuel weight 0.34 on Snow Pass', () => {
  assert.equal(Fuel.weightUs(18, F.us(47.66), cfg()), 343152);
  const { ev, game } = car7(cfg());
  const e4 = game.runs['e7@4'].effects[0],
    e5 = game.runs['e7@5'].effects[0];
  assert.deepEqual([e4.system, e4.kind, e4.us, e4.counted], ['fuel', 'fuelWeight', 343152, false]);
  near(game.runs['e7@5'].before.fuelL, 12.87);
  near(e5.us / 1e6, 0.1);
  // show only: the stage time stays 47.66; on the clock it is 48.00
  const shown = (c: unknown) => S.stageResults(ev, F.results(), c, 4).find((r: { no: number }) => r.no === 7).us;
  assert.equal(shown(cfg()), F.us(47.66));
  assert.equal(shown(cfg({ mode: 'clock' })), F.us(48));
});

test('running dry → max time / DNF / penalty', () => {
  // 3 L for a stage that takes 5.13
  const ev = { ...F.event(), service: { 'e7@1': { tyres: 'keep', fuelL: 3, repair: [] } } };
  const run = (fuel: Record<string, unknown>, st = 4) => {
    const rs = S.results(ev, F.results(), cfg({ mode: 'clock', weightPctPer10L: 0, ...fuel }));
    return rs.find((r: { runId: string }) => r.runId === 'e7@' + st);
  };
  const mt = run({});
  assert.deepEqual([mt.status, mt.reason, mt.shownUs, mt.before.measuredUs], ['MT', 'fuel', F.us(120), F.us(47.66)]);
  assert.deepEqual([run({ dry: 'dnf' }).status, run({ dry: 'dnf' }).shownUs], ['DNF', null]);
  const pen = run({ dry: 'penalty' });
  assert.deepEqual([pen.status, pen.shownUs, pen.penalties[0].label], ['ok', F.us(77.66), 'Ran out of fuel']);
  assert.equal(run({}, 5).status, 'MT', 'the tank is still empty on the next stage');
  // show only: a warning, nothing changes
  const show = run({ mode: 'show' });
  assert.deepEqual([show.status, show.shownUs], ['ok', F.us(47.66)]);
  assert.deepEqual(Fx.compute(ev, F.results(), cfg()).runs['e7@4'].warnings, ['dry']);
  assert.equal(run({ mode: 'show', dry: 'penalty' }).shownUs, F.us(47.66));
});

test('before loop 1 a car has what the advisor says, or what was chosen', () => {
  const ev = F.event(),
    first = Fuel.advisor([stage(1), stage(2), stage(3)], '80s90s', cfg());
  assert.equal(Fx.compute(ev, F.results(), cfg()).runs['e7@1'].before.fuelL, first);
  ev.service['e7@0'] = { tyres: 'keep', fuelL: 30, repair: [] };
  assert.equal(Fx.compute(ev, F.results(), cfg()).runs['e7@1'].before.fuelL, 30);
});
export type {};
