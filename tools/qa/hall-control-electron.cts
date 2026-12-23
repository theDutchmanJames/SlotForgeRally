'use strict';
// Hall Control in the real app, on a temporary profile: the scene of 20:43 beside the approved preview (screenshots at 1600 and 900 px, dark and light),
// the windows, the keys, a correction with its reason, five running clocks, a whole slot on the virtual hall, and a hall that goes on after a crash.
// Run with: npm run test:hall:electron [shots]
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Scene = require('./fixtures/hall-scene.cts');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('hall'),
  only = process.argv.includes('shots');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'hall-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Hall Control check: too slow'), app.exit(2)), 240000);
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
    const shot = async (name: string) => fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    const key = (k: string, more = '') => run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true,cancelable:true${more}}));await new Promise(r=>setTimeout(r,120));`); // prettier-ignore
    const stateOf = (stage: number) => run(`return HallControl.session().hall.desk(${stage}).data.state;`);
    try {
      // (the times of the sample event are UTC)
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
      await wait(1200);
      win.setMinimumSize(0, 0);
      await run(Scene.openScene(Scene.at2043()));
      await wait(500);

      // ---- the pictures ----
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();HallControl.setZoom(null);HallControl.setFocus(3);`);
          await wait(500);
          const h = Math.min(3600, await run(`return document.documentElement.scrollHeight;`));
          win.setContentSize(width, h);
          await wait(400);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `Hall Control is wider than ${width} px`);
          await shot(`1-hall-${width}-${theme}`);
          await run('HallControl.setZoom(4);');
          await wait(300);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `The big desk is wider than ${width} px`);
          await shot(`3-focus-${width}-${theme}`);
        }
      win.setContentSize(1600, 1000);
      await run('HallControl.setZoom(null);HallControl.setFocus(3);');
      await wait(400);
      const text = await run(`return document.body.innerText.replace(/\\s+/g,' ');`);
      for (const t of ['1:59.79', '+0.71', '74 / 110 runs', '34.17', '12:04', '49.12', '+0.13'])
        assert.ok(text.includes(t), `${t} is on the screen`);
      assert.equal(await run(`return [...document.querySelectorAll('.rh-sk .primary')].length;`), 1, 'one red action');
      await run(`state.settings.theme='dark';applyTheme();`);
      // every run state (section 2 of the preview), and the run of section 4 as it was before its time was typed
      for (const width of [1600, 900]) {
        win.setContentSize(width, width === 900 ? 3300 : 2300);
        await run(`const make=f=>{const x=structuredClone(qaScene),c=HallRun.clock({wall:x.wall,us:x.snapshot.nowUs,rate:0}),s=HallRun.create({hall:RallyHall.restore(x.snapshot,x.snapshot.nowUs),clock:c,store:HallStore.memory(),timing:{settings:()=>state.settings},records:x.records});f(s,c);return s.scene(0)};
          const st=(n,kind,s)=>s.take(s.hall.status({stage:n,kind,tUs:s.clock.nowUs(),source:'board:B'}));
          const list=[[2,()=>{}],[3,()=>{}],[1,()=>{}],[5,s=>s.command(5,'abort')],[5,()=>{}],[5,s=>st(5,'jump',s)],[4,()=>{}],[4,(s,c)=>{for(const ms of [1930,12110]){c.advance(ms);s.take(s.hall.crossing({stage:4,role:'lap',tUs:c.nowUs(),source:'ds'}))}}],[4,s=>s.command(4,'breakdown')],[4,s=>s.command(4,'dnf',{reason:'Off at the hairpin'})],[4,s=>{s.command(4,'stop');s.command(4,'rerun',{reason:'beam miss'})}],[2,s=>s.command(2,'close',{force:true,reason:'QA'})]];
          let box=document.getElementById('qa-states');if(!box){box=document.createElement('div');box.id='qa-states';box.className='rh rh-hall-page';document.querySelector('#view').prepend(box);}
          box.innerHTML='<div class="rh-hall-body"><div class="rh-desks">'+list.map(([n,f])=>StageDesk.html(n,make(f))).join('')+'</div></div>';window.scrollTo(0,0);`); // prettier-ignore
        await wait(400);
        await shot(`2-states-${width}-dark`);
      }
      await run(`document.getElementById('qa-states').remove();`);
      const audit = await run(`return HallControl.session().hall.audit().find(a=>a.runId==='e14@2'&&a.action==='typeTime').id;`);
      await run(`const s=HallControl.session();s.take(s.hall.undo('${audit}',s.ctx(),'for the picture'));`);
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, width === 900 ? 1500 : 1000);
          await run(`state.settings.theme='${theme}';applyTheme();const box=RunReview.open(HallControl.session(),'e14@2');
            const t=box.querySelector('[data-field=time]');t.value='27.10';t.dispatchEvent(new Event('input',{bubbles:true}));
            box.querySelector('[data-reason="Beam missed the car"]').click();`);
          await wait(500);
          await shot(`4-review-${width}-${theme}`);
          if (theme === 'dark') {
            await run(`document.querySelector('dialog.rh-dlg [data-mode=penalty]').click();`);
            await wait(250);
            await shot(`4-penalty-${width}`);
            await run(`document.querySelector('dialog.rh-dlg [data-mode=void]').click();`);
            await wait(250);
            await shot(`4-void-${width}`);
          }
          await run(`document.querySelector('dialog.rh-dlg').close();HallPads.typeTime(HallControl.session().scene(1),2,null);`);
          await wait(250);
          await shot(`5-type-${width}-${theme}`);
          await run(`document.querySelector('dialog.rh-dlg').close();HallPads.show('Audit trail','Every change tonight · who, when, why',AuditTrail.table(HallControl.session().hall.audit(),HallControl.session().scene(1)));`); // prettier-ignore
          await wait(250);
          await shot(`4-audit-${width}-${theme}`);
          await run(`document.querySelector('dialog.rh-dlg').close();`);
        }
      if (only) {
        assert.deepEqual(errors, []);
        console.log('SHOTS: ' + out);
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        return app.exit(0);
      }

      await run(`state.settings.theme='dark';applyTheme();`);
      // ---- the keys, on a hall that stands still ----
      win.setContentSize(1600, 1000);
      await run(`HallControl.setFocus(3);window.focus();`);
      await key('5', ',ctrlKey:true,code:"Digit5"');
      assert.equal(await run(`return HallControl.scene().focus;`), 5, 'Ctrl+5');
      await key('Escape');
      assert.equal(await stateOf(5), 'Ready', 'Esc aborts the countdown');
      await key('Tab');
      assert.equal(await run(`return HallControl.scene().focus;`), 1, 'Tab goes to the next desk');
      await run('qaClock.advance(1400);');
      // the DS times stage 4: its key does nothing until the box is lost
      await key('F4');
      assert.match(await run(`return HallControl.session().scene(4).message(4).text;`), /DS-200 times this stage/);
      const cars = `document.querySelector('[data-desk="4"]').innerText`;
      const light = `RaceCheck.build({stages:StageSources.light(state.settings)}).sections.flatMap(s=>s.items).find(i=>/Snow Pass/.test(i.title)).title`;
      await run(`Fake.ds.setConnected(false);await new Promise(r=>setTimeout(r,200));`);
      assert.match(await run(`return ${cars};`), /lost · F4 times it/);
      assert.equal(await run(`return document.querySelectorAll('.rh-hb-pills .rh-lost').length;`), 1, 'the bar says it too');
      assert.match(await run(`return ${light};`), /DS-200 is not connected/, 'and so does the Status Light');
      await shot('9-lost-1600-dark');
      await key('F4');
      await run('qaClock.advance(13000);');
      await key('t');
      assert.ok(await run(`return !!document.querySelector('dialog.rh-pad[open]');`), 'T opens the time pad');
      await key('F4');
      assert.equal(await stateOf(4), 'Finished', 'F4 is a crossing of stage 4 whatever has the focus, also from a window');
      await key('F4', ',ctrlKey:true,shiftKey:true');
      assert.equal(await stateOf(4), 'Running', 'taken back');
      await key('F4');
      assert.equal(await stateOf(4), 'Finished');
      await run(`Fake.ds.setConnected(true);await new Promise(r=>setTimeout(r,200));`);
      assert.equal(await run(`return document.querySelectorAll('.rh-hb-pills .rh-lost').length;`), 0, 'it is back');
      await key('c');
      assert.equal(await stateOf(1), 'Practice', 'letters do nothing on the desks while a window is open');
      await run(`document.querySelector('dialog.rh-pad').close();`);
      await key('F1', ',shiftKey:true');
      assert.ok(await run('return HelpDesk.isOpen();'), 'Shift+F1 is Help');
      await run('HelpDesk.close();');
      await key('4', ',ctrlKey:true,code:"Digit4"');
      await key('Enter');
      assert.equal(await stateOf(4), 'Idle', 'Enter accepts');
      // a correction with its reason, through the window
      await run(`RunReview.open(HallControl.session(),'e12@4');`);
      await run(`document.querySelector('dialog.rh-ww [data-save]').click();`);
      assert.match(await run(`return document.querySelector('dialog.rh-ww [data-at=error]').textContent;`), /Type the new time/);
      await run(`const t=document.querySelector('[data-field=time]');t.value='48.21';t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('dialog.rh-ww [data-save]').click();`); // prettier-ignore
      assert.match(await run(`return document.querySelector('dialog.rh-ww [data-at=error]').textContent;`), /Give a reason/);
      await run(`document.querySelector('dialog.rh-ww [data-reason]').click();document.querySelector('dialog.rh-ww [data-save]').click();await new Promise(r=>setTimeout(r,200));`); // prettier-ignore
      assert.equal(await run(`return document.querySelector('dialog.rh-ww')===null&&HallControl.session().hall.results().find(r=>r.runId==='e12@4').shownUs;`), 48210000); // prettier-ignore
      assert.equal(await run(`return Object.values(qaStore.kept.audit).filter(a=>a.action==='editTime').length;`), 1, 'it is in the audit trail that is saved'); // prettier-ignore
      // hall stop asks first
      await key('Escape', ',ctrlKey:true');
      assert.match(await run(`return document.querySelector('dialog.appdlg').textContent;`), /Stop the whole hall/);
      await run(`document.querySelector('dialog.appdlg .btn.danger').click();await new Promise(r=>setTimeout(r,200));`);
      assert.equal(await run(`return HallControl.session().hall.audit().some(a=>a.action==='hallStop');`), true);
      // another page: the red tab with its ring and the strip lead back
      await run(`state.tab='home';await render();await new Promise(r=>setTimeout(r,900));`);
      for (const [width, theme] of [
        [1600, 'dark'],
        [900, 'dark'],
        [1600, 'light']
      ] as const) {
        // prettier-ignore
        win.setContentSize(width, 1000);
        await run(`state.settings.theme='${theme}';applyTheme();`);
        await wait(500);
        await shot(`6-home-strip-${width}-${theme}`);
      }
      assert.ok(await run(`return !document.querySelector('#hall-strip').hidden&&!document.querySelector('#hall-strip [data-hall-back]').disabled;`)); // prettier-ignore
      await run(`document.querySelector('#hall-strip [data-hall-back]').click();await new Promise(r=>setTimeout(r,400));`);
      assert.equal(await run(`return state.tab+document.querySelectorAll('.rh-sd').length;`), 'hall5');
      await run(`await HallControl.close();state.tab='home';await render();`);
      console.log('KEYS PASS');

      await run(`state.settings.theme='dark';applyTheme();`);
      // ---- five running clocks: no long task, no page rebuilt ----
      win.setContentSize(1600, 1000);
      const demo = `const wall=Date.now();window.qaClock=HallRun.clock({wall,us:0});window.qaStore=HallStore.memory();
        const event=HallDemo.event(wall);event.startWall=wall-60000;
        const hall=RallyHall.create({event,nowUs:0,wall});
        await HallControl.open({snapshot:hall.snapshot(),clock:qaClock,store:qaStore,voice:false,timing:{noise:{beamMiss:0}}});
        state.tab='hall';await render();`;
      const fiveRunning = async () => {
        await run(`${demo}
        const s=HallControl.session();
        s.command(5,'call',{entryId:'e13',override:true,reason:'QA'});
        for(const n of [1,2,3,4]) s.command(n,'next');
        for(const n of [1,2,3,4,5]) s.command(n,'arm');
        for(const n of [1,2,3,5]) s.command(n,'start');`);
        await wait(8500);
      };
      await fiveRunning();
      const measure = () =>
        run(`const running=HallControl.session().scene(1).view.desks.filter(d=>d.state==='Running').length;
        const long=[],texts=new Set();let frames=0,built=0,on=true;
        const po=new PerformanceObserver(l=>l.getEntries().forEach(e=>long.push(Math.round(e.duration))));po.observe({entryTypes:['longtask']});
        const mo=new MutationObserver(l=>l.forEach(m=>{if([...m.addedNodes].some(n=>n.nodeType===1))built++}));mo.observe(document.querySelector('.rh-desks'),{childList:true,subtree:true});
        const f=()=>{frames++;texts.add(document.querySelector('[data-desk="1"] [data-live=clock]')?.textContent);if(on)requestAnimationFrame(f)};requestAnimationFrame(f);
        await new Promise(r=>setTimeout(r,3000));on=false;po.disconnect();mo.disconnect();
        const ms=f=>{const t=performance.now();for(let i=0;i<20;i++)f();return +((performance.now()-t)/20).toFixed(1)},h=HallControl.session();
        return {running,long,frames,built,texts:texts.size,scene:ms(()=>h.scene(1)),view:ms(()=>h.hall.view(h.clock.nowUs())),timing:ms(()=>h.timing.list())};`);
      // (a busy computer stops the page now and then; what the screen itself does too slowly is there every second, so in every try)
      let perf = await measure();
      for (let i = 0; i < 5 && (perf.long.length || perf.frames <= 120); i++) {
        console.log('PERF', JSON.stringify(perf), 'again');
        // (from the start again: the car on the shortest stage would be home by now)
        await run(`await HallControl.close();`);
        await fiveRunning();
        perf = await measure();
      }
      console.log('PERF', JSON.stringify(perf));
      assert.equal(perf.running, 5, 'five stages run at once');
      assert.deepEqual(perf.long, [], 'no long task over 50 ms');
      assert.ok(perf.frames > 120 && perf.texts > perf.frames * 0.8, 'the clock moves with every frame');
      assert.ok(perf.built < 60, 'the desks are not built again while the clocks run');
      await shot('7-five-running-1600-dark');

      // ---- a whole slot, played with the keys (a minute in a second) ----
      // (a hall of its own: a car that ran on its group's last stage counts as the group having moved on)
      await run(`await HallControl.close();${demo}qaClock.rate(60);`);
      const slot = await run(`const press=(k,more={})=>document.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...more}));
        const KEY={Space:' ',Esc:'Escape',Enter:'Enter'},done=()=>HallControl.session().scene(1).where.every(w=>!w.group)&&HallControl.session().scene(1).view.desks.every(d=>d.state==='Idle');
        let pressed=0;const states=new Set(),t0=Date.now();
        while(!done()&&Date.now()-t0<90000){
          for(const n of [1,2,3,4,5]){
            const sc=HallControl.session().scene(n),d=sc.view.desks[n-1],act=StageDesk.caps(sc,n).find(c=>c.act);states.add(d.state);
            if(!act)continue;
            press(String(n),{ctrlKey:true,code:'Digit'+n});press(KEY[act.key]||act.key.toLowerCase());pressed++;
            const dlg=document.querySelector('dialog.appdlg');if(dlg)return {error:dlg.textContent};
          }
          await new Promise(r=>setTimeout(r,40));
        }
        const s=HallControl.session(),r=s.hall.results().filter(x=>x.status!==null);
        press('g');await new Promise(r=>setTimeout(r,200));await s.saved();
        return {pressed,states:[...states],runs:r.length,accepted:r.every(x=>x.accepted),slot:s.hall.event().slot,saved:Object.keys(qaStore.kept.runs).length,unsaved:s.unsaved(),sec:Math.round((Date.now()-t0)/1000)};`); // prettier-ignore
      console.log('SLOT', JSON.stringify(slot));
      assert.equal(slot.runs, 22, 'every car of the slot');
      assert.deepEqual([slot.accepted, slot.slot, slot.saved, slot.unsaved], [true, 2, slot.runs, 0]);
      await wait(400);
      await shot('8-slot-2-1600-dark');
      await run(`await HallControl.close();`);

      // ---- 19:12: no stage has been finished by every group yet, so nobody has a place and no total is 0.00 ----
      await run(Scene.openScene(Scene.early()));
      await wait(500);
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();`);
          await wait(400);
          win.setContentSize(width, Math.min(3600, await run(`return document.documentElement.scrollHeight;`)));
          await wait(400);
          await shot(`10-early-${width}-${theme}`);
        }
      const first: string = await run(`return document.querySelector('.rh-hall-page').innerText.replace(/\\s+/g,' ');`);
      assert.match(first, /Standings start when every group has finished its first stage/);
      // (the clock of a car that waits for its lights does say 0.00: this is about the card with the standings)
      const card: string = await run(`return [...document.querySelectorAll('.rh-hall-h')].find(h=>/^Standings/i.test(h.innerText)).parentElement.innerText.replace(/\\s+/g,' ');`); // prettier-ignore
      assert.match(card, /not started yet.*17 \/ 105 runs/i);
      assert.ok(!/(^|\s)0\.00(\s|$)/.test(card), 'no 0.00 in the standings: ' + card);
      await run(`state.settings.theme='dark';applyTheme();await HallControl.close();`);

      // ---- the start beam of the lap loop misses the car: the desk asks, and "It was a lap" counts from the green while the car drives ----
      win.setContentSize(1600, 1000);
      await run(`${demo}qaClock.rate(12);
        const s=HallControl.session(),real=s.hall.crossing;let lost=0;
        s.hall.crossing=c=>c.stage===1&&!lost++?{out:[],notices:[],changed:{stages:[],runs:[]}}:real(c);
        s.command(1,'next');s.command(1,'arm');s.command(1,'start');`); // prettier-ignore
      const lateDesk = () => run(`const s=HallControl.session(),a=s.hall.runs()[0]?.attempts.at(-1);return {text:document.querySelector('[data-desk="1"]').innerText.replace(/\\s+/g,' '),state:s.hall.desk(1).data.state,flags:a?.timing?.flags||[],laps:a?.timing?.laps.length??0,green:a?.greenUs,raw:(a?.raw||[]).map(c=>c.tUs),us:a?.timing?.measuredUs}`); // prettier-ignore
      let late = await lateDesk();
      for (let i = 0; i < 200 && !late.flags.includes('lateStart'); i++) await wait(50).then(async () => (late = await lateDesk()));
      await run('qaClock.rate(0);');
      await wait(300);
      late = await lateDesk();
      assert.match(late.text, /Late start, or the start beam missed the car.*It was a late start.*It was a lap/i);
      assert.deepEqual([late.state, late.laps], ['Running', 0]);
      for (const width of [1600, 900]) {
        win.setContentSize(width, 1000);
        await wait(400);
        const fits = await run(`return [...document.querySelectorAll('[data-desk="1"] [data-was]')].every(b=>{const p=b.closest('.rh-band').getBoundingClientRect(),r=b.getBoundingClientRect();return r.width>0&&r.right<=p.right+1&&r.bottom<=p.bottom+1&&b.scrollWidth<=b.clientWidth+1;});`); // prettier-ignore
        assert.ok(fits, `the two buttons fit in the desk at ${width} px`);
        await shot(`11-late-start-${width}-dark`);
      }
      win.setContentSize(1600, 1000);
      await run(`document.querySelector('[data-desk="1"] [data-was="lap"]').click();`);
      await wait(300);
      late = await lateDesk();
      assert.deepEqual([late.laps, late.flags], [1, ['noDeparture']], 'the lap counts at once');
      await run('qaClock.rate(12);');
      for (let i = 0; i < 200 && late.state !== 'Finished'; i++) await wait(50).then(async () => (late = await lateDesk()));
      assert.deepEqual([late.state, late.us], ['Finished', late.raw[2] - late.green], 'from the green to the third crossing');
      await run(
        `HallControl.session().command(1,'accept');RunReview.open(HallControl.session(),HallControl.session().hall.runs()[0].runId);`
      );
      await wait(400);
      const said: string = await run(`return document.querySelector('dialog.rh-ww').innerText.replace(/\\s+/g,' ');`);
      assert.match(said, /It was a late start.*It was a lap/i);
      await run(`document.querySelector('dialog.rh-ww [data-late="start"]').click();`);
      await wait(400);
      assert.match(
        await run(`return document.querySelector('dialog.rh-ww').innerText;`),
        /has no finish/,
        'as a late start a lap is missing'
      );
      await shot('11-late-start-detail-1600-dark');
      await run(`document.querySelector('dialog.rh-ww [data-close]').click();await HallControl.close();`);
      console.log('LATE START PASS');
      assert.deepEqual(errors, [], 'no errors on the console');
      console.log('HALL CONTROL PASS: ' + out);
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (error) {
      console.error(error, errors);
      app.exit(1);
    }
  });
});
require(path.join(repo, 'main'));
