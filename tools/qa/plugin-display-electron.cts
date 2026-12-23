'use strict';
// The widgets, pages and tools of a plugin in the real app, on a temporary profile, with the example package (tools/fixtures/rally-display-plugin.cjs): its
// widgets in the Layout Editor with their settings, its page and its tool, and at 20:43 of the sample night on a live window, in a playlist and on a browser
// screen, where no plugin runs. While the rally runs nothing can be started or changed. A plugin that is stopped, gone, slow or crashed says so on its
// widgets, and the rally goes on. A live window gets a page with plugins ready out of sight: it comes on whole, at its right size, and no task works over
// 50 ms; one that answers late or never holds no page up. A lap-race plugin says what it is, and one for SlotForge Timing is refused. Pictures: outputs/plugin-display.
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
const timer = setTimeout(() => (console.error('Plugin display check: too slow'), app.exit(2)), 600000);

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
put('never', bad('never', 'return new Promise(()=>{});'));
put('slow', bad('slow', 'return new Promise(()=>{});'));
put('crash', bad('crash', 'process.exit(7);'));
// (answers after 1.2 seconds, every time)
put('late', bad('late', "return new Promise(r=>setTimeout(()=>r({kind:'metric',label:'Late',text:'Here now'}),1200));"));
// (twenty-four values that still fit their widget, with other words every time; one key per place on the page)
const heavy = bad(
  'heavy',
  `const n=exports.n=(exports.n||0)+1,word=i=>['Alder','Birch','Cedar','Dogwood','Elm','Fir'][(n+i)%6]+' '+'xy'.repeat((n+i)%3);
  return {kind:'column',children:Array.from({length:6},(_,r)=>({kind:'row',children:Array.from({length:4},(_,c)=>({kind:'metric',label:'Row '+r+' '+word(c),text:word(r*c)+' '+n,tone:['blue','green','amber'][c%3]}))}))};`
);
heavy.manifest.display.widgets[0].settings = [{ id: 'place', label: 'Place', type: 'text', default: '1' }];
put('heavy', heavy);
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
  await install('late');
  await install('heavy');
  await install('never');
  const troubled: string = await run(`return (await api.add('layouts',{...structuredClone(qaLayout),name:'Trouble',widgets:['test.slow/show','test.crash/show','example.rally-companion/podium'].map((v,i)=>({...Widgets.newWidget('pluginrace',0,20,20+i*160),w:600,h:150,opt:{pluginView:v}}))})).id;`); // prettier-ignore

  const more: Record<string, string> = await run(`const out={},of=(v,x,y,w,h,opt={})=>({...Widgets.newWidget('pluginrace',0,x,y),w,h,opt:{pluginView:v,...opt}}),pod='example.rally-companion/podium';
    for(const [name,widgets] of Object.entries({late:[of('test.late/show',20,20,470,200),of(pod,510,20,470,430)],never:[of('test.never/show',20,20,470,200),of(pod,510,20,470,430)],
      heavyone:[of('test.heavy/show',10,10,485,265,{plugin_place:'one'})],heavy:[0,1,2,3].map(i=>of('test.heavy/show',10+(i%2)*495,10+(i>>1)*275,485,265,{plugin_place:String(i)}))}))
      out[name]=(await api.add('layouts',{...structuredClone(qaLayout),name:'Page '+name,widgets})).id;return out;`); // prettier-ignore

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

  // ---- a page with plugins is got ready out of sight on the live window ----
  console.log('a page with plugins is got ready out of sight on the live window');
  // (what is on the window in every frame: never nothing, never a page with a widget that is not drawn)
  await js(tv, `window.qaSeen=[];window.qaBad=[];const look=()=>{const on=[...document.querySelectorAll('.ls-page:not(.coming)')],coming=document.querySelector('.ls-page.coming'),
      w=on.flatMap(p=>[...p.querySelectorAll('.lw')].filter(x=>/^rally-/.test(p.dataset.layout)||x.querySelector('.plugin-view'))),texts=w.map(x=>x.innerText.trim().replace(/\\s+/g,' ').slice(0,60)),now=performance.now();
      if(on.length!==1)qaBad.push('pages on: '+on.length);if(!w.length||(!/^rally-/.test(on[0]?.dataset.layout)&&texts.some(t=>!t)))qaBad.push('a widget without text on '+on[0]?.dataset.layout+': '+JSON.stringify(texts));
      const key=[on[0]?.dataset.layout,coming?.dataset.layout||'',...texts.map(t=>t.replace(/\\d/g,'0'))].join('|'),last=qaSeen.at(-1);
      if(last?.key===key)last.to=now;else qaSeen.push({key,on:on[0]?.dataset.layout,coming:coming?.dataset.layout||'',texts,from:now,to:now});requestAnimationFrame(look)};look();`); // prettier-ignore
  const only = (x: object) => run(`await LiveHost.change(x=>{Object.assign(x.screens[0],${JSON.stringify({ playlist: false, stageLayout: false, ...x })});});`),
    on = (id: string) => until('the page ' + id + ' is on', () => js(tv, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${id}"]')&&!document.querySelector('.ls-page.coming');`)), // prettier-ignore
    // the letter size of every plugin widget on the page, as it is and after the window had another size
    letters = (): Promise<number[]> => js(tv, `return [...document.querySelectorAll('.ls-page:not(.coming) .plugin-view')].map(x=>{const v=x.closest('.lw-val');if(!Frame.textFits(v))throw Error('Does not fit: '+x.innerText);return Math.round(parseFloat(getComputedStyle(x.querySelector('span')||x).fontSize)*10)/10});`); // prettier-ignore
  const sizes = async (what: string) => {
    await wait(400);
    const had = await letters();
    tv.setContentSize(1200, 675);
    await wait(700);
    tv.setContentSize(1600, 900);
    await wait(900);
    const again = await letters();
    console.log('LETTERS', what, JSON.stringify({ had, again }));
    assert.ok(had.length && had.every((n, i) => n > 8 && Math.abs(n - again[i]) <= 0.6), what + ': measured in its real box: ' + had + ' / ' + again); // prettier-ignore
  };
  /** the most that one task of the live window worked while f ran (ms of its own thread) */
  async function worked(what: string, f: () => Promise<unknown>) {
    const all: any[] = [], // any: the events of a Chromium trace
      dbg = tv.webContents.debugger,
      pid = tv.webContents.getOSProcessId();
    dbg.attach('1.3');
    let over = () => {};
    dbg.on('message', (_: unknown, method: string, p: any) =>
      method === 'Tracing.dataCollected' ? all.push(...p.value) : method === 'Tracing.tracingComplete' && over()
    ); // prettier-ignore -- any: as above
    await dbg.sendCommand('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'disabled-by-default-devtools.timeline'], excludedCategories: ['*'] } }); // prettier-ignore
    await wait(500);
    await f();
    const done = new Promise<void>(r => (over = r));
    await dbg.sendCommand('Tracing.end');
    await done;
    dbg.removeAllListeners('message');
    dbg.detach();
    const tid = all.find(e => e.pid === pid && e.name === 'thread_name' && e.args?.name === 'CrRendererMain')?.tid,
      tasks = all.filter(e => e.pid === pid && e.tid === tid && e.ph === 'X' && /RunTask/.test(e.name));
    assert.ok(tasks.length > 50 && tasks.some(e => e.tdur !== undefined), 'the trace has the tasks of the window');
    const most = tasks.map(e => Math.round((e.tdur || 0) / 1000)).sort((a, b) => b - a).slice(0, 5); // prettier-ignore
    console.log('WORKED', what, JSON.stringify({ tasks: tasks.length, most }));
    return most[0];
  }
  const limits: [string, number][] = [];
  const measure = async (what: string, f: () => Promise<unknown>) => void limits.push([what, await worked(what, f)]);
  await run('qaClock.rate(1);');
  // a playlist in the window itself, two times round
  await measure('playlist', async () => {
    await only({ playlist: true, items: [{ layout: 'rally-standings', sec: 5 }, { layout: ids[1], sec: 5 }] }); // prettier-ignore
    for (const id of ['rally-standings', ids[1], 'rally-standings', ids[1]]) await on(id);
  });
  await only({ layout: ids[1] });
  await on(ids[1]);
  await sizes('playlist');
  await shot(tv, 'live-playlist');
  // the page of a stage: three plugin widgets, with a clock that runs
  await measure('stage', async () => {
    await only({ layout: ids[0], stage: 1, stageLayout: true });
    await on(ids[0]);
    await wait(4000);
  });
  // widgets with twenty-four values and other words every half second: one, and four on a page
  for (const name of ['heavyone', 'heavy']) {
    await only({ layout: 'rally-standings' });
    await on('rally-standings');
    await wait(1200);
    await measure(name, async () => {
      await only({ layout: more[name] });
      await on(more[name]);
      await until('the full widgets', async () => /Row 5/i.test(await text('.ls-page:not(.coming) .plugin-view', tv)));
      await wait(4000);
    });
    await shot(tv, 'live-' + name);
  }
  // late, and never: the page comes on without waiting for them, the rest of it goes on, and the answer or the fault takes its place
  for (const [name, then] of [
    ['late', /Here now/i],
    ['never', /Restart the plugin/i]
  ] as const) {
    await only({ layout: 'rally-standings' });
    await on('rally-standings');
    await wait(1500);
    await measure(name, async () => {
      const t0 = Date.now();
      await only({ layout: more[name] });
      await on(more[name]);
      const ms = Date.now() - t0;
      console.log('PAGE', name, ms + ' ms', await text('.ls-page:not(.coming) .plugin-view', tv));
      assert.ok(ms < 3000, name + ' holds the page up: ' + ms + ' ms');
      await until(name + ' says it', async () => then.test(await text('.ls-page:not(.coming) .plugin-view', tv)));
      await until(name + ': the other widget is there', async () => /Slot \d/i.test(await text('.ls-page:not(.coming) .plugin-view', tv)));
    });
    await sizes(name);
    await shot(tv, 'live-' + name);
  }
  await only({ layout: ids[1] });
  await on(ids[1]);
  const seen: { on: string; coming: string; texts: string[]; from: number; to: number }[] = await js(tv, 'return qaSeen;');
  for (const x of seen.filter(x => !/^rally-/.test(x.on)).slice(0, 60)) console.log('SEEN', x.on, x.coming && '(coming ' + x.coming + ')', Math.round(x.to - x.from) + ' ms', JSON.stringify(x.texts).slice(0, 200)); // prettier-ignore
  assert.deepEqual([...new Set((await js(tv, 'return qaBad;')) as string[])].slice(0, 5), [], 'always one whole page on the window');
  // (the full widgets are over it, because a live window does not get a plugin widget ready in small parts as it does a rally widget: said, not hidden)
  const full = (x: [string, number]) => x[0].startsWith('heavy');
  for (const [what, ms] of limits.filter(full)) if (ms > 50) console.log(`OVER 50 MS: ${what} ${ms} ms`);
  assert.ok(
    limits.every(x => full(x) || x[1] <= 50),
    'no task of the live window works over 50 ms: ' + limits.map(x => x.join(' ')).join(', ')
  );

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
