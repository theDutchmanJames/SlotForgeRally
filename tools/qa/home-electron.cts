'use strict';
// Home in the real app, on a temporary profile with the sample night in SQLite (tools/qa/fixtures/load-rally.cts): the three states of Start the rally
// (running at 20:43, not started, no rally) and practice beside the approved preview at 1600, 900 and 376 px, dark and light; the lights and their checks;
// Customize; a rally that was open when the app stopped; the question about a stage without timing; a rally started and driven on; the next round of the
// championship; the demo rally made and deleted.
// Run with: npm run test:home:electron
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('home');
type Any = any; // what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'home-')),
    node = path.join(repo, 'tools', 'node-ts.cts'),
    made = spawnSync(process.execPath, [node, path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'now'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const r = spawnSync(process.execPath, [node, '--electron', __filename, ...process.argv.slice(2)], { cwd: repo, stdio: 'inherit', timeout: 600000, env: { ...process.env, SF_QA_DATA: data } }); // prettier-ignore
  if (r.status !== 0) {
    console.error(`Home failed (${r.status ?? 'too slow'}).`);
    process.exit(1);
  }
  console.log('HOME PASS: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app } = require('electron'),
    Scene = require('./fixtures/hall-scene.cts');
  fs.mkdirSync(out, { recursive: true });
  app.setPath('appData', process.env.SF_QA_DATA!);
  process.env.LOCALAPPDATA = path.join(process.env.SF_QA_DATA!, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('Home check: too slow'), app.exit(2)), 560000);
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error') errors.push(String(e.message));
    });
    win.webContents.on('did-finish-load', async () => {
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      const run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
      async function until(f: () => Promise<Any>, what: string, ms = 30000) {
        const t0 = Date.now();
        while (!(await f())) {
          if (Date.now() - t0 > ms) throw Error('Too slow, or not there: ' + what);
          await wait(150);
        }
      }
      const there = (sel: string) => until(() => run(`return !!document.querySelector(${JSON.stringify(sel)});`), sel);
      const click = async (sel: string) => {
        await there(sel);
        await run(`document.querySelector(${JSON.stringify(sel)}).click();await new Promise(r=>setTimeout(r,400));`);
      };
      const text = (sel = '#view') => run(`return document.querySelector(${JSON.stringify(sel)}).innerText.replace(/\\s+/g,' ');`) as Promise<string>; // prettier-ignore
      const has = async (sel: string, ...list: string[]) => {
        for (const x of list)
          await until(async () => (await text(sel)).toLowerCase().includes(x.toLowerCase()), `${x} in ${sel}`).catch(async e => {
            throw Error(`${e.message}\n${await text(sel)}`);
          });
      };
      const home = async () => {
        await run(`state.tab='home';await render();`);
        await there('#rm-start');
        await wait(300);
      };
      async function shots(name: string, widths = [1600, 900]) {
        if (!process.argv.includes('shots')) return;
        for (const width of widths)
          for (const theme of width < 800 ? ['dark'] : ['dark', 'light']) {
            win.setContentSize(width, 1000);
            await run(`state.settings.theme='${theme}';applyTheme();window.scrollTo(0,0);`);
            await wait(350);
            const h = Math.min(5200, await run(`return document.documentElement.scrollHeight;`));
            win.setContentSize(width, h);
            await wait(450);
            fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
            const wide = await run(`return [...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1&&e.offsetParent&&!e.closest('.rm-scroll,.hm-hero,#tabs svg')).slice(0,5).map(e=>e.className+' '+e.textContent.slice(0,30));`); // prettier-ignore
            assert.ok(
              await run('return document.documentElement.scrollWidth<=innerWidth+1;'),
              `${name} is wider than ${width} px: ${wide}`
            );
            assert.ok((await run(`return [...document.querySelectorAll('.rm .btn.primary,.rm-gobtn')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
          }
        win.setContentSize(1600, 1000);
        await run(`state.settings.theme='dark';applyTheme();`);
      }
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' }); // (the times of the sample are UTC)
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);

        // ---- the app stopped in the middle of the night: resume, or close it ----
        await home();
        await has('#rm-start', 'Winter Stages', 'still open when the app stopped', 'Resume the rally');
        await shots('5-resume', [1600]);

        // ---- 1. a rally is running (20:43, the clock stands still) ----
        const wall = Scene.at2043().wall;
        await run(`${Scene.openScene(Scene.at2043())}`);
        await home();
        await has('#rm-start', "Tonight's rally", 'after stage 3 of 5', '16 drivers', '22 cars', 'Time slot 4 of 5', '20:30', '20:55', '12:04', 'Sanne de Vries', '34.17', 'Group C', 'Open Hall Control', 'Max time 120 s'); // prettier-ignore
        await has('#homegrid', '1:59.79', '+0.71', '41.52', '12:04');
        await shots('1-running', [1600, 900, 376]);
        // the lights: what they say, and the checks under them
        await run(`MainBar.openStatus();await new Promise(r=>setTimeout(r,300));`);
        await has('#mb-status', 'Timing', 'Next', 'Network');
        await shots('6-checks', [1600]);
        await run(`MainBar.openStatus();`);
        // Customize: another card in a cell, kept in the settings
        await click('#hmcustom');
        await shots('7-customize', [1600]);
        await run(
          `const s=document.querySelector('[data-hcell="1"]');s.value='h2h';s.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,600));`
        );
        await has('#homegrid', 'Head to head');
        assert.ok(await run(`return (await api.getSettings()).homeGrid.boards.some(b=>b.opt.card==='h2h');`));
        // every card at once
        await run(`state.settings=await api.setSettings({homeGrid:{cols:4,rows:4,boards:['form','h2h','champ','top','milestones','service','mileage','recent','records','fastest','glance','last','countdown','shortcuts','bests','record'].map((card,i)=>({c:i%4+1,r:Math.floor(i/4)+1,w:1,h:1,opt:{card}}))}});`); // prettier-ignore
        await home();
        await shots('8-all-cards', [1600]);
        await run(`state.settings=await api.setSettings({homeGrid:null});`);
        // the clocks run without the page being built again
        await home();
        const perf = await run(`let added=0;const m=new MutationObserver(l=>l.forEach(x=>added+=x.addedNodes.length));m.observe(document.querySelector('.rm'),{childList:true,subtree:true});const c=()=>document.querySelector('.rm [data-live^=clock]').textContent,a=c(),t=[];let n=0;const t0=performance.now();while(performance.now()-t0<1500){const b=performance.now();qaClock.advance(16);await new Promise(requestAnimationFrame);t.push(performance.now()-b);n++;}m.disconnect();return {a,b:c(),added,n};`); // prettier-ignore
        assert.notEqual(perf.a, perf.b, 'the clock of stage 4 runs on Home');
        console.log('PERF Home, 1.5 s of clocks:', JSON.stringify(perf));
        // ---- Find: a stage with its record, a rally with its results, a page of Hall Control ----
        const find = async (q: string) => {
          await run(`document.querySelector('#mb-find').click();await new Promise(r=>setTimeout(r,900));const i=document.querySelector('.mb-find-box input');i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,300));`); // prettier-ignore
        };
        const enter = () => run(`document.querySelector('.mb-find-box input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));await new Promise(r=>setTimeout(r,900));`); // prettier-ignore
        await find('twin ridge');
        await has('.mb-find-box', 'Two-lane crossover', 'record 51.40', 'Jeroen Bakker', 'Rallies on Twin Ridge');
        await shots('10-find', [1600]);
        await find('group rotation');
        await enter();
        await has('dialog[open]', 'Group rotation');
        await run(`document.querySelector('dialog[open]').close();`);
        await run(`await HallControl.close();`);

        // ---- 1b. not started yet (the app is opened again: the hall of the picture had its own store) ----
        win.webContents.reload();
        await new Promise<void>(r => win.webContents.once('did-finish-load', () => r()));
        await wait(1500);
        await run(`const e=await api.list('events'),old=e.find(x=>x.id==='winter-3'),{id,...r}=old;window.qaWall=${wall}+864e5*20;Date.now=()=>qaWall;
          const ev={...r,name:'Winter Stages – Club Night 4',date:'2027-01-11',startWall:Date.UTC(2027,0,11,19),state:'setup',slot:0,championship:null,entries:r.entries.map(x=>({...x,checkIn:'in'}))};
          window.qaPlanned=await api.add('events',ev);localStorage.setItem('sf-home-rally',qaPlanned.id);await HallControl.dropCheckpoint();`); // prettier-ignore
        await home();
        await has('#rm-start', 'Club Night 4', 'Not started', 'Start the rally', 'Group A starts here');
        await shots('2-planned', [1600, 900]);

        // (a rally of before, from Find: its results)
        await find('club night 2');
        await enter();
        await has('#view', 'Club Night 2');
        await home();
        // (what a car drove in all, and a driver on a stage)
        const won = await run(`const l=(await api.rallyEvents({context:'event'})).find(e=>e.eventId==='winter-3').summary.leader;return {total:RallyUnits.fmtTotal(l.totalUs),name:l.driverName};`); // prettier-ignore
        await find(won.total);
        await wait(500);
        await has('.mb-find-box', `Total · ${won.total}`, won.name);
        await find('s4 ' + won.name.split(' ')[0].toLowerCase());
        await wait(500);
        await has('.mb-find-box', 'Stage 4', won.name);
        await run(`document.querySelector('.mb-find-box input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));`);
        // (a driver who was added on another page is counted in the status menu)
        const counted = `return Number(/In the database: ([0-9]+) drivers?/.exec(document.querySelector('#mb-status').textContent)[1]);`;
        await run(`MainBar.openStatus();await new Promise(r=>setTimeout(r,800));`);
        const people = await run(counted);
        await run(
          `document.getElementById('mb-st').click();window.qaNew=await api.add('drivers',{name:'Extra Driver'});MainBar.openStatus();`
        );
        for (let i = 0; i < 100 && (await run(counted)) === people; i++) await wait(100); // (a full computer reads slowly)
        assert.equal(await run(counted), people + 1, 'the status menu counts again');
        await run(`document.getElementById('mb-st').click();await api.remove('drivers',qaNew.id);`);
        await home();
        // (a car, a run and a time)
        await find('car 12');
        await has('.mb-find-box', 'Cars and runs', 'Car 12 ·', 'Club Night 3');
        await shots('10-find-car', [1600, 900]);
        await run(
          `const i=document.querySelector('.mb-find-box input');i.value='41.86';i.dispatchEvent(new Event('input',{bubbles:true}));`
        );
        await has('.mb-find-box', 'Stage 1 · 41.86');
        await run(
          `const i=document.querySelector('.mb-find-box input');i.value='stage 4 car 12';i.dispatchEvent(new Event('input',{bubbles:true}));`
        );
        await has('.mb-find-box', 'Car 12 · Stage 4 ·');
        await enter();
        await has('#view', 'Snow Pass');
        await home();

        // ---- 3. practice ----
        await click('[data-hmode="practice"]');
        await has('#rm-start', 'Practice run', 'Warm-up laps', 'Start practice run');
        await shots('3-practice', [1600, 900]);
        await click('[data-hstep="warmup"][data-by="1"]');
        await click('[data-hmode="night"]');

        // ---- a stage without timing: the question, then the rally runs and is driven on ----
        await has('#rm-start', 'Start the rally');
        await click('[data-hdo="start"]');
        await there('dialog.appdlg[open]');
        await has('dialog.appdlg[open]', 'have no timing', 'Start anyway', 'Type the time in by hand', 'Look at the timing first');
        await shots('9-not-timed', [1600]);
        await run(
          `document.querySelector('dialog.appdlg[open] [data-value="hand"]').click();await new Promise(r=>setTimeout(r,200));[...document.querySelectorAll('dialog.appdlg[open] button')].find(b=>b.textContent==='Start by hand').click();`
        );
        await until(() => run(`return state.tab==='hall'&&HallControl.active();`), 'Hall Control opens');
        assert.equal(await run(`return HallControl.session().scene(1).source(1).name;`), 'Keyboard', 'the stage has the keyboard');
        await home();
        await has('#rm-start', 'Running', 'Open Hall Control');
        assert.equal(await run(`return MainBar.lights&&document.querySelector('.mb-st>em').textContent;`), 'Running');
        await run(`await HallControl.close();`);

        // ---- 2. no rally at all; the next round of the championship from its card ----
        await run(
          `await api.rallyEventRemove({saveKey:'qa-planned',eventId:qaPlanned.id});await api.rallyEventRemove({saveKey:'qa-winter3',eventId:'winter-3'});await HallControl.dropCheckpoint();localStorage.clear();`
        );
        await home();
        await has('#rm-start', 'No rally yet', 'New rally', 'Copy the last rally', 'Demo rally', 'Next championship round');
        await has('#homegrid', 'Last rally', 'Countdown', 'At a glance');
        await shots('4-none', [1600, 900]);
        await click('[data-ready="club"]');
        const wizard = async (name: string) => {
          await until(() => run(`return state.tab==='setup'&&!!document.querySelector('.ru-wizard');`), 'the wizard of a new rally');
          await has('.ru-wizard', name, 'Step 1 of');
          await run(`document.querySelector('.ru-wizard [data-do="close"]').click();`);
          await until(() => run(`return !document.querySelector('.ru-wizard');`), 'the wizard is closed');
        };
        await wizard('Club night');
        await home();
        await click('[data-ready="copy"]');
        await wizard('Club Night 2 (copy)');
        await home();
        await click('[data-hdo="newrally"]');
        await wizard('New rally');
        // the setup guide that is started again is on Home, although there are rallies
        await run(`state.settings=await api.setSettings({setupGuide:{step:0}});state.tab='home';await render();`);
        await there('#view .wz-card');
        await run(`state.settings=await api.setSettings({setupGuide:'skipped'});`);
        await home();
        const before = (await run(`return (await api.list('events')).length;`)) as number;
        await click('[data-ready="round"]');
        await until(
          () => run(`return !!document.querySelector('dialog.rh-pad[open] [data-round-time]');`),
          'the start and the stages of the round'
        );
        assert.equal(await run(`return document.querySelector('[data-round-time]').value;`), '19:00');
        await run(
          `document.querySelector('[data-round-time]').value='20:15';[...document.querySelectorAll('[data-round-stage]:checked')].pop().click();`
        );
        await shots('4b-round', [1600, 900]);
        await run(`document.querySelector('dialog.rh-pad[open] [data-send]').click();`);
        await until(async () => (await run(`return (await api.list('events')).length;`)) === before + 1, 'the rally of the round');
        assert.ok(await run(`const e=(await api.list('events')).at(-1);return e.entries.length>0&&(await api.list('championships')).some(c=>c.rounds.some(r=>r.event===e.id));`), 'the round names its rally'); // prettier-ignore
        assert.deepEqual(await run(`const e=(await api.list('events')).at(-1),d=new Date(e.startWall);return [d.getHours()+':'+d.getMinutes(),e.stages.length>0&&e.stages.every((s,i)=>s.stage===i+1),state.settings.roundTime];`), ['20:15', true, '20:15']); // prettier-ignore
        await run(
          `const e=(await api.list('events')).at(-1);await api.rallyEventRemove({saveKey:'qa-round',eventId:e.id});localStorage.clear();if(typeof closeForm==='function')closeForm();`
        );

        // the button of the lights opens the page Live Screens, not the second screen of the lap race
        const windows = () => require('electron').BrowserWindow.getAllWindows().length as number,
          open = windows();
        await run(`HomePage.statusGo('live');`);
        await until(() => run(`return state.tab==='live'&&!!document.querySelector('#view [class*="ls-"]');`), 'the page Live Screens');
        await wait(500);
        assert.equal(windows(), open, 'no other window');
        await home();
        // ---- small and odd rallies: one car on one stage next month; last week, never finished; every car withdrawn; no stages ----
        const pageNow = (await run(`return Date.now();`)) as number, // (the clock of the page was set)
          day = (n: number) => new Date(pageNow + n * 864e5).toISOString().slice(0, 10);
        const small = async (name: string, date: string, more: string) => {
          await run(`const [t,t2]=await api.list('tracks'),ds=await api.list('drivers'),cs=await api.list('slotcars'),cl=(await api.list('raceclasses')).map(RallyRecords.classOf);
            const e=(i,checkIn='notYet')=>({entryId:'e'+(i+1),no:i+1,driverId:ds[i].id,driverName:RallyRecords.driverName?RallyRecords.driverName(ds[i]):ds[i].name,carId:cs[i].id,carName:cs[i].model||cs[i].name,classId:cl[0].id,groupId:'A',tags:[],rtr:false,checkIn,scrut:[],parc:[]});
            const o=Object.assign({stages:[{id:t.id}],entries:[e(0)]},(${more})({e,t,t2}));
            const {id:_i,...f}=RallyRecords.eventDraft({id:'x',name:${JSON.stringify(name)},date:'${date}',startWall:Date.parse('${date}T19:00:00Z'),rulebookId:RallyRecords.DEFAULT_ID,classes:cl,groups:[],overrides:{},state:'setup',seed:7,...o},{});
            const r=await api.add('events',{...f,custom:{}});window.qaSmall=r.id;localStorage.setItem('sf-home-rally',r.id);`); // prettier-ignore
          await home();
          await has('#rm-start', name);
        };
        const drop = () => run(`await api.rallyEventRemove({saveKey:'qa-'+qaSmall,eventId:qaSmall});localStorage.clear();`);
        await small('Small night', day(34), `()=>({})`);
        await has('#rm-start', 'not checked in yet', 'Start the rally');
        await has('#homegrid', 'in 34 days', '0 of 1 run');
        assert.ok(!/every run is done|\d{3}:\d\d:\d\d/i.test(await text('.rm')), 'nothing is done yet, and no clock of a month');
        await shots('11-small', [1600, 900]);
        // the photo of a driver, saved while the app runs: on Home at once; a driver without one keeps the helmet
        const photo = (colour: string) =>
          run(`const c=document.createElement('canvas');c.width=c.height=240;const g=c.getContext('2d');g.fillStyle='${colour}';g.fillRect(0,0,240,240);g.fillStyle='#fff';g.beginPath();g.arc(120,95,55,0,7);g.arc(120,250,95,0,7);g.fill();
            const d=(await api.list('drivers'))[0];window.qaDriver=d.id;await api.update('drivers',d.id,{avatar:c.toDataURL('image/png')});`); // prettier-ignore
        assert.equal(await run(`return document.querySelectorAll('.rm-slot .por img').length;`), 0, 'the helmet');
        await photo('#2f7fd6');
        await home();
        const portrait = await run(`const i=document.querySelector('.rm-slot .por img');await i.decode();return i.src;`);
        assert.match(portrait as string, /^blob:/);
        await shots('11-photo', [1600]);
        await drop();
        await small('Forgotten night', day(-5), `({e,t,t2})=>({stages:[{id:t.id},{id:t2.id}],entries:[e(0,'in'),e(1,'in')]})`);
        await has('#homegrid', 'Was planned for');
        await run(`await HallControl.openStored(qaSmall);const s=HallControl.session();await s.saved();`);
        await home();
        await has('#rm-start', 'This rally', 'the plan was for');
        assert.equal(await run(`return [...document.querySelectorAll('.rm-slot .por img')].length;`), 1, 'the first car has the photo');
        assert.ok(await run(`return !!document.querySelector('.rm-slot .next .rm-mini svg');`), 'the next one the helmet');
        // the desks of Hall Control: the same photo; a new one comes by itself, and drawing the desk again reads and unpacks nothing
        await run(`state.tab='hall';await render();const s=HallControl.session();s.command(1,'call',{entryId:'e1'});`);
        const face = `[...document.querySelectorAll('[data-desk="1"] .rh-av img')].map(i=>i.src)[0]||''`,
          soon = (what: string, js: string) => run(`const t=performance.now();for(;;){const x=${js};if(x)return x;if(performance.now()-t>15000)throw Error('Not in time: ${what}');await new Promise(r=>setTimeout(r,100));}`); // prettier-ignore
        const one = await soon('the photo on the desk', face);
        assert.equal(one, portrait, 'one address for the whole window');
        const drawn = await run(`const s=HallControl.session(),make=URL.createObjectURL;let n=0;URL.createObjectURL=b=>(n++,make.call(URL,b));for(let i=0;i<20;i++){s.touch();await new Promise(r=>requestAnimationFrame(r));}URL.createObjectURL=make;return [n,${face}];`); // prettier-ignore
        assert.deepEqual(drawn, [0, one]);
        await photo('#c0392b');
        await soon('the new photo on the desk', `(x=>x&&x!=='${String(one)}'&&x)(${face})`);
        await run(`await new Promise(r=>setTimeout(r,300));`);
        await shots('12-hall-photo', [1600]);
        await home();
        await shots('12-last-week', [1600]);
        await run(`await HallControl.close();`);
        await drop();
        // a result that comes in while Home is shown: its best time is there without opening Home again, also corrected and taken away
        await small('Two crews', day(0), `({e,t,t2})=>({stages:[{id:t.id},{id:t2.id}],entries:[e(0,'in'),e(1,'in')]})`);
        await run(`await HallControl.openStored(qaSmall);await HallControl.session().saved();`);
        await home();
        const crew = await run(
            `const e=HallControl.scene().event;return {stageId:e.stages[0].id,driverId:e.entries[0].driverId,carId:e.entries[0].carId};`
          ),
          best = () =>
            run(
              `const c=${JSON.stringify(crew)};return Math.min(...HomePage.data().bests.filter(b=>b.now&&b.stageId===c.stageId&&b.driverId===c.driverId&&b.carId===c.carId).map(b=>b.us),9e9);`
            ),
          correct = (input: string) =>
            run(
              `const s=HallControl.session(),r=s.hall.runs().find(r=>r.entryId==='e1'&&r.stage===1);const o=s.take(s.hall.correct(r.runId,${input},s.ctx()));if(o.error)throw Error(o.error);`
            ),
          was = await best();
        assert.ok(was > 5e6, 'the time that is typed is faster');
        await run(
          `window.qaPage=document.querySelector('.rm');const s=HallControl.session(),o=s.take(s.hall.typeTimes([{entryId:'e1',stage:1,us:5e6}],'timeCard','stopwatch',s.ctx()));if(o.error)throw Error(o.error);`
        );
        await until(async () => (await best()) === 5e6, 'the new best time on Home');
        await correct(`{kind:'editTime',value:{us:6e6},reason:'stopwatch'}`);
        await until(async () => (await best()) === 6e6, 'the corrected best time on Home');
        await correct(`{kind:'setStatus',value:'EXC',reason:'wrong axle'}`);
        await until(async () => (await best()) === was, 'the best time of before on Home');
        assert.ok(await run(`return qaPage===document.querySelector('.rm');`), 'Home was not opened again');
        await run(`await HallControl.close();`);
        await drop();
        await small('Nobody left', day(3), `({e})=>({entries:[e(0,'wd'),e(1,'wd')]})`);
        await has('#rm-start', 'Nobody left', 'Every car is withdrawn');
        await drop();
        await small('No stages', day(3), `()=>({stages:[]})`);
        await has('#rm-start', 'This rally has no stages yet');
        await shots('13-no-stages', [1600]);
        await drop();

        // ---- the demo rally: made, and deleted with one click ----
        await home();
        await click('[data-ready="demo"]');
        await until(() => run(`return state.tab==='hall'&&HallControl.active();`), 'the demo opens in Hall Control');
        const demo = await run(`return HallControl.session().scene(1).event.id;`);
        await wait(1500);
        await run(`await HallControl.close();`);
        await home();
        await has('.rm', 'The demo rally', 'never count');
        await click('[data-hdo="nodemo"]');
        await has('#rm-start', 'No rally yet');
        assert.ok(!(await run(`return (await api.rallyEvents({})).some(e=>e.eventId===${JSON.stringify(demo)});`)), 'the demo is gone');

        assert.deepEqual(errors, []);
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        app.exit(0);
      } catch (e) {
        console.error(e, errors);
        fs.writeFileSync(path.join(out, 'failed.png'), (await win.webContents.capturePage()).toPNG());
        app.exit(1);
      }
    });
  });
  require('../../main/main.js');
}
export type {};
