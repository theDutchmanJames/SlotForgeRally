// The windows of a rally in preparation (SlotForge Rally): choosing a driver and a car for an entry, the stages of tonight and their order, the classes, and
// the check of one car. Each gives back what was chosen; saving it is up to the page (eventui.ts) or the wizard (eventwizard.ts).
const EventFormsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const C: typeof EventCheckLib = node ? require!('./eventcheck.js') : root.EventCheck;
  const K: typeof SetupKitLib = node ? require!('./setupkit.js') : root.SetupKit;
  const { esc, btn } = K;
  type Row = Record<string, any>; // any: a record of the database
  type Lists = Record<string, Row[]>;
  const refsOf = (l: Lists): SF.RallyFormRefs => ({ tracks: l.tracks || [], raceclasses: l.raceclasses || [], drivers: l.drivers || [], slotcars: l.slotcars || [], rulebooks: l.rulebooks || [], championships: l.championships || [] }); // prettier-ignore
  const SHOWN = 30; // (a long list is searched, not scrolled)

  // ---- an entry: a driver, a car, a class ----
  interface EntryPick {
    driverId: string;
    carId: string;
    classId: string;
    no: number | null;
    groupId: string;
    /** a late entry: the stages it does not run */
    missed?: number[];
    /** entered again: the old car is withdrawn */
    withdraw?: boolean;
    anyway: boolean;
  }
  /** what the championship says for this rally (Rec.seasonOf): its roster, and the class of every car */
  type Season = ReturnType<typeof Rec.seasonOf>;
  /** what would go wrong with this entry: level block stops it, warn asks for "Add anyway" */
  function entryCheck(
    event: SF.RallyEvent,
    cfg: SF.RallyCfg,
    a: { driverId: string; carId: string; classId: string; no: number | null },
    car: SF.RallyCar | null,
    entryId?: string,
    season?: Season | null
  ) {
    // prettier-ignore
    if (!a.driverId || !a.carId) return { level: 'block' as const, text: 'Choose a driver and a car.' };
    const cls = event.classes.find(c => c.id === a.classId);
    if (event.classes.length && !cls) return { level: 'block' as const, text: 'Choose a class.' };
    const num = a.no === null ? { ok: true } : Ev.checkNumber(event.entries, a.no, entryId);
    if ('error' in num) return { level: 'block' as const, text: num.error as string };
    const lim = Ev.checkLimits(event.entries, { ...a, entryId }, cfg, event.classes),
      fit = car && cls ? Ev.checkClass(car, cls, cfg) : null,
      was = Ev.checkSeason(season?.classes, a, event.classes, cfg),
      why = [
        ...lim.why,
        ...(fit && !fit.ok ? [`This car does not fit ${cls!.name}: ${C.fitText(car!, cls)}.`] : []),
        ...(was ? [was.text] : [])
      ];
    return { level: lim.level === 'block' || fit?.level === 'block' || was?.level === 'block' ? ('block' as const) : why.length ? ('warn' as const) : null, text: why.join(' '), ask: car ? C.askText(car, cls) : '' }; // prettier-ignore
  }
  /** a line of a list of entries: from a file, from the championship, or from another rally */
  interface EntryRow {
    driverId: string;
    carId: string;
    classId: string;
    no?: number;
  }
  /** Enters a whole list, each line checked as one that is typed. What the rulebook blocks stays out, what it only warns about comes in; both are told in
      `problems`. The numbers that are given are kept free for their cars; the others get the next number of the rulebook. added: the ids of the new entries */
  function addRows(
    event: SF.RallyEvent,
    rows: readonly EntryRow[],
    o: { cfg: SF.RallyCfg; lists: Lists; season?: Season | null }
  ): { event: SF.RallyEvent; added: string[]; problems: string[] } {
    const { cfg, lists, season } = o,
      problems: string[] = [],
      added: string[] = [],
      taken = new Set(event.entries.map(e => e.no)),
      given = rows.map(r => {
        const mine = !!r.no && r.no > 0 && !taken.has(r.no);
        if (mine) taken.add(r.no!);
        return mine ? r.no! : 0;
      });
    let entries = event.entries;
    rows.forEach((r, i) => {
      const at = { ...event, entries },
        kept = given.slice(i + 1).filter(Boolean).map(no => ({ no })), // prettier-ignore
        no = given[i] || Ev.nextNumber([...entries, ...kept], r, cfg, { roster: season?.roster, classes: event.classes }),
        car = lists.slotcars.find(x => x.id === r.carId),
        x = entryOf({ driverId: r.driverId, carId: r.carId, classId: r.classId, no }, lists, cfg, event.date, newId(entries)),
        c = entryCheck(at, cfg, { ...r, no }, car ? Rec.carOf(car) : null, undefined, season),
        name = `${T.nameOf(x)}, ${x.carName}`;
      if (c.level === 'block') return void problems.push(`${name}: left out. ${c.text}`);
      if (c.level) problems.push(`${name}: added as car ${no}. ${c.text}`);
      entries = [...entries, { ...x, groupId: event.groups.find(g => g.driverIds.includes(r.driverId))?.id ?? null }];
      added.push(x.entryId);
    });
    return { event: { ...event, entries }, added, problems };
  }
  /** what is said after it: how many were added, and what went wrong */
  const addedText = (n: number, problems: readonly string[]) =>
    [`${T.plural(n, 'entry', 'entries')} added.`, ...problems.slice(0, 12), problems.length > 12 ? `And ${problems.length - 12} more.` : '']
      .filter(Boolean)
      .join('\n');
  /** Who drives which car, as the setup guide has it (settings.driverCars): the entries it would make in the classes of this rally, without the cars and
      drivers that are gone and the ones already entered. Only ever offered: somebody chooses them. */
  function suggestions(
    event: SF.RallyEvent,
    pairs: unknown,
    lists: Lists,
    driverId?: string
  ): { driverId: string; carId: string; classId: string }[] {
    const all = (pairs && typeof pairs === 'object' ? pairs : {}) as Record<string, unknown>,
      there = (l: readonly Row[], id: unknown) => l.some(r => r.id === id),
      order = event.classes.map(c => c.id);
    return Object.entries(all)
      .filter(([d]) => (!driverId || d === driverId) && there(lists.drivers, d))
      .flatMap(([d, by]) =>
        Object.entries((by && typeof by === 'object' ? by : {}) as Record<string, unknown>)
          .filter(
            ([k, c]) =>
              order.includes(k) &&
              there(lists.slotcars, c) &&
              !event.entries.some(e => e.driverId === d && e.carId === c && e.checkIn !== 'wd')
          ) // prettier-ignore
          .sort((x, y) => order.indexOf(x[0]) - order.indexOf(y[0]))
          .map(([classId, c]) => ({ driverId: d, carId: String(c), classId }))
      );
  }
  /** the window of the wizard: the suggestions with a tick, one that does not fit or is over a limit starts without. null: closed */
  function suggest(o: {
    event: SF.RallyEvent;
    cfg: SF.RallyCfg;
    lists: Lists;
    date: string;
    pairs: unknown;
    season?: Season | null;
  }): Promise<SF.RallyEntry[] | null> {
    const { event, cfg, lists, date, season } = o,
      name = (list: string, id: string, f: (r: Row) => string) => f(lists[list].find(r => r.id === id)!),
      list = suggestions(event, o.pairs, lists).sort((a, b) => name('drivers', a.driverId, Rec.driverName).localeCompare(name('drivers', b.driverId, Rec.driverName))), // prettier-ignore
      on = new Map<number, boolean>();
    // (each one is looked at with the ticked ones before it, as if they were entered one by one)
    const look = () => {
      const entries = [...event.entries];
      return list.map((p, i) => {
        const at = { ...event, entries },
          c = entryCheck(at, cfg, { ...p, no: null }, Rec.carOf(lists.slotcars.find(r => r.id === p.carId)!), undefined, season),
          want = c.level !== 'block' && (on.get(i) ?? !c.level),
          no = Ev.nextNumber(entries, p, cfg, { roster: season?.roster, classes: event.classes });
        if (want) entries.push(entryOf({ ...p, no }, lists, cfg, date, newId(entries)));
        return { p, c, want, entry: want ? entries[entries.length - 1] : null };
      });
    };
    return K.win<SF.RallyEntry[]>({
      label: 'Suggested entries',
      cls: 'ru-mid',
      draw() {
        const rows = look(),
          n = rows.filter(r => r.want).length;
        return K.frame({
          eyebrow: event.name,
          title: 'Suggested entries',
          under: '<p class="rq-hint">Who drives which car, as you filled it in with the setup guide. Untick what is different tonight.</p>',
          body: `<div class="ru-wb" data-scroll>${rows.map((r, i) => `<label class="ru-sug"><input type="checkbox" data-in="t${i}"${r.want ? ' checked' : ''}${r.c.level === 'block' ? ' disabled' : ''}><span><b>${esc(name('drivers', r.p.driverId, Rec.driverName))}</b> ${esc(name('slotcars', r.p.carId, Rec.carName))}<small>${esc([event.classes.find(c => c.id === r.p.classId)?.name, r.c.text, r.c.level ? '' : r.c.ask].filter(Boolean).join(' · '))}</small></span></label>`).join('')}</div>`, // prettier-ignore
          foot: `${btn('close', 'Cancel', { cls: '' })}${btn('ok', n ? `Add ${T.plural(n, 'entry', 'entries')}` : 'Add entries', { cls: 'primary', off: n ? false : 'Tick an entry first.' })}` // prettier-ignore
        });
      },
      hands: w => ({
        set(id, v) {
          on.set(Number(id.slice(1)), !!v);
          w.draw();
        },
        act(id) {
          if (id === 'ok') w.close(look().flatMap(r => (r.entry ? [r.entry] : [])));
        }
      })
    });
  }
  // the drivers to choose from: not who retired, nor a virtual rival of an earlier version. A search finds them all, so nobody is made twice
  const offered = (drivers: readonly Row[], find: string, now: string) =>
    find.trim() ? drivers : drivers.filter(r => r.id === now || (!r.retired && r.driverType !== 'virtual'));
  const choose = (
    what: string,
    rows: readonly Row[],
    name: (r: Row) => string,
    find: string,
    now: string,
    sub: (r: Row) => string,
    fresh = false
  ) => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean),
      hits = rows.filter(r => words.every(w => `${name(r)} ${r.nickname || ''}`.toLowerCase().includes(w))),
      list = hits.slice(0, SHOWN),
      chosen = rows.find(r => r.id === now);
    if (chosen && !list.includes(chosen)) list.unshift(chosen);
    return `<div class="ru-pick"><label class="rq-find">${K.ico('search', 14)}<input type="search" data-look="${what}" placeholder="Search ${what}s" aria-label="Search ${what}s" value="${esc(find)}"></label><div class="ru-plist" data-scroll role="listbox" aria-label="${what}s">${list.map(r => `<button type="button" role="option" aria-selected="${r.id === now}" data-in="${what}Id" data-v="${esc(r.id)}"><b>${esc(name(r))}</b><small>${esc(sub(r))}</small></button>`).join('') || `<p class="rq-hint">No ${what} found.</p>`}</div>${fresh && !hits.length && words.length ? btn('new-' + what, `New ${what}: ${find.trim()}`, { icon: 'plus', cls: 'sm' }) : ''}${hits.length > SHOWN ? `<p class="rq-hint">${hits.length - SHOWN} more: search to find them.</p>` : ''}</div>`; // prettier-ignore
  };
  // typing in the search boxes of a window
  const wireFind = (w: { box: HTMLElement; draw(): void }, find: Record<string, string>) =>
    w.box.addEventListener('input', (ev: Event) => {
      const f = ev.target as HTMLInputElement;
      if (f.dataset?.look === undefined) return;
      find[f.dataset.look] = f.value;
      const at = f.selectionStart;
      w.draw();
      const back = w.box.querySelector(`[data-look="${f.dataset.look}"]`) as HTMLInputElement;
      back.focus();
      back.setSelectionRange(at, at);
    });
  function entry(o: {
    event: SF.RallyEvent;
    cfg: SF.RallyCfg;
    lists: Lists;
    old?: SF.RallyEntry | null;
    /** settings.driverCars, for the suggestions */
    pairs?: unknown;
    season?: Season | null;
    late?: { missed: (groupId: string) => number[] };
    /** the entry of a driver who enters again (with `late`) */
    again?: SF.RallyEntry;
  }): Promise<EntryPick | null> {
    // prettier-ignore
    const { cfg, lists, old, again } = o,
      // (entered again: the old car does not count any more once it is withdrawn)
      without = again ? { ...o.event, entries: o.event.entries.map(e => (e === again ? { ...e, checkIn: 'wd' as const } : e)) } : o.event,
      { event } = o,
      own = again || old,
      drivers = [...lists.drivers].sort((a, b) => Rec.driverName(a).localeCompare(Rec.driverName(b))),
      cars = [...lists.slotcars].sort((a, b) => Rec.carName(a).localeCompare(Rec.carName(b))),
      used = (id: string) => event.entries.filter(e => e.driverId === id && e.checkIn !== 'wd'),
      a = { driverId: own?.driverId || '', carId: own?.carId || '', classId: own?.classId || (event.classes[0]?.id ?? ''), no: old?.no ?? (null as number | null), groupId: again?.groupId || event.groups[0]?.id || '', withdraw: true }, // prettier-ignore
      miss = new Map<number, boolean>(),
      cardb = { drivers: lists.drivers, slotcars: lists.slotcars },
      find = { driver: '', car: '' };
    let making = false; // (a new driver is being kept)
    let chosen = !!again; // (the group was chosen, or the driver enters again)
    // the group his other car is in: one driver, or one car, is not in two groups in the same slot
    const home = () => used(a.driverId).concat(event.entries.filter(e => e.carId === a.carId && e.checkIn !== 'wd')).map(e => e.groupId || event.groups.find(g => g.driverIds.includes(e.driverId))?.id).find(Boolean); // prettier-ignore
    const two = () => (o.late && a.driverId && a.groupId ? Ev.twoGroups(a.withdraw ? without : event, a, a.groupId) : '');
    // which stages a late entry runs: those its group has had are missed, unless somebody says otherwise
    const isMissed = (gone: readonly number[], n: number) => miss.get(n) ?? gone.includes(n),
      as = { maxTime: 'max time', dns: 'did not start', notClassified: 'not classified' }[cfg.run.missedStage],
      lateStages = (gone: readonly number[]) =>
        `<h4 class="ru-g">Stages</h4><p class="rq-hint">A missed stage is recorded as ${as}.</p><div class="ss-sheet">${event.stages.map(s => { const m = isMissed(gone, s.stage), g = gone.includes(s.stage); return K.row(`${s.stage} ${s.name}`, g ? (m ? 'Its group has been here.' : 'Its group has been here: call the car there with "Call another car…".') : '', K.seg(`miss|${s.stage}`, [['no', 'Runs it'], ['yes', 'Missed']], m ? 'yes' : 'no', `Stage ${s.stage}`)); }).join('')}</div>`; // prettier-ignore
    const check = () => {
      const r = lists.slotcars.find(x => x.id === a.carId);
      return entryCheck(a.withdraw ? without : event, cfg, a, r ? Rec.carOf(r) : null, old?.entryId, o.season);
    };
    return K.win<EntryPick>({
      label: old ? 'Change the entry' : 'Add an entry',
      cls: 'ru-mid',
      draw() {
        const c = check(),
          next = a.driverId ? Ev.nextNumber(event.entries, a, cfg, { roster: o.season?.roster, classes: event.classes }) : null,
          mine = old || !a.driverId || a.carId || !o.season ? [] : Rec.seasonEntries(o.season.roster.filter(r => r.driverId === a.driverId), { ...cardb, classes: event.classes, entries: event.entries }).found, // prettier-ignore
          hints =
            old || !a.driverId || a.carId
              ? []
              : suggestions(event, o.pairs, lists, a.driverId).filter(h => !mine.some(m => m.carId === h.carId)),
          missed = o.late && a.groupId ? o.late.missed(a.groupId) : [];
        return K.frame({
          eyebrow: event.name,
          title: old ? `Change car ${old.no}` : again ? `Enter ${T.nameOf(again)} again` : o.late ? 'Add a late entry' : 'Add an entry',
          body: `<div class="ru-wb" data-scroll><div class="ru-two">${choose('driver', offered(drivers, find.driver, a.driverId), Rec.driverName, find.driver, a.driverId, r => (used(r.id).length ? `Entered: car ${used(r.id).map(e => e.no).join(', ')}` : r.retired ? 'Retired' : r.driverType === 'virtual' ? 'Virtual rival' : String(r.nickname || '')), !old)}${choose('car', cars, Rec.carName, find.car, a.carId, r => event.classes.find(x => x.id === r.raceClass)?.name || String(r.color || ''))}</div>${mine.length ? `<p class="ru-hints"><span>From the championship</span>${mine.map(h => btn('hint', `${Rec.carName(lists.slotcars.find(r => r.id === h.carId))}, ${event.classes.find(c => c.id === h.classId)?.name || 'no class'}`, { id: `${h.classId}|${h.carId}`, cls: 'sm' })).join('')}</p>` : ''}${hints.length ? `<p class="ru-hints"><span>From the setup guide</span>${hints.map(h => btn('hint', `${Rec.carName(lists.slotcars.find(r => r.id === h.carId)!)} · ${event.classes.find(c => c.id === h.classId)!.name}`, { id: `${h.classId}|${h.carId}`, cls: 'sm' })).join('')}</p>` : ''}<div class="ss-sheet">${event.classes.length ? K.row('Class', '', K.pick('classId', [...(event.classes.some(x => x.id === a.classId) ? [] : [['', 'Choose a class'] as [string, string]]), ...event.classes.map((x): [string, string] => [x.id, x.name])], a.classId, 'Class')) : ''}${K.row('Car number', 'Leave it empty for the next free number.', K.input('no', a.no ?? '', 'Car number', { hold: next ? String(next) : '' }))}${o.late && event.groups.length ? K.row('Group', missed.length ? `It has had stage ${missed.join(', ')}.` : 'It has missed nothing yet.', K.pick('groupId', event.groups.map((g): [string, string] => [g.id, `Group ${g.id}`]), a.groupId, 'Group')) : ''}${again ? K.row(`Car ${again.no}`, 'Withdrawn: its times stay, but it is not classified.', K.seg('withdraw', [['yes', 'Withdraw it'], ['no', 'It drives on']], a.withdraw ? 'yes' : 'no', `Car ${again.no}`)) : ''}</div>${o.late ? lateStages(missed) : ''}${two() ? `<p class="ru-warn" data-two>${esc(two())}</p>` : ''}${c.level === 'warn' ? `<p class="ru-warn">${esc(c.text)}</p>` : c.level === 'block' && a.driverId && a.carId ? `<p class="ru-warn rq-red">${esc(c.text)}</p>` : ''}${'ask' in c && c.ask ? `<p class="rq-hint ru-amb" data-ask>${esc(c.ask)}. The car can be entered; ${cfg.control.scrutineering ? 'scrutineering looks at it' : 'fill it in with the car in the Database'}.</p>` : ''}</div>`, // prettier-ignore
          foot: `${btn('close', 'Cancel', { cls: '' })}${btn('ok', c.level === 'warn' || two() ? (old ? 'Save anyway' : 'Add anyway') : old ? 'Save' : 'Add entry', { cls: 'primary', off: c.level === 'block' ? c.text : false })}` // prettier-ignore
        });
      },
      hands(w) {
        wireFind(w, find);
        return {
          set(name, v) {
            if (name === 'no') a.no = String(v).trim() === '' ? null : Number(v);
            else if (name === 'withdraw') a.withdraw = v === 'yes';
            else if (name.startsWith('miss|')) miss.set(Number(name.slice(5)), v === 'yes');
            else (a as Row)[name] = v;
            if (name === 'groupId') (miss.clear(), (chosen = true));
            if ((name === 'driverId' || name === 'carId') && !chosen) {
              const g = home() || event.groups[0]?.id || '';
              if (g !== a.groupId) (miss.clear(), (a.groupId = g));
            }
            if (name === 'carId') {
              const r = lists.slotcars.find(x => x.id === v);
              const was = o.season?.classes[String(v)];
              if (r) a.classId = event.classes.find(c => c.id === was)?.id || C.classFor(Rec.carOf(r), event.classes) || a.classId;
            }
            w.draw();
          },
          async act(name, el) {
            // (somebody who is at the door for the first time: a name is enough, the rest can wait)
            if (name === 'new-driver') {
              if (making) return;
              making = true;
              const row = (await root.api
                .add('drivers', { name: find.driver.trim().replace(/\s+/g, ' ') })
                .finally(() => (making = false))) as Row;
              if (!lists.drivers.some(r => r.id === row.id)) lists.drivers.push(row);
              if (!drivers.some(r => r.id === row.id)) drivers.unshift(row);
              find.driver = '';
              a.driverId = row.id;
              if (!chosen) a.groupId = home() || event.groups[0]?.id || '';
              return w.draw();
            }
            if (name === 'hint') {
              const [classId, carId] = (el.dataset.id || '').split('|');
              Object.assign(a, { classId, carId });
              return w.draw();
            }
            const c = check();
            if (name !== 'ok') return;
            if (c.level === 'block') return w.fail(c.text);
            const gone = o.late && a.groupId ? o.late.missed(a.groupId) : [],
              missed = o.late ? event.stages.map(s => s.stage).filter(n => isMissed(gone, n)) : undefined;
            if (missed?.length && missed.length === event.stages.length) return w.fail('A late entry runs at least one stage.');
            w.close({ ...a, withdraw: !!again && a.withdraw, ...(missed ? { missed } : {}), anyway: c.level === 'warn' || !!two() });
          }
        };
      }
    });
  }
  /** the car, number and class of a driver in a championship. null: closed */
  function seasonCar(o: {
    who: string;
    lists: Lists;
    classes: readonly SF.RallyClass[];
    now: { car: string; no: number | null; class: string };
  }): Promise<{ car: string; no: number | null; class: string } | null> {
    const { lists, classes } = o,
      a = { ...o.now },
      cars = [...lists.slotcars].sort((x, y) => Rec.carName(x).localeCompare(Rec.carName(y))),
      find = { car: '' };
    return K.win({
      label: 'Car, number and class',
      cls: 'ru-mid',
      draw: () =>
        K.frame({
          eyebrow: a.car ? Rec.carName(lists.slotcars.find(x => x.id === a.car)) || 'Championship' : 'Championship',
          title: o.who,
          body: `<div class="ru-wb" data-scroll>${choose('car', cars, Rec.carName, find.car, a.car, r => classes.find(x => x.id === r.raceClass)?.name || String(r.color || ''))}<div class="ss-sheet ru-gap">${K.row('Class', 'A warning comes when the car is entered in another class.', K.pick('class', [['', 'Not said'], ...classes.map((x): [string, string] => [x.id, x.name])], a.class, 'Class'))}${K.row('Car number', 'Used when the entries come from the championship, and with "Season numbers" in the rulebook.', K.input('no', a.no ?? '', 'Car number', { hold: 'None' }))}</div></div>`, // prettier-ignore
          foot: `${btn('close', 'Cancel', { cls: '' })}${btn('ok', 'Save', { cls: 'primary' })}`
        }),
      hands(w) {
        wireFind(w, find);
        return {
          set(name, v) {
            if (name === 'carId') {
              a.car = String(v);
              const r = lists.slotcars.find(x => x.id === v);
              if (r) a.class = C.classFor(Rec.carOf(r), classes) || a.class;
            } else if (name === 'no') a.no = String(v).trim() === '' ? null : Number(v);
            else if (name === 'class') a.class = String(v);
            w.draw();
          },
          act(name) {
            if (name !== 'ok') return;
            if (a.no !== null && (!Number.isInteger(a.no) || a.no < 1)) return w.fail('A car number is a whole number from 1 up.');
            w.close(a);
          }
        };
      }
    });
  }
  /** the entry of the engine for what was picked (the names and tags come from the records) */
  function entryOf(
    p: Pick<EntryPick, 'driverId' | 'carId' | 'classId'> & { no: number },
    lists: Lists,
    cfg: SF.RallyCfg,
    date: string,
    entryId: string
  ): SF.RallyEntry {
    // prettier-ignore
    return Rec.entryOf({ driver: lists.drivers.find(r => r.id === p.driverId)!, car: lists.slotcars.find(r => r.id === p.carId)!, no: p.no, entryId, classId: p.classId }, cfg, date); // prettier-ignore
  }
  const newId = (entries: readonly { entryId: string }[]) => {
    let n = entries.length + 1;
    while (entries.some(e => e.entryId === 'e' + n)) n++;
    return 'e' + n;
  };

  // ---- the stages of tonight ----
  type StagePick = { id: string; slotMin?: number; own?: Row; use?: SF.RallyEventStage['use'] };
  /** the stages of a rally as this window changes them, from its record */
  const stagePicks = (l: readonly Row[]): StagePick[] =>
    l.map(s => {
      const own = Rec.flat(s.own),
        use = Rec.useOf(s.use);
      return {
        id: s.id,
        ...(s.slotMin ? { slotMin: s.slotMin } : {}),
        ...(Object.keys(own).length ? { own } : {}),
        ...(use ? { use } : {})
      };
    });
  const hasLaps = (r: Row) => ['lapLoop', 'crossover'].includes(Rec.stageOf(r, 1).type);
  // the two columns: what there is, and tonight's order
  function stagesHtml(now: readonly StagePick[], tracks: readonly Row[], cfg: SF.RallyCfg): string {
    const text = (r: Row, n: number) => {
      const s = Rec.eventStage(r, now[n - 1]?.id === r.id ? now[n - 1] : {}, n);
      const own = { ...Rec.flat(s.overrides), ...Rec.flat(now[n - 1]?.id === r.id ? now[n - 1].own : null) };
      return T.stageText({
        stage: s,
        run: { ...cfg.run, startType: own['run.startType'] ?? cfg.run.startType }
      } as unknown as SF.RallyStageCfg);
    };
    // (its picture, else its drawing: librarylook.ts)
    const thumb = (r: Row): string => (root.LibraryLook ? `<i class="ru-sa">${root.LibraryLook.stagePicture(Rec.stageOf(r, 0))}</i>` : '');
    const row = (x: StagePick, i: number) => {
      const r = tracks.find(t => t.id === x.id),
        s = r ? Rec.eventStage(r, x, i + 1) : null,
        own = Object.keys(Rec.flat(x.own)).length;
      return `<li class="ru-dr" data-stage="${i}" draggable="true"><span class="ru-grip" aria-hidden="true">⠿</span>${s ? T.tile(s, 'sm') + thumb(r!) : ''}<span class="ru-dn"><b>${esc(s?.name || 'A stage that is gone')}</b><small>${esc(r ? text(r, i + 1) : 'Take it out')}${own ? ` · ${T.plural(own, 'own rule')}` : ''}</small></span><span class="ru-ud">${btn('stage-up', '↑', { id: String(i), cls: 'sm ghost', title: 'Earlier', off: !i })}${btn('stage-down', '↓', { id: String(i), cls: 'sm ghost', title: 'Later', off: i === now.length - 1 })}${K.menu(`More for stage ${i + 1}`, [btn('stage-rules', 'Rules of this stage…', { id: String(i), cls: 'sm ghost' }), btn('stage-use', 'Laps and direction…', { id: String(i), cls: 'sm ghost' }), btn('stage-slot', x.slotMin ? `Slot length: ${x.slotMin} min…` : 'Slot length…', { id: String(i), cls: 'sm ghost' }), btn('stage-out', 'Take it out', { id: String(i), cls: 'sm ghost ru-del' })])}</span></li>`; // prettier-ignore
    };
    const driving = Math.round((now.length * cfg.groups.perCarSec) / 60);
    return `<div class="ru-two"><section><h4 class="ru-g">Your stages</h4><div class="ru-plist" data-scroll>${tracks.map(r => { const n = now.filter(x => x.id === r.id).length; return `<button type="button" data-do="stage-add" data-id="${esc(r.id)}">${thumb(r)}<b>${esc(r.name || 'Stage')}</b><small>${esc(text(r, 0))}${n ? ` · ${n === 1 ? 'in tonight' : `${n} times tonight`}` : ''}</small><span aria-hidden="true">+</span></button>`; }).join('') || '<p class="rq-hint">There are no stages in the database yet. Add them under Database, Stages.</p>'}</div></section><section><h4 class="ru-g">Tonight's order</h4>${now.length ? `<ol class="ru-sorder">${now.map(row).join('')}</ol>` : '<p class="rq-hint">Press a stage to add it. A stage can be used twice.</p>'}</section></div><p class="ru-say">${T.plural(now.length, 'stage')}${now.length ? ` · about ${driving} minutes on the stages per car, practice included` : ''}</p>`; // prettier-ignore
  }
  // a press on it; true: something changed
  async function stagesAct(
    name: string,
    id: string,
    now: StagePick[],
    o: { lists: Lists; cfg: SF.RallyCfg; values: Row }
  ): Promise<boolean> {
    // prettier-ignore
    const i = Number(id);
    if (name === 'stage-add') now.push({ id });
    else if (name === 'stage-out') now.splice(i, 1);
    else if (name === 'stage-up' || name === 'stage-down') now.splice(i + (name === 'stage-up' ? -1 : 1), 0, now.splice(i, 1)[0]);
    else if (name === 'stage-slot') {
      const a = await K.ask({ title: 'Slot length of this stage', text: 'Leave it at 0 to use the length of the rulebook.', ok: 'Save', start: { min: now[i].slotMin || 0 }, rows: x => K.row('Minutes', `The rulebook says ${o.cfg.groups.slotMin}.`, K.step('min', x.min, { label: 'Minutes', min: 0, max: 240, unit: 'min' })) }); // prettier-ignore
      if (!a) return false;
      if (a.min > 0) now[i].slotMin = a.min;
      else delete now[i].slotMin;
    } else if (name === 'stage-use') {
      const rec = o.lists.tracks.find(t => t.id === now[i].id);
      if (!rec) return false;
      const usual = Rec.stageOf(rec, 1).laps,
        laps = hasLaps(rec),
        a = await K.ask({ title: `Laps and direction of stage ${i + 1}`, eyebrow: String(rec.name), text: 'Only for this stage in this rally. Times count for the records of the same laps and direction.', ok: 'Save', start: { laps: now[i].use?.laps || usual, way: now[i].use?.reversed ? 'back' : 'on' }, rows: x => `${laps ? K.row('Laps', `The Database says ${usual}.`, K.step('laps', x.laps, { label: 'Laps', min: 1, max: 999 })) : ''}${K.row('Direction', 'The other way round, the start and finish beams change places and the splits come in the other order. Start lights stay where they are.', K.seg('way', [['on', 'As built'], ['back', 'Reverse']], x.way, 'Direction'))}` }); // prettier-ignore
      if (!a) return false;
      const use = Rec.useOf({ ...(laps && a.laps !== usual ? { laps: a.laps } : {}), reversed: a.way === 'back' });
      if (use) now[i].use = use;
      else delete now[i].use;
    } else if (name === 'stage-rules') {
      const rec = o.lists.tracks.find(t => t.id === now[i].id);
      if (!rec) return false;
      const base = { ...o.values, ...Rec.flat(Rec.stageOf(rec, 1).overrides) };
      const ok = await RulebookUI.edit({ eyebrow: `Rules of stage ${i + 1}`, title: String(rec.name), values: { ...base, ...Rec.flat(now[i].own) }, base, baseName: 'Rally', refs: refsOf(o.lists), stage: true, group: 'run', ok: 'Save the rules', foot: 'Only for this stage in this rally.', save: async (_v, differ) => void (Object.keys(differ).length ? (now[i].own = differ) : delete now[i].own) }); // prettier-ignore
      return ok;
    } else return false;
    return true;
  }

  // ---- entries from a file ----
  type Table = ReturnType<typeof C.fileTable>;
  const FIELDS: [keyof Table['at'], string][] = [['driver', 'Driver'], ['car', 'Car'], ['class', 'Class'], ['no', 'Number']]; // prettier-ignore
  /**
   * The window for a file with entries: which column is what, what to do with a name that is not in the database (left out unless somebody links it or asks
   * for a new record), and how many entries that gives. The new records are made when it is confirmed. null: closed
   */
  async function fileEntries(o: {
    name: string;
    text: string;
    lists: Lists;
    classes: readonly SF.RallyClass[];
    entries: readonly SF.RallyEntry[];
  }) {
    const table = C.fileTable(o.text),
      width = Math.max(1, ...table.rows.slice(0, 200).map(r => r.length)),
      at = { ...table.at },
      links: Record<string, string> = {},
      refs = { drivers: o.lists.drivers, slotcars: o.lists.slotcars, classes: o.classes };
    if (!table.rows.length) throw new Error('There is nothing in this file.');
    let head = Object.values(at).some(n => n >= 0),
      busy = false;
    const read = () => C.readEntries(o.text, refs, { at, links, noHead: !head, have: o.entries }),
      make = (r: ReturnType<typeof read>) => {
        const rows = r.found.filter(f => !f.double),
          of = (k: 'driver' | 'car') => [
            ...new Map(rows.filter(f => String(f[k].id).startsWith('new:')).map(f => [f[k].id as string, f])).values()
          ];
        return { rows, drivers: of('driver'), cars: of('car') };
      };
    const names = (e: 'drivers' | 'slotcars', l: readonly string[]) => {
      const one = e === 'drivers' ? 'driver' : 'car',
        all = refs[e].map((r): [string, string] => [r.id, e === 'drivers' ? Rec.driverName(r) : Rec.carName(r)]).sort((a, b) => a[1].localeCompare(b[1])); // prettier-ignore
      return l.map(n => { const key = C.linkKey(e, n); return K.row(n, `This ${one} is not in the Database.`, K.pick(`link|${key}`, [['', 'Leave it out'], ['new', `Make a new ${one}`], ...all.map(([id, name]): [string, string] => [id, `It is ${name}`])], links[key] || '', n)); }).join(''); // prettier-ignore
    };
    const column = (i: number) => (head && table.rows[0][i]) || `Column ${i + 1}`;
    return K.win<{ rows: { driverId: string; carId: string; classId: string; no?: number }[]; problems: string[] }>({
      label: 'Entries from a file',
      cls: 'ru-mid',
      draw: () => {
        const r = read(),
          m = make(r),
          doubles = r.found.length - m.rows.length,
          ready = at.driver >= 0 && at.car >= 0,
          too = [m.drivers.length ? plural(m.drivers.length, 'driver', 'drivers') : '', m.cars.length ? plural(m.cars.length, 'car', 'cars') : ''].filter(Boolean).join(' and '); // prettier-ignore
        return K.frame({
          eyebrow: o.name,
          title: 'Entries from a file',
          body: `<div class="ru-wb" data-scroll><h4 class="ru-g">Columns</h4><div class="ss-sheet">${K.row('First line', '', K.seg('head', [['yes', 'Names of the columns'], ['no', 'An entry']], head ? 'yes' : 'no', 'First line'))}${FIELDS.map(([k, l]) => K.row(l, k === 'class' ? 'Without it the class of the car is used.' : k === 'no' ? 'Without it a free number is given.' : '', K.pick(`at|${k}`, [['-1', k === 'driver' || k === 'car' ? 'Choose…' : 'Not in the file'], ...Array.from({ length: width }, (_, i): [string, string] => [String(i), column(i)])], String(at[k]), l))).join('')}</div><div class="rq-box ru-gap"><div class="rq-scroll"><table class="rq-t rq-small"><thead><tr>${FIELDS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${table.rows.slice(head ? 1 : 0, head ? 5 : 4).map(c => `<tr>${FIELDS.map(([k]) => `<td>${esc(at[k] >= 0 ? c[at[k]] || '' : '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>${r.unknown.drivers.length + r.unknown.slotcars.length ? `<h4 class="ru-g">Not in the Database</h4><p class="rq-hint">A line with a name that is left out gives no entry.</p><div class="ss-sheet">${names('drivers', r.unknown.drivers)}${names('slotcars', r.unknown.slotcars)}</div><div class="ru-bar ru-gap">${btn('all-new', 'Make all of them new')}${btn('none-new', 'Leave all of them out')}</div>` : ''}</div>`, // prettier-ignore
          foot: `<span class="rq-hint">${ready ? `${doubles ? `${plural(doubles, 'double', 'doubles')} (same driver and car) skipped. ` : ''}${too ? `${too} will be added to the Database.` : ''}` : 'Choose the columns of the driver and the car.'}</span>${btn('close', 'Cancel', { cls: '' })}${btn('ok', `Add ${plural(m.rows.length, 'entry', 'entries')}${too ? ` and make ${too}` : ''}`, { cls: 'primary', off: !m.rows.length })}` // prettier-ignore
        });
      },
      hands: w => ({
        set(name, v) {
          const i = name.indexOf('|'),
            what = i < 0 ? name : name.slice(0, i),
            key = name.slice(i + 1);
          if (what === 'head') head = v === 'yes';
          else if (what === 'at') at[key as keyof Table['at']] = Number(v);
          else if (what === 'link') links[key] = String(v);
          w.draw();
        },
        async act(name) {
          const r = read();
          if (name === 'all-new' || name === 'none-new') {
            for (const e of ['drivers', 'slotcars'] as const)
              for (const n of r.unknown[e]) {
                const key = C.linkKey(e, n);
                // (what is linked to a record by hand stays)
                if (name === 'none-new') links[key] = '';
                else links[key] ||= 'new';
              }
            return w.draw();
          }
          if (name !== 'ok' || busy) return;
          busy = true;
          try {
            const m = make(r),
              ids = new Map<string, string>();
            // (one that is made is linked at once: when a later one fails, a second try does not make it again)
            const add = async (e: 'drivers' | 'slotcars', stub: Row, rec: Row) => {
              const row = (await root.api.add(e, rec)) as Row;
              if (!o.lists[e].some(x => x.id === row.id)) o.lists[e].push(row);
              links[C.linkKey(e, e === 'drivers' ? stub.name : stub.model)] = row.id;
              ids.set(`${e}|${stub.id}`, row.id);
            };
            for (const f of m.drivers) await add('drivers', f.driver, { name: f.driver.name });
            for (const f of m.cars) await add('slotcars', f.car, { brand: '', manufacturer: '', model: f.car.model, raceClass: f.classId });
            w.close({
              rows: m.rows.map(f => ({ driverId: ids.get(`drivers|${f.driver.id}`) || f.driver.id, carId: ids.get(`slotcars|${f.car.id}`) || f.car.id, classId: f.classId, ...(f.no ? { no: f.no } : {}) })), // prettier-ignore
              problems: r.problems
            });
          } finally {
            busy = false;
          }
        }
      })
    });
  }

  // ---- the breaks ----
  type Break = SF.RallyBreak;
  /** the window with the breaks of a rally. slots: how many there are; from: the slot that runs now (a break before it has been) */
  function breaks(o: {
    name: string;
    now: readonly Break[];
    slots: number;
    from: number;
    time: (l: readonly Break[], slot: number) => string;
  }): Promise<Break[] | null> {
    // prettier-ignore
    const l: Break[] = structuredClone([...o.now]),
      open = Array.from({ length: Math.max(0, o.slots - 1) }, (_, i) => i + 1).filter(n => n >= o.from),
      free = () => open.filter(n => !l.some(b => b.afterSlot === n));
    return K.win<Break[]>({
      label: 'Breaks',
      cls: 'ru-mid',
      draw: () =>
        K.frame({
          eyebrow: o.name,
          title: 'Breaks',
          under: '<p class="rq-hint">A break comes on top of the changeover, and moves everything after it.</p>',
          body: `<div class="ru-wb" data-scroll>${l.length ? `<ul class="ru-sorder">${l.map((b, i) => { const been = b.afterSlot < o.from, at = [...new Set([...open.filter(n => n === b.afterSlot || free().includes(n)), b.afterSlot])].sort((x, y) => x - y); return `<li class="ru-dr ru-brk"><span class="ru-dn">${K.input(`name|${i}`, b.name || '', 'Name of the break', { hold: 'Such as dinner', max: 40, off: been })}<small>${esc(o.time(l, b.afterSlot))}</small></span><span class="ru-ud">${K.pick(`at|${i}`, at.map((n): [string, string] => [String(n), `After slot ${n}`]), String(b.afterSlot), 'When', been)}${K.step(`min|${i}`, b.min, { label: 'Minutes', min: 5, max: 600, by: 5, unit: 'min', off: been })}${btn('drop', '×', { id: String(i), cls: 'sm ghost', title: 'Take this break out', off: been ? 'It has been' : false })}</span></li>`; }).join('')}</ul>` : '<p class="rq-hint">No breaks: every slot follows the one before, after the changeover.</p>'}<div class="ru-bar ru-gap">${btn('more', 'Add a break', { icon: 'plus', off: free().length ? false : 'There is no slot left to put a break after.' })}</div></div>`, // prettier-ignore
          foot: `${btn('close', 'Cancel', { cls: '' })}${btn('ok', 'Save the breaks', { cls: 'primary' })}`
        }),
      hands: w => ({
        set(name, v) {
          const [what, i] = name.split('|'),
            b = l[Number(i)];
          if (what === 'name') b.name = String(v);
          else if (what === 'at') b.afterSlot = Number(v);
          else if (Number(v) > 0) b.min = Number(v);
          w.draw();
        },
        act(name, el) {
          if (name === 'more') l.push({ afterSlot: free()[Math.floor((free().length - 1) / 2)], min: 15 });
          else if (name === 'drop') l.splice(Number(el.dataset.id), 1);
          else if (name === 'ok')
            return w.close(l.map(b => ({ ...b, name: (b.name || '').trim() })).sort((a, b) => a.afterSlot - b.afterSlot));
          w.draw();
        }
      })
    });
  }

  // ---- the classes ----
  const classesHtml = (now: readonly string[], raceclasses: readonly Row[], count: (id: string) => number) =>
    raceclasses.length ? `<div class="ss-sheet">${raceclasses.map(r => { const c = Rec.classOf(r), n = count(c.id); return K.row(c.name, `${(c.rules || []).length ? C.limitText({ classes: [c] }, { classId: c.id }, 'firstRallied').replace(c.name + ' ', 'First rallied: ') : 'Every car'}${n ? ` · ${T.plural(n, 'car')} entered` : ''}`, K.sw('class|' + c.id, now.includes(c.id), c.name)); }).join('')}</div>` : K.empty('layers', 'No classes yet', 'Make them under Rally Setup, Classes. A rally can also run without classes.'); // prettier-ignore

  // ---- the check of one car ----
  function car(o: {
    event: SF.RallyEvent;
    cfg: SF.RallyCfg;
    entry: SF.RallyEntry;
    /** the car of the database, to say what is not filled in */
    car?: Row | null;
  }): Promise<{ items: SF.RallyScrutItem[]; note: string } | null> {
    // prettier-ignore
    const { event, cfg, entry: e } = o,
      list = cfg.control.checklist.filter(x => x.on),
      last = e.scrut[e.scrut.length - 1],
      now: Partial<Record<string, SF.RallyScrutItem>> = {},
      a = { note: '' };
    const items = () => Object.values(now) as SF.RallyScrutItem[],
      kept = (id: string) => last?.items.find(i => i.id === id && i.pass);
    const verdict = (i: SF.RallyCheckItem, value: number) => {
      const r = Ev.scrutinise(event, e.entryId, { items: [{ id: i.id, value }] }, { ...cfg, control: { ...cfg.control, checklist: [i] } }, { wall: 0, by: '' }); // prettier-ignore
      return 'error' in r ? null : r.record.result === 'passed';
    };
    return K.win({
      label: `Scrutineering of car ${e.no}`,
      cls: 'ru-mid',
      draw() {
        const open = list.filter(i => !now[i.id] && !kept(i.id));
        const item = (i: SF.RallyCheckItem) => {
          const x = now[i.id],
            k = !x && kept(i.id),
            v = x?.value ?? (k ? k.value : undefined);
          if (i.kind === 'measure') {
            const pass = v === undefined ? null : x?.pass !== undefined ? x.pass : verdict(i, v);
            return K.row(i.label, `${C.limitText(event, e, i.field)}${k ? ' · measured before' : ''}`, `${K.input('value|' + i.id, v ?? '', i.label, { hold: i.field === 'rearAxleMm' ? 'mm' : '' })}<span class="${pass === null ? 'rq-dim' : pass ? 'ru-okc' : 'rq-red'}">${pass === null ? 'Not measured' : pass ? 'Pass' : 'Fail'}</span>`); // prettier-ignore
          }
          const p = x?.pass ?? (k ? true : undefined);
          const cls = event.classes.find(c => c.id === e.classId),
            limit = C.tickText(cls, i.id),
            known = limit.field && o.car ? Rec.carOf(o.car)[limit.field] : null,
            say = p !== undefined ? '' : known === undefined ? '<span class="ss-desc ru-amb" data-ask>Not filled in on the car: look at it.</span>' : known === false ? `<span class="ss-desc ru-bad" data-says>The Database says: ${esc(Rec.factText(limit.field, known))}.</span>` : ''; // prettier-ignore
          return K.row(i.label, k ? 'Passed before' : limit.text, K.seg('pass|' + i.id, [['yes', 'Pass'], ['no', 'Fail']], p === undefined ? '' : p ? 'yes' : 'no', i.label), { under: say }); // prettier-ignore
        };
        return K.frame({
          eyebrow: `Scrutineering · car ${e.no}`,
          title: e.carName || `Car ${e.no}`,
          under: `<span class="rq-hint">${esc(T.nameOf(e))} · ${esc(event.classes.find(c => c.id === e.classId)?.name || 'No class')}</span>`,
          right: btn('all-pass', 'Everything else passes', { off: !open.some(i => i.kind === 'tick') }),
          body: `<div class="ru-wb" data-scroll><div class="ss-sheet">${list.map(item).join('')}${K.row('Note', 'What was wrong, or what was repaired.', K.input('note', a.note, 'Note', { max: 200 }), { cls: 'ru-wide' })}</div>${e.scrut.length ? `<h4 class="ru-g">Before</h4><ul class="ru-hist">${[...e.scrut].reverse().map(s => `<li><span class="rq-num">${T.hm(s.wall)}</span> <b class="${s.result === 'passed' ? 'ru-okc' : 'rq-red'}">${s.result === 'passed' ? 'Passed' : 'Failed'}</b> ${esc([s.items.filter(i => !i.pass).map(i => cfg.control.checklist.find(x => x.id === i.id)?.label || i.id).join(', '), s.note, s.by].filter(Boolean).join(' · '))}</li>`).join('')}</ul>` : ''}</div>`, // prettier-ignore
          foot: `<span class="rq-hint">${open.length ? `${T.plural(open.length, 'item')} still to check` : 'Everything is checked'}</span>${btn('close', 'Cancel', { cls: '' })}${btn('ok', 'Save the check', { cls: 'primary' })}` // prettier-ignore
        });
      },
      hands: w => ({
        set(name, v) {
          const [what, id] = name.split('|');
          if (what === 'note') return void (a.note = String(v).trim());
          if (what === 'pass') now[id] = { id, pass: v === 'yes' };
          else {
            const n = Number(String(v).trim().replace(',', '.'));
            if (String(v).trim() === '' || !Number.isFinite(n)) delete now[id];
            else now[id] = { id, value: n };
          }
          w.draw();
        },
        act(name) {
          if (name === 'all-pass') {
            for (const i of list) if (i.kind === 'tick' && !now[i.id] && !kept(i.id)) now[i.id] = { id: i.id, pass: true };
            return w.draw();
          }
          if (name !== 'ok') return;
          const r = Ev.scrutinise(event, e.entryId, { items: items(), note: a.note }, cfg, { wall: 0, by: '' });
          if ('error' in r) return w.fail(r.error);
          w.close({ items: items(), note: a.note });
        }
      })
    });
  }

  const api = {
    refsOf,
    entryCheck,
    addRows,
    addedText,
    suggestions,
    offered,
    suggest,
    entry,
    seasonCar,
    entryOf,
    newId,
    stagesHtml,
    stagesAct,
    breaks,
    fileEntries,
    stagePicks,
    classesHtml,
    car
  };
  root.EventForms = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var EventForms: typeof EventFormsLib;
