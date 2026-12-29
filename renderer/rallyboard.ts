// The SlotForge Rally boards as timing devices of the hall (devices.ts): a kind with an instance per board ('board:A', 'board:B'), all connected at the same
// time. This file opens and closes their ports, remembers the boards (settings.devices, by instance), tells the registry their inputs, and binds a stage to
// the slot of the board that times it. What the boards see and do is rallyboards.ts on rallylink.ts; the pages are rallyboardpage.ts.
//
// A port that was not chosen by a person is only listened to: a Rally board ticks by itself four times a second, so nothing is ever written to another
// device by mistake. A change of pins is a draft of the app until save() puts it on the board; the board times on with its old pins until then.
const RallyBoardLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const K: typeof RallyLinkLib = node ? require!('./rallylink.js') : root.RallyLink;
  const Boards: typeof RallyBoardsLib = node ? require!('./rallyboards.js') : root.RallyBoards;
  const Sim: typeof RallyBoardSimLib = node ? require!('./rallysim.js') : root.RallyBoardSim;
  const Pins: typeof RallyPinsLib = node ? require!('./rallypins.js') : root.RallyPins;
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const Repeat: typeof LightRepeatLib = node ? require!('./lightrepeat.js') : root.LightRepeat;
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Virtual: typeof VirtualHallLib = node ? require!('./virtualhall.js') : root.VirtualHall;
  const registry = (): Pick<typeof DevicesLib, 'toHall' | 'claim' | 'release' | 'claimedBy'> =>
    node ? require!('./devices.js') : root.Devices;
  type Link = ReturnType<typeof K.createLink>;
  type Layout = SF.RallyBoardLayout;
  type Usb = { vid?: number; pid?: number };
  /** what the app keeps of a board (settings.devices['board:A']) */
  type Saved = SF.DeviceSetting & {
    uid?: string;
    board?: SF.RallyBoardKind;
    ppm?: number;
    layout?: Layout;
    fw?: string;
    usb?: Usb;
    port?: string;
    /** the board cuts the power at max time itself (not set: yes), and how much later (ms) */
    cut?: boolean;
    marginMs?: number;
    virtual?: boolean;
  };
  const KIND = 'board',
    HELLO_MS = 3200,
    RETRY_MS = 2000,
    BY_MARSHAL = 'The marshal stopped it',
    READ_TRIES = 5; // (reading errors in a row before a port is given up)
  const wait = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

  type Options = {
    settings: () => SF.Settings;
    save: (patch: Partial<SF.Settings>) => Promise<unknown>;
    /** the serial ports the app may use (default: navigator.serial) */
    ports?: () => Promise<readonly any[]>; // any: Web Serial ports (not in the DOM types)
    now?: () => number;
    /** a stage of the app by the id the settings know it by */
    stages?: () => readonly SF.RallyStage[];
  };

  function create(o: Options) {
    const now = o.now || (() => performance.now()),
      events = new Set<(id: string, e: SF.DeviceEvent) => void>(),
      changes = new Set<() => void>(),
      messages = new Set<(id: string, m: SF.RallyBoardMessage) => void>();
    type Unit = {
      id: string; // 'board:A'; '' until the board said who it is
      link: Link;
      port: any; // any: a Web Serial port, or the port of a virtual board
      name: string; // the name the person picked the port by: 'COM3'
      usb: Usb | null;
      sim: any; // any: the virtual board (rallysim.ts createSim), or null
      off: () => void; // takes the link out of the boards
      writer: any; // any: the port's writer
      reader: any; // any: the port's reader, while it reads
      closing: boolean;
      fresh: boolean; // new to the app: its page welcomes it
    };
    const units: Unit[] = [],
      drafts = new Map<string, { layout: Layout; places: Record<number, string> }>(), // not on the board yet, by instance
      retry = new Map<string, any>(), // any: timers of boards whose cable came loose
      bound = new Map<number, { id: string; hint: (h: SF.RallyBoardHint) => void }>(), // by the number of the stage
      held = new Map<number, string>(), // stages whose power the board keeps off
      stops = new Set<number>(), // stages whose power the desk took off for the marshal, on a board that only reports the button
      pressed = new Map<string, Record<number, number>>(); // the marshal buttons that were seen, by board and slot
    let timer: any = 0, // any: an interval's id
      count = 0;

    const B = Boards.create({ now, onKnown: k => void learned(k) });
    const tell = <A extends unknown[]>(set: Set<(...a: A) => void>, ...a: A) => {
      for (const f of [...set])
        try {
          f(...a);
        } catch (x) {
          console.error('A listener of the Rally boards failed:', x);
        }
    };
    const changed = () => tell(changes);
    const on = <F>(set: Set<F>, f: F) => {
      set.add(f);
      return () => void set.delete(f);
    };

    // ---- what the app remembers ----
    const all = () => (o.settings().devices || {}) as Record<string, Saved>;
    const saved = (id: string): Saved => all()[id] || {};
    const isBoard = (id: string) => id.startsWith(KIND + ':');
    let queue: Promise<unknown> = Promise.resolve();
    // (one after the other: two boards that say hello at the same time do not overwrite each other)
    const keep = (id: string, patch: Partial<Saved> | null) =>
      (queue = queue.then(async () => {
        const map = { ...all() };
        if (patch) map[id] = { ...map[id], ...patch };
        else delete map[id];
        if (JSON.stringify(map) !== JSON.stringify(all())) await o.save({ devices: map });
      }));
    const idOfUid = (uid: string | null) => (uid && Object.keys(all()).find(id => isBoard(id) && all()[id].uid === uid)) || '';
    function learned(k: SF.RallyBoardKnown) {
      const id = idOfUid(k.uid);
      if (!id) return;
      void keep(id, { board: k.board, ...(k.ppm === undefined ? {} : { ppm: k.ppm }), ...(k.layout ? { layout: k.layout } : {}) });
    }
    const unitOf = (id: string) => units.find(u => u.id === id) || null;
    const connected = (id: string) => !!unitOf(id)?.link.version;
    const uidOf = (id: string) => unitOf(id)?.link.version?.uid || saved(id).uid || null;
    const boardOf = (id: string): SF.RallyBoardKind => unitOf(id)?.link.version?.board || saved(id).board || 'mega';
    const layoutOf = (id: string): Layout | null => unitOf(id)?.link.layout || saved(id).layout || null;
    const letterOf = (id: string) => unitOf(id)?.link.version?.id || (/^board:([A-Z])$/.exec(id) || [])[1] || null;
    const nameOf = (id: string) => saved(id).name || unitOf(id)?.link.name || (letterOf(id) ? 'Board ' + letterOf(id) : 'New Rally board');

    // ---- ports ----
    const listPorts = async (): Promise<readonly any[]> => {
      // any: Web Serial ports
      try {
        if (o.ports) return await o.ports();
        return typeof navigator !== 'undefined' && navigator.serial ? await navigator.serial.getPorts() : [];
      } catch (x) {
        return [];
      }
    };
    const usbOf = (port: any): Usb | null => {
      // any: as above
      const i = port?.getInfo?.() || {};
      return i.usbVendorId === undefined ? null : { vid: i.usbVendorId, pid: i.usbProductId };
    };
    const same = (a: Usb | null | undefined, b: Usb | null | undefined) => !!a && !!b && a.vid === b.vid && a.pid === b.pid;

    // opens a port and waits for a Rally board on it. listen: nobody said that it is one, so nothing is sent until it is heard
    async function open(port: any, p: { name?: string; listen?: boolean; sim?: any } = {}): Promise<Unit | null> {
      // any: a Web Serial port; the virtual board behind it
      const D = registry();
      if (!port || D.claimedBy(port)) return null;
      const link = K.createLink({ now }),
        u: Unit = { id: '', link, port, name: p.name || '', usb: usbOf(port), sim: p.sim || null, off: () => {}, writer: null, reader: null, closing: false, fresh: false }; // prettier-ignore
      D.claim(port, KIND + ':new' + ++count);
      try {
        await port.open({ baudRate: K.BAUD, bufferSize: 4096 });
      } catch (x) {
        D.release(port);
        throw x;
      }
      units.push(u);
      link.on(m => heard(u, m));
      u.off = B.add(link);
      link.setGuard(!u.sim);
      link.setListening(!!p.listen);
      link.setSender(b => {
        // (a port that breaks while something is on its way: the reader sees it)
        const w = (u.writer ??= port.writable?.getWriter());
        w?.write(b).catch(() => {
          // (a port that is still there has a new stream after an error)
          if (u.writer !== w || u.closing) return;
          u.writer = null;
          w.releaseLock?.();
        });
      });
      link.setConnected(true);
      void read(u);
      start();
      const until = now() + HELLO_MS + (p.listen ? 1000 : 0);
      while (!link.version && !link.otherSketch && now() < until && units.includes(u)) await wait(40);
      if (link.version) return u;
      const other = link.otherSketch;
      await close(u);
      if (other && !p.listen) throw new Error(otherText(other));
      return null;
    }
    const otherText = (sketch: string) =>
      `This board runs SlotForge ${{ SFMEGA: 'Timing', SFSTAGE: 'Stage', SFGRID: 'Grid' }[sketch] || ''}’s sketch. Download the Rally sketch on this page and upload it with the Arduino IDE.`.replace('SlotForge ’s', 'another'); // prettier-ignore
    // A framing error, a break on the line or a full buffer ends the stream, not the port: it has a new one at once. A device that is gone has none (null).
    // Closing the port for such an error would restart an Arduino, and the run on it would be lost
    async function read(u: Unit) {
      let bad = 0; // (errors in a row, with nothing read between them)
      try {
        while (!u.closing && u.port.readable && bad < READ_TRIES) {
          const reader = (u.reader = u.port.readable.getReader());
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) return;
              if (!value || !value.length) continue;
              bad = 0;
              u.link.feed(value);
            }
          } catch (x) {
            bad++;
            u.link.broken();
          } finally {
            u.reader = null;
            reader.releaseLock();
          }
          if (bad > 1) await wait(50 * bad);
        }
      } catch (x) {
        /* the cable came loose, or the port was closed */
      } finally {
        if (!u.closing) void lost(u);
      }
    }
    async function close(u: Unit) {
      if (u.closing) return;
      u.closing = true;
      u.link.setConnected(false);
      u.off();
      const i = units.indexOf(u);
      if (i >= 0) units.splice(i, 1);
      try {
        await u.writer?.close?.().catch(() => {});
      } catch (x) {
        /* already gone */
      }
      try {
        u.writer?.releaseLock?.();
      } catch (x) {
        /* already gone */
      }
      try {
        // (cancelling the read makes the port free to close)
        await u.reader?.cancel?.().catch(() => {});
        await wait(0);
        await u.port.close();
      } catch (x) {
        /* already gone */
      }
      registry().release(u.port);
      if (!units.length) stop();
      changed();
    }
    // the cable came loose, or the board lost its power: it is looked for again until it is back
    async function lost(u: Unit) {
      const id = u.id;
      await close(u);
      if (!id || retry.has(id) || u.sim) return;
      const t: any = setInterval(() => void again(id), RETRY_MS); // any: Node can let go of it
      if (t.unref) t.unref();
      retry.set(id, t);
      changed();
    }
    let looking = false;
    async function again(id: string) {
      if (connected(id)) return giveUp(id);
      if (!looking) await find([id]);
      if (connected(id)) giveUp(id);
    }
    const giveUp = (id: string) => {
      clearInterval(retry.get(id));
      retry.delete(id);
    };
    // looks for known boards on the free ports with their USB numbers, by listening
    async function find(ids: readonly string[]): Promise<boolean> {
      const want = ids.filter(id => !connected(id) && saved(id).usb);
      if (!want.length || looking) return false;
      looking = true;
      let hit = false;
      try {
        for (const port of await listPorts()) {
          if (!want.some(id => !connected(id))) break;
          if (registry().claimedBy(port) || !want.some(id => !connected(id) && same(saved(id).usb, usbOf(port)))) continue;
          const u = await open(port, { listen: true }).catch(() => null);
          if (u) hit = true;
        }
      } finally {
        looking = false;
      }
      return hit;
    }

    // ---- a board says who it is ----
    function heard(u: Unit, m: SF.RallyBoardMessage) {
      if (m.type === 'hello') settle(u, m.version);
      if ('seq' in m) passed(u, m);
      if (m.type === 'marshal' && m.on) pressed.set(u.id, { ...pressed.get(u.id), [m.slot]: m.at });
      if (m.type === 'state') {
        // (a power that the board keeps off waits for a person)
        const n = B.stageOf(uidOf(u.id), m.state.slot),
          why = { marshal: BY_MARSHAL, safe: 'The board was in its safe state' }[m.state.cause as string];
        if (n !== null) {
          if ((why || stops.has(n)) && m.state.power === false) held.set(n, why || BY_MARSHAL);
          else held.delete(n);
        }
      }
      if (u.id) tell(messages, u.id, m);
      if (m.type === 'layout') replace(u.id);
      if (
        m.type === 'state' ||
        m.type === 'hello' ||
        m.type === 'layout' ||
        m.type === 'safe' ||
        m.type === 'noisy' ||
        m.type === 'restart'
      )
        changed();
    }
    function settle(u: Unit, v: SF.RallyBoardVersion) {
      const was = u.id;
      let id = idOfUid(v.uid);
      if (!id) {
        u.fresh = true;
        const letter = v.id && KIND + ':' + v.id;
        id = !v.uid ? KIND + ':new' + (units.indexOf(u) + 1) : letter && !all()[letter] ? letter : KIND + ':' + v.uid;
      }
      u.id = id;
      if (was !== id) {
        registry().release(u.port);
        registry().claim(u.port, id);
      }
      if (v.board === 'esp32') u.link.setGuard(false); // (it does not restart when its port opens)
      if (v.uid) {
        const k = saved(id);
        B.remember({ uid: v.uid, board: v.board, id: v.id, name: nameOf(id), ...(k.ppm === undefined ? {} : { ppm: k.ppm }), ...(k.layout ? { layout: k.layout } : {}) }); // prettier-ignore
        if (k.ppm !== undefined) u.link.clock.seed(k.ppm);
        void keep(id, { uid: v.uid, board: v.board, fw: v.fw, ...(k.name || !u.link.name ? {} : { name: u.link.name }), ...(u.usb ? { usb: u.usb } : {}), ...(u.name ? { port: u.name } : {}), ...(u.sim ? { virtual: true } : {}) }); // prettier-ignore
        replace(id);
      }
    }
    // every pass, for the lights of the pages and the sensor test (also of a stage that no event runs)
    function passed(u: Unit, e: SF.RallyBoardEvent) {
      if (!u.id || !['pass', 'double', 'marshal'].includes(e.type) || ('on' in e && !e.on)) return;
      const role = 'role' in e ? e.role : 'marshal',
        pin = layoutOf(u.id)?.slots[e.slot - 1]?.inputs[role]?.pin;
      if (!pin) return;
      tell(events, u.id, { input: pin, at: e.at, hw: e.boardUs / 1000, clock: `${u.id}#${e.boot}`, sure: true, raw: `${e.type === 'double' ? 'XB' : e.type === 'marshal' ? 'M' : 'X'} ${e.seq} ${e.slot} ${role}` }); // prettier-ignore
    }

    // ---- the clock of all of them ----
    function start() {
      if (timer) return;
      let late = new Map<string, boolean>();
      timer = setInterval(() => {
        B.tick();
        // (a board that stops answering, or answers again, is told at once)
        const is = new Map(units.map(u => [u.id, silent(u)]));
        if ([...is].some(([id, v]) => late.get(id) !== v)) changed();
        late = is;
      }, 25);
      if (timer.unref) timer.unref();
    }
    function stop() {
      clearInterval(timer);
      timer = 0;
    }
    const silent = (u: Unit) => (u.link.health().silentMs ?? 0) > Boards.SILENT_MS;

    // ---- the instances ----
    function status(id: string): SF.DeviceStatus {
      const u = unitOf(id),
        k = saved(id);
      if (!u || !u.link.version)
        return retry.has(id)
          ? { state: 'looking', text: 'Looking for it', short: 'looking', health: ['The cable came loose, or the board has no power.', 'It connects by itself when it is back.'] }
          : { state: 'off', text: 'Not connected', short: 'not connected', health: k.uid ? ['Remembered: it connects by itself when it is plugged in'] : [] }; // prettier-ignore
      const sk = u.link.sketch(),
        h = u.link.health(),
        d = drafts.has(id) ? changesOf(id).length : 0;
      const sketch = { match: `Sketch ${sk.fw} · matches`, older: `Sketch ${sk.fw} · app wants ${sk.expects}`, newer: `Sketch ${sk.fw} · newer than this app`, proto: `Sketch ${sk.fw} · too new for this app` }[sk.state as string] || 'No Rally sketch'; // prettier-ignore
      const health = [
        sketch,
        [h.ppm !== null && h.ppmSure ? `Clock ${h.ppm >= 0 ? '+' : ''}${Math.round(h.ppm)} ppm, corrected` : 'Clock being measured', h.replyMs !== null && `reply ${Math.max(1, Math.round(h.replyMs))} ms`].filter(Boolean).join(' · '),
        ...(h.damaged ? [`${h.damaged} damaged ${h.damaged === 1 ? 'line' : 'lines'} thrown away: check the USB cable`] : []),
        ...(d ? [`${d} ${d === 1 ? 'change is' : 'changes are'} not on the board yet`] : [])
      ]; // prettier-ignore
      if (!sk.usable) return { state: 'warn', text: 'Update SlotForge Rally', short: 'too new', silent: true, health };
      if (silent(u)) return { state: 'warn', text: 'Does not answer', short: 'no answer', silent: true, health };
      if (!u.link.version.uid) return { state: 'warn', text: 'New board', short: 'new', health };
      if (u.link.safe)
        return {
          state: 'warn',
          text: 'Safe state',
          short: 'safe state',
          health: ['Power off, reds on: it did not hear the app', ...health]
        };
      if (u.link.noisy.size) {
        const at = [...u.link.noisy as Set<string>].map(k => `input ${k.replace(/^(\d) (.*)$/, (_, n, r) => `${n}, ${K.IN_ROLES.find((x: { key: string; label: string }) => x.key === r)?.label || r}`)}`); // prettier-ignore
        return {
          state: 'warn',
          text: 'A sensor keeps switching',
          short: 'noisy sensor',
          health: [`Check the wire and the light: ${at.join(' · ')}`, ...health]
        };
      }
      if (sk.state === 'older') return { state: 'warn', text: 'Older sketch', short: 'older sketch', health };
      return { state: 'ok', text: 'Connected', short: h.replyMs === null ? 'connected' : `${Math.max(1, Math.round(h.replyMs))} ms`, health }; // prettier-ignore
    }
    const word = { mega: 'Mega', uno: 'Uno', nano: 'Nano', esp32: 'ESP32' };
    const portName = (id: string) => (unitOf(id)?.sim ? 'virtual' : unitOf(id)?.name || saved(id).port || 'USB');
    function instance(id: string): SF.DeviceInstance {
      const lay = layoutOf(id),
        n = lay ? lay.slots.reduce((a, s) => [a[0] + Object.keys(s.inputs).length, a[1] + Object.keys(s.outputs).length], [0, 0]) : [0, 0],
        sim = unitOf(id)?.sim;
      const has = (r: SF.RallyBoardOutRole) => !!lay && lay.slots.some(s => s.outputs[r]);
      const letter = letterOf(id);
      const it: SF.DeviceInstance = {
        id,
        kind: KIND,
        name: nameOf(id),
        detail: `${word[boardOf(id)]} · ${portName(id)}`,
        about: `${sim ? 'Virtual ' : ''}Rally board${letter ? ' ' + letter : ''} · ${K.BOARD_NAMES[boardOf(id)].replace(/^Arduino /, '').replace(/ [RV]\d$/, '').replace(/ \(.*/, '')} · ${portName(id)}`, // prettier-ignore
        connected: connected(id),
        status: status(id),
        // (a board without a lamp or a relay leaves the lights to the screen)
        facts: Facts.of(KIND, { lights: has('green') || has('red1'), power: has('power'), maxCut: has('power') }),
        counts:
          n[0] + n[1] ? `${n[0]} ${n[0] === 1 ? 'input' : 'inputs'} · ${n[1]} ${n[1] === 1 ? 'output' : 'outputs'}` : 'No pins set yet',
        inputs: () => (lay ? Pins.inputs(lay) : []),
        connect: () => connect(id),
        close: () => disconnect(id),
        blackout: input => blackoutOf(id, input),
        setBlackout: (input, ms) => setBlackout(id, input, ms),
        bindStage: (stage, roles, sink, opts) => bind(id, stage, roles, sink, opts),
        powerHeld: stage => (bound.get(stage)?.id === id && B.wantsPower(stage) && held.get(stage)) || '',
        powerBack,
        outputState: stage => outputState(id, stage),
        testOutput: (stage, what) => testOutput(id, stage, what),
        issues: (stage, src, cfg) => issues(id, stage, src, cfg),
        lamps: () => lampsAt(id),
        showLamps: (group, state) => showLamps(id, group, state),
        lampsOf: (stage, lane) => lampsOf(id, stage, lane),
        testLamps: group => testLamps(id, group)
      };
      if (sim) Object.assign(it, { imaginary: true, walk: (stage: SF.RallyStage) => walk(id, stage) });
      return it;
    }
    const ids = () => {
      const known = Object.keys(all()).filter(id => isBoard(id) && (!saved(id).virtual || unitOf(id) || assigned(id)));
      return [...new Set([...known, ...units.filter(u => u.link.version).map(u => u.id)])].sort();
    };
    const assigned = (id: string) =>
      Object.values(o.settings().stageSources || {}).some(s => s.device === id || (s.roles || []).some(r => r.device === id)) ||
      Repeat.uses(o.settings(), id);

    async function connect(id: string): Promise<boolean> {
      if (connected(id)) return true;
      if (saved(id).virtual) return !!(await virtualOne(id));
      return (await find([id])) && connected(id);
    }
    async function disconnect(id: string) {
      giveUp(id);
      const u = unitOf(id);
      if (u) await close(u);
      changed();
    }

    // ---- a stage on its slot ----
    // (roles: all of them, also the ones on other slots, other boards and other devices)
    const binds = new Map<
      number,
      { id: string; slot: () => { slot: number; lane2?: number } | null; stage: SF.RallyStage; roles: readonly SF.StageRole[]; cfg: SF.RallyStageCfg; outputs: SF.StageSource['outputs'] }
    >(); // prettier-ignore
    type Placed = Pick<NonNullable<ReturnType<typeof binds.get>>, 'id' | 'roles' | 'cfg' | 'outputs'>;
    // what the board has to know of a stage on this slot, and which of its beams are somewhere else
    function setupAt(b: Placed, at: { slot: number; lane2?: number }, lay: Layout) {
      const { slot, lane2 } = at,
        k = saved(b.id),
        s = Boards.setupOf(b.cfg),
        // (a relay on one lane only cannot switch the stage)
        relays = Pins.outputsOf(lay, slot).power && (!lane2 || Pins.outputsOf(lay, lane2).power),
        mine = Pins.inputs(lay).filter(i => i.group === String(slot) || i.group === String(lane2)),
        // (with a slot for each lane the slot says which lane it is)
        own = (r: SF.StageRole) => r.device === b.id && mine.some(i => i.id === r.input && i.role === r.role && (lane2 || (i.lane || 0) === (r.lane || 0))), // prettier-ignore
        other = b.roles.filter(r => r.role !== 'marshal' && !own(r)),
        far = b.roles.flatMap(r => {
          const l = isBoard(r.device) ? layoutOf(r.device) : null,
            p = l && Pins.used(l).get(r.input),
            from = uidOf(r.device);
          return !p || !from || !Pins.isIn(p.role) || (r.device === b.id && (p.slot === slot || p.slot === lane2)) ? [] : [{ uid: from, slot: p.slot, role: p.role }]; // prettier-ignore
        });
      const relay = relays && b.outputs?.power !== false;
      const setup: SF.RallyBoardStageSetup = {
        ...s,
        ...(relay ? {} : { power: 'always' as const, powerOffAtFinish: false }),
        boardCut: s.boardCut !== false && k.cut !== false && relay,
        ...(k.marginMs === undefined ? {} : { cutMarginMs: k.marginMs }),
        // (a sensor with another role in the app than on the slot, on another slot, or from another device: only the engine knows the run)
        mapped: other.length > 0,
        startElsewhere: other.some(r => r.role === 'start' || r.role === 'lap')
      };
      return { setup, far };
    }
    // tells the boards which slot times this stage, when the board and its pins are known
    function place(stage: number): boolean {
      const b = binds.get(stage),
        uid = b && uidOf(b.id),
        at = b && b.slot(),
        lay = b && layoutOf(b.id);
      if (!b || !uid || !at || !lay) return false;
      const { slot, lane2 } = at,
        { setup, far } = setupAt(b, at, lay);
      B.setStage(stage, setup);
      const src = B.sourceOf(stage);
      if (!src || src.uid !== uid || src.slot !== slot || src.lane2 !== lane2 || JSON.stringify(src.far || []) !== JSON.stringify(far))
        B.setSource(stage, { uid, ...at, far });
      return !!lay.slots[slot - 1];
    }
    // a board is there, or has other pins: the stages with a sensor on it
    function replace(id: string) {
      for (const [stage, b] of [...binds]) if (b.id === id || b.roles.some(r => r.device === id)) place(stage);
    }
    // The board that has a stage (its lights, its power, its max time) when its sensors are on several devices: the one that was chosen, when it has a
    // sensor of it; else the first board that has one.
    const homeOf = (roles: readonly SF.StageRole[], device: string | undefined, id: string) =>
      device && isBoard(device) && roles.some(r => r.device === device) ? device : roles.find(r => isBoard(r.device))?.device || id;
    // the slots of a board that another stage cannot do without
    function needed(id: string, lay: Layout, stage: string | undefined): Set<number> {
      const out = new Set<number>();
      for (const s of stage ? stageList() : []) {
        const src = s.id === stage ? null : o.settings().stageSources?.[s.id];
        if (!src || src.device !== id) continue;
        const u = Pins.used(lay),
          at = new Set((src.roles || []).filter(r => r.device === id && r.role !== 'marshal').map(r => u.get(r.input)?.slot || 0));
        at.delete(0);
        if (at.size === 1 || twoCars(s)) at.forEach(n => out.add(n));
      }
      return out;
    }
    // why the board does not cut this stage at max time by itself, while it would for another one ('' = it does, or it is not asked to)
    function noCut(id: string, src: SF.StageSource, cfg: SF.RallyStageCfg): string {
      const lay = layoutOf(id),
        at = lay && slotsFor(id, cfg.stage, src.roles, lay);
      if (!lay || !at) return '';
      const { setup } = setupAt({ id, roles: src.roles, cfg, outputs: src.outputs }, at, lay);
      if (!setup.boardCut) return '';
      return {
        '': '',
        start: 'its start sensor is not the start of this group of pins, so the board does not see the car leave',
        lights: 'its start lights are on the screen, so the board does not see the start',
        power: 'its power is always on, so the board does not see the start',
        long: 'its max time is over 1 hour, and the timer of the board goes no further'
      }[Boards.cutOf(setup, cfg.run.maxTimeSec * 1e6).why];
    }
    // what is wrong, or worth a look, with a stage on this board
    function issues(id: string, stage: SF.RallyStage, src: SF.StageSource, cfg: SF.RallyStageCfg): Pick<SF.StageIssue, 'level' | 'text'>[] {
      const out: Pick<SF.StageIssue, 'level' | 'text'>[] = [],
        lay = layoutOf(id),
        at = lay && slotsFor(id, stage, src.roles, lay);
      if (!lay || !at) return out;
      const other = stageList().find(s => {
        const x = s.id === stage.id ? null : o.settings().stageSources?.[s.id],
          p = x?.device === id ? slotsFor(id, s, x.roles, lay) : null;
        return !!p && [p.slot, p.lane2].some(n => n && (n === at.slot || n === at.lane2));
      });
      if (other)
        out.push({ level: 'bad', text: `The lights and the power of this group of pins belong to stage ${other.stage} ${other.name}: a group can have one stage` }); // prettier-ignore
      // (the relay of its own group: one of another stage does nothing here)
      const relay = [at.slot, at.lane2 || at.slot].every(n => Pins.outputsOf(lay, n).power);
      if (cfg.run.startType === 'power' && (!relay || src.outputs?.power === false))
        out.push({ level: 'warn', text: `The start is on track power, but nothing switches it: ${relay ? 'the power of this stage is not given to the board' : 'its group of pins has no power relay'}` }); // prettier-ignore
      else if (!relay && src.outputs?.power)
        out.push({ level: 'warn', text: 'Its group of pins has no power relay: the power stays on after max time and after the marshal' });
      const reds = cfg.run.lights.reds;
      if (cfg.run.startType === 'standing' && reds > Pins.REDS.length && src.outputs?.lights && Pins.outputsOf(lay, at.slot).lights)
        out.push({ level: 'warn', text: `The rulebook counts ${reds} red lights, a Rally board has ${Pins.REDS.length}: the last one burns until the green, which comes at the right moment` }); // prettier-ignore
      const more = Array.from({ length: stage.splits }, (_, i) => i + 1).filter(n => n > 4 && !src.roles.some(r => r.role === 'split' + n));
      if (more.length)
        out.push({ level: 'warn', text: `A group of pins has 4 splits at most: for split ${more.join(', ')} choose a sensor of another group, or it is not timed` }); // prettier-ignore
      if (src.roles.some(r => r.device !== id && isBoard(r.device) && r.role !== 'marshal'))
        out.push({ level: 'warn', text: 'The sensors are on two boards, each with its own clock: a time from one to the other can be a few thousandths of a second off' }); // prettier-ignore
      return out;
    }
    const twoCars = (s: SF.RallyStage) => s.type === 'crossover' && s.crossoverMode === 'parallel';
    // the slot of a stage on a board; two cars at once: of each lane, when each has its own
    function slotsFor(id: string, stage: SF.RallyStage | undefined, roles: readonly SF.StageRole[], lay = layoutOf(id)) {
      if (!lay) return null;
      const avoid = needed(id, lay, stage?.id);
      if (stage && twoCars(stage)) return Pins.slotsOf(lay, roles, id, avoid);
      const slot = Pins.slotOf(lay, roles, id, avoid);
      return slot ? { slot } : null;
    }
    function bind(
      id: string,
      stage: SF.RallyStage,
      roles: readonly SF.StageRole[],
      sink: SF.DeviceSink,
      opts: SF.DeviceBindOptions
    ): SF.DeviceBinding {
      // prettier-ignore
      const n = stage.stage,
        hall = registry().toHall(sink),
        cfg = opts.cfg || S.cfgFor(stage),
        // (every sensor of the stage)
        all = opts.all || roles,
        home = homeOf(all, opts.device, id) === id;
      if (home)
        binds.set(n, {
          id,
          stage,
          roles: all,
          cfg,
          outputs: opts.outputs,
          slot: () => slotsFor(id, stage, roles)
        });
      const note = (kind: SF.DeviceNotice['kind'], text: string, more: Partial<SF.DeviceNotice> = {}) => sink.notice?.({ stage: n, device: id, kind, text, ...more }); // prettier-ignore
      const mine = {
        id,
        hint(h: SF.RallyBoardHint) {
          if (h.stage !== undefined && h.stage !== n) return;
          if (h.kind === 'runLost' || h.kind === 'checkRun' || h.kind === 'countdownLost') note('missed', h.text + '.');
          else if (h.kind === 'safe' || h.kind === 'quiet') note('info', h.text + '.');
          else if (h.kind === 'noisy') note('missed', h.text + '.', { noisy: true });
          else if (h.kind === 'refused') note('info', `${nameOf(id)}: ${h.text}.`);
          changed();
        }
      };
      // (the stage has its lights and power on another board, which passes on what this one sees too: only what is wrong with it is told here)
      if (!home) return { off: B.listen({ onHint: h => h.uid === uidOf(id) && mine.hint(h) }), command() {} };
      bound.set(n, mine);
      place(n);
      const off = B.listen({
        onCrossing(c) {
          if (c.stage !== n) return;
          // (the role of the app, by the pin: it may have swapped two of them)
          const from = c.uid ? idOfUid(c.uid) : id,
            r = all.find(x => x.device === from && x.input === c.input);
          if (!r) return;
          sink.crossing({ stage: n, role: r.role, ...(c.lane && r.role === 'marshal' ? { lane: c.lane } : r.lane ? { lane: r.lane } : {}), tUs: hall(c.tUs / 1000), source: from, ...(unitOf(from)?.sim ? { sim: true as const } : {}) }); // prettier-ignore
        },
        onStatus(s) {
          if (s.stage !== n) return;
          if (s.kind === 'powerOn') held.delete(n);
          sink.status({
            stage: n,
            kind: s.kind,
            ...(s.lane ? { lane: s.lane } : {}),
            tUs: hall(s.tUs / 1000),
            source: id,
            ...(s.by ? { by: s.by } : {})
          });
        },
        onHint: h => h.uid === uidOf(id) && mine.hint(h)
      });
      // the imaginary cars of a virtual board
      const sim = unitOf(id)?.sim,
        cars = sim
          ? Virtual.bind(stage, sink, { ...opts, cfg }, { on: () => connected(id), seen: () => {}, beam: r => beam(id, n, r) })
          : null;
      const relayOff = () => opts.outputs?.power === false;
      return {
        off() {
          off();
          cars?.off();
          bound.delete(n);
          binds.delete(n);
          held.delete(n);
          stops.delete(n);
          B.setSource(n, null);
        },
        command(c) {
          // (one track as two stages, on the same pins: while the other one has a run on the board, this one leaves it alone)
          const twin = [...binds].some(([m, x]) => {
            const s = m !== n && x.stage.id === stage.id && x.id === id ? B.sourceOf(m) : null;
            return !!s && ['armed', 'countdown', 'running'].includes(unitOf(id)?.link.slots[s.slot - 1]?.state || '');
          });
          if (twin && c.cmd !== 'arm' && c.cmd !== 'countdown') return;
          if (!B.sourceOf(n) && !place(n)) {
            if (c.cmd === 'countdown') note('info', `${nameOf(id)} is not connected: the start lights stay dark.`);
            return;
          }
          if (c.cmd === 'arm' || c.cmd === 'countdown') place(n);
          if (c.cmd === 'power') {
            if (relayOff()) return;
            held.delete(n);
            stops.delete(n);
            if (c.stop) {
              held.set(n, BY_MARSHAL);
              stops.add(n);
              changed();
            }
          }
          const a = B.command(c);
          if (!a.ok && c.cmd !== 'power') note('info', `${nameOf(id)}: ${a.text}.`);
        },
        desk(d) {
          B.sync(n, d);
          cars?.desk?.(d);
        },
        tick: nowUs => cars?.tick?.(nowUs)
      };
    }
    // the power of a stage back on, after a marshal stop or the safe state
    function powerBack(stage: number): { ok: boolean; text: string } {
      const a = B.restorePower(stage);
      if (a.ok) {
        held.delete(stage);
        stops.delete(stage);
        changed();
      }
      return a;
    }

    // ---- the outputs of a stage, for its test ----
    // (two cars at once: of both lanes together)
    const placeOf = (id: string, stage: string): number[] => {
      const src = (o.settings().stageSources || {})[stage],
        at = src?.device === id ? slotsFor(id, stageList().find(s => s.id === stage), src.roles) : null; // prettier-ignore
      return at ? [at.slot, ...(at.lane2 ? [at.lane2] : [])] : [];
    };
    function outputState(id: string, stage: string): SF.DeviceOutputs | null {
      const slots = placeOf(id, stage),
        u = unitOf(id);
      if (!slots.length || !u) return null;
      const has = slots.map(n => Pins.outputsOf(layoutOf(id)!, n)),
        q = slots.map(n => u.link.slots[n - 1]),
        lights = has.every(x => x.lights),
        power = has.every(x => x.power),
        marshal = has.some(x => x.marshal),
        states = q.map(x => (x && ['armed', 'countdown', 'running'].includes(x.state) ? x.state : ''));
      if (!lights && !power && !marshal) return null;
      const at = slots.map(n => pressed.get(id)?.[n]).filter(x => x !== undefined);
      return {
        ...(lights ? { lights: q.map(x => x?.lights || '0').find(x => x !== '0') || '0' } : {}),
        ...(power ? { power: q.every(x => !!x?.power) } : {}),
        ...(marshal ? { marshal: at.length ? Math.max(...at) : null } : {}),
        testing: q.some(x => x?.cause === 'test'),
        busy: states.some(x => x && x !== 'armed') ? 'Running' : states.includes('armed') ? 'Ready to start' : ''
      };
    }
    function testOutput(id: string, stage: string, what: SF.DeviceOutputTest): { ok: boolean; text: string } {
      const slots = placeOf(id, stage),
        u = unitOf(id),
        now_ = outputState(id, stage);
      if (!slots.length || !u || !now_) return { ok: false, text: 'The board is not connected.' };
      if (what !== 'off' && now_.busy) return { ok: false, text: `${now_.busy}: its outputs are left alone.` };
      const C = K.C,
        line = (slot: number) => (what === 'countdown' ? C.testCountdown(slot, 'G', 1000) : what === 'lights' ? C.testLights(slot, 3000) : C.testOutput(slot, 'power', 5000)), // prettier-ignore
        said = (what === 'off' ? [C.testOff()] : slots.map(line)).map(l => u.link.send(l));
      return said.every(r => r === 'sent')
        ? { ok: true, text: '' }
        : { ok: false, text: 'The board does not answer now. Try again in a moment.' };
    }

    // ---- lamps that show the lights of a stage somewhere else (lightrepeat.ts) ----
    function lampsAt(id: string): SF.DeviceLamps[] {
      const at = savedPlaces(id);
      return (layoutOf(id)?.slots || []).flatMap((s, i) => {
        const reds = Pins.REDS.filter(r => s.outputs[r]).length,
          green = !!s.outputs.green;
        return reds || green ? [{ group: String(i + 1), reds, green, stage: at[i + 1] || '' }] : [];
      });
    }
    // the slot, when its lamps are of no stage and the board can be used
    function freeLamps(id: string, group: string) {
      const u = unitOf(id),
        l = lampsAt(id).find(x => x.group === group);
      return !u?.link.version?.uid || !l || l.stage || !u.link.sketch().usable ? null : { u, uid: u.link.version.uid, slot: Number(group) };
    }
    function showLamps(id: string, group: string, state: string): boolean {
      const at = freeLamps(id, group);
      return !!at && B.lamps(at.uid, at.slot, state);
    }
    function testLamps(id: string, group: string): { ok: boolean; text: string } {
      const at = freeLamps(id, group);
      if (!at || B.stageOf(at.uid, at.slot) !== null) return { ok: false, text: `${nameOf(id)} cannot light slot ${group} now.` };
      // (what a hall left behind that was closed with a car at the start)
      if (['armed', 'countdown', 'running'].includes(at.u.link.slots[at.slot - 1]?.state || '')) at.u.link.send(K.C.clear(at.slot));
      return at.u.link.send(K.C.testLights(at.slot, 3000)) === 'sent'
        ? { ok: true, text: '' }
        : { ok: false, text: 'The board does not answer now. Try again in a moment.' };
    }
    function lampsOf(id: string, stage: number, lane?: number): string | null {
      const u = unitOf(id),
        src = B.sourceOf(stage);
      if (!u || !src || src.uid !== uidOf(id) || silent(u)) return null;
      const slot = lane === 2 && src.lane2 ? src.lane2 : src.slot,
        is = u.link.slots[slot - 1],
        lay = layoutOf(id);
      return !is || is.cause === 'test' || !lay || !Pins.outputsOf(lay, slot).lights ? null : is.lights;
    }

    // ---- virtual boards ----
    // the Mega and the ESP32 of a hall with four stages, with imaginary cars; for this session, and again when a stage is still given to one
    const VIRTUAL: { uid: string; name: string; board: SF.RallyBoardKind; layout: number }[] = [
      { uid: '0FFA0001', name: 'Virtual Mega', board: 'mega', layout: 0 },
      { uid: '0FFA0002', name: 'Virtual ESP32', board: 'esp32', layout: 0 }
    ];
    async function virtualOne(id: string, v = VIRTUAL.find(x => x.uid === saved(id).uid)) {
      if (!v || units.some(u => u.link.version?.uid === v.uid)) return null;
      const k = idOfUid(v.uid),
        letter = k ? letterOf(k) : Boards.nextLetter([...ids().map(letterOf)]),
        sim = Sim.createSim({
          now,
          board: v.board,
          layout: (k && saved(k).layout) || K.readyLayouts(v.board)[v.layout].layout,
          id: letter || 'V',
          uid: v.uid,
          name: v.name
        });
      return open(sim.asPort(), { name: 'virtual', sim });
    }
    async function useVirtual() {
      for (const v of VIRTUAL) await virtualOne('', v);
    }
    const slotFor = (stage: number, lane?: number) => {
      const at = binds.get(stage)?.slot();
      return (lane === 2 && at?.lane2) || at?.slot || null;
    };
    // a virtual car breaks a beam of a stage
    function beam(id: string, stage: number, r: SF.RallyRoleAt, slot = slotFor(stage, r.lane), ms = 0) {
      // (a beam on another slot or another board)
      const own = binds.get(stage)?.roles.find(x => x.role === r.role && (x.lane || 0) === (r.lane || 0)),
        there = own && isBoard(own.device) ? layoutOf(own.device) : null,
        pin = there && Pins.used(there).get(own!.input);
      if (pin && (own!.device !== id || pin.slot !== slot) && Pins.isIn(pin.role)) return void unitOf(own!.device)?.sim?.drive(pin.slot, [{ role: pin.role, ms }]); // prettier-ignore
      const lay = layoutOf(id),
        role = Pins.boardRole(r),
        has = slot && lay ? lay.slots[slot - 1].inputs : {},
        // (a slot with one lap line: it is the lap line of its lane)
        at = role === 'lap1' && !has.lap1 ? 'lap2' : role === 'lap2' && !has.lap2 ? 'lap1' : role;
      if (slot && at) unitOf(id)?.sim?.drive(slot, [{ role: at, ms }]);
    }
    function walk(id: string, stage: SF.RallyStage) {
      const src = (o.settings().stageSources || {})[stage.id],
        lay = layoutOf(id),
        at = src && slotsFor(id, stage, src.roles, lay);
      if (!at) return;
      const way = Virtual.beams(stage);
      if (!stage.startFinish) way.push(way[0]);
      way.forEach((r, i) => beam(id, stage.stage, r, (r.lane === 2 && at.lane2) || at.slot, 400 + i * 900));
    }

    // ---- the pins: a draft of the app until it is saved ----
    const base = (id: string): Layout => layoutOf(id) || K.emptyLayout(boardOf(id));
    const draftOf = (id: string): Layout => drafts.get(id)?.layout || base(id);
    const stageList = () => o.stages?.() || [];
    // which stage of the app is on which slot (by its id): as saved, with what the draft changes
    function savedPlaces(id: string): Record<number, string> {
      const out: Record<number, string> = {},
        lay = layoutOf(id);
      if (lay)
        for (const [stage, src] of Object.entries(o.settings().stageSources || {})) {
          const at =
            src.roles && src.device === id
              ? slotsFor(
                  id,
                  stageList().find(s => s.id === stage),
                  src.roles,
                  lay
                )
              : null;
          if (at) out[at.slot] = stage;
          if (at?.lane2) out[at.lane2] = stage;
        }
      return out;
    }
    const places = (id: string): Record<number, string> => ({ ...savedPlaces(id), ...drafts.get(id)?.places });
    const stageOn = (id: string, slot: number) => stageList().find(s => s.id === places(id)[slot]) || null;
    // two cars at once with a slot for each lane: whose slot this is (as saved; a new pair: the first slot is lane 1)
    function laneAt(id: string, slot: number, lay = draftOf(id)): SF.RallyLane | null {
      const p = places(id),
        s = stageOn(id, slot),
        two = s && twoCars(s) ? Object.keys(p).map(Number).filter(n => p[n] === s.id && Pins.oneLane(lay, n)) : []; // prettier-ignore
      if (two.length !== 2 || !two.includes(slot)) return null;
      const src = o.settings().stageSources?.[s!.id],
        was = src?.device === id && layoutOf(id) ? Pins.slotsOf(layoutOf(id)!, src.roles, id) : null,
        first = was?.lane2 && two.includes(was.slot) && two.includes(was.lane2) ? was.slot : Math.min(...two);
      return slot === first ? 1 : 2;
    }
    const slotName = (id: string, slot: number) => {
      const s = stageOn(id, slot),
        lane = s && laneAt(id, slot);
      return s ? s.name + (lane ? ` lane ${lane}` : '') : `Slot ${slot}`;
    };
    function changesOf(id: string): string[] {
      const d = drafts.get(id);
      if (!d) return [];
      const out = Pins.changes(base(id), d.layout, s => slotName(id, s));
      const now_ = places(id),
        before = (() => {
          const keepD = drafts.get(id)!;
          drafts.delete(id);
          const p = places(id);
          drafts.set(id, keepD);
          return p;
        })();
      for (const [slot, stage] of Object.entries(now_))
        if ((before[Number(slot)] || '') !== stage)
          out.push(
            stage
              ? `Slot ${slot} times ${stageList().find(s => s.id === stage)?.name || 'a stage'}`
              : `Slot ${slot} times no stage any more`
          );
      return out;
    }
    function edit(id: string, layout: Layout, place_?: { slot: number; stage: string }) {
      const d = drafts.get(id),
        next = { layout: K.cleanLayout(layout, boardOf(id)), places: { ...d?.places } };
      if (place_) {
        // (a stage is on one slot; two cars at once: on two, when each has a lap line of one lane)
        const st = stageList().find(s => s.id === place_.stage),
          had = Object.keys(places(id)).map(Number).filter(n => place_.stage && n !== place_.slot && places(id)[n] === place_.stage), // prettier-ignore
          pair = st && twoCars(st) && Pins.oneLane(layout, place_.slot) ? had.find(n => Pins.oneLane(layout, n)) : undefined;
        for (const n of had) if (n !== pair) next.places[n] = '';
        next.places[place_.slot] = place_.stage;
      }
      drafts.set(id, next);
      if (!changesOf(id).length) drafts.delete(id);
      changed();
    }
    const undo = (id: string) => {
      drafts.delete(id);
      changed();
    };
    // a stage that is armed or running on this board, in words ('' = none): the board takes no pins then
    function busy(id: string): string {
      const s = unitOf(id)?.link.slots.find(x => x && ['armed', 'countdown', 'running'].includes(x.state));
      return s ? `${slotName(id, s.slot)} is ${s.state === 'armed' ? 'ready to start' : 'running'}` : '';
    }
    // the one deliberate step: the pins on the board, then the stages of the app on their new pins
    async function save(id: string): Promise<{ ok: boolean; text: string }> {
      const u = unitOf(id),
        d = drafts.get(id);
      if (!d) return { ok: true, text: 'Everything is on the board.' };
      if (!u || !u.link.version) return { ok: false, text: `${nameOf(id)} is not connected. The changes stay here until it is back.` };
      const b = busy(id);
      if (b) return { ok: false, text: `${b}. The board takes its new pins when no stage on it is armed or running.` };
      const at = places(id),
        lanes = new Map(Object.keys(at).map(n => [Number(n), laneAt(id, Number(n), d.layout)])),
        before = structuredClone(base(id)),
        // (where the stages were: one that is given another slot starts anew)
        wasAt = Object.fromEntries(Object.entries(o.settings().stageSources || {}).map(([stage, src]) => [stage, src.device === id ? slotsFor(id, stageList().find(s => s.id === stage), src.roles || [], before) : null])); // prettier-ignore
      const r = await u.link.saveLayout(d.layout);
      if (!r.ok) {
        const e = r.errors[0];
        return { ok: false, text: /armed|running/.test(e.text) ? 'A stage on this board is armed or running. The board times on with its old pins; save again when it is free.' : `The board did not take the pins (${e.text}). It has its old ones back.` }; // prettier-ignore
      }
      const lay = u.link.layout!;
      if (u.link.version.uid)
        B.remember({ uid: u.link.version.uid, board: boardOf(id), id: u.link.version.id, name: nameOf(id), layout: lay });
      drafts.delete(id);
      u.fresh = false;
      await keep(id, { layout: lay });
      // the sources of the stages follow
      const map = { ...(o.settings().stageSources || {}) };
      let moved = false;
      for (const [stage, src] of Object.entries(map)) {
        const slot = Object.keys(at).find(s => at[Number(s)] === stage);
        // (a stage of another board with a beam on this one)
        if (src.device !== id && src.roles?.some(r => r.device === id)) {
          const roles = Pins.follow(src.roles, id, before, lay, []);
          if (JSON.stringify(roles) !== JSON.stringify(src.roles)) {
            const { tested: _t, ...rest } = src;
            map[stage] = { ...rest, roles };
            moved = true;
          }
        }
        if (src.device === id && !slot) {
          delete map[stage];
          moved = true;
        }
      }
      for (const [slot, stage] of Object.entries(at)) {
        if (!stage || lanes.get(Number(slot)) === 2) continue;
        const lane2 = lanes.get(Number(slot)) && Object.keys(at).find(n => at[Number(n)] === stage && lanes.get(Number(n)) === 2);
        const next = lane2 ? Pins.sourceForLanes(lay, Number(slot), Number(lane2), id) : Pins.sourceFor(lay, Number(slot), id),
          old = map[stage],
          here = wasAt[stage],
          away =
            old && here && here.slot === Number(slot) ? Pins.follow(old.roles, id, before, lay, [here.slot, here.lane2 || here.slot]) : [];
        // (its beams on another slot or another board stay where they are)
        // (and a beam of this slot that times another stage stays with that one)
        const lent = Object.entries(map).flatMap(([n, x]) => {
          const roles = (x.roles || []).filter(r2 => r2.device === id && r2.role !== 'marshal'),
            its = wasAt[n];
          return n === stage ? [] : Pins.follow(roles, id, before, lay, its ? [its.slot, its.lane2 || its.slot] : []);
        });
        next.roles = [
          ...next.roles.filter(
            r2 => !away.some(x => x.role === r2.role && (x.lane || 0) === (r2.lane || 0)) && !lent.some(x => x.input === r2.input)
          ),
          ...away
        ];
        if (away.some(r2 => r2.role === 'marshal')) next.outputs = { ...next.outputs, marshal: true };
        const { tested, flying: _f, ...rest } = old || { tested: undefined, flying: undefined },
          sameRoles = old?.device === id && JSON.stringify([...old.roles].sort(order)) === JSON.stringify([...next.roles].sort(order));
        if (!next.roles.some(r2 => r2.role !== 'marshal')) {
          delete map[stage];
          moved = true;
          continue;
        }
        const made: SF.StageSource = { ...rest, ...next, ...(sameRoles && tested ? { tested } : {}) };
        if (JSON.stringify(made) !== JSON.stringify(old)) {
          map[stage] = made;
          moved = true;
        }
      }
      if (moved) await o.save({ stageSources: map });
      replace(id);
      changed();
      return { ok: true, text: `Saved. ${nameOf(id)} times with these pins now.` };
    }
    const order = (a: SF.StageRole, b: SF.StageRole) => (a.role + (a.lane || '')).localeCompare(b.role + (b.lane || ''));
    const inputAt = (id: string, pin: string, l = layoutOf(id)) => {
      const at = l && Pins.used(l).get(pin);
      return at && Pins.isIn(at.role) ? { slot: at.slot, role: at.role, cfg: l!.slots[at.slot - 1].inputs[at.role]! } : null;
    };
    const blackoutOf = (id: string, pin: string) => inputAt(id, pin)?.cfg.blackoutMs ?? K.BLACKOUT;
    // from the sensor test: on the board at once when nothing else waits and it is free, else with the other changes
    async function setBlackout(id: string, pin: string, ms: number) {
      const alone = !drafts.has(id),
        at = inputAt(id, pin, draftOf(id));
      if (!at) return;
      edit(id, Pins.setRole(draftOf(id), at.slot, at.role, pin, { blackoutMs: ms }));
      if (alone && !busy(id)) await save(id);
    }

    // ---- a new board, and its name ----
    async function welcome(id: string, x: { letter?: string; name?: string }): Promise<{ ok: boolean; text: string }> {
      const u = unitOf(id);
      if (!u || !u.link.version) return { ok: false, text: 'The board is not connected.' };
      const v = u.link.version;
      const twin = x.letter && x.letter !== v.id && ids().find(i => i !== id && letterOf(i) === x.letter);
      if (twin) return { ok: false, text: `${x.letter} is the letter of ${nameOf(twin)}.` };
      const b = busy(id);
      if (b) return { ok: false, text: b + '. Change its name when it is free.' };
      const a = await u.link.identify({
        ...(!v.id || (x.letter && x.letter !== v.id) || !v.uid
          ? { letter: x.letter || v.id || Boards.nextLetter(ids().map(letterOf)) }
          : {}),
        uid: v.uid || Boards.newUid(),
        ...(x.name === undefined ? {} : { name: x.name })
      });
      if (!a.ok) return { ok: false, text: `The board did not take it (${a.text}).` };
      const nowV = u.link.version,
        old = u.id,
        next = KIND + ':' + nowV.id;
      // the instance follows its letter, and so do the stages it times
      if (old !== next && !all()[next]) {
        const map = Object.fromEntries(
          Object.entries(o.settings().stageSources || {}).map(([k, s]) => [
            k,
            {
              ...s,
              device: s.device === old ? next : s.device,
              roles: (s.roles || []).map(r => (r.device === old ? { ...r, device: next } : r))
            }
          ])
        );
        const mine = { ...saved(old) };
        await queue;
        const devs = { ...all(), [next]: mine };
        delete devs[old];
        await o.save({ devices: devs, stageSources: map, ...(o.settings().lightRepeats ? { lightRepeats: Repeat.rename(o.settings(), old, next) } : {}) }); // prettier-ignore
        u.id = next;
        const dr = drafts.get(old);
        if (dr) drafts.set(next, dr);
        drafts.delete(old);
        registry().release(u.port);
        registry().claim(u.port, next);
      }
      await keep(u.id, { uid: nowV.uid!, board: nowV.board, fw: nowV.fw, name: x.name !== undefined ? u.link.name : saved(u.id).name || u.link.name, ...(u.usb ? { usb: u.usb } : {}), ...(u.name ? { port: u.name } : {}) }); // prettier-ignore
      B.remember({ uid: nowV.uid!, board: nowV.board, id: nowV.id, name: nameOf(u.id) });
      changed();
      return { ok: true, text: `This is ${nameOf(u.id)} now.` };
    }
    async function forget(id: string) {
      await disconnect(id);
      drafts.delete(id);
      await keep(id, null);
      changed();
    }

    // ---- the kind ----
    const kind: SF.DeviceKind = {
      id: KIND,
      name: 'Rally board',
      short: 'SlotForge Rally board',
      what: 'An Arduino or ESP32 with the Rally sketch: beams, start lights, power and marshal buttons',
      icon: 'board',
      usb: [
        { vid: 0x2341, name: 'Arduino board', likely: true, hint: 'Probably an Arduino Mega, Uno or Nano with the Rally sketch.' },
        { vid: 0x2a03, name: 'Arduino board', likely: true, hint: 'Probably an Arduino Mega, Uno or Nano with the Rally sketch.' },
        { vid: 0x1a86, name: 'CH340 USB serial', hint: 'Many Arduino Nano, Uno and Mega copies use this chip.' },
        { vid: 0x10c4, name: 'Silicon Labs USB serial', hint: 'Many ESP32 boards use this chip.' },
        { vid: 0x0403, name: 'FTDI USB serial', hint: 'A Rally board, a Trackmate or a DS cable can have this chip.' }
      ],
      instances: () => ids().map(instance),
      onEvent: f => on(events, f),
      onChange: f => on(changes, f),
      knows: info => ids().some(id => !connected(id) && same(saved(id).usb, { vid: info.usbVendorId, pid: info.usbProductId })),
      async takes(port) {
        // (somebody listens to it already: then the answer comes there)
        if (registry().claimedBy(port)) return null;
        const u = await open(port, { listen: true }).catch(() => undefined);
        return u === undefined ? null : !!u;
      },
      async autoConnect() {
        for (const id of ids()) if (saved(id).virtual && assigned(id)) await virtualOne(id).catch(() => null);
        await find(ids());
      },
      async usePort(port, p) {
        // (a port that is known by its chip only is listened to; one that a person picked is asked)
        const u = await open(port, { name: p?.name, listen: !p });
        if (!u) return false;
        // a new board gets its letter and its number at once: without them it cannot time a stage
        if (!u.link.version?.uid) await welcome(u.id, {});
        return true;
      },
      useVirtual,
      checklist: [
        'Is the Rally sketch on the board? It is under Sketch on the page of a board, or in Help › Wiring.',
        'Is the Serial Monitor of the Arduino IDE closed? Only one program can use the port.',
        'Is it a data cable? Some USB cables only charge.'
      ]
    };

    return {
      kind,
      boards: B,
      ids,
      connected,
      boardOf,
      letterOf,
      nameOf,
      saved,
      link: (id: string) => unitOf(id)?.link || null,
      sim: (id: string) => unitOf(id)?.sim || null,
      pressed: (id: string) => pressed.get(id) || {},
      isFresh: (id: string) => !!unitOf(id)?.fresh,
      layoutOf,
      draftOf,
      places,
      noCut,
      stageOn,
      laneAt,
      slotName,
      changesOf,
      edit,
      undo,
      busy,
      save,
      welcome,
      forget,
      powerBack,
      keep,
      onMessage: (f: (id: string, m: SF.RallyBoardMessage) => void) => on(messages, f),
      closeAll: async () => {
        for (const id of [...retry.keys()]) giveUp(id);
        for (const u of [...units]) await close(u);
      }
    };
  }

  const api = { KIND, create };
  root.RallyBoard = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyBoard: typeof RallyBoardLib;
