// Rally start lights (SlotForge Rally): the countdown of a standing start (reds one by one, all lit, then green after a random wait), which bulbs burn at
// a moment, and what a jump start leads to. The random wait comes in as a number from the engine's keyed draw. Pure: no page, no clock.
const RallyLightsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Lights = SF.RallyCfg['run']['lights'];

  // u in [0, 1): where in the allowed range the random wait falls (whole ms)
  function schedule(lights: Lights, u: number): SF.RallySchedule {
    const [min, max] = lights.randomDelayMs;
    return { reds: lights.reds, intervalMs: lights.intervalMs, delayMs: Math.min(max, min + Math.floor(u * (max - min + 1))) };
  }
  // the key of the draw: the same run and attempt always get the same wait
  const drawSubject = (runId: string, attempt: number) => `${runId}|${attempt}`;

  // µs from the start of the countdown
  const redUs = (s: SF.RallySchedule, k: number) => (k - 1) * s.intervalMs * 1000;
  const greenUs = (s: SF.RallySchedule) => (Math.max(0, s.reds - 1) * s.intervalMs + s.delayMs) * 1000;
  // the lights at a moment of the countdown (null: it has not started)
  function bulbs(s: SF.RallySchedule | null | undefined, relUs: number | null): SF.RallyBulbs {
    if (!s || relUs === null || relUs < 0) return { reds: 0, green: false };
    if (relUs >= greenUs(s)) return { reds: 0, green: true };
    return { reds: s.reds ? Math.min(s.reds, Math.floor(relUs / (s.intervalMs * 1000)) + 1) : 0, green: false };
  }
  // the moments the lights change, in order (µs from the start), for the software lights' timers
  const changes = (s: SF.RallySchedule) => [...Array.from({ length: s.reds }, (_, i) => redUs(s, i + 1)), greenUs(s)];

  // leaving this long before green is a jump start
  const isJump = (departureUs: number, green: number, toleranceMs = 0) => departureUs < green - Math.round(toleranceMs * 1000);
  // what the nth jump of this car on this stage leads to: again from the start, a penalty, or only a note
  function jumpLeadsTo(jump: Pick<SF.RallyCfg['run']['jump'], 'mode' | 'restarts'>, nth: number): 'restart' | 'penalty' | 'note' {
    if (jump.mode === 'ignore') return 'note';
    if (jump.mode === 'restart') return 'restart';
    return jump.mode === 'restartThenPenalty' && nth <= jump.restarts ? 'restart' : 'penalty';
  }
  // what the board does by itself on a jump (jumpsSoFar: before this countdown)
  const onJump = (jump: Pick<SF.RallyCfg['run']['jump'], 'mode' | 'restarts'>, jumpsSoFar: number): 'abort' | 'continue' =>
    jumpLeadsTo(jump, jumpsSoFar + 1) === 'restart' ? 'abort' : 'continue';

  const api = { schedule, drawSubject, redUs, greenUs, bulbs, changes, isJump, jumpLeadsTo, onJump };
  root.RallyLights = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyLights: typeof RallyLightsLib;
