// Seeded randomness of the rally engine (ENGINE-SPEC §9.2). A draw is keyed, not sequential: draw(seed, kind, stage, subject) is the first number of a
// mulberry32 generator seeded with the FNV-1a hash of "<seed>|<kind>|<stage>|<subject>", so the order runs happen in never changes an outcome.
// Pure: no Math.random and no clock; a new seed is made from what the caller passes in (the time and the event id).
const RallyRngLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const MAX_SEED = 4294967295; // (2^32 − 1)

  // FNV-1a, 32 bits, over the UTF-8 bytes of a text
  function fnv1a(text: string): number {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(String(text))) h = Math.imul(h ^ b, 0x01000193) >>> 0;
    return h >>> 0;
  }
  // the generator of Timing's weather.ts (mulberry32): the same seed gives the same row of numbers in [0, 1)
  function mulberry32(seed: number): () => number {
    let a = (Math.floor(Number(seed)) || 0) >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const keyText = (seed: number | string, kind: string, stage: number | string, subject: number | string) =>
    `${seed}|${kind}|${stage}|${subject}`;
  // a generator of its own for one key (when a key needs more than one number: a shuffle)
  const keyed = (seed: number | string, kind: string, stage: number | string, subject: number | string) =>
    mulberry32(fnv1a(keyText(seed, kind, stage, subject)));
  // one number in [0, 1) for one key
  const draw: SF.RallyDraw = (seed, kind, stage, subject) => keyed(seed, kind, stage, subject)();

  // who a draw is about: with the equal draw every car of a class shares it
  const subjectOf = (entry: { entryId: string; classId: string }, equalDraw: boolean) => (equalDraw ? entry.classId : entry.entryId);

  const validSeed = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= MAX_SEED;
  // a seed 1…2^32 − 1 from what the caller knows (the moment and the event id, say)
  const newSeed = (...from: (string | number)[]) => (fnv1a(from.join('|')) % MAX_SEED) + 1;
  // the seed of an event by the rulebook: its own fixed one, or a new one per event
  const eventSeed = (luck: { seed?: string; fixedSeed?: number | null } | null | undefined, ...from: (string | number)[]) =>
    luck?.seed === 'fixed' && validSeed(luck.fixedSeed) ? luck.fixedSeed : newSeed(...from);

  // a shuffled copy (Fisher–Yates)
  function shuffle<T>(list: readonly T[], rnd: () => number): T[] {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const api = { MAX_SEED, fnv1a, mulberry32, keyText, keyed, draw, subjectOf, validSeed, newSeed, eventSeed, shuffle };
  root.RallyRng = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RallyRng: typeof RallyRngLib;
