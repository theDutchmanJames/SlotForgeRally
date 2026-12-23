// SlotForge Rally: the results screens (renderer/rallyover.ts): the band, every page at 20:43 and after the final check, the story of the lead, the
// setting, the stamp, and names from the database.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const O = require('../renderer/rallyover.js'),
  RW = require('../renderer/rallywidgets.js'),
  Sample = require('../renderer/rallysample.js');
type Any = any; // the frames, as the test changes them
const f = (m: string): Any => Sample.frame(m).frame;
const words = (h: string) => h.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); // prettier-ignore
const has = (h: string, list: string[]) => list.forEach(x => assert.ok(words(h).includes(x), `${x} in ${words(h).slice(0, 400)}`));

test('the band: who won and by how much, in the colour of the class, with at most three facts', () => {
  const h = O.html(f('final'), { view: 'result' });
  has(h, [
    'Winter Stages – Club Night 3 · rally finished · 5 stages · 22 cars',
    'Pieter Jansen wins by 0.16',
    'Stage wins 2',
    'Total 3:08.12',
    'Results Final'
  ]);
  assert.match(h, /rov-hero" style="--cc:#5b8def"/);
  assert.equal((h.match(/class="rov-chip /g) || []).length, 3);
  has(O.html(f('provisional'), {}), ['Results Provisional']);
  has(O.html(f('now'), {}), ['Pieter Jansen leads by 0.71', 'after stage 3']);
});

test('the pages of the mockup: the result and the classes', () => {
  has(O.html(f('final'), { view: 'result' }), ['1 Pieter Jansen Subaru Impreza Rally · Modern 3:08.12 total 2 stage wins S1 41.86 best stage · win', '+0.16 gap 2 stage wins', '+4.36 gap – stage wins S5 20.28 best stage · +0.23']); // prettier-ignore
  has(O.html(f('final'), { view: 'classes' }), ['Classic 8 cars 1 Jeroen Bakker Ford Escort Mk2 · car 1 · P3 overall 3:10.16 2 Pieter Jansen Lancia Fulvia HF · car 4 · P15 overall +4.74', '3 Sem Willems Lancia Delta Integrale · car 19 · P5 overall +3.54']); // prettier-ignore
  has(O.html(f('final'), { view: 'stages' }), ['1 Pieter Jansen Forest Loop', '41.86 stage best']);
  has(O.html(f('now'), { view: 'next' }), ['A Stage 5 · Harbour Sprint 7 cars']);
  has(O.html(f('final'), { view: 'matrix' }), ['110 of 110 runs']);
});

test('the story: the lead after every stage and its changes', () => {
  const s = O.story(f('final'));
  assert.equal(s.after.length, 5);
  assert.deepEqual([s.after[0].leader, s.after[4].leader], ['e3', 'e3']);
  assert.equal(Math.round(s.after[4].gaps.e7 / 10000), 16);
  assert.equal(s.changes, s.after.filter((x: Any, i: number) => i && x.leader !== s.after[i - 1].leader).length);
  const facts = O.facts(f('final'));
  assert.deepEqual(
    facts.map((x: Any) => x.k),
    ['Most stage wins', 'Closest class fight', 'Changes of the lead', 'Max times']
  );
  assert.match(O.html(f('final'), { view: 'story' }), /<polyline/);
});

test('every page at every moment, also without results; names cannot add HTML', () => {
  for (const m of Object.keys(Sample.MOMENTS)) {
    const x = structuredClone(f(m));
    for (const c of Object.values(x.cars) as Any[]) Object.assign(c, { name: '<img src=x>' + c.no, car: '"><q>' });
    x.event.name = '<i>';
    x.stages.forEach((s: Any) => (s.name = '<u>'));
    x.classes.forEach((c: Any) => Object.assign(c, { name: '<s>', colour: 'red;x' }));
    for (const [v] of O.VIEWS) assert.ok(!/<img|<i>|<u>|<s>|"><q>|red;x|undefined|NaN/.test(O.html(x, { view: v })), `${v} at ${m}`);
  }
  const empty = structuredClone(f('now'));
  empty.standings = { overall: [], classes: {} };
  empty.cells = {};
  empty.awards = [];
  empty.slot = null;
  for (const [v] of O.VIEWS) assert.ok(words(O.html(empty, { view: v })).includes('No results yet'));
});

test('the setting: pages in their order, seconds, a look that exists', () => {
  assert.deepEqual(O.clean(null), { views: ['result', 'classes', 'stages', 'story', 'awards'], sec: 12, look: 'classic' });
  assert.deepEqual(O.clean({ views: ['awards', 'x', 'result'], sec: 900, look: '<b>' }), {
    views: ['result', 'awards'],
    sec: 60,
    look: 'classic'
  });
  assert.deepEqual(
    [0, 11, 12, 24].map(s => O.turn(['a', 'b'], 12, s * 1e6)),
    ['a', 'a', 'b', 'a']
  );
});

test('the Results Wall widget takes turns; the stamp can be switched off everywhere', () => {
  const S = RW.sampleState('final', 2),
    w = { type: 'rawall', opt: { stages: false } },
    at = (sec: number) => RW.content(w, { ...S, nowUs: Math.floor(S.nowUs / 48e6) * 48e6 + sec * 1e6 }).html;
  assert.match(at(0), /class="rov-page rov-v-result"/);
  assert.match(at(12), /rov-page rov-v-classes/);
  assert.match(at(24), /rov-page rov-v-story/);
  const off = { ...S, rally: { ...S.rally, event: { ...S.rally.event, hideStamp: true } } };
  assert.ok(!/Final</.test(RW.content({ type: 'rawall', opt: {} }, off).html));
  for (const type of ['rastandings', 'ramatrix', 'rapodium', 'rachamp', 'raawards']) {
    const seen = (x: Any) => /provisional|final/i.test(words(RW.content({ type, opt: {} }, x).html));
    assert.deepEqual([seen(S), seen(off)], [true, false], type);
  }
});
export type {};
