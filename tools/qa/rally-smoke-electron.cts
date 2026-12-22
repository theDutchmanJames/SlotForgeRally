'use strict';
// "Saves a rally": the real app on a temporary profile opens the demo rally from Home, runs one car on each of the five stages with the virtual hall (one
// of them with its backup key and a typed time), accepts, corrects a time with a reason, and is killed while a car is running. A second start offers the
// rally on Home, goes on with it, and every run, the correction and the standings are there, read from SQLite. A third start opens the sample night (22
// cars, 74 runs, stopped at 20:42:56) from its stored hall, corrects a time and undoes it.
// Run with: npm run test:rally-smoke:electron
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');

if (!process.versions.electron) {
  // the parent: the same profile, twice
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-smoke-'));
  const sample = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-smoke-')),
    made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(sample, 'slotforge-rally')], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  for (const phase of ['first', 'second', 'sample']) {
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 180000, env: { ...process.env, SF_SMOKE: phase, SF_SMOKE_DATA: phase === 'sample' ? sample : data } }); // prettier-ignore
    // (the first start ends by being killed; it left what the second one has to find)
    if (phase === 'first' ? !fs.existsSync(path.join(data, 'killed')) : r.status !== 0) {
      console.error(`The ${phase} start failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log('RALLY SMOKE PASS');
} else {
  const { app } = require('electron');
  const data = process.env.SF_SMOKE_DATA!,
    note = path.join(data, 'expected.json');
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error') errors.push(String(e.message));
    });
    win.webContents.on('did-finish-load', async () => {
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
      const home = (what: string) => run(`const t0=Date.now();let b;while(!(b=document.querySelector('[data-rh="${what}"]'))&&Date.now()-t0<15000)await new Promise(r=>setTimeout(r,100));if(!b)throw Error('No button ${what} on Home');b.click();while(state.tab!=='hall'||!document.querySelector('.rh-sd'))await new Promise(r=>setTimeout(r,50));`); // prettier-ignore
      // what is saved: from SQLite when the app has the rally storage, else from the database of the window
      const saved = () =>
        run(`const s=HallControl.session(),id=s.hall.event().id;await s.saved();
          if(HallStore.canApp(api)){const x=await api.rallyStandingsInput(id,{raw:true}),e=await api.rallyEvent(id);return {from:'sqlite',event:x.event,runs:x.runs,audit:e.audit};}
          const all=p=>HallControl.store().all(p+':'+id);
          return {from:'window',event:(await all('event'))[0].event,runs:await all('run'),audit:await all('audit')};`); // prettier-ignore
      try {
        await wait(1000);
        await run(`localStorage.setItem('sf-hall-voice','off');`);
        if (process.env.SF_SMOKE === 'first') {
          await run(`await HallControl.boot();`); // (no voice)
          await home('demo');
          const r = await run(`const s=HallControl.session(),st=n=>s.hall.desk(n).data.state,until=async(f,ms=20000)=>{const t0=Date.now();while(!f()){if(Date.now()-t0>ms)throw Error('Too slow: '+[1,2,3,4,5].map(st));await new Promise(r=>setTimeout(r,20))}};
            s.clock.rate(20);
            const go=async n=>{HallControl.setFocus(n);await HallControl.cap(n,'call');await HallControl.cap(n,'start');if(n!==4)await HallControl.cap(n,'start');};
            for(const n of [1,2,3,4])await go(n);
            s.command(5,'call',{entryId:'e21',override:true,reason:'smoke test'});
            s.commands(5,['arm','start']);
            await until(()=>[1,2,3,4,5].every(n=>st(n)==='Finished'));
            for(const n of [1,2,3,4,5])await HallControl.cap(n,'accept');
            // a second car on stage 2, timed with its backup key: start, split 1, split 2, finish
            s.sources.list[0].stop();
            HallControl.setFocus(2);await HallControl.cap(2,'call');await HallControl.cap(2,'start');await HallControl.cap(2,'start');
            s.take(s.hall.status({stage:2,kind:'green',tUs:s.clock.nowUs(),source:'sim'}));
            for(let i=0;i<4&&st(2)==='Running';i++){s.clock.advance(6000);document.dispatchEvent(new KeyboardEvent('keydown',{key:'F2',bubbles:true}));}
            const manual=st(2);await HallControl.cap(2,'accept');
            // a correction with its reason
            const id=s.hall.results().find(x=>x.stage===1&&x.status==='ok').runId;
            s.take(s.hall.correct(id,{kind:'editTime',value:{us:42420000},reason:'stopwatch of the marshal'},s.ctx()));
            // and a car that is running when the app stops
            HallControl.setFocus(1);await HallControl.cap(1,'call');await HallControl.cap(1,'start');await HallControl.cap(1,'start');
            s.take(s.hall.status({stage:1,kind:'green',tUs:s.clock.nowUs(),source:'sim'}));
            const running=st(1);await s.saved();await s.checkpoint();
            const table=RallyStandings.standings(s.hall.event(),s.hall.results(),s.hall.cfg()).rows.map(r=>[r.label,r.no,r.soFarUs,r.done]);
            return {manual,running,corrected:id,table,car:s.hall.desk(1).data.entryId};`); // prettier-ignore
          assert.deepEqual([r.manual, r.running], ['Finished', 'Running']);
          const s = await saved();
          assert.equal(s.runs.length, 6, 'the six accepted runs are saved');
          fs.writeFileSync(note, JSON.stringify(r));
          assert.deepEqual(errors, []);
          console.log(`FIRST START: 6 runs, one correction (${s.from}); the app is killed while car ${r.car} runs`);
          fs.writeFileSync(path.join(data, 'killed'), '');
          process.kill(process.pid, 'SIGKILL');
        } else if (process.env.SF_SMOKE === 'sample') {
          await home('resume');
          const r = await run(`const s=HallControl.session(),sc=s.scene(4),find=()=>s.hall.runs().find(r=>r.runId==='e3@1');
            const o=s.take(s.hall.correct('e3@1',{kind:'editTime',value:{us:41900000},reason:'stopwatch'},s.ctx()));await s.saved();
            const u=s.take(s.hall.undo(s.hall.audit().at(-1).id,s.ctx(),'typing error'));await s.saved();
            const id=s.hall.event().id,x=await api.rallyStandingsInput(id,{raw:true}),e=await api.rallyEvent(id),a=find();
            return {errors:[o.error,u.error,s.saveError()].filter(Boolean),unsaved:s.unsaved(),done:sc.view.runsDone,leader:sc.standings.rows[0].no,records:s.scene(4).records,
              same:JSON.stringify(x.runs.find(r=>r.runId==='e3@1').corrections)===JSON.stringify(a.corrections),audit:e.audit.slice(-2).map(l=>l.action+(l.undoneBy?' undone':'')),stage2:s.hall.desk(4).data.state};`); // prettier-ignore
          assert.deepEqual(r.errors, []);
          assert.deepEqual([r.unsaved, r.done, r.leader, r.same, r.stage2], [0, 74, 3, true, 'Void']);
          assert.deepEqual(r.audit, ['editTime undone', 'undo']);
          assert.equal(r.records[4]?.find((x: { classId: string | null }) => x.classId === null)?.us, 47050000, 'the record of stage 4');
          assert.deepEqual(errors, []);
          console.log('SAMPLE NIGHT: 74 runs, records, a correction and its undo are stored (sqlite)');
          app.exit(0);
        } else {
          const want = JSON.parse(fs.readFileSync(note, 'utf8'));
          await home('resume');
          const s = await saved(),
            now = await run(`const s=HallControl.session();return {state:s.hall.desk(1).data.state,say:s.scene(1).message(1)?.text||'',table:RallyStandings.standings(s.hall.event(),s.hall.results(),s.hall.cfg()).rows.map(r=>[r.label,r.no,r.soFarUs,r.done])};`); // prettier-ignore
          assert.deepEqual(now.table, want.table, 'the standings are the ones before the crash');
          assert.equal(now.state, 'Void', 'the car that was running gets a re-run');
          assert.match(now.say, /The app stopped while car \d+ was running/);
          const ok = s.runs.filter((r: { accepted: boolean }) => r.accepted);
          assert.equal(ok.length, 6);
          assert.deepEqual([...new Set(ok.map((r: { stage: number }) => r.stage))].sort(), [1, 2, 3, 4, 5]);
          const fixed = s.runs.find((r: { runId: string }) => r.runId === want.corrected),
            line = s.audit.find((a: { action: string }) => a.action === 'editTime');
          assert.equal(fixed.corrections.find((c: { kind: string }) => c.kind === 'editTime').value.us, 42420000);
          assert.equal(line.reason, 'stopwatch of the marshal');
          assert.ok(s.audit.some((a: { action: string; by: string }) => a.action === 'void' && a.by === 'System'), 'the re-run is in the audit trail'); // prettier-ignore
          assert.deepEqual(errors, []);
          console.log(`SECOND START: the rally goes on, ${ok.length} runs and the correction are there (${s.from})`);
          app.exit(0);
        }
      } catch (error) {
        console.error(error, errors);
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main'));
}
