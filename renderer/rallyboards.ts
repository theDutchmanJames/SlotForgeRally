// The SlotForge Rally boards of this computer: the logic between their links (rallylink.ts) and the rally engine (ENGINE-SPEC §1), without a page.
// Boards are known by their uid, so another USB socket or port number changes nothing. Every event stage has at most one source, a board and a slot on it.
//
//   const B = RallyBoards.create({ onCrossing, onStatus, onHint });
//   B.add(link)                         a link for an open port; the board is recognised when it says HELLO
//   B.setSource(3, { uid, slot: 2 })    stage 3 is timed by slot 2 of that board;  B.setStage(3, setup): how the stage starts and ends
//   B.command(cmd)                      an engine command ('arm', 'countdown', 'power' ...) for the stage's board
//   B.tick()                            at least every 50 ms: keep-alives, silent boards, a countdown for a sketch that has none
//
// onCrossing gets crossing({ stage, role, lane?, tUs, source: 'board:<id>' }), onStatus status({ stage, kind, tUs, source }); tUs is on the PC clock.
// All events of one run are put on the PC clock with one offset and one rate, taken at its first event: differences of tUs within a run are the board's own
// differences times its rate, not touched by USB delays or by a better estimate halfway.
const RallyBoardsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const K: typeof RallyLinkLib = typeof module !== 'undefined' ? require!('./rallylink.js') : root.RallyLink;
  type Link = ReturnType<typeof K.createLink>;
  type Setup = SF.RallyBoardStageSetup;
  type Command = SF.RallyBoardCommand;

  // USB chips on Arduinos, their copies and ESP32 boards: a new port with one of these may be a Rally board
  const USB_VENDORS: Record<number, string> = { 0x2341: 'Arduino', 0x2a03: 'Arduino', 0x1a86: 'CH340', 0x10c4: 'CP210x', 0x0403: 'FTDI' };
  const CUT_MARGIN_MS = 200,
    SILENT_MS = 1500;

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

  // ARM for a stage: what begins and ends the run on the board, for its own max-time cut. factor: PC time per board time
  function armFor(s: Setup, maxCutUs: number, o: { factor?: number; slot?: SF.RallyBoardSlot } = {}): SF.RallyBoardArm {
    const inputs = o.slot ? o.slot.inputs : {},
      p2p = s.type === 'pointToPoint' || (s.type === 'longLoop' && !!inputs.start && !!inputs.finish),
      standing = s.startType === 'standing',
      line = p2p ? 's' : 'l',
      beg = standing ? (s.clockFrom === 'departure' ? line : 'g') : s.startType === 'power' ? 'p' : line;
    // laps at the line after the run began; a car that starts behind the line passes it once more, when the clock runs already
    const laps = s.type === 'crossover' ? 2 * (s.laps || 1) : s.type === 'longLoop' ? 1 : s.laps || 1,
      n = p2p ? 1 : laps + ((beg === 'g' || beg === 'p') && s.standingLine !== 'past' ? 1 : 0);
    const maxMs = Math.min(3600000, Math.ceil(maxCutUs / 1000 / (o.factor || 1)));
    return {
      beg,
      fin: n > 255 ? '-' : p2p ? 'f' : 'l',
      n: n > 255 ? 1 : n,
      maxMs,
      addMs: s.cutMarginMs ?? CUT_MARGIN_MS,
      cut: s.boardCut !== false && maxMs > 0,
      powerOffAtFinish: s.powerOffAtFinish ?? p2p,
      waitForGo: standing
    };
  }
  // START for the engine's schedule: reds an interval apart, then the wait, then green. The board has five reds: of more, the first ones are left out
  function startFor(
    s: Setup,
    c: { schedule: { reds: number; intervalMs: number; delayMs: number }; onJump: 'abort' | 'continue' }
  ): SF.RallyBoardStart {
    return {
      style: 'G',
      reds: Math.min(5, c.schedule.reds),
      stepMs: c.schedule.intervalMs,
      holdMs: c.schedule.delayMs,
      jump: c.onJump === 'abort' ? 'a' : 'r',
      jumpEdge: s.onTheBeam ? 'c' : 'b',
      power: s.power === 'always' ? '-' : s.power === 'green' ? 'g' : 'n'
    };
  }
  // the engine's role and lane of a beam
  function roleOf(role: SF.RallyBoardInRole, twoLanes: boolean): Pick<SF.RallyBoardCrossing, 'role' | 'lane'> {
    if (role === 'lap1' || role === 'lap2') return twoLanes ? { role: 'lap', lane: role === 'lap2' ? 2 : 1 } : { role: 'lap' };
    return { role };
  }

  type Options = {
    now?: () => number;
    random?: () => number;
    onCrossing?: (c: SF.RallyBoardCrossing) => void;
    onStatus?: (s: SF.RallyBoardStatus) => void;
    onHint?: (h: SF.RallyBoardHint) => void;
    onKnown?: (k: SF.RallyBoardKnown) => void; // (something to keep about a board changed)
    known?: SF.RallyBoardKnown[];
    sources?: Record<number, SF.RallyBoardSource>;
  };
  function create(o: Options = {}) {
    const now = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    // a slot of a board that is connected
    type SlotState = {
      anchor: { us: number; pc: number; factor: number } | null; // how this run's board times go to the PC clock
      lastAt: number;
      power: boolean | null;
      byPower: boolean; // armed to begin with the power: its RB is the time
      cutOn: boolean;
      // the countdown the app runs itself for a sketch without one
      app: { steps: { at: number; f: () => void }[]; goAt: number; t0: number; abort: boolean; jumped: boolean } | null;
    };
    type Unit = { n: number; link: Link; slots: SlotState[]; silent: boolean; pingAt: number; off: () => void };
    const units: Unit[] = [],
      known = new Map<string, SF.RallyBoardKnown>((o.known || []).map(k => [k.uid, k])),
      sources = new Map<number, SF.RallyBoardSource>(Object.entries(o.sources || {}).map(([s, x]) => [Number(s), { ...x }])),
      setups = new Map<number, Setup>();
    let count = 0;

    const freshSlot = (): SlotState => ({ anchor: null, lastAt: -Infinity, power: null, byPower: false, cutOn: false, app: null });
    const uidOf = (u: Unit) => (u.link.version ? u.link.version.uid : null);
    const unitOf = (uid: string) => units.find(u => u.link.connected && uidOf(u) === uid);
    const stageOf = (uid: string | null, slot: number) => {
      for (const [stage, s] of sources) if (uid && s.uid === uid && s.slot === slot) return stage;
      return null;
    };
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
      o.onHint && o.onHint({ kind, uid: uidOf(u), text, ...more });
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
    function pcTime(u: Unit, e: SF.RallyBoardEvent, us = e.boardUs) {
      const x = u.slots[e.slot - 1],
        st = u.link.slots[e.slot - 1],
        busy = !!st && ['armed', 'countdown', 'running'].includes(st.state);
      // (between runs, practice laps: a new start of the mapping after a pause)
      if (x.anchor && !busy && e.at - x.lastAt > 30000) x.anchor = null;
      if (!x.anchor) {
        if (!u.link.clock.known()) return e.at + (us - e.boardUs) / 1000;
        x.anchor = { us: e.boardUs, pc: e.at, factor: u.link.clock.factor() };
      }
      x.lastAt = e.at;
      return x.anchor.pc + ((us - x.anchor.us) / 1000) * x.anchor.factor;
    }
    function onEvent(u: Unit, e: SF.RallyBoardEvent) {
      const stage = stageOf(e.uid, e.slot),
        x = u.slots[e.slot - 1];
      if (stage === null || !x) return;
      const source = sourceName(u),
        t = tUs(pcTime(u, e));
      const status = (kind: SF.RallyBoardStatus['kind']) => o.onStatus && o.onStatus({ stage, kind, tUs: t, source });
      const cross = (c: Pick<SF.RallyBoardCrossing, 'role' | 'lane'>) => o.onCrossing && o.onCrossing({ stage, ...c, tUs: t, source });
      const setup = setups.get(stage);
      switch (e.type) {
        case 'pass': {
          const lay = slotLayout(u, e.slot);
          appJump(u, stage, x, e, t);
          cross(roleOf(e.role, (setup && setup.type === 'crossover') || e.role === 'lap2' || !!(lay && lay.inputs.lap2)));
          return;
        }
        case 'marshal':
          if (e.on) cross({ role: 'marshal' });
          else hint('marshalUp', u, 'The marshal button is released', { stage });
          return;
        case 'green':
          return void status('green');
        case 'jump':
          return void status('jump');
        case 'begin':
          if (x.byPower) status('powerOn');
          return;
        case 'maxTime':
          if (x.cutOn) status('maxCut');
          return;
        case 'double':
          hint('double', u, `${e.role}: a second pulse inside the blackout`, { stage, role: e.role });
          return;
        case 'held':
          hint(e.on ? 'held' : 'clear', u, e.on ? `A car stands on ${e.role}` : `${e.role} is clear`, { stage, role: e.role });
          return;
        // (countdown and finish: the engine decides both itself)
      }
    }
    function onMessage(u: Unit, m: SF.RallyBoardMessage) {
      if ('seq' in m) return onEvent(u, m);
      const uid = uidOf(u);
      switch (m.type) {
        case 'hello': {
          const k = uid ? known.get(uid) : undefined;
          if (k && k.ppm !== undefined) u.link.clock.seed(k.ppm);
          return;
        }
        case 'ready':
          keep(u);
          return;
        case 'layout':
          // (an empty board does not wipe what the app remembers of it: "Put the pins back")
          if (m.layout.slots.some(s => Object.keys(s.inputs).length + Object.keys(s.outputs).length)) keep(u, { layout: m.layout });
          return;
        case 'restart':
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
            was = x ? x.power : null;
          if (!x) return;
          x.power = m.state.power;
          if (stage === null || was === null || x.power === null || was === x.power || (x.power && x.byPower) || m.state.cause === 'test')
            return;
          if (o.onStatus) o.onStatus({ stage, kind: x.power ? 'powerOn' : 'powerOff', tUs: tUs(now()), source: sourceName(u) });
          return;
        }
        case 'safe':
          hint('safe', u, m.on ? `${label(u)} is in its safe state: power off, reds on` : `${label(u)} is back from its safe state`);
          return;
        case 'gone':
        case 'error':
          if (m.type === 'error' && !/^edges lost/.test(m.text)) {
            hint('refused', u, m.text);
            return;
          }
          for (const stage of feeds(uid)) {
            const s = u.link.slots[sources.get(stage)!.slot - 1];
            if (s && ['armed', 'countdown', 'running', 'finished'].includes(s.state))
              hint('checkRun', u, `Stage ${stage}: a pass may be missing, check this run`, { stage });
          }
          return;
      }
    }
    const label = (u: Unit) => labelOf(u.link.version ? u.link.version.id : null, u.link.name, uidOf(u));

    // ---- from the engine to a board ----
    // the countdown by the app, for an older sketch without START: the lights by L, a jump judged from the passes
    function appCountdown(u: Unit, slot: number, stage: number, setup: Setup, c: Extract<Command, { cmd: 'countdown' }>) {
      const x = u.slots[slot - 1],
        L = u.link,
        t0 = now(),
        reds = Math.min(5, c.schedule.reds),
        goAt = t0 + Math.max(0, reds - 1) * c.schedule.intervalMs + c.schedule.delayMs,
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
          if (o.onStatus) o.onStatus({ stage, kind: 'green', tUs: tUs(goAt), source: sourceName(u) });
        }
      });
      x.app = { steps, goAt, t0, abort: c.onJump === 'abort', jumped: false };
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
        u.link.send(K.C.power(e.slot, false));
        u.link.send(K.C.lights(e.slot, 'S'));
      }
      if (o.onStatus) o.onStatus({ stage, kind: 'jump', tUs: t, source: sourceName(u) });
    }

    function command(c: Command): SF.RallyBoardAnswer {
      const src = sources.get(c.stage),
        u = src && unitOf(src.uid);
      if (!src) return { ok: false, text: `Stage ${c.stage} is not timed by a Rally board` };
      if (!u) return { ok: false, text: 'The board is not connected' };
      if (!u.link.sketch().usable) return { ok: false, text: 'This board needs a newer SlotForge Rally' };
      const L = u.link,
        slot = src.slot,
        x = u.slots[slot - 1];
      if (!x) return { ok: false, text: `The board has no slot ${slot}` };
      const setup: Setup = setups.get(c.stage) || { type: 'lapLoop', startType: 'standing' };
      const put = (line: string): SF.RallyBoardAnswer => {
        const r = L.send(line);
        return r === 'sent' || r === 'held'
          ? { ok: true, text: line }
          : { ok: false, text: r === 'closed' ? 'The board is not connected' : 'The board does not answer now' };
      };
      const arm = (maxCutUs: number) => {
        const a = armFor(setup, maxCutUs, { factor: L.clock.factor(), slot: slotLayout(u, slot) });
        x.anchor = null;
        x.app = null;
        x.byPower = a.beg === 'p';
        x.cutOn = !!a.cut;
        // (without its own countdown the board never sees a go)
        if (!L.has('start')) a.waitForGo = false;
        return put(K.C.arm(slot, a));
      };
      switch (c.cmd) {
        case 'arm':
          return arm(c.maxCutUs);
        case 'countdown': {
          // (ARM again: after a jump the board wants it, and else it changes nothing)
          const a = arm(c.maxCutUs);
          if (!a.ok) return a;
          if (L.has('start')) return put(K.C.start(slot, startFor(setup, c)));
          appCountdown(u, slot, c.stage, setup, c);
          return { ok: true, text: K.DEGRADE.start };
        }
        case 'power':
          return put(K.C.power(slot, c.on));
        case 'lights':
          return put(K.C.lights(slot, c.green ? 'G' : String(Math.min(5, c.reds || 0))));
        case 'abortCountdown':
          x.app = null;
          return put(K.C.abort(slot));
        case 'disarm':
          x.app = null;
          x.anchor = null;
          x.byPower = false;
          return put(K.C.clear(slot));
        case 'finished':
          return put(K.C.stop(slot));
        case 'marshalAck': // (the power stays off until 'power' on, which ends the stop on the board too)
          return { ok: true, text: '' };
      }
    }

    // ---- the boards ----
    function add(link: Link) {
      const u: Unit = { n: ++count, link, slots: Array.from({ length: 4 }, freshSlot), silent: false, pingAt: -Infinity, off: () => {} };
      u.off = link.on(m => onMessage(u, m));
      units.push(u);
      return () => {
        u.off();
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
        other = stageOf(s.uid, s.slot);
      return {
        source: has && (has.uid !== s.uid || has.slot !== s.slot) ? { ...has } : null,
        stage: other !== null && other !== stage ? other : null
      };
    };
    function setSource(stage: number, s: SF.RallyBoardSource | null) {
      if (!s) return void sources.delete(stage);
      const other = stageOf(s.uid, s.slot);
      if (other !== null) sources.delete(other);
      sources.set(stage, { uid: s.uid, slot: s.slot });
    }

    function tick() {
      const t = now();
      for (const u of units) {
        const L = u.link;
        if (!L.connected) continue;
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
        return s === null ? undefined : `Stage ${s}${stageNames[s] ? ' ' + stageNames[s] : ''}`;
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
      forget: (uid: string) => {
        known.delete(uid);
        for (const s of feeds(uid)) sources.delete(s);
      },
      sources: () => Object.fromEntries(sources) as Record<number, SF.RallyBoardSource>,
      sourceOf: (stage: number) => sources.get(stage) || null,
      stageOf,
      conflict,
      setSource,
      setStage: (stage: number, s: Setup) => void setups.set(stage, { ...s }),
      command,
      tick,
      pinsFor
    };
  }

  const api = { USB_VENDORS, CUT_MARGIN_MS, SILENT_MS, nextLetter, newUid, armFor, startFor, roleOf, create };
  root.RallyBoards = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyBoards: typeof RallyBoardsLib;
