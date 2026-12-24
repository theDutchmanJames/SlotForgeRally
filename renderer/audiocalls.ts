// What the Audio Set editor and the sound know of a call (announcer.ts): the values its sentences can use, its subject, and the numbers of a set.
const AudioCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const numeric = (v: unknown, fallback: number, lo: number, hi: number) =>
    v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(lo, Math.min(hi, Number(v)));
  const SETTINGS = {
    spokenDecimals: [2, 2, 3],
    queueAge: [12, 0, 120]
  };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  // what every call about a car can say of it (rallycalls.ts carVars), also when its own list does not name it
  const DRIVER = ['no', 'driver', 'name', 'nickname', 'callsign', 'team', 'car', 'class'];
  const variablesFor = (c: SF.AnnouncerCall | null | undefined) => [
    ...new Set([...(c?.vars || []), ...(c?.vars?.includes('driver') ? DRIVER : [])])
  ];
  const inspect = (
    text: string | null | undefined,
    c: SF.AnnouncerCall | null | undefined,
    vars: Record<string, unknown> | null | undefined
  ) => {
    const keys = [...new Set([...String(text || '').matchAll(/\{(\w+)\}/g)].map(m => m[1]))],
      allowed = variablesFor(c);
    return {
      unknown: keys.filter(k => !allowed.includes(k)),
      missing: keys.filter(k => allowed.includes(k) && vars && (vars[k] == null || (vars[k] === '' && k !== 'team')))
    };
  };
  const category = (c: SF.AnnouncerCall) => c.group || c.section!;
  const title = (c: SF.AnnouncerCall) => c.label!;
  const api = { SETTINGS, cleanSettings, DRIVER, variablesFor, inspect, category, title, numeric };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
