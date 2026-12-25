// The Director's final check (renderer/results/): what blocks, what to look at, the changes with their places, ties, publishing and unlocking (ENGINE-SPEC
// §7.8, DATA §6).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { Scene, session, book, plain } = require('./resultsscene.ts'),
  P = require('../renderer/results/resultspages.js'),
  Book = require('../renderer/results/resultsbook.js'),
  Audit = require('../renderer/hall/audittrail.js');
type Any = any; // the engine's records
const row = (b: Any, id: string) => b.checkRows().find((r: Any) => r.id === id);
const publishButton = (html: string) => /<button[^>]*data-do="publish"[^>]*>/.exec(html)?.[0] || '';

test('after the last run: what the Director reads, in the numbers of DATA §6', () => {
  const b = book(session(Scene.night())),
    text = plain(P.check(b));
  assert.deepEqual(b.blocked(), []);
  assert.match(row(b, 'noResult').text, /110 of 110 runs/);
  assert.equal(row(b, 'maxTimes').text, '2 max times (car 9 on Stage 3, breakdown · car 20 on Stage 4, missed as a late entry) · 0 DNS');
  assert.equal(row(b, 'manual').text, '2 timed by hand, marked (M): car 14 on Stage 2 · car 21 on Stage 5');
  assert.match(row(b, 'changes').text, /Run again: car 16 on Stage 5; the old run is kept in the audit trail/);
  assert.equal(row(b, 'protests').text, 'Protest time 10 min · closed 21:35');
  assert.equal(row(b, 'scrutineering').text, '22 of 22 cars passed scrutineering. Car 9 failed at 18:38 and passed its re-check at 18:52.');
  assert.deepEqual(['noResult', 'unaccepted', 'protests', 'scrutineering', 'maxTimes', 'manual', 'changes', 'ties'].map(id => row(b, id).level), ['ok', 'ok', 'ok', 'ok', 'look', 'look', 'look', 'look']); // prettier-ignore
  // the tie, and how it was decided
  assert.match(
    text,
    /A tie, decided Equal totals of 3:12\.78 · rulebook: first stage time decides 16 Noor Peters Modern Total 3:12\.78 Stage 1 43\.66 P8 · class P4 = 0\.14 on S1 11 Kees Dekker Modern Total 3:12\.78 Stage 1 43\.80 P9 · class P5/
  );
  assert.match(text, /Stage wins: Pieter Jansen 2 · Lotte Visser 2 · Jeroen Bakker 1/);
  assert.doesNotMatch(publishButton(P.check(b)), /disabled/);
  assert.equal(P.check(b).match(/btn primary/g).length, 1, 'one red button');
});
test('the changes of the Director with the place before and after', () => {
  const list = book(session(Scene.night())).changes(),
    of = (runId: string) => list.find((c: Any) => c.line.runId === runId);
  assert.deepEqual(list.map((c: Any) => [c.kind, c.line.runId]), [['Time', 'e14@2'], ['Re-run', 'e16@5'], ['Penalty', 'e18@5'], ['Time', 'e21@5']]); // prettier-ignore
  assert.deepEqual([of('e18@5').before, of('e18@5').now], ['20', '20']);
  assert.match(of('e18@5').words, /jump start \+5 s removed · marshal saw the car standing still/);
  assert.deepEqual([of('e16@5').before, of('e16@5').now], [null, '8'], 'the re-run replaced the old run');
  assert.deepEqual([of('e14@2').before, of('e14@2').now], [null, '19'], 'without the typed time there is no result');
  // a penalty that costs places: 3:13.12 is behind the ten cars up to 3:13.04
  const s = session(Scene.night());
  s.take(s.hall.correct('e3@1', { kind: 'penalty', value: { sec: 5, label: 'Time penalty' }, reason: 'cut the track' }, s.ctx()));
  const c = book(s).changes().pop();
  assert.deepEqual([c.kind, c.before, c.now], ['Penalty', '1', '11']);
  assert.match(plain(P.check(book(s))), /P1 → P11/);
});
test('a penalty that still waits for a run blocks, until the Director puts it on the last run or drops it', () => {
  const night = () => {
    const s = session(Scene.night());
    s.take(s.hall.change((e: Any) => ({ event: { ...e, entries: e.entries.map((x: Any) => (x.entryId === 'e8' ? { ...x, pending: [{ id: 'parc-e8-1', source: 'parcFerme', label: 'Late out of parc fermé (2 min)', sec: 10 }] } : x)) } }), s.ctx())); // prettier-ignore
    return s;
  };
  const s = night(),
    before = book(s).resultOf('e8', 5);
  assert.equal(row(book(s), 'protests').level, 'block');
  assert.match(publishButton(P.check(book(s))), /disabled/);
  assert.match(
    plain(P.check(book(s))),
    /Car 8 Tom Hendriks: Late out of parc fermé \(2 min\), \+10 s\. It waits for a next run\. Put it on the last run… Drop it…/
  );
  assert.equal(P.check(book(s), { readOnly: 'x' }).includes('data-pending'), false);
  s.take(s.hall.settlePending('e8', 'parc-e8-1', { apply: false, reason: 'the clock was wrong' }, s.ctx()));
  assert.doesNotMatch(publishButton(P.check(book(s))), /disabled/);
  assert.deepEqual(book(s).resultOf('e8', 5), before);
  assert.match(
    plain(Audit.table(s.hall.audit(), s.scene())),
    /Dropped Car 8 · Late out of parc fermé \(2 min\) \+10 s dropped · the clock was wrong/
  );
  const t = night();
  t.take(t.hall.settlePending('e8', 'parc-e8-1', { apply: true, reason: 'late after the last run' }, t.ctx()));
  assert.equal(book(t).changes().pop().kind, 'Penalty');
  assert.doesNotMatch(publishButton(P.check(book(t))), /disabled/);
});
test('a rally that is still running cannot be published', () => {
  const s = session(Scene.now()),
    b = book(s),
    html = P.check(b);
  assert.equal(row(b, 'noResult').level, 'block');
  assert.equal(row(b, 'noResult').count, 36);
  assert.match(row(b, 'protests').text, /The protest time \(10 min\) starts after the last run/);
  assert.match(publishButton(html), /disabled/);
  assert.match(s.hall.publish(s.ctx()).error, /not finished yet/);
});
test('the protest time and an open protest block', () => {
  const x = Scene.night(),
    early = session({ ...x, wall: Scene.at('21:31') });
  assert.equal(row(book(early), 'protests').level, 'block');
  assert.match(row(book(early), 'protests').text, /open for 4 more minutes/);
  assert.equal(row(book(early), 'protests').title, 'The protest time is not over');
  assert.match(publishButton(P.check(book(early))), /disabled/);
  const s = session(x);
  s.take(s.hall.change((e: Any) => ({ event: { ...e, protests: [{ id: 'p1', text: 'Car 5 cut the track', open: true }] } }), s.ctx()));
  assert.equal(row(book(s), 'protests').title, 'Open penalties or protests');
  assert.match(plain(P.check(book(s))), /Car 5 cut the track Settled…/);
  assert.match(s.hall.publish(s.ctx()).error, /1 open protest/);
});
test('publish locks the event and is logged; unlock needs a reason and is logged', () => {
  const s = session(Scene.night());
  assert.equal(s.take(s.hall.publish(s.ctx())).error, undefined);
  let b = book(s);
  assert.equal(b.isFinal, true);
  assert.equal(b.published().by, 'Director');
  const text = plain(P.check(b));
  assert.match(text, /^Final check ?\? ?Final .*The results are final/);
  assert.match(text, /Published by Director · 21:40/);
  assert.match(text, /Unlock…/);
  assert.doesNotMatch(P.check(b), /data-do="publish"|btn primary/);
  assert.match(s.hall.correct('e3@1', { kind: 'penalty', value: { sec: 5, label: 'x' }, reason: 'x' }, s.ctx()).error, /final/i);
  assert.match(s.hall.unlock('  ', s.ctx()).error, /reason/);
  s.take(s.hall.unlock('a time card was read wrong', s.ctx()));
  b = book(s);
  assert.equal(b.isFinal, false);
  assert.equal(b.unlocks().pop().reason, 'a time card was read wrong');
  assert.match(P.standings(b, { by: 'overall', only: '', find: '', stage: 1, cell: 'stage', champ: '' }), /Provisional/);
});
test('nothing is published while a save has failed, or while the rally waits on Home to be resumed', () => {
  const b = book(session(Scene.night()));
  assert.match(publishButton(P.check(b, { unsaved: 2 })), /disabled/);
  assert.match(plain(P.check(b, { unsaved: 2 })), /2 saves did not work/);
  const html = P.check(b, { readOnly: 'Resume it first.' });
  assert.match(publishButton(html), /disabled/);
  assert.doesNotMatch(html, /data-do="protest"/);
});
export type {};

test('a tie of three cars: two share the place, the third is behind them on the first stage time', () => {
  const Rep = require('../renderer/results/resultsreport.js'),
    s = session(Scene.night()),
    set = (id: string, stage: number, us: number) => s.take(s.hall.correct(`${id}@${stage}`, { kind: 'editTime', value: { us }, reason: 'test' }, s.ctx())); // prettier-ignore
  // cars 3, 7 and 1: the same total, far in front; 3 and 7 equal on every stage, 1 slower on the first one and faster on the second
  for (const id of ['e3', 'e7', 'e1']) for (const n of [1, 2, 3, 4, 5]) set(id, n, 20000000);
  set('e1', 1, 21000000);
  set('e1', 2, 19000000);
  const b = book(s),
    t = b.ties().find((x: Any) => x.rows.length === 3);
  assert.deepEqual(t.parts.map((p: Any) => p.map((r: Any) => [r.entryId, r.pos])), [[['e3', 1], ['e7', 1]], [['e1', 3]]]); // prettier-ignore
  assert.deepEqual(t.cuts, [{ rule: 'stage1', stage: 1, diffUs: 1000000 }]);
  const text = plain(P.check(b));
  assert.match(text, /A tie, partly shared Equal totals of 1:40\.00 · rulebook: first stage time decides · cars 3 and 7 share P1/);
  assert.match(text, /P1 · class P\d+ = 7 .* P1 · class P\d+ = 1\.00 on S1 1 /);
  assert.match(
    plain(Rep.report(b, false)),
    /Tie: \S+ \S+ \(3\) and \S+ \S+ \(7\) share the place, ahead of \S+ \S+ \(1\) on the first stage time \(20\.00 vs 21\.00\)/
  );
});

test('final after the last run: a stored rally still offers the button, and a result the rulebook made final can be unlocked', () => {
  const night = (event: Any) => {
    const x = Scene.night();
    x.snapshot = structuredClone(x.snapshot);
    x.snapshot.rulebook = { ...x.snapshot.rulebook, results: { ...x.snapshot.rulebook?.results, finalAfter: 'lastRun' } };
    Object.assign(x.snapshot.event, event);
    return session(x);
  };
  // closed before the protest time was over, and opened on the Results page: nothing runs there, so the Director publishes it
  const open = book(night({ state: 'provisional' }));
  assert.equal(open.cfg.results.finalAfter, 'lastRun');
  assert.equal(open.isFinal, false);
  assert.doesNotMatch(publishButton(P.check(open)), /disabled/);
  const s = night({ state: 'provisional' });
  s.take(s.hall.publish({ ...s.ctx(), by: 'System' }));
  const done = P.check(book(s));
  assert.match(plain(done), /Final by the rulebook, after the last run · \d\d:\d\d/);
  assert.match(done, /data-do="unlock"/);
});
test('the reason of a typed time stays beside the time when its undo was taken back', () => {
  const s = session(Scene.night()),
    note = () => { const b = book(s); return b.noteOf(b.stageRows(2).find((r: Any) => r.entryId === 'e14')); }, // prettier-ignore
    before = note();
  assert.match(before, /^typed · \d\d:\d\d · ./);
  const run = s.hall.runs().find((r: Any) => r.runId === 'e14@2'),
    typed = run.corrections.find((c: Any) => c.kind === 'typeTime');
  typed.undoneBy = 'u1';
  run.corrections.push(
    { ...typed, id: 'u1', kind: 'undo', value: typed.id, undoes: typed.id, undoneBy: 'u2' },
    { ...typed, id: 'u2', kind: 'undo', value: 'u1', undoes: 'u1', undoneBy: undefined }
  );
  const b = Book.make({
    sc: s.scene(),
    audit: s.hall.audit(),
    runs: s.hall.runs().map((r: Any) => (r.runId === 'e14@2' ? run : r)),
    wall: s.clock.wall()
  });
  assert.equal(b.noteOf(b.stageRows(2).find((r: Any) => r.entryId === 'e14')), before);
});
