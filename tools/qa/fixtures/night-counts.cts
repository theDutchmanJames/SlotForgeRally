'use strict';
// The rally night, part 6: a short rally of one stage that is timed by hand with its key, F1. No imaginary car drives in it, so this one counts: its points
// in the championship (none for the driver who does not come), its record and its personal bests are compared with night-sums.cts. Then the backup.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Hall = require('./night-hall.cts'),
  Sums = require('./night-sums.cts'),
  Club = require('./night-club.cts'),
  { clock, database, records, tables, MB } = require('./night-results.cts');
type Any = any; // any: the kit of night-kit.cts, and what the page gives back

async function play(x: Any) {
  const { run, text, until, has, click, press, type, closed, tab, shot, say, wait, night, numbers, data, files } = x;
  const h = Hall.hall(x),
    STAGE = Club.STAGES[4];
  say('a rally on Harbour Sprint alone');
  await tab('setup');
  await click('[data-do="sub"][data-id="rallies"]', 500);
  await click('[data-do="new-event"]');
  await type('[data-in="name"]', 'Harbour Night');
  await type('[data-in="champ"]', night.champ);
  await click('[data-do="next"]');
  await click('.ru-plist button:nth-child(5)');
  await click('[data-do="next"]');
  await click('[data-do="suggest"]');
  await has('Add 22 entries');
  await click('[data-do="ok"]');
  await has('16 drivers · 22 cars');
  await click('[data-do="next"]');
  await click('[data-do="next"]');
  await has('Is this right?', '1 stage', '22 cars');
  await shot('1-wizard-ready');
  await click('[data-do="create"]', 800);
  await closed();
  const id = await run(`return (await api.list('events')).find(e=>e.name==='Harbour Night').id;`),
    stored = () => run(`return (await api.rallyEvent('${id}')).event;`);
  await click('[data-do="page"][data-id="checkin"]');
  const out = (await stored()).entries.find((y: Any) => y.driverName === Club.NO_SHOW).entryId;
  await click(`[data-do="no-show"][data-id="${out}"]`);
  await click('[data-do="all-in"]');
  await until(async () => (await stored()).entries.every((y: Any) => y.checkIn === (y.entryId === out ? 'dns' : 'in')), 'everybody but one is checked in');
  await click('[data-do="page"][data-id="dashboard"]');
  await click('[data-do="basics"]');
  const at = new Date(Date.now() + 120000).toISOString();
  await type('[data-in="date"]', at.slice(0, 10));
  await type('[data-in="time"]', at.slice(11, 16));
  await click('[data-do="ok"]', 700);
  await closed();
  assert.ok(!/imaginary/i.test(await text()), 'nothing here says that the rally does not count');
  await shot('2-dashboard');
  await click('[data-do="start"]', 1500);
  assert.equal(await run('return state.tab;'), 'hall');
  await h.install();
  await wait(500);
  say('the runs, timed with F1');
  const slots = await run(`return Night.s().hall.event().groups.length;`);
  for (let n = 1; n <= slots; n++) {
    await run(`await Night.play({only:[1],hand:1,end:()=>Night.slotDone(),ms:170000});`);
    if (n < slots) {
      await x.key('g');
      await until(`Night.s().hall.event().slot===${n + 1}`, 'slot ' + (n + 1));
    }
  }
  await run(`await Night.s().saved();`);
  assert.deepEqual(await run(`const s=Night.s(),v=s.scene(1).view;return [s.hall.event().state,v.runsDone,v.runsLeft];`), ['provisional', 21, 0]);
  await shot('3-last-car');

  say('publish');
  await click('[data-hall="tools"]', 300);
  await click('[data-tool="results"]', 900);
  await click('[data-page="check"]', 600);
  if (await run(`return document.querySelector('[data-do="publish"]').disabled;`)) {
    await run(`HallControl.session().clock.rate(900);`);
    await until(`!document.querySelector('[data-do="publish"]').disabled`, 'the protest time is over', 60000);
    await run(`HallControl.session().clock.rate(1);`);
  }
  await click('[data-do="publish"]', 500);
  await has('Harbour Night becomes final', 'round 3 counts for the championship');
  await click('dialog.appdlg .btn.primary', 1500);
  await has('The results are final');

  say('the championship against our own sums');
  const mine = Sums.count(database(data), id, [], [STAGE]);
  assert.deepEqual([mine.counts, mine.raw.size, mine.rows.length], [true, 21, 21]);
  assert.equal(mine.season.get(Club.NO_SHOW), undefined);
  await click('[data-page="championship"]', 700);
  await shot('4-championship');
  const table = (sel: string): Promise<string[]> => run(`return [...document.querySelectorAll(${JSON.stringify(sel)})].map(t=>t.innerText.replace(/\\s+/g,' ').trim());`);
  const lines = await table('.rq-main tbody tr'),
    noShow = lines.find(t => t.includes(Club.NO_SHOW));
  if (noShow) assert.match(noShow, / 0 [–−]\d*$/, 'the driver who did not come has no points');
  for (const [driver, p] of mine.season) {
    const line = lines.find(t => t.includes(driver)),
      seen = line && / (\d+) (?:[–−]\d*|leader)$/i.exec(line);
    // (who has no points may stand there with 0, or not at all)
    if (p || line) assert.equal(Number(seen?.[1]), p, `the points of ${driver}: ${p} in "${line}"`);
  }

  say('the record and the personal bests');
  await tab('database');
  await press('Record Book', 900);
  await shot('5-records');
  const book = await records(x),
    best = [...mine.bests].sort((a: Any, b: Any) => a.us - b.us)[0];
  for (const s of Club.STAGES) {
    const line = book.find((t: string) => t.includes(s.name))!;
    if (s !== STAGE) assert.match(line, /– – – –$/, `no record on ${s.name}: only imaginary cars drove there`);
    else assert.ok(line.endsWith(`${clock(best.us)} ${best.driver}`), `the record of ${s.name}: ${clock(best.us)} ${best.driver} in "${line}"`);
  }
  await press('Personal bests', 900);
  const who = await run(`return (await api.list('drivers')).find(d=>d.name===${JSON.stringify(best.driver)}).id;`),
    racingAs = '[data-in="racing-as"],select[data-pick="racing-as"]';
  await until(`document.querySelector(${JSON.stringify(racingAs)})`, 'Racing as');
  await type(racingAs, who);
  await wait(500);
  await press('Events', 700);
  await shot('6-bests');
  const page = await text();
  for (const b of mine.bests.filter((y: Any) => y.driver === best.driver)) assert.ok(page.includes(clock(b.us)), `personal best ${clock(b.us)} with the ${b.car}`);
  assert.deepEqual(tables(database(data), night.id), { records: 0, counting: 0 }, 'the rally with imaginary cars still counts for nothing');
  assert.equal(tables(database(data), id).counting, 21);

  say('the backup');
  // (a backup of another copy of the app in the same folder: the page says who clears it, and its button opens the folder)
  const { shell } = require('electron'),
    folder = path.join(data, 'documents', 'SlotForge Rally backups'),
    theirs = path.join(folder, 'SlotForge-Rally-auto-2026-10-01-200000.json');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(theirs, '{"app":"slotforge-rally-backup","appVersion":"1","date":"","data":{}}');
  let opened = '';
  shell.openPath = async (p: string) => ((opened = p), '');
  await tab('settings');
  await press('Backups and storage', 900);
  await has('by another installation', 'The app never removes backups by another installation: clear out the old ones by hand once, in the folder.');
  await click('.bv-note [data-ab-open]');
  await until(() => opened === folder, 'the button opens the folder');
  assert.ok(fs.existsSync(theirs));
  await run(`document.querySelector('.bv-note').scrollIntoView({block:'center'});`);
  await shot('7-other-installation');
  await click('#bk-save', 500);
  await until(`/Backup saved|Could not/.test(document.body.innerText)`, 'the backup', 60000);
  await has('Backup saved');
  await shot('8-backup');
  night.backup = path.join(files, fs.readdirSync(files).filter((f: string) => /backup/i.test(f) && f.endsWith('.json')).pop()!);
  night.rows = Sums.count(database(data), night.id, [night.no[night.withdrawn]]).rows;
  night.real = { id, rows: mine.rows };
  night.season = [...mine.season].filter(([, p]: [string, number]) => p);
  night.book = book;
  const db = database(data);
  numbers({ databaseMB: MB(db) + (fs.existsSync(db + '-wal') ? MB(db + '-wal') : 0), backupMB: MB(night.backup) });
}
module.exports = { play };
