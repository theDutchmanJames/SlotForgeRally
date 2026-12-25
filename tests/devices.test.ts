// The timing devices of the hall (renderer/devices.ts, devicefacts.ts, lapboxes.ts, virtualhall.ts): several at the same time, each with its own stages.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/devices.js'),
  DF = require('../renderer/devicefacts.js'),
  LB = require('../renderer/lapboxes.js'),
  VH = require('../renderer/virtualhall.js'),
  S = require('../renderer/rally/stage.js'),
  Trackmate = require('../renderer/trackmate.js'),
  Hardware = require('../renderer/hardware.js'),
  Ds = require('../renderer/dstiming.js'),
  DsSim = require('../renderer/dssim.js'),
  Detect = require('../renderer/hwdetect.js'),
  Fake = require('./fixtures/rally/fakeboard.ts'),
  W = require('./fixtures/rally/winter-event.ts');

type Any = any; // the records of the devices and the engine as the test reads them
const STAGES: Any[] = W.STAGES.map((s: Any) => S.clean(s));
const boards = () => Fake.create([Fake.HALL, Fake.B], DF.of('board'));
// a hall with a clock of its own that takes what the devices say
function hall() {
  const got: Any[] = [],
    status: Any[] = [],
    notices: Any[] = [];
  const sink: Any = {
    crossing: (c: Any) => void got.push(c),
    status: (s: Any) => void status.push(s),
    notice: (n: Any) => void notices.push(n),
    nowUs: () => Math.round(performance.now() * 1000) + 5000000
  };
  return { sink, got, status, notices };
}

test('a kind registers once, has several instances, and every one of them is connected at the same time', () => {
  const R = D.create(),
    b = boards();
  R.register(b.kind);
  R.register(b.kind);
  assert.equal(R.kinds().length, 1);
  assert.deepEqual(
    R.all().map((d: Any) => d.id),
    ['board:A', 'board:B']
  );
  assert.equal(R.get('board:B')!.name, 'Board B');
  assert.equal(R.get('board:C'), null);
  let changes = 0;
  const off = R.onChange(() => changes++);
  assert.deepEqual(R.connectedNow(), { 'board:A': true, 'board:B': true });
  b.set('B', false);
  assert.deepEqual(R.connectedNow(), { 'board:A': true, 'board:B': false }, 'one that goes does not touch the other');
  assert.equal(changes, 1);
  off();
  R.unregister('board');
  assert.deepEqual(R.all(), []);
});

test('facts: a lap counter is a lap line with the lights on the screen, a board does everything, a device that says nothing has no outputs', () => {
  const f = (id: string) => DF.of(id);
  assert.equal(f('ds').inputs, 'lapLine');
  assert.deepEqual([f('ds').lights, f('ds').power, f('ds').marshal], [false, false, false]);
  assert.equal(f('trackmate').marshal, true, 'its Trackcall button');
  assert.deepEqual([f('board').lights, f('board').power, f('board').maxCut], [true, true, true]);
  assert.equal(f('keyboard').byHand, true);
  assert.deepEqual([f('new').lights, f('new').inputs, f('new').virtual], [false, 'roles', false]);
  assert.equal(DF.of('new', { lights: true }).lights, true);
  assert.match(DF.cannot(f('ds'), STAGES[1]), /only has lap lines: Quarry Climb needs a start and a finish sensor/);
  assert.equal(DF.cannot(f('ds'), STAGES[3]), '');
  assert.deepEqual(
    [DF.needsFlying(f('ds'), 'power'), DF.needsFlying(f('ds'), 'standing'), DF.needsFlying(f('board'), 'standing')],
    [true, false, false]
  );
});

test('bindStage: crossings come out as roles of the stage on the clock of the hall, commands go to the board of the stage, nothing crosses over', () => {
  const R = D.create(),
    b = boards(),
    h = hall();
  R.register(b.kind);
  const role = (device: string, input: string, role: Any): Any => ({ device, input, role });
  const two = R.bindStage(STAGES[1], [role('board:A', 'A9', 'start'), role('board:A', 'A12', 'finish')], h.sink, { device: 'board:A' }),
    five = R.bindStage(STAGES[4], [role('board:B', 'GPIO 34', 'start')], h.sink, { device: 'board:B' });
  b.pass('A', 'A9', 100);
  b.pass('B', 'GPIO 34', 120);
  b.pass('A', 'A8', 130); // (stage 1: nobody listens)
  assert.deepEqual(
    h.got.map((c: Any) => [c.stage, c.role, c.source]),
    [
      [2, 'start', 'board:A'],
      [5, 'start', 'board:B']
    ]
  );
  b.status('A', 2, 'green', 140);
  assert.deepEqual([h.status[0].stage, h.status[0].kind, h.status[0].tUs - h.got[0].tUs], [2, 'green', 40000]);
  two.command({ cmd: 'power', on: true, stage: 2 }, 0);
  two.command({ cmd: 'power', on: true, stage: 5 }, 0); // (not its stage)
  five.command({ cmd: 'power', on: false, stage: 5 }, 0);
  assert.deepEqual(b.commands, [
    { board: 'A', c: { cmd: 'power', on: true, stage: 2 } },
    { board: 'B', c: { cmd: 'power', on: false, stage: 5 } }
  ]);
  two.off();
  b.pass('A', 'A12', 150);
  assert.equal(h.got.length, 2, 'after off() nothing comes any more');
});

test('a device that goes away and comes back is said on the desk of its stage; one that is plugged in later is bound then', () => {
  const R = D.create(),
    b = boards(),
    h = hall();
  R.register(b.kind);
  R.bindStage(STAGES[4], [{ device: 'board:B', input: 'GPIO 34', role: 'start' }], h.sink, {});
  b.set('A', false);
  assert.equal(h.notices.length, 0, 'another board is no news for this stage');
  b.set('B', false);
  b.set('B', true);
  assert.deepEqual(
    h.notices.map((n: Any) => [n.kind, n.stage]),
    [
      ['lost', 5],
      ['back', 5]
    ]
  );
  R.bindStage(STAGES[0], [{ device: 'board:C', input: 'D2', role: 'lap' }], h.sink, {});
  b.add({ id: 'C', name: 'New board', board: 'Nano', port: 'COM7', pins: Fake.pins(1, [['D2', 'lap']]) });
  b.pass('C', 'D2', 10);
  assert.equal(h.got[0].source, 'board:C');
});

test('the clock of a run: the device’s own steps count, not when a message came in', () => {
  const c = D.runClock();
  const e = (hw: number, at: number, more = {}) => ({ input: 'lane:1', clock: 'x', hw, at, ...more });
  assert.equal(c.at(e(1000, 5000)), 5000);
  assert.equal(c.at(e(13000, 17080)), 17000, '80 ms late over USB: the lap is still 12.000 s');
  assert.equal(c.at(e(25000, 29002)), 29000);
  assert.equal(c.at(e(26000, 40000)), 40000, 'a step that cannot be right starts anew');
  assert.equal(c.at(e(100, 41000, { clock: 'y' })), 41000, 'so does another clock');
  assert.equal(c.at(e(12100, 54500, { clock: 'y', sure: true })), 53000, 'a counted step is certain, also when it came 1.5 s late');
  c.reset();
  assert.equal(c.at(e(24100, 65050, { clock: 'y', sure: true })), 65050, 'every run starts from its own first crossing');
  assert.equal(c.at({ input: 'k', at: 7 }), 7, 'a device without a clock');
  const at = D.toHall({ nowUs: () => Math.round(performance.now() * 1000) + 7000000 }),
    a = at(100);
  assert.equal(at(112.5) - a, 12500);
  assert.ok(Math.abs(a - 7100000) < 50);
});

const actions = { port: () => 'COM4' };
test('Trackmate: a sensor is a lane by the lane order, its own milliseconds are the clock, Trackcall is the marshal of every stage it times', async () => {
  let t = 1000;
  const link = Trackmate.createLink({ now: () => t }),
    settings: SF.Settings = { tmLaneMap: [1, 0, 2, 3, 4, 5, 6, 7], tmLanes: 2 },
    lanes: number[] = [];
  const R = D.create();
  R.register(LB.trackmate({ link, settings: () => settings, laneMap: Trackmate.laneMap, setLanes: (n: Any) => lanes.push(n), actions }));
  assert.equal(R.get('trackmate')!.status.text, 'Not set up');
  link.setConnected(true);
  const d = R.get('trackmate')!;
  assert.equal(d.connected, true);
  assert.equal(d.detail, 'COM4');
  assert.deepEqual([d.inputs().length, d.inputs()[0].label, d.inputs()[8].label], [9, 'lane 1 · B', 'Trackcall']);
  await d.prepare!([{ role: 'lap', device: 'trackmate', input: 'lane:2' }]);
  await d.prepare!([{ role: 'lap', device: 'trackmate', input: 'lane:4' }]);
  assert.deepEqual(lanes, [4], 'it is told more lanes only when it needs them');
  const h = hall();
  const marshal: Any = { role: 'marshal', device: 'trackmate', input: 'call' };
  const one = R.bindStage(STAGES[3], [{ role: 'lap', device: 'trackmate', input: 'lane:1' }, marshal], h.sink);
  R.bindStage(STAGES[0], [{ role: 'lap', device: 'trackmate', input: 'lane:2' }, marshal], h.sink);
  const say = (s: string) => link.feed(Array.from(s, (x: Any) => x.charCodeAt(0)));
  one.command({ cmd: 'arm', stage: 4, startType: 'flying', maxCutUs: null }, 0);
  say('200\n\r');
  say('B'); // sensor B is lane 1
  for (let i = 0; i < 60; i++) {
    t += 200;
    say('200\n\r');
  }
  t += 190; // (this message is 90 ms late)
  say('100\n\r');
  say('B');
  const four = h.got.filter((c: Any) => c.stage === 4);
  assert.deepEqual([h.got.length, four.length], [2, 2], 'stage 1 heard nothing');
  assert.equal(four[1].tUs - four[0].tUs, 12100000, 'the lap by the box: 12.100 s');
  say('W');
  assert.deepEqual(
    h.got.slice(2).map((c: Any) => [c.stage, c.role]),
    [
      [4, 'marshal'],
      [1, 'marshal']
    ]
  );
  link.setConnected(false);
  assert.equal(R.get('trackmate')!.status.state, 'off');
});

test('DS: a run is the sum of the lap times the box measured; a repeated frame is no crossing, a skipped counter is said', () => {
  let t = 0;
  const link = Ds.createLink({ now: () => t }),
    settings: SF.Settings = { dsType: 'ds200' },
    R = D.create();
  R.register(LB.ds({ link, settings: () => settings, lanes: Ds.lanes, typeName: Hardware.dsTypeName, baud: () => 9600, actions }));
  link.setConnected(true, 'ds200');
  const d = R.get('ds')!;
  assert.deepEqual([d.name, d.status.text, d.inputs().length], ['DS-200', 'Listening', 2]);
  const h = hall(),
    b = R.bindStage(STAGES[3], [{ role: 'lap', device: 'ds', input: 'lane:1' }], h.sink);
  let seq = 0;
  const send = (counter: number, ms: number | null, lane = 1) =>
    link.feed(DsSim.frame({ model: 'ds200', seq: ++seq, lane, counter, ...(ms === null ? { marker: true } : { ms }) }));
  b.command({ cmd: 'arm', stage: 4, startType: 'flying', maxCutUs: null }, 0);
  t = 100;
  send(0, null);
  t = 12180; // (80 ms late)
  send(1, 12000);
  t = 24010;
  send(2, 11860.5);
  send(2, 11860.5);
  send(2, 11860.5, 2); // (another lane)
  assert.deepEqual(
    h.got.slice(1).map((c: Any) => c.tUs - h.got[0].tUs),
    [12000000, 23860500]
  );
  assert.deepEqual([h.got[0].stage, h.got[0].role, h.got[0].source], [4, 'lap', 'ds']);
  t = 48000;
  send(4, 12000);
  assert.equal(h.got.length, 4);
  assert.deepEqual([h.notices[0].kind, /lost a crossing/.test(h.notices[0].text)], ['missed', true]);
});

test('a DS and a Trackmate on the same USB chip are never mixed up; a port in use is not opened twice', () => {
  const port = (v: number, p: number) => ({ getInfo: () => ({ usbVendorId: v, usbProductId: p }) });
  const R = D.create(),
    none = { settings: () => ({}), link: { on() {}, onStatus() {} } };
  R.register(LB.trackmate({ ...none, laneMap: Trackmate.laneMap }));
  R.register(LB.ds({ ...none, lanes: Ds.lanes, typeName: () => '' }));
  const a = port(0x0403, 0x6001),
    b = port(0x1a86, 0x7523);
  const apart: SF.Settings = { tmDevice: { vid: 0x0403, pid: 0x6001 }, dsDevice: { vid: 0x1a86, pid: 0x7523 } } as SF.Settings;
  assert.equal(R.portFor('trackmate', [b, a], apart), a);
  assert.equal(R.portFor('ds', [b, a], apart), b);
  assert.equal(R.portFor('keyboard', [a], apart), null);
  const twins = { ...apart, dsDevice: { vid: 0x0403, pid: 0x6001 } } as SF.Settings,
    a2 = port(0x0403, 0x6001);
  assert.equal(R.portFor('trackmate', [a, a2], twins), null, 'which is which? A person says so');
  R.claim(a, 'ds');
  assert.equal(R.claimedBy(a), 'ds');
  assert.equal(R.portFor('trackmate', [a, a2], twins), a2, 'the DS is on the first one, so this is the Trackmate');
  R.release(a);
  assert.equal(R.claimedBy(a), null);
});

test('auto-connect: every known device, one after the other; one that fails does not stop the others', async () => {
  const R = D.create(),
    order: string[] = [];
  const kind = (id: string, f: () => Promise<void>): Any => ({ id, name: id, icon: 'box', instances: () => [], onEvent: () => () => {}, onChange: () => () => {}, autoConnect: f }); // prettier-ignore
  R.register(kind('a', async () => (await new Promise((r: Any) => setTimeout(r, 20)), void order.push('a'))));
  R.register(kind('b', async () => (order.push('b'), Promise.reject(new Error('port in use')))));
  R.register(kind('c', async () => void order.push('c')));
  const say = console.error;
  console.error = () => {};
  await R.autoConnect();
  console.error = say;
  assert.deepEqual(order, ['a', 'b', 'c']);
});

test('a kind that registers is known to the plug-in detection, with its USB chips', () => {
  const R = D.create(),
    b = boards();
  (globalThis as unknown as { HwDetect: unknown }).HwDetect = Detect;
  R.register({
    ...b.kind,
    id: 'testboard',
    key: 'testDevice',
    usb: [{ vid: 0x303a, likely: true, name: 'ESP32', hint: 'Probably a Rally board.' }]
  });
  const info = { usbVendorId: 0x303a, usbProductId: 0x1001 };
  assert.deepEqual(Detect.decide({}, info, {}), { action: 'ask', hw: 'testboard' });
  assert.deepEqual(Detect.decide({ testDevice: { vid: 0x303a, pid: 0x1001 } }, info, {}), { action: 'connect', hw: 'testboard' });
  // a kind with several devices knows its own ones: each of them connects, also beside one that is connected
  R.register({ ...b.kind, id: 'manyboards', name: 'Many', usb: [{ vid: 0x10c4 }], knows: (i: Any) => i.usbProductId === 0xea60 });
  assert.deepEqual(Detect.decide({}, { usbVendorId: 0x10c4, usbProductId: 0xea60 }, { connected: { trackmate: true } }), { action: 'connect', hw: 'manyboards' }); // prettier-ignore
  assert.deepEqual(Detect.decide({}, { usbVendorId: 0x10c4, usbProductId: 1 }, {}), { action: 'ask', hw: null });
});

test('the virtual hall drives a stage as its desk lets it, and only while it is on', () => {
  const V = VH.create({ wanted: () => true }),
    R = D.create();
  R.register(V.kind);
  assert.deepEqual(
    R.get('virtual')!
      .inputs(STAGES[1])
      .map((i: Any) => i.id),
    ['start', 'split1', 'split2', 'finish']
  );
  assert.deepEqual(
    R.get('virtual')!
      .inputs(STAGES[2])
      .map((i: Any) => i.id),
    ['lap:1', 'lap:2']
  );
  const got: Any[] = [];
  let now = 0;
  const seen: string[] = [];
  R.onEvent((_id: string, e: Any) => seen.push(e.input));
  const b = R.bindStage(STAGES[1], [], { crossing: (c: Any) => void got.push(c), status() {}, nowUs: () => now }, { device: 'virtual', seed: 7, entries: [{ entryId: 'e7' }], noise: { jitterUs: [0, 0], doublePulse: 0, beamMiss: 0, latencyMs: [0, 0] } }); // prettier-ignore
  const play = () => {
    b.desk!({ stage: 2, state: 'Running', entryId: 'e7', attempt: 1, startUs: now, held: false });
    for (let i = 0; i < 4000; i++) b.tick!((now += 20000));
    b.desk!({ stage: 2, state: 'Finished', entryId: 'e7', attempt: 1, startUs: 0, held: false });
  };
  play();
  assert.equal(got.length, 0, 'off');
  V.kind.autoConnect!();
  play();
  assert.deepEqual(
    got.map((c: Any) => c.role),
    ['start', 'split1', 'split2', 'finish']
  );
  assert.ok(got.every((c: Any) => c.source === 'sim' && c.stage === 2));
  assert.deepEqual(seen, ['start', 'split1', 'split2', 'finish'], 'the lights of the Timing Desk follow');
});

test('the virtual hall: after a restart of a flying start the car of the run before does not drive on', () => {
  const V = VH.create({ wanted: () => true }),
    R = D.create(),
    got: Any[] = [],
    stage = { ...STAGES[0], overrides: { run: { startType: 'flying' } } };
  let now = 0;
  R.register(V.kind);
  V.kind.autoConnect!();
  const b = R.bindStage(stage, [], { crossing: (c: Any) => void got.push(c), status() {}, nowUs: () => now }, { device: 'virtual', seed: 7, entries: [{ entryId: 'e7' }], noise: { jitterUs: [0, 0], doublePulse: 0, beamMiss: 0, latencyMs: [0, 0] } }), // prettier-ignore
    desk = (state: string, attempt: number, startUs: number | null) =>
      b.desk!({ stage: stage.stage, state, entryId: 'e7', attempt, startUs, held: false } as Any),
    until = (us: number) => {
      while (now < us) b.tick!((now += 20000));
    };
  desk('Ready', 1, null);
  until(5e6);
  assert.equal(got.length, 1, 'it is on its first lap');
  desk('Running', 1, got[0].tUs);
  // (the desk starts it again)
  desk('Ready', 2, null);
  got.length = 0;
  until(7.6e6);
  assert.equal(got.length, 1, 'the new start');
  const start = got[0].tUs;
  desk('Running', 2, start);
  until(200e6);
  assert.equal(got.length, 1 + stage.laps, `one start and ${stage.laps} laps: ${got.map(c => c.tUs)}`);
});
