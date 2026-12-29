// The SlotForge Rally boards of this computer: the logic between their links (rallylink.ts) and the rally engine (ENGINE-SPEC §1), without a page.
// Boards are known by their uid, so another USB socket or port number changes nothing. Every event stage has at most one source, a board and a slot on it.
//
//   const B = RallyBoards.create({ onCrossing, onStatus, onHint });
//   B.add(link)                         a link for an open port; the board is recognised when it says HELLO
//   B.setSource(3, { uid, slot: 2 })    stage 3 is timed by slot 2 of that board;  B.setStage(3, setup): how the stage starts and ends
//                                       (two cars at once: { uid, slot: 2, lane2: 3 }, a slot for each lane, so each has its own lights, relay and max time)
//   B.command(cmd)                      a command of the engine's desk (SF.RallyDeskCommand) for the stage's board
//   B.tick()                            at least every 50 ms: keep-alives, silent boards, a countdown for a sketch that has none
//   const J = RallyBoards.connect(B, hall, { onOutput, other });   the boards and a RallyHall together: see connect()
//
// onCrossing gets crossing({ stage, role, lane?, tUs, source: 'board:<id>' }), onStatus status({ stage, kind, tUs, source }); tUs is on the PC clock.
// All events of one run are put on the PC clock with one offset and one rate, taken at its first event: differences of tUs within a run are the board's own
// differences times its rate, not touched by USB delays or by a better estimate halfway. The offset is a whole µs, and the step from one moment that
// counts (a pass, the green, the power) to the next is rounded once: a time is exactly the sum of its laps, whenever the run began.
const RallyBoardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const K: typeof RallyLinkLib = typeof module !== 'undefined' ? require!('./rallylink.js') : root.RallyLink;
  type Link = ReturnType<typeof K.createLink>;
  type Setup = SF.RallyBoardStageSetup;
  type Command = SF.RallyDeskCommand;
  type Countdown = Extract<Command, { cmd: 'countdown' }>;

  // USB chips on Arduinos, their copies and ESP32 boards: a new port with one of these may be a Rally board
  const USB_VENDORS: Record<number, string> = { 0x2341: 'Arduino', 0x2a03: 'Arduino', 0x1a86: 'CH340', 0x10c4: 'CP210x', 0x0403: 'FTDI' };
  const CUT_MARGIN_MS = 200,
    SILENT_MS = 1500,
    HUSH_MS = 380, // (a board says something four times a second)
    GO_LATE_MS = 2500, // (a green this much later than planned does not come any more)
    ON_WAY_MS = 50,
    LEFT_MS = 600000; // (how long a board without a port is remembered with the run on it)

  // the next free letter for a new board
  const nextLetter = (used: Iterable<string | null>) => {
    const u = new Set(used);
    return Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').find(l => !u.has(l)) || 'Z';
  };
  const newUid = (random: () => number = Math.random) =>
    Math.max(1, Math.floor(random() * 0x100000000))
      .toString(16)
      .toUpperCase()
      .padStart(8, '0');

  // The board's own cut at max time: after how long on the board's clock, how much later, and why not when it cannot (then the app cuts alone).
  // It can only cut a run it sees begin: not one that the engine's own lights start, nor one that starts with a power that is on already, nor one that
  // starts at a beam the board does not know as such. And its timer goes to an hour: a longer max time is the app's.
  const MAX_CUT_MS = 3600000,
    MAX_ADD_MS = 5000;
  type NoCut = '' | 'start' | 'lights' | 'power' | 'long';
  function cutOf(s: Setup, maxCutUs: number | null, factor = 1): { maxMs: number; addMs: number; why: NoCut } {
    const at = s.startType === 'standing' ? s.clockFrom === 'departure' : s.startType === 'flying',
      addMs = s.cutMarginMs ?? CUT_MARGIN_MS,
      ms = Math.ceil((maxCutUs || 0) / 1000 / factor),
      // (an hour on a board whose clock runs a little fast: the rest goes with the margin)
      over = Math.max(0, ms - MAX_CUT_MS),
      why: NoCut =
        s.startElsewhere && at
          ? 'start'
          : s.startType === 'standing' && s.boardLights === false
            ? 'lights'
            : s.startType !== 'standing' && s.startType !== 'flying' && s.power === 'always'
              ? 'power'
              : (maxCutUs || 0) > MAX_CUT_MS * 1000 || addMs + over > MAX_ADD_MS
                ? 'long'
                : '';
    return why || s.boardCut === false ? { maxMs: 0, addMs, why } : { maxMs: Math.min(MAX_CUT_MS, ms), addMs: addMs + over, why };
  }
  // ARM for a stage: what begins and ends the run on the board, for its own max-time cut. factor: PC time per board time
  function armFor(s: Setup, maxCutUs: number | null, o: { factor?: number } = {}): SF.RallyBoardArm {
    const p2p = s.type === 'pointToPoint',
      standing = s.startType === 'standing',
      line = p2p ? 's' : 'l',
      beg = standing ? (s.clockFrom === 'departure' ? line : 'g') : s.startType === 'flying' ? line : 'p';

    // The board ends a run by itself only at a finish of its own, from point to point. Without a finish (fin=-) its max time stays armed until the app says
    // STOP, and the power at the finish is the app's.
    // - A lap line: the board would count every pulse, also the second one of a car, a ghost and the departure, which the engine leaves out (blackout,
    //   shortest lap). It would then be done too soon and drop its cut at max time, with the car still driving.
    // - A stage with a beam somewhere else: the finish on this slot may be another stage's.
    const ends = p2p && !s.mapped;
    const { maxMs, addMs } = cutOf(s, maxCutUs, o.factor || 1);
    return {
      beg,
      fin: ends ? 'f' : '-',
      n: 1,
      maxMs,
      addMs,
      cut: maxMs > 0,
      powerOffAtFinish: ends && (s.powerOffAtFinish ?? true),
      waitForGo: standing && s.boardLights !== false
    };
  }
  // START for the engine's schedule: reds an interval apart, then the wait, then green. The board has five reds: with more, the wait after the fifth is
  // longer, so the green comes at the engine's own moment
  function startFor(s: Setup, c: Pick<Countdown, 'schedule' | 'onJump'>, slot?: SF.RallyBoardSlot): SF.RallyBoardStart {
    const { reds, intervalMs, delayMs } = c.schedule,
      start = slot && (slot.inputs.start || slot.inputs.lap1);
    return {
      style: 'G',
      reds: Math.min(5, reds),
      stepMs: intervalMs,
      holdMs: delayMs + Math.max(0, reds - 5) * intervalMs,
      // (a board that stops the countdown by itself always cuts the power with it. When the rulebook leaves the power on, the board only reports the jump, and
      // sync() stops its lights)
      jump: s.jumpToleranceMs || s.startElsewhere ? '-' : c.onJump === 'abort' && s.cutOnJump !== false ? 'a' : 'r',
      // (a beam that counts when it clears: the car stands on it)
      jumpEdge: start && start.edge === 'c' ? 'c' : 'b',
      power: s.power === 'always' ? '-' : s.power === 'green' ? 'g' : 'n'
    };
  }
  // what the board needs to know of a stage, from the engine's settings for it (hall.cfgOf(stage))
  function setupOf(cfg: SF.RallyStageCfg): Setup {
    const s = cfg.stage,
      run = cfg.run,
      p2p = s.startFinish;
    return {
      type: p2p ? 'pointToPoint' : s.type,
      startType: run.startType,
      clockFrom: run.standingClockFrom,
      boardCut: run.power.boardMaxCut,
      powerOffAtFinish: p2p && run.power.cutAt === 'finishAndMax',
      power: run.power.mode,
      boardLights: s.lightsBy === 'board',
      jumpToleranceMs: run.jump.toleranceMs,
      cutOnJump: run.power.cutOnJump,
      ignoreMarshal: run.marshalButton === 'ignore',
      parallel: s.type === 'crossover' && s.crossoverMode === 'parallel'
    };
  }
  // the engine's role and lane of a beam
  function roleOf(role: SF.RallyBoardInRole, twoLanes: boolean): Pick<SF.RallyBoardCrossing, 'role' | 'lane'> {
    if (role === 'lap1' || role === 'lap2') return twoLanes ? { role: 'lap', lane: role === 'lap2' ? 2 : 1 } : { role: 'lap' };
    return { role };
  }

  type Listener = {
    onCrossing?: (c: SF.RallyBoardCrossing) => void;
    onStatus?: (s: SF.RallyBoardStatus) => void;
    onHint?: (h: SF.RallyBoardHint) => void;
  };
  type Options = Listener & {
    now?: () => number;
    random?: () => number;
    onKnown?: (k: SF.RallyBoardKnown) => void; // (something to keep about a board changed)
    known?: SF.RallyBoardKnown[];
    sources?: Record<number, SF.RallyBoardSource>;
  };
  function create(o: Options = {}) {
    const now = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    // a slot of a board that is connected
    type SlotState = {
      // how this run's board times go to the PC clock: the last moment that counted, on both (us, pcUs). By lane when two cars share the pins, else 0; a beam
      // on another board has that board's own (its uid and start)
      anchors: Map<number | string, { us: number; pcUs: number; factor: number }>;
      timing: Set<number>; // two cars on one group of pins: the lanes with a run (the board itself is not armed then)
      lastAt: number;
      power: boolean | null; // the relay, as the last command or the board said (null: none, or not known)
      told: boolean | null; // as the board's Q line last said
      byPower: boolean; // armed to begin with the power: its RB is the time
      cutOn: boolean;
      phase: 'idle' | 'armed' | 'countdown' | 'running'; // as far as the app has told the board and heard from it
      goBy: number; // when the green of the countdown must have been heard (now(); Infinity: no countdown on the board)
      jumpStops: boolean; // the board ends the countdown on a jump by itself
      stopped: boolean; // a marshal stop holds the slot until P 1 or CLR
      lit: boolean; // lamps of the last run may still burn
      lent: string | null; // what its lamps were told last while it was of no stage (lightrepeat.ts)
      asked: boolean; // START is on its way: the board has not said yet that it counts down
      since: number; // when the desk last armed the slot or started its lights (now()): a pass of before is not of this run
      off: boolean; // the board switched the power off on its own, or with a command that does: look whether the engine wants it on
      // the countdown the app runs itself for a sketch without one
      app: { steps: { at: number; f: () => void }[]; goAt: number; t0: number; abort: boolean; jumped: boolean } | null;
    };
    type Unit = {
      n: number;
      uid: string | null; // as it last said it (the link forgets it when the port is closed)
      link: Link;
      slots: SlotState[];
      silent: boolean;
      pingAt: number;
      check: boolean;
      pinsOf: number;
      off: () => void;
    };
    const units: Unit[] = [],
      known = new Map<string, SF.RallyBoardKnown>((o.known || []).map(k => [k.uid, k])),
      sources = new Map<number, SF.RallyBoardSource>(Object.entries(o.sources || {}).map(([s, x]) => [Number(s), { ...x }])),
      setups = new Map<number, Setup>(),
      wanted = new Map<string, boolean>(), // the power as the engine last asked for it, per stage (and lane)
      // boards whose port is closed: where they were, by uid. One that kept running (an ESP32) sends the times of the meantime when its port is open again
      left = new Map<string, { at: number; memory: SF.RallyBoardMemory; slots: SlotState[] }>(),
      listeners = new Set<Listener>([o]);
    let count = 0;
    const sayCrossing = (c: SF.RallyBoardCrossing) => listeners.forEach(l => l.onCrossing && l.onCrossing(c)),
      sayStatus = (x: SF.RallyBoardStatus) => listeners.forEach(l => l.onStatus && l.onStatus(x)),
      sayHint = (h: SF.RallyBoardHint) => listeners.forEach(l => l.onHint && l.onHint(h));

    const freshSlot = (): SlotState => ({
      anchors: new Map(),
      timing: new Set(),
      lastAt: -Infinity,
      power: null,
      told: null,
      byPower: false,
      cutOn: false,
      phase: 'idle',
      goBy: Infinity,
      jumpStops: false,
      stopped: false,
      lit: false,
      lent: null,
      asked: false,
      since: -Infinity,
      off: false,
      app: null
    });
    const uidOf = (u: Unit) => (u.link.version ? u.link.version.uid : null);
    const unitOf = (uid: string) => units.find(u => u.link.connected && uidOf(u) === uid);
    const stageOf = (uid: string | null, slot: number) => {
      for (const [stage, s] of sources) if (uid && s.uid === uid && (s.slot === slot || s.lane2 === slot)) return stage;
      return null;
    };
    // the stages that have this beam from another slot or board than their own
    const lentTo = (uid: string | null, slot: number, role: string) =>
      [...sources].filter(([, s]) => s.far?.some(f => f.uid === uid && f.slot === slot && f.role === role)).map(([stage]) => stage);
    // two cars at once with a slot for each lane: whose slot it is, and what the board has to know of one lane (a lap loop of its own)
    const perLane = (stage: number) => !!setups.get(stage)?.parallel && !!sources.get(stage)?.lane2,
      laneOf = (stage: number, slot: number): SF.RallyLane | undefined =>
        perLane(stage) ? (sources.get(stage)!.lane2 === slot ? 2 : 1) : undefined,
      slotFor = (stage: number, lane?: number) => (lane === 2 && perLane(stage) ? sources.get(stage)!.lane2! : sources.get(stage)!.slot),
      setupFor = (stage: number): Setup | undefined =>
        perLane(stage) ? { ...setups.get(stage)!, type: 'lapLoop', parallel: false } : setups.get(stage),
      wantKey = (stage: number, lane?: number) => stage + (lane ? '/' + lane : '');
    const feeds = (uid: string | null) =>
      [...sources]
        .filter(([, s]) => s.uid === uid)
        .map(([stage]) => stage)
        .sort((a, b) => a - b);
    // the letter people see; two boards with the same letter are told apart by their uid
    const sourceName = (u: Unit) => {
      const v = u.link.version;
      const twin = v && v.id && units.some(x => x !== u && x.link.version && x.link.version.id === v.id);
      return 'board:' + ((v && ((!twin && v.id) || v.uid)) || 'new' + u.n);
    };
    const labelOf = (id: string | null, name: string, uid: string | null) =>
      name || (id ? 'Board ' + id : uid ? 'Board ' + uid : 'New Rally board');
    const hint = (kind: SF.RallyBoardHint['kind'], u: Unit, text: string, more: Partial<SF.RallyBoardHint> = {}) =>
      sayHint({ kind, uid: uidOf(u), text, ...more });
    const keep = (u: Unit, more: Partial<SF.RallyBoardKnown> = {}) => {
      const v = u.link.version;
      if (!v || !v.uid) return;
      const old = known.get(v.uid),
        k: SF.RallyBoardKnown = { ...(old || {}), uid: v.uid, board: v.board, id: v.id, name: u.link.name, ...more };
      if (JSON.stringify(old) === JSON.stringify(k)) return;
      known.set(v.uid, k);
      if (o.onKnown) o.onKnown(k);
    };
    const slotLayout = (u: Unit, slot: number) => {
      const uid = uidOf(u),
        lay = u.link.layout || (uid && known.has(uid) ? known.get(uid)!.layout : null);
      return lay ? lay.slots[slot - 1] : undefined;
    };
    const tUs = (ms: number) => Math.round(ms * 1000);

    // ---- from a board to the engine ----
    // (µs)
    // (home: the slot of the stage, when the beam is on another one. The slots of one board have one clock; another board gets a mapping of its own)
    function pcTime(u: Unit, e: SF.RallyBoardEvent, shared: boolean, home = { u, slot: e.slot }) {
      const x = home.u.slots[home.slot - 1],
        st = home.u.link.slots[home.slot - 1],
        key =
          home.u !== u ? `${uidOf(u)}#${e.boot}` : shared && e.type === 'pass' ? (e.role === 'lap2' ? 2 : e.role === 'lap1' ? 1 : 0) : 0,
        busy = (!!st && ['armed', 'countdown', 'running'].includes(st.state)) || x.timing.size > 0;
      // (between runs, practice laps: a new start of the mapping after a pause)
      if (!busy && e.at - x.lastAt > 30000) x.anchors.clear();
      x.lastAt = e.at;
      let a = x.anchors.get(key);
      if (!a) x.anchors.set(key, (a = { us: e.boardUs, pcUs: tUs(e.at), factor: u.link.clock.factor() }));
      const pcUs = a.pcUs + Math.round((e.boardUs - a.us) * a.factor);
      // (what is no time of a run, like a second pulse or the marshal's button, does not cut a lap in two)
      if (e.type === 'pass' || e.type === 'green' || (e.type === 'begin' && x.byPower)) Object.assign(a, { us: e.boardUs, pcUs });
      return pcUs;
    }
    // a beam or a button of a stage that has its lights and power on another slot, or on another board
    function onFar(u: Unit, e: SF.RallyBoardEvent, stage: number) {
      const role = 'role' in e ? e.role : 'marshal',
        src = sources.get(stage)!,
        hu = src.uid === uidOf(u) ? u : unitOf(src.uid),
        x = hu && hu.slots[src.slot - 1],
        input = slotLayout(u, e.slot)?.inputs[role];
      if (e.type === 'held')
        hint(e.on ? 'held' : 'clear', u, e.on ? `A car stands on ${role}` : `${role} is clear`, { stage, role: e.role });
      if (e.type === 'double') hint('double', u, `${role}: a second pulse inside the blackout`, { stage, role: e.role });
      if (e.type !== 'pass' && !(e.type === 'marshal' && e.on)) return;
      if (e.type === 'pass' && x && e.at < x.since + (x.asked ? ON_WAY_MS : 0)) return;
      const beam =
        e.type === 'marshal'
          ? { role: 'marshal' as const }
          : roleOf(e.role, setups.get(stage)?.type === 'crossover' || e.role === 'lap2' || !!slotLayout(u, e.slot)?.inputs.lap2);
      // (the board with the lights of the stage is away: the pass still counts)
      const t = x ? pcTime(u, e, false, { u: hu!, slot: src.slot }) : tUs(e.at);
      sayCrossing({
        stage,
        ...beam,
        tUs: t,
        source: sourceName(u),
        ...(input ? { input: input.pin } : {}),
        ...(hu !== u && uidOf(u) ? { uid: uidOf(u)! } : {})
      });
    }
    function onEvent(u: Unit, e: SF.RallyBoardEvent) {
      const lent = e.type === 'marshal' ? 'marshal' : 'role' in e ? e.role : '',
        others = lent ? lentTo(e.uid, e.slot, lent) : [];
      for (const n of others) onFar(u, e, n);
      // (a beam that times another stage is not one of this slot's stage; a marshal's button does cut the power of this slot too)
      if (others.length && lent !== 'marshal') return;
      const stage = stageOf(e.uid, e.slot),
        x = u.slots[e.slot - 1];
      if (stage === null || !x) return;
      // (it was on the way, or on the board, while the desk went on to another run)
      // (a time on the PC clock is late by the way of a message: until the board says that it counts down, what comes just after Start was before it)
      if (e.type === 'countdown') x.asked = false;
      if (e.at < x.since + (x.asked ? ON_WAY_MS : 0) && ['pass', 'green', 'jump', 'maxTime', 'begin', 'finish'].includes(e.type)) return;
      const source = sourceName(u),
        t = pcTime(u, e, !!setupFor(stage)?.parallel);
      const lane = laneOf(stage, e.slot);
      const status = (kind: SF.RallyBoardStatus['kind']) => sayStatus({ stage, kind, ...(lane ? { lane } : {}), tUs: t, source });
      const pin = 'role' in e ? slotLayout(u, e.slot)?.inputs[e.role]?.pin : slotLayout(u, e.slot)?.inputs.marshal?.pin;
      const cross = (c: Pick<SF.RallyBoardCrossing, 'role' | 'lane'>) =>
        sayCrossing({ stage, ...c, tUs: t, source, ...(pin ? { input: pin } : {}) });
      const setup = setups.get(stage),
        lay = slotLayout(u, e.slot);
      switch (e.type) {
        case 'pass': {
          appJump(u, stage, x, e, t);
          // (the slot says which lane, whatever its lap line is called on the board)
          if (lane) cross(e.role === 'lap1' || e.role === 'lap2' ? { role: 'lap', lane } : { role: e.role, lane });
          else cross(roleOf(e.role, (setup && setup.type === 'crossover') || e.role === 'lap2' || !!(lay && lay.inputs.lap2)));
          return;
        }
        case 'marshal':
          if (!e.on) {
            hint('marshalUp', u, 'The marshal button is released', { stage });
            return;
          }
          // (the board has done this already, before its Q line tells)
          const start = x.phase === 'countdown' && (!lay || lay.mb === 'cut');
          if (!lay || lay.mb === 'cut') {
            x.stopped = x.lit = true;
            if (x.power) x.power = false;
            if (x.phase === 'countdown') x.phase = 'idle';
            hint('marshalStop', u, `The marshal stopped stage ${stage}`, { stage });
          }
          // (two cars on one stage: both desks, unless each lane has a button of its own)
          if (lane && slotLayout(u, slotFor(stage, 3 - lane))?.inputs.marshal) cross({ role: 'marshal', lane });
          else if (setup && setup.parallel) {
            cross({ role: 'marshal', lane: 1 });
            cross({ role: 'marshal', lane: 2 });
          } else cross({ role: 'marshal' });
          // (a desk that lets the press pass still waits for a green that does not come)
          if (start) sayStatus({ stage, kind: 'countdownLost', by: 'marshal', ...(lane ? { lane } : {}), tUs: t, source });
          return;
        case 'green':
          x.phase = 'running';
          return void status('green');
        case 'jump':
          if (x.jumpStops) {
            x.phase = 'idle';
            x.off = true;
            if (x.power) x.power = false;
          }
          return void status('jump');
        case 'begin':
          x.phase = 'running';
          if (x.byPower) status('powerOn');
          return;
        case 'finish':
          x.phase = 'idle';
          return;
        case 'maxTime':
          x.phase = 'idle';
          x.lit = true;
          if (x.cutOn) status('maxCut');
          return;
        case 'double':
          hint('double', u, `${e.role}: a second pulse inside the blackout`, { stage, role: e.role });
          return;
        case 'held':
          hint(e.on ? 'held' : 'clear', u, e.on ? `A car stands on ${e.role}` : `${e.role} is clear`, { stage, role: e.role });
          return;
        // (countdown: the engine started it itself)
      }
    }
    // the board has no countdown any more, or never had it (its safe state, a restart, a START it refused or did not hear): the desk goes back to ready
    // instead of waiting for a green that does not come
    function countdownLost(u: Unit, only?: number) {
      u.slots.forEach((x, i) => {
        if (x.phase !== 'countdown' || (only !== undefined && only !== i)) return;
        x.phase = 'idle';
        x.goBy = Infinity;
        const stage = stageOf(uidOf(u), i + 1);
        if (stage === null) return;
        const lane = laneOf(stage, i + 1);
        hint('countdownLost', u, `Stage ${stage}: the start lights on the board stopped. Start again`, { stage });
        sayStatus({ stage, kind: 'countdownLost', ...(lane ? { lane } : {}), tUs: tUs(now()), source: sourceName(u) });
      });
    }
    // the relay of a slot went on or off
    function sayPower(u: Unit, stage: number, slot: number, on: boolean) {
      const lane = laneOf(stage, slot),
        // (two cars on one relay: off is off for both, and on says nothing about which of them it is for)
        lanes = lane ? [lane] : !setups.get(stage)?.parallel ? [undefined] : on ? [] : ([1, 2] as const);
      for (const l of lanes)
        sayStatus({ stage, ...(l ? { lane: l } : {}), kind: on ? 'powerOn' : 'powerOff', tUs: tUs(now()), source: sourceName(u) });
    }
    function onMessage(u: Unit, m: SF.RallyBoardMessage) {
      if ('seq' in m) return onEvent(u, m);
      const uid = uidOf(u);
      switch (m.type) {
        case 'hello': {
          const k = uid ? known.get(uid) : undefined,
            was = uid && !u.uid ? left.get(uid) : undefined;
          u.uid = uid;
          if (k && k.ppm !== undefined) u.link.clock.seed(k.ppm);
          if (was) {
            left.delete(uid!);
            if (now() - was.at > LEFT_MS) return;
            u.slots = was.slots;
            u.link.resume(was.memory);
          }
          return;
        }
        case 'ready':
          keep(u);
          u.check = true;
          // (the pins: once after every start of the board)
          if (u.pinsOf !== u.link.boot || !u.link.layout) {
            u.pinsOf = u.link.boot;
            void u.link.readLayout();
          }
          return;
        case 'layout':
          // (an empty board does not wipe what the app remembers of it: "Put the pins back")
          if (m.layout.slots.some(s => Object.keys(s.inputs).length + Object.keys(s.outputs).length)) keep(u, { layout: m.layout });
          return;
        case 'restart':
          countdownLost(u);
          // (its relays are off now: the desk has to know that)
          u.slots.forEach((s, i) => {
            const stage = s.power ? stageOf(uid, i + 1) : null;
            if (stage !== null) sayPower(u, stage, i + 1, false);
          });
          u.slots.forEach(s => Object.assign(s, freshSlot()));
          hint('restart', u, `${label(u)} restarted`);
          for (const slot of m.lost) {
            const stage = stageOf(uid, slot);
            if (stage !== null) hint('runLost', u, `${label(u)} restarted: the run on stage ${stage} is lost`, { stage });
          }
          return;
        case 'state': {
          const stage = stageOf(uid, m.state.slot),
            x = u.slots[m.state.slot - 1],
            was = x ? x.told : null;
          if (!x) return;
          x.power = x.told = m.state.power;
          if (stage === null || was === null || x.power === null || was === x.power || (x.power && x.byPower) || m.state.cause === 'test')
            return;
          sayPower(u, stage, m.state.slot, x.power);
          return;
        }
        case 'safe':
          hint('safe', u, m.on ? `${label(u)} is in its safe state: power off, reds on` : `${label(u)} is back from its safe state`);
          if (!m.on) return;
          for (const [i, x] of u.slots.entries()) {
            const stage = x.phase === 'running' ? stageOf(uid, i + 1) : null;
            if (stage !== null)
              hint('checkRun', u, `Stage ${stage}: the board switched the power off during the run, check this run`, { stage });
          }
          countdownLost(u);
          return;
        case 'noisy': {
          const own = stageOf(uid, m.slot),
            name = K.IN_ROLES.find((r: { key: string; label: string }) => r.key === m.role)?.label || m.role;
          for (const stage of new Set([...lentTo(uid, m.slot, m.role), ...(own === null ? [] : [own])]))
            hint(m.on ? 'noisy' : 'quiet', u, m.on ? `Stage ${stage}, ${name}: this sensor keeps switching. Check its wire and the light on it` : `Stage ${stage}, ${name}: the sensor is quiet again`, { stage, role: m.role }); // prettier-ignore
          return;
        }
        case 'gone':
        case 'error':
          if (m.type === 'error' && !/^edges lost/.test(m.text)) {
            hint('refused', u, m.text);
            if (/^refused: safe/.test(m.text)) countdownLost(u);
            return;
          }
          for (const [stage, src] of [...sources].sort((a, b) => a[0] - b[0])) {
            if (src.uid !== uid && !src.far?.some(f => f.uid === uid)) continue;
            const { slot, lane2 } = src,
              home = src.uid === uid ? u : unitOf(src.uid),
              busy = [slot, lane2].some(
                n => n && ['armed', 'countdown', 'running', 'finished'].includes(home?.link.slots[n - 1]?.state || '')
              );
            if (busy) hint('checkRun', u, `Stage ${stage}: a pass may be missing, check this run`, { stage });
          }
          return;
      }
    }
    const label = (u: Unit) => labelOf(u.link.version ? u.link.version.id : null, u.link.name, uidOf(u));

    // ---- from the engine to a board ----
    // the countdown by the app, for an older sketch without START: the lights by L, a jump judged from the passes
    function appCountdown(u: Unit, slot: number, stage: number, setup: Setup, c: Countdown) {
      const x = u.slots[slot - 1],
        L = u.link,
        t0 = now(),
        // (the engine judges a jump by itself then: its tolerance, or a start seen by another box)
        quiet = !!setup.jumpToleranceMs || !!setup.startElsewhere,
        reds = Math.min(5, c.schedule.reds),
        lane = laneOf(stage, slot),
        goAt = t0 + Math.max(0, c.schedule.reds - 1) * c.schedule.intervalMs + c.schedule.delayMs,
        steps = Array.from({ length: reds }, (_, i) => ({
          at: t0 + i * c.schedule.intervalMs,
          f: () => void L.send(K.C.lights(slot, String(i + 1)))
        }));
      if (setup.power !== 'always') L.send(K.C.power(slot, setup.power !== 'green'));
      steps.push({
        at: goAt,
        f: () => {
          if (setup.power === 'green') L.send(K.C.power(slot, true));
          L.send(K.C.lights(slot, 'G'));
          sayStatus({ stage, kind: 'green', ...(lane ? { lane } : {}), tUs: tUs(goAt), source: sourceName(u) });
        }
      });
      x.app = { steps, goAt, t0, abort: c.onJump === 'abort', jumped: quiet };
      appSteps(x);
    }
    function appSteps(x: SlotState) {
      while (x.app && x.app.steps.length && x.app.steps[0].at <= now()) x.app.steps.shift()!.f();
    }
    function appJump(u: Unit, stage: number, x: SlotState, e: SF.RallyBoardEvent & { role?: SF.RallyBoardInRole }, t: number) {
      const a = x.app;
      if (!a || a.jumped || !['start', 'lap1', 'lap2'].includes(e.role || '') || t < tUs(a.t0) || t >= tUs(a.goAt)) return;
      a.jumped = true;
      if (a.abort) {
        x.app = null;
        if (setups.get(stage)?.cutOnJump !== false) u.link.send(K.C.power(e.slot, false));
        u.link.send(K.C.lights(e.slot, 'S'));
      }
      const lane = laneOf(stage, e.slot);
      sayStatus({ stage, kind: 'jump', ...(lane ? { lane } : {}), tUs: t, source: sourceName(u) });
    }

    function command(c: Command): SF.RallyBoardAnswer {
      // (off for the marshal: the engine wants it on, and restorePower() gives it back)
      if (c.cmd === 'power' && !c.stop) wanted.set(wantKey(c.stage, c.lane), c.on);
      const src = sources.get(c.stage),
        u = src && unitOf(src.uid);
      if (!src) return { ok: false, text: `Stage ${c.stage} is not timed by a Rally board` };
      if (!u) return { ok: false, text: 'The board is not connected' };
      if (!u.link.sketch().usable) return { ok: false, text: 'This board needs a newer SlotForge Rally' };
      const L = u.link,
        slot = slotFor(c.stage, c.lane),
        x = u.slots[slot - 1];
      if (!x) return { ok: false, text: `The board has no slot ${slot}` };
      const setup: Setup = setupFor(c.stage) || { type: 'lapLoop', startType: 'standing' };
      const put = (line: string): SF.RallyBoardAnswer => {
        const r = L.send(line);
        return r === 'sent' || r === 'held'
          ? { ok: true, text: line }
          : { ok: false, text: r === 'closed' ? 'The board is not connected' : 'The board does not answer now' };
      };
      const relay = (on: boolean) => {
        if (x.power !== null) x.power = on;
        if (on) x.stopped = false;
      };
      const clear = () => {
        x.app = null;
        x.phase = 'idle';
        x.stopped = x.lit = false;
        x.off = true;
        relay(false);
        return put(K.C.clear(slot));
      };
      const arm = (maxCutUs: number | null, appStart = !L.has('start')) => {
        // (a marshal stop is over when the desk goes on: the board wants to hear that)
        if (x.stopped) clear();
        // (a restart: the board still counts down or times the run that the desk has ended, and takes no ARM until that is over. STOP leaves the power as it is,
        // and a board that has nothing to stop does nothing)
        if (['countdown', 'running'].includes(x.phase) || ['countdown', 'running'].includes(L.slots[slot - 1]?.state || ''))
          put(K.C.stop(slot));
        const a = armFor(setup, maxCutUs, { factor: L.clock.factor() });
        x.anchors.clear();
        x.timing.clear();
        x.app = null;
        x.byPower = a.beg === 'p';
        x.cutOn = !!a.cut;
        x.phase = 'armed';
        x.since = now();
        x.asked = false;
        x.lit = false;
        // (without its own countdown the board never sees a go)
        if (appStart) a.waitForGo = false;
        return put(K.C.arm(slot, a));
      };
      if (setup.parallel && c.cmd !== 'power') {
        if (c.cmd === 'arm' || c.cmd === 'disarm') {
          const key = c.lane || 0;
          x.anchors.delete(key);
          if (c.cmd === 'arm') x.timing.add(key);
          else x.timing.delete(key);
        }
        if (c.cmd === 'countdown')
          return {
            ok: false,
            text: 'Two cars at once with one group of pins: the start lights are on the screen. Give lane 2 a group of pins of its own for lights and power per lane'
          };
        return { ok: true, text: '' };
      }
      switch (c.cmd) {
        case 'arm':
          return arm(c.maxCutUs);
        case 'countdown': {
          // (ARM again: after a jump the board wants it, and else it changes nothing)
          // (a sketch without a countdown, or one that cannot wait as long as this one has to: the app counts down)
          const st = startFor(setup, c, slotLayout(u, slot)),
            byApp = !L.has('start') || (st.holdMs || 0) > K.holdLimit(L.sketch().fw),
            a = arm(c.maxCutUs, byApp);
          if (!a.ok) return a;
          if (byApp) {
            appCountdown(u, slot, c.stage, setup, c);
            return { ok: true, text: K.DEGRADE.start };
          }
          x.phase = 'countdown';
          x.asked = true;
          x.goBy = now() + c.schedule.reds * c.schedule.intervalMs + c.schedule.delayMs + GO_LATE_MS;
          x.lit = true;
          x.jumpStops = st.jump === 'a';
          if (st.power !== '-') relay(st.power === 'n');
          return put(K.C.start(slot, st));
        }
        case 'power': {
          const on = c.on || (!!setup.parallel && [1, 2].some(l => wanted.get(c.stage + '/' + l)));
          relay(on && !c.stop);
          if (c.stop) x.off = false;
          return put(K.C.power(slot, on && !c.stop));
        }
        case 'lights':
          x.lit = c.green || c.reds > 0;
          // (blinking reds after a jump: the board shows them all)
          return put(K.C.lights(slot, c.green ? 'G' : c.blink ? 'S' : String(Math.min(5, c.reds))));
        case 'abortCountdown':
          x.app = null;
          x.phase = 'idle';
          x.lit = x.off = true;
          relay(false);
          return put(K.C.abort(slot));
        case 'disarm':
          x.anchors.clear();
          x.byPower = false;
          return clear();
        case 'marshalAck': // (the power stays off until 'power' on, which ends the stop on the board too)
          return { ok: true, text: '' };
      }
    }
    // The lamps of a slot that is of no stage show the lights of one somewhere else (lightrepeat.ts). true: the board says that it does.
    // (lit: the stage that gets this slot after that begins with putting them out, in sync())
    function lamps(uid: string, slot: number, state: string): boolean {
      const u = unitOf(uid),
        x = u?.slots[slot - 1],
        is = u?.link.slots[slot - 1],
        silentMs = u?.link.health().silentMs ?? Infinity;
      // (a board that is quiet for a moment would get it later, perhaps after the slot got a stage)
      if (!u || !x || stageOf(uid, slot) !== null || u.link.safe || silentMs > HUSH_MS || is?.cause === 'test') return false;
      // (what a hall left behind that was closed with a car at the start)
      if (['armed', 'countdown', 'running'].includes(is?.state || '')) {
        u.link.send(K.C.clear(slot));
        return false;
      }
      if (x.lent === state && is?.lights === state) return true;
      x.lent = state;
      x.lit = state !== '0';
      u.link.send(K.C.lights(slot, state));
      return false;
    }
    // the slot and its board follow what became of the desk: after the commands of an Output, with the desk as it is then. The engine has no command for
    // these: a run that ended for the engine and not for the board, a jump only the engine saw, lamps of the last run, a power the board switched off itself
    function sync(stage: number, desk: { lane?: number; state: SF.RallyDeskState; held: boolean }) {
      const src = sources.get(stage),
        u = src && unitOf(src.uid),
        slot = src ? slotFor(stage, desk.lane) : 0,
        lane = src && laneOf(stage, slot),
        x = u && u.slots[slot - 1];
      if (!u || !x || setupFor(stage)?.parallel) return;
      const put = (l: string) => void u.link.send(l);
      if (desk.state === 'JumpStart' && (x.app || (['countdown', 'running'].includes(x.phase) && !x.jumpStops))) {
        x.app = null;
        x.phase = 'idle';
        x.lit = true;
        if (setups.get(stage)?.cutOnJump === false) {
          // (ABORT cuts the power; STOP leaves it, and puts the lamps out)
          put(K.C.stop(slot));
          put(K.C.lights(slot, 'S'));
          // (a jump just before the green: the board may have switched on already, while the engine did not)
          if (!wanted.get(wantKey(stage, lane)) && x.power !== null) {
            x.power = false;
            put(K.C.power(slot, false));
          }
        } else {
          x.off = true;
          if (x.power) x.power = false;
          put(K.C.abort(slot));
        }
      }
      // (after max time the board's own timer may go on: its cut is told as well)
      if (['Finished', 'Idle', 'CarCalled', 'Practice', 'Void', 'Closed'].includes(desk.state)) {
        if (x.phase !== 'idle') {
          x.phase = 'idle';
          put(K.C.stop(slot));
        }
        if (x.lit && !x.stopped && desk.state !== 'Finished') {
          x.lit = false;
          put(K.C.lights(slot, '0'));
        }
      }
      // the rulebook lets a marshal press pass: the board did not know that
      const pass = !!setups.get(stage)?.ignoreMarshal && desk.state !== 'Countdown';
      if (x.stopped && (pass || (desk.state === 'Running' && !desk.held))) x.off = true;
      if (x.off && (!x.stopped || pass || desk.state === 'Running') && desk.state !== 'JumpStart') {
        x.off = false;
        if (x.power === false && wanted.get(wantKey(stage, lane))) restorePower(stage);
      }
    }
    // the power as the engine wants it, after the board switched it off by itself (a marshal press in practice, the safe state)
    // (two cars at once: of each lane that wants it)
    function restorePower(stage: number): SF.RallyBoardAnswer {
      const lanes = perLane(stage)
          ? ([1, 2] as const).filter(l => wanted.get(wantKey(stage, l)))
          : wanted.get(String(stage))
            ? [undefined]
            : [],
        said = lanes.map(lane => command({ cmd: 'power', stage, ...(lane ? { lane } : {}), on: true }));
      return said.find(r => !r.ok) || said[0] || { ok: false, text: 'This stage has no power now' };
    }

    // ---- the boards ----
    function add(link: Link) {
      const u: Unit = {
        n: ++count,
        uid: null,
        link,
        slots: Array.from({ length: 4 }, freshSlot),
        silent: false,
        pingAt: -Infinity,
        check: false,
        pinsOf: 0,
        off: () => {}
      };
      u.off = link.on(m => onMessage(u, m));
      units.push(u);
      return () => {
        u.off();
        const memory = u.uid && link.memory();
        if (memory) left.set(u.uid!, { at: now(), memory, slots: u.slots.map(x => ({ ...x, app: null })) });
        const i = units.indexOf(u);
        if (i >= 0) units.splice(i, 1);
      };
    }
    // a new board gets the next free letter and a uid of its own; a known one only a name or a letter when asked
    async function welcome(link: Link, name?: string) {
      if (!link.version) return { ok: false, text: 'the board has not said hello' };
      const letters = [...units.map(u => (u.link.version ? u.link.version.id : null)), ...[...known.values()].map(k => k.id)];
      const a = await link.identify({
        letter: link.version.id || nextLetter(letters),
        uid: link.version.uid || newUid(o.random),
        ...(name === undefined ? {} : { name })
      });
      const u = units.find(x => x.link === link);
      if (a.ok && u) keep(u);
      return a;
    }
    function instances(): SF.RallyBoardInstance[] {
      const out = units.map(u => {
        const v = u.link.version,
          uid = uidOf(u),
          h = u.link.health(),
          sketch = u.link.sketch();
        return {
          key: uid || 'new:' + u.n,
          uid,
          label: label(u),
          board: u.link.board(),
          connected: u.link.connected,
          sketch,
          feeds: feeds(uid),
          degraded: v ? sketch.missing.map(f => K.DEGRADE[f]) : [],
          health: { silentMs: h.silentMs, replyMs: h.replyMs, errors: h.errors, ppm: h.ppm, ppmSure: h.ppmSure }
        };
      });
      // the boards the app knows and that are not here
      for (const k of known.values())
        if (!out.some(i => i.uid === k.uid))
          out.push({
            key: k.uid,
            uid: k.uid,
            label: labelOf(k.id, k.name, k.uid),
            board: k.board,
            connected: false,
            sketch: K.sketchState(null, []),
            feeds: feeds(k.uid),
            degraded: [],
            health: { silentMs: null, replyMs: null, errors: 0, ppm: k.ppm ?? null, ppmSure: false }
          });
      return out;
    }
    // two boards that are both called "A": the app asks to rename one
    const sameLetters = () => {
      const seen = new Map<string, string[]>();
      for (const u of units) {
        const v = u.link.version;
        if (v && v.id) seen.set(v.id, [...(seen.get(v.id) || []), v.uid || 'new:' + u.n]);
      }
      return [...seen].filter(([, l]) => l.length > 1).map(([id, uids]) => ({ id, uids }));
    };

    // ---- which slot times which stage ----
    // what stands in the way: the stage has another source, or the slot times another stage (the app asks first)
    const conflict = (stage: number, s: SF.RallyBoardSource) => {
      const has = sources.get(stage),
        other = [s.slot, s.lane2].map(n => (n ? stageOf(s.uid, n) : null)).find(n => n !== null && n !== stage) ?? null;
      return {
        source: has && (has.uid !== s.uid || has.slot !== s.slot || has.lane2 !== s.lane2) ? { ...has } : null,
        stage: other !== null && other !== stage ? other : null
      };
    };
    function setSource(stage: number, s: SF.RallyBoardSource | null) {
      if (!s) return void sources.delete(stage);
      for (const n of [s.slot, s.lane2]) {
        const other = n ? stageOf(s.uid, n) : null;
        if (other !== null) sources.delete(other);
      }
      sources.set(stage, { uid: s.uid, slot: s.slot, ...(s.lane2 ? { lane2: s.lane2 } : {}), ...(s.far?.length ? { far: s.far } : {}) });
    }

    function tick() {
      const t = now();
      for (const u of units) {
        const L = u.link;
        if (!L.connected) continue;
        u.uid ||= uidOf(u); // (a new board gets its number later)
        if (t - u.pingAt >= K.KEEPALIVE_MS) {
          u.pingAt = t;
          L.keepalive();
          if (L.clock.sure()) {
            const uid = uidOf(u),
              ppm = Math.round(L.clock.ppm()),
              k = uid ? known.get(uid) : null;
            if (k && (k.ppm === undefined || Math.abs(k.ppm - ppm) >= 5)) keep(u, { ppm });
          }
        }
        const h = L.health(),
          silent = !!L.version && h.silentMs !== null && h.silentMs > SILENT_MS;
        if (silent !== u.silent) {
          u.silent = silent;
          hint(silent ? 'silent' : 'back', u, silent ? `${label(u)} does not answer` : `${label(u)} answers again`);
        }
        u.slots.forEach(appSteps);
        // (heard the board since, and no green: a page that stood still for a while first gets to read what is waiting)
        u.slots.forEach((x, i) => x.phase === 'countdown' && t > x.goBy && L.lastDataAt > x.goBy && countdownLost(u, i));
        // (back on the line: a power that the engine switched off in the meantime)
        if (u.check && L.settled()) {
          u.check = false;
          for (const stage of feeds(uidOf(u))) {
            if (setupFor(stage)?.parallel) continue;
            for (const lane of perLane(stage) ? ([1, 2] as const) : [undefined]) {
              const st = L.slots[slotFor(stage, lane) - 1];
              if (st && st.power && st.cause !== 'test' && wanted.get(wantKey(stage, lane)) === false)
                command({ cmd: 'power', stage, ...(lane ? { lane } : {}), on: false });
            }
          }
        }
      }
    }
    // PINS.txt for the sketch download of a board
    function pinsFor(uid: string, stageNames: Record<number, string> = {}, date?: string) {
      const u = unitOf(uid),
        k = known.get(uid),
        lay = (u && u.link.layout) || (k && k.layout);
      if (!lay || !k) return null;
      const stages = lay.slots.map((_, i) => {
        const s = stageOf(uid, i + 1);
        return s === null
          ? undefined
          : `Stage ${s}${stageNames[s] ? ' ' + stageNames[s] : ''}${sources.get(s)!.lane2 ? ` lane ${sources.get(s)!.lane2 === i + 1 ? 2 : 1}` : ''}`;
      });
      return K.pinsText(lay, { board: k.board, id: k.id, name: k.name, uid, stages, date });
    }

    return {
      add,
      welcome,
      instances,
      sameLetters,
      linkOf: (uid: string) => (unitOf(uid) || { link: null }).link,
      known: () => [...known.values()],
      remember: (k: SF.RallyBoardKnown) => void known.set(k.uid, { ...known.get(k.uid), ...k }),
      forget: (uid: string) => {
        known.delete(uid);
        left.delete(uid);
        for (const s of feeds(uid)) sources.delete(s);
      },
      sources: () => Object.fromEntries(sources) as Record<number, SF.RallyBoardSource>,
      sourceOf: (stage: number) => sources.get(stage) || null,
      stageOf,
      conflict,
      setSource,
      hasStage: (stage: number) => setups.has(stage),
      setStage: (stage: number, s: Setup) => void setups.set(stage, { ...s }),
      command,
      lamps,
      sync,
      restorePower,
      wantsPower: (stage: number) => [undefined, 1, 2].some(l => wanted.get(wantKey(stage, l))),
      listen(l: Listener) {
        listeners.add(l);
        return () => void listeners.delete(l);
      },
      tick,
      pinsFor
    };
  }

  // The boards and a hall together: what the boards see goes to the hall, what the hall answers goes to the boards. Every other input of the hall (the desk's
  // buttons, a DS, the keyboard) goes through the same apply(), so its commands reach the board too.
  //   J.command(stage, name, args, ctx)   hall.command, applied      J.apply(output)   an Output of the hall from somewhere else
  //   J.tick()                            both ticks, at least every 50 ms
  // onOutput gets every Output (notices, changed); other gets the commands for stages without a board; onRefused a command the board did not take.
  type Hall = ReturnType<typeof RallyHall.create>;
  function connect(
    B: ReturnType<typeof create>,
    first: Hall,
    o: {
      now?: () => number;
      onOutput?: (r: SF.RallyDeskOutput) => void;
      other?: (c: Command) => void;
      onRefused?: (c: Command, why: string) => void;
    } = {}
  ) {
    const now = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    let hall = first;
    function apply<T extends SF.RallyDeskOutput>(r: T): T {
      for (const c of r.out) {
        if (c.cmd === 'arm' || c.cmd === 'countdown' || !B.hasStage(c.stage)) B.setStage(c.stage, setupOf(hall.cfgOf(c.stage)));
        if (!B.sourceOf(c.stage)) {
          if (o.other) o.other(c);
          continue;
        }
        const a = B.command(c);
        if (!a.ok && o.onRefused) o.onRefused(c, a.text);
      }
      for (const stage of new Set([...r.changed.stages, ...r.out.map(c => c.stage)])) {
        const desks = hall.desk(stage) ? [hall.desk(stage)] : [hall.desk(stage, 1), hall.desk(stage, 2)];
        for (const d of desks) if (d) B.sync(stage, d.data);
      }
      if (o.onOutput) o.onOutput(r);
      return r;
    }
    const setHall = (h: Hall) => {
      hall = h;
      for (const s of h.event().stages) B.setStage(s.stage, setupOf(h.cfgOf(s.stage)));
    };
    setHall(first);
    const off = B.listen({ onCrossing: c => void apply(hall.crossing(c)), onStatus: s => void apply(hall.status(s)) });
    return {
      apply,
      command: (stage: number, name: SF.RallyCommandName, args: SF.RallyCommandArgs | null, ctx: SF.RallyCtx) =>
        apply(hall.command(stage, name, args, ctx)),
      tick() {
        B.tick();
        return apply(hall.tick(Math.round(now() * 1000)));
      },
      setHall,
      stop: off
    };
  }

  const api = { USB_VENDORS, CUT_MARGIN_MS, SILENT_MS, nextLetter, newUid, cutOf, armFor, startFor, setupOf, roleOf, create, connect };
  root.RallyBoards = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyBoards: typeof RallyBoardsLib;
