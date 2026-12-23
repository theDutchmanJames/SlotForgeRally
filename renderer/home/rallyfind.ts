// What Find (Ctrl K) knows about rallies: the rallies, the rulebooks and the classes as things of their own; what a stage, a driver and a car did in rallies
// (their runs, best times and records) instead of laps; the pages of Hall Control and Results; the things to do. Pure: mainbar.ts reads the lists and
// findindex.ts puts them in the index.
const RallyFindLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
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
              ['Total', s.leader ? T.time(s.leader.totalUs) : '–', 'p'],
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
        next = c.rounds.find(r => !driven.includes(r));
      return {
        kind,
        sub: join([plural(c.rounds.length, 'round'), plural(c.roster.length, 'driver'), next && `next ${next.name}`]),
        facts: [['Rounds', `${driven.length} of ${c.rounds.length}`], ['Drivers', c.roster.length], ['Next', next?.name || '–'], ['On', next?.date ? T.day(next.date) : '–']], // prettier-ignore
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

  const api = { entries, facts, lines, pages, actions };
  root.RallyFind = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyFind: typeof RallyFindLib;
