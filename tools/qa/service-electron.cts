'use strict';
// The rally game systems in the real app, on a temporary profile, with the examples of ENGINE-SPEC §9: the service card of car 7 (13 of 30 minutes), car 5
// three minutes over its budget, the automatic service of car 2, the weather window, a card that closes when its car is called, the puncture of car 5 on
// stage 3 (52.18 + 1.22 = 53.40), a racer who chooses on a phone (over HTTP) with the desk that accepts it, and the measured times again with every system off. Pictures beside the approved preview service.html.
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Hall = require('./fixtures/hall-scene.cts'),
  Scene = require('./fixtures/service-scene.cts');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('service');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'service-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Service check: too slow'), app.exit(2)), 480000);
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
    const shot = async (name: string) => fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    const click = async (sel: string) => {
      assert.ok(
        await run(`const b=document.querySelector(${JSON.stringify(sel)});if(!b||b.disabled)return false;b.click();return true;`),
        `${sel} can be pressed`
      );
      await wait(120);
    };
    const text = (sel: string) => run(`return (document.querySelector(${JSON.stringify(sel)})?.innerText||'').replace(/\\s+/g,' ');`);
    const looks = async (name: string, height: (w: number) => number, prep = '') => {
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, height(width));
          await run(`state.settings.theme='${theme}';applyTheme();${prep}`);
          await wait(350);
          await shot(`${name}-${width}-${theme}`);
        }
      win.setContentSize(1600, 1100);
      await run(`state.settings.theme='dark';applyTheme();`);
      await wait(200);
    };
    const inside = async (sel: string) =>
      assert.ok(
        await run(`const d=document.querySelector(${JSON.stringify(sel)});return d.scrollWidth<=d.clientWidth+1;`),
        `${sel} is not wider than its window`
      );
    try {
      win.webContents.debugger.attach('1.3');
      await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
      await wait(1200);
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1100);

      // Home with the cards of the systems that are on, and the same cards in Customize
      const home = async (name: string, ...words: string[]) => {
        await run(`state.tab='home';await render();`);
        await wait(700);
        const t = await text('#homegrid');
        for (const w of words) assert.ok(t.toLowerCase().includes(w.toLowerCase()), `${w} on Home: ${t}`);
        await looks(name, w => (w > 1000 ? 2500 : 3300));
        assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), 'Home is not wider than the window');
      };

      // ---- 20:27, group A is at service ----
      await run(Hall.openScene(Scene.service()));
      await wait(500);
      assert.match(await text('.rh-sv-pill'), /Service · groups A, B/, 'Hall Control says that a group is at service');
      await looks('1-hall', () => 1100);
      await click('.rh-sv-pill');
      assert.match(await text('dialog.rh-sv'), /GROUP A · 7 CARS/i);
      await click('[data-sv-car="e7"]');
      await click('[data-sv-tyre="gravelSoft"]');
      await run(`const f=document.querySelector('[data-sv-fuel]');f.value='18';f.dispatchEvent(new Event('change',{bubbles:true}));`);
      await click('[data-sv-part="suspension"]');
      const seven = await text('.rh-sv-card');
      for (const t of ['13:00', 'of 30:00 used', '17:00 left', 'On time', '62 %', '6 min', 'fits'])
        assert.ok(seven.includes(t), `car 7: ${t} in ${seven}`);
      await looks('2-card-car7', w => (w === 900 ? 1500 : 1100));
      await inside('dialog.rh-sv');
      await click('[data-sv="done"]');
      assert.equal(await run(`return HallControl.session().hall.event().service['e7@1'].fuelL;`), 18);
      // car 2 by itself
      await click('[data-sv-car="e2"]');
      await click('[data-sv="auto"]');
      assert.match(await text('dialog.appdlg'), /keep the tyres.*3 of 30 minutes/);
      await shot('4-auto-car2');
      await click('dialog.appdlg .primary, dialog.appdlg [data-ok]');
      assert.equal(await run(`return HallControl.session().hall.event().service['e2@1'].auto;`), true);
      // car 5 over its budget
      await run(`[...document.querySelectorAll('[data-sv-park]')].find(b=>/B.*Loop 1/s.test(b.innerText)).click();`);
      await click('[data-sv-car="e5"]');
      await click('[data-sv-tyre="gravelSoft"]');
      await run(`const f=document.querySelector('[data-sv-fuel]');f.value='14';f.dispatchEvent(new Event('change',{bubbles:true}));`);
      await click('[data-sv-part="gearbox"]');
      const five = await text('.rh-sv-card');
      for (const t of ['33:00', '3:00 over', '+30.00 on the next stage', 'Leave the gearbox for later', 'Done · 3 min late'])
        assert.ok(five.includes(t), `car 5: ${t} in ${five}`);
      await looks('3-card-car5', w => (w === 900 ? 1500 : 1100));
      await click('[data-sv="done"]');
      // the weather of the night
      await click('[data-sv-tab="weather"]');
      await looks('5-weather', () => 1000);
      await inside('dialog.rh-sv');
      await click('[data-sv="close"]');

      // ---- Home, with the weather and the tyres on ----
      await run(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());`);
      await home('13-home-game', 'Weather', 'Simulated · show only', 'Tyres available', 'fitted at service', 'taken off', 'On the clock');
      await click('#hmcustom');
      assert.deepEqual(
        await run(
          `return [...document.querySelectorAll('[data-hcell] option:checked')].map(o=>o.text).filter(t=>/Weather|Tyres/.test(t));`
        ),
        ['Weather', 'Tyres available']
      );
      await shot('14-home-customize');
      await click('#hmcustom');
      await run(`state.tab='hall';await render();`);

      // ---- called: the card is closed ----
      await run(
        `const s=HallControl.session();const o=s.command(4,'call',{entryId:'e7',override:true,reason:'for the check'});if(o.error)throw new Error(o.error);`
      );
      assert.match(
        await run(`return ServicePark.give(HallControl.session(),'e7',1,{tyres:'snow',fuelL:0,repair:[]});`),
        /already been called/
      );
      // car 5 comes late out of service: the desk says it before the start
      const late = await run(
        `const s=HallControl.session(),n=RallyGame.stopsOf(RallyGame.ofScene(s.scene()),'e5')[1].next[0].stage,o=s.command(n,'call',{entryId:'e5',override:true,reason:'for the check'});if(o.error)throw new Error(o.error);await new Promise(r=>setTimeout(r,400));return document.body.innerText.replace(/\\s+/g,' ');`
      );
      assert.match(late, /3 min late from service: \+30 s · /);
      await looks('12-late-at-the-desk', () => 1700);
      const rows = await run(
        `await HallControl.session().saved();return Object.values(qaStore.kept.events)[0].service.map(r=>[r.entryId,r.loop,r.minutes,r.lateMin,r.penaltySec]);`
      );
      assert.deepEqual(rows.filter((r: [string, number]) => r[1] === 1).sort(), [['e2', 1, 3, 0, 0], ['e5', 1, 33, 3, 30], ['e7', 1, 13, 0, 0]]); // prettier-ignore
      // damage given by the Director
      await run(`window.qaDamage=ServicePark.damage(HallControl.session(),'e7');`);
      await wait(250);
      await shot('6-damage');
      await click('dialog.rh-pad [data-reason="Rolled"]');
      await click('dialog.rh-pad [data-send]');
      assert.equal(await run(`await qaDamage;return HallControl.session().hall.event().damage.length;`), 3);
      await run('await HallControl.close();');

      // ---- automatic within the service time: car 5 keeps its gearbox damage ----
      await run(Hall.openScene(Scene.service({ service: { mode: 'clock', nobodyChooses: 'inTime', budgetMin: 20 } })));
      await wait(500);
      await click('.rh-sv-pill');
      await run(`[...document.querySelectorAll('[data-sv-park]')].find(b=>/B.*Loop 1/s.test(b.innerText)).click();`);
      await click('[data-sv-car="e5"]');
      await run(`document.querySelector('[data-sv="auto"]').click();await new Promise(r=>setTimeout(r,300));`);
      assert.match(await text('dialog.appdlg[open]'), /Not everything fits in 20 minutes: the gearbox stays at level 2/);
      await shot('16-within-the-time-question');
      await run(`[...document.querySelectorAll('dialog.appdlg[open] button')].find(b=>/Apply/.test(b.textContent)).click();await new Promise(r=>setTimeout(r,300));`); // prettier-ignore
      assert.match(await text('dialog.rh-sv'), /Not everything fits in 20 minutes/);
      await looks('17-within-the-time', () => 1100);
      await inside('dialog.rh-sv');
      await run(`document.querySelector('dialog.rh-sv').close();`);
      await run('await HallControl.close();');

      // ---- the puncture of car 5 on stage 3 ----
      const seen = async (mode: string) => {
        await run(Hall.openScene(Scene.puncture(mode)));
        await wait(300);
        const r = await run(
          `const r=HallControl.session().hall.results().find(r=>r.runId==='e5@3');return [r.measuredUs,r.shownUs,r.effects.map(e=>[e.kind,e.counted])];`
        );
        return r;
      };
      let r = await seen('clock');
      await run(
        `state.settings=await api.setSettings({homeGrid:{cols:2,rows:1,boards:[{c:1,r:1,w:2,h:1,opt:{card:'ratyres',count:'5'}}]}});`
      );
      await home('15-home-puncture', 'Puncture on Stage 3', '53.40');
      await run(`state.tab='hall';await render();`);
      assert.deepEqual(r, [52184000, 53400000, [['puncture', true]]]);
      await run(`RunReview.open(HallControl.session(),'e5@3');`);
      await wait(300);
      await looks('7-review', () => 1100);
      await run(`document.querySelector('dialog.rh-dlg').close();`);
      await run(`RallyResults.open({page:'matrix'});`);
      await wait(500);
      await looks('8-matrix', () => 1300);
      await run(`RallyResults.open({page:'stage',stage:3});`);
      await wait(500);
      await looks('9-stage', () => 1300);
      await run(`document.querySelector('[data-run="e5@3"]').click();`);
      await wait(400);
      await looks('10-run', () => 1300);
      await run(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());state.tab='hall';await render();`);
      // every system off: the measured results again
      const off = await run(
        `const s=HallControl.session(),o=s.take(s.hall.recalculate({overrides:{}},s.ctx()));if(o.error)throw new Error(o.error);const x=s.hall.results();return [x.find(r=>r.runId==='e5@3').shownUs,x.every(r=>!r.effects.length)];`
      );
      assert.deepEqual(off, [52180000, true]);
      await run('await HallControl.close();');
      r = await seen('show');
      assert.deepEqual(r, [52184000, 52180000, [['puncture', false]]]);
      await run(`RallyResults.open({page:'matrix'});`);
      await wait(500);
      await shot('11-matrix-show-only');
      await run('await HallControl.close();');

      // ---- racers choose on their phone ----
      const PORT = Number(process.env.QA_PORT) || 18793; // (two of these runs at once need a port each)
      await run(`state.settings=await api.setSettings({netOn:true,netPort:${PORT}});`);
      await run(Hall.openScene(Scene.service()));
      await wait(800);
      const phone = new BrowserWindow({ show: false, width: 375, height: 812, useContentSize: true, webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'phone' + Math.random(), backgroundThrottling: false } }); // prettier-ignore
      const on = (code: string) => phone.webContents.executeJavaScript(`(async()=>{${code}})()`);
      const until = async (what: string, sel: string, re: RegExp) => {
        for (let i = 0; i < 200; i++) {
          if (re.test(await on(`return (document.querySelector(${JSON.stringify(sel)})?.innerText||'').replace(/\\s+/g,' ');`))) return;
          await wait(60);
        }
        throw new Error(`Timed out on the phone: ${what}: ` + (await on('return document.body.innerText;')));
      };
      const snap = async (name: string) => {
        for (const theme of ['dark', 'light']) {
          await on(`document.documentElement.dataset.theme='${theme}';`);
          phone.setContentSize(375, Math.min(2600, Math.max(812, await on('return document.documentElement.scrollHeight;'))));
          await wait(400);
          fs.writeFileSync(path.join(out, `${name}-${theme}.png`), (await phone.webContents.capturePage()).toPNG());
          phone.setContentSize(375, 812);
        }
        await on(`document.documentElement.dataset.theme='dark';`);
        assert.ok(await on('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is not wider than the phone`);
      };
      const tap = async (sel: string) => {
        assert.ok(await on(`const b=document.querySelector(${JSON.stringify(sel)});if(!b||b.disabled)return false;b.click();return true;`), `${sel} on the phone`); // prettier-ignore
        await wait(120);
      };
      phone.webContents.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1');
      await phone.loadURL(`http://127.0.0.1:${PORT}/`);
      await on(`localStorage.setItem('sf-rally-car','7');`);
      await until('the first page', 'body', /My car/i);
      await tap('.lp-tile[data-go=mycar]');
      await until('My car without the setting', 'body', /My time card/i);
      assert.equal(await on(`return !!document.querySelector('.lp-sv,.lp-chips');`), false, 'no card while the setting is off');
      // the switch on Live Screens
      await run(`state.tab='live';await render();document.querySelector('[data-do=network]').click();`);
      await wait(400);
      await click('[data-phone=phoneService]');
      await wait(500);
      await run(`document.querySelector('[data-phone=phoneService]').scrollIntoView({block:'center'});`);
      await wait(200);
      await looks('18-the-switch', () => 1000, `document.querySelector('[data-phone=phoneService]').scrollIntoView({block:'center'});`);
      assert.equal(await run(`return document.querySelector('[data-phone=phoneServiceNow]').checked;`), false, 'off by default');
      await run(`state.tab='hall';await render();`);
      await until('the service card', '.lp-sv', /Service card · after loop 1/i);
      await snap('19-phone-card');
      await tap('[data-pc="tyre:gravelSoft"]');
      await tap('[data-pc="part:suspension"]');
      while (!(await on(`return document.querySelector('.lp-sv-step output').textContent.startsWith('18');`))) await tap('[data-pc=more]');
      const mine = await on(`return document.querySelector('.lp-sv').innerText.replace(/\\s+/g,' ');`);
      for (const t of ['13:00', 'of 30:00 used', '17:00 left', 'On time'])
        assert.ok(mine.includes(t), `the phone of car 7: ${t} in ${mine}`);
      await snap('20-phone-chosen');
      await tap('[data-pc-send]');
      await until('that it waits', '.lp-sv-say', /Sent to the desk/);
      await snap('21-phone-sent');
      assert.equal(await run(`return HallControl.session().hall.event().service['e7@1']??null;`), null, 'a proposal');
      await wait(1200);
      assert.match(await text('.rh-sv-pill'), /1 card sent from a phone/);
      await click('.rh-sv-pill');
      assert.match(await text('.rh-sv-ask'), /Sent from a phone iPhone · Safari .*18 L, repairs: suspension.*13:00 of 30:00/);
      await looks('22-desk-proposal', w => (w === 900 ? 1500 : 1100));
      await inside('dialog.rh-sv');
      await click('[data-sv=accept]');
      assert.equal(await run(`return HallControl.session().hall.event().service['e7@1'].fuelL;`), 18);
      await until('that it was accepted', '.lp-sv-say', /The desk accepted your card/);
      await snap('23-phone-accepted');
      await run(
        `document.querySelector('dialog.rh-sv').close();const o=HallControl.session().command(4,'call',{entryId:'e7',override:true,reason:'for the check'});if(o.error)throw new Error(o.error);`
      );
      await until('My car when it is called', '.lp-news', /To the line/i);
      await tap('.lp-chips [data-tab=card]');
      await until('the closed card', '.lp-sv-say', /Closed/);
      assert.equal(
        await on(`return !!document.querySelector('[data-pc-send],[data-pc]:not(:disabled)');`),
        false,
        'nothing can be pressed any more'
      );
      await snap('24-phone-closed');
      // ---- the Director's page on a phone: nothing before the password, then the card of car 5 is refused, and the next one accepted ----
      await run(`state.settings=await api.setSettings({netPassword:'2580'});`);
      await on(`localStorage.setItem('sf-rally-car','5');location.hash='#rally';`);
      await phone.webContents.reload();
      const send = async (litres: number) => {
        await until('the first page', 'body', /My car/i);
        await tap('[data-go=mycar]');
        await until('the card of car 5', '.lp-sv', /car 5/i);
        while (!(await on(`return document.querySelector('.lp-sv-step output').textContent.startsWith('${litres}');`))) await tap('[data-pc=more]'); // prettier-ignore
        await tap('[data-pc-send]');
        await until('that it waits', '.lp-sv-say', /Sent to the desk/);
        await tap('[data-go=desk]');
      };
      await send(25);
      await tap('.lp-tile[data-go=director]');
      await until('the login', '.lp-lock', /Director/i);
      assert.equal(await on(`return !!document.querySelector('[data-ask]');`), false, 'nothing before the password');
      await on(`document.querySelector('[data-pass]').value='2580';`);
      await tap('[data-key=go]');
      await until('the card that waits', '.lp-asks', /1 waiting.*25 L/i);
      await until('the line at the top', '.lp-bar', /1 service card below/i);
      await snap('25-director-card');
      await tap('[data-ask=refuseCard]');
      await until('that it is gone', 'body', /^(?!.*Service cards from phones)/is);
      assert.equal(await run(`return HallControl.session().hall.event().service['e5@1']??null;`), null);
      await tap('[data-go=desk]');
      await send(26);
      await tap('.lp-tile[data-go=director]');
      await until('the next card', '.lp-asks', /26 L/);
      await wait(800);
      await tap('[data-ask=acceptCard]');
      await until('that it is gone', 'body', /^(?!.*Service cards from phones)/is);
      assert.deepEqual(await run(`const c=HallControl.session().hall.event().service['e5@1'];return [c.fuelL,c.by];`), [26, 'Phone, accepted by Director (phone)']); // prettier-ignore

      // ---- your run with an effect (picture H): off, by its own switch, and with the service card ----
      await run('await HallControl.close();');
      await run(`state.settings=await api.setSettings({phoneService:false});`);
      await run(Hall.openScene(Scene.puncture('clock')));
      await on(`location.hash='#rally';`);
      await phone.webContents.reload();
      await until('the first page', 'body', /My car/i);
      await tap('[data-go=mycar]');
      await until('My car', 'body', /My time card/i);
      assert.equal(await on(`return !!document.querySelector('.lp-chips,.lp-rn');`), false, 'off by default'); // prettier-ignore
      await run(`state.tab='live';await render();document.querySelector('[data-do=network]')?.click();`);
      await wait(400);
      await click('[data-phone=phoneEffects]');
      await wait(500);
      await looks('26-the-switches', () => 1000, `document.querySelector('[data-phone=phoneEffects]').scrollIntoView({block:'center'});`);
      await run(`state.tab='hall';await render();`);
      await until('the chips', '.lp-chips', /My runs.*Time card/i);
      await tap('.lp-chips [data-tab=run]');
      await until('the run', '.lp-rn', /53\.40.*Measured.*52\.18.*Puncture · lap 1, lane 2.*\+1\.22.*53\.40/i);
      assert.equal(await on(`return !!document.querySelector('.lp-rn-go,[data-tab=card]');`), false, 'no service card with this switch');
      await run(`state.settings=await api.setSettings({phoneService:true});`);
      await until('the way to the card', '.lp-rn-go', /My Service card/i);
      await snap('27-phone-your-run');
      phone.destroy();
      await run(`state.settings=await api.setSettings({netOn:false,phoneService:false,phoneEffects:false});`);
      assert.deepEqual(errors, []);
      console.log('PASS service (pictures in ' + out + ')');
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (e) {
      console.error(e, errors.slice(0, 6));
      await shot('failed').catch(() => {});
      app.exit(1);
    }
  });
});
require(path.join(repo, 'main/main'));
