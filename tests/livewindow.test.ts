// A page on another device (liveshow.ts mountWindow, livephones.ts mount, webapi.ts): a browser screen gets a layout that was made or changed after it was
// loaded; one that is not on waits without loading itself away; and a phone tells the timing computer which car it follows as soon as the rally is there.
const { test, mock } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // the page as this test makes it, and the messages of the rally
const g = globalThis as Any;
/** an element that takes everything: what is not set on it is a harmless answer */
function element(tag = 'div'): Any {
  const kids: Any[] = [],
    own: Any = { tagName: tag, dataset: {}, style: { setProperty() {} }, children: kids, isConnected: true, clientWidth: 800, clientHeight: 450, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, textContent: '', innerHTML: '', hidden: false, scrollLeft: 0 }; // prettier-ignore
  const put = (...x: Any[]) => void kids.push(...x);
  Object.assign(own, { append: put, appendChild: put, replaceChildren: (...x: Any[]) => void kids.splice(0, kids.length, ...x), remove() {}, addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }), querySelector: (sel: string) => (own.parts ??= {})[sel] ??= element() }); // prettier-ignore
  Object.defineProperty(own, 'firstElementChild', { get: () => kids[0] || null });
  Object.defineProperty(own, 'parentElement', { get: () => (own.above ??= element()) });
  return own;
}
let reloads = 0;
g.document = { body: element('body'), documentElement: element('html'), querySelector: () => element(), createElement: element, addEventListener() {}, title: '', hidden: false }; // prettier-ignore
g.location = { hash: '#rally/mycar', reload: () => reloads++ };
g.addEventListener = () => {};
g.history = { pushState() {} };
g.scrollTo = () => {};
g.requestAnimationFrame = () => 0;
g.cancelAnimationFrame = () => {};
g.innerWidth = 375;
const store: Record<string, string> = {};
g.localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) };
g.esc = String;
g.ico = () => '';
g.state = { settings: {} };
let looks = 0;
g.applyTheme = () => looks++;
g.applyDepth = g.applyLayers = () => {};
for (const [name, file] of [['ScreenSet', 'screenset'], ['RallyShare', 'rallyshare'], ['RallyFrame', 'rallyframe'], ['StageBinding', 'stagebinding'], ['RallyWidgets', 'rallywidgets'], ['RallyLayouts', 'layouts/rally'], ['RallyEditor', 'rallyeditor'], ['LivePlayer', 'liveplayer'], ['Frame', 'frame']]) g[name] = require('../renderer/' + file + '.js'); // prettier-ignore
g.RallyWidgets.register(require('../renderer/widgets.js'));
const built: Any[] = [];
g.LiveCanvas = { build: (_c: Any, l: Any) => (built.push(l), Object.assign([], { update() {}, dispose() {} })), dispose() {} };
const Show = (g.LiveShow = require('../renderer/liveshow.js')),
  Phones = require('../renderer/livephones.js'),
  Sample = require('../renderer/rallysample.js');
const rest = () => new Promise(r => setImmediate(() => setImmediate(() => setImmediate(r))));

let screen: Any = null,
  answers = true,
  layouts: Any[] = [],
  onInfo = () => {},
  onLayouts = async () => {},
  onLive: (m: Any) => void = () => {},
  whole: Any = null;
const here: string[][] = [];
g.api = {
  web: true,
  screenOf: async () => {
    if (!answers) throw new Error('Failed to fetch');
    return screen && { screen: structuredClone(screen), paused: false };
  },
  screenNext: async () => {
    if (!answers) throw new Error('Failed to fetch');
    return { rally: null };
  },
  list: async (e: string) => (e === 'layouts' ? structuredClone(layouts) : []),
  getSettings: async () => structuredClone(g.settings || {}),
  onRallyInfo: (f: () => void) => (onInfo = f),
  onLayouts: (f: () => Promise<void>) => (onLayouts = f),
  onRallyLive: (f: Any) => ((onLive = f), () => {}),
  rallyLiveGet: async () => whole,
  rallyHere: (page: string, of = '') => page !== 'screen' && here.push([page, of]),
  rallyInfo: () => ({ pages: null, paused: false }),
  liveLink: () => ({ connected: true, since: 0 }),
  onLiveLink: () => () => true,
  startPage: () => '',
  directorAuthed: () => false
};

test('a browser screen that is not on waits, also while the timing computer is off, and loads itself again when the screen is there', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    const step = async () => {
      mock.timers.tick(5000);
      await rest();
    };
    await Show.mountWindow(element(), 'x');
    await step();
    answers = false; // (a browser that loads a page now shows its own error, and nothing is left to try again)
    await step();
    await step();
    answers = true;
    await step();
    assert.equal(reloads, 0);
    screen = g.ScreenSet.make({ others: [], kind: 'browser', layout: 'rally-standings' });
    await step();
    assert.equal(reloads, 1);
    await step();
    assert.equal(reloads, 1, 'once');
  } finally {
    mock.timers.reset();
  }
});

test('a browser screen draws a layout that was made or changed after it was loaded, and takes the look of the app', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  reloads = 0;
  whole = { t: 'all', sid: 's', rate: 1, frame: structuredClone(Sample.frame('now').frame) };
  const layout = (name: string) => ({ id: 'mine', name, scope: 'hall', ratioW: 16, ratioH: 9, widgets: [{ id: 'a', type: 'raclock', x: 0, y: 0, w: 100, h: 100, opt: {} }], laneColors: [] }); // prettier-ignore
  try {
    await Show.mountWindow(element(), 'x');
    await rest();
    // the screen is given a layout that this page does not know yet
    layouts = [layout('First')];
    screen = { ...screen, layout: 'mine' };
    onInfo();
    await rest();
    assert.equal(built.at(-1)?.name, 'First');
    // the layout is changed
    const n = built.length;
    layouts = [layout('Second')];
    await onLayouts();
    assert.equal(built.at(-1).name, 'Second');
    assert.equal(built.length, n + 1);
    // nothing of this screen is different: it is left alone
    await onLayouts();
    assert.deepEqual([built.length, looks], [n + 1, 0]);
    g.settings = { theme: 'forest' };
    await onLayouts();
    assert.deepEqual([g.state.settings.theme, looks], ['forest', 1]);
    // no answer for a moment: it stays; switched off: it is loaded again and says so
    answers = false;
    onInfo();
    await rest();
    assert.equal(reloads, 0);
    answers = true;
    screen = null;
    onInfo();
    await rest();
    assert.equal(reloads, 1);
  } finally {
    mock.timers.reset();
  }
});

test('My car opened before the rally is there, or loaded again: the timing computer is told the car as soon as there is a rally', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  try {
    whole = null;
    store['sf-rally-car'] = '7';
    Phones.mount(element());
    await rest();
    assert.deepEqual(here, [['mycar', '']]);
    onLive({ t: 'all', sid: 's', rate: 1, frame: structuredClone(Sample.frame('now').frame) });
    await rest();
    assert.deepEqual(here.at(-1), ['mycar', '7']);
    const n = here.length;
    onLive({ t: 'all', sid: 's', rate: 1, frame: structuredClone(Sample.frame('finish').frame) });
    await rest();
    assert.equal(here.length, n, 'told once');
  } finally {
    mock.timers.reset();
  }
});

test('what a device says about its page goes one at a time, so the last word is the one that counts; after a lost connection it is said again', async () => {
  const posts: { body: Any; done: () => void }[] = [],
    heard: Record<string, (e: Any) => void> = {};
  g.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  g.EventSource = class {
    addEventListener(name: string, f: (e: Any) => void) {
      heard[name] = f;
    }
  };
  g.fetch = (_u: string, o: Any) => new Promise(r => posts.push({ body: JSON.parse(o.body), done: () => r({ ok: true, json: async () => ({ ok: true }) }) })); // prettier-ignore
  g.window = {};
  try {
    require('../renderer/webapi.js');
    const web = g.window.api,
      said = () => posts.map(p => [p.body.id, p.body.view, p.body.of]);
    web.onRallyLive(() => {});
    web.rallyHere('mycar', '');
    heard.hello({ data: '{"id":"a"}' });
    web.rallyHere('mycar', '7');
    web.rallyHere('mycar', '9');
    await rest();
    assert.deepEqual(said(), [['a', 'mycar', '']], 'the next one waits for the answer: two at once can arrive the wrong way round');
    posts[0].done();
    await rest();
    assert.deepEqual(said().slice(1), [['a', 'mycar', '9']], 'then what counts now');
    // (the answer of the connection before never comes: the new one does not wait for it)
    heard.hello({ data: '{"id":"b"}' });
    await rest();
    assert.deepEqual(said().slice(2), [['b', 'mycar', '9']]);
    posts[1].done();
    posts[2].done();
    await rest();
    assert.equal(posts.length, 3);
  } finally {
    delete g.window;
  }
});
