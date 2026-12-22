// Stands in for the Rally board (WP9) in the tests of the device registry and in the QA pictures: a kind with several boards, each with pins that say what
// they are, outputs per stage and its own clock. It keeps the commands it got; pass() is a car at a pin. Also run as a page script (no imports).
const FakeBoards = (() => {
  type Pin = { id: string; role: SF.RallyRole; lane?: SF.RallyLane; slot: number };
  type Def = { id: string; name: string; board: string; port: string; pins: Pin[]; outputs?: number; sketch?: string; wants?: string; replyMs?: number };
  const pins = (slot: number, list: [string, SF.RallyRole, SF.RallyLane?][]): Pin[] =>
    list.map(([id, role, lane]) => ({ id, role, slot, ...(lane ? { lane } : {}) }));
  // the boards of DATA.md §9
  const HALL: Def = {
    id: 'A',
    name: 'Hall board',
    board: 'Mega 2560',
    port: 'COM3',
    outputs: 21,
    replyMs: 4,
    pins: [
      ...pins(1, [['A8', 'lap'], ['D2', 'marshal']]), // prettier-ignore
      ...pins(2, [['A9', 'start'], ['A10', 'split1'], ['A11', 'split2'], ['A12', 'finish'], ['D3', 'marshal']]), // prettier-ignore
      ...pins(3, [['A13', 'lap', 1], ['A14', 'lap', 2], ['D18', 'marshal']]) // prettier-ignore
    ]
  };
  const B: Def = {
    id: 'B',
    name: 'Board B',
    board: 'ESP32',
    port: 'COM5',
    outputs: 7,
    replyMs: 3,
    sketch: '1.0.2',
    pins: pins(1, [['GPIO 34', 'start'], ['GPIO 35', 'split1'], ['GPIO 32', 'finish'], ['GPIO 33', 'marshal']]) // prettier-ignore
  };

  function create(defs: Def[], facts: SF.DeviceFacts) {
    const events = new Set<(id: string, e: SF.DeviceEvent) => void>(),
      changes = new Set<() => void>(),
      status = new Set<(id: string, slot: number, kind: SF.RallyStatusEvent['kind'], at: number) => void>(),
      commands: { board: string; c: SF.RallyDeskCommand }[] = [],
      blackout: Record<string, number> = {},
      on: Record<string, boolean> = Object.fromEntries(defs.map(d => [d.id, true]));
    const name = (d: Def) => 'board:' + d.id;
    const instance = (d: Def): SF.DeviceInstance => {
      const older = !!d.sketch && d.sketch !== (d.wants || '1.1.0');
      return {
        id: name(d),
        kind: 'board',
        name: d.name,
        detail: `${d.board.split(' ')[0]} · ${d.port}`,
        about: `Rally board ${d.id} · ${d.board} · ${d.port}`,
        connected: on[d.id],
        status: !on[d.id]
          ? { state: 'off', text: 'Not connected', short: 'not connected' }
          : {
              state: older ? 'warn' : 'ok',
              text: older ? 'Older sketch' : 'Connected',
              short: older ? 'older sketch' : `${d.replyMs} ms`,
              health: [older ? `Sketch ${d.sketch} · app wants ${d.wants || '1.1.0'}` : 'Sketch 1.1.0 · matches', `Clock ±0.02 ms · reply ${d.replyMs} ms`]
            },
        facts,
        counts: `${d.pins.length} inputs · ${d.outputs || 0} outputs`,
        inputs: () => d.pins.map(p => ({ id: p.id, label: p.id, role: p.role, group: String(p.slot), ...(p.lane ? { lane: p.lane } : {}) })),
        connect: () => set(d.id, true),
        close: () => set(d.id, false),
        blackout: input => blackout[input] || 20,
        setBlackout: (input, ms) => void (blackout[input] = ms),
        // (its own bind: the crossings as every device, and the board's own events beside them)
        bindStage(stage, roles, sink) {
          const hall: (at: number) => number = (globalThis as any).Devices.toHall(sink), // any: the registry, in the page and in the tests
            slot = d.pins.find(p => p.id === roles[0]?.input)?.slot || 0,
            hear = (id: string, e: SF.DeviceEvent) => {
              if (id !== name(d)) return;
              for (const r of roles)
                if (r.input === e.input)
                  sink.crossing({ stage: stage.stage, role: r.role, ...(r.lane ? { lane: r.lane } : {}), tUs: hall(e.at), source: name(d) });
            },
            say = (id: string, s: number, kind: SF.RallyStatusEvent['kind'], at: number) => {
              if (id === name(d) && s === slot) sink.status({ stage: stage.stage, kind, tUs: hall(at), source: name(d) });
            };
          events.add(hear);
          status.add(say);
          return {
            off() {
              events.delete(hear);
              status.delete(say);
            },
            command: c => void commands.push({ board: d.id, c })
          };
        }
      };
    };
    const set = (id: string, v: boolean) => {
      on[id] = v;
      changes.forEach(f => f());
    };
    const kind: SF.DeviceKind = {
      id: 'board',
      name: 'Rally board',
      short: 'SlotForge Rally board',
      what: 'An Arduino or ESP32 with the Rally sketch',
      icon: 'board',
      instances: () => defs.map(instance),
      onEvent: f => (events.add(f), () => void events.delete(f)),
      onChange: f => (changes.add(f), () => void changes.delete(f)),
      usePort: async () => true
    };
    return {
      kind,
      commands,
      blackout,
      set,
      add: (d: Def) => (defs.push(d), set(d.id, true)),
      pass: (id: string, pin: string, at: number) => events.forEach(f => f('board:' + id, { input: pin, at, raw: 'E ' + pin })),
      status: (id: string, slot: number, k: SF.RallyStatusEvent['kind'], at: number) => status.forEach(f => f('board:' + id, slot, k, at))
    };
  }
  return { create, HALL, B, pins };
})();
if (typeof module !== 'undefined') module.exports = FakeBoards;
