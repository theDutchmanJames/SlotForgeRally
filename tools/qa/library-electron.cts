'use strict';
// The Database pages of the rally in the real app, on two temporary profiles with the sample club in SQLite (tools/qa/fixtures/load-rally.cts):
//   now    the night at 20:43: every page beside the approved preview database.html (1600 and 900 px, dark and light), a stage and a class edited and read
//          back from SQLite, the roles of each kind of stage, the way to the sensor test
//   final  after the rally: the Record Book, its CSV and PDF read back, the archive, the championship, statistics; practice and simulated runs left out
//   big    40 stages, 300 cars, 150 drivers, 60 rallies, long names and no pictures (fixtures/big-club.cts): every page fits at 1600 and 900 px, and no
//          step of drawing one keeps the page busy for 50 ms (the best of a few tries: another program on the computer is not the page's doing)
//   one    a club with one stage and nothing else: every page says what is not there yet
// Run with: npm run test:library:electron [now|final|big|one]
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = path.resolve(repo, '../outputs/rally-qa/WP7b');
type Any = any; // the records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'),
    only = process.argv.slice(2).filter(x => ['now', 'final', 'big', 'one'].includes(x));
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  for (const phase of only.length ? only : ['now', 'final', 'big', 'one']) {
    const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'library-')),
      made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', ['big', 'one'].includes(phase) ? 'big-club.cts' : 'load-rally.cts'), path.join(data, 'slotforge-rally'), phase], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
    assert.equal(made.status, 0, 'the sample club is loaded: ' + made.stderr);
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 900000, env: { ...process.env, SF_QA_PHASE: phase, SF_QA_DATA: data } }); // prettier-ignore
    if (r.status !== 0) {
      console.error(`The Database pages (${phase}) failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log('LIBRARY PASS: ' + out);
} else {
  const { app, dialog } = require('electron'),
    W = require('../../tests/fixtures/rally/winter-event.ts');
  const phase = process.env.SF_QA_PHASE!,
    data = process.env.SF_QA_DATA!,
    files = path.join(out, 'files');
  fs.mkdirSync(files, { recursive: true });
  app.setPath('appData', data);
  // (the automatic backups go to the Documents folder: never the person's own)
  fs.mkdirSync(path.join(data, 'documents'), { recursive: true });
  app.setPath('documents', path.join(data, 'documents'));
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  // (every save dialog answers with a file in the output folder)
  dialog.showSaveDialog = (async (...a: Any[]) => ({ canceled: false, filePath: path.join(files, path.basename(a[a.length - 1].defaultPath)) })) as Any; // prettier-ignore
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('The Database pages: too slow'), app.exit(2)), 860000);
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
      const text = () => run(`return (document.querySelector('#subview')||document.querySelector('#view')).innerText.replace(/\\s+/g,' ');`) as Promise<string>; // prettier-ignore
      // (a busy computer needs its time: what must come is waited for)
      async function until(f: () => Promise<Any>, what: string, ms = 25000) {
        const t0 = Date.now();
        for (;;) {
          if (await f()) return;
          if (Date.now() - t0 > ms) throw Error(`Too slow, or not there: ${what}\n${(await text().catch(() => '')).slice(0, 1500)}`);
          await wait(150);
        }
      }
      const has = async (...list: string[]) => {
        for (const x of list) await until(async () => (await text()).toLowerCase().includes(x.toLowerCase()), x + ' on the page');
      };
      const there = (sel: string) => until(() => run(`return !!document.querySelector(${JSON.stringify(sel)});`), sel);
      const click = async (sel: string) => {
        await there(sel);
        await run(`document.querySelector(${JSON.stringify(sel)}).click();await new Promise(r=>setTimeout(r,350));`);
      };
      const set = async (sel: string, value: string | boolean) => {
        await there(sel);
        await run(`const f=document.querySelector(${JSON.stringify(sel)});${typeof value === 'boolean' ? `f.checked=${value}` : `f.value=${JSON.stringify(value)}`};f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,200));`); // prettier-ignore
      };
      const sub = async (id: string) => {
        await run(`state.tab='database';state.sub=${JSON.stringify(id)};await render();await new Promise(r=>setTimeout(r,250));`);
      };
      // one page at both widths in both themes: nothing wider than the window, at most one red button
      // (Windows can give the page the width of the window's frame as well: the page itself must be as wide as asked)
      async function size(width: number, height: number) {
        win.setContentSize(width, height);
        await wait(150);
        const more = (await run('return innerWidth;')) - width;
        if (more) win.setContentSize(width - more, height);
        await wait(more ? 150 : 0);
        assert.equal(await run('return innerWidth;'), width);
      }
      async function shots(name: string) {
        // (901 to 1060 pixels: the menu is still beside the page)
        await size(960, 1000);
        assert.ok(await run(`const t=document.querySelector('.lib-rbm');return !t||t.parentElement.scrollWidth<=t.parentElement.clientWidth+1;`), 'the Record Book fits beside the menu'); // prettier-ignore
        for (const width of [1600, 900])
          for (const theme of ['dark', 'light']) {
            await size(width, 1000);
            await run(`state.settings.theme='${theme}';applyTheme();`);
            await wait(250);
            const h = Math.min(4200, await run(`window.scrollTo(0,0);return document.documentElement.scrollHeight;`));
            await size(width, h);
            await wait(350);
            assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is wider than ${width} px`);
            assert.ok((await run(`return [...document.querySelectorAll('#subview .btn.primary')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
            fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
          }
        win.setContentSize(1600, 1000);
        await run(`state.settings.theme='dark';applyTheme();`);
      }
      // the longest the page was busy in one go while this ran; the best of a few tries
      const slow: Record<string, number> = {};
      async function step(name: string, code: string) {
        let best = Infinity;
        for (let i = 0; i < 6 && best >= 50; i++) {
          const ms = await run(
            `const seen=[];const o=new PerformanceObserver(l=>seen.push(...l.getEntries().map(e=>e.duration)));o.observe({entryTypes:['longtask']});${code};await new Promise(r=>setTimeout(r,700));for(let i=0;i<100&&/^\\s*Loading/.test(document.querySelector('#subview')?.textContent||'');i++)await new Promise(r=>setTimeout(r,100));seen.push(...o.takeRecords().map(e=>e.duration));o.disconnect();return Math.max(0,...seen);`
          );
          best = Math.min(best, ms);
        }
        console.log(`${name}: ${best ? Math.round(best) + ' ms in one go' : 'never busy for 50 ms'}`);
        if (best >= 50) slow[name] = Math.round(best);
      }
      // the filters, the sort and the figures of a list with pages go over all of it, and what was chosen stays while a record is open
      async function wholeLists(goTo: (id: string) => string) {
        const wanted = await run(`const k=await api.add('raceclasses',{name:'Rare',color:'#22aa88'}),all=(await api.catalogue('slotcars',{light:true})).items,car=all[200];await api.update('slotcars',car.id,{raceClass:k.id});return {id:car.id,klass:k.id};`); // prettier-ignore
        const shown = () => run(`return [...document.querySelectorAll('.gx-card')].map(c=>c.dataset.view);`) as Promise<string[]>,
          pager = () => run(`return document.querySelector('.catalogue-navigation [role=status]')?.textContent||'';`) as Promise<string>,
          settle = `await new Promise(r=>setTimeout(r,200));for(let i=0;i<100&&!document.querySelector('#subview .gx,#subview .rh');i++)await new Promise(r=>setTimeout(r,100))`; // (the list is read again)
        await run(`${goTo('slotcars')};${settle};document.querySelector('#vgrid')?.click();${settle};`);
        assert.equal(await pager(), 'Page 1 of 7 · 1–48 of 300');
        assert.ok(!(await shown()).includes(wanted.id));
        for (let i = 2; i <= 5; i++) await run(`document.querySelector('[data-catalogue-next]').click();${settle};`);
        assert.equal(await pager(), 'Page 5 of 7 · 193–240 of 300');
        assert.ok((await shown()).includes(wanted.id), 'the wanted car is on page 5');
        // the pager is under the list: another page starts at its top again
        await run(`document.querySelector('.catalogue-navigation').scrollIntoView({block:'end'});`);
        assert.ok((await run('return scrollY;')) > 500);
        await run(`document.querySelector('[data-catalogue-next]').click();${settle};`);
        assert.deepEqual([await pager(), await run('return scrollY;')], ['Page 6 of 7 · 241–288 of 300', 0]);
        await run(
          `document.querySelector('.catalogue-navigation').scrollIntoView({block:'end'});document.querySelector('[data-catalogue-prev]').click();${settle};`
        );
        assert.deepEqual([await pager(), await run('return scrollY;')], ['Page 5 of 7 · 193–240 of 300', 0]);
        await shots('big-slotcars-page-5');
        await step('filter the cars on a class', `document.querySelector('[data-gx-filter="class:${wanted.klass}"]').click()`);
        assert.deepEqual(await shown(), [wanted.id], 'the filter finds the car of page 5');
        await has('300cars', '1Rare');
        await shots('big-slotcars-filter');
        const more = await run(`return document.querySelector('[data-gx-filter]:not([data-gx-filter="all"])').dataset.gxFilter;`);
        await step('filter them on another class', `document.querySelector('[data-gx-filter="${more}"]').click()`);
        assert.match(await pager(), /^Page 1 of [2-6] /);
        await step(
          'sort them by runs',
          `const s=document.querySelector('[data-gx-sort]');s.value='runs';s.dispatchEvent(new Event('change',{bubbles:true}))`
        );
        await step('the next page', `document.querySelector('[data-catalogue-next]').click()`);
        // a car is opened from page 2 and closed again: the same filter, sort and page
        await run(
          `document.querySelector('[data-gx-filter="${more}"]').click();${settle};document.querySelector('[data-catalogue-next]').click();${settle};`
        );
        const was = [await pager(), ...(await shown())];
        assert.match(was[0], /^Page 2 /);
        await run(`document.querySelector('.gx-card h3').click();${settle};`);
        await there('[data-do="close"]');
        await run(`document.querySelector('[data-do="close"]').click();${settle};`);
        assert.deepEqual([await pager(), ...(await shown())], was, 'the list is as it was left');
        assert.equal(await run(`return document.querySelector('[data-gx-sort]').value;`), 'runs');
        // the car with the most runs of all is the first of the whole list, wherever its name puts it
        await run(`document.querySelector('[data-gx-filter="all"]').click();${settle};`);
        const most = await run(`const b=await LibraryBook.load(),all=(await api.catalogue('slotcars',{light:true})).items.map(c=>b.figures('carId',c.id).runs);return [b.figures('carId',document.querySelector('.gx-card').dataset.view).runs,Math.max(...all)];`); // prettier-ignore
        assert.equal(most[0], most[1]);
        await run(
          `const s=document.querySelector('[data-gx-sort]');s.value='name';s.dispatchEvent(new Event('change',{bubbles:true}));${settle};`
        );
        await step('show the cars as a list', `document.querySelector('#vlist').click()`);
        await shots('big-slotcars-rows');
        await step('choose all of a page', `document.querySelector('[data-pick-all]').click()`);
        await has('48 chosen');
        await run(`document.querySelector('[data-bulk="clear"]').click();${settle};document.querySelector('#vgrid').click();${settle};`);
        await run(`${goTo('drivers')};${settle};`);
        assert.equal(await pager(), 'Page 1 of 2 · 1–100 of 150');
        await step('filter the drivers', `document.querySelector('[data-gx-filter="junior"]').click()`);
        await step(
          'sort the drivers',
          `const s=document.querySelector('[data-gx-sort]');s.value='wins';s.dispatchEvent(new Event('change',{bubbles:true}))`
        );
        await run(`document.querySelector('[data-gx-filter="all"]').click();${settle};`);
        await step('the next page of the drivers', `document.querySelector('[data-catalogue-next]').click()`);
        // what is searched for in the statistics stays too
        await run(`await LibraryPages.go('statistics',{kind:'drivers'});const f=document.querySelector('[data-find]');f.value='jansen';f.dispatchEvent(new Event('input',{bubbles:true}));${settle};`); // prettier-ignore
        await wait(600);
        await click('[data-stats]');
        await click('[data-do="stats-back"]');
        await there('[data-find]');
        assert.equal(await run(`return document.querySelector('[data-find]').value;`), 'jansen');
        await run(`await LibraryPages.go('statistics',{kind:'cars'});`);
        // Home: the last runs of a car that was driven long before the newest 100 runs
        const old = await run(`let after,rows=[];do{const p=await api.rallyRuns({limit:200,...(after?{after}:{})});rows.push(...p.runs);after=p.next;}while(after);const key=x=>x.stageId+x.driverId+x.carId,ok=rows.filter(x=>x.measuredUs!==null&&x.status==='ok'),r=ok.filter((x,i)=>ok.findIndex(y=>key(y)===key(x))===i).at(-1);localStorage.setItem('sf-home-mode','practice');localStorage.setItem('sf-home-practice',JSON.stringify({stageId:r.stageId,driverId:r.driverId,carId:r.carId}));state.tab='home';await render();await new Promise(x=>setTimeout(x,1500));return {n:rows.length,at:rows.indexOf(r),time:HallText.time(r.measuredUs)};`); // prettier-ignore
        assert.ok(old.at > 100);
        assert.ok(
          (await run(`return document.querySelector('.rm-pick').textContent.split('Last 5 runs')[1];`)).includes(old.time),
          'the last runs of this car'
        );
        await run(`localStorage.removeItem('sf-home-mode');`);
      }
      async function clubs() {
        const goTo = (id: string) => `state.tab='database';state.sub='${id}';await render()`,
          type = (t: string) => `const f=document.querySelector('[data-find]');f.value='${t}';f.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,400))`; // prettier-ignore
        const n = await run(
          `return [(await api.list('tracks')).length,(await api.list('slotcars')).length,(await api.list('drivers')).length];`
        );
        assert.deepEqual(n, phase === 'big' ? [40, 300, 150] : [1, 0, 0]);
        await sub('tracks');
        await run(`document.querySelector('[data-mode="grid"],#vgrid')?.click();await new Promise(r=>setTimeout(r,900));`);
        for (const id of [
          'tracks',
          'slotcars',
          'drivers',
          'teams',
          'raceclasses',
          'makers',
          'records',
          'rallies',
          'standings',
          'statistics'
        ]) {
          await step('open ' + id, goTo(id));
          await shots(`${phase}-${id}`);
        }
        await step('open the figures of all cars', `await LibraryPages.go('statistics',{kind:'cars'})`);
        await shots(`${phase}-statistics-cars`);
        await step('open the figures of all stages', `await LibraryPages.go('statistics',{kind:'tracks'})`);
        await shots(`${phase}-statistics-stages`);
        await step('sort them', `document.querySelector('[data-sort="name"]').click()`);
        const stage = await run(`return (await api.list('tracks')).at(-1).id;`);
        await step('open one stage', `await LibraryPages.go('statistics',{kind:'tracks',id:'${stage}'})`);
        await shots(`${phase}-statistics-stage`);
        await step('open the Stage editor', `await LibraryPages.leave();${goTo('tracks')};await new Promise(r=>setTimeout(r,500));document.querySelector('[data-edit="${stage}"]').click()`); // prettier-ignore
        await has('In plain words');
        await shots(`${phase}-stage-editor`);
        await run(`await LibraryPages.leave();`);
        if (phase === 'one') return;
        await wholeLists(goTo);
        await step('search the Record Book', `${goTo('records')};${type('harbour')}`);
        await run(type(''));
        await step('open a cell of the Record Book', `document.querySelectorAll('.lib-rbc')[9].click()`);
        await step('search the drivers', `await LibraryPages.go('statistics',{kind:'drivers'});${type('jansen')}`);
        for (const [e, kind] of [
          ['slotcars', 'cars'],
          ['drivers', 'drivers']
        ]) {
          // prettier-ignore
          const id = await run(`return (await api.list('${e}')).at(3).id;`);
          await step('open the card of one of the ' + kind, `await LibraryPages.go('${e}',{id:'${id}'})`);
          await shots(`big-card-${kind}`);
          await step('open the figures of one of the ' + kind, `await LibraryPages.go('statistics',{kind:'${kind}',id:'${id}'})`);
          await shots(`big-statistics-one-${kind}`);
        }
      }
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' }); // (the times of the sample are UTC)
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        const clock = W.at(phase === 'now' ? '20:43' : '21:40');
        await run(`Date.now=()=>${clock};`);

        if (phase === 'now') {
          await sub('tracks');
          await has('Forest Loop', '41.52', 'Quarry Climb', '25.61', 'Lap loop · 3 laps', '13.4 m');
          await run(`document.querySelector('[data-mode="grid"],#vgrid')?.click();await new Promise(r=>setTimeout(r,900));`);
          await there('.gx-card');
          await shots('1-stages');
          // the Stage editor
          await click(`[data-edit="${await run(`return (await api.list('tracks')).find(t=>t.name==='Quarry Climb').id;`)}"]`);
          await has('In plain words', 'point-to-point stage', 'Split 2', 'Records per class', '25.88', '25.70', 'Lap loop');
          await shots('2-stage-editor');
          // (what is on the page follows the type; a change is saved and read back)
          const quarry = await run(`return (await api.list('tracks')).find(t=>t.name==='Quarry Climb').id;`);
          await click('[data-type="crossover"]');
          await has('The two lanes', 'double laps', 'Records count per type, laps, start and length');
          await shots('2-stage-editor-crossover');
          await click('[data-type="pointToPoint"]');
          await set('[data-f="ownMax"]', true);
          await set('[data-f="max"]', '95');
          await set('[data-f="code"]', 'q-x');
          // (leaving with a change that is not saved: asked first, and Keep editing keeps it)
          await run(`[...document.querySelectorAll('#subtabs button')].find(b=>/Drivers/.test(b.textContent)).click();`);
          await until(
            () => run(`return [...document.querySelectorAll('dialog[open] button')].some(b=>/Keep editing/.test(b.textContent));`),
            'the question about unsaved changes'
          );
          await run(
            `[...document.querySelectorAll('dialog[open] button')].find(b=>/Keep editing/.test(b.textContent)).click();await new Promise(r=>setTimeout(r,300));`
          );
          assert.deepEqual(await run(`return [state.sub,document.querySelector('[data-f="max"]').value];`), ['tracks', '95']);
          await click('[data-do="save"]');
          await there('.gx-card');
          const saved = await run(`return (await api.list('tracks')).find(t=>t.id==='${quarry}');`);
          assert.deepEqual([saved.type, saved.code, saved.overrides['run.maxTimeSec'], saved.splits], ['pointToPoint', 'QX', 95, 2]);
          // the way to the sensor test
          await click(`[data-test="${quarry}"]`);
          assert.deepEqual(await run(`return [state.tab,state.settingsSub,state.hwSub];`), ['settings', 'hardware', 'test']);
          // cars
          await sub('slotcars');
          await has('Subaru', 'Classic', '80s & 90s', 'Modern', 'Stage wins', 'Max times');
          await shots('3-cars');
          const car = await run(`return (await api.list('slotcars')).find(c=>/037/.test(c.model)).id;`);
          await click(`.gx-card[data-view="${car}"] h3`);
          await has('Class check', 'First rallied 1982', '41.98', '+0.46', 'record');
          await shots('3-car-card');
          // the way back after the edit dialog is the card
          await click('[data-do="edit"]');
          await there('dialog[open] #cancel, dialog[open] [data-close], dialog[open] button');
          await run(`document.querySelector('dialog[open]').close();await new Promise(r=>setTimeout(r,900));`);
          await has('Class check');
          await click('[data-do="close"]');
          await there('.gx-card');
          // drivers and teams
          await sub('drivers');
          await has('Mila Bos', 'Junior', 'Class wins');
          await shots('4-drivers');
          await run(
            `document.querySelector('.gx-card[data-view="'+(await api.list('drivers')).find(d=>d.name==='Pieter Jansen').id+'"] h3').click();`
          );
          await has('Best per stage', 'Winter Stages', 'Subaru');
          await shots('4-driver-card');
          await sub('teams');
          await shots('4-teams');
          // classes
          await sub('raceclasses');
          await has('before 1980', '58 mm', '1980–1999', '2000 and later');
          await click(`[data-edit="${await run(`return (await api.list('raceclasses')).find(c=>c.name==='Classic').id;`)}"]`);
          await has('eligibility', 'Not allowed', 'Inline or angled');
          await shots('5-classes');
          await click('[data-seg="motorType"][data-v="angled"]');
          await set('[data-f="rearAxleMax"]', '57.5');
          await click('[data-do="save"]');
          await has('57.5 mm');
          const cls = await run(`return (await api.list('raceclasses')).find(c=>c.name==='Classic');`);
          assert.deepEqual([cls.magnets, cls.motorType, cls.rearAxleMax, cls.yearTo], ['no', 'angled', 57.5, 1979]);
          // letters on the badge of one class, a picture on that of another, and a picture of a stage: on every page that shows them
          await click(`[data-edit="${cls.id}"]`);
          await set('[data-f="badge"]', ' <C ');
          await shots('5-class-badge');
          await click('[data-do="save"]');
          await run(`const pic=(w,h,c)=>{const e=document.createElement('canvas');e.width=w;e.height=h;const g=e.getContext('2d');g.fillStyle=c;g.fillRect(0,0,w,h);g.fillStyle='#fff';g.beginPath();g.arc(w/2,h/2,h/3,0,7);g.fill();return e.toDataURL('image/png');};
            await api.update('raceclasses',(await api.list('raceclasses')).find(c=>c.name==='Modern').id,{badgePicture:pic(96,96,'#24407f')});
            await api.update('tracks','quarry-climb',{picture:pic(1600,900,'#6b4a2a')});await RallyArt.load();`);
          assert.equal(await run(`return (await api.list('raceclasses')).find(c=>c.name==='Classic').badge;`), '<C');
          assert.ok(await run(`const i=new Image();i.src=RallyArt.stage('quarry-climb');await i.decode();return i.width===512;`), 'the picture is made small once'); // prettier-ignore
          await sub('raceclasses');
          await there('.lib-ct img');
          await shots('5-classes-badges');
          await sub('slotcars');
          await there('.gx-badge.cls i.ra-m');
          await there('.gx-badge.cls img.ra-m');
          await shots('3-cars-badges');
          await run(`await LibraryPages.go('statistics',{kind:'tracks',id:'quarry-climb'});`);
          await there('.lib-hdart img.lib-stpic');
          await shots('8-statistics-stage-picture');
          // Rally Setup: the stages of a rally, on its page and where they are chosen
          await run(`await RallySetup.open({eventId:(await api.list('events'))[0].id});await new Promise(r=>setTimeout(r,800));`);
          await there('.ru-stpic');
          await shots('setup-stage-pictures');
          await run(`void RallySetup.make();await new Promise(r=>setTimeout(r,900));`);
          await set('dialog[open] input[placeholder^="Such as Winter"]', 'Night of the pictures');
          await click('dialog[open] [data-do="next"]');
          await there('dialog[open] .ru-sa img');
          await there('dialog[open] .ru-sa svg');
          await shots('setup-choose-stages');
          await click('dialog[open] [data-do="back"]');
          await click('dialog[open] [data-do="close"]');
          await run(`state.tab='database';state.sub='tracks';await render();`);
          await sub('makers');
          await has('Subaru');
          await shots('7-makers');
          await sub('records');
          await has('42.61', '41.98', '41.52', "Tonight's best in Classic: 42.95 Jeroen Bakker, +0.34 to the record");
          await shots('6-record-book');
          await click('[data-seg="context"][data-v="practice"]');
          await has('Practice times are kept apart');
          await shots('6-practice');
        } else if (phase === 'big' || phase === 'one') await clubs();
        else {
          await sub('records');
          await has('42.61', '41.98', '41.52');
          await click('.lib-rbc.all');
          await has('Beaten 2 times', 'stood 27 days', '−0.46');
          await shots('6-record-book-overall');
          await click('[data-do="csv"]');
          await has('Saved:');
          await click('[data-do="pdf"]');
          await until(async () => /pdf/i.test(await text()), 'the PDF', 60000);
          await sub('rallies');
          await has('Winter Stages', 'Final');
          await shots('7-rallies');
          await sub('standings');
          await has('70', '67', '51', '43', 'The best 4 of 5');
          await shots('7-standings');
          await sub('statistics');
          await has('Pieter Jansen', 'Stage wins');
          await shots('8-statistics');
          await click('[data-stats="drivers"]');
          await has('Per stage', 'Avg gap');
          await shots('8-statistics-driver');
          await run(
            `await LibraryPages.go('statistics',{kind:'tracks',id:(await api.list('tracks')).find(t=>t.name==='Forest Loop').id});`
          );
          await has('How the times are spread', 'Fastest');
          await shots('8-statistics-stage');
          // the stage is made longer: its times start again, and the ones of before are one press away
          await run(
            `await api.update('tracks','forest-loop',{length:15.2});await LibraryPages.go('statistics',{kind:'tracks',id:'forest-loop'});`
          );
          await has('25 older runs on another length are left out', 'No time on this length yet', '15.2 m (now)');
          await shots('8-statistics-longer');
          await click('[data-seg="length"][data-v="13.4"]');
          await has('The stage is 15.2 m now', '41.52', 'in 3 rallies');
          await shots('8-statistics-length-before');
        }
        assert.deepEqual(slow, {}, 'every step under 50 ms');
        assert.deepEqual(errors, [], 'no error in the console');
        clearTimeout(timer);
        app.exit(0);
      } catch (e: unknown) {
        console.error(e, errors.slice(0, 6));
        fs.writeFileSync(path.join(out, `failed-${phase}.png`), (await win.webContents.capturePage()).toPNG());
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main'));
}
export type {};
