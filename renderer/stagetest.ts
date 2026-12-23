// The sensor test of a stage: a car goes round and every role lights in turn, with the time between them. What this finds is said: a sensor that sends
// two pulses for one car, two sensors that are swapped, one that sees nothing. And its outputs: the start lights, the power relay, the marshal button. Pure: the page (hwdeskview.ts) gives it the crossings.
const StageTestLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  // two pulses closer together than this are one car
  const DOUBLE_MS = 300;
  type Seen = { n: number; first: number; last: number; double: number | null };
  type Tally = {
    roles: SF.RallyRoleAt[];
    seen: Seen[];
    /** a sensor lit while one before it had not seen the car: where they are in the list */
    swap: { got: number; want: number } | null;
    /** the last full lap over a lap line (ms) */
    lap: number | null;
  };
  const create = (roles: readonly SF.RallyRoleAt[]): Tally => ({
    roles: [...roles],
    seen: roles.map(() => ({ n: 0, first: 0, last: 0, double: null })),
    swap: null,
    lap: null
  });
  const next = (T: Tally) => T.seen.findIndex(s => !s.n);
  // a crossing of role i at a moment (ms)
  function hit(T: Tally, i: number, at: number) {
    const s = T.seen[i];
    if (!s) return;
    const gap = at - s.last;
    if (s.n && gap < DOUBLE_MS) {
      s.double = Math.max(1, Math.round(gap));
      return;
    }
    const want = next(T);
    if (!s.n && want >= 0 && want < i) T.swap = { got: i, want };
    else if (T.swap && T.swap.want === i && !s.n) T.swap = null;
    if (s.n && i === 0) T.lap = gap;
    if (!s.n) s.first = at;
    s.n++;
    s.last = at;
  }
  // the time from each role to the next one, when the car met them in order (ms, or null)
  const gaps = (T: Tally) =>
    T.seen.slice(1).map((s, i) => (s.n && T.seen[i].n && s.first > T.seen[i].first ? s.first - T.seen[i].first : null));
  const passed = (T: Tally) => T.seen.length > 0 && next(T) < 0;
  const clean = (T: Tally) => passed(T) && !T.swap && !T.seen.some(s => s.double !== null);

  // ---- the outputs of a stage: what there is to test, in words and with its buttons ----
  type Output = { id: 'lights' | 'power' | 'marshal'; label: string; text: string; tests: [SF.DeviceOutputTest, string][]; on: boolean };
  function outputs(s: SF.DeviceOutputs | null | undefined): Output[] {
    if (!s) return [];
    const out: Output[] = [],
      free = !s.busy;
    if (s.lights !== undefined) {
      const runs = s.testing && s.lights !== '0' && s.lights !== '';
      out.push({ id: 'lights', label: 'Start lights', text: runs ? 'testing now' : '', tests: runs ? [['off', 'Stop']] : free ? [['countdown', 'Countdown'], ['lights', 'Light every bulb']] : [], on: runs }); // prettier-ignore
    }
    if (s.power !== undefined) {
      const runs = s.testing && s.power;
      out.push({ id: 'power', label: 'Power relay', text: runs ? 'on for 5 s, the track is live' : s.power ? 'on' : 'off', tests: runs ? [['off', 'Stop']] : free ? [['power', 'On for 5 s']] : [], on: s.power }); // prettier-ignore
    }
    if (s.marshal !== undefined) out.push({ id: 'marshal', label: 'Marshal button', text: s.marshal === null ? 'press it now' : 'seen', tests: [], on: s.marshal !== null }); // prettier-ignore
    return out;
  }

  const api = { DOUBLE_MS, create, hit, next, gaps, passed, clean, outputs };
  root.StageTest = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageTest: typeof StageTestLib;
