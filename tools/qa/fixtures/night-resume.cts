'use strict';
// The rally night, part 4: the app starts again after it was killed. Home offers the rally, everything that was saved is there, the cars that were on a
// stage get a re-run, and the night goes on to the last car.
const assert = require('node:assert/strict');
const Hall = require('./night-hall.cts');
type Any = any; // any: the kit of night-kit.cts, and what the page gives back

async function play(x: Any) {
  const { run, until, has, click, shot, say, wait, night, live, numbers } = x;
  const h = Hall.hall(x);
  say('Resume');
  await until(`document.querySelector('[data-hdo="resume"],[data-ready="resume"]')`, 'Resume on Home');
  await shot('1-home');
  await click('[data-hdo="resume"],[data-ready="resume"]', 1500);
  await until(`state.tab==='hall'&&!!HallControl.session()`, 'the hall');
  await h.install();
  await shot('2-resumed');
  const now = await run(`const s=Night.s();return s.hall.results().filter(r=>r.status&&r.accepted).map(r=>[r.runId,r.status,r.stageUs]);`);
  assert.deepEqual(now, night.before, 'every accepted run of before the stop is there');
  for (const [n, car] of night.running) {
    assert.equal(await h.state(n), 'Void', `stage ${n}: the car that was running gets a re-run`);
    assert.equal(await run(`return Night.car(${n});`), car);
  }
  assert.equal(await run(`return Night.s().hall.event().slot;`), 3);
  await until(() => live.length === 1, 'the screen on the TV is back by itself');
  const t0 = Date.now();
  for (const n of [3, 4, 5]) {
    say('slot ' + n);
    await h.slot(n);
  }
  numbers({ eveningSeconds: { ...night.seconds, slots3to5: Math.round((Date.now() - t0) / 1000) } });
  await wait(1500);
  await shot('3-last-car');
  await shot('4-tv', live[0]);
  assert.ok(night.runs > 100 && night.runs < 105, `the withdrawn car had driven one to four stages: ${night.runs}`);
  assert.deepEqual(await run(`const s=Night.s(),v=s.scene(1).view;return [s.hall.event().state,v.runsDone,v.runsLeft];`), ['provisional', night.runs, 0]);
  await has('Every run has a result');
}
module.exports = { play };
