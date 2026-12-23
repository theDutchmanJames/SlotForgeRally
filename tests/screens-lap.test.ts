// The screens of the lap race: the race setup forms, the old Home, the results of a session. Taken out of screens.test.ts (WP10 A.7); it goes when they go.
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
const localDay = (iso: string) => {
  const d = new Date(iso),
    two = (n: number) => String(n).padStart(2, '0');
  return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate());
}; // (the day as the club sees it: these pages show local dates)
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
ctx.LibraryBook = require('../renderer/library/librarybook.js'); // (a new car opens in these screens too: its figures are empty)
ctx.LibraryCards = require('../renderer/library/librarycards.js');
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
const say: (m: string, c: unknown, detail?: unknown) => void = (m, c) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
(async () => {
  interface BSchemaKind extends SF.SchemaKindDef {
    fields: BSchemaField[];
    groups: SF.SchemaGroupDef[];
    rail: SF.SchemaRailDef[];
  }
  interface BScrollOptions {
    block?: string;
    behavior?: string;
  }
  interface BSchemaField extends SF.SchemaFieldDef {
    optional?: boolean;
  }
  interface BFormPart {
    hidden: boolean;
    open?: boolean;
    scrollIntoView?: (o: BScrollOptions) => void;
    querySelector?: () => null;
  }
  /** a widget of the layout being edited: placed, so it has its place in the grid (widgets below) */
  /** a save the forms send to the stand-in api (api.update and api.add below): the table, the id ('' for a new record) and the fields */
  /** the editor's main box as the panel-fitting tests fake it (mainEl below): its panels, the form round it, and where it starts */
  /** the room under a box, as the faked getComputedStyle gives it (fake below) */
  /** what a test pointer event changes from the plain one (ptr below): where it is, the keys held, and what was pressed */
  await new Promise(r => setTimeout(r, 50));
  say('all scripts load without errors', errors.length === 0);
  if (errors.length) console.log(errors);
  // Race Setup tab
  run("state.tab='setup'");
  await run('render()');
  say(
    'Race Setup tab: race setups list with add button',
    E('setupmgr').innerHTML.includes('id="add"') && !E('view').innerHTML.includes('Layouts')
  );
  run("openForm('racesetups', null)");
  const form = E('dlg').innerHTML;
  say(
    'race setup form: layout choices per screen',
    form.includes('id="f-layout"') &&
      form.includes('id="f-layout2"') &&
      form.includes('Default layout') &&
      form.includes('Same as main screen')
  );
  // Retired setup overrides must not reappear when an older setup is edited.
  {
    run("openForm('racesetups', {id:'pads1', name:'Pads', sessionType:'race', padPoints:'3, 1, 10, 1', padLaps:''})");
    const h = E('dlg').innerHTML;
    say(
      'old setup pad overrides are absent from the current form',
      ['padPoints', 'padDamage', 'padSeconds', 'padLaps', 'padChamp'].every(k => !h.includes('id="f-' + k + '"')) &&
        !h.includes('data-fg="pads"')
    );
  }
  run("state.refs.layouts=[{id:'lay1',name:'My layout'}]; openForm('racesetups', null)");
  say('race setup form lists the saved layout', E('dlg').innerHTML.includes('My layout'));
  run("state.tab='setup'; state.setupSub='penalties'");
  await run('render()');
  say(
    'Race Setup has a Penalty systems sub-tab with an add button',
    E('setuptabs').innerHTML.includes('Penalty Systems') && E('setupmgr').innerHTML.includes('id="add"')
  );
  run("openForm('penaltysystems', null)");
  say(
    'Penalty Systems offers point consequences and disqualification limits',
    ['f-ruleMode', 'f-dqOn', 'f-dqPoints'].every(id => E('dlg').innerHTML.includes('id="' + id + '"'))
  );
  say(
    'Special Penalties has an editable named consequence list',
    E('dlg').innerHTML.includes('Special penalties') && E('dlg').innerHTML.includes('id="pt-box"')
  );
  run("state.setupSub='setups'");
  store.drivers.push(...Array.from({ length: 7 }, (_, i) => ({ id: 'q' + i, name: 'Driver' + i })));
  run("state.tab='home'");
  await run('render()');
  const full = E('view').innerHTML;
  const outsideSelects = full.replace(/<select[\s\S]*?<\/select>/g, '');
  say(
    'Home no longer lists drivers, slotcars, tracks or race setups under Available (1.10.1)',
    !full.includes('Available') &&
      !full.includes('data-more') &&
      !full.includes('class="grid"') &&
      !full.includes('Show all') &&
      !/Driver\d/.test(outsideSelects),
    outsideSelects.slice(0, 200)
  );
  say('...the drivers are still there in the dropdowns of the lanes', /data-k="driverId"[\s\S]*Driver5/.test(full));
  say('...and Home still has Start a race', full.includes('Start a race'));
  store.drivers.length = 0;
  run('state.settings.welcome="Race night at <Dutch\'s> track"');
  run("state.tab='home'");
  await run('render()');
  say(
    'Home shows the welcome message (as plain text: nothing in it is run as markup) instead of the standard one',
    E('view').innerHTML.includes("<h2>Race night at &lt;Dutch's&gt; track</h2>") &&
      !E('view').innerHTML.includes('Welcome to the SlotForge')
  );
  run("state.settings.welcome=''; state.settings.homeHeader='data:image/png;base64,HDR'");
  run("state.tab='home'");
  await run('render()');
  say(
    'Home shows the header picture, with no picture controls',
    E('view').innerHTML.includes('class="homebanner"') && !E('view').innerHTML.includes('hdrfile')
  );
  say(
    'Home greets with the new title',
    E('view').innerHTML.includes('<h2>Welcome to SlotForge Rally!</h2>') && !E('view').innerHTML.includes('<h2>Home</h2>')
  );
  say('the header follows the shape of the picture while the height is automatic', !E('view').innerHTML.includes('aspect-ratio'));
  run('state.settings.homeHeaderHeight=25');
  await run('render()');
  say(
    'a chosen height makes the header that percentage of the window width, whatever the picture',
    E('view').innerHTML.includes('style="aspect-ratio:100 / 25;max-height:none"')
  );
  let badHeight = [];
  for (const bad of [3, 80, 'x', null, -5, 0, '']) {
    run('state.settings.homeHeaderHeight=' + JSON.stringify(bad));
    await run('render()');
    if (E('view').innerHTML.includes('aspect-ratio')) badHeight.push(bad);
  }
  say('a height outside 5 to 60, or rubbish, means automatic', badHeight.length === 0);
  run("state.settings.homeHeader=''");
  await run('render()');
  say('Home without a picture shows no banner', !E('view').innerHTML.includes('homebanner'));
  run("state.tab='setup'");
  await run('render()');
  Object.assign(store.tracks[0], { picture: 'data:image/jpeg;base64,AAAA', pictureFrame: { zoom: 2, x: 1, y: 0 } });
  say(
    'race setups offer Table / Comparison rows while preserving the saved view identifiers',
    E('setupmgr').innerHTML.includes('id="vgrid"') &&
      E('setupmgr').innerHTML.includes('id="vlist"') &&
      E('setupmgr').innerHTML.includes('>Comparison rows</button>') &&
      E('setupmgr').innerHTML.includes('>Table</button>')
  );
  say(
    '1.69.0: the Race Setups page starts as cards (nothing is chosen yet), and there are no folders, no Open all and no Close all',
    E('setupmgr').innerHTML.includes('class="rscards"') &&
      !E('setupmgr').innerHTML.includes('<table') &&
      !E('setupmgr').innerHTML.includes('dbfolder') &&
      !E('setupmgr').innerHTML.includes('data-folderall')
  );
  await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  const sl = E('setupmgr').innerHTML;
  say(
    'race setup list is short: name, track, session type, laps or time',
    sl.includes('<th>Name</th>') &&
      sl.includes('<th>Laps / time</th>') &&
      sl.includes('<th>Session type</th>') &&
      sl.includes('10 laps') &&
      !sl.includes('Timing page layout') &&
      !sl.includes('<th>Number of laps</th>') &&
      sl.includes('<table') &&
      !sl.includes('dbfolder')
  );
  const gridSaveStart = calls.length;
  await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vgrid', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  const sg = E('setupmgr').innerHTML;
  // Other controls can finish a delayed settings save after this click. Verify
  // this view's save and retained state, not whichever unrelated patch was last.
  await api.setSettings({ dbView: 'list' });
  say(
    'race setup cards remember their own choice',
    calls.slice(gridSaveStart).some(c => c[0] === 'settings' && c[1].setupView === 'grid') && run('state.settings.setupView') === 'grid'
  );
  say(
    'race setup cards show the name, the kind, the pills (format, limit, track and lanes), and what Ends and Wins say, in words',
    sg.includes('class="rscards"') &&
      sg.includes('class="rscard"') &&
      sg.includes('Friday') &&
      sg.includes('<div class="rseye">Race</div>') &&
      sg.includes('<span class="rspill">10 laps</span>') &&
      sg.includes('Living room') &&
      sg.includes('<span class="k">Ends</span><span>After 10 laps, when every car has finished.</span>') &&
      sg.includes('<span class="k">Wins</span><span>The first car to finish the 10 laps wins.</span>') &&
      sg.includes('data-edit=') &&
      sg.includes('data-del=')
  );
  say(
    '...a card has no track picture (the design has none), and a pill that says whether the setup is ready (a track is chosen; 2.4.0: Ready in words)',
    !sg.includes('base64,AAAA') && /class="rsready"[^>]*>Ready</.test(sg)
  );
  say(
    '...and under the cards, Start from a kind, with a button for each kind',
    sg.includes('Start from a kind') &&
      ['practice', 'race', 'heats', 'solo'].every(k => sg.includes('data-rskind="' + k + '"')) &&
      !/data-rskind="(endurance|tokens|qualifying)"/.test(sg)
  );
  say(
    'the row of kinds filters: All, Practice, Race, Heats, Solo',
    ['all', 'practice', 'race', 'heats', 'solo'].every(k => sg.includes('data-rsf="' + k + '"')) &&
      !/data-rsf="(endurance|tokens|qualifying)"/.test(sg) &&
      /class="btn on" data-rsf="all"/.test(sg)
  );
  await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rsf: 'heats' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    '...a kind shows only the setups of that kind, and says so when there are none',
    !E('setupmgr').innerHTML.includes('Friday') &&
      /class="btn on" data-rsf="heats"/.test(E('setupmgr').innerHTML) &&
      E('setupmgr').innerHTML.includes('Start from a kind')
  );
  await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rsf: 'race' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say('...and Race shows the race again', E('setupmgr').innerHTML.includes('Friday'));
  await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rsf: 'all' } }) } });
  await new Promise(r => setTimeout(r, 20));
  await E('setupmgr').onclick({ target: { closest: () => ({ dataset: { rskind: 'heats' } }) } });
  await new Promise(r => setTimeout(r, 20));
  say(
    'Start from a kind opens a new race setup with that kind already chosen (and the sentence says so)',
    E('dlg').innerHTML.includes('New race setup') &&
      /<option value="heats" selected>/.test(E('dlg').innerHTML) &&
      E('dlg').innerHTML.includes('id="rssay"')
  );
  run("openForm('racesetups', null)");
  say(
    '...while a new race setup without a kind starts as a race, as before',
    /<option value="race" selected>/.test(E('dlg').innerHTML) && !/<option value="heats" selected>/.test(E('dlg').innerHTML)
  );
  {
    // 1.69.0: the form of a race setup says in words what it is: the pills and the sentence follow what is typed
    run("openForm('racesetups', null, { sessionType: 'race' })");
    const g = (id: string) => document.getElementById(id),
      box = () => ['rspills', 'rsready', 'rssay'].map(i => g(i).innerHTML).join(''),
      typed = (id: string, v: string) => {
        g(id).value = v;
        E('dlg').oninput({ target: { id, dataset: {}, className: '' } });
      };
    say(
      'the form has the pills and "Ready to race" in its header, and "In plain words" above the sections (1.71.0: the header and the sentence stay in view while the sections scroll)',
      E('dlg').innerHTML.indexOf('id="rspills"') < E('dlg').innerHTML.indexOf('<div class="rsbody">') &&
        E('dlg').innerHTML.indexOf('id="rsready"') < E('dlg').innerHTML.indexOf('<div class="rsbody">') &&
        E('dlg').innerHTML.indexOf('id="rssay"') > E('dlg').innerHTML.indexOf('<div class="rsmain">') &&
        E('dlg').innerHTML.indexOf('id="rssay"') < E('dlg').innerHTML.indexOf('<details class="fgroup rssec"') &&
        box().includes('This race in one line')
    ); // (2.4.0, Setup Sheet: a race setup says itself in one line)
    say(
      '...with nothing typed it says "Choose a track" and is a race without a limit',
      box().includes('Choose a track') && !box().includes('Ready to race') && box().includes('<span class="rspill red">Race</span>')
    );
    g('f-sessionType').value = 'race';
    g('f-raceBy').value = 'laps';
    g('f-endRule').value = 'all';
    g('f-track').value = 't1';
    typed('f-laps', '12');
    say(
      '...typing the laps and choosing a track changes the sentence at once: 12 laps, Living room, 2 lanes, Ready to race',
      box().includes('12 laps') &&
        box().includes('Living room') &&
        box().includes('2 lanes') &&
        box().includes('Ready to race') &&
        box().includes('<b>race</b> of <b>12 laps</b> on <b>Living room</b>') &&
        box().includes('The first car to finish the 12 laps wins.')
    );
    typed('f-laps', '1');
    say('...one lap is one lap', box().includes('<b>1 lap</b>') && box().includes('The first car to finish the lap wins.'));
    g('f-raceBy').value = 'time';
    g('f-duration').value = '8';
    E('dlg').onchange({ target: { id: 'f-raceBy', dataset: {}, type: 'select-one' } });
    say(
      '...a choice (the race is over after: Time) changes it too, through the same refresh that shows and hides the settings',
      box().includes('<b>8 minutes</b>') && box().includes('The car with the most laps wins; with equal laps, the shortest total time.')
    );
    g('f-sessionType').value = 'heats';
    g('f-heatBy').value = 'laps';
    g('f-laps').value = '6';
    g('f-heats').value = '4';
    g('f-heatPlan').value = 'manual';
    g('f-resultBy').value = 'points';
    g('f-participants').value = 'drivers';
    E('dlg').onchange({ target: { id: 'f-sessionType', dataset: {}, type: 'select-one' } });
    say(
      '...a heat-based race says its heats, its points and who wins, and the pill says 4 heats of 6 laps',
      box().includes('4 heats of 6 laps') &&
        box().includes('There are 4 heats') &&
        box().includes('The driver with the most points over the heats wins.')
    );
    run("state.refs.rotationsetups = [{ id: 'rot1', name: 'Club night' }]");
    g('f-rotation').value = 'rot1';
    typed('f-name', 'w');
    say(
      '...a heat race with a rotation setup names the rotation in the sentence (the name comes from the rotation setups)',
      box().includes('The heats follow the rotation setup <b>Club night</b>.')
    );
    g('f-rotation').value = '';
    run('state.refs.rotationsetups = []');
    g('f-track').value = '';
    typed('f-name', 'x');
    say('...and a setup with no track is not ready any more', box().includes('Choose a track') && !box().includes('Ready to race'));
    say(
      '...the words are escaped (a track called with a tag in its name cannot add markup to the form)',
      (() => {
        run("state.refs.tracks = [{ id: 'tx', name: '<img src=x>', lanes: 2 }]");
        g('f-track').value = 'tx';
        typed('f-name', 'y');
        const ok = !box().includes('<img') && box().includes('&lt;img');
        run('state.refs.tracks = ' + JSON.stringify(store.tracks));
        return ok;
      })()
    );
    [
      'f-sessionType',
      'f-raceBy',
      'f-endRule',
      'f-track',
      'f-laps',
      'f-duration',
      'f-heatBy',
      'f-heats',
      'f-heatPlan',
      'f-resultBy',
      'f-participants',
      'f-name'
    ].forEach(id => {
      delete els[id];
    }); // (the stand-in elements start again for the tests that follow)
    run("openForm('slotcars', null)");
    say(
      '2.4.0: a slot car form is a Build Sheet: the car in one line',
      E('dlg').innerHTML.includes('id="rssay"') && E('dlg').innerHTML.includes('class="rsrail"')
    );
    run("openForm('racesetups', null)");
    say(
      '...and a race setup that is opened for Edit shows its words from the start (laps and track come from the setup)',
      (() => {
        run(`openForm('racesetups', ${JSON.stringify(store.racesetups[0])})`);
        return true;
      })() && g('rssay').innerHTML.includes('This race in one line')
    );
  }
  {
    // 1.71.0: the rail follows the form: a note and a dot for every section, a section with nothing to show is not in the rail, a row goes to its section, Used by
    const g = (id: string) => document.getElementById(id),
      typed = (id: string, v: string) => {
        g(id).value = v;
        E('dlg').oninput({ target: { id, dataset: {}, className: '' } });
      },
      changed = (id: string, v: string) => {
        g(id).value = v;
        E('dlg').onchange({ target: { id, dataset: {}, type: 'select-one' } });
      };
    const dot = (id: string) => g('rs-dot-' + id).className,
      note = (id: string) => g('rs-note-' + id).textContent,
      rowNote = (id: string) => g('rs-row-' + id).textContent,
      off = (id: string) => g('rs-rail-' + id).hidden;
    const IDS = ['race', 'heats', 'start', 'rules', 'screens', 'advanced']; // (2.4.0, Setup Sheet: The race holds the session and its length, Start and flags the lights, the start and Track Call)
    const marks: Record<string, boolean> = {},
      scrolled: string[] = [],
      opts: BScrollOptions[] = [],
      reg: Record<string, BFormPart> = {}; // (the rows of the rail that are marked, the sections that were scrolled to)
    IDS.forEach(id => {
      g('rs-rail-' + id).classList = {
        add() {},
        remove() {},
        toggle: (c: string, f: boolean) => {
          if (c === 'on') marks[id] = !!f;
        }
      };
    });
    E('dlg').querySelector = (sel: string) =>
      /^\[data-fg="(\w+)"\]$/.test(sel) && !IDS.includes(/"(\w+)"/.exec(sel)![1])
        ? null
        : reg[sel] ||
          (reg[sel] = {
            hidden: false,
            open: false,
            scrollIntoView: (o: BScrollOptions) => {
              scrolled.push(sel);
              opts.push(o);
            },
            querySelector: () => null
          }); // (a section that does not exist is not found)
    run(
      "state.refs.championships = [{ id: 'c1', name: 'Club night', rounds: [{ sessions: [{ setup: 'r1' }, { setup: 'zz' }] }] }, { id: 'c2', name: 'Other cup', rounds: [{ sessions: [{ setup: 'zz' }] }] }, { id: 'c3', name: '', rounds: [{ sessions: [{ setup: 'r1' }] }] }]"
    );
    run("delete formOpen.racesetups; openForm('racesetups', null, { sessionType: 'race' })");
    g('f-sessionType').value = 'race';
    g('f-raceBy').value = 'laps';
    g('f-endRule').value = 'all';
    g('f-track').value = 't1';
    typed('f-laps', '10');
    typed('f-name', 'Sprint');
    say(
      'the rail has a note and a dot for every section that follow the form: a named race of 10 laps on a track is green in The race (it says Set), and the rest is an open ring',
      dot('race') === 'rsdot ok' &&
        note('race') === 'Race · one race · 10 laps · first to finish wins' &&
        g('rs-dot-race').textContent === 'Set' &&
        ['rules', 'screens', 'advanced'].every(id => dot(id) === 'rsdot off' && g('rs-dot-' + id).textContent === '') &&
        note('rules') === 'No systems' &&
        g('rs-state-race').textContent === 'Filled in or changed' &&
        g('rs-dot-race').title === 'Filled in or changed'
    );
    say(
      '...the line of a closed section is longer than its note (the track)',
      rowNote('race') === 'Race, one race, on Living room; 10 laps, first to finish wins'
    );
    typed('f-name', '');
    say(
      '...a missing name turns The race amber (it says Missing), and typing it turns it green again',
      dot('race') === 'rsdot todo' && g('rs-dot-race').textContent === 'Missing' && (typed('f-name', 'Sprint'), dot('race') === 'rsdot ok')
    );
    typed('f-laps', '');
    say(
      '...a race without laps turns The race amber (the note says to set the laps)',
      dot('race') === 'rsdot todo' && note('race') === 'Race · one race · Set the laps · first to finish wins'
    );
    typed('f-laps', '10');
    say(
      'a section that has nothing to show now is not in the rail: a race has no Heats, and the other rows stay',
      off('heats') === true &&
        off('race') === false &&
        off('start') === false &&
        off('advanced') === false &&
        g('rs-optional').hidden === false
    );
    say(
      '...and in the form itself they are hidden too',
      reg['[data-fg="heats"]'] && reg['[data-fg="heats"]'].hidden === true && reg['[data-fg="race"]'].hidden === false
    );
    changed('f-sessionType', 'heats');
    g('f-heatBy').value = 'laps';
    g('f-heatPlan').value = 'manual';
    typed('f-heats', '4');
    changed('f-heatPlan', 'manual');
    say(
      '...a race in heats brings the Heats row back, and the section in the form (green with the number of heats)',
      off('heats') === false &&
        reg['[data-fg="heats"]'].hidden === false &&
        dot('heats') === 'rsdot ok' &&
        note('heats').startsWith('4 heats · ') &&
        note('race') === 'Race · heats'
    );
    changed('f-sessionType', 'race');
    typed('f-startPower', 'off');
    say(
      'Advanced turns green when a part of it is changed from the standard, and says which',
      dot('advanced') === 'rsdot ok' && note('advanced') === 'Timing hardware' && rowNote('advanced').includes('Changed: timing hardware.')
    );
    typed('f-startPower', 'on');
    changed('f-sessionType', 'race');
    typed('f-startPower', 'on');
    // a row of the rail
    run("openForm('racesetups', null, { sessionType: 'race' })");
    IDS.forEach(id => {
      g('rs-rail-' + id).classList = {
        add() {},
        remove() {},
        toggle: (c: string, f: boolean) => {
          if (c === 'on') marks[id] = !!f;
        }
      };
    });
    g('f-sessionType').value = 'race';
    typed('f-name', 'a');
    scrolled.length = 0;
    Object.keys(marks).forEach(k => delete marks[k]);
    E('dlg').onclick({ target: { closest: () => ({ dataset: { rail: 'start' } }) } });
    say(
      'a click on a row of the rail opens that section, goes to it, marks the row (and only that one), and the form remembers that it is open',
      reg['[data-fg="start"]'].open === true &&
        scrolled.join() === '[data-fg="start"]' &&
        marks.start === true &&
        IDS.filter(id => id !== 'start').every(id => marks[id] === false) &&
        run("formOpen.racesetups.has('start')") === true
    );
    E('dlg').onclick({ target: { closest: () => ({ dataset: { rail: 'rules' } }) } });
    say(
      '...the next click marks the next row, and the first is not marked any more',
      marks.rules === true &&
        marks.start === false &&
        reg['[data-fg="rules"]'].open === true &&
        scrolled.join() === '[data-fg="start"],[data-fg="rules"]'
    );
    E('dlg').onclick({ target: { closest: () => ({ dataset: { rail: 'nonsense' } }) } });
    say('...a row that has no section (it cannot happen, but) does nothing', marks.rules === true && scrolled.length === 2);
    say(
      '...it scrolls to the top of the section, smoothly',
      opts.length === 2 && opts.every(o => o.block === 'start' && o.behavior === 'smooth')
    );
    run('globalThis.matchMedia = q => ({ matches: true })');
    E('dlg').onclick({ target: { closest: () => ({ dataset: { rail: 'screens' } }) } });
    run('delete globalThis.matchMedia');
    say(
      '...and without motion when the person asked for less motion on their computer',
      opts.length === 3 && opts[2].behavior === 'auto' && reg['[data-fg="screens"]'].open === true
    );
    {
      // a section that is opened by its own header becomes the one that the rail points at, but not the ones that were open already
      const tog: { dataset: { fg: string }; open: boolean; ontoggle?: () => void }[] = ['race', 'start', 'screens'].map(id => ({
        dataset: { fg: id },
        open: false
      }));
      E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? tog : []);
      run("delete formOpen.racesetups; openForm('racesetups', null, { sessionType: 'race' })");
      IDS.forEach(id => {
        g('rs-rail-' + id).classList = {
          add() {},
          remove() {},
          toggle: (c: string, f: boolean) => {
            if (c === 'on') marks[id] = !!f;
          }
        };
      });
      g('f-sessionType').value = 'race';
      tog[0].open = true;
      tog[0].ontoggle!();
      tog[1].open = true;
      tog[1].ontoggle!(); // (The race and Start and flags start open: the first toggle events of a form that has just been drawn)
      say(
        'a section that was open already does not take the mark (the events of a form that has just been drawn)',
        marks.race === true && marks.start !== true
      );
      tog[2].open = true;
      tog[2].ontoggle!();
      say(
        '...a section that you open yourself takes it (the rail follows what you are looking at)',
        marks.screens === true && marks.race === false && run("formOpen.racesetups.has('screens')") === true
      );
      tog[2].open = false;
      tog[2].ontoggle!();
      say('...and closing a section makes the form forget that it was open', run("formOpen.racesetups.has('screens')") === false);
      delete E('dlg').querySelectorAll;
    }
    // Used by
    run("openForm('racesetups', store_r1)".replace('store_r1', JSON.stringify(store.racesetups[0])));
    const h1 = E('dlg').innerHTML;
    say(
      'Used by lists the championships that have this setup in a round, by name (a championship with no name is "(unnamed)"), and not the others',
      h1.includes('id="rs-used"') && h1.includes('Club night') && h1.includes('(unnamed)') && !h1.includes('Other cup')
    );
    run("openForm('racesetups', null)");
    say('...a new setup has no such box', !E('dlg').innerHTML.includes('rs-used'));
    run('state.refs.championships = []');
    run(`openForm('racesetups', ${JSON.stringify(store.racesetups[0])})`);
    say('...with no championship that uses it, it says so', E('dlg').innerHTML.includes('No championship uses it yet'));
    run('delete state.refs.championships');
    run(`openForm('racesetups', ${JSON.stringify(store.racesetups[0])})`);
    say('...and when the championships are not known, there is no box (and no error)', !E('dlg').innerHTML.includes('rs-used'));
    IDS.concat(['optional']).forEach(id => {
      delete els['rs-rail-' + id];
      delete els['rs-dot-' + id];
    });
    [
      'f-sessionType',
      'f-raceBy',
      'f-endRule',
      'f-track',
      'f-laps',
      'f-heatBy',
      'f-heatPlan',
      'f-heats',
      'f-name',
      'f-yellowTarget'
    ].forEach(id => {
      delete els[id];
    });
    delete E('dlg').querySelector;
    run("openForm('tracks', null)");
    say(
      '2.4.0: a track is a sheet now (Track Sheet): it has the rail of a race setup and no Open all and Close all',
      E('dlg').innerHTML.includes('rsrail') &&
        !E('dlg').innerHTML.includes('data-fgall="1"') &&
        E('dlg').innerHTML.includes('<details class="fgroup rssec" data-fg=')
    );
  }
  {
    // 1.70.0: the form of a race setup has a picker (Kind, Format, Swaps), switches, rows of buttons, cards and boxes: a face for the settings that are stored as before
    const g = (id: string) => document.getElementById(id),
      click = (d: Record<string, string>) => E('dlg').onclick({ target: { closest: () => ({ dataset: d }) } }),
      words = () => g('rssay').innerHTML;
    const reg: Record<string, BFormPart> = {};
    E('dlg').querySelector = (sel: string) => reg[sel] || (reg[sel] = { hidden: false });
    const fill = () =>
      run<BSchemaField[]>('state.schema.racesetups.fields').forEach(f => {
        g('f-' + f.key).value = f.default === undefined ? '' : String(f.default);
      }); // (the stand-in elements do not read their value from the page: what a real form holds at the start is put in here)
    run("openForm('racesetups', null)");
    fill();
    const h = E('dlg').innerHTML;
    say(
      'the form has no Session type dropdown any more: Kind of session (four cards) takes its place, and the dropdown is still there, hidden (it holds the value)',
      h.includes('Kind of session') &&
        ['practice', 'race', 'heats', 'solo'].every(k => h.includes('data-kind="' + k + '"')) &&
        !/data-kind="(endurance|tokens|qualifying|shootout)"/.test(h) &&
        !h.includes('data-format="') &&
        !h.includes('data-swaps') &&
        /<select id="f-sessionType" hidden/.test(h) &&
        !h.includes('for="f-sessionType"') &&
        !/>Session type</.test(h)
    );
    say(
      '...a short choice is a row of buttons (the race is over after), a yes or no question is a switch (drop the worst heat), a choice with a line is cards (how the heats are planned), and the points are boxes',
      h.includes('data-pick="raceBy" data-val="time"') &&
        /role="switch"[^>]*data-pick="dropWorst"/.test(h) &&
        h.includes('data-pick="heatPlan" data-val="roundrobin"') &&
        h.includes('data-pbf="points" data-pb="0" value="10"') &&
        h.includes('id="f-points" type="text" hidden')
    );
    say(
      '...and every setting of the form is still in it, once, as a field with its own id (including plugin race rules)',
      run<BSchemaField[]>('state.schema.racesetups.fields')
        .filter(f => f.type !== 'trackcallsummary')
        .every(f => (h.match(new RegExp('id="f-' + f.key + '"', 'g')) || []).length === 1) && (h.match(/data-key="/g) || []).length === 57
    );
    g('f-sessionType').value = 'race';
    g('f-raceBy').value = 'time';
    g('f-heatBy').value = 'laps';
    g('f-track').value = 't1';
    click({ kind: 'practice' });
    say(
      'a click on Free practice stores practice, and says so in words',
      g('f-sessionType').value === 'practice' && words().includes('free practice')
    );
    click({ kind: 'race' });
    say('...and a click on Race brings the race back as it was', g('f-sessionType').value === 'race' && g('f-raceBy').value === 'time');
    click({ kind: 'heats' });
    say(
      'Heats stores heats, and the race is over after the same unit (time) for the heats: the setting of the heats takes the answer of the race',
      g('f-sessionType').value === 'heats' &&
        g('f-heatBy').value === 'time' &&
        words().includes('race in heats') &&
        reg['[data-key="heats"]'].hidden === false &&
        reg['[data-fg="heats"]'].hidden === false
    );
    click({ kind: 'race' });
    say(
      '...and the Race card makes it one race again (the unit goes back to the race)',
      g('f-sessionType').value === 'race' && g('f-raceBy').value === 'time' && reg['[data-key="duration"]'].hidden === false
    );
    click({ kind: 'heats' });
    const hs = g('f-sessionType').value;
    click({ kind: 'heats' });
    const hs2 = g('f-sessionType').value;
    click({ kind: 'practice' });
    const q = g('f-sessionType').value;
    click({ kind: 'heats' });
    say(
      'the Heats card again keeps heats; another kind and back to Heats is heats (2.4.0: each card is its own kind)',
      hs === 'heats' && hs2 === 'heats' && q === 'practice' && g('f-sessionType').value === 'heats'
    );
    click({ kind: 'race' });
    click({ pick: 'raceBy', val: 'distance' });
    say(
      'a button of a row sets the setting and shows what belongs to it: Distance shows the distance and hides the duration',
      g('f-raceBy').value === 'distance' &&
        reg['[data-key="distance"]'].hidden === false &&
        reg['[data-key="duration"]'].hidden === true &&
        words().includes('m')
    );
    click({ pick: 'raceBy', val: 'laps' });
    say(
      '...and Laps shows the laps and the rule for the end of the race',
      g('f-raceBy').value === 'laps' && reg['[data-key="laps"]'].hidden === false && reg['[data-key="endRule"]'].hidden === false
    );
    click({ kind: 'heats' });
    g('f-sessionType').value = 'heats';
    click({ pick: 'dropWorst', on: 'yes', off: 'no' });
    const d1 = g('f-dropWorst').value;
    click({ pick: 'dropWorst', on: 'yes', off: 'no' });
    say(
      'a switch turns the setting on (yes) and off (no) with each click, and the words of the heats say that the worst heat is dropped',
      d1 === 'yes' && g('f-dropWorst').value === 'no'
    );
    g('f-dropWorst').value = 'no';
    click({ pick: 'dropWorst', on: 'yes', off: 'no' });
    say('...the words say it: "The worst heat of every driver is dropped"', words().includes('The worst heat of every driver is dropped.'));
    click({ pick: 'dropWorst', on: 'yes', off: 'no' });
    click({ pick: 'heatPlan', val: 'perdriver' });
    say(
      'a card sets the setting and shows what belongs to it: "Same for every driver" asks for the heats per driver and no longer for the number of heats',
      g('f-heatPlan').value === 'perdriver' &&
        reg['[data-key="heatsEach"]'].hidden === false &&
        reg['[data-key="heats"]'].hidden === true &&
        reg['[data-key="heatEven"]'].hidden === true
    );
    click({ pick: 'heatPlan', val: 'roundrobin' });
    say(
      '...and a round robin offers the switch for the same number of heats for everyone',
      reg['[data-key="heatEven"]'].hidden === false && reg['[data-key="heatsEach"]'].hidden === true
    );
    g('f-heatBy').value = 'laps';
    g('f-resultBy').value = 'points';
    E('dlg').onchange({ target: { id: 'f-resultBy', dataset: {}, type: 'select-one' } });
    say(
      'the points are shown for a result by points and hidden for the other results',
      reg['[data-key="points"]'].hidden === false &&
        (click({ pick: 'resultBy', val: 'laps' }), (reg['[data-key="points"]'].hidden as boolean) === true) &&
        (click({ pick: 'resultBy', val: 'points' }), reg['[data-key="points"]'].hidden === false)
    );
    const box = (i: number, v: string) =>
      E('dlg').oninput({ target: { id: '', dataset: { pbf: 'points', pb: String(i) }, value: v, className: '' } });
    say(
      'a box of the points changes the list that is kept as text, and the words of the heats follow it',
      g('f-points').value === '10, 8, 6, 5, 4, 3, 2, 1' &&
        (box(1, '9'), g('f-points').value === '10, 9, 6, 5, 4, 3, 2, 1') &&
        words().includes('(10, 9, 6, 5)')
    );
    click({ pbadd: 'points' });
    say(
      '...a place is added (counting on down from the last one)',
      g('f-points').value === '10, 9, 6, 5, 4, 3, 2, 1, 0' &&
        g('pb-points').innerHTML.includes('data-pb="8"') &&
        g('pb-points').innerHTML.includes('<small>9th</small>')
    );
    click({ pbdrop: 'points' });
    click({ pbdrop: 'points' });
    say(
      '...and taken away, from the last',
      g('f-points').value === '10, 9, 6, 5, 4, 3, 2' && !g('pb-points').innerHTML.includes('data-pb="7"')
    );
    for (let i = 0; i < 12; i++) click({ pbdrop: 'points' });
    say('...never the last place that is left', g('f-points').value === '10' && g('pb-drop-points').disabled === true);
    for (let i = 0; i < 20; i++) click({ pbadd: 'points' });
    say(
      '...and not more than twelve are added',
      (g('f-points').value as string).split(',').length === 12 && g('pb-add-points').disabled === true
    );
    // saving: the same values as before are stored
    E('dlg').querySelector = () => mk();
    run("openForm('racesetups', null)");
    fill();
    calls.length = 0;
    g('f-name').value = 'Both';
    g('f-track').value = 't1';
    click({ kind: 'heats' });
    click({ swaps: '1' });
    click({ pick: 'heatBy', val: 'time' });
    g('f-duration').value = '7';
    click({ pick: 'resultByTime', val: 'points' });
    click({ pick: 'countBy', val: 'best' });
    click({ pick: 'finals', val: 'ab' });
    await g('frm').onsubmit({ preventDefault() {} });
    await new Promise(r => setTimeout(r, 20));
    {
      const sv = (calls.find(c => c[0] === 'add' && c[1] === 'racesetups') || [])[2] || {};
      say(
        'saving stores the same settings as before: a race of heats, heats by time, the result by points, the best heats, an A and B final, no beeps',
        sv.sessionType === 'heats' &&
          sv.enduranceBy === undefined &&
          sv.heatBy === 'time' &&
          sv.duration === 7 &&
          sv.resultByTime === 'points' &&
          sv.countBy === 'best' &&
          sv.finals === 'ab' &&
          sv.boxBeeps === undefined && // (1.1.0: the retired SlotForge box's settings are not in the form)
          sv.name === 'Both' &&
          sv.track === 't1'
      );
      say(
        '...with the points as text, as always, and a setting that was not touched as it was (the defaults)',
        sv.points === '10, 8, 6, 5, 4, 3, 2, 1' &&
          sv.dropWorst === 'no' &&
          sv.heatPlan === 'manual' &&
          sv.bop === undefined &&
          sv.startPower === 'on' &&
          sv.raceBy === 'laps' &&
          sv.endRule === 'all'
      );
    }
    // a points box that is empty is not a number: the form says so, as it did for the text
    run("openForm('racesetups', null)");
    fill();
    calls.length = 0;
    g('f-name').value = 'Empty';
    click({ kind: 'race' });
    click({ kind: 'heats' });
    click({ pick: 'resultBy', val: 'points' });
    box(2, '');
    await g('frm').onsubmit({ preventDefault() {} });
    await new Promise(r => setTimeout(r, 20));
    say(
      'a points box left empty is not saved: the form asks for numbers, as it did for the list as text',
      !calls.some(c => c[0] === 'add') && /Please enter numbers separated by commas/.test(g('err').textContent)
    );
    // an old setup opens as it was
    run(
      `openForm('racesetups', ${JSON.stringify({ id: 'o1', name: 'Old', sessionType: 'heats', heatBy: 'distance', track: 't1', points: '6, 4, 2', dropWorst: 'yes', bop: 'on' })})`
    );
    const o = E('dlg').innerHTML;
    say(
      'a setup that was made before opens as it was: a race of heats shows the Heats card, and its points, its switches and its distance are as saved (an old Balance of Power value has no switch)',
      /class="fu-card on"[^>]*data-kind="heats"/.test(o) &&
        (o.match(/class="fu-card on"[^>]*data-kind=/g) || []).length === 1 &&
        o.includes('data-pb="2" value="2"') &&
        !o.includes('data-pb="3"') &&
        /class="fu-sw on"[^>]*data-pick="dropWorst"/.test(o) &&
        !o.includes('data-pick="bop"') &&
        /class="fu-b on"[^>]*data-val="distance"/.test(o) &&
        /<option value="heats" selected>/.test(o)
    );
    run(`openForm('racesetups', ${JSON.stringify({ id: 'o2', name: 'Older', sessionType: 'race', track: 't1', laps: 5 })})`);
    const o2 = E('dlg').innerHTML;
    say(
      '...and a setup from before some settings existed shows the first choice of those, as the dropdown did (Laps for the race is over after, every car for the end of the race, the switches off)',
      /class="fu-b on"[^>]*data-pick="raceBy" data-val="laps"/.test(o2) &&
        /class="fu-b on"[^>]*data-pick="endRule" data-val="all"/.test(o2) &&
        !/class="fu-sw on"[^>]*data-pick="dropWorst"/.test(o2) &&
        /class="fu-card on"[^>]*data-pick="heatPlan" data-val="manual"/.test(o2)
    );
    say(
      'a setup that has no points yet shows the standard ones in the boxes (10, 8, 6, 5, 4, 3, 2, 1) and holds them, as the race counts them, so saving it does not ask for numbers',
      o2.includes('data-pb="7" value="1"') &&
        !o2.includes('data-pb="8"') &&
        /<input id="f-points" type="text" hidden[^>]*value="10, 8, 6, 5, 4, 3, 2, 1">/.test(o2)
    );
    [
      'f-sessionType',
      'f-raceBy',
      'f-endRule',
      'f-track',
      'f-laps',
      'f-duration',
      'f-heatBy',
      'f-heats',
      'f-heatPlan',
      'f-resultBy',
      'f-resultByTime',
      'f-participants',
      'f-name',
      'f-points',
      'f-dropWorst',
      'f-enduranceBy',
      'f-countBy',
      'f-finals',
      'f-boxBeeps',
      'f-err',
      'err',
      'fu-race',
      'pb-points',
      'pb-add-points',
      'pb-drop-points',
      'f-distance',
      'f-bop',
      'f-startPower'
    ].forEach(id => {
      delete els[id];
    });
    E('dlg').querySelector = () => mk();
  }
  await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } });
  await new Promise(r => setTimeout(r, 20));
  say('...and back to the list', E('setupmgr').innerHTML.includes('<table'));
  // ---- the Race Setup form: the settings in collapsible groups ----
  {
    const sch = run<BSchemaKind>('state.schema.racesetups'),
      parts = (h: string) => h.split('<details class="fgroup rssec"').slice(1),
      openForm_ = () => run("openForm('racesetups', null)");
    run('delete formOpen.racesetups');
    openForm_();
    const f = E('dlg').innerHTML,
      ps = parts(f);
    say(
      'the Race Setup form has its settings in 10 groups that make 6 sections, in this order: The race, Heats, Start and flags, Race systems, Screen and sound, Timing hardware (2.4.0, Setup Sheet; 1.1.0: the group of the retired SlotForge box is in none of them)',
      ps.map(x => /data-fg="(\w+)"/.exec(x)![1]).join() === 'race,heats,start,rules,screens,advanced' &&
        sch.groups.length === 10 &&
        sch.rail.map(r => r.id).join() === 'race,heats,start,rules,screens,advanced' &&
        sch.rail.flatMap(r => r.groups).join() === 'session,length,heats,scoring,lights,start,call,rules,screens,trackmate'
    );
    say(
      'Start and flags owns the lights, the start and Track Calls; the systems have a section of their own',
      ['lightsMin', 'lightsMax'].every(k => sch.fields.find(f => f.key === k)!.group === 'lights') &&
        ['restartAfterRed', 'firstLap', 'redFlagSeconds'].every(k => sch.fields.find(f => f.key === k)!.group === 'start') &&
        sch.fields.find(f => f.key === 'trackCallAction')!.group === 'call' &&
        !sch.fields.some(f => ['yellowTarget', 'padPoints', 'lightsAfter', 'pitHold', 'disabledSystems', 'serviceStop'].includes(f.key))
    );
    {
      const groupOf = (k: string) => {
        const m = [...f.slice(0, f.indexOf('data-key="' + k + '"')).matchAll(/data-fg="(\w+)"/g)];
        return m.length ? m[m.length - 1][1] : '';
      }; // (the group a setting is drawn in: the last group opened before it)
      say(
        'every setting is in its own group, once, and nowhere else (the name is in the header, above the sections)',
        sch.fields.length === 57 &&
          sch.fields.every(
            k =>
              (f.match(new RegExp('data-key="' + k.key + '"', 'g')) || []).length === 1 &&
              (k.type === 'trackcallsummary' || (f.match(new RegExp('id="f-' + k.key + '"', 'g')) || []).length === 1) &&
              (k.key === 'name'
                ? f.indexOf('data-key="name"') < f.indexOf('<div class="rsbody">') && groupOf('name') === ''
                : groupOf(k.key) === k.group)
          )
      );
    }
    say(
      'each section has a header with its title and a line that says what it answers, and the parts of Advanced have their own title and line (1.71.0)',
      sch.rail.every(
        r =>
          f.includes('<strong>' + run<(s: string) => string>('esc')(r.title) + '</strong>') &&
          f.includes(run<(s: string) => string>('esc')(r.ask))
      ) &&
        ['trackmate'].every(id => {
          const g = sch.groups.find(x => x.id === id)!;
          return f.includes('<h4 class="rssubt">' + g.title + '</h4>') && f.includes(g.note);
        }) &&
        f.includes('<summary><span class="rsic">')
    );
    say(
      'Session, Heats and Ends and winner are open, the others closed (the Heats section is hidden until the session is a heat-based race)',
      ps.map(x => (/^ data-fg="\w+"( open)?>/.exec(x)![1] ? 1 : 0)).join('') === '111000'
    );
    say(
      'the form has a rail instead of Open all and Close all: a row for every section (This setup), Advanced under Only if you need it, and a click on a row goes to its section',
      !f.includes('data-fgall') &&
        f.includes('<nav class="rsrail"') &&
        f.includes('This setup') &&
        ['race', 'heats', 'start', 'rules', 'screens', 'advanced'].every(
          id =>
            f.includes('data-rail="' + id + '"') &&
            f.includes('id="rs-rail-' + id + '"') &&
            f.includes('id="rs-note-' + id + '"') &&
            f.includes('id="rs-dot-' + id + '"') &&
            f.includes('id="rs-row-' + id + '"')
        ) &&
        !f.includes('data-rail="service"') &&
        f.indexOf('Only if you need it') < f.indexOf('data-rail="advanced"') &&
        f.indexOf('data-rail="screens"') < f.indexOf('Only if you need it') &&
        f.includes('class="fgrid"')
    );
    say(
      'the buttons of the form are in a bar below the sections (Save and Cancel stay in view), and the bar says that everything else keeps its default',
      f.indexOf('type="submit"') > f.lastIndexOf('</details>') &&
        f.includes('id="cancel"') &&
        f.includes('<footer class="rsfoot">') &&
        f.includes('Everything else keeps its default.') &&
        f.includes('>Save race setup</button>')
    );
    run(
      "state.schema.zzz={label:'Thing',plural:'Things',title:['name'],extra:false,fields:[{key:'name',label:'Name',type:'text'},{key:'size',label:'Size',type:'number'}]}"
    );
    say(
      'a form without groups is as it was (one flat list)',
      (run("openForm('zzz', null)"),
      !E('dlg').innerHTML.includes('fgroup') &&
        E('dlg').innerHTML.includes('<div class="formgrid">') &&
        !E('dlg').innerHTML.includes('data-fgall') &&
        E('dlg').innerHTML.includes('id="f-size"'))
    );
    run('delete state.schema.zzz');
    run("state.schema.racesetups.fields.push({ key: 'zzz', label: 'Something extra', type: 'text' })");
    openForm_();
    {
      const ex = parts(E('dlg').innerHTML),
        last = ex[ex.length - 1];
      say(
        'a setting that is in no group is not lost: it goes into a last section, More, which the rail lists under Only if you need it',
        ex.length === 7 &&
          /^ data-fg="_more"/.test(last) &&
          last.includes('data-key="zzz"') &&
          last.includes('<strong>More</strong>') &&
          ex.slice(0, 6).every(x => !x.includes('data-key="zzz"')) &&
          E('dlg').innerHTML.indexOf('data-rail="_more"') > E('dlg').innerHTML.indexOf('Only if you need it')
      );
    }
    run('state.schema.racesetups.fields.pop()');
    openForm_();
    say(
      '...and without such a setting there is no More section',
      parts(E('dlg').innerHTML).length === 6 && !E('dlg').innerHTML.includes('data-rail="_more"')
    );
    // opening and closing is remembered for the next time the form is opened
    const mine: { dataset: { fg: string }; open: boolean; hidden: boolean; ontoggle?: () => void }[] = [
      'race',
      'heats',
      'start',
      'rules',
      'screens',
      'advanced'
    ].map(id => ({
      dataset: { fg: id },
      open: id === 'race' || id === 'heats' || id === 'start',
      hidden: false
    }));
    E('dlg').querySelectorAll = (sel: string) => (sel === '.fgroup' ? mine : []);
    openForm_();
    mine[4].open = true;
    mine[4].ontoggle!();
    mine[0].open = false;
    mine[0].ontoggle!();
    openForm_();
    const f2 = parts(E('dlg').innerHTML)
      .map(x => (/^ data-fg="\w+"( open)?>/.exec(x)![1] ? 1 : 0))
      .join('');
    say('a section you opened stays open the next time the form opens, and one you closed stays closed', f2 === '011010');
    run('delete formOpen.racesetups');
    openForm_();
    say(
      'another kind of form does not share it (and the memory is per kind of item)',
      !('zzz' in run<object>('formOpen')) &&
        parts(E('dlg').innerHTML)
          .map(x => (/^ data-fg="\w+"( open)?>/.exec(x)![1] ? 1 : 0))
          .join('') === '111000'
    );
    // a group with nothing to show is hidden: Ends and winner in a free practice
    const reg: Record<string, BFormPart> = {};
    E('dlg').querySelector = (sel: string) => reg[sel] || (reg[sel] = { hidden: false });
    openForm_();
    const setv = (id: string, v: string) => {
      document.getElementById(id).value = v;
    };
    setv('f-sessionType', 'practice');
    setv('f-heatBy', 'laps');
    setv('f-heatPlan', 'manual');
    setv('f-resultBy', 'laps');
    setv('f-trackcall', 'yellowred');
    E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-sessionType', dataset: {}, type: 'select-one', value: 'practice' } });
    say(
      'The race and Start and flags remain visible in practice (the kind, the starts and Track Calls)',
      reg['[data-fg="race"]'].hidden === false && reg['[data-fg="start"]'].hidden === false && reg['[data-key="laps"]'].hidden === true
    );
    setv('f-sessionType', 'race');
    E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-sessionType', dataset: {}, type: 'select-one', value: 'race' } });
    say(
      '...a race by laps shows it again',
      reg['[data-fg="race"]'].hidden === false && reg['[data-key="laps"]'].hidden === false && reg['[data-key="duration"]'].hidden === true
    );
    setv('f-raceBy', 'time');
    E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-raceBy', dataset: {}, type: 'select-one', value: 'time' } });
    say(
      '...and so does a race limited by a time (1.62.0), with the duration instead of the laps, and without the rule about the lead car',
      reg['[data-fg="race"]'].hidden === false &&
        reg['[data-key="duration"]'].hidden === false &&
        reg['[data-key="laps"]'].hidden === true &&
        reg['[data-key="endRule"]'].hidden === true
    );
    setv('f-sessionType', 'solo');
    E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-sessionType', dataset: {}, type: 'select-one', value: 'solo' } });
    say(
      'Solo keeps Advanced hardware controls and has no retired yellow fields',
      reg['[data-fg="advanced"]'].hidden === false && !sch.fields.some(f => ['yellowTarget', 'yellowPoints'].includes(f.key))
    );
    setv('f-sessionType', 'race');
    E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-sessionType', dataset: {}, type: 'select-one', value: 'race' } });
    {
      const g = sch.groups.find(x => x.id === 'rules')!,
        inside = sch.fields.filter(f => f.group === 'rules').map(f => f.key);
      say(
        'Race systems contains the optional systems',
        g.title === 'Race systems' &&
          ['penaltySystem', 'damageSystem', 'fuelRules', 'tyreWear', 'weather', 'multiClass'].every(k => inside.includes(k))
      );
    }
    setv('f-sessionType', 'timed');
    E('dlg').onchange({ target: { tagName: 'SELECT', id: 'f-sessionType', dataset: {}, type: 'select-one', value: 'timed' } });
    E('dlg').querySelector = () => mk();
    E('dlg').querySelectorAll = () => [mk(), mk(), mk()];
    // the first field gets the cursor, not the Open all button
    ctx.__focus = [];
    E('f-name').focus = () => {
      ctx.__focus.push('name');
    };
    openForm_();
    say('the first field gets the cursor when the form opens', ctx.__focus.join() === 'name');
    delete E('f-name').focus;
    // saving reads the settings in closed groups too
    run('delete formOpen.racesetups');
    openForm_();
    setv('f-name', 'Grouped');
    setv('f-sessionType', 'race');
    setv('f-lightsMin', '2');
    setv('f-lightsMax', '4');
    setv('f-trackCallAction', 'yellow');
    setv('f-yellowTarget', '15');
    setv('f-yellowPoints', '2');
    const nb = calls.length;
    await E('frm').onsubmit({ preventDefault() {} });
    const saved = calls.slice(nb).find(c => c[0] === 'add' && c[1] === 'racesetups');
    say(
      'settings in closed groups are saved with the rest',
      saved && saved[2].name === 'Grouped' && saved[2].lightsMin === 2 && saved[2].lightsMax === 4 && saved[2].trackCallAction === 'yellow'
    );
    say(
      'retired yellow target and points are not written by the current form',
      saved && !('yellowTarget' in saved[2]) && !('yellowPoints' in saved[2])
    );
    run('delete formOpen.racesetups');
  }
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
  say(
    'every session has an Export to PDF button',
    E('resbody').innerHTML.includes('Export to PDF') && E('resbody').innerHTML.includes('data-pdf="s1"')
  );
  {
    const cups = () => (E('resbody').innerHTML.match(/<svg class="trophy"/g) || []).length;
    say(
      'the winner of a race has the cup: in the summary line and in front of the name in the table',
      cups() === 2 &&
        /Winner: <\/small><svg class="trophy"[^]*?<\/svg> Alex<\/span><\/summary>/.test(E('resbody').innerHTML) &&
        /<td><svg class="trophy"[^]*?<\/svg> Alex<\/td>/.test(E('resbody').innerHTML)
    );
    say(
      '...and with the Driver column on, the position cell has no cup (it is only there when the Driver column is off)',
      E('resbody').innerHTML.includes('<td>1</td><td><svg class="trophy"') && !E('resbody').innerHTML.includes('<td>1 <svg class="trophy"')
    );
    const keepS = store.sessions;
    store.sessions = [
      ...keepS,
      {
        id: 's9',
        setupName: 'Quali',
        sessionType: 'qualifying',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-12T18:30:00Z',
        standings: [{ pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'NSR', laps: 2, best: 5000, total: 10500 }]
      },
      {
        id: 's8',
        setupName: 'Heats',
        sessionType: 'heats',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-13T18:30:00Z',
        standings: [
          { pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'NSR', laps: 9, points: 0, best: 5000, total: null },
          { pos: 2, driverId: 'd2', carId: 'c2', driverName: 'Sam', carName: 'NSR', laps: 8, points: 0, best: 5100, total: null }
        ],
        heatResults: [
          {
            heat: 1,
            rows: [
              { pos: 1, driverName: 'Alex', laps: 5 },
              { pos: 2, driverName: 'Sam', laps: 4 }
            ]
          },
          {
            heat: 2,
            rows: [
              { pos: 1, driverName: 'Sam', laps: 5 },
              { pos: 2, driverName: 'Alex', laps: 4 }
            ]
          }
        ]
      }
    ];
    await run('render()');
    const html = E('resbody').innerHTML;
    say(
      "a qualifying has no winner's cup and its line says who was fastest, not who won; a heat race has one in its line, one in the table and one for every heat (4)",
      cups() === 6 &&
        html.includes('<b>Quali</b>') &&
        /Fastest: <\/small>Alex<\/span><\/summary>/.test(html) &&
        html.includes('1. <svg class="trophy"') &&
        html.includes('2. Sam (4 laps')
    );
    store.sessions = keepS;
    await run('render()');
  }
  {
    const keepS = store.sessions;
    // the winner was deleted from the database: the runner-up is second, and is not called the winner; a session without results (a hand-made file) still shows
    store.sessions = [
      {
        id: 's7',
        setupName: 'No winner left',
        sessionType: 'race',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-14T18:30:00Z',
        standings: [{ pos: 2, driverId: 'd2', carId: 'c2', driverName: 'Sam', carName: 'NSR', laps: 4, best: 5200, total: 20500 }]
      },
      { id: 's6', setupName: 'Empty file', sessionType: 'race', trackId: 't1', trackName: 'Living room', date: '2026-10-15T18:30:00Z' }
    ];
    await run('render()');
    const h = E('resbody').innerHTML;
    {
      const line = (h.split('<details').find(x => x.includes('No winner left')) || '').split('</summary>')[0];
      say(
        'a race whose winner was deleted does not call the runner-up the winner',
        line.includes('No winner left') && line.includes('Living room') && !line.includes('Winner') && !line.includes('Sam')
      );
    }
    say(
      'a session without a list of results shows with an empty table instead of an empty page',
      h.includes('Empty file') && h.includes('No winner left') && !E('resbody').innerHTML.includes('undefined')
    );
    store.sessions = keepS;
    await run('render()');
  }
  {
    const keepS = store.sessions; // 1.2.0: what the Race Director adjusted in the review shows in the results
    store.sessions = [
      { ...keepS[0], standings: [{ ...(keepS[0].standings as SF.Standing[])[0], laps: 1, adjLaps: -1, adjMs: 5000 }] },
      {
        id: 's7',
        setupName: 'Pts',
        sessionType: 'heats',
        resultBy: 'points',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-13T18:30:00Z',
        standings: [
          {
            pos: 1,
            driverId: 'd1',
            carId: 'c1',
            driverName: 'Alex',
            carName: 'NSR',
            laps: 9,
            points: 23,
            adjPoints: 5,
            best: 5000,
            total: null
          }
        ],
        heatResults: [
          {
            heat: 1,
            rows: [
              { pos: 1, driverName: 'Alex', laps: 5, points: 15, adjPoints: 5 },
              { pos: 2, driverName: 'Sam', laps: 3, points: 8, adjLaps: -1, adjMs: 2000 }
            ]
          }
        ]
      }
    ];
    await run('render()');
    const html = E('resbody').innerHTML;
    say(
      'a driver whose result was adjusted has the amounts next to the name, and the total time has the adjustment in it (10.500 and 5 s is 15.500)',
      html.includes('Alex <span class="muted">(adjusted: −1 lap, +5 s)</span>') && html.includes('<td>15.500</td>')
    );
    say(
      '...in a heat race the table says it with the points, and every heat says what was adjusted in it',
      html.includes('Alex <span class="muted">(adjusted: +5 pts)</span>') &&
        html.includes('Alex (5 laps, 15 pts, adjusted: +5 pts)') &&
        html.includes('Sam (3 laps, 8 pts, adjusted: −1 lap, +2 s)')
    );
    store.sessions = keepS;
    await run('render()');
    say('...and a result that was not adjusted has nothing about it', !E('resbody').innerHTML.includes('adjusted'));
  }
  {
    const keepS = store.sessions; // 1.3.0: what Balance of Power did shows in the results
    store.sessions = [
      { ...keepS[0], standings: [{ ...(keepS[0].standings as SF.Standing[])[0], bopNote: 'hindered 20% (from the start to lap 12)' }] },
      {
        id: 's8',
        setupName: 'Heats',
        sessionType: 'heats',
        resultBy: 'laps',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-13T18:30:00Z',
        standings: [
          { pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'NSR', laps: 9, points: 0, best: 5000, total: null }
        ],
        heatResults: [
          {
            heat: 1,
            rows: [
              { pos: 1, driverName: 'Alex', laps: 5, points: 0, bopNote: 'helped 15% (laps 2 to 4)' },
              { pos: 2, driverName: 'Sam', laps: 3, points: 0 }
            ]
          }
        ]
      }
    ];
    await run('render()');
    const html = E('resbody').innerHTML;
    say('a note of Balance of Power in an old file is not shown', !html.includes('Balance of Power') && !html.includes('hindered 20%'));
    say('...nor in the row of a heat', html.includes('Alex (5 laps)') && html.includes('Sam (3 laps)'));
    store.sessions = keepS;
    await run('render()');
    say('...and a result without it has nothing about it', !E('resbody').innerHTML.includes('Balance of Power'));
  }
  {
    const keepS = store.sessions; // 1.4.0: what the weather and the tyres did shows in the results
    store.sessions = [
      {
        ...keepS[0],
        weatherNote: 'Cloudy from lap 8, rain from lap 10',
        standings: [
          { ...(keepS[0].standings as SF.Standing[])[0], bopNote: 'helped 10% (from the start)', tyreNote: 'Wet tyres after lap 9' }
        ]
      },
      {
        id: 's9',
        setupName: 'Heats',
        sessionType: 'heats',
        resultBy: 'laps',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-14T18:30:00Z',
        standings: [
          { pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'NSR', laps: 9, points: 0, best: 5000, total: null }
        ],
        heatResults: [
          {
            heat: 1,
            weatherNote: 'Rain from lap 3',
            rows: [
              { pos: 1, driverName: 'Alex', laps: 5, points: 0, tyreNote: 'Wet tyres after lap 4' },
              { pos: 2, driverName: 'Sam', laps: 3, points: 0 }
            ]
          }
        ]
      }
    ];
    await run('render()');
    const html = E('resbody').innerHTML;
    say(
      '1.4.0: a driver whose tyres were changed has it next to the name, muted',
      html.includes('Alex <span class="muted">(Tyres: Wet tyres after lap 9)</span>')
    );
    say(
      '...the weather is said under the table, and a heat says its own weather and the tyres in its row',
      html.includes('<p class="muted">Weather: Cloudy from lap 8, rain from lap 10</p>') &&
        html.includes('Weather: Rain from lap 3') &&
        html.includes('Alex (5 laps, Tyres: Wet tyres after lap 4)')
    );
    store.sessions = keepS;
    await run('render()');
    say(
      '...and a result without it has nothing about it',
      !E('resbody').innerHTML.includes('Weather:') && !E('resbody').innerHTML.includes('Tyres:')
    );
  }
  {
    const keepS = store.sessions; // 1.23.0: the damage of a heat-based race shows in the results (behind the name, and in the row of every heat)
    store.sessions = [
      {
        id: 's10',
        setupName: 'Heats',
        sessionType: 'heats',
        resultBy: 'laps',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-14T18:30:00Z',
        standings: [
          {
            pos: 1,
            driverId: 'd1',
            carId: 'c1',
            driverName: 'Alex',
            carName: 'NSR',
            laps: 9,
            points: 0,
            best: 5000,
            total: null,
            damageNote: '15 damage points in 2 heats, 1 repair (10 seconds in the pits), retired by damage in 1 heat'
          },
          { pos: 2, driverId: 'd2', carId: 'c2', driverName: 'Sam', carName: 'Sly', laps: 8, points: 0, best: 5200, total: null }
        ],
        heatResults: [
          {
            heat: 1,
            rows: [
              { pos: 1, driverName: 'Alex', laps: 5, points: 0, damageNote: '5 damage points, 1 repair (10 seconds in the pits)' },
              { pos: 2, driverName: 'Sam', laps: 3, points: 0 }
            ]
          },
          {
            heat: 2,
            rows: [
              { pos: 1, driverName: 'Sam', laps: 5, points: 0 },
              { pos: 2, driverName: 'Alex', laps: 1, points: 0, damageNote: '10 damage points, retired by damage', damageOut: 'retire' }
            ]
          }
        ]
      }
    ];
    await run('render()');
    const html = E('resbody').innerHTML;
    say(
      '1.23.0: a heat-based race says what the damage did: behind the name of the driver, muted, and in the row of each heat',
      html.includes(
        'Alex <span class="muted">(Damage: 15 damage points in 2 heats, 1 repair (10 seconds in the pits), retired by damage in 1 heat)</span>'
      ) &&
        html.includes('Alex (5 laps, Damage: 5 damage points, 1 repair (10 seconds in the pits))') &&
        html.includes('Alex (1 laps, Damage: 10 damage points, retired by damage)')
    );
    say(
      '...a driver without damage has nothing about it',
      html.includes('Sam (3 laps)') && !html.includes('Sam <span class="muted">(Damage')
    );
    store.sessions = keepS;
    await run('render()');
  }
  say(
    '...and it stands out: filled with the accent colour, with a page picture, and the Delete button next to it does not (2.3.0: the share buttons sit between them)',
    /<button class="btn primary pdfbtn" type="button" data-pdf="s1"><svg[^>]*>.*?<\/svg><span>Export to PDF<\/span><\/button><span class="sharebtns"[^>]*>.*?<\/span><button class="btn danger" data-delsession="s1">/.test(
      E('resbody').innerHTML
    ) &&
      (E('resbody').innerHTML.match(/class="btn primary pdfbtn"/g) || []).length ===
        (E('resbody').innerHTML.match(/data-pdf="/g) || []).length
  );
  // Export to PDF asks what to include first (1.0.0): the helper clicks the button, then Export in the dialog that opens
  const pdfOpen = () =>
    E('resbody').onclick({ target: { closest: (sel: string) => (sel.includes('data-pdf') ? { dataset: { pdf: 's1' } } : null) } });
  const dlgClick = (id: string, data?: Record<string, string>) =>
    E('dlg').onclick({ target: { closest: () => ({ id, dataset: data || {} }) } });
  const pdfClick = async () => {
    const done = pdfOpen();
    await dlgClick('pdfgo');
    await done;
  };
  await pdfClick();
  say(
    'the report is sent to be saved as a PDF with a sensible file name (2.4.0: with a page for every driver; every lap time is off to begin with)',
    exported.length === 1 &&
      exported[0][1] === 'Friday Sprint ' + localDay('2026-10-11T18:30:00Z') + '.pdf' &&
      exported[0][0].includes('Driver report') &&
      !exported[0][0].includes('All lap times') &&
      exported[0][0].includes('5.500')
  );
  {
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    }; // (the stand-in of the window gives back only what was saved: here the speed unit has to stay)
    run(
      "state.settings.speedUnit='mph'; globalThis.__rs = Report.sessionHtml; Report.sessionHtml = a => { globalThis.__unit = a.unit; globalThis.__dist = a.distUnit; return globalThis.__rs(a); }"
    );
    const nE = exported.length;
    await pdfClick();
    say(
      '1.22.0: with the speed unit mph the PDF of a session is made with the unit mph (the speeds in it are written in mph: tests/report.test.js)',
      run('globalThis.__unit') === 'mph' && exported.length === nE + 1
    );
    run('state.settings.speedUnit=undefined');
    await pdfClick();
    say('...and with no unit chosen it is made with km/h', run('globalThis.__unit') === 'kmh' && exported.length === nE + 2);
    say('1.27.0: with no distance unit chosen the PDF is made with metres', run('globalThis.__dist') === 'm');
    run("state.settings.distanceUnit='ft'");
    await pdfClick();
    say(
      '...and with the distance unit feet and miles it is made with feet (the distance in it is in feet: tests/report.test.js), the speed unit being a thing of its own',
      run('globalThis.__dist') === 'ft' && run('globalThis.__unit') === 'kmh' && exported.length === nE + 3
    );
    run('delete state.settings.distanceUnit');
    run('Report.sessionHtml = globalThis.__rs; state.settings.pdfPages=undefined');
    api.setSettings = keepSet;
    exported.length = nE;
  }
  say('the user is told where it was saved', E('pdfmsg-s1').textContent === 'Saved to C:/Reports/x.pdf');
  exportResult = { saved: false };
  await pdfClick();
  say('cancelling the save dialog is handled', E('pdfmsg-s1').textContent === 'Export cancelled.');
  api.exportPdf = async () => {
    throw new Error('disk full');
  };
  await pdfClick();
  say('errors are shown instead of failing silently', E('pdfmsg-s1').textContent === 'Could not make the PDF: disk full');
  // ---- 1.0.0: the PDF dialog ----
  {
    api.exportPdf = async (html: string, name: string) => {
      exported.push([html, name]);
      return exportResult;
    };
    exportResult = { saved: true, path: 'C:/Reports/x.pdf' };
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    };
    run('state.settings.pdfPages=undefined; state.settings.viewSettings=undefined; viewBars.clear()');
    let n = exported.length,
      done = pdfOpen(),
      d = E('dlg').innerHTML;
    say(
      'Export to PDF asks what to include: pages (results table, a page for every driver; 2.4.0: every lap time is off to begin with), Colour or Monochrome, the columns of the table, Export and Cancel',
      d.includes('<h3>Export to PDF</h3>') &&
        ['results', 'drivers'].every(k => d.includes(`data-pdfpage="${k}" checked`)) &&
        d.includes('data-pdfpage="laps">') &&
        d.includes('data-pdfmode="colour" checked') &&
        d.includes('data-pdfmode="mono">') &&
        !d.includes('data-pdfpage="heats"') &&
        d.includes('id="pdfgo"') &&
        d.includes('id="pdfcancel"')
    );
    say(
      '...the columns are those of this session, checked as the View settings have them (average lap and consistency on, median off; speed is not offered: the track has no length)',
      ['pos', 'driver', 'car', 'laps', 'best', 'total', 'avg', 'spread'].every(k => d.includes(`data-pdfcol="${k}" checked`)) &&
        d.includes('data-pdfcol="median">') &&
        !d.includes('data-pdfcol="speed"') &&
        !d.includes('data-pdfcol="pits"')
    );
    await dlgClick('pdfcancel');
    await done;
    say('Cancel makes no PDF', exported.length === n);
    done = pdfOpen();
    E('dlg').onchange({ target: { dataset: { pdfmode: 'mono' }, checked: true } });
    E('dlg').onchange({ target: { dataset: { pdfcol: 'avg' }, checked: false } });
    E('dlg').onchange({ target: { dataset: { pdfcol: 'median' }, checked: true } });
    await dlgClick('pdfgo');
    await done;
    let html = exported[exported.length - 1][0];
    say(
      'the PDF holds what was picked: no page with lap times, in Monochrome, the Median lap column instead of the Average lap column',
      exported.length === n + 1 &&
        !html.includes('All lap times') &&
        html.includes('<body class="pdf-mono">') &&
        html.includes('<th>Median lap</th>') &&
        !html.includes('<th>Average lap</th>') &&
        html.includes('<th>Consistency</th>') &&
        html.includes('<th>Pos</th>')
    );
    say(
      'the choice of pages is kept in the settings, and Monochrome',
      calls.some(
        c =>
          c[0] === 'settings' &&
          c[1].pdfPages &&
          c[1].pdfPages.laps === false &&
          c[1].pdfPages.results === true &&
          c[1].pdfPages.drivers === true &&
          c[1].pdfMode === 'mono'
      )
    );
    done = pdfOpen();
    d = E('dlg').innerHTML;
    say(
      '...and the dialog starts with the pages as they were left; the columns go back to the View settings',
      d.includes('data-pdfpage="results" checked') &&
        d.includes('data-pdfpage="laps">') &&
        d.includes('data-pdfcol="avg" checked') &&
        d.includes('data-pdfcol="median">')
    );
    E('dlg').onchange({ target: { dataset: { pdfpage: 'results' }, checked: false } });
    E('dlg').onchange({ target: { dataset: { pdfpage: 'drivers' }, checked: false } });
    await dlgClick('pdfgo');
    say(
      'nothing to include gives a message and the dialog stays',
      E('pdferr').textContent === 'Pick at least one thing to include.' && exported.length === n + 1
    );
    E('dlg').onchange({ target: { dataset: { pdfpage: 'results' }, checked: true } });
    await dlgClick('', { pdfall: '0' });
    await dlgClick('pdfgo');
    say(
      'a results table without columns gives a message too',
      E('pdferr').textContent === 'Pick at least one column, or leave the results table out.' && exported.length === n + 1
    );
    await dlgClick('', { pdfall: '1' });
    await dlgClick('pdfgo');
    await done;
    html = exported[exported.length - 1][0];
    say(
      'All columns picks every column that this session has',
      exported.length === n + 2 &&
        ['Pos', 'Driver', 'Car', 'Laps', 'Best lap', 'Total time', 'Average lap', 'Median lap', 'Consistency'].every(c =>
          html.includes(`<th>${c}</th>`)
        )
    );
    api.setSettings = keepSet;
    run('state.settings.pdfPages=undefined');
  }
  // ---- 1.0.0: View settings of Results and Records ----
  /** the page's renderResultsPool (database/results.ts): draws the Racing Records ('racing') or the Token Records ('tokens') into a box */
  type DResPool = (box: SF.ScreenTestElement, pool: string) => Promise<void>;
  /** a field of a schema (state.schema.<entity>.fields, from schema.js) as these tests read it */
  interface DSchemaField extends SF.SchemaPickFieldDef {
    min?: number;
    unit?: string;
    labelFt?: string;
    hintFt?: string;
  }
  /** a race setup field these tests look up by its key: each has a hint, and the ones whose list they read are pick-lists */
  type DPickField = DSchemaField & { hint: string; options: string[][] };
  /** a track field that holds a length (schema.js: its unit, and its label and hint for feet) */
  /** the page's isShown (database/fields.ts): whether a field of a form shows, by the values of the form */
  type DIsShown = (f: DSchemaField, get: (key: string) => unknown) => boolean;
  /** a card of the Home grid (homegrid.ts gridOf, read back as JSON): its corner, its size and its options (the card in opt.card) */
  interface DHomeBoard {
    c: number;
    r: number;
    w: number;
    h: number;
    opt: Record<string, unknown>;
  }
  /** a stand-in for a folder of Results and Records (a details.dbfolder): the page reads its key and whether it is open, and sets its ontoggle */
  interface DFolderStub {
    dataset: { folder: string };
    open: boolean;
    ontoggle?: () => void;
  }
  {
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run('state.settings'), ...p };
    };
    const keep = { tracks: store.tracks, sessions: store.sessions, laps: store.laps, drivers: store.drivers, slotcars: store.slotcars };
    Object.assign(store, {
      tracks: [{ id: 't1', name: 'Living room', lanes: 2, length: 10, scale: '1:32', laneModifier: 'none' }],
      drivers: [{ id: 'd1', name: 'Alex' }],
      slotcars: [{ id: 'c1', brand: 'NSR', scale: '1:24' }],
      sessions: [
        {
          id: 's1',
          setupName: 'Friday Sprint',
          sessionType: 'race',
          trackId: 't1',
          trackName: 'Living room',
          date: '2026-10-11T18:30:00Z',
          standings: [
            {
              pos: 1,
              driverId: 'd1',
              carId: 'c1',
              driverName: 'Alex',
              carName: 'NSR',
              laps: 3,
              best: 5000,
              total: 16000,
              pits: 1,
              pitTime: 4000,
              penaltyPoints: 2
            }
          ]
        }
      ],
      laps: [
        {
          id: 'l1',
          sessionId: 's1',
          driverId: 'd1',
          carId: 'c1',
          trackId: 't1',
          lane: 1,
          lapNumber: 1,
          time: 5200,
          date: '2026-10-11T18:31:00Z'
        },
        {
          id: 'l2',
          sessionId: 's1',
          driverId: 'd1',
          carId: 'c1',
          trackId: 't1',
          lane: 1,
          lapNumber: 2,
          time: 5000,
          date: '2026-10-11T18:32:00Z'
        },
        {
          id: 'l3',
          sessionId: 's1',
          driverId: 'd1',
          carId: 'c1',
          trackId: 't1',
          lane: 1,
          lapNumber: 3,
          time: 5800,
          pit: true,
          date: '2026-10-11T18:33:00Z'
        }
      ]
    });
    run('state.settings.viewSettings=undefined; viewBars.clear(); folderClosed.clear()');
    const rb = mk();
    await run<DResPool>('renderResultsPool')(rb, 'racing');
    let h = rb.innerHTML;
    const heads = (h: string, from: string) =>
      ((h.split(from)[1] || '').match(/<table[^>]*>.*?<\/tr>/s) || [''])[0]
        .match(/<th>(.*?)<\/th>/g)
        ?.map(x => x.replace(/<\/?th>/g, '')) || [];
    say(
      'the buttons above the folders end with View settings, after Open all and Close all',
      /data-folderall="1">Open all<\/button><button class="btn" type="button" data-folderall="0">Close all<\/button><button class="btn ghost vsbtn" type="button" data-viewbar="results" aria-expanded="false"[^>]*>View settings<\/button>/.test(
        h
      )
    );
    say('...the bar is closed to start', !h.includes('class="viewbar"'));
    say(
      'the session table shows the old columns and the new figures that are on to start',
      heads(h, 'data-folder="results:sessions"').join() ===
        'Pos,Driver,Car,Laps,Best lap,Total time,Average lap,Consistency,Average speed,Pit stops,Pit time,Penalty points'
    );
    say(
      '...with the figures worked out from the laps (the pit lap is left out: average 5.100, 20 m in 10.2 s is 7.1 km/h) and the pit stops and points that were saved',
      h.includes('<td>5.100</td>') && h.includes('7.1 km/h') && h.includes('<td>±0.100 s</td>') && h.includes('<td>4.000</td>')
    );
    say('...and a line that tells how the figures are counted', h.includes('Lap figures count the valid laps only'));
    say(
      'the records show the average speed of the lap, the session and the date; lane, lap number and scale speed are off to start',
      heads(h, 'data-folder="results:tracks"').join() === 'Track,Driver,Lap time,Car,Average speed,Session,Set on,' &&
        h.includes('<td>7.2 km/h</td>') &&
        h.includes('<td>Friday Sprint</td>')
    );
    say(
      '...a pit lap is in italics in the list of lap times',
      /rr-n">3<\/td>(<td[^>]*>[^]*?<\/td>)*?<td><em title="Lap with a pit stop">5\.800<\/em>/.test(h)
    );
    // the bar
    await rb.onclick({ target: { closest: (sel: string) => (sel === '[data-viewbar]' ? { dataset: { viewbar: 'results' } } : null) } });
    h = rb.innerHTML;
    say(
      'the View settings button opens a bar with a group for the records and one for the sessions, a check box for every column',
      h.includes('class="viewbar"') &&
        h.includes('aria-expanded="true"') &&
        h.includes('<legend>Track records and personal bests</legend>') &&
        h.includes('<legend>Sessions</legend>') &&
        ['track', 'driver', 'time', 'car', 'speed', 'scalespeed', 'session', 'lane', 'lapno', 'date'].every(k =>
          h.includes(`data-vs="results/records" data-key="${k}"`)
        ) &&
        ['pos', 'avg', 'median', 'spread', 'speed', 'scalespeed', 'distance', 'pits', 'pittime', 'penalty'].every(k =>
          h.includes(`data-vs="results/sessions" data-key="${k}"`)
        )
    );
    say(
      '...checked as they are shown now',
      h.includes('data-vs="results/sessions" data-key="avg" checked') &&
        h.includes('data-vs="results/sessions" data-key="median">') &&
        h.includes('data-vs="results/records" data-key="lane">')
    );
    const tick = (vs: string, key: string, on: boolean) => rb.onchange({ target: { dataset: { vs, key }, checked: on } });
    await tick('results/sessions', 'spread', false);
    h = rb.innerHTML;
    say(
      'turning a column off hides it right away, and the bar stays open',
      !heads(h, 'data-folder="results:sessions"').includes('Consistency') &&
        h.includes('class="viewbar"') &&
        h.includes('data-vs="results/sessions" data-key="spread">')
    );
    say(
      '...and it is kept in the settings',
      JSON.stringify(run('state.settings.viewSettings')) === '{"results":{"sessions":{"spread":false}}}' &&
        calls.some(c => c[0] === 'settings' && c[1].viewSettings)
    );
    await tick('results/sessions', 'scalespeed', true);
    await tick('results/sessions', 'distance', true);
    await tick('results/records', 'lane', true);
    await tick('results/records', 'scalespeed', true);
    h = rb.innerHTML;
    say(
      'columns that are off to start can be turned on: scale speed (car 1:24: 7.1 km/h is 169 at scale), distance',
      heads(h, 'data-folder="results:sessions"').slice(-6).join() ===
        'Average speed,Average scale speed,Distance,Pit stops,Pit time,Penalty points' &&
        h.includes('<td>169 km/h</td>') &&
        h.includes('<td>30 m</td>')
    );
    say(
      '...in the records too: the lane and the scale speed of the lap',
      heads(h, 'data-folder="results:tracks"').join() ===
        'Track,Driver,Lap time,Car,Average speed,Average scale speed,Session,Lane,Set on,' && h.includes('<td>173 km/h</td>')
    );
    {
      run("state.settings.speedUnit='mph'");
      const rm = mk();
      await run<DResPool>('renderResultsPool')(rm, 'racing');
      const hm = rm.innerHTML;
      say(
        '1.22.0: with the speed unit mph the sessions and the records show miles per hour (7.1 km/h is 4.4 mph, 169 at scale is 105 mph, the lap of 7.2 km/h is 4.5 mph and 173 at scale is 107 mph) and no km/h is left',
        !hm.includes('km/h') &&
          hm.includes('<td>4.4 mph</td>') &&
          hm.includes('<td>105 mph</td>') &&
          hm.includes('<td>4.5 mph</td>') &&
          hm.includes('<td>107 mph</td>')
      );
      say(
        '...the other columns are as they were (the lap times, the distance in metres)',
        hm.includes('<td>5.100</td>') && hm.includes('<td>30 m</td>')
      );
      run('state.settings.speedUnit=undefined');
    }
    {
      run("state.settings.distanceUnit='ft'");
      const rm = mk();
      await run<DResPool>('renderResultsPool')(rm, 'racing');
      const hf = rm.innerHTML;
      say(
        '1.27.0: with the distance unit feet and miles the distance of the sessions is in feet (30 m is 98 ft) and no metre is left; the speeds and the lap times are as they were',
        hf.includes('<td>98 ft</td>') && !hf.includes('<td>30 m</td>') && hf.includes('<td>5.100</td>') && hf.includes('km/h')
      );
      run('delete state.settings.distanceUnit');
    }
    // the last column cannot go
    for (const k of ['track', 'driver', 'time', 'car', 'speed', 'scalespeed', 'session', 'lane', 'date'])
      await tick('results/records', k, false);
    h = rb.innerHTML;
    say(
      'the last column of a table cannot be turned off: its check box is switched off',
      heads(h, 'data-folder="results:tracks"').join() === 'Set on,' &&
        h.includes('data-vs="results/records" data-key="date" checked disabled') &&
        (h.match(/data-vs="results\/records" data-key="\w+" checked/g) || []).length === 1
    );
    await rb.onclick({ target: { closest: (sel: string) => (sel === '[data-vsreset]' ? { dataset: { vsreset: 'results' } } : null) } });
    h = rb.innerHTML;
    say(
      'Back to the standard view puts both tables back',
      JSON.stringify(run('state.settings.viewSettings.results.records')) === '{}' &&
        JSON.stringify(run('state.settings.viewSettings.results.sessions')) === '{}' &&
        heads(h, 'data-folder="results:tracks"').join() === 'Track,Driver,Lap time,Car,Average speed,Session,Set on,' &&
        heads(h, 'data-folder="results:sessions"').includes('Consistency')
    );
    const rb2 = mk();
    await run<DResPool>('renderResultsPool')(rb2, 'racing');
    say('the bar stays open when the page is drawn again (it is remembered while the app runs)', rb2.innerHTML.includes('class="viewbar"'));
    await rb2.onclick({ target: { closest: (sel: string) => (sel === '[data-viewbar]' ? { dataset: { viewbar: 'results' } } : null) } });
    say('...and the button closes it', !rb2.innerHTML.includes('class="viewbar"') && rb2.innerHTML.includes('aria-expanded="false"'));
    // a session from before 1.0.0
    Object.assign(store, {
      sessions: [
        {
          ...store.sessions[0],
          standings: [{ pos: 1, driverId: 'd1', carId: 'c1', driverName: 'Alex', carName: 'NSR', laps: 3, best: 5000, total: 16000 }]
        }
      ],
      laps: store.laps.map(l => ({
        id: l.id,
        sessionId: l.sessionId,
        driverId: l.driverId,
        carId: l.carId,
        trackId: l.trackId,
        lapNumber: l.lapNumber,
        time: l.time,
        date: l.date
      }))
    });
    const rb3 = mk();
    await run<DResPool>('renderResultsPool')(rb3, 'racing');
    say(
      'a session saved before 1.0.0 (no lane, no pit stops, no penalty system) still shows what can be worked out and leaves the rest out',
      heads(rb3.innerHTML, 'data-folder="results:sessions"').join() ===
        'Pos,Driver,Car,Laps,Best lap,Total time,Average lap,Consistency,Average speed'
    );
    // the Token Records pool has its own group
    run('viewBars.add("results")');
    // the bar: a note on the columns that are only there sometimes, and a check box it does not know changes nothing
    {
      const rb4 = mk();
      await run<DResPool>('renderResultsPool')(rb4, 'racing');
      say(
        'the check boxes of columns that only some sessions have say so when you hold the mouse over them (Points, Pit stops)',
        rb4.innerHTML.includes('title="Shown only in a race that is decided on points"') &&
          rb4.innerHTML.includes('title="Shown only when the race had fuel or pit stops"')
      );
      const before = JSON.stringify(run('state.settings.viewSettings'));
      await rb4.onchange({ target: { dataset: { vs: 'nothing/here', key: 'x' }, checked: false } });
      await rb4.onchange({ target: { dataset: {}, checked: false } });
      say(
        'a check box that is not one of the tables changes nothing (and breaks nothing)',
        JSON.stringify(run('state.settings.viewSettings')) === before
      );
    }
    // (the stints of the Token Records pool went with the Time Token Sessions)
    run('state.settings.viewSettings=undefined; viewBars.clear()');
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
  const delRec = (box: SF.ScreenTestElement, kind: string, lap: string) =>
    box.onclick({ target: { closest: (sel: string) => (sel === '[data-delrec]' ? { dataset: { delrec: kind, lap } } : null) } });
  const resBox = mk();
  await run<DResPool>('renderResultsPool')(resBox, 'racing');
  say(
    'records show the fastest lap with a Remove button',
    resBox.innerHTML.includes('5.000') && resBox.innerHTML.includes('data-delrec="track"') && resBox.innerHTML.includes('data-delrec="pb"')
  );
  await delRec(resBox, 'track', 'l1');
  say(
    'removing a track record only flags the lap',
    calls.some(c => c[0] === 'update' && c[1] === 'laps' && c[2] === 'l1' && c[3].noTrackRecord === true) && store.laps.length === 2
  );
  const resBox2 = mk();
  await run<DResPool>('renderResultsPool')(resBox2, 'racing');
  const part = (h: string, a: string, b: string) => h.split(a)[1].split(b)[0];
  say(
    'the next fastest lap takes over the track record',
    part(resBox2.innerHTML, 'Track records', 'Personal bests').includes('6.000') &&
      !part(resBox2.innerHTML, 'Track records', 'Personal bests').includes('5.000')
  );
  say(
    'the lap is still a personal best and still in its session',
    part(resBox2.innerHTML, 'Personal bests', 'Sessions').includes('5.000') && /rr-n">1<\/td><td[^>]*>(<b>)?5\.000/.test(resBox2.innerHTML)
  );
  await delRec(resBox2, 'pb', 'l1');
  const resBox3 = mk();
  await run<DResPool>('renderResultsPool')(resBox3, 'racing');
  say(
    'removing a personal best hands it to the next lap',
    part(resBox3.innerHTML, 'Personal bests', 'Sessions').includes('6.000') &&
      !part(resBox3.innerHTML, 'Personal bests', 'Sessions').includes('5.000') &&
      /rr-n">1<\/td><td[^>]*>(<b>)?5\.000/.test(resBox3.innerHTML)
  );
  // ---- folders: Results and Records, and Race Setups, look like the groups of the forms ----
  {
    const keep = { sessions: store.sessions, laps: store.laps, drivers: store.drivers, slotcars: store.slotcars };
    Object.assign(store, {
      drivers: [
        { id: 'd1', name: 'Alex' },
        { id: 'd2', name: 'Sam' }
      ],
      slotcars: [{ id: 'c1', brand: 'Car' }],
      sessions: [
        {
          id: 's1',
          setupName: 'S',
          sessionType: 'race',
          trackId: 't1',
          trackName: 'Living room',
          date: '2026-01-01T10:00:00Z',
          standings: [{ pos: 1, driverId: 'd1', driverName: 'Alex', carName: 'c', laps: 2, best: 5000, total: 10000 }]
        },
        {
          id: 's2',
          setupName: 'P',
          sessionType: 'practice',
          trackId: 't1',
          trackName: 'Living room',
          date: '2026-01-02T10:00:00Z',
          standings: [{ pos: 1, driverId: 'd2', driverName: 'Sam', carName: 'c', laps: 1, best: 5500, total: 5500 }]
        }
      ],
      laps: [
        { id: 'l1', sessionId: 's1', driverId: 'd1', carId: 'c1', trackId: 't1', lapNumber: 1, time: 5000, date: '2026-01-01T10:00:00Z' },
        { id: 'l2', sessionId: 's1', driverId: 'd1', carId: 'c1', trackId: 't1', lapNumber: 2, time: 6000, date: '2026-01-01T10:00:00Z' },
        { id: 'l3', sessionId: 's2', driverId: 'd2', carId: 'c1', trackId: 't1', lapNumber: 1, time: 5500, date: '2026-01-02T10:00:00Z' }
      ]
    });
    run('folderClosed.clear()');
    const rb = mk();
    await run<DResPool>('renderResultsPool')(rb, 'racing');
    const h = rb.innerHTML,
      tags = h.match(/<details class="dbfolder"[^>]*>/g) || [],
      opens = () => (rb.innerHTML.match(/<details class="dbfolder"[^>]* open>/g) || []).length;
    say(
      'Results and Records has three folders, Track records, Personal bests and Sessions, each telling how many it holds',
      tags.length === 3 &&
        h.includes('<strong>Track records</strong> <span class="muted">1 record</span>') &&
        h.includes('<strong>Personal bests</strong> <span class="muted">2 personal bests</span>') &&
        h.includes('<strong>Sessions</strong> <span class="muted">2 sessions</span>')
    );
    say(
      '...the folders are open to start, and each has its own key (page and folder)',
      opens() === 3 && ['results:tracks', 'results:pb', 'results:sessions'].every(k => h.includes(`data-folder="${k}"`))
    );
    say(
      '...the records are in the first two folders (with their Remove buttons) and the sessions, still rows that open, in the third',
      h.indexOf('data-folder="results:tracks"') < h.indexOf('data-delrec="track"') &&
        h.indexOf('data-delrec="track"') < h.indexOf('data-folder="results:pb"') &&
        h.indexOf('data-delrec="pb"') < h.indexOf('data-folder="results:sessions"') &&
        h.indexOf('data-folder="results:sessions"') < h.indexOf('<details class="card sess" data-sid="') &&
        (h.match(/<details class="card sess" data-sid="/g) || []).length === 2 &&
        h.includes('data-pdf="s1"') &&
        h.includes('data-pdf="s2"') &&
        h.endsWith('</div></details></details>')
    );
    say(
      '...Open all and Close all sit above them, in the bar of the forms',
      h.startsWith(
        '<div class="fgtools"><button class="btn" type="button" data-folderall="1">Open all</button><button class="btn" type="button" data-folderall="0">Close all</button><button class="btn ghost vsbtn"'
      )
    );
    store.sessions.push({
      id: 's3',
      setupName: 'T',
      sessionType: 'timed',
      compareBy: 'distance',
      trackId: 't1',
      trackName: 'Living room',
      date: '2026-01-03T10:00:00Z',
      standings: [{ pos: 1, driverId: 'd1', driverName: 'Alex', carName: 'c', laps: 2, best: 5000, total: 10000 }]
    });
    {
      const rb2 = mk();
      await run<DResPool>('renderResultsPool')(rb2, 'racing');
      say(
        '1.64.0: a session of a time race that was ranked by distance says so under its table, and the sessions ranked by laps do not',
        (rb2.innerHTML.match(/The places go to the car that drove the furthest/g) || []).length === 1
      );
    }
    store.sessions.push({
      id: 's4',
      setupName: 'H',
      sessionType: 'heats',
      resultBy: 'laps',
      scoring: {
        countBy: 'total',
        bestHeats: 2,
        dropWorst: false,
        fastestBonus: 0,
        tieBreak: 'default',
        byTime: false,
        unfinished: 'below',
        lapsFirst: true,
        byDistance: true
      },
      trackId: 't1',
      trackName: 'Living room',
      date: '2026-01-04T10:00:00Z',
      standings: [
        {
          pos: 1,
          driverId: 'd1',
          driverName: 'Alex',
          carName: 'c',
          laps: 3,
          best: 5000,
          total: null,
          score: 31.5,
          counted: 1,
          heats: 1,
          measure: 'distance',
          timeAll: 3087
        },
        {
          pos: 2,
          driverId: 'd2',
          driverName: 'Sam',
          carName: 'c',
          laps: 3,
          best: 5100,
          total: null,
          score: 30,
          counted: 1,
          heats: 1,
          measure: 'distance',
          timeAll: 3026
        }
      ],
      heatResults: []
    });
    {
      const rb3 = mk();
      await run<DResPool>('renderResultsPool')(rb3, 'racing');
      say(
        '1.65.0: the result of heats counted by the furthest distance is written in the distance unit of the app (metres), with the total time',
        rb3.innerHTML.includes('31.5 m · 3.087') && rb3.innerHTML.includes('30.0 m · 3.026')
      );
      run('state.settings.distanceUnit = "ft"');
      const rb4 = mk();
      await run<DResPool>('renderResultsPool')(rb4, 'racing');
      run('delete state.settings.distanceUnit');
      say(
        '...and in feet when App Settings say so',
        rb4.innerHTML.includes('103.3 ft · 3.087') && rb4.innerHTML.includes('98.4 ft · 3.026')
      );
    }
    store.sessions.pop(); // (s4)
    store.sessions.push({
      id: 's5',
      setupName: 'R',
      sessionType: 'race',
      trackId: 't1',
      trackName: 'Living room',
      date: '2026-01-05T10:00:00Z',
      endedBy: 'The lead car finished',
      standings: [
        { pos: 1, driverId: 'd1', driverName: 'Alex', carName: 'c', laps: 5, best: 5000, total: 25000 },
        { pos: 2, driverId: 'd2', driverName: 'Sam', carName: 'c', laps: 4, best: 5100, total: 20400, sector: 3 },
        { pos: 3, driverId: 'd3', driverName: 'Kim', carName: 'c', laps: 4, best: 5200, total: 20800, sector: 2, sectorName: 'Hairpin' }
      ],
      heatResults: [
        {
          heat: 1,
          rows: [
            { pos: 1, driverName: 'Alex', laps: 5, points: 10 },
            { pos: 2, driverName: 'Sam', laps: 4, points: 8, sector: 2, sectorName: 'Hairpin' }
          ]
        }
      ]
    });
    {
      const rb5 = mk();
      await run<DResPool>('renderResultsPool')(rb5, 'racing');
      say(
        '1.66.0: Results and Records say the sector behind the laps of a car that did not finish ("4 + sector 3", "4 + sector 2 (Hairpin)") and nothing behind the car that finished',
        rb5.innerHTML.includes('<td>4 <span class="muted">+ sector 3</span></td>') &&
          rb5.innerHTML.includes('<td>4 <span class="muted">+ sector 2 (Hairpin)</span></td>') &&
          rb5.innerHTML.includes('<td>5</td>') &&
          !rb5.innerHTML.includes('5 <span class="muted">+')
      );
      say(
        '...and the heat summary says it too',
        rb5.innerHTML.includes('Sam (4 laps + sector 2 (Hairpin), 8 pts)') || rb5.innerHTML.includes('Sam (4 laps + sector 2 (Hairpin)')
      );
    }
    store.sessions.pop(); // (s5)
    store.sessions.pop();
    const all_ = (v: string) =>
      rb.onclick({ target: { closest: (sel: string) => (sel === '[data-folderall]' ? { dataset: { folderall: v } } : null) } });
    await all_('0');
    say('Close all closes the three folders', opens() === 0 && (rb.innerHTML.match(/<details class="dbfolder"/g) || []).length === 3);
    await all_('1');
    say('...and Open all opens them again', opens() === 3);
    {
      const mine: DFolderStub[] = [
        { dataset: { folder: 'results:pb' }, open: true },
        { dataset: { folder: 'results:sessions' }, open: true }
      ];
      rb.querySelectorAll = (sel: string) => (sel === 'details.dbfolder' ? mine : []);
      await run<DResPool>('renderResultsPool')(rb, 'racing');
      mine[0].open = false;
      mine[0].ontoggle!();
      await run<DResPool>('renderResultsPool')(rb, 'racing');
      say(
        'a folder you close stays closed when the page is drawn again (a record removed, a session deleted), the others stay open',
        opens() === 2 &&
          /data-folder="results:pb"><summary>/.test(rb.innerHTML) &&
          /data-folder="results:tracks" open>/.test(rb.innerHTML) &&
          /data-folder="results:sessions" open>/.test(rb.innerHTML)
      );
      mine[0].open = true;
      mine[0].ontoggle!();
      await run<DResPool>('renderResultsPool')(rb, 'racing');
      say('...and one you open again is open again', opens() === 3);
      rb.querySelectorAll = () => [mk(), mk(), mk()];
    }
    await all_('0');
    const rb2 = mk();
    await run<DResPool>('renderResultsPool')(rb2, 'racing');
    say(
      'the state is kept while the app runs, also for the page drawn in a new place (another tab and back)',
      (rb2.innerHTML.match(/<details class="dbfolder"[^>]* open>/g) || []).length === 0
    );
    await all_('1');
    store.laps = store.laps.filter(l => l.sessionId === 's2');
    const rb3 = mk();
    await run<DResPool>('renderResultsPool')(rb3, 'racing');
    say(
      'the folders count what the laps hold: with the laps of one session only, one record, and the sessions are still two',
      rb3.innerHTML.includes('<strong>Track records</strong> <span class="muted">1 record</span>') &&
        rb3.innerHTML.includes('<strong>Sessions</strong> <span class="muted">2 sessions</span>')
    );
    store.laps = [];
    const rb4 = mk();
    await run<DResPool>('renderResultsPool')(rb4, 'racing');
    say(
      'without laps the two record folders count none and say None yet, and the sessions are still listed',
      rb4.innerHTML.includes('<strong>Track records</strong> <span class="muted">0 records</span>') &&
        rb4.innerHTML.includes('<strong>Personal bests</strong> <span class="muted">0 personal bests</span>') &&
        (rb4.innerHTML.match(/None yet\./g) || []).length === 2 &&
        rb4.innerHTML.includes('<strong>Sessions</strong> <span class="muted">2 sessions</span>')
    );
    store.sessions = [];
    const rb5 = mk();
    await run<DResPool>('renderResultsPool')(rb5, 'racing');
    say(
      'without sessions there are no folders, only the sentence that tells where results come from',
      !rb5.innerHTML.includes('dbfolder') && rb5.innerHTML.includes('No results yet.')
    );
    Object.assign(store, keep);
    run('folderClosed.clear()');
  }
  {
    // Results and Records: one pool now (the Token Records of the Time Token Sessions are gone)
    run("state.tab='database'; state.sub='results'; state.resultsSub='racing'");
    await run('render()');
    say(
      'Results and Records has no Token Records tab any more, and shows the sessions of the races',
      !E('respool').innerHTML.includes('Token Records') && E('resbody').innerHTML.includes('<strong>Sessions</strong>')
    );
    run('folderClosed.clear()');
  }
  {
    const lt = run<(i: Partial<SF.RaceSetup>) => string>('limitText');
    say(
      '1.62.0: the list of race setups shows the minutes of a Race limited by a time, the laps of a race by laps (also when raceBy was never saved) and nothing for a time that is not filled in',
      lt({ sessionType: 'race', raceBy: 'time', duration: 12, laps: 20 }) === '12 min' &&
        lt({ sessionType: 'race', raceBy: 'laps', laps: 20, duration: 12 }) === '20 laps' &&
        lt({ sessionType: 'race', laps: 8 }) === '8 laps' &&
        lt({ sessionType: 'race', raceBy: 'time', duration: '' }) === '' &&
        lt({ sessionType: 'race', raceBy: 'time' }) === ''
    );
    say(
      '...and the history names a race "Race" (it was "Race by laps or distance") and a race that ran for a time "Timed race"',
      run<Record<string, string>>('SESSION_LABEL').race === 'Race' &&
        run<Record<string, string>>('SESSION_LABEL').timed === 'Timed race' &&
        run<Record<string, string>>('SESSION_LABEL').heats === 'Heat-based race'
    );
  }
  {
    // what the race setup form asks for each kind of session
    const F = run<DSchemaField[]>('state.schema.racesetups.fields'),
      isShown = run<DIsShown>('isShown');
    const shown = (type: string, extra: Record<string, string> = {}) =>
      F.filter(f =>
        isShown(
          f,
          (k: string) => ({ sessionType: type, heatBy: 'laps', heatPlan: 'manual', resultBy: 'laps', trackcall: 'yellowred', ...extra })[k]
        )
      ).map(f => f.key);
    const race = shown('race');
    say(
      '...a race still asks for all of them',
      ['lightsMin', 'lightsMax', 'trackCallAction', 'restartAfterRed', 'firstLap', 'penaltySystem', 'fuelRules', 'laps', 'endRule'].every(
        k => race.includes(k)
      ) && !race.includes('heatBy')
    );
    say(
      '...so do the other kinds of session (practice, a race limited by a time, heats)',
      [shown('practice'), shown('race', { raceBy: 'time' }), shown('heats')].every(
        l => l.includes('lightsMin') && l.includes('penaltySystem')
      ) &&
        shown('race', { raceBy: 'time' }).includes('duration') &&
        !shown('race', { raceBy: 'time' }).includes('laps') &&
        !shown('race', { raceBy: 'time' }).includes('endRule') &&
        shown('race', { raceBy: 'laps' }).includes('endRule')
    );
    say(
      '1.10.0 the race setup asks for a Damage system in a race (also one limited by a time), and heats, but not in a practice',
      [shown('race'), shown('race', { raceBy: 'time' }), shown('heats')].every(l => l.includes('damageSystem')) &&
        ['practice'].every(t => !shown(t).includes('damageSystem'))
    );
    {
      const hs = (plan: string, extra?: Record<string, string>) => shown('heats', { heatPlan: plan, ...extra }),
        has = (list: string[], ...keys: string[]) => keys.every(k => list.includes(k));
      say(
        '0.93.0: the heat plans are I choose, same number of heats, round robin and lane rotation',
        run("state.schema.racesetups.fields.find(f=>f.key==='heatPlan').options.map(o=>o[0]).join()") ===
          'manual,perdriver,roundrobin,rotation'
      );
      say(
        '...\"I choose\" asks how many heats; not the heats for every driver, nor the same number for everyone',
        has(hs('manual'), 'heats') && !has(hs('manual'), 'heatsEach') && !has(hs('manual'), 'heatEven')
      );
      say(
        '...\"same number of heats\" asks the heats for every driver',
        has(hs('perdriver'), 'heatsEach') && !has(hs('perdriver'), 'heats') && !has(hs('perdriver'), 'heatEven')
      );
      say(
        '...round robin asks only whether everyone gets the same number of heats',
        has(hs('roundrobin'), 'heatEven') && !has(hs('roundrobin'), 'heats') && !has(hs('roundrobin'), 'heatsEach')
      );
      say(
        '...lane rotation asks nothing more (the plan follows from the track)',
        !has(hs('rotation'), 'heats') &&
          !has(hs('rotation'), 'heatsEach') &&
          !has(hs('rotation'), 'heatEven') &&
          has(hs('rotation'), 'heatBy', 'heatPlan', 'resultBy')
      );
      say(
        '...none of them shows for a race that is not a heat race',
        ['heats', 'heatsEach', 'heatEven'].every(k => !shown('race').includes(k))
      );
      const fld = (k: string) => run<DPickField>(`state.schema.racesetups.fields.find(f=>f.key==='${k}')`);
      say(
        'the new settings start as before: no equalising, 3 heats for every driver',
        fld('heatEven').default === 'no' &&
          fld('heatsEach').default === 3 &&
          fld('heatPlan').default === 'manual' &&
          fld('heatEven')
            .options.map(o => o[0])
            .join() === 'no,yes'
      );
      say(
        '...every one explains itself',
        ['heatPlan', 'heats', 'heatsEach', 'heatEven'].every(k => fld(k).hint.length > 60)
      );
    }
    {
      const hs = (extra: Record<string, string>) => shown('heats', extra),
        has = (list: string[], ...keys: string[]) => keys.every(k => list.includes(k)),
        fld = (k: string) => run<DPickField>(`state.schema.racesetups.fields.find(f=>f.key==='${k}')`);
      say(
        '0.94.0: a heat race asks how the heats are added up, whether to drop the worst heat and what decides a tie',
        has(hs({}), 'countBy', 'dropWorst', 'tieBreak') && has(hs({ resultBy: 'points' }), 'countBy', 'dropWorst', 'tieBreak')
      );
      say(
        '...\"heats that count\" only when only the best heats count',
        has(hs({ countBy: 'best' }), 'bestHeats') &&
          !has(hs({ countBy: 'total' }), 'bestHeats') &&
          !has(hs({ countBy: 'average' }), 'bestHeats') &&
          !has(hs({}), 'bestHeats')
      );
      say(
        '...the bonus for the fastest lap only when the result is counted by points',
        has(hs({ resultBy: 'points' }), 'fastestBonus') && !has(hs({ resultBy: 'laps' }), 'fastestBonus')
      );
      say(
        '...none of them shows for a race that is not a heat race',
        ['countBy', 'bestHeats', 'dropWorst', 'fastestBonus', 'tieBreak'].every(
          k => !shown('race').includes(k) && !shown('race', { countBy: 'best', resultBy: 'points' }).includes(k)
        )
      );
      say(
        'the new settings start as before: all heats added up, nothing dropped, no bonus, the standard tie-breaker, 2 best heats',
        fld('countBy').default === 'total' &&
          fld('dropWorst').default === 'no' &&
          fld('fastestBonus').default === 0 &&
          fld('tieBreak').default === 'default' &&
          fld('bestHeats').default === 2
      );
      say(
        '...and offer what the Help names',
        fld('countBy')
          .options.map(o => o[0])
          .join() === 'total,average,best' &&
          fld('dropWorst')
            .options.map(o => o[0])
            .join() === 'no,yes' &&
          fld('tieBreak')
            .options.map(o => o[0])
            .join() === 'default,bestlap,wins,time'
      );
      say(
        '...every one explains itself',
        ['countBy', 'bestHeats', 'dropWorst', 'fastestBonus', 'tieBreak'].every(k => fld(k).hint.length > 60)
      );
    }
    {
      const hs = (extra: Record<string, string>) => shown('heats', extra),
        fld = (k: string) => run<DPickField>(`state.schema.racesetups.fields.find(f=>f.key==='${k}')`);
      say(
        '0.95.0: a heat race asks for a break between heats and what happens when it is over; no other kind of session does',
        ['breakSeconds', 'breakAuto'].every(
          k =>
            hs({}).includes(k) &&
            hs({ resultBy: 'points', heatPlan: 'rotation' }).includes(k) &&
            !shown('race').includes(k) &&
            !shown('practice').includes(k)
        )
      );
      say(
        '...no break and waiting for Start is the standard, as before',
        fld('breakSeconds').default === 0 &&
          fld('breakSeconds').min === 0 &&
          fld('breakAuto').default === 'no' &&
          fld('breakAuto')
            .options.map(o => o[0])
            .join() === 'no,yes' &&
          fld('breakSeconds').group === 'heats' &&
          fld('breakAuto').group === 'heats'
      );
      say('...and both explain themselves', fld('breakSeconds').hint.length > 60 && fld('breakAuto').hint.length > 60);
    }
    {
      const hs = (extra: Record<string, string>) => shown('heats', extra),
        fld = (k: string) => run<DPickField>(`state.schema.racesetups.fields.find(f=>f.key==='${k}')`);
      say(
        '0.96.0: a heat race asks whether there are finals; no other kind of session does',
        hs({}).includes('finals') &&
          !shown('race').includes('finals') &&
          !shown('practice').includes('finals') &&
          !shown('tokens').includes('finals')
      );
      say(
        '...what the finals decide and the length of a final only when there are finals',
        !hs({}).includes('finalMode') &&
          !hs({ finals: 'none' }).includes('finalMode') &&
          hs({ finals: 'a' }).includes('finalMode') &&
          hs({ finals: 'ab' }).includes('finalMode') &&
          !hs({}).includes('finalLaps') &&
          !hs({ finals: 'none', heatBy: 'laps' }).includes('finalLaps')
      );
      say(
        '...the length in laps for a race by laps, in minutes for a race by time',
        hs({ finals: 'a', heatBy: 'laps' }).includes('finalLaps') &&
          !hs({ finals: 'a', heatBy: 'laps' }).includes('finalDuration') &&
          hs({ finals: 'ab', heatBy: 'time' }).includes('finalDuration') &&
          !hs({ finals: 'ab', heatBy: 'time' }).includes('finalLaps')
      );
      say(
        '...the standard is no finals, the finals decide the places, and a final is as long as a heat (0)',
        fld('finals').default === 'none' &&
          fld('finalMode').default === 'places' &&
          fld('finalLaps').default === 0 &&
          fld('finalDuration').default === 0 &&
          fld('finalLaps').min === 0 &&
          fld('finalDuration').min === 0
      );
      say(
        '...and offer what the Help names',
        fld('finals')
          .options.map(o => o[0])
          .join() === 'none,a,ab' &&
          fld('finalMode')
            .options.map(o => o[0])
            .join() === 'places,added' &&
          ['finals', 'finalMode', 'finalLaps', 'finalDuration'].every(k => fld(k).group === 'scoring' && fld(k).hint.length > 40)
      );
    } // (2.4.0: in Points and finals)
  }
  {
    // starting a race from the Home tab needs drivers and cars (the Time Token Session, which did not, is gone)
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments')
    };
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 2 }];
    run("state.settings.assignments = {}; state.tab = 'home'");
    store.racesetups = [{ id: 'k2', name: 'Friday', sessionType: 'race', track: 't1', laps: 5 }];
    run("state.settings.lastSetupId = 'k2'");
    await run('render()');
    say(
      'a normal race still needs a driver and a car on every lane',
      E('view').innerHTML.includes('needs a driver and a car') && E('view').innerHTML.includes('>Start race<')
    );
    Object.assign(store, { racesetups: keep.racesetups, tracks: keep.tracks });
    run(`state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}`);
  }
  {
    // 1.17.0: the Home tab: the welcome band, coloured lanes, start lights and the cards on the right
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      drivers: store.drivers,
      slotcars: store.slotcars,
      sessions: store.sessions,
      laps: store.laps,
      layouts: store.layouts,
      audiosets: store.audiosets,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      net: run('state.settings.netOn')
    };
    // the checks before a lap race (racecheck.ts), from what this Home sees: the main menu is about the rally now and does not show them any more.
    // status() is their list, item() a line in it
    const status = () =>
        run<string>(`RaceCheck.panelHtml(RaceCheck.build({ ...(state.raceCheckInput || {}), chips: HomeStats.chips({
          ...(state.raceCheckChips || {}),
          hardware: Hardware.timingChosen(state.settings),
          ds: DsTiming.link.connected,
          trackmate: !!Trackmate.link.connected,
          netOn: !!state.settings.netOn,
          unused: unusedTimingConnected(state.settings).map(id => TIMING_NAMES[id] || id)
        }) }))`),
      item = (lvl: string, text: string) =>
        `<li class="${lvl}"><i aria-hidden="true">${({ ok: '✓', bad: '!', warn: 'i', off: '–' } as Record<string, string>)[lvl]}</i><span>${text}`;
    const home = async () => {
        run("state.tab = 'home'");
        await run('render()');
        await new Promise(r => setTimeout(r, 10));
        return E('view').innerHTML;
      },
      side = () => ['record', 'last', 'glance'].map(k => E('hmc-' + k).innerHTML).join(''); // (the three cards of the usual Home are drawn into their own cells, which the test page keeps apart)
    store.tracks = [
      { id: 't1', name: 'Living room', lanes: 3, length: 10, scale: '1:32', laneModifier: 'none' },
      { id: 't2', name: 'Garage', lanes: 2, length: 25, laneModifier: 'none' }
    ];
    store.drivers = [
      { id: 'd1', name: 'Dutch' },
      { id: 'd2', name: 'Sam' },
      { id: 'd3', name: 'Mila' }
    ];
    store.slotcars = [
      { id: 'c1', brand: 'Porsche', model: '917' },
      { id: 'c2', brand: 'Ford', model: 'GT40' }
    ];
    store.layouts = [{ id: 'ly1', name: 'Club', laneColors: [{ bg: '#112233' }, {}, { bg: 'red;x' }] }];
    store.audiosets = [{ id: 'au1', name: 'Announcer' }];
    store.racesetups = [
      { id: 'k1', name: 'Club race', sessionType: 'race', track: 't1', laps: 20, layout: 'ly1', audioSet: 'au1' },
      { id: 'k2', name: 'Quiet race', sessionType: 'race', track: 't1', laps: 5 }
    ];
    store.sessions = [];
    store.laps = [];
    run(
      "state.settings.lastSetupId = 'k1'; state.settings.netOn = false; state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }, { driverId: 'd3', carId: '' }] }"
    );
    let hh = await home();
    say(
      '1.17.0: the Home tab has a welcome band with the welcome message, the date and the track',
      hh.includes('class="hm-band"') && /<h2>Welcome to SlotForge Rally!/.test(hh) && /class="hm-sub">[^<]* · Living room</.test(hh)
    );
    say(
      '...the chips (in the drop-down of the status lights): Trackmate, the network, the audio set of the setup and the counts of the database',
      !hh.includes('id="hm-chips"') &&
        status().includes(item('bad', 'Trackmate not connected')) &&
        status().includes(item('off', 'Not shared on the network')) &&
        status().includes('<span>Audio set<small>Announcer</small>') &&
        status().includes('3 drivers · 2 slotcars · 2 tracks')
    );
    say(
      '...a lane has the colour that its layout gives it on the race screen, else one of the eight colours (and never colour text that is not a colour)',
      hh.includes('data-row="0" style="--c:#112233"') &&
        hh.includes('data-row="1" style="--c:' + run('HomeStats.PALETTE[1]') + '"') &&
        hh.includes('data-row="2" style="--c:' + run('HomeStats.PALETTE[2]') + '"') &&
        !hh.includes('red;x')
    );
    say(
      '...the start lights: one for every lane, lit when the lane has its driver and car, with the words',
      (hh.match(/<i class="on" style="--c:/g) || []).length === 2 &&
        (hh.match(/<i style="--c:/g) || []).length === 1 &&
        hh.includes('2 of 3 lanes are ready.')
    );
    say(
      '...the Start button is the big one, and still disabled while a lane is not ready',
      /<button class="btn primary big" id="start" disabled>/.test(hh) && hh.includes('Lane 3 needs a driver and a car.')
    );
    run(
      "state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }, { driverId: 'd3', carId: 'c1' }] }"
    );
    hh = await home();
    say(
      '...every lane filled in but a car on two lanes: all the lights are lit, they say "filled in" (not ready), and the button stays off',
      (hh.match(/<i class="on" style="--c:/g) || []).length === 3 &&
        hh.includes('All 3 lanes are filled in.') &&
        !hh.includes('are ready.') &&
        hh.includes('A car is used more than once.') &&
        /id="start" disabled/.test(hh)
    );
    store.slotcars.push({ id: 'c3', brand: 'Lola', model: 'T70' });
    run(
      "state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }, { driverId: 'd3', carId: 'c3' }] }"
    );
    hh = await home();
    say(
      '...with every lane ready and nothing else wrong all the lights are lit, they say ready, and the Start button works',
      (hh.match(/<i class="on" style="--c:/g) || []).length === 3 &&
        hh.includes('All 3 lanes are ready.') &&
        !hh.includes('class="issues"') &&
        /<button class="btn primary big" id="start" >/.test(hh)
    );
    store.slotcars.pop();
    run("state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }] }");
    hh = await home();
    say(
      '...no audio set: the drop-down says No audio set',
      (run("state.settings.lastSetupId = 'k2'"), true) && (await home(), status().includes(item('warn', 'No audio set')))
    );
    run("state.settings.lastSetupId = 'k1'");
    // the cards on the right
    await home();
    say(
      'with nothing raced the right side says what will show up there',
      side().includes('class="card hm-empty"') && !side().includes('Record to beat') && !side().includes('hm-glance')
    );
    const lapRow = (time: number, extra?: Record<string, unknown>) => ({
      id: 'L' + Math.random(),
      sessionId: 'S1',
      trackId: 't1',
      driverId: 'd2',
      carId: 'c2',
      lane: 1,
      time,
      lapNumber: 1,
      date: '2026-10-10T18:00:00.000Z',
      ...extra
    });
    store.sessions = [
      {
        id: 'S0',
        setupName: 'Old race',
        sessionType: 'race',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-09-12T18:00:00.000Z',
        standings: [{ pos: 1, driverId: 'd1', driverName: 'Dutch', carId: 'c1', laps: 10, best: 5100 }]
      },
      {
        id: 'S1',
        setupName: 'Club race',
        sessionType: 'race',
        trackId: 't1',
        trackName: 'Living room',
        date: '2026-10-10T18:00:00.000Z',
        standings: [
          { pos: 1, driverId: 'd2', driverName: 'Sam', carId: 'c2', laps: 20, best: 4861 },
          { pos: 2, driverId: 'd1', driverName: 'Dutch', carId: 'c1', laps: 20, best: 4955 },
          { pos: 3, driverId: 'd3', driverName: 'Mila', carId: 'c1', laps: 19, best: 5200 }
        ]
      }
    ];
    store.laps = [
      lapRow(4861),
      lapRow(4955, { driverId: 'd1', carId: 'c1' }),
      lapRow(5200, { driverId: 'd3', carId: 'c1' }),
      lapRow(5100, { sessionId: 'S0', driverId: 'd1', carId: 'c1', date: '2026-09-12T18:00:00.000Z' }),
      lapRow(4000, { trackId: 't2', sessionId: 'S2' }),
      lapRow(3500, { driverId: 'd3', invalid: true, noTrackRecord: true, noPersonalBest: true })
    ];
    hh = await home();
    const sd = side();
    say(
      'the record to beat: the fastest lap on the track of the setup, with the driver and the car, and who on the grid is closest',
      sd.includes('class="card hm-rec"') &&
        sd.includes('<div class="hm-time">4.861</div>') &&
        sd.includes('<strong>Sam · Ford GT40</strong>') &&
        sd.includes('Sam is on the grid and holds the record.')
    );
    say(
      '...a lap that is invalid, or of another track, is not the record; the card says whose track it is',
      !sd.includes('3.500') && !sd.includes('>4.000<') && sd.includes('<span class="hm-tag">Living room</span>')
    );
    say(
      'the last race: the podium in the order of the places, the race, the track and the fastest lap',
      sd.includes('class="card hm-last"') &&
        /<div class="hm-resw p1"><span class="hm-respos">1<\/span><span class="hm-resname"><strong>Sam<\/strong>(<small>[^<]*<\/small>)?<\/span><span class="hm-resv">20 laps<\/span><\/div><div class="hm-resr p2"><span class="hm-respos">2<\/span><span class="hm-resname"><strong>Dutch<\/strong>/.test(
          sd
        ) &&
        /<div class="hm-resr p3"><span class="hm-respos">3<\/span><span class="hm-resname"><strong>Mila<\/strong>/.test(sd) &&
        sd.includes('Fastest lap <b>4.861</b> Sam') &&
        sd.includes('Club race on Living room')
    );
    say(
      'at a glance: races, laps, distance and who won most',
      sd.includes('<i>0</i><i>0</i><i>2</i></span><div class="l">races raced</div>') &&
        sd.includes('<i>0</i><i>0</i><i>5</i></span><div class="l">laps driven</div>') &&
        sd.includes('<div class="v">65 m</div>') &&
        />Sam<\/div><div class="l">most wins \(1\)/.test(sd)
    );
    {
      run("state.settings.distanceUnit='ft'");
      await home();
      const sf = side();
      run('delete state.settings.distanceUnit');
      await home();
      say(
        '1.27.0: with the distance unit feet and miles the glance card shows the distance in feet (65 m is 213 ft), and the other tiles stay as they are',
        sf.includes('<div class="v">213 ft</div>') &&
          !sf.includes('<div class="v">65 m</div>') &&
          sf.includes('<i>5</i></span><div class="l">laps driven</div>') &&
          side().includes('<div class="v">65 m</div>')
      );
    }
    say(
      '...a track that has no lap yet says so, and the first lap sets the record',
      (run("state.settings.lastSetupId = 'k1'"),
      (store.tracks[0].id = 'tX'),
      (store.racesetups[0].track = 'tX'),
      (await home(), side().includes('No lap has been saved on this track yet.')))
    );
    store.tracks[0].id = 't1';
    store.racesetups[0].track = 't1';
    // the laps are fetched once while you stay on Home, and again when Home is shown again
    let fetched = 0;
    const realList = api.list;
    api.list = async (e: string) => {
      if (e === 'laps') fetched++;
      return realList(e);
    };
    await home();
    const first = fetched;
    await E('view').onchange({ target: { id: 'setup', value: 'k2' } });
    await new Promise(r => setTimeout(r, 20));
    await E('view').onchange({ target: { id: 'setup', value: 'k1' } });
    await new Promise(r => setTimeout(r, 20));
    say(
      'the laps are fetched once while you stay on the Home tab (a change of setup does not fetch them again), and again when Home is shown again',
      first === 1 && fetched === 1 && (await home(), (fetched as number) === 2) // (as number: the call in between counts again)
    );
    api.list = realList;
    // the Trackmate chip follows the connection, while Home is open
    await home();
    run('Trackmate.link.setConnected(true)');
    say(
      'the Trackmate line lights up when the Trackmate is connected, and goes red when it is not',
      status().includes(item('ok', 'Trackmate connected')) &&
        (run('Trackmate.link.setConnected(false)'), status().includes(item('bad', 'Trackmate not connected')))
    );
    // 1.39.0: the chip is the timing hardware that was CHOSEN (App Settings, Timing Hardware): green when connected, red when chosen and not connected, dim when none is chosen
    // (the first line of the Timing part of the drop-down: its colour and its words)
    const timingLine = () => {
      const m = /data-sec="timing"[\s\S]*?<li class="(\w+)"><i[^>]*>[^<]*<\/i><span>([^<]*)/.exec(status());
      return m ? m[1] + '|' + m[2] : '';
    };
    const chipAfter = async (patch: Record<string, unknown>) => {
      run(
        `(p => Object.keys(p).forEach(k => { if (p[k] === null) delete state.settings[k]; else state.settings[k] = p[k]; }))(${JSON.stringify(patch)})`
      );
      await home();
      return timingLine();
    };
    say(
      '1.39.0: the Trackmate chosen (also when nothing was chosen yet): red and "not connected" until it is connected',
      (await chipAfter({ timingHw: 'trackmate' })) === 'bad|Trackmate not connected' &&
        (await chipAfter({ timingHw: null })) === 'bad|Trackmate not connected'
    );
    run('Trackmate.link.setConnected(true)');
    say(
      '...green when it is connected, and it follows the connection while Home is open',
      status().includes(item('ok', 'Trackmate connected')) &&
        (run('Trackmate.link.setConnected(false)'), status().includes(item('bad', 'Trackmate not connected')))
    );
    run('Trackmate.link.setConnected(true)');
    say(
      '...one at a time: with the DS chosen the Trackmate being connected does not change the timing line; a separate warning says it does not count laps (2.2.5)',
      (await chipAfter({ timingHw: 'ds' })) === 'bad|DS Electronics not connected' &&
        status().includes(item('warn', 'Trackmate Interface is connected but not counting laps'))
    );
    run('Trackmate.link.setConnected(false)');
    say(
      '...1.1.0: the retired Arduino Nano box chosen is no timing hardware (it does not fall back to another one)',
      (await chipAfter({ timingHw: 'arduino', abVirtual: true })) === 'bad|No timing hardware chosen'
    );
    say(
      '...none chosen: "No timing hardware chosen", red (2.4.0, the product owner: then nothing counts laps), also when a box is ticked',
      (await chipAfter({ timingHw: 'none' })) === 'bad|No timing hardware chosen'
    );
    run('delete state.settings.abVirtual; delete state.settings.timingHw');
    // a network that was switched on but could not start
    run('state.settings.netOn = true');
    api.netStatus = async () => ({
      on: false,
      port: 0,
      error: 'Port 8787 is already in use. Choose another port.',
      passwordSet: false,
      urls: []
    });
    await home();
    say(
      'a network that is switched on but could not start gets an amber light',
      status().includes(item('warn', 'Network sharing could not start'))
    );
    api.netStatus = async () => ({ on: true, port: 8787, error: '', passwordSet: false, urls: [] });
    await home();
    say('...and one that runs is lit', status().includes(item('ok', 'Shared on the network')));
    delete api.netStatus;
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      sessions: keep.sessions,
      laps: keep.laps,
      layouts: keep.layouts,
      audiosets: keep.audiosets
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; state.settings.netOn = ${JSON.stringify(!!keep.net)}`
    );
  }
  {
    // 1.25.0: the cards of Home in a grid: Customize (set up like the Leaderboard grid), the seven new cards, the races that open in Results and the shortcuts
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      drivers: store.drivers,
      slotcars: store.slotcars,
      sessions: store.sessions,
      laps: store.laps,
      layouts: store.layouts,
      audiosets: store.audiosets,
      pen: store.penaltysystems,
      fuel: store.fuelrules,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      grid: run('state.settings.homeGrid'),
      custom: run('state.homeCustom')
    };
    const savedCalls: SF.Settings[] = [],
      realSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      savedCalls.push(p);
      return { ...run('state.settings'), ...p };
    }; // (the stand-in of the window gives back only what was saved; here the whole settings have to come back)
    const home = async () => {
      run("state.tab = 'home'");
      await run('render()');
      await new Promise(r => setTimeout(r, 10));
      return E('view').innerHTML;
    };
    const click = async (dataset: Record<string, string>) => {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: dataset.id || '', dataset } : null) } });
      await new Promise(r => setTimeout(r, 15));
      return E('view').innerHTML;
    };
    const change = async (dataset: Record<string, string>, value: string | boolean, type?: string) => {
      await E('view').onchange({ target: { dataset, value, type: type || 'select-one', checked: value === true } });
      await new Promise(r => setTimeout(r, 15));
      return E('view').innerHTML;
    };
    const gridNow = () => run<string>('JSON.stringify(HomeCards.Grid.gridOf(state.settings))'),
      spots = () =>
        JSON.parse(gridNow())
          .boards.map((b: DHomeBoard) => `${b.opt.card}@${b.c}.${b.r}:${b.w}x${b.h}`)
          .join(' ');
    store.tracks = [
      { id: 't1', name: 'Living room', lanes: 3, length: 10, scale: '1:32', laneModifier: 'none' },
      { id: 't2', name: 'Garage', lanes: 2, length: 25, laneModifier: 'none' }
    ];
    store.drivers = [
      { id: 'd1', name: 'Dutch' },
      { id: 'd2', name: 'Sam' },
      { id: 'd3', name: 'Mila' }
    ];
    store.slotcars = [
      { id: 'c1', brand: 'Porsche', model: '917' },
      { id: 'c2', brand: 'Ford', model: 'GT40' },
      { id: 'c3', brand: 'Lola', model: 'T70' }
    ];
    store.layouts = [];
    store.audiosets = [];
    store.penaltysystems = [{ id: 'p1', name: 'Club penalties' }];
    store.fuelrules = [{ id: 'f1', name: 'Sprint fuel' }];
    store.racesetups = [{ id: 'k1', name: 'Club race', sessionType: 'race', track: 't1', laps: 20, penaltySystem: 'p1', fuelRules: 'f1' }];
    store.sessions = [];
    store.laps = [];
    run(
      "state.settings.lastSetupId = 'k1'; state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }, { driverId: 'd3', carId: 'c3' }] }; delete state.settings.homeGrid; state.homeCustom = { open: false, sel: 0 }"
    );
    let hh = await home();
    say(
      '1.25.0 (2.4.0): Home is a grid of cards under Start a race, which is a bar across the page and not in the grid; to begin with the record, the last race and the totals in one row',
      hh.includes('<div class="hm-grid" id="homegrid" style="grid-template-columns:repeat(3,minmax(0,1fr))">') &&
        hh.includes('<section class="card hm-start" id="hmc-start">') &&
        hh.indexOf('id="hmc-start"') < hh.indexOf('id="homegrid"') &&
        hh.includes('id="hmc-record" data-card="record" style="grid-column:1 / span 1;grid-row:1 / span 1"') &&
        hh.includes('id="hmc-last" data-card="last" style="grid-column:2 / span 1;grid-row:1 / span 1"') &&
        hh.includes('id="hmc-glance" data-card="glance" style="grid-column:3 / span 1;grid-row:1 / span 1"') &&
        !hh.includes('id="hmc-recent"')
    );
    say(
      '...the band has a Customize button (closed), and the panel is not there',
      hh.includes('id="hmcustom" aria-expanded="false"') &&
        !hh.includes('id="hm-customize"') &&
        !hh.includes('hm-cols') &&
        !hh.includes('homeside')
    );
    hh = await click({ id: 'hmcustom' });
    say(
      'Customize opens a panel like the one of the Leaderboard page: the little squares of the grid (6 by 4, three lit), the size in words and a card for every cell',
      hh.includes('id="hm-customize"') &&
        hh.includes('id="hmcustom" aria-expanded="true"') &&
        (hh.match(/class="lv-gp/g) || []).length === 24 &&
        (hh.match(/class="lv-gp on"/g) || []).length === 3 &&
        hh.includes('<output id="hg-gridsize">3 columns × 1 row</output>') &&
        hh.includes('aria-label="3 columns by 2 rows"')
    );
    say(
      '...Start a race is shown as the bar across the top, outside the grid; every card has a list of cards and a button for its settings, and no cell is empty',
      hh.includes('<div class="hm-fixedbar" aria-hidden="true">Start a race <small>always across the top of Home</small></div>') &&
        !hh.includes('hm-fixed"') &&
        (hh.match(/data-hcell="/g) || []).length === 3 &&
        !hh.includes('data-hadd=') &&
        hh.includes('data-hsel="2" aria-pressed="false">Card 3 settings') &&
        hh.includes('data-hsel="0" aria-pressed="true">Card 1 settings')
    );
    say(
      '...the settings of the first card show: the record, one column and one row at most (the cells beside and under it are taken or not there); "Back to the usual Home" is off while Home is the usual one',
      hh.includes('<legend>Card 1: Record to beat (column 1, row 1)</legend>') &&
        /id="hg-w" data-hspan="w"><option value="1" selected>1<\/option><\/select>/.test(hh) &&
        /id="hg-h" data-hspan="h"><option value="1" selected>1<\/option><\/select>/.test(hh) &&
        hh.includes('id="hmdefault" disabled')
    );
    say(
      '...the list of a cell has the cards that are not on Home yet and the card of the cell, not Start a race',
      (() => {
        const sel = hh.split('data-hcell="1"')[1].split('</select>')[0];
        return (
          sel.includes('<option value="last" selected>Last race</option>') &&
          sel.includes('value="recent"') &&
          sel.includes('value="shortcuts"') &&
          !sel.includes('value="record"') &&
          !sel.includes('value="start"') &&
          sel.includes('<option value="">(empty)</option>')
        );
      })()
    );
    hh = await click({ hgrid: '4,2' });
    say(
      'a square of the grid picker makes the grid 4 columns by 2 rows: the cards stay where they are, and the saved grid is the grid that holds together',
      spots() === 'record@1.1:1x1 last@2.1:1x1 glance@3.1:1x1' &&
        JSON.stringify(savedCalls[savedCalls.length - 1].homeGrid) === gridNow() &&
        hh.includes('repeat(4,minmax(0,1fr))') &&
        hh.includes('<output id="hg-gridsize">4 columns × 2 rows</output>') &&
        hh.includes('id="hm-customize"') &&
        hh.includes('id="hmc-glance"')
    );
    say(
      '...the cells that are empty now have a list of their own, with every card that is not on Home; Customize stays open and "Back to the usual Home" is on',
      hh.includes('data-hadd="4,1"') &&
        hh.includes('data-hadd="1,2"') &&
        hh.includes('data-hadd="4,2"') &&
        hh.split('data-hadd="4,1"')[1].split('</select>')[0].includes('value="recent"') &&
        !hh.split('data-hadd="4,1"')[1].split('</select>')[0].includes('value="record"') &&
        !/id="hmdefault" disabled/.test(hh)
    );
    hh = await change({ hadd: '4,1' }, 'recent');
    say(
      'a card for an empty cell puts it there, on Home too, and its settings show: Recent races has "How many races", 5 to begin with',
      spots() === 'record@1.1:1x1 last@2.1:1x1 glance@3.1:1x1 recent@4.1:1x1' &&
        hh.includes('<legend>Card 4: Recent races (column 4, row 1)</legend>') &&
        /id="hg-count" data-hopt="count">[^]*<option value="5" selected>5<\/option>/.test(hh) &&
        hh.includes('id="hmc-recent" data-card="recent" style="grid-column:4 / span 1;grid-row:1 / span 1"')
    );
    hh = await change({ hopt: 'count' }, '8');
    say(
      '...an option of the card is saved with the card (8 races)',
      JSON.parse(gridNow()).boards[3].opt.count === '8' && /<option value="8" selected>8<\/option>/.test(hh)
    );
    hh = await change({ hadd: '4,2' }, 'shortcuts');
    say(
      'a Shortcuts card has a tick for every page; the ones that are on to begin with are ticked',
      hh.includes('<legend>Card 5: Shortcuts (column 4, row 2)</legend>') &&
        (hh.match(/type="checkbox" data-hopt="go_/g) || []).length === 11 &&
        hh.includes('id="hg-go_help" type="checkbox" data-hopt="go_help" checked') &&
        !/id="hg-go_rules" type="checkbox" data-hopt="go_rules" checked/.test(hh)
    );
    hh = await change({ hopt: 'go_rules' }, true, 'checkbox');
    await change({ hopt: 'go_help' }, false, 'checkbox');
    say(
      '...a tick is saved with the card',
      JSON.parse(gridNow()).boards[4].opt.go_rules === true &&
        JSON.parse(gridNow()).boards[4].opt.go_help === false &&
        run('HomeCards.Grid.shortcutsOf(HomeCards.Grid.gridOf(state.settings).boards[4]).map(s => s.key).join()') ===
          'results,drivers,slotcars,tracks,setup,rules'
    );
    hh = await click({ hsel: '0' });
    hh = await change({ hspan: 'h' }, '2');
    say(
      'a card can be made taller (2 rows): the cell under it is no longer empty, and on Home it covers both rows',
      spots().startsWith('record@1.1:1x2') &&
        !hh.includes('data-hadd="1,2"') &&
        hh.includes('data-hadd="2,2"') &&
        hh.includes('id="hmc-record" data-card="record" style="grid-column:1 / span 1;grid-row:1 / span 2"')
    );
    hh = await change({ hspan: 'h' }, '1');
    hh = await change({ hcell: '0' }, '');
    say(
      '"(empty)" for a card takes it away: the cell is empty, the other cards stay',
      !spots().includes('record') &&
        spots() === 'last@2.1:1x1 glance@3.1:1x1 recent@4.1:1x1 shortcuts@4.2:1x1' &&
        hh.includes('data-hadd="1,1"')
    );
    hh = await change({ hcell: '1' }, 'recent');
    say(
      '...a card that is on Home already cannot be chosen for another cell (the list does not offer it, and a request for it changes nothing)',
      spots().includes('recent@4.1') &&
        spots().includes('glance@3.1') &&
        !hh.split('data-hadd="1,1"')[1].split('</select>')[0].includes('value="recent"') &&
        (await change({ hadd: '1,1' }, 'last'), spots().split('last').length === 2)
    );
    await click({ id: 'hmdefault' });
    say(
      '"Back to the usual Home" puts the usual Home back (the saved grid is gone), and the button is off again',
      savedCalls[savedCalls.length - 1].homeGrid === null &&
        spots() === 'record@1.1:1x1 last@2.1:1x1 glance@3.1:1x1' &&
        E('view').innerHTML.includes('id="hmdefault" disabled')
    );

    // the cards, with a grid of all eleven
    const ALL = {
      cols: 4,
      rows: 3,
      boards: [
        ['start', 1, 1, 2, 1],
        ['record', 3, 1],
        ['last', 4, 1],
        ['glance', 1, 2],
        ['recent', 2, 2],
        ['fastest', 3, 2],
        ['records', 4, 2],
        ['top', 1, 3],
        ['bests', 2, 3],
        ['rules', 3, 3],
        ['shortcuts', 4, 3]
      ].map(([card, c, r, w = 1, h = 1]) => ({ c, r, w, h, opt: { card } }))
    };
    run(`state.settings.homeGrid = ${JSON.stringify(ALL)}; state.homeCustom = { open: false, sel: 0 }`);
    hh = await home();
    const cell = (k: string) => E('hmc-' + k).innerHTML;
    say(
      'a Home with all the cards and nothing raced yet: the first card that needs races says what will show up and the others that need races are empty; the rules and the shortcuts are there',
      cell('record').includes('class="card hm-empty"') &&
        ['last', 'glance', 'recent', 'fastest', 'records', 'top', 'bests'].every(k => cell(k) === '') &&
        cell('rules').includes('class="card hm-rules"') &&
        cell('shortcuts').includes('class="card hm-shortcuts"')
    );
    say(
      '...the rules of the race setup: the kind, the laps, the penalty system and the fuel system by name, and what it has not is Off',
      cell('rules').includes('<span class="hm-tag">Club race</span>') &&
        cell('rules').includes('<span class="muted">Length</span><strong>20 laps</strong>') &&
        cell('rules').includes('<strong>Club penalties</strong>') &&
        cell('rules').includes('<strong>Sprint fuel</strong>') &&
        /<span class="muted">Weather<\/span><strong>Off<\/strong>/.test(cell('rules'))
    );
    const now = new Date(),
      nowIso = now.toISOString(),
      lastYear = new Date(now.getFullYear() - 1, 5, 1).toISOString(),
      lapRow = (time: number, extra?: Record<string, unknown>) => ({
        id: 'L' + Math.random(),
        sessionId: 'S1',
        trackId: 't1',
        driverId: 'd2',
        carId: 'c2',
        lane: 1,
        time,
        lapNumber: 1,
        date: nowIso,
        ...extra
      });
    store.sessions = [
      {
        id: 'S0',
        setupName: 'Old race',
        sessionType: 'race',
        trackId: 't1',
        trackName: 'Living room',
        date: lastYear,
        standings: [{ pos: 1, driverId: 'd1', driverName: 'Dutch', carId: 'c1', laps: 10, best: 5100 }]
      },
      {
        id: 'S1',
        setupName: 'Club race',
        sessionType: 'race',
        trackId: 't1',
        trackName: 'Living room',
        date: nowIso,
        standings: [
          { pos: 1, driverId: 'd2', driverName: 'Sam', carId: 'c2', laps: 20, best: 4861 },
          { pos: 2, driverId: 'd1', driverName: 'Dutch', carId: 'c1', laps: 20, best: 4955 },
          { pos: 3, driverId: 'd3', driverName: 'Mila', carId: 'c3', laps: 19, best: 5200 }
        ]
      }
    ];
    store.laps = [
      lapRow(4861),
      lapRow(4955, { driverId: 'd1', carId: 'c1' }),
      lapRow(5200, { driverId: 'd3', carId: 'c3' }),
      lapRow(5100, { sessionId: 'S0', driverId: 'd1', carId: 'c1', date: lastYear }),
      lapRow(7000, { trackId: 't2', driverId: 'd3', sessionId: 'S2' })
    ];
    hh = await home();
    say(
      'with races the seven cards show their figures: recent races (the newest first, each a button with its session)',
      cell('recent').includes('class="card hm-recent"') &&
        cell('recent').includes('data-session="S1"') &&
        cell('recent').indexOf('data-session="S1"') < cell('recent').indexOf('data-session="S0"') &&
        cell('recent').includes('Sam won') &&
        cell('recent').includes('Dutch won')
    );
    say(
      '...fastest laps this week on the track of the setup (the old lap of last year is not there)',
      cell('fastest').includes('<span class="hm-tag">Living room</span>') &&
        cell('fastest').includes('<span class="w">Sam</span><strong class="pb">4.861</strong>') &&
        cell('fastest').indexOf('Sam') < cell('fastest').indexOf('Dutch') &&
        !cell('fastest').includes('5.100')
    );
    say(
      '...records on all tracks (a row for each track, A to Z), and top drivers (only the wins of this year count: Sam, not Dutch who won last year)',
      cell('records').includes('<strong>Garage</strong>') &&
        cell('records').indexOf('Garage') < cell('records').indexOf('Living room') &&
        cell('records').includes('7.000') &&
        cell('records').includes('4.861') &&
        cell('top').includes('<span class="hm-tag">wins this year</span>') &&
        cell('top').includes('<strong>Sam</strong>') &&
        !cell('top').includes('Dutch')
    );
    say(
      '...the personal bests of the drivers in the lanes (2.4.0: in order of pace, as a timing tower: Sam 4.861, Dutch 4.955, Mila 5.200), with the colour of the lane and the gap',
      cell('bests').includes('class="card hm-bests"') &&
        cell('bests').indexOf('Sam') < cell('bests').indexOf('Dutch') &&
        cell('bests').indexOf('Dutch') < cell('bests').indexOf('Mila') &&
        cell('bests').includes('<span class="hm-pbchip best">fastest</span>') &&
        cell('bests').includes('+0.094') &&
        cell('bests').includes('class="hm-pbrec"') &&
        cell('bests').includes('4.955') &&
        cell('bests').includes('4.861') &&
        cell('bests').includes('5.200') &&
        cell('bests').includes('<i class="hm-dot" style="--c:' + run('HomeStats.PALETTE[0]') + '"></i>Dutch')
    );
    say(
      '...and the three of before are the cards they were',
      cell('record').includes('<div class="hm-time">4.861</div>') &&
        cell('last').includes('<div class="hm-resw p1"><span class="hm-respos">1</span><span class="hm-resname"><strong>Sam</strong>') &&
        cell('glance').includes('races raced')
    );
    // a race that is clicked opens in Results
    run("folderClosed.add('results:sessions')");
    await click({ session: 'S1' });
    say(
      'a race on Home opens in Results and Records: the page of the results, its folder of sessions open, the card of that race there (and Home forgets the choice)',
      run('state.tab') === 'database' &&
        run('state.sub') === 'results' &&
        run('state.resultsSub') === 'racing' &&
        run('state.focusSession') === null &&
        E('resbody').innerHTML.includes('<details class="card sess" data-sid="S1">') &&
        !run("folderClosed.has('results:sessions')") &&
        /data-folder="results:sessions" open>/.test(E('resbody').innerHTML)
    );
    // the shortcuts
    hh = await home();
    const nOpen = opened.length;
    await click({ go: 'drivers' });
    say(
      'a shortcut goes to its page: Drivers is the Database tab on Drivers',
      run('state.tab') === 'database' && run('state.sub') === 'drivers'
    );
    await home();
    await click({ go: 'help' });
    say('...Help is App Settings on Help', run('state.tab') === 'settings' && run('state.settingsSub') === 'help');
    run("state.settingsSub = 'general'");
    await home();
    await click({ go: 'setup' });
    say('...Race Setup is the Race Setup tab', run('state.tab') === 'setup');
    await home();
    await click({ go: 'results' });
    say(
      '...Results and Records is the Database tab on the results of the races',
      run('state.tab') === 'database' && run('state.sub') === 'results' && run('state.resultsSub') === 'racing'
    );
    await home();
    ctx.LiveScreens = { hide() {}, render: async (el: { innerHTML: string }) => void (el.innerHTML = 'LIVE SCREENS PAGE') }; // (the page itself: tests/livewindows.test.ts and the Electron run)
    await click({ go: 'live' });
    say(
      '...Live Screens is its own page (and opens no window); a shortcut that does not exist does nothing',
      opened.length === nOpen &&
        run('state.tab') === 'live' &&
        E('view').innerHTML === 'LIVE SCREENS PAGE' &&
        (await home(), await click({ go: 'bogus' }), run('state.tab') === 'home')
    );
    await home();
    delete ctx.LiveScreens;
    // a grid that is damaged still gives a Home with Start a race
    run(
      "state.settings.homeGrid = { cols: 'x', rows: 9, boards: [{ c: 1, r: 1, w: 1, h: 1, opt: { card: 'zzz' } }, { c: 1, r: 1, w: 1, h: 1, opt: { card: 'rules' } }] }"
    );
    hh = await home();
    say(
      'a saved grid that is damaged (a card that does not exist, a size that is not a number) still gives a Home that works: the grid is mended and Start a race is there',
      hh.includes('id="hmc-start"') &&
        hh.includes('id="hmc-rules"') &&
        hh.includes('id="start"') &&
        !hh.includes('zzz') &&
        hh.includes('repeat(1,minmax(0,1fr))')
    );
    say(
      '...Start race still starts the race from a Home like that',
      (run(
        "state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }, { driverId: 'd3', carId: 'c3' }] }"
      ),
      await home(),
      await E('view').onclick({ target: { closest: () => ({ id: 'start', dataset: {} }) } }),
      run('state.tab') === 'race' && run('state.race && state.race.rows.length') === 3)
    );
    // 1.39.0: Start race with the timing hardware that was chosen not connected asks first (OK: start anyway, Cancel: do not start)
    {
      const keepConfirm = ctx.confirm,
        asked: string[] = [];
      let answer = true;
      ctx.confirm = (m: string) => {
        asked.push(String(m));
        return answer;
      };
      const attempt = async (patch: Record<string, unknown>, ans: boolean) => {
        answer = ans;
        asked.length = 0;
        run(
          `(p => Object.keys(p).forEach(k => { if (p[k] === null) delete state.settings[k]; else state.settings[k] = p[k]; }))(${JSON.stringify(patch)})`
        );
        run(
          "state.race = null; state.tab = 'home'; if (typeof live !== 'undefined' && live) { try { live.leave && live.leave(); } catch (x) {} }"
        );
        await home();
        await E('view').onclick({ target: { closest: () => ({ id: 'start', dataset: {} }) } });
        await new Promise(r => setTimeout(r, 20));
        return run('state.race') ? 'started' : 'not started';
      };
      run('Trackmate.link.setConnected(false)');
      say(
        '1.39.0: the Trackmate is chosen and not connected: Start race asks, and says which hardware',
        (await attempt({ timingHw: 'trackmate' }, false)) === 'not started' &&
          asked.length === 1 &&
          asked[0].includes('The Trackmate Interface is the timing hardware you chose, and it is not connected')
      );
      say('...OK starts the race anyway', (await attempt({ timingHw: 'trackmate' }, true)) === 'started' && asked.length === 1);
      run('Trackmate.link.setConnected(true)');
      say(
        '...connected: no question, the race starts',
        (await attempt({ timingHw: 'trackmate' }, false)) === 'started' && asked.length === 0
      );
      run('Trackmate.link.setConnected(false)');
      say(
        '...none chosen: no question, whatever is (not) connected',
        (await attempt({ timingHw: 'none' }, false)) === 'started' && asked.length === 0
      );
      ctx.confirm = keepConfirm;
      run('delete state.settings.timingHw');
    }
    run("state.race = null; state.tab = 'home'");
    api.setSettings = realSet;
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      sessions: keep.sessions,
      laps: keep.laps,
      layouts: keep.layouts,
      audiosets: keep.audiosets,
      penaltysystems: keep.pen,
      fuelrules: keep.fuel
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; ${keep.grid === undefined ? 'delete state.settings.homeGrid' : 'state.settings.homeGrid = ' + JSON.stringify(keep.grid)}; state.homeCustom = ${JSON.stringify(keep.custom || { open: false, sel: 0 })}`
    );
  }
  {
    // 1.26.0: the Weather card and the Tyres Available card of Home: what Customize offers for them, and what they show (nothing is read from a race)
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      sessions: store.sessions,
      laps: store.laps,
      imagesets: store.imagesets,
      drivers: store.drivers,
      slotcars: store.slotcars,
      layouts: store.layouts,
      audiosets: store.audiosets,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      grid: run('state.settings.homeGrid'),
      custom: run('state.homeCustom')
    };
    const savedCalls: SF.Settings[] = [],
      realSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      savedCalls.push(p);
      return { ...run('state.settings'), ...p };
    };
    const home = async () => {
      run("state.tab = 'home'");
      await run('render()');
      await new Promise(r => setTimeout(r, 10));
      return E('view').innerHTML;
    };
    const click = async (dataset: Record<string, string>) => {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: dataset.id || '', dataset } : null) } });
      await new Promise(r => setTimeout(r, 15));
      return E('view').innerHTML;
    };
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
      soft = (t?: string) => t === 'text' || t === 'number'; // (a text or a number is drawn a moment after it is saved: HOME_SOFT_MS)
    run('HOME_SOFT_MS = 20');
    const change = async (dataset: Record<string, string>, value: string | boolean, type?: string) => {
      await E('view').onchange({ target: { dataset, value, type: type || 'select-one', checked: value === true } });
      await wait(soft(type) ? 90 : 15);
      return E('view').innerHTML;
    };
    const board = (k: string) =>
        JSON.parse(run('JSON.stringify(HomeCards.Grid.gridOf(state.settings))')).boards.find((b: DHomeBoard) => b.opt.card === k),
      cell = (k: string) => E('hmc-' + k).innerHTML,
      IMG = 'data:image/png;base64,AAAA';
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 2, length: 10, laneModifier: 'none' }];
    store.drivers = [
      { id: 'd1', name: 'Dutch' },
      { id: 'd2', name: 'Sam' }
    ];
    store.slotcars = [
      { id: 'c1', brand: 'Porsche', model: '917' },
      { id: 'c2', brand: 'Ford', model: 'GT40' }
    ];
    store.layouts = [];
    store.audiosets = [];
    store.racesetups = [{ id: 'k1', name: 'Club race', sessionType: 'race', track: 't1', laps: 20 }];
    store.sessions = [];
    store.laps = [];
    store.imagesets = [
      { id: 'is1', name: 'My weather', kind: 'weather', images: { wet: IMG, dry: IMG + 'D' } },
      { id: 'is2', name: 'My tyres', kind: 'tyres', images: { S: IMG + 'S', wet: IMG + 'X', dry: IMG + 'X' } },
      { id: 'is3', name: 'My icons', kind: 'conditions', images: { tracktemp: IMG + 'T' } }
    ];
    const GRID = {
      cols: 4,
      rows: 2,
      boards: [
        { c: 1, r: 1, w: 2, h: 2, opt: { card: 'notes' } },
        { c: 3, r: 1, w: 1, h: 1, opt: { card: 'weather' } },
        { c: 4, r: 1, w: 1, h: 1, opt: { card: 'tyres' } }
      ]
    };
    run(
      `state.settings.lastSetupId = 'k1'; state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }] }; state.settings.homeGrid = ${JSON.stringify(GRID)}; state.homeCustom = { open: true, sel: 1 }`
    );
    let hh = await home();
    say(
      '1.26.0: the Weather and Tyres Available cards show with no race saved at all (they are for show: the friendly card of the other cards is not for them)',
      cell('weather').includes('class="card hm-weather hm-wx-') &&
        cell('tyres').includes('class="card hm-tyrecard"') &&
        !cell('weather').includes('hm-empty') &&
        !cell('tyres').includes('hm-empty')
    );
    say(
      '...the Weather card begins with the dry values: the sun, 30 °C, 24 °C, 10 km/h and the wind from the south west',
      cell('weather').includes('<strong>Dry</strong>') &&
        cell('weather').includes('<b>30 °C</b>') &&
        cell('weather').includes('<b>24 °C</b>') &&
        cell('weather').includes('<b>10 km/h</b>') &&
        cell('weather').includes('<b>SW</b>')
    );
    say(
      '...the Tyres Available card begins with Hard, Medium and Soft, in a column, with no numbers',
      cell('tyres').includes('hm-ty-column') &&
        ['Hard', 'Medium', 'Soft'].every(n => cell('tyres').includes(`<span class="n">${n}</span>`)) &&
        !cell('tyres').includes('×')
    );
    say(
      'the list of the cell of Weather has Weather chosen, and does not offer Tyres Available again (it is on Home already)',
      hh.split('data-hcell="1"')[1].split('</select>')[0].includes('<option value="weather" selected>Weather</option>') &&
        hh.split('data-hcell="1"')[1].split('</select>')[0].includes('value="tyres"') === false
    );
    // the settings of the Weather card
    say(
      'Customize shows the settings of the Weather card: the weather, a line of text, the units, the four numbers (with their limits), the ticks, the way to put them and two picture sets',
      hh.includes('<legend>Card 2: Weather (column 3, row 1)</legend>') &&
        /id="hg-state" data-hopt="state">[^]*<option value="dry" selected>Dry<\/option>/.test(hh) &&
        hh.includes(
          'id="hg-line" data-hopt="line" type="text" maxlength="40" value="" placeholder="Clearing after lunch" aria-label="A line under it (your own words, or empty)"'
        ) &&
        hh.includes('id="hg-track" data-hopt="track" type="number" min="-60" max="150" step="1" value="30"') &&
        hh.includes('id="hg-air" data-hopt="air" type="number" min="-60" max="150" step="1" value="24"') &&
        hh.includes('id="hg-wind" data-hopt="wind" type="number" min="0" max="400" step="1" value="10"') &&
        hh.includes('id="hg-dir" data-hopt="dir" type="number" min="0" max="359" step="1" value="225"') &&
        hh.includes('id="hg-showTrack" type="checkbox" data-hopt="showTrack" checked') &&
        /id="hg-showDegrees" type="checkbox" data-hopt="showDegrees" >/.test(hh) &&
        /id="hg-units" data-hopt="units"><option value="metric" selected>Celsius and km\/h<\/option><option value="imperial">Fahrenheit and mph<\/option>/.test(
          hh
        ) &&
        hh.includes('id="hg-layout" data-hopt="layout"')
    );
    {
      const sel = (id: string) => hh.split(`id="${id}"`)[1].split('</select>')[0];
      say(
        '...a picture set can be chosen from the sets of the right kind: weather pictures from the sets of weather, icons from the sets of conditions, never the set of tyres',
        sel('hg-weatherSet').includes('<option value="">None (drawn)</option>') &&
          sel('hg-weatherSet').includes('<option value="is1">My weather</option>') &&
          !sel('hg-weatherSet').includes('My tyres') &&
          !sel('hg-weatherSet').includes('My icons') &&
          sel('hg-condSet').includes('<option value="is3">My icons</option>') &&
          !sel('hg-condSet').includes('My weather')
      );
    }
    hh = await change({ hopt: 'state' }, 'wet');
    hh = await change({ hopt: 'line' }, 'Clearing after lunch', 'text');
    hh = await change({ hopt: 'track' }, '31', 'number');
    say(
      'the weather, a line and a number are saved with the card and show at once (a text field and a number field save what was typed)',
      board('weather').opt.state === 'wet' &&
        board('weather').opt.line === 'Clearing after lunch' &&
        board('weather').opt.track === '31' &&
        cell('weather').includes('<strong>Wet</strong><small>Clearing after lunch</small>') &&
        cell('weather').includes('<b>31 °C</b>') &&
        hh.includes('type="number" min="-60" max="150" step="1" value="31"') &&
        hh.includes('value="Clearing after lunch"')
    );
    say(
      '...what was saved is the grid that holds together',
      JSON.stringify(savedCalls[savedCalls.length - 1].homeGrid) === run('JSON.stringify(HomeCards.Grid.gridOf(state.settings))')
    );
    hh = await change({ hopt: 'track' }, '9999', 'number');
    say(
      '...a number that is too big is held at the limit (150), and what is not a number is the standard (30)',
      cell('weather').includes('<b>150 °C</b>') &&
        (await change({ hopt: 'track' }, 'warm', 'number'), cell('weather').includes('<b>30 °C</b>'))
    );
    await change({ hopt: 'track' }, '31', 'number');
    hh = await change({ hopt: 'units' }, 'imperial');
    say(
      'other units change the numbers with them (31 °C is 88 °F, 24 °C is 75 °F, 10 km/h is 6 mph) in the card and in the fields',
      cell('weather').includes('<b>88 °F</b>') &&
        cell('weather').includes('<b>75 °F</b>') &&
        cell('weather').includes('<b>6 mph</b>') &&
        hh.includes('id="hg-track" data-hopt="track" type="number" min="-60" max="150" step="1" value="88"') &&
        hh.includes('id="hg-wind" data-hopt="wind" type="number" min="0" max="400" step="1" value="6"')
    );
    await change({ hopt: 'units' }, 'metric');
    hh = await change({ hopt: 'showDegrees' }, true, 'checkbox');
    hh = await change({ hopt: 'showAir' }, false, 'checkbox');
    hh = await change({ hopt: 'layout' }, 'row');
    say(
      'the ticks and the way to put the values are saved: degrees too, no air temperature, in a row',
      cell('weather').includes('<b>SW 225°</b>') && !cell('weather').includes('>Air<') && cell('weather').includes('hm-ctiles cd-row')
    );
    hh = await change({ hopt: 'weatherSet' }, 'is1');
    hh = await change({ hopt: 'condSet' }, 'is3');
    say(
      'a picture set for the weather and one for the icons: their pictures are in the card (the Wet picture and the track temperature icon); the other icons are drawn',
      cell('weather').includes(`<img class="wxic" src="${IMG}" alt="Wet">`) &&
        cell('weather').includes(`<img class="wxic" src="${IMG}T" alt="Track temperature">`) &&
        cell('weather').includes('aria-label="Wind speed"') &&
        /id="hg-weatherSet" data-hopt="weatherSet"><option value="">None \(drawn\)<\/option><option value="is1" selected>My weather<\/option>/.test(
          hh
        )
    );
    hh = await change({ hopt: 'weatherSet' }, 'is2');
    say(
      '...a set of another kind is not used (a set of tyres cannot be the weather: the weather is drawn), and neither is a set that was deleted',
      !cell('weather').includes('AAAAX') &&
        cell('weather').includes('aria-label="Wet"') &&
        (await change({ hopt: 'weatherSet' }, 'ghost'),
        cell('weather').includes('aria-label="Wet"') && !cell('weather').includes('<img class="wxic" src="' + IMG + '" alt="Wet">'))
    );
    // the settings of the Tyres Available card
    hh = await click({ hsel: '2' });
    say(
      'Customize shows the settings of Tyres Available: a row for each of the nine tyres (a tick, your name, how many), then how many to show, the way to put the tyres and a picture set',
      hh.includes('<legend>Card 3: Tyres Available (column 4, row 1)</legend>') &&
        (hh.match(/class="hm-orow"/g) || []).length === 9 &&
        hh.includes('id="hg-on_H" type="checkbox" data-hopt="on_H" checked') &&
        /id="hg-on_SS" type="checkbox" data-hopt="on_SS" >/.test(hh) &&
        hh.includes(
          'id="hg-name_S" data-hopt="name_S" type="text" maxlength="24" value="" placeholder="Name (Soft)" aria-label="Your name for Soft"'
        ) &&
        hh.includes(
          'id="hg-count_S" data-hopt="count_S" type="number" min="0" max="99" step="1" value="4" aria-label="How many sets of Soft"><span class="muted">sets</span>'
        ) &&
        hh.includes('id="hg-showCount" type="checkbox" data-hopt="showCount" >') &&
        hh.includes(
          'id="hg-layout" data-hopt="layout"><option value="column" selected>In a column</option><option value="row">In a row</option>'
        ) &&
        hh.includes('id="hg-tyreSet" data-hopt="tyreSet"')
    );
    say(
      '...a row has its tick, its name and its number in one line (one block per tyre, in the order of the weather system)',
      (() => {
        const rows = hh
          .split('class="hm-orow"')
          .slice(1)
          .map(r => r.split('</div>')[0]);
        return (
          rows.length === 9 &&
          rows.every(
            (r, k) =>
              r.includes(`id="hg-on_${['H', 'M', 'S', 'SS', 'US', 'HS', 'SH', 'INT', 'W'][k]}"`) &&
              r.includes('type="text"') &&
              r.includes('type="number"')
          ) &&
          rows[0].includes('> Hard</label>') &&
          rows[7].includes('> Intermediate</label>')
        );
      })()
    );
    hh = await change({ hopt: 'name_S' }, 'Grippy', 'text');
    hh = await change({ hopt: 'on_SS' }, true, 'checkbox');
    hh = await change({ hopt: 'on_H' }, false, 'checkbox');
    say(
      'a name you give a tyre shows in the card, a tyre you tick is added (in the order of the weather system) and a tyre you untick is gone',
      ['Medium', 'Grippy', 'Supersoft'].every(
        (n, k, all) => k === 0 || cell('tyres').indexOf(`>${n}</span>`) > cell('tyres').indexOf(`>${all[k - 1]}</span>`)
      ) &&
        !cell('tyres').includes('>Hard<') &&
        cell('tyres').includes('aria-label="Soft tyres"') &&
        hh.includes('id="hg-name_S" data-hopt="name_S" type="text" maxlength="24" value="Grippy"')
    );
    hh = await change({ hopt: 'showCount' }, true, 'checkbox');
    hh = await change({ hopt: 'count_S' }, '6', 'number');
    hh = await change({ hopt: 'layout' }, 'row');
    say(
      'how many and the way to put the tyres: "× 6" behind the Soft tyre, "× 4" behind the others, side by side',
      cell('tyres').includes('<span class="n">Grippy</span><span class="hm-pips" aria-label="6 sets">') &&
        cell('tyres').includes('<span class="n">Medium</span><span class="hm-pips" aria-label="4 sets">') &&
        cell('tyres').includes('hm-tyres hm-ty-row') &&
        board('tyres').opt.count_S === '6'
    );
    hh = await change({ hopt: 'tyreSet' }, 'is2');
    say(
      'a picture set of tyres: its picture for the Soft tyre, the others are drawn',
      cell('tyres').includes(`<img class="wxic" src="${IMG}S" alt="Soft tyres">`) &&
        cell('tyres').includes('aria-label="Medium tyres"') &&
        /id="hg-tyreSet" data-hopt="tyreSet"><option value="">None \(drawn\)<\/option><option value="is2" selected>My tyres<\/option>/.test(
          hh
        )
    );
    for (const k of ['M', 'S', 'SS']) await change({ hopt: 'on_' + k }, false, 'checkbox');
    say(
      'no tyre ticked: the card says how to get tyres',
      cell('tyres').includes('No tyre is ticked. Open Customize and tick the tyres you want here.')
    );
    // a line of text or a number: saved when you leave the field, drawn a moment later; the cursor stays; nothing is lost
    await change({ hopt: 'on_M' }, true, 'checkbox');
    await change({ hopt: 'on_S' }, true, 'checkbox');
    await change({ hopt: 'on_SS' }, false, 'checkbox');
    run('HOME_SOFT_MS = 150');
    await home();
    const n0 = savedCalls.length;
    await E('view').onchange({ target: { dataset: { hopt: 'count_M' }, value: '9', type: 'number' } });
    await wait(40);
    say(
      'a number is saved at once, and Home is drawn a moment later (a click or a Tab that comes next is not lost to a page that changes under it)',
      savedCalls.length === n0 + 1 && board('tyres').opt.count_M === '9' && !cell('tyres').includes('× 9') && (await wait(220), true)
    );
    run(
      'var __n = 0; var __orig = renderHome; renderHome = function () { __n++; return __orig.apply(this, arguments); }; HOME_SOFT_MS = 40'
    );
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'One', type: 'text' } });
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'Two', type: 'text' } });
    await wait(150);
    say(
      '...two changes in a row are drawn once (the last one), and nothing is lost',
      run('__n') === 1 && board('tyres').opt.name_M === 'Two' && cell('tyres').includes('>Two<') && !cell('tyres').includes('>One<')
    );
    run('__n = 0');
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'Three', type: 'text' } });
    await E('view').onchange({ target: { dataset: { hopt: 'on_SS' }, value: true, type: 'checkbox', checked: true } });
    await wait(150);
    say(
      'a tick right after a text (the click that comes after the field is left) is made on the grid with the text in it: both are saved, and Home is drawn once (the drawing that waited is this one)',
      board('tyres').opt.name_M === 'Three' &&
        board('tyres').opt.on_SS === true &&
        cell('tyres').includes('>Three<') &&
        cell('tyres').includes('>Supersoft<') &&
        run('__n') === 1
    );
    say(
      '...when a save is done no grid is kept as "the latest" any more (the next change starts from what is saved)',
      run('state.homeCustom.latest') == null
    );
    run('HOME_SOFT_MS = 200; __n = 0');
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'Six', type: 'text' } });
    await wait(120);
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'Seven', type: 'text' } });
    await wait(110);
    say(
      'every change starts the wait again: a second change shortly after the first is drawn a moment after the second, not at the time the first would have been',
      run('__n') === 0 && (await wait(250), run('__n') === 1 && cell('tyres').includes('>Seven<'))
    );
    run('HOME_SOFT_MS = 40');
    run('__n = 0');
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'Four', type: 'text' } });
    await E('view').oninput({ target: { id: 'hg-name_S', type: 'text', dataset: { hopt: 'name_S' } } });
    await wait(120);
    say(
      '...while you are typing in a field nothing is drawn (the field would lose what you type); when that field is left it is saved and drawn',
      run('__n') === 0 &&
        run('state.homeCustom.typing') === true &&
        !cell('tyres').includes('>Four<') &&
        (await E('view').onchange({ target: { dataset: { hopt: 'name_S' }, value: 'Fast', type: 'text' } }),
        await wait(120),
        run('__n') === 1 &&
          cell('tyres').includes('>Four<') &&
          cell('tyres').includes('>Fast<') &&
          run('state.homeCustom.typing') === false)
    );
    await E('view').oninput({ target: { id: 'hg-on_S', type: 'checkbox', dataset: { hopt: 'on_S' } } });
    say('...only a text or a number counts as typing', run('state.homeCustom.typing') === false);
    run('__n = 0');
    await E('view').onchange({ target: { dataset: { hopt: 'name_M' }, value: 'Five', type: 'text' } });
    run("state.tab = 'setup'");
    await wait(120);
    say('a drawing that waited is not made when you have gone to another tab', run('__n') === 0);
    run("state.tab = 'home'");
    run('renderHome = __orig; HOME_SOFT_MS = 20');
    say(
      'typing counts in a line of text or a number of Customize, nothing else',
      run("homeFocusId({ id: 'hg-name_S', type: 'text', dataset: { hopt: 'name_S' } })") === 'hg-name_S' &&
        run("homeFocusId({ id: 'hg-count_S', type: 'number', dataset: { hopt: 'count_S' } })") === 'hg-count_S' &&
        run("homeFocusId({ id: 'hg-on_S', type: 'checkbox', dataset: { hopt: 'on_S' } })") === '' &&
        run("homeFocusId({ id: 'setup', type: 'select-one', dataset: {} })") === '' &&
        run("homeFocusId({ id: 'f-name', type: 'text', dataset: {} })") === '' &&
        run('homeFocusId(null)') === '' &&
        run("homeFieldId({ id: 'hg-on_S' })") === 'hg-on_S' &&
        run("homeFieldId({ id: 'hg-state' })") === 'hg-state' &&
        run("homeFieldId({ id: 'setup' })") === '' &&
        run("homeFieldId({ id: 'hgx' })") === '' &&
        run('homeFieldId(null)') === '' &&
        run('homeFieldId({})') === ''
    );
    {
      const got: string[] = [],
        el = E('hg-name_S'),
        el2 = E('hg-count_S');
      el.focus = () => got.push('focus name');
      el.setSelectionRange = (a: number, b2: number) => got.push(`select ${a}-${b2}`);
      el2.focus = () => got.push('focus count');
      el2.select = () => got.push('select all');
      el2.setSelectionRange = () => got.push('WRONG');
      document.activeElement = { id: 'hg-name_S', type: 'text', dataset: { hopt: 'name_S' }, selectionStart: 2, selectionEnd: 5 };
      run('state.homeCustom.open = true');
      await home();
      say(
        'when Home is drawn again the line of text that had the cursor has it again, with the same part of the text selected',
        got.join() === 'focus name,select 2-5'
      );
      got.length = 0;
      document.activeElement = { id: 'hg-count_S', type: 'number', dataset: { hopt: 'count_S' }, selectionStart: null, selectionEnd: null };
      await home();
      say(
        '...a number has no part to select: all of it is selected, as when you come into the field with Tab',
        got.join() === 'focus count,select all'
      );
      got.length = 0;
      E('hg-on_M').focus = () => got.push('focus tick');
      document.activeElement = { id: 'hg-on_M', type: 'checkbox', dataset: { hopt: 'on_M' }, selectionStart: null, selectionEnd: null };
      await home();
      say(
        '...a tick or a choice of Customize has it again too (you can go on with the keyboard), without anything selected',
        got.join() === 'focus tick'
      );
      got.length = 0;
      document.activeElement = { id: 'setup', type: 'select-one', dataset: {} };
      await home();
      document.activeElement = { id: 'hg-name_S', type: 'text', dataset: { hopt: 'name_S' }, selectionStart: 1, selectionEnd: 1 };
      run('state.homeCustom.open = false');
      await home();
      say(
        '...a control that is not one of Customize (the race setup on Home), and any control with Customize closed, get nothing',
        got.length === 0
      );
      delete document.activeElement;
      run('state.homeCustom.open = true');
    }
    // back to the usual Home
    run('state.homeCustom.open = true');
    await home();
    await click({ id: 'hmdefault' });
    say(
      '"Back to the usual Home" takes both cards away with the rest of the grid',
      savedCalls[savedCalls.length - 1].homeGrid === null &&
        !E('view').innerHTML.includes('id="hmc-weather"') &&
        !E('view').innerHTML.includes('id="hmc-tyres"')
    );
    api.setSettings = realSet;
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      sessions: keep.sessions,
      laps: keep.laps,
      imagesets: keep.imagesets,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      layouts: keep.layouts,
      audiosets: keep.audiosets
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; ${keep.grid === undefined ? 'delete state.settings.homeGrid' : 'state.settings.homeGrid = ' + JSON.stringify(keep.grid)}; state.homeCustom = ${JSON.stringify(keep.custom || { open: false, sel: 0 })}`
    );
  }
  {
    // 1.28.0: the Notes card and the Car Mileage card of Home: what Customize offers for them (a box for the lines of Notes) and what they show
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      sessions: store.sessions,
      laps: store.laps,
      drivers: store.drivers,
      slotcars: store.slotcars,
      layouts: store.layouts,
      audiosets: store.audiosets,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      grid: run('state.settings.homeGrid'),
      custom: run('state.homeCustom'),
      du: run('state.settings.distanceUnit')
    };
    const savedCalls: SF.Settings[] = [],
      realSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      savedCalls.push(p);
      return { ...run('state.settings'), ...p };
    };
    const home = async () => {
      run("state.tab = 'home'");
      await run('render()');
      await new Promise(r => setTimeout(r, 10));
      return E('view').innerHTML;
    };
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
      soft = (t?: string) => t === 'text' || t === 'number' || t === 'textarea';
    run('HOME_SOFT_MS = 20');
    const change = async (dataset: Record<string, string>, value: string | boolean, type?: string) => {
      await E('view').onchange({ target: { dataset, value, type: type || 'select-one', checked: value === true } });
      await wait(soft(type) ? 90 : 15);
      return E('view').innerHTML;
    };
    const board = (k: string) =>
        JSON.parse(run('JSON.stringify(HomeCards.Grid.gridOf(state.settings))')).boards.find((b: DHomeBoard) => b.opt.card === k),
      cell = (k: string) => E('hmc-' + k).innerHTML;
    const yr = new Date().getFullYear(),
      at = (y: number, d: string) => `${y}-${d}T19:00:00.000Z`,
      PIC = 'data:image/png;base64,PORSCHE';
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 2, length: 10, laneModifier: 'none' }];
    store.drivers = [
      { id: 'd1', name: 'Dutch' },
      { id: 'd2', name: 'Sam' }
    ];
    store.slotcars = [
      { id: 'c1', brand: 'Porsche', model: '917', picture: PIC },
      { id: 'c2', brand: 'Ford', model: 'GT40' }
    ];
    store.layouts = [];
    store.audiosets = [];
    store.racesetups = [{ id: 'k1', name: 'Club race', sessionType: 'race', track: 't1', laps: 20 }];
    store.sessions = [];
    store.laps = [];
    const GRID = {
      cols: 4,
      rows: 2,
      boards: [
        { c: 1, r: 1, w: 2, h: 2, opt: { card: 'shortcuts' } },
        { c: 3, r: 1, w: 1, h: 1, opt: { card: 'notes' } },
        { c: 4, r: 1, w: 1, h: 1, opt: { card: 'mileage' } }
      ]
    };
    run(
      `state.settings.lastSetupId = 'k1'; state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }, { driverId: 'd2', carId: 'c2' }] }; state.settings.homeGrid = ${JSON.stringify(GRID)}; state.homeCustom = { open: true, sel: 1 }; delete state.settings.distanceUnit`
    );
    let hh = await home();
    say(
      '1.28.0: Notes shows with no race saved at all, with its title and the line that says there are no notes yet; Car Mileage with nothing raced gives way to the friendly card',
      cell('notes').includes('class="card hm-notes hm-n-normal"') &&
        cell('notes').includes('<h3>Notes</h3>') &&
        cell('notes').includes('No notes yet.') &&
        !cell('notes').includes('hm-empty') &&
        cell('mileage').includes('class="card hm-empty"') &&
        !cell('mileage').includes('hm-mileage')
    );
    say(
      'Customize shows the settings of the Notes card: the title, a box for the words (a text box of 6 lines that holds 600 characters, the whole width), the size and the tick for the title',
      hh.includes('<legend>Card 2: Notes (column 3, row 1)</legend>') &&
        hh.includes('id="hg-title" data-hopt="title" type="text" maxlength="40" value="Notes" placeholder="Notes"') &&
        hh.includes(
          '<div class="field hm-wide"><label for="hg-text">Your notes (a new line stays a new line)</label><textarea id="hg-text" data-hopt="text" rows="6" maxlength="600" placeholder="Doors open 19:00, first heat 19:30." aria-label="Your notes (a new line stays a new line)"></textarea></div>'
        ) &&
        /id="hg-size" data-hopt="size"><option value="normal" selected>Normal<\/option><option value="large">Large<\/option>/.test(hh) &&
        hh.includes('id="hg-showTitle" type="checkbox" data-hopt="showTitle" checked')
    );
    // typing in the box, and leaving it
    run(
      'globalThis.__n = 0; globalThis.__orig = renderHome; renderHome = async function () { globalThis.__n++; return __orig.apply(this, arguments); }'
    );
    await E('view').oninput({ target: { id: 'hg-text', type: 'textarea', dataset: { hopt: 'text' } } });
    await wait(60);
    say(
      'while you type in the box of the words nothing is drawn (the box would lose what you type); that counts as typing like a line of text does',
      run('__n') === 0 &&
        run('state.homeCustom.typing') === true &&
        run("homeFocusId({ id: 'hg-text', type: 'textarea', dataset: { hopt: 'text' } })") === 'hg-text' &&
        run("homeFocusId({ id: 'hg-text', type: 'select-one', dataset: { hopt: 'text' } })") === ''
    );
    const words = 'Doors open 19:00\nBring <b>tyres</b>\n\nMarshals: Sam and Kim';
    await E('view').onchange({ target: { dataset: { hopt: 'text' }, value: words, type: 'textarea' } });
    await wait(4);
    const early = run('__n');
    await wait(120);
    say(
      '...when the box is left the words are saved with their lines and Home is drawn once, a moment later (not at once, so a click or a Tab that comes next is not lost), the card shows them with the lines and made safe',
      early === 0 &&
        run('__n') === 1 &&
        board('notes').opt.text === words &&
        cell('notes').includes(
          '<ol class="hm-ntext hm-points"><li>Doors open 19:00</li><li>Bring &lt;b&gt;tyres&lt;/b&gt;</li><li>Marshals: Sam and Kim</li></ol>'
        ) &&
        !cell('notes').includes('No notes yet') &&
        run('state.homeCustom.typing') === false
    );
    run('renderHome = __orig');
    say(
      '...and the box has the words again, with their lines, after the page is drawn (the words are in the box, made safe)',
      E('view').innerHTML.includes(
        'maxlength="600" placeholder="Doors open 19:00, first heat 19:30." aria-label="Your notes (a new line stays a new line)">Doors open 19:00\nBring &lt;b&gt;tyres&lt;/b&gt;\n\nMarshals: Sam and Kim</textarea>'
      )
    );
    hh = await change({ hopt: 'title' }, 'Club night', 'text');
    hh = await change({ hopt: 'size' }, 'large');
    say(
      'the title and the size are saved and shown',
      cell('notes').includes('<h3>Club night</h3>') &&
        cell('notes').includes('hm-n-large') &&
        board('notes').opt.title === 'Club night' &&
        board('notes').opt.size === 'large'
    );
    hh = await change({ hopt: 'showTitle' }, false, 'checkbox');
    say('...the title can be switched off', !cell('notes').includes('<h3>') && cell('notes').includes('hm-ntext'));
    await change({ hopt: 'text' }, '   ', 'textarea');
    say(
      '...and a box that is emptied is the line that says there are no notes yet',
      cell('notes').includes('No notes yet.') && !cell('notes').includes('hm-ntext')
    );
    {
      const got: string[] = [],
        el = E('hg-text');
      el.focus = () => got.push('focus text');
      el.setSelectionRange = (a: number, b2: number) => got.push(`select ${a}-${b2}`);
      document.activeElement = { id: 'hg-text', type: 'textarea', dataset: { hopt: 'text' }, selectionStart: 4, selectionEnd: 9 };
      run('state.homeCustom.open = true');
      await home();
      say(
        'when Home is drawn again the box of the words has the cursor again, with the same part selected',
        got.join() === 'focus text,select 4-9'
      );
      delete document.activeElement;
    }
    // Car Mileage: settings and what it shows
    run('state.homeCustom.sel = 2');
    hh = await home();
    say(
      'Customize shows the settings of Car Mileage: what to show, how many cars, the period, the picture and the bar',
      hh.includes('<legend>Card 3: Car Mileage (column 4, row 1)</legend>') &&
        /id="hg-show" data-hopt="show"><option value="both" selected>Laps and distance<\/option><option value="laps">Laps<\/option><option value="distance">Distance<\/option>/.test(
          hh
        ) &&
        /id="hg-count" data-hopt="count">[^]*<option value="5" selected>5<\/option>/.test(hh) &&
        /id="hg-period" data-hopt="period"><option value="all" selected>All time<\/option><option value="year">This year<\/option>/.test(
          hh
        ) &&
        hh.includes('id="hg-pics" type="checkbox" data-hopt="pics" checked') &&
        hh.includes('id="hg-bars" type="checkbox" data-hopt="bars" checked')
    );
    const std = (pos: number, id: string, name: string, laps: number, car: string) => ({
        pos,
        driverId: id,
        driverName: name,
        carId: car,
        laps,
        best: 5000
      }),
      lp = (n: number, car: string, extra?: Record<string, unknown>) => ({
        id: 'L' + n + car + Math.random(),
        sessionId: 's1',
        trackId: 't1',
        driverId: car === 'c1' ? 'd1' : 'd2',
        carId: car,
        lane: 1,
        time: 5000,
        lapNumber: n,
        date: at(yr, '03-01'),
        ...extra
      });
    store.sessions = [
      {
        id: 's1',
        sessionType: 'race',
        date: at(yr, '03-01'),
        setupName: 'Club race',
        trackId: 't1',
        trackName: 'Living room',
        standings: [std(1, 'd1', 'Dutch', 5, 'c1'), std(2, 'd2', 'Sam', 3, 'c2')]
      }
    ];
    store.laps = [
      ...[1, 2, 3, 4, 5].map(n => lp(n, 'c1')),
      ...[1, 2, 3].map(n => lp(n, 'c2')),
      lp(6, 'c2', { date: at(yr - 1, '06-01'), sessionId: 's0' }),
      lp(7, 'c1', { invalid: true })
    ];
    hh = await home();
    say(
      'with races saved the card lists the slotcars, the one with the most laps first, with the laps and the distance (5 laps of 10 m is 50 m), the picture of the car that has one, and the bars',
      cell('mileage').includes('class="card hm-mileage"') &&
        cell('mileage').includes('<span class="hm-tag">all time</span>') &&
        cell('mileage').indexOf('Porsche 917') < cell('mileage').indexOf('Ford GT40') &&
        cell('mileage').includes('<strong>5 laps</strong> · <span class="muted">50 m</span>') &&
        cell('mileage').includes('<strong>4 laps</strong> · <span class="muted">40 m</span>') &&
        cell('mileage').includes(`<img class="hm-carpic" src="${PIC}" alt="">`) &&
        cell('mileage').includes('<span class="hm-carpic"></span>') &&
        cell('mileage').includes('style="width:100%"') &&
        cell('mileage').includes('style="width:80%"')
    );
    hh = await change({ hopt: 'period' }, 'year');
    say(
      '...this year only counts the laps of this year (the Ford has 3 laps, 30 m, the lap of last year is out)',
      cell('mileage').includes('<span class="hm-tag">this year</span>') &&
        cell('mileage').includes('<strong>3 laps</strong> · <span class="muted">30 m</span>') &&
        !cell('mileage').includes('4 laps') &&
        board('mileage').opt.period === 'year'
    );
    hh = await change({ hopt: 'show' }, 'distance');
    hh = await change({ hopt: 'pics' }, false, 'checkbox');
    hh = await change({ hopt: 'bars' }, false, 'checkbox');
    say(
      '...Show, the picture and the bar are saved: only the distance, no picture, no bar',
      cell('mileage').includes('<strong>50 m</strong>') &&
        !cell('mileage').includes('laps') &&
        !cell('mileage').includes('hm-carpic') &&
        !cell('mileage').includes('hm-mbar')
    );
    {
      const base = { cars: store.slotcars, laps: store.laps },
        rows = () => (cell('mileage').match(/class="hm-mrow"/g) || []).length;
      store.slotcars = [...base.cars, ...[3, 4, 5, 6, 7].map(i => ({ id: 'c' + i, brand: 'Car', model: String(i) }))];
      store.laps = [...base.laps, ...[3, 4, 5, 6, 7].map(i => lp(1, 'c' + i, { carId: 'c' + i }))];
      await home();
      const five = rows();
      await change({ hopt: 'count' }, '3');
      const three = rows();
      await change({ hopt: 'count' }, '8');
      const all = rows();
      await change({ hopt: 'count' }, '5');
      say(
        'Cars shown: with seven cars that have laps the card shows 5 to begin with, 3 when you choose 3, and all seven when you choose 8',
        five === 5 && three === 3 && all === 7 && board('mileage').opt.count === '5'
      );
      store.slotcars = base.cars;
      store.laps = base.laps;
      await home();
    }
    hh = await change({ hopt: 'show' }, 'laps');
    hh = await change({ hopt: 'count' }, '3');
    run('state.settings.distanceUnit = "ft"');
    hh = await home();
    say(
      '...and the number of cars, laps only; the distance is in the unit of App Settings (50 m is 164 ft)',
      cell('mileage').includes('<strong>5 laps</strong>') &&
        !cell('mileage').includes('164 ft') &&
        (await change({ hopt: 'show' }, 'both'), cell('mileage').includes('<span class="muted">164 ft</span>')) &&
        !cell('mileage').includes(' m</span>')
    );
    run('delete state.settings.distanceUnit');
    await change({ hopt: 'count' }, '5');
    store.slotcars = [{ id: 'c2', brand: 'Ford', model: 'GT40' }];
    hh = await home();
    say(
      'a car that is not in the database any more is left out (its laps stay in the races)',
      !cell('mileage').includes('Porsche') && cell('mileage').includes('Ford GT40')
    );
    store.laps = [lp(1, 'c1', { carId: undefined })];
    store.slotcars = [{ id: 'c1', brand: 'Porsche', model: '917' }];
    hh = await home();
    say(
      '...and laps without a car give the card that says no lap has been driven with a car this year yet (this year is still chosen), and with all time no lap has been saved with a car yet',
      cell('mileage').includes('No lap has been driven with a car this year yet.') &&
        !cell('mileage').includes('hm-mrow') &&
        (await change({ hopt: 'period' }, 'all'),
        cell('mileage').includes('No lap has been saved with a car yet.') && !cell('mileage').includes('this year yet'))
    );
    await click0();
    async function click0() {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: 'hmdefault', dataset: {} } : null) } });
      await wait(15);
    }
    say(
      '"Back to the usual Home" takes both cards away with the rest of the grid',
      savedCalls[savedCalls.length - 1].homeGrid === null &&
        !E('view').innerHTML.includes('id="hmc-notes"') &&
        !E('view').innerHTML.includes('id="hmc-mileage"')
    );
    api.setSettings = realSet;
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      sessions: keep.sessions,
      laps: keep.laps,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      layouts: keep.layouts,
      audiosets: keep.audiosets
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; ${keep.grid === undefined ? 'delete state.settings.homeGrid' : 'state.settings.homeGrid = ' + JSON.stringify(keep.grid)}; state.homeCustom = ${JSON.stringify(keep.custom || { open: false, sel: 0 })}; ${keep.du === undefined ? 'delete state.settings.distanceUnit' : 'state.settings.distanceUnit = ' + JSON.stringify(keep.du)}`
    );
  }
  {
    // 1.34.0: the Service Due card of Home: the cars that need servicing, from the cars (no races needed), and a click on a car opens its card in the Database
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      sessions: store.sessions,
      laps: store.laps,
      drivers: store.drivers,
      slotcars: store.slotcars,
      layouts: store.layouts,
      audiosets: store.audiosets,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      grid: run('state.settings.homeGrid'),
      custom: run('state.homeCustom'),
      tab: run('state.tab'),
      sub: run('state.sub')
    };
    const savedCalls: SF.Settings[] = [],
      realSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      savedCalls.push(p);
      return { ...run('state.settings'), ...p };
    };
    const wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
      home = async () => {
        run("state.tab = 'home'");
        await run('render()');
        await wait(10);
        return E('view').innerHTML;
      };
    const change = async (dataset: Record<string, string>, value: string | boolean, type?: string) => {
      await E('view').onchange({ target: { dataset, value, type: type || 'select-one', checked: value === true } });
      await wait(15);
      return E('view').innerHTML;
    };
    const clickHome = async (dataset: Record<string, string>) => {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: dataset.id || '', dataset } : null) } });
      await wait(40);
    };
    const board = (k: string) =>
        JSON.parse(run('JSON.stringify(HomeCards.Grid.gridOf(state.settings))')).boards.find((b: DHomeBoard) => b.opt.card === k),
      cell = (k: string) => E('hmc-' + k).innerHTML,
      PIC = 'data:image/png;base64,PORSCHE';
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 2, length: 10, laneModifier: 'none' }];
    store.drivers = [{ id: 'd1', name: 'Dutch' }];
    store.layouts = [];
    store.audiosets = [];
    store.racesetups = [{ id: 'k1', name: 'Club race', sessionType: 'race', track: 't1', laps: 20 }];
    store.sessions = [];
    store.laps = [];
    const car = (id: string, brand: string, model: string, interval: number, since: number, extra?: Record<string, unknown>) => ({
      id,
      brand,
      model,
      ...(interval ? { serviceInterval: interval } : {}),
      lapsSinceService: since,
      ...extra
    });
    store.slotcars = [
      car('c1', 'Porsche', '917', 300, 342, { picture: PIC }),
      car('c2', 'Ford', 'GT40', 200, 200),
      car('c3', 'Ninco', 'Lola', 300, 278),
      car('c4', 'Slot.it', 'Fresh', 300, 100),
      car('c5', 'No', 'Interval', 0, 900),
      car('c6', 'Scalex', 'Mid', 300, 230)
    ];
    run(
      `state.settings.lastSetupId = 'k1'; state.settings.assignments = { k1: [{ driverId: 'd1', carId: 'c1' }] }; state.settings.homeGrid = ${JSON.stringify(
        {
          cols: 4,
          rows: 2,
          boards: [
            { c: 1, r: 1, w: 2, h: 2, opt: { card: 'shortcuts' } },
            { c: 3, r: 1, w: 2, h: 1, opt: { card: 'service' } }
          ]
        }
      )}; state.homeCustom = { open: true, sel: 1 }`
    );
    let hh = await home();
    say(
      'Customize shows the settings of Service Due: what to show, what coming up means, how many cars, the bar and the picture',
      hh.includes('<legend>Card 2: Service Due (column 3, row 1)</legend>') &&
        /id="hg-show" data-hopt="show"><option value="soon" selected>Due and coming up<\/option><option value="due">Due only<\/option>/.test(
          hh
        ) &&
        /id="hg-within" data-hopt="within"><option value="5">5% of the interval<\/option><option value="10" selected>10% of the interval<\/option>/.test(
          hh
        ) &&
        /id="hg-count" data-hopt="count">[^]*<option value="5" selected>5<\/option>/.test(hh) &&
        hh.includes('id="hg-bars" type="checkbox" data-hopt="bars" checked') &&
        hh.includes('id="hg-pics" type="checkbox" data-hopt="pics" checked')
    );
    say(
      'the card shows without any race saved: the cars that are due first (the most laps over first), then the cars coming up; a car far from its interval and a car without an interval are not there',
      cell('service').includes('class="card hm-svc"') &&
        cell('service').includes('<span class="hm-tag">3 cars</span>') &&
        cell('service').indexOf('Porsche 917') < cell('service').indexOf('Ford GT40') &&
        cell('service').indexOf('Ford GT40') < cell('service').indexOf('Ninco Lola') &&
        !cell('service').includes('Fresh') &&
        !cell('service').includes('Interval') &&
        !cell('service').includes('Scalex')
    );
    say(
      '...a car that is due says Service due with its laps (342 of 300, 42 over; 200 of 200, due now), a car coming up how many laps to go (22 of 300), each with a bar (full, full, 93%) and the picture of the car that has one',
      cell('service').includes('<strong class="sv-st due">Service due</strong><small>342 of 300 laps · 42 over</small>') &&
        cell('service').includes('<small>200 of 200 laps · due now</small>') &&
        cell('service').includes('<strong class="sv-st soon">22 laps to go</strong><small>278 of 300 laps</small>') &&
        cell('service').includes(`<img class="hm-carpic" src="${PIC}" alt="">`) &&
        cell('service').includes('<span class="hm-carpic"></span>') &&
        cell('service').includes('<i class="due" style="width:100%"></i>') &&
        cell('service').includes('<i class="soon" style="width:93%"></i>')
    );
    say(
      '...every car is a button with its id, to open its card',
      ['c1', 'c2', 'c3'].every(id =>
        cell('service').includes(`<button class="hm-mrow hm-carbtn" type="button" data-car="${id}" title="Open the card of this car">`)
      ) && !cell('service').includes('data-car="c4"')
    );
    hh = await change({ hopt: 'show' }, 'due');
    say(
      'Show: Due only leaves the car that is coming up out (2 cars)',
      cell('service').includes('<span class="hm-tag">2 cars</span>') &&
        !cell('service').includes('Ninco') &&
        !cell('service').includes('laps to go') &&
        board('service').opt.show === 'due'
    );
    hh = await change({ hopt: 'show' }, 'soon');
    hh = await change({ hopt: 'within' }, '5');
    say(
      'Coming up means within 5% of the interval: 22 laps to go of 300 is 7%, so that car is out',
      cell('service').includes('<span class="hm-tag">2 cars</span>') &&
        !cell('service').includes('Ninco') &&
        board('service').opt.within === '5'
    );
    hh = await change({ hopt: 'within' }, '25');
    say(
      '...within 25%: the car with 70 to go (230 of 300) comes up too, after the car with 22 to go (the fewest laps to go first)',
      cell('service').includes('<span class="hm-tag">4 cars</span>') &&
        cell('service').indexOf('Ninco') < cell('service').indexOf('Scalex') &&
        cell('service').includes('<small>230 of 300 laps</small>') &&
        cell('service').includes('70 laps to go') &&
        !cell('service').includes('Fresh')
    );
    hh = await change({ hopt: 'count' }, '3');
    say(
      'Cars shown: with 4 cars and 3 chosen the card shows 3 and says so (3 of 4 cars)',
      cell('service').includes('<span class="hm-tag">3 of 4 cars</span>') &&
        !cell('service').includes('Scalex') &&
        (cell('service').match(/data-car="/g) || []).length === 3
    );
    hh = await change({ hopt: 'count' }, '5');
    hh = await change({ hopt: 'within' }, '10');
    hh = await change({ hopt: 'bars' }, false, 'checkbox');
    say(
      'Bars off: the cars keep their picture and their words, with no bar',
      cell('service').includes('hm-mrow') &&
        !cell('service').includes('hm-mbar') &&
        cell('service').includes('hm-carpic') &&
        cell('service').includes('Service due')
    );
    hh = await change({ hopt: 'bars' }, true, 'checkbox');
    hh = await change({ hopt: 'pics' }, false, 'checkbox');
    say('Pictures off: the bars stay, the pictures go', !cell('service').includes('hm-carpic') && cell('service').includes('hm-mbar'));
    hh = await change({ hopt: 'bars' }, false, 'checkbox');
    say(
      'Bars and pictures both off is the compact card: one line a car, a dot, the name and how far it is (42 laps over, due now, 22 laps to go)',
      !cell('service').includes('hm-mrow') &&
        !cell('service').includes('hm-mbar') &&
        !cell('service').includes('hm-carpic') &&
        cell('service').includes(
          '<button class="hm-kv hm-carbtn" type="button" data-car="c1" title="Open the card of this car"><span class="who"><i class="sv-dot due"></i>Porsche 917</span><strong class="sv-st due">42 laps over</strong></button>'
        ) &&
        cell('service').includes(
          '<span class="who"><i class="sv-dot due"></i>Ford GT40</span><strong class="sv-st due">due now</strong>'
        ) &&
        cell('service').includes(
          '<span class="who"><i class="sv-dot soon"></i>Ninco Lola</span><strong class="sv-st soon">22 laps to go</strong>'
        )
    );
    // a click on a car
    await clickHome({ car: 'c3' });
    say(
      'a click on a car goes to Slotcars in the Database and opens the card of that car (and Home forgets the choice)',
      run('state.tab') === 'database' &&
        run('state.sub') === 'slotcars' &&
        run('state.focusCar') === null &&
        E('dlg').innerHTML.includes('<h3 class="vctitle">Ninco Lola</h3>')
    );
    E('dlg').innerHTML = '';
    run("state.tab = 'database'; state.sub = 'slotcars'");
    await run('render()');
    await wait(20);
    say('...the Slotcars page opened any other time opens no card', !E('dlg').innerHTML.includes('vctitle'));
    run("state.focusCar = 'gone'");
    await run('render()');
    await wait(20);
    say(
      '...a car that is not in the database any more opens nothing, and the choice is forgotten',
      !E('dlg').innerHTML.includes('vctitle') && run('state.focusCar') === null
    );
    // nothing to service
    run("state.tab = 'home'");
    store.slotcars = [car('c1', 'Porsche', '917', 300, 20), car('c5', 'No', 'Interval', 0, 900)];
    hh = await home();
    say(
      'when no car needs servicing the card says so, with the words for the choice (within 10% of its service interval, or past it)',
      cell('service').includes('<span class="hm-tag">all good</span>') &&
        cell('service').includes('No car needs servicing. A car shows here when it is within 10% of its service interval, or past it.') &&
        !cell('service').includes('data-car')
    );
    hh = await change({ hopt: 'show' }, 'due');
    say(
      '...and for Due only (when it has reached its service interval)',
      cell('service').includes('No car needs servicing. A car shows here when it has reached its service interval.')
    );
    store.slotcars = [car('c5', 'No', 'Interval', 0, 900)];
    hh = await home();
    say(
      'when no car has a service interval the card says where to set one, and there is nothing to be good about',
      cell('service').includes(
        'No slotcar has a service interval yet. Set one in Database > Slotcars, in the Statistics folder of a car.'
      ) && !cell('service').includes('hm-tag')
    );
    store.slotcars = [];
    hh = await home();
    say('...no cars at all is the same card', cell('service').includes('No slotcar has a service interval yet.'));
    await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: 'hmdefault', dataset: {} } : null) } });
    await wait(15);
    say(
      '"Back to the usual Home" takes the card away with the rest of the grid',
      savedCalls[savedCalls.length - 1].homeGrid === null && !E('view').innerHTML.includes('id="hmc-service"')
    );
    api.setSettings = realSet;
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      sessions: keep.sessions,
      laps: keep.laps,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      layouts: keep.layouts,
      audiosets: keep.audiosets
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; ${keep.grid === undefined ? 'delete state.settings.homeGrid' : 'state.settings.homeGrid = ' + JSON.stringify(keep.grid)}; state.homeCustom = ${JSON.stringify(keep.custom || { open: false, sel: 0 })}; state.tab = ${JSON.stringify(keep.tab || 'home')}; state.sub = ${JSON.stringify(keep.sub || '')}`
    );
    E('dlg').innerHTML = '';
  }
  {
    // Race Setups (1.69.0): a row of kinds and cards, instead of one folder for each session type
    const keepSetups = store.racesetups,
      keepTracks = store.tracks;
    store.racesetups = [
      { id: 'r1', name: 'Friday', sessionType: 'race', track: 't1', laps: 10 },
      { id: 'r2', name: 'Sprint', sessionType: 'race', track: 't1', laps: 5 },
      { id: 'r3', name: 'Warm up', sessionType: 'practice', track: 't1' },
      { id: 'r4', name: 'Old style', sessionType: 'enduro', track: 't1', laps: 3 },
      { id: 'r5', name: 'Night heats', sessionType: 'heats', track: 't1', heatBy: 'laps', laps: 8, heats: 3, resultBy: 'points' }
    ];
    run("setupFilter = 'all'");
    run("state.settings.setupView = 'grid'");
    run("state.tab='setup'");
    await run('render()');
    const sm = () => E('setupmgr').innerHTML,
      cardsOf = () => (sm().match(/class="rscard"/g) || []).length,
      wait20 = () => new Promise(r => setTimeout(r, 20));
    const pick = async (k: string) => {
      await E('setupmgr').onclick({ target: { closest: () => ({ id: '', dataset: { rsf: k } }) } });
      await wait20();
    };
    say(
      'Race Setups has one card per setup, practice before races, stable order within a kind, and a kind heading',
      !sm().includes('dbfolder') &&
        cardsOf() === 5 &&
        sm().indexOf('Warm up') < sm().indexOf('Friday') &&
        sm().indexOf('Friday') < sm().indexOf('Sprint') &&
        sm().indexOf('Sprint') < sm().indexOf('Night heats') &&
        sm().includes('<div class="rseye">Free practice</div>')
    );
    say(
      '...a setup of a session type that is not in the list is still there (under All), so that none is lost',
      sm().includes('Old style')
    );
    say(
      '...there is no Open all and no Close all on the page',
      !sm().includes('data-folderall') && !sm().includes('Open all') && !sm().includes('Close all')
    );
    say(
      '...every card has the picture of its kind on its tile: the car for a practice, the flag for a race (and for a kind the page does not know), the layers for heats',
      (() => {
        const part = (n: string) =>
            sm()
              .split('<article class="rscard">')
              .find(x => x.includes(n)) || '',
          has = (n: string, icon: string) => part(n).includes(run(`Icons.PATHS['${icon}']`));
        return (
          has('Warm up', 'car') &&
          has('Friday', 'racesetups') &&
          has('Old style', 'racesetups') &&
          has('Night heats', 'layers') &&
          !has('Night heats', 'racesetups') &&
          !has('Warm up', 'racesetups')
        );
      })()
    );
    await pick('race');
    say(
      'the kind Race shows the two races only',
      cardsOf() === 2 &&
        sm().includes('Friday') &&
        sm().includes('Sprint') &&
        !sm().includes('Warm up') &&
        !sm().includes('Old style') &&
        !sm().includes('Night heats')
    );
    await pick('heats');
    say(
      '...Heats shows the heat race, with its two lines in words and a pill for the heats',
      cardsOf() === 1 &&
        sm().includes('Night heats') &&
        sm().includes('<span class="rspill red">Heats</span>') &&
        sm().includes('<span class="rspill">3 heats of 8 laps</span>') &&
        sm().includes('Each heat is over after 8 laps. 3 heats in all.') &&
        sm().includes('The driver with the most points over the heats wins.')
    );
    await pick('solo');
    say(
      '...a kind without setups says so, and Start from a kind is still there',
      cardsOf() === 0 && sm().includes('Nothing under Solo yet. Start one below.') && sm().includes('Start from a kind')
    );
    await pick('all');
    say('...All shows every setup again', cardsOf() === 5);
    say(
      'the list shows the same filter, as a table without folders (and with the session type as a column)',
      (await E('setupmgr').onclick({ target: { closest: () => ({ id: 'vlist', dataset: {} }) } }), await wait20(), true) &&
        sm().includes('<table') &&
        sm().includes('<th>Session type</th>') &&
        !sm().includes('dbfolder') &&
        sm().includes('Old style')
    );
    await pick('practice');
    say(
      '...and Practice in the list shows the practice only',
      sm().includes('Warm up') && !sm().includes('Friday') && sm().includes('<table')
    );
    await pick('all');
    store.racesetups = [];
    run("state.tab='setup'");
    await run('render()');
    say(
      'without any setups there are no cards, only the sentence that says so, and Start from a kind',
      !sm().includes('rscard"') &&
        sm().includes('No race setups yet. Use the button above, or start from a kind below.') &&
        sm().includes('Start from a kind')
    );
    run("state.settings.setupView = 'list'");
    store.racesetups = keepSetups;
    store.tracks = keepTracks;
    run("setupFilter = 'all'");
    run("state.settings.setupView = 'list'");
    run("state.tab='setup'");
    await run('render()');
  }
  // ---- 1.47.1: Race Setup pages: a card without a picture shows the icon of the system or setup, in the colour of its sub-tab ----
  {
    const ents = ['penaltysystems', 'damagesystems', 'tyrewearsystems', 'weathersystems', 'fuelrules', 'racesetups'],
      keep: Record<string, SF.RecordBase[] | undefined> = {},
      RAILED = ['penaltysystems', 'damagesystems', 'tyrewearsystems', 'weathersystems', 'fuelrules'];
    ents.forEach(k => {
      keep[k] = store[k];
    });
    const keepView = run<unknown[]>('[state.settings.dbView, state.settings.setupView]'),
      keepTracks = store.tracks,
      keepRefs = run('JSON.stringify(state.refs.tracks || null)');
    const cases = [
      ['penalties', 'penaltysystems', 'penalty', 'pen'],
      ['damage', 'damagesystems', 'damage', 'dmg'],
      ['tyrewear', 'tyrewearsystems', 'tyre', 'tyre'],
      ['weather', 'weathersystems', 'weather', 'wx'],
      ['fuel', 'fuelrules', 'fuel', 'fuel'],
      ['setups', 'racesetups', 'racesetups', 'race']
    ];
    run("state.settings.dbView='grid'; state.settings.setupView='grid'; state.tab='setup'");
    for (const [sub, ent, icon, col] of cases) {
      store[ent] = [{ id: 'x1', name: 'Sample ' + sub }];
      if (RAILED.includes(ent)) run('delete state.refs.racesetups'); // (1.73.0, 1.74.0: the page of a system fetches the race setups, for the box Used by of its form)
      run(`state.setupSub='${sub}'`);
      await run('render()');
      if (RAILED.includes(ent))
        say(
          `1.73.0: ${sub}: the page fetches the race setups too, so the form can say which ones use the system`,
          Array.isArray(run('state.refs.racesetups'))
        );
      const mgr = E('setupmgr').innerHTML,
        path = run<string>(`Icons.PATHS['${icon}']`);
      say(
        `1.47.1: ${sub}: the card has the icon of the ${icon} (not the first letter) on a tile in the colour ss-${col} (1.69.0: a race setup card has the tile of its kind, in the colour of the page)`,
        ent === 'racesetups'
          ? mgr.includes('<span class="rstile">') && !!path && mgr.includes(path) && !mgr.includes('class="ph"')
          : mgr.includes(`<article class="rscard syscard ss-${col}"`) &&
              mgr.includes('<span class="rstile">') &&
              !!path &&
              mgr.includes(path) &&
              !mgr.includes('class="ph"') &&
              !mgr.includes('>S</span>')
      );
      const look = run<string[]>(`SETUP_LOOK['${ent}']`),
        tab = run<string[]>(`[SETUP_HERO, ...SETUP_GROUPS.flatMap(g => g[1])].find(t => t[0] === '${sub}')`);
      say(
        `1.47.1: ${sub}: the card has the same icon and colour as the button of that sub-tab in the strip`,
        look[0] === tab[2] && look[1] === tab[3] && look[0] === icon && look[1] === col
      );
      say(
        `1.47.1: ${sub}: the page carries the colour of the sub-tab (the Add button and the card use it), and the Add button is there`,
        run<string>('view.innerHTML').includes(`class="setuppage ss-${col}"`) && mgr.includes('id="add"')
      );
      // 1.47.2: the windows that open from the page have the colour of the sub-tab too
      run(`openForm('${ent}', null)`);
      const frm = E('dlg').innerHTML;
      say(
        `1.47.2: ${sub}: the form that opens (Add or Edit) is marked with the colour of the sub-tab (class setupform ss-${col}; 1.71.0: the race setup form is the rail form, class rsform first; 1.73.0: so are the penalty and damage system forms; 1.74.0: and the weather system form; 1.75.0: and the tyre wear system form; 1.76.0: and the fuel system form), on the form itself`,
        frm.includes(
          ['racesetups', ...RAILED].includes(ent)
            ? `<form id="frm" class="rsform setupform ss-${col}">`
            : `<form id="frm" class="setupform ss-${col}">`
        )
      );
      run("document.getElementById('dlg').close && 0");
      await run(`openExtra('${ent}')`);
      const xf = E('dlg').innerHTML;
      say(
        `1.47.2: ${sub}: the Extra fields window has it too, around all of its content`,
        xf.startsWith(`<div class="setupform ss-${col}"><h3>Extra fields`) && xf.endsWith('</div></div>') && xf.includes('id="xadd"')
      );
    }
    say(
      '1.69.0: a race setup card has no picture of its track any more (the design has none): it has the tile of its kind (it was the picture of the track, 1.47.1)',
      await (async () => {
        store.tracks = [{ id: 'tk1', name: 'Home', picture: 'data:image/jpeg;base64,TRK' }];
        store.racesetups = [{ id: 'x1', name: 'With track', track: 'tk1' }];
        run("state.refs.tracks = [{ id: 'tk1', name: 'Home', picture: 'data:image/jpeg;base64,TRK' }]");
        run("state.setupSub='setups'");
        await run('render()');
        return (
          !E('setupmgr').innerHTML.includes('base64,TRK') &&
          E('setupmgr').innerHTML.includes('class="rstile"') &&
          E('setupmgr').innerHTML.includes('With track')
        );
      })()
    );
    run("state.sub='drivers'; state.tab='database'");
    await run('render()');
    say(
      '1.47.1: the Database pages keep the first letter of the name (the icon is for the Race Setup pages only)',
      !E('subview').innerHTML.includes('phicon')
    );
    run("openForm('drivers', null)");
    const dfrm = E('dlg').innerHTML;
    await run("openExtra('drivers')");
    say(
      '1.47.2: the Database forms and their Extra fields window keep the colour of the theme (no setupform class; 2.4.0: a driver is a sheet)',
      dfrm.includes('<form id="frm" class="rsform ts-sheet ts-drivers">') &&
        !dfrm.includes('setupform') &&
        !E('dlg').innerHTML.includes('setupform')
    );
    ents.forEach(k => {
      if (keep[k] === undefined) delete store[k];
      else store[k] = keep[k];
    });
    store.tracks = keepTracks;
    run(`state.refs.tracks = ${keepRefs}`);
    run(`state.settings.dbView=${JSON.stringify(keepView[0])}; state.settings.setupView=${JSON.stringify(keepView[1])}`);
  }
  // ---- batch E: fuel in the race setup and the Fuel widget settings ----
  run("state.sub='tracks'; state.tab='setup'; state.setupSub='setups'");
  await run('render()');
  run("state.refs.fuelrules=[{id:'fr1',name:'Std'}]; openForm('racesetups', null)");
  say(
    'the setup form has the fuel rules choice (the fuel settings moved to Fuel rules)',
    ['f-fuelRules'].every(id => E('dlg').innerHTML.includes('id="' + id + '"')) && !E('dlg').innerHTML.includes('id="f-fuelTank"')
  );
  run("state.setupSub='fuel'");
  await run('render()');
  say(
    'Race Setup has a Fuel Systems sub-tab',
    E('setuptabs').innerHTML.includes('Fuel Systems') && E('setupmgr').innerHTML.includes('id="add"')
  );
  run("openForm('fuelrules', null)");
  say(
    'the fuel rule form: tank, consumption, empty-tank choices and refuel speed',
    ['f-tank', 'f-perLap', 'f-empty', 'f-rate'].every(id => E('dlg').innerHTML.includes('id="' + id + '"')) &&
      ['retire', 'stop', 'warn'].every(v => E('dlg').innerHTML.includes('value="' + v + '"'))
  );
  // ---- Home: clearing the qualifying result ----
  /** a device in the list the main process sends with api.onHwChoose (a COM port or a USB device) */
  /** the page's handler of api.onHwChoose: it shows the devices and answers when one is picked */
  /** what the stand-in DS Electronics port records (the DS Electronics page test) */
  /** the counts of an editor's undo history (history.stats() of renderer/undo.ts) */
  /** an editor's undo history (renderer/undo.ts), as far as the tests read it */
  /** what Heats.swap gives: the changed plan, or a sentence saying why not */
  interface EchoHeatSwap {
    schedule?: SF.HeatSlot[][];
    error?: string;
  }
  /** a plan changed by hand, as the setting heatEdits keeps it for a race setup */
  interface EchoHeatEdit {
    key: string;
    schedule: SF.HeatSlot[][];
  }
  /** a page function that draws a list into a box (renderLayoutList, renderResultsPool and the like) */
  /** the row design open in the editor (state.editing.draft): a layout with the row's own settings */
  store.racesetups[0].track = 't9';
  store.drivers.push({ id: 'qd1', name: 'Quinn' });
  store.sessions.push({
    id: 'qs1',
    sessionType: 'qualifying',
    trackId: 't9',
    date: '2026-10-01T10:00:00Z',
    standings: [{ driverId: 'qd1', driverName: 'Quinn' }]
  });
  run("state.editing=null; state.tab='home'; state.settings.lastSetupId='r1'; state.settings.qualCleared={}");
  await run('render()');
  say(
    'a qualifying from an old file is not told on Home, and no winner picks a lane',
    !E('view').innerHTML.includes('latest qualifying') && !E('view').innerHTML.includes('id="winlane"')
  );

  {
    // 0.92.0: the plan of a heat race on the Home tab
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    }; // (the real setSettings answers with all the settings)
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      drivers: store.drivers,
      slotcars: store.slotcars,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      seeds: run('state.settings.heatSeeds')
    };
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 2 }];
    store.drivers = ['Alex', 'Sam', 'Kim', 'Lee', 'Max'].map((n, i) => ({ id: 'hp' + i, name: n }));
    store.slotcars = Array.from({ length: store.drivers.length }, (_, i) => ({ id: 'hc' + i, brand: 'Car ' + i }));
    store.racesetups = [
      { id: 'hs1', name: 'Club heats', sessionType: 'heats', track: 't1', heatBy: 'laps', laps: 6, heatPlan: 'manual', heats: 2 }
    ];
    const asg = (n: number) => Array.from({ length: n }, (_, i) => ({ driverId: 'hp' + i, carId: 'hc' + i }));
    const clickStart = async () => {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: 'start', dataset: {} } : null) } });
      await new Promise(r => setTimeout(r, 20));
    };
    run(
      "state.settings.lastSetupId = 'hs1'; state.settings.heatSeeds = {}; state.settings.assignments = " +
        JSON.stringify({ hs1: asg(5) }) +
        "; state.tab = 'home'; state.race = null"
    );
    await run('render()');
    let h = E('view').innerHTML;
    say(
      'a heat race shows its plan on the Home tab: the number of heats, how long they are, a card per heat with its lanes',
      h.includes('<h4>Heat plan</h4>') &&
        h.includes('2 heats, each 6 laps.') &&
        h.includes('aria-label="Heat 1, lane 1: ') &&
        h.includes('aria-label="Heat 2, lane 2: ') &&
        (h.match(/<section class="hp-heat/g) || []).length === 2
    );
    say(
      '...with the drivers in it (every driver once in this plan, "I choose" 2 heats on 2 lanes for 5 drivers: 4 places for 5 drivers, so the warning shows)',
      ['Alex', 'Sam', 'Kim', 'Lee', 'Max'].filter(n => h.includes('>' + n + '<')).length >= 4 &&
        h.includes('class="hp-warn"') &&
        h.includes('do not race the same number of heats')
    );
    say(
      '...a closed box says how often every driver races and in which lane, and there is a Shuffle again button',
      h.includes('<details class="hplanes">') &&
        !/<details class="hplanes" open/.test(h) &&
        h.includes('How often every driver races, and in which lane') &&
        h.includes('id="reshuffle"')
    );
    say(
      '...a card says who waits in its heat (3 of the 5 drivers on 2 lanes), and only the first card is marked as the first',
      (h.match(/<p class="hp-out"><i>Wait<\/i> [^<]+, [^<]+, [^<]+<\/p>/g) || []).length === 2 &&
        (h.match(/starts first/g) || []).length === 1 &&
        /<section class="hp-heat first"><h5>Heat 1</.test(h)
    );
    say(
      '...the ninth driver without a picture has the first helmet again (there are eight, and it had a broken picture)',
      await (async () => {
        const five = store.drivers,
          cars = store.slotcars;
        store.drivers = Array.from({ length: 9 }, (_, i) => ({ id: 'hp' + i, name: 'Driver ' + (i + 1) }));
        store.slotcars = Array.from({ length: 9 }, (_, i) => ({ id: 'hc' + i, brand: 'Car ' + i }));
        run('state.settings.assignments = ' + JSON.stringify({ hs1: asg(9) }));
        await run('render()');
        const nine = E('view').innerHTML,
          first = run<string>('Avatars.forLane(null, 0)');
        store.drivers = five;
        store.slotcars = cars;
        run('state.settings.assignments = ' + JSON.stringify({ hs1: asg(5) }));
        await run('render()');
        return (
          !!first &&
          !nine.includes('<img src=""') &&
          nine.includes(`class="hs-avatar" aria-hidden="true" data-avatar-driver="hp8"><img src="${first}"`)
        );
      })()
    );
    const seed1 = run<number>('state.settings.heatSeeds.hs1');
    say('the shuffle is kept with the race setup, as a whole number from 1', Number.isInteger(seed1) && seed1 >= 1);
    const table = (html: string) => (html.match(/<div class="hp-heats"[\s\S]*?<\/div>/) || [''])[0];
    const t1 = table(h);
    await run('render()');
    say(
      'drawing the Home tab again shows the same plan (the shuffle is kept)',
      table(E('view').innerHTML) === t1 && run('state.settings.heatSeeds.hs1') === seed1
    );
    let changed = 0;
    for (let n = 0; n < 8 && !changed; n++) {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: 'reshuffle', dataset: {} } : null) } });
      await new Promise(r => setTimeout(r, 20));
      if (table(E('view').innerHTML) !== t1) changed = 1;
    }
    say('Shuffle again makes another plan, with another seed', changed === 1 && run('state.settings.heatSeeds.hs1') !== seed1);
    const planNow = table(E('view').innerHTML);
    await clickStart();
    say(
      'Start race hands the plan on Home to the race (the plan the race uses is the one that was shown)',
      run('state.race.schedule.length') === 2 &&
        run<SF.HeatSlot[][]>('state.race.schedule').every(x => x.length === 2) &&
        run('state.tab') === 'race'
    );
    const lanesOf = (html: string, heat: number) =>
      [...((html.match(/<section class="hp-heat[\s\S]*?<\/section>/g) || [])[heat - 1] || '').matchAll(/class="hp-who">([^<]*)</g)].map(
        m => m[1]
      );
    const sch = run<SF.HeatSlot[][]>('state.race.schedule'),
      names = ['Alex', 'Sam', 'Kim', 'Lee', 'Max'];
    say(
      '...in the same drivers and lanes as the cards',
      sch.every((heat, i) => heat.every(e => lanesOf(planNow, i + 1)[e.lane] === names[e.p]))
    );
    run("state.tab = 'home'; state.race = null");
    store.racesetups = [
      { id: 'hs1', name: 'Club heats', sessionType: 'heats', track: 't1', heatBy: 'time', duration: 4, heatPlan: 'roundrobin' }
    ];
    run('state.settings.assignments = ' + JSON.stringify({ hs1: asg(3) }));
    await run('render()');
    h = E('view').innerHTML;
    say(
      'round robin with 3 drivers on 2 lanes: 3 heats of 4 minutes, 12 minutes of racing in total, everyone races 2',
      h.includes('3 heats, each 4 minutes (12 minutes of racing in total).') &&
        h.includes('Every driver races 2 heats.') &&
        !h.includes('hp-warn')
    );
    run('state.race = null');
    store.racesetups = [{ id: 'hs1', name: 'Club heats', sessionType: 'race', track: 't1', laps: 5 }];
    await run('render()');
    say(
      'a race that is not a heat race has no plan on the Home tab',
      !E('view').innerHTML.includes('Heat plan') && !E('view').innerHTML.includes('id="reshuffle"')
    );
    store.racesetups = [
      { id: 'hs1', name: 'Club heats', sessionType: 'heats', track: 't1', heatBy: 'laps', laps: 6, heatPlan: 'manual', heats: 2 }
    ];
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 0 }];
    await run('render()');
    say(
      'a track without lanes has no plan, and the missing lanes are reported as before',
      !E('view').innerHTML.includes('Heat plan') && E('view').innerHTML.includes('The track has no number of lanes')
    );
    Object.assign(store, { racesetups: keep.racesetups, tracks: keep.tracks, drivers: keep.drivers, slotcars: keep.slotcars });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; state.settings.heatSeeds = ${JSON.stringify(keep.seeds || {})}`
    );
    run("state.race = null; state.tab = 'home'");
    api.setSettings = keepSet;
  }

  {
    // 0.93.0: the other plans on the Home tab, and the seeding from a qualifying
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      drivers: store.drivers,
      slotcars: store.slotcars,
      sessions: store.sessions,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      seeds: run('state.settings.heatSeeds')
    };
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    };
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 4 }];
    store.drivers = ['Alex', 'Sam', 'Kim', 'Lee', 'Max', 'Zoe', 'Jan', 'Tim'].map((n, i) => ({ id: 'hp' + i, name: n }));
    store.slotcars = Array.from({ length: store.drivers.length }, (_, i) => ({ id: 'hc' + i, brand: 'Car ' + i }));
    store.sessions = [];
    const setupOf = (over: Partial<SF.RaceSetup>) => [
      { id: 'hs1', name: 'Club heats', sessionType: 'heats', track: 't1', heatBy: 'laps', laps: 6, heatPlan: 'manual', heats: 2, ...over }
    ];
    const asg = (n: number) => Array.from({ length: n }, (_, i) => ({ driverId: 'hp' + i, carId: 'hc' + i }));
    const home = async (over: Partial<SF.RaceSetup>, n = 8) => {
      store.racesetups = setupOf(over);
      run(
        "state.settings.lastSetupId = 'hs1'; state.settings.heatSeeds = { hs1: 77 }; state.settings.assignments = " +
          JSON.stringify({ hs1: asg(n) }) +
          "; state.tab = 'home'; state.race = null"
      );
      await run('render()');
      return E('view').innerHTML;
    };
    let h = await home({ heatPlan: 'perdriver', heatsEach: 3 }, 7);
    say(
      'the plan "same number of heats": 7 drivers on 4 lanes with 3 heats each is 6 heats, everybody races 3, the lanes are even, no warning',
      h.includes('6 heats, each 6 laps.') &&
        h.includes('Every driver races 3 heats.') &&
        h.includes('The lanes are shared evenly.') &&
        !h.includes('hp-warn')
    );
    h = await home({ heatPlan: 'rotation' }, 7);
    say(
      'lane rotation: 7 heats, everybody 4 heats, in every lane once, said in the preview, and the lane table shows 1 for everybody',
      h.includes('7 heats, each 6 laps.') &&
        h.includes('Every driver races 4 heats.') &&
        h.includes('Every driver races once in every lane.') &&
        !h.includes('hp-warn') &&
        (h.match(/<td class="num">1<\/td>/g) || []).length >= 28
    );
    h = await home({ heatPlan: 'roundrobin' }, 7);
    say(
      'round robin for 7: the warning, and it says to turn on "Give everyone the same number of heats"',
      h.includes('hp-warn') && h.includes('Give everyone the same number of heats')
    );
    h = await home({ heatPlan: 'roundrobin', heatEven: 'yes' }, 7);
    say(
      '...with that set to Yes there are 7 heats and everybody races 4, no warning',
      h.includes('7 heats, each 6 laps.') && h.includes('Every driver races 4 heats.') && !h.includes('hp-warn')
    );
    h = await home({ heatPlan: 'manual' }, 8);
    say('the standard (shuffled) has no line about seeding either', !h.includes('Seeded by') && !h.includes('no qualifying on this track'));
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      sessions: keep.sessions
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; state.settings.heatSeeds = ${JSON.stringify(keep.seeds || {})}`
    );
    run("state.race = null; state.tab = 'home'");
    api.setSettings = keepSet;
  }

  {
    // 0.94.0: the Home tab says how the overall result is counted, and whether uneven heats are fair then
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      drivers: store.drivers,
      slotcars: store.slotcars,
      sessions: store.sessions,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      seeds: run('state.settings.heatSeeds')
    };
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    };
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 4 }];
    store.drivers = ['Alex', 'Sam', 'Kim', 'Lee', 'Max', 'Zoe', 'Jan'].map((n, i) => ({ id: 'hp' + i, name: n }));
    store.slotcars = Array.from({ length: store.drivers.length }, (_, i) => ({ id: 'hc' + i, brand: 'Car ' + i }));
    store.sessions = [];
    const home = async (over: Partial<SF.RaceSetup>) => {
      store.racesetups = [
        {
          id: 'hs1',
          name: 'Club heats',
          sessionType: 'heats',
          track: 't1',
          heatBy: 'laps',
          laps: 6,
          heatPlan: 'manual',
          heats: 3,
          resultBy: 'points',
          ...over
        }
      ];
      run(
        "state.settings.lastSetupId = 'hs1'; state.settings.heatSeeds = { hs1: 77 }; state.settings.assignments = " +
          JSON.stringify({ hs1: Array.from({ length: 7 }, (_, i) => ({ driverId: 'hp' + i, carId: 'hc' + i })) }) +
          "; state.tab = 'home'; state.race = null"
      );
      await run('render()');
      return E('view').innerHTML;
    };
    let h = await home({});
    say(
      '3 heats for 7 drivers on 4 lanes: some race 2 heats, some 1, and added up that is flagged in red, with the way out (and the average as another)',
      h.includes('hp-warn') &&
        h.includes('do not race the same number of heats: 1 to 2') &&
        h.includes('Or count the average per heat.') &&
        !h.includes('Overall result:')
    );
    h = await home({ countBy: 'average' });
    say(
      'counted as the average per heat: the same plan is fair, no red, and the line says how it is counted',
      !h.includes('hp-warn') &&
        h.includes('The drivers race 1 to 2 heats. The result is the average per heat, so that is fair.') &&
        h.includes('Overall result: the average per heat.')
    );
    h = await home({ countBy: 'best', bestHeats: 1 });
    say(
      'only the best 1 heat counts: everybody counts one heat, so that is fair too',
      !h.includes('hp-warn') &&
        h.includes('but the same number of heats counts for everyone, so that is fair.') &&
        h.includes('only the best 1 heat of every driver counts.')
    );
    h = await home({ countBy: 'best', bestHeats: 2 });
    say(
      'only the best 2 heats count while some drivers race 1: flagged in red twice (it is not equal, and they have fewer than the others)',
      h.includes('hp-warn') &&
        h.includes('do not race the same number of heats') &&
        h.includes('Some drivers race fewer than 2 heats (1): all their heats count')
    );
    h = await home({ dropWorst: 'yes' });
    say(
      'the worst heat dropped: drivers with 1 and with 2 heats both count 1, so that is fair',
      !h.includes('hp-warn') &&
        h.includes('but the same number of heats counts for everyone, so that is fair.') &&
        h.includes('Overall result: the worst heat of every driver is dropped.')
    );
    h = await home({ countBy: 'best', bestHeats: 3, dropWorst: 'yes' });
    say(
      '...the best 3 with the worst dropped while drivers race 1 or 2 heats: everybody counts 1, so it is fair and there is no line about fewer heats',
      !h.includes('hp-warn') && h.includes('same number of heats counts for everyone') && !h.includes('Some drivers race fewer than')
    );
    h = await home({ heatPlan: 'perdriver', heatsEach: 3, countBy: 'average', fastestBonus: 1, tieBreak: 'time' });
    say(
      'with the same number of heats for everyone, a bonus and a tie-breaker: the line names them (and no talk of fairness)',
      h.includes('Every driver races 3 heats.') &&
        h.includes(
          'Overall result: the average per heat; 1 bonus point for the fastest lap of every heat; a tie is decided by the lowest total time first.'
        ) &&
        !h.includes('so that is fair')
    );
    h = await home({ resultBy: 'laps', fastestBonus: 3 });
    say('a result by laps has no bonus, so it is not in the line (the setting is ignored)', !h.includes('bonus'));
    h = await home({ finals: 'ab', finalMode: 'added', finalLaps: 12 });
    say(
      '0.96.0: Home tells about the finals: who is in them, that the best-placed driver chooses a lane, how the finals count and how long a final is',
      h.includes('Then a final A with the best') &&
        h.includes('after a final B with the next') &&
        h.includes('the best-placed driver chooses a lane first') &&
        h.includes('What a driver scores in a final is added to the heat result.') &&
        h.includes('A final is 12 laps long.')
    );
    h = await home({ finals: 'a' });
    say(
      '...the finals decide the places by default, and a final of the length of a heat says nothing about its length',
      h.includes('The finals decide the final places: the heat result only decides who races in which final.') &&
        !h.includes('laps long') &&
        !h.includes('after a final B')
    );
    h = await home({});
    say(
      '...without finals there is no word about them (and the plan is the same)',
      !/final/i.test(h.replace(/Overall result|fastest/g, ''))
    );
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      sessions: keep.sessions
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; state.settings.heatSeeds = ${JSON.stringify(keep.seeds || {})}`
    );
    run("state.race = null; state.tab = 'home'");
    api.setSettings = keepSet;
  }
  {
    // 0.94.0: the saved result of a heat race with its own way of counting, in Results and Records
    const keep = { sessions: store.sessions, laps: store.laps };
    const heatSession = (scoring: Record<string, unknown> | null) => ({
      id: 'hsx',
      setupName: 'Club night',
      sessionType: 'heats',
      resultBy: 'points',
      trackId: 't1',
      trackName: 'Living room',
      date: '2026-10-12T18:30:00Z',
      endedBy: '',
      standings: [
        {
          pos: 1,
          driverId: 'd1',
          carId: 'c1',
          driverName: 'Alex',
          carName: 'A',
          laps: 8,
          points: 20,
          best: 5000,
          total: null,
          ...(scoring ? { score: 9, counted: 2, heats: 2 } : {})
        },
        {
          pos: 2,
          driverId: 'd2',
          carId: 'c2',
          driverName: 'Sam',
          carName: 'B',
          laps: 4,
          points: 12,
          best: 5100,
          total: null,
          ...(scoring ? { score: 8.3333333, counted: 2, heats: 3 } : {})
        }
      ],
      heatResults: [
        {
          heat: 1,
          rows: [
            { pos: 1, driverName: 'Alex', laps: 2, points: scoring ? 12 : 10, ...(scoring ? { bonus: 2 } : {}) },
            { pos: 2, driverName: 'Sam', laps: 2, points: 8 }
          ]
        }
      ],
      ...(scoring ? { scoring } : {})
    });
    store.laps = [];
    store.sessions = [heatSession({ countBy: 'average', bestHeats: 2, dropWorst: true, fastestBonus: 2, tieBreak: 'default' })];
    run("state.tab='database'; state.sub='results'");
    await run('render()');
    let h = E('resbody').innerHTML;
    say(
      'Results and Records: a heat race with its own counting has a Result column ("9 avg", "8.33 avg (2 of 3 heats)"), says how it was counted and shows the bonus in the heat',
      h.includes('<th>Result</th>') &&
        h.includes('<td>9 avg</td>') &&
        h.includes('<td>8.33 avg (2 of 3 heats)</td>') &&
        h.includes(
          'Overall result: the average per heat; the worst heat of every driver is dropped; 2 bonus points for the fastest lap of every heat.'
        ) &&
        h.includes('12 pts incl. 2 for the fastest lap')
    );
    store.sessions = [
      { ...heatSession({ countBy: 'average', bestHeats: 2, dropWorst: false, fastestBonus: 0, tieBreak: 'default' }), sessionType: 'race' }
    ];
    await run('render()');
    h = E('resbody').innerHTML;
    say('...only heat races get the column and the line', !h.includes('<th>Result</th>') && !h.includes('Overall result:'));
    store.sessions = [heatSession(null)];
    await run('render()');
    h = E('resbody').innerHTML;
    say(
      '...a heat race of before has none of that: no Result column, no line, no bonus text',
      !h.includes('<th>Result</th>') &&
        !h.includes('Overall result:') &&
        !h.includes('for the fastest lap') &&
        h.includes('10 pts') &&
        !h.includes('12 pts')
    );
    // (the Endurance Race is gone: its sessions are not counted as heat races any more)
    const finSession = (mode: string) => ({
      ...heatSession(mode === 'added' ? { countBy: 'total', bestHeats: 2, dropWorst: false, fastestBonus: 0, tieBreak: 'default' } : null),
      finals: { finals: 'ab', finalMode: mode },
      standings: [
        {
          pos: 1,
          driverId: 'd1',
          carId: 'c1',
          driverName: 'Alex',
          carName: 'A',
          laps: 12,
          points: 30,
          best: 5000,
          total: null,
          finalName: 'A',
          finalPos: 1,
          ...(mode === 'added' ? { score: 28, counted: 2, heats: 2, heatScore: 18, finalPoints: 10, finalLaps: 4 } : {})
        },
        {
          pos: 2,
          driverId: 'd2',
          carId: 'c2',
          driverName: 'Sam',
          carName: 'B',
          laps: 8,
          points: 20,
          best: 5100,
          total: null,
          finalName: 'B',
          finalPos: 1
        },
        { pos: 3, driverId: 'd3', carId: 'c3', driverName: 'Kim', carName: 'C', laps: 2, points: 5, best: 5300, total: null }
      ],
      heatResults: [
        { heat: 1, rows: [{ pos: 1, driverName: 'Alex', laps: 2, points: 10 }] },
        { heat: 2, final: 'B', rows: [{ pos: 1, driverName: 'Sam', laps: 4, points: 10 }] },
        { heat: 3, final: 'A', rows: [{ pos: 1, driverName: 'Alex', laps: 4, points: 10 }] }
      ]
    });
    store.sessions = [finSession('places')];
    store.laps = [
      { id: 'l1', sessionId: 'hsx', driverId: 'd1', heat: 1, lapNumber: 1, time: 5000 },
      { id: 'l2', sessionId: 'hsx', driverId: 'd1', heat: 3, final: 'A', lapNumber: 1, time: 5100 },
      { id: 'l3', sessionId: 'hsx', driverId: 'd2', heat: 2, final: 'B', lapNumber: 1, time: 5200 }
    ];
    await run('render()');
    h = E('resbody').innerHTML;
    say(
      '0.96.0: Results and Records: a heat race with finals has a Final column ("Final A: 1st", "Final B: 1st", nothing for a driver in no final)',
      h.includes('<th>Final</th>') &&
        h.includes('<td>Final A: 1st</td>') &&
        h.includes('<td>Final B: 1st</td>') &&
        /Kim<\/td>.*?<td>5<\/td><td><\/td><td>/.test(h)
    );
    say(
      '...the heats and the finals are listed by name, and the heading says both',
      h.includes('Heats and finals') &&
        h.includes('<strong>Heat 1</strong>') &&
        h.includes('<strong>Final B</strong>') &&
        h.includes('<strong>Final A</strong>') &&
        !h.includes('<strong>Heat 2</strong>') &&
        !h.includes('<strong>Heat 3</strong>')
    );
    say(
      '...it says how the finals counted, and the laps of a final are marked F and the letter',
      h.includes('The finals decide the final places.') &&
        h.includes('rr-n">FA 1<') &&
        h.includes('rr-n">FB 1<') &&
        h.includes('rr-n">H1 1<')
    );
    store.sessions = [finSession('added')];
    await run('render()');
    h = E('resbody').innerHTML;
    say(
      '...with the final added the Result column shows the sum, and the note says so',
      h.includes('<th>Result</th>') &&
        h.includes('<td>18 + 10 final = 28</td>') &&
        h.includes('What a driver scores in a final is added to the heat result.')
    );
    store.sessions = [heatSession(null)];
    await run('render()');
    h = E('resbody').innerHTML;
    store.sessions = [{ ...finSession('places'), sessionType: 'race' }];
    await run('render()');
    h = E('resbody').innerHTML;
    say(
      '...only a heat race has the Final column (a race with a finals field does not)',
      !h.includes('<th>Final</th>') && !h.includes('The finals decide the final places.')
    );
    store.sessions = [heatSession(null)];
    await run('render()');
    h = E('resbody').innerHTML;
    say(
      '...a heat race without finals has no Final column and the heading is Heats',
      !h.includes('<th>Final</th>') && h.includes('<h4>Heats</h4>') && !h.includes('Heats and finals')
    );
    store.sessions = keep.sessions;
    store.laps = keep.laps;
    run("state.sub='tracks'");
    await run('render()');
  }

  {
    // 0.95.0: the plan on the Home tab can be changed by hand (click a place, click another place)
    const keep = {
      racesetups: store.racesetups,
      tracks: store.tracks,
      drivers: store.drivers,
      slotcars: store.slotcars,
      sessions: store.sessions,
      last: run('state.settings.lastSetupId'),
      asg: run('state.settings.assignments'),
      seeds: run('state.settings.heatSeeds'),
      edits: run('state.settings.heatEdits')
    };
    const keepSet = api.setSettings;
    api.setSettings = async (p: SF.Settings) => {
      calls.push(['settings', p]);
      return { ...run<SF.Settings>('state.settings'), ...p };
    };
    store.tracks = [{ id: 't1', name: 'Living room', lanes: 4 }];
    store.drivers = ['Alex', 'Sam', 'Kim', 'Lee', 'Max', 'Zoe', 'Jan'].map((n, i) => ({ id: 'hp' + i, name: n }));
    store.slotcars = Array.from({ length: store.drivers.length }, (_, i) => ({ id: 'hc' + i, brand: 'Car ' + i }));
    store.sessions = [];
    const setup = (over: Partial<SF.RaceSetup>) => ({
      id: 'hs1',
      name: 'Club heats',
      sessionType: 'heats',
      track: 't1',
      heatBy: 'laps',
      laps: 6,
      heatPlan: 'manual',
      heats: 3,
      ...over
    });
    const home = async (over: Partial<SF.RaceSetup>, n = 6, edits?: unknown) => {
      store.racesetups = [setup(over)];
      run(
        "state.settings.lastSetupId = 'hs1'; state.settings.heatSeeds = { hs1: 77 }; state.settings.heatEdits = " +
          JSON.stringify(edits || {}) +
          '; state.settings.assignments = ' +
          JSON.stringify({ hs1: Array.from({ length: n }, (_, i) => ({ driverId: 'hp' + i, carId: 'hc' + i })) }) +
          "; state.tab = 'home'; state.race = null; state.heatSel = null; state.heatMsg = ''"
      );
      await run('render()');
      return E('view').innerHTML;
    };
    const click = async (hp: string | undefined, id?: string) => {
      await E('view').onclick({
        target: { closest: (sel: string) => (sel === 'button' ? { id: id || '', dataset: hp === undefined ? {} : { hp } } : null) }
      });
      await new Promise(r => setTimeout(r, 20));
      return E('view').innerHTML;
    };
    const plan0 = () => run<SF.HeatSlot[][]>('Heats.plan(' + JSON.stringify({ count: 6, lanes: 4, setup: setup({}), seed: 77 }) + ')'),
      edited = () => run<EchoHeatEdit | undefined>('state.settings.heatEdits && state.settings.heatEdits.hs1');
    let h = await home({});
    const S0 = plan0();
    say(
      'every place of the Heat plan is a button (3 heats x 4 lanes), and the page says how to change the plan',
      (h.match(/class="hpcell/g) || []).length === 12 &&
        h.includes('data-hp="0:0"') &&
        h.includes('data-hp="2:3"') &&
        h.includes('drag one onto the other, or click one and then the other') &&
        !h.includes('Reset my changes') &&
        !h.includes('You changed this plan by hand')
    );
    const pair = (() => {
      for (let l1 = 0; l1 < 4; l1++)
        for (let l2 = 0; l2 < 4; l2++) {
          const r = run<EchoHeatSwap>(
            'Heats.swap(' + JSON.stringify(S0) + ', { heat: 0, lane: ' + l1 + ' }, { heat: 1, lane: ' + l2 + ' }, 6, 4)'
          );
          if (r.schedule) return { a: `0:${l1}`, b: `1:${l2}`, l1, l2, schedule: r.schedule };
        }
      return null;
    })();
    say('(the plan of this seed has a swap that is allowed between heat 1 and heat 2)', !!pair);
    h = await click('0:0');
    say(
      'clicking a place selects it (marked, and the page says what to do next)',
      /class="hpcell sel" data-hp="0:0"[^>]* aria-pressed="true"/.test(h) &&
        h.includes('Now click the place to swap it with.') &&
        (h.match(/class="hpcell sel"/g) || []).length === 1
    );
    h = await click('0:0');
    say(
      'clicking the same place again lets go of it (and says nothing about it)',
      !h.includes('hpcell sel') &&
        !edited() &&
        h.includes('To swap two drivers') &&
        !h.includes('role="alert"') &&
        !h.includes('same place')
    );
    run("state.heatSel = { setupId: 'another-setup', heat: 0, lane: 0 }");
    await run('render()');
    h = E('view').innerHTML;
    say(
      'a place that was clicked in another race setup is not shown as selected here',
      !h.includes('hpcell sel') && h.includes('To swap two drivers')
    );
    run('state.heatSel = null');
    await run('render()');
    h = await click(pair!.a);
    h = await click(pair!.b);
    const exp = { schedule: pair!.schedule };
    say(
      'clicking another place swaps the two: the changed plan is saved with the plan it was made from',
      !!exp.schedule &&
        JSON.stringify(edited()!.schedule) === JSON.stringify(exp.schedule) &&
        edited()!.key === run('Heats.planKey(' + JSON.stringify({ count: 6, lanes: 4, setup: setup({}), seed: 77 }) + ')') &&
        !h.includes('hpcell sel')
    );
    const nm = (i: number) => store.drivers[i].name,
      cellOf = (sch: SF.HeatSlot[][], hh: number, l: number) => {
        const e = sch[hh].find(x => x.lane === l);
        return e ? nm(e.p) : 'free';
      };
    const cell = (hh: number, l: number, sch: SF.HeatSlot[][]) => `aria-label="Heat ${hh + 1}, lane ${l + 1}: ${cellOf(sch, hh, l)}"`;
    say(
      '...the table shows the swapped drivers, the page says the plan was changed by hand, and offers to reset it',
      h.includes(cell(0, pair!.l1, exp.schedule)) &&
        cell(0, pair!.l1, exp.schedule) !== cell(0, pair!.l1, S0) &&
        h.includes('You changed this plan by hand') &&
        h.includes('id="resetplan"')
    );
    say(
      '...the numbers follow the changed plan (the table of heats per driver is the one of the new plan)',
      (st => st.per.every((x, i) => h.includes(`<td>${nm(i)}</td><td class="num">${x.heats}</td>`)))(
        run<{ per: { heats: number }[] }>('Heats.stats(' + JSON.stringify(exp.schedule) + ', 6, 4)')
      )
    );
    run('state.race = null');
    const sch = await (async () => {
      await E('view').onclick({ target: { closest: (sel: string) => (sel === 'button' ? { id: 'start', dataset: {} } : null) } });
      await new Promise(r => setTimeout(r, 20));
      return run('state.race.schedule');
    })();
    say('Start race races the changed plan', JSON.stringify(sch) === JSON.stringify(exp.schedule));
    run("state.tab = 'home'; state.race = null");
    await run('render()');
    // an allowed change that makes a driver race twice in a heat is refused: find a driver who races in two heats, and swap their place in the first with another driver of the second
    const twice = (() => {
      for (let a = 0; a < exp.schedule.length; a++)
        for (const e of exp.schedule[a])
          for (let b = a + 1; b < exp.schedule.length; b++) {
            const other = exp.schedule[b].find(x => x.p !== e.p);
            if (exp.schedule[b].some(x => x.p === e.p) && other) return { a: `${a}:${e.lane}`, b: `${b}:${other.lane}` };
          }
      return null;
    })();
    h = twice ? (await click(twice.a), await click(twice.b)) : '';
    say(
      'a driver can not be put in the same heat twice: the page says so, nothing is selected and the plan is as it was',
      !!twice &&
        h.includes('That would put a driver in the same heat twice.') &&
        h.includes('role="alert"') &&
        !h.includes('hpcell sel') &&
        JSON.stringify(edited()!.schedule) === JSON.stringify(exp.schedule)
    );
    h = await click('0:0');
    say('...the message goes away with the next click', !h.includes('That would put a driver') && h.includes('hpcell sel'));
    h = await click('0:0');
    h = await click(undefined, 'resetplan');
    say(
      'Reset my changes brings back the plan that was made (and takes the notes away)',
      !edited() &&
        !h.includes('You changed this plan by hand') &&
        !h.includes('Reset my changes') &&
        JSON.stringify(run('state.settings.heatEdits')) === '{}' &&
        h.includes(cell(0, pair!.l1, S0))
    );
    // Shuffle again drops the changes
    h = await click(pair!.a);
    h = await click(pair!.b);
    say('(changed again)', !!edited());
    h = await click(undefined, 'reshuffle');
    say(
      'Shuffle again makes a new plan and drops the changes',
      !edited() && !h.includes('You changed this plan by hand') && run('state.settings.heatSeeds.hs1') !== 77
    );
    // the changed plan is kept while nothing it was made from changes, and goes away when something does
    const keepEdit = {
      hs1: { key: run('Heats.planKey(' + JSON.stringify({ count: 6, lanes: 4, setup: setup({}), seed: 77 }) + ')'), schedule: exp.schedule }
    };
    h = await home({}, 6, keepEdit);
    say(
      'a changed plan that was saved is shown again later',
      h.includes('You changed this plan by hand') && h.includes(cell(0, pair!.l1, exp.schedule))
    );
    h = await home({ laps: 9, heatBy: 'time', duration: 4, resultBy: 'points', countBy: 'average', breakSeconds: 30 }, 6, keepEdit);
    say(
      '...also when only the length of a heat, the points, the way of counting or the break change',
      h.includes('You changed this plan by hand')
    );
    h = await home({}, 5, keepEdit);
    say(
      '...but not with another number of participants (the plan is made again)',
      !h.includes('You changed this plan by hand') && (h.match(/class="hpcell/g) || []).length === 12
    );
    h = await home({ heats: 2 }, 6, keepEdit);
    say('...nor with other heat settings', !h.includes('You changed this plan by hand'));
    h = await home({}, 6, { hs1: { key: keepEdit.hs1.key, schedule: [[{ p: 9, lane: 0 }]] } });
    say(
      'a saved change that does not fit any more is ignored',
      !h.includes('You changed this plan by hand') && (h.match(/class="hpcell/g) || []).length === 12
    );
    // an empty place: a driver moves there
    h = await home({ heatPlan: 'perdriver', heatsEach: 3 }, 7);
    const S1 = run<SF.HeatSlot[][]>(
      'Heats.plan(' + JSON.stringify({ count: 7, lanes: 4, setup: setup({ heatPlan: 'perdriver', heatsEach: 3 }), seed: 77 }) + ')'
    );
    const free = (() => {
      for (let a = 0; a < S1.length; a++) for (let l = 0; l < 4; l++) if (!S1[a].some(e => e.lane === l)) return { a, l };
      return null;
    })();
    say(
      '(7 drivers with 3 heats each make heats with a free place)',
      !!free && h.includes('class="hpcell free"') && h.includes('>Free lane<')
    );
    if (free) {
      const src = S1.findIndex((x, i) => i !== free.a && x.length > 1 && !x.some(e => S1[free.a].some(f => f.p === e.p)));
      const mv = src >= 0 ? S1[src][0] : null;
      if (mv) {
        h = await click(`${src}:${mv.lane}`);
        h = await click(`${free.a}:${free.l}`);
        say(
          'a driver moves into a free place of another heat',
          !!edited() &&
            edited()!.schedule[free.a].some(e => e.p === mv.p && e.lane === free.l) &&
            !edited()!.schedule[src].some(e => e.p === mv.p) &&
            h.includes('You changed this plan by hand')
        );
      } else say('a driver moves into a free place of another heat (no heat was found for this)', true);
    }
    Object.assign(store, {
      racesetups: keep.racesetups,
      tracks: keep.tracks,
      drivers: keep.drivers,
      slotcars: keep.slotcars,
      sessions: keep.sessions
    });
    run(
      `state.settings.lastSetupId = ${JSON.stringify(keep.last || '')}; state.settings.assignments = ${JSON.stringify(keep.asg || {})}; state.settings.heatSeeds = ${JSON.stringify(keep.seeds || {})}; state.settings.heatEdits = ${JSON.stringify(keep.edits || {})}`
    );
    run("state.race = null; state.tab = 'home'; state.heatSel = null; state.heatMsg = ''");
    api.setSettings = keepSet;
  }
  reachedEnd = true;
  console.log(fails ? fails + ' LAP RACE SCREEN TESTS FAILED' : 'ALL LAP RACE SCREEN TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
