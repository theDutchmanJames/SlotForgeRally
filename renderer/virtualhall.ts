// The virtual hall as a timing device: any stage can be given to it, to try a rally night without hardware. A virtual car drives as soon as the desk of
// its stage lets it (a practice, a run that started, an armed flying start), seen by a virtual board (rally/simboard.ts) with a little jitter and now and
// then a missed beam. Its pace comes from the car, the attempt and the seed, so the same evening gives the same times. The virtual Trackmate and the
// virtual DS box are not this: they are their own devices on a virtual port.
// It is on for this session only; at the start of the app it comes on by itself when a stage was given to it.
const VirtualHallLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('./rally/stage.js') : root.RallyStage;
  const Sim: typeof RallySimLib = node ? require!('./rally/sim.js') : root.RallySim;
  const Board: typeof RallySimBoardLib = node ? require!('./rally/simboard.js') : root.RallySimBoard;
  const Rng: typeof RallyRngLib = node ? require!('./rally/rng.js') : root.RallyRng;
  const Facts: typeof DeviceFactsLib = node ? require!('./devicefacts.js') : root.DeviceFacts;
  const ID = 'virtual';
  const us = (sec: number) => Math.round(sec * 1e6);
  // the input a virtual beam has: the role itself
  const inputOf = (r: SF.RallyRoleAt) => r.role + (r.lane ? ':' + r.lane : '');
  // the beams of a stage in the order a car meets them
  function beams(s: SF.RallyStage): SF.RallyRoleAt[] {
    const splits = Array.from({ length: s.splits }, (_, i) => ({ role: ('split' + (i + 1)) as SF.RallyRole })),
      { needed } = S.roles(s);
    return s.startFinish ? [needed[0], ...splits, needed[1]] : [...needed, ...splits];
  }

  // one stage: the cars and the board
  function bind(
    stage: SF.RallyStage,
    sink: SF.DeviceSink,
    o: SF.DeviceBindOptions,
    // (beam: the cars drive over the beams of another virtual device, which gives the crossings itself)
    ctx: { on: () => boolean; seen: (r: SF.RallyRoleAt) => void; beam?: (r: SF.RallyRoleAt) => void }
  ): SF.DeviceBinding {
    const cfg = o.cfg || S.cfgFor(stage),
      s = cfg.stage,
      n = stage.stage,
      seed = o.seed ?? 1,
      flying = cfg.run.startType === 'flying',
      pace = new Map(Sim.cars((o.entries || []) as { entryId: string }[], seed).map(c => [c.entryId, c])),
      // (two cars at once: a board and a desk for each lane)
      board = Board.create({ id: ID, stages: [n], seed, ...o.noise }),
      board2 = Board.create({ id: ID + ':2', stages: [n], seed, ...o.noise }),
      boardOf = (lane?: number) => (lane === 2 ? board2 : board),
      queue: { atUs: number; go: () => void }[] = [];
    const desks = new Map<number, SF.DeviceDeskHint>();
    let count = 0;
    const at = (atUs: number, go: () => void) => void queue.push({ atUs, go });
    function reply(r: SF.RallySimReply, lane?: SF.RallyLane) {
      for (const x of r.signals)
        at(x.atUs, () => {
          if (!x.crossing) return sink.status({ ...x.status!, ...(lane ? { lane } : {}) });
          ctx.seen({ role: x.crossing.role as SF.RallyRole, ...(x.crossing.lane ? { lane: x.crossing.lane } : {}) });
          sink.crossing(x.crossing);
        });
      for (const a of r.alarms) at(a.atUs, () => reply(boardOf(lane).alarm(a), lane));
    }
    // the car of this desk goes through a beam, if it is still its car
    function pass(d: SF.DeviceDeskHint, atUs: number, b: SF.RallyRoleAt, during: SF.RallyDeskState[]) {
      at(atUs, () => {
        const now = desks.get(d.lane || 0);
        if (!ctx.on() || !now || now.held || now.entryId !== d.entryId || !during.includes(now.state)) return;
        if (d.attempt !== null && now.attempt !== d.attempt) return; // (also after a restart of a flying start)
        const lane = d.lane || b.lane;
        if (ctx.beam) return ctx.beam({ role: b.role, ...(lane ? { lane } : {}) });
        reply(
          boardOf(d.lane).beam({ stage: n, role: b.role, tUs: atUs, ...(lane ? { lane } : {}) }, `${d.entryId}|${n}|${count++}`),
          d.lane
        );
      });
    }
    // how long the car needs, and its laps or splits
    function secondsOf(d: SF.DeviceDeskHint, laps = s.laps) {
      const ref = o.references?.[n] || Sim.reference(s),
        car = pace.get(d.entryId!) || { ...Sim.CAR, entryId: d.entryId! },
        draw = (k: string) => Rng.draw(seed, 'sim|hall|' + k, n, `${d.entryId}|${d.attempt}`),
        k = car.pace * (1 + (car.consistency / 100) * 2 * (draw('swing') + draw('swing2') - 1)),
        [min, max] = car.deslot.lossSec,
        off = draw('off') < car.deslot.chancePerLap * 2 ? min + draw('loss') * (max - min) : 0;
      if (s.startFinish) return { sec: (ref.finishSec ?? 20) * k + off, known: (ref.splitsSec || []).map(x => x * k) };
      const parts = laps * (s.type === 'crossover' && s.crossoverMode === 'double' ? 2 : 1),
        lap = (ref.lapSec ?? 12) * k;
      return {
        sec: lap * parts + off,
        known: Array.from({ length: parts }, (_, i) => lap * (i + 1) * (1 + 0.004 * (i % 2 ? 1 : -1)))
      };
    }
    const first: SF.RallyRoleAt = {
      role: s.startFinish ? 'start' : 'lap',
      ...(s.type === 'crossover' ? { lane: s.crossoverStartLane } : {})
    };
    function drive(d: SF.DeviceDeskHint) {
      const t0 = Math.round(sink.nowUs());
      if (d.state === 'Practice') {
        const want = cfg.run.practice.mode === 'laps' ? cfg.run.practice.laps + 1 : 3;
        let t = t0 + us(1.5);
        for (let i = 0; i < (s.startFinish ? want : 1); i++) {
          const w = secondsOf({ ...d, attempt: i + 100 }, want);
          pass(d, t, first, ['Practice']);
          for (const b of Sim.beamsFor({ ...s, laps: want }, w.sec, w.known)) pass(d, t + us(b.sec), b, ['Practice']);
          t += us(w.sec + 4);
        }
        return;
      }
      const go = d.state === 'Ready' ? t0 + us(2.5) : Math.round(d.startUs ?? t0),
        w = secondsOf(d),
        during: SF.RallyDeskState[] = ['Ready', 'Running'];
      if (flying) pass(d, go, first, during);
      else if (s.startFinish || cfg.run.standingLine === 'behind')
        pass(d, go + us(0.15 + 0.2 * Rng.draw(seed, 'sim|hall|react', n, `${d.entryId}|${d.attempt}`)), first, during);
      for (const b of Sim.beamsFor(s, w.sec, w.known)) pass(d, go + us(b.sec), b, during);
    }
    return {
      off() {
        desks.clear();
        queue.length = 0;
      },
      command: (c, nowUs) => (ctx.beam ? undefined : reply(boardOf(c.lane).command(c, nowUs), c.lane)),
      desk(d) {
        const was = desks.get(d.lane || 0);
        desks.set(d.lane || 0, d);
        if (!d.entryId) return;
        const fresh = !was || was.state !== d.state || was.attempt !== d.attempt || was.entryId !== d.entryId;
        if (fresh && (d.state === 'Practice' || (d.state === 'Ready' && flying) || (d.state === 'Running' && !flying))) drive(d);
      },
      tick(nowUs) {
        for (;;) {
          let i = -1;
          queue.forEach((q, k) => {
            if (q.atUs <= nowUs && (i < 0 || q.atUs < queue[i].atUs)) i = k;
          });
          if (i < 0) return;
          queue.splice(i, 1)[0].go();
        }
      }
    };
  }

  function create(o: { wanted?: () => boolean } = {}) {
    const events = new Set<(id: string, e: SF.DeviceEvent) => void>(),
      changes = new Set<() => void>();
    let on = false,
      cars = 0; // counts the walks: a new one ends the one before
    const seen = (r: SF.RallyRoleAt) => events.forEach(f => f(ID, { input: inputOf(r), at: performance.now(), raw: 'virtual beam' }));
    const set = (v: boolean) => {
      if (on === v) return;
      on = v;
      cars++;
      changes.forEach(f => f());
    };
    const instance = (): SF.DeviceInstance => ({
      id: ID,
      kind: ID,
      source: 'sim',
      imaginary: true,
      name: 'Virtual hall',
      detail: 'imaginary cars',
      about: 'A virtual Rally board with imaginary cars',
      connected: on,
      status: {
        state: on ? 'ok' : 'off',
        text: on ? 'On' : 'Off',
        short: on ? 'imaginary cars' : 'off',
        health: ['Speed 1× · 1 car per stage']
      },
      facts: Facts.of(ID),
      inputs: s => (s ? beams(s).map(r => ({ id: inputOf(r), label: 'virtual', ...r })) : []),
      connect: () => set(true),
      close: () => set(false),
      bindStage: (stage, _roles, sink, opts) => bind(stage, sink, opts, { on: () => on, seen }),
      walk(stage) {
        const mine = ++cars,
          way = beams(stage);
        if (!stage.startFinish) way.push(way[0]); // (once more over the lap line: a lap)
        way.forEach((r, i) => {
          const t: any = setTimeout(() => on && mine === cars && seen(r), 400 + i * 900); // any: a timer (Node can let go of it)
          if (t && t.unref) t.unref();
        });
      }
    });
    const kind: SF.DeviceKind = {
      id: ID,
      name: 'Virtual hall',
      icon: 'virtual',
      instances: () => [instance()],
      onEvent(f) {
        events.add(f);
        return () => void events.delete(f);
      },
      onChange(f) {
        changes.add(f);
        return () => void changes.delete(f);
      },
      autoConnect: () => o.wanted?.() && set(true),
      useVirtual: () => set(true)
    };
    return { kind, isOn: () => on, set };
  }

  const api = { ID, beams, inputOf, bind, create };
  root.VirtualHall = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var VirtualHall: typeof VirtualHallLib;
