// A practice session (SlotForge Rally): one stage, one driver and one car, run after run, without a rally. It is a small hall of its own (hall/hallrun.ts with
// the rally engine), so the start lights, the timing devices, the backup keys, the jump start rule and the max time are the ones of Hall Control, and
// every time comes from the same engine. Each run is an entry of its own in one practice event of the storage (context 'practice': never a club record).
// The event is saved with its first run, so looking at the page leaves nothing behind. Nothing here draws.
const PracticeSessionLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const H: typeof RallyHallLib = node ? require!('../rally/hall.js') : root.RallyHall;
  const Ev: typeof RallyEventLib = node ? require!('../rally/event.js') : root.RallyEvent;
  const R: typeof RallyRunLib = node ? require!('../rally/run.js') : root.RallyRun;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  const Hall: typeof HallRunLib = node ? require!('../hall/hallrun.js') : root.HallRun;
  type Obj = Record<string, unknown>;

  const QUICK: Obj = {
    'run.lights.reds': 3,
    'run.lights.intervalMs': 500,
    'run.lights.randomDelayMs': [300, 1200],
    'run.jump.mode': 'restart',
    'run.maxTimeSec': 600,
    'run.maxWarnBeforeSec': 0
  };
  /** the practice event of a session: the stage as it is, with the settings of practice on top */
  function eventOf(w: SF.PracticeWant, id: string, wall: number): SF.RallyEvent {
    const d = new Date(wall),
      stage = w.stage.stage;
    return Ev.create({
      id,
      name: `Practice · ${w.stage.name}`.slice(0, 200),
      date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      state: 'running',
      seed: (wall % 4294967295) + 1,
      stages: [
        {
          ...stage,
          overrides: {
            ...stage.overrides,
            ...(w.conditions ? {} : QUICK),
            'run.practice.mode': w.warmup ? 'laps' : 'none',
            ...(w.warmup ? { 'run.practice.laps': Math.min(10, w.warmup) } : {})
          }
        }
      ],
      classes: w.cls ? [Rec.classOf(w.cls)] : [],
      // (the session accepts a run itself, and nobody is called twice)
      overrides: {
        'groups.mode': 'none',
        'control.scrutineering': false,
        'run.callRepeatSec': 0,
        'run.autoAcceptSec': 0,
        'penalties.lateToLineSec': 0
      },
      ...(w.virtual ? { simulated: true } : {})
    } as unknown as Partial<SF.RallyEvent>);
  }

  /** the storage of a session: its event goes along with the first run; the setup of the moment goes with every run. A simulated session keeps nothing. */
  function storeOf(
    app: SF.HallStore,
    o: { keep: () => boolean; setup: (entryId: string) => string; saved: (runId: string) => void }
  ): SF.HallStore {
    let waiting: SF.HallEventSave | null = null;
    const flush = async () => {
      if (!waiting) return;
      const w = waiting;
      await app.saveEvent({ ...w, context: 'practice' } as SF.HallEventSave);
      if (waiting === w) waiting = null;
    };
    return {
      ...app,
      // (a save of the event that is not sent yet: the newest one, with the audit lines of all of them)
      async saveEvent(save) {
        waiting = { ...save, audit: [...(waiting?.audit || []), ...save.audit] };
      },
      async saveRun(save) {
        if (!o.keep()) return;
        await flush();
        await app.saveRun({ ...save, setupName: o.setup(save.run.entryId) } as SF.HallRunSave);
        o.saved(save.run.runId);
      },
      async saveCorrection(save) {
        if (!o.keep()) return;
        await flush();
        await app.saveCorrection(save);
        o.saved(save.runId);
      },
      // (a hall that was open is offered again on Home: not a practice)
      async saveCheckpoint() {},
      loadCheckpoint: async () => null,
      async clearCheckpoint() {},
      // (a practice time is no record, so nothing of the club is measured against it here)
      records: async () => ({})
    };
  }

  function create(o: {
    want: SF.PracticeWant;
    store: SF.HallStore;
    timing?: SF.HallTimingOptions;
    clock?: SF.HallClock;
    wall?: number;
    id?: string;
    /** a run is over (kept or not) */
    done: (r: SF.PracticeDone) => void;
    /** it is in the storage */
    saved?: (runId: string) => void;
  }) {
    const want = { ...o.want },
      wall = o.clock?.wall() ?? o.wall ?? Date.now(),
      clock = o.clock || Hall.clock({ wall, us: 1e6 }),
      id = o.id || 'practice-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : wall.toString(36)),
      hall = H.create({ event: eventOf(want, id, wall), rulebook: want.rulebook, runs: [], nowUs: clock.nowUs(), wall, context: 'practice' }), // prettier-ignore
      n = want.stage.stage.stage,
      setupOf = new Map<string, string>();
    let setup = want.setup,
      count = 0,
      left = 0, // runs of the series that are still to come
      warmed = false,
      nextUs: number | null = null, // when the next run of the series starts
      overUs = -1e9, // when the last run ended
      closed = false,
      last: SF.PracticeDone | null = null;
    const store = storeOf(o.store, { keep: () => !want.virtual, setup: x => setupOf.get(x) ?? setup, saved: x => o.saved?.(x) });
    const run = Hall.create({ hall, clock, store, by: 'Director', ...(o.timing ? { timing: o.timing } : {}) });
    const desk = () => hall.desk(n)!.data;

    // ---- the runs ----
    // the entry of the next run: the same driver and car again
    function nextEntry(): string {
      const entryId = 'r' + ++count,
        entry = Rec.entryOf({ entryId, no: count, driver: want.driver, car: want.car, classId: want.cls ? String(want.cls.id) : '', checkIn: 'in' }, hall.cfg()); // prettier-ignore
      // (the entry of a run that was called off is not kept)
      const ran = new Set(
        hall
          .runs()
          .filter(r => r.accepted)
          .map(r => r.entryId)
      );
      hall.change(e => ({ event: { ...e, entries: [...e.entries.filter(x => ran.has(x.entryId)), entry] } }), run.ctx());
      return entryId;
    }
    const why = (r: SF.RallyDeskOutput) => r.error || '';
    // starts a run as far as it goes by itself: to the warm-up laps, to the lights, or armed for a flying start
    function begin(): string {
      nextUs = null;
      const entryId = nextEntry();
      setupOf.set(entryId, setup);
      const e = why(run.command(n, 'call', { entryId }));
      if (e) return e;
      if (want.warmup && !warmed) {
        warmed = true;
        return why(run.command(n, 'practice'));
      }
      return goOn();
    }
    // from the car at the line to the lights
    function goOn(): string {
      const e = why(run.command(n, 'arm'));
      if (e || hall.cfgOf(n).run.startType === 'flying') return e;
      return why(run.command(n, 'start'));
    }
    /** the big button and Space: the next thing in this state. '' or why nothing happened */
    function go(): string {
      if (closed) return '';
      switch (desk().state) {
        case 'Idle':
          // (the press that timed the finish, or a second one right after it, starts nothing)
          if (nextUs === null && clock.nowUs() < overUs + 1e6) return '';
          if (nextUs === null) left = Math.max(1, want.runs) - 1;
          return begin();
        case 'Practice':
          return goOn();
        case 'Ready':
          return hall.cfgOf(n).run.startType === 'flying' ? '' : why(run.command(n, 'start'));
        case 'JumpStart':
          return why(run.command(n, 'restartJump'));
        case 'Running':
          if (desk().held) return why(run.command(n, 'continueRun'));
          // (a stage without sensors: Space is its timing key too)
          if (byHand()) run.key(n);
          return '';
        default:
          return '';
      }
    }
    const byHand = () => !want.virtual && !!run.timing?.of(n)?.byHand;
    /** Esc: a countdown or an armed car is called off; a car that runs is stopped, and that run stays in the history without a time */
    function stop(): void {
      left = 0;
      nextUs = null;
      const s = desk().state;
      if (s === 'Running') {
        if (hall.cfgOf(n).stage.finishByHand) run.command(n, 'stop');
        else run.command(n, 'dnf', { reason: 'Stopped by the driver' });
        return look();
      }
      for (let i = 0; i < 4 && !['Idle', 'Running'].includes(desk().state); i++) {
        const now = desk().state;
        run.command(n, now === 'CarCalled' ? 'skip' : now === 'Practice' ? 'endPractice' : now === 'JumpStart' ? 'restartJump' : 'abort');
        if (desk().state === now) break;
      }
      look();
    }
    // a run that is over is accepted (one over max time a moment later: its finish may still come in), and the next one of the series follows
    function look(): void {
      if (closed) return;
      const d = desk();
      if (d.state === 'Finished' || ((d.state === 'MaxTime' || d.state === 'DNF') && d.graceUs === null)) {
        const entryId = d.entryId!,
          runId = `${entryId}@${n}`,
          a = hall.runs().find(r => r.runId === runId)?.attempts.filter(x => x.kind === 'timed').pop(); // prettier-ignore
        run.command(n, 'accept');
        const r = hall.results().find(x => x.runId === runId);
        last = { eventId: id, runId, us: r?.shownUs ?? r?.measuredUs ?? null, status: r?.status ?? null, points: a?.timing ? R.points(a.timing) : [], jump: !!r?.penalties?.some(p => p.source === 'jump' && !p.removed), setup: setupOf.get(entryId) ?? setup, wall: a?.wall ?? clock.wall(), sim: want.virtual }; // prettier-ignore
        overUs = clock.nowUs();
        if (left > 0) nextUs = clock.nowUs() + want.gapSec * 1e6;
        o.done(last);
      }
      if (nextUs !== null && clock.nowUs() >= nextUs && desk().state === 'Idle') {
        left--;
        begin();
      }
    }
    const PHASE: Partial<Record<SF.RallyDeskState, SF.PracticePhase>> = { Practice: 'warmup', CarCalled: 'warmup', Ready: 'armed', Countdown: 'countdown', JumpStart: 'jump', Running: 'running', Finished: 'running', MaxTime: 'running', DNF: 'running' }; // prettier-ignore
    let timer: any = null; // any: an interval's id (Node and the page have different ones)
    return {
      id,
      n,
      want,
      run,
      hall,
      clock,
      go,
      stop,
      look,
      byHand,
      start() {
        run.start();
        timer = setInterval(look, 50);
      },
      async close() {
        if (closed) return;
        stop();
        closed = true;
        clearInterval(timer);
        await run.stop();
      },
      /** another setup for the runs from now on */
      setSetup(name: string) {
        setup = name;
      },
      phase: (): SF.PracticePhase => PHASE[desk().state] || (nextUs !== null ? 'gap' : 'ready'),
      /** seconds until the next run of the series */
      gapSec: () => (nextUs === null ? null : Math.max(0, (nextUs - clock.nowUs()) / 1e6)),
      left: () => left,
      /** the points the car on the stage has passed */
      points: (): SF.PracticePoint[] => {
        const t = hall.view(clock.nowUs()).desks[0]?.timing;
        return t ? R.points(t) : [];
      },
      last: () => last
    };
  }

  const api = { QUICK, eventOf, storeOf, create };
  root.PracticeSession = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PracticeSession: typeof PracticeSessionLib;
