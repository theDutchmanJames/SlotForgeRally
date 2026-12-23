'use strict';
// The scene of the approved preview hall-control.html for the real-app checks: the sample event (tests/fixtures/rally) played by the hall simulator up to
// 20:42:56, as the snapshot a hall can be opened from, with the sources and records of DATA.md.
type Any = any; // the modules of the renderer, in the page and in the tests
const fs = require('node:fs'),
  path = require('node:path');
const strip = require('../../quiet-strip.cts');
const Sim = require('../../../renderer/rally/sim.js'),
  F = require('../../../tests/fixtures/rally/winter-runs.ts');

/** DATA §7: overall and per class */
const RECORDS = {
  1: [[null, 41.52, 'Pieter Jansen', 3, 'Subaru Impreza Rally', '2026-11-24']],
  2: [[null, 25.61, 'Lotte Visser', 7, 'Lancia 037', '2026-11-24']],
  3: [[null, 51.4, 'Jeroen Bakker', 2, 'Audi Quattro A2', '2026-10-27']],
  4: [[null, 47.05, 'Sanne de Vries', 12, 'Peugeot 205 T16', '2026-11-24']],
  5: [[null, 19.84, 'Pieter Jansen', 3, 'Subaru Impreza Rally', '2026-11-24']]
};
const records = () =>
  Object.fromEntries(
    Object.entries(RECORDS).map(([s, list]) => [
      s,
      list.map(([classId, sec, name, no, car, date]) => ({ classId, us: Math.round(Number(sec) * 1e6), name, no, car, date }))
    ])
  );
/** DATA §9: the devices of the hall. Board A on stages 1 to 3, a DS-200 on stage 4 and Board B (an older sketch) on stage 5: a fake board
 *  (tests/fixtures/rally/fakeboard.ts) and a DS link without a box. Also run in the page, so only with what it is given; gives what steers them. */
function devices(m: Any, stages: Any[]) {
  for (const k of ['board', 'ds']) if (m.Devices.kind(k)) m.Devices.unregister(k);
  const boards = m.FakeBoards.create([{ ...m.FakeBoards.HALL, name: 'Board A' }, { ...m.FakeBoards.B, name: 'Board B' }], m.DeviceFacts.of('board')), // prettier-ignore
    ds = m.DsTiming.createLink({ now: () => performance.now() }),
    list = stages.map(s => m.RallyStage.clean(s));
  m.Devices.register(boards.kind);
  m.Devices.register(m.LapBoxes.ds({ link: ds, settings: () => ({ dsType: 'ds200' }), lanes: m.DsTiming.lanes, typeName: m.Hardware.dsTypeName, actions: { port: () => 'COM4' } })); // prettier-ignore
  ds.setConnected(true, 'ds200');
  let stageSources = {};
  list.forEach((s, i) => {
    stageSources = m.StageSources.assign({ stageSources }, s, { device: ['board:A', 'board:A', 'board:A', 'ds', 'board:B'][i] }, list);
    stageSources = m.StageSources.patch({ stageSources }, s, { tested: 1 });
  });
  return { boards, ds, stageSources };
}
/** the hall at a moment (a snapshot), and the moment */
function atWall(wall: number) {
  const sim = Sim.create(F.replay());
  sim.stepTo(wall);
  return { snapshot: sim.hall.snapshot(), wall, records: records() };
}
/** at 20:42:56 */
const at2043 = () => atWall(F.NOW);
/** in the first slot, 19:12: some cars have a time, and no group has finished a stage */
const early = () => atWall(F.NOW - 91 * 60000);
// the fake board as a page script
const fakeBoards = () => strip(fs.readFileSync(path.resolve(__dirname, '../../../tests/fixtures/rally/fakeboard.ts'), 'utf8'), { mode: 'strip' }); // prettier-ignore
/** page code that opens a scene; the clock stands still until the check moves it */
const openScene = (scene: ReturnType<typeof at2043>, more = '') => `
  const scene = ${JSON.stringify(scene)};
  window.qaScene = structuredClone(scene);
  window.qaClock = HallRun.clock({ wall: scene.wall, us: scene.snapshot.nowUs, rate: 0 });
  window.qaStore = HallStore.memory({ records: scene.records });
  ${fakeBoards()};
  window.Fake = (${devices})({ Devices, DeviceFacts, DsTiming, Hardware, LapBoxes, RallyStage, StageSources, FakeBoards }, scene.snapshot.event.stages);
  state.settings = { ...state.settings, stageSources: Fake.stageSources };
  await HallControl.open({ snapshot: scene.snapshot, clock: qaClock, records: scene.records, store: qaStore, focus: 3, voice: false, ${more} });
  HallControl.setScreens(() => ['Main · Hall Control', 'Screen 2 · Hall Overview', 'Screen 3 · Stage-side clock', 'LAN · 7 phones']);
  state.tab = 'hall';
  await render();`;

module.exports = { at2043, early, openScene, records, devices, fakeBoards };
