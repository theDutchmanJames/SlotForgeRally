// SlotForge Rally: the commentary (renderer/rallycalls.ts): the words of the calls, the stage in front of them, one call per finish, silence while the
// lights count down, a speaker per stage, the presets, and what the frame tells without a notice.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Calls = require('../renderer/rallycalls.js'),
  Sound = require('../renderer/sound.js'),
  Announcer = require('../renderer/announcer.js'),
  Booth = require('../renderer/audiobooth.js'),
  Sample = require('../renderer/rallysample.js');
type Any = any; // the frames, the sets and the notices as the test makes them
const first = () => 0; // (the first sentence of a call)
function desk(moment: string, set: Any = null, more: Any = {}) {
  const said: [string, string, string][] = [],
    box = { frame: structuredClone(Sample.frame(moment).frame) as Any };
  const full = Sound.profile(Sound.defaultSet('Test'), 'Full commentary');
  const c = Calls.create({ frame: () => box.frame, set: set || full, say: (s: Any, id: string, vars: Any) => { const w = Sound.choose(s, id, vars, first, null); if (w) said.push([id, w.text || 'file', s.sink || '']); return w; }, ...more }); // prettier-ignore
  return { c, said, box, words: () => said.map(x => x[1]) };
}
const calm = (box: Any) => box.frame.stages.forEach((s: Any) => s.state === 'Countdown' && (s.state = 'Idle')); // (stage 5 counts down at 20:43)

test('every sentence of a call uses only values that the call has', () => {
  const ids = Announcer.CALLS.map((c: Any) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  const { AudioCalls } = globalThis as Any,
    C = AudioCalls || require('../renderer/audiocalls.js');
  for (const c of Calls.CALLS)
    for (const l of c.lines) {
      const r = C.inspect(l, c, Object.fromEntries(C.variablesFor(c).map((k: string) => [k, Announcer.SAMPLE[k]])));
      assert.deepEqual([r.unknown, r.missing], [[], []], `${c.id}: ${l}`);
    }
});

test('a called car, with the stage in the sentence; other calls say their stage when several are at work', () => {
  const { c, box, words } = desk('now');
  calm(box);
  c.hear([
    { kind: 'called', stage: 3, entryId: 'e15' },
    { kind: 'jumpStart', stage: 4, entryId: 'e12' }
  ]);
  assert.deepEqual(words().filter((x: string) => !/get ready/.test(x)), ['Car 15, Daan Vos, to stage 3.', 'Stage 4. Jump start, car 12.']); // prettier-ignore
  box.frame.stages.forEach((s: Any) => s.stage !== 4 && (s.state = 'Idle'));
  c.hear([{ kind: 'jumpStart', stage: 4, entryId: 'e12' }]);
  assert.equal(words().pop(), 'Jump start, car 12.', 'one stage at work: no stage in front');
});

test('a finish is one call: the best news of it, or the next one down when that is off', () => {
  const news = [{ kind: 'finished', stage: 2, entryId: 'e7', us: 26310000, pos: 2, classPos: 1, gapUs: 480000 }, { kind: 'fastestInClass', stage: 2, entryId: 'e7' }]; // prettier-ignore
  const a = desk('finish');
  calm(a.box);
  a.c.hear(news);
  assert.deepEqual(a.words(), ['Lotte Visser is fastest in 80s & 90s: 26.31.']);
  const set = Sound.profile(Sound.defaultSet(), 'Full commentary');
  set.calls.rclassbest.on = false;
  set.rally = { prefix: 'never' };
  const b = desk('finish', set);
  calm(b.box);
  b.box.frame.stages[1].run.result.pb = false;
  b.c.hear(news);
  assert.deepEqual(b.words(), ['Lotte Visser: 26.31, place 2.']);
});

// car 19 is called to stage 3
const atLine = (f: Any) => Object.assign(f.stages[2], { state: 'CarCalled', run: { ...f.stages[3].run, entryId: 'e19' } });

test('silent while the lights of any stage count down: the newest call of a kind waits, old ones are dropped', () => {
  const { c, box, said, words } = desk('countdown');
  assert.ok(box.frame.stages.some((s: Any) => s.state === 'Countdown'));
  c.look();
  c.hear([{ kind: 'called', stage: 3, entryId: 'e15' }]);
  c.hear([{ kind: 'maxTime', stage: 4, entryId: 'e12' }]);
  c.hear([{ kind: 'called', stage: 3, entryId: 'e19' }]);
  assert.equal(said.length, 0);
  assert.equal(c.waiting().filter((x: Any) => x.id === 'rcall').length, 1);
  box.frame = { ...box.frame, at: { ...box.frame.at, us: box.frame.at.us + 3e6 } };
  calm(box);
  atLine(box.frame);
  c.look();
  assert.deepEqual(words().filter((x: string) => !/get ready/.test(x)), ['Stage 4. Max time for car 12, Sanne de Vries.', 'Car 19, Sem Willems, to stage 3.']); // prettier-ignore
  assert.equal(c.waiting().length, 0);
  const loud = desk('countdown', { ...Sound.profile(Sound.defaultSet(), 'Full commentary'), rally: { quiet: false } });
  loud.c.hear([{ kind: 'maxTime', stage: 4, entryId: 'e12' }]);
  assert.equal(loud.said.length, 1, 'the setting is off');
});

test('a speaker per stage goes with the call; the others keep the speaker of the set', () => {
  const set = {
    ...Sound.profile(Sound.defaultSet(), 'Full commentary'),
    sink: 'hall',
    rally: { speakers: { 4: 'beside-4', x: 'no', 5: 7 } }
  };
  assert.deepEqual(Calls.clean(set.rally), {
    prefix: 'auto',
    quiet: true,
    interrupt: true,
    soonMin: 3,
    startMin: 10,
    closeSec: 0.2,
    stillSec: 4,
    speakers: { 4: 'beside-4' }
  });
  const { c, box, said } = desk('now', set);
  calm(box);
  c.hear([
    { kind: 'maxTime', stage: 4, entryId: 'e12' },
    { kind: 'maxTime', stage: 3, entryId: 'e15' }
  ]);
  assert.deepEqual(
    said.map((x: Any) => x[2]),
    ['beside-4', 'hall']
  );
});

test('the rotation, the standings, and a voice that is off', () => {
  let on = true;
  const { c, box, words } = desk('now', null, { on: () => on });
  calm(box);
  c.hear([
    { kind: 'slotStarted', stage: 4, group: 'A', slot: 5 },
    { kind: 'slotStarted', stage: 5, group: 'B', slot: 5 }
  ]);
  assert.equal(words()[0], 'Slot 5. Group A to stage 4, Snow Pass. Group B to stage 5, Harbour Sprint.');
  assert.ok(c.say('rstandings', { standings: 'Leader, car 3' }));
  assert.ok(c.free('Car 4 to the hall desk, please.'));
  assert.equal(words().pop(), 'Car 4 to the hall desk, please.');
  assert.ok(c.board([1, 2], false));
  assert.equal(words().pop(), 'The timing of stage 1 and 2 is lost. Please wait.');
  on = false;
  assert.equal(c.say('rstandings', { standings: 'x' }), false);
  assert.equal(c.free('x'), false);
});

test('what no notice tells: a split, a new leader, a closed stage, the final results with the podium', () => {
  const { c, box, said, words } = desk('now');
  calm(box);
  c.look();
  c.look();
  assert.equal(said.length, 0, 'the first look is no news');
  const next = structuredClone(box.frame),
    s4 = next.stages[3];
  s4.change = { ...s4.change, n: s4.change.n + 1, kind: 'split' };
  next.stages[4].change = { ...next.stages[4].change, n: next.stages[4].change.n + 1, kind: 'closed' };
  const [a, b] = next.standings.overall;
  a.pos = 2;
  a.gapUs = 300000;
  b.pos = 1;
  box.frame = next;
  c.look();
  assert.match(words().join(' | '), /^Stage 4\. \S.*0\.1\d? seconds? slower\. \| Stage 5, Harbour Sprint, is closed\. \| Lotte Visser leads the rally!$/); // prettier-ignore
  said.length = 0;
  box.frame = structuredClone(Sample.frame('provisional').frame);
  box.frame.event.id = next.event.id;
  c.look();
  said.length = 0;
  box.frame = structuredClone(Sample.frame('final').frame);
  box.frame.event.id = next.event.id;
  c.look();
  assert.equal(words()[0], 'The results are final. Pieter Jansen wins Winter Stages – Club Night 3!');
  assert.match(words()[1], /^Third, .* Second, Lotte Visser\. And the winner, Pieter Jansen!$/);
  assert.equal(said.filter((x: Any) => x[0] === 'rclasswinner').length, 3);
});

// the moments of the ambient sounds, as they come from the hall
function moments(frame: Any, more: Any = {}) {
  const heard: string[] = [],
    box = { frame: structuredClone(frame) as Any },
    facts: Any[] = [];
  const c = Calls.create({ frame: () => box.frame, set: Sound.profile(Sound.defaultSet(), 'Full commentary'), say: () => null, sound: (_s: Any, m: string, v: Any, x: Any) => { heard.push(v.driver ? `${m} ${v.driver}` : m); facts.push(x); }, driverOf: (id: string) => 'driver-' + id, ...more }); // prettier-ignore
  const next = (change: (f: Any) => void) => {
    heard.length = facts.length = 0;
    box.frame = structuredClone(box.frame);
    box.frame.at.us += 1e6;
    change(box.frame);
    c.look();
    return heard.slice();
  };
  const hear = (...notices: Any[]) => {
    heard.length = facts.length = 0;
    c.hear(notices);
    return heard.slice();
  };
  return { c, box, heard, facts, next, hear };
}
const change = (s: Any, kind: string, state?: string) => {
  s.change = { ...s.change, n: s.change.n + 1, kind };
  if (state) s.state = state;
};

test('the ambient sounds of a run: called, the lights, green, a split, the last lap, the finish, a record, and what goes wrong', () => {
  const { box, facts, heard, next, hear, c } = moments(Sample.frame('now').frame);
  c.look();
  assert.deepEqual(heard, ['underway'], 'the first look only starts the background: cars are on their stages');
  assert.deepEqual(hear({ kind: 'called', stage: 3, entryId: 'e15' }), ['called Daan Vos']);
  assert.deepEqual(
    next(f => change(f.stages[2], 'x', 'Countdown')),
    ['lights Daan Vos']
  );
  assert.deepEqual(hear({ kind: 'green', stage: 3, entryId: 'e15' }), ['green Daan Vos']);
  assert.deepEqual(hear({ kind: 'jumpStart', stage: 3, entryId: 'e15' }), ['jump Daan Vos']);
  assert.deepEqual(
    next(f => change(f.stages[3], 'split')),
    ['split Sanne de Vries']
  );
  assert.deepEqual(
    next(f => {
      f.stages[3].run.lap = 4;
      f.stages[3].run.points[2].state = 'done';
      change(f.stages[3], 'split');
    }),
    ['lastlap Sanne de Vries']
  );
  assert.deepEqual(hear({ kind: 'finished', stage: 4, entryId: 'e12', us: 47000000 }, { kind: 'fastestOnStage', stage: 4, entryId: 'e12' }), ['finish Sanne de Vries', 'best Sanne de Vries']); // prettier-ignore
  assert.equal(facts[0].driverId, 'driver-e12');
  assert.deepEqual(hear({ kind: 'marshalStop', stage: 4, entryId: 'e12' }), ['marshal Sanne de Vries']);
  assert.deepEqual(hear({ kind: 'maxTime', stage: 4, entryId: 'e12' }), ['out Sanne de Vries']);
  assert.deepEqual(
    next(f => change(f.stages[3], 'dnf')),
    [],
    'the same car that is out twice at once: one sound'
  );
  assert.deepEqual(
    next(f => change(f.stages[4], 'dnf')),
    [`out ${box.frame.cars.e5.name}`]
  );
});

test('the ambient sounds of the rally: a slot, a new leader, no car on a stage, the last run, the winner', () => {
  const { box, facts, heard, next, hear, c } = moments(Sample.frame('now').frame);
  c.look();
  assert.deepEqual(hear({ kind: 'slotStarted', stage: 4, group: 'A', slot: 5 }, { kind: 'slotStarted', stage: 5, group: 'B', slot: 5 }), ['slot']); // prettier-ignore
  assert.deepEqual(
    next(f => {
      const [a, b] = f.standings.overall;
      a.pos = 2;
      b.pos = 1;
    }),
    ['leader Lotte Visser']
  );
  assert.equal(facts[0].place, 1);
  assert.deepEqual(
    next(f => f.stages.forEach((s: Any) => (s.state = 'Idle'))),
    ['quiet']
  );
  assert.deepEqual(
    next(() => {}),
    [],
    'told once'
  );
  assert.deepEqual(
    next(f => (f.event.runs = f.event.runsOf)),
    ['over']
  );
  const id = box.frame.event.id,
    final = structuredClone(Sample.frame('final').frame) as Any;
  final.event.id = id;
  heard.length = 0;
  box.frame = final;
  c.look();
  assert.deepEqual(heard, ['final', 'winner Pieter Jansen', 'podium']);
});

test('the ambient sounds of the rally game: service and what was done, damage, a puncture, no fuel, rain and dry weather', () => {
  const frame = structuredClone(Sample.gameFrame('now', Sample.gameEvent()).frame) as Any;
  frame.game.weather.forEach((w: Any) => w.slots.forEach((s: Any) => (s.state = 'dry')));
  const { heard, next, c } = moments(frame),
    car = (f: Any, id: string) => f.game.cars[id],
    name = frame.cars.e3.name;
  c.look();
  assert.deepEqual(heard, ['underway', 'notwet', 'dryall']);
  assert.deepEqual(
    next(f => (car(f, 'e1').service = { ...car(f, 'e3').service, loop: 9 })),
    [`service ${frame.cars.e1.name}`]
  );
  assert.deepEqual(
    next(f => Object.assign(car(f, 'e3').service, { open: false, min: { tyres: 2, fuel: 3, repairs: 4 }, repairs: [{ name: 'Tyre', level: 1 }] })), // prettier-ignore
    [`refuelled ${name}`, `tyres ${name}`, `repaired ${name}`, `serviceend ${name}`]
  );
  const part = { part: 'susp', name: 'Suspension', level: 1, repaired: false, from: '' };
  assert.deepEqual(
    next(f => (car(f, 'e3').damage = { parts: [part], pct: 2, out: null, stage: 4 })),
    [`damage ${name}`]
  );
  assert.deepEqual(
    next(f => (car(f, 'e3').damage = { parts: [{ ...part, level: 3 }], pct: 2, out: 'event', stage: 4 })),
    [`out ${name}`]
  );
  assert.deepEqual(
    next(f => (car(f, 'e3').puncture = { stage: 4, us: 1 })),
    [`puncture ${name}`]
  );
  const dry = frame.cars.e16.name;
  assert.deepEqual(
    next(f => (car(f, 'e16').fuel.l = 0)),
    [`dry ${dry}`]
  );
  const slot = frame.slot.n - 1;
  assert.deepEqual(
    next(f => (f.game.weather[1].slots[slot].state = 'heavyRain')),
    ['wet', 'notdry', 'rain']
  );
  assert.deepEqual(
    next(f => (f.game.weather[1].slots[slot].state = 'damp')),
    ['notwet']
  );
  assert.deepEqual(
    next(f => (f.game.weather[1].slots[slot].state = 'dry')),
    ['dryall']
  );
});

test('every ambient sound of the list has a moment that a rally tells, and no moment is told for nothing', () => {
  const told = require('./source.cjs').code('renderer/rallycalls.js') as string,
    list = Announcer.AMBIENT.flatMap((d: Any) => [...d.on, ...(d.stop || [])]) as string[];
  for (const m of new Set(list)) assert.ok(told.includes(`'${m}'`), m);
});

test('a voice that is off is silent in every way; when it comes on the background starts again', () => {
  let on = true;
  const { heard, next, c, hear } = moments(Sample.frame('now').frame, { on: () => on });
  c.look();
  on = false;
  assert.deepEqual([next(() => {}), hear({ kind: 'green', stage: 3, entryId: 'e15' })], [[], []]);
  on = true;
  assert.deepEqual(
    next(() => {}),
    ['underway']
  );
  heard.length = 0;
  c.stop();
  c.look();
  assert.deepEqual(heard, ['underway'], 'after another set, or a hall that was closed');
});

test('a name as the Audio Set writes it, and a line for one driver, his place, his time and his gap', () => {
  const set = Sound.profile(Sound.defaultSet(), 'Full commentary');
  set.rally = { prefix: 'never' };
  set.names = { 'driver-e7': { say: 'Lotta Fisser' } };
  set.calls.rclassbest.lines = [
    { text: 'home win', file: '', only: { driver: 'driver-e7', top: 2 } },
    { text: '{driver} is quick', file: '' }
  ];
  const said: string[] = [],
    all: Any[] = [],
    frame = structuredClone(Sample.frame('finish').frame) as Any;
  frame.stages.forEach((s: Any) => s.state === 'Countdown' && (s.state = 'Idle'));
  const c = Calls.create({ frame: () => frame, set, driverOf: (id: string) => 'driver-' + id, sound: () => null, say: (s: Any, id: string, vars: Any, facts: Any) => { all.push(facts); const w = Sound.choose(s, id, vars, first, facts); if (w) said.push(w.text); return w; } }); // prettier-ignore
  const news = [{ kind: 'finished', stage: 2, entryId: 'e7', us: 26310000, pos: 2, classPos: 1, gapUs: 480000 }, { kind: 'fastestInClass', stage: 2, entryId: 'e7' }]; // prettier-ignore
  c.hear(news);
  assert.deepEqual(all[0], { driverId: 'driver-e7', place: 2, time: 26310, gap: 450 });
  assert.deepEqual(said, ['home win']);
  set.calls.rclassbest.lines[0].only.driver = 'driver-e3';
  c.hear(news);
  assert.equal(said[1], 'Lotta Fisser is quick');
});

test('the presets; own sentences stay', () => {
  assert.deepEqual(
    Booth.PRESETS.map((p: Any) => p[0]),
    ['Quiet club night', 'Full commentary', 'Stage-side only']
  );
  const mine = Sound.defaultSet();
  mine.calls.rcall.lines = [{ text: 'Get over here, {driver}', file: '' }];
  const side = Sound.profile(mine, 'Stage-side only'),
    quiet = Sound.profile(mine, 'Quiet club night');
  assert.equal(side.calls.rcall.lines[0].text, 'Get over here, {driver}');
  assert.deepEqual(
    [side.calls.rleader.on, side.calls.rmaxwarn.on, quiet.calls.rleader.on, quiet.calls.rsplit.on],
    [false, true, true, false]
  );
  assert.equal(Sound.profile(mine, 'Full commentary').calls.rsplit.on, true);
});

test('the settings in the Booth, with an output name that could add HTML', () => {
  const set: Any = { rally: { speakers: { 2: 'gone' } } },
    html = Calls.settingsHtml(set, [{ id: 'a', label: '<img src=x onerror=alert(1)>' }]);
  assert.ok(!html.includes('<img'));
  assert.match(html, /not connected now/);
  assert.ok(Calls.change(set, { dataset: { rallySpeaker: '2' }, value: '' }));
  assert.ok(Calls.change(set, { dataset: { rallyPrefix: '' }, value: 'always' }));
  assert.ok(Calls.change(set, { dataset: { rallyQuiet: '' }, checked: false }));
  assert.deepEqual(set.rally, {
    prefix: 'always',
    quiet: false,
    interrupt: true,
    soonMin: 3,
    startMin: 10,
    closeSec: 0.2,
    stillSec: 4,
    speakers: {}
  });
  assert.ok(Calls.change(set, { dataset: { rallyInterrupt: '' }, checked: false }));
  assert.ok(Calls.change(set, { dataset: { rallyNum: 'soonMin' }, value: '99' }));
  assert.deepEqual([set.rally.interrupt, set.rally.soonMin], [false, 30]);
  assert.equal(Calls.change(set, { dataset: {} }), false);
});
export type {};

test('the choice behind the preset cards of the Commentary Booth has every preset that a card can choose', () => {
  const names = [...Booth.presetOptionsHtml().matchAll(/<option>([^<]+)<\/option>/g)].map((m: RegExpMatchArray) => m[1]);
  assert.deepEqual(names, ['Quiet club night', 'Full commentary', 'Stage-side only']);
  assert.match(require('./source.cjs').code('renderer/audiostudio.js'), /id="au-profile">\$\{AudioBooth\.presetOptionsHtml\(\)\}</);
});

test('silent for the lights: calls about two cars or two classes both wait; the newest about the same one stays', () => {
  const { c, box, said, words } = desk('countdown');
  c.look();
  for (const cls of ['Group B', '80s & 90s', 'Group B']) c.say('rclassleader', { class: cls, driver: 'X', no: 1 });
  c.say('rlate', { no: 4, driver: 'A' });
  c.say('rlate', { no: 9, driver: 'B' });
  c.say('rleader', { driver: 'First', no: 1 });
  c.say('rleader', { driver: 'Second', no: 2 });
  assert.equal(said.length, 0);
  const waits = c.waiting().map((x: Any) => x.id).sort(); // prettier-ignore
  assert.deepEqual(waits, ['rclassleader', 'rclassleader', 'rlate', 'rlate', 'rleader']);
  box.frame = { ...box.frame, at: { ...box.frame.at, us: box.frame.at.us + 3e6 } };
  calm(box);
  c.look();
  assert.ok(words().some((x: string) => x.includes('Second')) && !words().some((x: string) => x.includes('First')), words().join(' / '));
});

test('Call again by hand: the sentence and the recording of the set, on the speaker of the stage, also when the call is off or was just said', () => {
  const set = Sound.profile(Sound.defaultSet(), 'Full commentary');
  set.sink = 'hall';
  set.rally = { speakers: { 4: 'beside-4' }, prefix: 'never' };
  set.calls.rcallagain = { on: false, cooldown: 600, lines: [{ text: 'Hurry up, car {no}', file: '' }] };
  const { c, box, said } = desk('called', set);
  calm(box);
  const on = box.frame.stages[3].run.entryId;
  assert.ok(c.again(4, on, 'fallback'));
  assert.ok(c.again(4, on, 'fallback'));
  assert.deepEqual(said, Array(2).fill(['rcallagain', 'Hurry up, car 12', 'beside-4']));
  assert.equal(set.calls.rcallagain.on, false, 'the set itself is not changed');
  // (a car that is not on the desk any more, and a set without a sentence: the words of the desk)
  c.again(4, 'e1', 'Car 1 to stage 4');
  assert.deepEqual(said.at(-1)!.slice(1), ['Car 1 to stage 4', 'beside-4']);
  set.calls.rcallagain.lines = [];
  c.again(4, on, 'Car 12 to stage 4');
  assert.deepEqual(said.at(-1)!.slice(1), ['Car 12 to stage 4', 'beside-4']);
});

test('Call again waits for the lights of another stage and is said after them, though that call is off', () => {
  const set = Sound.profile(Sound.defaultSet(), 'Full commentary');
  set.calls.rcallagain = { on: false, lines: [{ text: 'Again, car {no}', file: '' }] };
  set.rally = { prefix: 'never' };
  const { c, box, words } = desk('countdown', set),
    s = box.frame.stages.find((x: Any) => x.run && x.state !== 'Countdown');
  c.look();
  c.again(s.stage, s.run.entryId, 'fallback');
  assert.deepEqual(words(), []);
  box.frame = { ...box.frame, at: { ...box.frame.at, us: box.frame.at.us + 3e6 } };
  calm(box);
  c.look();
  assert.ok(words().includes('Again, car ' + box.frame.cars[s.run.entryId].no), words().join(' / '));
});

// ---- the calls of December 2026 ----
const MIN = 60000;
// the next look of a desk, after a change
function step(d: ReturnType<typeof desk>, change: (f: Any) => void, ms = 1000): string[] {
  d.said.length = 0;
  const next = structuredClone(d.box.frame),
    at = { us: next.at.us + ms * 1000, wall: next.at.wall + ms };
  next.at = { ...at };
  change(next);
  // (as RallyFrame does: without a change it is the same object with a new clock)
  if (JSON.stringify({ ...next, at: 0 }) === JSON.stringify({ ...d.box.frame, at: 0 })) d.box.frame.at = next.at;
  else d.box.frame = next;
  d.c.look();
  return d.said.map(x => x[0] + ': ' + x[1]);
}
const start = (moment = 'now') => {
  const d = desk(moment, { ...Sound.profile(Sound.defaultSet(), 'Quiet club night'), rally: { prefix: 'never' } });
  calm(d.box);
  d.c.look();
  d.c.look();
  d.said.length = 0;
  return d;
};
const ids = (l: string[]) => l.map(x => x.split(':')[0]);

test('every call can be told by something, and has two sentences to choose from', () => {
  const code = ['renderer/rallycalls.js', 'renderer/hall/hallcontrol.js', 'renderer/practice/practicerun.js'].map(f => require('./source.cjs').code(f)).join('\n').split('// ---- the sample rally')[0] + require('./source.cjs').code('renderer/practice/practicerun.js'); // prettier-ignore
  for (const c of Calls.CALLS) {
    assert.ok((code.match(new RegExp(`'${c.id}'`, 'g')) || []).length >= 1, c.id);
    assert.ok(c.lines.length >= 2 || c.id === 'rstandings', c.id);
    assert.ok([1, 2, 3, 4].includes(c.rank), c.id);
  }
  for (const [id, like] of Object.entries(Announcer.LIKE)) assert.ok(Calls.IDS.has(id) && Calls.IDS.has(like as string), id);
});

test('the start: a jump start that costs time, the start beam, no green, the first car, and a car that stands still', () => {
  const d = start(),
    { c, box, said } = d;
  c.hear([{ kind: 'jumpStart', stage: 4, entryId: 'e12', ledTo: 'penalty', sec: 5 }]);
  c.hear([{ kind: 'jumpStart', stage: 4, entryId: 'e12', ledTo: 'restart' }]);
  c.hear([{ kind: 'beamHeld', stage: 4, entryId: 'e12' }]);
  c.hear([{ kind: 'noGreen', stage: 4, entryId: 'e12' }]);
  assert.deepEqual(said.map((x: Any) => x[1]), ['A jump start by Sanne de Vries. That costs 5 seconds.', 'Jump start, car 12.', 'Something is in the start beam. Please check it.', 'The start lights did not work. Please wait.']); // prettier-ignore
  said.length = 0;
  c.hear([{ kind: 'green', stage: 4, entryId: 'e12' }]);
  assert.equal(said.length, 0, 'the rally has been going for a while');
  const e = start();
  e.box.frame.event.runs = 0;
  e.box.frame.stages.forEach((s: Any) => s.stage !== 4 && ((s.state = 'Idle'), (s.run = null)));
  e.c.hear([{ kind: 'green', stage: 4, entryId: 'e12' }]);
  e.c.hear([{ kind: 'green', stage: 4, entryId: 'e12' }]);
  assert.deepEqual(
    e.said.map((x: Any) => x[0]),
    ['rfirstcar'],
    'once'
  );
  // the sensor has not seen the car leave: after four seconds, once
  const run = box.frame.stages[3].run,
    stand = (f: Any) => ((f.stages[3].state = 'Running'), (f.stages[3].run.waits = true));
  assert.ok(run.clock.startUs);
  const at = (sec: number) => step(d, f => (stand(f), (f.stages[3].run.clock.startUs = f.at.us - sec * 1e6)));
  assert.deepEqual([ids(at(2)), ids(at(5)), ids(at(6))], [[], ['rnodepart'], []]);
  assert.deepEqual(ids(step(d, f => ((f.stages[3].run.attempt += 1), stand(f)))), ['rnodepart'], 'another attempt');
});

test('a finish: the first time on a stage, a class record, so close', () => {
  const one = (news: Any[], more: Any) => {
    const d = start('finish');
    Object.assign(d.box.frame.stages[1].run.result, { pb: false, record: false, classRecord: false }, more);
    if (more.of === 1) for (const [k, row] of Object.entries(d.box.frame.cells) as Any[]) if (k !== 'e7') row[1] = null;
    d.c.hear(news);
    return d.words();
  };
  const fin = { kind: 'finished', stage: 2, entryId: 'e7', us: 26310000, pos: 2, classPos: 2, gapUs: 150000 };
  assert.deepEqual(one([fin, { kind: 'fastestOnStage', stage: 2, entryId: 'e7' }], { of: 1 }), [
    'Lotte Visser sets the first time: 26.31.'
  ]);
  assert.deepEqual(one([fin, { kind: 'fastestOnStage', stage: 2, entryId: 'e7' }], { of: 2 }), [
    'Lotte Visser is fastest on this stage: 26.31!'
  ]);
  assert.deepEqual(one([fin], { of: 5, classRecord: true }), ['A new record in 80s & 90s: Lotte Visser, 26.31!']);
  assert.deepEqual(one([fin], { of: 5 }), ['So close! Lotte Visser is just 0.2 seconds off the best time.']);
  assert.deepEqual(one([{ ...fin, gapUs: 250000 }], { of: 5 }), ['Lotte Visser: 26.31, place 2.']);
});

test('the Director: a penalty with its reason, one that is taken away, a corrected time; an old line that comes back in the feed is no news', () => {
  const d = start(),
    wall = () => d.box.frame.at.wall,
    line = (kind: string, more: Any = {}) => ({
      id: kind + Math.floor(wall()),
      wall: wall(),
      stage: 2,
      entryId: 'e7',
      kind,
      us: null,
      text: '',
      ...more
    });
  assert.deepEqual(
    step(d, f => f.feed.unshift(line('penalty', { cost: { us: 10e6, why: 'Late to the line' } }))),
    ['rpenalty: 10 seconds penalty for Lotte Visser: Late to the line.']
  );
  assert.deepEqual(
    step(d, f => f.feed.unshift(line('penaltyOff'))),
    ['rpenaltyoff: The penalty of Lotte Visser is taken away.']
  );
  assert.deepEqual(
    step(d, f => ((f.cells.e7[1] = { ...f.cells.e7[1], us: 27100000 }), f.feed.unshift(line('edit')))),
    ['rcorrected: Correction for car 7, Lotte Visser: 27.10.']
  );
  assert.deepEqual(
    step(d, f => f.feed.push(line('penalty', { id: 'old', wall: wall() - 9e6, cost: { us: 5e6, why: 'x' } }))),
    []
  );
  assert.deepEqual(
    step(d, f => f.feed.unshift(line('penalty', { id: 'bonus' }))),
    [],
    'a bonus costs nothing'
  );
});

test('the plan: a slot that is almost over, a break and its end, halfway, a stage that is done or open again, before the start', () => {
  const d = start(),
    to = (at: number) => (f: Any) => (f.at.wall = at);
  const end = d.box.frame.slot.endWall;
  step(d, to(end - 3.5 * MIN));
  assert.deepEqual(step(d, to(end - 2.9 * MIN)), ['rslotsoon: 3 minutes left in this slot.']);
  assert.deepEqual(step(d, to(end - 2.8 * MIN)), []);
  const next = end + 20 * MIN,
    idle = (f: Any) => (
      (f.slot.pause = { min: 15, name: 'Pizza' }),
      (f.slot.nextWall = next),
      f.stages.forEach((s: Any) => ((s.state = 'Idle'), (s.next = [])))
    );
  assert.match(step(d, idle).join(), /^rbreak: Time for a break\. We go on at \d{1,2}:\d\d\.$/);
  assert.deepEqual(
    step(d, () => {}),
    [],
    'once'
  );
  step(d, to(next - 4 * MIN));
  assert.deepEqual(step(d, to(next - 2.9 * MIN)), ['rbreakover: The break is almost over. 3 minutes to go.']);
  const e = start();
  step(e, f => ((f.event.runsOf = 100), (f.event.runs = 49)));
  assert.deepEqual(ids(step(e, f => (f.event.runs = 50))), ['rhalf']);
  assert.deepEqual(ids(step(e, f => (f.stages[0].runs = f.stages[0].of))), ['rstagedone']);
  step(e, f => (f.stages[4].state = 'Closed'));
  assert.deepEqual(
    step(e, f => (f.stages[4].state = 'Idle')),
    ['rreopened: Stage 5, Harbour Sprint, is open again.']
  );
  const g = start();
  step(g, f => ((f.event.startWall = null), (f.slot.n = 1), (f.slot.startWall = f.at.wall + 11 * MIN)));
  assert.deepEqual(
    step(g, () => {}, MIN),
    ['rsoon: The rally starts in 10 minutes.']
  );
  g.c.hear([{ kind: 'notCalled', stage: 2, entryIds: ['e7', 'e15'] }]);
  assert.deepEqual(
    g.said.slice(1).map((x: Any) => x[1]),
    ['Lotte Visser still has to run stage 2.', 'Daan Vos still has to run stage 2.']
  );
});

test('on the way to the best time, into the first three, the marshal lets a car go on, a sensor that keeps switching', () => {
  const d = start();
  const pace = (f: Any) => {
    const s = f.stages[3];
    s.best = { us: 40e6, entryId: 'e7' };
    s.run.projected = { ...s.run.projected, pos: 1 };
    s.run.points.forEach((p: Any, i: number, l: Any[]) => (p.state = i < l.length - 1 ? 'done' : 'run'));
    s.change = { ...s.change, n: s.change.n + 1, kind: 'split' };
  };
  assert.deepEqual(step(d, pace), ['ronpace: Sanne de Vries is on the way to the best time!']);
  const row = d.box.frame.standings.overall.find((r: Any) => r.pos > 3 && !r.block);
  assert.match(
    step(d, f => (f.standings.overall.find((r: Any) => r.entryId === row.entryId).pos = 3)).join(),
    /^rtopthree: .+ moves up to third place\.$/
  );
  step(d, f => ((f.stages[3].state = 'Running'), (f.stages[3].held = true)));
  assert.deepEqual(
    step(d, f => (f.stages[3].held = false)),
    ['rmarshalgo: You can go on, Sanne de Vries.']
  );
  d.said.length = 0;
  d.c.hear([{ kind: 'noisySensor', stage: 4 }]);
  assert.deepEqual(d.words(), ['A sensor on stage 4 keeps switching. Please check it.']);
});

test('the final results: the Power Stage, the awards and the championship; its last round has a champion', () => {
  const final = (round: number) => {
    const d = start('provisional'),
      id = d.box.frame.event.id;
    d.said.length = 0;
    d.box.frame = structuredClone(Sample.frame('final').frame);
    const f = d.box.frame;
    f.event.id = id;
    f.event.powerStage = 5;
    f.awards = [{ id: 'a', label: 'Best newcomer', rule: 'lowestTotal', winners: [{ entryId: 'e7' }, { entryId: 'e15' }], second: null, done: 5 }, { id: 'b', label: 'Nobody', rule: 'lowestTotal', winners: [], second: null, done: 0 }]; // prettier-ignore
    f.champ = {
      name: 'Winter',
      round,
      rounds: 4,
      bestN: 3,
      bonus: [],
      classes: {},
      drivers: [{ id: 'x', name: 'Lotte Visser', pos: 1, move: 0, add: 25, total: 1, gap: 0 }]
    };
    d.c.look();
    return d.said.filter((x: Any) => ['rpowerstage', 'raward', 'rchamp', 'rchampwinner'].includes(x[0])).map((x: Any) => x[1]);
  };
  const a = final(3);
  assert.match(a[0], /wins the Power Stage!$/);
  assert.deepEqual(a.slice(1), [
    'Best newcomer: Lotte Visser and Daan Vos.',
    'After round 3, Lotte Visser leads the championship with 1 point.'
  ]);
  assert.equal(final(4).pop(), 'Lotte Visser is the champion!');
});

// the queue: a voice that speaks until the test says it is done
function voice() {
  const said: string[] = [],
    end: (() => void)[] = [];
  Sound.stop();
  Sound.state.backend = { stop() {}, speak(t: string, _o: Any, done: () => void) { said.push(t); end.push(done); } }; // prettier-ignore
  const set: Any = Sound.defaultSet();
  const say = (id: string, vars: Any = {}) => Sound.say(set, id, vars, () => 0);
  return { said, set, say, done: () => end.pop()!(), all: () => { while (end.length) end.shift()!(); } }; // prettier-ignore
}
const CAR = (n: number) => ({ no: n, driver: 'D' + n, stage: n, time: '26.31', position: 4 });

test('the queue: five cars that are called at once are all said, and news that stays true waits for them', () => {
  const v = voice();
  v.say('rslot', { slot: 2, groups: 'x' });
  v.say('rleader', CAR(8));
  v.say('rleader', CAR(9));
  for (const n of [1, 2, 3, 4, 5]) v.say('rcall', CAR(n));
  for (const n of [1, 2, 3, 4, 5, 6]) v.say('rtime', CAR(n));
  v.all();
  assert.deepEqual(v.said.slice(1, 6), [1, 2, 3, 4, 5].map(n => `Car ${n}, D${n}, to stage ${n}.`)); // prettier-ignore
  assert.deepEqual(v.said.filter(x => /leads/.test(x)), ['D9 leads the rally!'], 'there is one leader'); // prettier-ignore
  assert.ok(v.said.filter(x => /place 4/.test(x)).length < 6, 'extras make way');
  Sound.stop();
  Sound.state.backend = null;
});
test('the queue: an urgent call cuts off an extra, never one that must be heard; with the setting off it waits', () => {
  const v = voice();
  v.say('rtime', CAR(1));
  v.say('rjump', CAR(2));
  assert.equal(v.said[1], 'Jump start, car 2.');
  v.say('rmaxwarn', { ...CAR(3), seconds: 10 });
  assert.equal(v.said.length, 2, 'an urgent one does not cut off another');
  v.all();
  v.say('rpenalty', { ...CAR(1), seconds: 5, reason: 'x' });
  v.say('rjump', CAR(4));
  assert.match(v.said.at(-1)!, /^5 seconds penalty/);
  v.all();
  v.set.rally = { interrupt: false };
  v.say('rtime', CAR(1));
  v.say('rjump', CAR(5));
  assert.match(v.said.at(-1)!, /place 4/);
  v.all();
  assert.equal(v.said.at(-1), 'Jump start, car 5.');
  // a car that has left is not called any more
  v.say('rpenalty', { ...CAR(1), seconds: 5, reason: 'x' });
  v.say('rcall', CAR(6));
  v.say('rcall', CAR(7));
  Sound.drop(['rcall'], 6, 6);
  v.all();
  assert.equal(v.said.at(-1), 'Car 7, D7, to stage 7.');
  assert.ok(!v.said.some(x => /D6/.test(x)));
  Sound.stop();
  Sound.state.backend = null;
});

test('a set of before: ready-made sentences become those of now, own ones and recordings stay, what was off stays off', () => {
  const line = (text: string, more: Any = {}) => ({ text, file: '', ...more }),
    old = { name: 'Club', calls: {
      rjump: { on: true, cooldown: 7, lines: [line('Jump start, car {no}.')] },
      rrecord: { on: false, lines: [line('A new stage record! {driver}, {time}.')] },
      rpb: { on: true, lines: [line('{driver}, {time}, a personal best.'), line('Wow, {driver}!')] },
      rdone: { on: true, lines: [line('All stages are run. The results are provisional.', { file: 'data:audio/wav;base64,AA' })] },
      rclosed: { on: true, lines: [] }
    } }, // prettier-ignore
    d = Sound.normalize(old),
    texts = (id: string) => d.calls[id].lines.map((l: Any) => l.text);
  assert.deepEqual(
    [texts('rjump'), d.calls.rjump.cooldown],
    [['Jump start, car {no}.', 'Too early, {driver}!', 'That was a jump start by {driver}.'], 7]
  );
  assert.deepEqual([d.calls.rrecord.on, texts('rrecord').length, d.calls.rclassrecord.on], [false, 3, false]);
  assert.deepEqual([texts('rpb').length, texts('rdone').length, texts('rclosed').length], [2, 1, 0]);
  // once: a sentence of before that somebody puts back stays
  d.calls.rjump.lines = [line('Jump start, car {no}.')];
  assert.equal(Sound.normalize(d).calls.rjump.lines.length, 1);
});

// ---- with the real engine of the hall: its frames, its notices and its clock ----
const H = require('../renderer/rally/hall.js'),
  Frames = require('../renderer/rallyframe.js'),
  W = require('./fixtures/rally/winter-event.ts');
const SEC = 1e6;
function hall(at = '19:00', change: Any = (e: Any) => e, rulebook: Any = null, state?: Any) {
  const wall = W.at(at),
    event = change({ ...W.event('now'), state: 'checkin', slot: 0, stages: W.STAGES.map((s: Any) => ({ ...s, lightsBy: 'none' })) }),
    b: Any = { now: state ? state.nowUs : 0, said: [] };
  b.hall = H.create(
    state ? { event: state.event, rulebook, nowUs: state.nowUs, runs: state.runs, state } : { event, rulebook, nowUs: 0, wall }
  );
  const frames = Frames.create({ hall: b.hall }),
    set = Sound.profile(Sound.defaultSet(), 'Quiet club night');
  b.frame = () => frames.frame(b.now);
  b.c = Calls.create({ frame: b.frame, set, say(s: Any, id: string, v: Any) { const w = Sound.choose(s, id, v, () => 0, null); if (w) b.said.push(id + ': ' + w.text); return w; } }); // prettier-ignore
  const ctx = () => ({ nowUs: b.now, wall: wall + b.now / 1000, by: 'Desk' });
  const keep = (r: Any) => {
    assert.ok(!r.error, r.error);
    if (r.notices.length) b.c.hear(r.notices);
    b.c.look();
  };
  b.cmd = (s: number, n: string, a: Any = {}) => keep(b.hall.command(s, n, a, ctx()));
  b.wait = (sec: number) => { for (let i = 0; i < sec; i++) (b.now += SEC), keep(b.hall.tick(b.now)); }; // prettier-ignore
  b.cross = (s: number, role = 'lap', more: Any = {}) => keep(b.hall.crossing({ stage: s, role, tUs: b.now, source: 'board:A', ...more }));
  b.only = (...l: string[]) => b.said.filter((x: string) => l.includes(x.split(':')[0]));
  b.green = (s: number, id: string, more: Any = {}) => {
    b.cmd(s, 'call', { entryId: id, ...more });
    b.cmd(s, 'arm', more);
    b.cmd(s, 'start', more);
    for (let n = 0; n < 30 && b.hall.desk(s, more.lane).data.state === 'Countdown'; n++) b.wait(1);
    assert.equal(b.hall.desk(s, more.lane).data.state, 'Running');
  };
  b.run = (s: number, id: string) => {
    b.green(s, id);
    b.now += 2e5;
    b.cross(s);
    for (let k = 0; k < 12 && b.hall.desk(s).data.state === 'Running'; k++) (b.wait(9), b.cross(s));
    b.cmd(s, 'accept');
  };
  b.c.look();
  return b;
}

test('the real hall: what only the clock brings is said, once, while nothing else changes', () => {
  const a = hall('18:40');
  a.wait(25 * 60);
  assert.deepEqual(a.only('rsoon'), ['rsoon: The rally starts in 10 minutes.']);
  const b = hall();
  b.cmd(1, 'call', { entryId: 'e7' });
  b.wait(Math.round((b.frame().slot.endWall - b.frame().at.wall) / 1000) + 60);
  assert.deepEqual(b.only('rslotsoon'), ['rslotsoon: 3 minutes left in this slot.']);
});
test('the real hall: a car that stands still after the green is told once, where the sensor saw a car leave before', () => {
  const b = hall();
  b.green(1, 'e7');
  b.wait(20);
  assert.deepEqual(b.only('rnodepart'), [], 'nobody knows yet whether this stage sees a car leave');
  const c = hall();
  c.run(1, 'e7');
  c.said.length = 0;
  c.green(1, 'e1');
  c.wait(3);
  assert.deepEqual(c.only('rnodepart'), []);
  c.wait(25);
  assert.equal(c.only('rnodepart').length, 1);
});
test('two cars at once that stand still: each is told once', () => {
  const d = start();
  const lanes = (f: Any) => {
    const s = f.stages[3];
    s.lanes = [1, 2].map(lane => ({ ...structuredClone({ ...s, lanes: undefined }), lane, state: 'Running' }));
    s.lanes[1].run.entryId = 'e7';
    s.lanes.forEach((x: Any) => ((x.run.waits = true), (x.run.clock.startUs = f.at.us - 1e6)));
  };
  step(d, lanes);
  const all = [1, 2, 3, 4, 5, 6, 7].flatMap(() => step(d, () => {}));
  assert.equal(all.filter(x => x.startsWith('rnodepart')).length, 2);
});
test('no green is said during its own countdown, and that countdown keeps nobody silent', () => {
  const d = start(),
    wait = (f: Any) => ((f.stages[3].state = 'Countdown'), (f.stages[3].run.attempt = 1), atLine(f));
  step(d, wait);
  d.said.length = 0;
  d.c.hear([{ kind: 'called', stage: 3, entryId: 'e19' }]);
  assert.deepEqual(d.words(), [], 'the lights count down');
  d.c.hear([{ kind: 'noGreen', stage: 4, entryId: 'e12' }]);
  assert.deepEqual(
    d.said.map((x: Any) => x[0]),
    ['rnogreen']
  );
  assert.ok(ids(step(d, () => {})).includes('rcall'), 'what waited is said now');
  step(d, f => (f.stages[3].state = 'Ready'));
  d.said.length = 0;
  step(d, wait);
  d.c.hear([{ kind: 'called', stage: 3, entryId: 'e19' }]);
  assert.deepEqual(d.words(), [], 'the next countdown does');
});
test('what waits for the lights: every car of its kind, and a car to the line however long it takes; a moment that is over is not said', () => {
  const d = desk('countdown', { ...Sound.profile(Sound.defaultSet(), 'Quiet club night'), rally: { prefix: 'never' } });
  d.c.look();
  d.c.hear([{ kind: 'notCalled', stage: 2, entryIds: ['e7', 'e15'] }, { kind: 'called', stage: 3, entryId: 'e19' }, { kind: 'beamHeld', stage: 5, entryId: 'e3' }]); // prettier-ignore
  assert.deepEqual(d.words(), []);
  const l = step(
    d,
    f => {
      f.stages.forEach((s: Any) => s.state === 'Countdown' && (s.state = 'Running'));
      atLine(f);
    },
    30000
  );
  assert.equal(l.filter(x => x.startsWith('rnotrun')).length, 2);
  assert.ok(ids(l).includes('rcall') && !ids(l).includes('rbeamheld'));
});
test('the real hall: late to the line is said when it is given, and taking it back is said too', () => {
  const b = hall();
  b.cmd(1, 'call', { entryId: 'e7' });
  for (let n = 0; n < 900 && !b.hall.desk(1).data.lateOffer; n++) b.wait(1);
  b.cmd(1, 'lateToLine');
  assert.deepEqual(b.only('rpenalty'), ['rpenalty: 10 seconds penalty for Lotte Visser: Late to the line.']);
  b.cmd(1, 'arm');
  b.cmd(1, 'start');
  for (let n = 0; n < 30 && b.hall.desk(1).data.state === 'Countdown'; n++) b.wait(1);
  b.now += 2e5;
  b.cross(1);
  for (let k = 0; k < 12 && b.hall.desk(1).data.state === 'Running'; k++) (b.wait(9), b.cross(1));
  b.cmd(1, 'accept');
  b.wait(3);
  assert.equal(b.only('rpenalty').length, 1, 'not again when the result comes');
  // undone: the line leaves the feed
  const d = start(),
    line = {
      id: 'p',
      wall: d.box.frame.at.wall,
      stage: 2,
      entryId: 'e7',
      kind: 'penalty',
      us: null,
      text: '',
      cost: { us: 5e6, why: 'x' }
    };
  step(d, f => f.feed.unshift(line));
  assert.deepEqual(
    step(d, f => f.feed.shift()),
    ['rpenaltyoff: The penalty of Lotte Visser is taken away.']
  );
});
test('the start beam that is crossed again and again is one call', () => {
  const d = start(),
    held = () => d.c.hear([{ kind: 'beamHeld', stage: 4, entryId: 'e12' }]);
  held();
  for (let i = 0; i < 20; i++) (step(d, () => {}), held(), assert.equal(d.said.length, 0));
  step(d, () => {}, 11000);
  held();
  assert.equal(d.said.length, 1);
});
test('the real hall: a car that was left behind is told once, also after the app was opened again', () => {
  const b = hall();
  const snap = { ...b.hall.snapshot(), toldLeft: ['1|e7'] },
    again = H.create({ event: snap.event, rulebook: null, nowUs: snap.nowUs, runs: snap.runs, state: snap });
  assert.deepEqual(again.snapshot().toldLeft, ['1|e7']);
  assert.ok(!('toldLeft' in b.hall.snapshot()));
});
test('a break: told once, not again after opening the app, and also when the next slot starts by itself', () => {
  const idle = (f: Any, end: number) => ((f.slot.pause = { min: 15, name: '' }), (f.slot.nextWall = end), f.stages.forEach((s: Any) => ((s.state = 'Idle'), (s.next = [])))); // prettier-ignore
  const d = desk('now', { ...Sound.profile(Sound.defaultSet(), 'Quiet club night'), rally: { prefix: 'never' } });
  calm(d.box);
  const end = d.box.frame.at.wall + 10 * MIN;
  d.box.frame = structuredClone(d.box.frame);
  idle(d.box.frame, end);
  d.c.look();
  assert.deepEqual(
    step(d, () => {}),
    []
  );
  assert.deepEqual(ids(step(d, f => (f.at.wall = end - 2.9 * MIN))), ['rbreakover']);
  const e = start();
  step(e, f => (f.slot.pause = { min: 15, name: '' }));
  assert.deepEqual(ids(step(e, f => { f.slot = { ...f.slot, n: f.slot.n + 1, startWall: f.at.wall + 20 * MIN, endWall: f.at.wall + 50 * MIN }; delete f.slot.pause; f.stages.forEach((s: Any) => (s.state = 'Idle')); })).filter(x => x === 'rbreak'), ['rbreak']); // prettier-ignore
});
test('the first time on a stage is one after a car that did not come in, too', () => {
  const d = start('finish');
  Object.assign(d.box.frame.stages[1].run.result, { pb: false, record: false, classRecord: false, of: 2 });
  for (const row of Object.values(d.box.frame.cells) as Any[]) row[1] = { ...row[1], status: 'DNF', us: null };
  d.c.hear([
    { kind: 'finished', stage: 2, entryId: 'e7', us: 26310000, pos: 1 },
    { kind: 'fastestOnStage', stage: 2, entryId: 'e7' }
  ]);
  assert.deepEqual(d.words(), ['Lotte Visser sets the first time: 26.31.']);
});
test('a championship per class: the leader of each class', () => {
  const d = start('provisional'),
    row = (name: string) => ({ id: name, name, pos: 1, move: 0, add: 25, total: 50, gap: 0 }),
    id = d.box.frame.event.id;
  d.box.frame = structuredClone(Sample.frame('final').frame);
  const f = d.box.frame,
    [a, b] = f.classes;
  f.event.id = id;
  f.champ = {
    name: 'Winter',
    round: 2,
    rounds: 4,
    bestN: 3,
    bonus: [],
    drivers: [],
    classes: { [a.id]: [row('Kim')], [b.id]: [row('Jo')] }
  };
  d.c.look();
  assert.deepEqual(d.said.filter((x: Any) => x[0] === 'rchamp').map((x: Any) => x[1]), [`${a.name}: After round 2, Kim leads the championship with 50 points.`, `${b.name}: After round 2, Jo leads the championship with 50 points.`]); // prettier-ignore
});

test('the real hall: a car that was called while lights counted down, and is taken off or at the line by then, is not called any more', () => {
  for (const [then, said] of [
    ['skip', 0],
    ['arm', 0],
    ['', 1]
  ] as const) {
    const b = hall();
    b.cmd(2, 'call', {
      entryId: b.hall
        .event()
        .entries.find((e: Any) => e.groupId === b.hall.event().groups.find((g: Any) => g.name === 'C' || g.id === 'C').id).entryId
    });
    b.cmd(2, 'arm');
    b.cmd(2, 'start');
    assert.equal(b.hall.desk(2).data.state, 'Countdown');
    b.said.length = 0;
    b.cmd(1, 'call', { entryId: 'e7' });
    if (then) b.cmd(1, then);
    for (let n = 0; n < 30 && b.hall.desk(2).data.state === 'Countdown'; n++) b.wait(1);
    b.wait(1);
    assert.equal(b.only('rcall').length, said, then);
  }
});
test('what waited for the lights and is over: a car that has left is not told that it is green; the max time has the seconds of now', () => {
  const d = start(),
    lights = (on: boolean) => (f: Any) => (f.stages[0].state = on ? 'Countdown' : 'Idle');
  step(
    d,
    f => ((f.stages[3].state = 'Running'), (f.stages[3].run.waits = true), (f.stages[3].run.clock.startUs = f.at.us - 3e6), lights(true)(f))
  );
  assert.deepEqual(ids(step(d, () => {}, 2000)), [], 'it waits');
  assert.deepEqual(
    d.c.waiting().map((x: Any) => x.id),
    ['rnodepart']
  );
  assert.ok(!ids(step(d, f => (delete f.stages[3].run.waits, lights(false)(f)))).includes('rnodepart'));
  const left = (f: Any, sec: number) => (f.stages[3].run.clock.startUs = f.at.us + sec * 1e6 - f.stages[3].maxUs);
  step(d, f => (lights(true)(f), left(f, 20)));
  d.c.hear([{ kind: 'maxTimeWarning', stage: 4, entryId: 'e12' }]);
  const l = step(d, lights(false), 8000).filter(x => x.startsWith('rmaxwarn'));
  assert.match(l.join(), /12 seconds/);
});
test('after a gap between two looks the minutes are those that are left', () => {
  const d = start(),
    end = d.box.frame.slot.endWall;
  step(d, f => (f.at.wall = end - 5 * MIN));
  assert.deepEqual(
    step(d, f => (f.at.wall = end - MIN)),
    ['rslotsoon: 1 minute left in this slot.']
  );
});
test('the app is opened again in a break, with the hall already in the next slot: the end of the break is still told', () => {
  for (const rested of [true, undefined]) {
    const d = desk('now', { ...Sound.profile(Sound.defaultSet(), 'Quiet club night'), rally: { prefix: 'never' } });
    calm(d.box);
    d.box.frame = structuredClone(d.box.frame);
    const f = d.box.frame,
      from = f.at.wall + 10 * MIN;
    f.stages.forEach((s: Any) => (s.state = 'Idle'));
    Object.assign(f.slot, { startWall: from, endWall: from + 30 * MIN, rested });
    d.c.look();
    assert.deepEqual(ids(step(d, g => (g.at.wall = from - 2.9 * MIN))), rested ? ['rbreakover'] : [], String(rested));
  }
});
