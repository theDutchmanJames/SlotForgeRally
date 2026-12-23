// What a lap is worth in words and numbers, without a race: how a time and a distance are written, which laps of a car count, and how long a lap was.
// Everything that shows a time or a length reads it here: the widgets, the database, the statistics (and the lap race, as long as it is there).
const LapFactsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const node = typeof module !== 'undefined';
  const speed = (): typeof SpeedLib => (node ? require!('./speed.js') : root.Speed);
  const dash = '–';

  function fmtTime(ms: SF.Num | null | undefined): string {
    if (ms === null || ms === undefined || ms === '' || !Number.isFinite(Number(ms))) return dash;
    ms = Number(ms);
    const neg = ms < 0;
    if (neg) ms = -ms;
    let m = Math.floor(ms / 60000),
      t = ((ms % 60000) / 1000).toFixed(3);
    if (Number(t) >= 60) {
      m += 1;
      t = '0.000';
    } // (59.9996 seconds is 1:00.000, not 60.000)
    return (neg && (m || Number(t)) ? '-' : '') + (m ? m + ':' + t.padStart(6, '0') : t); // (-0.4 ms rounds to 0.000, without a minus)
  }
  /** a time of a list, in whole milliseconds */
  const fmtMs = (ms: number | null | undefined): string => (ms === null || ms === undefined ? dash : fmtTime(Math.round(ms)));

  // lap times without the ones over the track's maximum lap time
  const goodLaps = (c: SF.Car): number[] => c.laps.filter((_: number, n: number) => !(c.bad || [])[n] && !(c.invalid || []).includes(n));
  // the laps the live average and median are made of: as in the saved result, without the laps with a stop in the pits and the laps that were taken out of the records
  const averageLaps = (c: SF.Car): number[] =>
    c.laps.filter(
      (_: number, n: number) =>
        !(c.bad || [])[n] && !(c.invalid || []).includes(n) && !(c.pitLaps || []).includes(n) && !(c.removed || []).includes(n)
    );

  /** a distance in words: metres and kilometres, or feet and miles; with decimals under a kilometre or a mile */
  function distanceText(m: unknown, unit?: string, decimals?: unknown): string {
    const v = Number(m),
      Sp = speed();
    if (!Number.isFinite(v)) return dash;
    const dec = Math.max(0, Math.min(2, Math.floor(Number(decimals)) || 0)),
      fix = (x: number): string => (dec ? x.toFixed(dec) : String(Math.round(x)));
    if (unit === 'ft') return v < Sp.M_PER_MILE ? fix(v / Sp.M_PER_FT) + ' ft' : (v / Sp.M_PER_MILE).toFixed(2) + ' mi';
    return v < 1000 ? fix(v) + ' m' : (v / 1000).toFixed(2) + ' km';
  }
  // a distance is worked out in metres; distUnit ('m' or 'ft', the setting distanceUnit) says how it is written: metres and kilometres, or feet and miles (1.27.0)
  const fmtDist = (m: number | null | undefined, distUnit?: string): string =>
    m === null || m === undefined ? dash : speed().distText(m, distUnit!);

  /** the length in metres of the lane of one lap (lane: 1 = lane 1); without a lane the track length */
  function lapLength(track: Partial<SF.Track> | null | undefined, lap: Partial<SF.LapFields> | null | undefined) {
    const lane = Math.round(Number(lap && lap.lane)),
      Sp = speed();
    if (lane >= 1) return Sp.laneLength(track || {}, lane - 1);
    const len = Number(track && track.length);
    return len > 0 ? len : Sp.laneLength(track || {}, 0);
  }

  const api = { fmtTime, fmtMs, goodLaps, averageLaps, distanceText, fmtDist, lapLength };
  root.LapFacts = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LapFacts: typeof LapFactsLib;
