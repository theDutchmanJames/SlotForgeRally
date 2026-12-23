// SlotForge Rally: the rally game systems in the rulebook editor (renderer/setup/gamesection.ts), and what a run costs with them in Scoring explained.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const G = require('../renderer/setup/gamesection.js'),
  W = require('../renderer/setup/rulebookwords.js'),
  UI = require('../renderer/setup/rulebookui.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Rec = require('../renderer/rallyrecords.js'),
  X = require('../renderer/scoring.js');
const { plain } = require('./resultsscene');
type Values = Record<string, unknown>;
const base = Rec.flat(Rules.DEFAULT),
  refs = { classes: [], tags: [], raceclasses: [{ id: 'c1', name: '<Classic>' }] },
  view = (values: Values = {}, more: Values = {}) => ({ values: { ...structuredClone(base), ...values }, base, baseName: 'Default', group: 'game', find: '', mode: 'rules', advanced: false, open: false, readOnly: false, refs, ...more }), // prettier-ignore
  all = (mode: string) => Object.fromEntries(['service', 'fuel', 'tyres', 'damage', 'weather'].map(s => [`game.${s}.mode`, mode])),
  sources = (html: string) => [...html.matchAll(/data-in="game\.damage\.sources\.(\w+)"/g)].map(m => m[1]);

test('the Default rulebook has every system off, and then only the five choices are shown', () => {
  for (const s of ['service', 'fuel', 'tyres', 'damage', 'weather']) assert.equal(base[`game.${s}.mode`], 'off', s);
  assert.equal(base['game.luck.random'], false);
  const html = G.html(view());
  assert.equal((html.match(/class="gs-sys /g) || []).length, 5);
  assert.equal((html.match(/data-v="off" class="on"/g) || []).length, 5);
  assert.ok(!html.includes('gs-box') && !html.includes('ru-more'));
  assert.match(plain(html), /With everything off, a run is just its measured time/);
  assert.match(plain(html), /Track power is never touched/);
});
test('every rule of the game systems is reachable, once, and one that has no use now is not shown', () => {
  const seen = new Set<string>();
  const looks: Values[] = [
    all('clock'),
    { ...all('clock'), 'game.luck.random': true, 'game.damage.sources.random': true, 'game.tyres.spare.carry': true, 'game.fuel.dry': 'penalty', 'game.luck.seed': 'fixed' }, // prettier-ignore
    { ...all('show'), 'game.tyres.wearBy': 'distance' }
  ];
  for (const v of looks) {
    const html = G.html(view(v, { advanced: true })),
      paths = [...html.matchAll(/data-(?:in|rv|ra)="(game\.[^"|]+)/g)].map(m => m[1]);
    paths.forEach(p => seen.add(p));
    assert.equal((html.match(/data-in="game\.tyres\.setsPerEvent"/g) || []).length, 3, 'one stepper: less, the number, more');
  }
  for (const f of Rules.SCHEMA) if (f.group === 'game') assert.ok(seen.has(f.path), f.path + ' can be set');
  const quiet = G.html(view(all('show'), { advanced: true }));
  for (const p of ['game.tyres.wearPctPer10m', 'game.fuel.dryPenaltySec', 'game.luck.fixedSeed', 'game.luck.equalDraw', 'game.damage.failPerScaleKm.engine']) assert.ok(!quiet.includes(`"${p}"`), p); // prettier-ignore
});
test('every source of damage and of luck has its own switch', () => {
  const html = G.html(view(all('show')));
  assert.deepEqual(sources(html), ['marshal', 'director', 'deslot', 'random']);
  assert.match(html, /data-in="game\.luck\.random"/);
  assert.match(html, /data-in="game\.tyres\.punctureBasePct\|on"/);
  // punctures off is a chance of 0; on again is the usual chance
  const off = UI.setRule(view(all('show')).values, 'game.tyres.punctureBasePct|on', false, refs);
  assert.equal(off['game.tyres.punctureBasePct'], 0);
  assert.ok(!G.html(view(off, { advanced: true })).includes('surfaceFactor'));
  assert.equal(UI.setRule(off, 'game.tyres.punctureBasePct|on', true, refs)['game.tyres.punctureBasePct'], 4);
  // a chance without random events says that nothing will happen
  assert.match(plain(html), /Random events are off under Luck and fairness/);
  assert.ok(!plain(G.html(view({ ...all('show'), 'game.luck.random': true }))).includes('Random events are off under'));
  const none = Object.fromEntries(sources(html).map(s => [`game.damage.sources.${s}`, false]));
  assert.match(plain(G.html(view({ ...all('show'), ...none }))), /Every source is off/);
});
test('only the systems that are on have a box; Simple keeps the rare rules behind one button, but never one that differs', () => {
  const html = G.html(view({ 'game.tyres.mode': 'show' }));
  assert.ok(html.includes('gs-box gs-tyres') && html.includes('gs-box gs-luck'));
  assert.ok(!html.includes('gs-box gs-fuel') && !html.includes('gs-box gs-damage'));
  assert.match(html, /data-do="open"/);
  assert.ok(!html.includes('"game.tyres.cliffPct"'));
  assert.ok(G.html(view({ 'game.tyres.mode': 'show', 'game.tyres.cliffPct': 40 })).includes('"game.tyres.cliffPct"'));
  assert.ok(!G.html(view({ 'game.tyres.mode': 'show' }, { advanced: true })).includes('data-do="open"'));
  // (the weather is drawn from the seed without random events too)
  assert.match(G.html(view({ 'game.weather.mode': 'show' })), /data-in="game\.luck\.seed"/);
  assert.ok(!G.html(view({ 'game.fuel.mode': 'show' })).includes('gs-luck'));
});
test('the compounds are read in Simple and typed in Advanced; a name from a file is escaped; the Default rulebook cannot be changed', () => {
  const table = { ...(base['game.tyres.table'] as object), own: { label: '<b>Own</b>', gravel: 1, tarmac: 1, snow: 1, wet: 1 } },
    v = { ...all('show'), 'game.tyres.table': table };
  const simple = G.html(view(v)),
    adv = G.html(view(v, { advanced: true }));
  assert.ok(!simple.includes('data-rv="game.tyres.table'));
  assert.match(adv, /data-rv="game\.tyres\.table\|gravelSoft\.tarmac"/);
  for (const h of [simple, adv]) assert.ok(h.includes('&lt;b&gt;Own&lt;/b&gt;') && !h.includes('<b>Own</b>'));
  const set = UI.setRule(view(v).values, 'game.tyres.table|gravelSoft.tarmac', '3.5', refs);
  assert.equal((set['game.tyres.table'] as Record<string, { tarmac: number }>).gravelSoft.tarmac, 3.5);
  const locked = G.html(view(v, { advanced: true, readOnly: true }));
  assert.ok(
    !/<(input|select)(?![^>]*disabled)/.test(locked.replace(/<fieldset disabled[\s\S]*?<\/fieldset>/g, '')),
    'every control is off'
  );
  assert.ok(!locked.includes('data-do="reset"'));
});
test('one number for every class, or one per class', () => {
  const v = view(all('show'));
  assert.match(G.html(v), /data-ra="game\.fuel\.useLPerScaleKm\|each"/);
  const each = UI.setRule(v.values, 'game.fuel.useLPerScaleKm|each', true, refs);
  assert.deepEqual(each['game.fuel.useLPerScaleKm'], { default: 4.5, c1: 4.5 });
  const html = G.html(view(each));
  assert.ok(html.includes('&lt;Classic&gt;') && !html.includes('<Classic>'));
});
test('Rally game night shows every system and puts none on the clock', () => {
  const v = { ...base, ...G.PRESET.values },
    { rulebook, warnings } = Rules.clean({ id: 'x', name: G.PRESET.name, ...G.PRESET.values }),
    c = Rules.resolve(rulebook).cfg;
  assert.deepEqual(warnings, []);
  for (const s of ['service', 'fuel', 'tyres', 'damage', 'weather'] as const) assert.equal(c.game[s].mode, 'show', s);
  assert.equal(c.game.damage.sources.random, false, 'parts do not fail unless the club wants it');
  assert.deepEqual(W.chips(v).filter((x: { changed: boolean }) => x.changed).map((x: { text: string }) => x.text), ['Service park 30 min shown', 'Fuel shown', 'Tyres shown', 'Damage shown', 'Weather shown']); // prettier-ignore
  assert.equal(W.status('game', W.cfgOf(v)), '5 systems shown, none on the clock');
  assert.equal(W.status('game', W.cfgOf({ ...v, 'game.tyres.mode': 'clock', 'game.damage.mode': 'clock' })), 'Tyres, damage on the clock');
  assert.match(plain(G.html(view(v))), /Loop 1 3 stages Service · 30 min Loop 2 2 stages/);
});
test('search finds the rules of a system that is on, and the system itself when it is off', () => {
  const found = (t: string, v: Values) => W.find(t, { ...base, ...v }).map((f: { path: string }) => f.path);
  assert.deepEqual(found('puncture chance', {}), []);
  assert.ok(found('fuel load', {}).includes('game.fuel.mode'));
  assert.ok(found('puncture chance', all('show')).includes('game.tyres.punctureBasePct'));
});

test('Scoring explained: every effect of a game system, against sums made by hand', () => {
  const cfg = (more: Values = {}) => Rules.resolve(null, more).cfg,
    work = (values: Values = {}, changed: Values = {}) => X.work('game', cfg(), { values, changed }),
    cells = (w: { table: { rows: { cells: unknown[] }[] } }) => w.table.rows.map(r => r.cells);
  // 52.184: damage 2 % 1.04368; fuel 0.4 % 0.208736; wet 1 % 0.52184; worn 0.5 % 0.26092; puncture (52.184 − 25.04832) × 4.5 % 1.2211056
  const w = work();
  assert.deepEqual(cells(w), [
    ['Measured time', '52.18', ''],
    ['Damage', '+1.04', 'on the clock'],
    ['Fuel weight', '+0.21', 'on the clock'],
    ['Wrong tyres', '+0.52', 'on the clock'],
    ['Worn tyres', '+0.26', 'on the clock'],
    ['Puncture', '+1.22', 'on the clock'],
    ['Stage time', '55.44', '']
  ]);
  assert.equal(w.live.sum, '52.184 + 1.04368 + 0.208736 + 0.52184 + 0.26092 + 1.221106 = 55.440282 s');
  assert.equal(w.live.chance, '4 % × 1.5 × 1.6 = 9.6 %');
  assert.equal(w.live.late, '32 of 30 min: 2 × 10 s = +20 s');
  // show only: the same effects, the measured time; as in the Default rulebook: none
  const show = cells(work({ how: 'show' }));
  assert.equal(show.length, 7);
  assert.equal(show.at(-1)![1], '52.18');
  assert.ok(show.slice(1, -1).every(c => c[2] === 'shown, not counted'));
  assert.deepEqual(cells(work({ how: 'rules' })), [['Measured time', '52.18', ''], ['Stage time', '52.18', '']]); // prettier-ignore
  // the spare wheel: never more than the fitting; it weighs 0.3 % (a run over the max time has no time to add to)
  const spare = work({ spare: true }, { 'game.tyres.spare.fitSec': 1 });
  assert.match(spare.live.puncture, /or 1 s to fit the spare wheel: \+1\.00/);
  assert.ok(cells(spare).some(c => c[0] === 'Spare wheel' && c[1] === '+0.16'));
  assert.match(work({ time: 300 }).live.puncture, /MT: there is no time to add to/);
  // the rules of Try it are used
  assert.match(work({}, { 'game.damage.pctPerLevel': 5 }).live.damage, /× 5 % = \+2\.61/);
  assert.match(work({}, { 'game.weather.timePct.wet': 3 }).live.weather, /× 3 % = \+1\.57/);
});
