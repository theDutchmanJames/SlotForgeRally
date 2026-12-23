// What the widgets are drawn with (widgets.js): flags, start lights, lap lists, picture sets, custom picture rules and the styles of the text.
const T = require('../renderer/timing.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

ok('text colour contrasts with the background', T.contrast('#ffc400') === '#000' && T.contrast('#a45cff') === '#fff');

// picture sets
{
  const fuelSet = { id: 'FS', kind: 'fuel', name: 'Tank', steps: 4, images: ['a.png', 'b.png', 'c.png', 'd.png'] }, flagSet = { id: 'GS', kind: 'flag', name: 'Flags', images: { running: 'green.png', yellow: 'yellow.png' } };
  const Wd2 = require('../renderer/widgets.js');
  ok('a chosen flag set gives a picture per state, none for the others', (() => { const o = Wd2.resolveOpt({ type: 'flag', opt: { imageSet: 'GS' } }, [flagSet]); return o.img_running === 'green.png' && o.img_yellow === 'yellow.png' && !o.img_red; })());
  ok('no set, a missing set or the wrong kind of set: the widget\'s own settings are used', Wd2.resolveOpt({ type: 'fuel', opt: { mode: 'bar' } }, [fuelSet]).mode === 'bar' && Wd2.resolveOpt({ type: 'fuel', opt: { imageSet: 'gone', mode: 'bar' } }, [fuelSet]).mode === 'bar' && Wd2.resolveOpt({ type: 'fuel', opt: { imageSet: 'GS', mode: 'bar' } }, [flagSet]).mode === 'bar');
}

const big = require('../renderer/widgets.js').lapListHtml(Array.from({ length: 30 }, (_, i) => 'L' + i), 10, 2);
ok('10 per column x 2 columns = 20 laps', (big.match(/class="lli(?: ll-newest)?"/g) || []).length === 20 && big.indexOf('L0') < big.indexOf('L1'));
ok('the flag and LED pictures are named for a screen reader: the state before the start is Pre-Race', (() => { const W = require('../renderer/widgets.js'), names = { ready: 'Pre-Race', running: 'Racing (green flag)', paused: 'Paused', between: 'Heat finished (chequered flag)', finished: 'Finished (chequered flag)', yellow: 'Yellow flag', red: 'Red flag' };
  return Object.entries(names).every(([k, n]) => W.flagHtml(k).includes('aria-label="' + n + '"') && W.ledHtml(k).includes('aria-label="' + n + '"')); })());
ok('the flag pictures are safe markup: nothing from outside goes in, all paths are numbers', (() => { const W = require('../renderer/widgets.js'); return ['ready', 'running', 'paused', 'between', 'finished', 'yellow', 'red', 'x"<script>'].every(st => { const h = W.flagHtml(st); return h.startsWith('<svg') && h.endsWith('</svg>') && !/<script|onload|href/i.test(h) && !(h.match(/ d="([^"]*)"/g) || []).some((d: string) => /[^0-9MLZVhv .\-]/.test(d.slice(4, -1))); }); })());
ok('Flag style: a widget made before the choice keeps its look (pictures: Image set, old text choice: Text, otherwise Flags); a choice made now wins', (() => { const W = require('../renderer/widgets.js'), f = W.flagStyleOf;
  return f({}) === 'flags' && f(undefined) === 'flags' && f({ imageSet: 'S' }) === 'images' && f({ img_red: 'x.png' }) === 'images' && f({ flagShow: 'text' }) === 'text' && f({ flagStyle: 'leds', imageSet: 'S' }) === 'leds' && f({ flagStyle: 'nonsense' }) === 'flags'; })());
ok('the chequered squares of the LED stay inside the lens: every corner of every square is on or inside the circle', (() => { const W = require('../renderer/widgets.js'), h = W.ledHtml('finished'), d = (h.match(/fill="#111" stroke="none"/) && h.match(/<path d="([^"]*)" fill="#111"/)[1]) || '';
  const pts = (d.match(/-?\d+(\.\d+)? -?\d+(\.\d+)?/g) || []).map((t: string) => t.split(' ').map(Number)); return pts.length > 20 && pts.every(([x, y]: number[]) => Math.hypot(x - 11, y - 10.4) <= 5.6 + 0.02); })());

ok('custom image rules compare numbers as numbers and words without capitals, and ignore unknown variables', (() => { const W = require("../renderer/widgets.js"), v = { n: '10', t: 'Red flag', p: '25%' };
  return W.ruleHolds({ var: 'n', op: '>', value: '9' }, v) && !W.ruleHolds({ var: 'n', op: '<', value: '9' }, v) && W.ruleHolds({ var: 't', op: '=', value: 'red FLAG' }, v) && W.ruleHolds({ var: 'p', op: '<=', value: '30' }, v) && !W.ruleHolds({ var: 'zzz', op: '=', value: '' }, v) && !W.ruleHolds({ var: 't', op: '<', value: 'x' }, v); })());
ok('start lights are drawn as circles in one scaling picture with room round it (2026-12), lit one by one', (() => { const W = require('../renderer/widgets.js'), h = W.lightsHtml(3); return (h.match(/<circle/g) || []).length === 5 && (h.match(/class="sl on"/g) || []).length === 3 && h.includes('viewBox="-18 -16 536 132"') && h.includes('r="42"') && W.lightsHtml(0).indexOf(' on') < 0; })());
ok('2026-12: a Light style draws the five lights its own way, in the colour of the race state; a picture set wins; odd styles are Original', (() => {
  const W = require('../renderer/widgets.js');
  const on = (h: string) => (h.match(/class="sl on"/g) || []).length;
  const g = W.lightsHtml(3, null, '#2ecc40', 'gantry');
  return W.LIGHT_STYLES.map((x: [string, string]) => x[0]).join() === 'theme,classic,gantry,led,bar,neon,bulbs,tower,ledbeam,scoreboard,enamel,neongate' &&
    g.includes('slsvg-gantry') && on(g) === 6 && g.includes('#2ecc40') &&
    ['led', 'bar', 'neon', 'bulbs', 'tower'].every(st => { const h = W.lightsHtml(2, null, '#ffd400', st); return h.includes('slsvg-' + st) && on(h) === 2 && (h.match(/class="sl( on)?"/g) || []).length === 5; }) &&
    W.lightsHtml(5, null, 'javascript:x', 'bar').includes('#d62828') && !W.lightsHtml(5, null, 'javascript:x', 'bar').includes('javascript') &&
    W.lightsHtml(3, { on: 'a.png', off: 'b.png' }, '#2ecc40', 'gantry').includes('<image') &&
    W.lightStyleOf({ lightStyle: 'tower' }) === 'tower' && W.lightStyleOf({ lightStyle: 'x' }) === 'classic' && W.lightStyleOf(null) === 'classic' &&
    W.lightsHtml(3, null, '#2ecc40', 'classic') === W.lightsHtml(3, null, '#2ecc40');
})());

{
  const Wd2 = require('../renderer/widgets.js');
  ok('value style: bold by default (older layouts too), italic and normal weight on request', Wd2.valueStyleOf({}).includes('600') && Wd2.valueStyleOf({ valueBold: false }).includes('400') && Wd2.valueStyleOf({ valueItalic: true }).includes('italic') && !Wd2.valueStyleOf({}).includes('italic'));
  ok('title style: normal by default, bold on request, size follows the setting', !Wd2.titleStyleOf({}).includes('bold') && Wd2.titleStyleOf({ titleBold: true }).includes('700') && Wd2.titleStyleOf({ titleSize: 20 }).includes('2cqw'));
  const nw = Wd2.newWidget('bestlap', 0, 0, 0);
  ok('new widgets: title does not take space, title not bold, value bold, not italic', !Object.hasOwn(nw,'titleSpace') && nw.titleBold === false && nw.valueBold === true && nw.valueItalic === false);
}

console.log(fails ? fails + ' TIMING TESTS FAILED' : 'ALL TIMING TESTS PASSED'); process.exit(fails ? 1 : 0);
