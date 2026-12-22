'use strict';
// The sample night for the checks of Results: at 20:43 (the hall as it was), after the last run (provisional, 21:40, protest time over) and final, each as
// a snapshot a hall can be opened from, with the records and the championship of DATA.md. Also the same night with side awards of the club's own, and with
// the game systems on.
const Loader = require('./load-rally.cts'),
  Hall = require('./hall-scene.cts'),
  W = require('../../../tests/fixtures/rally/winter-event.ts');
type Any = any; // the engine's records, as JSON

/** DATA §6: the two awards a club adds itself */
const AWARDS = [
  { id: 'bestJunior', label: 'Best junior', on: true, filter: { tag: 'junior' }, rule: 'lowestTotal' },
  { id: 'bestRtr', label: 'Best ready-to-run car', on: true, filter: { rtr: true }, rule: 'lowestTotal' },
  { id: 'stageWins', label: 'Most stage wins', on: true, filter: {}, rule: 'mostStageWins' },
  { id: 'gravelClassic', label: 'Fastest Classic on gravel', on: true, filter: { classId: 'classic', surface: 'gravel' }, rule: 'fastestStage' }
];
/** the championship, with rounds 1 and 2 as plain scores (DATA §6) */
function championship() {
  const c = Loader.fixture('final').championship,
    rounds = [0, 1].map(i => ({
      n: i + 1,
      provisional: false,
      scores: c.season
        .map((s: Any) => ({ driverId: s.driverId, entryId: null, classId: null, pts: s.rounds[i], ps: 0 }))
        .sort((a: Any, b: Any) => b.pts - a.pts)
        .map((s: Any, k: number) => ({ ...s, place: k + 1 }))
    }));
  return { champ: { id: c.id, name: c.name, rulebookId: c.rulebookId, rounds: c.rounds, roster: c.roster }, rounds, overrides: c.overrides };
}
/** the night after its last run; final: as it was published. more: settings of this event only */
function night(state: 'provisional' | 'final' = 'provisional', more: Record<string, unknown> = {}) {
  const f = Loader.fixture('final'),
    e = f.rally.events.find((x: Any) => x.event.id === f.eventId),
    audit = state === 'final' ? e.audit : e.audit.filter((a: Any) => a.action !== 'publish');
  return {
    snapshot: {
      v: 1,
      context: 'event',
      event: { ...e.event, state, provisionalAt: W.at('21:25'), overrides: { ...e.event.overrides, ...more } },
      rulebook: e.rulebook,
      runs: e.runs.map((r: Any) => r.run),
      audit,
      seq: Math.max(...audit.map((a: Any) => Number(a.id.slice(1)))),
      nowUs: 0,
      wallAt0: 0,
      desks: [],
      firstCall: {},
      toldLate: [],
      freeGroup: {},
      realRun: []
    },
    wall: W.at('21:40'),
    records: Hall.records()
  };
}
/** the game systems of the mockup: tyres and fuel on the clock, damage shown only, random events on */
const GAME = {
  game: { tyres: { mode: 'clock' }, fuel: { mode: 'clock' }, damage: { mode: 'show', sources: { random: true } }, luck: { random: true } }
};
const now = () => Hall.at2043();
module.exports = { AWARDS, GAME, championship, night, now, at: W.at };
