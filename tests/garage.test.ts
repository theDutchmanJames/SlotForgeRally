'use strict';
// 2.4.0: the Garage lists of the Database (renderer/garage.js, database/manager.js, database/garageactions.js, SlotForgeRestyle.md "Garage") and the
// slotcars rail of schema.js: drawn cars, helmets and stages instead of letter tiles, figures from the rallies (renderer/library/librarybook.ts),
// filters and sorts, the list with ticks, retire and merge, a club list from CSV, the gearing worked out, the service log.
const test = require('node:test'),
  assert = require('node:assert/strict');
const G = require('../renderer/garage.js');
const { code, has } = require('./source.cjs');

test('times and names on a card', () => {
  assert.equal(G.lap(4590), '4.590');
  assert.equal(G.lap(64590), '1:04.590');
  assert.equal(G.short('Anna Andersson'), 'Anna A.');
});

test('a car is drawn in its livery with its number; a driver gets a helmet in their colour; a track is drawn with its lanes', () => {
  assert.deepEqual(G.carColors({ id: 'x' }, ['#1f6feb', '#f5c211']), ['#1f6feb', '#f5c211']);
  assert.equal(G.carColors({ id: 'x', livery: 'Gulf blue with orange' })[0], '#1f6feb');
  assert.equal(G.carColors({ id: 'x' }, ['#ffffff'])[1], '#22262c', 'a dark stripe on a white car');
  assert.equal(G.numberOf({ name: 'BRM Chevron B19 #18' }, 'BRM Chevron B19 #18'), '18');
  assert.equal(G.numberOf({ number: '7' }, 'Car #18'), '7');
  const svg = G.carSvg(['#1f6feb', '#f5c211'], '18', 'c1');
  assert.match(svg, /<svg[^>]+class="gx-carsvg"/);
  assert.match(svg, />18<\/text>/);
  assert.equal((G.trackSvg(4).match(/stroke-width="1.8"/g) || []).length, 4, 'a lane per lane');
  assert.equal((G.trackSvg(12).match(/stroke-width="1.8"/g) || []).length, 8, 'at most 8');
  assert.equal(G.helmetOf({ color: '#3b82f6' }), 2, 'the lane colour picks its helmet');
  assert.equal(G.helmetOf({ color: '#3a80f0' }), 2, 'the nearest lane colour');
  assert.ok(G.helmetOf({ id: 'any' }) >= 1 && G.helmetOf({ id: 'any' }) <= 8);
});

/** a card of the Garage lists (a car, a driver or a track) as the figures of ctx read it */
interface GarageItem {
  id: string;
  name?: string;
  due?: boolean;
  archived?: boolean;
  raceClass?: string;
  junior?: string;
  lanes?: number;
}
const CLASSES = [
  { id: 'cl', name: 'Classic', color: '#c9a227' },
  { id: 'mo', name: 'Modern', color: '#5b8def' }
];
const ctx = (o: Record<string, unknown> = {}) => ({
  title: (i: GarageItem) => i.name,
  stat: () => null,
  due: (i: GarageItem) => !!i.due,
  archived: (i: GarageItem) => !!i.archived,
  classes: CLASSES,
  classOf: (i: GarageItem) => CLASSES.find(c => c.id === i.raceClass),
  junior: (i: GarageItem) => i.junior === 'yes',
  drivers: () => [],
  stage: () => null,
  colors: () => undefined,
  ...o
});

test('a long list: the filters, the sort and the figures go over all of it, the pages come after that', () => {
  // (300 cars; the only Classic is number 220 by name, so on page 5 of the list, and it has the most runs)
  const cars: GarageItem[] = Array.from({ length: 300 }, (_, n) => ({ id: 'c' + n, name: 'Car ' + n, raceClass: n === 219 ? 'cl' : 'mo' })),
    c = ctx({ stat: (i: GarageItem) => ({ runs: i.id === 'c219' ? 9 : 1 }) }),
    shown = (filter: string, sort: string, index = 0) => G.pageOf('slotcars', G.sortItems('slotcars', sort, G.filterItems('slotcars', filter, cars, c), c), index),
    ids = (p: { rows: GarageItem[] }) => p.rows.map(i => i.id); // prettier-ignore
  const five = shown('all', 'name', 4);
  assert.deepEqual([five.index, five.of, five.from, five.rows.length], [4, 7, 193, 48]);
  assert.ok(ids(five).includes('c219') && !ids(shown('all', 'name')).includes('c219'));
  assert.equal(G.filters('slotcars', cars, c).find((f: { label: string }) => f.label === 'Classic').n, 1);
  assert.deepEqual(ids(shown('class:cl', 'name', 4)), ['c219'], 'the filter finds it; a page past the end is the last one');
  assert.equal(ids(shown('all', 'runs'))[0], 'c219', 'the sort brings it to the first page');
  const sum = G.summary('slotcars', cars, c);
  assert.match(sum, /<b>300<\/b>cars</);
  assert.match(sum, /<b>1<\/b>Classic</);
  assert.match(sum, /<b>308<\/b>stage runs</);
  assert.deepEqual(
    [shown('all', 'name', 6).rows.length, G.pageOf('drivers', cars, 2).rows.length, G.pageOf('teams', [], 3).of],
    [12, 100, 1]
  );
});

test('the filters with their counts, and the sorts', () => {
  const cars = [
    { id: 'a', name: 'A', raceClass: 'cl', rtr: 'yes' },
    { id: 'b', name: 'B', raceClass: 'mo', due: true },
    { id: 'c', name: 'C', raceClass: 'cl', availability: 'Out for repair' },
    { id: 'd', name: 'D', archived: true }
  ];
  const f = G.filters('slotcars', cars, ctx());
  assert.deepEqual(
    f.map((x: { label: string; n: number; colour?: string }) => [x.label, x.n, x.colour || '']),
    [
      ['All', 4, ''],
      ['Classic', 2, '#c9a227'],
      ['Modern', 1, '#5b8def'],
      ['Ready to run', 1, ''],
      ['No class', 1, ''],
      ['Service due', 1, ''],
      ['Not available', 1, ''],
      ['Archived', 1, '']
    ],
    'a chip for every class that has a car'
  );
  assert.deepEqual(
    G.filterItems('slotcars', 'class:cl', cars, ctx()).map((i: { id: string }) => i.id),
    ['a', 'c']
  );
  const drivers = [
    { id: '1', name: 'A', junior: 'yes' },
    { id: '2', name: 'B', retired: 'retired' },
    { id: '3', name: 'C' }
  ];
  assert.deepEqual(
    G.filters('drivers', drivers, ctx()).map((x: { id: string; n: number }) => [x.id, x.n]),
    [
      ['racing', 2],
      ['junior', 1],
      ['retired', 1],
      ['all', 3]
    ]
  );
  const looks: Record<string, object> = {
    x: { cfg: { type: 'lapLoop' }, tonight: { stage: 2, name: 'Club Night' }, missing: '' },
    y: { cfg: { type: 'pointToPoint' }, tonight: { stage: 1, name: 'Club Night' }, missing: 'Finish not mapped' },
    z: { cfg: { type: 'lapLoop' }, tonight: null, missing: '' }
  };
  const stages = [
      { id: 'x', length: 12 },
      { id: 'y', length: 9.8 },
      { id: 'z', length: 30 }
    ],
    c3 = ctx({ stage: (i: GarageItem) => looks[i.id] });
  assert.deepEqual(
    G.filters('tracks', stages, c3).map((x: { label: string; n: number }) => [x.label, x.n]),
    [
      ['All', 3],
      ['Tonight', 2],
      ['Lap loop', 2],
      ['Point-to-point', 1],
      ['Not mapped', 1]
    ]
  );
  const order = (e: string, key: string, items: object[], c: object) => G.sortItems(e, key, items, c).map((i: { id: string }) => i.id);
  assert.deepEqual(order('tracks', 'tonight', stages, c3), ['y', 'x', 'z'], 'the stages of tonight first, in their order');
  assert.deepEqual(order('tracks', 'length', stages, c3), ['z', 'x', 'y']);
  const st: Record<string, object> = {
    a: { stageWins: 1, gapUs: 500000 },
    b: { stageWins: 3, gapUs: 198750 },
    c: { stageWins: 0, gapUs: null }
  };
  const c2 = ctx({ stat: (i: GarageItem) => st[i.id] });
  assert.deepEqual(order('slotcars', 'gap', cars.slice(0, 3), c2), ['b', 'a', 'c'], 'without a gap: at the end');
  assert.deepEqual(order('drivers', 'wins', [{ id: 'a' }, { id: 'c' }, { id: 'b' }], c2), ['b', 'a', 'c']);
  assert.equal(G.sortItems('drivers', 'name', drivers, c2), drivers, 'name keeps the order of the database');
});

test('a card: the drawing, badges, the line over the name, three figures, Edit and More (no red on the card)', () => {
  const car = { id: 'c1', name: 'BRM Chevron B19 #18', maker: 'Thunderslot', scale: '1:32', raceClass: 'cl', rtr: 'yes', due: true };
  const html = G.cardHtml(
    'slotcars',
    car,
    ctx({ stat: () => ({ runs: 1204, stageWins: 3, maxTimes: 0 }), drivers: () => ['Anna <b>', 'Bjorn'] })
  );
  assert.match(html, /^<article class="gx-card" data-view="c1"/);
  assert.match(html, /gx-carsvg/);
  assert.match(html, /<span class="gx-badge cls" style="--cc:#c9a227">Classic<\/span>/);
  assert.match(html, />RTR<\/span>/);
  assert.match(html, /gx-badge end due/);
  assert.match(html, /<span class="gx-eye">Anna &lt;b&gt; · Bjorn<\/span><h3>BRM Chevron B19 #18<\/h3>/, 'who drove it, escaped');
  assert.match(html, /<small>Runs<\/small><b class="">1,204<\/b>/);
  assert.match(html, /<small>Stage wins<\/small><b class="fl">3<\/b>/);
  assert.match(html, /<small>Max times<\/small><b class="">0<\/b>/, 'a zero is a figure once it ran');
  assert.match(html, /data-edit="c1"/);
  assert.match(html, /data-more="c1" aria-haspopup="menu"/);
  assert.doesNotMatch(html, /danger|Archive…|data-del/);
  assert.match(
    G.cardHtml('slotcars', car, ctx()),
    /Thunderslot · 1:32.*<small>Runs<\/small><b class="none">—/s,
    'before its first run: what it is'
  );
  const d = G.cardHtml(
    'drivers',
    { id: 'd1', name: 'Anna', callsign: 'ANN', flag: 'se', retired: 'retired', junior: 'yes', dateOfBirth: '2012-05-01' },
    ctx({ stat: () => ({ runs: 23, stageWins: 7, classWins: 2, events: 5 }) })
  );
  assert.match(d, /avatars\/Lane\d\.png/);
  assert.match(d, /<b class="">ANN<\/b><span class="gx-flag"><span class="fi fi-se"><\/span>SE<\/span>/);
  assert.match(d, /Junior<\/span>.*off">Retired/s);
  assert.match(d, /Junior · born 2012/);
  assert.match(d, /Stage wins<\/small><b class="fl">7<.*Class wins<\/small><b class="">2<.*Rallies<\/small><b class="">5</s);
  const stage = {
    cfg: { type: 'lapLoop' },
    line: 'Lap loop · 3 laps',
    surface: 'Gravel',
    colour: '#2f9ec4',
    record: '41.52',
    length: '3 × 12.4 m',
    missing: 'Lap line not mapped',
    why: 'Choose what times the lap line',
    tonight: { stage: 1, name: 'Club Night' }
  };
  const t = G.cardHtml('tracks', { id: 't', name: 'Forest Loop' }, ctx({ stage: () => stage, stat: () => ({ runs: 25 }) }));
  assert.match(t, /gx-badge due plain" title="Choose what times the lap line"/);
  assert.match(t, /gx-num end" style="--sc:#2f9ec4" title="Stage 1 of Club Night">1</);
  assert.match(t, /Record<\/small><b class="gold">41\.52<.*Runs<\/small><b class="">25<.*3 × 12\.4 m/s);
  assert.match(t, /data-test="t"/, 'the way to the sensor test');
  const row = G.rowHtml('slotcars', car, ctx(), { picked: true, cells: ['GT'] });
  assert.match(row, /class="gx-tr sel"/);
  assert.match(row, /data-pick="c1" aria-label="Choose BRM Chevron B19 #18" checked/);
  assert.match(row, /<span class="x">GT<\/span>/);
  assert.match(G.bulkHtml('slotcars', 2), /2 chosen.*data-bulk="class".*data-bulk="service".*data-bulk="delete"/);
  assert.match(G.bulkHtml('drivers', 1), /data-bulk="retire".*data-bulk="unretire"/);
  assert.equal(G.bulkHtml('drivers', 0), '');
  assert.match(G.emptyHtml('teams'), /No teams yet.*Add a team/s);
  assert.match(G.emptyHtml('drivers'), /data-gx-import/);
  assert.match(G.emptyHtml('drivers', { searching: 'zz', plural: 'drivers' }), /No drivers match “zz”/);
  const strip = G.stripHtml({
    e: 'slotcars',
    label: 'slot car',
    plural: 'slotcars',
    filters: G.filters('slotcars', [car], ctx()),
    filter: 'all',
    sort: 'runs',
    mode: 'grid'
  });
  assert.match(strip, /id="add">.*Add car/s);
  assert.match(strip, /data-catalogue-search/);
  assert.match(strip, /<option value="runs" selected>Most runs<\/option>/);
  assert.match(strip, /id="vgrid" aria-pressed="true"/);
  assert.match(strip, /data-gx-page-more/);
});

test('the gearing worked out: ratio, one motor turn, top speed in theory', () => {
  const g = G.gearing({ pinion: 12, gear: 36, rearDiameter: 20.5, ratedRpm: 21000 }, '1:32');
  assert.equal(g.ratioText, '3.00 : 1');
  assert.equal(g.perText, '21.5 mm');
  assert.equal(g.kmhText, '27 km/h');
  assert.equal(g.scaleText, '866 km/h at scale');
  assert.equal(G.gearing({ gearing: '11:33' }).ratioText, '3.00 : 1', 'a typed gearing');
  assert.equal(G.gearing({}), null);
  assert.equal(G.gearing({ pinion: 12, gear: 36 }).perText, '', 'no tyre size: no distance');
});

test('a club list from a CSV file: columns by name, the same name skipped, callsigns and countries', () => {
  const csv = '﻿Name;Nickname;Callsign;Country\n"Anna Andersson";Flash;ann;SE\nBjorn;;bjo1;Norway\nAnna Andersson;;;\n;;;\nBob;;;\n';
  const r = G.roster(csv, [{ name: 'bob' }], [['NO', 'Norway']]);
  assert.deepEqual(r.drivers, [
    { name: 'Anna Andersson', nickname: 'Flash', callsign: 'ANN', flag: 'SE' },
    { name: 'Bjorn', callsign: 'BJO', flag: 'NO' }
  ]);
  assert.deepEqual(
    r.skipped.map((s: { why: string }) => s.why),
    ['twice in the file', 'already in the database']
  );
  const plain = G.roster('Chris Hale,Hammer\nDana Ruiz\n');
  assert.deepEqual(
    plain.drivers.map((d: { name: string }) => d.name),
    ['Chris Hale', 'Dana Ruiz'],
    'no header: name, nickname, callsign, country'
  );
  assert.deepEqual(G.roster('First name,Last name\nErik,Lund\n').drivers, [{ name: 'Erik Lund' }]);
  assert.deepEqual(G.parseCsv('a,"b ""c""",d\r\n1,2,3'), [
    ['a', 'b "c"', 'd'],
    ['1', '2', '3']
  ]);
  assert.deepEqual(
    G.lookAlikes({ id: '1', name: 'Anna A.' }, [
      { id: '1', name: 'Anna A.' },
      { id: '2', name: 'Anna' },
      { id: '3', name: 'Bob' }
    ]).map((d: { id: string }) => d.id),
    ['2']
  );
  const log = G.logAdd([{ date: '2026-10-02', note: 'old' }], { date: '2026-11-19', note: 'New braids', laps: 164 });
  assert.deepEqual(
    log.map((x: { note: string }) => x.note),
    ['New braids', 'old']
  );
});

test('the page: Garage lists in the manager, the menus, retire and merge; retired drivers not offered on Home', () => {
  const m = code('renderer/database/manager.js'),
    a = code('renderer/database/garageactions.js'),
    html = code('renderer/index.html');
  assert(has(m, "const garage = typeof Garage !== 'undefined' && VIEW_ENTITIES.includes(e);"));
  assert(m.includes('LibraryBook.load()') && !m.includes("api.list('sessions')"), 'the figures come from the rallies');
  assert(has(m, 'garageMenu(b, garageCardMenu(e, it), act => gxAct(act, it))'));
  assert(has(m, "if (act === 'merge') return gxTry(async () => garageMerge(it, await referenceList('drivers')), 'merge the drivers');"));
  assert(has(a, 'const r = await api.mergeDrivers(from.id, v);'));
  assert(has(a, "await api.update('drivers', i.id, { retired: retired ? 'retired' : '' });"));
  assert(
    has(a, 'state.settings = await api.setSettings({ garage: { ...g, cars } });'),
    'livery colours and the service log are kept by Timing'
  );
  assert(html.indexOf('garage.js') < html.indexOf('database/manager.js') && html.includes('database/garageactions.js'));
  assert(has(code('renderer/landing.js'), "allDrivers.filter(d => d.driverType !== 'virtual' && !d.retired)"));
  const S = require('../schema.js');
  assert.deepEqual(
    S.slotcars.rail.map((r: { id: string }) => r.id),
    ['basics', 'rally', 'technical', 'pictures', 'stats']
  );
  assert(['color', 'retired'].every(k => S.drivers.fields.some((f: SF.SchemaFieldDef) => f.key === k)));
  assert(['number', 'availability', 'colour'].every(k => S.slotcars.fields.some((f: SF.SchemaFieldDef) => f.key === k)));
  assert(has(code('renderer/database.js'), 'track.picture'), 'a track photo shows on its card in the race setup');
});
