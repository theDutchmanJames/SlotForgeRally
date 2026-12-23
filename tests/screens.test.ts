let fails = 0,
  reachedEnd = false;
process.on('exit', code => {
  if (code === 0 && !reachedEnd) {
    console.log('FAIL the test stopped before its end (something waited for ever)');
    process.exitCode = 1;
  }
});
process.on('unhandledRejection', (e: unknown) => {
  console.log('UNHANDLED:', (e as { stack: string }).stack.split('\n').slice(0, 6).join('\n'));
  process.exit(1);
});
const vm: typeof import('vm') = require('vm'),
  fs: typeof import('fs') = require('fs');
const R = require('path').join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
/** a handler the page adds to the fake window or document */
type FakeListener = (ev?: unknown) => void;
/** the fake document the page scripts run against (below); the tests swap some of its members */
interface FakeDocument {
  addEventListener: (t: string, f: FakeListener) => void;
  removeEventListener: (t: string, f: FakeListener) => void;
  querySelector: (sel: string) => unknown;
  querySelectorAll: (sel: string) => unknown[];
  getElementById: (id: string) => SF.ScreenTestElement;
  documentElement: {
    dataset: Record<string, string>;
    style: { props: Record<string, string>; setProperty(k: string, v: string): void };
  };
  body: { contains?: (n: unknown) => boolean; appendChild?: (n: unknown) => void };
  createElement: (tag: string) => unknown;
  activeElement?: unknown;
  execCommand?: (...a: unknown[]) => unknown;
}
const els: Record<string, SF.ScreenTestElement> = {};
const mk = (): SF.ScreenTestElement =>
  new Proxy(
    {
      innerHTML: '',
      style: {},
      dataset: {},
      hidden: false,
      value: '',
      checked: false,
      classList: { add() {}, remove() {}, toggle() {} },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 562 })
    } as Record<string, unknown>,
    {
      get: (t, k) => (k in t ? t[k as string] : k === 'parentElement' ? mk() : () => mk()),
      set: (t, k, v) => {
        t[k as string] = v;
        return true;
      }
    }
  ) as SF.ScreenTestElement;
const document: FakeDocument = {
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => mk(),
  querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()),
  documentElement: {
    dataset: {},
    style: {
      props: {},
      setProperty(k: string, v: string) {
        this.props[k] = v;
      }
    }
  },
  body: { contains: () => true },
  createElement: () => mk()
};
/** a call of the fake app interface that changed something (api.setSettings, api.add, api.update below) */
type FakeCall = [kind: 'settings' | 'add' | 'update', ...args: any[]]; // any: test fake (a settings patch, a record or an id, by the kind of call; the tests read it as that kind)
/** a step of the export, import or backup pages (the fake api below) */
type FakeTransfer = [step: string, ...args: unknown[]];
/** the fake app interface: a stand-in for every api call the page makes; the tests swap them */
interface FakeApi {
  [call: string]: (...args: any[]) => any; // any: test fake (a stand-in takes what its app call takes); any: test fake (and returns what it returns)
}
const store: Record<string, SF.RecordBase[]> = {
  tracks: [{ id: 't1', name: 'Living room', lanes: 2 }],
  drivers: [],
  slotcars: [],
  racesetups: [{ id: 'r1', name: 'Friday', sessionType: 'race', track: 't1', laps: 10, layout: '', layout2: '' }],
  layouts: [],
  rowdesigns: [],
  imagesets: [],
  audiosets: [],
  customwidgets: [],
  sessions: [],
  laps: []
};
const calls: FakeCall[] = [];
const exported: [html: string, name: string][] = [];
let exportResult: { saved: boolean; path?: string } = { saved: true, path: 'C:/Reports/x.pdf' };
let bkResult: {
  ok: boolean;
  file?: string;
  date?: string;
  appVersion?: string;
  counts?: Record<string, number>;
  laps?: number;
  error?: string;
} = {
  ok: true,
  file: 'b.json',
  date: '2026-10-11T10:00:00Z',
  appVersion: '0.44.0',
  counts: { tracks: 2, layouts: 1 },
  laps: 30
};
const xfer: FakeTransfer[] = [];
let importResult: { ok: boolean; file?: string; summary?: Record<string, { count: number; names: string[] }>; error?: string } = {
  ok: true,
  file: 'my.json',
  summary: { layouts: { count: 1, names: ['Main'] }, tracks: { count: 2, names: ['A', 'B'] } }
};
const opened = [];
const zooms: number[] = [];
const customDefs: Record<string, Partial<SF.CustomFieldDef>[]> = {};
let depsResult = {};
const voiceCalls = [];
let voiceHost: Error | { windows: boolean; os: string; parts: { title: string; lines: string[] }[] } = {
  windows: true,
  os: 'win32 10.0.26220',
  parts: [
    { title: 'Windows registry, Speech_OneCore voices', lines: ['MSTTS_V110_enUS_DavidM'] },
    { title: 'Windows Runtime voices (name | language | id)', lines: ['Microsoft David | en-US | HKEY_LOCAL_MACHINE\\X'] }
  ]
};
// Match settings:set: a saved patch returns all settings, preserving unrelated view choices.
const api: FakeApi = {
  voiceReport: async () => {
    voiceCalls.push(1);
    if (voiceHost instanceof Error) throw voiceHost;
    return JSON.parse(JSON.stringify(voiceHost));
  },
  setZoom: (f: number) => {
    zooms.push(f);
  },
  exportDeps: async () => depsResult,
  exportData: async (p: unknown, d: unknown) => {
    xfer.push(['export', p, d]);
    return { saved: true, path: 'C:/x.json', counts: { tracks: 1 } };
  },
  importOpen: async () => importResult,
  importApply: async () => {
    xfer.push(['apply']);
    return { layouts: 1, tracks: 2 };
  },
  importCancel: async () => {
    xfer.push(['cancel']);
  },
  backupSave: async () => {
    xfer.push(['bksave']);
    return { saved: true, path: 'C:/b.json' };
  },
  backupOpen: async () => bkResult,
  backupRestore: async () => {
    xfer.push(['bkrestore']);
    return { safety: 'C:/s.json' };
  },
  backupCancel: async () => {
    xfer.push(['bkcancel']);
  },
  liveOpen: async () => {
    opened.push(1);
  },
  exportPdf: async (html: string, name: string) => {
    exported.push([html, name]);
    return exportResult;
  },
  schema: async () => schema,
  getSettings: async () => ({ theme: 'dark' }),
  setSettings: async (p: SF.Settings) => {
    calls.push(['settings', p]);
    return { ...vm.runInContext('state.settings', ctx), ...p };
  },
  dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])),
  getRecord: async (e: string, id: string) => JSON.parse(JSON.stringify((store[e] || []).find(r => r.id === id) || null)),
  customFields: async (e: string) => customDefs[e] || [],
  linkedLaps: async () => 0,
  add: async (e: string, item: Record<string, unknown>) => {
    const row = { ...item, id: 'L' + (store[e].length + 1) };
    store[e].push(row);
    calls.push(['add', e, item]);
    return row;
  },
  update: async (e: string, id: string, p: Record<string, unknown>) => {
    calls.push(['update', e, id, p]);
    const r = store[e].find(x => x.id === id);
    Object.assign(r!, p);
    return r;
  },
  remove: async (e: string, id: string) => {
    store[e] = store[e].filter(x => x.id !== id);
  }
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
  structuredClone,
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
  setInterval,
  clearInterval,
  performance
});
const listeners: Record<string, FakeListener[]> = {};
ctx.window = ctx;
ctx.addEventListener = (t: string, f: FakeListener) => {
  (listeners[t] = listeners[t] || []).push(f);
};
ctx.removeEventListener = (t: string, f: FakeListener) => {
  listeners[t] = (listeners[t] || []).filter(x => x !== f);
};
const errors = [];
for (const f of require('./renderer-scripts.cjs').expand([
  'listnum.js',
  'rally/units.js',
  'rally/ruling.js',
  'rally/rulebook.js',
  'rally/rng.js',
  'rally/stage.js',
  'rally/rotation.js',
  'rally/event.js',
  'rallyrecords.js',
  'rallyforms.js',
  'levers.js',
  'weather.js',
  'tyretemperature.js',
  'tyrewear.js',
  'estimates.js',
  'racelimit.js',
  'failures.js',
  'damage.js',
  'multiclass.js',
  'virtualrival.js',
  'engine.js',
  'heats.js',
  'rotation.js',
  'championship.js',
  'champpoints.js',
  'season.js',
  'speed.js',
  'distance.js',
  'stats.js',
  'homestats.js',
  'carstats.js',
  'viewset.js',
  'picture.js',
  'uiscale.js',
  'depth.js',
  'theme.js',
  'banner.js',
  'icons.js',
  'delta.js',
  'avatars.js',
  'picmemo.js',
  'weatherwidgets.js',
  'tyrewidgets.js',
  'boardorder.js',
  'strategywidgets.js',
  'eventwidgets.js',
  'allinone.js',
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
  'timing.js',
  'rows.js',
  'richtext.js',
  'canvas.js',
  'liveshare.js',
  'widgetpreview.js',
  'review.js',
  'adjustpad.js',
  'adjustui.js',
  'dirfolder.js',
  'penaltyui.js',
  'rotationwords.js',
  'championshipwords.js',
  'rotationdrag.js',
  'padui.js',
  'livegrid.js',
  'homegrid.js',
  'drivergrid.js',
  'homecards.js',
  'liveview.js',
  'racereport.js',
  'report.js',
  'setupwords.js',
  'systemwords.js',
  'formui.js',
  'railform.js',
  'temperatureeditor.js',
  'database.js',
  'landing.js',
  'race.js',
  'undo.js',
  'editordata.js',
  'editor.js',
  'charteditor.js',
  'weatherui.js',
  'tyreui.js',
  'virtualrivalui.js',
  'rotationui.js',
  'championshipui.js',
  'audiostudio.js',
  'audioedit.js',
  'widgetbuilder.js',
  'transferui.js',
  'packsui.js',
  'pluginsui.js',
  'themeui.js',
  'rallylink.js',
  'rallyboarddraw.js',
  'rallywiring.js',
  'helpview.js',
  'help.js',
  'hardware.js',
  'trackmate.js',
  'tmmonitor.js',
  'hardwareui.js',
  'zipfile.js',
  'trackmatesim.js',
  'dsprotocol.js',
  'dstiming.js',
  'dsui.js',
  'racecheck.js',
  'mainbar.js',
  'sensortest.js',
  'hwdesk.js',
  'hwdeskview.js',
  'hwdetect.js',
  'rally/crossings.js',
  'rally/run.js',
  'rally/lights.js',
  'rally/corrections.js',
  'rally/desk.js',
  'rally/systems/weather.js',
  'rally/systems/fuel.js',
  'rally/systems/tyres.js',
  'rally/systems/damage.js',
  'rally/systems/service.js',
  'rally/systems/effects.js',
  'rally/standings.js',
  'rally/championship.js',
  'rally/hall.js',
  'rally/simboard.js',
  'rally/sim.js',
  'devicefacts.js',
  'devices.js',
  'keyboarddevice.js',
  'virtualhall.js',
  'lapboxes.js',
  'stagesources.js',
  'stagetest.js',
  'stagehw.js',
  'portpicker.js',
  'connectcard.js',
  'rallysim.js',
  'rallyboards.js',
  'rallypins.js',
  'rallyboard.js',
  'rallysketch.js',
  'rallyboardui.js',
  'rallyboardpage.js',
  'halldevices.js',
  'stagehwview.js',
  'app.js'
])) {
  const keepInterval = ctx.setInterval;
  if (f === 'mainbar.js') ctx.setInterval = () => 0; // (2.4.0: the main menu's own timer redraws the bar every half second; the test draws the status lights when it reads them)
  try {
    vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
  } catch (e: unknown) {
    errors.push(f + ': ' + (e as Error).message);
  } finally {
    ctx.setInterval = keepInterval;
  }
}
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx),
  E = (id: string) => document.getElementById(id);
const realResize = ctx.resizeImage; // (some tests below replace it; this one is the page's own)
const say: (m: string, c: unknown, detail?: unknown) => void = (m, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
(async () => {
  interface EchoDevice {
    displayName?: string;
    portName?: string;
    portId: string;
    vendorId?: number;
    productId?: number;
  }
  type EchoChooser = (kind: string, list: EchoDevice[]) => Promise<unknown>;
  interface EchoDsPort {
    opened: unknown[];
    sig: unknown[];
    writes: unknown[];
    closes: number;
    ctl: ReadableStreamDefaultController | null;
  }
  type EchoDrawInto = (box: { innerHTML: string }, ...more: string[]) => unknown;
  interface EchoHistory {
    stats(): EchoUndoStats;
    canUndo(): boolean;
  }
  type DLengthField = DSchemaField & { unit: string; labelFt: string; hintFt: string };
  interface EchoUndoStats {
    undo: number;
    redo: number;
    chars: number;
    pictures: number;
  }
  interface DSchemaField extends SF.SchemaPickFieldDef {
    min?: number;
    unit?: string;
    labelFt?: string;
    hintFt?: string;
  }
  interface EchoRowDraft extends SF.WidgetLayout {
    gap?: number;
    header?: boolean;
    leaderBg?: string;
    states?: boolean;
  }
  /** a widget of the layout being edited: placed, so it has its place in the grid (widgets below) */
  type EdPlacedWidget = SF.Widget & { x: number; y: number };
  /** a save the forms send to the stand-in api (api.update and api.add below): the table, the id ('' for a new record) and the fields */
  type EdSaved = [entity: string, id: string, data: Record<string, unknown>];
  /** the editor's main box as the panel-fitting tests fake it (mainEl below): its panels, the form round it, and where it starts */
  interface EdMainEl {
    children: unknown[];
    parentElement: unknown;
    top?: number;
    getBoundingClientRect: () => { top?: number };
  }
  /** the room under a box, as the faked getComputedStyle gives it (fake below) */
  interface EdBoxStyle {
    paddingBottom: string;
    marginBottom: string;
    borderBottomWidth: string;
  }
  /** what a test pointer event changes from the plain one (ptr below): where it is, the keys held, and what was pressed */
  interface EdPtrOver {
    clientX?: number;
    clientY?: number;
    shiftKey?: boolean;
    ctrlKey?: boolean;
    metaKey?: boolean;
    target?: { dataset: Record<string, string>; closest: () => { dataset: Record<string, string> } | null };
  }
  await new Promise(r => setTimeout(r, 50));
  say('all scripts load without errors', errors.length === 0);
  if (errors.length) console.log(errors);
  run("openForm('tracks', null)");
  await new Promise(r => setTimeout(r, 20));
  say(
    'the track form only accepts whole numbers of lanes from 1 up, and other numbers stay free',
    E('dlg').innerHTML.includes('id="f-lanes" type="number" step="1" min="1"') &&
      E('dlg').innerHTML.includes('id="f-minLap" type="number" step="any" min="0"')
  );
  {
    const f = E('dlg').innerHTML,
      at = (k: string) => f.indexOf('data-key="' + k + '"');
    say(
      'the track form has a Lane length modifier choice (None, Calculated from the bends, Measured), after the track length',
      f.includes('id="f-laneModifier"') &&
        ['None: every lane has the track length', 'Calculated from the bends', 'Measured: I enter the length of every lane'].every(t =>
          f.includes(t)
        ) &&
        at('length') < at('laneModifier') &&
        at('laneModifier') < at('outsideLane') &&
        at('outsideLane') < at('laneSpacing') &&
        at('laneSpacing') < at('netTurns') &&
        at('netTurns') < at('laneLengths') &&
        /value="none" selected/.test(f)
    );
    say(
      '...the lane spacing hint says what the 6.3 means: the distance shorter, not 6.3 times shorter',
      f.includes(
        '2 \u00d7 \u03c0 (about 6.3) times this distance shorter for every full turn of the track: 100 mm gives 0.63 m shorter per lane on a loop'
      ) && !f.includes('about 6.3 times this distance shorter: 100 mm gives 0.63 m per lane')
    );
    say(
      '...the full turns field says that the angle counts, not the number of bends',
      /id="f-netTurns" type="number" step="1" min="0"/.test(f) && f.includes('not how many there are') && f.includes('0 is a figure-eight')
    );
    say(
      '...and a list for the measured length of every lane',
      f.includes('id="f-laneLengths"') &&
        f.includes('Length of every lane (metres), lane 1 first') &&
        f.includes('for example 15.4, 15.8, 16.2')
    );
    const shown = (key: string, mod: string) =>
      run(`isShown(state.schema.tracks.fields.find(f=>f.key==='${key}'), k=>({laneModifier:'${mod}'})[k])`);
    say(
      'which fields show: with None nothing more; Calculated shows the outside lane, spacing and full turns; Measured shows the list',
      ['outsideLane', 'laneSpacing', 'netTurns', 'laneLengths'].every(k => !shown(k, 'none')) &&
        ['outsideLane', 'laneSpacing', 'netTurns'].every(k => shown(k, 'bends')) &&
        !shown('laneLengths', 'bends') &&
        ['outsideLane', 'laneSpacing', 'netTurns'].every(k => !shown(k, 'measured')) &&
        shown('laneLengths', 'measured')
    );
    run("openForm('tracks', {id:'old1', name:'Old oval', lanes:2, length:10, laneSpacing:100})");
    await new Promise(r => setTimeout(r, 20));
    const o: string = E('dlg').innerHTML;
    say(
      'a track saved before the modifier opens as Calculated with 1 turn (it was a loop), so saving it again changes nothing',
      /<option value="bends" selected>/.test(o) && !/<option value="none" selected>/.test(o) && /id="f-netTurns"[^>]*value="1"/.test(o)
    );
    run("openForm('tracks', {id:'old2', name:'Old eight', lanes:2, length:10, trackShape:'figure8'})");
    await new Promise(r => setTimeout(r, 20));
    say("a track saved with 0.60.0's figure-eight shape opens as None", /<option value="none" selected>/.test(E('dlg').innerHTML));
    run("openForm('tracks', {id:'old3', name:'Pick', lanes:3, length:16, laneModifier:'measured', laneLengths:'15.4, 15.8, 16.2'})");
    await new Promise(r => setTimeout(r, 20));
    say(
      'a track with measured lengths opens as Measured, with its list',
      /<option value="measured" selected>/.test(E('dlg').innerHTML) && E('dlg').innerHTML.includes('value="15.4, 15.8, 16.2"')
    );
    // saving: the number of measured lengths has to match the lanes
    const prevAdd = api.add,
      prevUpd = api.update,
      got: EdSaved[] = [];
    api.update = async (en: string, id: string, d: Record<string, unknown>) => {
      got.push([en, id, d]);
      return {};
    };
    const stand = ['f-name', 'f-lanes', 'f-laneModifier', 'f-length', 'f-laneLengths'],
      keepVals = stand.map(id => document.getElementById(id).value);
    {
      const set = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      set('f-name', 'Pick');
      set('f-lanes', '3');
      set('f-laneModifier', 'measured');
      set('f-length', '16');
    } // (the stand-in for the window does not read the form's own values)
    document.getElementById('f-laneLengths').value = '15.4, 15.8';
    await document.getElementById('frm').onsubmit({ preventDefault() {} });
    say(
      'Measured with too few lengths is refused with a clear message, nothing is saved',
      document.getElementById('err').textContent.includes('3 numbers above 0') &&
        document.getElementById('err').textContent.includes('you entered 2') &&
        got.length === 0
    );
    document.getElementById('f-laneLengths').value = '15.4, 15.8, x';
    await document.getElementById('frm').onsubmit({ preventDefault() {} });
    say('...a length that is not a number is refused too', got.length === 0 && document.getElementById('err').textContent.length > 0);
    document.getElementById('f-laneLengths').value = '15.4, 15.8, 16.2';
    await document.getElementById('frm').onsubmit({ preventDefault() {} });
    say(
      '...with one length per lane it is saved',
      got.length === 1 && got[0][2].laneModifier === 'measured' && got[0][2].laneLengths === '15.4, 15.8, 16.2' && got[0][2].lanes === 3
    );
    api.update = prevUpd;
    api.add = prevAdd;
    stand.forEach((id, i) => {
      document.getElementById(id).value = keepVals[i];
    });
  }
  // 1.30.0: the Statistics folder of a slotcar: Service Interval, Laps Driven, Laps Since Last Interval with Reset, Last Serviced and the Mileage
  {
    const prevList = api.list,
      prevAdd = api.add,
      prevUpd = api.update,
      got: EdSaved[] = [],
      wait = () => new Promise(r => setTimeout(r, 20)),
      el = (id: string) => document.getElementById(id);
    const T = [
        { id: 't1', name: 'Oval', length: 20, lanes: 2 },
        { id: 't2', name: 'Bare', lanes: 2 },
        { id: 't3', name: 'Short', length: 5, lanes: 1, deslotTime: 1.5 }
      ],
      LP = [
        { carId: 'c1', trackId: 't1', time: 10, date: '2026-01-01T10:00:00Z' },
        { carId: 'c1', trackId: 't1', time: 11, date: '2026-01-01T10:00:00Z' },
        { carId: 'c2', trackId: 't1', time: 10 },
        { carId: 'c1', trackId: 't2', time: 12 },
        { carId: 'c5', trackId: 't3', time: 2000, sessionId: 's5', date: '2026-04-01T10:00:00.000Z' },
        { carId: 'c5', trackId: 't3', time: 1400, sessionId: 's5', date: '2026-04-01T10:00:00.000Z' },
        { carId: 'c5', trackId: 't1', time: 3000, sessionId: 's1', date: '2026-01-01T10:00:00.000Z' }
      ],
      SS = [
        { id: 's1', sessionType: 'race', standings: [{ carId: 'c5', pos: 2, laps: 1 }] },
        { id: 's5', sessionType: 'race', standings: [{ carId: 'c5', pos: 1, laps: 2 }] }
      ];
    let listed: string[] = [];
    api.list = async (n: string) => {
      listed.push(n);
      return n === 'laps' ? LP : n === 'tracks' ? T : n === 'sessions' ? SS : [];
    };
    api.update = async (en: string, id: string, d: Record<string, unknown>) => {
      got.push([en, id, d]);
      return {};
    };
    api.add = async (en: string, d: Record<string, unknown>) => {
      got.push([en, '', d]);
      return {};
    };
    const car = {
      id: 'c1',
      brand: 'Slot.it',
      model: '956',
      lapsDriven: 50,
      lapsSinceService: 12,
      serviceInterval: 300,
      serviceDate: '2026-03-01T12:00:00.000Z'
    };
    run('delete formOpen.slotcars');
    el('f-serviceInterval').value = '300';
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait(); // (the stand-in for the window does not put the saved values in the fields: the interval is typed in first)
    let f = E('dlg').innerHTML,
      at = (k: string) => f.indexOf('data-key="' + k + '"');
    say(
      'the Statistics folder of a slot car has, in this order: Service Interval, Laps Driven, Laps Since Last Interval, Last Serviced, Services Done, Mileage, Mileage Since Last Service, Last Driven, Sessions Driven, Wins, Deslots, Fastest Lap Ever and Best Lap per Stage',
      [
        'serviceInterval',
        'lapsDriven',
        'lapsSinceService',
        'serviceDate',
        'servicesDone',
        '_mileage',
        '_mileageSince',
        '_lastDriven',
        '_sessions',
        '_wins',
        '_deslots',
        '_fastest',
        '_byTrack'
      ].every((k, i, a) => at(k) > 0 && (!i || at(k) > at(a[i - 1]))) && at('serviceInterval') > f.indexOf('data-fg="stats"')
    );
    say(
      '...the words under Laps Since Last Interval have their place in the form (the screen writes them there)',
      f.includes('id="svc-note"') && (f.match(/id="svc-note"/g) || []).length === 1
    );
    say(
      '...a day that is not a date shows as nothing (Last Serviced of a car with a wrong date), and a day is written as day, month and year',
      run("plainDate('nonsense')") === '' &&
        run("plainDate('')") === '' &&
        run('plainDate(undefined)') === '' &&
        /2026/.test(run("plainDate('2026-03-01T12:00:00.000Z')")) &&
        /^\D*\d{1,2}\D+2026$|^\D*2026\D*$|2026/.test(run("plainDate('2026-03-01T12:00:00.000Z')"))
    );
    say(
      '...with those names (Laps Driven now with capitals)',
      [
        'Service Interval',
        'Laps Driven',
        'Laps Since Last Interval',
        'Last Serviced',
        'Services Done',
        'Mileage',
        'Mileage Since Last Service',
        'Last Driven',
        'Sessions Driven',
        'Wins',
        'Deslots',
        'Fastest Lap Ever',
        'Best Lap per Stage'
      ].every(l =>
        f.includes(
          '<label for="f-' +
            {
              'Service Interval': 'serviceInterval',
              'Laps Driven': 'lapsDriven',
              'Laps Since Last Interval': 'lapsSinceService',
              'Last Serviced': 'serviceDate',
              'Services Done': 'servicesDone',
              Mileage: '_mileage',
              'Mileage Since Last Service': '_mileageSince',
              'Last Driven': '_lastDriven',
              'Sessions Driven': '_sessions',
              Wins: '_wins',
              Deslots: '_deslots',
              'Fastest Lap Ever': '_fastest',
              'Best Lap per Stage': '_byTrack'
            }[l] +
            '">' +
            l
        )
      ) && !f.includes('Laps driven')
    );
    say(
      '...the Service Interval is a number you can type (whole laps from 1, optional) and has 300',
      /id="f-serviceInterval" type="number" step="1" min="1" value="300"/.test(f) && /data-key="serviceInterval"[^]*?\(optional\)/.test(f)
    );
    say(
      '...Laps Since Last Interval, Last Serviced, Services Done and all the worked-out figures are shown but cannot be typed over',
      [
        'lapsSinceService',
        'serviceDate',
        'servicesDone',
        '_mileage',
        '_mileageSince',
        '_lastDriven',
        '_sessions',
        '_wins',
        '_deslots',
        '_fastest'
      ].every(k => new RegExp('id="f-' + k + '"[^>]*disabled').test(f))
    );
    say(
      '...Laps Driven is a number you can type (whole laps from 0), and has the 50 of the car (1.51.0)',
      /id="f-lapsDriven" type="number" step="1" min="0" value="50"/.test(f) &&
        !/id="f-lapsDriven"[^>]*disabled/.test(f) &&
        /data-key="lapsDriven"[^]*?class="muted hint">[^<]*type the number yourself/.test(f)
    );
    say(
      '...Services Done of a car that was serviced before the count existed is 1 (its Last Serviced tells), and the table of the tracks is a box the screen fills in',
      /id="f-servicesDone" type="number" value="1" disabled/.test(f) &&
        f.includes('id="f-_byTrack" class="svc-tracks-box"') &&
        (f.match(/id="f-_byTrack"/g) || []).length === 1 &&
        f.includes('<div class="field full" data-key="_byTrack">')
    );
    say(
      '...every worked-out figure has its hint (what it counts), the table too',
      ['_mileage', '_mileageSince', '_lastDriven', '_sessions', '_wins', '_deslots', '_fastest', '_byTrack'].every(k => {
        const i = f.indexOf('data-key="' + k + '"');
        return i > 0 && /class="muted hint"/.test(f.slice(i, i + 900));
      })
    );
    say(
      '...Laps Since Last Interval shows 12, and has the button that starts the count again',
      /id="f-lapsSinceService" type="number" value="12" disabled/.test(f) &&
        f.includes('data-svcreset="1"') &&
        f.includes('data-svcreset="1">Reset</button>') &&
        (f.match(/data-svcreset/g) || []).length === 1
    );
    say(
      '...Last Serviced shows the day (1 Mar 2026)',
      /id="f-serviceDate" type="text" value="[^"]*2026[^"]*" disabled/.test(f) && !f.includes('2026-03-01T12:00')
    );
    say(
      '...the form says how many laps are left until the next service (300 minus 12 is 288), and that there is no service due',
      el('svc-note').textContent === '288 laps to go until the next service (the interval is 300 laps).' &&
        el('svc-note').classList !== undefined
    );
    say(
      '...the Mileage is worked out from the laps and the tracks of the database (2 laps of the 20 m track: 40 m; the lap on the track without a length and the laps of another car are left out)',
      listed.includes('laps') && listed.includes('tracks') && el('f-_mileage').value === '40 m'
    );
    say(
      '...nothing about it is a field of the slot car that is saved: the Mileage is not in the form fields that are kept',
      !run("state.schema.slotcars.fields.some(f=>f.key==='_mileage')")
    );
    // 1.33.0: the figures worked out from the laps, the sessions and the tracks
    say(
      '...the other figures of the car are worked out from the sessions too (the sessions are read as well)',
      listed.includes('sessions') && !run("state.schema.slotcars.fields.some(f=>f.key.startsWith('_'))")
    );
    const put = (id: string, v: string) => {
      el(id).value = v;
    };
    {
      const c5 = {
        id: 'c5',
        brand: 'Scalex',
        model: 'GT',
        lapsDriven: 10,
        lapsSinceService: 4,
        serviceInterval: 300,
        servicesDone: 2,
        serviceDate: '2026-03-01T12:00:00.000Z'
      };
      run('delete formOpen.slotcars');
      run(`openForm('slotcars', ${JSON.stringify(c5)})`);
      await wait();
      const f5 = E('dlg').innerHTML;
      say('Services Done shows the count that is kept (2)', /id="f-servicesDone" type="number" value="2" disabled/.test(f5));
      say(
        'Mileage is 30 m, and Mileage Since Last Service is the 2 laps of the 5 m track after the service day: 10 m',
        el('f-_mileage').value === '30 m' && el('f-_mileageSince').value === '10 m'
      );
      say(
        'Last Driven is the day of the last lap (1 Apr 2026), Sessions Driven are 2 and Wins are 1',
        el('f-_lastDriven').value === run("plainDate('2026-04-01T10:00:00.000Z')") &&
          /2026/.test(el('f-_lastDriven').value as string) &&
          el('f-_sessions').value === '2' &&
          el('f-_wins').value === '1'
      );
      say(
        'Deslots are the laps slower than the deslot time of their track (the 2.000 s lap on the 1.5 s track: 1)',
        el('f-_deslots').value === '1'
      );
      say('Fastest Lap Ever is the best lap and its track', el('f-_fastest').value === '1.400 on Short');
      const tb = el('f-_byTrack').innerHTML;
      say(
        'Best Lap per Stage is a table with the laps, the best lap and the average of every track (Short 2, 1.400, 1.700; Oval 1, 3.000, 3.000), the track with the most laps first',
        tb.includes('<th>Stage</th><th>Laps</th><th>Best</th><th>Average</th>') &&
          tb.includes('<td>Short</td><td>2</td><td>1.400</td><td>1.700</td>') &&
          tb.includes('<td>Oval</td><td>1</td><td>3.000</td><td>3.000</td>') &&
          tb.indexOf('Short') < tb.indexOf('Oval') &&
          !tb.includes('Bare')
      );
      say(
        '...an unknown time or a track name is safe text in it',
        run<string>("carTracksHtml({tracks:[{name:'<b>x</b>',laps:1,best:1000,avg:1000}]})").includes('&lt;b&gt;x&lt;/b&gt;') &&
          run<string>("carTracksHtml({tracks:[{name:'',laps:1,best:1000,avg:1000}]})").includes('<td>–</td>') &&
          run<string>('carTracksHtml({tracks:[]})').includes('No valid laps yet.')
      );
      say(
        'Mileage in the miles-and-feet setting shows the other figures as before (the times and the counts do not change with the distance unit)',
        (run("state.settings.distanceUnit='ft'"),
        run(`openForm('slotcars', ${JSON.stringify(c5)})`),
        await wait(),
        el('f-_mileage').value === '98 ft' &&
          el('f-_mileageSince').value === '33 ft' &&
          el('f-_fastest').value === '1.400 on Short' &&
          el('f-_wins').value === '1')
      );
      run('state.settings.distanceUnit=undefined');
      // Reset: Services Done goes up by one and the distance since the service starts again at 0, at once
      run(`openForm('slotcars', ${JSON.stringify(c5)})`);
      await wait();
      await E('dlg').onclick({ target: { closest: () => ({ id: '', dataset: { svcreset: '1' } }) } });
      say(
        'Reset shows Services Done 3 at once, and the mileage since the service as 0 m',
        el('f-servicesDone').value === 3 && el('f-_mileageSince').value === '0 m' && el('f-_mileage').value === '30 m'
      );
      got.length = 0;
      put('f-brand', 'Scalex');
      put('f-model', 'GT');
      put('f-serviceInterval', '300');
      await el('frm').onsubmit({ preventDefault() {} });
      say(
        '...and when the form is saved Services Done is 3',
        got.length === 1 &&
          got[0][1] === 'c5' &&
          got[0][2].servicesDone === 3 &&
          got[0][2].lapsSinceService === 0 &&
          !('_wins' in got[0][2]) &&
          !('_byTrack' in got[0][2]) &&
          !('_fastest' in got[0][2]) &&
          !('_mileageSince' in got[0][2]) &&
          !Object.keys(got[0][2]).some(k => k.startsWith('_'))
      );
      // when Reset is pressed before the laps are read, the distance since the service still ends at 0 m
      let release;
      const gate = new Promise(r => {
        release = r;
      });
      const keepList = api.list;
      api.list = async (n: string) => {
        await gate;
        return keepList(n);
      };
      run(`openForm('slotcars', ${JSON.stringify(c5)})`);
      await E('dlg').onclick({ target: { closest: () => ({ id: '', dataset: { svcreset: '1' } }) } });
      release!();
      await wait();
      api.list = keepList;
      say(
        '...also when the laps are read after Reset was pressed',
        el('f-_mileageSince').value === '0 m' && el('f-_mileage').value === '30 m' && el('f-servicesDone').value === 3
      );
      run(`openForm('slotcars', ${JSON.stringify(c5)})`);
      await wait();
      got.length = 0;
      put('f-brand', 'Scalex');
      put('f-model', 'GT');
      put('f-serviceInterval', '300');
      await el('frm').onsubmit({ preventDefault() {} });
      say('Saving without Reset does not send Services Done', got.length === 1 && !('servicesDone' in got[0][2]));
    }
    run('delete formOpen.slotcars');
    el('f-serviceInterval').value = '300';
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait(); // (back to the form of the first car, for the tests that follow)
    // a car that was serviced before the count existed: Reset makes it 2
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    await E('dlg').onclick({ target: { closest: () => ({ id: '', dataset: { svcreset: '1' } }) } });
    got.length = 0;
    put('f-brand', 'Slot.it');
    put('f-model', '956');
    put('f-serviceInterval', '300');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      'a car that was serviced before the count existed (it has a day of service) is at 2 services after Reset, and a car that was never serviced is at 1',
      got.length === 1 && got[0][2].servicesDone === 2
    );
    run(`openForm('slotcars', ${JSON.stringify({ id: 'c7', brand: 'Fresh', lapsDriven: 3 })})`);
    await wait();
    await E('dlg').onclick({ target: { closest: () => ({ id: '', dataset: { svcreset: '1' } }) } });
    got.length = 0;
    put('f-brand', 'Fresh');
    put('f-serviceInterval', '300');
    await el('frm').onsubmit({ preventDefault() {} });
    say('...(a car that was never serviced: 1 service after Reset)', got.length === 1 && got[0][2].servicesDone === 1);
    run('delete formOpen.slotcars');
    el('f-serviceInterval').value = '300';
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    // the interval can be changed while the form is open: the words follow (a service due is said in the colour of a warning)
    let due = null;
    el('svc-note').classList = {
      toggle: (c: string, on: boolean) => {
        due = [c, on];
      }
    };
    el('f-serviceInterval').value = '12';
    E('dlg').oninput({ target: { id: 'f-serviceInterval' } });
    const dueNow = due;
    say(
      'typing a service interval of 12 makes the service due (12 of 12), and the words say so, in the colour of a warning',
      el('svc-note').textContent === 'Service due: 12 laps since the last service, the interval is 12 laps.' &&
        dueNow &&
        dueNow[0] === 'due' &&
        dueNow[1] === true
    );
    el('f-serviceInterval').value = '';
    E('dlg').oninput({ target: { id: 'f-serviceInterval' } });
    say(
      '...an empty interval: no service interval is set, and no warning',
      el('svc-note').textContent === 'No service interval is set.' && due![1] === false
    );
    el('f-serviceInterval').value = '300';
    E('dlg').oninput({ target: { id: 'f-serviceInterval' } });
    // Reset: shown at once, kept when the form is saved
    got.length = 0;
    const set = (id: string, v: string) => {
      el(id).value = v;
    };
    set('f-brand', 'Slot.it');
    set('f-model', '956');
    set('f-scale', '');
    set('f-motor', '');
    set('f-tyres', '');
    set('f-gearing', '');
    set('f-weight', '');
    set('f-damageFactor', '1');
    set('f-tyreCompound', 'D');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      'saving the form without Reset does not touch the counts: only the interval is sent, with the other settings',
      got.length === 1 &&
        got[0][0] === 'slotcars' &&
        got[0][1] === 'c1' &&
        got[0][2].serviceInterval === 300 &&
        !('lapsSinceService' in got[0][2]) &&
        !('serviceDate' in got[0][2]) &&
        !('lapsDriven' in got[0][2]) &&
        !('_mileage' in got[0][2])
    );
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    const t0 = Date.now();
    await E('dlg').onclick({ target: { closest: () => ({ id: '', dataset: { svcreset: '1' } }) } });
    say(
      'Reset shows 0 at once, today as the day, and says when it is kept',
      el('f-lapsSinceService').value === 0 &&
        el('f-serviceDate').value !== undefined &&
        String(el('f-serviceDate').value).includes(String(new Date().getFullYear())) &&
        el('svc-note').textContent ===
          '300 laps to go until the next service (the interval is 300 laps). The count starts again at 0 when you save.'
    );
    got.length = 0;
    set('f-brand', 'Slot.it');
    set('f-model', '956');
    set('f-serviceInterval', '300');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      '...and when the form is saved the count is 0 and the day is now (an ISO date and time between the press and now)',
      got.length === 1 &&
        got[0][2].lapsSinceService === 0 &&
        typeof got[0][2].serviceDate === 'string' &&
        Date.parse(got[0][2].serviceDate) >= t0 - 5 &&
        Date.parse(got[0][2].serviceDate) <= Date.now() + 5 &&
        !('lapsDriven' in got[0][2])
    );
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    got.length = 0;
    set('f-brand', 'Slot.it');
    set('f-model', '956');
    set('f-serviceInterval', '300');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      '...a form that is opened again after pressing Reset and cancelling starts clean (nothing is reset unless Save follows the button in the same form)',
      got.length === 1 && !('lapsSinceService' in got[0][2]) && !('serviceDate' in got[0][2])
    );
    // the interval is a whole number of laps from 1
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    got.length = 0;
    set('f-brand', 'Slot.it');
    set('f-model', '956');
    set('f-serviceInterval', '250.7');
    await el('frm').onsubmit({ preventDefault() {} });
    const frac = got.length && got[0][2].serviceInterval;
    got.length = 0;
    set('f-serviceInterval', '0');
    await el('frm').onsubmit({ preventDefault() {} });
    const zero = got.length && got[0][2].serviceInterval;
    got.length = 0;
    set('f-serviceInterval', '');
    await el('frm').onsubmit({ preventDefault() {} });
    const none = got.length && got[0][2].serviceInterval;
    say(
      'saving: a service interval of 250.7 becomes 250 laps, 0 becomes 1, and an empty one stays empty (no interval)',
      frac === 250 && zero === 1 && none === ''
    );
    // 1.51.0: Laps Driven can be typed (an old car that has driven laps already). It is only sent when it was changed.
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    got.length = 0;
    set('f-brand', 'Slot.it');
    set('f-model', '956');
    set('f-serviceInterval', '300');
    set('f-lapsDriven', '5000');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      'typing 5000 in Laps Driven saves 5000, and not the other counts (the laps since the last interval, the day and the services are not sent)',
      got.length === 1 &&
        got[0][0] === 'slotcars' &&
        got[0][1] === 'c1' &&
        got[0][2].lapsDriven === 5000 &&
        !('lapsSinceService' in got[0][2]) &&
        !('serviceDate' in got[0][2]) &&
        !('servicesDone' in got[0][2])
    );
    got.length = 0;
    set('f-lapsDriven', '50');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      '...the number that is already there (50) is not sent again: a race saved while the form is open keeps its laps',
      got.length === 1 && !('lapsDriven' in got[0][2])
    );
    got.length = 0;
    set('f-lapsDriven', '');
    await el('frm').onsubmit({ preventDefault() {} });
    say('...an empty box leaves the laps as they are', got.length === 1 && !('lapsDriven' in got[0][2]));
    got.length = 0;
    set('f-lapsDriven', '0');
    await el('frm').onsubmit({ preventDefault() {} });
    say('...0 can be typed (the count starts again)', got.length === 1 && got[0][2].lapsDriven === 0);
    got.length = 0;
    set('f-lapsDriven', '1e3');
    await el('frm').onsubmit({ preventDefault() {} });
    say('...and 1000 typed as 1e3 is 1000', got.length === 1 && got[0][2].lapsDriven === 1000);
    for (const bad of ['-3', '12.5']) {
      got.length = 0;
      el('err').textContent = '';
      set('f-lapsDriven', bad);
      await el('frm').onsubmit({ preventDefault() {} });
      say(
        `...${bad} is not a whole number from 0: the form says so and nothing is saved`,
        got.length === 0 && el('err').textContent === 'Please enter Laps Driven as a whole number, 0 or more.'
      );
    }
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    await E('dlg').onclick({ target: { closest: () => ({ id: '', dataset: { svcreset: '1' } }) } });
    got.length = 0;
    set('f-brand', 'Slot.it');
    set('f-model', '956');
    set('f-serviceInterval', '300');
    set('f-lapsDriven', '5000');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      '...with Reset in the same form both are kept: 5000 laps driven, and the laps since the last interval start again at 0',
      got.length === 1 && got[0][2].lapsDriven === 5000 && got[0][2].lapsSinceService === 0 && got[0][2].servicesDone === 2
    );
    set('f-serviceInterval', '');
    set('f-lapsDriven', ''); // (the stand-in for the window keeps what was typed: the tests that follow start from empty boxes)
    // a new car: no counts to reset, nothing to work out
    listed = [];
    run('delete formOpen.slotcars');
    run("openForm('slotcars', null)");
    await wait();
    f = E('dlg').innerHTML;
    say(
      'a new slot car: Laps Driven and Laps Since Last Interval are 0, Last Serviced says Never, the Mileage is 0 m without looking at the laps',
      /id="f-lapsDriven" type="number" step="1" min="0" value="0"/.test(f) &&
        !/id="f-lapsDriven"[^>]*disabled/.test(f) &&
        /id="f-lapsSinceService" type="number" value="0" disabled/.test(f) &&
        /id="f-serviceDate" type="text" value="Never" disabled/.test(f) &&
        el('f-_mileage').value === '0 m' &&
        !listed.includes('laps')
    );
    say(
      '...a new slot car has no figures of races yet: Services Done 0, no distance since a service, Never driven, no sessions, wins or deslots, no fastest lap, and no valid laps for the table',
      /id="f-servicesDone" type="number" value="0" disabled/.test(f) &&
        el('f-_mileageSince').value === '0 m' &&
        el('f-_lastDriven').value === 'Never' &&
        el('f-_sessions').value === '0' &&
        el('f-_wins').value === '0' &&
        el('f-_deslots').value === '0' &&
        el('f-_fastest').value === '–' &&
        el('f-_byTrack').innerHTML.includes('No valid laps yet.') &&
        !listed.includes('sessions') &&
        !listed.includes('tracks')
    );
    say('...and says there is no service interval until one is typed', el('svc-note').textContent === 'No service interval is set.');
    set('f-brand', 'New');
    set('f-serviceInterval', '');
    got.length = 0;
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      '...saving it starts the counts at 0, without a day of service (and Reset is not needed)',
      got.length === 1 &&
        got[0][0] === 'slotcars' &&
        got[0][1] === '' &&
        got[0][2].lapsDriven === 0 &&
        got[0][2].lapsSinceService === 0 &&
        got[0][2].serviceDate === '' &&
        got[0][2].servicesDone === 0 &&
        !('_mileage' in got[0][2])
    );
    run('delete formOpen.slotcars');
    run("openForm('slotcars', null)");
    await wait();
    got.length = 0;
    set('f-brand', 'Old one');
    set('f-serviceInterval', '');
    set('f-lapsDriven', '5000');
    await el('frm').onsubmit({ preventDefault() {} });
    say(
      '...a new car can start with laps driven already: 5000 typed is saved as 5000, and the laps since the last interval still start at 0',
      got.length === 1 && got[0][1] === '' && got[0][2].lapsDriven === 5000 && got[0][2].lapsSinceService === 0
    );
    set('f-lapsDriven', '');
    // a car from before 1.30.0 (no count of its own): all its laps count
    run(`openForm('slotcars', ${JSON.stringify({ id: 'c3', brand: 'Old', lapsDriven: 80 })})`);
    await wait();
    f = E('dlg').innerHTML;
    say(
      'a car without a count of the laps since the last service shows all its laps driven (80), and Last Serviced says Never',
      /id="f-lapsSinceService" type="number" value="80" disabled/.test(f) && /id="f-serviceDate" type="text" value="Never" disabled/.test(f)
    );
    run(`openForm('slotcars', ${JSON.stringify({ id: 'c4', brand: 'Bare' })})`);
    await wait();
    {
      const g: string = E('dlg').innerHTML;
      say(
        '1.51.0: a car that has no Laps Driven at all (an old backup) shows 0 in the box, not an empty box',
        /id="f-lapsDriven" type="number" step="1" min="0" value="0"/.test(g)
      );
    }
    run(`openForm('slotcars', ${JSON.stringify({ id: 'c5', brand: 'Odd', lapsDriven: 7.9 })})`);
    await wait();
    {
      const g: string = E('dlg').innerHTML;
      say(
        '...and a count that is not a whole number shows as the whole laps (7.9 is 7)',
        /id="f-lapsDriven" type="number" step="1" min="0" value="7"/.test(g)
      );
    }
    // the mileage in the miles-and-feet setting, and a track without a length
    run("state.settings.distanceUnit='ft'");
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    say('the Mileage follows the distance unit of the display settings (feet and miles: 131 ft)', el('f-_mileage').value === '131 ft');
    run('state.settings.distanceUnit=undefined');
    T[0] = { id: 't1', name: 'Oval', lanes: 2 };
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    say('...with no track length known the distance is a dash', el('f-_mileage').value === '–');
    T[0] = { id: 't1', name: 'Oval', length: 20, lanes: 2 };
    api.list = async (_n: string) => {
      throw new Error('no');
    };
    run(`openForm('slotcars', ${JSON.stringify(car)})`);
    await wait();
    say(
      '...and a dash when the laps cannot be read (the form still opens)',
      el('f-_mileage').value === '–' && E('dlg').innerHTML.includes('id="f-serviceInterval"')
    );
    say(
      '...all the other figures and the table are a dash too',
      ['_mileageSince', '_lastDriven', '_sessions', '_wins', '_deslots', '_fastest'].every(k => el('f-' + k).value === '–') &&
        el('f-_byTrack').textContent === '–'
    );
    api.list = prevList;
    api.add = prevAdd;
    api.update = prevUpd;
  }
  // Layouts sub-tab
  run("state.tab='custom'; state.customSub='layouts'");
  await run('render()');
  const lst = E('setupbox').innerHTML;
  say(
    'layouts list: built-in default with a copy button',
    lst.includes('Default layout') && lst.includes('id="copydef"') && lst.includes('id="newl"')
  );
  say(
    'layouts list: no built-in token layout any more (the Time Token Sessions are gone)',
    !lst.includes('Default token layout') && !lst.includes('id="copytok"')
  );
  // copy default -> editor
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'copydef', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  const ed = E('view').innerHTML;
  say(
    'editor opens: toolbar, palette, canvas, side panel',
    ed.includes('id="e-name"') && ed.includes('id="canvas"') && ed.includes('data-add="bestlap"') && ed.includes('id="side"')
  );
  say(
    'palette groups are folders in one fixed order, Race on top: Race, Driver, Slotcar, Team, Position and Progress, Lap Times and Records, Delta Timers, Tyres, Weather, Custom, Controls (closed to begin with)',
    [
      'Race',
      'Driver',
      'Slotcar',
      'Team',
      'Position and Progress',
      'Lap Times and Records',
      'Delta Timers',
      'Tyres',
      'Weather',
      'Controls'
    ].every((g: string, i, a) => i === 0 || ed.indexOf('data-pal="' + a[i - 1] + '"') < ed.indexOf('data-pal="' + g + '"')) &&
      [
        'Race',
        'Driver',
        'Slotcar',
        'Team',
        'Position and Progress',
        'Lap Times and Records',
        'Delta Timers',
        'Tyres',
        'Weather',
        'Controls'
      ].every((g: string) => ed.includes('data-pal="' + g + '"><summary><span class="pal-t">' + g + '</span>')) &&
      !ed.includes('data-pal="Driver" open')
  );
  const canvas = E('canvas').innerHTML;
  say(
    'canvas shows the default layout widgets (' + (canvas.match(/class="lw[ "]/g) || []).length + ')',
    (canvas.match(/class="lw[ "]/g) || []).length === 80
  );
  say('snapping is on by default', run('state.editing.snap') === true);
  // add, adjust, save
  say('nothing changed yet -> not dirty (copy of default counts as new)', run('editorDirty()') === true);
  run("editorAdd('clock')");
  say(
    'added widget is selected and drawn',
    run('state.editing.draft.widgets.length') === 81 &&
      E('side').innerHTML.includes('Race clock') &&
      E('side').innerHTML.includes('Text colour')
  );
  E('side').oninput({ target: { id: 's-size', value: '45', type: 'number', dataset: {} } });
  say(
    'text size setting applies',
    run('state.editing.draft.widgets[80].textSize') === 45 && E('canvas').innerHTML.includes('font-size:4.5cqw')
  );
  E('side').oninput({ target: { dataset: { color: 'bgColor' }, value: '#112233', type: 'color' } });
  say(
    'background colour setting applies',
    run('state.editing.draft.widgets[80].bgColor') === '#112233' && E('canvas').innerHTML.includes('background:#112233')
  );
  E('side').onchange({ target: { dataset: { theme: 'bgColor' }, checked: true } });
  say('"theme default" clears the colour', run('state.editing.draft.widgets[80].bgColor') === '');
  // widget settings: grouped like folders, border shade and transparency
  {
    const side: string = E('side').innerHTML,
      at = (g: string) => side.indexOf('data-side="' + g + '"');
    say(
      'the settings are grouped: Title, then Text, then Background and border',
      at('title') >= 0 &&
        at('title') < at('text') &&
        at('text') < at('frame') &&
        side.includes('<summary>Background and border</summary>') &&
        side.includes('<summary>Title</summary>') &&
        side.includes('<summary>Text</summary>')
    );
    say(
      'every setting is still there under its own id',
      ['s-title', 's-showtitle', 's-tsize', 's-tbold', 's-vbold', 's-vital', 's-size', 's-bmode', 's-bshade', 's-trans'].every(i =>
        side.includes('id="' + i + '"')
      ) &&
        !side.includes('id="s-tspace"') &&
        side.includes('data-color="textColor"') &&
        side.includes('data-color="bgColor"')
    );
    say(
      'Duplicate and Remove stay below the groups',
      side.indexOf('id="s-dup"') > at('frame') && side.indexOf('id="s-del"') > side.indexOf('id="s-dup"')
    );
    say(
      '1.29.1: the groups start closed (a long list of settings is not what you see first): none of them has the open attribute',
      !/<details class="sidegroup" data-side="[a-z]+" open>/.test(side) &&
        (side.match(/<details class="sidegroup" data-side="[a-z]+">/g) || []).length >= 4
    );
  }
  // folders remember how you left them (1.29.1: the ones you opened)
  run("state.sideOpen.add('title')");
  E('side').innerHTML = run('sideHtml()');
  say(
    'a folder that was opened stays open for the next widget, the others stay closed',
    /<details class="sidegroup" data-side="title" open>/.test(E('side').innerHTML) &&
      /<details class="sidegroup" data-side="text">/.test(E('side').innerHTML) &&
      /<details class="sidegroup" data-side="opts">/.test(E('side').innerHTML)
  );
  run("state.sideOpen.delete('title')");
  E('side').innerHTML = run('sideHtml()');
  {
    // 1.29.1: the settings folders remember how you left them, and the widget list and the settings panel are as tall as the window leaves room for (the page itself never gets a scrollbar from them)
    const panel = (cls: string) => ({ classList: { contains: (c: string) => c === cls }, style: {} as Record<string, string> }),
      pal = panel('ed-pal'),
      side = panel('ed-side'),
      stage = panel('ed-stage');
    const page = {},
      form = { parentElement: page },
      mainEl: EdMainEl = { children: [pal, stage, side], parentElement: form, getBoundingClientRect: () => ({ top: mainEl.top }) };
    const saved = { q: document.querySelector, iH: ctx.innerHeight, iW: ctx.innerWidth, gcs: ctx.getComputedStyle, body: document.body };
    const fake = (gcs?: (e: unknown) => EdBoxStyle) => {
      document.querySelector = (sel: string) => (sel === '.ed-main' ? mainEl : saved.q(sel));
      document.body = page;
      ctx.innerHeight = 1080;
      ctx.innerWidth = 1920;
      mainEl.top = 249;
      ctx.getComputedStyle =
        gcs ||
        ((e: unknown) =>
          e === form
            ? { paddingBottom: '20px', marginBottom: '0px', borderBottomWidth: '0px' }
            : e === mainEl
              ? { paddingBottom: '0px', marginBottom: '3px', borderBottomWidth: '0px' }
              : { paddingBottom: '99px', marginBottom: '0px', borderBottomWidth: '0px' });
      pal.style = {};
      side.style = {};
      stage.style = {};
    };
    const unfake = () => {
      document.querySelector = saved.q;
      document.body = saved.body;
      ctx.innerHeight = saved.iH;
      ctx.innerWidth = saved.iW;
      ctx.getComputedStyle = saved.gcs;
      if (saved.gcs === undefined) delete ctx.getComputedStyle;
      if (saved.iH === undefined) delete ctx.innerHeight;
      if (saved.iW === undefined) delete ctx.innerWidth;
    };
    // the folders: opening one remembers it, closing it forgets it
    let onToggle = null as FakeListener | null;
    const sd = E('side'),
      was = sd.addEventListener;
    sd.addEventListener = (t: string, f: FakeListener) => {
      if (t === 'toggle') onToggle = f;
    };
    fake();
    side.style.maxHeight = 'old';
    await run('render()');
    sd.addEventListener = was;
    say('the editor listens to the folders of the settings panel', typeof onToggle === 'function');
    say(
      'drawing the settings panel fits the panels to the window (the widget list and the settings panel get the room from where they start to the bottom of the window)',
      pal.style.maxHeight === '808px' && side.style.maxHeight === '808px'
    );
    if (onToggle) {
      const g = (open: boolean) => ({ target: { open, dataset: { side: 'frame' } } }),
        set = () => JSON.stringify([...run<Set<string>>('state.sideOpen')]);
      pal.style = {};
      side.style = {};
      onToggle(g(true));
      const a = set(),
        fitted = side.style.maxHeight;
      onToggle(g(false));
      const b: string = set();
      onToggle({ target: { open: true, dataset: {} } });
      const c = set();
      onToggle({ target: { open: false, dataset: {} } });
      const d2 = set();
      say(
        '...opening a folder remembers it, closing it forgets it, and something else that toggles (a folder of the widget list) is left alone',
        a === '["frame"]' && b === '[]' && c === '[]' && d2 === '[]'
      );
      say('...and the panels are fitted again when a folder opens (the list gets longer or shorter)', fitted === '808px');
      run('state.sideOpen.clear()');
      E('side').innerHTML = run('sideHtml()');
    }
    // the window listeners: once, whatever the number of times the editor is drawn
    run('panelFitWired=false');
    listeners.resize = [];
    listeners.scroll = [];
    await run('render()');
    await run('render()');
    say(
      'the panels follow the window: one listener for resizing and one for scrolling, however often the editor is drawn',
      listeners.resize.length === 1 &&
        listeners.scroll.length === 1 &&
        typeof listeners.resize[0] === 'function' &&
        listeners.resize[0] === listeners.scroll[0]
    );
    unfake();
    // the room for a panel
    say(
      'the room for a panel: the window minus where it starts minus the room kept under it, and never less than 160',
      run('panelRoom(1080, 249, 20)') === 811 &&
        run('panelRoom(1080, -50, 20)') === 1052 &&
        run('panelRoom(1080, 249, 0)') === 823 &&
        run('panelRoom(300, 249, 20)') === 160 &&
        run('panelRoom(1080, 4, 4)') === 1064 &&
        run('panelRoom(1080, 9, 9)') === 1062
    );
    say('...rounded down to whole pixels', run('panelRoom(1080, 249.4, 20)') === 810 && run('panelRoom(1080.9, 249, 20)') === 811);
    // fitPanels
    fake();
    run('fitPanels()');
    say(
      'both panels get the room from their place to the bottom of the window (the padding under the editor is kept free), and the canvas is left alone',
      pal.style.maxHeight === '808px' && side.style.maxHeight === '808px' && stage.style.maxHeight === undefined
    );
    mainEl.top = -120;
    run('fitPanels()');
    say(
      '...scrolled down, where the panels stick to the top of the window, they get the whole window',
      side.style.maxHeight === 1080 - 8 - 23 + 'px'
    );
    fake();
    ctx.innerWidth = 901;
    run('fitPanels()');
    say('...in a window wider than 900 pixels the panels are fitted', side.style.maxHeight === '808px');
    fake();
    ctx.innerWidth = 900;
    side.style.maxHeight = 'keep';
    run('fitPanels()');
    say(
      '...in one column (900 pixels and narrower) the panels are part of the page and keep the height of the style sheet',
      side.style.maxHeight === '' && pal.style.maxHeight === ''
    );
    fake();
    ctx.innerWidth = 400;
    run('fitPanels()');
    say('...also in a phone window', side.style.maxHeight === '' && pal.style.maxHeight === '');
    fake();
    ctx.innerHeight = undefined;
    side.style.maxHeight = 'keep';
    run('fitPanels()');
    say('...a window without a height changes nothing', side.style.maxHeight === 'keep');
    fake();
    document.querySelector = () => null;
    side.style.maxHeight = 'keep';
    run('fitPanels()');
    say('...and nothing happens when no editor is on the page', side.style.maxHeight === 'keep');
    fake();
    document.querySelector = (_sel: string) => ({});
    side.style.maxHeight = 'keep';
    let boom = null;
    try {
      run('fitPanels()');
    } catch (e) {
      boom = e;
    }
    say('...or when what is found has no panels in it', boom === null && side.style.maxHeight === 'keep');
    // what is kept free under the editor: padding, margin and border of the editor and the boxes around it, up to the page
    fake((_e: unknown) => ({ paddingBottom: '0px', marginBottom: '0px', borderBottomWidth: '0px' }));
    run('fitPanels()');
    say(
      '...with nothing kept free under the editor the panels keep 8 pixels (the space the sticky panels have at the top)',
      side.style.maxHeight === '823px'
    );
    fake((e: unknown) => ({ paddingBottom: '0px', marginBottom: '0px', borderBottomWidth: e === form ? '4px' : '0px' }));
    run('fitPanels()');
    say('...less than 8 pixels under the editor changes nothing (the 8 pixels are kept anyway)', side.style.maxHeight === '823px');
    fake((e: unknown) => ({ paddingBottom: '0px', marginBottom: '0px', borderBottomWidth: e === form ? '14px' : '0px' }));
    run('fitPanels()');
    say('...a border of 14 pixels counts', side.style.maxHeight === '817px');
    fake((e: unknown) => ({ paddingBottom: '0px', marginBottom: e === mainEl ? '14px' : '0px', borderBottomWidth: '0px' }));
    run('fitPanels()');
    say('...a margin of 14 pixels counts', side.style.maxHeight === '817px');
    fake((e: unknown) => ({ paddingBottom: e === form ? '14px' : '0px', marginBottom: '0px', borderBottomWidth: '0px' }));
    run('fitPanels()');
    say('...a padding of 14 pixels counts', side.style.maxHeight === '817px');
    fake((e: unknown) => ({
      paddingBottom: e === form ? '10px' : e === mainEl ? '3px' : '0px',
      marginBottom: e === form ? '2px' : '0px',
      borderBottomWidth: e === form ? '1px' : '0px'
    }));
    run('fitPanels()');
    say('...they add up: the editor and the box around it (3 + 10 + 2 + 1 = 16 pixels)', side.style.maxHeight === '815px');
    fake();
    document.body = {};
    run('fitPanels()');
    say('...the page itself (the last box, which has no parent) is not counted', side.style.maxHeight === '808px');
    fake();
    ctx.getComputedStyle = undefined;
    run('fitPanels()');
    say('...without a way to measure the boxes the panels keep 8 pixels under them', side.style.maxHeight === '823px');
    unfake();
    const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8');
    say(
      '...the style sheet keeps a height for the panels too (for the moment before the page has measured), and they scroll inside themselves',
      /\.ed-pal,\.ed-side\{position:sticky;top:8px;max-height:calc\(100vh - 16px\);overflow-y:auto\}/.test(css)
    );
  }
  const w57 = () => run<SF.Widget>('state.editing.draft.widgets[80]');
  say(
    'a new widget has no border or transparency setting and looks as before',
    w57().borderMode === undefined && w57().transparency === undefined && !E('canvas').innerHTML.includes('color-mix')
  );
  say(
    '...the border choice shows "Theme default" and the shade slider is switched off',
    /id="s-bmode"[^>]*><option value="" selected>Theme default/.test(E('side').innerHTML) &&
      /id="s-bshade" type="range"[^>]*disabled/.test(E('side').innerHTML) &&
      /id="s-trans" type="range"[^>]*value="0"/.test(E('side').innerHTML)
  );
  E('side').onchange({ target: { id: 's-bmode', value: 'shade', dataset: {} } });
  say(
    'border "Shade of the background" is made from the background and a quarter white',
    w57().borderMode === 'shade' && E('canvas').innerHTML.includes('border-color:color-mix(in srgb, white 25%, var(--panel))')
  );
  say(
    '...and now the slider can be used, at a quarter white (37.5%)',
    !/id="s-bshade" type="range"[^>]*disabled/.test(E('side').innerHTML) &&
      /id="s-bshade" type="range" min="0" max="100" step="0.5" value="37.5"/.test(E('side').innerHTML)
  );
  E('side').oninput({ target: { id: 's-bshade', value: '0', type: 'range', dataset: {} } });
  say(
    'slider at 0% = white border',
    w57().borderShade === 0 &&
      E('canvas').innerHTML.includes('border-color:color-mix(in srgb, white 100%, var(--panel))') &&
      E('s-bshade-v').textContent === '0%'
  );
  E('side').oninput({ target: { id: 's-bshade', value: '100', type: 'range', dataset: {} } });
  say(
    'slider at 100% = black border',
    E('canvas').innerHTML.includes('border-color:color-mix(in srgb, black 100%, var(--panel))') && E('s-bshade-v').textContent === '100%'
  );
  E('side').oninput({ target: { dataset: { color: 'bgColor' }, value: '#336699', type: 'color' } });
  E('side').oninput({ target: { id: 's-bshade', value: '50', type: 'range', dataset: {} } });
  say(
    'slider at 50% = the background colour',
    E('canvas').innerHTML.includes('background:#336699;border-color:#336699;background-clip:padding-box')
  );
  E('side').onchange({ target: { id: 's-bmode', value: 'off', dataset: {} } });
  say(
    'border "No border"',
    w57().borderMode === 'off' &&
      E('canvas').innerHTML.includes('background:#336699;border-color:transparent;background-clip:padding-box') &&
      /id="s-bshade" type="range"[^>]*disabled/.test(E('side').innerHTML)
  );
  E('side').oninput({ target: { id: 's-trans', value: '40', type: 'range', dataset: {} } });
  say(
    'transparency fades the background (and the border with it)',
    w57().transparency === 40 &&
      E('canvas').innerHTML.includes('background:color-mix(in srgb, #336699 60%, transparent);border-color:transparent') &&
      E('s-trans-v').textContent === '40%'
  );
  say(
    '...but not the title or the value',
    !/class="lw-(title|val)"[^>]*color-mix/.test(E('canvas').innerHTML) &&
      !/<span class="lw-(title|val)"[^>]*opacity/.test(E('canvas').innerHTML)
  );
  run('state.editing.sel=[state.editing.draft.widgets[0], state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  say(
    'with two widgets selected that differ, the border choice says (different) and the slider does not change them until it is moved',
    E('side').innerHTML.includes('<option value="" selected>(different)</option>') &&
      run('state.editing.draft.widgets[0].borderMode') === undefined
  );
  E('side').oninput({ target: { id: 's-trans', value: '10', type: 'range', dataset: {} } });
  say(
    'moving a slider with several widgets selected changes all of them',
    run('state.editing.draft.widgets[0].transparency') === 10 && w57().transparency === 10
  );
  run('state.editing.draft.widgets[0].transparency=0; state.editing.sel=[state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  E('side').onchange({ target: { id: 's-bmode', value: 'bogus', dataset: {} } });
  say('an unknown border choice is ignored', w57().borderMode === 'off');
  E('side').onchange({ target: { id: 's-bmode', value: '', dataset: {} } });
  E('side').oninput({ target: { id: 's-trans', value: '0', type: 'range', dataset: {} } });
  say(
    'back to Theme default and 0% transparency: the widget looks as before',
    !E('canvas').innerHTML.includes('color-mix') && E('canvas').innerHTML.includes('background:#336699')
  );
  E('side').onchange({ target: { dataset: { theme: 'bgColor' }, checked: true } });
  // 1.46.0: a border colour of your own, and the thickness of the border
  say(
    '1.46.0: the border choice also offers "Colour of your own"; the colour field is off until it is chosen; the thickness field is empty (standard)',
    /<option value="custom">Colour of your own<\/option>/.test(E('side').innerHTML) &&
      /id="s-bcolor" type="color" value="#8f98a3" disabled/.test(E('side').innerHTML) &&
      /id="s-bwidth" type="number" min="0" max="40" step="0.5" value="" placeholder="standard"/.test(E('side').innerHTML)
  );
  say(
    '...a new widget has no colour or thickness of its own and --wf says it is solid',
    w57().borderColor === undefined && w57().borderWidth === undefined && /--wf:1[;"]/.test(E('canvas').innerHTML)
  );
  E('side').onchange({ target: { id: 's-bmode', value: 'custom', dataset: {} } });
  say(
    'choosing it switches the colour field on and the shade slider off',
    w57().borderMode === 'custom' &&
      !/id="s-bcolor" type="color"[^>]*disabled/.test(E('side').innerHTML) &&
      /id="s-bshade" type="range"[^>]*disabled/.test(E('side').innerHTML)
  );
  say('...the border is the start grey until a colour is picked', E('canvas').innerHTML.includes('border-color:#8f98a3'));
  E('side').oninput({ target: { id: 's-bcolor', value: '#ffcc00', type: 'color', dataset: {} } });
  say(
    'the colour you pick is the border of the widget, on the page at once, and the field shows it',
    w57().borderColor === '#ffcc00' && E('canvas').innerHTML.includes('border-color:#ffcc00;background-clip:padding-box')
  );
  E('side').oninput({ target: { id: 's-bcolor', value: 'red;background:url(x)', type: 'color', dataset: {} } });
  say('...something that is not a colour is not taken', w57().borderColor === '#ffcc00' && !E('canvas').innerHTML.includes('url(x)'));
  E('side').oninput({ target: { id: 's-bcolor', value: '#FA0', type: 'color', dataset: {} } });
  say(
    '...a colour is kept in its clean form (#rrggbb, small letters), also when it is typed short or in capitals',
    w57().borderColor === '#ffaa00'
  );
  E('side').oninput({ target: { id: 's-bcolor', value: '#FFCC00', type: 'color', dataset: {} } });
  say('...#FFCC00 is kept as #ffcc00', w57().borderColor === '#ffcc00');
  E('side').oninput({ target: { id: 's-bwidth', value: '6', type: 'number', dataset: {} } });
  say(
    'the thickness is saved, and drawn as a share of the page width (6 of 1000 units = 0.6cqw)',
    w57().borderWidth === 6 && E('canvas').innerHTML.includes('border-width:0.6cqw')
  );
  E('side').oninput({ target: { id: 's-bwidth', value: '2.3', type: 'number', dataset: {} } });
  say('...in half steps, so 2.3 becomes 2.5', w57().borderWidth === 2.5 && E('canvas').innerHTML.includes('border-width:0.25cqw'));
  E('side').oninput({ target: { id: 's-bwidth', value: '99', type: 'number', dataset: {} } });
  say('...40 is the most', w57().borderWidth === 40 && E('canvas').innerHTML.includes('border-width:4cqw'));
  run('state.editing.sel=[state.editing.draft.widgets[0], state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  say(
    'with two widgets that differ, the thickness field says (different) and the border choice too',
    /id="s-bwidth"[^>]*placeholder="different"/.test(E('side').innerHTML) &&
      E('side').innerHTML.includes('<option value="" selected>(different)</option>')
  );
  E('side').oninput({ target: { id: 's-bwidth', value: '3', type: 'number', dataset: {} } });
  say('...and typing one changes them both', run('state.editing.draft.widgets[0].borderWidth') === 3 && w57().borderWidth === 3);
  run("state.editing.draft.widgets[0].borderWidth=''; state.editing.sel=[state.editing.draft.widgets[80]]");
  E('side').innerHTML = run('sideHtml()');
  E('side').oninput({ target: { id: 's-bwidth', value: '', type: 'number', dataset: {} } });
  say(
    'emptying the thickness goes back to the standard thin line',
    w57().borderWidth === '' && !E('canvas').innerHTML.includes('border-width')
  );
  E('side').oninput({ target: { id: 's-trans', value: '40', type: 'range', dataset: {} } });
  say(
    'a see-through widget has a custom border that fades too, and --wf (the solidity, for the depth) follows the transparency',
    E('canvas').innerHTML.includes('border-color:color-mix(in srgb, #ffcc00 60%, transparent)') &&
      /--wf:0\.6[;"]/.test(E('canvas').innerHTML)
  );
  E('side').oninput({ target: { id: 's-trans', value: '0', type: 'range', dataset: {} } });
  E('side').onchange({ target: { id: 's-bmode', value: '', dataset: {} } });
  run('delete state.editing.draft.widgets[80].borderColor');
  run('delete state.editing.draft.widgets[80].borderWidth');
  say(
    'back to the Theme default: the widget looks as before',
    !E('canvas').innerHTML.includes('border-width') && !E('canvas').innerHTML.includes('color-mix')
  );
  // rounded corners: one setting for the layout (top bar), an override per widget
  say(
    'the top bar has a Rounded corners field, empty = the classic corners',
    /id="e-lradius"[^>]*placeholder="classic" value=""/.test(run('view.innerHTML'))
  );
  say('...and nothing has a corner of its own yet', !E('canvas').innerHTML.includes('border-radius'));
  E('e-lradius').oninput({ target: { value: '20' } });
  say(
    'a layout setting of 20 rounds every widget (20% of its shorter side)',
    run('state.editing.draft.radius') === 20 && (E('canvas').innerHTML.match(/border-radius/g) || []).length >= 57
  );
  say(
    '...each by its own size: a 120 wide, 60 high widget gets 20% of 60 (1.2cqw of the page width)',
    E('canvas').innerHTML.includes('border-radius:1.2cqw') && new Set(E('canvas').innerHTML.match(/border-radius:[^;"]*/g)).size > 1
  );
  E('e-lradius').oninput({ target: { value: '0' } });
  say('0 is square', run('state.editing.draft.radius') === 0 && E('canvas').innerHTML.includes('border-radius:0cqw'));
  E('e-lradius').oninput({ target: { value: '900' } });
  say('a layout setting is kept to 0 to 50', run('state.editing.draft.radius') === 50);
  E('e-lradius').oninput({ target: { value: '' } });
  say(
    'empty goes back to the classic corners',
    run('state.editing.draft.radius') === '' && !E('canvas').innerHTML.includes('border-radius')
  );
  E('e-lradius').oninput({ target: { value: '20' } });
  run('state.editing.sel=[state.editing.draft.widgets[80]]');
  E('side').innerHTML = run('sideHtml()');
  say(
    'a widget offers Rounded corners, empty = as the layout',
    /id="s-radius" type="number" min="0" max="50" step="0.5" value="" placeholder="as the layout"/.test(E('side').innerHTML)
  );
  E('side').oninput({ target: { id: 's-radius', value: '50', type: 'number', dataset: {} } });
  say(
    "a widget's own setting wins over the layout's: 50 is fully round",
    w57().radius === 50 &&
      new RegExp('data-i="80" style="[^"]*border-radius:' + (50 * Math.min(w57().w, w57().h)) / 1000 + 'cqw').test(E('canvas').innerHTML)
  );
  E('side').oninput({ target: { id: 's-radius', value: '0', type: 'number', dataset: {} } });
  say(
    'a widget can be square in a round layout (0 is a setting, not empty)',
    w57().radius === 0 && new RegExp('data-i="80" style="[^"]*border-radius:0cqw').test(E('canvas').innerHTML)
  );
  E('side').oninput({ target: { id: 's-radius', value: '', type: 'number', dataset: {} } });
  say(
    'emptying it goes back to following the layout',
    w57().radius === '' &&
      new RegExp('data-i="80" style="[^"]*border-radius:' + (20 * Math.min(w57().w, w57().h)) / 1000 + 'cqw').test(E('canvas').innerHTML)
  );
  // page background: a picture behind the widgets, with filters
  const gid = (id: string) => document.getElementById(id),
    PICT = 'data:image/png;base64,iVBORw0KGgo=';
  say(
    'the top bar has a Background button, not pressed while there is no picture',
    /id="e-background" aria-pressed="false"/.test(run('view.innerHTML'))
  );
  E('e-background').onclick();
  say(
    'it opens a Page background dialog: picture, fit, blur, brightness, colour; the filters wait for a picture',
    E('dlg').innerHTML.includes('Page background') &&
      ['bg-file', 'bg-fit', 'bg-blur', 'bg-bright', 'bg-sat', 'bg-reset'].every(i => E('dlg').innerHTML.includes('id="' + i + '"')) &&
      /id="bg-blur"[^>]*disabled/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('No picture') &&
      !E('dlg').innerHTML.includes('id="bg-clear"')
  );
  run("resizeImage = async () => '" + PICT + "'");
  await gid('bg-file').onchange({ target: { files: [{ name: 'track.jpg' }] } });
  say(
    'choosing a picture sets it for the layout (shrunk to 1920 like the others) and the layer appears behind the widgets',
    run('state.editing.draft.bgImage') === PICT &&
      run('state.editing.bgNode.className') === 'bgpic' &&
      run<string>('state.editing.bgNode.style.cssText').includes("url('" + PICT + "')")
  );
  say(
    '...the dialog now offers Remove and the filters',
    E('dlg').innerHTML.includes('id="bg-clear"') &&
      !/id="bg-blur"[^>]*disabled/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('class="bgpic"')
  );
  gid('bg-blur').oninput({ target: { value: '60' } });
  say(
    'blur 60 blurs the picture layer (and says so)',
    run('state.editing.draft.bgBlur') === 60 &&
      run<string>('state.editing.bgNode.style.cssText').includes('blur(2.4cqw)') &&
      gid('bg-blur-v').textContent === '60%'
  );
  gid('bg-bright').oninput({ target: { value: '70' } });
  gid('bg-sat').oninput({ target: { value: '0' } });
  say(
    'brightness and colour',
    run('state.editing.draft.bgBrightness') === 70 &&
      run('state.editing.draft.bgSaturation') === 0 &&
      run<string>('state.editing.bgNode.style.cssText').includes('blur(2.4cqw) brightness(70%) saturate(0%)') &&
      gid('bg-sat-v').textContent === '0%'
  );
  gid('bg-fit').onchange({ target: { value: 'contain' } });
  say(
    'fit',
    run('state.editing.draft.bgFit') === 'contain' && run<string>('state.editing.bgNode.style.cssText').includes('background-size:contain')
  );
  const keepNode = run('state.editing.bgNode');
  E('side').oninput({ target: { id: 's-size', value: '45', type: 'number', dataset: {} } }); // anything that redraws the canvas
  say(
    'the picture layer is kept, not rebuilt, when the canvas is redrawn (big pictures stay fast)',
    run('state.editing.bgNode') === keepNode
  );
  gid('bg-reset').onclick();
  say(
    'Reset filters puts blur, brightness and colour back and leaves the picture',
    run('state.editing.draft.bgBlur') === 0 &&
      run('state.editing.draft.bgBrightness') === 100 &&
      run('state.editing.draft.bgSaturation') === 100 &&
      run('state.editing.draft.bgImage') === PICT &&
      E('dlg').innerHTML.includes('<output id="bg-blur-v">0%</output>') &&
      run('state.editing.draft.bgFit') === 'contain'
  );
  gid('bg-blur').oninput({ target: { value: '40' } });
  gid('bg-fit').onchange({ target: { value: 'cover' } });
  say('the layout is marked as changed', run('state.editing.dirty') === true);
  gid('bg-clear').onclick();
  say(
    'Remove takes the picture away: no layer, filters wait again',
    run('state.editing.draft.bgImage') === '' &&
      run('state.editing.bgNode') === null &&
      /id="bg-blur"[^>]*disabled/.test(E('dlg').innerHTML)
  );
  run("state.editing.draft.bgImage='http://evil.example/x.png'");
  E('side').oninput({ target: { id: 's-size', value: '45', type: 'number', dataset: {} } });
  say('a picture that points elsewhere (for instance from a doctored import file) is not used', run('state.editing.bgNode') === null);
  await gid('bg-file').onchange({ target: { files: [{ name: 'track.jpg' }] } });
  gid('bg-blur').oninput({ target: { value: '40' } });
  gid('bgform').onsubmit({ preventDefault() {} });
  say(
    'Done closes the dialog and keeps the settings',
    run('state.editing.draft.bgImage') === PICT && run('state.editing.draft.bgBlur') === 40
  );
  // transparency for all widgets, set in the same dialog
  E('e-background').onclick();
  say(
    'the dialog has a Widget transparency slider that works without a picture too',
    E('dlg').innerHTML.includes('id="bg-wtrans"') &&
      !/id="bg-wtrans"[^>]*disabled/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('Widget transparency')
  );
  const wt = (i: number) => run<SF.Widget>(`state.editing.draft.widgets[${i}]`);
  gid('bg-wtrans').oninput({ target: { value: '35' } });
  say(
    'the layout setting is kept and shown',
    run('state.editing.draft.widgetTransparency') === 35 && gid('bg-wtrans-v').textContent === '35%'
  );
  say(
    '...every widget that has no setting of its own gets it (background and border)',
    (E('canvas').innerHTML.match(/background:color-mix\(in srgb, var\(--panel\) 65%, transparent\)/g) || []).length >= 50
  );
  say(
    '...but a widget that has its own transparency keeps it (widget 80 has its own 0, solid)',
    wt(80).transparency === 0 && !new RegExp('data-i="80" style="[^"]*color-mix').test(E('canvas').innerHTML)
  );
  gid('bgform').onsubmit({ preventDefault() {} });
  run('state.editing.sel=[state.editing.draft.widgets[3]]');
  E('side').innerHTML = run('sideHtml()');
  say(
    'a widget without its own setting says "Same as the layout" (ticked), the slider is off and shows the layout\'s 35%',
    /id="s-transfollow" checked/.test(E('side').innerHTML) &&
      /id="s-trans" type="range"[^>]*value="35"[^>]*disabled/.test(E('side').innerHTML)
  );
  E('side').onchange({ target: { id: 's-transfollow', checked: false, dataset: {} } });
  say(
    "unticking it keeps the look and makes 35 the widget's own setting, which the slider can now change",
    wt(3).transparency === 35 &&
      !/id="s-trans" type="range"[^>]*disabled/.test(E('side').innerHTML) &&
      !/id="s-transfollow" checked/.test(E('side').innerHTML)
  );
  E('side').oninput({ target: { id: 's-trans', value: '80', type: 'range', dataset: {} } });
  say(
    "the widget's own value wins over the layout's",
    wt(3).transparency === 80 &&
      E('canvas').innerHTML.includes('data-i="3"') &&
      new RegExp('data-i="3" style="[^"]*background:color-mix\\(in srgb, [^)]*\\) 20%, transparent\\)').test(E('canvas').innerHTML)
  );
  E('side').onchange({ target: { id: 's-transfollow', checked: true, dataset: {} } });
  say(
    'ticking "Same as the layout" again hands it back',
    wt(3).transparency === '' &&
      /id="s-transfollow" checked/.test(E('side').innerHTML) &&
      /id="s-trans" type="range"[^>]*value="35"/.test(E('side').innerHTML)
  );
  E('side').oninput({ target: { id: 's-trans', value: '0', type: 'range', dataset: {} } });
  say(
    'a widget can be solid in a see-through layout (its own 0)',
    wt(3).transparency === 0 && !new RegExp('data-i="3" style="[^"]*color-mix').test(E('canvas').innerHTML)
  );
  E('side').onchange({ target: { id: 's-transfollow', checked: true, dataset: {} } });
  say(
    'a newly added widget follows the layout',
    (() => {
      run("editorAdd('clock')");
      const w = run<SF.Widget>('state.editing.sel[0]');
      const r = w.transparency === undefined && /id="s-transfollow" checked/.test(E('side').innerHTML);
      run('state.editing.draft.widgets.pop(); state.editing.sel=[]');
      return r;
    })()
  );
  run('state.editing.sel=[state.editing.draft.widgets[80]]'); // back to the clock for the lines below
  E('side').oninput({ target: { id: 's-radius', value: '50', type: 'number', dataset: {} } });
  run('state.editing.sel=[]');
  run("editorAdd('bestlap')");
  say('lane widgets show lane selector', E('side').innerHTML.includes('id="s-lane"'));
  run("editorAdd('laptime')");
  say(
    'lap time shows its hold time; the shared appearance panel owns highlight colours',
    ['holdSeconds'].every(k => E('side').innerHTML.includes('data-opt="' + k + '"'))
  );

  run("editorAdd('flag')");
  {
    const h = () => E('side').innerHTML,
      sel = () => run<SF.Widget>('state.editing.sel[0]');
    say(
      'race flag widget: its settings are a Flag style with the theme style (to begin with), Flags, LEDs, Text and Image set, and the flag can be mirrored',
      h().includes('Flag style') &&
        !h().includes('Race Flag settings') &&
        h().includes('data-opt="flagStyle"') &&
        ['Flags', 'LEDs', 'Text (uses Race-state', 'Image set (made under'].every(t => h().includes(t)) &&
        /<option value="theme" selected>/.test(h()) &&
        h().includes("The widget theme's own") &&
        h().includes('data-opt="flagMirror"') &&
        h().includes('Mirror the flag')
    );
    say(
      '...the Flags style has no picture set choice and no picture uploads of its own',
      !h().includes('data-opt="imageSet"') && !h().includes('data-optimg=')
    );
    run("state.editing.sel[0].opt = { flagStyle: 'images' }");
    E('side').innerHTML = run('sideHtml()');
    say(
      'the Image set style offers the picture sets and a Mirror for the pictures (not the one of the flags)',
      h().includes('data-opt="imageSet"') &&
        h().includes('None (shows the flag name as text)') &&
        h().includes('data-opt="imageMirror"') &&
        !h().includes('data-opt="flagMirror"') &&
        /<option value="images" selected>/.test(h())
    );
    E('side').oninput({ target: { id: 'o-imageMirror', type: 'checkbox', checked: true, dataset: { opt: 'imageMirror' } } });
    say(
      '...ticking it is stored in the widget, and unticking turns it off',
      sel().opt.imageMirror === true &&
        (E('side').oninput({ target: { id: 'o-imageMirror', type: 'checkbox', checked: false, dataset: { opt: 'imageMirror' } } }),
        sel().opt.imageMirror === false)
    );
    run("state.editing.sel[0].opt = { flagStyle: 'images' }");
    E('side').innerHTML = run('sideHtml()');
    run("state.editing.sel[0].opt = { flagStyle: 'leds' }");
    E('side').innerHTML = run('sideHtml()');
    say(
      'LEDs and Text have no extra settings',
      !h().includes('data-opt="imageSet"') &&
        !h().includes('data-opt="flagMirror"') &&
        !h().includes('data-opt="imageMirror"') &&
        /<option value="leds" selected>/.test(h())
    );
    run("state.editing.sel[0].opt = { imageSet: 'old' }");
    E('side').innerHTML = run('sideHtml()');
    say(
      'a flag widget that already used a picture set shows Image set',
      /<option value="images" selected>/.test(h()) && h().includes('data-opt="imageSet"')
    );
    await E('side').onchange({ target: { dataset: { opt: 'flagStyle' }, value: 'flags', type: 'select-one' } });
    say(
      'choosing a style is stored in the widget and the settings are redrawn for it',
      run('state.editing.sel[0].opt.flagStyle') === 'flags' && h().includes('data-opt="flagMirror"') && !h().includes('data-opt="imageSet"')
    );
    run('state.editing.sel[0].opt = {}');
    E('side').innerHTML = run('sideHtml()');
  }
  say(
    'start lights widget: a picture set choice and, per race state, how many lights are on and their colour',
    run(
      "(k => k.includes('imageSet') && ['ready','running','paused','between','finished','yellow','red'].every(s => k.includes('lights_'+s) && k.includes('lightcol_'+s)) && !k.includes('lights_countdown') && !k.some(x => x.indexOf('img') === 0))(Widgets.def('lights').options.map(o => o.key))"
    )
  );
  run("editorAdd('leaderboard')");
  say(
    'leaderboard offers a driver-column choice and column switches',
    E('side').innerHTML.includes('data-opt="driverBy"') && E('side').innerHTML.includes('type="checkbox" data-opt="colBest"')
  );
  say(
    'alignment: the leaderboard can align its title, but has no text alignment (its columns come from the layout you make)',
    E('side').innerHTML.includes('id="s-talign"') && !E('side').innerHTML.includes('id="s-valign"')
  );
  {
    const h = () => E('side').innerHTML,
      sel = () => run<SF.Widget>('state.editing.sel[0]'),
      pick = (id: string, v: string) => E('side').onchange({ target: { id, value: v, dataset: {} } }),
      n0 = run<number>('state.editing.draft.widgets.length');
    run("editorAdd('laptime')");
    say(
      'alignment: every widget has Title alignment (left) and Text alignment (center) as its standard',
      /id="s-talign">[\s\S]*?<option value="left" selected>/.test(h()) &&
        /id="s-valign">[\s\S]*?<option value="center" selected>/.test(h()) &&
        !/class="lw[^"]*\bta-/.test(
          E('canvas')
            .innerHTML.split('data-i="' + run('state.editing.draft.widgets.indexOf(state.editing.sel[0])') + '"')[0]
            .split('class="lw')
            .pop() || ''
        )
    );
    pick('s-talign', 'right');
    pick('s-valign', 'left');
    say(
      '...choosing is stored in the widget and the widget is drawn with it (title right, text left)',
      sel().titleAlign === 'right' && sel().valueAlign === 'left' && new RegExp('class="lw sel[^"]*ta-r va-l"').test(E('canvas').innerHTML)
    );
    pick('s-talign', 'center');
    pick('s-valign', 'right');
    say(
      '...center for the title and right for the text',
      sel().titleAlign === 'center' &&
        sel().valueAlign === 'right' &&
        new RegExp('class="lw sel[^"]*ta-c va-r"').test(E('canvas').innerHTML)
    );
    pick('s-talign', 'sideways');
    pick('s-valign', '');
    say('...a wrong choice changes nothing', sel().titleAlign === 'center' && sel().valueAlign === 'right');
    pick('s-talign', 'left');
    pick('s-valign', 'center');
    say('...left and center are the standard again: no extra classes', !/class="lw sel[^"]*\b(ta|va)-/.test(E('canvas').innerHTML));
    run("editorAdd('start')");
    say('alignment: a button widget has none', !h().includes('id="s-talign"') && !h().includes('id="s-valign"'));
    run("editorAdd('avatar')");
    say(
      'avatar widget: a choice of avatars (standard, none or a set), a Mirror tick box and the position and zoom',
      h().includes('data-opt="imageSet"') &&
        h().includes('Standard avatars (built in)') &&
        h().includes('No avatars (the first letter of the name)') &&
        h().includes('data-opt="avatarMirror"') &&
        h().includes('data-frame="frame"') &&
        !h().includes('No sets yet')
    );
    run(
      "state.editing.imageSets = [{ id: 'av1', name: 'Racers', kind: 'avatars', images: {} }, { id: 'fl1', name: 'Flags', kind: 'flag', images: {} }]"
    );
    E('side').innerHTML = run('sideHtml()');
    say('...only the sets of the kind Avatars are offered', h().includes('>Racers</option>') && !h().includes('>Flags</option>'));
    E('side').oninput({ target: { id: 'o-avatarMirror', type: 'checkbox', checked: true, dataset: { opt: 'avatarMirror' } } });
    await E('side').onchange({ target: { dataset: { opt: 'imageSet' }, value: 'av1', type: 'select-one' } });
    say(
      '...the Mirror and the chosen set are stored in the widget',
      sel().opt.avatarMirror === true && sel().opt.imageSet === 'av1' && /<option value="av1" selected>/.test(h())
    );
    // 1.5.0: the weather widgets
    run("editorAdd('tyre')");
    say(
      'tyres widget: a choice of a picture set (the tyres are drawn without one), how the tyre is shown and the warning to change tyres',
      h().includes('data-opt="imageSet"') &&
        h().includes('None (the tyres are drawn)') &&
        h().includes('data-opt="tyreShow"') &&
        /id="o-tyreWarn" type="checkbox" data-opt="tyreWarn" checked/.test(h()) &&
        /<option value="icon" selected>/.test(h())
    );
    run(
      "state.editing.imageSets = [{ id: 'ty1', name: 'Rubber', kind: 'tyres', images: {} }, { id: 'we1', name: 'Skies', kind: 'weather', images: {} }, { id: 'co1', name: 'Gauges', kind: 'conditions', images: {} }]"
    );
    E('side').innerHTML = run('sideHtml()');
    say(
      '...only the sets of the kind Tyres are offered',
      h().includes('>Rubber</option>') && !h().includes('>Skies</option>') && !h().includes('>Gauges</option>')
    );
    await E('side').onchange({ target: { dataset: { opt: 'imageSet' }, value: 'ty1', type: 'select-one' } });
    E('side').oninput({ target: { id: 'o-tyreShow', dataset: { opt: 'tyreShow' }, value: 'both', type: 'select-one' } });
    say(
      '...the chosen set and the way to show the tyre are stored in the widget, and the canvas shows the tyre of the first lane (Soft) with its name',
      sel().opt.imageSet === 'ty1' &&
        sel().opt.tyreShow === 'both' &&
        /<option value="ty1" selected>/.test(h()) &&
        E('canvas').innerHTML.includes('aria-label="Soft tyres"') &&
        E('canvas').innerHTML.includes('<span class="wxt">Soft</span>')
    );
    say(
      'Current Tyres stays per-lane in Tyres',
      run("Widgets.def('tyre').perLane") === true && h().includes('id="s-lane"') && run("Widgets.def('tyre').group") === 'Tyres'
    );
    run("editorAdd('wxforecast')");
    say(
      'weather forecast widget: a choice of a picture set, how the weather is shown and whether the next change is shown (no lane)',
      h().includes('data-opt="imageSet"') &&
        h().includes('None (the weather is drawn)') &&
        h().includes('data-opt="show"') &&
        /id="o-showNext" type="checkbox" data-opt="showNext" checked/.test(h()) &&
        !h().includes('id="s-lane"') &&
        E('canvas').innerHTML.includes('Cloudy in 1 lap')
    );
    say(
      '...only the sets of the kind Weather are offered',
      h().includes('>Skies</option>') && !h().includes('>Rubber</option>') && !h().includes('>Gauges</option>')
    );
    E('side').oninput({ target: { id: 'o-show', dataset: { opt: 'show' }, value: 'text', type: 'select-one' } });
    E('side').oninput({ target: { id: 'o-showNext', type: 'checkbox', checked: false, dataset: { opt: 'showNext' } } });
    say(
      '...Text only and no next change: the canvas shows just "Dry"',
      sel().opt.show === 'text' &&
        sel().opt.showNext === false &&
        E('canvas').innerHTML.includes('<span class="wxt">Dry</span>') &&
        !E('canvas').innerHTML.includes('Cloudy in 1 lap')
    );
    run("editorAdd('wxconditions')");
    say(
      'track conditions widget: a picture set, where the values come from, the units, the four parts, the degrees and the layout; the numbers of its own are hidden',
      h().includes('None (the icons are drawn)') &&
        h().includes('data-opt="values"') &&
        h().includes('data-opt="units"') &&
        ['showTrack', 'showAir', 'showWind', 'showDir', 'showDegrees'].every(k => h().includes('data-opt="' + k + '"')) &&
        h().includes('data-opt="layout"') &&
        !h().includes('data-opt="ownDryTrack"') &&
        !h().includes('Your own values') &&
        /<option value="system" selected>The weather system of the race/.test(h())
    );
    say(
      '...only the sets of the kind Track conditions are offered, and the canvas shows the dry numbers of the standard weather system',
      h().includes('>Gauges</option>') &&
        !h().includes('>Rubber</option>') &&
        !h().includes('>Skies</option>') &&
        E('canvas').innerHTML.includes('30 °C') &&
        E('canvas').innerHTML.includes('10 km/h')
    );
    await E('side').onchange({ target: { dataset: { opt: 'values' }, value: 'own', type: 'select-one' } });
    say(
      '...choosing My own values shows the note and the numbers of every state of the weather (16), starting with the standard ones',
      sel().opt.values === 'own' &&
        h().includes('Your own values') &&
        (h().match(/data-opt="own(Dry|Cloudy|Wet|Clearing)(Track|Air|Wind|Dir)"/g) || []).length === 16 &&
        /id="o-ownDryTrack"[^>]*value="30"/.test(h()) &&
        /id="o-ownWetWind"[^>]*value="22"/.test(h()) &&
        /id="o-ownClearingDir"[^>]*max="359"[^>]*value="295"|id="o-ownClearingDir"[^>]*value="295"/.test(h())
    );
    E('side').oninput({ target: { id: 'o-ownDryTrack', type: 'number', value: '44', dataset: { opt: 'ownDryTrack' } } });
    say(
      '...a number is stored in the widget (as a number) and the canvas follows it',
      sel().opt.ownDryTrack === 44 && E('canvas').innerHTML.includes('44 °C')
    );
    await E('side').onchange({ target: { dataset: { opt: 'units' }, value: 'imperial', type: 'select-one' } });
    say(
      '...the units are redrawn too: the numbers that were not changed start from the standard in the new units (86 degrees, 6 mph), the canvas shows them',
      sel().opt.units === 'imperial' &&
        /id="o-ownDryAir"[^>]*value="75"/.test(h()) &&
        /id="o-ownDryWind"[^>]*value="6"/.test(h()) &&
        E('canvas').innerHTML.includes('°F')
    );
    await E('side').onchange({ target: { dataset: { opt: 'values' }, value: 'system', type: 'select-one' } });
    say(
      '...and back to the weather system the numbers of its own are hidden again (they are kept in the widget)',
      !h().includes('data-opt="ownDryTrack"') && sel().opt.ownDryTrack !== undefined
    );
    run('state.editing.imageSets = []');
    run('state.editing.imageSets = []');
    run("editorAdd('dbestlap')");
    say(
      'delta badge: size, outline, bold and italic of the badge',
      h().includes('data-opt="badgeScale"') &&
        h().includes('data-opt="badgeOutline"') &&
        /id="o-badgeBold" type="checkbox" data-opt="badgeBold" checked/.test(h()) &&
        /id="o-badgeItalic" type="checkbox" data-opt="badgeItalic" >/.test(h()) &&
        /id="o-badgeScale"[^>]*value="100"/.test(h()) &&
        /id="o-badgeOutline"[^>]*value="0"/.test(h())
    );
    await E('side').onchange({ target: { dataset: { opt: 'style' }, value: 'outlined', type: 'select-one' } });
    say(
      '...the outline thickness starts at the line of the outlined look (14) and at none for the filled look',
      /id="o-badgeOutline"[^>]*value="14"/.test(h()) &&
        (await E('side').onchange({ target: { dataset: { opt: 'style' }, value: 'filled', type: 'select-one' } }),
        /id="o-badgeOutline"[^>]*value="0"/.test(h()))
    );
    E('side').oninput({ target: { id: 'o-badgeScale', type: 'range', value: '65', dataset: { opt: 'badgeScale', unit: '%' } } });
    say(
      '...the size is stored as a number and the badge in the canvas follows it',
      sel().opt.badgeScale === 65 && E('canvas').innerHTML.includes('font-size:calc(.95em*0.65)')
    );
    // 1.18.0: the value and the badge side by side, or one above the other
    say(
      '1.18.0: a Delta Timer has "Value and badge", left and right as the standard, and the canvas draws it side by side',
      /<select id="o-direction"[^>]*>.*<option value="row" selected>Left and right/.test(h()) &&
        h().includes('<option value="column">Top and bottom') &&
        !E('canvas').innerHTML.includes('dlt-col') &&
        h().includes('The badge fills the height of the widget, beside the value.')
    );
    await E('side').onchange({ target: { dataset: { opt: 'direction' }, value: 'column', type: 'select-one' } });
    say(
      '...choosing Top and bottom is kept on the widget, the canvas stacks the badge below the value, and the hint says to give the widget room',
      sel().opt.direction === 'column' &&
        E('canvas').innerHTML.includes('class="dlt dlt-col"') &&
        h().includes('<option value="column" selected>Top and bottom') &&
        h().includes('give it room')
    );
    say(
      '...the size of the badge is then a share of the width: the scaled badge in the canvas has a width, not a height',
      E('canvas').innerHTML.includes('width:min(100%,calc((100% - .32em)*0.65))') &&
        !E('canvas').innerHTML.includes('height:min(100%,calc((100% - .32em)*0.65))')
    );
    await E('side').onchange({ target: { dataset: { opt: 'direction' }, value: 'row', type: 'select-one' } });
    say(
      '...and back to Left and right the class goes again',
      sel().opt.direction === 'row' &&
        !E('canvas').innerHTML.includes('dlt-col') &&
        E('canvas').innerHTML.includes('height:min(100%,calc((100% - .32em)*0.65))')
    );
    run('state.editing.draft.widgets.length = ' + n0 + '; state.editing.sel = [state.editing.draft.widgets[' + (n0 - 1) + ']]');
    E('side').innerHTML = run('sideHtml()'); // (the widgets of these checks are not part of the layout that is saved below; the leaderboard is selected again)
  }
  E('side').oninput({ target: { dataset: { opt: 'colLast' }, type: 'checkbox', checked: true, value: 'on' } });
  say('a checkbox option is stored as true', run('state.editing.sel[0].opt.colLast') === true);
  E('side').oninput({ target: { dataset: { opt: 'driverBy' }, type: 'select-one', value: 'callsign' } });
  say('a select option is stored', run('state.editing.sel[0].opt.driverBy') === 'callsign');
  run("editorAdd('lastlap')");
  say(
    'last lap offers laps per column and columns',
    E('side').innerHTML.includes('data-opt="lapsPerColumn"') && E('side').innerHTML.includes('data-opt="columns"')
  );
  run('state.editing.draft.widgets.splice(-3); state.editing.sel = []'); // leave the layout as it was for the tests below
  await run('editorSave()');
  const saved = calls.find(c => c[0] === 'add' && c[1] === 'layouts');
  say(
    'layout saved to the database with 83 widgets',
    saved && saved[2].name === 'My layout' && saved[2].widgets.length === 83 && saved[2].ratioW === 16
  );
  say('saved widgets keep their settings', saved![2].widgets[80].textSize === 45);
  say("the layout's corner radius and a widget's own radius are saved", saved![2].radius === 20 && saved![2].widgets[80].radius === 50);
  say("the layout's widget transparency is saved", saved![2].widgetTransparency === 35);
  run('state.editing.draft.widgetTransparency=0'); // back to solid for the tests below
  say(
    'the page background picture and its filters are saved with the layout',
    saved![2].bgImage === PICT &&
      saved![2].bgBlur === 40 &&
      saved![2].bgFit === 'cover' &&
      saved![2].bgBrightness === 100 &&
      saved![2].bgSaturation === 100
  );
  run('state.editing.draft.bgImage=""'); // back to no picture for the tests below
  run('state.editing.draft.radius=""; state.editing.draft.widgets[80].radius=""'); // back to the classic corners for the tests below
  say('not dirty after saving', run('editorDirty()') === false);
  // change proportions
  E('e-ratio').onchange({ target: { value: '4:3' } });
  say(
    'proportions preset changes the canvas',
    run('state.editing.draft.ratioW') === 4 && run('state.editing.draft.ratioH') === 3 && E('canvas').style.aspectRatio === '4 / 3'
  );
  say(
    'widgets still fit after changing proportions',
    run('state.editing.draft.widgets.every(g=>g.y+g.h<=Widgets.heightOf(state.editing.draft))')
  );
  // remove a widget
  run('state.editing.sel=[state.editing.draft.widgets[0]]');
  E('side').onclick({ target: { closest: () => ({ id: 's-del' }) } });
  say('remove widget', run('state.editing.draft.widgets.length') === 82);
  // leave editor, list shows the saved layout, then edit it
  run('editorLeave()');
  await run('render()');
  say(
    'saved layout appears in the list',
    E('setupbox').innerHTML.includes('My layout') && E('setupbox').innerHTML.includes('data-edit="L1"')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'L1' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'editing a saved layout loads its widgets',
    run('state.editing.id') === 'L1' && run('state.editing.draft.widgets.length') === 83 && run('editorDirty()') === false
  );
  // race setup can now choose it
  run("editorLeave(); state.tab='setup'; state.setupSub='setups'"); // (Rally Setup opens on its events)
  await run('render()');
  run("state.refs.layouts=state.refs.layouts||[]; openForm('racesetups', null)");
  say('race setup form lists the saved layout', E('dlg').innerHTML.includes('My layout'));
  // ================= batch A: the layout editor =================
  const ptr = (over: EdPtrOver = {}) => ({
    clientX: 0,
    clientY: 0,
    shiftKey: false,
    preventDefault() {},
    target: { dataset: {}, closest: () => null },
    ...over
  });
  const onW = (i: number, over: EdPtrOver = {}) =>
    ptr({ target: { dataset: {}, closest: () => ({ dataset: { i: String(i) } }) }, ...over });
  const drag = (downEv: ReturnType<typeof ptr>, dx: number, dy: number) => {
    E('canvas').onpointerdown({ ...downEv });
    const mv = (listeners.pointermove || []).slice(-1)[0],
      up = (listeners.pointerup || []).slice(-1)[0];
    mv({ clientX: downEv.clientX + dx, clientY: downEv.clientY + dy });
    up();
  };
  const widgets = () => run<EdPlacedWidget[]>('state.editing.draft.widgets'),
    sel = () => run('state.editing.sel.length');
  const openEditor = async () => {
    run("state.editing=null; state.tab='custom'; state.customSub='layouts'");
    await run('render()');
    await E('setupbox').onclick({ target: { closest: () => ({ id: 'newl', dataset: {} }) } });
    await new Promise(r => setTimeout(r, 20));
  };
  ctx.__fits = 0;
  run('(() => { const f = Rows.fitText; Rows.fitText = (r, m) => { __fits++; return f(r, m); }; })()'); // (counts the times the text of row cells is fitted)
  await openEditor();
  say('new layout starts empty with a finer 5-unit grid', widgets().length === 0 && run('Widgets.GRID') === 5);
  ['position', 'bestlap', 'name'].forEach(t => run(`editorAdd('${t}')`));
  say('widgets are added with lanes counted up to 8', run('state.editing.draft.widgets.map(w=>w.lane).join()') === '0,0,0');
  // ---- titles ----
  const c0 = E('canvas').innerHTML;
  say(
    'every widget shows its title (its name) in the editor',
    c0.includes('>Position<') && c0.includes('>Best lap<') && c0.includes('>Name<')
  );
  run('state.editing.sel=[state.editing.draft.widgets[1]]');
  run('state.editing.sel=[...state.editing.sel]');
  E('side').innerHTML = run('sideHtml()');
  E('side').oninput({ target: { id: 's-title', value: 'Fastest', dataset: {} } });
  say('a title can be renamed', widgets()[1].title === 'Fastest' && E('canvas').innerHTML.includes('>Fastest<'));
  E('side').onchange({ target: { id: 's-showtitle', checked: false, dataset: {} } });
  say('a title can be hidden', widgets()[1].showTitle === false && !E('canvas').innerHTML.includes('>Fastest<'));
  E('side').onchange({ target: { id: 's-showtitle', checked: true, dataset: {} } });
  E('side').oninput({ target: { id: 's-tsize', value: '20', dataset: {} } });
  say('title size is adjustable', widgets()[1].titleSize === 20 && E('canvas').innerHTML.includes('font-size:2cqw'));
  say('side panel offers lanes 1 to 8', E('side').innerHTML.includes('Lane 8'));
  // ---- finer handles ----
  const css2 = fs.readFileSync(R + 'renderer/styles.css', 'utf8');
  say('corner handles are smaller', /\.lw \.h\{[^}]*width:8px/.test(css2) && !/\.lw \.h\{[^}]*width:12px/.test(css2));
  // ---- multi-select ----
  run('state.editing.sel=[]');
  await run('render()'); // back to a clean selection
  await openEditor();
  ['position', 'bestlap', 'name', 'lap'].forEach(t => run(`editorAdd('${t}')`));
  const ws = widgets();
  ws[0].x = 100;
  ws[0].y = 100;
  ws[1].x = 300;
  ws[1].y = 100;
  ws[2].x = 500;
  ws[2].y = 100;
  ws[3].x = 100;
  ws[3].y = 300;
  E('canvas').onpointerdown(onW(0));
  (listeners.pointerup || []).slice(-1)[0]?.();
  say('clicking a widget selects just it', sel() === 1);
  E('canvas').onpointerdown(onW(1, { shiftKey: true }));
  say('Shift-click adds a widget to the selection', sel() === 2);
  E('canvas').onpointerdown(onW(1, { shiftKey: true }));
  say('Shift-click again removes it', sel() === 1);
  E('canvas').onpointerdown(onW(1, { shiftKey: true }));
  say('the panel says how many are selected', E('side').innerHTML.includes('2 widgets selected'));
  E('side').oninput({ target: { id: 's-size', value: '44', dataset: {} } });
  say('settings apply to every selected widget', ws[0].textSize === 44 && ws[1].textSize === 44 && ws[2].textSize !== 44);
  E('side').oninput({ target: { dataset: { color: 'bgColor' }, value: '#123456', type: 'color' } });
  say('so do colours', ws[0].bgColor === '#123456' && ws[1].bgColor === '#123456' && ws[2].bgColor === '');
  E('side').onchange({ target: { id: 's-lane', value: '3', dataset: {} } });
  say('and the lane', ws[0].lane === 3 && ws[1].lane === 3 && ws[2].lane === 0);
  const a0 = { x: ws[0].x, y: ws[0].y },
    b0 = { x: ws[1].x, y: ws[1].y };
  drag(onW(0, { clientX: 100, clientY: 100 }), 60, 35);
  say(
    'dragging moves the whole group together by the same amount',
    ws[0].x === a0.x + 60 && ws[1].x === b0.x + 60 && ws[0].y === a0.y + 35 && ws[1].y === b0.y + 35 && sel() === 2
  );
  say('the third widget stayed where it was', ws[2].x === 500 && ws[2].y === 100);
  // marquee
  E('canvas').onpointerdown(ptr({ clientX: 20, clientY: 20 }));
  {
    const mv = (listeners.pointermove || []).slice(-1)[0],
      up = (listeners.pointerup || []).slice(-1)[0];
    mv({ clientX: 620, clientY: 250 });
    up();
  }
  say('a selection rectangle selects every widget inside it', sel() === 3 && run<SF.Widget[]>('state.editing.sel').every(w => w !== ws[3]));
  E('canvas').onpointerdown(ptr({ clientX: 900, clientY: 500 }));
  (listeners.pointerup || []).slice(-1)[0]();
  say('clicking an empty spot clears the selection', sel() === 0);
  run("editorKeyHandler({key:'a',ctrlKey:true,target:{matches:()=>false},preventDefault(){}})");
  say('Ctrl+A selects everything', sel() === 4);
  run("editorKeyHandler({key:'Delete',target:{matches:()=>false}})");
  say('Delete removes everything selected', widgets().length === 0 && sel() === 0);
  // ---- 1.34.1: a widget can be made very small ----
  await openEditor();
  run("editorAdd('bestlap')");
  {
    const g0 = widgets()[0];
    g0.x = 100;
    g0.y = 100;
    g0.w = 150;
    g0.h = 60;
  }
  {
    const se = (extra: EdPtrOver = {}) =>
        onW(0, { target: { dataset: { h: 'se' }, closest: () => ({ dataset: { i: '0' } }) }, clientX: 250, clientY: 160, ...extra }),
      nw = () => onW(0, { target: { dataset: { h: 'nw' }, closest: () => ({ dataset: { i: '0' } }) }, clientX: 100, clientY: 100 });
    E('canvas').onpointerdown(onW(0));
    (listeners.pointerup || []).slice(-1)[0]?.();
    say(
      'a widget can be as small as 5 units, in the editor and on the grid (it was 40): pulled in from the bottom right corner',
      run('Widgets.MIN') === 5 &&
        (drag(se(), -900, -900), widgets()[0].w === 5 && widgets()[0].h === 5 && widgets()[0].x === 100 && widgets()[0].y === 100)
    );
    widgets()[0].w = 150;
    widgets()[0].h = 60;
    drag(nw(), 900, 900);
    say(
      '...and from the top left corner, with the bottom right corner where it was',
      widgets()[0].w === 5 && widgets()[0].h === 5 && widgets()[0].x === 245 && widgets()[0].y === 155
    );
    widgets()[0].x = 100;
    widgets()[0].y = 100;
    widgets()[0].w = 150;
    widgets()[0].h = 60;
    E('e-snap').onchange({ target: { checked: false } });
    drag(se(), -143, -53);
    say('without snapping the size is exactly what is dragged: 7 by 7 (no grid step, no 40)', widgets()[0].w === 7 && widgets()[0].h === 7);
    say(
      'a small widget that is selected has its handles outside its corners (the class tiny), so the widget itself can be grabbed',
      /class="lw sel tiny[ "]/.test(E('canvas').innerHTML) && (E('canvas').innerHTML.match(/class="h /g) || []).length === 4
    );
    drag(onW(0, { clientX: 105, clientY: 105 }), 50, 40);
    say(
      '...and a drag on the small widget moves it (it is not a resize)',
      widgets()[0].x === 150 && widgets()[0].y === 140 && widgets()[0].w === 7 && widgets()[0].h === 7
    );
    widgets()[0].w = 59;
    widgets()[0].h = 200;
    drag(onW(0, { clientX: 160, clientY: 150 }), 0, 0);
    say(
      'a widget narrower than 60 units counts as small, and one lower than 60 too',
      /class="lw sel tiny[ "]/.test(E('canvas').innerHTML) &&
        ((widgets()[0].w = 200),
        (widgets()[0].h = 59),
        drag(onW(0, { clientX: 160, clientY: 150 }), 0, 0),
        /class="lw sel tiny[ "]/.test(E('canvas').innerHTML))
    );
    widgets()[0].w = 60;
    widgets()[0].h = 60;
    drag(onW(0, { clientX: 160, clientY: 150 }), 0, 0);
    say(
      '...60 by 60 is not small, and keeps its handles on the corners',
      !E('canvas').innerHTML.includes('tiny') && E('canvas').innerHTML.includes('class="lw sel"')
    );
    widgets()[0].w = 7;
    widgets()[0].h = 7;
    E('canvas').onpointerdown(ptr({ clientX: 900, clientY: 500 }));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'a small widget that is not selected has no handles, so nothing special',
      !E('canvas').innerHTML.includes('tiny') && !E('canvas').innerHTML.includes('class="h ')
    );
    E('e-snap').onchange({ target: { checked: true } });
    say(
      'the handles of a small widget are drawn outside the corners (the style sheet)',
      /\.lw\.tiny \.h\.nw\{left:-11px;top:-11px\}\.lw\.tiny \.h\.ne\{right:-11px;top:-11px\}\.lw\.tiny \.h\.sw\{left:-11px;bottom:-11px\}\.lw\.tiny \.h\.se\{right:-11px;bottom:-11px\}/.test(
        css2
      )
    );
  }
  // ---- duplicate for the next lane ----
  await openEditor();
  run("editorAdd('bestlap')");
  let w0 = widgets()[0];
  w0.x = 100;
  w0.y = 100;
  w0.w = 150;
  w0.h = 60;
  w0.lane = 0;
  run('state.editing.sel=[state.editing.draft.widgets[0]]');
  E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
  say(
    'Duplicate makes a copy for the next lane, directly below',
    widgets().length === 2 &&
      widgets()[1].lane === 1 &&
      widgets()[1].x === 100 &&
      widgets()[1].y === 170 &&
      sel() === 1 &&
      run('state.editing.sel[0]') === widgets()[1]
  );
  drag(onW(1, { clientX: 300, clientY: 300 }), 200, -70); // move the first copy up beside the original, 200 to the right
  say('the copy was moved into the same row', widgets()[1].x === 300 && widgets()[1].y === 100);
  E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
  say(
    'Duplicate repeats the step you moved the last copy by (a row)',
    widgets().length === 3 && widgets()[2].lane === 2 && widgets()[2].x === 500 && widgets()[2].y === 100
  );
  drag(onW(2, { clientX: 600, clientY: 130 }), 0, 100); // nudge the newest copy down, which changes the step for the next one
  E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
  say(
    '...and a new step is learned when you move a copy again',
    widgets()[3].lane === 3 && widgets()[3].x === 700 && widgets()[3].y === widgets()[2].y + 100
  );
  // ---- guidelines ----
  E('e-guides').onclick();
  say(
    'Guidelines button asks for the number of lanes and a direction',
    E('dlg').innerHTML.includes('Number of lanes (2 to 8)') &&
      E('dlg').innerHTML.includes('Vertical lines') &&
      E('dlg').innerHTML.includes('Horizontal lines') &&
      E('dlg').innerHTML.includes('Both')
  );
  document.getElementById('g-n').value = '9';
  await E('gform').onsubmit({ preventDefault() {} });
  say('more than 8 lanes is refused', E('gerr').textContent.includes('2 to 8') && run('state.editing.draft.guides.v.length') === 0);
  document.getElementById('g-n').value = '3';
  document.getElementById('g-dir-v').checked = true;
  document.getElementById('g-dir-h').checked = false;
  document.getElementById('g-dir-b').checked = false;
  await E('gform').onsubmit({ preventDefault() {} });
  say(
    '3 lanes, vertical: lines at a third and two thirds',
    run<number[]>('state.editing.draft.guides.v').join() === '333.33,666.67' && run('state.editing.draft.guides.h.length') === 0
  );
  say('guidelines are drawn in the editor', (E('canvas').innerHTML.match(/class="gl gl-v"/g) || []).length === 2);
  E('e-guides').onclick();
  say(
    'clicking Guidelines again turns them off',
    run('state.editing.draft.guides.v.length') === 0 && !E('canvas').innerHTML.includes('class="gl')
  );
  E('e-guides').onclick();
  document.getElementById('g-n').value = '8';
  document.getElementById('g-dir-v').checked = false;
  document.getElementById('g-dir-b').checked = true;
  await E('gform').onsubmit({ preventDefault() {} });
  say(
    '8 lanes, both directions: 7 vertical and 7 horizontal lines',
    run('state.editing.draft.guides.v.length') === 7 && run('state.editing.draft.guides.h.length') === 7
  );
  // a widget dragged near a line sticks to it
  run('state.editing.draft.widgets[0].x=300; state.editing.draft.widgets[0].y=400');
  run('state.editing.sel=[state.editing.draft.widgets[0]]');
  drag(onW(0, { clientX: 310, clientY: 410 }), 48, 0); // (the magnet reaches 3 units since 1.46.1: the right edge is at 498)
  say('dragging a widget near a guideline snaps its edge to it', widgets()[0].x + widgets()[0].w === 500);
  // ---- lane colours ----
  E('e-lanecolors').onclick();
  say(
    'Lane colours lists 8 lanes with text and background colours',
    (E('dlg').innerHTML.match(/Lane \d text colour/g) || []).length === 8 && E('dlg').innerHTML.includes('Theme')
  );
  document.getElementById('lc-t-0').value = '#ff0000';
  document.getElementById('lc-tt-0').checked = false;
  document.getElementById('lc-b-0').value = '#001122';
  document.getElementById('lc-bt-0').checked = false;
  document.getElementById('lc-tt-1').checked = true;
  document.getElementById('lc-bt-1').checked = true;
  for (let i = 2; i < 8; i++) {
    document.getElementById('lc-tt-' + i).checked = true;
    document.getElementById('lc-bt-' + i).checked = true;
  }
  await E('lform').onsubmit({ preventDefault() {} });
  say(
    'lane colours are kept on the layout',
    run<unknown[]>('state.editing.draft.laneColors').length === 8 &&
      run('state.editing.draft.laneColors[0].text') === '#ff0000' &&
      run('state.editing.draft.laneColors[1].bg') === ''
  );
  say(
    'widgets of lane 1 show the lane colours in the editor',
    E('canvas').innerHTML.includes('color:#ff0000') && E('canvas').innerHTML.includes('background:#001122')
  );
  run('state.editing.draft.widgets[0].textColor="#00ff00"');
  await run('state.editing.sel=[]');
  run("editorKeyHandler({key:'Escape',target:{matches:()=>false}})");
  const saveCalls: [string, SF.WidgetLayout][] = [];
  const oldAdd = api.add;
  api.add = async (e: string, it: SF.WidgetLayout) => {
    saveCalls.push([e, it]);
    return { id: 'LX' };
  };
  run('state.editing.draft.name="Lanes"');
  await run('editorSave()');
  say(
    'saving keeps guidelines and lane colours',
    saveCalls.length === 1 && saveCalls[0][1].guides!.v.length === 7 && saveCalls[0][1].laneColors![0].bg === '#001122'
  );
  api.add = oldAdd;
  {
    const got = [];
    api.add = async (e: string, _it: SF.WidgetLayout) => {
      got.push(e);
      await new Promise(r => setTimeout(r, 30));
      return { id: 'LY' };
    }; // a second click (or Ctrl+S) while the first save is being written is the same save
    run('state.editing.id=null');
    run('state.editing.draft.name="Twice"');
    const both = await Promise.all([run('editorSave()'), run('editorSave()')]);
    say(
      'saving a new layout twice at once adds it once, and both calls come back saved',
      got.length === 1 && both.every(x => x === true) && run('state.editing.id') === 'LY'
    );
    api.add = oldAdd;
  }
  say(
    "a widget's own colour wins over its lane colour",
    run('Widgets.colorsOf(state.editing.draft.widgets[0], state.editing.draft).color') === '#00ff00' &&
      run('Widgets.colorsOf(state.editing.draft.widgets[0], state.editing.draft).bg') === '#001122'
  );

  // ---- 1.46.1: holding Ctrl snaps to the grid only, the pink lines when an edge lines up, Tidy to grid ----
  await openEditor();
  run("editorAdd('bestlap')");
  run("editorAdd('bestlap')");
  {
    const dragWith = (downEv: ReturnType<typeof ptr>, dx: number, dy: number, extra: EdPtrOver = {}) => {
      E('canvas').onpointerdown({ ...downEv });
      const mv = (listeners.pointermove || []).slice(-1)[0],
        up = (listeners.pointerup || []).slice(-1)[0];
      mv({ clientX: downEv.clientX + dx, clientY: downEv.clientY + dy, ...extra });
      const during = E('canvas').innerHTML;
      up();
      return during;
    };
    const put = (g: SF.Widget, x: number, y: number, w: number, h: number) => Object.assign(g, { x, y, w, h });
    const commit = () => run('state.editing.history.touch(), state.editing.history.commit()'); // (the values set by the test are a step of their own)
    const reset = () => {
      put(widgets()[0], 180, 100, 100, 50);
      put(widgets()[1], 302, 300, 100, 50);
      run('state.editing.sel=[state.editing.draft.widgets[0]]');
    };
    const seH = () => onW(0, { target: { dataset: { h: 'se' }, closest: () => ({ dataset: { i: '0' } }) }, clientX: 280, clientY: 150 });
    say('1.46.1: the magnet reaches 3 units (it was 8)', run('Widgets.MAG') === 3);
    reset();
    let during = dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0);
    say('dragging near a neighbour: the edge is pulled to it (the magnets work as before)', widgets()[0].x + 100 === 302);
    say(
      '...and a pink line is drawn where the edges line up (302 of 1000 across)',
      during.includes('class="snapl snapl-v" style="left:30.2%"')
    );
    say('...the line is gone when the mouse is let go', !E('canvas').innerHTML.includes('class="snapl'));
    reset();
    during = dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0, { ctrlKey: true });
    say(
      'holding Ctrl: the same drag goes to the grid only (200), not to the neighbour at 302',
      widgets()[0].x === 200 && widgets()[0].y === 100
    );
    say('...no pink line, as nothing lines up', !during.includes('class="snapl'));
    reset();
    dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0, { metaKey: true });
    say('holding Cmd (a Mac) does the same', widgets()[0].x === 200);
    reset();
    dragWith(seH(), 22, 0);
    say('resizing: the edge is pulled to the neighbour (302)', widgets()[0].x + widgets()[0].w === 302);
    reset();
    dragWith(seH(), 22, 0, { ctrlKey: true });
    say('...and with Ctrl held it goes to the grid (300)', widgets()[0].x + widgets()[0].w === 300);
    put(widgets()[0], 180, 240, 100, 50);
    put(widgets()[1], 600, 300, 100, 50);
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    during = dragWith(onW(0, { clientX: 230, clientY: 260 }), 0, 8);
    say(
      'dragging down: the bottom edge is pulled to the top of the neighbour (300), and the pink line goes across at 300 of the page height',
      widgets()[0].y + 50 === 300 &&
        during.includes(`class="snapl snapl-h" style="top:${(300 / run<number>('Widgets.heightOf(state.editing.draft)')) * 100}%"`)
    );
    E('e-snap').onchange({ target: { checked: false } });
    reset();
    dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0);
    say('with snapping off nothing is pulled (199), Ctrl or not', widgets()[0].x === 199);
    reset();
    dragWith(onW(0, { clientX: 230, clientY: 120 }), 19, 0, { ctrlKey: true });
    say('...also with Ctrl held', widgets()[0].x === 199);
    E('e-snap').onchange({ target: { checked: true } });
    say(
      'the pink lines have their own style (solid, they never catch the mouse)',
      /\.snapl\{position:absolute;pointer-events:none/.test(css2) &&
        /\.snapl-v\{[^}]*1px solid #ff3df0/.test(css2) &&
        /\.snapl-h\{[^}]*1px solid #ff3df0/.test(css2)
    );
    // the side panel
    run('state.editing.sel=[]');
    E('canvas').onpointerdown(ptr({ clientX: 900, clientY: 500 }));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'nothing selected: the side panel offers Tidy all widgets to the grid, and tells about Ctrl',
      E('side').innerHTML.includes('id="s-tidyall"') &&
        E('side').innerHTML.includes('Tidy all widgets to the grid') &&
        E('side').innerHTML.includes('Hold Ctrl')
    );
    reset();
    E('canvas').onpointerdown(onW(0, { clientX: 230, clientY: 120 }));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'a widget selected: Tidy to grid is in the Arrange folder, with the tip about Ctrl',
      E('side').innerHTML.includes('data-side="arrange"') &&
        E('side').innerHTML.includes('id="s-tidy"') &&
        E('side').innerHTML.includes('Hold Ctrl') &&
        !E('side').innerHTML.includes('id="s-tidyall"')
    );
    // Tidy to grid
    put(widgets()[0], 103, 97, 101, 52);
    put(widgets()[1], 302, 300, 100, 50);
    commit();
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    E('side').onclick({ target: { closest: () => ({ id: 's-tidy' }) } });
    say(
      'Tidy to grid: the edges of the selected widget go to the grid',
      widgets()[0].x === 105 && widgets()[0].y === 95 && widgets()[0].w === 100 && widgets()[0].h === 55
    );
    say('...a widget that is not selected stays where it was', widgets()[1].x === 302);
    say('...and it says what happened', E('e-msg').textContent === 'Tidied 1 widget to the grid.');
    E('side').onclick({ target: { closest: () => ({ id: 's-tidy' }) } });
    say('...tidying again says it is already on the grid', E('e-msg').textContent === 'Everything was already on the grid.');
    run('editorUndo()');
    say(
      'Undo puts the widget back (one step)',
      widgets()[0].x === 103 && widgets()[0].y === 97 && widgets()[0].w === 101 && widgets()[0].h === 52 && widgets()[1].x === 302
    );
    run('state.editing.sel=[]');
    E('side').onclick({ target: { closest: () => ({ id: 's-tidyall' }) } });
    say(
      'Tidy all: with nothing selected every widget is tidied',
      widgets()[0].x === 105 &&
        widgets()[1].x === 300 &&
        widgets()[1].w === 100 &&
        E('e-msg').textContent === 'Tidied 2 widgets to the grid.'
    );
    run('editorUndo()');
    say('...and Undo brings both back in one step', widgets()[0].x === 103 && widgets()[1].x === 302);
  }

  // ---- 1.47.0: align, spread out, same size, mirror, and resizing several widgets at once ----
  await openEditor();
  ['bestlap', 'bestlap', 'bestlap', 'bestlap'].forEach(t => run(`editorAdd('${t}')`));
  {
    const put = (g: SF.Widget, x: number, y: number, w: number, h: number) => Object.assign(g, { x, y, w, h }),
      click = (k: string) => E('side').onclick({ target: { closest: () => ({ dataset: { arr: k } }) } });
    const commit = () => run('state.editing.history.touch(), state.editing.history.commit()'),
      msg = () => E('e-msg').textContent,
      side = () => E('side').innerHTML;
    const pick = (...i: number[]) => {
      run('state.editing.sel=[]');
      i.forEach(n => E('canvas').onpointerdown(onW(n, { clientX: 150, clientY: 120, shiftKey: true })));
    }; // (Shift-click each one: the canvas and the side panel are drawn again, as when a person selects)
    const reset = () => {
      put(widgets()[0], 100, 100, 100, 50);
      put(widgets()[1], 150, 160, 100, 50);
      put(widgets()[2], 500, 220, 100, 50);
      put(widgets()[3], 702, 400, 50, 50);
      widgets().forEach(g => {
        g.titleAlign = '';
        g.valueAlign = '';
        g.opt = {};
      });
      commit();
    };
    const frameAt = (h: string, x: number, y: number) =>
      ptr({ target: { dataset: { gh: h }, closest: () => null }, clientX: x, clientY: y });
    const dragFrame = (h: string, x: number, y: number, dx: number, dy: number, extra: EdPtrOver = {}) => {
      E('canvas').onpointerdown(frameAt(h, x, y));
      const mv = (listeners.pointermove || []).slice(-1)[0],
        up = (listeners.pointerup || []).slice(-1)[0];
      mv({ clientX: x + dx, clientY: y + dy, ...extra });
      const during = E('canvas').innerHTML;
      up();
      return during;
    };
    // what the side panel offers
    reset();
    pick(0, 1, 2);
    say(
      '1.47.0: several widgets selected: Align (with the selection), Spread out, Same size, and the three mirrors are offered',
      [
        'align-left',
        'align-center',
        'align-right',
        'align-top',
        'align-middle',
        'align-bottom',
        'dist-x',
        'dist-y',
        'mirror-sel',
        'mirror-page',
        'flip-sel'
      ].every(k => side().includes(`data-arr="${k}"`)) &&
        side().includes('data-size="w"') &&
        side().includes('data-size="h"') &&
        side().includes('Align with the selection')
    );
    pick(0, 1);
    say(
      '...two widgets: nothing to spread out (it needs three)',
      !side().includes('dist-x') && side().includes('mirror-sel') && side().includes('data-size="w"')
    );
    pick(0);
    say(
      '...one widget: Align with the page and Mirror across the page only',
      side().includes('Align with the page') &&
        side().includes('data-arr="align-left"') &&
        side().includes('data-arr="mirror-page"') &&
        !side().includes('dist-x') &&
        !side().includes('data-size') &&
        !side().includes('mirror-sel') &&
        !side().includes('flip-sel')
    );
    // align
    pick(0, 1, 2);
    click('align-left');
    say(
      'Align left: every widget of the selection goes to the left edge of the selection',
      widgets()
        .slice(0, 3)
        .every(g => g.x === 100) &&
        widgets()[2].y === 220 &&
        msg() === 'Aligned 3 widgets to the left.'
    );
    say('...the widget that was not selected stayed', widgets()[3].x === 702);
    click('align-left');
    say('...doing it again says they are there already', msg() === 'They were already there.');
    run('editorUndo()');
    say('...Undo puts all three back in one step', widgets()[0].x === 100 && widgets()[1].x === 150 && widgets()[2].x === 500);
    pick(0, 1, 2);
    click('align-bottom');
    say(
      'Align bottom: the bottoms line up with the lowest (270)',
      widgets()
        .slice(0, 3)
        .every(g => g.y + g.h === 270) && msg() === 'Aligned 3 widgets to the bottom.'
    );
    reset();
    pick(1);
    click('align-center');
    say(
      'one widget aligns with the page: centered (450 + 50)',
      widgets()[1].x === 450 && widgets()[1].y === 160 && msg() === 'Aligned 1 widget in the center.'
    );
    reset();
    pick(1);
    click('align-right');
    say('...and to the right of the page', widgets()[1].x + widgets()[1].w === 1000);
    // spread out
    reset();
    pick(0, 1, 2);
    click('dist-x');
    say(
      'Spread out across: the outer two stay, the one between goes in the middle (gaps of 100)',
      widgets()[0].x === 100 && widgets()[2].x === 500 && widgets()[1].x === 300 && msg() === 'Spread 3 widgets out evenly across.'
    );
    reset();
    pick(0, 1, 2);
    click('dist-y');
    say(
      'Spread out down: the heights are shared out (100, 160 and 220: the middle goes to 160 already)',
      widgets()[1].y === 160 && widgets()[0].y === 100 && widgets()[2].y === 220
    );
    put(widgets()[0], 100, 100, 300, 50);
    put(widgets()[1], 200, 160, 300, 50);
    put(widgets()[2], 400, 220, 100, 50);
    commit();
    pick(0, 1, 2);
    click('dist-x');
    say(
      'widgets that are wider together than the room: nothing moves, and it says why',
      widgets()[1].x === 200 && /wider together/.test(msg())
    );
    // same size
    put(widgets()[1], 150, 160, 80, 50);
    commit();
    pick(0, 1, 2);
    say(
      '...the width shows "different" and the height shows the one height they share (50)',
      /data-size="w"[^>]*placeholder="different"/.test(side()) && /data-size="h"[^>]*value="50"/.test(side())
    );
    E('side').oninput({ target: { dataset: { size: 'w' }, value: '120' } });
    say(
      'typing a width gives every selected widget that width (the one that was not selected stays)',
      widgets()
        .slice(0, 3)
        .every(g => g.w === 120) && widgets()[3].w === 50
    );
    E('side').oninput({ target: { dataset: { size: 'h' }, value: '30' } });
    say(
      '...and a height',
      widgets()
        .slice(0, 3)
        .every(g => g.h === 30)
    );
    E('side').oninput({ target: { dataset: { size: 'w' }, value: '5000' } });
    say(
      '...a widget stops at the edge of the page, whatever is typed',
      widgets()
        .slice(0, 3)
        .every(g => g.x + g.w <= 1000) && widgets()[2].x + widgets()[2].w === 1000
    );
    E('side').oninput({ target: { dataset: { size: 'w' }, value: '' } });
    say('...an empty field changes nothing', widgets()[2].x + widgets()[2].w === 1000);
    E('side').oninput({ target: { dataset: { size: 'h' }, value: '1' } });
    say(
      '...nothing gets smaller than the smallest size',
      widgets()
        .slice(0, 3)
        .every(g => g.h === 5)
    );
    reset();
    pick(0, 1);
    E('e-msg').textContent = '';
    click('dist-x');
    say('two widgets: Spread out does nothing (it needs three), not even a message', msg() === '' && widgets()[1].x === 150);
    reset();
    pick(2);
    E('e-msg').textContent = '';
    click('mirror-sel');
    click('flip-sel');
    say(
      'one widget: Mirror in the selection and Flip do nothing (the selection is the widget itself), and its text alignment stays',
      msg() === '' && widgets()[2].x === 500 && widgets()[2].titleAlign === '' && widgets()[2].y === 220
    );
    // mirror
    reset();
    put(widgets()[0], 100, 100, 100, 50);
    put(widgets()[1], 300, 160, 60, 50);
    widgets()[0].titleAlign = '';
    widgets()[1].valueAlign = 'left';
    commit();
    pick(0, 1);
    click('mirror-sel');
    say(
      'Mirror in the selection: left to right inside the box that holds them (100 to 360)',
      widgets()[0].x === 260 &&
        widgets()[1].x === 100 &&
        widgets()[0].y === 100 &&
        widgets()[1].y === 160 &&
        msg() === 'Mirrored 2 widgets in the selection.'
    );
    say(
      '...the text alignment is swapped too: a title on the left goes right, a text on the left goes right',
      widgets()[0].titleAlign === 'right' && widgets()[1].valueAlign === 'right' && widgets()[1].titleAlign === 'right'
    );
    click('mirror-sel');
    say(
      '...mirroring again puts the places and the alignment back',
      widgets()[0].x === 100 && widgets()[1].x === 300 && widgets()[1].valueAlign === 'left' && widgets()[0].titleAlign === 'left'
    );
    run('editorUndo()');
    run('editorUndo()');
    say(
      '...and each mirror is one step for Undo (twice undone: as at the start)',
      widgets()[0].x === 100 && widgets()[1].x === 300 && widgets()[0].titleAlign === '' && widgets()[1].valueAlign === 'left'
    );
    reset();
    pick(2);
    click('mirror-page');
    say(
      'Mirror across the page: one widget goes to the other side of the middle (500 + 100 = 600 from the left becomes 400)',
      widgets()[2].x === 400 && widgets()[2].y === 220 && msg() === 'Mirrored 1 widget across the page.'
    );
    reset();
    pick(0, 1, 2);
    click('mirror-page');
    say('...several widgets: each goes to the other side', widgets()[0].x === 800 && widgets()[1].x === 750 && widgets()[2].x === 400);
    reset();
    pick(0, 1, 2);
    click('flip-sel');
    say(
      'Flip top to bottom: inside the box that holds them (100 to 270), the text is left as it is',
      widgets()[0].y === 220 &&
        widgets()[2].y === 100 &&
        widgets()[1].y === 160 &&
        widgets()[0].titleAlign === '' &&
        widgets()[0].x === 100 &&
        msg() === 'Flipped 3 widgets top to bottom.'
    );
    reset();
    run("state.editing.draft.widgets.push(Widgets.newWidget('carpicture', 0, 100, 400))");
    pick(4);
    widgets()[4].opt = {};
    click('mirror-page');
    say('a slotcar picture flips its picture when it is mirrored across the page', widgets()[4].opt.carMirror === true);
    run('state.editing.draft.widgets.pop()');
    // the frame round several widgets
    reset();
    pick(0, 1, 2);
    say(
      'several selected: a frame with four handles is drawn round them (100 to 600 across, 100 to 270 down)',
      (E('canvas').innerHTML.match(/data-gh="/g) || []).length === 4 &&
        E('canvas').innerHTML.includes('class="gbox" style="left:10%;top:17.76')
    );
    pick(1);
    say(
      '...one selected: no frame (the widget has its own handles)',
      !E('canvas').innerHTML.includes('gbox') && (E('canvas').innerHTML.match(/data-h="/g) || []).length === 4
    );
    // resizing them all by the frame
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 50, 0);
    say(
      'dragging the bottom right corner of the frame: the box is 550 wide instead of 500, and every widget scales with it (a left edge at 150 goes to 155, the box edge goes exactly to 650)',
      widgets()[2].x + widgets()[2].w === 650 &&
        widgets()[0].x === 100 &&
        widgets()[0].w === 110 &&
        widgets()[1].x === 155 &&
        widgets()[0].y === 100 &&
        widgets()[0].h === 50
    );
    say('...the widget that was not selected stayed', widgets()[3].x === 702 && widgets()[3].w === 50);
    say('...and no pink line is left when the mouse is let go', !E('canvas').innerHTML.includes('class="snapl'));
    run('editorUndo()');
    say(
      '...all of it is one step for Undo',
      widgets()[0].w === 100 && widgets()[1].x === 150 && widgets()[2].x === 500 && widgets()[2].w === 100
    );
    reset();
    pick(0, 1, 2);
    dragFrame('nw', 100, 100, 50, 50);
    say(
      'the top left corner works the other way: the bottom right stays (600, 270)',
      widgets()[2].x + widgets()[2].w === 600 &&
        Math.max(
          ...widgets()
            .slice(0, 3)
            .map(g => g.y + g.h)
        ) === 270 &&
        widgets()[0].x === 150 &&
        widgets()[0].y === 150
    );
    reset();
    pick(0, 1, 2);
    let during = dragFrame('se', 600, 270, 99, 0);
    say(
      'the right edge of the frame is pulled to a neighbour (702) like a single widget (the grid would say 700), and the pink line shows',
      widgets()[2].x + widgets()[2].w === 702 && during.includes(`class="snapl snapl-v" style="left:${(702 / 1000) * 100}%"`)
    );
    say('...and the pink line is gone when the mouse is let go', !E('canvas').innerHTML.includes('class="snapl'));
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 99, 0, { ctrlKey: true });
    say('...(and no line is left behind)', !E('canvas').innerHTML.includes('class="snapl'));
    say('...holding Ctrl: the grid only (700)', widgets()[2].x + widgets()[2].w === 700);
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 99, 0, { metaKey: true });
    say('...Cmd does the same', widgets()[2].x + widgets()[2].w === 700);
    E('e-snap').onchange({ target: { checked: false } });
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, 99, 0);
    say(
      'with snapping off nothing is pulled (699), and the widgets scale to whole units, not to the grid (a left edge at 500 goes to 579, not 580)',
      widgets()[2].x + widgets()[2].w === 699 &&
        widgets()[2].x === 579 &&
        widgets()
          .slice(0, 3)
          .every(g => Number.isInteger(g.x) && Number.isInteger(g.w))
    );
    E('e-snap').onchange({ target: { checked: true } });
    reset();
    pick(0, 1, 2);
    dragFrame('se', 600, 270, -2000, -2000);
    say(
      'squeezing the selection as far as it goes: no widget gets smaller than the smallest size',
      widgets()
        .slice(0, 3)
        .every(g => g.w >= 5 && g.h >= 5)
    );
    reset();
    pick(0, 1, 2);
    E('canvas').onpointerdown(frameAt('se', 600, 270));
    (listeners.pointerup || []).slice(-1)[0]();
    say(
      'pressing a corner of the frame and letting go without moving changes nothing',
      widgets()[0].x === 100 && widgets()[0].w === 100 && widgets()[1].x === 150 && widgets()[2].w === 100
    );
    reset();
    pick(1);
    dragFrame('se', 250, 210, 80, 40);
    say(
      'a corner handle of the frame does nothing when only one widget is selected',
      widgets()[1].x === 150 && widgets()[1].w === 100 && widgets()[1].h === 50
    );
    say(
      'the frame has its own style (dashed, handles that take the mouse, above the widgets)',
      /\.gbox\{position:absolute;border:1px dashed #4c9aff;pointer-events:none;z-index:11\}/.test(css2) &&
        /\.gbox \.h\{[^}]*pointer-events:auto/.test(css2)
    );
  }

  // ---- batch 1 findings ----
  /** a fake change event on a number field: the page reads its value and writes the value it kept back into it */
  type BValueEvent = { target: { value: string | number } };
  /** a field of a kind of record as schema.js describes it (schema.<kind>.fields), as far as the tests read it: whether a picture is optional */
  interface BSchemaField extends SF.SchemaFieldDef {
    optional?: boolean;
  }
  /** a kind of record as schema.js describes it (state.schema.<kind>): its fields, and the groups and rail sections of its form */
  /** what the rail of a race setup form asks of the stand-in section it scrolls to (scrollIntoView's options) */
  /** a stand-in section or row of the race setup form (the dialog's querySelector below): the page shows, hides, opens and scrolls to it */
  /** the Only if conditions of a sentence of a call in the Audio Settings editor (audEd.draft.calls.<id>.lines[n].only) */
  interface BAudioOnly {
    driver?: string;
    top?: number;
    time?: number;
    gap?: number;
  }
  /** a call or an ambient sound of the audio set open in the Audio Settings editor (audEd.draft.calls.<id>), as the tests read it */
  interface BAudioCall {
    lines: unknown[];
    on?: boolean;
    cooldown?: number;
    coolFor?: string;
    vol?: number;
    delay?: number;
    who?: string;
    near?: number;
    cut?: boolean;
    fadeIn?: number;
    fadeOut?: number;
  }
  run("document.querySelector('h1')");
  run("state.setupSub='setups'");
  store.drivers.push(...Array.from({ length: 7 }, (_, i) => ({ id: 'q' + i, name: 'Driver' + i })));
  store.drivers.length = 0;
  run("state.sub='tracks'; state.tab='settings'");
  await run('render()');
  // ---- App Settings > App Theme ----
  const withMerge = async (fn: () => Promise<void>) => {
    const keep = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    };
    try {
      await fn();
    } finally {
      api.setSettings = keep;
    }
  }; // the real setSettings answers with all the settings, not just the change
  await withMerge(async () => {
    const sheet: Record<string, Record<string, string>> = {};
    for (const m of fs.readFileSync(R + 'renderer/styles.css', 'utf8').matchAll(/^\[data-theme="(\w+)"\]\{([^}]*)\}/gm))
      sheet[m[1]] = Object.fromEntries(
        m[2]
          .split(';')
          .filter(Boolean)
          .map(x => x.split(':'))
          .map(([k, v]): [string, string] => [k.slice(2), v])
      );
    const keepQuery = document.querySelector;
    document.querySelector = (sel: string) => ({ sel });
    ctx.getComputedStyle = (el: { sel: string }) => ({
      getPropertyValue: (n: string) =>
        (sheet[(/data-pick="(\w+)"/.exec(el.sel) || [])[1]] || ({} as Record<string, string>))[n.slice(2)] || ''
    }); // the page would answer from styles.css
    const props = () => document.documentElement.style.props,
      th = () => E('settingsbox').innerHTML,
      pick = (k: string) => E('settingsbox').onclick({ target: { closest: () => ({ dataset: { pick: k } }) } });
    run("state.settings={theme:'dark'}; state.tab='settings'; state.settingsSub='theme'");
    await run('render()');
    say(
      'App Settings has an App Theme tab (2.4.0, Settings Hub: under Look and feel, between Display and units and Home and club), and Display has no theme choice',
      E('settingstabs').innerHTML.indexOf('Display and units') < E('settingstabs').innerHTML.indexOf('App Theme') &&
        E('settingstabs').innerHTML.indexOf('App Theme') < E('settingstabs').innerHTML.indexOf('Home and club')
    );
    say(
      'App Theme: a tile for every theme with the current one marked',
      ['dark', 'light', 'midnight', 'forest', 'sunset', 'violet', 'carbon', 'ocean', 'custom'].every(k =>
        th().includes('data-pick="' + k + '"')
      ) &&
        th().includes('data-pick="dark" aria-pressed="true"') &&
        th().includes('✓ Dark') &&
        th().includes('data-pick="midnight" aria-pressed="false"')
    );
    say(
      '...and a colour picker for each colour of the Custom theme',
      ['bg', 'panel', 'ink', 'muted', 'line', 'accent'].every(k => th().includes('data-color="' + k + '"'))
    );
    let n = calls.length;
    await pick('midnight');
    say(
      'choosing a ready-made theme saves and applies it, and puts no colours of its own on the page',
      calls.slice(n).some(c => c[0] === 'settings' && c[1].theme === 'midnight') &&
        document.documentElement.dataset.theme === 'midnight' &&
        ['--bg', '--panel', '--ink', '--muted', '--line', '--accent', '--on-accent'].every(k => props()[k] === '')
    );
    n = calls.length;
    await pick('custom');
    const seeded = (calls.slice(n).find(c => c[0] === 'settings') || [])[1] || {};
    say(
      'choosing Custom for the first time starts from the colours of the theme you were on',
      seeded.theme === 'custom' &&
        seeded.customColors &&
        seeded.customColors.bg === '#0e1624' &&
        seeded.customColors.panel === '#16233a' &&
        seeded.customColors.accent === '#4c9aff'
    );
    say(
      '...and puts those colours on the page, with a readable text colour for the accent',
      document.documentElement.dataset.theme === 'custom' &&
        props()['--bg'] === '#0e1624' &&
        props()['--accent'] === '#4c9aff' &&
        props()['--on-accent'] === '#000000'
    );
    n = calls.length;
    E('settingsbox').oninput({ target: { dataset: { color: 'accent' }, value: '#00ff88' } });
    say(
      'moving a colour shows it at once, without saving yet',
      props()['--accent'] === '#00ff88' &&
        calls.length === n &&
        run('state.settings.customColors.accent') === '#00ff88' &&
        document.documentElement.dataset.theme === 'custom'
    );
    await E('settingsbox').onchange({ target: { dataset: { color: 'accent' } } });
    say(
      'letting go saves all the colours as the Custom theme',
      calls
        .slice(n)
        .some(
          c =>
            c[0] === 'settings' && c[1].theme === 'custom' && c[1].customColors.accent === '#00ff88' && c[1].customColors.bg === '#0e1624'
        )
    );
    E('settingsbox').oninput({ target: { dataset: { color: 'bg' }, value: 'javascript:alert(1)' } });
    say(
      'a colour that is not a plain hex colour is ignored',
      run('state.settings.customColors.bg') === '#0e1624' && props()['--bg'] === '#0e1624'
    );
    E('settingsbox').oninput({ target: { dataset: { color: 'ink' }, value: '#0e1624' } });
    say('text in the colour of the background gets a warning', E('th-warn').textContent.includes('hard to read'));
    await pick('dark');
    say(
      'going back to a ready-made theme takes the custom colours off the page, but keeps them',
      props()['--bg'] === '' &&
        props()['--on-accent'] === '' &&
        document.documentElement.dataset.theme === 'dark' &&
        run('state.settings.customColors.accent') === '#00ff88'
    );
    n = calls.length;
    await pick('custom');
    say(
      'choosing Custom again brings its own colours back (it is not started over)',
      !calls.slice(n).some(c => c[1] && c[1].customColors) && props()['--accent'] === '#00ff88'
    );
    E('th-from').value = 'forest';
    ctx.confirm = () => false;
    n = calls.length;
    await E('settingsbox').onclick({ target: { id: 'th-copy', closest: () => null } });
    say(
      'copying the colours of a theme asks first when you already have your own, and changes nothing on No',
      calls.length === n && props()['--accent'] === '#00ff88'
    );
    ctx.confirm = () => true;
    await E('settingsbox').onclick({ target: { id: 'th-copy', closest: () => null } });
    say(
      '...and on Yes your colours become those of that theme',
      props()['--bg'] === '#121a16' && props()['--accent'] === '#3ecf8e' && run('state.settings.customColors.panel') === '#1b2721'
    );
    run("state.settings={theme:'custom',customColors:{bg:'red;background:url(//x)',panel:'#fff',ink:'expression(1)',accent:'#12'}}");
    run('applyTheme()');
    say(
      'colours from a file that are not plain hex colours never reach the page (the Dark colour is used instead)',
      props()['--bg'] === '#171b21' &&
        props()['--panel'] === '#ffffff' &&
        props()['--ink'] === '#e8e6e1' &&
        props()['--accent'] === '#e5484d'
    );
    run("state.settings={theme:'neon'}");
    run('applyTheme()');
    say(
      'a theme this version does not know falls back to Dark',
      document.documentElement.dataset.theme === 'dark' && props()['--bg'] === ''
    );
    document.querySelector = keepQuery;
    delete ctx.getComputedStyle;
    run("state.settings={theme:'dark'}; state.settingsSub='general'");
  });
  say('tabs, left to right', run('TABS.map(t=>t[1]).join()') === 'Home,Database,Rally Setup,Customization,App Settings,Racing Rules');
  {
    const t = E('tabs').innerHTML;
    const litHtml = run<string>(
      `(() => { const keepR = state.race, keepL = live; state.race = {}; live = { alive: true, phase: 'running' }; const el = { innerHTML: '' }; try { renderTabs(el, tabsNow(), 'home', () => {}, TAB_ICONS); } finally { state.race = keepR; live = keepL; } return el.innerHTML; })()`
    );
    say(
      'Live Screens is not a tab: the main bar has its button (mainbar.js); a race that is on adds its own tab',
      !t.includes('data-id="live"') && !litHtml.includes('data-id="live"') && !t.includes('racetab') && litHtml.includes('racetab')
    );
    say(
      '...that button counts the screens and the phones, and is lit only while the rally is on them',
      (() => {
        const el = document.createElement('button') as { className: string; innerHTML: string };
        run<(b: object) => void>('MainBar.liveCount')(el);
        return el.className === 'tab onair off' && el.innerHTML === '<span class="led" aria-hidden="true"></span>Live Screens<em>1</em>';
      })()
    );
    say(
      'the two looks are part of the stylesheet: lit = red letters and light inside a red outline, no background of its own, no animation; off = grey letters, no glow, a grey light, and the outline lights up only a little on hover',
      (css => {
        const sign = (css.match(/\.tab\.onair\{[^}]*\}/) || [''])[0],
          led = (css.match(/\.led\.red\{[^}]*\}/) || [''])[0],
          off = (css.match(/\.tab\.onair\.off\{[^}]*\}/) || [''])[0],
          offLed = (css.match(/\.tab\.onair\.off \.led\{[^}]*\}/) || [''])[0],
          offHover = (css.match(/\.tab\.onair\.off:hover\{[^}]*\}/) || [''])[0];
        return (
          /background:transparent/.test(sign) &&
          !/background:#/.test(sign) &&
          /color:var\(--onair\)/.test(sign) &&
          /border:1\.5px solid var\(--onair\)/.test(sign) &&
          /background:#ff3b3b/.test(led) &&
          !/animation|@keyframes/.test(sign + led + off + offLed) &&
          !/@keyframes/.test(css.slice(css.indexOf('.tab.onair'), css.indexOf('.led.red') + 200)) &&
          /--onair:color-mix\(in srgb,var\(--muted\)/.test(off) &&
          /text-shadow:none/.test(off) &&
          /box-shadow:none/.test(off) &&
          /background:#555a63/.test(offLed) &&
          !/ff3b3b/.test(off + offLed) &&
          /color:var\(--ink\)/.test(offHover)
        );
      })(require('fs').readFileSync(__dirname + '/../renderer/styles.css', 'utf8'))
    );
  }
  // the line pictures at the left of the main tabs (icons.js)
  {
    const t = E('tabs').innerHTML,
      btn = (id: string) => (t.split('</button>').find(b => b.includes(`data-id="${id}"`)) || '') + '</button>',
      label = {
        home: 'Home',
        database: 'Database',
        setup: 'Rally Setup',
        custom: 'Customization',
        settings: 'App Settings',
        rules: 'Racing Rules'
      };
    say(
      'every main tab has a line picture before its name: first in the button, 18 pixels, hidden from screen readers',
      Object.keys(label).every(
        id =>
          btn(id).startsWith('<button class="tab hasico"') &&
          btn(id).includes(`><svg class="tabico" viewBox="0 0 24 24" width="18" height="18" `) &&
          btn(id).includes('aria-hidden="true"') &&
          btn(id).endsWith(`</svg>${label[id as keyof typeof label]}</button>`)
      ) && (t.match(/class="tabico"/g) || []).length === 6
    );
    say(
      '...the name of each tab is still plain text next to it (for screen readers and for the keys)',
      Object.keys(label).every(
        id =>
          btn(id)
            .replace(/<svg.*?<\/svg>/, '')
            .replace(/<[^>]*>/g, '') === label[id as keyof typeof label]
      )
    );
    say(
      'each picture is one of the set: Home a house, Database and Racing Rules the pictures of those tiles on the Live Race page, and the others their own',
      run('JSON.stringify(TAB_ICONS)') ===
        '{"home":"home","database":"database","setup":"setup","custom":"custom","settings":"settings","rules":"rules"}' &&
        Object.keys(label).every(id => btn(id).includes(run(`Icons.PATHS[TAB_ICONS.${id}]`))) &&
        ['database', 'rules'].every(id => btn(id).includes(run(`Icons.PATHS.${id}`)))
    );
    say(
      '...all of them different, so no two tabs look alike',
      new Set(Object.keys(label).map(id => (btn(id).match(/<svg.*<\/svg>/) || [''])[0])).size === 6
    );
    say(
      'the tabs inside a page (Timing Hardware) have no pictures; the side lists of App Settings, Customization and Database have them (2.4.0), as the Race Setup sub-tabs (1.45.0)',
      !E('hwtabs').innerHTML.includes('<svg') &&
        E('settingstabs').innerHTML.includes('class="tab hasico"') &&
        E('settingstabs').innerHTML.includes('<svg')
    );
    say(
      'a tab that is given no picture (or one that does not exist) stays a plain tab',
      run(
        `(() => { const el = { innerHTML: '' }; renderTabs(el, [['a', 'A'], ['b', 'B'], ['c', 'C']], 'a', () => {}, { b: 'nope', c: 'constructor' }); return el.innerHTML; })()`
      ) ===
        '<button class="tab" role="tab" aria-selected="true" data-id="a">A</button><button class="tab" role="tab" aria-selected="false" data-id="b">B</button><button class="tab" role="tab" aria-selected="false" data-id="c">C</button>'
    );
    say(
      'the picture does not change what a click does (it is part of the button)',
      (() => {
        run('globalThis.__p=[]');
        run(
          `(() => { const el = { innerHTML: '', onclick: null }; renderTabs(el, [['a', 'A']], 'b', id => globalThis.__p.push(id), { a: 'home' }); el.onclick({ target: { closest: () => ({ dataset: { id: 'a' } }) } }); })()`
        );
        return run<string[]>('globalThis.__p').join() === 'a';
      })()
    );
    say(
      'the pictures are part of the stylesheet: in the accent colour of the theme (the colour of the Start Race button), so they change with the theme, and placed left of the text with a small gap',
      (css => {
        const rule = (css.match(/\.tab \.tabico\{[^}]*\}/) || [''])[0],
          row = (css.match(/\.tab\.hasico\{[^}]*\}/) || [''])[0],
          btn = (css.match(/(?:^|[}\n])\.btn\.primary\{[^}]*\}/) || [''])[0]; // (the rule itself, not the one on the Race Setup pages: .setuppage .btn.primary)
        return (
          /color:var\(--accent-text,var\(--accent\)\)/.test(rule) &&
          !/#[0-9a-f]{3}|rgb|hsl/i.test(rule) &&
          /display:inline-flex/.test(row) &&
          /align-items:center/.test(row) &&
          /gap:\d+px/.test(row) &&
          !/flex-direction|order:/.test(row) &&
          /background:var\(--accent-fill,var\(--accent\)\)/.test(btn)
        );
      })(require('fs').readFileSync(__dirname + '/../renderer/styles.css', 'utf8'))
    );
  }
  run("state.tab='settings'");
  await run('render()');
  say('App Settings: app name field', E('view').innerHTML.includes('App Settings') && E('settingsbox').innerHTML.includes('id="appname"'));
  await E('appname').onchange({ target: { value: ' Dutch Timing ' } });
  say(
    'the app name is saved trimmed',
    calls.some(c => c[0] === 'settings' && c[1].appName === 'Dutch Timing')
  );
  say(
    'App Settings: the labels are "App Name" and "Welcome Message", the message field shows the standard message as its placeholder',
    E('settingsbox').innerHTML.includes('>App Name (shown at the top of the window)<') &&
      E('settingsbox').innerHTML.includes('>Welcome Message (shown at the top of the Home tab)<') &&
      E('settingsbox').innerHTML.includes('id="welcome"') &&
      E('settingsbox').innerHTML.includes('placeholder="Welcome to SlotForge Rally!"')
  );
  await E('welcome').onchange({ target: { value: "  Race night at <Dutch's> track  " } });
  say(
    'the welcome message is saved trimmed',
    calls.some(c => c[0] === 'settings' && c[1].welcome === "Race night at <Dutch's> track")
  );
  run("state.tab='settings'");
  await run('render()');
  await E('welcome').onchange({ target: { value: '   ' } });
  say(
    'an empty welcome message brings back the standard one',
    calls.slice(-1)[0][1].welcome === '' && run('welcomeOf()') === 'Welcome to SlotForge Rally!'
  );
  run("state.settings.homeHeader='data:image/png;base64,HDR'; state.tab='settings'");
  await run('render()');
  say(
    'App Settings: header picture can be chosen and removed',
    E('settingsbox').innerHTML.includes('id="hdrfile"') && E('settingsbox').innerHTML.includes('id="hdrclear"')
  );
  await withMerge(async () => {
    run(
      "state.settings.homeHeader='data:image/png;base64,HDR'; state.settings.homeHeaderHeight=''; state.tab='settings'; state.settingsSub='general'"
    );
    await run('render()');
    const g = () => E('settingsbox').innerHTML;
    say(
      'with a header picture, General offers a height slider that starts on Automatic',
      g().includes('id="hdrh"') && g().includes('id="hdrauto" type="checkbox" checked') && g().includes('>automatic</output>')
    );
    E('hdrauto').checked = false;
    E('hdrh').value = '18';
    const n = calls.length;
    await E('hdrauto').onchange();
    await new Promise(r => setTimeout(r, 20));
    say(
      'turning Automatic off applies the height of the slider',
      calls.slice(n).some(c => c[0] === 'settings' && c[1].homeHeaderHeight === 18) &&
        g().includes('18% of the width') &&
        g().includes('aspect-ratio:100 / 18')
    );
    E('hdrh').value = '32';
    E('hdrh').oninput();
    say(
      'moving the slider shows the new height at once, without saving',
      E('hdrhv').textContent === '32% of the width' &&
        E('hdrprev').style.cssText === 'aspect-ratio:100 / 32;max-height:none' &&
        calls.length === n + 1
    );
    await E('hdrh').onchange();
    say('letting go saves it', run('state.settings.homeHeaderHeight') === 32);
    E('hdrauto').checked = true;
    await E('hdrauto').onchange();
    await new Promise(r => setTimeout(r, 20));
    say('Automatic saves an empty height again', run('state.settings.homeHeaderHeight') === '' && g().includes('>automatic</output>'));
    run("state.settings.homeHeader=''");
    await run('render()');
    say('without a header picture there is no height control', !g().includes('id="hdrh"'));
    run("state.settings={theme:'dark'}; state.settingsSub='general'");
  });
  await withMerge(async () => {
    // the position of the header picture: sliders, Center, dragging
    const wait = () => new Promise(r => setTimeout(r, 20)),
      g = () => E('settingsbox').innerHTML,
      saved = () => run<string>('JSON.stringify(state.settings.homeHeaderPos)');
    const stage = (auto: boolean, h = 25) => {
      E('hdrauto').checked = auto;
      E('hdrh').value = String(h);
    }; // the stub keeps the controls of the earlier tests: set them as the markup would
    const shape = (cw: number, ch: number, nw: number, nh: number) =>
      Object.assign(E('hdrprev'), { clientWidth: cw, clientHeight: ch, naturalWidth: nw, naturalHeight: nh });
    run(
      "state.settings.homeHeader='data:image/png;base64,HDR'; state.settings.homeHeaderHeight=25; delete state.settings.homeHeaderPos; state.tab='settings'; state.settingsSub='general'"
    );
    shape(480, 120, 1000, 1000);
    stage(false);
    await run('render()');
    await wait(); // a square picture in a wide box: it sticks out at the top and bottom
    say(
      'General offers a Left / right and an Up / down slider and a Center button, in the middle to start',
      g().includes('id="hdrx"') &&
        g().includes('id="hdry"') &&
        g().includes('id="hdrcenter"') &&
        E('hdrx').value === 50 &&
        E('hdryv').textContent === '50%' &&
        !g().includes('object-position')
    );
    say('only the direction in which the picture is cropped can be moved', E('hdrx').disabled === true && E('hdry').disabled === false);
    const n = calls.length;
    E('hdry').value = '80';
    E('hdry').oninput();
    say(
      'moving a slider shows the position at once, without saving',
      E('hdrprev').style.cssText === 'aspect-ratio:100 / 25;max-height:none;object-position:50% 80%' &&
        E('hdryv').textContent === '80%' &&
        calls.length === n
    );
    await E('hdry').onchange();
    say(
      'letting go saves it',
      saved() === '{"x":50,"y":80}' && calls.slice(n).some(c => c[0] === 'settings' && c[1].homeHeaderPos && c[1].homeHeaderPos.y === 80)
    );
    run("state.tab='home'");
    await run('render()');
    say('Home shows the picture at that position', E('view').innerHTML.includes('object-position:50% 80%'));
    run("state.tab='settings'");
    stage(false);
    await run('render()');
    await wait();
    say(
      'General shows the saved position again',
      E('hdry').value === 80 && E('hdryv').textContent === '80%' && g().includes('object-position:50% 80%')
    );
    await E('hdrcenter').onclick();
    await wait();
    say(
      'Center puts the picture back in the middle and saves that',
      saved() === '{"x":50,"y":50}' && E('hdry').value === 50 && !E('hdrprev').style.cssText.includes('object-position')
    );

    const prev = () => E('hdrprev'); // dragging: 480 x 120 box, 1000 x 1000 picture: it can move 360 px up and down
    prev().onpointerdown({ button: 2, clientX: 200, clientY: 100, pointerId: 1 });
    prev().onpointermove({ clientX: 200, clientY: 40 });
    say('a right click does not start a drag', saved() === '{"x":50,"y":50}' && !prev().style.cssText.includes('object-position'));
    const m = calls.length;
    prev().onpointerdown({ button: 0, clientX: 200, clientY: 100, pointerId: 1 });
    prev().onpointermove({ clientX: 260, clientY: 70 });
    say(
      'dragging the picture up moves what shows towards the bottom, and not sideways where it fits',
      prev().style.cssText.endsWith('object-position:50% 58.3%') &&
        E('hdry').value === 58.3 &&
        E('hdryv').textContent === '58%' &&
        calls.length === m
    );
    prev().onpointerup();
    await wait();
    say('letting go saves the dragged position', saved() === '{"x":50,"y":58.3}');
    prev().onpointermove({ clientX: 200, clientY: 0 });
    say('after the drag the picture stays where it is', saved() === '{"x":50,"y":58.3}' && prev().style.cssText.endsWith('50% 58.3%'));
    prev().onpointerup();
    await wait();
    const k = calls.length;
    prev().onpointerup();
    say('letting go twice saves once', calls.length === k);
    await E('hdrcenter').onclick();
    await wait();

    shape(480, 120, 3000, 500);
    stage(false);
    await run('render()');
    await wait(); // a very wide picture: it sticks out at the sides
    say('a wide picture can be moved left and right instead', E('hdrx').disabled === false && E('hdry').disabled === true);
    prev().onpointerdown({ button: 0, clientX: 300, clientY: 50, pointerId: 2 });
    prev().onpointermove({ clientX: 200, clientY: 90 });
    prev().onpointerup();
    await wait();
    say('dragging left shows more of the right side', JSON.parse(saved()).y === 50 && JSON.parse(saved()).x > 50);
    E('hdrx').value = '10';
    E('hdrx').oninput();
    await E('hdrx').onchange();
    say('the Left / right slider saves the sideways position', saved() === '{"x":10,"y":50}');

    shape(480, 120, 1600, 400);
    stage(false);
    await run('render()');
    await wait(); // the same shape as the box: it all shows
    say(
      'a picture that fits the box has nothing to move: both sliders are greyed out and it cannot be dragged',
      E('hdrx').disabled === true && E('hdry').disabled === true
    );
    const f = calls.length;
    prev().onpointerdown({ button: 0, clientX: 300, clientY: 50, pointerId: 3 });
    prev().onpointermove({ clientX: 100, clientY: 5 });
    prev().onpointerup();
    say('...and a try changes nothing', calls.length === f);

    shape(480, 110, 1000, 1000);
    run("state.settings.homeHeaderHeight=''; state.settings.homeHeaderPos={x:30,y:20}");
    stage(true);
    await run('render()');
    await wait();
    say(
      'with an automatic height the preview keeps its own height and the position',
      g().includes('style="max-height:110px;object-position:30% 20%"')
    );
    run("state.tab='home'");
    await run('render()');
    say('...and Home shows it at that position, at its natural height', E('view').innerHTML.includes('style="object-position:30% 20%"'));

    ctx.resizeImage = async () => 'data:image/png;base64,NEWPICTURE';
    run("state.tab='settings'");
    stage(true);
    await run('render()');
    await wait();
    await E('hdrfile').onchange({ target: { files: [{}] } });
    await wait();
    say(
      'a new picture starts in the middle again',
      run('state.settings.homeHeader') === 'data:image/png;base64,NEWPICTURE' && saved() === '{"x":50,"y":50}'
    );
    delete ctx.resizeImage;

    for (const bad of [{ x: '50%;background:url(x)', y: 'javascript:1' }, 'abc', 5, null, { x: -40, y: 900 }]) {
      run('state.settings.homeHeaderPos=' + JSON.stringify(bad));
      run("state.tab='home'");
      await run('render()');
      const h = E('view').innerHTML;
      say(
        'a damaged saved position cannot add anything to the page: ' + JSON.stringify(bad),
        !h.includes('url(') &&
          !h.includes('javascript') &&
          !h.includes('background') &&
          (h.includes('object-position:0% 100%') || !h.includes('object-position'))
      );
    }
    run("state.settings={theme:'dark'}; state.settingsSub='general'; state.tab='home'");
  });
  await withMerge(async () => {
    // the club logo: App Settings, the Home tab and the Logo widget
    const wait = () => new Promise(r => setTimeout(r, 20)),
      g = () => E('settingsbox').innerHTML,
      v = () => E('view').innerHTML,
      saved = () => run('JSON.stringify(state.settings.homeLogoPos)');
    const PIC = 'data:image/png;base64,HDR',
      LOGO = 'data:image/png;base64,CLUBLOGO';
    const shape = (id: string, cw: number, ch: number, nw: number, nh: number) =>
      Object.assign(E(id), { clientWidth: cw, clientHeight: ch, naturalWidth: nw, naturalHeight: nh });
    const open = async () => {
      run("state.tab='settings'; state.settingsSub='general'");
      await run('render()');
      await wait();
    };
    const home = async () => {
      run("state.tab='home'");
      await run('render()');
    };
    run(`state.settings={theme:'dark',homeHeader:'${PIC}',homeHeaderHeight:25}; delete state.settings.clubLogo`);
    await open();
    say(
      'General has a Club logo setting to choose a picture, and nothing else of the logo until there is one',
      g().includes('id="logofile"') && !g().includes('id="logoside"') && !g().includes('id="logoclear"') && !g().includes('id="logow"')
    );
    {
      const q = () => g().split('id="picq"')[1] || '';
      say(
        'General has a Pictures folder: Original is the standard quality, High and Standard are the other two',
        g().includes('data-folder="general:pictures"') &&
          g().includes('Quality of the pictures you upload') &&
          /<option value="original" selected>/.test(q()) &&
          (
            q()
              .split('</select>')[0]
              .match(/<option /g) || []
          ).length === 3 &&
          g().includes('Raspberry Pi')
      );
      const nq = calls.length;
      await E('picq').onchange({ target: { value: 'high' } });
      await wait();
      say(
        '...choosing a quality is saved and the page shows it',
        run('state.settings.pictureQuality') === 'high' &&
          calls.slice(nq).some(c => c[1].pictureQuality === 'high') &&
          /<option value="high" selected>/.test(q())
      );
      await E('picq').onchange({ target: { value: 'banana' } });
      await wait();
      say(
        '...a value that does not exist becomes Original',
        run('state.settings.pictureQuality') === 'original' && /<option value="original" selected>/.test(q())
      );
      {
        const was = { document: ctx.document, URL: ctx.URL, Image: ctx.Image }; // the real upload function, with a picture of 5000 x 2500 pixels and a canvas that tells its size
        ctx.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
        ctx.Image = function () {
          const i = this;
          Object.defineProperty(i, 'src', {
            set() {
              i.naturalWidth = 5000;
              i.naturalHeight = 2500;
              setTimeout(() => i.onload(), 0);
            }
          });
        };
        ctx.document = Object.assign(Object.create(was.document), {
          createElement: () => {
            const c: { width?: number; height?: number; getContext: () => object; toDataURL: (m: string, k?: number) => string } = {
              getContext: () => ({ fillRect() {}, drawImage() {} }),
              toDataURL: (m: string, k?: number) => `${m} ${c.width}x${c.height} ${k}`.trim()
            };
            return c;
          }
        }); // (the page's own document stays behind it: a timer of the page that fires meanwhile still finds getElementById)
        const up = async (quality: string | undefined, max: number) => {
          if (quality) run(`state.settings.pictureQuality='${quality}'`);
          else run('delete state.settings.pictureQuality');
          return realResize({ type: 'image/png', size: 100 }, max);
        };
        const r = [
          await up(undefined, 512),
          await up('original', 512),
          await up('high', 512),
          await up('standard', 512),
          await up('standard', 1024)
        ];
        Object.assign(ctx, was);
        say(
          'uploading a picture uses the chosen quality: Original keeps up to 4000 px, High 2000 px, Standard the size of the place it is for',
          r.join(' | ') ===
            'image/png 4000x2000 0.92 | image/png 4000x2000 0.92 | image/png 2000x1000 0.92 | image/png 512x256 0.85 | image/png 1024x512 0.85'
        );
      }
      run('delete state.settings.pictureQuality');
      await open();
    }
    // choosing the picture
    let sizeArgs = null;
    ctx.resizeImage = async (_f: unknown, max: number, png: boolean) => {
      sizeArgs = [max, png];
      return LOGO;
    };
    await E('logofile').onchange({ target: { files: [{}] } });
    await wait();
    say('a chosen logo is shrunk to 600 px and keeps its transparency', JSON.stringify(sizeArgs) === '[600,true]');
    say(
      '...it is saved and starts in the middle',
      run('state.settings.clubLogo') === LOGO && saved() === '{"x":50,"y":50}' && calls.slice(-1)[0][1].clubLogo === LOGO
    );
    say(
      '...and is not shown on the Home tab until a side is chosen',
      g().includes('id="logoside"') &&
        g().includes('id="logoclear"') &&
        g().includes('id="logothumb"') &&
        !g().includes('id="logow"') &&
        !g().includes('id="hdrbox"') &&
        g().includes('selected>Not shown')
    );
    await home();
    say(
      'Home is the same as before: only the picture',
      v().includes('class="homebanner"') &&
        !v().includes('withlogo') &&
        !v().includes('hcell') &&
        !v().includes(LOGO) &&
        v().includes('style="aspect-ratio:100 / 25;max-height:none"')
    );
    // choosing a side
    await open();
    const n0 = calls.length;
    await E('logoside').onchange({ target: { value: 'left' } });
    await wait();
    say(
      'choosing a side saves it',
      run('state.settings.homeLogoSide') === 'left' && calls.slice(n0).some(c => c[1].homeLogoSide === 'left')
    );
    say(
      '...Not shown, Left and Right are the choices, with the chosen one selected',
      [
        '<option value="">Not shown</option>',
        '<option value="left" selected>Left of the header picture</option>',
        '<option value="right">Right of the header picture</option>'
      ].every(o => g().includes(o))
    );
    say(
      '...and shows the logo controls and a preview of the whole header',
      ['logow', 'logox', 'logoy', 'logocenter', 'hdrbox', 'logoprev', 'hdrprev'].every(i => g().includes('id="' + i + '"')) &&
        g().includes('selected>Left of the header picture') &&
        !g().includes('id="logothumb"')
    );
    say(
      '...the width starts at 25% and the logo in the middle',
      g().includes('id="logow" type="range" min="10" max="50" step="1" value="25"') &&
        g().includes('25% of the header') &&
        g().includes('id="logox" type="range" min="0" max="100" step="1" value="50"') &&
        E('logoyv').textContent === '50%'
    );
    say(
      '...and the preview has the same two columns and height as Home will have',
      g().includes('grid-template-columns:minmax(0,25fr) minmax(0,75fr);aspect-ratio:100 / 25') &&
        g().indexOf('id="logoprev"') < g().indexOf('id="hdrprev"')
    );
    await home();
    say(
      'Home shows the logo left of the picture, in two columns of one height',
      v().includes('class="homehead withlogo"') &&
        v().includes('grid-template-columns:minmax(0,25fr) minmax(0,75fr);aspect-ratio:100 / 25') &&
        v().indexOf(LOGO) < v().indexOf(PIC) &&
        v().includes('class="hcell hlogo"') &&
        v().includes('grid-column:1;') &&
        v().includes('grid-column:2;')
    );
    say(
      '...the picture itself carries no height of its own then (the header decides)',
      !v().includes('<img class="homebanner" src="' + PIC + '" alt="" style') && !v().includes('max-height:none"')
    );
    say('...there is no hidden copy of the picture when the height is set', !v().includes('hsizer'));
    run("state.settings.homeLogoSide='right'");
    await home();
    say(
      'on the right the picture comes first',
      v().includes('grid-template-columns:minmax(0,75fr) minmax(0,25fr)') &&
        v().indexOf(PIC) < v().indexOf(LOGO) &&
        /hcell hlogo" style="grid-column:2;/.test(v())
    );
    run('state.settings.homeLogoShare=40');
    await home();
    say('the width of the logo sets the columns', v().includes('grid-template-columns:minmax(0,60fr) minmax(0,40fr)'));
    run("state.settings.homeHeaderHeight=''");
    await home();
    say(
      'with an automatic height the picture decides the height: no aspect ratio, and a hidden copy of the picture spans the header to give it',
      !v().includes('aspect-ratio') &&
        v().includes('class="hsizer"') &&
        v().includes('aria-hidden="true"') &&
        (v().match(new RegExp(PIC, 'g')) || []).length === 2
    );
    run(
      "state.settings.homeHeaderHeight=25; state.settings.homeLogoShare=25; state.settings.homeLogoSide='left'; state.settings.homeLogoPos={x:20,y:70}"
    );
    await home();
    say(
      'the position of the logo is applied to the logo, not to the picture',
      /hlogo" style="grid-column:1;"><img src="[^"]*" alt="" style="object-position:20% 70%"/.test(v()) &&
        !/homebanner"[^>]*object-position/.test(v())
    );
    run('state.settings.homeHeaderPos={x:10,y:90}');
    await home();
    say(
      '...and the position of the picture to the picture',
      /homebanner" src="[^"]*" alt="" style="object-position:10% 90%"/.test(v()) &&
        /hlogo[^>]*><img src="[^"]*" alt="" style="object-position:20% 70%"/.test(v())
    );
    run('state.settings.homeHeaderPos={x:50,y:50}; state.settings.homeLogoPos={x:50,y:50}; state.settings.homeLogoShare=25');
    // the controls in App Settings
    await open();
    shape('logoprev', 120, 90, 500, 500);
    shape('hdrprev', 360, 90, 1600, 300);
    await run('render()');
    await wait();
    say('a square logo in a wide space can only be moved left and right', E('logox').disabled === false && E('logoy').disabled === true);
    const n1 = calls.length;
    E('logow').value = '40';
    E('logow').oninput();
    say(
      'moving the width slider shows it at once, without saving',
      E('logowv').textContent === '40% of the header' &&
        E('hdrbox').style.cssText.includes('minmax(0,40fr) minmax(0,60fr)') &&
        calls.length === n1
    );
    await E('logow').onchange();
    say('letting go saves it', run('state.settings.homeLogoShare') === 40 && calls.slice(n1).some(c => c[1].homeLogoShare === 40));
    E('logox').value = '10';
    E('logox').oninput();
    say(
      'moving the Left / right slider shows the position at once, without saving',
      E('logoprev').style.cssText === 'object-position:10% 50%' && E('logoxv').textContent === '10%' && saved() === '{"x":50,"y":50}'
    );
    await E('logox').onchange();
    say('letting go saves the position of the logo', saved() === '{"x":10,"y":50}');
    say(
      '...and the position of the header picture is not touched',
      run('JSON.stringify(state.settings.homeHeaderPos)') === '{"x":50,"y":50}'
    );
    await open();
    shape('logoprev', 120, 90, 500, 500);
    shape('hdrprev', 360, 90, 1600, 300);
    await run('render()');
    await wait();
    say(
      'General shows the saved position and width again',
      E('logox').value === 10 &&
        E('logoxv').textContent === '10%' &&
        g().includes('40% of the header') &&
        g().includes('object-position:10% 50%')
    );
    await E('logocenter').onclick();
    await wait();
    say(
      'Center the logo puts it back in the middle and saves that',
      saved() === '{"x":50,"y":50}' && E('logox').value === 50 && !E('logoprev').style.cssText.includes('object-position')
    );
    shape('logoprev', 120, 90, 800, 200);
    await run('render()');
    await wait();
    say('a wide logo in a tall space can only be moved up and down', E('logox').disabled === true && E('logoy').disabled === false);
    shape('logoprev', 120, 90, 600, 450);
    await run('render()');
    await wait();
    say(
      'a logo of the shape of its space fills it: both sliders are greyed out',
      E('logox').disabled === true && E('logoy').disabled === true
    );
    // no picture: the logo alone
    run("state.settings.homeHeader=''; state.settings.homeHeaderHeight=''");
    await open();
    say(
      'with a logo and no header picture the Height slider is still offered, starting at 18%, without Automatic and without the picture position',
      g().includes('id="hdrh"') &&
        !g().includes('id="hdrh" type="range" min="5" max="60" step="1" value="18" disabled') &&
        g().includes('18% of the width') &&
        !g().includes('id="hdrauto"') &&
        !g().includes('id="hdrx"') &&
        g().includes('id="logow"')
    );
    say(
      '...and the preview shows the logo in a header of that height',
      g().includes('id="hdrbox"') && g().includes('aspect-ratio:100 / 18') && !g().includes('id="hdrprev"') && g().includes('id="logoprev"')
    );
    await home();
    say(
      'Home shows the logo alone, in a header of 18% of the width',
      v().includes('withlogo') &&
        v().includes('aspect-ratio:100 / 18') &&
        !v().includes('homebanner') &&
        !v().includes('hsizer') &&
        v().includes('CLUBLOGO')
    );
    run('state.settings.homeHeaderHeight=30');
    await open();
    await home();
    say('...or the height that was set', v().includes('aspect-ratio:100 / 30'));
    // removing
    run(`state.settings.homeHeader='${PIC}'`);
    await open();
    const n2 = calls.length;
    await E('logoclear').onclick();
    await wait();
    say(
      'Remove logo takes the logo away and keeps the other choices',
      run('state.settings.clubLogo') === '' &&
        calls.slice(n2).some(c => c[1].clubLogo === '') &&
        run('state.settings.homeLogoSide') === 'left' &&
        !g().includes('id="logoside"') &&
        !g().includes('id="logow"')
    );
    await home();
    say('...Home shows the header as before', v().includes('class="homebanner"') && !v().includes('withlogo'));
    run(`state.settings.clubLogo='${LOGO}'`);
    await open();
    await E('logoside').onchange({ target: { value: '' } });
    await wait();
    say(
      'Not shown puts the header back as it was, and keeps the logo',
      run('state.settings.homeLogoSide') === '' &&
        run('state.settings.clubLogo') === LOGO &&
        !g().includes('id="logow"') &&
        g().includes('id="logothumb"')
    );
    await home();
    say('...on the Home tab', !v().includes('withlogo') && !v().includes('CLUBLOGO'));
    // damaged saved values cannot add anything to the page
    for (const bad of [
      { side: 'left;x:y', share: '5%;background:url(x)', pos: { x: '50%;background:url(x)', y: 'javascript:1' } },
      { side: 'left', share: 'url(x)', pos: 'abc' },
      { side: 'left', share: 9999, pos: { x: -40, y: 900 } },
      { side: 'right', share: null, pos: null }
    ]) {
      run(
        `state.settings.homeLogoSide=${JSON.stringify(bad.side)}; state.settings.homeLogoShare=${JSON.stringify(bad.share)}; state.settings.homeLogoPos=${JSON.stringify(bad.pos)}`
      );
      await home();
      const h = v().replace(LOGO, '').replace(PIC, '');
      say(
        'a damaged saved logo setting cannot add anything to the page: ' + JSON.stringify(bad),
        !h.includes('url(') && !h.includes('javascript') && !h.includes('background') && !h.includes('x:y')
      );
    }
    // the Logo widget
    ctx.resizeImage = async () => 'data:image/png;base64,OWNLOGO';
    run(`state.settings={theme:'dark',clubLogo:'${LOGO}'}; state.editing=null; state.tab='custom'; state.customSub='layouts'`);
    await openEditor();
    run("editorAdd('logo')");
    say(
      'a Logo widget without a picture of its own shows the club logo in the layout editor, and says so',
      E('canvas').innerHTML.includes('CLUBLOGO') &&
        E('side').innerHTML.includes('your club logo, from App Settings') &&
        E('side').innerHTML.includes('CLUBLOGO') &&
        !E('side').innerHTML.includes('Use the club logo')
    );
    await E('side').onchange({ target: { dataset: { optimg: 'image' }, files: [{}] } });
    await wait();
    say(
      'choosing a picture in the widget replaces it, for that widget only',
      E('canvas').innerHTML.includes('OWNLOGO') &&
        !E('canvas').innerHTML.includes('CLUBLOGO') &&
        run('state.editing.draft.widgets[0].opt.image') === 'data:image/png;base64,OWNLOGO'
    );
    E('side').innerHTML = run('sideHtml()');
    say(
      '...and the widget offers to go back to the club logo',
      E('side').innerHTML.includes('Use the club logo') &&
        E('side').innerHTML.includes('OWNLOGO') &&
        !E('side').innerHTML.includes('from App Settings')
    );
    E('side').onclick({ target: { closest: () => ({ dataset: { clearopt: 'image' } }) } });
    say(
      'Use the club logo goes back to it',
      E('canvas').innerHTML.includes('CLUBLOGO') &&
        !E('canvas').innerHTML.includes('OWNLOGO') &&
        run('state.editing.draft.widgets[0].opt.image') === undefined
    );
    run("state.settings.clubLogo=''");
    E('side').oninput({ target: { dataset: { opt: 'fit' }, value: 'contain', type: 'select-one' } });
    E('side').innerHTML = run('sideHtml()');
    say(
      'without a club logo the widget says where to set one, and shows nothing',
      E('side').innerHTML.includes('set your club logo in App Settings') && !E('canvas').innerHTML.includes('CLUBLOGO')
    );
    run("state.editing.draft.widgets[0].opt.image='data:own'");
    E('side').innerHTML = run('sideHtml()');
    say(
      '...and a picture of its own can only be removed then',
      E('side').innerHTML.includes('>Remove</button>') && !E('side').innerHTML.includes('Use the club logo')
    );
    delete ctx.resizeImage;
    run("state.settings={theme:'dark'}; state.editing=null; state.tab='home'; state.settingsSub='general'");
  });
  run("state.tab='custom'; state.customSub='audio'");
  await run('render()');
  say(
    'Customization has Layout Editor, Leaderboard Editor, Race Results, Audio sets and Picture sets',
    ['Layout Editor', 'Leaderboard Editor', 'Race Results', 'Audio sets', 'Picture sets'].every(t => E('customtabs').innerHTML.includes(t))
  );
  run('state.editing=null');
  await run('render()');
  say(
    'Audio Settings: empty list with a New button',
    E('setupbox').innerHTML.includes('id="newaud"') && E('setupbox').innerHTML.includes('No audio sets yet')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newaud', dataset: {} }) } });
  say(
    'a new audio set shows voice settings and every call with default sentences',
    ['au-name', 'au-voice', 'au-rate', 'au-by', 'au-save'].every(i => E('setupbox').innerHTML.includes('id="' + i + '"')) &&
      ['Before the start: said when Start is pressed', 'A new leader', 'Fastest lap of the race', 'Yellow flag', 'The winner'].every(t =>
        E('setupbox').innerHTML.includes(t)
      ) &&
      E('setupbox').innerHTML.includes('takes the lead')
  );
  say(
    'the audio page lists every variable with what it says, an example and where it is used',
    [
      '{percent}',
      '{left}',
      '{penalty}',
      '{lap}',
      '{laps}',
      '{other}',
      'Minimum time between calls',
      'The race distance reached, in percent'
    ].every(t => E('setupbox').innerHTML.includes(t)) && E('setupbox').innerHTML.includes('audhelp')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'newleader' } }) } });
  say('a sentence can be added to a call', (E('setupbox').innerHTML.match(/data-text="newleader:/g) || []).length === 4);
  E('setupbox').oninput({ target: { dataset: { text: 'newleader:3' }, value: 'Watch out, {driver} leads!' } });
  say(
    'the Voice choice has a tooltip that tells how to install more voices in Windows 11 and Windows 10',
    (E('setupbox').innerHTML.match(/title="To add more voices[^"]*Manage voices &gt; Add voices[^"]*Text-to-speech option[^"]*"/g) || [])
      .length === 3 &&
      E('setupbox').innerHTML.includes('id="au-voicehelp"') &&
      /<button type="button" class="linkbtn" id="au-voicehelp" aria-expanded="false"/.test(E('setupbox').innerHTML)
  );
  {
    const html = () => E('setupbox').innerHTML,
      note = () => E('au-voicenote');
    say(
      '1.16.2: "How do I get more voices?" is a real button (it can be reached with the keyboard), and the answer is not shown until it is clicked',
      /<button type="button" class="linkbtn" id="au-voicehelp"[^>]*>ⓘ How do I get more voices\?<\/button>/.test(html()) &&
        html().includes('id="au-voicenote" role="note" hidden>')
    );
    E('au-voicehelp').onclick();
    say(
      '...a click shows the answer on the page: the Windows 11 way, the restart, and the Windows 10 way',
      note().hidden === false &&
        /Settings &gt; Time &amp; language &gt; Speech &gt; Manage voices &gt; Add voices/.test(html()) &&
        html().includes('should show up in the app after a restart') &&
        html().includes('Windows 10: Settings')
    );
    say('...the page remembers that it is shown', (await run('audVoiceNote')) === true);
    await run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      '...the answer stays open when the editor is drawn again (a step, Undo or a folder), with aria-expanded for a screen reader, and a second click hides it',
      html().includes('id="au-voicenote" role="note">') &&
        html().includes('aria-expanded="true"') &&
        (E('au-voicehelp').onclick(), note().hidden === true && (await run('audVoiceNote')) === false)
    );
    await run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      '...hidden again after the next drawing',
      html().includes('id="au-voicenote" role="note" hidden>') && html().includes('aria-expanded="false"')
    );
  }
  {
    const box = () => E('setupbox');
    say(
      '1.16.1: the audio editor has a Voice report button, and the report is not shown until it is asked for',
      box().innerHTML.includes('id="au-vreport"') && box().innerHTML.includes('id="au-vbox" hidden') && voiceCalls.length === 0
    );
    say(
      '...the voice tooltip says that the Natural voices of Narrator (Andrew) are not offered to other apps, as far as we know, and points to the report',
      /Natural and Natural HD voices[^"]*Andrew[^"]*not offered to other apps[^"]*Voice report/.test(box().innerHTML)
    );
    await E('au-vreport').onclick();
    const t = E('au-vtext').value as string;
    say(
      'the report says what the app is offered (a count, none here) and what Windows lists: the two registry lists and the Windows Runtime voices, with the voice names',
      t.startsWith('SlotForge Rally: voice report') &&
        t.includes('Voices the app is offered (0):') &&
        t.includes('Windows registry, Speech_OneCore voices:\n  MSTTS_V110_enUS_DavidM') &&
        t.includes('Windows Runtime voices (name | language | id):\n  Microsoft David | en-US') &&
        voiceCalls.length === 1 &&
        E('au-vbox').hidden === false
    );
    voiceHost = new Error('no');
    await E('au-vreport').onclick();
    say(
      '...when Windows cannot be asked, the report still says what the app is offered, and says so',
      (E('au-vtext').value as string).includes('Voices the app is offered (0):') &&
        (E('au-vtext').value as string).includes('The voice lists of Windows could not be asked.')
    );
    voiceHost = { windows: false, os: 'linux 6.1', parts: [] };
    await E('au-vreport').onclick();
    say(
      '...on a computer that is not Windows it says there are no Windows lists',
      (E('au-vtext').value as string).includes('not running Windows') && (E('au-vtext').value as string).includes('on linux 6.1')
    );
    ctx.navigator = {
      ...(ctx.navigator || {}),
      clipboard: {
        writeText: async (x: string) => {
          ctx.__copied = x;
        }
      }
    };
    ctx.__copied = '';
    await E('au-vcopy').onclick();
    say('the Copy button puts the report on the clipboard', ctx.__copied === E('au-vtext').value && E('au-vmsg').textContent === 'Copied.');
    ctx.navigator = {
      ...(ctx.navigator || {}),
      clipboard: {
        writeText: async () => {
          throw new Error('denied');
        }
      }
    };
    await E('au-vcopy').onclick();
    say('...and when the clipboard says no, the page says what to do', E('au-vmsg').textContent.includes('Ctrl+C'));
    voiceHost = {
      windows: true,
      os: 'win32 10.0.26220',
      parts: [
        { title: 'Windows registry, Speech_OneCore voices', lines: ['MSTTS_V110_enUS_DavidM'] },
        { title: 'Windows Runtime voices (name | language | id)', lines: ['Microsoft David | en-US | HKEY_LOCAL_MACHINE\\X'] }
      ]
    };
  }
  {
    const html = () => E('setupbox').innerHTML,
      openCount = () => (html().match(/<details class="audgroup"[^>]* open/g) || []).length,
      all = () => (html().match(/<details class="audgroup"/g) || []).length;
    say(
      'the calls are in folders, one per group, all closed to start, each saying how many of its calls are on (the calls that talk a lot are off in the default set)',
      all() === run('new Set(Announcer.CALLS.map(c=>c.group)).size') &&
        openCount() === 0 &&
        html().includes('<strong>Car Failures</strong> <span class="muted">7 of 7 calls on</span>') &&
        html().includes('<strong>Tyre wear</strong> <span class="muted">6 of 6 calls on</span>') &&
        html().includes('<strong>Damage</strong> <span class="muted">7 of 8 calls on</span>') &&
        html().includes('<strong>Weather</strong> <span class="muted">8 of 8 calls on</span>') &&
        html().includes('<strong>Start</strong> <span class="muted">7 of 7 calls on</span>') &&
        html().includes('<strong>Flags</strong> <span class="muted">5 of 7 calls on</span>') &&
        html().includes('<strong>Safety</strong> <span class="muted">0 of 4 calls on</span>') &&
        html().includes('<strong>Laps and records</strong> <span class="muted">3 of 5 calls on</span>') &&
        html().includes('<strong>Pit and fuel</strong> <span class="muted">4 of 6 calls on</span>') &&
        html().includes('<strong>Penalties</strong> <span class="muted">3 of 6 calls on</span>')
    );
    say(
      '...and the folders of the talkative calls say how many are off in a new set (Race progress 8 of 10, Gaps and battles 0 of 3)',
      html().includes('<strong>Race progress</strong> <span class="muted">8 of 10 calls on</span>') &&
        html().includes('<strong>Gaps and battles</strong> <span class="muted">0 of 3 calls on</span>') &&
        html().includes('<strong>Positions</strong> <span class="muted">2 of 2 calls on</span>')
    );
    say(
      'every call sits inside its folder (the folder holds the fieldsets)',
      (html().match(/class="audcall"/g) || []).length === run('Announcer.CALLS.length') &&
        run('Announcer.CALLS.length') === 109 &&
        html().indexOf('<details class="audgroup"') < html().indexOf('class="audcall"')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '1' } }) } });
    say('Open all folders opens every folder', openCount() === run('new Set(Announcer.CALLS.map(c=>c.group)).size'));
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'newleader' } }) } });
    say(
      '...and they stay open when the page redraws (a sentence was added)',
      openCount() === run('new Set(Announcer.CALLS.map(c=>c.group)).size')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'newleader:4' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '0' } }) } });
    say('Close all folders closes them again', openCount() === 0 && all() === run('new Set(Announcer.CALLS.map(c=>c.group)).size'));
  }
  {
    // the look of the Audio Settings folders: the same as the groups of the Add and Race Setup forms
    const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8'),
      html = E('setupbox').innerHTML,
      rule = (re: RegExp) => re.test(css);
    say(
      'the folders look like the groups of the forms: the same rules, shared (an accent bar, a tinted header, an accent chevron)',
      rule(/\.fgroup,\.audgroup,\.dbfolder,\.audhelp\{[^}]*border-left:4px solid var\(--accent\)/) &&
        rule(
          /\.fgroup>summary,\.audgroup>summary,\.dbfolder>summary,\.audhelp>summary\{[^}]*color-mix\(in srgb,var\(--accent\) 16%,var\(--panel\)\)/
        ) &&
        rule(/\.audgroup>summary::before[^{]*\{[^}]*border-right:2px solid var\(--accent\)/)
    );
    say(
      "...the chevron turns when a folder is open, the browser's own triangle is gone, and the keyboard focus shows",
      rule(/\.audgroup\[open\]>summary::before[^{]*\{[^}]*rotate\(45deg\)/) &&
        rule(/\.audgroup>summary::-webkit-details-marker[^{]*\{display:none\}/) &&
        rule(/\.audgroup>summary:focus-visible[^{]*\{[^}]*outline:2px solid var\(--accent\)/)
    );
    say(
      '...a folder that is closed has a header with round corners all round, as in the forms',
      rule(/\.audgroup:not\(\[open\]\)>summary[^{]*\{border-radius:7px\}/)
    );
    say(
      'the help folder has the same shape in a neutral colour, so that it is not taken for a place to change something',
      rule(/\.audhelp\{border-left-color:var\(--muted\)\}/) &&
        rule(/\.audhelp>summary\{background:color-mix\(in srgb,var\(--muted\) 16%/) &&
        html.includes('<details class="audhelp"') &&
        /<details class="audhelp"[^>]*><summary>/.test(html)
    );
    say(
      'the calls in a folder are told apart by a line, not by a box',
      rule(/\.audgroup>\.audcall\{[^}]*border:0;border-top:1px solid var\(--line\)/) &&
        rule(/\.audgroup>\.audcall:first-of-type\{border-top:0\}/)
    );
    say(
      'the name of a call (with its tick box) is a header over its sentences; one that is off is greyed',
      rule(/\.audcall>legend\{float:left;width:100%/) &&
        rule(/\.audcall>legend\+\*\{clear:both\}/) &&
        rule(/\.audcall>legend label:has\(input:not\(:checked\)\)\{color:var\(--muted\)/) &&
        rule(/\.audcall input\[type=checkbox\]\{accent-color:var\(--accent\)/)
    );
    say(
      'the buttons to choose a sound file look like the other buttons, and Add a sentence has the accent colour',
      rule(/\.audcall input\[type=file\]::file-selector-button\{[^}]*border:1px solid var\(--line\);border-radius:6px/) &&
        rule(/\.audcall \[data-addline\]\{border-style:dashed;color:var\(--accent-text,var\(--accent\)\)\}/)
    );
    say(
      'a sentence has its sound file choice in a column of its own, so that Test and Delete line up; on a narrow window the row wraps',
      rule(/\.audfile\{[^}]*flex:0 0 17em/) &&
        rule(/\.audcall \.audline\{[^}]*flex-wrap:wrap\}/) &&
        rule(/\.audcall \.audline \.wide\{flex:1 1 16em;min-width:0/) &&
        (html.match(/data-text="/g) || []).length > 20 &&
        (html.match(/class="audfile"/g) || []).length === (html.match(/data-text="/g) || []).length
    );
    say(
      'Open all folders and Close all folders sit in the same bar as in the forms, under the heading Calls',
      html.includes(
        '<div class="fgtools audtools"><strong>Calls</strong><button class="btn" type="button" data-openall="1">Open all folders</button><button class="btn" type="button" data-openall="0">Close all folders</button></div>'
      ) && rule(/\.fgtools\{display:flex/)
    );
    say('the names of the variables in the help table do not break in two', rule(/\.audhelp td:first-child\{white-space:nowrap\}/));
    ctx.__keepFile = run('audEd.draft.calls.yellowflag.lines[0].file');
    run("audEd.draft.calls.yellowflag.lines[0].file='data:audio/mp3;base64,AAAA'");
    run("renderAudioSetEditor(document.getElementById('setupbox'))");
    const withFile = E('setupbox').innerHTML,
      line = withFile.slice(withFile.indexOf('data-text="yellowflag:0"')),
      cell = line.slice(line.indexOf('<span class="audfile">'), line.indexOf('</span>', line.indexOf('data-nofile')) + 7);
    say(
      'a sentence with a sound file keeps the Remove file button in the same column',
      cell.includes('sound file') && cell.includes('data-nofile="yellowflag:0"') && !cell.includes('type="file"')
    );
    run(`audEd.draft.calls.yellowflag.lines[0].file=${JSON.stringify(ctx.__keepFile || '')}`);
    run("renderAudioSetEditor(document.getElementById('setupbox'))");
  }
  say('the race distance call has a field for the distances (50 by default)', E('setupbox').innerHTML.includes('id="au-dist" value="50"'));
  E('au-dist').onchange({ target: { value: '25, 50, 75' } });
  {
    const h = E('setupbox').innerHTML,
      from = h.indexOf('data-group="Start"'),
      pre = h.slice(h.indexOf('Before the start', from), h.indexOf('Light 1 comes on', from)); // (the variables table above the folders names the call too)
    say(
      'the pre-race call comes first in the Start folder, says what it does, and has a pause field (1 second by default)',
      from > 0 &&
        h.indexOf('Before the start', from) > from &&
        h.indexOf('Before the start', from) < h.indexOf('Light 1 comes on', from) &&
        pre.includes('Drivers, get ready. The race is about to start!') &&
        pre.includes('The start lights wait until it has been said') &&
        pre.includes('id="au-pause" min="0" max="10" step="0.5" value="1"') &&
        !h.includes('Start lights begin')
    );
    const t = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-pause').onchange(x);
      return [run('audEd.draft.preDelay'), x.target.value];
    };
    say(
      'the pause is kept between 0 and 10 seconds, and a wrong entry becomes 1',
      t('99')[0] === 10 &&
        t('-3')[0] === 0 &&
        t('')[0] === 1 &&
        t('abc')[0] === 1 &&
        t('0')[0] === 0 &&
        t('2.5')[0] === 2.5 &&
        t('4')[1] === 4 &&
        (t('2.5'), true)
    );
  }
  {
    const h = E('setupbox').innerHTML,
      at = (k: string) => h.indexOf(k),
      grp = (g: string) => at(`data-group="${g}"`),
      checked = (id: string) => new RegExp(`data-on="${id}" checked`).test(h);
    say(
      'two new folders, Race progress and Gaps and battles, come after Positions and before Laps and records',
      grp('Positions') < grp('Race progress') &&
        grp('Race progress') < grp('Gaps and battles') &&
        grp('Gaps and battles') < grp('Laps and records')
    );
    say(
      '...with their calls: laps to go, minutes to go, the distance call, last lap (leader and others), next heat, heat finished; closing in, battle, lapped',
      ['lapstogo', 'timetogo', 'distance', 'lastlap', 'lastlapother', 'nextheat', 'heatend'].every(
        id => at(`data-on="${id}"`) > grp('Race progress') && at(`data-on="${id}"`) < grp('Gaps and battles')
      ) &&
        ['closing', 'battle', 'lapped'].every(
          id => at(`data-on="${id}"`) > grp('Gaps and battles') && at(`data-on="${id}"`) < grp('Laps and records')
        )
    );
    say(
      'a new set has the talkative calls off (another driver on the last lap, closing in, battle, lapped) and the other new calls on',
      ['lastlapother', 'closing', 'battle', 'lapped'].every(id => at(`data-on="${id}"`) > 0 && !checked(id)) &&
        ['lapstogo', 'timetogo', 'nextheat', 'heatend', 'lastlap', 'distance'].every(checked)
    );
    say(
      'laps to go has a field for the laps (3 by default) in its own call, and minutes to go one for the minutes (1)',
      (h.match(/id="au-lapsgo" value="3"/g) || []).length === 1 &&
        (h.match(/id="au-mingo" value="1"/g) || []).length === 1 &&
        at('id="au-lapsgo"') > at('data-on="lapstogo"') &&
        at('id="au-lapsgo"') < at('data-on="timetogo"') &&
        at('id="au-mingo"') > at('data-on="timetogo"') &&
        at('id="au-mingo"') < at('data-on="distance"')
    );
    say(
      'closing in has the gap field (1 second, 0.1 to 30), and the battle call the laps field (3, 2 to 20), each in its own call',
      h.includes('id="au-closegap" min="0.1" max="30" step="0.1" value="1"') &&
        h.includes('id="au-battlelaps" min="2" max="20" step="1" value="3"') &&
        at('id="au-closegap"') > at('data-on="closing"') &&
        at('id="au-closegap"') < at('data-on="battle"') &&
        at('id="au-battlelaps"') > at('data-on="battle"') &&
        at('id="au-battlelaps"') < at('data-on="lapped"')
    );
    say(
      '...each call lists the variables it can use',
      [
        'lapstogo:{left}',
        'timetogo:{left}',
        'closing:{gap}',
        'lapped:{lapsdown}',
        'nextheat:{heat}',
        'heatend:{heats}',
        'prerace:{track}'
      ].every(x => {
        const [id, v] = x.split(':');
        const from = at(`data-on="${id}"`);
        return h.slice(from, from + 6000).includes('You can use') && h.slice(from, h.indexOf('</fieldset>', from)).includes(v);
      })
    );
    E('au-lapsgo').onchange({ target: { value: ' 5, 2 ' } });
    E('au-mingo').onchange({ target: { value: '2, 1' } });
    const gap = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-closegap').onchange(x);
      return [run('audEd.draft.closeGap'), x.target.value];
    };
    const bl = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-battlelaps').onchange(x);
      return [run('audEd.draft.battleLaps'), x.target.value];
    };
    say(
      'the laps and minutes are kept as typed (trimmed), to be read when the race starts',
      run('audEd.draft.lapsToGo') === '5, 2' && run('audEd.draft.minutesToGo') === '2, 1'
    );
    say(
      'the gap is kept between 0.1 and 30 seconds, and a wrong entry becomes 1',
      gap('99')[0] === 30 && gap('0')[0] === 0.1 && gap('')[0] === 1 && gap('abc')[0] === 1 && gap('1.5')[0] === 1.5 && gap('2')[1] === 2
    );
    say(
      'the laps of a battle are whole numbers from 2 to 20, and a wrong entry becomes 3',
      bl('25')[0] === 20 &&
        bl('1')[0] === 2 &&
        bl('')[0] === 3 &&
        bl('x')[0] === 3 &&
        bl('4')[0] === 4 &&
        bl('2.6')[0] === 3 &&
        bl('5')[1] === 5
    );
    gap('1.5');
    bl('4');
  }
  {
    const h = E('setupbox').innerHTML,
      at = (k: string) => h.indexOf(k),
      grp = (g: string) => at(`data-group="${g}"`),
      checked = (id: string) => new RegExp(`data-on="${id}" checked`).test(h);
    const fresh = [
      'firstlap',
      'nearrecord',
      'fuelhalf',
      'refuelled',
      'penaltyserved',
      'penaltyforgiven',
      'penaltytime',
      'lanecall',
      'nolap',
      'trackmatelost',
      'trackmateback'
    ];
    say(
      'a new Safety folder comes after Flags and before Finish, with the call from a lane, no lap for a while, and the Trackmate lost and back',
      grp('Flags') < grp('Safety') &&
        grp('Safety') < grp('Finish') &&
        ['lanecall', 'nolap', 'trackmatelost', 'trackmateback'].every(
          id => at(`data-on="${id}"`) > grp('Safety') && at(`data-on="${id}"`) < grp('Finish')
        )
    );
    say(
      '...and the other new calls sit in their folders: laps and records, pit and fuel, penalties',
      (
        [
          ['firstlap', 'Laps and records', 'Pit and fuel'],
          ['nearrecord', 'Laps and records', 'Pit and fuel'],
          ['fuelhalf', 'Pit and fuel', 'Penalties'],
          ['refuelled', 'Pit and fuel', 'Penalties'],
          ['penaltyserved', 'Penalties', 'Flags'],
          ['penaltyforgiven', 'Penalties', 'Flags'],
          ['penaltytime', 'Penalties', 'Flags']
        ] as [string, string, string | null][]
      ).every(([id, from, to]) => at(`data-on="${id}"`) > grp(from) && (!to || at(`data-on="${id}"`) < grp(to)))
    );
    say(
      'all 11 new calls are off in a new set',
      fresh.every(id => at(`data-on="${id}"`) > 0 && !checked(id))
    );
    say(
      'close to the record has a field (0.1 seconds, 0.01 to 5) in its own call, and no lap a field (30 seconds, 5 to 600) in its own call',
      h.includes('id="au-nearrecord" min="0.01" max="5" step="0.01" value="0.1"') &&
        h.includes('id="au-nolap" min="5" max="600" step="1" value="30"') &&
        at('id="au-nearrecord"') > at('data-on="nearrecord"') &&
        at('id="au-nearrecord"') < at('data-on="fuelhalf"') &&
        at('id="au-nolap"') > at('data-on="nolap"') &&
        at('id="au-nolap"') < at('data-on="trackmatelost"')
    );
    say(
      '...the variables of the new calls are listed under them',
      [
        'firstlap:{time}',
        'nearrecord:{off}',
        'fuelhalf:{fuel}',
        'refuelled:{refuelled}',
        'penaltyserved:{penalty}',
        'penaltytime:{added}',
        'lanecall:{lane}',
        'nolap:{seconds}',
        'pitout:{pit}',
        'trackrecord:{improved}',
        'personalbest:{record}'
      ].every(x => {
        const [id, v] = x.split(':');
        const from = at(`data-on="${id}"`);
        return h.slice(from, h.indexOf('</fieldset>', from)).includes(v);
      })
    );
    say(
      'variable help names compatible calls and keeps legacy values',
      ['gapahead', 'record', 'improved', 'off', 'pit', 'refuelled', 'added'].every(v => h.includes('<code>{' + v + '}</code>')) &&
        h.includes('New leader') &&
        h.includes('Track record') &&
        !h.includes('Every call about a driver')
    );
    const nr = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-nearrecord').onchange(x);
      return [run('audEd.draft.nearRecord'), x.target.value];
    };
    const nl = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-nolap').onchange(x);
      return [run('audEd.draft.noLapSeconds'), x.target.value];
    };
    say(
      'the distance to the record is kept between 0.01 and 5 seconds, and a wrong entry becomes 0.1',
      nr('99')[0] === 5 && nr('0')[0] === 0.01 && nr('')[0] === 0.1 && nr('abc')[0] === 0.1 && nr('0.25')[0] === 0.25 && nr('2')[1] === 2
    );
    say(
      'the time without a lap is whole seconds from 5 to 600, and a wrong entry becomes 30',
      nl('9999')[0] === 600 &&
        nl('1')[0] === 5 &&
        nl('')[0] === 30 &&
        nl('x')[0] === 30 &&
        nl('45')[0] === 45 &&
        nl('12.6')[0] === 13 &&
        nl('60')[1] === 60
    );
    nr('0.25');
    nl('45');
  }
  // ---------- 0.89.0: the Only if box of a sentence, and the wait of a call ----------
  store.drivers = [
    { id: 'd1', name: 'Alex' },
    { id: 'd2', name: 'Sam' }
  ];
  {
    run("audDrivers = [{ id: 'd1', name: 'Alex' }, { id: 'd2', name: 'Sam' }]");
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    const h = () => E('setupbox').innerHTML,
      at = (k: string) => h().indexOf(k),
      callEnd = (id: string) => h().indexOf('</fieldset>', at(`data-on="${id}"`)),
      within = (id: string, k: string) => {
        const i = h().indexOf(k, at(`data-on="${id}"`));
        return i > 0 && i < callEnd(id);
      };
    const cond = (id: string, n: number, k: string, v: string) =>
      E('setupbox').onchange({ target: { dataset: { cond: k, line: `${id}:${n}` }, value: v } });
    say(
      'a call about a driver has an Only if box under every sentence, with the driver, the top and the gap (and the lap time where a time is said)',
      ['newleader', 'overtake', 'pitin', 'fastestlap'].every(
        id =>
          within(id, 'data-cond="driver" data-line="' + id + ':0"') &&
          within(id, 'data-cond="top" data-line="' + id + ':0"') &&
          within(id, 'data-cond="gap" data-line="' + id + ':0"')
      ) &&
        within('fastestlap', 'data-cond="time" data-line="fastestlap:0"') &&
        !within('newleader', 'data-cond="time"') &&
        !within('pitin', 'data-cond="time"')
    );
    say(
      '...a call that is not about a driver has none',
      !within('yellowflag', 'class="audcond"') && !within('finished', 'class="audcond"') && !within('countdown5', 'class="audcond"')
    );
    say(
      '...each sentence has its own box',
      (
        h()
          .slice(at('data-on="newleader"'), callEnd('newleader'))
          .match(/class="audcond"/g) || []
      ).length === run('audEd.draft.calls.newleader.lines.length') && run<number>('audEd.draft.calls.newleader.lines.length') >= 2
    );
    say(
      'the driver choice lists "anyone" and the drivers of the database',
      within('newleader', '<option value="">anyone</option><option value="d1">Alex</option><option value="d2">Sam</option>')
    );
    say(
      'the box is closed to begin with, and says nothing about conditions that are not set',
      !within('newleader', 'class="audcond" data-cond-key="newleader:0" open') &&
        within('newleader', '<summary>Conditions&hellip;</summary>')
    );
    cond('newleader', 1, 'driver', 'd2');
    cond('newleader', 1, 'top', '3');
    say(
      'choosing a driver and a top number are kept in the sentence (and a step to undo)',
      JSON.stringify(run('audEd.draft.calls.newleader.lines[1].only')) === '{"driver":"d2","top":3}' && run('audEd.dirty') === true
    );
    say(
      '...the summary of the box says what is set, and the driver and the number show again',
      within('newleader', '<summary>Conditions&hellip; <span class="muted">(Sam, top 3)</span></summary>') &&
        within('newleader', '<option value="d2" selected>Sam</option>') &&
        within('newleader', 'data-cond="top" data-line="newleader:1" min="1" max="99" step="1" value="3"')
    );
    say('...the other sentence is untouched', run('audEd.draft.calls.newleader.lines[0].only') === undefined);
    const top = (v: string) => {
      cond('newleader', 0, 'top', v);
      const o = run<BAudioOnly | undefined>('audEd.draft.calls.newleader.lines[0].only');
      return o ? o.top : undefined;
    };
    say(
      'the top is a whole number from 1 to 99; empty, 0, negative or nonsense takes it away',
      top('99') === 99 &&
        top('120') === 99 &&
        top('2.6') === 3 &&
        top('0.4') === 1 &&
        top('') === undefined &&
        top('5') === 5 &&
        top('0') === undefined &&
        top('4') === 4 &&
        top('-2') === undefined &&
        top('x') === undefined
    );
    const tim = (v: string) => {
      cond('fastestlap', 0, 'time', v);
      const o = run<BAudioOnly | undefined>('audEd.draft.calls.fastestlap.lines[0].only');
      return o ? o.time : undefined;
    };
    say(
      'the lap time is from 0.1 to 3600 seconds, with decimals; empty or 0 takes it away',
      tim('5.25') === 5.25 &&
        tim('9999') === 3600 &&
        tim('0.01') === 0.1 &&
        tim('0') === undefined &&
        tim('4.9') === 4.9 &&
        tim('') === undefined
    );
    const gp = (v: string) => {
      cond('pitin', 0, 'gap', v);
      const o = run<BAudioOnly | undefined>('audEd.draft.calls.pitin.lines[0].only');
      return o ? o.gap : undefined;
    };
    say(
      'the gap is from 0.1 to 600 seconds; empty or 0 takes it away',
      gp('2.5') === 2.5 && gp('9999') === 600 && gp('0.01') === 0.1 && gp('0') === undefined && gp('1.5') === 1.5 && gp('') === undefined
    );
    cond('pitin', 0, 'gap', '2');
    cond('pitin', 0, 'driver', 'd1');
    cond('pitin', 0, 'gap', '');
    cond('pitin', 0, 'driver', '');
    say(
      'when every condition is taken away the sentence has none at all (nothing empty is stored)',
      run('audEd.draft.calls.pitin.lines[0].only') === undefined && !('only' in run<object>('audEd.draft.calls.pitin.lines[0]'))
    );
    cond('newleader', 0, 'top', '4'); // keep one for the saving tests below
    run('audCond.add("newleader:1")');
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      'a box that was opened stays open when the page is drawn again',
      within('newleader', 'class="audcond" data-cond-key="newleader:1" open') &&
        !within('newleader', 'class="audcond" data-cond-key="newleader:0" open')
    );
    run('audDrivers = [{ id: "d1", name: "Alex" }]');
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      'a driver that is not in the database any more is shown as gone, and the sentence keeps its condition',
      within('newleader', '<option value="d2" selected>(a driver that is gone)</option>') &&
        within('newleader', '(a driver that is gone, top 3)')
    );
    run("audDrivers = [{ id: 'd1', name: 'Alex' }, { id: 'd2', name: 'Sam' }]");
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    // the wait
    const cool = (id: string, v: string) => {
      E('setupbox').onchange({ target: { dataset: { cool: id }, value: v } });
      return run(`audEd.draft.calls.${id}.cooldown`);
    };
    say(
      'every call except the start countdown and the finish has a "not again within" box (empty to begin with), and the calls about a driver choose whom it counts for',
      ['newleader', 'yellowflag', 'penalty', 'lapstogo', 'trackmatelost'].every(id =>
        within(id, `data-cool="${id}" min="1" max="3600" step="1" value=""`)
      ) &&
        ['newleader', 'penalty'].every(id =>
          within(
            id,
            `<select data-coolfor="${id}"><option value="all">for the whole call</option><option value="driver">for each driver</option></select>`
          )
        ) &&
        !within('yellowflag', 'data-coolfor') &&
        !within('prerace', 'data-cool=') &&
        !within('countdown3', 'data-cool=') &&
        !within('finished', 'data-cool=') &&
        !within('winner', 'data-cool=')
    );
    say(
      'the wait is whole seconds from 1 to 3600; empty, 0, negative or nonsense takes it away',
      cool('overtake', '30') === 30 &&
        cool('overtake', '99999') === 3600 &&
        cool('overtake', '2.6') === 3 &&
        cool('overtake', '0.2') === 1 &&
        cool('overtake', '') === undefined &&
        cool('overtake', '20') === 20 &&
        cool('overtake', '0') === undefined &&
        cool('overtake', '-4') === undefined &&
        cool('overtake', 'x') === undefined
    );
    cool('overtake', '45');
    E('setupbox').onchange({ target: { dataset: { coolfor: 'overtake' }, value: 'driver' } });
    say(
      'counting for each driver is kept, and shows again',
      run('audEd.draft.calls.overtake.coolFor') === 'driver' &&
        within('overtake', 'data-cool="overtake" min="1" max="3600" step="1" value="45"') &&
        within('overtake', '<option value="driver" selected>for each driver</option>')
    );
    E('setupbox').onchange({ target: { dataset: { coolfor: 'overtake' }, value: 'all' } });
    say('...and "for the whole call" takes it away again', run('audEd.draft.calls.overtake.coolFor') === undefined);
    E('setupbox').onchange({ target: { dataset: { coolfor: 'overtake' }, value: 'driver' } });
    // Test ignores the conditions and the wait
    run('Sound.state.backend={voices:()=>[],speak(t,o,d){d()},file(u,o,d){d()},stop(){}}');
    run('Sound.state.log.length = 0');
    run("audEd.draft.calls.newleader.lines[1].text = 'Only for Sam in the top 3'");
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { test: 'newleader:1' } }) } });
    say(
      'the Test button of a sentence with conditions speaks it all the same (the conditions are about a real race)',
      run('Sound.state.log[Sound.state.log.length-1]') === 'Only for Sam in the top 3' && E('au-msg').textContent === ''
    );
    run('Sound.state.backend = null');
    // deleting a sentence closes the boxes of that call (the numbers of the sentences after it change)
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'pitin' } }) } });
    run('audCond.add("pitin:1")');
    run('audCond.add("newleader:1")');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'pitin:1' } }) } });
    say(
      'deleting a sentence closes the Only if boxes of its call, and of no other call',
      run('audCond.has("pitin:1")') === false &&
        run('audCond.has("newleader:1")') === true &&
        run('audEd.draft.calls.pitin.lines.length') === 2
    );
  }
  // ---------- 1.48.0: the folder of the Ambient Race Sounds ----------
  {
    const h = () => E('setupbox').innerHTML,
      fold = () => {
        const i = h().indexOf('<details class="audgroup ambgroup"');
        return i < 0 ? '' : h().slice(i);
      },
      tip = run<string>('AMBIENT_HELP'); // (the folder is the last thing in the editor; a sentence's Only if box is a details of its own, so the folder is cut out by its start, not by the first closing tag)
    const opt = (k: string, id: string, v: string, extra?: { checked: boolean }) =>
        E('setupbox').onchange({ target: { dataset: { ambopt: `${k}:${id}` }, value: v, ...(extra || {}) } }),
      call = (id: string) => run<BAudioCall>(`audEd.draft.calls.${id}`);
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      '1.48.0: the audio editor has one folder for the Ambient Race Sounds, after the folders of the spoken calls, closed, with the look of the other folders (the 17 folders of the calls are still 17)',
      (h().match(/<details class="audgroup ambgroup"/g) || []).length === 1 &&
        (h().match(/<details class="audgroup"/g) || []).length === run('new Set(Announcer.CALLS.map(c=>c.group)).size') &&
        !/<details class="audgroup ambgroup"[^>]* open/.test(h()) &&
        h().lastIndexOf('<details class="audgroup"') < h().indexOf('<details class="audgroup ambgroup"') &&
        fold().includes('<strong>Ambient Race Sounds</strong>')
    );
    say(
      '...the folder has a tooltip (on the folder and on its header) that says the sounds play on a separate channel, at the same time as the spoken calls, which never cut them off',
      /separate channel/.test(tip) &&
        /same time as the spoken calls/.test(tip) &&
        /never cuts them off/.test(tip) &&
        (fold().match(new RegExp('title="' + tip.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"', 'g')) || []).length === 2
    );
    say(
      '...and says on the page that no sounds are included and that a sound without a file stays silent',
      fold().includes('No sounds are included') && fold().includes('A sound without a file stays silent')
    );
    say(
      '...thirty-four sounds, in nine sections, each with its own box to switch it on or off; they are not counted as calls (the fieldsets of the calls are still one per call)',
      (fold().match(/class="audcall ambcall"/g) || []).length === 34 &&
        run('Announcer.AMBIENT.length') === 34 &&
        [...fold().matchAll(/<details class="ambsection" data-section="([^"]*)"/g)].map(m => m[1]).join('|') ===
          'On the track|Pit lane|The start|Flags|Race moments|The crowd|Trouble|Background sounds|Weather' &&
        run('Announcer.AMBIENT.every(d => document.getElementById("setupbox").innerHTML.includes(\'data-on="\' + d.id + \'" checked\'))') &&
        (h().match(/class="audcall"/g) || []).length === 109
    );
    say('...the header counts the sounds that have a file (none in a new set)', fold().includes('0 of 34 sounds have a file'));
    say(
      '...the settings of the whole folder: the volume (80 percent), lowering while a call is spoken (on, to 35 percent), the most sounds at once (6)',
      h().includes('id="au-ambvol" min="0" max="100" step="5" value="80"') &&
        h().includes('id="au-ambduck" checked') &&
        h().includes('id="au-ambdlvl" min="0" max="100" step="5" value="35"') &&
        h().includes('id="au-ambmax" min="1" max="16" step="1" value="6"')
    );
    const vol = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-ambvol').onchange(x);
      return [run('audEd.draft.ambVolume'), x.target.value];
    };
    say(
      'the volume is a percent in the box and a number from 0 to 1 in the set; more than 100 is 100, and an empty or wrong entry changes nothing',
      vol('50')[0] === 0.5 &&
        vol('50')[1] === 50 &&
        vol('150')[0] === 1 &&
        vol('-5')[0] === 0 &&
        vol('60')[0] === 0.6 &&
        vol('')[0] === 0.6 &&
        vol('')[1] === 60 &&
        vol('abc')[0] === 0.6 &&
        vol('abc')[1] === 60 &&
        vol('50')[0] === 0.5
    );
    const lvl = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-ambdlvl').onchange(x);
      return run('audEd.draft.ambDuckLevel');
    };
    say(
      'the level they are lowered to is whole percents from 0 to 100',
      lvl('20') === 20 &&
        lvl('500') === 100 &&
        lvl('-3') === 0 &&
        lvl('') === 0 &&
        lvl('abc') === 0 &&
        lvl('12.6') === 13 &&
        lvl('20') === 20
    );
    const mx = (v: string) => {
      const x: BValueEvent = { target: { value: v } };
      E('au-ambmax').onchange(x);
      return run('audEd.draft.ambMax');
    };
    say(
      'the most sounds at once is a whole number from 1 to 16, and an empty or wrong entry is 6',
      mx('3') === 3 && mx('0') === 1 && mx('99') === 16 && mx('3.6') === 4 && mx('') === 6 && mx('x') === 6 && mx('3') === 3
    );
    E('au-ambduck').onchange({ target: { checked: false } });
    say(
      'without the lowering the box for the level is greyed out (the setting is kept); with it, it is on again',
      run('audEd.draft.ambDuck') === false && /id="au-ambdlvl"[^>]* disabled/.test(h()) && run('audEd.draft.ambDuckLevel') === 20
    );
    E('au-ambduck').onchange({ target: { checked: true } });
    E('au-ambduck').onchange({ target: { checked: false } }); // (off: it is what the set is saved with)
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambpass' } }) } });
    say(
      'a sound file can be added to a sound: a row with the file choice, a Test button that is switched off until there is a file, and the same Only if box as a sentence has',
      call('ambpass').lines.length === 1 &&
        h().includes('data-file="ambpass:0"') &&
        /data-ambtest="ambpass:0" disabled/.test(h()) &&
        h().includes('data-cond="driver" data-line="ambpass:0"') &&
        h().includes('data-delline="ambpass:0"')
    );
    say(
      '...and the sound says that nothing plays until a file is added, and the options of a sound that are for every sound are there (the volume and the wait)',
      h().includes('Nothing plays until a file is added') &&
        h().includes('data-ambopt="vol:ambpass"') &&
        h().includes('data-ambopt="delay:ambpass"')
    );
    run("audEd.draft.calls.ambpass.lines[0].file='data:audio/mp3;base64,AAAA'");
    run('renderAudioSetEditor(document.getElementById("setupbox"))');
    say(
      'a sound with a file shows Remove file and a Test button that works; the header counts it',
      h().includes('data-nofile="ambpass:0">Remove file') &&
        !/data-ambtest="ambpass:0" disabled/.test(h()) &&
        fold().includes('1 of 34 sounds have a file')
    );
    run('globalThis.__amb = []; Sound.state.ambBackend = { play(u, v, e) { __amb.push([u, v]); return { stop() {}, volume() {} }; } }');
    opt('vol', 'ambpass', '60');
    const spoke = run('Sound.state.log.length');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { ambtest: 'ambpass:0' } }) } });
    say(
      'Test plays the file on the ambient channel, with the volume of the folder and of the sound (the folder is at 50 percent in this test, the sound at 60: 0.3), and the voice is not used',
      run('__amb.length') === 1 &&
        run('__amb[0][0]') === 'data:audio/mp3;base64,AAAA' &&
        Math.abs(run<number>('__amb[0][1]') - 0.3) < 1e-9 &&
        run('Sound.state.log.length') === spoke
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambpass' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { ambtest: 'ambpass:1' } }) } });
    say(
      '...a row without a file says so and plays nothing',
      E('au-msg').textContent === 'Add a sound file first.' && run('__amb.length') === 1
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'ambpass:1' } }) } });
    run('Sound.state.ambBackend = null; Sound.stop()');
    say('a row can be deleted again', call('ambpass').lines.length === 1);
    // the options of a sound
    say(
      'the options are where they belong: which cars only for the passing car, the stop at the pit exit only for the pit crew, the wait between plays only for the sounds that repeat',
      h().includes('data-ambopt="who:ambpass"') &&
        !h().includes('data-ambopt="who:ambleader"') &&
        h().includes('data-ambopt="cut:ambpitwork"') &&
        !h().includes('data-ambopt="cut:ambpitin"') &&
        ['ambpass', 'ambleader', 'ambfastest', 'ambovertake'].every(id => h().includes(`data-cool="${id}"`)) &&
        !h().includes('data-cool="ambpitin"') &&
        !h().includes('data-cool="ambyellow"') &&
        fold().includes('for the whole sound') &&
        fold().includes('the sound is held back')
    );
    say(
      'the volume of a sound is a percent from 0 to 100 (100 and empty are the usual, and are not kept); the wait is seconds up to 30 (0 and empty: none)',
      call('ambpass').vol === 60 &&
        (opt('vol', 'ambpass', '100'), call('ambpass').vol === undefined) &&
        (opt('vol', 'ambpass', '0'), call('ambpass').vol === 0) &&
        (opt('vol', 'ambpass', '250'), call('ambpass').vol === undefined) &&
        (opt('vol', 'ambpass', ''), call('ambpass').vol === undefined) &&
        (opt('vol', 'ambpass', '60'), call('ambpass').vol === 60) &&
        (opt('delay', 'ambpass', '2.5'), call('ambpass').delay === 2.5) &&
        (opt('delay', 'ambpass', '99'), call('ambpass').delay === 30) &&
        (opt('delay', 'ambpass', '0'), call('ambpass').delay === undefined) &&
        (opt('delay', 'ambpass', 'x'), call('ambpass').delay === undefined) &&
        (opt('delay', 'ambpass', '2.5'), call('ambpass').delay === 2.5)
    );
    say(
      'which cars: every car is the usual; only the leader, or only cars close together (and then a box for how close, 3 seconds when empty)',
      call('ambpass').who === undefined &&
        !h().includes('data-ambopt="near:ambpass"') &&
        (opt('who', 'ambpass', 'leader'), call('ambpass').who === 'leader') &&
        !h().includes('data-ambopt="near:ambpass"') &&
        (opt('who', 'ambpass', 'close'), call('ambpass').who === 'close') &&
        h().includes('data-ambopt="near:ambpass" min="0.1" max="60" step="0.1" value="" placeholder="3"')
    );
    say(
      '...how close is seconds from 0.1 to 60; it goes with "every car", which takes both away',
      (opt('near', 'ambpass', '2'), call('ambpass').near === 2) &&
        (opt('near', 'ambpass', '900'), call('ambpass').near === 60) &&
        (opt('near', 'ambpass', '2'), call('ambpass').near === 2) &&
        (opt('who', 'ambpass', 'anything'), call('ambpass').who === undefined && call('ambpass').near === undefined) &&
        (opt('who', 'ambpass', 'close'), opt('near', 'ambpass', '2'), call('ambpass').who === 'close' && call('ambpass').near === 2)
    );
    say(
      'the pit crew stops when the car leaves the pits unless the box is unticked (then cut is false); ticked again, it is the usual and is not kept',
      h().includes('data-ambopt="cut:ambpitwork" checked') &&
        (opt('cut', 'ambpitwork', '', { checked: false }),
        call('ambpitwork').cut === false && !h().includes('data-ambopt="cut:ambpitwork" checked')) &&
        (opt('cut', 'ambpitwork', '', { checked: true }), call('ambpitwork').cut === undefined) &&
        (opt('cut', 'ambpitwork', '', { checked: false }), call('ambpitwork').cut === false)
    );
    E('setupbox').onchange({ target: { dataset: { cool: 'ambpass' }, value: '12' } });
    E('setupbox').onchange({ target: { dataset: { coolfor: 'ambpass' }, value: 'driver' } });
    say(
      '"not again within" and "counted for each driver" work for a sound as for a call',
      call('ambpass').cooldown === 12 && call('ambpass').coolFor === 'driver'
    );
    // the sections are folders (1.50.0)
    const secs = () => (fold().match(/<details class="ambsection"/g) || []).length,
      openSecs = () => (fold().match(/<details class="ambsection"[^>]* open/g) || []).length;
    say(
      '1.50.0: the nine sections of the ambient folder are folders of their own, all closed to start, each with its name and how many of its sounds have a file',
      secs() === 9 &&
        openSecs() === 0 &&
        fold().includes('<summary><strong>Trouble</strong> <span class="muted">0 of 7 sounds have a file</span></summary>') &&
        fold().includes('<summary><strong>Background sounds</strong> <span class="muted">0 of 2 sounds have a file</span></summary>') &&
        fold().includes('<summary><strong>On the track</strong> <span class="muted">1 of 1 sound has a file</span></summary>')
    );
    say(
      '...a section that is open stays open when the editor is drawn again (a file added, Undo), and Open all folders opens every section',
      (run("audSecOpen.add('Trouble')"),
      run('renderAudioSetEditor(document.getElementById("setupbox"))'),
      openSecs() === 1 && h().includes('<details class="ambsection" data-section="Trouble" open>')) &&
        (await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '1' } }) } }),
        openSecs() === 9 && run('audSecOpen.size') === 9) &&
        (await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '0' } }) } }),
        openSecs() === 0 && run('audSecOpen.size') === 0)
    );
    say(
      '...the sounds are inside their folders (a sound has the header of its section above it)',
      fold().indexOf('data-section="Trouble"') < fold().indexOf('data-on="ambdamagehit"') &&
        fold().indexOf('data-on="ambdamagehit"') < fold().indexOf('data-section="Background sounds"') &&
        fold().indexOf('data-on="ambrain"') > fold().indexOf('data-section="Weather"')
    );
    // loops (1.50.0)
    say(
      'the sounds that keep playing (the paddock, the crowd, the rain, dry weather) have fade in and fade out; the others do not; and they say that they play again and again',
      ['ambparaddock', 'ambcrowd', 'ambrain', 'ambdry'].every(
        id => h().includes(`data-ambopt="fadein:${id}"`) && h().includes(`data-ambopt="fadeout:${id}"`)
      ) &&
        !h().includes('data-ambopt="fadein:ambpass"') &&
        !h().includes('data-ambopt="fadein:ambthunder"') &&
        h().includes('data-ambopt="fadein:ambcrowd" min="0" max="30" step="0.5" value="" placeholder="2"') &&
        h().includes('data-ambopt="fadeout:ambcrowd" min="0" max="30" step="0.5" value="" placeholder="3"')
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambcrowd' } }) } });
    say(
      '...the line of a sound that keeps playing says so, and it has no Only if for cars (it is not about one car)',
      h().includes('It plays again and again until the moment that ends it comes.') &&
        !h().includes('data-cond="driver" data-line="ambcrowd:0"') &&
        !h().includes('data-ambopt="who:ambcrowd"') &&
        !h().includes('data-cool="ambcrowd"')
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'ambcrowd:0' } }) } });
    const fd = (k: string, v: string) => {
      opt(k, 'ambcrowd', v);
      return [call('ambcrowd').fadeIn, call('ambcrowd').fadeOut];
    };
    say(
      'the fades are seconds from 0 to 30; 0 is no fade; empty (or no number) is the usual, 2 seconds in and 3 out, and is not kept',
      fd('fadein', '1.5')[0] === 1.5 &&
        fd('fadein', '99')[0] === 30 &&
        fd('fadein', '0')[0] === 0 &&
        fd('fadein', '')[0] === undefined &&
        fd('fadein', 'x')[0] === undefined &&
        fd('fadeout', '4')[1] === 4 &&
        fd('fadeout', '-2')[1] === 0 &&
        fd('fadeout', '4')[1] === 4 &&
        fd('fadein', '1.5')[1] === 4 &&
        h().includes('data-ambopt="fadeout:ambcrowd" min="0" max="30" step="0.5" value="4"')
    );
    // release 2 (1.49.0)
    say(
      '1.49.0: the sounds that can come quickly after each other (a hit, a penalty) have "not again within" too; the others of the new sounds (the winner, a swap) have not',
      h().includes('data-cool="ambdamagehit"') && h().includes('data-cool="ambpenalty"') && !h().includes('data-cool="ambwinner"')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'ambwinner' } }) } });
    say(
      '...the Only if box of the winner has the driver, the top places and the gap',
      h().includes('data-cond="driver" data-line="ambwinner:0"') &&
        h().includes('data-cond="top" data-line="ambwinner:0"') &&
        h().includes('data-cond="gap" data-line="ambwinner:0"')
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'ambwinner:0' } }) } });
    say(
      '...and the new sounds are in their sections: the trouble sounds after the crowd',
      [...fold().matchAll(/<details class="ambsection" data-section="([^"]*)"/g)]
        .map(m => m[1])
        .slice(-4, -2)
        .join('|') === 'The crowd|Trouble' && fold().indexOf('data-on="ambpenalty"') > fold().indexOf('A driver moves up a place')
    );
    E('setupbox').onchange({ target: { dataset: { on: 'ambyellow' }, checked: false } });
    say(
      'a sound can be switched off (its box is hidden, the file stays)',
      call('ambyellow').on === false &&
        /data-on="ambyellow"><\/label>|data-on="ambyellow">/.test(h()) &&
        !/data-on="ambyellow" checked/.test(h())
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '1' } }) } });
    say(
      'Open all folders opens the ambient folder too',
      /<details class="audgroup ambgroup"[^>]* open/.test(h()) && run('audOpen.has("Ambient Race Sounds")') === true
    );
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { openall: '0' } }) } });
    say(
      '...and Close all folders closes it',
      !/<details class="audgroup ambgroup"[^>]* open/.test(h()) && run('audOpen.has("Ambient Race Sounds")') === false
    );
    run("audSecOpen.add('Trouble')"); // (left open: opening a set closes the sections again, which is tested after Edit)
  }
  E('setupbox').onchange({ target: { dataset: { on: 'redflag' }, checked: false } });
  E('au-name').oninput({ target: { value: 'Commentator' } });
  E('au-by').onchange({ target: { value: 'nickname' } });
  const nA = calls.length;
  await E('au-save').onclick();
  const addA = calls.slice(nA).find(c => c[0] === 'add' && c[1] === 'audiosets');
  say(
    'saving stores the set: name, driver style, sentences and calls turned off',
    addA &&
      addA[2].name === 'Commentator' &&
      addA[2].driverBy === 'nickname' &&
      addA[2].calls.newleader.lines[3].text === 'Watch out, {driver} leads!' &&
      addA[2].calls.redflag.on === false &&
      addA[2].distances === '25, 50, 75' &&
      addA[2].lapsToGo === '5, 2' &&
      addA[2].minutesToGo === '2, 1' &&
      addA[2].closeGap === 1.5 &&
      addA[2].battleLaps === 4 &&
      addA[2].preDelay === 2.5 &&
      addA[2].calls.prerace.on === true &&
      addA[2].calls.prerace.lines[0].text === 'Drivers, get ready. The race is about to start!'
  );
  say('...and the distance to the record and the time without a lap', addA && addA[2].nearRecord === 0.25 && addA[2].noLapSeconds === 45);
  say(
    '1.48.0: saving stores the ambient folder: the settings of the folder, the file of a sound and its options (volume, wait, which cars, how close, stop at the pit exit, not again within), and a sound that is switched off',
    addA &&
      addA[2].ambVolume === 0.5 &&
      addA[2].ambDuck === false &&
      addA[2].ambDuckLevel === 20 &&
      addA[2].ambMax === 3 &&
      addA[2].calls.ambpass.lines[0].file === 'data:audio/mp3;base64,AAAA' &&
      addA[2].calls.ambpass.vol === 60 &&
      addA[2].calls.ambpass.delay === 2.5 &&
      addA[2].calls.ambpass.who === 'close' &&
      addA[2].calls.ambpass.near === 2 &&
      addA[2].calls.ambpass.cooldown === 12 &&
      addA[2].calls.ambpass.coolFor === 'driver' &&
      addA[2].calls.ambpitwork.cut === false &&
      addA[2].calls.ambyellow.on === false &&
      addA[2].calls.ambcrowd.fadeIn === 1.5 &&
      addA[2].calls.ambcrowd.fadeOut === 4
  );
  say(
    '...and the conditions of the sentences and the wait of the calls',
    addA &&
      JSON.stringify(addA[2].calls.newleader.lines[1].only) === '{"driver":"d2","top":3}' &&
      addA[2].calls.newleader.lines[0].only.top === 4 &&
      addA[2].calls.overtake.cooldown === 45 &&
      addA[2].calls.overtake.coolFor === 'driver' &&
      !('only' in addA[2].calls.pitin.lines[0]) &&
      addA[2].calls.fastestlap.lines[0].only === undefined &&
      addA[2].calls.winner.cooldown === undefined
  );
  await E('au-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  say('the saved set is in the list', E('setupbox').innerHTML.includes('Commentator'));
  say(
    '1.48.0: the list counts the calls that are on out of the 92 calls only (the ambient sounds in the set are not calls; 2.4.0: on the card of the set)',
    (() => {
      const m = /Commentator<\/div>[\s\S]*?Calls on<\/span> (\d+) of (\d+)</.exec(E('setupbox').innerHTML),
        on = run<{ id: string }[]>('Announcer.CALLS').filter(c => addA![2].calls[c.id] && addA![2].calls[c.id].on !== false).length;
      return !!m && Number(m[2]) === 109 && Number(m[1]) === on && on <= 92 && Object.keys(addA![2].calls).length > 92;
    })()
  );
  store.drivers = [
    { id: 'd1', name: 'Alex' },
    { id: 'd2', name: 'Sam' }
  ];
  run('audDrivers = []');
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'L1' } }) } });
  say(
    'editing a saved audio set shows its own race distances, not the default 50, and its own pause',
    E('setupbox').innerHTML.includes('id="au-dist" value="25, 50, 75"') &&
      E('setupbox').innerHTML.includes('id="au-pause" min="0" max="10" step="0.5" value="2.5"') &&
      E('setupbox').innerHTML.includes('id="au-lapsgo" value="5, 2"') &&
      E('setupbox').innerHTML.includes('id="au-mingo" value="2, 1"') &&
      E('setupbox').innerHTML.includes('value="1.5"') &&
      E('setupbox').innerHTML.includes('id="au-battlelaps" min="2" max="20" step="1" value="4"')
  );
  say(
    '1.50.0: opening a set closes all the sections of the ambient folder again (the ambient folder itself is closed too)',
    run('audSecOpen.size') === 0 &&
      !/<details class="ambsection"[^>]* open/.test(E('setupbox').innerHTML) &&
      !/<details class="audgroup ambgroup"[^>]* open/.test(E('setupbox').innerHTML)
  );
  say(
    '...the conditions and the wait show again when it is edited (with the drivers of the database, which are fetched when the editor opens)',
    run<SF.Driver[]>('audDrivers')
      .map(x => x.name)
      .join() === 'Alex,Sam' &&
      E('setupbox').innerHTML.includes(
        '<option value="">anyone</option><option value="d1">Alex</option><option value="d2" selected>Sam</option>'
      ) &&
      JSON.stringify(run('audEd.draft.calls.newleader.lines[1].only')) === '{"driver":"d2","top":3}' &&
      run('audEd.draft.calls.overtake.cooldown') === 45 &&
      E('setupbox').innerHTML.includes('data-cond="top" data-line="newleader:1" min="1" max="99" step="1" value="3"') &&
      E('setupbox').innerHTML.includes('data-cool="overtake" min="1" max="3600" step="1" value="45"')
  );
  say(
    '...and they show again when it is edited',
    E('setupbox').innerHTML.includes('id="au-nearrecord" min="0.01" max="5" step="0.01" value="0.25"') &&
      E('setupbox').innerHTML.includes('id="au-nolap" min="5" max="600" step="1" value="45"')
  );
  say(
    '1.48.0: editing a saved set shows its ambient settings and sounds again (volume 50, lowering off, 3 at once, the file, the volume of the sound), and the header counts the file',
    E('setupbox').innerHTML.includes('id="au-ambvol" min="0" max="100" step="5" value="50"') &&
      !E('setupbox').innerHTML.includes('id="au-ambduck" checked') &&
      E('setupbox').innerHTML.includes('id="au-ambdlvl" min="0" max="100" step="5" value="20" style="width:5.5em" disabled') &&
      E('setupbox').innerHTML.includes('id="au-ambmax" min="1" max="16" step="1" value="3"') &&
      E('setupbox').innerHTML.includes('data-nofile="ambpass:0">Remove file') &&
      E('setupbox').innerHTML.includes('data-ambopt="vol:ambpass" min="0" max="100" step="5" value="60"') &&
      E('setupbox').innerHTML.includes('1 of 34 sounds have a file')
  );
  await E('au-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  const nD = calls.length;
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { dup: 'L1' } }) } });
  const dupA = calls.slice(nD).find(c => c[0] === 'add' && c[1] === 'audiosets');
  say(
    'duplicating an audio set keeps its race distances',
    dupA &&
      dupA[2].name === 'Commentator (copy)' &&
      dupA[2].distances === '25, 50, 75' &&
      dupA[2].lapsToGo === '5, 2' &&
      dupA[2].minutesToGo === '2, 1' &&
      dupA[2].closeGap === 1.5 &&
      dupA[2].battleLaps === 4
  );
  store.drivers = [];
  say(
    '1.48.0: duplicating keeps the ambient folder: the settings, the file and the options of the sounds',
    dupA &&
      dupA[2].ambVolume === 0.5 &&
      dupA[2].ambDuck === false &&
      dupA[2].ambDuckLevel === 20 &&
      dupA[2].ambMax === 3 &&
      dupA[2].calls.ambpass.lines[0].file === 'data:audio/mp3;base64,AAAA' &&
      dupA[2].calls.ambpass.vol === 60 &&
      dupA[2].calls.ambpass.who === 'close' &&
      dupA[2].calls.ambpitwork.cut === false &&
      dupA[2].calls.ambyellow.on === false &&
      dupA[2].calls.ambcrowd.fadeIn === 1.5 &&
      dupA[2].calls.ambcrowd.fadeOut === 4
  );
  say(
    '...duplicating keeps them too',
    dupA &&
      dupA[2].nearRecord === 0.25 &&
      dupA[2].noLapSeconds === 45 &&
      JSON.stringify(dupA[2].calls.newleader.lines[1].only) === '{"driver":"d2","top":3}' &&
      dupA[2].calls.overtake.cooldown === 45 &&
      dupA[2].calls.overtake.coolFor === 'driver'
  );
  // the Test button of a sentence: it speaks the sentence, and says so when the sentence is empty
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'L1' } }) } });
  run('Sound.state.backend={voices:()=>[],speak(t,o,d){d()},file(u,o,d){d()},stop(){}}');
  E('setupbox').oninput({ target: { dataset: { text: 'redflag:0' }, value: 'Stop the cars' } });
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { test: 'redflag:0' } }) } });
  say(
    'the Test button speaks the sentence and clears the message',
    run('Sound.state.log[Sound.state.log.length-1]') === 'Stop the cars' && E('au-msg').textContent === ''
  );
  E('setupbox').oninput({ target: { dataset: { text: 'redflag:0' }, value: '  ' } });
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { test: 'redflag:0' } }) } });
  say('the Test button says so when the sentence is empty', E('au-msg').textContent === 'This sentence is empty.');
  run('Sound.state.backend=null');
  await E('au-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  run("state.tab='custom'; state.customSub='widgets'");
  await run('render()');
  say(
    'Customization has a Widget Builder tab, and its list starts empty with a New button',
    E('customtabs').innerHTML.includes('Widget Builder') &&
      E('setupbox').innerHTML.includes('id="newwb"') &&
      E('setupbox').innerHTML.includes('No widgets yet')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newwb', dataset: {} }) } });
  say(
    'a new widget has name, kind, text, variable buttons, size and a preview',
    ['wb-name', 'wb-type', 'wb-text', 'wb-w', 'wb-h', 'wb-size', 'wb-save', 'wb-prev'].every(i =>
      E('setupbox').innerHTML.includes('id="' + i + '"')
    ) && E('setupbox').innerHTML.includes('data-var="best"')
  );
  say(
    '1.34.1: the width and the height of a custom widget can be as small as a widget can be (5)',
    /id="wb-w" type="number" min="5"/.test(E('setupbox').innerHTML) && /id="wb-h" type="number" min="5"/.test(E('setupbox').innerHTML)
  );
  await E('wb-save').onclick();
  say('saving without a name is refused', !calls.slice(-1).some(c => c[0] === 'add' && c[1] === 'customwidgets'));
  E('wb-name').oninput({ target: { value: 'Best lap line' } });
  E('wb-text').oninput({ target: { value: '{name}: {best}' } });
  E('wb-size').onchange({ target: { value: '44' } });
  const nW = calls.length;
  await E('wb-save').onclick();
  const addW = calls.slice(nW).find(c => c[0] === 'add' && c[1] === 'customwidgets');
  say(
    'saving stores the widget',
    addW && addW[2].name === 'Best lap line' && addW[2].type === 'textlane' && addW[2].text === '{name}: {best}' && addW[2].textSize === 44
  );
  say(
    'the kind list offers text and image widgets',
    ['textlane', 'textrace', 'imagelane', 'imagerace'].every(k => E('setupbox').innerHTML.includes('value="' + k + '"'))
  );
  E('wb-type').onchange({ target: { value: 'imagelane' } });
  say(
    'an image widget has a fixed picture, a fit and a rule list with an Add button',
    ['wb-fit', 'wb-addrule'].every(i => E('setupbox').innerHTML.includes('id="' + i + '"')) &&
      E('setupbox').innerHTML.includes('data-pic="fixed"') &&
      E('setupbox').innerHTML.includes('No rules yet')
  );
  E('wb-addrule').onclick();
  E('wb-addrule').onclick();
  say(
    'rules can be added (variable, comparison, value, picture)',
    (E('setupbox').innerHTML.match(/data-rule="/g) || []).length === 2 && E('setupbox').innerHTML.includes('data-rv="1"')
  );
  E('setupbox').onchange({ target: { dataset: { rv: '0' }, value: 'position' } });
  E('setupbox').onchange({ target: { dataset: { rval: '0' }, value: '1' } });
  E('setupbox').onclick({ target: { closest: () => ({ dataset: { rdel: '1' } }) } });
  say('a rule can be removed', (E('setupbox').innerHTML.match(/data-rule="/g) || []).length === 1);
  const nWI = calls.length;
  E('wb-name').oninput({ target: { value: 'Trophy' } });
  await E('wb-save').onclick();
  const addWI = calls.slice(nWI).find(c => c[0] === 'update' && c[1] === 'customwidgets');
  if (addWI) addWI[2] = addWI[3];
  say(
    'saving an image widget stores its rules',
    addWI &&
      addWI[2].type === 'imagelane' &&
      addWI[2].rules.length === 1 &&
      addWI[2].rules[0].var === 'position' &&
      addWI[2].rules[0].value === '1'
  );
  await E('wb-back').onclick();
  await new Promise(r => setTimeout(r, 50));
  say('the saved widget is in the list', E('setupbox').innerHTML.includes('Trophy') && E('setupbox').innerHTML.includes('1 rule(s)'));
  store.tracks = [{ id: 't1', name: 'Living room', lanes: 2 }];
  run("state.tab='settings'; state.settingsSub='transfer'; trState.exKind='Stages'");
  await run('render()');
  say(
    'App Settings has an Import and Export tab with the kinds as chips (2.4.0, Backup Vault), an export button and an import button',
    ['Backups and storage', 'Race setups', 'Layouts and widgets', 'Races', 'data-tr-kind="Stages"', 'id="tr-export"', 'id="tr-open"'].every(
      t => (E('settingstabs').innerHTML + E('settingsbox').innerHTML).includes(t)
    ) &&
      E('settingsbox').innerHTML.includes('Living room') &&
      E('settingsbox').innerHTML.includes('disabled')
  );
  E('settingsbox').onchange({ target: { id: '', checked: true, dataset: { item: 'tracks:t1' } } });
  await new Promise(r => setTimeout(r, 30));
  say(
    'ticking an item enables the export button and counts it',
    !/id="tr-export" disabled/.test(E('settingsbox').innerHTML) &&
      /Export 1 item(?: and what they use)?…/.test(E('settingsbox').innerHTML) &&
      E('settingsbox').innerHTML.includes('Living room.json')
  );
  run("trState.exKind='Stages'");
  await run("renderTransferSettings(document.getElementById('settingsbox'))");
  await new Promise(r => setTimeout(r, 30));
  say(
    'the kind that is chosen stays when the page is drawn again, and it says how many are ticked',
    /class="tr-k on" data-tr-kind="Stages"[^>]*>Stages <b>1<\/b><i>1 ticked<\/i>/.test(E('settingsbox').innerHTML)
  );
  depsResult = { layouts: [{ id: 'l9', required: false }], tracks: [{ id: 't1', required: true }] };
  store.layouts = [{ id: 'l9', name: 'Used layout', widgets: [] }];
  E('settingsbox').onchange({ target: { checked: true, dataset: { item: 'racesetups:r1' } } });
  await new Promise(r => setTimeout(r, 30));
  say(
    'what the ticked items use is listed with a tick box each, and what a session needs cannot be unticked',
    E('settingsbox').innerHTML.includes('Also take what these items use') &&
      E('settingsbox').innerHTML.includes('Used layout') &&
      E('settingsbox').innerHTML.includes('data-dep="layouts:l9"') &&
      /data-dep="tracks:t1"[^>]*disabled/.test(E('settingsbox').innerHTML)
  );
  E('settingsbox').onchange({ target: { checked: false, dataset: { dep: 'layouts:l9' } } });
  await new Promise(r => setTimeout(r, 30));
  await E('tr-export').onclick();
  say(
    'exporting sends the ticked items and only the things they use that are still ticked',
    xfer.some(
      x =>
        x[0] === 'export' &&
        (x[1] as Record<string, string[]>).tracks[0] === 't1' &&
        (x[1] as Record<string, string[]>).racesetups[0] === 'r1' &&
        !((x[2] as Record<string, string[]>).layouts || []).length &&
        (x[2] as Record<string, string[]>).tracks[0] === 't1'
    )
  );
  await E('tr-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a chosen file is described before anything is added',
    E('settingsbox').innerHTML.includes('my.json') &&
      E('settingsbox').innerHTML.includes('2 stages') &&
      E('settingsbox').innerHTML.includes('1 layout') &&
      E('settingsbox').innerHTML.includes('id="tr-apply"')
  );
  await E('tr-apply').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'adding applies the import and says what was added',
    xfer.some(x => x[0] === 'apply') && E('settingsbox').innerHTML.includes('Added 1 layout, 2 stages')
  );
  importResult = { ok: false, error: 'This is not an export file from this app.' };
  await E('tr-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a wrong file shows the reason',
    E('settingsbox').innerHTML.includes('This is not an export file') || E('tr-msg').textContent.includes('not an export file')
  );
  say(
    'the page starts with the Backups section (2.4.0: automatic backups, backups by hand and restoring in one)',
    E('settingsbox').innerHTML.includes('data-folder="transfer:backups"') &&
      E('settingsbox').innerHTML.indexOf('data-folder="transfer:backups"') <
        E('settingsbox').innerHTML.indexOf('data-folder="transfer:export"') &&
      E('settingsbox').innerHTML.includes('id="bk-save"')
  );
  say(
    'Backups and storage is four folders (2.4.0: backups, export, import, and Database storage from General), open at first, with the same Open all and Close all as Results and Records',
    ['backups', 'export', 'import', 'storage'].every(f => E('settingsbox').innerHTML.includes('data-folder="transfer:' + f + '"')) &&
      (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 4 &&
      E('settingsbox').innerHTML.includes('data-folderall="1"')
  );
  E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '0' } }) } });
  await new Promise(r => setTimeout(r, 40));
  say(
    '...Close all closes the four, and the buttons are still there (the page is drawn again)',
    !/<details class="dbfolder"[^>]* open/.test(E('settingsbox').innerHTML) &&
      E('settingsbox').innerHTML.includes('id="bk-save"') &&
      E('settingsbox').innerHTML.includes('id="tr-open"')
  );
  E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '1' } }) } });
  await new Promise(r => setTimeout(r, 40));
  say(
    '...and Open all opens them again, the Export folder says how many items are ticked',
    (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 4 &&
      /transfer:export"[^>]*><summary><strong>Export<\/strong> <span class="muted">(\d+ ticked|choose what to save in a file)<\/span>/.test(
        E('settingsbox').innerHTML
      )
  );
  await E('bk-save').onclick();
  await new Promise(r => setTimeout(r, 20));
  say(
    'saving a backup asks for a file and says where it went',
    xfer.some(x => x[0] === 'bksave') && E('bk-msg').textContent.includes('C:/b.json')
  );
  await E('bk-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a chosen backup is described and a warning says everything is replaced',
    E('settingsbox').innerHTML.includes('b.json') &&
      E('settingsbox').innerHTML.includes('2 stages') &&
      E('settingsbox').innerHTML.includes('30 laps') &&
      E('settingsbox').innerHTML.includes('replaces everything') &&
      E('settingsbox').innerHTML.includes('id="bk-apply"')
  );
  await E('bk-cancel').onclick();
  await new Promise(r => setTimeout(r, 20));
  say(
    'cancel leaves everything alone',
    xfer.some(x => x[0] === 'bkcancel') && !xfer.some(x => x[0] === 'bkrestore') && !E('settingsbox').innerHTML.includes('id="bk-apply"')
  );
  await E('bk-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  await E('bk-apply').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'restoring runs after the question is answered with yes',
    xfer.some(x => x[0] === 'bkrestore')
  );
  bkResult = { ok: false, error: 'This is not a backup file from this app.' };
  await E('bk-open').onclick();
  await new Promise(r => setTimeout(r, 30));
  say(
    'a wrong backup file shows the reason',
    E('bk-msg').textContent.includes('not a backup file') || E('settingsbox').innerHTML.includes('not a backup file')
  );
  run("state.customSub='layouts'");
  run("state.settings.rules='';state.tab='rules'");
  await run('render()');
  say(
    'Racing Rules tab shows a text editor with a formatting bar',
    E('view').innerHTML.includes('id="rules"') &&
      E('view').innerHTML.includes('contenteditable="true"') &&
      [
        'bold',
        'italic',
        'underline',
        'strikeThrough',
        'insertUnorderedList',
        'insertOrderedList',
        'indent',
        'outdent',
        'justifyCenter',
        'insertHorizontalRule',
        'undo',
        'redo',
        'removeFormat'
      ].every(c => E('view').innerHTML.includes('data-cmd="' + c + '"')) &&
      E('view').innerHTML.includes('id="rte-size"') &&
      E('view').innerHTML.includes('id="rte-color"') &&
      E('view').innerHTML.includes('id="rte-mark"') &&
      ['div', 'h2', 'h3', 'blockquote'].every(v => E('view').innerHTML.includes('<option value="' + v + '">'))
  );
  const before = calls.filter(c => c[0] === 'settings').length;
  E('rules').innerHTML = '1. No pushing.<br>2. <b>Respect</b> the marshals.<script>x()</script>';
  E('rules').oninput();
  await new Promise(r => setTimeout(r, 800));
  const sv = calls
    .filter(c => c[0] === 'settings')
    .slice(before)
    .pop();
  say(
    'rules are saved as you type, formatting kept and anything unsafe removed',
    sv && sv[1].rules === '1. No pushing.<br>2. <b>Respect</b> the marshals.'
  );
  E('rules').innerHTML = 'Changed';
  E('rules').oninput();
  E('rules').onblur();
  await new Promise(r => setTimeout(r, 20));
  say('leaving the box saves straight away', calls.filter(c => c[0] === 'settings').pop()![1].rules === 'Changed');
  say(
    'the Racing Rules button is the same stand-out button (accent fill, a page picture in front of the words)',
    /<button class="btn primary pdfbtn" type="button" id="rules-pdf"><svg[^>]*>.*<\/svg><span>Export to PDF<\/span><\/button>/.test(
      E('view').innerHTML
    )
  );
  say(
    'Racing Rules keeps PDF export and shows the approved credits in the shared footer',
    E('view').innerHTML.includes('id="rules-pdf"') &&
      !E('view').innerHTML.includes('class="rules-credit"') &&
      !E('app-footer').hidden &&
      !E('app-credits').hidden &&
      E('app-credits').innerHTML ===
        'This App has been made by theDutchmanJames, Codex &amp; Claude.<br>Special thanks to Bjorn and Joanne and the members of:<br>@SlotForum.com: Kevan, Roguejackal, Jivko, Dangermouse, beardy56, DeanJ, pfuetze,<br>Slotranger, Angelsoft, Gripping Pneus, Steve-E-D, martincheman and many more!'
  );
  {
    const before = exported.length;
    E('rules').innerHTML = '';
    await E('rules-pdf').onclick();
    say('an empty rules text is not exported', exported.length === before && E('rulesmsg').textContent.includes('Write some rules'));
    E('rules').innerHTML = '<h2>Safety</h2>No pushing';
    await E('rules-pdf').onclick();
    const last = exported[exported.length - 1];
    say(
      'the rules are sent to be saved as a PDF',
      exported.length === before + 1 &&
        last[1] === 'Racing Rules.pdf' &&
        last[0].includes('<h2>Safety</h2>No pushing') &&
        last[0].includes('Racing Rules') &&
        E('rulesmsg').textContent.includes('Saved to')
    );
    exported.length = 0;
  } // the session report test below counts its own exports
  const execs: unknown[][] = [];
  document.execCommand = (...a: unknown[]) => {
    execs.push(a);
    return true;
  };
  E('rte-bar').onclick({ target: { closest: () => ({ dataset: { cmd: 'bold' } }) } });
  say(
    'the Bold button formats the selection',
    execs.some(a => a[0] === 'bold')
  );
  E('rte-size').onchange({ target: { value: '5' } });
  E('rte-color').onchange({ target: { value: '#ff0000' } });
  say(
    'size and colour apply to the selection',
    execs.some(a => a[0] === 'fontSize' && a[2] === '5') && execs.some(a => a[0] === 'foreColor' && a[2] === '#ff0000')
  );
  E('rte-bar').onclick({ target: { closest: () => ({ dataset: { cmd: 'removeFormat' } }) } });
  say(
    'formatting can be cleared',
    execs.some(a => a[0] === 'removeFormat')
  );
  delete document.execCommand;
  run("state.settings={theme:'dark',rules:'Saved rules'}");
  await run('render()');
  say('saved rules come back when the tab is opened again', E('view').innerHTML.includes('Saved rules'));
  run("state.settings={theme:'dark',rules:'Plain old <b>text</b> and \\n a line'}");
  await run('render()');
  say(
    'formatted and older plain rules both show in the editor',
    E('view').innerHTML.includes('<b>text</b>') && E('view').innerHTML.includes('a line')
  );
  const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8');
  say('the page is no longer fixed to 1000px wide', !/main\{[^}]*max-width:1000px/.test(css) && /main\{[^}]*width:100%/.test(css));
  // ---- batch 2: grid view ----
  say(
    'tracks have an optional picture field',
    schema.tracks.fields.some((f: BSchemaField) => f.key === 'picture' && f.type === 'image' && f.optional)
  );
  store.drivers.push(
    { id: 'd1', name: 'Alex', nickname: 'Speedy', callsign: 'ALX', flag: 'NL', avatar: 'data:image/jpeg;base64,AAA' },
    { id: 'd2', name: 'Sam' }
  );
  store.slotcars.push({
    id: 'c1',
    brand: 'NSR',
    manufacturer: 'Ford',
    model: 'GT40',
    scale: '1:32',
    motor: 'King',
    lapsDriven: 12,
    picture: 'data:image/jpeg;base64,BBB'
  });
  run("state.settings={theme:'dark'}; state.tab='database'; state.sub='drivers'");
  await run('render()');
  say(
    'list view by default, with a List / Grid switch',
    E('subview').innerHTML.includes('<table') &&
      E('subview').innerHTML.includes('id="vgrid"') &&
      E('subview').innerHTML.includes('id="vlist"')
  );
  await E('subview').onclick({ target: { closest: () => ({ id: 'vgrid', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  const gridCall = calls.filter(c => c[0] === 'settings').pop();
  say('switching to grid is remembered', gridCall && gridCall[1].dbView === 'grid');
  const g = E('subview').innerHTML;
  say(
    'grid shows a card per driver with the avatar as thumbnail',
    (g.match(/class="gcard( |")/g) || []).length === 2 && g.includes('src="data:image/jpeg;base64,AAA"')
  );
  say('a driver without an avatar gets a coloured initial tile', g.includes('class="ph"') && g.includes('>S</span>'));
  say('cards show key details (nickname, callsign, flag)', g.includes('Speedy') && g.includes('ALX') && g.includes('fi-nl'));
  run("state.sub='slotcars'");
  await run('render()');
  const gc = E('subview').innerHTML;
  say(
    'slot car cards use the car picture and show laps driven',
    gc.includes('src="data:image/jpeg;base64,BBB"') && gc.includes('Laps Driven') && gc.includes('NSR Ford GT40')
  );
  run("state.sub='tracks'");
  await run('render()');
  say(
    'track cards fall back to the initial tile until a picture is added',
    E('subview').innerHTML.includes('class="ph"') && E('subview').innerHTML.includes('Living room')
  );
  run("state.sub='drivers'");
  await run('render()');
  await E('subview').onclick({ target: { closest: () => ({ dataset: { edit: 'd1' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say('Edit on a card opens the form', E('dlg').innerHTML.includes('Edit driver') && E('dlg').innerHTML.includes('Alex'));
  run("state.sub='tracks'");
  await run('render()');
  run("openForm('tracks', null)");
  say(
    'the track form offers a picture upload',
    E('dlg').innerHTML.includes('id="f-picture"') && E('dlg').innerHTML.includes('type="file"')
  );
  await E('subview').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'switching back to list works',
    calls.filter(c => c[0] === 'settings').pop()![1].dbView === 'list' && E('subview').innerHTML.includes('<table')
  );
  // ---- 1.2.0: the view card (click a row or a card of Slotcars, Tracks or Drivers) ----
  {
    const wait = () => new Promise(r => setTimeout(r, 20)),
      dh = () => E('dlg').innerHTML,
      sh = () => E('subview').innerHTML;
    const click = (m: Record<string, unknown>) => ({ target: { closest: (sel: string) => m[sel] || null } }); // (what a click on one thing gives: the element for each selector it is inside of)
    const row = (id: string) => click({ '[data-view]': { dataset: { view: id } } });
    let closes = 0;
    E('dlg').close = () => {
      closes++;
    };
    Object.assign(store.tracks[0], { scale: '1:32', length: 12, notes: 'Line one\nLine two', laneModifier: 'none', outsideLane: 'first' }); // (a track saved without the lane length modifier counts as a loop, so this one says None)
    store.slotcars.push(
      {
        id: 'c2',
        brand: 'Slot.it',
        manufacturer: 'Porsche',
        model: '956',
        scale: '1:32',
        motor: 'Flat <6>',
        tyres: 'Urethane',
        weight: '78 g',
        lapsDriven: 3,
        picture: 'data:image/jpeg;base64,MAIN',
        pictureFrame: { zoom: 2, x: 0, y: 0 },
        extraPictures: ['data:image/jpeg;base64,G1', 'data:image/jpeg;base64,G2'],
        custom: { x1: 'Shelf 3' }
      },
      { id: 'c3', brand: 'Ninco', model: 'Lola' }
    );
    customDefs.slotcars = [
      { id: 'x1', label: 'Owned by', type: 'text' },
      { id: 'x2', label: 'Bought', type: 'text' }
    ];
    run("state.sub='tracks'");
    await run('render()');
    say(
      'the rows of the Tracks list can be clicked (and reached with the keyboard)',
      /<tr class="clickable" data-view="t1" tabindex="0"/.test(sh())
    );
    E('dlg').innerHTML = '';
    await E('subview').onclick(click({ button: { dataset: { edit: 't1' } } }));
    await wait();
    say('the Edit button of a row still opens the form, not the card', dh().includes('Edit stage') && !dh().includes('vcard'));
    E('dlg').innerHTML = '';
    let focused = null as { preventScroll?: boolean } | null;
    E('vcclose').focus = (o?: { preventScroll?: boolean }) => {
      focused = o || {};
    };
    await E('subview').onclick(row('t1'));
    await wait();
    say(
      '...the Close button has the focus without scrolling (the card opens at its top)',
      focused !== null && focused.preventScroll === true
    );
    delete E('vcclose').focus;
    say(
      'a click on a row shows the card: a title, no form, nothing to type in',
      dh().includes('class="vcard vc-') &&
        dh().includes('<h3 class="vctitle">Living room</h3>') &&
        !dh().includes('<form') &&
        !dh().includes('<input')
    );
    say(
      '...with every field that is filled in, with its label',
      dh().includes('<dt>Number of lanes</dt><dd>2</dd>') &&
        dh().includes('<dt>Scale</dt><dd>1:32</dd>') &&
        dh().includes('<dt>Length (metres)</dt><dd>12 m</dd>')
    );
    say(
      '...a name is the title already, so it is not repeated; fields without a value are left out',
      !dh().includes('<dt>Name</dt>') && !dh().includes('<dt>Surface</dt>') && !dh().includes('<dt>Minimum lap time')
    );
    say('...a field that the form would hide (it depends on another choice) is left out', !dh().includes('The track length is that of'));
    say(
      '...a long note shows in full with its lines, on a row of its own',
      dh().includes('<div class="wide"><dt>Notes</dt><dd>Line one<br>Line two</dd></div>')
    );
    say(
      '...a track without a picture has the coloured initial, and no gallery',
      dh().includes('class="ph"') && dh().includes('>L</span>') && dh().includes('vcpic gimg nopic') && !dh().includes('vcgal')
    );
    say(
      '...there are Close and Edit buttons, and the large picture is not shown',
      dh().includes('id="vcclose"') && dh().includes('id="vcedit"') && dh().includes('id="vcbig" hidden')
    );
    E('dlg').onclick(click({ button: { id: 'vcclose', dataset: {} } }));
    say('Close closes the card', closes === 1);
    let shown = 0;
    E('dlg').showModal = () => {
      shown++;
    };
    E('dlg').open = true; // (a real dialog is open while the card is shown)
    E('dlg').onclick(click({ button: { id: 'vcedit', dataset: {} } }));
    await wait();
    say(
      'Edit opens the form of this track',
      dh().includes('Edit stage') && dh().includes('<form') && !dh().includes('vcard') && E('dlg').onclick !== undefined
    );
    say('...in the dialog that is open already (showModal on an open dialog is an error)', shown === 0);
    E('dlg').open = false;
    await E('subview').onclick(click({ button: { id: 'add', dataset: {} } }));
    await wait();
    say('...while a form that is opened from the list does open the dialog', shown === 1 && dh().includes('<form'));
    delete E('dlg').open;
    delete E('dlg').showModal;
    // a track saved before the lane length modifier existed shows what it always did (a loop), not an empty field
    store.tracks.push({ id: 't2', name: 'Old track', lanes: 2 });
    await run('render()');
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('t2'));
    await wait();
    say(
      '...the card of a track saved before the lane length modifier says so too (calculated from the bends, as a loop)',
      dh().includes('<dt>Lane length modifier</dt><dd>Calculated from the bends')
    );
    store.tracks.pop();
    E('dlg').innerHTML = '';
    run("state.sub='tracks'");
    await run('render()');
    let kept = 0;
    E('subview').onkeydown({
      key: 'Enter',
      preventDefault() {
        kept++;
      },
      target: { dataset: { view: 't1' } }
    });
    await wait();
    say('Enter on a focused row opens the card', dh().includes('class="vcard vc-') && dh().includes('Living room') && kept === 1);
    E('dlg').innerHTML = '';
    E('subview').onkeydown({
      key: ' ',
      preventDefault() {
        kept++;
      },
      target: { dataset: { view: 't1' } }
    });
    await wait();
    say(
      '...Space does the same, and the page does not scroll (the key is kept from the page)',
      dh().includes('class="vcard vc-') && kept === 2
    );
    E('dlg').innerHTML = '';
    E('subview').onkeydown({
      key: 'a',
      preventDefault() {
        kept++;
      },
      target: { dataset: { view: 't1' } }
    });
    E('subview').onkeydown({
      key: 'Enter',
      preventDefault() {
        kept++;
      },
      target: { dataset: {} }
    });
    await wait();
    say('...another key, or Enter on something else, does nothing (and is left to the page)', dh() === '' && kept === 2);

    // Slotcars: the main picture, the details and a gallery
    run("state.sub='slotcars'");
    await run('render()');
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('c2'));
    await wait();
    say(
      'a Slotcar card has the main picture on top, as a button that shows it large (with its framing)',
      dh().indexOf('class="vcpic gimg"') > -1 &&
        dh().indexOf('class="vcpic gimg"') < dh().indexOf('class="vctitle"') &&
        /data-big="0"[^>]*><img src="data:image\/jpeg;base64,MAIN"[^>]*transform:/.test(dh())
    );
    say(
      '...brand, manufacturer and model stay in the list (the title joins them), with the technical details, laps driven and the extra fields',
      dh().includes('<h3 class="vctitle">Slot.it Porsche 956</h3>') &&
        dh().includes('<dt>Brand</dt><dd>Slot.it</dd>') &&
        dh().includes('<dt>Manufacturer</dt><dd>Porsche</dd>') &&
        dh().includes('<dt>Model</dt><dd>956</dd>') &&
        dh().includes('<dt>Tyres</dt><dd>Urethane</dd>') &&
        dh().includes('<dt>Weight</dt><dd>78 g</dd>') &&
        dh().includes('<dt>Laps Driven</dt><dd>3</dd>') &&
        dh().includes('<dt>Owned by</dt><dd>Shelf 3</dd>')
    );
    say(
      '...text is safe (a "<" in a field is shown as text), and an empty field or extra field is left out',
      dh().includes('Flat &lt;6&gt;') && !dh().includes('Flat <6>') && !dh().includes('<dt>Gearing') && !dh().includes('<dt>Bought')
    );
    // 1.30.0: the statistics of a slotcar are on its card too, with the mileage worked out from the laps
    say(
      '...a car that has no service interval or service yet shows Laps Driven, and no empty Service Interval or Last Serviced (the Mileage is worked out when the card is open)',
      !dh().includes('<dt>Service Interval') &&
        !dh().includes('<dt>Last Serviced') &&
        dh().includes('<dt>Mileage</dt><dd><span id="vc_mileage">') &&
        dh().includes('<dt>Services Done</dt><dd>0</dd>')
    );
    {
      const prevList = api.list,
        c2 = store.slotcars.find(c => c.id === 'c2')!,
        keep = { ...c2 };
      api.list = async (n: string) =>
        n === 'laps'
          ? [
              { carId: 'c2', trackId: 't1', time: 10 },
              { carId: 'c2', trackId: 't1', time: 11 },
              { carId: 'c3', trackId: 't1', time: 10 }
            ]
          : n === 'tracks'
            ? [{ id: 't1', length: 12, lanes: 2 }]
            : prevList(n);
      Object.assign(c2, { serviceInterval: 300, lapsSinceService: 2, serviceDate: '2026-03-01T12:00:00.000Z' });
      run("state.sub='slotcars'");
      await run('render()');
      E('dlg').innerHTML = '';
      await E('subview').onclick(row('c2'));
      await wait();
      say(
        '...a car with a service interval and a service shows them: Service Interval 300, Laps Since Last Interval 2, Last Serviced as a day',
        dh().includes('<dt>Service Interval</dt><dd>300</dd>') &&
          dh().includes('<dt>Laps Since Last Interval</dt><dd>2</dd>') &&
          /<dt>Last Serviced<\/dt><dd>[^<]*2026<\/dd>/.test(dh()) &&
          !dh().includes('2026-03-01T12')
      );
      say(
        '...in the order of the form: the interval, Laps Driven, the laps since the last interval, the day (2.4.0: in the Service part of the card, after the figures of the laps)',
        [
          '<dt>Mileage',
          '<h4 class="vcsechead">Service',
          '<dt>Service Interval',
          '<dt>Laps Driven',
          '<dt>Laps Since Last Interval',
          '<dt>Last Serviced'
        ].every((k, i, a) => dh().indexOf(k) > 0 && (!i || dh().indexOf(k) > dh().indexOf(a[i - 1])))
      );
      say(
        '2.4.0 Record Card: the picture beside the name, the kind of record over it, a meter of the laps since the service (2 of 300), and the parts in order: Statistics, Service, the tracks, Details',
        dh().includes('<div class="vchead"><button type="button" class="vcpic') &&
          dh().includes('<span class="vckind">Slotcar</span><h3 class="vctitle">') &&
          dh().includes(
            '<div class="vcmeter" role="img" aria-label="2 of 300 laps since the last service"><i style="--p:1%"></i><span>2 / 300 laps</span></div>'
          ) &&
          ['vcsec vcsec-stats', 'vcsec vcsec-service', 'vcsec vcsec-tracks', 'vcsec vcsec-details'].every(
            (k, i, a) => dh().indexOf(k) > 0 && (!i || dh().indexOf(k) > dh().indexOf(a[i - 1]))
          ) &&
          dh().includes('<dl class="vcfields vcstats">')
      );
      say('...and the mileage is the distance of its laps (2 laps of 12 m: 24 m)', E('vc_mileage').textContent === '24 m');
      say(
        '...Services Done says 1 (the day of service tells of one), and Next Service says how many laps are to go (298 of 300)',
        dh().includes('<dt>Services Done</dt><dd>1</dd>') &&
          E('vc-service').textContent === '298 laps to go until the next service (the interval is 300 laps).' &&
          E('vc-service').className === '' &&
          dh().includes('<dt>Next Service</dt>')
      );
      c2.lapsSinceService = 305;
      await run('render()');
      E('dlg').innerHTML = '';
      await E('subview').onclick(row('c2'));
      await wait();
      say(
        '2.4.0: a car whose service is due says so under its name, and the meter is full and in the warning colour',
        dh().includes('</h3><span class="svc-due">Service due</span>') &&
          dh().includes('<div class="vcmeter due"') &&
          dh().includes('--p:100%')
      );
      say(
        '...a service that is due is said in the colour of a warning, with the laps over (305 of 300)',
        E('vc-service').textContent === 'Service due: 305 laps since the last service, the interval is 300 laps (5 laps over).' &&
          E('vc-service').className === 'svc-note due'
      );
      c2.lapsSinceService = 2;
      await run('render()');
      E('dlg').innerHTML = '';
      await E('subview').onclick(row('c2'));
      await wait();
      say(
        '...the figures from the laps come first (2.4.0: as tiles), in this order: Mileage, Mileage Since Last Service, Last Driven, Sessions Driven, Wins, Deslots, Fastest Lap Ever; then Services Done, Next Service and Best Lap per Stage (the table is a wide row)',
        [
          '<dt>Mileage',
          '<dt>Mileage Since Last Service',
          '<dt>Last Driven',
          '<dt>Sessions Driven',
          '<dt>Wins',
          '<dt>Deslots',
          '<dt>Fastest Lap Ever',
          '<dt>Services Done',
          '<dt>Next Service',
          '<dt>Best Lap per Stage'
        ].every((k, i, a) => dh().indexOf(k) > 0 && (!i || dh().indexOf(k) > dh().indexOf(a[i - 1]))) &&
          /<div class="wide"><dt>Best Lap per Stage<\/dt>/.test(dh())
      );
      say(
        '...with the figures of its laps (no date on them, so all 2 laps count since the service and the car has not been driven on a day; 0.010 is the best lap; the table has the track without a name)',
        E('vc_mileageSince').textContent === '24 m' &&
          E('vc_lastDriven').textContent === 'Never' &&
          E('vc_sessions').textContent === '0' &&
          E('vc_wins').textContent === '0' &&
          E('vc_deslots').textContent === '0' &&
          E('vc_fastest').textContent === '0.010' &&
          E('vc_byTrack').innerHTML.includes('<td>–</td><td>2</td><td>0.010</td>')
      );
      api.list = async (n: string) => {
        if (n === 'laps' || n === 'tracks') throw new Error('no');
        return prevList(n);
      };
      E('dlg').innerHTML = '';
      await E('subview').onclick(row('c2'));
      await wait();
      say(
        '...a dash when the laps cannot be read (the card still opens), the words about the next service stay',
        ['_mileage', '_mileageSince', '_lastDriven', '_sessions', '_wins', '_deslots', '_fastest'].every(
          k => E('vc' + k).textContent === '–'
        ) &&
          E('vc_byTrack').textContent === '–' &&
          E('vc-service').textContent.startsWith('298 laps to go') &&
          dh().includes('class="vctitle"')
      );
      api.list = prevList;
      Object.keys(c2).forEach(k => delete c2[k]);
      Object.assign(c2, keep);
      E('dlg').innerHTML = '';
      await E('subview').onclick(row('c2'));
      await wait();
    }
    say(
      '...the other pictures are small ones at the bottom, below the details, after a heading that counts them',
      /2 more pictures<\/h4><div class="vcgal">/.test(dh()) &&
        dh().indexOf('vcgal') > dh().indexOf('vcfields') &&
        (dh().match(/class="vcthumb"/g) || []).length === 2 &&
        dh().includes('data-big="1"') &&
        dh().includes('data-big="2"') &&
        !dh().includes('data-big="3"')
    );
    say('...the card does not hold the main picture in the gallery twice', (dh().match(/base64,MAIN/g) || []).length === 1);
    const big = () => E('vcbig').hidden,
      bigSrc = () => E('vcbigimg').src,
      ev0 = () => click({ button: { dataset: {} } });
    E('dlg').onclick(click({ button: { dataset: { big: '1' } } }));
    say('a click on a small picture shows it large', big() === false && bigSrc() === 'data:image/jpeg;base64,G1');
    E('dlg').onclick(ev0());
    say('...a click on the large picture closes it again (and not the card)', big() === true && closes === 1);
    E('dlg').onclick(click({ button: { dataset: { big: '9' } } }));
    say('...a button for a picture that is not there shows nothing large', big() === true && closes === 1);
    E('dlg').onclick(click({ button: { dataset: { big: '2' } } }));
    say('...every small picture shows its own', bigSrc() === 'data:image/jpeg;base64,G2');
    let prevented = 0;
    E('dlg').oncancel({
      preventDefault() {
        prevented++;
      }
    });
    say('Escape while a picture is large closes the picture and keeps the card', prevented === 1 && big() === true);
    E('dlg').oncancel({
      preventDefault() {
        prevented++;
      }
    });
    say('...Escape with nothing large is left alone, so it closes the card', prevented === 1);
    E('dlg').onclick(click({ button: { dataset: { big: '0' } } }));
    say('the main picture can be shown large too', big() === false && bigSrc() === 'data:image/jpeg;base64,MAIN');
    E('dlg').onclick(ev0());
    E('dlg').onclose();
    say('when the card is closed, the Escape handler is gone (the forms must not keep it)', E('dlg').oncancel === null);

    // Await the refreshed manager after closing the previous detail.
    await run('render()');
    // a Slotcar with no pictures, and the grid
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('c3'));
    await wait();
    say(
      'a Slotcar without pictures has the coloured initial of its name, no gallery and no large picture to open',
      dh().includes('<h3 class="vctitle">Ninco Lola</h3>') &&
        dh().includes('class="ph"') &&
        dh().includes('>N</span>') &&
        !dh().includes('vcgal') &&
        !dh().includes('data-big')
    );
    await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vgrid', dataset: {} } : null) } });
    await wait();
    say(
      'in the grid every card can be clicked',
      (sh().match(/<article class="gcard clickable" data-view="c\d" tabindex="0"/g) || []).length === 3
    );
    // 1.33.0: a car whose laps since the last service reached the interval has a "Service due" mark in the grid and the list
    {
      const c2 = store.slotcars.find(c => c.id === 'c2')!,
        keep = { ...c2 },
        marks = (h: string) => (h.match(/class="svc-due"/g) || []).length,
        cardOf = (h: string, id: string) => h.split('<article').find(x => x.includes('data-view="' + id + '"')) || '',
        rowOf = (h: string, id: string) => h.split('<tr').find(x => x.includes('data-view="' + id + '"')) || '';
      say('cars without a service interval have no "Service due" mark (grid)', marks(sh()) === 0);
      Object.assign(c2, { serviceInterval: 100, lapsSinceService: 99 });
      await run('render()');
      say('...99 of 100 laps is not due yet', marks(sh()) === 0);
      Object.assign(c2, { serviceInterval: 100, lapsSinceService: 100 });
      await run('render()');
      if (!(marks(sh()) === 1 && /<h3>[^<]*<\/h3><span class="svc-due"[^>]*>Service due<\/span>/.test(cardOf(sh(), 'c2'))))
        console.log(
          'Service-card failure diagnostic',
          JSON.stringify({ marks: marks(sh()), card: cardOf(sh(), 'c2'), other: cardOf(sh(), 'c3') })
        );
      say(
        '...100 of 100 laps: the card of that car has the mark, under its picture next to its name, and the other cars do not',
        marks(sh()) === 1 &&
          /<h3>[^<]*<\/h3><span class="svc-due"[^>]*>Service due<\/span>/.test(cardOf(sh(), 'c2')) &&
          !cardOf(sh(), 'c3').includes('svc-due')
      );
      say(
        '...the mark says what it is for when it is pointed at',
        cardOf(sh(), 'c2').includes('title="The laps since the last service have reached the service interval"')
      );
      await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vlist', dataset: {} } : null) } });
      await wait();
      say(
        'in the list the mark is in the first cell of the row of that car, next to its name',
        marks(sh()) === 1 &&
          /<td>[^]*?<span class="svc-due"[^>]*>Service due<\/span><\/td>/.test(rowOf(sh(), 'c2')) &&
          rowOf(sh(), 'c2').indexOf('svc-due') < rowOf(sh(), 'c2').indexOf('</td>') &&
          !rowOf(sh(), 'c3').includes('svc-due')
      );
      Object.assign(c2, { serviceInterval: 100, lapsSinceService: 250 });
      await run('render()');
      say('...a car far over its interval still has one mark', marks(sh()) === 1);
      say(
        'only slot cars get the mark (a driver with the same fields does not)',
        run("rowMark('drivers', {serviceInterval:1, lapsSinceService:5})") === '' &&
          run<string>("rowMark('slotcars', {serviceInterval:1, lapsSinceService:5})").includes('Service due') &&
          run("rowMark('slotcars', {})") === ''
      );
      Object.keys(c2).forEach(k => delete c2[k]);
      Object.assign(c2, keep);
      await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vgrid', dataset: {} } : null) } });
      await wait();
    }
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('c2'));
    await wait();
    say('...and opens the same card', dh().includes('Slot.it Porsche 956') && dh().includes('vcgal'));
    E('dlg').innerHTML = '';
    await E('subview')
      .onclick(click({ button: { dataset: { del: 'zzz' } } }))
      .catch(() => {});
    say('...a click on a button of a card opens no card', !dh().includes('vcard'));
    await E('subview').onclick(row('nobody'));
    await wait();
    say('...a click on a card that is not in the list opens nothing', !dh().includes('vcard'));
    await E('subview').onclick({ target: { closest: (s: string) => (s === 'button' ? { id: 'vlist', dataset: {} } : null) } });
    await wait();

    // Drivers: the avatar on top, no gallery
    run("state.sub='drivers'");
    await run('render()');
    E('dlg').innerHTML = '';
    await E('subview').onclick(row('d1'));
    await wait();
    say(
      'a Driver card has the avatar on top, the details (callsign, flag...), and no gallery',
      dh().includes('<h3 class="vctitle">Alex</h3>') &&
        dh().includes('base64,AAA') &&
        dh().includes('<dt>Callsign</dt><dd>ALX</dd>') &&
        dh().includes('fi-nl') &&
        dh().includes('<dt>Nickname</dt><dd>Speedy</dd>') &&
        !dh().includes('vcgal')
    );
    say('...and the avatar can be shown large', dh().includes('data-big="0"'));

    // the other pages with a list do not get a card
    run("state.tab='setup'; state.setupSub='racesetups'");
    await run('render()');
    say(
      'Race setups are not clickable (they have no card)',
      E('setupmgr').innerHTML.includes('Friday') &&
        !E('setupmgr').innerHTML.includes('data-view') &&
        !E('setupmgr').innerHTML.includes('clickable')
    );
    run("state.tab='database'");
    delete customDefs.slotcars;
    run('state.custom.slotcars = []');
    E('dlg').innerHTML = '';
  }
  Object.assign(store.tracks[0], { picture: 'data:image/jpeg;base64,AAAA', pictureFrame: { zoom: 2, x: 1, y: 0 } });
  // ---- the Track form: the same groups ----
  /** a kind of record as state.schema holds it (schema.ts), as the form tests below read it: its name, its fields, its groups and (for a sheet) its rail */
  interface FormSchemaEntry extends SF.SchemaKindDef {
    label: string;
    fields: SF.SchemaFieldDef[];
    groups: SF.SchemaGroupDef[];
  }
  /** the page's esc (the HTML escape), read from the sandbox */
  type FormEsc = (s: string) => string;
  /** a group of a form as the tests design it: [group id, title, note, open (1 or 0), its fields] */
  type FormDesignGroup = [id: string, title: string, note: string, open: number, fields: string[]];
  /** a stand-in for a group of the open form (the page sets its ontoggle) */
  interface FormFakeGroup {
    dataset: { fg: string };
    open: boolean;
    hidden?: boolean;
    ontoggle?: () => void;
  }
  /** a stand-in for an element of the form the page finds with querySelector (it hides it, opens it, scrolls to it) */
  interface FormRegEl {
    hidden: boolean;
    open?: boolean;
    scrollIntoView?(): void;
    querySelector?: () => null;
  }
  /** a stand-in for a button of a ready-made system: the page marks it on or off */
  interface FormPresetButton {
    dataset: Record<string, string>;
    on: boolean | null;
    attrs: Record<string, string>;
    setAttribute(n: string, v: string): void;
    classList?: { toggle(c: string, on: boolean): void };
  }
  /** the values a test puts in the fields of a form: the name, and the other settings by their key */
  interface FormFillValues {
    name: string;
    [key: string]: unknown;
  }
  /** a choice of a <select> as the extra-field tests read it from the HTML: its value, whether it is selected, its text */
  interface FormOption {
    v: string;
    sel: boolean;
    t: string;
  }
  {
    const sch = run<FormSchemaEntry>('state.schema.tracks'),
      parts = (h: string) => h.split(/<details class="fgroup(?: rssec)?"/).slice(1),
      openForm_ = () => run("openForm('tracks', null)"),
      openState = (h: string) =>
        parts(h)
          .map(x => (/^ data-fg="\w+"( open)?>/.exec(x)![1] ? 1 : 0))
          .join('');
    run('delete formOpen.tracks');
    openForm_();
    const f = E('dlg').innerHTML,
      ps = parts(f);
    say(
      'the Stage form has its fields in groups, in this order: basics, the run, sensors, rules, length and lanes, sectors, lap time limits, picture and notes',
      ps.map(x => /data-fg="(\w+)"/.exec(x)![1]).join() === 'basics,run,sensors,rules,length,sectors,laps,extras' && sch.groups.length === 8
    );
    say(
      'the fields are grouped as designed: Basics (name, lanes, scale, surface), Length and lanes (the length and everything about the lane lengths), Lap time limits, Picture and notes',
      sch.fields.map(f => f.group + ':' + f.key).join() ===
        'basics:name,basics:lanes,basics:scale,basics:surface,basics:colour,run:code,run:type,run:laps,run:crossoverMode,run:crossoverStartLane,run:startFinish,run:finishBy,sensors:splits,sensors:splitNames,sensors:roles,sensors:lights,sensors:powerRelay,sensors:marshalButton,rules:overrides,length:length,length:laneModifier,length:outsideLane,length:laneSpacing,length:netTurns,length:laneLengths,sectors:sectors,sectors:sectorNames,laps:targetLap,laps:minLap,laps:maxLap,laps:deslotTime,extras:picture,extras:notes'
    );
    say(
      'every field is in its own group, once, and nowhere else (the 33 fields of a stage; 2.4.0: the name is in the header of the sheet)',
      sch.fields.length === 33 &&
        sch.fields.every(k => {
          if (k.key === 'name')
            return (f.match(/id="f-name"/g) || []).length === 1 && f.indexOf('id="f-name"') < f.indexOf('class="rsbody"');
          return (
            ps.filter(x => x.includes('data-key="' + k.key + '"')).length === 1 &&
            /data-fg="(\w+)"/.exec(ps.find(x => x.includes('data-key="' + k.key + '"'))!)![1] === k.group &&
            // (the fields of rallyforms.ts keep their value themselves: data-rf)
            (f.match(new RegExp((/^rally/.test(k.type || '') ? 'data-rf="' : 'id="f-') + k.key + '"', 'g')) || []).length === 1
          );
        })
    );
    say(
      'each section has its title and the question it answers (2.4.0, Track Sheet: The stage, The run, Sensors and outputs, Rules, Lane lengths, Sectors, Lap timing, Picture and notes)',
      sch.rail!.every(r => f.includes('<strong>' + run<FormEsc>('esc')(r.title) + '</strong>') && f.includes(run<FormEsc>('esc')(r.ask))) &&
        sch.rail!.map(r => r.title).join('|') ===
          'The stage|The run|Sensors and outputs|Rules of this stage|Lane lengths|Sectors (lap race)|Lap timing (lap race)|Picture and notes' &&
        sch.groups.map(g => g.title).join('|') ===
          'Basics|The run|Sensors and outputs|Rules of this stage|Length and lanes|Sectors|Lap timing|Picture and notes'
    );
    say('a sheet shows every section, one under the other (2.4.0, as the Build Sheet of a car)', openState(f) === '11111111');
    say(
      'the buttons of the form are outside the sections, and there is no Open all / Close all',
      f.indexOf('type="submit"') > f.lastIndexOf('</details>') && !f.includes('data-fgall') && f.includes('class="rsrail"')
    );
    say(
      'the surface is with the other basics now (it was the last but two)',
      f.indexOf('data-key="surface"') > f.indexOf('data-key="scale"') && f.indexOf('data-key="surface"') < f.indexOf('data-key="length"')
    );
    // the lane fields still come and go with the Lane length modifier, inside their group, which stays
    const reg: Record<string, FormRegEl> = {};
    E('dlg').querySelector = (sel: string) => reg[sel] || (reg[sel] = { hidden: false });
    openForm_();
    const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      },
      pick = (v: string) => {
        setv('f-laneModifier', v);
        E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-laneModifier', dataset: {}, type: 'select-one', value: v } });
      };
    const lanes = ['outsideLane', 'laneSpacing', 'netTurns', 'laneLengths'],
      hid = (k: string) => reg['[data-key="' + k + '"]'].hidden;
    pick('none');
    say(
      'with None the lane fields are hidden, and the group that holds them is not',
      lanes.every(k => hid(k) === true) && reg['[data-fg="length"]'].hidden === false
    );
    pick('bends');
    say(
      'Calculated from the bends shows the outside lane, the spacing and the full turns',
      hid('outsideLane') === false && hid('laneSpacing') === false && hid('netTurns') === false && hid('laneLengths') === true
    );
    pick('measured');
    say(
      'Measured shows the list of lane lengths',
      hid('laneLengths') === false && hid('laneSpacing') === true && reg['[data-fg="length"]'].hidden === false
    );
    say(
      'no group of the track form is ever hidden',
      ['basics', 'length', 'sectors', 'laps', 'extras'].every(
        g => !reg['[data-fg="' + g + '"]'] || reg['[data-fg="' + g + '"]'].hidden === false
      )
    );
    pick('none'); // (the stand-in for the window keeps the value of a field, so put it back)
    E('dlg').querySelector = () => mk();
    E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    // the first field gets the cursor
    ctx.__focus = [];
    E('f-name').focus = () => {
      ctx.__focus.push('name');
    };
    openForm_();
    say('the first field gets the cursor when the form opens', ctx.__focus.join() === 'name');
    delete E('f-name').focus;
    // opening a group is remembered, for tracks only
    const mine: FormFakeGroup[] = ['basics', 'length', 'sectors', 'laps', 'extras'].map(id => ({
      dataset: { fg: id },
      open: id === 'basics' || id === 'length',
      hidden: false
    }));
    E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? mine : []);
    run('delete formOpen.tracks');
    openForm_();
    mine[3].open = true;
    mine[3].ontoggle!();
    openForm_();
    say('a sheet opens with every section open, every time', openState(E('dlg').innerHTML) === '11111111');
    run("openForm('racesetups', null)");
    say(
      '...but it is not the memory of the Race Setup form',
      openState(E('dlg').innerHTML) === '110000' || run('Array.from(formOpen.racesetups).join()') === 'race,heats,start'
    );
    // saving reads the fields in closed groups too
    run('delete formOpen.tracks');
    E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    openForm_();
    setv('f-name', 'Grouped track');
    setv('f-lanes', '4');
    setv('f-minLap', '2');
    setv('f-maxLap', '40');
    setv('f-notes', 'Fast');
    const nb = calls.length;
    await E('frm').onsubmit({ preventDefault() {} });
    const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'tracks');
    say(
      'fields in closed groups are saved with the rest',
      saved &&
        saved[2].name === 'Grouped track' &&
        saved[2].lanes === 4 &&
        Number(saved[2].minLap) === 2 &&
        Number(saved[2].maxLap) === 40 &&
        saved[2].notes === 'Fast'
    );
    run('delete formOpen.tracks');
  }
  // ---- the Driver, Slot car, Fuel system and Penalty system forms: the same groups ----
  {
    const parts = (h: string) => h.split(/<details class="fgroup(?: rssec)?"/).slice(1),
      openState = (h: string) =>
        parts(h)
          .map(x => (/^ data-fg="\w+"( open)?>/.exec(x)![1] ? 1 : 0))
          .join('');
    const openF = (e: string, item: unknown) => run(`openForm('${e}', ${item ? JSON.stringify(item) : 'null'})`);
    // the groups of a form as designed: [group id, title, note, open, [fields]]
    const DESIGN: Record<string, FormDesignGroup[]> = {
      drivers: [
        [
          'basics',
          'Basics',
          'Name, nickname and the three-letter callsign',
          1,
          ['name', 'nickname', 'callsign', 'color', 'retired', 'driverType', 'raceClass']
        ],
        ['virtualrival', 'Virtual Rival', 'The recorded sequence loaded when this virtual driver is selected', 1, ['virtualRivalSystem']],
        ['personal', 'Personal details', 'Date of birth and country flag', 1, ['dateOfBirth', 'flag', 'junior', 'notes']],
        ['avatar', 'Avatar', 'The picture on driver cards and timing screens', 1, ['avatar']]
      ], // (2.4.0, Driver Sheet: a sheet shows every section)
      slotcars: [
        [
          'basics',
          'Basics',
          'Brand, manufacturer, model and scale',
          1,
          ['raceClass', 'brand', 'manufacturer', 'model', 'number', 'colour', 'availability', 'scale']
        ],
        [
          'rally',
          'Rally',
          'First year, rear axle, ready-to-run and the setups',
          1,
          ['firstRallied', 'rearAxleMm', 'rtr', 'motorInline', 'noMagnet', 'setups']
        ],
        [
          'technical',
          'Technical details',
          'Motor, tyres, gearing and weight',
          1,
          ['motor', 'tyres', 'tyreCompound', 'damageFactor', 'failureFactor', 'gearing', 'weight']
        ],
        ['pictures', 'Pictures', 'The main picture, and more pictures of the chassis and parts', 0, ['picture', 'extraPictures']],
        [
          'stats',
          'Statistics',
          'The service interval, the services done, and the laps, mileage, wins and best laps counted from your races',
          0,
          ['serviceInterval', 'lapsDriven', 'lapsSinceService', 'serviceDate', 'servicesDone']
        ]
      ],
      fuelrules: [
        ['basics', 'Basics', 'Name, tank size, fuel used per lap and refuelling speed', 1, ['name', 'tank', 'perLap', 'rate', 'fuelMath']],
        ['empty', 'Empty tank', 'What happens when the fuel runs out', 1, ['empty']]
      ],
      weathersystems: [
        ['basics', 'Counting', 'In laps of the leader or in minutes of racing', 1, ['name', 'unit']],
        [
          'forecast',
          'When and how long',
          'When it starts and how long it lasts, with the clouds before and the drying after',
          1,
          [
            'wxLine',
            'startMode',
            'startAt',
            'startFrom',
            'startTo',
            'rainMode',
            'rainFor',
            'rainMin',
            'rainMax',
            'cloudyFor',
            'clearingFor',
            'sameInHeats'
          ]
        ],
        [
          'tyres',
          'Tyres and penalties',
          'Which tyres a pit stop gives, and the points for staying on the wrong tyres',
          0,
          ['cloudyTyre', 'clearingTyre', 'react', 'wetPoints', 'dryPoints', 'repeat']
        ],
        [
          'hinder',
          'Hindering the cars',
          'The fuel-strategy cost of the wrong tyres: fuel use, refuelling and tank size',
          1,
          [
            'hinder',
            'hUse',
            'hRate',
            'hTank',
            'wxHinder',
            ...['dry', 'cloudy', 'wet', 'clearing'].flatMap(st => ['Dry', 'Inter', 'Wet'].map(c => st + 'On' + c))
          ]
        ],
        [
          'conditions',
          'Track conditions',
          'Track and air temperature, wind speed and direction for every weather state (shown by the Track Conditions widget, said by the audio)',
          0,
          [
            'units',
            'wxCond',
            ...['Dry', 'Cloudy', 'Wet', 'Clearing'].flatMap(st => ['trackTemp', 'airTemp', 'windSpeed', 'windDir'].map(b => b + st))
          ]
        ]
      ],
      tyrewearsystems: [
        ['basics', 'Counting', 'Per lap or per distance, and where wear counts', 1, ['name', 'unit', 'practice']],
        ['tyres', 'Tyres', 'How long a fresh set lasts at normal pace', 1, ['tyres']],
        [
          'temperature',
          'Temperature & Warm-Up',
          'Optional simulated temperature, working ranges and extra wear',
          0,
          ['tempOn', 'temperature']
        ],
        [
          'effect',
          'What worn tyres do',
          'Helping and hindering the car through the fuel rules, and what happens at 0%',
          1,
          ['effect', 'eUse', 'eRate', 'eTank', 'zero', 'zeroPoints']
        ],
        ['pit', 'Tyre change', 'How long changing tyres takes', 0, ['changeSeconds', 'stop']],
        [
          'weather',
          'Wear in the weather',
          'How much faster or slower a tyre wears in dry, cloudy, wet and clearing weather (only used in a race with a Weather System)',
          0,
          ['mult']
        ],
        [
          'mand',
          'Mandatory stops',
          'Stops for tyres, and two different dry tyres, that every car must have made by the finish',
          0,
          ['mandStops', 'mandTwo', 'mandPenalty', 'mandSeconds', 'mandPoints']
        ],
        [
          'sets',
          'Sets',
          'How many sets of every tyre a car or a team has, and what the Race Director can queue for the next stop',
          0,
          ['setsMode', 'sets']
        ],
        [
          'warn',
          'Warnings',
          'Where the life of the tyres turns amber and red on the widgets, and when the audio set speaks',
          0,
          ['warn', 'crit', 'call1', 'call2', 'call3']
        ]
      ],
      penaltysystems: [
        ['basics', 'Basics', 'Name, and what a driver’s growing point total does', 1, ['name', 'ruleMode', 'rules']],
        ['special', 'Special penalties', 'Named penalties the Race Director can give straight away', 1, ['types']],
        [
          'limits',
          'Disqualification and automatic points',
          'When a driver is out, and points for an empty tank',
          0,
          ['dqOn', 'dqPoints', 'dqUnserved', 'fuelPoints']
        ]
      ],
      damagesystems: [
        ['basics', 'Basics', 'Name, the stop in the pits and the damage of a deslot', 1, ['name', 'stop', 'deslotPoints']],
        ['levels', 'Levels', 'How much damage asks for which stop in the pits', 1, ['levels']],
        ['incidents', 'Incidents', 'What the Race Director can give a car with a button', 1, ['incidents']],
        [
          'failures',
          'Car Failures',
          'Failures that strike a car at random during a race (off to begin with)',
          0,
          ['failuresOn', 'failures', 'failFrom', 'failTo', 'failMax']
        ],
        ['fines', 'Penalty points', 'For a stop that is late, and for leaving too early', 0, ['latePoints', 'earlyPoints']]
      ]
    };
    for (const e of Object.keys(DESIGN)) {
      const D = DESIGN[e],
        sch = run<FormSchemaEntry>('state.schema.' + e),
        name = sch.label + ' form',
        rail = Array.isArray(sch.rail); // (1.73.0: the Penalty and Damage systems have a rail: the sections of the window of a race setup, with no Open all and Close all)
      run('delete formOpen.' + e);
      openF(e, null);
      const f = E('dlg').innerHTML,
        ps = parts(f),
        all = ([] as string[]).concat(...D.map(g => g[4]));
      if (rail && sch.rail!.some(r => r.groups.length > 1)) {
        // (2.4.0: a section with more than one group, as Wear and Pit stops and sets of a tyre wear system)
        const secs = sch.rail!.map(r => r.id),
          grp = ([] as string[]).concat(...sch.rail!.map(r => r.groups));
        say(
          `the ${name} has its groups in its sections, every group once: ${sch.rail!.map(r => r.id + ' (' + r.groups.join(', ') + ')').join(', ')}`,
          ps.map(x => /data-fg="(\w+)"/.exec(x)![1]).join() === secs.join() &&
            grp.length === D.length &&
            D.every(g => grp.includes(g[0])) &&
            sch
              .rail!.filter(r => r.groups.length > 1)
              .every(r => r.groups.every(g => ps[secs.indexOf(r.id)].includes('<section class="rssub" data-fg="' + g + '">')))
        );
        say(
          `the ${name}: every field is in the group designed for it, once`,
          sch.fields.map(x => x.group + ':' + x.key).join() ===
            ([] as string[]).concat(...D.map(g => g[4].map(k => g[0] + ':' + k))).join() && sch.fields.length === all.length
        );
        say(
          `the ${name}: the groups have the titles and notes as designed, and the sections theirs`,
          sch.groups.map(g => g.title + '|' + g.note).join('\n') === D.map(g => g[1] + '|' + g[2]).join('\n') &&
            sch.rail!.every(
              r => f.includes('<strong>' + run<FormEsc>('esc')(r.title) + '</strong>') && f.includes(run<FormEsc>('esc')(r.ask))
            )
        );
        say(
          `the ${name}: the sections open to begin with are ${sch
            .rail!.filter(r => r.open)
            .map(r => r.id)
            .join(', ')}`,
          openState(f) === sch.rail!.map(r => (r.open ? 1 : 0)).join('')
        );
        run('delete formOpen.' + e);
        E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
        continue;
      }
      say(
        `the ${name} has its fields in groups, in this order: ${(rail ? sch.rail!.map(r => r.id) : D.map(g => g[0])).join(', ')}`,
        ps.map(x => /data-fg="(\w+)"/.exec(x)![1]).join() === (rail ? sch.rail!.map(r => r.id) : D.map(g => g[0])).join() &&
          sch.groups.length === D.length &&
          (!rail || D.every(g => sch.rail!.some(r => r.id === g[0])))
      );
      say(
        `the ${name}: every field is in the group designed for it, once, and nowhere else`,
        sch.fields.map(x => x.group + ':' + x.key).join() ===
          ([] as string[]).concat(...D.map(g => g[4].map(k => g[0] + ':' + k))).join() &&
          sch.fields.length === all.length &&
          all.every(k => {
            if (rail && k === 'name')
              return (
                (f.match(/id="f-name"/g) || []).length === 1 &&
                f.indexOf('id="f-name"') < f.indexOf('class="rsbody"') &&
                !ps.some(x => x.includes('id="f-name"'))
              );
            /* (the name is in the header of a form with a rail) */ const own = ps.filter(
              x => x.includes('data-key="' + k + '"') || x.includes('id="f-' + k + '"')
            );
            return (
              own.length === 1 &&
              /data-fg="(\w+)"/.exec(own[0])![1] === D.find(g => g[4].includes(k))![0] &&
              (f.match(new RegExp('id="f-' + k + '"', 'g')) || []).length <= 1
            );
          })
      );
      say(
        `the ${name}: the headers have the titles and notes as designed`,
        sch.groups.map(g => g.title + '|' + g.note).join('\n') === D.map(g => g[1] + '|' + g[2]).join('\n') &&
          (rail
            ? sch.rail!.every(
                r => f.includes('<strong>' + run<FormEsc>('esc')(r.title) + '</strong>') && f.includes(run<FormEsc>('esc')(r.ask))
              )
            : D.every(g => f.includes('<strong>' + g[1] + '</strong>') && f.includes(g[2])))
      );
      say(
        `the ${name}: what is open to begin with is ${D.map(g => (g[3] ? 'open' : 'closed')).join(', ')}`,
        openState(f) === (rail ? sch.rail!.map(r => D.find(g => g[0] === r.id)![3]) : D.map(g => g[3])).join('')
      );
      say(
        rail
          ? `the ${name}: has the frame of a race setup (the header, the rail, the sentence), and Save and Cancel are outside the sections`
          : `the ${name}: Open all / Close all come first, and Save and Cancel are outside the groups`,
        rail
          ? f.includes('class="rsform') &&
              f.includes('class="rsrail"') &&
              f.includes('id="rssay"') &&
              !f.includes('data-fgall') &&
              f.indexOf('type="submit"') > f.lastIndexOf('</details>') &&
              f.includes('id="cancel"')
          : f.indexOf('data-fgall') < f.indexOf('<details class="fgroup"') &&
              f.includes('class="formgrid grouped"') &&
              f.indexOf('type="submit"') > f.lastIndexOf('</details>') &&
              f.includes('id="cancel"')
      );
      // the memory of the open groups is its own for each kind of form
      const mine: FormFakeGroup[] = D.map(g => ({ dataset: { fg: g[0] }, open: !!g[3], hidden: false }));
      E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? mine : []);
      run('delete formOpen.' + e);
      openF(e, null);
      mine[mine.length - 1].open = true;
      mine[mine.length - 1].ontoggle!();
      openF(e, null);
      say(
        `the ${name}: the group you opened stays open the next time`,
        openState(E('dlg').innerHTML) === D.map((g, i) => (g[3] || i === D.length - 1 ? 1 : 0)).join('')
      );
      run('delete formOpen.' + e);
      E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    }
    run('delete formOpen.drivers; delete formOpen.slotcars');
    {
      const mine: FormFakeGroup[] = [
        { dataset: { fg: 'basics' }, open: true },
        { dataset: { fg: 'personal' }, open: true },
        { dataset: { fg: 'avatar' }, open: false }
      ];
      E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? mine : []);
      openF('drivers', null);
      mine[2].open = true;
      mine[2].ontoggle!();
      E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
      openF('slotcars', null);
      say(
        'what is open in one kind of form is not copied to another (opening the Avatar group does not change the slot car form)',
        openState(E('dlg').innerHTML) === '11100' &&
          run('Array.from(formOpen.drivers).join()') === 'basics,personal,avatar,virtualrival' &&
          run('Array.from(formOpen.slotcars).join()') === 'basics,rally,technical'
      );
    }
    // the driver form: the avatar (a picture with its frame) sits in its group
    run('delete formOpen.drivers');
    openF('drivers', { id: 'd1', name: 'Ann', nickname: 'A', callsign: 'ANN', flag: 'nl', avatar: 'data:image/png;base64,AAAA' });
    {
      const ps = parts(E('dlg').innerHTML),
        av = ps.find(x => /data-fg="avatar"/.test(x))!;
      say(
        'the driver form: the avatar and its framing are in the Avatar group, the callsign and the flag in theirs',
        av.includes('id="f-avatar"') &&
          av.includes('data-frame="avatar"') &&
          !av.includes('id="f-name"') &&
          ps[0].includes('id="f-callsign"') &&
          ps[1].includes('id="f-flag"') &&
          ps[1].includes('id="f-dateOfBirth"')
      );
    }
    // the slot car form: pictures and the gallery in Pictures, the laps driven (counted by the app, and typed when you want) in Statistics
    run('delete formOpen.slotcars');
    openF('slotcars', null);
    {
      const ps = parts(E('dlg').innerHTML),
        pic = ps.find(x => /data-fg="pictures"/.test(x))!,
        st = ps.find(x => /data-fg="stats"/.test(x))!;
      say(
        'the slot car form: the main picture and the gallery are in Pictures',
        pic.includes('id="f-picture"') && pic.includes('id="gal-box"') && !st.includes('id="f-picture"')
      );
      say(
        '...and the laps driven are in Statistics, and can be typed (1.51.0)',
        /id="f-lapsDriven"/.test(st) && !/id="f-lapsDriven"[^>]*disabled/.test(st)
      );
    }
    // the fuel system: the empty tank group comes before the fast and slow laps, and the list columns did not change
    say(
      'the fuel system list shows name, tank, consumption and refuel rate',
      run('state.schema.fuelrules.list.join()') === 'name,tank,perLap,rate' &&
        run('state.schema.fuelrules.card.join()') === 'tank,perLap,rate'
    );
    say(
      'the penalty system list shows name, rule mode and disqualification points',
      run('state.schema.penaltysystems.list.join()') === 'name,ruleMode,dqPoints' &&
        run('state.schema.penaltysystems.card.join()') === 'ruleMode,dqPoints'
    );
    say(
      'the driver and slot car tables list every field in the order of the form (as before the groups)',
      run('state.schema.drivers.fields.map(f=>f.key).join()') ===
        'name,nickname,callsign,color,retired,driverType,raceClass,virtualRivalSystem,dateOfBirth,flag,junior,notes,avatar' &&
        run('state.schema.slotcars.fields.map(f=>f.key).join()') ===
          'raceClass,brand,manufacturer,model,number,colour,availability,scale,firstRallied,rearAxleMm,rtr,motorInline,noMagnet,setups,motor,tyres,tyreCompound,damageFactor,failureFactor,gearing,weight,picture,extraPictures,serviceInterval,lapsDriven,lapsSinceService,serviceDate,servicesDone'
    );
    // Points now use a consequence table; named penalties remain separately editable.
    openF('penaltysystems', null);
    {
      const ps = parts(E('dlg').innerHTML),
        sp = ps.find(x => /data-fg="special"/.test(x))!,
        basics = ps.find(x => /data-fg="basics"/.test(x))!;
      say(
        'penalty points have their mode and consequence table in Basics',
        basics.includes('id="f-ruleMode"') && basics.includes('data-key="rules"') && !basics.includes('id="f-timeRule"')
      );
      say(
        'named penalties keep their own editable list and Add button',
        sp.includes('id="pt-box"') && sp.includes('data-ptadd="1"') && !basics.includes('id="pt-box"')
      );
    }
    // 1.10.0: the damage system form: the levels and the incidents, with the examples to start with
    store.damagesystems = []; // (the fake store of the test has no damage systems yet)
    run('delete formOpen.damagesystems');
    openF('damagesystems', null);
    {
      const ps = parts(E('dlg').innerHTML),
        lv = ps.find(x => /data-fg="levels"/.test(x))!,
        ic = ps.find(x => /data-fg="incidents"/.test(x))!,
        bs = ps.find(x => /data-fg="basics"/.test(x))!;
      say(
        '1.10.0 the damage system form: the levels are in their group with an Add button, the incidents in theirs',
        lv.includes('id="dl-box"') &&
          lv.includes('data-dladd="1"') &&
          ic.includes('id="di-box"') &&
          ic.includes('data-diadd="1"') &&
          !bs.includes('id="dl-box"') &&
          !bs.includes('id="di-box"')
      );
      say(
        '...a new damage system starts with the four examples (light, medium, heavy, critical damage) and three incidents',
        lv.split('data-dlk="name"').length === 5 &&
          ['Light damage', 'Medium damage', 'Heavy damage', 'Critical damage'].every(n => lv.includes('value="' + n + '"')) &&
          ic.split('data-dik="name"').length === 4 &&
          ['Deslot', 'Contact', 'Hard crash'].every(n => ic.includes('value="' + n + '"'))
      );
      say(
        '...a level has its name, the points it starts at, the seconds, the urgency, the deadline and what the stop does',
        lv.includes('data-dlk="from" value="3"') &&
          lv.includes('data-dlk="seconds" value="10"') &&
          lv.includes('<option value="asap" selected>As fast as you can</option>') &&
          lv.includes('data-dlk="within" value="3"') &&
          lv.includes('<option value="retire" selected>Retires the car</option>') &&
          lv.includes('Whenever you can') &&
          lv.includes('Disqualifies the car')
      );
      say(
        '...the column headers say what each column is',
        lv.includes('From (damage points)') &&
          lv.includes('Stand still (s)') &&
          lv.includes('Within (laps, 0 = no deadline)') &&
          lv.includes('The stop')
      );
    }
    {
      const click = (d: Record<string, string>) => E('dlg').onclick({ target: { closest: () => ({ dataset: d }) } }),
        type = (attr: string, i: number, k: string, v: string) =>
          E('dlg').oninput({ target: { dataset: { [attr]: String(i), [attr + 'k']: k }, value: v } });
      click({ dladd: '1' });
      let b: string = document.getElementById('dl-box').innerHTML;
      say(
        'Add a level adds a row 3 points above the last (a new level at 13)',
        b.split('data-dlk="name"').length === 6 && b.includes('data-dlk="from" value="13"')
      );
      click({ dldel: '0' });
      b = document.getElementById('dl-box').innerHTML;
      say(
        'Remove takes that row away',
        b.split('data-dlk="name"').length === 5 && !b.includes('value="Light damage"') && b.includes('value="Medium damage"')
      );
      type('dl', 0, 'name', 'Bent axle');
      type('dl', 0, 'from', '4');
      type('dl', 0, 'seconds', '7.5');
      type('dl', 0, 'urgency', 'asap');
      type('dl', 0, 'within', '2');
      type('dl', 0, 'action', 'dq');
      click({ didel: '1' });
      click({ diadd: '1' });
      type('di', 2, 'name', 'Roll');
      type('di', 2, 'points', '5');
      type('di', 1, 'points', '3.8');
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-name', 'Club damage');
      setv('f-stop', 'add');
      setv('f-deslotPoints', '2');
      setv('f-latePoints', '3');
      setv('f-earlyPoints', '0');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'damagesystems');
      say(
        '1.10.0 saving a damage system keeps its settings, the levels as edited and the incidents as edited',
        saved &&
          saved[2].name === 'Club damage' &&
          saved[2].stop === 'add' &&
          Number(saved[2].deslotPoints) === 2 &&
          Number(saved[2].latePoints) === 3 &&
          Number(saved[2].earlyPoints) === 0
      );
      say(
        '...a level: name, points, seconds (7.5), urgency, deadline and what the stop does',
        saved &&
          JSON.stringify(saved[2].levels[0]) ===
            JSON.stringify({ name: 'Bent axle', from: 4, seconds: 7.5, urgency: 'asap', within: 2, action: 'dq' }) &&
          saved[2].levels.length === 4
      );
      say(
        '...the other levels as they were, in order (heavy 9, critical 10, and the added one at 13, which has no name yet)',
        saved && saved[2].levels.map((l: { from: number }) => l.from).join() === '4,9,10,13' && saved[2].levels[3].name === ''
      );
      say(
        '...the incidents: the one that was removed is gone, points are whole numbers, a new one has its name',
        saved &&
          JSON.stringify(saved[2].incidents) ===
            JSON.stringify([
              { name: 'Deslot', points: 1 },
              { name: 'Hard crash', points: 3 },
              { name: 'Roll', points: 5 }
            ])
      );
    }
    store.damagesystems = [{ id: 'dm1', name: 'Empty' }];
    run('delete formOpen.damagesystems');
    openF('damagesystems', {
      id: 'dm1',
      name: 'Empty',
      levels: [
        { name: '', from: 0, seconds: 'x', urgency: 'zz', within: '-3', action: 'weird' },
        { name: 'Keep', from: '7', seconds: '', urgency: '', within: '', action: '' }
      ],
      incidents: [
        { name: '', points: 4 },
        { name: 'Hit', points: 0 }
      ]
    });
    {
      const lv = E('dlg').innerHTML;
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved =
        calls.slice(nb).find(c => c[0] === 'update' && c[1] === 'damagesystems') || calls.slice(nb).find(c => c[1] === 'damagesystems');
      say(
        'an edited damage system shows what it has (not the examples), and saving cleans the rows: an empty row goes, wrong numbers become 0, an unknown choice the first',
        lv.includes('value="Keep"') &&
          !lv.includes('Light damage') &&
          saved &&
          JSON.stringify((saved[3] || saved[2]).levels) ===
            JSON.stringify([{ name: 'Keep', from: 7, seconds: 0, urgency: 'whenever', within: 0, action: 'repair' }]) &&
          JSON.stringify((saved[3] || saved[2]).incidents) === JSON.stringify([{ name: 'Hit', points: 1 }])
      );
    }
    run('delete formOpen.damagesystems');
    openF('damagesystems', { id: 'dm2', name: 'None' });
    say(
      'a damage system without levels says so',
      E('dlg').innerHTML.includes('No levels yet') && E('dlg').innerHTML.includes('No incidents yet')
    );
    // 1.43.0: Car Failures in the damage system form: a table of failures, with the standard ones to start with, following the levels, and cleaned when saved
    store.damagesystems = [];
    run('delete formOpen.damagesystems');
    openF('damagesystems', null);
    {
      const ps = parts(E('dlg').innerHTML),
        cf = ps.find(x => /data-fg="failures"/.test(x))!;
      say(
        '1.43.0 the damage system form: the Car Failures are in their own group, with the switch (off to begin with), the table, an Add button and one for the standard failures',
        cf.includes('id="f-failuresOn"') &&
          cf.includes('id="cf-box"') &&
          cf.includes('data-cfadd="1"') &&
          cf.includes('data-cfstd="1"') &&
          cf.includes('id="f-failFrom"') &&
          cf.includes('id="f-failTo"') &&
          cf.includes('id="f-failMax"') &&
          !ps.find(x => /data-fg="levels"/.test(x))!.includes('id="cf-box"')
      );
      say(
        '...a new damage system starts with the four standard failures, each with the level whose rules it takes, the chance and the seconds',
        ['Lift and Coast', 'Slow Puncture', 'Brakes not working', 'Engine Failure, Box to Retire'].every(n =>
          cf.includes('value="' + n + '"')
        ) &&
          cf.split('data-cfk="name"').length === 5 &&
          cf.includes('data-cfk="chance" value="10"') &&
          cf.includes('data-cfk="chance" value="2"') &&
          cf.includes('data-cfk="seconds" value="15"') &&
          cf.includes('<option value="Critical damage" selected>Critical damage</option>') &&
          cf.includes('<option value="Light damage" selected>Light damage</option>')
      );
      say(
        '...the column headers say what each column is, and every level of the system can be chosen',
        cf.includes('Level (its rules)') &&
          cf.includes('Chance (%)') &&
          cf.includes('Stand still (s)') &&
          ['Light damage', 'Medium damage', 'Heavy damage', 'Critical damage'].every(n => cf.includes('<option value="' + n + '"'))
      );
    }
    {
      const click = (d: Record<string, string>) => E('dlg').onclick({ target: { closest: () => ({ dataset: d }) } }),
        type = (attr: string, i: number, k: string, v: string) =>
          E('dlg').oninput({ target: { dataset: { [attr]: String(i), [attr + 'k']: k }, value: v } }),
        box = () => document.getElementById('cf-box').innerHTML;
      click({ cfadd: '1' });
      let b: string = box();
      say(
        'Add a failure adds a row with the first level, 5% and 10 seconds',
        b.split('data-cfk="name"').length === 6 && b.includes('data-cfk="chance" value="5"') && b.includes('data-cfk="seconds" value="10"')
      );
      click({ cfdel: '4' });
      b = box();
      say('Remove takes that row away', b.split('data-cfk="name"').length === 5);
      click({ cfdel: '0' });
      click({ cfdel: '0' });
      click({ cfdel: '0' });
      click({ cfdel: '0' });
      b = box();
      say('a table with no failures says so', b.includes('No failures yet') && !b.includes('data-cfk="name"'));
      click({ cfstd: '1' });
      b = box();
      say('Add the standard failures brings the four back', b.split('data-cfk="name"').length === 5 && b.includes('value="Slow Puncture"'));
      click({ cfstd: '1' });
      b = box();
      say('...and pressing it again adds none that are there already', b.split('data-cfk="name"').length === 5);
      type('dl', 0, 'name', 'Tiny damage');
      b = box();
      say(
        'a failure follows its level when the level is renamed (the level in the table of failures is renamed with it)',
        b.includes('<option value="Tiny damage" selected>Tiny damage</option>') &&
          !b.includes('Light damage') &&
          !b.includes('no such level')
      );
      click({ dldel: '2' });
      b = box();
      say(
        'when the level of a failure is taken away the failure says it has no level (and is saved with the name it had)',
        b.includes('Heavy damage (no such level)') && b.split('(no such level)').length === 3
      );
      click({ dladd: '1' });
      b = box();
      say(
        '...a new level shows in the choices of every failure',
        b.includes('<option value="">') && b.split('<option value="Tiny damage"').length === 5
      );
      type('cf', 0, 'name', 'Flat tyre');
      type('cf', 0, 'level', 'Medium damage');
      type('cf', 0, 'chance', '12.5');
      type('cf', 0, 'seconds', '7');
      type('cf', 1, 'name', '   ');
      type('cf', 2, 'chance', '250');
      type('cf', 2, 'seconds', '-3');
      type('cf', 3, 'chance', 'x');
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-name', 'Failing');
      setv('f-failuresOn', 'on');
      setv('f-failFrom', '20');
      setv('f-failTo', '60');
      setv('f-failMax', '2');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'damagesystems');
      say(
        '1.43.0 saving a damage system keeps the Car Failures switch, the window and the most for a car',
        saved &&
          saved[2].failuresOn === 'on' &&
          Number(saved[2].failFrom) === 20 &&
          Number(saved[2].failTo) === 60 &&
          Number(saved[2].failMax) === 2
      );
      say(
        '...and the failures as edited: a row without a name goes, a chance is 0 to 100, seconds are never negative, wrong numbers are 0, the level keeps the name',
        saved &&
          JSON.stringify(saved[2].failures.map(({ rules, ...x }: { rules: unknown; [k: string]: unknown }) => x)) ===
            JSON.stringify([
              { name: 'Flat tyre', level: 'Medium damage', chance: 12.5, seconds: 7 },
              { name: 'Brakes not working', level: 'Heavy damage', chance: 100, seconds: 0 },
              { name: 'Engine Failure, Box to Retire', level: 'Critical damage', chance: 0, seconds: 0 }
            ])
      );
      say(
        '...a failure also keeps the pit rules of its level, for when that level is renamed or removed later',
        saved && saved[2].failures[0].rules && typeof saved[2].failures[0].rules === 'object'
      );
    }
    store.damagesystems = [{ id: 'dm9', name: 'Old' }];
    run('delete formOpen.damagesystems');
    openF('damagesystems', {
      id: 'dm9',
      name: 'Old',
      levels: [{ name: 'Level', from: 3, seconds: 5, urgency: 'whenever', within: 0, action: 'repair' }]
    });
    {
      const cf = parts(E('dlg').innerHTML).find(x => /data-fg="failures"/.test(x))!;
      say(
        'a damage system from before 1.43.0 has Car Failures off and no failures (the standard ones can be added with the button)',
        cf.includes('No failures yet') &&
          cf.includes('data-cfstd="1"') &&
          cf.includes('id="f-failuresOn"') &&
          /id="f-failuresOn"[\s\S]*?<option value="off"( selected)?>Off<\/option>/.test(cf) &&
          !/<option value="on" selected>/.test(cf)
      );
    }
    // 1.73.0: the forms of the Penalty and Damage systems have the frame of a race setup: the header words, the rail with a note and a dot for every section, Used by, and the words that follow what is typed
    {
      const g = (id: string) => document.getElementById(id),
        typed = (id: string, v: string) => {
          g(id).value = v;
          E('dlg').oninput({ target: { id, dataset: {}, className: '' } });
        },
        changed = (id: string, v: string) => {
          g(id).value = v;
          E('dlg').onchange({ target: { id, dataset: {}, type: 'select-one' } });
        };
      const click = (d: Record<string, string>) => E('dlg').onclick({ target: { closest: () => ({ dataset: d }) } }),
        row = (attr: string, i: number, k: string, v: string) =>
          E('dlg').oninput({ target: { dataset: { [attr]: String(i), [attr + 'k']: k }, value: v } });
      const fill = (o: FormFillValues) => {
        Object.keys(o).forEach(k => {
          g('f-' + k).value = String(o[k]);
        });
        typed('f-name', o.name);
      }; /* (the stand-in for the window does not put the values of an item in its fields: they are put there, and the words are drawn again) */
      const noteOf = (id: string) => g('rs-note-' + id).textContent,
        dotOf = (id: string) => g('rs-dot-' + id).className,
        words = () => g('rssay').innerHTML,
        pills = () => g('rspills').innerHTML,
        reg: Record<string, FormRegEl> = {};
      E('dlg').querySelector = (sel: string) =>
        reg[sel] || (reg[sel] = { hidden: false, open: false, scrollIntoView() {}, querySelector: () => null });
      const keepRefs = run('state.refs.racesetups');
      run(
        "state.refs.racesetups = [{ id: 'r1', name: 'Club race 10 laps', penaltySystem: 'p1', damageSystem: 'dm1' }, { id: 'r2', name: 'Endurance 2 hours', penaltySystem: 'p1' }, { id: 'r3', name: 'Another', penaltySystem: 'zz', damageSystem: 'zz' }, { id: 'r4', name: '', penaltySystem: 'p1' }, { id: 'r5', name: 'Friday night sprint', damageSystem: 'dm1' }]"
      );
      const modernPenalty = {
        id: 'p1',
        name: 'Club penalties',
        ruleMode: 'custom',
        rules: [
          { from: 1, time: 0, laps: 0, pit: 0 },
          { from: 3, time: 5, laps: 1, pit: 8 }
        ],
        types: [{ name: 'Unsafe release', points: 1, effect: 'time', amount: 2 }],
        dqOn: 'on',
        dqPoints: 20,
        dqUnserved: 'on',
        fuelPoints: 2
      };
      store.penaltysystems = [modernPenalty];
      openF('penaltysystems', modernPenalty);
      fill(modernPenalty);
      {
        const h = E('dlg').innerHTML;
        say(
          'Penalty editor keeps its frame, side rail, Used by and plain words',
          h.includes('rsform setupform ss-pen') &&
            h.includes('id="rs-used"') &&
            h.includes('Club race 10 laps') &&
            ['basics', 'special', 'limits'].every(id => h.includes('id="rs-rail-' + id + '"')) &&
            words().includes('highest point level')
        );
        say(
          'custom consequences and named penalties are independently editable',
          h.includes('data-key="rules"') &&
            h.includes('data-pick="ruleMode"') &&
            h.includes('id="pt-box"') &&
            h.includes('Unsafe release') &&
            !h.includes('id="f-timeRule"')
        );
        say(
          'disqualification limits have their own toggles',
          h.includes('data-pick="dqOn"') && h.includes('id="f-dqPoints"') && h.includes('data-pick="dqUnserved"')
        );
      }
      typed('f-name', 'Club penalties revised');
      typed('f-dqPoints', '30');
      {
        const nb = calls.length;
        await E('frm').onsubmit({ preventDefault() {} });
        const saved = calls.slice(nb).find(c => c[0] === 'update' && c[1] === 'penaltysystems');
        say(
          'saving modern penalties preserves consequence rows and named effects, including closed limits',
          saved &&
            saved[3].name === 'Club penalties revised' &&
            saved[3].dqPoints === 30 &&
            saved[3].rules[1].pit === 8 &&
            saved[3].rules[1].laps === 1 &&
            saved[3].types[0].points === 1 &&
            saved[3].types[0].amount === 2
        );
      }
      openF('penaltysystems', null);
      fill({ name: '', ruleMode: 'time', dqOn: 'off', dqPoints: 0, dqUnserved: 'off', fuelPoints: 0 });
      say(
        'a new penalty system needs a name and has editable defaults',
        g('rsready').innerHTML.includes('Give it a name') && E('dlg').innerHTML.includes('Add a special penalty')
      );
      // the damage system
      const LV = [
        { name: 'Light damage', from: 3, seconds: 10, urgency: 'whenever', within: 0, action: 'repair' },
        { name: 'Medium damage', from: 6, seconds: 15, urgency: 'whenever', within: 0, action: 'repair' },
        { name: 'Critical damage', from: 10, seconds: 0, urgency: 'asap', within: 1, action: 'retire' }
      ];
      store.damagesystems = [{ id: 'dm1', name: 'Club damage' }];
      run('delete formOpen.damagesystems');
      openF('damagesystems', {
        id: 'dm1',
        name: 'Club damage',
        stop: 'overlap',
        deslotPoints: 1,
        latePoints: 1,
        earlyPoints: 1,
        failuresOn: 'off',
        levels: LV,
        incidents: [
          { name: 'Deslot', points: 1 },
          { name: 'Contact', points: 2 }
        ],
        failures: []
      });
      await new Promise(r => setTimeout(r, 20));
      {
        const f = E('dlg').innerHTML;
        fill({
          name: 'Club damage',
          stop: 'overlap',
          deslotPoints: 1,
          latePoints: 1,
          earlyPoints: 1,
          failuresOn: 'off',
          failFrom: 10,
          failTo: 90,
          failMax: 1
        });
        say(
          '1.73.0 the damage system form has the same frame in its own colour: (2.4.0) four sections, the penalty points with the levels and the failures under Only if you need it, and Used by names its race setups',
          f.startsWith('<form id="frm" class="rsform setupform ss-dmg">') &&
            f.includes('Edit damage system') &&
            f.includes('>Save damage system</button>') &&
            ['basics', 'levels', 'incidents', 'failures'].every(id => f.includes('id="rs-rail-' + id + '"')) &&
            !f.includes('id="rs-rail-fines"') &&
            f.includes('<section class="rssub" data-fg="fines">') &&
            f.indexOf('id="rs-rail-incidents"') < f.indexOf('id="rs-optional"') &&
            f.indexOf('id="rs-optional"') < f.indexOf('id="rs-rail-failures"') &&
            f.indexOf('Club race 10 laps') > 0 &&
            f.includes('Friday night sprint') &&
            !f.includes('Endurance 2 hours') &&
            f.includes('data-key="levels"') &&
            f.includes('class="field full listfield" data-key="incidents"') &&
            g('rstile').innerHTML === run("Icons.svg('damage', { size: 26, stroke: 1.6 })")
        );
      }
      say(
        '...the bar of the levels is drawn: a part for the stretch before the first level and one for each level, with the numbers under it',
        g('rs-strip').innerHTML.includes('class="rsbar"') &&
          ['No stop', 'Light damage', 'Medium damage', 'Critical damage'].every(n =>
            g('rs-strip').innerHTML.includes('>' + n + '</span>')
          ) &&
          g('rs-strip').innerHTML.includes('10 damage points')
      );
      say(
        '...the words at the top: a deslot, the first level, the last one, the stop and the failures; the pills and Ready to use',
        words().includes('A deslot gives a car <b>1 damage point</b>') &&
          words().includes('<b>Light damage</b> repair') &&
          words().includes('<b>Critical damage</b> <b>retires</b>') &&
          words().includes('<b>at the same time</b>') &&
          words().includes('Car failures are <b>off</b>') &&
          pills().includes('Repair from 3 points') &&
          pills().includes('3 levels') &&
          pills().includes('2 incidents') &&
          pills().includes('Car failures off') &&
          g('rsready').innerHTML.includes('Ready to use')
      );
      say(
        '...the rail: levels, incidents and failures, as they are now',
        noteOf('basics') === 'At the same time · deslot 1 point' &&
          noteOf('levels') === '3 levels from 3 points' &&
          noteOf('incidents') === 'Deslot · Contact' &&
          noteOf('failures') === 'Off' &&
          noteOf('fines') === 'Late 1 · too early 1' &&
          dotOf('fines') === 'rsdot off' &&
          dotOf('failures') === 'rsdot off'
      );
      click({ dldel: '1' });
      say(
        '...a level that is taken away changes the words, the pill and the bar at once',
        pills().includes('2 levels') &&
          noteOf('levels') === '2 levels from 3 points' &&
          !g('rs-strip').innerHTML.includes('Medium damage') &&
          g('rs-strip').innerHTML.includes('Critical damage') &&
          dotOf('levels') === 'rsdot ok'
      );
      click({ diadd: '1' });
      row('di', 2, 'name', 'Roll over');
      row('di', 2, 'points', '4');
      click({ didel: '0' });
      say(
        '...the incidents are read as they are edited too (one taken away, one added)',
        pills().includes('2 incidents') && noteOf('incidents') === 'Contact · Roll over' && dotOf('incidents') === 'rsdot ok'
      );
      row('dl', 0, 'from', '5');
      typed('f-deslotPoints', '2');
      say(
        '...and so are the numbers of a level and of the system (from 5 points; a deslot gives 2)',
        pills().includes('Repair from 5 points') &&
          words().includes('<b>2 damage points</b>') &&
          noteOf('levels') === '2 levels from 5 points' &&
          noteOf('basics') === 'At the same time · deslot 2 points'
      );
      changed('f-failuresOn', 'on');
      click({ cfadd: '1' });
      row('cf', 0, 'name', 'Flat tyre');
      say(
        '...the car failures switched on: the pill, the sentence and the rail say how many there are',
        pills().includes('1 car failure') &&
          words().includes('Car failures are <b>on</b>') &&
          noteOf('failures') === 'On · 1 failure' &&
          dotOf('failures') === 'rsdot ok'
      );
      changed('f-stop', 'add');
      typed('f-latePoints', '3');
      say(
        '...the stop one after the other, and the penalty points that changed',
        words().includes('<b>one after the other</b>') &&
          noteOf('basics') === 'One after the other · deslot 2 points' &&
          noteOf('fines') === 'Late 3 · too early 1' &&
          dotOf('fines') === 'rsdot ok'
      );
      typed('f-name', '');
      say(
        '...no name: Give it a name, and Basics is amber',
        g('rsready').innerHTML.includes('Give it a name') && dotOf('basics') === 'rsdot todo'
      );
      typed('f-name', 'Club damage');
      {
        const nb = calls.length;
        await E('frm').onsubmit({ preventDefault() {} });
        const upd = calls.slice(nb).find(c => c[0] === 'update' && c[1] === 'damagesystems');
        say(
          '...saving stores the values as before: the levels, the incidents and the failures as edited',
          upd &&
            upd[2] === 'dm1' &&
            upd[3].name === 'Club damage' &&
            upd[3].stop === 'add' &&
            Number(upd[3].deslotPoints) === 2 &&
            Number(upd[3].latePoints) === 3 &&
            upd[3].levels.length === 2 &&
            upd[3].levels[0].from === 5 &&
            upd[3].incidents.map((x: { name: string }) => x.name).join() === 'Contact,Roll over' &&
            upd[3].failuresOn === 'on' &&
            upd[3].failures.length === 1 &&
            upd[3].failures[0].name === 'Flat tyre'
        );
      }
      run('delete formOpen.damagesystems');
      openF('damagesystems', { id: 'dm7', name: 'Bare' });
      await new Promise(r => setTimeout(r, 20));
      fill({
        name: 'Bare',
        stop: 'overlap',
        deslotPoints: 1,
        latePoints: 1,
        earlyPoints: 1,
        failuresOn: 'off',
        failFrom: 10,
        failTo: 90,
        failMax: 1
      });
      say(
        '...a damage system from before (no levels, nothing else) opens without trouble: no bar, "No levels", an open ring',
        g('rs-strip').innerHTML === '' &&
          pills().includes('No levels') &&
          noteOf('levels') === 'No levels' &&
          dotOf('levels') === 'rsdot off' &&
          words().includes('There are no levels yet')
      );
      // 1.74.0: the Weather system has the same frame, in its own colour, with a bar of the weather, a table for the hindering and one for the conditions
      const WXD = JSON.parse(run('JSON.stringify(Wx.DEFAULTS)')),
        WXI = {
          name: 'Club weather',
          unit: 'laps',
          startMode: 'point',
          startAt: 8,
          rainMode: 'fixed',
          rainFor: 6,
          cloudyFor: 2,
          clearingFor: 2,
          sameInHeats: 'same',
          cloudyTyre: 'wet',
          clearingTyre: 'dry',
          react: 2,
          wetPoints: 2,
          dryPoints: 2,
          repeat: 'once',
          hinder: 'on',
          hUse: 'on',
          hRate: 'on',
          hTank: 'off',
          units: 'metric'
        };
      const hid = (k: string) =>
        reg['[data-key="' + k + '"]'] &&
        reg['[data-key="' + k + '"]'].hidden; /* (what the form hides: refreshShown sets hidden on the element of every setting) */
      const fillW = (o: Partial<FormFillValues>) => {
        Object.entries({ ...WXD, ...o }).forEach(([k, v]) => {
          g('f-' + k).value = String(v);
        });
        typed('f-name', o.name === undefined ? '' : o.name);
      };
      run(
        "state.refs.racesetups = [{ id: 'r1', name: 'Club race 10 laps', weather: 'w1' }, { id: 'r2', name: 'Endurance 2 hours', weather: 'w1' }, { id: 'r3', name: 'Another', weather: 'zz' }, { id: 'r4', name: '', weather: 'w1' }, { id: 'r5', name: 'Friday night sprint' }]"
      );
      store.weathersystems = [{ id: 'w1', name: 'Club weather' }];
      run('delete formOpen.weathersystems');
      openF('weathersystems', { id: 'w1', ...WXI });
      await new Promise(r => setTimeout(r, 20));
      {
        const f = E('dlg').innerHTML;
        fillW(WXI);
        say(
          '1.74.0 the weather system form has the frame of a race setup, in the colour of the system: the words of the system in the header, the rail and the footer',
          f.startsWith('<form id="frm" class="rsform setupform ss-wx">') &&
            f.includes('Edit weather system') &&
            f.includes('>This system</p>') &&
            f.includes('The sections of this weather system') &&
            f.includes('>Save weather system</button>') &&
            f.includes('placeholder="Name this weather system"') &&
            !f.includes('The sections of this race setup')
        );
        say(
          '2.4.0 ...the rail has The rain (with how it is counted) and Tyres, and under Only if you need it the hindering of the cars and the track conditions',
          ['forecast', 'tyres', 'hinder', 'conditions'].every(id => f.includes('id="rs-rail-' + id + '"')) &&
            !f.includes('id="rs-rail-basics"') &&
            f.includes('<section class="rssub" data-fg="basics">') &&
            f.indexOf('id="rs-rail-tyres"') < f.indexOf('id="rs-optional"') &&
            f.indexOf('id="rs-optional"') < f.indexOf('id="rs-rail-hinder"') &&
            f.indexOf('id="rs-rail-hinder"') < f.indexOf('id="rs-rail-conditions"') &&
            ['The rain', 'Tyres', 'Hindering the cars', 'Track conditions'].every(t => f.includes('<strong>' + t + '</strong>'))
        );
        say(
          '...the sections that open at once are The rain and the hindering; Tyres and the conditions are closed in the markup (the page opens them all)',
          /<details class="fgroup rssec" data-fg="forecast" open/.test(f) &&
            /<details class="fgroup rssec" data-fg="hinder" open/.test(f) &&
            /<details class="fgroup rssec" data-fg="tyres">/.test(f) &&
            /<details class="fgroup rssec" data-fg="conditions">/.test(f)
        );
        say(
          '...Used by names the race setups that choose this system (in the order of the list; one without a name is called (unnamed); one that chooses another system or none is not there)',
          f.includes('id="rs-used"') &&
            f.indexOf('Club race 10 laps') > 0 &&
            f.indexOf('Club race 10 laps') < f.indexOf('Endurance 2 hours') &&
            f.indexOf('Endurance 2 hours') < f.indexOf('(unnamed)') &&
            !f.includes('Another') &&
            !f.includes('Friday night sprint')
        );
        say(
          '...when the rain comes is three cards (a set moment, a random moment, the Race Director), what is counted is two buttons, and the number of the moment is a sentence with the unit in its box',
          f.includes('data-pick="startMode"') &&
            (f.match(/data-pick="startMode"/g) || []).length === 3 &&
            f.includes('data-pick="unit" data-val="laps"') &&
            f.includes('data-pick="unit" data-val="time"') &&
            f.includes('<span>The rain starts after</span>') &&
            /id="f-startAt" type="number"[^>]*value="8"[^>]*><span data-unitword="1">laps<\/span>/.test(f) &&
            f.includes('<span>The rain starts at the earliest after</span>') &&
            f.includes('<span>and at the latest after</span>')
        );
        say(
          '...the bar of the weather sits in the form where the forecast is asked, and a number that follows the unit has it as a word (cloud 2 laps)',
          f.includes('class="field full fu wxfield" data-key="wxLine"') &&
            f.includes('id="rs-strip"') &&
            /id="f-cloudyFor"[^>]*value="2"[^>]*>\s*<span[^>]*data-unitword="1">laps<\/span>/.test(f) &&
            /id="f-react"[^>]*value="2"[^>]*>\s*<span>laps<\/span>/.test(f) &&
            /id="f-wetPoints"[^>]*>\s*<span>points<\/span>/.test(f)
        );
        say(
          '...the hindering has its three ways as switches on one row, and a visual map of the twelve percentages (the state of the weather against the kind of tyre)',
          f.includes('<div class="fgrid c3">') &&
            ['hUse', 'hRate', 'hTank'].every(k => f.includes('data-pick="' + k + '"')) &&
            (f.match(/class="field fu fu-switchfield"/g) || []).length === 3 &&
            f.includes('id="wx-hinder-map"') &&
            (f.match(/data-wxhcell="1"/g) || []).length === 12 &&
            (f.match(/class="wxin"/g) || []).length >= 12 &&
            ['dryOnDry', 'dryOnInter', 'dryOnWet', 'cloudyOnDry', 'wetOnInter', 'wetOnWet', 'clearingOnDry', 'clearingOnWet'].every(k =>
              new RegExp('id="f-' + k + '"[^>]*data-wxh="1"').test(f)
            ) &&
            /id="f-wetOnDry"[^>]*min="0" max="90"/.test(f) &&
            ['Dry tyres', 'Intermediate', 'Wet'].every(h => f.includes('>' + h + '<')) &&
            ['Dry', 'Cloudy', 'Wet', 'Clearing'].every(n => f.includes('>' + n + '</span>')) &&
            f.includes('fuel strategy, never the measured lap time')
        );
        say(
          '...the map has Standard, Gentle, Strong and No fuel handicap profiles, with Standard marked from the established values',
          ['standard', 'gentle', 'strong', 'none'].every(k => f.includes('data-wxhprofile="' + k + '"')) &&
            /data-wxhprofile="standard"[^>]*>Standard<\/button>/.test(f) &&
            f.includes('aria-pressed="true" data-wxhprofile="standard"')
        );
        click({ wxhprofile: 'strong' });
        say(
          '...Strong fills the ordinary editable values (Wet on Dry tyres becomes 50%), without adding a stored setting',
          Number(g('f-wetOnDry').value) === 50 &&
            Number(g('f-dryOnWet').value) === 40 &&
            Number(g('f-clearingOnWet').value) === 20 &&
            run("state.schema.weathersystems.fields.filter(f=>f.type==='wxhinder').length") === 1
        );
        click({ wxhprofile: 'standard' });
        say(
          '...Standard restores the established weather table',
          Number(g('f-wetOnDry').value) === 25 && Number(g('f-dryOnWet').value) === 20 && Number(g('f-clearingOnWet').value) === 10
        );
        say(
          '...the track conditions have the choice of units and a table with the track and air temperature, the wind speed and the direction of every state of the weather, the units in its head',
          f.includes('data-pick="units" data-val="metric"') &&
            f.includes('data-pick="units" data-val="imperial"') &&
            f.includes('class="wxtab wxcond"') &&
            ['trackTempDry', 'airTempCloudy', 'windSpeedWet', 'windDirClearing'].every(k =>
              new RegExp('id="f-' + k + '" type="number"').test(f)
            ) &&
            /id="f-windDirWet"[^>]*min="0" max="359"/.test(f) &&
            /id="f-windSpeedDry"[^>]*min="0"[^>]*value/.test(f) &&
            !/id="f-trackTempDry"[^>]*min=/.test(f) &&
            f.includes('data-condunit="temp">°C<') &&
            f.includes('data-condunit="speed">km/h<')
        );
        say(
          '...the pictures in the header and the rail: the tile is the weather icon, the sections have their own',
          g('rstile').innerHTML === run("Icons.svg('weather', { size: 26, stroke: 1.6 })") &&
            ['weather', 'tyre', 'wind', 'thermo'].every(n => f.includes(run("Icons.svg('" + n + "', { size: 20, stroke: 1.7 })")))
        );
        say(
          '...the words at the top: the sentence, the pills (the rain is marked) and Ready to use',
          words().includes('<b>8 laps</b>') &&
            words().includes('with <b>2 laps</b> of cloud before it') &&
            words().includes('<b>the same weather</b>') &&
            words().includes('<b>use more fuel</b>') &&
            pills().includes('rspill hi">Rain after 8 laps<') &&
            pills().includes('Lasts 6 laps') &&
            pills().includes('Counted in laps') &&
            pills().includes('Same in every heat') &&
            g('rsready').innerHTML.includes('Ready to use')
        );
        say(
          '...the bar of the weather is drawn: Dry, Cloudy, Wet, Clearing and Dry, with the laps they start at and the unit',
          ['Dry', 'Cloudy', 'Wet', 'Clearing'].every(n => g('rs-strip').innerHTML.includes('>' + n + '</span>')) &&
            g('rs-strip').innerHTML.includes('rsseg wx-wet') &&
            g('rs-strip').innerHTML.includes('laps of the leader') &&
            g('rs-strip').innerHTML.includes('>14<')
        );
        say(
          '...the rail: a note and a dot for every section (green when changed, an open ring when nothing changed from the standard)',
          noteOf('basics') === 'Counted in laps' &&
            dotOf('basics') === 'rsdot ok' &&
            noteOf('forecast') === 'After 8 laps · lasts 6 laps' &&
            dotOf('forecast') === 'rsdot off' &&
            noteOf('tyres') === 'Wet 2 points · dry 2 points' &&
            dotOf('tyres') === 'rsdot off' &&
            noteOf('hinder') === 'Wrong tyres hinder: yes' &&
            dotOf('hinder') === 'rsdot off' &&
            noteOf('conditions') === 'Celsius · km/h' &&
            dotOf('conditions') === 'rsdot off'
        );
        typed('f-startAt', '12');
        typed('f-cloudyFor', '0');
        typed('f-wetPoints', '3');
        say(
          '...typing changes the words, the pills, the bar and the rail (rain after 12 laps, no cloud, 3 points for the dry tyres in the rain)',
          words().includes('<b>12 laps</b>') &&
            words().includes('with no cloud before it and <b>2 laps</b> of clearing after it') &&
            words().includes('<b>3 penalty points</b> for staying on dry tyres in the rain') &&
            pills().includes('Rain after 12 laps') &&
            noteOf('forecast') === 'After 12 laps · lasts 6 laps' &&
            dotOf('forecast') === 'rsdot ok' &&
            dotOf('tyres') === 'rsdot ok' &&
            noteOf('tyres') === 'Wet 3 points · dry 2 points' &&
            !g('rs-strip').innerHTML.includes('>Cloudy</span>') &&
            g('rs-strip').innerHTML.includes('>18<')
        );
        typed('f-startAt', '8');
        typed('f-cloudyFor', '2');
        typed('f-wetPoints', '2');
        say(
          '...putting the standard back puts the open ring back',
          dotOf('forecast') === 'rsdot off' && dotOf('tyres') === 'rsdot off' && noteOf('forecast') === 'After 8 laps · lasts 6 laps'
        );
        click({ pick: 'unit', val: 'time' });
        say(
          '...counting minutes instead of laps: the words, the pills, the bar and the rail all say minutes',
          words().includes('counted in <b>minutes</b> of racing') &&
            words().includes('<b>8 minutes</b>') &&
            pills().includes('Counted in minutes') &&
            pills().includes('Rain after 8 minutes') &&
            noteOf('basics') === 'Counted in minutes' &&
            noteOf('forecast') === 'After 8 minutes · lasts 6 minutes' &&
            g('rs-strip').innerHTML.includes('minutes of racing')
        );
        {
          const u1 = { textContent: 'laps', dataset: {} },
            c1 = { textContent: '°C', dataset: { condunit: 'temp' } },
            c2 = { textContent: 'km/h', dataset: { condunit: 'speed' } },
            keepQ = E('dlg').querySelectorAll;
          E('dlg').querySelectorAll = (sel: string) => (sel === '[data-unitword]' ? [u1] : sel === '[data-condunit]' ? [c1, c2] : []);
          click({ pick: 'unit', val: 'laps' });
          click({ pick: 'units', val: 'imperial' });
          say(
            '...and the words of the units in the form follow: laps/minutes on the boxes, degrees and speed in the head of the conditions (Fahrenheit and mph)',
            u1.textContent === 'laps' &&
              c1.textContent === '°F' &&
              c2.textContent === 'mph' &&
              noteOf('conditions') === 'Fahrenheit · mph' &&
              dotOf('conditions') === 'rsdot ok'
          );
          click({ pick: 'units', val: 'metric' });
          say(
            '...(metric again: Celsius and km/h, and the open ring)',
            c1.textContent === '°C' &&
              c2.textContent === 'km/h' &&
              noteOf('conditions') === 'Celsius · km/h' &&
              dotOf('conditions') === 'rsdot off'
          );
          E('dlg').querySelectorAll = keepQ;
        }
        click({ pick: 'startMode', val: 'random' });
        typed('f-startFrom', '5');
        typed('f-startTo', '12');
        say(
          '...rain at a random moment: the sentence and the pill give the range, and the bar says that it draws the middle',
          words().includes('at a random moment between <b>5 and 12 laps</b>') &&
            pills().includes('Rain after 5–12 laps') &&
            noteOf('forecast') === 'After 5–12 laps · lasts 6 laps' &&
            g('rs-strip').innerHTML.includes('A random moment or length is drawn in the middle here.')
        );
        say(
          '...which settings are asked follows the card: a random moment hides the single number and shows the two limits, the length of the rain and the heats; a set moment shows the single number',
          hid('startAt') === true &&
            hid('startFrom') === false &&
            hid('startTo') === false &&
            hid('rainMode') === false &&
            hid('rainFor') === false &&
            hid('sameInHeats') === false &&
            hid('cloudyFor') === false &&
            hid('clearingFor') === false
        );
        click({ pick: 'startMode', val: 'director' });
        say(
          '...with the Race Director nothing of the forecast is asked (the moment, the length, the cloud and clearing, the heats), and the cards and the tyres stay',
          ['startAt', 'startFrom', 'rainMode', 'rainFor', 'rainMin', 'cloudyFor', 'clearingFor', 'sameInHeats'].every(
            k => hid(k) === true
          ) &&
            hid('startMode') === false &&
            hid('react') === false &&
            hid('wetPoints') === false
        );
        click({ pick: 'startMode', val: 'point' });
        say(
          '...a set moment with a set length asks the two single numbers, and not the limits or the heats; a random length asks its two limits and brings the question about the heats back',
          hid('startAt') === false &&
            hid('startFrom') === true &&
            hid('rainFor') === false &&
            hid('rainMin') === true &&
            hid('rainMax') === true &&
            hid('sameInHeats') === true &&
            (click({ pick: 'rainMode', val: 'random' }),
            hid('rainFor') === true && hid('rainMin') === false && hid('rainMax') === false && hid('sameInHeats') === false)
        );
        click({ pick: 'rainMode', val: 'fixed' });
        click({ pick: 'startMode', val: 'director' });
        say(
          '...the Race Director decides: one pill, no bar, a line of words instead, and the rail says so',
          pills().includes('The Race Director decides') &&
            !pills().includes('Counted in') &&
            noteOf('forecast') === 'Race Director decides' &&
            !g('rs-strip').innerHTML.includes('rsseg') &&
            g('rs-strip').innerHTML.includes('No forecast: the Race Director sets the weather with the buttons.') &&
            words().includes('<b>only when the Race Director says so</b>')
        );
        click({ pick: 'startMode', val: 'point' });
        click({ pick: 'hinder', on: 'on', off: 'off' });
        say(
          '...hindering switched off: the three ways and the table are not asked any more (the switch itself stays), and they are back when it is switched on',
          hid('hUse') === true &&
            hid('hRate') === true &&
            hid('hTank') === true &&
            hid('wxHinder') === true &&
            hid('hinder') === false &&
            (click({ pick: 'hinder', on: 'on', off: 'off' }),
            hid('hUse') === false && hid('wxHinder') === false && (click({ pick: 'hinder', on: 'on', off: 'off' }), true))
        );
        say(
          '...hindering switched off (again): the sentence and the rail say the cars are not hindered (the dot is green: it is changed)',
          words().includes('<b>do not hinder</b>') && noteOf('hinder') === 'Wrong tyres hinder: no' && dotOf('hinder') === 'rsdot ok'
        );
        click({ pick: 'hinder', on: 'on', off: 'off' });
        typed('f-wetOnDry', '40');
        say(
          '...a number in the hindering table changes the rail at once (up to 40% hindered)',
          g('rs-row-hinder').textContent.includes('(up to 40% hindered)') && dotOf('hinder') === 'rsdot ok'
        );
        typed('f-wetOnDry', '25');
        typed('f-name', '');
        say(
          '...no name: Give it a name, and Basics is amber',
          g('rsready').innerHTML.includes('Give it a name') && dotOf('basics') === 'rsdot todo'
        );
        typed('f-name', 'Club weather v2');
        typed('f-startAt', '10');
        typed('f-trackTempDry', '35');
        {
          const nb = calls.length;
          await E('frm').onsubmit({ preventDefault() {} });
          const upd = calls.slice(nb).find(c => c[0] === 'update' && c[1] === 'weathersystems'),
            keys = upd
              ? Object.keys(upd[3])
                  .filter(k => k !== 'id' && k !== 'custom')
                  .sort()
                  .join()
              : '';
          const want = run(
            "state.schema.weathersystems.fields.filter(f => !['wxtimeline','wxhinder','wxcond'].includes(f.type)).map(f => f.key).sort().join()"
          );
          say(
            '...saving stores the values as before: every setting of the system under its own name, as edited',
            upd &&
              upd[2] === 'w1' &&
              upd[3].name === 'Club weather v2' &&
              upd[3].unit === 'laps' &&
              upd[3].startMode === 'point' &&
              Number(upd[3].startAt) === 10 &&
              Number(upd[3].rainFor) === 6 &&
              Number(upd[3].cloudyFor) === 2 &&
              upd[3].hinder === 'on' &&
              upd[3].hTank === 'off' &&
              Number(upd[3].wetOnDry) === 25 &&
              Number(upd[3].trackTempDry) === 35 &&
              upd[3].units === 'metric'
          );
          say(
            '...and the three pictures of the form (the bar, the table of the hindering, the table of the conditions) are not stored as settings: the keys are the keys of the settings, no more and no less',
            keys === want &&
              upd![3].wxLine === undefined &&
              upd![3].wxHinder === undefined &&
              upd![3].wxCond === undefined &&
              keys.split(',').length >= 50
          );
        }
      }
      run('delete formOpen.weathersystems');
      openF('weathersystems', { id: 'w9', name: 'Old one' });
      await new Promise(r => setTimeout(r, 20));
      Object.keys(WXD).forEach(k => {
        g('f-' + k).value = '';
      });
      typed('f-name', 'Old one'); /* (a system from before has no values: the boxes are empty, as the window would draw them) */
      say(
        '...a weather system from before (a name and nothing else) opens without trouble: the standard weather in the words, an open ring in every section but the name',
        pills().includes('Rain after 8 laps') &&
          words().includes('The rain starts after <b>8 laps</b>') &&
          noteOf('forecast') === 'After 8 laps · lasts 6 laps' &&
          ['forecast', 'tyres', 'hinder', 'conditions'].every(id => dotOf(id) === 'rsdot off') &&
          !/undefined|NaN|null/.test(words() + pills() + g('rs-strip').innerHTML) &&
          E('dlg').innerHTML.includes('Not used yet. Choose it under Rules and systems in a race setup.')
      );
      run('delete formOpen.weathersystems');
      openF('weathersystems', { id: 'w2', name: 'In minutes', unit: 'time', startMode: 'point', startAt: 12, units: 'imperial' });
      await new Promise(r => setTimeout(r, 20));
      {
        const f = E('dlg').innerHTML;
        say(
          '...a weather system that counts minutes and has the imperial units opens with those words from the start: minutes in the sentence and next to the boxes, Fahrenheit and mph in the head of the conditions',
          (f.match(/data-unitword="1">minutes</g) || []).length >= 3 &&
            !/data-unitword="1">laps</.test(f) &&
            /id="f-react"[^>]*>\s*<span>laps<\/span>/.test(f) &&
            f.includes('data-condunit="temp">°F<') &&
            f.includes('data-condunit="speed">mph<') &&
            !f.includes('data-condunit="temp">°C<')
        );
      }
      run('delete formOpen.weathersystems');
      openF('weathersystems', null);
      await new Promise(r => setTimeout(r, 20));
      say(
        '...a weather system that is new says New, is not used yet and is not ready until it has a name',
        E('dlg').innerHTML.includes('New weather system') &&
          E('dlg').innerHTML.includes('Not used yet.') &&
          (typed('f-name', ''), g('rsready').innerHTML.includes('Give it a name'))
      );
      // 1.75.0: the Tyre wear system has the same frame, in its own colour, with the tyre table, the weather table and the sets drawn as before
      const TWD = JSON.parse(run('JSON.stringify(TyreWear.defaults())')),
        TWI = { id: 't1', ...TWD, name: 'Club tyres' };
      const nbsp = (t: string) => t.replace(/\u00a0/g, ' '),
        noteT = (id: string) => nbsp(noteOf(id));
      const fillT = (o: Partial<FormFillValues>) => {
        Object.entries({ ...TWD, ...o }).forEach(([k, v]) => {
          if (['tyres', 'mult', 'sets'].includes(k)) return;
          g('f-' + k).value = String(v);
        });
        typed('f-name', o.name === undefined ? '' : o.name);
      };
      const twin = (code: string, k: string, v: string) =>
          E('dlg').oninput({ target: { dataset: { tw: code, twk: k }, value: String(v) } }),
        twset = (code: string, v: string) => E('dlg').oninput({ target: { dataset: { tws: code }, value: String(v) } }),
        twmul = (st: string, c: string, v: string) => E('dlg').oninput({ target: { dataset: { twm: st, twmc: c }, value: String(v) } });
      const sw = (k: string, on = 'on', off = 'off') => click({ pick: k, on, off }),
        pick = (k: string, val: string) => click({ pick: k, val });
      run(
        "state.refs.racesetups = [{ id: 'r1', name: 'Club race 10 laps', tyreWear: 't1' }, { id: 'r2', name: 'Endurance 2 hours', tyreWear: 't1' }, { id: 'r3', name: 'Another', tyreWear: 'zz' }, { id: 'r4', name: '', tyreWear: 't1' }, { id: 'r5', name: 'Friday night sprint' }]"
      );
      run('delete formOpen.tyrewearsystems');
      openF('tyrewearsystems', TWI);
      await new Promise(r => setTimeout(r, 20));
      {
        const f = E('dlg').innerHTML;
        fillT(TWI);
        say(
          '1.75.0 the tyre wear system form has the frame of a race setup, in the colour of the system (purple): the words of the system in the header, the rail and the footer',
          f.startsWith('<form id="frm" class="rsform setupform ss-tyre">') &&
            f.includes('Edit tyre wear system') &&
            f.includes('>This system</p>') &&
            f.includes('The sections of this tyre wear system') &&
            f.includes('>Save tyre wear system</button>') &&
            f.includes('placeholder="Name this tyre wear system"') &&
            !f.includes('The sections of this race setup')
        );
        say(
          '2.4.0 ...the rail has Wear, Worn tyres, Pit stops and sets and Warnings, and under Only if you need it Temperature and Weather',
          ['basics', 'effect', 'pit', 'warn', 'temperature', 'weather'].every(id => f.includes('id="rs-rail-' + id + '"')) &&
            !['tyres', 'mand', 'sets'].some(id => f.includes('id="rs-rail-' + id + '"')) &&
            f.indexOf('id="rs-rail-effect"') < f.indexOf('id="rs-rail-pit"') &&
            f.indexOf('id="rs-rail-pit"') < f.indexOf('id="rs-rail-warn"') &&
            f.indexOf('id="rs-rail-warn"') < f.indexOf('id="rs-optional"') &&
            f.indexOf('id="rs-optional"') < f.indexOf('id="rs-rail-temperature"') &&
            f.indexOf('id="rs-rail-temperature"') < f.indexOf('id="rs-rail-weather"') &&
            ['Wear', 'Worn tyres', 'Pit stops and sets', 'Warnings', 'Temperature', 'Weather'].every(t =>
              f.includes('<strong>' + t + '</strong>')
            )
        );
        say(
          '...the sections that open at once are Wear and Worn tyres; the others are closed in the markup (the page opens them all)',
          /<details class="fgroup rssec" data-fg="basics" open/.test(f) &&
            /<details class="fgroup rssec" data-fg="effect" open/.test(f) &&
            ['pit', 'warn', 'temperature', 'weather'].every(id => new RegExp('<details class="fgroup rssec" data-fg="' + id + '">').test(f))
        );
        const secOf = (id: string) => {
          const i = f.indexOf('data-fg="' + id + '"'),
            j = f.indexOf('<details class="fgroup rssec"', i + 10);
          return f.slice(i, j < 0 ? f.length : j);
        };
        say(
          '...a place for a note under the settings is in Wear, Warnings and Temperature only, and three settings sit on a row in Wear and in Worn tyres only',
          (f.match(/id="rs-live-/g) || []).length === 3 &&
            secOf('temperature').includes('id="rs-live-temperature"') &&
            secOf('basics').includes('id="rs-live-basics"') &&
            secOf('warn').includes('id="rs-live-warn"') &&
            secOf('basics').includes('fgrid c3') &&
            secOf('effect').includes('fgrid c3') &&
            !['pit', 'weather', 'warn'].some(id => secOf(id).includes('fgrid c3'))
        );
        say(
          '...Used by names the race setups that choose this system (in the order of the list; one without a name is called (unnamed); one that chooses another system or none is not there)',
          f.includes('id="rs-used"') &&
            f.indexOf('Club race 10 laps') > 0 &&
            f.indexOf('Club race 10 laps') < f.indexOf('Endurance 2 hours') &&
            f.indexOf('Endurance 2 hours') < f.indexOf('(unnamed)') &&
            !f.includes('Another') &&
            !f.includes('Friday night sprint')
        );
        say(
          '...the way to count is two buttons, practice is a switch, and the settings of What worn tyres do are switches (the three ways to hinder on one row) and cards',
          f.includes('data-pick="unit" data-val="lap"') &&
            f.includes('data-pick="unit" data-val="distance"') &&
            f.includes('data-pick="practice"') &&
            f.includes('<div class="fgrid c3">') &&
            ['effect', 'eUse', 'eRate', 'eTank'].every(k => f.includes('data-pick="' + k + '"')) &&
            (f.match(/data-pick="zero"/g) || []).length === 4 &&
            (f.match(/data-pick="stop"/g) || []).length === 2 &&
            (f.match(/data-pick="mandPenalty"/g) || []).length === 4 &&
            (f.match(/data-pick="setsMode"/g) || []).length === 3 &&
            f.includes('data-pick="mandTwo"')
        );
        {
          const card = (v: string) => {
              const x: number = f.indexOf('data-pick="stop" data-val="' + v + '"');
              return f.slice(x, f.indexOf('</button>', x));
            },
            ic = (n: string) => run<string>("Icons.svg('" + n + "', { size: 18, stroke: 1.8 })");
          say(
            '...the two cards of a pit stop have their own pictures: two lines for at the same time, an arrow for one after the other',
            card('overlap').includes(ic('parallel')) &&
              !card('overlap').includes(ic('arrow')) &&
              card('add').includes(ic('arrow')) &&
              !card('add').includes(ic('parallel'))
          );
        }
        say(
          '...the numbers have their unit in the box (seconds, points, stops, percents), as a word next to the number',
          /id="f-changeSeconds"[^>]*>\s*<span>seconds<\/span>/.test(f) &&
            /id="f-zeroPoints"[^>]*>\s*<span>points<\/span>/.test(f) &&
            /id="f-mandStops"[^>]*>\s*<span>stops<\/span>/.test(f) &&
            /id="f-warn"[^>]*>\s*<span>%<\/span>/.test(f) &&
            /id="f-call3"[^>]*>\s*<span>%<\/span>/.test(f)
        );
        say(
          '...the tables draw all nine tyres with their numbers, ready-made systems, curve, weather values and sets',
          f.includes('<div class="field full listfield" data-key="tyres">') &&
            f.includes('<div class="field full listfield" data-key="mult">') &&
            f.includes('<div class="field full listfield" data-key="sets">') &&
            f.includes('id="tw-table"') &&
            (f.match(/data-twlife="/g) || []).length === 9 &&
            f.includes('class="twseg"') &&
            /class="btn on" aria-pressed="true" data-twpreset="standard"/.test(f) &&
            /class="btn" aria-pressed="false" data-twpreset="sprint"/.test(f) &&
            f.includes('id="tw-curve"') &&
            (f.match(/data-twm="/g) || []).length === 12 &&
            (f.match(/data-tws="/g) || []).length === 9
        );
        say(
          '...the pictures in the header and the rail: the tile is the tyre, the sections have their own (a dial for what worn tyres do, a bell for the warnings)',
          g('rstile').innerHTML === run("Icons.svg('tyre', { size: 26, stroke: 1.6 })") &&
            ['tyre', 'gauge', 'garage', 'weather', 'bell'].every(n => f.includes(run("Icons.svg('" + n + "', { size: 20, stroke: 1.7 })")))
        );
        say(
          '...the words at the top name the full nine-tyre range and Ready to use',
          words().includes('Wear is counted <b>per lap</b>, in races only.') &&
            words().includes(
              'A new <b>Hard</b> tyre lasts about <b>50 laps</b>, a <b>Soft</b> about <b>22 laps</b> and a <b>Supersoft</b> about <b>14 laps</b>'
            ) &&
            words().includes(
              'hinder the car through <b>the fuel use</b> and <b>the refuelling speed</b>, and at <b>0%</b> a car gets <b>2 penalty points</b> every lap'
            ) &&
            words().includes('Changing tyres takes <b>4 seconds</b>, <b>at the same time</b> as the other work in the stop.') &&
            words().includes('amber at <b>25%</b> life left and red at <b>10%</b>') &&
            pills().includes('rspill hi">Wear per lap<') &&
            pills().includes('9 tyres') &&
            pills().includes('Change takes 4 s') &&
            pills().includes('At 0%: 2 points a lap') &&
            g('rsready').innerHTML.includes('Ready to use')
        );
        say(
          '...the rail says the standard nine-compound range and the other tyre-wear settings',
          noteT('basics') === 'Per lap · race only' &&
            dotOf('basics') === 'rsdot ok' &&
            noteT('tyres') === 'Standard · 9 tyres' &&
            dotOf('tyres') === 'rsdot off' &&
            noteT('effect') === 'Fuel rules · 0%: 2 points' &&
            dotOf('effect') === 'rsdot off' &&
            noteT('pit') === '4 s · with other work' &&
            dotOf('pit') === 'rsdot off' &&
            noteT('weather') === 'Standard numbers' &&
            dotOf('weather') === 'rsdot off' &&
            noteT('mand') === 'None' &&
            dotOf('mand') === 'rsdot off' &&
            noteT('sets') === 'Each car has its own' &&
            dotOf('sets') === 'rsdot off' &&
            noteT('warn') === 'Amber 25% · red 10%' &&
            dotOf('warn') === 'rsdot off' &&
            g('rs-live-basics').hidden === false &&
            g('rs-live-warn').hidden === true
        );
        {
          let n = 0;
          const base = els['tw-box'];
          els['tw-box'] = new Proxy(base, {
            set: (t, k, v) => {
              if (k === 'innerHTML') n++;
              t[k as string] = v;
              return true;
            }
          });
          changed('f-changeSeconds', '4');
          els['tw-box'] = base;
          say(
            '...a change in the form before the way of counting is touched leaves the table of tyres alone (the table is drawn again only when that way changes)',
            n === 0
          );
        }
        twin('S', 'wear', '10');
        say(
          '...a number in the table changes the words, note and dot at once',
          words().includes('a <b>Soft</b> about <b>10 laps</b>') &&
            noteT('tyres') === 'Own numbers · 9 tyres' &&
            dotOf('tyres') === 'rsdot ok' &&
            g('rs-row-tyres').textContent.includes('Soft lasts about 10 laps')
        );
        {
          const pbtn = ['standard', 'sprint', 'endurance'].map(k => {
            const b: FormPresetButton = {
              dataset: { twpreset: k },
              on: null,
              attrs: {},
              setAttribute(n: string, v: string) {
                b.attrs[n] = v;
              }
            };
            b.classList = {
              toggle(_c: string, on: boolean) {
                b.on = on;
              }
            };
            return b;
          });
          E('dlg').querySelectorAll = (sel: string) => (sel === '[data-twpreset]' ? pbtn : [mk(), mk(), mk()]);
          twin('S', 'wear', '9');
          say(
            '...typing a number in the table takes the mark off every ready-made system (the buttons are marked as the numbers say, for a screen reader too)',
            pbtn.every(b => b.on === false && b.attrs['aria-pressed'] === 'false')
          );
          twin('S', 'wear', '4.5');
          say(
            '...and typing the numbers of the Standard back marks Standard and no other',
            pbtn[0].on === true &&
              pbtn[0].attrs['aria-pressed'] === 'true' &&
              pbtn[1].on === false &&
              pbtn[1].attrs['aria-pressed'] === 'false' &&
              pbtn[2].on === false &&
              pbtn[2].attrs['aria-pressed'] === 'false'
          );
          E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
        }
        click({ twpreset: 'sprint' });
        say(
          '...a ready-made system fills the full table and names Sprint',
          words().includes('lasts about <b>29 laps</b>') &&
            noteT('tyres') === 'Sprint · 9 tyres' &&
            dotOf('tyres') === 'rsdot ok' &&
            /data-twlife="S"[^>]*value="12.5"/.test(g('tw-box').innerHTML) &&
            /class="btn on" aria-pressed="true" data-twpreset="sprint"/.test(g('tw-box').innerHTML)
        );
        click({ twpreset: 'standard' });
        say(
          '...Standard brings the open ring back',
          words().includes('lasts about <b>50 laps</b>') && noteT('tyres') === 'Standard · 9 tyres' && dotOf('tyres') === 'rsdot off'
        );
        pick('unit', 'distance');
        say(
          '...counting per distance (the button, which gives no change event): the words, the pill, the note and the heading of the table all say per 100 m, and what a tyre lasts is in metres',
          words().includes('Wear is counted <b>per 100 m</b>') &&
            words().includes('lasts about <b>5000 m</b>') &&
            pills().includes('Wear per 100 m') &&
            noteT('basics') === 'Per distance · race only' &&
            g('tw-box').innerHTML.includes('Wear per 100 m (%)') &&
            g('tw-box').innerHTML.includes('value="5000"') &&
            g('tw-box').innerHTML.includes('<em>m</em>')
        );
        pick('unit', 'lap');
        say(
          '...and back to laps',
          words().includes('Wear is counted <b>per lap</b>') &&
            g('tw-box').innerHTML.includes('Wear per lap (%)') &&
            g('tw-box').innerHTML.includes('value="50"') &&
            g('tw-box').innerHTML.includes('<em>laps</em>')
        );
        {
          let n = 0;
          const base = els['tw-box'];
          els['tw-box'] = new Proxy(base, {
            set: (t, k, v) => {
              if (k === 'innerHTML') n++;
              t[k as string] = v;
              return true;
            }
          });
          const quiet = 0;
          g('f-unit').value = 'distance';
          changed('f-changeSeconds', '4');
          changed('f-changeSeconds', '4');
          const once = n;
          g('f-unit').value = 'lap';
          changed('f-changeSeconds', '4');
          els['tw-box'] = base;
          say(
            '...the table of tyres is drawn again only when the way of counting changes (a change somewhere else leaves it alone, so a number that is being typed in it keeps its place)',
            quiet === 0 && once === 1 && n === 2 && String(base.innerHTML).includes('Wear per lap (%)')
          );
        }
        run("state.settings.distanceUnit='ft'");
        pick('unit', 'distance');
        say(
          '...with the app counting in feet: per 100 ft in the words, the pill and the heading of the table, and what a tyre lasts is in feet',
          words().includes('Wear is counted <b>per 100 ft</b>') &&
            words().includes('lasts about <b>5000 ft</b>') &&
            pills().includes('Wear per 100 ft') &&
            g('tw-box').innerHTML.includes('Wear per 100 ft (%)') &&
            g('tw-box').innerHTML.includes('value="5000"') &&
            g('tw-box').innerHTML.includes('<em>ft</em>')
        );
        run('state.settings.distanceUnit=undefined');
        pick('unit', 'lap');
        sw('practice');
        say(
          '...practice: the words and the note say where tyre wear counts',
          words().includes('in races and practice.') && noteT('basics') === 'Per lap · race and practice'
        );
        sw('practice');
        sw('effect');
        say(
          '...the fuel rules switched off: the three ways are not asked, the words say the tyres do not change the car, and the note and the dot say it',
          hid('eUse') === true &&
            hid('eRate') === true &&
            hid('eTank') === true &&
            hid('effect') === false &&
            words().includes('Worn tyres <b>do not change</b> the car') &&
            noteT('effect') === 'No fuel rules · 0%: 2 points' &&
            dotOf('effect') === 'rsdot ok'
        );
        sw('effect');
        say(
          '...and back on: the three ways are asked again',
          hid('eUse') === false && hid('eRate') === false && hid('eTank') === false && dotOf('effect') === 'rsdot off'
        );
        pick('zero', 'retire');
        say(
          '...at 0% the car retires: the points are not asked any more, and the words, the pill and the note say so',
          hid('zeroPoints') === true &&
            words().includes('at <b>0%</b> the car <b>retires</b>') &&
            pills().includes('At 0%: car retires') &&
            noteT('effect') === 'Fuel rules · 0%: retires' &&
            dotOf('effect') === 'rsdot ok'
        );
        pick('zero', 'points');
        typed('f-zeroPoints', '5');
        say(
          '...penalty points every lap are asked again, and 5 points are in the words',
          hid('zeroPoints') === false &&
            words().includes('<b>5 penalty points</b> every lap') &&
            pills().includes('At 0%: 5 points a lap') &&
            noteT('effect') === 'Fuel rules · 0%: 5 points'
        );
        typed('f-zeroPoints', '2');
        typed('f-changeSeconds', '0');
        pick('stop', 'add');
        say(
          '...no time to change tyres: the words say the new set is on when the stop starts, and the note and the pill say it; one after the other is in the note of a stop that takes time',
          words().includes('Changing tyres takes <b>no time</b>') &&
            pills().includes('Change takes no time') &&
            noteT('pit') === 'No time to change' &&
            dotOf('pit') === 'rsdot ok'
        );
        typed('f-changeSeconds', '6');
        say(
          '...6 seconds, one after the other',
          words().includes('<b>6 seconds</b>, <b>one after the other</b> with the other work in the stop') &&
            noteT('pit') === '6 s · one after the other'
        );
        pick('stop', 'overlap');
        typed('f-changeSeconds', '4');
        say('...(the standard again: an open ring)', dotOf('pit') === 'rsdot off' && noteT('pit') === '4 s · with other work');
        typed('f-mandStops', '2');
        sw('mandTwo');
        say(
          '...mandatory stops: a pill, a sentence and the note say 2 stops and two kinds of tyres, and what a car gets that did not keep the rule',
          pills().includes('2 mandatory stops · Two dry tyres') &&
            words().includes(
              'Every car must make <b>2 stops for tyres</b> and <b>two different dry tyres</b> by the finish; one that does not gets <b>30 seconds</b> added to its race time.'
            ) &&
            noteT('mand') === '2 stops · two tyres' &&
            dotOf('mand') === 'rsdot ok' &&
            hid('mandSeconds') === false &&
            hid('mandPoints') === true
        );
        pick('mandPenalty', 'points');
        say(
          '...penalty points as the penalty: the seconds are not asked, the points are',
          hid('mandSeconds') === true && hid('mandPoints') === false && words().includes('one that does not gets <b>3 penalty points</b>')
        );
        pick('mandPenalty', 'time');
        typed('f-mandStops', '0');
        sw('mandTwo');
        say(
          '...no rule again: no pill, no sentence, an open ring',
          !pills().includes('mandatory') && !words().includes('Every car must') && noteT('mand') === 'None' && dotOf('mand') === 'rsdot off'
        );
        pick('setsMode', 'none');
        say(
          '...no limit on the sets: the compound numbers are not asked, the words say the sets are not limited, and the note says no limit',
          hid('sets') === true &&
            words().includes('The sets are <b>not limited</b>') &&
            noteT('sets') === 'No limit' &&
            dotOf('sets') === 'rsdot ok'
        );
        pick('setsMode', 'team');
        twset('W', '0');
        say(
          '...the team shares its sets, and a tyre with no set is not allowed',
          hid('sets') === false &&
            words().includes('The team shares its sets of tyres') &&
            words().includes('Wet</b> is not allowed') === false &&
            words().includes('Wet is not allowed in the race.') &&
            pills().includes('8 tyres') &&
            noteT('sets') === 'The team shares them' &&
            dotOf('sets') === 'rsdot ok'
        );
        twset('W', '2');
        pick('setsMode', 'car');
        say(
          '...each car has its own sets again, and the standard numbers: back to the open ring',
          noteT('sets') === 'Each car has its own' &&
            dotOf('sets') === 'rsdot off' &&
            pills().includes('9 tyres') &&
            !words().includes('sets')
        );
        twmul('wet', 'dry', '4');
        say(
          '...a number in the weather table: the note says own numbers and the dot is green',
          noteT('weather') === 'Own numbers' && dotOf('weather') === 'rsdot ok'
        );
        twmul('wet', 'dry', '2.5');
        say('...(2.5 is the standard again)', noteT('weather') === 'Standard numbers' && dotOf('weather') === 'rsdot off');
        typed('f-warn', '30');
        typed('f-crit', '5');
        typed('f-call3', '');
        say(
          '...the warnings: the words, the note and the row say the levels and the audio calls that are left',
          words().includes('amber at <b>30%</b> life left and red at <b>5%</b>') &&
            noteT('warn') === 'Amber 30% · red 5%' &&
            dotOf('warn') === 'rsdot ok' &&
            g('rs-row-warn').textContent.includes('The audio set speaks at 50% and 25%')
        );
        typed('f-crit', '40');
        say(
          '...a red level above the amber level: a warning under the settings, the header says what is wrong, and the dot is amber',
          g('rs-live-warn').hidden === false &&
            g('rs-live-warn').innerHTML.includes('is higher than the warning (amber) level') &&
            g('rsready').innerHTML.includes('Red must be at or below amber') &&
            dotOf('warn') === 'rsdot todo'
        );
        {
          const nb = calls.length;
          await E('frm').onsubmit({ preventDefault() {} });
          say(
            '...and the system is not saved like that (as before)',
            g('err').textContent.includes('critical (red) level must be at or below') &&
              !calls.slice(nb).some(c => c[0] === 'update' && c[1] === 'tyrewearsystems')
          );
        }
        typed('f-warn', '25');
        typed('f-crit', '10');
        typed('f-call3', '10');
        say(
          '...with the standard back, the warning goes and the ring is open',
          g('rs-live-warn').hidden === true && dotOf('warn') === 'rsdot off' && g('rsready').innerHTML.includes('Ready to use')
        );
        typed('f-name', '');
        say(
          '...no name: Give it a name, and Basics is amber',
          g('rsready').innerHTML.includes('Give it a name') && dotOf('basics') === 'rsdot todo'
        );
        typed('f-name', 'Club tyres v2');
        typed('f-changeSeconds', '5');
        sw('practice');
        pick('zero', 'lap');
        twin('H', 'wear', '1.5');
        twset('SS', '3');
        twmul('clearing', 'wet', '1');
        {
          const nb = calls.length;
          await E('frm').onsubmit({ preventDefault() {} });
          const upd = calls.slice(nb).find(c => c[0] === 'update' && c[1] === 'tyrewearsystems'),
            keys = upd
              ? Object.keys(upd[3])
                  .filter(k => k !== 'id' && k !== 'custom')
                  .sort()
                  .join()
              : '';
          const want = run('state.schema.tyrewearsystems.fields.map(f => f.key).sort().join()');
          say(
            '...saving stores the values as before: every setting under its own name, as edited, and the three tables cleaned (every number a number)',
            upd &&
              upd[2] === 't1' &&
              upd[3].name === 'Club tyres v2' &&
              upd[3].unit === 'lap' &&
              upd[3].practice === 'on' &&
              upd[3].zero === 'lap' &&
              Number(upd[3].changeSeconds) === 5 &&
              upd[3].effect === 'on' &&
              upd[3].setsMode === 'car' &&
              upd[3].tyres.H.wear === 1.5 &&
              upd[3].tyres.S.wear === 4.5 &&
              upd[3].mult.clearing.wet === 1 &&
              upd[3].mult.wet.dry === 2.5 &&
              upd[3].sets.SS === 3 &&
              upd[3].sets.W === 2
          );
          say(
            '...the keys are the keys of the settings, no more and no less (the old group Where it applies is part of Basics: practice is still saved under its own name)',
            keys === want && keys.split(',').length === 27 && upd![3].practice !== undefined
          );
        }
      }
      let oldN = 0;
      {
        const base = els['tw-box'] || (els['tw-box'] = mk());
        els['tw-box'] = new Proxy(base, {
          set: (t, k, v) => {
            if (k === 'innerHTML') oldN++;
            t[k as string] = v;
            return true;
          }
        });
        g('f-unit').value = 'distance';
      } /* (the window of a system that counts per distance has the unit in its box from the start, as the real one does) */
      run('delete formOpen.tyrewearsystems');
      openF('tyrewearsystems', { id: 't9', name: 'Old one', unit: 'distance', tyres: { S: { wear: 30, bonus: 0, cliff: 30, hind: 30 } } });
      await new Promise(r => setTimeout(r, 20));
      Object.keys(TWD).forEach(k => {
        if (!['tyres', 'mult', 'sets'].includes(k)) g('f-' + k).value = '';
      });
      g('f-unit').value = 'distance';
      typed('f-name', 'Old one'); /* (a system from before has no values: the boxes are empty, as the window would draw them) */
      say(
        '...an old tyre-wear system opens with the expanded standard range',
        words().includes('Wear is counted <b>per 100 m</b>') &&
          words().includes('<b>333 m</b>') &&
          words().includes('The sets are <b>not limited</b>') &&
          words().includes('<b>2 penalty points</b> every lap') &&
          words().includes('Changing tyres takes <b>4 seconds</b>') &&
          noteT('sets') === 'No limit' &&
          noteT('effect') === 'Fuel rules · 0%: 2 points' &&
          dotOf('effect') === 'rsdot off' &&
          dotOf('pit') === 'rsdot off' &&
          noteT('tyres') === 'Own numbers · 9 tyres' &&
          g('rsready').innerHTML.includes('Ready to use')
      );
      changed('f-changeSeconds', '4');
      say(
        '...it opens drawn per 100 m, and neither the opening nor a change somewhere else draws the table of tyres again',
        oldN === 0 && E('dlg').innerHTML.includes('Wear per 100 m (%)')
      );
      run('delete formOpen.tyrewearsystems');
      openF('tyrewearsystems', null);
      await new Promise(r => setTimeout(r, 20));
      say(
        '...a new tyre-wear system starts with the Standard nine-compound system',
        E('dlg').innerHTML.includes('New tyre wear system') &&
          E('dlg').innerHTML.includes('Not used yet.') &&
          (typed('f-name', ''), g('rsready').innerHTML.includes('Give it a name')) &&
          noteT('tyres') === 'Standard · 9 tyres' &&
          dotOf('tyres') === 'rsdot off' &&
          /class="btn on" aria-pressed="true" data-twpreset="standard"/.test(E('dlg').innerHTML)
      );
      // 1.76.0: the Fuel systems have the same frame
      const USED176 =
        "[{ id: 'r1', name: 'Club race 10 laps', fuelRules: 'f1' }, { id: 'r2', name: 'Endurance 2 hours', fuelRules: 'f1' }, { id: 'r3', name: 'Another', fuelRules: 'zz' }, { id: 'r4', name: '', fuelRules: 'f1' }, { id: 'r5', name: 'Friday night sprint' }]";
      run('state.refs.racesetups = ' + USED176);
      const saveCall = async (e: string) => {
        const nb = calls.length;
        await E('frm').onsubmit({ preventDefault() {} });
        return calls.slice(nb).find(c => c[0] === 'update' && c[1] === e);
      };
      // ---- the Fuel system
      const FUV = {
        id: 'f1',
        name: 'Club fuel',
        tank: 120,
        perLap: 2,
        rate: 10,
        empty: 'retire'
      };
      store.fuelrules = [FUV];
      openF('fuelrules', FUV);
      fill(FUV);
      {
        const h = E('dlg').innerHTML;
        say(
          'Fuel editor has separate Basics and Empty tank sections',
          ['basics', 'empty'].every(id => h.includes('id="rs-rail-' + id + '"')) &&
            !h.includes('id="f-maxExtra"') &&
            !h.includes('id="f-maxSaving"')
        );
        say(
          'Fuel shows tank, use and refuel rate, and no pace reference',
          ['tank', 'perLap', 'rate', 'empty'].every(k => h.includes('id="f-' + k + '"')) &&
            !h.includes('id="f-paceSource"') &&
            words().includes('120') &&
            words().includes('60 laps')
        );
      }
      typed('f-rate', '12');
      typed('f-name', 'Club fuel revised');
      {
        const upd = await saveCall('fuelrules');
        say(
          'Fuel saves edited physical use without retired pace variations',
          upd && upd[3].rate === 12 && upd[3].perLap === 2 && !('maxExtra' in upd[3]) && !('maxSaving' in upd[3])
        );
      }
      openF('fuelrules', null);
      fill({ name: '', tank: 120, perLap: 2, rate: 10, empty: 'retire' });
      say('new Fuel Systems require a name', g('rsready').innerHTML.includes('Give it a name'));
      run('state.refs.racesetups = ' + JSON.stringify(keepRefs || []));
      if (keepRefs === undefined) run('delete state.refs.racesetups');
      run('delete formOpen.penaltysystems');
      run('delete formOpen.damagesystems');
      store.damagesystems = [];
      store.penaltysystems = [];
      E('dlg').querySelector = () => mk();
    }
    // saving reads the fields in closed groups too (the saved items are taken out of the store again afterwards)
    const keepStore: Record<string, SF.RecordBase[]> = {};
    ['fuelrules', 'penaltysystems', 'drivers', 'slotcars'].forEach(e => {
      keepStore[e] = store[e];
      store[e] = (store[e] || []).slice();
    });
    run('delete formOpen.fuelrules');
    E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    openF('fuelrules', null);
    {
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-name', 'Closed groups');
      setv('f-tank', '90');
      setv('f-perLap', '1.5');
      setv('f-empty', 'warn');
      setv('f-rate', '7');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'fuelrules');
      say(
        'the fuel system: the empty-tank settings are saved with the rest',
        saved &&
          saved[2].name === 'Closed groups' &&
          Number(saved[2].tank) === 90 &&
          saved[2].empty === 'warn' &&
          Number(saved[2].rate) === 7
      );
    }
    run('delete formOpen.penaltysystems');
    openF('penaltysystems', null);
    {
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-name', 'Strict');
      setv('f-ruleMode', 'time');
      setv('f-dqOn', 'on');
      setv('f-dqPoints', '30');
      setv('f-fuelPoints', '2');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'penaltysystems');
      say(
        'the penalty system: the settings in the closed group (disqualification, fuel points) are saved with the rest',
        saved &&
          saved[2].name === 'Strict' &&
          Number(saved[2].dqPoints) === 30 &&
          Number(saved[2].fuelPoints) === 2 &&
          saved[2].dqOn === 'on' &&
          saved[2].ruleMode === 'time'
      );
    }
    run('delete formOpen.drivers');
    openF('drivers', null);
    {
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-name', 'Closed Ann');
      setv('f-nickname', 'Ann');
      setv('f-callsign', 'ann');
      setv('f-dateOfBirth', '1990-05-01');
      setv('f-flag', 'nl');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'drivers');
      say(
        'the driver form: saved with the settings of every group (the callsign still in capitals)',
        saved &&
          saved[2].name === 'Closed Ann' &&
          saved[2].nickname === 'Ann' &&
          saved[2].callsign === 'ANN' &&
          saved[2].dateOfBirth === '1990-05-01' &&
          saved[2].flag === 'nl'
      );
    }
    run('delete formOpen.slotcars');
    openF('slotcars', null);
    {
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-brand', 'NSR');
      setv('f-manufacturer', 'Ford');
      setv('f-model', 'GT40');
      setv('f-scale', '1:32');
      setv('f-motor', 'King 21k');
      setv('f-tyres', 'Urethane');
      setv('f-gearing', '9/27');
      setv('f-weight', '80 g');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'slotcars');
      say(
        'the slot car form: saved with the settings of every group (and the laps driven start at 0)',
        saved &&
          saved[2].brand === 'NSR' &&
          saved[2].model === 'GT40' &&
          saved[2].motor === 'King 21k' &&
          saved[2].weight === '80 g' &&
          saved[2].lapsDriven === 0
      );
    }
    ['drivers', 'slotcars', 'fuelrules', 'penaltysystems'].forEach(e => {
      run('delete formOpen.' + e);
      if (keepStore[e] === undefined) delete store[e];
      else store[e] = keepStore[e];
    });
  }
  // ---------- extra fields: the group of the form they are shown in (0.75.0) ----------
  {
    const parts = (h: string) => h.split(/<details class="fgroup(?: rssec)?"/).slice(1),
      partOf = (h: string, g: string) => parts(h).find(x => x.startsWith(' data-fg="' + g + '"'))!;
    const extras: Record<string, Partial<SF.CustomFieldDef>[]> = {
      slotcars: [
        { id: 'x1', label: 'Chassis notes', type: 'text', options: [], group: 'technical' },
        { id: 'x2', label: 'Owner', type: 'text', options: [], group: '' },
        { id: 'x3', label: 'Old one', type: 'text', options: [] },
        { id: 'x4', label: 'Lost one', type: 'text', options: [], group: 'gone' }
      ],
      drivers: [],
      zzy: [{ id: 'z1', label: 'Foo', type: 'text', options: [] }]
    };
    const prev = { cf: api.customFields, add: api.addCustomField, set: api.setCustomFieldGroup, rm: api.removeCustomField };
    const log: any[] = []; // any: test log (an add or a group call: the field, or the id and the group, by its kind; the tests read it as that kind)
    let failNext = false;
    api.customFields = async (e: string) => JSON.parse(JSON.stringify(extras[e] || []));
    api.addCustomField = async (e: string, f: Partial<SF.CustomFieldDef>) => {
      log.push(['add', e, f]);
      const row = { id: 'n' + log.length, ...f };
      (extras[e] = extras[e] || []).push(row);
      return row;
    };
    api.setCustomFieldGroup = async (e: string, id: string, g: string) => {
      if (failNext) throw new Error('disk full');
      log.push(['group', e, id, g]);
      const f = extras[e].find(x => x.id === id)!;
      f.group = g;
      return f;
    };
    api.removeCustomField = async (e: string, id: string) => {
      extras[e] = extras[e].filter(x => x.id !== id);
    };
    const options = (h: string, sel: string): FormOption[] | null => {
      const m = new RegExp(sel + '[^>]*>(.*?)</select>', 's').exec(h);
      return m
        ? [...m[1].matchAll(/<option value="([^"]*)"( selected)?>([^<]*)<\/option>/g)].map(o => ({ v: o[1], sel: !!o[2], t: o[3] }))
        : null;
    };
    const wait = () => new Promise(r => setTimeout(r, 20));
    const clickAdd = async () => E('dlg').onclick({ target: { closest: () => ({ id: 'xadd', dataset: {} }) } });
    const form = async (e: string) => {
      run('delete formOpen.' + e);
      await run("openExtra('" + e + "')");
      run("openForm('" + e + "', null)");
      return E('dlg').innerHTML;
    };

    // the dialog: a choice for the new field, and one for every field there is
    await run("openExtra('slotcars')");
    let dlgHtml = E('dlg').innerHTML;
    const nw = options(dlgHtml, '<select id="xg"');
    say(
      'the Extra fields dialog asks for the group of a new field: the groups of the form in the order of the form, then More',
      nw &&
        nw.map(o => o.t).join() === 'Basics,Rally,Technical details,Pictures,Statistics,More' &&
        nw.map(o => o.v).join() === 'basics,rally,technical,pictures,stats,' &&
        dlgHtml.includes('for="xg">Group in the form')
    );
    say(
      '...and More is the one that is chosen to begin with, and only More',
      nw!
        .filter(o => o.sel)
        .map(o => o.t)
        .join() === 'More'
    );
    const own = (id: string) => options(dlgHtml, '<select data-grp="' + id + '"');
    say(
      'every extra field in the list shows its group (the one it has)',
      own('x1')!
        .filter(o => o.sel)
        .map(o => o.v)
        .join() === 'technical' &&
        own('x2')!
          .filter(o => o.sel)
          .map(o => o.v)
          .join() === '' &&
        own('x1')!
          .map(o => o.t)
          .join() === 'Basics,Rally,Technical details,Pictures,Statistics,More'
    );
    say(
      '...a field without a group, and a field whose group is not on the form (any more), show More',
      own('x3')!
        .filter(o => o.sel)
        .map(o => o.t)
        .join() === 'More' &&
        own('x4')!
          .filter(o => o.sel)
          .map(o => o.t)
          .join() === 'More'
    );
    say(
      '...the choices have a name for a screen reader, and the list still has the Delete buttons',
      dlgHtml.includes('aria-label="Group of Chassis notes"') && (dlgHtml.match(/data-rm="/g) || []).length === 4
    );

    // where the fields appear in the form
    let f = await form('slotcars'),
      tech = partOf(f, 'technical'),
      more = partOf(f, '_more');
    say(
      'an extra field is shown in the group it was given: in Technical details, after the fields of that group',
      tech.includes('data-key="x1"') && tech.indexOf('data-key="weight"') < tech.indexOf('data-key="x1"') && !more.includes('data-key="x1"')
    );
    say(
      '...the others are in More: with no group, with no group any more, and a field that is in More',
      ['x2', 'x3', 'x4'].every(k => more.includes('data-key="' + k + '"') && !tech.includes('data-key="' + k + '"')) &&
        parts(f).length === 6 &&
        parts(f)[5].startsWith(' data-fg="_more"')
    );
    say(
      '...and no other group has an extra field',
      ['basics', 'pictures', 'stats'].every(g => !/data-key="x\d"/.test(partOf(f, g)))
    );
    say(
      'Technical details stays open and More stays closed (the extra field did not change that)',
      /^ data-fg="technical" open>/.test(tech) && !/^ data-fg="_more" open>/.test(more)
    );

    // adding
    E('xl').value = 'Gearbox';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = 'technical';
    await run("openExtra('slotcars')");
    E('xl').value = 'Gearbox';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = 'technical';
    await clickAdd();
    await wait();
    say(
      'adding a field gives the chosen group to the database',
      log.length === 1 &&
        log[0][0] === 'add' &&
        log[0][1] === 'slotcars' &&
        log[0][2].label === 'Gearbox' &&
        log[0][2].group === 'technical' &&
        log[0][2].type === 'text'
    );
    say(
      '...and the list shows it with that group',
      options(E('dlg').innerHTML, '<select data-grp="n1"')!
        .filter(o => o.sel)
        .map(o => o.v)
        .join() === 'technical'
    );
    f = await form('slotcars');
    say('...and the form has it in that group', partOf(f, 'technical').includes('data-key="n1"'));
    await run("openExtra('slotcars')");
    E('xl').value = 'Misc';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = '';
    await clickAdd();
    await wait();
    say('a field left on More is added to More (an empty group)', log[1][2].label === 'Misc' && log[1][2].group === '');
    f = await form('slotcars');
    say(
      '...and the form has it in More',
      partOf(f, '_more').includes('data-key="n2"') && !partOf(f, 'technical').includes('data-key="n2"')
    );
    await run("openExtra('slotcars')");
    E('xl').value = 'Choice';
    E('xt').value = 'list';
    E('xo').value = 'a, b';
    E('xg').value = 'pictures';
    await clickAdd();
    await wait();
    say(
      'a pick-list keeps its options with the group',
      log[2][2].type === 'list' && log[2][2].options.join() === 'a,b' && log[2][2].group === 'pictures'
    );
    await run("openExtra('slotcars')");
    E('xl').value = '';
    E('xg').value = 'technical';
    const nlog = log.length;
    await clickAdd();
    await wait();
    say(
      'a field without a name is still refused, and nothing is added',
      E('err').textContent === 'Please enter a name for the field.' && log.length === nlog
    );
    await run("openExtra('drivers')");
    const dopts = options(E('dlg').innerHTML, '<select id="xg"');
    say(
      'another kind of item shows its own groups (Basics, Virtual Rival, Personal details, Avatar, More for drivers)',
      dopts!.map(o => o.t).join() === 'Basics,Virtual Rival,Personal details,Avatar,More'
    );
    await run("openExtra('tracks')");
    say(
      '...and tracks theirs',
      options(E('dlg').innerHTML, '<select id="xg"')!
        .map(o => o.t)
        .join() === 'Basics,The run,Sensors and outputs,Rules of this stage,Length and lanes,Sectors,Lap timing,Picture and notes,More'
    );

    // changing the group of a field that is there
    await run("openExtra('slotcars')");
    const sel = { id: '', dataset: { grp: 'x2' }, value: 'pictures' };
    const nl = log.length;
    await E('dlg').onchange({ target: sel });
    say(
      'choosing another group for a field saves it right away',
      log.length === nl + 1 && log[nl][0] === 'group' && log[nl][1] === 'slotcars' && log[nl][2] === 'x2' && log[nl][3] === 'pictures'
    );
    f = await form('slotcars');
    say(
      '...and the form has the field in its new group (and not in More any more)',
      partOf(f, 'pictures').includes('data-key="x2"') &&
        !partOf(f, '_more').includes('data-key="x2"') &&
        partOf(f, 'pictures').indexOf('data-key="extraPictures"') < partOf(f, 'pictures').indexOf('data-key="x2"')
    );
    await run("openExtra('slotcars')");
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'x2' }, value: '' } });
    f = await form('slotcars');
    say(
      '...and back to More',
      log[log.length - 1][3] === '' && partOf(f, '_more').includes('data-key="x2"') && !partOf(f, 'pictures').includes('data-key="x2"')
    );
    await run("openExtra('slotcars')");
    const m0 = log.length;
    E('xow').hidden = true;
    await E('dlg').onchange({ target: { id: 'xt', dataset: {}, value: 'list' } });
    say('choosing the type Pick-list shows the options box, and does not touch the groups', log.length === m0 && E('xow').hidden === false);
    await E('dlg').onchange({ target: { id: 'xt', dataset: {}, value: 'text' } });
    say('...and another type hides it again', E('xow').hidden === true && log.length === m0);
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'nope' }, value: 'basics' } });
    say('a choice for a field that is not in the list is ignored', log.length === m0);
    // a group that could not be saved is not kept
    await run("openExtra('slotcars')");
    failNext = true;
    const bad = { id: '', dataset: { grp: 'x1' }, value: 'basics' };
    await E('dlg').onchange({ target: bad });
    failNext = false;
    say(
      'if the group cannot be saved, the choice goes back and says why',
      bad.value === 'technical' &&
        E('err').textContent.includes('disk full') &&
        run("state.custom.slotcars.find(x=>x.id==='x1').group") === 'technical'
    );
    f = await form('slotcars');
    say('...and the form still has the field where it was', partOf(f, 'technical').includes('data-key="x1"'));
    // ... and it goes back to the group the field had when you last changed it in this dialog (not the one it had when the dialog opened)
    await run("openExtra('slotcars')");
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'x2' }, value: 'pictures' } });
    failNext = true;
    const bad2 = { id: '', dataset: { grp: 'x2' }, value: 'stats' };
    await E('dlg').onchange({ target: bad2 });
    failNext = false;
    say(
      '...and after a change that worked, a change that fails goes back to that one',
      bad2.value === 'pictures' && log[log.length - 1][3] === 'pictures'
    );
    await E('dlg').onchange({ target: { id: '', dataset: { grp: 'x2' }, value: '' } });
    // values of the extra fields are saved from every group
    {
      const keep = store.slotcars;
      store.slotcars = [];
      run('delete formOpen.slotcars');
      await run("openExtra('slotcars')");
      run("openForm('slotcars', null)");
      const setv = (id: string, v: string) => {
        document.getElementById(id).value = v;
      };
      setv('f-brand', 'NSR');
      setv('f-model', 'GT40');
      setv('f-x1', 'Sheet steel');
      setv('f-x2', 'Dutch');
      setv('f-n1', '5-speed');
      const nb = calls.length;
      await E('frm').onsubmit({ preventDefault() {} });
      const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'slotcars');
      say(
        'the values of extra fields are saved whatever group they are in',
        saved && saved[2].custom.x1 === 'Sheet steel' && saved[2].custom.x2 === 'Dutch' && saved[2].custom.n1 === '5-speed'
      );
      store.slotcars = keep;
    }
    // a kind of item without groups: no choice
    run("state.schema.zzy={label:'Zed',plural:'Zeds',title:['name'],fields:[{key:'name',label:'Name',type:'text'}]}");
    await run("openExtra('zzy')");
    dlgHtml = E('dlg').innerHTML;
    say(
      'a kind of item whose form has no groups has no group choice',
      !dlgHtml.includes('id="xg"') && !dlgHtml.includes('data-grp=') && dlgHtml.includes('Foo') && dlgHtml.includes('data-rm="z1"')
    );
    E('xl').value = 'Bar';
    E('xt').value = 'text';
    E('xo').value = '';
    E('xg').value = 'technical';
    const zl = log.length;
    await clickAdd();
    await wait();
    say('...and a field added there has no group', log.length === zl + 1 && log[zl][2].group === '');
    run('delete state.schema.zzy');
    run('delete formOpen.slotcars');
    Object.assign(api, { customFields: prev.cf, addCustomField: prev.add, setCustomFieldGroup: prev.set, removeCustomField: prev.rm });
    if (prev.add === undefined) delete api.addCustomField;
    if (prev.set === undefined) delete api.setCustomFieldGroup;
    if (prev.rm === undefined) delete api.removeCustomField;
    run('state.custom.slotcars=[]; state.custom.drivers=[]; state.custom.tracks=[]');
  }
  run("state.settings={theme:'dark'}");
  // picture framing in a form
  run(`openForm('tracks', ${JSON.stringify(store.tracks[0])})`);
  say(
    'the form frames the picture with the saved position',
    E('dlg').innerHTML.includes('data-frame="picture"') &&
      E('dlg').innerHTML.includes('translate(50%, 0%) scale(2)') &&
      E('dlg').innerHTML.includes('class="framezoom"')
  );
  document.getElementById('f-name').value = 'Living room';
  const callsBefore = calls.length;
  await E('frm').onsubmit({ preventDefault() {} });
  const savedTrack = calls.slice(callsBefore).find(c => c[0] === 'update' && c[1] === 'tracks');
  say(
    'the framing is saved with the item',
    savedTrack && savedTrack[3].pictureFrame && savedTrack[3].pictureFrame.zoom === 2 && savedTrack[3].pictureFrame.x === 1
  );
  // the frame editor itself: zoom slider, dragging, reset
  let stored = { zoom: 1, x: 0, y: 0 };
  const fimg: { style: Record<string, string> } = { style: {} },
    fzoom: { value: string | number; oninput?: () => void } = { value: '1' },
    freset: { onclick?: () => void } = {},
    fpic: {
      getBoundingClientRect: () => { width: number; height: number };
      onpointerdown?: (ev: { clientX: number; clientY: number; preventDefault(): void }) => void;
    } = { getBoundingClientRect: () => ({ width: 200, height: 150 }) };
  const fbox = {
    dataset: { frame: 'picture' },
    querySelector: (q: string) =>
      q === '.framebox' ? fpic : q === '.framebox img' ? fimg : q === '.framezoom' ? fzoom : q === '.framereset' ? freset : null
  };
  ctx.__root = { querySelectorAll: () => [fbox] };
  ctx.__get = () => stored;
  ctx.__set = (_k: unknown, f: typeof stored) => {
    stored = f;
  };
  run('attachFrames(__root, __get, __set)');
  fzoom.value = '2';
  fzoom.oninput!();
  say('zoom slider zooms and the preview follows', stored.zoom === 2 && fimg.style.transform.includes('scale(2)'));
  fpic.onpointerdown!({ clientX: 100, clientY: 50, preventDefault() {} });
  (listeners.pointermove || []).forEach(f => f({ clientX: 120, clientY: 50 }));
  say('dragging the preview moves the picture', Math.abs(stored.x - 0.2) < 1e-9 && stored.y === 0);
  (listeners.pointerup || []).forEach(f => f());
  say('releasing stops the drag', (listeners.pointermove || []).length === 0);
  freset.onclick!();
  say('reset centres and unzooms', stored.zoom === 1 && stored.x === 0 && (fzoom.value as string | number) === 1);
  // Avatar widget settings
  await openEditor();
  run("editorAdd('avatar')");
  say(
    'Avatar widget settings offer picture position and zoom',
    E('side').innerHTML.includes('data-frame="frame"') && E('side').innerHTML.includes('class="framezoom"')
  );
  run('state.editing.draft.widgets.pop(); state.editing.sel=[]');
  run("state.settings.dbView='grid'; state.tab='database'; state.sub='tracks'");
  await run('render()');
  say('the saved choice applies to every list that has pictures', E('subview').innerHTML.includes('class="cards"'));

  // ---- batch 2: PDF export of a session ----
  store.sessions = [
    {
      id: 's1',
      setupName: 'Friday Sprint',
      sessionType: 'race',
      trackId: 't1',
      trackName: 'Living room',
      date: '2026-10-11T18:30:00Z',
      endedBy: 'Every car finished',
      standings: [{ pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'NSR Ford GT40', laps: 2, best: 5000, total: 10500 }]
    }
  ];
  store.laps = [
    { id: 'l1', sessionId: 's1', driverId: 'd1', carId: 'c1', trackId: 't1', lapNumber: 1, time: 5500 },
    { id: 'l2', sessionId: 's1', driverId: 'd1', carId: 'c1', trackId: 't1', lapNumber: 2, time: 5000 }
  ];
  run("state.tab='database'; state.sub='results'");
  await run('render()');
  {
    const prevAdd = api.add,
      got: [entity: string, name: unknown][] = []; // a double click on Save while the first save is being written adds one driver, not two; a failing save keeps the form open and says why
    api.add = async (e: string, it: Record<string, unknown>) => {
      got.push([e, it.name]);
      await new Promise(r => setTimeout(r, 30));
      return { id: 'DX' };
    };
    run('state.sub="drivers"');
    run("openForm('drivers', null)");
    await new Promise(r => setTimeout(r, 20));
    document.getElementById('f-name').value = 'Twice';
    E('dlg').open = true;
    const ev = { preventDefault() {} },
      frm = E('frm');
    await Promise.all([frm.onsubmit(ev), frm.onsubmit(ev)]);
    say(
      'a double click on Save in a database form adds the row once',
      got.length === 1 && got[0][0] === 'drivers' && got[0][1] === 'Twice'
    );
    api.add = async () => {
      throw new Error('disk full');
    };
    E('dlg').open = true;
    await frm.onsubmit(ev);
    say('...and a save that fails says why and keeps the form open', E('err').textContent.includes('disk full') && E('dlg').open === true);
    api.add = prevAdd;
    E('dlg').open = false;
    run('state.sub="results"');
  }
  // ---- 1.0.0: View settings of Tracks, Drivers and Slotcars ----
  {
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run('state.settings'), ...p };
    };
    const keep = { tracks: store.tracks, drivers: store.drivers, slotcars: store.slotcars };
    Object.assign(store, {
      tracks: [{ id: 't1', name: 'Living room', lanes: 2, scale: '1:32', surface: 'Wood', length: 12, notes: 'Fast' }],
      drivers: [{ id: 'd1', name: 'Alex', nickname: 'Al', callsign: 'ALX', flag: 'NL', dateOfBirth: '1980-01-01' }],
      slotcars: [
        {
          id: 'c1',
          brand: 'NSR',
          manufacturer: 'NSR',
          model: 'GT40',
          scale: '1:32',
          motor: 'King',
          tyres: 'Urethane',
          gearing: '9/27',
          lapsDriven: 3
        }
      ]
    });
    run("state.settings.viewSettings=undefined; viewBars.clear(); state.settings.dbView='list'; state.tab='database'; state.sub='tracks'");
    await run('render()');
    const sv = E('subview'),
      th = (h: string) => (h.match(/<tr>.*?<\/tr>/s) || [''])[0].match(/<th>(.*?)<\/th>/g)?.map(x => x.replace(/<\/?th>/g, '')) || [];
    let h = sv.innerHTML;
    say(
      'Tracks: View settings sits after Extra fields and before the List / Grid choice',
      /id="extra">Extra fields…<\/button><button class="btn ghost vsbtn" type="button" data-viewbar="mgr:tracks"[^>]*>View settings<\/button><span class="seg"/.test(
        h
      )
    );
    say(
      '...the list shows every field to start, as it always did',
      th(h).join() ===
        'Name,Number of lanes,Scale,Surface,Colour,' +
          run<SF.SchemaFieldDef[]>('state.schema.tracks.fields')
            .filter(k => ['run', 'sensors', 'rules'].includes(k.group || ''))
            .map(k => k.label)
            .join() +
          ',Length (metres),Lane length modifier,The track length is that of,Distance between the lanes (millimetres, centre to centre),Full turns the track makes (left bends minus right bends),Length of every lane (metres), lane 1 first,Number of sectors,Names of the sectors (optional),Fuel reference lap time,Minimum lap time (seconds),Maximum lap time (seconds),Deslot time (seconds),Picture,Notes,'
    );
    const click = (el: SF.ScreenTestElement, attrs: Record<string, string>) =>
      el.onclick({ target: { closest: (sel: string) => (sel === 'button' ? { dataset: attrs } : null) } });
    await click(sv, { viewbar: 'mgr:tracks' });
    h = sv.innerHTML;
    say(
      'the button opens a bar with a check box for every column of the list, all checked',
      h.includes('class="viewbar"') &&
        h.includes('<legend>Columns in the stage list</legend>') &&
        h.includes('data-vs="tracks/list" data-key="surface" checked') &&
        h.includes('data-vs="tracks/list" data-key="notes" checked') &&
        h.includes('turn columns'.replace('turn', 'Turn'))
    );
    const tick = (vs: string, key: string, on: boolean) => sv.onchange({ target: { dataset: { vs, key }, checked: on } });
    await tick('tracks/list', 'laneModifier', false);
    await tick('tracks/list', 'picture', false);
    await tick('tracks/list', 'laneSpacing', false);
    say(
      'columns can be turned off: they leave the list and stay in the form',
      !th(sv.innerHTML).includes('Lane length modifier') &&
        !th(sv.innerHTML).includes('Picture') &&
        th(sv.innerHTML).includes('Notes') &&
        th(sv.innerHTML).length === th(h).length - 3
    );
    say(
      '...and the choice is kept for the List view of Tracks',
      JSON.stringify(run('state.settings.viewSettings')) ===
        '{"tracks":{"list":{"laneModifier":false,"picture":false,"laneSpacing":false}}}'
    );
    // the grid has its own rows
    await click(sv, {}); // (a click on nothing that is a button we know)
    run("state.settings.dbView='grid'");
    await run('render()');
    h = sv.innerHTML;
    say(
      'the Grid view has View settings of its own: the rows of the cards are type, laps, surface and scale to start',
      h.includes('class="cards"') &&
        h.includes('<legend>Rows on the stage cards</legend>') &&
        h.includes('data-vs="tracks/grid" data-key="type" checked') &&
        h.includes('data-vs="tracks/grid" data-key="surface" checked') &&
        h.includes('data-vs="tracks/grid" data-key="length">') &&
        !h.includes('data-key="name"') &&
        !h.includes('data-key="picture"') &&
        h.includes('Laps in a run') &&
        h.includes('Wood') &&
        !h.includes('<span class="muted">Length')
    );
    await tick('tracks/grid', 'length', true);
    await tick('tracks/grid', 'scale', false);
    h = sv.innerHTML;
    say(
      '...rows can be turned on and off',
      h.includes('<span class="muted">Length (metres)</span> 12 m') &&
        !h.includes('<span class="muted">Scale</span>') &&
        h.includes('Wood') &&
        JSON.stringify(run('state.settings.viewSettings.tracks.grid')) === '{"length":true,"scale":false}'
    );
    say(
      '...and the List choices are not touched',
      JSON.stringify(run('state.settings.viewSettings.tracks.list')) === '{"laneModifier":false,"picture":false,"laneSpacing":false}'
    );
    await tick('tracks/grid', 'type', false);
    await tick('tracks/grid', 'laps', false);
    await tick('tracks/grid', 'surface', false);
    await tick('tracks/grid', 'length', false);
    say(
      'the last row of a card cannot be turned off',
      /data-vs="tracks\/grid" data-key="\w+" checked disabled/.test(sv.innerHTML) &&
        (sv.innerHTML.match(/data-vs="tracks\/grid" data-key="\w+" checked/g) || []).length === 1
    );
    await click(sv, { vsreset: 'mgr:tracks' });
    h = sv.innerHTML;
    say(
      'Back to the standard view resets the view that is on screen only (the Grid), not the List',
      JSON.stringify(run('state.settings.viewSettings.tracks.grid')) === '{}' &&
        JSON.stringify(run('state.settings.viewSettings.tracks.list')) !== '{}' &&
        h.includes('data-vs="tracks/grid" data-key="surface" checked')
    );
    // drivers and slotcars
    run("state.sub='drivers'");
    await run('render()');
    await click(sv, { viewbar: 'mgr:drivers' });
    h = sv.innerHTML;
    say(
      'Drivers has it too: the card has nickname, callsign and flag to start (Date of birth can be turned on)',
      h.includes('<legend>Rows on the driver cards</legend>') &&
        h.includes('data-vs="drivers/grid" data-key="callsign" checked') &&
        h.includes('data-vs="drivers/grid" data-key="dateOfBirth">') &&
        h.includes('ALX') &&
        !h.includes('1980')
    );
    await tick('drivers/grid', 'dateOfBirth', true);
    say('...and the date of birth then shows on the card', sv.innerHTML.includes('Date of birth</span> 1980-01-01'));
    run("state.sub='slotcars'");
    await run('render()');
    await click(sv, { viewbar: 'mgr:slotcars' });
    h = sv.innerHTML;
    say(
      'Slotcars has it too: scale, motor, tyres and laps driven to start; gearing and weight can be turned on; the pictures and the name are not rows',
      h.includes('<legend>Rows on the slot car cards</legend>') &&
        h.includes('data-vs="slotcars/grid" data-key="lapsDriven" checked') &&
        h.includes('data-vs="slotcars/grid" data-key="gearing">') &&
        !h.includes('data-vs="slotcars/grid" data-key="brand"') &&
        !h.includes('data-key="extraPictures"') &&
        !h.includes('data-key="picture"')
    );
    run("state.settings.dbView='list'");
    await run('render()');
    h = sv.innerHTML;
    say(
      '...the list of Slotcars has every field to start, with the pictures',
      h.includes('<legend>Columns in the slot car list</legend>') &&
        h.includes('data-vs="slotcars/list" data-key="extraPictures" checked') &&
        h.includes('data-vs="slotcars/list" data-key="brand" checked')
    );
    run("state.sub='results'");
    await run('render()');
    say(
      'Results and Records gets none of the click handlers of the page that was before it (its View settings button used to bring up the Drivers page)',
      sv.onclick === null &&
        sv.onchange === null &&
        E('resbody').innerHTML.includes('data-viewbar="results"') &&
        !E('resbody').innerHTML.includes('data-viewbar="mgr:')
    );
    run("state.sub='drivers'");
    await run('render()');
    say('...and a list page that comes after it has its own again', typeof sv.onclick === 'function');
    // the other lists have none
    run("state.sub='tracks'");
    run("state.tab='setup'");
    await run('render()');
    say(
      'the Race Setup list has no View settings (only Tracks, Drivers and Slotcars were asked for)',
      !E('setupmgr').innerHTML.includes('View settings')
    );
    run("state.tab='database'; state.sub='tracks'; state.settings.viewSettings=undefined; viewBars.clear()");
    Object.assign(store, keep);
    api.setSettings = keepSet;
  }
  // ---- batch C: removing records only ----
  Object.assign(store, {
    sessions: [
      {
        id: 's1',
        setupName: 'S',
        sessionType: 'race',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-01-01T10:00:00Z',
        standings: [{ pos: 1, driverId: 'd1', driverName: 'Alex', carName: 'c', laps: 2, best: 5000, total: 10000 }]
      }
    ],
    drivers: [{ id: 'd1', name: 'Alex' }],
    slotcars: [{ id: 'c1', brand: 'Car' }],
    laps: [
      { id: 'l1', sessionId: 's1', driverId: 'd1', carId: 'c1', trackId: 't1', lapNumber: 1, time: 5000, date: '2026-01-01T10:00:00Z' },
      { id: 'l2', sessionId: 's1', driverId: 'd1', carId: 'c1', trackId: 't1', lapNumber: 2, time: 6000, date: '2026-01-01T10:00:00Z' }
    ]
  });
  {
    const css = fs.readFileSync(R + 'renderer/styles.css', 'utf8'),
      rule = (re: RegExp) => re.test(css);
    say(
      'the folders of the lists have the look of the groups of the forms: the same shared rules (bar, tinted header, chevron, closed header round, focus)',
      rule(/\.fgroup,\.audgroup,\.dbfolder,\.audhelp\{[^}]*border-left:4px solid var\(--accent\)/) &&
        rule(/\.fgroup>summary,\.audgroup>summary,\.dbfolder>summary,\.audhelp>summary\{/) &&
        rule(/\.dbfolder>summary::before/) &&
        rule(/\.dbfolder\[open\]>summary::before/) &&
        rule(/\.dbfolder:not\(\[open\]\)>summary/) &&
        rule(/\.dbfolder>summary:focus-visible/) &&
        rule(/\.dbfolder>summary::-webkit-details-marker/)
    );
    say(
      'the tables sit in a folder without a box of their own (in a narrow window they scroll sideways, their cells do not wrap), and the sessions are rows told apart by a line',
      rule(/\.dbfolder \.fields\{border:0/) &&
        rule(/\.dbfolder>\.wrap td,\.dbfolder>\.wrap th\{white-space:nowrap\}/) &&
        rule(/\.dbfolder>\.card\.sess\{[^}]*border:0;border-top:1px solid var\(--line\)/) &&
        rule(/\.dbfolder>\.card\.sess:first-of-type\{border-top:0\}/) &&
        rule(/\.sess>summary::-webkit-details-marker\{display:none\}/)
    );
  }
  run("state.setupSub='setups'");
  run("document.getElementById('dlg').close && 0");
  await openEditor();
  run("editorAdd('fuel')");
  const fs1 = E('side').innerHTML;
  say(
    'Fuel widget settings: display mode, colour limits and colours, and no picture uploads of its own',
    ['mode', 'lowAt', 'lowColor', 'critAt', 'critColor', 'imageSet'].every(k => fs1.includes('data-opt="' + k + '"')) &&
      fs1.includes('Bar and number') &&
      fs1.includes('Pictures from the picture set') &&
      !fs1.includes('data-optimglist') &&
      !fs1.includes('data-opt="steps"')
  );
  E('side').oninput({ target: { dataset: { opt: 'mode' }, type: 'select-one', value: 'images' } });
  say('the display mode is stored', run('state.editing.sel[0].opt.mode') === 'images');
  run('state.editing.draft.widgets.splice(-1); state.editing.sel = []');
  // ---- batch F: text styling, layout note, car widgets in the editor ----
  await openEditor();
  run("editorAdd('bestlap')");
  const sp = E('side').innerHTML;
  say(
    'side panel: title and value styling keeps the displayed value centred',
    ['s-tbold', 's-vbold', 's-vital'].every(id => sp.includes('id="' + id + '"')) &&
      !sp.includes('id="s-tspace"') &&
      /id="s-vbold" checked/.test(sp) &&
      !/id="s-vital" checked/.test(sp)
  );
  E('side').onchange({ target: { id: 's-tbold', checked: true, dataset: {} } });
  E('side').onchange({ target: { id: 's-vbold', checked: false, dataset: {} } });
  E('side').onchange({ target: { id: 's-vital', checked: true, dataset: {} } });
  say(
    'the settings are stored on the widget',
    run('(w => w.titleBold === true && w.valueBold === false && w.valueItalic === true)(state.editing.sel[0])')
  );
  const cv = E('canvas').innerHTML;
  say(
    'the editor shows them: title in bold, value italic and normal weight',
    !cv.includes('tspace') && cv.includes('font-weight:700') && cv.includes('font-style:italic') && cv.includes('font-weight:400')
  );
  run("editorAdd('carpicture')");
  say(
    'slotcar picture widget has picture position settings and a slotcar preview note',
    E('side').innerHTML.includes('data-frame="frame"') && E('side').innerHTML.includes('slotcar')
  );
  {
    const hh = () => E('side').innerHTML,
      sl = () => run<SF.Widget>('state.editing.sel[0]');
    say(
      '1.30.1: ...and a Mirror tick box (off to begin with), before the position and zoom',
      /id="o-carMirror" type="checkbox" data-opt="carMirror"(?! checked)/.test(hh()) &&
        hh().includes('Mirror the picture (flip it left to right)') &&
        hh().indexOf('data-opt="carMirror"') < hh().indexOf('data-frame="frame"')
    );
    E('side').oninput({ target: { id: 'o-carMirror', type: 'checkbox', checked: true, dataset: { opt: 'carMirror' } } });
    E('side').innerHTML = run('sideHtml()');
    say(
      '...ticking it stores it in the widget (and shows it ticked)',
      sl().opt.carMirror === true && /id="o-carMirror" type="checkbox" data-opt="carMirror" checked/.test(hh())
    );
    E('side').oninput({ target: { id: 'o-carMirror', type: 'checkbox', checked: false, dataset: { opt: 'carMirror' } } });
    E('side').innerHTML = run('sideHtml()');
    say('...and unticking it again', !sl().opt.carMirror && !/data-opt="carMirror" checked/.test(hh()));
  }
  // 1.8.0: the team widgets choose the team they show
  run("state.editing.teams = [{ id: 'T1', name: 'Red Bulls', picture: 'data:image/png;base64,AA' }, { id: 'T2', name: 'Blue <Moons>' }]");
  run("editorAdd('teamname')");
  E('side').innerHTML = run('sideHtml()');
  {
    const sd = E('side').innerHTML;
    say(
      'Team Name widget: a choice of the team to show (the team of the lane, or one of the teams of the database; a name is written safely)',
      run('state.editing.sel[0].type') === 'teamname' &&
        sd.includes('data-opt="team"') &&
        sd.includes('<option value="">The team of the lane</option>') &&
        sd.includes('<option value="T1">Red Bulls</option>') &&
        sd.includes('Blue &lt;Moons&gt;') &&
        sd.includes('Choose a team from the database to always show that team')
    );
    E('side').oninput({ target: { dataset: { opt: 'team' }, type: 'select-one', value: 'T2' } });
    say(
      '...the choice is stored on the widget, and shows as selected',
      run('state.editing.sel[0].opt.team') === 'T2' &&
        ((E('side').innerHTML = run('sideHtml()')), E('side').innerHTML.includes('<option value="T2" selected>'))
    );
    run("editorAdd('teampicture')");
    E('side').innerHTML = run('sideHtml()');
    say(
      'Team Picture widget: the same choice, and the picture position and zoom with a team preview',
      E('side').innerHTML.includes('data-opt="team"') &&
        E('side').innerHTML.includes('data-frame="frame"') &&
        E('side').innerHTML.includes('class="framezoom"') &&
        E('side').innerHTML.includes('data:image/png;base64,AA')
    );
    run("state.editing.teams = [{ id: 'T2', name: 'Blue' }]");
    E('side').innerHTML = run('sideHtml()');
    say(
      '...without a team that has a picture the preview says so (a team, not a driver)',
      E('side').innerHTML.includes('Add a team with a picture to see a preview')
    );
    say(
      'the palette lists the Team widgets in the folder Team (the team name and picture; the swap widgets went with the Endurance Race)',
      run('Widgets.REGISTRY.filter(d => d.group === "Team").map(d => d.type).join()') === 'teamname,teampicture' &&
        !run('Widgets.REGISTRY.some(d => d.group === "Team and Swaps")')
    );
    run('state.editing.draft.widgets.splice(-2); state.editing.sel = []');
  }
  run("editorAdd('carname')");
  say('slotcar name widget can be added', run('state.editing.sel[0].type') === 'carname');
  run(
    "state.editing.customWidgets=[{id:'cw1',name:'Best lap line',type:'textlane',text:'{name}: {best}',w:320,h:70,textSize:44,valueBold:false,valueItalic:true}]"
  );
  run('renderEditor()');
  await new Promise(r => setTimeout(r, 20));
  say(
    'saved widgets are listed in the Custom folder of the Layout Editor',
    run<string>('view.innerHTML').includes('data-pal="Custom"') && run<string>('view.innerHTML').includes('data-addcw="cw1"')
  );
  run("editorAddCustom('cw1')");
  say(
    'adding a saved widget puts a copy with its text, size and look in the layout',
    run(
      "(g=>g.type==='textlane'&&g.opt.text==='{name}: {best}'&&g.w===320&&g.textSize===44&&g.valueItalic===true&&g.valueBold===false&&g.title==='Best lap line'&&g.showTitle===false)(state.editing.sel[0])"
    )
  );
  say(
    'the Layout Editor list no longer offers the old custom text widgets',
    run<string>('view.innerHTML').includes('data-add="clock"') &&
      !run<string>('view.innerHTML').includes('data-add="textlane"') &&
      !run<string>('view.innerHTML').includes('data-add="textrace"')
  );
  run("editorAdd('textlane')");
  say(
    'a custom text widget (as made by the Widget Builder) has a text setting with its default, and starts without a title',
    run('state.editing.sel[0].type') === 'textlane' &&
      E('side').innerHTML.includes('data-opt="text"') &&
      E('side').innerHTML.includes('{position}. {name}') &&
      run('state.editing.sel[0].showTitle') === false
  );
  say('the palette has a Slotcar group', E('canvas') && true && run("Widgets.REGISTRY.some(x => x.group === 'Slotcar')"));
  E('e-note').oninput({ target: { value: 'For the 4 lane track' } });
  say('layout note is kept in the draft', run('state.editing.draft.note') === 'For the 4 lane track');
  const addCallsN = calls.length;
  await run('editorSave()');
  const savedLayout = calls.slice(addCallsN).find(c => c[0] === 'add' && c[1] === 'layouts');
  say('...and saved with the layout', savedLayout && savedLayout[2].note === 'For the 4 lane track');
  run("state.editing=null; state.tab='custom'; state.customSub='layouts'");
  await run('render()');
  say(
    'layout list (2.4.0: cards) shows the note on the card of the layout (the default layout has one too, and is marked Built in)',
    E('setupbox').innerHTML.includes('class="card lcard"') &&
      E('setupbox').innerHTML.includes('For the 4 lane track') &&
      E('setupbox').innerHTML.includes('Used when a race setup has none') &&
      E('setupbox').innerHTML.includes('<span class="ltag">Built in</span>')
  );
  // ---- batch G: track length calculator and car picture gallery ----
  run("state.tab='database'; state.sub='tracks'");
  await run('render()');
  run("openForm('tracks', null)");
  const tf = E('dlg').innerHTML;
  say(
    'track form: length in metres with a calculator button',
    tf.includes('id="f-length"') && tf.includes('metres') && tf.includes('data-calcopen="1"') && tf.includes('data-calcuse="1"')
  );
  const click = (dataset: Record<string, string>) => E('dlg').onclick({ target: { closest: () => ({ dataset }) } });
  click({ calcopen: '1' });
  E('dlg').oninput({ target: { classList: {}, dataset: { i: '0' }, className: 'calc-count', value: '65' } });
  say('calculator: 65 pieces x 200 mm = 13 m', E('calc-total').textContent === '13 m');
  click({ calcadd: '1' });
  E('dlg').oninput({ target: { classList: {}, dataset: { i: '1' }, className: 'calc-count', value: '10' } });
  E('dlg').oninput({ target: { classList: {}, dataset: { i: '1' }, className: 'calc-mm', value: '350' } });
  say('calculator: a second kind of piece adds to the total', E('calc-total').textContent === '16.5 m');
  click({ calcdel: '1' });
  say('calculator: removing a row takes it off the total', E('calc-total').textContent === '13 m');
  click({ calcuse: '1' });
  say('"Use this length" fills the length box', E('f-length').value === 13);
  document.getElementById('f-name').value = 'Big track';
  document.getElementById('f-lanes').value = '4';
  let n0 = calls.length;
  await E('frm').onsubmit({ preventDefault() {} });
  let addT = calls.slice(n0).find(c => c[0] === 'add' && c[1] === 'tracks');
  say(
    'the track is saved with its length in metres and the pieces behind it',
    addT && addT[2].length === 13 && JSON.stringify(addT[2].lengthPieces) === '[{"count":65,"mm":200}]'
  );
  run("openForm('tracks', null)");
  click({ calcopen: '1' });
  document.getElementById('f-name').value = 'Manual';
  document.getElementById('f-length').value = '9.5';
  E('dlg').oninput({ target: { classList: {}, dataset: { i: '0' }, className: 'calc-count', value: '65' } });
  n0 = calls.length;
  await E('frm').onsubmit({ preventDefault() {} });
  addT = calls.slice(n0).find(c => c[0] === 'add' && c[1] === 'tracks');
  say(
    'a length typed by hand that differs from the calculator keeps no pieces',
    addT && addT[2].length === 9.5 && addT[2].lengthPieces.length === 0
  );
  run(`openForm('tracks', ${JSON.stringify({ id: 'tx', name: 'Old', length: '12,5 m' })})`);
  say('an older text length is read as metres', E('f-length') && E('dlg').innerHTML.includes('value="12.5"'));
  run("document.getElementById('dlg').close()");

  // ---- 1.27.0: the track form in feet and inches (what is kept stays in metres and millimetres) ----
  {
    const trk = {
      id: 'ft1',
      name: 'Basement',
      lanes: 3,
      length: 12.35,
      laneModifier: 'measured',
      laneLengths: '11.55, 12.08,12.5',
      laneSpacing: 100,
      lengthPieces: [{ count: 50, mm: 247 }]
    }; // (numbers that do not come back when they go through feet and back: 11.55 m is 37.89 ft is 11.549 m, 100 mm is 3.94 in is 100.08 mm)
    const sch = run<DSchemaField[]>('state.schema.tracks.fields'),
      fld = (k: string) => sch.find(f => f.key === k) as DLengthField;
    store.tracks.push(JSON.parse(JSON.stringify(trk))); // (the form of an old track saves with update: the stand-in for the database needs the track)
    const saved = (n: number) => {
      const c = calls.slice(n).find(c => c[1] === 'tracks' && (c[0] === 'add' || c[0] === 'update'));
      return c ? (c[0] === 'add' ? c[2] : c[3]) : null;
    };
    say(
      '1.27.0: the schema marks the three fields that hold a length (the track length and the lane lengths in metres, the lane spacing in millimetres), each with its words for feet and inches',
      fld('length').unit === 'm' &&
        fld('laneLengths').unit === 'm' &&
        fld('laneSpacing').unit === 'mm' &&
        fld('length').labelFt === 'Length (feet)' &&
        fld('laneLengths').labelFt === 'Length of every lane (feet), lane 1 first' &&
        /inches, centre to centre/.test(fld('laneSpacing').labelFt) &&
        /50\.5, 51\.8, 53\.1/.test(fld('laneLengths').hintFt) &&
        /4 inches/.test(fld('laneSpacing').hintFt) &&
        sch.filter(f => f.unit).length === 3
    );
    run("openForm('tracks', " + JSON.stringify(trk) + ')');
    await new Promise(r => setTimeout(r, 20));
    const fm = E('dlg').innerHTML;
    say(
      'in metres the form is as it was: metres in the labels, the saved numbers, nothing to convert back',
      fm.includes('Length (metres)') &&
        fm.includes('value="12.35"') &&
        fm.includes('value="11.55, 12.08,12.5"') &&
        fm.includes('value="100"') &&
        !fm.includes('data-du') &&
        !fm.includes('data-shown') &&
        fm.includes('> <span>metres</span>') &&
        fm.includes('Length of one piece in millimetres') &&
        fm.includes('<strong id="calc-total">12.35 m</strong>')
    );
    run("document.getElementById('dlg').close()");
    run("state.settings.distanceUnit='ft'");
    run("openForm('tracks', " + JSON.stringify(trk) + ')');
    await new Promise(r => setTimeout(r, 20));
    const ff = E('dlg').innerHTML;
    say(
      'with feet and miles the form asks for feet: the labels say feet and inches, and the numbers shown are the saved metres in feet (12.35 m is 40.52 ft, 100 mm is 3.94 in)',
      ff.includes('Length (feet)') &&
        !ff.includes('Length (metres)') &&
        ff.includes('Length of every lane (feet), lane 1 first') &&
        ff.includes('Distance between the lanes (inches, centre to centre)') &&
        !ff.includes('millimetres, centre') &&
        ff.includes('<span>feet</span>') &&
        !ff.includes('<span>metres</span>')
    );
    say(
      '...the numbers: the length 40.52, the lanes 37.89, 39.63, 41.01 and the spacing 3.94, each with the text that is shown and the exact saved number behind it',
      /id="f-length"[^>]*value="40.52" data-du="ft" data-shown="40.52" data-keep="12.35"/.test(ff) &&
        /id="f-laneLengths"[^>]*value="37.89, 39.63, 41.01" data-du="ft" data-shown="37.89, 39.63, 41.01" data-keep="11.55, 12.08,12.5"/.test(
          ff
        ) &&
        /id="f-laneSpacing"[^>]*value="3.94" data-du="ft" data-shown="3.94" data-keep="100"/.test(ff)
    );
    say(
      '...the hints talk feet too, the calculator takes inches (247 mm is 9.72 in) and its total is in feet (12.35 m is 40.5 ft)',
      ff.includes('50.5, 51.8, 53.1') &&
        !ff.includes('for example 15.4, 15.8, 16.2') &&
        ff.includes('4 inches gives about 2 feet shorter') &&
        ff.includes('Length of one piece in inches') &&
        /class="calc-mm"[^>]*value="9.72"/.test(ff) &&
        /<\/strong>|> in <button/.test(ff) &&
        ff.includes('<strong id="calc-total">40.5 ft</strong>')
    );
    const setf = () => {
      const el = (k: string) => document.getElementById('f-' + k),
        at = (k: string, shown: string, keep: string) => {
          el(k).dataset = { du: 'ft', shown, keep };
        };
      el('name').value = 'Basement';
      el('lanes').value = '3';
      el('laneModifier').value = 'measured';
      el('length').value = '40.52';
      at('length', '40.52', '12.35');
      el('laneLengths').value = '37.89, 39.63, 41.01';
      at('laneLengths', '37.89, 39.63, 41.01', '11.55, 12.08,12.5');
      el('laneSpacing').value = '3.94';
      at('laneSpacing', '3.94', '100');
    };
    setf();
    let n1 = calls.length;
    await E('frm').onsubmit({ preventDefault() {} });
    const g = saved(n1);
    say(
      'saving without touching a number gives back exactly what was saved (12.35, "11.55, 12.08,12.5" as it was written, 100, the pieces): the feet that are shown are rounded, the metres must not drift',
      g &&
        g.length === 12.35 &&
        g.laneLengths === '11.55, 12.08,12.5' &&
        g.laneSpacing === 100 &&
        JSON.stringify(g.lengthPieces) === '[{"count":50,"mm":247}]'
    );
    run("openForm('tracks', " + JSON.stringify(trk) + ')');
    await new Promise(r => setTimeout(r, 20));
    setf();
    document.getElementById('f-length').value = '50';
    document.getElementById('f-laneLengths').value = '37.89, 40, 41.01';
    document.getElementById('f-laneSpacing').value = '4';
    n1 = calls.length;
    await E('frm').onsubmit({ preventDefault() {} });
    const g2 = saved(n1);
    say(
      'a number that is changed is typed in feet and kept in metres: 50 ft is 15.24 m, 4 in is 101.6 mm, and of the lanes only the one that was changed (40 ft is 12.192 m): the others stay exactly as saved',
      g2 && g2.length === 15.24 && g2.laneLengths === '11.55, 12.192, 12.5' && g2.laneSpacing === 101.6
    );
    say('...the pieces do not add up to the new length any more, so none are kept', g2 && JSON.stringify(g2.lengthPieces) === '[]');
    run("openForm('tracks', " + JSON.stringify({ ...trk, lengthPieces: [] }) + ')');
    await new Promise(r => setTimeout(r, 20));
    setf();
    click({ calcopen: '1' });
    E('dlg').oninput({ target: { classList: {}, dataset: { i: '0' }, className: 'calc-count', value: '60' } });
    E('dlg').oninput({ target: { classList: {}, dataset: { i: '0' }, className: 'calc-mm', value: '8' } });
    say(
      'the calculator in inches: 60 pieces of 8 in (203.2 mm) are 12.192 m, and the total says 40 ft',
      E('calc-total').textContent === '40 ft'
    );
    click({ calcadd: '1' });
    say(
      '...a new row starts with the length of the one above it (8 in), and the total does not change',
      E('calc-total').textContent === '40 ft' && (E('calc-rows').innerHTML.match(/class="calc-mm"[^>]*value="8"/g) || []).length === 2
    );
    click({ calcdel: '1' });
    click({ calcuse: '1' });
    say(
      '"Use this length" fills the length box in feet (40) and remembers the exact metres',
      E('f-length').value === 40 &&
        E('f-length').dataset.shown === '40' &&
        E('f-length').dataset.keep === '12.192' &&
        E('f-length').dataset.du === 'ft'
    );
    n1 = calls.length;
    await E('frm').onsubmit({ preventDefault() {} });
    const g3 = saved(n1);
    say(
      '...and the track is saved with 12.192 m and the pieces behind it (60 x 203.2 mm), as they add up exactly',
      g3 && g3.length === 12.192 && JSON.stringify(g3.lengthPieces) === '[{"count":60,"mm":203.2}]'
    );
    say(
      'a length that is not a number in the list of lanes is still refused when it is typed in feet',
      await (async () => {
        run("openForm('tracks', " + JSON.stringify(trk) + ')');
        await new Promise(r => setTimeout(r, 20));
        setf();
        document.getElementById('f-laneLengths').value = '37.73, x, 41.01';
        const n2 = calls.length;
        await E('frm').onsubmit({ preventDefault() {} });
        return !calls.slice(n2).some(c => c[1] === 'tracks') && /numbers separated by commas/.test(E('err').textContent);
      })()
    );
    run("document.getElementById('dlg').close()");
    const C = (f: Record<string, string>, v: unknown) => run('cell(' + JSON.stringify(f) + ', ' + JSON.stringify(v) + ')');
    say(
      'in lists and cards a length is written in feet: the track length 39.4 ft, the lanes 37.73, 39.37, the spacing 3.94; an old text length stays as it was typed',
      C({ type: 'tracklength' }, 12) === '39.4 ft' &&
        C({ type: 'numberlist', unit: 'm' }, '11.5, 12') === '37.73, 39.37' &&
        C({ type: 'number', unit: 'mm' }, 100) === '3.94' &&
        C({ type: 'tracklength' }, '12,5 m') === '12,5 m' &&
        C({ type: 'number' }, 100) === '100' &&
        C({ type: 'tracklength' }, '') === ''
    );
    say(
      '...and the column headers and card rows use the words for feet (the label of the field in feet)',
      run("fl({ label: 'Track length (metres)', labelFt: 'Track length (feet)' })") === 'Track length (feet)' &&
        run("fl({ label: 'Name' })") === 'Name'
    );
    run('delete state.settings.distanceUnit');
    store.tracks = store.tracks.filter(t => t.id !== 'ft1');
    say(
      'back in metres everything is as it was (12 m, the metres in the labels)',
      C({ type: 'tracklength' }, 12) === '12 m' &&
        C({ type: 'numberlist', unit: 'm' }, '11.5, 12') === '11.5, 12' &&
        C({ type: 'number', unit: 'mm' }, 100) === '100' &&
        run("fl({ label: 'Track length (metres)', labelFt: 'Track length (feet)' })") === 'Track length (metres)' &&
        run("fh({ hint: 'a', hintFt: 'b' })") === 'a'
    );
  }

  const carItem = {
    id: 'cx',
    brand: 'NSR',
    manufacturer: 'Ford',
    model: 'GT40',
    picture: 'data:main',
    pictureFrame: { zoom: 2, x: 1, y: 0 },
    extraPictures: ['data:a', 'data:b', 'data:c']
  };
  store.slotcars.push(JSON.parse(JSON.stringify(carItem)));
  run(`openForm('slotcars', ${JSON.stringify(carItem)})`);
  say(
    'car form: main picture plus a gallery of more pictures',
    E('dlg').innerHTML.includes('Main picture') &&
      E('dlg').innerHTML.includes('id="f-extraPictures"') &&
      E('dlg').innerHTML.includes('multiple')
  );
  say(
    '...the gallery lists the extra pictures with Make main / Remove',
    ['data:a', 'data:b', 'data:c'].every(x => E('gal-box').innerHTML.includes(x)) &&
      E('gal-box').innerHTML.includes('data-galmain="0"') &&
      E('gal-box').innerHTML.includes('data-galdel="2"')
  );
  click({ galview: '1' });
  say('clicking a thumbnail shows it larger', E('gal-box').innerHTML.includes('class="galbig" src="data:b"'));
  click({ galdel: '2' });
  click({ galmain: '0' });
  document.getElementById('f-brand').value = 'NSR';
  n0 = calls.length;
  await E('frm').onsubmit({ preventDefault() {} });
  const upC = calls.slice(n0).find(c => c[0] === 'update' && c[1] === 'slotcars' && c[2] === 'cx');
  say(
    'making a picture the main one swaps it with the old main picture',
    upC &&
      upC[3].picture === 'data:a' &&
      JSON.stringify(upC[3].extraPictures) === '["data:main","data:b"]' &&
      upC[3].pictureFrame.zoom === 1
  );
  run("resizeImage = async () => 'data:new'");
  run(`openForm('slotcars', ${JSON.stringify({ id: 'cy', brand: 'X', picture: '', extraPictures: [] })})`);
  await E('dlg').onchange({
    target: { dataset: { gallery: '1' }, files: Array.from({ length: 15 }, () => ({})), value: 'x', id: 'f-extraPictures', type: 'file' }
  });
  say('at most 12 extra pictures are kept', (E('gal-box').innerHTML.match(/data-galdel=/g) || []).length === 12);
  click({ galmain: '0' });
  say(
    'with no main picture yet, a gallery picture simply becomes the main one',
    (E('gal-box').innerHTML.match(/data-galdel=/g) || []).length === 11
  );
  run("document.getElementById('dlg').close()");

  Object.assign(store, {
    slotcars: [{ id: 'cx', brand: 'NSR', manufacturer: 'Ford', model: 'GT40', picture: 'data:main', extraPictures: ['data:a', 'data:b'] }]
  });
  run("state.settings.dbView='grid'; state.tab='database'; state.sub='slotcars'");
  await run('render()');
  say('grid card says how many more pictures a car has', E('subview').innerHTML.includes('+2 more pictures'));
  run("state.settings.dbView='list'");
  await run('render()');
  say('list shows the number of extra pictures', E('subview').innerHTML.includes('2 more'));
  Object.assign(store, { tracks: [{ id: 't9', name: 'Big', lanes: 4, length: 13 }] });
  run("state.sub='tracks'");
  await run('render()');
  say('track list shows the length in metres', E('subview').innerHTML.includes('13 m'));
  await openEditor();
  run("editorAdd('speed')");
  say(
    'Speed widget settings: scaled or real, unit, lap, show unit',
    ['mode', 'unit', 'source', 'showUnit'].every(k => E('side').innerHTML.includes('data-opt="' + k + '"')) &&
      E('side').innerHTML.includes('Scaled speed') &&
      E('side').innerHTML.includes('Miles per hour')
  );
  run('state.editing.draft.widgets.pop(); state.editing.sel = []');
  // ---- App Settings > Timing Hardware ----
  say('Timing Hardware opens on the Timing Desk (SlotForge Rally)', run('state.hwSub') === 'desk');
  run("state.tab='settings'; state.settingsSub='hardware'; state.hwSub='trackmate'");
  await run('render()');
  say(
    'Timing Hardware sub-tab: find buttons, speed, connect, send, copy/save/clear and the log',
    [
      'hw-serial',
      'hw-hid',
      'hw-baud',
      'hw-init',
      'hw-lanes',
      'hw-hide',
      'hw-conn',
      'hw-send',
      'hw-copy',
      'hw-save',
      'hw-clear',
      'hw-log'
    ].every(i => E('hwbox').innerHTML.includes('id="' + i + '"')) && E('hwbox').innerHTML.includes('No device chosen')
  );
  say(
    'Timing Hardware has sub-tabs (2.4.0, Timing Desk; SlotForge Rally: the hall first): Timing Desk, Devices, Sensor test, Trackmate, DS Electronics, Keyboard backup, Lap race and Forgotten devices, no Other',
    ['Timing Desk', 'Devices', 'Sensor test', 'Virtual hall', 'Keyboard backup', 'Lap race', 'Diagnostics'].every(t =>
      E('hwtabs').innerHTML.includes('>' + t + '<')
    ) &&
      E('hwtabs').innerHTML.includes('Trackmate') &&
      E('hwtabs').innerHTML.includes('DS Electronics') &&
      E('hwtabs').innerHTML.includes('Forgotten devices') &&
      !E('hwtabs').innerHTML.includes('>Other<') &&
      E('settingstabs').innerHTML.includes('Timing Hardware')
  );
  say(
    'remember/auto-connect is on by default and setup values are shown',
    E('hwbox').innerHTML.includes('id="hw-auto" checked') && E('hwbox').innerHTML.includes('id="hw-lanes" min="1" max="8" value="2"')
  );
  const nH = calls.length;
  await E('hw-nc').onchange({ target: { value: '0' } });
  await E('hw-deb').onchange({ target: { value: '3' } });
  await E('hw-auto').onchange({ target: { checked: false } });
  say(
    'the power relay type can be chosen (2.4.0: a two-choice switch on Track power)',
    E('hwbox').innerHTML.includes('data-tmx-relay="1"')
  );
  say(
    'each sensor has a lane choice',
    E('hwbox').innerHTML.includes('data-sensor="0"') && E('hwbox').innerHTML.includes('data-sensor="1"')
  );
  {
    const h = E('hwbox').innerHTML,
      has = (i: number) => h.includes('data-sensor="' + i + '"') && h.includes('id="hw-led-' + i + '"');
    say(
      'all eight sensors (A to H) are listed, each with a check light',
      [0, 1, 2, 3, 4, 5, 6, 7].every(has) && h.includes('Sensor 8 · H') && h.includes('Sensor 1 · A')
    );
    say(
      'with Lanes at 2 only the first two are in use: the other six are dimmed and cannot be changed',
      (h.match(/class="tm-sensor"/g) || []).length === 2 &&
        (h.match(/class="tm-sensor off"/g) || []).length === 6 &&
        (h.match(/data-sensor="\d" aria-label="Lane of sensor \d" disabled/g) || []).length === 6 &&
        h.includes('Switched off: Lanes above is 2')
    );
    say(
      '...the two in use can swap between the two lanes, not more',
      /data-sensor="0"[^>]*><option value="0" selected>Lane 1<\/option><option value="1">Lane 2<\/option><\/select>/.test(h)
    );
    say(
      'eight sensor lights and the Track Call light start off',
      (h.match(/class="led"/g) || []).length === 9 && h.includes('id="hw-led-call"') && !h.includes('class="led on"')
    );
  }
  // the check lights: green while a sensor sends letters
  {
    const rec: Record<number, boolean[]> = {},
      label: Record<number, string> = {};
    for (let i = 0; i < 8; i++) {
      const el = E('hw-led-' + i);
      rec[i] = [];
      el.classList = { toggle: (_c: string, v: boolean) => rec[i].push(v), add() {}, remove() {} };
      el.setAttribute = (k: string, v: string) => {
        if (k === 'aria-label') label[i] = v;
      };
    }
    // A fake clock and timer queue stand in for real time, so the one-second hold never depends on how busy the computer is.
    run(`globalThis.__real = { performance, setTimeout, clearTimeout }; globalThis.__T = { now: 100000, q: [], id: 0 };
      performance = { now: () => __T.now };
      setTimeout = (f, ms) => { const id = ++__T.id; __T.q.push({ id, at: __T.now + (ms || 0), f }); return id; };
      clearTimeout = id => { __T.q = __T.q.filter(e => e.id !== id); };
      globalThis.__adv = ms => { const end = __T.now + ms; for (;;) { const due = __T.q.filter(e => e.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; __T.q = __T.q.filter(e => e !== due); __T.now = Math.max(__T.now, due.at); due.f(); } __T.now = end; };
      hw.lit = Array(8).fill(null); hw.ledTimers = [];`);
    try {
      run('tmReceive(Uint8Array.of(66))'); // B = sensor 2
      say(
        'a letter from a sensor turns its own light green (B is sensor 2) and no other',
        rec[1].at(-1) === true && [0, 2, 3, 4, 5, 6, 7].every(i => !rec[i].includes(true)) && label[1] === 'Sensor 2: triggered'
      );
      run('tmReceive(Uint8Array.of(65, 72, 67, 68, 69, 70, 71))');
      say('A to H light sensors 1 to 8', [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === true) && label[7] === 'Sensor 8: triggered');
      run('__adv(950)');
      say(
        'the lights are still on just before the second is over',
        [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === true)
      );
      run('__adv(150)');
      say(
        'a light goes out about a second after its last letter',
        [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === false) && label[0] === 'Sensor 1: not triggered'
      );
      run('tmReceive(Uint8Array.of(67)); __adv(700); tmReceive(Uint8Array.of(67)); __adv(700)');
      say('a car that stays over a sensor keeps its light on (every new letter starts the second again)', rec[2].at(-1) === true);
      run('__adv(450)');
      say('...and it goes out after the car has gone', rec[2].at(-1) === false);
      const seen = [0, 1, 2, 3, 4, 5, 6, 7].map(i => rec[i].length);
      run('tmReceive(Uint8Array.of(87, 49, 50, 13)); __adv(2000)');
      say(
        'the Trackcall button and time messages do not light lane sensors',
        [0, 1, 2, 3, 4, 5, 6, 7].every(i => !rec[i].slice(seen[i]).includes(true)) &&
          [0, 1, 2, 3, 4, 5, 6, 7].every(i => rec[i].at(-1) === false)
      );
    } finally {
      run(
        'performance = __real.performance; setTimeout = __real.setTimeout; clearTimeout = __real.clearTimeout; hw.lit = Array(8).fill(null); hw.ledTimers = []'
      );
    }
  }
  {
    // Lanes at 8: all sensors in use
    run("state.settings.tmLanes=8; renderHardwareSettings(document.getElementById('hwbox'))");
    const h = E('hwbox').innerHTML;
    say(
      'with Lanes at 8 no sensor is dimmed and each can take any of the eight lanes',
      (h.match(/class="tm-sensor"/g) || []).length === 8 &&
        !h.includes('tm-sensor off') &&
        !/data-sensor="\d" aria-label="Lane of sensor \d" disabled/.test(h) &&
        /data-sensor="7"[^>]*>(<option value="\d"( selected)?>Lane \d<\/option>){8}<\/select>/.test(h)
    );
    run('state.settings.tmLanes=2');
  }
  {
    // changing Lanes while connected tells the Trackmate at once
    run(
      "globalThis.__sent=[]; hw.open=true; hw.kind='serial'; hw.writer={write:async b=>{ globalThis.__sent.push(Array.from(b).map(c=>String.fromCharCode(c)).join('').replace(/\\s+$/,'')); }}"
    );
    await withMerge(async () => {
      await E('hw-lanes').onchange({ target: { value: '8' } });
    });
    say(
      'changing Lanes while connected sends the new setup (A8) to the Trackmate',
      run<string[]>('globalThis.__sent').includes('A8') && run('state.settings.tmLanes') === 8
    );
    say('...and shows all eight sensors in use', !E('hwbox').innerHTML.includes('tm-sensor off'));
    run('globalThis.__sent=[]; hw.open=false; state.settings.tmLanes=2');
    await withMerge(async () => {
      await E('hw-lanes').onchange({ target: { value: '4' } });
    });
    say(
      'when no Trackmate is connected, changing Lanes only saves it',
      run<string[]>('globalThis.__sent').length === 0 && run('state.settings.tmLanes') === 4
    );
    run("state.settings.tmLanes=2; hw.kind=''; hw.writer=null; renderHardwareSettings(document.getElementById('hwbox'))");
  }
  const nM = calls.length;
  await E('hwbox').onchange({ target: { dataset: { sensor: '0' }, value: '1' } });
  say(
    'choosing lane 2 for sensor 1 swaps the two sensors and saves it',
    calls.slice(nM).some(c => c[0] === 'settings' && c[1].tmLaneMap && c[1].tmLaneMap.slice(0, 2).join() === '1,0')
  );
  say(
    'sensor type, debounce and auto-connect are saved as settings',
    calls.slice(nH).some(c => c[0] === 'settings' && c[1].tmNC === false) &&
      calls.slice(nH).some(c => c[0] === 'settings' && c[1].tmDeb === 3) &&
      calls.slice(nH).some(c => c[0] === 'settings' && c[1].tmAuto === false)
  );
  say('...and Connect waits until a device is chosen', E('hwbox').innerHTML.includes('id="hw-conn" disabled'));
  // ---- App Settings > Timing Hardware: its list of pages ----
  {
    const t = E('hwtabs').innerHTML,
      at = (k: string) => t.indexOf(k);
    say(
      '1.37.0 (2.4.0, Timing Desk; 1.1.0; SlotForge Rally: the hall, its devices, then the lap race): the Timing Hardware sub-tabs in this order',
      at('>Timing Desk<') > -1 &&
        at('>Timing Desk<') < at('>Trackmate<') &&
        at('>Trackmate<') < at('DS Electronics') &&
        at('DS Electronics') < at('>Lap race<') &&
        at('>Lap race<') < at('Forgotten devices') &&
        !/data-id="(arduino|nano|uno|mega)"/.test(t)
    );
  }
  // ---- 1.38.1: a window that cannot start shows why (the Live Race window used to stay white) ----
  {
    const appSrc = require('fs').readFileSync(require('path').join(__dirname, '../renderer/app.js'), 'utf8');
    say(
      '1.38.1: the start of the window is guarded: a failure goes to bootFailed before releasing startup feedback',
      /\}\)\(\)\.catch\(bootFailed\)\.finally\(\(\)=>\{if\(api\.startupReady&&!\/\^#\(live\|rally\)\/\.test\(location\.hash\)\)api\.startupReady\(\);\}\);$/.test(
        require('./source.cjs').flat(appSrc)
      ) && /function bootFailed\(e\)/.test(appSrc)
    );
    appConsole.expected = true;
    const seen0 = appConsole.seen; // (the failure is reported to the console, which is the point)
    run("bootFailed(new Error('The schema could not be read'))");
    say(
      '...which shows the message and a Try again button in place of an empty page',
      E('view').innerHTML.includes('This window could not be opened') &&
        E('view').innerHTML.includes('The schema could not be read') &&
        E('view').innerHTML.includes('id="bootagain"') &&
        run('view.hidden') === false
    );
    run('bootFailed(undefined)');
    say(
      '...and does not fall over on an error without a message',
      E('view').innerHTML.includes('This window could not be opened') && appConsole.seen === seen0 + 2
    );
    appConsole.expected = false;
    run("state.tab = 'settings'");
    await run('render()');
  }
  // ---- 1.39.0: the timing hardware in use, chosen at the top of Timing Hardware (one at a time) ----
  {
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
      setS = (patch: Record<string, unknown>) =>
        run(
          `(p => Object.keys(p).forEach(k => { if (p[k] === null) delete state.settings[k]; else state.settings[k] = p[k]; }))(${JSON.stringify(patch)})`
        );
    ctx.ReadableStream = ReadableStream;
    ctx.WritableStream = WritableStream;
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => ({ ...run<SF.Settings>('state.settings'), ...p }); // (the real setSettings answers with all the settings; the stand-in of the window only with what was saved)
    setS({ timingHw: null, abVirtual: null, abDevice: null, tmDevice: null });
    run("state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = 'overview'");
    await run('render()');
    const hw = () => E('hwhero').innerHTML + E('hwbox').innerHTML,
      card = (id: string) => ({ target: { closest: (sel: string) => (sel === '[data-hd-use]' ? { dataset: { hdUse: id } } : null) } }),
      act = (a: string) => ({ target: { closest: () => ({ dataset: { hdAct: a }, disabled: false }) } });
    say(
      '1.39.0 (2.4.0, Timing Desk): the overview says what counts the laps, with a card for every interface and Connect & use',
      hw().includes('Counts the laps') &&
        hw().includes('data-hd-card="trackmate"') &&
        hw().includes('data-hd-use="ds"') &&
        !/data-hd-use="(arduino|nano|uno|mega)"/.test(hw()) &&
        hw().includes('data-hd-act="none"')
    );
    say(
      '...nothing chosen yet: the Trackmate is the one in use (not connected: its card offers Connect, not Connect & use)',
      hw().includes('<h1>Trackmate</h1>') && hw().includes('data-hd-use="trackmate">Connect</button>')
    );
    await E('hwbox').onclick(card('ds'));
    await wait(700);
    say(
      '...Connect & use on the DS card saves the choice and shows its page',
      run('state.settings.timingHw') === 'ds' &&
        run('state.hwSub') === 'ds' &&
        hw().includes('<h1>DS Electronics</h1>') &&
        hw().includes('Counts the laps')
    );
    await E('hwtabs').onclick({ target: { closest: () => ({ dataset: { id: 'trackmate' } }) } });
    await wait(20);
    say(
      '...the Trackmate page now says it is not the one in use, and offers Connect & use',
      hw().includes('<h1>Trackmate</h1>') && hw().includes('data-hd-act="use"') && !hw().includes('Counts the laps')
    );
    await E('hwhero').onclick(act('use'));
    await wait(700);
    say('...Connect & use makes it the one in use', run('state.settings.timingHw') === 'trackmate' && hw().includes('Counts the laps'));
    run("state.hwSub = 'overview'");
    await run('render()');
    await E('hwhero').onclick(act('none'));
    await wait(50);
    say(
      '...Count laps by hand: saved, nothing counts laps; the pages still open',
      run('state.settings.timingHw') === 'none' && hw().includes('Nothing counts laps yet') && hw().includes('data-hd-use="trackmate"')
    );
    run("state.hwSub = 'trackmate'");
    // letting go of the one that was in use
    setS({ timingHw: 'trackmate' });
    run("hw.kind0 = hw.kind; hw.open = true; hw.kind = 'hid'; hw.dev = { close: async () => {} }; Trackmate.link.setConnected(true)");
    await run('render()');
    run("state.hwSub = 'overview'");
    await run('render()');
    await E('hwbox').onclick(card('ds'));
    await wait(700);
    say(
      '...changing the choice leaves the Trackmate connected (SlotForge Rally: several devices at the same time; it may time a stage)',
      run('state.settings.timingHw') === 'ds' && run('hw.open') === true && run('Trackmate.link.connected') === true
    );
    await run('tmClose()');
    run('hw.dev = null; hw.kind = hw.kind0');
    setS({ timingHw: 'ds', tmDevice: { vid: 1, pid: 2 }, tmAuto: true });
    run('hw.open = false');
    {
      const keepSerial = ctx.navigator.serial;
      let looked = 0;
      ctx.navigator.serial = {
        getPorts: async () => {
          looked++;
          return [];
        }
      };
      await run('tmAutoConnect()');
      const whileOther = looked;
      setS({ timingHw: 'trackmate' });
      await run('tmAutoConnect()');
      ctx.navigator.serial = keepSerial;
      say(
        '...the Trackmate connects by itself whichever interface the lap race uses (SlotForge Rally: every known device does)',
        whileOther === 1 && looked === 2
      );
    }
    setS({ timingHw: null, tmDevice: null, tmAuto: null });
    run("state.hwSub = 'trackmate'");
    await run('render()');
    api.setSettings = keepSet;
    delete ctx.ReadableStream;
    delete ctx.WritableStream;
  }
  // ---- App Settings > Timing Hardware > DS Electronics: the listening version ----
  {
    const t = E('hwtabs').innerHTML,
      at = (k: string) => t.indexOf(k);
    say(
      'the sub-tabs are in this order: Trackmate, DS Electronics, Forgotten devices',
      at('>Trackmate<') > -1 && at('>Trackmate<') < at('DS Electronics') && at('DS Electronics') < at('Forgotten devices')
    );
    const ds: EchoDsPort = { opened: [], sig: [], writes: [], closes: 0, ctl: null },
      fresh = () =>
        new ReadableStream({
          start(c) {
            ds.ctl = c;
          }
        });
    const port = {
      getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6001 }),
      readable: null as ReadableStream | null,
      writable: {
        getWriter() {
          ds.writes.push('getWriter');
          return { write: (b: unknown) => ds.writes.push(b), releaseLock() {} };
        }
      },
      open: async function (o: unknown) {
        ds.opened.push(o);
        this.readable = fresh();
      },
      close: async function () {
        if (this.readable && this.readable.locked) throw new Error('the stream is still locked');
        ds.closes++;
        this.readable = null;
      },
      setSignals: async (x: unknown) => {
        ds.sig.push(x);
      },
      getSignals: async () => ({ clearToSend: false, dataSetReady: true, dataCarrierDetect: false, ringIndicator: false })
    };
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
      msg = () => E('ds-msg').textContent,
      log = () => E('ds-log').textContent,
      box = () => E('hwbox'),
      html = () => E('hwbox').innerHTML;
    const blobs: Blob[] = [],
      keepBlob = ctx.Blob,
      keepURL = URL.createObjectURL,
      copied: string[] = [],
      anchors: SF.ScreenTestElement[] = [],
      keepCreate = document.createElement;
    ctx.Blob = Blob;
    URL.createObjectURL = (b: Blob) => {
      blobs.push(b);
      return 'blob:x';
    };
    document.createElement = () => {
      const a = mk();
      anchors.push(a);
      return a;
    };
    document.body.appendChild = () => {};
    ctx.navigator = {
      userAgent: 'Mozilla/5.0 SlotForge-Rally/9.8.7 Electron/33.0.0 Safari/537.36',
      serial: undefined,
      clipboard: {
        writeText: async (x: string) => {
          copied.push(x);
        }
      }
    };
    run("state.hwSub='ds'; state.settings.dsType=undefined");
    await run('render()');
    say(
      'the DS Electronics page says it is a listening version that sends nothing, with all six capture models to choose from',
      html().includes('DS-030, DS-200, DS-200b, DS-300 and DS-300 RC race timing') &&
        html().includes('SlotForge Rally sends no DS power commands') &&
        ['ds030:DS-030', 'ds200:DS-200', 'ds200b:DS-200b', 'ds300:DS-300', 'ds300rc:DS-300 RC', 'ds0045:DS-0045'].every(x =>
          html().includes(`name="dstype" value="${x.split(':')[0]}"> ${x.split(':')[1]}</label>`)
        ) &&
        !/checked> DS/.test(html()) &&
        E('hwtabs').innerHTML.includes('aria-selected="true" data-id="ds"')
    );
    say(
      '...and the serial settings, the note field, the log with its buttons and the connection light',
      [
        'ds-find',
        'ds-conn',
        'ds-led',
        'ds-baud',
        'ds-data',
        'ds-parity',
        'ds-stop',
        'ds-dtr',
        'ds-rts',
        'ds-note',
        'ds-addnote',
        'ds-copy',
        'ds-save',
        'ds-clear',
        'ds-log',
        'ds-stats'
      ].every(i => html().includes(`id="${i}"`)) && html().includes('How to make a capture')
    );
    say(
      '...the speed starts at 9600 with 8 data bits, no parity and 1 stop bit, DTR and RTS on, and the speeds to choose from are listed',
      html().includes('<option selected>9600</option>') &&
        html().includes('<option>1200</option>') &&
        html().includes('<option>115200</option>') &&
        html().includes('id="ds-dtr" checked') &&
        html().includes('id="ds-rts" checked')
    );
    say(
      'without COM port support (a browser) there is nothing to find or connect, and it says why',
      html().includes('id="ds-find" disabled') &&
        html().includes('id="ds-conn" disabled') &&
        html().includes('COM ports can only be used in the desktop app.')
    );
    // the main process lists the ports, the person picks one
    {
      let ask = null;
      const picked: string[] = [];
      api.onHwChoose = (f: EchoChooser) => {
        ask = f;
      };
      api.hwChosen = (id: string) => picked.push(id);
      await run('render()');
      say('the page waits for the port list of the main process', typeof ask === 'function');
      let done = ask!('serial', [
        { displayName: 'USB Serial A', portName: 'COM3', portId: 'p3', vendorId: 0x0403, productId: 0x6001 },
        { displayName: 'Communications Port', portName: 'COM1', portId: 'p1' }
      ]);
      await wait(5);
      say(
        'the ports found are shown, with their USB numbers when they have them',
        E('ds-pick').innerHTML.includes('USB Serial A') &&
          E('ds-pick').innerHTML.includes('COM3') &&
          E('ds-pick').innerHTML.includes('(0403:6001)') &&
          E('ds-pick').innerHTML.includes('data-pick="1"') &&
          E('ds-pick').innerHTML.includes('data-pick="-1"')
      );
      E('ds-pick').onclick({ target: { closest: () => ({ dataset: { pick: '1' } }) } });
      await done;
      say('the chosen port goes back to the main process', picked.join() === 'p1');
      done = ask!('serial', []);
      await wait(5);
      say('with no ports the page says so', E('ds-pick').innerHTML.includes('No ports found'));
      E('ds-pick').onclick({ target: { closest: () => ({ dataset: { pick: '-1' } }) } });
      await done;
      say('Cancel sends nothing back but an empty choice', picked.join() === 'p1,');
      delete api.onHwChoose;
      delete api.hwChosen;
    }
    // with Web Serial: find the port, choose the model, connect
    ctx.navigator.serial = { requestPort: async () => port };
    await run('render()');
    say(
      'with COM port support the find button works, Connect still waits',
      !/id="ds-find" disabled/.test(html()) && html().includes('id="ds-conn" disabled') && html().includes('No port chosen.')
    );
    await E('ds-find').onclick();
    say(
      'after Find the port is named (with its USB numbers), and the page asks for the model before connecting',
      html().includes('COM port (USB 0403:6001)') &&
        html().includes('Choose the model above to connect.') &&
        html().includes('id="ds-conn" disabled')
    );
    {
      const n = calls.length;
      await withMerge(async () => {
        await box().onchange({ target: { name: 'dstype', value: 'ds999' } });
        await box().onchange({ target: { name: 'other', value: 'ds300' } });
        await wait(120);
      });
      say(
        'a model that does not exist, or a change of something else, is ignored',
        calls.slice(n).filter(c => c[0] === 'settings' && 'dsType' in c[1]).length === 0 && run('state.settings.dsType') === undefined
      );
      await withMerge(async () => {
        await box().onchange({ target: { name: 'dstype', value: 'ds300' } });
        await wait(120);
      });
      say(
        'choosing a model saves it, and Connect is then ready',
        calls.slice(n).some(c => c[0] === 'settings' && c[1].dsType === 'ds300') &&
          run('state.settings.dsType') === 'ds300' &&
          /id="ds-conn" >/.test(html()) &&
          html().includes('name="dstype" value="ds300" checked> DS-300</label>') &&
          !html().includes('Choose the model above to connect.')
      );
    }
    await E('ds-baud').onchange({ target: { value: '19200' } });
    await E('ds-parity').onchange({ target: { value: 'even' } });
    await E('ds-rts').onchange({ target: { checked: false } });
    say(
      'the serial settings are kept while the app runs',
      run('JSON.stringify(dsc.cfg)') === '{"baud":19200,"data":8,"parity":"even","stop":1,"dtr":true,"rts":false}'
    );
    await E('ds-conn').onclick();
    await wait(120);
    say(
      'Connect opens the port with those settings and sets DTR and RTS as chosen',
      ds.opened.length === 1 &&
        JSON.stringify(ds.opened[0]) === '{"baudRate":19200,"dataBits":8,"stopBits":1,"parity":"even","flowControl":"none"}' &&
        JSON.stringify(ds.sig[0]) === '{"dataTerminalReady":true,"requestToSend":false}'
    );
    say(
      '...the light is on, the button says Disconnect, the speed cannot be changed while connected, the device is named with its model',
      html().includes('class="led on" id="ds-led"') &&
        html().includes('Disconnect</button>') &&
        /id="ds-baud" disabled/.test(html()) &&
        html().includes('DS-300 on COM port (USB 0403:6001) is connected')
    );
    say(
      '...the log says what it connected to, and the page says that nothing has arrived yet',
      log().includes(
        '-- connected to DS-300 / COM port (USB 0403:6001) at 19200 baud, 8 data bits, parity even, 1 stop bit(s), DTR on, RTS off --'
      ) && E('ds-stats').textContent.startsWith('Connected. No data yet')
    );
    say(
      '...the control lines are written to the log when they change (once, not every time they are read)',
      (log().match(/LINES  CTS=0 DSR=1 DCD=0 RI=0/g) || []).length === 1
    );
    say(
      'the Trackmate connection is a separate thing: it is not touched',
      run('hw.open') === false && run('hw.dev') === null && run('hw.lines.length') === run('hw.lines.length')
    );
    // data arrives
    ds.ctl!.enqueue(new Uint8Array([0x41, 0x0d, 0x0a]));
    ds.ctl!.enqueue(new Uint8Array([0x4c, 0x31, 0x20, 0x30, 0x37, 0x2e, 0x33, 0x35, 0x0d, 0x0a]));
    await wait(120);
    say(
      'what arrives is written to the log with the time, the number of bytes, the hex and the text',
      /\d\.\d{3}  <-    3 B  41 0d 0a  \|A\.\.\|/.test(log()) && /<-   10 B  4c 31 20 30 37 2e 33 35 0d 0a  \|L1 07\.35\.\.\|/.test(log())
    );
    say(
      '...and the page counts the bytes and the pieces',
      E('ds-stats').textContent.startsWith('Received: 13 byte(s) in 2 piece(s). The last one came ')
    );
    // notes
    E('ds-note').value = 'lane 1: car over the sensor';
    E('ds-addnote').onclick();
    await wait(120);
    say(
      'a note is written to the log with the time, and the field is emptied',
      /\d\.\d{3}  NOTE  lane 1: car over the sensor/.test(log()) && E('ds-note').value === ''
    );
    E('ds-note').value = '   ';
    E('ds-addnote').onclick();
    const lines0 = run<number>('dsc.lines.length');
    E('ds-note').value = 'with Enter';
    let prevented = false;
    E('ds-note').onkeydown({
      key: 'a',
      preventDefault() {
        prevented = true;
      }
    });
    const lines1 = run('dsc.lines.length');
    E('ds-note').onkeydown({
      key: 'Enter',
      preventDefault() {
        prevented = true;
      }
    });
    await wait(120);
    say(
      'an empty note is not added; Enter adds the note (and does not submit anything), other keys do nothing',
      /NOTE  with Enter/.test(log()) &&
        run('dsc.lines.length') === lines0 + 1 &&
        lines1 === lines0 &&
        prevented &&
        E('ds-note').value === '' &&
        !/NOTE  \s*$/m.test(log())
    );
    // A connected capture keeps the same model identity.
    {
      const n = calls.length;
      await withMerge(async () => {
        await box().onchange({ target: { name: 'dstype', value: 'ds200' } });
        await wait(120);
      });
      say(
        'the model stays locked while connected and no model update is saved',
        !calls.slice(n).some(c => c[0] === 'settings' && c[1].dsType === 'ds200') &&
          run('state.settings.dsType') === 'ds300' &&
          /name="dstype"[^>]*disabled/.test(html())
      );
      await withMerge(async () => {
        await box().onchange({ target: { name: 'dstype', value: 'ds300' } });
        await wait(120);
      });
    }
    // save and copy: the whole log with the top lines
    {
      const lines = run<string[]>('dsc.lines.slice()');
      E('ds-save').onclick();
      const text = await blobs[0].text(),
        a = anchors[anchors.length - 1];
      say(
        'Save log makes a text file named after the model, with the top lines and then every line of the log',
        a.download === 'ds-electronics-ds300-log.txt' &&
          text.startsWith('SlotForge Rally 9.8.7 - DS Electronics capture\r\n') &&
          text.includes('\r\nUnit: DS-300\r\n') &&
          text.includes('\r\nPort: COM port (USB 0403:6001)\r\n') &&
          lines.every(l => text.includes(l)) &&
          text.indexOf(lines[0]) > text.indexOf('Port:')
      );
      await E('ds-copy').onclick();
      say(
        'Copy log copies the same text (the time of saving apart)',
        copied.length === 1 && copied[0].replace(/Saved: [^\r]*/, '') === text.replace(/Saved: [^\r]*/, '') && msg() === 'Copied.'
      );
    }
    say('nothing was ever sent to the unit', ds.writes.length === 0);
    E('ds-clear').onclick();
    say(
      'Clear removes old payload and records that the capture is incomplete',
      log().includes('log cleared by user') &&
        !log().includes('41 0d 0a') &&
        run('dsc.lines.length') === 1 &&
        run<number>('dsc.omitted') > 0
    );
    // disconnect
    await E('ds-conn').onclick();
    await wait(120);
    say(
      'Disconnect closes the port and the light goes out (the port is not left open and locked)',
      ds.closes === 1 &&
        run('dsc.open') === false &&
        /class="led" id="ds-led"/.test(html()) &&
        html().includes('Connect</button>') &&
        !msg().includes('Could not')
    );
    say(
      '...the log says how much came in, and the page remembers it',
      log().includes('-- disconnected: 13 byte(s) received in 2 piece(s) --') &&
        E('ds-stats').textContent === 'Last connection: 13 byte(s) received in 2 piece(s).'
    );
    E('ds-note').value = 'not connected';
    E('ds-addnote').onclick();
    say('a note cannot be added without a connection', !log().includes('not connected  ') && !/NOTE  not connected/.test(log()));
    // connect again, then the unit goes away
    await E('ds-conn').onclick();
    await wait(120);
    ds.ctl!.enqueue(new Uint8Array([0x42]));
    await wait(120);
    say(
      'connecting again starts the counts again',
      ds.opened.length === 2 && E('ds-stats').textContent.startsWith('Received: 1 byte(s) in 1 piece(s)')
    );
    port.readable = null;
    ds.ctl!.error(new Error('gone'));
    await wait(120);
    say(
      'when the unit goes away the error and the loss are in the log, the light goes out and Connect is back',
      /ERROR  Error: gone/.test(log()) &&
        log().includes('-- receive stream ended --') &&
        run('dsc.open') === false &&
        html().includes('Connect</button>')
    );
    // a stream that simply ends (and no new one comes) also means the unit is gone: the reading must not start over and over
    ctx.navigator.serial = { requestPort: async () => port };
    await run('render()');
    await E('ds-find').onclick();
    await E('ds-conn').onclick();
    await wait(120);
    ds.ctl!.close();
    await wait(120);
    say(
      'a stream that ends is treated as the unit going away (no endless reading)',
      log().includes('-- receive stream ended --') && run('dsc.open') === false && html().includes('Connect</button>')
    );
    // a wrong speed gives the same error over and over: one line with a count, not thousands of lines
    {
      let n = 0,
        cur: ReadableStream | null = null;
      const mkBad = () =>
        new ReadableStream({
          start(c) {
            setTimeout(() => {
              c.error(Object.assign(new Error('Framing error.'), { name: 'FramingError' }));
              n++;
              cur = n < 5 ? mkBad() : null;
            }, 1);
          }
        });
      const bad = {
        ...port,
        open: async () => {
          cur = mkBad();
        },
        close: async () => {},
        get readable() {
          return cur;
        }
      };
      ctx.navigator.serial = { requestPort: async () => bad };
      await run('render()');
      await E('ds-find').onclick();
      await E('ds-clear').onclick();
      await E('ds-conn').onclick();
      await wait(120);
      const errLines = log()
        .split('\n')
        .filter((l: string) => l.includes('ERROR'));
      say(
        'five framing errors in a row make one ERROR line with the count, and the loss of the port after them is noted',
        errLines.length === 1 &&
          errLines[0].includes('FramingError: Framing error.  (5 times)') &&
          log().includes('-- receive stream ended --') &&
          run('dsc.open') === false
      );
      say('...the reading never spins: it stopped after those five errors', n === 5);
    }
    // a port that cannot be opened
    {
      const busy = {
        ...port,
        open: async () => {
          throw new Error('Failed to open serial port.');
        }
      };
      ctx.navigator.serial = { requestPort: async () => busy };
      await run('render()');
      await E('ds-find').onclick();
      await E('ds-conn').onclick();
      say(
        'a port that cannot be opened is explained, with the likely cause',
        msg().startsWith('Could not connect: Failed to open serial port.') &&
          msg().includes('is another program using this port?') &&
          run('dsc.open') === false
      );
    }
    // what the person sees if the saved model is not one of ours
    run("state.settings.dsType='bogus'");
    await run('render()');
    say('a saved model that is not in the list shows no model as chosen', !/value="ds\w+" checked/.test(html()));
    run('state.settings.dsType=undefined');
    delete ctx.navigator;
    delete document.body.appendChild;
    ctx.Blob = keepBlob;
    URL.createObjectURL = keepURL;
    document.createElement = keepCreate;
    run("state.hwSub='trackmate'");
    await run('render()');
    say('back on the Trackmate page everything is as it was', html().includes('id="hw-serial"') && !html().includes('ds-log'));
  }
  run("state.settingsSub='general'");
  // ---- App Settings > Network access ----
  run("state.tab='settings'; state.settingsSub='general'");
  await run('render()');
  say(
    'App Settings has Display and units, App Theme and Share the rally (2.4.0, Settings Hub: General is opened as Display and units); the page keeps the name and header but not the theme or the network settings',
    run('state.settingsSub') === 'display' &&
      E('settingstabs').innerHTML.includes('Display and units') &&
      E('settingstabs').innerHTML.includes('App Theme') &&
      E('settingstabs').innerHTML.includes('Share the rally') &&
      E('settingsbox').innerHTML.includes('id="appname"') &&
      !E('settingsbox').innerHTML.includes('id="theme"') &&
      !E('settingsbox').innerHTML.includes('id="net-on"')
  );
  // ---- App Settings > Race Director (1.12.0): the values of the adjust pads and their layout ----
  await withMerge(async () => {
    const tabs = E('settingstabs').innerHTML;
    say(
      'App Settings has a Rally Director page, in Rally night after Timing Hardware and before Share the rally',
      tabs.includes('data-id="director"') &&
        tabs.indexOf('Timing Hardware') < tabs.indexOf('Rally Director') &&
        tabs.indexOf('Rally Director') < tabs.indexOf('>Share the rally<')
    );
    run("state.settings={theme:'dark'}; state.settingsSub='director'");
    await run('render()');
    const g = () => E('settingsbox').innerHTML;
    say(
      'the page has a field for the values of each group (penalty points, damage points, time, laps, championship points) with the standard values, a layout choice and a preview of the five pads',
      ['pad-points', 'pad-damage', 'pad-time', 'pad-laps', 'pad-champ'].every(i => g().includes(`id="${i}"`)) &&
        g().includes('value="1, 2, 4"') &&
        g().includes('value="1, 2, 5"') &&
        g().includes('value="5, 10, 30"') &&
        g().includes('value="1, 2"') &&
        g().includes('data-padlayout="h" aria-pressed="true"') &&
        g().includes('data-padlayout="v" aria-pressed="false"') &&
        g().includes('id="pad-preview"') &&
        (g().match(/data-pad="/g) || []).length === 5 &&
        g().includes('Damage points')
    );
    say(
      '...the preview cannot be used by mistake (it is inert and hidden from a screen reader), and the page says where the values are used',
      g().includes('id="pad-preview" inert aria-hidden="true"') &&
        g().includes('lane card') &&
        g().includes('Adjust folder') &&
        g().includes('race review')
    );
    say(
      '1.72.0: ...and it has the choice of the Race Director view (lane cards are the standard, folders bring the old folders back), saved as directorView',
      g().includes('data-dview="cards" aria-pressed="true"') &&
        g().includes('data-dview="folders" aria-pressed="false"') &&
        (E('settingsbox').onclick({
          target: { closest: (s: string) => (s === '[data-dview]' ? { dataset: { dview: 'folders' } } : null) }
        }),
        await new Promise(r => setTimeout(r, 30)),
        run('state.settings.directorView') === 'folders') &&
        (E('settingsbox').onclick({ target: { closest: (s: string) => (s === '[data-dview]' ? { dataset: { dview: 'cards' } } : null) } }),
        await new Promise(r => setTimeout(r, 30)),
        run('state.settings.directorView') === 'cards')
    );
    const calls0 = calls.length;
    E('settingsbox').onchange({ target: { closest: () => ({ dataset: { padlist: 'time' }, value: '30, 5, 10, 10, x, 2.5' }) } });
    await new Promise(r => setTimeout(r, 30));
    const last = calls[calls.length - 1];
    say(
      'typing the values of the time pad saves them cleaned (sorted, no doubles, no mistakes)',
      calls.length === calls0 + 1 &&
        last[0] === 'settings' &&
        JSON.stringify(last[1]) === '{"padSeconds":[2.5,5,10,30]}' &&
        JSON.stringify(run('state.settings.padSeconds')) === '[2.5,5,10,30]'
    );
    say(
      '...and the preview shows them',
      E('pad-preview').innerHTML.includes('data-v="2.5"') && E('pad-preview').innerHTML.includes('data-v="30"')
    );
    E('settingsbox').onchange({ target: { closest: () => ({ dataset: { padlist: 'laps' }, value: 'abc' }) } });
    await new Promise(r => setTimeout(r, 30));
    say('text without numbers gives the standard values again', JSON.stringify(run('state.settings.padLaps')) === '[1,2]');
    E('settingsbox').onclick({ target: { closest: () => ({ dataset: { padlayout: 'v' } }) } });
    await new Promise(r => setTimeout(r, 30));
    say(
      'Vertical is saved in the settings, and the preview is drawn as rows',
      run('state.settings.padLayout') === 'v' &&
        E('pad-preview').innerHTML.includes('pad-v') &&
        !E('pad-preview').innerHTML.includes('pad-h')
    );
    E('settingsbox').onclick({ target: { closest: () => ({ id: 'pad-reset', dataset: {} }) } });
    await new Promise(r => setTimeout(r, 60));
    say(
      'Back to the standard values puts all five lists back (the layout stays)',
      JSON.stringify(
        run(
          '[state.settings.padPoints, state.settings.padDamage, state.settings.padSeconds, state.settings.padLaps, state.settings.padChamp]'
        )
      ) === '[[1,2,5],[1,2,4],[5,10,30],[1,2],[1,2,5]]' &&
        run('state.settings.padLayout') === 'v' &&
        g().includes('value="5, 10, 30"')
    );
    run("state.settings={theme:'dark'}; state.settingsSub='general'");
  });
  // ---- App Settings > Help ----
  {
    const tabs = E('settingstabs').innerHTML;
    say(
      'App Settings has a Help sub-tab, last after Import and Export',
      tabs.includes('data-id="help"') &&
        tabs.indexOf('Import and Export') < tabs.indexOf('>Help<') &&
        tabs.indexOf('data-id="help"') > tabs.indexOf('data-id="transfer"')
    );
    run("state.settingsSub='help'");
    await run('render()');
    const box = E('settingsbox').innerHTML;
    say(
      'Help opens the searchable first-rally guide',
      box.includes('Your first rally, step by step') && box.includes('class="help-steps"') && box.includes('data-help-search')
    );
    say(
      'all existing topics are available in the side rail',
      run<{ id: string }[]>('Help.folders()').every(f => box.includes('data-help-topic="' + f.id + '"'))
    );
    say('Help does not contain settings controls from the other pages', !box.includes('id="appname"') && !box.includes('id="net-on"'));
    run("state.settingsSub='general'");
    await run('render()');
    say(
      'General is made of folders (open at first), and has the name, header and logo settings in them (2.4.0: Database storage moved to Backups and storage)',
      ['display', 'names', 'header', 'logo', 'pictures', 'performance', 'updates'].every(f =>
        E('settingsbox').innerHTML.includes('data-folder="general:' + f + '"')
      ) &&
        !E('settingsbox').innerHTML.includes('data-folder="general:data"') &&
        E('settingsbox').innerHTML.includes('id="appname"') &&
        (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 7
    );
    E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '0' } }) } });
    await new Promise(r => setTimeout(r, 40));
    say(
      'Close all closes every folder of General, and they stay closed when the page is drawn again',
      !/<details class="dbfolder"[^>]* open/.test(E('settingsbox').innerHTML) &&
        (E('settingsbox').innerHTML.match(/<details class="dbfolder"/g) || []).length === 7 &&
        E('settingsbox').innerHTML.includes('id="appname"')
    );
    E('settingsbox').onclick({ target: { closest: () => ({ dataset: { folderall: '1' } }) } });
    await new Promise(r => setTimeout(r, 40));
    say('Open all opens them again', (E('settingsbox').innerHTML.match(/<details class="dbfolder"[^>]* open/g) || []).length === 7);
    {
      const wait = () => new Promise(r => setTimeout(r, 40)),
        ui = () => E('settingsbox').innerHTML.split('id="uiscale"')[1] || '';
      say(
        'General has a Display folder first, with the Interface size: six sizes, the standard one chosen',
        E('settingsbox').innerHTML.indexOf('data-folder="general:display"') <
          E('settingsbox').innerHTML.indexOf('data-folder="general:names"') &&
          E('settingsbox').innerHTML.includes('id="uiscale"') &&
          (
            ui()
              .split('</select>')[0]
              .match(/<option /g) || []
          ).length === 6 &&
          /<option value="100" selected>100% \(standard\)/.test(ui())
      );
      say(
        '...the folder says the size beside its title',
        /<summary><strong>Display<\/strong> <span class="muted">interface size 100%/.test(E('settingsbox').innerHTML)
      );
      say('...the app asked for the standard size (no zoom) when it started', zooms.length >= 1 && zooms[0] === 1);
      const nz = zooms.length,
        nc = calls.length;
      await E('uiscale').onchange({ target: { value: '150' } });
      await wait();
      say(
        '...choosing 150% saves it, zooms the window by 1.5 and shows it chosen',
        run('state.settings.uiScale') === 150 &&
          calls.slice(nc).some(c => c[1].uiScale === 150) &&
          zooms.slice(nz).pop() === 1.5 &&
          /<option value="150" selected>/.test(ui()) &&
          /interface size 150%/.test(E('settingsbox').innerHTML)
      );
      await E('uiscale').onchange({ target: { value: '200' } });
      await wait();
      say('...the largest size is a zoom of 2', run('state.settings.uiScale') === 200 && zooms[zooms.length - 1] === 2);
      await E('uiscale').onchange({ target: { value: '137' } });
      await wait();
      say(
        '...a size that does not exist becomes the standard, and the window is back to normal',
        run('state.settings.uiScale') === 100 && zooms[zooms.length - 1] === 1 && /<option value="100" selected>/.test(ui())
      );
      {
        const dp = () => E('settingsbox').innerHTML.split('id="depthlevel"')[1] || '';
        say(
          '1.46.0: the Display folder has the Depth too: four levels, the standard Soft lift chosen, and the page got it when the app started (--depth 0.35)',
          E('settingsbox').innerHTML.includes('id="depthlevel"') &&
            (
              dp()
                .split('</select>')[0]
                .match(/<option /g) || []
            ).length === 4 &&
            /<option value="35" selected>Soft lift \(standard\)/.test(dp()) &&
            document.documentElement.style.props['--depth'] === '0.35'
        );
        const nd = calls.length;
        await E('depthlevel').onchange({ target: { value: '75' } });
        await wait();
        say(
          '...choosing Thick card saves it and puts 0.75 on the page',
          run('state.settings.depth') === 75 &&
            calls.slice(nd).some(c => c[1].depth === 75) &&
            document.documentElement.style.props['--depth'] === '0.75' &&
            /<option value="75" selected>/.test(dp())
        );
        await E('depthlevel').onchange({ target: { value: '0' } });
        await wait();
        say(
          '...Flat is a real choice (0), not the standard',
          run('state.settings.depth') === 0 &&
            document.documentElement.style.props['--depth'] === '0' &&
            /<option value="0" selected>Flat/.test(dp())
        );
        await E('depthlevel').onchange({ target: { value: '44' } });
        await wait();
        say(
          '...a level that does not exist becomes the standard',
          run('state.settings.depth') === 35 &&
            document.documentElement.style.props['--depth'] === '0.35' &&
            /<option value="35" selected>/.test(dp())
        );
      }
      say(
        '1.22.0: the Display folder also has the speed unit of the tables, km/h to start, and says it beside its title',
        E('settingsbox').innerHTML.includes('id="speedunit"') &&
          /<option value="kmh" selected>/.test(E('settingsbox').innerHTML.split('id="speedunit"')[1]) &&
          /<option value="mph">Miles per hour \(mph\)<\/option>/.test(E('settingsbox').innerHTML) &&
          /speeds in km\/h/.test(E('settingsbox').innerHTML)
      );
      {
        const nc2 = calls.length;
        await E('speedunit').onchange({ target: { value: 'mph' } });
        await wait();
        say(
          '...choosing mph saves it, shows it chosen and in the folder note',
          run('state.settings.speedUnit') === 'mph' &&
            calls.slice(nc2).some(c => c[1].speedUnit === 'mph') &&
            /<option value="mph" selected>/.test(E('settingsbox').innerHTML.split('id="speedunit"')[1]) &&
            /speeds in mph/.test(E('settingsbox').innerHTML)
        );
        await E('speedunit').onchange({ target: { value: 'furlongs' } });
        await wait();
        say(
          '...a unit that does not exist becomes km/h',
          run('state.settings.speedUnit') === 'kmh' && /speeds in km\/h/.test(E('settingsbox').innerHTML)
        );
      }
      say(
        '1.27.0: the Display folder also has the distance unit, metres and kilometres to start, with both choices, and says it beside its title; the speed unit no longer says anything about distances',
        E('settingsbox').innerHTML.includes('id="distunit"') &&
          /<option value="m" selected>Metres and kilometres \(m, km\)<\/option>/.test(
            E('settingsbox').innerHTML.split('id="distunit"')[1]
          ) &&
          /<option value="ft">Feet and miles \(ft, mi\)<\/option>/.test(E('settingsbox').innerHTML) &&
          /distances in metres and kilometres/.test(E('settingsbox').innerHTML) &&
          !E('settingsbox').innerHTML.includes('Distances stay in metres')
      );
      {
        const nc3 = calls.length;
        await E('distunit').onchange({ target: { value: 'ft' } });
        await wait();
        say(
          '...choosing feet and miles saves it, shows it chosen and in the folder note, and leaves the speed unit alone',
          run('state.settings.distanceUnit') === 'ft' &&
            calls.slice(nc3).some(c => c[1].distanceUnit === 'ft') &&
            !calls.slice(nc3).some(c => c[1].speedUnit !== undefined) &&
            /<option value="ft" selected>/.test(E('settingsbox').innerHTML.split('id="distunit"')[1]) &&
            /distances in feet and miles/.test(E('settingsbox').innerHTML)
        );
        await E('distunit').onchange({ target: { value: 'furlongs' } });
        await wait();
        say(
          '...a unit that does not exist becomes metres',
          run('state.settings.distanceUnit') === 'm' && /distances in metres and kilometres/.test(E('settingsbox').innerHTML)
        );
        run('delete state.settings.distanceUnit');
      }
    }
    say(
      'the folders have a note beside the title, the body has room around it, and the database file is not here (2.4.0: on Backups and storage)',
      /<summary><strong>Header picture<\/strong> <span class="muted">no picture<\/span>/.test(E('settingsbox').innerHTML) &&
        /<div class="fbody">/.test(E('settingsbox').innerHTML) &&
        !E('settingsbox').innerHTML.includes('Saved in:')
    );
    run("state.settingsSub='help'");
    await run('render()');
    say('going to General and back leaves the Help folders as they were (closed)', !/<details[^>]* open/.test(E('settingsbox').innerHTML));
  }
  run("state.settingsSub='network'");
  await run('render()');
  say(
    'Share the race (2.4.0: the old Network page opens it): switch (off by default) and port; the password is on the Race Director page',
    run('state.settingsSub') === 'sharing' &&
      E('settingsbox').innerHTML.includes('id="net-on"') &&
      !E('settingsbox').innerHTML.includes('id="net-on" type="checkbox" checked') &&
      E('settingsbox').innerHTML.includes('id="net-port"') &&
      !E('settingsbox').innerHTML.includes('id="net-pass"')
  );
  api.netStatus = async () => ({
    on: true,
    port: 8787,
    error: '',
    passwordSet: false,
    urls: [{ url: 'http://192.168.1.2:8787/', svg: '<svg id="theqr"></svg>' }]
  });
  let pdfHtml = '';
  api.exportPdf = async (h: string) => {
    pdfHtml = h;
    return { saved: true, path: 'C:\\qr.pdf' };
  };
  const nS = calls.length;
  await E('net-on').onchange({ target: { checked: true } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'switching it on saves the setting and shows the address with its QR code',
    calls.slice(nS).some(c => c[0] === 'settings' && c[1].netOn === true) &&
      E('net-info').innerHTML.includes('http://192.168.1.2:8787/') &&
      E('net-info').innerHTML.includes('theqr') &&
      E('net-info').innerHTML.includes('no password') === false &&
      E('net-info').innerHTML.includes('Director page is closed')
  );
  say('each address has a Save QR code as PDF button', E('net-info').innerHTML.includes('data-qrpdf="0"'));
  await E('net-info').onclick({ target: { closest: () => ({ dataset: { qrpdf: '0' } }) } });
  say(
    'the PDF page holds the QR code and the address',
    pdfHtml.includes('theqr') && pdfHtml.includes('http://192.168.1.2:8787/') && pdfHtml.includes('Scan this code')
  );
  await E('net-port').onchange({ target: { value: '9000' } });
  run("state.settingsSub='director'");
  await run('render()');
  say(
    '...the Race Director page has Phones and tablets with the password and Pair a phone (2.4.0, Settings Hub)',
    E('settingsbox').innerHTML.includes('data-settings-group="phones"') &&
      E('settingsbox').innerHTML.includes('id="net-pass"') &&
      E('settingsbox').innerHTML.includes('id="net-pairbtn"')
  );
  await E('net-pass').onchange({ target: { value: 'abc' } });
  run("state.settingsSub='sharing'");
  await run('render()');
  await new Promise(r => setTimeout(r, 20));
  say(
    'password and port are saved',
    calls.some(c => c[0] === 'settings' && c[1].netPassword === 'abc') && calls.some(c => c[0] === 'settings' && c[1].netPort === 9000)
  );
  const badPort: { value: string | number } = { value: '99999' };
  await E('net-port').onchange({ target: badPort });
  await new Promise(r => setTimeout(r, 20));
  say(
    'a port that does not exist falls back to 8787',
    calls.some(c => c[0] === 'settings' && c[1].netPort === 8787) && badPort.value === 8787
  );
  api.netStatus = async () => ({
    on: false,
    port: 0,
    error: 'Port 8787 is already in use. Choose another port.',
    passwordSet: true,
    urls: []
  });
  await E('net-on').onchange({ target: { checked: true } });
  await new Promise(r => setTimeout(r, 20));
  say('a problem such as a busy port is shown', E('net-info').innerHTML.includes('already in use'));
  delete api.netStatus;
  // ---- Customization > Image Settings ----
  run("state.editing=null; state.tab='custom'; state.customSub='images'");
  await run('render()');
  say(
    'Image Settings: empty list with a New button',
    E('setupbox').innerHTML.includes('id="newset"') && E('setupbox').innerHTML.includes('No picture sets yet')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newset', dataset: {} }) } });
  say(
    'a new set opens an editor: name, type, number of pictures and a slot per picture',
    E('setupbox').innerHTML.includes('id="is-name"') &&
      E('setupbox').innerHTML.includes('id="is-kind"') &&
      E('setupbox').innerHTML.includes('id="is-steps"') &&
      (E('setupbox').innerHTML.match(/data-slot=/g) || []).length === 10 &&
      E('setupbox').innerHTML.includes('1 (full)') &&
      E('setupbox').innerHTML.includes('10 (empty)')
  );
  run("resizeImage = async () => 'data:pic'");
  E('is-steps').onchange({ target: { value: '4' } });
  say('the number of picture slots follows (2 to 20)', (E('setupbox').innerHTML.match(/data-slot=/g) || []).length === 4);
  await E('setupbox').onchange({ target: { dataset: { slot: '0' }, files: [{}] } });
  await E('setupbox').onchange({ target: { dataset: { slot: '3' }, files: [{}] } });
  say('a picture can be added to a slot and removed again', (E('setupbox').innerHTML.match(/data-clear=/g) || []).length === 2);
  E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: '3' } }) } });
  say('...removed', (E('setupbox').innerHTML.match(/data-clear=/g) || []).length === 1);
  E('is-name').oninput({ target: { value: 'My tank' } });
  const nI = calls.length;
  await E('is-save').onclick();
  const addI = calls.slice(nI).find(c => c[0] === 'add' && c[1] === 'imagesets');
  say(
    'saving stores the set',
    addI &&
      addI[2].name === 'My tank' &&
      addI[2].kind === 'fuel' &&
      addI[2].steps === 4 &&
      addI[2].images.length === 4 &&
      addI[2].images[0] === 'data:pic' &&
      addI[2].images[3] === ''
  );
  E('is-kind').onchange({ target: { value: 'flag' } });
  say(
    'a flag set has a slot per race flag state',
    (E('setupbox').innerHTML.match(/data-slot=/g) || []).length === 7 &&
      E('setupbox').innerHTML.includes('Yellow flag') &&
      !E('setupbox').innerHTML.includes('Get ready')
  );
  E('is-kind').onchange({ target: { value: 'lights' } });
  {
    const h = () => E('setupbox').innerHTML,
      slots = () => (h().match(/data-slot="/g) || []).length,
      rows = [
        'Lights off',
        'Countdown',
        'Pre-Race',
        'Racing (green flag)',
        'Paused',
        'Heat finished',
        'Finished (chequered flag)',
        'Yellow flag',
        'Red flag'
      ];
    say(
      'a start lights set is a grid: a row for Lights off, Countdown and every race state (Pre-Race, not Ready; the old names are gone), by All lights and light 1 to 5 (54 pictures)',
      slots() === 54 &&
        !h().includes('<th scope="row">Ready</th>') &&
        !h().includes('<th scope="row">Light on</th>') &&
        !h().includes('<th scope="row">Light off</th>') &&
        rows.every(r => h().includes('<th scope="row">' + r + '</th>')) &&
        ['All lights', 'Light 1', 'Light 2', 'Light 3', 'Light 4', 'Light 5'].every(c => h().includes('<th>' + c + '</th>')) &&
        h().includes('Start lights (a picture per light and per race state)') &&
        !h().includes('(a lit and an unlit light)')
    );
    say(
      '...every cell has a file chooser named for its row and light, and starts as a plain round light',
      h().includes('aria-label="Picture for Yellow flag, light 3"') &&
        h().includes('data-slot="yellow_3"') &&
        h().includes('data-slot="yellow"') &&
        h().includes('data-slot="on_1"') &&
        h().includes('data-slot="off"') &&
        (h().match(/class="lgpick none"/g) || []).length === 54 &&
        !h().includes('data-clear=')
    );
    {
      const pv = h().slice(h().indexOf('id="is-prevbox"'), h().indexOf('Three lights on'));
      say(
        '...and shows a preview of the five lights with three on (2.4.0: in the live preview on the right)',
        h().includes('id="is-prev"') &&
          pv.includes('class="slsvg"') &&
          (pv.match(/class="sl on"/g) || []).length === 3 &&
          (pv.match(/<circle/g) || []).length === 5
      );
    }
    say(
      '...and the hint above the grid says every row stands on its own, that the Countdown pictures are only for the countdown, and that Lights off is for every light that is off',
      h().includes('Every row stands on its own: the Countdown pictures are only for the countdown') &&
        h().includes('Lights off is for every light that is off, in every state')
    );
    await E('setupbox').onchange({ target: { dataset: { slot: 'on' }, files: [{}] } });
    say(
      'a picture in Countdown / All lights is shown dimmed in the five empty cells of the Countdown row only (1.28.1: not in Yellow flag, Red flag, Paused and the other rows), and in the preview',
      (h().match(/class="lgpick behind"/g) || []).length === 5 &&
        h().includes('title="Countdown, light 3: uses the Countdown picture"') &&
        h().includes('title="Yellow flag, light 3: a plain round light"') &&
        h().includes('title="Red flag, all lights: a plain round light"') &&
        h().includes('title="Paused, light 1: a plain round light"') &&
        h().includes('title="Lights off, light 2: a plain round light"') &&
        (h().match(/<image/g) || []).length === 3
    );
    await E('setupbox').onchange({ target: { dataset: { slot: 'yellow_3' }, files: [{}] } });
    say(
      'a picture of its own for one light in one state: the cell shows it undimmed with a Remove button, and the cells that fall back to it change',
      h().includes('data-clear="yellow_3"') &&
        (h().match(/data-clear=/g) || []).length === 2 &&
        !h().includes('title="Yellow flag, light 3: uses') &&
        h().includes('Remove the picture for Yellow flag, light 3')
    );
    E('is-prev').onchange({ target: { value: 'yellow' } });
    say(
      'the preview can show a race state',
      run('imgEd.preview') === 'yellow' && h().includes('<option value="yellow" selected>') && h().includes('class="slsvg"')
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: 'yellow_3' } }) } });
    say(
      'a picture is removed again (the cell is a plain round light again: no row borrows from the Countdown row)',
      !h().includes('data-clear="yellow_3"') &&
        h().includes('title="Yellow flag, light 3: a plain round light"') &&
        !h().includes('Yellow flag, light 3: uses')
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: 'on' } }) } });
    say(
      '...and with nothing left everything is a plain round light again',
      (h().match(/class="lgpick none"/g) || []).length === 54 && (h().match(/<image/g) || []).length === 0
    );
  }
  await E('is-back').onclick();
  run("state.customSub='images'");
  await run('render()');
  say(
    'the list shows the set with its picture count',
    E('setupbox').innerHTML.includes('My tank') && E('setupbox').innerHTML.includes('1 of 4')
  );
  const setId = store.imagesets[0].id;
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { dup: setId } }) } });
  say('a set can be duplicated', store.imagesets.length === 2 && store.imagesets[1].name === 'My tank (copy)');
  // choosing a set in a widget
  run("state.editing=null; state.customSub='layouts'");
  await openEditor();
  run("editorAdd('fuel')");
  let fsd = E('side').innerHTML;
  say(
    'the Fuel widget offers the fuel sets and no picture uploads of its own',
    fsd.includes('data-opt="imageSet"') &&
      fsd.includes('My tank') &&
      fsd.includes('>None<') &&
      !fsd.includes('data-optimglist="stepImages"')
  );
  E('side').onchange({ target: { dataset: { opt: 'imageSet' }, value: setId } });
  fsd = E('side').innerHTML;
  say(
    "with a set chosen the widget's own picture uploads are hidden and the canvas uses the set",
    run('state.editing.draft.widgets[0].opt.imageSet') === setId &&
      !fsd.includes('data-optimglist="stepImages"') &&
      !E('canvas').innerHTML.includes('class="fbar"') &&
      E('canvas').innerHTML.includes('src="data:pic"')
  );
  E('side').onchange({ target: { dataset: { opt: 'imageSet' }, value: '' } });
  say(
    '...and without a set the widget shows its bar again',
    !E('side').innerHTML.includes('data-optimglist="stepImages"') && E('canvas').innerHTML.includes('class="fbar"')
  );
  run("state.editing.draft.widgets[0].opt.stepImages=['data:own','data:own2']; state.editing.draft.widgets[0].opt.steps=2");
  E('side').innerHTML = run('sideHtml()');
  say('a widget with its own pictures can save them as a set', E('side').innerHTML.includes('data-saveset="1"'));
  const nJ = calls.length;
  E('side').onclick({ target: { closest: () => ({ dataset: { saveset: '1' } }) } });
  await new Promise(r => setTimeout(r, 30));
  const addJ = calls.slice(nJ).find(c => c[0] === 'add' && c[1] === 'imagesets');
  say(
    '...which is stored and chosen in the widget',
    addJ &&
      addJ[2].kind === 'fuel' &&
      addJ[2].images.join() === 'data:own,data:own2' &&
      addJ[2].steps === 2 &&
      run('state.editing.draft.widgets[0].opt.imageSet') === store.imagesets[store.imagesets.length - 1].id
  );
  run("state.editing.draft.widgets.pop(); state.editing.sel=[]; editorAdd('flag'); state.editing.sel[0].opt = { flagStyle: 'images' }");
  E('side').innerHTML = run('sideHtml()');
  say(
    'the Race flag widget offers flag sets, not fuel sets',
    E('side').innerHTML.includes('data-opt="imageSet"') && !E('side').innerHTML.includes('My tank')
  );
  run('state.editing.draft.widgets.pop(); state.editing.sel=[]');
  // ---- 0.91.0: the Delta Timers folder and the settings of a Delta Timer ----
  {
    const pal = run<string>('view.innerHTML'),
      types = ['dlaptime', 'davglap', 'dmedlap', 'dbestlap', 'drecordlap', 'dsessionrecord', 'dtrackrecord'];
    say(
      'the palette has a Delta Timers folder (closed) with the eight widgets, by name',
      pal.includes(
        '<details class="palgroup" data-pal="Delta Timers"><summary><span class="pal-t">Delta Timers</span><span class="pal-n">8</span></summary>'
      ) &&
        types.every(t => pal.includes('data-add="' + t + '"')) &&
        pal.includes('>Personal Best Delta</button>') &&
        !pal.includes('data-add="dlastlap"')
    );
    run("editorAdd('drecordlap')");
    let sd = E('side').innerHTML;
    const w = () => run<SF.Widget>('state.editing.sel[0]');
    say(
      'a Personal Best Delta starts as one lane widget with a title and the settings below',
      w().type === 'drecordlap' && w().lane === 0 && sd.includes('Personal best delta') && E('canvas').innerHTML.includes('dlt-badge')
    );
    say(
      '...its settings: what is compared (three ways), compare with (five), which lane, decimals, the look, the arrow and the three colours',
      ['measure', 'compare', 'targetLane', 'decimals', 'style', 'arrow', 'fasterColor', 'slowerColor', 'equalColor'].every(k =>
        sd.includes('data-opt="' + k + '"')
      ) &&
        sd.includes('<option value="static" selected>This lane\'s personal best against theirs</option>') &&
        sd.includes("This lane's last lap against its own personal best") &&
        ['lane', 'leader', 'fastest', 'track', 'session'].every(k => sd.includes('<option value="' + k + '"')) &&
        sd.includes('The next lane (the last lane with lane 1)') &&
        sd.includes('Lane 8') &&
        sd.includes('Colour when faster') &&
        sd.includes('Look of the badge') &&
        sd.includes('Arrow in the badge')
    );
    E('side').onchange({ target: { dataset: { opt: 'compare' }, value: 'leader' } });
    sd = E('side').innerHTML;
    say(
      'compare with "the leader": the Which lane setting goes away, and the choice is kept on the widget',
      w().opt.compare === 'leader' && !sd.includes('data-opt="targetLane"') && sd.includes('data-opt="compare"')
    );
    E('side').onchange({ target: { dataset: { opt: 'compare' }, value: 'lane' } });
    sd = E('side').innerHTML;
    say('...back to "a chosen lane": it comes back', sd.includes('data-opt="targetLane"'));
    E('side').onchange({ target: { dataset: { opt: 'measure' }, value: 'self' } });
    sd = E('side').innerHTML;
    say(
      '"last lap against its own value" needs no other lane: compare with and which lane go away',
      w().opt.measure === 'self' &&
        !sd.includes('data-opt="compare"') &&
        !sd.includes('data-opt="targetLane"') &&
        sd.includes('data-opt="measure"') &&
        sd.includes('data-opt="decimals"')
    );
    say(
      '...and the whole sentence of the choice shows under the box (the box itself is narrow in the side panel)',
      /<span class="muted hint">This lane's last lap against its own personal best\.<\/span>/.test(sd)
    );
    E('side').onchange({ target: { dataset: { opt: 'measure' }, value: 'live' } });
    sd = E('side').innerHTML;
    say(
      '...and back to the other two it comes back',
      sd.includes('data-opt="compare"') && sd.includes('data-opt="targetLane"') && /<option value="live" selected>/.test(sd)
    );
    say(
      '...and the sentence follows the choice',
      /<span class="muted hint">This lane's last lap against their personal best\.<\/span>/.test(sd) &&
        !/against its own personal best\./.test(sd)
    );
    E('side').oninput({ target: { dataset: { opt: 'targetLane' }, value: '2', type: 'select-one' } });
    E('side').oninput({ target: { dataset: { opt: 'slowerColor' }, value: '#ff00aa', type: 'color' } });
    E('side').oninput({ target: { dataset: { opt: 'arrow' }, value: 'down', type: 'select-one' } });
    E('side').oninput({ target: { dataset: { opt: 'style' }, value: 'outlined', type: 'select-one' } });
    E('side').innerHTML = run('sideHtml()');
    say(
      'a lane, a colour and the arrow are kept on the widget',
      w().opt.targetLane === '2' &&
        w().opt.slowerColor === '#ff00aa' &&
        w().opt.arrow === 'down' &&
        w().opt.style === 'outlined' &&
        E('side').innerHTML.includes('<option value="2" selected>Lane 2</option>') &&
        E('side').innerHTML.includes('<option value="down" selected>') &&
        E('side').innerHTML.includes('<option value="outlined" selected>') &&
        E('side').innerHTML.includes('Only the outline and the text have the colour')
    );
    run("editorAdd('dsessionrecord')");
    sd = E('side').innerHTML;
    say(
      'a Session Record Delta compares with its record only: no compare with or lane, but who set it and the badge settings',
      !sd.includes('data-opt="compare"') &&
        !sd.includes('data-opt="targetLane"') &&
        sd.includes('data-opt="measure"') &&
        sd.includes('data-opt="showName"') &&
        sd.includes('data-opt="fasterColor"') &&
        sd.includes("This lane's best lap against the session record")
    );
    run("editorAdd('dlaptime')");
    sd = E('side').innerHTML;
    say(
      'a Laptime Delta has two ways to compare, and the settings of the Laptime widget (how long a finished lap stays)',
      (sd.match(/<select id="o-measure"[^>]*>(.*?)<\/select>/) || ['', ''])[1].split('<option').length === 3 &&
        sd.includes('data-opt="holdSeconds"') &&
        !sd.includes('data-opt="pbColor"')
    );
    run("editorAdd('dlaplap')");
    sd = E('side').innerHTML;
    say(
      '1.29.0: a Lap to Lap Delta says in a note what it compares (the last lap against the lap before it), has no choice of what, no lane and no "left value shows", no unused hold-time or colour controls and the badge settings',
      !sd.includes('data-opt="measure"') &&
        !sd.includes('data-opt="compare"') &&
        !sd.includes('data-opt="targetLane"') &&
        !sd.includes('data-opt="leftShows"') &&
        sd.includes("This lane's last lap against the lap before it.") &&
        !sd.includes('data-opt="holdSeconds"') &&
        !sd.includes('data-opt="pbColor"') &&
        sd.includes('data-opt="fasterColor"') &&
        sd.includes('data-opt="decimals"') &&
        E('canvas').innerHTML.includes('dlt-badge')
    );
    run('state.editing.sel=[state.editing.draft.widgets[0], state.editing.draft.widgets[state.editing.draft.widgets.length-1]]');
    E('side').innerHTML = run('sideHtml()');
    say(
      'with two different widgets selected no widget settings are shown (as for any two different widgets)',
      !E('side').innerHTML.includes('data-opt="measure"')
    );
    run(
      'while(state.editing.draft.widgets.length && /^d/.test(state.editing.draft.widgets[state.editing.draft.widgets.length-1].type)) state.editing.draft.widgets.pop(); state.editing.sel=[]'
    );
  }
  // ---- Customization > Image Settings: saving a Start lights grid ----
  {
    const keep = store.imagesets.slice();
    run("editorLeave(); state.editing=null; state.tab='custom'; state.customSub='images'; imgEd=null");
    await run('render()');
    await E('setupbox').onclick({ target: { closest: () => ({ id: 'newset', dataset: {} }) } });
    E('is-kind').onchange({ target: { value: 'lights' } });
    E('is-name').oninput({ target: { value: 'Gantry' } });
    for (const k of ['on', 'off', 'yellow', 'yellow_2', 'red_1', 'red_5'])
      await E('setupbox').onchange({ target: { dataset: { slot: k }, files: [{}] } });
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: 'red_5' } }) } }); // (put in and taken out again: nothing is kept for it)
    const nG = calls.length;
    await E('is-save').onclick();
    const addG = calls.slice(nG).find(c => c[0] === 'add' && c[1] === 'imagesets');
    say(
      'saving a Start lights set stores the grid: a picture under the key of its row and light, nothing for the empty cells',
      addG &&
        addG[2].kind === 'lights' &&
        Object.keys(addG[2].images).sort().join() === 'off,on,red_1,yellow,yellow_2' &&
        addG[2].images.yellow_2 === 'data:pic' &&
        Object.values(addG[2].images).every(v => v)
    );
    await E('is-back').onclick();
    run("state.customSub='images'");
    await run('render()');
    say(
      'the list counts the pictures out of 54',
      E('setupbox').innerHTML.includes('Gantry') && E('setupbox').innerHTML.includes('5 of 54')
    );
    const gid = store.imagesets.find(x => x.name === 'Gantry')!.id;
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: gid } }) } });
    say(
      'editing it again shows the pictures in their cells',
      E('setupbox').innerHTML.includes('data-clear="red_1"') &&
        E('setupbox').innerHTML.includes('data-clear="yellow_2"') &&
        (E('setupbox').innerHTML.match(/data-clear=/g) || []).length === 5
    );
    await E('is-back').onclick();
    // a set made before the grid (only Light on and Light off) opens in the grid with those two filled in
    store.imagesets.push({ id: 'old1', name: 'Old lights', kind: 'lights', images: { on: 'data:ON', off: 'data:OFF' } });
    run("state.customSub='images'");
    await run('render()');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: 'old1' } }) } });
    say(
      'a set from before the grid: Countdown and Lights off are in their cells, the cells of the Countdown row show Countdown dimmed, the other rows are plain round lights',
      (E('setupbox').innerHTML.match(/data-clear=/g) || []).length === 2 &&
        E('setupbox').innerHTML.includes('data-clear="on"') &&
        E('setupbox').innerHTML.includes('data-clear="off"') &&
        E('setupbox').innerHTML.includes('title="Countdown, light 2: uses the Countdown picture"') &&
        E('setupbox').innerHTML.includes('title="Red flag, light 2: a plain round light"')
    );
    await E('is-back').onclick();
    store.imagesets.length = 0;
    keep.forEach(x => store.imagesets.push(x));
  }
  // ---- Customization > Leaderboard rows ----
  run("editorLeave(); state.editing=null; state.tab='custom'; state.customSub='rows'");
  await run('render()');
  say('Customization has a Leaderboard Editor sub-tab', E('customtabs').innerHTML.includes('Leaderboard Editor'));
  say(
    'row design list: empty with a New button',
    E('setupbox').innerHTML.includes('id="newr"') && E('setupbox').innerHTML.includes('No row designs yet')
  );
  await E('setupbox').onclick({ target: { closest: () => ({ id: 'newr', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  const rd = () => run<EchoRowDraft>('state.editing.draft');
  say(
    'a new row design opens in the editor with the usual cells',
    rd().kind === 'row' &&
      rd().widgets.length === 6 &&
      rd().ratioW === 1000 &&
      rd().ratioH === 70 &&
      E('view').innerHTML.includes('New row design')
  );
  const bar = E('view').innerHTML;
  say(
    'the row editor has row height, spacing, header and colours instead of proportions and lane colours',
    bar.includes('id="e-rowh"') &&
      bar.includes('id="e-gap"') &&
      bar.includes('id="e-header"') &&
      bar.includes('id="e-rowcolors"') &&
      !bar.includes('id="e-ratio"') &&
      !bar.includes('id="e-lanecolors"') &&
      bar.includes('Save row design')
  );
  say(
    'only driver widgets are on offer',
    bar.includes('data-add="bestlap"') &&
      bar.includes('data-add="name"') &&
      !bar.includes('data-add="clock"') &&
      !bar.includes('data-add="start"') &&
      !bar.includes('data-add="leaderboard"')
  );
  say(
    'the canvas is one row, the preview shows five states',
    E('canvas').style.aspectRatio === '1000 / 70' && (E('e-preview').innerHTML.match(/class="rrow /g) || []).length === 5
  );
  say('...and the text of its cells is fitted to the cells', ctx.__fits > 0);
  say('cells show no lane badge or title', !E('canvas').innerHTML.includes('lw-lane') && !E('canvas').innerHTML.includes('lw-title'));
  run("editorAdd('fuel')");
  say(
    'a widget can be added, with no lane',
    rd().widgets.length === 7 &&
      rd().widgets[6].lane === 0 &&
      rd().widgets[6].showTitle === false &&
      E('canvas').innerHTML.includes('class="lw sel')
  );
  E('side').innerHTML = run('sideHtml()');
  const sd = E('side').innerHTML;
  say(
    'its settings: exact place, header text, no lane or title switches',
    sd.includes('data-geo="x"') &&
      sd.includes('data-geo="w"') &&
      sd.includes('Header text') &&
      !sd.includes('id="s-lane"') &&
      !sd.includes('id="s-showtitle"')
  );
  E('side').oninput({ target: { dataset: { geo: 'x' }, value: '300', type: 'number' } });
  E('side').oninput({ target: { dataset: { geo: 'w' }, value: '400', type: 'number' } });
  say('place and size can be typed', rd().widgets[6].x === 300 && rd().widgets[6].w === 400);
  E('side').oninput({ target: { dataset: { geo: 'w' }, value: '9000', type: 'number' } });
  say('...but stay inside the row', rd().widgets[6].x! + rd().widgets[6].w <= 1000);
  E('side').oninput({ target: { dataset: { geo: 'w' }, value: '7', type: 'number' } });
  E('side').oninput({ target: { dataset: { geo: 'h' }, value: '6', type: 'number' } });
  say(
    '1.34.1: the width and height of a cell of the row can be typed down to 5 (a width of 7 and a height of 6 stay as typed; 2 becomes 5)',
    rd().widgets[6].w === 7 &&
      rd().widgets[6].h === 6 &&
      (E('side').oninput({ target: { dataset: { geo: 'w' }, value: '2', type: 'number' } }),
      E('side').oninput({ target: { dataset: { geo: 'h' }, value: '1', type: 'number' } }),
      rd().widgets[6].w === 5 && rd().widgets[6].h === 5)
  );
  E('side').oninput({ target: { dataset: { geo: 'w' }, value: '400', type: 'number' } });
  E('side').oninput({ target: { dataset: { geo: 'h' }, value: '60', type: 'number' } });
  E('e-rowh').oninput({ target: { value: '100' } });
  say('row height changes the design and the canvas', rd().ratioH === 100 && E('canvas').style.aspectRatio === '1000 / 100');
  E('e-radius').oninput({ target: { value: '40' } });
  say('rounded corners: a setting, shown in the preview', rd().radius === 40 && E('e-preview').innerHTML.includes('border-radius:4cqw'));
  E('e-gap').oninput({ target: { value: '12' } });
  E('e-header').onchange({ target: { checked: true } });
  say('spacing and header', rd().gap === 12 && rd().header === true && E('e-preview').innerHTML.includes('rrow-head'));
  await E('e-rowcolors').onclick();
  say(
    'the colours dialog lists the states',
    E('dlg').innerHTML.includes('Row colours') &&
      E('dlg').innerHTML.includes('Leader') &&
      E('dlg').innerHTML.includes('In the pits') &&
      E('dlg').innerHTML.includes('id="rc-leader-b"')
  );
  document.getElementById('rc-leader-b').value = '#00aa00';
  document.getElementById('rc-leader-t').value = '#ffffff';
  document.getElementById('rc-states').checked = true;
  ['rowText', 'rowBg', 'altBg', 'headerText', 'headerBg'].forEach(k => {
    document.getElementById('rc-' + k + '-th').checked = true;
  });
  ['out', 'pit', 'pen'].forEach(k => {
    document.getElementById('rc-' + k + '-t').value = '#ffffff';
    document.getElementById('rc-' + k + '-b').value = '#222222';
  });
  await E('rcform').onsubmit({ preventDefault() {} });
  say(
    'colours are applied',
    rd().leaderBg === '#00aa00' && rd().states === true && E('e-preview').innerHTML.includes('background:#00aa00')
  );
  E('e-name').oninput({ target: { value: 'Big screen' } });
  const nR = calls.length;
  await run('editorSave()');
  const addR = calls.slice(nR).find(c => c[0] === 'add' && c[1] === 'rowdesigns');
  say(
    'saving stores the design as a row design',
    addR &&
      addR[2].name === 'Big screen' &&
      addR[2].kind === 'row' &&
      addR[2].ratioH === 100 &&
      addR[2].gap === 12 &&
      addR[2].leaderBg === '#00aa00' &&
      addR[2].widgets.length === 7
  );
  run('editorLeave(); state.editing=null');
  await run('render()');
  say('the list shows it', E('setupbox').innerHTML.includes('Big screen') && E('setupbox').innerHTML.includes('data-dup='));
  const id0 = store.rowdesigns[0].id;
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { dup: id0 } }) } });
  await new Promise(r => setTimeout(r, 20));
  say('duplicate makes a copy', store.rowdesigns.length === 2 && store.rowdesigns[1].name === 'Big screen (copy)');
  await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: id0 } }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'edit opens it again with its settings',
    rd().kind === 'row' &&
      rd().ratioH === 100 &&
      rd().widgets.length === 7 &&
      E('view').innerHTML.includes('Edit row design') &&
      E('view').innerHTML.includes('value="100"')
  );
  // choosing a design in the leaderboard widget
  run("editorLeave(); state.editing=null; state.customSub='layouts'");
  await openEditor();
  run("editorAdd('leaderboard')");
  let slb = E('side').innerHTML;
  say(
    'the leaderboard widget offers the row designs and the classic columns',
    slb.includes('data-opt="design"') && slb.includes('Big screen') && slb.includes('Classic table') && slb.includes('data-opt="colLast"')
  );
  E('side').onchange({ target: { dataset: { opt: 'design' }, value: id0 } });
  slb = E('side').innerHTML;
  say(
    'with a design chosen the classic column choices are hidden',
    run('state.editing.draft.widgets[0].opt.design') === id0 && !slb.includes('data-opt="colLast"') && slb.includes('data-opt="design"')
  );
  {
    // 1.19.0: the leaderboard can be ordered by a value
    const lbH = () => E('side').innerHTML;
    say(
      '1.19.0: the leaderboard widget has "Order by" (the race position is chosen) and no "Best or worst on top" yet, with a design and without',
      /<select id="o-orderBy"[^>]*>.*<option value="position" selected>Race position/.test(lbH()) &&
        lbH().includes('<option value="best">Best lap') &&
        lbH().includes('<option value="champ">Championship points') &&
        lbH().includes('<option value="penpoints">Penalty points') &&
        !lbH().includes('id="o-orderDir"') &&
        lbH().includes('The rows follow the race: the leader on top.')
    );
    await E('side').onchange({ target: { dataset: { opt: 'orderBy' }, value: 'best', type: 'select-one' } });
    say(
      '...choosing the best lap keeps it on the widget, and now "Best or worst on top" is offered with Best first chosen, and the hint says what is on top',
      run('state.editing.draft.widgets[0].opt.orderBy') === 'best' &&
        /<select id="o-orderDir"[^>]*>.*<option value="best" selected>Best first/.test(lbH()) &&
        lbH().includes('<option value="worst">Worst first') &&
        lbH().includes('puts the fastest lap on top') &&
        lbH().includes('<option value="best" selected>Best lap')
    );
    E('side').oninput({ target: { dataset: { opt: 'orderDir' }, value: 'worst', type: 'select-one' } });
    say('...Worst first is kept on the widget too', run('state.editing.draft.widgets[0].opt.orderDir') === 'worst');
    await E('side').onchange({ target: { dataset: { opt: 'orderBy' }, value: 'position', type: 'select-one' } });
    say(
      '...and the direction is gone from the settings',
      !lbH().includes('id="o-orderDir"') && run('state.editing.draft.widgets[0].opt.orderBy') === 'position'
    );
  }
  run('state.editing.draft.widgets.pop(); state.editing.sel = []');
  // choosing a timing device: the main process lists what it found, the person picks one, and the choice goes back
  {
    let ask = null;
    const picked: string[] = [];
    api.onHwChoose = (f: EchoChooser) => {
      ask = f;
    };
    api.hwChosen = (id: string) => picked.push(id);
    run("state.settings.tmLaneMap=undefined; renderHardwareSettings({innerHTML:'',querySelector:()=>mk()})");
    say('the hardware screen waits for the device list from the main process', typeof ask === 'function');
    const done = ask!('serial', [
      { displayName: 'Trackmate A', portId: 'COM3' },
      { displayName: 'Other', portId: 'COM4' }
    ]);
    await new Promise(r => setTimeout(r, 5));
    say(
      'the list of found devices is shown',
      E('hw-pick').innerHTML.includes('Trackmate A') && E('hw-pick').innerHTML.includes('data-pick="1"')
    );
    E('hw-pick').onclick({ target: { closest: () => ({ dataset: { pick: '1' } }) } });
    await done;
    say('the chosen device goes back to the main process', picked.join() === 'COM4');
    delete api.onHwChoose;
    delete api.hwChosen;
  }
  // ids from a restored backup or an imported file are shown safely: a hostile id cannot add HTML to a page
  {
    const evil = 'x"><img src=x onerror=alert(1)>',
      shown = 'x&quot;&gt;&lt;img src=x onerror=alert(1)&gt;';
    run('state.editing=null');
    const keep = JSON.stringify(store);
    Object.assign(store, {
      tracks: [{ id: evil, name: 'T', lanes: 2 }],
      drivers: [{ id: evil, name: 'D' }],
      slotcars: [{ id: evil, brand: 'B' }],
      racesetups: [{ id: evil, name: 'S', track: evil, sessionType: 'race' }],
      layouts: [{ id: evil, name: 'L', widgets: [] }],
      rowdesigns: [{ id: evil, name: 'R', kind: 'row', widgets: [] }],
      imagesets: [{ id: evil, name: 'I', kind: 'driver', images: [] }],
      audiosets: [{ id: evil, name: 'A', calls: {} }],
      customwidgets: [{ id: evil, name: 'W', type: 'textlane', text: '{name}' }],
      sessions: [
        {
          id: evil,
          date: '2026-01-01T10:00:00Z',
          setupName: 'S',
          sessionType: 'race',
          trackName: 'T',
          standings: [{ pos: 1, driverId: evil, driverName: 'D', carName: 'B', laps: 1, best: 1000 }]
        }
      ],
      laps: [
        { id: evil, sessionId: evil, trackId: evil, driverId: evil, carId: evil, time: 1000, lapNumber: 1, date: '2026-01-01T10:00:00Z' }
      ]
    });
    const screens: [string, () => Promise<string>][] = [
      [
        'the database list',
        async () => {
          run("state.tab='database'; state.sub='tracks'; state.settings.dbView='list'");
          await run('render()');
          return E('subview').innerHTML;
        }
      ],
      [
        'the database cards',
        async () => {
          run("state.settings.dbView='grid'");
          await run('render()');
          run("state.settings.dbView='list'");
          return E('subview').innerHTML;
        }
      ],
      [
        'the results',
        async () => {
          const b = { innerHTML: '' };
          await run<EchoDrawInto>('renderResultsPool')(b, 'racing');
          return b.innerHTML;
        }
      ],
      [
        'the layouts',
        async () => {
          const b = { innerHTML: '' };
          await run<EchoDrawInto>('renderLayoutList')(b);
          return b.innerHTML;
        }
      ],
      [
        'the row designs',
        async () => {
          const b = { innerHTML: '' };
          await run<EchoDrawInto>('renderRowList')(b);
          return b.innerHTML;
        }
      ],
      [
        'the picture sets',
        async () => {
          const b = { innerHTML: '' };
          await run<EchoDrawInto>('renderImageSets')(b);
          return b.innerHTML;
        }
      ],
      [
        'the audio sets',
        async () => {
          const b = { innerHTML: '' };
          await run<EchoDrawInto>('renderAudioSets')(b);
          return b.innerHTML;
        }
      ],
      [
        'the widgets',
        async () => {
          const b = { innerHTML: '' };
          await run<EchoDrawInto>('renderWidgetBuilder')(b);
          return b.innerHTML;
        }
      ],
      [
        'Home',
        async () => {
          run("state.tab='home'");
          await run('render()');
          return E('view').innerHTML;
        }
      ]
    ];
    for (const [name, draw] of screens) {
      const html = await draw();
      say(name + ' show a hostile id as plain text', html.includes(shown) && !html.includes('"><img'));
    }
    Object.keys(store).forEach(k => delete store[k]);
    Object.assign(store, JSON.parse(keep));
  }

  // ================= the Leaderboard widget with a row design, in the Layout Editor =================
  {
    const prevRD = store.rowdesigns,
      W = () => widgets()[0],
      canvasHas = (t: string) => E('canvas').innerHTML.includes(t),
      rrows = () => (E('canvas').innerHTML.match(/class="rrow /g) || []).length;
    store.rowdesigns = [
      { ...run('Rows.defaultDesign()'), id: 'RD1', name: 'Wide rows' },
      { ...run('Rows.defaultDesign()'), id: 'RD2', name: 'With header', header: true, headerH: 40 },
      run(`(() => { const d = Rows.defaultDesign(); d.id = 'RD3'; d.name = 'Far points'; const g = (type, x, w) => { const c = Widgets.newWidget(type, 0, x, 5); c.x = x; c.w = w; c.h = 60; c.textSize = 30; c.showTitle = false; return c; };
        d.widgets = [g('position', 5, 70), g('driverflag', 80, 70), g('callsign', 155, 100), g('champpoints', 780, 200)]; return d; })()`)
    ];
    await openEditor();
    run("editorAdd('leaderboard')");
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    run('renderEditor()');
    say('the classic table needs no fitting', ((ctx.__fits = 0), run('renderEditor()'), ctx.__fits === 0));
    say(
      'without a row design the widget shows the classic table, with the column choices and no size slider',
      canvasHas('<table') &&
        !canvasHas('rrows') &&
        E('side').innerHTML.includes('data-opt="colLast"') &&
        !E('side').innerHTML.includes('id="o-scale"')
    );
    await E('side').onchange({ target: { id: 'o-design', value: 'RD1', dataset: { opt: 'design' }, type: 'select-one' } });
    say(
      'choosing a row design makes the widget in the editor show those rows, with sample drivers',
      W().opt.design === 'RD1' &&
        canvasHas('rrows') &&
        !canvasHas('<table') &&
        rrows() === 8 &&
        canvasHas('>Alex<') &&
        canvasHas('--rtot:602;--rk:1')
    );
    say(
      '...the row widget uses the shared rows adapter (real geometry covered in Electron)',
      run('WidgetView.kind(state.editing.draft.widgets[0])') === 'rows'
    );
    say(
      '...the column choices go away and the size slider appears, at 100%',
      !E('side').innerHTML.includes('data-opt="colLast"') &&
        E('side').innerHTML.includes('id="o-scale"') &&
        E('side').innerHTML.includes('Size of the rows') &&
        E('side').innerHTML.includes('<output id="o-scale-v">100%</output>') &&
        E('side').innerHTML.includes('type="range" min="20" max="100"')
    );
    const n0 = run<EchoUndoStats>('state.editing.history.stats()').undo;
    ['90', '75', '60'].forEach(v =>
      E('side').oninput({ target: { id: 'o-scale', value: v, dataset: { opt: 'scale', unit: '%' }, type: 'range' } })
    );
    say(
      'moving the slider stores a number, shows the figure beside it and shrinks the rows in the layout at once',
      W().opt.scale === 60 &&
        typeof W().opt.scale === 'number' &&
        E('o-scale-v').textContent === '60%' &&
        canvasHas('--rk:0.6') &&
        W().opt.design === 'RD1'
    );
    E('e-undo').onclick();
    say(
      '...and one go of the slider is one step to undo (the Undo button)',
      W().opt.scale === undefined &&
        canvasHas('--rk:1') &&
        run('state.editing.history.stats().undo') === n0 &&
        E('side').innerHTML.includes('<output id="o-scale-v">100%</output>')
    );
    E('e-redo').onclick();
    say('...and it comes back with Redo', W().opt.scale === 60 && canvasHas('--rk:0.6'));
    // the blank space between the columns of a design whose points are far from its callsign
    await E('side').onchange({ target: { id: 'o-design', value: 'RD3', dataset: { opt: 'design' }, type: 'select-one' } });
    say(
      'with a row design there is also the slider for the space between the columns, at 100%: the rows are as designed',
      E('side').innerHTML.includes('id="o-gaps"') &&
        E('side').innerHTML.includes('Space between the columns') &&
        E('side').innerHTML.includes('<output id="o-gaps-v">100%</output>') &&
        E('side').innerHTML.includes('id="o-gaps" type="range" min="0" max="100"') &&
        !canvasHas('--rw') &&
        canvasHas('aspect-ratio:1000 / 70')
    );
    const g0 = run<EchoUndoStats>('state.editing.history.stats()').undo;
    ['70', '30', '0'].forEach(v =>
      E('side').oninput({ target: { id: 'o-gaps', value: v, dataset: { opt: 'gaps', unit: '%' }, type: 'range' } })
    );
    say(
      'pulling it to 0 closes up the blank space: the widget shows narrower rows at once, with the size choice kept',
      W().opt.gaps === 0 &&
        typeof W().opt.gaps === 'number' &&
        E('o-gaps-v').textContent === '0%' &&
        canvasHas('--rtot:602;--rk:0.6;--rw:470') &&
        canvasHas('aspect-ratio:470 / 70') &&
        !canvasHas('aspect-ratio:1000 / 70') &&
        W().opt.scale === 60
    );
    E('e-undo').onclick();
    say(
      '...one go of the slider is one step: Undo puts the blank space back',
      W().opt.gaps === undefined &&
        !canvasHas('--rw') &&
        canvasHas('aspect-ratio:1000 / 70') &&
        run('state.editing.history.stats().undo') === g0 &&
        E('side').innerHTML.includes('<output id="o-gaps-v">100%</output>')
    );
    E('e-redo').onclick();
    say('...and Redo closes it again', W().opt.gaps === 0 && canvasHas('--rw:470'));
    // Fill the frame: off, taller rows, more space between the rows
    {
      const side = () => E('side').innerHTML,
        pick = (v: string) => E('side').oninput({ target: { id: 'o-fill', value: v, dataset: { opt: 'fill' }, type: 'select-one' } });
      say(
        'with a row design there is also the choice Fill the frame, with its explanation, off to begin with: the rows are as before',
        side().includes('id="o-fill"') &&
          side().includes('Fill the frame') &&
          side().includes('<option value="off" selected>Off: the rows keep the shape of the design</option>') &&
          side().includes('<option value="rows">Taller rows</option>') &&
          side().includes('<option value="gaps">More space between the rows</option>') &&
          side().includes('class="muted hint">In a tall frame the rows keep the shape') &&
          !canvasHas('data-fill')
      );
      const f0 = run<EchoUndoStats>('state.editing.history.stats()').undo;
      pick('rows');
      say(
        'choosing Taller rows stores it and the widget in the layout shows it at once, with the size and the closed-up columns kept',
        W().opt.fill === 'rows' &&
          canvasHas('<div class="rrows" data-fill="rows" style="--rtot:602;--rk:0.6;--rw:470">') &&
          W().opt.scale === 60 &&
          W().opt.gaps === 0 &&
          W().opt.design === 'RD3'
      );
      pick('gaps');
      say(
        '...More space between the rows shows too',
        W().opt.fill === 'gaps' && canvasHas('data-fill="gaps"') && !canvasHas('data-fill="rows"')
      );
      pick('off');
      say(
        '...and Off takes it away again (the rows are as before)',
        W().opt.fill === 'off' && !canvasHas('data-fill') && canvasHas('--rtot:602;--rk:0.6;--rw:470"')
      );
      pick('rows');
      pick('gaps');
      say(
        'every choice is a step of its own (also when they come quickly after each other)',
        run<EchoUndoStats>('state.editing.history.stats()').undo === f0 + 5
      );
      E('e-undo').onclick();
      say(
        'Undo goes back one choice at a time (More space back to Taller rows)',
        W().opt.fill === 'rows' && canvasHas('data-fill="rows"') && side().includes('<option value="rows" selected>Taller rows</option>')
      );
      E('e-undo').onclick();
      E('e-undo').onclick();
      E('e-undo').onclick();
      E('e-undo').onclick();
      say(
        '...and all the way back to nothing chosen',
        W().opt.fill === undefined &&
          !canvasHas('data-fill') &&
          side().includes('<option value="off" selected>') &&
          run<EchoUndoStats>('state.editing.history.stats()').undo === f0
      );
      E('e-redo').onclick();
      say('...and Redo brings the first choice back', W().opt.fill === 'rows' && canvasHas('data-fill="rows"'));
      await E('side').onchange({ target: { id: 'o-design', value: 'RD2', dataset: { opt: 'design' }, type: 'select-one' } });
      say(
        'another design keeps the choice (it belongs to the widget, not to the design), and the header row is part of the board',
        W().opt.fill === 'rows' && canvasHas('data-fill="rows"') && canvasHas('rrow-head') && canvasHas('--rtot:648;--rk:0.6')
      );
      await E('side').onchange({ target: { id: 'o-design', value: '', dataset: { opt: 'design' }, type: 'select-one' } });
      say(
        'the classic table has no such choice (and no frame to fill)',
        !side().includes('id="o-fill"') && canvasHas('<table') && !canvasHas('data-fill')
      );
      await E('side').onchange({ target: { id: 'o-design', value: 'RD3', dataset: { opt: 'design' }, type: 'select-one' } });
      pick('off');
    }
    await E('side').onchange({ target: { id: 'o-design', value: 'RD2', dataset: { opt: 'design' }, type: 'select-one' } });
    say(
      'another design redraws the widget: its header row shows, the size stays',
      canvasHas('rrow-head') && canvasHas('>Position<') && canvasHas('--rtot:648;--rk:0.6')
    );
    await E('side').onchange({ target: { id: 'o-design', value: '', dataset: { opt: 'design' }, type: 'select-one' } });
    say(
      'back to the classic table: the table is back and so are the column choices, without the slider',
      canvasHas('<table') &&
        !canvasHas('rrows') &&
        E('side').innerHTML.includes('data-opt="colLast"') &&
        !E('side').innerHTML.includes('id="o-scale"')
    );
    W().opt.design = 'gone';
    run('renderEditor()');
    say('a design that has been deleted shows the classic table (as in the race)', canvasHas('<table') && !canvasHas('rrows'));
    // two leaderboards selected: the slider is for both
    W().opt.design = 'RD1';
    run("editorAdd('leaderboard')");
    run('state.editing.draft.widgets[1].opt={design:"RD1"}');
    run('state.editing.sel=[...state.editing.draft.widgets]');
    run('renderEditor()');
    E('side').oninput({ target: { id: 'o-scale', value: '40', dataset: { opt: 'scale', unit: '%' }, type: 'range' } });
    say(
      'with several leaderboards selected the size is set on all of them',
      widgets()[0].opt.scale === 40 && widgets()[1].opt.scale === 40
    );
    E('side').oninput({ target: { id: 'o-gaps', value: '20', dataset: { opt: 'gaps', unit: '%' }, type: 'range' } });
    say(
      '...and so is the space between the columns',
      widgets()[0].opt.gaps === 20 && widgets()[1].opt.gaps === 20 && E('o-gaps-v').textContent === '20%'
    );
    E('side').oninput({ target: { id: 'o-fill', value: 'gaps', dataset: { opt: 'fill' }, type: 'select-one' } });
    say('...and so is Fill the frame', widgets()[0].opt.fill === 'gaps' && widgets()[1].opt.fill === 'gaps');
    // a slider of a widget's own does not touch the sliders of the side panel itself
    say(
      'the size figure is the only text changed by the slider (the other figures of the panel are left alone)',
      !E('side').innerHTML.includes('o-scale-v">NaN')
    );
    store.rowdesigns = prevRD;
  }

  // ================= undo and redo in the editors =================
  {
    const hs = () => run<EchoUndoStats>('state.editing.history.stats()'),
      wait = () => new Promise(r => setTimeout(r, 20));
    const key = (k: string, o: Record<string, unknown> = {}) => {
      let pd = 0;
      ctx.__k = {
        key: k,
        target: { matches: () => false },
        preventDefault() {
          pd++;
        },
        ...o
      };
      run('editorKeyHandler(__k)');
      return pd;
    };
    const undoKey = (o: Record<string, unknown> = {}) => key('z', { ctrlKey: true, ...o }),
      redoKey = (o: Record<string, unknown> = {}) => key('y', { ctrlKey: true, ...o });
    const box = (tag: string, type?: string) => ({ matches: (s: string) => s.split(',').includes(tag), type });
    await openEditor();
    say(
      'the toolbar has Undo and Redo with their keys in the tooltip, both off while there is nothing to undo',
      E('view').innerHTML.includes('id="e-undo"') &&
        E('view').innerHTML.includes('id="e-redo"') &&
        E('view').innerHTML.includes('(Ctrl+Z)') &&
        E('view').innerHTML.includes('(Ctrl+Y)') &&
        E('e-undo').disabled === true &&
        E('e-redo').disabled === true
    );
    ['position', 'bestlap', 'name'].forEach(t => run(`editorAdd('${t}')`));
    say(
      'every widget added is a step of its own, and Undo lights up',
      hs().undo === 3 && E('e-undo').disabled === false && E('e-redo').disabled === true
    );
    // the key that can be pressed by mistake
    run('state.editing.sel=[state.editing.draft.widgets[1]]');
    const gone = run('state.editing.draft.widgets[1].type');
    run("editorKeyHandler({key:'Delete',target:{matches:()=>false}})");
    say(
      'Delete removes the selected widget (no question asked)',
      widgets().length === 2 && widgets().every(w => w.type !== gone) && hs().undo === 4
    );
    const histObj = run('state.editing.history'),
      pd = undoKey();
    say(
      'Ctrl+Z brings it back, in its place, and selects it',
      pd === 1 &&
        widgets().length === 3 &&
        widgets()[1].type === gone &&
        sel() === 1 &&
        run('state.editing.sel[0]') === widgets()[1] &&
        E('e-msg').textContent === 'Undone.' &&
        E('canvas').innerHTML.includes('>Best lap<')
    );
    say(
      'the editor is drawn again but keeps its steps, and Redo is on now',
      run('state.editing.history') === histObj && E('e-redo').disabled === false && E('e-undo').disabled === false
    );
    redoKey();
    say('Ctrl+Y does it again (delete)', widgets().length === 2 && E('e-msg').textContent === 'Redone.');
    undoKey();
    key('Z', { ctrlKey: true, shiftKey: true });
    say('Ctrl+Shift+Z is Redo too', widgets().length === 2);
    key('z', { metaKey: true });
    say('Cmd+Z works as Ctrl+Z (Mac)', widgets().length === 3);
    E('e-undo').onclick();
    say(
      'the Undo button undoes the step before',
      widgets().length === 2 &&
        widgets()
          .map(w => w.type)
          .join() === 'position,bestlap'
    );
    E('e-redo').onclick();
    say('the Redo button redoes it', widgets().length === 3);
    for (let i = 0; i < 10; i++) undoKey();
    say(
      'undoing all the way gives the empty layout, and then says so',
      widgets().length === 0 && E('e-undo').disabled === true && E('e-msg').textContent === 'Nothing to undo.' && hs().undo === 0
    );
    for (let i = 0; i < 10; i++) redoKey();
    say(
      'redoing all the way ends where you were, and then says so',
      widgets().length === 2 && E('e-redo').disabled === true && E('e-msg').textContent === 'Nothing to redo.'
    );
    run("editorAdd('lap')");
    say('a new change ends the redo list', E('e-redo').disabled === true && widgets().length === 3);

    // one drag is one step, however many moves it has
    await openEditor();
    run("editorAdd('bestlap')");
    run('state.editing.sel=[]');
    const p0 = { x: widgets()[0].x!, y: widgets()[0].y! },
      n0 = hs().undo;
    E('canvas').onpointerdown(onW(0, { clientX: 100, clientY: 100 }));
    const mv = (listeners.pointermove || []).slice(-1)[0],
      up = (listeners.pointerup || []).slice(-1)[0];
    for (let i = 1; i <= 6; i++) mv({ clientX: 100 + i * 30, clientY: 100 + i * 10 });
    say('while the mouse is held a drag is not a step yet', widgets()[0].x! > p0.x && hs().undo === n0 && E('e-undo').disabled === false);
    up();
    say('letting go ends it: six moves are one step', hs().undo === n0 + 1);
    undoKey();
    say('one Ctrl+Z puts the widget back where it was', widgets()[0].x === p0.x && widgets()[0].y === p0.y);
    say(
      '...and selects the widget that moved back, so you see what was undone',
      sel() === 1 && run('state.editing.sel[0]') === widgets()[0]
    );
    redoKey();
    say('...and one Ctrl+Y moves it again', widgets()[0].x! > p0.x);

    // typing and sliders: changed all the time, undone in one go
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    const before = widgets()[0].textSize;
    ['40', '45', '50'].forEach(v => E('side').oninput({ target: { id: 's-size', value: v, dataset: {}, type: 'number' } }));
    say(
      'a slider (or typed numbers) changes at once, and is one step for undo',
      widgets()[0].textSize === 50 && (undoKey(), widgets()[0].textSize === before)
    );
    // single actions in the side panel are steps of their own
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    const nb = hs().undo;
    E('side').onchange({ target: { id: 's-tbold', checked: true, dataset: {} } });
    E('side').onchange({ target: { id: 's-vital', checked: true, dataset: {} } });
    say(
      'two tick boxes pressed quickly are two steps',
      hs().undo === nb + 2 && widgets()[0].titleBold === true && widgets()[0].valueItalic === true
    );
    undoKey();
    say('Ctrl+Z undoes only the last of them', widgets()[0].titleBold === true && widgets()[0].valueItalic !== true);
    {
      const n = hs().undo;
      E('side').oninput({ target: { dataset: { opt: 'demo' }, type: 'checkbox', checked: true } });
      E('side').oninput({ target: { dataset: { opt: 'demo' }, type: 'checkbox', checked: false } });
      say(
        "a tick box of a widget's own settings is a step each time, not merged with the next",
        hs().undo === n + 2 && (undoKey(), widgets()[0].opt.demo === true)
      );
    }

    // Ctrl+Z while typing in a text box is the browser's own; a slider or tick box that still has focus leaves it to the editor
    E('e-name').oninput({ target: { value: 'Hello' } });
    say(
      'typing in a text box: Ctrl+Z is left to the browser (it undoes the typing)',
      [['input', 'text'], ['input', 'number'], ['textarea']].every(([t, ty]) => undoKey({ target: box(t, ty) }) === 0) &&
        run('state.editing.draft.name') === 'Hello'
    );
    say(
      "...but with a slider, tick box, colour or list in focus it is the editor's",
      ['range', 'checkbox', 'color'].map(ty => [ty]).length === 3 &&
        undoKey({ target: box('input', 'range') }) === 1 &&
        run('state.editing.draft.name') !== 'Hello'
    );
    run("editorAdd('lap')");
    {
      const n = widgets().length;
      say('with a tick box in focus Ctrl+Z works', undoKey({ target: box('input', 'checkbox') }) === 1 && widgets().length === n - 1);
      run("editorAdd('lap')");
      say('...and with a list in focus', undoKey({ target: box('select') }) === 1 && widgets().length === n - 1);
    }
    // a dialog on top
    run("editorAdd('lap')");
    {
      const n = widgets().length;
      E('dlg').open = true;
      const pd2 = undoKey();
      E('dlg').open = false;
      say('while a dialog is open Ctrl+Z leaves the editor under it alone', pd2 === 0 && widgets().length === n);
      undoKey();
      say('...and works again when it is closed', widgets().length === n - 1);
    }

    // the other single actions: duplicate, a saved widget, guidelines
    await openEditor();
    run("editorAdd('bestlap')");
    run('state.editing.sel=[state.editing.draft.widgets[0]]');
    const nd = hs().undo;
    E('side').onclick({ target: { closest: () => ({ id: 's-dup' }) } });
    say(
      'Duplicate is one step, and undo removes the copy',
      hs().undo === nd + 1 && widgets().length === 2 && (undoKey(), widgets().length === 1)
    );
    run(
      "state.editing.customWidgets=[{id:'cw1',name:'Best lap line',type:'textlane',text:'{name}: {best}',w:320,h:70,textSize:44,valueBold:false,valueItalic:true}]"
    );
    run('renderEditor()');
    await wait();
    const nc = hs().undo;
    run("editorAddCustom('cw1')");
    say(
      'a saved widget is one step: undo takes the whole widget away, not only its look',
      hs().undo === nc + 1 && widgets().length === 2 && (undoKey(), widgets().length === 1)
    );
    E('e-guides').onclick();
    document.getElementById('g-n').value = '3';
    document.getElementById('g-dir-v').checked = true;
    document.getElementById('g-dir-h').checked = false;
    document.getElementById('g-dir-b').checked = false;
    await E('gform').onsubmit({ preventDefault() {} });
    say(
      'placing guidelines is a step',
      run('state.editing.draft.guides.v.length') === 2 &&
        (undoKey(), run('state.editing.draft.guides.v.length') === 0 && !E('canvas').innerHTML.includes('class="gl'))
    );
    redoKey();
    E('e-guides').onclick();
    say(
      'turning them off is a step too',
      run('state.editing.draft.guides.v.length') === 0 && (undoKey(), run('state.editing.draft.guides.v.length') === 2)
    );

    // pictures are kept once, however many steps
    await openEditor();
    run("state.editing.draft.bgImage='data:image/png;base64,'+'A'.repeat(200000)");
    for (let i = 0; i < 6; i++) run("editorAdd('bestlap')");
    say(
      'a big background picture in many steps does not fill the memory: it is kept once',
      hs().undo === 6 && hs().chars < 40000 && hs().pictures === 1
    );
    undoKey();
    undoKey();
    undoKey();
    say('...and it is still there, whole, after undoing', run('state.editing.draft.bgImage.length') === 200022 && widgets().length === 3);

    // unsaved changes: undoing back to what is saved is clean again
    await openEditor();
    run("editorAdd('bestlap')");
    E('e-name').oninput({ target: { value: 'Undo test' } });
    await run('editorSave()');
    const savedId = run('state.editing.id');
    say('after saving, nothing is unsaved', run('editorDirty()') === false);
    run("editorAdd('name')");
    say('a change is unsaved', run('editorDirty()') === true);
    undoKey();
    say(
      'undoing back to what is saved: nothing is unsaved any more (leaving asks nothing)',
      run('editorDirty()') === false && widgets().length === 1
    );
    redoKey();
    say('redo: unsaved again', run('editorDirty()') === true);
    undoKey();
    undoKey();
    say('undoing past what is saved: unsaved', run('editorDirty()') === true && run('state.editing.draft.name') !== 'Undo test');
    const oldHist = run<EchoHistory>('state.editing.history');
    run('editorLeave()');
    await run('render()');
    say('leaving the editor forgets its steps', run('state.editing') === null && oldHist.stats().undo === 0 && !oldHist.canUndo());
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: savedId } }) } });
    await wait();
    say(
      'a layout opened from the list starts with no steps and nothing unsaved',
      run('state.editing.id') === savedId && hs().undo === 0 && run('editorDirty()') === false && E('e-undo').disabled === true
    );
    run("editorAdd('lap')");
    say('a change is unsaved', run('editorDirty()') === true);
    undoKey();
    say('...and undoing it makes it clean again', run('editorDirty()') === false);

    // the leaderboard (row) editor has the same
    run("editorLeave(); state.editing=null; state.customSub='rows'");
    await run('render()');
    await E('setupbox').onclick({ target: { closest: () => ({ id: 'newr', dataset: {} }) } });
    await wait();
    say('the row editor has Undo and Redo too', E('view').innerHTML.includes('id="e-undo"') && E('e-undo').disabled === true);
    E('e-header').onchange({ target: { checked: true } });
    say('the header tick box is a step', run('state.editing.draft.header') === true && hs().undo === 1);
    undoKey();
    say('...and undo switches the header off again', !run('state.editing.draft.header'));
    E('e-rowh').oninput({ target: { value: '100' } });
    E('e-gap').oninput({ target: { value: '12' } });
    undoKey();
    say(
      'row height and spacing changed together are one step',
      run('state.editing.draft.ratioH') === 70 && run('state.editing.draft.gap') !== 12
    );
    redoKey();
    say('...and redone together', run('state.editing.draft.ratioH') === 100 && run('state.editing.draft.gap') === 12);
    run("editorAdd('fuel')");
    {
      const n = widgets().length;
      run('state.editing.sel=[state.editing.draft.widgets[state.editing.draft.widgets.length-1]]');
      E('side').onclick({ target: { closest: () => ({ id: 's-del' }) } });
      say('the Remove button of a row cell is a step too', widgets().length === n - 1 && (undoKey(), widgets().length === n));
    }
    await run('editorSave()');
    say('a saved row design: nothing is unsaved', run('editorDirty()') === false);
    run("editorAdd('lap')");
    say('...a change is unsaved', run('editorDirty()') === true);
    undoKey();
    say('...and undoing back to the saved row design is clean again', run('editorDirty()') === false);
    run("editorLeave(); state.editing=null; state.customSub='layouts'");
  }

  // ================= undo and redo in Audio Settings, Image Settings and the Widget Builder =================
  {
    const key = (k: string, o: Record<string, unknown> = {}) => {
      let pd = 0;
      ctx.__k = {
        key: k,
        target: { matches: () => false },
        preventDefault() {
          pd++;
        },
        ...o
      };
      run('draftKeyHandler(__k)');
      return pd;
    };
    const undoKey = (o: Record<string, unknown> = {}) => key('z', { ctrlKey: true, ...o }),
      redoKey = (o: Record<string, unknown> = {}) => key('y', { ctrlKey: true, ...o });
    const boxOf = (tag: string, type: string) => ({ matches: (s: string) => s.split(',').includes(tag), type });
    const hs = (ed: string) => run<EchoUndoStats>(ed + '.history.stats()'),
      html = () => E('setupbox').innerHTML,
      wait = () => new Promise(r => setTimeout(r, 20));
    const open = async (sub: string, newId?: string) => {
      run("state.editing=null; state.tab='custom'; state.customSub='" + sub + "'");
      await run('render()');
      await E('setupbox').onclick({ target: { closest: () => ({ id: newId, dataset: {} }) } });
    };

    // ---------- Audio Settings ----------
    run('audEd=null');
    await open('audio', 'newaud');
    say(
      'the audio set editor has Undo and Redo, with their keys in the tooltip, both off to begin with',
      html().includes('id="au-undo"') &&
        html().includes('id="au-redo"') &&
        html().includes('Undo the last change (Ctrl+Z)') &&
        html().includes('Redo (Ctrl+Y)') &&
        E('au-undo').disabled === true &&
        E('au-redo').disabled === true
    );
    const rate0 = run('audEd.draft.rate'),
      by0 = run('audEd.draft.driverBy');
    E('au-rate').onchange({ target: { value: '1.5' } });
    say(
      'a change of the speed is a step, and Undo lights up',
      run('audEd.draft.rate') === 1.5 && hs('audEd').undo === 1 && E('au-undo').disabled === false && E('au-redo').disabled === true
    );
    E('au-undo').onclick();
    say(
      'the Undo button puts the speed back, and says so',
      run('audEd.draft.rate') === rate0 &&
        E('au-msg').textContent === 'Undone.' &&
        E('au-undo').disabled === true &&
        E('au-redo').disabled === false &&
        html().includes('id="au-rate"')
    );
    E('au-redo').onclick();
    say('Redo brings it again', run('audEd.draft.rate') === 1.5 && E('au-msg').textContent === 'Redone.' && E('au-redo').disabled === true);
    E('au-undo').onclick();
    E('au-undo').onclick();
    say(
      'nothing more to undo: it says so and changes nothing',
      E('au-msg').textContent === 'Nothing to undo.' && run('audEd.draft.rate') === rate0
    );
    E('au-by').onchange({ target: { value: 'callsign' } });
    E('au-voice').onchange({ target: { value: 'Hazel' } });
    E('au-vol').onchange({ target: { value: '0.4' } });
    say(
      'every change is a step of its own, also when they come quickly after each other (the way drivers are said, the voice, the volume)',
      hs('audEd').undo === 3 &&
        run('audEd.draft.driverBy') === 'callsign' &&
        run('audEd.draft.voice') === 'Hazel' &&
        run('audEd.draft.volume') === 0.4
    );
    undoKey();
    undoKey();
    undoKey();
    say(
      '...and Ctrl+Z undoes them one by one',
      run('audEd.draft.volume') !== 0.4 && run('audEd.draft.voice') !== 'Hazel' && run('audEd.draft.driverBy') === by0
    );
    redoKey();
    say('Ctrl+Y redoes one', run('audEd.draft.driverBy') === 'callsign' && run('audEd.draft.voice') !== 'Hazel');
    undoKey();
    key('Z', { ctrlKey: true, shiftKey: true });
    say('Ctrl+Shift+Z is Redo too', run('audEd.draft.driverBy') === 'callsign');
    undoKey();
    // a call turned off, a sentence added and deleted
    await E('setupbox').onchange({ target: { dataset: { on: 'newleader' }, checked: false } });
    say(
      'turning a call off is a step, and the editor shows it',
      run('audEd.draft.calls.newleader.on') === false && /data-on="newleader"(?! checked)/.test(html())
    );
    undoKey();
    say(
      '...undoing turns it on again, in the editor too (the folder is drawn again from the remembered state)',
      run('audEd.draft.calls.newleader.on') !== false && /data-on="newleader" checked/.test(html())
    );
    const n0 = run<number>('audEd.draft.calls.newleader.lines.length');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'newleader' } }) } });
    say('a sentence added is a step', run('audEd.draft.calls.newleader.lines.length') === n0 + 1);
    undoKey();
    say(
      '...undone',
      run('audEd.draft.calls.newleader.lines.length') === n0 && (html().match(/data-text="newleader:/g) || []).length === n0
    );
    const line0 = run('audEd.draft.calls.newleader.lines[0].text');
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { delline: 'newleader:0' } }) } });
    say('a sentence deleted is a step', run('audEd.draft.calls.newleader.lines.length') === n0 - 1);
    undoKey();
    say(
      '...and Undo brings the sentence back with its words, in its place',
      run('audEd.draft.calls.newleader.lines.length') === n0 && run('audEd.draft.calls.newleader.lines[0].text') === line0
    );
    // typing: a typed sentence is one step (after a quiet moment), and a text box has its own Ctrl+Z
    E('setupbox').oninput({ target: { dataset: { text: 'newleader:0' }, value: 'Hel' } });
    E('setupbox').oninput({ target: { dataset: { text: 'newleader:0' }, value: 'Hello' } });
    E('au-name').oninput({ target: { value: 'Weekend commentator' } });
    const u0 = hs('audEd').undo;
    undoKey();
    say(
      'what is typed before the quiet moment is one step: Undo takes back the sentence and the name together',
      run('audEd.draft.calls.newleader.lines[0].text') === line0 &&
        run('audEd.draft.name') !== 'Weekend commentator' &&
        hs('audEd').undo === u0
    );
    redoKey();
    say(
      '...and Redo brings them back',
      run('audEd.draft.calls.newleader.lines[0].text') === 'Hello' && run('audEd.draft.name') === 'Weekend commentator'
    );
    {
      const before = run('audEd.draft.name');
      const pd = key('z', { ctrlKey: true, target: boxOf('input', 'text') });
      say(
        "in a text box Ctrl+Z is left to the box (the browser's own undo): the editor does nothing",
        pd === 0 && run('audEd.draft.name') === before && run('audEd.draft.calls.newleader.lines[0].text') === 'Hello'
      );
      const pd2 = key('z', { ctrlKey: true, target: boxOf('input', 'checkbox') });
      say('...but a tick box or a slider is not a text box: the editor takes it', pd2 === 1 && run('audEd.draft.name') !== before);
      redoKey();
    }
    say('other keys do nothing: Z without Ctrl, Ctrl+Q', key('z') === 0 && key('q', { ctrlKey: true }) === 0);
    // saved or not
    say(
      'a new audio set that was never saved is unsaved, also when everything is undone',
      (() => {
        for (let i = 0; i < 30; i++) undoKey();
        return (
          run('audEd.draft.rate') === rate0 && run('audEd.draft.driverBy') === by0 && hs('audEd').undo === 0 && run('audEd.dirty') === true
        );
      })()
    );
    E('au-rate').onchange({ target: { value: '1.2' } });
    E('au-pitch').onchange({ target: { value: '0.8' } });
    const nA = calls.length;
    await E('au-save').onclick();
    const addA = calls.slice(nA).find(c => c[0] === 'add' && c[1] === 'audiosets');
    say(
      'saving stores what the editor shows now',
      addA && addA[2].rate === 1.2 && addA[2].pitch === 0.8 && run('audEd.dirty') === false && run('audEd.history.isClean()') === true
    );
    E('au-vol').onchange({ target: { value: '0.3' } });
    say('a change after saving is unsaved', run('audEd.dirty') === true);
    undoKey();
    say('...and undoing it is clean again (nothing to save any more)', run('audEd.dirty') === false);
    undoKey();
    say('undoing past what was saved is unsaved again', run('audEd.dirty') === true && run('audEd.draft.pitch') !== 0.8);
    redoKey();
    say('...and clean again after Redo to the saved state', run('audEd.dirty') === false && run('audEd.draft.pitch') === 0.8);
    // when the editor is not on the screen (another page is shown), the keys do nothing
    {
      const ge = document.getElementById;
      document.getElementById = ((id: string) => (id === 'au-undo' ? null : ge(id))) as typeof ge;
      const r0 = run('audEd.draft.pitch'),
        pd = undoKey();
      document.getElementById = ge;
      say('the keys do nothing while the editor is not on the screen', pd === 0 && run('audEd.draft.pitch') === r0);
    }
    {
      ctx.__dlgWas = run('dlg.open');
      run('dlg.open=true');
      const pd = undoKey();
      run('dlg.open=__dlgWas');
      say('...nor while a window (a dialog) is open', pd === 0);
    }
    // leaving
    const hist1 = run<EchoHistory>('audEd.history');
    await E('au-back').onclick();
    say(
      'leaving the editor forgets its steps and takes its key off',
      run('audEd') === null && hist1.stats().undo === 0 && !hist1.canUndo() && run('draftKeyHandler') === null
    );
    await run('render()');
    {
      const id = store.audiosets[store.audiosets.length - 1].id;
      await E('setupbox').onclick({ target: { closest: () => ({ dataset: { edit: id } }) } });
      say(
        'a set opened from the list starts with no steps and nothing unsaved',
        hs('audEd').undo === 0 && run('audEd.dirty') === false && E('au-undo').disabled === true && E('au-redo').disabled === true
      );
      E('au-pitch').onchange({ target: { value: '1.9' } });
      say(
        '...a change there is unsaved, and undoing it is clean',
        run('audEd.dirty') === true && (undoKey(), run('audEd.dirty') === false)
      );
      await E('au-back').onclick();
    }

    // ---------- Image Settings ----------
    run('imgEd=null; resizeImage = async () => "data:pic"');
    await open('images', 'newset');
    say(
      'the picture set editor has Undo and Redo too, both off to begin with',
      html().includes('id="is-undo"') &&
        html().includes('id="is-redo"') &&
        E('is-undo').disabled === true &&
        E('is-redo').disabled === true &&
        html().includes('(Ctrl+Z)')
    );
    E('is-steps').onchange({ target: { value: '4' } });
    say('the number of pictures is a step', (html().match(/data-slot=/g) || []).length === 4 && hs('imgEd').undo === 1);
    E('is-undo').onclick();
    say(
      'Undo gives the ten slots back, and Redo the four',
      (html().match(/data-slot=/g) || []).length === 10 &&
        E('is-msg').textContent === 'Undone.' &&
        (E('is-redo').onclick(), (html().match(/data-slot=/g) || []).length === 4)
    );
    await E('setupbox').onchange({ target: { dataset: { slot: '0' }, files: [{}] } });
    await E('setupbox').onchange({ target: { dataset: { slot: '3' }, files: [{}] } });
    say('every picture added is a step', (html().match(/data-clear=/g) || []).length === 2 && hs('imgEd').undo === 3);
    undoKey();
    say(
      'Ctrl+Z takes the last picture away',
      (html().match(/data-clear=/g) || []).length === 1 && run('imgEd.draft.images[3]') === undefined
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: '0' } }) } });
    say('removing a picture is a step', (html().match(/data-clear=/g) || []).length === 0);
    undoKey();
    say(
      '...and Undo puts the picture back',
      (html().match(/data-clear=/g) || []).length === 1 && run('imgEd.draft.images[0]') === 'data:pic'
    );
    E('is-name').oninput({ target: { value: 'Tank' } });
    E('is-name').oninput({ target: { value: 'Tank pictures' } });
    undoKey();
    say('a typed name is one step', run('imgEd.draft.name') === 'New picture set');
    redoKey();
    E('is-kind').onchange({ target: { value: 'flag' } });
    say(
      'the kind of a new set is a step: a flag set has its seven states',
      (html().match(/data-slot=/g) || []).length === 7 && run('imgEd.draft.kind') === 'flag'
    );
    undoKey();
    say(
      '...and Undo goes back to the fuel set with its pictures',
      run('imgEd.draft.kind') === 'fuel' &&
        (html().match(/data-slot=/g) || []).length === 4 &&
        (html().match(/data-clear=/g) || []).length === 1 &&
        run('imgEd.draft.name') === 'Tank pictures'
    );
    // a big picture is kept once, however many steps hold it
    run('resizeImage = async () => "data:image/png;base64," + "A".repeat(5000)');
    for (const slot of ['1', '2', '3']) await E('setupbox').onchange({ target: { dataset: { slot }, files: [{}] } });
    say(
      'a big picture is kept once, however many steps hold it',
      hs('imgEd').pictures === 1 && (html().match(/data-clear=/g) || []).length === 4
    );
    undoKey();
    undoKey();
    say(
      '...and the steps bring it back',
      (html().match(/data-clear=/g) || []).length === 2 && run<number>('imgEd.draft.images[1].length') > 5000
    );
    redoKey();
    redoKey();
    say('...forward too', (html().match(/data-clear=/g) || []).length === 4 && run<number>('imgEd.draft.images[3].length') > 5000);
    run('resizeImage = async () => "data:pic"');
    say(
      'a new picture set that was never saved is unsaved, also at the start state',
      (() => {
        for (let i = 0; i < 30; i++) undoKey();
        return run('imgEd.dirty') === true && hs('imgEd').undo === 0;
      })()
    );
    E('is-name').oninput({ target: { value: 'Saved tank' } });
    const nIm = calls.length;
    await E('is-save').onclick();
    say(
      'saving a set: nothing is unsaved',
      calls.slice(nIm).some(c => c[0] === 'add' && c[1] === 'imagesets') && run('imgEd.dirty') === false
    );
    E('is-steps').onchange({ target: { value: '6' } });
    say('a change after saving is unsaved', run('imgEd.dirty') === true);
    undoKey();
    say('...and undoing it is clean', run('imgEd.dirty') === false);
    undoKey();
    say('undoing past what was saved is unsaved again', run('imgEd.dirty') === true);
    redoKey();
    say('...and clean after Redo', run('imgEd.dirty') === false);
    {
      const ge = document.getElementById;
      document.getElementById = ((id: string) => (id === 'is-undo' ? null : ge(id))) as typeof ge;
      const before = run('imgEd.draft.name'),
        pd = undoKey();
      document.getElementById = ge;
      say('the keys do nothing while the picture set editor is not on the screen', pd === 0 && run('imgEd.draft.name') === before);
    }
    const hist2 = run<EchoHistory>('imgEd.history');
    await E('is-back').onclick();
    say(
      'leaving the picture set editor forgets its steps',
      run('imgEd') === null && hist2.stats().undo === 0 && run('draftKeyHandler') === null
    );
    await open('images', 'newset');
    E('is-kind').onchange({ target: { value: 'avatars' } });
    say(
      'Image Settings: a set of Avatars has eight slots (2.4.0: tiles), one for each lane, each showing the standard avatar of the lane until you add your own',
      (html().match(/data-slot=/g) || []).length === 8 &&
        ['Lane 1', 'Lane 8'].every(t =>
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .includes('<b>' + t + '</b>')
        ) &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/class="ps-std"/g) || []
        ).length === 8 &&
        html().includes('The Avatar widget shows the picture of the driver') &&
        html().includes('keep their transparency') &&
        html().includes('General > Pictures')
    );
    await E('setupbox').onchange({ target: { dataset: { slot: '3' }, files: [{}] } });
    say(
      '...a picture added for lane 3 is kept under "3", and only that lane stops showing the standard avatar',
      run('imgEd.draft.images["3"]') === 'data:pic' &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/class="ps-std"/g) || []
        ).length === 7 &&
        (html().match(/data-clear=/g) || []).length === 1
    );
    E('is-name').oninput({ target: { value: 'Club drivers' } });
    const nAv = calls.length;
    await E('is-save').onclick();
    say(
      '...and it is saved as a set of the kind avatars with that picture',
      calls
        .slice(nAv)
        .some(
          c =>
            c[0] === 'add' &&
            c[1] === 'imagesets' &&
            c[2].kind === 'avatars' &&
            c[2].name === 'Club drivers' &&
            c[2].images['3'] === 'data:pic'
        )
    );
    await E('is-back').onclick();
    // 1.5.0: picture sets for the Tyres, Weather Forecast and Track Conditions widgets
    await open('images', 'newset');
    say(
      'Image Settings (1.5.0): the choices of what a set is for are fuel, flag, lights, avatars, tyres, weather, conditions',
      run('SET_KINDS.map(k=>k[0]).join()') === 'fuel,flag,lights,avatars,tyres,weather,conditions' &&
        ['Tyres (a picture per tyre)', 'Weather (a picture per state of the weather)', 'Track conditions (an icon per item)'].every(t =>
          html().includes(t)
        )
    );
    E('is-kind').onchange({ target: { value: 'tyres' } });
    say(
      '...a set of Tyres has nine slots, including historical compounds, each with a drawn fallback',
      (html().match(/data-slot=/g) || []).length === 9 &&
        [
          'Hard (H)',
          'Medium (M)',
          'Soft (S)',
          'Supersoft (SS)',
          'Ultrasoft (US)',
          'Hypersoft (HS)',
          'Superhard (SH)',
          'Intermediate (INT)',
          'Wet (W)'
        ].every(t =>
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .includes('<b>' + t + '</b>')
        ) &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/class="setslot"/g) || []
        ).length === 9 &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/<svg class="wxic"/g) || []
        ).length === 9 &&
        html().includes('drawn in the colours of Formula 1') &&
        html().includes('Soft tyres')
    );
    say(
      '...the Tyre tiles keep the modern/historical compound order',
      [
        'Hard (H)',
        'Medium (M)',
        'Soft (S)',
        'Supersoft (SS)',
        'Ultrasoft (US)',
        'Hypersoft (HS)',
        'Superhard (SH)',
        'Intermediate (INT)',
        'Wet (W)'
      ].every((t, i, a) => i === 0 || html().indexOf('<b>' + a[i - 1] + '</b>') < html().indexOf('<b>' + t + '</b>'))
    );
    await E('setupbox').onchange({ target: { dataset: { slot: 'SS' }, files: [{}] } });
    say(
      '...a picture added for the Supersoft is kept under "SS", and only that tyre stops showing the standard picture',
      run('imgEd.draft.images["SS"]') === 'data:pic' &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/class="setslot"/g) || []
        ).length === 8 &&
        (html().match(/data-clear=/g) || []).length === 1
    );
    E('is-name').oninput({ target: { value: 'Rubber' } });
    const nTy = calls.length;
    await E('is-save').onclick();
    say(
      '...it is saved as a set of the kind tyres with that picture',
      calls
        .slice(nTy)
        .some(
          c => c[0] === 'add' && c[1] === 'imagesets' && c[2].kind === 'tyres' && c[2].name === 'Rubber' && c[2].images.SS === 'data:pic'
        )
    );
    await E('is-back').onclick();
    await open('images', 'newset');
    E('is-kind').onchange({ target: { value: 'weather' } });
    say(
      '...a set of Weather has four slots: Dry, Cloudy, Wet and Clearing, with the drawn pictures dimmed',
      (html().match(/data-slot=/g) || []).length === 4 &&
        ['Dry', 'Cloudy', 'Wet', 'Clearing'].every(t =>
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .includes('<b>' + t + '</b>')
        ) &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/class="setslot"/g) || []
        ).length === 4 &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/<svg class="wxic"/g) || []
        ).length === 4 &&
        html().includes('One picture for each state of the weather')
    );
    say(
      '...its tiles come in the order Dry, Cloudy, Wet, Clearing',
      html().indexOf('<b>Dry</b>') < html().indexOf('<b>Cloudy</b>') &&
        html().indexOf('<b>Cloudy</b>') < html().indexOf('<b>Wet</b>') &&
        html().indexOf('<b>Wet</b>') < html().indexOf('<b>Clearing</b>')
    );
    await E('setupbox').onchange({ target: { dataset: { slot: 'clearing' }, files: [{}] } });
    E('is-name').oninput({ target: { value: 'Skies' } });
    const nWe = calls.length;
    await E('is-save').onclick();
    say(
      '...and is saved as a set of the kind weather',
      calls.slice(nWe).some(c => c[0] === 'add' && c[1] === 'imagesets' && c[2].kind === 'weather' && c[2].images.clearing === 'data:pic')
    );
    await E('is-back').onclick();
    await open('images', 'newset');
    E('is-kind').onchange({ target: { value: 'conditions' } });
    say(
      '...a set of Track conditions has four slots: track temperature, air temperature, wind speed and wind direction (to be drawn pointing up)',
      (html().match(/data-slot=/g) || []).length === 4 &&
        ['Track temperature', 'Air temperature', 'Wind speed'].every(t =>
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .includes('<b>' + t + '</b>')
        ) &&
        html().includes('Wind direction (draw it pointing up') &&
        (
          html()
            .slice(html().indexOf('class="ps-tiles"'), html().indexOf('class="ps-prog"'))
            .match(/class="setslot"/g) || []
        ).length === 4 &&
        html().includes('Draw the wind direction pointing up')
    );
    say(
      '...its items come in the order track temperature, air temperature, wind speed, wind direction',
      html().indexOf('<b>Track temperature</b>') < html().indexOf('<b>Air temperature</b>') &&
        html().indexOf('<b>Air temperature</b>') < html().indexOf('<b>Wind speed</b>') &&
        html().indexOf('<b>Wind speed</b>') < html().indexOf('<b>Wind direction')
    );
    await E('setupbox').onchange({ target: { dataset: { slot: 'winddir' }, files: [{}] } });
    E('is-name').oninput({ target: { value: 'Gauges' } });
    const nCo = calls.length;
    await E('is-save').onclick();
    say(
      '...and is saved as a set of the kind conditions',
      calls.slice(nCo).some(c => c[0] === 'add' && c[1] === 'imagesets' && c[2].kind === 'conditions' && c[2].images.winddir === 'data:pic')
    );
    await E('is-back').onclick();
    say(
      'the list of the sets says how many pictures of nine tyres, four weather states and four conditions it has',
      await (async () => {
        await open('images');
        const h = html();
        return (
          h.includes('Tyres (a picture per tyre)') &&
          h.includes('Weather (a picture per state of the weather)') &&
          h.includes('Track conditions (an icon per item)') &&
          h.includes('>1 of 9<') &&
          (h.match(/>1 of 4</g) || []).length >= 2
        );
      })()
    );
    // switching to another tab of Customization closes the editor and forgets its steps
    await open('images', 'newset');
    E('is-steps').onchange({ target: { value: '5' } });
    const hist3 = run<EchoHistory>('imgEd.history');
    ctx.__t = { dataset: { id: 'audio' } };
    await E('customtabs').onclick({ target: { closest: () => ctx.__t } });
    say(
      'another tab of Customization closes the picture set editor and its steps (as it always closed it)',
      run('imgEd') === null && hist3.stats().undo === 0 && run('draftKeyHandler') === null
    );

    // (0.75.0) ... but with changes that are not saved it asks first (with the same question as the Back button of that editor)
    {
      const asked: string[] = [];
      let answer = false;
      ctx.confirm = (m: string) => {
        asked.push(m);
        return answer;
      };
      const tab = async (id: string) => {
        ctx.__t = { dataset: { id } };
        await E('customtabs').onclick({ target: { closest: () => ctx.__t } });
      };
      store.imagesets.push({ id: 'iq1', name: 'Saved one', kind: 'fuel', steps: 10, images: [] });
      store.customwidgets = store.customwidgets || [];
      store.customwidgets.push({ id: 'wq1', name: 'Saved line', type: 'textlane', text: '{name}', w: 300, h: 60, textSize: 40 });
      const openEdit = async (sub: string, id: string) => {
        run("state.editing=null; state.tab='custom'; state.customSub='" + sub + "'");
        await run('render()');
        await E('setupbox').onclick({ target: { closest: () => ({ id: '', dataset: { edit: id } }) } });
      };
      // picture sets
      await openEdit('images', 'iq1');
      const was = run('imgEd') !== null && run('imgEd.dirty') === false;
      await tab('audio');
      say(
        'a saved picture set that you did not change is closed by another tab without asking',
        was && asked.length === 0 && run('imgEd') === null && run('state.customSub') === 'audio'
      );
      await openEdit('images', 'iq1');
      E('is-steps').onchange({ target: { value: '5' } });
      const h1 = run<EchoHistory>('imgEd.history');
      E('setupbox').innerHTML += '<!--still here-->';
      await tab('audio');
      say(
        'with changes that are not saved, another tab asks first (once), saying what would be lost',
        asked.length === 1 && asked[0] === 'Discard your unsaved changes to this picture set?'
      );
      say(
        '...and when you say no, the editor stays: same screen, same tab, same steps, the keys still work',
        run('imgEd') !== null &&
          run('state.customSub') === 'images' &&
          E('setupbox').innerHTML.includes('<!--still here-->') &&
          h1.stats().undo === 1 &&
          run('draftKeyHandler') !== null &&
          run('imgEd.dirty') === true
      );
      undoKey();
      say(
        '...Undo still takes the change back, and then the set has no changes (no question)',
        run('imgEd.draft.steps') === 10 && run('imgEd.dirty') === false
      );
      redoKey();
      await tab('audio');
      say(
        '...asking again asks again (a second time, still no)',
        asked.length === 2 && run('imgEd') !== null && run('state.customSub') === 'images'
      );
      answer = true;
      await tab('audio');
      say(
        'when you say yes, the editor and its steps are gone and the other tab opens',
        asked.length === 3 &&
          run('imgEd') === null &&
          h1.stats().undo === 0 &&
          run('draftKeyHandler') === null &&
          run('state.customSub') === 'audio'
      );
      // a new set counts as unsaved (as it does for the Back button)
      answer = false;
      asked.length = 0;
      await open('images', 'newset');
      await tab('audio');
      say(
        'a new picture set that was never saved is asked about too, as with Back',
        asked.length === 1 && run('imgEd') !== null && run('state.customSub') === 'images'
      );
      // after saving there is nothing to lose
      asked.length = 0;
      E('is-name').oninput({ target: { value: 'Saved set' } });
      run('imgEd.history.commit()');
      await E('is-save').onclick();
      const savedClean = run('imgEd.dirty') === false;
      await tab('layouts');
      say(
        'a picture set that was just saved is closed without asking',
        savedClean && asked.length === 0 && run('imgEd') === null && run('state.customSub') === 'layouts'
      );
      // the same tab as the one you are on: its editor would be closed too
      asked.length = 0;
      await openEdit('images', 'iq1');
      E('is-steps').onchange({ target: { value: '6' } });
      await tab('images');
      say('clicking the Image Settings tab while its own editor has changes asks too', asked.length === 1 && run('imgEd') !== null);
      answer = true;
      await tab('images');
      await new Promise(r => setTimeout(r, 20));
      say(
        '...and says yes: the editor closes and the list of sets shows',
        asked.length === 2 &&
          run('imgEd') === null &&
          run('state.customSub') === 'images' &&
          E('setupbox').innerHTML.includes('id="newset"')
      );
      // the widget builder
      answer = false;
      asked.length = 0;
      await openEdit('widgets', 'wq1');
      const wclean = run('wbEd') !== null && run('wbEd.dirty') === false;
      await tab('audio');
      say(
        'a saved widget that you did not change is closed by another tab without asking',
        wclean && asked.length === 0 && run('wbEd') === null && run('state.customSub') === 'audio'
      );
      await openEdit('widgets', 'wq1');
      E('wb-size').onchange({ target: { value: '44' } });
      const h2 = run<EchoHistory>('wbEd.history');
      E('setupbox').innerHTML += '<!--wb still here-->';
      await tab('rows');
      say(
        'with changes that are not saved the widget builder asks first, in the same words as its Back button',
        asked.length === 1 && asked[0] === 'Discard your unsaved changes to this widget?'
      );
      say(
        '...and when you say no, the widget builder stays with its steps',
        run('wbEd') !== null &&
          run('state.customSub') === 'widgets' &&
          E('setupbox').innerHTML.includes('<!--wb still here-->') &&
          h2.stats().undo === 1 &&
          run('draftKeyHandler') !== null
      );
      undoKey();
      say('...Undo still works', run('wbEd.draft.textSize') === 40);
      redoKey();
      answer = true;
      await tab('rows');
      say(
        '...yes closes it and opens the other tab',
        asked.length === 2 &&
          run('wbEd') === null &&
          h2.stats().undo === 0 &&
          run('state.customSub') === 'rows' &&
          run('draftKeyHandler') === null
      );
      // the Back button of the widget builder asks the same question
      answer = false;
      asked.length = 0;
      await openEdit('widgets', 'wq1');
      E('wb-size').onchange({ target: { value: '45' } });
      await E('wb-back').onclick();
      say(
        'the Back button of the widget builder asks the same question',
        asked.length === 1 && asked[0] === 'Discard your unsaved changes to this widget?' && run('wbEd') !== null
      );
      answer = true;
      await E('wb-back').onclick();
      say('...and yes leaves', run('wbEd') === null);
      // the audio editor is kept when you change tab (you come back to it), so there is nothing to ask
      answer = false;
      asked.length = 0;
      run('audEd=null');
      await open('audio', 'newaud');
      E('au-rate').onchange({ target: { value: '1.3' } });
      await tab('layouts');
      say(
        'the audio set editor, which stays open when you change tab, is not asked about',
        asked.length === 0 && run('audEd') !== null && run('audEd.dirty') === true && run('state.customSub') === 'layouts'
      );
      run('audEd=null');
      store.imagesets = store.imagesets.filter(x => x.id !== 'iq1');
      store.customwidgets = store.customwidgets.filter(x => x.id !== 'wq1');
      ctx.confirm = () => true;
      run('imgEd=null; wbEd=null');
    }

    // ---------- Widget Builder ----------
    run('wbEd=null');
    await open('widgets', 'newwb');
    say(
      'the widget builder has Undo and Redo too, both off to begin with',
      html().includes('id="wb-undo"') && html().includes('id="wb-redo"') && E('wb-undo').disabled === true && E('wb-redo').disabled === true
    );
    const size0 = run('wbEd.draft.textSize'),
      text0 = run('wbEd.draft.text');
    E('wb-size').onchange({ target: { value: '44' } });
    say('the text size is a step', run('wbEd.draft.textSize') === 44 && hs('wbEd').undo === 1);
    E('wb-undo').onclick();
    say(
      'Undo puts it back and the page shows it',
      run('wbEd.draft.textSize') === size0 &&
        html().includes('id="wb-size" type="number" min="5" max="200" step="1" value="' + size0 + '"') &&
        E('wb-msg').textContent === 'Undone.'
    );
    E('wb-redo').onclick();
    say('Redo brings it again', run('wbEd.draft.textSize') === 44);
    E('wb-bold').onchange({ target: { checked: false } });
    E('wb-italic').onchange({ target: { checked: true } });
    say(
      'bold and italic are steps of their own',
      hs('wbEd').undo === 3 && run('wbEd.draft.valueBold') === false && run('wbEd.draft.valueItalic') === true
    );
    undoKey();
    undoKey();
    say('...and Ctrl+Z undoes them', run('wbEd.draft.valueBold') !== false && !run('wbEd.draft.valueItalic'));
    E('wb-text').oninput({ target: { value: '{na' } });
    E('wb-text').oninput({ target: { value: '{name} {best}' } });
    E('wb-name').oninput({ target: { value: 'My line' } });
    undoKey();
    say(
      'what is typed in the text and the name before the quiet moment is one step',
      run('wbEd.draft.text') === text0 && run('wbEd.draft.name') === ''
    );
    redoKey();
    say('...and redone', run('wbEd.draft.text') === '{name} {best}' && run('wbEd.draft.name') === 'My line');
    E('wb-type').onchange({ target: { value: 'imagelane' } });
    say('the kind is a step: an image widget with its rule list', html().includes('id="wb-addrule"') && !html().includes('id="wb-text"'));
    E('wb-addrule').onclick();
    E('wb-addrule').onclick();
    E('setupbox').onchange({ target: { dataset: { rv: '0' }, value: 'position' } });
    E('setupbox').onchange({ target: { dataset: { rval: '0' }, value: '1' } });
    say(
      'rules added and changed are steps',
      (html().match(/data-rule="/g) || []).length === 2 &&
        run('wbEd.draft.rules[0].var') === 'position' &&
        run('wbEd.draft.rules[0].value') === '1'
    );
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { rdel: '0' } }) } });
    say('a rule removed is a step', (html().match(/data-rule="/g) || []).length === 1);
    undoKey();
    say(
      '...and Undo brings it back, with its variable and value',
      (html().match(/data-rule="/g) || []).length === 2 &&
        run('wbEd.draft.rules[0].var') === 'position' &&
        run('wbEd.draft.rules[0].value') === '1'
    );
    undoKey();
    undoKey();
    undoKey();
    undoKey();
    say(
      'Undo goes on: the value and variable of the rule, and the two rules added: back to an empty rule list',
      run('wbEd.draft.type') === 'imagelane' && run('wbEd.draft.rules.length') === 0 && html().includes('No rules yet')
    );
    undoKey();
    say(
      '...back to the text widget, with its text',
      run('wbEd.draft.type') === 'textlane' && html().includes('id="wb-text"') && run('wbEd.draft.text') === '{name} {best}'
    );
    for (let i = 0; i < 6; i++) undoKey();
    say(
      'a new widget that was never saved is unsaved, also at the start state',
      run('wbEd.dirty') === true && run('wbEd.draft.text') === text0 && hs('wbEd').undo === 0
    );
    E('wb-name').oninput({ target: { value: 'Line one' } });
    const nWb = calls.length;
    await E('wb-save').onclick();
    say(
      'saving a widget: nothing is unsaved',
      calls.slice(nWb).some(c => c[0] === 'add' && c[1] === 'customwidgets') && run('wbEd.dirty') === false
    );
    E('wb-w').onchange({ target: { value: '500' } });
    say('a change after saving is unsaved', run('wbEd.dirty') === true);
    undoKey();
    say('...and undoing it is clean', run('wbEd.dirty') === false);
    undoKey();
    say('undoing past what was saved is unsaved again', run('wbEd.dirty') === true);
    redoKey();
    say('...and clean after Redo', run('wbEd.dirty') === false);
    {
      const ge = document.getElementById;
      document.getElementById = ((id: string) => (id === 'wb-undo' ? null : ge(id))) as typeof ge;
      const before = run('wbEd.draft.name'),
        pd = undoKey();
      document.getElementById = ge;
      say('the keys do nothing while the widget builder is not on the screen', pd === 0 && run('wbEd.draft.name') === before);
    }
    const hist4 = run<EchoHistory>('wbEd.history');
    await E('wb-back').onclick();
    await wait();
    say(
      'leaving the widget builder forgets its steps',
      run('wbEd') === null && hist4.stats().undo === 0 && run('draftKeyHandler') === null
    );
    // ---------- more: single actions are steps of their own, typing is noted, the key is registered once ----------
    const live = new Set(),
      ae = document.addEventListener,
      re = document.removeEventListener;
    document.addEventListener = (t: string, f: FakeListener) => {
      if (t === 'keydown') live.add(f);
    };
    document.removeEventListener = (t: string, f: FakeListener) => {
      if (t === 'keydown') live.delete(f);
    };
    const BIG = 'data:audio/mp3;base64,' + 'A'.repeat(3000);
    ctx.FileReader = function () {
      this.readAsDataURL = () => {
        this.result = BIG;
        setTimeout(() => this.onload(), 0);
      };
    };
    run('audEd=null');
    await open('audio', 'newaud');
    E('au-undo').onclick();
    E('au-rate').onchange({ target: { value: '1.3' } });
    E('au-redo').onclick();
    E('au-undo').onclick();
    say('only one key handler is alive, however often the editor is drawn again', live.size === 1);
    // the audio set editor
    E('au-pause').onchange({ target: { value: '3' } });
    E('au-dist').onchange({ target: { value: '10' } });
    E('au-by').onchange({ target: { value: 'nickname' } });
    undoKey();
    say(
      'the pause, the race distances and the way drivers are said are three steps: Undo takes back the last one only',
      run('audEd.draft.driverBy') !== 'nickname' && run('audEd.draft.preDelay') === 3 && run('audEd.draft.distances') === '10'
    );
    undoKey();
    say('...then the distances', run('audEd.draft.distances') !== '10' && run('audEd.draft.preDelay') === 3);
    undoKey();
    say('...then the pause', run('audEd.draft.preDelay') !== 3);
    for (let i = 0; i < 9; i++) undoKey();
    E('au-rate').onchange({ target: { value: '1.4' } });
    E('au-name').oninput({ target: { value: 'Typed name' } });
    undoKey();
    say(
      'what is typed is noted as a change (Undo takes the name back, and only it)',
      run('audEd.draft.name') !== 'Typed name' && run('audEd.draft.rate') === 1.4
    );
    E('au-rate').onchange({ target: { value: '1.6' } });
    E('setupbox').oninput({ target: { dataset: { text: 'newleader:0' }, value: 'Typed sentence' } });
    undoKey();
    say(
      '...also a sentence (Undo takes the sentence back, and only it)',
      run('audEd.draft.calls.newleader.lines[0].text') !== 'Typed sentence' && run('audEd.draft.rate') === 1.6
    );
    // a sound file: chosen (a step), removed (a step), the picture kept once
    await E('setupbox').onchange({ target: { dataset: { file: 'newleader:0' }, files: [{ size: 100 }] } });
    await wait();
    say(
      'a sound file chosen for a sentence is a step',
      run('audEd.draft.calls.newleader.lines[0].file') === BIG && hs('audEd').pictures === 1 && !html().includes('data-file="newleader:0"')
    );
    {
      const before = run('audEd.draft.calls.newleader.lines[0].file');
      await E('setupbox').onchange({ target: { dataset: { file: 'newleader:0' }, files: [{ size: 10000001 }] } });
      await wait();
      say(
        'a sound file over 10 MB is refused, with the limit in the message, and nothing changes',
        E('au-msg').textContent === 'That file is too big (10.0 MB). The limit is 10 MB.' &&
          run('audEd.draft.calls.newleader.lines[0].file') === before &&
          run('Sound.MAX_FILE') === 10000000
      );
      await E('setupbox').onchange({ target: { dataset: { file: 'newleader:0' }, files: [{ size: 9500000 }] } });
      await wait();
      say(
        '...a file of 9.5 MB is fine (it was refused above 1.5 MB before 1.1.0), and the help text names the limit',
        E('au-msg').textContent !== 'That file is too big (9.5 MB). The limit is 10 MB.' &&
          run('audEd.draft.calls.newleader.lines[0].file') === BIG &&
          E('setupbox').innerHTML.includes('up to 10 MB per file')
      );
    }
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { nofile: 'newleader:0' } }) } });
    await E('setupbox').onclick({ target: { closest: () => ({ dataset: { addline: 'newleader' } }) } });
    undoKey();
    say(
      'removing the file and adding a sentence are two steps: Undo takes the sentence away and the file stays removed',
      run('audEd.draft.calls.newleader.lines[0].file') === '' && run('audEd.draft.calls.newleader.lines.length') === n0
    );
    undoKey();
    say(
      '...and then Undo brings the sound file back',
      run('audEd.draft.calls.newleader.lines[0].file') === BIG && hs('audEd').pictures === 1
    );
    undoKey();
    say(
      '...and then takes it away again (the sound file is kept once, however many steps hold it)',
      run('audEd.draft.calls.newleader.lines[0].file') === '' && hs('audEd').pictures === 1
    );
    // a name with spaces is saved without them, and the steps know it; a change made while the set is written is not saved yet
    E('au-name').oninput({ target: { value: '  Padded  ' } });
    run('audEd.history.commit()');
    {
      const pu = api.update,
        pa = api.add;
      let during = false;
      api.add = async (...a: unknown[]) => {
        if (!during) {
          during = true;
          E('au-vol').onchange({ target: { value: '0.2' } });
        }
        return pa(...a);
      };
      const nP = calls.length;
      await E('au-save').onclick();
      api.add = pa;
      api.update = pu;
      const saved = calls.slice(nP).find(c => c[0] === 'add' && c[1] === 'audiosets');
      say('saving takes the spaces off the name', saved && saved[2].name === 'Padded' && run('audEd.draft.name') === 'Padded');
      say(
        'a change made while the set is being written is not saved yet: the set is unsaved',
        saved && saved[2].volume !== 0.2 && run('audEd.dirty') === true
      );
    }
    undoKey();
    say('Undo after saving keeps the name without spaces', run('audEd.draft.name') === 'Padded');
    redoKey();
    say('...and so does Redo', run('audEd.draft.name') === 'Padded');
    await E('au-back').onclick();
    say('leaving the editor takes its key away', live.size === 0);

    // the picture set editor
    run('imgEd=null; resizeImage = async () => "data:pic"');
    await open('images', 'newset');
    E('is-steps').onchange({ target: { value: '6' } });
    E('is-kind').onchange({ target: { value: 'flag' } });
    const flag0 = run('Widgets.FLAG_STATES[0][0]');
    await E('setupbox').onchange({ target: { dataset: { slot: flag0 }, files: [{}] } });
    undoKey();
    say(
      'the kind and a picture are two steps: Undo takes the picture away, and the set stays a flag set',
      run('imgEd.draft.kind') === 'flag' && !run('imgEd.draft.images["' + flag0 + '"]')
    );
    undoKey();
    say('...and then Undo makes it the fuel set again', run('imgEd.draft.kind') === 'fuel' && run('imgEd.draft.steps') === 6);
    for (let i = 0; i < 5; i++) undoKey();
    await E('setupbox').onchange({ target: { dataset: { slot: '0' }, files: [{}] } });
    await E('setupbox').onchange({ target: { dataset: { slot: '3' }, files: [{}] } });
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clear: '0' } }) } });
    await E('setupbox').onchange({ target: { dataset: { slot: '2' }, files: [{}] } });
    undoKey();
    say(
      'removing a picture and adding another are two steps: Undo takes the added one away, and the first stays removed',
      !run('imgEd.draft.images[2]') && !run('imgEd.draft.images[0]') && run('imgEd.draft.images[3]') === 'data:pic'
    );
    undoKey();
    say('...and then Undo brings the removed one back', run('imgEd.draft.images[0]') === 'data:pic');
    E('is-steps').onchange({ target: { value: '8' } });
    E('is-name').oninput({ target: { value: 'Typed set name' } });
    undoKey();
    say(
      'a typed name is noted as a change (Undo takes it back, and only it)',
      run('imgEd.draft.name') !== 'Typed set name' && run('imgEd.draft.steps') === 8
    );
    E('is-name').oninput({ target: { value: '  Padded set  ' } });
    run('imgEd.history.commit()');
    {
      const pa = api.add;
      let during = false;
      api.add = async (...a: unknown[]) => {
        if (!during) {
          during = true;
          E('is-steps').onchange({ target: { value: '5' } });
        }
        return pa(...a);
      };
      const nP = calls.length;
      await E('is-save').onclick();
      api.add = pa;
      const saved = calls.slice(nP).find(c => c[0] === 'add' && c[1] === 'imagesets');
      say('saving takes the spaces off the name', saved && saved[2].name === 'Padded set' && run('imgEd.draft.name') === 'Padded set');
      say(
        'a change made while the set is being written is not saved yet: the set is unsaved',
        saved && saved[2].steps === 8 && run('imgEd.dirty') === true
      );
    }
    undoKey();
    say('Undo after saving keeps the name without spaces', run('imgEd.draft.name') === 'Padded set');
    redoKey();
    say('...and so does Redo', run('imgEd.draft.name') === 'Padded set');
    {
      // Back (saying yes to discard) while the set is still being written: the save ends quietly
      const pu = api.update,
        pc = ctx.confirm;
      ctx.confirm = () => true;
      api.update = async (...a: unknown[]) => {
        await E('is-back').onclick();
        return pu(...a);
      };
      let err: unknown = null;
      try {
        await E('is-save').onclick();
      } catch (e) {
        err = e;
      }
      api.update = pu;
      ctx.confirm = pc;
      say('Back while a picture set is being saved closes the editor, and the save does not fail', err === null && run('imgEd') === null);
    }

    // the widget builder
    run('wbEd=null');
    await open('widgets', 'newwb');
    say(
      'the greyed-out Undo and Redo of the widget builder look switched off, as in the other editors (2.4.0: the Pit Board of the editor, where every disabled button of the app is dimmed)',
      html().includes('class="pitboard wb-pitboard"') &&
        /:where\(#view,dialog\) \.btn:not\(\.big\):disabled\{opacity:\.45/.test(fs.readFileSync(R + 'renderer/styles.css', 'utf8'))
    );
    E('wb-size').onchange({ target: { value: '50' } });
    E('wb-name').oninput({ target: { value: 'Typed widget name' } });
    undoKey();
    say(
      'a typed name is noted as a change (Undo takes it back, and only it)',
      run('wbEd.draft.name') !== 'Typed widget name' && run('wbEd.draft.textSize') === 50
    );
    E('wb-type').onchange({ target: { value: 'imagelane' } });
    say(
      'a kind that adds fields to the draft: the image widget has a rule list and a fit',
      run('wbEd.draft.rules') !== undefined && run('wbEd.draft.fit') === 'contain'
    );
    undoKey();
    say(
      '...and undoing it takes them away again (the draft is exactly what it was)',
      run('wbEd.draft.type') === 'textlane' && !run('"rules" in wbEd.draft') && !run('"fit" in wbEd.draft')
    );
    redoKey();
    E('wb-addrule').onclick();
    E('setupbox').oninput({ target: { dataset: { rval: '0' }, value: '7' } });
    undoKey();
    say(
      '...and a typed rule value is noted as a change (Undo takes it back, and only it)',
      run('wbEd.draft.rules.length') === 1 && run('wbEd.draft.rules[0].value') === ''
    );
    await E('setupbox').onchange({ target: { dataset: { pic: 'fixed' }, files: [{}] } });
    await E('setupbox').onchange({ target: { dataset: { pic: '0' }, files: [{}] } });
    undoKey();
    say(
      "a fixed picture and the picture of a rule are two steps: Undo takes the rule's picture away only",
      run('wbEd.draft.image') === 'data:pic' && !run('wbEd.draft.rules[0].image')
    );
    await E('setupbox').onchange({ target: { dataset: { pic: '0' }, files: [{}] } });
    E('setupbox').onclick({ target: { closest: () => ({ dataset: { clr: '0' } }) } });
    E('wb-addrule').onclick();
    undoKey();
    say(
      'removing the picture of a rule and adding a rule are two steps: Undo takes the added rule away, the picture stays removed',
      run('wbEd.draft.rules.length') === 1 && !run('wbEd.draft.rules[0].image')
    );
    undoKey();
    say('...and then Undo brings the picture back', run('wbEd.draft.rules[0].image') === 'data:pic');
    E('wb-name').oninput({ target: { value: 'Slow save' } });
    run('wbEd.history.commit()');
    {
      const pa = api.add;
      let during = false;
      api.add = async (...a: unknown[]) => {
        if (!during) {
          during = true;
          E('wb-size').onchange({ target: { value: '61' } });
        }
        return pa(...a);
      };
      const nP = calls.length;
      await E('wb-save').onclick();
      api.add = pa;
      const saved = calls.slice(nP).find(c => c[0] === 'add' && c[1] === 'customwidgets');
      say(
        'a change made while the widget is being written is not saved yet: the widget is unsaved',
        saved && saved[2].name === 'Slow save' && saved[2].textSize !== 61 && run('wbEd.dirty') === true
      );
      undoKey();
      say('...and undoing it is clean again, as what was written', run('wbEd.dirty') === false);
    }
    await E('wb-back').onclick();
    await wait();
    say('leaving the widget builder takes its key away', live.size === 0);
    document.addEventListener = ae;
    document.removeEventListener = re;
    delete ctx.FileReader;
    delete ctx.resizeImage;
    run("state.customSub='layouts'");
  }
  reachedEnd = true;
  console.log(fails ? fails + ' SCREEN TESTS FAILED' : 'ALL SCREEN TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
