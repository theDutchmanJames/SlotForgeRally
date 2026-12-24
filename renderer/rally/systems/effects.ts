// The rally game systems together (ENGINE-SPEC §9): walks every car through its stages in the order its group runs them, with service in between, and
// gives per run the effects (a time in µs, counted or only shown), the penalties and what they do to the result. Pure and complete: everything is worked
// out from the measured times, the crossings, the notes, the service cards, the seed and the settings, so other settings give another answer and the old
// settings give the old one again. Nothing here gives a command: the systems never touch the power of the track (G3).
// Choices where the spec is silent:
// - Only a run with a time (ok) gets effects on it. A max time or DNF the car drove (not a missed stage) still wears the tyres, uses fuel and keeps the
//   damage of its notes.
// - Heavy damage (level 3): the car does not finish the stage it happened on; with rally2 the rest of the loop is max time too. The effects of such a run
//   stay listed but do not count.
// - The weather a car meets is that of its group's slot.
// - A system that is only shown never changes an official time, also not through another system (G1): what counts is worked out as if every Show only
//   system were off (no weather for the tyres, no service in between …). What it would have made of an On the clock effect is listed beside it, not counted.
// - The first set of tyres is one of the sets of the event. Without a start card it is the best compound for the first loop, dry, and the fuel is the
//   advisor's. Without service the whole event is one loop.
const RallyEffectsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rng: typeof RallyRng = node ? require!('../rng.js') : root.RallyRng;
  const Event: typeof RallyEvent = node ? require!('../event.js') : root.RallyEvent;
  const Weather: typeof RallyWeather = node ? require!('./weather.js') : root.RallyWeather;
  const Fuel: typeof RallyFuel = node ? require!('./fuel.js') : root.RallyFuel;
  const Tyres: typeof RallyTyres = node ? require!('./tyres.js') : root.RallyTyres;
  const Damage: typeof RallyDamage = node ? require!('./damage.js') : root.RallyDamage;
  const Service: typeof RallyService = node ? require!('./service.js') : root.RallyService;
  type Ev = SF.RallyEvent;
  type Cfg = SF.RallyCfg;
  type Result = SF.RallyResult;
  type Car = SF.RallyCarState;
  const SYSTEMS = ['service', 'fuel', 'tyres', 'damage', 'weather'] as const;
  type System = (typeof SYSTEMS)[number];
  const US = 1000000;

  const isOn = (cfg: Cfg) => SYSTEMS.some(s => cfg.game[s].mode !== 'off');
  const copy = (c: Car): Car => ({ ...c, tyres: { ...c.tyres }, damage: { ...c.damage } });

  // the results as they were before the game systems: their effects, penalties and changed statuses taken off
  const GAME = new Set(['game:service', 'game:fuel']);
  function strip(results: readonly Result[]): Result[] {
    return results
      .filter(r => !r.made)
      .map(r => {
        if (!r.before && !r.effects?.length && !r.penalties?.some(p => GAME.has(p.source || ''))) return r;
        const { before, reason, ...rest } = r,
          was = before ? { ...before } : { status: r.status, measuredUs: r.measuredUs, ...(reason ? { reason } : {}) };
        return { ...rest, ...was, effects: [], penalties: (r.penalties || []).filter(p => !GAME.has(p.source || '')) };
      });
  }

  // the stages of a car in the order it drives them, with the slot of each (without a rotation: the order of the event)
  function planOf(event: Ev, entry: SF.RallyEntry): { stage: number; slot: number }[] {
    const rot = event.rotation;
    if (rot && entry.groupId && rot.groups.includes(entry.groupId))
      return rot.cells.flatMap((c, i) => {
        const stage = c[entry.groupId!];
        return stage ? [{ stage, slot: i + 1 }] : [];
      });
    return event.stages.map((s, i) => ({ stage: s.stage, slot: i + 1 }));
  }

  // One walk of every car through the event, each system that is on feeding the others.
  function walk(event: Ev, results: readonly Result[], cfg: Cfg, opts: { draw?: SF.RallyDraw }): SF.RallyGameState {
    const out: SF.RallyGameState = { runs: {}, cars: {} };
    if (!isOn(cfg)) return out;
    const g = cfg.game,
      draw = opts.draw || Rng.draw,
      byRun = new Map(strip(results).map(r => [r.entryId + '@' + r.stage, r])),
      stageOf = new Map(event.stages.map(s => [s.stage, s]));
    const mode = (s: System) => g[s].mode,
      on = (s: System) => mode(s) !== 'off',
      clock = (s: System) => mode(s) === 'clock';

    for (const entry of event.entries) {
      const plan = planOf(event, entry),
        slotOf = new Map(plan.map(p => [p.stage, p.slot])),
        weatherOf = (stage: number) => Weather.at(event, stage, slotOf.get(stage) ?? 1, cfg, draw);
      const loops = Service.loopsOf(
          plan.map(p => p.stage),
          on('service') ? g.service.loops : 1
        ),
        stagesOf = (loop: number) => (loops[loop] || []).map(s => stageOf.get(s)!);
      const first = event.service[Service.cardKey(entry.entryId, 0)];
      let car: Car = {
        tyres: {
          compound: first && first.tyres !== 'keep' ? first.tyres : Tyres.best(stagesOf(0), () => ({ state: 'dry', fog: false }), cfg),
          wear: first?.wear ?? 0
        },
        setsUsed: 1,
        spare: first?.spare ?? g.tyres.spare.carry,
        fuelL: first && first.fuelL > 0 ? first.fuelL : Fuel.advisor(stagesOf(0), entry.classId, cfg),
        damage: Damage.none(),
        out: null
      };
      const stops: SF.RallyServiceStop[] = [];
      let now = copy(car),
        waiting: SF.RallyServiceStop | null = null; // (a late car's penalty waits for its next run)

      loops.forEach((loop, l) => {
        if (l) {
          const next = stagesOf(l),
            own = event.service[Service.cardKey(entry.entryId, l)];
          let card = own || Service.autoCard(car, next, entry.classId, cfg);
          // (a system that is off has nothing to do at service)
          card = {
            ...card,
            tyres: on('tyres') ? card.tyres : 'keep',
            fuelL: on('fuel') ? card.fuelL : 0,
            repair: on('damage') ? card.repair : []
          };
          const stop = Service.stop(copy(car), card, cfg, { afterLoop: l, stages: loop });
          stops.push(stop);
          car = copy(stop.after);
          waiting = stop.penaltySec ? stop : null;
        }
        for (const st of loop) {
          const stage = stageOf.get(st)!,
            runId = `${entry.entryId}@${st}`,
            r = byRun.get(runId),
            weather = weatherOf(st),
            before = copy(car);
          const x: SF.RallyRunEffects = {
            effects: [],
            penalties: [],
            warnings: [],
            weather: on('weather') ? weather : null,
            before,
            after: before
          };
          // out after heavy damage: the stages it does not drive
          if (car.out) {
            // (an exclusion or a withdrawal is the word of the Director: no game system takes it away)
            if (r?.status !== 'EXC' && r?.status !== 'WD')
              x.status = car.out === 'event' ? { status: 'DNS', reason: 'heavyDamage' } : { status: 'MT', reason: 'heavyDamage' };
            out.runs[runId] = x;
            continue;
          }
          const drove = !!r && (r.status === 'ok' || ((r.status === 'MT' || r.status === 'DNF') && r.reason !== 'missed'));
          if (!r || !drove) continue;
          const measured = r.status === 'ok' ? r.measuredUs : null,
            end = r.measuredUs ?? Event.maxTimeUs(event, cfg, st);
          const subject = Rng.subjectOf(entry, g.luck.equalDraw),
            u = (kind: string, extra?: number) => draw(event.seed, kind, st, extra === undefined ? subject : subject + '|' + extra);
          const add = (system: System, list: Omit<SF.RallyEffect, 'system' | 'counted'>[]) =>
            list.forEach(e => x.effects.push({ system, ...e, counted: clock(system) }));

          if (waiting) {
            const w: SF.RallyServiceStop = waiting;
            x.penalties.push({
              id: `service-${entry.entryId}-${w.afterLoop}`,
              label: `Late from service (${w.lateMin} min)`,
              us: Math.round(w.penaltySec * US),
              source: 'game:service',
              counted: clock('service')
            });
            waiting = null;
          }
          // the whole stage: damage carried, fuel, tyres; then what happened on the way (all of it % of the measured time, so the order adds up the same)
          if (on('damage')) {
            const hits = Damage.hitsOf({
              stage,
              classId: entry.classId,
              km: Fuel.km(stage),
              measuredUs: end,
              notes: r.notes || [],
              laps: r.laps || [],
              orders: event.damage.filter(o => o.entryId === entry.entryId && o.stage === st),
              draw: g.luck.random ? u : null,
              cfg
            });
            const d = Damage.drive(car.damage, hits, measured, cfg);
            add('damage', d.effects);
            car.damage = d.levels;
            if (d.heavy.length) {
              if (clock('damage')) {
                car.out = g.damage.heavy === 'retire' ? 'event' : 'loop';
                const dnf = car.out === 'event' && Event.stageCfg(event, cfg, st).run.breakdown === 'dnf';
                x.status = { status: dnf ? 'DNF' : 'MT', reason: 'heavyDamage' };
              } else x.warnings.push('heavyDamage');
            }
          }
          if (on('fuel')) {
            const cost = measured === null ? 0 : Fuel.weightUs(car.fuelL, measured, cfg),
              f = Fuel.drive(car.fuelL, stage, entry.classId, cfg);
            if (cost > 0)
              add('fuel', [
                { kind: 'fuelWeight', label: 'Fuel weight', us: cost, detail: { fuelL: car.fuelL, pct: Fuel.weightPct(car.fuelL, cfg) } }
              ]);
            if (f.dry) {
              x.warnings.push('dry');
              const penalty = g.fuel.dry === 'penalty';
              if (penalty)
                x.penalties.push({
                  id: `fuel-${runId}`,
                  label: 'Ran out of fuel',
                  us: Math.round(g.fuel.dryPenaltySec * US),
                  source: 'game:fuel',
                  counted: clock('fuel')
                });
              else if (clock('fuel') && !x.status) x.status = { status: g.fuel.dry === 'dnf' ? 'DNF' : 'MT', reason: 'fuel' };
            }
            car.fuelL = f.leftL;
          }
          if (on('tyres')) {
            const t = Tyres.drive({
              set: car.tyres,
              spare: car.spare,
              stage,
              weather,
              measuredUs: measured,
              offs: (r.notes || []).filter(n => n.kind === 'offTrack' || n.kind === 'deslot').length,
              u: g.luck.random ? { puncture: u('puncture'), pos: u('puncturePos') } : null,
              cfg
            });
            for (const e of t.effects) if (e.kind === 'puncture') Object.assign(e.detail, placeOf(stage, r, e.detail.pointUs as number));
            add('tyres', t.effects);
            car.tyres = { ...car.tyres, wear: t.wear };
            car.spare = t.spare;
          }
          if (on('weather') && measured !== null) {
            const us = Weather.costUs(weather, measured, cfg);
            if (us)
              add('weather', [
                { kind: 'weather', label: Weather.text(weather), us, detail: { ...weather, pct: Weather.pctOf(weather, cfg) } }
              ]);
          }
          if (g.luck.random) for (const e of x.effects) e.detail.seed = event.seed;
          // (a run that was already max time or DNF keeps that)
          if (x.status && r.status !== 'ok') delete x.status;
          x.after = copy(car);
          out.runs[runId] = x;
          now = copy(car);
        }
      });
      out.cars[entry.entryId] = { loops, stops, now };
    }
    return out;
  }

  // Everything the game systems do in this event. opts.draw: other random numbers (tests). The state of the cars, the service stops and the weather are
  // those with every system that is on; the counted effects, the counted penalties and the changed results are those of the On the clock systems alone.
  function compute(event: Ev, results: readonly Result[], cfg: Cfg, opts: { draw?: SF.RallyDraw } = {}): SF.RallyGameState {
    const full = walk(event, results, cfg, opts),
      shown = SYSTEMS.filter(s => cfg.game[s].mode === 'show');
    if (!shown.length || !SYSTEMS.some(s => cfg.game[s].mode === 'clock')) return full;
    const game = { ...cfg.game };
    for (const s of shown) Object.assign(game, { [s]: { ...game[s], mode: 'off' } });
    const clock = walk(event, results, { ...cfg, game }, opts);
    for (const id of new Set([...Object.keys(full.runs), ...Object.keys(clock.runs)])) {
      const a = full.runs[id],
        c = clock.runs[id];
      if (!a || !c) continue; // (both walks list the same runs, but for the ones a car is out for)
      full.runs[id] = merge(a, c, shown);
    }
    for (const id of Object.keys(clock.runs)) if (!full.runs[id]) full.runs[id] = clock.runs[id];
    for (const id of Object.keys(full.runs)) if (!clock.runs[id]) delete full.runs[id].status;
    return full;
  }
  // one run: a = with every system that is on, c = with the On the clock systems alone
  function merge(a: SF.RallyRunEffects, c: SF.RallyRunEffects, shown: readonly System[]): SF.RallyRunEffects {
    const effects = [...c.effects, ...a.effects.filter(e => !e.counted)];
    // (a car that is out in one of the two has no effects to compare)
    if (!a.status && !c.status) {
      const key = (e: SF.RallyEffect) => e.system + '|' + e.kind,
        counted = a.effects.filter(e => e.counted),
        sum = (list: readonly SF.RallyEffect[], k: string) => list.filter(e => key(e) === k).reduce((n, e) => n + e.us, 0);
      for (const k of new Set([...counted, ...c.effects].map(key))) {
        const countedUs = sum(c.effects, k),
          us = sum(counted, k) - countedUs;
        if (!us) continue;
        const e = counted.find(x => key(x) === k) || c.effects.find(x => key(x) === k)!;
        effects.push({ ...e, us, counted: false, detail: { ...e.detail, showOnly: true, countedUs, because: [...shown] } });
      }
    }
    const { status: _, ...rest } = a,
      own = new Set(c.penalties.map(p => p.id));
    return {
      ...rest,
      effects,
      penalties: [...c.penalties, ...a.penalties.filter(p => !own.has(p.id)).map(p => ({ ...p, counted: false }))],
      ...(c.status ? { status: c.status } : {}),
      warnings: [...new Set([...a.warnings, ...c.warnings])]
    };
  }

  // where on the stage a moment of the run was: the lap, and on a crossover the lane it was driven on
  function placeOf(stage: SF.RallyEventStage, r: Result, us: number): { lap?: number; lane?: number } {
    const laps = r.laps || [],
      i = laps.findIndex(l => l.cumUs !== null && us < l.cumUs);
    if (i < 0) return {};
    if (stage.type !== 'crossover') return { lap: i + 1 };
    const lane = i % 2 === 0 ? 1 : 2;
    return { lap: Math.floor(i / 2) + 1, lane: stage.crossoverStartLane === 2 ? 3 - lane : lane };
  }

  // The results with the game systems in them. What was worked out before is taken off first, so it can be done again with other settings.
  // The stage times themselves come from RallyStandings.results.
  function apply(event: Ev, results: readonly Result[], cfg: Cfg, opts: { draw?: SF.RallyDraw } = {}): Result[] {
    const base = strip(results);
    if (!isOn(cfg)) return base;
    const game = compute(event, base, cfg, opts),
      seen = new Set<string>();
    const out = base.map((r): Result => {
      const key = r.entryId + '@' + r.stage,
        x = game.runs[key];
      seen.add(key);
      if (!x) return r;
      const s = x.status;
      return {
        ...r,
        effects: x.effects.map(e => (s ? { ...e, counted: false } : e)),
        penalties: [...(r.penalties || []), ...x.penalties],
        ...(s
          ? {
              before: { status: r.status, measuredUs: r.measuredUs, ...(r.reason ? { reason: r.reason } : {}) },
              status: s.status,
              reason: s.reason,
              measuredUs: s.status === 'MT' ? Event.maxTimeUs(event, cfg, r.stage) : null,
              stageUs: null,
              shownUs: null
            }
          : {})
      };
    });
    // (the stages a car is out for have a result without a run)
    for (const e of event.entries) {
      if (e.checkIn !== 'in') continue;
      for (const { stage } of event.stages) {
        const key = e.entryId + '@' + stage,
          s = game.runs[key]?.status;
        if (!s || seen.has(key)) continue;
        const us = s.status === 'MT' ? Event.maxTimeUs(event, cfg, stage) : null;
        out.push({
          runId: key,
          entryId: e.entryId,
          stage,
          status: s.status,
          measuredUs: us,
          effects: [],
          penalties: [],
          accepted: true,
          reason: s.reason,
          made: true
        });
      }
    }
    return out;
  }

  // The event worked out again with other settings (§9.9): the new results and the runs whose stage time or status changed.
  function recalculateEffects(event: Ev, results: readonly Result[], cfg: Cfg, opts: { draw?: SF.RallyDraw } = {}) {
    const St: typeof RallyStandings = node ? require!('../standings.js') : root.RallyStandings;
    const now = St.timed(apply(event, results, cfg, opts), cfg),
      was = new Map(results.map(r => [r.runId, r])),
      small = (r: Result | undefined) => (r ? { status: r.status, stageUs: r.stageUs ?? null, shownUs: r.shownUs ?? null } : null);
    const ids = [...new Set([...results, ...now].map(r => r.runId))],
      is = new Map(now.map(r => [r.runId, r]));
    const changes = ids
      .map(runId => ({ runId, before: small(was.get(runId)), after: small(is.get(runId)) }))
      .filter(c => JSON.stringify(c.before) !== JSON.stringify(c.after));
    return { results: now, changes };
  }

  // the loops and slots of a car for the screens, also before it has run
  const loopsFor = (event: Ev, entry: SF.RallyEntry, cfg: Cfg) => {
    const plan = planOf(event, entry);
    return Service.loopsOf(
      plan.map(p => p.stage),
      cfg.game.service.mode === 'off' ? 1 : cfg.game.service.loops
    );
  };

  const api = { SYSTEMS, isOn, strip, planOf, loopsFor, compute, apply, recalculateEffects };
  root.RallyEffects = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyEffects: typeof RallyEffectsLib;
