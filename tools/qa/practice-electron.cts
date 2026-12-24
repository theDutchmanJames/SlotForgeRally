'use strict';
// Practice and My racing in the real app, on a temporary profile with the sample rallies and six weeks of practice (fixtures/practice-sample.cts):
//   the practice page with its ghost; a run timed with the backup keys and one on the virtual hall (nothing of it is kept); a note, a bad run, another
//   setup; practice waits while a rally is open; personal bests, runs with their charts and the CSV file, the garage with a setup that is changed after
//   its runs, my statistics with a rival; a stage file written, read again, and three files that are refused.
// Every page at 1600 and 900 px, dark and light: nothing wider than the window, one red button, no errors on the console.
// Run with: npm run test:practice:electron   (or with 'many' behind it: 6000 runs of one driver, car and stage)
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('practice');
type Any = any; // the engine's records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const many = process.argv[2] === 'many',
    data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'practice-')),
    made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', many ? 'practice-sample.cts' : 'load-rally.cts'), path.join(data, 'slotforge-rally'), ...(many ? [] : ['final'])], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 600000, env: { ...process.env, SF_QA_DATA: data, SF_QA_MANY: many ? '1' : '' } }); // prettier-ignore
  if (r.status !== 0) {
    console.error(`Practice failed (${r.status ?? 'too slow'}).`);
    process.exit(1);
  }
  console.log('PRACTICE PASS: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app, dialog } = require('electron');
  const data = process.env.SF_QA_DATA!;
  fs.mkdirSync(out, { recursive: true });
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  dialog.showSaveDialog = (async (...a: Any[]) => ({ canceled: false, filePath: path.join(out, path.basename(a[a.length - 1].defaultPath)) })) as Any; // prettier-ignore
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('Practice check: too slow'), app.exit(2)), 560000);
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
      const q = JSON.stringify;
      async function until(f: () => Promise<Any>, what: string, ms = 20000) {
        const t0 = Date.now();
        for (;;) {
          if (await f()) return;
          if (Date.now() - t0 > ms) throw Error('Too slow, or not there: ' + what);
          await wait(150);
        }
      }
      // (the window that is open, or else the page)
      const TOP = `([...document.querySelectorAll('dialog[open]')].pop()||document.querySelector('.rq')||document.querySelector('#view'))`;
      const text = () => run(`return ${TOP}?.innerText.replace(/\\s+/g,' ')||'';`) as Promise<string>;
      const has = async (...list: string[]) => {
        for (const x of list) await until(async () => (await text()).toLowerCase().includes(x.toLowerCase()), x + ' on the page: ' + (await text()).slice(0, 1500)); // prettier-ignore
      };
      const click = async (sel: string) => {
        await until(() => run(`const b=${TOP}?.querySelector(${q(sel)});return !!b&&!b.disabled;`), sel);
        await run(`${TOP}.querySelector(${q(sel)}).click();await new Promise(r=>setTimeout(r,450));`);
      };
      const type = async (sel: string, value: string) => {
        await until(() => run(`return !!${TOP}?.querySelector(${q(sel)});`), sel);
        await run(`const f=${TOP}.querySelector(${q(sel)});f.value=${q(value)};f.dispatchEvent(new Event('input',{bubbles:true}));const g=${TOP}.querySelector(${q(sel)});g.value=${q(value)};g.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,350));`); // prettier-ignore
      };
      const ok = () => run(`document.querySelector('dialog.appdlg[open] .btn.primary').click();await new Promise(r=>setTimeout(r,700));`);
      const closed = () => until(() => run(`return !document.querySelector('dialog[open]');`), 'the window closed');
      // The file window: what a person chooses there arrives in the file field of the page, so the check puts a real file in that field
      const choose = async (name: string, text: string, button: string) => {
        await run(
          `const p=HTMLInputElement.prototype,was=p.click;p.click=function(){if(this.type!=='file')return was.call(this);p.click=was;const t=new DataTransfer();t.items.add(new File([${q(text)}],${q(name)}));this.files=t.files;this.dispatchEvent(new Event('change'));};`
        );
        await click(button);
      };
      async function shots(name: string) {
        for (const width of [1600, 900])
          for (const theme of ['dark', 'light']) {
            win.setContentSize(width, 1000);
            await run(`state.settings.theme='${theme}';applyTheme();`);
            await wait(200);
            const h = (await run(`return !!document.querySelector('dialog[open]');`)) ? 1000 : Math.min(3600, await run(`window.scrollTo(0,0);return document.documentElement.scrollHeight;`)); // prettier-ignore
            win.setContentSize(width, h);
            await wait(300);
            const wide = await run(`return [document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('dialog[open],dialog[open] main,dialog[open] .ru-wb')].map(x=>x.scrollWidth-x.clientWidth)];`); // prettier-ignore
            fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
            assert.ok(
              wide.every((n: number) => n <= 1),
              `${name} is wider than ${width} px: ${wide}`
            );
            assert.ok((await run(`return [...${TOP}.querySelectorAll('.btn.primary')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
          }
        win.setContentSize(1600, 1000);
        await run(`state.settings.theme='dark';applyTheme();`);
      }
      // the longest the page was busy in one go while this ran; the best of a few tries
      const slow: string[] = [];
      async function step(name: string, code: string) {
        let best = Infinity;
        for (let i = 0; i < 6 && best >= 50; i++)
          best = Math.min(best, await run(`const seen=[];const o=new PerformanceObserver(l=>seen.push(...l.getEntries().map(e=>e.duration)));o.observe({entryTypes:['longtask']});${code};await new Promise(r=>setTimeout(r,2500));seen.push(...o.takeRecords().map(e=>e.duration));o.disconnect();return Math.max(0,...seen);`)); // prettier-ignore
        console.log(`${name}: ${best ? Math.round(best) + ' ms in one go' : 'never busy for 50 ms'}`);
        if (best >= 50) slow.push(name);
      }
      // 6000 runs of one driver, car and stage: the first of all is the best one, and the page, its averages and the CSV file know every one of them
      async function manyRuns() {
        await run(`state.settings=await api.setSettings({racingAs:'lotte-visser'});`);
        await step('open the runs', `await MyRacing.open('runs',{stageId:'quarry-climb',carId:'car7'})`);
        await step('show all of them', `document.querySelector('[data-in="r-days"][data-v="0"]').click()`);
        const t0 = Date.now();
        assert.equal(await run(`return (await PracticeBook.runs({driverId:'lotte-visser',carId:'car7',stageId:'quarry-climb',context:'practice'})).length;`), 6000); // prettier-ignore
        console.log(`all 6000 read in ${Date.now() - t0} ms`);
        await has('6000 runs', '24.90 PB', 'Runs 1–50 of 6,000');
        await shots('many-runs');
        await step('the older ones', `document.querySelectorAll('.pr-foot [data-do="run-page"]')[1].click()`);
        while (await run(`return !document.querySelector('.pr-foot [data-do="run-page"]').disabled;`))
          await click('.pr-foot [data-do="run-page"]');
        await run(`document.querySelectorAll('.pr-foot [data-do="run-page"]')[1].click();await new Promise(r=>setTimeout(r,600));`);
        await has('Runs 51–100 of 6,000');
        const top = await run(
          `const r=document.querySelector('.pr-runs').closest('section').getBoundingClientRect();return [r.top,scrollY];`
        );
        assert.ok(top[0] > -5 && top[0] < 200, 'the page of runs starts at its top: ' + top);
        await run(`document.querySelector('.pr-foot [data-id="0"]').click();await new Promise(r=>setTimeout(r,600));`);
        await step('one setup', `document.querySelector('[data-in="r-setup"][data-v="Snow"]').click()`);
        await has('2000 runs', 'Runs 1–50 of 2,000', 'best of these'); // (the personal best is one of another setup)
        await step('all setups', `document.querySelector('[data-in="r-setup"][data-v="*"]').click()`);
        await step('save the CSV file', `document.querySelector('[data-do="csv"]').click()`);
        const file = path.join(out, 'Quarry Climb - Lancia 037.csv');
        await until(async () => fs.existsSync(file), 'the CSV file');
        await wait(300);
        const lines = fs.readFileSync(file, 'utf8').trim().split('\r\n');
        assert.equal(lines.length, 6001);
        assert.match(lines[1], /24[.,]900/);
        // the last 6 weeks: fewer runs, but against the best of all
        await step('6 weeks', `document.querySelector('[data-in="r-days"][data-v="42"]').click()`);
        fs.rmSync(file);
        await run(`document.querySelector('[data-do="csv"]').click();`);
        await until(async () => fs.existsSync(file), 'the second CSV file');
        await wait(300);
        const some = fs.readFileSync(file, 'utf8').trim().split('\r\n');
        assert.ok(some.length < 3500 && some.length > 3000, String(some.length));
        assert.match(some[0], /To PB then/);
        assert.doesNotMatch(some.slice(1).join(), /[;,]-\d/, 'no run is a new best: the best one is older than the period');
        await step('the personal bests', `await MyRacing.open('bests',{stageId:'quarry-climb',carId:'car7'})`);
        await has('24.90', '6000', 'Average of the last 10');
        assert.deepEqual(slow, []);
      }
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        if (process.env.SF_QA_MANY) {
          await manyRuns();
          clearTimeout(timer);
          assert.deepEqual(errors, []);
          console.log('Practice, 6000 runs: all well');
          require('./qa-completion.cts').complete();
          return app.exit(0);
        }
        const Sample = require('./fixtures/practice-sample.cts'),
          { catalogue } = require('./fixtures/load-rally.cts').fixture('final'),
          mine = Sample.sample(catalogue, Date.now());
        await run(
          `const m=${JSON.stringify(mine)};for(const e of m.events){let r=await api.rallyEventSave({saveKey:crypto.randomUUID(),context:'practice',event:e.event,rulebook:null,audit:[]});if(!r.ok)throw Error(r.error);for(const x of e.runs){r=await api.rallyRunSave({saveKey:crypto.randomUUID(),eventId:e.event.id,run:x.run,setupName:x.setupName,conditions:x.conditions});if(!r.ok)throw Error(r.error);if(x.bad)await PracticeBook.bad({eventId:e.event.id,runId:x.run.runId},true);}}for(const[id,l]of Object.entries(m.setups))await api.update('slotcars',id,{setups:l});`
        );
        const records = () => run(`return JSON.stringify((await api.rallyRecords({history:true})).map(r=>[r.eventId,r.runId,r.classId,r.us]).sort());`), // prettier-ignore
          club = await records(),
          count = () => run(`return (await PracticeBook.runs({driverId:'lotte-visser',stageId:'quarry-climb',carId:'car7',context:'practice'})).length;`), // prettier-ignore
          rq = (code: string) => run(`${code};await new Promise(r=>setTimeout(r,900));`),
          key = (k: string) => run(`document.activeElement?.blur?.();document.body.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},code:${JSON.stringify(k === ' ' ? 'Space' : k)},bubbles:true,cancelable:true}));`), // prettier-ignore
          phase = () => run(`return PracticeRun.session()?.phase()||'';`);
        // ---- practice ----
        await rq(`await PracticeRun.start({stageId:'quarry-climb',carId:'car7',ghost:true})`);
        await has('Quarry Climb', 'Ready', 'Run 10 today', '25.88', 'My practice PB', 'Stage record', 'Tarmac soft', "Today's runs", '9 runs', 'stopped', 'deslot after split 2', 'bad run', 'Start the run'); // prettier-ignore
        assert.equal(await run(`return document.querySelector('#tabs [aria-selected=true]').dataset.id;`), 'home');
        await shots('1-practice-ready');
        // the backup keys time it: the sample's board is not there, so the stage is given to the keyboard
        await run(`state.settings=await api.setSettings({stageSources:{...state.settings.stageSources,'quarry-climb':undefined}});`);
        await click('.pr-side [data-in="conditions"]');
        await has('Off: quick lights', 'by hand');
        const before = await count();
        await key(' ');
        await until(async () => (await phase()) === 'countdown', 'the lights');
        await until(async () => (await phase()) === 'running', 'the start');
        await wait(1500);
        await key(' ');
        await has('to the ghost at split 1');
        await shots('2-practice-running');
        await key(' ');
        await wait(600);
        await key(' ');
        await until(async () => (await count()) === before + 1, 'the run is saved');
        await has('New personal best', 'to my PB', 'Note on this run', 'Next run');
        await run(
          `const t=document.querySelector('[data-in=note]');t.value='Braked later into the hairpin';t.dispatchEvent(new Event('change',{bubbles:true}));`
        );
        await wait(1200);
        await shots('3-practice-done');
        // too quick to be true: a bad run, and the old best is the best again
        await click('[data-do="bad"]');
        await has('Not a bad run');
        const last = await run(
          `return (await PracticeBook.runs({driverId:'lotte-visser',stageId:'quarry-climb',carId:'car7',context:'practice'}))[0];`
        );
        assert.deepEqual(
          [last.status, last.counts, last.setupName, last.conditions],
          ['EXC', false, 'Tarmac soft', 'Braked later into the hairpin']
        );
        // a countdown that is called off leaves nothing
        await click('[data-do="change"]');
        await key(' ');
        await until(async () => (await phase()) === 'countdown', 'the lights again');
        await key('Escape');
        await until(async () => (await phase()) === 'ready', 'called off');
        // the virtual hall: a made-up car, nothing kept
        await click('.pr-side [data-in="virtual"]');
        await has('Virtual hall');
        await click('[data-do="go"]');
        await until(
          async () => /nothing is kept/.test(await text()) && /Virtual hall · not kept/i.test(await text()),
          'the virtual run',
          150000
        );
        assert.equal(await count(), before + 1);
        assert.equal(await records(), club, 'practice changed no record of the club');
        await click('[data-do="settings"]');
        await has('Between runs back to back');
        await click('[data-do="close"]');
        // while a rally is open the hall has the devices
        await rq(`state.tab='home';await render()`);
        assert.equal(await run(`return PracticeRun.session();`), null);
        assert.equal(await run(`return HallDevices.virtual.isOn();`), false, 'the virtual hall is off again');
        await run(`window.wasActive=HallControl.active;HallControl.active=()=>true;`);
        await rq(`await PracticeRun.start({stageId:'forest-loop'})`);
        await has('A rally is open in Hall Control', 'Open Hall Control', 'Forest Loop');
        assert.equal(await run(`return document.querySelector('[data-do=go]').disabled;`), true);
        await run(`HallControl.active=window.wasActive;`);
        // ---- my racing ----
        await rq(`await MyRacing.open('bests')`);
        await has(
          'Personal bests',
          'Lancia 037',
          '25.88',
          'How the PB came down',
          'Best sectors together',
          'Practise against it',
          'no runs'
        );
        assert.match(await run(`return document.querySelector('.my-as').innerText;`), /Racing as/);
        await click('[data-do="cell"][data-id="quarry-climb|car7"]');
        await has('Quarry Climb · Lancia 037', 'Tarmac hard');
        await shots('4-bests');
        await click('[data-in="context"][data-v="event"]');
        await has('event PB');
        await shots('4-bests-events');
        await click('[data-in="context"][data-v="practice"]');
        await click('[data-do="runs-pair"]');
        await has(
          'Run Trend',
          'Delta to PB',
          'Run Spread by setup',
          'Run Distribution',
          'Split Heatmap',
          'Every run',
          'Bad runs hidden',
          'Tarmac soft'
        );
        await shots('5-runs');
        await click('[data-do="csv"]');
        await until(async () => fs.existsSync(path.join(out, 'Quarry Climb - Lancia 037.csv')), 'the CSV file');
        assert.match(
          fs.readFileSync(path.join(out, 'Quarry Climb - Lancia 037.csv'), 'utf8'),
          /Split 1.Split 2.Finish.*[\s\S]*fresh braid/
        );
        await click('[data-in="r-bad"]');
        await has('Bad runs shown');
        // ---- the garage ----
        await rq(`await MyRacing.open('garage')`);
        await has('Garage', 'Lancia 037', 'Most PBs', 'Add a car', 'Setups', 'events');
        await shots('6-garage');
        await click('[data-in="g-view"][data-v="list"]');
        await has('Laps since service');
        await click('[data-in="g-view"][data-v="cards"]');
        await click('[data-do="car-setups"][data-id="car7"]');
        await has(
          'Tarmac soft',
          'Tarmac hard',
          'Gravel and snow',
          'Setup notes per run',
          'New setup: Tarmac soft',
          'Scrutineering',
          'on the car'
        );
        await shots('7-car-setups');
        await click('[data-do="setup-edit"]');
        await type('[data-in="gearing"]', '9:28');
        await shots('7-setup-edit');
        await click('[data-do="ok"]');
        await has('Save this as a new setup, or change it for the old runs too?');
        await click('[data-do="ok"]');
        await closed();
        await has('Tarmac soft (new)');
        assert.equal(await run(`return PracticeFacts.currentSetup(await api.getRecord('slotcars','car7')).gearing;`), '9:28');
        for (const tab of ['car', 'service', 'scrut', 'results']) await click(`[data-in="c-tab"][data-v="${tab}"]`);
        await has('Practice PB', 'Quarry Climb');
        await shots('7-car-results');
        // ---- my statistics ----
        await rq(`await MyRacing.open('stats')`);
        await has('Lotte Visser', 'Stage wins', 'Podiums', 'Which stages suit me', 'Compare with a rival', 'Form');
        await shots('8-stats');
        for (const tab of ['events', 'stages', 'cars', 'compare']) await click(`[data-in="s-tab"][data-v="${tab}"]`);
        await click('[data-in="s-span"][data-v="all"]');
        await has('Averages over the rallies together');
        await shots('8-stats-compare');
        // ---- the stage library and its file ----
        await rq(`await MyRacing.open('library')`);
        await has('Stage library', 'Quarry Climb', 'Snow Pass', 'Import a stage', 'New stage', 'Club');
        await shots('9-library');
        await click('[data-do="export"][data-id="quarry-climb"]');
        await click('[data-in="runs"]');
        await has('Quarry Climb.sfstage', "for a friend's ghost");
        await shots('9-export');
        await click('[data-do="save"]');
        await closed();
        const file = fs.readFileSync(path.join(out, 'Quarry Climb.sfstage'), 'utf8'),
          had = await run(`return (await api.list('tracks')).length;`);
        await choose('Quarry Climb.sfstage', file, '[data-do="import"]');
        await has('Import Quarry Climb', 'You already have a stage named Quarry Climb', 'it is the same one', 'Keep both');
        await shots('9-import');
        await click('[data-v="both"]');
        await click('.btn.primary');
        await closed();
        await has('Quarry Climb (2)', 'Records from the stage file');
        assert.equal(await run(`return (await api.list('tracks')).length;`), had + 1);
        assert.equal(await records(), club, 'the records of a file are no records of the club');
        for (const [name, content, says] of [
          ['cut.sfstage', file.slice(0, file.length >> 1), 'damaged'],
          ['holiday.sfstage', '{"photos":[]}', 'not a stage file'],
          ['newer.sfstage', file.replace('"version": 1', '"version": 9'), 'newer version']
        ]) {
          await choose(name, content, '[data-do="import"]');
          await has(says);
          await ok();
        }
        assert.equal(await run(`return (await api.list('tracks')).length;`), had + 1, 'a refused file adds nothing');
        // the imported stage has the ghost of the file
        await rq(`await PracticeRun.start({stageId:(await api.list('tracks')).find(t=>t.name==='Quarry Climb (2)').id,carId:'car7'})`);
        await has('from the stage file', '25.88');
        // ---- from the practice card of Home to a saved run, and back ----
        const at = `document.querySelector('#rm-start')`,
          card = (...words: string[]) => until(async () => { const t = await run(`return ${at}?.innerText||'';`); return words.every(w => t.toLowerCase().includes(w.toLowerCase())); }, 'on the card: ' + words.join(', ')); // prettier-ignore
        const press = (sel: string) => run(`const b=${at}.querySelector(${JSON.stringify(sel)});if(!b||b.disabled)throw Error('not there: '+${JSON.stringify(sel)});b.click();await new Promise(r=>setTimeout(r,250));`); // prettier-ignore
        await run(`localStorage.setItem('sf-home-mode','practice');localStorage.setItem('sf-home-practice',JSON.stringify({stageId:'forest-loop',driverId:'lotte-visser',carId:'car7',warmup:14,runs:1,ghost:true}));`); // prettier-ignore
        await rq(`state.tab='home';await render()`);
        await press('[data-hstage="quarry-climb"]');
        await card('Lancia 037', 'Start practice run');
        assert.deepEqual(await run(`return [${at}.querySelector('[data-hstep=warmup][data-by="1"]').disabled,${at}.querySelector('[data-hstep=warmup]').parentElement.querySelector('output').textContent];`), [true, '10'], 'ten warm-up laps at most, as the rulebook'); // prettier-ignore
        // (the best time and the record on the card are the ones of the practice page)
        const said = await run(`return ${at}.innerText;`);
        for (let i = 0; i < 10; i++) await press('[data-hstep="warmup"][data-by="-1"]');
        await shots('10-home');
        await press('.rm-gobtn');
        await until(() => run(`return state.tab==='practice'&&!!document.querySelector('.pr-side');`), 'the practice page');
        await has('Quarry Climb', 'Ready', 'Lancia 037', 'Ghost', '25.61');
        assert(said.includes('25.61'), 'the same record on Home: ' + said);
        const had2 = await count();
        await key(' ');
        await until(async () => (await phase()) === 'running', 'the start');
        for (let i = 0; i < 3; i++) {
          await wait(1100);
          await key(' ');
        }
        await until(async () => (await count()) === had2 + 1, 'the run from Home is saved');
        const mine2 = await run(`return (await PracticeBook.runs({driverId:'lotte-visser',stageId:'quarry-climb',carId:'car7',context:'practice'}))[0].shownUs;`), // prettier-ignore
          shown = (mine2 / 1e6).toFixed(2);
        await has('New personal best', shown);
        await click('[data-do="home"]');
        await card(shown, 'PB');
        assert.equal(await records(), club, 'still no record of the club');

        // ---- a stage that is made longer: no record on it yet, the old ones stay in the Record Book ----
        await rq(`await api.update('tracks','quarry-climb',{length:12.5});state.tab='home';await render()`);
        await card('no record yet', 'No time yet with this car');
        await rq(`await PracticeRun.start({stageId:'quarry-climb',carId:'car7'})`);
        assert(!(await text()).includes('25.61'), 'the practice page agrees');
        await rq(`localStorage.removeItem('sf-library');state.tab='database';state.sub='records';await render()`); // prettier-ignore
        const book = () => run(`return document.querySelector('#subview').innerText;`);
        await until(async () => (await book()).includes('No time on this length yet'), 'the Record Book starts again');
        await run(
          `document.querySelector('#subview [data-cell="quarry-climb"][data-class=""]').click();await new Promise(r=>setTimeout(r,400));`
        );
        await until(async () => /length of this stage has changed[^]*25\.61[^]*on 9\.8 m/i.test(await book()), 'the records of before');
        await shots('11-record-book');
        assert.equal(await run(`return (await api.rallyRecords({stageId:'quarry-climb'})).length;`), 0);
        assert.deepEqual(errors, [], 'no errors on the console');
        console.log('PRACTICE PASS');
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        app.exit(0);
      } catch (error) {
        console.error(error, errors);
        fs.writeFileSync(path.join(out, 'failed.png'), (await win.webContents.capturePage()).toPNG());
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main/main'));
}
export type {};
