'use strict';
// Every page is opened and left again before the main process has answered: a page that fills itself or attaches its buttons after a wait must notice that
// it is no longer on the screen. The answers of the main process take 120 ms here; each page is left at once, during the first wait and during a later one,
// to Home and to the page itself (drawn again). No error may reach the page (an uncaught error, a promise nobody caught, or console.error).
// Run with: npm run test:leave-pages:electron [-- look] ("look" writes down every error and goes on)
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');
type Any = any; // what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const node = path.join(repo, 'tools', 'node-ts.cts'),
    data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'leave-'));
  const made = spawnSync(process.execPath, [node, path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'now'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const r = spawnSync(process.execPath, [node, '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 600000, env: { ...process.env, SF_LEAVE_DATA: data, SF_LEAVE_LOOK: process.argv[2] === 'look' ? '1' : '' } }); // prettier-ignore
  if (r.status === 0) require('./qa-completion.cts').complete();
  process.exit(r.status ?? 1);
}
const { app, dialog, ipcMain } = require('electron');
const data = process.env.SF_LEAVE_DATA!,
  look = !!process.env.SF_LEAVE_LOOK;
app.setPath('appData', data);
app.setPath('documents', path.join(data, 'documents'));
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => (console.error('Leave pages: too slow'), app.exit(2)), 580000);
let slow = 0;
const handle = ipcMain.handle.bind(ipcMain);
ipcMain.handle = (channel: string, f: Any) =>
  handle(channel, async (...a: Any[]) => {
    const r = await f(...a);
    if (slow) await wait(slow);
    return r;
  });
const errors: string[] = [];
let where = '',
  done = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('console-message', (e: Any) => {
    if (e.level === 'error') errors.push(`${where}: ${String(e.message).slice(0, 300)}`);
  });
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    try {
      await wait(1500);
      await run(`state.settings=await api.setSettings({setupGuide:'skipped'});
        addEventListener('error',e=>console.error('uncaught: '+(e.error?.stack||e.message)));
        addEventListener('unhandledrejection',e=>console.error('not caught: '+(e.reason?.stack||e.reason)));await render();`); // prettier-ignore
      // the pages: every entry in the side list of a tab, and the pages of Timing Hardware
      const RAIL = `[...document.querySelectorAll('#view .sub')].flatMap(x=>[...x.querySelectorAll('button')])`,
        pages: { name: string; open: string }[] = [];
      for (const tab of ['home', 'database', 'setup', 'custom', 'settings', 'rules']) {
        await run(`state.tab='${tab}';await render();`);
        await wait(400);
        const names: string[] = await run(`return ${RAIL}.map(b=>b.textContent.trim());`);
        pages.push({ name: tab, open: `state.tab='${tab}';render();` });
        names.forEach((n, i) => pages.push({ name: `${tab} / ${n}`, open: `${RAIL}[${i}].click();` }));
      }
      for (const hw of ['desk', 'devices', 'test', 'virtual', 'keys', 'forgotten', 'diag', 'trackmate', 'ds'])
        pages.push({ name: 'hardware / ' + hw, open: `state.tab='settings';state.settingsSub='hardware';state.hwSub='${hw}';render();` });
      console.log(`${pages.length} pages`);
      assert.ok(pages.length > 40, 'the pages are found');
      for (const p of pages) {
        where = p.name;
        const tab = p.name.split(' / ')[0];
        for (const [after, to] of [
          [0, 'home'],
          [60, 'home'],
          [180, 'home'],
          [60, 'rules'],
          [60, 'again']
        ] as [number, string][]) {
          // prettier-ignore
          slow = 0;
          if (p.open.includes('.click()')) {
            await run(`state.tab='${tab}';await render();`);
            const i = Number(p.open.match(/\[(\d+)\]\.click/)![1]);
            for (let n = 0; n < 60 && !(await run(`return !!${RAIL}[${i}];`)); n++) await wait(50);
          }
          slow = 120;
          await run(p.open + 'return 1;');
          if (after) await wait(after);
          await run(to === 'again' ? 'render();return 1;' : `state.tab='${to}';render();return 1;`);
          await wait(420);
        }
      }
      // a button that waits is pressed, and the page left before the answer
      dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
      for (const [name, open, press] of [
        ['Save diagnostics', `state.tab='settings';state.settingsSub='updates';`, `document.getElementById('diagsave').click();`],
        ['Pair a phone', `state.tab='settings';state.settingsSub='director';`, `document.getElementById('net-pairbtn').click();`],
        ['Rules as PDF', `state.settings.rules='Be fair';state.tab='rules';`, `document.getElementById('rules-pdf').click();`],
        ['Save a layout', `state.tab='custom';state.customSub='layouts';`, `editorSave();`]
      ]) {
        where = name;
        slow = 0;
        await run(open + 'await render();');
        await wait(500);
        if (name === 'Save a layout') {
          await run(`document.querySelector('#setupbox [data-edit]').click();`);
          for (let n = 0; n < 100 && !(await run(`return !!document.getElementById('e-msg');`)); n++) await wait(50);
          assert.ok(await run(`return !!document.getElementById('e-msg');`), 'the layout editor is open');
        }
        slow = 300;
        await run(press + 'return 1;');
        await wait(30);
        await run(`${name === 'Save a layout' ? 'editorLeave();' : ''}state.tab='home';render();return 1;`);
        await wait(1200);
      }
      where = 'the end';
      slow = 0;
      await wait(800);
      const list = [...new Set(errors)];
      for (const e of list) console.log(e);
      if (!look) assert.equal(list.length, 0, 'no page complains when it is left');
      console.log(look ? `LEAVE PAGES: ${list.length} errors written down` : 'LEAVE PAGES PASS');
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (error) {
      console.error(where, error);
      for (const e of errors) console.log(e);
      app.exit(1);
    }
  });
});
require('../../main/main');
export type {};
