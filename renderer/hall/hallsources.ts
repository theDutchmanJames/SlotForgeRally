// Timing sources of Hall Control (SlotForge Rally): the one place where the hall meets the devices. A source times one or more stages, gives the engine's
// crossing() and status() shapes and takes the engine's commands for its stages (power, arm, countdown, lights …). The device registry will hand real
// ones in here (rally board, DS-200, Trackmate); until then there are two: the keyboard, and the virtual hall, where virtual cars drive the stages the
// organiser starts, seen by virtual boards (rally/simboard.ts).
const HallSourcesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const S: typeof RallyStageLib = node ? require!('../rally/stage.js') : root.RallyStage;
  const Sim: typeof RallySimLib = node ? require!('../rally/sim.js') : root.RallySim;
  const Board: typeof RallySimBoardLib = node ? require!('../rally/simboard.js') : root.RallySimBoard;
  const Rng: typeof RallyRngLib = node ? require!('../rally/rng.js') : root.RallyRng;
  const NONE: SF.HallSourceFacts = { inputs: 'keyboard', outputs: 'no lights/power', lights: false, power: false };

  // the sources of a hall: which one times which stage, and everything that goes to them
  function create(list: readonly SF.HallSource[]) {
    const sources = [...list],
      of = (stage: number) => sources.find(s => s.stages.includes(stage)) || null;
    return {
      list: sources,
      of,
      facts: (stage: number) => of(stage)?.facts(stage) || NONE,
      command: (c: SF.RallyDeskCommand, nowUs: number) => of(c.stage)?.command(c, nowUs),
      desk: (d: SF.HallDeskHint) => of(d.stage)?.desk?.(d),
      tick(nowUs: number) {
        for (const s of sources) s.tick?.(nowUs);
      },
      start(sink: SF.HallSink) {
        for (const s of sources) s.start(sink);
      },
      stop() {
        for (const s of sources) s.stop();
      }
    };
  }

  // the words for what a stage needs: 'lap beam', 'lap beams L1 & L2', 'start · split 1 · finish'
  function inputsOf(s: SF.RallyStage): string {
    if (s.startFinish) return ['start', ...Array.from({ length: s.splits }, (_, i) => `split ${i + 1}`), 'finish'].join(' · ');
    const splits = s.splits ? ` · ${s.splits === 1 ? '1 split' : s.splits + ' splits'}` : '';
    return (s.type === 'crossover' ? 'lap beams L1 & L2' : 'lap beam') + splits;
  }

  // the stages that are timed by hand: F1–F5 and typed times (the keys themselves are read by the screen, hallkeys.ts)
  function keyboard(stages: number[]): SF.HallSource {
    return {
      id: 'keyboard',
      kind: 'keyboard',
      name: 'Keyboard',
      detail: stages.length === 1 ? `F${stages[0]}` : 'F1–F5',
      stages,
      status: () => ({ state: 'ok', text: 'ok' }),
      facts: stage => ({ inputs: stage <= 5 ? `F${stage} is every beam` : 'typed times', outputs: 'lights on the screen', lights: false, power: false }), // prettier-ignore
      start() {},
      stop() {},
      command() {}
    };
  }

  // The virtual hall: a car drives as soon as its desk lets it. It goes by what the desk says (a practice, a run that started, an armed flying start),
  // its own pace and a little luck; the same seed gives the same times. One virtual board per stage.
  function virtual(o: {
    event: SF.RallyEvent;
    cfgOf: (stage: number) => SF.RallyStageCfg;
    stages?: number[];
    seed?: number;
    /** default: like a real board (a little jitter, now and then a missed beam) */
    noise?: Partial<SF.RallySimNoise>;
    references?: Record<number, SF.RallySimReference>;
    cars?: Partial<SF.RallySimCar>;
  }): SF.HallSource {
    const seed = o.seed ?? o.event.seed ?? 1,
      stages = o.stages || o.event.stages.map(s => s.stage),
      pace = new Map(Sim.cars(o.event.entries, seed, o.cars).map(c => [c.entryId, c])),
      board = Board.create({ id: 'virtual', stages, seed, ...o.noise }),
      queue: { atUs: number; go: () => void }[] = [],
      passes = new Map<number, number>(),
      desks = new Map<number, SF.HallDeskHint>();
    let sink: SF.HallSink | null = null,
      luck = 0;
    const at = (atUs: number, go: () => void) => void queue.push({ atUs, go });
    const us = (sec: number) => Math.round(sec * 1e6);
    function reply(r: SF.RallySimReply) {
      for (const s of r.signals) at(s.atUs, () => (s.crossing ? sink?.crossing(s.crossing) : sink?.status(s.status!)));
      for (const a of r.alarms) at(a.atUs, () => reply(board.alarm(a)));
    }
    // a car goes through a beam, if it is still the car of this desk
    function pass(d: SF.HallDeskHint, atUs: number, b: Pick<SF.RallySimBeam, 'role' | 'lane'>, ok: SF.RallyDeskState[]) {
      at(atUs, () => {
        const now = desks.get(d.stage);
        if (!now || now.entryId !== d.entryId || !ok.includes(now.state) || (now.attempt !== d.attempt && d.state !== 'Ready')) return;
        if (now.held) return;
        passes.set(d.stage, atUs);
        reply(board.beam({ stage: d.stage, role: b.role, tUs: atUs, ...(b.lane ? { lane: b.lane } : {}) }, `${d.entryId}|${d.stage}|${luck++}`)); // prettier-ignore
      });
    }
    function secondsOf(s: SF.RallyStage, d: SF.HallDeskHint, laps?: number): { sec: number; known: number[] } {
      const ref = o.references?.[s.stage] || Sim.reference(s),
        car = pace.get(d.entryId!) || { ...Sim.CAR, entryId: d.entryId! },
        draw = (k: string) => Rng.draw(seed, 'sim|hall|' + k, s.stage, `${d.entryId}|${d.attempt}`),
        swing = 1 + (car.consistency / 100) * 2 * (draw('swing') + draw('swing2') - 1),
        off = draw('off') < car.deslot.chancePerLap * 2 ? car.deslot.lossSec[0] + draw('loss') * (car.deslot.lossSec[1] - car.deslot.lossSec[0]) : 0, // prettier-ignore
        k = car.pace * swing;
      if (s.startFinish) return { sec: (ref.finishSec ?? 20) * k + off, known: (ref.splitsSec || []).map(x => x * k) };
      const n = (laps ?? s.laps) * (s.type === 'crossover' && s.crossoverMode === 'double' ? 2 : 1),
        lap = (ref.lapSec ?? 12) * k;
      return { sec: lap * n + off, known: Array.from({ length: n }, (_, i) => lap * (i + 1) * (1 + 0.004 * (i % 2 ? 1 : -1))) };
    }
    const startBeam = (s: SF.RallyStage) => ({
      role: s.startFinish ? ('start' as const) : ('lap' as const),
      ...(s.type === 'crossover' ? { lane: s.crossoverStartLane } : {})
    });
    function drive(d: SF.HallDeskHint) {
      const cfg = o.cfgOf(d.stage),
        s = cfg.stage,
        now = sink!.nowUs(),
        flying = cfg.run.startType === 'flying';
      if (d.state === 'Practice') {
        const want = cfg.run.practice.mode === 'laps' ? cfg.run.practice.laps + 1 : 3;
        let t = now + us(1.5);
        if (s.startFinish)
          for (let i = 0; i < want; i++) {
            const w = secondsOf(s, { ...d, attempt: i + 100 });
            pass(d, t, startBeam(s), ['Practice']);
            for (const b of Sim.beamsFor(s, w.sec, w.known)) pass(d, t + us(b.sec), b, ['Practice']);
            t += us(w.sec + 4);
          }
        else {
          const w = secondsOf(s, d, want);
          pass(d, t, startBeam(s), ['Practice']);
          for (const b of Sim.beamsFor({ ...s, laps: want }, w.sec, w.known)) pass(d, t + us(b.sec), b, ['Practice']);
        }
        return;
      }
      const go = d.state === 'Ready' ? now + us(2.5) : (d.startUs ?? now),
        w = secondsOf(s, d),
        during: SF.RallyDeskState[] = ['Ready', 'Running'];
      if (flying) pass(d, go, startBeam(s), during);
      else if (s.startFinish || cfg.run.standingLine === 'behind') pass(d, go + us(0.15 + 0.2 * Rng.draw(seed, 'sim|hall|react', s.stage, `${d.entryId}|${d.attempt}`)), startBeam(s), during); // prettier-ignore
      for (const b of Sim.beamsFor(s, w.sec, w.known)) pass(d, go + us(b.sec), b, during);
    }
    return {
      id: 'virtual',
      kind: 'virtual',
      name: 'Virtual hall',
      detail: 'cars and boards on this computer',
      stages,
      status: () => ({ state: 'ok', text: 'ok' }),
      facts(stage) {
        const s = o.cfgOf(stage).stage,
          lights = s.lightsBy === 'board';
        return { inputs: inputsOf(s), outputs: lights ? 'lights · power' : 'lights on the screen', lights, power: true };
      },
      start(to) {
        sink = to;
      },
      stop() {
        sink = null;
        queue.length = 0;
        desks.clear();
      },
      command: (c, nowUs) => reply(board.command(c, nowUs)),
      desk(d) {
        const was = desks.get(d.stage);
        desks.set(d.stage, d);
        if (!sink || !d.entryId) return;
        const flying = o.cfgOf(d.stage).run.startType === 'flying',
          fresh = !was || was.state !== d.state || was.attempt !== d.attempt || was.entryId !== d.entryId;
        if (fresh && (d.state === 'Practice' || (d.state === 'Ready' && flying) || (d.state === 'Running' && !flying))) drive(d);
      },
      tick(nowUs) {
        for (;;) {
          let first = -1;
          for (let i = 0; i < queue.length; i++) if (queue[i].atUs <= nowUs && (first < 0 || queue[i].atUs < queue[first].atUs)) first = i;
          if (first < 0) return;
          queue.splice(first, 1)[0].go();
        }
      },
      lastPass: stage => passes.get(stage) ?? null
    };
  }

  const api = { create, keyboard, virtual, inputsOf, roles: S.roles };
  root.HallSources = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallSources: typeof HallSourcesLib;
