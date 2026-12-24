// The SlotForge Rally board (docs/slotforge-rally/PROTOCOL.md, "SFRALLY" protocol 1): an Arduino Mega 2560, Uno R3, Nano V3 or an ESP32 with the sketch
// firmware/SlotForgeRally, at the beams, start lights, power relays and marshal buttons of one or more rally stages. This module is the app side of the line
// protocol, pure so it can be tested: the boards' pins, the roles, the ready-made layouts, the line parser, the command builders (every line at most 62
// characters) and the link of one board: the bootloader guard, the keep-alive, the clock (offset and rate), the numbered events with their gaps filled, the
// version and what an older sketch lacks. rallyboards.ts puts the links together and speaks with the engine.
//
// Times: the board stamps every edge with its own microsecond clock (boardUs). `at` is the same moment on the PC clock (ms, performance.now()), mapped from
// the board's 250 ms ticks: the lowest (arrival - tick) is the tick with the least delay, and the slope of those minima over minutes is the board's rate
// error (an Uno's or Nano's resonator is up to 0.5 % off: 0.6 s on a 120 s stage).
//
// link.on(f) gets SF.RallyBoardMessage: events at a moment ('pass', 'double', 'held', 'marshal', 'countdown', 'green', 'jump', 'begin', 'finish',
// 'maxTime'), always in the board's order, and notes ('hello', 'ready', 'restart', 'otherSketch', 'state', 'safe', 'layout', 'finder', 'gone', 'info', 'error').
const RallyLinkLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Kind = SF.RallyBoardKind;
  type InRole = SF.RallyBoardInRole;
  type OutRole = SF.RallyBoardOutRole;
  type InPin = SF.RallyBoardInPin;
  type OutPin = SF.RallyBoardOutPin;
  type Layout = SF.RallyBoardLayout;
  type Option = SF.RallyBoardOption;
  type Feature = SF.RallyBoardFeature;

  const VERSION = '1.0.2', // (the sketch this app carries: SFR_FW_VERSION; tests/rallysketch.test.ts compares them)
    PROTO = 1,
    BAUD = 115200,
    TEXT_MAX = 58, // (a line of the board: its text, and the check behind it makes 62)
    LINE_MAX = 62, // (and the newline: 63 bytes, all an AVR's serial buffer ever has room for)
    KEEPALIVE_MS = 500,
    HOLD_MAX_MS = 20000, // (the longest wait of a START: ten reds 3 s apart on five lamps, and 5 s after the last)
    TICK_MS = 250;

  // ---- the boards ----
  const BOARDS: Kind[] = ['mega', 'uno', 'nano', 'esp32'];
  const boardOf = (b: unknown): Kind => (BOARDS.includes(b as Kind) ? (b as Kind) : 'mega');
  const BOARD_NAMES: Record<Kind, string> = {
    mega: 'Arduino Mega 2560',
    uno: 'Arduino Uno R3',
    nano: 'Arduino Nano V3',
    esp32: 'ESP32 (DevKit / WROOM-32)'
  };
  const range = (p: string, a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => p + (a + i));
  const io = (...n: number[]) => n.map(x => 'IO' + x);
  const ESP_PINS = io(2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39);
  const UNO_PINS = [...range('D', 2, 13), ...range('A', 0, 5)];
  const UNO: SF.RallyBoardInfo = {
    pins: UNO_PINS,
    fast: new Set(UNO_PINS),
    noInput: new Set(),
    noOutput: new Set(['D13']), // (the bootloader blinks it after every reset)
    noPullup: new Set(),
    noPower: new Set(),
    chain: { data: 'D11', clock: 'D13', latch: 'D8', oe: 'D10' },
    srDefault: 2,
    slots: 2,
    resUs: 4,
    store: 'eeprom',
    history: 24
  };
  const INFO: Record<Kind, SF.RallyBoardInfo> = {
    mega: {
      pins: [...range('D', 2, 53), ...range('A', 0, 15)],
      fast: new Set([...range('A', 8, 15), ...range('D', 10, 15), ...range('D', 50, 53), 'D2', 'D3', ...range('D', 18, 21)]),
      noInput: new Set(),
      noOutput: new Set(['D13']),
      noPullup: new Set(),
      noPower: new Set(),
      chain: { data: 'D44', clock: 'D45', latch: 'D46', oe: 'D47' },
      srDefault: 0,
      slots: 4,
      resUs: 4,
      store: 'eeprom',
      history: 64
    },
    uno: UNO,
    nano: UNO,
    esp32: {
      pins: ESP_PINS,
      fast: new Set(ESP_PINS.filter(p => !['IO2', 'IO12', 'IO15'].includes(p))),
      noInput: new Set(io(2, 12, 15)), // (strapping pins: lamps only)
      noOutput: new Set(io(34, 35, 36, 39)),
      noPullup: new Set(io(34, 35, 36, 39)),
      noPower: new Set(io(2, 5, 12, 14, 15)), // (they move while the chip starts)
      chain: { data: 'IO15', clock: 'IO2', latch: 'IO12', oe: 'IO4' },
      srDefault: 0,
      slots: 3,
      resUs: 1,
      store: 'nvs',
      history: 512
    }
  };
  const infoOf = (b?: unknown) => INFO[boardOf(b)];
  const SR_MAX = 4,
    Q_MAX = 32;
  const chainPins = (b?: unknown) => Object.values(infoOf(b).chain);
  // a pin name as the protocol writes it: 'D2', 'A8', 'IO13', 'Q5'; ESP32 names in other spellings ('GPIO13', 'G13', 'D13') are made 'IO13'
  function normPin(p: unknown, board?: unknown): string | null {
    const s = String(p ?? '')
      .trim()
      .toUpperCase();
    let m = /^Q(\d{1,2})$/.exec(s);
    if (m) return Number(m[1]) < Q_MAX ? 'Q' + Number(m[1]) : null;
    if (boardOf(board) === 'esp32') {
      m = /^(?:GPIO|IO|G|D)(\d{1,2})$/.exec(s);
      const n = m ? 'IO' + Number(m[1]) : '';
      return ESP_PINS.includes(n) ? n : null;
    }
    m = /^([DA])(\d{1,2})$/.exec(s);
    const n = m ? m[1] + Number(m[2]) : '';
    return infoOf(board).pins.includes(n) ? n : null;
  }
  const isQ = (p: string) => /^Q\d+$/.test(p);
  const qIndex = (p: string) => (isQ(p) ? Number(p.slice(1)) : -1);
  // how the app shows a pin: 'D2', 'A8', 'GPIO 13', 'Q5 (chip 1, QF)'
  function pinLabel(p: string) {
    if (isQ(p)) {
      const n = qIndex(p);
      return `${p} (chip ${Math.floor(n / 8) + 1}, Q${'ABCDEFGH'[n % 8]})`;
    }
    return /^IO\d+$/.test(p) ? 'GPIO ' + p.slice(2) : p;
  }

  // ---- roles (the names are the protocol's) ----
  const IN_ROLES: { key: InRole; label: string }[] = [
    { key: 'start', label: 'Start' },
    { key: 'split1', label: 'Split 1' },
    { key: 'split2', label: 'Split 2' },
    { key: 'split3', label: 'Split 3' },
    { key: 'split4', label: 'Split 4' },
    { key: 'finish', label: 'Finish' },
    { key: 'lap1', label: 'Lap line' },
    { key: 'lap2', label: 'Lap line, lane 2' },
    { key: 'marshal', label: 'Marshal button' }
  ];
  const OUT_ROLES: { key: OutRole; label: string }[] = [
    { key: 'red1', label: 'Red 1' },
    { key: 'red2', label: 'Red 2' },
    { key: 'red3', label: 'Red 3' },
    { key: 'red4', label: 'Red 4' },
    { key: 'red5', label: 'Red 5' },
    { key: 'green', label: 'Green' },
    { key: 'amber', label: 'Amber' },
    { key: 'power', label: 'Power relay' },
    { key: 'beep', label: 'Beeper' }
  ];
  const IN_KEYS = IN_ROLES.map(r => r.key),
    OUT_KEYS = OUT_ROLES.map(r => r.key),
    BEAMS = IN_KEYS.slice(0, 8);
  // the protocol takes role names in any case; the app keeps them as written here
  const inRole = (s: unknown) => IN_KEYS.find(k => k === String(s ?? '').toLowerCase()) || null;
  const outRole = (s: unknown) => OUT_KEYS.find(k => k === String(s ?? '').toLowerCase()) || null;
  const FEATURES: Feature[] = ['seq', 'start', 'cut', 'held', 'xb', 'finder', 'test', 'chain', 'name', 'noisy'];

  // ---- layouts ----
  const LIMITS: Record<Option, [low: number, high: number, dflt: number, zero?: boolean]> = {
    glitch: [0, 10000, 300],
    debounce: [1, 200, 20],
    held: [50, 5000, 250],
    safe: [1000, 60000, 2000, true],
    sr: [0, SR_MAX, 0]
  };
  const OPTIONS = Object.keys(LIMITS) as Option[];
  const BLACKOUT = 20,
    BLACKOUT_MAX = 60000;
  const optionOk = (k: Option, v: unknown): v is number =>
    Number.isInteger(v) && ((v === 0 && !!LIMITS[k][3]) || ((v as number) >= LIMITS[k][0] && (v as number) <= LIMITS[k][1]));
  const optionDefaults = (board?: unknown): Record<Option, number> => ({
    glitch: LIMITS.glitch[2],
    debounce: LIMITS.debounce[2],
    held: LIMITS.held[2],
    safe: LIMITS.safe[2],
    sr: infoOf(board).srDefault
  });
  function emptyLayout(board?: unknown): Layout {
    return {
      slots: Array.from({ length: infoOf(board).slots }, () => ({ inputs: {}, outputs: {}, mb: 'cut' as const })),
      options: optionDefaults(board)
    };
  }
  // why a pin cannot have this role ('' = it can), as the board would refuse it
  function problemOf(pin: string, role: InRole | OutRole, board?: unknown, sr = infoOf(board).srDefault) {
    const i = infoOf(board),
      input = IN_KEYS.includes(role as InRole);
    if (isQ(pin)) {
      if (input) return `${pin} is an output of the 74HC595 chain`;
      return qIndex(pin) < 8 * sr ? '' : `${pin} is not on the 74HC595 chain (${sr} chip${sr === 1 ? '' : 's'})`;
    }
    if (!i.pins.includes(pin)) return `${pin} is not a pin of this board`;
    if (sr && chainPins(board).includes(pin)) return `${pin} drives the 74HC595 chain`;
    if (input && i.noInput.has(pin)) return `${pin} can't be an input`;
    if (!input && i.noOutput.has(pin)) return `${pin} can't be an output`;
    if (role === 'power' && i.noPower.has(pin)) return `${pin} moves while the board starts: not for a power relay`;
    return '';
  }
  // a stored or reported layout, cleaned: only the board's pins, valid for their role, each pin once; the settings in their ranges
  function cleanLayout(x: unknown, board?: unknown): Layout {
    const src: any = x && typeof x === 'object' ? x : {}, // any: a stored layout, checked field by field
      out = emptyLayout(board),
      used = new Set<string>();
    for (const k of OPTIONS) if (src.options && optionOk(k, src.options[k])) out.options[k] = src.options[k];
    const take = (v: any, role: InRole | OutRole) => {
      // any: as above
      const pin = v && typeof v === 'object' ? normPin(v.pin, board) : null;
      if (!pin || used.has(pin) || problemOf(pin, role, board, out.options.sr)) return null;
      used.add(pin);
      return { pin, inv: (v.inv ? 1 : 0) as 0 | 1 };
    };
    out.slots.forEach((slot, i) => {
      const s = Array.isArray(src.slots) ? src.slots[i] : null;
      if (!s || typeof s !== 'object') return;
      slot.mb = s.mb === 'rep' ? 'rep' : 'cut';
      for (const r of IN_KEYS) {
        const v = s.inputs && s.inputs[r],
          p = take(v, r);
        if (!p) continue;
        const bo = Math.floor(Number(v.blackoutMs ?? BLACKOUT));
        slot.inputs[r] =
          r === 'marshal'
            ? { ...p, blackoutMs: 0, edge: 'b' }
            : { ...p, blackoutMs: bo >= 0 && bo <= BLACKOUT_MAX ? bo : BLACKOUT, edge: v.edge === 'c' ? 'c' : 'b' };
      }
      for (const r of OUT_KEYS) {
        const p = take(s.outputs && s.outputs[r], r);
        if (p) slot.outputs[r] = p;
      }
    });
    return out;
  }
  const hasRole = (s: SF.RallyBoardSlot) => Object.keys(s.inputs).length + Object.keys(s.outputs).length > 0;
  const sameLayout = (a: Layout, b: Layout) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));
  // (the keys in one order; the option of a slot without a role is not on the board's list when it is the default)
  const canon = (l: Layout) => [
    OPTIONS.map(k => l.options[k]),
    l.slots.map(s => [
      s.mb,
      IN_KEYS.map(r => {
        const p = s.inputs[r];
        return p ? [p.pin, p.inv, p.blackoutMs, p.edge] : 0;
      }),
      OUT_KEYS.map(r => {
        const p = s.outputs[r];
        return p ? [p.pin, p.inv] : 0;
      })
    ])
  ];
  // what to look at (not refused by the board): { slot, role, text }
  function check(lay: Layout, board?: unknown) {
    const warn: { slot: number; role?: InRole | OutRole; text: string }[] = [],
      i = infoOf(board);
    lay.slots.forEach((s, k) => {
      const slot = k + 1;
      for (const r of BEAMS) {
        const p = s.inputs[r];
        if (!p) continue;
        if (!i.fast.has(p.pin))
          warn.push({ slot, role: r, text: `${p.pin} is a slow pin: this beam is timed to about 1 ms, not to a few µs.` });
        if (i.noPullup.has(p.pin))
          warn.push({
            slot,
            role: r,
            text: `${pinLabel(p.pin)} has no pull-up: use a sensor with its own, or a 10 k resistor to 3V3.`
          });
      }
      if (s.inputs.lap2 && !s.inputs.lap1) warn.push({ slot, role: 'lap2', text: 'Lane 2 has a lap line, lane 1 has none.' });
      if (!!s.inputs.start !== !!s.inputs.finish)
        warn.push({
          slot,
          text: s.inputs.start ? 'This stage has a start beam but no finish.' : 'This stage has a finish beam but no start.'
        });
      if (hasRole(s) && !s.outputs.power) warn.push({ slot, role: 'power', text: 'No power relay: the board cannot cut this stage.' });
    });
    return warn;
  }

  // ---- the ready-made layouts ----
  type Ready = { key: string; label: string; boards: Kind[]; make: (board: Kind) => Layout };
  // roles -> pins, in the order given
  function slotOf(
    inputs: Partial<Record<InRole, string>>,
    outs: Partial<Record<OutRole, string>>,
    blackout: Partial<Record<InRole, number>> = {}
  ) {
    const s: SF.RallyBoardSlot = { inputs: {}, outputs: {}, mb: 'cut' };
    for (const [r, pin] of Object.entries(inputs) as [InRole, string][])
      s.inputs[r] = { pin, inv: 0, blackoutMs: r === 'marshal' ? 0 : (blackout[r] ?? BLACKOUT), edge: 'b' };
    for (const [r, pin] of Object.entries(outs) as [OutRole, string][]) s.outputs[r] = { pin, inv: 0 };
    return s;
  }
  // five reds and a green on six pins, and the power relay
  const lamps = (pins: string[], power: string): Partial<Record<OutRole, string>> => ({
    red1: pins[0],
    red2: pins[1],
    red3: pins[2],
    red4: pins[3],
    red5: pins[4],
    green: pins[5],
    power
  });
  const chip = (first: number) => lamps(range('Q', first, first + 5), 'Q' + (first + 6));
  const filled = (board: Kind, ...slots: SF.RallyBoardSlot[]): Layout => {
    const l = emptyLayout(board);
    slots.forEach((s, i) => (l.slots[i] = s));
    return l;
  };
  const BOARD_B = () =>
    slotOf({ start: 'IO34', split1: 'IO35', finish: 'IO32', marshal: 'IO33' }, lamps(io(16, 17, 18, 19, 21, 22), 'IO23'));
  const READY: Ready[] = [
    {
      key: 'p2p1',
      label: '1 point-to-point stage',
      boards: ['uno', 'nano'],
      make: b => filled(b, slotOf({ start: 'D2', finish: 'D3', split1: 'D4', marshal: 'D5' }, chip(0)))
    },
    {
      key: 'laps2',
      label: '2 lap loops',
      boards: ['uno', 'nano'],
      make: b => filled(b, slotOf({ lap1: 'D2', marshal: 'D4' }, chip(0)), slotOf({ lap1: 'D3', marshal: 'D5' }, chip(8)))
    },
    {
      key: 'hall',
      label: 'Loop, climb and twin stage',
      boards: ['mega'],
      make: b =>
        filled(
          b,
          slotOf({ lap1: 'A8', marshal: 'D2' }, lamps(range('D', 22, 27), 'D40')),
          slotOf({ start: 'A9', split1: 'A10', split2: 'A11', finish: 'A12', marshal: 'D3' }, lamps(range('D', 28, 33), 'D41'), {
            split2: 50
          }),
          slotOf({ lap1: 'A13', lap2: 'A14', marshal: 'D18' }, lamps(range('D', 34, 39), 'D42'))
        )
    },
    {
      key: 'four',
      label: '4 stages with up to 2 splits',
      boards: ['mega'],
      make: b =>
        filled(
          b,
          slotOf({ start: 'A8', split1: 'A9', split2: 'A10', finish: 'A11', marshal: 'D44' }, lamps(range('D', 22, 27), 'D40')),
          slotOf({ start: 'A12', split1: 'A13', split2: 'A14', finish: 'A15', marshal: 'D45' }, lamps(range('D', 28, 33), 'D41')),
          slotOf({ start: 'D50', split1: 'D51', split2: 'D52', finish: 'D53', marshal: 'D46' }, lamps(range('D', 34, 39), 'D42')),
          slotOf({ start: 'D10', split1: 'D11', split2: 'D12', finish: 'D14', marshal: 'D47' }, lamps(range('D', 4, 9), 'D43'))
        )
    },
    { key: 'esp1', label: '1 point-to-point stage', boards: ['esp32'], make: b => filled(b, BOARD_B()) },
    {
      key: 'esp2',
      label: '2 point-to-point stages',
      boards: ['esp32'],
      make: b =>
        filled(
          b,
          BOARD_B(),
          slotOf({ start: 'IO36', split1: 'IO39', finish: 'IO25', marshal: 'IO26' }, lamps(io(4, 5, 13, 14, 15, 2), 'IO27'))
        )
    }
  ];
  // the ready-made layouts of a board: [{ key, label, layout }]
  const readyLayouts = (board?: unknown) =>
    READY.filter(r => r.boards.includes(boardOf(board))).map(r => ({ key: r.key, label: r.label, layout: r.make(boardOf(board)) }));

  // ---- commands: each one line without its newline, checked ----
  const line = (s: string) => {
    if (s.length > LINE_MAX || !/^[\x20-\x7e]+$/.test(s)) throw new RangeError('not a protocol line: ' + s);
    return s;
  };
  const enc = (s: string) => Uint8Array.from(Array.from(line(s) + '\n', c => c.charCodeAt(0)));
  const int = (v: unknown, lo: number, hi: number, dflt: number) => {
    const n = Math.round(Number(v ?? NaN));
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt;
  };
  const cleanName = (s: unknown) =>
    String(s ?? '')
      .normalize('NFKD')
      .replace(/[^\x20-\x7e]/g, '')
      .trim()
      .slice(0, 20)
      .trim();
  const C = {
    hello: () => '?',
    keepalive: () => '!',
    id: (letter?: string, uid?: string | null) => line(letter ? `ID ${letter.toUpperCase()}${uid ? ' ' + uid.toUpperCase() : ''}` : 'ID'),
    name: (text: string) => line(`NAME ${cleanName(text)}`.trim()),
    input: (slot: number, role: InRole, p: InPin | null) =>
      line(
        p
          ? `IN ${slot} ${role} ${p.pin} ${p.inv ? 1 : 0} ${int(p.blackoutMs, 0, BLACKOUT_MAX, BLACKOUT)} ${p.edge}`
          : `IN ${slot} ${role} -`
      ),
    output: (slot: number, role: OutRole, p: OutPin | null) =>
      line(p ? `OUT ${slot} ${role} ${p.pin} ${p.inv ? 1 : 0}` : `OUT ${slot} ${role} -`),
    marshalMode: (slot: number, mb: 'cut' | 'rep') => line(`SO ${slot} mb ${mb}`),
    option: (key: Option, value: number) => line(`O ${key} ${value}`),
    dump: () => 'DUMP',
    save: () => 'SAVE',
    load: () => 'LOAD',
    forget: (all = false) => (all ? 'FORGET ALL' : 'FORGET'),
    finder: (on: boolean) => 'F ' + (on ? 1 : 0),
    testOutput: (slot: number, role: OutRole, ms = 500) => line(`TEST ${slot} ${role} ${int(ms, 20, 10000, 500)}`),
    testLights: (slot: number, ms = 2000) => line(`TEST ${slot} LIGHTS ${int(ms, 20, 10000, 2000)}`),
    testCountdown: (slot: number, style: string, stepMs = 1000) => line(`TEST ${slot} CD ${style} ${int(stepMs, 200, 5000, 1000)}`),
    testPin: (pin: string, ms = 500) => line(`TEST PIN ${pin} ${int(ms, 20, 10000, 500)}`),
    testOff: () => 'TEST OFF',
    arm: (slot: number, a: SF.RallyBoardArm = {}) =>
      line(
        `ARM ${slot} beg=${a.beg || 's'} fin=${a.fin || 'f'} n=${int(a.n, 1, 255, 1)} max=${int(a.maxMs, 0, 3600000, 0)} add=${int(a.addMs, 0, 5000, 0)}` +
          ` cut=${a.cut ? 1 : 0} pf=${a.powerOffAtFinish ? 1 : 0} go=${a.waitForGo ? 1 : 0}`
      ),
    start: (slot: number, s: SF.RallyBoardStart = {}) =>
      line(
        `START ${slot} ${s.style || 'R'} ${int(s.stepMs, 200, 5000, 1000)} ${int(s.holdMs, 0, HOLD_MAX_MS, 0)}` +
          ` j=${s.jump || 'a'} jb=${s.jumpEdge || 'b'} pw=${s.power || 'g'} r=${int(s.reds, 0, 5, 5)}`
      ),
    stop: (slot: number) => line('STOP ' + slot),
    abort: (slot: number) => line('ABORT ' + slot),
    clear: (slot: number) => line('CLR ' + slot),
    power: (slot: number, on: boolean) => line(`P ${slot} ${on ? 1 : 0}`),
    lights: (slot: number, state: string) => line(`L ${slot} ${state}`),
    resend: (seq: number) => line('RE ' + seq)
  };
  // the commands that put a whole layout on the board: FORGET, the chain, one IN / OUT per function (SAVE keeps it)
  function layoutCommands(lay: Layout, board?: unknown) {
    const l = cleanLayout(lay, board),
      d = optionDefaults(board),
      out = [C.forget()];
    for (const k of ['sr', 'glitch', 'debounce', 'held', 'safe'] as Option[])
      if (l.options[k] !== d[k]) out.push(C.option(k, l.options[k]));
    l.slots.forEach((s, i) => {
      for (const r of IN_KEYS) if (s.inputs[r]) out.push(C.input(i + 1, r, s.inputs[r]!));
      for (const r of OUT_KEYS) if (s.outputs[r]) out.push(C.output(i + 1, r, s.outputs[r]!));
      if (s.mb !== 'cut') out.push(C.marshalMode(i + 1, s.mb));
    });
    return out;
  }

  // ---- the parser: bytes in, lines out ----
  // (skip: it begins in the middle of a line, which is no message)
  // the check behind a line of the board: the CRC-8 (polynomial 0x07, start 0) of its text
  function crc8(s: string) {
    let c = 0;
    for (let i = 0; i < s.length; i++) {
      c ^= s.charCodeAt(i);
      for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 7) & 255 : (c << 1) & 255;
    }
    return c;
  }
  const withCheck = (s: string) => s + ' *' + crc8(s).toString(16).toUpperCase().padStart(2, '0');
  // state.checked: this board sends a check behind every line (sketch 1.0.2), so one without it is damaged too
  function lineReader(skip = false, state = { checked: false }, damaged: (text: string) => void = () => {}) {
    let buf = '';
    const take = (s: string, lines: string[]) => {
      const m = / \*([0-9A-F]{2})$/.exec(s),
        text = m ? s.slice(0, -4) : s;
      if (m ? crc8(text) === parseInt(m[1], 16) : !state.checked) {
        if (m) state.checked = true;
        lines.push(text);
      } else if (m || /^[A-Z]/.test(s)) damaged(s); // (not the boot banner of an ESP32, which is in small letters)
    };
    return (bytes: Iterable<number> | ArrayLike<number>) => {
      const lines: string[] = [];
      for (const b of Array.from(bytes as ArrayLike<number>)) {
        if (b === 10) {
          if (!skip) take(buf, lines);
          skip = false;
          buf = '';
        } else if (b >= 32 && b < 127) {
          buf += String.fromCharCode(b);
          if (buf.length > 200) buf = ''; // (noise without a newline is dropped)
        } // (a CR and other control bytes are left out)
      }
      return lines;
    };
  }
  const US = /^\d{1,16}$/; // (16 digits: below 2^53 for 285 years, an exact Number)
  const usOf = (s: string | undefined) => (s !== undefined && US.test(s) ? Number(s) : NaN);
  const intOf = (s: string | undefined, lo: number, hi: number) => {
    const n = s !== undefined && /^\d{1,5}$/.test(s) ? Number(s) : NaN;
    return n >= lo && n <= hi ? n : NaN;
  };
  const STATES: Record<string, SF.RallyBoardState['state']> = {
    i: 'idle',
    a: 'armed',
    c: 'countdown',
    r: 'running',
    f: 'finished',
    m: 'maxTime',
    j: 'jump',
    x: 'aborted'
  };
  const CAUSES: Record<string, SF.RallyBoardState['cause']> = {
    '-': 'app',
    m: 'marshal',
    x: 'maxTime',
    s: 'safe',
    j: 'jump',
    f: 'finish',
    t: 'test'
  };
  const PLAIN: Record<string, string> = { GO: 'green', JS: 'jump', RB: 'begin', FIN: 'finish', MT: 'maxTime' };
  // one line -> a message, or null for anything that is not the protocol's (a boot banner, noise). Fields after the known ones are ignored.
  function parseLine(text: string): any {
    // any: a message (its fields depend on its type)
    const f = String(text || '')
        .trim()
        .split(/ +/),
      t = f[0];
    const seq = intOf(f[1], 0, 65535),
      slot = intOf(f[2], 1, 4);
    switch (t) {
      case 'HELLO': {
        if (f[1] !== 'SFRALLY') return /^SF[A-Z]+$/.test(f[1] || '') ? { type: 'otherSketch', sketch: f[1], fw: f[2] || '' } : null;
        const kv = Object.fromEntries(f.slice(5).map(x => x.split('=')));
        return {
          type: 'hello',
          version: {
            fw: f[2] || '',
            proto: Number(f[3]) || 0,
            board: boardOf(f[4]),
            id: /^[A-Z]$/.test(kv.id || '') ? kv.id : null,
            uid: /^[0-9A-F]{8}$/.test(kv.uid || '') ? kv.uid : null
          }
        };
      }
      case 'CAPS':
        return {
          type: 'caps',
          caps: Object.fromEntries(
            f
              .slice(1)
              .filter(x => /^[a-z]+=\S+$/.test(x))
              .map(x => x.split('='))
          )
        };
      case 'NAME':
        return { type: 'name', name: String(text).trim().slice(4).trim() };
      case 'T':
        return Number.isFinite(usOf(f[1])) ? { type: 'tick', us: usOf(f[1]) } : null;
      case 'X':
      case 'XB': {
        const role = inRole(f[3]),
          us = usOf(f[4]);
        return seq && slot && role && Number.isFinite(us) ? { type: t === 'X' ? 'pass' : 'double', seq, slot, role, us } : null;
      }
      case 'H': {
        const role = inRole(f[3]),
          us = usOf(f[5]);
        return seq >= 0 && slot && role && /^[01]$/.test(f[4] || '') && Number.isFinite(us)
          ? { type: 'held', seq, slot, role, on: f[4] === '1', us }
          : null;
      }
      case 'M':
        return seq >= 0 && slot && /^[01]$/.test(f[3] || '') && Number.isFinite(usOf(f[4]))
          ? { type: 'marshal', seq, slot, on: f[3] === '1', us: usOf(f[4]) }
          : null;
      case 'CD':
        return seq && slot && Number.isFinite(usOf(f[3])) && Number.isFinite(usOf(f[4]))
          ? { type: 'countdown', seq, slot, us: usOf(f[3]), goUs: usOf(f[4]) }
          : null;
      case 'GO':
      case 'JS':
      case 'RB':
      case 'FIN':
      case 'MT':
        return seq && slot && Number.isFinite(usOf(f[3])) ? { type: PLAIN[t], seq, slot, us: usOf(f[3]) } : null;
      case 'Q': {
        const s = intOf(f[1], 1, 4);
        if (!s || !/^[01-]$/.test(f[2] || '') || !/^[0-5GSYAT]$/.test(f[3] || '') || !STATES[f[4]] || !CAUSES[f[5]]) return null;
        return {
          type: 'state',
          state: { slot: s, power: f[2] === '-' ? null : f[2] === '1', lights: f[3], state: STATES[f[4]], cause: CAUSES[f[5]] }
        };
      }
      case 'S':
        return f[1] === '1' || f[1] === '0' ? { type: 'safe', on: f[1] === '1' } : null;
      case 'N': {
        const s = intOf(f[1], 1, 4);
        return s && IN_ROLES.some(r => r.key === f[2]) && /^[01]$/.test(f[3] || '')
          ? { type: 'noisy', slot: s, role: f[2], on: f[3] === '1' }
          : null;
      }
      case 'K':
        return { type: 'ack', seq };
      case 'F':
        return /^(D|A|IO)\d{1,2}$/.test(f[1] || '') && /^[01]$/.test(f[2] || '')
          ? { type: 'finder', pin: f[1], level: Number(f[2]), us: usOf(f[3]) }
          : null;
      case 'IN': {
        const s = intOf(f[1], 1, 4),
          role = inRole(f[2]);
        if (!s || !role || f.length < 7) return null;
        const pin =
          f[3] === '-' ? null : { pin: f[3], inv: f[4] === '1' ? 1 : 0, blackoutMs: Number(f[5]) || 0, edge: f[6] === 'c' ? 'c' : 'b' };
        return { type: 'in', slot: s, role, pin };
      }
      case 'OUT': {
        const s = intOf(f[1], 1, 4),
          role = outRole(f[2]);
        if (!s || !role || f.length < 5) return null;
        return { type: 'out', slot: s, role, pin: f[3] === '-' ? null : { pin: f[3], inv: f[4] === '1' ? 1 : 0 } };
      }
      case 'SO':
        return intOf(f[1], 1, 4) && f[2] ? { type: 'slotOption', slot: Number(f[1]), key: f[2], value: f[3] || '' } : null;
      case 'O':
        return /^[a-z]+$/.test(f[1] || '') && /^\d+$/.test(f[2] || '') ? { type: 'option', key: f[1], value: Number(f[2]) } : null;
      case 'ID':
        return { type: 'id', id: /^[A-Z]$/.test(f[1] || '') ? f[1] : null, uid: /^[0-9A-F]{8}$/.test(f[2] || '') ? f[2] : null };
      case 'D.':
        return { type: 'dumpEnd', lines: Number(f[1]) };
      case 'I':
        return { type: 'info', text: f.slice(1).join(' ') };
      case 'E':
        return { type: 'error', text: f.slice(1).join(' ') };
      default:
        return null;
    }
  }

  // ---- the board's clock on the PC's ----
  // A tick (board x ms) arrives at a ms: d = a - x is the offset plus the delay on the way. The lowest d of the last ticks is the offset; over minutes the
  // lowest d of every 30 s lie on a line, whose slope is the rate error. toPc(us) = x + slope * x + the lowest rest of the last 20 ticks.
  function createClock(o: { ppm?: number; correct?: boolean } = {}) {
    const KEEP_MS = 600000,
      BUCKET_MS = 30000,
      FIRST_MS = 20000,
      SURE_MS = 120000,
      LATE_MS = 1000, // (a tick that comes later than this waited somewhere: it says nothing about the offset)
      STAYS_MS = 4000,
      OTHER_MS = 5000;
    let pts: { x: number; d: number }[] = [],
      base = 0, // (the d of the first tick: the fit works on small numbers)
      x0 = 0,
      slope = o.ppm ? -o.ppm / (1e6 + o.ppm) : 0,
      sure = false,
      fitted = false,
      fitAt = 0,
      lastX = 0,
      late: { from: number; low: number } | null = null; // since when every tick is late, and by how much at least
    const correct = o.correct !== false;
    const line2 = (p: { x: number; d: number }[]) => {
      const n = p.length,
        mx = p.reduce((s, q) => s + q.x, 0) / n,
        md = p.reduce((s, q) => s + q.d, 0) / n;
      let xx = 0,
        xd = 0;
      for (const q of p) {
        xx += (q.x - mx) * (q.x - mx);
        xd += (q.x - mx) * (q.d - md);
      }
      return xx > 0 ? xd / xx : 0;
    };
    function fit() {
      const span = pts[pts.length - 1].x - pts[0].x;
      if (span < FIRST_MS) return;
      const w = Math.min(BUCKET_MS, span / 5);
      let k = line2(pts);
      for (let round = 0; round < 4; round++) {
        // the lowest point of every bucket, seen along the line so far
        const low = new Map<number, { x: number; d: number }>();
        for (const p of pts) {
          const b = Math.floor((p.x - pts[0].x) / w),
            q = low.get(b);
          if (!q || p.d - k * p.x < q.d - k * q.x) low.set(b, p);
        }
        k = line2([...low.values()]);
      }
      // (a crystal or a resonator is at most 1 % off: more is a clock that jumped)
      if (Math.abs(k) > 0.01) return;
      if (sure && span < SURE_MS) return;
      slope = k;
      fitted = true;
      sure = span >= SURE_MS;
    }
    const rest = (k = correct ? slope : 0) => Math.min(...pts.slice(-20).map(p => p.d - k * p.x));
    return {
      // a tick (board us) arrived at the PC time arrival (ms); true when the board's clock started again: its time went back. One that is only late waited on
      // the way (a page that stood still reads a whole queue at once) and changes nothing, unless the lateness stays: then the clock is another one
      tick(boardUs: number, arrival: number) {
        const x = boardUs / 1000;
        let again = pts.length > 0 && x < lastX;
        lastX = x;
        if (pts.length && !again) {
          const by = arrival - x - base - slope * (x - x0) - rest(slope);
          if (by <= LATE_MS) late = null;
          // (a queue that empties: every tick is less late than the one before)
          else if (!late || by < late.low - 50) late = { from: arrival, low: by };
          if (late && arrival - late.from < STAYS_MS) return false;
          again = !!late && by > OTHER_MS;
        }
        if (again) pts = [];
        if (!pts.length) {
          late = null;
          base = arrival - x;
          x0 = x;
          fitAt = 0;
        }
        const p = { x: x - x0, d: arrival - x - base };
        pts.push(p);
        while (pts[0].x < p.x - KEEP_MS) pts.shift();
        if (p.x >= fitAt) {
          fit();
          fitAt = p.x + 5000;
        }
        return again;
      },
      // (the rate belongs to the board: it stays)
      reset() {
        pts = [];
        late = null;
      },
      // the rate as measured on another day (before this one is measured)
      seed(ppm: number) {
        if (!fitted && Math.abs(ppm) <= 10000) slope = -ppm / (1e6 + ppm);
      },
      known: () => pts.length > 0,
      // PC ms per board ms
      factor: () => (correct ? 1 + slope : 1),
      // the board's own error: +1000 = it counts 1000 us too many in a second
      ppm: () => (1 / (1 + slope) - 1) * 1e6,
      // measured for two minutes: good to a few ppm, worth keeping with the board
      sure: () => sure,
      // a board time (us) on the PC clock (ms); null before the first tick
      toPc(boardUs: number) {
        if (!pts.length || !Number.isFinite(boardUs)) return null;
        const x = boardUs / 1000,
          k = correct ? slope : 0;
        return x + base + k * (x - x0) + rest();
      }
    };
  }

  // ---- versions ----
  // the longest wait of a START that a sketch takes (1.0.0: too short for ten slow reds on five lamps)
  const holdLimit = (fw: string) => (compareFw(fw, '1.0.1') < 0 ? 10000 : HOLD_MAX_MS);
  const semver = (s: string) => (/^(\d+)\.(\d+)\.(\d+)/.exec(s) || ['', '0', '0', '0']).slice(1).map(Number);
  const compareFw = (a: string, b: string) => {
    const x = semver(a),
      y = semver(b);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  };
  // what the app does without a feature, for the stage cards and Diagnostics
  const DEGRADE: Record<Feature, string> = {
    cut: 'Max-time cut by the app',
    start: 'Countdown by the app (±20 ms)',
    seq: 'No resend: a lost line stays lost',
    held: 'No "car on the line"',
    xb: 'No double-pulse hint',
    finder: 'Find the sensors needs a newer sketch',
    test: 'The outputs test needs a newer sketch',
    chain: 'No 74HC595 chain',
    name: 'The board keeps no name',
    noisy: 'A sensor that keeps switching is not named'
  };
  function sketchState(
    v: SF.RallyBoardVersion | null,
    features: Iterable<string>,
    other: string | null = null,
    expects = VERSION
  ): SF.RallyBoardSketchState {
    if (!v) return { state: other ? 'other' : 'none', fw: '', expects, missing: [], usable: false };
    const has = new Set(features),
      missing = FEATURES.filter(x => !has.has(x));
    if (v.proto > PROTO) return { state: 'proto', fw: v.fw, expects, missing, usable: false };
    const c = compareFw(v.fw, expects);
    return { state: c < 0 ? 'older' : c > 0 ? 'newer' : 'match', fw: v.fw, expects, missing, usable: true };
  }

  // ---- the link of one board ----
  const SEQ_N = 65535; // (numbers run 1..65535 and start again at 1)
  const seqAfter = (s: number) => (s % SEQ_N) + 1;
  const seqDiff = (from: number, to: number) => (to - from + SEQ_N) % SEQ_N;
  // commands that must never go out late: a countdown or a relay that starts seconds after the click
  const NOW_ONLY = /^(START|TEST (?!OFF)|P \d 1|ARM)/;
  // errors that answer no command
  const ASYNC_ERROR = /^(edges lost|queue full|gone )/;

  type LinkOptions = {
    now?: () => number;
    board?: Kind; // (what the port is believed to be, until HELLO)
    ppm?: number; // (the board's rate error as measured before)
    correctRate?: boolean;
    expects?: string; // (the sketch version of this app)
  };
  function createLink(o: LinkOptions = {}) {
    const clockNow = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const QUIET_MS = 400,
      GUARD_MS = 3000,
      OPEN_MS = 1200,
      GAP_MS = 700,
      ANSWER_MS = 1500;
    const subs = new Set<(e: SF.RallyBoardMessage) => void>(),
      clock = createClock({ ppm: o.ppm, correct: o.correctRate });
    let line0 = { checked: false }, // (what is known of the lines of this connection)
      damagedAt = 0, // (a damaged line came: the board says its state once more)
      askedAt = -Infinity,
      read = lineReader(false, line0, onDamaged),
      sender: ((b: Uint8Array) => void) | null = null,
      guard = false,
      openedAt = 0,
      heardAt = 0,
      listening = false,
      held: string[] = [],
      asked: number[] = [], // (when '?' went out and no HELLO came yet)
      ticksSinceHello = 0,
      lastSeq = 0,
      seqKnown = false,
      lastTick = 0, // (the board's clock at its last tick, and when that came)
      lastTickAt = 0,
      behind = 0, // (how often in a row the board named an older event as its last)
      before: number[] = [], // (the slots that were busy when the port was closed, until its numbers say that it is the same boot)
      // the port was closed and open again: is it the same boot? The first tick tells, by the last one of before (tick, at). any: parsed messages
      unsure: { lost: number[]; wait: any[]; tick: number; at: number } | null = null,
      gap: { at: number; tries: number; to: number; got: Map<number, any> } | null = null, // any: parsed event messages
      pingAt = 0;
    const L = {
      connected: false,
      version: null as SF.RallyBoardVersion | null,
      otherSketch: null as string | null,
      name: '',
      caps: {} as Record<string, string>,
      features: new Set<string>(),
      boot: 1,
      ready: false,
      safe: false,
      slots: [] as (SF.RallyBoardState | undefined)[], // slots[0] = slot 1, as the board last said
      held: new Set<string>(), // '2 start': a car stands on this beam
      noisy: new Set<string>(), // '2 start': this sensor keeps switching
      damaged: 0, // (lines that did not arrive whole)
      layout: null as Layout | null, // the last dump
      errors: 0,
      passes: 0,
      replyMs: null as number | null, // a keep-alive's way there and back
      lastDataAt: 0,
      lastLines: [] as { at: number; out: boolean; text: string }[],
      clock,
      board: (): Kind => (L.version ? L.version.board : boardOf(o.board)),
      has: (f: Feature) => L.features.has(f),
      sketch: () => sketchState(L.version, L.features, L.otherSketch, o.expects || VERSION),
      toPc: (boardUs: number) => clock.toPc(boardUs),
      lastSeq: () => lastSeq,
      // every event so far is in, and in order
      settled: () => L.connected && !unsure && !gap && clock.known(),
      on(f: (e: SF.RallyBoardMessage) => void) {
        subs.add(f);
        return () => void subs.delete(f);
      },
      setSender(f: ((b: Uint8Array) => void) | null) {
        sender = f;
      },
      // on for an AVR board: opening the port resets it, and a byte that arrives while its bootloader listens keeps it there
      setGuard(on: boolean) {
        guard = on;
      },
      // on for a port that may be another device's: nothing is sent until a Rally board is heard (it ticks by itself, four times a second)
      setListening(on: boolean) {
        listening = on;
      },
      setConnected(on: boolean) {
        if (on === L.connected) return;
        L.connected = on;
        openedAt = clockNow();
        heardAt = 0;
        L.lastDataAt = 0;
        held = [];
        asked = [];
        line0 = { checked: false };
        damagedAt = 0;
        read = lineReader(false, line0, onDamaged);
        if (!on) {
          L.noisy.clear();
          // (the numbers stay: a board that did not restart, an ESP32, sends what was missed. Its first tick tells)
          if (seqKnown) unsure = unsure ? { ...unsure, wait: [] } : { lost: busySlots(), wait: [], tick: lastTick, at: lastTickAt };
          gap = null;
          L.ready = false;
          L.version = null;
          L.otherSketch = null;
          pingAt = 0;
          const open = [job, ...jobs.splice(0)];
          job = null;
          open.forEach(j => j && j.done({ ok: false, text: 'disconnected' }));
          dump = null;
          clock.reset();
        } else L.send(C.hello());
      },
      // what a new link needs to go on where this one stopped (a port that is found again gets a link of its own); null: nothing was heard yet
      memory: (): SF.RallyBoardMemory | null =>
        seqKnown
          ? { boot: L.boot, seq: lastSeq, tick: unsure ? unsure.tick : lastTick, at: unsure ? unsure.at : lastTickAt, busy: unsure ? unsure.lost : busySlots(), ...(clock.known() || clock.sure() ? { ppm: clock.ppm() } : {}) } // prettier-ignore
          : null,
      // on a new link, at the board's hello: it is the board of that memory. When it kept running, it sends what was missed; else its runs are lost
      resume(m: SF.RallyBoardMemory) {
        const now = lastTickAt ? { tick: lastTick, at: lastTickAt } : null;
        if (m.ppm !== undefined) clock.seed(m.ppm);
        L.boot = m.boot;
        lastSeq = m.seq;
        seqKnown = true;
        gap = null;
        unsure = { lost: m.busy, wait: [], tick: m.tick, at: m.at };
        if (now) known(now.tick, now.at);
      },
      // the port lost bytes: what is left of the line before and of the one after is no line together. The numbers tell which events are missing
      broken() {
        read = lineReader(true, line0, onDamaged);
        damagedAt = clockNow() || 1;
      },
      send,
      feed,
      keepalive,
      request,
      readLayout,
      saveLayout,
      identify,
      health
    };

    const emit = (e: SF.RallyBoardMessage) =>
      subs.forEach(f => {
        try {
          f(e);
        } catch (x) {
          /* a listener problem never stops the stream */
        }
      });
    // a line that did not arrive whole is not believed. The numbers tell which event is missing, a question asks again by itself; the state of the stages
    // is asked for once more (keepalive), because nothing else would tell that it changed
    function onDamaged(text: string) {
      L.damaged++;
      log('(damaged) ' + text, false);
      damagedAt = clockNow() || 1;
    }
    const log = (text: string, out: boolean) => {
      L.lastLines.push({ at: clockNow(), out, text });
      if (L.lastLines.length > 300) L.lastLines.shift();
    };

    // ---- sending ----
    const quiet = () => {
      if (listening) return true;
      if (!guard) return false;
      const t = clockNow();
      return heardAt ? t - heardAt > QUIET_MS && t - heardAt < GUARD_MS : t - openedAt < OPEN_MS;
    };
    function put(cmd: string) {
      if (!sender || !L.connected) return;
      if (cmd === '?') asked.push(clockNow());
      if (cmd === '!') pingAt = clockNow();
      log(cmd, true);
      try {
        sender(enc(cmd));
      } catch (x) {
        /* the page reports a broken port */
      }
    }
    const flushHeld = () => held.splice(0).forEach(put);
    // 'sent'; 'held': the board is silent (its bootloader may be listening), it goes out when it is heard; 'refused': the same, for a command that must not
    // come late; 'closed'
    function send(cmd: string): 'sent' | 'held' | 'refused' | 'closed' {
      line(cmd);
      if (!L.connected || !sender) return 'closed';
      if (quiet()) {
        if (NOW_ONLY.test(cmd)) return 'refused';
        held = held.filter(h => h !== cmd);
        held.push(cmd);
        return 'held';
      }
      if (held.length) flushHeld();
      put(cmd);
      return 'sent';
    }
    // every KEEPALIVE_MS while the port is open
    function keepalive() {
      if (!L.connected) return;
      if (held.length && !quiet()) flushHeld();
      const t = clockNow();
      if (gap && t - gap.at > GAP_MS) {
        if (gap.tries < 2) askAgain();
        else closeGap();
      }
      if (job && t - job.at > ANSWER_MS) finishJob({ ok: false, text: 'no answer' });
      if (L.version && L.sketch().usable) send(C.keepalive());
      if (damagedAt && L.ready && !job && !gap && t - askedAt > 5000) {
        damagedAt = 0;
        askedAt = t;
        send(C.hello());
      } else if (!L.version && !L.otherSketch && !asked.some(a => t - a < 1000)) send(C.hello());
    }

    // ---- questions with an answer: one at a time, so the board's 64-byte buffer never runs over while it prints ----
    type Job = { cmd: string; at: number; done: (a: SF.RallyBoardAnswer) => void };
    const jobs: Job[] = [];
    let job: Job | null = null,
      dump: { layout: any; lines: number } | null = null; // any: a layout as the board writes it, cleaned at its end
    const TAGS: Record<string, RegExp> = {
      IN: /^IN /,
      OUT: /^OUT /,
      SO: /^SO /,
      O: /^O /,
      ID: /^ID /,
      NAME: /^NAME/,
      DUMP: /^D\. /,
      SAVE: /^I saved/,
      LOAD: /^I (loaded|config empty)/,
      FORGET: /^I forgotten/
    };
    function nextJob() {
      if (job || !jobs.length) return;
      job = jobs.shift()!;
      job.at = clockNow();
      if (job.cmd === 'DUMP') dump = { layout: emptyLayout(L.board()), lines: 0 };
      const went = send(job.cmd);
      if (went === 'closed') finishJob({ ok: false, text: 'disconnected' });
      else if (went === 'held') job.at += GUARD_MS;
    }
    function finishJob(a: SF.RallyBoardAnswer) {
      const j = job;
      job = null;
      if (j) j.done(a);
      nextJob();
    }
    function request(cmd: string): Promise<SF.RallyBoardAnswer> {
      return new Promise(done => {
        jobs.push({ cmd: line(cmd), at: 0, done });
        nextJob();
      });
    }
    const answered = (text: string, isError: boolean) => {
      if (!job) return;
      if (isError) {
        if (!ASYNC_ERROR.test(text.slice(2))) finishJob({ ok: false, text: text.slice(2) });
      } else if ((TAGS[job.cmd.split(' ')[0].toUpperCase()] || /$^/).test(text)) finishJob({ ok: true, text });
    };
    // the board's configuration; null when it did not come over whole
    async function readLayout(): Promise<Layout | null> {
      for (let i = 0; i < 2; i++) {
        const a = await request(C.dump());
        if (a.ok && a.text !== 'short') return L.layout;
      }
      return null;
    }
    // put a layout on the board and keep it there. On a refusal the board goes back to what it had saved, and errors tells which lines it refused
    async function saveLayout(lay: Layout): Promise<{ ok: boolean; errors: { cmd: string; text: string }[] }> {
      const errors: { cmd: string; text: string }[] = [],
        want = cleanLayout(lay, L.board());
      for (const cmd of layoutCommands(want, L.board())) {
        const a = await request(cmd);
        if (a.ok) continue;
        errors.push({ cmd, text: a.text });
        if (cmd === 'FORGET' || a.text === 'no answer' || a.text === 'disconnected') break;
      }
      if (!errors.length) {
        const got = await readLayout();
        if (!got || !sameLayout(got, want)) errors.push({ cmd: 'DUMP', text: 'the board has other pins than the app sent' });
      }
      if (!errors.length) {
        const a = await request(C.save());
        if (!a.ok) errors.push({ cmd: 'SAVE', text: a.text });
      }
      if (errors.length && errors[0].cmd !== 'FORGET') {
        await request(C.load());
        await readLayout();
      }
      return { ok: !errors.length, errors };
    }
    // the board's letter, its uid (only for a board without one) and its name
    async function identify(id: { letter?: string; uid?: string; name?: string }): Promise<SF.RallyBoardAnswer> {
      let a: SF.RallyBoardAnswer = { ok: true, text: '' };
      if (id.letter) a = await request(C.id(id.letter, L.version && !L.version.uid ? id.uid : null));
      if (a.ok && id.name !== undefined) a = await request(C.name(id.name));
      return a;
    }
    function health() {
      const t = clockNow();
      return {
        connected: L.connected,
        // (it ticks every 250 ms)
        silentMs: L.connected && L.lastDataAt ? t - L.lastDataAt : null,
        replyMs: L.replyMs,
        errors: L.errors,
        damaged: L.damaged,
        ppm: clock.known() ? clock.ppm() : null,
        ppmSure: clock.sure(),
        clockKnown: clock.known()
      };
    }

    // ---- receiving ----
    const busySlots = () => L.slots.filter(s => s && ['armed', 'countdown', 'running'].includes(s.state)).map(s => s!.slot);
    // the first tick after the port was closed: the same boot when the board's clock went on like the PC's. One that started again is behind by all it had
    // counted before (and by the time it was off), a tick that waited on the way only by its delay
    function known(tick: number, at: number) {
      const u = unsure!,
        gone = at - u.at,
        less = gone - (tick - u.tick) / 1000;
      unsure = null;
      before = u.lost;
      if (tick < u.tick || less > Math.max(1500 + 0.006 * gone, (u.tick / 1000) * 0.98)) restarted(u.lost, true);
      for (const [w, t] of u.wait) one(w, t, at);
    }
    // the board started again: a new clock, new numbers, an empty history, and its runs are gone
    function restarted(lost = busySlots(), keepSlots = false) {
      L.boot++;
      lastSeq = 0;
      seqKnown = true;
      behind = 0;
      gap = null;
      if (!keepSlots) L.slots = []; // (the hello block after a new connection has told them already)
      L.held.clear();
      L.noisy.clear();
      L.safe = false;
      emit({ type: 'restart', boot: L.boot, lost });
    }
    function deliver(m: any) {
      // any: a parsed event
      const at = clock.toPc(m.us),
        t = at === null ? clockNow() : at;
      const base = { uid: L.version ? L.version.uid : null, boot: L.boot, slot: m.slot, seq: m.seq, boardUs: m.us, at: t };
      if (m.type === 'pass') L.passes++;
      if (m.type === 'held') {
        const k = m.slot + ' ' + m.role;
        if (m.on) L.held.add(k);
        else L.held.delete(k);
      }
      const more: Record<string, unknown> =
        m.type === 'pass' || m.type === 'double'
          ? { role: m.role }
          : m.type === 'held'
            ? { role: m.role, on: m.on }
            : m.type === 'marshal'
              ? { on: m.on }
              : m.type === 'countdown'
                ? { goUs: m.goUs, goAt: clock.toPc(m.goUs) ?? t + (m.goUs - m.us) / 1000 }
                : {};
      emit({ type: m.type, ...base, ...more } as SF.RallyBoardEvent);
    }
    // ask for everything after the last event that came in order
    function askAgain() {
      gap!.at = clockNow();
      gap!.tries++;
      send(C.resend(seqAfter(lastSeq)));
    }
    function openGap(to: number, m?: any) {
      // any: as above
      if (!gap) {
        gap = { at: 0, tries: 0, to, got: new Map() };
        if (m) gap.got.set(m.seq, m);
        if (L.has('seq')) askAgain();
        // (between its hello and its features: asked a moment later)
        else if (!L.features.size && L.version) gap.at = clockNow();
        else closeGap();
        return;
      }
      if (seqDiff(gap.to, to) < 32768) gap.to = to;
      if (m) gap.got.set(m.seq, m);
      inOrder();
    }
    const inOrder = () => {
      while (gap && gap.got.has(seqAfter(lastSeq))) {
        lastSeq = seqAfter(lastSeq);
        const m = gap.got.get(lastSeq);
        gap.got.delete(lastSeq);
        deliver(m);
      }
      if (gap && lastSeq === gap.to) gap = null;
    };
    // what did not come does not come any more: the rest goes on, and the app is told
    function closeGap() {
      const g = gap;
      if (!g) return;
      while (lastSeq !== g.to) {
        const from = seqAfter(lastSeq);
        let n = from;
        while (!g.got.has(n) && n !== g.to) n = seqAfter(n);
        const has = g.got.has(n);
        if (!has) lastSeq = n;
        else if (n !== from) lastSeq = n === 1 ? SEQ_N : n - 1;
        if (!has || n !== from) emit({ type: 'gone', from, to: lastSeq });
        if (!has) break;
        inOrder();
        if (!gap) return;
      }
      gap = null;
    }
    function numbered(m: any) {
      // any: as above
      if (!m.seq) return deliver(m); // (0: a state in the hello block, not an event)
      if (!seqKnown) {
        seqKnown = true;
        lastSeq = m.seq;
        return deliver(m);
      }
      const d = seqDiff(lastSeq, m.seq);
      if (d === 0 || d >= 32768) return; // (it was here already)
      if (d === 1 && !gap) {
        lastSeq = m.seq;
        return deliver(m);
      }
      openGap(gap && seqDiff(gap.to, m.seq) >= 32768 ? gap.to : m.seq, m);
    }

    function feed(bytes: Iterable<number> | ArrayLike<number>) {
      const arrival = clockNow();
      heardAt = arrival;
      L.lastDataAt = arrival;
      for (const text of read(bytes)) {
        log(text, false);
        const m = parseLine(text);
        if (m && (m.type === 'tick' || m.type === 'hello')) listening = false;
        if (m) one(m, text, arrival);
      }
      if (held.length) flushHeld();
    }
    function one(m: any, text: string, arrival: number) {
      // any: as above
      if (unsure && (m.seq !== undefined || m.type === 'ack')) {
        if (m.type === 'ack') pingAt = 0;
        unsure.wait.push([m, text]);
        return;
      }
      if (dump && ['in', 'out', 'slotOption', 'option', 'id'].includes(m.type)) dump.lines++;
      switch (m.type) {
        case 'tick':
          ticksSinceHello++;
          lastTick = m.us;
          lastTickAt = arrival;
          if (unsure) {
            clock.tick(m.us, arrival);
            known(m.us, arrival);
          } else if (clock.tick(m.us, arrival)) restarted();
          return;
        case 'hello': {
          asked = asked.filter(a => arrival - a < GUARD_MS);
          const wasAsked = asked.length > 0;
          asked.shift();
          // (nobody asked and it ran for a while: it was reset. One that restarted right after connecting shows it with its next tick)
          if (L.version && !wasAsked && ticksSinceHello >= 8) {
            clock.reset();
            restarted();
          }
          ticksSinceHello = 0;
          L.noisy.clear(); // (they are named again after it)
          L.version = m.version;
          L.otherSketch = null;
          L.caps = {};
          L.features = new Set();
          L.ready = false;
          emit({ type: 'hello', version: m.version });
          return;
        }
        case 'otherSketch':
          L.version = null;
          L.otherSketch = m.sketch;
          emit(m);
          return;
        case 'caps':
          Object.assign(L.caps, m.caps);
          if (m.caps.f) L.features = new Set(m.caps.f.split(','));
          return;
        case 'name':
          L.name = m.name;
          answered(text, false);
          return;
        case 'id':
          if (L.version) {
            L.version.id = m.id;
            L.version.uid = m.uid;
          }
          answered(text, false);
          return;
        case 'state':
          L.slots[m.state.slot - 1] = m.state;
          emit(m);
          return;
        case 'safe':
          L.safe = m.on;
          emit(m);
          return;
        case 'noisy': {
          const k = m.slot + ' ' + m.role;
          if (m.on) L.noisy.add(k);
          else L.noisy.delete(k);
          emit(m);
          return;
        }
        case 'ack':
          if (pingAt) L.replyMs = arrival - pingAt;
          pingAt = 0;
          if (!Number.isFinite(m.seq)) return;
          if (!seqKnown) {
            seqKnown = true;
            lastSeq = m.seq;
            return;
          }
          // (its last event is older than the last one that came: it counts from the start again, and nothing else told so. Twice, to be sure)
          behind = lastSeq && m.seq !== lastSeq && (!m.seq || seqDiff(lastSeq, m.seq) >= 32768) ? behind + 1 : 0;
          if (behind > 1) {
            clock.reset();
            restarted([...new Set([...before, ...busySlots()])]);
          }
          if (behind) return;
          before = [];
          if (m.seq && !gap && seqDiff(lastSeq, m.seq) > 0 && seqDiff(lastSeq, m.seq) < 32768) openGap(m.seq); // (the last line before a silence was lost)
          return;
        case 'finder':
          emit({ type: 'finder', pin: m.pin, level: m.level, at: clock.toPc(m.us) ?? arrival });
          return;
        case 'in':
        case 'out':
          if (dump && m.pin) dump.layout.slots[m.slot - 1][m.type === 'in' ? 'inputs' : 'outputs'][m.role] = m.pin;
          answered(text, false);
          return;
        case 'slotOption':
          if (dump && m.key === 'mb') dump.layout.slots[m.slot - 1].mb = m.value;
          answered(text, false);
          return;
        case 'option':
          if (dump) dump.layout.options[m.key] = m.value;
          answered(text, false);
          return;
        case 'dumpEnd': {
          const d = dump;
          dump = null;
          if (!d) return;
          const whole = d.lines === m.lines;
          if (whole) {
            L.layout = cleanLayout(d.layout, L.board());
            emit({ type: 'layout', layout: L.layout });
          }
          if (job && job.cmd === 'DUMP') finishJob({ ok: true, text: whole ? text : 'short' });
          return;
        }
        case 'info':
          if (/^re \d+$/.test(m.text)) {
            // (all the board still had has come)
            closeGap();
            return;
          }
          if (m.text === 'ready') {
            L.ready = true;
            emit({ type: 'ready' });
          }
          answered(text, false);
          emit(m);
          return;
        case 'error':
          L.errors++;
          if (/^gone \d+$/.test(m.text)) return; // (told once the resend is over)
          if (/^queue full/.test(m.text) && !gap && L.has('seq')) send(C.keepalive()); // (its answer has the last number)
          answered(text, true);
          emit(m);
          return;
        default:
          numbered(m);
      }
    }
    return L;
  }

  // ---- a board's pin map as text: PINS.txt in the sketch zip ----
  function pinsText(
    lay: Layout,
    o: { board?: unknown; id?: string | null; name?: string; uid?: string | null; stages?: (string | undefined)[]; date?: string } = {}
  ) {
    const b = boardOf(o.board),
      rows: string[] = [];
    rows.push(`SlotForge Rally - pins of ${o.id ? 'Board ' + o.id : 'this board'}${o.name ? ` (${o.name})` : ''}`);
    rows.push(`${BOARD_NAMES[b]}${o.uid ? ', uid ' + o.uid : ''}${o.date ? ', ' + o.date : ''}`);
    rows.push('');
    rows.push('For wiring only: the pins are set from SlotForge Rally and kept in the board. The sketch is the same for every board.');
    lay.slots.forEach((s, i) => {
      if (!hasRole(s)) return;
      rows.push('');
      rows.push(`Slot ${i + 1}${o.stages && o.stages[i] ? ': ' + o.stages[i] : ''}`);
      for (const r of IN_ROLES) {
        const p = s.inputs[r.key];
        if (!p) continue;
        const how = [p.inv ? 'active HIGH' : 'active LOW'];
        if (r.key !== 'marshal') how.push(`${p.blackoutMs} ms blackout`);
        if (p.edge === 'c') how.push('counts when it clears');
        rows.push(`  ${pinLabel(p.pin).padEnd(18)}${r.label.padEnd(18)}${how.join(', ')}`);
      }
      for (const r of OUT_ROLES) {
        const p = s.outputs[r.key];
        if (p) rows.push(`  ${pinLabel(p.pin).padEnd(18)}${r.label.padEnd(18)}${p.inv ? 'on = LOW' : 'on = HIGH'}`);
      }
    });
    if (lay.options.sr) {
      const c = infoOf(b).chain;
      rows.push('');
      rows.push(`74HC595 chain: ${lay.options.sr} chip${lay.options.sr === 1 ? '' : 's'}, 4 wires`);
      rows.push(`  ${pinLabel(c.data).padEnd(18)}DATA (SER, pin 14 of the first chip)`);
      rows.push(`  ${pinLabel(c.clock).padEnd(18)}CLOCK (SRCLK, pin 11 of every chip)`);
      rows.push(`  ${pinLabel(c.latch).padEnd(18)}LATCH (RCLK, pin 12 of every chip), 10 k to GND`);
      rows.push(`  ${pinLabel(c.oe).padEnd(18)}OUTPUT ENABLE (OE, pin 13 of every chip), 10 k to ${b === 'esp32' ? '3V3' : '5V'}`);
    }
    return rows.join('\r\n') + '\r\n';
  }

  const api = {
    VERSION,
    PROTO,
    BAUD,
    LINE_MAX,
    TEXT_MAX,
    withCheck,
    KEEPALIVE_MS,
    TICK_MS,
    BOARDS,
    BOARD_NAMES,
    SR_MAX,
    Q_MAX,
    LIMITS,
    BLACKOUT,
    BLACKOUT_MAX,
    FEATURES,
    DEGRADE,
    boardOf,
    infoOf,
    chainPins,
    normPin,
    isQ,
    qIndex,
    pinLabel,
    IN_ROLES,
    OUT_ROLES,
    IN_KEYS,
    OUT_KEYS,
    BEAMS,
    inRole,
    outRole,
    emptyLayout,
    cleanLayout,
    sameLayout,
    problemOf,
    check,
    readyLayouts,
    cleanName,
    C,
    enc,
    layoutCommands,
    lineReader,
    parseLine,
    createClock,
    holdLimit,
    compareFw,
    sketchState,
    createLink,
    pinsText
  };
  root.RallyLink = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyLink: typeof RallyLinkLib;
