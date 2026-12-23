'use strict';
// The sample event of the previews (DATA.md: "Winter Stages – Club Night 3") as engine records: entries, groups, the hand-made rotation, run orders, every
// stage time, the corrections, the standings at 20:43 and the final, and the championship. Every value is the one of DATA.md; what DATA.md does not
// give (when a car of an earlier slot finished, the build year and axle width of most cars) is filled in and marked "made up".
// Every function gives a fresh copy, so a test can change what it gets.
const Rules = require('../../../renderer/rally/rulebook.js');
/** the settings of the event: the default rulebook, scrutineering on for this event, and what a test wants different (nested or by path) */
const cfg = (more: Record<string, unknown> = {}, more2: Record<string, unknown> = {}) =>
  Rules.resolve({ ...Rules.resolve(null, more).cfg }, { control: { scrutineering: true }, ...more2 }).cfg;
const DAY = Date.UTC(2026, 11, 22);
/** a moment of the night: at('20:42:56') (epoch ms) */
const at = (hms: string) => {
  const [h, m, s] = hms.split(':').map(Number);
  return DAY + ((h * 60 + m) * 60 + (s || 0)) * 1000;
};
/** 42.31 → 42 310 000 µs; '3:08.12' → 188 120 000 µs */
const us = (t: number | string) => {
  const p = String(t).split(':');
  const sec = p.length > 1 ? Number(p[0]) * 60 + Number(p[1]) : Number(p[0]);
  return Math.round(sec * 100) * 10000;
};
const id = (no: number) => 'e' + no;
const clone = <T>(v: T): T => structuredClone(v);

const CLASSES = [
  {
    id: 'classic',
    name: 'Classic',
    colour: '#c9a227',
    rules: [
      { field: 'firstRallied', op: '<', value: 1980 },
      { field: 'rearAxleMm', op: '<=', value: 58 }
    ]
  },
  {
    id: '80s90s',
    name: '80s & 90s',
    colour: '#3fb0a8',
    rules: [
      { field: 'firstRallied', op: 'between', value: [1980, 1999] },
      { field: 'rearAxleMm', op: '<=', value: 60 }
    ]
  },
  {
    id: 'modern',
    name: 'Modern',
    colour: '#5b8def',
    rules: [
      { field: 'firstRallied', op: '>=', value: 2000 },
      { field: 'rearAxleMm', op: '<=', value: 62 }
    ]
  }
];

const STAGES = [
  { stage: 1, id: 'forest-loop', name: 'Forest Loop', colour: '#2f9fc5', type: 'lapLoop', laps: 3, lengthM: 13.4, surface: 'gravel' },
  { stage: 2, id: 'quarry-climb', name: 'Quarry Climb', colour: '#76a747', type: 'pointToPoint', splits: 2, lengthM: 9.8, surface: 'tarmac' },
  { stage: 3, id: 'twin-ridge', name: 'Twin Ridge', colour: '#e08a2e', type: 'crossover', laps: 2, lengthM: 11.2, surface: 'mixed' },
  {
    stage: 4,
    id: 'snow-pass',
    name: 'Snow Pass',
    colour: '#9b7be0',
    type: 'lapLoop',
    laps: 4,
    lengthM: 8.9,
    surface: 'snow',
    overrides: { run: { startType: 'flying' } }
  },
  { stage: 5, id: 'harbour-sprint', name: 'Harbour Sprint', colour: '#d65a8a', type: 'pointToPoint', splits: 1, lengthM: 7.6, surface: 'tarmac' }
].map(s => ({ lanes: s.type === 'crossover' ? 2 : 1, scale: 32, overrides: {}, ...s }));

// no., driver, car, class, group, the year it first rallied (made up, except car 20), its rear axle in mm (made up, except cars 9 and 20)
const CARS: [number, string, string, string, string, number, number][] = [
  [1, 'Jeroen Bakker', 'Ford Escort Mk2', 'classic', 'A', 1975, 57.4],
  [2, 'Jeroen Bakker', 'Audi Quattro A2', '80s90s', 'A', 1983, 59.2],
  [3, 'Pieter Jansen', 'Subaru Impreza Rally', 'modern', 'A', 2001, 61.0],
  [4, 'Pieter Jansen', 'Lancia Fulvia HF', 'classic', 'A', 1969, 55.8],
  [5, 'Bram Mulder', 'Citroën C4 Rally', 'modern', 'B', 2007, 61.4],
  [6, 'Bram Mulder', 'Alpine A110', 'classic', 'B', 1971, 56.1],
  [7, 'Lotte Visser', 'Lancia 037', '80s90s', 'A', 1982, 59.6],
  [8, 'Tom Hendriks', 'Toyota Celica GT-Four', '80s90s', 'B', 1988, 59.0],
  [9, 'Eva de Boer', 'Lancia Stratos', 'classic', 'B', 1974, 57.9],
  [10, 'Iris Smit', 'Mitsubishi Lancer Evo VI', '80s90s', 'B', 1999, 59.8],
  [11, 'Kees Dekker', 'Ford Focus RS Rally', 'modern', 'C', 2003, 61.2],
  [12, 'Sanne de Vries', 'Peugeot 205 T16', '80s90s', 'A', 1984, 59.1],
  [13, 'Sanne de Vries', 'Peugeot 206 Rally', 'modern', 'A', 2000, 61.1],
  [14, 'Mila Bos', 'Mini Cooper S', 'classic', 'C', 1964, 54.0],
  [15, 'Daan Vos', 'Ford Sierra Cosworth', '80s90s', 'D', 1987, 59.4],
  [16, 'Noor Peters', 'Škoda Fabia Rally', 'modern', 'C', 2003, 61.3],
  [17, 'Ruben Meijer', 'Datsun 240Z', 'classic', 'D', 1971, 57.0],
  [18, 'Fleur Kok', 'Mini Cooper S', 'classic', 'C', 1964, 54.0],
  [19, 'Sem Willems', 'Lancia Delta Integrale', '80s90s', 'D', 1988, 59.5],
  [20, 'Julia de Graaf', 'Volkswagen Polo R Rally', 'modern', 'D', 2013, 61.5],
  [21, 'Tom Hendriks', 'Ford Fiesta Rally', 'modern', 'B', 2011, 61.6],
  [22, 'Iris Smit', 'BMW 2002 ti', 'classic', 'B', 1969, 56.7]
];
const driverId = (name: string) => name.toLowerCase().replaceAll(' ', '-');
const JUNIORS = [14, 18],
  RTR = [14, 16, 18, 20];
/** the cars as the class rules look at them (cars 14 and 18 are one car) */
const cars = () =>
  Object.fromEntries(CARS.map(([no, , name, , , firstRallied, rearAxleMm]) => [no, { carId: carId(no), name, firstRallied, rearAxleMm }]));
const carId = (no: number) => (no === 18 ? 'car14' : 'car' + no);

const PASSED = ['class', 'rearAxle', 'magnets', 'motor', 'figures'];
/** car 9's two checks: 18:38 failed (58.4 mm), 18:52 passed (57.9 mm), the other four items kept */
const SCRUT_9 = [
  {
    wall: at('18:38'),
    by: 'Kees Dekker',
    items: PASSED.map(x => (x === 'rearAxle' ? { id: x, value: 58.4, pass: false } : { id: x, pass: true })),
    result: 'failed',
    note: 'Wide rear wheels fitted. Swap to the narrow set and come back.'
  },
  {
    wall: at('18:52'),
    by: 'Kees Dekker',
    items: PASSED.map(x => (x === 'rearAxle' ? { id: x, value: 57.9, pass: true } : { id: x, pass: true, kept: true })),
    result: 'passed',
    note: ''
  }
];
const entries = () =>
  clone(
    CARS.map(([no, name, carName, classId, groupId, , axle]) => ({
      entryId: id(no),
      no,
      driverId: driverId(name),
      driverName: name,
      carId: carId(no),
      carName,
      classId,
      groupId,
      tags: JUNIORS.includes(no) ? ['junior'] : [],
      rtr: RTR.includes(no),
      ...(no === 20 ? { late: { wall: at('19:42'), missed: [4] } } : {}),
      checkIn: 'in',
      scrut:
        no === 9
          ? SCRUT_9
          : [
              {
                wall: at(no === 20 ? '19:45' : '18:35'),
                by: 'Kees Dekker',
                items: PASSED.map(x => (x === 'rearAxle' ? { id: x, value: axle, pass: true } : { id: x, pass: true })),
                result: 'passed',
                note: ''
              }
            ],
      parc: []
    }))
  );

const GROUPS = [
  { id: 'A', drivers: ['Pieter Jansen', 'Lotte Visser', 'Jeroen Bakker', 'Sanne de Vries'] },
  { id: 'B', drivers: ['Bram Mulder', 'Eva de Boer', 'Tom Hendriks', 'Iris Smit'] },
  { id: 'C', drivers: ['Kees Dekker', 'Mila Bos', 'Fleur Kok', 'Noor Peters'] },
  { id: 'D', drivers: ['Ruben Meijer', 'Daan Vos', 'Sem Willems', 'Julia de Graaf'] }
];
const groups = () => GROUPS.map(g => ({ id: g.id, driverIds: g.drivers.map(driverId) }));

/** the stage of each group in slots 1–5 (hand-made) */
const ROTATION: Record<string, number[]> = { A: [1, 2, 3, 4, 5], B: [3, 1, 2, 5, 4], C: [2, 4, 5, 1, 3], D: [4, 5, 1, 3, 2] };
const rotation = () => ({
  mode: 'golf',
  how: 'balanced',
  seed: null,
  slots: 5,
  stages: [1, 2, 3, 4, 5],
  groups: ['A', 'B', 'C', 'D'],
  cells: [0, 1, 2, 3, 4].map(s => Object.fromEntries(Object.entries(ROTATION).map(([g, r]) => [g, r[s]])))
});
/** the slot-4 orders and the start of group D's slot 5 (DATA §3 and §4), by "stage@slot"; car 21 is the last one of group B on Stage 2 (20:21) */
const RUN_ORDERS: Record<string, number[]> = {
  '4@4': [7, 1, 4, 12, 3, 2, 13],
  '5@4': [6, 9, 10, 5, 8, 22, 21],
  '1@4': [11, 14, 16, 18],
  '3@4': [17, 15, 19, 20],
  '2@5': [17, 19, 15, 20],
  '2@3': [5, 6, 9, 8, 10, 22, 21]
};
const runOrders = () => Object.fromEntries(Object.entries(RUN_ORDERS).map(([k, v]) => [k, v.map(id)]));

/** DATA §6: every car in finishing order: pos, no., S1…S5, total, gap, class position */
const FINAL: [number, number, number[], string, string, number][] = [
  [1, 3, [41.86, 25.83, 52.1, 48.02, 20.31], '3:08.12', '–', 1],
  [2, 7, [42.31, 26.31, 51.88, 47.66, 20.12], '3:08.28', '+0.16', 1],
  [3, 1, [42.95, 26.02, 52.74, 48.4, 20.05], '3:10.16', '+2.04', 1],
  [4, 12, [43.4, 26.88, 52.36, 48.21, 20.44], '3:11.29', '+3.17', 2],
  [5, 19, [43.12, 26.64, 52.96, 48.58, 20.52], '3:11.82', '+3.70', 3],
  [6, 5, [42.7, 27.15, 53.4, 48.95, 20.28], '3:12.48', '+4.36', 2],
  [7, 13, [43.51, 26.66, 53.27, 48.64, 20.48], '3:12.56', '+4.44', 3],
  [8, 16, [43.66, 26.7, 53.18, 48.66, 20.58], '3:12.78', '+4.66', 4],
  [9, 11, [43.8, 26.58, 53.02, 48.72, 20.66], '3:12.78', '+4.66', 5],
  [10, 8, [43.28, 26.95, 53.1, 48.79, 20.71], '3:12.83', '+4.71', 4],
  [11, 2, [43.62, 26.74, 53.18, 48.88, 20.62], '3:13.04', '+4.92', 5],
  [12, 15, [43.58, 26.92, 53.24, 48.84, 20.74], '3:13.32', '+5.20', 6],
  [13, 10, [43.7, 26.82, 53.31, 48.92, 20.95], '3:13.70', '+5.58', 7],
  [14, 21, [43.88, 26.9, 53.48, 49.01, 21.12], '3:14.39', '+6.27', 6],
  [15, 4, [44.05, 27.12, 53.66, 49.12, 20.95], '3:14.90', '+6.78', 2],
  [16, 6, [44.3, 27.36, 53.82, 49.35, 21.04], '3:15.87', '+7.75', 3],
  [17, 17, [44.36, 27.24, 53.96, 49.48, 21.2], '3:16.24', '+8.12', 4],
  [18, 22, [44.46, 27.58, 54.1, 49.7, 21.3], '3:17.14', '+9.02', 5],
  [19, 14, [44.88, 27.1, 54.3, 49.6, 21.42], '3:17.30', '+9.18', 6],
  [20, 18, [45.02, 27.32, 54.71, 49.85, 21.66], '3:18.56', '+10.44', 7],
  [21, 9, [44.12, 27.4, 120, 49.1, 21.88], '4:22.50', '+1:14.38', 8],
  [22, 20, [43.94, 27.02, 53.7, 120, 21.06], '4:25.72', '+1:17.60', 7]
];
/** DATA §5: the table at 20:43: label, no., done, total so far, ranking total, gap */
const NOW: [string, number, number, string, string, string][] = [
  ['1', 3, 3, '1:59.79', '1:59.79', '–'],
  ['2', 7, 4, '2:48.16', '2:00.50', '+0.71'],
  ['3', 1, 4, '2:50.11', '2:01.71', '+1.92'],
  ['4', 12, 3, '2:02.64', '2:02.64', '+2.85'],
  ['5', 5, 3, '2:03.25', '2:03.25', '+3.46'],
  ['6', 8, 3, '2:03.33', '2:03.33', '+3.54'],
  ['7', 13, 3, '2:03.44', '2:03.44', '+3.65'],
  ['8', 2, 3, '2:03.54', '2:03.54', '+3.75'],
  ['9', 10, 4, '2:24.78', '2:03.83', '+4.04'],
  ['10', 21, 3, '2:04.26', '2:04.26', '+4.47'],
  ['11', 4, 4, '2:53.95', '2:04.83', '+5.04'],
  ['12', 6, 4, '2:26.52', '2:05.48', '+5.69'],
  ['13', 22, 3, '2:06.14', '2:06.14', '+6.35'],
  ['14', 9, 4, '3:33.40', '3:11.52', '+1:11.73'],
  ['C1', 16, 3, '1:35.94', '1:35.94', '3/5'],
  ['C2', 11, 4, '2:19.76', '1:35.96', '3/5'],
  ['C3', 14, 3, '1:38.12', '1:38.12', '3/5'],
  ['C4', 18, 3, '1:38.83', '1:38.83', '3/5'],
  ['D1', 19, 3, '1:52.22', '1:52.22', '3/5'],
  ['D2', 15, 3, '1:53.16', '1:53.16', '3/5'],
  ['D3', 17, 4, '2:49.00', '1:55.04', '3/5'],
  ['D4', 20, 3, '3:05.00', '3:05.00', '3/5']
];
/** when the cars of slot 4 that are done finished (20:38 … 20:42 from DATA §4; cars 7, 1, 6 and 9 made up) */
const SLOT4_DONE: Record<string, string> = {
  '7@4': '20:34',
  '1@4': '20:38',
  '4@4': '20:42',
  '6@5': '20:34',
  '9@5': '20:37',
  '10@5': '20:41',
  '11@1': '20:38',
  '17@3': '20:41'
};
const SLOT_START = ['19:00', '19:30', '20:00', '20:30', '21:00'];
/** Stage 2 split times (DATA §5) */
const SPLITS_2: Record<number, number[]> = { 3: [8.27, 17.64], 1: [8.33, 17.76], 7: [8.42, 17.95] };

/** the official results: 'now' = the 74 runs of 20:43, 'final' = all 110 */
function results(when: 'now' | 'final' = 'final') {
  const out = [];
  for (const [, no, times] of FINAL) {
    const group = CARS.find(c => c[0] === no)![4];
    for (let stage = 1; stage <= 5; stage++) {
      const slot = ROTATION[group].indexOf(stage) + 1,
        key = `${no}@${stage}`;
      if (when === 'now' && slot > 3 && !SLOT4_DONE[key]) continue;
      const measuredUs = us(times[stage - 1]),
        MT = key === '9@3' || key === '20@4';
      const mates = RUN_ORDERS[`${stage}@${slot}`] || CARS.filter(c => c[4] === group).map(c => c[0]);
      const removed = key === '18@5'; // (the jump start penalty the Director took off at 20:19)
      out.push({
        runId: `${id(no)}@${stage}`,
        entryId: id(no),
        stage,
        status: MT ? 'MT' : 'ok',
        measuredUs,
        stageUs: measuredUs,
        shownUs: measuredUs,
        penalties: removed ? [{ id: 'p1', label: 'Jump start', us: 5000000, source: 'jump', removed: true }] : [],
        effects: [],
        marks: { M: key === '14@2' || key === '21@5', R: key === '16@5', edited: false, effects: false },
        accepted: true,
        ...(MT ? { reason: key === '9@3' ? 'breakdown' : 'missed' } : {}),
        ...(stage === 2 && SPLITS_2[no] ? { splits: SPLITS_2[no].map(us) } : {}),
        notes: [],
        wall: SLOT4_DONE[key] ? at(SLOT4_DONE[key]) : at(SLOT_START[slot - 1]) + (mates.indexOf(no) + 1) * 3 * 60000
      });
    }
  }
  return out;
}

/** the event: at 20:43 (slot 4 of 5 running), or after slot 5 (every run done at 21:25) */
function event(when: 'now' | 'final' = 'final') {
  return clone({
    id: 'winter-3',
    name: 'Winter Stages – Club Night 3',
    date: '2026-12-22',
    rulebookId: 'default',
    overrides: { control: { scrutineering: true } },
    stages: STAGES,
    classes: CLASSES,
    entries: entries(),
    groups: groups(),
    rotation: rotation(),
    runOrders: runOrders(),
    state: when === 'now' ? 'running' : 'provisional',
    seed: 48213,
    startWall: at('19:00'),
    breaks: [],
    slot: when === 'now' ? 4 : 5,
    provisionalAt: when === 'now' ? null : at('21:25'),
    protests: [],
    powerStage: 5,
    championship: { id: 'winter-2026', round: 3 },
    weather: {},
    service: {},
    damage: []
  });
}

/** the desks at 20:43 (DATA §4) */
const desks = () => [
  { stage: 1, state: 'Practice', entryId: 'e14' },
  { stage: 2, state: 'Idle', entryId: null },
  { stage: 3, state: 'CarCalled', entryId: 'e15' },
  { stage: 4, state: 'Running', entryId: 'e12' },
  { stage: 5, state: 'Countdown', entryId: 'e5' }
];

/** DATA §4: the Director's changes, newest first */
const CORRECTIONS = [
  {
    wall: at('20:19'),
    by: 'Director',
    stage: 5,
    runId: 'e18@5',
    action: 'removePenalty',
    before: { stageShown: '26.66' },
    after: { stageShown: '21.66' },
    reason: 'marshal saw the car standing still'
  },
  {
    wall: at('20:14'),
    by: 'Director',
    stage: 5,
    runId: 'e16@5',
    action: 'void',
    before: { stageShown: 'old run' },
    after: { stageShown: '20.58' },
    reason: 'beam miss'
  },
  {
    wall: at('19:14'),
    by: 'Director',
    stage: 2,
    runId: 'e14@2',
    action: 'typeTime',
    before: { stageShown: null },
    after: { stageShown: '27.10' },
    reason: 'split 2 beam missed; stopwatch'
  }
];

/** DATA §5 and §7: stage bests: [overall, classic, 80s & 90s, modern] as [time, car] */
const BESTS_NOW: [number, number][][] = [
  [[41.86, 3], [42.95, 1], [42.31, 7], [41.86, 3]],
  [[25.83, 3], [26.02, 1], [26.31, 7], [25.83, 3]],
  [[51.88, 7], [52.74, 1], [51.88, 7], [52.1, 3]],
  [[47.66, 7], [48.4, 1], [47.66, 7], [48.66, 16]],
  [[20.52, 19], [21.04, 6], [20.52, 19], [20.58, 16]]
];
const BESTS_FINAL: [number, number][][] = [
  [[41.86, 3], [42.95, 1], [42.31, 7], [41.86, 3]],
  [[25.83, 3], [26.02, 1], [26.31, 7], [25.83, 3]],
  [[51.88, 7], [52.74, 1], [51.88, 7], [52.1, 3]],
  [[47.66, 7], [48.4, 1], [47.66, 7], [48.02, 3]],
  [[20.05, 1], [20.05, 1], [20.12, 7], [20.28, 5]]
];

/** DATA §6: the season after round 3: driver, best car, R1, R2, R3, points, gap */
const SEASON: [string, number, number, number, number, number, number][] = [
  ['Pieter Jansen', 3, 20, 25, 25, 70, 0],
  ['Lotte Visser', 7, 25, 20, 22, 67, 3],
  ['Jeroen Bakker', 1, 19, 13, 19, 51, 19],
  ['Sanne de Vries', 12, 13, 17, 13, 43, 27],
  ['Bram Mulder', 5, 11, 11, 11, 33, 37],
  ['Sem Willems', 19, 10, 9, 11, 30, 40],
  ['Noor Peters', 16, 9, 10, 9, 28, 42],
  ['Kees Dekker', 11, 8, 8, 8, 24, 46],
  ['Daan Vos', 15, 7, 6, 6, 19, 51],
  ['Tom Hendriks', 8, 5, 4, 7, 16, 54],
  ['Iris Smit', 10, 4, 5, 5, 14, 56],
  ['Julia de Graaf', 20, 6, 7, 0, 13, 57],
  ['Ruben Meijer', 17, 2, 2, 4, 8, 62],
  ['Eva de Boer', 9, 3, 3, 1, 7, 63],
  ['Mila Bos', 14, 1, 0, 3, 4, 66],
  ['Fleur Kok', 18, 0, 1, 2, 3, 67]
];
const ROUNDS = [
  { n: 1, name: 'Club Night 1', date: '2026-10-27' },
  { n: 2, name: 'Club Night 2', date: '2026-11-24' },
  { n: 3, name: 'Club Night 3', date: '2026-12-22', eventId: 'winter-3' },
  { n: 4, name: 'Club Night 4', date: '2027-01-26' },
  { n: 5, name: 'Club Night 5', date: '2027-02-23' }
];

module.exports = {
  cfg,
  at,
  us,
  id,
  driverId,
  CLASSES,
  STAGES,
  CARS,
  cars,
  entries,
  groups,
  ROTATION,
  rotation,
  runOrders,
  FINAL,
  NOW,
  results,
  event,
  desks,
  CORRECTIONS,
  BESTS_NOW,
  BESTS_FINAL,
  SEASON,
  ROUNDS
};
export type {};
