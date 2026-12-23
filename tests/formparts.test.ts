// A window with a long form that is shown in parts (renderer/formparts.ts): which parts wait, in which order they come, and who gets the whole form at once.
// What a person sees of it (nothing moves, the focus and the typing stay, Save and Escape) is in tools/qa/library-electron.cts, phase forms.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // stand-ins for the elements of a page
const frames: (() => void)[] = [],
  g = globalThis as Any;
g.document = { hidden: false };
g.requestAnimationFrame = (f: () => void) => frames.push(f);
const Parts = require('../renderer/formparts.js');

const frame = () => frames.splice(0).forEach(f => f());
/** an element with so many elements in it, or with these children */
function el(name: string, inside: number | Any[] = 0): Any {
  const cls = new Set<string>(),
    children = Array.isArray(inside) ? inside : [];
  const n: number = Array.isArray(inside) ? inside.reduce((k: number, x: Any) => k + x.getElementsByTagName().length + 1, 0) : inside;
  return {
    name,
    children,
    isConnected: true,
    classList: { add: (c: string) => cls.add(c), remove: (c: string) => cls.delete(c), contains: (c: string) => cls.has(c) },
    getElementsByTagName: () => ({ length: n }),
    matches: (s: string) => s.split(',').includes(name),
    get waits() {
      return cls.has('fp-wait');
    }
  };
}
function win(body: Any): Any {
  const on = new Map<string, Set<(ev: Any) => void>>();
  return Object.assign(el('dialog', [body]), {
    open: false,
    shown: [] as string[],
    showModal(this: Any) {
      this.open = true;
      this.shown = body.children.filter((x: Any) => !x.waits).map((x: Any) => x.name);
    },
    closest(this: Any) {
      return this;
    },
    addEventListener: (t: string, f: Any) => (on.get(t) || on.set(t, new Set()).get(t)!).add(f),
    removeEventListener: (t: string, f: Any) => on.get(t)?.delete(f),
    fire: (type: string, more = {}) => [...(on.get(type) || [])].forEach(f => f({ type, ...more })),
    listeners: () => [...on.values()].reduce((n, x) => n + x.size, 0)
  });
}
const form = () => el('main', [el('a', 90), el('b', 60), el('c', 90), el('d', 90), el('e', 150)]);
const waits = (b: Any) =>
  b.children
    .filter((x: Any) => x.waits)
    .map((x: Any) => x.name)
    .join('');

test('the window opens with the first part, the rest follows from the top down, and then nothing is left of it', async () => {
  const b = form(),
    w = win(b);
  Parts.show(w, b);
  assert.deepEqual(w.shown, ['a', 'b']);
  assert.equal(waits(b), 'cde');
  assert.ok(w.classList.contains('fp-open'), 'the window has its height already');
  let whole = false;
  const done = Parts.whole(w).then(() => (whole = true));
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    frame();
    seen.push(waits(b));
  }
  assert.deepEqual([...new Set(seen)], ['cde', 'de', 'e', '']);
  await done;
  assert.ok(whole);
  assert.ok(!w.classList.contains('fp-open'));
  assert.equal(w.listeners(), 0);
  await Parts.whole(w); // (nothing to wait for)
});

test('a click, Tab, Enter and a save get the whole form first; a letter that is typed does not wait for it', () => {
  for (const [type, more] of [['pointerdown'], ['click'], ['submit'], ['keydown', { key: 'Tab' }], ['keydown', { key: 'Enter' }]] as [
    string,
    object?
  ][]) {
    const b = form(),
      w = win(b);
    Parts.show(w, b);
    w.fire('keydown', { key: 'a' });
    assert.equal(waits(b), 'cde');
    w.fire(type, more);
    assert.equal(waits(b), '', type);
    frame();
    frame();
    frame();
  }
});

test('a section that is too large comes in pieces, a table and a field stay whole; a short form comes in one go', () => {
  const b = el('main', [el('a', 100), el('section', [el('p', 100), el('table', 400), el('.field', 300)])]),
    w = win(b);
  Parts.show(w, b);
  const [p, table, field] = b.children[1].children;
  assert.deepEqual([b.children[1].waits, p.waits, table.waits, field.waits], [false, true, true, true]);
  const small = el('main', [el('a', 100), el('b', 100), el('c', 20)]),
    s = win(small);
  Parts.show(s, small);
  assert.deepEqual([s.open, waits(small)], [true, 'bc'], 'more than half a part is left');
  const short = el('main', [el('a', 100), el('b', 60)]),
    t = win(short);
  Parts.show(t, short);
  assert.deepEqual([t.open, waits(short)], [true, '']);
  frames.length = 0;
});

test('a window that is closed, filled again or not on the screen has nothing left waiting', () => {
  const b = form(),
    w = win(b);
  Parts.show(w, b);
  w.open = false;
  frame();
  frame();
  assert.equal(waits(b), '');
  assert.equal(w.listeners(), 0);
  const first = form(),
    v = win(first);
  Parts.show(v, first);
  Parts.show(v, form());
  assert.equal(waits(first), '', 'the parts of the form of before');
  frames.length = 0;
  g.document.hidden = true;
  const h = form(),
    x = win(h);
  Parts.show(x, h);
  assert.deepEqual([x.open, waits(h), frames.length], [true, '', 0], 'no frames come when the app is not shown');
  g.document.hidden = false;
});
export type {};
