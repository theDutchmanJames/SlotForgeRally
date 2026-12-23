'use strict';
// The rally night, part 2: a championship, the rally with the wizard, and everything before the first car: check-in with a no-show, and scrutineering with
// a car that fails and may start after a repair, and one that the Director lets start.
const assert = require('node:assert/strict');
const Club = require('./night-club.cts');
type Any = any; // any: the kit of night-kit.cts

async function play(x: Any) {
  const { run, text, until, has, click, press, type, closed, tab, shot, say, night } = x;
  const sub = (id: string) => click(`[data-do="sub"][data-id="${id}"]`, 500);
  await tab('setup');
  say('the championship');
  await sub('championships');
  await click('[data-do="champ-new"]');
  await type('[data-in="name"]', 'Workshop Series');
  // (a first round from before the app, with its points typed)
  await click('[data-do="round-add"]');
  await type('[data-in="round|0|name"]', 'Opening Night');
  await type('[data-in="round|0|date"]', '2026-11-20');
  await click('[data-do="round-points"]');
  await type('[data-in="text"]', Club.OPENING.map(([n, p]: [string, number]) => `${n} ${p}`).join('\n'));
  await click('[data-do="ok"]');
  await shot('1-championship');
  await click('[data-do="ok"]', 600);
  await closed();
  night.champ = await run(`return (await api.list('championships')).find(c=>c.name==='Workshop Series').id;`);

  say('the wizard');
  await sub('rallies');
  await click('[data-do="new-event"]');
  await type('[data-in="name"]', 'Workshop Rally');
  await type('[data-in="champ"]', night.champ);
  await shot('2-wizard-name');
  await click('[data-do="next"]');
  for (let i = 1; i <= 5; i++) await click(`.ru-plist button:nth-child(${i})`);
  await shot('3-wizard-stages');
  await click('[data-do="next"]');
  await has('Suggested entries (22)');
  await click('[data-do="suggest"]');
  await has('Add 22 entries');
  await shot('4-wizard-suggested');
  await click('[data-do="ok"]');
  await has('16 drivers · 22 cars');
  await click('[data-do="next"]');
  await has('Group A', 'Group D', '5 slots');
  await shot('5-wizard-groups');
  await click('[data-do="next"]');
  await has('Is this right?', '5 stages, 3 classes, 22 cars in 4 groups of 4');
  await shot('6-wizard-ready');
  await click('[data-do="create"]', 800);
  await closed();
  await has('Workshop Rally', 'What still blocks the start');
  night.id = await run(`return (await api.list('events')).find(e=>e.name==='Workshop Rally').id;`);
  const stored = () => run(`return (await api.rallyEvent('${night.id}')).event;`);
  await shot('7-dashboard');

  say('check-in');
  await click('[data-do="page"][data-id="checkin"]');
  let e = await stored();
  const of = (driver: string, car = '') => e.entries.find((y: Any) => y.driverName === driver && (!car || y.carName === car)).entryId;
  const out = of(Club.NO_SHOW);
  await click(`[data-do="no-show"][data-id="${out}"]`);
  await click('[data-do="all-in"]');
  await until(async () => (await stored()).entries.every((y: Any) => y.checkIn === (y.entryId === out ? 'dns' : 'in')), 'everybody but one is checked in');
  say('scrutineering');
  await click('[data-do="scrut-on"]');
  await has('A failed car is');
  const row = (id: string) => text(`tr[data-entry="${id}"]`);
  // every car on the table: its axle measured, the rest looked at
  const check = async (id: string, axle: number, again = false) => {
    await click(`[data-do="car"][data-id="${id}"]`);
    await type('[data-in^="value|"]', String(axle));
    if (!again) await click('[data-do="all-pass"]'); // (a second check keeps what passed before)
    if (axle === 58.6) await shot('8-scrutineering-fails');
    await click('[data-do="ok"]');
    await closed();
  };
  e = await stored();
  for (const y of e.entries.filter((z: Any) => z.checkIn === 'in')) {
    const car = Club.CARS.find((c: Any) => c.car === y.carName);
    await check(y.entryId, y.driverName === Club.REPAIRED ? 58.6 : y.driverName === Club.LET_START ? 60.3 : car.axle);
  }
  const repaired = of(Club.REPAIRED),
    let_ = of(Club.LET_START);
  assert.match(await row(repaired), /Failed/);
  await shot('9-check-in');
  await click('[data-do="page"][data-id="dashboard"]');
  await has('to fix first', '58.6');
  assert.equal(await run(`return document.querySelector('[data-do=start]').disabled;`), true, 'a failed car blocks the start');
  await shot('10-dashboard-blocked');
  await click('[data-do="page"][data-id="checkin"]');
  await check(repaired, 57.9, true);
  assert.match(await row(repaired), /Passed/);
  await click(`[data-do="let-start"][data-id="${let_}"]`);
  await type('dialog[open] textarea,dialog[open] [data-in="reason"]', 'No other axle here tonight; the other drivers agree');
  await press('Let it start');
  await closed();
  e = await stored();
  assert.deepEqual(e.entries.find((y: Any) => y.entryId === repaired).scrut.map((y: Any) => y.result), ['failed', 'passed']);
  assert.ok(e.entries.find((y: Any) => y.entryId === let_).letStart, 'the Director lets it start');

  say('the groups');
  await click('[data-do="page"][data-id="groups"]');
  await has('Group D', 'Run order');
  assert.equal(e.groups.length, 4);
  assert.equal(new Set(e.groups.flatMap((g: Any) => g.driverIds)).size, 16);
  await shot('11-groups');
  await click('[data-do="page"][data-id="dashboard"]');
  await shot('12-dashboard-ready');
  assert.equal(await run(`return document.querySelector('[data-do=start]').disabled;`), false, 'the rally can start');
  night.no = Object.fromEntries(e.entries.map((y: Any) => [y.entryId, y.no]));
  night.out = out;
  // (the wizard took a seed from the clock; the imaginary cars of this night drive by the seed that the check has printed)
  const was = await run(`return (await api.list('events')).find(y=>y.id==='${night.id}');`);
  await run(`await api.update('events','${night.id}',${JSON.stringify({ ...was, seed: x.seed })});`);
  assert.deepEqual(await stored(), { ...e, seed: x.seed }, 'only the seed is another');
  assert.equal(await run(`return (await api.list('championships')).find(c=>c.id==='${night.champ}').rounds.length;`), 2, 'the rally is a round');
}
module.exports = { play };
