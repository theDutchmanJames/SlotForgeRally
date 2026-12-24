const A = require('../renderer/announcer.js');
const Sound = require('../renderer/sound.js');
let fails = 0;
const ok: (name: string, cond: unknown, detail?: unknown) => void = (name, cond) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) fails++;
};

// words and times
ok('fill: placeholders and tidy spaces', A.fill('{driver} takes {x} the lead!', { driver: 'Alex' }) === 'Alex takes the lead!');
ok('time spoken with two decimals', A.speakTime(5123) === '5.12' && A.speakTime(65120) === '1 minute 5.12');
ok(
  'a whole gap is spoken without decimals',
  A.speakGap(3000) === '3 seconds' &&
    A.speakGap(2960) === '3 seconds' &&
    A.speakGap(3040) === '3 seconds' &&
    A.speakGap(3200) === '3.2 seconds' &&
    A.speakGap(1000) === '1 second'
);

// the sound set: choosing a line and playing in turn
{
  const set = Sound.defaultSet('T');
  ok(
    'default set has every call, on or off as the list has it, with its sentences',
    Object.keys(set.calls).length === A.CALLS.length &&
      A.CALLS.every(
        (c: SF.AnnouncerTestCall) =>
          set.calls[c.id].on === c.defaultOn && set.calls[c.id].lines.length === c.lines!.length && c.lines!.length > 0
      )
  );
  ok(
    '...and nothing of a lap race',
    ['distances', 'lapsToGo', 'minutesToGo', 'closeGap', 'preDelay', 'fuelLow', 'summaryMode'].every(k => !(k in set))
  );
  const CAR = { no: 12, driver: 'Sam', stage: 3, stagename: 'Twin Ridge' };
  ok(
    'choose: text with placeholders',
    Sound.choose(set, 'rleader', { driver: 'Sam', gap: '0.8 seconds' }, () => 0).text === 'Sam leads the rally!'
  );
  ok(
    'choose: random variant',
    Sound.choose(set, 'rleader', { driver: 'Sam', gap: '0.8 seconds' }, () => 0.99).text === 'Sam takes the lead, 0.8 seconds ahead.'
  );
  set.calls.rleader.lines[0].file = 'data:audio/wav;base64,AAAA';
  ok('choose: a file wins over the text', Sound.choose(set, 'rleader', {}, () => 0).file === 'data:audio/wav;base64,AAAA');
  delete set.calls.rdone;
  ok(
    'a call missing from an older set uses its ready-made sentence',
    Sound.choose(set, 'rdone', {}, () => 0).text === 'All stages are run. The results are provisional.'
  );
  delete set.calls.rready;
  ok(
    '...and stays quiet when it is off to begin with',
    Sound.choose(set, 'rready', CAR, () => 0) === null &&
      Sound.choose({ calls: { rready: { on: true, lines: [{ text: 'Car {no} is ready.', file: '' }] } } }, 'rready', CAR, () => 0).text ===
        'Car 12 is ready.'
  );
  set.calls.rcall.on = false;
  ok('a call that is off says nothing', Sound.choose(set, 'rcall', CAR) === null);
  set.calls.rclosed.lines = [{ text: '  ', file: '' }];
  ok('empty lines say nothing', Sound.choose(set, 'rclosed', CAR) === null);
  const played: string[] = [],
    waiting: (() => void)[] = [];
  Sound.state.backend = {
    speak: (t: string, o: { rate: number }, done: () => void) => {
      played.push(t + '@' + o.rate);
      waiting.push(done);
    },
    file: (_u: string, _o: unknown, done: () => void) => {
      played.push('file');
      waiting.push(done);
    },
    stop: () => {
      waiting.length = 0;
    }
  };
  const s2 = Sound.defaultSet('S');
  s2.rate = 1.5;
  Sound.say(s2, 'rjump', { no: 1 }, () => 0);
  Sound.say(s2, 'rleader', { driver: 'B' }, () => 0);
  ok('calls wait for each other', played.length === 1 && played[0] === 'Jump start, car 1.@1.5');
  Sound.say(s2, 'rdone', {}, () => 0);
  waiting.shift()!();
  ok('an important call goes before what waits', played.length === 2 && played[1].startsWith('All stages are run'));
  waiting.shift()!();
  ok('the next one plays when the first is done', played.length === 3 && played[2].startsWith('B leads the rally!'));
  Sound.stop();
  played.length = 0;
  // saying it: the callback comes when it has been said
  let after = 0;
  const said = Sound.say(
    s2,
    'rdone',
    {},
    () => 0,
    () => {
      after++;
    }
  );
  ok('it is spoken at once, and the callback has not come yet', said && played.length === 1 && after === 0);
  waiting.shift()!();
  ok('...the callback comes when it has been said, once', after === 1 && Sound.state.busy === false);
  let a3 = 0;
  s2.calls.rcall.on = false;
  ok(
    'a call with nothing to say gives no callback and returns null (the caller must not wait)',
    Sound.say(
      s2,
      'rcall',
      CAR,
      () => 0,
      () => {
        a3++;
      }
    ) === null &&
      a3 === 0 &&
      waiting.length === 0
  );
  let a4 = 0,
    ok4 = true;
  Sound.say(
    s2,
    'rdone',
    {},
    () => 0,
    () => {
      a4++;
      throw new Error('boom');
    }
  );
  try {
    waiting.shift()!();
  } catch (e) {
    ok4 = false;
  }
  ok('a callback that breaks does not break the sound', ok4 && a4 === 1 && Sound.state.busy === false);
  let a5 = 0;
  Sound.say(
    s2,
    'rdone',
    {},
    () => 0,
    () => {
      a5++;
    }
  );
  const w5 = waiting[0];
  w5();
  w5();
  ok('the callback comes only once, even if the sound reports twice', a5 === 1);
  Sound.stop();
  Sound.state.backend = null;
}
ok(
  'numbers with limits: the fallback for nothing or nonsense, and the limits',
  Sound.bounded(undefined, 1, 0.1, 30) === 1 &&
    Sound.bounded('', 1, 0.1, 30) === 1 &&
    Sound.bounded('x', 3, 2, 20) === 3 &&
    Sound.bounded(50, 1, 0.1, 30) === 30 &&
    Sound.bounded(0, 1, 0.1, 30) === 0.1 &&
    Sound.bounded('2.5', 1, 0.1, 30) === 2.5
);

console.log(fails ? `${fails} FAILED` : 'audio: all PASSED');
process.exit(fails ? 1 : 0);
