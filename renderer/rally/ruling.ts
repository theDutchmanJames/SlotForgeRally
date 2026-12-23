// The rules of a plugin in a rally (SlotForge Rally, Rules API 2). A rule plugin runs once, when the user switches it on in a rulebook: it gives a plan of
// formulas, which is checked here and kept in the rulebook. From then on the engine works the formulas out itself. So a slow, wrong or crashed plugin can
// never hold up the timing, the same run always gives the same answer, and a rally keeps its results when the plugin is gone. Pure: no page, no clock.
// - A rule sees the run as it is without the plugin (penalties and counted effects of the game systems in it), so the order of the rules does not matter.
// - Only a run with a time (ok, or max time) is judged: DNF, DNS and excluded stay as they are.
// - Every rule that applies is a penalty line of the run (source 'plugin') with its reason and the plugin's name; the Director can take each one off
//   (a correction, removePenalty) and put it back (undo). The measured time is never touched.
// - A bonus never brings a stage time under 0.01 s.
const RallyRulingLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Formula = SF.RallyFormula;
  type Plan = SF.RallyRulePlan;
  type Snapshot = SF.RallyRuleSnapshot;
  type Result = SF.RallyResult;
  type Known = Record<string, number>;
  interface Input {
    v: Known;
    laps: number[];
    splits: number[];
    is: (kind: 'class' | 'group', name: string) => boolean;
  }
  const SOURCE = 'plugin',
    MAX_US = 3600 * 1000000,
    MAX_PTS = 1000,
    LEAST_US = 10000;
  /** what a formula of a run can read; every time in ms */
  const RUN_VARS = ['stage', 'stageMs', 'measuredMs', 'maxMs', 'laps', 'bestLapMs', 'worstLapMs', 'averageLapMs', 'lastLapMs', 'splits', 'penaltyMs', 'penalties', 'bonusMs', 'gameMs', 'isMaxTime', 'byHand', 'isRerun'] as const; // prettier-ignore
  /** and of the points of a driver: place is 0 when the car is not classified */
  const POINT_VARS = ['place', 'points', 'powerPoints', 'stages', 'stagesRun', 'maxTimes', 'penaltyMs', 'totalMs', 'entries'] as const;
  const OPS: Record<string, number> = { add: 2, sub: 2, mul: 2, div: 2, min: 2, max: 2, lt: 2, le: 2, gt: 2, ge: 2, eq: 2, and: 2, or: 2, not: 1, if: 3, abs: 1, floor: 1, ceil: 1, round: 1, lap: 1, split: 1 }; // prettier-ignore

  // ---- the check of what a plugin gives ----
  function ok(v: unknown, why: string): asserts v {
    if (!v) throw Error(why);
  }
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
  function keys(v: unknown, allowed: string[], what: string): asserts v is Record<string, unknown> {
    ok(isObj(v), `This is not a ${what}.`);
    for (const k of Object.keys(v)) ok(allowed.includes(k), `Unknown field in a ${what}: ${k.slice(0, 40)}`);
  }
  function text(v: unknown, what: string, max: number): string {
    // eslint-disable-next-line no-control-regex
    ok(typeof v === 'string' && v.trim() && v.length <= max && !/[<>\u0000-\u001f\u007f\u2028\u2029]/.test(v), `Invalid ${what}.`);
    return v.trim();
  }
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e9;
  function formula(v: unknown, vars: readonly string[], depth = 0, count = { n: 0 }): Formula {
    ok(depth <= 8 && ++count.n <= 96, 'A rule formula is too complex.');
    if (typeof v === 'number') {
      ok(num(v), 'Invalid number in a rule.');
      return v;
    }
    ok(isObj(v), 'Invalid rule formula.');
    if ('var' in v) {
      keys(v, ['var'], 'rule value');
      ok(vars.includes(v.var as string), `Unknown rule value: ${String(v.var).slice(0, 40)}`);
      return { var: v.var as string };
    }
    if ('class' in v) {
      keys(v, ['class'], 'class test');
      return { class: text(v.class, 'class name', 80) };
    }
    if ('group' in v) {
      keys(v, ['group'], 'group test');
      return { group: text(v.group, 'group name', 40) };
    }
    keys(v, ['op', 'args'], 'rule formula');
    const op = v.op as string;
    ok(
      typeof op === 'string' && Object.hasOwn(OPS, op) && Array.isArray(v.args) && v.args.length === OPS[op],
      'Invalid operator in a rule.'
    );
    ok(vars === RUN_VARS || (op !== 'lap' && op !== 'split'), 'Laps and splits belong to a run, not to points.');
    return { op, args: v.args.map(x => formula(x, vars, depth + 1, count)) };
  }
  function descriptor(v: unknown) {
    keys(v, ['api', 'label', 'description'], 'rules description');
    ok(v.api === 2, 'Unsupported rule API.');
    return {
      api: 2,
      label: text(v.label, 'rule label', 80),
      description: v.description ? text(v.description, 'rule description', 500) : ''
    };
  }
  function plan(raw: unknown): Plan {
    keys(raw, ['stage', 'points'], 'rule plan');
    const list = <T extends { id: string }>(
      v: unknown,
      max: number,
      f: (x: Record<string, unknown>, id: string, reason: string) => T
    ): T[] => {
      const all = v === undefined ? [] : v;
      ok(Array.isArray(all) && all.length <= max, 'Too many rules.');
      const seen = new Set<string>();
      return all.map(x => {
        ok(
          isObj(x) && typeof x.id === 'string' && /^[a-z][a-z0-9_-]{0,39}$/.test(x.id) && !seen.has(x.id),
          'Every rule needs an id of its own.'
        );
        seen.add(x.id);
        return f(x, x.id, text(x.reason, 'reason', 80));
      });
    };
    const out: Plan = {
      stage: list(raw.stage, 16, (x, id, reason): SF.RallyStageRule => {
        keys(x, ['id', 'reason', 'when', 'timeMs', 'status'], 'stage rule');
        ok((x.timeMs === undefined) !== (x.status === undefined), 'A stage rule gives a time or a status, one of the two.');
        ok(x.status === undefined || x.status === 'maxTime' || x.status === 'dnf', 'A status is maxTime or dnf.');
        return {
          id,
          reason,
          ...(x.when === undefined ? {} : { when: formula(x.when, RUN_VARS) }),
          ...(x.status === undefined ? { timeMs: formula(x.timeMs, RUN_VARS) } : { status: x.status as 'maxTime' | 'dnf' })
        };
      }),
      points: list(raw.points, 8, (x, id, reason): SF.RallyPointsRule => {
        keys(x, ['id', 'reason', 'when', 'points'], 'points rule');
        return {
          id,
          reason,
          ...(x.when === undefined ? {} : { when: formula(x.when, POINT_VARS) }),
          points: formula(x.points, POINT_VARS)
        };
      })
    };
    ok(out.stage.length || out.points.length, 'The plugin gave no rules.');
    return out;
  }
  function snapshot(v: unknown): Snapshot {
    keys(v, ['api', 'id', 'name', 'version', 'digest', 'plan'], 'saved rule plugin');
    ok(v.api === 2 && typeof v.id === 'string' && v.id.length <= 80 && /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/.test(v.id), 'Invalid rule plugin.');
    ok(typeof v.version === 'string' && /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(v.version), 'Invalid version of a rule plugin.');
    ok(typeof v.digest === 'string' && /^[a-f0-9]{64}$/.test(v.digest), 'Invalid fingerprint of a rule plugin.');
    return { api: 2, id: v.id, name: text(v.name, 'name of a rule plugin', 100), version: v.version, digest: v.digest, plan: plan(v.plan) };
  }
  /** for the rulebook: the saved rules, null (off), or undefined when they cannot be used */
  function fix(v: unknown): Snapshot | null | undefined {
    if (v === null) return null;
    try {
      return snapshot(v);
    } catch {
      return undefined;
    }
  }

  // ---- working a formula out ----
  const cap = (n: number) => (Number.isFinite(n) ? Math.max(-1e9, Math.min(1e9, n)) : 0);
  function value(f: Formula, x: Input): number {
    if (typeof f === 'number') return f;
    if ('var' in f) return cap(x.v[f.var] ?? 0);
    if ('class' in f) return +x.is('class', f.class);
    if ('group' in f) return +x.is('group', f.group);
    const a = value(f.args[0], x);
    if (f.op === 'if') return value(f.args[a ? 1 : 2], x);
    const b = f.args.length > 1 ? value(f.args[1], x) : 0;
    switch (f.op) {
      case 'add': return cap(a + b); // prettier-ignore
      case 'sub': return cap(a - b); // prettier-ignore
      case 'mul': return cap(a * b); // prettier-ignore
      case 'div': return b ? cap(a / b) : 0; // prettier-ignore
      case 'min': return Math.min(a, b); // prettier-ignore
      case 'max': return Math.max(a, b); // prettier-ignore
      case 'lt': return +(a < b); // prettier-ignore
      case 'le': return +(a <= b); // prettier-ignore
      case 'gt': return +(a > b); // prettier-ignore
      case 'ge': return +(a >= b); // prettier-ignore
      case 'eq': return +(a === b); // prettier-ignore
      case 'and': return +(!!a && !!b); // prettier-ignore
      case 'or': return +(!!a || !!b); // prettier-ignore
      case 'not': return +!a; // prettier-ignore
      case 'abs': return Math.abs(a); // prettier-ignore
      case 'floor': return Math.floor(a); // prettier-ignore
      case 'ceil': return Math.ceil(a); // prettier-ignore
      case 'round': return Math.round(a); // prettier-ignore
      // (the first one is 1; one that is not there, or has no time, is 0)
      case 'lap': return cap(x.laps[a - 1] ?? 0); // prettier-ignore
      case 'split': return cap(x.splits[a - 1] ?? 0); // prettier-ignore
    }
    return 0;
  }
  const isFor = (event: SF.RallyEvent, e: SF.RallyEntry | undefined): Input['is'] => {
    const c = event.classes.find(k => k.id === e?.classId),
      low = (s: string | null | undefined) => (s || '').trim().toLowerCase();
    return (kind, name) =>
      kind === 'group' ? !!e?.groupId && low(e.groupId) === low(name) : !!e && [low(e.classId), low(c?.name)].includes(low(name));
  };

  // ---- one run ----
  const counts = (p: SF.RallyResultPenalty) => !p.removed && p.counted !== false;
  const total = (list: readonly { us: number }[]) => list.reduce((n, p) => n + p.us, 0);
  /** the laps of a result in ms (a crossover: its double laps) */
  function lapsOf(event: SF.RallyEvent, r: Result): number[] {
    const all = r.laps || [],
      lines = event.stages.find(s => s.stage === r.stage)?.type === 'crossover' ? all.filter((_, i) => i % 2 === 1) : all;
    return lines.map((l, i) => {
      const from = i ? lines[i - 1].cumUs : 0;
      return l.cumUs === null || from === null ? 0 : (l.cumUs - from) / 1000;
    });
  }
  function inputOf(event: SF.RallyEvent, r: Result, cfg: SF.RallyCfg, maxUs: number): Input {
    const laps = lapsOf(event, r),
      timed = laps.filter(n => n > 0),
      splits = (r.splits || []).map(n => (n ?? 0) / 1000),
      pens = (r.penalties || []).filter(counts);
    return {
      laps,
      splits,
      is: isFor(event, event.entries.find(e => e.entryId === r.entryId)), // prettier-ignore
      v: {
        stage: r.stage,
        stageMs: ((cfg.timing.totals === 'stored' ? r.stageUs : r.shownUs) ?? 0) / 1000,
        measuredMs: (r.measuredUs ?? 0) / 1000,
        maxMs: maxUs / 1000,
        laps: timed.length,
        bestLapMs: timed.length ? Math.min(...timed) : 0,
        worstLapMs: timed.length ? Math.max(...timed) : 0,
        averageLapMs: timed.length ? timed.reduce((a, b) => a + b, 0) / timed.length : 0,
        lastLapMs: timed[timed.length - 1] ?? 0,
        splits: splits.filter(n => n > 0).length,
        penaltyMs: total(pens.filter(p => p.us > 0)) / 1000,
        penalties: pens.filter(p => p.us > 0).length,
        bonusMs: -total(pens.filter(p => p.us < 0)) / 1000,
        gameMs: total((r.effects || []).filter(e => e.counted)) / 1000,
        isMaxTime: +(r.status === 'MT'),
        byHand: +!!r.marks?.M,
        isRerun: +!!r.marks?.R
      }
    };
  }
  const idOf = (runId: string, rule: string) => `plugin:${runId}:${rule}`;
  /** whether a penalty line comes from the plugin of this run */
  const isRuling = (id: unknown, runId: string): id is string => typeof id === 'string' && id.startsWith(idOf(runId, ''));
  function judge(event: SF.RallyEvent, r: Result, cfg: SF.RallyCfg, s: Snapshot, maxUs: number): Result {
    const x = inputOf(event, r, cfg, maxUs),
      lines: SF.RallyResultPenalty[] = [];
    let status: 'maxTime' | 'dnf' | null = null,
      left = (r.stageUs ?? 0) - LEAST_US;
    for (const rule of s.plan.stage) {
      if (rule.when !== undefined && !value(rule.when, x)) continue;
      const id = idOf(r.runId, rule.id),
        removed = !!r.waived?.includes(id),
        line = { id, source: SOURCE, reason: rule.reason, ...(removed ? { removed: true } : {}) };
      if (rule.status) {
        if (rule.status === 'maxTime' && r.status === 'MT') continue;
        lines.push({ ...line, us: 0, label: `${rule.status === 'dnf' ? 'DNF' : 'Max time'}: ${rule.reason} (${s.name})` });
        if (!removed && status !== 'dnf') status = rule.status;
        continue;
      }
      let us = Math.max(-MAX_US, Math.min(MAX_US, Math.round(value(rule.timeMs!, x) * 1000)));
      if (us < 0) us = -Math.min(-us, Math.max(0, left));
      if (!us) continue;
      if (!removed) left += us;
      lines.push({ ...line, us, label: `${rule.reason} (${s.name})` });
    }
    if (!lines.length) return r;
    if (!status) return { ...r, penalties: [...(r.penalties || []), ...lines] };
    return {
      ...r,
      ruled: {
        status: r.status,
        measuredUs: r.measuredUs,
        ...(r.reason ? { reason: r.reason } : {}),
        ...(r.effects ? { effects: r.effects } : {})
      },
      status: status === 'dnf' ? 'DNF' : 'MT',
      reason: 'plugin',
      measuredUs: status === 'dnf' ? null : maxUs,
      stageUs: null,
      shownUs: null,
      // (its own seconds do not come on top of its own max time)
      penalties: [...(r.penalties || []), ...lines.map(p => (p.us ? { ...p, counted: false } : p))],
      ...(r.effects ? { effects: r.effects.map(e => ({ ...e, counted: false })) } : {})
    };
  }
  /** the results as they are without the plugin */
  function strip(results: readonly Result[]): Result[] {
    return results.map(r => {
      if (!r.ruled && !r.penalties?.some(p => p.source === SOURCE)) return r;
      const { ruled, reason, ...rest } = r;
      return {
        ...rest,
        ...(ruled ? { ...ruled, stageUs: null, shownUs: null } : reason ? { reason } : {}),
        penalties: (r.penalties || []).filter(p => p.source !== SOURCE)
      };
    });
  }
  /** the results with the rules of the plugin on them; they need their stage times (RallyStandings.results asks this, and works the times out again) */
  function apply(event: SF.RallyEvent, results: readonly Result[], cfg: SF.RallyCfg, maxOf: (stage: number) => number): Result[] {
    const s = cfg.penalties.plugin;
    if (!s?.plan.stage.length) return results as Result[];
    return results.map(r =>
      (r.status === 'ok' || r.status === 'MT') && r.measuredUs !== null && !r.made ? judge(event, r, cfg, s, maxOf(r.stage)) : r
    );
  }

  // ---- the points of a round ----
  const pointsId = (driverId: string, classId: string | null, rule: string) => `plugin-points:${driverId}:${classId ?? ''}:${rule}`;
  /** the points a plugin gives a driver, beside the ones of the place; an excluded driver gets none */
  function points(
    event: SF.RallyEvent,
    results: readonly Result[],
    cfg: SF.RallyCfg,
    score: Pick<SF.RallyRoundScore, 'driverId' | 'entryId' | 'classId' | 'place' | 'pts' | 'ps' | 'excluded'>,
    more: { totalUs: number; entries: number; perClass: boolean }
  ): SF.RallyPointsRuling[] {
    // prettier-ignore
    const s = cfg.champ.plugin;
    if (!s?.plan.points.length || score.excluded) return [];
    const mine = results.filter(r => r.entryId === score.entryId),
      ran = mine.filter(r => r.status === 'ok' || (r.status === 'MT' && r.reason !== 'missed'));
    if (!ran.length) return [];
    const x: Input = {
      laps: [],
      splits: [],
      is: isFor(event, event.entries.find(e => e.entryId === score.entryId)), // prettier-ignore
      v: {
        place: score.place ?? 0,
        points: score.pts,
        powerPoints: score.ps,
        stages: event.stages.length,
        stagesRun: ran.length,
        maxTimes: ran.filter(r => r.status === 'MT').length,
        penaltyMs: total(mine.flatMap(r => (r.penalties || []).filter(p => counts(p) && p.us > 0))) / 1000,
        totalMs: more.totalUs / 1000,
        entries: more.entries
      }
    };
    return s.plan.points.flatMap(rule => {
      if (rule.when !== undefined && !value(rule.when, x)) return [];
      const pts = Math.round(Math.max(-MAX_PTS, Math.min(MAX_PTS, value(rule.points, x))) * 100) / 100,
        id = pointsId(score.driverId, more.perClass ? score.classId : null, rule.id);
      return pts ? [{ id, label: `${rule.reason} (${s.name})`, pts, ...(event.waived?.includes(id) ? { removed: true } : {}) }] : [];
    });
  }
  // ---- championship points of the Director: for a car in this rally, on top of the points of its driver's place ----
  const GIVEN = 'given-points:';
  function give(
    event: SF.RallyEvent,
    entryId: string,
    pts: number,
    who: SF.RallyWho,
    reason: string
  ): { event: SF.RallyEvent; audit: SF.RallyEventAudit } | { error: string } {
    const e = event.entries.find(x => x.entryId === entryId),
      n = Math.round(Number(pts) * 100) / 100,
      why = reason.trim(),
      was = event.points || [];
    if (event.state === 'final') return { error: 'The result is final. Unlock the event first.' };
    if (!event.championship) return { error: 'This rally is not a round of a championship.' };
    if (!e) return { error: 'This entry is not in the event.' };
    if (!n || !Number.isFinite(n) || Math.abs(n) > MAX_PTS) return { error: `Give points from −${MAX_PTS} to ${MAX_PTS}, not 0.` };
    if (!why) return { error: 'Give a reason.' };
    const line: SF.RallyGivenPoints = {
      id: GIVEN + (was.length + 1),
      entryId,
      pts: n,
      reason: why.slice(0, 300),
      by: who.by,
      wall: who.wall
    };
    return {
      event: { ...event, points: [...was, line] },
      audit: { ...who, action: 'pointsGiven', entryId, before: null, after: { pts: n }, reason: line.reason } as SF.RallyEventAudit
    };
  }
  /** typed points: '2', '+2', '-0,5' or '−2'; null: not usable */
  function readPoints(text: string): number | null {
    const t = text.trim().replace(/^−/, '-').replace(',', '.'),
      n = /^[+-]?(\d+(\.\d+)?|\.\d+)$/.test(t) ? Math.round(Number(t) * 100) / 100 : 0;
    return n && Math.abs(n) <= MAX_PTS ? n : null;
  }
  /** what the Director gave the driver of a score; with points per class only for the class of the car he named */
  function given(event: SF.RallyEvent, score: SF.RallyRoundScore, perClass: boolean): SF.RallyPointsRuling[] {
    return (event.points || []).flatMap(x => {
      const e = event.entries.find(y => y.entryId === x.entryId);
      if (!e || e.driverId !== score.driverId || (perClass && e.classId !== score.classId)) return [];
      return [{ id: x.id, label: x.reason, pts: x.pts, ...(event.waived?.includes(x.id) ? { removed: true } : {}) }];
    });
  }
  /** the Director takes such points off, or puts them back (hall.change takes this) */
  function waive(
    event: SF.RallyEvent,
    id: string,
    off: boolean,
    label: string,
    who: SF.RallyWho,
    reason: string
  ): { event: SF.RallyEvent; audit: SF.RallyEventAudit } | { error: string } {
    // prettier-ignore
    if (event.state === 'final') return { error: 'The result is final. Unlock the event first.' };
    if (!id.startsWith('plugin-points:') && !id.startsWith(GIVEN)) return { error: 'These are the points of the place.' };
    if (!reason.trim()) return { error: 'Give a reason.' };
    const was = event.waived || [];
    if (was.includes(id) === off) return { error: off ? 'These points are already taken off.' : 'These points already count.' };
    return {
      event: { ...event, waived: off ? [...was, id] : was.filter(x => x !== id) },
      audit: {
        ...who,
        action: id.startsWith(GIVEN) ? (off ? 'pointsOff' : 'pointsOn') : off ? 'pluginPointsOff' : 'pluginPointsOn',
        before: { label },
        after: { label },
        reason
      } as SF.RallyEventAudit
    };
  }

  const api = {
    SOURCE,
    RUN_VARS,
    POINT_VARS,
    OPS,
    descriptor,
    plan,
    snapshot,
    fix,
    value,
    isRuling,
    strip,
    apply,
    points,
    give,
    given,
    readPoints,
    GIVEN,
    waive
  };
  root.RallyRuling = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyRuling: typeof RallyRulingLib;
