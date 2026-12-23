'use strict';
// What a Director changes in the middle of the rally night (night-drive.cts, the word "changes"): late entries of new drivers and of drivers who already
// have a car, in their own group or in another one, with and without a choice of stages; a car that is withdrawn; a driver who checks in when his group
// has begun; a car that goes on with another driver; a car that is called ahead of its group; a skipped car. Every number comes from the seed, with keys
// of its own, so the other nights keep theirs. Our own sum afterwards: every car was called on every stage exactly once, whatever happened.
const assert = require('node:assert/strict'),
  Rng = require('../../../renderer/rally/rng.js');
type Any = any; // any: the engine's records

const NEW = ['Anna Vermeer', 'Hugo Prins'];
/** seen: the hall and the session as they are now (they are made again when the program was stopped) */
function make(seed: number, seen: { hall: () => Any; session: () => Any; state: (n: number) => string }) {
  const draw = (what: string, min = 0, max = 1) => min + (max - min) * Rng.draw(seed, 'changes', 0, what),
    pick = (what: string, list: Any[]) => list[Math.floor(draw(what) * list.length)],
    event = () => seen.hall().event(),
    has = (id: string, stage: number) => seen.hall().results().some((r: Any) => r.entryId === id && r.stage === stage && r.status), // prettier-ignore
    onDesk = (id: string) => [1, 2, 3, 4, 5].some(n => !['Idle', 'Closed', 'Void'].includes(seen.state(n)) && seen.hall().desk(n).data.entryId === id), // prettier-ignore
    ok = (o: Any, what: string) => assert.equal(o.error, undefined, `seed ${seed}, ${what}: ${o.error}`),
    say = (text: string) => log.push(text);
  let known: Any = {};
  const log: string[] = [],
    calls = new Map<string, number>(), // entry@stage -> how often it was called for a run
    skips = new Map<string, number>(),
    left = new Set<string>(), // the cars that their group left behind, entry@stage
    told = new Set<string>(), // the ones that the Director was told of
    expected = new Set<string>(), // the ones that have to be left behind: the driver who came late, and the stages that are run later by choice
    missed = new Map<string, number[]>(),
    withdrawn: number[] = [];
  // the stages a group has had, counted by hand: their slot is over, or every car of it has a result there and one of them drove
  function had(group: string): number[] {
    const e = event(),
      cars = e.entries.filter((x: Any) => x.groupId === group && x.checkIn === 'in'),
      drove = (stage: number) => cars.filter((x: Any) => has(x.entryId, stage)),
      order = e.rotation.cells.map((c: Any) => c[group]);
    return order.filter((stage: number, i: number) => i + 1 < e.slot && order.slice(i + 1).some((s: number) => drove(s).length) ? true : i + 1 < e.slot || (cars.length > 0 && drove(stage).length === cars.length)); // prettier-ignore
  }
  const plan: { at: number; what: string; run: () => boolean }[] = [];
  const twoStages = (what: string) => 5 + Math.floor(draw(what, 0, 75));
  // two late entries at least: one of a driver who has a car already, one of a driver nobody knows
  const enter = (k: number, who: 'again' | 'new') => () => {
    const e = event(),
      no = 30 + k,
      old = pick(`driver${k}`, e.entries.filter((x: Any) => x.checkIn === 'in')),
      driver = who === 'new' ? { driverId: `new-${k}`, driverName: NEW[k % NEW.length] } : { driverId: old.driverId, driverName: old.driverName },
      groupId = pick(`group${k}`, ['A', 'B', 'C', 'D']),
      gone = had(groupId),
      all = [1, 2, 3, 4, 5];
    // half of them: the stages the group has had are missed. The others choose: one of those is run after all, or one that is to come is not
    const choose = draw(`choose${k}`) < 0.5,
      extra = pick(`extra${k}`, all.filter(n => !gone.includes(n))),
      late = pick(`later${k}`, gone),
      list = !choose ? gone : late && draw(`which${k}`) < 0.6 ? gone.filter(n => n !== late) : [...gone, extra].filter(Boolean);
    if (list.length >= 5) return true;
    const entry = { entryId: `e${no}`, no, ...driver, carId: `car${no}`, carName: `Late car ${no}`, classId: old.classId, groupId, tags: [], rtr: false, checkIn: 'in', scrut: [], parc: [], ...(choose ? { late: { wall: 0, missed: list } } : {}) }; // prettier-ignore
    const o = seen.session().take(seen.hall().lateEntry(entry, { ...seen.session().ctx(), by: 'Director' }, { anyway: true }));
    ok(o, `late entry ${no}`);
    const put = event().entries.find((x: Any) => x.no === no);
    assert.deepEqual([...put.late.missed].sort(), [...list].sort(), `seed ${seed}: car ${no} misses in group ${groupId}`);
    missed.set(put.entryId, list);
    for (const n of gone) if (!list.includes(n)) expected.add(`${put.entryId}@${n}`);
    say(`slot ${event().slot}: ${driver.driverName}${who === 'again' ? ` (group ${old.groupId})` : ''} enters car ${no} in group ${groupId}, misses ${list.join(',') || 'nothing'}`); // prettier-ignore
    return true;
  };
  plan.push({ at: twoStages('at1'), what: 'again', run: enter(1, 'again') }, { at: twoStages('at2'), what: 'new', run: enter(2, 'new') }, { at: twoStages('at3'), what: 'again', run: enter(3, 'again') }); // prettier-ignore
  plan.push({
    at: twoStages('wd'),
    what: 'withdraw',
    run: () => {
      const e = event().entries.find((x: Any) => x.no === 1 + Math.floor(draw('wdWho') * 16)); // (not car 17, who comes late)
      if (onDesk(e.entryId)) return false;
      ok(seen.session().take(seen.hall().change((ev: Any) => require('../../../renderer/rally/event.js').withdraw(ev, e.entryId, seen.session().ctx(), 'Broken'), seen.session().ctx())), 'withdraw'); // prettier-ignore
      withdrawn.push(e.no);
      say(`slot ${event().slot}: car ${e.no} of group ${e.groupId} withdrawn`);
      return true;
    }
  });
  // (the driver who was not there: he comes after all, on two nights of three)
  if (draw('comes') < 2 / 3)
    plan.push({
      at: twoStages('in'),
      what: 'check in',
      run: () => {
        for (const n of had('D')) expected.add(`e17@${n}`);
        ok(seen.session().take(seen.hall().change((ev: Any) => require('../../../renderer/rally/event.js').setCheckIn(ev, 'e17', 'in', seen.session().ctx()), seen.session().ctx())), 'check in'); // prettier-ignore
        say(`slot ${event().slot}: car 17 checks in, group D has had ${had('D').join(',') || 'nothing'}`);
        return true;
      }
    });
  plan.push({
    at: twoStages('swap'),
    what: 'other driver',
    run: () => {
      const list = event().entries.filter((x: Any) => x.checkIn === 'in' && x.no < 30),
        e = pick('swapCar', list),
        by = pick('swapBy', list.filter((x: Any) => x.driverId !== e.driverId)); // prettier-ignore
      if (onDesk(e.entryId)) return false;
      // (as Rally Setup does it once the rally runs: the car stays with its group)
      const change = (ev: Any) => ({ event: { ...ev, groups: ev.groups.map((g: Any) => (g.id === e.groupId && !g.driverIds.includes(by.driverId) ? { ...g, driverIds: [...g.driverIds, by.driverId] } : g)), entries: ev.entries.map((x: Any) => (x === ev.entries.find((y: Any) => y.entryId === e.entryId) ? { ...x, driverId: by.driverId, driverName: by.driverName } : x)) } }); // prettier-ignore
      ok(seen.session().take(seen.hall().change(change, seen.session().ctx())), 'other driver');
      say(`slot ${event().slot}: car ${e.no} (group ${e.groupId}) goes on with ${by.driverName} (group ${by.groupId})`);
      return true;
    }
  });
  plan.push({
    at: twoStages('ahead'),
    what: 'ahead',
    run: () => {
      const free = [1, 2, 3, 4, 5].filter(n => seen.state(n) === 'Idle' && !seen.hall().order(n).length), // prettier-ignore
        n = pick('aheadStage', free),
        e = n && pick('aheadCar', event().entries.filter((x: Any) => x.checkIn === 'in' && !has(x.entryId, n) && !onDesk(x.entryId) && !had(x.groupId).includes(n))); // prettier-ignore
      if (!e || seen.session().command(n, 'call', { entryId: e.entryId, override: true, reason: 'He has to go home' }, 'Director').error) return false; // prettier-ignore
      say(`slot ${event().slot}: car ${e.no} of group ${e.groupId} called ahead to stage ${n}`);
      return true;
    }
  });
  plan.push({ at: twoStages('skip'), what: 'skip', run: () => { const n = [1, 2, 3, 4, 5].find(x => seen.state(x) === 'CarCalled'); if (!n) return false; const id = `${seen.hall().desk(n).data.entryId}@${n}`; skips.set(id, (skips.get(id) || 0) + 1); return !seen.session().command(n, 'skip').error; } }); // prettier-ignore

  /** what the hall says, as it comes */
  function hear(notices: Any[]) {
    for (const n of notices) {
      if (n.kind === 'called') calls.set(`${n.entryId}@${n.stage}`, (calls.get(`${n.entryId}@${n.stage}`) || 0) + 1);
      if (n.kind === 'notCalled') for (const id of n.entryIds) told.add(`${id}@${n.stage}`);
    }
  }
  /** the program was stopped: a car that was running gets a re-run, so it is called again */
  function stopped(desks: Any[]) {
    for (const d of desks) if (d.state === 'Running') calls.set(`${d.entryId}@${d.stage}`, calls.get(`${d.entryId}@${d.stage}`)! - 1);
  }
  /** one turn of the clock: the changes that are due, and the Director who calls a car that its group left behind */
  function turn(done: number) {
    for (const p of plan.filter(x => x.at <= done)) if (p.run()) plan.splice(plan.indexOf(p), 1);
    const h = seen.hall();
    if (known.hall === h && known.version === seen.session().version()) return;
    known = { hall: h, version: seen.session().version() };
    for (const x of h.leftBehind()) {
      const id = `${x.entryId}@${x.stage}`;
      left.add(id);
      if (!x.later) assert.ok(told.has(id), `seed ${seed}: ${id} was left behind and nobody was told`);
      if (seen.state(x.stage) !== 'Idle' || onDesk(x.entryId)) continue;
      seen.session().command(x.stage, 'call', { entryId: x.entryId, override: true, reason: 'Its group has gone on' }, 'Director'); // prettier-ignore
    }
  }
  /** our own sum at the end: the car and stage pairs that are not as they should be */
  function wrong(again: Map<string, number>): string[] {
    const out: string[] = [];
    for (const e of event().entries)
      for (const n of [1, 2, 3, 4, 5]) {
        const id = `${e.entryId}@${n}`,
          times = calls.get(id) || 0,
          more = (again.get(id) || 0) + (skips.get(id) || 0),
          want = e.checkIn !== 'in' ? null : missed.get(e.entryId)?.includes(n) ? 0 : 1;
        // (a skipped car is called again, and so is one that runs again)
        if (want === null ? times > 1 + more : times < want || times > want + (want && more)) out.push(`car ${e.no} was called ${times} times on stage ${n}, not ${want}`); // prettier-ignore
        if (want === 1 && !has(e.entryId, n)) out.push(`car ${e.no} has no result on stage ${n}`);
      }
    for (const id of left) if (!expected.has(id)) out.push(`${id} was left behind`);
    return out;
  }
  return { turn, hear, stopped, wrong, log, missed, withdrawn, left, plan };
}
module.exports = { make };
