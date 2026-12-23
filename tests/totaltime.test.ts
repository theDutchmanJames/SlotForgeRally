// 1.63.0: how long a driver has been racing, in this race or heat and over the heats, with or without penalties.
const E = require('../renderer/engine.js');
let fails = 0; const ok = (m: string, c: boolean) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const names = ['Alex', 'Sam', 'Kim'];
const people = [0, 1, 2].map(i => ({ driverId: 'd' + i, carId: 'c' + i, driverName: names[i], nickname: '', flag: '', avatar: '', carName: 'car' + i }));
const entries = (list = [0, 1, 2]) => list.map((p, lane) => ({ ...people[p], lane, participant: p }));
const race = (o: Record<string, unknown> = {}) => { const r = E.createRace({ type: 'race', laps: 2, endRule: 'all', entries: entries(), ...o }); r.start(0); return r; };

// ---- the engine: the time a car has been racing ----
{ const r = race();
  ok('before the start nothing has been raced', (() => { const q = E.createRace({ type: 'race', laps: 2, endRule: 'all', entries: entries() }); return q.spentOf(q.cars[0], 5000, false) === 0 && q.spentOf(q.cars[0], 5000, true) === 0; })());
  ok('a car that is racing has been racing as long as the race clock says, and it counts up', r.spentOf(r.cars[0], 4000, false) === 4000 && r.spentOf(r.cars[0], 9500, false) === 9500);
  r.cross(0, 5000); r.cross(0, 11000); r.cross(1, 6000); r.cross(1, 13000); r.cross(2, 7000);
  ok('a car that has finished its laps stops counting: the time of its last crossing, whatever the clock says now', r.cars[0].done && r.spentOf(r.cars[0], 11001, false) === 11000 && r.spentOf(r.cars[0], 99999, false) === 11000 && r.spentOf(r.cars[1], 99999, false) === 13000);
  ok('...a car that has not finished keeps counting', !r.cars[2].done && r.spentOf(r.cars[2], 20000, false) === 20000);
  ok('without penalties and with them are the same while there is nothing to add', r.spentOf(r.cars[0], 20000, true) === 11000 && r.spentOf(r.cars[2], 20000, true) === 20000);
  r.addTime(0, 3000); r.adjust(1, { ms: -1000 });
  ok('time added by the Race Director counts with penalties (14 s for 11 s and 3 s), and not without', r.spentOf(r.cars[0], 20000, true) === 14000 && r.spentOf(r.cars[0], 20000, false) === 11000);
  ok('...so does a correction of the review, taken off (13 s less 1 s), and the time on the clock stays', r.spentOf(r.cars[1], 20000, true) === 12000 && r.spentOf(r.cars[1], 20000, false) === 13000);
  ok('...a car that is still racing has its penalty on top of the clock', (r.addTime(2, 2000), r.spentOf(r.cars[2], 20000, true) === 22000 && r.spentOf(r.cars[2], 20000, false) === 20000));
  r.pause(15000);
  ok('a paused race does not count the pause: the car that is racing has the time of the moment it stopped', r.spentOf(r.cars[2], 99000, false) === 15000);
  r.resume(25000);
  ok('...and goes on from there when the race goes on (10 s of pause are not racing time)', r.spentOf(r.cars[2], 30000, false) === 20000);
  r.stop(36000);
  ok('a car that is still racing when the race is stopped has the time the race lasted (26 s: the pause is not in it), and does not count on', r.cars[2].spentFixed === undefined && r.spentOf(r.cars[2], 36000, false) === 26000 && r.spentOf(r.cars[2], 90000, false) === 26000);
  ok('...a car that had finished keeps its own time', r.spentOf(r.cars[0], 90000, false) === 11000);
}
{ const r = race();
  r.cross(1, 5000); r.setDq(1, true);
  ok('a car that is disqualified keeps the time of its last crossing (5 s), whatever the clock says', r.cars[1].done && r.cars[1].dq && r.spentOf(r.cars[1], 20000, false) === 5000 && r.spentOf(r.cars[1], 90000, false) === 5000);
  ok('...and when it is let back in it counts on with the race clock', (r.setDq(1, false), !r.cars[1].done && r.spentOf(r.cars[1], 20000, false) === 20000));
  r.cars[0].done = true; r.cars[0].retired = true; r.cars[0].total = 7000;
  ok('...a car that retired (out of fuel...) keeps the time of its last crossing too', r.spentOf(r.cars[0], 30000, false) === 7000);
}
{ const r = race({ endRule: 'leader' }); // the lead car finishes: the race is over for the others, who are 1 lap down
  r.cross(0, 4000); r.cross(0, 9000); r.cross(1, 5000);
  ok('the race is over when the lead car finishes: the car that is a lap down has the time the race lasted, and the leader his own time', r.status === 'finished' && r.spentOf(r.cars[0], 50000, false) === 9000 && r.spentOf(r.cars[1], 50000, false) === 9000 && r.spentOf(r.cars[1], 5000, false) === 9000);
}
{ const r = race({ type: 'timed', duration: 0.1 }); // a timed race (6 s): after the time is up a car finishes on its next crossing, and that is where its clock stops
  r.cross(0, 3000); r.cross(1, 4000); r.tick && r.tick(6500); r.cross(0, 7000); r.cross(1, 8500);
  ok('a race by time: a car counts on after the time is up until it crosses the line, then stops at that crossing (the lap counts)', r.cars[0].done && r.spentOf(r.cars[0], 30000, false) === 7000 && r.cars[1].done && r.spentOf(r.cars[1], 30000, false) === 8500 && !r.cars[2].done);
}

// ---- the heat race: the time of every driver in the heats that are done ----
const sched = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 1, lane: 0 }, { p: 2, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]];
const heatRace = () => E.createHeatRace({ participants: people, schedule: sched, resultBy: 'laps', points: [], lanes: 2, finals: 'none' });
const heatEngine = (H: { entries(): SF.RaceEntry[] }) => { const q = E.createRace({ type: 'race', laps: 2, endRule: 'all', entries: H.entries().map((e) => ({ ...e })) }); q.start(100000); return q; };
const finish = (q: SF.Race, times: number[][]) => times.forEach(([i, a, b]) => { q.cross(i, 100000 + a); q.cross(i, 100000 + b); }); // (two laps: the finish times are b)
const H = heatRace();
let q1 = heatEngine(H); finish(q1, [[0, 5000, 11000], [1, 6000, 13000]]); q1.addTime(1, 2000);
const rec1 = H.record(q1);
ok('a heat that is done holds, for every car, the time it raced without and with penalties', rec1.rows.length === 2 && rec1.rows[0].participant === 0 && rec1.rows[0].spent === 11000 && rec1.rows[0].spentPen === 11000 && rec1.rows[1].participant === 1 && rec1.rows[1].spent === 13000 && rec1.rows[1].spentPen === 15000);
ok('...and the time of the heats so far, per participant: [participant, with penalties, without]', JSON.stringify(H.spentBy()) === JSON.stringify([[0, 11000, 11000], [1, 15000, 13000]]));
let q2 = heatEngine(H); finish(q2, [[0, 5500, 12000], [1, 7000, 14000]]);
H.record(q2);
ok('the next heat adds up: a participant who raced twice has both (the lanes do not matter, the participant does)', JSON.stringify(H.spentBy()) === JSON.stringify([[0, 11000, 11000], [1, 27000, 25000], [2, 14000, 14000]]));
// (a fresh heat race with two heats done, for the tests that record more)
ok('...in the order the participants first raced', H.spentBy().map((x: number[]) => x[0]).join() === '0,1,2');
ok('a heat race that has not raced yet has nothing', heatRace().spentBy().length === 0);
{ const n = race(); n.cars[0].done = true; n.cars[0].total = NaN; n.cars[1].done = true; n.cars[1].total = 9000; n.stop(12000);
  const H0 = heatRace(), rec = H0.record(n);
  ok('a time that is not a number is not put in the result: the row has no figures, and the heat race leaves it out of the sum', !('spent' in rec.rows.find((x: SF.HeatResultRow) => x.participant === 0)) && rec.rows.find((x: SF.HeatResultRow) => x.participant === 1).spent === 9000 && JSON.stringify(H0.spentBy().sort((a: number[], b: number[]) => a[0] - b[0])) === JSON.stringify([[1, 9000, 9000], [2, 12000, 12000]]));
}
{ const A = heatRace(); // results of before 1.63.0 (a heat race that was interrupted and carried on) have no such figures: the race time counts, the correction of the review is taken off for the time on the clock
  A.restore({ v: 1, schedule: sched, idx: 1, results: [{ heat: 1, rows: [{ participant: 0, pos: 1, laps: 2, total: 12000, adjMs: 1000, best: 5000, points: 0 }, { participant: 1, pos: 2, laps: 2, total: 13000, best: 5000, points: 0 }] }], finalPlan: null, picks: {} });
  ok('...a result from before has its race time for "with penalties", and the race time less the correction for "without"', JSON.stringify(A.spentBy()) === JSON.stringify([[0, 12000, 11000], [1, 13000, 13000]]));
  const B = heatRace(); B.restore({ v: 1, schedule: sched, idx: 1, results: [{ heat: 1, rows: [{ participant: 0, pos: 1, laps: 0, total: null, best: null, points: 0 }, { participant: 1, pos: 2, laps: 2, total: 9000, spent: null, spentPen: 'x', best: 5000, points: 0 }] }], finalPlan: null, picks: {} });
  ok('...a row without a time is left out (no NaN), and a row with something else than numbers falls back on the race time', JSON.stringify(B.spentBy()) === JSON.stringify([[1, 9000, 9000]]));
  const D = heatRace(); D.restore({ v: 1, schedule: sched, idx: 1, results: [{ heat: 1, rows: [{ participant: 0, pos: 1, laps: 2, total: null, spentPen: 5000, best: null, points: 0 }, { participant: 1, pos: 2, laps: 2, total: 8000, spent: 7000, spentPen: null, best: null, points: 0 }, { participant: 2, pos: 3, laps: 2, total: 6000, spent: 5000, spentPen: 6000, best: null, points: 0 }] }], finalPlan: null, picks: {} });
  ok('...a row whose time on the clock cannot be made is left out whole (never a half sum), a row without the figure with penalties falls back on its race time, and a row with both is counted', JSON.stringify(D.spentBy()) === JSON.stringify([[1, 8000, 7000], [2, 6000, 5000]]));
  const fake = (a: number, b: number) => ({ standings: () => [{ pos: 1, car: { participant: a, laps: [1, 1], total: 2, best: 1 } }, { pos: 2, car: { participant: b, laps: [1], total: 3, best: 1 } }] });
  const C = heatRace(); C.record(fake(0, 1));
  ok('a race that has no such figure (a stand-in) gives rows without them, and the race time counts', !('spent' in C.results[0].rows[0]) && JSON.stringify(C.spentBy()) === JSON.stringify([[0, 2, 2], [1, 3, 3]]));
}

console.log(fails ? fails + ' TOTAL TIME TESTS FAILED' : 'ALL TOTAL TIME TESTS PASSED'); process.exit(fails ? 1 : 0);
