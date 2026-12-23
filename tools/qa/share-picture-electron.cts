'use strict';
// The pictures and PDFs that are shared (png:export, pdf:export) in the real app: the first of a session, one after the other, and four at once with a busy
// page beside them. Each is a file of its own, whole, and no temporary page stays. Run with: npm run test:share-picture:electron
const { app, dialog } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  data = (fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true }), fs.mkdtempSync(path.join(repo, '.tmp-test', 'share-')));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
fs.mkdirSync(path.join(data, 'temp'));
app.setPath('temp', path.join(data, 'temp'));
app.disableHardwareAcceleration();
let saved = 0,
  started = false;
dialog.showSaveDialog = async (_: unknown, o: Electron.SaveDialogOptions) => ({
  canceled: false,
  filePath: path.join(data, `${++saved}${path.extname(String(o.defaultPath))}`)
});
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 170000);
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('did-finish-load', async () => {
    if (started || !win.webContents.getURL().endsWith('index.html')) return;
    started = true;
    try {
      const n = await win.webContents.executeJavaScript(`(async()=>{
        const page=SetupGuide.ticketPage('<div class="wz-tk"><b>42.61</b></div>');
        const one=async kind=>{const r=await (kind==='pdf'?api.exportPdf:api.exportPng)(page,'x.'+kind);if(!r.saved)throw Error('Not saved: '+kind);return 1;};
        let n=await one('png');
        for(let i=0;i<8;i++)n+=await one(i%2?'pdf':'png');
        let busy=true;const spin=()=>{if(!busy)return;for(const e=performance.now()+60;performance.now()<e;);setTimeout(spin,5);};spin();
        for(let i=0;i<10;i++)n+=(await Promise.all(['png','png','pdf','pdf'].map(one))).length;
        busy=false;return n;})()`);
      const files = fs.readdirSync(data).filter((x: string) => /^\d+\.(png|pdf)$/.test(x));
      assert.deepEqual([n, files.length], [49, 49]);
      for (const f of files)
        assert.match(fs.readFileSync(path.join(data, f)).toString('latin1', 0, 5), f.endsWith('png') ? /^.PNG/ : /^%PDF-/, f);
      assert.deepEqual(
        fs.readdirSync(path.join(data, 'temp')).filter((x: string) => /^slotforge-/.test(x)),
        [],
        'no temporary page stays'
      );
      console.log('SHARE PICTURE PASS');
      clearTimeout(timer);
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require('../../main');
