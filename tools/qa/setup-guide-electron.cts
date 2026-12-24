'use strict';
// The setup guide in the real app, on a fresh temporary profile: every step from an empty database to a green finish, once without any hardware (keys and the
// virtual hall), then opened again with virtual devices; what a step makes, steps that are skipped and opened again, the demo rally and its delete, Back to the
// guide. Every step at 1600 and 900 px, dark and light. No real port is opened. Run with: npm run test:setup-guide:electron
const { app, dialog, session, screen } = require('electron'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  // (worktrees share the folder of the pictures: SF_QA_OUT gives a run its own)
  out = require('./pictures.cjs').folder('setup-guide');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'guide-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
// (what the guide saves goes into the temporary profile)
// (3 s late: the first picture of a session starts a window of its own, which can take that long on a busy computer. Leaving before it is there ends its
// loading with ERR_FAILED, so this check has to wait for the file, not for a fixed time)
dialog.showSaveDialog = async () => (await wait(3000), { canceled: false, filePath: path.join(data, 'ticket.png') });
const zips: string[] = [];
app.whenReady().then(() =>
  session.defaultSession.on('will-download', (_: Electron.Event, item: Electron.DownloadItem) => {
    zips.push(item.getFilename());
    item.setSavePath(path.join(data, item.getFilename()));
  })
);
// (a made-up TV and stage-side monitor, plugged in at step 7; the phones' server reaches only this computer)
const display = (id: number, label: string, x: number, w: number, h: number) => ({ id, label, internal: id === 1, scaleFactor: 1, bounds: { x, y: 0, width: w, height: h }, workArea: { x, y: 0, width: w, height: h } }); // prettier-ignore
let monitors = [display(1, 'Laptop', 0, 1920, 1080)];
const plugIn = () => {
  monitors = [...monitors, display(2, 'Samsung TV', 1920, 3840, 2160), display(3, 'Dell 24″', 5760, 1920, 1080)];
  (screen as unknown as NodeJS.EventEmitter).emit('display-added', {}, {});
};
os.networkInterfaces = () => ({ wifi: [{ family: 'IPv4', internal: false, address: '192.168.1.20' }] });
const net = require(path.join(repo, 'app', 'main/server.js')),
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
const live = new Map<string, Electron.BrowserWindow>();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 480000);
let started = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  let full = false;
  win.setFullScreen = (on: boolean) => void (full = on);
  win.isFullScreen = () => full;
  win.webContents.on('did-finish-load', () => {
    const id = /#live=(\w+)$/.exec(win.webContents.getURL())?.[1];
    if (id) live.set(id, win);
  });
  const errors: string[] = [];
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(String(e.message));
  });
  win.webContents.on('did-finish-load', async () => {
    if (started || !win.webContents.getURL().endsWith('index.html')) return;
    started = true;
    const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    const text = (sel = '#wz') => run(`return document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
    const until = async (code: string, what: string, ms = 15000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(80)) if (await run(`return !!(${code})`)) return;
      assert.fail('waited too long for ' + what);
    };
    const click = async (sel: string, ms = 300) => {
      await until(`document.querySelector(${JSON.stringify(sel + ':not(:disabled)')})`, 'the button ' + sel); // (a busy computer draws the step later)
      assert.ok(await run(`const b=document.querySelector(${JSON.stringify(sel)}); const ok=!!b&&!b.disabled; if(ok) b.click(); return ok;`), 'no button ' + sel); // prettier-ignore
      await wait(ms);
    };
    const answer = async (word: string) => {
      const find = `[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()===${JSON.stringify(word)})`;
      await until(find, 'the question with ' + word);
      await run(find + '.click();');
      await wait(300);
    };
    const type = (sel: string, v: string, ev = 'change') =>
      run(`const i=document.querySelector(${JSON.stringify(sel)}); i.value=${JSON.stringify(v)}; i.dispatchEvent(new Event('input',{bubbles:true})); ${ev ? `i.dispatchEvent(new Event('${ev}',{bubbles:true}));` : ''} await new Promise(r=>setTimeout(r,120));`); // prettier-ignore
    const at = async (n: number) => {
      await until(`new RegExp('step ${n} of 8','i').test(document.querySelector('.wz-eye')?.innerText||'')`, 'step ' + n);
      await wait(250);
    };
    const next = async (n: number) => {
      await click('[data-wz="next"]');
      await at(n);
    };
    const shot = async (name: string, sizes = [1600, 900]) => {
      for (const width of sizes)
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();scrollTo(0,0);`);
          await wait(250);
          win.setContentSize(width, await run('return Math.min(2800,Math.max(1000,document.documentElement.scrollHeight));'));
          await wait(300);
          const wide = await run(`return document.documentElement.scrollWidth<=innerWidth+1 ? '' : [...document.querySelectorAll('#view *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(e=>e.className||e.tagName).join(', ')||'the page'`); // prettier-ignore
          assert.equal(wide, '', `${name} is wider than ${width} px`);
          const red = await run(
            `return [...document.querySelectorAll('.wz-card .btn.primary')].filter(b=>b.offsetParent&&!b.disabled&&!b.closest('#wz-sensors')).length;`
          );
          assert.ok(red <= 1, `${name}: ${red} red buttons`);
          fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      win.setContentSize(1600, 1000);
      await wait(150);
    };
    try {
      await until("typeof state!=='undefined'&&!!state.schema&&typeof HallDevices!=='undefined'&&!!document.querySelector('.wz-card')", 'the guide on a fresh profile'); // prettier-ignore
      await wait(1000);
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1000);
      // ---- 1 welcome ----
      await at(1);
      assert.match(await text(), /No timing hardware/);
      await shot('1-welcome');
      // ---- 2 your stages ----
      await next(2);
      await shot('2-stages-empty', [1600]);
      await type('[data-wzf="name"]', 'Forest Loop');
      await type('[data-wzf="lengthM"]', '13,4');
      await click('[data-wz="keep"]');
      await click('[data-wz="add"]');
      await type('[data-wzf="name"]', 'Quarry Climb');
      await click('[data-wz="set"][data-key="type"][data-v="pointToPoint"]');
      await click('[data-wz="by"][data-key="splits"][data-v="1"]');
      await click('[data-wz="by"][data-key="splits"][data-v="1"]');
      assert.equal(await run(`return document.querySelector('[data-wzf="name"]').value`), 'Quarry Climb', 'a redraw leaves what was typed');
      await click('[data-wz="keep"]');
      await click('[data-wz="add"]');
      await type('[data-wzf="name"]', 'Twin Ridge');
      await click('[data-wz="set"][data-key="type"][data-v="crossover"]');
      await click('[data-wz="keep"]');
      assert.deepEqual(await run(`return (await api.list('tracks')).map(t=>[t.name,t.type,Number(t.length)||0,Number(t.splits)||0])`), [['Forest Loop', 'lapLoop', 13.4, 0], ['Quarry Climb', 'pointToPoint', 0, 2], ['Twin Ridge', 'crossover', 0, 0]]); // prettier-ignore
      await run(`document.querySelectorAll('[data-wz="edit"]')[1].click();`);
      await wait(300);
      await shot('2-stages');
      // ---- 3 drivers ----
      await next(3);
      await run(`document.querySelectorAll('[data-wzname]').forEach((i,n)=>i.value=['Pieter Jansen','Lotte Visser','pieter jansen','Daan Peeters'][n]||''); document.querySelectorAll('[data-wzjunior]')[1].checked=true;`); // prettier-ignore
      await shot('3-drivers');
      // ---- 4 cars ----
      await next(4);
      assert.deepEqual(await run(`return (await api.list('drivers')).map(d=>[d.name,d.junior||''])`), [['Pieter Jansen', ''], ['Lotte Visser', 'yes'], ['Daan Peeters', '']]); // prettier-ignore
      await click('.wz-car.add');
      await type('#wz-cname', 'Lancia Stratos', '');
      await type('#wz-cyear', '1974', '');
      await type('#wz-caxle', '61', '');
      fs.writeFileSync(path.join(out, '4-car-window.png'), (await win.webContents.capturePage()).toPNG());
      await click('[data-c="ok"]', 600);
      assert.equal(await run(`return document.querySelectorAll('.wz-car.warn').length`), 1, 'an axle that is too wide is amber');
      assert.equal(await run(`return Object.keys(state.settings.driverCars||{}).length`), 1);
      await shot('4-cars');
      // ---- 5 timing hardware: nothing connected ----
      await next(5);
      await until(`document.querySelectorAll('.wz-asr').length===3`, 'three stages');
      await click('[data-wz="zip"][data-v="nano"]', 900);
      assert.equal(zips.length, 1, 'the sketch as a zip');
      await shot('5-hardware-none');
      // ---- 6 sensor check: the keys ----
      await next(6);
      assert.deepEqual(await run(`return Object.values(state.settings.stageSources).map(s=>s.device)`), [
        'keyboard',
        'keyboard',
        'keyboard'
      ]);
      assert.match(await text(), /Your keys/i);
      await shot('6-sensors-keys', [1600]);
      // ---- 7 live screens and commentary ----
      await next(7);
      // (one monitor: a window here; then a TV and a monitor beside Stage 1 are plugged in)
      await until(`document.querySelector('[data-wzcard="window"] .canvas .rw')`, 'the picture of a ready-made screen');
      await shot('7-screens-one-monitor', [1600]);
      plugIn();
      await until(`document.querySelectorAll('[data-wzcard]').length===2`, 'a card for each new monitor');
      assert.deepEqual(await run(`return [...document.querySelectorAll('[data-wzlayout]')].map(s=>s.value)`), ['rally-hall-overview', 'rally-stage-side']); // prettier-ignore
      await click('[data-wz="scropen"][data-key="2"]', 900);
      await click('[data-wz="scropen"][data-key="3"]', 900);
      await until(`document.querySelectorAll('[data-wz="scrclose"]').length===2`, 'two open screens');
      // (a very busy computer took 30 s to load the second page; the time is printed, so a slow start is still seen)
      const opening = Date.now();
      while (live.size < 2 && Date.now() - opening < 90000) await wait(80);
      console.log(`both live windows loaded after ${((Date.now() - opening) / 1000).toFixed(1)} s`);
      assert.equal(live.size, 2, 'a window on each monitor');
      const screens = await run(`return LiveHost.set().screens.map(s=>({id:s.id,layout:s.layout,stage:s.stage,monitor:s.monitor.name}))`);
      assert.deepEqual(screens.map((s: Record<string, unknown>) => [s.layout, s.stage, s.monitor]), [['rally-hall-overview', null, 'Samsung TV'], ['rally-stage-side', 1, 'Dell 24″']]); // prettier-ignore
      assert.match(await live.get(screens[0].id)!.webContents.executeJavaScript('document.body.innerHTML'), /ls-name-mark/, 'the name of the app until a rally is open'); // prettier-ignore
      await type('[data-wzlayout="3"]', 'rally-standings');
      await until(`LiveHost.set().screens[1].layout==='rally-standings'`, 'another layout at once');
      await type('[data-wzlayout="3"]', 'rally-stage-side');
      await run(`state.settings=await api.setSettings({netPort:${Number(process.env.QA_PORT) || 18793}});`);
      await click('[data-wz="share"]', 900);
      await until(`document.querySelector('.wz-qr svg')`, 'the QR code');
      assert.ok((await text()).includes(`192.168.1.20:${Number(process.env.QA_PORT) || 18793}`));
      await shot('7-screens');
      await click('[data-wz="share"]', 900);
      assert.equal(await run('return LiveHost.network().on'), false);
      await click('[data-wz="scrclose"][data-key="3"]', 600);
      assert.equal(await run('return LiveHost.set().screens.filter(s=>s.on).length'), 1);
      // ---- 8 test run ----
      await next(8);
      assert.equal(
        (await run(`return (await api.list('audiosets')).filter(a=>a.id===state.settings.hallAudioSet).map(a=>a.name)`)).length,
        1
      );
      assert.match(await text(), /imaginary|virtual/i);
      await shot('8-run-start', [1600]);
      await run(`const f=document.querySelector('[data-wzfast]'); f.checked=true; f.dispatchEvent(new Event('change',{bubbles:true}));`);
      await click('[data-wz="goall"]', 1500);
      await shot('8-run-running', [1600]);
      await until(`document.querySelector('.wz-steps.wz-go')`, 'a time on every stage', 90000);
      assert.match(await text('.wz-tk'), /virtual hall/i);
      await shot('8-run-done');
      await click('[data-wz="ticket"]', 600); // (the page is drawn again a few times meanwhile)
      assert.match(await text('#wz-msg'), /being made/);
      await until(`/ticket\\.png/.test(document.querySelector('#wz-msg')?.textContent||'')`, 'the ticket as a picture', 60000);
      assert.equal(fs.readFileSync(path.join(data, 'ticket.png')).toString('latin1', 1, 4), 'PNG');
      fs.copyFileSync(path.join(data, 'ticket.png'), path.join(out, '8-ticket.png'));
      assert.equal(await run(`return HallDevices.virtual.isOn()`), true);
      // a light opens its step again; the virtual hall goes off with the test run
      await click('[data-wz="step"][data-n="1"]');
      await at(2);
      assert.equal(await run(`return HallDevices.virtual.isOn()`), false);
      assert.equal(await run(`return (await api.list('tracks')).length`), 3, 'looking at a step makes nothing');

      // ---- with the keys: F1 is every beam of stage 1 ----
      await click('[data-wz="step"][data-n="7"]');
      await at(8);
      await click('[data-wz="cars"][data-v="own"]');
      await click('[data-wz="go"][data-n="1"]');
      await until(`/Running/.test(document.querySelector('.wz-rs').innerText)`, 'the start', 20000);
      for (let i = 0; i < 4; i++) {
        await wait(2600);
        win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F1' });
        win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'F1' });
      }
      await until(`document.querySelector('.wz-tk')`, 'a time by the key', 8000);
      assert.match(await text('.wz-tk'), /test run/i);
      await shot('8-run-keys', [1600]);

      // ---- virtual devices: the sources and the sensor check ----
      await run(`await Devices.kind("ds").useVirtual();`);
      await until('DsTiming.link.connected', 'the virtual DS');
      await click('[data-wz="step"][data-n="4"]');
      await at(5);
      await until(`document.querySelector('.wz-seg button:disabled')`, 'a source that cannot time a stage');
      // (a lap counter needs a flying start: that is in step 2)
      await click('[data-wz="step"][data-n="1"]');
      await at(2);
      await click('[data-wz="edit"]');
      await click('[data-wz="set"][data-key="start"][data-v="flying"]');
      await click('[data-wz="step"][data-n="4"]');
      await at(5);
      await click('.wz-asr [data-wz="source"][data-v="ds"]:not(:disabled)', 700);
      if (await run(`return !!document.querySelector('dialog[open]')`))
        await run(`[...document.querySelectorAll('dialog[open] .btn.primary')].at(-1)?.click()`);
      await wait(400);
      assert.ok((await run(`return Object.values(state.settings.stageSources).map(s=>s.device)`)).includes('ds'));
      await shot('5-hardware');
      await click('[data-wz="over"]');
      await at(6);
      await wait(700);
      await shot('6-sensors');
      assert.match(await text('.wz-nav'), /to check/i);
      // a page of App Settings and back
      await run(
        `state.guideBack={step:6,title:'Sensor check'}; state.tab='settings'; state.settingsSub='hardware'; state.hwSub='desk'; await render();`
      );
      await wait(500);
      await click('[data-wzback]', 700);
      await at(6);

      // ---- the demo rally, and away with it ----
      await click('[data-wz="step"][data-n="0"]');
      await at(1);
      await click('[data-wz="demo"]', 1500);
      assert.ok(await run(`return state.tab==='hall'&&!!HallControl.session()`), 'the demo in Hall Control');
      await run(`await HallControl.session().flush?.();`);
      await wait(800);
      await run(`await HallControl.close();`);
      await click('[data-wzback]', 900);
      await at(1);
      await click('[data-wz="step"][data-n="7"]');
      await at(8);
      await until(`document.querySelector('[data-wz="undemo"]')`, 'Delete the demo');
      await shot('8-run-demo', [1600]);
      await click('[data-wz="undemo"]');
      await answer('Delete');
      await wait(600);
      assert.equal(await run(`return (await api.list('events')).filter(e=>e.id.startsWith('demo-')).length`), 0);

      // ---- finish; start again; skip ----
      await click('[data-wz="next"]', 900);
      assert.equal(await run(`return state.settings.setupGuide`), 'done');
      assert.equal(await run(`return !!document.querySelector('.wz-card')`), false);
      await run(`state.settings=await api.setSettings({setupGuide:{step:0}}); state.tab='home'; await render();`);
      await at(1);
      for (let n = 2; n <= 8; n++) {
        await click('[data-wz="next"]');
        await at(n);
      }
      assert.equal(await run(`return (await api.list('tracks')).length+'/'+(await api.list('drivers')).length`), '3/3', 'nothing twice');
      await click('[data-wz="skip"]');
      await answer('Skip the guide');
      await until(`state.settings.setupGuide==='skipped'&&!document.querySelector('.wz-card')`, 'Home');
      // ---- the demo from Help, without the guide ----
      await run(`HelpDesk.open('start-guide');`);
      await wait(600);
      await click('[data-help-route="demo"]', 1500);
      assert.ok(await run(`return state.tab==='hall'&&!!HallControl.session()&&!document.getElementById('wz-back')`), 'the demo from Help');
      await run(`await HallControl.close();`);
      const bad = errors.filter(e => !/Electron Security Warning/.test(e));
      assert.deepEqual(bad, []);
      console.log('PASS the setup guide, pictures in ' + out);
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (e) {
      console.error(e, errors);
      fs.writeFileSync(path.join(out, 'failure.png'), (await win.webContents.capturePage()).toPNG());
      app.exit(1);
    }
  });
});
require(path.join(repo, 'main/main'));
