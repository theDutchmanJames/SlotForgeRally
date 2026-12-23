'use strict';
// The rally night, part 5: the Director makes a tie by correcting a time from a time card, does the final check and publishes; then the paper and the files,
// the championship, the records and personal bests, and a backup. Every result on the pages and in the files is compared with night-sums.cts.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Hall = require('./night-hall.cts'),
  Sums = require('./night-sums.cts'),
  Club = require('./night-club.cts');
type Any = any; // any: the kit of night-kit.cts, and what the page gives back

const clock = (us: number) => {
  const h = Math.round(us / 1e4),
    m = Math.floor(h / 6000);
  return `${m ? m + ':' : ''}${String(Math.floor((h % 6000) / 100)).padStart(m ? 2 : 1, '0')}.${String(h % 100).padStart(2, '0')}`;
};
// (the database that is in use: after a restore the one before it is kept beside it)
const database = (data: string) => {
  const dir = path.join(data, 'slotforge-rally');
  return path.join(dir, 'sqlite', JSON.parse(fs.readFileSync(path.join(dir, 'storage-backend.json'), 'utf8')).generation, 'working', 'working.sqlite');
};
const MB = (file: string) => Math.round(fs.statSync(file).size / 1024 / 10.24) / 100;

async function play(x: Any) {
  const { run, text, until, has, click, press, type, closed, tab, shot, say, wait, night, numbers, data, files } = x;
  const h = Hall.hall(x),
    no = (id: string): number => night.no[id],
    sums = () => Sums.count(database(data), night.id, [no(night.withdrawn)]);

  say('back in the hall');
  await until(`document.querySelector('[data-hdo="resume"],[data-ready="resume"]')`, 'Resume on Home');
  await click('[data-hdo="resume"],[data-ready="resume"]', 1500);
  await until(`state.tab==='hall'&&!!HallControl.session()`, 'the hall');
  await h.install();

  say('a correction that makes a tie');
  let mine = sums();
  // (the two cars that are closest together; the slower one gets the difference back on stage 2)
  const pairs = mine.rows.slice(1).map((r: Any, i: number) => ({ slow: r, fast: mine.rows[i], gap: r.total - mine.rows[i].total }));
  const pair = pairs.filter((p: Any) => p.gap > 0 && p.slow.no && p.slow.times[1] < 60e6 && p.slow.times[0] !== p.fast.times[0]).sort((a: Any, b: Any) => a.gap - b.gap)[0]; // prettier-ignore
  const entry = Object.keys(night.no).find(id => no(id) === pair.slow.no)!;
  night.tie = [pair.fast.no, pair.slow.no];
  await click('[data-hall="tools"]', 300);
  await click('[data-tool="results"]', 900);
  await click('[data-page="matrix"]');
  await shot('1-matrix-before');
  await click(`[data-run="${entry}@2"]`, 600);
  await click('[data-mode="time"]');
  await type('[data-field="time"]', clock(pair.slow.times[1] - pair.gap));
  await type('[data-field="reason"]', 'The time card was read wrong');
  await wait(500);
  await shot('2-correction');
  await click('[data-save]', 900);
  await closed();
  mine = sums();
  const tied = mine.rows.filter((r: Any) => night.tie.includes(r.no));
  assert.equal(tied[0].total, tied[1].total, 'the two totals are equal');

  say('the final check');
  await click('[data-page="check"]', 600);
  await has('Equal totals of ' + clock(tied[0].total), 'Every run has a time', '107 of 107 runs');
  await shot('3-check');
  if (await run(`return document.querySelector('[data-do="publish"]').disabled;`)) {
    // (the hall ran a minute in a second, so its evening ended hours after the clock on the wall: the protest time is waited for at speed as well)
    say('the protest time');
    await run(`HallControl.session().clock.rate(900);`);
    await until(`!document.querySelector('[data-do="publish"]').disabled`, 'the protest time is over', 60000);
    await run(`HallControl.session().clock.rate(1);`);
  }
  await click('[data-do="publish"]', 500);
  await has('Workshop Rally becomes final', 'wins by', 'round 2 counts for the championship');
  await shot('4-publish');
  await click('dialog.appdlg .btn.primary', 1500);
  await has('The results are final', 'Published by Director');

  say('the standings against our own sums');
  await click('[data-page="standings"]', 600);
  await shot('5-final-standings');
  const table = (sel: string): Promise<string[]> => run(`return [...document.querySelectorAll(${JSON.stringify(sel)})].map(t=>t.innerText.replace(/\\s+/g,' ').trim());`);
  const total = (r: Any) => clock(r.total);
  const cars = (await table('.rq-t tbody tr')).filter(t => /^\d/.test(t));
  assert.equal(cars.length, mine.rows.length);
  mine.rows.forEach((r: Any, i: number) => {
    // (the no-show has no run, so our sums do not know his number)
    const start = `${r.pos} ${r.no ?? '\\d+'} ${r.driver} (JR )?${r.car}`.replace(/[()]/g, c => (r.car.includes(c) ? '\\' + c : c));
    assert.match(cars[i], new RegExp('^' + start), `place ${r.pos}`);
    assert.ok(cars[i].includes(' ' + total(r)), `${r.driver}: ${total(r)} in "${cars[i]}"`);
    assert.ok(cars[i].endsWith(' ' + r.classPos), `${r.driver}: P${r.classPos} in class in "${cars[i]}"`);
    if (i) assert.ok(cars[i].includes(`+${clock(r.gap)} `), `${r.driver}: +${clock(r.gap)} in "${cars[i]}"`);
    assert.equal(cars[i].includes('TIE'), night.tie.includes(r.no));
  });

  say('the paper and the files');
  await click('[data-page="export"]', 600);
  for (const what of ['pdf', 'csv', 'png']) {
    await click(`[data-do="${what}"]`, 300);
    await until(async () => /saved: |could not/.test(await text()), what, 90000);
    assert.match(await text(), /saved: /);
    await click('[data-page="standings"]');
    await click('[data-page="export"]', 400);
  }
  await shot('6-export');
  const file = (end: string) => fs.readFileSync(path.join(files, fs.readdirSync(files).find((f: string) => f.endsWith(end))!));
  const csv = file('stage matrix.csv').toString('utf8').replace(/^\ufeff/, '').trim().split('\r\n').map((l: string) => l.split(l.includes(';') ? ';' : ',')); // prettier-ignore
  mine.rows.forEach((r: Any, i: number) => {
    const l = csv[i + 1];
    assert.deepEqual([l[0], l[2], l[3], l[13], l[14], l[15]], [String(r.pos), r.driver, r.car, (r.total / 1e6).toFixed(2), (r.gap / 1e6).toFixed(2), String(r.classPos)]); // prettier-ignore
    if (r.no) assert.deepEqual(l.slice(6, 11).map(Number), r.times.map((t: number) => t / 1e6), `the stage times of car ${r.no}`);
  });
  assert.equal(file('results.pdf').subarray(0, 5).toString(), '%PDF-');
  const png = file('Overall.png');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350]);
  await pdf(files, mine);

  // Faults of the app that this night met and that are not repaired yet (docs/RALLY-TODO.md). Each one must still be there: when it is gone, this
  // check says so, and its line here goes.
  const known: string[] = [];
  say('the championship');
  await click('[data-page="championship"]', 700);
  await shot('7-championship');
  const points = new Map<string, number>((await table('.rq-main tbody tr')).map(t => /^\d+ \d+ (\D+?) (?:JR )?[\d·].* (\d+) [–−]\d*$/.exec(t)!).map((m): [string, number] => [m[1], Number(m[2])])); // prettier-ignore
  for (const [driver, p] of mine.season)
    if (driver === Club.NO_SHOW) {
      assert.equal(p, 0);
      assert.equal(points.get(driver), 1, 'KNOWN FAULT GONE: the no-show gets no point any more');
      known.push('A driver who did not come gets championship points (1 for the last place), and the rulebook says 0.');
    } else assert.equal(points.get(driver), p, `the points of ${driver}`);

  say('records and personal bests');
  await tab('database');
  await press('Record Book', 900);
  await shot('8-records');
  const book = (await table('.lib-rbm tbody tr')).map(t => t.replace(/New tonight |M (?=[A-Z])/g, ''));
  const fastest = (stage: number, imaginary: string[]) => mine.bests.filter((b: Any) => b.stage === stage && imaginary.includes(b.imaginary)).sort((a: Any, b: Any) => a.us - b.us)[0]; // prettier-ignore
  for (const n of [2, 4]) assert.match(book[n - 1], /– – – –$/, `no record on stage ${n}: only the virtual hall drove there`);
  for (const n of [3, 5]) {
    const b = fastest(n, ['']);
    assert.ok(book[n - 1].endsWith(`${clock(b.us)} ${b.driver}`), `the record of stage ${n}: ${clock(b.us)} ${b.driver} in "${book[n - 1]}"`);
  }
  assert.equal(fastest(1, ['']) === undefined || !book[0].endsWith(fastest(1, ['']).driver), true);
  const wrong = fastest(1, ['', 'board']);
  assert.ok(book[0].endsWith(`${clock(wrong.us)} ${wrong.driver}`), 'KNOWN FAULT GONE: an imaginary car of the virtual board sets no record any more');
  known.push(`An imaginary car of the virtual Rally board sets a club record (${clock(wrong.us)} on stage 1).`);
  // the personal bests of the driver with the record on stage 5
  const champion = fastest(5, ['']);
  await press('Personal bests', 900);
  const id = await run(`return (await api.list('drivers')).find(d=>d.name===${JSON.stringify(champion.driver)}).id;`);
  await until(`document.querySelector('[data-in="racing-as"],select[data-pick="racing-as"]')`, 'Racing as');
  await type('[data-in="racing-as"],select[data-pick="racing-as"]', id);
  await wait(500);
  await press('Events', 700);
  await shot('9-bests');
  const page = await text();
  for (const b of mine.bests.filter((y: Any) => y.driver === champion.driver && y.stage === 5))
    assert.ok(page.includes(clock(b.us)), `personal best ${clock(b.us)} with the ${b.car}`);
  for (const b of mine.bests.filter((y: Any) => y.driver === champion.driver && y.imaginary === 'hall'))
    assert.ok(!page.includes(clock(b.us)), `no personal best from the virtual hall: ${clock(b.us)}`);

  say('the backup');
  await tab('settings');
  await press('Backups and storage', 900);
  await click('#bk-save', 500);
  await until(`/Backup saved|Could not/.test(document.body.innerText)`, 'the backup', 60000);
  await has('Backup saved');
  await shot('10-backup');
  night.backup = path.join(files, fs.readdirSync(files).filter((f: string) => /backup/i.test(f) && f.endsWith('.json')).pop()!);
  night.rows = mine.rows;
  night.season = [...points];
  night.book = book;
  const db = database(data);
  numbers({
    databaseMB: MB(db) + (fs.existsSync(db + '-wal') ? MB(db + '-wal') : 0),
    backupMB: MB(night.backup),
    runs: mine.raw.size,
    knownFaults: known
  });
  for (const k of known) console.log('  KNOWN FAULT, still there: ' + k);
}
// the report, read back where this computer has pdftotext
async function pdf(files: string, mine: Any) {
  const { spawnSync } = require('node:child_process'),
    tool = ['pdftotext', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe'].find(t => !spawnSync(t, ['-v']).error);
  if (!tool) return console.log('  The text of the PDF was not read back: this computer has no pdftotext. Look at it by eye.');
  const name = path.join(files, fs.readdirSync(files).find((f: string) => f.endsWith('results.pdf'))!),
    out = spawnSync(tool, ['-layout', '-enc', 'UTF-8', name, '-'], { encoding: 'utf8' }).stdout.replace(/ +/g, ' ');
  for (const r of mine.rows) assert.ok(out.includes(clock(r.total)) && out.includes(r.driver), `PDF: ${r.driver} ${clock(r.total)}`);
}
module.exports = { play, clock, database };
