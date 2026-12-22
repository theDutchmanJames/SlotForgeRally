// App Settings > Calculations: the estimate preferences (renderer/estimates.ts) and their use by a race and its widgets, and the fuel levers (renderer/levers.ts)
// that the weather and the tyres work through.
const Est = require('../renderer/estimates.js'), Lv = require('../renderer/levers.js');
const RaceEngine = require('../renderer/engine.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

ok('the median is the middle lap (or between the two middle ones), the average the mean of the laps',
  Est.pace('median', [10000, 10100, 20000, 10200]) === 10150 && Est.pace('median', [3000, 1000, 2000]) === 2000 && near(Est.pace('average', [10000, 10100, 20000, 10200]), 12575));
ok('a history window counts the last laps only, and a minimum number of laps is waited for',
  Est.pace('average', [50000, 10000, 12000], { window: 2, minimum: 2 }) === 11000 && Est.pace('average', [10000], { minimum: 2 }) === 0 && Est.pace('median', [], {}) === 0 && Est.pace('median', null) === 0);
ok('values that are no lap time are left out', Est.pace('average', [NaN, Infinity, 0, -1, 10000, 12000], { minimum: 2 }) === 11000);
ok('the preferences are cleaned: an unknown method is the standard one, the fuel history is 0 or 3 to 20 laps',
  JSON.stringify(Est.policy()) === JSON.stringify({ gapMethod: 'median', gapWindow: 0, fuelMethod: 'average', fuelWindow: 0 })
  && Est.policy({ gapMethod: 'other', fuelWindow: 999 }).fuelWindow === 20 && Est.policy({ gapMethod: 'other' }).gapMethod === 'median'
  && Est.policy({ fuelWindow: 1 }).fuelWindow === 3 && Est.policy({ gapWindow: 4.4 }).gapWindow === 4);
ok('a race gets the preferences of App Settings', Est.settings({ raceEstimates: { gapMethod: 'average' } }).estimates.gapMethod === 'average' && Est.settings({}).estimates.gapMethod === 'median');

ok('the levers: a percentage changes the fuel per lap, the refuelling and (when it is on) the tank, for each lever that is on',
  JSON.stringify(Lv.mix([[-20, { use: true, rate: true, tank: false }]])) === JSON.stringify({ use: 1.2, rate: 0.8, tank: 1 })
  && JSON.stringify(Lv.mix([[10, { use: false, rate: true, tank: true }]])) === JSON.stringify({ use: 1, rate: 1.1, tank: 1.1 }));
ok('...the sources are added up lever by lever, never past 90%, and nothing on or 0 changes nothing',
  near(Lv.mix([[-20, { use: true, rate: true }], [10, { use: true, rate: false }]]).use, 1.1) && Lv.mix([[-80, { use: true }], [-80, { use: true }]]).use === 1.9
  && JSON.stringify(Lv.mix([[0, { use: true }], [-50, null]])) === JSON.stringify({ use: 1, rate: 1, tank: 1 }) && JSON.stringify(Lv.mix(null)) === JSON.stringify({ use: 1, rate: 1, tank: 1 }));

const Strategy = require('../renderer/strategywidgets'), Timing = require('../renderer/timing'), Tw = require('../renderer/tyrewear');
const race = (more: Record<string, unknown> = {}) => {
  const e = RaceEngine.createRace({ type: 'race', laps: 100, entries: [{ lane: 0, driverName: 'A' }], fuel: { on: true, tank: 100, perLap: 2, rate: 5 }, tyrewear: Tw.clean({ effect: 'off', zero: 'none', setsMode: 'none' }), ...more });
  e.start(0); e.cars[0].started = true; return e;
};
{ const e = race(), c = e.cars[0]; c.laps = [10000, 11000, 12000, 13000]; c.fuel = 30; c.fuelSamples = [1, 2, 3, 10].map((used, lap) => ({ used, lap }));
  e.cfg.calculations = { estimates: { fuelMethod: 'median', fuelWindow: 3 } };
  ok('Fuel Range uses the saved median and history override', Strategy.read('fuelrange', c, { eng: e, now: 0 }, { sampleLaps: 20 }).value === '≈ 10.0 laps');
  c.invalid = [3]; ok('invalidated consumption samples are excluded', Strategy.read('fuelrange', c, { eng: e, now: 0 }).value === '≈ 15.0 laps'); }
{ const leader = { laps: [10000, 10000, 40000], lane: 0 }, car = { laps: [], lane: 1 }; const rows = [{ car: leader, pos: 1 }, { car, pos: 2, gapMs: 10000 }];
  const s = { setup: { sessionType: 'race' }, eng: { cars: [leader, car], cfg: { calculations: { estimates: { gapMethod: 'average' } } }, gapInfo: () => [] }, standings: () => rows, rowOf: (c: object) => rows.find(r => r.car === c) };
  ok('fractional gap uses chosen average without altering the authoritative time gap', Timing.gapLaps(s, car) === '+0.5 laps' && rows[1].gapMs === 10000);
  s.eng.cfg.calculations.estimates = { gapMethod: 'median' }; ok('default median gap remains available', Timing.gapLaps(s, car) === '+1.0 lap'); }
global.RaceEngine = RaceEngine; global.Stats = require('../renderer/stats');
{ const LS = require('../renderer/liveshare');
  const e = race({ calculations: { estimates: Est.policy({ fuelMethod: 'median', fuelWindow: 3, gapMethod: 'average', gapWindow: 4 }) } });
  for (const at of [10000, 21000, 33000]) e.cross(0, at);
  const before = e.snapshot(33000), r = RaceEngine.createRace(e.cfg);
  ok('recovery keeps the estimate preferences and does not charge consumption again', r.restore(before) && r.cars[0].fuel === e.cars[0].fuel && r.cars[0].twLife === e.cars[0].twLife && r.cfg.calculations.estimates.gapWindow === 4);
  const s = { raceId: 'estimates', eng: e, now: 33000, lanes: 1, setup: { sessionType: 'race' }, track: {}, layout: { widgets: [] }, phase: 'running', base: { personal: new Map(), track: Infinity }, flash: new Map(), bestBy: new Map(), bestAll: Infinity }, v = LS.viewer();
  v.feedStatic(JSON.parse(JSON.stringify(LS.packStatic(s)))); v.feedDynamic(JSON.parse(JSON.stringify(LS.sender().pack(s, s.now))), s.now);
  ok('a second screen receives the estimate preferences', v.engine().cfg.calculations.estimates.gapWindow === 4 && v.engine().cfg.calculations.estimates.fuelMethod === 'median');
  ok('Fuel Range matches on authoritative, recovered and shared engines', Strategy.read('fuelrange', e.cars[0], { eng: e, now: 33000 }).value === Strategy.read('fuelrange', r.cars[0], { eng: r, now: 33000 }).value && Strategy.read('fuelrange', v.engine().cars[0], { eng: v.engine(), now: 33000 }).value === Strategy.read('fuelrange', e.cars[0], { eng: e, now: 33000 }).value);
}
console.log(fails ? `${fails} CALCULATION TESTS FAILED` : 'ALL CALCULATION TESTS PASSED');
process.exit(fails ? 1 : 0);
