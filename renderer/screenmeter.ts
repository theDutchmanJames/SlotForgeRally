// How a screen keeps up (SlotForge Rally): the frames of one screen, how long it draws them itself, and which widgets take that time. One meter for the
// page of Hall Control, one for the hall itself (it looks at the timing 50 times a second, on every page), and one in the window of each live screen,
// which tells its figures to the main process (livewindows.ts). The Performance report puts them side by side (perf.ts).
// It counts all the time, because "worst since the rally was opened" would else only know the moments that somebody looked. So it only adds numbers up,
// in a pile for every second: no list of frames, nothing on the page is measured. Pure: the clock is given.
const ScreenMeterLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const PILES = 30, // (seconds that are kept: a row of the report is about half a minute)
    NOW = 10,
    /** a gap of over a minute is a computer that slept, not a slow screen */
    SLEPT_MS = 60000,
    TYPES_MAX = 60;
  interface Pile {
    sec: number;
    frames: number;
    gap: number;
    ms: number;
    draw: number;
  }
  interface MeterOptions {
    now?: () => number;
    wall?: () => number;
  }
  const num = (v: unknown, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(0, v)) : 0);
  const r1 = (v: number) => Math.round(v * 10) / 10,
    r2 = (v: number) => Math.round(v * 100) / 100;

  function create(o: MeterOptions = {}) {
    const clock = o.now || (() => performance.now()),
      wallNow = o.wall || Date.now;
    let piles: Pile[] = [],
      last: number | null = null, // the frame before
      from: number | null = null, // since when it is on without a break
      seenWall = 0,
      worst = { gap: 0, draw: 0, long: 0 },
      since = wallNow(),
      types = new Map<string, [number, number]>(); // (ms in all, the longest part)
    function pile(t: number): Pile {
      const sec = Math.floor(t / 1000);
      let p = piles[piles.length - 1];
      if (!p || p.sec !== sec) {
        piles.push((p = { sec, frames: 0, gap: 0, ms: 0, draw: 0 }));
        if (piles.length > PILES + 1) piles.shift();
      }
      return p;
    }
    // the last n seconds (null: it has not been on long enough to say something about them)
    function over(n: number, t: number): SF.MeterSpan | null {
      if (from === null || t - from < 1000) return null;
      const list = piles.filter(p => t - p.sec * 1000 <= n * 1000),
        start = Math.max(from, list.length ? list[0].sec * 1000 : from, t - n * 1000),
        s = Math.max(1, (t - start) / 1000),
        sum = (k: 'frames' | 'ms') => list.reduce((a, p) => a + p[k], 0),
        top = (k: 'gap' | 'draw') => list.reduce((a, p) => Math.max(a, p[k]), 0),
        frames = sum('frames');
      // (it stands still at this moment: the frame that does not come counts already)
      const open = last === null ? 0 : t - last;
      return { seconds: Math.round(s), fps: Math.round(frames / s), gap: Math.round(Math.max(top('gap'), open < SLEPT_MS ? open : 0)), avg: frames ? r2(sum('ms') / frames) : 0, draw: r1(top('draw')) }; // prettier-ignore
    }
    let left: SF.MeterFigures | null = null; // (what it was when the screen was last on)
    const meter = {
      /** a frame: when it began, and how long the app drew for it */
      frame(t: number, ms: number) {
        if (from === null) {
          from = t;
          piles = [];
          left = null;
        }
        const p = pile(t);
        p.frames++;
        p.ms += ms;
        if (ms > p.draw) p.draw = ms;
        if (ms > worst.draw) worst.draw = ms;
        if (last !== null) {
          const gap = t - last;
          if (gap > 0 && gap < SLEPT_MS) {
            if (gap > p.gap) p.gap = gap;
            if (gap > worst.gap) worst.gap = gap;
          }
        }
        last = t;
        seenWall = 0;
      },
      /** the time that one widget took */
      widget(type: string, ms: number) {
        let x = types.get(type);
        if (!x) {
          if (types.size >= TYPES_MAX) return;
          types.set(type, (x = [0, 0]));
        }
        x[0] += ms;
        if (ms > x[1]) x[1] = ms;
      },
      /** the browser says that the window stood still for so long */
      long(ms: number) {
        if (ms > worst.long && ms < SLEPT_MS) worst.long = ms;
      },
      /** the screen is not on the display (another page, or a hidden window): that is no slow screen */
      away() {
        if (from === null) return;
        left = meter.figures();
        seenWall = left.at = wallNow();
        from = last = null;
      },
      /** a rally is opened: the worst figures start again */
      open(wall = wallNow()) {
        since = wall;
        worst = { gap: 0, draw: 0, long: 0 };
        types = new Map();
        if (from === null) left = null;
      },
      figures(t = clock()): SF.MeterFigures {
        const on = from !== null;
        return {
          on,
          at: on ? wallNow() : seenWall,
          now: on ? over(NOW, t) : (left?.now ?? null),
          half: on ? over(PILES, t) : null,
          since,
          worst: { gap: Math.round(worst.gap), draw: r1(worst.draw), long: Math.round(worst.long) },
          widgets: [...types]
            .sort((a, b) => b[1][0] - a[1][0])
            .slice(0, 4)
            .map(([type, [ms, max]]) => ({ type, ms: Math.round(ms), max: r1(max) }))
        };
      }
    };
    return meter;
  }
  // the figures of another window, made safe (they come over a link)
  function clean(v: unknown): SF.MeterFigures | null {
    const x = v as Partial<SF.MeterFigures> | null;
    if (!x || typeof x !== 'object' || typeof x.since !== 'number' || !Number.isFinite(x.since)) return null;
    const span = (s: unknown): SF.MeterSpan | null => {
      const y = s as Partial<SF.MeterSpan> | null | undefined;
      return y && typeof y === 'object' && typeof y.fps === 'number' ? { seconds: num(y.seconds, 60), fps: num(y.fps, 1000), gap: num(y.gap, SLEPT_MS), avg: num(y.avg, SLEPT_MS), draw: num(y.draw, SLEPT_MS) } : null; // prettier-ignore
    };
    return {
      on: x.on === true,
      at: num(x.at, 1e14),
      now: span(x.now),
      half: span(x.half),
      since: num(x.since, 1e14),
      worst: { gap: num(x.worst?.gap, SLEPT_MS), draw: num(x.worst?.draw, SLEPT_MS), long: num(x.worst?.long, SLEPT_MS) },
      widgets: (Array.isArray(x.widgets) ? x.widgets : [])
        .filter(w => w && typeof w === 'object' && /^[\w:-]{1,40}$/.test(String(w.type)))
        .slice(0, 4)
        .map(w => ({ type: String(w.type), ms: num(w.ms, 1e12), max: num(w.max, SLEPT_MS) }))
    };
  }
  /** the browser tells a meter when this window stood still for over 50 ms, and when it is hidden (it gets no frames then); gives what stops it */
  function watch(m: { long(ms: number): void; away(): void }): () => void {
    const hide = () => {
      if (document.hidden) m.away();
    };
    document.addEventListener('visibilitychange', hide);
    let o: PerformanceObserver | null = null;
    try {
      o = new PerformanceObserver(l => l.getEntries().forEach(e => m.long(e.duration)));
      o.observe({ entryTypes: ['longtask'] });
    } catch {
      o = null; // (a browser that does not tell)
    }
    return () => {
      document.removeEventListener('visibilitychange', hide);
      o?.disconnect();
    };
  }

  // the two of the main window: the page of Hall Control, and the hall itself
  const page = create(),
    hall = create();
  let stop: (() => void) | null = null,
    open: number | null = null;
  const pub = {
    create,
    clean,
    watch,
    page,
    hall,
    /** when the rally that is open was opened (epoch ms); null: none is */
    rally: () => open,
    opened() {
      open = Date.now();
      page.open(open);
      hall.open(open);
      stop?.();
      stop = typeof document !== 'undefined' ? watch(page) : null;
      if (typeof PerfUI !== 'undefined') PerfUI.rallyOpened?.(open);
    },
    closed() {
      open = null;
      page.away();
      hall.away();
      stop?.();
      stop = null;
      if (typeof PerfUI !== 'undefined') PerfUI.rallyClosed?.();
    }
  };
  root.ScreenMeter = pub;
  if (typeof module !== 'undefined') module.exports = pub;
  return pub;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ScreenMeter: typeof ScreenMeterLib;
