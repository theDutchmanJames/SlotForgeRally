// The test run of the setup guide (SlotForge Rally): the stages of the Database with what times them, on a hall of its own (hallrun.ts) that keeps nothing.
// Imaginary cars on the virtual hall, or a real car on the boards, a lap counter or the keys. Every finished run becomes a ticket. Pure: no page.
const GuideRunLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const H: typeof RallyHallLib = node ? require!('./rally/hall.js') : root.RallyHall;
  const Ev: typeof RallyEventLib = node ? require!('./rally/event.js') : root.RallyEvent;
  const Records: typeof RallyRecordsLib = node ? require!('./rallyrecords.js') : root.RallyRecords;
  const Rules: typeof RallyRulebookLib = node ? require!('./rally/rulebook.js') : root.RallyRulebook;
  const Run: typeof HallRunLib = node ? require!('./hall/hallrun.js') : root.HallRun;
  const Store: typeof HallStoreLib = node ? require!('./hall/hallstore.js') : root.HallStore;
  const Desk: typeof StageDeskLib = node ? require!('./hall/stagedesk.js') : root.StageDesk;
  const VIRTUAL = 'virtual',
    ROUNDS = 40;
  type Entrant = SF.GuideEntrant;

  // Who drives: the cars that were given to a driver (without one a car without a name), or a test driver
  function entrants(
    drivers: readonly SF.Driver[],
    cars: readonly SF.Slotcar[],
    pairs: SF.DriverCars,
    classes: readonly SF.RallyClass[]
  ): Entrant[] {
    const who = drivers.length ? drivers : [{ id: 'test-driver', name: 'Test driver' } as SF.Driver];
    return who.flatMap(driver => {
      const own = Object.entries(pairs[driver.id] || {}).flatMap(([classId, carId]) => {
        const car = cars.find(c => c.id === carId);
        return car && classes.some(c => c.id === classId) ? [{ driver, car, classId }] : [];
      });
      return own.length
        ? own
        : [{ driver, car: { id: 'car-' + driver.id, model: 'Test car' } as SF.Slotcar, classId: classes[0]?.id || '' }];
    });
  }

  function create(o: SF.GuideRunOptions) {
    const cfg0 = Rules.DEFAULT as unknown as SF.RallyCfg,
      who = o.entrants,
      // (a car has one result on a stage: every run is an entry of its own. An imaginary car can also be on several stages at once)
      entries = Array.from({ length: Math.max(ROUNDS, who.length) }, (_, i) => {
        const x = who[i % who.length],
          e = Records.entryOf(
            { driver: x.driver, car: x.car, no: (i % who.length) + 1, entryId: 'run' + (i + 1), classId: x.classId, checkIn: 'in' },
            cfg0
          );
        return o.virtual ? { ...e, driverId: 'd' + i, carId: 'c' + i } : e;
      }),
      event = Ev.create({ id: 'setup-guide', name: 'Test run', stages: structuredClone(o.stages) as unknown as SF.RallyEventStage[], classes: [...o.classes], entries, state: 'checkin', seed: o.seed ?? 1, simulated: o.virtual }), // prettier-ignore
      wall = o.wall ?? Date.now(),
      clock = Run.clock({ wall, ...(o.steady ? { steady: o.steady } : {}) }),
      hall = H.create({ event, nowUs: clock.nowUs(), wall, context: 'test' }),
      all = Object.fromEntries(o.stages.map(s => [s.id, { device: VIRTUAL, roles: [] } as SF.StageSource])),
      settings = () => (o.virtual ? { ...o.settings(), stageSources: all } : o.settings()),
      session = Run.create({ hall, clock, store: Store.memory(), timing: { settings, press: o.press, noise: { beamMiss: 0 } } }),
      tickets: SF.GuideTicket[] = [],
      says = new Map<number, string>();
    let used = 0;
    session.start();

    const deskOf = (n: number) => hall.view(clock.nowUs()).desks.find(d => d.stage === n)!;
    const entryOf = (id: string | null) => entries.find(e => e.entryId === id) || null;
    // the times of a run at every point it passed: the splits and the finish, or the laps
    function points(n: number, r: SF.RallyResult): SF.GuidePoint[] {
      const s = hall.cfgOf(n).stage,
        by: [string, number | null][] =
          s.startFinish || (s.type === 'longLoop' && s.splits > 0)
            ? [...(r.splits || []).slice(0, s.splits).map((us, i): [string, number | null] => [`Split ${i + 1}`, us]), ['Finish', r.measuredUs]]
            : (r.laps || []).map((l, i) => [s.type === 'crossover' ? `Lap ${Math.floor(i / 2) + 1} · lane ${l.lane ?? (i % 2) + 1}` : `Lap ${i + 1}`, l.cumUs]); // prettier-ignore
      return by.map(([label, us], i) => {
        const before = i ? by[i - 1][1] : 0;
        return { label, us, partUs: us === null || before === null ? null : us - before };
      });
    }
    // a run that is over becomes a ticket, and its stage is free again
    function look() {
      for (const s of o.stages) {
        const d = deskOf(s.stage);
        if (!['Finished', 'MaxTime', 'DNF'].includes(d.state) || !d.entryId) continue;
        const e = entryOf(d.entryId)!,
          r = hall.results().find(x => x.stage === s.stage && x.entryId === e.entryId),
          ok = d.state === 'Finished' && !!r && r.measuredUs !== null;
        if (ok) tickets.push({ stage: s.stage, entry: e, us: r!.measuredUs!, points: points(s.stage, r!), wall: clock.wall(), virtual: o.virtual }); // prettier-ignore
        says.set(
          s.stage,
          ok ? '' : d.state === 'MaxTime' ? 'The run took longer than the max time of this stage.' : 'The run was stopped.'
        );
        if (session.command(s.stage, 'accept').error) session.command(s.stage, 'skip');
      }
    }
    const busy = (n: number) => deskOf(n).state !== 'Idle';
    /** the next car goes to a stage and starts there: '' or why not */
    function go(n: number): string {
      look();
      if (busy(n)) return 'A car is still on this stage.';
      let r: SF.RallyDeskOutput;
      // (the first car that is not on another stage)
      let tries = 0;
      do {
        const { entryId } = entries[used++ % entries.length];
        r = session.command(n, 'call', { entryId, override: true, reason: 'test run' });
      } while (r.error && ++tries < who.length);
      if (!r.error) r = session.command(n, 'arm');
      if (!r.error && hall.cfgOf(n).run.startType !== 'flying') r = session.command(n, 'start');
      if (r.error) cancel(n);
      says.set(n, r.error || '');
      return r.error || '';
    }
    function goAll() {
      for (const s of o.stages) if (!busy(s.stage)) go(s.stage);
    }
    /** the car leaves the stage without a time */
    function cancel(n: number) {
      for (let i = 0; i < 4 && busy(n); i++) {
        const d = deskOf(n).state;
        if (session.command(n, d === 'Running' ? 'dnf' : d === 'Countdown' || d === 'Ready' || d === 'JumpStart' ? 'abort' : d === 'DNF' ? 'accept' : 'skip', { reason: 'test run' }).error) break; // prettier-ignore
      }
      says.set(n, '');
    }
    /** a stage as its card shows it */
    function view(n: number): SF.GuideStageNow {
      const d = deskOf(n),
        c = hall.cfgOf(n);
      return {
        state: d.state,
        entry: entryOf(d.entryId),
        clockUs: Desk.clockUs(d, clock.nowUs()),
        reds: d.lights.reds,
        of: c.run.lights.reds,
        lap: c.stage.startFinish ? 0 : Math.min(d.lap, d.laps),
        laps: d.laps,
        say: says.get(n) || '',
        startType: c.run.startType,
        source: session.timing!.of(n),
        best: best(n)
      };
    }
    const best = (n: number) => tickets.filter(t => t.stage === n).reduce<number | null>((a, t) => (a === null || t.us < a ? t.us : a), null); // prettier-ignore
    /** where a run would rank among the runs of its stage here */
    function rank(t: SF.GuideTicket) {
      const list = tickets.filter(x => x.stage === t.stage),
        faster = list.filter(x => x.us < t.us);
      return { pos: faster.length + 1, of: list.length, gapUs: t.us - Math.min(...list.map(x => x.us)) };
    }
    return {
      virtual: o.virtual,
      stages: o.stages,
      session,
      tickets,
      how: hall.cfg().timing,
      look,
      go,
      goAll,
      busy,
      cancel,
      view,
      rank,
      key: (n: number) => session.key(n),
      /** every stage has a time */
      done: () => o.stages.length > 0 && o.stages.every(s => tickets.some(t => t.stage === s.stage)),
      stop: () => session.stop(true)
    };
  }

  const api = { VIRTUAL, entrants, create };
  root.GuideRun = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GuideRun: typeof GuideRunLib;
