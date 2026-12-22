// The shapes of the rally event engine (renderer/rally/: rng, rotation, event, standings, championship and systems/*; ENGINE-SPEC §6–§9). Global types:
// SF.RallyEvent, SF.RallyEntry … Times that end in Us are integer microseconds; `wall` moments are epoch milliseconds. (The run half: rally-run.d.ts.)
declare namespace SF {
  /** one keyed random number in [0, 1) (rng.ts) */
  type RallyDraw = (seed: number | string, kind: string, stage: number | string, subject: number | string) => number;
}
