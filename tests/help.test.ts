// App Settings > Help: the welcome text and the articles. Every page has an article, every name in bold is a name on the screen, the numbers are those of the
// Default rulebook, and nothing tells about a lap race, a removed feature, or a real championship, club or organisation.
const fs = require('fs'),
  path = require('path'),
  assert = require('node:assert/strict'),
  test = require('node:test');
const R = path.join(__dirname, '..') + '/';
const Help = require(R + 'renderer/help.js'),
  V = require(R + 'renderer/helpview.js'),
  D = require(R + 'renderer/rally/rulebook.js').DEFAULT,
  W = require(R + 'renderer/widgets.js');
/** an article of the Help (Help.folders()) */
interface HelpTestArticle {
  id: string;
  title: string;
  note: string;
  body: string;
}
const { code } = require('./source.cjs');
const read = (f: string): string => (f.startsWith('renderer/') ? code(f) : fs.readFileSync(R + f, 'utf8'));
const plain = (h: string) =>
  h
    .replace(/<svg[^]*?<\/svg>/g, '') // (a drawing is not text to read)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,:;)])/g, '$1')
    .trim();
const articles: HelpTestArticle[] = Help.folders(),
  ids = new Set(articles.map(a => a.id)),
  raw = (id: string) => {
    const a = articles.find(x => x.id === id);
    assert(a, 'the article ' + id);
    return a!.body;
  },
  t = (id: string) => plain(raw(id)),
  says = (id: string, ...words: string[]) => words.forEach(w => assert(t(id).includes(w), `${id}: ${w}`)),
  everything = plain(Help.WELCOME + articles.map(a => ` ${a.title}. ${a.note}. ${a.body}`).join(' '));

test('the articles: four headings, a list each, short enough to read at a glance', () => {
  assert.equal(Help.SECTIONS.length, 4);
  assert.equal(ids.size, articles.length, 'an id once');
  for (const a of articles) {
    assert(/^[a-z]+$/.test(a.id) && a.title.length > 3 && a.note.length > 5 && /<li>/.test(a.body), a.id);
    assert(plain(a.body).length < 1400, `${a.id}: ${plain(a.body).length}`);
    assert(!/\{\{|undefined|\[object/.test(a.title + a.note + a.body), a.id);
  }
  const h = Help.html();
  for (const a of articles) assert(h.includes(`data-help-topic="${a.id}"`), 'in the navigation: ' + a.id);
  assert.equal(Help.view().groups.length, 11);
  assert(Object.keys(Help.tones).every(id => ids.has(id)));
});

test('the welcome: a first rally in four steps, and a way to try it without hardware', () => {
  const w = plain(Help.WELCOME);
  assert.equal((Help.WELCOME.match(/<li>/g) || []).length, 4);
  for (const x of [
    'Your first rally, step by step',
    'Database → Stages',
    'Drivers and Cars',
    'Rally Setup → Events → New rally',
    'Start the rally',
    'Try the demo rally',
    'Virtual hall',
    'stopwatch'
  ])
    assert(w.includes(x), x);
});

// ---- every page ----
const listIn = (src: string, name: string): string[] => {
  const m = new RegExp(`const ${name}\\s*=\\s*\\[`).exec(src);
  assert(m, name + ' is in the source');
  return [
    ...src
      .slice(m!.index)
      .split('];')[0]
      .matchAll(/\[\s*'(\w+)',\s*['"]/g)
  ].map(x => x[1]);
};
test('every page has its article, for the "?" and Shift+F1', () => {
  const app = read('renderer/app.js'),
    editor = read('renderer/editor.js'),
    pages = [
      ...listIn(app, 'TABS').filter(x => !['database', 'setup', 'custom', 'settings'].includes(x)),
      'hall',
      'results',
      'live',
      'practice',
      ...listIn(read('renderer/database/basics.js'), 'SUBS').map(x => 'database/' + x),
      ...['my-bests', 'my-runs', 'my-garage', 'my-stats', 'my-library'].map(x => 'database/' + x), // (added by practice/mypages when it loads)
      ...listIn(read('renderer/setup/rallysetup.js'), 'PAGES').map(x => 'setup/' + x),
      ...listIn(editor, 'CUSTOM_TABS').map(x => 'custom/' + x),
      ...listIn(app, 'SETTINGS_TABS')
        .filter(x => x !== 'help')
        .map(x => 'settings/' + x)
    ];
  assert(pages.length > 40, String(pages.length));
  for (const p of pages) assert(ids.has(V.PAGE_HELP[p]), 'the article of ' + p);
  for (const [key, id] of V.PAGE_LIST) {
    assert(ids.has(id), key + ': ' + id);
    assert(pages.includes(key), 'a page that is there: ' + key);
  }
  // the pages with a "?" of their own, the windows (helpdesk.ts DIALOG_HELP) and every other place that opens an article
  const all = [
    'setup/eventpages',
    'setup/eventui',
    'setup/rallysetup',
    'setup/rulebookui',
    'setup/champui',
    'setup/classesui',
    'results/results',
    'results/resultspages',
    'hall/hallbar',
    'setupwizard',
    'livescreens',
    'helpdesk'
  ]
    .filter(f => fs.existsSync(R + 'renderer/' + f + '.ts') || fs.existsSync(R + 'renderer/' + f + '.js'))
    .map(f => read(`renderer/${f}.js`));
  const named = all.flatMap(src => [
    ...[...src.matchAll(/data-hlp-open="(\w+)"/g)].map(m => m[1]),
    ...[...src.matchAll(/K\.head\([^,]+, '(\w+)'/g)].map(m => m[1]),
    ...[...src.matchAll(/HelpDesk\.open\('(\w+)'/g)].map(m => m[1]),
    ...[...src.matchAll(/\['[^']*[.[#][^']*',\s*'(\w+)'\]/g)].map(m => m[1])
  ]);
  assert(named.length > 14, String(named.length));
  for (const id of named) assert(ids.has(id), 'opened by a page: ' + id);
  for (const id of ['entries', 'groups', 'hallcontrol', 'corrections', 'rallygame', 'stagetest', 'rallyboard', 'livescreens', 'network'])
    assert(named.includes(id), id);
  assert(read('renderer/results/resultspages.js').includes("title === 'Final check' ? 'finalcheck' : 'results'"));
});

// ---- the words on the screen ----
const files = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e: { name: string; isDirectory(): boolean }) =>
      e.isDirectory()
        ? files(path.join(dir, e.name))
        : /\.(ts|js|html)$/.test(e.name) && !/^(help|rallywiring)/.test(e.name)
          ? [path.join(dir, e.name)]
          : []
    );
const norm = (s: string) => s.replace(/&amp;/g, '&').replace(/&gt;/g, '>').replace(/’|\\'/g, "'").toLowerCase();
test('a name in bold is a name on the screen', () => {
  const screens = norm(files(R + 'renderer').concat(R + 'schema.ts', R + 'schema.js', R + 'rally-schema.ts', R + 'rally-schema.js').filter(f => fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n')); // prettier-ignore
  // the words that open a paragraph and are no name of a button or a page
  const LEAD: Record<string, string[]> = {
    defaultrules: ['A stage somebody missed', 'Wrong car or set-up'],
    corrections: ['To correct a run'],
    firstnight: ['When a slot is over'],
    hallkeys: ['Ctrl+5', 'F1 to F5'],
    hallcontrol: ['Ctrl+5'],
    driverstats: ['remembers its lane'],
    plugindisplays: ['Plugin widgets']
  };
  for (const a of articles) {
    if (/^rallywir|^rallysafety/.test(a.id)) continue; // (pins and safety: tests/rallywiring.test.ts)
    for (const m of a.body.matchAll(/<b>([^<]+)<\/b>/g))
      for (const part of m[1].split(/ → | › /)) {
        if (/[.:]$/.test(part) && !screens.includes(norm(part))) {
          const bare = norm(part).replace(/[.:]$/, '');
          if (screens.includes(bare) || /^<li><b>/.test(a.body.slice(m.index! - 4, m.index! + 3))) continue; // (a heading of a paragraph)
        }
        assert(
          screens.includes(
            norm(part)
              .replace(/[.:…]+$/, '')
              .trim()
          ) ||
            part.split(', ').every(x => screens.includes(norm(x))) ||
            (LEAD[a.id] || []).includes(part),
          `${a.id}: “${part}”`
        );
      }
  }
});

// ---- the numbers ----
test('the numbers are those of the Default rulebook', () => {
  const r = D.run,
    has = (id: string, ...x: string[]) => says(id, ...x);
  assert.equal(r.startType, 'standing');
  assert.equal(r.standingClockFrom, 'green');
  assert.equal(r.jump.mode, 'restartThenPenalty');
  assert.equal(r.jump.restarts, 1);
  assert.deepEqual([r.atMaxTime, r.breakdown, r.missedStage], ['maxTime', 'maxTime', 'maxTime']);
  assert.deepEqual(
    [D.results.dnfCounts, D.results.finalAfter, D.timing.dp, D.timing.totals],
    ['notClassified', 'directorCheck', 2, 'asShown']
  );
  assert.deepEqual(D.results.tieBreaks, ['stage1', 'shared']);
  assert.equal(D.penalties.wrongConfig, 'exclusion');
  has('defaultrules', `${r.practice.laps} practice laps`, `${r.lights.reds} red lights`, `costs ${r.jump.penaltySec} seconds`, `${r.maxTimeSec} seconds for a stage`, `warns ${r.maxWarnBeforeSec} seconds before`, `Late to the line: ${D.penalties.lateToLineSec} seconds`, `Protests: ${D.results.protestMin} minutes`); // prettier-ignore
  has('run', `after ${r.callRepeatSec} seconds`);
  has('database', `standard ${r.maxTimeSec} seconds`);
  has('finalcheck', `gives ${D.results.protestMin} minutes`);
  has(
    'groups',
    `${D.groups.size} drivers in a group, ${D.groups.slotMin} minutes in a slot and ${D.groups.changeoverMin} minutes to change over`
  );
  assert.equal(D.entries.perClassPerDriver, 1);
  has('entries', 'one in each class');
  const c = D.champ;
  has(
    'rallychampionships',
    `get ${c.points[0]}, ${c.points[1]} and ${c.points[2]} points`,
    `the best ${c.bestN} rounds count`,
    'most wins, then most second places, then the best last result'
  );
  assert.deepEqual(c.tieBreaks, ['mostWins', 'mostSeconds', 'bestLast', 'shared']);
  assert.equal(c.teams.on, false);
  has('teams', `The best ${c.teams.best} drivers count`);
  const cls = (id: string) =>
      (D.entries.classes as { id: string; rules: unknown }[]).find(x => x.id === id)!.rules as {
        field: string;
        value: number | number[];
      }[],
    axle = (id: string) => `up to ${cls(id).find(x => x.field === 'rearAxleMm')!.value} mm`,
    year = (id: string) => cls(id).find(x => x.field === 'firstRallied')!.value;
  has('rallyclasses', `before ${year('classic')}, rear axle ${axle('classic')}`, `${(year('80s90s') as number[]).join(' to ')}, ${axle('80s90s')}`, `from ${year('modern')}, ${axle('modern')}`); // prettier-ignore
  assert.deepEqual([D.control.scrutineering, D.control.parcFerme], [false, false]);
  has('entries', 'Scrutineering is off until you switch it on', 'It is off until you switch it on');
  const g = D.game as unknown as Record<string, { mode?: string }>;
  for (const k of ['service', 'fuel', 'tyres', 'damage', 'weather']) assert.equal(g[k].mode, 'off', k);
  has('rallygame', 'all off until your rulebook switches them on');
  has('director', '5, 10 and 30', 'up to 6 values');
  assert(/defaults: \[5, 10, 30\]/.test(read('renderer/adjustpad.js')) && /MAXV\s*=\s*6/.test(read('renderer/adjustpad.js')));
});

test('the keys of Hall Control are the real ones', () => {
  const caps: [string, string, string][] = require(R + 'renderer/hall/hallkeys.js').CAPS;
  assert.equal(caps.length, 10);
  for (const [id, key] of caps) assert(t('hallkeys').includes(key + ' '), id + ': ' + key);
  for (const [key, words] of [
    ['C', 'call'],
    ['P', 'practice'],
    ['Space', 'start'],
    ['Esc', 'stop'],
    ['B', 'max time'],
    ['Enter', 'accept'],
    ['R', 're-run'],
    ['N', 'next car'],
    ['M', 'note'],
    ['T', 'type a time'],
    ['G', 'next slot'],
    ['A', 'announce'],
    ['F11', 'run screen'],
    ['Shift+Esc', 'hall stop']
  ])
    // prettier-ignore
    assert(t('hallkeys').includes(`${key} ${words}`), key + ' ' + words);
});

// ---- the articles of a rally ----
test('Home, the rally night and what to do when something goes wrong', () => {
  says(
    'home',
    'a slot for every stage',
    'The button follows the rally',
    'New rally',
    'ready-made starts',
    'Start anyway',
    'type its times by hand'
  );
  for (const b of ['Resume the rally', 'Open Hall Control', 'Start the rally'])
    assert(t('home').includes(b) && read('renderer/home/startcard.js').includes(`text: '${b}'`), b);
  says(
    'home',
    'Timing',
    'Next run',
    'Sharing',
    'Customize',
    'little squares',
    'Back to the usual Home',
    'puts every stage back where it was'
  );
  says(
    'home',
    'A rally night, a night with nothing planned and practice each have their own cards',
    'without hardware',
    'never count for records',
    'one click deletes it'
  );
  says(
    'firstnight',
    'Check-in & scrutineering',
    'Event dashboard',
    'Next slot',
    'Final check',
    'Publish as final',
    'Export',
    'Back up now'
  );
  says(
    'wrongnight',
    'A device does not answer',
    'A wrong time',
    'The app or the computer stopped',
    'The power fails',
    'A tie',
    'A save failed',
    'Resume the rally',
    'Paper time cards'
  );
  says('setupguide', 'App Settings → Updates and help → Setup guide');
  for (const s of ['Welcome', 'Your stages', 'Drivers', 'Cars & classes', 'Timing hardware', 'Sensor check', 'Live screens', 'Test run'])
    says('setupguide', s);
});

test('timing: a Rally board, Trackmate and DS, and the wiring', () => {
  says(
    'hardware',
    'lap-loop',
    'flying start',
    'DS-030, DS-200, DS-200b, DS-300 and DS-300 RC',
    'Lanes and stages',
    'Only one program can use a port'
  );
  says(
    'rallyboard',
    'Add a device',
    'Board & pins',
    'Find the beam',
    'Find the sensors',
    'Save to the board',
    'Outputs test',
    'Power back on',
    'Try a virtual one'
  );
  const K = require('../renderer/rallylink.js');
  for (const [id, board, key] of [
    ['rallywiremega', 'mega', 'hall'],
    ['rallywirenano', 'nano', 'laps2'],
    ['rallywireesp', 'esp32', 'esp2']
  ]) {
    // prettier-ignore
    const l = K.readyLayouts(board).find((x: { key: string }) => x.key === key).layout;
    assert(raw(id).includes('<svg class="rbd-draw"'), id);
    for (const s of l.slots as { inputs: Record<string, { pin: string }>; outputs: Record<string, { pin: string }> }[])
      for (const p of [...Object.values(s.inputs), ...Object.values(s.outputs)])
        if (p?.pin) assert(raw(id).includes(p.pin), `${id}: ${p.pin}`);
  }
  assert(!/phidget/i.test(everything));
});

test('the widgets, the editors and the voice: what an article names is there', () => {
  require(R + 'renderer/rallywidgets.js').register(W);
  require(R + 'renderer/rallyadapt.js').register(W);
  const reg: (SF.WidgetKind & { palette?: boolean })[] = W.REGISTRY,
    label = (l: string) =>
      assert(
        reg.some(d => d.label === l && d.palette !== false),
        l
      );
  for (const g of [
    'Rally',
    'Clocks',
    'Driver',
    'Slotcar',
    'Times and records',
    'Places and deltas',
    'Standings rows',
    'Charts',
    'Event pictures',
    'Custom'
  ])
    says('rallywidgets', g);
  for (const l of ['Stage Card', 'Stage Clock', 'Split Board', 'Next Car', 'Rally Standings', 'Class Standings', 'Stage Matrix', 'Group Rotation', 'Time Card', 'Side Awards']) { says('rallywidgets', l); label(l); } // prettier-ignore
  const names = [...read('renderer/rallyadapt.js').match(/\bstyle\b[^=;]*= \{([^}]+)\}/)![1].matchAll(/: '([^']+)'/g)].map((m: RegExpMatchArray) => m[1]).filter((n: string) => !n.startsWith('Live Track')); // prettier-ignore
  assert.equal(names.length, 7);
  for (const n of names) says('charteditor', n);
  says('charteditor', 'Position History shows the places after each slot, or after each stage', 'A dashed line is provisional');
  says('layouteditor', '5 units', 'pink line', 'Cmd on a Mac', 'Tidy to grid', 'Snap to grid, widgets and guidelines');
  assert(read('renderer/editor.js').includes('nearest grid line (5 units)'));
  says(
    'arranging',
    'Align',
    'Spread out evenly',
    'Width',
    'Height',
    'resize them all together',
    'Mirror',
    'Duplicate for next stage',
    'Undo'
  );
  says('delta', 'Stage Best', 'Class Best', 'Personal Best', 'Stage Record');
  const VARS = require(R + 'renderer/rallycalls.js').VARS;
  for (const w of (raw('audio').match(/\{(\w+)\}/g) || []).map(x => x.slice(1, -1))) assert(w in VARS || w === 'driver', w);
  says('audio', 'up to 10 MB', 'Use in the hall', 'Voice calls');
});

test('the data: where it is, a backup and what never leaves the computer', () => {
  says('sqlitestorage', 'App Settings → Backups and storage → Database storage', 'Nothing goes to the internet');
  says('transfer', 'Back up now', 'Restore…', 'Add a copy', 'Replace mine', 'Skip');
  says('sqlitebackups', 'safety backup', 'on the disk for both');
  says('performance', 'Copy report');
  says('network', 'App Settings → Share the rally');
});

test('the live screens and the phones: the words of the pages, and nothing a phone cannot do', () => {
  const page = read('renderer/livescreens.js'),
    phone = read('renderer/livephones.js'),
    pages = read('renderer/screenset.js');
  for (const [id, src, ...words] of [
    ['livescreens', page, 'Add a screen', 'Identify all', 'Playlist', 'Show a finish at once', 'Between cars'],
    ['network', page, 'Phones on the network', 'Share on my network', 'Show the QR on Screen'],
    ['phonepages', pages, 'My car', 'Hall overview', 'A stage', "Who\\'s next", 'Standings', 'Stage matrix', 'Results', 'Director'],
    ['directorphone', page, 'Director password', 'Pair a phone']
  ] as [string, string, ...string[]][])
    for (const w of words) {
      const plainWord = w.replace('\\', '');
      says(id, plainWord);
      assert(src.includes(w) || src.includes(plainWord), `${id}: ${plainWord} is on the page`);
    }
  assert(phone.includes('Buzz when my car is called') && read('renderer/hall/hallphone.js').includes("'Director (phone)'"));
  says('phonepages', 'Buzz when my car is called', 'There is no login', 'any car');
  says('directorphone', 'Director (phone)', 'Without a password the page is closed');
  // the default of the switches: every page on, the rules off
  const on = require(R + 'renderer/screenset.js').pages(undefined);
  assert.deepEqual(
    Object.keys(on).filter(p => !on[p]),
    ['rules']
  );
  says('network', 'Racing rules is off until you switch it on');
  const names = require(R + 'renderer/layouts/rally.js');
  for (const [id, name] of [
    ['rally-hall-overview', 'Hall Overview TV'],
    ['rally-stage-side', 'Stage-side Clock']
  ]) {
    assert.equal(names.get(id).name, name);
    says('livescreens', name);
  }
});
test('one word for the big picture of the hall: Run screen, on the button, the panel, in Help and in Live Screens', () => {
  assert(read('renderer/hall/hallbar.js').includes("'Run screen'"));
  assert(read('renderer/hall/hallcontrol.js').includes('<b>Run screen</b>'));
  assert(read('renderer/liveshow.js').includes('The run screen of Hall Control'));
  says('hallcontrol', 'Run screen', 'Live Screens');
  for (const f of ['hall/hallcontrol', 'hall/hallbar', 'livescreens', 'help', 'helpview'])
    assert(!/<b>Race screen|'Race screen|Live Race/.test(read(`renderer/${f}.js`)), f);
});

// ---- what is gone ----
test('no article tells about a removed feature or how a lap race is run', () => {
  const GONE = ['Race Setups', 'Rotation Setups', 'Fuel Systems', 'Penalty Systems', 'Damage Systems', 'Weather Systems', 'Tyre Wear Systems', 'Multi-Class', 'Virtual rival', 'Heat plan', 'heat race', 'Safety car', 'yellow flag', 'red flag', 'pit stop', 'pit lane', 'Trackcall', 'Drivethrough', 'Stop-and-Go', 'Kind of session', 'Qualifying', 'Start race', 'Start a race', 'Race Control', 'Victory Spotlight', 'Lap Highlights', 'Race states', 'All-in-One', 'Lane Card', 'Sector Tower', 'Best Sectors', 'Track builder', 'Paddock', 'Overlay', 'Phidget', 'SmartRace', 'Race Night', 'Race Director', 'Race Results', 'Rule plugin', 'driver swap', 'Live Race', 'Race timing', 'Driver stats', 'second screen', 'Slotcars', 'Share the race']; // prettier-ignore
  for (const a of articles) {
    const text = `${a.title}. ${a.note}. ${plain(a.body)}`.toLowerCase();
    for (const g of GONE) assert(!text.includes(g.toLowerCase()), `${a.id}: ${g}`);
  }
  const w = plain(Help.WELCOME).toLowerCase();
  for (const g of GONE) assert(!w.includes(g.toLowerCase()), 'the welcome: ' + g);
  // a widget that is not in the list of widgets of a rally is not explained
  for (const id of [
    'fuel',
    'weather',
    'tyrewear',
    'damage',
    'carfailures',
    'heatplan',
    'rotation',
    'setups',
    'virtualrivals',
    'multiclass',
    'allinone',
    'sectors',
    'penaltytiers',
    'pluginrules'
  ])
    assert(!ids.has(id), id);
});

test('no article names a real championship, club or organisation', () => {
  const REAL =
    /\b(WRC|ERC|FIA|FIM|IRC|IMSA|NASCAR|KNAF|Motorsport UK|ADAC|DTM|Formula (1|One)|F1 (race|car|team)|Le Mans|Dakar|Monte[- ]Carlo|Rallye|RAC Rally|Safari Rally|Group [AB4]|Carrera|Scalextric|Ninco|SCX|Slot\.it|Fly Car|NSR|Policar|Team ?Slot|Red Bull|Michelin|Pirelli|Rallycross)\b/;
  for (const a of articles) {
    const m = REAL.exec(`${a.title}. ${a.note}. ${plain(a.body)}`);
    assert(!m, `${a.id}: ${m?.[0]}`);
  }
  assert(!REAL.test(plain(Help.WELCOME)) && !REAL.test(plain(Help.html())));
});

test('the page loads the Help before the app that draws it', () => {
  const index = read('renderer/index.html');
  assert(index.includes('<script src="help.js">') && index.indexOf('help.js') < index.indexOf('app.js'));
  assert(read('renderer/app.js').includes("Help.render(document.getElementById('settingsbox'),"));
});
