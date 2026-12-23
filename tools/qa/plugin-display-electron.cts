'use strict';
// The widgets, pages and tools of a plugin in the real app, on a temporary profile, with the example package (tools/fixtures/rally-display-plugin.cjs): its
// widgets in the Layout Editor with their settings, its page and its tool, and at 20:43 of the sample night on a live window, in a playlist and on a browser
// screen, where no plugin runs. While the rally runs nothing can be started or changed. A plugin that is stopped, gone, slow or crashed says so on its
// widgets, and the rally goes on. A lap-race plugin says what it is, and one for SlotForge Timing is refused. Pictures: outputs/plugin-display.
// Run with: npm run test:plugins:display:electron
const { app, dialog, BrowserWindow, screen } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Scene = require('./fixtures/hall-scene.cts'),
  { make } = require('../fixtures/rally-display-plugin.cjs'),
  oldPack = require('../fixtures/display-plugin.cjs').make();
const repo = path.resolve(__dirname, '../..'),
  out = path.resolve(repo, '../outputs/plugin-display'),
  PORT = Number(process.env.QA_PORT) || 18795;
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'plugin-display-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Plugin display check: too slow'), app.exit(2)), 420000);

// ---- the packages: the example, a lap-race one, one for Timing, and one with a widget that hangs and one that crashes ----
const files: Record<string, string> = {},
  put = (name: string, pack: unknown) => {
    files[name] = path.join(out, name + '.slotforge-plugin');
    fs.writeFileSync(files[name], JSON.stringify(pack, null, 2));
  };
const bad = (id: string, body: string) => {
  const p = make();
  Object.assign(p.manifest, { id: 'test.' + id, name: id, display: { api: 2, widgets: [{ id: 'show', label: id, scope: 'rally' }], pages: [], tools: [] } }); // prettier-ignore
  p.files['main.cjs'] = Buffer.from(`exports.widgets={show:()=>{${body}}};`).toString('base64');
  return p;
};
const timing = structuredClone(oldPack);
timing.manifest.id = 'example.timing-only';
timing.manifest.minAppVersion = '1.99.0';
put('rally-companion', make());
put('lap-race', oldPack);
put('for-timing', timing);
put('slow', bad('slow', 'return new Promise(()=>{});'));
put('crash', bad('crash', 'process.exit(7);'));
let chosen = '';
dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [files[chosen]] })) as unknown as typeof dialog.showOpenDialog;

// ---- a second monitor, and a server that only this computer reaches ----
const display = (id: number, x: number, internal = false) => ({ id, label: internal ? 'Laptop' : 'TV', internal, scaleFactor: 1, bounds: { x, y: 0, width: 1920, height: 1080 }, workArea: { x, y: 0, width: 1920, height: 1080 } }); // prettier-ignore
const monitors = [display(1, 0, true), display(2, 1920)];
const net = require(path.join(repo, 'app', 'server.js')),
  create = net.createServer;
net.createServer = (o: object) => {
  const s = create(o),
    listen = s.listen;
  s.listen = (port: number) => listen(port, '127.0.0.1');
  return s;
};
app.whenReady().then(() => {
  screen.getAllDisplays = () => monitors as any; // any: made-up monitors, with the fields the app reads
  screen.getPrimaryDisplay = () => monitors[0] as any; // any: as above
  screen.getDisplayMatching = () => monitors[0] as any; // any: as above
});

const errors: string[] = [],
  live = new Map<string, Electron.BrowserWindow>();
let main: Electron.BrowserWindow | null = null;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.setFullScreen = () => {};
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(`${win.webContents.getURL().split('#')[1] || 'main'}: ${e.message}`);
  });
  win.webContents.on('did-finish-load', () => {
    const url = win.webContents.getURL(),
      id = /#live=(\w+)$/.exec(url)?.[1];
    if (id && url.startsWith('file:')) live.set(id, win);
    if (!main && url.endsWith('index.html')) {
      main = win;
      go(win).then(
        () => (clearTimeout(timer), console.log('PLUGIN DISPLAY ELECTRON PASSED: ' + out), app.exit(0)),
        async error => {
          console.error(error, errors.slice(0, 8));
          await shot(win, 'failure').catch(() => {});
          app.exit(1);
        }
      );
    }
  });
});
const js = (win: Electron.BrowserWindow, code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
async function shot(win: Electron.BrowserWindow, name: string) {
  await wait(250);
  fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
}
async function until(what: string, f: () => Promise<unknown> | unknown, ms = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await f()) return;
    await wait(80);
  }
  throw Error('Timed out: ' + what);
}

async function go(win: Electron.BrowserWindow) {
  const run = (code: string) => js(win, code),
    text = (sel: string, w = win): Promise<string> => js(w, `return [...document.querySelectorAll(${JSON.stringify(sel)})].map(x=>x.innerText).join(' ').replace(/\\s+/g,' ');`), // prettier-ignore
    says = (sel: string, ...words: string[]) => until(`${sel} says ${words.join(', ')}`, async () => { const t = await text(sel); return words.every(x => t.toLowerCase().includes(x.toLowerCase())); }); // prettier-ignore
  const install = async (name: string, start = true) => {
    chosen = name;
    await run(`const p=await api.pluginsOpen();await api.pluginsInstall();${start ? 'await api.pluginsStart(p.manifest.id,p.digest,true);' : ''}await PluginDisplayClient.refresh();`); // prettier-ignore
  };
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
  await wait(1200);
  win.setMinimumSize(0, 0);
  win.setContentSize(1600, 1000);
  await run(`Dialog.confirm=async()=>true;window.said=[];Dialog.alert=async t=>{said.push(String(t));};`);

  // ---- a plugin for SlotForge Timing is refused, with the message it always had ----
  console.log('a plugin for SlotForge Timing is refused, with the message it always had');
  chosen = 'for-timing';
  await assert.rejects(run('await api.pluginsOpen();'), /Plugin is incompatible with this SlotForge version\./);

  // ---- the Layout Editor: both widgets on the sample rally, with their settings ----
  console.log('the Layout Editor: both widgets on the sample rally, with their settings');
  await install('rally-companion');
  await install('lap-race');
  await run(`const of=(type,item,x,y,w,h,opt={})=>({...Widgets.newWidget(type,0,x,y),w,h,opt:{pluginView:item,...opt}});
    window.qaLayout={...structuredClone(RallyLayouts.get('rally-stage-side')),id:undefined,ready:undefined,name:'Plugin widgets',ratioW:16,ratioH:9,widgets:[
      of('pluginlane','example.rally-companion/target',20,20,470,250,{plugin_heading:'Par'}),of('pluginrace','example.rally-companion/podium',510,20,470,430),of('pluginlane','example.race-display/pace',20,290,470,160)]};
    state.tab='custom';state.customSub='layouts';state.sideOpen=new Set(['opts']);
    state.editing={id:null,draft:qaLayout,sel:[qaLayout.widgets[0]],snap:false,dirty:true,drivers:[],cars:[],teams:[],customWidgets:[],imageSets:[],rowDesigns:[],chartDesigns:[]};await render();`);
  await says('#canvas', 'Par', 'Target', 'Provisional', 'made for a lap race');
  await run(
    `const el=document.querySelector('[data-opt=plugin_sec_per_m]');if(!el)throw Error('No control for the target');el.value=4;for(const k of ['input','change'])el.dispatchEvent(new Event(k,{bubbles:true}));`
  );
  await until('the setting reaches the plugin', async () => (await run('return qaLayout.widgets[0].opt.plugin_sec_per_m;')) === 4);
  await wait(1200);
  for (const theme of ['dark', 'light']) {
    await run(`state.settings.theme='${theme}';applyTheme();fitEditorWidgets();`);
    await wait(300);
    assert.ok(await run(`return [...document.querySelectorAll('#canvas .lw-val')].every(v=>Frame.textFits(v));`), 'the texts fit');
    await shot(win, 'editor-' + theme);
  }
  await run(`state.settings.theme='dark';applyTheme();`);
  const ids: string[] = await run(`const a=await api.add('layouts',qaLayout),b=await api.add('layouts',{...structuredClone(qaLayout),name:'Only the podium',widgets:[qaLayout.widgets[1]]});
    if((await api.list('layouts')).find(l=>l.id===a.id).widgets[0].opt.plugin_sec_per_m!==4)throw Error('The setting is not saved');await LiveShow.load();state.editing=null;return [a.id,b.id];`); // prettier-ignore

  // ---- the page and the tool, with the sample rally ----
  console.log('the page and the tool, with the sample rally');
  await run(`state.customSub='pluginpages';await render();`);
  await says('.pd-page-output', 'sample data', 'First split');
  for (const [w, theme] of [
    [1600, 'dark'],
    [900, 'light']
  ] as const) {
    win.setContentSize(w, 1000);
    await run(`state.settings.theme='${theme}';applyTheme();`);
    await shot(win, `page-${w}-${theme}`);
    assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), 'the page is not wider than the window');
  }
  win.setContentSize(1600, 1000);
  await run(
    `state.settings.theme='dark';applyTheme();[...document.querySelectorAll('[data-page]')].find(b=>b.innerText.includes('Duration')).click();document.querySelector('[data-run]').click();`
  );
  await says('.pd-page-output', 'minutes');
  await shot(win, 'tool');
  await run(`state.tab='settings';state.settingsSub='plugins';await render();`);
  await says('#settingsbox', 'Rally Companion');
  await shot(win, 'app-settings');

  // ---- a widget that hangs and one that crashes are ready to be shown while the rally runs ----
  console.log('a widget that hangs and one that crashes are ready to be shown while the rally runs');
  await install('slow');
  await install('crash');
  const troubled: string = await run(`return (await api.add('layouts',{...structuredClone(qaLayout),name:'Trouble',widgets:['test.slow/show','test.crash/show','example.rally-companion/podium'].map((v,i)=>({...Widgets.newWidget('pluginrace',0,20,20+i*160),w:600,h:150,opt:{pluginView:v}}))})).id;`); // prettier-ignore

  // ---- 20:43 of the sample night: nothing can be started or changed now ----
  console.log('20:43 of the sample night: nothing can be started or changed now');
  await run(Scene.openScene(Scene.at2043()));
  await until('the rally is open', () => run('return !!LiveHost.frame();'));
  // (the main process refuses it too, from the branch that has rally-guard.ts on)
  if (fs.existsSync(path.join(repo, 'rally-guard.ts'))) {
    await assert.rejects(run(`await api.pluginDisplayTool({plugin:'example.rally-companion',item:'duration',settings:{}});`), /Close the rally first/); // prettier-ignore
    await assert.rejects(run(`await api.pluginsStop('example.rally-companion');`), /Close the rally first/);
  }
  await run(`state.tab='custom';state.customSub='pluginpages';await render();`);
  await until('the page shows the rally', async () => /19 of 22 runs/.test(await text('.pd-page-output')) && !/sample/i.test(await text('.pd-page-output'))); // prettier-ignore

  await run(`[...document.querySelectorAll('[data-page]')].find(b=>b.innerText.includes('Duration')).click();`);
  assert.ok(await run(`return document.querySelector('[data-run]').disabled;`), 'no tool while a rally is open');

  // ---- a live window with a stage, a playlist whose second layout has the plugin, and a browser screen ----
  console.log('a live window with a stage, a playlist whose second layout has the plugin, and a browser screen');
  await run(`state.settings=await api.setSettings({netPassword:'2580',netPort:${PORT},netOn:true});await LiveHost.readNetwork();await LiveShow.load();
    await LiveHost.change(x=>{const monitor=ScreenSet.monitorOf(LiveHost.state().displays[1]);
      x.screens.push(ScreenSet.make({others:[],monitor,layout:'${ids[0]}',stage:1,stageLayout:true}));
      x.screens.push(ScreenSet.make({others:x.screens,kind:'browser',playlist:true,items:[{layout:'rally-standings',sec:5},{layout:'${ids[1]}',sec:5}]}));x.screens.forEach(s=>s.on=true);});`);
  const [first, second]: string[] = await run('return LiveHost.set().screens.map(s=>s.id);');
  await until('the live window', () => live.has(first));
  const tv = live.get(first)!;
  tv.setContentSize(1600, 900);
  await until('the plugin on the live window', async () => /Par · /i.test(await text('.canvas', tv)) && /Provisional/i.test(await text('.canvas', tv))); // prettier-ignore
  assert.match(await text('.canvas', tv), /MILA BOS|Mila Bos/i, 'the car on the stage of this screen');
  assert.match(await text('.canvas', tv), /made for a lap race/);
  await shot(tv, 'live-window');
  await assert.rejects(js(tv, 'await api.pluginDisplayCatalog();'), /main app window/, 'a live window asks no plugin');
  const web = new BrowserWindow({ show: false, width: 1280, height: 720, webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'plugin-web' } }); // prettier-ignore
  await web.loadURL(await run(`return 'http://127.0.0.1:${PORT}/#live=${second}';`));
  await until('the plugin in the playlist of a browser screen', async () => /Slot \d/i.test(await text('.plugin-view', web)));
  assert.equal(await js(web, 'return typeof api.pluginDisplayRender;'), 'undefined', 'and it cannot ask a plugin itself');
  await shot(web, 'browser-screen');
  const keys: string[] = await run('return Object.keys(LiveHost.frame().plugins);');
  assert.equal(keys.length, 3, 'asked once for every widget and stage on the screens: ' + keys);

  // ---- slow and crashed: their widgets say it, the rest goes on ----
  console.log('slow and crashed: their widgets say it, the rest goes on');
  await run(`await LiveHost.change(x=>{x.screens[0].layout='${troubled}';});window.qaRev=LiveHost.frame().rev;`);
  await until('what is wrong is on the widgets', async () => {
    const t = await text('.canvas', tv);
    return /timed out|not running/i.test(t) && /Provisional/i.test(t);
  });
  await shot(tv, 'live-window-trouble');
  await run('qaClock.rate(1);');
  await until('the frame goes on', () => run('return LiveHost.frame().rev>qaRev;'));
  assert.equal(await run(`return HallControl.session().hall.results().length>70;`), true);
  web.destroy();

  // ---- closed: the plugin stopped, then gone ----
  console.log('closed: the plugin stopped, then gone');
  await run(`await LiveHost.change(x=>{x.screens.length=0;});await HallControl.close();`);
  assert.deepEqual(errors.filter(e => !/ERR_CONNECTION|Failed to load resource/.test(e)), []); // prettier-ignore
}
require(path.join(repo, 'app', 'main.js'));
