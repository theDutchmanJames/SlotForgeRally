'use strict';
// The rally night, part 1: the first start. The setup guide with the stages, drivers and cars of the club, then what times each stage.
const assert = require('node:assert/strict');
const Club = require('./night-club.cts');
type Any = any; // any: the kit of night-kit.cts

async function play(x: Any) {
  const { run, until, click, press, pressStart, type, tab, shot, say, wait } = x;
  const at = async (n: number) => {
    await until(`new RegExp('step ${n} of 8','i').test(document.querySelector('.wz-eye')?.innerText||'')`, 'step ' + n);
    await wait(250);
  };
  const next = async (n: number) => (await click('[data-wz="next"]'), at(n));
  await until(`document.querySelector('.wz-card')`, 'the setup guide at the first start');
  await at(1);
  say('the stages');
  await next(2);
  for (const [i, s] of Club.STAGES.entries()) {
    if (i) await click('[data-wz="add"]');
    await type('[data-wzf="name"]', s.name);
    await click(`[data-wz="set"][data-key="type"][data-v="${s.type}"]`);
    await click(`[data-wz="set"][data-key="surface"][data-v="${s.surface}"]`);
    await type('[data-wzf="lengthM"]', String(s.lengthM).replace('.', ','));
    if (s.laps) await type('[data-wzf="laps"]', String(s.laps));
    for (let k = 0; k < (s.splits || 0); k++) await click('[data-wz="by"][data-key="splits"][data-v="1"]');
    if (s.start) await click(`[data-wz="set"][data-key="start"][data-v="${s.start}"]`);
    if (i === 2) await shot('1-stage');
    await click('[data-wz="keep"]', 400);
  }
  say('the drivers');
  await next(3);
  for (let n = await run(`return document.querySelectorAll('[data-wzname]').length;`); n < Club.DRIVERS.length; n++) await click('[data-wz="morenames"]', 120);
  await run(`document.querySelectorAll('[data-wzname]').forEach((i,n)=>i.value=${JSON.stringify(Club.DRIVERS)}[n]||'');
    document.querySelectorAll('[data-wzjunior]').forEach((i,n)=>i.checked=${JSON.stringify(Club.JUNIORS)}.includes(${JSON.stringify(Club.DRIVERS)}[n]));`);
  await shot('2-drivers');
  say('the cars');
  await next(4);
  assert.equal(await run(`return (await api.list('drivers')).length;`), 16);
  for (const c of Club.CARS) {
    await click(`[aria-label="Add a ${c.cls} car for ${c.driver}"]`);
    if (c.shared) await run(`const s=document.getElementById('wz-carpick');s.value=[...s.options].find(o=>o.textContent===${JSON.stringify(c.car)}).value;s.dispatchEvent(new Event('change',{bubbles:true}));`);
    else {
      await type('#wz-cname', c.car);
      await type('#wz-cyear', String(c.year));
      await type('#wz-caxle', String(c.axle));
      if (c.rtr) await click('#wz-crtr');
    }
    await click('[data-c="ok"]', 450);
  }
  await until(`!document.querySelector('dialog[open]')`, 'the last car');
  await shot('3-cars');
  assert.equal(await run(`return (await api.list('slotcars')).length;`), 21, 'a shared car is one car');
  assert.equal(await run(`return Object.values(state.settings.driverCars).flatMap(x=>Object.keys(x)).length;`), 22);
  say('the timing, the sensors and the screens');
  await next(5);
  await shot('4-timing');
  await next(6);
  await next(7);
  say('the test run');
  await next(8);
  await run(`const f=document.querySelector('[data-wzfast]');f.checked=true;f.dispatchEvent(new Event('change',{bubbles:true}));`);
  await click('[data-wz="goall"]', 1000);
  await until(`document.querySelector('.wz-steps.wz-go')`, 'a time on every stage', 120000);
  await shot('5-test-run');
  await click('[data-wz="next"]', 900);
  assert.equal(await run(`return state.settings.setupGuide;`), 'done');
  assert.equal(await run(`return (await api.list('events')).length;`), 0, 'the test run leaves nothing');
  await shot('6-home');

  say('Timing Hardware');
  await tab('settings');
  await press('Timing Hardware', 900);
  await pressStart('Devices');
  // (a Rally board that is not real: the device that is lost in the evening)
  await click('[data-sh-add]');
  await run(`const r=document.querySelector('dialog[open] input[name=sh-kind][value=board]');r.click();`);
  await wait(300);
  await click('[data-sh-virtual]', 1500);
  await until(`document.querySelector('dialog[open] [data-sh-give]')`, 'the virtual board');
  await shot('7-virtual-board');
  await click('[data-sh-cancel]', 500);
  await shot('8-devices');
  // Forest Loop on the virtual board, three stages on the virtual hall; Harbour Sprint keeps its key F5
  await pressStart('Timing Desk');
  await shot('9-timing-desk-keys');
  const stages = await run(`return StageSources.stages().map(s=>[s.stage,s.id,s.name]);`),
    boardId = await run(`return Devices.all().find(d=>/Virtual Mega/.test(d.name)).id;`);
  for (const [n, id] of stages) {
    if (n === 5) continue;
    await click(`[data-sh-source="${id}"]`);
    await click(`dialog[open] input[name=sh-source][value="${n === 1 ? boardId : 'virtual'}"]`);
    if (n === 1) await shot('10-source');
    await click('dialog[open] [data-sh-save]', 700);
    await x.closed();
  }
  const by = await run(`return StageSources.stages().map(s=>state.settings.stageSources[s.id]?.device);`);
  assert.deepEqual(by, [boardId, 'virtual', 'virtual', 'virtual', 'keyboard']);
  await shot('11-timing-desk');
  x.night.board = boardId;
  x.night.stageIds = stages.map((s: Any) => s[1]);
}
module.exports = { play };
