// Every feature on every timing kit. Each kind of stage is driven on each kit, through the devices, the stage sources and Hall Control: it is timed exactly, or
// the app says beforehand that the kit cannot do it. Then every game system on: the same drive gives the same rally on every kit. Last, a list with an answer
// for every rule of a run, the timing and the game: a new rule without one fails here, so nobody forgets to ask what it needs from the hardware.
// (A Rally board stands in here as a device whose pins say what they are; its own messages are in rally-board-hall.test.ts.)
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict');
const H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Src = require('../renderer/stagesources.js'),
  D = require('../renderer/devices.js'),
  Facts = require('../renderer/devicefacts.js'),
  Keys = require('../renderer/keyboarddevice.js'),
  LapBoxes = require('../renderer/lapboxes.js'),
  Ds = require('../renderer/dstiming.js'),
  DsSim = require('../renderer/dssim.js'),
  Trackmate = require('../renderer/trackmate.js'),
  Hardware = require('../renderer/hardware.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // the engine's records

const T0 = Date.UTC(2026, 11, 22, 19, 0),
  open: Any[] = [];
let ms = 1000; // the computer's steady clock
performance.now = () => ms;
let settings: Any = {};
const ds = Ds.createLink({ now: () => ms }),
  tm = Trackmate.createLink({ now: () => ms }),
  pins = new Set<(id: string, e: Any) => void>();
D.register(LapBoxes.ds({ link: ds, settings: () => settings, lanes: Ds.lanes, typeName: Hardware.dsTypeName }));
D.register(LapBoxes.trackmate({ link: tm, settings: () => settings, laneMap: Trackmate.laneMap }));
if (!D.get('keyboard')) D.register(Keys.create({ settings: () => settings }).kind || Keys.create({ settings: () => settings }));
const PINS = ['start', 'split1', 'split2', 'finish', 'lap', 'lap1', 'lap2'];
D.register({
  id: 'board',
  name: 'Rally board',
  icon: 'board',
  instances: () => [
    {
      id: 'board:T',
      kind: 'board',
      name: 'Hall board',
      detail: '',
      connected: true,
      status: { state: 'ok', text: 'Listening', health: [] },
      facts: Facts.of('board'),
      inputs: () => PINS.map(p => ({ id: p, label: p, ...(/^lap\d/.test(p) ? { role: 'lap', lane: Number(p[3]) } : { role: p }) }))
    }
  ],
  onEvent: (f: Any) => (pins.add(f), () => pins.delete(f)),
  onChange: () => () => {}
});
after(() => Promise.all(open.map(s => s.stop())));

const KITS = ['board:T', 'ds', 'trackmate', 'keyboard'] as const;
type Kit = (typeof KITS)[number];
// the kinds of stage, with what the car passes and when (ms after the one before)
const FLYING = { run: { startType: 'flying' } };
const STAGES: { name: string; stage: Any; drive: [role: string, ms: number, lane?: number][] }[] = [
  { name: 'lap loop', stage: { type: 'lapLoop', laps: 3 }, drive: [['lap', 0], ['lap', 9120], ['lap', 8870], ['lap', 8995]] }, // prettier-ignore
  { name: 'lap loop with a split', stage: { type: 'lapLoop', laps: 2, splits: 1 }, drive: [['lap', 0], ['split1', 4100], ['lap', 5020], ['split1', 4080], ['lap', 4915]] }, // prettier-ignore
  { name: 'crossover', stage: { type: 'crossover', laps: 2, lanes: 2 }, drive: [['lap', 0, 1], ['lap', 6030, 2], ['lap', 5980, 1], ['lap', 6110, 2], ['lap', 6200, 1]] }, // prettier-ignore
  { name: 'point to point', stage: { type: 'pointToPoint' }, drive: [['start', 0], ['finish', 11235]] }, // prettier-ignore
  { name: 'point to point with splits', stage: { type: 'pointToPoint', splits: 2 }, drive: [['start', 0], ['split1', 3110], ['split2', 2870], ['finish', 4025]] } // prettier-ignore
];

// slots: with the rotation of the demo rally (in its first slot one stage has no cars); else any car may go anywhere
function evening(kit: Kit, overrides: Any = {}, slots = false) {
  const base = Demo.event(T0),
    shape = (s: Any, i: number) => {
      const { stage, id, name, scale, lengthM, surface } = s;
      return { stage, id, name, scale, lengthM, surface, lanes: 1, lightsBy: 'none', splits: 0, ...STAGES[i].stage, overrides: FLYING };
    },
    event = { ...base, overrides: { run: { practice: { mode: 'none' } }, ...(slots ? {} : { groups: { mode: 'none' } }), ...overrides }, stages: base.stages.map(shape), ...(slots ? {} : { rotation: null, groups: [], entries: base.entries.map((x: Any) => ({ ...x, groupId: null })) }) }, // prettier-ignore
    hall = H.create({ event, nowUs: 0, wall: T0 }),
    began = ms;
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: () => null, mayChange: (n: number) => s.mayChange(n), changed: () => s.rewire() }); // prettier-ignore
  settings = { dsType: 'ds200', tmLanes: 8 };
  ds.setConnected(false);
  tm.setConnected(false);
  ds.setConnected(true, 'ds200');
  tm.setConnected(true);
  const list = event.stages.map(Tm.own);
  const s: Any = Run.create({ hall, clock: Run.clock({ wall: T0, us: 0, steady: () => ms - began }), store: Store.memory(), timing: { settings: () => settings } }); // prettier-ignore
  s.start();
  open.push(s);
  let tick = 0,
    seq = 0;
  const text = (t: string) => tm.feed(Array.from(t, x => x.charCodeAt(0)));
  const wait = (howLong: number) => {
    for (let left = howLong; left > 0;) {
      const step = Math.min(20 - (tick % 20), left);
      ms += step;
      tick += step;
      left -= step;
      if (tick >= 200) {
        text('200\n\r');
        tick = 0;
      }
      s.tick();
    }
  };
  // one stage at a time gets the kit (a DS has two lanes)
  const give = (i: number) => {
    settings = { ...settings, stageSources: Src.assign({ ...settings, stageSources: {} }, list[i], { device: kit }, list) };
    settings = { ...settings, stageSources: Src.patch(settings, list[i], { tested: 1 }) };
    s.rewire();
    return Src.view(list[i], settings, list);
  };
  const lanes: Record<string, { at: number; n: number }> = {};
  const pass = (stage: number, role: string, lane?: number) => {
    const r = settings.stageSources[list[stage - 1].id].roles.find((x: Any) => x.role === role && (x.lane || 0) === (lane || 0));
    if (kit === 'keyboard') return s.key(stage);
    if (!r) return; // (no sensor: nobody sees the car)
    if (kit === 'board:T') for (const f of pins) f('board:T', { input: r.input, at: ms });
    else if (kit === 'trackmate') {
      if (tick) text(tick + '\n\r');
      tick = 0;
      text('ABCDEFGH'[Number(r.input.slice(5)) - 1]);
    } else {
      const was = lanes[r.input],
        now = (lanes[r.input] = { at: ms, n: was ? was.n + 1 : 0 });
      ds.feed(DsSim.frame({ model: 'ds200', seq: ++seq % 256, lane: Number(r.input.slice(5)), counter: now.n, ...(was ? { ms: ms - was.at } : { marker: true }) })); // prettier-ignore
    }
    s.tick();
  };
  // a car over a stage, from its call to its accepted result
  const drive = (i: number, longer = 0) => {
    const n = i + 1;
    assert.equal((slots ? s.command(n, 'next') : s.command(n, 'call', { entryId: event.entries[i].entryId })).error, undefined);
    wait(2000);
    if (hall.desk(n).data.state !== 'Ready') assert.equal(s.command(n, 'arm').error, undefined);
    wait(1000);
    const id = hall.desk(n).data.entryId;
    STAGES[i].drive.forEach(([role, after, lane], k) => {
      wait(after + (k ? longer : 0));
      pass(n, role, lane);
    });
    assert.equal(hall.desk(n).data.state, 'Finished', `${kit}: ${STAGES[i].name}`);
    assert.equal(s.command(n, 'accept').error, undefined);
    return hall.results().find((r: Any) => r.entryId === id && r.stage === n);
  };
  return { s, hall, list, give, drive, wait };
}
const total = (i: number) => STAGES[i].drive.reduce((a, d) => a + d[1], 0) * 1000;
const cannot = (kit: Kit, i: number) => Facts.cannot(D.get(kit).facts, Tm.own({ ...Demo.event(T0).stages[0], splits: 0, ...STAGES[i].stage }));

test('every kind of stage on every kit: timed to the millisecond, or refused beforehand with the reason', () => {
  const done: Record<string, string[]> = {};
  for (const kit of KITS) {
    const e = evening(kit);
    done[kit] = STAGES.map((x, i) => {
      const no = cannot(kit, i);
      if (no) {
        assert.ok(no.length > 20, 'it says why');
        return 'no';
      }
      const v = e.give(i),
        r = e.drive(i);
      assert.equal(r.status, 'ok');
      assert.ok(Math.abs(r.measuredUs - total(i)) <= 1000, `${kit}, ${x.name}: ${r.measuredUs}, not ${total(i)}`);
      assert.deepEqual((r.flags || []).filter((f: string) => /split|order|miss/i.test(f)), [], `${kit}, ${x.name}`); // prettier-ignore
      const splits = x.stage.splits ? r.splits?.length || 0 : 0,
        want = x.drive.filter(d => d[0].startsWith('split')).length;
      if (x.stage.splits && splits < want) {
        // (what is not timed is said on the stage)
        assert.ok(v.issues.some((q: Any) => /not timed/.test(q.text)), `${kit}, ${x.name}`); // prettier-ignore
        return 'without splits';
      }
      return 'yes';
    });
  }
  assert.deepEqual(done, {
    'board:T': ['yes', 'yes', 'yes', 'yes', 'yes'],
    ds: ['yes', 'without splits', 'yes', 'no', 'no'],
    trackmate: ['yes', 'yes', 'yes', 'yes', 'yes'],
    keyboard: ['yes', 'yes', 'yes', 'yes', 'yes']
  });
});

const SYSTEMS = ['service', 'fuel', 'tyres', 'damage', 'weather'];
test('every game system on every kit: the same drive gives the same rally', () => {
  const game = Object.fromEntries(SYSTEMS.map(k => [k, { mode: 'clock' }])) as Any;
  game.damage.sources = { marshal: true, director: true, deslot: true, random: true };
  const of = (kit: Kit) => {
    const e = evening(kit, { game }, true);
    for (const k of SYSTEMS) assert.equal(e.hall.cfg().game[k].mode, 'clock', k);
    for (const i of [0, 2]) {
      e.give(i);
      for (let car = 0; car < 3; car++) e.drive(i, car * 111);
    }
    return e.hall.results().filter((r: Any) => r.accepted).map((r: Any) => [r.entryId, r.stage, r.status, Math.round(r.measuredUs / 1000), Math.round((r.finalUs ?? r.totalUs ?? r.countUs ?? 0) / 1000), (r.effects || []).map((x: Any) => [x.system, x.us === undefined ? null : Math.round(x.us / 1000)])]); // prettier-ignore
  };
  const board = of('board:T');
  assert.equal(board.length, 6);
  assert.ok(new Set(board.flatMap((r: Any) => r[5].map((x: Any) => x[0]))).size >= 2, 'the systems do something here');
  for (const kit of ['ds', 'trackmate', 'keyboard'] as const) assert.deepEqual(of(kit), board, kit);
});

// What a rule needs from the hardware. 'any': nothing, the app does it itself. Else the fact of a device that has to be true (devicefacts.ts).
const NEEDS: Record<string, Record<string, string>> = {
  run: {
    startType: 'starts', lights: 'lights', standingLine: 'starts', standingClockFrom: 'starts', jump: 'starts', practice: 'any', maxTimeSec: 'any',
    maxWarnBeforeSec: 'any', atMaxTime: 'any', breakdown: 'any', restartsAllowed: 'any', power: 'power', marshalButton: 'marshal', missedStage: 'any',
    flyingStartMaxCm: 'any', callRepeatSec: 'any', autoAcceptSec: 'any'
  }, // prettier-ignore
  timing: {
    dp: 'any', display: 'any', totals: 'any', longTimes: 'any', clockFromMin: 'any', splits: 'sensors', blackoutMs: 'any', minLapSec: 'any',
    lateStartSec: 'starts', keyboardMergeMs: 'any', lateCrossingGraceMs: 'any', practiceRecords: 'any', manualRecords: 'any'
  }, // prettier-ignore
  game: { service: 'any', fuel: 'any', tyres: 'any', damage: 'any', weather: 'any', luck: 'any' }
};
test('every rule of a run, the timing and the game has an answer for the hardware', () => {
  const cfg = evening('keyboard').hall.cfg();
  for (const part of Object.keys(NEEDS))
    assert.deepEqual(Object.keys(cfg[part]).sort(), Object.keys(NEEDS[part]).sort(), `a rule of "${part}" is new or gone: say here what it needs from the hardware, and tell people in stagelimits.ts when a kit cannot do it`); // prettier-ignore
  const has = (kind: string) => {
    const f = Facts.of(kind);
    return { lights: f.lights, power: f.power, marshal: f.marshal, starts: f.starts.includes('standing'), sensors: f.inputs !== 'lapLine' };
  };
  assert.deepEqual([has('board'), has('ds'), has('trackmate'), has('keyboard')], [
    { lights: true, power: true, marshal: true, starts: true, sensors: true },
    { lights: false, power: false, marshal: false, starts: true, sensors: false },
    { lights: false, power: false, marshal: true, starts: true, sensors: true },
    { lights: false, power: false, marshal: false, starts: true, sensors: true }
  ]); // prettier-ignore
});
