'use strict';
// What a car drove: the laps of the lap races that are still in an older database, as parts that add up, with the rallies and practice on top (sqlite-rally.ts
// carDriven). Nothing writes a lap any more; the ones that are there count for the mileage of their car for good.
const LapFacts = require('../renderer/lapfacts'),
  CarStats = require('../renderer/carstats');
const empty = (): SF.CarContribution => ({
  mileage: { laps: 0, distance: null },
  since: { laps: 0, distance: null },
  last: null,
  sessions: []
});
function contribution(
  car: SF.Slotcar,
  laps: Iterable<SF.LapFields | null>,
  trackOf: (trackId: string | undefined) => Partial<SF.Track> | null | undefined,
  dateOf: (sessionId: string | undefined) => any // any: the date of the race (text), or nothing for an unknown race: Date.parse takes it as it is
) {
  const out: SF.CarContribution = empty(),
    sessions = new Set<string>();
  function distance(target: { laps: number; distance: number | null }, l: SF.LapFields, track: Partial<SF.Track>) {
    target.laps++;
    const len = LapFacts.lapLength(track, l);
    if (len > 0) target.distance = (target.distance || 0) + len;
  }
  for (const l of laps) {
    if (!l || l.carId !== car.id) continue;
    const date = dateOf(l.sessionId),
      at = Date.parse(l.date || date),
      time = Number(l.time);
    if (Number.isFinite(at) && (out.last === null || at > out.last)) out.last = at;
    if (l.sessionId) sessions.add(l.sessionId);
    if (!Number.isFinite(time) || time <= 0 || l.invalid || l.tooSlow || l.late) continue;
    const track: Partial<SF.Track> = trackOf(l.trackId) || {};
    distance(out.mileage, l, track);
    if (CarStats.afterService(car, l, date)) distance(out.since, l, track);
  }
  out.sessions = [...sessions];
  return out;
}
function merge(parts: Iterable<SF.CarContribution>) {
  const out: SF.CarContribution = empty(),
    sessions = new Set<string>();
  for (const p of parts) {
    for (const k of ['mileage', 'since'] as const) {
      out[k].laps += p[k].laps;
      if (p[k].distance !== null) out[k].distance = (out[k].distance || 0) + p[k].distance;
    }
    if (p.last !== null && (out.last === null || p.last > out.last)) out.last = p.last;
    for (const id of p.sessions) sessions.add(id);
  }
  out.sessionCount = sessions.size;
  return out;
}
// the laps and metres of rallies and practice (sqlite-rally.ts carDriven) on top of what the lap races say; every event is a session
function withRally(
  value: SF.CarContribution,
  r: { laps: number; distanceM: number; lapsSince: number; distanceSince: number; last: number | null; events: number } | null | undefined
): SF.CarContribution {
  if (!r || !r.laps) return value;
  const add = (a: { laps: number; distance: number | null }, laps: number, m: number) => ({ laps: a.laps + laps, distance: m > 0 ? (a.distance || 0) + m : a.distance }); // prettier-ignore
  return {
    ...value,
    mileage: add(value.mileage, r.laps, r.distanceM),
    since: add(value.since, r.lapsSince, r.distanceSince),
    last: r.last === null ? value.last : Math.max(value.last ?? r.last, r.last),
    sessionCount: (value.sessionCount ?? value.sessions.length) + r.events
  };
}
function details(value: SF.CarContribution): SF.CarDriven {
  const mileage = (v: { laps: number; distance: number | null }) => ({ laps: v.laps, distance: v.laps ? v.distance : 0 });
  return {
    mileage: mileage(value.mileage),
    mileageSince: mileage(value.since),
    lastDriven: value.last === null ? '' : new Date(value.last).toISOString(),
    sessions: value.sessionCount ?? value.sessions.length
  };
}
// the same from a JSON database (it has no rallies)
function jsonCar(db: SF.JsonDatabaseHandle, id: string) {
  const d = db.data,
    car = d.slotcars.find((c: SF.Slotcar) => c.id === id);
  if (!car) return null;
  const dates = new Map<string | undefined, unknown>((d.sessions || []).map((s: { id: string; date?: string }) => [s.id, s.date])),
    tracks = new Map<string | undefined, SF.Track>(d.tracks.map((t: SF.Track) => [t.id, t]));
  return details(
    contribution(
      car,
      d.laps || [],
      t => tracks.get(t),
      s => dates.get(s)
    )
  );
}
module.exports = { empty, contribution, merge, withRally, details, jsonCar };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
