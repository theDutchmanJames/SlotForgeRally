// The Performance page of App Settings: the gauges, the report and its Copy button; and the same report for "Save diagnostics".
// The frames of this window are only watched while the report is on the screen, and the core of the app only looks while somebody asks (perfstats.js): the page, or the row that is
// kept every 30 seconds while a rally is open. How the hall and the screens keep up is counted by screenmeter.js. The figures and the texts are made in perf.js.
const PerfUI = (() => {
  let monitor: ReturnType<typeof Perf.createMonitor> | null = null,
    watchers = 0,
    raf: number | null = null,
    observer: PerformanceObserver | null = null,
    loafObserver: PerformanceObserver | null = null;
  const mon = () => monitor || (monitor = Perf.createMonitor());
  const frame = (t: number) => {
    mon().frame(t);
    if (typeof Quiet !== 'undefined') mon().skipped(Quiet.skipped(), t);
    raf = watchers > 0 && typeof requestAnimationFrame === 'function' ? requestAnimationFrame(frame) : null;
  };
  // somebody is looking at a figure: the frames are watched. Returns what to call when they stop looking.
  function watch() {
    watchers++;
    if (watchers === 1) {
      mon().reset();
      if (typeof requestAnimationFrame === 'function') raf = requestAnimationFrame(frame);
      try {
        if (typeof PerformanceObserver === 'function' && !observer) {
          observer = new PerformanceObserver(l => l.getEntries().forEach(e => mon().long(e.duration, e.startTime + e.duration)));
          observer.observe({ entryTypes: ['longtask'] });
        }
      } catch (x) {
        observer = null; /* no long task figures here */
      }
      // the browser's own account of every frame over 50 ms (1.60.1): how much was script, how much was drawing the page (not in every browser)
      try {
        if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame')) {
          loafObserver = new PerformanceObserver(l =>
            l.getEntries().forEach(e => {
              const x = Perf.loafFrom(e);
              if (x) mon().loaf(x, e.startTime + e.duration);
            })
          );
          loafObserver.observe({ type: 'long-animation-frame' });
        }
      } catch (x) {
        loafObserver = null;
      }
    }
    let on = true;
    return () => {
      if (!on) return;
      on = false;
      watchers--;
      if (watchers === 0) {
        if (raf !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
        raf = null;
        if (observer) {
          try {
            observer.disconnect();
          } catch (x) {
            /* gone */
          }
          observer = null;
        }
        if (loafObserver) {
          try {
            loafObserver.disconnect();
          } catch (x) {
            /* gone */
          }
          loafObserver = null;
        }
      }
    };
  }
  // something that happened, for the report ("Live Screens opened")
  const mark = (txt: string | null) => {
    try {
      mon().mark(txt);
    } catch (x) {
      /* a note that does not fit is left out */
    }
  };
  // a rally is open (screenmeter.js tells): a row of the report every 30 seconds
  let rows: (() => void) | null = null;
  const rallyOpened = (wall: number) => {
    mon().rallyOpened(wall);
    mark('Rally opened');
    rows?.();
    rows = timer(() => void row(), Perf.HIST_EVERY);
  };
  const rallyClosed = () => {
    if (!rows) return;
    rows();
    rows = null;
    mon().rallyClosed();
    mark('Rally closed');
  };
  const row = async (main?: ReturnType<typeof Perf.cleanMain>) => {
    try {
      if (!mon().due()) return;
      const m = main || (await ask(true)),
        o = rallyOf(m);
      const pm = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory; // (Chromium's own: not in the DOM types)
      if (o) mon().sample(o, m, { heapMB: typeof pm?.usedJSHeapSize === 'number' ? pm.usedJSHeapSize / 1048576 : null });
    } catch (x) {
      console.error('A row of the Performance report could not be made:', x);
    }
  };
  // the rally that is open, as the report has it: this window knows which screens there are, the core has what each of their windows told
  function rallyOf(m: ReturnType<typeof Perf.cleanMain>): SF.PerfRally | null {
    const since = typeof ScreenMeter !== 'undefined' ? ScreenMeter.rally() : null;
    if (since === null) return null;
    const screens = (typeof LiveHost !== 'undefined' ? LiveHost.set().screens : []).filter(s => s.on);
    return {
      since,
      hall: ScreenMeter.hall.figures(),
      page: ScreenMeter.page.figures(),
      screens: screens.map(s => {
        const w = m?.windows.find(x => x.live && x.no === s.no);
        return { no: s.no, kind: s.kind === 'browser' ? 'browser' : 'window', figures: w?.figures ?? null, age: w?.age ?? 0 };
      })
    };
  }
  // is the place of an element on the screen? (looked at through its parent: the line itself is hidden until there is something to say)
  const visible = (el: HTMLElement | null) => {
    if (!el) return false;
    const p = el.parentElement;
    return !p || typeof p.getClientRects !== 'function' || p.getClientRects().length > 0;
  };
  const ask = async (light = false) => {
    try {
      return typeof api !== 'undefined' && api && typeof api.perfStats === 'function' ? Perf.cleanMain(await api.perfStats(light)) : null;
    } catch (x) {
      return null;
    }
  };
  const timer = (f: () => void, ms: number) => {
    const id = setInterval(f, ms);
    return () => clearInterval(id);
  };

  // the look of the page that decides how heavy it is to draw (the depth, and since 1.60.3 the widgets on their own layers): the report says it, so a copied report needs no explanation
  function lookOf() {
    try {
      const S: SF.Settings | null = typeof state !== 'undefined' && state ? state.settings : null;
      if (!S || typeof Depth === 'undefined') return null;
      const lvl = Depth.levelOf(S.depth),
        name = String((Depth.LEVELS.find(l => l[0] === lvl) || [0, ''])[1]).replace(/ \(.*\)$/, '');
      return { depth: name + (lvl ? ` (${lvl})` : ''), layers: Depth.layersOn(S) };
    } catch (e) {
      return null;
    }
  }
  // the big pictures of the widgets as short links (1.60.6, picmemo.js): whether it is on and how many pictures are kept, so a copied report says it
  function linksOf() {
    try {
      return typeof PicMemo !== 'undefined' && typeof PicMemo.linkStats === 'function' ? PicMemo.linkStats() : null;
    } catch (e) {
      return null;
    }
  }
  const nameOf = (type: string) => (typeof Widgets !== 'undefined' && Widgets.def(type)?.label) || type;
  const make = (r: SF.PerfSnapshot, main: ReturnType<typeof Perf.cleanMain>) =>
    Perf.report(r, main, {
      when: new Date().toLocaleString(),
      wall: Date.now(),
      screen: typeof window !== 'undefined' ? { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio } : null,
      look: lookOf(),
      links: linksOf(),
      rally: rallyOf(main),
      nameOf
    });
  /** the report as the page shows it, for "Save diagnostics": this window is watched for a second first, when nobody was looking */
  async function text(): Promise<string> {
    const unwatch = watch(),
      fresh = watchers === 1;
    try {
      if (fresh) await new Promise(done => setTimeout(done, 1200));
      const main = await ask();
      return make(mon().snapshot(), main);
    } finally {
      unwatch();
    }
  }
  // the gauges above the report
  function gauges(el: HTMLElement | null | undefined, main: ReturnType<typeof Perf.cleanMain>) {
    if (!el) return;
    const html = Perf.gauges(rallyOf(main), main).map(x => `<span class="pg pg-${x.tone}" data-g="${x.key}"><small>${x.label}</small><b>${x.value}</b>${x.sub ? `<i>${x.sub}</i>` : ''}</span>`).join(''); // prettier-ignore
    el.hidden = !html;
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  // the report in a box (App Settings > Performance): out is the element it is written to, vis where the gauges are, copy the button, msg where it says "Copied."
  function panel(o: { out: HTMLElement | null; vis?: HTMLElement | null; copy?: HTMLElement | null; msg?: HTMLElement | null }) {
    const out = o.out;
    if (!out) return () => {};
    let unwatch: (() => void) | null = null,
      busy = false,
      gone = false,
      last = '';
    const show = async () => {
      if (gone || busy) return;
      if (out.isConnected === false) return stop();
      if (!visible(out)) {
        if (unwatch) {
          unwatch();
          unwatch = null;
        }
        return;
      } // (the folder is closed: nothing is measured and nothing is shown)
      if (!unwatch) unwatch = watch();
      busy = true;
      const main = await ask();
      busy = false;
      if (gone) return;
      await row(main);
      last = make(mon().snapshot(), main);
      out.textContent = last;
      gauges(o.vis, main);
    };
    const off = timer(show, 1000),
      stop = () => {
        if (gone) return;
        gone = true;
        off();
        if (unwatch) {
          unwatch();
          unwatch = null;
        }
      };
    if (o.copy)
      o.copy.onclick = async () => {
        const msg = o.msg || { textContent: '' };
        const main = await ask();
        last = make(mon().snapshot(), main);
        out.textContent = last;
        try {
          await navigator.clipboard.writeText(last);
          msg.textContent = 'Copied. Paste it in a message.';
        } catch (x) {
          msg.textContent = 'Could not copy: select the text and copy it with Ctrl+C.';
        }
      };
    show();
    return stop;
  }

  return {
    watch,
    watching: () => watchers,
    mark,
    rallyOpened,
    rallyClosed,
    text,
    panel,
    monitor: mon
  };
})();
if (typeof module !== 'undefined') module.exports = PerfUI;
