// Live Track in a rally (a kind of chart, Customization > Chart Editor): where the car is on its stage. A stage only tells the time at its splits, laps and
// finish, so the car is certain there. Between two of them it moves at the pace of the runs before it, and never passes the next point before it was timed.
// The shape of a stage is not known (its picture in the Database is only a picture), so the road that is drawn shows the kind of stage.
const StageTrackLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const RW: typeof RallyWidgetsLib = node ? require!('./rallywidgets.js') : root.RallyWidgets;
  const F: typeof RallyFrameLib = node ? require!('./rallyframe.js') : root.RallyFrame;
  type Stage = SF.RallyFrameStage;
  type Design = Record<string, any>; // any: a chart design after ChartWidgets.clean
  const { esc, hex } = RW;

  // ---- the pace of the runs before ----
  const middle = (a: number[]) => {
    const b = a.slice().sort((x, y) => x - y),
      m = b.length >> 1;
    return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2;
  };
  const kept = new WeakMap<object, Map<string, (number | null)[]>>();
  /** how long each part between two timing points takes, by the runs before (µs); null: nobody drove it yet */
  function legs(s: Stage, pace: string, n: number): (number | null)[] {
    let m = kept.get(s.rows);
    if (!m) kept.set(s.rows, (m = new Map()));
    const key = pace + n + (s.last?.entryId || '');
    let out = m.get(key);
    if (out) return out;
    const rows = s.rows.filter(r => r.us !== null && r.at.length === n - 1),
      one = pace === 'track' ? s.best?.entryId : pace === 'last' ? s.last?.entryId : null,
      use = one ? rows.filter(r => r.entryId === one) : rows;
    const parts = use.map(r => {
      const t = [0, ...r.at.map(x => x.us), r.us];
      return Array.from({ length: n }, (_, i) => (t[i] === null || t[i + 1] === null ? null : t[i + 1]! - t[i]!));
    });
    out = Array.from({ length: n }, (_, i) => {
      const a = parts.map(p => p[i]).filter((x): x is number => x !== null && x > 0);
      return !a.length ? null : pace === 'average' ? a.reduce((x, y) => x + y, 0) / a.length : middle(a);
    });
    m.set(key, out);
    return out;
  }

  // ---- the road ----
  // where the splits are drawn on the road of a sprint (as in Stage Info), and how far along it that is
  const SPOTS = [[47.7, 37.6, 0.2], [80, 22, 0.365], [117.4, 38.8, 0.549], [150, 40, 0.701], [175, 26, 0.828]]; // prettier-ignore
  const spots = (n: number) => (n === 1 ? [SPOTS[2]] : n === 2 ? [SPOTS[1], SPOTS[3]] : SPOTS.slice(0, Math.min(5, n)));
  const PATH = {
    sprint: 'M10 60 C40 60 50 20 80 22 S120 55 150 40 S190 10 210 12',
    loop: 'M100 14 H150 C185 14 190 32 168 38 S176 58 140 57 H62 C25 57 25 14 60 14 H100',
    crossover: 'M64 14 H88 C108 14 112 56 132 56 H170 A21 21 0 0 0 170 14 H132 C112 14 108 56 88 56 H50 A21 21 0 0 1 50 14 H64',
    line: 'M12 14 H208'
  };
  const isLoop = (s: Stage) => s.type !== 'pointToPoint';
  /** how far along the whole stage a timing point is, 0 to 1 */
  function shareOf(s: Stage, i: number, n: number, line: boolean): number {
    if (i < 0) return 0;
    if (i >= n - 1) return 1;
    if (line || isLoop(s) || n > 6) return (i + 1) / n;
    return spots(n - 1)[i][2];
  }
  /** where the car is, 0 (start) to 1 (finish) */
  function share(s: Stage, now: number, pace = 'median', motion = '10', line = false): number {
    const r = s.run,
      n = r?.points.length || 0;
    if (!r || !n || r.clock.mode === 'zero' || s.state === 'Practice') return 0;
    if (s.state === 'Finished') return 1;
    let k = -1;
    r.points.forEach((p, i) => p.us !== null && (k = i));
    const from = shareOf(s, k, n, line),
      leg = legs(s, pace, n)[k + 1];
    if (motion === '0' || !leg || k >= n - 1) return from;
    const step = 1000000 / Number(motion),
      t = Math.floor(F.clockUs(s, now) / step) * step - (k < 0 ? 0 : r.points[k].us!);
    return from + (shareOf(s, k + 1, n, line) - from) * Math.max(0, Math.min(0.96, t / leg));
  }
  const along = (s: Stage, x: number, line: boolean) => (!line && isLoop(s) ? (x >= 1 ? 0 : (x * Math.max(1, s.laps)) % 1) : x);
  const at = (s: Stage, now: number, pace: string, motion: string, line: boolean) => Math.round(along(s, share(s, now, pace, motion, line), line) * 1000) / 10 + '%'; // prettier-ignore
  RW.SHAPE.road = (el, _f, s, now, arg) => {
    const [pace, motion, line] = arg.split(':'),
      v = at(s, now, pace, motion, line === '1');
    if (el.style.offsetDistance !== v) el.style.offsetDistance = v;
  };

  const idOf = (s: Stage) => s.stage + (s.lane ? '/' + s.lane : '');
  // cars: who is drawn on it; two cars at once stand beside each other, lane 1 above the line and lane 2 below it
  function road(s: Stage, d: Design, cars: { s: Stage; no: number }[], line: boolean, now: number): string {
    const c = hex(s.colour),
      p = line ? PATH.line : PATH[s.type === 'pointToPoint' ? 'sprint' : s.type === 'crossover' ? 'crossover' : 'loop'],
      n = s.run?.points.length || (isLoop(s) ? Math.max(1, s.laps) * (s.splits + 1) : s.splits + 1),
      passed = (i: number) => (F.bothOf(s) || [s]).some(x => x.run?.points[i]?.state === 'done'),
      dot = (x: number, y: number, i: number) => `<circle class="ltk-dot${passed(i) ? ' on' : ''}" cx="${x}" cy="${y}" r="3.4"/>`,
      flag = (x: number, y: number) => `<path d="M${x} ${y - 8}v16" stroke="currentColor" stroke-width="3"/>`;
    let g = `<path d="${p}" class="ltk-edge"/><path d="${p}" class="ltk-way" stroke="${c}"/>`;
    if (line) {
      if (n <= 24) for (let i = 0; i < n - 1; i++) g += dot(Math.round((12 + 196 * ((i + 1) / n)) * 10) / 10, 14, i);
      g += flag(12, 14) + flag(208, 14);
    } else if (isLoop(s)) g += s.type === 'crossover' ? flag(64, 14) + flag(64, 56) : flag(100, 14);
    else g += '<circle cx="10" cy="60" r="4" fill="#2bd94a"/>' + flag(210, 12) + spots(n - 1).slice(0, n - 1).map(([x, y], i) => dot(x, y, i)).join(''); // prettier-ignore
    for (const c of cars) {
      const out = c.s.state === 'MaxTime' || c.s.state === 'DNF',
        body = `<rect x="-10" y="-7" width="20" height="14" rx="3.5"/><text y="4" text-anchor="middle">${c.no}</text>`;
      g += `<g class="ltk-car${out ? ' out' : ''}" data-lv="road ${idOf(c.s)} ${d.pace}:${d.motion}:${line ? 1 : 0}" style="offset-path:path('${p}');offset-rotate:0deg;offset-distance:${at(c.s, now, d.pace, d.motion, line)}">${cars.length > 1 ? `<g transform="translate(0 ${c.s.lane === 1 ? -7 : 7})">${body}</g>` : body}</g>`; // prettier-ignore
    }
    return `<svg class="ltk-road" viewBox="0 ${line ? 0 : -2} 220 ${line ? 28 : 74}" aria-hidden="true">${g}</svg>`;
  }

  // ---- the chart ----
  const NOTE = 'Certain at every split, lap line and finish; in between at the pace of ';
  const PACE: Record<string, string> = { track: 'the best run', median: 'the runs before', average: 'the runs before', last: 'the last run' }; // prettier-ignore
  /** the cars this chart is about; null: every car */
  function wanted(f: SF.RallyFrame, d: Design): ((id: string) => boolean) | null {
    const same = (a: unknown, b: unknown) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase(); // prettier-ignore
    if (d.drivers === 'class') return id => same(f.cars[id]?.classId, d.classId);
    if (d.drivers === 'group') return id => same(f.cars[id]?.group, d.group);
    if (d.drivers === 'hand') {
      const nos = (String(d.numbers).match(/\d+/g) || []).map(Number);
      return id => nos.includes(f.cars[id]?.no);
    }
    return null;
  }
  function words(f: SF.RallyFrame, s: Stage): string {
    const r = s.run!,
      last = r.points.filter(p => p.state === 'done').pop();
    if (s.state === 'Running' && last)
      return `${esc(last.label)}${last.gapUs === null ? '' : ` <b class="${last.gapUs > 0 ? 'ltk-slow' : 'ltk-fast'}">${RW.gap(f, last.gapUs)}</b>`}`;
    return RW.stateWord(s);
  }
  // (two cars at once: both lanes on one road)
  function cell(f: SF.RallyFrame, s: Stage, d: Design, line: boolean, want: ReturnType<typeof wanted>, now: number): string {
    const both = F.bothOf(s)?.filter(x => !want || want(x.run!.entryId)),
      top = `<span class="ltk-no" style="background:${hex(s.colour)}">${s.stage}</span><b>${esc(s.name)}</b>`,
      time = (x: Stage) => (d.labels ? `<span class="ltk-time" data-lv="clock ${idOf(x)} ">${RW.clock(f, x, now)}</span>` : '');
    if (both?.length) {
      const no = (x: Stage) => f.cars[x.run!.entryId].no;
      return `<div class="ltk-cell"><div class="ltk-top">${top}</div>${road(s, d, both.map(x => ({ s: x, no: no(x) })), line, now)}${both.map(x => `<div class="ltk-low"><small>Lane ${x.lane} · ${no(x)}</small><b>${esc(f.cars[x.run!.entryId].name)}</b><span>${words(f, x)}</span>${time(x)}</div>`).join('')}</div>`; // prettier-ignore
    }
    const id = s.run?.entryId,
      c = id ? f.cars[id] : null,
      mine = !!c && (!want || want(id!));
    return `<div class="ltk-cell${mine ? '' : ' free'}"><div class="ltk-top">${top}${mine ? time(s) : ''}</div>${road(s, d, mine ? [{ s, no: c!.no }] : [], line, now)}<div class="ltk-low">${mine ? `<b>${esc(c!.name)}</b><span>${words(f, s)}</span>` : `<span>${c ? `Car ${c.no} is on this stage` : 'No car on this stage'}</span>`}</div></div>`; // prettier-ignore
  }
  const empty = (s: string) => `<div class="race-chart-empty">${esc(s)}</div>`;
  /** which stages: all, the one of the screen, or a fixed one; a sentence when there is none */
  function stagesOf(f: SF.RallyFrame, d: Design, screen: number | null): Stage[] | string {
    if (d.trackStage === 'screen') {
      const s = screen === null ? null : F.stageAt(f, screen);
      return s ? [s] : 'This screen has no stage of its own. Choose one in Live Screens, or show all stages.';
    }
    if (d.trackStage !== 'all') {
      const s = F.stageAt(f, Number(d.trackStage));
      return s ? [s] : `This rally has no stage ${d.trackStage}.`;
    }
    const want = wanted(f, d),
      on = f.stages.filter(s => d.empty || (F.bothOf(s) || [s]).some(x => x.run && (!want || want(x.run.entryId))));
    return on.length ? on : f.stages.length ? 'No car is on a stage now.' : 'This rally has no stages yet.';
  }
  const FULL = [26, 12.2],
    LINE = [24, 7]; // (the width and the height of one stage, in letters)
  function html(f: SF.RallyFrame, d: Design, w: number, h: number, screen: number | null, now: number, titled = false): string {
    if (titled) h -= 18;
    const list = stagesOf(f, d, screen);
    if (typeof list === 'string') return empty(list);
    const more = list.some(s => F.bothOf(s)) ? 1.6 : 0; // (a line for the second car)
    const fit = ([ew, one]: number[]) => {
      const eh = one + more;
      let best = { em: 0, cols: 1 };
      for (let cols = 1; cols <= list.length; cols++) {
        const em = Math.min(w / cols / ew, (h - 24) / Math.ceil(list.length / cols) / eh);
        if (em > best.em) best = { em, cols };
      }
      return best;
    };
    let line = d.drawing === 'line',
      best = fit(line ? LINE : FULL);
    if (!line && best.em < 9) {
      // (no room for the roads: straight lines)
      line = true;
      best = fit(LINE);
    }
    if (best.em < 7) return empty('Enlarge Live Track, or show one stage');
    const want = wanted(f, d),
      note = list.some(s => s.run) ? NOTE + PACE[d.pace] : '';
    return `<div class="race-chart ltk${titled ? ' titled' : ''}" role="group" aria-label="${esc(d.name)}" style="--st:${Math.min(40, Math.floor(best.em * 10) / 10)}px"><div class="ltk-grid" style="grid-template-columns:repeat(${best.cols},minmax(0,1fr))">${list.map(s => cell(f, s, d, line, want, now)).join('')}</div>${d.legend ? `<div class="chart-note" title="${esc(note)}">${esc(note)}</div>` : ''}</div>`;
  }
  // (kept while the frame is the same: only the clocks and the cars move, and tick() moves those)
  const drawn = new WeakMap<object, Map<string, string>>();
  type Shown = { html: string; tick: (el: HTMLElement) => void };
  function content(d: Design, S: Partial<SF.RallyShared>, size: { width: number; height: number } | undefined, titled = false): Shown {
    const f = S.rally!,
      { width, height } = size || { width: 480, height: 290 },
      screen = S.rallyScreen?.stage ?? null,
      key = [f.rev, Math.round(width), Math.round(height), screen, titled, JSON.stringify(d)].join('|');
    let m = drawn.get(f);
    if (!m) drawn.set(f, (m = new Map()));
    if (!m.has(key)) {
      if (m.size > 16) m.clear();
      m.set(key, html(f, d, width, height, screen, S.nowUs ?? f.at.us, titled));
    }
    const out = m.get(key)!;
    return { html: out, tick: el => RW.tick(el, S, out) };
  }
  const api = { content, html, share, legs, along, stagesOf };
  root.StageTrack = api;
  if (node) module!.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var StageTrack: typeof StageTrackLib;
