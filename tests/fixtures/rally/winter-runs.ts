'use strict';
// How the evening of DATA.md ("Winter Stages – Club Night 3") was driven: every run as the crossings its board saw, and what the Director did, for the
// replay of the simulator (renderer/rally/sim.ts). The entries, groups, rotation and the results they must give are in winter-event.ts.
// From DATA.md: every stage time; the splits of cars 3, 1 and 7 on Stage 2; the laps of car 12 on Stage 4 and car 7's time after two laps (23.83); who
// typed, voided, removed and when; the finish minutes of slot 4; what every desk does at 20:42:56. Made up: the other laps and splits (even parts), and
// when the cars of the other slots were called.
const W = require('./winter-event.ts'),
  Sim = require('../../../renderer/rally/sim.js'),
  Board = require('../../../renderer/rally/simboard.js'),
  RE = require('../../../renderer/rally/event.js');
type Any = any; // the engine's records
const at = W.at as (hms: string) => number;
const NOW = at('20:42:56');

const stages = () => W.STAGES.map((s: Any) => ({ ...s, lightsBy: s.stage === 4 ? 'none' : 'board' }));
/** the times the cars really drove (car 14 on Stage 2 and car 21 on Stage 5: the stopwatch) */
const TIMES: Record<string, number> = Object.fromEntries(
  W.FINAL.flatMap(([, no, times]: [number, number, number[]]) => times.map((t, i) => [`${no}@${i + 1}`, t]))
);
/** what is known of a run on the way: split or lap times from the start */
const KNOWN: Record<string, number[]> = {
  '3@2': [8.27, 17.64],
  '1@2': [8.33, 17.76],
  '7@2': [8.42, 17.95],
  '7@4': [12, 23.83, 35.8],
  '12@4': [12.1, 23.96, 36.1]
};
/** when a car was called (the others follow each other) */
const CALLED: Record<string, string> = {
  '11@2': '19:02',
  '14@2': '19:12:10',
  '15@5': '19:33',
  '17@5': '19:38',
  '19@5': '19:43',
  '20@5': '19:48',
  '16@5': '20:07',
  // (slot 4: before the finish minutes of DATA §4)
  '7@4': '20:33',
  '1@4': '20:36',
  '4@4': '20:40',
  '12@4': '20:42:06',
  '6@5': '20:33',
  '9@5': '20:36',
  '10@5': '20:40',
  '5@5': '20:42:30',
  '11@1': '20:36',
  '14@1': '20:41',
  '17@3': '20:34',
  '15@3': '20:42:20'
};
/** when the lights were started (flying: the first crossing), or the car came to the line, where that matters */
const START: Record<string, string | number> = {
  '17@3': '20:40',
  '12@4': NOW - 34170,
  '5@5': '20:42:54.5'
};
const wall = (t: string | number | undefined) => (typeof t === 'string' ? at(t) : t);

function plan(entryId: string, stage: number, attempt: number): Any {
  const key = `${entryId.slice(1)}@${stage}`,
    s = stages()[stage - 1],
    sec = TIMES[key];
  const p: Any = { beams: Sim.beamsFor(s, sec, KNOWN[key]), departSec: 0.214, at: { call: wall(CALLED[key]), start: wall(START[key]) } };
  switch (key) {
    // a breakdown on Stage 3, a time typed after split 2 missed the car, a stopwatch time
    case '9@3':
      return { ...p, beams: Sim.beamsFor(s, 60), breakdownSec: 40 };
    case '14@2':
      return { ...p, beams: p.beams.slice(0, 1), type: { sec, wall: at('19:14'), reason: 'split 2 beam missed; stopwatch' } };
    case '21@5':
      return { ...p, beams: p.beams.slice(0, 1), type: { sec, reason: 'finish beam missed; stopwatch' } };
    // the re-run: the beam missed the car, the Director looked at it, 20.58 the second time
    case '16@5':
      return attempt === 1 ? { ...p, beams: Sim.beamsFor(s, 20.94).slice(1), hold: true } : { ...p, at: {} };
    // two jump starts: again from the start, then + 5 s
    case '18@5':
      return { ...p, jumpSec: 0.12 };
    // still practising, or only called, at 20:43
    case '14@1':
      return { ...p, practice: true, at: { call: wall(CALLED[key]), practice: NOW - 8000 } };
    case '15@3':
      return { ...p, at: { call: wall(CALLED[key]), line: at('20:43:30') } };
    default:
      return p;
  }
}

const julia = () => W.entries().find((e: Any) => e.no === 20);
const SCRUT = ['class', 'rearAxle', 'magnets', 'motor', 'figures'];
/** what the Director did, with the moments of DATA.md */
const script = () => [
  // 19:42: car 20 comes in late, in group D: Stage 4 (slot 1) is max time
  { wall: at('19:42'), name: 'late entry', do: (hall: Any, ctx: Any) => hall.lateEntry({ ...julia(), late: undefined, scrut: [] }, ctx) },
  {
    wall: at('19:45'),
    name: 'scrutineering',
    by: 'Kees Dekker',
    do: (hall: Any, ctx: Any) =>
      hall.change((e: Any) => RE.scrutinise(e, 'e20', { items: SCRUT.map(id => (id === 'rearAxle' ? { id, value: 61.5 } : { id, pass: true })) }, hall.cfg(), ctx), ctx) // prettier-ignore
  },
  { wall: at('20:14'), name: 're-run', do: (hall: Any, ctx: Any) => hall.command(5, 'rerun', { reason: 'beam miss' }, ctx) },
  {
    wall: at('20:19'),
    name: 'penalty removed',
    do: (hall: Any, ctx: Any) => {
      const run = hall.results().find((r: Any) => r.runId === 'e18@5');
      return hall.correct('e18@5', { kind: 'removePenalty', value: run.penalties[0].id, reason: 'marshal saw the car standing still' }, ctx);
    }
  }
];

/** what RallySim.create needs to play the evening again, exactly */
function replay(more: object = {}) {
  const event = { ...W.event('now'), stages: stages(), state: 'checkin', slot: 0 };
  event.entries = event.entries.filter((e: Any) => e.no !== 20);
  return {
    event,
    rulebook: null,
    seed: 1,
    startWall: at('18:58'),
    boards: [
      { id: 'A', stages: [1, 2, 3], ...Board.EXACT },
      { id: 'B', stages: [5], ...Board.EXACT },
      { id: 'DS-200', stages: [4], lights: false, ...Board.EXACT }
    ],
    policy: { callSec: 60 },
    plan,
    script: script(),
    ...more
  };
}

module.exports = { NOW, stages, TIMES, KNOWN, plan, script, replay };
export type {};
