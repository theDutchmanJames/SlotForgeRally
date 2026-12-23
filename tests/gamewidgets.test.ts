// SlotForge Rally: the widgets of the rally game systems (renderer/gamewidgets.ts) and what the rally frame tells them: fuel, tyres with a puncture,
// damage, weather and the service card, on the clock and show only, and nothing while a system is off.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const W = require('../renderer/widgets.js'),
  R = require('../renderer/rallywidgets.js'),
  Sample = require('../renderer/rallysample.js'),
  F = require('../renderer/rallyframe.js'),
  B = require('../renderer/stagebinding.js'),
  H = require('../renderer/rally/hall.js'),
  Calls = require('../renderer/rallycalls.js'),
  Night = require('../tools/qa/fixtures/service-scene.cts');
type Any = any; // frames, events and widget options as the test makes them
R.register(W);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); // prettier-ignore
const on = (mode = 'show', change?: (e: Any) => void) => {
  const e = Sample.gameEvent(mode);
  change?.(e);
  return Sample.gameFrame('now', e);
};
const show = on('show'),
  clock = on('clock');
const draw = (type: string, f: Any, opt: Any = {}, stage = 4) =>
  R.content({ type, opt }, { rally: f.frame, nowUs: f.nowUs, rallyScreen: { ...B.screen(stage), classId: null } }).html as string;
const say = (type: string, f: Any, opt: Any = {}, stage = 4) => text(draw(type, f, opt, stage));

test('show only leaves every official time and place as it is; on the clock changes them', () => {
  const off = Sample.frame('now').frame;
  assert.equal(off.game, null);
  assert.deepEqual(show.frame.standings, off.standings);
  assert.deepEqual(show.frame.awards, off.awards);
  const bare = (c: Any) => Object.values(c).map((l: Any) => l.map(({ fx: _, ...x }: Any) => x));
  assert.deepEqual(bare(show.frame.cells), bare(off.cells));
  assert.notDeepEqual(clock.frame.standings, off.standings);
  assert.equal(show.frame.cells.e3[0].fx.how, 'show');
  assert.equal(clock.frame.cells.e3[0].fx.how, 'count');
  assert.ok(show.frame.stages.some((s: Any) => s.last?.shown?.length && !s.last.effects.length));
});

test('the frame stays plain data, and the game part only comes with a change', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(show.frame)), show.frame);
  const m = Sample.moment('now', Sample.gameEvent()),
    frames = F.create(Sample.source(m.hall)),
    a = frames.frame(m.nowUs),
    b = frames.frame(m.nowUs + 1000000);
  assert.equal(b.game, a.game, 'the same object while only the clocks run');
});

test('fuel: what is in the tank, what the next stage takes, and running dry', () => {
  const t = say('rafuel', show);
  assert.match(t, /Car 12 18\.0 L 18 L at service · needs \d\.\d L for Stage 4 Effect Show only \+\d(\.\d)? % weight/);
  const low = on('clock', e => {
    e.overrides.game.fuel.useLPerScaleKm = 3;
    e.service['e12@1'].fuelL = 2;
  });
  assert.match(say('rafuel', low), /2\.0 L Not enough for Snow Pass \(\d\.\d L\) · running dry = max time Effect On the clock/);
});

test('the service card: tyres, fuel and repair against the budget', () => {
  assert.match(say('rafuel', show, { look: 'service' }), /Service · car 12 30 min budget Tyres Gravel soft new set · 4 min Fuel 18 L 3 min Repair Suspension level 1 · 6 min Used 13 of 30 min 17:00 left/); // prettier-ignore
});

test('tyres: the wrong ones, and a puncture whose sum is right', () => {
  assert.match(say('ratyres', show), /100% Gravel soft New set at service · next: light snow Wrong for light snow \+\d/);
  // (just after the run: the two stages car 5 drove later that evening are left out)
  const then = (scene: Any) => {
    scene.snapshot.runs = scene.snapshot.runs.filter((r: Any) => r.entryId !== 'e5' || r.stage === 3);
    return scene;
  };
  const scene = then(Night.puncture()),
    hall = H.restore(scene.snapshot, 0),
    f = { frame: F.create({ hall }).frame(0), nowUs: 0 };
  const flat = say('ratyres', f, { carNo: 5 });
  assert.match(flat, /Car 5 · Twin Ridge Puncture · lap 1, lane 2 52\.18 \+1\.22 = 53\.40 Measured · puncture · stage time Effect On the clock Seed 24827/); // prettier-ignore
  const p = f.frame.game.cars.e5.puncture;
  assert.equal(p.measuredUs + p.us + p.otherUs, p.totalUs);
  const only = then(Night.puncture('show')),
    g = { frame: F.create({ hall: H.restore(only.snapshot, 0) }).frame(0), nowUs: 0 };
  assert.match(say('ratyres', g, { carNo: 5 }), /52\.18 \+1\.22, not counted Effect Show only/);
});

test('damage: repaired at service, and a car that is out', () => {
  assert.match(say('radamage', show), /Suspension repaired Engine 0 Gearbox 0 Effect Show only Repaired at service, 6 min/);
  const out = on('clock', e => e.damage.push({ ...e.damage[0], entryId: 'e13', stage: 3, part: 'engine', levels: 3 }));
  assert.match(say('radamage', out, { carNo: 13 }), /Engine 3 · out Source Hit the barrier Result (Max time|Out of the rally)/);
});

test('weather: every stage now, through the night, and one stage', () => {
  assert.match(say('raweather', show), /Conditions now Entered by hand Dry Stage 1 .*Light snow Stage 4 Damp Stage 5 · then wet/);
  const night = draw('raweather', show, { show: 'slots' });
  assert.match(text(night), /20:30 · now/);
  assert.equal(night.match(/rw-gfc/g)?.length, 5, 'only the slot that has not begun is a forecast');
  assert.match(say('raweather', show, { show: 'one' }, 5), /Harbour Sprint · now Damp Tarmac · /);
});

test('a system that is off draws nothing on a live screen; the editor still has a picture of it', () => {
  const some = on('show', e => (e.overrides.game.fuel.mode = 'off'));
  assert.equal(draw('rafuel', some), '');
  assert.ok(draw('ratyres', some));
  const real = { frame: { ...Sample.frame('now').frame, event: { ...Sample.frame('now').frame.event, id: 'my-rally' } }, nowUs: 0 };
  for (const type of ['rafuel', 'ratyres', 'radamage', 'raweather']) {
    assert.equal(draw(type, real), '', type);
    assert.match(W.def(type).sample(null, {}), /^<div class="rw /, type);
  }
});

test('names are escaped', () => {
  const bad = '<img src=x>',
    f = structuredClone(clock);
  for (const c of Object.values(f.frame.cars) as Any[]) ((c.name = bad), (c.car = bad));
  for (const s of f.frame.stages) s.name = bad;
  for (const c of Object.values(f.frame.game.cars) as Any[]) {
    c.tyres.name = bad;
    c.damage.parts.forEach((p: Any) => (p.from = bad));
    if (c.service) c.service.tyres = bad;
  }
  for (const [t, o] of [['rafuel', {}], ['rafuel', { look: 'service' }], ['ratyres', {}], ['radamage', {}], ['raweather', { show: 'one' }], ['raweather', { show: 'slots' }]] as Any) assert.ok(!draw(t, f, o).includes('<img'), t); // prettier-ignore
});

test('the commentary: a puncture, a broken car, late from service, and rain that is coming', () => {
  const said: [string, Any][] = [];
  let f: Any = structuredClone(show.frame);
  f.stages.forEach((s: Any) => s.state === 'Countdown' && (s.state = 'Idle'));
  const c = Calls.create({ frame: () => f, say: (_s: Any, id: string, vars: Any) => (said.push([id, vars]), true) });
  c.look();
  f = structuredClone(f);
  f.game.cars.e2.puncture = { stage: 3 };
  f.game.cars.e13.damage = { ...f.game.cars.e13.damage, out: 'loop', parts: [{ part: 'engine', name: 'Engine', level: 3 }] };
  c.look();
  assert.deepEqual(said.map(x => [x[0], x[1].no, x[1].part]), [['rpuncture', 2, undefined], ['rbroken', 13, 'engine']]); // prettier-ignore
  said.length = 0;
  f = structuredClone(f);
  Object.assign(f.game.cars.e3.service, { open: true, lateMin: 2 });
  c.look();
  f = structuredClone(f);
  f.game.cars.e3.service.open = false;
  c.look();
  assert.deepEqual(said.filter(x => x[0] === 'rservicelate').map(x => [x[1].no, x[1].minutes]), [[3, 2]]); // prettier-ignore
  said.length = 0;
  f = structuredClone(f);
  f.game.weather[1].slots[4] = { ...f.game.weather[1].slots[4], state: 'wet', text: 'Wet' };
  c.look();
  assert.deepEqual(said, [['rforecast', { stage: 2, stagename: 'Quarry Climb', group: '', weather: 'Rain' }]]);
  said.length = 0;
  f = { ...structuredClone(f), game: null };
  c.look();
  assert.deepEqual(said, [], 'switched off: no news');
});

test('the styles of the game widgets give no class of the rally widgets a second meaning', () => {
  // (the row of the Damage widget was once called as the class for "fills the height": it put a grey box behind seven other widgets)
  const fs = require('node:fs'),
    path = require('node:path');
  const last = (file: string): { selector: string; classes: string[] }[] =>
    [...fs.readFileSync(path.join(__dirname, '..', 'renderer', file), 'utf8').replace(/\/\*[^]*?\*\//g, '').matchAll(/([^{}]+)\{/g)] // prettier-ignore
      .flatMap(m => m[1].split(/,(?![^()]*\))/))
      .map(x => ({ selector: x.trim(), classes: [...x.trim().split(/[\s>+~]+/).pop()!.matchAll(/\.(rw-[\w-]+)/g)].map(c => c[1]) })); // prettier-ignore
  const theirs = new Set(last('rallywidgets.css').flatMap(r => r.classes));
  assert.ok(theirs.has('rw-grow') && theirs.size > 200, 'the classes of the rally widgets were read');
  // (inside a widget of the game, named by a class of its own, they may look different: .rw-gfuel .rw-fig)
  const own = (selector: string) => [...selector.matchAll(/\.(rw-[\w-]+)/g)].some(c => !theirs.has(c[1]));
  assert.deepEqual(last('gamewidgets.css').filter(r => r.classes.some(c => theirs.has(c)) && !own(r.selector)).map(r => r.selector), []); // prettier-ignore
});
