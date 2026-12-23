// Early in the evening (ENGINE-SPEC 7.3, k = 0): the standings compare cars on the same stages, so nobody has a place or a total before every group has
// finished its first stage. Every screen, page and export says so in the same words and shows no 0.00: a total that is still nothing is a dash.
const FirstStageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Rows = readonly { pos: number | null }[] | undefined;
  /** whether the standings have not started: no stage counts for everybody yet, and nobody has a place */
  const early = (after: number, rows: Rows) => after === 0 && !(rows || []).some(r => r.pos !== null);
  const words = (groups: boolean) => `Standings start when every ${groups ? 'group' : 'car'} has finished its first stage`;
  const ofFrame = (f: SF.RallyFrame) => early(f.event.after, f.standings.overall);
  const frameWords = (f: SF.RallyFrame) => words(Object.values(f.cars).some(c => c.group));
  const ofScene = (sc: Pick<SF.HallScene, 'standings'>) => early(sc.standings.after, sc.standings.rows);
  const eventWords = (e: Pick<SF.RallyEvent, 'groups'>) => words(e.groups.length > 0);
  /** a total as text; one of nothing at all is a dash */
  const total = (us: number | null | undefined, text: (us: number) => string) => (us ? text(us) : '–');

  const api = { early, words, ofFrame, frameWords, ofScene, eventWords, total };
  root.FirstStage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FirstStage: typeof FirstStageLib;
