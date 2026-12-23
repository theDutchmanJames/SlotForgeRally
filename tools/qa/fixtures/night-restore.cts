'use strict';
// The rally night, part 7: another computer with an empty app gets the backup of the club, and everything is there: the results, the championship, the
// records and every crossing. The app starts again by itself in between (step 1 before it, step 2 after it).
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Sums = require('./night-sums.cts'),
  Club = require('./night-club.cts'),
  { clock, database, records } = require('./night-results.cts');
type Any = any; // any: the kit of night-kit.cts, and what the page gives back

async function play(x: Any) {
  const { app, run, until, has, click, press, tab, shot, say, wait, step, data, home, numbers } = x;
  const night: Any = JSON.parse(fs.readFileSync(path.join(home, 'after-counts', 'night.json'), 'utf8'));
  if (step === '1') {
    const again = path.join(data, 'again');
    app.relaunch = () => {
      fs.writeFileSync(again, '');
      require('../qa-completion.cts').complete(); // (this start ends here, by the app itself)
    };
    require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [night.backup] });
    say('an empty app');
    await until(`document.querySelector('.wz-card')`, 'the setup guide at the first start');
    for (const kind of ['drivers', 'slotcars', 'tracks', 'events']) assert.equal(await run(`return (await api.list('${kind}')).length;`), 0, kind);
    say('the backup');
    await tab('settings');
    await press('Backups and storage', 900);
    await click('#bk-open', 900);
    await has('16 drivers', '2 rallies');
    await shot('1-what-it-holds');
    await click('#bk-apply', 500);
    await shot('2-are-you-sure');
    numbers({ restoreFrom: Date.now() });
    await click('dialog.appdlg .btn.danger,dialog.appdlg .btn.primary', 0).catch(() => {}); // (the window can be gone at once)
    for (let i = 0; !fs.existsSync(again); i++) (assert.ok(i < 600, 'the app wants to start again'), await wait(100));
    return;
  }
  say('the app has started again');
  await until(`state.tab==='home'&&!document.querySelector('.wz-card')`, 'Home');
  await wait(1500);
  await shot('3-home');
  const table = (sel: string): Promise<string[]> => run(`return [...document.querySelectorAll(${JSON.stringify(sel)})].map(t=>t.innerText.replace(/\\s+/g,' ').trim());`);
  // our own sums on the new database, and on the old one
  const file = database(data),
    mine = Sums.count(file, night.id, [night.no[night.withdrawn]]);
  assert.deepEqual(JSON.parse(JSON.stringify(mine.rows)), night.rows, 'the same results, from the raw crossings of the restored database');
  assert.deepEqual(counts(file), counts(database(path.join(home, 'after-counts'))), 'every row of the rally tables came along');
  const again = Sums.count(file, night.real.id, [], [Club.STAGES[4]]);
  assert.deepEqual(JSON.parse(JSON.stringify(again.rows)), night.real.rows, 'and those of the short rally');
  say('the results on the pages');
  await tab('database');
  await press('Rally results', 900);
  await click(`[data-event="${night.id}"]`, 1200);
  await has('Final', 'Workshop Rally');
  const cars = (await table('.rq-t tbody tr')).filter(t => /^\d/.test(t));
  mine.rows.forEach((r: Any, i: number) => assert.ok(cars[i].startsWith(`${r.pos} `) && cars[i].includes(` ${r.driver} `) && cars[i].includes(' ' + clock(r.total)), cars[i])); // prettier-ignore
  await shot('4-standings');
  await click('[data-page="championship"]', 800);
  await has('Imaginary cars drove in this rally');
  await tab('database');
  await press('Rally results', 900);
  await click(`[data-event="${night.real.id}"]`, 1200);
  await has('Final', 'Harbour Night');
  await click('[data-page="championship"]', 800);
  const season = (await table('.rq-main tbody tr')).join('\n');
  for (const [driver, p] of night.season) assert.match(season, new RegExp(`${driver} .* ${p} [–−]`), `the points of ${driver}`);
  await shot('5-championship');
  await tab('database');
  await press('Record Book', 900);
  assert.deepEqual(await records(x), night.book, 'the same records');
  await shot('6-records');
}
// the number of rows of every rally table
function counts(file: string): Record<string, number> {
  const { DatabaseSync } = require('node:sqlite'),
    db = new DatabaseSync(file, { readOnly: true });
  try {
    const names = (db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'rally%'`).all() as Any[]).map(t => t.name);
    return Object.fromEntries(names.map((n: string) => [n, (db.prepare(`SELECT count(*) n FROM "${n}"`).get() as Any).n]));
  } finally {
    db.close();
  }
}
module.exports = { play };
