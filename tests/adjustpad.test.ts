// The steps of a correction (renderer/adjustpad.ts): the seconds of a penalty and the championship points, as App Settings > Rally Director keeps them.
const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path');
const A = require('../renderer/adjustpad.js');
const same = (list: number[], want: number[], what?: string) => assert.deepEqual([...list], want, what);

test('two kinds of steps, each with a setting of its own and standard values', () => {
  assert.deepEqual(
    A.GROUPS.map((g: { id: string; key: string }) => [g.id, g.key]),
    [
      ['time', 'padSeconds'],
      ['champ', 'padChamp']
    ]
  );
  same(A.valuesOf({}, 'time'), [5, 10, 30]);
  same(A.valuesOf(null, 'champ'), [1, 2, 5]);
  same(A.valuesOf({}, 'laps'), [], 'the kinds of the lap race are gone');
  assert.equal(A.byId('points'), null);
});

test('a list is sorted, without doubles and without what is not a positive number', () => {
  same(A.clean('time', [30, 5, 10, 10, 'x', -2, 0, null, NaN, Infinity]), [5, 10, 30]);
  same(A.clean('time', '5, 10;30  15'), [5, 10, 15, 30], 'as text: commas, spaces or semicolons');
  same(A.clean('time', '0.5 1.2345'), [0.5, 1.235], 'seconds keep three decimals');
  same(A.clean('champ', '0.5 1.234'), [0.5, 1.23], 'points keep two');
  same(A.clean('time', '1 2 3 4 5 6 7 8'), [1, 2, 3, 4, 5, 6], 'at most six, the smallest');
  assert.equal(A.MAXV, 6);
  same(A.clean('time', '5 999999999'), [5], 'far too big');
  for (const bad of ['', 'abc', null, {}, 7]) same(A.clean('time', bad), [5, 10, 30], 'nothing usable gives the standard list');
  same(A.valuesOf({ padSeconds: [3, 1] }, 'time'), [1, 3], 'read from the setting');
});

test('an amount, and the text of a list', () => {
  const time = A.byId('time');
  assert.equal(A.amount(time, '2.5'), 2.5);
  for (const bad of ['', -1, 0, 'abc', true, [5], Infinity]) assert.equal(A.amount(time, bad), null, String(bad));
  assert.equal(A.listText([1, 2.5, 5]), '1, 2.5, 5');
  same(A.parse('1, 2.5 5'), [1, 2.5, 5]);
  same(A.parse(null), []);
});

test('App Settings has a Rally Director page with both', () => {
  const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', 'renderer', f), 'utf8'),
    page = read('padui.js'),
    app = read('app.js');
  assert.match(require('./source.cjs').flat(app), /\['hardware','TimingHardware'(,'\w+')?\],\['director','RallyDirector'(,'\w+')?\]/);
  assert(app.includes('renderPadSettings('));
  assert(page.includes('data-padlist="time"') && page.includes('data-padlist="champ"'));
  assert(read('index.html').includes('adjustpad.js') && read('index.html').includes('padui.js'));
});
