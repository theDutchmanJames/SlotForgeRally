'use strict';
// The scene of the approved preview hall-control.html for the real-app checks: the sample event (tests/fixtures/rally) played by the hall simulator up to
// 20:42:56, as the snapshot a hall can be opened from, with the sources and records of DATA.md.
const Sim = require('../../../renderer/rally/sim.js'),
  F = require('../../../tests/fixtures/rally/winter-runs.ts');

const day = (d: string) => d;
/** DATA §7: overall and per class */
const RECORDS = {
  1: [[null, 41.52, 'Pieter Jansen', 3, 'Subaru Impreza WRC', day('2026-11-24')]],
  2: [[null, 25.61, 'Lotte Visser', 7, 'Lancia 037', day('2026-11-24')]],
  3: [[null, 51.4, 'Jeroen Bakker', 2, 'Audi Quattro A2', day('2026-10-27')]],
  4: [[null, 47.05, 'Sanne de Vries', 12, 'Peugeot 205 T16', day('2026-11-24')]],
  5: [[null, 19.84, 'Pieter Jansen', 3, 'Subaru Impreza WRC', day('2026-11-24')]]
};
const records = () =>
  Object.fromEntries(
    Object.entries(RECORDS).map(([s, list]) => [
      s,
      list.map(([classId, sec, name, no, car, date]) => ({ classId, us: Math.round(Number(sec) * 1e6), name, no, car, date }))
    ])
  );
/** DATA §9: the boards of the hall, as plain data (the page makes sources of them) */
const BOARDS = [
  { id: 'A', kind: 'board', name: 'Board A', detail: 'Mega · COM3', stages: [1, 2, 3], state: 'ok', text: 'ok', outputs: 'lights · power' },
  { id: 'B', kind: 'board', name: 'Board B', detail: 'ESP32 · COM5', stages: [5], state: 'warn', text: 'old sketch', outputs: 'lights · power' }, // prettier-ignore
  { id: 'DS', kind: 'ds', name: 'DS-200', detail: 'COM4', stages: [4], state: 'ok', text: 'ok', outputs: 'no lights/power' }
];
/** the hall at 20:42:56 (a snapshot), and the moment */
function at2043() {
  const sim = Sim.create(F.replay());
  sim.stepTo(F.NOW);
  return { snapshot: sim.hall.snapshot(), wall: F.NOW, records: records(), boards: BOARDS };
}
/** page code that opens a scene; the clock stands still until the check moves it */
const openScene = (scene: ReturnType<typeof at2043>, more = '') => `
  const scene = ${JSON.stringify(scene)};
  window.qaClock = HallRun.clock({ wall: scene.wall, us: scene.snapshot.nowUs, rate: 0 });
  window.qaStore = HallStore.memory({ records: scene.records });
  const sources = scene.boards.map(b => ({ ...b,
    status: () => ({ state: b.state, text: b.text }),
    facts: n => ({ inputs: b.kind === 'ds' ? 'lap line' : HallSources.inputsOf(RallyStage.clean(scene.snapshot.event.stages[n - 1])), outputs: b.outputs, lights: b.kind !== 'ds', power: b.kind !== 'ds' }),
    start() {}, stop() {}, command() {}, lastPass: n => n === 4 ? scene.wall - 10210 : null }));
  await HallControl.open({ snapshot: scene.snapshot, clock: qaClock, sources, records: scene.records, store: qaStore, focus: 3, voice: false, ${more} });
  HallControl.setScreens(() => ['Main · Hall Control', 'Screen 2 · Hall Overview', 'Screen 3 · Stage-side clock', 'LAN · 7 phones']);
  state.tab = 'hall';
  await render();`;

module.exports = { at2043, openScene, records, BOARDS };
