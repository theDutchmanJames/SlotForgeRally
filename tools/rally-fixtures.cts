'use strict';
// Makes the sample rally of the previews (DATA.md, "Winter Stages – Club Night 3") as files the storage, the QA scripts and the page tests can load:
//   tests/fixtures/rally/winter-stages.json        the evening at 20:42:56, slot 4 of 5, with the state of the hall
//   tests/fixtures/rally/winter-stages-final.json  after slot 5, the Director's final check and the published result
//   node tools/node-ts.cts tools/rally-fixtures.cts [--check]
// The runs come from the replay of the engine (tests/fixtures/rally/winter-runs.ts), so every time, split, correction and audit line is one the hall made;
// the marks of the simulator are taken off, because this is the sample of a real evening. Two earlier club nights hold only the runs that set the records
// of DATA §7 (what else happened there DATA does not say; it gives Club Night 2 four stages, but has records of that night on all five).
const fs = require('node:fs'),
  path = require('node:path');
const root = path.join(__dirname, '..'),
  dir = path.join(root, 'tests', 'fixtures', 'rally');
const W = require('../tests/fixtures/rally/winter-event.ts'),
  F = require('../tests/fixtures/rally/winter-runs.ts'),
  Sim = require('../renderer/rally/sim.js'),
  Hall = require('../renderer/rally/hall.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Records = require('../renderer/rallyrecords.js');
// the classes of the club are those of a new database (DATA §2: no magnets, inline motor)
const CLASSES = Records.defaultClasses().map((r: Any) => ({ ...r, notes: '' }));
type Any = any; // the engine's records

// ---- a real evening of what the simulator played ----
const BOARD: Record<number, string> = { 1: 'board:A', 2: 'board:A', 3: 'board:A', 4: 'ds', 5: 'board:B' };
function real(v: Any, on = 0): Any {
  if (Array.isArray(v)) return v.map(x => real(x, on));
  if (!v || typeof v !== 'object') return v;
  const stage = typeof v.stage === 'number' ? v.stage : on, // (the crossings of a run do not say the stage: the run does)
    out: Any = {};
  for (const [k, x] of Object.entries(v)) if (k !== 'sim' && k !== 'simulated' && x !== undefined) out[k] = real(x, stage);
  // (a crossing or a board event)
  if (typeof v.tUs === 'number' && (v.source === 'sim' || v.source === 'board:DS-200')) out.source = BOARD[stage];
  return out;
}
// what the stages of the hall have besides DATA §1 (their beams, relays and buttons: DATA §9)
const STAGES = F.stages().map((s: Any) => ({ ...s, powerRelay: s.stage !== 4, marshalButton: s.stage !== 4 }));
const rulebook = Rules.resolve(null).cfg;

function evening(when: 'now' | 'final') {
  const plan = F.replay();
  const sim = Sim.create({ ...plan, event: { ...plan.event, stages: STAGES, classes: CLASSES.map(Records.classOf) }, rulebook });
  if (when === 'now') sim.stepTo(F.NOW);
  else {
    sim.runEvent();
    const wall = W.at('21:41'),
      done = sim.hall.publish({ nowUs: (wall - plan.startWall) * 1000, wall, by: 'Director' });
    if (done.error) throw Error(done.error);
  }
  if (sim.errors.length) throw Error('The replay went wrong: ' + JSON.stringify(sim.errors[0]));
  const snapshot = real(sim.hall.snapshot());
  return {
    snapshot,
    event: { context: 'event', event: snapshot.event, rulebook: snapshot.rulebook, audit: snapshot.audit, runs: snapshot.runs.map((run: Any) => ({ run })) } // prettier-ignore
  };
}

// ---- the club nights before ----
const EARLIER: { round: number; id: string; name: string; day: number; runs: [number, number, number][] }[] = [
  { round: 1, id: 'winter-1', name: 'Winter Stages – Club Night 1', day: Date.UTC(2026, 9, 27), runs: [[1, 1, 42.61], [3, 2, 25.7], [2, 3, 51.4]] }, // prettier-ignore
  { round: 2, id: 'winter-2', name: 'Winter Stages – Club Night 2', day: Date.UTC(2026, 10, 24), runs: [[7, 1, 41.98], [3, 1, 41.52], [7, 2, 25.61], [1, 2, 25.88], [1, 3, 52.2], [3, 3, 51.62], [12, 4, 47.05], [9, 4, 47.92], [3, 4, 47.31], [3, 5, 19.84], [1, 5, 19.99], [7, 5, 19.97]] } // prettier-ignore
];
// one car after the other through a hall without groups
function earlier(night: (typeof EARLIER)[number]) {
  const cars = [...new Set(night.runs.map(r => r[0]))].sort((a, b) => a - b),
    stages = [...new Set(night.runs.map(r => r[1]))].sort();
  const event = {
    ...W.event('now'),
    id: night.id,
    name: night.name,
    date: new Date(night.day).toISOString().slice(0, 10),
    overrides: { groups: { mode: 'none' } },
    stages: STAGES.filter((s: Any) => stages.includes(s.stage)),
    entries: W.entries().filter((e: Any) => cars.includes(e.no)).map((e: Any) => ({ ...e, groupId: null, scrut: [] })), // prettier-ignore
    classes: CLASSES.map(Records.classOf),
    groups: [],
    rotation: null,
    runOrders: {},
    slot: 0,
    state: 'checkin',
    startWall: null,
    powerStage: null,
    championship: { id: 'winter-2026', round: night.round }
  };
  let us = 0;
  const start = night.day + 19 * 3600000,
    hall = Hall.create({ event, rulebook, nowUs: 0, wall: start }),
    ctx = () => ({ nowUs: us, wall: start + us / 1000, by: 'Desk' }),
    ok = (r: Any) => {
      if (r.error) throw Error(`${night.name}: ${r.error}`);
    };
  for (const [no, stage, sec] of night.runs) {
    const s = STAGES.find((x: Any) => x.stage === stage),
      flying = stage === 4,
      source = flying ? 'ds' : stage === 5 ? 'board:B' : 'board:A',
      first = { stage, role: s.type === 'pointToPoint' ? 'start' : 'lap', ...(s.type === 'crossover' ? { lane: 1 } : {}), source };
    us += 60e6;
    ok(hall.command(stage, 'call', { entryId: W.id(no) }, ctx()));
    us += 20e6;
    ok(hall.command(stage, 'arm', {}, ctx()));
    if (!flying) {
      ok(hall.command(stage, 'start', {}, ctx()));
      us += 9e6;
      ok(hall.status({ stage, kind: 'green', tUs: us, source }));
    } else us += 4e6;
    const from = us;
    ok(hall.crossing({ ...first, tUs: from + (flying ? 0 : 214000) }));
    for (const b of Sim.beamsFor(s, sec)) {
      us = from + Math.round(b.sec * 1e6);
      ok(hall.crossing({ stage, role: b.role, ...(b.lane ? { lane: b.lane } : {}), tUs: us, source }));
    }
    us += 3e6;
    ok(hall.command(stage, 'accept', {}, ctx()));
  }
  const s = real(hall.snapshot());
  return { context: 'event', event: { ...s.event, state: 'final' }, rulebook: s.rulebook, audit: s.audit, runs: s.runs.map((run: Any) => ({ run })) }; // prettier-ignore
}

// ---- the database around it: stages, classes, drivers and cars with the ids the events use ----
function catalogue() {
  const cars = W.CARS.filter((c: Any) => c[0] !== 18); // (cars 14 and 18 are one car)
  return {
    raceclasses: CLASSES,
    rulebooks: [{ id: 'winter-series', ...Records.rulebookRecord(Rules.resolve({ powerStage: { on: true } }).cfg, 'Winter Series'), note: 'The Default rulebook with a power stage.' }], // prettier-ignore
    tracks: STAGES.map((s: Any) => ({ id: s.id, name: s.name, colour: s.colour, type: s.type, laps: s.laps ?? 1, length: s.lengthM, lanes: s.lanes, scale: '1:32', surface: s.surface, splits: s.splits ?? 0, splitNames: [], startFinish: '', finishBy: 'beam', crossoverMode: 'double', crossoverStartLane: '1', lights: s.lightsBy === 'board' ? 'yes' : '', powerRelay: s.powerRelay ? 'yes' : '', marshalButton: s.marshalButton ? 'yes' : '', overrides: Records.flat(s.overrides) })), // prettier-ignore
    slotcars: cars.map(([no, , name, classId, , firstRallied, rearAxleMm]: [number, string, string, string, string, number, number]) => ({
      id: 'car' + no,
      manufacturer: name.split(' ')[0],
      model: name.split(' ').slice(1).join(' '),
      scale: '1:32',
      raceClass: classId,
      firstRallied,
      rearAxleMm,
      rtr: W.entries().find((e: Any) => e.no === no).rtr ? 'yes' : '',
      motorInline: 'yes',
      noMagnet: 'yes',
      setups: []
    })),
    drivers: [...new Set<string>(W.CARS.map((c: Any) => c[1]))].map(name => ({
      id: W.driverId(name),
      name,
      junior: W.entries().some((e: Any) => e.driverName === name && e.tags.includes('junior')) ? 'yes' : ''
    })),
    championships: [championship()]
  };
}
/** DATA §6 and §1: the series; the points of rounds 1 and 2 (with their bonuses) are given, round 3 follows from its event */
function championship() {
  return {
    id: 'winter-2026',
    name: 'Winter Series 2026–27',
    rulebook: 'winter-series',
    rounds: W.ROUNDS.map((r: Any) => ({
      id: 'r' + r.n,
      name: r.name,
      date: r.date,
      track: '',
      sessions: [],
      ...(r.n <= 3 ? { event: 'winter-' + r.n } : {}),
      ...(r.n < 3 ? { scores: W.SEASON.map((x: Any[]) => ({ driver: W.driverId(x[0]), points: x[1 + r.n] })) } : {})
    })),
    roster: W.SEASON.map(([name]: [string]) => ({ driver: W.driverId(name), team: '', from: 1 }))
  };
}
/** DATA §6: the table after round 3 */
const season = W.SEASON.map(([name, car, r1, r2, r3, points, gap]: Any[]) => ({ driverId: W.driverId(name), car, rounds: [r1, r2, r3], points, gap })); // prettier-ignore
/** DATA §1 */
const earlierNights = [
  { eventId: 'winter-2', date: '2026-11-24', cars: 19, stages: 4, winningTotalUs: 161080000 },
  { eventId: 'winter-1', date: '2026-10-27', cars: 17, stages: 3, winningTotalUs: 118330000 }
];
/** DATA §8, as settings.liveScreens has it (branch rally-live: SF.LiveScreenStore) */
const screen = (no: number, name: string, layout: string, stage: number | null = null) => ({ id: 'screen' + no, no, kind: 'window', name, on: true, monitor: null, full: true, auto: true, layout, stage, playlist: false, items: [], finish: true, finishSec: 12, hold: true, between: 'clock', zoom: 100, idle: 'home', home: 'hall', pointer: false, awake: true }); // prettier-ignore
const liveScreens = {
  sets: [{ eventId: 'winter-3', paused: false, screens: [screen(2, '', 'rally-hall-overview'), screen(3, '', 'rally-stage-side', 1)] }]
};
/** DATA §9: pin → [stage, role] */
const hardware = {
  devices: [
    { id: 'A', name: 'Hall board', kind: 'board', model: 'Mega 2560', sketch: '1.1.0', port: 'COM3', stages: [1, 2, 3] },
    { id: 'B', name: 'Board B', kind: 'board', model: 'ESP32', sketch: '1.0.2', port: 'COM5', stages: [5] },
    { id: 'ds', name: 'DS-200', kind: 'ds', baud: 9600, port: 'COM4', stages: [4] }
  ],
  keyboard: { 1: 'F1', 2: 'F2', 3: 'F3', 4: 'F4', 5: 'F5' },
  pins: {
    A: {
      A8: [1, 'lap'], 'D22-26': [1, 'reds'], D27: [1, 'green'], D40: [1, 'power'], D2: [1, 'marshal'],
      A9: [2, 'start'], A10: [2, 'split1'], A11: [2, 'split2'], A12: [2, 'finish'], 'D28-32': [2, 'reds'], D33: [2, 'green'], D41: [2, 'power'], D3: [2, 'marshal'],
      A13: [3, 'lap', 1], A14: [3, 'lap', 2], 'D34-38': [3, 'reds'], D39: [3, 'green'], D42: [3, 'power'], D18: [3, 'marshal']
    }, // prettier-ignore
    B: {
      GPIO34: [5, 'start'], GPIO35: [5, 'split1'], GPIO32: [5, 'finish'], 'GPIO16-19,21': [5, 'reds'], GPIO22: [5, 'green'], GPIO23: [5, 'power'], GPIO33: [5, 'marshal']
    } // prettier-ignore
  }
};

// what times each stage, as settings.stageSources and settings.devices have it (branch rally-devices: SF.StageSource, SF.DeviceSetting)
const at = (device: string, input: string, role: string, lane?: number) => ({ device, input, role, ...(lane ? { lane } : {}) });
const all = { lights: true, power: true, marshal: true };
const settings = {
  stageSources: {
    'forest-loop': { device: 'board:A', roles: [at('board:A', 'A8', 'lap')], outputs: all },
    'quarry-climb': { device: 'board:A', roles: [at('board:A', 'A9', 'start'), at('board:A', 'A10', 'split1'), at('board:A', 'A11', 'split2'), at('board:A', 'A12', 'finish')], outputs: all }, // prettier-ignore
    'twin-ridge': { device: 'board:A', roles: [at('board:A', 'A13', 'lap', 1), at('board:A', 'A14', 'lap', 2)], outputs: all },
    'snow-pass': { device: 'ds', roles: [at('ds', 'lane:1', 'lap')], flying: true },
    'harbour-sprint': { device: 'board:B', roles: [at('board:B', 'GPIO34', 'start'), at('board:B', 'GPIO35', 'split1'), at('board:B', 'GPIO32', 'finish')], outputs: all } // prettier-ignore
  },
  devices: { 'board:A': { name: 'Hall board' }, 'board:B': { name: 'Board B' }, ds: { name: 'DS-200' } },
  liveScreens,
  racingAs: 'lotte-visser'
};

function make(when: 'now' | 'final') {
  const tonight = evening(when),
    wall = when === 'now' ? F.NOW : W.at('21:41');
  return {
    about: 'Made by tools/rally-fixtures.cts from the replay of DATA.md. Do not change it by hand.',
    state: when,
    wall,
    eventId: 'winter-3',
    catalogue: catalogue(),
    rally: {
      v: 1,
      events: [...EARLIER.map(earlier), tonight.event],
      ...(when === 'now' ? { checkpoints: [{ wall, snapshot: tonight.snapshot }] } : {})
    },
    settings,
    season,
    earlierNights,
    hardware
  };
}
const FILES = { now: path.join(dir, 'winter-stages.json'), final: path.join(dir, 'winter-stages-final.json') };
const render = (when: 'now' | 'final') => JSON.stringify(make(when)) + '\n';
module.exports = { make, render, FILES };
if (require.main === module) {
  let old = false;
  for (const when of ['now', 'final'] as const) {
    const text = render(when),
      name = path.relative(root, FILES[when]);
    if (process.argv.includes('--check')) {
      const same = fs.existsSync(FILES[when]) && fs.readFileSync(FILES[when], 'utf8') === text;
      old ||= !same;
      console.log(`${name}: ${same ? 'up to date' : 'out of date'}`);
    } else {
      fs.writeFileSync(FILES[when], text);
      console.log(`${name}: ${Math.round(text.length / 1024)} KB`);
    }
  }
  if (old) process.exitCode = 1;
}
