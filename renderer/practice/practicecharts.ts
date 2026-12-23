// The charts of the run history (SlotForge Rally), drawn as SVG from the numbers of practicefacts.ts: every run with the personal best as a step, the
// difference with the best run at every split, how far the runs of a setup lie apart, how often a time came up, and the sectors as a heatmap. Pure.
const PracticeChartsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const F: typeof PracticeFactsLib = node ? require!('./practicefacts.js') : root.PracticeFacts;
  const T: typeof HallTextLib = node ? require!('../hall/halltext.js') : root.HallText;
  type Row = SF.PracticeRow;
  type Spots = readonly SF.PracticeSpot[];
  const { esc } = T;
  // a setup keeps its colour in every chart; the last class is for all that come after
  const COLOURS = 6,
    MANY = 600;
  const toneOf = (setups: readonly string[], name: string) => 'pc-s' + Math.min(COLOURS, Math.max(0, setups.indexOf(name)));
  const n1 = (x: number) => Math.round(x * 10) / 10;
  const sec = (us: number, d = 2) => (us / 1e6).toFixed(d);
  const signed = (us: number, d = 2) => (us > 0 ? '+' : us < 0 ? '−' : '') + sec(Math.abs(us), d);

  /** round steps for an axis from lo to hi (µs), at most about `most` lines */
  function ticks(lo: number, hi: number, most = 6): number[] {
    const span = Math.max(1000, hi - lo);
    let step = 1000;
    for (const m of [1e4, 2e4, 5e4, 1e5, 2e5, 2.5e5, 5e5, 1e6, 2e6, 5e6, 1e7, 2e7, 5e7, 1e8, 2e8, 5e8, 1e9]) {
      step = m;
      if (span / m <= most) break;
    }
    const out: number[] = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi + 1; t += step) out.push(t);
    return out;
  }
  const digits = (l: readonly number[]) => (l.length > 1 && l[1] - l[0] < 1e5 ? 2 : l.length > 1 && l[1] - l[0] === 2.5e5 ? 2 : 1);
  const svg = (w: number, h: number, label: string, body: string) => `<svg viewBox="0 0 ${w} ${h}" class="pc" role="img" aria-label="${esc(label)}">${body}</svg>`; // prettier-ignore
  const text = (x: number, y: number, t: string, cls = '', anchor = '') => `<text x="${n1(x)}" y="${n1(y)}"${cls ? ` class="${cls}"` : ''}${anchor ? ` text-anchor="${anchor}"` : ''}>${esc(t)}</text>`; // prettier-ignore
  const line = (x1: number, y1: number, x2: number, y2: number, cls: string) => `<line x1="${n1(x1)}" y1="${n1(y1)}" x2="${n1(x2)}" y2="${n1(y2)}" class="${cls}"/>`; // prettier-ignore
  function grid(list: readonly number[], y: (us: number) => number, x1: number, x2: number, say: (us: number) => string) {
    return list.map(t => line(x1, y(t), x2, y(t), 'pc-grid') + text(x1 - 8, y(t) + 3.5, say(t), '', 'end')).join('');
  }

  /** every run in the order of time (a day is as wide as its runs), the personal best as a step and the stage record as a line. part: the personal best
   *  is a run that is not in this list */
  function trend(runs: readonly Row[], o: { recordUs: number | null; setups: readonly string[]; part?: boolean }): string {
    const W = 960,
      H = 250,
      L = 58,
      R = 20,
      top = 22,
      bottom = 30,
      all = [...runs].sort(F.oldFirst),
      ok = F.usable(all),
      off = all.filter(r => !r.counts);
    if (!ok.length) return '';
    const times = ok.map(r => r.shownUs!),
      s = F.spread(times)!,
      // (one very slow run must not press all others together: it is drawn at the top edge)
      cap = Math.max(s.median, Math.min(s.max, s.q3 + 3 * Math.max(50000, s.q3 - s.q1))),
      low = Math.min(s.min, o.recordUs !== null && s.min - o.recordUs < 4 * (cap - s.min + 1e5) ? o.recordUs : s.min),
      pad = Math.max(30000, (cap - low) * 0.12),
      lo = low - pad,
      hi = cap + pad,
      y = (us: number) => top + ((hi - Math.min(hi, us)) / (hi - lo)) * (H - top - bottom),
      x = (i: number) => (all.length === 1 ? (L + W - R) / 2 : L + 12 + (i / (all.length - 1)) * (W - L - R - 24)),
      grd = ticks(lo, hi, 6),
      d = digits(grd);
    let out = grid(grd, y, L, W - R, t => sec(t, d));
    // the days under it, as far as they fit
    let lastX = -99;
    all.forEach((r, i) => {
      if (i && F.dayOf(r.wall) === F.dayOf(all[i - 1].wall)) return;
      if (i) out += line(x(i - 0.5), top, x(i - 0.5), H - bottom, 'pc-day');
      if (x(i) - lastX < 62 || x(i) > W - 40) return;
      lastX = x(i);
      out += text(x(i), H - 10, T.day(F.dayOf(r.wall)), '', i ? 'start' : 'start');
    });
    // where another setup went on the car
    lastX = -999;
    ok.forEach((r, i) => {
      if (!i || r.setupName === ok[i - 1].setupName) return;
      const at = x(all.indexOf(r) - 0.5);
      out += line(at, top - 10, at, H - bottom, 'pc-swap');
      if (at - lastX > 130 && at < W - 130) out += text(at + 4, top - 2, (r.setupName || 'no setup') + ' →', 'pc-strong');
      lastX = at;
    });
    if (o.recordUs !== null && o.recordUs >= lo) out += line(L, y(o.recordUs), W - R, y(o.recordUs), 'pc-rec') + text(L + 6, y(o.recordUs) - 5, 'stage record ' + sec(o.recordUs), 'pc-gold'); // prettier-ignore
    let best: Row | null = null,
      path = '';
    all.forEach((r, i) => {
      if (!r.counts || r.shownUs === null) return;
      if (!best) path = `M${n1(x(i))} ${n1(y(r.shownUs))}`;
      else if (r.shownUs < best.shownUs!) path += `H${n1(x(i))}V${n1(y(r.shownUs))}`;
      else return;
      best = r;
    });
    const pb = best! as Row,
      end = all.length - 1;
    out += `<path d="${path}H${n1(x(end))}" class="pc-pb"/>`;
    // (thousands of dots lie on top of each other: they are drawn in one go per colour, without a text for each)
    const many = all.length > MANY,
      dots = new Map<string, Set<string>>(),
      without = new Set(off),
      under = out;
    out = '';
    all.forEach((r, i) => {
      if (many && r !== pb) {
        const cls = without.has(r) ? 'pc-off' : toneOf(o.setups, r.setupName);
        if (!dots.has(cls)) dots.set(cls, new Set());
        return void dots.get(cls)!.add(`M${Math.round(x(i))} ${Math.round(without.has(r) ? top - 6 : y(r.shownUs!))}h0`); // (one per place)
      }
      const slow = r.counts ? r.shownUs! > hi : true,
        say = `${T.day(F.dayOf(r.wall))} ${T.hm(r.wall)} · ${r.shownUs !== null ? sec(r.shownUs) : '–'}${r.counts ? '' : ' · does not count'}${r.setupName ? ' · ' + r.setupName : ''}${r.conditions ? ' · ' + r.conditions : ''}`;
      out += `<circle cx="${n1(x(i))}" cy="${n1(without.has(r) ? top - 6 : slow ? y(hi) : y(r.shownUs!))}" r="${r === pb ? 5 : 3.6}" class="${without.has(r) ? 'pc-off' : toneOf(o.setups, r.setupName)}${r === pb ? ' pc-best' : ''}"><title>${esc(say)}</title></circle>`; // prettier-ignore
    });
    out = under + [...dots].map(([cls, d]) => `<path d="${[...d].join('')}" class="pc-dots ${cls}"/>`).join('') + out;
    const px = x(all.indexOf(pb));
    out += text(
      px,
      y(pb.shownUs!) + 16,
      sec(pb.shownUs!) + (o.part ? ' best of these' : ' PB'),
      'pc-vio',
      px > W - 90 ? 'end' : px < L + 60 ? 'start' : 'middle'
    );
    return svg(W, H, `${T.plural(all.length, 'run')}, ${o.part ? 'the best of these' : 'personal best'} ${sec(pb.shownUs!)} seconds`, out);
  }

  /** the difference with the best run at the splits and the finish, for the last runs (of a loop: per lap) */
  function delta(spots: Spots, runs: readonly Row[], pb: Row): string {
    const W = 470,
      H = 220,
      L = 50,
      R = 14,
      top = 12,
      bottom = 26,
      // (at most four lines, the finish always: more cannot be told apart)
      cand = spots.length <= 4 ? spots : spots.filter(s => !s.key.includes('S')),
      keep = cand.length <= 4 ? cand : [cand[0], cand[Math.floor(cand.length / 3)], cand[Math.floor((cand.length * 2) / 3)], cand[cand.length - 1]], // prettier-ignore
      list = F.usable(runs).sort(F.oldFirst).slice(-12),
      at = (r: Row, key: string) => r.points?.find(p => p.key === key)?.cumUs ?? null,
      lines = keep.map(s => list.map(r => { const a = at(r, s.key), b = at(pb, s.key); return a === null || b === null ? null : a - b; })), // prettier-ignore
      flat = lines.flat().filter((v): v is number => v !== null);
    if (!flat.length || list.length < 2) return '';
    const lo = Math.min(-50000, ...flat),
      hi = Math.max(50000, ...flat),
      pad = (hi - lo) * 0.08,
      y = (us: number) => top + ((hi + pad - us) / (hi - lo + 2 * pad)) * (H - top - bottom),
      x = (i: number) => L + 8 + (i / (list.length - 1)) * (W - L - R - 16),
      grd = ticks(lo - pad, hi + pad, 6),
      d = digits(grd);
    let out = grid(grd, y, L, W - R, t => (t ? signed(t, d) : '0')) + line(L, y(0), W - R, y(0), 'pc-zero');
    list.forEach((_r, i) => {
      if (list.length > 7 && i % 2) return;
      out += text(x(i), H - 8, 'run ' + (i + 1), '', i ? 'middle' : 'start');
    });
    lines.forEach((l, k) => {
      const c = 'pc-l' + (k === lines.length - 1 ? 3 : k);
      let path = '',
        pen = false;
      l.forEach((v, i) => {
        if (v === null) return void (pen = false);
        path += `${pen ? 'L' : 'M'}${n1(x(i))} ${n1(y(v))}`;
        pen = true;
      });
      out += `<path d="${path}" class="pc-line ${c}"/>${l.map((v, i) => (v === null ? '' : `<circle cx="${n1(x(i))}" cy="${n1(y(v))}" r="2.8" class="pc-dot ${c}"><title>${esc(`${keep[k].label}: ${signed(v)} · ${T.day(F.dayOf(list[i].wall))} ${T.hm(list[i].wall)}`)}</title></circle>`)).join('')}`; // prettier-ignore
    });
    return svg(W, H, 'Difference with the best run at every split, the last runs', out) + `<ul class="pc-legend">${keep.map((s, k) => `<li><i class="pc-l${k === lines.length - 1 ? 3 : k}"></i>at ${esc(s.label.replace(/^[A-Z]/, c => c.toLowerCase()))}</li>`).join('')}</ul>`; // prettier-ignore
  }

  /** the middle half of the runs of a setup as a box, the median in it, the quickest and the slowest as the ends */
  function spread(groups: readonly { setup: string; runs: Row[] }[], o: { recordUs: number | null; setups: readonly string[] }): string {
    const list = groups.map(g => ({ setup: g.setup, s: F.spread(F.usable(g.runs).map(r => r.shownUs!)) })).filter((g): g is { setup: string; s: SF.PracticeSpread } => !!g.s).slice(-5); // prettier-ignore
    if (!list.length) return '';
    const W = 470,
      H = 220,
      L = 50,
      R = 14,
      top = 12,
      bottom = 26,
      // (the end of a long tail is cut off: the box is what matters)
      ends = list.map(g => ({ lo: g.s.min, hi: Math.min(g.s.max, g.s.q3 + 1.5 * Math.max(50000, g.s.q3 - g.s.q1)) })),
      min = Math.min(...ends.map(e => e.lo)),
      hi = Math.max(...ends.map(e => e.hi)),
      lo = o.recordUs !== null && min - o.recordUs < (hi - min + 1e5) * 1.5 ? Math.min(min, o.recordUs) : min,
      pad = Math.max(20000, (hi - lo) * 0.07),
      y = (us: number) => top + ((hi + pad - us) / (hi - lo + 2 * pad)) * (H - top - bottom),
      grd = ticks(lo - pad, hi + pad, 6),
      d = digits(grd),
      step = (W - L - R) / list.length;
    let out = grid(grd, y, L, W - R, t => sec(t, d));
    if (o.recordUs !== null && o.recordUs >= lo - pad) out += line(L, y(o.recordUs), W - R, y(o.recordUs), 'pc-rec');
    list.forEach((g, i) => {
      const cx = L + step * (i + 0.5) - 14,
        w = Math.min(64, step * 0.5),
        e = ends[i],
        c = toneOf(o.setups, g.setup);
      out += `<g class="pc-box ${c}">${line(cx, y(e.hi), cx, y(e.lo), 'pc-wh')}${line(cx - 13, y(e.hi), cx + 13, y(e.hi), 'pc-wh')}${line(cx - 13, y(e.lo), cx + 13, y(e.lo), 'pc-wh')}<rect x="${n1(cx - w / 2)}" y="${n1(y(g.s.q3))}" width="${n1(w)}" height="${n1(Math.max(2, y(g.s.q1) - y(g.s.q3)))}" rx="3"><title>${esc(`${g.setup || 'No setup'}: half of the runs between ${sec(g.s.q1)} and ${sec(g.s.q3)}`)}</title></rect></g>`; // prettier-ignore
      out += line(cx - w / 2, y(g.s.median), cx + w / 2, y(g.s.median), 'pc-med');
      const my = y(g.s.median) + 3.5,
        by = Math.max(my + 12, y(e.lo) + 3.5);
      out += text(cx + w / 2 + 6, my, sec(g.s.median)) + text(cx + w / 2 + 6, by, sec(g.s.min), 'pc-vio');
      const name = `${g.setup || 'no setup'}`,
        room = Math.max(6, Math.floor(step / 7) - 5);
      out += text(cx, H - 8, `${name.length > room ? name.slice(0, room - 1) + '…' : name} · ${g.s.n}`, 'pc-strong', 'middle');
    });
    return svg(W, H, 'How far the runs of every setup lie apart', out);
  }

  /** how often every time came up */
  function bars(times: readonly number[], tone: string): string {
    const list = F.bins(times);
    if (!list.length) return '';
    const W = 470,
      H = 220,
      L = 34,
      R = 10,
      top = 12,
      bottom = 26,
      max = Math.max(...list.map(b => b.n)),
      by = max <= 6 ? 1 : max <= 12 ? 2 : max <= 30 ? 5 : Math.ceil(max / 60) * 10,
      peak = Math.ceil(max / by) * by,
      y = (n: number) => top + ((peak - n) / peak) * (H - top - bottom),
      step = Math.min(70, (W - L - R) / list.length),
      left = L + 6,
      every = Math.ceil(list.length / 10);
    let out = '';
    for (let n = 0; n <= peak; n += by) out += line(L, y(n), W - R, y(n), 'pc-grid') + text(L - 7, y(n) + 3.5, String(n), '', 'end');
    list.forEach((b, i) => {
      const x = left + i * step;
      if (b.n) out += `<rect x="${n1(x)}" y="${n1(y(b.n))}" width="${n1(step - 6)}" height="${n1(y(0) - y(b.n))}" rx="3" class="pc-bar ${i ? tone : 'pc-first'}"><title>${esc(`${T.plural(b.n, 'run')} from ${sec(b.fromUs)}`)}</title></rect>`; // prettier-ignore
      if (i % every === 0) out += text(x + (step - 6) / 2, H - 8, sec(b.fromUs, 1), '', 'middle');
    });
    return svg(W, H, 'How often each time came up', out);
  }

  /** the sector times of the last runs, coloured by how far they are from the best sector */
  function heat(spots: Spots, runs: readonly Row[], best: readonly (number | null)[], numberOf: Map<Row, number>): string {
    // (a loop with many points: whole laps)
    const laps = spots.length > 6 ? spots.filter(s => !s.key.includes('S')) : spots,
      show = laps.slice(0, 8),
      list = [...runs].filter(r => r.points?.length).sort((a, b) => F.oldFirst(b, a)).slice(0, 10), // prettier-ignore
      own = laps === spots ? best : F.bestSectors(laps, runs).us,
      short = (s: SF.PracticeSpot) => (s.key === 'F' ? 'Finish' : /^Split (\d)$/.test(s.label) ? s.label.replace('Split ', 'S') : s.label);
    if (!list.length) return '';
    const rows = F.heat(laps, list, own),
      head = show.map((s, i) => `<th scope="col">${esc(laps === spots ? `${i ? short(show[i - 1]) : 'Start'} → ${short(s)}` : s.key === 'F' ? 'Last lap' : s.label)}</th>`).join(''); // prettier-ignore
    return `<div class="rq-scroll"><table class="pc-heat"><thead><tr><th scope="col">Day · run</th>${head}<th scope="col">Total</th></tr></thead><tbody>${rows
      .map(
        h =>
          `<tr><th scope="row">${esc(T.day(F.dayOf(h.run.wall)))} · ${numberOf.get(h.run) ?? ''}</th>${h.cells
            .slice(0, show.length)
            .map(
              c =>
                `<td class="pc-h-${c.tone || 'none'}">${c.us === null ? '–' : sec(c.us)}${c.tone === 'best' ? '<span class="pr-sr"> best</span>' : ''}</td>`
            )
            .join('')}<td><b>${h.run.shownUs !== null ? sec(h.run.shownUs) : '–'}</b></td></tr>`
      ) // prettier-ignore
      .join('')}</tbody></table></div>`;
  }

  // ---- the sentence under a chart: what it says, in words ----
  function sayTrend(runs: readonly Row[], part = false): string {
    const g = F.bySetup(F.usable(runs)).filter(x => x.runs.length >= 3);
    if (g.length < 2)
      return part
        ? 'Every run of this choice, with the best of them as a step. Your personal best is not one of these.'
        : 'Every run, with your personal best as a step.';
    const [a, b] = g.slice(-2),
      sa = F.spread(a.runs.map(r => r.shownUs!))!,
      sb = F.spread(b.runs.map(r => r.shownUs!))!,
      off = sb.median - sa.median,
      closer = sb.q3 - sb.q1 < sa.q3 - sa.q1;
    if (Math.abs(off) < 10000) return `${b.setup || 'Without a setup'} is as quick as ${a.setup || 'no setup'} so far.`;
    return `Since ${b.setup || 'no setup'} (${T.day(F.dayOf(b.first))}) the runs sit about ${sec(Math.abs(off))} s ${off < 0 ? 'lower' : 'higher'}${closer ? ' and closer together' : ''}.`;
  }
  function sayDelta(spots: Spots, runs: readonly Row[], pb: Row): string {
    const w = F.weakest(spots, F.usable(runs).sort(F.oldFirst).slice(-12).filter(r => r !== pb), pb.points || []); // prettier-ignore
    return w ? `Where a run loses time against the PB run. ${w.i ? spots[w.i - 1].label : 'Start'} → ${spots[w.i].label.toLowerCase()} costs the most: ${sec(w.us)} s on average.` : 'Where a run loses time against the PB run.'; // prettier-ignore
  }
  function saySpread(runs: readonly Row[]): string {
    const g = F.bySetup(F.usable(runs)).filter(x => x.runs.length >= 3).map(x => ({ setup: x.setup || 'No setup', s: F.spread(x.runs.map(r => r.shownUs!))! })); // prettier-ignore
    if (g.length < 2) return 'With runs in two setups you see here which one is quicker, and which one is steadier.';
    const quick = [...g].sort((a, b) => a.s.median - b.s.median)[0],
      wide = (x: SF.PracticeSpread) => x.q3 - x.q1,
      steady = [...g].sort((a, b) => wide(a.s) - wide(b.s))[0];
    return quick === steady
      ? `${quick.setup}: quicker and steadier than the rest.`
      : `${quick.setup} is quicker, ${steady.setup} is steadier.`;
  }

  const api = { ticks, toneOf, trend, delta, spread, bars, heat, sayTrend, sayDelta, saySpread, sec, signed };
  root.PracticeCharts = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PracticeCharts: typeof PracticeChartsLib;
