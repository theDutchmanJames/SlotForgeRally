const A = require('../renderer/announcer.js');
const Sound = require('../renderer/sound.js');
let fails = 0;
const ok: (name: string, cond: unknown, detail?: unknown) => void = (name, cond) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

// words and times
ok('fill: placeholders and tidy spaces', A.fill('{driver} takes {x} the lead!', { driver: 'Alex' }) === 'Alex takes the lead!');
ok('time spoken with two decimals', A.speakTime(5123) === '5.12' && A.speakTime(65120) === '1 minute 5.12');
ok('a difference as it is spoken: two decimals, 1 second, minutes', A.speakDiff(120) === '0.12 seconds' && A.speakDiff(1000) === '1 second' && A.speakDiff(4996) === '5.00 seconds' && A.speakDiff(-300) === '0.30 seconds' && A.speakDiff(65000) === '1 minute 5.00' && A.speakDiff(NaN) === '');
ok('a time added as it is spoken: seconds, minutes, both', A.speakSpan(30000) === '30 seconds' && A.speakSpan(60000) === '1 minute' && A.speakSpan(300000) === '5 minutes' && A.speakSpan(90000) === '1 minute 30 seconds' && A.speakSpan(1000) === '1 second' && A.speakSpan(0) === '' && A.speakSpan(-5) === '' && A.speakSpan(NaN) === '');
ok('a whole gap is spoken without decimals', A.speakGap(3000) === '3 seconds' && A.speakGap(2960) === '3 seconds' && A.speakGap(3040) === '3 seconds' && A.speakGap(3200) === '3.2 seconds' && A.speakGap(1000) === '1 second');
ok('ordinal', A.ordinal(2) === 'second' && A.ordinal(11) === '11th');

// a race from lights to the winner
// flags
// records
// too slow laps are never announced

// penalties, pits, fuel, halfway, podium

// overtakes with many cars: the driver passed is named, a car dropping into the pits is not "passed"

// own race distances

// the sound set: choosing a line and playing in turn
{
  const set = Sound.defaultSet('T'); ok('default set has every call', Object.keys(set.calls).length === A.CALLS.length);
  ok('choose: text with placeholders', Sound.choose(set, 'winner', { driver: 'Sam' }, () => 0).text === 'Sam leads the provisional results');
  ok('choose: random variant', Sound.choose(set, 'winner', { driver: 'Sam' }, () => 0.99).text === 'Provisional first place for Sam');
  set.calls.winner.lines[0].file = 'data:audio/wav;base64,AAAA'; ok('choose: a file wins over the text', Sound.choose(set, 'winner', {}, () => 0).file === 'data:audio/wav;base64,AAAA');
  delete set.calls.countdown3; ok('a call missing from an older set uses its ready-made sentence', Sound.choose(set, 'countdown3', {}, () => 0).text === '3');
  set.calls.redflag.on = false; ok('a call that is off says nothing', Sound.choose(set, 'redflag', {}) === null);
  set.calls.yellowflag.lines = [{ text: '  ', file: '' }]; ok('empty lines say nothing', Sound.choose(set, 'yellowflag', {}) === null);
  const played: string[] = [], waiting: (() => void)[] = []; Sound.state.backend = { speak: (t: string, o: { rate: number }, done: () => void) => { played.push(t + '@' + o.rate); waiting.push(done); }, file: (_u: string, _o: unknown, done: () => void) => { played.push('file'); waiting.push(done); }, stop: () => { waiting.length = 0; } };
  const s2 = Sound.defaultSet('S'); s2.rate = 1.5;
  Sound.say(s2, 'newleader', { driver: 'A' }, () => 0); Sound.say(s2, 'overtake', { driver: 'B', other: 'C', position: 'second' }, () => 0);
  ok('calls wait for each other', played.length === 1 && played[0] === 'A takes the lead@1.5');
  waiting.shift()!(); ok('the next one plays when the first is done', played.length === 2 && played[1].startsWith('B passes C for position second'));
  Sound.say(s2, 'redflag', {}, () => 0); ok('a flag goes first', played[2].startsWith('Red flag, the race is stopped'));
}
// the pre-race call: said when Start is pressed, before the start lights
{
  const pre = A.CALLS.find((c: SF.AnnouncerTestCall) => c.id === 'prerace'), startCalls = A.CALLS.filter((c: SF.AnnouncerTestCall) => c.group === 'Start').map((c: SF.AnnouncerTestCall) => c.id);
  ok('the Pre-race call is the first call of the Start group, with the sentence you asked for, and the heat and the track as variables', pre && startCalls[0] === 'prerace' && pre.lines.length === 1 && pre.lines[0] === 'Drivers, get ready. The race is about to start!' && pre.vars.join() === 'heat,heats,final,track' && /^Before the start/.test(pre.label));
  ok('the old "Start lights begin" call is gone (it was cut off by the 5 a moment later): the Start group is the pre-race call, 5 to 1 and lights out', !A.CALLS.some((c: SF.AnnouncerTestCall) => c.id === 'getready') && startCalls.join() === 'prerace,countdown5,countdown4,countdown3,countdown2,countdown1,lightsout');
  const set = Sound.defaultSet('P');
  ok('a new audio set has it on, with the sentence, and a pause of 1 second', set.calls.prerace.on === true && set.calls.prerace.lines[0].text === 'Drivers, get ready. The race is about to start!' && set.preDelay === 1 && A.CALLS.every((c: SF.AnnouncerTestCall) => set.calls[c.id].on === (c.defaultOn !== false)) && Object.keys(set.calls).length === A.CALLS.length);
  ok('...it is what is said', Sound.choose(set, 'prerace', {}, () => 0).text === 'Drivers, get ready. The race is about to start!');
  ok('an audio set from before this version says it too, with the ready-made sentence', Sound.choose({ calls: { winner: { on: true, lines: [{ text: 'x', file: '' }] } } }, 'prerace', {}, () => 0).text === 'Drivers, get ready. The race is about to start!');
  const off = { ...set, calls: { ...set.calls, prerace: { on: false, lines: set.calls.prerace.lines } } }, none = { ...set, calls: { ...set.calls, prerace: { on: true, lines: [{ text: '  ', file: '' }] } } };
  ok('turned off, or without a sentence, it says nothing (so nothing is waited for)', Sound.choose(off, 'prerace', {}) === null && Sound.choose(none, 'prerace', {}) === null);
  ok('your own sentence or sound file is said instead', Sound.choose({ calls: { prerace: { on: true, lines: [{ text: 'Engines ready', file: '' }] } } }, 'prerace', {}, () => 0).text === 'Engines ready' && Sound.choose({ calls: { prerace: { on: true, lines: [{ text: 'x', file: 'data:audio/wav;base64,AAAA' }] } } }, 'prerace', {}, () => 0).file === 'data:audio/wav;base64,AAAA');
  ok('the pause: 1 second when not set, otherwise 0 to 10', Sound.pauseOf() === 1 && Sound.pauseOf({}) === 1 && Sound.pauseOf({ preDelay: '' }) === 1 && Sound.pauseOf({ preDelay: 'x' }) === 1 && Sound.pauseOf({ preDelay: 0 }) === 0 && Sound.pauseOf({ preDelay: 2.5 }) === 2.5 && Sound.pauseOf({ preDelay: 99 }) === 10 && Sound.pauseOf({ preDelay: -4 }) === 0 && Sound.pauseOf({ preDelay: '3' }) === 3);
  // saying it: the callback comes when it has been said
  const played: string[] = [], waiting: (() => void)[] = []; Sound.state.backend = { speak: (t: string, _o: { rate: number }, done: () => void) => { played.push(t); waiting.push(done); }, file: (_u: string, _o: unknown, done: () => void) => { played.push('file'); waiting.push(done); }, stop: () => { waiting.length = 0; } };
  Sound.stop(); played.length = 0; let after = 0; const said = Sound.say(set, 'prerace', {}, () => 0, () => { after++; });
  ok('it is spoken at once, and the callback has not come yet', said && said.text.startsWith('Drivers, get ready') && played.length === 1 && after === 0);
  waiting.shift()!(); ok('...the callback comes when it has been said, once', after === 1 && (Sound.state.busy === false));
  Sound.say(set, 'newleader', { driver: 'A' }, () => 0); const n0 = played.length; Sound.say(set, 'overtake', { driver: 'B', other: 'C', position: 'second' }, () => 0); let a2 = 0;
  Sound.say(set, 'prerace', {}, () => 0, () => { a2++; });
  ok('it goes first: what was being said or waiting is dropped', played.length === n0 + 1 && played[played.length - 1].startsWith('Drivers, get ready') && Sound.state.queue.length === 0 && a2 === 0);
  waiting.shift()!(); ok('...and its callback still comes when it is finished', a2 === 1);
  let a3 = 0; ok('a call with nothing to say gives no callback and returns null (the caller must not wait)', Sound.say(off, 'prerace', {}, () => 0, () => { a3++; }) === null && a3 === 0 && waiting.length === 0);
  let a4 = 0; Sound.say(set, 'prerace', {}, () => 0, () => { a4++; throw new Error('boom'); }); let ok4 = true; try { waiting.shift()!(); } catch (e) { ok4 = false; }
  ok('a callback that breaks does not break the sound', ok4 && a4 === 1 && Sound.state.busy === false);
  let a5 = 0; Sound.say(set, 'prerace', {}, () => 0, () => { a5++; }); const w5 = waiting[0]; w5(); w5(); ok('the callback comes only once, even if the sound reports twice', a5 === 1);
  Sound.stop(); Sound.state.backend = null;
}
// minutes to go
// another driver starts the last lap
// heats
// 0.96.0: finals (a heat race with a final B and a final A after two heats: 4 races)
// closing in, battles and lapped cars
// the variables
// the audio set: which of the new calls are on, and the new settings
{
  const set = Sound.defaultSet('x');
  const off = ['lastlapother', 'closing', 'battle', 'lapped'], on = ['lapstogo', 'timetogo', 'nextheat', 'heatend', 'lastlap', 'distance'];
  ok('a new audio set has the calls that talk a lot (another driver on the last lap, closing in, battles, lapped) off, and the other new calls on', off.every(id => set.calls[id].on === false) && on.every(id => set.calls[id].on === true));
  ok('...every call has sentences, off or on', A.CALLS.every((c: SF.AnnouncerTestCall) => set.calls[c.id].lines.length === c.lines.length && c.lines.length > 0));
  const old = { calls: { winner: { on: true, lines: [{ text: 'x', file: '' }] } } };
  ok('a set from before this version stays quiet for the calls that are off by default, and says the ready-made sentence of the others', off.every(id => Sound.choose(old, id, {}, () => 0) === null) && on.filter(id => id !== 'lastlap' && id !== 'distance').every(id => Sound.choose(old, id, { left: '3 laps', driver: 'Alex', heat: 2, heats: 3 }, () => 0).text.length > 3));
  ok('...but a set that has such a call turned on says it', Sound.choose({ calls: { closing: { on: true, lines: [{ text: '{driver} is {gap} behind {other}', file: '' }] } } }, 'closing', { driver: 'Sam', gap: '0.4 seconds', other: 'Alex' }, () => 0).text === 'Sam is 0.4 seconds behind Alex');
  ok('the settings of a new set: 3 laps and 1 minute to go, a gap of 1 second, a battle after 3 laps', set.lapsToGo === '3' && set.minutesToGo === '1' && set.closeGap === 1 && set.battleLaps === 3);
  ok('whole-number lists: sorted, doubles and nonsense left out, nothing filled in = the fallback, empty = none', Sound.counts('5, 3 3;x 1.5 0 -2 1', [9]).join() === '1,3,5' && Sound.counts(undefined, [3]).join() === '3' && Sound.counts('', [3]).length === 0 && Sound.counts(null, [1]).join() === '1');
  ok('numbers with limits: the fallback for nothing or nonsense, and the limits', Sound.bounded(undefined, 1, 0.1, 30) === 1 && Sound.bounded('', 1, 0.1, 30) === 1 && Sound.bounded('x', 3, 2, 20) === 3 && Sound.bounded(50, 1, 0.1, 30) === 30 && Sound.bounded(0, 1, 0.1, 30) === 0.1 && Sound.bounded('2.5', 1, 0.1, 30) === 2.5);
}

// ---------- 0.88.0: laps and records, pits and fuel, penalties, safety, and the new words ----------

// ---------- 0.89.0: conditions of a sentence, and "not again within" ----------

// ---------- 0.99.0: the yellow flag target lap time ----------

// 1.10.0: the calls of the Damage System

console.log(fails ? `${fails} FAILED` : 'audio: all PASSED'); process.exit(fails ? 1 : 0);
