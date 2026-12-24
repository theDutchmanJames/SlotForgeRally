// (its global is RallyBoardSim: RallySim is the hall simulator of the engine, renderer/rally/sim.ts)
// The virtual SlotForge Rally board: the protocol of docs/slotforge-rally/PROTOCOL.md and the board's own reactions, a port of the sketch's logic
// (firmware/SlotForgeRally/rally_core.h, function by function under the same names). tests/rally-scenarios/*.txt are run by both, so the two cannot drift
// apart. It speaks bytes like a serial port, so the link (rallylink.ts) is used unchanged; asPort() is a Web Serial-like port for the app's serial code.
//
// Pure apart from asPort(): the page or a test drives it with tick() and write(bytes); what the board "sends" comes out of onData(f). Unlike a real board it
// has no loop latency: every step happens at its exact time, and GO is the scheduled go. setPin(), beam() and marshal() are the world outside;
// drive() sends a car over a stage. o.features makes it an older sketch (CAPS without 'cut', 'start' ...), o.ppm a clock that runs too fast.
const RallyBoardSimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const K: typeof RallyLinkLib = typeof module !== 'undefined' ? require!('./rallylink.js') : root.RallyLink;
  type InRole = SF.RallyBoardInRole;
  type OutRole = SF.RallyBoardOutRole;
  const IN = K.IN_KEYS,
    OUT = K.OUT_KEYS,
    SEQ_N = 65535,
    TICK_US = 250000,
    NOISE_US = 250000,
    FINDER_US = 600e6,
    BEEP_SHORT_US = 100000,
    BEEP_LONG_US = 600000,
    TEST_GO_US = 1000000;

  type Input = {
    raw: number;
    rep: boolean;
    pend: boolean;
    pendT: number;
    lock: boolean;
    lockT: number;
    xbSent: boolean;
    held: boolean;
    edges: number;
    brkT: number;
  };
  type Slot = {
    state: string;
    cause: string;
    lights: string;
    prev: string;
    power: boolean;
    mlatch: boolean;
    beep: boolean;
    beepEnd: number;
    beg: string;
    fin: string;
    n: number;
    cut: boolean;
    pf: boolean;
    needGo: boolean;
    maxMs: number;
    addMs: number;
    style: string;
    j: string;
    jb: string;
    pw: string;
    reds: number;
    cd: 'off' | 'run' | 'test';
    step: number;
    nsteps: number;
    cdLights: string;
    stepMs: number;
    t0: number;
    goIn: number;
    gone: boolean;
    jumped: boolean;
    goNow: boolean;
    begun: boolean;
    timing: boolean;
    cnt: number;
    rb: number;
    limit: number;
    q: string;
  };
  type Test = { kind: 'fn' | 'raw' | 'lights'; id: string; slot: number; role: string; end: number };
  type Ev = { type: string; slot: number; role: string; val: number; t: number; t2: number };
  type Ident = { id: string; uid: string; name: string };
  type Options = {
    now?: () => number;
    board?: string;
    layout?: SF.RallyBoardLayout; // saved in the board at the start
    id?: string;
    uid?: string;
    name?: string;
    version?: string;
    features?: string[];
    ppm?: number;
  };

  const newSlot = (): Slot => ({
    state: 'i',
    cause: '-',
    lights: '0',
    prev: '0',
    power: false,
    mlatch: false,
    beep: false,
    beepEnd: 0,
    beg: '',
    fin: '',
    n: 0,
    cut: false,
    pf: false,
    needGo: false,
    maxMs: 0,
    addMs: 0,
    style: '',
    j: '',
    jb: '',
    pw: '',
    reds: 0,
    cd: 'off',
    step: 0,
    nsteps: 0,
    cdLights: '0',
    stepMs: 0,
    t0: 0,
    goIn: 0,
    gone: false,
    jumped: false,
    goNow: false,
    begun: false,
    timing: false,
    cnt: 0,
    rb: 0,
    limit: 0,
    q: ''
  });

  function createSim(o: Options = {}) {
    const board = K.boardOf(o.board),
      info = K.infoOf(board),
      N = info.slots,
      version = o.version || K.VERSION,
      features: string[] = o.features || K.FEATURES,
      pcNow = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now())),
      rate = 1 + (o.ppm || 0) / 1e6;

    // ---- what the board keeps without power ----
    let store: SF.RallyBoardLayout | null = o.layout ? K.cleanLayout(o.layout, board) : null;
    const ident: Ident = { id: o.id || '', uid: o.uid || '', name: o.name || '' };

    // ---- what it has while it runs ----
    let running = false,
      t0 = 0,
      now = 0, // (the board's clock, us)
      C = K.emptyLayout(board),
      cfgEmpty = true,
      S: Slot[] = [],
      inputs: Record<string, Input> = {}, // '1 start'
      pinFn: Record<string, string> = {}, // a pin or chain bit -> 'i 1 start' or 'o 1 red1'
      tests: Test[] = [],
      hist: Ev[] = [],
      seq = 0,
      safe = false,
      noise: Record<string, { hot: number; noisy: boolean; said: boolean }> = {},
      noiseT = 0,
      kaSeen = false,
      lastKa = 0,
      nextTick = 0,
      finder = false,
      nextFinder = 0,
      finderEnd = 0,
      finderLvl: Record<string, number> = {},
      lineBuf = '',
      lineBad = false,
      reading = false;
    const rx: number[] = [];
    const levels: Record<string, number> = {}, // what the world outside drives a pin to (1: idle, pulled up)
      world: { at: number; f: () => void }[] = [], // (scheduled: cars)
      subs = new Set<(b: Uint8Array) => void>();

    const has = (f: string) => features.includes(f);
    const emit = (s: string) => {
      if (s.length > K.TEXT_MAX) s = s.slice(0, K.TEXT_MAX);
      if (has('noisy')) s = K.withCheck(s); // (both came with sketch 1.0.2)
      const b = Uint8Array.from(Array.from(s + '\n', c => c.charCodeAt(0)));
      subs.forEach(f => f(b));
    };
    const error = (s: string) => emit('E ' + s);
    const level = (pin: string) => levels[pin] ?? 1;
    const inCfg = (s: number, r: InRole) => C.slots[s].inputs[r];
    const busy = (s: number) => 'acr'.includes(S[s].state);
    const hasRole = (s: number) => Object.keys(C.slots[s].inputs).length + Object.keys(C.slots[s].outputs).length > 0;
    const filterUs = (r: string) => (r === 'marshal' ? C.options.debounce * 1000 : C.options.glitch);
    const tested = (kind: Test['kind'], id: string) => tests.some(t => t.kind === kind && t.id === id);

    // ---- events ----
    function eventLine(n: number, e: Ev) {
      const mid = e.type === 'H' ? ` ${e.role} ${e.val}` : e.type === 'M' ? ' ' + e.val : e.role ? ' ' + e.role : '';
      emit(`${e.type} ${n} ${e.slot + 1}${mid} ${e.t}${e.type === 'CD' ? ' ' + e.t2 : ''}`);
    }
    function event(type: string, slot: number, t: number, m: { role?: string; val?: number; t2?: number } = {}) {
      seq = (seq % SEQ_N) + 1;
      const e: Ev = { type, slot, role: m.role || '', val: m.val || 0, t, t2: m.t2 || 0 };
      hist.push(e);
      if (hist.length > info.history) hist.shift();
      // (an older sketch without a feature never says its lines)
      if ((type === 'XB' && !has('xb')) || (type === 'H' && !has('held'))) return;
      eventLine(seq, e);
    }
    function resend(from: number) {
      const end = seq;
      let age = (seq - from + SEQ_N) % SEQ_N;
      if (seq && age < 32768) {
        if (age >= hist.length) {
          error('gone ' + from);
          age = hist.length - 1;
        }
        for (; age >= 0; age--) eventLine(((seq - age - 1 + SEQ_N) % SEQ_N) + 1, hist[hist.length - 1 - age]);
      }
      emit('I re ' + end);
    }

    // ---- the inputs ----
    function attachAll() {
      inputs = {};
      pinFn = {};
      C.slots.forEach((s, i) => {
        for (const r of IN) if (s.inputs[r]) attach(i, r);
        for (const r of OUT) if (s.outputs[r]) pinFn[s.outputs[r]!.pin] = `o ${i + 1} ${r}`;
      });
    }
    function attach(s: number, r: InRole) {
      const c = inCfg(s, r)!,
        raw = level(c.pin);
      pinFn[c.pin] = `i ${s + 1} ${r}`;
      inputs[`${s + 1} ${r}`] = {
        raw,
        rep: blockedLevel(c, raw),
        pend: false,
        pendT: 0,
        lock: false,
        lockT: 0,
        xbSent: false,
        held: false,
        brkT: now,
        edges: 0
      };
    }
    const blockedLevel = (c: SF.RallyBoardInPin, lv: number) => (c.inv ? lv !== 0 : lv === 0);
    function inputLevel(s: number, r: InRole, lv: number, t: number) {
      const x = inputs[`${s + 1} ${r}`];
      if (!x || x.raw === lv) return;
      x.raw = lv;
      x.edges++;
      const filt = filterUs(r);
      if (x.pend) {
        x.pend = false;
        if (t - x.pendT >= filt) confirm(s, r, x.pendT);
      }
      if (blockedLevel(inCfg(s, r)!, lv) !== x.rep) {
        if (filt === 0) return confirm(s, r, t);
        x.pend = true;
        x.pendT = t;
      }
    }
    function confirm(s: number, r: InRole, t: number) {
      const x = inputs[`${s + 1} ${r}`],
        c = inCfg(s, r)!;
      x.rep = !x.rep;
      const blocked = x.rep;
      if (r === 'marshal') {
        event('M', s, t, { val: blocked ? 1 : 0 });
        if (blocked && C.slots[s].mb === 'cut') {
          if (S[s].cd === 'run') S[s].state = 'x';
          stopCountdown(s);
          S[s].mlatch = true;
          cutPower(s, 'm');
        }
        return;
      }
      if (blocked) x.brkT = t;
      let counted = false;
      if (blocked === (c.edge === 'b')) {
        if (!x.lock || t - x.lockT >= c.blackoutMs * 1000) {
          counted = true;
          x.lock = c.blackoutMs > 0;
          x.xbSent = false;
          x.lockT = t;
          event('X', s, t, { role: r });
        } else if (!x.xbSent) {
          x.xbSent = true;
          event('XB', s, t, { role: r });
        }
      }
      jumpCheck(s, r, blocked, t);
      if (counted) pass(s, r, t);
      if (!blocked && x.held) {
        x.held = false;
        event('H', s, t, { role: r, val: 0 });
      }
    }

    // ---- a run ----
    const beforeGo = (x: Slot, t: number) => t >= x.t0 && t - x.t0 < x.goIn;
    function jumpCheck(s: number, r: InRole, blocked: boolean, t: number) {
      const x = S[s];
      if (x.jumped || x.j === '-' || blocked !== (x.jb === 'b') || !beforeGo(x, t)) return;
      if (!(x.state === 'c' || (x.state === 'r' && x.gone))) return;
      const laps = x.beg === 'l' || (x.beg !== 's' && !inCfg(s, 'start'));
      if (laps ? r !== 'lap1' && r !== 'lap2' : r !== 'start') return;
      x.jumped = true;
      event('JS', s, t);
      if (x.j === 'a') {
        stopCountdown(s);
        x.state = 'j';
        x.timing = false;
        cutPower(s, 'j');
      } else if (x.state === 'r' && !x.begun) beginRun(s, x.t0 + x.goIn);
    }
    function beginRun(s: number, t: number) {
      const x = S[s];
      x.begun = true;
      x.state = 'r';
      x.cnt = 0;
      event('RB', s, t);
      x.timing = x.maxMs !== 0 && !safe && has('cut');
      x.rb = t;
      x.limit = (x.maxMs + x.addMs) * 1000;
    }
    function pass(s: number, r: InRole, t: number) {
      const x = S[s],
        lap = r === 'lap1' || r === 'lap2';
      if (!x.begun) {
        if (!(x.state === 'a' && !x.needGo) && !(x.state === 'r' && !beforeGo(x, t))) return;
        if ((x.beg === 's' && r === 'start') || (x.beg === 'l' && lap)) beginRun(s, t);
        return;
      }
      if (x.state !== 'r' || !((x.fin === 'f' && r === 'finish') || (x.fin === 'l' && lap))) return;
      if (++x.cnt < x.n) return;
      x.state = 'f';
      x.timing = false;
      event('FIN', s, t);
      if (x.pf) {
        x.power = false;
        if (x.cause === '-') x.cause = 'f';
      }
    }
    function cutPower(s: number, cause: string) {
      const x = S[s];
      endSlotTests(s);
      x.power = false;
      x.cause = safe ? 's' : cause;
      if (x.lights !== 'S') x.prev = x.lights;
      x.lights = 'S';
    }

    // ---- the countdown ----
    const stopCountdown = (s: number) => {
      S[s].cd = 'off';
      S[s].beep = false;
    };
    const beepFor = (s: number, us: number) => {
      S[s].beep = true;
      S[s].beepEnd = now + us;
    };
    const cdDue = (x: Slot) => x.t0 + (x.step < x.nsteps ? x.step * x.stepMs * 1000 : x.step === x.nsteps ? x.goIn : x.goIn + TEST_GO_US);
    function setupCountdown(s: number, style: string, reds: number, stepMs: number, holdMs: number, mode: 'run' | 'test') {
      const x = S[s];
      const [nsteps, gaps] =
        style === 'R'
          ? [reds, reds]
          : style === 'F' || style === 'G'
            ? [reds, Math.max(0, reds - 1)]
            : style === 'C'
              ? [reds + 1, reds]
              : style === 'T'
                ? [2, 2]
                : [1, 0];
      Object.assign(x, { style, reds, stepMs, nsteps, t0: now, goIn: (gaps * stepMs + holdMs) * 1000, step: 0, cd: mode, cdLights: '0' });
    }
    function stepCountdown(s: number) {
      const x = S[s];
      while (x.cd !== 'off' && now >= cdDue(x)) {
        let lamps: string | null = null;
        const test = x.cd === 'test';
        if (x.step < x.nsteps) {
          const k = x.step++;
          lamps = x.style === 'C' ? String(x.reds - k) : x.style === 'T' ? (k ? 'Y' : '1') : x.style === 'N' ? '0' : String(k + 1);
          if (x.style !== 'C' || k < x.reds) beepFor(s, BEEP_SHORT_US);
        } else if (x.step === x.nsteps) {
          lamps = x.style === 'F' || x.style === 'N' ? '0' : 'G';
          beepFor(s, BEEP_LONG_US);
          if (test) x.step++;
          else {
            x.cd = 'off';
            x.state = 'r';
            x.gone = x.goNow = true;
            if (x.pw === 'g') x.power = true;
          }
        } else x.cd = 'off';
        if (lamps !== null) x[test ? 'cdLights' : 'lights'] = lamps;
      }
    }
    function countdowns() {
      for (let s = 0; s < N; s++) stepCountdown(s);
      for (let s = 0; s < N; s++) {
        const x = S[s];
        if (!x.goNow) continue;
        x.goNow = false;
        event('GO', s, now);
        if (x.beg === 'g' || (x.jumped && (x.beg === 's' || x.beg === 'l'))) beginRun(s, now);
      }
    }
    function enterSafe() {
      safe = true;
      endTests();
      emit('S 1');
      for (let s = 0; s < N; s++) {
        if (S[s].cd === 'run') S[s].state = 'x';
        stopCountdown(s);
        S[s].timing = false;
        cutPower(s, 's');
      }
    }

    // ---- tests ----
    function endSlotTests(s: number) {
      tests = tests.filter(t => t.kind === 'raw' || t.slot !== s);
      if (S[s].cd === 'test') stopCountdown(s);
    }
    function endTests() {
      tests = [];
      for (let s = 0; s < N; s++) endSlotTests(s);
    }
    function startTest(kind: Test['kind'], id: string, slot: number, role: string, ms: number) {
      const old = tests.find(t => t.kind === kind && t.id === id),
        end = now + ms * 1000;
      if (old) old.end = end;
      else if (tests.length >= 4) error('too many tests at once');
      else tests.push({ kind, id, slot, role, end });
    }

    // ---- finder ----
    const finderPin = (p: string) =>
      !info.noInput.has(p) && !(C.options.sr && K.chainPins(board).includes(p)) && !(pinFn[p] || '').startsWith('o') && !tested('raw', p);
    function finderSet(on: boolean) {
      finder = on;
      if (!on) return;
      nextFinder = now + 2000;
      finderEnd = now + FINDER_US;
      finderLvl = {};
      for (const p of info.pins) finderLvl[p] = finderPin(p) ? level(p) : 0;
    }
    function finderScan() {
      nextFinder = now + 2000;
      for (const p of info.pins) {
        if (!finderPin(p) || finderLvl[p] === level(p)) continue;
        finderLvl[p] = level(p);
        emit(`F ${p} ${level(p)} ${now}`);
      }
    }

    // ---- outputs ----
    function outWanted(s: number, r: OutRole) {
      const x = S[s];
      if (tested('fn', `${s + 1} ${r}`)) return r !== 'power' || !safe;
      if (r === 'power') return x.power && !safe;
      if (r === 'beep') return x.beep;
      if (tested('lights', String(s + 1))) return true;
      const l = x.cd === 'test' ? x.cdLights : x.lights;
      if (l === 'A') return true;
      if (r === 'green') return l === 'G';
      if (r === 'amber') return l === 'Y';
      return l === 'S' || (/[1-5]/.test(l) && OUT.indexOf(r) < Number(l));
    }
    function emitQ(s: number, always: boolean) {
      const x = S[s],
        mine = tests.filter(t => t.kind !== 'raw' && t.slot === s),
        lampTest = x.cd === 'test' || mine.some(t => t.kind === 'lights' || (t.role !== 'power' && t.role !== 'beep')),
        pw = !C.slots[s].outputs.power ? '-' : outWanted(s, 'power') ? '1' : '0',
        q = `${pw} ${lampTest ? 'T' : x.lights} ${x.state} ${lampTest || mine.length ? 't' : x.cause}`;
      if (!always && q === x.q) return;
      x.q = q;
      if (always || hasRole(s)) emit(`Q ${s + 1} ${q}`);
    }

    // ---- answers ----
    const inLine = (s: number, r: InRole) => {
      const c = inCfg(s, r) || inSpare[`${s + 1} ${r}`] || spareIn(r);
      return `IN ${s + 1} ${r} ${inCfg(s, r) ? c.pin : '-'} ${c.inv} ${c.blackoutMs} ${c.edge}`;
    };
    const outLine = (s: number, r: OutRole) => {
      const c = C.slots[s].outputs[r];
      return `OUT ${s + 1} ${r} ${c ? c.pin : '-'} ${c ? c.inv : outSpare[`${s + 1} ${r}`] || 0}`;
    };
    // (the settings of a function stay with it when its pin goes: until FORGET, LOAD or a restart, as the board has them in its RAM)
    let inSpare: Record<string, SF.RallyBoardInPin> = {},
      outSpare: Record<string, 0 | 1> = {};
    const spareIn = (r: InRole): SF.RallyBoardInPin => ({ pin: '-', inv: 0, blackoutMs: r === 'marshal' ? 0 : K.BLACKOUT, edge: 'b' });
    const idLine = () => `ID ${ident.id || '-'} ${ident.uid || '-'}`;
    const OPTS = ['glitch', 'debounce', 'held', 'safe', 'sr'] as const;
    function hello() {
      for (const z of Object.values(noise)) z.said = false; // (the noisy sensors are named again after it)
      emit(`HELLO SFRALLY ${version} ${K.PROTO} ${board} id=${ident.id || '-'} uid=${ident.uid || '-'}`);
      emit(`CAPS st=${N} sp=4 res=${info.resUs} q=${K.Q_MAX} ev=${info.history} store=${info.store}`);
      emit(`CAPS f=${features.join(',')}`);
      if (ident.name) emit('NAME ' + ident.name);
      for (let s = 0; s < N; s++) {
        if (hasRole(s)) emitQ(s, true);
        else S[s].q = `- ${S[s].lights} ${S[s].state} ${S[s].cause}`;
      }
      for (let s = 0; s < N; s++)
        for (const r of IN) {
          const x = inputs[`${s + 1} ${r}`];
          if (!x || !x.rep) continue;
          if (r === 'marshal') eventLine(0, { type: 'M', slot: s, role: '', val: 1, t: now, t2: 0 });
          else {
            x.held = true;
            if (has('held')) eventLine(0, { type: 'H', slot: s, role: r, val: 1, t: now, t2: 0 });
          }
        }
      if (cfgEmpty) emit('I config empty');
      emit('I ready');
    }
    function dump() {
      let n = 0;
      const put = (l: string) => {
        n++;
        emit(l);
      };
      for (let s = 0; s < N; s++) {
        for (const r of IN) if (inCfg(s, r)) put(inLine(s, r));
        for (const r of OUT) if (C.slots[s].outputs[r]) put(outLine(s, r));
        if (hasRole(s) || C.slots[s].mb !== 'cut') put(`SO ${s + 1} mb ${C.slots[s].mb}`);
      }
      for (const k of OPTS) put(`O ${k} ${C.options[k]}`);
      put(idLine());
      emit('D. ' + n);
    }

    // ---- one pass of the board's loop, at the time `now` ----
    // the sensors that keep switching: 20 or more changes in three windows running, until one with 5 at most
    function noiseCheck() {
      const over = now - noiseT >= NOISE_US;
      if (over) noiseT = now;
      for (let s = 0; s < N; s++)
        for (const r of IN) {
          const k = `${s + 1} ${r}`,
            x = inputs[k],
            z = (noise[k] ||= { hot: 0, noisy: false, said: false });
          if (over) {
            const n = x ? x.edges : 0;
            if (x) x.edges = 0;
            z.hot = n >= 20 ? Math.min(3, z.hot + 1) : 0;
            if (z.hot === 3) z.noisy = true;
            else if (n <= 5) z.noisy = false;
          }
          if (z.noisy === z.said) continue;
          z.said = z.noisy;
          if (has('noisy')) emit(`N ${k} ${z.said ? 1 : 0}`);
        }
    }
    function poll() {
      noiseCheck();
      for (let s = 0; s < N; s++)
        for (const r of IN) {
          const x = inputs[`${s + 1} ${r}`];
          if (!x) continue;
          if (x.pend && now - x.pendT >= filterUs(r)) {
            x.pend = false;
            confirm(s, r, x.pendT);
          }
          if (r === 'marshal') continue;
          if (x.lock && !x.pend && now - x.lockT >= inCfg(s, r)!.blackoutMs * 1000) x.lock = x.xbSent = false;
          if (x.rep && !x.held && now - x.brkT >= C.options.held * 1000) {
            x.held = true;
            event('H', s, x.brkT, { role: r, val: 1 });
          }
        }
      if (kaSeen && !safe && C.options.safe && now - lastKa >= C.options.safe * 1000) enterSafe();
      tests = tests.filter(t => t.end > now);
      for (const x of S) if (x.beep && now >= x.beepEnd) x.beep = false;
      if (finder && now >= finderEnd) {
        finderSet(false);
        emit('I finder off');
      }
      if (finder && now >= nextFinder) finderScan();
      countdowns();
      S.forEach((x, s) => {
        if (!x.timing || now - x.rb < x.limit) return;
        x.timing = false;
        if (x.cut) {
          x.state = 'm';
          cutPower(s, 'x');
        }
        event('MT', s, x.rb + x.limit);
      });
      for (let s = 0; s < N; s++) emitQ(s, false);
    }
    // the next moment something is due (or Infinity)
    function due() {
      let t = world.length ? world[0].at : Infinity;
      const at = (x: number) => (t = Math.min(t, x));
      for (const [k, x] of Object.entries(inputs)) {
        const r = k.split(' ')[1];
        if (x.pend) at(x.pendT + filterUs(r));
        if (r !== 'marshal' && x.rep && !x.held) at(x.brkT + C.options.held * 1000);
      }
      if (kaSeen && !safe && C.options.safe) at(lastKa + C.options.safe * 1000);
      for (const x of tests) at(x.end);
      for (const x of S) {
        if (x.beep) at(x.beepEnd);
        if (x.cd !== 'off') at(cdDue(x));
        if (x.timing) at(x.rb + x.limit);
      }
      if (finder) at(Math.min(finderEnd, info.pins.some(p => finderPin(p) && finderLvl[p] !== level(p)) ? nextFinder : Infinity));
      at(nextTick);
      at(noiseT + NOISE_US);
      return t;
    }
    // everything due up to t, each at its own time
    function runTo(t: number) {
      for (let n = 0; n < 1e6; n++) {
        const d = due();
        if (d > t) break;
        now = Math.max(now, d);
        while (world.length && world[0].at <= now) world.shift()!.f();
        poll();
        if (now >= nextTick) {
          emit('T ' + now);
          nextTick += TICK_US;
          if (nextTick <= now) nextTick = now + TICK_US;
        }
      }
      // (the finder looks every 2 ms, found something or not)
      if (finder && nextFinder <= t) nextFinder += Math.ceil((t - nextFinder + 1) / 2000) * 2000;
      now = Math.max(now, t);
    }

    // ---- the serial line in ----
    const num = (s: string | undefined, lo: number, hi: number) => {
      const n = s !== undefined && /^\d{1,9}$/.test(s) ? Number(s) : NaN;
      return n >= lo && n <= hi ? n : null;
    };
    const oneOf = (v: string | undefined, set: string) => {
      const c = (v || '').toLowerCase();
      return c.length === 1 && set.includes(c) ? c : '';
    };
    const badValue = (v: string | undefined) => error('bad value: ' + (v ?? ''));
    function refusedBusy(only?: number) {
      for (let s = 0; s < N; s++)
        if (busy(s) && (only === undefined || only === s)) {
          error(`refused: stage ${s + 1} ${S[s].state === 'a' ? 'armed' : 'running'}`);
          return true;
        }
      return false;
    }
    const refusedSafe = () => {
      if (safe) error('refused: safe state');
      return safe;
    };
    const refusedMarshal = (s: number) => {
      if (S[s].mlatch) error('refused: marshal stop');
      return S[s].mlatch;
    };
    const slotIn = (t: string) => {
      const n = /^[1-9]$/.test(t) ? Number(t) : 0;
      if (n >= 1 && n <= N) return n - 1;
      error('bad stage: ' + t);
      return -1;
    };
    // the board's own words for a pin a function cannot have
    function pinProblem(pin: string, input: boolean, power: boolean) {
      if (K.isQ(pin)) return input ? ' is a chain output' : K.qIndex(pin) < 8 * C.options.sr ? '' : ' is not on the chain (O sr)';
      if (C.options.sr && K.chainPins(board).includes(pin)) return ' drives the chain';
      if (input) return info.noInput.has(pin) ? " can't be an input" : '';
      if (info.noOutput.has(pin)) return " can't be an output";
      return power && info.noPower.has(pin) ? ' blips at boot: not for power' : '';
    }

    function command(text: string) {
      const nm = /^name(?: (.*))?$/i.exec(text);
      if (nm) {
        const name = (nm[1] || '').trim();
        if (name.length > 20) return error('name too long');
        if (refusedBusy()) return;
        ident.name = name;
        return emit(name ? 'NAME ' + name : 'NAME');
      }
      const f = text.split(' ').filter(Boolean),
        nf = f.length;
      if (!nf) return;
      if (nf > 12) return error('too many fields');
      const c = f[0].toUpperCase(),
        bad = () => error('bad command: ' + f[0]);
      let s = 0;
      // (commands an older sketch does not know)
      const needs: Record<string, string> = { START: 'start', F: 'finder', TEST: 'test', NAME: 'name', RE: 'seq' };
      if (needs[c] && !has(needs[c])) return error('unknown: ' + f[0]);
      switch (c) {
        case '?':
          return hello();
        case '!':
          kaSeen = true;
          lastKa = now;
          if (safe) {
            safe = false;
            emit('S 0');
          }
          return emit('K ' + seq);
        case 'ARM':
          return cmdArm(f);
        case 'START':
          return cmdStart(f);
        case 'STOP':
        case 'ABORT':
        case 'CLR': {
          if (nf !== 2) return bad();
          if ((s = slotIn(f[1])) < 0) return;
          const x = S[s];
          if (c === 'STOP') {
            if (!busy(s)) return;
            if (x.state === 'c') x.lights = '0';
            stopCountdown(s);
            x.timing = false;
            x.state = 'f';
            return;
          }
          endSlotTests(s);
          stopCountdown(s);
          x.timing = false;
          x.power = false;
          x.state = c === 'ABORT' ? 'x' : 'i';
          if (c === 'ABORT') x.lights = 'S';
          else {
            x.mlatch = x.begun = x.gone = false;
            if (!safe) {
              x.cause = '-';
              x.lights = x.prev = '0';
            }
          }
          return;
        }
        case 'P': {
          if (nf !== 3) return bad();
          if ((s = slotIn(f[1])) < 0) return;
          const v = oneOf(f[2], '01');
          return v ? cmdPower(s, v === '1') : badValue(f[2]);
        }
        case 'L': {
          if (nf !== 3) return bad();
          if ((s = slotIn(f[1])) < 0) return;
          const v = oneOf(f[2], '012345gsya');
          if (!v) return badValue(f[2]);
          if (refusedSafe()) return;
          if (S[s].state === 'c') return void refusedBusy(s);
          S[s].lights = v.toUpperCase();
          return;
        }
        case 'RE': {
          const v = nf === 2 ? num(f[1], 1, SEQ_N) : null;
          return v === null ? badValue(nf > 1 ? f[1] : f[0]) : resend(v);
        }
        case 'TEST':
          return cmdTest(f);
        case 'F': {
          const v = nf === 2 ? oneOf(f[1], '01') : '';
          return v ? finderSet(v === '1') : bad();
        }
        case 'DUMP':
          return dump();
        case 'O':
          return cmdOption(f);
        case 'ID': {
          if (nf === 1) return emit(idLine());
          if (nf > 3 || !/^[a-z]$/i.test(f[1])) return badValue(f[1]);
          if (nf === 3 && (!/^[0-9a-f]{8}$/i.test(f[2]) || /^0+$/.test(f[2]))) return badValue(f[2]);
          if (refusedBusy()) return;
          if (nf === 3 && ident.uid && ident.uid !== f[2].toUpperCase()) return error('refused: the board has a uid');
          ident.id = f[1].toUpperCase();
          if (nf === 3) ident.uid = f[2].toUpperCase();
          return emit(idLine());
        }
        case 'IN':
          return cmdIn(f);
        case 'OUT':
          return cmdOut(f);
        case 'SO': {
          if (nf !== 4) return bad();
          if ((s = slotIn(f[1])) < 0) return;
          if (f[2].toLowerCase() !== 'mb') return error('unknown key: ' + f[2]);
          const v = f[3].toLowerCase();
          if (v !== 'cut' && v !== 'rep') return badValue(f[3]);
          if (refusedBusy()) return;
          C.slots[s].mb = v;
          return emit(`SO ${s + 1} mb ${v}`);
        }
        case 'SAVE':
          if (refusedBusy()) return;
          store = structuredClone(C);
          cfgEmpty = false;
          return emit('I saved');
        case 'LOAD':
        case 'FORGET': {
          const all = c === 'FORGET' && nf === 2 && f[1].toUpperCase() === 'ALL';
          if (nf > 1 && !all) return bad();
          if (refusedBusy()) return;
          endTests();
          if (c === 'LOAD') cfgEmpty = !store;
          C = c === 'LOAD' && store ? structuredClone(store) : K.emptyLayout(board);
          inSpare = {};
          outSpare = {};
          attachAll();
          if (all) {
            ident.id = ident.uid = ident.name = '';
            emit(idLine());
          }
          return emit(c === 'FORGET' ? 'I forgotten (not saved)' : cfgEmpty ? 'I config empty' : 'I loaded');
        }
        default:
          return error('unknown: ' + f[0]);
      }
    }
    // the key=value fields from f[i]: false when one was refused
    function fields(f: string[], i: number, set: Record<string, (v: string) => boolean>) {
      for (; i < f.length; i++) {
        const at = f[i].indexOf('='),
          k = at < 0 ? f[i] : f[i].slice(0, at),
          v = at < 0 ? '' : f[i].slice(at + 1),
          g = set[k.toLowerCase()];
        if (!g) {
          error('unknown key: ' + k);
          return false;
        }
        if (!g(v)) {
          badValue(v);
          return false;
        }
      }
      return true;
    }
    function cmdArm(f: string[]) {
      if (f.length < 2) return error('bad command: ' + f[0]);
      const s = slotIn(f[1]);
      if (s < 0) return;
      const a: Record<string, string> = { beg: 's', fin: 'f', cut: '0', pf: '0', go: '0' },
        n: Record<string, number> = { n: 1, max: 0, add: 0 };
      const pick = (k: string, set: string) => (v: string) => !!(a[k] = oneOf(v, set)),
        count = (k: string, lo: number, hi: number) => (v: string) => {
          const x = num(v, lo, hi);
          if (x !== null) n[k] = x;
          return x !== null;
        };
      const ok = fields(f, 2, {
        beg: pick('beg', 'slgp'),
        fin: pick('fin', 'fl-'),
        n: count('n', 1, 255),
        max: count('max', 0, 3600000),
        add: count('add', 0, 5000),
        cut: pick('cut', '01'),
        pf: pick('pf', '01'),
        go: pick('go', '01')
      });
      if (!ok || refusedSafe()) return;
      const x = S[s];
      if (x.state === 'c' || x.state === 'r') return void refusedBusy(s);
      if (refusedMarshal(s)) return;
      endSlotTests(s);
      if (x.state !== 'i' || x.cause !== '-') x.lights = '0';
      Object.assign(x, {
        beg: a.beg,
        fin: a.fin,
        n: n.n,
        maxMs: n.max,
        addMs: n.add,
        cut: a.cut === '1',
        pf: a.pf === '1',
        needGo: a.go === '1',
        begun: false,
        gone: false,
        jumped: false,
        timing: false,
        t0: 0,
        goIn: 0,
        cause: '-',
        state: 'a'
      });
    }
    function cmdStart(f: string[]) {
      if (f.length < 5) return error('bad command: ' + f[0]);
      const s = slotIn(f[1]);
      if (s < 0) return;
      const style = oneOf(f[2], 'rgfctn'),
        step = num(f[3], 200, 5000),
        hold = num(f[4], 0, K.holdLimit(version));
      if (!style) return badValue(f[2]);
      if (step === null) return badValue(f[3]);
      if (hold === null) return badValue(f[4]);
      const a: Record<string, string> = { j: 'a', jb: 'b', pw: 'g' };
      let reds: number | null = 5;
      const ok = fields(f, 5, {
        j: v => !!(a.j = oneOf(v, '-ra')),
        jb: v => !!(a.jb = oneOf(v, 'bc')),
        pw: v => !!(a.pw = oneOf(v, 'gn-')),
        r: v => (reds = num(v, 0, 5)) !== null
      });
      if (!ok || refusedSafe() || refusedMarshal(s)) return;
      const x = S[s];
      if (x.state !== 'a') return error('refused: not armed, stage ' + f[1]);
      endSlotTests(s);
      Object.assign(x, a, { gone: false, jumped: false, cause: '-', lights: '0' });
      if (a.pw !== '-') x.power = a.pw === 'n';
      setupCountdown(s, style.toUpperCase(), reds, step, hold, 'run');
      x.state = 'c';
      event('CD', s, now, { t2: now + x.goIn });
    }
    function cmdPower(s: number, on: boolean) {
      const x = S[s];
      if (on) {
        if (refusedSafe()) return;
        if (x.lights === 'S' && x.cause !== '-' && x.cause !== 'f') x.lights = x.state === 'r' ? x.prev : '0';
        x.cause = '-';
        x.mlatch = false;
      }
      x.power = on;
      if (on && x.beg === 'p' && !x.begun && ((x.state === 'a' && !x.needGo) || (x.state === 'r' && x.gone))) beginRun(s, now);
    }
    function cmdTest(f: string[]) {
      const nf = f.length;
      if (nf === 2 && f[1].toUpperCase() === 'OFF') return endTests();
      if (nf < 4 || nf > 5) return error('bad command: ' + f[0]);
      const raw = num(f[nf - 1], 0, 999999999);
      if (raw === null) return badValue(f[nf - 1]);
      const ms = Math.max(20, Math.min(10000, raw));
      let s: number, role: string;
      if (nf === 4 && f[1].toUpperCase() === 'PIN') {
        const pin = K.normPin(f[2], board);
        if (!pin) return error('bad pin ' + f[2]);
        const fn = pinFn[pin];
        if (fn && fn[0] === 'i') return error(pin + ' is an input');
        const why = pinProblem(pin, false, false);
        if (why) return error(pin + why);
        if (!fn) return startTest('raw', pin, -1, '', ms);
        const [, n, r] = fn.split(' ');
        s = Number(n) - 1;
        role = r;
      } else {
        if ((s = slotIn(f[1])) < 0) return;
        if (nf === 5) {
          const style = oneOf(f[3], 'rgfctn');
          if (f[2].toUpperCase() !== 'CD') return error('bad command: ' + f[0]);
          if (!style) return badValue(f[3]);
          if (raw < 200 || raw > 5000) return badValue(f[4]);
          if (refusedBusy(s)) return;
          endSlotTests(s);
          return setupCountdown(s, style.toUpperCase(), 5, raw, 0, 'test');
        }
        if (f[2].toUpperCase() === 'LIGHTS') {
          if (refusedBusy(s)) return;
          return startTest('lights', String(s + 1), s, '', ms);
        }
        const r = K.outRole(f[2]);
        if (!r) return error('bad role: ' + f[2]);
        role = r;
      }
      if (refusedBusy(s) || (role === 'power' && (refusedSafe() || refusedMarshal(s)))) return;
      startTest('fn', `${s + 1} ${role}`, s, role, ms);
    }
    // the pin's other function, as 'D22 in use: 1 red1'
    const inUse = (pin: string, me: string) => {
      const fn = pinFn[pin];
      if (!fn || fn === me) return false;
      error(`${pin} in use: ${fn.slice(2)}`);
      return true;
    };
    function cmdIn(f: string[]) {
      if (f.length < 4 || f.length > 7) return error('bad command: ' + f[0]);
      const s = slotIn(f[1]);
      if (s < 0) return;
      const r = K.inRole(f[2]);
      if (!r) return error('bad role: ' + f[2]);
      const pin = f[3] === '-' ? '-' : K.normPin(f[3], board);
      if (!pin) return error('bad pin ' + f[3]);
      const key = `${s + 1} ${r}`,
        old = inCfg(s, r),
        c = { ...(old || inSpare[key] || spareIn(r)), pin };
      if (f.length > 4) {
        if (!oneOf(f[4], '01')) return badValue(f[4]);
        c.inv = f[4] === '1' ? 1 : 0;
      }
      if (f.length > 5) {
        const bo = num(f[5], 0, K.BLACKOUT_MAX);
        if (bo === null) return badValue(f[5]);
        c.blackoutMs = bo;
      }
      if (f.length > 6) {
        const e = oneOf(f[6], 'bc');
        if (!e) return badValue(f[6]);
        c.edge = e as 'b' | 'c';
      }
      if (r === 'marshal') {
        c.blackoutMs = 0;
        c.edge = 'b';
      }
      if (pin !== '-') {
        const why = pinProblem(pin, true, false);
        if (why) return error(pin + why);
        if (inUse(pin, 'i ' + key)) return;
      }
      if (refusedBusy()) return;
      const same = old && old.pin === pin && old.inv === c.inv;
      if (!same) {
        tests = tests.filter(t => t.kind !== 'raw' || t.id !== pin);
        if (old) delete pinFn[old.pin];
        delete inputs[key];
      }
      if (pin === '-') {
        delete C.slots[s].inputs[r];
        inSpare[key] = c;
      } else {
        C.slots[s].inputs[r] = c;
        if (!same) attach(s, r);
      }
      emit(inLine(s, r));
    }
    function cmdOut(f: string[]) {
      if (f.length < 4 || f.length > 5) return error('bad command: ' + f[0]);
      const s = slotIn(f[1]);
      if (s < 0) return;
      const r = K.outRole(f[2]);
      if (!r) return error('bad role: ' + f[2]);
      const pin = f[3] === '-' ? '-' : K.normPin(f[3], board);
      if (!pin) return error('bad pin ' + f[3]);
      const key = `${s + 1} ${r}`,
        old = C.slots[s].outputs[r];
      let inv = old ? old.inv : outSpare[key] || 0;
      if (f.length > 4) {
        if (!oneOf(f[4], '01')) return badValue(f[4]);
        inv = f[4] === '1' ? 1 : 0;
      }
      if (pin !== '-') {
        const why = pinProblem(pin, false, r === 'power');
        if (why) return error(pin + why);
        if (inUse(pin, 'o ' + key)) return;
      }
      if (refusedBusy()) return;
      if (!old || old.pin !== pin || old.inv !== inv) {
        tests = tests.filter(t => !(t.kind === 'raw' && t.id === pin) && !(t.kind === 'fn' && t.id === key));
        if (old) delete pinFn[old.pin];
        if (pin === '-') delete C.slots[s].outputs[r];
        else {
          C.slots[s].outputs[r] = { pin, inv };
          pinFn[pin] = 'o ' + key;
        }
      }
      outSpare[key] = inv;
      emit(outLine(s, r));
    }
    function cmdOption(f: string[]) {
      if (f.length !== 3) return error('bad command: ' + f[0]);
      const k = OPTS.find(x => x === f[1].toLowerCase());
      if (!k) return error('unknown key: ' + f[1]);
      const [lo, hi, , zero] = K.LIMITS[k];
      const v = zero && num(f[2], 0, 0) === 0 ? 0 : num(f[2], lo, hi);
      if (v === null) return badValue(f[2]);
      if (k === 'sr' && v !== C.options.sr) {
        if (refusedBusy()) return;
        for (const s of C.slots.keys())
          for (const r of [...IN, ...OUT]) {
            const p = (inCfg(s, r as InRole) || C.slots[s].outputs[r as OutRole] || { pin: '' }).pin;
            if (p && (K.isQ(p) ? K.qIndex(p) >= 8 * v : v > 0 && K.chainPins(board).includes(p)))
              return error(p + ' in use: free it first');
          }
        tests = tests.filter(t => t.kind !== 'raw' || !(K.isQ(t.id) || K.chainPins(board).includes(t.id)));
      }
      C.options[k] = v;
      emit(`O ${k} ${v}`);
    }

    // ---- outside ----
    const nowUs = () => Math.max(0, Math.round((pcNow() - t0) * 1000 * rate));
    const catchUp = () => runTo(Math.max(now, nowUs()));
    function rawPin(pin: string, lv: number) {
      levels[pin] = lv ? 1 : 0;
      const fn = running ? pinFn[pin] : '';
      if (fn && fn[0] === 'i') {
        const [, n, r] = fn.split(' ');
        inputLevel(Number(n) - 1, r as InRole, levels[pin], now);
      }
    }
    const roleLevel = (s: number, r: InRole, on: boolean) => {
      const c = inCfg(s - 1, r);
      if (c) rawPin(c.pin, (c.inv ? on : !on) ? 1 : 0);
      return !!c;
    };
    const later = (at: number, f: () => void) => {
      world.push({ at, f });
      world.sort((a, b) => a.at - b.at);
    };
    // the board starts (a reset, or the port opening): the saved configuration, everything off, HELLO
    function start() {
      running = true;
      t0 = pcNow();
      now = 0;
      C = store ? structuredClone(store) : K.emptyLayout(board);
      cfgEmpty = !store;
      S = Array.from({ length: N }, newSlot);
      inSpare = {};
      outSpare = {};
      tests = [];
      hist = [];
      seq = 0;
      safe = kaSeen = finder = false;
      noise = {};
      noiseT = 0;
      nextTick = TICK_US;
      lineBuf = '';
      lineBad = false;
      world.length = rx.length = 0;
      attachAll();
      hello();
      poll();
    }
    const sim = {
      board,
      start,
      stop() {
        running = false;
      },
      nowUs,
      onData(f: (b: Uint8Array) => void) {
        subs.add(f);
        return () => void subs.delete(f);
      },
      // time went on: everything that was due
      tick() {
        if (running) catchUp();
      },
      write(bytes: ArrayLike<number>) {
        if (!running) return;
        rx.push(...Array.from(bytes));
        if (reading) return; // (an answer that is answered at once: after this line)
        reading = true;
        catchUp();
        while (rx.length) {
          const b = rx.shift()!;
          if (b === 10) {
            if (lineBad) error('line too long');
            else if (lineBuf) command(lineBuf);
            lineBuf = '';
            lineBad = false;
            poll();
          } else if (b >= 32 && b < 127 && !lineBad) {
            if (lineBuf.length >= K.LINE_MAX) lineBad = true;
            else lineBuf += String.fromCharCode(b);
          }
        }
        reading = false;
      },
      // a pin goes to a level now (0: a beam broken or a button pressed, with the usual sensor)
      setPin(pin: string, lv: number) {
        const p = K.normPin(pin, board);
        if (!p || K.isQ(p)) return;
        if (running) catchUp();
        rawPin(p, lv);
        if (running) poll();
      },
      // a beam of a slot is blocked or clear now; false when the slot has no such beam
      beam(slot: number, role: InRole, blocked: boolean) {
        catchUp();
        const ok = roleLevel(slot, role, blocked);
        poll();
        return ok;
      },
      marshal: (slot: number, pressed: boolean) => sim.beam(slot, 'marshal', pressed),
      // a car over a stage: the beams it breaks, ms from now (or from the go of a countdown that runs); each stays broken holdMs. bounceMs: a second pulse
      // that long after the first. Beams the slot lacks are left out
      drive(slot: number, passes: { role: InRole; ms: number; bounceMs?: number }[], opt: { fromGo?: boolean; holdMs?: number } = {}) {
        catchUp();
        const x = S[slot - 1],
          from = opt.fromGo && (x.cd === 'run' || x.gone) ? x.t0 + x.goIn : now,
          hold = (opt.holdMs ?? 8) * 1000;
        for (const p of passes)
          for (const extra of p.bounceMs ? [0, p.bounceMs * 1000] : [0]) {
            const at = from + Math.round(p.ms * 1000) + extra;
            later(at, () => roleLevel(slot, p.role, true));
            later(at + hold, () => roleLevel(slot, p.role, false));
          }
      },
      // what the outputs of a slot do now (fitted or not), and its state
      slot(n: number) {
        const x = S[n - 1];
        return {
          outputs: Object.fromEntries(OUT.map(r => [r, outWanted(n - 1, r)])) as Record<OutRole, boolean>,
          state: x.state,
          lights: x.lights,
          cause: x.cause
        };
      },
      // the level of an output pin or chain bit
      pinLevel(pin: string) {
        if (tested('raw', pin)) return 1;
        const [k, n, r] = (pinFn[pin] || '').split(' ');
        if (k !== 'o') return null;
        return outWanted(Number(n) - 1, r as OutRole) !== !!C.slots[Number(n) - 1].outputs[r as OutRole]!.inv ? 1 : 0;
      },
      layout: () => structuredClone(C),
      saved: () => (store ? structuredClone(store) : null),
      identity: () => ({ ...ident }),
      asPort
    };
    // a Web Serial-like port the app's serial code can open
    function asPort(tickMs = 5) {
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null,
        off: (() => void) | null = null,
        timer: ReturnType<typeof setInterval> | null = null;
      const port: any = {
        // any: a Web Serial-like port
        getInfo: () => ({ usbVendorId: 0, usbProductId: 0, sim: 'rally' }),
        async open() {
          port.readable = new ReadableStream<Uint8Array>({
            start(c) {
              ctrl = c;
              off = sim.onData((b: Uint8Array) => {
                try {
                  ctrl!.enqueue(b);
                } catch (x) {
                  /* closed */
                }
              });
            },
            cancel() {
              if (off) off();
            }
          });
          port.writable = new WritableStream({
            write(chunk) {
              sim.write(chunk);
            }
          });
          timer = setInterval(sim.tick, tickMs);
          sim.start(); // (an AVR board resets when its port opens)
        },
        async close() {
          if (timer) clearInterval(timer);
          timer = null;
          sim.stop();
          if (off) off();
          off = null;
          try {
            if (ctrl) ctrl.close();
          } catch (x) {
            /* already closed */
          }
          ctrl = null;
          port.readable = null;
          port.writable = null;
        },
        async setSignals() {},
        async getSignals() {
          return { clearToSend: true, dataSetReady: true, dataCarrierDetect: false, ringIndicator: false };
        },
        readable: null,
        writable: null,
        sim
      };
      return port;
    }
    return sim;
  }
  const api = { createSim };
  root.RallyBoardSim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyBoardSim: typeof RallyBoardSimLib;
