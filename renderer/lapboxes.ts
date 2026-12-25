// The lap counters as timing devices of a stage: the Trackmate and the DS Electronics boxes. A lane of a DS is the lap line of one stage; a sensor of a
// Trackmate can be any timing point. Neither has start lights: those are on the screen (devicefacts.ts); their own pages (hardwareui.ts, dsui.ts) keep the connection. This file turns what their links report
// into the registry's events, with the box's own clock: the Trackmate counts the milliseconds between its messages, a DS measures every lap itself.
// How the boxes talk (dsprotocol.ts, dstiming.ts, trackmate.ts, hardware.ts) is kept by SlotForge Timing and is not changed here.
const LapBoxesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const LETTERS = 'ABCDEFGH';
  type Actions = Pick<SF.DeviceKind, 'autoConnect' | 'usePort' | 'useVirtual'> & {
    connect?(): Promise<unknown> | unknown;
    close?(): Promise<unknown> | unknown;
    /** the port that is open: 'COM4', 'USB 0403:6001', 'virtual'; '' when there is none */
    port?(): string;
  };
  type Common = { settings: () => SF.Settings; actions?: Actions };
  const lane = (n: number) => 'lane:' + n;
  const STAND = 1000; // ms a sensor stays covered before it is a car that stands on it (a slow car takes about half a second)

  // what a box kind shares: who listens, and the words of a box that is not there
  function hub() {
    const events = new Set<(id: string, e: SF.DeviceEvent) => void>(),
      changes = new Set<() => void>();
    return {
      say: (id: string, e: SF.DeviceEvent) => events.forEach(f => f(id, e)),
      changed: () => changes.forEach(f => f()),
      onEvent(f: (id: string, e: SF.DeviceEvent) => void) {
        events.add(f);
        return () => void events.delete(f);
      },
      onChange(f: () => void) {
        changes.add(f);
        return () => void changes.delete(f);
      }
    };
  }
  const away = (known: boolean): SF.DeviceStatus => ({
    state: 'off',
    text: known ? 'Not connected' : 'Not set up',
    short: known ? 'not connected' : 'not set up',
    health: known ? ['Remembered: it connects by itself when it is plugged in'] : []
  });
  const ago = (ms: number) => (ms < 60000 ? (ms / 1000).toFixed(1) + ' s' : Math.round(ms / 60000) + ' min');

  // ---- Trackmate: sensors A–H through its lane order ----
  function trackmate(
    o: Common & {
      link: any; // any: the link of trackmate.ts (its methods are added one by one)
      laneMap: (saved: unknown) => number[];
      /** tells a connected box its number of lanes */
      setLanes?(n: number): Promise<unknown> | unknown;
    }
  ): SF.DeviceKind {
    const h = hub(),
      L = o.link,
      map = () => o.laneMap(o.settings().tmLaneMap);
    let conn = 0;
    L.on((e: { type: string; lane: number; at: number; hw?: number }) => {
      const clock = 'trackmate#' + conn;
      if (e.type === 'hit')
        h.say('trackmate', { input: lane(map()[e.lane] + 1), at: e.at, hw: e.hw, clock, raw: `sensor ${LETTERS[e.lane]}` });
      else if (e.type === 'call') h.say('trackmate', { input: 'call', at: e.at, raw: 'Trackcall button' });
    });
    // (a pass keeps a sensor covered for a moment too: only one that stays covered is a car that stands there)
    const since = new Map<number, number>(),
      told = new Set<number>(),
      stands = (i: number) => since.has(i) && performance.now() - since.get(i)! >= STAND;
    L.onSensor?.((s: { lane: number; on: boolean; at: number }) => {
      if (s.on) since.set(s.lane, performance.now());
      else {
        since.delete(s.lane);
        if (told.delete(s.lane)) h.say('trackmate', { input: lane(map()[s.lane] + 1), at: s.at, covered: 'off' });
      }
    });
    L.on((e: { type: string; lane: number; at: number }) => {
      if (e.type !== 'block') return;
      told.add(e.lane);
      h.say('trackmate', { input: lane(map()[e.lane] + 1), at: e.at, covered: 'on' });
    });
    L.onStatus((on: boolean) => {
      if (on) conn++;
      since.clear();
      told.clear();
      h.changed();
    });
    const status = (): SF.DeviceStatus => {
      if (!L.connected) return away(!!o.settings().tmDevice);
      // (it ticks every 200 ms: silence is a cable or a hung box)
      const quiet = L.lastDataAt > 0 ? performance.now() - L.lastDataAt : 0;
      if (quiet > 2500)
        return { state: 'warn', text: 'Sends nothing', short: 'sends nothing', silent: true, health: [`Last tick ${ago(quiet)} ago`] };
      return { state: 'ok', text: 'Connected', short: 'connected', health: ['9600 baud · answering'] };
    };
    const instance = (): SF.DeviceInstance => {
      const port = o.actions?.port?.() || '',
        m = map();
      return {
        id: 'trackmate',
        kind: 'trackmate',
        name: 'Trackmate',
        detail: L.connected ? port : '',
        about: ['Lap counter, sensors A–H', L.connected && port].filter(Boolean).join(' · '),
        connected: !!L.connected,
        status: status(),
        facts: Facts.of('trackmate'),
        covered(input) {
          const i = m.indexOf(Number(input.slice(5)) - 1);
          if (!stands(i)) return false;
          told.add(i);
          return true;
        },
        inputs: () => [
          ...Array.from({ length: 8 }, (_, i) => ({ id: lane(i + 1), label: `lane ${i + 1} · ${LETTERS[m.indexOf(i)]}` })),
          { id: 'call', label: 'Trackcall', role: 'marshal' as const }
        ],
        connect: o.actions?.connect,
        close: o.actions?.close,
        // the box only reports as many sensors as it was told
        prepare(roles) {
          const need = Math.max(0, ...roles.filter(r => r.input.startsWith('lane:')).map(r => m.indexOf(Number(r.input.slice(5)) - 1) + 1));
          return need > (Number(o.settings().tmLanes) || 2) ? o.setLanes?.(need) : undefined;
        }
      };
    };
    return {
      id: 'trackmate',
      name: 'Trackmate',
      short: 'Trackmate',
      what: 'A Trackmate lap counter (USB)',
      icon: 'box',
      key: 'tmDevice',
      instances: () => [instance()],
      onEvent: h.onEvent,
      onChange: h.onChange,
      autoConnect: o.actions?.autoConnect,
      usePort: o.actions?.usePort,
      useVirtual: o.actions?.useVirtual,
      checklist: [
        'Is the Trackmate switched on, and its USB cable in?',
        'Close other timing programs: only one can use the port.',
        'Unplug the cable, wait a second and plug it in again.'
      ]
    };
  }

  // ---- DS Electronics: the lap time of every lane is the box's own ----
  function ds(
    o: Common & {
      link: any; // any: the link of dstiming.ts (its methods are added one by one)
      lanes: (model: string) => number;
      typeName: (model: string | undefined) => string;
      baud?: () => number;
      /** the bytes that came in since it was connected */
      received?: () => number;
    }
  ): SF.DeviceKind {
    const h = hub(),
      L = o.link;
    // per lane the box's clock: every measured lap is a step on it. A counter that skips means a crossing was lost: the clock starts anew
    let lanes = new Map<number, { counter: number | null; ticks: number | null; at: number; hw: number; run: number }>(),
      lastAt = 0,
      runs = 0,
      stopped = ''; // what was pressed on the box itself: it counts nothing until it is started again
    // As SlotForge Timing does it: an end, a pause or an abort on the box is said, and nothing on the box starts or ends a run here.
    const DONE: Record<string, string> = { end: 'has ended its race', pause: 'is paused', abort: 'was stopped' };
    function control(action: string) {
      const say = (note: string) => h.say('ds', { input: '', at: performance.now(), note, raw: 'box: ' + action }),
        was = stopped;
      stopped = DONE[action] || '';
      if (stopped && !was) say(`The DS ${stopped} on the box: it counts no laps now. Start it on the box, or use the backup key.`);
      // (one start is three messages)
      else if (action === 'start-phase-1') say('The DS was started again on the box: check the laps before you accept.');
      if (stopped !== was) h.changed();
    }
    L.on((e: SF.DsEvent & { at: number }) => {
      if (e.kind === 'control' && e.action) return control(e.action);
      if (e.kind !== 'lap' && e.kind !== 'first-crossing-marker') return;
      lastAt = performance.now();
      if (stopped) {
        stopped = '';
        h.changed();
      }
      const was = lanes.get(e.lane),
        counted = e.counter !== null && e.counter !== undefined,
        lap = e.kind === 'lap' && e.timeTicks > 0,
        ticks = lap ? e.timeTicks : null,
        same = !!was && counted && was.counter === e.counter;
      // The same message once more: the same number and the same time, sooner than the car can have driven that time. (A first crossing with the same number
      // later on is a box that started again.) No real DS was ever heard, so a crossing with a number that does not fit counts, and is said.
      if (same && was.ticks === ticks && e.at - was.at < (lap ? e.timeTicks / 20 : 100)) return;
      const step = was && lap && counted ? (same ? 1 : (e.counter! - (was.counter ?? 0) + 10000) % 10000) : 1,
        next = !!was && lap && step === 1,
        now = {
          counter: counted ? e.counter! : null,
          ticks,
          at: e.at,
          hw: next ? was.hw + e.timeTicks / 10 : 0,
          run: next ? was.run : ++runs
        };
      lanes.set(e.lane, now);
      h.say('ds', {
        input: lane(e.lane),
        at: e.at,
        hw: now.hw,
        clock: `ds#${e.lane}#${now.run}`,
        sure: counted && !same,
        ...(step > 1 && step < 20 ? { missed: step - 1 } : {}),
        raw: lap ? `lane ${e.lane} lap ${(e.timeTicks / 10000).toFixed(4)}` : `lane ${e.lane} first crossing`
      });
      if (same && lap && was.ticks !== null)
        h.say('ds', {
          input: '',
          at: e.at,
          note: `The DS gave two laps of lane ${e.lane} the same number: check the laps before you accept.`
        });
    });
    L.onStatus(() => {
      stopped = '';
      lanes = new Map();
      h.changed();
    });
    const status = (): SF.DeviceStatus => {
      if (!L.connected) return away(!!o.settings().dsDevice);
      const baud = `${o.baud?.() ?? 9600} baud`;
      // (what comes in is no message: nearly always the wrong speed. The page of the DS has the speeds)
      if (!L.packets && (L.rejected >= 3 || (o.received?.() || 0) >= 60))
        return { state: 'warn', text: 'Not readable', short: 'not readable', silent: true, health: [`Something comes in, but not at ${baud}`, 'Open its page and try another speed'] }; // prettier-ignore
      if (stopped)
        return { state: 'warn', text: 'Stopped on the box', short: 'stopped on the box', silent: true, health: [`The DS ${stopped}: start it on the box`] }; // prettier-ignore
      return {
        state: 'ok',
        text: 'Listening',
        short: 'listening',
        health: [
          `Listening · ${baud}`,
          lastAt ? `Last crossing ${ago(performance.now() - lastAt)} ago` : 'No crossing yet',
          ...(L.rejected ? [`${L.rejected} ${L.rejected === 1 ? 'message' : 'messages'} could not be read`] : [])
        ]
      };
    };
    const instance = (): SF.DeviceInstance => {
      const model = o.settings().dsType || '',
        n = o.lanes(model),
        port = o.actions?.port?.() || '',
        name = o.typeName(model) || 'DS Electronics';
      return {
        id: 'ds',
        kind: 'ds',
        name,
        detail: L.connected ? port : '',
        about: [name === 'DS Electronics' ? 'Lap counter' : 'DS Electronics', L.connected && port, 'passive'].filter(Boolean).join(' · '),
        connected: !!L.connected,
        status: status(),
        facts: Facts.of('ds'),
        inputs: () => Array.from({ length: n || 2 }, (_, i) => ({ id: lane(i + 1), label: `lane ${i + 1}` })),
        connect: o.actions?.connect,
        close: o.actions?.close
      };
    };
    return {
      id: 'ds',
      name: 'DS Electronics',
      short: 'DS Electronics lap counter',
      what: 'A DS-030 to DS-300 RC on a serial cable',
      icon: 'box',
      key: 'dsDevice',
      instances: () => [instance()],
      onEvent: h.onEvent,
      onChange: h.onChange,
      autoConnect: o.actions?.autoConnect,
      usePort: o.actions?.usePort,
      useVirtual: o.actions?.useVirtual,
      checklist: [
        'Is the right model chosen? The speed of the port goes with it.',
        'Is the DS switched on, and its serial cable in?',
        'Close PC Lap Counter, Race Coordinator and other timing programs: only one can use the port.'
      ]
    };
  }

  const api = { trackmate, ds };
  root.LapBoxes = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LapBoxes: typeof LapBoxesLib;
