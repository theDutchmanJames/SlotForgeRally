'use strict';
// Results in the real app, on two temporary profiles with the sample night in SQLite (tools/qa/fixtures/load-rally.cts):
//   now    the hall as it stood at 20:43: every page beside the approved preview (1600 and 900 px, dark and light), a correction that moves the table,
//          the pages with side awards of the club and with the game systems on
//   final  the stored rally without a hall: unlock with a reason, the final check, a protest that blocks it, publish, all read back from SQLite; then the
//          PDF, CSV, PNG and time cards as they are saved, checked for the numbers of DATA §6
// Run with: npm run test:results:electron [now|final]
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('results'),
  mockup = require('./pictures.cjs').mockup('results.html');
type Any = any; // the engine's records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'),
    only = process.argv.slice(2).filter(x => ['now', 'final'].includes(x));
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  for (const phase of only.length ? only : ['now', 'final']) {
    const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'results-')),
      made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), phase], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
    assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 600000, env: { ...process.env, SF_QA_PHASE: phase, SF_QA_DATA: data } }); // prettier-ignore
    if (r.status !== 0) {
      console.error(`Results (${phase}) failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log('RESULTS PASS: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app, dialog, BrowserWindow } = require('electron'),
    Scene = require('./fixtures/results-scene.cts'),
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
  const timer = setTimeout(() => (console.error('Results check: too slow'), app.exit(2)), 560000);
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
      // (nothing yet: the page is still being drawn, and has() waits for it)
      const text = () => run(`return document.querySelector('.rq-main')?.innerText.replace(/\\s+/g,' ')||'';`) as Promise<string>;
      // (a busy computer needs its time: what must come is waited for)
      async function until(f: () => Promise<Any>, what: string, ms = 20000) {
        const t0 = Date.now();
        for (;;) {
          if (await f()) return;
          if (Date.now() - t0 > ms) throw Error('Too slow, or not there: ' + what);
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
      // one page at both widths in both themes: nothing wider than the window, at most one red button
      async function shots(name: string, before = '') {
        for (const width of [1600, 900])
          for (const theme of ['dark', 'light']) {
            win.setContentSize(width, 1000);
            await run(`state.settings.theme='${theme}';applyTheme();${before}`);
            await wait(250);
            const h = Math.min(4200, await run(`window.scrollTo(0,0);return document.documentElement.scrollHeight;`));
            win.setContentSize(width, h);
            await wait(350);
            assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is wider than ${width} px`);
            assert.ok((await run(`return [...document.querySelectorAll('.rq .btn.primary')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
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
        await run(
          `const c=${JSON.stringify(Scene.championship())};c.cfg=RallyRulebook.resolve(null,c.overrides).cfg;RallyResults.setChampionship(()=>c);`
        );
        const hall = (scene: Any, store = '') => `const x=${JSON.stringify(scene)};if(HallControl.active())await HallControl.close();
          const clock=HallRun.clock({wall:x.wall,us:x.snapshot.nowUs||1e6,rate:0}),snapshot=x.snapshot.wallAt0?x.snapshot:{...x.snapshot,wallAt0:x.wall-1000};
          await HallControl.open({snapshot,clock,sources:[],voice:false${x(scene)}${store}});`;
        const x = (scene: Any) => (scene.records ? ',records:x.records' : '');

        if (phase === 'now') {
          // the hall that was open at 20:43, from its checkpoint in SQLite, with a clock that stands still
          const c: Any = await run(`return await HallControl.store().loadCheckpoint();`);
          assert.equal(c.eventId, 'winter-3');
          // (no board is connected here: the countdown of Stage 5 is on the screen, or the car would go back to ready)
          const d5 = c.snapshot.desks.find((d: Any) => d.state === 'Countdown'),
            r5 = c.snapshot.runs.find((r: Any) => r.entryId === d5.entryId && r.stage === d5.stage);
          r5.attempts.at(-1).onScreen = true;
          await run(hall({ snapshot: c.snapshot, wall: Scene.now().wall }));
          await run(`state.tab='hall';await render();`);
          await click('[data-results]');
          await has(
            'Standings',
            'Provisional',
            'After stage 3 of 5 · 74 of 110 runs',
            '1:59.79',
            '+0.71',
            '2:03.33',
            '+1:11.73',
            'Group C · ran stages 2, 4, 5',
            '3/5'
          );
          assert.equal(
            await run(`return document.querySelector('#tabs [aria-selected=true]').dataset.id;`),
            'hall',
            'the red tab stays lit'
          );
          assert.ok(await run(`return !document.querySelector('#hall-strip').hidden&&!document.querySelector('#hall-strip [data-hall-back]').disabled;`), 'the race strip leads back'); // prettier-ignore
          await shots('1-standings');
          await click('[data-by="class"]');
          await shots('1-per-class');
          await click('[data-by="group"]');
          await has('now on Stage 4 Snow Pass', '34.17');
          await shots('1-per-group');
          await click('[data-by="overall"]');
          // (the search field keeps the focus while the table changes under it)
          await run(
            `const f=document.querySelector('[data-find]');f.focus();f.value='esc';f.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,300));`
          );
          assert.equal(
            await run(`return document.activeElement.matches('[data-find]')&&document.querySelectorAll('.rq-t tbody tr').length;`),
            1
          );
          await click('[data-page="matrix"]');
          await has('19 runs', '34.17 · lap 3/4', 'countdown', 'practice', 'called', '120.00', '20.58');
          await shots('2-matrix');
          await click('[data-stage-page="2"]');
          await has('8.27', '17.64', '25.83', '+0.48', 'Fastest 80s & 90s', '18 of 22 runs', 'record 25.61');
          await shots('3-stage');
          await click('[data-page="check"]');
          await has('36 runs', 'Runs without a time');
          assert.equal(await run(`return document.querySelector('[data-do=publish]').disabled;`), true);
          await shots('4-check-running');
          // a run opens in the review of Hall Control; a correction there moves the table at once, and is in SQLite
          await click('[data-page="matrix"]');
          await click('[data-run="e3@1"]');
          assert.match(await run(`return document.querySelector('dialog.rh-ww').textContent;`), /Stage 1 Forest Loop/);
          await run(`const d=document.querySelector('dialog.rh-ww'),t=d.querySelector('[data-field=time]');t.value='43.00';t.dispatchEvent(new Event('input',{bubbles:true}));d.querySelector('[data-reason]').click();d.querySelector('[data-save]').click();await new Promise(r=>setTimeout(r,900));await HallControl.session().saved();`); // prettier-ignore
          assert.match(await run(`return document.querySelector('.rq-mx tbody tr').innerText;`), /Lotte Visser/, 'the table follows');
          assert.equal(await run(`return (await api.rallyRun('winter-3','e3@1')).shownUs;`), 43000000);
          const perf = await run(
            `const t=performance.now();for(let i=0;i<10;i++)ResultsPages.matrix(RallyResults.book(),{by:'overall',only:'',find:'',stage:1,cell:'stage',champ:''});return (performance.now()-t)/10;`
          );
          console.log(`PERF matrix page ${perf.toFixed(1)} ms`);
          assert.ok(perf < 100, 'the page is drawn fast enough beside running stages');
          // the awards of the club, and the game systems (scenes in memory)
          await run(hall(Scene.night('provisional', { awards: Scene.AWARDS }), ',store:HallStore.memory()') + `RallyResults.open({page:'awards'});await new Promise(r=>setTimeout(r,400));`); // prettier-ignore
          await has('Mila Bos', '3:17.30 · 1.26 ahead of Fleur Kok', 'Noor Peters', 'S1 S2 · S3 S4', '42.95 on Stage 1 Forest Loop');
          await shots('5-awards');
          await run(hall(Scene.night('provisional', Scene.GAME), ',store:HallStore.memory()') + `RallyResults.open({page:'matrix'});await new Promise(r=>setTimeout(r,400));`); // prettier-ignore
          await click('[data-cell="all"]');
          await has('on the clock', 'show only', 'Measured');
          await shots('2-effects');
          await click('[data-run="e3@3"]');
          await wait(300);
          assert.match(await run(`return document.querySelector('dialog.rh-pad').textContent;`), /show only.*Stage time/);
          fs.writeFileSync(path.join(out, '2-effects-run-1600-dark.png'), (await win.webContents.capturePage()).toPNG());
          await run(`document.querySelector('dialog.rh-pad').close();await HallControl.close();`);
          // the preview, section by section
          if (fs.existsSync(mockup)) {
            const m = new BrowserWindow({ show: false, width: 1640, height: 1000, webPreferences: { offscreen: true } });
            for (const width of [1640, 940]) {
              m.setContentSize(width, 1000);
              await m.loadFile(mockup);
              for (let i = 0; i < 6; i++) {
                const h = await m.webContents.executeJavaScript(`document.querySelectorAll('section.pv-sec').forEach((s,k)=>s.style.display=k===${i}?'':'none');for(const q of ['.pv-top','.pv-notes','#sf-back'])document.querySelector(q).style.display='none';scrollTo(0,0);document.body.getBoundingClientRect().height|0`); // prettier-ignore
                m.setContentSize(width, Math.max(300, Math.min(3600, h)));
                await wait(400);
                fs.writeFileSync(path.join(out, `mockup-${i + 1}-${width === 1640 ? 1600 : 900}-dark.png`), (await m.webContents.capturePage()).toPNG()); // prettier-ignore
              }
            }
            m.destroy();
          }
        } else {
          // the stored rally, at 21:40 of its night
          await run(`Date.now=()=>${W.at('21:40')};`);
          await run(`state.tab='home';await render();await new Promise(r=>setTimeout(r,700));`);
          await run(`await RallyResults.open({page:'rallies'});`);
          await has('All rallies', 'Winter Stages – Club Night 3', '3 rallies stored', '3:08.12');
          await shots('0-rallies');
          await click('[data-event="winter-3"]');
          await has('Final', '3:08.12', '+0.16', '3:12.78', 'tie · S1', '4:25.72', 'After all 5 stages · 110 of 110 runs');
          await shots('1-standings-final');
          // ---- unlock: a reason is needed ----
          await click('[data-page="check"]');
          await has('The results are final', 'Published by Director · 21:41');
          await click('[data-do="unlock"]');
          await run(`document.querySelector('dialog.rq-ask [type=submit]').click();await new Promise(r=>setTimeout(r,150));`);
          assert.match(await run(`return document.querySelector('dialog.rq-ask').textContent;`), /Write it down first/);
          await run(`document.querySelector('dialog.rq-ask textarea').value='a time card was read wrong';document.querySelector('dialog.rq-ask [type=submit]').click();await new Promise(r=>setTimeout(r,900));`); // prettier-ignore
          let stored = await run(`return await api.rallyEvent('winter-3');`);
          assert.deepEqual([stored.event.state, stored.audit.at(-1).action, stored.audit.at(-1).reason], ['provisional', 'unlock', 'a time card was read wrong']); // prettier-ignore
          // ---- the final check ----
          await has('Provisional', 'Make the results final', '110 of 110 runs', '2 max times (car 9 on Stage 3, breakdown', 'car 14 on Stage 2', 'Equal totals of 3:12.78', '43.66', '43.80', 'P8 · class P4', 'Protest time 10 min · closed 21:', '22 of 22 cars passed'); // prettier-ignore
          await shots('4-check');
          // a protest blocks it until it is settled
          await click('[data-do="protest"]');
          await run(`document.querySelector('dialog.rq-ask textarea').value='Car 5 cut the track on Stage 3';document.querySelector('dialog.rq-ask [type=submit]').click();await new Promise(r=>setTimeout(r,900));`); // prettier-ignore
          await has('Car 5 cut the track on Stage 3', '1 open protest');
          assert.equal(await run(`return document.querySelector('[data-do=publish]').disabled;`), true);
          fs.writeFileSync(path.join(out, '4-check-protest-1600-dark.png'), (await win.webContents.capturePage()).toPNG());
          await click('[data-protest]');
          await run(`document.querySelector('dialog.rq-ask textarea').value='The video shows it did not';document.querySelector('dialog.rq-ask [type=submit]').click();await new Promise(r=>setTimeout(r,900));`); // prettier-ignore
          // ---- publish ----
          await click('[data-do="publish"]');
          assert.match(
            await run(`return document.querySelector('dialog.appdlg').textContent;`),
            /Pieter Jansen wins by 0\.16\..*round 3 counts for the championship/
          );
          fs.writeFileSync(path.join(out, '4-publish-1600-dark.png'), (await win.webContents.capturePage()).toPNG());
          await run(`document.querySelector('dialog.appdlg .btn.primary').click();await new Promise(r=>setTimeout(r,1200));`);
          await has('Final', 'The results are final', 'Published by Director · 21:40');
          stored = await run(`return await api.rallyEvent('winter-3');`);
          assert.equal(stored.event.state, 'final');
          assert.deepEqual(stored.audit.slice(-4).map((a: Any) => a.action), ['unlock', 'protest', 'protestSettled', 'publish']); // prettier-ignore
          assert.equal(await run(`return await api.rallyCheckpointLoad('winter-3');`), null, 'no hall is left open');
          await shots('4-check-final');
          await click('[data-page="championship"]');
          await has('Winter Series 2026–27', '70', '67', '51', 'PS +3', 'Club Night 4');
          await shots('5-championship');
          // ---- export ----
          await click('[data-page="export"]');
          await shots('6-export');
          assert.ok(await run(`return document.querySelector('[data-shadow=report]').shadowRoot.textContent.includes('3:08.12');`), 'page one is shown'); // prettier-ignore
          for (const what of ['pdf', 'web', 'csv', 'png', 'cards']) {
            const from = Date.now();
            await run(`document.querySelector('[data-do="${what}"]').click();`);
            await until(async () => /saved: |could not/.test(await text()), what, 90000);
            assert.match(await text(), /saved: /);
            console.log(`${what}: ${Date.now() - from} ms`);
            await run(`document.querySelector('[data-page="standings"]').click();await new Promise(r=>setTimeout(r,250));document.querySelector('[data-page="export"]').click();await new Promise(r=>setTimeout(r,350));`); // prettier-ignore
          }
          for (const [kind, name] of [
            ['sheets', 'time cards sheets'],
            ['filled', 'time cards filled']
          ])
            // prettier-ignore
            await run(`await api.exportPdf(ResultsReport.cards(RallyResults.book(),'${kind}'),'${name}.pdf');`);
          await run(`await api.exportPdf(ResultsReport.report(RallyResults.book(),true),'monochrome.pdf');await api.exportPng(ResultsShare.cardPage(RallyResults.book(),'overall'),'overall.png');await api.exportPng(ResultsShare.cardPage(RallyResults.book(),'champ:overall'),'championship.png');await api.exportPng(ResultsShare.cardPage(RallyResults.book(),'car:e7'),'time card.png');`); // prettier-ignore
          const file = (ext: string, part: string) => fs.readFileSync(path.join(files, fs.readdirSync(files).find((f: string) => f.endsWith(ext) && f.includes(part))!)); // prettier-ignore
          // CSV: the numbers of DATA §6
          const csv = file('.csv', 'stage matrix').toString('utf8'),
            sep = csv.includes(';') ? ';' : ',';
          assert.ok(csv.startsWith('\ufeffpos'));
          const lines = csv.trim().split('\r\n').map((l: string) => l.split(sep)); // prettier-ignore
          W.FINAL.forEach(([pos, no, , total]: Any, i: number) => assert.deepEqual([lines[i + 1][0], lines[i + 1][1], lines[i + 1][12].replace(',', '.')], [String(pos), String(no), total])); // prettier-ignore
          // PNG: 1080 x 1350
          const png = file('.png', 'Overall');
          assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1080, 1350]);
          // the web page, as a browser shows it on a computer and on a phone
          const site = path.join(
              files,
              fs.readdirSync(files).find((f: string) => f.endsWith('.html'))!
            ),
            view = new (require('electron').BrowserWindow)({
              show: false,
              width: 1280,
              height: 1000,
              webPreferences: { offscreen: true, javascript: true }
            });
          await view.loadFile(site);
          for (const width of [1280, 390]) {
            view.setContentSize(width, 1000);
            await wait(700);
            assert.ok(
              await view.webContents.executeJavaScript('document.documentElement.scrollWidth<=innerWidth+1'),
              `the web page fits ${width} px`
            );
            fs.writeFileSync(path.join(out, `6-web-page-${width}.png`), (await view.webContents.capturePage()).toPNG());
          }
          view.destroy();
          // PDF: read back with pdftotext where the computer has it (it comes with Git for Windows)
          const pdf = file('.pdf', 'results');
          assert.equal(pdf.subarray(0, 5).toString(), '%PDF-');
          const { spawnSync } = require('node:child_process'),
            tool = ['pdftotext', 'C:/Program Files/Git/mingw64/bin/pdftotext.exe'].find(t => spawnSync(t, ['-v']).status !== null && !spawnSync(t, ['-v']).error); // prettier-ignore
          if (!tool) require('./ends.cjs').notLookedAt('what stands in the PDF (this computer has no pdftotext)');
          if (tool) {
            const name = path.join(
                files,
                fs.readdirSync(files).find((f: string) => f.endsWith('results.pdf'))!
              ),
              pages = spawnSync(tool, ['-layout', '-enc', 'UTF-8', name, '-'], { encoding: 'utf8' }).stdout.split('\f').slice(0, -1);
            const one = pages[0].replace(/ +/g, ' ');
            console.log(`PDF ${pages.length} pages`);
            // (pdftotext can set the names and the times of a row on lines of their own, each in the order of the table)
            const numbers = one.split('\n').filter((y: string) => /\d\d\.\d\d .*\d:\d\d\.\d\d/.test(y));
            for (const [i, [pos, no, times, total, gap]] of (W.FINAL as Any[]).entries()) {
              assert.match(one, new RegExp(`^ ?${pos} ${no} [A-Z]`, 'm'), `PDF page 1: place ${pos} is car ${no}`);
              for (const t of [...times.map((v: number) => v.toFixed(2)), total, gap]) assert.ok(numbers[i].includes(t), `PDF page 1, car ${no}: ${t} in "${numbers[i]}"`); // prettier-ignore
            }
            for (const t of ['FINAL', 'Mila Bos', '3:17.30', 'Round 3 of 5', `page 1 of ${pages.length}`]) assert.ok(one.toUpperCase().includes(t.toUpperCase()), t); // prettier-ignore
            const all = pages.join('\n');
            for (const t of ['split 2 beam missed; stopwatch', 'marshal saw the car standing still', 'beam miss', 'a time card was read wrong', 'Škoda Fabia Rally']) assert.ok(all.replace(/\s+/g, ' ').includes(t), t); // prettier-ignore
          } else console.log('PDF text not read back: this computer has no pdftotext');
          // the clipboard
          await run(`window.focus();`);
          assert.match(await run(`return ResultsShare.text(RallyResults.book(),'overall',true);`), /\[code\]\n1\. +3 {2}Pieter Jansen/);
        }
        await run(`state.tab='home';await render();await new Promise(r=>setTimeout(r,300));`);
        assert.equal(await run(`return document.body.classList.contains('rq-on');`), false);
        assert.deepEqual(errors, [], 'no errors on the console');
        console.log(`RESULTS ${phase.toUpperCase()} PASS`);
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
