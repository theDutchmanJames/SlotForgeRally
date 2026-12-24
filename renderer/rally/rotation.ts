// Groups and rotation of a rally (ENGINE-SPEC §6.7–§6.10): the groups maker, the golf rotation planner with hand edits and its checks, the slot timer and
// late groups, the run order per stage, and who is where now. Pure: plain data in, new plain data out, the time passed in.
// A `slot` is counted from 1, as on the screens (rotation.cells[slot − 1]); only runOrder's slotIndex is counted from 0.
// Choices where the spec is silent:
// - A group has left a stage when every car has a result there, or when one of its cars has a result on the stage of a later slot (a skipped or voided
//   run must not keep the whole hall waiting).
// - Run orders are repaired (no driver or shared car back to back) for every kind of order, not only for "turns".
const RallyRotationLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Rng: typeof RallyRng = typeof module !== 'undefined' ? require!('./rng.js') : root.RallyRng;
  type Cfg = Pick<SF.RallyCfg, 'groups'>;
  type Results = readonly (Pick<SF.RallyResult, 'entryId' | 'stage' | 'status' | 'wall' | 'ahead'> &
    Partial<Pick<SF.RallyResult, 'made' | 'measuredUs'>>)[];
  const MIN = 60000;

  // ---- groups ----
  // A … Z, AA, AB …
  const groupId = (i: number): string => (i < 26 ? '' : groupId(Math.floor(i / 26) - 1)) + String.fromCharCode(65 + (i % 26));

  // how many groups: D / size rounded half up, moved to the nearest number that keeps every group within size ± 1 (where there is one)
  function groupCount(drivers: number, size: number): number {
    if (drivers <= 0) return 0;
    const s = Math.max(1, Math.floor(size)),
      first = Math.max(1, Math.floor(drivers / s + 0.5));
    const fits = (g: number) => g >= 1 && g <= drivers && Math.floor(drivers / g) >= s - 1 && Math.ceil(drivers / g) <= s + 1;
    for (let d = 0; d < drivers; d++) for (const g of [first + d, first - d]) if (fits(g)) return g;
    return Math.min(first, drivers);
  }
  // the sizes, the bigger groups first: 17 in 4 → 5, 4, 4, 4
  function groupSizes(drivers: number, size: number): number[] {
    const g = groupCount(drivers, size);
    return Array.from({ length: g }, (_, i) => Math.floor(drivers / g) + (i < drivers % g ? 1 : 0));
  }

  // the entries that take part: checked in, not withdrawn and not a no-show
  const starters = (entries: readonly SF.RallyEntry[]) => entries.filter(e => e.checkIn === 'in');

  // the drivers of the entries that take part, in entry order, with their cars
  function driversOf(entries: readonly SF.RallyEntry[]): SF.RallyGroupDriver[] {
    const by = new Map<string, SF.RallyGroupDriver>();
    for (const e of starters(entries)) {
      const d = by.get(e.driverId);
      if (d) d.carIds.push(e.carId);
      else by.set(e.driverId, { driverId: e.driverId, carIds: [e.carId], classId: e.classId });
    }
    return [...by.values()];
  }

  // the drivers who stay together: they share a car, or were paired by hand
  function unitsOf(drivers: readonly SF.RallyGroupDriver[], keepShared: boolean, pairs: readonly string[][] = []): SF.RallyGroupDriver[][] {
    const unit = new Map<string, number>(drivers.map((d, i) => [d.driverId, i]));
    const join = (a: string, b: string) => {
      const ua = unit.get(a),
        ub = unit.get(b);
      if (ua === undefined || ub === undefined || ua === ub) return;
      const to = Math.min(ua, ub),
        from = Math.max(ua, ub);
      for (const [k, v] of unit) if (v === from) unit.set(k, to);
    };
    if (keepShared) {
      const first = new Map<string, string>();
      for (const d of drivers)
        for (const c of d.carIds) {
          const f = first.get(c);
          if (f === undefined) first.set(c, d.driverId);
          else join(f, d.driverId);
        }
    }
    for (const p of pairs) for (let i = 1; i < p.length; i++) join(p[0], p[i]);
    const out = new Map<number, SF.RallyGroupDriver[]>();
    for (const d of drivers) {
      const u = unit.get(d.driverId)!;
      out.set(u, [...(out.get(u) || []), d]);
    }
    return [...out.values()];
  }

  // The groups of an event. opts.pairs: drivers kept together by hand; opts.current: the groups there are (byHand leaves them as they are);
  // opts.classOrder: the class ids in the order of the rulebook (byClass).
  function makeGroups(
    drivers: readonly SF.RallyGroupDriver[],
    cfg: Cfg,
    seed: number = 1,
    opts: { pairs?: string[][]; current?: SF.RallyGroup[]; classOrder?: string[] } = {}
  ): SF.RallyGroup[] {
    const g = cfg.groups;
    if (g.make === 'byHand' && opts.current?.length) return opts.current.map(x => ({ id: x.id, driverIds: x.driverIds.slice() }));
    const caps = groupSizes(drivers.length, g.size);
    const groups = caps.map((cap, i) => ({ id: groupId(i), cap, cars: 0, driverIds: [] as string[] }));
    const plain = () => groups.map(x => ({ id: x.id, driverIds: x.driverIds }));
    if (g.make === 'byHand') return plain();
    let units = unitsOf(drivers, g.keepSharedTogether, opts.pairs);
    const carsOf = (u: SF.RallyGroupDriver[]) => u.reduce((n, d) => n + d.carIds.length, 0);
    const room = (x: (typeof groups)[number]) => x.cap - x.driverIds.length;
    const put = (x: (typeof groups)[number], u: SF.RallyGroupDriver[]) => {
      x.driverIds.push(...u.map(d => d.driverId));
      x.cars += carsOf(u);
    };
    // (a unit that fits nowhere goes where there is most room)
    const roomiest = () => groups.reduce((a, b) => (room(b) > room(a) ? b : a));

    if (g.make === 'random') {
      units = Rng.shuffle(units, Rng.keyed(seed, 'groups', 0, 'random'));
      let at = 0;
      for (const u of units) {
        let x = null;
        for (let k = 0; k < groups.length && !x; k++) {
          const c = groups[(at + k) % groups.length];
          if (room(c) >= u.length) x = c;
        }
        x = x || roomiest();
        put(x, u);
        at = (groups.indexOf(x) + 1) % groups.length;
      }
      return plain();
    }
    if (g.make === 'byClass') {
      const order = [...(opts.classOrder || []), ...drivers.map(d => d.classId || '')];
      units = units
        .map((u, i) => ({ u, i, c: order.indexOf(u[0].classId || '') }))
        .sort((a, b) => a.c - b.c || a.i - b.i)
        .map(x => x.u);
      for (const u of units) put(groups.find(x => room(x) >= u.length) || roomiest(), u);
      return plain();
    }
    // balanced: the biggest units first, each into the group with the fewest cars that still has room
    units = units
      .map((u, i) => ({ u, i }))
      .sort((a, b) => b.u.length - a.u.length || carsOf(b.u) - carsOf(a.u) || a.i - b.i)
      .map(x => x.u);
    for (const u of units) {
      const open = groups.filter(x => room(x) >= u.length);
      put(open.length ? open.reduce((a, b) => (b.cars < a.cars ? b : a)) : roomiest(), u);
    }
    return plain();
  }

  // Moves a driver to another group. A driver who shares a car stays with the other driver of it: the move is refused, unless opts.together takes them all.
  function moveDriver(
    groups: readonly SF.RallyGroup[],
    driverId: string,
    toGroup: string,
    opts: { drivers?: readonly SF.RallyGroupDriver[]; keepSharedTogether?: boolean; together?: boolean } = {}
  ): { groups: SF.RallyGroup[] } | { error: string; with?: string[] } {
    if (!groups.some(g => g.id === toGroup)) return { error: `There is no group ${toGroup}.` };
    const from = groups.find(g => g.driverIds.includes(driverId));
    let ids = [driverId];
    if (opts.keepSharedTogether !== false && opts.drivers) {
      const unit = unitsOf(opts.drivers, true).find(u => u.some(d => d.driverId === driverId));
      const others = (unit || [])
        .map(d => d.driverId)
        .filter(id => id !== driverId && !groups.find(g => g.id === toGroup)!.driverIds.includes(id));
      if (others.length && !opts.together) return { error: 'This driver shares a car and must stay in the same group.', with: others };
      ids = [driverId, ...others];
    }
    if (from?.id === toGroup) return { groups: groups.map(g => ({ id: g.id, driverIds: g.driverIds.slice() })) };
    return {
      groups: groups.map(g => {
        const left = g.driverIds.filter(id => !ids.includes(id));
        return { id: g.id, driverIds: g.id === toGroup ? [...left, ...ids] : left };
      })
    };
  }

  // Whether an entry belongs to a group ('*': everybody). A group is its entries: a driver can have a second car in another group, and that car is not of
  // this one. An entry that does not name a group yet goes with its driver.
  const inGroup = (e: SF.RallyEntry, group: SF.RallyGroup) =>
    group.id !== '*' && e.groupId ? e.groupId === group.id : group.driverIds.includes(e.driverId);
  // the entries of a group that run, in entry order
  const carsOfGroup = (group: SF.RallyGroup, entries: readonly SF.RallyEntry[]) => starters(entries).filter(e => inGroup(e, group));

  // the time a group needs on a stage against the slot it has
  function slotLoad(cars: number, cfg: Cfg, slotMin: number = cfg.groups.slotMin) {
    const needSec = cars * cfg.groups.perCarSec;
    return { cars, needSec, needMin: needSec / 60, slotMin, over: needSec > slotMin * 60 };
  }

  // ---- the rotation ----
  function planRotation(
    groups: readonly (SF.RallyGroup | string)[],
    stages: readonly (SF.RallyEventStage | number)[],
    cfg: Cfg,
    seed: number | null = null,
    opts: { how?: 'balanced' | 'random' } = {}
  ): SF.RallyRotation | null {
    const mode = cfg.groups.mode;
    if (mode === 'free' || mode === 'none') return null; // (no plan)
    let gs = groups.map(g => (typeof g === 'string' ? g : g.id)),
      ss = stages.map(s => (typeof s === 'number' ? s : s.stage));
    const how = opts.how || 'balanced';
    if (how === 'random') {
      gs = Rng.shuffle(gs, Rng.keyed(seed ?? 1, 'rotation', 0, 'groups'));
      ss = Rng.shuffle(ss, Rng.keyed(seed ?? 1, 'rotation', 0, 'stages'));
    }
    const S = ss.length,
      G = gs.length;
    const rot: SF.RallyRotation = { mode, how, seed: how === 'random' ? (seed ?? 1) : null, slots: 0, stages: ss, groups: gs, cells: [] };
    if (!S || !G) return rot;
    const N = mode === 'fixed' ? S + G - 1 : Math.max(S, G);
    for (let s = 0; s < N; s++)
      rot.cells.push(
        Object.fromEntries(
          gs.map((id, g) => {
            const p = mode === 'fixed' ? s - g : (Math.floor((g * N) / G) + s) % N;
            return [id, p >= 0 && p < S ? ss[p] : null];
          })
        )
      );
    rot.slots = N;
    return rot;
  }

  const cellOf = (rot: SF.RallyRotation, slot: number, group: string): number | null => rot.cells[slot - 1]?.[group] ?? null;

  // One cell by hand (slot 1…n; one past the end adds a slot). The result can have problems: validate() lists them.
  function setCell(
    rot: SF.RallyRotation,
    slot: number,
    group: string,
    stage: number | null
  ): { rotation: SF.RallyRotation } | { error: string } {
    if (!Number.isInteger(slot) || slot < 1 || slot > rot.slots + 1) return { error: `There is no slot ${slot}.` };
    if (!rot.groups.includes(group)) return { error: `There is no group ${group}.` };
    if (stage !== null && !rot.stages.includes(stage)) return { error: `There is no stage ${stage}.` };
    const cells = rot.cells.map(c => ({ ...c }));
    if (slot > rot.slots) cells.push(Object.fromEntries(rot.groups.map(g => [g, null])));
    cells[slot - 1][group] = stage;
    return { rotation: { ...rot, slots: cells.length, cells } };
  }

  function validate(rot: SF.RallyRotation): SF.RallyRotationIssue[] {
    const out: SF.RallyRotationIssue[] = [];
    rot.cells.forEach((c, i) => {
      const slot = i + 1;
      for (const stage of rot.stages) {
        const here = rot.groups.filter(g => c[g] === stage);
        if (here.length > 1)
          out.push({
            id: 'stageTwice',
            level: 'block',
            slot,
            stage,
            text: `Slot ${slot}: groups ${here.join(' and ')} are both on stage ${stage}.`
          });
      }
    });
    for (const group of rot.groups) {
      const row = rot.cells.map(c => c[group] ?? null);
      for (const stage of rot.stages) {
        const n = row.filter(x => x === stage).length;
        if (n > 1) out.push({ id: 'groupTwice', level: 'block', group, stage, text: `Group ${group} runs stage ${stage} ${n} times.` });
        if (!n) out.push({ id: 'missing', level: 'block', group, stage, text: `Group ${group} does not run stage ${stage}.` });
      }
      row.forEach((x, i) => {
        if (x !== null && !rot.stages.includes(x))
          out.push({ id: 'unknownStage', level: 'block', slot: i + 1, group, stage: x, text: `There is no stage ${x}.` });
      });
      // (in a fixed order the groups wait their turn at the start and are done at the end: only a gap in between counts there)
      const run = row.map((x, i) => (x === null ? -1 : i)).filter(i => i >= 0),
        from = rot.mode === 'fixed' ? (run[0] ?? row.length) : 0,
        to = rot.mode === 'fixed' ? (run[run.length - 1] ?? -1) : row.length - 1;
      for (let i = from + 1; i <= to; i++)
        if (row[i] === null && row[i - 1] === null)
          out.push({ id: 'restTwice', level: 'warn', slot: i + 1, group, text: `Group ${group} rests in slots ${i} and ${i + 1}.` });
    }
    return out;
  }

  // ---- the slot timer ----
  type Plan = Pick<SF.RallyEvent, 'startWall'> & Partial<Pick<SF.RallyEvent, 'breaks' | 'stages' | 'rotation'>>;
  // the planned times of slot k (1…n); a stage may have a length of its own
  function slotTimes(plan: Plan, slot: number, cfg: Cfg, stage?: number) {
    const g = cfg.groups;
    const extra = (plan.breaks || []).filter(b => b.afterSlot < slot).reduce((n, b) => n + b.min, 0);
    const startWall = (plan.startWall ?? 0) + ((slot - 1) * (g.slotMin + g.changeoverMin) + extra) * MIN;
    const own = stage === undefined ? undefined : plan.stages?.find(s => s.stage === stage)?.slotMin;
    return { slot, startWall, endWall: startWall + (own || g.slotMin) * MIN };
  }
  // the clock of a slot: the one given, or the one the plan says it is
  function slotClock(plan: Plan, cfg: Cfg, nowWall: number, slot?: number, stage?: number): SF.RallySlotClock {
    const last = plan.rotation?.slots || 1;
    let k = slot || 1;
    if (!slot) while (k < last && slotTimes(plan, k + 1, cfg).startWall <= nowWall) k++;
    const t = slotTimes(plan, k, cfg, stage);
    const phase = nowWall < t.startWall ? 'before' : nowWall < t.endWall ? 'stage' : k < last ? 'changeover' : 'over';
    const pause = phase === 'changeover' ? breakAfter(plan, k) : null;
    return { ...t, leftMs: Math.max(0, t.endWall - nowWall), phase, ...(pause ? { pause } : {}) };
  }
  // the break after a slot (more than one there: their minutes together, the name of the first that has one)
  function breakAfter(plan: Partial<Pick<SF.RallyEvent, 'breaks'>>, slot: number): { min: number; name: string } | null {
    const l = (plan.breaks || []).filter(b => b.afterSlot === slot && b.min > 0);
    return l.length ? { min: l.reduce((n, b) => n + b.min, 0), name: l.find(b => b.name)?.name || '' } : null;
  }

  // How late a group is on its stage. `ran` cars have run since its first call, the last one done at lastDoneWall: from two cars on their own pace is used.
  function lateState(
    x: {
      startWall: number;
      endWall: number;
      nowWall: number;
      firstCallWall: number | null;
      cars: number;
      ran: number;
      lastDoneWall?: number | null;
    },
    cfg: Cfg
  ): SF.RallyLateState {
    const g = cfg.groups;
    const startDelayMs = Math.max(0, (x.firstCallWall ?? x.nowWall) - x.startWall);
    const own = x.ran >= 2 && x.firstCallWall !== null && x.lastDoneWall ? (x.lastDoneWall - x.firstCallWall) / x.ran : null;
    const projectedEndWall = Math.max(x.nowWall, x.startWall) + Math.max(0, x.cars - x.ran) * (own ?? g.perCarSec * 1000);
    const overrunMs = projectedEndWall - x.endWall;
    // The pace alone is a guess: at the start of a slot a group is only late by how late it came; what its cars still need counts from half-way the slot.
    const sure = x.nowWall >= (x.startWall + x.endWall) / 2;
    // (a group that is done is not late any more)
    const lateMs = x.ran >= x.cars && x.cars > 0 ? 0 : Math.max(0, startDelayMs, sure ? overrunMs : 0);
    return {
      startDelayMs,
      projectedEndWall,
      overrunMs,
      lateMs,
      lateMin: Math.floor(lateMs / MIN),
      amber: lateMs > 0 && lateMs >= g.lateWarnMin * MIN
    };
  }

  // ---- who has run what ----
  const hasResult = (r: { status: SF.RallyStatus | null }) => r.status !== null && r.status !== undefined;
  // a result of a car that came: the DNS a no-show has on every stage is none
  const isRun = (r: { status: SF.RallyStatus | null; reason?: string }) => hasResult(r) && !(r.status === 'DNS' && r.reason === 'noShow');
  const ranKey = (entryId: string, stage: number) => entryId + '@' + stage;
  const doneSet = (results: Results) => new Set(results.filter(hasResult).map(r => ranKey(r.entryId, r.stage)));

  // The cars that were excluded: one result says it, and it takes the car out of the rally. No stage waits for them or calls them; when the exclusion is
  // undone they are back.
  const excluded = (results: readonly { entryId: string; status: SF.RallyStatus | null }[]) =>
    new Set(results.filter(r => r.status === 'EXC').map(r => r.entryId));

  /** per group: the stages it has left, in the order of the plan (a late entry that still runs one of them does not call its group back) */
  function stagesLeft(event: Pick<SF.RallyEvent, 'groups' | 'entries' | 'rotation'>, results: Results): Record<string, number[]> {
    const done = doneSet(results),
      gone = excluded(results),
      // (what shows that a group moved on: a run of one of its cars. Not of a car the Director sent ahead, and not a result without a run, which a car can
      // have on a stage to come: a DNS, an exclusion, heavy damage)
      own = doneSet(results.filter(r => !r.ahead && !r.made && r.status !== 'DNS' && !(r.status === 'EXC' && r.measuredUs === null))),
      out: Record<string, number[]> = {};
    for (const g of event.groups) {
      const cars = carsOfGroup(g, event.entries);
      const row = (event.rotation?.cells || []).map(c => c[g.id] ?? null);
      const any = row.map(st => st !== null && cars.some(e => own.has(ranKey(e.entryId, st)) && !e.late?.ahead?.includes(st)));
      out[g.id] = row.filter((st, i): st is number => {
        if (st === null) return false;
        return (
          cars.every(e => gone.has(e.entryId) || done.has(ranKey(e.entryId, st)) || e.late?.later?.includes(st)) ||
          any.slice(i + 1).some(Boolean)
        );
      });
    }
    return out;
  }

  // The cars that are still to run a stage their group has left: nobody calls them there any more, whatever the cause. later: the Director chose that when
  // the car was entered. A car without a group is with none, so no stage calls it (group null).
  function leftBehind(event: Pick<SF.RallyEvent, 'groups' | 'entries' | 'rotation' | 'stages'>, results: Results): SF.RallyLeftBehind[] {
    if (!event.rotation) return [];
    const done = doneSet(results),
      gone = excluded(results),
      left = stagesLeft(event, results);
    return event.stages.flatMap(({ stage }) =>
      starters(event.entries).flatMap(e => {
        const g = event.groups.find(x => inGroup(e, x));
        if (gone.has(e.entryId) || done.has(ranKey(e.entryId, stage)) || (g && !left[g.id].includes(stage))) return [];
        return [{ stage, entryId: e.entryId, group: g?.id ?? null, later: !!e.late?.later?.includes(stage) }];
      })
    );
  }

  // The slots in which a car would have to be on two stages at once, or its driver would, when it is put in this group: another entry of the same driver
  // or of the same car is in another group, and both groups have a stage then. From: the first slot that still counts.
  function twoPlaces(
    event: Pick<SF.RallyEvent, 'groups' | 'entries' | 'rotation'>,
    entry: { entryId?: string; driverId: string; carId: string },
    group: string,
    from = 1
  ): { entryId: string; group: string; slots: number[] }[] {
    const rot = event.rotation;
    if (!rot) return [];
    return event.entries
      .filter(e => e.entryId !== entry.entryId && e.checkIn !== 'wd' && e.checkIn !== 'dns')
      .filter(e => e.driverId === entry.driverId || e.carId === entry.carId)
      .flatMap(e => {
        const g = event.groups.find(x => inGroup(e, x));
        if (!g || g.id === group) return [];
        const slots = rot.cells
          .map((_, i) => i + 1)
          .filter(k => k >= from && cellOf(rot, k, group) !== null && cellOf(rot, k, g.id) !== null);
        return slots.length ? [{ entryId: e.entryId, group: g.id, slots }] : [];
      });
  }

  // Who holds each stage in a slot. A group is on the first stage it has not left; a late group keeps its stage, the group due there waits.
  function occupancy(
    event: Pick<SF.RallyEvent, 'groups' | 'entries' | 'rotation' | 'stages'>,
    slot: number,
    results: Results
  ): SF.RallyOccupancy[] {
    const rot = event.rotation,
      left = stagesLeft(event, results);
    const at = new Map<string, { slot: number; stage: number }>();
    if (rot)
      for (const g of rot.groups)
        for (let k = 1; k <= Math.min(slot, rot.slots); k++) {
          const st = cellOf(rot, k, g);
          if (st !== null && !(left[g] || []).includes(st)) {
            at.set(g, { slot: k, stage: st });
            break;
          }
        }
    return event.stages.map(({ stage }) => {
      const here = [...at].filter(([, x]) => x.stage === stage).sort((a, b) => a[1].slot - b[1].slot);
      const due = rot ? rot.groups.find(g => cellOf(rot, slot, g) === stage) : undefined;
      const holder = here[0];
      const waiting = due && due !== holder?.[0] && !(left[due] || []).includes(stage) ? due : (here[1]?.[0] ?? null);
      return { stage, group: holder?.[0] ?? null, fromSlot: holder?.[1].slot ?? null, late: !!holder && holder[1].slot < slot, waiting };
    });
  }

  // Is every stage of this slot free (each group has left the stage it had)? Then the next slot can start; with autoAdvance it does so by itself.
  function canAdvance(event: Pick<SF.RallyEvent, 'groups' | 'entries' | 'rotation' | 'stages'>, slot: number, results: Results, cfg: Cfg) {
    const busy = occupancy(event, slot, results).filter(o => o.group !== null),
      last = slot >= (event.rotation?.slots || 0);
    return {
      free: !busy.length,
      busy: busy.map(o => ({ stage: o.stage, group: o.group as string })),
      last,
      auto: cfg.groups.autoAdvance && !busy.length && !last && slot >= 1
    };
  }

  // May this group run this stage now? (the hall asks before a call; the Director can override it)
  function mayRun(
    event: Pick<SF.RallyEvent, 'groups' | 'entries' | 'rotation' | 'stages'>,
    group: string | null,
    stage: number,
    slot: number,
    results: Results,
    cfg: Cfg
  ): { ok: true } | { error: string } {
    const mode = cfg.groups.mode;
    if (mode === 'none') return { ok: true };
    if (!group) return { error: 'This car is not in a group.' };
    if (mode === 'free') {
      const g = event.groups.find(x => x.id === group),
        done = doneSet(results),
        gone = excluded(results),
        cars = g ? carsOfGroup(g, event.entries).filter(e => !gone.has(e.entryId)) : [];
      if (cars.length && cars.every(e => done.has(ranKey(e.entryId, stage))))
        return { error: `Group ${group} has already run stage ${stage}.` };
      return { ok: true };
    }
    const o = occupancy(event, slot, results).find(x => x.stage === stage);
    if (o?.group === group) return { ok: true };
    return { error: o?.group ? `Group ${o.group} is on stage ${stage} now.` : `Group ${group} is not on stage ${stage} in slot ${slot}.` };
  }

  // ---- the run order ----
  const clash = (a: SF.RallyEntry, b: SF.RallyEntry) => a.driverId === b.driverId || a.carId === b.carId;
  // The order with no driver and no shared car back to back, as near to the given one as can be: the next car is always the earliest one that fits.
  // null when there is no such order.
  function spread(list: SF.RallyEntry[]): SF.RallyEntry[] | null {
    let tries = 0;
    const walk = (done: SF.RallyEntry[], rest: SF.RallyEntry[]): SF.RallyEntry[] | null => {
      if (!rest.length) return done;
      if (++tries > 20000) return null;
      const prev = done[done.length - 1];
      for (let i = 0; i < rest.length; i++) {
        if (prev && clash(prev, rest[i])) continue;
        const r = walk([...done, rest[i]], [...rest.slice(0, i), ...rest.slice(i + 1)]);
        if (r) return r;
      }
      return null;
    };
    return walk([], list);
  }

  // The cars of a group in the order they run on a stage. slotIndex: 0 = the first slot. ctx.standings: the entry ids in the order of the standings
  // (reverseStandings); ctx.classes: the class ids in the order of the rulebook; ctx.rotation: a rest slot does not count as a turn.
  function runOrder(
    group: SF.RallyGroup,
    stageNo: number,
    slotIndex: number,
    cfg: Cfg,
    ctx: {
      entries: readonly SF.RallyEntry[];
      rotation?: SF.RallyRotation | null;
      standings?: string[];
      classes?: string[];
      seed?: number;
    }
  ): string[] {
    const cars = carsOfGroup(group, ctx.entries);
    let list = cars.slice();
    const by = (key: (e: SF.RallyEntry) => number) =>
      cars
        .map((e, i) => ({ e, i, k: key(e) }))
        .sort((a, b) => a.k - b.k || a.i - b.i)
        .map(x => x.e);
    switch (cfg.groups.runOrder) {
      case 'entry':
        break;
      case 'carNumber':
        list = by(e => e.no);
        break;
      case 'class': {
        const order = [...(ctx.classes || []), ...cars.map(e => e.classId)];
        list = by(e => order.indexOf(e.classId));
        break;
      }
      case 'reverseStandings': {
        // (the slowest first; a car without a place yet goes before them)
        const pos = ctx.standings || [];
        list = by(e => (pos.includes(e.entryId) ? -pos.indexOf(e.entryId) : -Infinity));
        if (!pos.length) list = cars.slice();
        break;
      }
      case 'random':
        list = Rng.shuffle(cars, Rng.keyed(ctx.seed ?? 1, 'order', stageNo, group.id + '|' + slotIndex));
        break;
      default: {
        const rot = ctx.rotation;
        const turn = rot ? rot.cells.slice(0, slotIndex).filter(c => (c[group.id] ?? null) !== null).length : slotIndex;
        const drivers = [...new Set(cars.map(e => e.driverId))],
          t = drivers.length ? turn % drivers.length : 0,
          turns = [...drivers.slice(t), ...drivers.slice(0, t)];
        const own = turns.map(d => cars.filter(e => e.driverId === d));
        list = [];
        for (let pass = 0; own.some(o => o.length > pass); pass++) for (const o of own) if (o[pass]) list.push(o[pass]);
      }
    }
    return (spread(list) || list).map(e => e.entryId);
  }

  // what is wrong with an order: a driver or a shared car back to back, cars that are not there or do not belong (when `cars` says who should run)
  function checkOrder(order: readonly string[], entries: readonly SF.RallyEntry[], cars?: readonly string[]): SF.RallyOrderIssue[] {
    const by = new Map(entries.map(e => [e.entryId, e])),
      out: SF.RallyOrderIssue[] = [];
    for (let i = 1; i < order.length; i++) {
      const a = by.get(order[i - 1]),
        b = by.get(order[i]);
      if (!a || !b) continue;
      if (a.driverId === b.driverId) out.push({ id: 'driver', at: i, entryIds: [a.entryId, b.entryId] });
      else if (a.carId === b.carId) out.push({ id: 'sharedCar', at: i, entryIds: [a.entryId, b.entryId] });
    }
    if (cars) {
      const missing = cars.filter(c => !order.includes(c)),
        extra = order.filter((c, i) => !cars.includes(c) || order.indexOf(c) !== i);
      if (missing.length) out.push({ id: 'missing', entryIds: missing });
      if (extra.length) out.push({ id: 'extra', entryIds: extra });
    }
    return out;
  }

  // A skipped car keeps its turn: it runs after the next car that still has to run.
  function skipCar(order: readonly string[], entryId: string, done: ReadonlySet<string> | readonly string[] = []): string[] {
    const ran = new Set(done),
      list = order.slice(),
      at = list.indexOf(entryId);
    if (at < 0) return list;
    const next = list.findIndex((c, i) => i > at && !ran.has(c));
    if (next < 0) return list;
    list.splice(at, 1);
    list.splice(next, 0, entryId); // (the next car moved one place up)
    return list;
  }

  const orderKey = (stage: number, slot: number) => stage + '@' + slot;
  // every driver of the event as one group (groups.mode = none: one run order per stage)
  const everyone = (entries: readonly SF.RallyEntry[]): SF.RallyGroup => ({ id: '*', driverIds: driversOf(entries).map(d => d.driverId) });
  // the order of a group on a stage in a slot: the one set by hand (with cars that came later at the end), or the rule's
  function orderOf(event: SF.RallyEvent, groupIdOrAll: string, stage: number, slot: number, cfg: Cfg, standings?: string[]): string[] {
    const group = groupIdOrAll === '*' ? everyone(event.entries) : event.groups.find(g => g.id === groupIdOrAll);
    if (!group) return [];
    const cars = carsOfGroup(group, event.entries).map(e => e.entryId),
      hand = event.runOrders[orderKey(stage, slot)];
    if (hand) return [...hand.filter(c => cars.includes(c)), ...cars.filter(c => !hand.includes(c))];
    return runOrder(group, stage, slot - 1, cfg, {
      entries: event.entries,
      rotation: event.rotation,
      standings,
      classes: event.classes.map(c => c.id),
      seed: event.seed
    });
  }

  // Who marshals (groups.marshals). ownGroup: the driver who ran last before this car, and for the first car of the group its last one, so that everybody
  // does it once; never the driver of the car itself, nor somebody whose car is on another stage. freeGroup: the drivers of the groups that have no stage in
  // this slot, one per stage in the order of the stages; a stage that is left over takes its own group.
  function marshalFor(
    event: SF.RallyEvent,
    stage: number,
    slot: number,
    order: readonly string[],
    car: string | null | undefined,
    cfg: Cfg,
    busy: readonly string[] = []
  ): string | null {
    const how = cfg.groups.marshals ?? 'ownGroup',
      at = car ? order.indexOf(car) : -1,
      entry = (id: string) => event.entries.find(e => e.entryId === id);
    if (how === 'none' || at < 0) return null;
    if (how === 'freeGroup' && event.rotation) {
      const rot = event.rotation,
        free = event.groups.filter(g => cellOf(rot, slot, g.id) === null).flatMap(g => carsOfGroup(g, event.entries)),
        one = free.filter((e, i) => free.findIndex(x => x.driverId === e.driverId) === i)[event.stages.findIndex(s => s.stage === stage)];
      if (one) return one.entryId;
    }
    const no = [entry(car!)?.driverId, ...busy.map(id => entry(id)?.driverId)];
    for (let k = 1; k < order.length; k++) {
      const id = order[(at - k + order.length) % order.length];
      if (!no.includes(entry(id)?.driverId)) return id;
    }
    return null;
  }
  // now: for the car on the stage, or the one that comes when nobody is there. next: for the car after that
  function marshals(
    event: SF.RallyEvent,
    stage: number,
    slot: number,
    x: { order: readonly string[]; onStage: string | null; next: readonly string[]; busy?: readonly string[]; free?: boolean },
    cfg: Cfg
  ): SF.RallyMarshals {
    const cars = [...(x.onStage ? [x.onStage] : []), ...x.next.filter(c => c !== x.onStage)],
      of = (car: string | undefined) => marshalFor(event, stage, slot, x.order, car, cfg, x.busy);
    // (a free stage: its group is still to come)
    return x.free ? { now: null, next: of(cars[0]) } : { now: of(cars[0]), next: of(cars[1]) };
  }

  // Who is where now, per stage (the rotation strip of Hall Control). live.desks: the desks as the hall shows them; live.results: the official results.
  function whereNow(
    event: SF.RallyEvent,
    nowWall: number,
    live: {
      results: readonly SF.RallyResult[];
      desks?: readonly { stage: number; state: string; entryId: string | null }[];
      standings?: string[];
    },
    cfg: Cfg
  ): SF.RallyWhereNow[] {
    const rot = event.rotation,
      mode = cfg.groups.mode;
    const slot = event.slot || (rot && event.startWall !== null ? slotClock(event, cfg, nowWall).slot : 1);
    const done = doneSet(live.results),
      gone = excluded(live.results),
      hold = occupancy(event, slot, live.results);
    return event.stages.map(({ stage }) => {
      const o = hold.find(x => x.stage === stage)!;
      const desk = live.desks?.find(d => d.stage === stage),
        onStage = desk?.entryId ?? null;
      const last = live.results
        .filter(r => r.stage === stage && hasResult(r) && r.wall !== undefined)
        .reduce<SF.RallyResult | null>((a, r) => (!a || r.wall! >= a.wall! ? r : a), null);
      const here = event.entries.find(e => e.entryId === onStage)?.groupId ?? null;
      const group = mode === 'none' ? null : mode === 'free' ? here : o.group;
      let order: string[] = [],
        nextGroup: SF.RallyWhereNow['nextGroup'] = null;
      if (mode === 'none') order = orderOf(event, '*', stage, stage, cfg, live.standings);
      else if (group) order = orderOf(event, group, stage, o.fromSlot ?? slot, cfg, live.standings);
      else if (rot) {
        // (free now: the group that waits for it, or the next one of the plan)
        for (let k = o.waiting ? slot : slot + 1; k <= rot.slots && !nextGroup; k++) {
          const g = rot.groups.find(x => cellOf(rot, k, x) === stage);
          if (g) {
            nextGroup = { group: g, slot: k, startWall: event.startWall === null ? null : slotTimes(event, k, cfg).startWall };
            order = orderOf(event, g, stage, k, cfg, live.standings);
          }
        }
      }
      order = order.filter(c => !gone.has(c) || done.has(ranKey(c, stage)));
      const ran = order.filter(c => done.has(ranKey(c, stage))).length,
        next2 = order.filter(c => c !== onStage && !done.has(ranKey(c, stage))).slice(0, 2),
        busy = (live.desks || []).filter(d => d.stage !== stage && d.entryId).map(d => d.entryId!);
      return {
        stage,
        state: desk?.state ?? 'Idle',
        group,
        late: o.late,
        waiting: o.waiting,
        onStage,
        next2,
        nextGroup,
        lastFinisher: last ? { entryId: last.entryId, result: last } : null,
        done: nextGroup ? 0 : ran,
        of: nextGroup ? 0 : order.length,
        marshal: marshals(event, stage, nextGroup?.slot ?? slot, { order, onStage, next: next2, busy, free: !!nextGroup }, cfg)
      };
    });
  }

  const api = {
    groupId,
    groupCount,
    groupSizes,
    starters,
    driversOf,
    unitsOf,
    makeGroups,
    moveDriver,
    carsOfGroup,
    excluded,
    slotLoad,
    planRotation,
    cellOf,
    setCell,
    validate,
    slotTimes,
    slotClock,
    breakAfter,
    lateState,
    hasResult,
    isRun,
    stagesLeft,
    leftBehind,
    twoPlaces,
    inGroup,
    occupancy,
    canAdvance,
    mayRun,
    runOrder,
    checkOrder,
    skipCar,
    orderKey,
    everyone,
    orderOf,
    marshalFor,
    marshals,
    whereNow
  };
  root.RallyRotation = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyRotation: typeof RallyRotationLib;
