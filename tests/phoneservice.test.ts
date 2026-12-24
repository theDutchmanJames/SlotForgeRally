// "Racers choose on their phone": what a phone gets of the service (only the car it follows, and only while the club has switched it on), which cards the
// server takes from it (a fixed list of fields and values), and what the desk does with them (hall/serviceask.ts). Through the real server, on the night of
// the service examples: group A is between its loops, car 7 has worn tyres and a bent suspension, car 5 a gearbox at level 2.
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict'),
  http = require('node:http'),
  path = require('node:path');
const { createServer } = require('../main/server.js'),
  Cut = require('../main/rally-cut.js'),
  S = require('../renderer/screenset.js'),
  F = require('../renderer/rallyframe.js'),
  G = require('../renderer/rallygame.js'),
  P = require('../renderer/phonecard.js'),
  Ask = require('../renderer/hall/serviceask.js'),
  Mine = require('../renderer/phonerun.js'),
  Phone = require('../renderer/hall/hallphone.js'),
  Card = require('../renderer/hall/servicecard.js'),
  Pages = require('../renderer/livephones.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Night = require('../tools/qa/fixtures/service-scene.cts');
type Any = any; // wire data and the engine's records
const root = path.join(__dirname, '..');

const settings: Any = { netPassword: '', livePages: {} };
function open(scene: Any = Night.service()) {
  const hall = H.restore(scene.snapshot, 0),
    s: Any = Run.create({ hall, clock: Run.clock({ wall: scene.wall, us: 0, steady: () => 0 }), store: Store.memory() });
  s.start();
  const on = () => ({ service: settings.phoneService === true, atOnce: settings.phoneServiceNow === true, effects: settings.phoneService === true || settings.phoneEffects === true }), // prettier-ignore
    frames = F.create({ hall, phone: () => (on().service ? Ask.frame(s, on().atOnce) : null), effects: () => (on().effects ? Mine.of(s.scene(1)) : null), asks: () => (on().service ? Ask.list(s) : null) }); // prettier-ignore
  return {
    s,
    hall,
    on,
    frame: (): Any => frames.frame(0),
    stop: (id: string, loop = 1) => G.stopsOf(G.ofScene(s.scene(1)), id).find((v: Any) => v.loop === loop)
  };
}
const night = open(),
  got: Any[] = [];
const server = createServer({
  root: path.join(root, 'renderer'),
  appRoot: root,
  schema: {},
  getSettings: () => settings,
  list: () => [],
  customFields: () => [],
  getLive: () => ({}),
  onCommand: () => {},
  failDelay: 1,
  rally: {
    whole: () => ({ t: 'all', sid: 's', rate: 1, frame: night.frame() }),
    screen: () => null,
    paused: () => false,
    pages: () => S.pages(settings.livePages),
    onCommand: async (c: Any) => Phone.run(night.s, c),
    service: () => settings.phoneService === true,
    effects: () => settings.phoneService === true || settings.phoneEffects === true,
    onCard: async (c: Any) => (got.push(c), Ask.run(night.s, c, night.on()))
  }
});
let port = 0;
const ready = server.listen(0, '127.0.0.1').then((p: number) => (port = p));
const lines: Any[] = []; // (every phone that listens: one a failed test left open would keep the run waiting)
after(async () => {
  for (const r of lines) r.destroy();
  server.close();
  await night.s.stop();
});
const post = async (url: string, body: unknown): Promise<[number, Any]> => {
  await ready;
  const r = await fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); // prettier-ignore
  return [r.status, await r.json()];
};
// a phone that follows a car: the frame as it has it now
async function phone(car: string): Promise<Any> {
  await ready;
  let f: Any = null,
    id = '';
  const req = http.get({ host: '127.0.0.1', port, path: '/events?rally=1', headers: { 'User-Agent': '(iPhone) Safari' } }, (res: Any) => {
    let text = '';
    res.on('data', (d: Buffer) => {
      text += d;
      for (let i; (i = text.indexOf('\n\n')) >= 0; text = text.slice(i + 2)) {
        const m = /^event: (\w+)\ndata: (.*)$/s.exec(text.slice(0, i)),
          v = m && JSON.parse(m[2]);
        if (m?.[1] === 'hello') id = v.id;
        if (m?.[1] === 'rally') f = v.t === 'all' ? v.frame : v.t === 'patch' ? F.apply(f, v.patch) : f;
      }
    });
  });
  req.on('error', () => {});
  lines.push(req);
  while (!id || !f) await new Promise(r => setTimeout(r, 5));
  const here = (view: string, of = '') => post('/api/here', { id, view, of });
  if (car) await here('mycar', car);
  const now = async () => (server.rally({ t: 'all' }), await new Promise(r => setTimeout(r, 40)), f);
  return { id, here, now, send: (card: Any, more: Any = {}) => post('/api/service', { id, car, loop: 1, card, ...more }), close: () => req.destroy() }; // prettier-ignore
}
const SEVEN = { tyres: 'gravelSoft', fuelL: 18, repair: ['suspension'] };

test('switched off (the default): no phone gets a service card, and none is taken', async () => {
  assert.equal(night.frame().phone, null);
  const a = await phone('7');
  assert.equal((await a.now()).phone, null);
  assert.deepEqual(await a.send(SEVEN), [403, { ok: false, error: 'Choosing on the phone is switched off.' }]);
  // (also when the main window still has the cards in its frame: the server looks at the setting itself)
  settings.phoneService = true;
  const f = night.frame();
  assert.ok(f.phone.cars.e7);
  settings.phoneService = false;
  assert.equal(Cut.cutter(Cut.ofPages(S.pages({}), true))(f).phone, null, 'no page asks for it');
  assert.equal(Cut.cutter(Cut.PARTS)(f).phone, null, 'and without the number of a car there is none');
  assert.ok(!Cut.VALUES.includes('mycard') && !Object.values(Cut.PAGE).flat().includes('mycard') && !Object.values(Cut.WIDGET).flat().includes('mycard')); // prettier-ignore
  assert.deepEqual(got, []);
  a.close();
});

test('switched on: a phone gets the service of the car it follows, and of no other car', async () => {
  settings.phoneService = true;
  const a = await phone('7'),
    b = await phone('5'),
    none = await phone('');
  const f = await a.now();
  assert.deepEqual(Object.keys(f.phone.cars), ['e7']);
  assert.deepEqual(Object.keys((await b.now()).phone.cars), ['e5']);
  assert.equal((await none.now()).phone, null, 'a phone on the first page');
  assert.equal(f.game, null, 'nothing else of the game');
  assert.ok(!JSON.stringify(f.phone).includes('"by"'), 'nor who gave a card');
  // another car: that one, and the first is gone; another page, a car that is not there, or My car switched off: nothing
  await a.here('mycar', '5');
  assert.deepEqual(Object.keys((await a.now()).phone.cars), ['e5']);
  for (const [view, of] of [
    ['standings', '7'],
    ['mycar', ''],
    ['mycar', '99']
  ]) {
    // prettier-ignore
    await a.here(view, of);
    assert.equal((await a.now()).phone, null, `${view} ${of}`);
  }
  await a.here('mycar', '7');
  settings.livePages = { mycar: false };
  assert.equal((await a.now()).phone, null, 'My car is off');
  assert.equal((await a.send(SEVEN))[0], 403);
  settings.livePages = {};
  settings.phoneService = false;
  server.rallyRefresh();
  await new Promise(r => setTimeout(r, 30));
  assert.equal((await b.now()).phone, null, 'switched off again');
  settings.phoneService = true;
  for (const p of [a, b, none]) p.close();
});

test('the server takes only known fields with known values, and only for the car of that phone', async () => {
  const a = await phone('7'),
    bad: Any[] = [
      { ...SEVEN, levels: { suspension: 1 } },
      { ...SEVEN, inTime: true },
      { ...SEVEN, by: 'Director' },
      { ...SEVEN, wall: 1 },
      { ...SEVEN, wear: 0 },
      { ...SEVEN, tyres: 'rocket' },
      { ...SEVEN, tyres: ['keep'] },
      { ...SEVEN, tyres: '__proto__' },
      { ...SEVEN, fuelL: 18.5 },
      { ...SEVEN, fuelL: -1 },
      { ...SEVEN, fuelL: 151 },
      { ...SEVEN, fuelL: 1 }, // (less than there is in the tank)
      { ...SEVEN, fuelL: '18' },
      { ...SEVEN, repair: ['engine'] }, // (nothing is wrong with it)
      { ...SEVEN, repair: ['suspension', 'suspension'] },
      { ...SEVEN, repair: 'suspension' },
      { ...SEVEN, spare: 1 },
      { tyres: 'keep' },
      [],
      null,
      'keep'
    ];
  assert.ok(night.stop('e7').stop.before.fuelL > 1);
  const before = got.length;
  for (const card of bad.slice(0, 18)) assert.equal((await a.send(card))[0], 400, JSON.stringify(card));
  for (const card of bad) assert.equal(P.check(night.stop('e7'), night.hall.cfg().game, card), null, JSON.stringify(card));
  a.close();
  const b = await phone('7');
  assert.deepEqual(await b.send(SEVEN, { car: '5' }), [403, { ok: false, error: 'A phone can only choose for the car it follows.' }]);
  assert.equal((await b.send(SEVEN, { id: 'x' }))[0], 403, 'nobody that follows');
  assert.equal((await b.send(SEVEN, { loop: 2 }))[0], 409);
  assert.equal((await b.send(SEVEN, { loop: 0 }))[0], 409);
  await b.here('standings', '');
  assert.equal((await b.send(SEVEN))[0], 403, 'not on its My car page');
  await b.here('mycar', '7');
  assert.equal(got.length, before, 'nothing of this reached the main window');
  // more cards in a minute than anybody presses
  const codes = [];
  for (let i = 0; i < 21; i++) codes.push((await b.send({ ...SEVEN, tyres: 'rocket' }))[0]);
  assert.equal(codes[20], 429);
  b.close();
});

test('a system that is off takes nothing', async () => {
  const x = open(Night.service({ fuel: { mode: 'off' }, damage: { mode: 'off' }, tyres: { mode: 'off' } })),
    rules = x.hall.cfg().game,
    s = x.stop('e7');
  assert.deepEqual(P.check(s, rules, P.start(s)), P.start(s));
  for (const c of [{ tyres: 'gravelSoft' }, { fuelL: 18 }, { repair: ['suspension'] }, { spare: true }]) assert.equal(P.check(s, rules, { ...P.start(s), ...c }), null, JSON.stringify(c)); // prettier-ignore
  await x.s.stop();
});

test('a card from a phone waits for the desk: accepted, refused, or the desk chooses itself', async () => {
  const a = await phone('7'),
    own = (id: string) => night.hall.event().service[id + '@1'];
  assert.deepEqual(await a.send(SEVEN), [200, { ok: true }]);
  assert.deepEqual(got.at(-1), { entryId: 'e7', loop: 1, card: SEVEN, device: 'iPhone · Safari' });
  assert.equal(own('e7'), undefined, 'nothing is chosen yet');
  assert.equal((await a.now()).phone.cars.e7.ask.state, 'waiting');
  const x = G.ofScene(night.s.scene(1)),
    html = Card.card(x, night.stop('e7'), G.EMPTY, '', Ask.askOf(night.s, { entryId: 'e7', loop: 1 }));
  assert.match(html, /Sent from a phone.*data-sv="accept"/s);
  // sent again: the new one, and one line at the desk
  await a.send({ ...SEVEN, fuelL: 20 });
  assert.deepEqual(Ask.waiting(night.s).map((v: Any) => v.card.fuelL), [20]); // prettier-ignore
  Ask.refuse(night.s, { entryId: 'e7', loop: 1 });
  assert.equal((await a.now()).phone.cars.e7.ask.state, 'refused');
  assert.equal(own('e7'), undefined);
  assert.match(Ask.accept(night.s, { entryId: 'e7', loop: 1 }), /does not wait/);
  await a.send(SEVEN);
  assert.equal(Ask.accept(night.s, { entryId: 'e7', loop: 1 }), '');
  assert.deepEqual([own('e7').fuelL, own('e7').by], [18, 'Phone, accepted by ' + night.s.ctx().by]);
  assert.equal(Card.status(night.stop('e7'), x)[0], 'Sent from phone');
  assert.equal((await a.now()).phone.cars.e7.ask.state, 'accepted');
  // the desk chooses while a card waits: that is what counts
  await a.send({ ...SEVEN, tyres: 'keep' });
  assert.equal(Ask.keep(night.s, 'e7', 1, { ...SEVEN, fuelL: 25 }), '');
  assert.equal((await a.now()).phone.cars.e7.ask.state, 'desk');
  assert.deepEqual([own('e7').fuelL, Ask.waiting(night.s).length], [25, 0]);
  a.close();
});

test('counting at once: a second setting; a card of the desk is never written over', async () => {
  const a = await phone('2'),
    keep = { tyres: 'keep', fuelL: 0, repair: [] };
  settings.phoneServiceNow = true;
  assert.equal((await a.send({ ...keep, fuelL: 30 }))[0], 200);
  assert.deepEqual([night.hall.event().service['e2@1'].by, Ask.waiting(night.s).length], ['Phone (iPhone · Safari)', 0]);
  await a.send({ ...keep, fuelL: 31 });
  assert.equal(night.hall.event().service['e2@1'].fuelL, 31, 'its own card it may change');
  Ask.keep(night.s, 'e2', 1, { ...keep, fuelL: 40 });
  await a.send({ ...keep, fuelL: 32 });
  assert.deepEqual(
    [night.hall.event().service['e2@1'].fuelL, Ask.waiting(night.s).length],
    [40, 1],
    'the card of the desk stays; this one waits'
  );
  settings.phoneServiceNow = false;
  a.close();
});

test('the Director accepts and refuses a card on a phone: behind the password, and only the card that was on the page', async () => {
  const a = await phone('5'),
    dir = await phone('');
  settings.netPassword = 'let me in';
  const keep = { tyres: 'keep', fuelL: 0, repair: [] },
    ask = () => night.frame().asks?.find((v: Any) => v.entryId === 'e5'),
    press = (name: string, more: Any = {}, token = '') => post('/api/rally', { token, cmd: { stage: 1, commands: [name], args: { entryId: 'e5', loop: 1, sent: ask()?.wall, ...more } } }); // prettier-ignore
  assert.equal((await a.send({ ...keep, fuelL: 30 }))[0], 200);
  assert.match(ask().text, /keep the tyres.*30 L/);
  assert.match(ask().time, /^\d+:\d\d of 30:00/);
  // without the login: not in the cut, and no press is taken
  await dir.here('director', '1');
  assert.equal((await dir.now()).asks, null, 'the Director page before the login');
  assert.equal((await a.now()).asks, null, 'a racer');
  assert.deepEqual(
    [(await dir.now()).desk, (await a.now()).desk],
    [null, null],
    'the rules of the Director page: nobody without the login'
  );
  for (const token of ['', 'x'.repeat(48)]) assert.equal((await press('acceptCard', {}, token))[0], 401);
  assert.ok(ask(), 'it still waits');
  const { token } = (await post('/api/auth', { password: 'let me in' }))[1];
  await post('/api/here', { id: dir.id, view: 'director', of: '1', token });
  const seen = await dir.now();
  assert.ok(seen.asks.some((v: Any) => v.entryId === 'e5'));
  assert.equal(seen.desk.rules[0].id, 'wrongConfig');
  assert.match(
    Pages.DRAW.director({ f: seen, now: 0, me: null, tab: '1', pages: S.pages({}), buzz: false }),
    /data-ask="acceptCard" data-car="e5"/
  );
  for (const more of [{ loop: -1 }, { loop: '1' }, { sent: 'x' }, { sent: undefined }, { entryId: undefined }]) assert.equal((await press('acceptCard', more, token))[0], 400, JSON.stringify(more)); // prettier-ignore
  assert.match((await press('acceptCard', { sent: 1 }, token))[1].error, /sent another card meanwhile/);
  assert.equal(night.hall.event().service['e5@1'], undefined);
  assert.deepEqual(await press('refuseCard', {}, token), [200, { ok: true }]);
  assert.equal((await a.now()).phone.cars.e5.ask.state, 'refused');
  assert.match((await press('acceptCard', { sent: 1 }, token))[1].error, /does not wait/);
  await a.send({ ...keep, fuelL: 31 });
  assert.deepEqual(await press('acceptCard', {}, token), [200, { ok: true }]);
  assert.deepEqual([night.hall.event().service['e5@1'].fuelL, night.hall.event().service['e5@1'].by], [31, 'Phone, accepted by Director (phone)']); // prettier-ignore
  settings.netPassword = '';
  for (const p of [a, dir]) p.close();
});

test('the runs with their effects: a phone gets it of the car it follows, and only when the club lets it', async () => {
  const x = open(Night.puncture('clock')),
    all = Mine.of(x.s.scene(1)),
    r = x.hall.results().find((v: Any) => v.runId === `e5@${all.e5[0].stage}`);
  // the sum is the stage time of the engine; the line says where
  const added = all.e5[0].lines.filter((l: Any) => l.counted).reduce((n: number, l: Any) => n + l.us, 0);
  assert.deepEqual([all.e5.length, all.e5[0].stage, r.measuredUs, r.shownUs], [1, 3, 52184000, 53400000]);
  assert.ok(added > 0 && Math.abs(r.measuredUs + added - r.shownUs) <= 10000);
  assert.match(all.e5[0].lines[0].label, /^Puncture · lap \d/);
  assert.ok(!JSON.stringify(all).includes('seed'), 'how it was drawn stays in Results');
  const off = open(Night.at('20:27', {}));
  assert.equal(Mine.of(off.s.scene(1)), null, 'the game systems are off');
  await off.s.stop();
  // the page
  settings.phoneEffects = true;
  settings.phoneService = false;
  const f = structuredClone(x.frame()),
    html = (tab = 'all') => Pages.DRAW.mycar({ f, now: 0, me: 'e5', tab, pages: S.pages({}), buzz: true });
  assert.equal(f.phone, null, 'the service cards stay off');
  assert.match(html('run'), /Measured.*Puncture · lap \d.*Stage time.*Total after/s);
  assert.ok(!html('run').includes('My Service card'));
  f.effects.e5[0].lines[0].label = f.effects.e5[0].lines[0].hint = f.cars.e5.car = f.cars.e5.name = '<img src=x onerror=alert(1)>';
  assert.ok(!html('run').includes('<img'));
  await x.s.stop();
  // through the server (the night of the service examples: every car that ran has effects)
  const one = Object.keys(Mine.of(night.s.scene(1)));
  assert.ok(one.length > 2);
  const no = (id: string) => String(night.frame().cars[id].no),
    a = await phone(no(one[0])),
    none = await phone('');
  assert.deepEqual(Object.keys((await a.now()).effects), [one[0]]);
  assert.equal((await none.now()).effects, null);
  await a.here('mycar', no(one[1]));
  assert.deepEqual(Object.keys((await a.now()).effects), [one[1]]);
  await a.here('standings', no(one[1]));
  assert.equal((await a.now()).effects, null);
  // (also when the frame still has them: the server looks at the setting itself)
  await a.here('mycar', no(one[1]));
  const f2 = night.frame();
  settings.phoneEffects = false;
  assert.equal(Cut.cutter(Cut.ofPages(S.pages({}), true))(f2).effects, null, 'no page asks for it');
  server.rallyRefresh();
  assert.equal((await a.now()).effects, null, 'switched off');
  settings.phoneService = true;
  for (const p of [a, none]) p.close();
});

test('from the moment the car is called nothing is taken, and a card that waited is too late', async () => {
  const a = await phone('7');
  await a.send(SEVEN);
  assert.ok(Ask.waiting(night.s).some((v: Any) => v.entryId === 'e7'));
  const next = night.stop('e7').next[0].stage,
    o = night.s.command(next, 'call', { entryId: 'e7', override: true, reason: 'for the test' });
  assert.ok(!o.error, o.error);
  assert.equal((await a.now()).phone.cars.e7.ask.state, 'late');
  assert.deepEqual(await a.send(SEVEN), [409, { ok: false, error: 'Your car was called: this service is closed.' }]);
  // (a phone that was a moment behind: the main window looks again)
  assert.match(Ask.run(night.s, { entryId: 'e7', loop: 1, card: SEVEN, device: 'x' }, night.on()).error, /was called/);
  assert.notEqual(Ask.accept(night.s, { entryId: 'e7', loop: 1 }), '');
  assert.equal(night.hall.event().service['e7@1'].fuelL, 25, 'the card of the desk still counts');
  a.close();
});

test('the page: it opens on the card at service, the numbers are the ones of the desk, and every name is escaped', async () => {
  const x = open(),
    f = structuredClone(x.frame()),
    view = (tab: string, card: Any = null, error = '') => Pages.DRAW.mycar({ f, now: 0, me: 'e7', tab, pages: S.pages({}), buzz: true, card, error }); // prettier-ignore
  const seven = view('all', SEVEN)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  for (const t of ['Service card · after loop 1', '13:00', 'of 30:00 used', '17:00 left', 'On time', 'worn 62 %', 'The desk sees your choice and accepts it']) assert.ok(seven.includes(t), `${t} in ${seven}`); // prettier-ignore
  assert.match(view('time'), /My time card/);
  let c = P.start(f.phone.cars.e7.stop);
  for (const b of ['tyre:gravelSoft', 'more', 'part:suspension', 'spare']) c = P.press(f.phone.cars.e7.stop, f.phone.rules, c, b);
  assert.ok(P.check(x.stop('e7'), x.hall.cfg().game, P.send(x.stop('e7'), c)), 'what the buttons make is taken');
  const bad = '<img src=x onerror=alert(1)>"';
  for (const s of f.stages) s.name = bad;
  f.phone.cars.e7.causes.suspension = bad;
  f.cars.e7.name = bad;
  f.phone.rules.tyres.table = { [bad]: { label: bad, gravel: 0, tarmac: 0, snow: 0, wet: 0 }, ...f.phone.rules.tyres.table };
  assert.ok(!view('card', SEVEN, bad).includes('<img'));
  f.phone = f.effects = null;
  assert.match(view('all'), /My time card/, 'switched off: the page as it was');
  await x.s.stop();
});

test('level 3: only the service within the time mends by one level, and the phone says so', async () => {
  const scene = Night.service({ service: { mode: 'clock', nobodyChooses: 'inTime', budgetMin: 8 } });
  for (const d of scene.snapshot.event.damage) if (d.entryId === 'e7') d.levels = 3;
  const x = open(scene),
    s = x.stop('e7'),
    f = x.frame();
  const auto = G.autoFor(G.ofScene(x.s.scene(1)), s);
  if (auto.levels?.suspension === 1) {
    f.phone.cars.e7.stop.own = auto;
    assert.match(P.html(f, 'e7'), /mended by one level only, within the time: level 2 stays/);
  } else assert.fail('the example mends by one level: ' + JSON.stringify(auto));
  await x.s.stop();
});
