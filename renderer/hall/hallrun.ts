// The running hall (SlotForge Rally): one open event with its engine hall, clock, timing sources and storage, without any page. The screen, the race
// strip and later the live screens look at it through scene(); the keys and buttons go in through command(). It keeps running while another page is
// shown. What the engine asks for goes to the sources, accepted runs and every line of the audit trail go to the storage, and the whole hall is
// checkpointed so a crash costs at most the runs that were on the way.
const HallRunLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const H: typeof RallyHallLib = node ? require!('../rally/hall.js') : root.RallyHall;
  const Rot: typeof RallyRotationLib = node ? require!('../rally/rotation.js') : root.RallyRotation;
  const St: typeof RallyStandingsLib = node ? require!('../rally/standings.js') : root.RallyStandings;
  const Tm: typeof HallTimingLib = node ? require!('./halltiming.js') : root.HallTiming;
  const T: typeof HallTextLib = node ? require!('./halltext.js') : root.HallText;
  const G: typeof RallyGameLib = node ? require!('../rallygame.js') : root.RallyGame;
  const Fs: typeof FirstStageLib = node ? require!('../firststage.js') : root.FirstStage;
  const Rec: typeof RallyRecordsLib = node ? require!('../rallyrecords.js') : root.RallyRecords;
  // (it loads after the hall)
  const Limits = (): typeof StageLimitsLib => (node ? require!('../stagelimits.js') : root.StageLimits);
  type Hall = ReturnType<typeof H.create>;
  const TICK_MS = 20,
    CHECK_MS = 400, // a checkpoint this long after a change
    RETRY_MS = 5000,
    CHECK_EVERY_US = 10e6, // and this often while a stage is busy
    SAY_US = 8e6;

  // The clock of the app: µs from the moment the hall opened (or from 0 µs of the hall it goes on with) and the wall clock beside it. It follows the
  // computer's steady clock, so setting the time of the computer does not move a run. rate 0 freezes it, 60 plays a minute in a second (tests, QA).
  function clock(opts: { wall: number; us?: number; rate?: number; steady?: () => number }): SF.HallClock {
    const steady = opts.steady || (() => performance.now());
    let us0 = opts.us ?? 0,
      at0 = steady(),
      rate = opts.rate ?? 1;
    const wall0 = opts.wall - us0 / 1000;
    const nowUs = () => Math.round(us0 + (steady() - at0) * 1000 * rate);
    const settle = () => {
      us0 = nowUs();
      at0 = steady();
    };
    return {
      nowUs,
      wall: () => Math.round(wall0 + nowUs() / 1000),
      rate(r) {
        if (r !== undefined) {
          settle();
          rate = Math.max(0, r);
        }
        return rate;
      },
      advance(ms) {
        settle();
        us0 += ms * 1000;
      }
    };
  }

  // what tells a run apart from how it was saved: its attempts, and how many corrections it has
  const shapeOf = (r: SF.RallyRunRecord) => ({ attempts: r.attempts.map(a => [a.n, a.kind, a.end, a.raw.length, a.raw.filter(c => c.undone).length, a.startType ?? '', a.splits ?? '', a.notes.length, a.stopUs ?? '', a.timing?.measuredUs ?? '', (a.penalties || []).length].join()).join(';'), corrections: r.corrections.length }); // prettier-ignore

  // the words of a notice for the desk it is about (null: nothing to say); power: a relay switches the track power of its stage
  function words(n: SF.RallyNotice, no: (id: string | undefined) => string, power: boolean): [string, SF.HallMessage['tone']] | null {
    switch (n.kind) {
      case 'beamHeld':
        return ['Car on the start beam: move it back behind the beam before the start.', 'warn'];
      case 'noGreen':
        return ['No green from the board: abort, and start the countdown again.', 'bad'];
      case 'beamMiss':
        return ['A beam missed the car: check the laps before you accept.', 'warn'];
      case 'noDeparture':
        return [
          'The start beam did not see the car leave: its time runs from the green, and a jump start would not have been seen.',
          'warn'
        ];
      case 'startAfterEarly':
        return [
          'The car had left early and crossed the line again: that is its start, not a lap. Not right? Say on the desk that it was a lap.',
          'warn'
        ];
      case 'againAfterEarly':
        return [
          'The car had left early and crossed the start line again. Was that its start? Say it on the desk: until then its time runs from the green.',
          'warn'
        ];
      case 'lapAfterEarly':
        return ['The car had left early. Was its next crossing of the line the start, or a lap? Say it on the desk.', 'warn'];
      case 'lateStart':
        return ['Late start, or the start beam missed the car: say on the desk which of the two it was.', 'warn'];
      case 'startMissed':
        return [
          'A beam further on saw the car, but the start beam did not: there is no time. Let the car start again, or type its time.',
          'bad'
        ];
      case 'notCalled':
        return [
          `${n.group ? `Group ${n.group} has left this stage without` : 'In no group, so no stage calls'} ${(n.entryIds || []).map(id => no(id).toLowerCase()).join(', ')}. Call it here with "Call another car…".`,
          'bad'
        ];
      case 'marshalStop':
        if (n.stopped === 'start') return ['The marshal stopped the start. Start again when the track is clear.', 'bad'];
        if (n.stopped === 'ready') return [power ? 'The marshal stopped the car before its start: the power is off until you give it back.' : `The marshal stopped the car before its start. ${Limits().STILL_ON}`, 'bad']; // prettier-ignore
        if (n.stopped === 'practice') return [power ? 'The marshal stopped the practice: the power is off until you give it back.' : `The marshal stopped the practice. ${Limits().STILL_ON}`, 'bad']; // prettier-ignore
        return [power ? 'The marshal stopped the car: the power is off, the clock goes on.' : `The marshal stopped the car. ${Limits().STILL_ON} The clock goes on.`, 'bad']; // prettier-ignore
      case 'maxTimeWarning':
        return [`${Math.round((n.us || 0) / 1e6)} seconds to the max time.`, 'warn'];
      case 'jumpStart':
        return [
          n.ledTo === 'restart'
            ? 'Jump start: the car starts again.'
            : n.ledTo === 'penalty'
              ? 'Jump start again: the run goes on, with a penalty.'
              : 'Jump start, noted only.',
          'warn'
        ];
      case 'calledAgain':
        return n.lateOffer ? [`${no(n.entryId)} has been called ${(n.nth || 1) + 1} times.`, 'warn'] : null;
      case 'called':
        return n.warnings?.length ? [n.warnings.join(' '), 'warn'] : null;
      case 'practiceDone':
        return ['Practice done: the timed run is next.', 'info'];
      default:
        return null;
    }
  }

  function create(opts: {
    hall: Hall;
    clock: SF.HallClock;
    store: SF.HallStore;
    /** the devices that time the stages; without it only typed times and the keys */
    timing?: SF.HallTimingOptions;
    records?: SF.HallRecords;
    photos?: Record<string, string>;
    by?: string;
    /** lines of the audit trail that are saved already */
    savedAudit?: number;
    /** lines before that one that are not saved (their ids) */
    unsavedAudit?: readonly string[];
    /** is told of every look at the timing: when, and how long it took (screenmeter.ts) */
    meter?: { frame(t: number, ms: number): void };
  }) {
    const { hall, clock: time, store } = opts,
      by = opts.by || 'Director',
      timing = opts.timing ? Tm.create({ ...opts.timing, event: hall.event, cfgOf: hall.cfgOf, wallAt: us => time.wall() - (time.nowUs() - us) / 1000, lastUs }) : null, // prettier-ignore
      stages = () => hall.event().stages.map(s => s.stage);
    let records = opts.records || {},
      version = 1, // goes up with everything the screen should draw again
      timer: any = null, // any: an interval's id (Node and the page have different ones)
      checkTimer: any = null, // any: as timer
      closed = false,
      lastEvent = hall.event(),
      savedAudit = opts.savedAudit ?? hall.audit().length,
      checkedUs = time.nowUs(),
      lastError = '';
    const called = new Map<number, number>(),
      says = new Map<number, SF.HallMessage>(),
      listeners = new Set<(n: SF.RallyNotice[]) => void>(),
      // the runs the storage has, each with how it was saved last
      savedRuns = new Map(hall.runs().filter(r => r.accepted || r.corrections.length).map(r => [r.runId, shapeOf(r)])), // prettier-ignore
      hinted = new Map<string, string>();
    const ctx = (who = by): SF.RallyCtx => ({ nowUs: time.nowUs(), wall: time.wall(), by: who });
    const entry = (id: string | null | undefined) => (id ? hall.event().entries.find(e => e.entryId === id) || null : null);

    // ---- saving ----
    // One save after the other, the event before its runs. A save that fails stays at the head and is tried again. While something is not saved, all of it
    // is in a file, which is written again whenever more is waiting. One that is refused for good (retry: false) is left out, or nothing after it would be saved.
    type Job =
      | { what: 'event'; save: SF.HallEventSave }
      | { what: 'run'; save: SF.HallRunSave }
      | { what: 'correction'; save: SF.HallCorrectionSave };
    const jobs: Job[] = [],
      refused: Job[] = [];
    let working: Promise<void> | null = null,
      failing = false,
      retryTimer: any = null, // any: as timer
      asked = 0, // how many saves there were
      inFile = -1, // and how many when the file with what is not saved was written
      file = '', // its path ('' : there is none, or it could not be written)
      fileKey = '';
    const late = new Set(opts.unsavedAudit || []);
    const add = (j: Job) => {
      jobs.push(j);
      asked++;
    };
    const newKey = () => (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
    const unsaved = () => (failing ? jobs.length : 0) + refused.length;
    async function rescue() {
      const lost = [...refused, ...jobs],
        now = asked;
      if (!lost.length || inFile === now) return; // (all of it is in the file)
      const runs = new Map<string, SF.RallyRunRecord>();
      for (const j of lost) {
        const id = j.what === 'run' ? j.save.run.runId : j.what === 'correction' ? j.save.runId : '',
          run = hall.runs().find(r => r.runId === id);
        if (run) runs.set(id, run);
      }
      try {
        const { context, rulebook } = hall.snapshot();
        file = await store.rescue({
          key: (fileKey ||= newKey()),
          ...(context === 'practice' ? { context } : {}),
          event: hall.event(),
          rulebook,
          runs: [...runs.values()],
          audit: lost.flatMap(j => j.save.audit)
        });
        inFile = now;
      } catch (e) {
        file = '';
        inFile = -1;
        console.error('Hall Control could not put the results in a file:', e);
      }
    }
    async function drain() {
      while (jobs.length) {
        const j = jobs[0];
        try {
          await (j.what === 'event' ? store.saveEvent(j.save) : j.what === 'run' ? store.saveRun(j.save) : store.saveCorrection(j.save));
          jobs.shift();
          if (failing) touch();
          failing = false;
        } catch (e) {
          const whole = j.what === 'correction' && hall.runs().find(r => r.runId === j.save.runId);
          // (a correction the storage cannot place, because it has another state of this run: the whole run is sent instead)
          if (whole && (e as { retry?: boolean })?.retry === false) {
            jobs[0] = {
              what: 'run',
              save: { saveKey: newKey(), eventId: j.save.eventId, run: structuredClone(whole), audit: j.save.audit }
            };
            continue;
          }
          lastError = (e as Error)?.message || String(e);
          touch();
          if ((e as { retry?: boolean })?.retry === false) {
            refused.push(jobs.shift()!);
            await rescue();
            continue;
          }
          failing = true;
          await rescue();
          clearTimeout(retryTimer);
          if (!closed) retryTimer = setTimeout(work, RETRY_MS);
          return;
        }
      }
      // (everything is saved: what fails after this gets a file of its own)
      if (!refused.length) {
        inFile = -1;
        file = fileKey = '';
      }
    }
    function work(): Promise<void> {
      working ??= drain().finally(() => (working = null));
      return working;
    }
    const retry = () => {
      jobs.unshift(...refused.splice(0));
      return work();
    };
    /** before the rally or the app closes: tries everything once more, and puts what is still not saved in the file. '' or what to tell the Director */
    async function secure(): Promise<string> {
      if (unsaved()) await retry();
      await saved();
      if (unsaved()) await rescue();
      return notSaved();
    }
    /** '' or why not everything is saved, and where it is */
    const notSaved = () =>
      unsaved()
        ? `${lastError || 'Some results are not saved.'}\n\n${file && inFile === asked ? `What could not be saved was put in a file in the rescued results folder: ${file.split(/[\\/]/).pop()}` : 'It could not be put in a file either.'}` // prettier-ignore
        : '';
    // The service stops of the game systems go with the event. They follow from the results too (the automatic service of a car that went on), so a
    // run that changes them saves the event as well.
    let lastService = '';
    function serviceNow(): SF.RallyServiceRow[] | null {
      const cfg = hall.cfg();
      if (!G.isOn(cfg)) return null;
      return G.rows({ event: hall.event(), cfg, results: hall.results(), called: (id, stage) => hall.runs().some(r => r.runId === `${id}@${stage}` && r.attempts.length > 0) }); // prettier-ignore
    }
    function serviceRows(): { service?: SF.RallyServiceRow[] } {
      const rows = serviceNow();
      if (!rows && !lastService) return {}; // (never on: what is stored stays as it is)
      lastService = JSON.stringify(rows || []);
      return { service: rows || [] };
    }
    const serviceMoved = () => {
      const rows = serviceNow();
      return rows ? JSON.stringify(rows) !== lastService : lastService !== '' && lastService !== '[]';
    };
    const saveEvent = (audit: SF.RallyAuditEntry[]) => add({ what: 'event', save: { saveKey: newKey(), event: structuredClone(hall.event()), rulebook: hall.snapshot().rulebook, audit, ...serviceRows() } }); // prettier-ignore
    function persist(changedRuns: readonly string[]) {
      const all = new Map(hall.runs().map(r => [r.runId, r])),
        runs = [...new Set(changedRuns)]
          .map(id => all.get(id))
          .filter((r): r is SF.RallyRunRecord => !!r && (r.accepted || r.corrections.length > 0 || savedRuns.has(r.runId))),
        lines = structuredClone(hall.audit().filter((a, i) => i >= savedAudit || late.has(a.id))),
        // (a line goes with the save of its run, and so does an older one it undid; the others go with the event)
        mine = (id: string) => { const own = lines.filter(l => l.runId === id); return [...structuredClone(hall.audit().filter(a => a.undoneBy && own.some(l => l.id === a.undoneBy) && !own.some(l => l.id === a.id))), ...own]; }, // prettier-ignore
        rest = lines.filter(l => !runs.some(r => r.runId === l.runId));
      if (!runs.length && !lines.length && hall.event() === lastEvent) return;
      if (hall.event() !== lastEvent || rest.length || (runs.length && serviceMoved())) saveEvent(rest);
      for (const r of runs) {
        const was = savedRuns.get(r.runId),
          now = shapeOf(r),
          base = { saveKey: newKey(), eventId: hall.event().id, audit: mine(r.runId) };
        // (one correction more and nothing else: only that one is saved)
        if (was && was.attempts === now.attempts && now.corrections === was.corrections + 1)
          add({ what: 'correction', save: { ...base, runId: r.runId, correction: structuredClone(r.corrections[r.corrections.length - 1]) } }); // prettier-ignore
        else if (!was || was.attempts !== now.attempts || was.corrections !== now.corrections || base.audit.length)
          add({ what: 'run', save: { ...base, run: structuredClone(r) } });
        savedRuns.set(r.runId, now);
      }
      savedAudit = hall.audit().length;
      late.clear();
      lastEvent = hall.event();
      work();
    }
    async function checkpoint(): Promise<void> {
      clearTimeout(checkTimer);
      checkTimer = null;
      checkedUs = time.nowUs();
      if (closed) return;
      try {
        await store.saveCheckpoint(hall.snapshot());
      } catch (e) {
        lastError = (e as Error)?.message || String(e);
        console.error('Hall Control could not keep its state:', e);
      }
    }
    const checkpointSoon = () => {
      if (!checkTimer && !closed) checkTimer = setTimeout(checkpoint, CHECK_MS);
    };
    // when everything that is waiting is saved (or has failed)
    async function saved() {
      while (working) await working;
    }

    // ---- two cars at once ----
    // A two-lane stage with a car on each lane has two desks in the engine. The page shows one of them at a time: the lane that is chosen here, and what is
    // said to a stage without a lane goes to that one.
    const lanes = new Map<number, SF.RallyLane>();
    const laneOf = (stage: number): SF.RallyLane | undefined =>
      !hall.desk(stage) && hall.desk(stage, 1) ? (lanes.get(stage) ?? 1) : undefined;
    const deskAt = (stage: number) => hall.desk(stage, laneOf(stage));
    const desksOf = (stage: number) =>
      (laneOf(stage) ? [hall.desk(stage, 1), hall.desk(stage, 2)] : [hall.desk(stage)]).flatMap(d => (d ? [d.data] : []));
    const ofLane = (lane: number | undefined) => (lane ? { lane: lane as SF.RallyLane } : {});
    function setLane(stage: number, lane: SF.RallyLane) {
      if (!laneOf(stage) || laneOf(stage) === lane) return;
      lanes.set(stage, lane);
      touch();
    }

    // ---- what the engine answered ----
    function touch() {
      version++;
    }
    function say(stage: number, text: string, tone: SF.HallMessage['tone'] = 'info', us = SAY_US) {
      says.set(stage, { text, tone, untilUs: time.nowUs() + us });
      touch();
    }
    // the attempt on a desk, and when its car was seen last
    function attemptOn(stage: number): SF.RallyAttempt | null {
      const d = deskAt(stage)?.data;
      return attemptOf(stage, d);
    }
    function attemptOf(stage: number, d: SF.RallyDeskData | undefined): SF.RallyAttempt | null {
      return (d?.entryId && hall.runs().find(r => r.entryId === d.entryId && r.stage === stage)?.attempts.find(x => x.n === d.attempt)) || null; // prettier-ignore
    }
    function lastUs(stage: number): number | null {
      const seen = attemptOn(stage)?.raw.filter(c => c.role !== 'marshal') || [];
      return seen.length ? seen[seen.length - 1].tUs : null;
    }
    function hint(stage: number) {
      for (const d of desksOf(stage)) hintOf(stage, d);
    }
    function hintOf(stage: number, d: SF.RallyDeskData) {
      const a = attemptOf(stage, d),
        id = stage + (d.lane ? '/' + d.lane : ''),
        h: SF.DeviceDeskHint = {
          stage,
          ...ofLane(d.lane),
          state: d.state,
          entryId: d.entryId,
          attempt: d.attempt,
          held: d.held,
          startUs: a?.timing?.startUs ?? a?.greenUs ?? a?.powerUs ?? a?.manualUs ?? null
        },
        key = JSON.stringify(h);
      if (hinted.get(id) === key) return;
      hinted.set(id, key);
      timing?.desk(h);
    }
    function take(o: SF.RallyDeskOutput): SF.RallyDeskOutput {
      const now = time.nowUs();
      for (const c of o.out) timing?.command(c, now);
      for (const n of o.notices) {
        if (n.kind === 'called') called.set(n.stage, now);
        const w = words(n, id => `Car ${entry(id)?.no ?? '?'}`, !!timing?.of(n.stage)?.power);
        if (w) say(n.stage, w[0], w[1]);
      }
      for (const s of o.changed.stages) hint(s);
      if (o.changed.stages.length || o.changed.runs.length || o.notices.length || hall.event() !== lastEvent) {
        touch();
        persist(o.changed.runs);
        checkpointSoon();
      }
      if (o.notices.length) for (const f of listeners) f(o.notices);
      if (waiting.size && o.changed.stages.some(s => waiting.has(s))) rewire();
      return o;
    }

    // ---- what times the stages ----
    const waiting = new Set<number>(); // the stages that get their new source when their car is done
    // '' or why the source of a stage cannot change now
    function mayChange(stage: number): string {
      const id = hall.onStage(stage);
      return id ? `Car ${entry(id)?.no ?? '?'} is on stage ${stage}. Change what times it when that car is done.` : '';
    }
    // The stages that got another source are made ready for it and bound to it. One with a car on it keeps the source it has until that car is done.
    function rewire() {
      if (!timing) return;
      for (const n of stages()) {
        if (!timing.moved(n)) {
          waiting.delete(n);
          continue;
        }
        if (hall.onStage(n)) {
          if (!waiting.has(n)) say(n, 'This stage gets its new timing source when this car is done.', 'warn');
          waiting.add(n);
          continue;
        }
        waiting.delete(n);
        const name = timing.of(n)!.name,
          to = Tm.fit(
            hall.event().stages.find(s => s.stage === n)!,
            opts.timing!.settings()
          );
        // (first what the old source still has to hear: no power from a stage it does not time any more)
        for (const d of desksOf(n)) timing.command({ cmd: 'power', stage: n, ...ofLane(d.lane), on: false }, time.nowUs());
        const o = hall.setStage(n, to || {}, ctx(), `Timed by ${name}`);
        if (o.error) {
          say(n, o.error, 'bad');
          continue;
        }
        timing.rewire(n);
        ready(n);
        for (const k of [`${n}`, n + '/1', n + '/2']) hinted.delete(k);
        take(o);
        say(n, `Timed by ${name} from now on.`);
      }
    }
    // the power as the desk has it, for a device that has just come (back). What the marshal switched off stays off.
    function ready(stage: number) {
      for (const { power: on, lane, powerStopped } of desksOf(stage))
        if (on !== null && on !== undefined)
          timing?.command(
            { cmd: 'power', stage, ...ofLane(lane), ...(powerStopped ? { on: false, stop: true as const } : { on }) },
            time.nowUs()
          );
    }
    function told(n: SF.DeviceNotice) {
      if (n.kind === 'back') ready(n.stage);
      if (n.noisy) for (const f of listeners) f([{ kind: 'noisySensor', stage: n.stage }]);
      // (what only matters while a car is on the stage)
      if ((n.kind === 'covered' || n.kind === 'box') && !desksOf(n.stage).some(d => ['Practice', 'Ready', 'Countdown', 'Running'].includes(d.state))) return; // prettier-ignore
      const s = n.kind === 'lost' ? timing?.of(n.stage) : null;
      say(n.stage, s?.keyNow && s.key ? `${n.text} ${s.key} times this stage until it is back.` : n.text, ({ lost: 'bad', missed: 'warn', covered: 'warn', box: 'warn' } as const)[n.kind as 'lost'] || 'info', n.kind === 'lost' || n.kind === 'covered' || n.kind === 'box' ? 20e6 : SAY_US); // prettier-ignore
    }

    // The stages with a car that drives at the moment of a press. One button for several stages comes in once per stage, and the first of them can already have
    // stopped its car when the next one hears it: so who drove is kept for the whole press.
    let press = { tUs: -Infinity, drives: new Set<number>() };
    function driving(tUs: number): Set<number> {
      if (Math.abs(tUs - press.tUs) > 2000)
        press = {
          tUs,
          drives: new Set(stages().filter(n => desksOf(n).some(d => ['Practice', 'Countdown', 'Running'].includes(d.state) || (d.state === 'Ready' && hall.cfgOf(n).run.startType === 'flying')))) // prettier-ignore
        };
      return press.drives;
    }

    // ---- going in ----
    const sink: SF.DeviceSink = {
      // (two cars at once: a source that does not know lanes means the lane on the page, but a marshal stops both)
      crossing(c) {
        const lane = c.lane ? undefined : laneOf(c.stage);
        // (one button for several stages: every car it may be about is held, and a person says which one it was)
        const runs = (n: number) => desksOf(n).some(d => d.state === 'Running'),
          drives = c.role === 'marshal' ? driving(c.tUs) : null,
          mates = drives && runs(c.stage) ? (timing?.sameButton(c.stage) || []).filter(n => drives.has(n)) : [];
        for (const l of lane && c.role === 'marshal' ? [1, 2] : [lane])
          take(hall.crossing({ ...c, ...ofLane(l), ...(mates.length ? { shared: true as const } : {}) }));
        if (mates.length && hall.cfgOf(c.stage).run.marshalButton !== 'ignore')
          say(c.stage, `The marshal pressed the button of stages ${[c.stage, ...mates].sort((a, b) => a - b).join(' and ')}. Not for this car? Press Continue.`, 'bad', 20e6); // prettier-ignore
      },
      status: s => void take(hall.status(s.lane ? s : { ...s, ...ofLane(laneOf(s.stage)) })),
      nowUs: time.nowUs,
      notice: told
    };
    function command(stage: number, name: SF.RallyCommandName, args: SF.RallyCommandArgs = {}, who = by) {
      const lane = args.lane ?? laneOf(stage);
      // (the board with the start lights does not answer: the countdown is on the screen, and the key of the stage times the car)
      const onScreen = (name === 'start' || name === 'restartJump') && lightsLost(stage),
        o = take(hall.command(stage, name, { ...args, ...(lane ? { lane } : {}), ...(onScreen ? { onScreen } : {}) }, ctx(who)));
      if (onScreen && !o.error) say(stage, `The board does not answer: the lights are on the screen${keyWords(stage)}.`, 'warn', 20e6);
      return o;
    }
    // several commands of one key, until one is refused
    function commands(stage: number, names: readonly SF.RallyCommandName[], args: SF.RallyCommandArgs = {}): SF.RallyDeskOutput {
      let o: SF.RallyDeskOutput = { out: [], notices: [], changed: { stages: [], runs: [] } };
      for (const n of names) {
        o = command(stage, n, args);
        if (o.error) break;
      }
      return o;
    }
    const lightsLost = (stage: number) => hall.cfgOf(stage).stage.lightsBy === 'board' && !!timing?.silent(stage);
    // ', and F1 times the car' when the key counts now
    const keyWords = (stage: number) => {
      const s = timing?.of(stage);
      return s?.keyNow && s.key ? `, and ${s.key} times the car` : '';
    };
    // The board stopped answering while its lights count down: its green will not be heard. The car goes back to ready, and Start counts down on the screen
    function lostLights() {
      for (const n of stages())
        for (const d of desksOf(n)) {
          if (d.state !== 'Countdown' || !lightsLost(n) || attemptOf(n, d)?.onScreen) continue;
          take(hall.status({ stage: n, ...ofLane(d.lane), kind: 'countdownLost', tUs: time.nowUs(), source: 'hall' }));
          say(n, `The board stopped answering during the lights. Start again: they are on the screen then${keyWords(n)}.`, 'bad', 20e6);
        }
    }
    // the backup key of a stage: the next timing point it waits for, when it counts now
    function key(stage: number) {
      const why = timing?.whyNoKey(stage);
      if (why) say(stage, why);
      // (a standing start: the key is for the beams, the lights are for Start)
      else if (deskAt(stage)?.data.state === 'Ready' && hall.cfgOf(stage).run.startType === 'standing')
        say(stage, 'Start the lights first: the key counts from the green on.', 'warn'); // prettier-ignore
      else if (opts.timing?.press) opts.timing.press(stage);
      else take(hall.crossing({ stage, ...ofLane(laneOf(stage)), role: 'next', tUs: time.nowUs(), source: 'keyboard' }));
    }
    // the last press of it was wrong
    function undoKey(stage: number) {
      const o = command(stage, 'undoKey');
      say(stage, o.error || 'The last press of the key does not count any more.', o.error ? 'warn' : 'info');
      return o;
    }
    // The lamps that show the lights of a stage somewhere else. One that is lost is said once, and never over something that matters more.
    const extraGone = new Set<number>();
    let extraAt = -Infinity;
    function extraLights(now: number) {
      if (!timing) return;
      timing.extraLights(n =>
        (hall.desk(n) ? [hall.desk(n)] : [hall.desk(n, 1), hall.desk(n, 2)]).flatMap(d =>
          d ? [{ view: d.view(now), stopped: !!d.data.powerStopped }] : []
        )
      );
      if (now - extraAt < 1e6) return;
      extraAt = now;
      const gone = timing.extraLost();
      for (const n of extraGone) if (!gone.some(x => x.stage === n)) extraGone.delete(n);
      for (const x of gone)
        if (!extraGone.has(x.stage) && !says.has(x.stage)) {
          extraGone.add(x.stage);
          say(x.stage, x.text, 'warn');
        }
    }
    function tick() {
      const now = time.nowUs();
      timing?.tick(now);
      lostLights();
      take(hall.tick(now));
      extraLights(now);
      for (const [s, m] of says)
        if (m.untilUs <= now) {
          says.delete(s);
          touch();
        }
      if (now - checkedUs > CHECK_EVERY_US && stages().some(s => desksOf(s).some(d => !['Idle', 'Closed'].includes(d.state)))) checkpoint();
    }

    function measured() {
      const t = performance.now();
      tick();
      opts.meter!.frame(t, performance.now() - t);
    }

    // ---- going out ----
    function calledUs(stage: number): number | null {
      const had = called.get(stage);
      if (had !== undefined) return had;
      const d = deskAt(stage)?.data,
        every = hall.cfgOf(stage).run.callRepeatSec * 1e6;
      return d?.nextCallUs && every ? d.nextCallUs - every * (d.calls + 1) : null;
    }
    // everything the screen draws from, at this moment
    function scene(focus = 1): SF.HallScene {
      const now = time.nowUs(),
        event = hall.event(),
        cfg = hall.cfg(),
        results = hall.results(),
        all = hall.view(now),
        // (one desk per stage: of the lane that is chosen)
        view = { ...all, desks: all.desks.filter(d => !d.lane || d.lane === laneOf(d.stage)) },
        rows = new Map<number, SF.RallyStageRow[]>(),
        timed = new Map<number, SF.HallSource | null>();
      return {
        event,
        cfg,
        cfgOf: hall.cfgOf,
        view,
        lanes: stage => all.desks.filter(d => d.stage === stage && d.lane),
        results,
        standings: St.standings(event, results, cfg, { nowWall: time.wall() }),
        where: Rot.whereNow(event, time.wall(), { results, desks: all.desks }, cfg),
        rows(stage) {
          if (!rows.has(stage)) rows.set(stage, St.stageResults(event, results, cfg, stage));
          return rows.get(stage)!;
        },
        records,
        source: stage => timing?.of(stage, timed) || null,
        sources: timing?.list(timed) || [],
        calledUs,
        message: stage => says.get(stage) || null,
        entry,
        run: id => (id ? hall.runs().find(r => r.runId === id) || null : null),
        photo: id => opts.photos?.[id] || '',
        focus,
        unsaved: unsaved()
      };
    }

    // changed: runs that are not in the storage yet as they are now (after a resume); 'all': every run of the hall (an event that was made elsewhere)
    function start(changed: readonly string[] | 'all' = []) {
      if (changed === 'all') {
        savedAudit = 0;
        savedRuns.clear();
      } else for (const id of changed) savedRuns.delete(id);
      // (the stages as what times them now makes them; one with a car on it stays as it was)
      const kept: string[] = [];
      if (opts.timing)
        for (const s of hall.event().stages) {
          const to = Tm.fit(s, opts.timing.settings());
          if (to) kept.push(...hall.setStage(s.stage, to, ctx()).changed.runs);
        }
      lastEvent = hall.event();
      saveEvent([]);
      persist(changed === 'all' ? hall.runs().map(r => r.runId) : [...changed, ...kept]);
      work();
      timing?.start(sink);
      for (const s of stages()) hint(s);
      if (!timer) timer = setInterval(opts.meter ? measured : tick, TICK_MS);
      store
        .records(hall.event(), hall.rulebook())
        .then(r => {
          if (!Object.keys(r).length) return;
          records = r;
          touch();
        })
        .catch(e => console.error('Hall Control could not read the records:', e));
    }
    /** saves the event and these runs once more, without a hall that runs */
    function saveAgain(changed: readonly string[]) {
      for (const id of changed) savedRuns.delete(id);
      saveEvent([]);
      persist(changed);
    }
    async function stop(forget = false) {
      if (!forget) await checkpoint();
      closed = true;
      clearInterval(timer);
      clearTimeout(checkTimer);
      clearTimeout(retryTimer);
      timer = checkTimer = null;
      timing?.stop();
      await saved();
      if (forget) await store.clearCheckpoint(hall.event().id);
    }

    // what is typed on the result of a run: how the places would change (nothing is changed)
    function preview(runId: string, c: SF.RallyCorrectionInput) {
      const K: typeof RallyCorrectionsLib = node ? require!('../rally/corrections.js') : root.RallyCorrections,
        at = runId.lastIndexOf('@'),
        stage = Number(runId.slice(at + 1)),
        event = hall.event(),
        cfg = hall.cfg(),
        old = hall.runs().find(r => r.runId === runId) || K.newRun(runId.slice(0, at), stage),
        r = K.apply(old, c, ctx(), { cfg: hall.cfgOf(stage), locked: event.state === 'final' });
      if ('error' in r) return { error: r.error };
      const runs = [...hall.runs().filter(x => x.runId !== runId), r.run],
        after = St.results(event, runs, cfg),
        places = (list: SF.RallyResult[]) => new Map(St.standings(event, list, cfg).rows.map(x => [x.entryId, x])),
        was = places(hall.results()),
        now = places(after);
      return {
        before: hall.results().find(x => x.runId === runId) || null,
        after: after.find(x => x.runId === runId) || null,
        rows: St.stageResults(event, after, cfg, stage),
        moved: [...now.values()]
          .filter(x => was.get(x.entryId)?.label !== x.label)
          .map(x => ({ entryId: x.entryId, before: was.get(x.entryId)?.label || '–', after: x.label || '–' })),
        standing: now.get(old.entryId) || null
      };
    }

    return {
      hall,
      clock: time,
      timing,
      mayChange,
      rewire,
      /** something about the devices changed: the screens are drawn again */
      touch,
      virtual: !!hall.event().simulated,
      ctx,
      desk: deskAt,
      desksOf,
      laneOf,
      setLane,
      command,
      commands,
      key,
      undoKey,
      take,
      tick,
      scene,
      preview,
      say,
      checkpoint,
      retry,
      secure,
      notSaved,
      /** what is not saved is in a file */
      filed: () => !!file && inFile === asked,
      saveAgain,
      unsaved,
      saveError: () => lastError,
      saved,
      version: () => version,
      onNotices(f: (n: SF.RallyNotice[]) => void) {
        listeners.add(f);
        return () => void listeners.delete(f);
      },
      start,
      stop
    };
  }

  // What a run says about itself, apart from what the storage and the hall must have in common (RallyRecords.behind)
  const stateOf = (r: SF.RallyRunRecord) => JSON.stringify([shapeOf(r), r.accepted, r.status, !!r.base]);
  const notesOf = (r: SF.RallyRunRecord) => r.attempts.reduce((n, a) => n + a.notes.length + a.raw.filter(c => c.undone).length + (a.penalties || []).length, 0); // prettier-ignore
  const lineOf = ({ id: _id, undoneBy: _undoneBy, ...line }: SF.RallyAuditEntry) => Rec.sorted(line);
  // a desk whose car has another run in the storage than in the checkpoint
  function bringOn(d: SF.RallyDeskData, r: SF.RallyRunRecord) {
    const a = r.attempts.find(x => x.n === d.attempt),
      clear = { held: false, nextCallUs: null, practiceEndUs: null, lightAt: null, noGreenUs: null, warned: false, graceUs: null, echoUs: null, acceptUs: null }; // prettier-ignore
    if (r.accepted) Object.assign(d, clear, { state: 'Idle', entryId: null, attempt: null, lateOffer: false, calls: 0 });
    else if (r.status) {
      if (!['Finished', 'MaxTime', 'DNF'].includes(d.state)) Object.assign(d, clear, { state: r.status === 'MT' ? 'MaxTime' : r.status === 'DNF' ? 'DNF' : 'Finished', attempt: r.counting }); // prettier-ignore
    } else if (d.attempt !== null && a?.end !== 'open') Object.assign(d, clear, { state: 'Void', attempt: null });
  }
  /**
   * The checkpoint and the storage are written one after the other, and one of the two can fail: after a crash either can be behind. This puts them
   * together: of every run the one that is further on, every line of the audit trail once, and the newest event. `stored`: the event as the storage has it,
   * null when it has nothing of it, left out when the checkpoint is all there is to go by. changed: the runs the storage does not have like this;
   * unsaved: the audit lines it does not have; other: the runs of which the storage has another result, which stays (a stored run is never replaced).
   */
  function merge(c: SF.HallCheckpoint, stored?: SF.RallyHallSnapshot | null) {
    const snapshot = structuredClone(c.snapshot),
      changed: string[] = [],
      other: string[] = [];
    if (stored === undefined) return { snapshot, changed, unsaved: [] as string[], other };
    const there = structuredClone(stored),
      has = new Map((there?.runs || []).map(r => [r.runId, r])),
      taken = new Map<string, SF.RallyRunRecord>();
    snapshot.runs = snapshot.runs.map(r => {
      const s = has.get(r.runId);
      if (!s) {
        changed.push(r.runId);
        return r;
      }
      const on = !Rec.behind(s, r),
        back = !Rec.behind(r, s);
      if (on && (!back || notesOf(r) >= notesOf(s))) {
        if (!back || stateOf(r) !== stateOf(s)) changed.push(r.runId);
        return r;
      }
      if (!back) other.push(r.runId);
      taken.set(r.runId, s);
      return s;
    });
    for (const [id, r] of has)
      if (!snapshot.runs.some(x => x.runId === id)) {
        snapshot.runs.push(r);
        taken.set(id, r);
      }

    // the audit trail (a line can have another number in the storage: that one counts)
    const left = new Map<string, SF.RallyAuditEntry[]>(),
      number = new Map<string, string>(),
      undone = new Map<string, string>(),
      unsaved: SF.RallyAuditEntry[] = [];
    for (const a of there?.audit || []) left.set(lineOf(a), [...(left.get(lineOf(a)) || []), a]);
    const used = new Set(there?.audit.map(a => a.id));
    let seq = Math.max(snapshot.seq, there?.seq || 0);
    for (const a of snapshot.audit) {
      const same = left.get(lineOf(a)) || [],
        s = same.find(x => x.id === a.id) || same[0];
      if (s) {
        same.splice(same.indexOf(s), 1);
        number.set(a.id, s.id);
        if (s.undoneBy) undone.set(s.id, s.undoneBy);
      } else {
        if (used.has(a.id)) number.set(a.id, 'a' + ++seq);
        // (of a result that is not taken over: its change cannot be undone on the other one)
        if (a.runId && other.includes(a.runId)) delete a.correctionId;
        unsaved.push(a);
      }
    }
    for (const a of snapshot.audit) {
      if (a.undoneBy) a.undoneBy = number.get(a.undoneBy) || a.undoneBy;
      a.id = number.get(a.id) || a.id;
      const by = undone.get(a.id);
      if (by) a.undoneBy ??= by;
    }
    const more = [...left.values()].flat();
    snapshot.audit.push(...(there?.audit || []).filter(a => more.includes(a)));
    if (more.length && unsaved.length) snapshot.audit.sort((a, b) => a.wall - b.wall);
    snapshot.seq = seq;
    for (const a of more)
      if (a.action === 'missedStageRun' && a.runId && !snapshot.realRun.includes(a.runId)) snapshot.realRun.push(a.runId);

    // the event: that of the storage when it went on after the checkpoint, else that of the checkpoint with the cars and stages its runs need
    if (there && more.length && !unsaved.length) Object.assign(snapshot, { event: there.event, rulebook: there.rulebook });
    else if (there) {
      const { event } = snapshot;
      for (const e of there.event.entries) {
        if (event.entries.some(x => x.entryId === e.entryId) || !snapshot.runs.some(r => r.entryId === e.entryId)) continue;
        const group = event.groups.find(g => g.id === e.groupId),
          cls = there.event.classes.find(x => x.id === e.classId);
        event.entries.push({ ...e, groupId: group ? e.groupId : null });
        if (group && !group.driverIds.includes(e.driverId)) group.driverIds.push(e.driverId);
        if (cls && !event.classes.some(x => x.id === cls.id)) event.classes.push(cls);
      }
      const stages = there.event.stages.filter(s => !event.stages.some(x => x.stage === s.stage) && snapshot.runs.some(r => r.stage === s.stage)); // prettier-ignore
      if (stages.length) event.stages = [...event.stages, ...stages].sort((a, b) => a.stage - b.stage);
    }
    for (const d of snapshot.desks) {
      const r = d.entryId && taken.get(`${d.entryId}@${d.stage}`);
      if (r) bringOn(d, r);
    }
    return { snapshot, changed, unsaved: unsaved.map(a => a.id), other };
  }

  // A hall from its checkpoint, after a crash or a restart, with what the storage has of it (merge). Nobody timed the cars while the app was closed: a
  // countdown, a practice or an armed car goes back to "called", and a car that was running gets a re-run (its time can still be typed from a stopwatch).
  const STOPPED = 'the app stopped during the run';
  function resume(c: SF.HallCheckpoint, nowUs: number, wall: number, stored?: SF.RallyHallSnapshot | null) {
    const { snapshot, changed, unsaved, other } = merge(c, stored),
      hall = H.restore(snapshot, nowUs),
      ctx: SF.RallyCtx = { nowUs: Math.max(nowUs, c.snapshot.nowUs), wall, by: 'System' },
      savedAudit = snapshot.audit.length,
      cars: { stage: number; entryId: string; was: 'running' | 'waiting' }[] = [];
    if (hall.event().state === 'final') return { hall, savedAudit, cars, changed, unsaved, other };
    const busy = hall.event().stages.flatMap(s => (hall.desk(s.stage) ? [hall.desk(s.stage)] : [hall.desk(s.stage, 1), hall.desk(s.stage, 2)])).flatMap(d => (d ? [d.data] : [])); // prettier-ignore
    if (busy.some(d => !['Idle', 'CarCalled', 'Finished', 'MaxTime', 'DNF', 'Void', 'Closed'].includes(d.state))) hall.hallStop(ctx);
    for (const d of busy) {
      const entryId = d.entryId,
        at = d.lane ? { lane: d.lane } : {};
      if (!entryId) continue;
      // (the calls that were due while the app was closed are not made up for)
      if (d.nextCallUs !== null && d.nextCallUs < ctx.nowUs) d.nextCallUs = ctx.nowUs + hall.cfgOf(d.stage).run.callRepeatSec * 1e6;
      if (d.state === 'Running') {
        hall.command(d.stage, 'rerun', { reason: STOPPED, ...at }, ctx);
        cars.push({ stage: d.stage, entryId, was: 'running' });
      } else if (['Practice', 'Ready'].includes(d.state)) {
        if (d.state === 'Practice') hall.command(d.stage, 'endPractice', at, ctx);
        if (d.state === 'Ready') hall.command(d.stage, 'abort', at, ctx);
        cars.push({ stage: d.stage, entryId, was: 'waiting' });
      }
    }
    return { hall, savedAudit, cars, changed, unsaved, other };
  }

  // the announcement of the standings, as it is said
  function standingsText(s: SF.HallScene, n = 3): string {
    const top = s.standings.rows.filter(r => r.pos !== null && !r.block).slice(0, n);
    if (!top.length) return `${Fs.eventWords(s.event)}.`;
    return `Standings after stage ${s.standings.after} of ${s.standings.of}. ${top
      .map((r, i) => `${i ? '' : 'Leader, '}car ${r.no}, ${T.nameOf(s.entry(r.entryId))}${i ? `, ${T.gap(r.gapUs, s.cfg.timing).replace('+', '')} behind` : ''}`)
      .join('. ')}.`; // prettier-ignore
  }

  const api = { clock, create, merge, resume, standingsText, words, STOPPED };
  root.HallRun = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallRun: typeof HallRunLib;
