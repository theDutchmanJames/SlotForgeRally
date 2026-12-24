'use strict';
// The rally night, part 3: the start, a hall screen and a phone, and the first slots with everything that goes wrong on a real evening. It ends in slot 3
// with cars on the stages: the app is killed there.
const assert = require('node:assert/strict');
const Hall = require('./night-hall.cts');
type Any = any; // any: the kit of night-kit.cts, and what the page gives back

async function play(x: Any) {
  const { run, until, has, click, press, pressStart, type, closed, tab, shot, say, wait, night, live } = x;
  const h = Hall.hall(x),
    of = (r: Any[], id: string, stage: number) => r.find(y => y.entryId === id && y.stage === stage);
  say('the start');
  await tab('setup');
  await click(`[data-event="${night.id}"] button`);
  // (the evening starts in two minutes, whenever this check runs)
  const at = new Date(Date.now() + 120000).toISOString();
  await click('[data-do="basics"]');
  await type('[data-in="date"]', at.slice(0, 10));
  await type('[data-in="time"]', at.slice(11, 16));
  await click('[data-do="ok"]', 700);
  await closed();
  await click('[data-do="start"]', 1500);
  assert.equal(await run('return state.tab;'), 'hall');
  await h.install();
  await shot('1-hall-control');

  say('a hall screen and a phone');
  await run(`document.querySelector('#mb-live').click();`);
  await wait(900);
  await click('.lsm [data-do="add"]');
  await click('dialog[open] [data-kind="window"]', 800);
  await until(() => live.length === 1, 'the screen on the TV');
  await run(`state.settings=await api.setSettings({netPort:${x.port}});`); // (not the port of an app that runs on this computer)
  await click('.lsm [data-do="network"]');
  await click('.lsm [data-share]', 900);
  await until(`!/Sharing is off/.test(document.querySelector('.lsm').innerText)`, 'sharing is on');
  await shot('2-network');
  const tv = live[0],
    phone = await Hall.phone(x);
  const both = async (what: RegExp, why: string) => {
    for (const [name, w] of [['the hall screen', tv], ['the phone', phone]]) await until(async () => what.test(await Hall.textOf(w)), `${name}: ${why}`); // prettier-ignore
  };
  await both(/workshop rally/i, 'the rally');
  await h.back();

  const t0 = Date.now();
  // ---- slot 1 ----
  say('a max time and a re-run on stage 2');
  await h.to(2, 'Running');
  night.maxed = await run('return Night.car(2);');
  await h.hit(2, 'b');
  assert.equal(await h.state(2), 'MaxTime');
  await h.hit(2, 'Enter');
  await h.to(2, 'Finished');
  night.rerun = await run('return Night.car(2);');
  await h.hit(2, 'r');
  await h.reason('Beam missed the car');
  await shot('3-re-run');
  await click('dialog[open] [data-send]');
  await closed();
  assert.equal(await h.state(2), 'Void');
  await h.to(2, 'Finished');
  assert.equal(await run('return Night.car(2);'), night.rerun, 'the same car runs again');
  await h.hit(2, 'Enter');

  say('a typed time on stage 3');
  await h.to(3, 'CarCalled');
  night.typed = await run('return Night.car(3);');
  await h.hit(3, 't');
  await type('[data-time]', '52.34');
  await h.reason('Beam missed the car');
  await shot('4-typed-time');
  await click('dialog[open] [data-send]');
  await closed();
  assert.equal(of(await h.results(), night.typed, 3).stageUs, 52340000);

  say('stage 1 loses its board during a run');
  await h.to(1, 'Running');
  night.lost = await run('return Night.car(1);');
  await tab('settings');
  await press('Timing Hardware', 700);
  await pressStart('Virtual Mega');
  await click('[data-rb-close]', 600);
  await has('Disconnect the board?', 'Forest Loop is running on this board');
  await press('Disconnect', 600);
  await h.back();
  await until(`/lost · F1 times it/.test(document.querySelector('[data-desk="1"]').innerText)`, 'the desk says that its board is lost');
  await shot('5-board-lost');
  await run(`Night.s().clock.rate(20);`);
  for (let i = 0; i < 5 && (await h.state(1)) === 'Running'; i++) (await wait(620), await x.key('F1'));
  await run(`Night.s().clock.rate(1);`);
  assert.equal(await h.state(1), 'Finished', 'the key times the car home');
  await h.hit(1, 'Enter');
  await tab('settings');
  await press('Timing Hardware', 700);
  await pressStart('Timing Desk');
  await shot('6-timing-desk-lost');
  await click(`[data-sh-connect="${night.board}"]`, 900);
  await h.back();
  await until(`!/lost/.test(document.querySelector('[data-desk="1"]').innerText)`, 'the board is back');
  await h.to(1, 'Finished');
  night.backAgain = await run('return Night.car(1);');
  await h.hit(1, 'Enter');
  assert.equal(of(await h.results(), night.backAgain, 1).status, 'ok');

  say('two jump starts on stage 1');
  // (a car rolls over the line while the reds are on: a virtual car of the sensor test)
  const jump = async () => {
    await run(`Night.s().clock.rate(0.4);`);
    await h.hit(1, ' ');
    assert.equal(await h.state(1), 'Countdown');
    await tab('settings');
    await press('Timing Hardware', 300);
    await pressStart('Sensor test', 200);
    await click(`[data-sh-tstage="${night.stageIds[0]}"]`, 100);
    await click('[data-sh-walk]', 100);
    await until(`Night.state(1)!=='Countdown'||Night.s().hall.runs().find(r=>r.entryId===Night.car(1)&&r.stage===1).attempts.at(-1).jump`, 'the jump start');
    await h.back();
    await run(`Night.s().clock.rate(1);`);
  };
  await h.to(1, 'Ready');
  night.jumper = await run('return Night.car(1);');
  await jump();
  assert.equal(await h.state(1), 'JumpStart', 'the first one is a restart');
  await shot('7-jump-start');
  await jump();
  await shot('8-second-jump-start');
  await h.to(1, 'Finished');
  await h.hit(1, 'Enter');
  const jumped = of(await h.results(), night.jumper, 1);
  assert.deepEqual([jumped.status, jumped.penalties.map((p: Any) => p.us), jumped.stageUs - jumped.measuredUs], ['ok', [5000000], 5000000], 'the second one costs five seconds');

  say('a penalty on stage 4');
  await h.to(4, 'Finished');
  night.penalty = await run('return Night.car(4);');
  await h.hit(4, 'Enter');
  await click(`[data-run="${night.penalty}@4"]`);
  await click('dialog.rh-ww [data-mode="penalty"]');
  await click('dialog.rh-ww [data-pen="10"]');
  await type('dialog.rh-ww [data-field="reason"]', 'Marshal touched the car');
  await wait(300);
  await shot('9-penalty');
  await click('dialog.rh-ww [data-save]');
  await closed();
  const pen = of(await h.results(), night.penalty, 4);
  assert.equal(pen.stageUs - pen.measuredUs, 10000000, 'ten seconds on top');
  await shot('10-hall-after-the-incidents');
  say('the rest of slot 1');
  // (a finish stands on the big screen for 8 s, and then the whole hall comes back. Closing and storing the slot can take most of that on a busy computer, so
  // the big screen notes by itself what it shows, from before the last cars on)
  await tv.webContents.executeJavaScript(
    `window.qaSeen=[];window.qaLook=setInterval(()=>{const t=document.body.innerText.replace(/\\s+/g,' ');if(/stage \\d results so far/i.test(t)&&qaSeen.at(-1)!==t)qaSeen.push(t);},100);0`
  );
  await h.slot(1);
  const seen: string[] = await tv.webContents.executeJavaScript('clearInterval(window.qaLook);window.qaSeen');
  assert.ok(seen.length, 'the results of a stage on the TV after a finish');
  const big = seen.at(-1)!;
  await shot('11-tv-slot-2', tv);
  await shot('12-phone-slot-2', phone);
  // (the phone opens the standings; its driver looks at the places)
  await phone.webContents.executeJavaScript(`document.querySelector('[data-go="standings"]').click();`);
  await until(async () => /provisional|after stage/i.test(await Hall.textOf(phone)), 'the standings on the phone');
  await wait(800);
  await shot('13-phone-standings', phone);
  // both follow: the leader on the phone; on the TV a stage where something happened last, with its fastest car and the runs of cars that came
  const first = await run(`const r=Night.s().scene(1).standings.rows.find(y=>y.pos===1),e=Night.s().scene(1).entry(r.entryId);return [e.driverName];`);
  const small = await Hall.textOf(phone);
  assert.ok(small.toLowerCase().includes(first[0].split(' ')[0].toLowerCase()), `${first[0]} leads, on the phone too: ${small.slice(0, 400)}`);
  const n = Number(/stage (\d) results so far/i.exec(big)![1]),
    fast = await run(`const s=Night.s().scene(1),rows=s.rows(${n}).filter(r=>r.result.reason!=='noShow'),r=rows.find(y=>y.pos===1);return {name:s.event.stages.find(y=>y.stage===${n}).name,driver:s.entry(r.entryId).driverName,time:HallText.time(r.us,s.cfg.timing),runs:rows.length};`); // prettier-ignore
  for (const word of [fast.name, fast.driver, fast.time, fast.runs + ' of 21 runs']) assert.ok(big.toLowerCase().includes(word.toLowerCase()), `${word} on the TV: ${big.slice(0, 600)}`);

  // ---- slot 2 ----
  say('a car withdraws');
  await run(`await Night.play({end:()=>Night.s().hall.results().filter(r=>r.status&&r.stage===3).length>8});`);
  night.withdrawn = await run(`const s=Night.s(),e=s.hall.event(),busy=[1,2,3,4,5].map(Night.car);return e.entries.find(y=>y.checkIn==='in'&&y.groupId==='C'&&!busy.includes(y.entryId)&&y.driverName==='Sem Willems')?.entryId;`);
  await tab('setup');
  await click('[data-do="page"][data-id="entries"]');
  await click(`[data-do="withdraw"][data-id="${night.withdrawn}"]`);
  await type('dialog[open] textarea,dialog[open] [data-in="reason"]', 'The motor is gone');
  await press('Withdraw');
  await closed();
  await has('Withdrawn');
  // (which stages that car had driven by then depends on the evening: 22 cars on 5 stages, without the five runs of the no-show and what this car did not drive)
  night.runs = 22 * 5 - 5 - (5 - (await run(`return Night.s().hall.results().filter(r=>r.status&&r.entryId==='${night.withdrawn}').length;`)));
  await shot('14-withdrawn');
  await h.back();
  say('the rest of slot 2');
  await h.slot(2);

  // ---- slot 3: the app stops ----
  say('slot 3, and the app stops');
  await run(`await Night.play({end:()=>Night.s().hall.results().filter(r=>r.status&&r.status!=='DNS').length>=48&&[1,2,3,4,5].filter(n=>Night.state(n)==='Running').length>=2});`);
  await wait(1200); // (the hall is stored 0.4 s after a change)
  night.running = await run(`return [1,2,3,4,5].filter(n=>Night.state(n)==='Running').map(n=>[n,Night.car(n)]);`);
  await run(`await Night.s().saved();`);
  night.before = await run(`const s=Night.s();return s.hall.results().filter(r=>r.status&&r.accepted).map(r=>[r.runId,r.status,r.stageUs]);`);
  night.seconds = { untilTheStop: Math.round((Date.now() - t0) / 1000) };
  await shot('15-before-the-stop');
  phone.destroy();
  night.kill = true;
}
module.exports = { play };
