'use strict';
// Which port the DS comes back on after its connection was lost (renderer/dsui.ts), when another device has the same USB chip. A DS says nothing by itself, so a
// wrong port looks like a quiet DS. Never a port that was there while the DS was gone, never a Rally board (it is listened to), and no guess between two.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  vm = require('node:vm');
const D = require('../renderer/devices.js'),
  RB = require('../renderer/rallyboard.js'),
  K = require('../renderer/rallylink.js'),
  Sim = require('../renderer/rallysim.js');
type Any = any; // ports and the page's own state as the test reads them
const ui = fs.readFileSync(path.join(__dirname, '../renderer/dsui.js'), 'utf8');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const CHIP = { usbVendorId: 0x1a86, usbProductId: 0x7523 };

function port(info: Any = CHIP) {
  const p: Any = {
    opened: 0,
    wrote: 0,
    getInfo: () => info,
    async open() {
      p.opened++;
      p.readable = new ReadableStream({ start: (c: Any) => void (p.in = c) });
      p.writable = { getWriter: () => ({ write: async () => void p.wrote++, close: async () => {}, releaseLock() {} }) };
    },
    setSignals: async () => {},
    getSignals: async () => ({}),
    async close() {}
  };
  return p;
}
const open: Any[] = [];
// (a check that fails leaves a port that is read, and the file would not end)
test.afterEach(async () => {
  for (const x of open.splice(0)) await x.run('dscClose()');
});
// the DS page with a DS that was connected, and the registry of devices
async function lostDs(others: Any[], R = D.create()) {
  const x: Any = { ds: port(), listed: [], R };
  const ctx: Any = vm.createContext({
    Hardware: require('../renderer/hardware.js'),
    DsTiming: require('../renderer/dstiming.js'),
    Devices: R,
    performance: { now: () => 1250 },
    document: { getElementById: () => null },
    setTimeout,
    setInterval: () => 1, // (the tries are made by the test)
    clearInterval: () => {},
    navigator: { serial: { getPorts: async () => [...x.listed] } },
    state: { settings: { dsType: 'ds200', dsDevice: { vid: CHIP.usbVendorId, pid: CHIP.usbProductId } } }
  });
  vm.runInContext(ui, ctx);
  x.run = (s: string): Any => vm.runInContext(s, ctx);
  open.push(x);
  ctx.port = x.ds;
  x.listed = [x.ds, ...others];
  x.run('dsc.dev=port;dsc.info=port.getInfo()');
  assert.equal(await x.run('dscOpen()'), true);
  // the cable comes loose
  x.listed = [...others];
  x.ds.in.close();
  await x.run('dsc.loop');
  await wait(0);
  assert.equal(x.run('dsc.open'), false);
  x.try = () => x.run('dscRetryNow()');
  x.on = () => (x.run('dsc.open') ? x.run('dsc.dev') : null);
  return x;
}

test('a device that was there while the DS was gone is not the DS', async () => {
  const other = port(),
    x = await lostDs([other]);
  assert.equal(await x.try(), false);
  assert.equal(other.opened, 0);
  assert.match(x.run('dsc.message'), /same USB chip/);
  // the DS is back on a port the app has not seen: that is the one
  const back = port();
  x.listed = [other, back];
  assert.equal(await x.try(), true);
  assert.equal(x.on(), back);
  assert.equal(other.opened, 0);
  await x.run('dscClose()');
});

test('the same port as before is the DS, whatever else is there; two new ones are not guessed between', async () => {
  const x = await lostDs([port()]);
  x.listed.push(port(), x.ds);
  assert.equal(await x.try(), true);
  assert.equal(x.on(), x.ds);
  await x.run('dscClose()');
  const y = await lostDs([]),
    two = [port(), port()];
  y.listed = two;
  assert.equal(await y.try(), false);
  assert.deepEqual([two[0].opened, two[1].opened], [0, 0]);
  assert.match(y.run('dsc.message'), /Choose its port/);
  // another chip is never the DS
  y.listed = [port({ usbVendorId: 0x2341, usbProductId: 1 })];
  assert.equal(await y.try(), false);
  await y.run('dscClose()');
});

// a Rally board on the same chip, known to the app
function boardOn(ports: () => Any[]) {
  const sim = Sim.createSim({ board: 'nano', layout: K.readyLayouts('nano')[0].layout, id: 'N', uid: '00C0FFEE' }),
    p: Any = Object.assign(sim.asPort(), { getInfo: () => CHIP });
  const settings: Any = { devices: { 'board:N': { uid: '00C0FFEE', board: 'nano', usb: { vid: CHIP.usbVendorId, pid: CHIP.usbProductId } } } }; // prettier-ignore
  const boards = RB.create({ settings: () => settings, save: async (s: Any) => Object.assign(settings, structuredClone(s)), ports: async () => ports(), stages: () => [] }); // prettier-ignore
  return { p, boards };
}
// (the boards of the app claim their ports in the one registry)
test('a Rally board that is plugged in while the DS is gone: it is connected as the board, and the DS on its own port', async () => {
  let list: Any[] = [];
  const b = boardOn(() => list);
  D.unregister('board');
  D.register(b.boards.kind);
  try {
    const x = await lostDs([], D);
    x.listed = list = [b.p];
    assert.equal(await x.try(), false);
    assert.equal(x.on(), null, 'the board is not taken for the DS');
    assert.equal(b.boards.connected('board:N'), true, 'it is what it is');
    const back = port();
    x.listed = list = [b.p, back];
    assert.equal(await x.try(), true);
    assert.equal(x.on(), back);
    assert.equal(back.wrote, 0, 'nothing is written to a DS');
    await x.run('dscClose()');
  } finally {
    await b.boards.closeAll();
    D.unregister('board');
  }
});

test('Connect and the start of the app: the same care', async () => {
  let list: Any[] = [];
  const b = boardOn(() => list);
  D.unregister('board');
  D.register(b.boards.kind);
  D.register({
    id: 'ds',
    name: 'DS',
    key: 'dsDevice',
    icon: 'box',
    instances: () => [],
    onEvent: () => () => {},
    onChange: () => () => {}
  });
  try {
    const x = await lostDs([], D);
    x.run('dscRetryStop()');
    x.listed = list = [b.p];
    assert.equal(await x.run('dscAutoConnect()'), false);
    assert.equal(b.boards.connected('board:N'), true);
    // the known board is somewhere else today: the DS is found (it is listened to first, and nothing is written)
    await b.boards.closeAll();
    const back = port();
    x.listed = list = [back];
    assert.equal(await x.run('dscAutoConnect()'), true);
    assert.deepEqual([x.on() === back, back.wrote], [true, 0]);
    await x.run('dscClose()');
    x.listed = [port(), port()];
    await b.boards.closeAll();
    D.unregister('board');
    assert.equal(await x.run('dscAutoConnect()'), false, 'two that look the same: a person says which');
  } finally {
    await b.boards.closeAll();
    D.unregister('board');
    D.unregister('ds');
  }
});
