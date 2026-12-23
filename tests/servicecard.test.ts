// SlotForge Rally: the service cards (renderer/hall/servicecard.ts) as they are drawn, how they are kept with the event (hallrun.ts), and their words in
// the audit trail. The three cards of ENGINE-SPEC §9.3: car 7 in time, car 5 three minutes late, car 2 by itself.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Card = require('../renderer/hall/servicecard.js'),
  G = require('../renderer/rallygame.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Night = require('../tools/qa/fixtures/service-scene.cts');
type Any = any; // the engine's records

const plain = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); // prettier-ignore
const who = { by: 'Director', wall: 0 };
function open(scene: Any = Night.service()) {
  const hall = H.restore(scene.snapshot, 0),
    store = Store.memory(),
    s: Any = Run.create({ hall, clock: Run.clock({ wall: scene.wall, us: 0, steady: () => 0 }), store });
  s.start();
  const x = () => G.ofScene(s.scene(1));
  return { hall, store, s, x, stop: (id: string, loop = 1) => G.stopsOf(x(), id).find((v: Any) => v.loop === loop) };
}

test('car 7: thirteen of thirty minutes; the card says what every choice takes', () => {
  const { x, stop, s } = open(),
    t = plain(Card.card(x(), stop('e7'), { tyres: 'snow', fuelL: 18, repair: ['suspension'] }));
  assert.match(t, /Lotte Visser/);
  assert.match(t, /13:00 of 30:00 used · 17:00 left/);
  assert.match(t, /Hit the barrier/);
  assert.match(t, /Keep this set/);
  return s.stop();
});

test('car 5 is three minutes late, and the card says what could wait; a system that is off has no part of the card', () => {
  const a = open(),
    card = { tyres: 'gravelHard', fuelL: 12, repair: ['gearbox'] };
  const t = plain(Card.card(a.x(), a.stop('e5'), card));
  assert.match(t, /33:00 of 30:00 used · 3:00 over/);
  assert.match(t, /\+30\.00/);
  assert.match(t, /Leave the gearbox for later|Keep the tyres for later/);
  const b = open(Night.service({ fuel: { mode: 'off' }, damage: { mode: 'off' } })),
    u = plain(Card.card(b.x(), b.stop('e7'), { tyres: 'keep', fuelL: 0, repair: [] }));
  assert.ok(!/Fuel for|Repairs/.test(u), u);
  assert.match(u, /Tyres/);
  return Promise.all([a.s.stop(), b.s.stop()]);
});

test('names and reasons of the database are escaped', () => {
  const bad = '<img src=x onerror=alert(1)>"\'&',
    scene = Night.service();
  for (const e of scene.snapshot.event.entries) ((e.driverName = bad), (e.carName = bad));
  for (const st of scene.snapshot.event.stages) st.name = bad;
  for (const d of scene.snapshot.event.damage) d.reason = bad;
  const { x, stop, s } = open(scene),
    park = G.parks(x()).find((p: Any) => p.loop === 1);
  const html = [Card.card(x(), stop('e7'), G.EMPTY, bad), Card.list(x(), park, 'e7'), Card.weather(x(), () => 0)].join('');
  assert.ok(!html.includes('<img'), 'no name becomes an element');
  return s.stop();
});

test('a kept card goes with the event into the storage, with its minutes and penalty, and is there again after opening', async () => {
  const { hall, store, x, s, stop } = open(),
    keep = (id: string, card: Any) => s.take(hall.change((_: Any) => G.setCard(x(), id, 1, card, who), s.ctx()));
  assert.ok(!keep('e5', { tyres: 'gravelHard', fuelL: 12, repair: ['gearbox'], by: 'Director' }).error);
  await s.saved();
  const kept: Any = Object.values(store.kept.events)[0],
    row = kept.service.find((r: Any) => r.entryId === 'e5' && r.loop === 1);
  assert.deepEqual([row.minutes, row.lateMin, row.penaltySec, row.card.tyres], [33, 3, 30, 'gravelHard']);
  assert.deepEqual(kept.event.service['e5@1'].repair, ['gearbox']);
  const again = open({ snapshot: hall.snapshot(), wall: s.ctx().wall });
  assert.equal(again.stop('e5').own.fuelL, 12);
  assert.equal(stop('e5').state, 'open');
  await Promise.all([s.stop(), again.s.stop()]);
});

test('with every system off there is nothing to do at service, and no time changes', () => {
  const off = Object.fromEntries(['service', 'fuel', 'tyres', 'damage', 'weather'].map(k => [k, { mode: 'off' }])),
    { x, s, hall } = open(Night.service(off));
  assert.equal(G.isOn(hall.cfg()), false);
  assert.deepEqual(G.stopsOf(x(), 'e7'), []);
  assert.ok(hall.results().every((r: Any) => !r.effects?.length));
  return s.stop();
});
test('a car that is called late from service: the desk says it until the run has the penalty; shown only, it says so', async () => {
  const D = require('../renderer/hall/stagedesk.js'),
    { plain } = require('./resultsscene'),
    { hall, s, x } = open(),
    band = (stage: number) => plain(D.band(D.deskOf(s.scene(1), stage), s.scene(1)).sub);
  s.take(hall.change((_: Any) => G.setCard(x(), 'e5', 1, { tyres: 'gravelSoft', fuelL: 14, repair: ['gearbox'], by: 'Director' }, who), s.ctx())); // prettier-ignore
  const plan = G.stopsOf(x(), 'e5')[1].next[0].stage;
  assert.deepEqual(G.lateFor(x(), 'e5', plan), { min: 3, sec: 30, counted: true });
  assert.equal(G.lateFor(x(), 'e5', G.stopsOf(x(), 'e5')[0].next[0].stage), null, 'a re-run of a stage before the service is not late');
  const o = s.command(plan, 'call', { entryId: 'e5', override: true, reason: 'for the test' });
  assert.ok(!o.error, o.error);
  assert.match(band(plan), /^3 min late from service: \+30 s · .Car 5 to the line/);
  const cfg = x().cfg,
    show = { ...x(), cfg: { ...cfg, game: { ...cfg.game, service: { ...cfg.game.service, mode: 'show' } } } };
  assert.equal(G.lateFor(show, 'e5', plan).counted, false);
  assert.equal(G.lateFor({ ...x(), cfg: { ...cfg, game: { ...cfg.game, service: { ...cfg.game.service, mode: 'off' } } } }, 'e5', plan), null); // prettier-ignore
  await s.stop();
});
test('automatic within the service time: the card and the question say what stays damaged', () => {
  const { x, stop, s } = open(Night.service({ service: { mode: 'clock', nobodyChooses: 'inTime', budgetMin: 20 } })),
    c = G.autoFor(x(), stop('e5')),
    look = G.look(x(), stop('e5'), c);
  assert.deepEqual([c.inTime, look.lateMin, look.left.parts], [true, 0, [{ part: 'gearbox', was: 2, level: 2 }]]);
  const card = plain(Card.card(x(), stop('e5'), c));
  assert.match(card, /Not everything fits in 20 minutes: the gearbox stays at level 2\./);
  assert.match(Card.autoText(x(), stop('e5')), /Not everything fits in 20 minutes: the gearbox stays at level 2\./);
  // a broken part: one level is mended, and the card shows it with what it takes
  const broken = Night.service({ service: { mode: 'clock', nobodyChooses: 'inTime' } });
  broken.snapshot.event.damage = [Night.hit(5, 'engine', 3, 3, 'Oil pressure')];
  const b = open(broken),
    say = plain(Card.card(b.x(), b.stop('e5'), G.autoFor(b.x(), b.stop('e5'))));
  assert.match(say, /mended by one level only, within the time: level 2 stays/);
  assert.match(say, /the engine is mended by one level only, to level 2/);
  // everything fits: nothing to say
  assert.ok(!plain(Card.card(x(), stop('e7'), G.autoFor(x(), stop('e7')))).includes('Not everything'));
  return Promise.all([s.stop(), b.s.stop()]);
});
