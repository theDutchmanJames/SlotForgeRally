// Types of App Settings › Scoring explained (renderer/scoring.ts, scoringui.ts).
declare namespace SF {
  /** what was typed in Try it, by field */
  type ScoringValues = Record<string, number | string | boolean>;
  interface ScoringField {
    key: string;
    label: string;
    /** place: a place, or empty (did not drive) */
    kind: 'time' | 'num' | 'pick' | 'tick' | 'place';
    def: number | string | boolean;
    options?: [string, string][];
    unit?: string;
    min?: number;
    max?: number;
    whole?: boolean;
  }
  interface ScoringTable {
    head: string[];
    rows: { first: boolean; cells: (string | { text: string; dropped: boolean })[] }[];
  }
  interface ScoringWork {
    table: ScoringTable;
    /** the line with the numbers of the example, by formula */
    live: Record<string, string>;
  }
  interface ScoringTopic {
    id: string;
    title: string;
    sub: string;
    icon: string;
    question: string;
    line: string;
    /** the settings of the rulebook it follows (paths) */
    rules: string[];
    fields: ScoringField[];
    columns: number;
    formulas: { key: string; title: string; equation: string; text: string }[];
    /** a field that stands for a setting of the rulebook */
    set?(v: ScoringValues): Record<string, unknown>;
    work(v: ScoringValues, cfg: RallyCfg, settings: Settings): ScoringWork;
  }
}
