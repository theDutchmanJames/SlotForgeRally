// Progress of a driver (SlotForge Rally, Database): the best and the average time per month on every stage, in rallies and in practice apart, from the runs
// themselves (rallyProgress), of one car, one class or all cars. Only times on the stage as it is now are compared. HTML only: librarypages.ts reads the rows and draws the card.
const LibraryProgressLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const L: typeof LibraryLookLib = node ? require!('./librarylook.js') : root.LibraryLook;
  const { esc } = L;
  type Row = SF.RallyProgressRow;
  type Sum = Pick<Row, 'bestUs' | 'avgUs' | 'runs'>;
  interface Month {
    month: string;
    event: Sum | null;
    practice: Sum | null;
  }
  interface Stage {
    id: string;
    variant: string;
    name: string;
    runs: number;
    /** the cars that drove it (their ids) */
    cars: Set<string>;
    /** the newest first */
    months: Month[];
  }
  const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthText = (m: string) => `${NAMES[Number(m.slice(5)) - 1] || ''} ${m.slice(0, 4)}`;
  const best = (m: Month) => Math.min(m.event?.bestUs ?? Infinity, m.practice?.bestUs ?? Infinity);

  const add = (a: Sum | null, b: Sum): Sum => {
    const runs = (a?.runs || 0) + b.runs;
    return {
      runs,
      bestUs: Math.min(a?.bestUs ?? Infinity, b.bestUs),
      avgUs: Math.round(((a?.avgUs || 0) * (a?.runs || 0) + b.avgUs * b.runs) / runs)
    };
  };
  /** what can be chosen: '' all cars, 'car:<id>' or 'class:<id>' */
  const chosen = (r: Row, pick: string) => !pick || pick === 'car:' + r.carId || pick === 'class:' + r.classId;
  /** the stages with the most runs first */
  function stages(rows: readonly Row[], pick = ''): Stage[] {
    const by = new Map<string, Stage>();
    for (const r of rows) {
      if (!r.now || !chosen(r, pick)) continue;
      const key = r.stageId + '|' + r.variant,
        s = by.get(key) || { id: r.stageId, variant: r.variant, name: r.stageName, runs: 0, cars: new Set(), months: [] };
      by.set(key, s);
      s.runs += r.runs;
      s.cars.add(r.carId);
      let m = s.months.find(x => x.month === r.month);
      if (!m) s.months.push((m = { month: r.month, event: null, practice: null }));
      m[r.context] = add(m[r.context], r);
    }
    for (const s of by.values()) s.months.sort((a, b) => (a.month < b.month ? 1 : -1));
    return [...by.values()].sort((a, b) => b.runs - a.runs || a.name.localeCompare(b.name));
  }
  /** how much faster the best of the newest month is than that of the month before it with runs, in µs; null: only one month */
  const change = (s: Stage): number | null => (s.months.length < 2 ? null : best(s.months[1]) - best(s.months[0]));
  const said = (us: number | null) =>
    us === null ? 'one month so far' : us === 0 ? 'as fast as the month before' : `${(Math.abs(us) / 1e6).toFixed(2)} s ${us > 0 ? 'faster' : 'slower'} than the month before`; // prettier-ignore

  interface Look {
    /** the name of a stage */
    name: (id: string, was: string) => string;
    /** the way it is driven now */
    now: (id: string) => string;
  }
  const list = (rows: readonly Row[], key: 'car' | 'class') =>
    [...new Map(rows.filter(r => r.now && r[`${key}Id`]).map(r => [r[`${key}Id`], r[`${key}Name`]])).entries()].sort((a, b) =>
      a[1].localeCompare(b[1])
    );
  /** the box on the card of a driver: what to look at, and under it the tables (body) */
  function html(rows: readonly Row[], o: Look): string {
    const cars = list(rows, 'car'),
      classes = list(rows, 'class'),
      group = (label: string, key: string, all: [string, string][]) =>
        `<optgroup label="${label}">${all.map(([id, name]) => `<option value="${key}:${esc(id)}">${esc(name)}</option>`).join('')}</optgroup>`;
    if (!cars.length) return '';
    const choice = cars.length < 2 ? '' : `<label class="lib-pick">Times of <select data-progress>${`<option value="">All cars</option>`}${group('Cars', 'car', cars)}${classes.length > 1 ? group('Classes', 'class', classes) : ''}</select></label>`; // prettier-ignore
    return `${choice}<div data-progress-of>${body(rows, '', o)}</div>`;
  }
  function body(rows: readonly Row[], pick: string, o: Look): string {
    const all = stages(rows, pick),
      mixed = new Set(all.flatMap(s => [...s.cars])).size > 1;
    const cell = (r: Sum | null) => `<td class="lib-n">${L.time(r?.bestUs)}</td><td class="lib-n">${L.time(r?.avgUs)}</td><td class="lib-n">${r ? r.runs : '–'}</td>`; // prettier-ignore
    const one = (s: Stage, i: number) =>
      `<details class="lib-prog"${i ? '' : ' open'}><summary><b>${esc(o.name(s.id, s.name))}</b>${s.variant === o.now(s.id) ? '' : `<small>${esc(L.variantText(s.variant))}</small>`}<span>${esc(!pick && s.cars.size > 1 ? 'several cars' : said(change(s)))}</span></summary><div class="lib-scroll"><table class="lib-t"><thead><tr><th rowspan="2">Month</th><th colspan="3">Rallies</th><th colspan="3">Practice</th></tr><tr>${'<th class="lib-n">Best</th><th class="lib-n">Average</th><th class="lib-n">Runs</th>'.repeat(2)}</tr></thead><tbody>${s.months.map(m => `<tr><td>${esc(monthText(m.month))}</td>${cell(m.event)}${cell(m.practice)}</tr>`).join('')}</tbody></table></div></details>`; // prettier-ignore
    return all.map(one).join('') + (mixed ? `<p class="lib-mixed">${pick ? 'The cars of this class are mixed' : 'All cars are mixed'}: a month with a slower car looks slower. Choose ${pick ? 'one car' : 'a car or a class'} to see the progress.</p>` : ''); // prettier-ignore
  }

  const api = { stages, change, said, monthText, html, body };
  root.LibraryProgress = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var LibraryProgress: typeof LibraryProgressLib;
