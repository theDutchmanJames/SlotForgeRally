// Results of a rally (ENGINE-SPEC §7): totals and gaps, the ranking while groups have run different stages, ties, stage results, the stage matrix, stage
// bests, side awards and the Director's final check. Pure: every function works the answer out from the event, the runs and the settings; nothing is
// stored. `cfg` is the event's settings (RallyRulebook.resolve(rulebook, event.overrides).cfg); a stage's own settings are laid over it here.
// `runs` may be the hall's run records or the official results (SF.RallyResult) made from them with results().
// Choices where the spec is silent:
// - A tie-break on a stage that is not compared (block C has not run stage 1) is skipped.
// - An excluded car gets no place on any stage; a withdrawn car keeps its places on the stages it ran.
// - Without a rotation (free, none) the compared stages are the ones a group (or everybody) has completed.
const RallyStandingsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const U: typeof RallyUnits = typeof module !== 'undefined' ? require!('./units.js') : root.RallyUnits;
  const Rot: typeof RallyRotation = typeof module !== 'undefined' ? require!('./rotation.js') : root.RallyRotation;
  const Event: typeof RallyEvent = typeof module !== 'undefined' ? require!('./event.js') : root.RallyEvent;
  const Ruling: typeof RallyRuling = typeof module !== 'undefined' ? require!('./ruling.js') : root.RallyRuling;
  type Ev = SF.RallyEvent;
  type Cfg = SF.RallyCfg;
  type Result = SF.RallyResult;
  type Row = SF.RallyStandingRow;
  const MIN = 60000;

  // ---- official results ----
  // the stage time of a result (§4.3): stored, and as shown (every part rounded first, so the sums on the screen add up)
  function stageTime(
    r: Pick<Result, 'measuredUs' | 'penalties' | 'effects'>,
    timing: Cfg['timing']
  ): { stageUs: number; shownUs: number } | null {
    if (r.measuredUs === null || r.measuredUs === undefined) return null;
    const parts = [
      r.measuredUs,
      ...(r.penalties || []).filter(p => !p.removed && p.counted !== false).map(p => p.us),
      ...(r.effects || []).filter(e => e.counted).map(e => e.us)
    ];
    const stageUs = parts.reduce((a, b) => a + b, 0);
    return { stageUs, shownUs: timing.totals === 'stored' ? U.q(stageUs, timing) : parts.reduce((a, b) => a + U.q(b, timing), 0) };
  }
  // the results with their stage times worked out with these settings
  const timed = (list: readonly Result[], cfg: Cfg): Result[] =>
    list.map(x => {
      const t = stageTime(x, cfg.timing);
      return t ? { ...x, ...t } : x;
    });
  // The official results of the runs, one per entry per stage: the runs, the game systems on top (systems/effects.ts), the rules of a plugin (ruling.ts), a no-show DNS everywhere. A list
  // this function gave is known, so handing it on to another function here costs nothing.
  const known = new WeakMap<object, { event: Ev; cfg: Cfg }>();
  function results(event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg): Result[] {
    const k = known.get(runs);
    if (k && k.event === event && k.cfg === cfg) return runs as Result[];
    const Game: typeof RallyEffects = typeof module !== 'undefined' ? require!('./systems/effects.js') : root.RallyEffects;
    const cfgs = new Map<number, unknown>(); // (the settings per stage, worked out once)
    let list = runs.map((r): Result => ('attempts' in r ? officialOf(event, r, cfg, cfgs) : r));
    for (const e of event.entries) if (e.checkIn === 'dns') list.push(...Event.dnsResults(event, e.entryId, list));
    list = timed(Game.apply(event, Ruling.strip(list), cfg), cfg);
    // (then the rules of a plugin, which see the run with everything else in it)
    if (cfg.penalties.plugin)
      list = timed(
        Ruling.apply(event, list, cfg, stage => Event.maxTimeUs(event, cfg, stage)),
        cfg
      );
    known.set(list, { event, cfg });
    return list;
  }
  // a run record of the hall as an official result (corrections.ts)
  let kept: { C: typeof RallyCorrections; Stage: typeof RallyStage } | null = null; // (asked for once: this runs for every run)
  function officialOf(event: Ev, run: SF.RallyRunLike, cfg: Cfg, cfgs: Map<number, unknown>): Result {
    const node = typeof module !== 'undefined',
      { C, Stage } = (kept ??= { C: node ? require!('./corrections.js') : root.RallyCorrections, Stage: node ? require!('./stage.js') : root.RallyStage }), // prettier-ignore
      s = event.stages.find(x => x.stage === run.stage);
    // (the settings of the stage, and the stage itself: what the timing is worked out with)
    if (!cfgs.has(run.stage)) cfgs.set(run.stage, Stage.cfgFor(s || { stage: run.stage }, cfg));
    return C.official(run, cfgs.get(run.stage));
  }

  const value = (r: Result, cfg: Cfg) => (cfg.timing.totals === 'stored' ? r.stageUs : r.shownUs) ?? null;
  // what a result counts for in a total (§7.1): the time (null: none), and whether the car can still be classified with it
  function counted(event: Ev, r: Result, cfg: Cfg): { us: number | null; classified: boolean } {
    const max = () => {
      const us = Event.maxTimeUs(event, cfg, r.stage);
      return { us: cfg.timing.totals === 'stored' ? us : U.q(us, cfg.timing), classified: true };
    };
    if (r.status === 'ok' || r.status === 'MT') return { us: value(r, cfg) ?? max().us, classified: true };
    if (r.status === 'DNS' && cfg.results.dnsCounts === 'maxTime') return max();
    if (r.status === 'DNF' && cfg.results.dnfCounts === 'maxTime') return max();
    return { us: null, classified: false };
  }

  // the entries a result list is about: not the ones that have not checked in yet
  const inIt = (event: Ev) => event.entries.filter(e => e.checkIn !== 'notYet');
  // a driver who did not come and has not driven anything: in no list before the first run of the rally, and last, without a place, after it
  const absent = (e: SF.RallyEntry, rs: readonly Result[]) => e.checkIn === 'dns' && !rs.some(r => r.entryId === e.entryId && Rot.isRun(r));
  const club = (v: string | undefined) => (v || '').trim().toLowerCase(); // (typed by hand: capitals say nothing)
  const matches = (e: SF.RallyEntry, f: SF.RallyFilter = {}) =>
    (!f.classId || e.classId === f.classId) &&
    (!f.groupId || e.groupId === f.groupId) &&
    (!f.tag || e.tags.includes(f.tag)) &&
    (!f.club || club(e.club) === club(f.club)) &&
    (!f.rtr || e.rtr);
  const { excluded } = Rot;

  // the places in a sorted list: equal ones share it and the next place is skipped
  function places<T>(list: readonly T[], same: (a: T, b: T) => boolean): number[] {
    const out: number[] = [];
    list.forEach((x, i) => out.push(i && same(list[i - 1], x) ? out[i - 1] : i + 1));
    return out;
  }

  // ---- one stage (§7.6) ----
  const ORDER: SF.RallyStatus[] = ['ok', 'MT', 'DNF', 'DNS', 'NC', 'WD', 'EXC'];
  const marksOf = (r: Result | null) => ({
    M: !!r?.marks?.M,
    R: !!r?.marks?.R,
    MT: r?.status === 'MT',
    edited: !!r?.marks?.edited,
    effects: !!r?.effects?.some(e => e.counted)
  });
  function stageRows(event: Ev, rs: readonly Result[], cfg: Cfg, stage: number, filter?: SF.RallyFilter): SF.RallyStageRow[] {
    const out = excluded(rs),
      by = new Map(event.entries.map(e => [e.entryId, e]));
    const list = rs
      .filter(r => r.stage === stage && Rot.hasResult(r) && by.has(r.entryId) && matches(by.get(r.entryId)!, filter))
      .map(r => {
        const status = out.has(r.entryId) ? 'EXC' : r.status!,
          timed = status === 'ok' || status === 'MT';
        return { r, e: by.get(r.entryId)!, status, us: timed ? counted(event, r, cfg).us : null, timed };
      })
      .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.us ?? 0) - (b.us ?? 0) || a.e.no - b.e.no);
    const ran = list.filter(x => x.timed);
    const placed = (xs: typeof ran) => {
      const p = places(xs, (a, b) => a.us === b.us && a.status === b.status);
      return new Map(xs.map((x, i) => [x.r.entryId, { pos: p[i], gapUs: x.us! - xs[0].us! }]));
    };
    const all = placed(ran),
      cls = new Map([...new Set(ran.map(x => x.e.classId))].flatMap(c => [...placed(ran.filter(x => x.e.classId === c))]));
    const nSplits = Math.max(0, ...list.map(x => x.r.splits?.length || 0));
    const bestSplit = Array.from({ length: nSplits }, (_, k) =>
      Math.min(...list.filter(x => x.status === 'ok' && x.r.splits?.[k]).map(x => x.r.splits![k]!))
    );
    return list.map(({ r, e, status, us }) => ({
      entryId: r.entryId,
      no: e.no,
      classId: e.classId,
      pos: all.get(r.entryId)?.pos ?? null,
      classPos: cls.get(r.entryId)?.pos ?? null,
      status,
      us,
      measuredUs: r.measuredUs,
      gapUs: all.get(r.entryId)?.gapUs ?? null,
      classGapUs: cls.get(r.entryId)?.gapUs ?? null,
      splits: Array.from({ length: nSplits }, (_, k) => ({
        us: r.splits?.[k] ?? null,
        best: r.splits?.[k] === bestSplit[k] && status === 'ok'
      })),
      marks: marksOf(r),
      accepted: r.accepted !== false,
      result: r
    }));
  }
  const stageResults = (
    event: Ev,
    runs: readonly (Result | SF.RallyRunLike)[],
    cfg: Cfg,
    stage: number,
    opts: { filter?: SF.RallyFilter } = {}
  ) => stageRows(event, results(event, runs, cfg), cfg, stage, opts.filter);

  // ---- what is compared (§7.3) ----
  interface Compared {
    after: number;
    of: number;
    blocks: SF.RallyBlock[];
    blockOf: (e: SF.RallyEntry) => string;
  }
  interface Plan {
    golf: boolean;
    of: number;
    /** how many of its first slots every group has completed */
    most: number;
    /** per group: its stages in the order of the plan (a rest is null), and how many of the first ones it has completed */
    rows: { id: string; stages: (number | null)[]; done: number }[];
  }
  function planOf(event: Ev, rs: readonly Result[], cfg: Cfg): Plan {
    const S = event.stages.map(s => s.stage),
      list = inIt(event).filter(e => !absent(e, rs));
    let rows: Plan['rows'];
    const golf = !!event.rotation && cfg.groups.mode !== 'none' && cfg.groups.mode !== 'free';
    if (golf) {
      const left = Rot.stagesLeft(event, rs);
      rows = event.groups.map(g => {
        const stages = event.rotation!.cells.map(c => c[g.id] ?? null),
          open = stages.findIndex(s => s !== null && !left[g.id].includes(s));
        return { id: g.id, stages, done: open < 0 ? stages.length : open };
      });
    } else {
      const done = new Set(rs.filter(Rot.hasResult).map(r => r.entryId + '@' + r.stage)),
        gone = excluded(rs);
      const last = (s: number, ids: Set<string>) =>
        Math.max(0, ...rs.filter(r => r.stage === s && ids.has(r.entryId)).map(r => r.wall || 0));
      const sets = cfg.groups.mode === 'free' && event.groups.length ? event.groups : [Rot.everyone(event.entries)];
      rows = sets.map(g => {
        const cars = Rot.carsOfGroup(g, event.entries).filter(e => !gone.has(e.entryId)),
          ids = new Set(cars.map(e => e.entryId));
        const stages = S.filter(s => cars.every(e => done.has(e.entryId + '@' + s)))
          .map(s => ({ s, wall: last(s, ids) }))
          .sort((a, b) => (sets.length > 1 ? a.wall - b.wall : 0) || a.s - b.s)
          .map(x => x.s);
        return { id: g.id, stages, done: stages.length };
      });
    }
    const busy = rows.filter(r => r.id === '*' || list.some(e => e.groupId === r.id));
    return { golf, of: golf && busy.length ? event.rotation!.slots : S.length, most: busy.length ? Math.min(...busy.map(r => r.done)) : 0, rows: busy }; // prettier-ignore
  }
  function compared(event: Ev, rs: readonly Result[], cfg: Cfg, at?: number, plan = planOf(event, rs, cfg)): Compared {
    const list = inIt(event).filter(e => !absent(e, rs)),
      { golf, of, most, rows: busy } = plan;
    const one = (after: number, of: number, stages: number[]): Compared => ({
      after,
      of,
      blocks: [{ id: '', groups: event.groups.map(g => g.id), stages, cars: list.length }],
      blockOf: () => ''
    });
    if (!busy.length) return one(0, of, []);
    const after = at === undefined ? most : Math.max(0, Math.min(at, golf ? of : most));
    if (busy[0].id === '*') return one(after, of, busy[0].stages.slice(0, after) as number[]);
    const sets = new Map<string, { groups: string[]; stages: number[] }>();
    for (const r of busy) {
      const stages = r.stages
        .slice(0, after)
        .filter(s => s !== null)
        .sort((a, b) => a - b);
      const key = stages.join(),
        b = sets.get(key);
      if (b) b.groups.push(r.id);
      else sets.set(key, { groups: [r.id], stages });
    }
    const blocks = [...sets.values()]
      .map(b => ({ ...b, id: b.groups[0], cars: list.filter(e => b.groups.includes(e.groupId || '')).length }))
      .sort((a, b) => b.cars - a.cars || event.groups.findIndex(g => g.id === a.id) - event.groups.findIndex(g => g.id === b.id));
    blocks[0].id = '';
    // (a car without a group, a no-show say, goes with the first block)
    return { after, of, blocks, blockOf: e => blocks.find(b => b.groups.includes(e.groupId || ''))?.id ?? '' };
  }

  // ---- the ranking ----
  interface Item {
    e: SF.RallyEntry;
    status: Row['status'];
    total: number;
    soFar: number;
    done: number;
    missing: number[];
    keys: [SF.RallyTieBreak, number][];
    unaccepted: number;
  }
  const keyDiff = (a: Item, b: Item) => a.keys.findIndex((k, i) => k[1] !== b.keys[i][1]);
  const STATUS_ORDER: Row['status'][] = ['ok', 'open', 'NC', 'DNS', 'EXC', 'WD'];

  type Opts = { filter?: SF.RallyFilter; at?: number; nowWall?: number };
  const standings = (event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg, opts: Opts = {}) =>
    ranked(event, results(event, runs, cfg), cfg, opts);
  // (rs: official results; plan: of all the results, when rs are only the ones of the first slots, see history())
  function ranked(event: Ev, rs: readonly Result[], cfg: Cfg, opts: Opts = {}, plan?: Plan): SF.RallyStandings {
    const cmp = compared(event, rs, cfg, opts.at, plan),
      out = excluded(rs);
    const away = new Set(rs.some(Rot.isRun) ? inIt(event).filter(e => absent(e, rs)) : []);
    const everyoneDone = cfg.results.whileRunning === 'stagesDone' && (opts.at === undefined || !!plan);
    if (everyoneDone && cmp.blocks.length) {
      cmp.blocks = [
        {
          id: '',
          groups: event.groups.map(g => g.id),
          stages: event.stages.map(s => s.stage),
          cars: inIt(event).filter(e => !absent(e, rs)).length
        }
      ];
      cmp.blockOf = () => '';
    }
    const byEntry = new Map<string, Result[]>();
    for (const r of rs) if (Rot.hasResult(r)) byEntry.set(r.entryId, [...(byEntry.get(r.entryId) || []), r]);
    const S = event.stages.map(s => s.stage),
      breaks = cfg.results.tieBreaks;
    const posOn = new Map(
      breaks.includes('bestStagePos') ? S.map(s => [s, new Map(stageRows(event, rs, cfg, s).map(r => [r.entryId, r.pos]))]) : []
    );

    const item = (e: SF.RallyEntry, set: number[]): Item => {
      const mine = byEntry.get(e.entryId) || [],
        val = new Map(mine.map(r => [r.stage, counted(event, r, cfg)]));
      const missing = everyoneDone ? [] : set.filter(s => !val.has(s)),
        has = set.filter(s => val.has(s));
      const sum = (ss: number[]) => ss.reduce((n, s) => n + (val.get(s)?.us || 0), 0);
      const allDns = mine.length > 0 && mine.every(r => r.status === 'DNS');
      const status: Row['status'] = out.has(e.entryId)
        ? 'EXC'
        : away.has(e)
          ? 'DNS'
          : e.checkIn === 'wd'
            ? 'WD'
            : has.some(s => !val.get(s)!.classified)
              ? allDns
                ? 'DNS'
                : 'NC'
              : missing.length || !set.length || (everyoneDone && !has.length)
                ? 'open'
                : 'ok';
      const on = (s: number | undefined | null) => (s && set.includes(s) ? (val.get(s)?.us ?? Infinity) : 0);
      const keys: Item['keys'] = [];
      for (const b of breaks) {
        if (b === 'shared') break;
        if (b === 'stage1') keys.push([b, on(S[0])]);
        if (b === 'lastStage') keys.push([b, on(S[S.length - 1])]);
        if (b === 'powerStage') keys.push([b, on(event.powerStage ?? S[S.length - 1])]);
        if (b === 'bestStagePos') {
          const p = has.map(s => posOn.get(s)?.get(e.entryId) ?? Infinity),
            best = Math.min(Infinity, ...p);
          keys.push([b, best], [b, -p.filter(x => x === best).length]);
        }
      }
      return {
        e,
        status,
        total: sum(has),
        soFar: sum([...val.keys()]),
        done: val.size,
        missing,
        keys,
        unaccepted: mine.filter(r => r.accepted === false).length
      };
    };
    // (cars that are not classified: the ones that have run most first, then the lowest total)
    const sorted = (list: Item[]) =>
      list.slice().sort((a, b) => {
        const s = STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status);
        if (s) return s;
        const more = a.status === 'ok' ? (everyoneDone ? b.done - a.done : 0) : a.missing.length - b.missing.length || b.done - a.done;
        if (more) return more;
        const t = a.total - b.total;
        if (t) return t;
        const k = keyDiff(a, b);
        return k < 0 ? a.e.no - b.e.no : a.keys[k][1] - b.keys[k][1];
      });
    const level = (a: Item, b: Item) => a.total === b.total && (!everyoneDone || a.done === b.done);
    // the places, gaps and ties of a sorted list of one block
    const rank = (list: Item[]) => {
      const ok = list.filter(x => x.status === 'ok'),
        pos = places(ok, (a, b) => level(a, b) && keyDiff(a, b) < 0);
      return new Map(
        ok.map((x, i) => {
          const same = ok.filter(y => y !== x && level(x, y));
          let tie: SF.RallyTie | null = null;
          if (same.length) {
            // (the last rule that was needed to tell it from the ones next to it)
            const need = [ok[i - 1], ok[i + 1]].filter(y => y && same.includes(y)).map(y => keyDiff(x, y));
            tie = { with: same.map(y => y.e.entryId), decidedBy: need.includes(-1) ? 'shared' : x.keys[Math.max(...need)][0] };
          }
          const gap = (y: Item | undefined) => (y && (!everyoneDone || y.done === x.done) ? x.total - y.total : null);
          return [x.e.entryId, { pos: pos[i], tie, gapUs: gap(ok[0]), gapFrontUs: i ? gap(ok[i - 1]) : null }] as const;
        })
      );
    };

    const rows: Row[] = [];
    const list = inIt(event).filter(e => !absent(e, rs)),
      parts = cmp.blocks.map(block => ({ block, entries: list.filter(e => cmp.blockOf(e) === block.id) }));
    if (away.size) parts.push({ block: cmp.blocks[0], entries: [...away] });
    for (const { block, entries } of parts) {
      const all = sorted(entries.map(e => item(e, block.stages)));
      const over = rank(all),
        cls = new Map([...new Set(all.map(x => x.e.classId))].flatMap(c => [...rank(all.filter(x => x.e.classId === c))])),
        list = opts.filter ? all.filter(x => matches(x.e, opts.filter)) : all,
        here = opts.filter ? rank(list) : over;
      for (const x of list) {
        const id = x.e.entryId,
          p = here.get(id);
        rows.push({
          entryId: id,
          no: x.e.no,
          driverId: x.e.driverId,
          classId: x.e.classId,
          groupId: x.e.groupId,
          pos: p?.pos ?? null,
          label: p ? block.id + p.pos : x.status === 'open' ? '' : x.status,
          block: block.id,
          overallPos: over.get(id)?.pos ?? null,
          classPos: cls.get(id)?.pos ?? null,
          status: x.status,
          totalUs: x.total,
          soFarUs: x.soFar,
          gapUs: p?.gapUs ?? null,
          gapFrontUs: p?.gapFrontUs ?? null,
          classGapUs: cls.get(id)?.gapUs ?? null,
          progress: block.id || p?.gapUs === null ? `${everyoneDone ? x.done : block.stages.length}/${S.length}` : null,
          done: x.done,
          missing: x.missing,
          tie: p?.tie ?? null,
          unaccepted: x.unaccepted
        });
      }
    }
    return { stamp: stampOf(event, rs, cfg, opts.nowWall), after: cmp.after, of: cmp.of, blocks: cmp.blocks, rows };
  }
  // ---- the places through the rally ----
  // The standings as they were after every slot that all groups have completed, worked out again from the results as they are now: a correction or a
  // penalty changes the past slots as well. Each one is ranked by the rule above on the results of those slots only; the last one is the live standings.
  // Without a rotation the slots are the stages that everybody (free order: every group) has completed. With one, `stage` has the places after every
  // stage of the event too: from the moment that every car has run it and the stages before it.
  function history(event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg): SF.RallyPlaces {
    const rs = results(event, runs, cfg),
      plan = planOf(event, rs, cfg),
      { golf, rows, most } = plan,
      entry = new Map(event.entries.map(e => [e.entryId, e]));
    // (the blocks stand below each other, as in the list of the standings)
    const point = (n: number, open: boolean, st: SF.RallyStandings): SF.RallyPlacePoint => {
      const at: Record<string, number> = {},
        blocks: SF.RallyPlacePoint['blocks'] = [];
      let before = 0;
      for (const b of st.blocks) {
        const list = st.rows.filter(r => r.block === b.id && r.pos !== null);
        for (const r of list) at[r.entryId] = before + r.pos!;
        if (list.length) blocks.push([b.id, before]);
        before += list.length;
      }
      return { n, open, blocks, at };
    };
    const first = (r: Plan['rows'][number], k: number) => r.stages.slice(0, k).filter(s => s !== null),
      sets = (k: number) => new Set(rows.map(r => first(r, k).slice().sort((a, b) => a - b).join())).size, // prettier-ignore
      upTo = (k: number) => {
        const of = new Map(rows.map(r => [r.id, new Set(first(r, k))])),
          any = new Set(rows.flatMap(r => first(r, k)));
        return rs.filter(r => (of.get('*') || of.get(entry.get(r.entryId)?.groupId || '') || any).has(r.stage));
      };
    // (ranked on the stages done: the slot that is running counts already, so the live standings come after the last completed slot)
    const ahead = cfg.results.whileRunning === 'stagesDone' && rs.filter(Rot.isRun).length > upTo(most).filter(Rot.isRun).length,
      slot = Array.from({ length: most }, (_, i) => i + 1).map(k =>
        point(
          rows[0].id === '*' ? rows[0].stages[k - 1]! : k,
          sets(k) > 1,
          k === most && !ahead ? ranked(event, rs, cfg) : ranked(event, upTo(k), cfg, { at: k }, plan)
        )
      );
    if (ahead) slot.push({ ...point(most + 1, true, ranked(event, rs, cfg)), now: true });
    const out: SF.RallyPlaces = { by: golf ? 'slot' : rows[0]?.id === '*' ? 'all' : 'group', slot };
    if (!golf) return out;
    out.stage = [];
    const all = { ...cfg, groups: { ...cfg.groups, mode: 'none' as const } };
    for (let n = 1; n <= event.stages.length; n++) {
      const part = { ...event, stages: event.stages.slice(0, n), rotation: null },
        mine = rs.filter(r => part.stages.some(s => s.stage === r.stage));
      if (planOf(part, mine, all).most < n) break;
      out.stage.push(point(event.stages[n - 1].stage, false, ranked(part, mine, all)));
    }
    return out;
  }
  // the gap a table shows: "–" for the leader, "+0.71", or "3/5" in the other blocks
  const gapText = (row: Row, cfg: Cfg, to: 'leader' | 'carInFront' = 'leader') =>
    row.pos === null
      ? '–'
      : row.progress !== null
        ? row.progress
        : row.pos === 1
          ? '–'
          : U.fmtGap(to === 'carInFront' ? row.gapFrontUs : row.gapUs, cfg.timing);

  // ---- provisional or final (§7.5) ----
  const windowEnd = (event: Ev, cfg: Cfg) => (event.provisionalAt === null ? null : event.provisionalAt + cfg.results.protestMin * MIN);
  function stampOf(event: Ev, rs: readonly Result[], cfg: Cfg, nowWall?: number): 'provisional' | 'final' {
    if (event.state === 'final') return 'final';
    if (cfg.results.finalAfter !== 'lastRun' || event.state !== 'provisional' || event.unlocked) return 'provisional';
    const end = windowEnd(event, cfg),
      gone = excluded(rs);
    return !Event.openRuns(event, rs).length &&
      rs.every(r => r.accepted !== false) &&
      end !== null &&
      nowWall !== undefined &&
      nowWall >= end &&
      !event.protests.some(p => p.open) &&
      !event.entries.some(e => e.checkIn === 'in' && !gone.has(e.entryId) && e.pending?.length)
      ? 'final'
      : 'provisional';
  }

  // ---- the stage matrix and the stage bests ----
  function matrix(
    event: Ev,
    runs: readonly (Result | SF.RallyRunLike)[],
    cfg: Cfg,
    opts: { filter?: SF.RallyFilter; nowWall?: number; desks?: readonly { stage: number; state: string; entryId: string | null }[] } = {}
  ): SF.RallyMatrix {
    const rs = results(event, runs, cfg),
      st = standings(event, rs, cfg, opts),
      S = event.stages.map(s => s.stage);
    const stages = new Map(S.map(s => [s, stageRows(event, rs, cfg, s)]));
    const decided: Partial<Record<SF.RallyTieBreak, number>> = {
      stage1: S[0],
      lastStage: S[S.length - 1],
      powerStage: event.powerStage ?? S[S.length - 1]
    };
    return {
      standings: st,
      columns: S.map(s => {
        const list = stages.get(s)!,
          best = list[0]?.status === 'ok' ? list[0] : null;
        return { stage: s, best: best?.us ?? null, bestEntry: best?.entryId ?? null, runs: list.length };
      }),
      rows: st.rows.map(row => ({
        ...row,
        cells: S.map(s => {
          const x = stages.get(s)!.find(r => r.entryId === row.entryId),
            desk = opts.desks?.find(d => d.stage === s && d.entryId === row.entryId);
          return {
            stage: s,
            us: x?.us ?? null,
            shown: !x ? '–' : x.us === null ? x.status : U.fmtStage(x.us, cfg.timing),
            pos: x?.pos ?? null,
            classPos: x?.classPos ?? null,
            status: x?.status ?? null,
            marks: marksOf(x?.result ?? null),
            stageWin: x?.pos === 1 && x.status === 'ok',
            classStageWin: x?.classPos === 1 && x.status === 'ok',
            tieDecided: !!x && !!row.tie && decided[row.tie.decidedBy] === s,
            ...(desk ? { live: desk.state } : {})
          };
        })
      }))
    };
  }
  /** whether a time can be the best of its stage, a personal best or a record: the rulebook can leave out the ones made by hand */
  const canBest = (r: { marks?: Result['marks'] }, cfg: Pick<Cfg, 'timing'>) => !r.marks?.M || cfg.timing.manualRecords !== false;
  const isBest = (row: SF.RallyStageRow, among: readonly SF.RallyStageRow[], cfg: Pick<Cfg, 'timing'>) =>
    row.status === 'ok' && row.us !== null && canBest(row, cfg) && !among.some(x => x.status === 'ok' && x.us !== null && canBest(x, cfg) && x.us < row.us!); // prettier-ignore
  // the fastest time per stage: overall and per class (equal times share it). winners: who won the stage, so every time counts; else only the times that can
  // be a best (canBest)
  function stageBests(event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg, winners = false) {
    const rs = results(event, runs, cfg);
    const best = (list: SF.RallyStageRow[]): SF.RallyBest | null => {
      const ok = list.filter(r => r.status === 'ok' && r.us !== null && (winners || canBest(r, cfg))),
        us = Math.min(...ok.map(r => r.us!));
      return ok.length ? { us, entryIds: ok.filter(r => r.us === us).map(r => r.entryId) } : null;
    };
    return event.stages.map(({ stage }) => {
      const list = stageRows(event, rs, cfg, stage);
      return {
        stage,
        overall: best(list),
        classes: Object.fromEntries(event.classes.map(c => [c.id, best(list.filter(r => r.classId === c.id))])) as Record<
          string,
          SF.RallyBest | null
        >
      };
    });
  }

  // ---- side awards (§7.7) ----
  // the cars an award is for
  const awardFilter = (a: SF.RallyAward): SF.RallyFilter => ({ classId: a.filter.classId, tag: a.filter.tag, club: a.filter.club, rtr: a.filter.rtr }); // prettier-ignore
  // the stages an award is about (all of them, one surface or one stage)
  const awardStages = (event: Ev, a: SF.RallyAward) =>
    event.stages.filter(s => (!a.filter.stage || s.stage === a.filter.stage) && (!a.filter.surface || s.surface === a.filter.surface));
  // The places of the cars of an award. On one surface or one stage only those stages are added up, as if they were the whole rally; an exclusion on
  // another stage still counts, because it takes the car out of the rally.
  function awardRows(event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg, a: SF.RallyAward): Row[] {
    const rs = results(event, runs, cfg),
      stages = awardStages(event, a),
      opts = { filter: awardFilter(a) };
    if (!stages.length) return [];
    if (stages.length === event.stages.length) return ranked(event, rs, cfg, opts).rows.filter(r => r.pos !== null);
    const part = { ...event, stages, rotation: null, powerStage: event.powerStage ?? event.stages[event.stages.length - 1].stage },
      mine = rs.filter(r => r.status === 'EXC' || stages.some(s => s.stage === r.stage));
    return ranked(part, mine, { ...cfg, groups: { ...cfg.groups, mode: 'none' } }, opts).rows.filter(r => r.pos !== null);
  }
  function awards(
    event: Ev,
    runs: readonly (Result | SF.RallyRunLike)[],
    cfg: Cfg,
    list: readonly SF.RallyAward[] = cfg.awards
  ): SF.RallyAwardResult[] {
    const rs = results(event, runs, cfg),
      overall = new Map(ranked(event, rs, cfg).rows.map(r => [r.entryId, r.overallPos])),
      posOf = (entryId: string) => overall.get(entryId) ?? null; // (in the whole rally, whatever the award is about)
    return list
      .filter(a => a.on)
      .map(a => {
        const f = awardFilter(a),
          rows = awardRows(event, rs, cfg, a),
          stages = awardStages(event, a).map(s => s.stage);
        const base = { id: a.id, label: a.label, rule: a.rule, cars: inIt(event).filter(e => matches(e, f)).length, second: null };
        const win = (r: Row, more: Partial<SF.RallyAwardResult['winners'][number]> = {}) => ({
          entryId: r.entryId,
          us: r.totalUs as number | null,
          count: null as number | null,
          stage: null as number | null,
          pos: posOf(r.entryId),
          ...more
        });
        if (a.rule === 'lowestTotal') {
          const winners = rows.filter(r => r.pos === 1 && r.block === '').map(r => win(r)),
            next = rows.find(r => r.block === '' && r.pos! > 1);
          return {
            ...base,
            winners,
            second: next && next.gapUs !== null ? { entryId: next.entryId, us: next.totalUs, gapUs: next.gapUs } : null
          };
        }
        if (a.rule === 'fewestNotes') {
          const notes = (id: string) =>
            rs.filter(r => r.entryId === id && stages.includes(r.stage)).reduce((n, r) => n + (r.notes?.length || 0), 0);
          const first = rows.filter(r => r.block === '').sort((x, y) => notes(x.entryId) - notes(y.entryId) || x.pos! - y.pos!)[0];
          const winners = first
            ? rows
                .filter(r => r.block === '' && r.pos === first.pos && notes(r.entryId) === notes(first.entryId))
                .map(r => win(r, { count: notes(r.entryId) }))
            : [];
          return { ...base, winners };
        }
        const per = stages.map(s => stageRows(event, rs, cfg, s, f).filter(r => r.status === 'ok'));
        if (a.rule === 'mostStageWins') {
          const wins = new Map<string, number[]>();
          per.forEach((list, i) => {
            for (const r of list) if (r.pos === 1) wins.set(r.entryId, [...(wins.get(r.entryId) || []), stages[i]]);
          });
          const most = Math.max(0, ...[...wins.values()].map(l => l.length));
          const winners = [...wins].filter(([, l]) => l.length === most).map(([entryId]) => entryId);
          const place = (id: string) => posOf(id) ?? Infinity;
          return {
            ...base,
            winners: winners
              .sort((x, y) => place(x) - place(y))
              .map(entryId => ({ entryId, us: null, count: most, stage: null, pos: posOf(entryId), stages: wins.get(entryId)! }))
          };
        }
        const all = per.flatMap((l, i) => l.map(r => ({ r, stage: stages[i] }))).sort((x, y) => x.r.us! - y.r.us!),
          next = all.find(x => x.r.us! > all[0].r.us!);
        return {
          ...base,
          winners: all
            .filter(x => x.r.us === all[0].r.us)
            .map(x => ({ entryId: x.r.entryId, us: x.r.us, count: null, stage: x.stage, pos: posOf(x.r.entryId) })),
          second: next ? { entryId: next.r.entryId, us: next.r.us!, gapUs: next.r.us! - all[0].r.us! } : null
        };
      });
  }

  // ---- the Director's final check (§7.8) ----
  function finalCheck(event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg, opts: { nowWall: number }): SF.RallyCheckLine[] {
    const rs = results(event, runs, cfg),
      has = rs.filter(Rot.hasResult),
      items: SF.RallyCheckLine[] = [];
    const n = (k: number, one: string, many = one + 's') => `${k} ${k === 1 ? one : many}`;
    const add = (id: string, level: 'block' | 'look', count: number, text: string, okText: string, runIds: string[] = []) =>
      items.push({ id, level: count ? level : 'ok', text: count ? text : okText, count, runIds });
    const ids = (list: readonly Result[]) => list.map(r => r.runId);

    const open = Event.openRuns(event, rs),
      total = open.length + has.length;
    add('noResult', 'block', open.length, `${n(open.length, 'run')} without a result.`, `${total} of ${total} runs have a result.`, open.map(x => `${x.entryId}@${x.stage}`)); // prettier-ignore
    const wait = has.filter(r => r.accepted === false);
    add('unaccepted', 'block', wait.length, `${n(wait.length, 'run')} not accepted yet.`, 'Every run is accepted.', ids(wait));

    const protests = event.protests.filter(p => p.open),
      gone = excluded(rs), // (an excluded car has no time a penalty could change)
      pending = event.entries.flatMap(e => (e.checkIn === 'in' && !gone.has(e.entryId) ? e.pending || [] : []));
    add(
      'protests',
      'block',
      protests.length,
      `${n(protests.length, 'open protest')}.`,
      'No open protests.',
      protests.flatMap(p => p.runId || [])
    );
    add('penalties', 'block', pending.length, `${n(pending.length, 'penalty', 'penalties')} not given to a run yet.`, 'No open penalties.');
    const end = windowEnd(event, cfg),
      openWindow = cfg.results.protestMin > 0 && (end === null || opts.nowWall < end);
    add(
      'protestWindow',
      'block',
      openWindow ? 1 : 0,
      end === null
        ? `The protest time (${cfg.results.protestMin} min) starts after the last run.`
        : `The protest time is open for ${n(Math.ceil((end - opts.nowWall) / MIN), 'more minute', 'more minutes')}.`,
      'The protest time is over.'
    );

    if (cfg.control.scrutineering) {
      const ran = new Set(has.map(r => r.entryId)),
        cars = event.entries.filter(e => e.checkIn !== 'notYet' && e.checkIn !== 'dns');
      const bad = cars.filter(e => ran.has(e.entryId) && Event.scrutState(e) !== 'passed');
      add('scrutineering', 'look', bad.length, `${n(bad.length, 'car')} ran without passing scrutineering: ${bad.map(e => e.no).join(', ')}.`, `${cars.length} of ${cars.length} cars passed scrutineering.`); // prettier-ignore
    }
    const manual = has.filter(r => r.marks?.M);
    add('manual', 'look', manual.length, `${n(manual.length, 'manual time')}.`, 'No manual times.', ids(manual));
    const changed = has.filter(r => r.marks?.R || r.marks?.edited || r.penalties?.some(p => p.removed));
    add('changes', 'look', changed.length, `${n(changed.length, 'run')} with a re-run, an edit or a removed penalty.`, 'No re-runs or edits.', ids(changed)); // prettier-ignore
    const rows = standings(event, rs, cfg).rows,
      tied = rows.filter(r => r.tie),
      groups = new Set(tied.map(r => [r.entryId, ...r.tie!.with].sort().join()));
    add('ties', 'look', groups.size, `${n(groups.size, 'tie')} decided by the rulebook.`, 'No ties.');
    const max = has.filter(r => r.status === 'MT' || r.status === 'DNS');
    add('maxTimes', 'look', max.length, `${n(max.length, 'max time or DNS', 'max times or DNS')}.`, 'No max times and no DNS.', ids(max));
    return items;
  }
  // Publishes the result: refused while the final check blocks it. Gives the locked event, the audit line and the final standings.
  function publish(event: Ev, runs: readonly (Result | SF.RallyRunLike)[], cfg: Cfg, who: SF.RallyWho) {
    const items = finalCheck(event, runs, cfg, { nowWall: who.wall }),
      done = Event.publish(event, items, who);
    if ('error' in done) return { ...done, items };
    return { ...done, items, standings: standings(done.event, runs, cfg) };
  }

  const api = {
    stageTime,
    timed,
    results,
    counted,
    places,
    stageResults,
    compared,
    standings,
    history,
    gapText,
    stampOf,
    matrix,
    canBest,
    isBest,
    stageBests,
    awardRows,
    awards,
    finalCheck,
    publish
  };
  root.RallyStandings = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyStandings: typeof RallyStandingsLib;
