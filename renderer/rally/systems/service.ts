// Service park and loops (ENGINE-SPEC §9.3): a group's stages are cut into loops, with service after each loop but the last. A service card says what is
// done to the car (tyres, fuel, repairs); over the time budget costs time on the car's next stage. Virtual only. Pure.
// Choices where the spec is silent:
// - fuelL of a card is what is in the tank when the car leaves service (car 7's "18 L" is 18 L at the start of the next stage); 0 = no refuelling.
// - A part that broke for good (level 3) is always repaired at the service the car comes back from, also when the card does not say so.
// - The automatic service within the service time ('inTime') never makes a car late. What gets its time first: a broken part, mended by one level so that the
//   car can drive; the tyres and the fuel, by the rules of the automatic service (the fuel before the tyres when the tank would run dry); then the repairs,
//   the most damaged part first and of the same level the quickest, each one that still fits. A system that is only shown comes after the ones on the
//   clock, so it takes no time away from them (G1). A broken part there is no time for stays broken: the car stands still until its next service.
const RallyServiceLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Fuel: typeof RallyFuel = node ? require!('./fuel.js') : root.RallyFuel;
  const Damage: typeof RallyDamage = node ? require!('./damage.js') : root.RallyDamage;
  type Cfg = Pick<SF.RallyCfg, 'game'>;
  type Card = SF.RallyServiceCard;
  type Car = SF.RallyCarState;
  const KEEP_UNDER = 50; // (automatic service: a set with less wear stays on)

  // stages in loops, the longer loops first: 5 stages in 2 loops → 3 + 2
  function loopsOf(stages: readonly number[], loops: number): number[][] {
    const out: number[][] = [];
    let at = 0;
    for (let left = Math.max(1, Math.min(loops, stages.length)); left > 0; left--) {
      const n = Math.ceil((stages.length - at) / left);
      out.push(stages.slice(at, at + n));
      at += n;
    }
    return out;
  }
  const cardKey = (entryId: string, afterLoop: number) => entryId + '@' + afterLoop;

  // the parts a card repairs: the ones it names that are damaged, and the ones the car cannot drive without
  const mended = (card: Pick<Card, 'repair' | 'levels'>, damage: SF.RallyDamageLevels, p: SF.RallyPart): number =>
    card.repair.includes(p) ? damage[p] : damage[p] >= Damage.MAX ? Math.min(damage[p], card.levels?.[p] ?? damage[p]) : 0;
  const repairs = (card: Pick<Card, 'repair' | 'levels'>, damage: SF.RallyDamageLevels) =>
    Damage.PARTS.filter(p => mended(card, damage, p) > 0);
  function minutes(card: Pick<Card, 'tyres' | 'fuelL' | 'repair' | 'levels'>, damage: SF.RallyDamageLevels, cfg: Cfg): number {
    const m = cfg.game.service.minutes;
    return (
      (card.tyres !== 'keep' ? m.tyres : 0) +
      (card.fuelL > 0 ? m.fuel : 0) +
      repairs(card, damage).reduce((a, p) => a + mended(card, damage, p) * m[p], 0)
    );
  }
  // over the budget, in whole minutes, and what it costs on the next stage
  function late(min: number, cfg: Cfg): { lateMin: number; penaltySec: number } {
    const lateMin = Math.max(0, Math.ceil(min - cfg.game.service.budgetMin - 1e-9));
    return { lateMin, penaltySec: lateMin * cfg.game.service.lateSecPerMin };
  }
  const setsLeft = (car: Pick<Car, 'setsUsed'>, cfg: Cfg) =>
    cfg.game.tyres.setsPerEvent === 0 ? Infinity : Math.max(0, cfg.game.tyres.setsPerEvent - car.setsUsed);

  // what happens when nobody chooses (game.service.nobodyChooses); a system that is off needs nothing
  function autoCard(car: Car, next: readonly SF.RallyEventStage[], classId: string, cfg: Cfg): Card {
    const g = cfg.game;
    if (g.service.nobodyChooses === 'skip') return { tyres: 'keep', fuelL: 0, repair: [], auto: true };
    const all: Card = {
      tyres: g.tyres.mode === 'off' || car.tyres.wear < KEEP_UNDER || !setsLeft(car, cfg) ? 'keep' : car.tyres.compound,
      fuelL: g.fuel.mode === 'off' ? 0 : Fuel.advisor(next, classId, cfg),
      repair: g.damage.mode === 'off' ? [] : Damage.PARTS.filter(p => car.damage[p] > 0),
      auto: true
    };
    return g.service.nobodyChooses === 'inTime' ? within(car, all, next, classId, cfg) : all;
  }
  // the automatic service, but only what fits in the service time
  function within(car: Car, all: Card, next: readonly SF.RallyEventStage[], classId: string, cfg: Cfg): Card {
    const g = cfg.game,
      m = g.service.minutes,
      card: Card = { tyres: 'keep', fuelL: 0, repair: [], auto: true, inTime: true },
      levels: Partial<Record<SF.RallyPart, number>> = {},
      quick = (a: SF.RallyPart, b: SF.RallyPart) => m[a] - m[b];
    let left = g.service.budgetMin + 1e-9;
    const take = (min: number) => min <= left && ((left -= min), true);
    // (a tank that is full enough can wait for the tyres)
    const dry = car.fuelL < next.reduce((a, s) => a + Fuel.need(s, classId, cfg), 0) - 1e-9,
      broken = Damage.heavyParts(car.damage).filter(p => all.repair.includes(p));
    const patch = () =>
        broken.sort(quick).forEach(p => {
          levels[p] = take(m[p]) ? 1 : 0;
        }),
      fuel = () => {
        if (all.fuelL > 0 && !card.fuelL && take(m.fuel)) card.fuelL = all.fuelL;
      },
      tyres = () => {
        if (all.tyres !== 'keep' && take(m.tyres)) card.tyres = all.tyres;
      },
      repair = () =>
        [...all.repair]
          .sort(
            (a, b) => car.damage[b] - car.damage[a] || (car.damage[a] - (levels[a] || 0)) * m[a] - (car.damage[b] - (levels[b] || 0)) * m[b]
          ) // prettier-ignore
          .forEach(p => {
            if (levels[p] === 0 || !take((car.damage[p] - (levels[p] || 0)) * m[p])) return;
            card.repair.push(p);
            delete levels[p];
          });
    const jobs: [SF.RallySystemMode, () => void][] = [
      [g.damage.mode, patch],
      ...(dry ? [[g.fuel.mode, fuel] as [SF.RallySystemMode, () => void]] : []),
      [g.tyres.mode, tyres],
      [g.fuel.mode, fuel],
      [g.damage.mode, repair]
    ];
    for (const [mode, job] of jobs) if (mode === 'clock') job();
    for (const [mode, job] of jobs) if (mode !== 'clock') job();
    card.repair = Damage.PARTS.filter(p => card.repair.includes(p));
    return Object.keys(levels).length ? { ...card, levels } : card;
  }
  // what the automatic service within the service time had to leave: a new set, the fuel, and parts with the level they keep
  function leftOut(car: Car, card: Card, next: readonly SF.RallyEventStage[], classId: string, cfg: Cfg) {
    const g = cfg.game,
      all = autoCard(car, next, classId, { ...cfg, game: { ...g, service: { ...g.service, nobodyChooses: 'auto' } } });
    return {
      tyres: all.tyres !== 'keep' && card.tyres === 'keep',
      fuel: all.fuelL > 0 && !card.fuelL,
      parts: all.repair
        .map(part => ({ part, was: car.damage[part], level: car.damage[part] - mended(card, car.damage, part) }))
        .filter(p => p.level > 0)
    };
  }

  // A stop at service: the car after it, the minutes and the penalty. A new set is refused when there is none left: the old one stays on.
  function stop(
    car: Car,
    card: Card,
    cfg: Cfg,
    at: { afterLoop: number; stages: number[] } = { afterLoop: 1, stages: [] }
  ): SF.RallyServiceStop {
    const refused = card.tyres !== 'keep' && !setsLeft(car, cfg),
      done: Card = refused ? { ...card, tyres: 'keep' } : card,
      min = minutes(done, car.damage, cfg);
    const fresh = done.tyres !== 'keep';
    const damage = { ...car.damage };
    for (const p of Damage.PARTS) damage[p] -= mended(done, car.damage, p);
    const after: Car = {
      tyres: fresh ? { compound: done.tyres, wear: 0 } : { ...car.tyres },
      setsUsed: car.setsUsed + (fresh ? 1 : 0),
      spare: done.spare ?? cfg.game.tyres.spare.carry,
      fuelL: done.fuelL > 0 ? done.fuelL : car.fuelL,
      damage,
      // (a part that is still broken: the car cannot go on)
      out: car.out === 'event' ? 'event' : car.out && Damage.heavyParts(damage).length ? 'loop' : null
    };
    return { ...at, card: done, minutes: min, ...late(min, cfg), ...(refused ? { refused: 'noSets' as const } : {}), before: car, after };
  }

  const levelsOk = (card: Card) =>
    Object.entries(card.levels || {}).every(
      ([p, n]) => Damage.PARTS.includes(p as SF.RallyPart) && Number.isInteger(n) && n >= 0 && n <= Damage.MAX
    );
  // Keeps a card on the event (from the desk or the racer's phone: `who.by`). It can change until the car is called on its next stage: `called`.
  function setCard(
    event: SF.RallyEvent,
    entryId: string,
    afterLoop: number,
    card: Card,
    who: SF.RallyWho,
    called = false
  ): { event: SF.RallyEvent; audit: SF.RallyEventAudit } | { error: string } {
    if (event.state === 'final') return { error: 'The result is final. Unlock the event first.' };
    if (called) return { error: 'The car has already been called: the service is closed.' };
    if (!event.entries.some(e => e.entryId === entryId)) return { error: 'This entry is not in the event.' };
    if (!(card.fuelL >= 0) || !card.repair.every(p => Damage.PARTS.includes(p)) || !levelsOk(card))
      return { error: 'This service card is not complete.' };
    const key = cardKey(entryId, afterLoop),
      own: Card = { ...card, by: who.by, wall: who.wall };
    return {
      event: { ...event, service: { ...event.service, [key]: own } },
      audit: { ...who, action: 'serviceCard', entryId, before: event.service[key] ?? null, after: own, reason: '' }
    };
  }

  const api = { loopsOf, cardKey, repairs, minutes, late, setsLeft, mended, autoCard, leftOut, stop, setCard };
  root.RallyService = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyService: typeof RallyServiceLib;
