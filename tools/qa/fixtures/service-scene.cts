'use strict';
// The sample night with the rally game systems on (the examples of ENGINE-SPEC §9): at 20:27 group A is between its loops, car 7 with worn gravel tyres
// and a bent suspension, car 5 with a broken gearbox; in another version car 5 had a puncture on Twin Ridge (52.18 + 1.22 = 53.40).
type Any = any; // the modules of the renderer, as the tests and the checks read them
const Sim = require('../../../renderer/rally/sim.js'),
  Hall = require('./hall-scene.cts'),
  Runs = require('../../../tests/fixtures/rally/winter-runs.ts'),
  F = require('../../../tests/fixtures/rally/winter-event.ts');

const hit = (no: number, part: string, levels: number, stage: number, reason: string) => ({ entryId: 'e' + no, part, levels, stage, reason, by: 'Director', wall: F.at('19:20') }); // prettier-ignore
const start = (no: number, wear: number) => ({ ['e' + no + '@0']: { tyres: 'gravelSoft', fuelL: 18, repair: [], wear, by: 'Director', wall: F.at('18:50') } });
/** service, tyres and damage on the clock; fuel and weather show only */
const GAME = {
  service: { mode: 'clock' },
  fuel: { mode: 'show' },
  tyres: { mode: 'clock', spare: { carry: false } },
  damage: { mode: 'clock' },
  weather: { mode: 'show', from: 'seeded' }
};
// a hall as it stands at a moment of the night, with these settings on its event
function at(time: string, game: Any, more: Any = {}, plan?: Any) {
  const sim = Sim.create(Runs.replay(plan ? { plan } : {})),
    wall = time === 'now' ? Runs.NOW : F.at(time);
  sim.stepTo(wall);
  const snapshot = sim.hall.snapshot();
  snapshot.event = { ...snapshot.event, overrides: { ...snapshot.event.overrides, game }, ...more };
  return { snapshot, wall, records: Hall.records() };
}
/** 20:27: group A at service */
const service = (game: Any = {}) =>
  at('20:27', { ...GAME, ...game }, {
    service: { ...start(7, 26), ...start(2, 2), ...start(5, 12) },
    damage: [hit(7, 'suspension', 1, 3, 'Hit the barrier'), hit(5, 'gearbox', 2, 2, 'Landed hard')]
  }); // prettier-ignore
const FLAT = { label: 'Gravel soft', gravel: 0, tarmac: 0, snow: 0, wet: 0 };
/** 20:27 as well: only tyres, with luck: the puncture of car 5 on stage 3 */
const PUNCTURE_SEED = 24827;
// (the run of car 5 as it is measured in the worked example: 52.184, its half laps at 12.960, 26.070 and 39.090)
const measured = (entryId: string, stage: number, attempt: number) => {
  const p = Runs.plan(entryId, stage, attempt);
  return entryId === 'e5' && stage === 3 ? { ...p, beams: Sim.beamsFor(Runs.stages()[2], 52.184, [12.96, 26.07, 39.09]) } : p;
};
const puncture = (mode = 'clock') =>
  at('20:27', { tyres: { mode, table: { gravelSoft: FLAT }, wornPctPer10: 0 }, luck: { random: true } }, { seed: PUNCTURE_SEED, service: start(5, 48) }, measured); // prettier-ignore

module.exports = { GAME, at, service, puncture, hit, PUNCTURE_SEED };
