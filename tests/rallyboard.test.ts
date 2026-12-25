'use strict';
// The Rally boards as devices of the hall (renderer/rallyboard.ts) on virtual ports, in real time: a board that is found by listening, one that is new, two
// at once with a stage each through the registry, pins that wait for Save to the board, a cable that comes loose, and what is not a Rally board.
const test = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/devices.js'),
  RB = require('../renderer/rallyboard.js'),
  K = require('../renderer/rallylink.js'),
  P = require('../renderer/rallypins.js'),
  Sim = require('../renderer/rallysim.js'),
  S = require('../renderer/rally/stage.js'),
  Src = require('../renderer/stagesources.js'),
  W = require('./fixtures/rally/winter-event.ts');
type Any = any; // the boards, the settings and the engine's records as the test reads them
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (f: () => unknown, what: string, ms = 5000) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(15)) if (f()) return;
  assert.fail('waited too long for ' + what);
};
const STAGES = W.STAGES.map((s: Any, i: number) => S.clean(s, i + 1));

// a virtual board on a port with USB numbers; the port can be pulled out
function port(o: Any, usb: [number, number] = [0x2341, 0x42]) {
  const sim = Sim.createSim(o),
    p = sim.asPort(),
    made: Any = { sim, plugged: true, opened: 0, wrote: 0 };
  const open = p.open;
  made.port = Object.assign(p, {
    getInfo: () => ({ usbVendorId: usb[0], usbProductId: usb[1] }),
    async open(x: Any) {
      if (!made.plugged) throw new Error('Failed to open serial port.');
      made.opened++;
      await open(x);
      const w = p.writable;
      p.writable = {
        getWriter: () => {
          const g = w.getWriter();
          return {
            write: (b: Uint8Array) => ((made.wrote += b.length), g.write(b)),
            close: () => g.close(),
            releaseLock: () => g.releaseLock()
          };
        }
      };
    }
  });
  return made;
}
const benches: Any[] = [];
// (a check that fails leaves its boards open, and their timers would keep this file running until the time limit of the suite)
test.after(() => Promise.all(benches.map(b => b.boards.closeAll())));
function bench(ports: Any[], settings: Any = {}) {
  const b: Any = { settings, ports };
  b.boards = RB.create({
    settings: () => b.settings,
    save: async (p: Any) => (b.settings = { ...b.settings, ...structuredClone(p) }),
    ports: async () => ports.filter(x => x.plugged).map(x => x.port),
    stages: () => STAGES
  });
  benches.push(b);
  D.unregister('board');
  D.register(b.boards.kind);
  b.get = (id: string) => D.get(id);
  return b;
}
const A = { board: 'mega', layout: K.readyLayouts('mega')[0].layout, id: 'A', uid: '7F3A12C4', name: 'Hall board' },
  B = { board: 'esp32', layout: K.readyLayouts('esp32')[0].layout, id: 'B', uid: '1C88E05B' };

test('two boards: connected by a person, remembered, and connected by themselves the next day by listening only', async () => {
  const pa = port(A),
    pb = port(B, [0x10c4, 0xea60]);
  const b = bench([pa, pb]);
  assert.deepEqual(b.boards.ids(), []);
  assert.equal(await b.boards.kind.usePort(pa.port, { name: 'COM3' }), true);
  assert.equal(await b.boards.kind.usePort(pb.port, { name: 'COM5' }), true);
  await until(() => b.get('board:A').counts === '10 inputs · 21 outputs' && b.get('board:B').counts === '4 inputs · 7 outputs', 'the pins');
  assert.deepEqual(
    [b.get('board:A').name, b.get('board:A').detail, b.get('board:A').about],
    ['Hall board', 'Mega · COM3', 'Rally board A · Mega 2560 · COM3']
  );
  assert.equal(D.claimedBy(pa.port), 'board:A');
  await until(() => b.get('board:B').status.state === 'ok', 'the health');
  assert.deepEqual(b.settings.devices['board:B'].usb, { vid: 0x10c4, pid: 0xea60 });
  await b.boards.closeAll();
  assert.equal(b.get('board:A').connected, false);
  assert.equal(b.get('board:A').status.text, 'Not connected');
  assert.ok(b.get('board:A').inputs().length, 'its pins are remembered');
  // the next day: a DS on the same USB chip as the ESP32 is opened to listen, gets no byte, and is let go
  const ds: Any = { port: null, plugged: true, wrote: 0, closed: 0 };
  ds.port = {
    getInfo: () => ({ usbVendorId: 0x10c4, usbProductId: 0xea60 }),
    async open() {
      ds.port.readable = new ReadableStream({});
      ds.port.writable = { getWriter: () => ({ write: async () => void ds.wrote++, close: async () => {}, releaseLock() {} }) };
    },
    async close() {
      ds.closed++;
    }
  };
  b.ports.unshift(ds);
  pa.wrote = pb.wrote = 0;
  assert.equal(b.boards.kind.knows({ usbVendorId: 0x10c4, usbProductId: 0xea60 }), true);
  await b.boards.kind.autoConnect();
  assert.deepEqual([b.get('board:A').connected, b.get('board:B').connected], [true, true]);
  assert.deepEqual([ds.wrote, ds.closed, D.claimedBy(ds.port)], [0, 1, null], 'nothing is ever written to another device');
  await b.boards.closeAll();
});

test('a new board gets a letter and a number; its name; its letter changed: the stages follow', async () => {
  const p = port({ board: 'nano' }),
    b = bench([p], { devices: { 'board:A': { uid: '11111111', board: 'mega' } } });
  assert.equal(await b.boards.kind.usePort(p.port, { name: 'COM7' }), true);
  assert.deepEqual(b.boards.ids(), ['board:A', 'board:B']);
  assert.equal(b.boards.isFresh('board:B'), true);
  assert.equal(p.sim.identity().id, 'B');
  b.settings.stageSources = { 'quarry-climb': { device: 'board:B', roles: [{ role: 'start', device: 'board:B', input: 'D2' }] } };
  assert.match((await b.boards.welcome('board:B', { letter: 'A' })).text, /A is the letter of/);
  assert.equal((await b.boards.welcome('board:B', { letter: 'D', name: 'Start box' })).ok, true);
  assert.deepEqual(b.boards.ids(), ['board:A', 'board:D']);
  assert.equal(b.get('board:D').name, 'Start box');
  assert.deepEqual(b.settings.stageSources['quarry-climb'], {
    device: 'board:D',
    roles: [{ role: 'start', device: 'board:D', input: 'D2' }]
  });
  await b.boards.closeAll();
});

test('pins wait for Save to the board; a stage that runs keeps the old ones; the stages follow the new pins', async () => {
  const p = port(A),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, { name: 'COM3' });
  await until(() => b.boards.layoutOf('board:A')?.slots[0].inputs.lap1, 'the pins');
  b.settings.stageSources = Object.fromEntries(
    [0, 1, 2].map(i => [STAGES[i].id, { ...P.sourceFor(b.boards.layoutOf('board:A'), i + 1, 'board:A'), tested: 5 }])
  );
  assert.deepEqual(b.boards.places('board:A'), { 1: 'forest-loop', 2: 'quarry-climb', 3: 'twin-ridge' });
  b.boards.edit('board:A', P.setRole(b.boards.draftOf('board:A'), 2, 'split1', 'A15'));
  assert.deepEqual(b.boards.changesOf('board:A'), ['Quarry Climb · split 1 moves from A10 to A15']);
  assert.equal(p.sim.layout().slots[1].inputs.split1.pin, 'A10');
  b.boards.link('board:A').send('ARM 1');
  await until(() => b.boards.busy('board:A'), 'the armed stage');
  const no = await b.boards.save('board:A');
  assert.equal(no.ok, false);
  assert.match(no.text, /Forest Loop is ready to start/);
  assert.equal(b.boards.changesOf('board:A').length, 1, 'nothing is lost');
  b.boards.link('board:A').send('CLR 1');
  await until(() => !b.boards.busy('board:A'), 'the free stage');
  assert.equal((await b.boards.save('board:A')).ok, true);
  assert.equal(p.sim.saved().slots[1].inputs.split1.pin, 'A15');
  const q = b.settings.stageSources['quarry-climb'];
  assert.equal(q.roles.find((r: Any) => r.role === 'split1').input, 'A15');
  assert.equal(q.tested, undefined, 'another sensor: tested again');
  assert.equal(b.settings.stageSources['forest-loop'].tested, 5);
  // the sensor test raises a blackout: on the board at once
  await b.get('board:A').setBlackout('A14', 50);
  assert.equal(b.get('board:A').blackout('A14'), 50);
  assert.equal(p.sim.saved().slots[2].inputs.lap2.blackoutMs, 50);
  await b.boards.closeAll();
});

test('through the registry: two stages on two boards, crossings and the lights by the engine’s commands, power back after a marshal', async () => {
  const pa = port(A),
    pb = port(B, [0x10c4, 1]),
    b = bench([pa, pb]);
  await b.boards.kind.usePort(pa.port, {});
  await b.boards.kind.usePort(pb.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start && b.boards.layoutOf('board:B')?.slots[0].inputs.start, 'the pins');
  const set: Any = {};
  for (const i of [1, 4]) Object.assign(set, Src.assign({ ...b.settings, stageSources: set }, STAGES[i], { device: i === 1 ? 'board:A' : 'board:B' }, STAGES, D.get)); // prettier-ignore
  b.settings.stageSources = set;
  const got: Any[] = [],
    t0 = performance.now(),
    sink = { nowUs: () => Math.round((performance.now() - t0) * 1000), crossing: (c: Any) => got.push(c), status: (s: Any) => got.push(s), notice: (n: Any) => got.push(n) }; // prettier-ignore
  const night = Src.bindAll(STAGES, () => b.settings, sink);
  assert.deepEqual(
    night.stages.map((s: Any) => s.lightsBy === 'board'),
    [false, true, false, false, true]
  );
  const now = () => sink.nowUs();
  night.command({ cmd: 'arm', stage: 2, startType: 'standing', maxCutUs: 120e6 }, now());
  night.command({ cmd: 'power', stage: 2, on: true }, now());
  night.command(
    { cmd: 'countdown', stage: 2, schedule: { reds: 1, intervalMs: 200, delayMs: 100 }, onJump: 'abort', maxCutUs: 120e6 },
    now()
  );
  await until(() => got.some(x => x.kind === 'green'), 'the green');
  assert.equal(pa.sim.slot(2).outputs.green, true);
  pa.sim.beam(2, 'start', true);
  pb.sim.beam(1, 'split1', true);
  await until(() => got.filter(x => x.role).length === 2, 'the crossings');
  // (two boards have no order between them: each crossing has the time of its own board)
  assert.deepEqual(
    got.filter(x => x.role).map(({ tUs, ...c }) => c).sort((x, y) => x.stage - y.stage), // prettier-ignore
    [
      { stage: 2, role: 'start', source: 'board:A' },
      { stage: 5, role: 'split1', source: 'board:B' }
    ]
  );
  assert.ok(Math.abs(got.find(x => x.role).tUs - now()) < 300000, 'on the clock of the hall');
  // the marshal of stage 2: the board keeps the power off, until somebody says so
  pa.sim.marshal(2, true);
  await until(() => D.get('board:A').powerHeld(2), 'the marshal stop');
  assert.equal(D.get('board:A').powerHeld(5), '');
  assert.equal(pa.sim.slot(2).outputs.power, false);
  assert.equal(D.get('board:A').powerBack(2).ok, true);
  await until(() => pa.sim.slot(2).outputs.power, 'the power');
  await until(() => !D.get('board:A').powerHeld(2), 'the end of the stop');
  night.off();
  await b.boards.closeAll();
});

test('a cable that comes loose: the board is looked for and comes back by itself', async () => {
  const p = port(B),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, { name: 'COM5' });
  await until(() => b.get('board:B')?.connected, 'the board');
  p.plugged = false;
  await p.port.close();
  await until(() => !b.get('board:B').connected, 'the loss');
  await until(() => b.get('board:B').status.text === 'Looking for it', 'the search');
  p.plugged = true;
  await until(() => b.get('board:B').connected, 'its return', 9000);
  await b.boards.closeAll();
});

test('an older sketch is amber and usable; another SlotForge sketch is said in words', async () => {
  const p = port({ ...B, version: '0.9.0', features: ['seq', 'held', 'xb', 'finder', 'test', 'chain', 'name'] }),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.get('board:B')?.connected, 'the board');
  const s = b.get('board:B').status;
  assert.deepEqual([s.state, s.text, !!s.silent], ['warn', 'Older sketch', false]);
  assert.match(s.health[0], /0\.9\.0 · app wants 1\.0\.2/);
  await b.boards.closeAll();
  const stage: Any = {
    getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 1 }),
    async open() {
      stage.readable = new ReadableStream({ start: c => c.enqueue(Uint8Array.from(Buffer.from('HELLO SFMEGA 1.2.0 1 mega\n'))) });
      stage.writable = { getWriter: () => ({ write: async () => {}, close: async () => {}, releaseLock() {} }) };
    },
    async close() {}
  };
  await assert.rejects(b.boards.kind.usePort(stage, {}), /runs SlotForge Timing’s sketch/);
  assert.equal(D.claimedBy(stage), null);
});

test('the virtual boards: a Mega and an ESP32 with cars, for this session', async () => {
  const b = bench([]);
  await b.boards.kind.useVirtual();
  await until(
    () => b.boards.ids().length === 2 && b.get('board:A').counts !== 'No pins set yet' && b.get('board:B').counts !== 'No pins set yet',
    'both'
  );
  assert.match(b.get('board:A').about, /^Virtual Rally board A/);
  b.settings.stageSources = Src.assign(b.settings, STAGES[1], { device: 'board:A' }, STAGES, D.get);
  const seen: string[] = [];
  D.onEvent((id: string, e: Any) => id === 'board:A' && seen.push(e.input));
  b.get('board:A').walk(STAGES[1]);
  await until(() => seen.length === 4, 'the car', 6000);
  assert.deepEqual(seen, ['A9', 'A10', 'A11', 'A12']);
  await b.boards.closeAll();
  // the one with a stage comes back at the next start, the other does not
  assert.deepEqual(b.boards.ids(), ['board:A']);
  await b.boards.kind.autoConnect();
  assert.equal(b.get('board:A').connected, true);
  await b.boards.closeAll();
  D.unregister('board');
});

test('a stage with two cars at once takes a group of pins for each lane, from the page to the lights (ss03)', async () => {
  const i = STAGES.findIndex((s: Any) => s.type === 'crossover'),
    before = STAGES[i];
  STAGES[i] = { ...before, crossoverMode: 'parallel' };
  const n = STAGES[i].stage,
    lay = K.readyLayouts('nano').find((x: Any) => x.layout.slots.every((s: Any) => s.inputs.lap1)).layout,
    p = port({ board: 'nano', layout: lay, id: 'N', uid: '00C0FFEE' }),
    b = bench([p]);
  try {
    await b.boards.kind.usePort(p.port, {});
    await until(() => b.boards.layoutOf('board:N')?.slots[1].inputs.lap1, 'the pins');
    b.settings.stageSources = Src.assign(b.settings, STAGES[i], { device: 'board:N' }, STAGES, D.get);
    const src = () => b.settings.stageSources[STAGES[i].id];
    assert.deepEqual(src().roles.map((r: Any) => [r.role, r.lane, r.input]), [['lap', 1, 'D2'], ['lap', 2, 'D3'], ['marshal', 1, 'D4'], ['marshal', 2, 'D5']]); // prettier-ignore
    assert.deepEqual(b.boards.places('board:N'), { 1: STAGES[i].id, 2: STAGES[i].id });
    assert.deepEqual([b.boards.laneAt('board:N', 1), b.boards.laneAt('board:N', 2)], [1, 2]);
    assert.deepEqual(Src.check(STAGES[i], src(), { stages: STAGES, settings: b.settings, get: D.get }).filter((x: Any) => x.level === 'bad'), []); // prettier-ignore
    // by hand on the pins page: off both, then on one after the other
    for (const slot of [1, 2]) b.boards.edit('board:N', b.boards.draftOf('board:N'), { slot, stage: '' });
    assert.equal((await b.boards.save('board:N')).ok, true);
    assert.equal(src(), undefined);
    for (const slot of [1, 2]) b.boards.edit('board:N', b.boards.draftOf('board:N'), { slot, stage: STAGES[i].id });
    assert.equal((await b.boards.save('board:N')).ok, true);
    assert.deepEqual(src().outputs, { lights: true, power: true, marshal: true });
    // the evening
    const got: Any[] = [],
      t0 = performance.now(),
      sink = { nowUs: () => Math.round((performance.now() - t0) * 1000), crossing: (c: Any) => got.push(c), status: (s: Any) => got.push(s), notice: (x: Any) => got.push(x) }, // prettier-ignore
      night = Src.bindAll(STAGES, () => b.settings, sink);
    assert.equal(night.stages[i].lightsBy, 'board');
    night.command({ cmd: 'arm', stage: n, lane: 2, startType: 'standing', maxCutUs: 60e6 }, sink.nowUs());
    night.command({ cmd: 'countdown', stage: n, lane: 2, schedule: { reds: 1, intervalMs: 100, delayMs: 50 }, onJump: 'abort', maxCutUs: 60e6 }, sink.nowUs()); // prettier-ignore
    await until(() => got.some(x => x.kind === 'green'), 'the green');
    assert.equal(got.find(x => x.kind === 'green').lane, 2);
    assert.deepEqual([!!p.sim.slot(1).outputs.green, p.sim.slot(2).outputs.green], [false, true]);
    p.sim.beam(2, 'lap1', true);
    await until(() => got.some(x => x.role), 'the crossing');
    assert.deepEqual([got.find(x => x.role).role, got.find(x => x.role).lane], ['lap', 2]);
    night.off();
  } finally {
    STAGES[i] = before;
    await b.boards.closeAll();
  }
});
test('two cars at once on one group of pins: the start lights are on the screen (ss03)', async () => {
  const s = { ...STAGES.find((x: Any) => x.type === 'crossover'), crossoverMode: 'parallel' },
    p = port(A),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[2].inputs.lap2, 'the pins');
  const settings = { stageSources: Src.assign({}, s, { device: 'board:A' }, [s], D.get) };
  assert.equal(settings.stageSources[s.id].roles.filter((r: Any) => r.role === 'lap').length, 2);
  assert.equal(Src.forHall(s, settings, D.get).lightsBy, 'software');
  assert.equal(Src.forHall({ ...s, crossoverMode: 'double' }, settings, D.get).lightsBy, 'board', 'one car: the lights of the board');
  await b.boards.closeAll();
});

test('an ESP32 with USB of its own is named, and what it cannot do is said (hw18)', () => {
  const d = require('../renderer/hwdetect.js').describe({ usbVendorId: 0x303a, usbProductId: 0x1001 });
  assert.match(d.name, /^ESP32 with its own USB \(303A:1001\)$/i);
  assert.match(d.hint, /classic ESP32/);
  assert.equal(d.likely, null, 'it is not taken for a Rally board');
});

// (a port that the app is closing takes no more bytes)
const feed = (ctrl: Any, b: Uint8Array) => {
  try {
    ctrl?.enqueue(b);
  } catch {
    /* closed */
  }
};
// a port whose reading can break off like a real one: the stream ends with an error (a framing error, a buffer that ran over), and the port has a new one
function rough(o: Any, usb?: [number, number]) {
  const p = port(o, usb),
    made: Any = Object.assign(p, { cut: false, closed: 0, dead: false });
  const { open, close } = p.port;
  let ctrl: Any = null,
    off = () => {};
  const fresh = () => {
    p.port.readable = new ReadableStream({ start: c => void (ctrl = c) });
    if (made.dead) ctrl.error(new Error('The device has been lost'));
  };
  p.port.open = async (x: Any) => {
    await open(x);
    off();
    // (the bytes of the board, and none while the line is bad)
    off = p.sim.onData((b: Uint8Array) => !made.cut && !made.dead && feed(ctrl, b));
    fresh();
  };
  p.port.close = async () => {
    made.closed++;
    off();
    await close();
  };
  // half a line arrives, then the error; the bytes of the next moments are lost
  made.breaks = (half: string) => {
    ctrl.enqueue(Uint8Array.from(Array.from(half, c => c.charCodeAt(0))));
    const was = ctrl;
    setTimeout(() => {
      fresh();
      was.error(new Error('Framing error'));
    }, 10);
  };
  return made;
}
test('a reading error of the port: it stays open, half a line is no message, and the crossing of that moment is asked for again', async () => {
  const p = rough(A),
    b = bench([p]),
    heard: Any[] = [];
  await b.boards.kind.usePort(p.port, { name: 'COM3' });
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start && b.get('board:A').status.state === 'ok', 'the board');
  const link = b.boards.link('board:A');
  link.on((m: Any) => heard.push(m));
  p.sim.beam(2, 'start', true);
  await until(() => heard.some(m => m.type === 'pass'), 'a crossing');
  for (const half of ['X 9', 'T 12']) {
    heard.length = 0;
    p.cut = true;
    p.breaks(half);
    p.sim.beam(1, 'lap1', true);
    await wait(60);
    p.sim.beam(1, 'lap1', false);
    p.cut = false;
    await until(() => heard.some(m => m.type === 'pass' && m.role === 'lap1'), 'the crossing that was lost');
    await wait(100);
    assert.deepEqual(
      heard.filter(m => ['pass', 'restart', 'gone'].includes(m.type)).map(m => m.type),
      ['pass']
    ); // (a hello may come: the state is asked for once more)
    await wait(500);
  }
  assert.deepEqual([p.opened, p.closed, link.boot, b.get('board:A').connected], [1, 0, 1, true]);
});
test('a port whose every reading fails is let go, and looked for again', async () => {
  const p = rough(A),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, { name: 'COM3' });
  await until(() => b.get('board:A')?.connected, 'the board');
  p.dead = true;
  p.breaks('');
  await until(() => p.closed === 1, 'the end of it');
  assert.equal(b.get('board:A').connected, false);
  p.dead = false;
  await until(() => b.get('board:A').connected, 'the board again', 9000);
});

// ---- a board that runs on while its cable is out (an ESP32 with a supply of its own) ----
function lasting(o: Any, usb: [number, number]) {
  const sim = Sim.createSim(o),
    made: Any = { sim, plugged: true, opened: 0 };
  let ctrl: Any = null;
  sim.onData((b: Uint8Array) => feed(ctrl, b));
  sim.start();
  const timer = setInterval(() => sim.tick(), 5);
  test.after(() => clearInterval(timer));
  const p: Any = (made.port = {
    readable: null,
    writable: null,
    getInfo: () => ({ usbVendorId: usb[0], usbProductId: usb[1] }),
    async open() {
      if (!made.plugged) throw new Error('Failed to open serial port.');
      made.opened++;
      p.readable = new ReadableStream({ start: c => void (ctrl = c) });
      p.writable = new WritableStream({ write: c => void (made.plugged && sim.write(c)) });
    },
    async close() {
      ctrl = p.readable = p.writable = null;
    }
  });
  made.pull = () => {
    made.plugged = false;
    const was = ctrl;
    ctrl = p.readable = null;
    was.error(new Error('The device has been lost'));
  };
  return made;
}
async function running() {
  const p = lasting(B, [0x10c4, 0xea60]),
    b = bench([p]),
    got: Any[] = [],
    t0 = performance.now();
  await b.boards.kind.usePort(p.port, { name: 'COM5' });
  await until(() => b.boards.layoutOf('board:B')?.slots[0].inputs.start, 'the pins');
  b.settings.stageSources = Src.assign(b.settings, STAGES[4], { device: 'board:B' }, STAGES, D.get);
  const sink = { nowUs: () => Math.round((performance.now() - t0) * 1000), crossing: (c: Any) => got.push(c), status: (s: Any) => got.push(s), notice: (n: Any) => got.push(n) }, // prettier-ignore
    night = Src.bindAll(STAGES, () => b.settings, sink),
    now = () => sink.nowUs();
  night.command({ cmd: 'arm', stage: 5, startType: 'standing', maxCutUs: 120e6 }, now());
  night.command({ cmd: 'countdown', stage: 5, schedule: { reds: 1, intervalMs: 200, delayMs: 100 }, onJump: 'abort', maxCutUs: 120e6 }, now()); // prettier-ignore
  await until(() => got.some(x => x.kind === 'green'), 'the green');
  const began = now();
  p.sim.beam(1, 'start', true);
  await until(() => got.some(x => x.role === 'start'), 'the start');
  p.sim.beam(1, 'start', false);
  await wait(600);
  return { p, b, got, now, began };
}
test('a cable that comes loose from a board that runs on: the times of the meantime arrive, each once and at its moment', async () => {
  const { p, b, got, now, began } = await running();
  p.pull();
  await wait(300);
  const at = now();
  for (const role of ['split1', 'finish']) {
    p.sim.beam(1, role, true);
    await wait(150);
    p.sim.beam(1, role, false);
  }
  p.plugged = true;
  await until(() => got.some(x => x.role === 'finish'), 'the finish', 9000);
  assert.deepEqual(got.filter(x => x.role).map(x => x.role), ['start', 'split1', 'finish']); // prettier-ignore
  const sec = (role: string) => (got.find(x => x.role === role).tUs - got.find(x => x.role === 'start').tUs) / 1e6;
  assert.ok(Math.abs(sec('split1') - (at - began) / 1e6) < 0.005, `${sec('split1')} s is not ${(at - began) / 1e6} s`);
  assert.ok(
    !got.some(x => /restarted|lost/.test(x.text || '') && !/Board B (is|does)|cable/.test(x.text)),
    JSON.stringify(got.filter(x => x.text))
  );
  assert.equal(b.boards.link('board:B').boot, 1);
  await b.boards.closeAll();
});
test('a cable that comes loose from a board that restarts: the run on it is told as lost', async () => {
  const { p, b, got } = await running();
  p.pull();
  await wait(100);
  p.sim.start();
  await wait(100);
  p.plugged = true;
  await until(() => got.some(x => /restarted: the run on stage 5 is lost/.test(x.text || '')), 'the word of it', 9000);
  assert.equal(b.boards.link('board:B').boot, 2);
  const n = got.length;
  p.sim.beam(1, 'finish', true);
  await until(() => got.slice(n).some(x => x.role === 'finish'), 'the first event of the new start');
  await b.boards.closeAll();
});

test('a sensor that keeps switching is named: on the card of the board, until it is quiet', async () => {
  const p = rough(A),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, { name: 'COM3' });
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start && b.get('board:A').status.state === 'ok', 'the board');
  const pin = b.boards.layoutOf('board:A').slots[1].inputs.start.pin;
  for (let i = 0; i < 600 && b.get('board:A').status.short !== 'noisy sensor'; i++) {
    for (let k = 0; k < 4; k++) p.sim.setPin(pin, k % 2); // (a timer comes every 15 ms at most here)
    await wait(4);
  }
  const s = b.get('board:A').status;
  assert.deepEqual([s.state, s.text], ['warn', 'A sensor keeps switching']);
  assert.match(s.health[0], /^Check the wire and the light: input 2, Start$/);
  p.sim.setPin(pin, 1);
  await until(() => b.get('board:A').status.state === 'ok', 'quiet again');
});

// a Mega whose first group has a finish of its own beside its lap line, for another stage
const lentLayout = () => {
  const l = structuredClone(K.readyLayouts('mega')[0].layout);
  l.slots[0].inputs.finish = { pin: 'A15', inv: 0, blackoutMs: 20, edge: 'b' };
  return l;
};
const hearing = () => {
  const got: Any[] = [],
    t0 = performance.now(),
    sink = { nowUs: () => Math.round((performance.now() - t0) * 1000), crossing: (c: Any) => got.push(c), status: (s: Any) => got.push(s), notice: (n: Any) => got.push(n) }; // prettier-ignore
  return { got, sink, now: () => sink.nowUs() };
};

test('a finish on another group of the same board: it reaches its stage, the board neither ends the run nor cuts, and the other stage hears nothing', async () => {
  const p = port({ ...A, layout: lentLayout() }),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[0].inputs.finish, 'the pins');
  const lay = b.boards.layoutOf('board:A'),
    climb = P.sourceFor(lay, 2, 'board:A'),
    lap = P.sourceFor(lay, 1, 'board:A');
  climb.roles = climb.roles.map((r: Any) => (r.role === 'finish' ? { ...r, input: 'A15' } : r));
  lap.roles = lap.roles.filter((r: Any) => r.role !== 'finish');
  b.settings.stageSources = { [STAGES[0].id]: lap, [STAGES[1].id]: { ...climb, tested: 5 } };
  assert.deepEqual(b.boards.places('board:A'), { 1: STAGES[0].id, 2: STAGES[1].id });
  assert.deepEqual(Src.check(STAGES[1], climb, { stages: STAGES, settings: b.settings, get: D.get }), []);
  const { got, sink, now } = hearing(),
    night = Src.bindAll(STAGES, () => b.settings, sink),
    sent = () => b.boards.link('board:A').lastLines.filter((l: Any) => l.out).map((l: Any) => l.text); // prettier-ignore
  night.command({ cmd: 'arm', stage: 1, startType: 'flying', maxCutUs: 60e6 }, now());
  night.command({ cmd: 'power', stage: 1, on: true }, now());
  night.command({ cmd: 'countdown', stage: 2, schedule: { reds: 1, intervalMs: 100, delayMs: 50 }, onJump: 'abort', maxCutUs: 60e6 }, now()); // prettier-ignore
  await until(() => got.some(x => x.kind === 'green'), 'the green');
  assert.match(sent().filter((l: string) => l.startsWith('ARM 2')).pop(), /fin=- .*max=6\d{4} .*cut=1 pf=0/); // prettier-ignore
  assert.match(
    sent()
      .filter((l: string) => l.startsWith('START 2'))
      .pop(),
    /j=a/,
    'its own start line: the board still sees a jump'
  );
  // the finish that the board knows as this group's own, but nobody uses: nothing happens
  p.sim.beam(2, 'finish', true);
  p.sim.beam(2, 'split1', true);
  await until(() => got.some(x => x.role === 'split1'), 'the split');
  p.sim.beam(1, 'finish', true);
  await until(() => got.some(x => x.role === 'finish'), 'the finish');
  await wait(60);
  const cars = got.filter(x => x.role);
  assert.deepEqual(cars.map(x => [x.stage, x.role]), [[2, 'split1'], [2, 'finish']]); // prettier-ignore
  assert.deepEqual([p.sim.slot(2).outputs.power, p.sim.slot(2).state], [true, 'r'], 'the board leaves the end to the app');
  assert.equal(p.sim.slot(1).state, 'a', 'the stage of that group waits on');
  night.command({ cmd: 'power', stage: 2, on: false }, now());
  night.desk({ stage: 2, state: 'Finished', held: false });
  await until(() => p.sim.slot(2).state === 'f' && !p.sim.slot(2).outputs.power, 'the end, by the app');
  night.command({ cmd: 'disarm', stage: 1 }, now());
  night.command({ cmd: 'disarm', stage: 2 }, now());
  await until(() => !b.boards.busy('board:A'), 'the free board');
  night.off();
  // another setting saved to the board: the sensors of both stages stay as they were chosen
  await b.get('board:A').setBlackout('A14', 50);
  const roles = (i: number) => b.settings.stageSources[STAGES[i].id].roles.map((r: Any) => r.role + ' ' + r.input).sort();
  assert.deepEqual(roles(1), ['finish A15', 'marshal D3', 'split1 A10', 'split2 A11', 'start A9']);
  assert.deepEqual(roles(0), ['lap A8', 'marshal D2']);
  assert.equal(b.settings.stageSources[STAGES[1].id].tested, 5);
  // its pin moves: the stage goes along
  b.boards.edit('board:A', P.setRole(b.boards.draftOf('board:A'), 1, 'finish', 'D19'));
  assert.equal((await b.boards.save('board:A')).ok, true);
  assert.ok(roles(1).includes('finish D19'), roles(1).join());
  await b.boards.closeAll();
});

test('a finish on a second board: the first keeps the stage and its lights, and the time between them is right', async () => {
  const pa = port({ ...A, ppm: 300 }),
    pb = port({ ...B, ppm: -300 }, [0x10c4, 1]),
    b = bench([pa, pb]);
  await b.boards.kind.usePort(pa.port, {});
  await b.boards.kind.usePort(pb.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start && b.boards.layoutOf('board:B')?.slots[0].inputs.start, 'the pins');
  const src = P.sourceFor(b.boards.layoutOf('board:A'), 2, 'board:A'),
    pin = b.boards.layoutOf('board:B').slots[0].inputs.finish.pin;
  src.roles = src.roles.map((r: Any) => (r.role === 'finish' ? { ...r, device: 'board:B', input: pin } : r));
  b.settings.stageSources = { [STAGES[1].id]: src };
  assert.deepEqual(
    Src.check(STAGES[1], src, { stages: STAGES, settings: b.settings, get: D.get }).map((x: Any) => [x.level, x.code]),
    [['warn', 'board']]
  );
  const { got, sink, now } = hearing(),
    night = Src.bindAll(STAGES, () => b.settings, sink);
  night.command({ cmd: 'countdown', stage: 2, schedule: { reds: 1, intervalMs: 100, delayMs: 50 }, onJump: 'abort', maxCutUs: 60e6 }, now()); // prettier-ignore
  await until(() => got.some(x => x.kind === 'green'), 'the green');
  assert.equal(pa.sim.slot(2).outputs.green, true, 'the lights are on the first board');
  assert.equal(pb.sim.slot(1).state, 'i', 'the second one only watches');
  const t1 = performance.now();
  pa.sim.beam(2, 'split1', true);
  await wait(700);
  const t2 = performance.now();
  pb.sim.beam(1, 'finish', true);
  await until(() => got.some(x => x.role === 'finish'), 'the finish');
  const [a, z] = got.filter(x => x.role);
  assert.deepEqual([a.source, z.source, z.stage], ['board:A', 'board:B', 2]);
  assert.ok(Math.abs((z.tUs - a.tUs) / 1000 - (t2 - t1)) < 25, `${(z.tUs - a.tUs) / 1000} is not ${t2 - t1}`); // (this test runs in real time)
  assert.equal(pa.sim.slot(2).outputs.power, true);
  // a stop by the marshal that only the app knows of: a person gives the power back
  night.command({ cmd: 'power', stage: 2, on: true }, now());
  night.command({ cmd: 'power', stage: 2, on: false, stop: true }, now());
  await until(() => !pa.sim.slot(2).outputs.power, 'the power off');
  await wait(60);
  assert.equal(b.get('board:A').powerHeld(2), 'The marshal stopped it');
  assert.equal(b.get('board:A').powerBack(2).ok, true);
  await until(() => pa.sim.slot(2).outputs.power, 'the power back');
  assert.equal(b.get('board:A').powerHeld(2), '');
  night.off();
  await b.boards.closeAll();
});

test('two stages that want the same group of pins: said, and a stage with a choice leaves it to the other one', async () => {
  const p = port({ ...A, layout: lentLayout() }),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[0].inputs.finish, 'the pins');
  const r = (role: string, input: string) => ({ role, device: 'board:A', input }),
    see = (i: number) =>
      Src.check(STAGES[i], b.settings.stageSources[STAGES[i].id], { stages: STAGES, settings: b.settings, get: D.get })
        .filter((x: Any) => x.code === 'board')
        .map((x: Any) => x.level + ' ' + x.text);
  // the climb starts on group 1 and ends on group 2; group 1 is all that the lap loop has
  b.settings.stageSources = {
    [STAGES[0].id]: { device: 'board:A', roles: [r('lap', 'A8')] },
    [STAGES[1].id]: { device: 'board:A', roles: [r('start', 'A15'), r('finish', 'A12')] }
  };
  assert.deepEqual(b.boards.places('board:A'), { 1: STAGES[0].id, 2: STAGES[1].id });
  assert.deepEqual([see(0), see(1)], [[], []]);
  b.settings.stageSources[STAGES[1].id].roles = [r('start', 'A15')];
  assert.match(see(1)[0], /^bad .*belong to stage 1 /);
  await b.boards.closeAll();
});

test('a stage that is driven the other way round: the board keeps its cut at max time; where it cannot, its page says why', async () => {
  const p = port(A),
    b = bench([p]),
    before = STAGES[1];
  STAGES[1] = { ...before, reversed: true };
  try {
    await b.boards.kind.usePort(p.port, {});
    await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start, 'the pins');
    b.settings.stageSources = { [before.id]: P.sourceFor(b.boards.layoutOf('board:A'), 2, 'board:A') };
    const { got, sink, now } = hearing(),
      night = Src.bindAll(STAGES, () => b.settings, sink);
    night.command({ cmd: 'countdown', stage: 2, schedule: { reds: 1, intervalMs: 100, delayMs: 50 }, onJump: 'abort', maxCutUs: 400000 }, now()); // prettier-ignore
    await until(() => got.some(x => x.kind === 'green'), 'the green');
    // the beam that the board knows as the finish is the start now
    p.sim.beam(2, 'finish', true);
    await until(() => got.some(x => x.role === 'start'), 'the start');
    assert.equal(p.sim.slot(2).outputs.power, true);
    // (the app does nothing: the board cuts alone)
    await until(() => got.some(x => x.kind === 'maxCut'), 'the cut of the board');
    assert.equal(p.sim.slot(2).outputs.power, false);
    night.off();
    const src = Src.sourceOf(STAGES[1], b.settings),
      why = (run: object) => b.boards.noCut('board:A', src, S.cfgFor(Src.forHall(STAGES[1], b.settings, D.get), { run }));
    assert.equal(why({ maxTimeSec: 120 }), '');
    assert.match(why({ maxTimeSec: 4000 }), /over 1 hour/);
    assert.match(why({ maxTimeSec: 120, startType: 'flying' }), /does not see the car leave/);
  } finally {
    STAGES[1] = before;
    await b.boards.closeAll();
  }
});

test('a start on track power without a relay on its own group of pins is said', async () => {
  const layout = structuredClone(A.layout);
  delete layout.slots[1].outputs.power;
  const p = port({ ...A, layout }),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start, 'the pins');
  const say = (i: number, startType: string, outputs?: object) =>
    Src.check(
      STAGES[i],
      { ...P.sourceFor(b.boards.layoutOf('board:A'), i + 1, 'board:A'), ...(outputs ? { outputs } : {}) },
      { settings: b.settings, get: D.get, startType }
    ) // prettier-ignore
      .filter((x: Any) => x.code === 'board')
      .map((x: Any) => x.level + ' ' + x.text);
  assert.match(say(1, 'power')[0], /^warn The start is on track power, but nothing switches it: its group of pins has no power relay/);
  assert.deepEqual(say(1, 'standing'), []);
  assert.deepEqual(say(0, 'power'), [], 'the group of the other stage has one');
  assert.match(say(0, 'power', { lights: true, power: false })[0], /nothing switches it/);
  // the app was told that this stage has a relay, as the board has some
  assert.match(say(1, 'standing', { power: true })[0], /^warn Its group of pins has no power relay/);
  await b.boards.closeAll();
});

test('a Mega with a 74HC595 chip: saved to the board, and a relay on the chain switches', async () => {
  const p = port(A),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start, 'the pins');
  const { layout, lost } = P.chips(b.boards.draftOf('board:A'), 1, 'mega');
  assert.deepEqual(lost, []);
  b.boards.edit('board:A', P.setRole(layout, 2, 'power', 'Q3'));
  assert.ok(b.boards.changesOf('board:A').includes('The 74HC595 chain has 1 chip'));
  assert.equal((await b.boards.save('board:A')).ok, true);
  assert.deepEqual([p.sim.saved().options.sr, p.sim.saved().slots[1].outputs.power.pin], [1, 'Q3']);
  b.boards.link('board:A').send('P 2 1');
  await until(() => p.sim.slot(2).outputs.power, 'the relay on the chain');
  await b.boards.closeAll();
});

test('more red lights or splits than a board has: said on its stage', async () => {
  const p = port(A),
    b = bench([p]);
  await b.boards.kind.usePort(p.port, {});
  await until(() => b.boards.layoutOf('board:A')?.slots[1].inputs.start, 'the pins');
  const src = P.sourceFor(b.boards.layoutOf('board:A'), 2, 'board:A'),
    say = (more: object, roles: Any[] = []) =>
      Src.check({ ...STAGES[1], ...more }, { ...src, roles: [...src.roles, ...roles] }, { settings: b.settings, get: D.get })
        .filter((x: Any) => x.code === 'board')
        .map((x: Any) => x.level + ' ' + x.text);
  assert.deepEqual(say({}), []);
  assert.match(say({ overrides: { run: { lights: { reds: 8 } } } })[0], /^warn The rulebook counts 8 red lights, a Rally board has 5/);
  assert.deepEqual(say({ overrides: { run: { startType: 'flying', lights: { reds: 8 } } } }), []);
  assert.match(say({ splits: 5 })[0], /^warn A group of pins has 4 splits at most: for split 5 /);
  assert.deepEqual(say({ splits: 5 }, [{ role: 'split5', device: 'board:A', input: 'A13' }]), [], 'a sensor of another group');
  await b.boards.closeAll();
});
