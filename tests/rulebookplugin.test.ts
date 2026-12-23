// SlotForge Rally: rule plugins in the rulebook editor (renderer/setup/rulebookplugin.ts), and what Results says about them.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Plug = require('../renderer/setup/rulebookplugin.js'),
  UI = require('../renderer/setup/rulebookui.js'),
  Rec = require('../renderer/rallyrecords.js'),
  Rules = require('../renderer/rally/rulebook.js'),
  P = require('../renderer/results/resultspages.js'),
  Share = require('../renderer/results/resultsshare.js'),
  { Scene, session, book, plain } = require('./resultsscene.ts'),
  { example } = require('./fixtures/rally/plugins.ts');
type Any = any; // the plugins as the app lists them, and the saved rules
const g = globalThis as Any,
  ID = 'example.club-rally-rules',
  A = 'a'.repeat(64),
  B = 'b'.repeat(64),
  here = (more: object = {}) => ({ id: ID, label: 'Club rally rules', description: '', state: 'running', version: '1.0.0', digest: A, api: 2, ...more }), // prettier-ignore
  saved = (plan: Any) => ({ api: 2, id: ID, name: 'Club rally rules', version: '1.0.0', digest: A, plan });

test('off until it is switched on; switching on asks the plugin once and keeps only the rules for that place', async () => {
  const plan = example('rules').plan();
  let asked = 0;
  g.api = { pluginRuleCatalog: async () => [here(), here({ id: 'old.race', api: 1 })], pluginRulePrepare: async () => (asked++, saved(plan)) }; // prettier-ignore
  assert.equal((await Plug.load()).length, 1, 'a rule plugin for lap races is not offered');
  assert.match(
    Plug.control('penalties.plugin', null),
    /<option value="" selected>Off<\/option><option value="example.club-rally-rules">Club rally rules 1.0.0/
  );
  const stage = await Plug.take('penalties.plugin', ID),
    points = await Plug.take('champ.plugin', ID);
  assert.equal(asked, 2);
  assert.deepEqual([stage.plan.stage.length, stage.plan.points.length, points.plan.stage.length, points.plan.points.length], [3, 0, 0, 1]); // prettier-ignore
  assert.deepEqual(Rules.get(Rules.clean({ 'penalties.plugin': stage }).rulebook, 'penalties.plugin'), stage);
  assert.equal(await Plug.take('penalties.plugin', ''), null);
  g.api.pluginRulePrepare = async () => saved({ stage: plan.stage, points: [] });
  await assert.rejects(Plug.take('champ.plugin', ID), /no rules for points/);
  g.api.pluginRulePrepare = async () => {
    throw Error("Error invoking remote method 'plugins:rulePrepare': Error: Rule preparation timed out.");
  };
  await assert.rejects(Plug.take('champ.plugin', ID), { message: 'Rule preparation timed out.' });
  delete g.api;
});
test('a plugin that is gone or newer: the kept rules go on, and it says so', () => {
  const now = saved(example('rules').plan());
  assert.equal(Plug.about(now, [here()]), '');
  assert.match(Plug.about(now, []), /not on this computer.*go on working/);
  assert.match(
    Plug.under('penalties.plugin', now, false, [here({ version: '1.1.0', digest: B })]),
    /still those of version 1\.0\.0.*Take the rules of 1\.1\.0/
  );
  assert.doesNotMatch(Plug.under('penalties.plugin', now, true, [here({ version: '1.1.0', digest: B })]), /<button/);
  assert.match(Plug.control('penalties.plugin', now, false, []), /selected>Club rally rules 1\.0\.0/);
});
test('the rulebook says it in plain words and as a difference, and the editor has the row', () => {
  const now = saved(example('rules').plan()),
    base = Rec.flat(Rules.DEFAULT),
    values = { ...base, 'penalties.plugin': now };
  assert.match(plain(UI.mainHtml({ values, base, baseName: 'Default', group: 'penalties', find: '', mode: 'words' }, 'x')), /The plugin Club rally rules can change a stage time: class handicap, even laps/); // prettier-ignore
  assert.deepEqual(Rules.diff(values, base).map((d: Any) => d.path), ['penalties.plugin']); // prettier-ignore
  assert.equal(Rules.valueText('penalties.plugin', now), 'Club rally rules 1.0.0');
  assert.equal(Rules.valueText('penalties.plugin', null), 'Off');
});
test('Results: the reason and the name at the run and in the exports; a missing plugin is said and changes nothing', () => {
  const now = saved(example('rules').plan({ handicap_pct: 10 })),
    s = session(Scene.night('provisional', { 'penalties.plugin': now, 'champ.plugin': now })),
    b = book(s),
    r = b.results.find((x: Any) => x.status === 'ok' && x.penalties.some((p: Any) => p.id?.endsWith(':handicap')));
  assert.match(b.noteOf(b.stageRows(r.stage).find((x: Any) => x.entryId === r.entryId)), /Class handicap \(Club rally rules\) -\d/);
  assert.match(JSON.stringify(Share.runRows(b)), /Class handicap \(Club rally rules\)/);
  const row = (more: object) => ({ ...b, ...more }).checkRows().find((x: Any) => x.id === 'plugins');
  assert.equal(row({}).level, 'ok');
  assert.match(row({}).text, /^Club rally rules 1\.0\.0: \d+ runs/);
  // (the championship of the sample night has a rulebook of its own: its points are the plugin's only when that says so)
  assert.ok(P.check(b).includes('Rules from a plugin'));
});
