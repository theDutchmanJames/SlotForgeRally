'use strict';
// "Saves a rally": the real app on a temporary profile opens the demo rally from Home, runs one car on each of the five stages with the virtual hall (one
// of them with its backup key and a typed time), accepts, corrects a time with a reason, and is killed while a car is running. A second start offers the
// rally on Home, goes on with it, and every run, the correction and the standings are there, read from SQLite. A third start opens the sample night (22
// cars, 74 runs, stopped at 20:42:56) from its stored hall, corrects a time and undoes it. A fourth runs a night on devices: a fake board on stages 1 to 3
// (lost and back during a run), a DS on 4, the key on 5 and the virtual hall on demand.
// Run with: npm run test:rally-smoke:electron [-- sample | night]
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Scene = require('./fixtures/hall-scene.cts');
const repo = path.resolve(__dirname, '../..');

if (!process.versions.electron) {
  // the parent: the same profile, twice
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-smoke-'));
  const sample = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-smoke-')),
    made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(sample, 'slotforge-rally')], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const night = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-smoke-'));
  for (const phase of process.argv[2] ? [process.argv[2]] : ['first', 'second', 'sample', 'night']) {
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 180000, env: { ...process.env, SF_SMOKE: phase, SF_SMOKE_DATA: phase === 'sample' ? sample : phase === 'night' ? night : data } }); // prettier-ignore
    // (the first start ends by being killed; it left what the second one has to find)
    if (phase === 'first' ? !fs.existsSync(path.join(data, 'killed')) : r.status !== 0) {
      console.error(`The ${phase} start failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log('RALLY SMOKE PASS');
  require('./qa-completion.cts').complete();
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
      const home = (what: string) => run(`const t0=Date.now();let b;while(!(b=document.querySelector('[data-hdo="${what}"],[data-ready="${what}"]'))&&Date.now()-t0<15000)await new Promise(r=>setTimeout(r,100));if(!b)throw Error('No button ${what} on Home');b.click();while(state.tab!=='hall'||!document.querySelector('.rh-sd'))await new Promise(r=>setTimeout(r,50));`); // prettier-ignore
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
          // a fresh install opens Home with the setup guide; without it there is "No rally yet"
          const fresh = await run(`await HallControl.boot();state.tab='home';await render();await new Promise(r=>setTimeout(r,500));return [!!document.querySelector('#view .wz-card'),!!document.querySelector('#rm-start')];`); // prettier-ignore
          assert.deepEqual(fresh, [true, false], 'the setup guide is shown on a fresh install');
          await run(`await HallControl.boot();state.settings=await api.setSettings({setupGuide:'skipped'});await render();`); // (no voice, no setup guide)
          await home('demo');
          const r = await run(`const s=HallControl.session(),st=n=>s.hall.desk(n).data.state,until=async(f,ms=20000)=>{const t0=Date.now();while(!f()){if(Date.now()-t0>ms)throw Error('Too slow: '+[1,2,3,4,5].map(st));await new Promise(r=>setTimeout(r,20))}};
            s.clock.rate(20);
            const go=async n=>{HallControl.setFocus(n);await HallControl.cap(n,'call');await HallControl.cap(n,'start');if(n!==4)await HallControl.cap(n,'start');};
            for(const n of [1,2,3,4])await go(n);
            s.command(5,'call',{entryId:'e21',override:true,reason:'smoke test'});
            s.commands(5,['arm','start']);
            await until(()=>[1,2,3,4,5].every(n=>st(n)==='Finished'));
            for(const n of [1,2,3,4,5])await HallControl.cap(n,'accept');
            // a second car on stage 2, timed with its key: the stage goes from the virtual hall to the keyboard in between
            const list=StageSources.stages();
            state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,list[1],{device:'keyboard'},list)});
            StageSources.provider().changed();
            HallControl.setFocus(2);await HallControl.cap(2,'call');await HallControl.cap(2,'start');await HallControl.cap(2,'start');
            await until(()=>st(2)==='Running');s.clock.rate(1);
            for(let i=0;i<4&&st(2)==='Running';i++){s.clock.advance(6000);document.dispatchEvent(new KeyboardEvent('keydown',{key:'F2',bubbles:true}));}
            const manual=st(2);await HallControl.cap(2,'accept');
            // a correction with its reason
            const id=s.hall.results().find(x=>x.stage===1&&x.status==='ok').runId;
            s.take(s.hall.correct(id,{kind:'editTime',value:{us:42420000},reason:'stopwatch of the marshal'},s.ctx()));
            s.clock.rate(20);
            // and a car that is running when the app stops
            HallControl.setFocus(1);await HallControl.cap(1,'call');await HallControl.cap(1,'start');await HallControl.cap(1,'start');
            await until(()=>st(1)==='Running');s.clock.rate(0);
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
          require('./qa-completion.cts').complete(); // (being killed is what this start is for)
          process.kill(process.pid, 'SIGKILL');
        } else if (process.env.SF_SMOKE === 'night') {
          // a real rally on devices: a fake board on stages 1 to 3, a DS link on stage 4, the key on 5, the virtual hall on demand
          const r = await run(`${Scene.fakeBoards()};
            const at=Date.now(),event={...HallDemo.event(at),simulated:false};
            window.Fake=(${Scene.devices})({Devices,DeviceFacts,DsTiming,Hardware,LapBoxes,RallyStage,StageSources,FakeBoards},event.stages);
            const five=event.stages.map(HallTiming.own);
            state.settings=await api.setSettings({stageSources:StageSources.assign({stageSources:Fake.stageSources},five[4],{device:'keyboard'},five)});
            await HallControl.open({event});state.tab='hall';await render();
            const s=HallControl.session(),st=n=>s.hall.desk(n).data.state,wait=ms=>new Promise(r=>setTimeout(r,ms)),until=async(f,ms=20000)=>{const t0=Date.now();while(!f()){if(Date.now()-t0>ms)throw Error('Too slow: '+[1,2,3,4,5].map(st));await wait(20)}};
            const out={source:[1,2,3,4,5].map(n=>s.scene(1).source(n).name),start:[1,2,3,4,5].map(n=>s.hall.cfgOf(n).run.startType)};
            const cmds=n=>Fake.boards.commands.filter(x=>x.c.stage===n).map(x=>x.c.cmd);
            // stage 2 on the board: its lights, its beams, and the board is lost for a moment
            s.commands(2,['next','arm','start']);
            out.board=[cmds(2).includes('power'),cmds(2).includes('countdown'),cmds(4).length];
            Fake.boards.status('A',2,'green',performance.now());
            const press=(k,more={})=>document.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...more}));
            const t=performance.now();
            Fake.boards.pass('A','A9',performance.now());await wait(1100);Fake.boards.pass('A','A10',performance.now());await wait(1100);
            // its source cannot change now
            out.refused=StageSources.refused(state.settings,StageSources.assign(state.settings,five[1],{device:'virtual'},five),five).map(x=>x.why);
            Fake.boards.set('A',false);await wait(250);
            out.lost=[document.querySelector('[data-desk="2"]').innerText.includes('lost · F2 times it'),RaceCheck.build({stages:StageSources.light(state.settings)}).lights.timing,document.querySelectorAll('.rh-hb-pills .rh-lost').length];
            press('F2');await wait(1100);press('F2');
            out.manual=[st(2),s.hall.runs().find(r=>r.stage===2).attempts.at(-1).timing.manual];
            Fake.boards.set('A',true);await wait(250);
            out.back=[RaceCheck.build({stages:StageSources.light(state.settings)}).lights.timing,document.querySelectorAll('.rh-hb-pills .rh-lost').length];
            await HallControl.cap(2,'accept');
            // stage 4 on the box: a flying start and its own lap times
            const F=(c,ms)=>Fake.ds.feed(DsSim.frame({model:'ds200',seq:c+1,lane:1,counter:c,...(ms?{ms}:{marker:true})}));
            s.commands(4,['next','arm']);await wait(300);F(0);
            out.flying=st(4);
            // stage 5 with its key, the lights on the screen
            s.command(5,'call',{entryId:'e13',override:true,reason:'free stage'});s.commands(5,['arm','start']);
            await until(()=>st(5)==='Running');
            for(let i=0;i<3&&st(5)==='Running';i++){await wait(1100);press('F5');}
            out.key=st(5);
            // stage 1 goes to the virtual hall for a car
            state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,five[0],{device:'virtual'},five)});StageSources.provider().changed();HallDevices.virtual.set(true);
            s.commands(1,['next','arm','start']);
            await until(()=>st(1)==='Running');
            await until(()=>s.hall.runs().find(r=>r.stage===1).attempts.at(-1).raw.length>0,30000);
            out.virtual=[s.scene(1).source(1).name,s.hall.runs().find(r=>r.stage===1).attempts.at(-1).sim];
            state.tab='settings';state.settingsSub='hardware';out.title=StageSources.provider().title();out.live=[1,2,3,4,5].map(n=>StageSources.provider().live(n).text);
            state.tab='hall';await s.saved();out.saveError=s.saveError();
            await HallControl.close();out.after=StageSources.provider()===HallDevices.database;
            return out;`); // prettier-ignore
          console.log('NIGHT', JSON.stringify(r));
          assert.deepEqual(r.source, ['Board A', 'Board A', 'Board A', 'DS-200', 'Keyboard']);
          assert.deepEqual(r.start, ['standing', 'standing', 'standing', 'flying', 'standing']);
          assert.deepEqual(r.board, [true, true, 0]);
          assert.match(r.refused.join(), /^Car \d+ is on stage 2\./);
          assert.deepEqual(r.lost, [true, 'bad', 1]);
          assert.deepEqual(r.manual, ['Finished', true]);
          assert.deepEqual(r.back, ['ok', 0]);
          assert.deepEqual([r.flying, r.key], ['Running', 'Finished']);
          assert.deepEqual(r.virtual, ['Virtual hall', true]);
          assert.equal(r.title, 'Winter Stages – Club Night 3'); // (no group has done its first stage yet: no 'after stage 0')
          assert.deepEqual([r.live[0], r.saveError, r.after], ['Running', '', true]);
          assert.deepEqual(errors, []);
          console.log('NIGHT ON DEVICES: a board, a DS, the key and the virtual hall in one rally');
          require('./qa-completion.cts').complete();
          app.exit(0);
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
          require('./qa-completion.cts').complete();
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
          require('./qa-completion.cts').complete();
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
