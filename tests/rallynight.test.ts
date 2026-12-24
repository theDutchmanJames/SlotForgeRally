// The sums of the rally night (tools/qa/fixtures/night-sums.cts), which check the app without its own code, and whole nights without windows
// (night-drive.cts): the engine and the sums on the same crossings. Many more nights: node tools/node-ts.cts tools/qa/fixtures/night-drive.cts 300 1
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Sums = require('../tools/qa/fixtures/night-sums.cts'),
  { drive } = require('../tools/qa/fixtures/night-drive.cts');
type Any = any; // the rows of the night

const S = 1e6;
// the time our sums give one run; crossings: [role, seconds after the green or the arming, lane]
function timed(stage: number, crossings: [string, number, number?][], more: Any[] = [{}]) {
  const attempts = more.map((a, i) => ({ n: i + 1, kind: 'timed', end: 'finished', greenUs: 100 * S, armUs: 100 * S, ...a })),
    run = { runId: 'e7@' + stage, no: 7, stage, driverName: 'Lotte Visser', carName: 'Lancia 037', attempts, changes: [], crossings: crossings.map(([role, sec, lane]) => ({ attempt: attempts.length, role, lane, tUs: Math.round((100 + sec) * S), source: 'sim' })) }; // prettier-ignore
  return Sums.tally([run], []).cars.find((c: Any) => c.no === 7).times[stage - 1];
}

test('the sums of the night: a practice lap that ends before the stage is armed is not the flying start', () => {
  const laps: [string, number][] = [2.5, 11.36, 20.36, 29.08, 38.08].map(t => ['lap', t]);
  assert.equal(timed(4, laps), 35.58 * S);
  assert.equal(timed(4, [['lap', -0.01], ...laps]), 35.58 * S, 'reported after the arming, driven before it');
});
test('the sums of the night: a crossover whose start beam missed the car is timed from the green', () => {
  const rest: [string, number, number][] = [[11.83, 2], [23.86, 1], [35.5, 2], [47.53, 1]].map(([t, lane]) => ['lap', t, lane]); // prettier-ignore
  assert.equal(timed(3, [['lap', 0.25, 1], ...rest]), 47.53 * S);
  assert.equal(timed(3, rest), 47.53 * S);
});
test('the sums of the night: from point to point every press of the key is the next point, however quick; on a lap line it is not', () => {
  assert.equal(timed(5, [['next', 6.62], ['next', 7.12]]), 7.12 * S); // prettier-ignore
  assert.equal(timed(5, [['next', 6.62], ['next', 6.92]]), 6.92 * S); // prettier-ignore
  assert.equal(timed(1, [['lap', 0.3], ['next', 14], ['next', 14.2], ['next', 28], ['next', 42]]), 42 * S); // prettier-ignore
});
test('the sums of the night: the second jump start costs five seconds, but not when that attempt is void', () => {
  const laps: [string, number][] = [0.26, 14.17, 28.57, 46.54].map(t => ['lap', t]);
  const first = { end: 'jump', jump: { us: 1 } };
  assert.equal(timed(1, laps, [first, { jump: { us: 1 } }]), 51.54 * S);
  assert.equal(timed(1, laps, [first, { end: 'void', jump: { us: 1 } }, {}]), 46.54 * S);
});
test('whole nights: the engine and the sums give every car the same place, total and tie, before and after the correction', () => {
  // (these seeds are nights on which the sums were wrong before)
  for (const seed of [12, 28, 241, 261]) {
    const r = drive(seed);
    assert.deepEqual(r.before.app, r.before.sums, `seed ${seed}`);
    assert.deepEqual(r.after.app, r.after.sums, `seed ${seed}, with the tie`);
    assert.ok(r.after.app.some((x: string) => x.endsWith('true')), `seed ${seed}: there is a tie`); // prettier-ignore
  }
});
test('the sums of the night: after an early departure somebody said that the next crossing was the start, or a lap', () => {
  const laps: [string, number][] = [-2, 4, 15, 26, 37].map(t => ['lap', t]);
  assert.equal(timed(1, laps), 26 * S, 'nobody said anything: a lap');
  assert.equal(timed(1, laps, [{ startWas: 'start' }]), 37 * S);
  assert.equal(timed(1, laps, [{ startWas: 'lap' }]), 26 * S);
  const short: [string, number][] = [-2, 1.6, 5.2, 8.8, 12.4].map(t => ['lap', t]);
  assert.equal(timed(1, short), 12.4 * S);
  assert.equal(timed(1, short, [{ startWas: 'lap' }]), 8.8 * S);
});
test('the sums of the night: a stage whose clock runs from the departure', () => {
  const stages = [{ name: 'Climb', type: 'pointToPoint', lengthM: 9.8, splits: 1, clock: 'departure' }],
    time = (list: [string, number][], more: object = {}) => {
      const attempts = [{ n: 1, kind: 'timed', end: 'finished', greenUs: 100 * S, ...more }],
        crossings = list.map(([role, t]) => ({ attempt: 1, role, tUs: (100 + t) * S, source: 'sim' }));
      return Sums.tally([{ runId: 'e7@1', no: 7, stage: 1, driverName: 'Lotte Visser', carName: 'Lancia 037', attempts, changes: [], crossings }], [], stages).cars.find((c: Any) => c.no === 7).times[0]; // prettier-ignore
    };
  const back = (t: number): [string, number][] => [['start', -2], ['start', t], ['split1', 12], ['finish', 30]]; // prettier-ignore
  assert.equal(time([['start', 0.4], ['split1', 12], ['finish', 30]]), 29.6 * S); // prettier-ignore
  assert.deepEqual([time(back(1)), time(back(4)), time(back(4), { startWas: 'start' })], [29 * S, 30 * S, 26 * S]);
});
test('whole nights with early departures that cost a penalty: put back at once or late, or driven on; it is told, and the sums agree', () => {
  for (const seed of [1, 2]) {
    const r = drive(seed, false, true);
    assert.deepEqual(r.alarms, [], `seed ${seed}`);
    assert.deepEqual(r.before.app, r.before.sums, `seed ${seed}`);
    assert.deepEqual(r.after.app, r.after.sums, `seed ${seed}, after the correction`);
    for (const how of ['drove on', 'late'])
      assert.ok(
        [...r.lost.values()].some((x: Any) => x.how === how && x.said),
        `seed ${seed}: ${how}`
      );
  }
});
test('whole nights with changes: every car is called on every stage exactly once, and the ones that a group leaves behind are told', () => {
  // (late entries of drivers with a car in another group, a car withdrawn, one who comes late, another driver, a car called ahead)
  for (const seed of [1, 2]) {
    const r = drive(seed, false, false, true);
    assert.deepEqual(r.alarms, [], `seed ${seed}`);
    assert.ok(r.changed.log.filter((l: string) => l.includes('enters car')).length >= 2, r.changed.log.join('\n'));
    assert.equal(r.changed.withdrawn.length, 1);
    assert.deepEqual(r.before.app, r.before.sums, `seed ${seed}`);
    assert.deepEqual(r.after.app, r.after.sums, `seed ${seed}, after the correction`);
  }
});
test('whole nights with a start beam that misses every third car: it is always told, never asked for nothing, and the sums agree', () => {
  // (an even seed has a long loop on stage 2; somebody says "It was a lap" while the car drives, or after the run, or nobody says anything)
  for (const seed of [5, 6]) {
    const r = drive(seed, true),
      attempt = (id: string) => r.runs().find((x: Any) => x.runId === id.split('/')[0]).attempts.find((a: Any) => a.n === Number(id.split('/')[1])); // prettier-ignore
    assert.deepEqual(r.alarms, [], `seed ${seed}`);
    assert.deepEqual(r.before.app, r.before.sums, `seed ${seed}`);
    assert.deepEqual(r.after.app, r.after.sums, `seed ${seed}, after the correction`);
    const loops = [...r.lost].filter(([, x]: Any) => x.stage === 1 || (x.stage === 2 && seed === 6)),
      said = loops.filter(([, x]: Any) => x.said);
    assert.ok(said.length >= 3, `seed ${seed}: ${said.length} answered`);
    for (const [id, x] of loops) if (attempt(id).raw.length) assert.ok(x.told, `seed ${seed}, ${id}: it is asked`);
    for (const [id] of said) assert.equal(attempt(id).end, 'finished', `seed ${seed}, ${id}: a lap that is counted again is no max time`);
  }
});
