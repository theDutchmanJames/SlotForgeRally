// Hall Control words and small pieces (SlotForge Rally): number plates, stage tiles, class badges, lamps, times and clock moments as every part of Hall
// Control shows them, the words of the run states, and the patcher that only touches what changed. No state, no clock.
const HallTextLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const node = typeof module !== 'undefined';
  const U: typeof RallyUnitsLib = node ? require!('../rally/units.js') : root.RallyUnits;
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const COLOURS = ['#2f9fc5', '#76a747', '#e08a2e', '#9b7be0', '#d65a8a'];
  const colourOf = (s: { stage: number; colour?: string } | null | undefined) =>
    /^#[0-9a-f]{3,8}$/i.test(s?.colour || '') ? s!.colour! : COLOURS[((s?.stage || 1) - 1) % COLOURS.length];
  const ico = (n: string, size = 16) => (typeof Icons !== 'undefined' && Icons.has(n) ? Icons.svg(n, { size, stroke: 2 }) : '');

  // ---- times ----
  type Show = SF.RallyShow & { longTimes?: 'clock' | 'seconds' };
  const time = (us: number | null | undefined, how: Show = {}) => U.fmtStage(us, how);
  const gap = (us: number | null | undefined, how: Show = {}) => U.fmtGap(us, how);
  const two = (n: number) => String(n).padStart(2, '0');
  // a moment for people: 20:43 or 20:42:22
  function hm(wall: number | null | undefined, sec = false): string {
    if (wall === null || wall === undefined || !Number.isFinite(wall)) return '–';
    // (with seconds: the nearest one)
    const d = new Date(sec ? Math.round(wall / 1000) * 1000 : wall);
    return `${two(d.getHours())}:${two(d.getMinutes())}${sec ? ':' + two(d.getSeconds()) : ''}`;
  }
  // a stretch of time: 0:48, 12:04, 1:02:30 (never below zero)
  function mmss(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000)),
      h = Math.floor(s / 3600);
    return h ? `${h}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
  }
  // the time to go (or gone by) between two moments: 12:04, 1:02:30, and from 24 hours on the days of the calendar: '34 days'
  const midday = (wall: number) => new Date(wall).setHours(12, 0, 0, 0);
  function away(from: number, to: number): string {
    return Math.abs(to - from) < 864e5
      ? mmss(Math.abs(to - from))
      : plural(Math.abs(Math.round((midday(to) - midday(from)) / 864e5)), 'day');
  }
  /** the time to go to a moment: as away, and 0:00 once it is there */
  const toGo = (now: number, wall: number | null | undefined) => away(now, now + Math.max(0, Math.ceil(((wall ?? 0) - now) / 1000) * 1000));
  // how late: '4 min', '2 h 10 min', '7 days'
  function late(min: number): string {
    if (min < 120) return `${min} min`;
    return min < 1440 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}` : plural(Math.floor(min / 1440), 'day');
  }
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // '2026-11-24' → '24 Nov' (with the year: '24 Nov 2026')
  function day(date: string | undefined, year = false): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date || '');
    return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}${year ? ' ' + m[1] : ''}` : '';
  }
  // A typed time in µs: '27.10', '27,10', '1:02.34', or laps added up: '12.10+11.86'. null: not a time.
  function parse(text: string): number | null {
    const parts = String(text).trim().replaceAll(',', '.').split('+');
    let us = 0;
    for (const p of parts) {
      const m = /^\s*(?:(\d{1,3}):)?(\d{1,4})(?:\.(\d{0,6}))?\s*$/.exec(p);
      if (!m || (m[1] !== undefined && Number(m[2]) > 59)) return null;
      us += (Number(m[1] || 0) * 60 + Number(m[2])) * U.US + Number((m[3] || '').padEnd(6, '0'));
    }
    return us > 0 ? us : null;
  }

  // ---- pieces ----
  const mono = (s: unknown) => `<span class="rh-mono">${esc(s)}</span>`;
  const tile = (s: { stage: number; colour?: string }, size: '' | 'sm' | 'lg' = '') =>
    `<span class="rh-st-tile${size === 'sm' ? ' sm' : size ? ' rh-lg' : ''}" style="--sc:${colourOf(s)}">${esc(s.stage)}</span>`;
  const plate = (no: unknown, small = false) => `<span class="rh-plate${small ? ' rh-small' : ''}">${esc(no)}</span>`;
  function badge(event: SF.RallyEvent, classId: string | null | undefined, dot = false): string {
    const c = event.classes.find(x => x.id === classId);
    if (!c) return '';
    const cc = /^#[0-9a-f]{3,8}$/i.test(c.colour || '') ? c.colour : '#8a93a0';
    const m = root.RallyArt ? root.RallyArt.mark({ id: c.id }) : '';
    return `<span class="rh-cls${dot ? ' rh-dot' : ''}${m ? ' ra-on' : ''}" style="--cc:${cc}" title="${esc(c.name)}">${m}${dot ? '' : esc(c.name)}</span>`;
  }
  const className = (event: SF.RallyEvent, classId: string | null | undefined) => event.classes.find(c => c.id === classId)?.name || '';
  function lamps(of: number, reds: number, green = false): string {
    return `<span class="rh-lamps5" role="img" aria-label="${green ? 'green' : `${reds} of ${of} reds`}">${Array.from({ length: of }, (_, i) => `<i${green ? ' class="rh-g"' : i < reds ? ' class="rh-r"' : ''}></i>`).join('')}</span>`;
  }
  const PERSON =
    '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="15" r="7" fill="currentColor" opacity=".55"/><path d="M6 38c1.5-8 7-12 14-12s12.5 4 14 12" fill="currentColor" opacity=".55"/></svg>';
  const face = (photo: string) =>
    `<span class="rh-av">${/^(data:image\/|blob:|avatars\/|sfpic:|file:)/.test(photo) ? `<img src="${esc(photo)}" alt="">` : PERSON}</span>`;
  // the car of an entry in words: 'Mini Cooper S · junior'
  const carOf = (e: SF.RallyEntry) => [e.carName, e.tags.includes('junior') ? 'junior' : ''].filter(Boolean).join(' · ');
  const nameOf = (e: SF.RallyEntry | null | undefined) => e?.driverName || (e ? `Car ${e.no}` : '');

  // what a stage is, in one line: 'Lap loop · 3 laps · gravel · standing start'
  const TYPE = { lapLoop: 'Lap loop', pointToPoint: 'Point-to-point', crossover: 'Two-lane loop with crossover', longLoop: 'Long loop' };
  const START = { standing: 'standing start', flying: 'flying start', power: 'start on power', manual: 'started by hand' };
  const plural = (n: number, one: string, more = one + 's') => `${n} ${n === 1 ? one : more}`;
  function stageText(c: SF.RallyStageCfg): string {
    const s = c.stage;
    return [
      TYPE[s.type],
      s.type === 'lapLoop'
        ? plural(s.laps, 'lap')
        : s.type === 'crossover'
          ? s.crossoverMode === 'parallel'
            ? plural(s.laps, 'lap') + ' a lane'
            : plural(s.laps, 'double lap')
          : '',
      s.surface,
      s.splits ? plural(s.splits, 'split') : '',
      s.type === 'crossover' ? '' : START[c.run.startType]
    ]
      .filter(Boolean)
      .join(' · ');
  }

  // ---- run states: the class of its colour and its word ----
  const STATE: Record<SF.RallyDeskState, [string, string]> = {
    Idle: ['idle', 'Idle'],
    CarCalled: ['call', 'Car called'],
    Practice: ['prac', 'Practice'],
    Ready: ['ready', 'Ready'],
    Countdown: ['count', 'Countdown'],
    JumpStart: ['jump', 'Jump start'],
    Running: ['run', 'Running'],
    Finished: ['fin', 'Finished'],
    MaxTime: ['max', 'Max time'],
    DNF: ['dnf', 'DNF'],
    Void: ['void', 'Void · re-run'],
    Closed: ['closed', 'Closed']
  };
  const stateClass = (s: SF.RallyDeskState) => 'rh-rs-' + STATE[s][0];
  const stateWord = (s: SF.RallyDeskState) => STATE[s][1];
  // the result of a stage in a cell: '49.12', '120.00 MT', 'DNF'
  const resultText = (r: SF.RallyResult | null | undefined, how: Show) =>
    !r || r.status === null
      ? '–'
      : r.status === 'ok'
        ? time(r.shownUs ?? r.measuredUs, how)
        : r.status === 'MT'
          ? time(r.shownUs ?? r.measuredUs, how) + ' MT'
          : r.status;

  // ---- live values and patching ----
  // a value that changes while a clock runs: the page fills it by its name, so the text around it is only written once
  const live = (name: string, tag = 'span', cls = '') => `<${tag} data-live="${name}"${cls ? ` class="${cls}"` : ''}></${tag}>`;
  const fill = (html: string, values: Record<string, string>) =>
    html.replace(/(data-live="([\w-]+)"[^>]*>)(?=<\/)/g, (_, open: string, name: string) => open + esc(values[name] ?? ''));
  const seen = new WeakMap<object, string>();
  // writes a part of the page only when it is another text than last time; true: written
  function patch(el: HTMLElement | null | undefined, html: string): boolean {
    if (!el || seen.get(el) === html) return false;
    seen.set(el, html);
    el.innerHTML = html;
    return true;
  }
  function text(el: Element | null | undefined, value: string) {
    if (el && el.textContent !== value) el.textContent = value;
  }

  // the colour of a timing source: green, amber, or red when its stage is not timed by it
  const levelClass = (l: SF.StageHardware['level'] | undefined) =>
    l === 'ok' ? '' : l === 'warn' ? ' rh-amber' : l ? ' rh-lost' : ' rh-off';

  /** the road behind the name of the rally, where there is no header picture (Home, and the page home of a live screen) */
  const HERO_ART = `<svg class="rm-art" viewBox="0 0 1600 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d="M-40 190C180 60 300 230 520 130S860 20 1040 120s300 90 620-60" fill="none" stroke="currentColor" stroke-opacity=".09" stroke-width="46"/><path d="M-40 190C180 60 300 230 520 130S860 20 1040 120s300 90 620-60" fill="none" stroke="currentColor" stroke-opacity=".28" stroke-width="2" stroke-dasharray="18 14"/>${COLOURS.map((c, i) => `<circle cx="${[170, 520, 860, 1140, 1440][i]}" cy="${[103, 130, 58, 146, 112][i]}" r="9" fill="${c}"/>`).join('')}</svg>`;
  // the question what the first crossing after the green was (RallyRun.firstOf), and its two answers: on the desk, in the run detail and on a phone.
  // early: the car had left before the green
  // p2p: it crossed the start line of a stage from point to point again, whose clock runs from the departure
  type First = Pick<SF.RallyFirst, 'early' | 'p2p'>;
  const firstAsk = ({ early, p2p }: First) =>
    p2p
      ? 'left early, then crossed the start line again: was that its start?'
      : early
        ? 'left early: was its next crossing of the line the start, or a lap?'
        : 'late start, or the start beam missed the car';
  const firstSaid = ({ early, p2p }: First): ['start' | 'lap', string][] => [
    ['start', p2p ? 'Yes, time it from there' : early ? 'It was the start' : 'It was a late start'],
    ['lap', p2p ? 'No, time it from green' : 'It was a lap']
  ];

  const api = { firstAsk, firstSaid, HERO_ART, START, TYPE, esc, ico, COLOURS, colourOf, time, gap, hm, mmss, away, toGo, late, day, parse, mono, tile, plate, badge, className, lamps, levelClass, face, carOf, nameOf, plural, stageText, stateClass, stateWord, resultText, live, fill, patch, text }; // prettier-ignore
  root.HallText = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HallText: typeof HallTextLib;
