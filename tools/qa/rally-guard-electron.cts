'use strict';
// A rally that is open is protected, in the real app on temporary profiles: with a car on stage 1 every action that replaces or reloads the database is
// asked for through the calls of the page (import, restore, content packs, plugins, the timing device, deleting the open rally), and the answer and the
// clock of the car are written down; then an automatic backup, the computer that stays awake, a restore, and closing the window with the car on its stage.
// With "look" it only writes down what happens (that is how the fault was shown before the fix); with "measure" it times a backup of a large database.
// Run with: npm run test:rally-guard:electron [-- look | measure]
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');
type Any = any; // what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const node = path.join(repo, 'tools', 'node-ts.cts'),
    word = process.argv[2] || '',
    phases = word === 'measure' ? ['measure'] : ['actions', 'restore', 'close', 'after', 'crash'];
  let data = '';
  for (const phase of phases) {
    // ("after" opens the profile that "close" left behind)
    if (phase !== 'after') {
      data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'guard-'));
      const made = spawnSync(process.execPath, [node, path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'now'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
      assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
    }
    const r = spawnSync(process.execPath, [node, '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 300000, env: { ...process.env, SF_GUARD: phase, SF_GUARD_LOOK: word === 'look' ? '1' : '', SF_GUARD_DATA: data } }); // prettier-ignore
    if (r.status !== 0 && word !== 'look') {
      console.error(`The part "${phase}" failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log(word ? 'RALLY GUARD: written down' : 'RALLY GUARD PASS');
  require('./qa-completion.cts').complete();
} else {
  const electron = require('electron'),
    { app, dialog, powerSaveBlocker } = electron;
  const data = process.env.SF_GUARD_DATA!,
    phase = process.env.SF_GUARD!,
    look = !!process.env.SF_GUARD_LOOK,
    outside = path.join(data, 'files'),
    note = path.join(data, 'note.json');
  fs.mkdirSync(outside, { recursive: true });
  app.setPath('appData', data);
  app.setPath('documents', path.join(data, 'documents'));
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  setTimeout(() => (console.error('Rally guard: too slow'), app.exit(2)), 280000);
  // the windows of the system: a file is chosen and saved without a person, and every question is written down
  let file = '',
    asked: Any[] = [],
    answer = 0,
    relaunched = 0;
  dialog.showOpenDialog = async () => ({ canceled: !file, filePaths: file ? [file] : [] });
  dialog.showSaveDialog = async () => ({ canceled: !file, filePath: file });
  dialog.showMessageBox = async (...a: Any[]) => (asked.push(a[a.length - 1]), { response: answer, checkboxChecked: false });
  app.relaunch = () => void relaunched++;
  const awake = new Set<number>(),
    start = powerSaveBlocker.start.bind(powerSaveBlocker),
    stop = powerSaveBlocker.stop.bind(powerSaveBlocker);
  powerSaveBlocker.start = (kind: Any) => {
    const id = start(kind);
    if (kind === 'prevent-display-sleep') awake.add(id);
    return id;
  };
  powerSaveBlocker.stop = (id: number) => (awake.delete(id), stop(id));
  const say = (what: string, value: unknown) => console.log(what.padEnd(34), typeof value === 'string' ? value : JSON.stringify(value));
  const check = (ok: unknown, what: string) => (look ? !ok && console.log('   NOT RIGHT: ' + what) : assert.ok(ok, what));
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    win.webContents.on('did-finish-load', async () => {
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      const run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
      const ask = (code: string) => run(`try{const r=await ${code};return {done:true,value:JSON.parse(JSON.stringify(r===undefined?null:r))}}catch(e){return {refused:String(e.message).replace(/^Error invoking remote method '[^']*': (Error: )?/,'')}}`); // prettier-ignore
      const until = async (code: string, what: string, ms = 20000) => {
        const t0 = Date.now();
        while (!(await run(code))) {
          if (Date.now() - t0 > ms) throw Error('Too slow: ' + what);
          await wait(50);
        }
      };
      // the demo rally on the virtual hall, with a car driving on stage 1 (its clock stands almost still, so it stays there)
      const openRally = async (rate = 0.05) => {
        await run(`localStorage.setItem('sf-hall-voice','off');HallControl.setVoice(false);await HallControl.open({event:HallDemo.event(Date.now())});state.tab='hall';await render();
          const s=HallControl.session();s.clock.rate(20);s.commands(1,['next','arm','start']);`); // prettier-ignore
        await until(`return HallControl.session().hall.desk(1).data.state==='Running';`, 'a car on stage 1');
        await run(`HallControl.session().clock.rate(${rate});await HallControl.session().saved();`);
        await wait(500);
      };
      const car = () => run(`const s=HallControl.session();return s&&{event:s.hall.event().id,no:s.hall.event().entries.find(e=>e.entryId===s.hall.desk(1).data.entryId)?.no,state:s.hall.desk(1).data.state,us:Math.round(s.clock.nowUs())};`); // prettier-ignore
      try {
        await wait(1200);
        await run(`await HallControl.boot();state.settings=await api.setSettings({setupGuide:'skipped'});await render();`);
        if (phase === 'actions') {
          // files to choose, made while no rally is open
          file = path.join(outside, 'export.json');
          say('export made', (await ask(`api.exportData({drivers:(await api.list('drivers')).slice(0,2).map(d=>d.id)},{},'x')`)).done ? 'yes' : 'no'); // prettier-ignore
          const exported = file;
          file = path.join(outside, 'backup.json');
          await ask('api.backupSave()');
          const saved = file,
            Packs = require('../../main/contentpacks'),
            Plugin = require('../../main/pluginpackage');
          const pack = path.join(outside, 'one.slotforge-pack'),
            plugin = path.join(outside, 'one.slotforge-plugin'),
            manifest = { id: 'check.one', name: 'One', version: '1.0.0', author: 'Check', license: 'CC0', minAppVersion: '0.0.1' };
          fs.writeFileSync(pack, JSON.stringify({ format: Packs.FORMAT, apiVersion: 1, manifest, items: { chartdesigns: [{ id: 'chart', name: 'Chart', style: 'bars' }] } })); // prettier-ignore
          fs.writeFileSync(plugin, JSON.stringify({ format: Plugin.FORMAT, apiVersion: 1, manifest: { ...manifest, runtime: 'node' }, entry: 'index.cjs', files: { 'index.cjs': Buffer.from('module.exports={activate(){}}').toString('base64') } })); // prettier-ignore
          check(!awake.size, 'the computer may sleep while no rally is open');
          await openRally();
          const before = await car();
          say('open', before);
          say('kept awake', awake.size ? 'yes' : 'no');
          check(awake.size === 1, 'the computer stays awake while a rally is open');
          const rows: [string, string, string][] = [
            ['import: choose a file', exported, 'api.importOpen()'],
            ['import: apply it', exported, 'api.importApply({})'],
            ['restore: choose a backup', saved, 'api.backupOpen()'],
            ['native restore', outside, 'api.nativeRestore()'],
            ['native backup', path.join(outside, 'native.sqlite-backup'), 'api.nativeBackup()'],
            ['content pack: choose a file', pack, 'api.packsOpen()'],
            ['content pack: install', pack, 'api.packsInstall()'],
            ['content pack: into the database', pack, `api.packsCopy('check.one')`],
            ['plugin: choose a file', plugin, 'api.pluginsOpen()'],
            ['plugin: install', plugin, 'api.pluginsInstall()'],
            ['plugin: start', plugin, `api.pluginsStart('check.one',(await api.pluginsList()).plugins[0]?.digest,true)`],
            ['timing device', '', `api.setSettings({timingHw:'ds'})`],
            ['delete the open rally', '', `api.rallyEventRemove({saveKey:'x:remove:1',eventId:HallControl.session().hall.event().id}).then(r=>{if(!r.ok)throw Error(r.error);return r})`],
            ['merge two drivers', '', `api.mergeDrivers('one','two').then(r=>{if(r.unsupported)throw Error(r.reason);return r})`],
            ['delete its record', '', `api.remove('events',HallControl.session().hall.event().id)`]
          ]; // prettier-ignore
          for (const [what, f, code] of rows) {
            file = f;
            const r = await ask(code);
            say(what, r.refused ? 'REFUSED: ' + r.refused : 'went through ' + JSON.stringify(r.value).slice(0, 110));
            check(r.refused && /rally/i.test(r.refused) && /close the rally/i.test(r.refused), what + ' is refused in plain words');
          }
          // the automatic backup, and one by hand
          file = '';
          for (const [what, code] of [['automatic backup', 'api.autoBackupNow()'], ['backup by hand', `api.backupMake({kind:'hand'})`]]) say(what, JSON.stringify((await ask(code)).value).slice(0, 170)); // prettier-ignore
          const after = await car();
          say('the car afterwards', after);
          check(after?.state === 'Running' && after.no === before.no && after.event === before.event, 'the car still drives');
          // no car on a stage: the rally is open all the same
          await run(`const s=HallControl.session();s.clock.rate(40);`);
          await until(
            `return !HallControl.session().hall.onStage(1)||!['Countdown','Running'].includes(HallControl.session().hall.desk(1).data.state);`,
            'the car is in',
            60000
          );
          await run(`const s=HallControl.session();for(let i=0;i<9&&s.hall.onStage(1);i++){s.commands(1,['accept']);await new Promise(r=>setTimeout(r,200));}`); // prettier-ignore
          say('cars on a stage', await run(`return HallControl.session().hall.event().stages.filter(x=>HallControl.session().hall.onStage(x.stage)).length;`)); // prettier-ignore
          await wait(400);
          for (const [what, code] of [
            ['restore, no car on a stage', 'api.backupRestore()'],
            ['import, no car on a stage', 'api.importOpen()'],
            ['timing device, no car', `api.setSettings({timingHw:'ds'})`]
          ]) {
            // prettier-ignore
            const r = await ask(code);
            say(what, r.refused ? 'REFUSED' : 'went through');
            check(/close the rally/i.test(r.refused || ''), what + ' is refused');
          }
          // closed: everything works again, and the computer may sleep
          await run(`await HallControl.close();state.tab='home';await render();`);
          await wait(300);
          say('kept awake after closing', awake.size ? 'yes' : 'no');
          check(!awake.size, 'the computer may sleep when the rally is closed');
          file = exported;
          check((await ask('api.importOpen()')).done, 'an import works when the rally is closed');
          await ask('api.importCancel()');
          // the setting
          const tick = async () => {
            await run(`state.tab='settings';state.settingsSub='performance';await render();`);
            await until(`return !!document.getElementById('rallyawake');`, 'the setting on the Performance page');
            await run(`document.getElementById('rallyawake').click();`);
            await wait(300);
          };
          await tick();
          check((await run(`return (await api.getSettings()).rallyAwake;`)) === false, 'the tick box is saved');
          await openRally();
          say('kept awake, setting off', awake.size ? 'yes' : 'no');
          check(!awake.size, 'the setting switches it off');
          await run(`state.settings=await api.setSettings({rallyAwake:true});`);
          await wait(200);
          check(awake.size === 1, 'and on again while the rally is open');
          // loading the page again: the menu (its real entries), the keys, and what the developer tools do
          const { Menu } = electron,
            entries = Menu.getApplicationMenu()!.items.flatMap((m: Any) => m.submenu?.items || []),
            entry = (role: string) => entries.find((x: Any) => x.role?.toLowerCase() === role),
            key = (modifiers: string[]) => win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'R', modifiers } as Any);
          await win.webContents.executeJavaScript(`window.stillHere=1`, true); // (a click in the page, as after any work in it)
          for (const [what, go] of [
            ['menu: Reload', () => entry('reload').click({}, win, win.webContents)],
            ['menu: Force Reload', () => entry('forcereload').click({}, win, win.webContents)],
            ['Ctrl+R', () => key(['control'])],
            ['Ctrl+Shift+R', () => key(['control', 'shift'])],
            [
              'developer tools: Page.reload',
              async () => {
                win.webContents.debugger.attach('1.3');
                void win.webContents.debugger.sendCommand('Page.reload', { ignoreCache: true }).catch(() => {});
                await wait(1200);
                win.webContents.debugger.detach();
              }
            ],
            ['location.reload()', () => run(`location.reload();return 1;`).catch(() => {})]
          ] as [string, () => unknown][]) {
            // prettier-ignore
            asked = [];
            await go();
            await wait(1200);
            const here = await run(`return window.stillHere===1&&!!HallControl.session();`);
            say(what, `${here ? 'the page stays' : 'LOADED AGAIN'}: ${asked.map(a => a.message).join(' / ')}`);
            check(here && awake.size === 1, what + ': the rally is still open');
            check(
              asked.length === 1 && /close the rally first.*before you load the page again/i.test(asked[0].message),
              what + ': one sentence'
            );
          }
          await run(`await HallControl.close();`);
          await wait(300);
          entry('reload').click({}, win, win.webContents);
          await wait(4000);
          check(!(await run(`return window.stillHere===1;`)), 'without a rally the page is loaded again');
          require('./qa-completion.cts').complete();
          app.exit(0);
        } else if (phase === 'restore') {
          file = path.join(outside, 'backup.json');
          await ask('api.backupSave()');
          // (chosen before the rally is opened, answered after it)
          await ask('api.backupOpen()');
          await openRally();
          const r = await ask('api.backupRestore()');
          say('restore', r.refused ? 'REFUSED: ' + r.refused : 'went through ' + JSON.stringify(r.value));
          await wait(1500);
          say('the app after it', relaunched ? 'starts again' : 'goes on');
          check(!relaunched && r.refused, 'a restore that was chosen earlier is refused too');
          require('./qa-completion.cts').complete();
          app.exit(0);
        } else if (phase === 'close') {
          await openRally(1);
          // one accepted run on stage 2, just before the window is closed: it must be in the database
          await run(`const s=HallControl.session();s.clock.rate(20);s.commands(2,['next','arm','start']);`);
          await until(`return HallControl.session().hall.desk(2).data.state==='Finished';`, 'stage 2');
          await run(`HallControl.session().clock.rate(0.05);`);
          if ((await car()).state !== 'Running') {
            await run(`const s=HallControl.session();s.command(1,'accept');s.clock.rate(20);s.commands(1,['next','arm','start']);`);
            await until(`return HallControl.session().hall.desk(1).data.state==='Running';`, 'a car on stage 1 again');
            await run(`HallControl.session().clock.rate(0.05);`);
          }
          asked = [];
          answer = 1; // (Cancel)
          win.close();
          await wait(1500);
          say('closing with a car on a stage', asked.length ? `asks: ${asked[0].message} ${asked[0].detail} [${asked[0].buttons}]` : 'closes without a question'); // prettier-ignore
          check(asked.length === 1 && /stage 1/i.test(asked[0].message + asked[0].detail), 'closing asks, and names the stage');
          check(!win.isDestroyed() && (await car())?.state === 'Running', 'Cancel leaves the car driving');
          await run(`HallControl.session().command(2,'accept');`);
          const now = await run(`const s=HallControl.session();return {event:s.hall.event().id,running:s.hall.desk(1).data.entryId,runs:s.hall.runs().filter(r=>r.accepted).map(r=>r.runId)};`); // prettier-ignore
          fs.writeFileSync(note, JSON.stringify(now));
          answer = 0;
          app.once('will-quit', () => require('./qa-completion.cts').complete());
          win.close(); // (and the app closes by itself)
        } else if (phase === 'after') {
          const was = JSON.parse(fs.readFileSync(note, 'utf8'));
          const c = await run(`const p=HallControl.pending();const x=await api.rallyStandingsInput(${JSON.stringify(was.event)},{raw:true});return {event:p?.eventId,running:p?.snapshot.desks?.find?.(d=>d.stage===1)?.entryId,runs:x.runs.filter(r=>r.accepted).map(r=>r.runId)};`); // prettier-ignore
          say('the next start offers', c);
          check(c.event === was.event, 'the rally is offered again');
          check(
            was.runs.every((id: string) => c.runs.includes(id)),
            'every accepted run is stored: ' + JSON.stringify([was.runs, c.runs])
          );
          await run(`await HallControl.resume();`);
          const desk = await run(`const d=HallControl.session().hall.desk(1).data;return [d.state,d.entryId];`);
          say('stage 1 after going on', desk);
          check(desk[1] === was.running, 'the car that was driving is called again');
          // a result that cannot be saved: the hall is closed with it, and closing the rally on Home saves it after all
          const rows = await run(`const st=HallControl.store(),s=HallControl.session(),id=${JSON.stringify(was.running)}+'@1',old=[st.saveRun,st.saveEvent,st.saveCorrection],no=async()=>{throw Error('The disk is full.')};
            st.saveRun=st.saveEvent=st.saveCorrection=no;
            s.command(1,'typeTime',{us:50000000,reason:'stopwatch'});s.command(1,'accept');
            const why=await s.secure(),stored=async()=>(await api.rallyRun(${JSON.stringify(was.event)},id))?.run?.accepted===true;
            const before=await stored(),accepted=s.hall.runs().find(r=>r.runId===id).accepted;
            await HallControl.close(true);const offered=HallControl.pending()?.eventId;
            [st.saveRun,st.saveEvent,st.saveCorrection]=old;
            await HallControl.dropCheckpoint();
            return {why,before,accepted,offered,after:JSON.stringify(await api.rallyRun(${JSON.stringify(was.event)},id)).includes('"accepted":true'),left:await api.rallyCheckpointLoad(${JSON.stringify(was.event)})};`); // prettier-ignore
          say('a result that could not be saved', { ...rows, left: !!rows.left });
          check(/The disk is full/.test(rows.why) && /was put in a file/.test(rows.why), 'the hall says that it is not saved, and where it is');
          check(rows.accepted && !rows.before && rows.offered === was.event, 'the rally that was closed with it is offered again');
          check(rows.after && !rows.left, 'closing it on Home saves the result first');
          require('./qa-completion.cts').complete();
          app.exit(0);
        } else if (phase === 'crash') {
          await openRally();
          check(awake.size === 1, 'awake while the rally is open');
          // (how soon Electron says that the page is gone depends on how busy the computer is: from that moment on the computer may sleep, at once)
          const t0 = Date.now(),
            gone = new Promise<boolean>(r => {
              win.webContents.once('render-process-gone', () => setImmediate(() => r(true)));
              setTimeout(() => r(false), 60000);
            });
          win.webContents.forcefullyCrashRenderer();
          check(await gone, 'Electron says within a minute that the page is gone');
          say('the page is gone after', Date.now() - t0 + ' ms');
          say('kept awake after a crash', awake.size ? 'yes' : 'no');
          check(!awake.size, 'a crash of the page does not leave the computer awake');
          // (and nothing that was still on its way from the page keeps it awake again)
          await wait(1500);
          check(!awake.size, 'nor a moment later');
          require('./qa-completion.cts').complete();
          app.exit(0);
        } else {
          // ---- measure: what a backup of a large database does to a hall that runs ----
          const mb = Number(process.env.SF_GUARD_MB) || 45;
          await run(`const noise=n=>{let s='';while(s.length<n)s+=Math.random().toString(36).slice(2);return 'data:image/png;base64,'+s.slice(0,n)};
            for(let i=0;i<${mb * 4};i++)await api.add('drivers',{name:'Big '+i,avatar:noise(250000)});`); // prettier-ignore
          await openRally(1);
          await run(
            `window.gaps=[];let last=performance.now();window.beat=setInterval(()=>{const n=performance.now();gaps.push(n-last);last=n},10);`
          );
          let last = performance.now();
          const mine: number[] = [];
          setInterval(() => (mine.push(performance.now() - last), (last = performance.now())), 10);
          const save = `const t=performance.now(),s=HallControl.session();await api.rallyEventSave({saveKey:'m'+Math.random(),event:s.hall.event(),rulebook:s.hall.snapshot().rulebook,audit:[]});return performance.now()-t;`;
          const calm = [await run(save), await run(save), await run(save)].map(Math.round);
          await wait(3000);
          const top = async () => ({ page: Math.round(await run('const m=Math.max(...gaps);gaps.length=0;return m;')), core: Math.round(Math.max(...mine.splice(0))) }); // prettier-ignore
          say('longest pause, no backup (ms)', await top());
          const t0 = performance.now(),
            busy = ask(`api.backupMake({kind:'hand'})`);
          await wait(150);
          const slow = Math.round(await run(save)),
            r = await busy;
          say('backup', { ms: Math.round(performance.now() - t0), mb: Math.round((r.value?.bytes || 0) / 1e6), skipped: r.value?.skipped, error: r.value?.error, refused: r.refused }); // prettier-ignore
          say('longest pause, with backup (ms)', await top());
          say('a save: calm, during backup (ms)', { calm, slow });
          require('./qa-completion.cts').complete();
          app.exit(0);
        }
      } catch (error) {
        console.error(error);
        app.exit(1);
      }
    });
  });
  // ("close" ends by itself: the shutdown of the app is what is checked)
  require('../../main/main');
}
