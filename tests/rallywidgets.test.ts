// SlotForge Rally: the Rally widgets (renderer/rallywidgets.ts): registered once and first in the list, drawn in every run state and look from the sample
// rally with the numbers of DATA.md, their stage choice, the PROVISIONAL / FINAL stamp, and nothing built again while only the clocks move.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/widgets.js'),
  R = require('../renderer/rallywidgets.js'),
  B = require('../renderer/stagebinding.js'),
  Sample = require('../renderer/rallysample.js'),
  Themes = require('../renderer/widgetthemes.js'),
  View = require('../renderer/widgetview.js');
type Any = any; // widgets, frames and options as the test makes them
const SEC = 1000000;
const defs = R.register(W);
const text = (html: string) =>
  html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); // prettier-ignore
const state = (at = 'now', stage: number | null = 4, more: Any = {}) => ({ ...R.sampleState(at, stage), ...more });
const draw = (type: string, opt: Any = {}, S: Any = state(), w: Any = {}) => R.content({ type, opt, ...w }, S).html as string;
const say = (type: string, opt: Any = {}, S: Any = state(), w: Any = {}) => text(draw(type, opt, S, w));
const has = (s: string, ...parts: string[]) => {
  for (const p of parts) assert.ok(s.includes(p), `"${p}" in: ${s}`);
};

test('registered once, as the first group of the list, with everything the editor asks of a widget', () => {
  assert.equal(defs.length, R.KINDS.length);
  assert.deepEqual(R.register(W), [], 'a second time adds nothing');
  assert.equal(W.REGISTRY[0].group, 'Rally');
  for (const k of R.KINDS) {
    const d = W.def(k.type);
    assert.deepEqual([d.layout, d.perLane, d.button, d.group], ['rally', false, false, 'Rally'], k.type);
    assert.ok(d.label && d.title && d.w > 0 && d.h > 0 && k.em > 0, k.type);
    assert.equal(new Set(d.options.map((o: Any) => o.key)).size, d.options.length, k.type + ': every setting once');
    for (const o of d.options) assert.ok(o.default !== undefined && o.label && (o.type !== 'select' || o.choices.some((c: Any) => c[0] === o.default)), `${k.type}.${o.key}`); // prettier-ignore
    assert.equal(k.scope === 'stage', d.options.some((o: Any) => o.key === 'stageFrom'), k.type + ': the stage choice'); // prettier-ignore
    assert.match(d.sample(null, {}), /^<div class="rw /, k.type + ' has a picture for the palette');
  }
  const w = W.newWidget('raclock', null, 0, 0);
  assert.equal(W.showTitleOf(w), false, 'it draws its own title');
  assert.match(View.classes(w, {}), / rally-widget/);
  assert.equal(View.kind(w), 'rally');
});

test('every widget draws in every state, moment and theme, for every choice of its settings', () => {
  for (const k of R.KINDS) {
    const looks: Any[] = [{}, ...k.options.filter((o: Any) => o.type === 'select' && o.key !== 'stageFrom').flatMap((o: Any) => o.choices.map((c: Any) => ({ [o.key]: c[0] })))]; // prettier-ignore
    for (const at of Object.keys(Sample.MOMENTS))
      for (const stage of [1, 2, 3, 4, 5])
        for (const opt of (stage === 2 || stage === 4) && ['now', 'finish', 'final', 'change'].includes(at) ? looks : looks.slice(0, 1)) {
          const html = draw(k.type, opt, state(at, stage));
          if (k.type !== 'raresult') assert.ok(html, `${k.type} ${JSON.stringify(opt)} ${at}`);
          const bad = html.search(/undefined|NaN|\[object|null/);
          assert.equal(
            bad,
            -1,
            `${k.type} ${JSON.stringify(opt)} ${at} stage ${stage}: ${bad < 0 ? '' : html.slice(Math.max(0, bad - 60), bad + 20)}`
          );
          const open = (html.match(/<(div|span|table|tr|td|button|small|b|i)\b/g) || []).length,
            shut = (html.match(/<\/(div|span|table|tr|td|button|small|b|i)>/g) || []).length;
          assert.equal(open, shut, `${k.type} ${JSON.stringify(opt)} ${at}: every element is closed`);
        }
    for (const [theme] of Themes.THEMES.filter((t: string[]) => t[0])) assert.match(draw(k.type, k.type === 'raresult' ? { when: 'always' } : {}, state(), { theme }), new RegExp('rw-wt-' + R.THEME[theme])); // prettier-ignore
  }
});

test('the stage clock in its states', () => {
  has(say('raclock'), 'Snow Pass', 'Car 12 · Sanne de Vries', '34.17', '85.8', 'Lap 3 of 4 · +0.13 to the stage leader');
  has(say('raclock', {}, state('now', 5)), '0.00', 'Countdown · starts on green');
  assert.equal(draw('raclock', {}, state('now', 5)).match(/class="rw-r"/g)?.length, 3, 'the head and two red lamps');
  has(say('raclock', {}, state('finish', 2)), '26.31', 'P2 · +0.48', '1st in 80s & 90s · provisional');
  has(say('raclock', {}, state('maxTime', 3)), '120.00', 'Max time', 'Breakdown at 62.40 · power cut');
  has(say('raclock', {}, state('called', 4)), '0.00', 'Car called', 'Practice next · 2 laps · record 47.05');
  has(say('raclock', {}, state('now', 2)), 'Free this slot', 'Group D next · 21:00');
  has(say('raclock', { what: 'day' }), '20:42:56');
  has(say('raclock', { dp: '1' }), '34.2');
  assert.match(draw('raclock', { style: 'led' }), /rw-ledb rw-grow rw-g/);
});

test('max time, lights, splits and the place of a run', () => {
  has(say('ramaxtime'), '85.83');
  has(say('ramaxtime', {}, state('maxTime', 3)), 'Max time', 'Recorded as 120.00');
  has(say('ralights', {}, state('now', 5)), 'Harbour Sprint · 2 of 5');
  has(say('ralights'), 'Flying start · the clock starts at the first crossing');
  has(say('ralights', {}, state('jump', 5)), 'Jump start · car 5', 'restart');
  assert.match(
    draw('ralights', { lightStyle: 'gantry' }, state('now', 5)),
    /class="slsvg slsvg-gantry/,
    "Timing's drawing keeps its own classes"
  );
  has(say('rasplitbar'), 'L1 12.10 +0.19', 'L2 11.86 \u22120.06', 'L3 10.21');
  has(say('rasplitbar', {}, state('finish', 2)), 'Split 1 8.42 +0.15', 'Split 2 17.95 +0.31', 'Finish 26.31 +0.48 Class best');
  has(say('rasplitboard', {}, state('finish', 2)), 'Pieter Jansen 8.27 17.64 25.83', 'Lotte Visser 8.42', '+0.48', '7 of 22');
  has(say('raprov'), 'P2', '+0.13', 'Behind 7 Lotte Visser (47.66) at lap 2');
  has(say('raprov', {}, state('finish', 2)), 'P2', '+0.48 to Pieter', 'P1 in 80s & 90s', 'Provisional');
  has(say('ratime'), '34.17', 'This lap 10.21 · last lap 11.86');
  has(say('rastageinfo', {}, state('now', 2)), 'Stage 2 of 5', 'Quarry Climb', '9.8 m', '25.61', '25.70', '25.88');
});

test('the start lights as in the approved mockup: ten light styles, each with its holder and its glow, in the three colours', () => {
  const L = require('../renderer/stagelights.js'),
    count = (h: string, r: RegExp) => (h.match(r) || []).length,
    of = (style: string, S: Any, w: Any = {}) => draw('ralights', { lightStyle: style, ...w }, S);
  for (const style of L.STYLES) {
    const two = of(style, state('now', 5)),
      jump = of(style, state('jump', 5)),
      none = of(style, state());
    assert.ok(two.includes(`slsvg-${style}"`) && two.includes(L.COLOURS.red) && !two.includes(L.COLOURS.amber), style);
    // two lamps glow, five after a jump start, none at a flying start (the scoring board has squares that light up without a glow)
    const glow = style === 'scoreboard' ? /opacity=".35"/g : /filter="url/g,
      each = style === 'neon' || style === 'gantry' ? 2 : 1;
    assert.deepEqual(
      [two, jump, none].map(h => count(h, glow) / each),
      [2, 5, 0],
      style
    );
    assert.ok(jump.includes(L.COLOURS.amber) && /blink/.test(jump) && /Jump start · restart/.test(jump), style);
    assert.ok(/faint/.test(none) && /Flying start · the clock starts at the first crossing/.test(none), style);
  }
  // the dark holder of Original, the one that was missing
  assert.match(of('classic', state('now', 5)), /<rect x="4" y="4" width="432" height="88" rx="44" fill="#07080b" stroke="#2d333c"/);
  // the Tower is narrow: the count alone while it counts, "go" at the start, the name of a stage without lights
  has(text(of('tower', state('now', 5))), '2 of 5');
  assert.ok(!text(of('tower', state('now', 5))).includes('Harbour'));
  has(text(of('tower', state())), 'Snow Pass', 'Flying start');
  const S = state('now', 5),
    f = structuredClone(S.rally);
  f.stages[4].lights.green = true;
  has(text(of('tower', { ...S, rally: f })), 'go');
  assert.ok(of('classic', { ...S, rally: f }).includes(L.COLOURS.green));
  // the same picture is made once; an unknown style and "Neon gate" are Timing's
  assert.equal(L.html('led', 3, 'red'), L.html('led', 3, 'red'));
  assert.equal(L.html('neongate', 3, 'red'), '');
  assert.match(of('neongate', state('now', 5)), /slsvg-neongate/);
});

test('the whole hall', () => {
  has(say('raonstage'), 'slot 4 of 5 · 12:04 left', 'Practice · 1 / 2', 'Mila Bos', 'Idle · free', 'Group D at 21:00 · 17 Ruben Meijer', 'Car called', 'Lap 3 / 4', '34.17 +0.13', 'Next 8 Tom Hendriks'); // prettier-ignore
  has(say('raonstage', { look: 'strip' }), 'S4 · lap 3', 'de Vries', 'S5 · lights');
  has(say('rarotation'), 'Slot 4 · now', 'Next slot · 21:00', 'A → 5 · B → 4 · C → 3 · D → 2', '12:04');
  has(say('rarotation', { look: 'stages' }), 'NOW · late 4 min', '21:00', 'Pieter, Lotte, Jeroen, Sanne');
  has(say('rarotation', {}, state('change')), 'Group change', 'to stage', 'Slot 5 starts in 0:45');
  has(say('rarotation', { callSec: 0 }, state('change')), 'Next slot');
  has(say('raprogress'), '74 of 110 runs · ends 21:25', '19/22 18/22 15/22 11/22 11/22');
  has(say('raprogress', { what: 'words' }), 'After stage 3 of 5', 'Stages 4 and 5 running · results provisional');
  has(say('raprogress', { what: 'car' }), 'Car 12 · Sanne de Vries', 'stage 4 of 5', 'Snow Pass now · Harbour Sprint in slot 5');
  has(say('rabanner'), 'Winter Stages – Club Night 3', '22 Dec 2026', '74 of 110 runs · 2 stages running');
  has(say('rabanner', {}, state('final')), 'Pieter Jansen wins by 0.16');
  has(say('rafeed'), '20:42 4 Car 4 Pieter Jansen 49.12', '20:38 1 Car 11 Kees Dekker 43.80');
  has(say('rastagebest'), 'Snow Pass', 'Lotte Visser', '47.66');
  has(say('rarunorder'), 'Group A', '4 12 Sanne de Vries on stage', '5 3 Pieter Jansen next', 'done: 7 · 1 · 4');
});

test('standings, matrix and class boards: DATA §5, with the other groups in their own blocks', () => {
  has(
    say('rastandings', { rows: 22 }),
    '1 3 Pieter Jansen 1:59.79 –',
    '2 7 Lotte Visser 2:00.50 +0.71',
    '14 9 Eva de Boer 3:11.52 +1:11.73',
    'C1 16 Noor Peters 1:35.94 3/5'
  );
  assert.ok(!say('rastandings', { rows: 22, blocks: false }).includes('3/5'));
  const m = say('ramatrix', { rows: 22 });
  has(
    m,
    'Pieter Jansen Subaru Impreza Rally · Modern 41.86 25.83 52.10 1:59.79',
    '34.17 ▸',
    'lights ▸',
    '120.00 MT',
    '27.10 M',
    '20.58 R',
    'practice'
  );
  assert.equal(draw('ramatrix', { rows: 22 }).match(/<td class="rw-sw1"/g)?.length, 5, 'five stage bests');
  has(
    say('ramatrix', { cls: 'classic' }),
    'Stage matrix · Classic',
    '1 1 Jeroen Bakker 42.95 26.02 52.74 48.40',
    '+1:09.81',
    'C1 14 Mila Bos'
  );
  assert.ok(!say('ramatrix', { cls: 'classic' }).includes('Lotte'));
  // paged by itself
  const S = state(),
    page = (sec: number) => say('ramatrix', { rows: 12, pageSec: 10 }, { ...S, nowUs: Math.ceil(S.nowUs / 20e6) * 20e6 + sec * SEC });
  has(page(0), 'page 1 of 2', 'Lotte Visser');
  has(page(10), 'page 2 of 2', 'Julia de Graaf');
  assert.equal(text(page(19)), text(page(10)));
  has(say('raclasses'), 'Modern 7 cars 1 3 Pieter Jansen 1:59.79 2 5 Bram Mulder +3.46', '80s & 90s 7 cars 1 7 Lotte Visser 2:00.50 2 12 Sanne de Vries +2.14', 'Jeroen Bakker 2:01.71 2 4 Pieter Jansen +3.12'); // prettier-ignore
  has(say('raleaders'), 'Modern leader · Subaru Impreza Rally', '2nd +3.46', '5 19 Sem Willems 20.52');
});

test('the class picked on the screen counts for every widget without a class of its own', () => {
  const S: Any = state();
  S.rallyScreen.classId = 'modern';
  has(say('rastandings', {}, S), 'Rally standings · Modern');
  has(say('rastandings', { cls: 'Classic' }, S), 'Rally standings · Classic');
  assert.match(draw('rastamp', { beside: 'classes' }, S), /rw-badge rw-ink" data-rally-class="modern"/);
});

test('time card, podium, awards, championship, hardware', () => {
  has(say('ratimecard', { carNo: 7 }), 'Lotte Visser', 'Group A', 'Forest Loop 42.31 – 2 42.31', '1:08.62', 'Twin Ridge 51.88 – 1 2:00.50', 'slot 5', 'P2 overall · P1 in class · 4 of 5 stages 2:48.16', 'Provisional'); // prettier-ignore
  has(say('ratimecard', { carNo: 2 }), 'second car', 'Quarry Climb 26.74 – 7 1:10.36', 'P8 overall');
  has(say('ratimecard', { carNo: 77 }), 'There is no car 77 in this rally.');
  has(say('rapodium'), 'Lotte Visser +0.71 2', 'Pieter Jansen 1:59.79 1', 'Jeroen Bakker +1.92 3');
  has(
    say('rapodium', { what: 'class', cls: 'Classic' }, state('final')),
    'Pieter Jansen +4.74 2',
    'Jeroen Bakker 3:10.16 1',
    'Bram Mulder +5.71 3',
    'Final'
  );
  has(say('raawards'), 'Best junior Mila Bos 14 · Mini Cooper S · ahead of Fleur Kok by 0.71 1:38.12', 'Noor Peters', '1:35.94', 'Fastest Classic on gravel Jeroen Bakker', '42.95'); // prettier-ignore
  has(say('raawards', { award: 1 }), 'Best junior 14 Mila Bos', '2 Fleur Kok +0.71 · 3 stages run');
  has(say('rachamp', {}, state('final')), 'Winter Series 2026–27', 'round 3 of 5 · best 4 of 5', '1 = Pieter Jansen +25 70', '2 = Lotte Visser +22 67', 'power stage bonus 3/2/1 on stage 5'); // prettier-ignore
  has(say('rahardware'), '3 sources · all connected', 'Board A · Mega COM3 · 4 ms', 'by hand', '2 of 5');
  has(say('rahardware', { show: 'one' }, state('now', 5)), 'Start ● clear', 'keep-alive 0.3 s');
});

test('the stamp: provisional until the final check, final after it, and it can be switched off', () => {
  const of = (type: string, opt: Any, at: string) => (/rw-stamp( rw-final)?"[^>]*>(\w+)</.exec(draw(type, opt, state(at)))?.[2] ?? /rw-badge rw-(prov|fin)">(\w+)</.exec(draw(type, opt, state(at)))?.[2] ?? '').toLowerCase(); // prettier-ignore
  for (const type of ['ramatrix', 'rapodium', 'ratimecard', 'rachamp', 'rastandings']) {
    const opt = type === 'ratimecard' ? { carNo: 7 } : {};
    assert.deepEqual([of(type, opt, 'provisional'), of(type, opt, 'final'), of(type, { ...opt, stamp: false }, 'final')], ['provisional', 'final', ''], type); // prettier-ignore
  }
});

test('the run result comes up when the run is accepted, and goes again', () => {
  const S: Any = state('finish', 2);
  assert.equal(draw('raresult', {}, S), '', 'the run is not accepted yet');
  has(say('raresult', { when: 'finish' }, S), '7 Lotte Visser', '26.31', 'Quarry Climb · 8.42 · 17.95', 'P2', '+0.48 · P1 in class');
  assert.equal(draw('raresult', { when: 'finish', sec: 8 }, { ...S, nowUs: S.nowUs + 20 * SEC }), '');
  const m = Sample.moment('finish'),
    make = require('../renderer/rallyframe.js').create(Sample.source(m.hall));
  make.frame(m.nowUs);
  const t = m.nowUs + 3 * SEC;
  assert.equal(m.hall.command(2, 'accept', {}, { nowUs: t, wall: Sample.wall('19:39:33'), by: 'Desk' }).error, undefined);
  const f = make.frame(t),
    at = (sec: number) => draw('raresult', {}, { ...S, rally: f, nowUs: t + sec * SEC });
  assert.ok(at(1).includes('26.31'));
  assert.equal(at(9), '');
  // a max time, and the final result of a stage win
  has(say('raresult', { when: 'finish' }, state('maxTime', 3)), '120.00', 'Max time · breakdown', 'last on the stage');
});

test('the stage choice: fixed, of the screen, following; without one the widget says so', () => {
  has(say('raclock', { stageFrom: 'fixed', stageNo: 1 }, state('now', 4)), 'Forest Loop');
  has(say('raclock', {}, state('now', null)), 'No stage set for this screen');
  has(say('raclock', { stageFrom: 'fixed', stageNo: 9 }), 'This rally has no stage 9.');
  has(say('raclock', { stageFrom: 'follow' }, state('now', null)), 'Harbour Sprint');
  assert.ok(say('raonstage', {}, state('now', null)).includes('Snow Pass') === false, 'every stage needs no choice');
  assert.deepEqual(
    [{ type: 'raonstage' }, { type: 'raonstage', opt: { show: 'one' } }, { type: 'ramatrix' }, { type: 'ratimecard', opt: { carNo: 7 } }, { type: 'raclock' }].map(R.isStageWidget), // prettier-ignore
    [false, true, false, false, true]
  );
  assert.equal(B.needsStage({ widgets: [{ type: 'raclock' }] }, R.isStageWidget), true);
});

test('names are escaped, colours are checked, and a title of the widget takes the place of the words', () => {
  const S: Any = state(),
    evil = '<img src=x onerror=alert(1)>"\'&';
  const f = structuredClone(S.rally);
  for (const c of Object.values(f.cars) as Any[]) Object.assign(c, { name: evil, car: evil });
  for (const s of f.stages)
    Object.assign(s, { name: evil, surface: evil, colour: 'red;} </style>', record: { ...s.record, name: evil, car: evil } });
  for (const c of f.classes) Object.assign(c, { name: evil, colour: '"><q>' });
  Object.assign(f.event, { name: evil });
  for (const a of f.awards) a.label = evil;
  for (const d of f.champ.drivers) d.name = evil;
  for (const x of f.feed) x.text = evil;
  for (const g of f.rotation.groups) g.drivers = [evil];
  for (const s of f.stages) if (s.device) Object.assign(s.device, { source: evil, note: evil, board: evil, port: evil });
  for (const k of R.KINDS)
    for (const show of ['all', 'one'])
      for (const look of ['card', 'line', 'big', 'stages', 'strip', 'cycle']) {
        const html = draw(
          k.type,
          { show, look, when: 'always', what: look === 'big' ? 'winners' : undefined },
          { ...S, rally: f },
          { title: evil }
        );
        assert.ok(!html.includes('<img src=x') && !html.includes('</style>') && !html.includes('"><q>'), k.type);
      }
  has(say('rastandings', {}, S, { title: 'Our rally' }), 'Our rally');
  assert.ok(!say('rastandings', {}, S, { showTitle: false }).includes('Rally standings'));
});

test('run buttons: only what the engine allows now, and only where commands are', () => {
  const html = draw('rabuttons', {}, state('now', 4, { commands: true })),
    on = [...html.matchAll(/<button type="button" class="[^"]*"( disabled)? data-rally-cmd="(\w*)"/g)].filter(m => !m[1]).map(m => m[2]);
  assert.deepEqual(on, ['stop', 'breakdown', 'dnf', 'penalty', 'editTime']); // (a DS: no relay, so no power to switch)
  assert.ok(!/<button(?![^>]* disabled)/.test(draw('rabuttons')), 'a screen that only shows has no live buttons');
  const button = { disabled: false, dataset: { rallyCmd: 'stop', rallyStage: '4' } };
  assert.deepEqual(R.commandOf({ closest: () => button }), { stage: 4, command: 'stop' });
  assert.equal(R.commandOf({ closest: () => ({ ...button, disabled: true }) }), null);
  assert.equal(R.commandOf(null), null);
});

test('while a car drives the drawing stays the same text; only what moves is patched', () => {
  const S: Any = state(),
    w = { type: 'raonstage', opt: {} },
    a = R.content(w, S),
    b = R.content(w, { ...S, nowUs: S.nowUs + 0.3 * SEC });
  assert.equal(b, a, 'the same object: nothing is drawn');
  assert.match(a.html, /data-lv="clock 4 "/);
  assert.notEqual(R.content(w, { ...S, nowUs: S.nowUs + 1 * SEC }), a, 'the third red light is a new drawing');
  // the patch, on a stand-in for the page
  const el = (lv: string) => ({ dataset: { lv }, textContent: '', style: {} as Any, isConnected: true }),
    clock = el('clock 4 '),
    slot = el('slot 0 '),
    bar = el('way 4 '),
    zone = el('zone 4 20:10'), // prettier-ignore
    host = { querySelectorAll: () => [clock, slot, bar, zone] };
  R.tick(host, { ...S, nowUs: S.nowUs + 2 * SEC }, 'x');
  assert.deepEqual([clock.textContent, slot.textContent, bar.style.width, (zone.dataset as Any).zone], ['36.17', '12:02', '75.9%', '']);
  R.tick(host, { ...S, nowUs: S.nowUs + 70 * SEC }, 'x');
  assert.equal((zone.dataset as Any).zone, 'a');
  R.tick(host, { ...S, nowUs: S.nowUs + 80 * SEC }, 'x');
  assert.equal((zone.dataset as Any).zone, 'r');
});

test('Stage Board is a widget theme with its own page and colours', () => {
  assert.ok(Themes.THEMES.some((t: string[]) => t[0] === 'stageboard' && t[1] === 'Stage Board'));
  const w = W.newWidget('raclock', null, 0, 0);
  assert.equal(Themes.of(w, { widgetTheme: 'stageboard' }), 'stageboard');
  assert.equal(Themes.tokens(w, { widgetTheme: 'stageboard' }).accent, '#e5484d');
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../renderer/rallywidgets.css'), 'utf8');
  for (const [key] of Object.values(R.THEME).map(k => [k])) assert.ok(css.includes(`.rw.rw-wt-${key}`), key);
});
export type {};

test('a layout takes its class badges and stage pictures from a picture set; what the set does not have stays as the Database says (bu14)', () => {
  const S = state(),
    f = S.rally!,
    cls = f.classes[0],
    stage = f.stages[3],
    P = 'data:image/png;base64,AAAA',
    Q = 'data:image/png;base64,BBBB';
  const sets = [
      { id: 'c1', kind: 'classes', images: { [cls.id]: P, gone: Q } },
      { id: 's1', kind: 'stages', images: { [stage.id]: Q } },
      { id: 'bad', kind: 'classes', images: { [cls.id]: 'https://example.test/x.png' } }
    ],
    withSet = (layout: Any, more: Any = {}) => ({ ...S, imageSets: sets, layout, ...more }),
    plain = draw('raclasses', {}, S),
    badges = draw('raclasses', {}, withSet({ classSet: 'c1' }));
  assert.ok(!plain.includes(P));
  assert.ok(badges.includes(P) && !badges.includes(Q));
  assert.equal(draw('raclasses', {}, withSet({})), plain, 'without a choice everything stays');
  assert.equal(draw('raclasses', {}, withSet({ classSet: 's1' })), plain, 'a set of another kind does nothing');
  assert.equal(draw('raclasses', {}, withSet({ classSet: 'bad' })), plain, 'only a picture of the club itself is drawn, never an address');
  assert.equal(draw('raclasses', {}, withSet({ classSet: 'removed' })), plain);
  const info = draw('rastageinfo', { stageFrom: 'fixed', stageNo: 4 }, withSet({ stageSet: 's1' }));
  assert.ok(info.includes(Q), info.slice(0, 300));
  assert.ok(!draw('rastageinfo', { stageFrom: 'fixed', stageNo: 3 }, withSet({ stageSet: 's1' })).includes(Q));
  assert.ok(!JSON.stringify(f).includes(P), 'the frame itself is never changed');
  // the sample rally of the editor has other classes: there the pictures of the set are shown in turn
  const own = [{ id: 'c1', kind: 'classes', images: { 'a-class-of-the-club': P } }];
  assert.equal(draw('raclasses', {}, withSet({ classSet: 'c1' }, { imageSets: own })), plain);
  assert.ok(draw('raclasses', {}, withSet({ classSet: 'c1' }, { imageSets: own, sample: true })).includes(P));
});

test('Stage Start Lights can use a picture set of start lights (bu14)', () => {
  const P = 'data:image/png;base64,ON',
    G = 'data:image/png;base64,GO',
    O = 'data:image/png;base64,OFF';
  const S = state(),
    sets = [{ id: 'l1', kind: 'lights', images: { on: P, running: G, off: O, yellow: 'data:image/png;base64,YY' } }],
    at = (lights: Any) => {
      const f = { ...S.rally!, stages: S.rally!.stages.map((s: Any) => (s.stage === 4 ? { ...s, lights: { ...s.lights, how: 'standing', ...lights } } : s)) }; // prettier-ignore
      return (opt: Any) => draw('ralights', { stageFrom: 'fixed', stageNo: 4, ...opt }, { ...S, rally: f, imageSets: sets } as Any);
    };
  const shown = at({ jump: true });
  assert.ok(!shown({}).includes('<image'), 'none chosen: the drawn lights, as before');
  assert.ok(shown({ imageSet: 'l1' }).includes('base64,YY') && !shown({ imageSet: 'l1' }).includes('<circle'));
  assert.equal(shown({ imageSet: 'gone' }), shown({}), 'a set that is gone: the drawn lights');
});

test("the driver's own tags after the car: three at most, escaped, off by its switch, none for an entry without tags; juniors as before", () => {
  const S = state(),
    f = S.rally!,
    id = f.stages[3].run!.entryId,
    w = (type: string, opt: Any, s: Any) =>
      String(R.content({ type, opt: { stageFrom: 'fixed', stageNo: 4, show: 'one', ...opt } }, s).html),
    tagged = {
      ...S,
      rally: { ...f, rev: f.rev + 1, cars: { ...f.cars, [id]: { ...f.cars[id], tags: ['newcomer', '<b>x', 'c', 'd'], club: 'North' } } }
    };
  for (const type of ['rastagecard', 'racar', 'raonstage']) {
    assert.ok(!w(type, {}, S).includes('rw-tag'), type);
    assert.deepEqual(w(type, {}, tagged).match(/<i class="rw-tag">[^/]*<\/i>/g), ['newcomer', '&lt;b&gt;x', 'c'].map(t => `<i class="rw-tag">${t}</i>`)); // prettier-ignore
    assert.ok(!w(type, { tags: false }, tagged).includes('rw-tag'));
  }
});
test('Who Marshals: for the car on the stage and for the one after it, on a free stage, on every stage, and in words when nobody is named (ev18)', () => {
  const S = state(),
    f = S.rally!,
    name = (id: string) => f.cars[id].name,
    m = f.stages[3].marshal!,
    at = (stage: number, opt: Any = {}, s: Any = S) => say('ramarshal', { stageFrom: 'fixed', stageNo: stage, ...opt }, s);
  has(at(4), name(m.now!), name(m.next!));
  assert.ok(!at(4, { after: false }).includes(name(m.next!)));
  has(at(4, { look: 'line' }), 'Marshal on stage 4', name(m.now!));
  has(at(2), `Group ${f.stages[1].nextGroup!.group} at`, 'first', name(f.stages[1].marshal!.next!));
  const all = say('ramarshal', { look: 'all' });
  for (const s of f.stages) has(all, name((s.marshal!.now || s.marshal!.next)!));
  const none = (marshal: Any) => ({ ...S, rally: { ...f, rev: f.rev + 1, stages: f.stages.map((s: Any) => ({ ...s, marshal })) } });
  has(at(4, {}, none(null)), 'names no marshals');
  has(at(4, {}, none(undefined)), 'No marshals are known');
  has(at(4, {}, none({ now: null, next: null })), 'Nobody of this group can do it');
});

test('what is kept while the clocks move is what would be drawn new: every widget, all through the countdown and the lights', () => {
  const S = state('countdown', 5),
    from = (S.nowUs ?? S.rally.at.us) - 2 * SEC,
    // (running times, bars and rings are moved by tick() in the drawing that is there)
    still = (html: string) => html.replace(/<[^>]*data-lv="[^>]*>[^<]*/g, x => x.replace(/ (style|data-z|data-zone)="[^"]*"/g, '').replace(/>.*/, '>')); // prettier-ignore
  for (const k of R.KINDS) {
    const w = { type: k.type, opt: {} };
    for (let i = 0; i <= 24; i++) {
      const now = { ...S, nowUs: from + (i * SEC) / 4 };
      assert.equal(still(R.content(w, now).html), still(R.content({ ...w }, now).html), `${k.type} after ${i / 4} s`);
    }
  }
});

test('a loop with beams on the way: the Split Board heads its columns with the points of the run', () => {
  const stages = Sample.moment('now').hall.event().stages.map((s: Any) => (s.stage === 4 ? { ...s, laps: 3, splits: 1, overrides: { ...s.overrides, timing: { splits: 'beamsAndLaps' } } } : s)), // prettier-ignore
    m = Sample.moment('called', { stages }),
    f = require('../renderer/rallyframe.js').create({ hall: m.hall }).frame(m.nowUs),
    html = draw('rasplitboard', {}, { rally: f, nowUs: m.nowUs, rallyScreen: B.screen(4) });
  const heads = [...html.matchAll(/<th[^>]*>(.*?)<\/th>/g)].map(x => text(x[1]));
  assert.deepEqual(f.stages[3].points, ['L1 S1', 'L1', 'L2 S1', 'L2', 'L3 S1']);
  assert.deepEqual(
    heads.slice(heads.indexOf('L1 S1'), heads.indexOf('L1 S1') + 6),
    ['L1 S1', 'L1', 'L2 S1', 'L2', 'L3 S1', 'Finish'],
    heads.join(' / ')
  );
});
