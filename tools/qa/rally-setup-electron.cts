'use strict';
// Rally Setup in the real app, on a temporary profile with the sample rallies in SQLite (tools/qa/fixtures/load-rally.cts):
//   the pages of the tab; a rulebook made, changed and read back; a rally made with the wizard, its entries, check-in and scrutineering (a failed car
//   blocks the start), its groups with a move, a swap and undo; what blocks the start until it can start; the championship, also in Results.
// Every page at 1600 and 900 px, dark and light: nothing wider than the window, one red button, no errors on the console.
// Run with: npm run test:rally-setup:electron
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('rally-setup');
type Any = any; // the engine's records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-setup-')),
    made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'final'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 600000, env: { ...process.env, SF_QA_DATA: data } }); // prettier-ignore
  if (r.status !== 0) {
    console.error(`Rally Setup failed (${r.status ?? 'too slow'}).`);
    process.exit(1);
  }
  console.log('RALLY SETUP PASS: ' + out);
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
  const timer = setTimeout(() => (console.error('Rally Setup check: too slow'), app.exit(2)), 560000);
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
      const TOP = `([...document.querySelectorAll('dialog[open]')].pop()||document.querySelector('.rq'))`;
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
      const pdf = (name: string) => {
        const f = fs.readFileSync(path.join(out, name));
        assert.ok(f.subarray(0, 5).toString() === '%PDF-' && f.length > 5000, `${name} is a PDF: ${f.length} bytes`);
        return f.length;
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
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        // (one car as it was before the class rules asked for a motor and a magnet)
        const bareId = await run(
          `const c=(await api.list('slotcars')).find(x=>x.raceClass==='modern');await api.update('slotcars',c.id,{motorInline:'',noMagnet:''});return c.id;`
        );
        // (and one that has a magnet)
        const magnetId = await run(`const c=(await api.list('slotcars')).filter(x=>x.raceClass==='modern')[1];await api.update('slotcars',c.id,{noMagnet:'no'});return c.id;`); // prettier-ignore
        // ---- the tab ----
        await run(`document.querySelector('#tabs [data-id=setup]').click();await new Promise(r=>setTimeout(r,900));`);
        assert.match(await run(`return document.querySelector('#tabs [data-id=setup]').textContent;`), /Rally Setup/);
        await has('Events', 'New rally', 'Winter Stages – Club Night 3', 'Winter Series 2026–27 · round 3', '22 cars', 'Final');
        await shots('1-events');
        // ---- rulebooks ----
        await click('[data-do="sub"][data-id="rulebooks"]');
        await has('Default rulebook', 'Standing start', 'Max 120 s', '2 practice laps', 'Ties: stage 1', 'Game systems off');
        await shots('2-rulebooks');
        const books = await run(`return (await api.list('rulebooks')).length;`);
        await click('[data-do="book-new"]');
        await has('My rulebook', 'Simple settings first', 'Only if you need it', 'Differences (0)');
        await click('[data-in="run.maxTimeSec"][data-by="5"]');
        await has('Default: 120 s', 'Differences (1)', 'Only if you need it ·');
        await shots('3-editor-simple');
        await click('[data-level="advanced"]');
        assert.ok(
          await run(
            `const r=document.querySelector('dialog .rq-rail');return [...r.children].every((x,i,a)=>!i||x.getBoundingClientRect().top>a[i-1].getBoundingClientRect().top);`
          ),
          'the groups are one column'
        );
        await click('[data-do="group"][data-id="results"]');
        await has('Who wins, and what breaks a tie');
        await shots('3-editor-advanced');
        await click('[data-do="words"]');
        await has('How tonight works', '125');
        await shots('3-editor-words');
        await click('[data-do="diff"]');
        await has('Max time per stage', '120 s', '125 s');
        await shots('3-editor-differences');
        // compared with another rulebook of the club
        assert.ok(
          (await run(`return ${TOP}.querySelectorAll('[data-in="against"] option').length;`)) > 1,
          'other rulebooks to compare with'
        );
        await run(
          `const f=${TOP}.querySelector('[data-in="against"]');f.value=f.options[1].value;f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,300));`
        );
        assert.equal(await run(`return ${TOP}.querySelectorAll('main [data-do^="reset"]').length;`), 0);
        await shots('3-editor-compared');
        // the sections a club never uses
        await click('[data-do="sections"]');
        await has('Which sections does your club use?');
        await click('[data-in="section|powerStage"]');
        await click('[data-in="section|awards"]');
        await has('2 hidden', 'Hidden, but switched on');
        await shots('3-editor-sections');
        assert.deepEqual(await run(`return (await api.getSettings()).hiddenRules;`), ['awards', 'powerStage']);
        await click('[data-in="section|powerStage"]');
        await click('[data-in="section|awards"]');
        // the screen and the voice of a rally
        await click('[data-do="group"][data-id="show"]');
        await has('Screen beside a stage', 'Audio Set', 'As on this computer');
        await shots('3-editor-screens');
        await click('[data-do="group"][data-id="game"]');
        await has('With everything off, a run is just its measured time', 'Service park & loops', 'Track power is never touched');
        await click('[data-do="save"]');
        await closed();
        assert.equal(await run(`return (await api.list('rulebooks')).length;`), books + 1);
        assert.equal(
          await run(`return RallyRecords.differences((await api.list('rulebooks')).find(r=>r.name==='My rulebook')).length;`),
          1
        );
        await run(`SettingsSheet.setLevel('simple');`);
        // the rules in words, on paper and in the handbook
        await run(
          `state.settings.rules='<p>Be kind.</p>';await api.setSettings({rules:state.settings.rules});document.querySelector('#tabs [data-id=rules]').click();await new Promise(r=>setTimeout(r,700));document.getElementById('rules-words').click();`
        );
        await has('A rulebook in words', 'Which rules');
        await run(
          `const f=${TOP}.querySelector('[data-in="sheet"]');f.value=[...f.options].find(o=>o.text==='My rulebook').value;f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,300));`
        );
        await has('125');
        await shots('3-handbook-choose');
        await click('[data-do="print"]');
        await closed();
        await until(async () => fs.existsSync(path.join(out, 'My rulebook rules.pdf')), 'the rule sheet');
        pdf('My rulebook rules.pdf');
        await run(`document.getElementById('rules-words').click();`);
        await click('[data-do="insert"]');
        await closed();
        await wait(900);
        assert.match(await run(`return (await api.getSettings()).rules;`), /^<p>Be kind\.<\/p><h2>.*<h3>The runs<\/h3>/);
        await run(`document.querySelector('#tabs [data-id=setup]').click();await new Promise(r=>setTimeout(r,900));`);
        await click('[data-do="sub"][data-id="rulebooks"]');
        // a rulebook goes to a file and comes back from it, and a file that is something else is refused
        await run(
          `document.querySelector('[data-do="export"][data-id="'+(await api.list('rulebooks')).find(r=>r.name==='My rulebook').id+'"]').click();await new Promise(r=>setTimeout(r,700));`
        );
        await has('My rulebook.json');
        await ok();
        await choose('My rulebook.json', fs.readFileSync(path.join(out, 'My rulebook.json'), 'utf8'), '[data-do="book-import"]');
        await has('My rulebook', '125 s');
        await click('.btn.primary');
        await closed();
        assert.equal(
          await run(`return (await api.list('rulebooks')).filter(r=>r.name.startsWith('My rulebook')&&r['run.maxTimeSec']===125).length;`),
          2
        );
        await choose('holiday.json', '{"photos":[]}', '[data-do="book-import"]');
        await has('not a rulebook');
        await ok();
        await click('[data-do="sub"][data-id="classes"]');
        await has('Classic', 'Modern');
        await shots('4-classes');
        // ---- a new rally ----
        await click('[data-do="sub"][data-id="rallies"]');
        await click('[data-do="new-event"]');
        await click('[data-do="next"]');
        await has('Give the rally a name');
        await type('[data-in="name"]', 'Spring Stages');
        await type('[data-in="date"]', '2027-03-20');
        await shots('5-wizard-1');
        await click('[data-do="next"]');
        for (let i = 1; i <= 5; i++) await click(`.ru-plist button:nth-child(${i})`);
        await has('5 stages', 'minutes on the stages');
        await click('[data-do="stage-up"][data-id="4"]');
        await shots('5-wizard-2');
        await click('[data-do="next"]');
        await click('[data-do="add"]');
        await click('[data-in="driverId"]');
        await click('[data-in="carId"]');
        await shots('5-entry');
        await click('[data-do="ok"]');
        await has('1 driver · 1 car');
        // who drives which car, from the setup guide: offered, with a tick for each, and nothing is entered before somebody says so
        await run(
          `state.settings=await api.setSettings({driverCars:{'lotte-visser':{'80s90s':'car7','classic':'car6'},'pieter-jansen':{modern:'car3',classic:'car7'}}});`
        );
        await click('[data-do="next"]');
        await click('[data-do="back"]');
        await has('1 driver · 1 car', 'Suggested entries (4)');
        await click('[data-do="suggest"]');
        await has('Lancia 037', 'does not fit Classic', 'Add 3 entries');
        await shots('5-suggested');
        await click('.ru-sug input');
        await has('Add 2 entries');
        await click('[data-do="close"]');
        await has('1 driver · 1 car');
        await click('[data-do="add"]');
        await click('[data-in="driverId"][data-v="lotte-visser"]');
        await has('From the setup guide', 'Lancia 037 · 80s & 90s', 'Alpine A110 · Classic');
        await shots('5-entry-suggested');
        assert.equal(
          await run(`return document.querySelectorAll('[data-in=carId][aria-selected=true]').length;`),
          0,
          'a suggestion chooses nothing'
        );
        await click('[data-do="hint"]');
        assert.equal(await run(`return document.querySelector('[data-in=carId][aria-selected=true]').dataset.v;`), 'car6');
        await click('[data-do="close"]');
        await has('1 driver · 1 car');
        await shots('5-wizard-3');
        await click('[data-do="next"]');
        await has('Drivers per group', 'Group A', '5 slots');
        await shots('5-wizard-4');
        await click('[data-do="next"]');
        await has('Is this right?', '5 stages, 3 classes, 1 car', 'Standing start', '120 s max');
        await shots('5-wizard-5');
        await click('[data-do="create"]');
        await closed();
        await has('Spring Stages', 'What still blocks the start', 'Nobody is checked in');
        assert.equal(await run(`return document.querySelector('[data-do=start]').disabled;`), true);
        const id = await run(`return (await api.list('events')).find(e=>e.name==='Spring Stages').id;`),
          stored = () => run(`return (await api.rallyEvent(${q(id)})).event;`);
        // ---- entries: those of another rally, and one that is over the limit ----
        await click('[data-do="page"][data-id="entries"]');
        await choose(
          'entries.csv',
          'Driver;Car;Class;No\r\nKees Dekker;Ford Focus RS Rally;;11\r\nNobody;Ford Focus RS Rally;;',
          '[data-do="import-entries"]'
        );
        // (who is not in the Database is left out, unless somebody says what to do)
        await has('Entries from a file', 'Not in the Database', 'Leave it out', 'Add 1 entry');
        await shots('6-import');
        await click('[data-do="ok"]');
        await has('Line 3: there is no driver "Nobody"');
        await ok();
        assert.deepEqual((await stored()).entries.map((x: Any) => [x.driverName, x.no]), [['Bram Mulder', 1], ['Kees Dekker', 11]]); // prettier-ignore
        // other names for the columns, a driver who is new, and one line twice
        const before = await run(`return (await api.list('drivers')).length;`);
        await choose(
          'other.csv',
          'Rijder,Auto,Start\r\nNora Vlek,Ford Focus RS Rally,31\r\nNora Vlek,Ford Focus RS Rally,31\r\nKees Dekker,Ford Focus RS Rally,11',
          '[data-do="import-entries"]'
        );
        await has('Choose the columns of the driver and the car');
        await click('[data-in="head"][data-v="yes"]');
        for (const [k, n] of [
          ['driver', '0'],
          ['car', '1'],
          ['no', '2']
        ])
          await type(`[data-in="at|${k}"]`, n);
        await has('1 double (same driver and car) skipped.');
        await type('[data-in="link|drivers|nora vlek"]', 'new');
        await has('Add 1 entry and make 1 driver', '2 doubles');
        await shots('6-import-new');
        await click('[data-do="ok"]');
        await has('1 entry added');
        await ok();
        assert.equal(await run(`return (await api.list('drivers')).length;`), before + 1);
        assert.deepEqual((await stored()).entries.map((x: Any) => [x.driverName, x.no]).slice(2), [['Nora Vlek', 31]]);
        await click('[data-do="copy-entries"]');
        await type('[data-in="id"]', 'winter-3');
        await click('[data-do="ok"]');
        await has('entries added');
        await ok();
        let e = await stored();
        const n = e.entries.length;
        assert.ok(n >= 22, `the entries of the other rally: ${n}`);
        await shots('6-entries');
        // ---- check-in and scrutineering ----
        await click('[data-do="page"][data-id="checkin"]');
        await click('[data-do="scrut-on"]');
        await has('A failed car is', 'Print check sheets', 'Not checked in');
        // the entry fee: only there with its rule
        assert.equal(await run(`return document.querySelectorAll('[data-do=paid]').length;`), 0);
        await click('[data-do="check-in"]');
        await click('[data-do="all-in"]');
        await until(async () => (await stored()).entries.every((x: Any) => x.checkIn === 'in'), 'everybody is checked in');
        e = await stored();
        const car = e.entries.find((x: Any) => x.carName === 'Lancia Stratos').entryId;
        // (a car whose motor and magnet are not filled in: asked for in amber, at the list and in its window, and it can pass)
        const bare = e.entries.find((x: Any) => x.carId === bareId).entryId;
        await has('Magnet and motor position not filled in: look at it');
        await click(`[data-do="car"][data-id="${bare}"]`);
        await has('Modern: inline or angled motor', 'Not filled in on the car: look at it.');
        // (in amber: not the colour of the other hints, in the window and in the list)
        const colour = (sel: string) => run(`return getComputedStyle(document.querySelector('${sel}')).color;`);
        assert.notEqual(await colour('dialog[open] [data-ask]'), await colour('dialog[open] .ss-desc:not([data-ask])'));
        assert.equal(await colour('small.ru-under.ru-amb'), await colour('dialog[open] [data-ask]'));
        await shots('7-check-not-filled-in');
        await click('dialog[open] [data-do="close"]');
        await closed();
        await click(`[data-do="car"][data-id="${e.entries.find((x: Any) => x.carId === magnetId).entryId}"]`);
        await has('Motor position', 'The Database says: has a magnet.');
        await shots('7-check-has-a-magnet');
        await click('dialog[open] [data-do="close"]');
        await closed();
        await click(`[data-do="car"][data-id="${car}"]`);
        await has('Scrutineering', 'Classic', '58 mm');
        await type('[data-in="value|rearAxle"]', '58.4').catch(async () => type('[data-in^="value|"]', '58.4'));
        await click('[data-do="all-pass"]');
        await has('Fail');
        await shots('7-check-a-car');
        await click('[data-do="ok"]');
        await closed();
        await has('Failed', '58.4');
        await shots('7-check-in');
        // ---- what blocks the start ----
        await click('[data-do="page"][data-id="dashboard"]');
        await has('failed scrutineering', '58.4', 'to fix first');
        assert.equal(await run(`return document.querySelector('[data-do=start]').disabled;`), true, 'a failed car blocks the start');
        await shots('8-dashboard-blocked');
        await click(`[data-do="car"][data-id="${car}"]`);
        await type('[data-in^="value|"]', '57.6');
        await type('[data-in="note"]', 'axle spacers taken out');
        await click('[data-do="ok"]');
        await closed();
        e = await stored();
        assert.deepEqual(e.entries.find((x: Any) => x.entryId === car).scrut.map((x: Any) => x.result), ['failed', 'passed']); // prettier-ignore
        // ---- groups ----
        await click('[data-do="page"][data-id="groups"]');
        await click('[data-do="pairs"]');
        await type('[data-in="a"]', 'pieter-jansen');
        await type('[data-in="b"]', 'mila-bos');
        await click('[data-do="ok"]');
        await closed();
        assert.deepEqual((await stored()).keepTogether, [['pieter-jansen', 'mila-bos']], 'stored with the rally');
        await click('[data-do="make"]');
        await until(async () => (await stored()).groups.length === 4, 'four groups are stored');
        await has('Group D', 'Cars per group', 'who goes first');
        await shots('9-groups');
        e = await stored();
        assert.ok(
          e.groups.some((g: Any) => g.driverIds.includes('pieter-jansen') && g.driverIds.includes('mila-bos')),
          'they are in one group'
        );
        const free = e.groups[0].driverIds.find((d: string) => { const c = e.entries.filter((x: Any) => x.driverId === d).map((x: Any) => x.carId); return !e.entries.some((x: Any) => x.driverId !== d && c.includes(x.carId)); }); // prettier-ignore
        // (by drag and drop, as a mouse does it)
        const drag = (a: string, b: string) => run(`const a=document.querySelector(${q(a)}),b=document.querySelector(${q(b)}),t=new DataTransfer(),go=(el,k)=>el.dispatchEvent(new DragEvent(k,{bubbles:true,cancelable:true,dataTransfer:t}));go(a,'dragstart');go(b,'dragover');const over=b.classList.contains('ru-over');go(b,'drop');go(a,'dragend');await new Promise(r=>setTimeout(r,800));return over;`); // prettier-ignore
        assert.equal(await drag(`[data-driver="${free}"]`, '[data-group="C"]'), true, 'the group says that it can be dropped there');
        assert.ok((await stored()).groups[2].driverIds.includes(free));
        await has('Undo:');
        await click('[data-do="undo"]');
        assert.deepEqual((await stored()).groups, e.groups, 'undo');
        const was = e.rotation.cells[0];
        await drag('[data-cell="1|A"]', `[data-stagecell="1|${was.B}"]`);
        const now = (await stored()).rotation.cells[0];
        assert.deepEqual([now.A, now.B], [was.B, was.A], 'two groups changed places');
        await has('stage');
        await click('[data-do="undo"]');
        await click('[data-do="turn"]:not([disabled])');
        assert.equal(Object.keys((await stored()).runOrders).length, 1);
        await click('[data-in="view.rotation"][data-v="group"]');
        await shots('9-rotation-by-group');
        // a break: everything after it moves
        const over = () => run(`const e=EventDesk.session().hall.event();return RallyRotation.slotTimes(e,e.rotation.slots,EventDesk.session().hall.cfg()).startWall;`); // prettier-ignore
        const until0 = await over();
        await click('[data-do="breaks"]');
        await click('dialog[open] [data-do="more"]');
        await type('[data-in="name|0"]', 'Dinner');
        await type('[data-in="min|0"]', '40');
        await shots('9-breaks');
        await click('[data-do="ok"]');
        await closed();
        await has('Dinner · 40 min after slot');
        assert.equal((await over()) - until0, 40 * 60000);
        await click('[data-in="view.rotation"][data-v="slot"]');
        await shots('9-rotation-with-a-break');
        await click('[data-do="print-groups"]');
        await click('[data-do="ok"]');
        await until(async () => /saved: |could not/.test(await text()), 'the PDF of the groups', 150000); // (a busy computer needs its time for a PDF)
        await has('saved:');
        await ok();
        for (const [what, name] of [
          ['sheets', 'marshal sheets'],
          ['blank', 'time cards']
        ]) {
          await click('[data-do="print-groups"]');
          await click(`[data-in="what"][data-v="${what}"]`);
          await click('[data-do="ok"]');
          await until(async () => (await text()).includes('saved:'), 'the PDF');
          await ok();
          console.log(`PDF ${name} ${pdf(`Spring Stages ${name}.pdf`)}`);
        }
        // ---- laps and direction of a stage, in this rally only ----
        await click('[data-do="page"][data-id="dashboard"]');
        await click('[data-do="stages"]');
        await click('[data-do="stage-use"][data-id="4"]');
        await click('[data-in="way"][data-v="back"]');
        await shots('8-laps-and-direction');
        await click('dialog.ru-small [data-do="ok"]');
        await has('(reverse)');
        await shots('8-stages');
        await click('dialog.ru-mid [data-do="ok"]');
        await closed();
        e = await stored();
        assert.deepEqual([e.stages[4].use, e.stages[4].name.endsWith(' (reverse)'), e.groups.length], [{ reversed: true }, true, 4]);
        // ---- another rulebook, until the start ----
        const mine = await run(`return (await api.list('rulebooks')).find(r=>r.name==='My rulebook').id;`),
          prior = await stored();
        await click('[data-do="basics"]');
        await type('[data-in="rulebookId"]', mine);
        await shots('8-another-rulebook');
        await click('[data-do="ok"]');
        await closed();
        await has('Rulebook My rulebook');
        e = await stored();
        assert.equal(e.rulebookId, mine);
        assert.deepEqual([e.entries.length, e.entries.filter((x: Any) => x.checkIn === 'in').length, e.stages.length, e.groups.length], [prior.entries.length, prior.entries.filter((x: Any) => x.checkIn === 'in').length, prior.stages.length, prior.groups.length]); // prettier-ignore
        assert.equal(await run(`return EventDesk.session().hall.rulebook().name;`), 'My rulebook');
        await click('[data-do="basics"]');
        await type('[data-in="rulebookId"]', prior.rulebookId);
        await click('[data-do="ok"]');
        await closed();
        // ---- the entry fee ----
        await run(`await EventDesk.overrides({...RallyRecords.flat(EventDesk.session().hall.event().overrides),'entries.fee':true});`);
        await click('[data-do="page"][data-id="checkin"]');
        await click('[data-do="paid"]');
        await has('Fee not paid', 'Paid');
        assert.equal((await stored()).entries.filter((x: Any) => x.paid).length, 1);
        await shots('7-check-in-fee');
        // ---- parc fermé ----
        await click('[data-do="page"][data-id="parc"]');
        await has('Parc fermé is off');
        await click('[data-do="parc-on"]');
        await has('Late out costs');
        await shots('10-parc');
        // ---- the start ----
        await click('[data-do="page"][data-id="dashboard"]');
        await shots('8-dashboard');
        const blocks: string[] = await run(`return EventCheck.blocked(EventUI.data().lines).map(l=>l.id);`);
        console.log('BLOCKS ' + blocks.join(', '));
        assert.ok(
          blocks.every(b => b.startsWith('timing')),
          'only the timing that is not there still blocks: ' + blocks
        );
        // ---- the championship ----
        await click('[data-do="sub"][data-id="championships"]');
        await has('Winter Series 2026–27');
        await shots('11-championships');
        await click('[data-do="champ"]');
        await has('Standings', '70', 'Rounds', 'Club Night 4');
        await shots('11-championship');
        await click('[data-do="champ-edit"]');
        await has('Give points', 'Add a round');
        await shots('11-championship-edit');
        await click('[data-do="close"]');
        await run(`await RallyResults.open({eventId:'winter-3',page:'championship'});await new Promise(r=>setTimeout(r,900));`);
        await has('Winter Series 2026–27', '70', '67', '51', 'PS +3');
        // ---- a changed championship is stored, the wizard opens from Find, and the rally starts ----
        await run(`await RallySetup.open({sub:'championships',champId:(await api.list('championships'))[0].id});`);
        await click('[data-do="champ-edit"]');
        // (its list takes the cars of the last round: a driver with two cars is there twice, and one car gets another number)
        await click('[data-do="roster-fill"]');
        await has('Car 3 ·', '+ car');
        await shots('11-championship-list');
        await click('[data-roster="0"] [data-do="roster-car"]');
        await shots('11-championship-car');
        await type('[data-in="no"]', '99');
        await click('[data-do="ok"]');
        await has('Car 99 ·');
        await click('[data-do="ok"]');
        await closed();
        await has('Standings', '70');
        const list = await run(`return (await api.list('championships'))[0].roster;`);
        assert.equal(list.filter((r: Any) => r.car && r.no && r.class).length, 22, 'every car of the last round is on the list');
        // the next round takes its entries from the list
        await run(`void RallySetup.make();await new Promise(r=>setTimeout(r,900));`);
        await type('[data-in="name"]', 'Round 4');
        await type('[data-in="champ"]', (await run(`return (await api.list('championships'))[0].id;`)) as string);
        // (no round is planned for today: the window asks which one it is)
        if (await run(`return !!document.querySelector('[data-in="round"]');`)) await type('[data-in="round"]', 'new');
        await click('[data-do="next"]');
        await click('[data-do="stage-add"]');
        await click('[data-do="next"]');
        await click('[data-do="season"]');
        // (the car with a magnet: it is entered, and the window says that it is outside its class)
        await has('22 entries added.', 'outside Modern: has a magnet');
        await ok();
        await has('16 drivers · 22 cars');
        await shots('11-wizard-from-championship');
        assert.equal(await run(`return document.querySelector('[data-do="season"]');`), null, 'nobody is left to enter');
        await click('[data-do="close"]');
        await run(`document.querySelector('dialog.appdlg[open] .btn.danger').click();`);
        await closed();
        await run(`void RallySetup.make();await new Promise(r=>setTimeout(r,900));`);
        await has('New rally', 'Step 1 of 5');
        await click('[data-do="close"]');
        await closed();
        await run(`await RallySetup.open({eventId:${q(id)}});await new Promise(r=>setTimeout(r,600));`);
        await click('[data-do="start"]');
        await wait(1200);
        if (await run(`return !!document.querySelector('dialog.appdlg[open]');`)) await ok();
        await until(() => run(`return state.tab==='hall';`), 'Hall Control opens');
        await run(`await RallySetup.open({eventId:${q(id)},page:'groups'});await new Promise(r=>setTimeout(r,800));`);
        await has('Groups & rotation', 'Group A');
        await run(`await RallySetup.open({eventId:${q(id)}});await new Promise(r=>setTimeout(r,800));`);
        await has('Spring Stages', 'To the stages', 'Before the first car');
        await shots('12-dashboard-started');
        // (as the first call does it: from now on an entry is a late one)
        await run(`await EventDesk.change((e,who)=>RallyEvent.start(e,who));`);
        // ---- a driver who enters again: the choice of stages, and the old car withdrawn ----
        await click('[data-do="page"][data-id="entries"]');
        const old = (await stored()).entries.find((x: Any) => x.driverId === 'mila-bos');
        await click(`[data-do="again"][data-id="${old.entryId}"]`);
        await has('again', 'Withdraw it', 'Runs it', 'Missed');
        await click('[data-in="miss|2"][data-v="yes"]');
        await shots('12-enter-again');
        await click('dialog[open] [data-do="ok"]');
        await closed();
        e = await stored();
        const newer = e.entries.filter((x: Any) => x.driverId === 'mila-bos');
        assert.deepEqual([newer.length, newer[0].checkIn, newer[1].checkIn, newer[1].late.missed], [2, 'wd', 'in', [2]]);
        assert.deepEqual(errors, [], 'no errors on the console');
        console.log('RALLY SETUP PASS');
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
