// Rally simulator (SlotForge Rally): a whole rally without hardware. Virtual cars drive the stages, virtual boards (simboard.ts) see them, and a virtual
// desk operator per stage calls, arms, starts and accepts through the same hall the app uses. It keeps a clock of its own and a list of what happens
// when; step(toUs) plays a stretch of the evening, runEvent() plays it until every run has a result.
//
// Two ways to drive: at random (SimCars with a pace, a spread, offs and breakdowns) or by `plan`: the exact crossings of every run (the replay of a real
// evening). `script` adds what the Director does at a moment. Every bit of chance is a draw with a 'sim|…' key and the seed of the simulator, so an
// evening can be repeated, and the seed of the event (start lights, game systems) stays out of it.
// Everything it makes is marked: event.simulated, run.sim and attempt.sim. realRuns() and mayCount() keep it out of records and championships.
const RallySimLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const H: typeof RallyHallLib = node ? require!('./hall.js') : root.RallyHall;
  const B: typeof RallySimBoardLib = node ? require!('./simboard.js') : root.RallySimBoard;
  const S: typeof RallyStageLib = node ? require!('./stage.js') : root.RallyStage;
  const Ev: typeof RallyEventLib = node ? require!('./event.js') : root.RallyEvent;
  const Rot: typeof RallyRotationLib = node ? require!('./rotation.js') : root.RallyRotation;
  const L: typeof RallyLightsLib = node ? require!('./lights.js') : root.RallyLights;
  const Rng: typeof RallyRngLib = node ? require!('./rng.js') : root.RallyRng;
  const SEC = 1000000;
  const us = (sec: number) => Math.round(sec * SEC);
  const other = (l: SF.RallyLane): SF.RallyLane => (l === 1 ? 2 : 1);

  // how a virtual car drives when nothing else is said
  const CAR: Omit<SF.RallySimCar, 'entryId'> = {
    pace: 1,
    consistency: 0.6,
    deslot: { chancePerLap: 0.03, lossSec: [1.5, 4] },
    breakdown: 0.005,
    jump: 0.02,
    reaction: [0.15, 0.35],
    practice: true
  };
  // a car for every entry, their pace spread over the field (0.98 … 1.08)
  function cars(entries: readonly { entryId: string }[], seed: number, more: Partial<SF.RallySimCar> = {}): SF.RallySimCar[] {
    const order = Rng.shuffle(entries, Rng.keyed(seed, 'sim|pace', 0, 'field')),
      n = Math.max(1, entries.length - 1);
    return entries.map(e => ({
      ...CAR,
      pace: Math.round((0.98 + (0.1 * order.indexOf(e)) / n) * 10000) / 10000,
      ...more,
      entryId: e.entryId
    }));
  }
  // the time the reference car needs, when the stage has none of its own: a lap at 1 m/s, a hill at 0.4 m/s
  function reference(s: SF.RallyStage): SF.RallySimReference {
    if (!s.startFinish) return { lapSec: Math.max(3, s.lengthM || 12) };
    const finishSec = Math.max(5, (s.lengthM || 10) / 0.4);
    return { finishSec, splitsSec: Array.from({ length: s.splits }, (_, i) => (finishSec * (i + 1)) / (s.splits + 1)) };
  }

  const POLICY: SF.RallySimPolicy = {
    callSec: 8,
    lineSec: 20,
    armSec: 3,
    acceptSec: 3,
    jumpSec: 6,
    breakdownSec: 4,
    beamMiss: 'type',
    missSec: 4,
    slots: 'plan'
  };

  type Item = { atUs: number; n: number; run: () => void };

  function create(opts: {
    event: Partial<SF.RallyEvent>;
    rulebook?: unknown;
    cars?: readonly (Partial<SF.RallySimCar> & { entryId: string })[];
    /** default: one real-looking board for every stage */
    boards?: (Partial<SF.RallySimNoise> & { id: string; stages: number[]; lights?: boolean })[];
    seed: number;
    policy?: Partial<SF.RallySimPolicy>;
    /** reference times per stage number */
    references?: Record<number, SF.RallySimReference>;
    /** the exact run of a car (the nth try on this stage), or null for a car that drives by itself */
    plan?: (entryId: string, stage: number, attempt: number) => SF.RallySimPlan | null | undefined;
    script?: readonly SF.RallySimScript[];
    /** the wall clock at the start (default: 2 minutes before the first slot) */
    startWall?: number;
    /** minutes a group is late for a slot: { 'D@4': 4 } */
    groupLate?: Record<string, number>;
  }) {
    const policy = { ...POLICY, ...opts.policy },
      startWall = opts.startWall ?? (opts.event.startWall ? opts.event.startWall - 120000 : 0),
      event = { ...opts.event, simulated: true, startWall: opts.event.startWall ?? startWall + 120000 },
      hall = H.create({ event, rulebook: opts.rulebook, nowUs: 0, wall: startWall });
    const field = new Map((opts.cars || cars(event.entries || [], opts.seed)).map(c => [c.entryId, { ...CAR, ...c }]));
    const stages = hall.event().stages.map(s => hall.cfgOf(s.stage).stage);
    const boards = (opts.boards || [{ id: 'A', stages: stages.map(s => s.stage) }]).map(b => B.create({ ...b, seed: opts.seed }));
    const boardOf = (stage: number) => boards.find(b => b.stages.includes(stage)) || boards[0];
    const queue: Item[] = [],
      notices: (SF.RallyNotice & { atUs: number })[] = [],
      errors: { stage: number; command: string; error: string }[] = [],
      commands: SF.RallyDeskCommand[] = [];
    let now = 0,
      n = 0;
    const seen = new Map<number, string>(), // the desk as it was last looked at
      gen = new Map<number, number>(), // what was planned for a stage before its desk changed is off
      busy = new Map<number, string>(); // the car the operator of a stage is about to call
    const driven = new Set<string>(); // the attempts whose car is on its way
    const draw = (kind: string, stage: number, subject: string) => Rng.draw(opts.seed, 'sim|' + kind, stage, subject);
    const between = ([a, b]: [number, number], u: number) => a + u * (b - a);
    // a normally distributed number (σ = 1) from one key
    const bell = (kind: string, stage: number, subject: string) =>
      Math.sqrt(-2 * Math.log(1 - draw(kind + 'A', stage, subject))) * Math.cos(2 * Math.PI * draw(kind + 'B', stage, subject));
    const wallAt = (t: number) => startWall + t / 1000,
      usAt = (wall: number) => Math.round((wall - startWall) * 1000);
    const ctx = (by = 'Sim'): SF.RallyCtx => ({ nowUs: now, wall: Math.round(wallAt(now)), by });

    // ---- what happens when ----
    function at(atUs: number, run: () => void) {
      const item = { atUs: Math.max(atUs, now), n: n++, run };
      let i = queue.length;
      while (i > 0 && (queue[i - 1].atUs > item.atUs || (queue[i - 1].atUs === item.atUs && queue[i - 1].n > item.n))) i--;
      queue.splice(i, 0, item);
    }
    // for a stage: dropped when its desk has changed in the meantime
    function later(stage: number, atUs: number, run: () => void) {
      const g = gen.get(stage) || 0;
      at(atUs, () => (gen.get(stage) || 0) === g && run());
    }
    function reply(r: SF.RallySimReply, board: ReturnType<typeof B.create>) {
      for (const s of r.signals) at(s.atUs, () => take(s.crossing ? hall.crossing(s.crossing) : hall.status(s.status!)));
      for (const a of r.alarms) at(a.atUs, () => reply(board.alarm(a), board));
    }
    // what the hall answered: commands to the boards, and a look at every desk that changed
    function take(o: SF.RallyDeskOutput) {
      for (const c of o.out) {
        commands.push(c);
        const b = boardOf(c.stage);
        if (b) reply(b.command(c, now), b);
      }
      for (const x of o.notices) notices.push({ ...x, atUs: now });
      look();
    }
    function command(stage: number, name: SF.RallyCommandName, args: SF.RallyCommandArgs = {}, by = 'Sim') {
      const r = hall.command(stage, name, args, ctx(by));
      if (r.error) errors.push({ stage, command: name, error: r.error });
      take(r);
      return !r.error;
    }

    // ---- the operators ----
    const deskOf = (stage: number) => hall.desk(stage)!.data;
    const runOf = (stage: number) => hall.runs().find(r => r.entryId === deskOf(stage).entryId && r.stage === stage);
    // the how-manieth try of this car on this stage (practice is no try)
    const tries = (stage: number) => (runOf(stage)?.attempts || []).filter(a => a.kind === 'timed' && a.end !== 'aborted').length;
    // a new state of a desk is what the operator and the car react to
    function look() {
      for (const s of stages) {
        const d = deskOf(s.stage),
          key = `${d.state}|${d.entryId}|${d.attempt}|${d.held}`;
        if (seen.get(s.stage) === key) continue;
        seen.set(s.stage, key);
        gen.set(s.stage, (gen.get(s.stage) || 0) + 1);
        busy.delete(s.stage);
        react(s, d);
      }
      for (const s of stages) if (deskOf(s.stage).state === 'Idle' && !busy.has(s.stage)) callNext(s);
    }
    const planOf = (stage: number, id: string, attempt: number) => opts.plan?.(id, stage, attempt) || null;
    const notBefore = (wall: number | undefined, t: number) => (wall === undefined ? t : Math.max(t, usAt(wall)));

    // the next car of the group that is here, once its slot has started
    function callNext(s: SF.RallyStage) {
      const cfg = hall.cfg(),
        e = hall.event(),
        t = hall.turn(s.stage),
        taken = [...stages.map(x => deskOf(x.stage)).filter(d => d.state !== 'Void').map(d => d.entryId), ...busy.values()], // prettier-ignore
        used = e.entries.filter(x => taken.includes(x.entryId));
      let group = t.group;
      if (cfg.groups.mode === 'free') group = freeGroup(s.stage, group);
      if (!group) return;
      const list = group === t.group ? hall.order(s.stage) : Rot.orderOf(e, group, s.stage, e.slot || 1, cfg);
      const done = new Set(hall.results().filter(r => r.stage === s.stage && Rot.hasResult(r)).map(r => r.entryId)); // prettier-ignore
      const out = Rot.excluded(hall.results()),
        left = list.filter(id => !done.has(id) && !out.has(id) && e.entries.find(x => x.entryId === id)?.checkIn === 'in');
      // (nobody can drive two cars at once: only without a rotation can a driver or a car be on another stage)
      const id = left.find(x => {
        const y = e.entries.find(z => z.entryId === x)!;
        return !used.some(u => u.driverId === y.driverId || u.carId === y.carId);
      });
      if (!id) return;
      let from = now + us(policy.callSec);
      if (e.rotation && ['golf', 'fixed'].includes(cfg.groups.mode)) {
        const start = Rot.slotTimes(e, t.slot, cfg).startWall + (opts.groupLate?.[`${group}@${t.slot}`] || 0) * 60000;
        from = Math.max(from, usAt(start));
      }
      from = notBefore(planOf(s.stage, id, 1)?.at?.call, from);
      busy.set(s.stage, id);
      later(s.stage, from, () => {
        busy.delete(s.stage);
        // (it may not be possible any more: look again)
        if (!command(s.stage, 'call', { entryId: id })) later(s.stage, now + us(30), look);
      });
    }
    // free running: the group that is on this stage, or one that is nowhere and still has to run it
    function freeGroup(stage: number, here: string | null): string | null {
      const e = hall.event(),
        out = Rot.excluded(hall.results()),
        done = (g: string, st: number) =>
          e.entries.filter(x => x.groupId === g && x.checkIn === 'in' && !out.has(x.entryId)).every(x => hall.results().some(r => r.entryId === x.entryId && r.stage === st && Rot.hasResult(r))); // prettier-ignore
      if (here && !done(here, stage)) return here;
      const elsewhere = stages.filter(s => s.stage !== stage).map(s => hall.turn(s.stage).group).filter((g, i, a) => g && a.indexOf(g) === i && stages.some(s => s.stage !== stage && hall.turn(s.stage).group === g && !done(g, s.stage))); // prettier-ignore
      return e.groups.map(g => g.id).find(g => !elsewhere.includes(g) && !done(g, stage)) ?? null;
    }

    function react(s: SF.RallyStage, d: SF.RallyDeskData) {
      const stage = s.stage,
        id = d.entryId,
        cfg = hall.cfgOf(stage);
      if (!id) return;
      const car = field.get(id) || { ...CAR, entryId: id },
        a = runOf(stage)?.attempts.find(x => x.n === d.attempt),
        nth = tries(stage) + (a?.kind === 'timed' ? 0 : 1),
        plan = planOf(stage, id, nth),
        soon = (sec: number, wall: number | undefined, run: () => void) => later(stage, notBefore(wall, now + us(sec)), run);
      switch (d.state) {
        case 'CarCalled': {
          const practise = cfg.run.practice.mode !== 'none' && (plan ? !!plan.practice : car.practice);
          soon(plan ? 0 : policy.lineSec, plan?.at?.line, () => command(stage, practise ? 'practice' : 'arm'));
          break;
        }
        case 'Practice':
          drivePractice(s, car, plan);
          break;
        case 'Ready':
          if (cfg.run.startType === 'flying') {
            const first = notBefore(plan?.at?.start, now + us(plan ? 1 : 4));
            drive(s, car, first, nth, plan);
          } else soon(plan ? 0 : policy.armSec, plan?.at?.start, () => command(stage, 'start'));
          break;
        case 'Countdown': {
          const early = plan ? plan.jumpSec : draw('jump', stage, `${id}|${nth}`) < car.jump ? 0.05 + draw('jumpBy', stage, `${id}|${nth}`) * 0.4 : undefined; // prettier-ignore
          if (early === undefined) break;
          const role = s.startFinish ? 'start' : 'lap',
            green = now + (L.greenUs(a!.schedule!) - us(early));
          later(stage, green, () => beam(stage, { role, ...(s.type === 'crossover' ? { lane: s.crossoverStartLane } : {}) }, now, `${id}|${nth}|jump`)); // prettier-ignore
          break;
        }
        case 'JumpStart':
          soon(policy.jumpSec, undefined, () => command(stage, 'restartJump'));
          break;
        case 'Running':
          if (d.held) soon(5, undefined, () => command(stage, 'continueRun'));
          else if (driven.has(`${id}|${stage}|${d.attempt}`)) watch(s, car, a!.timing?.startUs ?? now, nth, plan);
          else if (cfg.run.startType !== 'flying') drive(s, car, a?.greenUs ?? a?.powerUs ?? a?.manualUs ?? now, nth, plan, !!a?.jump);
          else watch(s, car, a!.timing!.startUs!, nth, plan);
          break;
        case 'Finished':
        case 'MaxTime':
        case 'DNF':
          if (plan?.hold) break;
          soon(plan ? 1 : policy.acceptSec, undefined, () => command(stage, 'accept'));
          break;
        case 'Void':
          soon(policy.callSec, plan?.at?.call, () => command(stage, 'call', { entryId: id }));
      }
    }

    // ---- the cars ----
    function beam(stage: number, b: { role: SF.RallyRole; lane?: SF.RallyLane }, tUs: number, key: string): boolean {
      const board = boardOf(stage),
        r = board.beam({ stage, ...b, tUs }, key);
      reply(r, board);
      return !r.missed;
    }
    // the way of a car round a stage: every beam it goes through, seconds from the start
    function way(s: SF.RallyStage, car: SF.RallySimCar, laps: number, subject: string): SF.RallySimBeam[] {
      const ref = opts.references?.[s.stage] || reference(s),
        out: SF.RallySimBeam[] = [];
      let sec = 0;
      const part = (base: number, key: string) => {
        const slow = draw('deslot', s.stage, `${subject}|${key}`) < car.deslot.chancePerLap ? between(car.deslot.lossSec, draw('loss', s.stage, `${subject}|${key}`)) : 0; // prettier-ignore
        return base * car.pace * Math.max(0.9, 1 + (car.consistency / 100) * bell('lap', s.stage, `${subject}|${key}`)) + slow;
      };
      if (s.startFinish) {
        const marks = [...(ref.splitsSec || []), ref.finishSec ?? 20];
        marks.forEach((m, i) => {
          sec += part(m - (marks[i - 1] || 0), 'p' + i);
          out.push({ role: i === marks.length - 1 ? 'finish' : (('split' + (i + 1)) as SF.RallyRole), sec });
        });
        return out;
      }
      const cross = s.type === 'crossover' && s.crossoverMode === 'double',
        halves = cross ? laps * 2 : laps;
      let lane = s.crossoverStartLane;
      for (let i = 0; i < halves; i++) {
        const t = part(ref.lapSec ?? 12, 'l' + i);
        for (let k = 1; k <= s.splits; k++) out.push({ role: ('split' + k) as SF.RallyRole, sec: sec + (t * k) / (s.splits + 1) });
        sec += t;
        if (cross) lane = other(lane);
        out.push({ role: 'lap', sec, ...(cross ? { lane } : {}) });
      }
      return out;
    }
    const startBeam = (s: SF.RallyStage): SF.RallySimBeam => ({
      role: s.startFinish ? 'start' : 'lap',
      sec: 0,
      ...(s.type === 'crossover' && s.crossoverMode === 'double' ? { lane: s.crossoverStartLane } : {})
    });
    // a timed run from its start: the departure, every beam, and what the operator does when it does not end by itself
    function drive(s: SF.RallyStage, car: SF.RallySimCar, zero: number, nth: number, plan: SF.RallySimPlan | null, left = false) {
      const stage = s.stage,
        flying = hall.cfgOf(stage).run.startType === 'flying',
        subject = `${car.entryId}|${nth}`,
        behind = s.startFinish || hall.cfgOf(stage).run.standingLine === 'behind';
      const beams = (plan ? plan.beams : way(s, car, s.laps, subject)).slice(),
        stops = stopOf(s, car, beams, nth, plan);
      if (flying) beams.unshift(startBeam(s));
      else if (behind && !left) beams.unshift({ ...startBeam(s), sec: plan ? (plan.departSec ?? 0.2) : between(car.reaction, draw('react', stage, subject)) }); // prettier-ignore
      // (the car drives on whatever the desk does; without power it stands still)
      const id = car.entryId;
      driven.add(`${id}|${stage}|${deskOf(stage).attempt}`);
      beams.forEach((b, i) => {
        if (stops !== null && b.sec > stops) return;
        at(zero + us(b.sec), () => {
          const d = deskOf(stage);
          if (d.entryId !== id || (!boardOf(stage).power(stage) && !plan)) return;
          beam(stage, { role: b.role, ...(b.lane ? { lane: b.lane } : {}) }, now, `${subject}|b${i}`);
        });
      });
      if (!flying) watch(s, car, zero, nth, plan);
    }
    // where a car breaks down on its run (seconds), or null
    function stopOf(
      s: SF.RallyStage,
      car: SF.RallySimCar,
      beams: readonly SF.RallySimBeam[],
      nth: number,
      plan: SF.RallySimPlan | null
    ): number | null {
      if (plan) return plan.breakdownSec ?? null;
      const key = `${car.entryId}|${nth}`;
      return draw('breakdown', s.stage, key) < car.breakdown ? draw('breakAt', s.stage, key) * (beams[beams.length - 1]?.sec || 0) : null;
    }
    // the operator watches a run: the breakdown button, a stopwatch for a finish the beam did not see
    function watch(s: SF.RallyStage, car: SF.RallySimCar, zero: number, nth: number, plan: SF.RallySimPlan | null) {
      const stage = s.stage,
        beams = plan ? plan.beams : way(s, car, s.laps, `${car.entryId}|${nth}`),
        stops = stopOf(s, car, beams, nth, plan),
        end = beams[beams.length - 1]?.sec || 0;
      if (stops !== null)
        return later(stage, zero + us(stops + policy.breakdownSec), () => command(stage, 'breakdown', { reason: 'the car stopped' }));
      if (plan?.type) {
        const t = plan.type;
        return later(stage, notBefore(t.wall, zero + us(t.sec + policy.missSec)), () => command(stage, 'typeTime', { us: us(t.sec), from: t.from || 'stopwatch', reason: t.reason }, t.by || 'Director')); // prettier-ignore
      }
      if (plan) return;
      later(stage, zero + us(end + policy.missSec), () => {
        if (policy.beamMiss === 'type') return void command(stage, 'typeTime', { us: Math.round(us(end) / 10000) * 10000, from: 'stopwatch', reason: 'a beam missed the car' }); // prettier-ignore
        // (a re-run: the clock is stopped first)
        if (command(stage, 'stop')) command(stage, 'rerun', { reason: 'a beam missed the car' });
      });
    }
    function drivePractice(s: SF.RallyStage, car: SF.RallySimCar, plan: SF.RallySimPlan | null) {
      const stage = s.stage,
        p = hall.cfgOf(stage).run.practice,
        subject = `${car.entryId}|practice`;
      let t = plan?.at?.practice !== undefined ? Math.max(now, usAt(plan.at.practice)) : now + us(2);
      let end = t;
      const send = (b: SF.RallySimBeam, key: string) => ((end = t + us(b.sec)), later(stage, t + us(b.sec), () => beam(stage, { role: b.role, ...(b.lane ? { lane: b.lane } : {}) }, now, `${subject}|${key}`))); // prettier-ignore
      // (one more than asked: a beam may miss the car)
      const laps = p.mode === 'laps' ? p.laps + 1 : Math.ceil(p.timeSec / 5);
      if (s.startFinish) {
        for (let i = 0; i < laps; i++) {
          const w = way(s, car, 1, `${subject}|${i}`);
          send(startBeam(s), `s${i}`);
          w.forEach((b, k) => send(b, `${i}.${k}`));
          t += us(w[w.length - 1].sec + 8);
        }
      } else {
        send(startBeam(s), 's');
        way(s, car, laps, subject).forEach((b, k) => send(b, 'l' + k));
      }
      // (beams that missed the car: the operator has seen enough practice)
      if (p.mode === 'laps') later(stage, end + us(policy.missSec), () => command(stage, 'endPractice'));
    }

    // ---- the evening ----
    // the slots start by the plan (or as soon as every stage is free)
    function plans() {
      const e = hall.event(),
        rot = e.rotation;
      if (!rot || !['golf', 'fixed'].includes(hall.cfg().groups.mode)) return;
      for (let k = 2; k <= rot.slots; k++) {
        const go = () => {
          const x = hall.event();
          if (x.slot === k - 1) take(hall.nextSlot(ctx('Director')));
          else if (x.slot < k - 1) at(now + us(10), go);
        };
        at(usAt(Rot.slotTimes(e, k, hall.cfg()).startWall), go);
      }
    }
    for (const x of opts.script || [])
      at(usAt(x.wall), () => {
        const r = x.do(hall, ctx(x.by || 'Director'));
        if (r?.error) errors.push({ stage: 0, command: x.name || 'script', error: r.error });
        if (r) take(r);
        else look();
      });
    if (policy.slots === 'plan') plans();
    at(0, look);

    // plays until toUs: everything that is due, in the order of time
    function step(toUs: number) {
      for (;;) {
        const q = queue[0]?.atUs ?? Infinity,
          t = hall.nextDue() ?? Infinity,
          next = Math.min(q, t);
        if (next > toUs || next === Infinity) break;
        now = Math.max(now, next);
        if (t < q) take(hall.tick(now));
        else queue.shift()!.run();
      }
      now = Math.max(now, toUs);
      take(hall.tick(now));
    }
    const stepTo = (wall: number) => step(usAt(wall));
    // the whole event: until every run has a result and every desk is empty (or `maxHours` have gone by)
    function runEvent(maxHours = 24) {
      const end = now + us(maxHours * 3600),
        quiet = () => stages.every(s => ['Idle', 'Closed'].includes(deskOf(s.stage).state)),
        done = () => ['provisional', 'final'].includes(hall.event().state) && quiet();
      while (now < end && !done()) {
        const next = Math.min(queue[0]?.atUs ?? Infinity, hall.nextDue() ?? Infinity);
        if (next === Infinity) break;
        step(next);
      }
      return { done: done(), event: hall.event(), runs: hall.runs(), results: hall.results(), audit: hall.audit(), errors, notices };
    }

    return {
      hall,
      boards,
      step,
      stepTo,
      runEvent,
      now: () => now,
      wall: () => wallAt(now),
      notices,
      errors,
      commands
    };
  }

  // what may go into the records, the history and a championship: never anything the simulator made
  const mayCount = (event: Pick<SF.RallyEvent, 'simulated'> | null | undefined, results: readonly SF.RallyResult[] = []) =>
    !Ev.imaginary(event || {}, results);
  const realRuns = <T extends { sim?: boolean }>(runs: readonly T[]): T[] => runs.filter(r => !r.sim);
  // a run by the clock of a real one: its crossings for a measured time, with the laps or splits that are known
  function beamsFor(stage: SF.RallyStage, sec: number, known: readonly number[] = []): SF.RallySimBeam[] {
    const s = S.clean(stage as Partial<SF.RallyStage>),
      cross = s.type === 'crossover' && s.crossoverMode === 'double',
      parts = s.startFinish ? s.splits + 1 : cross ? s.laps * 2 : s.laps;
    let lane = s.crossoverStartLane;
    return Array.from({ length: parts }, (_, i) => {
      const last = i === parts - 1,
        at = last ? sec : (known[i] ?? Math.round((sec * (i + 1) * 100) / parts) / 100);
      if (cross) lane = other(lane);
      return {
        role: s.startFinish ? (last ? 'finish' : (('split' + (i + 1)) as SF.RallyRole)) : 'lap',
        sec: at,
        ...(cross ? { lane } : {})
      };
    });
  }

  const api = { CAR, POLICY, cars, reference, beamsFor, create, mayCount, realRuns };
  root.RallySim = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallySim: typeof RallySimLib;
