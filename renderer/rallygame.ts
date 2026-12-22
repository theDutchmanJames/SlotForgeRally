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
      game: { ...g, service: { ...g.service, nobodyChooses: 'auto' } }
    });
  }
  function startCard(x: In, s: Stop): Card {
    const rest = { ...x.event.service };
    delete rest[Service.cardKey(s.entryId, 0)];
    const c = Fx.compute({ ...x.event, service: rest }, [], x.cfg).cars[s.entryId].now;
    return { tyres: c.tyres.compound, fuelL: c.fuelL, repair: [], spare: c.spare, auto: true };
  }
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
      repairs: s.loop ? Service.minutes({ tyres: 'keep', fuelL: 0, repair: done.repair }, damage, cfg) : 0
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
  // The compounds with what they cost on each of the next stages, in the weather as far as it is known. Weather that is only shown never changes tyres
  // that are on the clock, so those count as dry.
  function compounds(x: In, s: Stop) {
    const t = modeOf(x.cfg, 'tyres'),
      dry = modeOf(x.cfg, 'weather') === 'show' && t === 'clock',
      of = (n: SF.RallyGameNext) => (dry || !n.weather ? DRY : n.weather);
    const list = Tyres.compounds(x.cfg).map(id => ({
      id,
      name: Tyres.nameOf(id, x.cfg),
      pct: s.next.map(n => Tyres.conditionPct(id, x.event.stages.find(e => e.stage === n.stage)!.surface, of(n), x.cfg))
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
      if (hit) return { source: SOURCE[hit.kind] || hit.label, stage: p.stage };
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

  const api = { PART, SYSTEM, EMPTY, isOn, modeOf, modeWord, game, ofScene, weatherAt, slotsOf, statesOf, setWeather, stopsOf, parks, inService, autoFor, look, damagePct, compounds, bestTyre, causeOf, setCard, rows }; // prettier-ignore
  root.RallyGame = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyGame: typeof RallyGameLib;
