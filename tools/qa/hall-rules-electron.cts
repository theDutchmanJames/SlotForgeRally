'use strict';
// The rules and the choices of Hall Control in the real app, on a temporary profile with the sample night (tools/qa/fixtures/load-rally.cts, state 'now'):
//   App Settings › Rally Director (keys, reasons, notes, the pads of the Director page); a desk with its own keys; Run review with a rule of the
//   rulebook; a check at check-in that fails after the car has driven; the Director page of a phone with its own pads and an own penalty.
// Run with: npm run test:hall-rules:electron
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('hall-rules'),
  PORT = Number(process.env.QA_PORT) || 18797;
type Any = any; // the engine's records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'hall-rules-')),
    made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'now'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 300000, env: { ...process.env, SF_QA_DATA: data } }); // prettier-ignore
  if (r.status !== 0) {
    console.error(`Hall rules failed (${r.status ?? 'too slow'}).`);
    process.exit(1);
  }
  require('./qa-completion.cts').complete();
} else {
  const { app, BrowserWindow } = require('electron');
  const data = process.env.SF_QA_DATA!;
  fs.mkdirSync(out, { recursive: true });
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('Hall rules: too slow'), app.exit(2)), 520000);
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error') errors.push(String(e.message));
    });
    win.webContents.on('did-finish-load', async () => {
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      const js = (w: Electron.BrowserWindow, code: string): Promise<Any> => w.webContents.executeJavaScript(`(async()=>{${code}})()`),
        run = (code: string) => js(win, code),
        q = JSON.stringify;
      async function until(f: () => Promise<Any>, what: string, ms = 20000) {
        for (const t0 = Date.now(); !(await f()); await wait(150)) if (Date.now() - t0 > ms) throw Error('Too slow, or not there: ' + what);
      }
      const shot = async (name: string, w = win) => {
        await wait(350);
        fs.writeFileSync(path.join(out, name + '.png'), (await w.webContents.capturePage()).toPNG());
        assert.ok(await js(w, 'return document.documentElement.scrollWidth<=innerWidth+1;'), name + ' is not wider than its window');
      };
      const press = (k: string) => run(`(document.activeElement||document.body).dispatchEvent(new KeyboardEvent('keydown',{key:${q(k)},bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,250));`); // prettier-ignore
      const set = (sel: string, value: string | boolean) => run(`const f=document.querySelector(${q(sel)});if(!f)throw Error(${q('Not there: ' + sel)});if(typeof ${q(value)}==='boolean')f.checked=${q(value)};else f.value=${q(value)};f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,250));`); // prettier-ignore
      const click = (sel: string, w = win) => js(w, `const b=[...document.querySelectorAll(${q(sel)})].pop();if(!b||b.disabled)throw Error(${q('Cannot press: ' + sel)});b.click();await new Promise(r=>setTimeout(r,450));`); // prettier-ignore
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        // (an own penalty and an own bonus in the rulebook of this rally)
        await run(`await HallControl.resume();await new Promise(r=>setTimeout(r,900));`);
        await until(() => run(`return !!HallControl.session();`), 'the hall');
        await run(`const s=HallControl.session(),o=s.take(s.hall.recalculate({overrides:{...s.hall.event().overrides,penalties:{...(s.hall.event().overrides.penalties||{}),own:[{label:'Cut the track',sec:7},{label:'Best helper',sec:-2}]},control:{...(s.hall.event().overrides.control||{}),scrutineering:true}}},s.ctx()));if(o.error)throw Error(o.error);`); // prettier-ignore

        // ---- App Settings › Rally Director ----
        await run(`document.querySelector('#tabs [data-id=settings]').click();await new Promise(r=>setTimeout(r,500));state.settingsSub='director';renderSettings();await new Promise(r=>setTimeout(r,500));document.querySelectorAll('#settingsbox details').forEach(d=>d.open=true);`); // prettier-ignore
        await click('[data-hall-key="call"]');
        await press('p');
        await until(() => run(`return !!document.querySelector('dialog.appdlg[open]');`), 'why not this key');
        assert.match(await run(`return document.querySelector('dialog.appdlg[open]').innerText;`), /key of Practice/);
        await click('dialog.appdlg[open] .btn.primary');
        await click('[data-hall-key="call"]');
        await press('x');
        await set('[data-hall-reasons="penalty"]', 'Moved a barrier\nCut the track');
        await set('[data-hall-own-notes]', 'Lost a wheel');
        await set('[data-hall-note="marshalSlow"]', false);
        await set('[data-director-pad="max"]', false);
        await set('[data-director-pad="dnf"]', true);
        await set('[data-director-pad="points"]', true);
        await until(() => run(`return !!state.settings.directorPads?.includes('points');`), 'the pad for points is saved');
        await set('#pad-champ', '3, 0.5');
        await until(() => run(`return JSON.stringify(state.settings.padChamp)==='[0.5,3]';`), 'the steps of the points');
        await until(() => run(`return !!state.settings.directorPads?.includes('dnf');`), 'the last choice is saved');
        const s: Any = await run(`return (await api.settings()).hallKeys?await api.settings():state.settings;`).catch(() =>
          run('return state.settings;')
        );
        assert.deepEqual([s.hallKeys, s.hallNotes, s.hallReasons.penalty], [{ call: 'X' }, { off: ['marshalSlow'], own: ['Lost a wheel'] }, ['Moved a barrier', 'Cut the track']]); // prettier-ignore
        assert.ok(!s.directorPads.includes('max') && s.directorPads.includes('dnf'));
        for (const width of [1600, 700]) {
          win.setContentSize(width, 1000);
          for (const [id, name] of [
            ['reasons', 'Reasons'],
            ['notes', 'Marshal notes'],
            ['keys', 'Keys of Hall Control'],
            ['pads', 'Director page']
          ]) {
            // prettier-ignore
            await run(`const n=[...document.querySelectorAll('button')].find(b=>b.offsetParent&&b.innerText.trim().startsWith(${q(name)}));if(!n)throw Error('Not in the list: ${name}');n.click();await new Promise(r=>setTimeout(r,400));`); // prettier-ignore
            assert.ok(await run(`const x=document.querySelector('#settings-director-${id}-section');return !!x&&x.offsetHeight>60;`), name + ' is shown'); // prettier-ignore
            await shot(`1-settings-${id}-${width}`);
          }
        }
        win.setContentSize(1600, 1000);

        // ---- the desk ----
        await run(
          `document.querySelector('#tabs [data-id=hall]').click();await new Promise(r=>setTimeout(r,900));HallControl.setFocus(3);`
        );
        const text = (sel: string, w = win) => js(w, `return document.querySelector(${q(sel)})?.innerText.replace(/\\s+/g,' ')||'';`);
        assert.equal(await text('[data-desk="3"] [data-cap="call"] kbd'), 'X');
        assert.match(await text('.rh-keys'), /X call P practice/);
        await run(`HallControl.setZoom(3);`);
        await wait(300);
        assert.ok(await run(`return !!document.querySelector('[data-note-word="Lost a wheel"]')&&!document.querySelector('[data-note-kind="marshalSlow"]');`), 'the words of a note'); // prettier-ignore
        assert.match(await text('[data-desk="3"]'), /Marshal: \d+ .+, then \d+ /, 'who marshals, on the desk');
        await shot('2-desk');
        await run(`HallControl.setZoom(null);`);
        await until(async () => /Marshal \d+ /.test(await text('[data-rot="cell"][data-stage="3"]')), 'who marshals, on the strip');
        await shot('2-hall');
        await run(`HallControl.setZoom(null);`);

        // ---- Run review: a rule of the rulebook ----
        await run(`RunReview.open(HallControl.session(),'e3@1',{mode:'penalty'});await new Promise(r=>setTimeout(r,300));`);
        assert.ok(await run(`return !!document.querySelector('[data-reason="Moved a barrier"]');`), 'the reasons of the club');
        await click('dialog[open] [data-rule="own:Cut the track"]');
        await until(async () => /41\.86 → 48\.86/.test(await text('dialog[open] [data-at="effect"]')), 'what it moves');
        await shot('3-review-rule');
        await click('dialog[open] [data-save]');
        assert.deepEqual(await run(`return HallControl.session().hall.results().find(r=>r.runId==='e3@1').penalties.map(p=>[p.label,p.us/1e6,p.source]);`), [['Cut the track', 7, 'own']]); // prettier-ignore

        // ---- the printed sheet: who marshals first ----
        const paper: string = await run(`const s=HallControl.session();return EventPaper.groups(s.hall.event(),s.hall.cfg());`);
        assert.equal((paper.match(/Marshal first: \d+ /g) || []).length, 20, 'four groups on five stages');
        const sheet = new BrowserWindow({ show: false, width: 1120, height: 1400, useContentSize: true, webPreferences: { offscreen: true } }); // prettier-ignore
        fs.writeFileSync(path.join(out, 'sheet.html'), paper);
        await sheet.loadFile(path.join(out, 'sheet.html'));
        await shot('7-sheet', sheet);
        sheet.destroy();

        // ---- check-in: a car that is not as it was inspected ----
        const id = await run(`return HallControl.session().hall.event().id;`);
        const car = await run(`const h=HallControl.session().hall;return h.event().entries.find(e=>h.sinceInspection(e.entryId).length>1&&!h.view(0).desks.some(d=>d.entryId===e.entryId)).entryId;`); // prettier-ignore
        await run(`await RallySetup.open({eventId:${q(id)},page:'checkin'});await new Promise(r=>setTimeout(r,900));`);
        await click(`[data-do="car"][data-id="${car}"]`);
        await run(`const f=document.querySelector('dialog[open] [data-in^="value|"]');f.value='99';f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,300));`); // prettier-ignore
        if (await run(`const b=document.querySelector('dialog[open] [data-do="all-pass"]');return !!b&&!b.disabled;`))
          await click('dialog[open] [data-do="all-pass"]');
        await click('dialog[open] [data-do="ok"]');
        await until(async () => /Wrong configuration\?/i.test(await text('dialog.rh-pad[open]')), 'the question');
        assert.match(await text('dialog.rh-pad[open]'), /excluded from the rally/);
        await shot('4-check-in');
        await click('dialog.rh-pad[open] [data-send]');
        await until(() => run(`return HallControl.session().hall.results().some(r=>r.entryId===${q(car)}&&r.status==='EXC');`), 'the car is excluded'); // prettier-ignore

        // ---- the Director page of a phone ----
        await run(
          `document.querySelector('#tabs [data-id=hall]').click();state.settings=await api.setSettings({netPassword:'2580',netPort:${PORT},netOn:true});await LiveHost.readNetwork();`
        );
        const phone = new BrowserWindow({ show: false, width: 375, height: 900, useContentSize: true, webPreferences: { offscreen: true, contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'phone' } }); // prettier-ignore
        await phone.loadURL(`http://127.0.0.1:${PORT}/`);
        await until(() => js(phone, `return !!document.querySelector('.lp-tile[data-go=director]');`), 'the rally on a phone');
        await click('.lp-tile[data-go=director]', phone);
        await js(phone, `for(const k of ['2','5','8','0','go'])document.querySelector('[data-key="'+k+'"]').click();`);
        await until(() => js(phone, `return !!document.querySelector('.lp-caps');`), 'logged in');
        const caps = await js(phone, `return [...document.querySelectorAll('.lp-caps [data-cap]')].map(b=>b.dataset.cap);`);
        assert.ok(caps.includes('dnf') && !caps.includes('max'), 'the pads that were chosen: ' + caps);
        await shot('5-phone-pads', phone);
        const stage = await js(phone, `for(const b of [...document.querySelectorAll('.lp-stages [data-tab]')]){document.querySelector('.lp-stages [data-tab="'+b.dataset.tab+'"]').click();await new Promise(r=>setTimeout(r,150));if(document.querySelector('[data-fix]'))return Number(b.dataset.tab);}return 0;`); // prettier-ignore
        assert.ok(stage, 'a stage with a last car');
        const fix = await js(phone, `return document.querySelector('[data-fix]').dataset.fix;`);
        await click('[data-fix]', phone);
        await js(phone, `const f=document.querySelector('dialog[open] [name=what]');f.value='penalty';f.dispatchEvent(new Event('change',{bubbles:true}));`); // prettier-ignore
        await shot('6-phone-penalty', phone);
        await js(phone, `const f=document.querySelector('dialog[open] [name=what]');f.value='own:Best helper';f.dispatchEvent(new Event('change',{bubbles:true}));`); // prettier-ignore
        assert.equal(await js(phone, `return document.querySelector('dialog[open] [name=reason]').value;`), 'Best helper');
        await shot('6-phone-rule', phone);
        await click('dialog[open] [value=ok]', phone);
        await until(() => run(`return HallControl.session().hall.results().find(r=>r.runId===${q(fix + '@' + stage)}).penalties.some(p=>p.label==='Best helper'&&p.us===-2e6);`), 'the bonus of the phone'); // prettier-ignore
        // ---- championship points: given on the phone and in Results, taken off in Results ----
        const points = () => run(`return HallControl.session().hall.event().points||[];`);
        await click('.lp-caps [data-cap="points"]', phone);
        await click('dialog[open] [data-pts="-3"]', phone);
        await js(phone, `document.querySelector('dialog[open] [name=reason]').value='Late for the start';`);
        await shot('10-phone-points', phone);
        await click('dialog[open] [value=ok]', phone);
        await until(async () => (await points()).length === 1, 'the points of the phone');
        assert.deepEqual([(await points())[0].pts, (await points())[0].by], [-3, 'Director (phone)']);
        await run(`await RallyResults.open({page:'championship'});`);
        await until(() => run(`return !!document.querySelector('[data-points="given-points:1"]');`), 'the points on the page');
        await click('[data-do="give-points"]');
        await click('dialog[open] [type=submit]');
        assert.match(await text('dialog[open]'), /Type the points as a number/);
        await click('dialog[open] [data-pts="0.5"]');
        await click('dialog[open] [type=submit]');
        assert.match(await text('dialog[open]'), /Write the reason down/);
        await set('dialog[open] [name=reason]', 'Built the track');
        await shot('11-results-give');
        await click('dialog[open] [type=submit]');
        await until(async () => (await points()).length === 2, 'the points of Results');
        await click('[data-points="given-points:1"]');
        await set('dialog[open] textarea', 'It was not his fault');
        await click('dialog[open] [type=submit]');
        await until(() => run(`return !!HallControl.session().hall.event().waived?.includes('given-points:1');`), 'taken off');
        await until(() => run(`return document.querySelector('[data-points="given-points:1"]')?.dataset.how==='on';`), 'the page shows it');
        await shot('12-results-points');
        await run(`document.querySelector('#tabs [data-id=hall]').click();await new Promise(r=>setTimeout(r,500));`);
        // ---- two cars at once on a two-lane stage: a lane at a time on the desk, both on the phone ----
        await run(`await HallControl.close();const e=HallDemo.event(Date.now());e.stages=e.stages.map(s=>s.stage===1?{...s,type:'crossover',laps:2,crossoverMode:'parallel',startFinish:false,splits:0}:s);await HallControl.open({event:e});document.querySelector('#tabs [data-id=hall]').click();await new Promise(r=>setTimeout(r,900));HallControl.setFocus(1);`); // prettier-ignore
        await until(() => run(`return document.querySelectorAll('[data-desk="1"] [data-lane]').length===2;`), 'the two lanes');
        await run(`const s=HallControl.session(),[a,b]=s.hall.desk(1,1)&&s.scene(1).view.desks[0].order;for(const [l,id] of [[1,a],[2,b]])for(const [c,x] of [['call',{entryId:id,override:true,reason:'test'}],['arm',{}],['start',{}]]){const o=s.command(1,c,{...x,lane:l});if(o.error)throw Error(o.error);}`); // prettier-ignore
        await until(() => run(`return [1,2].every(l=>HallControl.session().hall.desk(1,l).data.state==='Running');`), 'both cars run');
        const plate = () => text('[data-desk="1"] [data-part="car"]'),
          one = await plate();
        await shot('8-lanes');
        await click('[data-desk="1"] [data-lane="2"]');
        await until(async () => (await plate()) !== one, 'the car of lane 2');
        await run(`HallControl.setZoom(1);`);
        await until(() => run(`return document.querySelectorAll('[data-desk="1"] [data-lane]').length===2;`), 'the lanes, zoomed');
        await shot('8-lane-zoomed');
        await run(`HallControl.setZoom(null);`);
        await until(() => js(phone, `return !!document.querySelector('[data-tab="1/2"]');`), 'both lanes on the phone');
        await click('[data-tab="1/2"]', phone);
        await shot('9-phone-lane', phone);
        // ---- a car leaves too early, gets its penalty and drives on: the phone asks what its next crossing was, below the buttons, and can say it ----
        await run(`await HallControl.close();const e=HallDemo.event(Date.now());e.overrides={...e.overrides,run:{...e.overrides?.run,jump:{mode:'penalty'}}};await HallControl.open({event:e});document.querySelector('#tabs [data-id=hall]').click();await new Promise(r=>setTimeout(r,900));
          const s=HallControl.session(),real=s.hall.crossing,mine=()=>s.hall.runs().find(r=>r.stage===1)?.attempts.at(-1);window.firstRun=()=>({flags:mine()?.timing?.flags||[],was:mine()?.startWas,state:s.hall.desk(1).data.state});
          s.hall.crossing=c=>c.stage===1&&mine()?.greenUs&&c.tUs>=mine().greenUs&&c.tUs-mine().greenUs<1e6?{out:[],notices:[],changed:{stages:[],runs:[]}}:real(c);
          for(const c of ['next','arm','start']){const o=s.command(1,c);if(o.error)throw Error(o.error);}
          await new Promise(r=>setTimeout(r,600));s.take(real({stage:1,role:'lap',tUs:s.clock.nowUs(),source:'sim'}));`); // prettier-ignore
        await until(() => js(phone, `return !!document.querySelector('[data-tab="1"]');`), 'the new rally on the phone');
        await click('[data-tab="1"]', phone);
        const where = () => js(phone, `return [...document.querySelectorAll('.lp-caps [data-cap]')].map(b=>Math.round(b.getBoundingClientRect().top)).join();`); // prettier-ignore
        const card = () =>
            js(phone, `return Math.round(document.querySelector('.lp-caps').previousElementSibling.getBoundingClientRect().height);`),
          before = await card();
        await until(
          () => js(phone, `return document.querySelectorAll('.lp-first [data-was]').length===2;`),
          'the question on the phone',
          60000
        );
        assert.match(
          await text('.lp-first', phone),
          /Left early: was its next crossing of the line the start, or a lap\? It was the start It was a lap/
        );
        assert.match(await text('.lp-stages [data-tab="1"]', phone), /Question/i, 'and in the tab of the stage, always in view');
        assert.match(await text('[data-desk="1"]'), /Left early: was its next crossing/i, 'and on the desk');
        // (with and without the question, at one moment: the card above the buttons grows by itself when the car passes a lap)
        console.log('stage card on the phone: ' + before + ' px before the first lap, ' + (await card()) + ' px after it');
        const places = await where();
        await js(phone, `document.querySelector('.lp-first').style.display='none';`);
        const without = await where();
        await js(phone, `const x=document.querySelector('.lp-first');if(x)x.style.display='';`);
        assert.equal(places, without, 'the question does not move the buttons of the stage');
        assert.ok(await js(phone, `return document.documentElement.scrollWidth<=innerWidth&&[...document.querySelectorAll('.lp-first button')].every(b=>b.scrollWidth<=b.clientWidth+1);`), 'it fits on a phone'); // prettier-ignore
        await shot('13-phone-first', phone);
        await click('.lp-first [data-was="start"]', phone);
        await until(async () => (await run(`return firstRun();`)).was === 'start', 'the answer of the phone');
        assert.deepEqual((await run(`return firstRun();`)).flags, ['startAfterEarly']);
        await until(() => js(phone, `return document.querySelector('.lp-first [data-was="start"]')?.getAttribute('aria-pressed')==='true';`), 'the phone shows it'); // prettier-ignore
        assert.ok(await run(`return HallControl.session().hall.audit().some(a=>a.action==='startWas'&&a.by==='Director (phone)');`), 'the audit trail'); // prettier-ignore
        await shot('14-phone-first-said', phone);
        // ---- a small phone: no button moves through whole runs ----
        await require('./fixtures/phone-still.cts').still({ js, run, until, click, shot, phone });
        phone.destroy();
        assert.deepEqual(errors, [], 'no errors on the console');
        console.log('HALL RULES PASS: ' + out);
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        app.exit(0);
      } catch (error) {
        console.error(error, errors);
        fs.writeFileSync(path.join(out, 'failed.png'), (await win.webContents.capturePage()).toPNG());
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main/main'));
}
export type {};
