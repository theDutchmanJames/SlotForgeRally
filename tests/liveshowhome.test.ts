// Home for the audience on a live screen (liveshow.ts): the page follows the rally at whatever moment the rally comes in.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // a page of a few made-up elements, and frames changed by hand
const g = globalThis as Any;
class El {
  className = '';
  innerHTML = '';
  dataset: Any = {};
  style: Any = {};
  children: El[] = [];
  up: El | null = null;
  clientWidth = 0;
  classList = {
    add: (c: string) => void (this.className += ' ' + c),
    remove: (c: string) => void (this.className = this.className.split(' ').filter(x => x !== c).join(' ')), // prettier-ignore
    contains: (c: string) => this.className.split(' ').includes(c)
  };
  get firstElementChild() { return this.children[0] || null; } // prettier-ignore
  append(el: El) { el.up = this; this.children.push(el); } // prettier-ignore
  appendChild(el: El) { this.append(el); } // prettier-ignore
  replaceChildren(...list: El[]) { this.children = []; list.forEach(el => this.append(el)); } // prettier-ignore
  remove() { if (this.up) this.up.children = this.up.children.filter(x => x !== this); } // prettier-ignore
  addEventListener() {}
  removeEventListener() {}
}
g.document = { createElement: () => new El() };
g.requestAnimationFrame = () => 0;
g.cancelAnimationFrame = () => {};
for (const [name, file] of [['ScreenSet', 'screenset'], ['LivePlayer', 'liveplayer'], ['StageBinding', 'stagebinding'], ['RallyFrame', 'rallyframe'], ['RallyWidgets', 'rallywidgets'], ['RallyLayouts', 'layouts/rally'], ['LiveHome', 'livehome']]) g[name] = require(`../renderer/${file}.js`); // prettier-ignore
g.LiveHome = { ...g.LiveHome, mount: () => () => {} };
g.Frame = { fontEpoch: () => 0 };
g.LiveCanvas = { build: () => [], dispose() {}, paint() {} };
const Show = require('../renderer/liveshow.js'),
  Sample = require('../renderer/rallysample.js');

const running = Sample.frame('now').frame,
  planned = { ...running, event: { ...running.event, state: 'planned', slot: 0, runs: 0 } },
  // what is on: the cover of Home, or a page of stages and standings
  seen = (host: El) => host.children.map(x => (x.classList.contains('ls-home') ? 'cover' : x.classList.contains('ls-page') ? 'page' : x.className)); // prettier-ignore
function screenOf() {
  const host = new El();
  let frame: Any = null;
  const show = Show.create(host, { screen: g.ScreenSet.make({ others: [], layout: g.ScreenSet.HOME, home: 'hall' }), source: { frame: () => frame, nowUs: () => 0 } }); // prettier-ignore
  return { host, show, at: (f: Any) => ((frame = f), show.paint(), seen(host)) };
}

test('the rally comes in while it is under way, after the screen was on its cover without a rally: the stages and the standings', () => {
  assert.equal(g.LiveHome.phase(running), 'hall');
  const s = screenOf();
  assert.deepEqual(seen(s.host), ['cover'], 'no rally yet');
  assert.deepEqual(s.at(running), ['page'], 'the view and the rally arrive together (a restart, and then Resume)');
  s.show.dispose();
});
test('the rally starts while its cover is on, and goes away again', () => {
  const s = screenOf();
  assert.deepEqual(s.at(planned), ['cover']);
  assert.deepEqual(s.at(running), ['page']);
  assert.deepEqual(s.at(null), ['cover']);
  assert.deepEqual(s.at(running), ['page'], 'and once more');
  s.show.dispose();
});
