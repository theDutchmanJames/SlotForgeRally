
// The Fuel System after WP1: physical use is fixed (tank, use per lap, refuelling), and a rule saved by an old version keeps
// its own fast and slow lap calculation. (The pace reference went with Push & Save.)
const schema = require('../schema.js');
const E = require('../renderer/engine.js');
const W = require('../renderer/systemwords.js');
let fails = 0;
const ok = (name: string, value: boolean) => { console.log((value ? 'ok   ' : 'FAIL ') + name); if (!value) fails++; };
const words = (d: { say: { t: string }[] }) => d.say.map((x) => x.t).join('');

const rule = { name: 'Club fuel', tank: 120, perLap: 2, rate: 10, empty: 'retire' };

ok('the Fuel System has two sections, and neither Fast and slow laps nor a pace reference', schema.fuelrules.groups.map((g: { id: string }) => g.id).join(',') === 'basics,empty' && !schema.fuelrules.fields.some((f: { key: string }) => ['targetLap', 'maxExtra', 'maxSaving', 'paceSource', 'paceTrack', 'paceManual'].includes(f.key)));

const F = E.fuelConfig({}, rule);
ok('ordinary fuel use does not vary with the lap time', F.target === 0 && E.fuelUse(F, 4000) === 2 && E.fuelUse(F, 16000) === 2);
ok('the pace reference of a saved rule means nothing any more', E.fuelUse(E.fuelConfig({}, { ...rule, paceSource: 'manual', paceManual: 7.25 }), 4000) === 2);

const old = E.fuelConfig({}, { tank: 20, perLap: 2, rate: 10, targetLap: 8, maxExtra: 25, maxSaving: 30, empty: 'retire' });
ok('an unmigrated legacy rule still keeps its old fast/slow calculation', old.legacyPace && old.target === 8000 && E.fuelUse(old, 4000) === 2.5);
const oldWords = W.describe('fuelrules', { name: 'Old club fuel', tank: 20, perLap: 2, rate: 10, targetLap: 8, maxExtra: 25, maxSaving: 30, legacyPace: true });
ok('a legacy rule is identified in plain words', words(oldWords).includes('fast and slow lap fuel behaviour'));

const d = W.describe('fuelrules', rule, {});
const rail = W.rail('fuelrules', rule, { defaults: { tank: 120, perLap: 2, rate: 10, empty: 'retire' } });
ok('In plain words gives the full-tank and empty-to-full estimates', words(d).includes('about 60 laps') && words(d).includes('about 12 seconds'));
ok('the rail has Basics and Empty tank', Object.keys(rail).join(',') === 'basics,empty');

if (fails) process.exitCode = 1;
