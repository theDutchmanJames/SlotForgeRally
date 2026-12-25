// Rally stage (SlotForge Rally): what a stage is (lap loop, point-to-point, two-lane crossover, long loop), the roles its sensors need, how far a run
// drives, and the settings in force on it. runCfg() turns a stage and its settings into the few numbers the timing needs. Pure: no page, no devices.
//
// A crossover stage: the car starts on lane `crossoverStartLane` (1), so its departure is on that lane, half-lap 1 ends on the other lane, half-lap 2
// (the double lap) on the start lane, and so on. crossoverMode 'parallel': two cars, each on its own lane, each lane a lap loop of its own.
const RallyStageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const R: typeof RallyRulebookLib = node ? require!('./rulebook.js') : root.RallyRulebook;
  const U: typeof RallyUnitsLib = node ? require!('./units.js') : root.RallyUnits;
  const TYPES: SF.RallyStageType[] = ['lapLoop', 'pointToPoint', 'crossover', 'longLoop'];
  const SURFACES: SF.RallySurface[] = ['gravel', 'tarmac', 'snow', 'mixed'];
  const LAPS: Record<SF.RallyStageType, number> = { lapLoop: 3, pointToPoint: 1, crossover: 2, longLoop: 1 };
  const one = <T>(v: unknown, of: readonly T[], dflt: T): T => (of.includes(v as T) ? (v as T) : dflt);
  const whole = (v: unknown, min: number, max: number, dflt: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : dflt;
  const pos = (v: unknown, dflt: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : dflt);

  // any saved object as a full stage (n: its number tonight when the object has none)
  function clean(raw: Partial<SF.RallyStage> | Record<string, unknown> | null | undefined, n = 1): SF.RallyStage {
    const s = (raw || {}) as Partial<SF.RallyStage> & Record<string, unknown>,
      type = one(s.type, TYPES, 'lapLoop'),
      stage = whole(s.stage, 1, 999, n),
      crossover = type === 'crossover';
    return {
      stage,
      id: typeof s.id === 'string' && s.id ? s.id : 'stage' + stage,
      name: typeof s.name === 'string' && s.name ? s.name : 'Stage ' + stage,
      ...(typeof s.colour === 'string' ? { colour: s.colour } : {}),
      type,
      laps: type === 'pointToPoint' || type === 'longLoop' ? 1 : whole(s.laps, 1, 999, LAPS[type]),
      lengthM: pos(s.lengthM, 0),
      surface: one(s.surface, SURFACES, 'tarmac'),
      lanes: crossover ? 2 : 1,
      splits: crossover ? 0 : whole(s.splits, 0, 9, 0),
      scale: pos(s.scale, 32),
      overrides: s.overrides && typeof s.overrides === 'object' ? s.overrides : {},
      lightsBy: one(s.lightsBy, ['board', 'software', 'none'] as const, 'software'),
      powerRelay: s.powerRelay === true,
      marshalButton: s.marshalButton === true,
      crossoverMode: one(s.crossoverMode, ['double', 'parallel'] as const, 'double'),
      crossoverStartLane: one(s.crossoverStartLane, [1, 2] as const, 1),
      // a long loop with a start and a finish beam instead of one lap line
      startFinish: type === 'pointToPoint' || (type === 'longLoop' && s.startFinish === true),
      finishByHand: s.finishByHand === true,
      keyboard: s.keyboard === true,
      ...(s.reversed === true ? { reversed: true as const } : {})
    };
  }

  const splitRoles = (n: number) => Array.from({ length: n }, (_, i) => ('split' + (i + 1)) as SF.RallyRole);
  // the sensor roles of a stage: needed ones (per lane on a crossover) and the ones it can also use
  function roles(s: SF.RallyStage): { needed: SF.RallyRoleAt[]; optional: SF.RallyRoleAt[] } {
    const needed: SF.RallyRoleAt[] = s.startFinish
      ? [{ role: 'start' }, { role: 'finish' }]
      : s.type === 'crossover'
        ? [
            { role: 'lap', lane: 1 },
            { role: 'lap', lane: 2 }
          ]
        : [{ role: 'lap' }];
    const optional = [...(s.type === 'crossover' ? [] : splitRoles(9)), 'marshal' as const].map(role => ({ role }));
    return { needed, optional };
  }
  // the needed roles no sensor is mapped to
  const missingRoles = (s: SF.RallyStage, mapping: readonly (SF.RallyRoleAt | SF.RallyRole)[] = []): SF.RallyRoleAt[] =>
    roles(s).needed.filter(
      n => !mapping.some(m => (typeof m === 'string' ? m === n.role && !n.lane : m.role === n.role && (!n.lane || m.lane === n.lane)))
    );
  const roleText = (r: SF.RallyRoleAt) =>
    ({ start: 'start', finish: 'finish', lap: 'lap line', marshal: 'marshal button' })[r.role as string] ??
    r.role.replace('split', 'split ');
  // whether a stage can be used: every needed role is mapped, or it is timed with the keyboard
  function canStart(
    s: SF.RallyStage,
    mapping: readonly (SF.RallyRoleAt | SF.RallyRole)[] = []
  ): { ok: boolean; missing: SF.RallyRoleAt[]; why?: string } {
    const missing = s.keyboard ? [] : missingRoles(s, mapping);
    if (!missing.length) return { ok: true, missing };
    const names = missing.map(m => roleText(m) + (m.lane ? ` of lane ${m.lane}` : ''));
    return { ok: false, missing, why: `Stage ${s.stage} ${s.name} has no sensor for its ${names.join(' and its ')}.` };
  }

  // the real metres of the whole timed distance (a crossover's length is one side: a double lap is twice that)
  function distanceM(s: SF.RallyStage): number {
    const m = s.startFinish ? s.lengthM : s.lengthM * s.laps * (s.type === 'crossover' && s.crossoverMode === 'double' ? 2 : 1);
    return Math.round(m * 1e6) / 1e6;
  }
  const scaleKm = (s: SF.RallyStage) => U.scaleKm(distanceM(s), s.scale);

  // the settings in force on a stage (all four layers), with the stage itself: what derive(), official() and the desk take as `cfg`
  function cfgFor(stage: SF.RallyStage | Record<string, unknown>, rulebook?: unknown, eventOverrides?: unknown): SF.RallyStageCfg {
    const s = clean(stage as Partial<SF.RallyStage>),
      r = R.resolve(rulebook, eventOverrides, s.overrides);
    return { ...r.cfg, stage: s, source: r.source };
  }

  const TOP_MS = 15,
    FREE_SEC = 2;
  // the numbers the timing works with
  const memo = new WeakMap<object, SF.RallyRunCfg>();
  function runCfg(cfg: SF.RallyStageCfg): SF.RallyRunCfg {
    const had = memo.get(cfg);
    if (had) return had;
    const s = cfg.stage,
      run = cfg.run,
      t = cfg.timing,
      kind = s.startFinish ? 'p2p' : s.type === 'crossover' && s.crossoverMode === 'double' ? 'crossover' : 'loop',
      beams = t.splits === 'beamsAndLaps';
    // The shortest lap a car can drive: the setting when somebody gave one, else what the length allows. TOP_MS is an average from a standstill that no car
    // on a rally stage reaches, so a real lap is never taken for a start; below the 2 s of the setting it is never needed.
    const own = cfg.source?.['timing.minLapSec'] !== undefined && cfg.source['timing.minLapSec'] !== 'default' && t.minLapSec > 0,
      free = own ? t.minLapSec : Math.max(FREE_SEC, (s.lengthM || 0) / TOP_MS);
    // (a long loop has no shortest lap unless the stage itself sets one)
    const noShortest = s.type === 'longLoop' && cfg.source?.['timing.minLapSec'] !== 'stage';
    const rc: SF.RallyRunCfg = {
      kind,
      laps: kind === 'p2p' ? 1 : s.laps,
      splits: s.splits,
      splitsUsed: beams,
      startLane: s.crossoverStartLane,
      startType: run.startType,
      behind: run.standingLine === 'behind' || kind === 'p2p',
      clockFrom: run.standingClockFrom,
      maxUs: U.fromSec(run.maxTimeSec),
      atMax: run.atMaxTime,
      blackoutUs: U.fromMs(t.blackoutMs),
      minLapUs: noShortest ? 0 : U.fromSec(t.minLapSec),
      firstLapUs: noShortest ? U.fromSec(free) : 0,
      freeUs: U.fromSec(free),
      lateUs: t.lateStartSec > 0 ? U.fromSec(t.lateStartSec) : null,
      lateMinUs: U.fromSec(own ? t.minLapSec : FREE_SEC),
      mergeUs: U.fromMs(t.keyboardMergeMs),
      toleranceUs: U.fromMs(run.jump.toleranceMs),
      graceUs: U.fromMs(t.lateCrossingGraceMs),
      finishByHand: s.finishByHand
    };
    memo.set(cfg, rc);
    return rc;
  }

  const api = { TYPES, SURFACES, clean, roles, missingRoles, roleText, canStart, distanceM, scaleKm, cfgFor, runCfg };
  root.RallyStage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyStage: typeof RallyStageLib;
