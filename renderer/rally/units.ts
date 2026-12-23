// Rally units (SlotForge Rally): every time in the rally engine is a whole number of microseconds (µs). This rounds or cuts them off to the decimals
// shown (q), writes them ("52.18", "2:00.50", "+0.71") and turns real metres into scale kilometres and a scale speed. Pure: no page, no clock.
// Rounding is half away from zero, cutting off is toward zero; a value that shows as zero never has a minus.
const RallyUnitsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const US = 1000000; // µs in a second
  const CLOCK_FROM_MIN = 10; // from here on a stage time is written as a clock time, unless the rulebook says otherwise (timing.clockFromMin)
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

  // seconds / milliseconds → whole µs (half away from zero, so -0.0005 ms and 0.0005 ms are treated alike), and back
  const whole = (v: number) => {
    const n = Math.round(Math.abs(v));
    return v < 0 && n ? -n : n;
  };
  const fromSec = (s: number) => whole(s * US);
  const fromMs = (ms: number) => whole(ms * 1000);
  const toSec = (us: number) => us / US;
  const toMs = (us: number) => us / 1000;

  const decimals = (dp: unknown) => (dp === 1 || dp === 2 || dp === 3 ? dp : 2);
  // the last decimal shown, in µs (2 decimals: 10 000)
  const unit = (dp?: number) => 10 ** (6 - decimals(dp));

  // the value as shown, still in µs: 42 315 000 → 42 320 000 (round) or 42 310 000 (truncate)
  function q(us: number, how: SF.RallyShow = {}): number {
    const u = unit(how.dp),
      a = Math.abs(us),
      n = Math.floor((how.display === 'truncate' ? a : a + u / 2) / u) * u;
    return us < 0 && n ? -n : n;
  }

  // "52.18" (style 'seconds') or "2:00.50" from one minute up (style 'clock'); no time: '–'
  function fmt(us: number | null | undefined, how: SF.RallyShow & { style?: 'seconds' | 'clock' } = {}): string {
    if (!ok(us)) return '–';
    const dp = decimals(how.dp),
      v = q(us, how),
      a = Math.abs(v),
      sec = Math.floor(a / US),
      frac = '.' + String(Math.round((a % US) / unit(dp))).padStart(dp, '0'),
      sign = v < 0 ? '-' : '';
    if (how.style !== 'clock' || sec < 60) return sign + sec + frac;
    return sign + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0') + frac;
  }
  // a stage time: seconds (a max time is 120.00), a clock time from timing.clockFromMin up
  const fmtStage = (us: number | null | undefined, timing: SF.RallyShow = {}) =>
    fmt(us, {
      dp: timing.dp,
      display: timing.display,
      style: ok(us) && Math.abs(q(us, timing)) >= (timing.clockFromMin ?? CLOCK_FROM_MIN) * 60 * US ? 'clock' : 'seconds'
    });
  // an event total, as timing.longTimes says (3:08.12 or 188.12)
  const fmtTotal = (us: number | null | undefined, timing: SF.RallyShow & { longTimes?: 'clock' | 'seconds' } = {}) =>
    fmt(us, { dp: timing.dp, display: timing.display, style: timing.longTimes === 'seconds' ? 'seconds' : 'clock' });
  // a gap or a delta with its sign: "+0.71", "+1:11.73", "-0.13"; zero is "0.00"
  function fmtGap(us: number | null | undefined, timing: SF.RallyShow & { longTimes?: 'clock' | 'seconds' } = {}): string {
    if (!ok(us)) return '–';
    return (q(us, timing) > 0 ? '+' : '') + fmtTotal(us, timing);
  }

  // real metres driven → scale kilometres (35.6 m at 1/32 = 1.1392)
  const scaleKm = (metres: number, scale: number) => Math.round(metres * scale * 1e6) / 1e9;
  // the average scale speed in km/h over a real distance (null when it cannot be told)
  const scaleKmh = (metres: number, scale: number, us: number | null | undefined) =>
    ok(us) && us > 0 && metres > 0 ? (scaleKm(metres, scale) * 3600 * US) / us : null;

  const api = { US, fromSec, fromMs, toSec, toMs, unit, q, fmt, fmtStage, fmtTotal, fmtGap, scaleKm, scaleKmh };
  root.RallyUnits = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyUnits: typeof RallyUnitsLib;
