const assert = require('node:assert/strict');
const E = require('../renderer/engine'), W = require('../renderer/widgets'), T = require('../renderer/timing');
const St = require('../renderer/strategywidgets');
const Share = require('../renderer/liveshare');
let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed++; console.log('ok   ' + name); };
const entries = [{ lane: 0, driverName: 'James', driverId: 'a' }, { lane: 1, driverName: 'Bjornie', driverId: 'b' }];
const race = (extra: Partial<SF.Race['cfg']> = {}) => { const e = E.createRace({ type: 'race', laps: 100, minLap: 100, entries, ...extra }); e.start(0); return e; };
const state = (eng: SF.Race, now: number) => ({ eng, now, phase: eng.status, setup: { sessionType: eng.cfg.type }, carByLane: (l: number) => eng.cars.find((c: SF.Car) => c.lane === l), standings: () => eng.standings(), rowOf: (c: SF.Car) => eng.standings().find((r) => r.car === c) });
const read = (e: SF.Race, type: string, now: number, lane = 0, opt: SF.WidgetOptions = {}) => St.read(type, e.cars[lane], state(e, now), opt);
const fuel = { on: true, tank: 100, perLap: 2, rate: 2, pitHold: 2000, empty: 'warn' };
const held = (mode = 'manual', extra: Partial<SF.Race['cfg']> = {}) => race({ fuel, pitControl: { mode, seconds: 30, waitReturn: true }, ...extra });
const pit = (e: SF.Race) => { e.pitSensor(0, true, 10000); e.block(0, 10000); e.tick(12000); };
const context = (eng: SF.Race, now: number) => ({ raceId: 'test', eng, now, phase: eng.status, setup: { sessionType: eng.cfg.type }, layout: { widgets: [], laneColors: [] }, track: {}, lanes: 2, base: { personal: new Map(), track: Infinity }, flash: new Map(), bestBy: new Map(), bestAll: Infinity });
const remote = (eng: SF.Race, now: number) => { const c = context(eng, now), v = Share.viewer(); v.feedStatic(JSON.parse(JSON.stringify(Share.packStatic(c)))); v.feedDynamic(JSON.parse(JSON.stringify(Share.packDynamic(c))), now); return v.shared(now); };

test('the two widgets have unique definitions, samples, per-lane rendering and missing-lane behavior', () => {
  const e = race();
  assert.deepEqual(St.DEFINITIONS.map((d: string[]) => d[0]), ['fuelrange', 'gapnext']);
  for (const [type, label, group] of St.DEFINITIONS) {
    const d = W.def(type); assert.equal(d.label, label); assert.equal(d.group, group); assert(d.perLane);
    assert(d.sample(0, {}).includes('strategy-value'));
    assert(T.content({ type, lane: 0 }, state(e, 1000)).html.includes('strategy-widget'));
    assert.equal(T.content({ type, lane: 7 }, state(e, 1000)).html, '');
  }
});
test('fuel range learns actual use, follows refuelling and survives snapshots and second-display transfer', () => {
  const e = race({ fuel });
  assert.match(read(e, 'fuelrange', 0).note, /Learning/);
  [10000, 20000, 30000].forEach(t => e.cross(0, t));
  assert.equal(read(e, 'fuelrange', 30000).value, '≈ 47.0 laps');
  e.block(0, 40000); e.tick(42000);
  assert.equal(read(e, 'fuelrange', 44000).value, '≈ 48.0 laps');
  const snap = e.snapshot(44000), restored = race({ fuel }); assert(restored.restore(snap));
  assert.equal(read(restored, 'fuelrange', 999999).value, '≈ 48.0 laps');
  const s = remote(e, 44000); assert.deepEqual(St.read('fuelrange', s.eng.cars[0], s), read(e, 'fuelrange', 44000));
  e.setInvalid(0, 0, true); e.setInvalid(0, 1, true); assert.match(read(e, 'fuelrange', 44000).note, /Learning/);
});
test('fuel samples are bounded and reindexed on lap removal', () => {
  const e = race({ fuel: { ...fuel, tank: 1000 } });
  for (let n = 1; n <= 25; n++) e.cross(0, n * 10000);
  assert.equal(e.cars[0].fuelSamples.length, 20);
  const sample = { ...e.cars[0].fuelSamples[0] }; e.removeLap(0, 0, true);
  assert.equal(e.cars[0].fuelSamples[0].lap, sample.lap - 1);
  assert.doesNotThrow(() => e.cross(0, 260000));
  e.fuel = null; assert.equal(read(e, 'fuelrange', 260001).note, 'Fuel system off');
});
test('gap to next driver uses the immediate opponent and escapes their name', () => {
  const e = race({ entries: [...entries, { lane: 2, driverName: 'C' }] });
  e.cross(0, 10000); e.cross(1, 11000); e.cross(2, 11500);
  assert.equal(read(e, 'gapnext', 12000, 2).value, '+0.500');
  assert.match(read(e, 'gapnext', 12000, 2).note, /Bjornie/);
  e.cars[1].driverName = '<img src=x onerror=alert(1)>';
  assert(!T.content({ type: 'gapnext', lane: 2 }, state(e, 12000)).html.includes('<img'));
  assert.equal(read(e, 'gapnext', 12000).value, 'LEADER');
});
test('the penalty value (another widget draws it) counts the penalties to serve down and then says so', () => {
  const e = held('manual', { penalty: E.penaltyConfig({ everyPoints: 5, everySeconds: 5 }) }); pit(e);
  e.cars[0].pending.push({ kind: 'stopgo', seconds: 5 }, { kind: 'drivethrough', seconds: 0 }); e.tick(12000);
  assert.equal(read(e, 'penaltyserve', 43000).value, '2 × 00:04.0');
  assert.match(read(e, 'penaltyserve', 43000).note, /drive-through/);
  e.tick(47000); assert.equal(read(e, 'penaltyserve', 47000).value, 'CLEAR');
  e.cars[0].pending.push({ kind: 'drivethrough', seconds: 0 });
  assert.equal(read(e, 'penaltyserve', 47000).value, 'PIT');
});
test('drawing widgets does not advance service, consume fuel, award penalties or alter recorded laps', () => {
  const e = held(); pit(e); const before = e.snapshot(18000);
  for (const [type] of St.DEFINITIONS) for (let n = 0; n < 5; n++) T.content({ type, lane: 0 }, state(e, 18000));
  assert.deepEqual(e.snapshot(18000), before);
  const old = structuredClone(before); delete old.cars[0].fuelSamples;
  const restored = held(); assert(restored.restore(old));
  assert.match(read(restored, 'fuelrange', 99999).note, /Learning/);
});
console.log(`${passed} STRATEGY WIDGET GROUPS PASSED`);
