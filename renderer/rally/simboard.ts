// Rally virtual board (SlotForge Rally): stands in for a timing board (or a DS, Trackmate) in the hall simulator. It takes the engine's commands like the
// real one (countdown, arm, power, the max time it guards itself) and gives crossings and board events back, with what real ones do: a little jitter in
// the timestamp, now and then a second pulse, now and then a missed beam, and a delay before the message is in. Every bit of chance is a keyed draw, so
// the same seed gives the same evening. Pure: no clock; what has to happen later is given back as signals (a message that arrives) and alarms.
const RallySimBoardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const L: typeof RallyLightsLib = node ? require!('./lights.js') : root.RallyLights;
  const Rng: typeof RallyRngLib = node ? require!('./rng.js') : root.RallyRng;
  const REAL: SF.RallySimNoise = { jitterUs: [0, 400], doublePulse: 0.005, beamMiss: 0.002, latencyMs: [2, 30] };
  /** a board without any noise, for an exact replay */
  const EXACT: SF.RallySimNoise = { jitterUs: [0, 0], doublePulse: 0, beamMiss: 0, latencyMs: [0, 0] };

  interface StageState {
    armed: boolean;
    startType: string;
    maxCutUs: number | null;
    /** changes with everything that makes an alarm out of date */
    token: number;
    greenUs: number | null;
    onJump: 'abort' | 'continue';
    counting: boolean;
    running: boolean;
    power: boolean;
  }

  function create(opts: Partial<SF.RallySimNoise> & { id: string; stages: number[]; lights?: boolean; seed: number }) {
    const noise: SF.RallySimNoise = { ...REAL, ...opts },
      lights = opts.lights !== false,
      source = 'sim',
      st = new Map<number, StageState>();
    let count = 0;
    const of = (stage: number) => {
      if (!st.has(stage)) st.set(stage, { armed: false, startType: 'standing', maxCutUs: null, token: 0, greenUs: null, onJump: 'abort', counting: false, running: false, power: false }); // prettier-ignore
      return st.get(stage)!;
    };
    const chance = (kind: string, stage: number, subject: string) => Rng.draw(opts.seed, 'sim|' + kind, stage, `${opts.id}|${subject}`);
    const between = ([min, max]: [number, number], u: number) => min + u * (max - min);
    // when a message sent at tUs is in
    const arrives = (stage: number, tUs: number) =>
      tUs + Math.round(between(noise.latencyMs, chance('latency', stage, String(count++))) * 1000);
    const say = (stage: number, kind: SF.RallyStatusEvent['kind'], tUs: number): SF.RallySimSignal => ({ atUs: arrives(stage, tUs), stage, status: { stage, kind, tUs, source } }); // prettier-ignore
    const NOTHING: SF.RallySimReply = { signals: [], alarms: [] };

    // what the engine asks of this board
    function command(c: SF.RallyDeskCommand, nowUs: number): SF.RallySimReply {
      const s = of(c.stage);
      switch (c.cmd) {
        case 'arm':
          s.armed = true;
          s.startType = c.startType;
          s.maxCutUs = c.maxCutUs;
          s.running = s.counting = false;
          s.token++;
          return NOTHING;
        case 'disarm':
        case 'abortCountdown':
          s.armed = s.counting = s.running = false;
          s.token++;
          return NOTHING;
        case 'countdown':
          if (!lights) return NOTHING;
          s.counting = true;
          s.running = false;
          s.onJump = c.onJump;
          s.maxCutUs = c.maxCutUs;
          s.greenUs = nowUs + L.greenUs(c.schedule);
          return { signals: [], alarms: [{ atUs: s.greenUs, stage: c.stage, kind: 'green', token: ++s.token }] };
        case 'power': {
          const was = s.power;
          s.power = c.on;
          if (!c.on) {
            s.running = false;
            if (!s.counting) s.token++;
            return was ? { signals: [say(c.stage, 'powerOff', nowUs)], alarms: [] } : NOTHING;
          }
          if (was) return NOTHING;
          const signals = [say(c.stage, 'powerOn', nowUs)];
          return s.armed && s.startType === 'power' ? { signals, alarms: runs(c.stage, nowUs) } : { signals, alarms: [] };
        }
        default:
          return NOTHING;
      }
    }
    // the clock of the board's own max time
    function runs(stage: number, fromUs: number): SF.RallySimAlarm[] {
      const s = of(stage);
      s.running = true;
      s.armed = false;
      s.token++;
      return s.maxCutUs === null ? [] : [{ atUs: fromUs + s.maxCutUs, stage, kind: 'maxCut', token: s.token }];
    }
    // an alarm of its own went off (one that is out of date does nothing)
    function alarm(a: SF.RallySimAlarm): SF.RallySimReply {
      const s = of(a.stage);
      if (a.token !== s.token) return NOTHING;
      if (a.kind === 'green') {
        s.counting = false;
        return { signals: [say(a.stage, 'green', a.atUs)], alarms: runs(a.stage, a.atUs) };
      }
      s.running = false;
      s.power = false;
      return { signals: [say(a.stage, 'maxCut', a.atUs)], alarms: [] };
    }

    // a car goes through a beam; `key` names the moment, so the same crossing always has the same luck
    function beam(
      b: { stage: number; role: SF.RallyRole; lane?: SF.RallyLane; tUs: number },
      key: string
    ): SF.RallySimReply & { missed: boolean } {
      const s = of(b.stage);
      if (chance('miss', b.stage, key) < noise.beamMiss) return { ...NOTHING, missed: true };
      const tUs = b.tUs + Math.round(between(noise.jitterUs, chance('jitter', b.stage, key))),
        cross = (t: number): SF.RallySimSignal => ({ atUs: arrives(b.stage, t), stage: b.stage, crossing: { stage: b.stage, role: b.role, tUs: t, source, ...(b.lane ? { lane: b.lane } : {}) } }), // prettier-ignore
        signals = [cross(tUs)],
        alarms: SF.RallySimAlarm[] = [];
      if (chance('double', b.stage, key) < noise.doublePulse)
        signals.push(cross(tUs + Math.round(between([5000, 60000], chance('gap', b.stage, key)))));
      const starts = b.role === 'start' || b.role === 'lap';
      if (starts && s.counting) {
        // left before green: the board says so, and does what it was told to
        signals.push(say(b.stage, 'jump', tUs));
        if (s.onJump === 'abort') {
          s.counting = false;
          s.power = false;
          s.token++;
        }
      } else if (starts && s.armed && s.startType === 'flying') alarms.push(...runs(b.stage, tUs));
      return { signals, alarms, missed: false };
    }

    return { id: opts.id, stages: opts.stages, lights, noise, command, alarm, beam, power: (stage: number) => of(stage).power };
  }

  const api = { REAL, EXACT, create };
  root.RallySimBoard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallySimBoard: typeof RallySimBoardLib;
