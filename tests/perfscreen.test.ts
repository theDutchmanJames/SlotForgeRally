// The Performance page of App Settings: the gauges, the report and Copy report, the rows of a rally that is open, and the report for "Save diagnostics",
// against a stand-in for the app window (the frames come from a timer here, and the figures of the core of the app from a made-up answer).
const vm = require('vm'),
  fs = require('fs'),
  path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'main/schema.js');
let fails = 0;
process.on('unhandledRejection', (e: unknown) => {
  console.log('UNHANDLED:', (e as Error).stack || (e as Error).message);
  process.exit(1);
});
/** a stand-in for a page element (mk): what the app set on it; any other member reads as a function that gives another stand-in */
interface FakeEl extends SF.ScreenTestElement {
  /** (mk() starts with it) */
  disabled: boolean;
  /** (set by the test: whether the element is on the page) */
  isConnected?: boolean;
  parentElement: { classList?: { toggle(): void }; getClientRects?: () => object[] };
}
const mk = (): FakeEl =>
  new Proxy(
    {
      innerHTML: '',
      style: {},
      dataset: {},
      hidden: false,
      value: '',
      checked: false,
      disabled: false,
      parentElement: { classList: { toggle() {} } },
      classList: { add() {}, remove() {}, toggle() {} }
    },
    {
      get: (t, k) => (k in t ? (t as unknown as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()),
      set: (t, k, v) => {
        (t as unknown as Record<string | symbol, unknown>)[k] = v;
        return true;
      }
    }
  );
const els: Record<string, FakeEl> = {};
const copied: string[] = [];
const iv = new Set(),
  raf: { calls: number; cancelled: number; last: ((t: number) => void) | null } = { calls: 0, cancelled: 0, last: null }; // (the timers that are running, and the frames the page asked for)
/** what the app gives a PerformanceObserver: it is called with the entries the browser saw */
type PerfObserverCallback = (list: { getEntries(): unknown[] }) => void;
class PO {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare static last: PO;
  declare static all: PO[];
  declare static supportedEntryTypes?: string[];
  declare cb: PerfObserverCallback;
  declare disconnected: boolean;
  declare observed: any; // any: test fake (what the app passed to observe: entryTypes for the long tasks or type for the frames, read by the tests without checks)
  constructor(cb: PerfObserverCallback) {
    PO.last = this;
    (PO.all = PO.all || []).push(this);
    this.cb = cb;
    this.observed = null;
    this.disconnected = false;
  }
  observe(o: object) {
    this.observed = o;
  }
  disconnect() {
    this.disconnected = true;
  }
} // (the observer of long tasks)
const keyListeners = new Set();
const document: any = {
  // any: test fake (the page's document, with the members the app uses; a test adds and takes away getElementsByTagName)
  addEventListener(t: string, f: unknown) {
    if (t === 'keydown') keyListeners.add(f);
  },
  removeEventListener(t: string, f: unknown) {
    if (t === 'keydown') keyListeners.delete(f);
  },
  querySelector: () => mk(),
  querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()),
  documentElement: { dataset: {}, style: { setProperty() {} } },
  body: { contains: () => true },
  createElement: () => mk()
};
const store: Record<string, Record<string, unknown>[]> = {
  tracks: [
    { id: 't1', name: 'Living room', lanes: 2 },
    { id: 't4', name: 'Big track', lanes: 4 }
  ],
  drivers: [
    { id: 'd1', name: 'Alex', nickname: 'Speedy', flag: 'NL' },
    { id: 'd2', name: 'Sam' },
    { id: 'd3', name: 'Kim' },
    { id: 'd4', name: 'Lee' }
  ],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })),
  layouts: [],
  rowdesigns: [],
  sessions: [],
  laps: []
};
const added = [],
  updated = [];
const sent: SF.ScreenTestSent<any, any> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, // any: wire data (the static part as the app shares it, parsed JSON); any: wire data (the merged state, parsed JSON)
  cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] },
  cmds = []; // what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api: SF.X5FakeApi = {
  // the app interface: a test adds and takes away members, and every call is wrapped below
  liveStatic: (s: unknown) => {
    sent.stat = JSON.parse(JSON.stringify(structuredClone(s)));
    sent.dyn = null;
    sent.last = null;
  },
  livePush: (d: unknown) => {
    const m: unknown = JSON.parse(JSON.stringify(structuredClone(d)));
    sent.last = m;
    sent.log.push(m);
    sent.n++;
    const r = merge(sent.dyn, m);
    if (r.ok) {
      if (!r.stale) sent.dyn = r.state;
    } else {
      sent.dyn = null;
      sent.gaps++;
    }
  },
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })),
  onLive: (f: (m: unknown) => void) => {
    cbs.dyn.push(f);
    return () => {};
  },
  onLiveStatic: (f: (m: unknown) => void) => {
    cbs.stat.push(f);
    return () => {};
  },
  liveOpen: async () => ({ second: true }),
  liveCommand: (c: unknown) => {
    cmds.push(c);
    cbs.cmd.forEach(f => f(JSON.parse(JSON.stringify(c))));
  },
  onCommand: (f: (m: unknown) => void) => {
    cbs.cmd.push(f);
    return () => {
      cbs.cmd = cbs.cmd.filter(x => x !== f);
    };
  },
  schema: async () => schema,
  getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }),
  setSettings: async (p: object) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }),
  dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])),
  customFields: async () => [],
  add: async (e: string, rec: unknown) => {
    added.push([e, rec]);
    return {};
  },
  update: async (e: string, id: string, rec: unknown) => {
    updated.push([e, id, rec]);
    return {};
  },
  remove: async () => {}
};
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = {
  ...console,
  expected: false,
  seen: 0,
  error: (...a: unknown[]) => {
    if (appConsole.expected) {
      appConsole.seen++;
      return;
    }
    console.log(
      'FAIL the app reported an error: ' +
        a
          .map(x => (x && (x as Error).stack) || x)
          .join(' ')
          .slice(0, 300)
    );
    fails++;
  }
};
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) {
  const f = api[k];
  if (typeof f === 'function')
    api[k] = (...x: unknown[]) => {
      x.forEach(v => {
        if (typeof v !== 'function') structuredClone(v);
      });
      return f(...x);
    };
}
const ctx = vm.createContext({
  document,
  api,
  console: appConsole,
  Intl,
  URL,
  Image: function () {},
  confirm: () => true,
  alert() {},
  setTimeout,
  clearTimeout,
  setInterval: (f: () => void, ms: number) => {
    const id = setInterval(f, ms);
    iv.add(id);
    return id;
  },
  clearInterval: (id: ReturnType<typeof setInterval>) => {
    iv.delete(id);
    clearInterval(id);
  },
  performance,
  requestAnimationFrame: (f: (t: number) => void) => {
    raf.calls++;
    raf.last = f;
    return setTimeout(() => f(performance.now()), 16);
  },
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => {
    raf.cancelled++;
    clearTimeout(id);
  },
  PerformanceObserver: PO,
  navigator: {
    clipboard: {
      writeText: async (t: string) => {
        copied.push(t);
      }
    }
  }
});
ctx.HomePage = { render: async () => {}, tellPick: () => {} };
ctx.__ready = true;
ctx.window = ctx;
ctx.innerWidth = 1280;
ctx.innerHeight = 720;
ctx.devicePixelRatio = 1;
let quietN = 0;
ctx.Quiet = { skipped: () => (quietN += 50) };
ctx.addEventListener = () => {};
ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand([
  'listnum.js',

  'speed.js',

  'carstats.js',
  'viewset.js',
  'picture.js',
  'uiscale.js',
  'depth.js',
  'theme.js',
  'banner.js',
  'icons.js',
  'delta.js',
  'picmemo.js',
  'weatherwidgets.js',
  'chartextras.js',
  'chartwidgets.js',
  'widgets.js',
  'frame.js',
  'widgetthemes.js',
  'laphighlights.js',
  'widgetview.js',
  'backdrop.js',
  'audiocalls.js',
  'announcer.js',
  'sound.js',
  'rallycalls.js',
  'timing.js',
  'rows.js',
  'richtext.js',
  'canvas.js',

  'widgetpreview.js',
  'adjustpad.js',
  'dirfolder.js',
  'padui.js',
  'livegrid.js',
  'homegrid.js',
  'formui.js',
  'railform.js',
  'database.js',
  'screenmeter.js',
  'perf.js',
  'perfui.js',
  'undo.js',
  'editordata.js',
  'editor.js',
  'charteditor.js',
  'audiostudio.js',
  'audioedit.js',
  'widgetbuilder.js',
  'transferui.js',
  'themeui.js',
  'hardware.js',
  'trackmate.js',
  'hardwareui.js',
  'dsui.js',
  'app.js'
]))
  vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx),
  E = (id: string): FakeEl => document.getElementById(id);
const say = (m: string, c: unknown) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

(async () => {
  await wait(50);
  run('state.autoFinalize = true');
  const P = () => vm.runInContext('PerfUI', ctx);
  const place = (el: FakeEl) => {
    el.isConnected = true;
    el.parentElement = { getClientRects: () => [{}] };
    return el;
  };
  // like the real page: when the page is drawn again the old elements are gone from it (disconnected) and new ones are made
  const fresh = () => {
    for (const id of ['perfout', 'perfvis', 'perfcopy', 'perfmsg'])
      if (els[id]) {
        els[id].isConnected = false;
        delete els[id];
      }
  };

  // ---------- App Settings > General > Performance ----------
  run("state.settings = { theme: 'dark' }; state.tab = 'settings'; state.settingsSub = 'general'");
  await run('render()');
  await wait(30);
  {
    const h = E('settingsbox').innerHTML,
      fg = h.slice(h.indexOf('data-folder="general:performance"'));
    say(
      'the General page has the folder Performance, between Pictures and Updates (2.4.0, Settings Hub: Database storage is on Backups and storage)',
      h.includes('data-folder="general:performance"') &&
        h.indexOf('data-folder="general:pictures"') < h.indexOf('data-folder="general:performance"') &&
        h.indexOf('data-folder="general:performance"') < h.indexOf('data-folder="general:updates"') &&
        !h.includes('data-folder="general:data"')
    );
    say(
      '...with the gauges, the report and the Copy report button, and without the switch of the lap race',
      !fg.includes('perfswitch') &&
        fg.includes('id="perfvis"') &&
        fg.includes('id="perfout"') &&
        fg.includes('id="perfcopy"') &&
        fg.includes('Copy report')
    );
    say(
      '...and a hint that says what the report tells',
      fg.includes('whether the hall, Hall Control and every live screen keep up') && fg.includes('is not measured here')
    );
  }

  // the report: shown in the box while the folder is open, with the figures of the core of the app, and copied
  {
    api.perfStats = async () => ({
      at: 1,
      metrics: [
        { type: 'Tab', cpu: 14.2, memMB: 300 },
        { type: 'GPU', cpu: 6.5, memMB: 100 },
        { type: 'Browser', cpu: 3.1, memMB: 100 }
      ],
      gpuStatus: { gpu_compositing: 'disabled_software', rasterization: 'disabled_software' },
      gpuDevice: 'V3D 7.1',
      display: { width: 1920, height: 1080, scale: 1, count: 1 },
      session: 'wayland',
      os: { platform: 'linux', arch: 'arm64', model: 'Raspberry Pi 5 Model B', cpus: 4, memoryMB: 8192, freeMB: 5000, load: [1, 1, 1] },
      thermal: { tempC: 62.5, mhz: 2400, maxMhz: 2400 },
      versions: { app: '1.60.0' },
      lag: { max10: 14, max60: 40, all: 90 }
    });
    fresh();
    run("state.tab = 'home'");
    run("state.tab = 'settings'");
    await run('render()');
    place(E('perfout'));
    await wait(1300);
    const t = E('perfout').textContent;
    say(
      'the report is written in the box within a second, with the figures of the core of the app',
      typeof t === 'string' &&
        t.startsWith('SlotForge Rally 1.60.0: performance report') &&
        t.includes('Raspberry Pi 5 Model B') &&
        t.includes('window drawn by SOFTWARE') &&
        t.includes('CPU of the app (% of one core): total 24')
    );
    say('...it is only measured while somebody looks: one watcher while the box is there', P().watching() === 1);
    await E('perfcopy').onclick();
    await wait(30);
    say(
      'Copy report puts the report on the clipboard and says so',
      copied.length === 1 && copied[0].startsWith('SlotForge Rally 1.60.0') && E('perfmsg').textContent === 'Copied. Paste it in a message.'
    );
    ctx.navigator.clipboard.writeText = async () => {
      throw new Error('no');
    };
    await E('perfcopy').onclick();
    await wait(30);
    say('...and when the clipboard is not allowed it says how to copy by hand', E('perfmsg').textContent.startsWith('Could not copy'));
    fresh();
    await wait(1200);
    say('when the page is drawn again (the box is gone), the old report stops looking', P().watching() === 0);
    run("state.tab = 'home'");
    run("state.tab = 'settings'");
    await run('render()');
    const po = place(E('perfout'));
    po.parentElement = { getClientRects: () => [] };
    await wait(1200);
    say('a report in a folder that is closed is not watched (nothing is measured for it)', P().watching() === 0);
    po.parentElement = { getClientRects: () => [{}] };
    await wait(1200);
    say('...and is watched when the folder is opened', P().watching() === 1);
    fresh();
    await wait(1200);
  }
  {
    api.perfStats = async () => {
      throw new Error('gone');
    };
    fresh();
    run("state.tab = 'home'");
    run("state.tab = 'settings'");
    await run('render()');
    place(E('perfout'));
    await wait(1300);
    say(
      'when the core of the app does not answer the report still comes, with the window figures and the way to say it',
      E('perfout').textContent.includes('The core of the app did not answer') && E('perfout').textContent.includes('This window, frames:')
    );
    fresh();
    await wait(1200);
    delete api.perfStats;
  }

  // ---------- the watching itself, the timers, and the edges (found by breaking the code on purpose) ----------
  api.perfStats = async () => ({ metrics: [{ type: 'Tab', cpu: 10 }], lag: { max10: 3 } });
  {
    P().watch()(); // (a clean start: what was measured before is forgotten)
    say('nothing is watched now', P().watching() === 0);
    P().monitor().long(300, performance.now());
    const u1 = P().watch(),
      u2 = P().watch();
    say('a new watching starts clean: what was measured before is forgotten', P().monitor().snapshot().longCount === 0);
    say(
      '...two watchers are two, with one observer of long tasks (long tasks only)',
      P().watching() === 2 && !!PO.last && PO.last.observed && PO.last.observed.entryTypes[0] === 'longtask'
    );
    PO.last.cb({ getEntries: () => [{ duration: 120, startTime: performance.now() - 120 }] });
    say(
      '...a long task the observer tells about is counted',
      P().monitor().snapshot().longCount === 1 && P().monitor().snapshot().longMax === 120
    );
    await wait(200);
    say('...the writes the page left out are taken from the guard (quiet.js) with every frame', P().monitor().snapshot().skipped > 0);
    const c0 = raf.cancelled,
      obs = PO.last;
    u1();
    u1();
    say(
      '...stopping one watcher twice counts once (one is left)',
      P().watching() === 1 && obs.disconnected === false && raf.cancelled === c0
    );
    u2();
    say(
      '...the last one stopped: the frame that was asked for is cancelled and the observer is let go',
      P().watching() === 0 && raf.cancelled === c0 + 1 && obs.disconnected === true
    );
    const c1 = raf.calls;
    raf.last!(performance.now());
    say('...and a frame that still comes does not ask for the next one', raf.calls === c1);
    const u3 = P().watch();
    say('...a new watcher starts again from nothing', P().watching() === 1 && PO.last !== obs);
    u3();
  }

  {
    const before = iv.size;
    const out = place(mk());
    P().panel({ out, copy: mk(), msg: mk() });
    say('the report has one timer and one watcher', iv.size === before + 1 && P().watching() === 1);
    out.isConnected = false;
    await wait(1200);
    say('...a box that is gone from the page stops it by itself', iv.size === before && P().watching() === 0);
    const out2 = place(mk()),
      pn2 = P().panel({ out: out2 });
    pn2();
    say('...stopping it takes its timer away and lets the watching go', iv.size === before && P().watching() === 0);
    const out3 = place(mk()),
      pn3 = P().panel({ out: out3 });
    out3.parentElement = { getClientRects: () => [] };
    await wait(1200);
    say(
      '...a box in a folder that is closed is let go of but keeps its timer (the folder may open again)',
      P().watching() === 0 && iv.size === before + 1
    );
    pn3();
  }

  {
    const slowCore = () => {
      const k = { inflight: 0, maxIn: 0, calls: 0 };
      api.perfStats = () =>
        new Promise(res => {
          k.calls++;
          k.inflight++;
          k.maxIn = Math.max(k.maxIn, k.inflight);
          setTimeout(() => {
            k.inflight--;
            res({ metrics: [], lag: {} });
          }, 2500);
        });
      return k;
    };
    const k2 = slowCore(),
      out = place(mk()),
      pn = P().panel({ out });
    await wait(3300);
    pn();
    say(
      'the report: a core that answers slowly (2.5 seconds) is not asked again before it answered (never two questions at once)',
      k2.maxIn === 1 && k2.calls === 2
    );
    await wait(2600);
  }

  {
    api.perfStats = async () => ({ metrics: [{ type: 'Tab', cpu: 10 }], lag: { max10: 3 } });
    const out = place(mk()),
      pn = P().panel({ out });
    await wait(150);
    pn();
    const t = out.textContent;
    say('the report tells the window (its size)', t.includes('Window: 1280 x 720'));
  }

  // 1.60.3: the look of the page (the depth and the layers of the widgets) is in the report, as the settings have it at that moment
  {
    const look = async (st: string) => {
      run('state.settings = ' + st);
      const out = place(mk()),
        pn = P().panel({ out });
      await wait(150);
      pn();
      return out.textContent;
    };
    let t = await look("{ theme: 'dark' }");
    say(
      'the report has the look of the page: with nothing saved the standard depth (Soft lift) and the layers on',
      t.includes('Look: depth Soft lift (35), widgets on their own layers: on')
    );
    t = await look("{ theme: 'dark', depth: 0, widgetLayers: false }");
    say('...with Flat and the tickbox taken away it says Flat and off', t.includes('Look: depth Flat, widgets on their own layers: off'));
    t = await look("{ theme: 'dark', depth: 75, widgetLayers: true }");
    say('...Thick card with the layers on', t.includes('Look: depth Thick card (75), widgets on their own layers: on'));
    t = await look("{ theme: 'dark', depth: 'banana' }");
    say('...a depth that is not one of the levels is the standard, as the page itself takes it', t.includes('Look: depth Soft lift (35)'));
    t = await look('null');
    say('...a page with no settings (yet) gives no Look line, and no error', !t.includes('Look:') && t.includes('Window:'));
    run("state.settings = { theme: 'dark' }");
  }

  // 1.60.6: the report says whether the big pictures of the widgets go to the page as short links
  {
    const links = async (on: boolean) => {
      run('PicMemo.setLinks(' + on + ')');
      const out = place(mk()),
        pn = P().panel({ out });
      await wait(150);
      pn();
      return out.textContent;
    };
    let t = await links(true);
    say(
      'the report says the big pictures go to the page as short links when that is on',
      /Big pictures in the widgets as short links \(1\.60\.6\): on, \d+ kept, [\d.]+ MB/.test(t)
    );
    t = await links(false);
    say('...and off when it is not', t.includes('short links (1.60.6): off') && !t.includes('kept'));
    run('PicMemo.setLinks(true)');
  }

  // ---------- a rally that is open: the hall, Hall Control and the live screens ----------
  const Meter = run<any>('ScreenMeter'); // any: the module, as the page has it
  let told: unknown = null; // (what the window of screen 2 told the core)
  api.perfStats = async (light: unknown) => ({
    at: 1,
    light,
    metrics: [{ type: 'Tab', pid: 11, cpu: 14, memMB: 300 }],
    windows: [
      { main: true, pid: 11, visible: true },
      { no: 2, live: true, pid: 12, visible: true, figures: told, age: 400 }
    ],
    lag: { max10: 3 }
  });
  {
    P().watch()();
    P().mark('Tab: settings');
    P().mark('');
    P().mark(null);
    const m0 = P().monitor().snapshot();
    say(
      'a mark is kept (the nothing and the empty are not)',
      m0.marks.length >= 1 && m0.marks[m0.marks.length - 1].text === 'Tab: settings' && m0.marks.every((x: { text: string }) => x.text)
    );
    Meter.opened();
    const m1 = P().monitor().snapshot();
    say('a rally that is opened: a mark "Rally opened"', m1.marks[m1.marks.length - 1].text === 'Rally opened');
    Meter.closed();
    const m2 = P().monitor().snapshot();
    say('...and "Rally closed"', m2.marks[m2.marks.length - 1].text === 'Rally closed');
    say('...the clock time of a mark is the wall clock (about now)', Math.abs(m1.marks[m1.marks.length - 1].at - Date.now()) < 2000);
  }

  // the browser's own account of slow frames (not in every browser)
  {
    PO.supportedEntryTypes = ['longtask', 'long-animation-frame'];
    PO.all = [];
    const u = P().watch(),
      two = PO.all.slice();
    say(
      'where the browser can tell it, a second observer is made for the long animation frames (the other one stays for the long tasks)',
      two.length === 2 && two[0].observed.entryTypes[0] === 'longtask' && two[1].observed.type === 'long-animation-frame'
    );
    two[1].cb({
      getEntries: () => [
        {
          duration: 120,
          startTime: performance.now() - 120,
          renderStart: performance.now() - 50,
          scripts: [{ duration: 60, forcedStyleAndLayoutDuration: 6, sourceFunctionName: 'update', sourceURL: 'file:///x/race.js' }]
        },
        { duration: 'x' },
        null
      ]
    });
    const l = P().monitor().snapshot().loaf;
    say(
      '...a slow frame it tells about is counted with what it says (the rubbish is not)',
      l && l.count === 1 && l.avg === 120 && l.script === 60 && l.forced === 6 && l.top[0].name === 'update race.js'
    );
    u();
    say('...when nobody looks any more both are let go', two[0].disconnected === true && two[1].disconnected === true);
    const u2 = P().watch();
    say('...and a new look makes new ones', PO.all.length === 4 && PO.all[3].disconnected === false);
    u2();
    PO.all = [];
    PO.supportedEntryTypes = ['longtask'];
    const u3 = P().watch();
    say('a browser without that kind of entry gets no second observer', PO.all.length === 1);
    u3();
    delete PO.supportedEntryTypes;
    PO.all = [];
    const u4 = P().watch();
    say('...nor one that does not say what it can', PO.all.length === 1);
    u4();
    PO.supportedEntryTypes = ['longtask', 'long-animation-frame'];
    const OLD = ctx.PerformanceObserver;
    let made = 0;
    ctx.PerformanceObserver = class {
      declare cb: PerfObserverCallback;
      constructor(cb: PerfObserverCallback) {
        made++;
        this.cb = cb;
      }
      observe(o: { type?: string }) {
        if (o.type === 'long-animation-frame') throw new Error('not here');
      }
      disconnect() {}
    };
    ctx.PerformanceObserver.supportedEntryTypes = ['longtask', 'long-animation-frame'];
    let ok1 = true;
    try {
      const u5 = P().watch();
      u5();
    } catch (x) {
      ok1 = false;
    }
    say('an observer that cannot be started does not break the looking (the long tasks still work)', ok1 && made === 2);
    ctx.PerformanceObserver = OLD;
    delete PO.supportedEntryTypes;
    PO.all = [];
  }

  {
    ctx.LiveHost = { set: () => ({ screens: [{ id: 'b', no: 2, on: true, kind: 'window' }, { id: 'c', no: 3, on: true, kind: 'browser' }, { id: 'd', no: 4, on: false, kind: 'window' }] }) }; // prettier-ignore
    const before = iv.size,
      m = Meter.create();
    Object.defineProperty(performance, 'memory', { value: { usedJSHeapSize: 52428800 }, configurable: true });
    Meter.opened();
    let onPage = true;
    say('an open rally has one timer more (a row every 30 seconds)', iv.size === before + 1);
    const feed = setInterval(() => {
      const t = performance.now();
      Meter.hall.frame(t, 0.5);
      if (onPage) Meter.page.frame(t, 3);
      m.frame(t, 4);
      told = JSON.parse(JSON.stringify(m.figures()));
    }, 20);
    await wait(1500);
    onPage = false;
    Meter.page.away();
    const out = place(mk()),
      vis = mk(),
      pn = P().panel({ out, vis });
    await wait(1300);
    const t: string = out.textContent;
    say(
      'the report has the real figures of the hall',
      /The hall \(timing and rules, on every page\): looks [1-9]\d* times a second, 0\.5 ms each/.test(t)
    );
    say(
      '...of Hall Control when it was last on the screen (the report is another page)',
      /Hall Control: not on the screen now; when it was last there \(\d\d:\d\d:\d\d\): [1-9]\d* frames a second, .*drawing 3 ms a frame/.test(
        t
      )
    );
    say('...of the live screen, as its own window told them', /Live screen 2: [1-9]\d* frames a second, .*drawing 4 ms a frame/.test(t));
    say(
      '...a browser screen is not measured, and a screen that is closed is not there',
      t.includes('Live screen 3: in a browser on another device, which is not measured here') && !t.includes('Live screen 4')
    );
    say(
      '...and the worst since the rally was opened',
      /Worst since the rally was opened \(\d\d:\d\d:\d\d, /.test(t) && /\n {2}Live screen 2.*: slowest frame [1-9]\d* ms/.test(t)
    );
    say(
      'the gauges are above it',
      vis.hidden === false &&
        ['hall', 'fps', 'slowest', 'draw', 'cpu', 'stall'].every(k => vis.innerHTML.includes(`data-g="${k}"`)) &&
        vis.innerHTML.includes('Live screen 2')
    );
    const h = P().monitor().snapshot().history;
    say(
      'looking at the page makes the first row at once: the hall, the slowest screen, the memory of the app and of this window',
      h.length === 1 &&
        h[0].hall > 0 &&
        h[0].fps > 0 &&
        h[0].screens === 1 &&
        h[0].memMB === 300 &&
        h[0].cpu === 14 &&
        h[0].heapMB === 50 &&
        /\n {2}0:0\d {2}hall/.test(t)
    );
    pn();
    const d: string = await P().text();
    const same = (x: string) => x.split('\n').filter(l => /^(Rally|Look|Windows|Live screen 3|Worst|Since the rally)/.test(l)).map(l => l.replace(/, [\d]+ (s|min).* ago/, '')).join('\n'); // prettier-ignore
    say(
      'the report for "Save diagnostics" is the report of the page: the same parts, with real figures',
      d.startsWith('SlotForge Rally') &&
        same(d) === same(t) &&
        same(t).split('\n').length >= 5 &&
        /Live screen 2: [1-9]\d* frames a second/.test(d) &&
        /This window, frames: \d+ a second/.test(d)
    );
    say('...and it lets go of the watching', P().watching() === 0);
    clearInterval(feed);
    Meter.closed();
    say(
      'a rally that is closed takes its timer away; its rows stay for a report that is copied afterwards',
      iv.size === before && P().monitor().snapshot().history.length === 1
    );
    delete (performance as { memory?: unknown }).memory;
    const o2 = place(mk()),
      v2 = mk(),
      p2 = P().panel({ out: o2, vis: v2 });
    await wait(200);
    p2();
    say(
      '...and the report says that none is open, without a figure of a screen',
      o2.textContent.includes('Rally: none is open') &&
        !/Live screen 2: \d+ frames|The hall \(/.test(o2.textContent) &&
        !/data-g="(hall|fps)"/.test(v2.innerHTML)
    );
    delete ctx.LiveHost;
  }

  // the tabs and the Live Screens button are noted, and the line of the report that says so
  {
    const app = fs.readFileSync(R + 'renderer/app.js', 'utf8');
    say(
      'the Live Screens button is noted before its page opens, and every tab that is chosen',
      require('./source.cjs').has(
        fs.readFileSync(R + 'renderer/mainbar.js', 'utf8'),
        "if (typeof PerfUI !== 'undefined') PerfUI.mark('Live Screens opened'); state.tab = 'live'; render();"
      ) && app.includes('PerfUI.mark(`Tab: ${id}`)')
    );
  }

  {
    const tags = fs.readFileSync(R + 'renderer/index.html', 'utf8').match(/<script src="[^"]+"><\/script>/g) || [],
      at = (n: string) => tags.findIndex((t: string) => t.includes('"' + n + '"'));
    say(
      'index.html loads screenmeter.js, perf.js and then perfui.js, before app.js and what they measure',
      at('screenmeter.js') === at('perf.js') - 1 &&
        at('screenmeter.js') < at('hall/hallrun.js') &&
        at('perf.js') > at('webapi.js') &&
        at('perf.js') >= 0 &&
        at('perfui.js') === at('perf.js') + 1 &&
        at('perfui.js') < at('app.js')
    );
  }

  console.log(fails ? `\n${fails} FAILED` : '\nPERF SCREEN TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
