// SlotForge Rally engine: the timing of one attempt from its raw crossings (renderer/rally/run.ts), with the reference runs of DATA.md.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const R = require('../renderer/rally/run.js'),
  S = require('../renderer/rally/stage.js'),
  U = require('../renderer/rally/units.js');
const G = 5000000;
interface Raw {
  role: string;
  tUs: number;
  source: string;
  lane?: number;
}
const at = (role: string, sec: number, lane?: number): Raw => ({
  role,
  tUs: G + Math.round(sec * 1e6),
  source: 'board:A',
  ...(lane ? { lane } : {})
});
const attempt = (raw: Raw[], more: object = {}) => ({ n: 1, kind: 'timed', raw, end: 'open', notes: [], wall: 0, greenUs: G, ...more });
const cfg = (stage: object, overrides: object = {}) => S.cfgFor({ ...stage, overrides });
const LOOP = { type: 'lapLoop', laps: 3 },
  QUARRY = { type: 'pointToPoint', splits: 2, name: 'Quarry Climb' },
  TWIN = { type: 'crossover', laps: 2, name: 'Twin Ridge' };
const sec = (us: number) => us / 1e6;

test('lap loop standing behind: the departure is not a lap', () => {
  const t = R.derive(attempt([at('lap', 0.21), at('lap', 14.2), at('lap', 28.1), at('lap', 41.86)]), cfg(LOOP));
  assert.equal(t.end, 'finished');
  assert.deepEqual([t.startUs, t.startBy, t.departureUs, t.reactionUs], [G, 'green', G + 210000, 210000]);
  assert.deepEqual(t.laps.map((l: { us: number }) => sec(l.us)), [14.2, 13.9, 13.76]); // prettier-ignore
  assert.equal(t.measuredUs, 41860000);
});

test('standing past: the first crossing ends lap 1', () => {
  const t = R.derive(attempt([at('lap', 14.2), at('lap', 28.1), at('lap', 41.86)]), cfg(LOOP, { run: { standingLine: 'past' } }));
  assert.equal(t.departureUs, undefined);
  assert.equal(t.laps.length, 3);
  assert.equal(t.measuredUs, 41860000);
});

test('standing start timed from the departure', () => {
  const c = cfg(QUARRY, { run: { standingClockFrom: 'departure' } });
  const t = R.derive(attempt([at('start', 0.214), at('split1', 8.42), at('split2', 17.95), at('finish', 26.31)]), c);
  assert.deepEqual([t.startBy, t.startUs, t.measuredUs], ['departure', G + 214000, 26096000]);
  const early = R.derive(attempt([at('start', -0.3), at('finish', 26)]), c);
  assert.equal(early.measuredUs, 26000000, 'a jump that runs on is timed from green');
  const none = R.derive(attempt([at('split1', 8), at('split2', 17), at('finish', 26)]), c);
  assert.deepEqual([none.measuredUs, none.flags.includes('noDeparture')], [26000000, true]);
});

test('flying start: the first crossing starts the clock', () => {
  // DATA: car 12 Sanne de Vries, Stage 4 Snow Pass
  const c = cfg({ type: 'lapLoop', laps: 4 }, { run: { startType: 'flying' } });
  const raw = [at('lap', 0), at('lap', 12.1), at('lap', 23.96), at('lap', 36.1), at('lap', 48.21)];
  const fly = (r: Raw[]) => R.derive(attempt(r, { greenUs: undefined, armUs: G - 3000000 }), c);
  const live = fly(raw.slice(0, 3));
  assert.equal(live.end, 'open');
  assert.deepEqual(live.laps.map((l: { us: number; cumUs: number }) => [sec(l.us), sec(l.cumUs)]), [[12.1, 12.1], [11.86, 23.96]]); // prettier-ignore
  const t = fly(raw);
  assert.deepEqual([t.startBy, t.measuredUs, sec(t.laps[2].us), sec(t.laps[3].us)], ['crossing', 48210000, 12.14, 12.11]);
  assert.equal(t.departureUs, undefined);
});

test('point-to-point splits and sectors', () => {
  // DATA: car 7 Lotte Visser on Stage 2 Quarry Climb, against car 3 Pieter Jansen
  const lotte = R.derive(attempt([at('start', 0.214), at('split1', 8.42), at('split2', 17.95), at('finish', 26.31248)]), cfg(QUARRY));
  const pieter = R.derive(attempt([at('start', 0.2), at('split1', 8.27), at('split2', 17.64), at('finish', 25.83)]), cfg(QUARRY));
  assert.deepEqual(lotte.splits.map((s: { cumUs: number; sectorUs: number }) => [sec(s.cumUs), sec(s.sectorUs)]), [[8.42, 8.42], [17.95, 9.53]]); // prettier-ignore
  assert.equal(U.fmt(lotte.finishSectorUs), '8.36');
  assert.equal(lotte.measuredUs, 26312480);
  assert.equal(U.fmt(lotte.measuredUs), '26.31');
  assert.equal(lotte.reactionUs, 214000);
  assert.deepEqual(R.deltas(lotte, pieter).map((d: { key: string; deltaUs: number }) => [d.key, U.fmtGap(d.deltaUs)]), [['L1S1', '+0.15'], ['L1S2', '+0.31'], ['F', '+0.48']]); // prettier-ignore
});

test('the projected time follows the last delta', () => {
  const c = cfg({ type: 'lapLoop', laps: 4 }, { run: { startType: 'flying' } });
  const fly = (...s: number[]) => R.derive(attempt(s.map(x => at('lap', x)), { greenUs: undefined, armUs: 0 }), c); // prettier-ignore
  const lotte = fly(0, 12, 23.83, 35.7, 47.66),
    sanne = fly(0, 12.1, 23.96);
  assert.equal(R.projected(sanne, lotte, 47660000), 47790000);
  assert.equal(R.projected(fly(0), lotte, 47660000), null);
});

test('crossover double laps from alternating lanes', () => {
  // DATA/spec: car 5 Bram Mulder on Stage 3: 12.960, 26.070, 39.090, 52.184
  const t = R.derive(
    attempt([at('lap', 0.2, 1), at('lap', 12.96, 2), at('lap', 26.07, 1), at('lap', 39.09, 2), at('lap', 52.184, 1)]),
    cfg(TWIN)
  );
  assert.equal(t.end, 'finished');
  assert.equal(t.measuredUs, 52184000);
  assert.deepEqual(t.laps.map((l: { us: number }) => sec(l.us)), [26.07, 26.114]); // prettier-ignore
  assert.deepEqual(t.halves.map((h: { lap: number; lane: number; on: number; us: number }) => [h.lap, h.lane, h.on, sec(h.us)]), [[1, 2, 1, 12.96], [1, 1, 2, 13.11], [2, 2, 1, 13.02], [2, 1, 2, 13.094]]); // prettier-ignore
  assert.deepEqual(t.splits.map((s: { lap: number; cumUs: number }) => [s.lap, sec(s.cumUs)]), [[1, 12.96], [2, 39.09]]); // prettier-ignore
  assert.deepEqual(t.flags, []);
});

test('crossover missed beam counts a missed half-lap and flags beamMiss', () => {
  // the beam of lane 2 misses the car at 39.09
  const t = R.derive(attempt([at('lap', 0.2, 1), at('lap', 12.96, 2), at('lap', 26.07, 1), at('lap', 52.184, 1)]), cfg(TWIN));
  assert.deepEqual([t.end, t.measuredUs, t.flags], ['finished', 52184000, ['beamMiss']]);
  assert.deepEqual(t.halves.map((h: { us: number | null; missed?: boolean }) => [h.us === null ? null : sec(h.us), !!h.missed]), [[12.96, false], [13.11, false], [null, true], [null, false]]); // prettier-ignore
  assert.equal(sec(t.laps[1].us), 26.114, 'the double lap is still known');
  // the last beam misses: the lap count is right, but there is no finish time
  const lost = R.derive(attempt([at('lap', 0.2, 1), at('lap', 13, 2), at('lap', 26, 1), at('lap', 39, 2), at('lap', 65, 2)]), cfg(TWIN));
  assert.equal(lost.end, 'open');
  assert.ok(lost.flags.includes('finishMissed'));
});

test('missing split still finishes and flags missingSplit', () => {
  const t = R.derive(attempt([at('start', 0.2), at('split1', 8.4), at('finish', 27.1)]), cfg(QUARRY));
  assert.deepEqual([t.end, t.measuredUs, t.flags], ['finished', 27100000, ['missingSplit']]);
  assert.equal(t.finishSectorUs, undefined);
  const quiet = R.derive(attempt([at('start', 0.2), at('finish', 27.1)]), cfg(QUARRY, { timing: { splits: 'none' } }));
  assert.deepEqual(quiet.flags, []);
});

test('split out of order is flagged', () => {
  const t = R.derive(attempt([at('start', 0.2), at('split2', 8.4), at('split1', 17), at('finish', 26)]), cfg(QUARRY));
  assert.ok(t.flags.includes('order'));
  assert.equal(t.splits.length, 2);
  assert.equal(t.end, 'finished');
  const twice = R.derive(attempt([at('start', 0.2), at('split1', 8), at('split1', 9), at('split2', 17), at('finish', 26)]), cfg(QUARRY));
  assert.ok(twice.flags.includes('duplicateSplit'));
  assert.equal(twice.splits.length, 2);
});

test('derive does not depend on arrival order', () => {
  const raw = [at('lap', 0.2, 1), at('lap', 12.96, 2), at('lap', 12.98, 2), at('lap', 26.07, 1), at('lap', 39.09, 2), at('lap', 52.184, 1), { ...at('next', 26.5), source: 'keyboard' }]; // prettier-ignore
  const want = R.derive(attempt(raw), cfg(TWIN));
  for (let k = 1; k < raw.length; k++) {
    const turned = [...raw.slice(k), ...raw.slice(0, k)];
    assert.deepEqual(R.derive(attempt(turned), cfg(TWIN)), want);
    assert.deepEqual(R.derive(attempt([...turned].reverse()), cfg(TWIN)), want);
  }
  assert.equal(want.measuredUs, 52184000);
});

test('max time: exactly the limit is a finish, one µs more is not', () => {
  const last = (us: number) => R.derive(attempt([at('start', 0.2), { role: 'finish', tUs: G + us, source: 'x' }]), cfg(QUARRY));
  assert.deepEqual([last(120000000).end, last(120000000).measuredUs], ['finished', 120000000]);
  assert.deepEqual([last(120000001).end, last(120000001).measuredUs], ['maxTime', 120000000]);
  const dnf = R.derive(attempt([at('start', 0.2), at('finish', 121)]), cfg(QUARRY, { run: { atMaxTime: 'dnf' } }));
  assert.deepEqual([dnf.end, dnf.measuredUs], ['dnf', undefined]);
});

test('a stop by hand is the finish, marked manual unless the stage finishes by hand', () => {
  const stop = { stopUs: G + 26000000 };
  const raw = [at('start', 0.2), at('split1', 8), at('split2', 17), at('finish', 27)];
  const t = R.derive(attempt(raw, stop), cfg(QUARRY));
  assert.deepEqual([t.end, t.measuredUs, t.manual], ['finished', 26000000, true]);
  assert.equal(R.derive(attempt(raw, stop), cfg({ ...QUARRY, finishByHand: true })).manual, false);
});

test('manual start from the desk or a key', () => {
  const c = cfg(QUARRY, { run: { startType: 'manual' } });
  const desk = R.derive(attempt([at('finish', 26)], { greenUs: undefined, manualUs: G }), c);
  assert.deepEqual([desk.startBy, desk.measuredUs, desk.manual], ['manual', 26000000, false]);
  const key = R.derive(attempt([{ ...at('next', 0), source: 'keyboard' }, at('finish', 26)], { greenUs: undefined }), c);
  assert.deepEqual([key.startBy, key.measuredUs, key.manual], ['manual', 26000000, true]);
});

test('practice laps and practice runs', () => {
  const p = R.practice({ ...attempt([at('lap', 1), at('lap', 14), at('lap', 27.5)]), greenUs: undefined, armUs: G }, cfg(LOOP));
  assert.deepEqual([p.done, p.laps.map((l: { us: number }) => sec(l.us))], [true, [13, 13.5]]);
  const q = R.practice(
    { ...attempt([at('start', 1), at('split1', 9), at('finish', 27), at('start', 40)]), greenUs: undefined, armUs: G },
    cfg(QUARRY)
  );
  assert.deepEqual([q.done, q.inRun, q.laps.length, sec(q.laps[0].us)], [false, true, 1, 26]);
  const long = R.practice({ ...attempt([at('lap', 1), at('lap', 200), at('lap', 420)]), greenUs: undefined, armUs: G }, cfg(LOOP));
  assert.equal(long.done, true, 'practice has no max time');
});
