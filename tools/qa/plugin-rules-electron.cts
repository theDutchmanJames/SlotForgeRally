'use strict';
// The rules of a plugin in the real app, on a temporary profile with the sample night in SQLite and the example package (tools/fixtures/rally-rules-plugin.cjs):
//   switched on in a rulebook (off until then) and read back from SQLite; a plugin that is slow, wrong or crashes gives an error and changes nothing;
//   the same while a rally is open: it says to close the rally first, and the rulebook stays as it was;
//   the night with these rules: its name and reason at the run, in the matrix, the final check, the championship, the CSV and the report; taken off with a
//   reason and undone; the plugin removed: the results stay as they are and say so.
// Pictures: pictures.cjs. Run with: npm run test:plugins:rules:electron
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('plugins:rules');
type Any = any; // the engine's records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'plugin-rules-')),
    made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'final'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 420000, env: { ...process.env, SF_QA_DATA: data } }); // prettier-ignore
  if (r.status !== 0) {
    console.error(`Plugin rules failed (${r.status ?? 'too slow'}).`);
    process.exit(1);
  }
  console.log('PLUGIN RULES ELECTRON PASSED: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app, dialog } = require('electron'),
    Scene = require('./fixtures/results-scene.cts'),
    { make } = require('../fixtures/rally-rules-plugin.cjs');
  const data = process.env.SF_QA_DATA!;
  fs.mkdirSync(out, { recursive: true });
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('Plugin rules check: too slow'), app.exit(2)), 400000);

  // the packages: the example, and three that go wrong when they are asked for their rules
  const files: Record<string, string> = {};
  const put = (name: string, code = '') => {
    const p = make();
    if (code) {
      Object.assign(p.manifest, { id: 'test.' + name, name });
      p.manifest.rules.label = name;
      p.files['main.cjs'] = Buffer.from(code).toString('base64');
    }
    files[name] = path.join(out, name + '.slotforge-plugin');
    fs.writeFileSync(files[name], JSON.stringify(p, null, 2));
  };
  put('club-rally-rules');
  put('slow', 'exports.rules=()=>new Promise(()=>{});');
  put('wrong', 'exports.rules=()=>({stage:[{id:"a",reason:"x",timeMs:{var:"password"}}],points:[]});');
  put('crash', 'exports.rules=()=>{process.exit(3)};');
  let chosen = '';
  dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [files[chosen]] })) as Any;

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
      const text = (sel = 'body'): Promise<string> => run(`return [...document.querySelectorAll(${JSON.stringify(sel)})].map(x=>x.innerText).join(' ').replace(/\\s+/g,' ');`); // prettier-ignore
      async function until(f: () => Promise<Any>, what: string, ms = 20000) {
        const t0 = Date.now();
        while (!(await f())) {
          if (Date.now() - t0 > ms) throw Error('Too slow, or not there: ' + what);
          await wait(120);
        }
      }
      const has = async (sel: string, ...list: string[]) => {
        for (const x of list) await until(async () => (await text(sel)).toLowerCase().includes(x.toLowerCase()), `${x} in ${sel}`);
      };
      const click = async (sel: string) => {
        await until(() => run(`return !!document.querySelector(${JSON.stringify(sel)});`), sel);
        await run(`document.querySelector(${JSON.stringify(sel)}).click();await new Promise(r=>setTimeout(r,350));`);
      };
      const choose = (name: string, v: string) => run(`const x=document.querySelector('dialog [data-in="${name}"]');x.value='${v}';x.dispatchEvent(new Event('change',{bubbles:true}));`); // prettier-ignore
      async function shot(name: string) {
        for (const [w, theme] of [
          [1600, 'dark'],
          [900, 'light']
        ] as const) {
          // prettier-ignore
          win.setContentSize(w, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();`);
          await wait(350);
          fs.writeFileSync(path.join(out, `${name}-${w}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
        win.setContentSize(1600, 1000);
        await run(`state.settings.theme='dark';applyTheme();`);
      }
      const install = async (name: string) => {
        chosen = name;
        await run(`const p=await api.pluginsOpen();await api.pluginsInstall();await api.pluginsStart(p.manifest.id,p.digest,true);`);
      };
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);

        // ---- switched on in a rulebook ----
        await install('club-rally-rules');
        for (const n of ['slow', 'wrong', 'crash']) await install(n);
        await run(`state.tab='setup';await render();await new Promise(r=>setTimeout(r,500));`);
        await click('[data-do="sub"][data-id="rulebooks"]');
        await click('[data-do="book-new"]');
        await click('[data-level="advanced"]');
        await click('[data-do="group"][data-id="penalties"]');
        await has('dialog', 'Stage rules from a plugin');
        const value = (name: string) => run(`return document.querySelector('dialog [data-in="${name}"]').value;`);
        assert.equal(await value('penalties.plugin'), '', 'off until somebody switches it on');
        for (const [n, says] of [
          ['wrong', 'Unknown rule value: password'],
          ['slow', 'timed out'],
          ['crash', '']
        ]) {
          // prettier-ignore
          const from = Date.now();
          await choose('penalties.plugin', 'test.' + n);
          await until(async () => (await value('penalties.plugin')) === '' && (!says || (await text()).includes(says)), n + ' is refused');
          assert.ok(Date.now() - from < 8000, n + ' holds nothing up');
          await run(`document.querySelector('dialog.appdlg .btn.primary')?.click();`);
          await wait(200);
        }
        await choose('penalties.plugin', 'example.club-rally-rules');
        await has('dialog', 'Class handicap · Even laps · Too many penalty seconds');
        await run(`document.querySelector('dialog [data-in="penalties.plugin"]').scrollIntoView({block:'center'});`);
        await shot('1-rulebook');
        await click('[data-do="group"][data-id="champ"]');
        await choose('champ.plugin', 'example.club-rally-rules');
        await has('dialog', 'No penalties all rally');
        await click('[data-do="words"]');
        await has('dialog', 'Club rally rules');
        await click('[data-do="save"]');
        await until(() => run(`return !document.querySelector('dialog[open]');`), 'saved');
        const book: Any = await run(`return (await api.list('rulebooks')).find(r=>r.name==='My rulebook');`);
        assert.deepEqual([book['penalties.plugin'].plan.stage.length, book['penalties.plugin'].plan.points.length, book['champ.plugin'].plan.points.length], [3, 0, 1]); // prettier-ignore
        assert.ok(!('settings' in book['penalties.plugin']), 'the settings of a plugin are not in the rulebook');

        // ---- the sample night with these rules (in memory) ----
        const champ = Scene.championship();
        champ.overrides = { ...champ.overrides, 'champ.plugin': book['champ.plugin'] };
        await run(
          `const c=${JSON.stringify(champ)};c.cfg=RallyRulebook.resolve(null,c.overrides).cfg;RallyResults.setChampionship(()=>c);`
        );
        const scene = Scene.night('provisional', { 'penalties.plugin': book['penalties.plugin'] });

        // ---- while a rally is open no plugin runs: the rulebook editor says so, and the rulebook stays as it was ----
        const books = (): Promise<string> => run(`return JSON.stringify(await api.list('rulebooks'));`);
        await run(`const x=${JSON.stringify(scene)};await HallControl.open({snapshot:{...x.snapshot,wallAt0:x.wall-1000},clock:HallRun.clock({wall:x.wall,us:1e6,rate:0}),sources:[],voice:false,store:HallControl.store()});
          state.tab='setup';await render();await new Promise(r=>setTimeout(r,500));`); // prettier-ignore
        await click('[data-do="sub"][data-id="rulebooks"]');
        const refused = async (what: string, was: string, take: () => Promise<Any>, picture = '') => {
          await take();
          await until(() => run(`return !!document.querySelector('dialog.appdlg[open]');`), what + ': the message');
          const says = await text('dialog.appdlg');
          console.log('REFUSED', what, says);
          assert.match(
            says,
            /is open\. Close the rally first \(Hall Control, Tools, Close this rally\) before you take the rules of a plugin\./
          );
          assert.doesNotMatch(says, /invoking|Error:/);
          if (picture) await shot(picture);
          await run(`document.querySelector('dialog.appdlg .btn.primary').click();`);
          await wait(200);
          assert.equal(await value('penalties.plugin'), was, what + ': the choice is as it was');
        };
        await click('[data-do="book-new"]');
        await click('[data-level="advanced"]');
        await click('[data-do="group"][data-id="penalties"]');
        // (a new rulebook is stored as soon as it is made)
        const stored = await books();
        await refused('a new rulebook', '', () => choose('penalties.plugin', 'example.club-rally-rules'), '1-rally-open');
        await run(`[...document.querySelectorAll('dialog[open]')].at(-1).close();await new Promise(r=>setTimeout(r,300));`);
        await click(`[data-do="edit"][data-id="${book.id}"]`);
        await click('[data-do="group"][data-id="penalties"]');
        await refused('a rulebook with a plugin', 'example.club-rally-rules', () => choose('penalties.plugin', 'test.wrong'));
        await has('dialog', 'Class handicap · Even laps · Too many penalty seconds');
        await run(`[...document.querySelectorAll('dialog[open]')].at(-1).close();await new Promise(r=>setTimeout(r,300));`);
        assert.equal(await books(), stored, 'the stored rulebooks are as they were');
        await run('await HallControl.close();');
        await run(`const x=${JSON.stringify(scene)};window.qaStore=HallControl.store();
          await HallControl.open({snapshot:{...x.snapshot,wallAt0:x.wall-1000},clock:HallRun.clock({wall:x.wall,us:1e6,rate:0}),sources:[],voice:false,records:x.records,store:HallStore.memory()});
          await RallyResults.open({page:'matrix'});`);
        const lines = (): Promise<Any[]> => run(`return HallControl.session().hall.results().flatMap(r=>(r.penalties||[]).filter(p=>p.source==='plugin').map(p=>({id:p.id,run:r.runId,label:p.label,us:p.us,off:!!p.removed})));`); // prettier-ignore
        const all = await lines(),
          first = all.find(l => /Class handicap/.test(l.label))!;
        assert.ok(all.length > 5 && first.us < 0 && first.label === 'Class handicap (Club rally rules)', JSON.stringify(first));
        const time = (): Promise<number> => run(`return HallControl.session().hall.results().find(r=>r.runId==='${first.run}').shownUs;`),
          before = await time();
        await click(`[data-run="${first.run}"]`);
        await has('dialog[open]', 'Class handicap (Club rally rules)');
        await shot('2-run');
        // ---- taken off with a reason, and undone ----
        await click('dialog[open] [data-mode="penalty"]');
        await click(`dialog[open] [data-remove="${first.id}"]`);
        await click('dialog[open] [data-reason]');
        await click('dialog[open] [data-save]');
        await until(async () => (await lines()).find(l => l.id === first.id)?.off, 'taken off');
        assert.equal(await time(), Math.round((before - first.us) / 10000) * 10000, 'the seconds are gone from the time (shown to 0.01 s)');
        await run(
          `const h=HallControl.session(),a=AuditTrail.lines(h.hall.audit()).find(a=>a.correctionId&&!a.undoneBy&&a.action!=='undo');h.take(h.hall.undo(a.id,h.ctx()));await new Promise(r=>setTimeout(r,300));`
        );
        assert.deepEqual([(await lines()).find(l => l.id === first.id)?.off, await time()], [false, before], 'undone');
        assert.match(
          await run(`return JSON.stringify(HallControl.session().hall.audit().slice(-2));`),
          /Class handicap \(Club rally rules\)/
        );

        // ---- the points, the export and the final check ----
        await click('[data-page="championship"]');
        await has('.rq-main', 'Points from a plugin', 'No penalties all rally (Club rally rules)', 'PL +1');
        await run(`document.querySelector('[data-points]').scrollIntoView({block:'center'});`);
        await shot('3-championship');
        await click('[data-points]');
        await run(`document.querySelector('dialog.rq-ask textarea').value='He had a warning';document.querySelector('dialog.rq-ask [type=submit]').click();await new Promise(r=>setTimeout(r,600));`); // prettier-ignore
        await has('.rq-main', 'Let them count…');
        assert.match(
          await run(`return ResultsReport.report(RallyResults.book(),false);`),
          /Class handicap \(Club rally rules\)/,
          'in the report'
        );
        await click('[data-page="check"]');
        await has('.rq-main', 'Rules from a plugin', 'Club rally rules 1.0.0');
        await shot('4-check');

        // ---- the plugin is gone: nothing changes, and it says so ----
        const same = await run(`return JSON.stringify(HallControl.session().hall.results());`);
        // (not while the rally is open: the main process refuses it)
        await assert.rejects(run(`await api.pluginsStop('example.club-rally-rules');`), /Close the rally first/);
        await run(`window.qaNight=HallControl.session().hall.snapshot();await HallControl.close();
          await api.pluginsStop('example.club-rally-rules');await api.pluginsRemove('example.club-rally-rules',false);
          const x=${JSON.stringify({ wall: scene.wall, records: scene.records })};
          await HallControl.open({snapshot:qaNight,clock:HallRun.clock({wall:x.wall,us:1e6,rate:0}),sources:[],voice:false,records:x.records,store:HallStore.memory()});
          await RallyResults.open({page:'check'});`);
        await has('.rq-main', 'not on this computer');
        assert.equal(await run(`const h=HallControl.session();h.take(h.hall.recalculate({},h.ctx()));return JSON.stringify(h.hall.results());`), same, 'calculated again without the plugin: the same'); // prettier-ignore
        await shot('5-gone');
        // (the store of the app again, with the stored rally)
        await run(
          `await HallControl.close();const x=${JSON.stringify(scene)};await HallControl.open({snapshot:{...x.snapshot,wallAt0:x.wall-1000},clock:HallRun.clock({wall:x.wall,us:1e6,rate:0}),sources:[],voice:false,store:qaStore});await HallControl.close();state.tab='home';await render();await new Promise(r=>setTimeout(r,400));document.querySelector('#tabs [data-id=setup]').click();await new Promise(r=>setTimeout(r,800));`
        );
        await click('[data-do="sub"][data-id="rulebooks"]');
        await click(`[data-do="edit"][data-id="${book.id}"]`);
        await click('[data-do="group"][data-id="penalties"]');
        await has('dialog', 'This plugin is not on this computer. Its rules were kept with the rulebook');
        await run(`document.querySelector('dialog [data-in="penalties.plugin"]').scrollIntoView({block:'center'});`);
        await shot('6-rulebook-gone');
        assert.deepEqual(errors, [], 'no errors on the console');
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
