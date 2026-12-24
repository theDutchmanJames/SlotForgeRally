const assert = require('node:assert/strict');
const A = require('../renderer/announcer.js'),
  C = A.catalogue,
  S = require('../renderer/sound');
let count = 0;
function test(name: string, fn: () => void) {
  S.stop();
  S.resetCool();
  fn();
  count++;
  console.log('ok ' + name);
}
test('the calls are unique, and every ready-made sentence uses only values that its call has', () => {
  assert.equal(new Set(A.CALLS.map((c: SF.AnnouncerTestCall) => c.id)).size, A.CALLS.length);
  A.CALLS.forEach((c: SF.AnnouncerTestCall) =>
    c.lines!.forEach((t: string) => assert.deepEqual(C.inspect(t, c, A.SAMPLE), { unknown: [], missing: [] }))
  );
});
test('every value that the editor offers has words and an example, and a rally gives it', () => {
  const given = new Set(A.CALLS.flatMap((c: SF.AnnouncerTestCall) => C.variablesFor(c)));
  assert.deepEqual([...given].sort(), Object.keys(A.VARS).sort());
  assert.deepEqual(Object.keys(A.SAMPLE), Object.keys(A.VARS));
});
test('a set made for a lap race: its calls and settings stay as they were, through normalize and a preset', () => {
  const old = {
    id: 'old',
    name: 'Club',
    futureOption: 42,
    distances: '25, 50',
    fuelLow: 30,
    summaryMode: 'time',
    preDelay: 2.5,
    calls: {
      tyrenew: { on: false, lines: [{ text: 'Custom tyres!', file: 'data:audio/wav;base64,AA', only: { driver: 'a' } }] },
      winner: { on: true, cooldown: 9, lines: [{ text: '{driver} wins the race!' }] },
      rcall: { on: false, lines: [{ text: 'Over here' }] }
    }
  };
  const d = S.normalize(old),
    p = S.profile(old, 'Full commentary');
  for (const x of [d, p]) {
    for (const k of ['futureOption', 'distances', 'fuelLow', 'summaryMode', 'preDelay'] as const) assert.equal(x[k], old[k]);
    assert.deepEqual([x.calls.tyrenew, x.calls.winner], [old.calls.tyrenew, old.calls.winner]);
  }
  assert.deepEqual([d.calls.rcall.on, p.calls.rcall.on, p.calls.rcall.lines[0].text], [false, true, 'Over here']);
});
test('unsupported or missing values choose a valid fallback; a car without a team is no missing value', () => {
  const d = S.defaultSet();
  d.calls.rdnf.lines = [{ text: 'Bad {time}', only: { driver: 'a' } }, { text: 'Car {no}' }];
  assert.equal(S.choose(d, 'rdnf', { driver: 'Alex', no: 3 }, () => 0, { driverId: 'a' }).text, 'Car 3');
  d.calls.rdnf.lines = [{ text: '{driver} of {team}' }];
  assert.equal(S.choose(d, 'rdnf', { driver: 'Alex', team: '' }).text, 'Alex of');
  d.calls.rtime.lines = [{ text: 'Gap {gap}' }, { text: '{driver} is in' }];
  assert.equal(S.choose(d, 'rtime', { driver: 'Alex', gap: '' }, () => 0).text, 'Alex is in');
});
test('sound then speech completes in order; expired commentary cannot displace a call that waits', () => {
  const d = S.defaultSet(),
    played: string[] = [],
    pending: (() => void)[] = [];
  let clock = 0;
  S.state.now = () => clock;
  S.state.backend = {
    stop() {},
    file(_u: string, _o: unknown, done: () => void) {
      played.push('file');
      pending.push(done);
    },
    speak(t: string, _o: unknown, done: () => void) {
      played.push(t);
      pending.push(done);
    }
  };
  d.calls.rleader.lines = [{ text: '{driver}', file: 'data:audio/wav;base64,AA', mode: 'both' }];
  S.say(d, 'rleader', { driver: 'Alex' });
  assert.deepEqual(played, ['file']);
  pending.shift()!();
  assert.deepEqual(played, ['file', 'Alex']);
  S.say(d, 'rstagebest', { no: 4, driver: 'Sam', time: '26.31' });
  S.say(d, 'rmaxtime', { no: 5, driver: 'Alex' }, () => 0);
  clock = 20000;
  pending.shift()!();
  assert.match(played.at(-1)!, /Max time for car 5/);
  pending.shift()!();
  assert.equal(played.length, 3);
  assert.ok(S.diagnostics.some((x: { why: string }) => x.why === 'Expired while waiting'));
  S.state.now = () => Date.now();
});
test('the winners of the classes that wait are all said, in their order', () => {
  const d = S.defaultSet(),
    played: string[] = [],
    next: (() => void)[] = [];
  S.state.backend = {
    stop() {},
    speak(t: string, _o: unknown, done: () => void) {
      played.push(t);
      next.push(done);
    }
  };
  S.say(d, 'rfinal', { driver: 'Alex', event: 'Winter Stages' }, () => 0);
  for (const [k, n] of [
    ['Modern', 'Sam'],
    ['Classic', 'Kim'],
    ['Junior', 'Jo'],
    ['Open', 'Lee']
  ])
    S.say(d, 'rclasswinner', { class: k, driver: n }, () => 0);
  while (next.length) next.shift()!();
  assert.deepEqual(played, [
    'The results are final. Alex wins Winter Stages!',
    'The winner in Modern: Sam.',
    'The winner in Classic: Kim.',
    'The winner in Junior: Jo.',
    'The winner in Open: Lee.'
  ]);
});
S.stop();
console.log(`${count} audio redesign integration groups passed`);
