// What a plugin widget or page gets of a rally (SlotForge Rally, Display API 2): plain data of this moment, made from the rally frame and checked again in
// the main process before it goes to the plugin (plugindisplayhost.ts). Only what is named in SHAPE goes out: no photos, no notes of a marshal, no reason
// the Director typed, nothing of the Database but the names on the start list, no phone cards, no settings and no password. Times are ms. Pure.
const RallyPluginsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  type Frame = SF.RallyFrame;
  type Stage = SF.RallyFrameStage;

  // ---- the shape: every field a plugin can read ----
  // s: a text (its most characters) · n: a number or null · b: yes or no · a list or an object of these (list: at most that many)
  type Shape =
    { s: number } | 'n' | 'b' | { list: Shape; max: number } | { map: Shape; max: number } | { or0: Shape } | { of: Record<string, Shape> };
  const T = (max = 100): Shape => ({ s: max }),
    L = (list: Shape, max: number): Shape => ({ list, max }),
    M = (map: Shape, max: number): Shape => ({ map, max }),
    O = (of: Record<string, Shape>): Shape => ({ of }),
    maybe = (or0: Shape): Shape => ({ or0 });
  const ID = T(120),
    EXTRA = L(O({ label: T(200), ms: 'n' }), 24),
    RESULT = O({ car: ID, status: T(8), ms: 'n', measuredMs: 'n', pos: 'n', classPos: 'n', of: 'n', gapMs: 'n', overall: T(12), overallGapMs: 'n', manual: 'b', rerun: 'b', stageBest: 'b', classBest: 'b', record: 'b', personalBest: 'b', penalties: EXTRA, effects: EXTRA }), // prettier-ignore
    ROW = O({ car: ID, label: T(12), pos: 'n', classPos: 'n', group: T(40), totalMs: 'n', gapMs: 'n', toFrontMs: 'n', done: 'n', progress: T(20) }); // prettier-ignore
  // what is going on where a car runs: on a stage, or on one lane of a stage for two cars at once
  const DESK: Record<string, Shape> = {
    desk: T(20),
    held: 'b',
    group: T(40),
    lateMin: 'n',
    car: maybe(ID),
    clock: O({ running: 'b', ms: 'n' }),
    countdown: O({ running: 'b', reds: 'n', lit: 'n', green: 'b', jump: 'b' }),
    lap: 'n',
    points: L(O({ key: T(20), label: T(40), kind: T(10), ms: 'n', lapMs: 'n', gapMs: 'n' }), 400),
    provisional: maybe(O({ pos: 'n', gapMs: 'n', at: T(20) })),
    result: maybe(RESULT)
  };
  const SHAPE = O({
    api: 'n',
    preview: 'b',
    /** the wall clock (ms since 1970) */
    now: 'n',
    event: O({ name: T(200), date: T(40), state: T(20), provisional: 'b', stagesDone: 'n', stages: 'n', runsDone: 'n', runs: 'n', endAt: 'n', powerStage: 'n', simulated: 'b', decimals: 'n' }), // prettier-ignore
    slot: maybe(O({ n: 'n', of: 'n', startAt: 'n', endAt: 'n', leftMs: 'n', moves: L(O({ group: T(40), stage: 'n' }), 40) })),
    groups: L(O({ id: T(40), cars: 'n', slots: L(O({ slot: 'n', stage: 'n', state: T(8), startAt: 'n' }), 60) }), 40),
    classes: L(O({ id: ID, name: T(80), colour: T(30), cars: 'n' }), 40),
    cars: L(O({ id: ID, no: 'n', driver: T(120), car: T(200), class: ID, group: T(40), junior: 'b' }), 400),
    stages: L(
      O({
        stage: 'n',
        name: T(120),
        type: T(20),
        surface: T(20),
        colour: T(30),
        laps: 'n',
        splits: 'n',
        lengthM: 'n',
        maxMs: 'n',
        ...DESK,
        /** both lanes of a stage for two cars at once, else empty */
        lanes: L(O({ lane: 'n', ...DESK }), 2),
        last: maybe(RESULT),
        next: L(ID, 4),
        order: L(ID, 200),
        runsDone: 'n',
        runs: 'n', // prettier-ignore
        best: maybe(O({ car: ID, ms: 'n' })),
        record: maybe(O({ driver: T(120), car: T(200), ms: 'n' })),
        results: L(O({ car: ID, pos: 'n', classPos: 'n', status: T(8), ms: 'n', gapMs: 'n', splitsMs: L('n', 400), manual: 'b', rerun: 'b' }), 400) // prettier-ignore
      }),
      40
    ),
    standings: O({ overall: L(ROW, 400), classes: M(L(ROW, 400), 40), groups: M(L(ROW, 400), 40) })
  });
  const MAX = 512 * 1024;

  // ---- the check ----
  function fit(shape: Shape, v: any, at: string): any {
    // any: data that came over a message, read by the shape
    const bad = (why = 'Invalid value'): never => {
      throw Error(`${why} in the rally data: ${at || 'all'}`);
    };
    if (shape === 'n') return v === null || (typeof v === 'number' && Number.isFinite(v)) ? v : bad();
    if (shape === 'b') return typeof v === 'boolean' ? v : bad();
    if ('s' in shape) return typeof v === 'string' && v.length <= shape.s ? v : bad();
    if ('or0' in shape) return v === null ? null : fit(shape.or0, v, at);
    if ('list' in shape) return Array.isArray(v) && v.length <= shape.max ? v.map((x, i) => fit(shape.list, x, `${at}[${i}]`)) : bad();
    if (!v || typeof v !== 'object' || Array.isArray(v)) bad();
    if ('map' in shape) {
      const all = Object.entries(v);
      if (all.length > shape.max || all.some(([k]) => k.length > 120 || k === '__proto__')) bad();
      return Object.fromEntries(all.map(([k, x]) => [k, fit(shape.map, x, `${at}.${k}`)]));
    }
    for (const k of Object.keys(v)) if (!Object.hasOwn(shape.of, k)) bad(`Unknown field ${k.slice(0, 40)}`);
    return Object.fromEntries(Object.entries(shape.of).map(([k, x]) => [k, fit(x, v[k], at ? `${at}.${k}` : k)]));
  }
  /** a snapshot as it may go to a plugin; throws when there is anything in it that is not in the shape */
  function clean(v: unknown): SF.RallyPluginSnapshot {
    const out = fit(SHAPE, v, '');
    if (out.api !== 2) throw Error('Invalid rally data.');
    if (JSON.stringify(out).length > MAX) throw Error('The rally data is too large.');
    return out;
  }

  // ---- a snapshot of the frame ----
  const ms = (us: number | null | undefined) => (us === null || us === undefined ? null : Math.round(us) / 1000),
    text = (v: unknown, max: number) => String(v ?? '').slice(0, max);
  function result(r: SF.RallyFrameResult | null) {
    const list = (l: readonly { label: string; us: number }[]) => l.slice(0, 24).map(x => ({ label: text(x.label, 200), ms: ms(x.us) }));
    return r && { car: r.entryId, status: r.status, ms: ms(r.us), measuredMs: ms(r.measuredUs), pos: r.pos, classPos: r.classPos, of: r.of, gapMs: ms(r.gapUs), overall: r.overall, overallGapMs: ms(r.overallGapUs), manual: r.M, rerun: r.R, stageBest: r.stageBest, classBest: r.classBest, record: r.record, personalBest: r.pb === true, penalties: list(r.penalties.filter(p => !p.removed)), effects: list(r.effects) }; // prettier-ignore
  }
  function desk(s: Stage, nowUs: number) {
    const run = s.run,
      l = s.lights,
      counting = l.startUs !== null && !l.green;
    return {
      desk: s.state,
      held: s.held,
      group: text(s.group, 40),
      lateMin: s.lateMin,
      car: run?.entryId ?? null,
      clock: { running: run?.clock.mode === 'run', ms: ms(F.clockUs(s, nowUs)) },
      countdown: { running: counting, reds: l.reds, lit: counting ? F.lights(s, nowUs).lit : 0, green: l.green, jump: l.jump }, // prettier-ignore
      lap: run?.lap ?? 0,
      points: (run?.points || []).slice(0, 400).map(p => ({ key: p.key, label: p.label, kind: p.kind, ms: ms(p.us), lapMs: ms(p.lapUs), gapMs: ms(p.gapUs) })), // prettier-ignore
      provisional: run?.projected ? { pos: run.projected.pos, gapMs: ms(run.projected.gapUs), at: run.projected.at } : null,
      result: result(run?.result ?? null)
    };
  }
  // (a stage for two cars at once says at the top what the busiest lane does, so a plugin that knows one car goes on as it was)
  function stage(s: Stage, nowUs: number) {
    return {
      stage: s.stage,
      name: text(s.name, 120),
      type: s.type,
      surface: s.surface,
      colour: s.colour,
      laps: s.laps,
      splits: s.splits,
      lengthM: s.lengthM,
      maxMs: ms(s.maxUs),
      ...desk(s, nowUs),
      lanes: (s.lanes || []).slice(0, 2).map((x, i) => ({ lane: x.lane ?? i + 1, ...desk(x, nowUs) })),
      last: result(s.last),
      next: s.next.slice(0, 4),
      order: s.order.slice(0, 200),
      runsDone: s.runs,
      runs: s.of, // prettier-ignore
      best: s.best && { car: s.best.entryId, ms: ms(s.best.us) },
      record: s.record && { driver: text(s.record.name, 120), car: text(s.record.car, 200), ms: ms(s.record.us) },
      results: s.rows.slice(0, 400).map(r => ({ car: r.entryId, pos: r.pos, classPos: r.classPos, status: r.status, ms: ms(r.us), gapMs: ms(r.gapUs), splitsMs: r.at.map(x => ms(x.us)), manual: r.M, rerun: r.R })) // prettier-ignore
    };
  }
  function snapshot(f: Frame, nowUs: number, preview = false): SF.RallyPluginSnapshot {
    const now = F.wallAt(f, nowUs),
      rows = (l: readonly SF.RallyFrameRow[]) => l.slice(0, 400).map(r => ({ car: r.entryId, label: r.label, pos: r.pos, classPos: r.classPos, group: text(f.cars[r.entryId]?.group, 40), totalMs: ms(r.progress === null ? r.totalUs : r.soFarUs), gapMs: ms(r.gapUs), toFrontMs: ms(r.frontUs), done: r.done, progress: r.progress || '' })), // prettier-ignore
      lists = (m: Record<string, SF.RallyFrameRow[]>) => Object.fromEntries(Object.entries(m).map(([k, l]) => [k, rows(l)])),
      e = f.event;
    return {
      api: 2,
      preview,
      now,
      event: { name: text(e.name, 200), date: text(e.date, 40), state: e.state, provisional: e.stamp !== 'final', stagesDone: e.after, stages: e.of, runsDone: e.runs, runs: e.runsOf, endAt: e.endWall, powerStage: e.powerStage, simulated: e.simulated, decimals: f.timing.dp }, // prettier-ignore
      slot: f.slot && { n: f.slot.n, of: f.slot.of, startAt: f.slot.startWall, endAt: f.slot.endWall, leftMs: Math.max(0, Math.round(f.slot.endWall - now)), moves: f.slot.moves.map(m => ({ group: m.group, stage: m.stage })) }, // prettier-ignore
      groups: (f.rotation?.groups || []).map(g => ({ id: g.id, cars: g.cars, slots: g.cells.map(c => ({ slot: c.slot, stage: c.stage, state: c.state, startAt: c.startWall })) })), // prettier-ignore
      classes: f.classes.map(c => ({ id: c.id, name: text(c.name, 80), colour: c.colour, cars: c.cars })),
      cars: Object.entries(f.cars).slice(0, 400).map(([id, c]) => ({ id, no: Number(c.no) || 0, driver: text(c.name, 120), car: text(c.car, 200), class: c.classId || '', group: text(c.group, 40), junior: !!c.junior })), // prettier-ignore
      stages: f.stages.map(s => stage(s, nowUs)),
      standings: { overall: rows(f.standings.overall), classes: lists(f.standings.classes), groups: lists(f.standings.groups) }
    };
  }

  // ---- which widgets the screens need ----
  type Widget = Pick<SF.Widget, 'type' | 'opt'>;
  /** the stages a plugin widget may show on a screen: its fixed stage, the stage of the screen, or any of them (null: a widget of the whole rally) */
  function stagesOf(w: Widget, screen: number | null, all: readonly number[]): (number | null)[] {
    if (w.type !== 'pluginlane') return [null];
    const B: typeof StageBindingLib = node ? require!('./stagebinding.js') : root.StageBinding,
      b = B.of(w),
      one = b.from === 'fixed' ? b.stage : b.from === 'screen' ? screen : null;
    return one !== null ? (all.includes(one) ? [one] : []) : [...all];
  }

  const api = { SHAPE, snapshot, clean, stagesOf };
  root.RallyPlugins = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyPlugins: typeof RallyPluginsLib;
