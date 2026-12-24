'use strict';
// A layout of a lap race in the real app, on a temporary profile: in the Layout Editor a widget that a rally does not have is a box with its name and "not in
// Rally", saving keeps it, Delete takes it out; on a screen it shows nothing.  npm run test:old-widgets:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'oldw-')),
  wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
  errors: string[] = [];
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const timer = setTimeout(() => (console.error('Old widgets check: too slow'), app.exit(2)), 240000);
let begun = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(e.message || '');
  });
  win.webContents.on('did-finish-load', () => {
    if (begun || !win.webContents.getURL().endsWith('index.html')) return;
    begun = true;
    check(win).then(
      () => (clearTimeout(timer), console.log('Old widgets check passed'), require('./qa-completion.cts').complete(), app.exit(0)),
      error => (console.error(error, errors.slice(0, 5)), app.exit(1))
    );
  });
});
async function check(win: Electron.BrowserWindow) {
  const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`),
    types = () => run(`return (await api.list('layouts')).find(l=>l.id===window.oldId).widgets.map(w=>w.type);`),
    open = async () => {
      await run(`state.editing=null;state.tab='custom';state.customSub='layouts';await render();`);
      await wait(500);
      await run(`document.querySelector('#view [data-edit="'+window.oldId+'"]').click();`);
      await wait(900);
    };
  await wait(2500);
  win.setContentSize(1600, 1000);
  await run(`await api.setSettings({setupGuide:'skipped'});
    const put=(type,x,y)=>({...Widgets.newWidget(type,0,0,0),x,y});
    const row=await api.add('layouts',{name:'Old night',note:'',ratioW:16,ratioH:9,widgets:[put('laptime',20,20),put('fuel',400,20),put('fuel',400,300),{type:'from-another-version',x:0,y:0,w:50,h:50}],guides:{v:[],h:[]},laneColors:[]});
    window.oldId=row.id;`);
  await open();
  const boxes = () =>
    run(`return [...document.querySelectorAll('#canvas .lw-gone')].map(b=>[b.textContent,b.getBoundingClientRect().width>20]);`);
  const name = await run(`return Widgets.def('fuel').label;`);
  assert.deepEqual(await boxes(), [[name + 'not in Rally', true], [name + 'not in Rally', true]]); // prettier-ignore
  fs.writeFileSync(
    path.join(require('./pictures.cjs').folder('old-widgets'), 'old-widgets.png'),
    (await win.webContents.capturePage()).toPNG()
  );
  await run(`await editorSave();`);
  assert.deepEqual(await types(), ['laptime', 'fuel', 'fuel', 'from-another-version'], 'opening and saving keeps all');
  // taken out by hand, as any widget
  await run(
    `state.editing.sel=[state.editing.draft.widgets[2]];document.dispatchEvent(new KeyboardEvent('keydown',{key:'Delete',bubbles:true}));`
  );
  await wait(300);
  assert.equal((await boxes()).length, 1);
  await run(`await editorSave();`);
  assert.deepEqual(await types(), ['laptime', 'fuel', 'from-another-version']);
  await open();
  assert.equal((await boxes()).length, 1, 'opened again');
  // a screen (the live windows, the phones and Hall Control draw a layout with this)
  const shown =
    await run(`const l=(await api.list('layouts')).find(x=>x.id===window.oldId),c=document.createElement('div');c.className='canvas live';document.body.append(c);
    const n=LiveCanvas.build(c,l,8,{maxH:0});return [...n].map(x=>[x.w.type,x.el.getBoundingClientRect().width>0]);`);
  assert.deepEqual(shown, [['laptime', true]], 'nothing at all of a widget that is not in Rally');
  assert.deepEqual(errors, [], 'no errors on the console');
}
require('../../app/main/main.js');
