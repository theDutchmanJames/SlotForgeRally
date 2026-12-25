// What a rally still needs before its first car, and its plan in numbers (SlotForge Rally): the lines "What still blocks the start" of the dashboard, the
// slots with their times, how full the busiest slot is, the counts of the check-in, and entries read from a file. The rules are the engine's (RallyEvent,
// RallyRotation); this asks them and says it in words. No page, no storage.
const EventCheckLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const Stage: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Limits: typeof StageLimitsLib = node ? require!('../stagelimits.js') : root.StageLimits;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  type Event = SF.RallyEvent;
  type Cfg = SF.RallyCfg;
  const { plural } = T;
  const list = (a: readonly (string | number)[]) =>
    a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}` : `${a[0] ?? ''}`;
  const cars = (l: readonly SF.RallyEntry[]) => (l.length > 6 ? plural(l.length, 'car') : `${l.length === 1 ? 'car' : 'cars'} ${list(l.map(e => e.no))}`); // prettier-ignore
  const cap = (s: string) => s.replace(/^./, c => c.toUpperCase());

  interface Line {
    id: string;
    level: 'block' | 'look' | 'ok';
    title: string;
    text: string;
    /** the button that puts it right: an action of the event pages */
    fix?: { act: string; id?: string; label: string };
  }
  interface Facts {
    /** what times each stage now (StageSources.view); left out: not looked at */
    hardware?: readonly SF.StageHardware[];
    /** another rally that is open in Hall Control */
    other?: string;
    /** this rally was open when the app stopped: Home resumes it */
    resume?: boolean;
    /** the class of every car in the championship (Rec.seasonOf) */
    season?: Readonly<Record<string, string>>;
    /** the cars of the Database, to see whether each fits its class; left out: not looked at */
    cars?: readonly Record<string, unknown>[];
  }

  // the entries that take part as far as is known now: a car that is not checked in yet still counts in the plan
  const taking = (event: Pick<Event, 'entries'>) => event.entries.filter(e => e.checkIn === 'in' || e.checkIn === 'notYet');
  const asIn = (entries: readonly SF.RallyEntry[]): SF.RallyEntry[] => entries.filter(e => e.checkIn === 'in' || e.checkIn === 'notYet').map(e => ({ ...e, checkIn: 'in' as const })); // prettier-ignore

  function counts(event: Pick<Event, 'entries'>) {
    const on = event.entries.filter(e => e.checkIn !== 'wd'),
      by = (s: string) => on.filter(e => Ev.scrutState(e) === s).length;
    return { all: on.length, in: on.filter(e => e.checkIn === 'in').length, notYet: on.filter(e => e.checkIn === 'notYet').length, dns: on.filter(e => e.checkIn === 'dns').length, wd: event.entries.length - on.length, passed: by('passed'), failed: by('failed'), drivers: new Set(on.map(e => e.driverId)).size }; // prettier-ignore
  }

  // ---- the plan ----
  function plan(event: Event, cfg: Cfg) {
    const rot = event.rotation,
      entries = asIn(event.entries),
      carsOf = (id: string) => {
        const g = event.groups.find(x => x.id === id);
        return g ? Rot.carsOfGroup(g, entries).length : 0;
      };
    const slots = Array.from({ length: rot?.slots || 0 }, (_, i) => ({ ...Rot.slotTimes(event, i + 1, cfg), known: event.startWall !== null })), // prettier-ignore
      // the fullest slot of all: a stage can have a slot length of its own
      load = (rot?.cells || [])
        .flatMap((c, i) => Object.entries(c).map(([group, stage]) => ({ group, stage, slot: i + 1 })))
        .filter((x): x is { group: string; stage: number; slot: number } => x.stage !== null)
        .map(x => ({ ...x, ...Rot.slotLoad(carsOf(x.group), cfg, event.stages.find(s => s.stage === x.stage)?.slotMin || cfg.groups.slotMin) })); // prettier-ignore
    const busiest = load.reduce<(typeof load)[number] | null>((a, b) => (!a || b.needMin / b.slotMin > a.needMin / a.slotMin ? b : a), null); // prettier-ignore
    const last = rot && rot.slots ? rot.slots : 0;
    return {
      slots,
      load,
      busiest,
      groups: event.groups.map(g => ({
        id: g.id,
        drivers: g.driverIds.length,
        cars: carsOf(g.id),
        first: rot?.cells[0]?.[g.id] ?? null
      })),
      endWall:
        event.startWall === null
          ? null
          : last
            ? Math.max(...event.stages.map(s => Rot.slotTimes(event, last, cfg, s.stage).endWall))
            : // (without a rotation: every car after the other on the busiest stage)
              event.startWall + entries.length * cfg.groups.perCarSec * 1000,
      /** minutes on the stages for one car, practice included */
      drivingMin: Math.round((event.stages.length * cfg.groups.perCarSec) / 60)
    };
  }

  /** when a break is: '20:25 – 20:55' ('' : there is no start time) */
  function breakTime(event: Event, slot: number, cfg: Cfg): string {
    const b = Rot.breakAfter(event, slot);
    if (!b || event.startWall === null) return '';
    const end = Rot.slotTimes(event, slot, cfg).endWall;
    return `${T.hm(end)} – ${T.hm(end + b.min * 60000)}`;
  }

  // ---- what blocks the start ----
  function lines(event: Event, cfg: Cfg, facts: Facts = {}): Line[] {
    const out: Line[] = [],
      add = (id: string, level: Line['level'], title: string, text: string, fix?: Line['fix']) => void out.push({ id, level, title, text, ...(fix ? { fix } : {}) }), // prettier-ignore
      page = (id: string, label: string) => ({ act: 'page', id, label }),
      on = taking(event),
      inNow = event.entries.filter(e => e.checkIn === 'in'),
      name = (e: SF.RallyEntry) => `${T.nameOf(e)}${e.carName ? `, ${e.carName}` : ''}`;
    if (facts.other) add('other', 'block', `${facts.other} is still open`, 'One rally at a time runs in Hall Control. Close it there first.', { act: 'hall', label: 'Go to Hall Control' }); // prettier-ignore
    if (facts.resume) add('resume', 'block', 'This rally was still open when the app stopped', 'Resume it, or close it, on Home.', { act: 'home', label: 'Go to Home' }); // prettier-ignore

    // stages and what times them
    if (!event.stages.length) add('stages', 'block', 'There are no stages', 'Choose the stages of tonight and their order.', { act: 'stages', label: 'Choose stages' }); // prettier-ignore
    const hw = (facts.hardware || []).filter(h => event.stages.some(s => s.stage === h.stage.stage)),
      by = (s: SF.StageHardware) => `Stage ${s.stage.stage} ${s.stage.name}`;
    for (const h of hw.filter(x => x.source && x.level === 'bad' && !(x.keyNow && x.key)))
      add('timing' + h.stage.stage, 'block', `${by(h)} is not timed`, h.issues.find(i => i.level === 'bad')?.text || 'Its timing does not answer.', { act: 'desk', label: 'Timing Desk' }); // prettier-ignore
    const standIn = hw.filter(x => x.source && x.level === 'bad' && x.keyNow && x.key),
      untimed = hw.filter(x => !x.source),
      untested = hw.filter(x => x.source && x.level === 'warn');
    if (standIn.length) add('keys', 'look', `${list(standIn.map(by))} timed by key`, `The device does not answer. Press ${list(standIn.map(h => h.key))} when the car crosses the line, until it is back.`, { act: 'desk', label: 'Timing Desk' }); // prettier-ignore
    if (untimed.length) add('untimed', 'look', untimed.length === event.stages.length ? 'Nothing times the stages yet' : `Nothing times ${list(untimed.map(by))}`, 'You can still type every time from a stopwatch.', { act: 'desk', label: 'Choose the timing' }); // prettier-ignore
    if (untested.length) add('untested', 'look', `${list(untested.map(by))}: look at the timing`, list([...new Set(untested.map(h => h.issues[0]?.text).filter(Boolean))] as string[]) + '.', { act: 'test', label: 'Test the sensors' }); // prettier-ignore
    if (hw.length && hw.every(h => h.level === 'ok')) add('hardware', 'ok', 'Every stage is timed and tested', `${plural(hw.length, 'stage')} ready.`); // prettier-ignore
    // (rules that do nothing on what times a stage: good to know, and it stops nobody)
    const own = event.stages.map(s => Stage.cfgFor(s, cfg)),
      useless = event.simulated ? [] : Limits.lines(hw, h => own.find(c => c.stage.stage === h.stage.stage)!, own.map(c => c.stage)); // prettier-ignore
    if (useless.length) add('limits-hardware', 'look', 'What your timing does not do', useless.map(l => `${l.title}: ${l.text}`).join(' '), { act: 'desk', label: 'Timing Desk' }); // prettier-ignore
    // (fuel, wear and failures by distance: nothing happens on a stage without a length)
    const { fuel, tyres, damage } = cfg.game,
      far = [fuel.mode !== 'off' && 'no fuel is used', tyres.mode !== 'off' && tyres.wearBy === 'distance' && 'tyres do not wear', damage.mode !== 'off' && damage.sources.random && 'nothing fails at random'].filter((x): x is string => !!x), // prettier-ignore
      short = event.stages.filter(s => !(s.lengthM > 0));
    if (far.length && short.length) add('noLength', 'look', `${list(short.map(s => `Stage ${s.stage} ${s.name}`))} ${short.length === 1 ? 'has' : 'have'} no length`, `Without a length ${list(far)} there. Fill in the length of the stage in the Database.`); // prettier-ignore

    // entries
    if (!event.entries.length)
      add('entries', 'block', 'There are no entries', 'Add the drivers and their cars.', page('entries', 'Add entries')); // prettier-ignore
    else if (!inNow.length)
      add('checkin', 'block', 'Nobody is checked in', 'Only a car that is checked in can be called to a stage.', page('checkin', 'Check in')); // prettier-ignore
    else {
      const not = on.filter(e => e.checkIn === 'notYet');
      if (not.length) add('checkin', 'look', `${cap(cars(not))} ${not.length === 1 ? 'is' : 'are'} not checked in`, `${not.length <= 3 ? not.map(name).join(' · ') + '. ' : ''}Check them in, or mark them as a no-show; a late entry can still come in.`, page('checkin', 'Check in')); // prettier-ignore
      else add('checkin', 'ok', 'Everybody is checked in', `${plural(inNow.length, 'car')}, ${plural(new Set(inNow.map(e => e.driverId)).size, 'driver')}.`); // prettier-ignore
    }
    const noClass = on.filter(e => event.classes.length && !event.classes.some(c => c.id === e.classId));
    if (noClass.length) add('class', 'block', `${cap(cars(noClass))} ${noClass.length === 1 ? 'has' : 'have'} no class of tonight`, 'Choose a class for them.', page('entries', 'Entries')); // prettier-ignore
    const over = on.filter(e => !Ev.checkLimits(event.entries, e, cfg).ok);
    if (over.length) add('limits', 'look', `${cap(cars(over))}: over the entry limit`, Ev.checkLimits(event.entries, over[0], cfg, event.classes).why.join(' '), page('entries', 'Entries')); // prettier-ignore
    const outside = on.flatMap(e => {
      const rec = facts.cars?.find(r => r.id === e.carId),
        cls = event.classes.find(c => c.id === e.classId),
        car = rec && cls ? Rec.carOf(rec) : null,
        fit = car ? Ev.checkClass(car, cls!, cfg) : null;
      return fit?.level ? [{ e, level: fit.level, text: `${name(e)}: ${fitText(car!, cls)}.` }] : [];
    });
    if (outside.length) add('outside', outside[0].level === 'block' ? 'block' : 'look', `${cap(cars(outside.map(x => x.e)))} ${outside.length === 1 ? 'does not fit its class' : 'do not fit their class'}`, `${outside.slice(0, 3).map(x => x.text).join(' ')}${outside.length > 3 ? ` And ${outside.length - 3} more.` : ''}`, page('entries', 'Entries')); // prettier-ignore
    const moved = on.flatMap(e => {
      const w = Ev.checkSeason(facts.season, e, event.classes, cfg);
      return w ? [{ e, w }] : [];
    });
    if (moved.length) add('season', moved[0].w.level === 'block' ? 'block' : 'look', `${cap(cars(moved.map(x => x.e)))}: another class than this season`, moved.length === 1 ? moved[0].w.text : 'Look at the classes of these cars, or change the list of the championship.', page('entries', 'Entries')); // prettier-ignore

    // scrutineering
    if (cfg.control.scrutineering && inNow.length) {
      const may = (e: SF.RallyEntry) => Ev.mayCall(event, e.entryId, cfg),
        failed = inNow.filter(e => Ev.scrutState(e) === 'failed'),
        stopped = failed.filter(e => 'error' in may(e)),
        let_ = failed.filter(e => !stopped.includes(e)),
        none = inNow.filter(e => Ev.scrutState(e) === 'none');
      for (const e of stopped.slice(0, 4)) add('scrut-' + e.entryId, 'block', `Car ${e.no} failed scrutineering`, `${name(e)}: ${whyFailed(event, e, cfg)}`, { act: 'car', id: e.entryId, label: 'Check it again' }); // prettier-ignore
      if (stopped.length > 4) add('scrut-more', 'block', `${plural(stopped.length - 4, 'more car')} failed scrutineering`, 'Each has to pass, or the Director lets it start.', page('checkin', 'Scrutineering')); // prettier-ignore
      if (let_.length) add('scrut-let', 'look', `${cap(cars(let_))} may start although ${let_.length === 1 ? 'it' : 'they'} failed`, 'It stays marked in the check-in list.', page('checkin', 'Scrutineering')); // prettier-ignore
      if (none.length)
        add('scrut-none', 'look', `${cap(cars(none))} not checked by the scrutineer yet`, 'A car without a check can be called, with a warning.', page('checkin', 'Scrutineering')); // prettier-ignore
      else if (!failed.length) add('scrut', 'ok', 'Every car passed scrutineering', `${plural(inNow.length, 'car')}.`);
    }

    // groups and rotation
    const mode = cfg.groups.mode;
    if (mode !== 'none' && event.entries.length && event.stages.length) {
      const group = (label: string) => page('groups', label);
      const home = new Set(event.groups.flatMap(g => g.driverIds)),
        homeless = [...new Map(on.filter(e => !home.has(e.driverId)).map(e => [e.driverId, T.nameOf(e)])).values()];
      if (!event.groups.length)
        add('groups', 'block', 'The groups are not made yet', 'Let them be made, or put the drivers in groups by hand.', group('Make the groups')); // prettier-ignore
      else {
        if (homeless.length) add('homeless', 'block', homeless.length > 3 ? `${homeless.length} drivers have no group` : `${list(homeless)} ${homeless.length === 1 ? 'has' : 'have'} no group`, 'Without a group a driver is on no stage.', group('Put them in a group')); // prettier-ignore
        if (mode !== 'free') {
          const wrong = event.rotation ? Rot.validate(event.rotation) : [],
            stop = wrong.filter(x => x.level === 'block');
          if (!event.rotation)
            add('rotation', 'block', 'The rotation is not made yet', 'It says which group is on which stage in every slot.', group('Make the rotation')); // prettier-ignore
          else if (stop.length)
            add('rotation', 'block', 'The rotation does not fit', stop.slice(0, 2).map(x => x.text).join(' '), group('Change the rotation')); // prettier-ignore
          else if (!homeless.length) {
            const p = plan(event, cfg);
            add('groups', 'ok', `${plural(event.groups.length, 'group')}, ${plural(event.rotation.slots, 'slot')}`, 'Every group runs every stage once.'); // prettier-ignore
            if (p.busiest?.over) add('load', 'look', `Slot ${p.busiest.slot} is short for group ${p.busiest.group}`, `Its ${plural(p.busiest.cars, 'car')} need about ${Math.ceil(p.busiest.needMin)} of ${p.busiest.slotMin} minutes.`, group('Groups & rotation')); // prettier-ignore
          }
        }
      }
    }
    // (one track, twice tonight: two groups cannot be on it in the same slot)
    const twins = (event.rotation?.cells || []).flatMap((c, i) => {
      const on = Object.entries(c).flatMap(([group, n]) => event.stages.filter(s => s.stage === n).map(s => ({ group, s })));
      return on.flatMap((a, k) => on.slice(k + 1).filter(b => b.s.id === a.s.id && b.s.stage !== a.s.stage).map(b => ({ slot: i + 1, a, b }))); // prettier-ignore
    });
    if (twins.length) add('sameTrack', 'look', `Two groups on one track in slot ${list([...new Set(twins.map(t => String(t.slot)))])}`, `${twins[0].a.s.name} is stage ${twins[0].a.s.stage} and stage ${twins[0].b.s.stage}: group ${twins[0].a.group} and group ${twins[0].b.group} have to take turns. Move one of them in the rotation, or give the slot more time.`, { act: 'page', id: 'groups', label: 'Groups & rotation' }); // prettier-ignore
    if (event.startWall === null && event.stages.length) add('time', 'look', 'There is no start time', 'The slots have no times until you give the start of the first one.', { act: 'basics', label: 'Set the time' }); // prettier-ignore
    const unreal = hw.filter(h => h.device?.imaginary);
    if (event.simulated) add('sim', 'look', 'This rally is on the virtual hall', 'Its times never count for a record, a personal best or a championship.'); // prettier-ignore
    else if (unreal.length) add('sim', 'look', `Imaginary cars drive on ${unreal.length === event.stages.length ? 'every stage' : list(unreal.map(by))}`, `This rally will not count for ${event.championship ? 'its championship' : 'a championship'}, records or personal bests, not even with one stage like that. Give the ${unreal.length === 1 ? 'stage' : 'stages'} to a real device or to the keys.`, { act: 'desk', label: 'Timing Desk' }); // prettier-ignore
    const order = { block: 0, look: 1, ok: 2 };
    return out.map((l, i) => ({ l, i })).sort((a, b) => order[a.l.level] - order[b.l.level] || a.i - b.i).map(x => x.l); // prettier-ignore
  }
  const blocked = (l: readonly Line[]) => l.filter(x => x.level === 'block');

  // ---- scrutineering in words ----
  // the limit a class sets for a measured item: 'Classic max 58 mm'
  const FIELD: Record<string, string> = { rearAxleMm: 'mm', weightG: 'g' };
  function limitText(event: Pick<Event, 'classes'>, e: Pick<SF.RallyEntry, 'classId'>, field: string | undefined): string {
    const c = event.classes.find(x => x.id === e.classId),
      rules = (c?.rules || []).filter(r => r.field === field);
    if (!c || !rules.length) return 'No limit in this class';
    const unit = field ? FIELD[field] : '',
      one = (r: SF.RallyClassRule) => (Array.isArray(r.value) ? `${r.value[0]} to ${r.value[1]}` : `${{ '<': 'below', '<=': 'max', '>': 'above', '>=': 'at least', '=': 'exactly', between: '' }[r.op]} ${r.value}`); // prettier-ignore
    return `${c.name} ${rules.map(one).join(', ')}${unit ? ' ' + unit : ''}`;
  }
  function whyFailed(event: Event, e: SF.RallyEntry, cfg: Cfg): string {
    const last = e.scrut[e.scrut.length - 1];
    if (!last || last.result === 'passed') return '';
    const bad = last.items.filter(i => !i.pass).map(i => {
      const def = cfg.control.checklist.find(x => x.id === i.id);
      return `${(def?.label || i.id).toLowerCase()}${i.value !== undefined ? ` ${i.value} (${limitText(event, e, def?.field)})` : ''}`;
    }); // prettier-ignore
    return `${bad.join(', ') || 'not every item was checked'}${last.note ? `. ${last.note}` : '.'}`;
  }
  // how a car fits a class: '' when it does
  function fitText(car: SF.RallyCar, c: SF.RallyClass | undefined): string {
    if (!c) return '';
    const e = Ev.eligible(car, c);
    if (e.ok && !e.unknown.length) return '';
    return e.ok
      ? `${e.unknown.map(Rec.factName).join(' and ')} not filled in`
      : `outside ${c.name}: ${e.failed.map(f => Rec.factText(f.field, f.value)).join(', ')}`;
  }
  /** what the class asks and the car does not say ('' : nothing). It stops nobody: somebody looks at it */
  function askText(car: SF.RallyCar, c: SF.RallyClass | undefined): string {
    const l = c ? Ev.eligible(car, c).unknown.map(Rec.factName) : [];
    if (!l.length) return '';
    const s = l.join(' and ');
    return `${s[0].toUpperCase()}${s.slice(1)} not filled in`;
  }
  /** what the class allows at a tick of the checklist, 'Modern: inline or angled motor' ('' : no rule of the class) */
  function tickText(c: SF.RallyClass | undefined, item: string): { text: string; field: string } {
    const f = item === 'magnets' ? ['noMagnet'] : item === 'motor' ? ['motorInline', 'motorInlineOrAngled'] : [],
      r = c?.rules.find(x => f.includes(x.field));
    return r ? { field: r.field, text: `${c!.name}: ${{ noMagnet: 'no magnets', motorInline: 'inline motor' }[r.field] || 'inline or angled motor'}` } : { field: '', text: '' }; // prettier-ignore
  }

  // ---- entries from a file ----
  // A list with a line per entry: driver and car (class and number when they are there), with commas, semicolons or tabs. Names are looked up in the
  // database; what is not found is said and left out, unless somebody links it to a record or asks for a new one. Nothing is made up.
  const flat = (s: unknown) => String(s ?? '').toLowerCase().replace(/\s+/g, ' ').trim(); // prettier-ignore
  const COLUMNS: Record<string, RegExp> = {
    driver: /^(driver|name|driver name|competitor)$/,
    car: /^(car|model|car name)$/,
    class: /^(class|car class)$/,
    no: /^(no\.?|nr\.?|number|car no\.?|car number|start number|#)$/
  };
  type Columns = { driver: number; car: number; class: number; no: number };
  /** the cells of a file, and which column is what by its first line (-1: it does not say) */
  function fileTable(text: string): { rows: string[][]; at: Columns } {
    const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/).filter(l => l.trim()), // prettier-ignore
      first = lines[0] || '',
      sep = ['\t', ';', ','].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a), ';'),
      cells = (l: string) => {
        const out: string[] = [''];
        let quoted = false;
        for (let i = 0; i < l.length; i++) {
          if (l[i] === '"') {
            if (quoted && l[i + 1] === '"') out[out.length - 1] += l[++i];
            else quoted = !quoted;
          } else if (l[i] === sep && !quoted) out.push('');
          else out[out.length - 1] += l[i];
        }
        return out.map(x => x.trim());
      },
      rows = lines.map(cells),
      head = (rows[0] || []).map(flat);
    return { rows, at: Object.fromEntries(Object.entries(COLUMNS).map(([k, re]) => [k, head.findIndex(x => re.test(x))])) as Columns };
  }
  interface ReadMore {
    /** the columns, when somebody matched them */
    at?: Columns;
    /** the first line is an entry too, and no names of columns */
    noHead?: boolean;
    /** names that are not in the database: 'drivers|kees dekker' → the id of a record, or 'new' */
    links?: Record<string, string>;
    /** the entries that are there already */
    have?: readonly Pick<SF.RallyEntry, 'driverId' | 'carId' | 'checkIn'>[];
  }
  /** what a name of a file is called in `links` */
  const linkKey = (e: 'drivers' | 'slotcars', name: string) => `${e}|${flat(name)}`;
  // found: a line per entry; `double`: the same driver with the same car is there already. unknown: the names that are not in the database, linked or not
  function readEntries(
    text: string,
    refs: { drivers: readonly any[]; slotcars: readonly any[]; classes: readonly SF.RallyClass[] },
    more: ReadMore = {}
  ) {
    // any: records of the database -- prettier-ignore
    const table = fileTable(text),
      at = more.at || table.at,
      problems: string[] = [],
      unknown = { drivers: [] as string[], slotcars: [] as string[] },
      found: { driver: any; car: any; classId: string; no?: number; double?: true }[] = []; // any: records of the database
    if (at.driver < 0 || at.car < 0) return { found, unknown, problems: ['The first line has to name the columns: Driver and Car, and if you want Class and No.'] }; // prettier-ignore
    const seen = new Set((more.have || []).filter(e => e.checkIn !== 'wd').map(e => `${e.driverId}|${e.carId}`));
    // the record of a name: from the database, linked by hand, or one that will be made ('new:' before its name)
    const recordOf = (e: 'drivers' | 'slotcars', name: string, known: any) => {
      if (known || !name) return known;
      const key = linkKey(e, name),
        to = more.links?.[key];
      if (!unknown[e].some(x => linkKey(e, x) === key)) unknown[e].push(name);
      if (to === 'new')
        return e === 'drivers' ? { id: `new:${flat(name)}`, name } : { id: `new:${flat(name)}`, brand: '', manufacturer: '', model: name };
      return to ? refs[e].find(x => x.id === to) : undefined;
    };
    table.rows.slice(more.noHead ? 0 : 1).forEach((c, i) => {
      const who = c[at.driver] || '',
        what = c[at.car] || '',
        line = `Line ${i + (more.noHead ? 1 : 2)}`,
        driver = recordOf('drivers', who, refs.drivers.find(d => flat(Rec.driverName(d)) === flat(who) || (!!who && flat(d.nickname) === flat(who)))), // prettier-ignore
        car = recordOf(
          'slotcars',
          what,
          refs.slotcars.find(x => flat(Rec.carName(x)) === flat(what))
        );
      if (!driver) return void problems.push(`${line}: there is no driver "${who}" in the database.`);
      if (!car) return void problems.push(`${line}: there is no car "${what}" in the database.`);
      const named = at.class >= 0 ? refs.classes.find(x => flat(x.name) === flat(c[at.class])) : undefined,
        no = at.no >= 0 ? Number(c[at.no]) : NaN,
        key = `${driver.id}|${car.id}`;
      if (at.class >= 0 && c[at.class] && !named) problems.push(`${line}: "${c[at.class]}" is not a class of this rally; the class of the car is used.`); // prettier-ignore
      found.push({ driver, car, classId: named?.id || classFor(Rec.carOf(car), refs.classes), ...(Number.isInteger(no) && no > 0 ? { no } : {}), ...(seen.has(key) ? { double: true as const } : {}) }); // prettier-ignore
      seen.add(key);
    });
    return { found, unknown, problems };
  }
  // the class a car goes in: its own when it runs tonight, else the first it fits (by its year and axle when nothing more is known)
  const classFor = (car: SF.RallyCar, classes: readonly SF.RallyClass[]): string =>
    classes.find(c => c.id === car.classId)?.id || Rec.suggestClass(car, classes)?.id || classes[0]?.id || ''; // prettier-ignore

  // ---- groups ----
  /** the event with these groups: every entry knows its group, and a rotation that no longer fits is planned again */
  function withGroups(event: Event, groups: SF.RallyGroup[], cfg: Cfg, more: Partial<Pick<Event, 'rotation' | 'seed'>> = {}): Event {
    const at = new Map(groups.flatMap(g => g.driverIds.map(d => [d, g.id] as const))),
      e: Event = { ...event, ...more, groups, entries: event.entries.map(x => ({ ...x, groupId: at.get(x.driverId) ?? null })) },
      ids = groups.map(g => g.id),
      stages = event.stages.map(s => s.stage),
      sorted = (a: readonly (string | number)[]) => String([...a].sort());
    const fits = e.rotation && sorted(e.rotation.groups) === sorted(ids) && sorted(e.rotation.stages) === sorted(stages) && e.rotation.mode === cfg.groups.mode; // prettier-ignore
    if (!fits) e.rotation = ids.length && stages.length ? Rot.planRotation(ids, stages, cfg, e.seed) : null;
    // (an order made by hand is for a group on a stage: with other groups it says nothing)
    if (sorted(event.groups.map(g => g.id)) !== sorted(ids)) e.runOrders = {};
    return e;
  }
  const makeGroups = (event: Event, cfg: Cfg) =>
    Rot.makeGroups(Rot.driversOf(asIn(event.entries)), cfg, event.seed, { pairs: event.keepTogether, current: event.groups, classOrder: event.classes.map(c => c.id) }); // prettier-ignore

  const api = {
    taking,
    asIn,
    counts,
    plan,
    breakTime,
    lines,
    blocked,
    limitText,
    whyFailed,
    fitText,
    askText,
    tickText,
    fileTable,
    linkKey,
    readEntries,
    classFor,
    withGroups,
    makeGroups
  };
  root.EventCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventCheck: typeof EventCheckLib;
