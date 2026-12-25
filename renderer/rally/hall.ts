// Rally hall (SlotForge Rally): one per event. It owns the event, the run records and the audit trail, has a desk for every stage, sends each crossing
// to its own desk, fires every timer in the order of time, and says who may be called where. Everything goes in with its time and comes out as commands
// per stage and notices; standings, the matrix and the championship are pure functions over hall.runs() (RallyStandings.*(hall.event(), hall.runs(),
// hall.cfg())). snapshot() is plain data; a restored hall goes on as if nothing happened, as long as the app clock goes on too.
//
// Choices where ENGINE-SPEC.md is silent:
// - A crossover stage with crossoverMode 'parallel' has two desks, one per lane; commands and crossings for it name the lane.
// - The Director can override: the rotation (another group is due), and a failed scrutineering (with a reason). A car that is not checked in, is on
//   another stage, or has already run cannot be overridden.
// - A car that waits for a re-run (Void) is not on the stage, so a shared car may be used elsewhere until it is called again.
// - A stage that was missed (late entry) may be run later with the Director's override; the result takes the place of the missed one.
// - The free rotation keeps a stage for the group that is running there until its cars are done.
const RallyHallLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof RallyUnitsLib = node ? require!('./units.js') : root.RallyUnits;
  const S: typeof RallyStageLib = node ? require!('./stage.js') : root.RallyStage;
  const Rules: typeof RallyRulebookLib = node ? require!('./rulebook.js') : root.RallyRulebook;
  const D: typeof RallyDeskLib = node ? require!('./desk.js') : root.RallyDesk;
  const K: typeof RallyCorrectionsLib = node ? require!('./corrections.js') : root.RallyCorrections;
  const R: typeof RallyRunLib = node ? require!('./run.js') : root.RallyRun;
  const Ev: typeof RallyEventLib = node ? require!('./event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('./rotation.js') : root.RallyRotation;
  const St: typeof RallyStandingsLib = node ? require!('./standings.js') : root.RallyStandings;
  const Rng: typeof RallyRngLib = node ? require!('./rng.js') : root.RallyRng;
  type Ctx = SF.RallyCtx;
  type Output = SF.RallyDeskOutput;
  type Desk = ReturnType<typeof D.create>;
  const VERSION = 1;
  // a car is on the stage, or about to be: its settings stay as they are
  const ON_IT: SF.RallyDeskState[] = ['Practice', 'Ready', 'Countdown', 'JumpStart', 'Running'];
  // what a final (locked) event still allows on a desk
  const WHEN_FINAL: SF.RallyCommandName[] = ['close', 'reopen'];

  const empty = (error?: string): Output => ({ out: [], notices: [], changed: { stages: [], runs: [] }, ...(error ? { error } : {}) });
  function join(to: Output, r: Output): Output {
    to.out.push(...r.out);
    to.notices.push(...r.notices);
    to.changed.stages = [...new Set([...to.changed.stages, ...r.changed.stages])];
    to.changed.runs = [...new Set([...to.changed.runs, ...r.changed.runs])];
    if (r.error) to.error = r.error;
    return to;
  }

  function create(opts: {
    event: Partial<SF.RallyEvent>;
    rulebook?: unknown;
    /** the stages, when the event has none of its own */
    stages?: readonly (Partial<SF.RallyStage> | Record<string, unknown>)[];
    runs?: readonly SF.RallyRunRecord[];
    nowUs: number;
    /** the wall clock now (epoch ms); without it the hall learns it from the first command */
    wall?: number;
    /** 'practice': no groups and no rotation, results for the history only; 'test': nothing is kept */
    context?: 'event' | 'practice' | 'test';
    state?: SF.RallyHallSnapshot;
  }) {
    const context = opts.context || opts.state?.context || 'event';
    let event = Ev.create({ ...opts.event, stages: (opts.stages || opts.event.stages || []) as SF.RallyEventStage[] });
    let rulebook: unknown = opts.rulebook ?? null,
      cfg = eventCfg();
    const runs = new Map<string, SF.RallyRunRecord>((opts.runs || []).map(r => [r.runId, structuredClone(r)])),
      audits: SF.RallyAuditEntry[] = structuredClone(opts.state?.audit || []);
    let seq = opts.state?.seq ?? 0,
      nowUs = opts.nowUs,
      wallAt0 = opts.state?.wallAt0 ?? (opts.wall === undefined ? 0 : opts.wall - opts.nowUs / 1000);
    // is the time of day known? (wallAt0 itself can be 0: an app clock that counts from 1970)
    let walled = opts.state ? opts.state.wallAt0 !== 0 : opts.wall !== undefined;
    const firstCall: Record<string, number> = { ...opts.state?.firstCall }, // the first call of a group on a stage in a slot
      toldLate = new Set<string>(opts.state?.toldLate || []),
      freeGroup: Record<number, string> = { ...opts.state?.freeGroup },
      realRun = new Set<string>(opts.state?.realRun || []);
    let version = 0,
      checkedVersion = -1,
      lateAt = 0;

    function eventCfg(): SF.RallyCfg {
      const c = Rules.resolve(rulebook, event.overrides).cfg;
      return context === 'event' ? c : { ...c, groups: { ...c.groups, mode: 'none' } };
    }
    const stageCfgs = new Map<number, SF.RallyStageCfg>();
    function cfgOf(stage: number): SF.RallyStageCfg {
      let c = stageCfgs.get(stage);
      if (!c)
        stageCfgs.set(
          stage,
          (c = S.cfgFor(
            event.stages.find(s => s.stage === stage)!,
            rulebook,
            event.overrides
          ))
        );
      return c;
    }
    const wallAt = (us: number) => Math.round(wallAt0 + us / 1000);
    const entry = (id: string | null) => (id ? Ev.entryOf(event, id) : null);
    const carName = (e: SF.RallyEntry) => `Car ${e.no}`;

    // ---- results ----
    let known: { version: number; list: SF.RallyResult[] } | null = null;
    function results(): SF.RallyResult[] {
      if (known?.version !== version) {
        // (a car the Director sent ahead of its group does not move the group on: Rot.stagesLeft)
        const ahead = new Set(audits.filter(a => a.action === 'override').map(a => a.runId));
        const list = St.results(event, [...runs.values()], cfg);
        known = { version, list: ahead.size ? list.map(r => (ahead.has(r.runId) ? { ...r, ahead: true as const } : r)) : list };
      }
      return known.list;
    }
    const resultOf = (runId: string) => results().find(r => r.runId === runId) || null;
    const has = (runId: string) => {
      const r = resultOf(runId);
      return !!r && Rot.hasResult(r);
    };
    // (a run without a result, before and now, changes nothing in the results: the crossings of a running car need no new standings)
    const hadResult = new Set<string>();
    function put(run: SF.RallyRunRecord) {
      runs.set(run.runId, run);
      if (run.status !== null || hadResult.has(run.runId)) version++;
      if (run.status !== null) hadResult.add(run.runId);
      else hadResult.delete(run.runId);
    }
    function allNew() {
      hadResult.clear();
      for (const r of runs.values()) if (r.status !== null) hadResult.add(r.runId);
      version++;
    }
    function setEvent(e: SF.RallyEvent) {
      if (e === event) return;
      event = e;
      version++;
    }
    function log(line: SF.RallyAuditLine): SF.RallyAuditEntry {
      const a: SF.RallyAuditEntry = { ...line, id: 'a' + ++seq };
      audits.push(a);
      return a;
    }

    // ---- the desks ----
    const host: SF.RallyDeskHost = {
      run(entryId, stage) {
        const id = K.runIdOf(entryId, stage);
        let r = runs.get(id);
        if (!r) {
          r = { ...K.newRun(entryId, stage), ...(event.simulated ? { sim: true as const } : {}) };
          runs.set(id, r);
        }
        return r;
      },
      put,
      audit: log,
      draw: (stage, subject) => Rng.draw(event.seed, 'lights', stage, subject),
      mayCall,
      called(stage, entryId, ctx) {
        if (event.state !== 'running') {
          const s = Ev.start(event, ctx);
          if (!('error' in s)) {
            setEvent(s.event);
            log(s.audit);
          }
        }
        // (what waits for the car's next run: late out of parc fermé, late from service)
        const p = Ev.takePending(event, entryId);
        setEvent(p.event);
        for (const x of p.penalties) {
          const c = K.apply(host.run(entryId, stage), { kind: 'penalty', value: { sec: x.sec, label: x.label, source: x.source }, reason: x.label, wholeRun: true }, { wall: ctx.wall, by: 'System' }, { cfg: cfgOf(stage) }); // prettier-ignore
          if ('error' in c) continue;
          put(c.run);
          log(c.audit);
        }
        const g = entry(entryId)?.groupId;
        if (g) {
          const key = `${stage}|${g}`;
          if (firstCall[key] === undefined) firstCall[key] = ctx.wall;
          freeGroup[stage] = g;
        }
      },
      next: stage => (twinOf(stage) ? null : (waitingFor(stage)[0] ?? null)),
      skip(stage, entryId) {
        const o = turn(stage),
          list = planned(stage),
          out = gone();
        const done = list.filter(id => out.has(id) || has(K.runIdOf(id, stage)));
        setEvent({ ...event, runOrders: { ...event.runOrders, [Rot.orderKey(stage, o.slot)]: Rot.skipCar(list, entryId, done) } });
      },
      missing: stage => (context === 'event' ? Ev.openRuns(event, results()).filter(x => x.stage === stage).map(x => x.entryId) : []), // prettier-ignore
      bestLap(stage) {
        const all = [...runs.values()].filter(r => r.stage === stage).flatMap(r => (K.countingOf(r)?.timing?.laps || []).map(l => l.us)); // prettier-ignore
        return all.reduce<number | null>((m, us) => (us !== null && (m === null || us < m) ? us : m), null);
      },
      placing(o) {
        const all = St.stageResults(event, results(), cfg, o.stage),
          row = all.find(r => r.entryId === o.entryId);
        if (!row || row.pos === null) return null;
        const rest = all.filter(r => r.entryId !== o.entryId && r.us !== null && r.pos !== null),
          best = (among: typeof all) => St.isBest(row, among, cfg);
        return {
          us: row.us!,
          pos: row.pos,
          classPos: row.classPos ?? row.pos,
          gapUs: rest.length ? row.us! - Math.min(...rest.map(r => r.us!)) : null,
          best: best(all) ? 'stage' : best(all.filter(r => r.classId === row.classId)) ? 'class' : null
        };
      }
    };
    // the cars that were excluded: no stage waits for them any more (practice and the stage test have no rally to be out of)
    const NOBODY = new Set<string>();
    const gone = () => (context === 'event' ? Rot.excluded(results()) : NOBODY);
    // a car on a stage now (a car that waits for its re-run is not)
    const onDesk = (d: Desk) => !!d.data.entryId && !['Idle', 'Void', 'Closed'].includes(d.data.state);
    const canGo = (id: string, stage: number) =>
      entry(id)?.checkIn === 'in' && !gone().has(id) && !has(K.runIdOf(id, stage)) && !desks.some(d => d.data.entryId === id);

    // The cars that a stage still waits for, in their order. One whose driver or whose car is on another stage now (he has a car in two groups) comes after
    // the others, so that no stage stands still for him.
    function waitingFor(stage: number): string[] {
      const list = order(stage).filter(id => canGo(id, stage)),
        away = (id: string) =>
          desks.some(d => {
            const o = d.stage.stage !== stage && onDesk(d) ? entry(d.data.entryId) : null;
            return !!o && (o.driverId === entry(id)!.driverId || o.carId === entry(id)!.carId);
          });
      return [...list.filter(id => !away(id)), ...list.filter(away)];
    }
    // the cars that no stage calls any more though they still have to run there (a car on a stage now is not one of them)
    const leftBehind = () =>
      context === 'event' && event.state === 'running'
        ? Rot.leftBehind(event, results()).filter(
            x => !desks.some(d => onDesk(d) && d.data.entryId === x.entryId && d.stage.stage === x.stage)
          )
        : [];
    const toldLeft = new Set<string>(opts.state?.toldLeft || []);

    // which group's turn it is on a stage, and in which slot of the plan it belongs
    function turn(stage: number): { group: string | null; slot: number } {
      const mode = cfg.groups.mode,
        slot = event.slot || 1;
      if (mode === 'none') return { group: '*', slot: stage };
      if (mode === 'free') return { group: freeGroup[stage] ?? null, slot };
      const o = Rot.occupancy(event, slot, results()).find(x => x.stage === stage);
      return { group: o?.group ?? null, slot: o?.fromSlot ?? slot };
    }
    let ranks: { version: number; ids: string[] } | null = null;
    // the order of the standings, only worked out when the run order needs it
    function ranking(): string[] | undefined {
      if (cfg.groups.runOrder !== 'reverseStandings') return undefined;
      if (ranks?.version !== version) ranks = { version, ids: St.standings(event, results(), cfg).rows.filter(r => r.pos !== null).map(r => r.entryId) }; // prettier-ignore
      return ranks.ids;
    }
    function planned(stage: number): string[] {
      const t = turn(stage);
      return t.group ? Rot.orderOf(event, t.group, stage, t.slot, cfg, ranking()) : [];
    }
    // the cars of the group whose turn it is, in their order (also the ones that have run; an excluded car only when it has)
    function order(stage: number): string[] {
      const out = gone();
      return planned(stage).filter(id => !out.has(id) || has(K.runIdOf(id, stage)));
    }

    function mayCall(
      stage: number,
      entryId: string,
      how: { override?: boolean; reason?: string; rerun?: boolean },
      ctx: Ctx
    ): { ok: true; warnings: string[] } | { error: string } {
      const e = entry(entryId),
        director = how.override === true && ctx.by === 'Director';
      if (!e) return { error: 'This entry is not in the event.' };
      const other = desks.find(d => d.stage.stage !== stage && onDesk(d) && entry(d.data.entryId)?.carId === e.carId);
      if (other) {
        const o = entry(other.data.entryId)!;
        return {
          error:
            o.entryId === entryId
              ? `${carName(e)} is on stage ${other.stage.stage} now.`
              : `The car is on stage ${other.stage.stage} now, as car ${o.no}.`
        };
      }
      const run = runs.get(K.runIdOf(entryId, stage)),
        rerun = how.rerun === true || !!run?.attempts.some(a => a.end === 'void');
      // (heavy damage: the game systems gave this stage a result without a run)
      if (resultOf(K.runIdOf(entryId, stage))?.made) return { error: `${carName(e)} is out of this stage with heavy damage.` };
      // (a desk that waits for the re-run may call it, also when an older attempt of this car counts until then)
      if (!how.rerun && has(K.runIdOf(entryId, stage)) && !(run?.base && run.counting === null))
        return { error: `${carName(e)} has already run this stage: give a re-run first.` };
      if (context !== 'event') return { ok: true, warnings: [] };
      if (gone().has(entryId)) return { error: `${carName(e)} is excluded from the rally.` };

      let may = Ev.mayCall(event, entryId, cfg);
      const letIn = 'error' in may && director && e.checkIn === 'in' && cfg.control.scrutineering && Ev.scrutState(e) === 'failed';
      let started: { event: SF.RallyEvent; audit: SF.RallyEventAudit } | null = null;
      if (letIn) {
        const l = Ev.letStart(event, entryId, ctx, how.reason || '');
        if ('error' in l) return l;
        started = l;
        may = Ev.mayCall(l.event, entryId, cfg);
      }
      if ('error' in may) return may;
      const turnOk = rerun ? { ok: true as const } : Rot.mayRun(event, e.groupId, stage, event.slot || 1, results(), cfg);
      if ('error' in turnOk && !director) return turnOk;
      if (started) {
        setEvent(started.event);
        log(started.audit);
      }
      if ('error' in turnOk) log({ wall: ctx.wall, by: ctx.by, action: 'override', entryId, stage, runId: K.runIdOf(entryId, stage), before: null, after: { called: true }, reason: how.reason || turnOk.error }); // prettier-ignore
      return { ok: true, warnings: [...may.warnings, ...('error' in turnOk ? [turnOk.error] : [])] };
    }

    const saved = (stage: number, lane?: number) => opts.state?.desks.find(d => d.stage === stage && d.lane === lane);
    const desks: Desk[] = event.stages.flatMap(raw => {
      const c = cfgOf(raw.stage),
        lanes: (SF.RallyLane | undefined)[] = c.stage.type === 'crossover' && c.stage.crossoverMode === 'parallel' ? [1, 2] : [undefined];
      return lanes.map(lane =>
        D.create({ stage: c.stage, cfg: c, host, context, ...(lane ? { lane } : {}), data: saved(raw.stage, lane) })
      );
    });
    const deskOf = (stage: number, lane?: number) =>
      desks.find(d => d.stage.stage === stage && (d.data.lane === undefined || d.data.lane === lane));
    const NO_STAGE = (stage: unknown) => `There is no stage ${stage} in this event.`;
    const noDesk = (stage: number) => (desks.some(d => d.stage.stage === stage) ? `Which lane of stage ${stage}?` : NO_STAGE(stage));

    // ---- after every change ----
    function see(us: number, wall?: number) {
      if (us > nowUs) nowUs = us;
      if (wall !== undefined) {
        wallAt0 = wall - us / 1000;
        walled = true;
      }
    }
    // the event follows its runs: provisional when every run has a result, a missed stage that was run after all, the next slot
    function settle(o: Output): Output {
      if (checkedVersion === version || context !== 'event') return o;
      for (const id of o.changed.runs) {
        const run = runs.get(id);
        if (!run?.base || run.counting === null || realRun.has(id)) continue;
        const now = resultOf(id);
        if (!now || !Rot.hasResult(now)) continue;
        realRun.add(id);
        log({ wall: wallAt(nowUs), by: 'System', action: 'missedStageRun', entryId: run.entryId, stage: run.stage, runId: id, before: { status: run.base.status, reason: run.base.reason }, after: { status: now.status, measuredUs: now.measuredUs }, reason: 'Ran the missed stage' }); // prettier-ignore
      }
      // (a desk that waits for the re-run of a car that is out of the rally by now waits for nobody)
      const out = gone();
      for (const d of desks)
        if (d.data.state === 'Void' && d.data.entryId && (out.has(d.data.entryId) || entry(d.data.entryId)?.checkIn !== 'in')) {
          d.data.state = 'Idle';
          d.data.entryId = null;
          o.changed.stages = [...new Set([...o.changed.stages, d.stage.stage])];
        }
      setEvent(Ev.settle(event, results(), wallAt(nowUs)));
      if (event.state === 'running' && cfg.groups.autoAdvance && event.rotation && !desks.some(onDesk)) {
        const go = Rot.canAdvance(event, event.slot, results(), cfg);
        if (go.auto) slotOn({ nowUs, wall: wallAt(nowUs), by: 'System' }, o);
      }
      // (whatever the cause: a group that went on without one of its cars is told to the Director, once for each car)
      const alone = leftBehind().filter(x => !x.later && !toldLeft.has(`${x.stage}|${x.entryId}`));
      for (const { stage } of event.stages) {
        const here = alone.filter(x => x.stage === stage);
        for (const x of here) toldLeft.add(`${stage}|${x.entryId}`);
        for (const g of new Set(here.map(x => x.group))) o.notices.push({ kind: 'notCalled', stage, entryIds: here.filter(x => x.group === g).map(x => x.entryId), ...(g ? { group: g } : {}) }); // prettier-ignore
      }
      checkedVersion = version;
      return o;
    }
    // "The result is final after the last run": the rally becomes final by itself when nothing stands in the way and the protest time is over. Not while a
    // desk still has a car or waits for one, and not after an unlock: then the Director says when it is right again (Event.unlock). Only the clock does it
    // (tick), so a rally that was closed before that, and is corrected on the Results page, waits for the Director too.
    function finalByRule(): void {
      if (context !== 'event' || event.state !== 'provisional' || !walled || desks.some(d => d.data.entryId)) return;
      const ctx = { nowUs, wall: wallAt(nowUs), by: 'System' };
      if (St.stampOf(event, results(), cfg, ctx.wall) !== 'final') return;
      const r = St.publish(event, results(), cfg, ctx);
      if ('error' in r) return;
      setEvent(r.event);
      log({ ...r.audit, reason: 'The rulebook: final after the last run' });
    }
    function slotOn(ctx: Ctx, o: Output): string | null {
      const n = Ev.nextSlot(event, ctx);
      if ('error' in n) return n.error;
      setEvent(n.event);
      log(n.audit);
      for (const x of Rot.occupancy(event, event.slot, results()))
        if (x.group) o.notices.push({ kind: 'slotStarted', stage: x.stage, group: x.group, slot: event.slot });
      return null;
    }

    // ---- inputs ----
    // One track that is used as two stages (other laps, or the other way round) has the same id in both, and the same beams: a car on one of them keeps
    // the other free, and the desk without a car hears nothing.
    const twinOf = (stage: number) => {
      const id = event.stages.find(s => s.stage === stage)?.id;
      return (id && desks.find(d => d.stage.stage !== stage && d.stage.id === id && ON_IT.includes(d.data.state))) || null;
    };
    const quiet = (stage: number, d: Desk) => !ON_IT.includes(d.data.state) && !!twinOf(stage);
    const ONTO: SF.RallyCommandName[] = ['call', 'next', 'practice', 'arm', 'start'];
    function crossing(c: SF.RallyCrossing & { stage: number }): Output {
      const d = deskOf(c.stage, c.lane);
      if (!d) return empty(noDesk(c.stage));
      if (quiet(c.stage, d)) return empty();
      see(c.tUs);
      return settle(join(empty(), d.crossing(c)));
    }
    function status(s: SF.RallyStatusEvent & { stage: number }): Output {
      const d = deskOf(s.stage, s.lane);
      if (!d) return empty(noDesk(s.stage));
      if (quiet(s.stage, d)) return empty();
      // (the start lights on the board are gone: nobody pressed Abort, but the green will not come. The marshal's button does that on a board that cuts the
      // power with it, also when the rulebook lets the press pass)
      if (s.kind === 'countdownLost')
        return d.data.state === 'Countdown'
          ? command(s.stage, 'abort', s.lane ? { lane: s.lane } : {}, { nowUs: s.tUs, wall: wallAt(s.tUs), by: s.by ? 'Marshal' : 'Board' })
          : empty();
      see(s.tUs);
      return settle(join(empty(), d.status(s)));
    }
    function command(stage: number, name: SF.RallyCommandName, args: SF.RallyCommandArgs | null | undefined, ctx: Ctx): Output {
      const d = deskOf(stage, args?.lane);
      if (!d) return empty(noDesk(stage));
      if (event.state === 'final' && !WHEN_FINAL.includes(name)) return empty(K.LOCKED);
      const twin = ONTO.includes(name) && twinOf(stage);
      if (twin) return empty(`Stage ${twin.stage.stage} is the same track, and a car is on it: wait until it is done.`);
      see(ctx.nowUs, ctx.wall);
      return settle(join(empty(), d.command(name, args, ctx)));
    }

    // the timers of every desk, in the order of time
    function nextTimer() {
      let first: { desk: Desk; us: number } | null = null;
      for (const desk of desks) {
        const t = desk.nextDue();
        if (t && (!first || t.us < first.us)) first = { desk, us: t.us };
      }
      return first;
    }
    const nextDue = () => nextTimer()?.us ?? null;
    function tick(us: number): Output {
      const o = empty();
      for (let t = nextTimer(); t && t.us <= us; t = nextTimer()) {
        const r = t.desk.fire(us);
        if (!r) break;
        see(t.us);
        join(o, r);
        settle(o);
      }
      for (const d of desks) d.tick(us);
      see(us);
      if (us >= lateAt) {
        lateAt = us + 1000000;
        for (const l of late(wallAt(us)))
          if (l.amber && !toldLate.has(l.key)) {
            toldLate.add(l.key);
            o.notices.push({ kind: 'slotLate', stage: l.stage, group: l.group, slot: l.slot, lateMin: l.lateMin });
          }
        finalByRule();
      }
      return settle(o);
    }

    // how late each group is on its stage (only with a planned rotation that has started)
    function late(nowWall: number): (SF.RallyLateState & { key: string; stage: number; group: string; slot: number })[] {
      if (context !== 'event' || event.state !== 'running' || !event.rotation || event.startWall === null || !walled || !['golf', 'fixed'].includes(cfg.groups.mode)) return []; // prettier-ignore
      return Rot.occupancy(event, event.slot || 1, results()).flatMap(o => {
        if (!o.group || !o.fromSlot) return [];
        const g = event.groups.find(x => x.id === o.group)!,
          out = gone(),
          cars = Rot.carsOfGroup(g, event.entries).filter(e => e.checkIn === 'in' && (!out.has(e.entryId) || has(K.runIdOf(e.entryId, o.stage)))), // prettier-ignore
          done = results().filter(
            r => r.stage === o.stage && Rot.hasResult(r) && cars.some(e => e.entryId === r.entryId) && r.reason !== 'missed'
          ),
          t = Rot.slotTimes(event, o.fromSlot, cfg, o.stage),
          walls = done.map(r => r.wall).filter((w): w is number => w !== undefined);
        const s = Rot.lateState({ startWall: t.startWall, endWall: t.endWall, nowWall, firstCallWall: firstCall[`${o.stage}|${o.group}`] ?? null, cars: cars.length, ran: done.length, lastDoneWall: walls.length ? Math.max(...walls) : null }, cfg); // prettier-ignore
        return [{ ...s, key: `${o.stage}|${o.group}`, stage: o.stage, group: o.group, slot: o.fromSlot }];
      });
    }

    // every stage at once: no power, no countdown
    function hallStop(ctx: Ctx): Output {
      see(ctx.nowUs, ctx.wall);
      const o = empty();
      for (const d of desks) join(o, d.hallStop(ctx));
      log({ wall: ctx.wall, by: ctx.by, action: 'hallStop', before: null, after: null, reason: '' });
      return o;
    }

    // "Power off" of one stage (the desk knows it, so the next car has its power again)
    function powerOff(stage: number, lane: number | undefined, ctx: Ctx): Output {
      const d = deskOf(stage, lane);
      if (!d) return empty(noDesk(stage));
      see(ctx.nowUs, ctx.wall);
      return settle(join(empty(), d.powerOff(ctx)));
    }

    // ---- corrections ----
    const splitId = (runId: string) => {
      const at = runId.lastIndexOf('@');
      return { entryId: runId.slice(0, at), stage: Number(runId.slice(at + 1)) };
    };
    const env = (stage: number) => ({ cfg: cfgOf(stage), locked: event.state === 'final' });
    function changedRun(runId: string, stage: number): Output {
      return settle({ ...empty(), changed: { stages: [stage], runs: [runId] } });
    }
    function correct(runId: string, c: SF.RallyCorrectionInput, ctx: Ctx): Output {
      const { entryId, stage } = splitId(runId);
      if (!entry(entryId) || !event.stages.some(s => s.stage === stage)) return empty('There is no such run.');
      if (c.kind === 'removePenalty') {
        // (a line of a rule plugin is on the result, not on the run: its words go along for the audit trail)
        const p = resultOf(runId)?.penalties?.find(x => x.id === c.value && x.source === 'plugin');
        if (p) c = { ...c, label: p.us ? `${U.fmtGap(p.us, cfg.timing)} ${p.label}` : p.label };
      }
      see(ctx.nowUs, ctx.wall);
      if (c.kind === 'void' && event.state !== 'final') {
        // (a re-run: the desk waits for the car, when it is free or has this car)
        const d = desks.find(x => x.stage.stage === stage && (x.data.entryId === entryId || x.data.state === 'Idle'));
        if (d && !['CarCalled', 'Practice', 'Ready', 'Countdown', 'JumpStart', 'Void'].includes(d.data.state)) {
          return command(stage, 'rerun', { entryId, reason: c.reason, ...(d.data.lane ? { lane: d.data.lane } : {}) }, ctx);
        }
      }
      const r = K.apply(runs.get(runId) || host.run(entryId, stage), c, ctx, env(stage));
      if ('error' in r) return empty(r.error);
      put(r.run);
      log(r.audit);
      return changedRun(runId, stage);
    }
    function undo(auditId: string, ctx: Ctx, reason = ''): Output {
      const a = audits.find(x => x.id === auditId);
      if (!a) return empty('There is no such change.');
      if (a.undoneBy) return empty('This change is already undone.');
      if (!a.correctionId || !a.runId) return empty('This change cannot be undone here.');
      see(ctx.nowUs, ctx.wall);
      const done = K.undoAll([...runs.values()], a.runId, a.correctionId, ctx, env, reason);
      if ('error' in done) return empty(done.error);
      for (const r of done) {
        const { stage, entryId } = r.run,
          of = audits.find(x => x.correctionId === r.correction.undoes);
        put(r.run);
        const line = log(r.audit);
        if (of) of.undoneBy = line.id;
        // (a re-run that is taken back: the desk need not wait for the car any more)
        const d = desks.find(x => x.stage.stage === stage && x.data.state === 'Void' && x.data.entryId === entryId);
        if (d && r.run.status !== null) {
          d.data.state = 'Idle';
          d.data.entryId = null;
        }
      }
      return settle({ ...empty(), changed: { stages: done.map(r => r.run.stage), runs: done.map(r => r.run.runId) } });
    }
    /** the stages that an undo of this change puts back (one decision can have changed several) */
    function undoStages(auditId: string): number[] {
      const a = audits.find(x => x.id === auditId),
        done = a?.runId && a.correctionId ? K.undoAll([...runs.values()], a.runId, a.correctionId, { by: '', wall: 0 }, env) : [];
      return 'error' in done ? [] : done.map(d => d.run.stage).sort((x, y) => x - y);
    }
    // the newest change that is not undone yet (an undo itself is not one)
    const lastChange = () => audits.filter(a => a.correctionId && !a.undoneBy && a.action !== 'undo').pop() || null;
    function undoLast(ctx: Ctx, reason = ''): Output {
      const a = lastChange();
      return a ? undo(a.id, ctx, reason) : empty('There is nothing to undo.');
    }
    // the time cards of a stage typed in one go: all of them, or (with an error) none
    function typeTimes(
      list: readonly { entryId: string; stage: number; us: number | 'MT' | 'DNF' | 'DNS' }[],
      from: string,
      reason: string,
      ctx: Ctx
    ): Output {
      if (event.state === 'final') return empty(K.LOCKED);
      const done: { r: SF.RallyRunRecord; audit: SF.RallyAuditLine }[] = [];
      for (const x of list) {
        const e = entry(x.entryId);
        if (!e || !event.stages.some(s => s.stage === x.stage)) return empty('There is no such run.');
        const run = runs.get(K.runIdOf(x.entryId, x.stage)) || K.newRun(x.entryId, x.stage);
        const r = K.apply(run, typeof x.us === 'number' ? { kind: 'typeTime', value: { us: x.us, from }, reason, accepts: true } : { kind: 'setStatus', value: x.us, reason, accepts: true }, ctx, env(x.stage)); // prettier-ignore
        if ('error' in r) return empty(`${carName(e)}, stage ${x.stage}: ${r.error}`);
        done.push({ r: r.run, audit: r.audit });
      }
      see(ctx.nowUs, ctx.wall);
      for (const x of done) {
        put(x.r);
        log(x.audit);
      }
      return settle({ ...empty(), changed: { stages: [...new Set(list.map(x => x.stage))], runs: done.map(x => x.r.runId) } });
    }
    // A penalty that waits for a next run when there is none: the Director drops it, or it goes to a run the car has (`stage`, or else its last one)
    function settlePending(entryId: string, id: string, how: { apply: boolean; stage?: number; reason: string }, ctx: Ctx): Output {
      const d = Ev.dropPending(event, entryId, id, ctx, how.reason);
      if ('error' in d) return empty(d.error);
      see(ctx.nowUs, ctx.wall);
      if (!how.apply) {
        setEvent(d.event);
        log(d.audit);
        return settle({ ...empty(), changed: { stages: [], runs: [] } });
      }
      // (a penalty is seconds on a time: a run without one cannot take it)
      const timed = results().filter(
          r => r.entryId === entryId && ['ok', 'MT'].includes(r.status!) && (!how.stage || r.stage === how.stage)
        ),
        last = timed.reduce<SF.RallyResult | null>((a, r) => (!a || (r.wall ?? 0) >= (a.wall ?? 0) ? r : a), null);
      if (!last) return empty(`${carName(entry(entryId)!)} has no run with a time to put it on.`);
      const run = host.run(entryId, last.stage),
        p = d.penalty,
        value = { sec: p.sec, label: p.label, source: p.source },
        r = K.apply(run, { kind: 'penalty', value, reason: how.reason, wholeRun: true }, ctx, env(last.stage));
      if ('error' in r) return empty(r.error);
      setEvent(d.event);
      put(r.run);
      log(r.audit);
      return changedRun(last.runId, last.stage);
    }
    // A car that is not as it was inspected: the runs it drove since it last passed scrutineering (all of them when it never did), the latest last
    function sinceInspection(entryId: string): SF.RallyResult[] {
      const passed = entry(entryId)?.scrut.filter(s => s.result === 'passed') || [],
        from = passed.length ? passed[passed.length - 1].wall : -Infinity;
      return results()
        .filter(r => r.entryId === entryId && ['ok', 'MT'].includes(r.status!) && !r.made && (r.wall ?? Infinity) > from)
        .sort((a, b) => (a.wall ?? Infinity) - (b.wall ?? Infinity) || a.stage - b.stage);
    }
    // the runs that the rule changes (penalties.wrongConfigFor): max time on each of them and the seconds once, on the last one; or every one, or only the
    // last one, for both. Exclusion takes the car out of the rally, so one run says it
    function wrongRuns(entryId: string): SF.RallyResult[] {
      const { wrongConfig: what, wrongConfigFor: far } = cfg.penalties,
        driven = sinceInspection(entryId),
        each = what === 'maxTime' ? far !== 'last' : what === 'seconds' && far === 'every';
      return each ? driven : driven.slice(-1);
    }
    // The rule for a wrong configuration on those runs: all of them, or (with an error) none. It is one decision: an undo takes all of it back.
    function wrongConfig(entryId: string, reason: string, ctx: Ctx): Output {
      const e = entry(entryId);
      if (!e) return empty('This entry is not in the event.');
      if (event.state === 'final') return empty(K.LOCKED);
      if (results().some(r => r.entryId === entryId && r.status === 'EXC')) return empty(`${carName(e)} is excluded already.`);
      const c = K.byRule(cfg, 'wrongConfig', reason);
      if ('error' in c) return empty(c.error);
      const on = wrongRuns(entryId).filter(r => c.value !== 'MT' || r.status === 'ok');
      if (!on.length) return empty(`${carName(e)} has no time since it passed scrutineering, so there is nothing to change.`);
      const done: { run: SF.RallyRunRecord; audit: SF.RallyAuditLine }[] = [];
      for (const r of on) {
        const run = host.run(entryId, r.stage),
          together = done[0]?.audit.correctionId ?? `${run.runId}#${run.corrections.length + 1}`,
          d = K.apply(run, on.length > 1 ? { ...c, together } : c, ctx, env(r.stage));
        if ('error' in d) return empty(d.error);
        done.push(d);
      }
      see(ctx.nowUs, ctx.wall);
      for (const d of done) {
        put(d.run);
        log(d.audit);
      }
      return settle({ ...empty(), changed: { stages: on.map(r => r.stage), runs: on.map(r => r.runId) } });
    }
    // a car that never starts this stage
    const markDns = (entryId: string, stage: number, ctx: Ctx, reason = 'Did not start') =>
      correct(K.runIdOf(entryId, stage), { kind: 'setStatus', value: 'DNS', reason, accepts: true }, ctx);

    // ---- the event ----
    // one change of the event record by a function of RallyEvent (or your own) that gives { event, audit } or { error }
    function change(fn: (e: SF.RallyEvent) => { event: SF.RallyEvent; audit?: SF.RallyEventAudit } | { error: string }, ctx: Ctx): Output {
      const r = fn(event);
      if ('error' in r) return empty(r.error);
      see(ctx.nowUs, ctx.wall);
      setEvent(r.event);
      if (r.audit) log(r.audit);
      return settle({ ...empty(), changed: { stages: event.stages.map(s => s.stage), runs: [] } });
    }
    // a late entry: the stages its group has had already get their result at once
    function lateEntry(
      e: Parameters<typeof Ev.addLateEntry>[1],
      ctx: Ctx,
      more: { anyway?: boolean; car?: SF.RallyCar } = {}
    ): Output & { warnings?: string[] } {
      const r = Ev.addLateEntry(event, e, cfg, ctx, { ...more, results: results() });
      if ('error' in r) return { ...empty(r.error), ...(r.warnings ? { warnings: r.warnings } : {}) };
      see(ctx.nowUs, ctx.wall);
      setEvent(r.event);
      log(r.audit);
      for (const m of r.missed) {
        const run = host.run(m.entryId, m.stage);
        run.base = { status: m.status!, reason: m.reason || 'missed', wall: ctx.wall };
        put(K.refresh(run, cfgOf(m.stage)));
      }
      return settle({ ...empty(), changed: { stages: r.missed.map(m => m.stage), runs: r.missed.map(m => m.runId) } });
    }
    function nextSlot(ctx: Ctx): Output {
      see(ctx.nowUs, ctx.wall);
      const o = empty(),
        why = slotOn(ctx, o);
      return why ? empty(why) : settle({ ...o, changed: { stages: event.stages.map(s => s.stage), runs: [] } });
    }
    const finalCheck = (nowWall: number) => St.finalCheck(event, results(), cfg, { nowWall });
    // the Director publishes the result: refused while the final check blocks it
    function publish(ctx: Ctx): Output & { items: SF.RallyCheckLine[] } {
      const r = St.publish(event, results(), cfg, ctx);
      if ('error' in r) return { ...empty(r.error), items: r.items };
      see(ctx.nowUs, ctx.wall);
      setEvent(r.event);
      log(r.audit);
      return { ...empty(), items: r.items };
    }
    const unlock = (reason: string, ctx: Ctx) => change(e => Ev.unlock(e, ctx, reason), ctx);

    // Another timing source for a stage (why: for the audit trail; '' writes no line): the stage as that source makes it (its lights, power and start). Only while no car is on it. What was driven there
    // keeps the start and the splits it had, so nothing is worked out again.
    function setStage(stage: number, to: Partial<SF.RallyEventStage>, ctx: Ctx, why = ''): Output {
      const own = desks.filter(d => d.stage.stage === stage),
        old = event.stages.find(s => s.stage === stage);
      if (!old) return empty(NO_STAGE(stage));
      if (event.state === 'final') return empty(K.LOCKED);
      if (own.some(d => ON_IT.includes(d.data.state))) return empty(`A car is on stage ${stage}: wait until it is done.`);
      see(ctx.nowUs, ctx.wall);
      const start = cfgOf(stage).run.startType,
        splits = cfgOf(stage).stage.splits;
      event = { ...event, stages: event.stages.map(s => (s === old ? { ...s, ...to, stage, id: s.id } : s)) };
      stageCfgs.delete(stage);
      const c = cfgOf(stage),
        kept: string[] = [];
      if (c.run.startType !== start || c.stage.splits !== splits)
        for (const r of runs.values()) {
          if (r.stage !== stage) continue;
          for (const a of r.attempts) {
            a.startType ??= start;
            a.splits ??= splits;
          }
          if (r.attempts.length) kept.push(r.runId);
        }
      for (const d of own) desks[desks.indexOf(d)] = D.create({ stage: c.stage, cfg: c, host, context, ...(d.data.lane ? { lane: d.data.lane } : {}), data: d.snapshot() }); // prettier-ignore
      version++;
      if (why) log({ wall: ctx.wall, by: ctx.by, action: 'stageSource', stage, before: null, after: { startType: c.run.startType, lightsBy: c.stage.lightsBy }, reason: why }); // prettier-ignore
      return settle({ ...empty(), changed: { stages: [stage], runs: kept } });
    }

    // ---- other rules ----
    const places = () => Object.fromEntries(St.standings(event, results(), cfg).rows.map(r => [r.entryId, r.label]));
    // Works everything out again with other rules. preview: only what would change; else the new rules are taken over, as one audit line.
    function recalculate(
      next: { rulebook?: unknown; overrides?: Record<string, unknown>; stages?: SF.RallyEventStage[] },
      ctx: Ctx,
      preview = false
    ): Output & {
      changes: { runId: string; before: SF.RallyResult; after: SF.RallyResult }[];
      places: { entryId: string; before: string; after: string }[];
    } {
      const no = (error: string) => ({ ...empty(error), changes: [], places: [] });
      if (event.state === 'final' && !preview) return no(K.LOCKED);
      if (!preview && desks.some(d => ['Countdown', 'JumpStart', 'Running'].includes(d.data.state)))
        return no('Wait until no car is running.');
      const old = { rulebook, event, cfg, runs: [...runs], results: results(), places: places() };
      if (next.rulebook !== undefined) rulebook = next.rulebook;
      event = { ...event, ...(next.overrides ? { overrides: next.overrides } : {}), ...(next.stages ? { stages: next.stages } : {}) };
      cfg = eventCfg();
      stageCfgs.clear();
      version++;
      for (const r of K.recalculateEvent(old.runs.map(x => x[1]), cfgOf).runs) runs.set(r.runId, r); // prettier-ignore
      allNew();
      const was = new Map(old.results.map(r => [r.runId, r])),
        now = places(),
        changes = results().flatMap(after => {
          const before = was.get(after.runId);
          return before && (before.status !== after.status || before.measuredUs !== after.measuredUs || before.shownUs !== after.shownUs) ? [{ runId: after.runId, before, after }] : []; // prettier-ignore
        }),
        moved = Object.keys(now).filter(id => now[id] !== old.places[id]).map(id => ({ entryId: id, before: old.places[id] ?? '', after: now[id] })); // prettier-ignore
      if (preview) {
        ({ rulebook, event, cfg } = old);
        stageCfgs.clear();
        runs.clear();
        for (const [k, r] of old.runs) runs.set(k, r);
        allNew();
        return { ...empty(), changes, places: moved };
      }
      for (const d of desks) d.setCfg(cfgOf(d.stage.stage));
      see(ctx.nowUs, ctx.wall);
      log({ wall: ctx.wall, by: ctx.by, action: 'recalculate', before: { places: Object.fromEntries(moved.map(m => [m.entryId, m.before])) }, after: { runs: changes.map(c => c.runId), places: Object.fromEntries(moved.map(m => [m.entryId, m.after])) }, reason: '' }); // prettier-ignore
      return {
        ...settle({ ...empty(), changed: { stages: event.stages.map(s => s.stage), runs: changes.map(c => c.runId) } }),
        changes,
        places: moved
      };
    }

    // ---- what the screens show ----
    // a running or finished car against the best run of the stage (and of its class)
    function compare(d: Desk): SF.RallyHallDeskView['live'] {
      const id = d.data.entryId,
        run = id ? runs.get(K.runIdOf(id, d.stage.stage)) : null,
        a = run?.attempts.find(x => x.n === d.data.attempt && x.kind === 'timed');
      if (!id || !run || !a?.timing) return null;
      const rows = St.stageResults(event, results(), cfg, d.stage.stage),
        e = entry(id),
        mine = rows.find(r => r.entryId === id) || null,
        others = rows.filter(r => r.entryId !== id && r.status === 'ok' && r.us !== null);
      const against = (row: SF.RallyStageRow | undefined) => {
        if (!row) return null;
        const lead = K.countingOf(runs.get(K.runIdOf(row.entryId, d.stage.stage))!),
          points = lead?.timing ? R.deltas(a.timing!, lead.timing) : [],
          last = points[points.length - 1];
        return { entryId: row.entryId, us: row.us!, points, deltaUs: last ? last.deltaUs : null };
      };
      const leader = against(others[0]),
        classLeader = against(others.find(r => r.classId === e?.classId));
      const projectedUs = !mine && leader && leader.deltaUs !== null ? leader.us + leader.deltaUs : null,
        ahead = (list: SF.RallyStageRow[]) => 1 + list.filter(r => r.us! < projectedUs!).length;
      return {
        leader,
        classLeader,
        projectedUs,
        projectedPos: projectedUs === null ? null : ahead(others),
        projectedClassPos: projectedUs === null ? null : ahead(others.filter(r => r.classId === e?.classId)),
        pos: mine?.pos ?? null,
        classPos: mine?.classPos ?? null
      };
    }
    function view(us: number): SF.RallyHallView {
      const wall = wallAt(us),
        lateNow = late(wall),
        slot = event.slot || 1;
      const occ = event.rotation ? Rot.occupancy(event, slot, results()) : [];
      return {
        nowUs: us,
        wall,
        state: event.state,
        slot: event.slot,
        clock: event.rotation && event.startWall !== null ? Rot.slotClock(event, cfg, wall, slot) : null,
        runsDone: results().filter(Rot.isRun).length,
        runsLeft: context === 'event' ? Ev.openRuns(event, results()).length : 0,
        leftBehind: leftBehind(),
        desks: desks.map(d => {
          const stage = d.stage.stage,
            t = turn(stage),
            l = lateNow.find(x => x.stage === stage);
          const v = d.view(us);
          return {
            ...v,
            // (with the effects of the game systems)
            result: (v.runId && (resultOf(v.runId) as SF.RallyOfficial | null)) || v.result,
            name: d.stage.name,
            group: t.group === '*' ? null : t.group,
            waiting: occ.find(o => o.stage === stage)?.waiting ?? null,
            late: l ? { min: l.lateMin, amber: l.amber, projectedEndWall: l.projectedEndWall } : null,
            order: order(stage),
            next: waitingFor(stage).slice(0, 2),
            live: compare(d)
          };
        })
      };
    }
    // every crossing of a run with what became of it (the run detail)
    function detail(runId: string): {
      run: SF.RallyRunRecord;
      result: SF.RallyResult | null;
      attempts: { n: number; end: string; crossings: SF.RallyCrossing[] }[];
      audit: SF.RallyAuditEntry[];
    } | null {
      const run = runs.get(runId);
      if (!run) return null;
      const c = cfgOf(run.stage);
      return {
        run: structuredClone(run),
        result: resultOf(runId),
        attempts: run.attempts.map(a => ({ n: a.n, end: a.end, crossings: a.kind === 'timed' ? R.verdicts(a, c) : a.raw })),
        audit: audits.filter(a => a.runId === runId)
      };
    }

    const snapshot = (): SF.RallyHallSnapshot =>
      structuredClone({ v: VERSION, context, event, rulebook, runs: [...runs.values()], audit: audits, seq, nowUs, wallAt0, desks: desks.map(d => d.data), firstCall, toldLate: [...toldLate], freeGroup, realRun: [...realRun], ...(toldLeft.size ? { toldLeft: [...toldLeft] } : {}) }); // prettier-ignore

    // (a hall made with runs: bring them in line)
    if (!opts.state) for (const r of runs.values()) if (event.stages.some(s => s.stage === r.stage)) put(K.refresh(r, cfgOf(r.stage)));
    allNew();

    return {
      crossing,
      status,
      command,
      correct,
      undo,
      undoLast,
      undoStages,
      typeTimes,
      settlePending,
      sinceInspection,
      wrongRuns,
      wrongConfig,
      markDns,
      tick,
      nextDue,
      hallStop,
      powerOff,
      change,
      lateEntry,
      nextSlot,
      finalCheck,
      publish,
      unlock,
      recalculate,
      setStage,
      /** the car on a stage, or null when its settings may change */
      onStage: (stage: number) => desks.find(d => d.stage.stage === stage && ON_IT.includes(d.data.state))?.data.entryId ?? null,
      view,
      detail,
      late,
      turn,
      order,
      leftBehind,
      desk: (stage: number, lane?: number) => deskOf(stage, lane) || null,
      event: () => event,
      cfg: () => cfg,
      rulebook: () => rulebook,
      cfgOf,
      runs: () => [...runs.values()],
      results,
      audit: () => audits,
      snapshot
    };
  }

  // a hall from its snapshot (the object, or its JSON): it goes on where it was
  function restore(json: string | SF.RallyHallSnapshot, nowUs: number) {
    const s: SF.RallyHallSnapshot = typeof json === 'string' ? JSON.parse(json) : structuredClone(json);
    return create({ event: s.event, rulebook: s.rulebook, runs: s.runs, nowUs: Math.max(nowUs, s.nowUs), context: s.context, state: s });
  }

  const api = { VERSION, create, restore };
  root.RallyHall = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyHall: typeof RallyHallLib;
