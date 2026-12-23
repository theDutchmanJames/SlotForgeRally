// The rally game systems as the screens see them (SlotForge Rally): where every car stands between its loops, the weather it will meet, what a service
// card would do, and the changes the desk makes (a card, the weather typed in). It only asks the engine (rally/systems): there is no sum of its own here.
// Pure: read from an event, its settings and its results.
const RallyGameLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Fx: typeof RallyEffectsLib = node ? require!('./rally/systems/effects.js') : root.RallyEffects;
  const Service: typeof RallyServiceLib = node ? require!('./rally/systems/service.js') : root.RallyService;
  const Fuel: typeof RallyFuelLib = node ? require!('./rally/systems/fuel.js') : root.RallyFuel;
  const Tyres: typeof RallyTyresLib = node ? require!('./rally/systems/tyres.js') : root.RallyTyres;
  const Damage: typeof RallyDamageLib = node ? require!('./rally/systems/damage.js') : root.RallyDamage;
  const Weather: typeof RallyWeatherLib = node ? require!('./rally/systems/weather.js') : root.RallyWeather;
  const Rot: typeof RallyRotationLib = node ? require!('./rally/rotation.js') : root.RallyRotation;
  type In = SF.RallyGameInput;
  type Card = SF.RallyServiceCard;
  type Cfg = SF.RallyCfg;
  type Stop = SF.RallyGameStop;
  type State = SF.RallyWeatherState;
  const PART: Record<SF.RallyPart, string> = {
    body: 'Body',
    suspension: 'Suspension',
    gearbox: 'Gearbox',
    engine: 'Engine',
    cooling: 'Cooling'
  };
  const SYSTEM: Record<SF.RallyGameSystem, string> = {
    service: 'Service',
    fuel: 'Fuel',
    tyres: 'Tyres',
    damage: 'Damage',
    weather: 'Weather'
  };
  const DRY: SF.RallyWeather = { state: 'dry', fog: false };

  const isOn = Fx.isOn;
  const modeOf = (cfg: Cfg, s: SF.RallyGameSystem) => cfg.game[s].mode;
  // 'On the clock' or 'Show only', and what a Show only system never does
  const modeWord = (m: SF.RallySystemMode) => (m === 'clock' ? 'on the clock' : m === 'show' ? 'show only' : 'off');

  // the whole game of an event; the same results give the same object
  const known = new WeakMap<object, { event: SF.RallyEvent; cfg: Cfg; game: SF.RallyGameState }>();
  function game(x: In): SF.RallyGameState {
    const had = known.get(x.results);
    if (had && had.event === x.event && had.cfg === x.cfg) return had.game;
    const now = Fx.compute(x.event, x.results, x.cfg);
    known.set(x.results, { event: x.event, cfg: x.cfg, game: now });
    return now;
  }
  const started = new WeakMap<SF.RallyEvent, { cfg: Cfg; game: SF.RallyGameState }>();
  // every car as it starts the rally
  function atStart(x: In): SF.RallyGameState {
    const had = started.get(x.event);
    if (had?.cfg === x.cfg) return had.game;
    const now = Fx.compute(x.event, [], x.cfg);
    started.set(x.event, { cfg: x.cfg, game: now });
    return now;
  }

  // the same from what Hall Control shows: a car is called from the moment it is on a desk, or has an attempt on the stage
  const ofScene = (sc: Pick<SF.HallScene, 'event' | 'cfg' | 'results' | 'view' | 'run'>): In => ({
    event: sc.event,
    cfg: sc.cfg,
    results: sc.results,
    called: (id, stage) =>
      sc.view.desks.some(d => d.stage === stage && d.entryId === id && d.state !== 'Idle') || !!sc.run(`${id}@${stage}`)?.attempts.length
  });

  // ---- the weather ----
  const slotNow = (event: SF.RallyEvent) => (event.state === 'provisional' || event.state === 'final' ? Infinity : event.slot || 0);
  // The weather of a stage in a slot as people may know it: what it is (or was) once the slot has begun, before that the forecast.
  function weatherAt(x: Pick<In, 'event' | 'cfg'>, stage: number, slot: number): SF.RallyGameWeather | null {
    if (x.cfg.game.weather.mode === 'off') return null;
    const later = slot > slotNow(x.event),
      w = later ? Weather.forecast(x.event, stage, slot, x.cfg) : Weather.at(x.event, stage, slot, x.cfg);
    return { ...w, forecast: later, text: Weather.text(w) };
  }
  const slotsOf = (event: SF.RallyEvent) => event.rotation?.slots || event.stages.length;
  // the states that can be typed in for a stage
  const statesOf = (surface: SF.RallySurface): State[] => [...(surface === 'snow' ? Weather.SNOW : Weather.RAIN), 'fog'];
  // The Director's weather: this slot and the ones after it.
  function setWeather(
    event: SF.RallyEvent,
    stage: number,
    slot: number,
    state: State,
    who: SF.RallyWho
  ): { event: SF.RallyEvent; audit: SF.RallyEventAudit } | { error: string } {
    if (event.state === 'final') return { error: 'The result is final. Unlock the event first.' };
    const s = event.stages.find(e => e.stage === stage),
      n = slotsOf(event);
    if (!s || !(slot >= 1 && slot <= n)) return { error: 'There is no such stage or slot.' };
    if (!statesOf(s.surface).includes(state)) return { error: `This weather does not go with ${s.surface}.` };
    const was = event.weather[stage],
      list = Array.from({ length: n }, (_, i): State => (Array.isArray(was) ? (was[i] ?? was[was.length - 1]) : was) || 'dry'),
      now = list.map((v, i) => (i + 1 >= slot ? state : v));
    return {
      event: { ...event, weather: { ...event.weather, [stage]: now } },
      audit: {
        ...who,
        action: 'weather',
        stage,
        before: { slot, weather: list[slot - 1] },
        after: { slot, weather: state },
        reason: ''
      } as SF.RallyEventAudit
    };
  }

  // ---- the stops ----
  function nextOf(x: In, entry: SF.RallyEntry, stages: readonly number[]): SF.RallyGameNext[] {
    const slot = new Map(Fx.planOf(x.event, entry).map(p => [p.stage, p.slot]));
    return stages.map(n => {
      const s = x.event.stages.find(e => e.stage === n)!,
        at = slot.get(n) ?? 1;
      return {
        stage: n,
        slot: at,
        weather: weatherAt(x, n, at),
        needL: x.cfg.game.fuel.mode === 'off' ? 0 : Fuel.need(s, entry.classId, x.cfg)
      };
    });
  }
  // (every car that is checked in, or that has a result already)
  const inIt = (x: In) => x.event.entries.filter(e => e.checkIn === 'in' || x.results.some(r => r.entryId === e.entryId));
  function stopsOf(x: In, entryId: string): Stop[] {
    const entry = x.event.entries.find(e => e.entryId === entryId);
    if (!entry || !isOn(x.cfg)) return [];
    const me = game(x).cars[entryId],
      done = new Set(x.results.filter(r => r.entryId === entryId && Rot.hasResult(r)).map(r => r.stage)),
      loops = Fx.loopsFor(x.event, entry, x.cfg),
      called = (l: number) => loops.slice(l).some(loop => loop.some(s => done.has(s) || !!x.called?.(entryId, s)));
    const own = (l: number) => x.event.service[Service.cardKey(entryId, l)] ?? null,
      start = atStart(x).cars[entryId]?.now;
    return loops.flatMap((stages, l): Stop[] => {
      const next = nextOf(x, entry, stages);
      if (!l)
        return start
          ? [{ entryId, loop: 0, next, own: own(0), state: called(0) ? 'closed' : 'open', stop: { afterLoop: 0, stages, card: own(0) || { tyres: start.tyres.compound, fuelL: start.fuelL, repair: [], spare: start.spare, auto: true }, minutes: 0, lateMin: 0, penaltySec: 0, before: start, after: start } }] // prettier-ignore
          : [];
      const stop = me?.stops[l - 1];
      if (!stop) return [];
      const state = called(l) ? 'closed' : stop.before.out === 'event' ? 'out' : loops[l - 1].every(s => done.has(s)) ? 'open' : 'waiting';
      return [{ entryId, loop: l, next, own: own(l), state, stop }];
    });
  }
  // The car goes to this stage and still carries minutes over its service time: they come on its next run, and are gone once a run has them.
  function lateFor(x: In, entryId: string, stage: number): { min: number; sec: number; counted: boolean } | null {
    if (modeOf(x.cfg, 'service') === 'off') return null;
    const has = new Set(Object.values(game(x).runs).flatMap(r => r.penalties.map(p => p.id))),
      stops = stopsOf(x, entryId),
      s = stops.filter((q, i) => q.loop && q.stop.lateMin && !has.has(`service-${entryId}-${q.loop}`) && stops.slice(i).some(n => n.next.some(m => m.stage === stage))).pop(); // prettier-ignore
    return s ? { min: s.stop.lateMin, sec: s.stop.penaltySec, counted: modeOf(x.cfg, 'service') === 'clock' } : null;
  }
  // The groups at service, in the order of the rally: with service on, a park after every loop but the last; loop 0 is what the cars start with.
  function parks(x: In): SF.RallyGamePark[] {
    const by = new Map<string, SF.RallyGamePark>();
    for (const e of inIt(x))
      for (const s of stopsOf(x, e.entryId)) {
        const group = x.event.rotation ? e.groupId : null,
          key = `${s.loop}|${group ?? ''}`,
          p = by.get(key) || { group, loop: s.loop, stops: [], open: 0, todo: 0 };
        p.stops.push(s);
        if (s.state === 'open') p.open++;
        if (s.state === 'open' && !s.own) p.todo++;
        by.set(key, p);
      }
    return [...by.values()].sort((a, b) => a.loop - b.loop || String(a.group).localeCompare(String(b.group)));
  }
  // the groups that stand in the service park now: a car of theirs is between two loops
  const inService = (x: In) => (modeOf(x.cfg, 'service') === 'off' ? [] : parks(x).filter(p => p.loop > 0 && p.open > 0));

  // ---- a card ----
  const EMPTY: Card = { tyres: 'keep', fuelL: 0, repair: [] };
  // the automatic service as it would be for this car (also when the rulebook gives a car nothing by itself)
  function autoFor(x: In, s: Stop): Card {
    const entry = x.event.entries.find(e => e.entryId === s.entryId)!,
      stages = s.next.map(n => x.event.stages.find(e => e.stage === n.stage)!),
      g = x.cfg.game;
    if (!s.loop) return startCard(x, s);
    return Service.autoCard(s.stop.before, stages, entry.classId, {
      ...x.cfg,
      game: { ...g, service: { ...g.service, nobodyChooses: g.service.nobodyChooses === 'inTime' ? 'inTime' : 'auto' } }
    });
  }
  function startCard(x: In, s: Stop): Card {
    const rest = { ...x.event.service };
    delete rest[Service.cardKey(s.entryId, 0)];
    const c = Fx.compute({ ...x.event, service: rest }, [], x.cfg).cars[s.entryId].now;
    return { tyres: c.tyres.compound, fuelL: c.fuelL, repair: [], spare: c.spare, auto: true };
  }
  /** the litres the rulebook advises for the stages of a stop, with the reserve */
  const adviceL = (x: In, s: Stop): number =>
    Fuel.advisor(s.next.map(n => x.event.stages.find(e => e.stage === n.stage)!), x.event.entries.find(e => e.entryId === s.entryId)!.classId, x.cfg); // prettier-ignore
  /** what a card would do: the minutes per kind of work, the stop as a whole, and what is worth knowing */
  function look(x: In, s: Stop, card: Card) {
    const cfg = x.cfg,
      damage = s.stop.before.damage,
      none = Damage.none(),
      stop = s.loop ? Service.stop(s.stop.before, card, cfg, { afterLoop: s.loop, stages: s.next.map(n => n.stage) }) : null,
      done = stop?.card || card;
    const min = {
      tyres: s.loop ? Service.minutes({ tyres: done.tyres, fuelL: 0, repair: [] }, none, cfg) : 0,
      fuel: s.loop ? Service.minutes({ tyres: 'keep', fuelL: done.fuelL, repair: [] }, none, cfg) : 0,
      repairs: s.loop ? Service.minutes({ ...done, tyres: 'keep', fuelL: 0 }, damage, cfg) : 0
    };
    const tank = done.fuelL > 0 ? done.fuelL : s.stop.before.fuelL,
      needL = s.next.reduce((a, n) => a + n.needL, 0);
    return {
      stop,
      min,
      minutes: stop?.minutes ?? 0,
      budget: cfg.game.service.budgetMin,
      lateMin: stop?.lateMin ?? 0,
      penaltySec: stop?.penaltySec ?? 0,
      refused: !!stop?.refused,
      tank,
      needL,
      dry: modeOf(cfg, 'fuel') !== 'off' && tank < needL,
      weightPct: Fuel.weightPct(tank, cfg),
      fixed: Service.repairs(done, damage),
      // (the automatic service within the service time says what it had to leave)
      left: s.loop && done.inTime ? Service.leftOut(s.stop.before, done, s.next.map(n => x.event.stages.find(e => e.stage === n.stage)!), x.event.entries.find(e => e.entryId === s.entryId)!.classId, cfg) : null, // prettier-ignore
      later: stop?.lateMin ? later(x, s, done) : null
    };
  }
  // over the budget: the one thing that makes the car on time when it waits, the quickest one to miss
  function later(x: In, s: Stop, card: Card): { what: 'tyres' | SF.RallyPart; pct: number } | null {
    const damage = s.stop.before.damage,
      at = (c: Card) => Service.late(Service.minutes(c, damage, x.cfg), x.cfg).lateMin;
    const parts = Service.repairs(card, damage)
      .filter(p => damage[p] < Damage.MAX)
      .map(p => ({ what: p, pct: damagePct({ [p]: damage[p] }, x.cfg), ok: !at({ ...card, repair: card.repair.filter(r => r !== p) }) }))
      .filter(p => p.ok)
      .sort((a, b) => a.pct - b.pct);
    if (parts.length) return { what: parts[0].what, pct: parts[0].pct };
    return card.tyres !== 'keep' && !at({ ...card, tyres: 'keep' })
      ? { what: 'tyres', pct: Tyres.wornPct(s.stop.before.tyres.wear, x.cfg) }
      : null;
  }
  // what damage costs on a whole stage, in % (asked of the engine with a stage of 100 seconds)
  const damagePct = (levels: Partial<SF.RallyDamageLevels>, cfg: Cfg) =>
    Damage.drive({ ...Damage.none(), ...levels }, [], 1e8, cfg).effects.reduce((a, e) => a + e.us, 0) / 1e6;
  // (weather that is only shown never changes tyres that are on the clock: those count as dry)
  const forTyres = (cfg: Cfg, w: SF.RallyWeather | null): SF.RallyWeather =>
    !w || (modeOf(cfg, 'weather') === 'show' && modeOf(cfg, 'tyres') === 'clock') ? DRY : w;
  // The compounds with what they cost on each of the next stages, in the weather as far as it is known.
  function compounds(x: In, s: Stop) {
    const list = Tyres.compounds(x.cfg).map(id => ({
      id,
      name: Tyres.nameOf(id, x.cfg),
      pct: s.next.map(n =>
        Tyres.conditionPct(id, x.event.stages.find(e => e.stage === n.stage)!.surface, forTyres(x.cfg, n.weather), x.cfg)
      )
    }));
    const least = s.next.map((_, i) => Math.min(...list.map(c => c.pct[i])));
    // (fits: the stages no other compound is faster on)
    return list.map(c => ({ ...c, fits: s.next.filter((_, i) => c.pct[i] === least[i]).map(n => n.stage) }));
  }
  // the best compound for one stage in this weather
  const bestTyre = (x: Pick<In, 'cfg' | 'event'>, stage: number, w: SF.RallyWeather) =>
    Tyres.nameOf(
      Tyres.best([x.event.stages.find(e => e.stage === stage)!], () => w, x.cfg),
      x.cfg
    );

  const nameOfTyre = (id: string, cfg: Cfg) => Tyres.nameOf(id, cfg);

  // where the damage of a part came from: the last thing that happened to it before this stop
  const SOURCE: Record<string, string> = {
    marshal: 'Marshal note',
    director: 'The Director',
    deslot: 'A slow lap',
    random: 'Random failure'
  };
  function causeOf(x: In, entryId: string, part: SF.RallyPart): { source: string; stage: number } | null {
    const runs = game(x).runs,
      plan = Fx.planOf(
        x.event,
        x.event.entries.find(e => e.entryId === entryId)!
      );
    for (const p of [...plan].reverse()) {
      const hit = runs[`${entryId}@${p.stage}`]?.effects.filter(e => e.system === 'damage' && e.detail.part === part).pop();
      // (what the Director gave as the reason says more than who gave it)
      const why =
        hit?.kind === 'director' ? x.event.damage.find(o => o.entryId === entryId && o.part === part && o.stage === p.stage)?.reason : '';
      if (hit) return { source: why || SOURCE[hit.kind] || hit.label, stage: p.stage };
    }
    const order = x.event.damage.filter(o => o.entryId === entryId && o.part === part).pop();
    return order ? { source: order.reason || SOURCE.director, stage: order.stage } : null;
  }

  // Keeps a card of the desk or of a phone (hall.change takes this). It is refused from the moment the car is called on a stage after the stop.
  function setCard(x: In, entryId: string, loop: number, card: Card, who: SF.RallyWho) {
    const s = stopsOf(x, entryId).find(v => v.loop === loop);
    if (!s) return { error: 'This car has no such service.' };
    if (s.state === 'out') return { error: 'This car is out of the rally.' };
    if (card.tyres !== 'keep' && !Tyres.compounds(x.cfg).includes(card.tyres)) return { error: 'The rulebook does not know these tyres.' };
    if (!loop && card.tyres === 'keep') return { error: 'Choose the tyres the car starts on.' };
    return Service.setCard(x.event, entryId, loop, card, who, s.state === 'closed');
  }
  // the service stops as they are stored beside the event: the chosen ones, and the automatic ones of cars that have gone on
  function rows(x: In): SF.RallyServiceRow[] {
    if (!isOn(x.cfg)) return [];
    return inIt(x).flatMap(e =>
      stopsOf(x, e.entryId)
        .filter(s => s.own || (s.loop > 0 && s.state === 'closed'))
        .map(s => ({
          entryId: s.entryId,
          loop: s.loop,
          card: s.stop.card,
          minutes: s.stop.minutes,
          lateMin: s.stop.lateMin,
          penaltySec: s.stop.penaltySec
        }))
    );
  }

  // ---- for the screens ----
  // the road a car meets, in words: 'gravel', 'damp tarmac', 'light snow'
  function roadOf(surface: SF.RallySurface, w: SF.RallyWeather | null): string {
    if (!w || (w.state === 'dry' && !w.fog)) return surface;
    const words = Weather.text(w).toLowerCase();
    return surface === 'snow' && w.state !== 'dry'
      ? words
      : w.state === 'damp' || w.state === 'wet'
        ? `${words} ${surface}`
        : `${surface} in ${words}`;
  }
  // How a car stands now: after its last run, or after its service when that is done and it has not driven since.
  function carOf(x: In, entry: SF.RallyEntry): SF.RallyFrameGameCar {
    const { cfg } = x,
      on = (s: SF.RallyGameSystem) => modeOf(cfg, s) !== 'off',
      g = game(x),
      me = g.cars[entry.entryId],
      stops = stopsOf(x, entry.entryId),
      done = new Set(x.results.filter(r => r.entryId === entry.entryId && Rot.hasResult(r)).map(r => r.stage)),
      plan = Fx.planOf(x.event, entry),
      drove = plan.filter(p => done.has(p.stage)),
      next = plan.find(p => !done.has(p.stage)) || null,
      stageOf = (n: number) => x.event.stages.find(s => s.stage === n)!;
    const past = stops.filter(s => s.state === 'closed' || (s.state === 'open' && !!s.own)).pop() || null,
      since = past ? me.loops.slice(past.loop).flat().filter(s => done.has(s)) : [], // prettier-ignore
      fresh = !!past && !since.length,
      car = fresh ? past!.stop.after : me.now,
      last = drove.length ? drove[drove.length - 1] : null,
      run = last ? g.runs[`${entry.entryId}@${last.stage}`] : undefined,
      left = me.loops[past?.loop ?? 0]?.filter(s => !done.has(s)) || [],
      need = (s: number) => Fuel.need(stageOf(s), entry.classId, cfg);
    const wx = next ? weatherAt(x, next.stage, next.slot) : null,
      r = last ? x.results.find(v => v.entryId === entry.entryId && v.stage === last.stage) : undefined,
      flat = r?.effects?.find(e => e.kind === 'puncture');
    const fixed = fresh && past!.loop ? Service.repairs(past!.stop.card, past!.stop.before.damage) : [],
      from = (p: SF.RallyPart) => {
        const c = causeOf(x, entry.entryId, p);
        return c ? c.source : '';
      };
    const parts = Damage.PARTS.filter(p => car.damage[p] > 0 || fixed.includes(p)).sort((a, b) => car.damage[b] - car.damage[a]),
      out = car.out || me.now.out;
    const open = stops.find(s => s.loop > 0 && s.state === 'open') || stops.filter(s => s.loop > 0 && s.state === 'closed').pop(),
      seen = open ? look(x, open, open.stop.card) : null;
    return {
      next: next?.stage ?? null,
      fuel: on('fuel')
        ? {
            l: car.fuelL,
            atL: past?.stop.after.fuelL ?? car.fuelL,
            used: !fresh && last && run ? { stage: last.stage, l: run.before.fuelL - run.after.fuelL } : null,
            needL: next ? need(next.stage) : 0,
            loopL: left.reduce((a, s) => a + need(s), 0),
            weightPct: Fuel.weightPct(car.fuelL, cfg),
            dry: !!next && Fuel.drive(car.fuelL, stageOf(next.stage), entry.classId, cfg).dry
          }
        : null,
      tyres: on('tyres')
        ? {
            name: Tyres.nameOf(car.tyres.compound, cfg),
            wear: car.tyres.wear,
            fresh: fresh && (past!.loop === 0 || past!.stop.card.tyres !== 'keep'),
            spare: car.spare,
            worn: Tyres.wornPct(car.tyres.wear, cfg) > 0,
            pct: next ? Tyres.conditionPct(car.tyres.compound, stageOf(next.stage).surface, forTyres(cfg, wx), cfg) : 0,
            wornPct: Tyres.wornPct(car.tyres.wear, cfg),
            on: next ? roadOf(stageOf(next.stage).surface, wx) : ''
          }
        : null,
      puncture:
        flat && last && !fresh
          ? { stage: last.stage, us: flat.us, measuredUs: r!.measuredUs, otherUs: r!.stageUs != null && r!.measuredUs !== null ? r!.stageUs - r!.measuredUs - (flat.counted ? flat.us : 0) : 0, totalUs: r!.stageUs ?? null, counted: flat.counted, lap: (flat.detail.lap as number) ?? null, lane: (flat.detail.lane as number) ?? null, spare: !!flat.detail.spare } // prettier-ignore
          : null,
      damage: on('damage')
        ? {
            parts: parts.map(p => ({ part: p, name: PART[p], level: car.damage[p], repaired: !car.damage[p], from: from(p) })),
            pct: damagePct(car.damage, cfg),
            out,
            stage: out && last ? last.stage : null
          }
        : null,
      service:
        on('service') && open && seen
          ? { loop: open.loop, open: open.state === 'open', chosen: !!open.own, tyres: Tyres.nameOf(open.stop.after.tyres.compound, cfg), newSet: open.stop.card.tyres !== 'keep', fuelL: open.stop.after.fuelL, repairs: seen.fixed.map(p => ({ name: PART[p], level: Service.mended(open.stop.card, open.stop.before.damage, p) })), min: seen.min, minutes: seen.minutes, lateMin: seen.lateMin, penaltySec: seen.penaltySec } // prettier-ignore
          : null
    };
  }
  /** the game systems for the rally frame; null while they are all off */
  function screen(x: In): SF.RallyFrameGame | null {
    const g = x.cfg.game;
    if (!isOn(x.cfg)) return null;
    const slots = Array.from({ length: slotsOf(x.event) }, (_, i) => i + 1);
    return {
      modes: { service: g.service.mode, fuel: g.fuel.mode, tyres: g.tyres.mode, damage: g.damage.mode, weather: g.weather.mode },
      seed: x.event.seed,
      random: g.luck.random,
      equalDraw: g.luck.equalDraw,
      budgetMin: g.service.budgetMin,
      dry: g.fuel.dry,
      drySec: g.fuel.dryPenaltySec,
      heavy: g.damage.heavy,
      weatherBy: g.weather.from,
      cars: Object.fromEntries(inIt(x).map(e => [e.entryId, carOf(x, e)])),
      weather:
        g.weather.mode === 'off'
          ? []
          : x.event.stages.map(s => ({
              stage: s.stage,
              slots: slots.map(slot => {
                const w = weatherAt(x, s.stage, slot)!;
                return {
                  slot,
                  state: w.state,
                  fog: w.fog,
                  text: w.text,
                  forecast: w.forecast,
                  pct: Weather.pctOf(w, x.cfg),
                  tyres:
                    g.tyres.mode === 'off'
                      ? []
                      : Tyres.compounds(x.cfg)
                          .map(c => ({ name: Tyres.nameOf(c, x.cfg), pct: Tyres.conditionPct(c, s.surface, forTyres(x.cfg, w), x.cfg) }))
                          .sort((a, b) => a.pct - b.pct)
                };
              })
            }))
    };
  }

  const api = { PART, SYSTEM, EMPTY, isOn, modeOf, modeWord, game, ofScene, weatherAt, slotsOf, statesOf, setWeather, stopsOf, parks, inService, lateFor, autoFor, adviceL, look, damagePct, compounds, bestTyre, nameOfTyre, causeOf, setCard, rows, screen }; // prettier-ignore
  root.RallyGame = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyGame: typeof RallyGameLib;
