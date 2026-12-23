// 1.39.1: the checks for the faults found in the full audit (one block per fault, each fails without its fix).
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

// ---- lists with a decimal comma ----
{
  const LN = require('../renderer/listnum.js'), AP = require('../renderer/adjustpad.js');
  const L = (t?: string | null) => LN.numbers(t).join('|');
  ok('a list with a decimal comma: "0,5, 1, 2,5" is 0.5, 1 and 2.5', L('0,5, 1, 2,5') === '0.5|1|2.5');
  ok('...also separated by spaces or semicolons', L('0,5 1 2,5') === '0.5|1|2.5' && L('0,5; 1; 2,5') === '0.5|1|2.5');
  ok('...a lone 0,5 is half (a list never holds a 0)', L('0,5') === '0.5' && L('0,25') === '0.25');
  ok('the usual lists are as they were: "1, 2.5, 5", "10,8,6", "1,3,10"', L('1, 2.5, 5') === '1|2.5|5' && L('10,8,6') === '10|8|6' && L('1,3,10') === '1|3|10' && L('10, 8, 6') === '10|8|6');
  ok('nothing, null and rubbish give a short or empty list', L('') === '' && L(null) === '' && L(undefined) === '' && L(' , ;') === '');
  ok('tidy makes a clean list of it, and leaves text that is no list alone', LN.tidy('15,4, 15,8') === '15.4, 15.8' && LN.tidy('10,8,6') === '10,8,6' && LN.tidy('11.55, 12.08,12.5') === '11.55, 12.08,12.5' && LN.tidy('10, abc') === '10, abc' && LN.tidy('') === '');
  ok('the penalty pads take a decimal comma (0,5 s is half a second, not 5)', AP.clean('time', '0,5, 1, 2,5').join() === '0.5,1,2.5' && AP.ownOf({ padSeconds: '0,5' }, 'time').join() === '0.5');
  // the undo of a pad takes back what really moved
  const h = AP.history(30, 2500); let dmg = 0;
  h.push({ lane: 0, group: 'damage', amount: 1, text: '+1', before: 0, at: 0 }); dmg = 2; // (a driver with a damage factor of 2: +1 asked, 2 happened)
  h.settle(() => dmg, 100);
  const u = h.undo();
  ok('Undo takes back what the car really got (2 points when 1 was asked and the factor doubled it)', u && u.amount === -2);
  const h2 = AP.history(30, 2500); h2.push({ lane: 0, group: 'damage', amount: 5, text: '+5', before: 0, at: 0 }); h2.settle(() => 3, 100);
  ok('...and when the pad hit a limit it takes back what moved (3 of 5)', h2.undo().amount === -3);
}

// ---- the announcer ----
{
  const A = require('../renderer/announcer.js'), Sound = require('../renderer/sound.js');
  ok('a time is spoken from hundredths: 59.999 s is 1 minute, 119.999 s is 2 minutes, 65.123 s is 1 minute 5.12', A.speakTime(59999) === '1 minute' && A.speakTime(119999) === '2 minutes' && A.speakTime(65123) === '1 minute 5.12' && A.speakTime(5123) === '5.12' && A.speakTime(59994) === '59.99');
  ok('...a difference of 59.996 s is a minute too, a tiny gap is "less than a tenth"', A.speakDiff(59996) === '1 minute' && A.speakDiff(120) === '0.12 seconds' && A.speakGap(40) === 'less than a tenth of a second' && A.speakGap(400) === '0.4 seconds');
  { // the sound: a recorded file that plays is stopped by an urgent call or by Stop, and a call that was cut off does not release the next
    const events: string[] = []; let utter = null;
    (global as any).Audio = function () { this.play = () => { events.push('play'); return Promise.resolve(); }; this.pause = () => { events.push('pause'); }; }; // any: a page global sound.js reads, a constructor whose this is untyped (not declared for the tests)
    (global as Record<string, unknown>).speechSynthesis = { cancel() { events.push('cancel'); }, speak(u: { text: string; onend(): void }) { utter = u; events.push('speak:' + u.text); }, getVoices: () => [] };
    (global as any).SpeechSynthesisUtterance = function (t: string) { this.text = t; }; // any: a page global sound.js reads, a constructor whose this is untyped (not declared for the tests)
    const reset = () => { Sound.state.backend = null; Sound.state.queue = []; Sound.state.busy = false; events.length = 0; };
    const set = { id: 's', name: 's', calls: { podium: { on: true, lines: [{ text: '', file: 'data:audio/wav;base64,AAAA' }] }, redflag: { on: true, lines: [{ text: 'Red flag' }] }, winner: { on: true, lines: [{ text: 'Alex wins' }] }, newleader: { on: true, lines: [{ text: 'Kim leads' }] } } };
    reset(); let after = 0;
    Sound.say(set, 'podium', {}, undefined, () => { after++; });
    ok('a recorded file plays', events.join() === 'play' && Sound.state.busy === true);
    Sound.say(set, 'redflag', {});
    ok('an urgent call stops the file that plays (it used to play on, over the call)', events.includes('pause') && events.includes('cancel'));
    ok('...the call that was cut off is finished (what follows it is done)', after === 1);
    ok('...and the urgent call is being said (the old file did not release the queue)', events[events.length - 1] === 'speak:Red flag' && Sound.state.busy === true);
    Sound.say(set, 'winner', {}); Sound.say(set, 'newleader', {});
    ok('...the calls after it wait their turn (only the red flag is spoken so far)', events.filter(e => e.startsWith('speak:')).length === 1);
    utter!.onend(); ok('...and go on one at a time when the voice has finished', events.filter(e => e.startsWith('speak:')).length === 2 && events[events.length - 1] === 'speak:Alex wins');
    Sound.stop(); ok('Stop empties the queue and cancels the voice', Sound.state.queue.length === 0 && Sound.state.busy === false && events.includes('cancel'));
    reset(); Sound.say(set, 'podium', {}); Sound.stop();
    ok('Stop also pauses a recorded file that plays', events.includes('pause'));
    reset(); for (let i = 0; i < 500; i++) Sound.state.log.push('x'); Sound.say(set, 'winner', {});
    ok('the log of what was said does not grow without limit', Sound.state.log.length <= 201);
    reset(); delete (global as Record<string, unknown>).Audio; delete (global as Record<string, unknown>).speechSynthesis; delete (global as Record<string, unknown>).SpeechSynthesisUtterance;
  }
}

// ---- the rules of a custom image ----
{
  const W = require('../renderer/widgets.js'), rule = (v: string, op: string, value: string) => W.ruleHolds({ var: 'x', op, value }, { x: v });
  ok('a rule on a temperature compares the numbers ("30 °C" is more than 25)', rule('30 °C', '>', '25') && !rule('20 °C', '>', '25') && rule('30 °C', '=', '30'));
  ok('...a speed, a distance and a time penalty ("10 km/h" at least 10, "84 m" more than 50, "+2 s" more than 0)', rule('10 km/h', '>=', '10') && rule('84 m', '>', '50') && rule('+2 s', '>', '0') && !rule('+0 s', '>', '0'));
  ok('...a lap time of more than a minute ("1:05.123" less than 70)', rule('1:05.123', '<', '70') && !rule('1:05.123', '<', '60') && rule('59.5', '<', '60'));
  ok('...a name with an & or a < in it is compared as typed', rule('Tom &amp; Jerry', '=', 'Tom & Jerry') && rule('A &lt; B', '=', 'A < B') && !rule('Tom &amp; Jerry', '=', 'Tom'));
  ok('...a decimal comma in the rule works ("2,5")', rule('3', '>', '2,5') && rule('2.5', '=', '2,5'));
  ok('...two texts that start with a number are texts ("2 Fast" is not "2 Furious"), and text with "<" is never true', !rule('2 Fast', '=', '2 Furious') && rule('2 Fast', '=', '2 fast') && !rule('Alex', '<', '5'));
}

console.log(fails ? fails + ' AUDIT TESTS FAILED' : 'ALL AUDIT TESTS PASSED');
process.exit(fails ? 1 : 0);
