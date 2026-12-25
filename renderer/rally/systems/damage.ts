// Damage and failures of a rally car (ENGINE-SPEC §9.6): five parts with a level 0–3. Damage comes from the marshal's notes, the Director, a lap that is
// far slower than the others (a deslot) and random failures; each source is a switch of its own. Carried damage costs a % of the whole stage, damage
// that happens during the stage only from its point. Virtual only. Pure: the draws come in from outside.
const RallyDamageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Rules: typeof RallyRulebook = typeof module !== 'undefined' ? require!('../rulebook.js') : root.RallyRulebook;
  type Cfg = Pick<SF.RallyCfg, 'game'>;
  type Part = SF.RallyPart;
  type Levels = SF.RallyDamageLevels;
  const PARTS: Part[] = ['body', 'suspension', 'gearbox', 'engine', 'cooling'],
    FAILS: Exclude<Part, 'body'>[] = ['engine', 'gearbox', 'cooling', 'suspension'],
    MAX = 3;
  const none = (): Levels => ({ body: 0, suspension: 0, gearbox: 0, engine: 0, cooling: 0 });
  const sumOf = (l: Levels) => PARTS.reduce((a, p) => a + l[p], 0);
  const heavyParts = (l: Levels) => PARTS.filter(p => l[p] >= MAX);

  // the laps that took far longer than the car's best other lap of the run: the moments they ended (µs from the start)
  // (a lap in which the device lost a crossing is two laps: that is no slow car)
  function deslots(laps: readonly { cumUs: number | null; lost?: true }[], cfg: Cfg): number[] {
    const times = laps.map((l, i) => {
      const from = i ? laps[i - 1].cumUs : 0;
      return l.cumUs === null || from === null || l.lost ? null : l.cumUs - from;
    });
    return laps.flatMap((l, i) => {
      const others = times.filter((t, k): t is number => k !== i && t !== null);
      return times[i] !== null && others.length && times[i]! > (cfg.game.damage.deslotPct / 100) * Math.min(...others) ? [l.cumUs!] : [];
    });
  }
  // the chance that a part fails on this many scale km (0…1)
  const failChance = (part: Exclude<Part, 'body'>, km: number, classId: string, cfg: Cfg) =>
    1 - (1 - Rules.perClass(cfg.game.damage.failPerScaleKm[part], classId) / 100) ** km;

  interface Hit {
    part: Part;
    levels: number;
    atUs: number;
    source: 'marshal' | 'director' | 'deslot' | 'random';
  }
  // Everything that happened to the car during one run. `draw(kind, extra)`: the random numbers of this car on this stage; null: no random events.
  function hitsOf(x: {
    stage: SF.RallyEventStage;
    classId: string;
    km: number;
    measuredUs: number;
    notes: readonly { kind: string; atUs?: number }[];
    laps: readonly { cumUs: number | null; lost?: true }[];
    orders: readonly SF.RallyDamageOrder[];
    draw: ((kind: string, extra?: number) => number) | null;
    cfg: Cfg;
  }): Hit[] {
    const on = x.cfg.game.damage.sources,
      hits: Hit[] = [],
      end = x.measuredUs;
    // (a note without a moment was written after the run: it counts from the finish)
    const at = (us: number | undefined, dflt: number) => Math.max(0, Math.min(end, us ?? dflt));
    if (on.marshal)
      x.notes
        .filter(n => n.kind === 'offTrack' || n.kind === 'deslot')
        .forEach((n, i) => {
          const part = x.draw ? PARTS[Math.min(PARTS.length - 1, Math.floor(x.draw('dmgPart', i) * PARTS.length))] : 'body';
          hits.push({ part, levels: 1, atUs: at(n.atUs, end), source: 'marshal' });
        });
    if (on.director) for (const o of x.orders) hits.push({ part: o.part, levels: o.levels, atUs: at(o.atUs, 0), source: 'director' });
    if (on.deslot && x.stage.type === 'lapLoop' && x.laps.length >= 2)
      for (const us of deslots(x.laps, x.cfg)) hits.push({ part: 'body', levels: 1, atUs: at(us, end), source: 'deslot' });
    if (on.random && x.draw)
      for (const part of FAILS)
        if (x.draw('fail:' + part) < failChance(part, x.km, x.classId, x.cfg))
          hits.push({
            part,
            levels: x.draw('failLevel:' + part) < 0.7 ? 1 : 2,
            atUs: Math.round(x.draw('failPos:' + part) * end),
            source: 'random'
          });
    return hits.sort((a, b) => a.atUs - b.atUs);
  }

  type Effect = Omit<SF.RallyEffect, 'system' | 'counted'>;
  const LABELS: Record<Hit['source'], string> = {
    marshal: 'Damage',
    director: 'Damage',
    deslot: 'Damage after a deslot',
    random: 'Failure'
  };
  // one run: the time the damage costs (measuredUs null: the car drove but has no time), the levels after it, and whether a part broke for good
  function drive(
    levels: Levels,
    hits: readonly Hit[],
    measuredUs: number | null,
    cfg: Cfg
  ): { effects: Effect[]; levels: Levels; heavy: Part[] } {
    const pct = cfg.game.damage.pctPerLevel,
      after = { ...levels },
      effects: Effect[] = [],
      us = measuredUs ?? 0;
    const add = (kind: string, label: string, cost: number, detail: Record<string, unknown>) => {
      const v = Math.round(cost);
      if (v > 0) effects.push({ kind, label, us: v, detail });
    };
    add('carried', 'Damage', (us * sumOf(levels) * pct) / 100, { levels: { ...levels }, pct });
    for (const h of hits) {
      const more = Math.min(h.levels, MAX - after[h.part]); // (a part that is broken cannot get worse)
      after[h.part] = Math.max(0, after[h.part] + more);
      add(h.source, LABELS[h.source], ((us - h.atUs) * more * pct) / 100, { part: h.part, levels: more, pointUs: h.atUs, pct });
    }
    return { effects, levels: after, heavy: heavyParts(after) };
  }

  // the Director puts damage on a car: from a moment of the run that is on now, or from the start of a stage
  function addDamage(
    event: SF.RallyEvent,
    order: Omit<SF.RallyDamageOrder, 'by' | 'wall'>,
    who: SF.RallyWho
  ): { event: SF.RallyEvent; audit: SF.RallyEventAudit } | { error: string } {
    if (event.state === 'final') return { error: 'The result is final. Unlock the event first.' };
    if (!order.reason?.trim()) return { error: 'Give a reason.' };
    if (!PARTS.includes(order.part) || !Number.isInteger(order.levels) || order.levels < 1 || order.levels > MAX)
      return { error: 'Choose a part and 1 to 3 levels.' };
    if (!event.entries.some(e => e.entryId === order.entryId)) return { error: 'This entry is not in the event.' };
    return {
      event: { ...event, damage: [...event.damage, { ...order, by: who.by, wall: who.wall }] },
      audit: {
        ...who,
        action: 'addDamage',
        entryId: order.entryId,
        stage: order.stage,
        before: null,
        after: { part: order.part, levels: order.levels },
        reason: order.reason
      }
    };
  }

  const api = { PARTS, FAILS, MAX, none, sumOf, heavyParts, deslots, failChance, hitsOf, drive, addDamage };
  root.RallyDamage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyDamage: typeof RallyDamageLib;
