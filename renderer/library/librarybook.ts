// The book of the club (SlotForge Rally, Database): what every stage, car, driver and class did in the rallies that are stored. Every result, place, gap and
// win comes from the engine (RallyStandings on each rally), every record and personal best from the storage; here they are only counted and looked up.
//
// - Simulated rallies and simulated runs are left out, and so is practice (the storage keeps those apart).
// - Runs count as soon as they are accepted. Wins, places and gaps count when the result of the rally is final: until then somebody can still be faster.
const LibraryBookLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const St: typeof RallyStandingsLib = node ? require!('../rally/standings.js') : root.RallyStandings;
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Rules: typeof RallyRulebookLib = node ? require!('../rally/rulebook.js') : root.RallyRulebook;
  const Ch: typeof RallyChampLib = node ? require!('../rally/championship.js') : root.RallyChamp;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const DAY = 86400000;
  type Any = any; // any: a record of the database, read by its fields

  // ---- one rally, worked out by the engine ----
  function digest(row: Pick<SF.RallyEventRow, 'eventId' | 'name' | 'date' | 'state'>, input: SF.RallyStandingsInput) {
    const event = input.event,
      cfg = Rules.resolve(input.rulebook, event.overrides).cfg,
      results = St.results(event, input.runs, cfg),
      final = event.state === 'final',
      m = St.matrix(event, results, cfg),
      { dp, display, longTimes } = cfg.timing,
      timing = { dp, display, longTimes }, // (one for all entries of this rally: how its rulebook writes a total)
      runs: SF.LibraryRun[] = [];
    for (const s of event.stages) {
      const variant = Rec.variantOf(S.cfgFor(s, input.rulebook, event.overrides));
      for (const r of St.stageResults(event, results, cfg, s.stage)) {
        if (!['ok', 'MT', 'DNF'].includes(r.status) || r.result.sim || r.result.made) continue;
        const e = event.entries.find(x => x.entryId === r.entryId)!,
          cell = m.rows.find(x => x.entryId === r.entryId)?.cells.find(x => x.stage === s.stage);
        runs.push({
          eventId: row.eventId,
          final,
          runId: r.result.runId,
          entryId: r.entryId,
          no: e.no,
          stageId: s.id,
          variant,
          lapM: Rec.lapOf(s) || null,
          driverId: e.driverId,
          carId: e.carId,
          classId: e.classId,
          status: r.status,
          us: r.status === 'ok' ? r.measuredUs : null,
          ...(St.canBest(r, cfg) ? {} : { noBest: true as const }),
          gapUs: r.status === 'ok' && r.us !== null ? (r.gapUs ?? (r.pos === 1 ? 0 : null)) : null,
          win: final && !!cell?.stageWin,
          classWin: final && !!cell?.classStageWin,
          deslots: (r.result.notes || []).filter(n => n.kind === 'deslot').length,
          wall: r.result.wall ?? null
        });
      }
    }
    const entries = m.rows.flatMap((r): SF.LibraryEntry[] => {
      const e = event.entries.find(x => x.entryId === r.entryId)!,
        mine = runs.filter(x => x.entryId === r.entryId);
      if (!mine.length) return [];
      return [
        {
          eventId: row.eventId,
          eventName: event.name || row.name,
          date: event.date || row.date,
          final,
          entryId: r.entryId,
          no: r.no,
          driverId: e.driverId,
          driverName: e.driverName || '',
          carId: e.carId,
          carName: e.carName || '',
          classId: e.classId,
          className: event.classes.find(c => c.id === e.classId)?.name || '',
          pos: r.pos,
          label: r.label,
          classPos: r.classPos,
          totalUs: r.totalUs,
          timing,
          gapUs: r.gapUs,
          runs: mine.length,
          stageWins: mine.filter(x => x.win).length,
          maxTimes: mine.filter(x => x.status === 'MT').length
        }
      ];
    });
    return { event, cfg, results, final, runs, entries };
  }
  type Digest = ReturnType<typeof digest>;

  // ---- the book ----
  interface Source {
    digests: readonly Digest[];
    /** with their history, newest first */
    records: readonly SF.RallyRecordRow[];
    /** the personal bests; a book from the storage has none of them: it reads the ones a page asks for (want) */
    bests?: readonly SF.RallyBestRow[];
    practice?: readonly SF.RallyBestRow[];
    ask?: (f: Whose) => Promise<readonly SF.RallyBestRow[]>;
    /** the event records of the database, to know which one is tonight's */
    events?: readonly Any[];
    /** rallies with imaginary cars that were planned as real ones: they count for nothing, and can still be found */
    unreal?: readonly SF.RallyEventRow[];
    /** the stages of the database, for the length each has now */
    tracks?: readonly Any[];
    now?: number;
    /** the rally that is open in Hall Control */
    open?: string | null;
    /** and the one that was picked on Home */
    picked?: string | null;
    /** why there are no results at all (the old JSON database) */
    message?: string;
  }
  /** whose bests: of a driver, a car, a stage, or of everybody; of rallies, or of practice; top: only the fastest per stage, of all and of each class */
  type Whose = { driverId?: string; carId?: string; stageId?: string; practice?: boolean; top?: boolean };
  type By = 'driverId' | 'carId' | 'classId' | 'stageId';
  // (as the storage has it: records and personal bests are kept per length)
  const sameLength = (a: number | null, b: number | null) => a === b || (a !== null && b !== null && Math.abs(a - b) < 0.0015);
  const dayOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const mean = (l: readonly number[]) => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null);
  function make(src: Source) {
    const now = src.now ?? Date.now(),
      digests = src.digests,
      runs = digests.flatMap(d => d.runs),
      entries = digests.flatMap(d => d.entries),
      current = src.records.filter(r => r.current),
      ofClass = current.filter(r => r.classId !== '');
    const index = (key: By) => {
      const m = new Map<string, SF.LibraryRun[]>();
      for (const r of runs) {
        const l = m.get(r[key]);
        if (l) l.push(r);
        else m.set(r[key], [r]);
      }
      return m;
    };
    const maps: Partial<Record<By, ReturnType<typeof index>>> = {};
    const runsOf = (key: By, id: string) => (maps[key] ??= index(key)).get(id) || [];
    const runKey = (r: { eventId: string; runId: string; stageId: string }) => r.eventId + '|' + r.runId + '|' + r.stageId,
      overall = new Set(current.filter(r => r.classId === '').map(runKey)),
      sameRun = (r: SF.RallyRecordRow) => overall.has(runKey(r));
    // (a list of 300 cars asks this for each of them)
    const entered: Partial<Record<'driverId' | 'carId' | 'classId', Map<string, SF.LibraryEntry[]>>> = {};
    function entriesBy(key: 'driverId' | 'carId' | 'classId', id: string): SF.LibraryEntry[] {
      const m = (entered[key] ??= new Map());
      if (!m.size) for (const e of entries) (m.get(e[key]) || (m.set(e[key], []), m.get(e[key])!)).push(e);
      return m.get(id) || [];
    }

    const kept = new Map<string, SF.LibraryFigures>();
    // (of one, or of several together: the drivers of a team)
    function figures(key: 'driverId' | 'carId' | 'classId', id: string | readonly string[]): SF.LibraryFigures {
      const ids = new Set(typeof id === 'string' ? [id] : id),
        name = key + [...ids].join('|'),
        had = kept.get(name);
      if (had) return had;
      const mine = [...ids].flatMap(x => runsOf(key, x)),
        at = [...ids].flatMap(x => entriesBy(key, x)),
        // (a rally counts once, also for a driver with two cars in it)
        rallies = (f: (e: SF.LibraryEntry) => boolean) => new Set(at.filter(f).map(e => e.eventId)).size,
        held = ofClass.filter(r => ids.has(r[key])),
        walls = mine.map(r => r.wall).filter((w): w is number => w !== null);
      const out: SF.LibraryFigures = {
        runs: mine.length,
        maxTimes: mine.filter(r => r.status === 'MT').length,
        deslots: mine.reduce((n, r) => n + r.deslots, 0),
        stageWins: mine.filter(r => r.win).length,
        classStageWins: mine.filter(r => r.classWin).length,
        events: rallies(() => true),
        finals: rallies(e => e.final),
        wins: rallies(e => e.final && e.pos === 1),
        classWins: rallies(e => e.final && e.classPos === 1),
        gapUs: mean(mine.filter(r => r.final && r.gapUs !== null).map(r => r.gapUs!)),
        held: held.length,
        heldOverall: held.filter(sameRun).length,
        firstWall: walls.length ? Math.min(...walls) : 0,
        lastWall: walls.length ? Math.max(...walls) : 0
      };
      kept.set(name, out);
      return out;
    }

    // ---- the length of a stage: times of two lengths are never in one figure ----
    const lengthOf = new Map<string, number | null>();
    /** metres of one lap of a stage now; a stage that is gone, or has no length: of its last run. null: nobody knows */
    function lapNow(stageId: string): number | null {
      if (!lengthOf.has(stageId)) {
        const rec = src.tracks?.find(t => t.id === stageId),
          last = runsOf('stageId', stageId).reduce<SF.LibraryRun | null>((a, r) => (r.lapM !== null && (!a || (r.wall ?? 0) >= (a.wall ?? 0)) ? r : a), null); // prettier-ignore
        lengthOf.set(stageId, (rec && Rec.lapOf(Rec.stageOf(rec))) || last?.lapM || null);
      }
      return lengthOf.get(stageId)!;
    }
    // a run nobody wrote the length of counts with the stage as it is now
    function onLength(r: { stageId: string; lapM: number | null }, lapM?: number): boolean {
      const now = lapNow(r.stageId);
      return lapM === undefined || sameLength(lapM, now) ? r.lapM === null || now === null || sameLength(r.lapM, now) : sameLength(r.lapM, lapM); // prettier-ignore
    }
    /** the lengths a stage was driven on that way, the one of now first, then the last one driven */
    function lengths(stageId: string, variant = ''): number[] {
      const out: number[] = [],
        now = lapNow(stageId),
        mine = runsOf('stageId', stageId).filter(r => !variant || r.variant === variant);
      if (now !== null) out.push(now);
      for (const r of [...mine].sort((a, b) => (b.wall ?? 0) - (a.wall ?? 0)))
        if (r.lapM !== null && !out.some(m => sameLength(m, r.lapM))) out.push(r.lapM);
      return out;
    }

    // ---- stages and records ----
    /** the record on the length of now, or on another length the stage had */
    function record(stageId: string, variant: string, classId = '', lapM?: number): SF.RallyRecordRow | null {
      const mine = (r: SF.RallyRecordRow) => r.stageId === stageId && r.variant === variant && r.classId === classId;
      if (lapM === undefined || sameLength(lapM, lapNow(stageId))) return current.find(mine) || null;
      return src.records.filter(r => mine(r) && sameLength(r.lapM, lapM)).sort((a, b) => a.us - b.us)[0] || null;
    }
    /** the records of a stage on one length, a class each */
    const recordsOf = (stageId: string, variant: string, lapM?: number) =>
      [...new Set(src.records.filter(r => r.stageId === stageId && r.variant === variant).map(r => r.classId))].flatMap(c => record(stageId, variant, c, lapM) || []); // prettier-ignore
    function history(stageId: string, variant: string, classId = ''): SF.LibraryRecord[] {
      const list = src.records.filter(r => r.stageId === stageId && r.variant === variant && r.classId === classId);
      return list.map((r, i) => ({
        ...r,
        days: Math.max(0, Math.floor(((i ? list[i - 1].wall : now) - r.wall) / DAY)),
        byUs: r.previousUs === null ? null : r.previousUs - r.us
      }));
    }
    // every way a stage was driven that has a record: the way it is now first
    const variants = (stageId: string, first = '') =>
      [...new Set([first, ...src.records.filter(r => r.stageId === stageId).map(r => r.variant)])].filter(Boolean);
    /** the times of a stage driven one way, on the length it has now or on another one it had; without a way: everything ever driven on it, to count */
    function stageStats(stageId: string, variant?: string, lapM?: number): SF.LibraryStageStats {
      const all = runsOf('stageId', stageId).filter(r => !variant || r.variant === variant),
        mine = variant ? all.filter(r => onLength(r, lapM)) : all,
        times = mine.flatMap(r => (r.us === null ? [] : [r.us])).sort((a, b) => a - b),
        avg = mean(times),
        mid = times.length >> 1;
      return {
        variant: variant || '',
        lapM: lapM ?? lapNow(stageId),
        runs: mine.length,
        left: all.length - mine.length,
        unknown: mine.filter(r => r.lapM === null).length,
        timed: times.length,
        maxTimes: mine.filter(r => r.status === 'MT').length,
        events: new Set(mine.map(r => r.eventId)).size,
        bestUs: mine.reduce<number | null>((b, r) => (r.us === null || r.noBest || (b !== null && b <= r.us) ? b : r.us), null),
        avgUs: avg,
        medianUs: !times.length ? null : times.length % 2 ? times[mid] : Math.round((times[mid - 1] + times[mid]) / 2),
        slowestUs: times[times.length - 1] ?? null,
        spreadUs: avg === null ? null : Math.round(Math.sqrt(times.reduce((a, t) => a + (t - avg) ** 2, 0) / times.length)),
        times
      };
    }
    /** the fastest of a rally on a stage, in a class ('': of all) */
    const bestOf = (eventId: string, stageId: string, classId = '') =>
      runs
        .filter(r => r.eventId === eventId && r.stageId === stageId && r.us !== null && !r.noBest && (!classId || r.classId === classId))
        .sort((a, b) => a.us! - b.us!)[0] || null;
    // (there are thousands of them in a big club, and a page shows those of one car, one driver or one stage)
    const had: { f: Whose; rows: readonly SF.RallyBestRow[] }[] = src.ask
      ? []
      : [{ f: {}, rows: src.bests || [] }, { f: { practice: true }, rows: src.practice || [] }]; // prettier-ignore
    const covers = (g: Whose, f: Whose) => !g.practice === !f.practice && (!g.top || !!f.top) && (['driverId', 'carId', 'stageId'] as const).every(k => !g[k] || g[k] === f[k]); // prettier-ignore
    function rowsOf(f: Whose): readonly SF.RallyBestRow[] {
      const h = had.find(x => covers(x.f, f));
      if (!h) throw Error('These bests were not read yet: ' + JSON.stringify(f));
      return h.rows;
    }
    /** reads the bests a page is going to show: bests() answers from these */
    async function want(f: Whose): Promise<void> {
      if (had.some(x => covers(x.f, f))) return;
      let rows: readonly SF.RallyBestRow[] = [];
      try {
        rows = await src.ask!(f);
      } catch (e: unknown) {
        out.message = String((e as Error)?.message || e);
      }
      had.push({ f, rows });
    }
    /** the name of a stage that is gone, as its results have it */
    const oldName = (stageId: string): string =>
      src.records.find(r => r.stageId === stageId)?.stageName || had.flatMap(x => x.rows.find(r => r.stageId === stageId) || [])[0]?.stageName || ''; // prettier-ignore
    /** personal bests on the stages as they are now, or on another length of a stage, fastest first: of a driver, a car, a stage */
    const bests = (f: Whose & { lapM?: number }) =>
      rowsOf(f)
        .filter(
          b =>
            (f.lapM === undefined || sameLength(f.lapM, lapNow(b.stageId)) ? b.now !== false : sameLength(b.lapM, f.lapM)) &&
            (!f.driverId || b.driverId === f.driverId) &&
            (!f.carId || b.carId === f.carId) &&
            (!f.stageId || b.stageId === f.stageId)
        ) // prettier-ignore
        .sort((a, b) => a.us - b.us);
    const entriesOf = (key: 'driverId' | 'carId', id: string) =>
      [...entriesBy(key, id)].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.no - b.no));

    /** what a driver or a car did on each stage it drove, per way of driving, on the length the stage has now (its bests are read first: want) */
    function perStage(key: 'driverId' | 'carId', id: string): SF.LibraryPerStage[] {
      const m = new Map<string, SF.LibraryRun[]>();
      for (const r of runsOf(key, id)) m.set(r.stageId + '|' + r.variant, [...(m.get(r.stageId + '|' + r.variant) || []), r]);
      return [...m.values()].map(all => {
        const l = all.filter(r => onLength(r));
        return {
          stageId: all[0].stageId,
          variant: all[0].variant,
          lapM: lapNow(all[0].stageId),
          bestUs: bests({ [key]: id, stageId: all[0].stageId }).find(b => b.variant === all[0].variant)?.us ?? null,
          runs: l.length,
          left: all.length - l.length,
          maxTimes: l.filter(r => r.status === 'MT').length,
          stageWins: l.filter(r => r.win).length,
          avgUs: mean(l.flatMap(r => (r.us === null ? [] : [r.us]))),
          gapUs: mean(l.filter(r => r.final && r.gapUs !== null).map(r => r.gapUs!))
        };
      });
    }

    // ---- tonight ----
    const iso = dayOf(new Date(now)),
      // (from the storage there is one record here, the one that read() has chosen)
      tn = Rec.tonight((src.events || []).filter(e => !e.simulated && Array.isArray(e.stages)).map(e => ({ eventId: String(e.id), name: String(e.name || ''), date: String(e.date), state: e.state, startAt: e.startWall, record: e })), iso, src.open, src.picked)?.record; // prettier-ignore
    const tonight: SF.LibraryTonight | null = tn
      ? {
          eventId: String(tn.id),
          name: String(tn.name || ''),
          stages: tn.stages.map((s: Any, i: number) => ({ id: s.id, stage: s.stage || i + 1, colour: s.colour }))
        }
      : null;

    // ---- a championship: the rounds that were driven here, and the points that were given ----
    function championship(rec: Any, rulebooks: readonly Any[] = [], teams: readonly Any[] = []) {
      const champ = Rec.champOf(rec, teams),
        cfg = Rules.resolve(Rec.rulebookOf(rulebooks.find(r => r.id === champ.rulebookId))).cfg,
        given = Rec.givenRounds(rec),
        rounds = champ.rounds.flatMap((r): SF.RallyRound[] => {
          const has = given.find(g => g.n === r.n);
          if (has) return [has];
          const d = digests.find(x => x.event.id === r.eventId);
          return d ? [Ch.round({ ...d.event, championship: { id: champ.id, round: r.n } }, d.results, Ch.roundCfg(d.cfg, cfg), champ)] : [];
        });
      // (points per class: a table for every class of its rulebook, and for the ones the rallies had)
      const classIds = [
        ...new Set([...cfg.entries.classes.map(c => c.id), ...rounds.flatMap(r => r.scores.flatMap(s => s.classId || []))])
      ];
      return { champ, cfg, rounds, tables: Ch.tables(champ, rounds, cfg, classIds) };
    }

    const out = { now, message: src.message || '', unreal: src.unreal || [], digests, runs, entries, records: src.records, tracks: src.tracks || [], current, figures, record, recordsOf, history, lapNow, lengths, variants, stageStats, bestOf, want, bests, oldName, entriesOf, perStage, tonight, championship }; // prettier-ignore
    return out;
  }

  // ---- from the storage: a rally is worked out again only when it changed ----
  // (updatedAt: a run that is saved or corrected leaves the revision of the event as it is)
  const known = new Map<string, { revision: number; updatedAt: number; state: string; digest: Digest }>();
  type Api = Pick<SF.RallyApi, 'rallyEvents' | 'rallyStandingsInput' | 'rallyRecords' | 'rallyBests'> & {
    list(e: string): Promise<Any[]>;
    getRecord?(e: string, id: string): Promise<Any>;
  };
  // The records of the rallies are big (every entry, stage and rule), and a club has many: read are only the few that say something their row does not, and
  // each of them again only when it was saved.
  const planned = new Map<string, { revision: number; record: Any }>();
  async function recordOf(from: Api, row: SF.RallyEventRow): Promise<Any> {
    const had = planned.get(row.eventId);
    if (had?.revision === row.revision) return had.record;
    const record = from.getRecord
      ? await from.getRecord('events', row.eventId)
      : (await from.list('events')).find(e => e.id === row.eventId);
    planned.set(row.eventId, { revision: row.revision, record });
    return record;
  }
  let busy: Promise<ReturnType<typeof make>> | null = null;
  async function read(from: Api, now?: number, open?: string | null, picked?: string | null) {
    const tracks = await from.list('tracks').catch((): Any[] => []);
    try {
      const [rows, records] = await Promise.all([from.rallyEvents({ context: 'event' }), from.rallyRecords({ history: true })]),
        real = rows.filter(r => !r.simulated),
        unreal: SF.RallyEventRow[] = [],
        events: Any[] = [],
        digests: Digest[] = [];
      for (const row of real) {
        let k = known.get(row.eventId);
        if (!k || k.revision !== row.revision || k.updatedAt !== row.updatedAt || k.state !== row.state) {
          const input = await from.rallyStandingsInput(row.eventId);
          if (!input) continue;
          known.set(row.eventId, (k = { revision: row.revision, updatedAt: row.updatedAt, state: row.state, digest: digest(row, input) }));
        }
        digests.push(k.digest);
      }
      for (const id of [...known.keys()]) if (!real.some(r => r.eventId === id)) known.delete(id);
      for (const id of [...planned.keys()]) if (!rows.some(r => r.eventId === id)) planned.delete(id);
      // (a rally with imaginary cars that was planned as a real one; the demo rally is made for the virtual hall: that one is not of the club)
      const ofClub = async (r: SF.RallyEventRow) => {
        const e = await recordOf(from, r);
        return e && !e.simulated ? e : null;
      };
      for (const r of rows) if (r.simulated && (await ofClub(r))) unreal.push(r);
      // (tonight's rally; when that is the demo rally, the next one)
      const day = dayOf(new Date(now ?? Date.now()));
      for (let left = rows, r = Rec.tonight(left, day, open, picked); r; r = Rec.tonight(left, day, open, picked)) {
        const id = r.eventId,
          e = await ofClub(r);
        if (e) {
          events.push(e);
          break;
        }
        left = left.filter(x => x.eventId !== id);
      }
      const ask = ({ practice, ...f }: Whose) =>
        from.rallyBests({ context: practice ? 'practice' : 'event', ...(practice ? { kept: true } : {}), ...f });
      return make({ digests, records, ask, events, unreal, tracks, now, open, picked });
    } catch (e: unknown) {
      const events = await from.list('events').catch((): Any[] => []);
      return make({ digests: [], records: [], bests: [], events, tracks, now, open, picked, message: String((e as Error)?.message || e) });
    }
  }
  const openNow = () => (typeof HallControl !== 'undefined' ? HallControl.session()?.hall.event().id : null) ?? null;
  const pickedNow = () => (typeof HomePage !== 'undefined' ? HomePage.picked() : null);
  /** the book as it is now; `from` is window.api */
  function load(from: Api = root.api, now?: number, open: string | null = openNow(), picked: string | null = pickedNow()) {
    return (busy ??= read(from, now, open, picked).finally(() => (busy = null)));
  }

  const api = { digest, make, load, forget: () => (known.clear(), planned.clear()) };
  root.LibraryBook = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryBook: typeof LibraryBookLib;
