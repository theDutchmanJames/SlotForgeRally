// The main window's side of the live screens (livehost.ts, liveshow.ts): the screens of a rally come from its record and go back into it, and a screen
// that names a ready-made layout shows the club's changed copy of it.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // records and settings
const g = globalThis as Any,
  S = require('../renderer/screenset.js'),
  L = require('../renderer/layouts/rally.js'),
  Load = require('../tools/qa/fixtures/load-rally.cts');
const copy = (v: Any) => structuredClone(v),
  tv = { id: 9, no: 2, name: 'TV', w: 1920, h: 1080 };
let records: Any = {},
  layouts: Any[] = [],
  session: Any = null,
  applied: Any[] = [];
g.api = {
  getRecord: async (_e: string, id: string) => copy(records[id] || null),
  update: async (_e: string, id: string, patch: Any) => Object.assign(records[id], copy(patch)),
  list: async (e: string) => (e === 'layouts' ? copy(layouts) : []),
  setSettings: async (patch: Any) => ({ ...g.state.settings, ...copy(patch) }),
  screensApply: async (x: Any) => (applied.push(copy(x)), null),
  rallyLive() {}
};
g.state = { settings: {} };
g.ScreenSet = S;
for (const [name, file] of [['RallyShare', 'rallyshare'], ['RallyFrame', 'rallyframe'], ['StageBinding', 'stagebinding'], ['RallyWidgets', 'rallywidgets'], ['RallyLayouts', 'layouts/rally'], ['RallyEditor', 'rallyeditor'], ['HallPeople', 'hall/hallpeople'], ['HallBook', 'hall/hallbook']]) g[name] = require('../renderer/' + file + '.js'); // prettier-ignore
g.RallyWidgets.register(require('../renderer/widgets.js'));
g.HallControl = { session: () => session, scene: () => null };
const Host = require('../renderer/livehost.js'),
  Show = require('../renderer/liveshow.js');
const rest = (ms = 60) => new Promise(r => setTimeout(r, ms));
async function openRally(id: string) {
  const H = require('../renderer/rally/hall.js'),
    event = { ...require('../renderer/hall/halldemo.js').event(Date.UTC(2026, 11, 22, 19, 0)), id },
    hall = H.create({ event, nowUs: 0, wall: 0 });
  session = { hall, clock: { nowUs: () => 0, rate: () => 1, wall: () => 0 }, version: () => 1 };
  Host.tick();
  await rest();
}
const screen = (more: Any = {}) => S.make({ others: [], layout: 'rally-standings', ...more });

test('a rally from another computer brings its screens; the monitors are the ones of this computer', async () => {
  const one = screen({ name: 'Bar' });
  records = { r1: { id: 'r1', screens: [{ ...one, monitor: null }] } };
  g.state.settings = { liveScreens: { sets: [{ eventId: 'r1', paused: false, screens: [{ ...one, name: 'Old name', monitor: tv }] }] } };
  await openRally('r1');
  assert.deepEqual([Host.set().screens[0].name, Host.set().screens[0].monitor.id], ['Bar', 9]);
  assert.equal(applied.at(-1).screens[0].name, 'Bar');
});
test('a change goes into the record without the monitor, and into the settings with it', async () => {
  await Host.change((s: Any) => (s.screens[0].name = 'Foyer'));
  await rest(500);
  assert.deepEqual([records.r1.screens[0].name, records.r1.screens[0].monitor], ['Foyer', null]);
  assert.equal(g.state.settings.liveScreens.sets[0].screens[0].monitor.id, 9);
});
test('a record without screens gets the ones this computer has; an empty list stays empty; no record is no trouble', async () => {
  const mine = { ...screen(), monitor: tv };
  records = { r2: { id: 'r2' }, r3: { id: 'r3', screens: [] } };
  g.state.settings = { liveScreens: { sets: ['r2', 'r3', 'r4'].map(eventId => ({ eventId, paused: false, screens: [mine] })) } };
  await openRally('r2');
  await rest(500);
  assert.equal(records.r2.screens[0].id, mine.id);
  await openRally('r3');
  assert.deepEqual(Host.set().screens, []);
  await openRally('r4');
  await rest(500);
  assert.deepEqual([Host.set().screens.length, Object.keys(records)], [1, ['r2', 'r3']]);
});
test('screens made before any rally go with the demo, and on to the first real rally; that one keeps them', async () => {
  records = { real: { id: 'real' } };
  g.state.settings = { liveScreens: { sets: [] } };
  await openRally('nothing-yet');
  await Host.change((s: Any) => (s.screens = [{ ...screen({ name: 'Hall' }), monitor: tv }]));
  await rest(500);
  const mine = Host.set().screens[0].id;
  // (as after the setup guide: a set of no event)
  Host.set().eventId = '';
  g.state.settings = { liveScreens: { sets: [] } };
  await openRally('demo-1');
  assert.equal(Host.set().screens[0].id, mine);
  await openRally('real');
  await rest(500);
  assert.equal(Host.set().screens[0].id, mine);
  assert.equal(records.real.screens[0].id, mine);
  // a real rally does not give its screens away by itself
  await openRally('other');
  assert.deepEqual(Host.set().screens, []);
});
test("a screen shows the club's changed copy of a ready-made layout, else the ready-made one, else the club's own by its id", async () => {
  await Show.load();
  assert.equal(Show.layout('rally-standings').name, L.get('rally-standings').name);
  const { id: _id, ...ready } = L.get('rally-standings');
  layouts = [
    { ...ready, id: 'abc', ready: 'rally-standings', name: 'Our standings' },
    { ...ready, id: 'def', name: 'Another one' },
    { id: 'ghi', name: 'A lap race', widgets: [{ type: 'lanes', opt: {} }] }
  ];
  await Show.load();
  assert.equal(Show.layout('rally-standings').name, 'Our standings');
  assert.deepEqual([Show.layout('abc').name, Show.layout('def').name, Show.layout('gone')], ['Our standings', 'Another one', null]);
  const list = Show.choices();
  assert.equal(list.filter((x: Any) => x.name === 'Our standings').length, 1);
  assert.deepEqual(list.filter((x: Any) => x.own).map((x: Any) => x.name), ['Another one']); // prettier-ignore
});
test('the screens of the sample evening are screens as the app keeps them', () => {
  const store = Load.fixture('now').settings.liveScreens;
  assert.ok(store.sets[0].screens.length >= 2);
  assert.deepEqual(S.cleanStore(store), store);
});
test('the id of a screen cannot be guessed', () => {
  const ids = new Set(Array.from({ length: 200 }, () => screen().id));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id as string, /^s[0-9a-f]{24}$/);
});
test('the saved designs of charts and rows go with the layouts; the same objects as long as nothing changed', async () => {
  const had = g.api.list,
    rows: Any = { chartdesigns: [{ id: 'c1' }], rowdesigns: [{ id: 'w1' }], imagesets: [{ id: 'i1' }] };
  g.api.list = async (e: string) => structuredClone(rows[e] || []);
  await Show.load();
  const one = Show.designs();
  assert.deepEqual(one, { chartDesigns: rows.chartdesigns, rowDesigns: rows.rowdesigns, imageSets: rows.imagesets });
  await Show.load();
  assert.equal(Show.designs(), one);
  rows.chartdesigns[0].name = 'Other';
  await Show.load();
  assert.equal(Show.designs().chartDesigns[0].name, 'Other');
  g.api.list = had;
});

test('the small pictures: one that fails does not keep the others from being drawn', async (t: Any) => {
  const said = t.mock.method(console, 'error', () => {}),
    drawn: string[] = [];
  let parts = 3;
  Show.later(() => {
    throw new Error('a widget that cannot be drawn');
  });
  Show.later(() => (drawn.push('large'), --parts > 0)); // (in three parts)
  Show.later(() => (drawn.push('small'), false));
  await new Promise(r => setTimeout(r, 150));
  assert.deepEqual(drawn, ['large', 'large', 'large', 'small']);
  assert.equal(said.mock.callCount(), 1);
});

test('designs that the storage has no room for at that moment are asked for again; another fault is not', async (t: Any) => {
  const said = t.mock.method(console, 'error', () => {}),
    had = g.api.list,
    asked: Any = {};
  g.api.list = async (e: string) => {
    asked[e] = (asked[e] || 0) + 1;
    if (e === 'chartdesigns' && asked[e] < 3) throw new Error('SQLite request queue is full.');
    return e === 'chartdesigns' ? [{ id: 'busy' }] : [];
  };
  await Show.load();
  assert.deepEqual([Show.designs().chartDesigns, asked.chartdesigns, said.mock.callCount()], [[{ id: 'busy' }], 3, 0]);
  g.api.list = async (e: string) => {
    asked[e]++;
    throw new Error('no such list');
  };
  await Show.load();
  assert.deepEqual([Show.designs().chartDesigns, asked.chartdesigns, said.mock.callCount()], [[{ id: 'busy' }], 4, 2]); // (what was read before stays)
  g.api.list = had;
});
test('how it is with the screens: showing only when the page of a screen is there', () => {
  const list = [screen(), screen(), screen()].map((s, i) => ({ ...s, id: 's' + i, no: i + 2 })),
    say = (...states: string[]) => {
      Host.take({ displays: [], checked: 1, change: '', screens: states.map((state, i) => ({ id: 's' + i, state, displayId: null, full: false, shown: null, at: 0 })) }); // prettier-ignore
      return [Host.stateWords(), Host.counts().screens];
    };
  return Host.change((s: Any) => (s.screens = list)).then(() => {
    assert.deepEqual(say('opening', 'opening', 'opening'), ['1 showing, 3 opening', 1]);
    assert.deepEqual(say('showing', 'opening', 'waiting'), ['2 showing, 1 opening, 1 not there', 2]);
    assert.deepEqual(say('showing', 'stuck', 'waiting'), ['2 showing, 2 not there', 2]);
    assert.deepEqual(say('showing', 'showing', 'closed'), ['3 showing', 3]);
    assert.deepEqual(say('showing', 'showing', 'showing'), ['all showing', 4]);
  });
});
