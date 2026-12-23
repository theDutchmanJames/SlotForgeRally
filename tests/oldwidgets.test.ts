// A layout that was saved for a lap race, in SlotForge Rally: in the editor a widget that a rally does not have is a box with its name and "not in Rally";
// on a screen, a phone and in Hall Control it shows nothing; opening and saving the layout never drops it. (The real app: tools/qa/old-widgets-electron.cts)
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  vm = require('node:vm');
const { code } = require('./source.cjs');
const W = require('../renderer/widgets.js');
require('../renderer/frame.js');
require('../renderer/widgetpreview.js');
const RW = require('../renderer/rallywidgets.js'),
  A = require('../renderer/rallyadapt.js'),
  V = require('../renderer/widgetview.js');
const g = globalThis as Record<string, any>; // any: the globals of the page
g.Widgets = W;
const box = () => ({ style: { cssText: '', display: '', setProperty() {} }, className: '', appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {} } }); // prettier-ignore
g.document = { createElement: box };
const mounted = (type: string, o = {}) => V.mount(box(), W.newWidget(type, 0, 0, 0), W.defaultLayout(), o).el.style.display;
const editor = code('renderer/editor.js'),
  cut = (from: string, to: string) => editor.slice(editor.indexOf(from), editor.indexOf(to));

test('before the rally widgets are there (the lap race itself) nothing is hidden', () => {
  assert.equal(mounted('fuel'), '');
});

test('a rally: a lap-race widget is a box in the editor and nothing on a screen; a widget of a rally stays', () => {
  RW.register(W);
  A.register(W);
  const old = W.REGISTRY.filter((d: SF.WidgetKind) => d.palette === false).map((d: SF.WidgetKind) => d.type);
  assert(old.includes('fuel') && !old.includes('laptime'), 'the kinds that a rally does not have');
  for (const type of old) assert.equal(mounted(type), 'none', type);
  assert.equal(mounted('laptime'), '');
  assert.equal(mounted('fuel', { onButton: () => {} }), '', 'the screen of a lap race itself still shows it');
  const page = vm.createContext({
    Widgets: W,
    RallyAdapt: A,
    state: {},
    esc: (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  });
  vm.runInContext(cut('const goneChart', 'const TINY').replace(/const (goneChart|notInRally)/g, 'var $1'), page);
  for (const type of old) {
    const html = page.previewOf(W.def(type), W.newWidget(type, 0, 0, 0));
    assert(html.includes('<b>' + page.esc(W.def(type).label) + '</b>') && html.includes('not in Rally'), type);
  }
  assert.equal(page.notInRally(W.def('laptime')), false);
});

test('a chart with the Live Track of a lap race: the box in the editor, and on a screen not even its frame', () => {
  const chart = { ...W.newWidget('racechart', 0, 0, 0), opt: { chartDesign: 'old' } },
    def = W.def('racechart');
  const page = vm.createContext({ Widgets: W, RallyAdapt: A, esc: String, state: { editing: { chartDesigns: [{ id: 'old', style: 'track' }] } } }); // prettier-ignore
  vm.runInContext(cut('const goneChart', 'const TINY').replace(/const (goneChart|notInRally)/g, 'var $1'), page);
  assert.match(page.previewOf(def, chart), /<b>Live Track<\/b><small>not in Rally/);
  assert.equal(page.notInRally(def, { ...chart, opt: {} }), false);
  assert.equal(page.notInRally(def), false);
  // on a screen: hidden from the first drawing, and back when the design gets another kind
  const n = V.mount(box(), chart, W.defaultLayout(), {});
  V.fit(n, { gone: true });
  assert.equal(n.el.style.display, 'none');
  try { V.fit(n, {}); } catch { /* (no page here to measure in) */ } // prettier-ignore
  assert.equal(n.el.style.display, '');
});

test('opening and saving never drops a widget: the known ones stay in the draft, the unknown ones are written back', () => {
  const page = vm.createContext({ Widgets: W });
  vm.runInContext(cut('const knownWidgets', 'const editorDirty').replace(/const (\w+Widgets)/g, 'var $1'), page);
  const saved = ['laptime', 'fuel', 'from-another-version'].map(type => ({ type }));
  assert.deepEqual(page.knownWidgets(saved).map((w: { type: string }) => w.type), ['laptime', 'fuel']); // prettier-ignore
  assert.equal(page.knownWidgets(saved).length + page.unknownWidgets(saved).length, saved.length);
});
