// SlotForge Rally engine: stages (renderer/rally/stage.ts): roles per type, missing roles, distances and the settings in force.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const S = require('../renderer/rally/stage.js');
const FOREST = S.clean({ stage: 1, name: 'Forest Loop', type: 'lapLoop', laps: 3, lengthM: 13.4, surface: 'gravel' });
const QUARRY = S.clean({ stage: 2, name: 'Quarry Climb', type: 'pointToPoint', splits: 2, lengthM: 9.8 });
const TWIN = S.clean({ stage: 3, name: 'Twin Ridge', type: 'crossover', laps: 2, lengthM: 11.2, surface: 'mixed' });
const SNOW = S.clean({
  stage: 4,
  name: 'Snow Pass',
  type: 'lapLoop',
  laps: 4,
  lengthM: 8.9,
  surface: 'snow',
  overrides: { 'run.startType': 'flying' }
});

test('roles needed per type', () => {
  const need = (s: unknown) => S.roles(s).needed.map((r: { role: string; lane?: number }) => r.role + (r.lane || ''));
  assert.deepEqual(need(FOREST), ['lap']);
  assert.deepEqual(need(QUARRY), ['start', 'finish']);
  assert.deepEqual(need(TWIN), ['lap1', 'lap2']);
  assert.deepEqual(need(S.clean({ type: 'longLoop' })), ['lap']);
  assert.deepEqual(need(S.clean({ type: 'longLoop', startFinish: true })), ['start', 'finish']);
  const may = (s: unknown) => S.roles(s).optional.map((r: { role: string }) => r.role);
  assert.ok(may(FOREST).includes('split9') && may(FOREST).includes('marshal'));
  assert.deepEqual(may(TWIN), ['marshal']);
});

test('missingRoles blocks the start', () => {
  assert.deepEqual(S.missingRoles(QUARRY, [{ role: 'start' }]), [{ role: 'finish' }]);
  assert.deepEqual(S.missingRoles(TWIN, [{ role: 'lap', lane: 1 }]), [{ role: 'lap', lane: 2 }]);
  const no = S.canStart(TWIN, [{ role: 'lap', lane: 1 }]);
  assert.equal(no.ok, false);
  assert.equal(no.why, 'Stage 3 Twin Ridge has no sensor for its lap line of lane 2.');
  assert.equal(S.canStart(FOREST, ['lap']).ok, true);
  assert.equal(S.canStart(S.clean({ type: 'pointToPoint', keyboard: true }), []).ok, true, 'a keyboard-timed stage needs no sensors');
});

test('distance per type', () => {
  assert.equal(S.distanceM(FOREST), 40.2);
  assert.equal(S.distanceM(QUARRY), 9.8);
  assert.equal(S.distanceM(TWIN), 44.8);
  assert.equal(S.distanceM(SNOW), 35.6);
  assert.equal(S.scaleKm(SNOW), 1.1392);
  assert.equal(S.distanceM(S.clean({ type: 'longLoop', lengthM: 120 })), 120);
});

test('the settings in force on a stage', () => {
  const cfg = S.cfgFor(SNOW, null, { control: { scrutineering: true } });
  assert.equal(cfg.run.startType, 'flying');
  assert.equal(cfg.source['run.startType'], 'stage');
  assert.equal(cfg.control.scrutineering, true);
  assert.equal(cfg.stage.name, 'Snow Pass');
  assert.deepEqual([S.runCfg(cfg).kind, S.runCfg(cfg).laps, S.runCfg(cfg).maxUs], ['loop', 4, 120000000]);
});

test('a long loop has no shortest lap unless the stage sets one', () => {
  assert.equal(S.runCfg(S.cfgFor(S.clean({ type: 'longLoop' }))).minLapUs, 0);
  assert.equal(S.runCfg(S.cfgFor(S.clean({ type: 'longLoop', overrides: { timing: { minLapSec: 30 } } }))).minLapUs, 30000000);
  assert.equal(S.runCfg(S.cfgFor(FOREST)).minLapUs, 2000000);
});

test('clean gives a full stage from anything', () => {
  const s = S.clean({ type: 'moon', laps: -4, lengthM: 'x', splits: 40, lightsBy: 'sun' }, 7);
  assert.deepEqual([s.stage, s.type, s.laps, s.lengthM, s.splits, s.lightsBy, s.scale], [7, 'lapLoop', 1, 0, 9, 'software', 32]);
  assert.equal(S.clean(null).type, 'lapLoop');
});
