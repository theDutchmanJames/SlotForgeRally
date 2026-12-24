'use strict';
// The rules of the rally game systems in the real app, on a temporary profile with the sample rally in SQLite: the section of the rulebook editor (Default,
// Rally game night, Simple and Advanced), a rulebook made and read back, and the page of Scoring explained. Then a service card kept in Hall Control: the
// app is closed and started again on the same database, and the card, its minutes and its penalty must be there. Pictures beside rally-setup.html §5.
// Run with: node tools/node-ts.cts tools/qa/game-rules-electron.cts
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('game-rules');
type Any = any; // what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'game-rules-')),
    node = (args: string[], more: Any = {}) => spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), ...args], { cwd: repo, encoding: 'utf8', timeout: 300000, ...more }); // prettier-ignore
  const made = node([path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'now']);
  assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  for (const step of ['rules', 'keep', 'again']) {
    const r = node(['--electron', __filename], { stdio: 'inherit', env: { ...process.env, SF_QA_DATA: data, SF_QA_STEP: step } });
    if (r.status !== 0) {
      console.error(`Game rules failed at "${step}" (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  // the table itself, read without the app
  const at = JSON.parse(fs.readFileSync(path.join(data, 'at.json'), 'utf8')),
    root = path.join(data, 'slotforge-rally', 'sqlite'),
    file = (fs.readdirSync(root, { recursive: true }) as string[])
      .map(f => path.join(root, f))
      .find(f => path.basename(f) === 'working.sqlite');
  assert.ok(file, 'the database of the profile');
  const db = new (require('node:sqlite').DatabaseSync)(file, { readOnly: true }),
    row = db.prepare('SELECT tyres,fuelL,minutes,json FROM rally_service WHERE eventId=? AND entryId=? AND loop=?').get('winter-3', at.entryId, at.loop); // prettier-ignore
  db.close();
  assert.ok(row, 'the service stop is a row of rally_service');
  assert.deepEqual([row.tyres, row.fuelL, JSON.parse(row.json).card.fuelL], ['snow', 21, 21]);
  console.log(`rally_service: car ${at.entryId} after loop ${at.loop}, ${row.minutes} minutes`);
  console.log('GAME RULES PASS: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app } = require('electron');
  const data = process.env.SF_QA_DATA!,
    step = process.env.SF_QA_STEP;
  fs.mkdirSync(out, { recursive: true });
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  setTimeout(() => (console.error('Game rules check: too slow'), app.exit(2)), 240000);
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error') errors.push(String(e.message));
    });
    win.webContents.on('did-finish-load', async () => {
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      const q = JSON.stringify,
        run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`),
        TOP = `([...document.querySelectorAll('dialog[open]')].pop()||document.querySelector('.rq')||document.body)`,
        text = () => run(`return ${TOP}.innerText.replace(/\\s+/g,' ');`) as Promise<string>;
      const click = async (sel: string) => {
        // (a busy computer draws the page later)
        let ok = false;
        for (let i = 0; i < 40 && !ok; i++) {
          ok = await run(`const b=${TOP}.querySelector(${q(sel)});if(!b||b.disabled)return false;b.click();return true;`);
          if (!ok) await wait(200);
        }
        assert.ok(ok, sel + ' can be pressed');
        await wait(450);
      };
      const looks = async (name: string, tall = 1000) => {
        for (const width of [1600, 900])
          for (const theme of ['dark', 'light']) {
            win.setContentSize(width, tall);
            await run(`state.settings.theme='${theme}';applyTheme();`);
            await wait(350);
            const wide = await run(`return [document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('dialog[open] main,dialog[open] .gs-box,.sx')].map(x=>x.scrollWidth-x.clientWidth)];`); // prettier-ignore
            assert.ok(wide.every((n: number) => n <= 1), `${name} is wider than ${width} px: ${wide}`); // prettier-ignore
            assert.ok((await run(`return [...${TOP}.querySelectorAll('.btn.primary')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
            fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
          }
        win.setContentSize(1600, 1000);
        await run(`state.settings.theme='dark';applyTheme();`);
        await wait(200);
      };
      // (the window of the editor is as high as its content for the pictures)
      const whole = (on: boolean) => run(`document.getElementById('qa-tall')?.remove();if(${on}){const s=document.createElement('style');s.id='qa-tall';s.textContent='html dialog.ru-editor{height:96vh!important;max-height:none!important}';document.head.append(s);}`); // prettier-ignore
      const CARD = { tyres: 'snow', fuelL: 21, repair: ['gearbox'] as string[] };
      const stored = () => run(`const s=HallControl.session();const x=RallyGame.ofScene(s.scene());return RallyGame.rows(x);`);
      try {
        await wait(1300);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        if (step === 'rules') {
          await run(`document.querySelector('#tabs [data-id=setup]').click();await new Promise(r=>setTimeout(r,900));`);
          await click('[data-do="sub"][data-id="rulebooks"]');
          await looks('20-rulebooks');
          await run(
            `document.querySelector('.ru-card.ru-def [data-do="edit"],.ru-card.ru-def [data-do="open"],.ru-card.ru-def .btn').click();await new Promise(r=>setTimeout(r,500));`
          );
          await click('[data-do="group"][data-id="game"]');
          assert.match(await text(), /With everything off, a run is just its measured time/);
          assert.ok(
            await run(`return [...document.querySelectorAll('.gs-all button')].every(b=>b.disabled);`),
            'the Default rulebook cannot be changed'
          );
          await looks('21-default-off');
          await click('[data-do="close"]');
          await click('[data-do="book-game"]');
          await click('[data-do="group"][data-id="game"]');
          assert.match(await text(), /Show only: the systems are on the screens/);
          await click('[data-in="game.tyres.mode"][data-v="clock"]');
          await click('[data-in="game.damage.mode"][data-v="clock"]');
          assert.match(await text(), /On the clock adds the effect to the measured time/);
          await whole(true);
          await looks('22-game-simple', 2100);
          await click('[data-level="advanced"]');
          await looks('23-game-advanced', 3600);
          await whole(false);
          await click('[data-in="game.tyres.punctureBasePct|on"]');
          await click('[data-in="game.service.loops"][data-by="1"]');
          await run(`const f=${TOP}.querySelector('[data-rv="game.tyres.table|gravelSoft.tarmac"]');f.value='3.5';f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,300));`); // prettier-ignore
          await click('[data-do="save"]');
          const book = await run(`return (await api.list('rulebooks')).find(r=>r.name==='Rally game night');`),
            c = await run(`return RallyRulebook.resolve(RallyRecords.rulebookOf(${q(book)})).cfg.game;`);
          assert.deepEqual(
            [c.service.mode, c.fuel.mode, c.tyres.mode, c.damage.mode, c.weather.mode],
            ['show', 'show', 'clock', 'clock', 'show']
          );
          assert.deepEqual([c.tyres.punctureBasePct, c.service.loops, c.tyres.table.gravelSoft.tarmac, c.luck.random], [0, 3, 3.5, true]);
          await run(`SettingsSheet.setLevel('simple');`);
          // Scoring explained
          await run(`document.querySelectorAll('dialog[open]').forEach(d=>d.close());state.tab='settings';state.settingsSub='scoring';await render();await new Promise(r=>setTimeout(r,600));document.querySelector('[data-sx-topic="game"]').click();`); // prettier-ignore
          assert.match(await run(`return document.querySelector('#settingsbox').innerText.replace(/\\s+/g,' ');`), /Stage time 55\.44/);
          await looks('24-scoring', 1500);
        } else {
          await run(`await HallControl.openStored('winter-3');`);
          await wait(700);
          assert.equal(await run(`return HallControl.session().store?.kind||'app';`), 'app');
          if (step === 'keep') {
            const o = await run(
              `const s=HallControl.session(),r=s.take(s.hall.recalculate({overrides:{game:{service:{mode:'clock',loops:5},fuel:{mode:'show'},tyres:{mode:'clock'},damage:{mode:'clock'},weather:{mode:'show'}}}},s.ctx()));return r?.error||'';`
            );
            assert.equal(o, '');
            // a car that is between two loops now, through the function of the card's own button
            const at = await run(
              `const s=HallControl.session(),x=RallyGame.ofScene(s.scene());for(const e of x.event.entries)for(const t of RallyGame.stopsOf(x,e.entryId))if(t.loop&&t.state==='open')return {entryId:t.entryId,loop:t.loop};return null;`
            );
            assert.ok(at, 'a car is at service');
            const why = await run(`const s=HallControl.session(),r=ServicePark.give(s,${q(at.entryId)},${at.loop},${q(CARD)});await s.saved();return typeof r==='string'?r:r?.error||'';`); // prettier-ignore
            assert.equal(why, '');
            fs.writeFileSync(path.join(data, 'at.json'), JSON.stringify(at));
          }
          const at = JSON.parse(fs.readFileSync(path.join(data, 'at.json'), 'utf8')),
            own = await run(`return HallControl.session().hall.event().service[${q(at.entryId + '@' + at.loop)}];`);
          assert.deepEqual([own.tyres, own.fuelL, own.repair], [CARD.tyres, CARD.fuelL, CARD.repair]);
          const rows = (await stored()).filter((r: Any) => r.entryId === at.entryId && r.loop === at.loop);
          assert.equal(rows.length, 1);
          assert.deepEqual([rows[0].card.tyres, rows[0].card.fuelL, rows[0].card.repair], ['snow', 21, ['gearbox']]);
          const file = path.join(data, 'service-rows.json'),
            all = await stored();
          if (step === 'keep') {
            // (the rally goes on where it was when the app stopped: a car can stand at a stage already. Closing the rally lets it go. When it never made an
            // attempt after its last service, that service is open again: the car can still choose, so what the automatic service made of it goes)
            const open: string[] = await run(
              `const h=HallControl.session().hall,x={event:h.event(),cfg:h.cfg(),results:h.results(),called:(id,n)=>h.runs().some(r=>r.runId===id+'@'+n&&r.attempts.length>0)};return x.event.entries.flatMap(e=>RallyGame.stopsOf(x,e.entryId).filter(t=>t.state==='open'&&!t.own).map(t=>e.entryId+'@'+t.loop));`
            );
            const kept = all.filter((r: Any) => !(r.card.auto && open.includes(r.entryId + '@' + r.loop)));
            console.log('services that open again:', all.length - kept.length);
            assert.ok(all.length - kept.length <= 5, 'at most the cars that stood at the five stages');
            fs.writeFileSync(file, JSON.stringify(kept));
            await run('await HallControl.session().saved();await HallControl.close();');
          } else {
            assert.equal(
              JSON.stringify(all),
              fs.readFileSync(file, 'utf8'),
              'the same service rows after the app was closed and started again'
            );
            console.log(`car ${at.entryId} after loop ${at.loop}: the same card, ${rows[0].minutes} minutes, ${rows[0].lateMin} late`);
            await run('await HallControl.close();');
          }
        }
        assert.deepEqual(errors, []);
        console.log('PASS ' + step);
        require('./qa-completion.cts').complete();
        if (step === 'keep') app.quit();
        else app.exit(0);
      } catch (e) {
        console.error(e, errors.slice(0, 6));
        fs.writeFileSync(path.join(out, 'failed.png'), (await win.webContents.capturePage()).toPNG());
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main/main'));
}
