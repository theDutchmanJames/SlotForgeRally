// Rally corrections (SlotForge Rally): what the desk and the Director change on a run. A correction is a record of its own on top of the raw crossings;
// nothing is ever overwritten. official() is the one result everything else reads: the counting attempt's timing with its corrections. Every correction
// gives an audit entry (who, when, before, after, why) and can be undone, which is again a correction. Pure: a run that is changed is a new object.
//
// - A correction belongs to the attempt that counted when it was made, so nothing of a voided attempt carries over to the re-run. A penalty with
//   wholeRun (late from service, late to the line) belongs to the run and stays whatever attempt counts.
// - A time over the max time that is typed or edited counts as max time.
// - Undo is refused while a later change builds on it: a removed penalty, a later change of the same thing (time, status, which attempt counts), or a
//   new attempt made after a void.
const RallyCorrectionsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof RallyUnitsLib = node ? require!('./units.js') : root.RallyUnits;
  const S: typeof RallyStageLib = node ? require!('./stage.js') : root.RallyStage;
  const R: typeof RallyRunLib = node ? require!('./run.js') : root.RallyRun;
  const Ruling: typeof RallyRulingLib = node ? require!('./ruling.js') : root.RallyRuling;
  type Run = SF.RallyRunRecord;
  type Correction = SF.RallyCorrection;
  type Cfg = SF.RallyStageCfg;
  const LOCKED = 'The result is final. Unlock the event first.';
  const NOT_COUNTING: SF.RallyAttemptEnd[] = ['jump', 'restarted', 'void', 'aborted'];
  const STATUSES = ['MT', 'DNF', 'DNS', 'EXC', 'ok'];
  const KINDS: Correction['kind'][] = ['accept', 'editTime', 'typeTime', 'penalty', 'bonus', 'removePenalty', 'setStatus', 'void', 'restore', 'recalculate']; // prettier-ignore
  const given = (s: unknown): s is string => typeof s === 'string' && !!s.trim();
  const isUs = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
  const clone = <T>(v: T): T => structuredClone(v);

  const runIdOf = (entryId: string, stage: number) => `${entryId}@${stage}`;
  const newRun = (entryId: string, stage: number): Run => ({
    runId: runIdOf(entryId, stage),
    entryId,
    stage,
    attempts: [],
    counting: null,
    corrections: [],
    accepted: false,
    status: null
  });

  // a correction counts unless it was undone (and that undo was not undone itself)
  function isActive(run: Run, c: Correction): boolean {
    const by = c.undoneBy ? run.corrections.find(x => x.id === c.undoneBy) : undefined;
    return !by || !isActive(run, by);
  }
  const active = (run: Run) => run.corrections.filter(c => c.kind !== 'undo' && isActive(run, c));

  // the attempt the Director put back, unless it was voided again after that (then it is as if nobody put it back)
  function restoreOf(run: Run): Correction | null {
    const now = active(run),
      i = now.map(c => c.kind).lastIndexOf('restore');
    return i < 0 || now.slice(i + 1).some(c => c.kind === 'void' && c.attempt === now[i].value) ? null : now[i];
  }
  // the attempt that counts: the last timed one that did not end in a jump, a restart, a void or an abort; or one the Director put back
  function countingOf(run: Run): SF.RallyAttempt | null {
    const good = run.attempts.filter(a => a.kind === 'timed' && !NOT_COUNTING.includes(a.end)),
      last = good[good.length - 1] || null,
      back = restoreOf(run);
    if (!back || (last && last.n > (back.attempts ?? 0))) return last;
    return run.attempts.find(a => a.n === back.value) || last;
  }

  // brings what the run says about itself in line with its corrections
  function refresh(run: Run, cfg: Cfg): Run {
    const now = active(run);
    for (const a of run.attempts) {
      const voided = now.some(c => c.kind === 'void' && c.attempt === a.n),
        redone = run.corrections.filter(c => c.kind === 'recalculate' && c.attempt === a.n && c.redone);
      const had = a.early,
        said = now.filter(c => c.kind === 'recalculate' && c.attempt === a.n && (c.value === 'lap' || c.value === 'start')).pop();
      if (said) a.early = said.value as 'lap' | 'start';
      else delete a.early;
      // (undone after the whole event was worked out again: what was kept with the correction is gone)
      if (had !== a.early && !redone.length && a.timing) {
        const again = redo({ ...a, end: a.was ?? a.end }, cfg);
        a.timing = again.timing;
        if (a.end === 'void') a.was = again.end;
        else if (a.end !== 'restarted') a.end = again.end;
      }
      if (redone.length) {
        const last = redone.filter(c => isActive(run, c)).pop(),
          use = last ? last.redone!.after : redone[0].redone!.before;
        a.timing = clone(use.timing);
        if (a.end === 'void') a.was = use.end;
        else a.end = use.end;
      }
      if (voided && a.end !== 'void') {
        a.was = a.end;
        a.end = 'void';
      } else if (!voided && a.end === 'void' && a.was) {
        a.end = a.was;
        delete a.was;
      }
    }
    // (a restarted attempt that is put back counts as its timing says, and can be voided like any other; without the restore it is a restarted one again)
    for (const a of run.attempts) {
      const puts = run.corrections.filter(c => c.kind === 'restore' && c.restarted && c.value === a.n);
      if (!puts.length) continue;
      const on = puts.filter(c => isActive(run, c)).pop();
      if (on && a.end === 'void') a.was = on.restarted;
      else a.end = on ? on.restarted! : 'restarted';
    }
    // (an attempt that is put back counts as it ended)
    const back = restoreOf(run),
      counts = countingOf(run);
    if (back && counts && counts.n === back.value && counts.end === 'void' && counts.was) {
      counts.end = counts.was;
      delete counts.was;
    }
    run.counting = counts ? counts.n : null;
    run.accepted =
      now.some(c => (c.kind === 'accept' || c.accepts) && c.attempt === (counts ? counts.n : 0)) ||
      (!counts && !!run.base && !hasTime(run));
    run.status = official(run, cfg).status;
    return run;
  }
  const hasTime = (run: Run) => active(run).some(c => c.attempt === 0 && (c.kind === 'typeTime' || c.kind === 'editTime'));

  // how much every counted part is, as the rulebook adds it up
  function add(cfg: Cfg, measured: number, parts: number[]): { stageUs: number; shownUs: number } {
    const t = cfg.timing,
      stageUs = parts.reduce((n, p) => n + p, measured);
    return { stageUs, shownUs: t.totals === 'stored' ? U.q(stageUs, t) : parts.reduce((n, p) => n + U.q(p, t), U.q(measured, t)) };
  }

  // The official result of a run: the timing of the counting attempt, then the corrections in the order they were made, then the effects of the game
  // systems (only `counted` ones add up). status null: there is no result yet.
  function official(run: Run, cfg: Cfg, effects: readonly SF.RallyEffect[] = []): SF.RallyOfficial {
    const rc = S.runCfg(cfg),
      a = countingOf(run),
      n = a ? a.n : 0,
      timing = a ? a.timing || R.derive(a, cfg) : null,
      ended = !!a && a.end !== 'open';
    let status: SF.RallyStatus | null = null,
      measured: number | null = null,
      reason: string | undefined,
      M = false,
      typed: true | undefined,
      edited = false;
    if (a && ended && timing) {
      if (timing.end === 'finished') {
        status = 'ok';
        measured = timing.measuredUs!;
        M = timing.manual;
      } else if (timing.end !== 'open') {
        status = timing.end === 'dnf' ? 'DNF' : 'MT';
        reason = a.cut?.why ?? 'maxTime';
      }
    } else if (!a && run.base) {
      status = run.base.status;
      reason = run.base.reason;
    }
    const penalties: SF.RallyPenaltyLine[] = (a?.penalties || []).map(p => ({ ...p })),
      waived: string[] = []; // (lines of a rule plugin: they come on later, ruling.ts)
    for (const c of active(run)) {
      if (c.attempt !== null && c.attempt !== n) continue;
      if (c.kind === 'editTime' || c.kind === 'typeTime') {
        measured = (c.value as { us: number }).us;
        status = 'ok';
        reason = undefined;
        if (c.kind === 'typeTime') M = typed = true;
        else edited = true;
      } else if (c.kind === 'penalty' || c.kind === 'bonus') {
        const v = c.value as { us: number; label: string; source?: string };
        penalties.push({
          id: c.id,
          label: v.label,
          us: v.us,
          source: v.source || (c.kind === 'bonus' ? 'bonus' : 'director'),
          reason: c.reason
        });
      } else if (c.kind === 'removePenalty') {
        const p = penalties.find(x => x.id === c.value);
        if (p) p.removed = true;
        else if (Ruling.isRuling(c.value, run.runId)) waived.push(c.value);
      } else if (c.kind === 'setStatus') {
        const s = c.value as SF.RallyStatus;
        // (back to ok needs a time: the one typed, or the one the sensors gave)
        if (s === 'ok') {
          if (measured === null && timing?.end === 'finished') measured = timing.measuredUs!;
          if (measured === null) continue;
        }
        status = s;
        reason = s === 'ok' ? undefined : c.reason;
      } else if (c.kind === 'restore') edited = true;
    }
    if (status === 'ok' && measured! > rc.maxUs) {
      status = 'MT';
      reason = 'maxTime';
    }
    if (status === 'MT') measured = rc.maxUs;
    else if (status !== 'ok' && status !== 'EXC') measured = null;
    const counts = status === 'ok' || status === 'MT',
      used = effects.filter(e => e.counted),
      sum = counts ? add(cfg, measured!, [...penalties.filter(p => !p.removed).map(p => p.us), ...used.map(e => e.us)]) : null;
    return {
      runId: run.runId,
      entryId: run.entryId,
      stage: run.stage,
      status,
      measuredUs: measured,
      stageUs: sum ? sum.stageUs : null,
      shownUs: sum ? sum.shownUs : null,
      penalties,
      effects: [...effects],
      marks: {
        M: M && status === 'ok',
        R: !!a && active(run).some(c => c.kind === 'void' && c.attempt !== null && c.attempt < a.n),
        edited,
        effects: counts && used.length > 0,
        ...(typed && status === 'ok' ? { typed } : {})
      },
      accepted: run.accepted,
      ...(reason ? { reason } : {}),
      ...(waived.length ? { waived } : {}),
      ...(timing && counts ? partsOf(timing, cfg) : {}),
      notes: a ? a.notes : [],
      flags: timing && status === 'ok' ? timing.flags : [],
      ...(wallOf(run, a) !== undefined ? { wall: wallOf(run, a) } : {}),
      ...(a?.sim || run.sim ? { sim: true } : {}),
      attempt: a ? a.n : null
    };
  }
  // when the result came: the end of the attempt, or the time card
  function wallOf(run: Run, a: SF.RallyAttempt | null): number | undefined {
    if (a) return a.endWall;
    const typed = active(run)
      .filter(c => c.attempt === 0 && c.kind !== 'accept')
      .pop();
    return typed ? typed.wall : run.base?.wall;
  }
  // the splits (by index, over all laps) and lap lines as the standings read them; a crossover gives its half-laps with the lane they were driven on
  function partsOf(t: SF.RallyTiming, cfg: Cfg): Pick<SF.RallyResult, 'splits' | 'laps'> {
    const rc = S.runCfg(cfg),
      out: Pick<SF.RallyResult, 'splits' | 'laps'> = {};
    if (rc.kind === 'crossover') out.laps = t.halves.map(h => ({ cumUs: h.cumUs, lane: h.on }));
    else {
      if (rc.splitsUsed && rc.splits)
        out.splits = Array.from({ length: rc.laps * rc.splits }, (_, i) => {
          const s = t.splits.find(x => x.lap === Math.floor(i / rc.splits) + 1 && x.k === (i % rc.splits) + 1);
          return s ? s.cumUs : null;
        });
      if (rc.kind === 'loop') out.laps = t.laps.map(l => ({ cumUs: l.cumUs }));
    }
    return out;
  }

  // the parts of a result an audit line shows
  function small(run: Run, cfg: Cfg): Record<string, unknown> {
    const o = official(run, cfg),
      show = { dp: cfg.timing.dp, display: cfg.timing.display };
    return {
      status: o.status,
      stageShown: o.shownUs === null ? null : U.fmtStage(o.shownUs, show),
      penalties: o.penalties.map(p => `${U.fmtGap(p.us, show)} ${p.label}${p.removed ? ' (removed)' : ''}`),
      manual: o.marks.M,
      attempt: o.attempt,
      accepted: o.accepted,
      ...(o.waived ? { waived: active(run).filter(c => c.kind === 'removePenalty' && o.waived!.includes(c.value as string)).map(c => c.label || '') } : {}) // prettier-ignore
    };
  }
  // only what changed
  function changeOf(before: Record<string, unknown>, after: Record<string, unknown>) {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter(
        k => JSON.stringify(before[k]) !== JSON.stringify(after[k])
      ),
      take = (o: Record<string, unknown>) => Object.fromEntries(keys.map(k => [k, o[k]]));
    return { before: take(before), after: take(after) };
  }

  // the timing of an attempt worked out again from its raw crossings with the settings of now
  function redo(a: SF.RallyAttempt, cfg: Cfg): { timing: SF.RallyTiming; end: SF.RallyAttemptEnd } {
    const timing = R.derive(a, cfg),
      had = a.timing?.end ?? 'open';
    // (an attempt without a finish of its own, such as one with a typed time, stays as it ended)
    const end = timing.end === 'open' && had === 'open' ? a.end : timing.end;
    return { timing, end };
  }

  // What the rulebook says to do with a run: its rule for a wrong configuration, or one of its own penalties and bonuses (by its name). The Director still
  // gives the reason. The seconds are the ones of the rulebook of now, never what a page or a phone sends.
  const WRONG = 'Wrong configuration';
  function byRule(cfg: Pick<SF.RallyCfg, 'penalties'>, rule: string, reason: string): SF.RallyCorrectionInput | { error: string } {
    const p = cfg.penalties;
    if (rule !== 'wrongConfig') {
      const own = p.own.find(x => 'own:' + x.label === rule);
      if (!own) return { error: 'The rulebook does not have this penalty any more.' };
      if (!own.sec) return { error: `The rulebook gives 0 seconds for "${own.label}".` };
      return { kind: own.sec < 0 ? 'bonus' : 'penalty', value: { sec: Math.abs(own.sec), label: own.label, source: 'own' }, reason };
    }
    if (p.wrongConfig === 'exclusion') return { kind: 'setStatus', value: 'EXC', reason };
    if (p.wrongConfig === 'maxTime') return { kind: 'setStatus', value: 'MT', reason };
    if (!p.wrongConfigSec) return { error: 'The rulebook gives 0 seconds for a wrong configuration.' };
    return { kind: 'penalty', value: { sec: p.wrongConfigSec, label: WRONG, source: 'wrongConfig' }, reason };
  }
  /** the rules that byRule knows in this rulebook, in words with what they cost */
  function rules(cfg: Pick<SF.RallyCfg, 'penalties'>): SF.RallyDeskRule[] {
    const p = cfg.penalties,
      sec = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)} s`;
    return [
      {
        id: 'wrongConfig',
        text: `${WRONG} · ${{ seconds: sec(p.wrongConfigSec), maxTime: 'max time', exclusion: 'exclusion' }[p.wrongConfig]}`
      },
      ...p.own.map(x => ({ id: 'own:' + x.label, text: `${x.label} ${sec(x.sec)}` }))
    ];
  }

  type Env = { cfg: Cfg; locked?: boolean };
  type Done = { run: Run; correction: Correction; audit: SF.RallyAuditLine };
  // One correction. value: µs for editTime ({ us }), typeTime ({ us, from }), penalty and bonus ({ us or sec, label }), the penalty's id, a status, or an
  // attempt number; a plain number of µs is taken too. recalculate: 'lap' or 'start' says what the crossing after an early departure, or a late first one, was.
  function apply(old: Run, c: SF.RallyCorrectionInput, ctx: SF.RallyWho, env: Env): Done | { error: string } {
    if (env.locked) return { error: LOCKED };
    if (!KINDS.includes(c.kind)) return { error: 'This correction is not known.' };
    if (c.kind !== 'accept' && c.kind !== 'recalculate' && !given(c.reason)) return { error: 'Give a reason.' };
    const cfg = env.cfg,
      a = countingOf(old),
      o = official(old, cfg);
    let value: unknown = c.value ?? null;
    let attempt: number | null = a ? a.n : 0;
    const extra: Partial<Correction> = {};
    const v = (typeof c.value === 'object' && c.value ? c.value : { us: c.value }) as Record<string, unknown>;
    switch (c.kind) {
      case 'accept':
        if (o.status === null) return { error: 'This run has no result yet.' };
        if (old.accepted) return { error: 'This run is already accepted.' };
        break;
      case 'editTime':
      case 'typeTime':
        if (!isUs(v.us) || v.us <= 0) return { error: 'Give a time.' };
        if (c.kind === 'editTime' && o.status === null) return { error: 'This run has no time to edit yet.' };
        value = { us: v.us, ...(c.kind === 'typeTime' ? { from: given(v.from) ? v.from : 'stopwatch' } : {}) };
        break;
      case 'penalty':
      case 'bonus': {
        const us = isUs(v.us) ? v.us : typeof v.sec === 'number' && Number.isFinite(v.sec) ? U.fromSec(v.sec) : 0;
        if (!us) return { error: 'Give the seconds.' };
        value = { us: c.kind === 'bonus' ? -Math.abs(us) : Math.abs(us), label: given(v.label) ? v.label : c.kind === 'bonus' ? 'Bonus' : 'Penalty', ...(given(v.source) ? { source: v.source } : {}) }; // prettier-ignore
        if (c.wholeRun || !a) attempt = null;
        break;
      }
      case 'removePenalty': {
        if (Ruling.isRuling(c.value, old.runId)) {
          if (o.waived?.includes(c.value)) return { error: 'This penalty is already removed.' };
          if (given(c.label)) extra.label = c.label;
          break;
        }
        const p = o.penalties.find(x => x.id === c.value);
        if (!p) return { error: 'This run has no such penalty.' };
        if (p.removed) return { error: 'This penalty is already removed.' };
        const own = old.corrections.find(x => x.id === c.value);
        if (own) attempt = own.attempt;
        break;
      }
      case 'setStatus':
        if (!STATUSES.includes(c.value as string)) return { error: 'This status is not known.' };
        if (c.value === 'ok') {
          // (the measured time of a max time is the max time itself: that is no time of the car)
          const typed = active(old).filter(x => (x.kind === 'editTime' || x.kind === 'typeTime') && x.attempt === attempt).pop(), // prettier-ignore
            us = typed ? (typed.value as { us: number }).us : a?.timing?.end === 'finished' ? a.timing.measuredUs : null;
          if (us === null || us === undefined) return { error: 'This run has no time: type one.' };
          if (us > S.runCfg(cfg).maxUs) return { error: 'Its time is over the max time, so it stays max time.' };
        }
        break;
      case 'void':
        if (!a) return { error: 'This run has no attempt to void.' };
        break;
      case 'restore': {
        const back = old.attempts.find(x => x.n === c.value);
        if (!back || back.kind !== 'timed') return { error: 'There is no such attempt.' };
        if (a && a.n === back.n) return { error: 'This attempt already counts.' };
        if (['open', 'jump', 'aborted'].includes(back.was ?? back.end)) return { error: 'This attempt has no result.' };
        const ended = back.timing || R.derive(back, cfg);
        if (ended.end === 'open') return { error: 'This attempt has no result.' };
        if (back.end === 'restarted') extra.restarted = ended.end;
        attempt = back.n;
        extra.attempts = Math.max(0, ...old.attempts.map(x => x.n));
        break;
      }
      case 'recalculate': {
        if (!a) return { error: 'This run has no attempt to work out again.' };
        value = c.value === 'lap' || c.value === 'start' ? c.value : null;
        const before = { timing: clone(a.timing || R.derive(a, cfg)), end: a.end },
          after = redo(value ? { ...a, early: value as 'lap' | 'start' } : a, cfg);
        if (value) {
          if (!given(c.reason)) return { error: 'Give a reason.' };
          // (after a departure before the green the crossing after it is in question, else a late first one)
          const late =
            a.early || a.startWas || before.timing.flags.some(f => f === 'lateStart' || f === 'lapAfterEarly' || f === 'againAfterEarly');
          if ((!late && after.timing.flags.includes('startAfterEarly') !== (value === 'start')) || JSON.stringify(before.timing) === JSON.stringify(after.timing)) return { error: 'That is how it counts already.' }; // prettier-ignore
          if (after.timing.end === 'open') return { error: `With that crossing as ${value === 'start' ? 'the start' : 'a lap'} the run has no finish: type its time, or let the car run again.` }; // prettier-ignore
        }
        extra.redone = { before, after };
        break;
      }
    }
    const run = clone(old),
      correction: Correction = {
        id: `${run.runId}#${run.corrections.length + 1}`,
        kind: c.kind,
        value,
        reason: c.reason || '',
        by: ctx.by,
        wall: ctx.wall,
        attempt,
        ...(c.accepts ? { accepts: true as const } : {}),
        ...(c.together ? { together: c.together } : {}),
        ...extra
      };
    run.corrections.push(correction);
    refresh(run, cfg);
    return { run, correction, audit: line(old, run, correction, ctx, cfg, c.kind) };
  }
  const line = (old: Run, run: Run, c: Correction, ctx: SF.RallyWho, cfg: Cfg, action: string): SF.RallyAuditLine => ({
    wall: ctx.wall,
    by: ctx.by,
    action,
    entryId: run.entryId,
    stage: run.stage,
    runId: run.runId,
    ...changeOf(small(old, cfg), small(run, cfg)),
    reason: c.reason,
    correctionId: c.id
  });

  const SAME: Partial<Record<Correction['kind'], string>> = {
    editTime: 'time',
    typeTime: 'time',
    setStatus: 'status',
    void: 'attempt',
    restore: 'attempt',
    recalculate: 'timing'
  };
  // what stands in the way of undoing a correction (null: nothing)
  function dependsOn(run: Run, c: Correction): string | null {
    const later = run.corrections.slice(run.corrections.indexOf(c) + 1).filter(x => x.kind !== 'undo' && isActive(run, x));
    if (later.some(x => x.kind === 'removePenalty' && x.value === c.id)) return 'This penalty was removed later: undo that first.';
    const same = SAME[c.kind];
    if (same && later.some(x => SAME[x.kind] === same && (same === 'attempt' || x.attempt === c.attempt)))
      return 'A later change builds on this one: undo that first.';
    // (voided after it was put back: without the void it counts again as it did then, also before a newer attempt)
    const back = c.kind === 'void' ? restoreOf({ ...run, corrections: run.corrections.filter(x => x !== c && x.kind !== 'undo') }) : null;
    if (back?.value === c.attempt && !run.attempts.some(a => a.kind === 'timed' && a.n > back!.attempts! && !NOT_COUNTING.includes(a.end)))
      return null;
    if (c.kind === 'void' && run.attempts.some(a => a.kind === 'timed' && a.n > c.attempt! && !NOT_COUNTING.includes(a.end)))
      return 'The re-run already counts: void it first, or make the old attempt count again.';
    return null;
  }
  // undoes a correction (or an earlier undo): a new correction says so, nothing is taken away
  function undo(old: Run, correctionId: string, ctx: SF.RallyWho, env: Env, reason = ''): Done | { error: string } {
    if (env.locked) return { error: LOCKED };
    const run = clone(old),
      c = run.corrections.find(x => x.id === correctionId);
    if (!c) return { error: 'There is no such change.' };
    if (c.undoneBy) return { error: 'This change is already undone.' };
    const first = c.kind === 'undo' ? origin(run, c) : c,
      why = dependsOn(run, first);
    if (why) return { error: why };
    const correction: Correction = {
      id: `${run.runId}#${run.corrections.length + 1}`,
      kind: 'undo',
      value: c.id,
      reason,
      by: ctx.by,
      wall: ctx.wall,
      attempt: c.attempt,
      undoes: c.id,
      ...(c.together ? { together: c.together } : {})
    };
    c.undoneBy = correction.id;
    run.corrections.push(correction);
    refresh(run, env.cfg);
    return { run, correction, audit: line(old, run, correction, ctx, env.cfg, 'undo') };
  }
  // the same for one decision that changed several runs (`together`): all of them, or (with an error) none. The run that was asked for comes first
  function undoAll(
    runs: readonly Run[],
    runId: string,
    correctionId: string,
    ctx: SF.RallyWho,
    envOf: (stage: number) => Env,
    reason = ''
  ): Done[] | { error: string } {
    const asked = runs.find(r => r.runId === runId),
      c = asked?.corrections.find(x => x.id === correctionId);
    if (!asked || !c) return { error: 'There is no such change.' };
    const all: [Run, string][] = [[asked, correctionId]];
    if (c.together)
      for (const r of runs)
        for (const x of r.corrections)
          if (r !== asked && x.together === c.together && x.kind === c.kind && !x.undoneBy) all.push([r, x.id]);
    const done: Done[] = [];
    for (const [r, id] of all) {
      const d = undo(r, id, ctx, envOf(r.stage), reason);
      if ('error' in d) return { error: all.length > 1 ? `Stage ${r.stage}: ${d.error}` : d.error };
      done.push(d);
    }
    return done;
  }
  function origin(run: Run, c: Correction): Correction {
    const o = run.corrections.find(x => x.id === c.undoes);
    return !o ? c : o.kind === 'undo' ? origin(run, o) : o;
  }

  // Works every run out again from its raw crossings with other settings. Nothing is saved: the changes are listed with their before and after.
  function recalculateEvent(
    runs: readonly Run[],
    cfgOf: (stage: number) => Cfg,
    more: { effectsOf?: (run: Run) => readonly SF.RallyEffect[]; beforeOf?: (run: Run) => SF.RallyOfficial } = {}
  ): { runs: Run[]; changes: { runId: string; before: SF.RallyOfficial; after: SF.RallyOfficial }[] } {
    const changes: { runId: string; before: SF.RallyOfficial; after: SF.RallyOfficial }[] = [];
    const out = runs.map(old => {
      const cfg = cfgOf(old.stage),
        run = clone(old);
      for (const a of run.attempts) {
        if (a.kind !== 'timed' || a.end === 'open' || a.end === 'jump' || a.end === 'aborted') continue;
        const now = redo({ ...a, end: a.was ?? a.end }, cfg);
        a.timing = now.timing;
        if (a.end === 'void') a.was = now.end;
        else if (a.end !== 'restarted') a.end = now.end;
      }
      // (what an earlier recalculation found is replaced by this one)
      run.corrections = run.corrections.map(c => (c.redone ? { ...c, redone: undefined } : c));
      refresh(run, cfg);
      const before = more.beforeOf ? more.beforeOf(old) : official(old, cfg),
        after = official(run, cfg, more.effectsOf ? more.effectsOf(run) : []);
      if (before.status !== after.status || before.stageUs !== after.stageUs || before.measuredUs !== after.measuredUs) changes.push({ runId: run.runId, before, after }); // prettier-ignore
      return run;
    });
    return { runs: out, changes };
  }

  const api = {
    KINDS,
    LOCKED,
    runIdOf,
    newRun,
    active,
    countingOf,
    refresh,
    official,
    small,
    WRONG,
    byRule,
    rules,
    apply,
    undo,
    undoAll,
    recalculateEvent
  };
  root.RallyCorrections = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyCorrections: typeof RallyCorrectionsLib;
