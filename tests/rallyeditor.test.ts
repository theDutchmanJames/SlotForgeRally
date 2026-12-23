// SlotForge Rally: the Layout Editor for a rally (renderer/rallyeditor.ts): which layouts are rally layouts, the ready-made ones that come once and are
// never overwritten, the stage choice, Duplicate for next stage, guidelines, the moments of Try It, and the check.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/widgets.js');
require('../renderer/widgetpreview.js');
const RW = require('../renderer/rallywidgets.js'),
  A = require('../renderer/rallyadapt.js'),
  E = require('../renderer/rallyeditor.js'),
  L = require('../renderer/layouts/rally.js'),
  B = require('../renderer/stagebinding.js');
type Any = any; // layouts and widgets as the editor keeps them
RW.register(W);
A.register(W);
const w = (type: string, opt = {}, more = {}): Any => ({ ...W.newWidget(type, null, 0, 0), opt, ...more });
const store = (list: Any[] = []) => {
  const api = {
    list: async () => list,
    add: async (_e: string, l: Any) => void list.push({ ...l, id: 'db' + list.length }),
    setSettings: async (p: Any) => Object.assign(settings, p)
  };
  const settings: Any = {};
  return { api, settings, list };
};

test('which layouts are rally layouts: a scope, a Rally widget, a new one; one with only widgets of the lap race is not', () => {
  assert.ok(E.isRally({ scope: 'stage', widgets: [w('laptime')] }) && E.isRally({ widgets: [w('raclock')] }) && E.isRally({ widgets: [] }) && E.isRally({ kind: 'row', widgets: [w('tyre')] })); // prettier-ignore
  const laps = { widgets: [w('fuel'), w('racelaps')] };
  assert.ok(!E.isRally(laps) && E.isRally({ widgets: [w('fuel'), w('laptime')] }));
  assert.ok(E.shared({ draft: laps }).rally, 'its other widgets still draw the sample rally');
  assert.deepEqual([E.pick({ scope: 'hall', ready: 'x' }), E.pick({ scope: 'hall', ready: 'x' }, true), E.pick({ scope: '<b>' })], [{ scope: 'hall', ready: 'x' }, { scope: 'hall' }, {}]); // prettier-ignore
});

test('the nine ready-made layouts come once; a changed or removed one is left alone; Put back adds only what is gone', async () => {
  const s = store();
  assert.deepEqual(await Promise.all([E.seed(s.api, s.settings), E.seed(s.api, s.settings)]), [9, 9], 'asked twice at once: one time');
  assert.equal(s.list.length, 9);
  assert.equal(s.settings.rallyLayouts, true);
  s.list[0].name = 'Mine';
  s.list[0].widgets = [];
  s.list.splice(3, 1);
  assert.equal(await E.seed(s.api, s.settings), 0);
  assert.equal(s.list.length, 8);
  assert.deepEqual(E.missing(s.list), [L.IDS[3]]);
  assert.equal(await E.seed(s.api, s.settings, true), 1);
  assert.equal(s.list[0].name, 'Mine');
  assert.deepEqual(
    E.sorted(s.list).map((l: Any) => l.ready),
    L.IDS
  );
  // a screen that asks for a ready-made layout gets the club's own copy of it
  assert.equal(E.byId(s.list, L.IDS[0]).name, 'Mine');
  assert.equal(E.byId([], L.IDS[0]).id, L.IDS[0]);
  assert.match(E.listHead(s.list, 'hall'), /data-rl-filter="hall" aria-pressed="true"/);
  assert.match(E.tags(s.list[0]), /Ready-made/);
});

test('the widget list: the Rally folder first with its sub-folders; a row offers the cells of a car', () => {
  const folders: string[] = [];
  const html = E.palette(false, (name: string, b: string) => (folders.push(name), b));
  assert.equal(folders[0], 'Rally');
  assert.deepEqual([...html.matchAll(/rl-sub">([^<]*)/g)].map((m: Any) => m[1]), ['Stage', 'Standings', 'Event', 'Groups', 'Results', 'Director', 'Practice', 'Game systems']); // prettier-ignore
  for (const k of RW.KINDS) assert.ok(html.includes(`data-add="${k.type}"`), k.type);
  assert.ok(!html.includes('data-add="fuel"'));
  const row = E.palette(true, (_n: string, b: string) => b);
  assert.ok(row.includes('data-add="rallyvalue"') && row.includes('data-add="name"') && !row.includes('data-add="raclock"'));
});

test('the stage choice: three choices, one click each; nothing for a widget of the whole hall', () => {
  const a = w('raclock'),
    b = w('laptime', { dp: '1' });
  assert.equal(E.stagePanel([w('rastandings')]), '');
  assert.equal(E.stagePanel([a, w('rastandings')]), '');
  assert.match(E.stagePanel([a, b]), /data-rl-from="screen" aria-pressed="true"/);
  const press = (dataset: Any) => E.click({ dataset } as Any, [a, b]);
  assert.ok(press({ rlFrom: 'fixed' }) && press({ rlStage: '4' }));
  assert.deepEqual(
    [B.of(a), b.opt],
    [
      { from: 'fixed', stage: 4, hold: 8, lane: 0 },
      { dp: '1', stageFrom: 'fixed', stageNo: 4 }
    ]
  );
  assert.match(E.stagePanel([a, b]), /data-rl-stage="4" aria-pressed="true"/);
  assert.ok(press({ rlFrom: 'follow' }) && press({ rlHold: '15' }));
  assert.equal(B.of(a).hold, 15);
  assert.equal(press({ add: 'x' }), false);
  assert.equal(E.badge(w('raclock', { stageFrom: 'fixed', stageNo: 2 })).replace(/<[^>]*>/g, ''), 'S2');
});

test('Duplicate for next stage moves fixed stages on and leaves the others', () => {
  const copies = [w('raonstage', { show: 'one', stageFrom: 'fixed', stageNo: 2 }), w('raclock'), w('rastandings')];
  assert.equal(E.nextStage(copies), 'The copy shows stage 3.');
  assert.deepEqual([B.of(copies[0]).stage, B.of(copies[1]).from], [3, 'screen']);
  assert.equal(E.nextStage([w('raclock')]), '');
});

test('the check: a screen stage on a whole-hall layout, and a widget of the lap race', () => {
  const d = { scope: 'hall', widgets: [w('raclock'), w('raclock', { stageFrom: 'fixed', stageNo: 1 }), w('rastandings'), w('racelaps')] };
  assert.deepEqual(E.problems(d).map((p: Any) => p.index), [0, 3]); // prettier-ignore
  assert.ok(E.amber(d, d.widgets[0]) && !E.amber(d, d.widgets[1]) && E.amber(d, d.widgets[3]));
  assert.deepEqual(E.problems({ ...d, scope: 'stage' }).map((p: Any) => p.index), [3]); // prettier-ignore
  assert.deepEqual(E.problems({ widgets: [w('laptime'), w('fuel')] }).map((p: Any) => p.index), [1], 'also in a layout from before'); // prettier-ignore
  for (const l of L.make()) assert.deepEqual(E.problems(l), [], l.name);
  const bad = { scope: 'hall', widgets: [w('raclock', {}, { title: '<img src=x>' })] };
  assert.ok(!E.warnHtml(bad, []).includes('<img'));
});

test('guidelines for 1, 2, 4, 5, 6 and 8 stages', () => {
  const g = (n: number) => { const x = E.guides(n, 1000, 562); return [x.v.length, x.h.length]; }; // prettier-ignore
  assert.deepEqual([1, 2, 4, 5, 6, 8].map(g), [[1, 1], [1, 0], [1, 1], [4, 0], [2, 1], [3, 1]]); // prettier-ignore
});

test('Try It: eleven moments of the sample rally; the stage of the screen is the one where it happens', () => {
  assert.equal(E.MOMENTS.length, 11);
  const ed: Any = { draft: { scope: 'stage', widgets: [w('raclock')] } };
  E.start(ed);
  for (const [key, , , stage] of E.MOMENTS) {
    ed.rallyPlay.moment = key;
    const s = E.shared(ed);
    assert.equal(s.rallyScreen.stage, stage);
    assert.ok(RW.content(ed.draft.widgets[0], s).html, key);
  }
  ed.rallyPlay.stage = 1;
  assert.equal(E.shared(ed).rallyScreen.stage, 1);
  ed.rallyPlay = { ...ed.rallyPlay, moment: 'run', stage: null, t: 1000 };
  assert.equal(RW.content(ed.draft.widgets[0], E.shared(ed)).html.includes('35.17'), true, 'a second later');
  assert.match(E.barHtml(ed), /This screen's stage/);
});
export type {};
