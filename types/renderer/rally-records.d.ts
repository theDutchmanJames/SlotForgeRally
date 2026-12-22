// The shapes of the rally records of the database and their form fields (renderer/rallyrecords.ts, rallyforms.ts).
declare namespace SF {
  /** a named setup of a car: what the racer changes between stages */
  interface CarSetup {
    id: string;
    name: string;
    tyres?: string;
    gearing?: string;
    notes?: string;
  }
  /** a field of the generic form that rallyforms.ts draws */
  interface RallyFormField {
    key: string;
    /** its id in the form (default: the key) */
    id?: string;
    type: string;
    label?: string;
    /** rallyrules: which rules may be changed */
    scope?: 'stage' | 'event';
    [more: string]: unknown;
  }
  /** the records the rally fields choose from */
  type RallyFormRefs = Record<'tracks' | 'raceclasses' | 'drivers' | 'slotcars' | 'rulebooks' | 'championships', readonly any[]>; // any: records of the database
}
