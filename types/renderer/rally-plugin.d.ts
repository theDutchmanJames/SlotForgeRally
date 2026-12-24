// The plugins of a rally: the Rules API 2 (renderer/rally/ruling.ts) and the Display API 2 (renderer/rallyplugins.ts).
declare namespace SF {
  /** a formula: a number, a value of the run, whether the car is in a class or a group, or a sum of formulas */
  type RallyFormula =
    number | { var: string } | { class: string } | { group: string } | { op: string; args: RallyFormula[] };
  /** a rule about one run: seconds (minus: a bonus), or another status */
  interface RallyStageRule {
    id: string;
    reason: string;
    when?: RallyFormula;
    timeMs?: RallyFormula;
    status?: 'maxTime' | 'dnf';
  }
  /** a rule about the points of a driver in a round */
  interface RallyPointsRule {
    id: string;
    reason: string;
    when?: RallyFormula;
    points: RallyFormula;
  }
  interface RallyRulePlan {
    stage: RallyStageRule[];
    points: RallyPointsRule[];
  }
  /** what a rule plugin gave when it was switched on: kept in the rulebook, so the plugin itself is never asked again */
  interface RallyRuleSnapshot {
    api: 2;
    id: string;
    name: string;
    version: string;
    digest: string;
    plan: RallyRulePlan;
  }
  /** what a rule plugin did to the points of a driver */
  interface RallyPointsRuling {
    id: string;
    label: string;
    pts: number;
    /** taken away by the Director: still shown, not counted */
    removed?: boolean;
  }
}
declare namespace SF {
  /** what is going on where a car runs: on a stage, or on one of its lanes */
  type RallyPluginDesk = { desk: string; car: string | null; clock: { running: boolean; ms: number | null }; [k: string]: unknown };
  /** what a plugin widget or page gets of a rally (renderer/rallyplugins.ts SHAPE says every field; docs/PLUGIN-DISPLAYS.md explains them) */
  type RallyPluginSnapshot = {
    api: 2;
    preview: boolean;
    now: number;
    event: { name: string; state: string; [k: string]: unknown };
    slot: { n: number; of: number; leftMs: number; [k: string]: unknown } | null;
    /** lanes: both lanes of a stage for two cars at once, else empty; the stage itself then says what its busiest lane does */
    stages: (RallyPluginDesk & { stage: number; name: string; lanes: (RallyPluginDesk & { lane: number })[] })[];
    cars: { id: string; no: number; driver: string; [k: string]: unknown }[];
    [k: string]: unknown;
  };
  /** the view of a plugin widget, or why there is none (frame.plugins, by the key of its request) */
  type RallyPluginView = { view?: unknown; error?: string };
}
