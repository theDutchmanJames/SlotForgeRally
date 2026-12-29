'use strict';
// The start lights of a stage once more, on lamps of a Rally board somewhere else, in the real app on a temporary profile with two virtual boards: chosen in the
// window of what times a stage, lit by hand, kept, then a rally in Hall Control with a stage on the keys and one on a board. The board with the extra lights is
// taken away in a countdown: the start goes on. No real port is opened. Run with: npm run test:extra-lights:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('extra-lights');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'extra-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 280000);
let done = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  const errors: string[] = [];
  win.webContents.setBackgroundThrottling(false);
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(String(e.message));
  });
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    const until = async (code: string, what: string, ms = 20000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(40)) if (await run(`return !!(${code})`)) return;
      assert.fail('waited too long for ' + what);
    };
    const click = async (sel: string, ms = 300) => {
      assert.ok(await run(`const b=document.querySelector(${JSON.stringify(sel)}); const ok=!!b&&!b.disabled; if(ok) b.click(); return ok;`), 'no button ' + sel); // prettier-ignore
      await wait(ms);
    };
    const shot = async (name: string) => {
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();`);
          await wait(300);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1'), `${name} is wider than ${width} px`);
          fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      win.setContentSize(1600, 1000);
      await wait(150);
    };
    try {
      await until("typeof state!=='undefined'&&!!state.schema&&typeof HallDevices!=='undefined'", 'the app');
      await wait(1000);
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1000);
      await run("await Devices.kind('board').useVirtual();");
      await until("Devices.get('board:A')?.connected&&Devices.get('board:B')?.connected&&Devices.get('board:B').lamps().length", 'both virtual boards'); // prettier-ignore
      // a rally with standing starts, three reds; stage 1 on the virtual Mega
      await run(`const e=HallDemo.event(Date.now());e.simulated=false;e.rotation=null;e.groups=[];e.entries=e.entries.map(x=>({...x,groupId:null}));e.stages=e.stages.map(s=>({...s,overrides:{},...(s.stage===1||s.stage===2?{type:'lapLoop',startFinish:false,laps:1,lanes:1,splits:0}:{})}));
        e.overrides={run:{practice:{mode:'none'},startType:'standing',lights:{reds:3,intervalMs:600,randomDelayMs:[600,600]}},groups:{mode:'none'}};
        window.qaEvent=e;const own=e.stages.map(HallTiming.own);window.qaId=n=>e.stages[n-1].id;
        state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,own[0],{device:'board:A'},own)});
        await HallControl.open({event:e});await StageHwView.load();
        window.qaLit=(id,slot)=>{const o=HallDevices.boards.sim(id)?.slot(slot).outputs;if(!o)return '-';const n=[1,2,3,4,5].filter(i=>o['red'+i]).length;return o.green?'G':n===5?'S':String(n);};
        window.qaGo=(n,c,a)=>{const r=HallControl.session().command(n,c,a||{});if(r.error)throw Error(c+' '+n+': '+r.error);};
        window.qaCar=(n,i)=>{qaGo(n,'call',{entryId:qaEvent.entries[i].entryId});if(HallControl.session().hall.desk(n).data.state!=='Ready')qaGo(n,'arm');};`);
      await run(`state.tab='settings';state.settingsSub='hardware';state.hwSub='desk';await render();`);
      await wait(500);

      // ---- the choice ----
      await run('StageHwView.source(qaId(2));');
      await run(`document.querySelector('dialog[open] input[value="keyboard"]').click();`);
      await wait(200);
      const offered = await run(`return [...document.querySelectorAll('dialog[open] [data-sh-repeat]')].map(x=>x.dataset.shRepeat);`);
      assert.ok(!offered.includes('board:A|1'), 'the lights of stage 1 are not offered');
      const pick = offered.find((x: string) => x.startsWith('board:B|'));
      assert.ok(pick, 'lamps of the other board are offered: ' + offered);
      const slot = Number(pick.split('|')[1]);
      await run(`document.querySelector('dialog[open] [data-sh-lamptest="${pick}"]').click();`);
      await until(`qaLit('board:B',${slot})!=='0'`, 'the lamps that are lit by hand');
      await until(`qaLit('board:B',${slot})==='0'`, 'the end of that');
      await run(`document.querySelector('dialog[open] [data-sh-repeat="${pick}"]').click();`);
      await wait(200);
      assert.ok(await run(`return document.querySelector('dialog[open] [data-sh-repeat="${pick}"]').checked;`), 'it stays ticked');
      await run(`document.querySelector('dialog[open] .sh-reps').scrollIntoView({block:'center'});`);
      await shot('choose');
      await click('dialog[open] [data-sh-save]', 600);
      assert.deepEqual(await run('return (await api.getSettings()).lightRepeats;'), { [await run('return qaId(2)')]: [{ device: 'board:B', group: String(slot) }] }); // prettier-ignore
      // stage 1, on its own board: only the lights are changed
      await run('StageHwView.source(qaId(1));');
      const other = await run(`return [...document.querySelectorAll('dialog[open] [data-sh-repeat]')].map(x=>x.dataset.shRepeat).find(x=>x!=='${pick}'&&x!=='board:A|1');`); // prettier-ignore
      assert.ok(other, 'more lamps to choose from');
      await run(`document.querySelector('dialog[open] [data-sh-repeat="${other}"]').click();`);
      await click('dialog[open] [data-sh-save]', 600);
      assert.match(await run(`return document.querySelector('#hwbox').innerText;`), /Lights also on/i);
      await shot('desk');
      await run(`state.hwSub='devices';await render();`);
      await wait(400);
      assert.match(await run(`return document.querySelector('#hwbox').innerText;`), /also shows the lights of stage/i);
      await shot('devices');

      // ---- the rally ----
      const [oid, oslot] = other.split('|');
      await run(`window.qaSeen=[[],[]];setInterval(()=>[['board:B',${slot}],['${oid}',${oslot}]].forEach(([b,s],i)=>{const l=qaLit(b,s);if(qaSeen[i].at(-1)!==l)qaSeen[i].push(l);}),5);
        document.querySelector('#tabs [data-tab="hall"]')?.click();`);
      await wait(500);
      await run("qaCar(2,1);qaCar(1,0);qaGo(2,'start');qaGo(1,'start');");
      await until(`qaLit('board:B',${slot})==='3'`, 'three reds');
      fs.writeFileSync(path.join(out, 'hall.png'), (await win.webContents.capturePage()).toPNG());
      await until(`qaLit('board:B',${slot})==='G'&&qaLit('${oid}',${oslot})==='G'&&qaLit('board:A',1)==='G'`, 'green on all of them');
      await wait(60);
      assert.deepEqual(await run('return qaSeen;'), [['0', '1', '2', '3', 'G'], ['0', '1', '2', '3', 'G']]); // prettier-ignore

      // ---- another source and other lights while the car drives: refused, and neither is changed ----
      const before = await run('return JSON.stringify([state.settings.stageSources,state.settings.lightRepeats]);');
      assert.equal(await run('return HallControl.session().hall.desk(2).data.state;'), 'Running');
      await run(`StageHwView.source(qaId(2));document.querySelector('dialog[open] input[value="virtual"]').click();`);
      await wait(200);
      await run(`document.querySelector('dialog[open] [data-sh-repeat="${pick}"]').click();`);
      await click('dialog[open] [data-sh-save]', 500);
      assert.match(await run("return document.querySelector('dialog[open]')?.innerText||'';"), /is on stage 2/);
      await run("document.querySelector('dialog[open] button.primary, dialog[open] button').click();");
      await wait(300);
      assert.equal(await run('return JSON.stringify([state.settings.stageSources,state.settings.lightRepeats]);'), before, 'both or neither');

      // ---- the board with the extra lights is taken away in a countdown ----
      await run("for(const n of [1,2]){qaGo(n,'stop');}").catch(() => null);
      await until("[1,2].every(n=>HallControl.session().hall.desk(n).data.state!=='Countdown')", 'the runs');
      await run(`const s=HallControl.session();window.qaStage=s.hall.desk(3)?3:4;state.settings=await api.setSettings({stageSources:StageSources.assign(state.settings,StageSources.stages().find(x=>x.stage===qaStage),{device:'keyboard'}),lightRepeats:{[qaId(qaStage)]:[{device:'board:B',group:'${slot}'}]}});StageSources.provider().changed?.();`);
      await wait(400);
      await run("qaCar(qaStage,3);qaGo(qaStage,'start');");
      await until(`qaLit('board:B',${slot})==='1'`, 'the first red');
      await run("await Devices.get('board:B').close();");
      await until("HallControl.session().hall.desk(qaStage).data.state==='Running'", 'the start without that board');
      await until("/extra lights on .* do not answer/i.test(HallControl.session().scene(qaStage).message(qaStage)?.text||'')", 'the quiet word'); // prettier-ignore
      await run("await Devices.get('board:B').connect();");
      await until("Devices.get('board:B').connected", 'the board again');
      await run('await HallControl.close?.(); await HallDevices.boards.closeAll();');
      assert.deepEqual(errors, [], 'no errors on the console');
      console.log('EXTRA LIGHTS PASS: ' + out);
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
