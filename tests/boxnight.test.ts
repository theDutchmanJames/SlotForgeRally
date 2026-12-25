// An evening on the lap counters, from the call of the car to its accepted result: a DS on two stages and a Trackmate on a third, through the real links,
// the devices, the stage sources and Hall Control; with a restart, a crossing that got lost and a cable that came loose in the middle of a run.
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict');
const H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Src = require('../renderer/stagesources.js'),
  D = require('../renderer/devices.js'),
  LapBoxes = require('../renderer/lapboxes.js'),
  Ds = require('../renderer/dstiming.js'),
  DsSim = require('../renderer/dssim.js'),
  Trackmate = require('../renderer/trackmate.js'),
  Hardware = require('../renderer/hardware.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0),
  sum = (l: number[]) => l.reduce((a, b) => a + b, 0),
  open: Any[] = [];
let ms = 1000; // the computer's steady clock
performance.now = () => ms;
let settings: Any = { dsType: 'ds200', tmLanes: 2 };
const ds = Ds.createLink({ now: () => ms }),
  tm = Trackmate.createLink({ now: () => ms });
D.register(LapBoxes.ds({ link: ds, settings: () => settings, lanes: Ds.lanes, typeName: Hardware.dsTypeName }));
D.register(LapBoxes.trackmate({ link: tm, settings: () => settings, laneMap: Trackmate.laneMap }));
after(() => Promise.all(open.map(s => s.stop())));

function evening(run: Any = {}) {
  const base = Demo.event(T0),
    event = { ...base, overrides: { run } },
    hall = H.create({ event, nowUs: 0, wall: T0 }),
    store = Store.memory(),
    began = ms;
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: () => null, mayChange: (n: number) => s.mayChange(n), changed: () => s.rewire() }); // prettier-ignore
  settings = { dsType: 'ds200', tmLanes: 2 };
  const list = event.stages.map(Tm.own);
  for (const [stage, device] of [
    [4, 'ds'],
    [1, 'ds'],
    [3, 'trackmate']
  ] as [number, string][]) {
    settings = { ...settings, stageSources: Src.assign(settings, list[stage - 1], { device, flying: true }, list) };
    settings = { ...settings, stageSources: Src.patch(settings, list[stage - 1], { tested: 1 }) };
  }
  ds.setConnected(true, 'ds200');
  tm.setConnected(true);
  const s: Any = Run.create({ hall, clock: Run.clock({ wall: T0, us: 0, steady: () => ms - began }), store, timing: { settings: () => settings } }); // prettier-ignore
  s.start();
  open.push(s);
  // ---- the two boxes, as they talk ----
  let seq = 0,
    tick = 0;
  const lastAt = [0, 0],
    counter = [0, 0],
    text = (t: string) => tm.feed(Array.from(t, x => x.charCodeAt(0)));
  let tmOn = true;
  // time goes by; the Trackmate ticks every 200 ms
  const wait = (howLong: number) => {
    for (let left = howLong; left > 0;) {
      const step = Math.min(20 - (tick % 20), left);
      ms += step;
      tick += step;
      left -= step;
      if (tick >= 200) {
        if (tmOn) text('200\n\r');
        tick = 0;
      }
      s.tick();
    }
  };
  // a car over a lane of the DS (the box sends the lap itself); lost: the frame does not get through
  const dsPass = (lane: number, lost = false) => {
    const lap = ms - lastAt[lane - 1],
      first = !lastAt[lane - 1];
    lastAt[lane - 1] = ms;
    counter[lane - 1] = first ? 0 : counter[lane - 1] + 1;
    const f = DsSim.frame({ model: 'ds200', seq: ++seq % 256, lane, counter: counter[lane - 1], ...(first ? { marker: true } : { ms: lap }) }); // prettier-ignore
    if (!lost) ds.feed(f);
    s.tick();
  };
  const tmPass = (letter: string) => {
    if (tick && tmOn) text(tick + '\n\r');
    tick = 0;
    if (tmOn) text(letter);
    s.tick();
  };
  const stateOf = (n: number) => hall.desk(n).data.state;
  const call = (n: number) => {
    const o = s.command(n, 'next');
    assert.equal(o.error, undefined);
    wait(3000);
    assert.equal(s.command(n, 'arm').error, undefined);
    assert.equal(stateOf(n), 'Ready');
    wait(1500);
    return hall.desk(n).data.entryId;
  };
  const resultOf = (n: number, id: string) => hall.results().find((r: Any) => r.entryId === id && r.stage === n);
  return { s, hall, store, wait, dsPass, tmPass, stateOf, call, resultOf, cable: (on: boolean) => (tmOn = on) };
}

test('four cars on each stage: every result is exactly what the boxes measured, and only complete runs are finished', async () => {
  const e = evening();
  assert.deepEqual([4, 1, 3].map(n => e.s.scene(n).source(n).id), ['ds', 'ds', 'trackmate']); // prettier-ignore
  for (let car = 0; car < 4; car++) {
    const laps4 = [9120, 8870, 8990 + car, 9310],
      laps1 = [12010 + 7 * car, 11980, 12440],
      four = e.call(4);
    e.dsPass(1);
    assert.equal(e.stateOf(4), 'Running', `car ${car}`);
    for (const l of laps4) (e.wait(l), e.dsPass(1));
    assert.equal(e.stateOf(4), 'Finished');
    const one = e.call(1);
    e.dsPass(2);
    for (const l of laps1) (e.wait(l), e.dsPass(2));
    // the cooling-down lap is nobody's time
    e.wait(9000);
    e.dsPass(1);
    const half = [6030, 5980, 6110 + car, 6200],
      three = e.call(3);
    for (const [i, l] of [0, ...half].entries()) (e.wait(l), e.tmPass(i % 2 ? 'B' : 'A'));
    for (const n of [4, 1, 3]) {
      assert.equal(e.stateOf(n), 'Finished', `stage ${n}, car ${car}`);
      assert.equal(e.s.command(n, 'accept').error, undefined);
    }
    assert.equal(e.resultOf(4, four).measuredUs, sum(laps4) * 1000);
    assert.equal(e.resultOf(1, one).measuredUs, sum(laps1) * 1000);
    assert.equal(e.resultOf(3, three).measuredUs, sum(half) * 1000);
    assert.deepEqual([4, 1, 3].map((n, i) => e.resultOf(n, [four, one, three][i]).flags || []), [[], [], []]); // prettier-ignore
  }
  await e.s.saved();
  assert.equal(e.hall.results().filter((r: Any) => r.accepted && r.status === 'ok').length, 12);
});

test('a restart on a DS: the laps of the run before do not count in the new one', () => {
  const e = evening({ restartsAllowed: 1 }),
    id = e.call(4);
  e.dsPass(1);
  for (const l of [9100, 9050]) (e.wait(l), e.dsPass(1));
  assert.equal(e.s.command(4, 'restart', { reason: 'Other car on the track' }).error, undefined);
  if (e.stateOf(4) !== 'Ready') assert.equal(e.s.command(4, 'arm').error, undefined);
  e.wait(4000);
  const laps = [9010, 9020, 9030, 9040];
  e.dsPass(1);
  assert.equal(e.stateOf(4), 'Running');
  for (const l of laps) (e.wait(l), e.dsPass(1));
  e.s.command(4, 'accept');
  assert.deepEqual([e.resultOf(4, id).status, e.resultOf(4, id).measuredUs], ['ok', sum(laps) * 1000]);
});

test('a crossing the computer did not get from the DS is said on the desk', () => {
  const e = evening();
  e.call(4);
  e.dsPass(1);
  e.wait(9000);
  e.dsPass(1);
  e.wait(9100);
  e.dsPass(1, true);
  e.wait(9200);
  e.dsPass(1);
  assert.match(e.s.scene(4).message(4)?.text || '', /missed|lost/i);
});

test('the cable of a box comes loose during a run and goes back in: the laps after it count again and the time is right', () => {
  const e = evening();
  const id = e.call(3);
  e.tmPass('A');
  e.wait(6000);
  e.tmPass('B');
  // out for two seconds between two crossings
  e.cable(false);
  tm.setConnected(false);
  e.wait(2000);
  assert.equal(e.s.scene(3).source(3).state, 'bad');
  tm.setConnected(true);
  e.cable(true);
  e.wait(4100);
  e.tmPass('A');
  e.wait(6050);
  e.tmPass('B');
  e.wait(6070);
  e.tmPass('A');
  assert.equal(e.stateOf(3), 'Finished');
  e.s.command(3, 'accept');
  const r = e.resultOf(3, id);
  assert.equal(r.status, 'ok');
  assert.ok(Math.abs(r.measuredUs - 24220000) <= 30000, `the computer's clock bridges the gap: ${r.measuredUs}`);
});
