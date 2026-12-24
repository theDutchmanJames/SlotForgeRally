'use strict';
// The Layout Editor in the real app, by hand: dragging, resizing, snapping, a group, cancel, undo and redo, one undo step each; only what changed is drawn
// again, and a widget that was resized looks the same as one that is drawn new. On a layout of its own, in a temporary profile.
// Run with: npm run test:layout-gestures:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = require('./pictures.cjs').folder('layout-gestures');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/layout-gestures-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
setTimeout(() => app.exit(2), 300000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    try {
      win.setContentSize(1680, 1360);
      await run(`state.tab='custom';state.customSub='layouts';await render();`);
      const seen = await run(fs.readFileSync(path.join(__dirname, 'layout-gestures-checks.js'), 'utf8'));
      fs.writeFileSync(path.join(out, 'checks.json'), JSON.stringify(seen, null, 2));
      fs.writeFileSync(path.join(out, 'editor.png'), (await win.webContents.capturePage()).toPNG());
      assert.deepEqual(seen.failures, []);
      assert.ok(seen.checks > 80 && seen.coverage.length > 40, 'every widget was looked at');
      console.log(`LAYOUT GESTURES PASS: ${seen.checks} checks, ${seen.coverage.length} widgets`);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require('../../main/main.js');
