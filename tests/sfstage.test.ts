'use strict';
// The stage file (renderer/practice/sfstage.ts): what goes out comes back the same, and a file that is damaged, foreign, newer or made to do harm is
// refused with a sentence, or loses what it should not have.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Sf = require('../renderer/practice/sfstage.js');
type Any = any; // files as they come from somebody else

const PNG = 'data:image/png;base64,' + Buffer.from('\x89PNG\r\n\x1a\n' + '\0'.repeat(40), 'latin1').toString('base64');
const RECORD = { id: 'quarry', name: 'Quarry Climb', type: 'pointToPoint', length: '9,8', surface: 'Tarmac', scale: '1:32', colour: '#76a747', splits: 2, splitNames: ['Hairpin', 'Barn'], lights: 'yes', powerRelay: '', overrides: { 'run.maxTimeSec': 90, 'results.protestMin': 5 }, custom: { x: 1 }, notes: 'at home' }; // prettier-ignore
const RUNS = [{ us: 25810000, driver: 'Lotte Visser', car: 'Lancia 037', setup: 'Tarmac soft', wall: 1797800000000, points: [{ key: 'L1S1', cumUs: 8270000 }, { key: 'L1S2', cumUs: 17610000 }, { key: 'F', cumUs: 25810000 }] }]; // prettier-ignore
const BEST = [{ us: 25610000, className: '80s & 90s', driver: 'Lotte Visser', car: 'Lancia 037', wall: 1795500000000 }];
const file = (more: Any = {}) => Sf.make({ record: RECORD, picture: PNG, records: BEST, runs: RUNS, app: '0.1.0', now: 1797800000000, ...more }); // prettier-ignore
const changed = (f: (x: Any) => void) => {
  const x = JSON.parse(file());
  f(x);
  return JSON.stringify(x);
};

test('a stage goes out and comes back the same, with its picture, records and runs', () => {
  const r = Sf.read(file());
  assert.deepEqual(r.stage, { name: 'Quarry Climb', type: 'pointToPoint', length: 9.8, splits: 2, surface: 'Tarmac', scale: '1:32', colour: '#76a747', lights: 'yes', splitNames: ['Hairpin', 'Barn'], overrides: { 'run.maxTimeSec': 90 } }); // prettier-ignore
  assert.deepEqual([r.name, r.picture, r.records, r.runs, r.app], ['Quarry Climb', PNG, BEST, RUNS, '0.1.0']);
  // made again from what was read: the same stage
  assert.deepEqual(Sf.read(Sf.make({ record: r.stage, app: '0.1.0', now: 1 })).stage, r.stage);
  assert.deepEqual(Sf.differs(RECORD, r.stage), []);
  assert.deepEqual(Sf.differs({ ...RECORD, length: 10, splits: 1 }, r.stage), ['9.8 m, not 10 m', '2 splits, not 1']);
});
test('what is not sent along is not in the file, and nothing private is', () => {
  const x = JSON.parse(file({ picture: undefined, records: undefined, runs: undefined }));
  assert.deepEqual(Object.keys(x).sort(), ['app', 'format', 'made', 'stage', 'version']);
  assert.ok(!/at home|custom|quarry"/.test(file()));
  assert.equal(Sf.fileName('Hill: 1/2?'), 'Hill- 1-2-.sfstage');
  assert.throws(() => file({ record: { ...RECORD, name: '' } }), /cannot be shared yet: the stage has no name/);
});
test('a damaged file is refused with a sentence, and never half read', () => {
  const says = (text: string, re: RegExp) => assert.throws(() => Sf.read(text), (e: Error) => re.test(e.message) || assert.fail(e.message)); // prettier-ignore
  says('', /empty/);
  says(file().slice(0, 400), /damaged/);
  says(
    changed(x => delete x.stage),
    /there is no stage in it/
  );
  says(
    changed(x => (x.stage.name = '  ')),
    /no name/
  );
  says(
    changed(x => (x.stage.type = 'tunnel')),
    /kind of stage/
  );
  says(
    changed(x => (x.stage.length = -3)),
    /length of the stage/
  );
  says(
    changed(x => (x.stage.laps = 1e9)),
    /laps is not possible/
  );
  says(
    changed(x => (x.stage.splits = 2.5)),
    /splits is not possible/
  );
  says(
    changed(x => (x.records[0].us = 'fast')),
    /one of its records/
  );
  says(
    changed(x => (x.records = { length: 3 })),
    /records cannot be read/
  );
  says(
    changed(x => (x.runs[0].points[1].cumUs = 1)),
    /one of its practice runs/
  );
  says(
    changed(x => (x.runs[0].points[2].cumUs = 25000000)),
    /one of its practice runs/
  );
  says(
    changed(x => (x.runs = Array(201).fill(x.runs[0]))),
    /practice runs cannot be read/
  );
  says(
    changed(x => (x.version = 'one')),
    /damaged/
  );
  says(
    changed(x => (x.version = 2)),
    /newer version/
  );
});
test('a foreign file is refused', () => {
  for (const x of ['{}', '[]', 'null', '7', 'name,length\r\nQuarry,9.8', '{"format":"slotforge-rally","fileVersion":1}', '<html></html>'])
    assert.throws(() => Sf.read(x), /not a stage file/, x);
  assert.throws(() => Sf.read(' '.repeat(Sf.MAX.file) + file()), /too large/);
});
test('nothing in a file is trusted: pictures that are none, unknown fields, rules of an event, control characters', () => {
  for (const p of [
    'https://example.com/a.png',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'data:text/html;base64,AAAA',
    PNG.replace('png', 'jpeg'),
    PNG + '" onerror="x',
    5
  ])
    assert.throws(() => Sf.read(changed(x => (x.picture = p))), /picture cannot be read/, String(p));
  const r = Sf.read(
    changed(x => {
      Object.assign(x.stage, { id: 'other', picture: 'file:///c:/x', surface: 'gra\nvel\u0000', colour: 'red;x', scale: '<b>', lights: 'maybe', overrides: { 'run.maxTimeSec': 1e9, 'run.startType': 'rocket', 'entries.perDriver': 9, run: { atMaxTime: 'dnf' }, __proto__: { polluted: 1 } } }); // prettier-ignore
      x.records[0].driver = 'A'.repeat(500);
      x.records[0].extra = { deep: 1 };
      x.evil = 1;
    })
  );
  assert.deepEqual([r.stage.id, r.stage.picture, r.stage.colour, r.stage.scale, r.stage.lights, r.evil], [undefined, undefined, undefined, undefined, undefined, undefined]); // prettier-ignore
  assert.equal(r.stage.surface, 'gra vel');
  assert.deepEqual(r.stage.overrides, { 'run.maxTimeSec': 7200, 'run.atMaxTime': 'dnf' });
  assert.deepEqual([r.records[0].driver.length, r.records[0].extra, ({} as Any).polluted], [80, undefined, undefined]);
});
test('what a stage keeps of a file is read as carefully again', () => {
  const s = Sf.shared({ from: 'Club\n', at: 5, records: [BEST[0], { us: -1 }, null], runs: [RUNS[0], { us: 1 }], more: 1 });
  assert.deepEqual(s, { from: 'Club', at: 5, records: BEST, runs: RUNS });
  for (const x of [null, 'x', [], {}, { records: [{}] }]) assert.equal(Sf.shared(x), null);
});
