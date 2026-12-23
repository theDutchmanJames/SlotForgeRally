'use strict';
// 2.4.0: the status lights of the main menu (renderer/racecheck.js, mainbar.js, SlotForgeRestyle.md "Status Lights"): Timing, Next, Network; red to fix,
// amber to know, green ready. What the rally puts in them is in rallyhome.test.ts (home/rallycheck.js).
const test = require('node:test'),
  assert = require('node:assert/strict');
const RC = require('../renderer/racecheck.js');
const { code, has } = require('./source.cjs');
const line = (level: string, title: string, more = {}) => ({ level, title, ...more });
const base = { name: 'Winter 3', running: false, stages: 2, timed: 2, timing: [line('ok', 'Stage 1'), line('ok', 'Stage 2')], next: [line('ok', '12 cars entered')], network: [line('off', 'Sharing is off')], foot: '34 drivers · 62 cars' }; // prettier-ignore

test('each light is its worst line; only what must be fixed says "Not ready"', () => {
  const ok = RC.build(base);
  assert.deepEqual([ok.lights, ok.ready, ok.word], [{ timing: 'ok', race: 'ok', sharing: 'off' }, true, 'Ready']);
  assert.deepEqual(ok.sections.map((s: { note: string }) => s.note), ['Ready', 'Every stage is timed', '']); // prettier-ignore
  const bad = RC.build({ ...base, timed: 1, timing: [line('ok', 'Stage 1'), line('bad', 'Stage 2')], next: [line('warn', 'No start time'), line('bad', 'A car has no class')] }); // prettier-ignore
  assert.deepEqual([bad.lights.timing, bad.lights.race, bad.ready, bad.word], ['bad', 'bad', false, 'Not ready']);
  assert.deepEqual(bad.sections.map((s: { note: string }) => s.note), ['Not ready: 1 to fix', '1 of 2 timed', '']); // prettier-ignore
  const on = RC.build({ ...base, running: true, next: [line('off', 'x'), line('warn', 'y')] });
  assert.deepEqual([on.word, on.lights.race, on.sections[0].note], ['Running', 'warn', 'Running · 1 to know']);
  assert.equal(RC.build({ ...base, name: '', stages: 0, timing: [], next: [] }).word, 'No rally');
});

test('the button of the main menu and its drop-down: names escaped, a button where something can be put right', () => {
  const c = RC.build({ ...base, timing: [line('bad', 'Stage <1>', { sub: 'No sensor', inputs: [{ text: 'A9', ok: false }], fix: { go: 'hardware', label: 'Connect it' } })] }), // prettier-ignore
    btn = RC.lightsHtml(c, true),
    panel = RC.panelHtml(c, { live: '2 live screens' });
  assert.match(btn, /id="mb-st" aria-haspopup="dialog" aria-expanded="true"/);
  assert.deepEqual([...btn.matchAll(/<i class="([a-z]+)"/g)].map(m => m[1]), ['bad', 'ok', 'off']); // prettier-ignore
  assert.match(btn, /aria-label="Status: Timing: needs you, Next: ready, Network: off"/);
  assert.deepEqual([...panel.matchAll(/data-sec="([a-z]+)"/g)].map(m => m[1]), ['timing', 'race', 'sharing']); // prettier-ignore
  assert.match(panel, /<li class="bad"><i aria-hidden="true">!<\/i><span>Stage &lt;1&gt;<small>No sensor<\/small><em class="mbs-in"><b class="warn">A9<\/b><\/em><\/span><button type="button" class="btn" data-st-go="hardware">Connect it<\/button><\/li>/); // prettier-ignore
  assert.match(panel, /<div class="mbs-foot"><span>34 drivers · 62 cars<\/span><span>2 live screens<\/span>/);
  assert.ok(!/race|lap\b/i.test((btn + panel).replace(/<[^>]*>/g, '')), 'no words of the lap race');
  assert(has(code('renderer/mainbar.js'), "connections: 'sharing'"));
});
export type {}; // (a module of its own)
