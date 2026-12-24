'use strict';
// The live screens in the real app, on a temporary profile, at 20:43 of the sample night: the Live Screens page and the network page beside the approved
// mockup (1600 and 900 px, dark and light), three live windows with their own layout and stage, the phone pages over HTTP at 375 px, a playlist, a finish
// that jumps in, a monitor that goes and comes back, the Director's password, and the load of five running stages with three windows and seven phones.
// The monitors are made up (three, as in the mockup), full screen is only noted, every window stays off the desktop, and the server is on 127.0.0.1 only.
// Run with: npm run test:live-screens:electron [shots]
const { app, BrowserWindow, screen } = require('electron'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Scene = require('./fixtures/hall-scene.cts'),
  { AWARDS: Awards } = require('./fixtures/results-scene.cts');
const repo = path.resolve(__dirname, '../..'),
  built = path.join(repo, 'app'),
  out = require('./pictures.cjs').folder('live-screens'),
  only = process.argv.includes('shots'),
  PORT = Number(process.env.QA_PORT) || 18787; // (two of these runs at once need a port each)
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'live-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
// (where it is: printed with the time, and named when something does not answer)
const T0 = Date.now(),
  clock = () => `${Math.floor((Date.now() - T0) / 60000)}:${String(Math.floor((Date.now() - T0) / 1000) % 60).padStart(2, '0')}`;
let step = 'start';
const at = (name: string) => console.log(`[${clock()}] ${(step = name)}`);
const timer = setTimeout(() => (console.error('Live screens check: too slow, at: ' + step), app.exit(2)), 1500000);
// Every wait has an end. A page that does not answer is looked at from outside: its process works (the page is busy), or it does not (an answer is lost).
async function limited<T>(what: string, p: Promise<T>, ms = 60000, win?: Electron.BrowserWindow): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  const late = new Promise<'late'>(r => (t = setTimeout(() => r('late'), ms))),
    got = await Promise.race([p.then(value => ({ value })), late]);
  clearTimeout(t);
  if (got !== 'late') return got.value;
  const c = win && !win.isDestroyed() ? win.webContents : null,
    pid = c?.getOSProcessId(),
    cpu = () => app.getAppMetrics().find((m: Electron.ProcessMetric) => m.pid === pid)?.cpu.percentCPUUsage;
  cpu();
  await wait(2000);
  throw new Error(
    `No answer in ${ms / 1000} s: ${what} (step: ${step}; ${c ? `page ${c.getURL().split('/').pop()}, loading ${c.isLoading()}, crashed ${c.isCrashed()}, processor ${cpu()} %` : 'no page'})`
  );
}

// ---- the monitors of the sample night, the network address, and a server that only this computer reaches ----
const display = (id: number, label: string, x: number, w: number, h: number, internal = false) => ({ id, label, internal, scaleFactor: 1, bounds: { x, y: 0, width: w, height: h }, workArea: { x, y: 0, width: w, height: h } }); // prettier-ignore
const LAPTOP = display(1, 'Laptop', 0, 1920, 1080, true),
  TV = display(2, 'Samsung TV', 1920, 3840, 2160),
  DELL = display(3, 'Dell 24″', 5760, 1920, 1080);
let monitors = [LAPTOP, TV, DELL];
os.networkInterfaces = () => ({ wifi: [{ family: 'IPv4', internal: false, address: '192.168.1.20' }] });
const net = require(path.join(built, 'main/server.js')),
  create = net.createServer;
net.createServer = (o: object) => {
  const s = create(o),
    listen = s.listen;
  s.listen = (port: number) => listen(port, '127.0.0.1');
  return s;
};
app.whenReady().then(() => {
  screen.getAllDisplays = () => monitors as any; // any: made-up monitors, with the fields the app reads
  screen.getPrimaryDisplay = () => LAPTOP as any; // any: as above
  screen.getDisplayMatching = () => LAPTOP as any; // any: as above
});
const plug = (list: typeof monitors) => {
  monitors = list;
  (screen as unknown as NodeJS.EventEmitter).emit(list.length < 3 ? 'display-removed' : 'display-added', {}, {});
};

const errors: string[] = [],
  live = new Map<string, Electron.BrowserWindow>(), // the live windows by the id of their screen
  labels: string[] = [];
let main: Electron.BrowserWindow | null = null;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  let full = false;
  win.setFullScreen = (on: boolean) => void (full = on);
  win.isFullScreen = () => full;
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(`${win.webContents.getURL().split('#')[1] || 'main'}: ${e.message}`);
  });
  win.webContents.on('did-finish-load', () => {
    const url = win.webContents.getURL(),
      id = /#live=(\w+)$/.exec(url)?.[1];
    if (id && url.startsWith('file:')) live.set(id, win);
    if (url.startsWith('data:')) labels.push(decodeURIComponent(url));
    if (!main && url.endsWith('index.html')) {
      main = win;
      go(win).then(
        () => (clearTimeout(timer), require('./qa-completion.cts').complete(), app.exit(0)),
        error => (console.error(error, errors.slice(0, 8)), app.exit(1))
      );
    }
  });
});

const js = (win: Electron.BrowserWindow, code: string) => limited(code.replace(/\s+/g, ' ').slice(0, 120), win.webContents.executeJavaScript(`(async()=>{${code}})()`), 120000, win); // prettier-ignore
// a page that is loaded again: nothing is asked of it before it is there (a question to the page that goes can stay without an answer)
const reload = (win: Electron.BrowserWindow) => {
  const there = new Promise<void>(r => win.webContents.once('did-finish-load', () => r()));
  win.webContents.reload();
  return limited('the page is loaded again', there, 60000, win);
};
// (on a busy computer the compositor sometimes has no picture ready: it is asked again)
const shot = async (win: Electron.BrowserWindow, name: string, left = 5): Promise<void> => {
  const image = await limited('the picture ' + name, win.webContents.capturePage(), 60000, win).catch(async e => {
    if (!left) throw e;
    await wait(500);
    return null;
  });
  if (!image) return shot(win, name, left - 1);
  fs.writeFileSync(path.join(out, name + '.png'), image.toPNG());
};
async function until(what: string, f: () => Promise<unknown> | unknown, ms = 180000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    if (await f()) return;
    await wait(60);
  }
  throw new Error(`Timed out: ${what} (step: ${step})`);
}
const utc = async (win: Electron.BrowserWindow) => {
  win.webContents.debugger.attach('1.3');
  await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1', // prettier-ignore
  ANDROID = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36',
  FIREFOX = 'Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0';
async function phone(agent: string, hash = '', car = '7', width = 375, height = 812): Promise<Electron.BrowserWindow> {
  const win = new BrowserWindow({ show: false, width, height, useContentSize: true, webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'phone' + Math.random(), backgroundThrottling: false } }); // prettier-ignore
  win.webContents.setUserAgent(agent);
  await limited('a phone loads', win.loadURL(`http://127.0.0.1:${PORT}/${hash}`), 60000, win);
  await until('the rally on a phone', () => js(win, `return !!document.querySelector('.lp-air,.lp-bar,.ls-page .canvas');`));
  if (car) await js(win, `localStorage.setItem('sf-rally-car','${car}');`);
  return win;
}

async function go(win: Electron.BrowserWindow) {
  const run = (code: string) => js(win, code);
  await utc(win);
  await wait(1200);
  win.setMinimumSize(0, 0);
  win.setContentSize(1600, 1000);
  const problems: string[] = [];
  const wide = async (w: Electron.BrowserWindow, name: string) => {
    if (!(await js(w, 'return document.documentElement.scrollWidth<=innerWidth+1;'))) problems.push(`${name} is wider than its window`);
  };
  const whole = async (width: number) => {
    win.setContentSize(width, 1000);
    await wait(300);
    win.setContentSize(width, Math.min(4000, await run('return document.documentElement.scrollHeight;')));
    await wait(500);
  };

  // (drivers with an avatar, a team, a flag and a car picture, as the Database gives them)
  await run(`const pic=(c,t)=>'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90"><rect width="120" height="90" fill="'+c+'"/><text x="60" y="58" font-size="34" text-anchor="middle" fill="#fff">'+t+'</text></svg>');
    const made=HallPeople.source;HallPeople.source=event=>{const real=made(event),P={},Q={};event().entries.forEach((e,i)=>{P[e.entryId]={nickname:'Nick '+e.no,callsign:'C'+e.no,team:'Team Winter',make:'Lancia',flag:'nl',avatar:pic('#2a6f97','D'+e.no),makeLogo:pic('#7a2a97','LOGO'),teamPicture:pic('#97702a','TEAM')};if(i%2)Q[e.entryId]=pic('#3f7a2a','CAR'+e.no)});return {people:()=>P,pictures:()=>Q}};`);

  // ---- a new event has no screens ----
  at('a new event has no screens');
  await run(Scene.openScene(Scene.at2043()));
  await run(`document.querySelector('#mb-live').click();await new Promise(r=>setTimeout(r,900));`);
  assert.equal(await run('return state.tab;'), 'live', 'the button opens the page');
  await whole(1600);
  await shot(win, '2-empty-1600-dark');
  assert.equal(
    await run(`return [...document.querySelectorAll('.lsm .btn.primary')].filter(b=>b.offsetParent).length;`),
    1,
    'one red button'
  );

  // ---- the sample night: Screen 2 on the TV with a playlist, Screen 3 beside Stage 1, sharing on ----
  at('the sample night');
  await run(`state.settings=await api.setSettings({netPassword:'2580',netPort:${PORT},netOn:true,rules:'<h2>House rules</h2><p>Leave room for the next driver.</p>'});await LiveHost.readNetwork();
    await LiveHost.change(x=>{const m=n=>ScreenSet.monitorOf(LiveHost.state().displays.find(d=>d.no===n));
      x.screens.push(ScreenSet.make({others:[],monitor:m(2),playlist:true,items:[['rally-hall-overview',40],['rally-standings',20],['rally-matrix',20],['rally-rotation',15]].map(([layout,sec])=>({layout,sec}))}));
      x.screens.push(ScreenSet.make({others:x.screens,monitor:m(3),layout:'rally-stage-side',stage:1,stageLayout:true}));});`);
  const ids: string[] = await run('return LiveHost.set().screens.map(s=>s.id);');
  await until('two live windows', () => ids.every(id => live.has(id)));
  const [tv, side] = ids.map(id => live.get(id)!);
  tv.setContentSize(1920, 1080);
  side.setContentSize(1600, 900);
  for (const w of [tv, side])
    await until('a live window that draws', () => js(w, `return !!document.querySelector('.ls-page:not(.coming) .canvas .rw');`));
  await until('what they show', () => run(`return LiveHost.state().screens.every(s=>s.state==='showing'&&s.shown);`));
  assert.deepEqual([tv.isFullScreen(), side.isFullScreen()], [true, true], 'full screen on their monitors');
  await wait(1200);
  const textOf = (w: Electron.BrowserWindow) => js(w, `return document.body.innerText.replace(/\\s+/g,' ');`);
  for (const t of ['34.17', '12:04', '1:59.79', '+0.71', '74 of 110', '47.66']) assert.ok((await textOf(tv)).includes(t), `${t} on the TV`);
  for (const t of ['MILA BOS', 'NOOR PETERS', 'FOREST LOOP'])
    assert.ok((await textOf(side)).toUpperCase().includes(t), `${t} beside Stage 1`);
  await shot(tv, '4-screen-2-hall-overview');
  await shot(side, '4-screen-3-stage-side');

  // ---- seven phones ----
  at('seven phones');
  const phones: Electron.BrowserWindow[] = [];
  for (const [agent, page, car] of [
    [IPHONE, 'mycar', '7'],
    [ANDROID, 'mycar', '12'],
    [ANDROID, 'standings', '7'],
    [IPHONE, 'mycar', '1'],
    [FIREFOX, 'matrix', '7'],
    [IPHONE, 'mycar', '16'],
    [ANDROID, 'standings', '7']
  ]) {
    const p = await phone(agent, '', car);
    await js(p, `document.querySelector('[data-go=${page}]').click();`);
    phones.push(p);
  }
  await until('seven phones in the list', () => run('return LiveHost.counts().phones===7;'));
  const p7 = phones[0];
  for (const [page, texts] of Object.entries({
    desk: ['ON AIR', 'WINTER STAGES', 'MY CAR · 7', 'HALL OVERVIEW', 'DIRECTOR'],
    mycar: ['47.66', '42.31', '26.31', '51.88', '2:48.16', '+0.71', '21:00', 'P2'],
    standings: ['1:59.79', '2:00.50', '+0.71', '3/5'],
    matrix: ['41.86', '25.83', '51.88', '47.66'],
    next: ['34.17', 'SNOW PASS', 'HARBOUR SPRINT', 'you', '4 min late', '12:04'],
    stage: ['34.17'],
    hall: ['34.17', '1:59.79'],
    results: ['41.86'],
    director: ['DIRECTOR']
  })) {
    await js(p7, `document.querySelector('.lp-bar [data-go]')?.click();document.querySelector('.lp-tile[data-go="${page}"]')?.click();`);
    await wait(350);
    const text = await textOf(p7);
    for (const t of texts) if (!text.toUpperCase().includes(t.toUpperCase())) problems.push(`phone ${page}: "${t}" is not there`);
    await wide(p7, 'phone ' + page);
    for (const theme of ['dark', 'light']) {
      await js(p7, `document.documentElement.dataset.theme='${theme}';`);
      const h = await js(p7, 'return document.documentElement.scrollHeight;');
      p7.setContentSize(375, Math.min(2600, Math.max(812, h)));
      await wait(350);
      await shot(p7, `5-phone-${page}-${theme}`);
      p7.setContentSize(375, 812);
    }
    await js(p7, `document.documentElement.dataset.theme='dark';`);
  }
  await js(p7, `document.querySelector('.lp-bar [data-go]')?.click();document.querySelector('.lp-tile[data-go=mycar]').click();`);
  // (a refresh: the timing computer knows again which car it follows, so that its service card and its runs come)
  const before = await run(`await LiveHost.readNetwork();return LiveHost.network().viewers.map(v=>v.id);`);
  await reload(p7);
  await until('the car of a phone that was refreshed, and no phone twice', () =>
    run(
      `await LiveHost.readNetwork();const v=LiveHost.network().viewers;return LiveHost.counts().phones===7&&v.some(x=>x.view==='mycar'&&x.of==='7'&&!${JSON.stringify(before)}.includes(x.id));`
    )
  );

  // (the button in the bar is drawn twice a second)
  await until('the button counts them again', () => run(`return document.querySelector('#mb-live').textContent.includes('3 + 7');`));

  // ---- the page ----
  at('the page');
  await run(`document.querySelector('[data-adv="1"]').click();`);
  const cards = await textOf(win);
  for (const t of ['3 + 7', '7 following', `192.168.1.20:${PORT}`, 'Playlist of 4 · 95 s round', '3 screens · all showing', 'stage results between cars', '3 found'])
    if (!cards.toUpperCase().includes(t.toUpperCase())) problems.push(`the page: "${t}" is not there`); // prettier-ignore
  for (const width of [1600, 900])
    for (const theme of ['dark', 'light']) {
      await run(`state.settings.theme='${theme}';applyTheme();document.querySelector('[data-card="${ids[0]}"] [data-do=choose]').click();`);
      await whole(width);
      await wide(win, `the page at ${width}`);
      await shot(win, `1-manager-${width}-${theme}`);
      await run(`document.querySelector('[data-card="${ids[1]}"] [data-do=choose]').click();`);
      await whole(width);
      await shot(win, `2-stage-side-${width}-${theme}`);
      await run(`document.querySelector('.lsm [data-do=network]').click();`);
      await whole(width);
      await wide(win, `the network page at ${width}`);
      await shot(win, `3-network-${width}-${theme}`);
      await run(`document.querySelector('.lsm [data-do=screens]').click();`);
    }
  await run(`state.settings.theme='dark';applyTheme();`);
  win.setContentSize(1600, 1000);

  // ---- Hall Control's race screen, and the audience layouts of a playlist ----
  at("Hall Control's race screen, and the audience layouts of a playlist");
  await run(`state.tab='hall';await render();document.querySelector('[data-size=l]').click();await new Promise(r=>setTimeout(r,900));`);
  await until('the race screen draws the Hall Control layout', () =>
    run(`return !!document.querySelector('[data-monitor] .canvas')?.innerText.includes('34.17');`)
  );
  await whole(1600);
  await shot(win, '4-hall-control-race-screen');
  await run(
    `document.querySelector('[data-size=hide]').click();document.querySelector('#mb-live').click();await new Promise(r=>setTimeout(r,700));`
  );
  win.setContentSize(1600, 1000);

  // ---- a monitor goes, and comes back ----
  at('a monitor goes, and comes back');
  plug([LAPTOP, TV]);
  await until('the screen waits', () => run(`return LiveHost.state().screens[1].state==='waiting'&&LiveHost.troubles().length===1;`));
  assert.ok(side.isDestroyed(), 'its window closed instead of covering the laptop');
  await until('the Sharing light', () => run(`return !!document.querySelector('#mb-st i.warn:nth-of-type(3)');`));
  await run(`await LiveHost.change(x=>{x.screens.push(ScreenSet.make({others:x.screens,kind:'browser',layout:'rally-stage-side'}))});`);
  await wait(700);
  await shot(win, '2-notices-1600-dark');
  assert.match(await textOf(win), /Display 3 is not found/);
  assert.match(await textOf(win), /Screen 4 has no stage/);
  live.delete(ids[1]);
  plug([LAPTOP, TV, DELL]);
  await until('it opens again by itself', () => live.has(ids[1]));
  await run(`await api.screensIdentify(null);`);
  await until('a number on every monitor', () => labels.length === 3);
  assert.ok(labels.some(t => t.includes('<b>2</b>') && t.includes('Samsung TV')));
  await run(`document.querySelector('.lsm [data-do=add]').click();`);
  await wait(300);
  await shot(win, '2-add-1600-dark');
  await run(`document.querySelector('.ls-dlg [data-kind=""]').click();`);

  // ---- a browser screen: its own address, no stage until one is picked ----
  at('a browser screen');
  const bid = await run(`return LiveHost.set().screens[2].id;`);
  await run(`await LiveHost.change(x=>{x.screens[2].stage=4});`);
  const tvPage = await phone(
    'Mozilla/5.0 (SMART-TV; Linux; Tizen 8.0) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    '#live=' + bid,
    '',
    1280,
    720
  );
  await until('the browser screen is showing', () => run(`return LiveHost.state().screens[2].state==='showing';`));
  await until('its page (drawn over a few frames)', async () => (await textOf(tvPage)).includes('34.17'));
  await wait(800);
  await shot(tvPage, '4-browser-screen');
  // a layout that is made and changed after the page was loaded; and a screen that is off waits without an answer, and comes back
  const fresh = await run(
    `return (await api.add('layouts',{name:'Made later',scope:'stage',ratioW:16,ratioH:9,widgets:[{...Widgets.newWidget('textrace',null,40,40),w:600,h:120,opt:{text:'First words'}}],laneColors:[],guides:{v:[],h:[]}})).id;`
  );
  await run(`await LiveShow.load();await LiveHost.change(x=>{x.screens[2].layout='${fresh}'});`);
  await until('a layout made later on the browser screen', async () => (await textOf(tvPage)).includes('First words'));
  await run(
    `const l=await api.getRecord('layouts','${fresh}');l.widgets[0].opt.text='Other words';await api.update('layouts','${fresh}',{widgets:l.widgets});`
  );
  await until('a layout changed later on the browser screen', async () => (await textOf(tvPage)).includes('Other words'));
  await run(`await LiveHost.change(x=>{x.screens[2].on=false});`);
  await until('the browser screen says it is off', async () => (await textOf(tvPage)).includes('Switch it on in Live Screens'));
  tvPage.webContents.session.enableNetworkEmulation({ offline: true });
  await wait(6000);
  assert.ok((await textOf(tvPage)).includes('Switch it on in Live Screens'), 'it waits while the timing computer does not answer');
  await run(`await LiveHost.change(x=>{x.screens[2].on=true});`);
  tvPage.webContents.session.disableNetworkEmulation();
  await until('it is back by itself', async () => (await textOf(tvPage)).includes('Other words'), 60000);
  await run(`await LiveHost.change(x=>{x.screens[2].layout='rally-stage-side'});`);
  // the widgets at the size of a phone: every ready-made layout, and a layout of the club with Timing's widgets and the ones they left out
  const club =
    await run(`const t=['rastagecard','ratimecard','raoverview','racontrol','raline','rabattle','rawall','name','avatar','driverflag','teamname','teampicture','makelogo','carpicture','rallyvalue','leaderboard','racechart','position'];
    const w=t.map((type,i)=>({...Widgets.newWidget(type,Widgets.def(type).perLane?0:null,10+(i%2)*495,10+Math.floor(i/2)*238),w:485,h:228}));
    return (await api.add('layouts',{name:'Every kind',scope:'stage',ratioW:9,ratioH:19.5,widgets:w,laneColors:[],guides:{v:[],h:[]}})).id;`);
  await run('await LiveShow.load();');
  const small = await phone(ANDROID, '#live=' + bid, '');
  for (const id of [...(await run('return RallyLayouts.IDS;')), club]) {
    await run(`await LiveHost.change(x=>{Object.assign(x.screens[2],{layout:'${id}',finish:false})});`);
    await until(id + ' on the phone', () =>
      js(small, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${id}"] .canvas .lw');`)
    );
    for (const [name, width, height] of [
      ['tall', 375, 812],
      ['wide', 812, 375]
    ] as const) {
      small.setContentSize(width, height);
      await wait(1200);
      await wide(small, id + ' ' + name);
      await shot(small, `7-phone-${id === club ? 'every-kind' : id}-${name}`);
    }
  }
  const pictures = await js(
    small,
    `return [...document.querySelectorAll('.canvas img')].map(i=>[i.getAttribute('src').slice(0,13),i.naturalWidth>0]);`
  );
  assert.ok(pictures.length >= 4 && pictures.every((x: [string, boolean]) => x[0] === '/api/picture/' && x[1]), 'pictures by their address: ' + JSON.stringify(pictures)); // prettier-ignore
  small.destroy();
  const again: any = await fetch(`http://127.0.0.1:${PORT}/api/settings`).then(r => r.json()); // any: what a phone gets
  assert.deepEqual([again.netPassword, again.liveScreens], [undefined, undefined], 'no password and no monitors go to a phone');

  // ---- the Director's password ----
  at("the Director's password");
  const post = (url: string, body: unknown) => fetch(`http://127.0.0.1:${PORT}${url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); // prettier-ignore
  const cmd = { stage: 3, commands: ['skip'], args: {}, seen: 'e15' };
  assert.equal((await post('/api/rally', { cmd })).status, 401, 'no command without the login');
  assert.equal((await post('/api/rally', { token: 'x', cmd })).status, 401);
  await js(
    p7,
    `document.querySelector('.lp-bar [data-go]').click();document.querySelector('.lp-tile[data-go=director]').click();await new Promise(r=>setTimeout(r,400));
    for(const k of ['2','5','8','0','go'])document.querySelector('[data-key="'+k+'"]').click();`
  );
  await until('logged in', () => js(p7, `return !!document.querySelector('.lp-caps');`));
  await js(p7, `document.querySelector('.lp-stages [data-tab="3"]').click();await new Promise(r=>setTimeout(r,300));`);
  p7.setContentSize(375, 900);
  await wait(300);
  await shot(p7, '5-phone-pad-dark');
  await js(p7, `document.querySelector('[data-cap=practice]').click();`);
  await until('the desk did it', () => run(`return HallControl.session().hall.desk(3).data.state==='Practice';`));
  await until('and the phone sees it', () => js(p7, `return document.querySelector('.lp-next .ls-pill').textContent==='Practice';`));
  await run(`await LiveHost.readNetwork();`);
  assert.equal(await run('return LiveHost.network().directors;'), 1);

  // ---- the sections of the approved mockup, and a sheet with everything side by side ----
  at('the sections of the approved mockup, and a sheet with everything side by side');
  const mock = new BrowserWindow({ show: false, width: 1600, height: 1000, webPreferences: { offscreen: true } });
  await mock.loadFile(require('./pictures.cjs').mockup('live-screens.html'));
  mock.webContents.debugger.attach('1.3');
  await js(mock, 'await document.fonts.ready;');
  const boxes: number[][] = await js(mock, `return [...document.querySelectorAll('.pv-sec')].slice(0,5).map(s=>{const r=s.getBoundingClientRect();return [r.left,r.top+scrollY,r.width,r.height]});`); // prettier-ignore
  for (const [i, [x, y, width, height]] of boxes.entries()) {
    const p = await mock.webContents.debugger.sendCommand('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x, y, width, height, scale: 1 } }); // prettier-ignore
    fs.writeFileSync(path.join(out, `mockup-${i + 1}.png`), Buffer.from(p.data, 'base64'));
  }
  mock.destroy();
  const pics = fs.readdirSync(out).filter((f: string) => /^\d-.*\.png$/.test(f));
  fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html><meta charset="utf-8"><title>WP6: live screens beside the mockup</title><style>body{background:#14171c;color:#eee;font:14px sans-serif;margin:20px}.p{display:grid;grid-template-columns:3fr 2fr;gap:16px;align-items:start}.p>div{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;flex:1 1 320px}figure img{width:100%}a>img{width:100%}</style>${['The manager', 'Other states', 'The network pages', 'What the screens show', 'On a phone'].map((t, i) => `<h2>${i + 1} · ${t}</h2><div class="p"><div>${pics.filter((f: string) => f.startsWith(`${i + 1}-`)).map((f: string) => `<figure><a href="${f}"><img src="${f}"></a><figcaption>${f}</figcaption></figure>`).join('')}</div><a href="mockup-${i + 1}.png"><img src="mockup-${i + 1}.png"></a></div>`).join('')}`); // prettier-ignore

  if (problems.length) throw new Error(problems.join('\n'));
  assert.deepEqual(errors, []);
  console.log('PAGES PASS');
  if (only) return;

  // ---- Results, Stage results: Show on Screen 2, and take it off ----
  at('Results, Stage results');
  {
    const shows = (id: string) => js(tv, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${id}"]');`),
      cast = '[data-cast]';
    await run(`await LiveHost.change(x=>{Object.assign(x.screens[0],{finish:false})});await RallyResults.open({page:'stage',stage:2});`);
    await until('the button of Stage results', () => run(`return !!document.querySelector('${cast}');`));
    assert.match(await run(`return document.querySelector('${cast}').textContent;`), /Show on Screen 2/);
    await run(`document.querySelector('${cast}').click();`);
    await until('the stage results on Screen 2', () => shows('stage-board'));
    await until('the button takes them off', () => run(`return /Take off Screen 2/.test(document.querySelector('${cast}')?.textContent||'');`)); // prettier-ignore
    await wait(900);
    assert.match(await js(tv, `return document.querySelector('.ls-page:not(.coming)').textContent;`), /Quarry Climb/);
    await shot(tv, '4-stage-results-on-screen-2');
    await shot(win, '4-stage-results-page');
    await run(`document.querySelector('${cast}').click();`);
    await until('its own layout again', async () => !(await shows('stage-board')));
  }

  // ---- a layout of the club with four charts of twenty cars, on the sample night: they appear, and are drawn again with every correction ----
  at('a layout of the club with four charts of twenty cars, on the sample night');
  const charts: string =
    await run(`const D=[];for(const style of ['position','trend','heat','bars'])D.push(await api.add('chartdesigns',ChartWidgets.clean({style,name:'Twenty '+style,count:20,history:'all'})));
    const put=(type,x,y,w,h,opt)=>({...Widgets.newWidget(type,null,0,0),x,y,w,h,opt:{...Widgets.newWidget(type,null,0,0).opt,...opt}});
    const id=(await api.add('layouts',{name:'Charts of twenty',note:'',ratioW:16,ratioH:9,laneColors:[],guides:{v:[],h:[]},scope:'hall',widgets:D.map((d,i)=>put('racechart',5+(i%2)*500,10+(i>>1)*275,490,270,{chartDesign:d.id}))})).id;await LiveShow.load();return id;`);
  {
    const { tasks, most } = await traced(tv, async () => {
      await run(
        `await LiveHost.change(x=>{Object.assign(x.screens[0],{playlist:false,finish:false,between:'clock',layout:'${charts}'})});`
      );
      const drawn = () => js(tv, `return [...document.querySelectorAll('.ls-page:not(.coming)[data-layout="${charts}"] .race-chart svg')].map(c=>c.outerHTML);`); // prettier-ignore
      await until('four charts on the hall screen', async () => (await drawn()).length === 4);
      for (let sec = 1; sec <= 5; sec++) {
        const was: string[] = await drawn();
        await run(`const s=HallControl.session();s.take(s.hall.correct('e3@1',{kind:'editTime',value:{us:${41860000 + sec * 700000}},reason:'QA'},s.ctx()));`); // prettier-ignore
        await until(
          'the charts of times follow a correction',
          async () => ((await drawn()) as string[]).filter((c, i) => c !== was[i]).length >= 2
        );
        await wait(700);
      }
    });
    await shot(tv, '7-charts-of-twenty');
    for (const t of tasks) console.log('LONG in the hall screen, charts', JSON.stringify(t));
    console.log('CHARTS OF TWENTY', JSON.stringify({ most }));
    assert.ok(most <= 50, `no task of a live window with four charts of twenty cars works over 50 ms: ${most}`);
    assert.equal(await js(tv, `return document.querySelectorAll('.chart-end').length;`), 40, 'every car has its number');
  }

  // ---- five running stages on the virtual hall, three windows, seven phones ----
  at('five running stages on the virtual hall, three windows, seven phones');
  await run(`await HallControl.close();
    const wall=Date.now();window.qaClock=HallRun.clock({wall,us:0});const event=HallDemo.event(wall);event.startWall=wall-60000;event.overrides={...event.overrides,awards:${JSON.stringify(Awards.map((a: object) => ({ ...a, filter: {} })))}};
    const hall=RallyHall.create({event,nowUs:0,wall});
    await HallControl.open({snapshot:hall.snapshot(),clock:qaClock,store:HallStore.memory(),voice:false,timing:{noise:{beamMiss:0}}});
    state.tab='hall';await render();`);
  await until('the new event has no screens of its own', () =>
    run(`return LiveHost.set().eventId.startsWith('demo-')&&LiveHost.set().screens.length===0;`)
  );
  live.clear();
  await run(`await LiveHost.change(x=>{const m=n=>ScreenSet.monitorOf(LiveHost.state().displays.find(d=>d.no===n));
    x.screens.push(ScreenSet.make({others:[],monitor:m(2),finishSec:4,playlist:true,items:[{layout:'rally-hall-overview',sec:6},{layout:'rally-matrix',sec:5}]}));
    x.screens.push(ScreenSet.make({others:x.screens,monitor:m(3),layout:'rally-stage-side',stage:4,stageLayout:true,finishSec:3}));
    x.screens.push(ScreenSet.make({others:x.screens,monitor:m(3),layout:'rally-stage-run',stage:2,stageLayout:true}));});`);
  await until(
    'three windows',
    () => live.size === 3 && [...live.values()].every(w => js(w, `return !!document.querySelector('.ls-page:not(.coming) .canvas .rw')`))
  );
  await run(`const s=HallControl.session();s.command(5,'call',{entryId:'e13',override:true,reason:'QA'});
    for(const n of [1,2,3,4]) s.command(n,'next');for(const n of [1,2,3,4,5]) s.command(n,'arm');for(const n of [1,2,3,5]) s.command(n,'start');`);
  await wait(8500);
  const watch = `const long=[];let frames=0,on=true;const po=new PerformanceObserver(l=>l.getEntries().forEach(e=>long.push(Math.round(e.duration))));po.observe({entryTypes:['longtask']});
    const f=()=>{frames++;if(on)requestAnimationFrame(f)};requestAnimationFrame(f);await new Promise(r=>setTimeout(r,4000));on=false;po.disconnect();`;
  // (a long task here can also be another program that has the processor: the load of the whole computer stands beside it, and a disturbed look is taken again)
  const busy = () => os.cpus().reduce((n: { idle: number; all: number }, c: ReturnType<typeof os.cpus>[number]) => ({ idle: n.idle + c.times.idle, all: n.all + (Object.values(c.times) as number[]).reduce((x: number, y: number) => x + y, 0) }), { idle: 0, all: 0 }); // prettier-ignore
  // What runs in a long task of a window: from the trace of its main thread, how long it took, how long the thread really had the processor in it,
  // and the functions and events that took the most of it. A task of which the thread itself worked over 50 ms is ours in every look.
  async function traced<T>(
    of: Electron.BrowserWindow,
    f: () => Promise<T>
  ): Promise<{ value: T; most: number; tasks: { ms: number; worked: number | null; at: string }[] }> {
    const page = of.webContents.getOSProcessId(),
      dbg = of.webContents.debugger,
      all: any[] = []; // any: the events of a Chromium trace
    const mineToo = !dbg.isAttached();
    if (mineToo) dbg.attach('1.3');
    const got = (_: unknown, method: string, params: any) => method === 'Tracing.dataCollected' && all.push(...params.value); // any: as above
    dbg.on('message', got);
    // prettier-ignore
    await limited('the trace starts', dbg.sendCommand('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-v8.cpu_profiler', 'v8'], excludedCategories: ['*'] } }), 60000, of); // prettier-ignore
    await wait(1500); // (starting the profiler is a long task by itself)
    const value = await f(),
      done = new Promise<void>(r => dbg.on('message', (_: unknown, method: string) => method === 'Tracing.tracingComplete' && r()));
    await limited('the trace ends', dbg.sendCommand('Tracing.end'), 60000, of);
    await limited('the trace is complete', done, 120000, of);
    dbg.off('message', got);
    if (mineToo) dbg.detach();
    const since = Date.now();
    const mine = all.filter(e => e.pid === page),
      thread = all.find(e => e.pid === page && e.name === 'thread_name' && e.args?.name === 'CrRendererMain')?.tid,
      here = mine.filter(e => e.tid === thread && e.ph === 'X' && e.dur);
    // (looked up once: searching all events again for each of 50,000 tasks held this process, and so the app, for minutes, and no time limit could end it)
    const starts = here.filter(e => e.name === 'CpuProfiler::StartProfiling'),
      startsProfiler = (e: { ts: number; dur: number }) => starts.some(x => x.ts >= e.ts && x.ts <= e.ts + e.dur);
    // (what a thread worked in a task is counted by the processor, and now and then that count is impossible: 73 ms in a task of 4 ms, after which the
    // next one began at once. A task cannot have worked longer than until the next one on its thread began, so that is the most that counts.)
    const begins = here.filter(e => /RunTask/.test(e.name)).map(e => e.ts).sort((a, b) => a - b); // prettier-ignore
    for (const e of here) {
      if (!/RunTask|RunNormalPriorityTask/.test(e.name) || !(e.tdur > e.dur + 5000)) continue;
      const end = e.ts + e.dur,
        most = Math.max(e.dur, (begins.find(ts => ts >= end) ?? Infinity) - e.ts);
      if (e.tdur <= most) continue;
      console.log('IMPOSSIBLE COUNT', JSON.stringify({ ms: e.dur / 1000, untilTheNext: most / 1000, worked: e.tdur / 1000 }));
      e.tdur = most;
    }
    // (the samples of the processor, by the function they were in)
    const nodes = new Map<number, string>(),
      samples: { ts: number; id: number }[] = [];
    let clock = 0;
    for (const e of mine.filter(x => x.name === 'Profile' || x.name === 'ProfileChunk')) {
      if (e.name === 'Profile') clock = e.args.data.startTime;
      const p = e.args.data.cpuProfile || {};
      for (const n of p.nodes || []) nodes.set(n.id, `${n.callFrame.functionName || '(nameless)'} ${String(n.callFrame.url || '').split('/').pop()}:${(n.callFrame.lineNumber ?? 0) + 1}`); // prettier-ignore
      (p.samples || []).forEach((id: number, i: number) => samples.push({ ts: (clock += e.args.data.timeDeltas?.[i] || 0), id }));
    }
    const top = (m: Map<string, number>, unit: string) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, n]) => `${k} ${n}${unit}`).join(', '); // prettier-ignore
    const long = here.filter(
      e =>
        /RunTask|RunNormalPriorityTask/.test(e.name) &&
        (e.dur > 50000 || e.tdur > 35000) && // (what comes near the limit is named too)
        !startsProfiler(e)
    );
    const tasks = long
      .filter(e => !long.some(x => x !== e && x.ts <= e.ts && x.ts + x.dur >= e.ts + e.dur && x.dur > e.dur))
      .map(t => {
        const inside = new Map<string, number>(),
          fns = new Map<string, number>();
        for (const e of here) if (e !== t && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur && e.dur > 3000) { const k = `${e.name}${e.args?.data?.functionName ? ':' + e.args.data.functionName : ''}${e.name === 'EvaluateScript' ? ':' + String(e.args?.data?.url).split('/').pop() : ''}`; inside.set(k, (inside.get(k) || 0) + Math.round(e.dur / 1000)); } // prettier-ignore
        for (const s of samples) if (s.ts >= t.ts && s.ts <= t.ts + t.dur) { const k = nodes.get(s.id) || '?'; fns.set(k, (fns.get(k) || 0) + 1); } // prettier-ignore
        return {
          ms: Math.round(t.dur / 1000),
          worked: t.tdur === undefined ? null : Math.round(t.tdur / 1000),
          at: `${top(inside, ' ms')} | samples: ${top(fns, '')}`
        };
      });
    const own = here.filter(e => /RunTask/.test(e.name) && !startsProfiler(e)).map(e => (e.tdur || 0) / 1000); // prettier-ignore
    const most = Math.round(own.reduce((a, b) => Math.max(a, b), 0));
    console.log(
      'TRACE',
      JSON.stringify({
        tasks: own.length,
        samples: samples.length,
        mostWorked: most + ' ms',
        events: all.length,
        read: Date.now() - since + ' ms'
      })
    );
    return { value, tasks, most };
  }
  let quiet = false;
  for (let look = 1; look <= 8 && (look <= 4 || !quiet); look++) {
    const t0 = busy();
    const {
      value: [perf, ...screens],
      tasks
    } = await traced(main!, () =>
      Promise.all([
        run(`${watch}return {long,frames,running:HallControl.session().scene(1).view.desks.filter(d=>d.state==='Running').length,phones:LiveHost.counts().phones,screens:LiveHost.counts().screens};`), // prettier-ignore
        ...[...live.values()].map(w => js(w, `${watch}return {long,frames};`))
      ])
    );
    for (const t of tasks) console.log('LONG', look, JSON.stringify(t));
    assert.ok(!tasks.some(t => t.worked !== null && t.worked > 50), 'no task of the main window works over 50 ms');
    const t1 = busy(),
      load = Math.round(100 * (1 - (t1.idle - t0.idle) / (t1.all - t0.all)));
    console.log('PERF', look, JSON.stringify({ load: load + ' %', main: perf, screens }));
    if (look === 1) {
      assert.ok(perf.running >= 4, 'the stages run');
      assert.deepEqual([perf.phones, perf.screens], [7, 4], 'everything follows');
    }
    quiet ||= !perf.long.length && perf.frames > 120;
  }
  assert.ok(quiet, 'no long task over 50 ms in the main window');
  // the live windows in the same way, one after the other (a trace is of one window), each while the stages run
  // (on a slow computer the cars of a group are soon done: then any car that is free is called)
  const goAgain = () => run(`const s=HallControl.session(),desk=n=>s.hall.desk(n).data.state;for(const n of [1,2,3,4,5]){if(['Finished','MaxTime','DNF'].includes(desk(n)))s.command(n,'accept');s.command(n,'next');
    if(desk(n)==='Idle')for(const e of s.hall.event().entries){s.command(n,'call',{entryId:e.id,override:true,reason:'QA'});if(desk(n)!=='Idle')break}s.command(n,'arm');s.command(n,'start');}`); // prettier-ignore
  const driving = () => run(`return HallControl.session().scene(1).view.desks.filter(d=>d.state==='Running').length;`);
  // (all of them are measured before the check says no, so that a run always gives its largest)
  const worked: number[] = [],
    inParts: number[] = []; // (the pictures in the manager, and the hall on a tablet)
  for (const [i, w] of [...live.values(), ...live.values()].entries()) {
    if ((await driving()) < 3) {
      await until('the stages run again', async () => {
        if ((await driving()) >= 3) return true;
        await goAgain();
        return false;
      });
    }
    const running = await driving(),
      t0 = busy(),
      { value, tasks, most } = await traced(w, () => js(w, `${watch}return {long,frames};`)),
      t1 = busy();
    console.log('LIVE', (i % live.size) + 1, JSON.stringify({ load: Math.round(100 * (1 - (t1.idle - t0.idle) / (t1.all - t0.all))) + ' %', running, ...value })); // prettier-ignore
    for (const t of tasks) console.log('LONG in live window', (i % live.size) + 1, JSON.stringify(t));
    worked.push(most);
  }
  // every ready-made layout comes on once on the hall screen, the podium with its awards too
  {
    const kept = await run(`return LiveHost.set().screens[0];`),
      hall = live.get(kept.id)!;
    const { tasks, most } = await traced(hall, async () => {
      for (const id of (await run('return RallyLayouts.IDS;')) as string[]) {
        const t0 = Date.now();
        await run(
          `await LiveHost.change(x=>{Object.assign(x.screens[0],{playlist:false,finish:false,between:'clock',layout:'${id}',stage:4})});`
        );
        await until(id + ' on the hall screen', () =>
          js(hall, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${id}"] .rw');`)
        );
        console.log('PAGE', id, Date.now() - t0 + ' ms');
        if (id === 'rally-podium') {
          const shown = await js(
            hall,
            `return [document.querySelectorAll('.rwk-raawards .rw-awr').length,document.querySelector('.rwk-raawards')?.outerHTML.slice(0,600)];`
          );
          assert.ok(shown[0] > 1, 'the podium page has its awards: ' + shown.join(' '));
        }
        await wait(700);
      }
      // (the results of a stage, put on the screen from Results)
      await run(`await LiveHost.change(x=>{x.screens[0].pin={layout:'stage-board',stage:4}});`);
      await until('the stage results on the hall screen', () => js(hall, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="stage-board"] .rw');`)); // prettier-ignore
      await wait(700);
    });
    for (const t of tasks) console.log('LONG in the hall screen, every layout', JSON.stringify(t));
    worked.push(most);
    await run(`await LiveHost.change(x=>{x.screens[0]=${JSON.stringify(kept)}});`);
  }
  // the hall screen opens (a reload: the same as a new window, from its first moment), and gets other sizes
  // (one running stage is enough for these: by now most cars of the night have driven)
  const drives = async () => {
    await until('a stage runs again', async () => {
      if ((await driving()) >= 1) return true;
      await goAgain();
      return false;
    });
  };
  const hallId: string = await run('return LiveHost.set().screens[0].id;'),
    hallWin = live.get(hallId)!,
    kept = await run('return LiveHost.set().screens[0];'),
    full = hallWin.getContentSize(),
    show = (id: string, more = {}) =>
      run(`await LiveHost.change(x=>{Object.assign(x.screens[0],${JSON.stringify({ playlist: false, finish: false, between: 'clock', layout: id, stage: 4, ...more })})});`); // prettier-ignore
  await show('rally-hall-overview');
  await drives();
  {
    const drawn = `return document.querySelectorAll('.ls-page:not(.coming)[data-layout="rally-hall-overview"] .rw').length>8`;
    const { tasks, most } = await traced(hallWin, async () => {
      await reload(hallWin);
      await until('the reloaded window draws', () => js(hallWin, drawn));
      await wait(1500);
    });
    for (const t of tasks) console.log('LONG in a window that opens', JSON.stringify(t));
    worked.push(most);
  }
  // (a change that comes while a window still loads reaches it too)
  for (const id of ['rally-matrix', 'rally-standings', 'rally-matrix', 'rally-hall-overview']) {
    await reload(hallWin);
    await show(id);
    await until(id + ' on a window that was loading', () => js(hallWin, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${id}"]');`), 30000); // prettier-ignore
  }
  {
    // (three times: the browser forgets the fonts of the sizes before)
    const sizes = [1, 2, 3].flatMap(() => [[1280, 720], [1600, 900], [960, 1080], full]); // prettier-ignore
    const { tasks, most } = await traced(hallWin, async () => {
      for (const [w, h] of sizes) {
        hallWin.setContentSize(w, h);
        await wait(1500);
      }
    });
    for (const t of tasks) console.log('LONG in a window that changes size', JSON.stringify(t));
    worked.push(most);
    const bad = await js(hallWin, `return [...document.querySelectorAll('.ls-page .rw')].filter(x=>x.scrollHeight>x.clientHeight+1||x.scrollWidth>x.clientWidth+1).map(x=>x.className);`); // prettier-ignore
    assert.deepEqual(bad, [], 'every widget fits its box after the changes of size');
    // (also in the moments before the letters for the new size are there: looked at after every frame)
    await js(hallWin, `window.qaFit={looks:0,bad:[]};const q=window.qaFit,look=()=>{if(window.qaFit!==q)return;q.looks++;
      for(const x of document.querySelectorAll('.ls-page:not(.coming) .lw:not([aria-hidden]) .rw')){const v=x.parentElement.getBoundingClientRect(),b=x.getBoundingClientRect();if(b.width>v.width+2||b.height>v.height+2||(b.width<v.width-2&&b.height<v.height-2)||Math.abs(b.left-v.left-(v.right-b.right))>2||Math.abs(b.top-v.top-(v.bottom-b.bottom))>2)q.bad.push([x.className,b.width,b.height,v.width,v.height].join(' '))}
      requestAnimationFrame(()=>setTimeout(look))};look();`); // prettier-ignore
    // (slowly, and then so quickly that a widget is still a picture of the size before when the next size comes)
    for (const pause of [1200, 120, 120, 1200]) {
      for (const [w, h] of [[960, 540], [1600, 900], [1100, 900], full]) {
        hallWin.setContentSize(w, h);
        await wait(pause);
      } // prettier-ignore
    }
    const fits = await js(hallWin, `const q=window.qaFit;window.qaFit=null;return {looks:q.looks,bad:q.bad.slice(0,5),n:q.bad.length};`);
    console.log('FITS AFTER A CHANGE OF SIZE', JSON.stringify(fits));
    assert.ok(fits.looks > 60 && fits.n === 0, 'no widget is too large or too small for its box for a moment');
  }
  // ---- the Performance report while a car is on a stage: figures of the hall and of every window, now and at their worst; the diagnostics file has the same ----
  at('the Performance report while a car is on a stage');
  {
    await drives();
    await run(`state.tab='hall';await render();`);
    await wait(2500); // (Hall Control is looked at first: the report is another page)
    await run(`state.tab='settings';state.settingsSub='performance';await render();`);
    const report = () => run(`return document.getElementById('perfout')?.textContent||'';`) as Promise<string>,
      line = (text: string, start: string) => text.split('\n').find(l => l.startsWith(start)) || '',
      figure = (text: string, re: RegExp) => Number(re.exec(text)?.[1]);
    await until('the report has every screen', async () => {
      const t = await report();
      return [1, 2, 3].every(i => new RegExp(`Live screen ${i + 1}: \\d+ frames a second`).test(t)) && /This window, frames: \d+ a second/.test(t);
    }, 30000); // prettier-ignore
    // one window stands still for 400 ms: that is the worst of that screen, and of no other one
    const numbers: number[] = await run('return LiveHost.set().screens.map(s=>s.no);'),
      hallNo: number = await run(`return LiveHost.set().screens[0].no;`);
    const before = await report(),
      seen: number = await js(hallWin, `let n=0,on=true;const f=()=>{n++;if(on)requestAnimationFrame(f)};requestAnimationFrame(f);await new Promise(r=>setTimeout(r,4000));on=false;return Math.round(n/4);`); // prettier-ignore
    const told = figure(line(await report(), `Live screen ${hallNo}:`), /: (\d+) frames a second/);
    await js(hallWin, `const t=performance.now();while(performance.now()-t<400);return 1;`);
    await until('the pause is in the report', async () => figure(line(await report(), `  Live screen ${hallNo}`), /slowest frame (\d+) ms/) >= 390, 15000); // prettier-ignore
    const text = await report(),
      running = await driving();
    console.log('REPORT\n' + text);
    assert.ok(running >= 1, 'a car is on a stage while the report is read');
    assert.ok(told > 0 && Math.abs(told - seen) <= Math.max(12, seen * 0.4), `the frames in the report are the frames of that window: ${told}, counted ${seen}`); // prettier-ignore
    assert.match(line(text, 'The hall ('), /looks [1-9]\d* times a second, [\d.]+ ms each, longest pause [1-9]\d* ms/);
    assert.match(line(text, 'Hall Control:'), /when it was last there \(\d\d:\d\d:\d\d\): [1-9]\d* frames a second/);
    assert.match(text, /Worst since the rally was opened \(\d\d:\d\d:\d\d, /);
    assert.ok(
      figure(line(text, `  Live screen ${hallNo}`), /stood still up to (\d+) ms/) >= 390,
      'the long task of that window is in the report'
    );
    for (const n of numbers) {
      assert.match(line(text, `Live screen ${n}:`), /: [1-9]\d* frames a second, slowest frame [1-9]\d* ms, drawing [\d.]+ ms a frame/);
      assert.match(line(text, `  Live screen ${n}`), /slowest frame [1-9]\d* ms, most drawing in a frame [\d.]+ ms/);
    }
    assert.match(text, /\n {2}\d+:\d\d {2}hall [1-9]\d* ms · \d screens?: [1-9]\d* frames\/s/, 'a row of every half minute');
    assert.ok(!/undefined|NaN|\brace\b|\blap\b/i.test(text), 'no empty figure and no word of the lap race');
    assert.ok(before.includes('Rally: open since'));
    const gauges = await run(
      `return [...document.querySelectorAll('#perfvis .pg')].map(x=>[x.dataset.g,x.innerText.replace(/\\s+/g,' ')]);`
    );
    console.log('GAUGES', JSON.stringify(gauges));
    assert.deepEqual(gauges.map((x: string[]) => x[0]), ['hall', 'fps', 'slowest', 'draw', 'cpu', 'stall']); // prettier-ignore
    await shot(win, '6-performance');
    // the file of Save diagnostics
    const { dialog } = require('electron'),
      ask = dialog.showSaveDialog,
      file = path.join(data, 'diagnostics.txt');
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
    await run(`document.getElementById('diagsave').click();`);
    await until(
      'the diagnostics are saved',
      () => fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes('== Recent errors'),
      30000
    );
    dialog.showSaveDialog = ask;
    const saved = fs.readFileSync(file, 'utf8').split('== Performance ==\n')[1].split('\n== Settings')[0];
    const parts = (t: string) => t.split('\n').map(l => l.replace(/[\d.:–]+/g, '#').replace(/ \(measured since #\)/, '')).filter(l => /^(Rally|The hall|Hall Control|Live screen|This window|Windows|Worst|Widgets|Since| {2}(The hall|Hall Control|Live screen \S+: slowest|Main window))/.test(l)).map(l => l.split(/[,;(]/)[0]); // prettier-ignore
    assert.deepEqual([...new Set(parts(saved))], [...new Set(parts(await report()))], 'the file has the parts of the page');
    assert.ok(figure(line(saved, `  Live screen ${hallNo}`), /slowest frame (\d+) ms/) >= 390, 'and the same worst figure');
    // what makes a slow computer lighter reaches a screen that is open
    const look = `return [document.documentElement.style.getPropertyValue('--depth'),document.documentElement.dataset.layers].join(' ');`,
      was = await js(hallWin, look);
    const old = await run(`const o={depth:state.settings.depth??null,widgetLayers:state.settings.widgetLayers??true};state.settings=await api.setSettings({depth:0,widgetLayers:false});return o;`); // prettier-ignore
    await until('Flat, without layers, on the open screen', async () => (await js(hallWin, look)) === '0 off', 15000);
    await run(`state.settings=await api.setSettings({depth:${JSON.stringify(old.depth)}??35,widgetLayers:${old.widgetLayers}});`);
    await until('and back', async () => (await js(hallWin, look)) === was, 15000);
    // what the counting itself costs, a frame
    const cost = await js(hallWin, `const m=ScreenMeter.create(),n=20000;for(let i=0;i<n;i++){m.frame(i*16,1);m.widget('a',1);m.widget('b',1);}const t=performance.now();for(let i=n;i<2*n;i++){m.frame(i*16,1);m.widget('a',1);m.widget('b',1);}const a=(performance.now()-t)/n,u=performance.now();for(let i=0;i<200;i++)m.figures(2*n*16);return [a,(performance.now()-u)/200];`); // prettier-ignore
    console.log('COST OF THE COUNTING ms', JSON.stringify(cost));
    assert.ok(cost[0] < 0.02 && cost[1] < 1, `counting costs next to nothing: ${cost}`);
  }
  at('the pictures in the manager');
  // the pictures in the Live Screens page, and the hall as a whole layout on a tablet, are drawn in small parts too
  {
    await run(`state.tab='home';await render();`);
    // (another page is asked for while Live Screens opens: that one stays, without a second page behind it)
    assert.deepEqual(await run(`state.tab='live';const a=render();state.tab='home';await render();await a;return [document.querySelectorAll('.lsm').length,state.tab];`), [0, 'home']); // prettier-ignore
    at('the manager opens from Home, traced');
    await wait(1500);
    const { tasks, most } = await limited(
      'the pictures of the manager',
      traced(win, async () => {
        await run(`state.tab='live';await render();`);
        await until('every picture in the manager', () =>
          run(
            `const p=[...document.querySelectorAll('.ls-pic>.ls-show')];return p.length>3&&p.every(x=>x.querySelector('.ls-page:not(.coming) .rw,.ls-name,.ls-home,.ls-black'));`
          )
        );
        await wait(1500);
      }),
      240000,
      win
    ); // (this step has its own limit)
    for (const t of tasks) console.log('LONG in the manager', JSON.stringify(t));
    console.log('PICTURES IN THE MANAGER', JSON.stringify({ most }));
    at('the hall on a tablet');
    const tablet = await phone(ANDROID, '#rally/hall', '', 1280, 800);
    const wide = await traced(tablet, async () => {
      await reload(tablet);
      await until('the hall on a tablet', () => js(tablet, `return !!document.querySelector('.lp-hall .ls-page:not(.coming) .rw');`));
      await wait(2500);
    });
    for (const t of wide.tasks) console.log('LONG on a tablet', JSON.stringify(t));
    console.log('THE HALL ON A TABLET', JSON.stringify({ most: wide.most }));
    await shot(tablet, '5-hall-tablet');
    tablet.destroy();
    inParts.push(most, wide.most);
  }

  // ---- the clocks of the page that is on never stand still while another page is made ready, also when a font comes in at that moment ----
  at('the clocks of the page that is on never stand still while another page is made ready, also when a font comes in at that moment');
  {
    // (a car that crosses the finish at that moment stops its clock, as it should: a change only counts when a run went on all the time)
    const runs = (): Promise<string[]> => run(`return LiveHost.frame().stages.filter(s=>s.state==='Running'&&s.run?.clock.mode==='run').map(s=>s.stage+' '+s.run.entryId+' '+s.run.clock.startUs);`); // prettier-ignore
    const still = await (async () => {
      const seen: { page: string; frames: number; most: number; early: number; ms: number }[] = [];
      for (const [from, to] of [
        ['rally-hall-overview', 'rally-matrix'],
        ['rally-hall-control', 'rally-podium'],
        ['rally-hall-overview', 'rally-rotation'],
        ['rally-hall-control', 'home']
      ])
        for (let again = 0; ; again++) {
          if (again) {
            // (a page it has shown before is ready at once: nothing to see)
            await reload(hallWin);
          }
          // prettier-ignore
          await show(from);
          await until(from, () => js(hallWin, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${from}"]');`));
          await drives();
          // (a car that was started just now: this window hears of it a moment later, and before that no clock can go on)
          await until('a clock goes on the page that is on', () =>
            js(hallWin, `const t=()=>[...document.querySelectorAll('.ls-page:not(.coming) [data-lv^="clock "]')].map(x=>x.textContent).join('|'),a=t();await new Promise(r=>setTimeout(r,60));return !!a&&t()!==a;`)
          ); // prettier-ignore
          await js(hallWin, `window.qaClock={early:0,frames:0,most:0,run:0,last:'',coming:0,ms:0,since:performance.now()};const q=window.qaClock,look=()=>{const p=document.querySelector('.ls-page:not(.coming)');if(p?.dataset.layout!==${JSON.stringify(from)})return;
          const t=[...p.querySelectorAll('[data-lv^="clock "]')].map(x=>x.textContent).join('|'),now=performance.now();q.frames++;if(document.querySelector('.ls-page.coming')&&++q.coming===2)document.fonts.dispatchEvent(new Event('loadingdone'));
          if(t===q.last)q.run++;else{q.run=0;q.since=now}q.last=t;q.most=Math.max(q.most,q.run);if(!q.coming)q.early=q.most;if(q.run)q.ms=Math.max(q.ms,now-q.since);requestAnimationFrame(look)};requestAnimationFrame(look);`); // prettier-ignore
          await wait(500);
          const were = await runs();
          await show(to);
          await until(to, () => js(hallWin, `return !!document.querySelector('.ls-page:not(.coming)[data-layout="${to}"]');`));
          const q = await js(hallWin, 'return window.qaClock;'),
            are = await runs();
          if (!were.some(x => are.includes(x))) {
            console.log('CLOCKS again: no run went on during the change', JSON.stringify({ to, were, are, most: q.most }));
            assert.ok(again < 5, 'a car drives while the page changes');
            continue;
          }
          assert.ok(q.coming >= 2, `the old page was on while ${to} was made ready`);
          seen.push({ page: `${from} > ${to}`, frames: q.coming, most: q.most, early: q.early, ms: Math.round(q.ms) });
          break;
        }
      return seen;
    })();
    console.log('CLOCKS', JSON.stringify(still));
    for (const x of still) assert.ok(x.most <= 2, `the clocks go on (${x.page}): ${x.most} frames the same`);
  }
  await run(`await LiveHost.change(x=>{x.screens[0]=${JSON.stringify(kept)}});`);
  console.log('LIVE WINDOWS', JSON.stringify({ worked, most: Math.max(...worked) }));
  assert.ok(Math.max(...worked) <= 50, `no task of a live window works over 50 ms: ${worked.join(', ')}`);
  assert.ok(Math.max(...inParts) <= 50, `the pictures of a layout are drawn in small parts: ${inParts.join(', ')}`);

  // ---- a finish jumps in on the hall screen, and the playlist goes on after it ----
  at('a finish jumps in on the hall screen, and the playlist goes on after it');
  // (the cars that finished during the looks: the next one goes)
  await goAgain();
  const lid: string[] = await run('return LiveHost.set().screens.map(s=>s.id);'),
    seen: string[] = [];
  await until('a finish and the next layout', async () => {
    const v = await run(`return LiveHost.state().screens.map(s=>s.shown&&[s.shown.what,s.shown.layout,s.shown.stage]);`);
    for (const x of v) if (x && !seen.includes(x.join())) seen.push(x.join());
    return seen.some(x => x.startsWith('finish,')) && seen.some(x => x.includes('rally-matrix')) && seen.some(x => x === 'between,stage-results,4'); // prettier-ignore
  }, 180000); // prettier-ignore
  console.log('SHOWN', seen.join(' | '));
  for (const [i, name] of ['hall', 'stage-4', 'stage-2'].entries()) await shot(live.get(lid[i])!, `6-${name}`);
  assert.deepEqual(errors, [], 'no errors on any screen');
  await run('await HallControl.close();');
  await until('the screens say so when the rally closes', () => run(`return LiveHost.state().screens.every(s=>s.shown?.what==='idle');`));
  await shot(live.get(lid[0])!, '6-idle');
  console.log('LIVE SCREENS PASS: ' + out);
}
require(path.join(built, 'main/main.js'));
