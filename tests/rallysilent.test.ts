'use strict';
// A Rally board that does not answer, in the running hall: the board simulator (renderer/rallysim.ts) on a virtual port, the boards of the app, and a real
// session of Hall Control, in real time. Start and the key of the stage take over, as the check before the start says; the board that comes back joins in
// and starts nothing a second time.
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/devices.js'),
  RB = require('../renderer/rallyboard.js'),
  K = require('../renderer/rallylink.js'),
  P = require('../renderer/rallypins.js'),
  Sim = require('../renderer/rallysim.js'),
  Src = require('../renderer/stagesources.js'),
  Keys = require('../renderer/keyboarddevice.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // the engine's records, the boards and the settings as the test reads them
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (f: () => unknown, what: string, ms = 8000) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(10)) if (f()) return;
  assert.fail('waited too long for ' + what);
};
const T0 = Date.UTC(2026, 11, 22, 19, 0),
  open: Any[] = [];
after(async () => {
  for (const b of open) await b.end();
});
// Quarry Climb (stage 2, from point to point, two splits) on slot 2 of a Mega. there: whether the board is plugged in when the hall opens
async function hall(there = true) {
  for (const b of open.splice(0)) await b.end();
  let settings: Any = {};
  const sim = Sim.createSim({ board: 'mega', layout: K.readyLayouts('mega')[0].layout, id: 'A', uid: '7F3A12C4', name: 'Hall board' }),
    line = { mute: false }; // (mute: the port is open, but nothing gets through, either way)
  const onData = sim.onData,
    write = sim.write;
  sim.onData = (f: Any) => onData((b: Uint8Array) => !line.mute && f(b));
  sim.write = (b: Uint8Array) => (line.mute ? undefined : write(b));
  const port = Object.assign(sim.asPort(), { getInfo: () => ({ usbVendorId: 0x2341, usbProductId: 0x42 }) }),
    event = { ...Demo.event(T0), simulated: false, slot: 1, overrides: { run: { practice: { mode: 'none' }, lights: { reds: 2, intervalMs: 300, randomDelayMs: [200, 300] } } } }, // prettier-ignore
    stages = event.stages.map(Tm.own),
    boards = RB.create({ settings: () => settings, save: async (p: Any) => (settings = { ...settings, ...structuredClone(p) }), ports: async () => [port], stages: () => stages }), // prettier-ignore
    keys = Keys.create({ settings: () => settings });
  for (const id of ['board', 'keyboard']) D.unregister(id);
  D.register(boards.kind);
  D.register(keys.kind);
  await boards.kind.usePort(port, { name: 'COM3' });
  await until(() => boards.layoutOf('board:A')?.slots[1].inputs.finish, 'the pins');
  settings = { ...settings, stageSources: { [stages[1].id]: { ...P.sourceFor(boards.layoutOf('board:A'), 2, 'board:A'), tested: 1 } } };
  if (!there) await boards.closeAll();
  Src.setProvider({ list: () => stages, fallback: () => null, mayChange: () => '', changed: () => {} });
  // (the event as the hall opens it: every stage as its source makes it)
  event.stages = event.stages.map((s: Any) => ({ ...s, ...(Tm.fit(s, settings) || {}) }));
  const clock = Run.clock({ wall: T0, us: 0, steady: () => performance.now() }),
    h = H.create({ event, nowUs: 0, wall: T0 }),
    s = Run.create({ hall: h, clock, store: Store.memory(), timing: { settings: () => settings, press: keys.press } });
  s.start();
  const timer = setInterval(() => s.tick(), 15);
  const heard: string[] = [];
  sim.onData((b: Uint8Array) => heard.push(Buffer.from(b).toString()));
  const b: Any = {
    s, h, sim, line, heard, boards, port,
    data: () => h.desk(2).data,
    attempts: () => h.runs().find((r: Any) => r.entryId === b.data().entryId && r.stage === 2)?.attempts || [],
    view: () => h.view(clock.nowUs()).desks.find((d: Any) => d.stage === 2),
    says: () => s.scene(2).message(2)?.text || '',
    ready() {
      assert.equal(s.commands(2, ['next', 'arm']).error, undefined);
      assert.equal(b.data().state, 'Ready');
    },
    async end() {
      clearInterval(timer);
      s.timing.stop();
      await s.stop(true);
      await boards.closeAll();
    }
  }; // prettier-ignore
  assert.equal(h.cfgOf(2).stage.lightsBy, 'board', 'the lights are the board’s');
  open.push(b);
  return b;
}
// two splits and the finish with the key, half a second apart: the time is the one of the last press
async function drive(b: Any, presses = 3) {
  for (let i = 0; i < presses; i++) {
    await wait(620);
    b.s.key(2);
  }
}
const timed = (b: Any) => b.attempts().filter((a: Any) => a.kind === 'timed');

test('a board that is not there from the start: Start counts down on the screen, and the key times the car', async () => {
  const b = await hall(false);
  b.ready();
  b.s.key(2);
  assert.match(b.says(), /Start the lights first/);
  assert.equal(b.s.commands(2, ['start']).error, undefined);
  assert.match(b.says(), /The board does not answer: the lights are on the screen, and F2 times the car/);
  assert.equal(b.view().lightsOnScreen, true);
  await until(() => b.view().lights.reds === 2, 'both reds on the screen');
  await until(() => b.data().state === 'Running', 'the green');
  await drive(b);
  assert.equal(b.data().state, 'Finished');
  const [a] = timed(b),
    r = b.h.results().find((x: Any) => x.stage === 2);
  // from the green to the third press: the splits are the first two
  assert.equal(r.measuredUs, a.raw.at(-1).tUs - a.greenUs);
  assert.deepEqual([timed(b).length, a.raw.length, r.status, a.onScreen], [1, 3, 'ok', true]);
});

test('a board that goes silent after the call: the same, also before the app knows it', async () => {
  const b = await hall();
  b.ready();
  b.line.mute = true;
  // (Start in the same moment: the app still thinks that the board counts down, sees that it does not answer, and puts the car back to ready)
  b.s.commands(2, ['start']);
  assert.equal(b.view().lightsOnScreen, false);
  await until(() => b.data().state === 'Ready', 'the car back at the start');
  assert.match(b.says(), /The board stopped answering during the lights\. Start again: they are on the screen then, and F2 times the car/);
  b.s.commands(2, ['start']);
  assert.equal(b.view().lightsOnScreen, true);
  await until(() => b.data().state === 'Running', 'the green');
  // now the board is back while the car drives: it hears no countdown, gives no second green, and its beam and the key are one crossing
  const n = b.heard.length;
  b.line.mute = false;
  await until(() => D.get('board:A').connected && !D.get('board:A').status.silent, 'the board again');
  const green = timed(b).at(-1).greenUs;
  await wait(1200);
  assert.deepEqual([b.data().state, timed(b).at(-1).greenUs, timed(b).length], ['Running', green, 2]);
  assert.doesNotMatch(b.heard.slice(n).join(''), /^(CD|GO|G) /m, 'no countdown on the board');
  b.s.key(2);
  assert.match(b.says(), /times this stage: the key only counts while it does not answer/);
  for (const role of ['split1', 'split2', 'finish']) {
    b.sim.beam(2, role, true);
    await wait(700);
    b.sim.beam(2, role, false);
  }
  await until(() => b.data().state === 'Finished', 'the finish on the board');
  assert.equal(b.h.results().filter((x: Any) => x.stage === 2 && x.status === 'ok').length, 1);
  assert.deepEqual(timed(b).map((a: Any) => a.end), ['aborted', 'finished']); // prettier-ignore
});

test('a board that goes silent during the reds and comes back during the next ones: one green, one run', async () => {
  const b = await hall();
  b.ready();
  b.s.commands(2, ['start']);
  await until(() => b.sim.slot(2).outputs.red1, 'the first red on the board');
  b.line.mute = true;
  await until(() => b.data().state === 'Ready' || b.data().state === 'Running', 'what the app makes of it');
  assert.equal(b.data().state, 'Ready', 'its green was not heard');
  b.s.commands(2, ['start']);
  await until(() => b.view().lights.reds === 1, 'the first red on the screen');
  b.line.mute = false;
  await until(() => b.data().state === 'Running', 'the green of the screen');
  const { greenUs } = timed(b).at(-1);
  await wait(1500);
  assert.deepEqual([b.data().state, timed(b).length, timed(b).at(-1).greenUs], ['Running', 2, greenUs]);
  assert.notEqual(b.sim.slot(2).state, 'countdown');
  // the board times the rest
  for (const role of ['split1', 'split2', 'finish']) {
    b.sim.beam(2, role, true);
    await wait(700);
    b.sim.beam(2, role, false);
  }
  await until(() => b.data().state === 'Finished', 'the finish');
  assert.equal(timed(b).at(-1).raw.length, 3);
});
