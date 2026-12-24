// SlotForge Rally: Timing's own widgets, texts, canvas widgets, colour rules, rows and charts in a rally (renderer/rallyadapt.ts), at 20:43 of DATA.md,
// and Stage Highlights. The lap race is not touched: without a rally in the state everything draws as before (the tests of Timing check that).
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/widgets.js'),
  P = require('../renderer/widgetpreview.js'),
  D = require('../renderer/widgetdesign.js'),
  Rows = require('../renderer/rows.js'),
  Charts = require('../renderer/chartwidgets.js'),
  C = require('../renderer/widgetcompose.js'),
  RW = require('../renderer/rallywidgets.js'),
  A = require('../renderer/rallyadapt.js'),
  T = require('../renderer/timing.js'),
  LC = require('../renderer/layoutcheck.js'),
  B = require('../renderer/stagebinding.js');
type Any = any; // widgets, states and what is drawn, as the test reads them
Object.assign(globalThis, { ChartWidgets: Charts }); // (a page has it there)
RW.register(W);
A.register(W);
const S = (moment = 'now', stage: number | null = 4, more = {}): Any => ({ ...RW.sampleState(moment, stage), eng: {}, layout: { widgets: [], laneColors: [] }, ...more }); // prettier-ignore
const draw = (type: string, opt = {}, s = S()): Any => T.content({ type, opt }, s);
const words = (type: string, opt = {}, s = S()): string => draw(type, opt, s).html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(); // prettier-ignore

test('the lists: what only means something in a lap race is out of the palette, and still there for an old layout', () => {
  for (const t of ['aiolane', 'racelaps', 'lights', 'rcbanner', 'fuel', 'tyre', 'dlaplap', 'start', 'yellow', 'heatlist', 'gapline']) assert.equal(W.def(t).palette, false, t); // prettier-ignore
  const shown = W.REGISTRY.filter((d: Any) => d.palette !== false);
  assert.ok(
    shown.every((d: Any) => A.FOLDERS.includes(d.group)),
    'every widget is in a folder that is shown'
  );
  assert.equal(W.def('laptime').label, 'Current Lap');
  assert.ok(!shown.some((d: Any) => /race|lane|heat/i.test(d.label)), 'no words of the lap race: ' + shown.filter((d: Any) => /race|lane|heat/i.test(d.label)).map((d: Any) => d.label)); // prettier-ignore
  assert.ok(RW.isStageWidget({ type: 'laptime' }) && !RW.isStageWidget({ type: 'leaderboard' }));
});

test('the widgets of the car on a stage', () => {
  assert.deepEqual(['name', 'carname', 'classname', 'laptime', 'bestlap', 'lap', 'lapstogo', 'totaltime', 'gap', 'position', 'champpoints', 'recordlap'].map(t => words(t)), ['Sanne de Vries', 'Peugeot 205 T16', '80s &amp; 90s', '10.21', '11.86', '3/4', '2', '2:02.64', '+2.85', '2', '43', words('recordlap')]); // prettier-ignore
  assert.equal(words('clock'), '34.17');
  assert.equal(words('clock', { what: 'left' }), '85.83');
  assert.equal(words('clock', { what: 'day' }), '20:42');
  assert.equal(words('clock', { what: 'slot' }), '12:04');
  // the elapsed time of the event: from the first call, it goes on while cars drive, and stands still when every run has a result
  const s = S(),
    wall = s.rally.at.wall + (s.nowUs - s.rally.at.us) / 1000,
    at = (event: Any, more = 0) => ({ ...s, nowUs: s.nowUs + more, rally: { ...s.rally, event: { ...s.rally.event, startWall: null, overWall: null, ...event } } }); // prettier-ignore
  const start = wall - 6176000;
  assert.equal(words('clock', { what: 'event' }, at({ startWall: start })), '1:42:56');
  assert.equal(words('clock', { what: 'event' }, at({ startWall: start }, 4000000)), '1:43:00');
  assert.equal(words('clock', { what: 'event' }, at({ startWall: start, overWall: start + 600000 }, 4000000)), '0:10:00');
  assert.equal(words('clock', { what: 'event' }, at({ state: 'checkin' })), '0:00:00');
  assert.match(words('raclock', { what: 'event' }, at({ startWall: start })), /1:42:56/);
  assert.equal(words('textrace', { text: 'Under way {elapsed}' }, at({ startWall: start })), 'Under way 1:42:56');
  assert.match(draw('clock', { style: 'digital' }).html, /rc-digit/);
  assert.equal(words('trackrecord'), '47.05 Sanne de Vries');
  assert.equal(words('trackrecord', { showName: false }), '47.05');
  assert.equal(draw('lanecolor').bg, '#9b7be0');
  assert.equal(draw('lanecolor', { of: 'class' }).bg, '#3fb0a8');
  assert.equal(words('gap', { to: 'front' }), '+0.93');
  assert.equal(words('position', { of: 'overall' }), '4');
});

test('Time Penalties: on this run, in the rally total, or both; a penalty that was taken off is in neither', () => {
  const s = S('finish', 2),
    id = s.rally.stages[1].run.entryId,
    r = s.rally.stages[1].run.result,
    pen = (us: number, removed = false) => ({ label: 'Jump start', us, removed });
  assert.equal(words('penalty', {}, s), '–');
  assert.equal(words('penalty', { what: 'total' }, s), '0.00');
  const run = { ...s.rally.stages[1].run, result: { ...r, penalties: [pen(5e6), pen(3e6, true)] } },
    cells = s.rally.cells[id].map((c: Any, i: number) => ({ ...c, penaltyUs: i === 1 ? 5e6 : i === 0 ? 10e6 : 0 }));
  const p = { ...s, rally: { ...s.rally, stages: s.rally.stages.map((x: Any, i: number) => (i === 1 ? { ...x, run } : x)), cells: { ...s.rally.cells, [id]: cells } } }; // prettier-ignore
  assert.equal(words('penalty', {}, p), '5.00', 'as it always was');
  assert.equal(words('penalty', { what: 'total' }, p), '15.00');
  assert.equal(words('penalty', { what: 'both' }, p), '5.00 15.00 in total');
  assert.equal(T.content({ type: 'penalty', entryId: id, opt: { what: 'total' } }, p).html, '15.00', 'in a row');
});

test('the average stage speed follows App Settings, or the choice of the widget', () => {
  const f = S('finish', 2),
    say = (set: Any, opt = {}) => (((globalThis as Any).state = { settings: set }), words('speed', opt, S('finish', 2)));
  try {
    assert.equal(say({}), '43 km/h');
    assert.equal(say({ speedUnit: 'mph' }), '27 mph');
    assert.equal(say({ speedUnit: 'mph', speedKind: 'model' }), '0.8 mph');
    assert.equal(say({ speedKind: 'model' }), '1.3 km/h');
    assert.equal(say({ speedUnit: 'mph', speedKind: 'model' }, { unit: 'kmh', kind: 'scale' }), '43 km/h');
    assert.equal(say({ speedUnit: 'mph' }, { showUnit: false }), '27');
    assert.equal(C.format('speed', 27, {}, null, f.rally.timing), '27 mph', 'in a canvas widget');
    // (also in a text of the club, and a stage without a length has no speed)
    assert.equal(words('textlane', { text: '{speed} {speedunit}' }, S('finish', 2)), '27 mph');
    f.rally = { ...f.rally, stages: f.rally.stages.map((x: Any) => ({ ...x, lengthM: 0 })) };
    assert.equal(words('speed', {}, f), '–');
    assert.equal(words('speed'), '–', 'a car that still drives');
  } finally {
    delete (globalThis as Any).state;
  }
});

test('the stage of a widget: fixed, of the screen, none', () => {
  assert.equal(words('name', { stageFrom: 'fixed', stageNo: 3 }), 'Daan Vos');
  assert.equal(words('name', {}, S('now', 5)), 'Bram Mulder');
  assert.equal(words('name', {}, S('now', null)), '');
  assert.equal(words('laptime', {}, S('now', null)), '–');
});

test('Timing Colours: purple the best of the event, green the best of the class, yellow slower; gold for the first place', () => {
  assert.match(draw('sector1').color, /yellow/);
  assert.match(draw('sector1', {}, S('finish', 2)).color, /green/);
  assert.equal(draw('position', { of: 'overall' }, S('now', 4)).color, undefined);
  assert.equal(T.content({ type: 'position', entryId: 'e3' }, S()).color, '#f5c542');
  assert.match(draw('dsessionrecord').html, /\+0\.130/);
  assert.match(draw('dsessionrecord').html, /dlt-slow/);
});

test('the state of a stage as a flag, lights or words', () => {
  assert.equal(draw('flag', { flagStyle: 'text' }, S('maxTime', 3)).html, 'Max time');
  assert.equal(draw('flag', { flagStyle: 'text' }, S('maxTime', 3)).bg, '#d62828');
  assert.match(draw('flag').html, /<svg/);
});

test('texts, and names from the database that could add HTML', () => {
  assert.equal(words('textlane', { text: '{carno} {name}: {time}, P{position}' }), '12 Sanne de Vries: 34.17, P2');
  assert.equal(words('textrace', { text: '{runs} of {runsof}, {slotleft}' }), '74 of 110, 12:04');
  const s = S();
  s.rally = structuredClone(s.rally);
  s.rally.cars.e12.name = '<img src=x onerror=alert(1)>';
  s.rally.stages[3].name = '<b>x</b>';
  for (const t of [...Object.keys(A.KINDS), A.VALUE]) for (const o of [{}, { text: '{name} {stagename}' }, { value: 'name' }, { value: 'stagename' }]) assert.ok(!/<img src=x|<b>x/.test(draw(t, o, s).html), t); // prettier-ignore
  // the check of unknown words knows the list
  assert.deepEqual(LC.unknownWords({ type: 'textlane', opt: { text: '{carno} {deltaclass} {event}' } }), []);
  assert.equal(LC.unknownWords({ type: 'textlane', opt: { text: '{carnoo}' } })[0].suggest, 'carno');
});

test('a canvas widget: the values in their folders, written by the rulebook', () => {
  const list = C.catalog('lane');
  assert.equal(
    new Set(list.filter((x: Any) => A.spec(x.key)).map((x: Any) => x.key)).size,
    list.filter((x: Any) => A.spec(x.key)).length,
    'once each'
  );
  assert.deepEqual([list[0].key, list[0].group], ['stage', 'Stage']);
  assert.equal(list.find((x: Any) => x.key === 'maxed').type, 'boolean');
  const composition = { version: 1, root: { kind: 'column', children: [{ kind: 'value', key: 'time' }, { kind: 'value', key: 'total' }, { kind: 'text', text: 'P{position}' }, { kind: 'component', component: 'name' }] } }; // prettier-ignore
  const html = draw('textlane', { composition }).html;
  for (const w of ['34.17', '2:02.64', 'P2', 'Sanne de Vries']) assert.ok(html.includes(w), w);
});

test('colour rules on rally values, also on a Rally widget', () => {
  const rule = (field: string, op: string, value: string) => [{ field, op, value, target: 'text', color: '#ff0000' }];
  const hit = (type: string, r: Any, s = S()) => !!T.content({ type, opt: {}, designRules: r }, s).designRule;
  assert.ok(hit('laptime', rule('position', 'lte', '2')));
  assert.ok(!hit('laptime', rule('position', 'lt', '2')));
  assert.ok(hit('raclock', rule('timeleft', 'lt', '90')));
  assert.ok(hit('raclock', rule('maxed', 'eq', 'true'), S('maxTime', 3)));
  assert.ok(hit('textrace', rule('results', 'eq', 'provisional')));
  assert.equal(D.FIELDS[0][0], 'stage');
});

test('leaderboard rows: the entries, a class, an order, the states, cells of any value', () => {
  const design = { ...Rows.defaultDesign(), widgets: ['carno', 'name', 'stage4'].map((value, i) => ({ ...W.newWidget(A.VALUE, 0, i * 300, 0), w: 280, h: 50, opt: { value } })) }; // prettier-ignore
  const cells = (o = {}) => [...Rows.html(design, S(), 99, o).matchAll(/<div class="rrow rrow-(\w+)[\s\S]*?(?=<div class="rrow |$)/g)].map(m => [m[1], ...[...m[0].matchAll(/class="lw-val"[^>]*>([\s\S]*?)<\/span>/g)].map(x => x[1].replace(/<[^>]*>/g, ''))]); // prettier-ignore
  const all = cells();
  assert.equal(all.length, 22);
  assert.deepEqual(all[0], ['leader', '3', 'Pieter Jansen', '–']);
  assert.equal(all.find((r: Any) => r[1] === '12')![0], 'pit', 'on stage now');
  assert.equal(all.find((r: Any) => r[1] === '9')![0], 'out', 'a max time');
  assert.equal(cells({ orderBy: 'stage4' })[0][1], '7');
  assert.equal(cells({ classId: 'classic' })[0][2], 'Jeroen Bakker');
  assert.equal(cells({ from: 3, to: 5 }).length, 3);
  assert.equal((Rows.html(design, S(), 99, { classView: 'grouped' }).match(/mc-group-heading/g) || []).length, 3);
  assert.ok(
    Rows.defaultDesign().widgets.some((w: Any) => w.type === A.VALUE),
    'a new design is one for a rally'
  );
  // the eight states: a new design uses them all; one that was saved before keeps one colour for a max time and a DNF, and has none for the new ones
  const old = Object.fromEntries(Object.entries(design).filter(([k]) => !/(On|Bg|Text)$/.test(k))),
    look = (d: Any, no: string) => { const m = [...Rows.html(d, S(), 99, {}).matchAll(/<div class="(rrow [^"]*)"[\s\S]*?(?=<div class="rrow |$)/g)].find(x => x[0].includes(`>${no}<`))!; return [m[1], /rrow-bg[^>]*background:(#\w+)/.exec(m[0])?.[1] || '']; }; // prettier-ignore
  assert.deepEqual(look(old, '9'), ['rrow rrow-out rrow-max', '#4a4a4a']);
  assert.equal(look({ ...old, outBg: '#123456' }, '9')[1], '#123456', 'the colour of "out" of a saved design');
  assert.equal(look({ ...old, outBg: '#123456', maxBg: '#654321' }, '9')[1], '#654321');
  assert.equal(look(old, '7')[0], 'rrow rrow-plain', 'a class leader had no colour');
  assert.deepEqual(look(design, '7'), ['rrow rrow-class', '#2c7356']);
  assert.equal(look({ ...design, pitOn: false }, '12')[0], 'rrow rrow-plain', 'a state that is switched off');
  assert.deepEqual(Rows.STATES.map((x: Any) => x[0]), ['dnf', 'max', 'prov', 'pit', 'pen', 'leader', 'class', 'done']); // prettier-ignore
});

test('charts of the stages', () => {
  const designs = [['a', 'trend', 'lap'], ['b', 'position', 'lap'], ['c', 'trend', 'total']].map(([id, style, metric]) => ({ id, name: id, style, metric, history: 'all' })); // prettier-ignore
  for (const d of designs) {
    const html = T.content({ type: 'racechart', opt: { chartDesign: d.id }, chartSize: { width: 500, height: 300 } }, S('final', 4, { chartDesigns: designs })).html; // prettier-ignore
    assert.match(html, /<svg/, d.style);
    assert.match(html, /Pieter Jansen/);
    assert.ok(!/[Cc]ompleted lap/.test(html), 'no laps in the words');
  }
  assert.ok(Charts.METRICS.some((m: Any) => m[0] === 'gap'));
});

test('a Delta Trend shows the gap to the best time of each stage, not "no reference"; a time of its own stays', () => {
  const draw = (d: Any) => T.content({ type: 'racechart', opt: { chartDesign: 'x' }, chartSize: { width: 500, height: 300 } }, S('final', 4, { chartDesigns: [{ id: 'x', name: 'x', history: 'all', ...d }] })).html; // prettier-ignore
  const gap = draw({ style: 'trend', metric: 'gap', reference: 'none' });
  assert.match(gap, /<svg/);
  for (const reference of [undefined, 'track', 'record', 'personal']) assert.equal(draw({ style: 'delta', metric: 'lap', reference }), gap);
  assert.match(draw({ style: 'delta', metric: 'lap', reference: 'manual', manual: 30 }), /<svg/);
});

// a chart of the sample night; the words are what stands in it
const chart = (d: Any, s: Any = S('now')) =>
  T.content({ type: 'racechart', opt: { chartDesign: 'x' }, chartSize: { width: 700, height: 620 } }, { ...s, chartDesigns: [{ id: 'x', name: 'x', history: 'all', ...d }] }).html; // prettier-ignore

test('Position History in the middle of the night: the places after every slot, dashed, and one sentence that says why', () => {
  const html = chart({ style: 'position' });
  assert.equal((html.match(/<circle/g) || []).length, 8 * 3, 'eight cars, three slots');
  assert.equal((html.match(/stroke-dasharray="6 4"/g) || []).length, 8 * 2);
  assert.match(html, /Slot 1<.*Slot 2<.*Slot 3</s);
  assert.match(html, /Dashed places are provisional: the groups had run different stages\./);
  assert.match(html, /Pieter Jansen · after slot 3: 1</);
  assert.match(html, /Bram Mulder · after slot 1: B\d</, 'a place in the block of its own group');
  // the end: the last slot is not provisional any more
  const last = chart({ style: 'position' }, S('final'));
  assert.equal((last.match(/<circle/g) || []).length, 8 * 5);
});

test('Position History after each stage: solid lines; while no stage is complete it says when it starts', () => {
  const d = { style: 'position', places: 'stage' };
  assert.match(chart(d), /^<div class="race-chart-empty">This chart starts when every car has finished stage 1<\/div>$/);
  const html = chart(d, S('final'));
  assert.ok(!html.includes('stroke-dasharray') && !html.includes('provisional'));
  assert.match(html, /Stage 5</);
  assert.match(html, /Place in the standings after each stage/);
  assert.equal(Charts.clean({ style: 'position' }).places, 'slot', 'each slot is the standard');
});

test('before anyone is ranked a chart says when it starts', () => {
  const s = S('now');
  s.rally = structuredClone(s.rally);
  for (const r of s.rally.standings.overall) Object.assign(r, { pos: null, label: '' });
  Object.assign(s.rally.standings.places, { slot: [], stage: [] });
  assert.match(chart({ style: 'position' }, s), />This chart starts when every group has finished its first slot</);
  s.rally = { ...s.rally, standings: { ...s.rally.standings, places: { by: 'all', slot: [] } } };
  assert.match(chart({ style: 'position' }, s), />This chart starts when every car has finished a stage</);
  assert.match(chart({ style: 'trend' }, s), />This chart starts when the first cars have a time</);
});

test('Stage Heatmap: every time against the best time of its own stage', () => {
  const html = chart({ style: 'heat', heatReference: 'track' }, S('final'));
  assert.match(html, /Stage 1: 41\.860 s · reference 41\.860 s/);
  assert.match(html, /Stage 2: 25\.830 s · reference 25\.830 s/);
  assert.ok(!/no reference|Lap \d/.test(html));
});

test('a rally chart has no words of a lap race, with or without "How many"', () => {
  // the letters, and the words under the pointer and for a screen reader
  const words = (html: string) =>
    [...html.matchAll(/ (?:title|aria-label)="([^"]*)"/g)].map(m => m[1]).join(' ') + ' ' + html.replace(/<[^>]*>/g, ' ');
  for (const moment of ['now', 'final'])
    for (const more of [{}, { count: '20' }, { reference: 'none' }, { reference: 'personal' }])
      for (const [style] of Charts.STYLES.filter((x: Any) => x[0] !== 'track')) {
        const html = chart({ style, metric: style === 'bars' ? 'best' : 'lap', reference: 'track', excluded: true, ...more }, S(moment));
        if (!('reference' in more)) assert.match(html, /<svg/, style);
        assert.ok(!/\blaps?\b|\blanes?\b|\btrack\b|\bL\d+\b/i.test(words(html)), style + ': ' + words(html).slice(0, 300));
      }
  const old = chart({ style: 'trend' });
  assert.match(old, />STAGE TIME \(s\)</);
  assert.match(old, /<\/i>3 Pieter Jansen</, 'the number of the car, not a lane');
  assert.match(chart({ style: 'trend', metric: 'gap' }), />GAP TO THE STAGE BEST \(s\)</);
});

// ---- which cars ----
const nos = (html: string) => [...html.matchAll(/class="chart-end">(\d+)</g)].map(m => +m[1]);
const Extras = require('../renderer/chartextras.js');

test('a design without "Which cars" and "How many" is drawn as before: eight cars, the colours of the places, no numbers', () => {
  const s = S('now'),
    top = s.rally.standings.overall.slice(0, 8).map((r: Any) => s.rally.cars[r.entryId].name);
  for (const [style] of Charts.STYLES.filter((x: Any) => x[0] !== 'track')) {
    const html = chart({ style });
    for (const n of top) assert.ok(html.includes(n), style + ': ' + n);
    assert.ok(!/chart-end|chart-say|chart-large/.test(html), style);
    // (saved again by an editor that knows the setting: still the same)
    assert.equal(chart({ ...Charts.clean({ style }), history: 'all', name: 'x' }), html, style);
  }
  assert.equal(Charts.clean({}).count, null);
  const legend = [...chart({ style: 'trend' }).matchAll(/<i style="background:(#\w+)">/g)].map(m => m[1]);
  assert.deepEqual(legend, ['#35a8cf', '#80b354', '#e7bb31', '#ae8ce6', '#e47766', '#5fcac3', '#e885b9', '#a9b8cb']);
});

test('How many: the first cars of the standings, 3 to 20', () => {
  const s = S('now'),
    order = s.rally.standings.overall.filter((r: Any) => r.pos !== null).map((r: Any) => s.rally.cars[r.entryId].no);
  for (const count of [3, 8, 20]) for (const style of ['trend', 'delta', 'position']) assert.deepEqual(nos(chart({ style, count })), order.slice(0, count), style); // prettier-ignore
  assert.deepEqual([1, 99, 'x'].map(count => Charts.clean({ count }).count), [3, 20, 8]); // prettier-ignore
});

test('Which cars: one class, one group, the cars on a stage now, or picked by hand', () => {
  const s = S('now'),
    f = s.rally;
  const of = (d: Any) => nos(chart({ style: 'position', count: 20, ...d })),
    car = (no: number) => Object.values(f.cars as Record<string, Any>).find(c => c.no === no)!;
  const classic = of({ drivers: 'class', classId: 'classic' });
  assert.ok(classic.length > 2 && classic.every(no => car(no).classId === 'classic'));
  assert.deepEqual(of({ drivers: 'class', classId: 'Classic' }), classic, 'also by its name');
  assert.ok(of({ drivers: 'group', group: 'B' }).every(no => car(no).group === 'B'));
  const on = f.stages.flatMap((x: Any) => (x.run ? f.cars[x.run.entryId].no : [])).sort();
  assert.deepEqual(of({ drivers: 'stage' }).sort(), on);
  assert.deepEqual(of({ drivers: 'hand', numbers: '12, 3; 3 99' }), [3, 12], 'in the order of the standings');
  assert.match(chart({ style: 'position', count: 8, drivers: 'hand', numbers: '3 99' }), /Not in this rally: car 99\./);
});

test('no car to draw: one sentence says why', () => {
  const say = (d: Any, s = S('now')) => /race-chart-empty">([^<]*)</.exec(chart({ style: 'trend', count: 8, ...d }, s))?.[1];
  assert.equal(say({ drivers: 'class' }), 'Choose a class for this chart');
  assert.equal(say({ drivers: 'class', classId: 'gone' }), 'This rally does not have the chosen class');
  assert.equal(say({ drivers: 'group', group: 'K' }), 'This rally does not have group K');
  assert.equal(say({ drivers: 'hand' }), 'Type the numbers of the cars for this chart');
  assert.equal(say({ drivers: 'hand', numbers: '99' }), 'Not in this rally: car 99.');
  assert.equal(say({ drivers: 'stage' }, S('final')), 'No car is on a stage now');
  // a preview has only the sample rally: it draws one of its classes and says so
  assert.match(chart({ style: 'trend', count: 8, drivers: 'class', classId: 'own-class' }, S('now', 4, { preview: true })), /<svg.*The sample rally does not have this class: it shows Classic\./s); // prettier-ignore
});

test('the places within the class are those of the class standings, after every slot', () => {
  for (const moment of ['now', 'final']) {
    const s = S(moment),
      f = s.rally;
    for (const c of f.classes) {
      const d = { ...Charts.clean({ style: 'position', count: 20, drivers: 'class', classId: c.id, placeIn: 'class' }), history: 'all' },
        x = A.chartOf(d, s),
        t = Charts.model(x.design, x.state).through,
        last = t.points.at(-1);
      const rows = f.standings.classes[c.id].filter((r: Any) => r.pos !== null),
        label = (id: string) => {
          const b = last.blocks.filter((b: Any) => b[1] < last.at[id]).at(-1);
          return b[0] + (last.at[id] - b[1]);
        };
      assert.deepEqual(rows.map((r: Any) => label(r.entryId)), rows.map((r: Any) => r.label), moment + ' ' + c.id); // prettier-ignore
      assert.equal(t.last, Math.max(...t.points.flatMap((p: Any) => Object.values(p.at))));
    }
  }
});

test('a car keeps its colour in every selection, and when it gains or loses a place', () => {
  const colours = (d: Any, s = S('now')) =>
    Object.fromEntries(
      [...chart({ style: 'trend', count: 20, ...d }, s).matchAll(/background:(#\w+)"><\/i>(\d+) /g)].map(m => [m[2], m[1]])
    );
  const all = colours({}),
    same = (some: Any) => { assert.ok(Object.keys(some).length > 1); for (const [no, c] of Object.entries(some)) if (all[no]) assert.equal(c, all[no], 'car ' + no); }; // prettier-ignore
  assert.equal(new Set(Object.values(all)).size, 20, 'twenty cars, twenty colours');
  for (const d of [{ count: 3 }, { drivers: 'class', classId: 'modern' }, { drivers: 'group', group: 'C' }, { drivers: 'stage' }, { drivers: 'hand', numbers: '7 19' }, { drivers: 'selected', lanes: [1, 4] }]) same(colours(d)); // prettier-ignore
  same(colours({}, S('final')));
  assert.equal(new Set(Charts.MANY).size, Charts.MANY.length);
});

test('no name or number stands over another: 20 cars at the sizes of 900 and 1600 px and of a 4K screen', () => {
  for (const moment of ['now', 'final'])
    for (const [width, height] of [
      [420, 260],
      [860, 480],
      [1560, 860],
      [3800, 2100]
    ])
      // prettier-ignore
      for (const [style] of Charts.STYLES.filter((x: Any) => x[0] !== 'track')) {
        const s = S(moment),
          html = T.content({ type: 'racechart', opt: { chartDesign: 'x' }, chartSize: { width, height } }, { ...s, chartDesigns: [{ id: 'x', style, name: 'x', count: 20, history: 'all' }] }).html, // prettier-ignore
          at = `${style} ${moment} ${width}`;
        if (html.includes('race-chart-empty')) assert.fail(at + ': ' + html);
        const ys = [...html.matchAll(/<text x="[\d.]+" y="([\d.-]+)" class="chart-end"/g)].map(m => +m[1]).sort((a, b) => a - b);
        ys.forEach((y, i) => assert.ok(!i || y - ys[i - 1] >= 11.9, `${at}: ${ys[i - 1]} and ${y}`));
        const svg = +/<svg viewBox="0 0 [\d.]+ ([\d.]+)"/.exec(html)![1];
        assert.ok(ys.every(y => y > 8 && y < svg), at);
        const zoom = +(/zoom:([\d.]+)/.exec(html)?.[1] || 1);
        assert.ok(zoom === 1 || width > 1100, at);
        if (width > 3000) assert.ok(zoom > 1.5 && !html.includes('Room for'), at + ': all twenty, in large letters');
        const room = /Room for (\d+) of the (\d+) cars: make the chart larger to see them all\./.exec(html);
        if (ys.length) assert.equal(ys.length, room ? +room[1] : 20, at);
        if (width === 420) assert.ok(room, at + ' says that they do not all fit');
      }
});

test('the numbers at the lines: in the order of the lines, as near as the others allow', () => {
  assert.deepEqual(Extras.spreadOut([100, 50, 200], 13, 0, 300), [100, 50, 200]);
  assert.deepEqual(Extras.spreadOut([100, 100, 100], 10, 0, 300), [90, 100, 110]);
  assert.deepEqual(Extras.spreadOut([2, 1, 300], 10, 0, 300), [10, 0, 300]);
  assert.deepEqual(Extras.spreadOut([299, 300, 280], 10, 0, 300), [290, 300, 280]);
});

test('a widget can choose its own cars; without that it follows its design', () => {
  const s = { ...S('now'), chartDesigns: [{ id: 'x', name: 'x', style: 'trend', history: 'all' }] },
    draw = (opt: Any) =>
      T.content({ type: 'racechart', opt: { chartDesign: 'x', ...opt }, chartSize: { width: 700, height: 500 } }, s).html;
  assert.equal(draw({ chartCars: '', chartCount: 4 }), draw({}));
  assert.equal(nos(draw({ chartCars: 'all', chartCount: 5 })).length, 5);
  assert.deepEqual(nos(draw({ chartCars: 'hand', chartNumbers: '3, 7' })).sort(), [3, 7]);
  const o = W.def('racechart').options as Any[],
    shown = (chartCars: string) => o.filter(x => x.show && x.show({ chartCars })).map(x => x.key);
  assert.deepEqual(o.find(x => x.key === 'chartCars').choices.slice(1), Charts.CARS.slice(0, 5), 'the words of the Chart Editor');
  assert.deepEqual([shown(''), shown('all'), shown('class'), shown('hand')], [[], ['chartCount'], ['chartClass', 'chartPlaceIn', 'chartCount'], ['chartNumbers']]); // prettier-ignore
});

test('Live Track: every stage with its car, or one stage; a design saved for a lap race draws it too (bu10)', () => {
  const all = chart({ style: 'track' });
  for (const s of S('now').rally.stages) assert.ok(all.includes(s.name.replace(/&/g, '&amp;')), s.name);
  assert.match(all, /data-lv="road 4 median:10:[01]"/);
  assert.match(chart({ style: 'track', pace: 'track', motion: '4', lanes: [0], direction: 'ccw' }), /data-lv="road 4 track:4:/);
  const one = chart({ style: 'track', trackStage: '5' });
  assert.ok(one.includes(S('now').rally.stages[4].name) && !one.includes(S('now').rally.stages[0].name));
  assert.match(chart({ style: 'track', trackStage: '12' }), /This rally has no stage 12/);
  assert.match(chart({ style: 'track', trackStage: 'screen' }, S('now', null)), /This screen has no stage/);
  assert.match(chart({ style: 'track', drivers: 'hand', numbers: '999' }), /is on this stage/);
  assert.match(chart({ style: 'track', drivers: 'hand', numbers: '999', empty: false }), /No car is on a stage now/);
  assert.match(Charts.sample({ style: 'track' }, 700, 340), /class="race-chart ltk"/, 'the Chart Editor shows it');
});

test('Live Track: certain at the timing points, an estimate in between that never passes the next one (bu10)', () => {
  const Track = require('../renderer/stagetrack.js'),
    s = structuredClone(S('now').rally.stages[4]),
    sec = 1000000,
    row = (id: string, a: number, b: number) => ({ entryId: id, pos: 1, classPos: 1, status: 'OK', us: b * sec, gapUs: 0, at: [{ us: a * sec, pos: 1 }], M: false, R: false }); // prettier-ignore
  Object.assign(s, { type: 'pointToPoint', splits: 1, state: 'Running', maxUs: 120 * sec, rows: [row('a', 10, 20), row('b', 12, 26), row('c', 14, 40)], best: { us: 20 * sec, entryId: 'a' }, last: null }); // prettier-ignore
  const point = (key: string, us: number | null) => ({ key, label: key, kind: 'split', us, lapUs: null, gapUs: null, lapGapUs: null, classGapUs: null, state: us === null ? 'todo' : 'done' }); // prettier-ignore
  s.run = { ...(S('now').rally.stages[3].run || {}), entryId: 'z', clock: { mode: 'run', startUs: 0, us: null }, points: [point('S1', null), point('F', null)] }; // prettier-ignore
  const at = (t: number, pace?: string, motion?: string) => Track.share(s, t * sec, pace, motion);
  assert.equal(at(0), 0);
  assert.ok(Math.abs(at(6) - 0.549 / 2) < 0.001, 'half of the 12 s that the middle run took to S1');
  assert.ok(at(6, 'track') > at(6), 'the best run is faster');
  assert.ok(at(60) < 0.549, 'S1 was not passed');
  assert.equal(at(60, 'median', '0'), 0, 'only at the timing points');
  s.run.points[0] = point('S1', 15 * sec);
  assert.equal(at(15), 0.549);
  assert.equal(at(18, 'median', '0'), 0.549);
  assert.ok(at(100) > at(18) && at(100) < 1);
  s.rows = [];
  assert.equal(at(30), 0.549, 'nobody drove it before: it waits at the point');
  s.state = 'Finished';
  assert.equal(at(30), 1);
});

test('the Chart Editor draws the sample rally', () => {
  const html = Charts.sample({ style: 'position', history: 'all' }, 700, 420);
  assert.match(html, /Pieter Jansen/);
  assert.match(html, /provisional/);
  assert.match(Charts.sample({ style: 'delta', history: 'all' }, 700, 420), /Gap to the stage best/);
});

test('a chart of a rally with stages that have no time yet is not built again while nothing changes', () => {
  const designs = [{ id: 'x', name: 'x', style: 'heat', history: 'all' }],
    s = S('now', 4, { chartDesigns: designs }),
    w = { type: 'racechart', opt: { chartDesign: 'x' }, chartSize: { width: 500, height: 300 } },
    real = performance.now;
  let at = 1000,
    reads = 0;
  try {
    performance.now = () => at;
    const html = T.content(w, s).html,
      eng = (A.chartState(s, 'lap') as Any).eng;
    assert.ok(eng.cars.some((c: Any) => c.laps.some(Number.isNaN)));
    // (a chart that is built again asks for the names again)
    for (const c of eng.cars) {
      const name = c.driverName;
      Object.defineProperty(c, 'driverName', { get: () => (reads++, name) });
    }
    at += 300;
    assert.equal(T.content(w, s).html, html);
    assert.equal(reads, eng.cars.length, 'read once, to compare');
  } finally {
    performance.now = real;
  }
});

test('the previews of the tools show the sample rally', () => {
  assert.equal(W.sampleOf(W.def('name'), 0, { opt: { stageFrom: 'fixed', stageNo: 4 } }), 'Sanne de Vries');
  assert.match(W.sampleOf(W.def('raclock'), 0, { opt: {} }), /34\.17/);
  assert.match(W.sampleOf(W.def('raresult'), 0, { opt: {} }), /rwk-raresult/, 'the Run Result stands there to be placed');
  assert.ok(P.state({ previewContext: { rallyState: null } }).rally, 'also when the page gives no rally');
});

test('Stage highlights: every kind of news has a preview button, with its colour, for a widget and for the whole layout', () => {
  const kinds = A.FLASHES.map((x: Any) => x[0]);
  assert.deepEqual(kinds, ['lap', 'pb', 'record', 'class', 'leader', 'max']);
  const WS = require('../renderer/widgetsettings.js');
  Object.assign(globalThis, { RallyAdapt: A, Frame: (globalThis as Any).Frame || require('../renderer/frame.js') });
  const html = WS.panel({ type: 'raclock', opt: {} }, {}, undefined, { defaults: true }).status;
  assert.deepEqual(
    [...html.matchAll(/data-lap-preview="(\w+)"/g)].map((m: Any) => m[1]),
    kinds
  );
  for (const key of ['lapColor', 'lapPbColor', 'lapRecordColor', 'lapClassColor', 'lapLeaderColor', 'lapMaxColor'])
    assert.ok(html.includes(`data-key="${key}"`), key);
  assert.ok(!/Track record|Lap recorded|Lane colour/.test(html));
});

test('Stage Highlights: a pulse for news on the stage of the widget, in the colour of what happened', () => {
  const s = S('now', 4),
    pulses: string[] = [],
    H = { pulse: (_el: Any, _w: Any, _l: Any, kind: string) => pulses.push(kind) };
  const n: Any = { w: { type: 'raclock', opt: {} }, el: { isConnected: true }, layout: {} };
  const step = (stage: number, change: Any, more = {}) => {
    s.rally = structuredClone(s.rally);
    Object.assign(s.rally.stages[stage - 1], more, { change: { ...s.rally.stages[stage - 1].change, ...change } });
    A.highlight(n, s, H);
  };
  A.highlight(n, s, H);
  A.highlight(n, s, H);
  assert.deepEqual(pulses, [], 'opening a page is no news');
  step(3, { n: 900, kind: 'maxTime', us: s.nowUs });
  assert.deepEqual(pulses, [], 'another stage');
  step(4, { n: 901, kind: 'split', us: s.nowUs });
  step(4, { n: 902, kind: 'maxTime', us: s.nowUs });
  assert.equal(pulses.length, 2);
  assert.equal(pulses[1], 'max');
  const f = S('finish', 2).rally,
    e = A.event(f, f.stages[1]);
  assert.equal(e.kind, 'class');
  // a follower that moves to another stage does not flash for that alone
  const w: Any = { ...n, w: { type: 'raclock', opt: { stageFrom: 'follow' } }, rallySeen: undefined };
  A.highlight(w, { ...s, rallyScreen: { ...B.screen(null) } }, H);
  assert.equal(pulses.length, 2);
});
export type {};

test('an avatar set gives a picture to drivers without one, by the number of the car (bu14)', () => {
  const s = require('../renderer/rallysample.js').frame('now'),
    f = structuredClone(s.frame);
  for (const c of Object.values(f.cars) as any[]) c.avatar = '';
  const P = ['data:image/png;base64,A1', 'data:image/png;base64,A2'],
    S: any = {
      rally: f,
      nowUs: s.nowUs,
      rallyScreen: require('../renderer/stagebinding.js').screen(4),
      imageSets: [{ id: 'a', kind: 'avatars', images: { 1: P[0], 2: P[1] } }]
    }, // prettier-ignore -- any: the state of the canvas
    html = (opt: any) => A.content({ type: 'avatar', lane: null, opt: { stageFrom: 'fixed', stageNo: 4, ...opt } }, S).html as string; // any: the settings of a widget
  assert.ok(!html({}).includes('data:image'), 'without a set: the first letter, as before');
  assert.ok(P.some(p => html({ imageSet: 'a' }).includes(p)));
});

test('a loop with beams on the way: the list of laps counts laps, not beams', () => {
  const s = structuredClone(S('now')) as Any,
    sec = 1000000,
    at = (key: string, kind: string, us: number, lapUs: number | null) => ({ key, label: key, kind, us: us * sec, legUs: null, lapUs: lapUs === null ? null : lapUs * sec, gapUs: null, state: 'done' }); // prettier-ignore
  const run = s.rally.stages[3].run;
  run.points = [at('L1S1', 'split', 4, null), at('L1', 'lap', 10, 10), at('L2S1', 'split', 14, null), at('L2', 'lap', 21, 11), at('L3S1', 'split', 26, null), at('F', 'finish', 33, 12)]; // prettier-ignore
  const text = words('lastlap', {}, s);
  assert.deepEqual([...text.matchAll(/(\d+)\D+?(1[012]\.00)/g)].map(m => [m[1], m[2]]), [['3', '12.00'], ['2', '11.00'], ['1', '10.00']], text); // prettier-ignore
});
