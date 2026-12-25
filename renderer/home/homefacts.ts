// What the cards of Home say in numbers (SlotForge Rally): records and who came closest tonight, a stage in one line, the next rotation, who is next and
// their best, a finished rally, form, two drivers compared, milestones, the season, and the checks before a rally. Every number comes from the engine or the
// storage; this only picks and adds up. No page, no storage.
const HomeFactsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const St: typeof RallyStandingsLib = node ? require!('../rally/standings.js') : root.RallyStandings;
  const Ch: typeof RallyChampLib = node ? require!('../rally/championship.js') : root.RallyChamp;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const Records: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  type Scene = SF.HallScene;
  type Data = SF.HomeData;
  const plural = T.plural;
  const list = (a: readonly string[]) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : a[0] || '');

  // ---- the stages ----
  const variantOf = (c: SF.RallyStageCfg) => `${c.stage.type}/${c.stage.laps}/${c.run.startType}${c.stage.reversed ? '/reverse' : ''}`;
  const deskOf = (sc: Scene, stage: number) => sc.view.desks.find(d => d.stage === stage)!;
  /** a car that can still come: not withdrawn, and not a no-show */
  const canCome = (e: SF.RallyEntry | null | undefined) => !!e && (e.checkIn === 'in' || e.checkIn === 'notYet');
  const hasRun = (sc: Scene, entryId: string, stage: number) =>
    sc.results.some(r => r.entryId === entryId && r.stage === stage && Rot.hasResult(r)) || deskOf(sc, stage).entryId === entryId;
  /** the cars of a group (or '*') in the order they run a stage. The engine leaves out who is not checked in yet: before a rally that is everybody. */
  const turnOf = (sc: Scene, group: string, stage: number, slot: number): string[] =>
    Rot.orderOf({ ...sc.event, entries: sc.event.entries.map(e => (e.checkIn === 'notYet' ? { ...e, checkIn: 'in' as const } : e)) }, group, stage, slot, sc.cfg, sc.standings.rows.map(r => r.entryId)); // prettier-ignore
  /** the group whose turn it is on a stage ('*': there are no groups), and the slot of the plan */
  function hereOn(sc: Scene, stage: number): { group: string; slot: number } | null {
    if (sc.cfg.groups.mode === 'none') return { group: '*', slot: stage };
    const d = deskOf(sc, stage),
      to = !sc.event.slot && !d.group ? groupTo(sc, stage) : null;
    return d.group ? { group: d.group, slot: Math.max(1, sc.event.slot) } : to?.slot === 1 ? to : null;
  }
  /** the cars that come next on a stage. The desk only names the ones that are checked in; before that the plan does. */
  function nextOn(sc: Scene, stage: number): string[] {
    const d = deskOf(sc, stage),
      here = d.next.length ? null : hereOn(sc, stage);
    return here
      ? turnOf(sc, here.group, stage, here.slot)
          .filter(id => canCome(sc.entry(id)) && !hasRun(sc, id, stage))
          .slice(0, 2)
      : d.next;
  }
  /** the group that comes to a stage that is free now (before the start by the plan, not by the clock) */
  function groupTo(sc: Scene, stage: number): SF.RallyWhereNow['nextGroup'] {
    const rot = sc.event.rotation;
    if (sc.event.slot || !rot) return sc.where.find(w => w.stage === stage)?.nextGroup ?? null;
    for (let slot = 1; slot <= rot.slots; slot++) {
      const group = rot.groups.find(g => Rot.cellOf(rot, slot, g) === stage);
      if (group) return { group, slot, startWall: sc.event.startWall === null ? null : Rot.slotTimes(sc.event, slot, sc.cfg).startWall };
    }
    return null;
  }
  /** why no car comes to a stage; '' : one does */
  function nobody(sc: Scene, stage: number): { title: string; why: string } | null {
    const all = sc.event.entries,
      list = all.filter(canCome);
    if (!all.length) return { title: 'Empty', why: 'Nobody is entered yet' };
    if (list.some(e => !hasRun(sc, e.entryId, stage))) {
      if (groupTo(sc, stage)) return null;
      const mode = sc.cfg.groups.mode;
      if (mode === 'free') return { title: 'Free', why: 'Every group that still has to run here can come' };
      return { title: 'Free', why: sc.event.rotation ? 'The plan sends no group here any more' : 'No group is planned here yet' };
    }
    if (sc.results.some(r => r.stage === stage && Rot.hasResult(r))) return { title: 'Done', why: 'Every run is done here' };
    return { title: 'Nobody left', why: 'Every car is withdrawn or did not start' };
  }
  /** how many runs the rally has: the ones with a result and the ones that can still be driven */
  const runsOf = (sc: Scene) =>
    sc.view.runsDone + sc.event.entries.filter(canCome).reduce((n, e) => n + sc.event.stages.filter(s => !sc.results.some(r => r.entryId === e.entryId && r.stage === s.stage && Rot.hasResult(r))).length, 0); // prettier-ignore
  const dayOf = (wall: number) => new Date(wall).toLocaleDateString('sv-SE');
  /** the rally is not today (a night that goes on after midnight is): 'tonight' would be wrong */
  function otherDay(sc: Scene, now: number): boolean {
    const start = sc.event.startWall;
    return sc.event.date !== dayOf(now) && !(start !== null && now >= start && now < start + 16 * 36e5);
  }
  const allDone = (sc: Scene) => sc.view.runsDone > 0 && runsOf(sc) === sc.view.runsDone;

  // the stages in the order of the card: where something happens first (running, lights), then practice and called, then the free ones
  const RANK: Record<string, number> = { Running: 0, Finished: 1, MaxTime: 1, DNF: 1, JumpStart: 1, Countdown: 2, Ready: 3, Practice: 4, Void: 5, CarCalled: 6 }; // prettier-ignore
  function order(sc: Scene): number[] {
    const rank = (n: number) => RANK[deskOf(sc, n).state] ?? (nextOn(sc, n).length ? 7 : 8);
    return sc.event.stages.map(s => s.stage).sort((a, b) => rank(a) - rank(b) || a - b);
  }

  // ---- records ----
  interface Beat {
    stage: SF.RallyEventStage | SF.RallyStage;
    record: SF.HallRecord | null;
    /** the best time tonight (of the class, when one is asked for) */
    best: { us: number; name: string } | null;
    /** tonight's best minus the record */
    gapUs: number | null;
  }
  const classId = (sc: Scene, name: string) => {
    const want = name.trim().toLowerCase();
    return want ? sc.event.classes.find(c => c.name.toLowerCase() === want || c.id.toLowerCase() === want)?.id || null : null;
  };
  function beat(sc: Scene, stage: number, cls: string | null = null): Beat {
    const s = sc.event.stages.find(x => x.stage === stage)!,
      record = (sc.records[stage] || []).find(r => r.classId === cls) || null,
      rows = sc.rows(stage).filter(r => r.status === 'ok' && r.us !== null && St.canBest(r, sc.cfg) && (!cls || r.classId === cls)),
      top = rows.length ? rows.reduce((a, b) => (b.us! < a.us! ? b : a)) : null;
    return {
      stage: s,
      record,
      best: top ? { us: top.us!, name: T.nameOf(sc.entry(top.entryId)) } : null,
      gapUs: top && record ? top.us! - record.us : null
    };
  }
  // a stage in one line: best and average of the runs with a time, how many hit the max time, the runs with a result
  function overview(sc: Scene, stage: number) {
    const rows = sc.rows(stage).filter(r => r.status !== null && r.result.status !== null && !['DNS', 'WD'].includes(r.status)),
      ok = rows.filter(r => r.status === 'ok' && r.us !== null).map(r => r.us!),
      can = rows.filter(r => r.status === 'ok' && r.us !== null && St.canBest(r, sc.cfg)).map(r => r.us!),
      best = can.length ? Math.min(...can) : null,
      average = ok.length ? Math.round(ok.reduce((a, b) => a + b, 0) / ok.length) : null,
      record = (sc.records[stage] || []).find(r => r.classId === null)?.us ?? null,
      to = record ?? best;
    return {
      best,
      average,
      runs: rows.length,
      max: rows.filter(r => r.status === 'MT').length,
      /** how near the average is to the record, in percent (100: as fast) */
      part: average && to ? Math.max(4, Math.min(100, Math.round((100 * to) / average))) : 0
    };
  }

  // ---- who is next, and their best ----
  // the best time of a driver in that car on that stage, driven the same way (rallies and practice)
  function bestOf(bests: readonly SF.RallyBestRow[], driverId: string, carId: string, stageId: string, variant: string): number | null {
    const l = bests.filter(b => b.driverId === driverId && b.carId === carId && b.stageId === stageId && b.variant === variant && b.now !== false).map(b => b.us); // prettier-ignore
    return l.length ? Math.min(...l) : null;
  }
  /** the best times Home shows: of the crews of its rally, or of the driver who practises on the stage that is chosen (null: it shows none) */
  function bestsWanted(d: Pick<Data, 'mode' | 'scene' | 'practice'>): SF.RallyBestsRequest | null {
    if (d.mode === 'practice') return d.practice?.driverId && d.practice.stageId ? { driverId: d.practice.driverId, stageId: d.practice.stageId } : null; // prettier-ignore
    if (d.mode !== 'night' || !d.scene) return null;
    return { crews: d.scene.event.entries.map(({ driverId, carId }) => ({ driverId, carId })) };
  }
  /** changes with everything in a rally that can make another best time: a result, a correction, a crew */
  const resultsKey = (sc: Scene) =>
    [
      ...sc.event.entries.map(e => [e.driverId, e.carId, e.checkIn].join()),
      ...sc.results.filter(r => r.accepted).map(r => JSON.stringify([r.runId, r.status, r.measuredUs, r.penalties, r.notes]))
    ].join('|');
  function nextUp(sc: Scene, bests: readonly SF.RallyBestRow[]) {
    return order(sc).flatMap(stage => {
      const e = sc.entry(nextOn(sc, stage)[0]);
      if (!e) return [];
      const c = sc.cfgOf(stage),
        us = bestOf(bests, e.driverId, e.carId, c.stage.id, variantOf(c)),
        record = (sc.records[stage] || []).find(r => r.classId === null)?.us ?? null;
      return [{ stage, entry: e, us, gapUs: us !== null && record !== null ? us - record : null }];
    });
  }

  // ---- the next rotation ----
  // the next slot of the plan, where every group is now (a late one is still on its stage), how far it is and where it goes
  function rotation(sc: Scene) {
    const rot = sc.event.rotation,
      slot = Math.max(1, sc.view.slot);
    if (!rot) return null;
    const last = slot >= rot.slots,
      next = last ? null : Rot.slotTimes(sc.event, slot + 1, sc.cfg),
      end = Rot.slotTimes(sc.event, rot.slots, sc.cfg).endWall,
      now = Rot.slotTimes(sc.event, slot, sc.cfg);
    return {
      slot,
      slots: rot.slots,
      next,
      now,
      endWall: end,
      late: sc.where.flatMap(w => {
        const d = deskOf(sc, w.stage);
        // (a car on its way there makes up the time already: the group that waits is the news)
        return w.group && d.late?.amber && ['Idle', 'CarCalled'].includes(d.state)
          ? [{ group: w.group, stage: w.stage, min: d.late.min }]
          : [];
      }),
      groups: rot.groups.map(g => {
        const w = sc.where.find(x => x.group === g),
          to = last ? null : Rot.cellOf(rot, slot + 1, g);
        return { group: g, from: w?.stage ?? null, done: w?.done ?? 0, of: w?.of ?? 0, to: to ?? null };
      })
    };
  }

  /** the cars of a group in the order they run a stage in a coming slot */
  const comingUp = (sc: Scene, group: string, stage: number, slot: number): SF.RallyEntry[] =>
    turnOf(sc, group, stage, slot).flatMap(id => {
      const e = sc.entry(id);
      return e && canCome(e) ? [e] : [];
    }); // prettier-ignore

  // ---- a finished rally ----
  function night(x: SF.RallyStandingsInput): SF.HomeNight {
    const { event } = x,
      cfg = Rules.resolve(x.rulebook as SF.RallyRulebookData, event.overrides).cfg,
      results = St.results(event, x.runs, cfg),
      by = new Map(event.entries.map(e => [e.entryId, e])),
      ranked = St.standings(event, results, cfg).rows.filter(r => r.pos !== null && !r.block),
      times: Record<string, number> = {},
      seen = new Set<string>(),
      wins = new Map<string, number>();
    const rows = ranked.filter(r => !seen.has(r.driverId) && seen.add(r.driverId)).map(r => ({
      driverId: r.driverId,
      name: T.nameOf(by.get(r.entryId)),
      car: by.get(r.entryId)?.carName || '',
      classId: r.classId,
      place: r.pos!,
      totalUs: r.totalUs,
      gapUs: r.gapUs ?? 0
    })); // prettier-ignore
    for (const s of event.stages)
      for (const r of St.stageResults(event, results, cfg, s.stage)) {
        if (r.status !== 'ok' || r.us === null) continue;
        const e = by.get(r.entryId)!,
          key = `${e.driverId}|${s.id}`;
        times[key] = Math.min(times[key] ?? Infinity, r.us);
        if (r.pos === 1) wins.set(T.nameOf(e), (wins.get(T.nameOf(e)) || 0) + 1);
      }
    const junior = St.awards(event, results, cfg).find(a => a.id === 'bestJunior');
    return {
      eventId: event.id,
      name: event.name,
      date: event.date,
      stages: event.stages.map(s => ({ id: s.id, stage: s.stage, name: s.name })),
      cars: new Set(results.map(r => r.entryId)).size,
      rows,
      classes: event.classes.flatMap(c => {
        const r = ranked.find(y => y.classId === c.id);
        return r ? [{ id: c.id, name: c.name, driver: T.nameOf(by.get(r.entryId)) }] : [];
      }),
      stageWins: [...wins].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || (a.name < b.name ? -1 : 1)),
      junior: junior?.winners?.length ? T.nameOf(by.get(junior.winners[0].entryId)) : '',
      times
    };
  }

  // ---- form and head to head, over the finished rallies ----
  function form(ids: readonly string[], nights: readonly SF.HomeNight[]) {
    return ids
      .flatMap(id => {
        const l = nights.flatMap(n => n.rows.filter(r => r.driverId === id));
        if (!l.length) return [];
        const beaten = l.map(r => r.gapUs);
        return [{ driverId: id, name: l[0].name, places: l.map(r => r.place), gapUs: Math.round(beaten.reduce((a, b) => a + b, 0) / beaten.length) }]; // prettier-ignore
      })
      .sort((a, b) => a.places.reduce((x, y) => x + y, 0) / a.places.length - b.places.reduce((x, y) => x + y, 0) / b.places.length || (a.name < b.name ? -1 : 1)); // prettier-ignore
  }
  interface Pair {
    a: { id: string; name: string };
    b: { id: string; name: string };
    stages: { id: string; stage: number; name: string; colour?: string; a: number | null; b: number | null }[];
    /** rallies both drove: who was in front */
    nights: { a: number; b: number };
  }
  function headToHead(d: Pick<Data, 'scene' | 'nights'>, first: string, second: string): Pair | null {
    const sc = d.scene,
      people = new Map<string, string>();
    for (const r of sc?.standings.rows || []) if (!people.has(r.driverId)) people.set(r.driverId, T.nameOf(sc!.entry(r.entryId)));
    for (const n of d.nights) for (const r of n.rows) if (!people.has(r.driverId)) people.set(r.driverId, r.name);
    const ids = [...people.keys()],
      find = (name: string) => ids.find(id => people.get(id)!.toLowerCase() === name.trim().toLowerCase()),
      a = (first.trim() && find(first)) || ids.find(id => id !== find(second)),
      b = (second.trim() && find(second) !== a && find(second)) || ids.find(id => id !== a);
    if (!a || !b) return null;
    const own = (id: string, stage: number) => {
      const l = sc!.rows(stage).filter(r => r.status === 'ok' && r.us !== null && sc!.entry(r.entryId)?.driverId === id).map(r => r.us!); // prettier-ignore
      return l.length ? Math.min(...l) : null;
    };
    const last = d.nights.find(n => n.rows.some(r => r.driverId === a) && n.rows.some(r => r.driverId === b)),
      stages = sc
        ? sc.event.stages.map(s => ({ id: s.id, stage: s.stage, name: s.name, ...(s.colour ? { colour: s.colour } : {}), a: own(a, s.stage), b: own(b, s.stage) })) // prettier-ignore
        : (last?.stages || []).map(s => ({ ...s, a: last!.times[`${a}|${s.id}`] ?? null, b: last!.times[`${b}|${s.id}`] ?? null }));
    const score = { a: 0, b: 0 };
    for (const n of d.nights) {
      const x = n.rows.find(r => r.driverId === a)?.place,
        y = n.rows.find(r => r.driverId === b)?.place;
      if (x && y && x !== y) score[x < y ? 'a' : 'b']++;
    }
    return { a: { id: a, name: people.get(a)! }, b: { id: b, name: people.get(b)! }, stages, nights: score };
  }

  // ---- milestones: the next round numbers ----
  const STEPS = [1, 5, 10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000];
  const nextStep = (n: number) => STEPS.find(s => s > n) ?? (Math.floor(n / 5000) + 1) * 5000;
  // the next half second under a best time (42.58 → 42.50)
  const under = (us: number) => (Math.ceil(us / 5e5) - 1) * 5e5;
  function milestones(d: Pick<Data, 'figures' | 'bests' | 'stages'>, ids: readonly string[], stageId = '') {
    const out: { title: string; who: string; driverId: string; left: number; text: string; near: number }[] = [];
    const all = !ids.length;
    for (const x of d.figures?.drivers || []) {
      if (!all && !ids.includes(x.driverId)) continue;
      const add = (n: number, one: string, more: string) => {
        const goal = nextStep(n);
        out.push({ title: `${goal.toLocaleString('en-US')} ${goal === 1 ? one : more}`, who: x.driverName, driverId: x.driverId, left: goal - n, text: (goal - n).toLocaleString('en-US'), near: (goal - n) / goal }); // prettier-ignore
      };
      add(x.runs, 'stage run', 'stage runs');
      if (x.stageWins) add(x.stageWins, 'stage win', 'stage wins');
      if (x.rallyWins) add(x.rallyWins, 'rally win', 'rally wins');
    }
    if (stageId)
      for (const id of ids) {
        const mine = d.bests.filter(b => b.driverId === id && b.stageId === stageId);
        if (!mine.length) continue;
        const best = mine.reduce((a, b) => (b.us < a.us ? b : a)),
          goal = under(best.us);
        if (goal > 0) out.push({ title: `Under ${U.fmtStage(goal)}`, who: `on ${best.stageName}`, driverId: id, left: best.us - goal, text: U.fmtStage(best.us - goal), near: (best.us - goal) / best.us }); // prettier-ignore
      }
    return out.sort((a, b) => a.near - b.near || (a.who < b.who ? -1 : 1));
  }

  // ---- the championship ----
  // rec: the record of the championship; driven: its rounds that were run in this app (standings input of each)
  function season(
    rec: Record<string, unknown>,
    cfg: SF.RallyCfg,
    driven: readonly SF.RallyStandingsInput[],
    names: Map<string, string>
  ): SF.HomeSeason {
    // prettier-ignore
    const champ = Records.champOf(rec),
      given = Records.givenRounds(rec),
      n = (id: string) => champ.rounds.find(r => r.eventId === id)?.n;
    const rounds = [
      ...given,
      ...driven.flatMap(x => {
        const at = n(x.event.id);
        if (!at || given.some(g => g.n === at)) return [];
        const own = Rules.resolve(x.rulebook as SF.RallyRulebookData, x.event.overrides).cfg;
        return [{ ...Ch.round({ ...x.event, championship: { id: champ.id, round: at } }, x.runs, Ch.roundCfg(own, cfg), champ), n: at }]; // prettier-ignore
      })
    ];
    const s = Ch.standings(champ, rounds, cfg),
      next = champ.rounds.find(r => !rounds.some(x => x.n === r.n && !x.provisional));
    return {
      id: champ.id,
      name: champ.name,
      rounds: champ.rounds.length,
      done: rounds.filter(r => !r.provisional).length,
      next: next ? { n: next.n, name: next.name, date: next.date, eventId: next.eventId ?? null } : null,
      rows: s.rows.map(r => ({ driverId: r.id, name: names.get(r.id) || r.id, pos: r.pos, total: r.total, gap: r.gap }))
    };
  }

  // ---- before a rally: the lines under Next (red: it cannot start; amber: good to know) ----
  function checks(sc: Scene | null, state: SF.HomeRallyState | null): SF.HomeCheck[] {
    if (!sc || !state) return [{ level: 'off', title: 'No rally planned', sub: 'Make one on Home, or drive a practice run', fix: { go: 'newrally', label: 'New rally' } }]; // prettier-ignore
    const { event, cfg } = sc,
      out: SF.HomeCheck[] = [],
      edit = { go: 'event', label: 'Open the rally' },
      inside = event.entries.filter(e => e.checkIn !== 'wd'),
      name = (e: SF.RallyEntry) => `car ${e.no}${e.driverName ? ` (${e.driverName})` : ''}`,
      some = (l: SF.RallyEntry[]) => list([...l.slice(0, 3).map(name), ...(l.length > 3 ? [`${l.length - 3} more`] : [])]);
    if (!event.stages.length) out.push({ level: 'bad', title: 'The rally has no stages', sub: 'Choose at least one stage', fix: edit });
    if (!inside.length) out.push({ level: 'bad', title: 'Nobody is entered', sub: 'Add the drivers and their cars', fix: edit });
    // (a rally can also run without classes)
    const noClass = event.classes.length ? inside.filter(e => !event.classes.some(c => c.id === e.classId)) : [];
    if (noClass.length) out.push({ level: 'bad', title: `${plural(noClass.length, 'car')} without a class`, sub: some(noClass), fix: edit }); // prettier-ignore
    const same = inside.filter((e, i) => inside.findIndex(x => x.no === e.no) !== i);
    if (same.length)
      out.push({ level: 'bad', title: `Car number ${same[0].no} is used twice`, sub: 'Every car needs its own number', fix: edit });
    const rot = event.rotation,
      grouped = cfg.groups.mode !== 'none' && event.stages.length > 1,
      planned = ['golf', 'fixed'].includes(cfg.groups.mode); // (free groups go where they like: they have no rotation)
    if (grouped && inside.length) {
      const loose = inside.filter(e => !e.groupId);
      if (loose.length) out.push({ level: 'bad', title: `${plural(loose.length, 'car')} in no group`, sub: some(loose), fix: edit });
      const empty = event.groups.filter(g => !inside.some(e => e.groupId === g.id)).map(g => g.id);
      if (empty.length) out.push({ level: 'bad', title: `Group ${list(empty)} has nobody in it`, fix: edit });
      if (!rot && planned)
        out.push({ level: 'bad', title: 'There is no rotation', sub: 'Which group is on which stage, and when', fix: edit });
    }
    if (rot) {
      for (const x of Rot.validate(rot)) out.push({ level: x.level === 'block' ? 'bad' : 'warn', title: x.text, fix: { go: 'rotation', label: 'Rotation board' } }); // prettier-ignore
      const slot = Math.min(rot.slots, Math.max(1, sc.view.slot)),
        free = event.stages.filter(s => !rot.groups.some(g => Rot.cellOf(rot, slot, g) === s.stage)).map(s => String(s.stage)); // prettier-ignore
      if (free.length)
        out.push({
          level: 'warn',
          title: `Stage ${list(free)} ${free.length > 1 ? 'have' : 'has'} no group in time slot ${slot}`,
          sub: `A rotation of ${plural(rot.groups.length, 'group')} over ${plural(rot.stages.length, 'stage')} leaves ${plural(rot.stages.length - rot.groups.length, 'stage')} free per slot`,
          fix: { go: 'rotation', label: 'Rotation board' }
        });
    }
    if (cfg.control.scrutineering && inside.length) {
      const failed = inside.filter(e => Ev.scrutState(e) === 'failed' && !e.letStart),
        open = inside.filter(e => Ev.scrutState(e) === 'none');
      if (failed.length) out.push({ level: 'warn', title: `${plural(failed.length, 'car')} failed scrutineering`, sub: some(failed), fix: edit }); // prettier-ignore
      if (open.length) out.push({ level: 'warn', title: `${plural(open.length, 'car')} not scrutineered yet`, sub: some(open), fix: edit });
    }
    const late = state === 'planned' ? inside.filter(e => e.checkIn === 'notYet') : [];
    if (late.length) out.push({ level: 'warn', title: `${plural(late.length, 'car')} not checked in yet`, sub: some(late), fix: edit });
    const cars = inside.length,
      people = new Set(inside.map(e => e.driverId)).size,
      limit = cfg.entries.perClassPerDriver;
    if (cars && !noClass.length)
      out.push({
        level: 'ok',
        title: `${plural(people, 'driver')}, ${plural(cars, 'car')}${event.groups.length ? ` in ${plural(event.groups.length, 'group')}` : ''}`,
        sub: [
          cfg.control.scrutineering && inside.every(e => Ev.scrutState(e) === 'passed') ? 'All cars scrutineered' : '',
          limit ? `max ${plural(limit, 'car')} ${event.classes.length ? 'per class ' : ''}per driver` : ''
        ]
          .filter(Boolean)
          .join(' · ')
      });
    out.push({
      level: 'ok',
      title: String(cfg.name || 'Default rulebook'),
      sub: `Max time ${cfg.run.maxTimeSec} s · ${T.START[cfg.run.startType]}${cfg.run.practice.mode === 'laps' && cfg.run.practice.laps ? ` · ${plural(cfg.run.practice.laps, 'practice lap')}` : ''} · tie-break ${tieText(cfg)}`,
      fix: { go: 'rulebook', label: 'Open' }
    });
    const RANKS = { bad: 0, warn: 1, ok: 2, off: 3 };
    return out.sort((a, b) => RANKS[a.level] - RANKS[b.level]);
  }
  const TIE: Record<SF.RallyTieBreak, string> = { stage1: 'first stage time', lastStage: 'last stage time', bestStagePos: 'best stage place', powerStage: 'power stage time', shared: 'shared place' }; // prettier-ignore
  const tieText = (cfg: SF.RallyCfg) => TIE[cfg.results.tieBreaks[0] || 'shared'];
  const jumpText = (cfg: SF.RallyCfg) => {
    const j = cfg.run.jump;
    if (j.mode === 'ignore') return 'not watched';
    if (j.mode === 'penalty') return `+${j.penaltySec} s`;
    if (j.mode === 'restartThenPenalty') return `${plural(j.restarts, 'restart')}, then +${j.penaltySec} s`;
    return j.mode === 'restart' ? 'always a restart' : String(j.mode);
  };

  // ---- the practice run ----
  interface PracticeFacts {
    stage: SF.RallyStage;
    cfg: SF.RallyStageCfg;
    pb: number | null;
    record: SF.RallyRecordRow | null;
    classRecord: SF.RallyRecordRow | null;
  }
  function practiceOf(
    d: Pick<Data, 'practice' | 'stages' | 'bests' | 'records' | 'cars'>,
    rulebook: SF.RallyRulebookData | null = null
  ): PracticeFacts | null {
    // prettier-ignore
    const p = d.practice,
      stage = d.stages.find(s => s.id === p?.stageId);
    if (!p || !stage) return null;
    const cfg = S.cfgFor(stage, rulebook, {}),
      v = variantOf(cfg),
      car = d.cars.find(c => c.id === p.carId),
      mine = d.records.filter(r => r.stageId === stage.id && r.variant === v && r.current !== false);
    return {
      stage,
      cfg,
      pb: bestOf(d.bests, p.driverId, p.carId, stage.id, v),
      record: mine.find(r => !r.classId) || null,
      classRecord: mine.find(r => r.classId && r.classId === car?.raceClass) || null
    };
  }

  // ---- the next round of a championship: when it starts and which stages it has ----
  const ROUND_TIME = '19:00',
    ROUND_STAGES = 5;
  const roundTime = (v: unknown) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ROUND_TIME);
  /** the stages that are ticked at first: the ones of the last rally, or else the first five */
  const roundStages = (last: readonly { id: string }[] | null | undefined, all: readonly { id: string }[]): string[] =>
    last?.length ? last.map(s => s.id) : all.slice(0, ROUND_STAGES).map(s => s.id);
  /** what was chosen as the stages of the round: null when it is what the last rally had (they are copied then, with their own rules) */
  const roundPicked = (picked: readonly string[], last: readonly { id: string }[] | null | undefined): string[] | null =>
    last?.length && last.length === picked.length && last.every(s => picked.includes(s.id)) ? null : [...picked];
  /**
   * Who drives what in the next round: the car of the championship's list, else the cars of the last rally, else the car of his last run (cars: driver id →
   * car id). A driver without a car that is known is not given one: noCar has his name.
   */
  function roundRows(
    roster: readonly SF.RallyRosterEntry[],
    o: {
      drivers: readonly Record<string, any>[]; // any: records of the Database
      slotcars: readonly Record<string, any>[];
      classes: readonly SF.RallyClass[];
      old?: readonly SF.RallyEntry[];
      cars?: Readonly<Record<string, string | undefined>>;
    }
  ): { rows: { driverId: string; carId: string; classId: string; no?: number }[]; noCar: string[] } {
    const rows: { driverId: string; carId: string; classId: string; no?: number }[] = Records.seasonEntries(roster, { drivers: o.drivers, slotcars: o.slotcars, classes: o.classes }).found, // prettier-ignore
      noCar: string[] = [],
      seen = new Set(rows.map(r => r.driverId)),
      carOf = (id: string | undefined) => o.slotcars.find(c => c.id === id),
      classFor = (car: Record<string, any>, id = '') => {
        // any: a record of the Database -- prettier-ignore
        const own = Records.carOf(car);
        return ([id, own.classId].find(x => o.classes.some(c => c.id === x)) || Records.suggestClass(own, o.classes)?.id || o.classes[0]?.id || '') as string; // prettier-ignore
      };
    for (const { driverId, no } of roster) {
      const driver = o.drivers.find(d => d.id === driverId);
      if (!driver || seen.has(driverId)) continue;
      seen.add(driverId);
      const all = (o.old || []).filter(e => e.driverId === driverId && carOf(e.carId)),
        was = all.some(e => e.checkIn !== 'wd') ? all.filter(e => e.checkIn !== 'wd') : all,
        car = carOf(o.cars?.[driverId]);
      if (was.length)
        rows.push(...was.map((e, i) => ({ driverId, carId: e.carId, classId: classFor(carOf(e.carId)!, e.classId), no: (!i && no) || e.no }))); // prettier-ignore
      else if (car) rows.push({ driverId, carId: String(car.id), classId: classFor(car), ...(no ? { no } : {}) });
      else noCar.push(Records.driverName(driver));
    }
    return { rows, noCar };
  }

  const api = { list, variantOf, deskOf, nextOn, hereOn, groupTo, allDone, nobody, runsOf, otherDay, order, classId, beat, overview, bestOf, bestsWanted, resultsKey, nextUp, rotation, comingUp, night, form, headToHead, milestones, season, checks, tieText, jumpText, practiceOf, roundTime, roundStages, roundPicked, roundRows }; // prettier-ignore
  root.HomeFacts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HomeFacts: typeof HomeFactsLib;
