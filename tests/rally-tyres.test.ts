// SlotForge Rally: tyres and punctures (renderer/rally/systems/tyres.ts, ENGINE-SPEC §9.5).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const T = require('../renderer/rally/systems/tyres.js'),
  Fx = require('../renderer/rally/systems/effects.js'),
  V = require('../renderer/rally/systems/service.js'),
  S = require('../renderer/rally/standings.js'),
  F = require('./fixtures/rally/winter-event.ts');

interface Effect {
  system: string;
  kind: string;
  us: number;
  counted: boolean;
  detail: Record<string, unknown>;
}
interface Result {
  runId: string;
  stage: number;
  measuredUs: number;
  shownUs: number;
  effects: Effect[];
  laps?: { cumUs: number }[];
}
const cfg = (tyres: Record<string, unknown> = {}, more: Record<string, unknown> = {}) =>
  F.cfg({ game: { tyres: { mode: 'clock', ...tyres }, ...more } });
const stage = (n: number) => F.STAGES[n - 1];
const wx = (state: string, fog = false) => ({ state, fog });

test('tyre condition columns incl. mixed, damp and light snow', () => {
  const pct = (c: string, surface: string, state: string, fog = false) => T.conditionPct(c, surface, wx(state, fog), cfg());
  assert.deepEqual(
    ['gravel', 'tarmac', 'snow'].map(s => pct('gravelSoft', s, 'dry')),
    [0, 3, 4]
  );
  assert.equal(pct('gravelSoft', 'mixed', 'dry'), 1.5, 'mixed: the mean of gravel and tarmac');
  assert.equal(pct('gravelSoft', 'tarmac', 'dry', true), 3, 'fog changes nothing');
  assert.equal(pct('gravelSoft', 'tarmac', 'damp'), 2, 'damp: halfway to wet');
  assert.equal(pct('gravelSoft', 'mixed', 'damp'), 1.25);
  assert.equal(pct('tarmacDry', 'gravel', 'wet'), 3);
  assert.equal(pct('tarmacDry', 'gravel', 'heavyRain'), 4.5);
  assert.equal(pct('snow', 'gravel', 'lightSnow'), 1);
  assert.equal(pct('tarmacDry', 'snow', 'lightSnow'), 6);
  assert.equal(pct('tarmacDry', 'gravel', 'snow'), 6);
  assert.equal(
    T.best([stage(4)], () => wx('dry'), cfg()),
    'snow'
  );
  assert.equal(
    T.best([stage(2), stage(5)], () => wx('dry'), cfg()),
    'tarmacDry'
  );
});

const drive = (x: Record<string, unknown>) =>
  T.drive({ set: { compound: 'gravelSoft', wear: 0 }, spare: false, weather: wx('dry'), offs: 0, u: null, cfg: cfg(), ...x });
test('wrong tyre +0.40 and +1.91', () => {
  const s4 = drive({ stage: stage(4), weather: wx('lightSnow'), measuredUs: F.us(47.66) }),
    s5 = drive({ stage: stage(5), weather: wx('damp'), measuredUs: F.us(20.12) });
  assert.deepEqual([s4.effects[0].kind, s4.effects[0].us, s4.effects[0].detail.pct], ['wrongTyre', 1906400, 4]);
  assert.equal(s5.effects[0].us, 402400);
  // the same through the event: car 7 on a new gravel soft set, light snow on stage 4, stage 5 damp
  const ev = { ...F.event(), weather: { 4: 'lightSnow', 5: 'damp' }, service: { 'e7@1': { tyres: 'gravelSoft', fuelL: 0, repair: [] } } };
  const c = cfg({}, { service: { mode: 'clock' }, weather: { mode: 'clock', from: 'hand' } }),
    rs: Result[] = S.results(ev, F.results(), c);
  const add = (id: string) => rs.find(r => r.runId === id)!.shownUs - rs.find(r => r.runId === id)!.measuredUs;
  assert.deepEqual([add('e7@4'), add('e7@5')], [F.us(1.91), F.us(0.4)]);
  assert.equal(Fx.compute(ev, F.results(), c).runs['e7@5'].before.tyres.wear, 12);
});

test('wear and cliff', () => {
  assert.equal(T.wornPct(50, cfg()), 0);
  assert.equal(T.wornPct(62, cfg()), 0.6);
  assert.equal(T.wearOf(stage(1), cfg()), 12);
  assert.ok(Math.abs(T.wearOf(stage(1), cfg({ wearBy: 'distance', wearPctPer10m: 3 })) - 12.06) < 1e-9, '40.2 m');
  const worn = drive({ stage: stage(1), set: { compound: 'gravelSoft', wear: 62 }, measuredUs: F.us(40) });
  assert.deepEqual([worn.effects[0].kind, worn.effects[0].us, worn.wear], ['worn', 240000, 74]);
  assert.equal(drive({ stage: stage(1), set: { compound: 'gravelSoft', wear: 95 }, measuredUs: F.us(40) }).wear, 100);
  // five stages without service: 0, 12, 24, 36, 48 %
  const game = Fx.compute(F.event(), F.results(), cfg());
  assert.deepEqual(
    F.ROTATION.B.map((s: number) => game.runs['e8@' + s].before.tyres.wear),
    [0, 12, 24, 36, 48]
  );
});

// car 5 Bram Mulder on Stage 3: measured 52.184, half-laps at 12.960, 26.070, 39.090; the set has 48 % wear. The draws of the worked example (0.0412 and
// 0.4807) are put in by hand: the event's own seed 48213 does not give them (it draws 0.753 for the car, 0.602 for its class: no puncture).
const example = () => {
  const ev = { ...F.event('now'), service: { 'e5@0': { tyres: 'any', fuelL: 0, repair: [], wear: 48 } } },
    runs: Result[] = F.results('now'),
    r = runs.find(x => x.runId === 'e5@3')!;
  r.measuredUs = 52184000;
  r.laps = [12960000, 26070000, 39090000, 52184000].map(cumUs => ({ cumUs }));
  return { ev, runs };
};
const draw = (_seed: number, kind: string, st: number, subject: string) =>
  st === 3 && subject === 'e5' ? (kind === 'puncture' ? 0.0412 : 0.4807) : 0.999;
const only = (tyres: Record<string, unknown> = {}) =>
  cfg(
    { table: { any: { gravel: 0, tarmac: 0, snow: 0, wet: 0 } }, wornPctPer10: 0, ...tyres },
    { luck: { random: true, equalDraw: false } }
  );

test('puncture worked example car 5 Stage 3: 52.18 + 1.22 = 53.40', () => {
  assert.ok(Math.abs(T.punctureChance('mixed', 48, 0, cfg()) - 0.0592) < 1e-12);
  assert.ok(Math.abs(T.punctureChance('mixed', 48, 2, cfg()) - 0.1184) < 1e-12, 'every off adds half');
  const { ev, runs } = example();
  const list = Fx.apply(ev, runs, only(), { draw }),
    r = S.timed(list, only()).find((x: Result) => x.runId === 'e5@3'),
    e: Effect = r.effects[0];
  assert.deepEqual([r.effects.length, e.kind, e.us, e.counted], [1, 'puncture', 1219462, true]);
  assert.deepEqual([e.detail.lap, e.detail.lane, e.detail.seed], [1, 2, 48213]);
  assert.deepEqual([r.measuredUs, r.stageUs, r.shownUs], [52184000, 53403462, F.us(53.4)]);
  // third on the measured time, ninth of the 15 with the puncture
  const pos = (rs: Result[]) => {
    const on3 = rs.filter(x => x.stage === 3).map(x => [x.runId, x.shownUs] as const).sort((a, b) => a[1] - b[1]); // prettier-ignore
    return [on3.findIndex(x => x[0] === 'e5@3') + 1, on3.length];
  };
  assert.deepEqual(pos(S.timed(list, only())), [9, 15]);
  assert.deepEqual(pos(S.timed(runs, F.cfg())), [3, 15]);
});

test('puncture on Show only stays 52.18', () => {
  const { ev, runs } = example(),
    c = only({ mode: 'show' });
  const r = S.timed(Fx.apply(ev, runs, c, { draw }), c).find((x: Result) => x.runId === 'e5@3');
  assert.deepEqual([r.shownUs, r.effects[0].us, r.effects[0].counted], [F.us(52.18), 1219462, false]);
});

test('spare wheel caps the loss at 6 s and adds weight', () => {
  const x = { stage: stage(3), set: { compound: 'gravelHard', wear: 0 }, measuredUs: 200000000, u: { puncture: 0, pos: 0 } };
  const c = cfg({ table: { gravelHard: { gravel: 0, tarmac: 0, snow: 0, wet: 0 } } });
  const with_ = T.drive({ ...x, spare: true, weather: wx('dry'), offs: 0, cfg: c }),
    without = T.drive({ ...x, spare: false, weather: wx('dry'), offs: 0, cfg: c });
  assert.deepEqual(with_.effects.map((e: Effect) => [e.kind, e.us]), [['spareWeight', 600000], ['puncture', 6000000]]); // prettier-ignore
  assert.equal(with_.spare, false, 'the spare is used up');
  assert.deepEqual(
    without.effects.map((e: Effect) => [e.kind, e.us]),
    [['puncture', 9000000]]
  );
  // a small loss is not made bigger by the spare
  assert.equal(T.punctureLoss(F.us(50), F.us(30), true, c).us, 900000);
  // it is back after service
  const car = { tyres: { compound: 'a', wear: 0 }, setsUsed: 1, spare: false, fuelL: 5, damage: { body: 0, suspension: 0, gearbox: 0, engine: 0, cooling: 0 }, out: null }; // prettier-ignore
  assert.equal(V.stop(car, { tyres: 'keep', fuelL: 0, repair: [] }, cfg({ spare: { carry: true } })).after.spare, true);
});

test('no random events: no puncture, whatever the chance', () => {
  const c = cfg({ punctureBasePct: 50 });
  const kinds = (x: unknown) => Object.values(Fx.compute(F.event(), F.results(), x).runs as Record<string, { effects: Effect[] }>).flatMap(r => r.effects.map(e => e.kind)); // prettier-ignore
  assert.ok(!kinds(c).includes('puncture'));
  assert.ok(kinds(cfg({ punctureBasePct: 50 }, { luck: { random: true } })).includes('puncture'));
});

test('tyre sets per event limit', () => {
  const car = (setsUsed: number) => ({ tyres: { compound: 'snow', wear: 70 }, setsUsed, spare: false, fuelL: 5, damage: { body: 0, suspension: 0, gearbox: 0, engine: 0, cooling: 0 }, out: null }); // prettier-ignore
  const card = { tyres: 'wet', fuelL: 0, repair: [] };
  const last = V.stop(car(2), card, cfg());
  assert.deepEqual([last.after.setsUsed, last.after.tyres, last.minutes], [3, { compound: 'wet', wear: 0 }, 4]);
  const none = V.stop(car(3), card, cfg());
  assert.deepEqual([none.refused, none.after.tyres, none.minutes], ['noSets', { compound: 'snow', wear: 70 }, 0]);
  assert.equal(V.stop(car(9), card, cfg({ setsPerEvent: 0 })).refused, undefined, '0 = no limit');
});
export type {};
