// (2026-12) The widget themes made their own: Night Race neon glass, Heritage the official programme, Endurance's clock, and
// Grand Prix TV's styling cues: the touches are tested here.
const assert = require('assert/strict');
const W = require('../renderer/widgets'),
  WT = require('../renderer/widgetthemes');
let checks = 0;
const ok = (name: string, cond: unknown) => {
  assert.ok(cond, name);
  checks++;
  console.log('ok   ' + name);
};
const keys = (type: string, theme: string, extra: Record<string, unknown> = {}) =>
  WT.extrasOf({ type, lane: 0, ...extra }, { widgetTheme: theme })
    .filter((x: { on: boolean }) => x.on)
    .map((x: { key: string }) => x.key);

// ---- the touches of the themes
ok('Night Race (the neon HUD on glass): cut corners, the neon edge, the diamond, glow on a position', keys('position', 'nightrace').join() === 'cut,tubes,diamond,glow');
ok('Endurance: the plate on a name; the door-number plate is off to begin with', keys('name', 'endurance').join() === 'italic,plate' && keys('name', 'endurance', { themeExtras: { door: true } }).includes('door'));
ok('Heritage: the printed sheet and the typewriter figures on every widget', keys('lastlap', 'heritage').join() === 'frame,sheet,typewriter');
ok('Grand Prix TV: the logo tile and the glass blur', keys('logo', 'grandprix').includes('logo') && keys('gap', 'grandprix').includes('blur'));

// ---- the start lights, flag and race clock of each theme (2026-12): a widget without a style of its own takes its theme's
ok("each theme's own style: Grand Prix TV the gantry, Endurance the LED beam, Heritage the enamel board, Night Race the neon gate; Classic keeps Original", W.lightStyleIn({}, 'grandprix') === 'gantry' && W.lightStyleIn({}, 'endurance') === 'ledbeam' && W.lightStyleIn({ lightStyle: 'theme' }, 'heritage') === 'enamel' && W.lightStyleIn({}, 'nightrace') === 'neongate' && W.lightStyleIn({}, '') === 'classic' && W.lightStyleIn({ lightStyle: 'theme' }, '') === 'classic');
ok('...a style of its own wins (Endurance can be the scoring board)', W.lightStyleIn({ lightStyle: 'scoreboard' }, 'endurance') === 'scoreboard' && W.lightStyleIn({ lightStyle: 'bar' }, 'grandprix') === 'bar');
ok('...the flags: the race-control chip, the flag on a plate, the painted cloth, the flooded glass; pictures and the old text choice keep theirs', W.flagStyleIn({}, 'grandprix') === 'chip' && W.flagStyleIn({}, 'endurance') === 'band' && W.flagStyleIn({}, 'heritage') === 'cloth' && W.flagStyleIn({}, 'nightrace') === 'flood' && W.flagStyleIn({ imageSet: 'x' }, 'heritage') === 'images' && W.flagStyleIn({ flagShow: 'text' }, 'heritage') === 'text' && W.flagStyleIn({ img_red: 'r.png' }, 'heritage') === 'images' && W.flagStyleIn({ flagStyle: 'theme' }, '') === 'flags' && W.flagChoiceOf({}) === 'theme' && W.flagChoiceOf({ flagStyle: 'leds' }) === 'leds');
ok('...the clocks: the plate, the scoring tile, the scoreboard drums (Heritage can have the enamel plate)', W.clockStyleIn({ type: 'clock', opt: {} }, 'grandprix') === 'gpplate' && W.clockStyleIn({ type: 'clock', opt: {} }, 'endurance') === 'scoring' && W.clockStyleIn({ type: 'clock', opt: {} }, 'heritage') === 'drums' && W.clockStyleIn({ type: 'clock', opt: { style: 'enamel' } }, 'heritage') === 'enamel' && W.clockStyleIn({ type: 'clock', opt: {} }, 'nightrace') === 'trail' && W.clockStyleIn({ type: 'clock', opt: {} }, '') === 'classic');
ok('...and a widget with no theme style is fitted as text (only Digital, Pit Wall and LED board fit as clocks)', W.layoutOfWidget({ type: 'clock', opt: { style: 'drums' } }) !== 'clock' && W.layoutOfWidget({ type: 'clock', opt: { style: 'led' } }) === 'clock');
const beam = W.lightsHtml(3, null, '#d62828', 'ledbeam', '3 / 5');
ok('the LED beam: five panels of 25 LEDs, three lit, only the lights (the widget is the housing)', /slsvg-ledbeam/.test(beam) && (beam.match(/fill="#d62828"/g) || []).length === 3 * 25 && !beam.includes('3 / 5'));
ok('...the scoring board and the enamel board draw five lamps', ['scoreboard', 'enamel'].every(st => W.lightsHtml(5, null, '#2bff6e', st).includes('slsvg-' + st)));
ok('...for 3 s after the start: lights out, green, they are off', /AND AWAY WE GO/.test(W.lightsGoHtml('gantry')) && /GREEN · GO/.test(W.lightsGoHtml('ledbeam')) && /THEY'RE OFF/.test(W.lightsGoHtml('enamel')) && W.lightsGoHtml('classic') === '');
ok('the theme flags say the state and its call', /fl3-chip/.test(W.themeFlagHtml('chip', 'running')) && W.themeFlagHtml('chip', 'running').includes('GREEN') && W.themeFlagHtml('band', 'yellow').includes('Slow down') && W.themeFlagHtml('cloth', 'red').includes('Race stopped') && /fl3-chq/.test(W.themeFlagHtml('chip', 'finished')));
const ck = (style: string, more: Record<string, unknown> = {}) => W.clockHtml({ type: 'clock', opt: { style } }, '04:51.2', 'running', true, more);
ok('the theme clocks: big plain figures, and what they count', /ck-gp/.test(ck('gpplate', { share: 0.5 })) && /width:50%/.test(ck('gpplate', { share: 0.5 })) && /Time left/.test(ck('gpplate')) && /To go/.test(ck('scoring')) && (ck('drums').match(/<i>\d<\/i>/g) || []).length === 5 && /ck-en-r"><b>35<\/b><small>of 40/.test(ck('enamel', { lap: 35, laps: 40 })));

// ---- Night Race (2026-12): the neon gate, the flooded glass, the light trail
const gate = W.lightsHtml(3, null, '#d62828', 'neongate', '3 / 5');
ok('the neon gate: five glass prisms, three flooded with light, only the lights', /slsvg-neongate/.test(gate) && (gate.match(/class="sl on"/g) || []).length === 3 && (gate.match(/class="sl"/g) || []).length === 2 && !gate.includes('3 / 5'));
ok('...and a big GO for 3 s after the start', /slsvg-go/.test(W.lightsGoHtml('neongate')) && />GO</.test(W.lightsGoHtml('neongate')));
const flood = (st: string, last = false) => W.themeFlagHtml('flood', st, last);
ok('the flooded glass flag: one big word for each state, its call under it', /fl3-nr" data-st="running"><b>GREEN<\/b><small>Track clear/.test(flood('running')) && /data-st="yellow"><b>YELLOW/.test(flood('yellow')) && /data-st="red"><b>RED FLAG/.test(flood('red')) && /data-st="last"><b>LAST LAP/.test(flood('running', true)) && /data-st="fin"><b>FINISH<\/b><\/span>/.test(flood('finished')) && /data-st="ready"/.test(flood('nonsense')));
const nr = (more: Record<string, unknown>, remaining = true) => W.clockHtml({ type: 'clock', opt: { style: 'trail' } }, '04:51.2', 'running', remaining, more);
ok('the light trail clock: big figures and the race as a trail; the laps without a time limit; magenta at the very end', /ck-nr"/.test(nr({ share: 0.25 })) && /width:25%/.test(nr({ share: 0.25 })) && /Time left/.test(nr({})) && !/ck-nr-bar/.test(nr({})) && /Lap 3 \/ 10/.test(nr({ lap: 3, laps: 10 }, false)) && /width:20%/.test(nr({ lap: 3, laps: 10 }, false)) && /ck-nr ck-final/.test(nr({ final: true })) && /width:100%/.test(W.clockHtml({ type: 'clock', opt: { style: 'trail' } }, '04:51.2', 'finished', false, { lap: 10, laps: 10 })));

console.log(`THEME WIDGETS PASSED: ${checks} checks`);
