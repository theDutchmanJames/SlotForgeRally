// The page "home" of a live screen (livenext.ts, renderer/livehome.ts): which rally it names, its start and countdown, and the club when nothing is planned.
const { test } = require('node:test'),
  assert = require('node:assert/strict');
type Any = any; // records and frames, as far as this page reads them
const { createNext } = require('../main/livenext'),
  Home = require('../renderer/livehome.js');
const NOW = new Date(2026, 11, 22, 18, 0).getTime(),
  at = (h: number, m = 0, day = 22) => new Date(2026, 11, day, h, m).getTime();

function club(list: Any[], open = '') {
  const asked: string[] = [],
    box = { now: NOW, open, picked: '', fail: null as Any };
  const next = createNext({
    openId: () => box.open,
    pickedId: () => box.picked,
    now: () => box.now,
    read: async (kind: string, id: Any) => {
      asked.push(kind);
      if (box.fail) throw box.fail;
      if (kind === 'events') return list.map(e => ({ eventId: e.id, simulated: false, state: 'setup', summary: null, ...e }));
      const e = list.find(x => x.id === id);
      return e ? { event: { id: e.id, name: e.name, date: e.date, startWall: e.startWall ?? null } } : null;
    }
  });
  return { next, asked, box };
}

test('the next planned rally: not one of before today, not a finished or a simulated one, and the first of two on a day', async () => {
  const { next } = club([
    { id: 'old', name: 'Old', date: '2026-12-20', startWall: at(19, 0, 20) },
    { id: 'done', name: 'Done', date: '2026-12-22', state: 'final' },
    { id: 'sim', name: 'Try', date: '2026-12-22', simulated: true },
    { id: 'late', name: 'Late', date: '2026-12-22', startWall: at(21) },
    { id: 'early', name: 'Early', date: '2026-12-22', startWall: at(19) },
    { id: 'far', name: 'Far', date: '2027-01-05' }
  ]);
  const { words, ...rally } = (await next()).rally;
  assert.deepEqual(rally, { id: 'early', name: 'Early', date: '2026-12-22', at: at(19) });
  assert.match(JSON.stringify(words), /stops and counts as max time|counts as 120/, 'its rules in words go along');
});
test('the rally that is open comes first; without a rally there is none; many screens ask the database once', async () => {
  const c = club([{ id: 'a', name: 'A', date: '2026-12-22' }, { id: 'b', name: 'B', date: '2026-12-30' }], 'b'); // prettier-ignore
  assert.equal((await c.next()).rally.id, 'b');
  await Promise.all([c.next(), c.next()]);
  assert.deepEqual(c.asked, ['event']);
  c.box.open = '';
  assert.equal((await c.next()).rally.id, 'a');
  assert.equal((await club([]).next()).rally, null);
});
test('tonight: the rally that is picked on Home, else the one that has begun; not a picked one of another day', async () => {
  const list = [
      { id: 'early', name: 'Early', date: '2026-12-22', startWall: at(19), startAt: at(19) },
      { id: 'late', name: 'Late', date: '2026-12-22', startWall: at(21), startAt: at(21) },
      { id: 'far', name: 'Far', date: '2026-12-29' }
    ],
    c = club(list);
  assert.equal((await c.next()).rally.id, 'early');
  c.box.picked = 'late';
  assert.equal((await c.next()).rally.id, 'late', 'at once: the look of a moment ago is for another choice');
  c.box.picked = 'far';
  assert.equal((await c.next()).rally.id, 'early');
  c.box.open = 'far';
  assert.equal((await c.next()).rally.id, 'far', 'open in Hall Control');
  const night = club([...list, { id: 'shut', name: 'Shut', date: '2026-12-21', state: 'running', summary: { runsDone: 12 }, lastRunAt: at(23, 40, 21) }]); // prettier-ignore
  night.box.now = at(0, 20);
  const r = (await night.next()).rally;
  assert.deepEqual([r.id, r.stage], ['shut', 'going'], 'closed half way, after midnight');
  assert.deepEqual([Home.model(null, r, night.box.now).at, Home.model(null, r, night.box.now).line], [null, 'The rally is under way']);
  const over = club([
    { id: 'o', name: 'O', date: '2026-12-22', state: 'provisional', summary: { runsDone: 20 } },
    { ...list[1], simulated: true }
  ]);
  assert.equal((await over.next()).rally.stage, 'over');
  assert.equal(Home.model(null, (await over.next()).rally, NOW).line, 'The rally is over');
  const old = club([{ id: 'left', name: 'Left', date: '2026-12-05', state: 'running', summary: { runsDone: 3 } }, list[2]]);
  assert.equal((await old.next()).rally.id, 'far', 'one that was left open weeks ago is not tonight');
});
test('the old JSON database has no rallies; another fault is told, and the next look asks again', async () => {
  const c = club([{ id: 'a', name: 'A', date: '2026-12-22' }]);
  c.box.fail = Object.assign(Error('no'), { code: 'RALLY_NEEDS_SQLITE' });
  assert.equal((await c.next()).rally, null);
  c.box.fail = Error('broken');
  c.box.now += 5000;
  await assert.rejects(c.next(), /broken/);
  c.box.fail = null;
  assert.equal((await c.next()).rally.id, 'a');
});

const planned = { id: 'r', name: 'Winter Night', date: '2026-12-22', at: at(19, 30) },
  frame = (more: Any = {}) => ({
    event: { id: 'r', name: 'Winter Night', date: '2026-12-22', state: 'checkin', runs: 0, ...more },
    slot: null
  });
test('before the start the countdown, at the start words, and during and after the rally no countdown', () => {
  assert.deepEqual(Home.model(null, planned, NOW), { name: 'Winter Night', date: '2026-12-22', at: at(19, 30), line: '' });
  assert.equal(Home.model(null, planned, at(19, 30)).line, 'The rally is about to start');
  assert.equal(Home.model(frame(), planned, NOW).at, at(19, 30));
  assert.equal(Home.model(frame(), { ...planned, id: 'other' }, NOW).at, null);
  assert.deepEqual([Home.model(frame({ runs: 3 }), planned, NOW).line, Home.model(frame({ state: 'final' }), planned, NOW).line], ['The rally is under way', 'The rally is over']); // prettier-ignore
  assert.equal(Home.model(null, null, NOW), null);
});
test('Home during the rally: every stage with who is on it now and next, and the standings; at the end the podium', () => {
  assert.deepEqual([null, frame(), frame({ runs: 1 }), frame({ state: 'running' }), frame({ state: 'provisional' }), frame({ state: 'final' })].map(Home.phase), ['name', 'name', 'hall', 'hall', 'over', 'over']); // prettier-ignore
  const Layouts = require('../renderer/layouts/rally.js');
  for (const n of [1, 3, 5, 6, 8]) {
    const stages = Array.from({ length: n }, (_, i) => i + 2),
      l = Layouts.home(stages),
      of = (type: string) => l.widgets.filter((w: Any) => w.type === type).map((w: Any) => w.opt.stageNo);
    assert.deepEqual(of('raonstage'), stages, n + ' stages'); // (a tile names the car that is on the stage and the next one)
    assert.equal(l.widgets.filter((w: Any) => w.type === 'rastandings').length, 1);
    assert.ok(
      l.widgets.every((w: Any) => w.x >= 0 && w.y >= 0 && w.x + w.w <= 1000 && w.y + w.h <= 562.5 && w.h > 40),
      'on the page'
    );
    l.widgets.forEach((a: Any, i: number) => l.widgets.slice(i + 1).forEach((b: Any) => assert.ok(a.x + a.w <= b.x + 0.2 || b.x + b.w <= a.x + 0.2 || a.y + a.h <= b.y + 0.2 || b.y + b.h <= a.y + 0.2, `${a.type} over ${b.type}`))); // prettier-ignore
  }
  assert.ok(!Layouts.IDS.includes('home'), 'it is no layout to edit');
  assert.deepEqual(Layouts.home([1, 2], true).widgets.map((w: Any) => w.type), ['rabanner', 'rastamp', 'rapodium', 'rapodium', 'rastandings']); // prettier-ignore
});
test('the numbers of the countdown', () => {
  const words = (ms: number) => Home.left(NOW + ms, NOW).map((x: string[]) => x.join(' ')).join(' '); // prettier-ignore
  assert.equal(words(90 * 60000), '01 hours 30 min 00 sec');
  assert.equal(words(86400000), '24 hours 00 min 00 sec');
  assert.equal(words(86400000 + 1000), '1 day 00 hours 01 min');
  assert.equal(words(3 * 86400000 + 5 * 3600000), '3 days 05 hours 00 min');
  assert.equal(words(400), '00 hours 00 min 01 sec');
  assert.deepEqual([Home.left(NOW, NOW), Home.left(null, NOW)], [[], []]);
});
test('the page: the rally with its start; else the club with its logo, or the mark of the app; a name is only text', () => {
  const none = { name: '', logo: '', header: '', logoLeft: false },
    own = { ...none, name: 'Our Club', logo: 'data:image/png;base64,AA' };
  const page = Home.html(Home.model(null, { ...planned, name: '<b>Night</b>' }, NOW), own);
  assert.match(page, /&lt;b&gt;Night/);
  assert.match(page, /Our Club · 22 Dec 2026 · starts at 19:30/);
  assert.match(page, /lh-left/);
  assert.match(Home.html(null, own), /lh-logo.*Our Club/);
  assert.match(Home.html(null, none), /rally-wordmark/);
});
