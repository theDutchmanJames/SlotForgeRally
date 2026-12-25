// Rally desk (SlotForge Rally): the state machine of one stage: a car is called, practises, waits for the lights, runs, finishes and is accepted. It has
// no clock (every call brings the time) and knows no devices: crossings and board events come in, commands for the board, the relay and the lights go
// out, with notices for the voice and the screens. The timing itself always comes from RallyRun.derive on the raw crossings.
//
// States: Idle, CarCalled, Practice, Ready, Countdown, JumpStart, Running (held after a marshal stop), Finished, MaxTime, DNF, Void, Closed.
// The run records and the audit list belong to the host (the hall); a desk on its own (a practice session, a stage test) gets a small host of its own.
//
// Choices where ENGINE-SPEC.md is silent:
// - Track power in Ready is on for a flying start and with power.mode 'always'; it goes off when the car leaves the desk.
// - With board lights a crossing before the green that must have come by then is a jump at once; a later one waits for the board's green.
// - A crossing that shows the run was over the max time before the timer fired ends it like the timer. After max time (timer, board or crossing) a
//   finish that was in time still counts until lateCrossingGraceMs after that moment was handled.
// - When a crossing that arrives late changes what a finished run was (a finish that was no finish), the desk goes back to Running.
// - The Director-only commands look at ctx.by === 'Director'.
const RallyDeskLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('./stage.js') : root.RallyStage;
  const R: typeof RallyRunLib = node ? require!('./run.js') : root.RallyRun;
  const L: typeof RallyLightsLib = node ? require!('./lights.js') : root.RallyLights;
  const K: typeof RallyCorrectionsLib = node ? require!('./corrections.js') : root.RallyCorrections;
  const U: typeof RallyUnitsLib = node ? require!('./units.js') : root.RallyUnits;
  const Rng: typeof RallyRngLib = node ? require!('./rng.js') : root.RallyRng;
  type State = SF.RallyDeskState;
  type Ctx = SF.RallyCtx;
  type Args = SF.RallyCommandArgs;
  type Why = string | null | undefined; // an error sentence, or nothing

  // the states a command is possible in (ENGINE-SPEC §3.3)
  const ALLOWED: Record<SF.RallyCommandName, State[]> = {
    call: ['Idle', 'Void'],
    skip: ['CarCalled'],
    practice: ['CarCalled'],
    endPractice: ['Practice'],
    arm: ['CarCalled', 'Practice'],
    start: ['Ready'],
    abort: ['Countdown', 'Ready'],
    restartJump: ['JumpStart'],
    stop: ['Running'],
    breakdown: ['Running', 'Ready', 'Countdown'],
    dnf: ['Running'],
    restart: ['Running', 'MaxTime', 'DNF'],
    continueRun: ['Running'],
    accept: ['Finished', 'MaxTime', 'DNF'],
    rerun: ['Finished', 'MaxTime', 'DNF', 'Running', 'Idle'],
    next: ['Idle', 'Finished'],
    note: ['Practice', 'Ready', 'Countdown', 'JumpStart', 'Running', 'Finished', 'MaxTime', 'DNF'],
    typeTime: ['CarCalled', 'Ready', 'Running', 'Finished', 'MaxTime', 'Void'],
    lateToLine: ['CarCalled', 'Practice', 'Ready'],
    undoKey: ['Practice', 'Running', 'Finished'],
    startWas: ['Running', 'Finished', 'MaxTime', 'DNF'],
    close: ['Idle'],
    reopen: ['Closed']
  };
  const NOTES = ['deslot', 'carPutBack', 'barrier', 'offTrack', 'marshalSlow', 'beamMiss', 'other'];
  const FROM = ['stopwatch', 'lapCounter', 'video', 'timeCard', 'noHardware'];
  const NO_GREEN_US = 2000000,
    LIGHTS_OFF_US = 2000000,
    STRAY_MAX = 200;
  const given = (s: unknown): s is string => typeof s === 'string' && !!s.trim();

  const fresh = (stage: number, lane?: SF.RallyLane): SF.RallyDeskData => ({
    stage,
    ...(lane ? { lane } : {}),
    state: 'Idle',
    entryId: null,
    attempt: null,
    held: false,
    power: null,
    nowUs: 0,
    wallAt0: 0,
    calls: 0,
    lateOffer: false,
    nextCallUs: null,
    practiceEndUs: null,
    lightAt: null,
    lightsOffUs: null,
    noGreenUs: null,
    warned: false,
    graceUs: null,
    echoUs: null,
    acceptUs: null,
    stray: [],
    log: []
  });

  // a host for a desk without an event: any entry may run, every run is kept in a map
  function soloHost(
    opts: { seed?: number; order?: string[] } = {}
  ): SF.RallyDeskHost & { records: Map<string, SF.RallyRunRecord>; audits: SF.RallyAuditLine[] } {
    const records = new Map<string, SF.RallyRunRecord>(),
      audits: SF.RallyAuditLine[] = [],
      order = [...(opts.order || [])];
    let stage = 0;
    return {
      records,
      audits,
      run(entryId, st) {
        stage = st;
        const id = K.runIdOf(entryId, st);
        if (!records.has(id)) records.set(id, K.newRun(entryId, st));
        return records.get(id)!;
      },
      put: run => void records.set(run.runId, run),
      audit: a => void audits.push(a),
      draw: (st, subject) => Rng.draw(opts.seed ?? 1, 'lights', st, subject),
      mayCall: () => ({ ok: true, warnings: [] }),
      called() {},
      next: () => order.find(e => !records.get(K.runIdOf(e, stage))?.status) ?? null,
      skip(_, entryId) {
        const i = order.indexOf(entryId);
        if (i >= 0 && i < order.length - 1) order.splice(i + 1, 0, ...order.splice(i, 1));
      },
      missing: () => [],
      placing: () => null
    };
  }

  function create(opts: {
    stage: SF.RallyStage;
    cfg: SF.RallyStageCfg;
    host?: SF.RallyDeskHost;
    lane?: SF.RallyLane;
    context?: 'event' | 'practice' | 'test';
    data?: SF.RallyDeskData;
  }) {
    const stage = opts.stage,
      no = stage.stage,
      host = opts.host || soloHost(),
      d: SF.RallyDeskData = opts.data ? structuredClone(opts.data) : fresh(no, opts.lane);
    let cfg = opts.cfg,
      rc = S.runCfg(cfg),
      out: SF.RallyDeskCommand[] = [],
      notices: SF.RallyNotice[] = [],
      changed = new Set<string>(),
      touched = false;

    // ---- what goes out ----
    const at = opts.lane || d.lane ? { stage: no, lane: opts.lane || d.lane } : { stage: no };
    const send = (c: SF.RallyDeskCommandBody) => void out.push({ ...c, ...at } as SF.RallyDeskCommand);
    const tell = (kind: SF.RallyNotice['kind'], more: Partial<SF.RallyNotice> = {}) =>
      void notices.push({ kind, ...at, ...(d.entryId ? { entryId: d.entryId } : {}), ...more });
    // (a power that a board switched off by itself is sent again when somebody goes on with the stage, and not when the desk does that alone)
    const power = (on: boolean, alone = false) => {
      if (d.power === on && !(on && d.powerLost && !alone)) return;
      d.power = on;
      delete d.powerLost;
      delete d.powerStopped;
      send({ cmd: 'power', on });
    };
    // the lights of this countdown are on the board (onScreen: the board did not answer when it was started, so the app counts down)
    const boardLights = () => stage.lightsBy === 'board' && !attempt()?.onScreen;
    const lights = (reds: number, green: boolean, blink = false) => {
      if (!boardLights()) send({ cmd: 'lights', reds, green, blink });
    };
    const wallAt = (us: number) => Math.round(d.wallAt0 + us / 1000);
    const see = (us: number) => {
      if (us > d.nowUs) d.nowUs = us;
    };
    const go = (s: State) => {
      d.state = s;
      touched = true;
    };
    function result(error?: Why): SF.RallyDeskOutput {
      const r: SF.RallyDeskOutput = {
        out,
        notices,
        changed: { stages: touched || out.length || changed.size ? [no] : [], runs: [...changed] }
      };
      if (error) r.error = error;
      out = [];
      notices = [];
      changed = new Set();
      touched = false;
      return r;
    }

    // ---- the run and its attempt ----
    const run = () => host.run(d.entryId!, no);
    const attempt = (): SF.RallyAttempt | null =>
      d.entryId && d.attempt !== null ? run().attempts.find(a => a.n === d.attempt) || null : null;
    const save = () => {
      const r = run();
      K.refresh(r, cfg);
      host.put(r);
      changed.add(r.runId);
      touched = true;
    };
    function newAttempt(kind: 'practice' | 'timed', us: number): SF.RallyAttempt {
      const r = run(),
        a: SF.RallyAttempt = { n: Math.max(0, ...r.attempts.map(x => x.n)) + 1, kind, raw: [], end: 'open', notes: [], wall: wallAt(us), ...(r.sim ? { sim: true } : {}) }; // prettier-ignore
      r.attempts.push(a);
      d.attempt = a.n;
      return a;
    }
    const audit = (action: string, by: string, us: number, more: Partial<SF.RallyAuditLine> = {}) =>
      host.audit({ wall: wallAt(us), by, action, stage: no, ...(d.entryId ? { entryId: d.entryId, runId: K.runIdOf(d.entryId, no) } : {}), before: null, after: null, reason: '', ...more }); // prettier-ignore
    function correct(c: SF.RallyCorrectionInput, ctx: Ctx, entryId = d.entryId!): Why {
      const r = K.apply(host.run(entryId, no), c, ctx, { cfg });
      if ('error' in r) return r.error;
      host.put(r.run);
      host.audit(r.audit);
      changed.add(r.run.runId);
      touched = true;
      return null;
    }
    const small = () => K.small(run(), cfg);

    // ---- the parts of a run ----
    function stopTimers() {
      d.nextCallUs = d.practiceEndUs = d.lightAt = d.noGreenUs = d.graceUs = d.echoUs = d.acceptUs = null;
      d.warned = false;
    }
    const maxCutUs = () => (cfg.run.power.boardMaxCut ? rc.maxUs : null);
    // the car stands at the line (or, flying, may come round)
    function setReady(us: number, alone = false) {
      stopTimers();
      d.held = false;
      d.attempt = null;
      go('Ready');
      send({ cmd: 'arm', startType: rc.startType, maxCutUs: maxCutUs() });
      power(cfg.run.power.mode === 'always' || rc.startType === 'flying', alone);
      if (rc.startType === 'flying' || rc.startType === 'manual') {
        newAttempt('timed', us).armUs = us;
        save();
      }
    }
    // the fastest lap known on this stage: of the runs so far, and of this car's own practice
    function lapKnown(): number | null {
      const own = run().attempts.filter(a => a.kind === 'practice').flatMap(a => R.practice(a, cfg).laps.map(l => l.us)), // prettier-ignore
        all = [host.bestLap?.(no) ?? null, ...own].filter((us): us is number => us !== null);
      return rc.kind !== 'p2p' && all.length ? Math.min(...all) : null;
    }
    const withLap = (a: SF.RallyAttempt) => {
      const us = lapKnown();
      if (us) a.lapUs = us;
      return a;
    };
    const jumpsSoFar = () => run().attempts.filter(a => a.jump).length;
    function countdown(us: number, onScreen = false) {
      const a = withLap(newAttempt('timed', us));
      if (onScreen && stage.lightsBy === 'board') a.onScreen = true;
      a.countdownUs = us;
      a.schedule = L.schedule(cfg.run.lights, host.draw(no, L.drawSubject(run().runId, a.n)));
      stopTimers();
      go('Countdown');
      if (cfg.run.power.mode !== 'green') power(true);
      if (boardLights()) {
        send({ cmd: 'countdown', schedule: a.schedule, onJump: L.onJump(cfg.run.jump, jumpsSoFar()), maxCutUs: maxCutUs() });
        d.noGreenUs = us + L.greenUs(a.schedule) + NO_GREEN_US;
      } else {
        d.lightAt = 0;
        lightStep(us);
      }
      save();
    }
    // the software lights: every change that is due by now
    function lightStep(us: number) {
      const a = attempt();
      if (d.lightAt === null || !a?.schedule || a.countdownUs === undefined) return;
      const steps = L.changes(a.schedule);
      while (d.lightAt !== null && d.lightAt < steps.length && a.countdownUs + steps[d.lightAt] <= us) {
        const when = a.countdownUs + steps[d.lightAt],
          last: boolean = d.lightAt === steps.length - 1;
        d.lightAt = last ? null : d.lightAt + 1;
        if (last) green(when);
        else lights(L.bulbs(a.schedule, steps[d.lightAt! - 1]).reds, false);
      }
    }
    function green(us: number) {
      const a = attempt()!;
      a.greenUs = us;
      d.noGreenUs = null;
      go('Running');
      power(true);
      lights(0, true);
      if (!boardLights()) d.lightsOffUs = us + LIGHTS_OFF_US;
      tell('green', { us });
      judge();
      save();
    }
    function jumpStart(a: SF.RallyAttempt, us: number) {
      const nth = jumpsSoFar() + 1,
        ledTo = L.jumpLeadsTo(cfg.run.jump, nth);
      a.jump = { us, ledTo };
      const sec = cfg.run.jump.penaltySec;
      if (ledTo === 'penalty') a.penalties = [...(a.penalties || []), { id: `${run().runId}/jump${a.n}`, label: 'Jump start', us: U.fromSec(sec), source: 'jump' }]; // prettier-ignore
      tell('jumpStart', { nth, ledTo, ...(ledTo === 'penalty' ? { sec } : {}) });
      audit('jumpStart', 'System', us, { after: { nth, ledTo, ...(ledTo === 'penalty' ? { penaltySec: sec } : {}) } });
      if (ledTo !== 'restart') return;
      a.end = 'jump';
      a.endWall = wallAt(us);
      stopTimers();
      d.lightsOffUs = null;
      go('JumpStart');
      if (!boardLights() && a.schedule) lights(a.schedule.reds, false, true);
      if (cfg.run.power.cutOnJump) power(false);
    }
    const deadline = (a: SF.RallyAttempt) => {
      const from = a.timing?.startUs ?? a.greenUs ?? null;
      return from === null ? null : from + rc.maxUs;
    };
    function endRun(a: SF.RallyAttempt, us: number, s: State) {
      a.endWall = wallAt(us);
      d.noGreenUs = d.lightAt = null;
      d.held = false;
      d.acceptUs = cfg.run.autoAcceptSec ? d.nowUs + U.fromSec(cfg.run.autoAcceptSec) : null;
      go(s);
    }
    function finished(a: SF.RallyAttempt) {
      a.end = 'finished';
      endRun(a, a.timing!.finishUs!, 'Finished');
      if (cfg.run.power.cutAt === 'finishAndMax') power(false);
      save();
      tellFinish();
    }
    function tellFinish() {
      const o = K.official(run(), cfg),
        p = host.placing(o),
        us = p?.us ?? o.stageUs ?? undefined;
      tell('finished', { us, ...(p ? { pos: p.pos, classPos: p.classPos, gapUs: p.gapUs ?? undefined } : {}) });
      if (p?.best === 'stage') tell('fastestOnStage', { us });
      else if (p?.best === 'class') tell('fastestInClass', { us });
    }
    // over the max time: by the timer, the board's cut, or a crossing that was too late
    function timeUp(a: SF.RallyAttempt, us: number, by: string) {
      a.cut = { us, kind: rc.atMax, why: 'maxTime', by };
      const end = deadline(a);
      cutOff(a, us, by);
      d.graceUs = d.nowUs + rc.graceUs;
      if (by !== 'timer' && end !== null && end > us) d.echoUs = end;
    }
    // ended without a finish
    function cutOff(a: SF.RallyAttempt, us: number, by: string) {
      a.timing = R.derive(a, cfg);
      a.end = a.cut!.kind;
      endRun(a, us, a.cut!.kind === 'dnf' ? 'DNF' : 'MaxTime');
      power(false);
      save();
      tell('maxTime', { why: a.cut!.why, by, status: a.cut!.kind === 'dnf' ? 'DNF' : 'MT' });
    }
    // a timed attempt with a new crossing (or a new start moment): what is it now?
    function judge() {
      const a = attempt();
      if (!a || a.kind !== 'timed') return;
      const was = a.timing,
        t = (a.timing = R.derive(a, cfg));
      if (rc.startType === 'standing' && !a.jump && t.departureUs !== undefined && ['Countdown', 'Running'].includes(d.state)) {
        // (before the green is known, a board's green cannot come before the schedule says so)
        const known = a.greenUs ?? a.countdownUs! + L.greenUs(a.schedule!);
        if (L.isJump(t.departureUs, known, cfg.run.jump.toleranceMs)) {
          jumpStart(a, t.departureUs);
          if (a.end === 'jump') return;
        }
      }
      if (d.state === 'Ready' && t.flags.includes('startMissed') && !was?.flags.includes('startMissed')) tell('startMissed');
      if (d.state === 'Ready' && t.startUs !== null) {
        go('Running');
        d.warned = false;
        tell('green', { us: t.startUs });
      }
      if (d.state === 'Running') {
        if (t.flags.includes('beamMiss') && !was?.flags.includes('beamMiss')) tell('beamMiss');
        if (t.flags.includes('noDeparture') && !was?.flags.includes('noDeparture')) tell('noDeparture');
        if (t.flags.includes('startAfterEarly') && !was?.flags.includes('startAfterEarly')) tell('startAfterEarly');
        if (t.flags.includes('lapAfterEarly') && !was?.flags.includes('lapAfterEarly')) tell('lapAfterEarly');
        if (t.flags.includes('againAfterEarly') && !was?.flags.includes('againAfterEarly')) tell('againAfterEarly');
        if (t.flags.includes('lateStart') && !was?.flags.includes('lateStart')) tell('lateStart');
        if (t.end === 'finished') finished(a);
        else if (t.end !== 'open')
          timeUp(
            a,
            a.raw.reduce((m, c) => Math.max(m, c.tUs), 0),
            'crossing'
          );
      } else if (d.state === 'Finished' && was?.end === 'finished') {
        if (t.end === 'finished') {
          a.endWall = wallAt(t.finishUs!);
          if (t.measuredUs !== was.measuredUs) touched = true;
        } else {
          a.end = 'open';
          delete a.endWall;
          d.acceptUs = null;
          go('Running');
          power(true);
        }
      }
    }

    // ---- crossings ----
    function stray(c: SF.RallyCrossing) {
      d.stray.push({ ...c });
      if (d.stray.length > STRAY_MAX) d.stray.shift();
      touched = true;
    }
    function crossing(input: SF.RallyCrossing): SF.RallyDeskOutput {
      const c: SF.RallyCrossing = { role: input.role, tUs: input.tUs, source: input.source, ...(input.lane ? { lane: input.lane } : {}), ...(input.lost ? { lost: true as const } : {}), ...(input.shared ? { shared: true as const } : {}) }; // prettier-ignore
      if (typeof c.tUs !== 'number' || !Number.isFinite(c.tUs)) return result('A crossing needs its time.');
      see(c.tUs);
      if (c.role === 'marshal') {
        marshal(c);
        return result();
      }
      // (software lights: a green that is due by the time of the crossing comes first)
      if (d.state === 'Countdown') lightStep(c.tUs);
      const a = attempt();
      if (a && (input.sim || c.source === 'sim')) a.sim = true;
      switch (d.state) {
        case 'Practice': {
          a!.raw.push(c);
          const p = R.practice(a!, cfg);
          touched = true;
          save();
          if (p.done) practiceOver(c.tUs, true);
          break;
        }
        case 'Ready':
          if (rc.startType === 'flying' || (rc.startType === 'manual' && c.source === 'keyboard')) {
            a!.raw.push(c);
            judge();
            save();
          } else {
            stray(c);
            if ((c.role === 'start' || c.role === 'lap') && c.source !== 'keyboard') tell('beamHeld');
          }
          break;
        case 'Countdown':
        case 'Running':
        case 'Finished':
          a!.raw.push(c);
          judge();
          save();
          break;
        case 'MaxTime':
        case 'DNF':
          afterMaxTime(a!, c);
          break;
        default:
          stray(c);
      }
      return result();
    }
    // the run is over its max time; a finish that was in time may still be on its way
    function afterMaxTime(a: SF.RallyAttempt, c: SF.RallyCrossing) {
      const open = d.graceUs !== null && a.cut?.why === 'maxTime';
      a.raw.push(open ? c : { ...c, late: true });
      const before = small(),
        by = a.cut?.by;
      if (open && inTime(a, 'lateFinish'))
        audit('lateFinish', 'System', d.nowUs, { before, after: small(), reason: `The finish came in after max time (${by}).` }); // prettier-ignore
      else save();
    }
    // a run that was over its max time, but has a finish that was in time after all
    function inTime(a: SF.RallyAttempt, flag = ''): boolean {
      const { cut: _, ...rest } = a;
      if (R.derive(rest, cfg).end !== 'finished') return false;
      delete a.cut;
      if (flag) a.flags = [...(a.flags || []), flag];
      a.timing = R.derive(a, cfg);
      d.graceUs = d.echoUs = null;
      finished(a);
      return true;
    }
    function marshal(c: SF.RallyCrossing) {
      send({ cmd: 'marshalAck' });
      const a = attempt(),
        ignore = cfg.run.marshalButton === 'ignore';
      // (no clock runs yet: whatever the rulebook does with a run, a press stops the start)
      if (d.state === 'Countdown' && a && !ignore) {
        a.raw.push(c);
        return stopStart(c.tUs, true);
      }
      // (every press is said: nobody may think that it was not heard)
      const rolls = d.state === 'Ready' && !!d.power; // it has power, or is on its way to the line of a flying start
      if ((d.state === 'Practice' || rolls) && !ignore) {
        stopPower();
        tell('marshalStop', { stopped: rolls ? 'ready' : 'practice' });
      }
      if (d.state !== 'Running' || !a) return stray(c);
      a.raw.push(c);
      save();
      if (ignore || d.held) return;
      // (one button for several stages with a car on them: a person says which one it was, so nobody gets max time by it)
      if (cfg.run.marshalButton === 'maxTime' && !c.shared) {
        a.cut = { us: c.tUs, kind: 'maxTime', why: 'marshal', by: 'Marshal' };
        audit('marshalStop', 'Marshal', c.tUs, { after: { status: 'MT' } });
        return cutOff(a, c.tUs, 'Marshal');
      }
      hold();
      audit('marshalStop', 'Marshal', c.tUs, { after: { held: true } });
      tell('marshalStop');
    }
    // The start lights stop, and the car waits for a new start. After the marshal the track stays without power until then.
    function stopStart(us: number, marshal: boolean) {
      const a = attempt()!;
      a.end = 'aborted';
      a.endWall = wallAt(us);
      save();
      send({ cmd: 'abortCountdown' });
      lights(0, false);
      setReady(us);
      if (!marshal) return;
      if (cfg.run.marshalButton !== 'ignore') stopPower();
      audit('marshalStop', 'Marshal', us, { after: { start: true } });
      tell('marshalStop', { stopped: 'start' });
    }
    // off while the desk goes on as it was: it comes back with the next start, or when somebody gives it back
    function stopPower() {
      if (!d.power) return;
      send({ cmd: 'power', on: false, stop: true });
      d.powerLost = d.powerStopped = touched = true;
    }
    function hold() {
      d.held = true;
      touched = true;
      power(false);
    }

    // ---- what a board reports ----
    function status(s: SF.RallyStatusEvent): SF.RallyDeskOutput {
      see(s.tUs);
      const a = attempt();
      // (what the relay really does: a safe state, a restart of the board)
      if (s.kind === 'powerOff' && d.power) d.powerLost = touched = true;
      else if (s.kind === 'powerOn' && d.powerLost) {
        delete d.powerLost;
        delete d.powerStopped;
        touched = true;
      }
      switch (s.kind) {
        case 'green':
          if (d.state === 'Countdown' && boardLights()) green(s.tUs);
          else note(s);
          break;
        case 'jump':
          if (a && !a.jump && rc.startType === 'standing' && (d.state === 'Countdown' || d.state === 'Running')) {
            jumpStart(a, s.tUs);
            save();
          } else note(s);
          break;
        case 'maxCut': {
          const from = a?.timing?.startUs ?? a?.greenUs;
          if (d.state === 'Running' && a && from !== undefined && from !== null && s.tUs > from) timeUp(a, s.tUs, 'board');
          else note(s);
          break;
        }
        case 'powerOn':
          if (a && rc.startType === 'power' && d.state === 'Running' && !a.powerSeen) {
            a.powerUs = s.tUs;
            a.powerSeen = true;
            judge();
            save();
          } else note(s);
          break;
        default:
          note(s);
      }
      return result();
    }
    // a board event that changed nothing
    function note(s: SF.RallyStatusEvent) {
      d.log.push({ kind: s.kind, tUs: s.tUs, source: s.source, state: d.state });
      if (d.log.length > STRAY_MAX) d.log.shift();
    }

    // ---- commands ----
    function practiceOver(us: number, alone = false) {
      const a = attempt()!;
      a.end = 'finished';
      a.endWall = wallAt(us);
      save();
      tell('practiceDone');
      setReady(us, alone);
    }
    function leave(alone = false) {
      stopTimers();
      d.entryId = null;
      d.attempt = null;
      d.held = false;
      d.lateOffer = false;
      d.calls = 0;
      power(cfg.run.power.mode === 'always', alone);
      go('Idle');
    }
    function callCar(entryId: string, x: Args, ctx: Ctx): Why {
      const may = host.mayCall(no, entryId, { override: x.override === true, reason: x.reason, rerun: d.state === 'Void' }, ctx);
      if ('error' in may) return may.error;
      d.entryId = entryId;
      d.attempt = null;
      d.calls = 0;
      d.lateOffer = false;
      stopTimers();
      d.nextCallUs = cfg.run.callRepeatSec ? ctx.nowUs + U.fromSec(cfg.run.callRepeatSec) : null;
      go('CarCalled');
      host.called(no, entryId, ctx);
      power(cfg.run.power.mode === 'always');
      tell('called', may.warnings.length ? { warnings: may.warnings } : {});
      changed.add(run().runId);
      return null;
    }
    const RUN: Record<SF.RallyCommandName, (x: Args, ctx: Ctx) => Why> = {
      call(x, ctx) {
        const id = d.state === 'Void' ? x.entryId || d.entryId : x.entryId;
        if (!id) return 'Which car?';
        if (d.state === 'Void' && id !== d.entryId) return 'This stage waits for a re-run of another car.';
        return callCar(id, x, ctx);
      },
      skip() {
        host.skip(no, d.entryId!);
        leave();
      },
      practice(_, ctx) {
        if (cfg.run.practice.mode === 'none') return 'There is no practice in this rulebook.';
        d.nextCallUs = null;
        go('Practice');
        newAttempt('practice', ctx.nowUs).armUs = ctx.nowUs;
        if (cfg.run.practice.mode === 'time') d.practiceEndUs = ctx.nowUs + U.fromSec(cfg.run.practice.timeSec);
        power(true);
        save();
        return null;
      },
      endPractice: (_, ctx) => practiceOver(ctx.nowUs) as undefined,
      arm(_, ctx) {
        if (d.state === 'Practice') practiceOver(ctx.nowUs);
        else setReady(ctx.nowUs);
      },
      start(x, ctx) {
        if (rc.startType === 'flying') return 'A flying start needs no start: the first crossing starts the clock.';
        if (rc.startType === 'standing') return countdown(ctx.nowUs, x.onScreen) as undefined;
        if (rc.startType === 'manual') attempt()!.manualUs = ctx.nowUs;
        else {
          withLap(newAttempt('timed', ctx.nowUs)).powerUs = ctx.nowUs;
          go('Running');
          tell('green', { us: ctx.nowUs });
        }
        power(true);
        judge();
        save();
        return null;
      },
      abort(_, ctx) {
        const a = attempt();
        if (d.state === 'Countdown') {
          stopStart(ctx.nowUs, ctx.by === 'Marshal');
          return;
        }
        if (a) {
          // (armed, but nothing happened: that was no attempt)
          const r = run();
          r.attempts = r.attempts.filter(y => y !== a);
          save();
        }
        send({ cmd: 'disarm' });
        stopTimers();
        d.attempt = null;
        d.nextCallUs = cfg.run.callRepeatSec ? ctx.nowUs + U.fromSec(cfg.run.callRepeatSec) : null;
        go('CarCalled');
        power(cfg.run.power.mode === 'always');
      },
      restartJump: (x, ctx) => countdown(ctx.nowUs, x.onScreen) as undefined,
      stop(_, ctx) {
        const a = attempt()!;
        a.stopUs = ctx.nowUs;
        judge();
        if (!stage.finishByHand) audit('stop', ctx.by, ctx.nowUs, { after: small() });
      },
      breakdown(x, ctx) {
        if (d.state === 'Countdown') {
          send({ cmd: 'abortCountdown' });
          lights(0, false);
        } else if (d.state === 'Ready') send({ cmd: 'disarm' });
        const a = attempt() || newAttempt('timed', ctx.nowUs);
        a.cut = { us: ctx.nowUs, kind: cfg.run.breakdown, why: 'breakdown', by: ctx.by, ...(given(x.reason) ? { text: x.reason } : {}) };
        cutOff(a, ctx.nowUs, ctx.by);
        audit('breakdown', ctx.by, ctx.nowUs, { after: small(), reason: x.reason || '' });
      },
      dnf(x, ctx) {
        if (ctx.by !== 'Director') return 'Only the Director can do this.';
        if (!given(x.reason)) return 'Give a reason.';
        const a = attempt()!;
        a.cut = { us: ctx.nowUs, kind: 'dnf', why: 'dnf', by: ctx.by, text: x.reason };
        cutOff(a, ctx.nowUs, ctx.by);
        audit('dnf', ctx.by, ctx.nowUs, { after: small(), reason: x.reason });
        return null;
      },
      restart(x, ctx) {
        const used = run().attempts.filter(a => a.end === 'restarted').length,
          max = cfg.run.restartsAllowed;
        if (used >= max)
          return max
            ? `This car has had its ${max === 1 ? 'restart' : max + ' restarts'} on this stage.`
            : 'The rulebook allows no restarts.';
        if (!given(x.reason)) return 'Give a reason.';
        const a = attempt()!,
          before = small();
        a.end = 'restarted';
        a.endWall = wallAt(ctx.nowUs);
        save();
        audit('restart', ctx.by, ctx.nowUs, { before, after: small(), reason: x.reason });
        setReady(ctx.nowUs);
        return null;
      },
      continueRun(_, ctx) {
        if (!d.held) return 'Not possible while Running';
        d.held = false;
        power(true);
        touched = true;
        audit('continueRun', ctx.by, ctx.nowUs, { before: { held: true }, after: { held: false } });
        return null;
      },
      accept(_, ctx) {
        // (a run with nothing to accept cannot be here, but a time that was undone can)
        const why = run().accepted ? null : correct({ kind: 'accept' }, ctx);
        if (why) return why;
        leave(ctx.by === 'System');
        return null;
      },
      rerun(x, ctx) {
        if (d.state === 'Running' && !d.held) return 'Not possible while Running';
        if (!given(x.reason)) return 'Give a reason.';
        const id = d.state === 'Idle' ? x.entryId : d.entryId;
        if (!id) return 'Which car?';
        if (d.state === 'Running') {
          const a = attempt()!;
          a.endWall = wallAt(ctx.nowUs);
        }
        const why = correct({ kind: 'void', reason: x.reason }, ctx, id);
        if (why) return why;
        stopTimers();
        d.entryId = id;
        d.attempt = null;
        d.held = false;
        go('Void');
        power(cfg.run.power.mode === 'always');
        tell('rerunGiven', { why: x.reason });
        return null;
      },
      next(x, ctx) {
        const id = host.next(no);
        if (d.state === 'Finished') {
          const why = id ? host.mayCall(no, id, {}, ctx) : null;
          if (why && 'error' in why) return why.error;
          const no_ = RUN.accept(x, ctx);
          if (no_ || !id) return no_;
        } else if (!id) return 'No car is left to run on this stage.';
        return callCar(id!, {}, ctx);
      },
      note(x, ctx) {
        if (!NOTES.includes(x.kind as string)) return 'This kind of note is not known.';
        const a = attempt();
        if (!a) return 'There is no run to put this note on yet.';
        const from = a.timing?.startUs ?? a.greenUs,
          live = d.state === 'Running' && from !== undefined && from !== null;
        a.notes.push({
          kind: x.kind as SF.RallyNote['kind'],
          text: x.text || '',
          wall: ctx.wall,
          by: ctx.by,
          ...(live ? { atUs: Math.max(0, ctx.nowUs - from) } : {})
        });
        save();
        return null;
      },
      typeTime(x, ctx) {
        if (!given(x.reason)) return 'Give a reason.';
        if (typeof x.us !== 'number' || !Number.isInteger(x.us) || x.us <= 0) return 'Give a time.';
        if (x.from !== undefined && !FROM.includes(x.from)) return 'Where does this time come from?';
        let a = d.state === 'CarCalled' || d.state === 'Void' ? null : attempt();
        if (!a) a = newAttempt('timed', ctx.nowUs);
        if (a.end === 'open') {
          a.timing = R.derive(a, cfg);
          a.end = 'finished';
        }
        if (d.state === 'Ready') send({ cmd: 'disarm' });
        if (a.endWall === undefined) a.endWall = ctx.wall;
        K.refresh(run(), cfg);
        const why = correct({ kind: 'typeTime', value: { us: x.us, from: x.from || 'stopwatch' }, reason: x.reason }, ctx);
        if (why) return why;
        stopTimers();
        endRun(attempt()!, ctx.nowUs, run().status === 'MT' ? 'MaxTime' : 'Finished');
        attempt()!.endWall = ctx.wall;
        if (cfg.run.power.cutAt === 'finishAndMax') power(false);
        tellFinish();
        return null;
      },
      lateToLine(x, ctx) {
        if (!d.lateOffer) return 'The car has not been called often enough for this.';
        const sec = cfg.penalties.lateToLineSec;
        if (!sec) return 'The rulebook has no penalty for this.';
        const why = correct({ kind: 'penalty', value: { sec, label: 'Late to the line', source: 'lateToLine' }, reason: x.reason || `Called ${d.calls + 1} times`, wholeRun: true }, ctx); // prettier-ignore
        if (why) return why;
        d.lateOffer = false;
        return null;
      },
      // the last press of the backup key was wrong: it stays with the crossings, but never counts
      undoKey(_, ctx) {
        const c = lastKey(),
          a = attempt();
        if (!c || !a) return 'There is no key press to take back.';
        if (d.state === 'Finished' && run().corrections.length) return 'This run has been corrected: correct its time instead.';
        c.undone = true;
        if (d.state === 'Practice') save();
        else {
          judge();
          // (it was the start of the clock)
          if (d.state === 'Running' && a.timing!.startUs === null) {
            d.warned = false;
            go('Ready');
          }
          save();
        }
        audit('undoKey', ctx.by, ctx.nowUs, { before: { role: c.role } });
        return null;
      },
      // the first crossing after the green: a late start, or a lap whose start beam missed the car; after an early departure: its start again, or a lap
      // (it can be said again until the run is accepted)
      startWas(x, ctx) {
        const a = attempt();
        const first = a && R.firstOf(a, cfg);
        if (x.was !== 'start' && x.was !== 'lap')
          return first?.p2p ? 'Was it its start, or not?' : first?.early ? 'Was it the start, or a lap?' : 'Was it a late start, or a lap?';
        if (!a || !first) return 'This run has no late first crossing.';
        if (a.startWas === x.was) return 'That is how it counts already.';
        if (run().corrections.some(c => c.attempt === a.n)) return 'This run has been corrected: change it in the run detail.';
        const before = small();
        a.startWas = x.was;
        if (d.state === 'Running' || d.state === 'Finished') judge();
        else if (a.cut?.why !== 'maxTime' || !inTime(a)) a.timing = R.derive(a, cfg);
        save();
        audit('startWas', ctx.by, ctx.nowUs, { before, after: small(), reason: first.p2p ? `After the early start it crossed the start line again: ${x.was === 'start' ? 'that was its start, and its time runs from there' : 'that was not its start, and its time runs from the green'}` : first.early ? `After the early start its next crossing was ${x.was === 'lap' ? 'a lap' : 'the start'}` : x.was === 'lap' ? 'The start beam missed the car: its first crossing was a lap' : 'It was a late start' }); // prettier-ignore
        return null;
      },
      close(x, ctx) {
        const left = host.missing(no);
        if (left.length && !x.force) return `${left.length === 1 ? '1 car has' : left.length + ' cars have'} no result on this stage yet.`;
        if (left.length) audit('close', ctx.by, ctx.nowUs, { after: { missing: left }, reason: x.reason || '' });
        go('Closed');
        send({ cmd: 'disarm' });
        d.power = null;
        power(false);
        return null;
      },
      reopen(x, ctx) {
        go('Idle');
        audit('reopen', ctx.by, ctx.nowUs, { reason: x.reason || '' });
      }
    };
    // the last press of the backup key in this attempt, unless a sensor saw the car after it
    function lastKey(): SF.RallyCrossing | null {
      const last = attempt()
        ?.raw.filter(c => c.role !== 'marshal' && !c.undone)
        .pop();
      return last && last.source === 'keyboard' ? last : null;
    }
    function clockOf(ctx: Ctx) {
      see(ctx.nowUs);
      d.wallAt0 = ctx.wall - ctx.nowUs / 1000;
    }
    function command(name: SF.RallyCommandName, args: Args | null | undefined, ctx: Ctx): SF.RallyDeskOutput {
      const from = ALLOWED[name];
      if (!from) return result('This command is not known.');
      if (!from.includes(d.state)) return result(`Not possible while ${d.state}`);
      clockOf(ctx);
      const why = RUN[name](args || {}, ctx);
      return why ? result(why) : result();
    }
    // the whole hall stops: no power, no countdown; a car that runs is held (its clock goes on)
    function hallStop(ctx: Ctx): SF.RallyDeskOutput {
      clockOf(ctx);
      if (d.state === 'Countdown') RUN.abort({}, ctx);
      if (d.state === 'Running') d.held = true;
      d.power = null;
      power(false);
      touched = true;
      return result();
    }

    // the track of this stage without power until somebody goes on with it
    function powerOff(ctx: Ctx): SF.RallyDeskOutput {
      clockOf(ctx);
      d.power = null;
      power(false);
      touched = true;
      return result();
    }

    // ---- timers ----
    // every timer that is set: its name and moment
    function timers(): SF.RallyDeskTimer[] {
      const t: SF.RallyDeskTimer[] = [],
        add = (name: SF.RallyDeskTimer['name'], us: number | null | undefined) => us !== null && us !== undefined && t.push({ name, us }),
        a = attempt();
      if (d.state === 'CarCalled') add('callRepeat', d.nextCallUs);
      if (d.state === 'Practice') add('practiceEnd', d.practiceEndUs);
      if (d.state === 'Countdown') {
        if (d.lightAt !== null && a?.schedule) add('lights', a.countdownUs! + L.changes(a.schedule)[d.lightAt]);
        add('noGreen', d.noGreenUs);
      }
      if (d.state === 'Running' && a) {
        const end = deadline(a);
        if (end !== null) {
          if (!d.warned && cfg.run.maxWarnBeforeSec) add('maxWarn', Math.max(end - rc.maxUs, end - U.fromSec(cfg.run.maxWarnBeforeSec)));
          add('maxTime', end + 1); // (a finish at exactly the max time is a finish)
        }
      }
      if (d.state === 'MaxTime' || d.state === 'DNF') {
        add('lateGrace', d.graceUs);
        add('maxTimeEcho', d.echoUs);
      }
      if (['Finished', 'MaxTime', 'DNF'].includes(d.state)) add('autoAccept', d.acceptUs);
      add('lightsOff', d.lightsOffUs);
      return t.sort((x, y) => x.us - y.us);
    }
    const nextDue = () => timers()[0] || null;
    // fires the first timer when it is due
    function fire(nowUs: number): SF.RallyDeskOutput | null {
      const t = nextDue();
      if (!t || t.us > nowUs) return null;
      const a = attempt();
      see(t.us);
      switch (t.name) {
        case 'callRepeat':
          d.calls++;
          d.nextCallUs = t.us + U.fromSec(cfg.run.callRepeatSec);
          if (d.calls >= 2 && cfg.penalties.lateToLineSec) d.lateOffer = true;
          tell('calledAgain', { nth: d.calls, ...(d.lateOffer ? { lateOffer: true } : {}) });
          break;
        case 'practiceEnd':
          practiceOver(t.us, true);
          break;
        case 'lights':
          lightStep(t.us);
          break;
        case 'noGreen':
          d.noGreenUs = null;
          tell('noGreen');
          break;
        case 'maxWarn':
          d.warned = true;
          tell('maxTimeWarning', { us: deadline(a!)! - t.us });
          break;
        case 'maxTime':
          // (the grace starts when the timer really ran, so a slow computer costs no car its time)
          see(nowUs);
          timeUp(a!, t.us - 1, 'timer');
          break;
        case 'lateGrace':
          d.graceUs = null;
          break;
        case 'maxTimeEcho':
          d.echoUs = null;
          d.log.push({ kind: 'maxCut', tUs: t.us, source: 'timer', state: d.state });
          break;
        case 'autoAccept':
          d.acceptUs = null;
          RUN.accept({}, { nowUs: t.us, wall: wallAt(t.us), by: 'System' });
          break;
        case 'lightsOff':
          d.lightsOffUs = null;
          lights(0, false);
      }
      return result();
    }
    function tick(nowUs: number): SF.RallyDeskOutput {
      const all: SF.RallyDeskOutput = { out: [], notices: [], changed: { stages: [], runs: [] } };
      for (let r = fire(nowUs); r; r = fire(nowUs)) {
        all.out.push(...r.out);
        all.notices.push(...r.notices);
        all.changed.stages = [...new Set([...all.changed.stages, ...r.changed.stages])];
        all.changed.runs = [...new Set([...all.changed.runs, ...r.changed.runs])];
      }
      see(nowUs);
      return all;
    }

    // ---- what the screens show ----
    function view(nowUs: number): SF.RallyDeskView {
      const a = attempt(),
        t = a && a.kind === 'timed' ? a.timing || R.derive(a, cfg) : null,
        p = a && a.kind === 'practice' ? R.practice(a, cfg) : null,
        r = d.entryId ? run() : null,
        o = r ? K.official(r, cfg) : null;
      const from = p ? p.startUs : (t?.startUs ?? null),
        over = a && a.end !== 'open',
        clockUs = over ? (o?.measuredUs ?? t?.measuredUs ?? null) : from === null ? null : Math.max(0, nowUs - from);
      const lights_ = a?.schedule && a.countdownUs !== undefined && ['Countdown', 'JumpStart'].includes(d.state) ? L.bulbs(a.schedule, nowUs - a.countdownUs) : { reds: 0, green: d.lightsOffUs !== null }; // prettier-ignore
      const deadlineUs = d.state === 'Running' && a ? deadline(a) : null;
      return {
        ...at,
        state: d.state,
        held: d.held,
        entryId: d.entryId,
        runId: r ? r.runId : null,
        attempt: a ? a.n : null,
        jumps: r ? jumpsSoFar() : 0,
        clockUs,
        lap: p ? p.laps.length + 1 : t ? t.laps.length + 1 : 0,
        laps: p ? cfg.run.practice.laps : rc.laps,
        timing: t,
        practice: p,
        result: o,
        lights: lights_,
        lightsOnScreen: !boardLights(),
        power: d.powerLost ? false : d.power,
        maxTimeUs: rc.maxUs,
        leftUs: deadlineUs === null ? null : Math.max(0, deadlineUs - nowUs),
        lateOffer: d.lateOffer,
        calls: d.calls,
        expected: t?.expected ?? null,
        commands: (Object.keys(ALLOWED) as SF.RallyCommandName[]).filter(c => ALLOWED[c].includes(d.state) && canDo(c))
      };
    }
    // the commands of this state that are not refused by the rules anyway (for the buttons)
    function canDo(c: SF.RallyCommandName): boolean {
      if (c === 'practice') return cfg.run.practice.mode !== 'none';
      if (c === 'start') return rc.startType !== 'flying';
      if (c === 'continueRun') return d.held;
      if (c === 'rerun') return d.state !== 'Running' || d.held;
      if (c === 'lateToLine') return d.lateOffer;
      if (c === 'undoKey') return !!lastKey();
      if (c === 'startWas') return !!attempt() && !!R.firstOf(attempt()!, cfg) && !run().corrections.some(x => x.attempt === d.attempt);
      if (c === 'restart') return run().attempts.filter(a => a.end === 'restarted').length < cfg.run.restartsAllowed;
      return true;
    }
    // the crossings of the run on the desk with their verdicts, for the run detail and the stage test
    const crossings = (): SF.RallyCrossing[] => {
      const a = attempt();
      return a ? R.verdicts(a, cfg) : [];
    };
    // other settings (the event or the stage was edited): from the next crossing on
    function setCfg(next: SF.RallyStageCfg) {
      cfg = next;
      rc = S.runCfg(next);
    }

    return {
      stage,
      data: d,
      host,
      crossing,
      status,
      command,
      hallStop,
      powerOff,
      nextDue,
      fire,
      tick,
      view,
      crossings,
      setCfg,
      snapshot: (): SF.RallyDeskData => structuredClone(d)
    };
  }

  const api = { ALLOWED, NOTES, FROM, create, soloHost };
  root.RallyDesk = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyDesk: typeof RallyDeskLib;
