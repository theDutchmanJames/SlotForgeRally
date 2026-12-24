// How a screen keeps up (renderer/screenmeter.ts): the frames of a screen in piles of a second, the worst since the rally was opened, a screen that is not on the
// display, and the figures of another window made safe.
const Meter = require('../renderer/screenmeter.js');
let fails = 0;
const ok = (m: string, c: unknown, more?: unknown) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m + (c || more === undefined ? '' : ' ' + JSON.stringify(more)));
  if (!c) fails++;
};
let t = 0;
const make = () => Meter.create({ now: () => t, wall: () => 1e12 + t });
// frames every `step` ms up to `end`, each with `ms` of drawing
const run = (m: ReturnType<typeof make>, end: number, step: number, ms: number) => {
  for (; t < end; t += step) m.frame(t, ms);
};

{
  t = 0;
  const m = make();
  ok('a screen that never drew has no figures', m.figures().on === false && m.figures().now === null && m.figures().at === 0);
  m.frame(0, 1);
  t = 900;
  m.frame(900, 1);
  ok('...and in its first second it says none (no number that is a guess)', m.figures().on === true && m.figures().now === null);
  run(m, 5000, 20, 2);
  const f = m.figures(5000);
  ok('fifty frames a second of 2 ms are counted as that', f.now.fps >= 40 && f.now.fps <= 51 && f.now.draw === 2 && f.now.gap === 900, f.now);
  run(m, 20000, 20, 2);
  ok('...the slow start is out of the last ten seconds, but stays in the worst', m.figures(20000).now.gap === 20 && m.figures(20000).now.fps === 50 && m.figures().worst.gap === 900, m.figures(20000));
  ok('...and in the last half minute', m.figures(20000).half.gap === 900 && m.figures(20000).half.seconds === 20);
  m.frame(t, 37.26);
  ok('the frame with the most drawing is the worst one', m.figures().worst.draw === 37.3 && m.figures().now.draw === 37.3);
  t += 1500;
  ok('a screen that stands still at this moment counts already', m.figures(t).now.gap === 1500 && m.figures(t).worst.gap === 900);
  m.long(70);
  m.long(55);
  m.long(1e7);
  ok('the longest time that the window stood still (a computer that slept is not one)', m.figures().worst.long === 70);
}
{
  t = 0;
  const m = make();
  run(m, 5000, 20, 1);
  m.away();
  const last = m.figures();
  t = 65000;
  ok('a screen that is not on the display keeps what it was, and says when that was', last.on === false && last.now.fps >= 49 && last.at === 1e12 + 5000 && m.figures().at === 1e12 + 5000 && m.figures().half === null, m.figures());
  m.away();
  m.frame(65000, 1);
  t = 65020;
  m.frame(65020, 1);
  ok('...the time that it was away is no slow frame, and the new figures start empty', m.figures().worst.gap === 20 && m.figures().now === null && m.figures().on === true);
}
{
  t = 0;
  const m = make();
  m.frame(0, 1);
  m.frame(61000, 1);
  ok('a computer that slept for a minute is no slow frame', m.figures(61000).worst.gap === 0);
  m.widget('stagetimer', 3);
  m.widget('stagetimer', 5.04);
  for (const x of ['a', 'b', 'c', 'd']) m.widget(x, 1);
  ok('the widgets that took most of the drawing: four of them, the most first', m.figures().widgets.length === 4 && JSON.stringify(m.figures().widgets[0]) === JSON.stringify({ type: 'stagetimer', ms: 8, max: 5 }), m.figures().widgets);
  for (let i = 0; i < 500; i++) m.widget('w' + i, 1);
  for (let i = 0; i < 100000; i++) m.frame(70000 + i * 16, 1);
  ok('what is kept does not grow: figures of a whole evening are as large as of a minute', JSON.stringify(m.figures(70000 + 1.6e6)).length < 700);
  m.open(123);
  ok('another rally starts the worst figures again', m.figures().since === 123 && m.figures().worst.gap === 0 && m.figures().worst.draw === 0 && m.figures().widgets.length === 0);
}
{
  const good = { on: true, at: 5, now: { seconds: 10, fps: 60, gap: 18, avg: 2, draw: 6 }, half: null, since: 1, worst: { gap: 40, draw: 7, long: 0 }, widgets: [{ type: 'stagetimer', ms: 5, max: 1 }] };
  ok('the figures of another window come through as they are', JSON.stringify(Meter.clean(good)) === JSON.stringify(good), Meter.clean(good));
  ok('...rubbish gives nothing', [null, 5, 'x', {}, { since: 'x' }, { since: NaN }].every(x => Meter.clean(x) === null));
  const odd = Meter.clean({ on: 'yes', since: 1, now: { fps: -5, gap: Infinity, seconds: 'x', draw: 1e12 }, worst: null, widgets: [{ type: '<img src=x>', ms: 1 }, null, { type: 'ok', ms: 'x' }] });
  ok('...and what is not a figure is no figure: numbers in their limits, only the names of widget types', odd.on === false && odd.now.fps === 0 && odd.now.gap === 0 && odd.now.draw === 60000 && odd.worst.gap === 0 && odd.widgets.length === 1 && odd.widgets[0].type === 'ok' && odd.widgets[0].ms === 0, odd);
}
{
  ok('no rally is open: nothing is measured since', Meter.rally() === null);
  Meter.opened();
  const at = Meter.rally();
  Meter.hall.frame(performance.now(), 1);
  ok('a rally that is opened starts the hall and Hall Control', at > 1e12 && Meter.hall.figures().since === at && Meter.page.figures().since === at && Meter.hall.figures().on === true);
  Meter.closed();
  ok('...and closing it ends that', Meter.rally() === null && Meter.hall.figures().on === false);
}
console.log(fails ? `\n${fails} FAILED` : '\nscreenmeter PASSED');
process.exit(fails ? 1 : 0);
