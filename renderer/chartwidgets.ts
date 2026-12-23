// Read-only charts over completed laps. No chart option changes race rules.
const ChartWidgetsLib = (function (root: any) {
  // any: the page's window or Node's globalThis: chartextras.ts and widgetpreview.ts are read from it by name
  const X = typeof module !== 'undefined' ? require!('./chartextras.js') : root.ChartExtras;
  const STYLES = [
    ['trend', 'Lap Trend'],
    ['bars', 'Driver Comparison'],
    ['delta', 'Delta Trend'],
    ['track', 'Live Track'],
    ['box', 'Lap Time Spread'],
    ['hist', 'Lap Distribution'],
    ['position', 'Position History'],
    ['heat', 'Lap Heatmap']
  ];
  const METRICS = [
    ['lap', 'Lap time'],
    ['best', 'Best lap so far'],
    ['average', 'Average lap'],
    ['median', 'Median lap']
  ];
  // (a rally) which cars a chart draws. A design from before the setting "How many" (count: null) draws as it always did: the first eight places, or the
  // places chosen of them, in the colours of the places
  const CARS = [
    ['all', 'The top of the standings'],
    ['class', 'One class'],
    ['group', 'One group'],
    ['stage', 'The cars on a stage now'],
    ['hand', 'Cars picked by hand'],
    ['selected', 'Chosen places in the standings'],
    ['one', 'One place in the standings']
  ];
  const PLACE_IN = [
    ['overall', 'In the whole rally'],
    ['class', 'Within the class']
  ];
  const GROUPS = Array.from('ABCDEFGHIJKL', g => [g, 'Group ' + g]);
  const counted = (which: string) => ['all', 'class', 'group', 'stage'].includes(which);
  const COLORS = ['#35a8cf', '#80b354', '#e7bb31', '#ae8ce6', '#e47766', '#5fcac3', '#e885b9', '#a9b8cb'];
  // (more colours for a chart of many cars: every car of a rally has its own as far as they go; the number at the end of its line tells it for sure)
  const MANY = [...COLORS, '#2f6fd6', '#c2551f', '#2fae5f', '#c13f8f', '#8f7a2a', '#7a5cd0', '#d8a07a', '#3d8f8a', '#d23f4f', '#9fce8f', '#6d8fbf', '#b57fc9', '#f08a24', '#5f8f2f', '#8fd0ee', '#a0605a']; // prettier-ignore
  const esc = (s: string | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    v !== '' && v != null && Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d;
  const choice = (v: unknown, choices: string[], fallback: string) => (choices.includes(v as string) ? (v as string) : fallback);
  function clean(raw: Record<string, unknown> | null | undefined = {}) {
    const d: Record<string, unknown> = raw || {},
      style = choice(
        d.style,
        STYLES.map(x => x[0]),
        'trend'
      );
    return {
      name: String(d.name || 'New chart').slice(0, 100),
      note: String(d.note || '').slice(0, 500),
      style,
      virtual: d.virtual !== false,
      direction: choice(d.direction, ['cw', 'ccw'], 'cw'),
      pace: choice(d.pace, ['median', 'average', 'last', 'track'], 'median'),
      motion: choice(String(d.motion), ['10', '4', '0'], '10'),
      whisker: choice(d.whisker, ['range', 'iqr'], 'range'),
      bin: choice(String(d.bin), ['0.1', '0.2', '0.5'], '0.2'),
      frequency: choice(d.frequency, ['count', 'percent'], 'count'),
      heatReference: choice(d.heatReference, ['track', 'median'], 'track'),
      labels: d.labels !== false,
      // (Live Track in a rally: which stage, the road or a straight line, and whether a stage without a car is there)
      trackStage: /^(all|screen|[1-9]\d?)$/.test(String(d.trackStage)) ? String(d.trackStage) : 'all',
      drawing: choice(d.drawing, ['road', 'line'], 'road'),
      empty: d.empty !== false,
      places: choice(d.places, ['slot', 'stage'], 'slot'),
      metric: choice(
        d.metric,
        METRICS.map(x => x[0]),
        style === 'bars' ? 'best' : 'lap'
      ),
      drivers: choice(
        d.drivers,
        CARS.map(x => x[0]),
        'all'
      ),
      count: d.count == null || d.count === '' ? null : Math.round(num(d.count, 8, 3, 20)),
      classId: String(d.classId || '').slice(0, 100),
      group: String(d.group || 'A').slice(0, 100),
      numbers: String(d.numbers || '').slice(0, 200),
      placeIn: choice(d.placeIn, ['overall', 'class'], 'overall'),
      lanes: Array.isArray(d.lanes) ? [...new Set(d.lanes.filter((n: number) => Number.isInteger(n) && n >= 0 && n < 8))] : [0, 1, 2, 3],
      lane: Math.round(num(d.lane, 0, 0, 7)),
      history: choice(String(d.history), ['10', '20', '50', '100', 'all'], '20'),
      aggregate: choice(d.aggregate, ['all', 'rolling'], 'all'),
      window: Math.round(num(d.window, 5, 2, 100)),
      reference: choice(
        d.reference,
        style === 'delta' ? ['track', 'record', 'personal', 'manual'] : ['none', 'track', 'record', 'personal', 'manual'],
        'track'
      ),
      manual: num(d.manual, 10.5, 0.001, 3600),
      pits: d.pits === true,
      excluded: d.excluded !== false,
      legend: d.legend !== false,
      points: d.points === true,
      patterns: d.patterns === true,
      thickness: num(d.thickness, 2.5, 1, 5),
      scale: choice(d.scale, ['auto', 'fixed'], 'auto'),
      min: num(d.min, style === 'delta' ? -1 : 9, -3600, 3600),
      max: num(d.max, style === 'delta' ? 1 : 12, -3600, 3600)
    };
  }
  const median = (a: number[]) => {
    const b = a.slice().sort((x: number, y: number) => x - y),
      m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  };
  function runningMedian() {
    const low: number[] = [],
      high: number[] = [];
    const push = (a: number[], v: number, sign: number) => {
      a.push(v);
      let i = a.length - 1;
      while (i) {
        const p = (i - 1) >> 1;
        if (sign * a[p] <= sign * a[i]) break;
        [a[p], a[i]] = [a[i], a[p]];
        i = p;
      }
    };
    const pop = (a: number[], sign: number) => {
      const v = a[0],
        last = a.pop();
      if (a.length) {
        a[0] = last!;
        let i = 0;
        while (i * 2 + 1 < a.length) {
          let c = i * 2 + 1;
          if (c + 1 < a.length && sign * a[c + 1] < sign * a[c]) c++;
          if (sign * a[i] <= sign * a[c]) break;
          [a[i], a[c]] = [a[c], a[i]];
          i = c;
        }
      }
      return v;
    };
    return (v: number) => {
      if (!low.length || v <= low[0]) push(low, v, -1);
      else push(high, v, 1);
      if (low.length > high.length + 1) push(high, pop(low, -1), 1);
      if (high.length > low.length) push(low, pop(high, 1), -1);
      return low.length === high.length ? (low[0] + high[0]) / 2 : low[0];
    };
  }
  function model(raw: Record<string, unknown> | null | undefined, S: SF.ChartWidgetState) {
    const d = clean(raw),
      cars = [...((S.eng || {}).cars || []), ...(d.virtual ? S.eng?.rivals || [] : [])].filter(
        c => !['one', 'selected'].includes(d.drivers) || (d.drivers === 'one' ? c.lane === d.lane : d.lanes.includes(c.lane))
      );
    const last = Math.max(0, ...cars.map(c => (c.laps || []).length)),
      from = d.history === 'all' ? 0 : Math.max(0, last - Number(d.history));
    const series = cars.map(c => {
      const referenceMs =
        d.reference === 'manual'
          ? d.manual * 1000
          : d.reference === 'track'
            ? Number((S.track || {}).targetLap) * 1000
            : d.reference === 'personal'
              ? S.personalBest?.(c.driverId)
              : d.reference === 'record'
                ? S.trackRecord?.()?.time
                : null;
      const reference = Number.isFinite(referenceMs) && referenceMs! > 0 ? referenceMs! / 1000 : null;
      const excluded = new Set([...(c.invalid || []), ...(c.removed || []), ...(c.redLaps || [])]),
        pits = new Set(c.pitLaps || []);
      let sum = 0,
        count = 0,
        best = Infinity,
        values = [],
        latest = null;
      const nextMedian = runningMedian();
      const points = (c.laps || [])
        .map((ms: number, n: number) => {
          const reason = excluded.has(n)
            ? 'Invalid / removed'
            : (c.bad || [])[n]
              ? 'Interrupted / excluded'
              : !d.pits && pits.has(n)
                ? 'Pit lap'
                : !(Number.isFinite(ms) && ms > 0)
                  ? 'Unavailable'
                  : '';
          if (reason) return { lap: n + 1, value: null, reason };
          const seconds = ms / 1000;
          sum += seconds;
          count++;
          best = Math.min(best, seconds);
          if (d.aggregate === 'rolling') {
            values.push(seconds);
            if (values.length > d.window) sum -= values.shift()!;
          }
          const value = X.styles.includes(d.style)
            ? seconds
            : ['lap', 'gap', 'total'].includes(d.metric)
              ? seconds
              : d.metric === 'best'
                ? best
                : d.metric === 'average'
                  ? sum / (d.aggregate === 'rolling' ? values.length : count)
                  : d.aggregate === 'rolling'
                    ? median(values)
                    : nextMedian(seconds);
          latest = value;
          return {
            lap: n + 1,
            value: d.style === 'delta' ? (reference === null ? null : value - reference) : value,
            reason: d.style === 'delta' && reference === null ? 'No reference' : ''
          };
        })
        .slice(from);
      const own = d.count !== null && c.colour !== undefined ? Number(c.colour) : null, // (the colour of the car, wherever it stands)
        color = (S.layout?.laneColors || [])[own ?? c.lane]?.bg;
      return {
        lane: c.lane,
        name: c.driverName || (S.rallyChart ? 'Car' : `Lane ${c.lane + 1}`),
        color: /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i.test(color || '')
          ? color
          : own !== null
            ? MANY[own % MANY.length]
            : COLORS[((c.lane % 8) + 8) % 8],
        no: c.no,
        reference,
        latest,
        points,
        dq: !!c.dq,
        virtual: !!c.virtualRival
      };
    });
    const extra = X.styles.includes(d.style) ? X.model(d, series, cars, S) : {};
    return {
      ...extra,
      d,
      cars: S.eng?.cars?.length || 0,
      none: S.chartNone,
      say: S.chartSay,
      places: S.places,
      rally: !!S.rallyChart,
      series,
      from: from + 1,
      last,
      excluded: series.reduce((n, s) => n + s.points.filter((p: SF.ChartPoint) => p.reason && p.reason !== 'No reference').length, 0)
    };
  }
  // Keep endpoints and local extrema in each screen bucket, including gaps.
  // The raw observations remain available for statistics; only drawing is reduced.
  function thin(points: SF.ChartPoint[], pixels: number) {
    const limit = Math.max(20, Math.floor(pixels));
    if (points.length <= limit * 3) return points;
    const step = Math.ceil(points.length / limit),
      out: SF.ChartPoint[] = [];
    for (let i = 0; i < points.length; i += step) {
      const part = points.slice(i, i + step),
        indices = new Set([0, part.length - 1]);
      let low = -1,
        high = -1;
      part.forEach((p: SF.ChartPoint, j: number) => {
        if (p.value === null) {
          indices.add(j);
          if (j) indices.add(j - 1);
          if (j + 1 < part.length) indices.add(j + 1);
        } else {
          if (low < 0 || p.value < part[low].value!) low = j;
          if (high < 0 || p.value > part[high].value!) high = j;
        }
      });
      if (low >= 0) indices.add(low);
      if (high >= 0) indices.add(high);
      [...indices].sort((a, b) => a - b).forEach(j => out.push(part[j]));
    }
    return out;
  }
  const fmt = (n: number) => n.toFixed(3),
    delta = (n: number) => (n >= 0 ? '+' : '−') + fmt(Math.abs(n));
  type Model = SF.ChartWidgetModel<ReturnType<typeof clean>>;
  // ---- the room of a chart with the setting "How many" ----
  /** the height a chart needs so that no name, number or time of n cars stands over another */
  function need(m: Model, n: number, w: number, said: boolean): number {
    const s = m.d.style,
      legend = m.d.legend && s !== 'bars' ? Math.ceil(n / Math.max(1, Math.floor(w / 130))) * 22 : 0,
      body = s === 'bars' ? 67 + 23 * n : ['box', 'heat'].includes(s) ? 70 + 24 * n : s === 'hist' ? 70 + 52 * n : s === 'position' ? Math.max(110, 60 + X.LABEL * n) : Math.max(126, 66 + X.LABEL * n); // prettier-ignore
    return 28 + legend + body + (said ? 22 : 0);
  }
  /** Draws the cars that fit readably, the first ones first, and says how many that are. On a large screen the whole chart is larger, not only its box. */
  function html(m: Model, width = 480, height = 290): string {
    if (!m.rally || m.d.count === null || !m.series.length) return draw(m, width, height);
    const all = m.series.length;
    let k = Math.min(3, width / 1100, height / 620);
    while (k > 1 && need(m, all, width / k, !!m.say) > height / k) k -= 0.05;
    k = Math.max(1, k);
    const w = width / k,
      h = height / k;
    let n = all;
    while (n > 1 && need(m, n, w, !!m.say || n < all) > h) n--;
    const say = [n < all ? `Room for ${n} of the ${all} cars: make the chart larger to see them all.` : '', m.say || ''].filter(Boolean).join(' '), // prettier-ignore
      out = draw({ ...m, ...(n < all ? { ...X.first(m, n), series: m.series.slice(0, n) } : {}), say }, w, h);
    return k > 1 ? `<div class="chart-large" style="zoom:${k.toFixed(3)}">${out}</div>` : out;
  }
  const said = (m: { say?: string }) => (m.say ? `<div class="chart-note chart-say" title="${esc(m.say)}">${esc(m.say)}</div>` : '');
  function draw(m: Model, width: number, height: number): string {
    const { d, series } = m,
      w = Math.max(0, Math.round(width)),
      h = Math.max(0, Math.round(height));
    const empty = (message: string) => `<div class="race-chart-empty">${esc(message)}</div>`;
    if (w < 240 || h < 160) return empty('Enlarge chart to at least 240 × 160 px');
    if (!series.length)
      return empty(m.none ? m.none : !m.rally ? 'No selected lanes in this race' : m.cars ? 'None of the chosen places is taken yet' : X.starts(m, d.style === 'position')); // prettier-ignore
    if (X.styles.includes(d.style)) return X.html(m, w, h);
    const bars = d.style === 'bars',
      isDelta = d.style === 'delta',
      legendRows = d.legend && !bars ? Math.ceil(series.length / Math.max(1, Math.floor(w / 130))) : 0;
    const top = 27,
      left = bars ? Math.min(110, Math.round(w * 0.24)) : 64,
      ends = !bars && m.rally && d.count !== null, // (the number of the car at the end of its line)
      right = bars ? 65 : ends ? X.ENDS : 20,
      bottom = 39,
      svgH = h - legendRows * 22 - 28 - (m.say ? 22 : 0),
      plotH = svgH - top - bottom,
      plotW = w - left - right;
    if (plotH < 60) return empty('Enlarge chart to give the labels room');
    const values = bars
      ? series.map((s: SF.ChartWidgetSeries) => s.latest).filter((v: number | null): v is number => v !== null)
      : series.flatMap((s: SF.ChartWidgetSeries) =>
          s.points.map((p: SF.ChartPoint) => p.value).filter((v: number | null): v is number => v !== null)
        );
    const references =
      d.reference === 'none'
        ? []
        : series.map((s: SF.ChartWidgetSeries) => s.reference).filter((v: number | null): v is number => v !== null);
    if (!values.length)
      return empty(isDelta && references.length === 0 ? m.rally ? 'No reference time available' : 'No reference lap time available' : m.rally ? X.starts(m) : 'Waiting for eligible completed laps'); // prettier-ignore
    let lo = Infinity,
      hi = -Infinity;
    for (const v of values) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    for (const v of isDelta ? [0] : references) {
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const pad = Math.max(0.05, (hi - lo) * 0.12);
    lo -= pad;
    hi += pad;
    if (isDelta) {
      hi = Math.max(Math.abs(lo), Math.abs(hi));
      lo = -hi;
    }
    if (bars) {
      lo = 0;
      hi = Math.max(...values, ...references) * 1.15;
    } else if (d.scale === 'fixed' && d.max > d.min) {
      lo = d.min;
      hi = d.max;
    }
    const x = (lap: number) => left + ((lap - m.from) / Math.max(1, m.last - m.from)) * plotW,
      y = (v: number) => top + ((hi - v) / (hi - lo)) * plotH;
    let parts = [],
      clipped = 0;
    const text = (x: number, y: number, v: string, anchor = 'middle', cls = '') =>
      `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${cls}">${esc(v)}</text>`;
    const line = (x1: number, y1: number, x2: number, y2: number, cls = 'chart-grid', style = '') =>
      `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="${cls}" ${style}/>`;
    if (bars) {
      [0, 0.5, 1].forEach(k => {
        const px = left + plotW * k;
        parts.push(line(px, top, px, top + plotH), text(px, top + plotH + 18, (hi * k).toFixed(1)));
      });
      const sorted = series
          .slice()
          .sort((a: SF.ChartWidgetSeries, b: SF.ChartWidgetSeries) => (a.latest ?? Infinity) - (b.latest ?? Infinity)),
        rowH = plotH / sorted.length;
      if (rowH < 23) return empty('Enlarge chart for all selected drivers');
      sorted.forEach((s: SF.ChartWidgetSeries, i: number) => {
        const py = top + rowH * (i + 0.5),
          maxLetters = Math.max(6, Math.floor((left - 12) / 7)),
          name = s.name.length > maxLetters ? s.name.slice(0, maxLetters - 1) + '…' : s.name;
        parts.push(
          `<g><title>${esc(s.name)}: ${s.latest === null ? (m.rally ? 'no time yet' : 'no eligible laps') : fmt(s.latest) + ' seconds'}${s.dq ? ' · DQ' : ''}</title>`,
          text(left - 8, py + 4, name, 'end')
        );
        if (s.latest !== null) {
          const bw = (s.latest / hi) * plotW;
          parts.push(
            `<rect x="${left}" y="${py - Math.min(12, rowH / 3)}" width="${bw}" height="${Math.min(24, (rowH * 2) / 3)}" rx="4" fill="${s.color}"/>`,
            text(left + bw + 7, py + 4, fmt(s.latest), 'start', 'chart-value')
          );
        } else parts.push(text(left + 8, py + 4, '—', 'start'));
        if (s.reference !== null && d.reference !== 'none') {
          const rx = left + (s.reference / hi) * plotW;
          parts.push(line(rx, py - rowH * 0.35, rx, py + rowH * 0.35, 'chart-reference'));
        }
        parts.push('</g>');
      });
      parts.push(
        text(left + plotW / 2, svgH - 3, (m.rally ? 'Stage time' : 'Lap time') + ' (seconds) · shorter is faster', 'middle', 'chart-axis')
      );
    } else {
      const precision = hi - lo < 0.1 ? 3 : hi - lo < 1 ? 2 : 1;
      for (let i = 0; i <= 4; i++) {
        const v = lo + ((hi - lo) * i) / 4;
        parts.push(
          line(left, y(v), w - right, y(v)),
          text(left - 8, y(v) + 4, (isDelta && v > 0 ? '+' : '') + v.toFixed(precision), 'end')
        );
      }
      const ticks = [...new Set([m.from, Math.round((m.from + m.last) / 2), m.last])];
      ticks.forEach(n => parts.push(text(x(n), top + plotH + 18, String(n))));
      parts.push(text(left + plotW / 2, svgH - 3, m.rally ? 'Stage' : 'Completed lap', 'middle', 'chart-axis'));
      if (isDelta && lo <= 0 && hi >= 0) parts.push(line(left, y(0), w - right, y(0), 'chart-reference'));
      else if (d.reference !== 'none')
        series.forEach((s: SF.ChartWidgetSeries, i: number) => {
          if (s.reference !== null && s.reference >= lo && s.reference <= hi && (i === 0 || d.reference === 'personal'))
            parts.push(
              line(
                left,
                y(s.reference),
                w - right,
                y(s.reference),
                'chart-reference',
                d.reference === 'personal' ? `style="stroke:${s.color}"` : ''
              )
            );
        });
      series.forEach((s: SF.ChartWidgetSeries, i: number) => {
        let path = '',
          open = false;
        const lone = s.points.filter((p: SF.ChartPoint) => p.value !== null).length === 1;
        // Count all clipped values before thinning, so the note remains accurate.
        clipped += s.points.filter((p: SF.ChartPoint) => p.value !== null && (p.value < lo || p.value > hi)).length;
        thin(s.points, plotW).forEach((p: SF.ChartPoint) => {
          if (p.value === null || p.value < lo || p.value > hi) {
            open = false;
            if (p.value === null && d.excluded && p.reason !== 'No reference')
              parts.push(
                `<path d="M${x(p.lap) - 3} ${top + plotH - 8}l6 6m-6 0l6-6" stroke="${s.color}" fill="none"><title>${esc(s.name)} · ${m.rally ? 'stage' : 'lap'} ${p.lap}: ${m.rally ? 'no time' : esc(p.reason)}</title></path>`
              );
            return;
          }
          path += (open ? 'L' : 'M') + x(p.lap).toFixed(2) + ' ' + y(p.value).toFixed(2) + ' ';
          open = true;
          if (d.points || lone)
            parts.push(
              `<circle cx="${x(p.lap)}" cy="${y(p.value)}" r="3" fill="${s.color}"><title>${esc(s.name)} · ${m.rally ? 'stage' : 'lap'} ${p.lap}: ${isDelta ? delta(p.value) : fmt(p.value)} s</title></circle>`
            );
        });
        parts.push(
          `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="${d.thickness}" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${d.patterns ? ['', '8 4', '3 4', '10 3 2 3'][i % 4] : ''}"><title>${esc(s.name)}${s.dq ? ' · DQ' : ''}</title></path>`
        );
      });
    }
    if (ends)
      parts.push(
        X.ends(
          series.flatMap(s => {
            const p = s.points.filter(p => p.value !== null && p.value >= lo && p.value <= hi).at(-1);
            return p ? [{ x: x(p.lap), y: y(p.value!), color: s.color, text: String(s.no ?? '') }] : [];
          }),
          w - right,
          top,
          top + plotH
        )
      );
    const missing = d.reference !== 'none' && series.some((s: SF.ChartWidgetSeries) => s.reference === null),
      refName = (
        {
          none: 'No reference',
          track: 'Track target',
          record: 'Track record',
          personal: 'Personal best',
          manual: 'Manual target'
        } as Record<string, string>
      )[d.reference];
    const refText =
      d.reference !== 'none' && d.reference !== 'personal' && references.length ? `${refName} ${fmt(references[0])} s` : refName;
    const about = m.rally && d.reference === 'none' ? METRICS.find(x => x[0] === d.metric)![1] : refText,
      leftOut = m.excluded && !m.rally ? ' · ' + m.excluded + ' excluded laps' : '';
    const note = `${about}${missing ? ` · reference unavailable for some ${m.rally ? 'cars' : 'lanes'}` : ''}${bars ? ' · axis starts at zero' : `${leftOut}${clipped ? ' · ' + clipped + ' outside range' : ''}`}`;
    return `<div class="race-chart" role="group" aria-label="${esc(d.name)}"><svg viewBox="0 0 ${w} ${svgH}" width="${w}" height="${svgH}" role="img" aria-label="${esc(METRICS.find(x => x[0] === d.metric)![1])}${isDelta ? ' difference from reference, negative is faster' : ''}"><title>${esc(d.name)}</title>${text(left, 15, isDelta ? 'DELTA (s) · below zero is faster' : !m.rally ? 'LAP TIME (s)' : d.metric === 'gap' ? 'GAP TO THE STAGE BEST (s)' : 'STAGE TIME (s)', 'start', 'chart-axis')}${parts.join('')}</svg>${d.legend && !bars ? `<div class="chart-legend">${series.map((s: SF.ChartWidgetSeries) => `<span title="${esc(s.name)}"><i style="background:${s.color}"></i>${m.rally ? '' : `L${s.lane + 1} · `}${esc(s.name)}${s.dq ? ' · DQ' : ''}</span>`).join('')}</div>` : ''}<div class="chart-note" title="${esc(note)}">${esc(note)}</div>${said(m)}</div>`;
  }
  // the Chart Editor and the list of designs: the sample rally, or the sample race where there is no rally
  function sampleState() {
    const P = typeof module !== 'undefined' ? require!('./widgetpreview.js') : root.WidgetPreview;
    return P.state({ type: 'racechart' });
  }
  function sampleModel(d: Record<string, unknown> | null | undefined, layout: Partial<SF.WidgetLayout> = {}) {
    const S = sampleState();
    if (!S.rally) return model(d, { ...S, layout });
    const c = root.RallyAdapt.chartOf({ ...d }, S);
    return model(c.design, { ...c.state, layout });
  }
  const sample = (d: Record<string, unknown> | null | undefined, width: number, height: number, layout: Partial<SF.WidgetLayout> = {}) =>
    clean(d).style === 'track' && root.StageTrack
      ? root.StageTrack.content(clean(d), { ...sampleState(), rallyScreen: { stage: 4 } }, { width, height }).html
      : html(sampleModel(d, layout), width, height);
  const cache = new WeakMap();
  function content(w: SF.TimingWidget, S: SF.ChartWidgetState) {
    const raw = (S.chartDesigns || []).find((d: SF.ChartDesign) => d.id === w.opt?.chartDesign);
    if (!raw) return { html: '<div class="race-chart-empty">Choose a saved design from Customization → Chart Editor</div>' };
    // Editor changes must be visible immediately; the live cache throttles only race updates.
    if (S.preview) return { html: html(model(raw, S), w.chartSize?.width, w.chartSize?.height) };
    let items = cache.get(S.eng);
    if (!items) cache.set(S.eng, (items = new Map()));
    const size = w.chartSize || { width: 480, height: 290 },
      key = raw.id + '|' + JSON.stringify(S.layout?.laneColors || []),
      t = typeof performance !== 'undefined' ? performance.now() : Date.now(),
      old = items.get(key);
    const cars = [...S.eng.cars, ...(raw.virtual !== false ? S.eng.rivals || [] : [])];
    const count = cars.map(c => c.laps.length).join(',');
    // Check corrections at most four times per second; a clock tick alone never
    // rebuilds statistics. New laps bypass this interval. Snapshots also detect
    // same-length corrections and undo, without mutating engine-owned arrays.
    let current = old;
    if (!old || old.raw !== raw || old.count !== count || t - old.at >= 250) {
      const meta = JSON.stringify([
        raw,
        S.track?.targetLap,
        S.track?.lanes,
        S.layout?.laneColors,
        S.trackRecord?.()?.time,
        cars.map(c => [
          c.lane,
          c.driverName,
          c.driverId,
          c.dq,
          c.invalid,
          c.removed,
          c.pitLaps,
          c.redLaps,
          c.total,
          S.personalBest?.(c.driverId)
        ])
      ]);
      const same =
        old &&
        old.meta === meta &&
        old.snapshot.length === cars.length &&
        old.snapshot.every(
          (p: { laps: number[]; bad: boolean[] }, i: number) =>
            p.laps.length === cars[i].laps.length &&
            p.laps.every((v: number, n: number) => Object.is(v, cars[i].laps[n])) && // (NaN: a stage without a time, in a rally)
            p.bad.length === (cars[i].bad || []).length &&
            p.bad.every((v: boolean, n: number) => v === (cars[i].bad || [])[n])
        );
      if (same) {
        current.at = t;
        current.raw = raw;
      } else
        current = {
          raw,
          count,
          at: t,
          meta,
          snapshot: cars.map(c => ({ laps: c.laps.slice(), bad: (c.bad || []).slice() })),
          model: model(raw, S)
        };
    }
    // Reuse the model when several differently sized widgets share one design.
    const sizeKey = Math.round(size.width) + ':' + Math.round(size.height);
    current.renders ||= new Map();
    if (!current.renders.has(sizeKey)) {
      if (current.renders.size >= 8) current.renders.delete(current.renders.keys().next().value);
      current.renders.set(sizeKey, html(current.model, size.width, size.height));
    }
    items.set(key, current);
    if (items.size > 32) items.delete(items.keys().next().value);
    return { html: current.renders.get(sizeKey), ...(raw.style === 'track' ? { chartTrack: current.model } : {}) };
  }
  const updateTrack = (node: unknown, out: { chartTrack?: unknown }, S: SF.ChartWidgetState) =>
    out.chartTrack && X.update(node, out.chartTrack, S);
  const api = {
    updateTrack,
    STYLES,
    METRICS,
    CARS,
    PLACE_IN,
    GROUPS,
    counted,
    MANY,
    clean,
    model,
    html,
    sample,
    sampleModel,
    sampleState,
    thin,
    content
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ChartWidgets = api;
  return api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
declare var ChartWidgets: typeof ChartWidgetsLib;
