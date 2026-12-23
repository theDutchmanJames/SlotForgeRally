// The rulebook pages of Rally Setup: the words (rulebookwords), the editor's parts (rulebookui) and the file a rulebook is shared as.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/setup/rulebookwords.js'),
  UI = require('../renderer/setup/rulebookui.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  Rec = require('../renderer/rallyrecords.js');
const { plain } = require('./resultsscene');
const base = Rec.flat(Rules.DEFAULT),
  refs = { classes: [], tags: [] },
  view = (values: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({ values: { ...structuredClone(base), ...values }, base, baseName: 'Default', group: 'run', find: '', mode: 'rules', advanced: false, open: false, readOnly: false, refs, ...more }); // prettier-ignore

test('every rule of the engine is in one group of the editor, and every rule named here exists', () => {
  const groups = W.GROUPS.map((g: { id: string }) => g.id);
  for (const f of Rules.SCHEMA) assert.ok(groups.includes(f.group), f.path);
  for (const p of [...W.SIMPLE, ...Object.keys(W.HINTS), ...Object.keys(W.UNIT)]) assert.ok(Rules.field(p), p);
  for (const f of Rules.SCHEMA) if (W.needs(f.path)) assert.ok(Rules.field(W.needs(f.path)), f.path);
});
test('Simple hides the rare rules and says how many, Advanced shows them all, and nothing that differs is hidden', () => {
  const paths = (x: { path: string }[]) => x.map(f => f.path);
  const simple = W.rows('run', base, false),
    all = W.rows('run', base, true);
  assert.ok(paths(simple.shown).includes('run.maxTimeSec') && simple.more.length > 5);
  assert.equal(simple.shown.length + simple.more.length, all.shown.length);
  assert.equal(all.more.length, 0);
  const rare = simple.more[0].path;
  assert.ok(paths(W.rows('run', base, false, new Set([rare])).shown).includes(rare), 'a changed rule is shown in Simple too');
  assert.match(plain(UI.rulesHtml(view())), new RegExp(`Only if you need it · ${simple.more.length} rows`));
});
test('a rule that only matters with another one is shown with it', () => {
  assert.equal(W.applies('run.practice.laps', base), true);
  assert.equal(W.applies('run.practice.laps', { ...base, 'run.practice.mode': 'none' }), false);
  assert.equal(W.applies('run.practice.timeSec', { ...base, 'run.practice.mode': 'time' }), true);
});
test('the card says the DATA rules in chips and rows, and marks a chip that differs', () => {
  assert.deepEqual(W.chips(null).map((c: { text: string }) => c.text), ['Standing start', 'Max 120 s', '2 practice laps', 'Ties: stage 1', 'No scrutineering', 'Game systems off']); // prettier-ignore
  assert.ok(W.chips(null).every((c: { changed: boolean }) => !c.changed));
  assert.deepEqual(W.chips({ 'run.maxTimeSec': 90 }).filter((c: { changed: boolean }) => c.changed).map((c: { text: string }) => c.text), ['Max 90 s']); // prettier-ignore
  const html = UI.cards([Rec.DEFAULT_RECORD(), { id: 'a', name: '<Ours>', 'run.maxTimeSec': 90 }], { a: ['Club <1>'] });
  assert.match(plain(html), /Default rulebook Default/);
  assert.match(html, /&lt;Ours&gt;/);
  assert.ok(!html.includes('<Ours>') && !html.includes('Club <1>'));
  assert.match(plain(html), /1 difference/);
  const own = html.slice(html.indexOf('data-book="a"')),
    built = html.slice(0, html.indexOf('data-book="a"'));
  assert.ok(own.includes('data-do="delete"') && !built.includes('data-do="delete"'), 'the built-in rulebook cannot be deleted');
});
test('a changed rule says its default, with a way back; what is changed goes through the engine', () => {
  const values = UI.setRule(view().values, 'run.maxTimeSec', 125, refs);
  assert.equal(values['run.maxTimeSec'], 125);
  const html = UI.rulesHtml(view(values));
  assert.match(plain(html), /Default: 120 s Reset/);
  assert.match(html, /data-do="reset" data-id="run\.maxTimeSec"/);
  assert.ok(!UI.rulesHtml(view(values, { readOnly: true })).includes('data-do="reset"'));
  const f = Rules.field('run.maxTimeSec');
  assert.equal(UI.setRule(values, 'run.maxTimeSec', 1e9, refs)['run.maxTimeSec'], f.max, 'the engine keeps the limits');
  assert.equal(UI.setRule(values, 'run.maxTimeSec', null, refs), values, 'an empty box changes nothing');
  assert.deepEqual(UI.setRule(values, 'champ.points', '30, 20 10', refs)['champ.points'], [30, 20, 10]);
});
test('awards and the scrutineering list can be changed and added to', () => {
  let v = UI.addItem(view().values, 'awards');
  const n = v.awards.length - 1;
  v = UI.setRule(v, `awards|${n}.label`, 'Best on snow', refs);
  v = UI.setRule(v, `awards|${n}.surface`, 'snow', refs);
  v = UI.setRule(v, `awards|${n}.among`, 'rtr:', refs);
  assert.deepEqual([v.awards[n].label, v.awards[n].filter], ['Best on snow', { surface: 'snow', rtr: true }]);
  v = UI.addItem(UI.addItem(v, 'control.checklist'), 'control.checklist');
  assert.equal(new Set(v['control.checklist'].map((x: { id: string }) => x.id)).size, v['control.checklist'].length, 'every check has its own id'); // prettier-ignore
});
test('a section the club never uses is left out of the list; one that does something stays as a line', () => {
  assert.deepEqual(W.hiddenOf(['control', 'run', 'nothing', 'awards']), ['awards', 'control'], 'how a run goes can never be hidden');
  assert.deepEqual(W.hiddenOf(null), []);
  const rail = (hidden: string[], values = {}, more = {}) => UI.railHtml(view(values, { hidden, ...more }), []),
    has = (html: string, g: string) => html.includes(`data-do="group" data-id="${g}"`);
  assert.equal(rail([]).match(/data-do="group"/g).length, W.GROUPS.length, 'nothing is hidden until the club says so');
  const off = rail(['control', 'powerStage']);
  assert.ok(!has(off, 'control') && !has(off, 'powerStage') && has(off, 'champ'));
  assert.match(plain(off), /Choose the sections 2 hidden/);
  const on = rail(['control', 'powerStage'], { 'control.parcFerme': true });
  assert.ok(has(on, 'control') && !has(on, 'powerStage'));
  assert.match(plain(on), /Hidden, but switched on Parc fermé & scrutineering On/);
  // (a championship that follows this rulebook uses its points, also as the Default rulebook has them)
  assert.ok(!has(rail(['champ']), 'champ') && has(rail(['champ'], {}, { champ: true }), 'champ'));
  assert.match(plain(rail(['champ'], { 'champ.points': [9] })), /switched on Championship On/);
  // the rules of one stage have their own short list
  assert.ok(!rail(['penalties'], {}, { stage: true }).includes('data-do="sections"'));
  assert.equal(UI.mainHtml(view({}, { mode: 'sections', hidden: ['awards'] }), 'x').match(/type="checkbox"[^>]*checked|aria-checked="true"/g).length, W.CAN_HIDE.length - 1); // prettier-ignore
});
test('the differences and the plain words come from the engine', () => {
  const v = view({ 'run.maxTimeSec': 90 });
  assert.match(plain(UI.diffHtml(v, 'Ours')), /1 difference.*Max time per stage 120 s 90 s/);
  assert.match(plain(UI.diffHtml(view(), 'Ours')), /No differences/);
  assert.deepEqual(
    W.plain(v.values).map((x: string[]) => x[1]),
    Rules.describe(W.cfgOf(v.values)).slice(0, -1),
    'racers do not read which screen or voice the club uses'
  );
  assert.match(plain(UI.wordsHtml(v.values)), /90 s/);
});
test('a rulebook names a layout and an Audio Set; what is not on this computer keeps its name and changes nothing', async () => {
  const gone = { id: 'set-9', name: '<Loud>' },
    v = view({ 'show.audioSet': gone }, { group: 'show' }),
    html = UI.rulesHtml(v);
  assert.match(html, /<option value="set-9" selected>&lt;Loud&gt;<\/option>/);
  assert.equal(W.status('show', W.cfgOf(v.values)), '<Loud>');
  assert.equal(W.status('show', W.cfgOf(base)), 'As on this computer');
  assert.equal(UI.setRule(v.values, 'show.audioSet', '', refs)['show.audioSet'], null);
  assert.deepEqual(UI.setRule(v.values, 'show.audioSet', 'set-9', refs)['show.audioSet'], gone);
  assert.equal(UI.setRule(v.values, 'show.layout', 'no-such-layout', refs)['show.layout'], null);
  const got: string[] = [],
    get = (have: string[]) => async (id: string) => (got.push(id), have.includes(id) ? { id } : null),
    cfg = (o: object) => Rules.resolve(null, o).cfg;
  assert.deepEqual(await Rec.audioSet(cfg({ 'show.audioSet': gone }), 'mine', get(['set-9', 'mine'])), { id: 'set-9' });
  assert.deepEqual(await Rec.audioSet(cfg({ 'show.audioSet': gone }), 'mine', get(['mine'])), { id: 'mine' });
  assert.equal(await Rec.audioSet(cfg({}), '', get(['mine'])), null);
  assert.deepEqual(got, ['set-9', 'set-9', 'mine']);
  // the standard set of live screens
  const S = require('../renderer/screenset.js'),
    side = (more: string[] = []) => S.standard([{ stage: 1 }, { stage: 2 }], [], ...more).map((x: { layout: string }) => x.layout);
  assert.deepEqual(side(), [S.HALL, S.SIDE, S.SIDE]);
  assert.deepEqual(side(['ours']), [S.HALL, 'ours', 'ours']);
});
test('the differences with any other rulebook, side by side; only the own base can be gone back to', () => {
  const others = [{ id: 'b2', name: 'Kids <2>', values: { ...base, 'run.maxTimeSec': 60 } }],
    v = view({ 'run.maxTimeSec': 90 }, { mode: 'diff', others });
  assert.match(plain(UI.mainHtml(v, 'Ours')), /Compare with .*Differs from the Default rulebook 1 difference.*120 s 90 s Reset/);
  const html = UI.mainHtml({ ...v, against: 'b2' }, 'Ours');
  assert.match(plain(html), /Differs from Kids <2> 1 difference.*Max time per stage 60 s 90 s/);
  assert.ok(!html.includes('<2>') && !html.includes('data-do="reset'));
  assert.match(plain(UI.mainHtml({ ...v, against: 'gone' }, 'Ours')), /120 s 90 s/, 'a rulebook that is gone: the base again');
  assert.ok(!plain(UI.mainHtml(view({}, { mode: 'diff' }), 'Ours')).includes('Compare with'), 'nothing to choose from');
});
test('the rules in words go into the handbook and on a sheet as they are', () => {
  const Sheet = require('../renderer/setup/rulesheet.js'),
    RichText = require('../renderer/richtext.js'),
    all = Sheet.sheets({ id: 'n', name: 'Winter Night', date: '', at: null, words: [['The runs', 'A & B']] }, [{ id: 'k', name: '<Kids>', run: { maxTimeSec: 60 } }]); // prettier-ignore
  assert.deepEqual(all.map((s: { id: string }) => s.id), ['rally', 'book:' + Rec.DEFAULT_ID, 'book:k']); // prettier-ignore
  const html = Sheet.handbook(all[2]);
  assert.ok(html.startsWith('<h2>&lt;Kids&gt;</h2><h3>') && /60 s/.test(html));
  assert.equal(RichText.clean(html), html, 'the handbook keeps all of it');
  assert.equal(RichText.clean(Sheet.handbook(all[0])), '<h2>Winter Night</h2><h3>The runs</h3><p>A &amp; B</p>');
  assert.equal(Sheet.fileName('A/B: C'), 'A B C rules.pdf');
});
test('search finds a rule by its name, its hint and its choices', () => {
  const found = (t: string) => W.find(t, base).map((f: { path: string }) => f.path);
  assert.ok(found('max time').includes('run.maxTimeSec'));
  assert.ok(found('called twice').includes('penalties.lateToLineSec'));
  assert.deepEqual(found('zzz'), []);
});
test('one stage: only what a stage may set itself', () => {
  assert.match(plain(UI.rulesHtml(view({}, { stage: true, advanced: true }))), /Max time per stage/);
  assert.match(plain(UI.rulesHtml(view({}, { stage: true, group: 'champ' }))), /Nothing here for one stage/);
});
test('the game systems have their place, and WP8 can fill it', () => {
  assert.match(UI.rulesHtml(view({}, { group: 'game' })), /data-game-systems/);
  UI.setGameSection(() => '<i>theirs</i>');
  assert.match(UI.rulesHtml(view({}, { group: 'game' })), /<i>theirs<\/i>/);
  UI.setGameSection(null);
});
test('a rulebook goes to a file and back; what is wrong is said, and nothing unknown gets in', () => {
  const file = W.toFile({ id: 'x', name: 'Ours', 'run.maxTimeSec': 90 }),
    back = W.fromFile('\ufeff' + file);
  assert.equal(back.record.name, 'Ours');
  assert.deepEqual(
    Rec.differences(back.record).map((d: { path: string }) => d.path),
    ['run.maxTimeSec']
  );
  const bad = JSON.parse(file);
  bad.rulebook.run.maxTimeSec = 1e9;
  bad.rulebook.evil = { a: 1 };
  const r = W.fromFile(JSON.stringify(bad));
  assert.ok(r.warnings.length >= 1 && !('evil' in r.record));
  assert.equal(r.record['run.maxTimeSec'], Rules.field('run.maxTimeSec').max);
  assert.match(W.fromFile('{').error, /damaged/);
  assert.match(W.fromFile('{"a":1}').error, /not a rulebook/);
  assert.match(W.fromFile(JSON.stringify({ ...JSON.parse(file), version: 2 })).error, /newer/);
});
export type {};
