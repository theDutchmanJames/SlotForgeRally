// (2026-12) Grand Prix TV: the theme, and the broadcast features that came with it (any theme can use them): the three-letter code, the
// interval, the arrow of places gained, the lap colours, the tyre ring, the Race Control and Fastest Lap banners, the Starting Grid, the
// last five laps and "catch in" on the All-in-One cards, and the result card.
const assert = require('assert/strict');
const W = require('../renderer/widgets'),
  P = require('../renderer/widgetpreview'),
  T = require('../renderer/timing'),
  WT = require('../renderer/widgetthemes');
let checks = 0;
const ok = (name: string, cond: unknown) => {
  assert.ok(cond, name);
  checks++;
  console.log('ok   ' + name);
};
const content = (type: string, opt: Record<string, unknown> = {}, lane: number | undefined = 0) => {
  const w = { ...W.newWidget(type, 1, 0, 0), ...(lane === undefined ? {} : { lane }), opt: { ...(W.newWidget(type, 1, 0, 0).opt || {}), ...opt } };
  return T.content(w, P.state(w)).html as string;
};

// ---- the theme
ok('Grand Prix TV is a widget theme (grandprix), after the others', WT.THEMES.at(-1)[0] === 'grandprix' && WT.THEMES.at(-1)[1] === 'Grand Prix TV');
const tk = WT.tokens({ type: 'name', lane: 0 }, { widgetTheme: 'grandprix' });
ok('...its widgets are dark glass with white text and the red as the accent', tk.panel === 'rgba(21,21,30,.86)' && tk.panelHex === '#15151e' && tk.ink === '#ffffff' && tk.accent === '#e10600');
const touches = (type: string) => WT.extrasOf({ type }, { widgetTheme: 'grandprix' }).map((x: { key: string }) => x.key);

// ---- the three-letter code
ok('the code of a driver is the callsign', W.codeOf({ callsign: 'abc', driverName: 'Sven' }) === 'ABC');
ok('...else the first three letters of the name, in capitals, without spaces or dots', W.codeOf({ driverName: 'jo anne' }) === 'JOA' && W.codeOf({ driverName: 'Ö.Kim' }) === 'ÖKI' && W.codeOf(null) === '');

// ---- the interval
ok('Gap can show the interval to the car in front', /^\+\d/.test(content('gap', { to: 'front' })));

ok('...its touches: the lane bar on names, the leader on white, the logo tile, the glass blur', touches('name').includes('bar') && touches('position').includes('p1') && touches('logo').includes('logo') && touches('gap').includes('blur'));
ok('...no touch of the lap race is offered', !['name', 'gap', 'position'].some(k => touches(k).some((x: string) => ['tags', 'leader', 'classband', 'flash', 'wipe', 'plate'].includes(x))));
ok('the position is the number alone', /^\d+$/.test(content('position')));

// ---- the lap colours
{
  // (2026-12) a theme with light lane cells darkens the colours (Endurance, Heritage); Heritage's typewriter ink leaves a coloured time alone
  const css = require('fs').readFileSync(require('path').join(__dirname, '../renderer/widgetthemes.css'), 'utf8');
  for (const th of ['endurance', 'heritage'])
    ok(`...${th} sets darker text shades for its light lane cells`, new RegExp(`\\.lw\\.wt-${th}\\[data-wt-lane\\]:not\\(\\[data-wt-own\\]\\)\\{--tc-text-purple:#[0-9a-f]{6};--tc-text-green:#[0-9a-f]{6};--tc-text-yellow:#[0-9a-f]{6}\\}`).test(css));
  ok("...Heritage's typewriter ink skips a coloured time", /wt-heritage\.wt-x-typewriter[^{]*:not\(\[data-wt-k=gap\],\[data-wt-tint\]\)>\.lw-val\{color:#24314d\}/.test(css));
}
console.log(`GRAND PRIX TV PASSED: ${checks} checks`);
