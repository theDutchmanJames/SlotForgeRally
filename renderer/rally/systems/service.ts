// Service park and loops (ENGINE-SPEC §9.3): a group's stages are cut into loops, with service after each loop but the last. A service card says what is
// done to the car (tyres, fuel, repairs); over the time budget costs time on the car's next stage. Virtual only. Pure.
// Choices where the spec is silent:
// - fuelL of a card is what is in the tank when the car leaves service (car 7's "18 L" is 18 L at the start of the next stage); 0 = no refuelling.
// - A part that broke for good (level 3) is always repaired at the service the car comes back from, also when the card does not say so.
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
  const repairs = (card: Pick<Card, 'repair'>, damage: SF.RallyDamageLevels) =>
    Damage.PARTS.filter(p => damage[p] > 0 && (card.repair.includes(p) || damage[p] >= Damage.MAX));
  function minutes(card: Pick<Card, 'tyres' | 'fuelL' | 'repair'>, damage: SF.RallyDamageLevels, cfg: Cfg): number {
    const m = cfg.game.service.minutes;
    return (
      (card.tyres !== 'keep' ? m.tyres : 0) +
      (card.fuelL > 0 ? m.fuel : 0) +
      repairs(card, damage).reduce((a, p) => a + damage[p] * m[p], 0)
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
    return {
      tyres: g.tyres.mode === 'off' || car.tyres.wear < KEEP_UNDER || !setsLeft(car, cfg) ? 'keep' : car.tyres.compound,
      fuelL: g.fuel.mode === 'off' ? 0 : Fuel.advisor(next, classId, cfg),
      repair: g.damage.mode === 'off' ? [] : Damage.PARTS.filter(p => car.damage[p] > 0),
      auto: true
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
      fixed = repairs(done, car.damage),
      min = minutes(done, car.damage, cfg);
    const fresh = done.tyres !== 'keep';
    const after: Car = {
      tyres: fresh ? { compound: done.tyres, wear: 0 } : { ...car.tyres },
      setsUsed: car.setsUsed + (fresh ? 1 : 0),
      spare: done.spare ?? cfg.game.tyres.spare.carry,
      fuelL: done.fuelL > 0 ? done.fuelL : car.fuelL,
      damage: { ...car.damage, ...Object.fromEntries(fixed.map(p => [p, 0])) },
      out: car.out === 'event' ? 'event' : null
    };
    return { ...at, card: done, minutes: min, ...late(min, cfg), ...(refused ? { refused: 'noSets' as const } : {}), before: car, after };
  }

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
    if (!(card.fuelL >= 0) || !card.repair.every(p => Damage.PARTS.includes(p))) return { error: 'This service card is not complete.' };
    const key = cardKey(entryId, afterLoop),
      own: Card = { ...card, by: who.by, wall: who.wall };
    return {
      event: { ...event, service: { ...event.service, [key]: own } },
      audit: { ...who, action: 'serviceCard', entryId, before: event.service[key] ?? null, after: own, reason: '' }
    };
  }

  const api = { loopsOf, cardKey, repairs, minutes, late, setsLeft, autoCard, stop, setCard };
  root.RallyService = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyService: typeof RallyServiceLib;
