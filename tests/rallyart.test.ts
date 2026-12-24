// The badges of the classes and the pictures of the stages (rallyart.ts), and where they are shown: the badge of a class on every page, the picture of a
// stage in place of its drawing.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Art = require('../renderer/rallyart.js'),
  T = require('../renderer/hall/halltext.js'),
  Look = require('../renderer/library/librarylook.js'),
  Classes = require('../renderer/library/libraryclasses.js'),
  F = require('../renderer/rallyframe.js'),
  H = require('../renderer/rally/hall.js'),
  P = require('../renderer/hall/hallpeople.js'),
  Demo = require('../renderer/hall/halldemo.js'),
  schema = require('../main/schema.js');
type Any = any; // records of the database
const PNG = 'data:image/png;base64,AAAA',
  MAP = 'data:image/jpeg;base64,BBBB',
  T0 = Date.UTC(2026, 11, 22, 19, 0);

test('a class has a short text or a picture on its badge; without one the dot stays', () => {
  Art.feed([], {});
  const event: Any = { classes: [{ id: 'a', name: 'Classic', colour: '#c9a227', rules: [] }, { id: 'b', name: '<b>', rules: [] }] }; // prettier-ignore
  assert.equal(T.badge(event, 'a'), '<span class="rh-cls" style="--cc:#c9a227" title="Classic">Classic</span>');
  assert(
    Art.feed(
      [
        { id: 'a', badge: ' <i>x ' },
        { id: 'b', badge: 'Q', badgePicture: PNG },
        { id: 'c', badge: ' ' }
      ],
      {}
    )
  );
  assert.equal(
    Art.feed(
      [
        { id: 'a', badge: '<i>' },
        { id: 'b', badgePicture: PNG }
      ],
      {}
    ),
    false,
    'the same badges: nothing changed'
  );
  assert.match(T.badge(event, 'a'), /ra-on".*<i class="ra-m">&lt;i&gt;<\/i>Classic</);
  assert.match(T.badge(event, 'a', true), /rh-dot ra-on".*<\/i><\/span>$/, 'only the letters where there is no room for the name');
  assert.match(T.badge(event, 'b'), new RegExp(`<img class="ra-m" src="${PNG}" alt="">&lt;b&gt;`));
  // (a record says it itself, also one that is being edited; a class of a rally by its id)
  assert.match(Look.badge({ id: 'a', name: 'Classic', badge: 'Cl' }), />Cl<\/i>Classic/);
  assert.match(Look.badge({ id: 'a', name: 'Classic', badge: '' }), /class="rh-cls" /);
  assert.equal(Art.mark({ id: 'c' }), '');
  assert.equal(Art.mark({ badgePicture: 'https://x/y.png' }), '', 'only a picture that is in the database');
});

test('the picture of a stage takes the place of its drawing', () => {
  Art.feed([], { s1: MAP, s2: 'javascript:1' });
  assert.equal(Look.stagePicture({ id: 's1', type: 'crossover' }), `<img class="lib-stpic" src="${MAP}" alt="">`);
  assert.match(Look.stagePicture({ id: 's2', type: 'crossover' }), /^<svg class="lib-art"/);
  assert.match(Look.stagePicture({ id: 's1', type: 'crossover' }, '#fff', ''), /^<svg/, 'taken away in the editor');
});

test('the live screens get both with the frame, and a change comes through; the same pictures stay the same object', () => {
  Art.feed([], {});
  const event = Demo.event(T0),
    k = event.classes[0].id,
    s = event.stages[0].id,
    frames = F.create({ hall: H.create({ event, nowUs: 0, wall: T0 }), ...P.source(() => event) }),
    one = frames.frame(0);
  assert.equal(one.classes[0].badge, undefined);
  Art.feed([{ id: k, badge: '80' }], { [s]: MAP });
  const two = frames.frame(1);
  assert.deepEqual([two.classes[0].badge, two.stages[0].picture], [{ text: '80' }, MAP]);
  assert.equal(frames.frame(2), two, 'nothing changed: nothing is sent');
  assert.equal(F.apply(structuredClone(one), F.diff(one, two)).stages[0].picture, MAP);
  Art.feed([], {});
  const three = frames.frame(3);
  assert.deepEqual([three.classes[0].badge, three.stages[0].picture], [undefined, ''], 'taken away: the drawing is back');
  assert.equal(F.apply(structuredClone(two), F.diff(two, three)).stages[0].picture, '');
});

test('it reads the lists again only when something was written, and no picture again when no stage was', async () => {
  const g = globalThis as Any,
    was = performance.now;
  let ms = 1e6,
    epoch = 1,
    rev = 'r1',
    read = 0;
  performance.now = () => ms;
  const classes: Any[] = [{ id: 'a', badge: 'A' }],
    pics: Any = { s1: MAP };
  g.api = {
    writeEpoch: () => epoch,
    list: async () => classes,
    catalogue: async (_e: string, o: Any) => (o.cursor ? { items: [{ record: { id: 's1' }, hasPicture: true }], revision: rev, next: null } : { items: [{ record: { id: 's0' }, hasPicture: false }], revision: rev, next: 'more' }), // prettier-ignore
    cataloguePicture: async (_e: string, id: string, r: string) => {
      if (r !== rev) throw Error('The catalogue changed.');
      if (pics[id]) read++;
      return pics[id] || null;
    }
  };
  const rest = () => new Promise(r => setTimeout(r, 20));
  try {
    await Art.load();
    assert.deepEqual([Art.stage('s1'), Art.stage('s0'), Art.mark({ id: 'a' }), read], [MAP, '', '<i class="ra-m">A</i>', 1]);
    epoch = 2; // (a run was accepted)
    ms += 6000;
    classes[0].badge = 'B';
    Art.mark({ id: 'a' });
    await rest();
    assert.deepEqual([Art.mark({ id: 'a' }), Art.stage('s1'), read], ['<i class="ra-m">B</i>', MAP, 1]);
    epoch = 3;
    rev = 'r2';
    ms += 6000;
    pics.s1 = PNG;
    Art.stage('s1');
    await rest();
    assert.deepEqual([Art.stage('s1'), read], [PNG, 2]);
  } finally {
    performance.now = was;
    delete g.api;
  }
});

test('the class page and the form have the letters and the picture; other fields keep their place', () => {
  const keys = schema.raceclasses.fields.map((f: Any) => f.key);
  assert(keys.includes('badge') && keys.includes('badgePicture'));
  assert.deepEqual([Classes.letters('80s & 90s'), Classes.letters('Modern')], ['80', 'M']);
});
