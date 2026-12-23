'use strict';
// The rally night counted again, outside the app (rally-night-electron.cts): from the raw crossings, the moment of green, what the Director typed, and the
// rules of the club as they are written in the rulebook. Nothing of the app's own code is used here, only what stands in its database.
const { DatabaseSync } = require('node:sqlite'),
  { STAGES, CARS, OPENING, NO_SHOW } = require('./night-club.cts');
type Any = any; // any: rows of the database, read by hand here
const MAX = 120e6, // the time of a car that did not start, broke down or was stopped
  JUMP = 5e6, // from the second jump start on
  POINTS = [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  OVER = ['jump', 'restarted', 'void', 'aborted']; // (an attempt that ended like this does not count)
const hundredths = (us: number) => Math.round(us / 1e4) * 1e4;

// how many counted crossings after the first one the finish is, per kind of stage
const LAST: Record<string, (s: Any) => number> = {
  lapLoop: s => s.laps,
  crossover: s => s.laps * 2,
  pointToPoint: s => s.splits
};
// the time of one attempt, from its crossings
function timeOf(stage: Any, attempt: Any, crossings: Any[]): number | null {
  if (attempt.end === 'maxTime') return MAX;
  const seen: Any[] = [];
  for (const c of [...crossings].sort((a, b) => a.tUs - b.tUs)) {
    const spot = c.role === 'next' ? 'key' : `${c.role}/${c.lane ?? ''}`;
    // (a sensor that sees one car twice within half a second; a key pressed for a car that the sensor saw as well)
    if (seen.some(x => x.spot === spot && c.tUs - x.tUs < 5e5)) continue;
    if (spot === 'key' && [...crossings].some(x => x.role !== 'next' && Math.abs(x.tUs - c.tUs) <= 1e6)) continue;
    seen.push({ spot, tUs: c.tUs });
  }
  if (stage.type === 'pointToPoint') {
    const end = seen.find(x => x.spot === 'finish/') || seen.filter(x => x.spot === 'key')[stage.splits];
    return end ? end.tUs - attempt.greenUs : null;
  }
  const end = seen[LAST[stage.type](stage)];
  return end ? end.tUs - (stage.start === 'flying' ? seen[0].tUs : attempt.greenUs) : null;
}

function count(file: string, eventId: string, withdrawn: number[]) {
  const db = new DatabaseSync(file, { readOnly: true }),
    all = (sql: string, ...a: Any[]): Any[] => db.prepare(sql).all(...a) as Any[];
  try {
    const stages = STAGES.map(() => new Map<number, number>()), // per stage: car number -> its time
      raw = new Map<string, number>(),
      bests: Any[] = [], // the times that may become a record or a personal best
      who = new Map<string, number>(); // the start number of a driver with a car
    for (const r of all('SELECT id,runId,no,stage,driverName,carName FROM rally_runs WHERE eventId=?', eventId)) {
      const attempts = all('SELECT n,json FROM rally_attempts WHERE run=? ORDER BY n', r.id).map(a => JSON.parse(a.json)),
        changes = all('SELECT json FROM rally_corrections WHERE run=? ORDER BY seq', r.id).map(c => JSON.parse(c.json)),
        timed = attempts.filter(a => a.kind === 'timed'),
        last = timed.filter(a => !OVER.includes(a.end)).pop(),
        typed = changes.filter(c => c.kind === 'typeTime' || c.kind === 'editTime').pop();
      who.set(`${r.driverName}/${r.carName}`, r.no);
      const us = typed
        ? typed.value.us
        : last
          ? timeOf(STAGES[r.stage - 1], last, all('SELECT role,lane,tUs FROM rally_crossings WHERE run=? AND attempt=?', r.id, last.n))
          : null;
      if (us === null) continue;
      const more = Math.max(0, timed.filter(a => a.jump).length - 1) * JUMP + changes.filter(c => c.kind === 'penalty').reduce((s, c) => s + c.value.us, 0);
      stages[r.stage - 1].set(r.no, hundredths(us) + more);
      raw.set(r.runId, us);
      const seen = all('SELECT DISTINCT source FROM rally_crossings WHERE run=? AND attempt=?', r.id, last?.n ?? 0).map(c => c.source as string);
      // (not a stopped run, not one with a jump start; "sim" is the virtual hall, "board" the virtual board of stage 1: imaginary cars, both of them)
      if (last?.end !== 'maxTime' && !last?.jump && !withdrawn.includes(r.no))
        bests.push({ no: r.no, driver: r.driverName, car: r.carName, stage: r.stage, us: hundredths(us), imaginary: seen.includes('sim') ? 'hall' : seen.some(z => z.startsWith('board')) ? 'board' : '' }); // prettier-ignore
    }
    const cars = CARS.map((c: Any) => {
      // (a car that did not come has no runs, and gets the maximum on every stage)
      const no = who.get(`${c.driver}/${c.car}`) ?? null,
        times = stages.map((s: Map<number, number>) => (c.driver === NO_SHOW ? MAX : no === null ? null : (s.get(no) ?? null)));
      return { no, driver: c.driver, car: c.car, cls: c.cls, times, total: times.includes(null) || withdrawn.includes(no!) ? null : (times as number[]).reduce((a, b) => a + b, 0) };
    });
    // the lowest total wins; an equal total goes to the faster one on stage 1, and after that the place is shared
    const order = cars.filter((c: Any) => c.total !== null).sort((a: Any, b: Any) => a.total - b.total || a.times[0] - b.times[0]),
      place = (list: Any[], c: Any) => 1 + list.filter(x => x.total < c.total || (x.total === c.total && x.times[0] < c.times[0])).length;
    const rows = order.map((c: Any) => ({ ...c, pos: place(order, c), classPos: place(order.filter((x: Any) => x.cls === c.cls), c), gap: c.total - order[0].total })); // prettier-ignore
    // the championship: every driver with the best car; the places close up
    const best = rows.filter((r: Any, i: number) => rows.findIndex((x: Any) => x.driver === r.driver) === i),
      round = new Map<string, number>(best.map((r: Any, i: number) => [r.driver, r.driver === NO_SHOW ? 0 : (POINTS[i] ?? 0)])),
      season = new Map<string, number>(round);
    for (const [driver, points] of OPENING) season.set(driver, (season.get(driver) || 0) + points);
    return { cars, rows, raw, round, season, bests };
  } finally {
    db.close();
  }
}
module.exports = { count };
