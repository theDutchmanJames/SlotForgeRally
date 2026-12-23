// Results (renderer/results/): the book and the pages on the sample night, against the numbers of DATA.md §5 (20:43) and §6 (final).
process.env.TZ = 'UTC';
const { test } = require('node:test'),
  assert = require('node:assert/strict');
const { Scene, session, book, plain, rows } = require('./resultsscene.ts'),
  W = require('./fixtures/rally/winter-event.ts'),
  P = require('../renderer/results/resultspages.js'),
  Book = require('../renderer/results/resultsbook.js'),
  Run = require('../renderer/hall/hallrun.js'),
  Store = require('../renderer/hall/hallstore.js');
type Any = any; // the engine's records
const view = (more: object = {}) => ({ by: 'overall', only: '', find: '', stage: 2, cell: 'stage', champ: '', ...more });
const now = book(session(Scene.now())),
  end = book(session(Scene.night('final', { awards: Scene.AWARDS })));
const time = (sec: number) => sec.toFixed(2);

test('standings at 20:43: places, totals, gaps and the 3/5 rule of DATA §5', () => {
  const html = P.standings(now, view()),
    got = rows(html);
  const cars = got.filter((r: string) => /^(?:\d+|[CD]\d) \d+ [A-Z]/.test(r));
  assert.equal(cars.length, 22);
  W.NOW.forEach(([label, no, done, soFar, total, gap]: Any, i: number) => {
    const r = cars[i];
    assert.ok(r.startsWith(`${label} ${no} `), `row ${i + 1}: ${r}`);
    assert.ok(r.includes(` ${done}/5 ${soFar} – ${total} ${gap} `), `car ${no}: ${r}`);
  });
  assert.ok(got.includes('Group C · ran stages 2, 4, 5 · ranked within the group'));
  assert.ok(got.includes('Group D · ran stages 4, 5, 1 · ranked within the group'));
  const text = plain(html);
  for (const t of ['Provisional', 'After stage 3 of 5 · 74 of 110 runs · updated 20:42', 'Total (3 stages)', '22 cars · 16 drivers · tie-break: first stage time', 'groups C and D are ranked in their own blocks']) assert.ok(text.includes(t), t); // prettier-ignore
  // to the car in front, and the place in the class only where it is ranked
  assert.match(cars[1], /\+0\.71 \+0\.71 1$/);
  assert.match(cars[13], /\+1:11\.73 \+1:05\.38 5$/);
  assert.match(cars[14], /3\/5 – –$/);
});
test('the gap columns follow the rule "Gaps to", on the page and in the report', () => {
  const Rep = require('../renderer/results/resultsreport.js'),
    of = (gapsTo: string) => ({ ...now, cfg: { ...now.cfg, results: { ...now.cfg.results, gapsTo } } });
  assert.equal(now.cfg.results.gapsTo, 'both', 'as it always was');
  for (const [to, heads, row] of [
    ['both', /Gap To car in front In class/, /\+1:11\.73 \+1:05\.38 5$/],
    ['leader', /Total \(3 stages\) Gap In class/, /[\d.]+ \+1:11\.73 5$/],
    ['carInFront', /Total \(3 stages\) To car in front In class/, /[\d.]+ \+1:05\.38 5$/]
  ] as [string, RegExp, RegExp][]) {
    const html = P.standings(of(to), view()),
      list = rows(html);
    assert.match(list[0], heads, to);
    assert.match(list.filter((r: string) => /^(?:\d+|[CD]\d) \d+ [A-Z]/.test(r))[13], row, to);
    const paper = rows(Rep.report(of(to), false))[0];
    assert.match(paper, { both: /Total Gap To front$/, leader: /Total Gap$/, carInFront: /Total To front$/ }[to]!, to);
  }
});
test('per class and per group', () => {
  const byClass = plain(P.standings(now, view({ by: 'class' })));
  assert.match(byClass, /Classic 8 cars Provisional 1 1 Jeroen Bakker 2:01\.71 – 2 4 Pieter Jansen 2:04\.83 \+3\.12/);
  assert.match(byClass, /– 17 Ruben Meijer 1:55\.04 3\/5 · D/);
  const group = plain(P.standings(now, view({ by: 'group' })));
  assert.match(group, /Group A Pieter, Lotte, Jeroen, Sanne · 7 cars · now on Stage 4 Snow Pass · run order 7, 1, 4, 12, 3, 2, 13/);
  assert.match(group, /2 7 Lotte Visser Lancia 037 80s & 90s 42\.31 26\.31 51\.88 47\.66 2:00\.50 P2 \+0\.71/);
  assert.match(group, /Subaru Impreza Rally Modern 41\.86 25\.83 52\.10 next 1:59\.79 P1/);
  const juniors = rows(P.standings(now, view({ only: 'junior' })));
  assert.equal(juniors.filter((r: string) => / JR /.test(r)).length, 2);
  assert.equal(rows(P.standings(now, view({ find: 'escort' }))).length, 2, 'the head and one car');
  assert.match(plain(P.standings(now, view({ find: 'nobody' }))), /No car found/);
});
test('the stage matrix at 20:43: every cell, the bests, what runs now', () => {
  const html = P.matrix(now, view()),
    list = rows(html);
  const RESULTS = W.results('now');
  for (const [label, no] of W.NOW as Any[]) {
    const row = list.find((r: string) => r.startsWith(`${label} ${no} `))!;
    for (const r of RESULTS.filter((x: Any) => x.entryId === 'e' + no)) assert.ok(row.includes(time(r.shownUs / 1e6)), `car ${no} stage ${r.stage}`); // prettier-ignore
  }
  assert.match(
    list[0],
    /Pieter 41\.86 · 19 runs .*Pieter 25\.83 · 18 runs .*Lotte 51\.88 · 15 runs .*Lotte 47\.66 · 11 runs .*Sem 20\.52 · 11 runs/
  );
  assert.match(html, /<td class="rq-c rq-w"[^>]*>41\.86/, 'a stage win is purple');
  assert.match(html, /<td class="rq-c rq-cw"[^>]*>42\.31/, 'a class stage win has the line');
  const by = (no: number) => list.find((r: string) => new RegExp(`^\\S+ ${no} `).test(r));
  assert.match(by(9), /120\.00 MT 15/);
  assert.match(by(14), /practice 27\.10 M 12/);
  assert.match(by(16), /20\.58 R 2/);
  assert.match(by(5), /countdown/);
  assert.match(by(15), /called/);
  assert.match(html, /data-live="clock-4"><\/span> · lap 3\/4/);
  // nobody has game systems here, so nothing of them shows
  assert.doesNotMatch(html, /Measured|rq-fx/);
});
test('stage results: Quarry Climb with its splits, the typed time says why', () => {
  const text = plain(P.stage(now, view()));
  assert.match(text, /1 3 Pieter Jansen Subaru Impreza Rally Modern 8\.27 17\.64 25\.83 – 1/);
  assert.match(text, /3 7 Lotte Visser Lancia 037 80s & 90s 8\.42 17\.95 26\.31 \+0\.48 1 Fastest 80s & 90s/);
  assert.match(text, /14 Mila Bos JR Mini Cooper S Classic 9\.03 — 27\.10 M \+1\.27 2 typed · 19:14 · split 2 beam missed; stopwatch/);
  assert.match(text, /18 of 22 runs · record 25\.61 \(Lotte Visser, 24 Nov 2026\) · stage best tonight 25\.83 \(Pieter Jansen\)/);
  const casts = (stage: number | null, n = 1) => ({ chosen: '', screens: [{ id: 's1', name: 'Screen 2', stage }, { id: 's2', name: 'Screen <3>', stage: null }].slice(0, n) }); // prettier-ignore
  assert.doesNotMatch(P.stage(now, view()), /rq-cast/, 'the results of a rally that is not open');
  assert.match(P.stage(now, view(), casts(null)), /data-cast="s1" data-on="1" aria-pressed="false"[^>]*>.*?Show on Screen 2<\/button>/);
  assert.match(P.stage(now, view(), casts(view().stage)), /data-on="" aria-pressed="true"[^>]*>.*?Take off Screen 2<\/button>/);
  assert.match(P.stage(now, view(), casts(null, 2)), /<select data-pick="cast".*Screen &lt;3&gt;/);
  assert.match(P.stage(now, view(), casts(null, 0)), /data-do="screens"/);
  const mt = plain(P.stage(now, view({ stage: 3 })));
  assert.match(mt, /15 9 Eva de Boer Lancia Stratos Classic 120\.00 MT \+1:08\.12 6 breakdown/);
});
test('the final result of DATA §6, with the tie', () => {
  const list = rows(P.standings(end, view())).slice(1),
    cells = rows(P.matrix(end, view())).slice(1);
  W.FINAL.forEach(([pos, no, times, total, gap, cls]: Any, i: number) => {
    assert.ok(list[i].startsWith(`${pos} ${no} `), list[i]);
    assert.ok(list[i].includes(`5/5 ${total} – ${total}`), list[i]);
    assert.ok(list[i].includes(` ${gap} `) && list[i].endsWith(` ${cls}`), list[i]);
    for (const t of times) assert.ok(cells[i].includes(time(t)), `car ${no}: ${t}`);
  });
  assert.match(list[7], /tie · S1/);
  assert.match(list[8], /tie · S1/);
  assert.match(P.matrix(end, view()), /rq-td"[^>]*this time decided the tie/);
  assert.match(plain(P.standings(end, view())), /^Standings ?\? ?Final After all 5 stages · 110 of 110 runs/);
  assert.deepEqual(end.stageWins().map((w: Any) => [w.entryId, w.stages]), [['e3', [1, 2]], ['e7', [3, 4]], ['e1', [5]]]); // prettier-ignore
});
test('side awards and stage bests of DATA §6 and §7', () => {
  const text = plain(P.awards(end));
  for (const t of ['Best junior Mila Bos Car 14 · Mini Cooper S · P19 overall 3:17.30 · 1.26 ahead of Fleur Kok', 'Best ready-to-run car Noor Peters Car 16 · Škoda Fabia Rally · P8 overall 3:12.78', '4 cars', 'Most stage wins Pieter Jansen · Lotte Visser Shared: 2 stage wins each S1 S2 · S3 S4', 'Fastest Classic on gravel Jeroen Bakker Car 1 · Ford Escort Mk2 42.95 on Stage 1 Forest Loop']) assert.ok(text.includes(t), t); // prettier-ignore
  for (const [stage, list] of W.BESTS_FINAL.entries()) for (const [t] of list) assert.ok(text.includes(time(t)), `S${stage + 1} ${t}`);
});
test('the championship after round 3 (DATA §6): counted as it stands, amber while it is provisional', () => {
  const html = P.championship(end, view()),
    text = plain(html);
  assert.match(text, /1 3 Pieter Jansen 20 25 25 · · 70 –/);
  assert.match(text, /2 7 Lotte Visser 25 20 22 PS \+2 · · 67 −3/);
  assert.match(text, /3 1 Jeroen Bakker 19 13 19 PS \+3 · · 51 −19/);
  assert.match(text, /16 18 Fleur Kok 0 1 2 · · 3 −67/);
  assert.match(text, /Round 3 of 5 · best 4 of 5 count · power stage bonus 3 \/ 2 \/ 1/);
  assert.match(text, /Club Night 4 26 Jan 2027/);
  assert.doesNotMatch(html, /rq-prov/);
  assert.match(P.championship(book(session(Scene.night())), view()), /rq-prov/);
  assert.match(plain(P.championship(Book.make({ ...end, championship: null }), view())), /round 3 of a championship/);
});
test('a round before this one that is not final: its points are shown and not added, and the page, the picture, the files and the paper say so', () => {
  const Share = require('../renderer/results/resultsshare.js'),
    Report = require('../renderer/results/resultsreport.js'),
    c = end.championship,
    open = Book.make({ ...end, championship: { ...c, rounds: c.rounds.map((r: Any) => (r.n === 2 ? { ...r, provisional: true } : r)) } }),
    says = /Round 2 is not final yet: its points are shown, and count when its result is published\./;
  const html = P.championship(open, view());
  assert.match(plain(html), /3 Pieter Jansen 20 25 25 · · 45/, '25 of round 2 is there and is not in the 45');
  assert.match(plain(html), says);
  assert.match(html, /<li class="rq-open">R2 · [^<]*not final yet/);
  assert.match(html, /rq-prov" title="This round is not final yet: its points do not count">25</);
  const card = plain(Share.card(open, 'champ:overall'));
  assert.match(card, says);
  assert.match(card, /R1 20 · R2 25 \(not final\) · R3 25/);
  assert.match(Share.text(open, 'champ:overall'), says);
  const [head, ...list] = Share.champRows(open),
    at = head.indexOf('not_final');
  assert.deepEqual(list.find((r: Any) => r[1] === 'Pieter Jansen').slice(2, 8).concat(at, head.indexOf('dropped')), [20, 25, 25, '', '', 45, 10, 9]); // prettier-ignore
  assert.equal(list.find((r: Any) => r[1] === 'Pieter Jansen')[at], 'R2');
  assert.match(plain(Report.first(open)), says);
  // every round final: nothing of it
  assert.doesNotMatch(plain(P.championship(end, view())) + plain(Share.card(end, 'champ:overall')), /not final/);
  assert.ok(!Share.champRows(end)[0].includes('not_final'));
});
test('points of the Director: DIR in the table, a line with the reason that can be taken off, no Give points when the rally is final', () => {
  const open = book(session(Scene.night())),
    e = open.event.entries[0],
    given = require('../renderer/rally/ruling.js').give(
      { ...open.event, state: 'provisional' },
      e.entryId,
      -2,
      { by: 'Director', wall: 1 },
      'Late <b>'
    ),
    b = Book.make({ ...open, sc: { ...open.sc, event: given.event } }),
    html = P.championship(b, view());
  assert.match(html, />DIR −2</);
  assert.match(html, /Points from the Director/);
  assert.match(html, /Late &lt;b&gt;/);
  assert.match(html, /data-points="given-points:1" data-how="off"/);
  assert.match(html, /data-do="give-points"/);
  assert.doesNotMatch(P.championship(end, view()), /data-do="give-points"|DIR/);
  const Share = require('../renderer/results/resultsshare.js'),
    rows = Share.champRows(b);
  assert.ok(rows[0].includes('extra_points') && rows.some((r: Any) => r.includes('Late <b> -2')));
  assert.ok(!Share.champRows(open)[0].includes('extra_points'));
});
test('game effects: Measured · Effects · Stage time, and Show only as a dashed badge that is never added', () => {
  // the example of the brief at 20:43: car 5 on Stage 3, measured 52.18 + puncture 1.22 = 53.40. The game systems themselves are tested in rally-effects;
  // here they give just this one run its effects
  const Fx = require('../renderer/rally/systems/effects.js'),
    apply = Fx.apply;
  Fx.apply = (_e: Any, list: Any[]) =>
    list.map(r => (r.runId === 'e5@3' ? { ...r, measuredUs: 52180000, effects: [{ system: 'tyres', kind: 'puncture', label: 'Puncture', us: 1220000, counted: true, detail: { chance: 0.0592 } }, { system: 'fuel', kind: 'fuelWeight', label: 'Fuel weight', us: 210000, counted: false, detail: {} }] } : { ...r, effects: [] })); // prettier-ignore
  try {
    const x = Scene.now();
    x.snapshot.event.overrides = { ...x.snapshot.event.overrides, game: { tyres: { mode: 'clock' }, fuel: { mode: 'show' } } };
    const b = book(session(x));
    const cell = (mode: string) => /<td [^>]*data-run="e5@3"[^>]*>(.*?)<\/td>/.exec(P.matrix(b, view({ cell: mode })))![1];
    assert.equal(plain(cell('stage')), '53.40 T F 9');
    assert.match(cell('stage'), /rq-show" title="Show only, not counted: Fuel weight \+0\.21"/);
    assert.equal(plain(cell('measured')), '52.18');
    assert.equal(plain(cell('all')), '52.18 +1.22 puncture (+0.21) fuel weight 53.40 T F');
    const run = plain(P.effects(b, 'e5', 3));
    assert.match(run, /Measured 52\.18 \+ Effects 1\.22 = Stage time 53\.40/);
    assert.match(
      run,
      /Measured .* 52\.18 Puncture · chance 5\.9 %, drawn from seed 48213 \+1\.22 Fuel weight show only \(\+0\.21\) Stage time 53\.40/
    );
    assert.match(run, /Stage position 3 on measured time, 9 as it counts \(15 runs on Stage 3\)/);
    assert.match(
      plain(P.stage(b, view({ stage: 3 }))),
      /Bram Mulder Citroën C4 Rally Modern 52\.18 Puncture \+1\.22 Fuel weight \+0\.21 53\.40/
    );
    assert.match(P.stage(b, view({ stage: 3 })), /class="rq-dash" title="Show only, not counted">Fuel weight \+0\.21/);
    assert.ok(rows(P.standings(b, view())).some((r: string) => r.startsWith('5 5 Bram Mulder') && r.includes('2:03.25')), 'only what counts is in the total'); // prettier-ignore
    assert.match(plain(P.matrix(b, view({ cell: 'all' }))), /Tyres on the clock · fuel show only/);
  } finally {
    Fx.apply = apply;
  }
});
test('names are escaped on every page', () => {
  const bad = '<img src=x onerror=alert(1)>"\'&',
    x = Scene.night('provisional', { awards: Scene.AWARDS });
  x.snapshot.event.name = bad;
  for (const e of x.snapshot.event.entries) ((e.driverName = bad), (e.carName = bad));
  for (const st of x.snapshot.event.stages) st.name = bad;
  for (const c of x.snapshot.event.classes) ((c.name = bad), (c.colour = 'red;"><script>'));
  const b = book(session(x));
  const html = [...['overall', 'class', 'group'].map(by => P.standings(b, view({ by, find: '"><b>' }))), P.standings(b, view()), P.standings(b, view({ by: 'group' })), P.matrix(b, view()), P.stage(b, view()), P.awards(b), P.check(b), P.championship(b, view())].join(''); // prettier-ignore
  assert.doesNotMatch(html, /<img|<script|<b>"/);
  assert.match(html, /&lt;img src=x/);
});
test('a stored rally opens without a hall, is corrected through the same storage, and never leaves a checkpoint', async () => {
  const kept = Store.memory(),
    x = Scene.night();
  await kept.saveEvent({ saveKey: 'a', event: x.snapshot.event, rulebook: x.snapshot.rulebook, audit: x.snapshot.audit });
  for (const run of x.snapshot.runs) await kept.saveRun({ saveKey: 'b', eventId: x.snapshot.event.id, run, audit: [] });
  let checks = 0;
  const store = { ...kept, saveCheckpoint: async () => void checks++, clearCheckpoint: async () => void checks++ };
  assert.equal(await Book.openSession('nothing', store), null);
  const s = await Book.openSession('winter-3', store, Run.clock({ wall: x.wall, us: 1e6, rate: 0 }));
  assert.equal(book(s).standings().rows[0].entryId, 'e3');
  const o = s.take(s.hall.correct('e3@1', { kind: 'penalty', value: { sec: 5, label: 'Time penalty' }, reason: 'cut the track' }, s.ctx()));
  assert.equal(o.error, undefined);
  await s.saved();
  assert.equal(kept.kept.runs['e3@1'].corrections.pop().reason, 'cut the track');
  assert.ok(Object.values(kept.kept.audit).some((a: Any) => a.action === 'penalty' && a.runId === 'e3@1'));
  assert.equal(book(s).standings().rows[0].entryId, 'e7');
  assert.match(
    rows(P.standings(book(s), view())).find((r: string) => / 3 Pieter Jansen Subaru/.test(r)),
    /\+5\.00 3:13\.12/
  );
  await new Promise(r => setTimeout(r, 450));
  await s.stop();
  assert.equal(checks, 0);
});
export type {};
