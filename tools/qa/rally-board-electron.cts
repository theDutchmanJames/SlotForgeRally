'use strict';
// The pages of the Rally boards in the real app, on a temporary profile: a virtual Mega and a virtual ESP32 and the virtual DS at the same time, the pins with
// Save to the board (which waits while a stage runs), a car that finds the sensors, the outputs, the sketch as a zip, an older sketch, a new board and the wiring
// articles; every page at 1600 and 900 px, dark and light. No real port is opened. Run with: npm run test:rally-board:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('rally-board');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'board-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 480000);
const stages = require(path.join(repo, 'tests/fixtures/rally/winter-event.ts')).STAGES;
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
    const until = async (code: string, what: string, ms = 15000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(80)) if (await run(`return !!(${code})`)) return;
      assert.fail('waited too long for ' + what);
    };
    const click = async (sel: string, ms = 250) => {
      assert.ok(await run(`const b=document.querySelector(${JSON.stringify(sel)}); const ok=!!b&&!b.disabled; if(ok) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); return ok;`), 'no button ' + sel); // prettier-ignore
      await wait(ms);
    };
    const answer = async (word: string) => {
      await until(
        `[...document.querySelectorAll('dialog[open] button')].some(b=>b.textContent.trim()===${JSON.stringify(word)})`,
        'the question with ' + word
      );
      await run(`[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent.trim()===${JSON.stringify(word)}).click();`);
      await wait(250);
    };
    const page = async (id: string) => {
      await run(
        `document.querySelectorAll('dialog[open]').forEach(d=>d.close()); state.tab='settings'; state.settingsSub='hardware'; state.hwSub='${id}'; await render();`
      );
      await wait(400);
    };
    const tab = (id: string) => click(`#hwbox [data-rb-tab="${id}"]`, 300);
    const shot = async (name: string) => {
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();scrollTo(0,0);`);
          await wait(250);
          win.setContentSize(width, await run('return Math.min(2800,Math.max(1000,document.documentElement.scrollHeight));'));
          await wait(300);
          const wide = await run(`return document.documentElement.scrollWidth<=innerWidth+1 ? '' : [...document.querySelectorAll('#hwbox *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,4).map(e=>e.className||e.tagName).join(', ')||'the page'`); // prettier-ignore
          assert.equal(wide, '', `${name} is wider than ${width} px`);
          const red = await run(`return [...document.querySelectorAll('#settingsbox .btn.primary, dialog[open] .btn.primary')].filter(b=>b.offsetParent&&!b.disabled&&getComputedStyle(b).color==='rgb(255, 255, 255)'&&(!document.querySelector('dialog[open]')||b.closest('dialog'))).length;`); // prettier-ignore
          assert.ok(red <= 1, `${name}: ${red} red buttons`);
          fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      win.setContentSize(1600, 1000);
      await wait(150);
    };
    const B = 'HallDevices.boards';
    try {
      await until("typeof state!=='undefined'&&!!state.schema&&typeof HallDevices!=='undefined'", 'the app');
      await wait(1200);
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1000);
      await run(
        `StageSources.setProvider({list:()=>${JSON.stringify(stages)},title:()=>'Winter Stages – Club Night 3'}); await StageHwView.load();`
      );

      // ---- two virtual boards and the virtual DS at the same time ----
      await page('devices');
      await click('[data-sh-add]');
      await run(`document.querySelector('dialog[open] input[value="board"]').click();`);
      await wait(200);
      await click('dialog[open] [data-sh-virtual]', 1500);
      await until(`Devices.get('board:A')?.connected&&Devices.get('board:B')?.connected`, 'both virtual boards');
      await run(`document.querySelectorAll('dialog[open]').forEach(d=>d.close()); for (const [id,d] of [['forest-loop','board:A'],['quarry-climb','board:A'],['twin-ridge','board:A'],['harbour-sprint','board:B']])
        state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,StageSources.stages().find(x=>x.id===id),{device:d})});`);
      await run('await Devices.kind("ds").useVirtual();');
      await until('DsTiming.link.connected', 'the virtual DS');
      await run(
        `state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,StageSources.stages().find(x=>x.id==='snow-pass'),{device:'ds'})}); await StageHwView.load();`
      );
      await page('devices');
      assert.match(await text(), /Virtual Mega[^]*Virtual ESP32/i);
      await shot('devices');
      await page('desk');
      assert.match(await text(), /3 sources, all answering|5 stages/i);
      await shot('desk');

      // ---- the board and its pins ----
      await page('board:A');
      await tab('pins');
      await click('[data-rb-finder]', 300);
      await until(`${B}.link('board:A').lastLines.some(l=>l.out&&l.text.startsWith("F 1"))`, 'finder mode');
      await run(`${B}.sim('board:A').beam(2,'split1',true);`);
      await until(`/Last:/i.test(document.querySelector('.rbd-find').innerText)`, 'the lit pin');
      assert.match(await text('.rbd-find'), /A10[^]*Quarry|A10[^]*Stage 2/i);
      await shot('board-pins');
      await run(`${B}.sim('board:A').beam(2,'split1',false);`);
      // a pin by its wire: a slow one is warned about, and Cancel leaves everything
      await run(
        `const i=document.querySelector('[data-rb-goto]'); i.value='22'; i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));`
      );
      await wait(300);
      await shot('window-pin');
      await click('dialog[open] [data-rb-cancel]');
      assert.equal(await run(`return ${B}.changesOf('board:A').length`), 0);
      await click('.rbd-pins .rbd-freepin');
      await click('dialog[open] [data-rb-pslot="2"]');
      await click('dialog[open] [data-rb-prole="split1"]');
      await click('dialog[open] [data-rb-puse]', 400);
      assert.match(await text('.rbd-save'), /1 change is not on the board yet/);
      await shot('board-changes');
      // a stage that runs: the board keeps its pins
      await run(`${B}.link('board:A').send(RallyLink.C.arm(1));`);
      await until(`${B}.busy('board:A')`, 'the armed stage');
      await wait(1200);
      assert.equal(await run(`return document.querySelector('[data-rb-save]').disabled`), true, 'no saving while a stage is armed');
      const before = await run(`return ${B}.sim('board:A').layout().slots[1].inputs.split1.pin`);
      assert.equal(before, 'A10');
      await run(`${B}.link('board:A').send(RallyLink.C.clear(1));`);
      await until(`!${B}.busy('board:A')`, 'the free stage');
      await wait(1200);
      await click('[data-rb-save]', 300);
      await until(`!${B}.changesOf('board:A').length`, 'the saved pins');
      const now = await run(`return ${B}.sim('board:A').saved().slots[1].inputs.split1.pin`);
      assert.notEqual(now, 'A10');
      await until(
        `state.settings.stageSources['quarry-climb'].roles.find(r=>r.role==='split1').input==='${now}'`,
        'the stage to follow its pin'
      );

      // ---- find the sensors with a car ----
      await tab('find');
      await shot('board-find-start');
      await click('[data-rb-fstart]', 400);
      await run(`${B}.sim('board:A').drive(1,[{role:'lap1',ms:200},{role:'marshal',ms:600}],{holdMs:120});`);
      await until(`/Quarry Climb/i.test(document.querySelector('.rbd-part .eye').innerText)`, 'the next stage');
      await run(`${B}.sim('board:A').drive(2,[{role:'start',ms:100},{role:'split1',ms:500}]);`);
      await until(`document.querySelectorAll('.rbd-found li.ok').length===2`, 'two sensors');
      await shot('board-find');
      await click('[data-rb-fcancel]');

      // ---- the outputs ----
      await tab('outputs');
      await click('[data-rb-count="2"]', 100);
      await until(`${B}.link('board:A').slots[1]?.cause==='test'`, 'the test of the lights');
      await shot('board-outputs');
      await run(`${B}.link('board:A').send(RallyLink.C.testOff());`);
      await wait(400);
      await run(`document.querySelector('[data-rb-power="2|1"]').click();`);
      await until(`/Is the stage clear/.test(document.querySelector('dialog[open]')?.innerText||'')`, 'the question');
      assert.equal(await run(`return ${B}.sim('board:A').slot(2).outputs.power`), false, 'no power before the answer');
      await answer('Power on');
      await until(`${B}.sim('board:A').slot(2).outputs.power`, 'the power');
      await until(`!${B}.sim('board:A').slot(2).outputs.power`, 'the end of the 5 s', 9000);
      await run(`${B}.sim('board:A').marshal(2,true); setTimeout(()=>${B}.sim('board:A').marshal(2,false),150);`);
      await until(`!!document.querySelector('[data-rb-clear="2"]')`, 'the marshal stop of Quarry Climb');
      await click('[data-rb-clear="2"]');
      await until(`!${B}.sim('board:A').slot(2).outputs.red1`, 'the end of the marshal stop');

      // ---- the sketch ----
      await tab('sketch');
      await shot('board-sketch');
      const zip = await run(`let got=null; const keep=URL.createObjectURL, c=HTMLAnchorElement.prototype.click; URL.createObjectURL=b=>{got=b;return 'blob:qa'}; HTMLAnchorElement.prototype.click=function(){window.qaName=this.download}; document.querySelector('[data-rb-zip="mega"]').click(); URL.createObjectURL=keep; HTMLAnchorElement.prototype.click=c; const u=new Uint8Array(await got.arrayBuffer()); let s=''; for (const x of u) s+=String.fromCharCode(x); return {name:window.qaName,s};`); // prettier-ignore
      assert.match(zip.name, /mega.*\.zip$/i);
      for (const f of ['rally_core.h', 'board_mega.h', 'HOW-TO-UPLOAD.txt', 'PINS.txt', 'Quarry Climb'])
        assert.ok(zip.s.includes(f), 'the zip has ' + f);
      await tab('diag');
      await shot('board-diag');
      await tab('connection');
      await shot('board-connection');

      // ---- the ESP32, a Nano with an older sketch, a new Uno ----
      await page('board:B');
      await tab('pins');
      await shot('esp32-pins');
      await run(`const nano=RallyBoardSim.createSim({board:'nano',layout:RallyLink.readyLayouts('nano').find(x=>x.key==='laps2').layout,id:'C',uid:'5A5A0001',name:'Start box',version:'0.9.0',features:['seq','held','xb','finder','test','chain','name']});
        await ${B}.kind.usePort(nano.asPort(),{name:'virtual'}); const uno=RallyBoardSim.createSim({board:'uno'}); await ${B}.kind.usePort(uno.asPort(),{name:'virtual'});`);
      await until(`Devices.get('board:C')?.connected&&Devices.get('board:D')?.connected`, 'two more boards');
      assert.equal(await run(`const s=Devices.get('board:C').status; return s.state+' '+s.text+' '+!!s.silent`), 'warn Older sketch false');
      await page('board:C');
      await tab('sketch');
      await shot('nano-older');
      await tab('pins');
      await shot('nano-pins');
      await page('board:D');
      await tab('connection');
      assert.match(await text(), /This is Board D/i);
      await shot('uno-new');
      await click('.rbd-new [data-rb-ready]', 400);
      assert.match(await text('.rbd-save'), /not on the board yet/);

      // ---- the sensor and outputs test of a stage ----
      await run("StageHwView.startTest('quarry-climb'); StageHwView.open('test');");
      await wait(500);
      await click('[data-sh-walk]', 100);
      await until(`document.querySelectorAll('.sh-wk.ok').length===4`, 'the whole stage');
      assert.match(await text(), /Its outputs/i);
      await shot('stage-test');
      await click('[data-sh-out="countdown"]', 300);
      await until(`${B}.link('board:A').slots[1]?.cause==='test'`, 'the countdown');
      await run(`${B}.link('board:A').send(RallyLink.C.testOff());`);

      // ---- the articles ----
      for (const id of ['rallyboard', 'rallywiremega', 'rallywirenano', 'rallywireesp', 'rallysafety'])
        assert.ok(await run(`return Help.folders().some(f=>f.id==='${id}')`), id);
      const help = await run(
        `return typeof openHelp==='function'?'openHelp':typeof HelpDesk!=='undefined'?Object.keys(HelpDesk).join():''`
      );
      await run(`document.body.insertAdjacentHTML('beforeend','<div id="qa-help" style="position:fixed;inset:0;z-index:99;overflow:auto;background:var(--panel);padding:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(420px,1fr));gap:20px"></div>'); document.getElementById('qa-help').innerHTML=Help.folders().filter(f=>/^rally/.test(f.id)).map(f=>'<article><h2>'+f.title+'</h2>'+f.body+'</article>').join('');`); // prettier-ignore
      win.setContentSize(1600, 2000);
      await wait(400);
      fs.writeFileSync(path.join(out, 'help-wiring.png'), (await win.webContents.capturePage()).toPNG());
      await run(`document.getElementById('qa-help').remove();`);
      console.log('help:', help);
      await run(`await ${B}.closeAll(); await dscClose();`);
      assert.deepEqual(errors, [], 'no errors on the console');
      console.log('RALLY BOARD PASS: ' + out);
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
