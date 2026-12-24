// The steps of a correction, as App Settings > Rally Director keeps them: the seconds of a penalty (a button for each in Run review) and the championship
// points the Director gives or takes. This file reads and cleans those lists. Pure: no page and no settings store, so it runs in the tests too.
const AdjustPadLib = (function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  'use strict';
  // id: the group; key: the setting that holds its values; whole: only whole numbers; places: decimals that are kept
  const GROUPS = [
    { id: 'time', key: 'padSeconds', defaults: [5, 10, 30], whole: false, places: 3 },
    { id: 'champ', key: 'padChamp', defaults: [1, 2, 5], whole: false, places: 2 }
  ];
  const LN = typeof module !== 'undefined' ? require!('./listnum.js') : root.ListNum; // (a decimal comma: 0,5 is half a second)
  const MAXV = 6,
    TOP = 100000;
  const byId = (id: string) => GROUPS.find(g => g.id === id) || null;
  const fmt = (v: number) => String(Math.round(Number(v) * 1000) / 1000);

  // One amount made usable: a positive number with the decimals of the group (whole groups: a whole number, at least 1). Anything else is null.
  function amount(g: NonNullable<ReturnType<typeof byId>>, v: unknown) {
    const x = typeof v === 'string' && v.trim() !== '' ? Number(v.trim()) : v;
    if (typeof x !== 'number' || !Number.isFinite(x) || x <= 0 || x > TOP) return null;
    const f = Math.pow(10, g.places),
      n = g.whole ? Math.round(x) : Math.round(x * f) / f;
    return n > 0 ? n : null;
  }
  // The text of a list ("1, 2, 5" - separated by commas, semicolons or spaces; a dot or a comma for decimals: "0.5" or "0,5") into numbers.
  const parse = (text: string | null) => LN.numbers(text);
  // Any list (from the settings, a field, a mistake) made into a good one: positive numbers, no doubles, smallest first, at most six. Nothing usable gives the standard list.
  function clean(id: string, list: unknown) {
    const g = byId(id);
    if (!g) return [];
    const items = typeof list === 'string' ? parse(list) : Array.isArray(list) ? list : [];
    const out = [...new Set<number>(items.map((v: string | number | null) => amount(g, v)).filter((v: number | null) => v !== null))]
      .sort((a, b) => a - b)
      .slice(0, MAXV);
    return out.length ? out : g.defaults.slice();
  }
  const valuesOf = (s: Record<string, unknown> | null | undefined, id: string) => {
    const g = byId(id);
    return g ? clean(id, s && s[g.key]) : [];
  };
  const listText = (list: number[]) => list.map(fmt).join(', ');
  const api = { GROUPS, MAXV, byId, amount, parse, clean, valuesOf, listText };
  root.AdjustPad = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AdjustPad: typeof AdjustPadLib;
