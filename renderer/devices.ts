// The timing devices of the hall (the registry of SlotForge Grid, extended for several devices at the same time). A kind registers here once (the Rally
// board, Trackmate, DS, the keyboard, the virtual hall) and lists its instances; the pages, the plug-in detection, the checks and Hall Control find them
// through this list. Nothing else in the app names a device.
//
// bindStage(stage, roles, sink) is the only way a stage and a device meet: the device's events come out as the engine's crossing() and status(), with the
// device's own time steps on the clock of the hall, and the engine's commands for the stage go in. The engine knows no devices.
const DevicesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const steady = () => performance.now();
  type Instance = SF.DeviceInstance;

  function create() {
    const list: { kind: SF.DeviceKind; off: () => void }[] = [];
    const events = new Set<(id: string, e: SF.DeviceEvent) => void>(),
      changes = new Set<() => void>(),
      ports = new Map<unknown, string>(), // the ports in use
      last = new Map<string, SF.DeviceEvent>(), // the last event of every input: 'ds|lane:1'
      log: { id: string; e: SF.DeviceEvent }[] = [];
    const tell = <A extends unknown[]>(set: Set<(...a: A) => void>, ...a: A) => {
      for (const f of [...set])
        try {
          f(...a);
        } catch (x) {
          console.error('A listener of the timing devices failed:', x);
        }
    };
    const on = <F>(set: Set<F>, f: F) => {
      set.add(f);
      return () => void set.delete(f);
    };

    function register(kind: SF.DeviceKind) {
      if (!kind || !kind.id || list.some(x => x.kind.id === kind.id)) return;
      const offE = kind.onEvent((id, e) => {
          // (a word of the device, or a car that stands on a sensor, is no crossing)
          if (!e.note && !e.covered) {
            last.set(id + '|' + e.input, e);
            log.push({ id, e });
            if (log.length > 400) log.splice(0, 100);
          }
          tell(events, id, e);
        }),
        offC = kind.onChange(() => tell(changes));
      list.push({
        kind,
        off() {
          offE();
          offC();
        }
      });
      // a USB device that is plugged in
      const Det = root.HwDetect;
      if (Det && Det.addKind) Det.addKind(kind);
      tell(changes);
    }
    function unregister(id: string) {
      const i = list.findIndex(x => x.kind.id === id);
      if (i < 0) return;
      list.splice(i, 1)[0].off();
      tell(changes);
    }
    const kinds = () => list.map(x => x.kind);
    const kind = (id: string) => list.find(x => x.kind.id === id)?.kind || null;
    const all = (): Instance[] => list.flatMap(x => x.kind.instances());
    const get = (id: string | null | undefined): Instance | null => (id ? all().find(d => d.id === id) || null : null);
    const connectedNow = (): Record<string, boolean> => Object.fromEntries(all().map(d => [d.id, d.connected]));
    const factsOf = (id: string) => get(id)?.facts || null;

    // ---- time ----
    // From ms of the computer's steady clock to µs of the hall. The distance between the two is measured once and kept, so the differences between
    // moments are not touched; it is measured again when the clock of the hall was moved or runs at another speed (tests, QA).
    function toHall(sink: Pick<SF.DeviceSink, 'nowUs'>) {
      let off: number | null = null;
      const apart = () => {
        // (the reading that took the least time: the computer may do something else in between)
        let best = 0,
          took = Infinity;
        for (let i = 0; i < 3; i++) {
          const a = steady(),
            us = sink.nowUs(),
            b = steady();
          if (b - a < took) {
            took = b - a;
            best = us - Math.round((a + b) * 500);
          }
        }
        return { us: best, took };
      };
      return (at: number) => {
        const now = apart();
        // (a reading that took long says less: it is only as good as half that time)
        if (off === null || Math.abs(now.us - off) > 2000 + now.took * 500) off = now.us;
        return Math.round(at * 1000) + off;
      };
    }
    // Within a run every moment is put on the computer's clock with the device's own steps, from the first event of the run on: a message that came late
    // over USB does not make a lap longer. A step that cannot be right (the device started again, a message got lost) starts anew.
    // The first event is put on a whole µs, once, and the steps of the device are whole µs: every difference is exactly what the device measured. (Each
    // moment rounded by itself made a run one µs longer or shorter than its laps.) A DS has a clock for every lane, and a crossover hears two of them.
    function runClock() {
      const from = new Map<string, { hw: number; atUs: number }>();
      return {
        reset: () => from.clear(),
        /** ms of the computer's clock, on a whole µs */
        at(e: SF.DeviceEvent) {
          const atUs = Math.round(e.at * 1000);
          if (e.hw === undefined || !e.clock) return atUs / 1000;
          const a = from.get(e.clock),
            t = a ? a.atUs + Math.round((e.hw - a.hw) * 1000) : null;
          if (t !== null && Math.abs(t - atUs) <= (e.sure ? 2000000 : 250000)) return t / 1000;
          from.set(e.clock, { hw: e.hw, atUs });
          return atUs / 1000;
        }
      };
    }

    // ---- a stage and its device ----
    // a device that only reports events: each one becomes the role its input has on this stage
    function bindInputs(
      d: Instance,
      stage: SF.RallyStage,
      roles: readonly SF.StageRole[],
      sink: SF.DeviceSink,
      startType: string
    ): SF.DeviceBinding {
      // prettier-ignore
      const hall = toHall(sink),
        clock = runClock();
      const offE = on(events, (id, e) => {
        if (id !== d.id) return;
        // (said by the device itself, about everything it times)
        if (e.note) {
          sink.notice?.({ stage: stage.stage, device: d.id, kind: 'box', text: e.note });
          return;
        }
        if (e.covered) {
          if (starts.some(r => r.input === e.input) && (!began || began === e.input)) stand(e.covered === 'on');
          return;
        }
        const mine = roles.filter(r => r.input === e.input);
        if (!mine.length) return;
        if (e.missed)
          sink.notice?.({
            stage: stage.stage,
            device: d.id,
            kind: 'missed',
            text: `${d.name} lost ${e.missed === 1 ? 'a crossing' : e.missed + ' crossings'}: check the laps before you accept.`
          });
        // (a marshal's button is no time of the run)
        const tUs = hall(mine.every(r => r.role === 'marshal') ? e.at : clock.at(e));
        // (a crossing before the lights of a standing start starts no clock: the stage still waits for the car to leave)
        if (mine.some(r => r.role !== 'marshal') && !(waits && lit(mine))) {
          began = waits ? e.input : '';
          waits = false;
        }
        for (const r of mine) {
          sink.crossing({
            stage: stage.stage,
            role: r.role,
            ...(r.lane ? { lane: r.lane } : {}),
            tUs,
            source: d.source || d.id,
            ...(e.missed && r.role === 'lap' ? { lost: true as const } : {})
          });
        }
      });
      // A car that waits on the sensor of a flying start: the box saw it come, and it cannot say well when it leaves. So its start would be missed, and the
      // run would be a lap too long. (waits: the stage listens for the start)
      const starts = roles.filter(r => r.role === 'start' || r.role === 'lap');
      let waits = false,
        stood = false,
        began = ''; // the sensor that started the run, until the next crossing
      // the desk of a lane, when it is ready for a standing start: its clock starts at the lights
      const desks = new Map<number, SF.RallyDeskState>(),
        lit = (of: readonly SF.StageRole[]) => startType === 'standing' && of.some(r => desks.get(r.lane || 0) === 'Ready');
      function stand(on: boolean) {
        if (on && began) {
          began = '';
          sink.notice?.({ stage: stage.stage, device: d.id, kind: 'covered', text: 'The clock runs, but the car stands on the start sensor. Was it only put there? Then restart the run.' }); // prettier-ignore
          return;
        }
        if (on ? !waits : !stood || !waits) return;
        stood = on;
        sink.notice?.({
          stage: stage.stage,
          device: d.id,
          kind: 'covered',
          text: on
            ? 'The car stands on the start sensor: its start would be missed. Put it before the sensor.'
            : lit(starts)
              ? 'The start sensor is free.'
              : 'The start sensor is free. Did the car drive off? Then its start was missed: put it before the sensor and let it go again.'
        });
      }
      return {
        off: offE,
        command(c) {
          if (c.cmd !== 'arm' && c.cmd !== 'disarm') return;
          clock.reset();
          waits = c.cmd === 'arm';
          stood = false;
          began = '';
          if (waits && starts.some(r => d.covered?.(r.input))) stand(true);
        },
        desk(h) {
          const was = desks.get(h.lane || 0);
          desks.set(h.lane || 0, h.state);
          // (the lights count down, and the car still stands there: said again, its start is about to be missed)
          if (h.state === 'Countdown' && was !== h.state && stood && waits) stand(true);
        }
      };
    }
    // The stage gets its roles from one device, or from several (each binds its own). The engine's commands go to all of them; each does what it can.
    function bindStage(
      stage: SF.RallyStage,
      roles: readonly SF.StageRole[],
      sink: SF.DeviceSink,
      o: SF.DeviceBindOptions = {}
    ): SF.DeviceBinding & { devices: string[] } {
      const cfg = o.cfg || S.cfgFor(stage),
        ids = [...new Set([...(o.device ? [o.device] : []), ...roles.map(r => r.device)])],
        bound = new Map<string, SF.DeviceBinding>();
      let live = true;
      const known = new Map<string, boolean>();
      const attach = (id: string) => {
        const d = get(id);
        if (!d || bound.has(id)) return;
        const mine = roles.filter(r => r.device === id);
        bound.set(
          id,
          d.bindStage ? d.bindStage(stage, mine, sink, { ...o, cfg, all: roles }) : bindInputs(d, stage, mine, sink, cfg.run.startType)
        );
      };
      // a device that is not there yet is bound when it comes (a board that is plugged in later); one that goes or comes back is said on the desk
      const look = (first = false) => {
        if (!live) return;
        for (const id of ids) {
          attach(id);
          const d = get(id),
            now = !!d?.connected,
            was = known.get(id);
          known.set(id, now);
          if (first || was === now || was === undefined) continue;
          const name = d?.name || id;
          sink.notice?.({
            stage: stage.stage,
            device: id,
            kind: now ? 'back' : 'lost',
            text: now ? `${name} is back.` : `${name} does not answer: its times do not come in.`
          });
        }
      };
      look(true);
      const offC = on(changes, () => look());
      return {
        devices: ids,
        off() {
          live = false;
          offC();
          for (const b of bound.values()) b.off();
          bound.clear();
        },
        command(c, nowUs) {
          if (c.stage === stage.stage) for (const b of bound.values()) b.command(c, nowUs);
        },
        desk(d) {
          if (d.stage === stage.stage) for (const b of bound.values()) b.desk?.(d);
        },
        tick(nowUs) {
          for (const b of bound.values()) b.tick?.(nowUs);
        }
      };
    }

    // ---- ports ----
    const claim = (port: unknown, id: string) => void (port && ports.set(port, id));
    const release = (port: unknown) => void ports.delete(port);
    const claimedBy = (port: unknown) => ports.get(port) || null;
    const claims = () => [...ports].map(([port, id]) => ({ port, id }));
    type Usb = { vid?: number; pid?: number } | null | undefined;
    const same = (u: Usb, p: any) => {
      // any: a Web Serial port (not in the DOM types)
      const i = p && p.getInfo ? p.getInfo() : {};
      return !!u && u.vid !== undefined && i.usbVendorId === u.vid && i.usbProductId === u.pid;
    };
    // The port of a remembered device among the ports the app may use, or null. Two devices on the same USB chip look the same: when the other one is
    // still to come, no port is guessed (a person picks it).
    function portFor(id: string, found: readonly unknown[], settings: SF.Settings): any {
      // any: a Web Serial port
      const usb = (k: SF.DeviceKind) => (k.key ? (settings as Record<string, Usb>)[k.key] : null),
        me = kind(id),
        mine = me && usb(me);
      if (!mine) return null;
      const twin = kinds().some(k => {
        const u = usb(k);
        return k.id !== id && u && u.vid === mine.vid && u.pid === mine.pid && ![...ports.values()].some(v => v.split(':')[0] === k.id);
      });
      return twin ? null : found.find(p => same(mine, p) && !ports.has(p)) || null;
    }
    // The free ports with these USB numbers. A device that can tell by itself what it is (a Rally board) and that has the same USB chip is let listen first: when
    // it is on a port, it is connected there. One that could not listen now is left out, for the next time.
    async function portsLike(id: string, found: readonly unknown[], u: Usb): Promise<any[]> {
      // any: Web Serial ports
      const out: any[] = []; // any: as above
      for (const p of found) {
        if (!same(u, p) || ports.has(p)) continue;
        let free = true;
        for (const k of kinds())
          if (free && k.id !== id && k.takes && k.knows?.((p as { getInfo(): SF.UsbInfo }).getInfo()))
            free = (await k.takes(p).catch(() => null)) === false;
        if (free) out.push(p);
      }
      return out.filter(p => !ports.has(p));
    }
    // every device the app knows, at the start of the app: one after the other, so two never open the same port
    async function autoConnect() {
      for (const k of kinds())
        try {
          await k.autoConnect?.();
        } catch (x) {
          console.error(`${k.name} could not be connected at the start:`, x);
        }
    }

    return {
      register,
      unregister,
      kinds,
      kind,
      all,
      get,
      connectedNow,
      factsOf,
      onEvent: (f: (id: string, e: SF.DeviceEvent) => void) => on(events, f),
      onChange: (f: () => void) => on(changes, f),
      changed: () => tell(changes),
      last: (id: string, input: string) => last.get(id + '|' + input) || null,
      log: () => log.slice(),
      bindInputs,
      bindStage,
      toHall,
      runClock,
      claim,
      release,
      claimedBy,
      claims,
      portFor,
      portsLike,
      autoConnect
    };
  }

  const api = { ...create(), create };
  root.Devices = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Devices: typeof DevicesLib;
