'use strict';
// The Database pages of the rally in the real app, on two temporary profiles with the sample club in SQLite (tools/qa/fixtures/load-rally.cts):
//   now    the night at 20:43: every page beside the approved preview database.html (1600 and 900 px, dark and light), a stage and a class edited and read
//          back from SQLite, the roles of each kind of stage, the way to the sensor test
//   final  after the rally: the Record Book, its CSV and PDF read back, the archive, the championship, statistics; practice and simulated runs left out
// Run with: npm run test:library:electron [now|final]
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = path.resolve(repo, '../outputs/rally-qa/WP7b');
type Any = any; // the records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'),
    only = process.argv.slice(2).filter(x => ['now', 'final'].includes(x));
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  for (const phase of only.length ? only : ['now', 'final']) {
    const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'library-')),
      made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), phase], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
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
      async function shots(name: string) {
        for (const width of [1600, 900])
          for (const theme of ['dark', 'light']) {
            win.setContentSize(width, 1000);
            await run(`state.settings.theme='${theme}';applyTheme();`);
            await wait(250);
            const h = Math.min(4200, await run(`window.scrollTo(0,0);return document.documentElement.scrollHeight;`));
            win.setContentSize(width, h);
            await wait(350);
            assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is wider than ${width} px`);
            assert.ok((await run(`return [...document.querySelectorAll('#subview .btn.primary')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
            fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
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
          await until(() => run(`return [...document.querySelectorAll('dialog[open] button')].some(b=>/Keep editing/.test(b.textContent));`), 'the question about unsaved changes');
          await run(`[...document.querySelectorAll('dialog[open] button')].find(b=>/Keep editing/.test(b.textContent)).click();await new Promise(r=>setTimeout(r,300));`);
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
          await run(`document.querySelector('.gx-card[data-view="'+(await api.list('drivers')).find(d=>d.name==='Pieter Jansen').id+'"] h3').click();`);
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
          await sub('makers');
          await has('Subaru');
          await shots('7-makers');
          await sub('records');
          await has('42.61', '41.98', '41.52', "Tonight's best in Classic: 42.95 Jeroen Bakker, +0.34 to the record");
          await shots('6-record-book');
          await click('[data-seg="context"][data-v="practice"]');
          await has('Practice times are kept apart');
          await shots('6-practice');
        } else {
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
          await run(`await LibraryPages.go('statistics',{kind:'tracks',id:(await api.list('tracks')).find(t=>t.name==='Forest Loop').id});`);
          await has('How the times are spread', 'Fastest');
          await shots('8-statistics-stage');
        }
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
