// Tyres of a rally car (ENGINE-SPEC §9.5): how a compound suits the stage and the weather, wear and the cliff, punctures and the spare wheel. Virtual
// only; every % is taken of the measured time. Pure: the draws (0…1) come in from outside.
const RallyTyresLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const Stage: typeof RallyStage = typeof module !== 'undefined' ? require!('../stage.js') : root.RallyStage;
  type Cfg = Pick<SF.RallyCfg, 'game'>;
  type St = SF.RallyEventStage;
  const US = 1000000;

  const compounds = (cfg: Cfg) => Object.keys(cfg.game.tyres.table);
  const nameOf = (compound: string, cfg: Cfg) => cfg.game.tyres.table[compound]?.label || compound;

  // the % a compound loses on a surface in this weather
  function conditionPct(compound: string, surface: SF.RallySurface, w: SF.RallyWeather, cfg: Cfg): number {
    const row = cfg.game.tyres.table[compound];
    if (!row) return 0;
    const dry = surface === 'mixed' ? (row.gravel + row.tarmac) / 2 : row[surface];
    switch (w.state) {
      case 'damp':
        return (dry + row.wet) / 2;
      case 'wet':
        return row.wet;
      case 'heavyRain':
        return row.wet * 1.5;
      case 'lightSnow':
        return (dry + row.snow) / 2;
      case 'snow':
        return row.snow;
      default:
        return dry;
    }
  }
  // the compound that loses least over these stages (the first one of the table when they are equal)
  function best(stages: readonly St[], weatherOf: (stage: number) => SF.RallyWeather, cfg: Cfg): string {
    const all = compounds(cfg).map(c => ({ c, pct: stages.reduce((a, s) => a + conditionPct(c, s.surface, weatherOf(s.stage), cfg), 0) }));
    return all.length ? all.reduce((a, b) => (b.pct < a.pct ? b : a)).c : '';
  }

  // the wear one stage adds, and what a worn set costs (% of the measured time)
  const wearOf = (stage: St, cfg: Cfg) => {
    const t = cfg.game.tyres;
    return t.wearBy === 'distance' ? (Stage.distanceM(Stage.clean(stage)) / 10) * t.wearPctPer10m : t.wearPctPerStage;
  };
  const wornPct = (wear: number, cfg: Cfg) => (Math.max(0, wear - cfg.game.tyres.cliffPct) / 10) * cfg.game.tyres.wornPctPer10;

  // the chance of a puncture on a stage (0…1); offs: the marshal's off-track and deslot notes of this run
  const punctureChance = (surface: SF.RallySurface, wear: number, offs: number, cfg: Cfg) => {
    const t = cfg.game.tyres;
    return Math.min(1, (t.punctureBasePct / 100) * t.surfaceFactor[surface] * (1 + wear / 100) * (1 + 0.5 * offs));
  };
  // what a puncture costs from its point to the finish; with the spare wheel never more than the time it takes to fit it
  function punctureLoss(measuredUs: number, pointUs: number, spare: boolean, cfg: Cfg): { us: number; spareUsed: boolean } {
    const t = cfg.game.tyres,
      loss = (measuredUs - pointUs) * (t.punctureLossPct / 100),
      fit = t.spare.fitSec * US;
    return spare ? { us: Math.round(Math.min(loss, fit)), spareUsed: true } : { us: Math.round(loss), spareUsed: false };
  }

  type Effect = Omit<SF.RallyEffect, 'system' | 'counted'>;
  // One run. u: the draws of the puncture and of its point; null: no random events. measuredUs null: the car drove, but has no time to add to (max time).
  function drive(x: {
    set: SF.RallyTyreSet;
    spare: boolean;
    stage: St;
    weather: SF.RallyWeather;
    measuredUs: number | null;
    offs: number;
    u: { puncture: number; pos: number } | null;
    cfg: Cfg;
  }): { effects: Effect[]; wear: number; spare: boolean; puncture: { chance: number; pointUs: number } | null } {
    const { cfg, measuredUs } = x,
      t = cfg.game.tyres,
      effects: Effect[] = [];
    let spare = x.spare,
      puncture = null;
    const pctUs = (pct: number) => Math.round((pct / 100) * (measuredUs ?? 0));
    const add = (kind: string, label: string, us: number, detail: Record<string, unknown>) => {
      if (us > 0) effects.push({ kind, label, us, detail });
    };
    if (spare) add('spareWeight', 'Spare wheel', pctUs(t.spare.weightPct), { pct: t.spare.weightPct });
    const pct = conditionPct(x.set.compound, x.stage.surface, x.weather, cfg);
    add('wrongTyre', 'Wrong tyres', pctUs(pct), { compound: x.set.compound, surface: x.stage.surface, weather: x.weather.state, pct });
    const worn = wornPct(x.set.wear, cfg);
    add('worn', 'Worn tyres', pctUs(worn), { wear: x.set.wear, pct: worn });
    const chance = punctureChance(x.stage.surface, x.set.wear, x.offs, cfg);
    if (x.u && x.u.puncture < chance) {
      const pointUs = Math.round(x.u.pos * (measuredUs ?? 0)),
        loss = punctureLoss(measuredUs ?? 0, pointUs, spare, cfg);
      add('puncture', 'Puncture', loss.us, {
        chance,
        wear: x.set.wear,
        offs: x.offs,
        pointUs,
        spare: loss.spareUsed,
        pct: t.punctureLossPct
      });
      puncture = { chance, pointUs };
      if (loss.spareUsed) spare = false;
    }
    return { effects, wear: Math.min(100, x.set.wear + wearOf(x.stage, cfg)), spare, puncture };
  }

  const api = { compounds, nameOf, conditionPct, best, wearOf, wornPct, punctureChance, punctureLoss, drive };
  root.RallyTyres = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyTyres: typeof RallyTyresLib;
