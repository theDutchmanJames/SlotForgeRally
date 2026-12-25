// What can go wrong on an evening with a lap counter, and what the desk makes of it: a marshal's button for several stages, splits nobody can see, a car on
// the start sensor, a lap that got lost, a DS that is stopped on the box, that numbers its laps oddly, that talks at another speed or that says nothing;
// and a Trackmate that times a stage from point to point. Through the real links, the devices, the stage sources and Hall Control.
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
  Damage = require('../renderer/rally/systems/damage.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0),
  open: Any[] = [];
let ms = 1000; // the computer's steady clock
performance.now = () => ms;
let settings: Any = {},
  bytes = 0;
const ds = Ds.createLink({ now: () => ms }),
  tm = Trackmate.createLink({ now: () => ms });
D.register(LapBoxes.ds({ link: ds, settings: () => settings, lanes: Ds.lanes, typeName: Hardware.dsTypeName, received: () => bytes }));
D.register(LapBoxes.trackmate({ link: tm, settings: () => settings, laneMap: Trackmate.laneMap }));
after(() => Promise.all(open.map(s => s.stop())));

function evening(on: [number, string][], o: { run?: Any; stages?: (s: Any) => Any } = {}) {
  const base = Demo.event(T0),
    event = { ...base, overrides: { run: o.run || {} }, stages: base.stages.map(o.stages || ((s: Any) => s)) },
    hall = H.create({ event, nowUs: 0, wall: T0 }),
    began = ms;
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: () => null, mayChange: (n: number) => s.mayChange(n), changed: () => s.rewire() }); // prettier-ignore
  settings = { dsType: 'ds200', tmLanes: 8 };
  const list = event.stages.map(Tm.own);
  for (const [stage, device] of on) {
    settings = { ...settings, stageSources: Src.assign(settings, list[stage - 1], { device, flying: o.run?.startType !== 'standing' }, list) };
    settings = { ...settings, stageSources: Src.patch(settings, list[stage - 1], { tested: 1 }) };
  }
  ds.setConnected(false);
  tm.setConnected(false);
  ds.setConnected(true, 'ds200');
  tm.setConnected(true);
  const s: Any = Run.create({ hall, clock: Run.clock({ wall: T0, us: 0, steady: () => ms - began }), store: Store.memory(), timing: { settings: () => settings } }); // prettier-ignore
  s.start();
  open.push(s);
  let tick = 0,
    seq = 0;
  const text = (t: string) => tm.feed(Array.from(t, x => x.charCodeAt(0)));
  const wait = (howLong: number, on = '') => {
    for (let left = howLong; left > 0;) {
      const step = Math.min(20 - (tick % 20), left);
      ms += step;
      tick += step;
      left -= step;
      if (tick >= 200) {
        text('200\n\r' + on); // (a car that stands on a sensor: its letter comes again and again)
        tick = 0;
      }
      s.tick();
    }
  };
  const tmPass = (letter: string) => {
    if (tick) text(tick + '\n\r');
    tick = 0;
    text(letter);
    s.tick();
  };
  const dsLap = (lane: number, counter: number, lap: number | null) => {
    ds.feed(DsSim.frame({ model: 'ds200', seq: ++seq % 256, lane, counter, ...(lap === null ? { marker: true } : { ms: lap }) }));
    s.tick();
  };
  // a button on the box itself: the same frame with kind 0 and the code of the button
  const dsButton = (code: number) => {
    const f: Uint8Array = DsSim.frame({ model: 'ds200', seq: 1, lane: 1, counter: 0, ms: 1 });
    f[7] = 0;
    f[8] = code;
    f[18] = f.slice(1, 18).reduce((a, b) => a + b, f[19]) & 255;
    ds.feed(f);
    s.tick();
  };
  const text1 = (n: number) => s.scene(n).message(n)?.text || '';
  const stateOf = (n: number) => hall.desk(n).data.state;
  const call = (n: number) => {
    assert.equal(s.command(n, 'next').error, undefined);
    wait(3000);
    assert.equal(s.command(n, 'arm').error, undefined);
    assert.equal(stateOf(n), 'Ready');
    wait(1500);
    return hall.desk(n).data.entryId;
  };
  const resultOf = (n: number, id: string) => hall.results().find((r: Any) => r.entryId === id && r.stage === n);
  return { s, hall, wait, tmPass, dsLap, dsButton, says: text1, stateOf, call, resultOf };
}

test('the Trackcall button with two cars driving: both are held and nobody gets max time; with one car it does what the rulebook says', () => {
  const e = evening([[1, 'trackmate'], [4, 'trackmate']], { run: { marshalButton: 'maxTime' } }); // prettier-ignore
  const a = e.call(1),
    b = e.call(4);
  e.tmPass('A');
  e.wait(500);
  e.tmPass('B');
  assert.deepEqual([e.stateOf(1), e.stateOf(4)], ['Running', 'Running']);
  e.wait(4000);
  e.tmPass('W');
  assert.deepEqual([e.stateOf(1), e.stateOf(4)], ['Running', 'Running'], 'no run is over');
  assert.deepEqual([e.hall.desk(1).data.held, e.hall.desk(4).data.held], [true, true]);
  for (const n of [1, 4]) assert.match(e.says(n), /button of stages 1 and 4/);
  assert.ok(![a, b].some(id => [1, 4].some(n => e.resultOf(n, id)?.status === 'maxTime')));

  // a car that practises on another stage may be the one that is meant
  const p = evening([[1, 'trackmate'], [4, 'trackmate']], { run: { marshalButton: 'maxTime' } }); // prettier-ignore
  p.call(1);
  p.tmPass('A');
  p.s.command(4, 'next');
  if (p.stateOf(4) !== 'Practice') p.s.command(4, 'practice');
  assert.equal(p.stateOf(4), 'Practice');
  p.wait(1000);
  p.tmPass('W');
  assert.deepEqual([p.stateOf(1), p.hall.desk(1).data.held], ['Running', true]);

  const one = evening([[1, 'trackmate'], [4, 'trackmate']], { run: { marshalButton: 'maxTime' } }); // prettier-ignore
  one.call(1);
  one.tmPass('A');
  one.wait(4000);
  one.tmPass('W');
  assert.notEqual(one.stateOf(1), 'Running', 'one car: it is clear who is meant');
});

test('a stage with splits on a lap counter: no run waits for a split, the backup key counts laps, and the splits come back with their sensors', () => {
  const e = evening([[4, 'ds']], { stages: s => (s.stage === 4 ? { ...s, splits: 1 } : s) });
  assert.equal(e.hall.cfgOf(4).run.splits || 0, 0);
  e.call(4);
  e.dsLap(1, 0, null);
  for (let i = 1; i <= 2; i++) (e.wait(9000), e.dsLap(1, i, 9000));
  ds.setConnected(false);
  for (let i = 3; i <= 4; i++) (e.wait(9000), e.s.key(4));
  assert.equal(e.stateOf(4), 'Finished', 'the key is the lap line, not a split');
  assert.deepEqual((e.hall.desk(4).data.timing?.flags || []).filter((f: string) => /split/i.test(f)), []); // prettier-ignore
  const own = { ...Tm.own(e.hall.event().stages[3]) };
  assert.equal(own.splits, 1, 'what the organiser asked for is kept');
  assert.ok(Src.check(own, settings.stageSources[own.id], { settings }).some((i: Any) => /Split 1.*not timed/.test(i.text)));
  assert.equal(Src.apply(own, { device: 'keyboard', roles: [] }, { inputs: 'next' }).splits, 1);
});

test('a Trackmate times a stage from point to point with its splits: every time is what its own clock measured', () => {
  const e = evening([[2, 'trackmate']]);
  assert.deepEqual(
    settings.stageSources['demo-quarry-climb'].roles.map((r: Any) => [r.role, r.input]),
    [['start', 'lane:1'], ['split1', 'lane:2'], ['split2', 'lane:3'], ['finish', 'lane:4'], ['marshal', 'call']] // prettier-ignore
  );
  const id = e.call(2);
  for (const [i, l] of [0, 3110, 2870, 4025].entries()) (e.wait(l), e.tmPass('ABCD'[i]));
  assert.equal(e.stateOf(2), 'Finished');
  assert.equal(e.s.command(2, 'accept').error, undefined);
  assert.equal(e.resultOf(2, id).measuredUs, 10005000);
  assert.deepEqual(e.resultOf(2, id).splits, [3110000, 5980000]);
});

test('a car that waits on the start sensor of a Trackmate is said before it goes, and that its start was missed when it went', () => {
  const e = evening([[2, 'trackmate']]);
  e.s.command(2, 'next');
  e.tmPass('A');
  e.wait(3000, 'A');
  assert.equal(e.s.command(2, 'arm').error, undefined);
  e.s.tick();
  assert.match(e.says(2), /stands on the start sensor/);
  e.wait(2000);
  assert.match(e.says(2), /start sensor is free/);
  e.tmPass('A');
  assert.equal(e.stateOf(2), 'Running', 'before the sensor and off again: the clock runs');
  // a car that is put on the sensor after the desk is ready starts the clock: that is said too
  const f = evening([[2, 'trackmate']]);
  f.call(2);
  f.tmPass('A');
  f.wait(3000, 'A');
  assert.match(f.says(2), /clock runs, but the car stands/);
  // a car that only drives past says nothing
  const g = evening([[2, 'trackmate']]);
  g.call(2);
  g.tmPass('A');
  g.wait(600);
  assert.equal(/sensor/.test(g.says(2)), false);
});

test('a lap that got lost is no slow lap: the car gets no damage for it', () => {
  const e = evening([[4, 'ds']]);
  e.call(4);
  e.dsLap(1, 0, null);
  e.wait(9000);
  e.dsLap(1, 1, 9000);
  e.wait(18000); // (lap 2 does not come through)
  e.dsLap(1, 3, 9000);
  const laps = e.hall.desk(4).data.timing?.laps || e.hall.view(e.s.scene().view.nowUs ?? 0).desks.find((d: Any) => d.stage === 4).timing.laps;
  assert.deepEqual(laps.map((l: Any) => !!l.lost), [false, true]); // prettier-ignore
  const cfg: Any = { game: { damage: { deslotPct: 150 } } },
    slow = [{ cumUs: 9e6 }, { cumUs: 27e6 }, { cumUs: 36e6 }];
  assert.equal(Damage.deslots(slow, cfg).length, 1, 'a real slow lap still is one');
  assert.equal(Damage.deslots([slow[0], { ...slow[1], lost: true }, slow[2]], cfg).length, 0);
});

test('a DS that is ended, paused or started again on the box is said on the desk, and the key counts meanwhile', () => {
  const e = evening([[4, 'ds']]);
  e.call(4);
  e.dsLap(1, 0, null);
  e.wait(5000);
  assert.notEqual(e.s.scene(4).source(4).keyNow, true);
  e.dsButton(165);
  assert.match(e.says(4), /paused on the box/);
  assert.equal(D.get('ds').status.text, 'Stopped on the box');
  assert.equal(e.s.scene(4).source(4).keyNow, true);
  assert.equal(e.stateOf(4), 'Running', 'the run itself goes on');
  e.dsButton(166);
  assert.equal(D.get('ds').status.text, 'Listening');
});

test('a DS that numbers its laps oddly loses none of them; the same message twice counts once', () => {
  const e = evening([[4, 'ds']]);
  e.call(4);
  // a box that always says 0
  e.dsLap(1, 0, null);
  for (const l of [9000, 9100]) (e.wait(l), e.dsLap(1, 0, l));
  e.dsLap(1, 0, 9100); // (said twice)
  assert.match(e.says(4), /same number/);
  for (const l of [9200, 9300]) (e.wait(l), e.dsLap(1, 0, l));
  assert.equal(e.stateOf(4), 'Finished');
  // a box whose first lap has the number of the first crossing
  const f = evening([[4, 'ds']]);
  f.call(4);
  f.dsLap(1, 1, null);
  for (const [i, l] of [9000, 9100, 9200, 9300].entries()) (f.wait(l), f.dsLap(1, 1 + i, l));
  assert.equal(f.stateOf(4), 'Finished');
});

test('a DS at another speed is not "listening"; one that says nothing for a while makes the desk ask, and gives the key', () => {
  const e = evening([[4, 'ds']]);
  bytes = 0;
  assert.equal(D.get('ds').status.text, 'Listening');
  e.call(4);
  e.dsLap(1, 0, null);
  e.wait(29000);
  assert.equal(/still running/.test(e.says(4)), false);
  assert.notEqual(e.s.scene(4).source(4).keyNow, true);
  e.wait(2000);
  assert.match(e.says(4), /gave no crossing for 30 seconds\. Is it still running\?/);
  e.s.key(4);
  assert.equal((e.hall.desk(4).data.timing?.laps || [1]).length, 1);
  ds.setConnected(false);
  ds.packets = 0;
  ds.setConnected(true, 'ds200');
  bytes = 100;
  assert.equal(D.get('ds').status.text, 'Not readable');
  bytes = 0;
});

test('a standing start on a DS and a Trackmate: the lights are on the screen, the car waits before the sensor, an early crossing is a jump start', () => {
  for (const kit of ['ds', 'trackmate']) {
    const run = { startType: 'standing', standingClockFrom: 'green', practice: { mode: 'none' }, jump: { mode: 'penalty', penaltySec: 5 } };
    const e = evening([[1, kit]], { run }),
      cfg = e.hall.cfgOf(1),
      state = () => e.stateOf(1);
    assert.deepEqual([cfg.run.startType, cfg.stage.lightsBy], ['standing', 'software'], kit);
    let last = 0,
      n = -1;
    const pass = () => {
      n++;
      if (kit === 'ds') e.dsLap(1, n, n ? ms - last : null);
      else e.tmPass('A');
      last = ms;
    };
    e.call(1);
    assert.equal(e.s.command(1, 'start').error, undefined);
    while (state() === 'Countdown') e.wait(1);
    e.wait(350);
    pass();
    for (const l of [9000, 9100, 9200]) (e.wait(l), pass());
    assert.equal(state(), 'Finished', kit);
    const t = e.hall.runs().find((r: Any) => r.stage === 1).attempts.at(-1).timing;
    assert.ok(Math.abs(t.measuredUs - 27650000) <= 2000, `${kit}: from the green, ${t.measuredUs}`);
    assert.ok(Math.abs(t.reactionUs - 350000) <= 2000);
    // over the sensor while the lights are red
    const j = evening([[1, kit]], { run });
    j.call(1);
    j.s.command(1, 'start');
    j.wait(3000);
    if (kit === 'ds') j.dsLap(1, 0, null);
    else j.tmPass('A');
    j.wait(8000);
    assert.equal(j.hall.runs().find((r: Any) => r.stage === 1).attempts.at(-1).jump?.ledTo, 'penalty', kit);
  }
});
