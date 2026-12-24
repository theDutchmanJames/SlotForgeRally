'use strict';
// The controls of a form that are made of buttons (renderer/formui.js): a switch, a row of buttons and cards, on the settings of a stage and a car that use them.
// They are only a face for a setting: the setting stays in the form as a hidden select, with every value it can have.
const test = require('node:test'),
  assert = require('node:assert/strict');
const F = require('../renderer/formui.js'),
  schema = require('../main/schema.js'),
  Icons = require('../renderer/icons.js');
type Field = SF.SchemaFieldDef & { id: string; ui: string; options: string[][]; on?: string; offer?: string[] };
const all: Field[] = Object.values<SF.SchemaKindDef>(schema).flatMap(k => (k.fields || []) as Field[]);
const one = (kind: string, key: string): Field => ({ ...schema[kind].fields.find((f: SF.SchemaFieldDef) => f.key === key), id: key });
const icon = (n: string) => `<svg data-icon="${n}"></svg>`;
const html = (kind: string, key: string, v?: string) => F.field(one(kind, key), v, { label: one(kind, key).label, hint: one(kind, key).hint, icon }) as string;
const count = (h: string, x: RegExp) => (h.match(x) || []).length;

test('the forms of a stage and a car have these controls, each known, with values that exist', () => {
  const used = [...schema.tracks.fields, ...schema.slotcars.fields].filter((f: Field) => f.ui) as Field[];
  assert.deepEqual([...new Set(used.map(f => f.ui))].sort(), ['cards', 'seg', 'switch']);
  for (const f of used) {
    assert(F.has(f.ui), f.key);
    if (f.ui === 'switch') assert(f.options.length === 2 && f.options.some((o: string[]) => o[0] === f.on), f.key);
    for (const v of f.offer || []) assert(f.options.some((o: string[]) => o[0] === v), f.key);
    for (const n of Object.values((f as { icons?: Record<string, string> }).icons || {})) assert(Icons.has(n), n);
  }
  assert(all.length > 0 && !F.has('kind') && !F.has('toString'));
});

test('a row of buttons: one per choice, the chosen one pressed; the value in a hidden select', () => {
  const h = html('tracks', 'finishBy', 'hand');
  assert.equal(count(h, /<button /g), 2);
  assert.match(h, /class="fu-b on" aria-pressed="true" data-pick="finishBy" data-val="hand"/);
  assert.match(h, /class="fu-b" aria-pressed="false" data-pick="finishBy" data-val="beam"/);
  assert(h.includes('role="group"') && h.includes('aria-labelledby="ql-finishBy"') && h.includes('id="ql-finishBy">How a run ends<'));
  assert(h.includes('<select id="f-finishBy" hidden') && h.includes('<option value="hand" selected>') && h.includes('data-key="finishBy"'));
  assert.match(html('tracks', 'finishBy'), /class="fu-b on"[^>]*data-val="beam"/, 'no value yet: the first choice');
  const offered = F.field({ ...one('tracks', 'finishBy'), offer: ['hand'] }, 'beam', { label: 'x' });
  assert(count(offered, /<button /g) === 1 && offered.includes('<option value="beam" selected>'), 'a value that is not offered stays in the select');
  const bad = F.field({ ...one('tracks', 'finishBy'), options: [['a', '<img src=x>'], ['b', 'B']] }, 'a', { label: '<b>x</b>', hint: '"q" & <i>' });
  assert(!/<img|<b>x|<i>/.test(bad), 'words are escaped');
});

test('cards: the name and the line of each choice, the chosen one on', () => {
  const f = one('tracks', 'type'),
    h = html('tracks', 'type', f.options[1][0]);
  assert.equal(count(h, /<button /g), f.options.length);
  for (const [, name, line] of f.options) assert(h.includes(`<b>${name}</b>`) && h.includes(line), name);
  assert.match(h, new RegExp(`class="fu-card on"[^>]*data-val="${f.options[1][0]}"`));
  assert(h.includes('<select id="f-type" hidden') && h.includes('data-icon="check"') && h.includes('fu-cardfield full'));
});

test('a switch: one button that says whether it is on, with what On and Off store', () => {
  const off = html('tracks', 'lights', ''),
    on = html('tracks', 'lights', 'yes');
  assert.match(off, /role="switch" class="fu-sw" aria-checked="false"/);
  assert.match(on, /class="fu-sw on" aria-checked="true"/);
  assert.match(off, /data-pick="lights" data-on="yes" data-off=""/);
  assert(off.includes('Start lights on the board') && off.includes('aria-describedby="hn-lights"') && off.includes('id="hn-lights"'));
  assert(on.includes('<option value="yes" selected>') && off.includes('<option value="" selected>') && count(off, /<option /g) === 2);
});

test('after a change the buttons show the value that the form holds', () => {
  const button = (dataset: Record<string, string>) => {
    const cls = new Set<string>(),
      attr: Record<string, string> = {};
    return { dataset, cls, attr, classList: { toggle: (c: string, on: boolean) => void (on ? cls.add(c) : cls.delete(c)) }, setAttribute: (k: string, v: string) => void (attr[k] = v) };
  };
  const row = [button({ val: 'beam' }), button({ val: 'hand' })],
    sw = [button({ on: 'yes' })],
    root = { querySelectorAll: (q: string) => (q === '[data-pick="finishBy"]' ? row : q === '[data-pick="lights"]' ? sw : []) };
  F.sync(root, one('tracks', 'finishBy'), 'hand');
  assert.deepEqual(row.map(b => [b.cls.has('on'), b.attr['aria-pressed']]), [[false, 'false'], [true, 'true']]);
  F.sync(root, one('tracks', 'lights'), 'yes');
  assert.deepEqual([sw[0].cls.has('on'), sw[0].attr['aria-checked']], [true, 'true']);
  F.sync(root, one('tracks', 'lights'), '');
  assert.deepEqual([sw[0].cls.has('on'), sw[0].attr['aria-checked']], [false, 'false']);
  assert.doesNotThrow(() => (F.sync(null, one('tracks', 'finishBy'), 'x'), F.sync({}, one('tracks', 'finishBy'), 'x')));
});
