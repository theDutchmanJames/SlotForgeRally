// The rally frame (SlotForge Rally): everything the screens show of a rally at one moment, as plain data (types/renderer/rally-frame.d.ts). It is read
// from the hall engine and what stands beside it (records, championship, hardware) and drawn by the rally widgets on the main window, the live windows
// and the LAN pages.
//
// create(source).frame(nowUs) gives the frame. What did not change stays the same object and keeps its rev, so asking often costs little; diff() makes a
// small patch of two frames and apply() puts it on a copy elsewhere. While a car drives nothing changes: a screen works the running time out from
// startUs with clockUs(), leftUs() and lights(). The green light is never sent ahead of time: the frame says when the countdown began, not when it ends.
const RallyFrameLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const R: typeof RallyRunLib = node ? require!('./rally/run.js') : root.RallyRun;
  const K: typeof RallyCorrectionsLib = node ? require!('./rally/corrections.js') : root.RallyCorrections;
  const Choices: typeof HallChoicesLib = node ? require!('./hall/hallchoices.js') : root.HallChoices;
  const Ev: typeof RallyEventLib = node ? require!('./rally/event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('./rally/rotation.js') : root.RallyRotation;
  const St: typeof RallyStandingsLib = node ? require!('./rally/standings.js') : root.RallyStandings;
  const Ch: typeof RallyChampLib = node ? require!('./rally/championship.js') : root.RallyChamp;
  const Game: typeof RallyGameLib = node ? require!('./rallygame.js') : root.RallyGame;
  type Frame = SF.RallyFrame;
  type Stage = SF.RallyFrameStage;
  const COLOURS = ['#2f9fc5', '#76a747', '#e08a2e', '#9b7be0', '#d65a8a', '#3fb0a8', '#c9a227', '#5b8def'];
  const FEED_MAX = 40;
  const HEX = /^#[0-9a-f]{3,8}$/i;
  const colourOf = (c: unknown, i: number) => (typeof c === 'string' && HEX.test(c) ? c : COLOURS[i % COLOURS.length]);

  // ---- the same value again keeps its object ----
  function same(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false;
    const x = a as Record<string, unknown>,
      y = b as Record<string, unknown>,
      keys = Object.keys(x);
    return keys.length === Object.keys(y).length && keys.every(k => k in y && same(x[k], y[k]));
  }
  const keep = <T>(old: T | undefined, now: T): T => (old !== undefined && same(old, now) ? old : now);

  // ---- the timing points of a stage ----
  interface Point {
    key: string;
    label: string;
    kind: 'split' | 'lap' | 'finish';
    lap: number;
    k: number;
  }
  function pointsOf(cfg: SF.RallyStageCfg): Point[] {
    const rc = S.runCfg(cfg),
      out: Point[] = [];
    if (rc.kind === 'p2p') {
      if (rc.splitsUsed) for (let k = 1; k <= rc.splits; k++) out.push({ key: `L1S${k}`, label: `Split ${k}`, kind: 'split', lap: 1, k });
      return [...out, { key: 'F', label: 'Finish', kind: 'finish', lap: 1, k: 0 }];
    }
    // (many laps with beams on the way as well: the laps are enough)
    const beams = rc.kind === 'loop' && rc.splitsUsed && rc.laps * (rc.splits + 1) <= 12 ? rc.splits : 0;
    for (let lap = 1; lap <= rc.laps; lap++) {
      for (let k = 1; k <= beams; k++) out.push({ key: `L${lap}S${k}`, label: `L${lap} S${k}`, kind: 'split', lap, k });
      const last = lap === rc.laps;
      out.push({ key: last ? 'F' : `L${lap}`, label: `L${lap}`, kind: last ? 'finish' : 'lap', lap, k: 0 });
    }
    return out;
  }
  // the time of a result at a point (its own list of splits and lap lines)
  function atPoint(r: SF.RallyResult, p: Point, rc: SF.RallyRunCfg): number | null {
    if (p.kind === 'split') return r.splits?.[(p.lap - 1) * rc.splits + p.k - 1] ?? null;
    return r.laps?.[rc.kind === 'crossover' ? p.lap * 2 - 1 : p.lap - 1]?.cumUs ?? null;
  }

  const BUSY: SF.RallyDeskState[] = [
    'Running',
    'Countdown',
    'JumpStart',
    'Ready',
    'Practice',
    'CarCalled',
    'Void',
    'Finished',
    'MaxTime',
    'DNF',
    'Idle',
    'Closed'
  ];

  // ---- what changed on a stage, and when ----
  const KIND: Record<SF.RallyDeskState, SF.RallyFrameChange> = {
    Idle: 'idle',
    CarCalled: 'call',
    Practice: 'practice',
    Ready: 'ready',
    Countdown: 'countdown',
    JumpStart: 'jump',
    Running: 'start',
    Finished: 'finish',
    MaxTime: 'maxTime',
    DNF: 'dnf',
    Void: 'void',
    Closed: 'closed'
  };

  function create(src: SF.RallyFrameSource) {
    const hall = src.hall;
    let last: Frame | null = null,
      rev = 0;
    // the part that only the event, the results, the records and the championship change
    type Wide = Pick<Frame, 'timing' | 'classes' | 'cars' | 'rotation' | 'standings' | 'cells' | 'awards' | 'champ' | 'feed'> & {
      key: unknown[];
      stageRows: Map<number, SF.RallyStageRow[]>;
      open: Map<number, number>;
      place: Map<string, SF.RallyStandingRow>;
      points: Map<number, Point[]>;
    };
    let wide: Wide | null = null;
    const accepted = new Map<string, number | null>(), // when a run was accepted, by run and attempt
      changes = new Map<number, { sig: string; n: number; kind: SF.RallyFrameChange; us: number }>();

    // ---- the hall as a whole ----
    function wideOf(): Wide {
      const event = hall.event(),
        cfg = hall.cfg(),
        rs = hall.results(),
        audit = hall.audit(),
        champ = src.championship?.() ?? null,
        pics = src.pictures?.() ?? null,
        people = src.people?.() ?? null,
        art = src.art?.() ?? null;
      const key = [event, cfg, rs, audit.length, audit.filter(a => a.undoneBy).length, champ, pics, people, art];
      if (wide && key.every((k, i) => k === wide!.key[i])) return wide;
      const stageRows = new Map(event.stages.map(s => [s.stage, St.stageResults(event, rs, cfg, s.stage)])),
        open = new Map<number, number>();
      for (const o of Ev.openRuns(event, rs)) open.set(o.stage, (open.get(o.stage) || 0) + 1);
      const table = St.standings(event, rs, cfg),
        place = new Map(table.rows.map(r => [r.entryId, r]));
      const row = (r: SF.RallyStandingRow): SF.RallyFrameRow => ({
        entryId: r.entryId,
        label: r.label,
        pos: r.pos,
        block: r.block,
        status: r.status,
        totalUs: r.totalUs,
        soFarUs: r.soFarUs,
        gapUs: r.gapUs,
        frontUs: r.gapFrontUs,
        progress: r.progress,
        done: r.done,
        classPos: r.classPos,
        tie: r.tie ? r.tie.decidedBy : null
      });
      const lists = (ids: string[], f: (id: string) => SF.RallyFilter) =>
        Object.fromEntries(ids.map(id => [id, St.standings(event, rs, cfg, { filter: f(id) }).rows.map(row)]));
      const cars: Record<string, SF.RallyFrameCar> = {};
      // (an entry of an older rally has no club)
      const tagsOf = (e: SF.RallyEntry & { club?: string }) => {
        const tags = e.tags.filter(t => t !== 'junior');
        return { ...(tags.length ? { tags } : {}), ...(e.club ? { club: e.club } : {}) };
      };
      for (const e of event.entries)
        cars[e.entryId] = {
          no: e.no,
          name: e.driverName || e.driverId,
          car: e.carName || '',
          classId: e.classId,
          group: e.groupId,
          junior: e.tags.includes('junior'),
          ...tagsOf(e),
          rtr: e.rtr,
          second: event.entries.some(x => x.driverId === e.driverId && x.no < e.no),
          ...(pics?.[e.entryId] ? { picture: pics[e.entryId] } : {}),
          ...people?.[e.entryId]
        };
      const cells = Object.fromEntries(
        event.entries.map(e => [
          e.entryId,
          event.stages.map((s): SF.RallyFrameCell => {
            const r = stageRows.get(s.stage)!.find(x => x.entryId === e.entryId);
            return {
              us: r?.us ?? null,
              status: r?.status ?? null,
              pos: r?.pos ?? null,
              win: r?.pos === 1 && r.status === 'ok',
              classWin: r?.classPos === 1 && r.status === 'ok',
              M: !!r?.marks.M,
              R: !!r?.marks.R,
              penaltyUs: (r?.result.penalties || []).reduce((n, p) => n + (p.removed || p.counted === false ? 0 : p.us), 0),
              ...fxOf(r?.result.effects)
            };
          })
        ])
      );
      wide = {
        key,
        stageRows,
        open,
        place,
        points: new Map(event.stages.map(s => [s.stage, pointsOf(hall.cfgOf(s.stage))])),
        timing: { dp: cfg.timing.dp, display: cfg.timing.display, longTimes: cfg.timing.longTimes, clockFromMin: cfg.timing.clockFromMin, ...(src.zoneMin ? { zoneMin: src.zoneMin } : {}) }, // prettier-ignore
        classes: event.classes.map((c, i) => ({
          id: c.id,
          name: c.name,
          colour: colourOf(c.colour, i + 5),
          cars: event.entries.filter(e => e.classId === c.id && e.checkIn !== 'notYet').length,
          ...(art?.classes[c.id] ? { badge: art.classes[c.id] } : {})
        })),
        cars,
        cells,
        standings: {
          overall: table.rows.map(row),
          blocks: table.blocks,
          classes: lists(event.classes.map(c => c.id), classId => ({ classId })), // prettier-ignore
          groups: lists(event.groups.map(g => g.id), groupId => ({ groupId })), // prettier-ignore
          places: St.history(event, rs, cfg)
        },
        rotation: rotationOf(event, cfg),
        awards: awardsOf(event, rs, cfg),
        champ: champOf(event, rs, cfg, champ),
        feed: feedOf(rs, audit, stageRows)
      };
      return wide;
    }

    function rotationOf(event: SF.RallyEvent, cfg: SF.RallyCfg): Frame['rotation'] {
      const rot = event.rotation;
      if (!rot || cfg.groups.mode === 'none' || cfg.groups.mode === 'free') return null;
      const slot = event.slot,
        over = event.state === 'final' || event.state === 'provisional';
      return {
        groups: event.groups.map(g => ({
          id: g.id,
          drivers: g.driverIds.map(d => event.entries.find(e => e.driverId === d)?.driverName || d),
          cars: event.entries.filter(e => e.groupId === g.id).length,
          cells: rot.cells.map((c, i) => ({
            slot: i + 1,
            stage: c[g.id] ?? null,
            state: over || i + 1 < slot ? 'done' : i + 1 === slot ? 'now' : i === slot ? 'next' : 'later',
            startWall: Rot.slotTimes(event, i + 1, cfg).startWall
          }))
        }))
      };
    }

    // (while the groups have run other stages the engine names no winner outside the first block: the screens show who leads now)
    function awardsOf(event: SF.RallyEvent, rs: SF.RallyResult[], cfg: SF.RallyCfg): Frame['awards'] {
      return St.awards(event, rs, cfg).map(a => {
        const rule = cfg.awards.find(x => x.id === a.id)!;
        let winners = a.winners.map(w => ({ entryId: w.entryId, us: w.us, count: w.count, stage: w.stage })),
          second = a.second ? { entryId: a.second.entryId, gapUs: a.second.gapUs } : null;
        if (!winners.length && a.rule === 'lowestTotal') {
          const rows = St.awardRows(event, rs, cfg, rule),
            top = rows[0],
            next = rows.find(r => r.block === top?.block && r.pos! > top.pos!);
          if (top) winners = rows.filter(r => r.block === top.block && r.pos === top.pos).map(r => ({ entryId: r.entryId, us: r.totalUs, count: null, stage: null })); // prettier-ignore
          if (next?.gapUs) second = { entryId: next.entryId, gapUs: next.gapUs };
        }
        const done = winners[0] ? wideDone(rs, winners[0].entryId) : 0;
        return { id: a.id, label: a.label, rule: a.rule, winners, second, done };
      });
    }
    // (a car that did not come stands in the rows, and has no run)
    const ranIn = (rows: readonly SF.RallyStageRow[]) => rows.filter(r => Rot.isRun(r.result)).length;
    const wideDone = (rs: SF.RallyResult[], id: string) => rs.filter(r => r.entryId === id && Rot.hasResult(r)).length;

    function champOf(
      event: SF.RallyEvent,
      rs: SF.RallyResult[],
      cfg: SF.RallyCfg,
      c: ReturnType<NonNullable<SF.RallyFrameSource['championship']>>
    ): Frame['champ'] {
      if (!c || !event.championship || (Ev.imaginary(event, rs) && !c.champ.simulated)) return null; // (a rally with imaginary cars never counts for a real one)
      const n = Ch.roundNo(c.champ, event);
      if (n === null) return null;
      const rules = c.cfg || cfg,
        before = c.rounds.filter(r => r.n !== n);
      // (as it would stand if this result were final)
      const now = [
        ...before,
        {
          ...Ch.round({ ...event, championship: { ...event.championship, round: n } }, rs, Ch.roundCfg(cfg, rules), c.champ),
          n,
          provisional: false
        }
      ];
      const nameOf = (id: string) => c.names?.[id] || event.entries.find(e => e.driverId === id)?.driverName || id;
      const list = (opts: { classId?: string }): SF.RallyFrameChampRow[] => {
        const old = before.length ? Ch.standings(c.champ, before, rules, opts).rows : [];
        return Ch.standings(c.champ, now, rules, opts).rows.map(r => {
          const was = old.find(x => x.id === r.id),
            own = event.entries.filter(e => e.driverId === r.id);
          return {
            id: r.id,
            name: nameOf(r.id),
            pos: r.pos,
            move: was ? was.pos - r.pos : null,
            add: r.cells.find(x => x.n === n)?.pts ?? 0,
            total: r.total,
            gap: r.gap,
            ...(own.length ? { cars: own.map(e => e.entryId) } : {})
          };
        });
      };
      return {
        name: c.champ.name,
        round: n,
        rounds: c.champ.rounds.length,
        bestN: rules.champ.bestN,
        bonus: rules.powerStage.on ? rules.powerStage.points : [],
        drivers: rules.champ.perClass ? [] : list({}),
        classes: rules.champ.perClass ? Object.fromEntries(event.classes.map(x => [x.id, list({ classId: x.id })])) : {}
      };
    }

    function feedOf(rs: SF.RallyResult[], audit: SF.RallyAuditEntry[], rows: Map<number, SF.RallyStageRow[]>): SF.RallyFrameFeed[] {
      const out: SF.RallyFrameFeed[] = [];
      for (const r of rs) {
        if (!Rot.hasResult(r) || r.wall === undefined) continue;
        const row = rows.get(r.stage)?.find(x => x.entryId === r.entryId),
          at = { id: 'r' + r.runId, wall: r.wall, stage: r.stage, entryId: r.entryId };
        if (r.status === 'ok')
          out.push({ ...at, kind: r.marks?.M ? 'manual' : 'finish', us: row?.us ?? null, text: !r.marks?.M ? '' : r.marks.typed ? 'stopwatch time' : 'timed by hand', ...(row && isBest(row, rows.get(r.stage)!) ? { stageBest: true } : {}) }); // prettier-ignore
        else if (r.status === 'MT') out.push({ ...at, kind: 'maxTime', us: row?.us ?? null, text: REASON[r.reason || ''] || '' });
        else out.push({ ...at, kind: r.status === 'DNS' ? 'dns' : 'dnf', us: null, text: REASON[r.reason || ''] || '' });
      }
      for (const a of audit) {
        if (a.undoneBy || a.action === 'undo' || !a.runId) continue;
        const at = { id: a.id, wall: a.wall, stage: a.stage ?? null, entryId: a.entryId ?? null, us: null };
        if (a.action === 'void') out.push({ ...at, kind: 'rerun', text: a.reason });
        else if (a.action === 'penalty' || a.action === 'removePenalty') {
          const run = hall.runs().find(r => r.runId === a.runId),
            c = run?.corrections.find(x => x.id === a.correctionId),
            p = rs.find(r => r.runId === a.runId)?.penalties?.find(x => x.id === (a.action === 'penalty' ? c?.id : c?.value)),
            words = p
              ? `${p.label.toLowerCase()}${p.us ? ` ${p.us < 0 ? '−' : '+'}${Math.round(Math.abs(p.us) / 10000) / 100} s` : ''}`
              : 'penalty';
          // (a run without a result yet has its penalty only in the decision)
          const v = a.action === 'penalty' ? (c?.value as { us?: number; label?: string } | undefined) : undefined,
            us = p?.us ?? v?.us ?? 0,
            label = p?.label || v?.label || 'Penalty';
          const cost = us > 0 ? { cost: { us, why: /^penalty$/i.test(label) ? a.reason || label : label } } : {};
          out.push({ ...at, kind: a.action === 'penalty' ? 'penalty' : 'penaltyOff', text: a.action === 'penalty' ? words : words + ' removed', ...cost }); // prettier-ignore
        } else if (a.action === 'editTime') out.push({ ...at, kind: 'edit', text: 'time changed' });
      }
      return out.sort((a, b) => b.wall - a.wall || (a.id < b.id ? 1 : -1)).slice(0, FEED_MAX);
    }

    // ---- one result, with every place it gives ----
    // the best of these cars (the rulebook can leave out the times made by hand)
    const isBest = (row: SF.RallyStageRow, among: readonly SF.RallyStageRow[]) => St.isBest(row, among, hall.cfg());
    // the mark of the game systems on a cell of the matrix: what counts, else what is only shown
    function fxOf(list: readonly SF.RallyEffect[] | undefined): Pick<SF.RallyFrameCell, 'fx'> {
      const counted = list?.filter(e => e.counted) || [],
        of = counted.length ? counted : list || [];
      if (!of.length) return {};
      return { fx: { how: counted.length ? 'count' : 'show', us: of.reduce((n, e) => n + e.us, 0), label: [...new Set(of.map(e => e.label))].join(', ') } }; // prettier-ignore
    }
    // the game systems: read again when the event, the results or the cars on the desks change
    let played: { key: unknown[]; game: SF.RallyFrameGame | null } | null = null;
    function gameOf(event: SF.RallyEvent, cfg: SF.RallyCfg, view: SF.RallyHallView): SF.RallyFrameGame | null {
      if (!Game.isOn(cfg)) return null;
      const results = hall.results(),
        desks = view.desks.filter(d => d.entryId && d.state !== 'Idle').map(d => `${d.entryId}@${d.stage}`),
        key = [event, cfg, results, desks.join()];
      if (played && key.every((k, i) => k === played!.key[i])) return played.game;
      const tried = new Set(hall.runs().filter(r => r.attempts.length).map(r => r.runId)); // prettier-ignore
      played = { key, game: Game.screen({ event, cfg, results, called: (id, stage) => desks.includes(`${id}@${stage}`) || tried.has(`${id}@${stage}`) }) }; // prettier-ignore
      return played.game;
    }

    function resultOf(entryId: string, stage: number, w: Wide, base: number, first: boolean, nowUs: number): SF.RallyFrameResult | null {
      const rows = w.stageRows.get(stage) || [],
        row = rows.find(r => r.entryId === entryId);
      if (!row) return null;
      const r = row.result as SF.RallyResult & { attempt?: number | null },
        event = hall.event(),
        info = event.stages.find(s => s.stage === stage)!,
        rec = hall.runs().find(x => x.runId === r.runId),
        a = rec?.attempts.find(x => x.n === rec.counting),
        others = rows.filter(x => x.entryId !== entryId && x.status === 'ok' && x.us !== null),
        best = others[0],
        ofClass = others.find(x => x.classId === row.classId),
        place = w.place.get(entryId),
        ok = row.status === 'ok' && row.us !== null,
        real = ok && !Ev.imaginary(event, hall.results()),
        stageBest = ok && isBest(row, rows),
        classBest =
          ok &&
          isBest(
            row,
            rows.filter(x => x.classId === row.classId)
          );
      const records = recordsOf(info.id),
        pb = pbOf(entryId, info.id);
      // (the book has times as they were measured: a bonus of the game systems breaks no record)
      const raceUs = Math.max(row.us ?? 0, r.measuredUs ?? 0),
        // (the same driver was faster tonight with another car)
        beaten =
          pb !== undefined && others.some(x => St.canBest(x, hall.cfg()) && x.us! < row.us! && driverOf(x.entryId) === driverOf(entryId));
      const endUs = r.wall === undefined ? null : Math.round((r.wall - base) * 1000),
        key = `${r.runId}|${rec?.counting ?? 0}`;
      if (r.accepted === false) accepted.delete(key);
      else if (!accepted.has(key)) accepted.set(key, first ? endUs : nowUs);
      return {
        entryId,
        status: row.status,
        us: row.us,
        measuredUs: r.measuredUs,
        penalties: (r.penalties || []).filter(p => p.source !== 'plugin' || p.counted !== false).map(p => ({ label: p.label, us: p.us, removed: !!p.removed })), // prettier-ignore
        effects: (r.effects || []).filter(e => e.counted).map(e => ({ label: e.label, us: e.us, kind: e.kind })),
        ...(r.effects?.some(e => !e.counted) ? { shown: r.effects.filter(e => !e.counted).map(e => ({ label: e.label, us: e.us, kind: e.kind })) } : {}), // prettier-ignore
        pos: row.pos,
        classPos: row.classPos,
        of: ranIn(rows),
        gapUs: row.us !== null && best ? row.us - best.us! : null,
        gapTo: best?.entryId ?? null,
        classGapUs: row.us !== null && ofClass ? row.us - ofClass.us! : null,
        overall: place?.label ?? '',
        overallGapUs: place?.gapUs ?? null,
        M: row.marks.M,
        ...(r.marks?.typed ? { typed: true as const } : {}),
        R: row.marks.R,
        edited: row.marks.edited,
        stageBest,
        classBest,
        record: real && stageBest && !!records.overall && raceUs < records.overall.us, // (not when another car was faster still tonight)
        classRecord: real && classBest && !!records.classes[row.classId] && raceUs < records.classes[row.classId].us,
        pb: pb === undefined ? null : real && St.canBest(row, hall.cfg()) && raceUs < pb && !beaten,
        pbUs: pb ?? null,
        reason: r.reason ?? null,
        stoppedUs: a?.cut && a.cut.why !== 'maxTime' && a.timing?.startUs != null ? Math.max(0, a.cut.us - a.timing.startUs) : null,
        accepted: r.accepted !== false,
        endUs,
        acceptedUs: accepted.get(key) ?? null
      };
    }
    const driverOf = (entryId: string) => hall.event().entries.find(e => e.entryId === entryId)?.driverId;
    const pbOf = (entryId: string, stageId: string) => src.pbs?.()[`${driverOf(entryId)}|${stageId}`];
    function recordsOf(stageId: string) {
      const list = (src.records?.() || []).filter(r => r.stageId === stageId),
        plain = ({ us, name, car, classId, date }: SF.RallyRecordIn): SF.RallyFrameRecord => ({ us, name, car, classId, ...(date ? { date } : {}) }); // prettier-ignore
      const best = (xs: typeof list) => xs.reduce<SF.RallyRecordIn | null>((a, r) => (!a || r.us < a.us ? r : a), null),
        all = best(list);
      const classes: Record<string, SF.RallyFrameRecord> = {};
      for (const id of new Set(list.map(r => r.classId))) classes[id] = plain(best(list.filter(r => r.classId === id))!);
      return { overall: all ? plain(all) : null, classes };
    }

    // a standing start whose sensor has not seen the car leave: only where that sensor (not a key) saw another car leave, so a stage without one is never told
    function waits(d: SF.RallyHallDeskView): boolean {
      const run = hall.cfgOf(d.stage).run;
      if (run.startType !== 'standing' || d.timing?.departureUs != null || (d.timing && R.points(d.timing).length)) return false;
      if (run.standingLine !== 'behind' && !hall.event().stages.find(s => s.stage === d.stage)?.startFinish) return false;
      return hall.runs().some(x => x.stage === d.stage && x.attempts.some(a => a.timing?.departureUs != null && a.raw.some(c => c.tUs === a.timing!.departureUs && c.source !== 'keyboard'))); // prettier-ignore
    }
    // ---- the run on a stage now ----
    function runOf(d: SF.RallyHallDeskView, w: Wide, result: SF.RallyFrameResult | null): SF.RallyFrameRun | null {
      if (!d.entryId) return null;
      const t = d.timing,
        p = d.practice,
        plan = w.points.get(d.stage)!,
        running = d.state === 'Running',
        ended = !running && !!result && ['Finished', 'MaxTime', 'DNF'].includes(d.state),
        a =
          d.commands.includes('startWas') &&
          hall
            .runs()
            .find(r => r.runId === d.runId)
            ?.attempts.find(x => x.n === d.attempt),
        first = a ? R.firstOf(a, hall.cfgOf(d.stage)) : null;
      const cum = new Map(t ? R.points(t).map(x => [x.key, x.cumUs]) : []),
        gaps = new Map(d.live?.leader?.points.map(x => [x.key, x.deltaUs]) || []),
        classGaps = new Map(d.live?.classLeader?.points.map(x => [x.key, x.deltaUs]) || []);
      // (a stage without splits, its times typed: the finish is still there)
      if (ended && result!.status === 'ok' && !cum.has('F') && result!.measuredUs !== null) cum.set('F', result!.measuredUs);
      if (ended && result!.status === 'ok' && result!.gapUs !== null && !gaps.has('F')) gaps.set('F', result!.gapUs);
      let before: Point | null = null,
        open = running;
      const points = plan.map((x): SF.RallyFramePoint => {
        const us = cum.get(x.key) ?? null,
          line = x.kind !== 'split' && plan.length > 1 && plan.some(y => y.kind === 'lap'),
          prev = line ? before : null,
          from = line ? (prev ? (cum.get(prev.key) ?? null) : 0) : null,
          gap = gaps.get(x.key) ?? null,
          prevGap = prev ? (gaps.get(prev.key) ?? null) : 0;
        const state = us !== null ? 'done' : open ? 'run' : 'todo';
        if (us === null) open = false;
        if (line) before = x;
        return {
          key: x.key,
          label: x.label,
          kind: x.kind,
          us,
          lapUs: line && us !== null && from !== null ? us - from : null,
          gapUs: gap,
          lapGapUs: line && gap !== null && prevGap !== null ? gap - prevGap : null,
          classGapUs: classGaps.get(x.key) ?? null,
          state
        };
      });
      const live = d.live,
        passed = live?.leader?.points[live.leader.points.length - 1];
      const lapLine = [...points].reverse().find(x => x.kind === 'lap' && x.us !== null);
      return {
        entryId: d.entryId,
        attempt: d.attempt,
        jumps: d.jumps,
        clock:
          ended && result!.measuredUs !== null
            ? { mode: 'hold', startUs: null, us: result!.us ?? result!.measuredUs }
            : ended && result!.stoppedUs !== null
              ? { mode: 'hold', startUs: null, us: result!.stoppedUs }
              : running && t?.startUs != null
                ? { mode: 'run', startUs: t.startUs, us: null }
                : p?.inRun && p.startUs !== null
                  ? { mode: 'run', startUs: p.startUs, us: null }
                  : { mode: 'zero', startUs: null, us: null },
        lap: Math.min(d.lap, Math.max(1, d.laps)),
        laps: d.laps,
        pbUs: result?.pbUs ?? pbOf(d.entryId, hall.event().stages.find(s => s.stage === d.stage)?.id ?? '') ?? null,
        lapStartUs: running && t?.startUs != null ? t.startUs + (lapLine?.us ?? 0) : null,
        ...(running && waits(d) ? { waits: true as const } : {}),
        points: d.state === 'Practice' ? [] : points,
        projected:
          running && live?.projectedPos != null && live.projectedUs !== null && live.leader && passed
            ? {
                pos: live.projectedPos,
                classPos: live.projectedClassPos,
                us: live.projectedUs,
                gapUs: live.leader.deltaUs!,
                classGapUs: live.classLeader?.deltaUs ?? null,
                at: plan.find(x => x.key === passed.key)?.label || passed.key.replace(/S(\d+)$/, ' S$1'),
                leader: live.leader.entryId
              }
            : null,
        result,
        ...(first ? { first } : {})
      };
    }

    // One stage each, also when two cars are on it at once (a lane each): then it is the lane where most is going on, with both of them in `lanes`.
    function joined(all: Stage[]): Stage[] {
      return all.flatMap(s => {
        if (!s.lane) return [s];
        if (s.lane !== 1) return [];
        const lanes = all.filter(x => x.stage === s.stage),
          busy = lanes.reduce((a, b) => (BUSY.indexOf(b.state) < BUSY.indexOf(a.state) ? b : a));
        // (what happened last on either lane is what happened on the stage; the counter goes on with both)
        const newest = lanes.reduce((a, b) => (b.change.us > a.change.us ? b : a));
        return [{ ...busy, change: { ...newest.change, n: lanes.reduce((n, x) => n + x.change.n, 0) }, lanes }];
      });
    }

    // the moment a stage came into the state it is in, for the first frame (later ones see the change happen)
    function sinceUs(d: SF.RallyHallDeskView, lastEnd: number | null): number {
      const run = d.runId ? hall.runs().find(r => r.runId === d.runId) : null,
        a = run?.attempts.find(x => x.n === d.attempt),
        t = d.timing;
      if (d.state === 'Running' && t?.startUs != null) return t.startUs + (R.points(t).pop()?.cumUs ?? 0);
      if (a?.jump && d.state === 'JumpStart') return a.jump.us;
      if (a?.countdownUs !== undefined && d.state === 'Countdown') return a.countdownUs;
      if (a?.armUs !== undefined && (d.state === 'Practice' || d.state === 'Ready')) return a.armUs;
      return lastEnd ?? 0;
    }

    function stageOf(d: SF.RallyHallDeskView, i: number, w: Wide, view: SF.RallyHallView, first: boolean): Stage {
      const event = hall.event(),
        cfg = hall.cfg(),
        c = hall.cfgOf(d.stage),
        s = c.stage,
        rc = S.runCfg(c),
        rows = w.stageRows.get(d.stage)!,
        plan = w.points.get(d.stage)!.filter(p => p.kind !== 'finish'),
        base = view.wall - view.nowUs / 1000,
        n = event.stages.findIndex(x => x.stage === d.stage);
      const result = (id: string) => resultOf(id, d.stage, w, base, first, view.nowUs);
      const newest = rows
        .filter(r => r.result.wall !== undefined && r.result.reason !== 'missed')
        .reduce<SF.RallyStageRow | null>((a, r) => (!a || r.result.wall! >= a.result.wall! ? r : a), null);
      const lastRun = newest ? result(newest.entryId) : null,
        run = runOf(d, w, d.entryId ? result(d.entryId) : null);
      // the places at every point: each one's own order
      const at = plan.map(p => rows.map(r => atPoint(r.result, p, rc)));
      const placeAt = (k: number, us: number | null) => (us === null ? null : 1 + at[k].filter(x => x !== null && x < us).length);
      const bestOf = (list: SF.RallyStageRow[]) => {
        const b = list.find(r => r.status === 'ok' && r.us !== null && St.canBest(r, cfg));
        return b ? { us: b.us!, entryId: b.entryId } : null;
      };
      const passed = run ? run.points.filter(p => p.state === 'done').length : 0,
        sig = [d.state, d.entryId, d.attempt, passed, run?.lap, run?.result?.us].join('|'),
        was = changes.get(i);
      let ch = was;
      if (!was || was.sig !== sig) {
        const kind = d.state === 'Running' && passed ? 'split' : KIND[d.state];
        ch = { sig, n: (was?.n ?? 0) + 1, kind, us: was ? view.nowUs : sinceUs(d, lastRun?.endUs ?? null) };
        changes.set(i, ch);
      }
      const records = recordsOf(s.id);
      let nextGroup: Stage['nextGroup'] = null;
      const gone = Rot.excluded(hall.results());
      if (!d.group && event.rotation && event.state !== 'final' && !['none', 'free'].includes(cfg.groups.mode))
        for (let k = Math.max(1, event.slot); k <= event.rotation.slots && !nextGroup; k++) {
          const g = event.rotation.groups.find(x => Rot.cellOf(event.rotation!, k, x) === d.stage);
          if (g && (k > event.slot || event.slot === 0))
            nextGroup = {
              group: g,
              slot: k,
              startWall: event.startWall === null ? null : Rot.slotTimes(event, k, cfg).startWall,
              first: Rot.orderOf(event, g, d.stage, k, cfg)
                .filter(id => !gone.has(id))
                .slice(0, 2)
            };
        }
      const marshalOf = (x: typeof d, later: Stage['nextGroup']) =>
        Rot.marshals(
          event,
          x.stage,
          later?.slot ?? Math.max(1, event.slot),
          later
            ? { order: Rot.orderOf(event, later.group, x.stage, later.slot, cfg), onStage: null, next: later.first, free: true }
            : {
                order: x.order,
                onStage: x.entryId,
                next: x.next,
                busy: view.desks.filter(o => o.stage !== x.stage && o.entryId).map(o => o.entryId!)
              },
          cfg
        );
      const attempt = d.state === 'Countdown' && d.runId ? hall.runs().find(r => r.runId === d.runId)?.attempts.find(a => a.n === d.attempt) : null; // prettier-ignore
      return {
        stage: d.stage,
        ...(d.lane ? { lane: d.lane } : {}),
        id: s.id,
        name: s.name,
        colour: colourOf(s.colour, n),
        type: s.type,
        laps: rc.laps,
        splits: rc.splitsUsed ? rc.splits : 0,
        points: plan.map(p => p.label),
        lengthM: s.lengthM,
        scale: s.scale,
        surface: s.surface,
        ...(src.art ? { picture: src.art().stages[s.id] || '' } : {}),
        startType: rc.startType,
        maxUs: rc.maxUs,
        state: d.state,
        held: d.held,
        run,
        lights: {
          how: rc.startType,
          reds: attempt?.schedule?.reds ?? c.run.lights.reds,
          startUs: attempt?.countdownUs ?? null,
          intervalUs: (attempt?.schedule?.intervalMs ?? c.run.lights.intervalMs) * 1000,
          green: d.lights.green || (d.state === 'Running' && !passed && run?.clock.startUs != null && rc.startType === 'standing' && view.nowUs - run.clock.startUs < 3000000), // prettier-ignore
          jump: d.state === 'JumpStart'
        },
        change: { n: ch!.n, kind: ch!.kind, us: ch!.us },
        last: lastRun,
        group: d.group,
        waiting: d.waiting,
        lateMin: d.late?.amber ? d.late.min : null,
        order: d.order,
        next: d.next,
        nextGroup,
        marshal: cfg.groups.marshals === 'none' ? null : marshalOf(d, nextGroup),
        runs: ranIn(rows),
        of: ranIn(rows) + (w.open.get(d.stage) || 0),
        best: bestOf(rows),
        classBest: Object.fromEntries(event.classes.map(x => [x.id, bestOf(rows.filter(r => r.classId === x.id))])),
        rows: rows.map((r, j) => ({
          entryId: r.entryId,
          pos: r.pos,
          classPos: r.classPos,
          status: r.status,
          us: r.us,
          gapUs: r.gapUs,
          at: at.map((col, k) => ({ us: col[j], pos: placeAt(k, col[j]) })),
          M: r.marks.M,
          R: r.marks.R
        })),
        record: records.overall,
        classRecords: records.classes,
        device: src.devices?.()[d.stage] ?? null,
        relay: ['on', 'off'].includes(src.devices?.()[d.stage]?.power || ''),
        ...(src.keyOf ? { key: src.keyOf(d.stage) } : {}),
        power: d.power,
        commands: d.commands
      };
    }

    function slotOf(event: SF.RallyEvent, cfg: SF.RallyCfg): Frame['slot'] {
      const rot = event.rotation;
      if (!rot || event.startWall === null || cfg.groups.mode === 'none' || cfg.groups.mode === 'free') return null;
      const n = Math.max(1, event.slot),
        t = Rot.slotTimes(event, n, cfg),
        more = n < rot.slots;
      return {
        n,
        of: rot.slots,
        startWall: t.startWall,
        endWall: t.endWall,
        nextWall: more ? Rot.slotTimes(event, n + 1, cfg).startWall : null,
        ...(n > 1 && Rot.breakAfter(event, n - 1) ? { rested: true as const } : {}),
        ...(more && Rot.breakAfter(event, n) ? { pause: Rot.breakAfter(event, n)! } : {}),
        minutes: cfg.groups.slotMin,
        moves: more
          ? rot.groups.flatMap(g => {
              const stage = Rot.cellOf(rot, n + 1, g);
              return stage === null ? [] : [{ group: g, stage }];
            })
          : []
      };
    }

    // The frame now. Nothing changed: the same object as before, only its `at` moves on.
    function frame(nowUs: number): Frame {
      const view = hall.view(nowUs),
        event = hall.event(),
        cfg = hall.cfg(),
        w = wideOf(),
        first = !last,
        old = last;
      const compared = St.compared(event, hall.results(), cfg);
      const next: Omit<Frame, 'rev' | 'at'> = {
        v: 1,
        timing: keep(old?.timing, w.timing),
        event: keep(old?.event, {
          id: event.id,
          name: event.name,
          date: event.date,
          state: event.state,
          stamp: St.stampOf(event, hall.results(), cfg, view.wall),
          ...(typeof state !== 'undefined' && state.settings?.rallyStamp === 'off' ? { hideStamp: true } : {}), // (a setting of the main window, where the frame is made)
          after: compared.after,
          of: compared.of,
          runs: view.runsDone,
          runsOf: view.runsDone + view.runsLeft,
          endWall: event.rotation && event.startWall !== null ? Rot.slotTimes(event, event.rotation.slots, cfg).endWall : null,
          startWall: hall.audit().find(a => a.action === 'start')?.wall ?? (['setup', 'checkin'].includes(event.state) ? null : event.startWall), // prettier-ignore
          overWall: event.provisionalAt,
          powerStage: cfg.powerStage.on ? event.powerStage : null,
          practiceLaps: cfg.run.practice.mode === 'laps' ? cfg.run.practice.laps : 0,
          simulated: !!event.simulated
        }),
        classes: keep(old?.classes, w.classes),
        cars: keep(old?.cars, w.cars),
        stages: joined(view.desks.map((d, i) => stageOf(d, i, w, view, first))).map((s, i) => {
          const o = old?.stages[i];
          if (!o) return s;
          for (const k of Object.keys(s) as (keyof Stage)[]) if (same(o[k], s[k])) (s as unknown as Record<string, unknown>)[k] = o[k];
          return (Object.keys(s) as (keyof Stage)[]).every(k => s[k] === o[k]) ? o : s;
        }),
        slot: keep(old?.slot, slotOf(event, cfg)),
        rotation: keep(old?.rotation, w.rotation),
        standings: keep(old?.standings, w.standings),
        cells: keep(old?.cells, w.cells),
        awards: keep(old?.awards, w.awards),
        champ: keep(old?.champ, w.champ),
        feed: keep(old?.feed, w.feed),
        practice: keep(old?.practice, src.practice?.() ?? null),
        game: keep(old?.game, gameOf(event, cfg, view)),
        phone: keep(old?.phone, src.phone?.() ?? null),
        effects: keep(old?.effects, src.effects?.() ?? null),
        asks: keep(old?.asks, src.asks?.() ?? null),
        desk: keep(old?.desk, {
          rules: K.rules(cfg),
          ...(src.desk?.() ?? Choices.forPhones(null)),
          ...(event.championship && event.state !== 'final' ? {} : { pointSteps: [] })
        }),
        plugins: keep(old?.plugins, src.plugins?.() ?? null)
      };
      const at = { us: nowUs, wall: view.wall };
      if (old) {
        if (next.stages.length === old.stages.length && next.stages.every((s, i) => s === old.stages[i])) next.stages = old.stages;
        if (SECTIONS.every(k => next[k] === old[k]) && next.stages === old.stages) {
          old.at = at;
          return old;
        }
      }
      last = { ...next, rev: ++rev, at };
      return last;
    }
    return { frame };
  }
  const SECTIONS = ['timing', 'event', 'classes', 'cars', 'slot', 'rotation', 'standings', 'cells', 'awards', 'champ', 'feed', 'practice', 'game', 'phone', 'effects', 'asks', 'desk', 'plugins'] as const; // prettier-ignore
  const REASON: Record<string, string> = {
    breakdown: 'breakdown',
    maxTime: '',
    marshal: 'stopped by the marshal',
    missed: 'missed the stage',
    dnf: 'did not finish'
  };

  // ---- patches ----
  function diff(from: Frame, to: Frame): SF.RallyFramePatch | null {
    if (from.rev === to.rev) return null;
    const p: SF.RallyFramePatch = { from: from.rev, rev: to.rev, at: to.at, set: {} };
    for (const k of SECTIONS) if (from[k] !== to[k]) (p.set as Record<string, unknown>)[k] = to[k];
    to.stages.forEach((s, i) => {
      const o = from.stages[i];
      if (s === o) return;
      const d: Record<string, unknown> = {};
      for (const k of Object.keys(s) as (keyof Stage)[]) if (!o || s[k] !== o[k]) d[k] = s[k];
      (p.stages ??= {})[i] = d;
    });
    return p;
  }
  // the frame with a patch put on it; null when the patch is for another frame (then the whole frame is needed)
  function apply(f: Frame, p: SF.RallyFramePatch): Frame | null {
    if (f.rev !== p.from) return null;
    const stages = p.stages ? f.stages.slice() : f.stages;
    for (const [i, d] of Object.entries(p.stages || {})) stages[Number(i)] = { ...stages[Number(i)], ...d };
    return { ...f, ...p.set, stages, rev: p.rev, at: p.at };
  }

  // ---- the clocks a screen runs itself ----
  // the app clock of the hall on this screen: call the result with the screen's own clock (ms), the one that read `localMs` when the frame came
  const clock = (f: Frame, localMs: number) => (ms: number) => f.at.us + Math.round((ms - localMs) * 1000);
  const wallAt = (f: Frame, nowUs: number) => f.at.wall + (nowUs - f.at.us) / 1000;
  // every desk of the frame: a stage with a car on each lane is two
  const desksOf = (f: Pick<Frame, 'stages'>): Stage[] => f.stages.flatMap(s => s.lanes || [s]);
  /** how long the event is under way, in seconds: from the first call to the last result; 0 before it, null when that is not known */
  function elapsed(f: Frame, nowUs: number): number | null {
    const { startWall, overWall, state } = f.event;
    if (startWall == null) return startWall === null && ['setup', 'checkin'].includes(state) ? 0 : null;
    return Math.max(0, Math.floor(((overWall ?? wallAt(f, nowUs)) - startWall) / 1000));
  }
  const stageAt = (f: Frame, stage: number | null) => (stage === null ? null : f.stages.find(s => s.stage === stage) || null);
  /** a stage, or one lane of it when two cars drive at once (lane 0: the stage, which is the lane where most is going on) */
  function deskAt(f: Frame, stage: number | null, lane = 0): Stage | null {
    const s = stageAt(f, stage);
    return (lane && s?.lanes?.find(x => x.lane === lane)) || s;
  }
  /** both lanes of a stage when there is a car on each, else null */
  const bothOf = (s: Stage | null): Stage[] | null => (s?.lanes && s.lanes.filter(x => x.run).length > 1 ? s.lanes : null);
  /** the desk a car is on */
  const deskOfCar = (f: Pick<Frame, 'stages'>, id: string | null | undefined): Stage | null => (id && desksOf(f).find(s => s.run?.entryId === id)) || null; // prettier-ignore
  /** the championship points of a car's driver as they stand now; per class when the championship counts per class; null: not in it */
  function champPoints(f: Pick<Frame, 'champ' | 'cars'>, id: string): number | null {
    const rows = f.champ && (f.champ.classes[f.cars[id]?.classId] || f.champ.drivers);
    return rows?.find(r => r.cars?.includes(id))?.total ?? null;
  }
  // the time on the clock: running, held, or 0; never over the max time
  function clockUs(s: Stage, nowUs: number): number {
    const c = s.run?.clock;
    if (!c || c.mode === 'zero') return 0;
    return c.mode === 'hold' ? c.us || 0 : Math.max(0, Math.min(nowUs - c.startUs!, s.state === 'Running' ? s.maxUs : Infinity));
  }
  // what is left until the max time; null when no timed run is on
  function leftUs(s: Stage, nowUs: number): number | null {
    if (s.state === 'Running') return Math.max(0, s.maxUs - clockUs(s, nowUs));
    if (s.state === 'Finished' && s.run?.result?.measuredUs != null) return Math.max(0, s.maxUs - s.run.result.measuredUs);
    return s.state === 'MaxTime' ? 0 : null;
  }
  function lights(s: Stage, nowUs: number): { lit: number; colour: 'red' | 'green' | 'amber' } {
    const l = s.lights;
    if (l.jump) return { lit: 5, colour: 'amber' };
    if (l.green) return { lit: 5, colour: 'green' };
    if (l.startUs === null || nowUs < l.startUs) return { lit: 0, colour: 'red' };
    return { lit: Math.min(l.reds, Math.floor((nowUs - l.startUs) / l.intervalUs) + 1), colour: 'red' };
  }

  const api = {
    create,
    diff,
    apply,
    clock,
    wallAt,
    elapsed,
    stageAt,
    desksOf,
    deskAt,
    bothOf,
    deskOfCar,
    champPoints,
    clockUs,
    leftUs,
    lights,
    same,
    pointsOf,
    COLOURS
  };
  root.RallyFrame = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyFrame: typeof RallyFrameLib;
