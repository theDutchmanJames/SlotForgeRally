// The Performance report: what the app and its screens are doing while they run, so a slow computer (a Raspberry Pi) can be looked at instead of guessed about.
// Three sides: this window measures its own frames and long tasks (createMonitor) while somebody looks; the core of the app (main.js, perfstats.js) tells about the processes, the
// graphics, the screen and the computer; and the hall, the page of Hall Control and every live screen count how they keep up all the time (screenmeter.js). This file puts them
// together as gauges and as a report that can be copied and that "Save diagnostics" writes down. Pure, so it can be tested without a screen.
const PerfLib = (function (root: typeof globalThis) {
  const WINDOW = 10000,
    FPS_WINDOW = 2000,
    /** a live screen tells its figures every two seconds: older ones are not of now */
    LATE_MS = 10000; // (the figures are over the last ten seconds; the frames a second over the last two)
  const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  const num = <D>(v: unknown, lo: number, hi: number, d: D) => (isNum(v) ? Math.min(hi, Math.max(lo, v)) : d);
  const text = (v?: string | number | null | undefined, n = 200) =>
    typeof v === 'string'
      ? v
          .replace(/[\u0000-\u001f]/g, ' ')
          .trim()
          .slice(0, n)
      : '';
  const r1 = (v: number) => Math.round(v * 10) / 10;
  const f1 = (v: number | null | undefined) => (isNum(v) ? String(r1(v)) : '–');
  const f0 = (v: number | null | undefined): any => (isNum(v) ? String(Math.round(v)) : '–'); // any: a number's text: f0(x) / 10 makes it a number again (report)

  // ---- this window: frames, long tasks, and a row every 30 seconds while a rally is open ----
  const HIST_EVERY = 30000,
    HIST_MAX = 240,
    MARKS_MAX = 40;
  const mean = <T>(a: T[], f: (x: T) => number) => (a.length ? a.reduce((n: number, x: T) => n + f(x), 0) / a.length : 0);
  function createMonitor(o: SF.PerfMonitorOptions = {}) {
    const clock = o.now || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const wallNow = o.wall || Date.now;
    const st: SF.PerfMonitorState = {
      frames: [],
      longs: [],
      skip: [],
      loafs: [],
      last: null,
      started: null,
      rally: null,
      hist: [],
      histAt: null,
      marks: []
    };
    const prune = (a: [number, ...unknown[]][], t: number, w: number) => {
      while (a.length && t - a[0][0] > w) a.shift();
    };
    const begin = (t: number) => {
      if (st.started === null) st.started = t;
    };
    const due = (t = clock()) => st.rally !== null && (st.histAt === null || t - st.histAt >= HIST_EVERY - 500); // (a timer comes a little early now and then)
    return {
      // a frame was drawn (called from requestAnimationFrame): t in ms
      frame(t = clock()) {
        begin(t);
        if (st.last !== null) {
          st.frames.push([t, t - st.last]);
        }
        st.last = t;
        prune(st.frames, t, WINDOW);
      },
      // the window was stuck for ms (a long task)
      long(ms: number, t = clock()) {
        begin(t);
        if (isNum(ms) && ms >= 0) {
          st.longs.push([t, ms]);
        }
        prune(st.longs, t, WINDOW);
      },
      // the total of writes to the page that were left out (quiet.js), at this moment
      skipped(total: string | number, t = clock()) {
        begin(t);
        if (isNum(total)) st.skip.push([t, total]);
        prune(st.skip, t, WINDOW);
      },
      // a long animation frame (a frame that took over 50 ms; see loafFrom)
      loaf(x: SF.PerfLoaf | null, t = clock()) {
        begin(t);
        if (x && isNum(x.dur) && x.dur <= 2000) {
          st.loafs.push([t, x]);
        }
        prune(st.loafs, t, WINDOW);
      }, // (as with a frame: over two seconds is a window that was hidden, not a slow frame; 1.60.3)
      // something happened that is worth knowing when the figures are read (a rally was opened, a page was chosen): it gets the clock time
      mark(txt?: string | number | null, wall = wallNow()) {
        const s = text(txt, 80);
        if (!s) return;
        st.marks.push({ at: wall, text: s });
        while (st.marks.length > MARKS_MAX) st.marks.shift();
      },
      // a rally is opened: the rows start again. They stay when it is closed, so a report copied afterwards still has them.
      rallyOpened(wall = wallNow()) {
        st.rally = wall;
        st.hist = [];
        st.histAt = null;
      },
      rallyClosed() {
        st.rally = null;
      },
      due,
      // a row of the history: only once in 30 seconds, and only while a rally is open
      sample(
        o: SF.PerfRally,
        m: any, // any: cleanMain's answer; perfui.ts passes it as unknown
        extra: { heapMB?: number | null } | null,
        t = clock()
      ) {
        if (!o || !due(t)) return false;
        st.histAt = t;
        const e = extra || {},
          on = [o.page, ...o.screens.map(x => (x.age > LATE_MS ? null : x.figures))].flatMap(x => (x?.on && x.half ? [x.half] : []));
        st.hist.push({
          at: Math.max(0, Math.round((wallNow() - st.rally!) / 1000)),
          hall: o.hall.half?.gap ?? null,
          fps: on.length ? Math.min(...on.map(x => x.fps)) : null,
          gap: on.length ? Math.max(...on.map(x => x.gap)) : null,
          screens: on.length,
          memMB: m ? Math.round(m.procs.memoryMB) : null,
          cpu: m ? Math.round(m.procs.total) : null,
          heapMB: isNum(e.heapMB) ? Math.round(e.heapMB) : null
        });
        while (st.hist.length > HIST_MAX) st.hist.shift();
        return true;
      },
      // the window figures start again (somebody looks again); the rows and the marks stay
      reset() {
        st.frames.length = st.longs.length = st.skip.length = st.loafs.length = 0;
        st.last = null;
        st.started = null;
      },
      snapshot(t = clock()) {
        [st.frames, st.longs, st.skip, st.loafs].forEach(a => prune(a, t, WINDOW));
        const seen = st.started === null ? 0 : Math.min(WINDOW, t - st.started),
          fspan = Math.min(FPS_WINDOW, seen);
        const inWin = st.frames.filter((f: number[]) => t - f[0] <= FPS_WINDOW).length;
        const sk =
          st.skip.length >= 2 && st.skip[st.skip.length - 1][0] > st.skip[0][0]
            ? (st.skip[st.skip.length - 1][1] - st.skip[0][1]) / ((st.skip[st.skip.length - 1][0] - st.skip[0][0]) / 1000)
            : null;
        const lf = st.loafs.map((x: [number, SF.PerfLoaf]) => x[1]);
        const tops = Object.create(null);
        lf.forEach((x: SF.PerfLoaf) => {
          if (x.top) tops[x.top.name] = (tops[x.top.name] || 0) + x.top.ms;
        });
        const loaf = lf.length
          ? {
              count: lf.length,
              avg: mean(lf, (x: SF.PerfLoaf) => x.dur),
              max: Math.max(...lf.map((x: SF.PerfLoaf) => x.dur)),
              script: mean(lf, (x: SF.PerfLoaf) => x.script),
              render: mean(lf, (x: SF.PerfLoaf) => x.render),
              forced: mean(lf, (x: SF.PerfLoaf) => x.forced),
              top: Object.keys(tops)
                .map(k => ({ name: k, ms: tops[k] / lf.length }))
                .sort((a, b) => b.ms - a.ms)
                .slice(0, 3)
            }
          : null;
        const out: SF.PerfSnapshot = {
          seconds: r1(seen / 1000),
          fps: fspan >= 500 ? Math.round(inWin / (fspan / 1000)) : null,
          slowest: st.frames.length ? Math.round(Math.max(...st.frames.map((f: number[]) => f[1]))) : null,
          longCount: st.longs.length,
          longMax: st.longs.length ? Math.round(Math.max(...st.longs.map((l: number[]) => l[1]))) : 0,
          skipped: sk === null ? null : Math.max(0, Math.round(sk)),
          loaf
        };
        out.history = st.hist.map((h: SF.PerfHistoryRow) => ({ ...h }));
        out.marks = st.marks.map((x: SF.PerfMark) => ({ ...x }));
        return out;
      }
    };
  }
  // a long animation frame (the browser's own account of a frame over 50 ms: how much was script, how much was drawing the page, how much of the script made the page measure itself) made safe
  function loafFrom(e: SF.PerfLoafEntry | null): SF.PerfLoaf | null {
    if (!e || typeof e !== 'object' || !isNum(e.duration) || e.duration < 0) return null;
    const start = isNum(e.startTime) ? e.startTime : 0,
      end = start + e.duration,
      rs = isNum(e.renderStart) && e.renderStart > 0 ? e.renderStart : null;
    const scripts = (Array.isArray(e.scripts) ? e.scripts : [])
      .slice(0, 60)
      .filter((s: SF.PerfLoafScript) => s && typeof s === 'object' && isNum(s.duration) && s.duration >= 0);
    const script = Math.min(
        e.duration,
        scripts.reduce((n: number, s: SF.PerfLoafScript) => n + s.duration!, 0)
      ),
      forced = Math.min(
        script,
        scripts.reduce(
          (n: number, s: SF.PerfLoafScript) =>
            n + (isNum(s.forcedStyleAndLayoutDuration) && s.forcedStyleAndLayoutDuration > 0 ? s.forcedStyleAndLayoutDuration : 0),
          0
        )
      );
    const big = scripts.reduce((m: SF.PerfLoafScript | null, s: SF.PerfLoafScript) => (!m || s.duration! > m.duration! ? s : m), null);
    const file = (u?: string) =>
      text(
        String(u || '')
          .split('/')
          .pop()!
          .split('?')[0],
        30
      );
    return {
      dur: e.duration,
      script,
      render: rs === null ? 0 : Math.max(0, end - rs),
      forced,
      top: big
        ? {
            name: [text(big.sourceFunctionName, 40) || text(big.invoker, 40) || 'script', file(big.sourceURL)].filter(Boolean).join(' '),
            ms: big.duration!
          }
        : null
    };
  }

  // ---- what the core of the app tells (perfstats.js), made safe: it comes over a link, and an old or odd answer must not break the page ----
  const TYPE_OF: Record<string, string> = { Tab: 'window', GPU: 'graphics', Browser: 'core' };
  const isOn = (v: string) => typeof v === 'string' && v.startsWith('enabled');
  // 1.61.0: the database as the core tells it (renderer/perf.js only cleans it and puts it in words): the size of the file and its full saves, the settings file, the biggest tables
  function cleanDatabase(raw: any) {
    // any: wire data, checked below
    const db = raw && typeof raw === 'object' ? raw : {},
      f = db.file && typeof db.file === 'object' ? db.file : null,
      s = db.settings && typeof db.settings === 'object' ? db.settings : {};
    return {
      has: !!f,
      sqlite:
        db.backend === 'sqlite'
          ? {
              bytes: num(db.physicalBytes, 0, 1e15, 0),
              mediaBytes: num(db.media?.bytes, 0, 1e15, 0),
              mediaCount: num(db.media?.count, 0, 1e12, 0),
              uniqueCount: num(db.media?.uniqueCount, 0, 1e12, 0),
              savedBytes: num(db.media?.savedBytes, 0, 1e15, 0),
              reusableBytes: num(db.reusableBytes, 0, 1e15, 0),
              freeBytes: isNum(db.freeBytes) ? num(db.freeBytes, 0, 1e15, 0) : null
            }
          : null,
      file: {
        bytes: num(f && f.bytes, 0, 1e12, 0),
        saves: num(f && f.saves, 0, 1e9, 0),
        lastMs: num(f && f.lastMs, 0, 1e7, 0),
        maxMs: num(f && f.maxMs, 0, 1e7, 0),
        textMs: num(f && f.textMs, 0, 1e7, 0),
        fileMs: num(f && f.fileMs, 0, 1e7, 0),
        failed: num(f && f.failed, 0, 1e9, 0),
        background: !!(f && f.background),
        on: !!(f && f.on),
        bgSaves: num(f && f.bgSaves, 0, 1e9, 0),
        bgMaxMs: num(f && f.bgMaxMs, 0, 1e7, 0)
      },
      settings: {
        bytes: num(s.bytes, 0, 1e12, 0),
        writes: num(s.writes, 0, 1e9, 0),
        lastMs: num(s.lastMs, 0, 1e7, 0),
        maxMs: num(s.maxMs, 0, 1e7, 0),
        failed: num(s.failed, 0, 1e9, 0)
      },
      tables: (Array.isArray(db.tables) ? db.tables : [])
        .filter((x: any) => x && typeof x === 'object' && isNum(x.bytes) && text(x.name, 40)) // any: wire data
        .slice(0, 5)
        .map((x: any) => ({ name: text(x.name, 40), bytes: num(x.bytes, 0, 1e12, 0) })), // any: wire data
      total: num(db.total, 0, 1e12, 0)
    };
  }
  // a size in words: 'adjust 412 KB' / '147.2 MB'
  const sizeText = (n: number) => (!isNum(n) ? '–' : n < 1e6 ? `${f1(n / 1e3)} KB` : `${f1(n / 1e6)} MB`);
  function cleanMain(raw: any) {
    // any: wire data, checked below
    if (!raw || typeof raw !== 'object') return null;
    const procs: Record<string, number> & {
      window: number;
      graphics: number;
      core: number;
      other: number;
      total: number;
      memoryMB: number;
    } = {
      window: 0,
      graphics: 0,
      core: 0,
      other: 0,
      total: 0,
      memoryMB: 0
    };
    const byPid: Record<number, { cpu: number; memMB: number }> = {}; // (the window processes by number, so a window can be given its own CPU and memory)
    (Array.isArray(raw.metrics) ? raw.metrics.slice(0, 64) : []).forEach((p: any) => {
      // any: wire data
      if (!p || typeof p !== 'object') return;
      const k = TYPE_OF[p.type] || 'other',
        c = num(p.cpu, 0, 10000, 0);
      procs[k] += c;
      procs.total += c;
      procs.memoryMB += num(p.memMB, 0, 1e6, 0);
      if (k === 'window' && isNum(p.pid)) byPid[p.pid] = { cpu: c, memMB: num(p.memMB, 0, 1e6, 0) };
    });
    Object.keys(procs).forEach(k => {
      procs[k] = r1(procs[k]);
    });
    const gs = raw.gpuStatus && typeof raw.gpuStatus === 'object' ? raw.gpuStatus : {},
      compositing = gs.gpu_compositing !== undefined ? gs.gpu_compositing : gs.compositing;
    const status: Record<string, string> = {};
    ['gpu_compositing', 'compositing', 'rasterization', 'opengl', 'webgl', 'webgl2', 'canvas_oop_rasterization', 'vulkan'].forEach(k => {
      if (typeof gs[k] === 'string') status[k] = text(gs[k], 40);
    });
    const d = raw.display && typeof raw.display === 'object' ? raw.display : {},
      o = raw.os && typeof raw.os === 'object' ? raw.os : {},
      v = raw.versions && typeof raw.versions === 'object' ? raw.versions : {};
    const th = raw.thermal && typeof raw.thermal === 'object' ? raw.thermal : {},
      lag = raw.lag && typeof raw.lag === 'object' ? raw.lag : {};
    const windows: SF.PerfWindow[] = (Array.isArray(raw.windows) ? raw.windows : [])
      .filter((w: any) => w && typeof w === 'object') // any: wire data
      .slice(0, 24)
      .map((w: any) => {
        // any: wire data
        const pr = byPid[w.pid] || null;
        return {
          no: num(w.no, 0, 1000, 0),
          main: w.main === true,
          live: !!w.live,
          visible: w.visible !== false,
          minimized: !!w.minimized,
          focused: !!w.focused,
          pid: isNum(w.pid) ? w.pid : null,
          cpu: pr ? r1(pr.cpu) : null,
          memMB: pr ? Math.round(pr.memMB) : null,
          shares: false,
          figures: root.ScreenMeter?.clean(w.figures) ?? null,
          age: num(w.age, 0, 1e10, 0)
        };
      });
    windows.forEach((w: SF.PerfWindow) => {
      w.shares = w.pid !== null && windows.some((x: SF.PerfWindow) => x !== w && x.pid === w.pid);
    }); // (two windows in one process: their figures are the same, and are of both together)
    const stalls: { at: number; ms: number }[] = (Array.isArray(raw.stalls) ? raw.stalls : [])
      .filter((s: any) => s && isNum(s.at) && isNum(s.ms)) // any: wire data
      .slice(-10)
      .map((s: any) => ({ at: s.at, ms: Math.round(num(s.ms, 0, 3.6e6, 0)) })); // any: wire data
    const marks: SF.PerfMark[] = (Array.isArray(raw.marks) ? raw.marks : [])
      .filter((x: any) => x && isNum(x.at)) // any: wire data
      .map((x: any) => ({ at: x.at, text: text(x.text, 100) })) // any: wire data
      .filter((x: SF.PerfMark) => x.text)
      .slice(-20);
    return {
      procs,
      windows,
      stalls,
      marks,
      gpu: {
        drawsWindow: compositing === undefined ? null : isOn(compositing),
        drawsContent: gs.rasterization === undefined ? null : isOn(gs.rasterization),
        status,
        device: text(raw.gpuDevice, 160)
      },
      display: {
        width: num(d.width, 0, 100000, 0),
        height: num(d.height, 0, 100000, 0),
        scale: num(d.scale, 0, 20, 1),
        count: num(d.count, 0, 64, 1)
      },
      session: text(raw.session, 20),
      switches: (Array.isArray(raw.switches) ? raw.switches : [])
        .slice(0, 12)
        .map((s: string) => text(s, 60))
        .filter(Boolean),
      os: {
        platform: text(o.platform, 20),
        arch: text(o.arch, 20),
        release: text(o.release, 40),
        model: text(o.model, 80),
        cpuModel: text(o.cpuModel, 80),
        cpus: num(o.cpus, 0, 1024, 0),
        memoryMB: num(o.memoryMB, 0, 1e7, 0),
        freeMB: num(o.freeMB, 0, 1e7, 0),
        load: (Array.isArray(o.load) ? o.load : [])
          .slice(0, 3)
          .map((x: string | number | null) => num(x, 0, 10000, 0))
          .map(r1)
      },
      thermal: {
        tempC: isNum(th.tempC) ? r1(num(th.tempC, -50, 200, 0)) : null,
        mhz: isNum(th.mhz) ? Math.round(num(th.mhz, 0, 20000, 0)) : null,
        maxMhz: isNum(th.maxMhz) ? Math.round(num(th.maxMhz, 0, 20000, 0)) : null,
        governor: text(th.governor, 30)
      },
      versions: { app: text(v.app, 20), electron: text(v.electron, 20), chrome: text(v.chrome, 30), node: text(v.node, 20) },
      lag: {
        max10: isNum(lag.max10) ? Math.round(num(lag.max10, 0, 3.6e6, 0)) : null,
        max60: isNum(lag.max60) ? Math.round(num(lag.max60, 0, 3.6e6, 0)) : null,
        all: isNum(lag.all) ? Math.round(num(lag.all, 0, 3.6e6, 0)) : null
      },
      database: cleanDatabase(raw.database),
      at: isNum(raw.at) ? raw.at : null
    };
  }

  // ---- small helpers for the texts ----
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const clockText = (at: number) => {
    const d = new Date(at);
    return isNum(at) && !Number.isNaN(d.getTime()) ? `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` : '–';
  };
  const spanText = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`);
  const rowTime = (s: number) => `${Math.floor(s / 60)}:${pad2(s % 60)}`;
  const thin = <T>(a: T[], n: number) =>
    a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.round((i * (a.length - 1)) / (n - 1))]); // (at most n rows, the first and the last always there)

  // ---- the screens of the rally, in words ----
  const fresh = (x: SF.PerfScreen) => (x.age <= LATE_MS ? x.figures : null);
  // [name, figures] of every screen that this app draws and that is on now
  const onNow = (o?: SF.PerfRally | null): [string, SF.MeterFigures & { now: SF.MeterSpan }][] =>
    !o
      ? []
      : (
          [['Hall Control', o.page], ...o.screens.map(x => [`Live screen ${x.no}`, fresh(x)])] as [string, SF.MeterFigures | null][]
        ).flatMap(
          ([name, f]) => (f?.on && f.now ? [[name, f as SF.MeterFigures & { now: SF.MeterSpan }]] : []) as any // any: a list of pairs
        );
  const spanWords = (n: SF.MeterSpan) =>
    `${f0(n.fps)} frames a second, slowest frame ${f0(n.gap)} ms, drawing ${f1(n.avg)} ms a frame, at most ${f1(n.draw)} ms`;
  function screenLines(o?: SF.PerfRally | null) {
    if (!o) return ['Rally: none is open, so no screen of a rally is measured'];
    const L = [`Rally: open since ${clockText(o.since)}`];
    const h = o.hall.now;
    L.push(
      `The hall (timing and rules, on every page): ${h ? `looks ${f0(h.fps)} times a second, ${f1(h.avg)} ms each, longest pause ${f0(h.gap)} ms (last ${f0(h.seconds)} seconds)` : 'measuring'}`
    );
    const p = o.page;
    L.push(
      p.on
        ? `Hall Control: ${p.now ? spanWords(p.now) : 'measuring'}`
        : `Hall Control: not on the screen now${p.now ? `; when it was last there (${clockText(p.at)}): ${spanWords(p.now)}` : ''}`
    );
    for (const x of o.screens) {
      const f = x.figures,
        name = `Live screen ${x.no}: `;
      if (x.kind === 'browser') L.push(name + 'in a browser on another device, which is not measured here');
      else if (!f) L.push(name + 'opening, no figures yet');
      else if (x.age > LATE_MS) L.push(name + `no figures for ${f0(x.age / 1000)} seconds: that window stands still, or is hidden`);
      else L.push(name + (!f.on ? 'hidden or minimized' : f.now ? spanWords(f.now) : 'measuring'));
    }
    if (!o.screens.length) L.push('Live screens: none is open');
    return L;
  }
  function worstLines(o: SF.PerfRally | null | undefined, wall: number, nameOf: (type: string) => string) {
    if (!o) return [];
    const row = (name: string, f: SF.MeterFigures) =>
      `  ${name}${f.since > o.since + 1000 ? ` (measured since ${clockText(f.since)})` : ''}: slowest frame ${f0(f.worst.gap)} ms, most drawing in a frame ${f1(f.worst.draw)} ms, window stood still ${f.worst.long ? `up to ${f0(f.worst.long)} ms` : 'never over 50 ms'}`;
    const L = [
      '',
      `Worst since the rally was opened (${clockText(o.since)}, ${spanText(Math.max(0, Math.round((wall - o.since) / 1000)))} ago), of the screens that are open:`,
      `  The hall: longest pause ${f0(o.hall.worst.gap)} ms, longest look ${f1(o.hall.worst.draw)} ms`,
      o.page.at || o.page.on ? row('Hall Control', o.page) : '  Hall Control: not shown yet'
    ];
    for (const x of o.screens) if (x.figures) L.push(row(`Live screen ${x.no}`, x.figures));
    const wid = o.screens.filter(x => x.figures?.widgets.length);
    if (wid.length) {
      L.push('', 'Widgets that took most of the drawing on the live screens (in all, and the longest part at once):');
      for (const x of wid)
        L.push(
          `  Live screen ${x.no}: ` +
            x
              .figures!.widgets.map(w => `${nameOf(w.type)} ${w.ms >= 1000 ? f1(w.ms / 1000) + ' s' : f0(w.ms) + ' ms'} (${f1(w.max)} ms)`)
              .join(' · ')
        );
    }
    return L;
  }

  // ---- the gauges above the report: the figures that say whether everything keeps up, each with how healthy it is ----
  // -> [{ key, label, value, sub, tone: 'good' | 'warn' | 'bad' | 'wait' }]
  function gauges(o: SF.PerfRally | null | undefined, m: ReturnType<typeof cleanMain>) {
    const g = [],
      tone = (v: number, warn: number, bad: number, low?: boolean) =>
        low ? (v >= warn ? 'good' : v >= bad ? 'warn' : 'bad') : v <= warn ? 'good' : v <= bad ? 'warn' : 'bad';
    if (o) {
      const h = o.hall.now;
      g.push(
        h
          ? { key: 'hall', label: 'Hall', value: `${f0(h.gap)} ms`, sub: 'longest pause, last 10 s', tone: tone(h.gap, 60, 150) }
          : { key: 'hall', label: 'Hall', value: 'measuring…', sub: '', tone: 'wait' }
      );
      const on = onNow(o);
      if (on.length) {
        const least = on.reduce((a, b) => (b[1].now.fps < a[1].now.fps ? b : a)),
          gap = on.reduce((a, b) => (b[1].now.gap > a[1].now.gap ? b : a)),
          draw = on.reduce((a, b) => (b[1].now.avg > a[1].now.avg ? b : a));
        g.push({ key: 'fps', label: 'Fewest frames', value: `${f0(least[1].now.fps)}/s`, sub: least[0], tone: tone(least[1].now.fps, 50, 30, true) }); // prettier-ignore
        g.push({ key: 'slowest', label: 'Slowest frame', value: `${f0(gap[1].now.gap)} ms`, sub: gap[0], tone: tone(gap[1].now.gap, 50, 150) }); // prettier-ignore
        g.push({ key: 'draw', label: 'Drawing a frame', value: `${f1(draw[1].now.avg)} ms`, sub: draw[0], tone: tone(draw[1].now.avg, 8, 16) }); // prettier-ignore
      }
    }
    if (m) {
      g.push({
        key: 'cpu',
        label: 'App CPU',
        value: `${f0(m.procs.total)}%`,
        sub: `of one core${m.os.cpus ? `, of ${m.os.cpus}` : ''}`,
        tone: tone(m.procs.total, (m.os.cpus || 1) * 40, (m.os.cpus || 1) * 70)
      });
      if (m.lag.max10 !== null)
        g.push({
          key: 'stall',
          label: 'Core stalled',
          value: `${m.lag.max10} ms`,
          sub: 'up to, last 10 s',
          tone: tone(m.lag.max10, 50, 100)
        });
    }
    return g;
  }

  // ---- notes: what the figures may mean (only what the figures show; none when all is well) ----
  function notes(r: SF.PerfSnapshot | null, m: ReturnType<typeof cleanMain>, o?: SF.PerfRally | null) {
    const n = [];
    if (m) {
      if (m.gpu.drawsWindow === false)
        n.push(
          'The window is drawn in software: the processor does all the drawing, which is the most common reason for a slow screen on a Raspberry Pi. Look at the graphics lines of the report.'
        );
      else if (m.gpu.drawsContent === false)
        n.push('The graphics card draws the window but not what is in it (text, shadows, pictures): the processor does that part.');
      if (m.thermal.tempC !== null && m.thermal.tempC >= 80)
        n.push(`The processor is hot (${m.thermal.tempC} °C): it slows itself down to cool off. A fan or a heat sink helps.`);
      else if (m.thermal.mhz && m.thermal.maxMhz && m.thermal.mhz < m.thermal.maxMhz * 0.7)
        n.push(
          `The processor runs at ${m.thermal.mhz} MHz of ${m.thermal.maxMhz} MHz. That can be the power saving, or the heat; look at the temperature.`
        );
      if (m.lag.max10 !== null && m.lag.max10 >= 100)
        n.push(`The core of the app was stuck for ${m.lag.max10} ms in the last ten seconds: the whole window waits when that happens.`);
      if (m.database && m.database.has) {
        const dfn = m.database.file;
        if (!dfn.on && dfn.maxMs >= 150)
          n.push(
            `Saving the whole database (${sizeText(dfn.bytes)}) took up to ${f0(dfn.maxMs)} ms, and the core waits for it. Settings are written apart and in the background; a change to a driver, a car, a rulebook or a finished rally writes the whole file. Switch on 'Save changes to the database in the background' (App Settings > Performance) and the core can go on while the file is written.`
          );
        if (dfn.on && dfn.bgMaxMs >= 100)
          n.push(
            `Making the text of a save in the background took the core up to ${f0(dfn.bgMaxMs)} ms. That happens when everything has to be made again (after removing something, a restore or an import); the next saves are quick.`
          );
        if (m.database.file.failed) n.push(`${m.database.file.failed} save(s) of the database could not be written.`);
        if (m.database.settings.failed) n.push(`${m.database.settings.failed} write(s) of the settings file could not be done.`);
      }
      if (m.os.memoryMB && m.os.freeMB && m.os.freeMB < m.os.memoryMB * 0.1)
        n.push(`The computer is nearly out of memory (${m.os.freeMB} MB of ${m.os.memoryMB} MB free).`);
      if (m.os.cpus && m.procs.total > m.os.cpus * 70) n.push('The app uses nearly all of the processor.');
    }
    if (m) {
      if (m.windows.filter((w: SF.PerfWindow) => w.live).length > 1 && onNow(o).some(x => x[1].now.fps < 30))
        n.push('Every live screen is a window that draws by itself: each one that you close makes the computer lighter.');
      const big = m.stalls.filter((s: { at: number; ms: number }) => s.ms >= 500).pop();
      if (big) n.push(`The core of the app was stuck for ${big.ms} ms at ${clockText(big.at)}.`);
    }
    if (r) {
      if (r.loaf && r.loaf.render >= 5 && r.loaf.render > r.loaf.script)
        n.push('In the slow frames more time goes in drawing the page (style, layout, paint) than in the scripts of the app.');
      if (r.loaf && r.loaf.forced >= 5 && r.loaf.forced >= r.loaf.script * 0.25)
        n.push(
          `In the slow frames ${f0(r.loaf.forced)} ms of the scripts is the page measuring itself again and again (layout forced by a script).`
        );
      const h = r.history || [];
      if (h.length >= 3) {
        const a = h[0],
          b = h[h.length - 1];
        if (a.heapMB !== null && b.heapMB !== null && b.heapMB >= a.heapMB * 2 && b.heapMB - a.heapMB >= 100)
          n.push(`The memory of this window grew from ${a.heapMB} MB to ${b.heapMB} MB during the rally.`);
        if (a.memMB !== null && b.memMB !== null && b.memMB >= a.memMB * 1.5 && b.memMB - a.memMB >= 500)
          n.push(`The memory of the app grew from ${a.memMB} MB to ${b.memMB} MB during the rally.`);
      }
      if (r.fps !== null && r.fps < 25) n.push(`This window draws ${f0(r.fps)} frames a second: it looks jerky below about 30.`);
      if (r.longCount) n.push(`This window was stuck ${r.longCount} time(s) in the last ten seconds, the longest ${r.longMax} ms.`);
    }
    if (o) {
      const h = o.hall.now;
      if (h && h.gap >= 150)
        n.push(
          `The hall did not look at the timing for ${f0(h.gap)} ms. A board with its own clock still has the right times; the keys and the lights on the screen are late then.`
        );
      for (const [name, f] of onNow(o)) {
        if (f.now.fps < 25) n.push(`${name} draws ${f0(f.now.fps)} frames a second: it looks jerky below about 30.`);
        if (f.now.avg > 16)
          n.push(`${name} needs ${f1(f.now.avg)} ms to draw a frame, and has 17 for 60 frames a second: use fewer widgets in its layout.`);
      }
    }
    return n;
  }

  // ---- the parts of the report that say how the rally went ----
  function detail(
    r: SF.PerfSnapshot | null,
    m: ReturnType<typeof cleanMain>,
    o: SF.PerfRally | null,
    wall: number,
    nameOf: (type: string) => string
  ) {
    const L = [];
    if (r) {
      if (r.loaf) {
        L.push(
          '',
          `Slow frames (over 50 ms) in the last ${f0(Math.min(10, r.seconds))} seconds: ${r.loaf.count}, ${f0(r.loaf.avg)} ms on average, the longest ${f0(r.loaf.max)} ms. On average: scripts ${f0(r.loaf.script)} ms (of which the page measuring itself ${f0(r.loaf.forced)} ms), drawing the page ${f0(r.loaf.render)} ms${r.loaf.script + r.loaf.render < r.loaf.avg * 0.25 ? ' (the browser does not say where the rest of the time went)' : ''}`
        );
        if (r.loaf.top.length) L.push('  slowest scripts: ' + r.loaf.top.map((x: SF.PerfPart) => `${x.name} ${f0(x.ms)} ms`).join(' · '));
      }
    }
    worstLines(o, wall, nameOf).forEach(x => L.push(x));
    if (r) {
      if (r.history && r.history.length) {
        L.push(
          '',
          'Since the rally was opened, one row every 30 seconds (time, longest pause of the hall, the slowest of the screens that are on, app memory, memory of this window, CPU of the app):'
        );
        thin(r.history, 24).forEach((h: SF.PerfHistoryRow) =>
          L.push(
            `  ${rowTime(h.at)}  hall ${f0(h.hall)} ms · ${h.screens ? `${h.screens} screen${h.screens === 1 ? '' : 's'}: ${f0(h.fps)} frames/s, slowest frame ${f0(h.gap)} ms` : 'no screen on'} · app ${f0(h.memMB)} MB · window ${f0(h.heapMB)} MB · CPU ${f0(h.cpu)}%`
          )
        );
      }
    }
    if (m && m.windows.length) {
      L.push('', `Windows (${m.windows.length} open):`);
      m.windows.forEach((w: SF.PerfWindow) =>
        L.push(
          `  ${w.live ? `Live screen ${w.no || ''}`.trim() : w.main ? 'Main window' : 'Another window'}: ${w.cpu === null ? 'CPU unknown' : 'CPU ' + f0(w.cpu) + '%'}, ${w.memMB === null ? 'memory unknown' : w.memMB + ' MB'}${w.shares ? ' (one process for both windows)' : ''}${w.visible ? '' : ', hidden'}${w.minimized ? ', minimized' : ''}${w.focused ? ', in front' : ''}`
        )
      );
    }
    if (m && m.stalls.length)
      L.push(
        '',
        'The core of the app was stuck for over 100 ms at: ' +
          m.stalls.map((s: { at: number; ms: number }) => `${clockText(s.at)} (${s.ms} ms)`).join(', ')
      );
    const ev = ((r && r.marks) || [])
      .concat((m && m.marks) || [])
      .sort((a: SF.PerfMark, b: SF.PerfMark) => a.at - b.at)
      .slice(-24);
    if (ev.length) {
      L.push('', 'What happened (clock time):');
      ev.forEach((x: SF.PerfMark) => L.push(`  ${clockText(x.at)}  ${x.text}`));
    }
    return L;
  }

  // ---- the report (to copy and send) ----
  // extra: what only the window knows: { version, when, screen: {w, h, dpr}, look: {depth, layers} | null, links: {on, count, bytes} | null (1.60.6), rally: PerfRally | null, nameOf }
  function report(
    r: SF.PerfSnapshot,
    m: any, // any: cleanMain's answer; perfui.ts passes it as unknown
    extra: SF.PerfReportExtra = {}
  ) {
    const L = [];
    const ver = text(extra.version, 20) || (m && m.versions.app);
    L.push(`SlotForge Rally${ver ? ' ' + ver : ''}: performance report${extra.when ? ' (' + text(extra.when, 40) + ')' : ''}`);
    if (m) {
      const o = m.os,
        bits = [
          o.model || o.platform + (o.arch ? ' ' + o.arch : ''),
          o.cpus ? `${o.cpus} x ${o.cpuModel || 'processor'}` : '',
          o.memoryMB ? `${f0((o.memoryMB / 1024) * 10) / 10} GB memory (${f0((o.freeMB / 1024) * 10) / 10} GB free)` : ''
        ].filter(Boolean);
      L.push('Computer: ' + bits.join(', ') + (o.release ? ` [${o.platform} ${o.release}]` : ''));
      if (o.load.some((x: number) => x > 0)) L.push(`Load average: ${o.load.join(' / ')}`);
      if (m.thermal.tempC !== null || m.thermal.mhz)
        L.push(
          `Processor: ${m.thermal.tempC !== null ? m.thermal.tempC + ' °C' : 'temperature unknown'}${m.thermal.mhz ? `, ${m.thermal.mhz} MHz` + (m.thermal.maxMhz ? ` of ${m.thermal.maxMhz} MHz` : '') : ''}${m.thermal.governor ? ', ' + m.thermal.governor : ''}`
        );
      const d = m.display;
      // (Windows has no load average: it says 0; and a screen that is not known is left out)
      if (d.width)
        L.push(
          `Screen: ${d.width} x ${d.height}${d.scale !== 1 ? ' at ' + Math.round(d.scale * 100) + '%' : ''}${d.count > 1 ? `, ${d.count} screens` : ''}${m.session ? ', ' + m.session + ' session' : ''}`
        );
      if (m.versions.electron) L.push(`Electron ${m.versions.electron}, Chromium ${m.versions.chrome}, Node ${m.versions.node}`);
      L.push(
        `Graphics: window drawn by ${m.gpu.drawsWindow === null ? 'unknown' : m.gpu.drawsWindow ? 'the graphics card' : 'SOFTWARE (the processor)'}, contents drawn by ${m.gpu.drawsContent === null ? 'unknown' : m.gpu.drawsContent ? 'the graphics card' : 'the processor'}${m.gpu.device ? ' [' + m.gpu.device + ']' : ''}`
      );
      const st = Object.keys(m.gpu.status)
        .map(k => `${k}=${m.gpu.status[k]}`)
        .join(', ');
      if (st) L.push('Graphics status: ' + st);
      if (m.switches.length) L.push('Started with: ' + m.switches.join(' '));
    } else L.push('The core of the app did not answer (a page on a phone, or an older version): only the window figures follow.');
    if (extra.screen)
      L.push(
        `Window: ${f0(extra.screen.w)} x ${f0(extra.screen.h)}${extra.screen.dpr && extra.screen.dpr !== 1 ? ' at ' + Math.round(extra.screen.dpr * 100) + '%' : ''}`
      );
    if (extra.look)
      L.push(`Look: depth ${text(extra.look.depth, 40) || 'unknown'}, widgets on their own layers: ${extra.look.layers ? 'on' : 'off'}`);
    if (extra.links && typeof extra.links === 'object')
      L.push(
        `Big pictures in the widgets as short links (1.60.6): ${extra.links.on ? 'on' : 'off'}${extra.links.on ? `, ${f0(extra.links.count)} kept, ${f1((Number(extra.links.bytes) || 0) / 1e6)} MB` : ''}`
      );
    screenLines(extra.rally).forEach(x => L.push(x));
    if (r) {
      L.push(
        `This window, frames: ${r.fps === null ? 'measuring' : r.fps + ' a second'}, slowest frame ${r.slowest === null ? '–' : r.slowest + ' ms'} (last ${f0(Math.min(10, r.seconds))} seconds)`
      );
      L.push(`This window, stuck (long tasks over 50 ms): ${r.longCount} time(s), longest ${r.longMax} ms`);
      L.push(`Writes to the page left out because the value was the same: ${r.skipped === null ? '–' : f0(r.skipped) + ' a second'}`);
    }
    if (m) {
      L.push(
        `CPU of the app (% of one core): total ${f0(m.procs.total)}, window ${f0(m.procs.window)}, graphics ${f0(m.procs.graphics)}, core ${f0(m.procs.core)}, other ${f0(m.procs.other)}; memory ${f0(m.procs.memoryMB)} MB`
      );
      L.push(
        `Core of the app stalled: up to ${m.lag.max10 === null ? '–' : m.lag.max10} ms (10 s), ${m.lag.max60 === null ? '–' : m.lag.max60} ms (60 s), ${m.lag.all === null ? '–' : m.lag.all} ms (since measuring began)`
      );
      if (m.database?.sqlite) {
        const sql = m.database.sqlite;
        L.push(
          `SQLite storage: ${sizeText(sql.bytes)} in database pages; ${f0(sql.mediaCount)} media references sharing ${f0(sql.uniqueCount)} unique bodies (${sizeText(sql.mediaBytes)}). Sharing avoids ${sizeText(sql.savedBytes)} of duplicate media. ${sizeText(sql.reusableBytes)} of database pages can be reused; deleting media may not shrink the file. ${sql.freeBytes === null ? 'Available disk space could not be read.' : sizeText(sql.freeBytes) + ' free on the database volume.'} Writes and recovery use the background SQLite worker. Storage totals refresh once a minute.`
        );
      }
      if (m.database && m.database.has) {
        const df = m.database.file,
          ds = m.database.settings,
          tb = m.database.tables;
        // (1.61.2: a save in the background keeps the core busy only for making the text; the file is written by the system's helper threads)
        const dfTail = df.background
          ? `last ${f1(df.lastMs)} ms in the core (making the text ${f1(df.textMs)}; the file was written in the background in ${f1(df.fileMs)} ms)`
          : `last ${f1(df.lastMs)} ms (making the text ${f1(df.textMs)}, writing the file ${f1(df.fileMs)})`;
        L.push(
          `Database file (1.61.0): ${sizeText(df.bytes)}, ${f0(df.saves)} saved since the app started${df.bgSaves ? `, ${f0(df.bgSaves)} of them in the background` : df.on ? ' (saving in the background is on)' : ' (saving in the background is off)'}, ${dfTail}, slowest ${f1(df.maxMs)} ms in the core, ${f0(df.failed)} failed`
        );
        L.push(
          `Settings file: ${sizeText(ds.bytes)}, ${f0(ds.writes)} written, last ${f1(ds.lastMs)} ms, slowest ${f1(ds.maxMs)} ms, ${f0(ds.failed)} failed`
        );
        if (tb.length)
          L.push(
            `Biggest parts of the database (counted, about): ${tb.map((x: { name: string; bytes: number }) => `${x.name} ${sizeText(x.bytes)}`).join(', ')}`
          );
      }
    }
    detail(r, m, extra.rally || null, extra.wall ?? Date.now(), extra.nameOf || (x => x)).forEach(x => L.push(x));
    const nn = notes(r, m, extra.rally);
    if (nn.length) {
      L.push('', 'Notes:');
      nn.forEach(x => L.push('- ' + x));
    }
    return L.join('\n');
  }

  const api = { createMonitor, loafFrom, cleanMain, gauges, report, notes, WINDOW, FPS_WINDOW, HIST_EVERY, HIST_MAX, MARKS_MAX, LATE_MS };
  root.Perf = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Perf: typeof PerfLib;
