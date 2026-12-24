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
  assert.deepEqual(words().filter((x: string) => !/get ready/.test(x)), ['Car 15, Daan Vos, to the line of stage 3, Twin Ridge.', 'Stage 4. Jump start, car 12.']); // prettier-ignore
  box.frame.stages.forEach((s: Any) => s.stage !== 4 && (s.state = 'Idle'));
  c.hear([{ kind: 'jumpStart', stage: 4, entryId: 'e12' }]);
  assert.equal(words().pop(), 'Jump start, car 12.', 'one stage at work: no stage in front');
});

test('a finish is one call: the best news of it, or the next one down when that is off', () => {
  const news = [{ kind: 'finished', stage: 2, entryId: 'e7', us: 26310000, pos: 2, classPos: 1, gapUs: 480000 }, { kind: 'fastestInClass', stage: 2, entryId: 'e7' }]; // prettier-ignore
  const a = desk('finish');
  calm(a.box);
  a.c.hear(news);
  assert.deepEqual(a.words(), ['Lotte Visser, 26.31, fastest in 80s & 90s.']);
  const set = Sound.profile(Sound.defaultSet(), 'Full commentary');
  set.calls.rclassbest.on = false;
  set.rally = { prefix: 'never' };
  const b = desk('finish', set);
  calm(b.box);
  b.box.frame.stages[1].run.result.pb = false;
  b.c.hear(news);
  assert.deepEqual(b.words(), ['Lotte Visser, 26.31, place 2.']);
});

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
  c.look();
  assert.deepEqual(words().filter((x: string) => !/get ready/.test(x)), ['Stage 4. Max time for car 12, Sanne de Vries.', 'Car 19, Sem Willems, to the line of stage 3, Twin Ridge.']); // prettier-ignore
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
  assert.deepEqual(Calls.clean(set.rally), { prefix: 'auto', quiet: true, speakers: { 4: 'beside-4' } });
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
  assert.equal(words().pop(), 'The timing of stage 1 and 2 is lost.');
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
  assert.match(words().join(' | '), /^Stage 4\. \S.*0\.1\d? seconds? slower\. \| Stage 5, Harbour Sprint, is closed\. \| Lotte Visser leads the rally, 0\.3 seconds ahead\.$/); // prettier-ignore
  said.length = 0;
  box.frame = structuredClone(Sample.frame('provisional').frame);
  box.frame.event.id = next.event.id;
  c.look();
  said.length = 0;
  box.frame = structuredClone(Sample.frame('final').frame);
  box.frame.event.id = next.event.id;
  c.look();
  assert.equal(words()[0], 'The results are final. Pieter Jansen wins Winter Stages – Club Night 3.');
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
  assert.deepEqual(set.rally, { prefix: 'always', quiet: false, speakers: {} });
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
