// Hall Control: the run review and the audit trail (renderer/hall/runreview.ts, audittrail.ts, hallpads.ts): what a draft becomes, what it moves, the words.
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const Scene = require('../tools/qa/fixtures/hall-scene.cts'),
  H = require('../renderer/rally/hall.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js'),
  Review = require('../renderer/hall/runreview.js'),
  Audit = require('../renderer/hall/audittrail.js'),
  Pads = require('../renderer/hall/hallpads.js'),
  T = require('../renderer/hall/halltext.js');
type Any = any; // the engine's records

const at2043 = Scene.at2043();
const open = () => {
  const x = structuredClone(at2043);
  return Run.create({ hall: H.restore(x.snapshot, x.snapshot.nowUs), clock: Run.clock({ wall: x.wall, us: x.snapshot.nowUs, rate: 0 }), store: Store.memory(), records: x.records }); // prettier-ignore
};
const plain = (html: string) => html.replace(/<\/(?:small|b|span|div|td|p)>/g, ' ').replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim(); // prettier-ignore

test('a typed time is read as people write it', () => {
  assert.deepEqual(['27.10', '27,1', '1:02.34', '12.10+11.86', ' 48 '].map(T.parse), [27100000, 27100000, 62340000, 23960000, 48000000]);
  for (const bad of ['', '0', 'abc', '1:75.00', '12..3', '-5', '1:2:3']) assert.equal(T.parse(bad), null, bad);
  assert.deepEqual(['mt', 'DNF', 'dns', '27.10', 'x'].map(Pads.cardOf), ['MT', 'DNF', 'DNS', 27100000, null]);
});
test('every change needs a reason', () => {
  const d = (more: object) => ({ ...Review.fresh(), ...more });
  for (const mode of ['penalty', 'void', 'max', 'dnf', 'more']) assert.equal(Review.correctionOf(d({ mode }), true).wants, 'reason', mode);
  assert.equal(Review.correctionOf(d({ time: '27.10' }), true).wants, 'reason');
  assert.equal(Review.correctionOf(d({ reason: 'x' }), true).wants, 'time');
  assert.equal(Review.correctionOf(d({ time: '27.10', reason: '   ' }), true).wants, 'reason');
  const reason = 'why';
  assert.deepEqual(Review.correctionOf(d({ time: '27.10', reason }), true), { kind: 'editTime', value: { us: 27100000 }, reason });
  assert.deepEqual(Review.correctionOf(d({ time: '27.10', reason, from: 'video' }), false), { kind: 'typeTime', value: { us: 27100000, from: 'video' }, reason }); // prettier-ignore
  assert.deepEqual(Review.correctionOf(d({ mode: 'penalty', penalty: -2, reason }), true), { kind: 'bonus', value: { sec: 2, label: 'Bonus' }, reason }); // prettier-ignore
  assert.deepEqual(Review.correctionOf(d({ mode: 'penalty', remove: 'p1', reason }), true), { kind: 'removePenalty', value: 'p1', reason });
  assert.deepEqual(Review.correctionOf(d({ mode: 'more', more: 1, reason }), true), { kind: 'restore', value: 1, reason });
  assert.deepEqual(Review.correctionOf(d({ mode: 'more', more: 'lap', reason }), true), { kind: 'recalculate', value: 'lap', reason });
  assert.equal(Review.correctionOf(d({ mode: 'more', more: 'start' }), true).wants, 'reason');
});
test('the run of car 14: split 2 never saw it', () => {
  const s = open(),
    sc = s.scene(),
    x = s.hall.detail('e14@2');
  assert.deepEqual(Review.points(x, sc.cfgOf(2)).map((p: Any) => p.state), ['seen', 'missed', 'open']); // prettier-ignore
  assert.match(Review.story(x, sc.cfgOf(2)), /^Split 2 never saw the car/);
  const text = plain(Review.head(x, sc) + Review.left(x, sc, Review.fresh()));
  for (const t of ['Stage 2 Quarry Climb · run at 19:14 · Group C · slot 1', 'Car 14 Mila Bos · Mini Cooper S · Classic · junior', 'Typed 27.10', 'M manual']) assert.ok(text.includes(t), `${t} in ${text}`); // prettier-ignore
  assert.match(plain(Review.crossings(x, sc.cfg.timing)), /split 1 .* split/);
});
test('a correction says what it moves before it is saved, and nothing is changed', () => {
  const s = open(),
    before = JSON.stringify(s.hall.snapshot()),
    c = { kind: 'penalty', value: { sec: 5, label: 'Time penalty' }, reason: 'cut the track' },
    p = s.preview('e3@1', c);
  assert.equal(JSON.stringify(s.hall.snapshot()), before);
  assert.equal(p.after.shownUs, 46860000);
  assert.deepEqual(p.moved.find((m: Any) => m.entryId === 'e3'), { entryId: 'e3', before: '1', after: '10' }); // prettier-ignore
  const text = plain(Review.effect(s.hall.detail('e3@1'), s.scene(), p));
  assert.match(text, /Stage 1 · Pieter Jansen 41\.86 → 46\.86/);
  assert.match(text, /On the stage P1 → P/);
  assert.match(text, /Overall: 3 Pieter Jansen 1 → 10/);
  assert.equal(s.preview('e3@1', { ...c, reason: '' }).error, 'Give a reason.');
});
test('the audit trail of tonight, newest first (DATA §4)', () => {
  const s = open(),
    sc = s.scene(),
    lines = Audit.lines(s.hall.audit());
  assert.deepEqual(
    lines.map((a: Any) => [T.hm(a.wall), a.stage, Audit.tag(a)[1], Audit.words(a, sc)]),
    [
      ['20:19', 5, '−5 s', 'Car 18 · jump start +5 s removed · marshal saw the car standing still'],
      ['20:14', 5, 'Void', 'Car 16 · 20.94 voided · beam miss · re-run 20.58 (R)'],
      ['19:14', 2, 'Typed', 'Car 14 · 27.10 (M) · split 2 beam missed; stopwatch']
    ]
  );
  assert.match(Audit.paper(s.hall.audit(), sc), /Audit trail[\s\S]*19:14[\s\S]*20:14[\s\S]*20:19/);
  const undo = s.take(s.hall.undo(lines[0].id, s.ctx(), 'wrong car'));
  assert.equal(undo.error, undefined);
  assert.equal(Audit.tag(Audit.lines(s.hall.audit())[0])[1], 'Undo');
  assert.match(Audit.table(s.hall.audit(), s.scene()), /rh-undone/);
});
test('Run review offers the rules of the rulebook, and says what they move', () => {
  const s = open(),
    x = s.hall.detail('e3@1'),
    sc = s.scene(),
    d = { ...Review.fresh(), mode: 'penalty', rule: 'wrongConfig', reason: 'Wrong configuration' };
  assert.match(Review.fields(x, sc, d), /data-rule="wrongConfig" aria-pressed="true">Wrong configuration · exclusion/);
  const c = Review.correctionOf(d, true, sc.cfg);
  assert.deepEqual(c, { kind: 'setStatus', value: 'EXC', reason: 'Wrong configuration' });
  assert.equal(Review.correctionOf({ ...d, reason: '' }, true, sc.cfg).wants, 'reason');
  assert.equal(s.preview('e3@1', c).after.status, 'EXC');
  const own = { penalties: { ...sc.cfg.penalties, own: [{ label: 'Cut "it"', sec: 5 }] } };
  assert.deepEqual(Review.correctionOf({ ...d, rule: 'own:Cut "it"' }, true, own).value, { sec: 5, label: 'Cut "it"', source: 'own' });
  assert.match(Review.fields(x, { ...sc, cfg: { ...sc.cfg, ...own } }, d), /data-rule="own:Cut &quot;it&quot;"/);
});
export type {};
