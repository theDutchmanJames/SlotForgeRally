// The race estimates of the lap race (settings.raceEstimates; no page changes them any more): which laps the estimated gap and the fuel range are worked out from.
// This file holds the numbers and nothing else (no screen, no clock), so they can be tested on their own.
const EstimatesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const num = (v: string | number | undefined, d: number, lo: number, hi: number) => {
    const n = Number(String(v ?? '').replace(',', '.'));
    return v === '' || v === null || v === undefined || !Number.isFinite(n) ? d : Math.min(hi, Math.max(lo, n));
  };
  const policy = (s: any = {}) => ({
    // any: the settings as saved (each field is checked here)
    gapMethod: s.gapMethod === 'average' ? 'average' : 'median',
    gapWindow: Math.round(num(s.gapWindow, 0, 0, 1000)),
    fuelMethod: s.fuelMethod === 'median' ? 'median' : 'average',
    fuelWindow: num(s.fuelWindow, 0, 0, 20) > 0 ? Math.max(3, Math.round(num(s.fuelWindow, 0, 0, 20))) : 0
  });
  // what a race keeps of them (cfg.calculations), so a change in App Settings does not change a race that is running
  const settings = (s: any = {}) => ({ estimates: policy(s.raceEstimates || {}) }); // any: the settings as saved (each field is checked here)
  // The middle or the mean of the last laps (window: 0 = all of them); 0 when there are fewer than the minimum.
  function pace(method: string | undefined, laps: number[] | null | undefined, o: { window?: number; minimum?: number } = {}) {
    let list = Array.isArray(laps) ? laps.filter(n => Number.isFinite(n) && n > 0) : [];
    if (o.window) list = list.slice(-o.window);
    if (!list.length || list.length < (o.minimum || 1)) return 0;
    if (method === 'average') return list.reduce((sum, n) => sum + n, 0) / list.length;
    const sorted = list.slice().sort((a, b) => a - b),
      middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  }
  const api = { policy, settings, pace };
  root.Estimates = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Estimates: typeof EstimatesLib;
