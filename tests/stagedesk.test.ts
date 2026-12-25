// Hall Control: the text of a Stage Desk in every run state, the scene of 20:43 (DATA §4), and the desk of one stage in focus (renderer/hall/stagedesk.ts,
// hallbar.ts, rotationstrip.ts).
process.env.TZ = 'UTC'; // (the moments of the sample event are UTC)
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Ev = require('../renderer/rally/event.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Desk = require('../renderer/hall/stagedesk.js'),
  Bar = require('../renderer/hall/hallbar.js'),
  Rot = require('../renderer/hall/rotationstrip.js'),
  Modules = {
    Devices: require('../renderer/devices.js'),
    DeviceFacts: require('../renderer/devicefacts.js'),
    DsTiming: require('../renderer/dstiming.js'),
    Hardware: require('../renderer/hardware.js'),
    LapBoxes: require('../renderer/lapboxes.js'),
    RallyStage: require('../renderer/rally/stage.js'),
    StageSources: require('../renderer/stagesources.js'),
    FakeBoards: require('./fixtures/rally/fakeboard.ts')
  };
type Any = any; // the engine's records

const at2043 = Scene.at2043();
function session() {
  let steady = 0;
  const x = structuredClone(at2043),
    clock = Run.clock({ wall: x.wall, us: x.snapshot.nowUs, steady: () => steady }),
    hall = H.restore(x.snapshot, clock.nowUs()),
    { stageSources } = Scene.devices(Modules, x.snapshot.event.stages),
    s = Run.create({ hall, clock, store: Store.memory(), timing: { settings: () => ({ stageSources }) }, records: x.records });
  return { s, go: (ms: number) => ((steady += ms), s.tick()) };
}
const plain = (html: string) => html.replace(/<br>|<\/(?:small|b|span|div|i|em|td|button)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' '); // prettier-ignore
const text = (s: Any, stage: number) => plain(Desk.html(stage, s.scene(3)));
const has = (t: string, ...want: string[]) => want.forEach(w => assert.ok(t.includes(w), `"${w}" in: ${t}`));

test('the five desks at 20:43', () => {
  const { s } = session();
  has(text(s, 1), 'Forest Loop', 'Lap loop · 3 laps · gravel · standing start', 'Practice · lap 1 of 2', 'group C, car 2 of 4', '14 Mila Bos', 'Mini Cooper S · junior', 'Classic', '41.86 · 3 Pieter Jansen', 'rec 41.52', '42.95 · 1 Jeroen Bakker', 'Board A · lap beam · lights · power', '11 Kees Dekker', '43.80', '16 Noor Peters · then 18 Fleur Kok'); // prettier-ignore
  has(text(s, 2), 'Idle · free this slot', 'Group D 21:00', '17 Ruben Meijer first', '18 of 22 run', 'Best S1 8.27', 'Best S2 17.64', 'Best 25.83', '26.90', 'OFF'); // prettier-ignore
  has(text(s, 3), 'Keys here', 'Car called', '"Car 15 to the line" · called 0:36 ago · group D 4 min late', 'Practice next 2 laps', 'Lap 1 · L1', '51.88 · 7 Lotte Visser', '53.96'); // prettier-ignore
  has(text(s, 4), 'Running · lap 3 of 4', 'Flying start at 20:42:22 · last pass 11.86', 'Projected P2 stage', '34.17', 'lap 3: 10.21', '85.8', '12.10', '47.66 · 7 Lotte Visser · at lap 2', '+0.13', '47.05 · 12 Sanne de Vries · 24 Nov', 'Arm'); // prettier-ignore
  has(text(s, 5), 'Countdown', '2 of 5 reds', 'jump start watched', '5 Bram Mulder', '20.52 · 19 Sem Willems', '20.58 · 16 Noor Peters', 'Abort'); // prettier-ignore
});
test('only the focused desk has a red action', () => {
  const { s } = session(),
    sc = s.scene(3),
    red = [1, 2, 3, 4, 5].map(n => (Desk.html(n, sc).match(/class="btn[^"]*primary/g) || []).length);
  assert.deepEqual(red, [0, 0, 1, 0, 0]);
});
test('the bar and the rotation at 20:43', () => {
  const { s } = session(),
    sc = s.scene(3);
  has(plain(Bar.html(sc)), 'Winter Stages – Club Night 3 · 22 Dec 2026 · 5 stages · 22 cars · groups A–D', 'Hall live · 2 stages running', 'Stage 4 running · Stage 5 lights', 'Car 14 in practice on Stage 1 · car 15 called to Stage 3 (group D 4 min late) · Stage 2 free this slot', '12:04', 'Left in slot 4', 'ends 21:25', 'Lap 3 / 4', 'Free this slot · group D at 21:00', 'Board A Mega · COM3 · S1–3', 'DS-200 COM4 · S4'); // prettier-ignore
  has(plain(Rot.html(sc)), 'Slot 4 of 5 · 20:30–20:55 · 25 min per stage', 'Group C car 2 of 4', 'Free this slot', 'Next slot: Group D at 21:00', 'Group D car 2 of 4 · 4 min late', 'Group A car 4 of 7', 'Group B car 4 of 7'); // prettier-ignore
  has(plain(Rot.table(sc)), '20:30–20:55 Group C free Group D Group A Group B');
});
test('the bar names a break and counts down to the next slot', () => {
  const { s } = session(),
    sc = s.scene(3),
    Plan = require('../renderer/rally/rotation.js'),
    // three minutes after slot 4 (20:30–20:55): a changeover of so many minutes, and the break
    at = (breaks: Any[]) => {
      const event = { ...sc.event, breaks },
        wall = Plan.slotTimes(event, 4, sc.cfg).endWall + 3 * 60000,
        now = { ...sc, event, view: { ...sc.view, wall, clock: Plan.slotClock(event, sc.cfg, wall, 4) } };
      return [plain(Bar.html(now)), Bar.liveValues(now, now.view.nowUs).slot];
    },
    toNext = (min: number) => `${sc.cfg.groups.changeoverMin + min - 3}:00`;
  const [dinner, left] = at([{ afterSlot: 4, min: 30, name: 'Dinner <b>' }]);
  has(dinner, 'Dinner &lt;b&gt;, then slot 5');
  assert.equal(left, toNext(30));
  has(at([{ afterSlot: 4, min: 15, name: '' }])[0], 'Break, then slot 5');
  // no break here: as it was
  const [none, since] = at([{ afterSlot: 5, min: 30, name: 'Dinner' }]);
  has(none, 'Slot 4 is over');
  assert.equal(since, '3:00');
});
test('one stage in focus', () => {
  const { s } = session(),
    sc = s.scene(4),
    p = Desk.bigParts(4, sc),
    v = Desk.liveValues(Desk.deskOf(sc, 4), sc, sc.view.nowUs);
  has(plain(p.head), 'Group A · car 4 of 7', 'record 47.05');
  has(plain(p.car), '12 Sanne de Vries', 'overall P4 now');
  has(plain(p.laps), 'Lap 2 23.96 11.86 −0.24');
  has(plain(p.deltas), 'To the stage and class leader +0.13 7 Lotte Visser · 47.66 · at lap 2 · 80s & 90s', 'P2 stage P2 in class · overall P4 after stage 3'); // prettier-ignore
  has(plain(p.table), '11 of 22', '1 7 Lotte Visser 47.66', '5 11 Kees Dekker 48.72 +1.06', '12 Sanne de Vries · running');
  has(
    plain(p.order),
    'Group A · run order',
    '7 Lotte Visser 47.66',
    '12 Sanne de Vries lap 3',
    '3 Pieter Jansen next',
    '13 Sanne de Vries'
  );
  assert.deepEqual([v.clock, v.lap, v.left], ['34.17', '10.21', '85.8']);
});

// ---- every state, on stage 1 and 5 ----
test('ready, countdown, running, finished: a run from its call to its result', () => {
  const { s, go } = session();
  const stage5 = () => text(s, 5);
  s.command(5, 'abort');
  has(stage5(), 'Ready', 'lights armed', 'Start next');
  s.command(5, 'abort');
  has(stage5(), 'Car called');
  s.commands(5, ['arm', 'start']);
  has(stage5(), 'Countdown', '1 of 5 reds');
  s.take(s.hall.status({ stage: 5, kind: 'green', tUs: s.clock.nowUs(), source: 'board:B' }));
  go(9000);
  has(stage5(), 'Running · to split 1', '9.00', 'Running');
  const cross = (role: string) => s.take(s.hall.crossing({ stage: 5, role, tUs: s.clock.nowUs(), source: 'board:B' }));
  cross('split1');
  has(stage5(), 'Running · to the finish', 'Split 1 9.00');
  go(11500);
  cross('finish');
  has(stage5(), 'Finished · check it', '20.50', 'P1 stage', 'P1 class', 'Accept', 'Correct');
  // the start beam never saw the car leave
  s.command(5, 'accept');
  has(stage5(), 'Idle', 'Next: car 8 Tom Hendriks', '5 Bram Mulder', '20.50');
});
test('a stage that only the key times: nothing watches a jump start, and the desk says so', () => {
  const { s } = session(),
    desk = (byHand: boolean) => {
      const sc = s.scene(3);
      return plain(Desk.html(5, { ...sc, source: (n: number) => ({ ...sc.source(n), byHand }) }));
    };
  has(desk(false), 'Countdown', 'jump start watched');
  has(desk(true), 'Countdown', 'no sensor watches a jump start');
  assert.ok(!desk(true).includes('jump start watched'));
});
test('how many ran a stage: a car that went home after its run is still one of them, a no-show never', () => {
  const { s } = session(),
    set = (id: string, to: string) => assert.equal(s.take(s.hall.change((e: Any) => Ev.setCheckIn(e, id, to, s.ctx(), 'said so'), s.ctx())).error, undefined), // prettier-ignore
    of = () => /(\d+) of (\d+) run/.exec(text(s, 2))!.slice(1).map(Number);
  assert.deepEqual(of(), [18, 22]);
  const ran = s.scene(2).rows(2)[0].entryId,
    open = s.hall.event().entries.find(
      (e: Any) =>
        !s
          .scene(2)
          .rows(2)
          .some((r: Any) => r.entryId === e.entryId)
    ).entryId;
  set(ran, 'wd');
  assert.deepEqual(of(), [18, 22], 'its run stays');
  set(open, 'dns');
  assert.deepEqual(of(), [18, 21]);
  // the screens on the wall, the results page and the report say the same
  const stage = require('../renderer/rallyframe.js').create({ hall: s.hall }).frame(s.clock.nowUs()).stages[1];
  assert.deepEqual([stage.runs, stage.of], [18, 21]);
  const book = require('./resultsscene.ts').book(s),
    page = require('../renderer/results/resultspages.js').stage(book, {
      by: 'overall',
      only: '',
      find: '',
      stage: 2,
      cell: 'stage',
      champ: ''
    });
  assert.match(plain(page), /18 of 21 runs/);
});
test('jump start, max time, DNF, void and closed', () => {
  const { s, go } = session();
  const jump = () => s.take(s.hall.status({ stage: 5, kind: 'jump', tUs: s.clock.nowUs(), source: 'board:B' }));
  jump();
  has(text(s, 5), 'Jump start', 'next time +5 s', 'Restart 1 of 1', 'Jump start: the car starts again.');
  s.command(5, 'restartJump');
  s.take(s.hall.status({ stage: 5, kind: 'green', tUs: s.clock.nowUs(), source: 'board:B' }));
  s.command(5, 'breakdown', { reason: 'broken guide' });
  has(text(s, 5), 'Max time', 'Breakdown · counts as 120.00', '120.00');
  s.command(5, 'rerun', { reason: 'other car on the track' });
  has(text(s, 5), 'Void · re-run', 'Other car on the track · old run kept in the audit trail', 'Call it again');
  // stage 4: the clock reaches the max time by itself
  go(100000);
  has(text(s, 4), 'Max time', 'The clock reached the max time');
  s.command(2, 'close', { force: true, reason: 'power failure' });
  has(text(s, 2), 'Stage closed', 'Stage best', '25.83');
  const dnf = session();
  dnf.s.command(4, 'dnf', { reason: 'off the table' });
  has(text(dnf.s, 4), 'DNF', 'Did not finish');
});
test('a stop by the marshal holds the car, a car on the start beam gives a warning', () => {
  const { s } = session();
  s.take(s.hall.crossing({ stage: 4, role: 'marshal', tUs: s.clock.nowUs(), source: 'board:A' }));
  has(text(s, 4), 'Stopped by the marshal', 'The track still has power', 'The clock goes on', 'Continue');
  s.command(5, 'abort');
  s.take(s.hall.crossing({ stage: 5, role: 'start', tUs: s.clock.nowUs(), source: 'board:B' }));
  has(text(s, 5), 'Car on the start beam');
});
test('names and reasons are written safely', () => {
  const { s } = session();
  s.hall.event().entries.find((e: Any) => e.entryId === 'e12').driverName = '<img src=x onerror=1>';
  assert.ok(!Desk.html(4, s.scene(3)).includes('<img src=x'));
  assert.ok(!Bar.html(s.scene(3)).includes('<img src=x'));
});
export type {};
