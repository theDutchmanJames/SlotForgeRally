// What the racer's pages read and write (SlotForge Rally): who drives on this computer, the stages as they are timed now, the cars, the club records, the
// personal bests and the run history, from the storage of the app; and the changes on a run (its note, its setup, a bad run) and on a car's setups.
const PracticeBookLib = (function (root: any) {
  // any: the page's window, which the module hangs its global on
  const F = PracticeFacts;
  const Rec = RallyRecords;
  type R = Record<string, any>; // any: a record of the database, read by its fields
  type Row = SF.PracticeRow;
  interface Lists {
    stages: SF.PracticeStage[];
    drivers: R[];
    cars: R[];
    classes: R[];
    rulebooks: R[];
    records: SF.RallyRecordRow[];
    /** the best times of the one who drives here (bestsOf) */
    bests: SF.RallyBestRow[];
    /** '' or what to do when rally results cannot be kept here */
    message: string;
  }
  const settings = (): SF.Settings => state.settings || {};
  const saveKey = () => crypto.randomUUID();
  // (a save answers { ok } and never throws; here a refusal becomes the sentence of the page)
  async function sent<T>(p: Promise<SF.RallySaved<T>>): Promise<T> {
    const r = await p;
    if (!r.ok) throw new Error(r.error);
    return r as T;
  }

  /** the stages of the database, each as what times it now makes it (a lap counter: a flying start) */
  function stagesOf(tracks: readonly R[]): SF.PracticeStage[] {
    return tracks.filter(t => !t.retired).map((t, i) => F.stageOf(t, i + 1, null, s => StageSources.forHall(s, settings())));
  }
  async function load(): Promise<Lists> {
    const can = await api.rallyStatus().catch((e: Error) => ({ available: false, message: e.message })),
      ask = <V>(f: () => Promise<V>, other: V) => (can.available ? f() : Promise.resolve(other));
    const [tracks, drivers, cars, classes, rulebooks, records] = await Promise.all([
      api.list('tracks'),
      api.list('drivers'),
      api.list('slotcars'),
      api.list('raceclasses'),
      api.list('rulebooks' as SF.Entity),
      ask(() => api.rallyRecords({}), [] as SF.RallyRecordRow[])
    ]);
    const people = (drivers as R[]).filter(d => d.driverType !== 'virtual' && !d.retired),
      bests = await ask(() => bestsOf(driverOf({ drivers: people })), [] as SF.RallyBestRow[]);
    return { stages: stagesOf(tracks as R[]), drivers: people, cars: (cars as R[]).filter(c => !c.retired), classes: classes as R[], rulebooks: (rulebooks as R[]).filter(b => !Rec.isDefault(b)), records, bests, message: can.available ? '' : can.message || 'Practice needs the standard database.' }; // prettier-ignore
  }

  // ---- racing as: one driver per computer ----
  const me = (l: Pick<Lists, 'drivers'>): R | null => l.drivers.find(d => d.id === settings().racingAs) || null;
  /** the driver of the pages: who races on this computer, else the first one */
  const driverOf = (l: Pick<Lists, 'drivers'>): R | null => me(l) || l.drivers[0] || null;
  /** the best times of one driver, in every car on every stage: the pages show nobody else's */
  const bestsOf = async (d: R | null): Promise<SF.RallyBestRow[]> => (d ? api.rallyBests({ driverId: d.id }) : []);
  async function raceAs(driverId: string): Promise<void> {
    state.settings = await api.setSettings({ racingAs: driverId });
  }
  /** the cars of a driver: the ones he put in his garage, the ones he drives in the setup guide, and the ones he has run */
  function carsOf(l: Pick<Lists, 'cars' | 'bests'>, driverId: string): R[] {
    const s = settings(),
      own = new Set<string>(s.myCars?.[driverId] || []),
      out = new Set<string>(s.notMyCars?.[driverId] || []);
    for (const id of Object.values((s.driverCars?.[driverId] as Record<string, string>) || {})) own.add(id);
    for (const b of l.bests) if (b.driverId === driverId) own.add(b.carId);
    return l.cars.filter(c => own.has(c.id) && !out.has(c.id));
  }
  async function putInGarage(driverId: string, carId: string, mine: boolean): Promise<void> {
    const s = settings(),
      change = (key: 'myCars' | 'notMyCars', on: boolean) => {
        const l = ((s[key]?.[driverId] as string[]) || []).filter(x => x !== carId);
        return { ...(s[key] || {}), [driverId]: on ? [...l, carId] : l };
      };
    state.settings = await api.setSettings({ myCars: change('myCars', mine), notMyCars: change('notMyCars', !mine) });
  }
  const classOf = (l: Pick<Lists, 'classes'>, car: R | null | undefined) => l.classes.find(c => c.id === car?.raceClass) || null;
  const carName = (car: R | null | undefined) => (car ? Rec.carName(car) : '');

  // ---- the run history ----
  const PAGE = 200;
  /** every run that is asked for, with its points (unless they are not needed), the newest first: read in parts, until there are no more */
  async function runs(o: Omit<SF.RallyRunsRequest, 'limit' | 'after'>, points = true): Promise<Row[]> {
    const out: Row[] = [];
    let after: SF.RallyRunsRequest['after'];
    do {
      const p: SF.RallyRunsPage = await api.rallyRuns({ ...o, points, limit: PAGE, ...(after ? { after } : {}) });
      out.push(...p.runs);
      after = p.next || undefined;
    } while (after);
    return out;
  }
  /** the points of one stored run (none: a typed time) */
  async function points(eventId: string, runId: string): Promise<SF.PracticePoint[]> {
    const d = await api.rallyRun(eventId, runId),
      a = d?.run.attempts.filter(x => x.kind === 'timed').pop();
    return a?.timing ? RallyRun.points(a.timing) : [];
  }
  /** another note or setup on a run: the run itself is sent as it is stored */
  async function edit(r: Pick<Row, 'eventId' | 'runId'>, what: { setupName?: string; conditions?: string }): Promise<void> {
    const d = await api.rallyRun(r.eventId, r.runId);
    if (!d) throw new Error('This run is not in the storage any more.');
    await sent(api.rallyRunSave({ saveKey: saveKey(), eventId: r.eventId, run: d.run, ...what }));
  }
  /** a bad run stays in the history and is never a personal best; undo gives its time back */
  async function bad(r: Pick<Row, 'eventId' | 'runId'>, on: boolean): Promise<void> {
    if (on) {
      await sent(api.rallyCorrectionAdd({ saveKey: saveKey(), eventId: r.eventId, runId: r.runId, input: { kind: 'setStatus', value: 'EXC', reason: 'Bad run' } as SF.RallyCorrectionInput, by: 'Driver', wall: Date.now() })); // prettier-ignore
      return;
    }
    const d = await api.rallyRun(r.eventId, r.runId),
      c = [...(d?.run.corrections || [])].reverse().find(x => x.kind === 'setStatus' && x.value === 'EXC' && !x.undoneBy);
    if (c) await sent(api.rallyCorrectionAdd({ saveKey: saveKey(), eventId: r.eventId, runId: r.runId, undo: c.id, reason: 'Not a bad run', by: 'Driver', wall: Date.now() })); // prettier-ignore
  }
  const remove = async (r: Pick<Row, 'eventId' | 'runId'>) => void (await sent(api.rallyRunRemove({ saveKey: saveKey(), eventId: r.eventId, runId: r.runId }))); // prettier-ignore

  // ---- the setups of a car ----
  /** writes the setups of a car as it is in the storage now, so nothing else on the car is touched */
  async function setups(carId: string, change: (list: SF.CarSetup[]) => SF.CarSetup[]): Promise<SF.CarSetup[]> {
    const car = (await api.getRecord!('slotcars', carId)) as R | null;
    if (!car) throw new Error('This car is not in the Database any more.');
    const list = change(F.setups(car));
    await api.update('slotcars', carId, { setups: list } as Partial<SF.Slotcar>);
    return list;
  }
  const rename = (carId: string, from: string, to: string) => sent(api.rallySetupRename({ saveKey: saveKey(), carId, from, to }));

  // ---- the ghosts of a stage for a driver and a car ----
  const day = (wall: number) => HallText.day(F.dayOf(wall));
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  /** the runs to choose from; the points of a record come with load() */
  function ghosts(
    l: Lists,
    s: SF.PracticeStage,
    driver: R,
    car: R,
    mine: readonly Row[]
  ): (SF.PracticeGhost & { load?: () => Promise<SF.PracticePoint[]> })[] {
    // prettier-ignore
    const out: (SF.PracticeGhost & { load?: () => Promise<SF.PracticePoint[]> })[] = [],
      pb = F.bestOf(mine.filter(r => r.context === 'practice' && F.fits(s, r))),
      recs = l.records.filter(r => r.current && F.fits(s, r)),
      cls = classOf(l, car);
    if (pb) out.push({ kind: 'pb', label: 'My practice PB', who: [day(pb.wall!), pb.setupName].filter(Boolean).join(' · '), us: pb.shownUs!, points: pb.points || [] }); // prettier-ignore
    const record = (kind: 'record' | 'class', label: string, r: SF.RallyRecordRow) =>
      out.push({ kind, label, who: [r.driverId === driver.id ? 'me' : r.driverName, r.carName, `${r.eventName}, ${day(r.wall)}`].join(' · '), us: r.us, points: [], load: () => points(r.eventId, r.runId) }); // prettier-ignore
    const all = recs.find(r => !r.classId),
      own = cls && recs.find(r => r.classId === cls.id);
    if (all) record('record', 'Stage record', all);
    if (own && (own.eventId !== all?.eventId || own.runId !== all?.runId)) record('class', `${cls.name} record`, own);
    const shared = SfStage.shared(s.record.shared),
      other = shared && [...shared.runs].sort((a, b) => a.us - b.us)[0];
    if (other) out.push({ kind: 'shared', label: same(other.driver, Rec.driverName(driver)) ? 'From the stage file' : `${other.driver || 'A friend'}'s run`, who: [other.car, other.setup, 'from the stage file'].filter(Boolean).join(' · '), us: other.us, points: other.points }); // prettier-ignore
    return out;
  }

  const api_ = { load, stagesOf, me, driverOf, bestsOf, raceAs, carsOf, putInGarage, classOf, carName, runs, points, edit, bad, remove, setups, rename, ghosts, saveKey, sent }; // prettier-ignore
  root.PracticeBook = api_;
  if (typeof module !== 'undefined') module.exports = api_;
  return api_;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PracticeBook: typeof PracticeBookLib;
