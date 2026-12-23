'use strict';
// The real app beside the approved mockups: Home at 1600 and 900 px, dark and light (each work package adds its screens), with the sample rally in it, and a
// stage run saved through the app's own save path and read back. Everything on a temporary profile. Run with: npm run test:shots:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = path.resolve(repo, '../outputs/rally-qa/shots');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'shots-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => app.exit(2), 90000);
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
    try {
      await wait(800);
      win.setMinimumSize(0, 0);
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`await api.setSettings({theme:'${theme}'});state.settings.theme='${theme}';applyTheme();`);
          await wait(500);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `Home is wider than ${width} px`);
          fs.writeFileSync(path.join(out, `home-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      assert.equal(await run('return document.title;'), 'SlotForge Rally');
      assert.equal(path.basename(app.getPath('userData')), 'slotforge-rally');
      const saved = await run(
        `const row = (await api.rallyRun('winter-3', 'e7@2')).run, was = (await api.rallyStandingsInput('winter-3')).runs.length;
         const save = await api.rallyRunSave({ saveKey: 'shots-1', eventId: 'winter-3', run: { ...row, note: 'QA smoke' } }), back = await api.rallyRun('winter-3', 'e7@2');
         return { save, back: back.run.note, us: back.run.attempts.at(-1).timing.measuredUs, first: row.attempts.at(-1).timing.measuredUs, was, now: (await api.rallyStandingsInput('winter-3')).runs.length };`
      );
      assert.equal(saved.save.ok, true, JSON.stringify(saved.save));
      assert.equal(saved.back, 'QA smoke', 'the saved run is read back');
      assert.ok(saved.us > 0 && saved.us === saved.first, 'with its time');
      assert.ok(saved.was > 0 && saved.now === saved.was, 'and it is still one run');
      assert.deepEqual(errors, [], 'no errors on the console');
      console.log('SHOTS AND SAVE PASS: ' + out);
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (error) {
      console.error(error, errors);
      app.exit(1);
    }
  });
});
require('./fixtures/load-rally.cts')
  .load(path.join(data, 'slotforge-rally'), 'now')
  .then(
    () => require(path.join(repo, 'main')),
    (error: Error) => {
      console.error(error);
      app.exit(1);
    }
  );
