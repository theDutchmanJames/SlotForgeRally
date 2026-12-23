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
Calls.register(Announcer, Booth);
const first = () => 0; // (the first sentence of a call)
function desk(moment: string, set: Any = null, more: Any = {}) {
  const said: [string, string, string][] = [],
    box = { frame: structuredClone(Sample.frame(moment).frame) as Any };
  const full = Sound.profile(Sound.defaultSet('Test'), 'Full commentary');
  const c = Calls.create({ frame: () => box.frame, set: set || full, say: (s: Any, id: string, vars: Any) => { const w = Sound.choose(s, id, vars, first, null); if (w) said.push([id, w.text || 'file', s.sink || '']); return w; }, ...more }); // prettier-ignore
  return { c, said, box, words: () => said.map(x => x[1]) };
}
const calm = (box: Any) => box.frame.stages.forEach((s: Any) => s.state === 'Countdown' && (s.state = 'Idle')); // (stage 5 counts down at 20:43)

test('the rally calls come first in every Audio Set; those of a lap race stay for old sets', () => {
  assert.equal(Announcer.CALLS[0].id, 'rcall');
  const ids = Announcer.CALLS.map((c: Any) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.match(Announcer.CALLS.find((c: Any) => c.id === 'overtake').group, /^Lap race/);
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

test('the presets, also under the names of before; own sentences stay', () => {
  assert.deepEqual(
    Booth.PRESETS.map((p: Any) => p[0]),
    ['Quiet club night', 'Full commentary', 'Stage-side only']
  );
  const mine = Sound.defaultSet();
  mine.calls.rcall.lines = [{ text: 'Get over here, {driver}', file: '' }];
  const side = Sound.profile(mine, 'Stage-side only'),
    quiet = Sound.profile(mine, 'Club');
  assert.equal(side.calls.rcall.lines[0].text, 'Get over here, {driver}');
  assert.deepEqual(
    [side.calls.rleader.on, side.calls.rmaxwarn.on, quiet.calls.rleader.on, quiet.calls.rsplit.on],
    [false, true, true, false]
  );
  assert.equal(Sound.profile(mine, 'Full commentary').calls.rsplit.on, true);
  assert.equal(Booth.sampleRace([], {})[1].id, 'rcall');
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
