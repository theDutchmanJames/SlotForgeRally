// From records of the database to records of the rally engine, and back (SlotForge Rally): the one place that knows both. A stage is a `tracks` record, a
// class a `raceclasses` record, a rulebook a `rulebooks` record with a value per rule path, an event an `events` record (the engine's event itself, plus
// what only the database keeps: venue, notes, picture). Hall Control, every page and the storage (sqlite-rally.ts) use it. Pure: no page, no storage.
//
// - An event that has not started follows the database: its stages, names, classes' limits and rulebook are read from their records each time. From the
//   start on it is the event as it was driven: eventOf() then gives what is stored, whatever happens to a stage or a driver later.
// - What an event sets for one stage only is `own` of that stage in the event; it goes over what the stage says itself.
const RallyRecordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebookLib = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Ev: typeof RallyEventLib = node ? require!('./rally/event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('./rally/rotation.js') : root.RallyRotation;
  type Rec = Record<string, any>; // any: a record of the database, read by its fields
  /** the records an event needs, by kind; what is left out is not looked up */
  type Lists = Partial<Record<'tracks' | 'raceclasses' | 'drivers' | 'slotcars' | 'rulebooks' | 'championships', readonly Rec[]>>;

  const DEFAULT_ID = 'default';
  const isObj = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v.replace(',', '.')) : NaN;
    return Number.isFinite(n) ? n : null;
  };
  const yes = (v: unknown) => v === 'yes' || v === true;
  const copy = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
  const find = (list: readonly Rec[] | undefined, id: unknown) => (id ? (list || []).find(r => r.id === id) : undefined);

  // ---- rulebooks: a record has a value per path ('run.maxTimeSec': 120), a full copy ----
  // settings as { path: value }, from nested or flat ones
  function flat(raw: unknown): Rec {
    const out: Rec = {};
    if (!isObj(raw)) return out;
    for (const f of Rules.SCHEMA) {
      const v = Object.hasOwn(raw, f.path) ? raw[f.path] : Rules.get(raw, f.path);
      if (v !== undefined) out[f.path] = copy(v);
    }
    return out;
  }
  const isDefault = (r: Rec | null | undefined) => !r || r.builtin === true || r.id === DEFAULT_ID;
  // (the built-in rulebook is never read from its record: the engine has it)
  function rulebookOf(r: Rec | null | undefined): SF.RallyRulebookData {
    if (isDefault(r)) return copy(Rules.DEFAULT) as SF.RallyRulebookData;
    return { ...Rules.clean(flat(r)).rulebook, id: text(r!.id) || 'rulebook', name: text(r!.name) || 'Rulebook', ...(text(r!.note) ? { note: text(r!.note) } : {}) }; // prettier-ignore
  }
  // the record of a rulebook of the engine (a copy, an import): every rule in it
  const rulebookRecord = (r: Partial<SF.RallyRulebookData> | null | undefined, name?: string): Rec => ({
    name: name || text(r?.name) || 'Rulebook',
    note: text(r?.note),
    ...flat(Rules.clean(r || {}).rulebook)
  });
  const DEFAULT_RECORD = () => ({ id: DEFAULT_ID, custom: {}, name: String(Rules.DEFAULT.name || 'Default rulebook'), builtin: true });
  const differences = (r: Rec | null | undefined) => (isDefault(r) ? [] : Rules.diff(rulebookOf(r)));

  // ---- stages ----
  const scaleOf = (v: unknown): number | undefined => {
    if (/^h0$|^ho$/i.test(text(v))) return 87;
    const m = /^\s*1\s*[:/]\s*(\d+(?:\.\d+)?)/.exec(String(v ?? ''));
    return m ? Number(m[1]) : (num(v) ?? undefined);
  };
  // n: its number tonight. What times it (settings.stageSources) is laid over this by StageSources.apply.
  function stageOf(r: Rec, n = 1): SF.RallyStage {
    return S.clean(
      {
        stage: n,
        id: r.id,
        name: text(r.name) || undefined,
        ...(text(r.colour) ? { colour: r.colour } : {}),
        type: r.type || 'lapLoop',
        laps: num(r.laps) ?? undefined,
        lengthM: num(r.length) ?? undefined,
        surface: text(r.surface).toLowerCase(),
        splits: num(r.splits) ?? 0,
        scale: scaleOf(r.scale),
        overrides: flat(r.overrides),
        lightsBy: yes(r.lights) ? 'board' : 'software',
        powerRelay: yes(r.powerRelay),
        marshalButton: yes(r.marshalButton),
        crossoverMode: r.crossoverMode || 'double',
        crossoverStartLane: num(r.crossoverStartLane) ?? 1,
        startFinish: yes(r.startFinish),
        finishByHand: r.finishBy === 'hand'
      },
      n
    );
  }
  /** what makes the times of a stage comparable, 'lapLoop/3/standing' (type, laps, start; '/reverse' the other way round): records are kept per variant */
  const variantOf = (cfg: SF.RallyStageCfg) =>
    [
      cfg.stage.type + (cfg.stage.type === 'crossover' && cfg.stage.crossoverMode === 'parallel' ? '-parallel' : ''),
      cfg.stage.laps,
      cfg.run.startType === 'flying' ? 'flying' : 'standing',
      ...(cfg.stage.reversed ? ['reverse'] : [])
    ].join('/');
  /** metres of one lap (a crossover: both lanes, unless it says parallel): records are kept per length too; 0: not filled in */
  const lapOf = (s: { type: string; lengthM: number; crossoverMode?: string }) =>
    Math.round((s.lengthM || 0) * (s.type === 'crossover' && s.crossoverMode !== 'parallel' ? 2 : 1) * 1000) / 1000;
  const splitNames = (r: Rec): string[] => {
    const n = stageOf(r).splits,
      names = Array.isArray(r.splitNames) ? r.splitNames : [];
    return Array.from({ length: n }, (_, i) => text(names[i]) || `Split ${i + 1}`);
  };

  // ---- classes, drivers, cars ----
  function classOf(r: Rec): SF.RallyClass {
    const from = num(r.yearFrom),
      to = num(r.yearTo),
      axle = num(r.rearAxleMax),
      rules: SF.RallyClassRule[] = [];
    if (from !== null && to !== null) rules.push({ field: 'firstRallied', op: 'between', value: [from, to] });
    else if (to !== null) rules.push({ field: 'firstRallied', op: '<', value: to + 1 });
    else if (from !== null) rules.push({ field: 'firstRallied', op: '>=', value: from });
    if (axle !== null) rules.push({ field: 'rearAxleMm', op: '<=', value: axle });
    // (the engine compares them as text: carOf gives true and false)
    if (r.magnets === 'no') rules.push({ field: 'noMagnet', op: '=', value: 'true' });
    if (r.motorType === 'inline') rules.push({ field: 'motorInline', op: '=', value: 'true' });
    if (r.motorType === 'angled') rules.push({ field: 'motorInlineOrAngled', op: '=', value: 'true' });
    if (r.rtrAllowed === 'no') rules.push({ field: 'rtr', op: '=', value: 'false' });
    return { id: String(r.id), name: text(r.name) || 'Class', ...(text(r.color) ? { colour: r.color } : {}), rules };
  }
  // the record of a class of the engine: what the form can hold (years and rear axle)
  function classRecord(c: SF.RallyClass): Rec {
    const out: Rec = { id: c.id, name: c.name, ...(c.colour ? { color: c.colour } : {}), icon: 'car', yearFrom: '', yearTo: '', rearAxleMax: '' }; // prettier-ignore
    for (const r of c.rules) {
      if (r.field === 'firstRallied') {
        if (Array.isArray(r.value)) [out.yearFrom, out.yearTo] = r.value;
        else if (r.op === '>=' || r.op === '>') out.yearFrom = Number(r.value) + (r.op === '>' ? 1 : 0);
        else if (r.op === '<' || r.op === '<=') out.yearTo = Number(r.value) - (r.op === '<' ? 1 : 0);
      } else if (r.field === 'rearAxleMm' && (r.op === '<=' || r.op === '<')) out.rearAxleMax = r.value;
      else if (r.field === 'noMagnet' && String(r.value) === 'true') out.magnets = 'no';
      else if (r.field === 'motorInline' && String(r.value) === 'true') out.motorType = 'inline';
      else if (r.field === 'motorInlineOrAngled' && String(r.value) === 'true') out.motorType = 'angled';
      else if (r.field === 'rtr' && String(r.value) === 'false') out.rtrAllowed = 'no';
    }
    return out;
  }
  // The three classes of a new database: the years and axles of the default rulebook, no magnets, and an inline motor (Modern: inline or angled). A database
  // that is there already keeps its classes, and a rulebook its own.
  const defaultClasses = () =>
    (Rules.DEFAULT as unknown as SF.RallyCfg).entries.classes.map(c => ({ custom: {}, ...classRecord(c), magnets: 'no', motorType: c.id === 'modern' ? 'angled' : 'inline' })); // prettier-ignore
  const driverName = (r: Rec | undefined) => (r ? text(r.name) || text(r.nickname) || 'Driver' : '');
  const carName = (r: Rec | undefined) => (r ? [r.brand, r.manufacturer, r.model].map(text).filter(Boolean).join(' ') || 'Car' : '');
  // where the motor lies ('' : not filled in)
  const motorOf = (r: Rec): '' | 'inline' | 'angled' | 'sidewinder' =>
    yes(r.motorInline) ? 'inline' : r.motorInline === 'angled' || r.motorInline === 'sidewinder' ? r.motorInline : '';
  const MOTOR = { '': '', inline: 'Inline motor', angled: 'Angled motor', sidewinder: 'Sidewinder motor' };
  /** a car as the class rules look at it: its own fields go along by their id */
  function carOf(r: Rec): SF.RallyCar {
    const year = num(r.firstRallied),
      axle = num(r.rearAxleMm);
    return {
      ...(isObj(r.custom) ? copy(r.custom) : {}),
      carId: String(r.id),
      name: carName(r),
      ...(year !== null ? { firstRallied: year } : {}),
      ...(axle !== null ? { rearAxleMm: axle } : {}),
      rtr: yes(r.rtr),
      // (not filled in: not known, so a class with a rule for it asks for it and refuses nothing)
      ...(motorOf(r) ? { motorInline: motorOf(r) === 'inline', motorInlineOrAngled: motorOf(r) !== 'sidewinder' } : {}),
      ...(yes(r.noMagnet) || r.noMagnet === 'no' ? { noMagnet: yes(r.noMagnet) } : {}),
      ...(text(r.raceClass) ? { classId: r.raceClass } : {})
    };
  }
  // what a class rule looks at, in words: its name, and what a car has that does not fit
  const FACT: Record<string, string> = { firstRallied: 'first rallied', rearAxleMm: 'rear axle', weightG: 'weight', noMagnet: 'magnet', motorInline: 'motor position', motorInlineOrAngled: 'motor position', rtr: 'ready to run' }; // prettier-ignore
  const factName = (field: string) => FACT[field] || field;
  const factText = (field: string, value: unknown) =>
    field === 'motorInline'
      ? 'motor not inline'
      : field === 'motorInlineOrAngled'
        ? 'motor not inline or angled'
        : field === 'noMagnet'
          ? 'has a magnet'
          : field === 'rtr'
            ? 'ready to run'
            : `${factName(field)} ${value}`;
  // the class a car fits, by what is known of it. A magnet or a motor that is not filled in does not count against a class: scrutineering looks at those
  const LATER = ['noMagnet', 'motorInline', 'motorInlineOrAngled'];
  function suggestClass(car: SF.RallyCar, classes: readonly SF.RallyClass[]): SF.RallyClass | undefined {
    const fits = classes.map(c => ({ c, e: Ev.eligible(car, c) })).filter(x => x.e.ok);
    return (fits.find(x => x.e.unknown.every(f => LATER.includes(f))) || fits[0])?.c;
  }
  const setupsOf = (r: Rec): SF.CarSetup[] =>
    (Array.isArray(r.setups) ? r.setups : []).filter(x => isObj(x) && text(x.name)).map(x => ({ id: String(x.id || x.name), name: text(x.name), tyres: text(x.tyres), gearing: text(x.gearing), notes: text(x.notes) })); // prettier-ignore
  // whether a driver is a junior on a day: ticked, or young enough when the rulebook goes by age
  function isJunior(r: Rec, cfg: Pick<SF.RallyCfg, 'entries'>, date = ''): boolean {
    if (cfg.entries.juniorBy !== 'age') return yes(r.junior);
    const born = /^(\d{4})-(\d{2})-(\d{2})/.exec(text(r.dateOfBirth)),
      day = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
    if (!born || !day) return yes(r.junior);
    const had = day.slice(2).join('') >= born.slice(2).join('') ? 0 : 1;
    return Number(day[1]) - Number(born[1]) - had <= cfg.entries.juniorMaxAge;
  }
  /** the tags of a driver as they are typed ('Newcomer, veteran'): small letters, each once; junior has a tick of its own */
  const tagsOf = (r: Rec | undefined): string[] =>
    [...new Set(text(r?.tags).split(/[,;]/).map(t => t.trim().toLowerCase().slice(0, 40)))].filter(t => t && t !== 'junior').slice(0, 12); // prettier-ignore
  /** a new entry of an event: the number, the car's class, junior and ready-to-run from the records */
  function entryOf(
    o: { driver: Rec; car: Rec; no: number; entryId: string; classId?: string; groupId?: string | null; checkIn?: SF.RallyCheckIn },
    cfg: Pick<SF.RallyCfg, 'entries'>,
    date = ''
  ): SF.RallyEntry {
    return {
      entryId: o.entryId,
      no: o.no,
      driverId: String(o.driver.id),
      driverName: driverName(o.driver),
      carId: String(o.car.id),
      carName: carName(o.car),
      classId: o.classId || text(o.car.raceClass),
      groupId: o.groupId ?? null,
      tags: [...(isJunior(o.driver, cfg, date) ? ['junior'] : []), ...tagsOf(o.driver)],
      ...(text(o.driver.club).trim() ? { club: text(o.driver.club).trim() } : {}),
      rtr: yes(o.car.rtr),
      checkIn: o.checkIn || 'notYet',
      scrut: [],
      parc: []
    };
  }

  // ---- events ----
  // what of an event record is the engine's (the rest, such as venue and notes, is only the database's)
  // (the ones that only some events have: imaginary cars, an unlocked result, points the Director gave, points of a plugin he took off)
  const EVENT_KEYS = [...Object.keys(Ev.create({})), 'simulated', 'unlocked', 'points', 'waived'];
  const enginePart = (r: Rec): Partial<SF.RallyEvent> => Object.fromEntries(EVENT_KEYS.filter(k => r[k] !== undefined).map(k => [k, copy(r[k])])); // prettier-ignore
  const hasStarted = (r: Rec | null | undefined) => !!r && ['running', 'provisional', 'final'].includes(String(r.state || 'setup'));
  function rulebookFor(r: Rec, lists: Lists = {}): SF.RallyRulebookData | null {
    const own = find(lists.rulebooks, r.rulebookId);
    if (hasStarted(r) || !own) {
      if (isObj(r.rulebook)) return copy(r.rulebook) as SF.RallyRulebookData;
      if (hasStarted(r)) return null;
    }
    return own && !isDefault(own) ? rulebookOf(own) : null;
  }
  /** how a rally uses a stage: other laps, or the other way round (undefined: as it is in the Database) */
  function useOf(v: unknown): SF.RallyEventStage['use'] {
    const u = (v && typeof v === 'object' ? v : {}) as Rec,
      laps = Math.round(num(u.laps) ?? 0),
      out = { ...(laps >= 1 && laps <= 999 ? { laps } : {}), ...(u.reversed === true ? { reversed: true as const } : {}) };
    return Object.keys(out).length ? out : undefined;
  }
  // a stage of the event with what the event sets for it itself
  function eventStage(rec: Rec, x: Rec, n: number): SF.RallyEventStage {
    const use = useOf(x.use),
      s = stageOf({ ...rec, ...(use?.laps ? { laps: use.laps } : {}) }, n),
      own = flat(x.own);
    return { ...s, ...(use?.reversed ? { reversed: true, name: `${s.name} (reverse)` } : {}), ...(use ? { use } : {}), overrides: { ...s.overrides, ...own }, ...(Object.keys(own).length ? { own } : {}), ...(num(x.slotMin) ? { slotMin: num(x.slotMin)! } : {}) } as SF.RallyEventStage; // prettier-ignore
  }
  /**
   * The event of the engine and its rulebook (null: the default one). With `lists` an event that has not started takes its stages, names, classes, rulebook
   * and championship from the records; what is not in the lists stays as the event has it.
   */
  function eventOf(r: Rec, lists: Lists = {}): { event: SF.RallyEvent; rulebook: SF.RallyRulebookData | null } {
    const event = Ev.create({ ...enginePart(r), id: String(r.id) }),
      rulebook = rulebookFor(r, lists);
    if (hasStarted(r)) return { event, rulebook };
    event.stages = event.stages.map((x, i) => {
      const rec = find(lists.tracks, x.id);
      return rec ? eventStage(rec, x, i + 1) : { ...x, stage: i + 1 };
    });
    event.classes = event.classes.map(c => {
      const rec = find(lists.raceclasses, c.id);
      return rec ? classOf(rec) : c;
    });
    for (const e of event.entries) {
      const d = find(lists.drivers, e.driverId),
        c = find(lists.slotcars, e.carId);
      if (d) e.driverName = driverName(d);
      // (the tags too, once the driver has any; junior stays as it was entered)
      if (d && d.club !== undefined) {
        if (text(d.club).trim()) e.club = text(d.club).trim();
        else delete e.club;
      }
      if (d && d.tags !== undefined) e.tags = [...e.tags.filter(t => t === 'junior'), ...tagsOf(d)];
      if (c) e.carName = carName(c);
    }
    if (lists.championships) {
      const at = lists.championships.flatMap(c => champOf(c).rounds.filter(x => x.eventId === r.id).map(x => ({ id: String(c.id), round: x.n })))[0]; // prettier-ignore
      if (at) event.championship = at;
      else if (event.championship && find(lists.championships, event.championship.id)) event.championship = null;
    }
    return { event, rulebook };
  }
  /** the record of an event of the engine: laid over the record there is (its venue, notes and extra fields stay) */
  function eventRecord(event: SF.RallyEvent, rulebook: unknown, old?: Rec | null): Rec {
    const kept = Object.fromEntries(Object.entries(old || {}).filter(([k]) => !EVENT_KEYS.includes(k)));
    // (from the start on it keeps the rules it was driven with, also the built-in ones: a later version may have others)
    const { builtin: _builtin, ...builtIn } = Rules.DEFAULT;
    return { custom: {}, ...kept, ...copy(event), rulebook: copy(rulebook ?? (hasStarted(event) ? builtIn : null)) };
  }
  // the groups that the entries name (a group is of drivers), in the order of their letters
  function groupsOf(entries: readonly SF.RallyEntry[]): SF.RallyGroup[] {
    const ids = [...new Set(entries.map(e => e.groupId).filter((g): g is string => !!g))].sort((a, b) => a.length - b.length || (a < b ? -1 : 1)); // prettier-ignore
    return ids.map(id => ({ id, driverIds: [...new Set(entries.filter(e => e.groupId === id).map(e => e.driverId))] }));
  }
  /**
   * What the form of an event gives, made whole: classes as the engine has them, one group per driver, and a rotation that fits its groups and stages (one
   * that no longer does is planned again). An event that has started is left as it is.
   */
  function eventDraft(r: Rec, lists: Lists = {}): Rec {
    if (hasStarted(r)) return r;
    const { event, rulebook } = eventOf(r, lists),
      cfg = Rules.resolve(rulebook, event.overrides).cfg,
      group = new Map<string, string | null>();
    for (const e of event.entries) {
      if (!group.has(e.driverId) || (e.groupId && !group.get(e.driverId))) group.set(e.driverId, e.groupId);
    }
    for (const e of event.entries) e.groupId = group.get(e.driverId) ?? null;
    event.groups = groupsOf(event.entries);
    const stages = event.stages.map(s => s.stage),
      ids = event.groups.map(g => g.id),
      fits = (rot: SF.RallyRotation) => String([...rot.stages].sort((a, b) => a - b)) === String(stages) && String([...rot.groups].sort()) === String([...ids].sort()); // prettier-ignore
    if (!ids.length || !stages.length || !['golf', 'fixed'].includes(cfg.groups.mode)) event.rotation = null;
    else if (!event.rotation || !fits(event.rotation)) event.rotation = Rot.planRotation(ids, stages, cfg, event.seed);
    if (!event.stages.some(s => s.stage === event.powerStage)) event.powerStage = null;
    return { ...r, ...event };
  }

  // ---- championships: the rounds are events ----
  // dbTeams: the Teams of the Database. A roster names one by its id, or has a team that is only a word (its own name).
  function champOf(r: Rec, dbTeams: readonly Rec[] = []): SF.RallyChampionship {
    const roster = (Array.isArray(r.roster) ? r.roster : []).filter(x => isObj(x) && text(x.driver)),
      teams = [...new Set(roster.map(x => text(x.team)).filter(t => t && !dbTeams.some(x => x.id === t)))],
      all = [
        ...teams.map(id => ({ id, name: id })),
        ...dbTeams.map(x => ({
          id: String(x.id),
          name: text(x.name) || 'Team',
          drivers: (Array.isArray(x.drivers) ? x.drivers : []).map(String)
        }))
      ];
    return {
      id: String(r.id),
      name: text(r.name) || 'Championship',
      rulebookId: text(r.rulebook) || DEFAULT_ID,
      rounds: (Array.isArray(r.rounds) ? r.rounds : []).filter(isObj).map((x, i) => ({
        n: i + 1,
        ...(text(x.event) ? { eventId: text(x.event) } : {}),
        name: text(x.name) || `Round ${i + 1}`,
        date: text(x.date)
      })),
      roster: roster.map(x => ({ driverId: text(x.driver), from: Math.max(1, Math.round(num(x.from) ?? 1)), ...(text(x.team) ? { teamId: text(x.team) } : {}), ...(text(x.car) ? { carId: text(x.car) } : {}), ...(num(x.no) ? { no: num(x.no)! } : {}), ...(text(x.class) ? { classId: text(x.class) } : {}) })), // prettier-ignore
      ...(all.length ? { teams: all } : {})
    };
  }

  /**
   * What a championship says for one of its rounds: the roster as it is then, and the class of every car (car id → class id): the one of the roster, else
   * the one of the first round it drove. round: 0 for the one that comes after all of them.
   */
  function seasonOf(
    rec: Rec | null | undefined,
    round: number,
    events: readonly Rec[] = []
  ): { roster: SF.RallyRosterEntry[]; classes: Record<string, string> } {
    // prettier-ignore
    if (!rec) return { roster: [], classes: {} };
    const champ = champOf(rec),
      n = round || champ.rounds.length + 1,
      roster = champ.roster.filter(r => r.from <= n),
      classes: Record<string, string> = {};
    for (const r of roster) if (r.carId && r.classId) classes[r.carId] = r.classId;
    for (const r of champ.rounds.filter(x => x.n < n && x.eventId)) {
      const e = find(events, r.eventId);
      if (!e || !hasStarted(e)) continue;
      for (const x of (Array.isArray(e.entries) ? e.entries : []) as SF.RallyEntry[])
        if (x.checkIn !== 'wd' && x.classId) classes[x.carId] ??= x.classId;
    }
    return { roster, classes };
  }
  /** the roster of a season as entries that can be made: who has a car (that is still there), and is not entered with it yet. Numbers: those of the roster */
  function seasonEntries(
    roster: readonly SF.RallyRosterEntry[],
    o: { drivers: readonly Rec[]; slotcars: readonly Rec[]; classes: readonly SF.RallyClass[]; entries?: readonly SF.RallyEntry[] }
  ): { found: { driverId: string; carId: string; classId: string; no?: number }[]; noCar: string[] } {
    const found: { driverId: string; carId: string; classId: string; no?: number }[] = [],
      noCar: string[] = [];
    for (const r of roster) {
      const driver = find(o.drivers, r.driverId),
        car = r.carId ? find(o.slotcars, r.carId) : null;
      if (!driver) continue;
      if (!car) {
        if (!(o.entries || []).some(e => e.driverId === r.driverId)) noCar.push(driverName(driver));
        continue;
      }
      if ((o.entries || []).some(e => e.driverId === r.driverId && e.carId === r.carId && e.checkIn !== 'wd')) continue;
      const own = carOf(car),
        cls =
          o.classes.find(c => c.id === r.classId) ||
          o.classes.find(c => c.id === own.classId) ||
          suggestClass(own, o.classes) ||
          o.classes[0];
      found.push({ driverId: r.driverId, carId: String(r.carId), classId: cls?.id || '', ...(r.no ? { no: r.no } : {}) });
    }
    return { found, noCar };
  }

  /** the points of rounds that are given and not driven in this app: { driver, points } per round of the record */
  const givenRounds = (r: Rec): SF.RallyRound[] =>
    (Array.isArray(r.rounds) ? r.rounds : []).flatMap((x: Rec, i: number) =>
      isObj(x) && Array.isArray(x.scores) && x.scores.length
        ? [{ n: i + 1, provisional: false, scores: x.scores.filter(isObj).map((s: Rec) => ({ driverId: text(s.driver), entryId: null, classId: null, place: null, pts: num(s.points) ?? 0, ps: 0 })) }] // prettier-ignore
        : []
    );

  // ---- a run that is saved again ----
  // JSON with its keys in order: two records with the same content are the same text
  const sorted = (v: any): string =>
    // any: JSON of any kind
    Array.isArray(v)
      ? '[' + v.map(x => sorted(x ?? null)).join(',') + ']'
      : v && typeof v === 'object'
        ? '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + sorted(v[k])).join(',') + '}' // prettier-ignore
        : JSON.stringify(v ?? null);
  const crossingKey = (c: SF.RallyCrossing) => JSON.stringify([c.role, c.lane ?? null, c.tUs, c.source]);
  // (what a correction says never changes; which later one undid it and what a recalculation found do)
  const saying = ({ undoneBy: _undoneBy, redone: _redone, ...rest }: SF.RallyCorrection) => sorted(rest);
  // (an attempt that was armed and called off again was none: the hall drops it and uses its number again)
  const nothingYet = (a: SF.RallyAttempt) => a.end === 'open' && !a.raw.length && !a.notes.length;
  /** A run only grows: '' when `next` goes on from `old` (or is the same), else what is missing or other in it. Hall Control and the storage both ask this. */
  function behind(old: SF.RallyRunRecord, next: SF.RallyRunRecord): string {
    for (const a of old.attempts) {
      if (nothingYet(a)) continue;
      const b = next.attempts.find(x => x.n === a.n);
      if (!b || b.kind !== a.kind) return `attempt ${a.n} is missing`;
      if (b.raw.length < a.raw.length || a.raw.some((c, i) => crossingKey(c) !== crossingKey(b.raw[i])))
        return `attempt ${a.n} has other crossings`;
      if (a.end !== 'open' && b.end === 'open') return `attempt ${a.n} has ended`;
    }
    if (next.corrections.length < old.corrections.length) return 'it has more corrections';
    const other = old.corrections.findIndex((c, i) => saying(c) !== saying(next.corrections[i]));
    return other < 0 ? '' : `correction ${other + 1} is another one`;
  }

  // ---- what still uses a record (null: nothing): it is not deleted then ----
  const NOUN: Record<string, string> = { tracks: 'stage', drivers: 'driver', slotcars: 'car', raceclasses: 'class', rulebooks: 'rulebook' };
  const names = (l: string[]) => l.slice(0, 3).map(n => `"${n}"`).join(', ') + (l.length > 3 ? ` and ${l.length - 3} more` : ''); // prettier-ignore
  function inUse(d: Partial<Record<string, readonly Rec[]>>, entity: string, id: string): string | null {
    const what = NOUN[entity];
    if (!what) return null;
    if (entity === 'rulebooks' && (id === DEFAULT_ID || find(d.rulebooks, id)?.builtin)) return 'The Default rulebook is built in and cannot be deleted.'; // prettier-ignore
    const uses = (e: Rec) =>
      entity === 'tracks'
        ? (e.stages || []).some((x: Rec) => x.id === id)
        : entity === 'raceclasses'
          ? (e.classes || []).some((x: Rec) => x.id === id) || (e.entries || []).some((x: Rec) => x.classId === id)
          : entity === 'rulebooks'
            ? e.rulebookId === id
            : (e.entries || []).some((x: Rec) => x[entity === 'drivers' ? 'driverId' : 'carId'] === id);
    // (a rally that is final keeps its own copy of everything)
    const events = (d.events || []).filter(e => e.state !== 'final' && uses(e)).map(e => text(e.name) || 'a rally');
    if (events.length) return `This ${what} is used in ${names(events)}. Take it out there first, or finish the rally.`;
    if (entity === 'rulebooks') {
      const champs = (d.championships || []).filter(c => c.rulebook === id).map(c => text(c.name) || 'a championship');
      if (champs.length) return `This rulebook is used in ${names(champs)}. Choose another one there first.`;
    }
    if (entity === 'raceclasses') {
      const books = (d.rulebooks || []).filter(r => !isDefault(r) && rulebookOf(r).entries.classes.some(c => c.id === id)).map(r => text(r.name)); // prettier-ignore
      if (books.length) return `This class is used in the rulebook ${names(books)}. Take it out there first.`;
    }
    return null;
  }

  // ---- tonight's rally ----
  type Night = Pick<SF.RallyEventRow, 'eventId' | 'name' | 'date' | 'state'> & { lastRunAt?: number | null; startAt?: number | null };
  const byName = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  /** the order of rallies of one day: the one with the last run first; without a run, the one that starts first. Only what stands in the rallies: not when one was saved, which a restore changes */
  const byLastRun = (a: Night, b: Night) =>
    (b.lastRunAt ?? 0) - (a.lastRunAt ?? 0) ||
    (a.startAt ?? 1e15) - (b.startAt ?? 1e15) ||
    byName(a.name, b.name) ||
    byName(a.eventId, b.eventId);
  /** Tonight's rally, for every page that shows one: the rally that is open in Hall Control (until it is final: from then on it is chosen like the others, so
   *  the answer is the same after a restart or a restore); else the one that was picked on Home, when it is of today; else one that is not finished, of
   *  today or yesterday (a night goes on after midnight), else one of today, else any that is not finished; of several the one with the last run. */
  function tonight<T extends Night>(rows: readonly T[], today: string, openId?: string | null, pickedId?: string | null): T | null {
    const d = new Date(today + 'T12:00:00Z'),
      busy = (r: Night) => r.state === 'running' || r.state === 'provisional';
    d.setUTCDate(d.getUTCDate() - 1);
    const yesterday = d.toISOString().slice(0, 10),
      rules: ((r: Night) => boolean)[] = [
        r => r.eventId === openId && r.state !== 'final',
        r => r.eventId === pickedId && r.date === today,
        r => busy(r) && (r.date === today || r.date === yesterday),
        r => r.date === today,
        busy
      ];
    for (const rule of rules) {
      const found = rows.filter(rule).sort(byLastRun);
      if (found.length) return found[0];
    }
    return null;
  }

  /** the Audio Set of a rally: the one its rulebook names, else (also when that one is not on this computer) the one the hall has here; null: none */
  async function audioSet(
    cfg: { show?: SF.RallyCfg['show'] },
    own: unknown,
    get: (id: string) => Promise<unknown>
  ): Promise<Record<string, unknown> | null> {
    for (const id of [cfg.show?.audioSet?.id, own]) {
      const rec = id ? await get(String(id)) : null;
      if (rec) return rec as Record<string, unknown>;
    }
    return null;
  }

  const api = {
    byLastRun,
    tonight,
    audioSet,
    DEFAULT_ID,
    DEFAULT_RECORD,
    EVENT_KEYS,
    flat,
    isDefault,
    rulebookOf,
    rulebookRecord,
    rulebookFor,
    differences,
    scaleOf,
    stageOf,
    variantOf,
    useOf,
    eventStage,
    lapOf,
    splitNames,
    classOf,
    classRecord,
    defaultClasses,
    motorOf,
    MOTOR,
    factName,
    factText,
    suggestClass,
    driverName,
    carName,
    carOf,
    setupsOf,
    isJunior,
    tagsOf,
    entryOf,
    hasStarted,
    enginePart,
    eventOf,
    eventRecord,
    eventDraft,
    groupsOf,
    champOf,
    seasonOf,
    seasonEntries,
    givenRounds,
    sorted,
    behind,
    inUse
  };
  root.RallyRecords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyRecords: typeof RallyRecordsLib;
