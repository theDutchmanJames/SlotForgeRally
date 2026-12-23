// What a widget shows, asked by every page that draws one: the canvas of a screen, the editors, a leaderboard row. rallyadapt.ts answers from the
// rally frame (S.rally). Pure: it only reads the state it is given, so it can be tested without a screen.
const TimingLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const rally = (): typeof RallyAdaptLib => (typeof module !== 'undefined' ? require!('./rallyadapt.js') : root.RallyAdapt);
  const contrast = (typeof module !== 'undefined' ? require!('./delta.js') : root.Delta).onColor; // black or white text, whichever reads better on a colour
  const content = (w: SF.TimingWidget, S: SF.TimingFrame): SF.TimingContent => rally().content(w, S as any); // any: the shared state of a rally, as rallyadapt.ts reads it
  /** the values a widget of the club can show: of the car on a stage, or of the event */
  const composeValues = (S: SF.TimingFrame, stage: boolean): Record<string, any> => rally().values({ type: stage ? 'textlane' : 'textrace' }, S as any); // prettier-ignore
  const api = { content, composeValues, contrast };
  root.Timing = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Timing: typeof TimingLib;
