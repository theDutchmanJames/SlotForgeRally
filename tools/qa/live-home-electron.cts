'use strict';
// The page "home" of a live screen in the real app, on a temporary profile: a window and a browser show the next rally with its start and a countdown,
// without a planned rally the club with its logo, and only the numbers change while the countdown runs.  npm run test:live-home:electron
const { app, BrowserWindow, screen } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = process.env.QA_OUT || require('./pictures.cjs').folder('live-home'),
  PORT = Number(process.env.QA_PORT) || 18873;
fs.mkdirSync(out, { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'lhome-')),
  wait = (ms: number) => new Promise(r => setTimeout(r, ms)),
  errors: string[] = [];
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const timer = setTimeout(() => (console.error('Live home check: too slow'), app.exit(2)), 240000);
let begun = false,
  live: Electron.BrowserWindow | null = null;
const js = (win: Electron.BrowserWindow, code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
async function until(what: string, f: () => Promise<unknown>) {
  for (const t0 = Date.now(); Date.now() - t0 < 60000; await wait(100)) if (await f()) return;
  throw Error('Timed out: ' + what);
}
const shot = async (win: Electron.BrowserWindow, name: string) => {
  await wait(500);
  fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
};
// (this computer has one monitor for the app: the screen opens as a window on it; the server answers this computer only)
const net = require(path.join(repo, 'app/main/server.js')),
  create = net.createServer;
net.createServer = (o: object) => {
  const s = create(o),
    listen = s.listen;
  s.listen = (port: number) => listen(port, '127.0.0.1');
  return s;
};
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.setFullScreen = () => {};
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(e.message || '');
  });
  win.webContents.on('did-finish-load', () => {
    const url = win.webContents.getURL();
    if (/^file:.*#live=/.test(url)) live = win;
    if (begun || !url.endsWith('index.html')) return;
    begun = true;
    check(win).then(
      () => (clearTimeout(timer), console.log('Live home check passed'), require('./qa-completion.cts').complete(), app.exit(0)),
      error => (console.error(error, errors.slice(0, 5)), app.exit(1))
    );
  });
});
async function check(win: Electron.BrowserWindow) {
  assert.ok(screen.getAllDisplays().length);
  const run = (code: string) => js(win, code),
    words = (w: Electron.BrowserWindow) => js(w, `return (document.querySelector('.ls-home')?.innerText||'').replace(/\\s+/g,' ').trim();`);
  await wait(2500);
  const logo = `'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><rect width="300" height="200" rx="30" fill="#2f9fc5"/><circle cx="150" cy="100" r="60" fill="#fff"/></svg>')`; // prettier-ignore
  await run(`state.settings=await api.setSettings({setupGuide:'skipped',appName:'Slot Club North',clubLogo:${logo},netPort:${PORT},netOn:true});
    state.tab='live';await render();
    await LiveHost.change(x=>{x.screens.push({...ScreenSet.make({others:[],layout:'home'}),on:true},{...ScreenSet.make({others:x.screens,layout:'home'}),kind:'browser',monitor:null,on:true});});`);
  const ids: { id: string; kind: string }[] = await run('return LiveHost.set().screens.map(s=>({id:s.id,kind:s.kind}));');
  await until('the live window', async () => live && js(live, `return !!document.querySelector('.ls-home');`));
  const tv = live!,
    bar = new BrowserWindow({ show: false, width: 1280, height: 720, useContentSize: true, webPreferences: { offscreen: true, sandbox: true, partition: 'bar' } }); // prettier-ignore
  tv.setContentSize(1600, 900);
  const browserId = ids.find(x => x.kind === 'browser')?.id;
  assert.ok(browserId, 'a browser screen');
  await until('the server', () => run(`return (await api.netStatus()).on;`));
  await bar.loadURL(`http://127.0.0.1:${PORT}/#live=${browserId}`);

  // ---- nothing planned: the club ----
  for (const [w, name] of [
    [tv, 'window'],
    [bar, 'browser']
  ] as const) {
    // prettier-ignore
    await until('the club in a ' + name, async () => (await words(w)).toUpperCase() === 'SLOT CLUB NORTH');
    assert.ok(await js(w, `return document.querySelector('.lh-logo').getBoundingClientRect().height>100;`), 'its logo');
    await shot(w, 'club-' + name);
  }

  // ---- a planned rally: its name, start and countdown, by itself ----
  await run(`const now=Date.now(),e=HallDemo.event(now+7500000);Object.assign(e,{id:'next1',name:'Winter Stages by Night',simulated:false,state:'setup',startWall:now+7500000,date:(d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))(new Date(now+7500000))});
    const r=await api.rallyEventSave({saveKey:'next1',context:'event',event:e});if(!r.ok)throw Error(r.error);`); // prettier-ignore
  for (const [w, name] of [
    [tv, 'window'],
    [bar, 'browser']
  ] as const) {
    // prettier-ignore
    await until('the rally in a ' + name, async () => /WINTER STAGES BY NIGHT/i.test(await words(w)));
    const text = await words(w);
    assert.match(text, /Slot Club North · .* · starts at \d\d:\d\d/i);
    assert.match(text, /0[12] hours \d\d min \d\d sec/i);
    assert.ok(
      await js(w, `const h=document.querySelector('.ls-home');return h.scrollHeight<=h.clientHeight&&h.scrollWidth<=h.clientWidth;`),
      'it fits'
    );
    assert.ok(await js(w, `return !document.querySelector('.ls-home button')&&document.querySelector('.lh-left b').getBoundingClientRect().height>90;`), 'no buttons, and numbers for the back of the hall'); // prettier-ignore
    await shot(w, 'rally-' + name);
  }
  // only the text of the numbers changes
  const changes = await js(tv, `const seen=[];const o=new MutationObserver(l=>l.forEach(m=>seen.push(m.type+' '+(m.target.nodeName==='#text'?m.target.parentNode:m.target).nodeName)));
    o.observe(document.querySelector('.ls-home'),{subtree:true,childList:true,characterData:true,attributes:true});await new Promise(r=>setTimeout(r,3200));o.disconnect();return [...new Set(seen)];`); // prettier-ignore
  assert.ok(changes.length && changes.every((c: string) => / (B|#text)$/.test(c)), 'only the numbers: ' + changes);
  await run(`state.settings=await api.setSettings({theme:'light'});applyTheme();`);
  await until('the light theme', () => js(tv, `return document.documentElement.dataset.theme==='light';`));
  await shot(tv, 'rally-window-light');
  bar.setContentSize(1080, 1920);
  await shot(bar, 'rally-browser-upright');

  // ---- a second rally of today that is picked on Home: the screens name that one ----
  await run(`const now=Date.now(),e=HallDemo.event(now+8500000);Object.assign(e,{id:'next2',name:'Second Rally of the Day',simulated:false,state:'setup',startWall:now+8500000,date:(d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'))(new Date(now))});
    const r=await api.rallyEventSave({saveKey:'next2',context:'event',event:e});if(!r.ok)throw Error(r.error);await HomePage.show('next2');`); // prettier-ignore
  for (const w of [tv, bar]) await until('the picked rally', async () => /SECOND RALLY OF THE DAY/i.test(await words(w)));
  assert.deepEqual(errors, [], 'no errors on the console');
}
require('../../app/main/main.js');
