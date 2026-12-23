// Additional chart adapters. Pure statistics; live motion only changes marker attributes.
(function (root: any) {
  // any: the page's window or Node's globalThis: its modules are read by name
  const styles = ['track', 'box', 'hist', 'position', 'heat'];
  const esc = (s: string | number | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const quantile = (sorted: number[], p: number) => {
    if (!sorted.length) return null;
    const n = (sorted.length - 1) * p,
      i = Math.floor(n);
    return sorted[i] + (sorted[Math.ceil(n)] - sorted[i]) * (n - i);
  };
  function spread(values: number[], whisker?: string) {
    const a = values.slice().sort((a: number, b: number) => a - b);
    if (!a.length) return null;
    const q1 = quantile(a, 0.25)!,
      q3 = quantile(a, 0.75)!,
      med = quantile(a, 0.5)!,
      iqr = q3 - q1;
    const inside = whisker === 'iqr' ? a.filter((v: number) => v >= q1 - 1.5 * iqr && v <= q3 + 1.5 * iqr) : a;
    return {
      min: inside[0],
      max: inside.at(-1)!,
      q1,
      q3,
      median: med,
      n: a.length,
      outliers: whisker === 'iqr' ? a.filter((v: number) => v < inside[0] || v > inside.at(-1)!) : []
    };
  }
  function histogram(groups: number[][], width: number) {
    let lo = Infinity,
      hi = -Infinity;
    groups.forEach((a: number[]) =>
      a.forEach((v: number) => {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      })
    );
    if (!Number.isFinite(lo)) return { start: 0, width, counts: groups.map(() => []), size: 0 };
    // Pathological slow laps must not allocate millions of buckets.
    let step = width;
    if ((hi - lo) / step > 80) step = Math.ceil((hi - lo) / 80 / width) * width;
    const start = Math.floor(lo / step + 1e-9) * step,
      size = Math.max(1, Math.floor((hi - start) / step + 1e-9) + 1);
    return {
      start,
      width: step,
      size,
      counts: groups.map((a: number[]) => {
        const bins = Array(size).fill(0);
        a.forEach((v: number) => bins[Math.min(size - 1, Math.max(0, Math.floor((v - start) / step + 1e-9)))]++);
        return bins;
      })
    };
  }
  function eligible(c: SF.ChartCar, pits = false) {
    const no = new Set([...(c.invalid || []), ...(c.removed || []), ...(c.redLaps || []), ...(!pits ? c.pitLaps || [] : [])]);
    return (c.laps || []).filter((v: number, i: number) => v > 0 && Number.isFinite(v) && !no.has(i) && !c.bad?.[i]);
  }
  function model(d: SF.ChartExtraDesign, series: SF.ChartSeries[], cars: SF.ChartCar[], S: SF.ChartExtraState) {
    const samples = series.map((s: SF.ChartSeries) =>
      s.points.filter((p: SF.ChartPoint) => p.value !== null).map((p: SF.ChartPoint) => p.value as number)
    );
    if (d.style === 'box') return { spreads: samples.map((a: number[]) => spread(a, d.whisker)) };
    if (d.style === 'hist') return { histogram: histogram(samples, Number(d.bin)) };
    if (d.style === 'heat' && S.rallyChart) return { baselines: [], stageBests: S.stageBests || [] }; // (every stage has its own length)
    if (d.style === 'heat')
      return {
        baselines: samples.map((a: number[], _i: number) =>
          d.heatReference === 'track'
            ? Number(S.track?.targetLap) > 0
              ? Number(S.track!.targetLap)
              : null
            : quantile(
                a.slice().sort((a: number, b: number) => a - b),
                0.5
              )
        )
      };
    if (d.style === 'position' && S.rallyChart) return { through: through(cars, d, S.places, d.count != null && d.drivers === 'class' && d.placeIn === 'class' ? S.chartClass : undefined) }; // prettier-ignore
    if (d.style === 'position') return { positions: positions(cars, d.history) };
    if (d.style === 'track') {
      return {
        track: cars.map((c: SF.ChartCar) => {
          const a = eligible(c, d.pits).slice(-5),
            p = c.profile;
          let ms =
            d.pace === 'track'
              ? Number(S.track?.targetLap) * 1000
              : d.pace === 'last'
                ? a.at(-1)
                : d.pace === 'average'
                  ? a.reduce((s: number, v: number) => s + v, 0) / a.length
                  : quantile(
                      a.slice().sort((a: number, b: number) => a - b),
                      0.5
                    );
          if (c.virtualRival && p) {
            const V = typeof module !== 'undefined' ? require!('./virtualrival.js') : root.VirtualRival;
            const seq = V.sequence(p),
              n = c.laps.length;
            ms =
              seq[n]?.time ??
              (p.end === 'repeat' ? seq[n % seq.length]?.time : p.end === 'reference' ? (p.reference * 1000 * 100) / p.speed : null);
          }
          const track: { lane: number; ms: number | null; preview?: ReturnType<typeof progress> } = {
            lane: c.lane,
            ms: typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null
          };
          if (S.preview) track.preview = progress(track, c, S, d);
          return track;
        })
      };
    }
    return {};
  }
  // The engine's total contains the formation-lap offset; subtracting lap
  // durations recovers each crossing on the paused-time-free race clock.
  // This is recorded lap-count order, deliberately not a reconstructed verdict.
  function positions(cars: SF.ChartCar[], history: string) {
    const events: { i: number; time: number; n: number }[] = [],
      counts = cars.map(() => 0),
      last = cars.map(() => Infinity),
      rows = cars.map((): SF.ChartStep[] => []);
    cars.forEach((c: SF.ChartCar, i: number) => {
      if (c.comparisonOnly) return;
      let time = Math.max(0, (Number(c.total) || 0) - (c.laps || []).reduce((s: number, v: number) => s + v, 0));
      (c.laps || []).forEach((ms: number, n: number) => {
        time += ms;
        if (Number.isFinite(time)) events.push({ i, time: time / 1000, n: n + 1 });
      });
    });
    events.sort((a, b) => a.time - b.time || a.i - b.i);
    const limit = history === 'all' ? Infinity : Number(history) * Math.max(1, cars.length),
      from = Math.max(0, events.length - limit);
    let end = 0;
    for (let k = 0; k < events.length;) {
      const at = events[k].time;
      let next = k;
      while (next < events.length && events[next].time === at) {
        const e = events[next++];
        counts[e.i] = e.n;
        last[e.i] = at;
      }
      if (next > from) {
        const order = cars
          .map((_: SF.ChartCar, i: number) => i)
          .filter((i: number) => !cars[i].comparisonOnly)
          .sort((a: number, b: number) => counts[b] - counts[a] || last[a] - last[b] || a - b);
        order.forEach((i: number, r: number) => {
          if (!rows[i].length || rows[i].at(-1)!.rank !== r + 1) rows[i].push({ time: at, rank: r + 1 });
        });
        end = at;
      }
      k = next;
    }
    rows.forEach((row: SF.ChartStep[]) => {
      if (row.length && row.at(-1)!.time < end) row.push({ time: end, rank: row.at(-1)!.rank });
    });
    return { rows, start: Math.min(...rows.map((r: SF.ChartStep[]) => r[0]?.time ?? Infinity)), end };
  }
  // A rally: the places after every slot or stage, as the standings worked them out (rally/standings.ts history). Nothing is ranked here.
  // (members: the cars of one class. Their places in it are the same order without the other cars, so nothing is ranked for a class either)
  const within = (p: SF.RallyPlacePoint, members: readonly string[]): SF.RallyPlacePoint => {
    const here = members.filter(id => p.at[id] !== undefined);
    return {
      ...p,
      at: Object.fromEntries(here.map(id => [id, 1 + here.filter(x => p.at[x] < p.at[id]).length])),
      blocks: p.blocks.map(([id, above]) => [id, here.filter(x => p.at[x] <= above).length])
    };
  };
  function through(cars: SF.ChartCar[], d: SF.ChartExtraDesign, P: SF.RallyPlaces | undefined, members?: readonly string[]) {
    const byStage = d.places === 'stage' && !!P?.stage,
      all = (byStage ? P!.stage! : P?.slot) || [],
      some = d.history === 'all' ? all : all.slice(-Number(d.history)),
      points = members ? some.map(p => within(p, members)) : some;
    return {
      unit: byStage || (P && P.by !== 'slot') ? 'Stage' : 'Slot',
      points,
      rows: cars.map(c => points.map(p => p.at[c.driverId!] ?? null)),
      last: Math.max(1, ...points.flatMap(p => Object.values(p.at)))
    };
  }
  /** a chart of a rally without anything to show: when it starts */
  const starts = (m: { places?: SF.RallyPlaces; d: { places?: string } }, position = false): string => {
    if (!position) return 'This chart starts when the first cars have a time';
    if (m.d.places === 'stage' && m.places?.by === 'slot') return 'This chart starts when every car has finished stage 1';
    return `This chart starts when every ${m.places?.by === 'slot' ? 'group has finished its first slot' : m.places?.by === 'group' ? 'group has finished a stage' : 'car has finished a stage'}`; // prettier-ignore
  };
  function thinSteps(row: SF.ChartStep[], pixels: number) {
    const step = Math.max(1, Math.ceil(row.length / Math.max(1, pixels))),
      out: SF.ChartStep[] = [];
    for (let i = 0; i < row.length; i += step) {
      const end = Math.min(row.length, i + step);
      let low = i,
        high = i;
      for (let j = i + 1; j < end; j++) {
        if (row[j].rank < row[low].rank) low = j;
        if (row[j].rank > row[high].rank) high = j;
      }
      [...new Set([i, low, high, end - 1])].sort((a, b) => a - b).forEach(j => out.push(row[j]));
    }
    return out;
  }
  function progress(track: { ms: number | null }, c: SF.ChartCar | undefined, S: SF.ChartExtraState, d: { motion?: string }) {
    if (!c) return { p: 0, state: 'Unavailable' };
    if (c.dq || c.retired) return { p: 0, state: c.dq ? 'DQ' : 'Retired' };
    if (c.done) return { p: 0, state: 'Finished' };
    if (S.eng.status === 'ready' || (!c.virtualRival && c.started === false)) return { p: 0, state: 'Waiting for start' };
    if (c.blockAt != null || c.pitHold) return { p: 0, state: 'In pits' };
    if (!track.ms) return { p: 0, state: 'No pace reference' };
    if (d.motion === '0') return { p: 0, state: 'Crossings only' };
    const ms = c.virtualRival
      ? Math.max(0, S.eng.elapsed(S.now) - c.total)
      : Math.max(0, S.eng.status === 'finished' ? S.eng.endAt - c.last : S.eng.lapElapsed(S.eng.cars.indexOf(c), S.now));
    return {
      p: Math.min(0.96, ms / track.ms),
      state:
        S.eng.status === 'finished'
          ? 'Stopped'
          : ms >= track.ms
            ? 'Awaiting crossing'
            : S.eng.status === 'paused'
              ? 'Paused'
              : c.virtualRival
                ? 'Replay'
                : 'Estimated'
    };
  }
  function geometry(w: number, h: number, i: number, n: number) {
    // Keep an oval even in tall/narrow cards; never let the semicircles overlap.
    const outer = Math.max(12, Math.min((h - 24) / 2, (w - 24) / 4)),
      gap = Math.min(12, Math.max(0, (outer - 26) / Math.max(1, n - 1))),
      inset = 12 + i * gap,
      r = outer - i * gap;
    return { left: inset + r, right: w - inset - r, top: h / 2 - r, r, cy: h / 2 };
  }
  function point(g: ReturnType<typeof geometry>, p: number, direction: string) {
    const { left, right, top, r, cy } = g,
      straight = Math.max(0, right - left),
      length = 2 * straight + 2 * Math.PI * r;
    let s = (((((direction === 'ccw' ? -p : p) % 1) + 1) % 1) * length + straight / 2) % length;
    if (s < straight) return { x: left + s, y: top, angle: 0 };
    s -= straight;
    if (s < Math.PI * r) {
      const a = -Math.PI / 2 + s / r;
      return { x: right + Math.cos(a) * r, y: cy + Math.sin(a) * r, angle: ((s / r) * 180) / Math.PI };
    }
    s -= Math.PI * r;
    if (s < straight) return { x: right - s, y: cy + r, angle: 180 };
    s -= straight;
    const a = Math.PI / 2 + s / r;
    return { x: left + Math.cos(a) * r, y: cy + Math.sin(a) * r, angle: 180 + ((s / r) * 180) / Math.PI };
  }
  const text = (x: number, y: number, v: string | number, anchor = 'start', attrs = '') =>
    `<text x="${x}" y="${y}" text-anchor="${anchor}" ${attrs}>${esc(v)}</text>`;
  const line = (x1: number, y1: number, x2: number, y2: number, attrs = 'class="chart-grid"') =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${attrs}/>`;
  const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
  // ---- the numbers at the end of the lines ----
  const LABEL = 13, // the height of one, and the room for them beside the lines
    ENDS = 46;
  type End = { x: number; y: number; color: string; text: string };
  /** where the labels go: each as near to its line as the others allow, `gap` apart, between lo and hi; the same order as the lines */
  function spreadOut(at: number[], gap: number, lo: number, hi: number): number[] {
    const order = at.map((_, i) => i).sort((a, b) => at[a] - at[b] || a - b),
      groups: { n: number; mid: number }[] = [];
    for (const i of order) {
      let g = { n: 1, mid: at[i] };
      for (let p = groups.at(-1); p && g.mid - p.mid < ((g.n + p.n) * gap) / 2; p = groups.at(-1)) {
        groups.pop();
        g = { n: g.n + p.n, mid: (g.mid * g.n + p.mid * p.n) / (g.n + p.n) };
      }
      const half = ((g.n - 1) * gap) / 2;
      g.mid = Math.max(lo + half, Math.min(hi - half, g.mid));
      groups.push(g);
    }
    // (one that the edge pushed back can stand in the one before it: once down and once up again)
    const y = groups.flatMap(g => Array.from({ length: g.n }, (_, j) => g.mid + (j - (g.n - 1) / 2) * gap));
    for (let j = 0; j < y.length; j++) y[j] = Math.max(y[j], j ? y[j - 1] + gap : lo);
    for (let j = y.length - 1; j >= 0; j--) y[j] = Math.min(y[j], j < y.length - 1 ? y[j + 1] - gap : hi);
    const out: number[] = [];
    order.forEach((i, j) => (out[i] = y[j]));
    return out;
  }
  function ends(list: End[], x: number, lo: number, hi: number): string {
    const ys = spreadOut(list.map(e => e.y), LABEL, lo, hi); // prettier-ignore
    return list
      .map(
        (e, i) =>
          `<path d="M${(e.x + 4).toFixed(1)} ${e.y.toFixed(1)}L${x + 5} ${e.y.toFixed(1)}L${x + 13} ${ys[i].toFixed(1)}" fill="none" stroke="${e.color}" stroke-opacity="${e.x < x - 1 ? 0.35 : 0.8}"/><rect x="${x + 14}" y="${(ys[i] - 4).toFixed(1)}" width="4" height="8" fill="${e.color}"/><text x="${x + 21}" y="${(ys[i] + 4).toFixed(1)}" class="chart-end">${esc(e.text)}</text>`
      ) // prettier-ignore
      .join('');
  }
  /** what model() made for every car, for the first n of them only */
  function first(m: any, n: number) {
    // any: a chart's model (see html)
    return {
      ...(m.spreads ? { spreads: m.spreads.slice(0, n) } : {}),
      ...(m.histogram ? { histogram: { ...m.histogram, counts: m.histogram.counts.slice(0, n) } } : {}),
      ...(m.through ? { through: { ...m.through, rows: m.through.rows.slice(0, n) } } : {})
    };
  }
  function html(m: any, w: number, h: number) {
    // any: the chart's model (model(), with the chart widget's d, series, from and last), read by style
    const { d, series } = m,
      n = series.length,
      legendRows = d.legend ? Math.ceil(n / Math.max(1, Math.floor(w / 130))) : 0,
      H = h - 28 - legendRows * 22 - (m.say ? 22 : 0),
      numbered = m.rally && d.count !== null && d.style === 'position';
    const empty = (s: string) => `<div class="race-chart-empty">${esc(s)}</div>`;
    if (H < 110 || (['box', 'hist', 'heat'].includes(d.style) && H < 70 + n * (d.style === 'hist' ? 52 : 24)))
      return empty('Enlarge chart or select fewer drivers');
    const L = d.style === 'position' ? 42 : Math.min(82, w * 0.23),
      R = d.style === 'box' && w >= 480 ? 88 : numbered ? ENDS : 16,
      T = 26,
      B = H - 30,
      P = w - L - R,
      parts = [];
    let note = '';
    const values = series.flatMap((s: SF.ChartSeries) =>
      s.points.filter((p: SF.ChartPoint) => p.value !== null).map((p: SF.ChartPoint) => p.value)
    );
    if (!values.length && !['track', 'position'].includes(d.style))
      return empty(m.rally ? starts(m) : 'Waiting for eligible completed laps');
    const LAPS = m.rally ? 'stages' : 'laps';
    const axis = (lo: number, hi: number) => {
      [0, 0.5, 1].forEach(k => {
        const x = L + k * P;
        parts.push(line(x, T, x, B), text(x, B + 19, (lo + k * (hi - lo)).toFixed(2), 'middle'));
      });
    };
    if (d.style === 'track') {
      if (H < 100 + n * 9 || w < 180 + n * 14) return empty('Enlarge Live Track or select fewer drivers');
      series.forEach((s: SF.ChartSeries, i: number) => {
        const g = geometry(w, H, i, n),
          q = point(g, m.track[i]?.preview?.p || 0, d.direction);
        parts.push(
          `<path d="M${g.left} ${g.top}H${g.right}a${g.r} ${g.r} 0 0 1 0 ${g.r * 2}H${g.left}a${g.r} ${g.r} 0 0 1 0 ${-g.r * 2}" fill="none" stroke="${s.color}" stroke-opacity=".65" stroke-width="2"/>`
        );
        parts.push(
          `<g data-track-marker="${i}" transform="translate(${q.x} ${q.y}) rotate(${q.angle})"><rect x="-9" y="-5" width="18" height="10" rx="3" fill="${s.color}" stroke="var(--bg)" stroke-width="2"/><title>${esc(s.name)} · waiting</title></g>`
        );
      });
      parts.push(
        line(
          w / 2,
          geometry(w, H, 0, n).top - 5,
          w / 2,
          geometry(w, H, n - 1, n).top + 8,
          'stroke="currentColor" stroke-width="3" stroke-dasharray="3 3"'
        ),
        text(w / 2, H / 2 - 5, 'START / FINISH', 'middle'),
        text(w / 2, H / 2 + 14, d.direction === 'cw' ? 'Clockwise →' : '← Counterclockwise', 'middle')
      );
      note = 'Estimated positions · only crossings count laps';
    } else if (d.style === 'box') {
      let lo = Infinity,
        hi = -Infinity;
      values.forEach((v: number) => {
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      });
      const pad = Math.max(0.05, (hi - lo) * 0.05);
      lo -= pad;
      hi += pad;
      const x = (v: number) => L + ((v - lo) / (hi - lo)) * P;
      axis(lo, hi);
      m.spreads.forEach((a: ReturnType<typeof spread>, i: number) => {
        const y = T + ((i + 0.5) * (B - T)) / n,
          s = series[i];
        parts.push(text(3, y + 4, short(s.name, Math.floor(L / 7))));
        if (!a) {
          parts.push(text(L, y + 4, m.rally ? 'No time yet' : 'No eligible laps'));
          return;
        }
        if (w >= 480) parts.push(text(w - 3, y + 4, a.median.toFixed(3) + ' s', 'end'));
        parts.push(
          line(x(a.min), y, x(a.max), y, `stroke="${s.color}" stroke-width="2"`),
          `<rect x="${x(a.q1)}" y="${y - 8}" width="${Math.max(2, x(a.q3) - x(a.q1))}" height="16" rx="3" fill="${s.color}" fill-opacity=".45"><title>${esc(s.name)}: median ${a.median.toFixed(3)} s; middle 50% ${a.q1.toFixed(3)}–${a.q3.toFixed(3)}; ${a.n} ${LAPS}</title></rect>`,
          line(x(a.median), y - 11, x(a.median), y + 11, `stroke="${s.color}" stroke-width="2"`)
        );
        [...new Map(a.outliers.map((v: number): [number, number] => [Math.round(x(v)), v])).values()].forEach((v: number) =>
          parts.push(`<circle cx="${x(v)}" cy="${y}" r="3" fill="${s.color}"><title>Outlier: ${v.toFixed(3)} s (included)</title></circle>`)
        );
      });
      note = `Seconds · median / middle 50% · ${d.whisker === 'iqr' ? '1.5 × IQR whiskers; dots are outliers' : 'fastest–slowest whiskers'}`;
    } else if (d.style === 'hist') {
      const g = m.histogram,
        rows = g.counts.map((a: number[]) => {
          const total = a.reduce((x: number, y: number) => x + y, 0);
          return a.map((v: number) => (d.frequency === 'percent' ? (total ? (100 * v) / total : 0) : v));
        });
      let max = 1;
      rows.forEach((a: number[]) => a.forEach((v: number) => (max = Math.max(max, v))));
      axis(g.start, g.start + g.size * g.width);
      rows.forEach((a: number[], i: number) => {
        const row = (B - T) / n,
          y = T + (i + 1) * row - 5,
          s = series[i];
        parts.push(
          text(3, y - row / 2 + 4, short(s.name, Math.floor(L / 7))),
          line(L, y, L + P, y),
          text(L, y - row + 13, `0–${max.toFixed(d.frequency === 'percent' ? 1 : 0)}${d.frequency === 'percent' ? '%' : ' ' + LAPS}`)
        );
        a.forEach((v: number, k: number) => {
          const height = (v / max) * Math.max(5, row - 22);
          parts.push(
            `<rect x="${L + (k * P) / g.size}" y="${y - height}" width="${Math.max(0.2, P / g.size - 1)}" height="${height}" fill="${s.color}" fill-opacity=".8"><title>${(g.start + k * g.width).toFixed(3)} to ${(g.start + (k + 1) * g.width).toFixed(3)} s: ${g.counts[i][k]} ${LAPS}${d.frequency === 'percent' ? ' (' + v.toFixed(1) + '%)' : ''}</title></rect>`
          );
        });
      });
      note = `Shared axes from zero · ${g.width.toFixed(2)} s bins${g.width > Number(d.bin) ? ' (widened for range)' : ''}`;
    } else if (d.style === 'heat') {
      const columns = Math.max(1, Math.floor(P / (d.labels ? 52 : 18))),
        from = Math.max(m.from, m.last - columns + 1),
        count = Math.max(1, m.last - from + 1),
        cell = P / count;
      let span = 0.05;
      const baseOf = (i: number, lap: number): number | null => (m.stageBests ? m.stageBests[lap - 1] : m.baselines[i]) ?? null;
      series.forEach((s: SF.ChartSeries, i: number) =>
        s.points.forEach((p: SF.ChartPoint) => {
          const b = baseOf(i, p.lap);
          if (p.lap >= from && p.value !== null && b) span = Math.max(span, Math.abs(p.value - b));
        })
      );
      series.forEach((s: SF.ChartSeries, i: number) => {
        const y = T + (i * (B - T)) / n,
          hh = (B - T) / n - 3;
        parts.push(text(3, y + hh / 2 + 4, short(s.name, Math.floor(L / 7))));
        for (let lap = from; lap <= m.last; lap++) {
          const p = s.points[lap - m.from],
            v = p?.value,
            base = baseOf(i, lap),
            x = L + (lap - from) * cell,
            diff = v != null && base ? v - base : null;
          const fill = diff === null ? 'var(--line)' : diff < 0 ? '#289cc8' : '#e1a345',
            opacity = diff === null ? 0.45 : 0.14 + (0.72 * Math.abs(diff)) / span;
          parts.push(
            `<rect x="${x + 1}" y="${y}" width="${Math.max(1, cell - 2)}" height="${hh}" rx="3" fill="${fill}" fill-opacity="${opacity}"><title>${m.rally ? 'Stage' : 'Lap'} ${lap}: ${v == null ? (m.rally ? 'no time' : p?.reason || 'No lap') : v.toFixed(3) + ' s'}${base ? ' · reference ' + base.toFixed(3) + ' s' : ' · no reference'}</title></rect>`
          );
          if (d.labels) parts.push(text(x + cell / 2, y + hh / 2 + 4, v == null ? '—' : v.toFixed(3), 'middle'));
          else if (v == null && d.excluded) parts.push(text(x + cell / 2, y + hh / 2 + 4, '×', 'middle'));
        }
      });
      [from, ...(count > 1 ? [m.last] : [])].forEach(l => parts.push(text(L + (l - from + 0.5) * cell, B + 19, l, 'middle')));
      note = m.rally
        ? `Stages ${from}–${m.last} · the darker, the slower than the best time of the stage`
        : `Laps ${from}–${m.last} · blue faster / amber slower · ${d.heatReference === 'track' ? 'track target' : 'driver median'}${m.baselines.some((v: number) => !v) ? ' unavailable' : ''}`;
    } else if (d.style === 'position' && m.rally) {
      const t: ReturnType<typeof through> = m.through,
        k = t.points.length;
      if (!t.rows.some(row => row.some(r => r !== null))) return empty(starts(m, true));
      const x = (i: number) => L + (k > 1 ? i / (k - 1) : 0.5) * P,
        y = (r: number) => T + ((r - 1) / Math.max(1, t.last - 1)) * (B - T),
        every = Math.max(1, Math.ceil((15 * Math.max(1, t.last - 1)) / (B - T))),
        skip = Math.max(1, Math.ceil((k * 46) / P));
      for (let r = 1; r <= t.last; r += every) parts.push(line(L, y(r), w - R, y(r)), text(L - 10, y(r) + 4, r, 'end'));
      t.points.forEach((p, i) => {
        if ((k - 1 - i) % skip === 0) parts.push(text(x(i), B + 19, p.now ? 'Now' : `${t.unit} ${p.n}`, k === 1 ? 'middle' : !i ? 'start' : i === k - 1 ? 'end' : 'middle')); // prettier-ignore
      });
      t.rows.forEach((row, i) => {
        const s = series[i],
          name = (j: number) => {
            const p = t.points[j],
              r = row[j]!,
              b = p.blocks.filter(b => b[1] < r).at(-1) || ['', 0];
            return `${s.name} · ${p.now ? 'now' : `after ${t.unit.toLowerCase()} ${p.n}`}: ${b[0]}${r - b[1]}`;
          };
        row.forEach((r, j) => {
          if (r === null) return;
          const from = j ? row[j - 1] : null;
          // (dashed: one of its ends is a place while the groups had run different stages)
          if (from !== null) parts.push(`<line x1="${x(j - 1)}" y1="${y(from)}" x2="${x(j)}" y2="${y(r)}" stroke="${s.color}" stroke-width="${d.thickness}"${t.points[j].open || t.points[j - 1].open ? ' stroke-dasharray="6 4"' : ''}/>`); // prettier-ignore
          parts.push(`<circle cx="${x(j)}" cy="${y(r)}" r="${Math.max(3, Number(d.thickness))}" fill="${s.color}"><title>${esc(name(j))}</title></circle>`); // prettier-ignore
        });
      });
      if (numbered)
        parts.push(
          ends(
            t.rows.flatMap((row, i) => {
              const j = row.findLastIndex(r => r !== null);
              return j < 0 ? [] : [{ x: x(j), y: y(row[j]!), color: series[i].color, text: String(series[i].no ?? '') }];
            }),
            w - R,
            T,
            B
          )
        );
      note = t.points.some(p => p.open)
        ? 'Dashed places are provisional: the groups had run different stages.'
        : `Place in ${m.d.count !== null && d.drivers === 'class' && d.placeIn === 'class' ? 'the class' : 'the standings'} after each ${t.unit.toLowerCase()}`;
    } else if (d.style === 'position') {
      const p = m.positions;
      if (!Number.isFinite(p.start)) return empty('Waiting for confirmed crossings');
      const x = (t: number) => L + ((t - p.start) / Math.max(0.001, p.end - p.start)) * P,
        y = (r: number) => T + ((r - 1) / Math.max(1, n - 1)) * (B - T);
      for (let r = 1; r <= n; r++) parts.push(line(L, y(r), w - R, y(r)), text(L - 10, y(r) + 4, r, 'end'));
      [0, 0.5, 1].forEach(k => parts.push(text(L + k * P, B + 19, (p.start + k * (p.end - p.start)).toFixed(1), 'middle')));
      p.rows.forEach((fullRow: SF.ChartStep[], i: number) => {
        const row = thinSteps(fullRow, Math.floor(P));
        let path = '',
          last: SF.ChartStep | null = null;
        const s = series[i];
        row.forEach((v, k) => {
          const px = x(v.time),
            py = y(v.rank);
          if (!k) path = `M${px} ${py}`;
          else if (v.rank !== last!.rank || k === row.length - 1) path += `H${px}V${py}`;
          last = v;
        });
        if (path)
          parts.push(
            `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="${d.thickness}" stroke-dasharray="${d.patterns ? ['', '6 3', '2 3', '10 3 2 3'][i % 4] : ''}"><title>${esc(s.name)}</title></path>`,
            `<circle cx="${x(row.at(-1)!.time)}" cy="${y(row.at(-1)!.rank)}" r="3" fill="${s.color}"/>`
          );
      });
      note = 'Race seconds · crossing order · excludes penalties / review / comparison rivals';
    }
    return `<div class="race-chart chart-extra" role="group" aria-label="${esc(d.name)}"><svg viewBox="0 0 ${w} ${H}" width="${w}" height="${H}" role="img" aria-label="${esc(d.name)}"><title>${esc(d.name)}</title>${parts.join('')}</svg>${d.legend ? `<div class="chart-legend">${series.map((s: SF.ChartSeries, i: number) => `<span title="${esc(s.name)}"><i style="background:${s.color}"></i>${esc(s.name)}${s.dq ? ' · DQ' : ''}${d.style === 'track' ? ` <b data-track-status="${i}"></b>` : ''}</span>`).join('')}</div>` : ''}<div class="chart-note" title="${esc(note)}">${esc(note)}</div>${m.say ? `<div class="chart-note chart-say" title="${esc(m.say)}">${esc(m.say)}</div>` : ''}</div>`;
  }
  // Reuses the existing shared LiveCanvas paint loop: no timer per chart.
  function update(node: any, m: any, S: SF.ChartExtraState) {
    // any: the chart widget's node (its elements and the frame it keeps), read by name; any: the chart's model (see html)
    if (node.disposed || S.preview || typeof document === 'undefined' || document.hidden || !node.el.isConnected) return;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
      d = reduced ? { ...m.d, motion: '0' } : m.d;
    const cars = [...(S.eng.cars || []), ...(S.eng.rivals || [])],
      now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stamp =
      m.track
        .map((t: { lane: number }) => {
          const c = cars.find(c => c.lane === t.lane);
          return [c?.laps.length, c?.done, c?.dq, c?.retired, c?.blockAt != null, !!c?.pitHold, c?.started].join(':');
        })
        .join('|') +
      S.eng.status +
      S.eng.flag;
    const svg = node.val.querySelector('svg');
    if (!svg) return;
    const viewBox = svg.getAttribute('viewBox');
    const old = node.chartTrackFrame;
    if (
      old &&
      old.svg === svg &&
      old.viewBox === viewBox &&
      old.motion === d.motion &&
      old.model === m &&
      old.stamp === stamp &&
      (d.motion === '0' || S.eng.status !== 'running' || now - old.at < 1000 / Number(d.motion))
    )
      return;
    const rect = node.el.getBoundingClientRect();
    if (rect.bottom < 0 || rect.right < 0 || rect.top > innerHeight || rect.left > innerWidth) return;
    const [, , w, h] = viewBox.split(' ').map(Number);
    m.track.forEach((t: { lane: number; ms: number | null }, i: number) => {
      const marker = node.val.querySelector(`[data-track-marker="${i}"]`);
      if (!marker) return;
      const c = cars.find(c => c.lane === t.lane),
        v = progress(t, c, S, d),
        q = point(geometry(w, h, i, m.track.length), v.p, d.direction);
      marker.setAttribute('transform', `translate(${q.x.toFixed(2)} ${q.y.toFixed(2)}) rotate(${q.angle.toFixed(1)})`);
      marker.querySelector('title').textContent = `${c?.driverName || 'Driver'} · ${v.state} · ${Math.round(v.p * 100)}%`;
      const label = node.val.querySelector(`[data-track-status="${i}"]`);
      if (label) label.textContent = v.state === 'Estimated' || v.state === 'Replay' ? `${Math.round(v.p * 100)}%` : v.state;
    });
    node.chartTrackFrame = { model: m, stamp, at: now, svg, viewBox, motion: d.motion };
  }
  const api = {
    LABEL,
    ENDS,
    ends,
    spreadOut,
    first,
    starts,
    styles,
    quantile,
    spread,
    histogram,
    model,
    positions,
    thinSteps,
    progress,
    geometry,
    point,
    html,
    update
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ChartExtras = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
