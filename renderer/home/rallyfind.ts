// What Find (Ctrl K) knows about rallies: the rallies, the rulebooks and the classes as things of their own; what a stage, a driver and a car did in rallies
// (their runs, best times and records) instead of laps; the pages of Hall Control and Results; the things to do. Pure: mainbar.ts reads the lists and
// findindex.ts puts them in the index.
const RallyFindLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const Records: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  type Entry = SF.FindEntry;
  type Rec = Record<string, any>; // a record of the database, read loosely
  interface Lists {
    events: readonly SF.RallyEventRow[];
    records: readonly SF.RallyRecordRow[];
    /** the runs with a time of every driver, car and stage */
    counts: SF.RallyCounts;
    rulebooks: readonly Rec[];
    classes: readonly Rec[];
    /** the records of the rallies: their entries and stages */
    rallies: readonly Rec[];
  }
  const { plural } = T;
  const STATE: Record<string, string> = { setup: 'not started', checkin: 'check-in', running: 'not finished', provisional: 'provisional', final: 'final' }; // prettier-ignore
  const TYPE: Record<string, string> = { lapLoop: 'Lap loop', pointToPoint: 'Point-to-point', crossover: 'Two-lane crossover', longLoop: 'Long loop' }; // prettier-ignore
  const ids = (list: unknown, key: string) => (Array.isArray(list) ? list.map(x => x && (x[key] ?? x.id)).filter(Boolean) : []);
  const join = (l: (string | false | null | undefined)[]) => l.filter(Boolean).join(' · ');

  /** the rallies, the rulebooks and the classes */
  function entries(D: Lists): Entry[] {
    const rec = new Map(D.rallies.map(r => [r.id, r])),
      used = (id: string) => D.rallies.filter(r => (r.rulebook || Records.DEFAULT_ID) === id).length;
    return [
      ...D.events
        .filter(e => e.context === 'event')
        .map((e): Entry => {
          const s = e.summary,
            r = rec.get(e.eventId) || {},
            done = e.state === 'final',
            // (the summary counts who is checked in: before the start that is nobody yet)
            open = ['setup', 'checkin'].includes(e.state) && Array.isArray(r.entries),
            cars = open ? r.entries.filter((x: Rec) => !['dns', 'wd'].includes(x.checkIn)).length : s.cars;
          return {
            kind: 'rally',
            id: e.eventId,
            e: 'events',
            t: e.name,
            w: 'Rally',
            date: e.date,
            sub: join([T.day(e.date, true), STATE[e.state], plural(cars, 'car'), s.leader && `${s.leader.driverName} ${done ? 'won' : 'leads'}`, e.simulated && 'virtual hall']), // prettier-ignore
            words: [e.simulated && 'demo virtual', 'event', r.venue, ...(s.classes || []).map(c => c.driverName), ...(Array.isArray(r.stages) ? r.stages.map((x: Rec) => x.name) : [])], // prettier-ignore
            links: [...ids(r.entries, 'driverId'), ...ids(r.entries, 'carId'), ...ids(r.stages, 'id'), e.championship?.id].filter(Boolean),
            started: s.runsDone > 0,
            facts: [
              [done ? 'Winner' : 'Leader', s.leader?.driverName || '–'],
              ['Total', s.leader ? U.fmtTotal(s.leader.totalUs) : '–', 'p'],
              ['Cars', cars],
              ['Stages', s.stages]
            ],
            kicker: join(['Rally', T.day(e.date, true), STATE[e.state]])
          };
        }),
      ...D.rulebooks.map((r): Entry => ({
        kind: 'book',
        id: r.id,
        e: 'rulebooks',
        t: r.name,
        w: 'Rulebook',
        words: ['rules'],
        sub: join([
          used(r.id) ? `used by ${plural(used(r.id), 'rally', 'rallies')}` : '',
          Records.isDefault(r) ? 'the standard rules' : plural(Records.differences(r).length, 'other rule')
        ]),
        kicker: 'Rulebook'
      })),
      ...D.classes.map((r): Entry => {
        const n = D.records.filter(x => x.classId === r.id).length;
        return { kind: 'class', id: r.id, e: 'raceclasses', t: r.name, w: 'Class', sub: join(['Class', n ? plural(n, 'record') : '']), kicker: 'Class' }; // prettier-ignore
      })
    ];
  }

  const overall = (D: Lists) => D.records.filter(r => r.classId === '');
  /** what a stage, a driver or a car did in rallies: laid over its entry */
  function facts(kind: 'track' | 'driver' | 'car' | 'champ', x: Rec, D: Lists, more = ''): Entry {
    if (kind === 'champ') {
      const c = Records.champOf(x),
        driven = c.rounds.filter(r => r.eventId && D.events.some(e => e.eventId === r.eventId && e.summary.runsDone > 0)),
        final = driven.filter(r => D.events.some(e => e.eventId === r.eventId && e.state === 'final')).length,
        next = c.rounds.find(r => !driven.includes(r));
      return {
        kind,
        sub: join([plural(c.rounds.length, 'round'), plural(c.roster.length, 'driver'), next && `next ${next.name}`]),
        facts: [['Rounds', `${final} of ${c.rounds.length}${final < driven.length ? ` · ${driven.length - final} not final yet` : ''}`], ['Drivers', c.roster.length], ['Next', next?.name || '–'], ['On', next?.date ? T.day(next.date) : '–']], // prettier-ignore
        kicker: 'Championship'
      };
    }
    if (kind === 'track') {
      const s = Records.stageOf(x, 1),
        r = overall(D).filter(y => y.stageId === x.id).sort((a, b) => b.wall - a.wall)[0], // prettier-ignore
        n = D.counts.stages[x.id]?.runs || 0,
        length = s.lengthM ? `${s.lengthM} m` : '';
      return {
        kind,
        sub: join([TYPE[s.type], length, s.surface, r && `record ${T.time(r.us)} ${r.driverName}`]),
        words: [s.surface, TYPE[s.type], 'track'],
        facts: [['Type', TYPE[s.type] || '–'], ['Length', length || '–'], ['Record', r ? T.time(r.us) : '–', 'p'], ['By', r?.driverName || '–']], // prettier-ignore
        kicker: join(['Stage', n ? plural(n, 'run') : 'not driven yet'])
      };
    }
    const key = kind === 'driver' ? 'driverId' : 'carId',
      { runs, last } = (kind === 'driver' ? D.counts.drivers : D.counts.cars)[x.id] || { runs: 0, last: 0 },
      held = overall(D).filter(r => r[key] === x.id),
      nights = D.rallies.filter(r => ids(r.entries, key).includes(x.id)).length;
    return {
      kind,
      sub: join([
        more,
        kind === 'car' && D.classes.find(c => c.id === x.raceClass)?.name,
        runs ? plural(runs, 'stage run') : 'no stage runs yet',
        held.length > 0 && plural(held.length, 'stage record')
      ]),
      facts: [['Rallies', nights], ['Stage runs', runs], ['Stage records', held.length, 'p'], ['Last run', last ? T.day(new Date(last).toLocaleDateString('sv-SE')) : '–']], // prettier-ignore
      kicker: kind === 'driver' ? 'Driver' : 'Slotcar'
    };
  }

  /** the best times under a driver or a car that is chosen in the list (mainbar.ts reads them then) */
  const lines = (kind: 'driver' | 'car', bests: readonly SF.RallyBestRow[]) =>
    bests.slice(0, 6).map(b => `${b.stageName} ${T.time(b.us)} · ${kind === 'driver' ? b.carName : b.driverName}`);

  // ---- a car, a stage run or a time: what is typed in one of these ways is looked up in the results ----
  interface Asked {
    no?: number;
    stage?: number;
    fromUs?: number;
    toUs?: number;
    /** a driver, with a stage: "s4 pieter" */
    who?: string;
  }
  /** "car 12", "#12", "stage 4 car 3", "41.86", "1:02.3 stage 2", "s4 pieter"; null: something else. A stage alone is a page of its own, no question */
  function ask(text: string): Asked | null {
    const o: Asked = {},
      take = (re: RegExp, f: (m: RegExpExecArray) => void) => {
        const m = re.exec(rest);
        if (!m) return;
        f(m);
        rest = rest.replace(m[0], ' ');
      };
    let rest = ` ${String(text).toLowerCase().trim()} `;
    take(/ (?:(\d{1,2}):)?(\d{1,3})[.,](\d{1,3})(?: ?s(?:ec)?)?(?= )/, m => {
      const unit = 10 ** (6 - m[3].length);
      o.fromUs = Number(m[1] || 0) * 60e6 + Number(m[2]) * 1e6 + Number(m[3]) * unit;
      o.toUs = o.fromUs + unit;
    });
    take(/ (?:stage|ss?) ?(\d{1,2})(?= )/, m => (o.stage = Number(m[1])));
    take(/ (?:(?:car|no|number)\.? ?#?|#)(\d{1,4})(?= )/, m => (o.no = Number(m[1])));
    const left = rest
      .replace(/ (?:on|in|of|at)(?= )/g, ' ')
      .trim()
      .replace(/ +/g, ' ');
    // (a name counts with a stage only: a name alone finds the driver)
    if (left && o.stage !== undefined && o.no === undefined && o.fromUs === undefined && /^\p{L}[\p{L}\d' .-]+$/u.test(left)) o.who = left;
    return (left && !o.who) || (o.no === undefined && o.fromUs === undefined && !o.who) ? null : o;
  }
  /** the drivers a name of ask() can be: every word starts a part of the name. The ones of the newest rallies first, three at most */
  function who(name: string, rallies: readonly Rec[]): string[] {
    const flat = (s: unknown) =>
        String(s ?? '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/\p{M}/gu, ''),
      words = flat(name).split(' '),
      out = new Set<string>();
    for (const r of [...rallies].sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))))
      for (const e of Array.isArray(r.entries) ? r.entries : [])
        if (
          e?.driverId &&
          words.every(w =>
            flat(e.driverName)
              .split(/[\s-]+/)
              .some(x => x.startsWith(w))
          )
        )
          out.add(e.driverId);
    return [...out].slice(0, 3);
  }
  const END: Partial<Record<SF.RallyAttemptEnd, string>> = { maxTime: 'max time', dnf: 'DNF', jump: 'jump start', restarted: 'restarted', void: 'voided', aborted: 'stopped' }; // prettier-ignore
  /** which run of the car on that stage counts, when it is not simply the one it drove: "run 2 of 2 counts, run 1 43.06 voided" */
  function which(r: SF.RallyRunRow): string {
    const all = r.tries || [],
      n = all.findIndex(t => t.counts) + 1,
      others = all.map((t, i) => (t.counts ? '' : `run ${i + 1} ${join([t.us === null ? '' : T.time(t.us), END[t.end] || '']).replace(' · ', ' ')}`.trim())).filter(Boolean); // prettier-ignore
    if (!others.length) return '';
    return [n ? `run ${n} of ${all.length} counts` : r.status ? 'the time that was typed counts' : 'no run counts yet', ...others].join(
      ', '
    );
  }
  /** what was found: the car with that number in every rally (without a stage or a time), and the runs, the newest first */
  function found(
    o: Asked,
    D: Pick<Lists, 'rallies' | 'events'>,
    runs: readonly SF.RallyRunRow[],
    totals: readonly SF.RallyTotalRow[] = []
  ): Entry[] {
    const only = o.stage === undefined && o.fromUs === undefined,
      day = new Map(D.events.map(e => [e.eventId, e]));
    const cars = !only
      ? []
      : D.rallies
          .filter(r => day.has(r.id) && Array.isArray(r.entries))
          .sort((a, b) => String(day.get(b.id)!.date).localeCompare(String(day.get(a.id)!.date)))
          .flatMap(r => {
            const x = r.entries.find((e: Rec) => e.no === o.no),
              e = day.get(r.id)!;
            return x ? [{ kind: 'run', id: `${r.id}|${x.entryId}`, eventId: r.id, started: e.summary.runsDone > 0, t: `Car ${x.no} · ${x.driverName || 'no driver'}`, w: 'Car in a rally', sub: join([x.carName, x.className, e.name, T.day(e.date, true)]), kicker: join(['Car in a rally', T.day(e.date, true)]) }] : []; // prettier-ignore
          })
          .slice(0, 5);
    return [
      ...cars,
      ...totals.map((r): Entry => {
        const e = day.get(r.eventId),
          part = e && r.stages < e.summary.stages ? `after ${r.stages} of ${plural(e.summary.stages, 'stage')}` : '';
        return {
          kind: 'run',
          id: `${r.eventId}|${r.entryId}`,
          eventId: r.eventId,
          started: true,
          t: `Car ${r.no ?? '–'} · Total · ${U.fmtTotal(r.us)}`,
          w: 'Rally total',
          sub: join([part, r.driverName, r.carName, r.eventName]),
          facts: [['Total', U.fmtTotal(r.us), 'p'], ['Stages', r.stages], ['Driver', r.driverName], ['Class', r.className || '–']], // prettier-ignore
          kicker: join(['Rally total', e && T.day(e.date, true)])
        };
      }),
      ...runs.map((r): Entry => {
        const said = which(r),
          time = !r.status && r.tries?.length ? 'no time' : r.shownUs === null ? '–' : T.time(r.shownUs);
        return {
          kind: 'run',
          id: `${r.eventId}|${r.runId}`,
          eventId: r.eventId,
          stage: r.stage,
          started: true,
          t: `Car ${r.no ?? '–'} · Stage ${r.stage} · ${time}`,
          w: 'Stage run',
          sub: join([said, r.driverName, r.carName, r.stageName, r.eventName]),
          lines: said ? [said] : undefined,
          facts: [['Time', time, 'p'], ['Stage', r.stageName], ['Driver', r.driverName], ['Class', r.className || '–']], // prettier-ignore
          kicker: join(['Stage run', r.wall ? T.day(new Date(r.wall).toLocaleDateString('sv-SE'), true) : ''])
        };
      })
    ];
  }

  /** the pages of Hall Control (open: a rally is on) and of Results */
  function pages(open: boolean, runs: boolean, results: readonly (readonly string[])[]): Entry[] {
    const hall = (id: string, t: string, icon: string, ...words: string[]): Entry => ({ kind: 'page', id: 'hall:' + id, t, w: 'Hall Control', icon, words: ['rally', ...words] }); // prettier-ignore
    return [
      ...(open
        ? [
            hall('stages', 'Hall Control', 'flag', 'stages', 'desks', 'marshal'),
            ...(runs ? [hall('review', 'Run review', 'check', 'corrections', 'accept', 'penalty')] : []),
            hall('audit', 'Audit trail', 'note', 'corrections', 'log', 'undo'),
            hall('rotation', 'Group rotation', 'refresh', 'slots', 'board', 'groups')
          ]
        : []),
      { kind: 'page', id: 'results:rallies', t: 'All rallies', w: 'Results', icon: 'flag', words: ['history', 'events', 'results'] },
      ...results.map(([id, t, icon]): Entry => ({ kind: 'page', id: 'results:' + id, t, w: 'Results', icon, words: ['rally', 'results'] }))
    ];
  }
  /** the things to do. button: what the red button of Home says now */
  const actions = (o: { button: string; name: string }) => [
    { id: 'start', t: o.button, w: 'Home', icon: 'play', sub: o.name, words: ['start the rally', 'start', 'hall control', 'resume'] },
    { id: 'sensors', t: 'Sensor test', w: 'Timing', icon: 'check', sub: 'every input of every stage', words: ['test the sensors', 'beam'] },
    { id: 'newrally', t: 'New rally', w: 'Home', icon: 'plus', words: ['add a rally', 'event', 'plan'] },
    { id: 'demo', t: 'Demo rally', w: 'Home', icon: 'flag', sub: 'on the virtual hall, no hardware', words: ['virtual', 'try', 'start'] },
    { id: 'practice', t: 'Practice run', w: 'Home', icon: 'timing', words: ['training', 'warm-up', 'practise', 'ghost', 'solo'] }
  ];

  const api = { entries, facts, lines, ask, who, found, pages, actions };
  root.RallyFind = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyFind: typeof RallyFindLib;
