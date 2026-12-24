// The rally event (ENGINE-SPEC §6): the event record, classes and eligibility, entry limits and car numbers, check-in, scrutineering, parc fermé, late
// entries, and the state of the event from set-up to final. Pure: every function gives a new event ({ event, audit }) or { error: 'a sentence' }; nothing
// is changed in place, the time and the person come in with `who` ({ wall, by }). An audit line gets its id from the hall that keeps the list.
// Choices where the spec is silent:
// - A class rule on a field the car has no value for is not a failure: it is listed in `unknown`, so the entry form can ask for it.
// - A withdrawn entry does not count for the entry limits (a re-entry in another car is a new entry).
// - Parc fermé and service penalties wait on the entry (`pending`) until the hall puts them on the car's next run (takePending).
const RallyEventLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Rot: typeof RallyRotation = typeof module !== 'undefined' ? require!('./rotation.js') : root.RallyRotation;
  const Rules: typeof RallyRulebook = typeof module !== 'undefined' ? require!('./rulebook.js') : root.RallyRulebook;
  type Ev = SF.RallyEvent;
  type Entry = SF.RallyEntry;
  type Who = SF.RallyWho;
  type Done = { event: Ev; audit: SF.RallyEventAudit };
  type Fail = { error: string };
  const MIN = 60000,
    US = 1000000;
  const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const given = (s: unknown): s is string => typeof s === 'string' && !!s.trim();

  // ---- the record ----
  const EMPTY: Ev = {
    id: '',
    name: '',
    date: '',
    rulebookId: 'default',
    overrides: {},
    stages: [],
    classes: [],
    entries: [],
    groups: [],
    keepTogether: [],
    rotation: null,
    runOrders: {},
    state: 'setup',
    seed: 1,
    startWall: null,
    breaks: [],
    slot: 0,
    provisionalAt: null,
    protests: [],
    powerStage: null,
    championship: null,
    weather: {},
    service: {},
    damage: []
  };
  // a full event record from what there is (the stages numbered in their order)
  function create(raw: Partial<Ev>): Ev {
    const e = structuredClone({ ...EMPTY, ...raw });
    e.stages = e.stages.map((s, i) => ({ ...s, stage: s.stage || i + 1 }));
    e.entries = e.entries.map(cleanEntry);
    return e;
  }
  const cleanEntry = (e: Partial<Entry> & Pick<Entry, 'entryId' | 'no' | 'driverId' | 'carId' | 'classId'>): Entry => ({
    groupId: null,
    tags: [],
    rtr: false,
    checkIn: 'notYet',
    scrut: [],
    parc: [],
    ...e
  });
  const entryOf = (event: Pick<Ev, 'entries'>, entryId: string) => event.entries.find(e => e.entryId === entryId) || null;
  const nameOf = (e: Entry) => `Car ${e.no}`;
  // the settings of one stage: the event's, with the stage's own on top
  function stageCfg(event: Pick<Ev, 'stages'>, cfg: SF.RallyCfg, stage: number): SF.RallyCfg {
    const o = event.stages.find(s => s.stage === stage)?.overrides;
    return o && Object.keys(o).length ? Rules.resolve(cfg, null, o).cfg : cfg;
  }
  const maxTimeUs = (event: Pick<Ev, 'stages'>, cfg: SF.RallyCfg, stage: number) =>
    Math.round(stageCfg(event, cfg, stage).run.maxTimeSec * US);

  const LOCKED = 'The result is final. Unlock the event first.';
  const audit = (who: Who, action: string, x: Partial<SF.RallyEventAudit>): SF.RallyEventAudit => ({
    wall: who.wall,
    by: who.by,
    action,
    before: null,
    after: null,
    reason: '',
    ...x
  });
  const put = (event: Ev, entry: Entry): Ev => ({ ...event, entries: event.entries.map(e => (e.entryId === entry.entryId ? entry : e)) });
  // the entry to change, or why it cannot be changed
  function change(event: Ev, entryId: string): { entry: Entry } | Fail {
    if (event.state === 'final') return { error: LOCKED };
    const entry = entryOf(event, entryId);
    return entry ? { entry } : { error: 'This entry is not in the event.' };
  }

  // ---- classes (§6.2) ----
  function passes(v: unknown, r: SF.RallyClassRule): boolean {
    if (r.op === '=') return v === r.value || String(v) === String(r.value);
    const n = Number(v);
    if (r.op === 'between') return Array.isArray(r.value) && n >= r.value[0] && n <= r.value[1];
    const limit = Number(r.value);
    return r.op === '<' ? n < limit : r.op === '<=' ? n <= limit : r.op === '>' ? n > limit : n >= limit;
  }
  function eligible(car: SF.RallyCar, cls: SF.RallyClass) {
    const failed: { field: string; value: unknown; limit: SF.RallyClassRule['value']; op: SF.RallyClassRule['op'] }[] = [],
      unknown: string[] = [];
    for (const r of cls.rules) {
      const v = car[r.field];
      if (v === undefined || v === null || v === '') unknown.push(r.field);
      else if (!passes(v, r)) failed.push({ field: r.field, value: v, limit: r.value, op: r.op });
    }
    return { ok: !failed.length, failed, unknown };
  }
  const classesFor = (car: SF.RallyCar, classes: readonly SF.RallyClass[]) =>
    classes.filter(c => {
      const e = eligible(car, c);
      return e.ok && !e.unknown.length;
    });
  // eligible() as the rulebook takes it: a warning or a block
  function checkClass(car: SF.RallyCar, cls: SF.RallyClass, cfg: SF.RallyCfg) {
    const e = eligible(car, cls);
    return { ...e, level: e.ok ? null : cfg.entries.outsideClass };
  }

  // ---- entry limits (§6.3) ----
  function checkLimits(
    entries: readonly Entry[],
    entry: Pick<Entry, 'driverId' | 'classId' | 'carId'> & { entryId?: string },
    cfg: SF.RallyCfg,
    classes: readonly SF.RallyClass[] = []
  ): { ok: boolean; level: 'warn' | 'block' | null; why: string[] } {
    const c = cfg.entries,
      why: string[] = [];
    const now = entries.filter(e => e.checkIn !== 'wd' && e.entryId !== entry.entryId),
      mine = now.filter(e => e.driverId === entry.driverId);
    const over = (limit: number, n: number) => limit > 0 && n + 1 > limit;
    const nCars = (n: number) => (n === 1 ? '1 car' : `${n} cars`);
    const cls = [...classes, ...cfg.entries.classes].find(x => x.id === entry.classId)?.name || 'this class';
    if (over(c.perClassPerDriver, mine.filter(e => e.classId === entry.classId).length))
      why.push(`A driver may enter ${nCars(c.perClassPerDriver)} in ${cls}.`);
    if (over(c.perDriver, mine.length)) why.push(`A driver may enter ${nCars(c.perDriver)}.`);
    if (over(c.maxEntries, now.length)) why.push(`The event has room for ${nCars(c.maxEntries)}.`);
    if (over(c.maxPerClass, now.filter(e => e.classId === entry.classId).length))
      why.push(`There is room for ${nCars(c.maxPerClass)} in ${cls}.`);
    let level: 'warn' | 'block' | null = why.length ? c.overLimit : null;
    if (c.sharedCars === 'no' && now.some(e => e.carId === entry.carId)) {
      why.push('This car is already entered; shared cars are not allowed.');
      level = 'block';
    }
    return { ok: !why.length, level, why };
  }

  // ---- breaks (§6.7) ----
  // The breaks of the plan: after a slot, so many minutes, with a name when there is one. One per slot, in their order. What lies before the slot that runs
  // now has been, and stays as it is.
  function setBreaks(event: Ev, breaks: readonly SF.RallyBreak[], who: Who): Done | Fail {
    if (event.state === 'final') return { error: LOCKED };
    const last = (event.rotation?.slots || 0) - 1,
      list: SF.RallyBreak[] = [];
    for (const b of breaks) {
      const min = Math.round(b.min),
        name = given(b.name) ? b.name.trim().slice(0, 40) : '';
      if (!ok(b.afterSlot) || !ok(min) || min <= 0) continue;
      if (min > 600) return { error: 'A break is 600 minutes at most.' };
      if (event.rotation && (b.afterSlot < 1 || b.afterSlot > last)) return { error: `A break comes after slot 1 to ${last}.` };
      if (list.some(x => x.afterSlot === b.afterSlot)) return { error: `There are two breaks after slot ${b.afterSlot}.` };
      list.push({ afterSlot: b.afterSlot, min, ...(name ? { name } : {}) });
    }
    list.sort((a, b) => a.afterSlot - b.afterSlot);
    const been = (l: readonly SF.RallyBreak[]) => JSON.stringify(l.filter(b => b.afterSlot < event.slot).map(b => [b.afterSlot, b.min]));
    if (event.slot && been(list) !== been(event.breaks))
      return { error: `Slot ${event.slot} runs: a break before it cannot change any more.` };
    return { event: { ...event, breaks: list }, audit: audit(who, 'breaks', { before: event.breaks, after: list, reason: 'Breaks' }) };
  }

  // ---- car numbers ----
  // The place of a class for its block of numbers. The classes of the rulebook keep their place in every rally, also when one of them does not drive; the
  // other classes of the rally come after them, and are 1, 2, 3 when none of the rulebook's drives here.
  function blockOf(classId: string, book: readonly SF.RallyClass[], classes: readonly SF.RallyClass[]): number {
    const known = (id: string) => book.some(c => c.id === id),
      own = classes.filter(c => !known(c.id)),
      list = !classes.length || classes.some(c => known(c.id)) ? [...book, ...own] : own;
    return list.findIndex(c => c.id === classId) + 1 || list.length + 1;
  }
  // The next free number. classBlocks: the class's place × 100 + n; season: the driver's number of the roster, else the next one after all of those. A
  // driver who is in the roster twice gets the number of this car, else of this class, else his first one that is free.
  function nextNumber(
    entries: readonly Pick<Entry, 'no'>[],
    entry: { classId: string; driverId: string; carId?: string },
    cfg: SF.RallyCfg,
    ctx: { roster?: readonly SF.RallyRosterEntry[]; classes?: readonly SF.RallyClass[] } = {}
  ): number {
    const used = new Set(entries.map(e => e.no)),
      free = (from: number) => {
        let n = from;
        while (used.has(n)) n++;
        return n;
      };
    if (cfg.entries.carNumbers === 'classBlocks') {
      const block = blockOf(entry.classId, cfg.entries.classes, ctx.classes || []) * 100;
      const last = Math.max(block, ...entries.map(e => e.no).filter(n => n > block && n < block + 100));
      return last + 1 < block + 100 ? last + 1 : free(block + 1); // (a gap stays, until the block is full)
    }
    if (cfg.entries.carNumbers === 'season') {
      const mine = (ctx.roster || []).filter(r => r.driverId === entry.driverId && ok(r.no) && !used.has(r.no)),
        row = mine.find(r => r.carId && r.carId === entry.carId) || mine.find(r => r.classId && r.classId === entry.classId) || mine[0];
      if (row) return row.no!;
      return Math.max(0, ...entries.map(e => e.no), ...(ctx.roster || []).map(r => r.no || 0)) + 1;
    }
    return Math.max(0, ...entries.map(e => e.no)) + 1;
  }
  // a number typed by hand
  function checkNumber(entries: readonly Entry[], no: number, entryId?: string): { ok: true } | Fail {
    if (!Number.isInteger(no) || no < 1) return { error: 'A car number is a whole number from 1 up.' };
    const has = entries.find(e => e.no === no && e.entryId !== entryId);
    return has ? { error: `Number ${no} is already used${has.driverName ? ' by ' + has.driverName : ''}.` } : { ok: true };
  }

  // ---- the class a car has in its championship (entries.seasonClass) ----
  // season: car id → class id. null: the same class, or the car is new in the championship.
  function checkSeason(
    season: Readonly<Record<string, string>> | null | undefined,
    entry: Pick<Entry, 'carId' | 'classId'>,
    classes: readonly SF.RallyClass[],
    cfg: SF.RallyCfg
  ): { level: 'warn' | 'block'; text: string } | null {
    const was = season?.[entry.carId];
    if (!was || was === entry.classId) return null;
    const name = (id: string) =>
      classes.find(c => c.id === id)?.name || cfg.entries.classes.find(c => c.id === id)?.name || 'another class';
    return { level: cfg.entries.seasonClass, text: `This car drives in ${name(was)} this season, not in ${name(entry.classId)}.` };
  }

  // ---- entries ----
  type NewEntry = Partial<Entry> & Pick<Entry, 'entryId' | 'driverId' | 'carId' | 'classId'>;
  // Adds an entry. A warning is given back with `warnings` and no event, until opts.anyway ("Add anyway", which the audit line says).
  function addEntry(
    event: Ev,
    entry: NewEntry,
    cfg: SF.RallyCfg,
    who: Who,
    opts: { anyway?: boolean; car?: SF.RallyCar; roster?: readonly SF.RallyRosterEntry[]; season?: Readonly<Record<string, string>> } = {}
  ): (Done & { entry: Entry; warnings: string[] }) | (Fail & { warnings?: string[] }) {
    if (event.state === 'final') return { error: LOCKED };
    if (entryOf(event, entry.entryId)) return { error: 'This entry is already in the event.' };
    const no = entry.no ?? nextNumber(event.entries, entry, cfg, { ...opts, classes: event.classes }),
      num = checkNumber(event.entries, no);
    if ('error' in num) return num;
    const warnings: string[] = [];
    const limits = checkLimits(event.entries, entry, cfg, event.classes);
    if (limits.level === 'block') return { error: limits.why.join(' ') };
    warnings.push(...limits.why);
    const cls = event.classes.find(c => c.id === entry.classId);
    if (opts.car && cls) {
      const c = checkClass(opts.car, cls, cfg);
      if (!c.ok) {
        const text = `This car does not fit ${cls.name}: ${c.failed.map(f => `${f.field} ${f.value}`).join(', ')}.`;
        if (c.level === 'block') return { error: text };
        warnings.push(text);
      }
    }
    const season = checkSeason(opts.season, entry, event.classes, cfg);
    if (season?.level === 'block') return { error: season.text };
    if (season) warnings.push(season.text);
    if (warnings.length && !opts.anyway) return { error: warnings.join(' '), warnings };
    const e = cleanEntry({ ...entry, no });
    return {
      event: { ...event, entries: [...event.entries, e] },
      entry: e,
      warnings,
      audit: audit(who, 'addEntry', {
        entryId: e.entryId,
        after: { no, classId: e.classId },
        reason: warnings.length ? 'Added anyway: ' + warnings.join(' ') : ''
      })
    };
  }

  // the stages a group had before now: their slot has ended, or the group has left them
  function missedStages(event: Ev, groupId: string, cfg: SF.RallyCfg, wall: number, results: readonly SF.RallyResult[] = []): number[] {
    const rot = event.rotation;
    if (!rot) return [];
    const left = Rot.stagesLeft(event, results)[groupId] || [];
    return rot.cells
      .map((c, i) => ({ stage: c[groupId] ?? null, slot: i + 1 }))
      .filter((x): x is { stage: number; slot: number } => x.stage !== null)
      .filter(x => {
        // (its slot is over: by the slot that runs now, or by the plan before the first one; or the group ran its own cars and went on)
        const over = event.slot
          ? x.slot < event.slot
          : event.startWall !== null && Rot.slotTimes(event, x.slot, cfg, x.stage).endWall <= wall;
        return (
          over ||
          (left.includes(x.stage) &&
            results.some(r => r.stage === x.stage && Rot.hasResult(r) && entryOf(event, r.entryId)?.groupId === groupId))
        );
      })
      .map(x => x.stage);
  }
  // the result a missed stage gets (run.missedStage)
  function missedResult(event: Ev, entryId: string, stage: number, cfg: SF.RallyCfg, wall: number): SF.RallyResult {
    const how = cfg.run.missedStage,
      max = maxTimeUs(event, cfg, stage);
    const status: SF.RallyStatus = how === 'maxTime' ? 'MT' : how === 'dns' ? 'DNS' : 'NC';
    const us = status === 'MT' ? max : null;
    return {
      runId: `${entryId}@${stage}`,
      entryId,
      stage,
      status,
      measuredUs: us,
      stageUs: us,
      shownUs: us,
      penalties: [],
      effects: [],
      marks: {},
      accepted: true,
      reason: 'missed',
      wall
    };
  }
  // what to say when a car goes in a group while its driver, or the car itself, is in another one ('' : nothing)
  function twoGroups(event: Ev, entry: { driverId: string; carId: string; driverName?: string }, groupId: string): string {
    return Rot.twoPlaces(event, entry, groupId, event.slot || 1)
      .map(x => {
        const o = entryOf(event, x.entryId)!,
          who =
            o.driverId === entry.driverId
              ? `${o.driverName || 'This driver'} also drives car ${o.no}`
              : `Car ${o.no} is the same slot car, and it is`,
          slots = `${x.slots.length > 1 ? 'slots' : 'slot'} ${x.slots.join(', ')}`;
        return `${who} in group ${x.group}. In ${slots} both groups have a stage: two stages wait for the same ${o.driverId === entry.driverId ? 'driver' : 'car'}. Choose group ${x.group} to keep them together.`;
      })
      .join(' ');
  }
  // A late entry (§6.11): checked in now, in a group; the stages the group has already had get `missed` results. A clean re-entry works the same way.
  // entry.late.missed: the Director chose the stages it does not run. One the group has had and that is not among them is run later (entry.late.later).
  function addLateEntry(
    event: Ev,
    entry: NewEntry & { groupId: string },
    cfg: SF.RallyCfg,
    who: Who,
    opts: { anyway?: boolean; car?: SF.RallyCar; roster?: readonly SF.RallyRosterEntry[]; results?: readonly SF.RallyResult[] } = {}
  ): (Done & { entry: Entry; missed: SF.RallyResult[]; warnings: string[] }) | (Fail & { warnings?: string[] }) {
    const group = event.groups.find(g => g.id === entry.groupId);
    if (!group && cfg.groups.mode !== 'none') return { error: 'Choose a group for the late entry.' };
    const gone = group ? missedStages(event, group.id, cfg, who.wall, opts.results) : [],
      stages = entry.late ? event.stages.map(s => s.stage).filter(s => entry.late!.missed.includes(s)) : gone,
      later = gone.filter(s => !stages.includes(s));
    if (stages.length && stages.length === event.stages.length) return { error: 'A late entry runs at least one stage.' };
    const ahead = stages.filter(s => !gone.includes(s)),
      late = { wall: who.wall, missed: stages, ...(later.length ? { later } : {}), ...(ahead.length ? { ahead } : {}) };
    // (one driver in two groups is possible: the hall calls his cars one after the other. It is said before it is saved)
    const two = group ? twoGroups(event, entry, group.id) : '',
      r = addEntry(event, { ...entry, checkIn: 'in', late }, cfg, who, opts);
    if ('error' in r) return two && r.warnings ? { error: `${two} ${r.error}`, warnings: [two, ...r.warnings] } : r;
    if (two && !opts.anyway) return { error: two, warnings: [two] };
    const groups = event.groups.map(g =>
      g === group && !g.driverIds.includes(entry.driverId) ? { ...g, driverIds: [...g.driverIds, entry.driverId] } : g
    );
    return {
      event: { ...r.event, groups },
      entry: r.entry,
      warnings: two ? [two, ...r.warnings] : r.warnings,
      missed: stages.map(s => missedResult(event, entry.entryId, s, cfg, who.wall)),
      audit: {
        ...r.audit,
        action: 'lateEntry',
        after: { no: r.entry.no, groupId: entry.groupId, missed: stages, ...(later.length ? { later } : {}) }
      }
    };
  }
  // a real run on a stage that was missed: its result takes the place of the missed one
  function replaceMissed(
    results: readonly SF.RallyResult[],
    run: SF.RallyResult,
    who: Who
  ): { results: SF.RallyResult[]; audit: SF.RallyEventAudit } | Fail {
    const old = results.find(r => r.entryId === run.entryId && r.stage === run.stage);
    if (!old || old.reason !== 'missed') return { error: 'This stage was not missed.' };
    const small = (r: SF.RallyResult) => ({ status: r.status, us: r.shownUs ?? r.measuredUs });
    return {
      results: results.map(r => (r === old ? run : r)),
      audit: audit(who, 'missedStageRun', {
        entryId: run.entryId,
        stage: run.stage,
        runId: run.runId,
        before: small(old),
        after: small(run),
        reason: 'Ran the missed stage'
      })
    };
  }

  // ---- check-in (§6.5) ----
  const CHECKIN_WORDS: Record<SF.RallyCheckIn, string> = {
    notYet: 'not checked in',
    in: 'checked in',
    dns: 'did not start',
    wd: 'withdrawn'
  };
  function setCheckIn(event: Ev, entryId: string, state: SF.RallyCheckIn, who: Who, reason = ''): Done | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    return {
      event: { ...put(event, { ...c.entry, checkIn: state }), state: event.state === 'setup' ? 'checkin' : event.state },
      audit: audit(who, state === 'wd' ? 'withdraw' : 'checkIn', {
        entryId,
        before: { checkIn: c.entry.checkIn },
        after: { checkIn: state },
        reason
      })
    };
  }
  // the entry fee (entries.fee): paid or not, never an amount
  function setPaid(event: Ev, entryId: string, paid: boolean, who: Who): Done | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    const { paid: was, ...rest } = c.entry;
    return {
      event: put(event, paid ? { ...rest, paid: was || { wall: who.wall, by: who.by } } : rest),
      audit: audit(who, 'fee', {
        entryId,
        before: { paid: !!was },
        after: { paid },
        reason: paid ? 'Entry fee paid' : 'Entry fee not paid'
      })
    };
  }
  // the driver stops: the times stay, the entry is not classified
  const withdraw = (event: Ev, entryId: string, who: Who, reason = '') => setCheckIn(event, entryId, 'wd', who, reason);
  // A rally with an imaginary car in it (the demo rally, the virtual hall, a virtual Rally board) counts for nothing: no championship, no records, no personal
  // bests, no statistics, however it was planned. It counts again when the last imaginary result was run again by a real car, or voided.
  const imaginary = (event: Pick<Ev, 'simulated'>, results: readonly SF.RallyResult[]) =>
    !!event.simulated || results.some(r => !!r.sim && Rot.hasResult(r));
  // a no-show did not start any stage: DNS where there is no result yet
  function dnsResults(event: Ev, entryId: string, results: readonly SF.RallyResult[] = []): SF.RallyResult[] {
    return event.stages
      .filter(s => !results.some(r => r.entryId === entryId && r.stage === s.stage && Rot.hasResult(r)))
      .map(s => ({
        runId: `${entryId}@${s.stage}`,
        entryId,
        stage: s.stage,
        status: 'DNS' as const,
        measuredUs: null,
        stageUs: null,
        shownUs: null,
        accepted: true,
        reason: 'noShow'
      }));
  }

  // ---- scrutineering (§6.6) ----
  const scrutState = (entry: Entry): 'none' | 'passed' | 'failed' => entry.scrut[entry.scrut.length - 1]?.result ?? 'none';
  // One check of a car. Items not given are kept from the check before when they passed there. A measured item is judged against the class rules of its
  // field, unless the scrutineer says pass or fail himself.
  function scrutinise(
    event: Ev,
    entryId: string,
    check: { items: SF.RallyScrutItem[]; note?: string },
    cfg: SF.RallyCfg,
    who: Who
  ): (Done & { record: SF.RallyScrutRecord; open: string[] }) | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    const prev = c.entry.scrut[c.entry.scrut.length - 1],
      cls = event.classes.find(x => x.id === c.entry.classId);
    const items: SF.RallyScrutItem[] = [],
      open: string[] = [];
    for (const def of cfg.control.checklist.filter(x => x.on)) {
      const now = check.items.find(i => i.id === def.id);
      if (now && (ok(now.value) || now.pass !== undefined)) {
        const rules = (cls?.rules || []).filter(r => r.field === def.field);
        const pass = now.pass ?? rules.every(r => passes(now.value, r));
        items.push({ id: def.id, pass, ...(ok(now.value) ? { value: now.value } : {}) });
        continue;
      }
      const before = prev?.items.find(i => i.id === def.id && i.pass);
      if (before) items.push({ ...before, kept: true });
      else open.push(def.id);
    }
    if (open.length && !items.some(i => !i.pass)) return { error: 'Not every item of the checklist has been checked.' };
    const record: SF.RallyScrutRecord = {
      wall: who.wall,
      by: who.by,
      items,
      result: items.every(i => i.pass) && !open.length ? 'passed' : 'failed',
      note: check.note || ''
    };
    return {
      event: put(event, { ...c.entry, scrut: [...c.entry.scrut, record] }),
      record,
      open,
      audit: audit(who, 'scrutineering', {
        entryId,
        before: { result: scrutState(c.entry) },
        after: { result: record.result, failed: items.filter(i => !i.pass).map(i => i.id) },
        reason: record.note
      })
    };
  }
  // the Director lets a car start that failed (logged)
  function letStart(event: Ev, entryId: string, who: Who, reason: string): Done | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    if (!given(reason)) return { error: 'Give a reason.' };
    return {
      event: put(event, { ...c.entry, letStart: { wall: who.wall, by: who.by, reason } }),
      audit: audit(who, 'letStart', { entryId, before: { scrutineering: scrutState(c.entry) }, after: { letStart: true }, reason })
    };
  }

  // May this car be called to the line? (the entry's side: the hall also looks at the desks and the rotation)
  function mayCall(event: Ev, entryId: string, cfg: SF.RallyCfg): { ok: true; warnings: string[] } | Fail {
    if (event.state === 'final') return { error: LOCKED };
    const e = entryOf(event, entryId);
    if (!e) return { error: 'This entry is not in the event.' };
    if (e.checkIn !== 'in') return { error: `${nameOf(e)} is ${CHECKIN_WORDS[e.checkIn]}.` };
    const warnings: string[] = [];
    if (cfg.control.scrutineering) {
      const s = scrutState(e),
        // (a check after the Director's word asks for it again)
        let_ = e.letStart && e.letStart.wall >= (e.scrut[e.scrut.length - 1]?.wall ?? 0);
      const text = s === 'failed' ? `${nameOf(e)} failed scrutineering.` : `${nameOf(e)} has not been through scrutineering.`;
      if (s !== 'passed' && !let_) {
        if (s === 'failed' && cfg.control.failedCar === 'blocked') return { error: text };
        warnings.push(text);
      }
    }
    const p = e.parc[e.parc.length - 1];
    if (cfg.control.parcFerme && p && p.outWall === undefined) warnings.push(`${nameOf(e)} is in parc fermé.`);
    return { ok: true, warnings };
  }

  // ---- parc fermé (§6.12) ----
  // callWall: when the car is expected to be called (null: not known yet)
  function parcIn(event: Ev, entryId: string, callWall: number | null, cfg: SF.RallyCfg, who: Who): Done | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    const last = c.entry.parc[c.entry.parc.length - 1];
    if (last && last.outWall === undefined) return { error: `${nameOf(c.entry)} is already in parc fermé.` };
    const rec: SF.RallyParcRecord = {
      inWall: who.wall,
      outDueWall: callWall === null ? null : callWall - cfg.control.outBeforeTurnMin * MIN
    };
    return {
      event: put(event, { ...c.entry, parc: [...c.entry.parc, rec] }),
      audit: audit(who, 'parcIn', { entryId, after: { outDueWall: rec.outDueWall } })
    };
  }
  function parcOut(
    event: Ev,
    entryId: string,
    cfg: SF.RallyCfg,
    who: Who
  ): (Done & { lateMin: number; penalty: SF.RallyPending | null }) | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    const at = c.entry.parc.length - 1,
      rec = c.entry.parc[at];
    if (!rec || rec.outWall !== undefined) return { error: `${nameOf(c.entry)} is not in parc fermé.` };
    const lateMin = rec.outDueWall === null ? 0 : Math.max(0, Math.ceil((who.wall - rec.outDueWall) / MIN));
    const sec = lateMin * cfg.control.lateOutSecPerMin;
    const penalty: SF.RallyPending | null = sec
      ? { id: `parc-${entryId}-${at + 1}`, source: 'parcFerme', label: `Late out of parc fermé (${lateMin} min)`, sec }
      : null;
    const entry = { ...c.entry, parc: c.entry.parc.map((p, i) => (i === at ? { ...p, outWall: who.wall } : p)) };
    return {
      event: put(event, penalty ? addPending(entry, penalty) : entry),
      lateMin,
      penalty,
      audit: audit(who, 'parcOut', { entryId, before: { outDueWall: rec.outDueWall }, after: { outWall: who.wall, penaltySec: sec } })
    };
  }
  const addPending = (entry: Entry, p: SF.RallyPending): Entry => ({
    ...entry,
    pending: [...(entry.pending || []).filter(x => x.id !== p.id), p]
  });
  // the penalties that wait for the car's next run, taken off the entry: the hall puts them on the run
  function takePending(event: Ev, entryId: string): { event: Ev; penalties: SF.RallyPending[] } {
    const e = entryOf(event, entryId);
    if (!e?.pending?.length) return { event, penalties: [] };
    return { event: put(event, { ...e, pending: [] }), penalties: e.pending };
  }
  // One waiting penalty that the car's next run will not take, because there is none: the Director drops it, or gives it to a run it has (hall.settlePending)
  function dropPending(event: Ev, entryId: string, id: string, who: Who, reason: string): (Done & { penalty: SF.RallyPending }) | Fail {
    const c = change(event, entryId);
    if ('error' in c) return c;
    const penalty = c.entry.pending?.find(p => p.id === id);
    if (!penalty) return { error: `${nameOf(c.entry)} has no such penalty waiting.` };
    if (!given(reason)) return { error: 'Give a reason.' };
    return {
      event: put(event, { ...c.entry, pending: c.entry.pending!.filter(p => p !== penalty) }),
      penalty,
      audit: audit(who, 'dropPenalty', { entryId, before: { label: penalty.label, sec: penalty.sec }, reason })
    };
  }

  // ---- the state of the event (§6.13) ----
  // the first call starts the event
  function start(event: Ev, who: Who): Done | Fail {
    if (event.state === 'final') return { error: LOCKED };
    if (event.state === 'running') return { error: 'The event is already running.' };
    return {
      event: { ...event, state: 'running', slot: event.slot || 1, provisionalAt: null },
      audit: audit(who, 'start', { before: { state: event.state }, after: { state: 'running' } })
    };
  }
  // the runs that have no result yet, for every entry that takes part (a no-show has DNS everywhere, a withdrawn or excluded car is out)
  function openRuns(event: Pick<Ev, 'entries' | 'stages'>, results: readonly SF.RallyResult[]): { entryId: string; stage: number }[] {
    const done = new Set(results.filter(Rot.hasResult).map(r => r.entryId + '@' + r.stage)),
      gone = Rot.excluded(results);
    return event.entries
      .filter(e => e.checkIn === 'in' && !gone.has(e.entryId))
      .flatMap(e => event.stages.map(s => ({ entryId: e.entryId, stage: s.stage })))
      .filter(x => !done.has(x.entryId + '@' + x.stage));
  }
  // running ↔ provisional, by the results there are: provisional when every run has one (and back when a run is voided)
  function settle(event: Ev, results: readonly SF.RallyResult[], wall: number): Ev {
    const open = openRuns(event, results).length;
    if (event.state === 'running' && !open && results.length) return { ...event, state: 'provisional', provisionalAt: wall };
    if (event.state === 'provisional' && open) {
      const { unlocked: _, ...rest } = event; // (driven on after an unlock: the rules of the rulebook hold again)
      return { ...rest, state: 'running', provisionalAt: null };
    }
    return event;
  }
  // The Director publishes the result after the final check (items: RallyStandings.finalCheck). Refused while an item blocks it.
  function publish(event: Ev, items: readonly SF.RallyCheckLine[], who: Who): Done | Fail {
    if (event.state === 'final') return { error: 'The result is already final.' };
    if (event.state !== 'provisional') return { error: 'The event is not finished yet.' };
    const stop = items.filter(i => i.level === 'block');
    if (stop.length) return { error: 'Not possible yet: ' + stop.map(i => i.text).join(' ') };
    const { unlocked: _, ...rest } = event;
    return {
      event: { ...rest, state: 'final' },
      audit: audit(who, 'publish', { before: { state: event.state }, after: { state: 'final' } })
    };
  }
  function unlock(event: Ev, who: Who, reason: string): Done | Fail {
    if (event.state !== 'final') return { error: 'The event is not final.' };
    if (!given(reason)) return { error: 'Give a reason.' };
    return {
      event: { ...event, state: 'provisional', unlocked: true },
      audit: audit(who, 'unlock', { before: { state: 'final' }, after: { state: 'provisional' }, reason })
    };
  }

  // the slot that runs now, moved on by the Director or by itself (rotation.canAdvance)
  function nextSlot(event: Ev, who: Who): Done | Fail {
    if (event.state === 'final') return { error: LOCKED };
    if (!event.rotation || event.slot >= event.rotation.slots) return { error: 'This is the last slot.' };
    return {
      event: { ...event, slot: event.slot + 1 },
      audit: audit(who, 'nextSlot', { before: { slot: event.slot }, after: { slot: event.slot + 1 } })
    };
  }

  const api = {
    create,
    entryOf,
    stageCfg,
    maxTimeUs,
    eligible,
    classesFor,
    checkClass,
    checkLimits,
    nextNumber,
    checkNumber,
    checkSeason,
    setBreaks,
    setPaid,
    addEntry,
    missedStages,
    twoGroups,
    missedResult,
    addLateEntry,
    replaceMissed,
    setCheckIn,
    withdraw,
    dnsResults,
    imaginary,
    scrutState,
    scrutinise,
    letStart,
    mayCall,
    parcIn,
    parcOut,
    addPending,
    takePending,
    dropPending,
    start,
    openRuns,
    settle,
    publish,
    unlock,
    nextSlot
  };
  root.RallyEvent = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyEvent: typeof RallyEventLib;
