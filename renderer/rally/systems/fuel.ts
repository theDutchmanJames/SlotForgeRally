// Fuel load of a rally car (ENGINE-SPEC §9.4): litres a stage takes, the advisor for a loop, what the weight costs, and running dry. Virtual only. Pure.
const RallyFuelLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const Rules: typeof RallyRulebook = node ? require!('../rulebook.js') : root.RallyRulebook;
  const Stage: typeof RallyStage = node ? require!('../stage.js') : root.RallyStage;
  type Cfg = Pick<SF.RallyCfg, 'game'>;
  type St = SF.RallyEventStage;

  // the scale kilometres of a stage
  const km = (stage: St) => Stage.scaleKm(Stage.clean(stage));
  // the litres a stage takes
  const need = (stage: St, classId: string, cfg: Cfg) => km(stage) * Rules.perClass(cfg.game.fuel.useLPerScaleKm, classId);
  // the litres to take for these stages: what they need and the reserve, in whole litres (1e-9: 12 stays 12)
  const advisor = (stages: readonly St[], classId: string, cfg: Cfg) =>
    stages.length ? Math.ceil(stages.reduce((a, s) => a + need(s, classId, cfg), 0) + cfg.game.fuel.reserveL - 1e-9) : 0;
  // what the weight of the fuel at the start costs over the stage, µs
  const weightPct = (fuelL: number, cfg: Cfg) => (fuelL / 10) * cfg.game.fuel.weightPctPer10L;
  const weightUs = (fuelL: number, measuredUs: number, cfg: Cfg) => Math.round((weightPct(fuelL, cfg) / 100) * measuredUs);

  // one stage: what is left, and whether the car ran dry
  function drive(fuelL: number, stage: St, classId: string, cfg: Cfg): { needL: number; leftL: number; dry: boolean } {
    const needL = need(stage, classId, cfg),
      dry = fuelL < needL - 1e-9;
    return { needL, leftL: dry ? 0 : Math.max(0, fuelL - needL), dry };
  }

  const api = { km, need, advisor, weightPct, weightUs, drive };
  root.RallyFuel = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyFuel: typeof RallyFuelLib;
