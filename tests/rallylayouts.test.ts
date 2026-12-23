// SlotForge Rally: the nine ready-made layouts (renderer/layouts/rally.ts): complete, on the page, with their scope and stage choices, and drawable.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/widgets.js'),
  R = require('../renderer/rallywidgets.js'),
  L = require('../renderer/layouts/rally.js'),
  B = require('../renderer/stagebinding.js'),
  Themes = require('../renderer/widgetthemes.js');
type Any = any; // layouts and widgets as data
R.register(W);
const H = 562.5;

test('nine layouts, in the order of the Layouts page, each with a name, a note, a scope and a filter', () => {
  const all = L.make();
  assert.deepEqual(all.map((l: Any) => l.name), ['Stage Run', 'Hall Control', 'Hall Overview TV', 'Stage-side Clock', 'Standings & Classes', 'Stage Matrix', 'Group Rotation', 'Results Podium', 'Practice']); // prettier-ignore
  assert.deepEqual(all.map((l: Any) => l.scope), ['stage', 'hall', 'hall', 'stage', 'hall', 'hall', 'hall', 'hall', 'stage']); // prettier-ignore
  assert.deepEqual(all.map((l: Any) => L.kindOf(l.id)), ['director', 'director', 'hall', 'stage', 'hall', 'hall', 'hall', 'hall', 'home']); // prettier-ignore
  assert.deepEqual(all.map((l: Any) => l.widgetTheme || ''), ['', '', '', '', 'grandprix', '', '', 'endurance', '']); // prettier-ignore
  assert.ok(all.every((l: Any) => l.note && l.ratioW === 16 && l.ratioH === 9));
  assert.deepEqual(L.IDS, all.map((l: Any) => l.id)); // prettier-ignore
});

test('every widget exists, has settings it knows, lies on the page and over no other one', () => {
  for (const l of L.make()) {
    assert.equal(new Set(l.widgets.map((w: Any) => w.id)).size, l.widgets.length);
    for (const w of l.widgets) {
      const d = W.def(w.type);
      assert.ok(R.TYPES.has(w.type) && d, w.type);
      for (const [k, v] of Object.entries(w.opt)) {
        const o = d.options.find((x: Any) => x.key === k);
        assert.ok(o, `${l.name}: ${w.type} has no setting ${k}`);
        if (o.type === 'select') assert.ok(o.choices.some((c: Any) => c[0] === v), `${w.type}.${k} = ${v}`); // prettier-ignore
        if (o.type === 'number') assert.ok(Number(v) >= o.min && Number(v) <= o.max, `${w.type}.${k} = ${v}`);
      }
      assert.ok(w.x >= 0 && w.y >= 0 && w.x + w.w <= 1000.1 && w.y + w.h <= H + 0.2, `${l.name}: ${w.type} is on the page`);
      assert.equal(Themes.of(w, l), l.widgetTheme || '');
    }
    l.widgets.forEach((a: Any, i: number) =>
      l.widgets.slice(i + 1).forEach((b: Any) => {
        const over = a.x < b.x + b.w - 0.1 && b.x < a.x + a.w - 0.1 && a.y < b.y + b.h - 0.1 && b.y < a.y + a.h - 0.1;
        assert.ok(!over, `${l.name}: ${a.type} and ${b.type} lie over each other`);
      })
    );
  }
});

test('one-stage layouts take the stage of the screen; hall layouts need none', () => {
  for (const l of L.make()) {
    assert.equal(B.scopeOf(l, R.isStageWidget), l.scope);
    assert.equal(B.needsStage(l, R.isStageWidget), l.scope === 'stage', l.name);
  }
  const tiles = L.get('rally-hall-overview').widgets.filter((w: Any) => w.type === 'raonstage');
  assert.deepEqual(tiles.map((w: Any) => B.of(w)), [1, 2, 3, 4, 5].map(stage => ({ from: 'fixed', stage, hold: 8, lane: 0 }))); // prettier-ignore
});

test('every layout draws from the sample rally; each call gives fresh objects', () => {
  for (const l of L.make()) {
    const S = { ...R.sampleState(l.scope === 'stage' ? 'finish' : 'now', l.scope === 'stage' ? 2 : null), layout: l };
    for (const w of l.widgets) {
      const html = R.content(w, S).html;
      assert.ok(html.length > 50 && !html.includes('rw-none'), `${l.name}: ${w.type}`);
      if (l.widgetTheme) assert.ok(html.includes('rw-wt-' + R.THEME[l.widgetTheme]));
    }
  }
  const a = L.get('rally-matrix');
  a.widgets[0].opt.changed = 1;
  assert.deepEqual(L.get('rally-matrix').widgets[0].opt, {});
  assert.equal(L.get('nothing'), null);
});
export type {};
