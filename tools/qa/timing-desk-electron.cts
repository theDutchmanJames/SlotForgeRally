'use strict';
// Timing Hardware of the hall in the real app, on a temporary profile: the hall of DATA.md §9 (two fake Rally boards, a virtual DS-200 on stage 4, the
// keyboard), every page at 1600 and 900 px, dark and light, beside the approved mockup, and what the pages do: a stage given to a device, a lane, the sensor
// test, a backup key, a board that goes. No real port is opened. Run with: npm run test:timing-desk:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const strip = require('../quiet-strip.cts');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('timing-desk');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'desk-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 170000);
const fake = strip(fs.readFileSync(path.join(repo, 'tests/fixtures/rally/fakeboard.ts'), 'utf8'), { mode: 'strip' });
const stages = require(path.join(repo, 'tests/fixtures/rally/winter-event.ts')).STAGES;
// the moment of the mockup: 20:43, slot 4 of 5
const LIVE = {
  1: { text: 'Practice', tone: 'prac', running: true, clock: '0.00', note: 'car 14 Mila Bos · practice lap 1 of 2 · not timed', armed: [{ role: 'lap' }], last: 'previous car 43.80' },
  2: { text: 'Idle · free this slot', tone: 'off', last: 'previous car 26.90' },
  3: { text: 'Car called', tone: 'blue', armed: [{ role: 'lap', lane: 1 }], last: 'previous car 53.96' },
  4: { text: 'Running', tone: 'ok', running: true, clock: '34.17', note: 'car 12 Sanne de Vries · lap 3 of 4 · last lap 11.86', last: 'lap 2 in 11.86 · previous car 49.12' },
  5: { text: 'Countdown', tone: 'warn', running: true, clock: '0.00', note: 'car 5 Bram Mulder · 2 reds lit · power on at green', armed: [{ role: 'start' }], reds: 2, last: 'previous car 20.95' }
};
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
    const text = (sel = '#hwbox') => run(`return document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
    const click = async (sel: string, ms = 250) => {
      assert.ok(await run(`const b=document.querySelector(${JSON.stringify(sel)}); b?.click(); return !!b;`), 'no button ' + sel);
      await wait(ms);
    };
    const pick = async (sel: string, value: string) => {
      await run(`const s=document.querySelector(${JSON.stringify(sel)}); s.value=${JSON.stringify(value)}; s.dispatchEvent(new Event('change',{bubbles:true}));`);
      await wait(350);
    };
    const page = async (id: string) => {
      await run(`document.querySelectorAll('dialog[open]').forEach(d=>d.close()); state.tab='settings'; state.settingsSub='hardware'; state.hwSub='${id}'; await render();`);
      await wait(350);
    };
    const shot = async (name: string) => {
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();scrollTo(0,0);`);
          await wait(250);
          const tall = await run('return Math.min(2600,Math.max(1000,document.documentElement.scrollHeight));');
          win.setContentSize(width, tall);
          await wait(250);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is wider than ${width} px`);
          const red = await run(`return [...document.querySelectorAll('#settingsbox .btn.primary, dialog[open] .btn.primary')].filter(b=>b.offsetParent&&!b.disabled&&getComputedStyle(b).color==='rgb(255, 255, 255)'&&(!document.querySelector('dialog[open]')||b.closest('dialog'))).length;`);
          assert.ok(red <= 1, `${name}: ${red} red buttons`);
          fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      win.setContentSize(1600, 1000);
      await wait(150);
    };
    try {
      for (let i = 0; i < 100 && !(await run("return typeof state!=='undefined'&&!!state.schema&&typeof StageHwView!=='undefined'")); i++) await wait(100);
      await wait(1200);
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1000);
      // ---- nothing yet ----
      await run('StageSources.setProvider({list:()=>[]});');
      await page('desk');
      assert.match(await text(), /No stages yet/i);
      await shot('desk-empty');

      // ---- the hall of DATA.md ----
      await run(`${fake}; window.Fake=FakeBoards.create([FakeBoards.HALL,FakeBoards.B],DeviceFacts.of('board')); Devices.unregister('board'); Devices.register(Fake.kind);
        window.LIVE=${JSON.stringify(LIVE)}; StageSources.setProvider({list:()=>${JSON.stringify(stages)},title:()=>'Winter Stages – Club Night 3 · after stage 3 of 5'}); await StageHwView.load();`);
      await page('desk');
      assert.match(await text(), /0 of 5 stages timed/i);
      await shot('desk-new');
      // stage 1 gets its source in the window; the DS-200 from Add a device (a virtual box); a lane on the page of the DS
      await click('[data-sh-card="forest-loop"] [data-sh-source]');
      await run(`document.querySelector('dialog[open] input[value="board:A"]').click();`);
      await wait(200);
      assert.equal(await run(`return document.querySelector('dialog[open] [data-sh-role="0"]').value`), 'A8');
      await shot('window-source');
      await click('dialog[open] [data-sh-save]', 400);
      assert.match(await text('[data-sh-card="forest-loop"]'), /Hall board/);
      await run(`let s=state.settings; for (const [id,d] of [['quarry-climb','board:A'],['twin-ridge','board:A'],['harbour-sprint','board:B']])
        s={...s,stageSources:StageSources.assign(s,StageSources.stages().find(x=>x.id===id),{device:d})}; state.settings=await api.setSettings({stageSources:s.stageSources});`);
      await page('devices');
      await click('[data-sh-add]');
      await run(`document.querySelector('dialog[open] input[value="ds"]').click();`);
      await wait(150);
      await pick('dialog[open] [name="sh-model"]', 'ds200');
      await shot('window-add');
      await click('dialog[open] [data-sh-virtual]', 900);
      assert.match(await text('dialog[open]'), /The virtual DS Electronics is on/);
      await click('dialog[open] [data-sh-give]', 500);
      assert.equal(await run('return DsTiming.link.connected&&state.hwSub'), 'ds');
      await pick('[data-sh-lane="lane:1"]', 'snow-pass||lap');
      assert.deepEqual(await run(`return state.settings.stageSources['snow-pass'].roles`), [{ role: 'lap', device: 'ds', input: 'lane:1' }]);
      // a stage with a standing start keeps it, with the lights on the screen, and nothing is asked
      const before = await run(`return state.settings.stageSources`);
      await pick('[data-sh-lane="lane:2"]', 'forest-loop||lap');
      assert.equal(await run(`return !!document.querySelector('dialog[open]')`), false);
      assert.deepEqual(await run(`const s=state.settings.stageSources['forest-loop']; return [s.device,!!s.flying]`), ['ds', false]);
      assert.match(await text('#sh-lanes'), /standing start, lights on the screen/);
      await run(`state.settings=await api.setSettings({stageSources:${JSON.stringify(before)}}); document.querySelectorAll('dialog[open]').forEach(d=>d.close());`);
      await page('ds');
      assert.ok(!(await run(`return [...document.querySelectorAll('[data-sh-lane="lane:1"] option')].some(o=>/Quarry|Harbour/.test(o.textContent))`)), 'no point-to-point stage on a lane'); // prettier-ignore
      await shot('ds');
      await page('trackmate');
      await run("SettingsRail.show('stages')");
      await wait(300);
      await shot('trackmate');

      // ---- the sensor test ----
      await page('test');
      await click('[data-sh-tstage="quarry-climb"]');
      await run(`const t=performance.now(); Fake.pass('A','A9',t); Fake.pass('A','A10',t+3080); Fake.pass('A','A11',t+7190);`);
      await wait(200);
      assert.match(await text(), /start → split 1 3\.08[^]*split 1 → split 2 4\.11/);
      await shot('test');
      await run(`Fake.pass('A','A12',performance.now()+9000);`);
      await wait(400);
      assert.ok(await run(`return state.settings.stageSources['quarry-climb'].tested>0`), 'every sensor seen: tested');
      await click('[data-sh-tstage="twin-ridge"]');
      await run(`const t=performance.now(); Fake.pass('A','A13',t); Fake.pass('A','A14',t+1800); Fake.pass('A','A14',t+1814);`);
      await wait(300);
      assert.match(await text(), /2 pulses in 14 ms/);
      await shot('test-double');
      await click('[data-sh-blackout]');
      assert.equal(await run(`return Fake.blackout['A14']`), 50);
      // two sensors swapped
      await click('[data-sh-tstage="harbour-sprint"]');
      await run(`const t=performance.now(); Fake.pass('B','GPIO 34',t); Fake.pass('B','GPIO 32',t+900);`);
      await wait(250);
      await click('[data-sh-swap]', 400);
      // (the change is stored first: a busy computer takes longer than the click waits)
      const finish = () => run(`return state.settings.stageSources['harbour-sprint'].roles.find(r=>r.role==='finish').input`);
      for (let i = 0; i < 100 && (await finish()) !== 'GPIO 35'; i++) await wait(100);
      assert.equal(await finish(), 'GPIO 35');
      await run(`state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,StageSources.stages()[4],{roles:StageSources.suggest(StageSources.stages()[4],Devices.get('board:B'),state.settings)})});`);
      // a stage by its key
      await run(`state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,StageSources.stages()[0],{device:'keyboard'})});StageHwView.startTest('forest-loop');`);
      await run(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'F1',bubbles:true,cancelable:true}));`);
      await wait(300);
      assert.match(await text(), /✓ seen/);
      assert.ok(!(await run(`return !!document.querySelector('dialog[open]')`)), 'F1 is the stage key here, not Help');

      // ---- the evening at 20:43 ----
      await run(`const st=StageSources.stages(); let s={...state.settings,stageSources:StageSources.assign(state.settings,st[0],{device:'board:A'})};
        for (const x of st) s={...s,stageSources:StageSources.patch(s,x,{tested:Date.now()})}; state.settings=await api.setSettings({stageSources:s.stageSources});
        StageSources.provider().live=n=>LIVE[n];`);
      await run(`HwDetect.offers.push({key:'1A86:7523',port:{},info:{usbVendorId:0x1a86,usbProductId:0x7523},action:'ask',hw:null});`);
      await page('devices');
      await shot('devices');
      await run(`HwDetect.offers.length=0;`);
      const t0 = `const t=performance.now(); Fake.pass('A','A8',t-120000); Fake.pass('A','A12',t-60000); Fake.pass('A','A14',t-30000); Fake.pass('B','GPIO 32',t-90000);`;
      await run(t0);
      await page('desk');
      assert.match(await text(), /5 stages, 3 sources, all answering/i);
      await shot('desk');
      assert.equal(await run(`return RaceCheck.worst(RallyCheck.timing(StageSources.views(state.settings)))`), 'warn', 'the older sketch');
      await click('[data-sh-adv="1"]');
      await shot('desk-advanced');
      await click('[data-sh-adv=""]');
      // the status lights say it per stage
      await click('#mb-st');
      assert.match(await text('#mb-status'), /Timing · 5 stages\s+Every stage is timed/i);
      await click('#mb-st');
      // Board B goes: its key takes over; a role without a sensor
      await run(`Fake.set('B',false); const q=state.settings.stageSources; state.settings=await api.setSettings({stageSources:{...q,'twin-ridge':{...q['twin-ridge'],roles:q['twin-ridge'].roles.filter(r=>r.lane!==2)}}});`);
      await wait(400);
      assert.match(await text('[data-sh-card="harbour-sprint"]'), /Keyboard F5 took over/);
      assert.match(await text('[data-sh-card="twin-ridge"]'), /Role missing/);
      await run(`document.querySelector('#hwbox').scrollIntoView()`);
      await shot('desk-problems');
      await click('[data-sh-connect="board:B"]', 500);
      assert.equal(await run(`return Devices.get('board:B').connected`), true);

      // ---- the other pages ----
      await page('keys');
      await click('[data-sh-key="quarry-climb"]');
      await run(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'F8',bubbles:true,cancelable:true}));`);
      await wait(300);
      assert.equal(await run(`return KeyboardDevice.keyOf(StageSources.stages()[1],state.settings)`), 'F8');
      await click('[data-sh-key="quarry-climb"]');
      await run(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'F2',bubbles:true,cancelable:true}));`);
      await wait(300);
      await shot('keys');
      await page('virtual');
      await click('[data-sh-connect="virtual"]', 500);
      await shot('virtual');
      await click('[data-sh-close="virtual"]', 500);
      await page('diag');
      await shot('diag');
      // the picker of ports, with the ones in use
      await run(`void PortPicker.choose([{portId:'1',portName:'COM3',displayName:'Arduino Mega 2560',vendorId:0x2341,productId:0x42},{portId:'2',portName:'COM4',displayName:'USB Serial Port',vendorId:0x403,productId:0x6001},{portId:'3',portName:'COM6',displayName:'Standard serial over Bluetooth'},{portId:'4',portName:'COM7',displayName:'USB-SERIAL CH340',vendorId:0x1a86,productId:0x7523}],
        {used:[{name:'Hall board',usb:'2341:0042'},{name:'DS-200',usb:'0403:6001'}],fresh:['1A86:7523']}).then(x=>window.picked=x);`);
      await wait(250);
      await shot('window-ports');
      await click('dialog[open] [data-ok]');
      assert.equal(await run('return window.picked'), '4');
      await run('await dscClose();');
      assert.deepEqual(errors, [], 'no errors on the console');
      // side by side with the mockup
      const pairs = [['desk', 'desk'], ['devices', 'devices'], ['test', 'test'], ['ds', 'dstm'], ['trackmate', 'dstm'], ['keys', 'keys'], ['desk-problems', 'desk'], ['window-ports', 'devices']]; // prettier-ignore
      fs.writeFileSync(
        path.join(out, 'index.html'),
        `<!doctype html><meta charset="utf-8"><title>WP3 beside the mockup</title><style>body{margin:16px;background:#111;color:#ddd;font:14px Segoe UI}div{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}img{width:100%;border:1px solid #333}</style>${[1600, 900].flatMap(w => ['dark', 'light'].flatMap(t => pairs.map(([a, m]) => `<h2>${a} · ${w} · ${t}</h2><div><img loading="lazy" src="${a}-${w}-${t}.png"><img loading="lazy" src="mockup/${m}-${w}-${t}.png"></div>`))).join('')}`
      );
      console.log('TIMING DESK PASS: ' + out);
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (error) {
      console.error(error, errors);
      fs.writeFileSync(path.join(out, 'failure.png'), (await win.webContents.capturePage()).toPNG());
      app.exit(1);
    }
  });
});
require(path.join(repo, 'main/main'));
