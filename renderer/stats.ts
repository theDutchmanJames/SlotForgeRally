// The figures of the laps of a saved session: average and median lap, consistency, distance and speed. Pure: only numbers.
// A lap counts for the average, the median, the consistency and the speed when it is valid (not invalid, too slow or late) and is not the lap of a pit stop. The
// distance is what the car drove: every lap that counts times the length of the lane it drove in, or of the track when the lap has no lane.
const StatsLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the other modules are read from it and Stats is set on it
  const { lapLength }: typeof LapFacts = typeof module !== 'undefined' ? require!('./lapfacts.js') : root.LapFacts;
  const Sp = typeof module !== 'undefined' ? require!('./speed.js') : root.Speed;

  // ---- the winner ----
  // Who gets the trophy: the first of a race, a timed race or a heat race (a practice has fastest laps, not winners; a car that was disqualified or out is not a winner).
  const WINNER_TYPES: (string | undefined)[] = ['race', 'timed', 'heats'];
  const isWinner = (session: { sessionType?: string } | null | undefined, row: SF.Standing | null | undefined) =>
    !!session &&
    !!row &&
    WINNER_TYPES.includes(session.sessionType) &&
    Number(row.pos) === 1 &&
    !row.dq &&
    !row.retired &&
    Number(row.laps) > 0;
  const clean = (l: SF.LapFields) => !(l.invalid || l.tooSlow || l.late);
  const sum = (a: number[]) => a.reduce((x: number, y: number) => x + y, 0);
  const mean = (a: number[]) => (a.length ? sum(a) / a.length : null);
  const median = (a: number[]) => {
    if (!a.length) return null;
    const s = [...a].sort((x, y) => x - y),
      m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  // Population deviation describes the eligible laps actually driven, not an
  // estimate of a larger population. Shared by saved statistics and live results.
  const consistency = (values: unknown) => {
    const a = (Array.isArray(values) ? values : []).filter(n => Number.isFinite(n) && n > 0);
    if (a.length < 2) return null;
    const m = mean(a);
    return Math.sqrt(sum(a.map(x => (x - m!) * (x - m!))) / a.length);
  };
  const factorOf = (track: Partial<SF.Track> | null | undefined, carScale?: string) =>
    Sp.scaleFactor(carScale) || Sp.scaleFactor(track && track.scale) || null;

  // The figures of the laps of one driver in one session. laps: lap rows; track: the track of the session; carScale: the scale of the car ("1:32") if known.
  function figures(laps: SF.LapFields[] | null | undefined, track: Partial<SF.Track> | null | undefined, carScale?: string) {
    const list = (laps || []).filter((l: SF.LapFields) => Number.isFinite(Number(l.time)) && Number(l.time) > 0);
    const valid = list.filter((l: SF.LapFields) => clean(l) && !l.pit),
      times = valid.map((l: SF.LapFields) => Number(l.time));
    let dist = 0,
      haveDist = false,
      ms = 0,
      vdist = 0;
    for (const l of list.filter(clean)) {
      const len = lapLength(track, l);
      if (len! > 0) {
        dist += len!;
        haveDist = true;
      }
    }
    for (const l of valid) {
      const len = lapLength(track, l);
      if (len! > 0) {
        vdist += len!;
        ms += Number(l.time);
      }
    }
    const speed = ms > 0 ? (vdist / (ms / 1000)) * 3.6 : null,
      f = factorOf(track, carScale);
    return {
      count: valid.length,
      avg: mean(times),
      median: median(times),
      spread: consistency(times),
      distance: haveDist ? dist : null,
      speed,
      scalespeed: speed !== null && f ? speed * f : null
    };
  }
  function forSession(
    session: any, // any: a saved session: its rows' tyres and its rules snapshot are read as they are
    laps: SF.LapFields[] | null | undefined,
    tracks: SF.Track[] | null | undefined,
    cars: SF.Slotcar[] | null | undefined
  ) {
    const track = (tracks || []).find((t: SF.Track) => t.id === session.trackId) || {};
    // Group once in original lap order. A team row and an individual row can
    // legitimately include the same lap; they use separate lookup maps.
    const drivers = new Map(),
      teams = new Map(),
      cache = new Map();
    const add = (map: Map<unknown, SF.LapFields[]>, key: unknown, lap: SF.LapFields) => {
      let group = map.get(key);
      if (!group) {
        group = [];
        map.set(key, group);
      }
      group.push(lap);
    };
    for (const lap of laps || []) {
      if (lap.sessionId !== undefined && lap.sessionId !== session.id) continue;
      add(drivers, lap.driverId, lap);
      if (lap.teamId) add(teams, lap.teamId, lap);
    }
    const empty: SF.LapFields[] = [];
    return (session.standings || []).map((x: any) => {
      // any: a row of the standings: its saved tyres are read as they are
      const car = (cars || []).find((c: SF.Slotcar) => c.id === x.carId);
      const mine = (x.asTeam ? teams.get(x.teamId) : drivers.get(x.driverId)) || empty;
      let scales = cache.get(mine);
      if (!scales) {
        scales = new Map();
        cache.set(mine, scales);
      }
      const scale = car && car.scale;
      if (!scales.has(scale)) scales.set(scale, figures(mine, track, scale));
      return {
        ...scales.get(scale),
        pits: x.pits,
        pitTime: x.pitTime,
        penalty: x.penaltyPoints,
        tyres: x.tyres && x.tyres.last ? x.tyres.last : undefined
      };
    });
  }
  const api = { figures, forSession, lapLength, isWinner };
  root.Stats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Stats: typeof StatsLib;
