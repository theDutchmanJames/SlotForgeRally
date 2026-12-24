// The rally pages on the network: the server (server.ts with rally-net.ts) lets a phone read and nothing else, a Director command needs the login and is
// checked field by field; what a phone's command does in the running hall (hall/hallphone.ts); and the pages themselves (livephones.ts).
process.env.TZ = 'UTC';
const { test, after } = require('node:test'),
  assert = require('node:assert/strict'),
  http = require('node:http'),
  path = require('node:path');
const { createServer } = require('../main/server.js'),
  N = require('../main/rally-net.js'),
  S = require('../renderer/screenset.js'),
  Sample = require('../renderer/rallysample.js'),
  Phone = require('../renderer/hall/hallphone.js'),
  Pages = require('../renderer/livephones.js'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Tm = require('../renderer/hall/halltiming.js'),
  Src = require('../renderer/stagesources.js'),
  Virtual = require('../renderer/virtualhall.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Demo = require('../renderer/hall/halldemo.js');
type Any = any; // wire data
const root = path.join(__dirname, '..');

const now = Sample.frame('now'),
  whole = { t: 'all', sid: 's', rate: 1, frame: now.frame },
  got = { commands: [] as Any[], shown: [] as Any[] },
  settings: Any = { netPassword: 'let me in', theme: 'dark', liveScreens: { sets: [] }, rules: 'Be kind.', livePages: {} },
  screens = [S.make({ others: [], kind: 'browser', layout: 'rally-stage-side', stage: 2, monitor: { id: 9, no: 2, name: 'TV', w: 1, h: 1 } }), S.make({ others: [], kind: 'window' })]; // prettier-ignore
const layouts: Any = { 'rally-stage-side': { widgets: [{ type: 'ramaxtime' }] } };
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
    whole: () => whole,
    screen: (id: string) => screens.find(s => s.id === id) || null,
    next: async () => ({ now: 1, rally: { id: 'n', name: 'Next', date: '2026-12-30', at: null } }),
    paused: () => false,
    pages: () => S.pages(settings.livePages),
    layout: (id: string) => layouts[id] || null,
    onCommand: async (c: Any) => (got.commands.push(c), { ok: true }),
    onShown: (id: string, v: Any) => got.shown.push([id, v])
  }
});
let port = 0;
const ready = server.listen(0, '127.0.0.1').then((p: number) => (port = p));
after(() => server.close());
const get = async (url: string) => (await ready, fetch(`http://127.0.0.1:${port}${url}`));
const post = async (url: string, body: unknown, headers: Record<string, string> = { 'Content-Type': 'application/json' }) => (await ready, fetch(`http://127.0.0.1:${port}${url}`, { method: 'POST', headers, body: JSON.stringify(body) })); // prettier-ignore
const json = (r: Response): Promise<Any> => r.json() as Promise<Any>;
// a phone that listens: { events, close }
async function follow(agent = ''): Promise<Any> {
  await ready;
  const events: [string, Any][] = [];
  const req = http.get({ host: '127.0.0.1', port, path: '/events?rally=1', headers: { 'User-Agent': agent } }, (res: Any) => {
    let text = '';
    res.on('data', (d: Buffer) => {
      text += d;
      for (let i; (i = text.indexOf('\n\n')) >= 0; text = text.slice(i + 2)) {
        const m = /^event: (\w+)\ndata: (.*)$/s.exec(text.slice(0, i));
        if (m) events.push([m[1], JSON.parse(m[2])]);
      }
    });
  });
  req.on('error', () => {});
  while (events.length < 2) await new Promise(r => setTimeout(r, 5));
  return { events, id: events[0][1].id as string, close: () => req.destroy() };
}
const CMD = { stage: 3, commands: ['skip'], args: {}, seen: 'e15' };

test('a phone gets the whole rally at once, and then what is sent', async () => {
  const p = await follow('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1');
  assert.deepEqual(p.events.map((e: Any) => e[0]), ['hello', 'rally']); // prettier-ignore
  assert.equal(p.events[1][1].frame.event.name, now.frame.event.name);
  server.rally({ t: 'none' });
  while (p.events.length < 3) await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(p.events[2], ['rally', { t: 'none' }]);
  // who follows: a word for the device, and the page it says it is on
  assert.equal((await json(await post('/api/here', { id: p.id, view: 'mycar', of: '7' }))).ok, true);
  assert.deepEqual(server.viewers().map((v: Any) => [v.device, v.view, v.of]), [['iPhone · Safari', 'mycar', '7']]); // prettier-ignore
  for (const bad of [{ id: p.id, view: '<b>' }, { id: p.id, view: 'mycar', of: '<img>' }, { id: 'x', view: 'mycar' }, null]) assert.equal((await json(await post('/api/here', bad))).ok, false); // prettier-ignore
  p.close();
  while (server.viewers().length) await new Promise(r => setTimeout(r, 5));
});
test('an old follower without the rally pages hears nothing of them at the start', async () => {
  await ready;
  const first: string = await new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port, path: '/events' }, (res: Any) => res.once('data', (d: Buffer) => (resolve(String(d)), req.destroy()))); // prettier-ignore
    req.on('error', () => {});
  });
  assert.equal(first, 'retry: 2000\n\n');
});
test('My car needs no login; the settings a phone gets hold no password and no monitors', async () => {
  const r = await json(await get('/api/rally')),
    s = await json(await get('/api/settings'));
  assert.deepEqual([r.pages.mycar, r.pages.rules, r.message.t], [true, false, 'all']);
  assert.deepEqual([s.netPassword, s.liveScreens, s.rules], [undefined, undefined, undefined], 'the rules go with their page');
  settings.livePages = { rules: true };
  assert.equal((await json(await get('/api/settings'))).rules, 'Be kind.');
  settings.livePages = {};
});
test('a browser screen: its own settings, only while it is one', async () => {
  const s = await json(await get('/api/screen/' + screens[0].id));
  assert.deepEqual([s.screen.layout, s.screen.stage, s.screen.monitor], ['rally-stage-side', 2, null]);
  for (const id of [screens[1].id, 'nobody', '..%2fx']) assert.equal((await get('/api/screen/' + id)).status, 404);
  const p = await follow('Tizen');
  await post('/api/here', { id: p.id, view: 'screen', of: screens[0].id, shown: { what: 'layout' } });
  assert.deepEqual(got.shown, [[screens[0].id, { what: 'layout' }]]);
  await post('/api/here', { id: p.id, view: 'screen', of: screens[1].id, shown: { what: 'layout' } });
  assert.equal(got.shown.length, 1, 'a window is not a browser screen');
  await post('/api/here', { id: p.id, view: 'screen', of: screens[0].id });
  p.close();
  while (got.shown.length < 2) await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(got.shown[1], [screens[0].id, null], 'it went away');
});
test('nothing changes the rally without the login, whatever is sent', async () => {
  for (const b of [{ cmd: CMD }, { token: '', cmd: CMD }, { token: 'a'.repeat(48), cmd: CMD }, { token: ['x'], cmd: CMD }, null, []]) assert.equal((await post('/api/rally', b)).status, 401); // prettier-ignore
  assert.equal((await post('/api/rally', { cmd: CMD }, { 'Content-Type': 'text/plain' })).status, 415);
  assert.equal((await post('/api/rally', { cmd: CMD }, { 'Content-Type': 'application/json', Origin: 'http://evil.example' })).status, 403);
  for (const method of ['GET', 'PUT', 'DELETE']) assert.notEqual((await fetch(`http://127.0.0.1:${port}/api/rally`, { method })).status === 200 && method !== 'GET', true); // prettier-ignore
  assert.notEqual((await post('/api/rally', { cmd: { stage: 1, commands: ['rulePenalty'], args: { entryId: 'e1', rule: 'wrongConfig', reason: 'x' } } })).status, 200, 'a rule of the rulebook'); // prettier-ignore
  assert.deepEqual(got.commands, []);
});
test('with the login: only commands that are known, each with its own fields; and not while the Director pages are off', async () => {
  const { token } = await json(await post('/api/auth', { password: 'let me in' }));
  assert.equal(server.directors(), 1);
  assert.equal((await post('/api/rally', { token, cmd: { ...CMD, evil: 1, args: { x: 2 } } })).status, 200);
  assert.deepEqual(got.commands, [CMD]);
  assert.equal((await post('/api/rally', { token, cmd: { ...CMD, commands: ['hallStop'] } })).status, 400);
  settings.livePages = { director: false };
  assert.equal((await post('/api/rally', { token, cmd: CMD })).status, 403);
  settings.livePages = {};
  settings.netPassword = 'another';
  assert.equal((await post('/api/rally', { token, cmd: CMD })).status, 401, 'a changed password logs out');
  assert.equal(server.directors(), 0);
  settings.netPassword = 'let me in';
  assert.equal(got.commands.length, 1);
});
// what a device was given last, with the patches in their place; bare: asked for by hand, past every page
const Frames = require('../renderer/rallyframe.js');
const quiet = () => new Promise(r => setTimeout(r, 60));
function heldBy(p: Any): Any {
  let f: Any = null;
  for (const [name, m] of p.events) if (name === 'rally') f = m.t === 'all' ? m.frame : m.t === 'patch' ? Frames.apply(f, m.patch) : m.t === 'none' ? null : f; // prettier-ignore
  return f;
}
const off = (...on: string[]) => Object.fromEntries(S.PAGES.map((p: string[]) => [p[0], on.includes(p[0])]));
const secret = (f: Any) => ({ cells: Object.keys(f.cells).length, table: f.standings.overall.length, feed: f.feed.length, awards: f.awards.length, commands: f.stages.some((s: Any) => s.commands.length > 0), rows: f.stages.some((s: Any) => s.rows.length > 0) }); // prettier-ignore
const NOTHING = { cells: 0, table: 0, feed: 0, awards: 0, commands: false, rows: false };
test('a page that is off: its part of the rally is not sent, whatever a device asks or says', async () => {
  settings.livePages = off();
  const p = await follow();
  assert.deepEqual(secret(heldBy(p)), NOTHING, '/events');
  assert.deepEqual(secret((await json(await get('/api/rally'))).message.frame), NOTHING, '/api/rally');
  assert.deepEqual(secret((await json(await get('/api/rally?id=' + p.id))).message.frame), NOTHING, '/api/rally with its id');
  // it says that it is on a page that is off, on a screen that is not there or is a window, or a Director without a login
  for (const here of [{ view: 'standings' }, { view: 'mycar', of: '7' }, { view: 'director', token: 'a'.repeat(48) }, { view: 'director', token: ['x'] }, { view: 'screen', of: 'nobody' }, { view: 'screen', of: screens[1].id }]) {
    await post('/api/here', { id: p.id, ...here });
    server.rally({ ...whole });
    await quiet();
    assert.deepEqual(secret(heldBy(p)), NOTHING, JSON.stringify(here));
    assert.deepEqual(secret((await json(await get('/api/rally?id=' + p.id))).message.frame), NOTHING, JSON.stringify(here));
  }
  // one page on: its part, at once and whole; off again: gone
  settings.livePages = off('standings');
  server.rallyRefresh();
  await quiet();
  assert.deepEqual(secret(heldBy(p)), { ...NOTHING, table: now.frame.standings.overall.length });
  settings.livePages = off();
  server.rallyRefresh();
  await quiet();
  assert.deepEqual(secret(heldBy(p)), NOTHING);
  assert.equal(p.events.at(-1)[1].t, 'all', 'whole, not a patch on what it had');
  settings.livePages = {};
  p.close();
}); // prettier-ignore
test('the buttons of a Director page go to a device that is logged in, and to no other', async () => {
  const p = await follow(),
    q = await follow(),
    commands = (x: Any) => secret(heldBy(x)).commands;
  assert.deepEqual([commands(p), commands(q)], [false, false]);
  const { token } = await json(await post('/api/auth', { password: 'let me in' }));
  await post('/api/here', { id: p.id, view: 'director', of: '3', token });
  await post('/api/here', { id: q.id, view: 'director', of: '3' });
  await quiet();
  assert.deepEqual([commands(p), commands(q)], [true, false]);
  settings.netPassword = 'changed';
  server.rally({ ...whole });
  await quiet();
  assert.equal(commands(p), false, 'the login is over');
  settings.netPassword = 'let me in';
  p.close();
  q.close();
});
test('a browser screen gets what its own layouts draw, also with every page off', async () => {
  settings.livePages = off();
  const s = screens[0],
    was = { ...s },
    p = await follow('Tizen');
  Object.assign(s, { finish: false, between: 'layout' });
  await post('/api/here', { id: p.id, view: 'screen', of: s.id });
  await quiet();
  assert.deepEqual(secret(heldBy(p)), NOTHING);
  assert.ok(
    heldBy(p).stages.some((x: Any) => x.run),
    'the time that is left is of the run'
  );
  layouts['rally-stage-side'] = { widgets: [{ type: 'rastandings' }] };
  server.rallyRefresh();
  await quiet();
  assert.ok(secret(heldBy(p)).table > 0, 'the layout was changed');
  s.on = false;
  server.rallyRefresh();
  await quiet();
  assert.deepEqual(secret(heldBy(p)), NOTHING, 'the screen was switched off');
  Object.assign(s, was);
  settings.livePages = {};
  p.close();
});
test('a picture goes over the network once: the rally holds its address, and only a widget that shows it gets it', async () => {
  const png = 'data:image/png;base64,' + Buffer.from('a picture of car 7').toString('base64'),
    f = {
      ...now.frame,
      cars: { ...now.frame.cars, e7: { ...now.frame.cars.e7, picture: png, avatar: 'data:text/html,<b>', team: 'Team T' } }
    };
  whole.frame = f;
  layouts['rally-stage-side'] = { widgets: [{ type: 'rapodium' }] };
  const p = await follow('Tizen'),
    phone = await follow();
  await post('/api/here', { id: p.id, view: 'screen', of: screens[0].id });
  await quiet();
  const car = heldBy(p).cars.e7;
  assert.match(car.picture, /^\/api\/picture\/[0-9a-f]{32}$/);
  assert.equal(car.avatar, '', 'what is not a picture is not passed on');
  assert.deepEqual([heldBy(phone).cars.e7.picture, heldBy(phone).cars.e7.team], [undefined, undefined]);
  const r = await get(car.picture);
  assert.deepEqual([r.status, r.headers.get('content-type'), await r.text()], [200, 'image/png', 'a picture of car 7']);
  assert.match(r.headers.get('content-security-policy') || '', /sandbox/);
  for (const bad of ['x', '..%2f..%2fmain.js', '0'.repeat(32)]) assert.equal((await get('/api/picture/' + bad)).status, 404);
  const n = p.events.length;
  whole.frame = { ...f, rev: f.rev + 1, event: { ...f.event, name: 'Another name' } };
  server.rally({ t: 'beat', sid: 's', rate: 1, rev: f.rev + 1, at: f.at });
  await quiet();
  assert.equal(p.events[n][1].t, 'patch');
  assert.equal(p.events[n][1].patch.set.cars, undefined, 'the cars did not change: no picture, no address');
  whole.frame = now.frame;
  p.close();
  phone.close();
});
test('the picture of a stage and of a class badge go as an address too, once', async () => {
  const pic = (s: string) => 'data:image/png;base64,' + Buffer.from(s).toString('base64'),
    f = {
      ...now.frame,
      classes: now.frame.classes.map((c: Any, i: number) =>
        i === 0 ? { ...c, badge: { picture: pic('badge') } } : i === 1 ? { ...c, badge: { picture: 'data:text/html,<b>' } } : c
      ),
      stages: now.frame.stages.map((s: Any) => ({ ...s, picture: pic('stage ' + s.stage) }))
    };
  whole.frame = f;
  layouts['rally-stage-side'] = { widgets: [{ type: 'rastageinfo' }] };
  const p = await follow('Tizen'),
    phone = await follow();
  await post('/api/here', { id: p.id, view: 'screen', of: screens[0].id });
  await quiet();
  const at = /^\/api\/picture\/[0-9a-f]{32}$/,
    held = heldBy(p);
  assert.match(held.classes[0].badge.picture, at);
  assert.equal(held.classes[1].badge, undefined, 'what is not a picture is not passed on');
  assert.match(held.stages[1].picture, at);
  assert.equal(await (await get(held.stages[1].picture)).text(), 'stage 2');
  assert.equal(await (await get(held.classes[0].badge.picture)).text(), 'badge');
  assert.ok(!JSON.stringify([p.events, phone.events]).includes('data:'), 'no picture in a message');
  assert.equal(heldBy(phone).stages[1].picture, undefined, 'a phone page shows no stage picture');
  // one stage changed: its picture and the classes are not sent again, and its address still answers
  const n = p.events.length;
  whole.frame = { ...f, rev: f.rev + 1, stages: f.stages.map((s: Any, i: number) => (i === 1 ? { ...s, surface: 'wet' } : s)) };
  server.rally({ t: 'beat', sid: 's', rate: 1, rev: f.rev + 1, at: f.at });
  await quiet();
  assert.equal(p.events[n][1].t, 'patch');
  assert.equal(p.events[n][1].patch.set?.classes, undefined);
  assert.equal(heldBy(p).stages[1].surface, 'wet');
  assert.equal((await get(heldBy(p).stages[1].picture)).status, 200);
  whole.frame = now.frame;
  p.close();
  phone.close();
});
test('the fields of a command', () => {
  const c = (more: Any) => N.cleanRallyCommand({ stage: 1, commands: ['start'], args: {}, ...more }),
    a = (command: string, args: Any) => c({ commands: [command], args });
  assert.deepEqual(c({}), { stage: 1, commands: ['start'], args: {} });
  assert.deepEqual(c({ commands: ['accept', 'next'] })?.commands, ['accept', 'next']);
  const bad = [
    c({ stage: 0 }), c({ stage: 1.5 }), c({ stage: '1' }), c({ commands: [] }), c({ commands: 'start' }), c({ commands: ['start', 'next'] }), c({ commands: ['next', 'accept'] }),
    c({ commands: ['constructor'] }), c({ commands: [['start']] }), c({ seen: 5 }), c({ seen: '<x>' }),
    a('call', {}), a('call', { entryId: '<b>' }), a('call', { entryId: 'e1', override: true }), a('start', { override: true, reason: 'x' }), a('call', { entryId: 'e1', override: 1, reason: 'x' }),
    a('rerun', {}), a('rerun', { reason: '   ' }), a('rerun', { reason: 'x'.repeat(301) }), a('typeTime', { us: 27100000, from: 'guess', reason: 'x' }), a('typeTime', { us: -1, from: 'stopwatch', reason: 'x' }),
    a('typeTime', { us: 1e12, from: 'stopwatch', reason: 'x' }), a('editTime', { us: 5, reason: 'x' }), a('penalty', { entryId: 'e1', sec: Infinity, reason: 'x' }), a('penalty', { entryId: 'e1', sec: 601, reason: 'x' }),
    a('note', { kind: 'x' }), a('note', { kind: 'other' }), N.cleanRallyCommand(null), N.cleanRallyCommand([])
  ]; // prettier-ignore
  assert.deepEqual(
    bad.map((x, i) => (x === null ? '' : i)).filter(x => x !== ''),
    []
  );
  assert.deepEqual(a('penalty', { entryId: 'e1', sec: 5, reason: 'Cut the track', us: 3 })?.args, {
    entryId: 'e1',
    reason: 'Cut the track',
    sec: 5
  });
  // (a rule of the rulebook by its name; the seconds of a phone are not taken)
  assert.deepEqual(a('points', { entryId: 'e1', reason: 'x', pts: -2.504 })?.args, { entryId: 'e1', reason: 'x', pts: -2.5 });
  for (const args of [{ entryId: 'e1', pts: 2 }, { reason: 'x', pts: 2 }, { entryId: 'e1', reason: 'x' }, { entryId: 'e1', reason: 'x', pts: 0 }, { entryId: 'e1', reason: 'x', pts: 1001 }, { entryId: 'e1', reason: 'x', pts: '2' }]) assert.equal(a('points', args), null); // prettier-ignore
  assert.deepEqual(a('rulePenalty', { entryId: 'e1', rule: 'own:Cut the track', reason: 'x', sec: 500 })?.args, { entryId: 'e1', reason: 'x', rule: 'own:Cut the track' }); // prettier-ignore
  for (const args of [{}, { entryId: 'e1' }, { entryId: 'e1', reason: 'x' }, { reason: 'x', rule: 'wrongConfig' }, { entryId: 'e1', rule: 'wrongConfig' }, { entryId: 'e1', reason: 'x', rule: 'setStatus' }, { entryId: 'e1', reason: 'x', rule: 'own:' }, { entryId: 'e1', reason: 'x', rule: 'own:a\nb' }, { entryId: 'e1', reason: 'x', rule: ['own:a'] }]) assert.equal(a('rulePenalty', args), null, JSON.stringify(args)); // prettier-ignore
  // (what the first crossing was: of the car and the attempt that the phone shows)
  const first = (args: Any, seen: Any = 'e1') => c({ commands: ['startWas'], args, ...(seen ? { seen } : {}) });
  assert.deepEqual(first({ was: 'lap', attempt: 2, reason: '', us: 5 })?.args, { was: 'lap', attempt: 2 });
  for (const args of [{}, { was: 'lap' }, { was: 'other', attempt: 1 }, { was: 'start', attempt: 0 }, { was: 'start', attempt: 1.5 }, { was: ['lap'], attempt: 1 }]) assert.equal(first(args), null, JSON.stringify(args)); // prettier-ignore
  assert.equal(first({ was: 'lap', attempt: 1 }, ''), null, 'without the car');
  assert.deepEqual(a('call', { entryId: 'e1', override: true, reason: 'late' })?.args, { entryId: 'e1', override: true, reason: 'late' });
});
test('a device in words, never in its own', () => {
  assert.equal(N.deviceOf('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36'), 'Android · Chrome');
  assert.equal(N.deviceOf('<script>'), 'Device · browser');
});

// ---- what a phone's command does in the hall ----
const virtual = Virtual.create();
require('../renderer/devices.js').register(virtual.kind);
virtual.set(true);
let open: Any = null;
const halls: Any[] = [];
after(() => Promise.all(halls.map(s => s.stop())));
function hall() {
  const T0 = Date.UTC(2026, 11, 22, 19, 0);
  let steady = 0;
  const clock = Run.clock({ wall: T0, us: 0, steady: () => steady }),
    event = Demo.event(T0),
    h = H.create({ event, nowUs: 0, wall: T0 });
  Src.setProvider({ list: () => event.stages.map(Tm.own), fallback: Tm.fallback(event), mayChange: () => '', changed: () => {} });
  open?.timing.stop(); // (the virtual hall belongs to one hall at a time)
  const s = Run.create({ hall: h, clock, store: Store.memory(), timing: { settings: () => ({}), noise: { beamMiss: 0 } } });
  s.start();
  halls.push((open = s));
  return { s, h, go: (ms: number) => { for (let t = 0; t < ms; t += 20) { steady += 20; s.tick(); } } }; // prettier-ignore
}
test('a phone runs a stage; the audit trail says it was the phone', () => {
  const { s, h, go } = hall(),
    first = h.order(1)[0],
    say: number[] = [],
    run = (commands: string[], args: Any = {}, seen?: string) => Phone.run(s, { stage: 1, commands, args, ...(seen === undefined ? {} : { seen }) }, (n: number) => say.push(n)); // prettier-ignore
  assert.deepEqual(run(['call'], { entryId: first }, ''), { ok: true });
  assert.match(run(['skip'], {}, 'e99').error, /moved on/);
  assert.equal(h.desk(1).data.entryId, first, 'the car that is there now is not skipped');
  assert.deepEqual([run(['callAgain'], {}, first), say], [{ ok: true }, [1]]);
  assert.deepEqual(run(['arm'], {}, first), { ok: true });
  assert.deepEqual(run(['start'], {}, first), { ok: true });
  go(70000);
  assert.equal(h.desk(1).data.state, 'Finished');
  assert.deepEqual(run(['penalty'], { entryId: first, sec: 5, reason: 'Cut the track' }), { ok: true });
  const r = h.results().find((x: Any) => x.runId === first + '@1');
  assert.equal(r.penalties[0].us, 5e6);
  assert.ok(h.audit().some((a: Any) => a.action === 'penalty' && a.by === 'Director (phone)'));
  assert.match(run(['rulePenalty'], { entryId: first, rule: 'own:Not there', reason: 'x' }).error, /any more/);
  assert.deepEqual(run(['rulePenalty'], { entryId: first, rule: 'wrongConfig', reason: 'magnet' }), { ok: true });
  assert.equal(h.results().find((x: Any) => x.runId === first + '@1').status, 'EXC');
  assert.equal(h.undoLast(s.ctx('Director')).error, undefined);
  assert.deepEqual(run(['editTime'], { entryId: first, us: 42e6, reason: 'Typing error' }), { ok: true });
  const pts = run(['points'], { entryId: first, pts: -2, reason: 'Late' });
  if (h.event().championship) {
    assert.deepEqual(pts, { ok: true });
    assert.ok(h.audit().some((a: Any) => a.action === 'pointsGiven' && a.by === 'Director (phone)'));
  } else assert.match(pts.error, /not a round/);
  assert.deepEqual(run(['accept', 'next'], {}, first), { ok: true });
  assert.notEqual(h.desk(1).data.entryId, first);
});
test('a refused call says why, and the phone may ask for it anyway; without a hall nothing happens', () => {
  const { s, h } = hall(),
    other = h.event().entries.find((e: Any) => e.groupId !== h.turn(1).group),
    call = (args: Any) => Phone.run(s, { stage: 1, commands: ['call'], args: { entryId: other.entryId, ...args }, seen: '' }),
    r = call({});
  assert.deepEqual([r.ok, r.anyway, typeof r.error], [false, true, 'string']);
  assert.equal(call({ override: true, reason: r.error }).anyway, undefined, 'it is asked once');
  assert.equal(Phone.run(null, CMD).ok, false);
  assert.match(Phone.run(s, { stage: 9, commands: ['next'], args: {} }).error, /no stage 9/);
});

// ---- the pages ----
const view = (more: Any = {}, f = now) => ({ f: f.frame, now: f.nowUs, me: 'e7', tab: 'all', pages: S.pages(null), buzz: true, ...more });
const textOf = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
test('My car at 20:43: the news, the places and the time card of car 7', () => {
  const me = Object.keys(now.frame.cars).find(id => now.frame.cars[id].no === 7),
    t = textOf(Pages.DRAW.mycar(view({ me })));
  for (const x of ['Just finished', 'Snow Pass 47.66', 'P1 on the stage, the best time tonight', 'Stage 5 Harbour Sprint with group A in slot 5, from 21:00', '42.31', '26.31', '51.88', '2:48.16', '4 of 5', 'by 2.14', '+0.71', 'ranked on 3 stages: 2:00.50']) assert.ok(t.includes(x), x + ' in: ' + t); // prettier-ignore
  assert.equal((t.match(/P1\b/g) || []).length >= 3, true);
});
test('the news of the car that is called, next, or driving', () => {
  const id = (no: number) => Object.keys(now.frame.cars).find(x => now.frame.cars[x].no === no)!,
    k = (no: number) => Pages.news(now.frame, id(no), now.nowUs).k;
  assert.deepEqual([k(15), k(3), k(2), k(12), k(14), k(5)], ['To the line', 'Get ready', 'Almost', 'On the stage now', 'Practice', 'Countdown']); // prettier-ignore
});
test('who is next, with my own turn; standings with the group blocks', () => {
  const me = Object.keys(now.frame.cars).find(id => now.frame.cars[id].no === 7),
    t = textOf(Pages.DRAW.next(view({ me })));
  assert.match(t, /Snow Pass Running Now 12 Sanne de Vries .* Next 3 Pieter Jansen Then 2 Jeroen Bakker/);
  assert.match(t, /21:00 7 Lotte Visser · group A you/);
  assert.match(t, /Quarry Climb Free 21:00 Group D/);
  const s = textOf(Pages.DRAW.standings(view({ me })));
  assert.match(s, /1 3 Pieter Jansen Modern 3\/5 run 1:59\.79/);
  assert.ok(s.includes('C1') && s.includes('3/5'));
});
test('every page escapes what people typed', () => {
  const evil = '<img src=x onerror=alert(1)>',
    f = structuredClone(now.frame);
  f.event.name = evil;
  for (const c of Object.values(f.cars) as Any[]) Object.assign(c, { name: evil + ' ' + evil, car: evil, group: evil });
  for (const c of f.classes) Object.assign(c, { name: evil, colour: '"onload=1' });
  for (const s of f.stages) Object.assign(s, { name: evil, colour: '"><u>', group: s.group && evil });
  for (const g of f.rotation.groups) g.id = evil;
  for (const a of f.awards) a.label = evil;
  for (const event of ['running', 'final'])
    for (const [name, draw] of Object.entries(Pages.DRAW) as [string, Any][])
      for (const me of [null, 'e7']) {
        f.event.state = event;
        const html = draw({ ...view({ me: me && Object.keys(f.cars)[6] }), f });
        assert.ok(!/<img|"onload|"><u>/.test(html), name);
      }
});
test('the page home of a browser screen asks for the next rally: its name, day and start, nothing else', async () => {
  assert.deepEqual(await json(await get('/api/next')), { now: 1, rally: { id: 'n', name: 'Next', date: '2026-12-30', at: null } });
});
test('the Director pad has the ten buttons of the desk; the login is closed without a password', () => {
  const html = Pages.DRAW.director(view({ tab: '4' }));
  assert.equal((html.match(/data-cap=/g) || []).length, 10);
  assert.equal((html.match(/class="act"/g) || []).length <= 1, true);
  assert.ok(Pages.login(true).includes('type="password"') && !Pages.login(false).includes('type="password"'));
});
