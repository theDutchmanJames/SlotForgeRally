'use strict';
// "When something goes wrong on the night" (Help, wrongnight) acted out in the real app, on a temporary profile that is started twice:
//   first   a stage loses its timing device during a run and its key takes over; the device comes back; a wrong time is put right; then the app is
//           killed while a car is running
//   again   the same profile: Resume the rally on Home, what was accepted is there, the car that was running gets a re-run and a typed stopwatch time;
//           two ties, one that the rulebook decides and one that is shared; the wrong car; the hall stop
// Only the virtual hall and the keys time the stages; no real port is opened. Run with: npm run test:wrong-night:electron
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = process.env.SF_QA_OUT || path.resolve(repo, '../outputs/rally-qa/WP7h-night');
type Any = any; // what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'night-'));
  for (const phase of ['first', 'again']) {
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 300000, env: { ...process.env, SF_QA_PHASE: phase, SF_QA_DATA: data } }); // prettier-ignore
    // (the first start ends by being killed: what it found is in its file)
    const ok = phase === 'first' ? fs.existsSync(path.join(data, 'first.json')) : r.status === 0;
    if (!ok) {
      console.error(`The wrong night (${phase}) failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log('WRONG NIGHT PASS: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app } = require('electron');
  const phase = process.env.SF_QA_PHASE!,
    data = process.env.SF_QA_DATA!;
  fs.mkdirSync(out, { recursive: true });
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 280000);
  let started = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error') errors.push(String(e.message));
    });
    win.webContents.on('did-finish-load', async () => {
      if (started || !win.webContents.getURL().endsWith('index.html')) return;
      started = true;
      const run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
      const shot = async (name: string) => fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
      const until = async (code: string, what: string, ms = 60000) => {
        for (const t = Date.now(); Date.now() - t < ms; await wait(60)) if (await run(`return !!(${code})`)) return;
        assert.fail('waited too long for ' + what);
      };
      const key = async (k: string, more = '') => {
        await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:${JSON.stringify(k)},bubbles:true,cancelable:true${more}}));`);
        await wait(150);
      };
      const focus = (n: number) => key(String(n), `,ctrlKey:true,code:'Digit${n}'`);
      const desk = (n: number) => `HallControl.session().hall.desk(${n}).data`;
      const deskText = (n: number) => run(`return document.querySelector('[data-desk="${n}"]').innerText.replace(/\\s+/g,' ')`);
      const result = (id: string) => run(`return HallControl.session().hall.results().find(r=>r.runId===${JSON.stringify(id)})||null`);
      // the next car of a stage, called and started with the keys
      const go = async (n: number) => {
        await focus(n);
        await key('c');
        await until(`${desk(n)}.state==='CarCalled'`, 'the call on stage ' + n);
        for (let i = 0; i < 5 && !['Countdown', 'Running'].includes(await run(`return ${desk(n)}.state`)); i++) await key(' ');
        await until(`${desk(n)}.state==='Running'`, `a run on stage ${n}, it is ${await run(`return ${desk(n)}.state`)}`);
        return run(`return ${desk(n)}.runId||${desk(n)}.entryId+'@${n}'`) as Promise<string>;
      };
      // a window with a time in it
      const typeTime = async (sel: string, time: string) => {
        await run(`const d=document.querySelector('dialog.rh-dlg[open]'),t=d.querySelector(${JSON.stringify(sel)});t.value=${JSON.stringify(time)};t.dispatchEvent(new Event('input',{bubbles:true}));`); // prettier-ignore
        await wait(100);
      };
      try {
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        await wait(1200);
        if (phase === 'first') {
          await run(`state.settings=await api.setSettings({setupGuide:'skipped'});await HallControl.open({event:HallDemo.event(Date.now()),voice:false});state.tab='hall';await render();`); // prettier-ignore
          await wait(700);
          // ---- the timing device of stage 1 is lost during a run ----
          const lost = await go(1);
          await wait(2600);
          await run('HallDevices.virtual.set(false);');
          await wait(400);
          const words = await deskText(1);
          console.log('LOST', words);
          assert.match(words, /F1 times (it|this stage)/, 'the stage says which key times it');
          await shot('1-device-lost');
          let presses = 0;
          for (; presses < 8 && (await run(`return ${desk(1)}.state`)) === 'Running'; presses++) {
            await key('F1');
            await wait(2700);
          }
          console.log('KEY', presses, JSON.stringify(await result(lost)));
          assert.equal(await run(`return ${desk(1)}.state`), 'Finished', 'the key finished the run');
          await focus(1);
          await key('Enter');
          assert.equal((await result(lost)).accepted, true);
          // ---- it comes back: the next run is timed by the device again, and its key does nothing ----
          await run('HallDevices.virtual.set(true);');
          await wait(400);
          assert.doesNotMatch(await deskText(1), /F1 times/, 'the device is back');
          const back = await go(1);
          await key('F1');
          console.log('BACK', await deskText(1));
          await until(`${desk(1)}.state==='Finished'`, 'a time by the device', 90000);
          await focus(1);
          await key('Enter');
          assert.ok((await result(back)).shownUs > 0);
          // ---- a wrong time: click the run, Edit time, the reason ----
          const before = (await result(back)).shownUs;
          await run(`document.querySelector('.rh-feed [data-run="${back}"]').click();`);
          await until(`document.querySelector('dialog.rh-ww[open]')`, 'the run opens');
          const modes = await run(`return [...document.querySelectorAll('dialog.rh-ww [data-mode]')].map(b=>b.textContent.trim())`);
          console.log('MODES', JSON.stringify(modes));
          await typeTime('[data-field=time]', '33.33');
          await run(`document.querySelector('dialog.rh-ww [data-save]').click();`);
          assert.match(await run(`return document.querySelector('dialog.rh-ww [data-at=error]').textContent`), /reason/i, 'not without a reason'); // prettier-ignore
          await run(
            `document.querySelector('dialog.rh-ww [data-reason]').click();document.querySelector('dialog.rh-ww [data-save]').click();`
          );
          await wait(400);
          assert.equal((await result(back)).shownUs, 33330000);
          const edit = await run(`return HallControl.session().hall.audit().find(a=>a.action==='editTime')`);
          console.log('AUDIT', JSON.stringify(edit), before);
          assert.ok(Number(edit.before.stageShown) * 1e6 === before && edit.reason, 'the old time and the reason are in the audit trail');
          // ---- the app is killed while a car is running ----
          const cut = await go(3);
          await wait(2500);
          const accepted = await run(`return HallControl.session().hall.results().filter(r=>r.accepted).map(r=>[r.runId,r.shownUs])`);
          assert.deepEqual(errors, []);
          fs.writeFileSync(path.join(data, 'first.json'), JSON.stringify({ cut, accepted }));
          require('./qa-completion.cts').complete(); // (being killed is what this start is for)
          process.kill(process.pid, 'SIGKILL');
          return;
        }

        // ---- the second start ----
        const was = JSON.parse(fs.readFileSync(path.join(data, 'first.json'), 'utf8'));
        await until(
          `[...document.querySelectorAll('#view button')].some(b=>/Resume the rally/.test(b.textContent))`,
          'Resume the rally on Home'
        );
        await shot('2-home-after-the-stop');
        await run(`[...document.querySelectorAll('#view button')].find(b=>/Resume the rally/.test(b.textContent)).click();`);
        await until(`state.tab==='hall'&&HallControl.session()&&document.querySelector('[data-desk="3"]')`, 'Hall Control');
        await wait(700);
        const now = await run(`return HallControl.session().hall.results().filter(r=>r.accepted).map(r=>[r.runId,r.shownUs])`);
        assert.deepEqual(now, was.accepted, 'every accepted time is there');
        console.log(
          'RESUMED',
          await deskText(3),
          await run(`return JSON.stringify([${desk(3)}.state,${desk(3)}.entryId,${desk(3)}.attempt])`)
        );
        await shot('3-resumed');
        const car = was.cut.split('@')[0];
        assert.deepEqual(
          await run(`return [${desk(3)}.state,${desk(3)}.entryId]`),
          ['Void', car],
          'the car that was running waits for its re-run'
        );
        assert.match(await deskText(3), /call it again, or type its stopwatch time/i, 'and the desk says what to do');
        // its stopwatch time, typed
        await focus(3);
        await key('t');
        await until(`document.querySelector('dialog.rh-pad[open]')`, 'the time pad');
        await typeTime('[data-time]', '41.50');
        await run(
          `document.querySelector('dialog.rh-pad [data-reason]')?.click();document.querySelector('dialog.rh-pad [data-send]').click();`
        );
        await wait(500);
        console.log(
          'TYPED',
          JSON.stringify(await result(was.cut)),
          await run(`return document.querySelector('dialog.rh-pad .rh-err')?.textContent||''`)
        );
        assert.equal((await result(was.cut))?.shownUs, 41500000, 'the stopwatch time counts');

        // ---- the wrong car: Shift+C before it starts ----
        await focus(2);
        await key('c');
        await until(`${desk(2)}.state==='CarCalled'`, 'a car on stage 2');
        const wrong = await run(`return ${desk(2)}.entryId`);
        await key('C', ',shiftKey:true');
        await until(`document.querySelector('dialog.rh-dlg[open]')`, 'the list of cars');
        console.log('PICK', await run(`return document.querySelector('dialog.rh-dlg[open]').innerText.replace(/\\s+/g,' ').slice(0,300)`));
        await shot('4-other-car');
        await run(
          `const d=document.querySelector('dialog.rh-dlg[open]');const b=[...d.querySelectorAll('[data-id]')].find(x=>!Object.values(x.dataset).includes(${JSON.stringify(wrong)})&&!x.disabled);b.click();`
        );
        await wait(400);
        await run(`document.querySelector('dialog.rh-dlg[open] [data-send]')?.click();`);
        await wait(300);
        const right = await run(`return [${desk(2)}.state,${desk(2)}.entryId]`);
        console.log(
          'OTHER CAR',
          wrong,
          JSON.stringify(right),
          await run(`return JSON.stringify(HallControl.session().scene(2).view.desks.find(d=>d.stage===2).next)`)
        );
        assert.ok(right[0] === 'CarCalled' && right[1] !== wrong, 'another car is called');

        // ---- danger: Shift+Esc ----
        await key(' ');
        await key('Escape', ',shiftKey:true');
        await until(`document.querySelector('dialog.appdlg[open]')`, 'the question of the hall stop');
        await run(`document.querySelector('dialog.appdlg .btn.danger').click();`);
        await wait(400);
        const stopped = await run(`return HallControl.session().hall.event().stages.map(s=>{const d=HallControl.session().hall.desk(s.stage).data;return [d.state,!!d.power,d.held||false]})`); // prettier-ignore
        console.log('HALL STOP', JSON.stringify(stopped));
        assert.ok(
          stopped.every((d: Any[]) => !d[1] && d[0] !== 'Countdown'),
          'no power and no countdown'
        );

        // ---- ties: equal totals with another first stage, and equal on every stage ----
        const times: Record<string, number[]> = {
          e9: [30, 32, 31, 30, 30],
          e10: [31, 31, 31, 30, 30],
          e19: [35, 35, 35, 35, 35],
          e20: [35, 35, 35, 35, 35]
        };
        // (everybody else gets a time too: a tie counts when the cars drove the same stages)
        const typed = await run(`const s=HallControl.session(),no=[],special=${JSON.stringify(times)};
          s.command(3,'accept');s.command(2,'abort');s.command(2,'skip');
          s.hall.event().entries.forEach((e,k)=>[1,2,3,4,5].forEach(n=>{
            if(s.hall.results().some(r=>r.entryId===e.entryId&&r.stage===n&&r.status!==null))return;
            const sec=special[e.entryId]?special[e.entryId][n-1]:40+k*0.37,o=s.take(s.hall.typeTimes([{entryId:e.entryId,stage:n,us:Math.round(sec*1e6)}],'stopwatch','Stopwatch',s.ctx()));
            if(o.error)no.push(e.entryId+'@'+n+' '+o.error);
          }));return no;`);
        console.log('NOT TYPED', JSON.stringify(typed));
        await wait(400);
        const rows = await run(`return HallControl.session().scene(1).standings.rows.filter(r=>['e9','e10','e19','e20'].includes(r.entryId)).map(r=>[r.entryId,r.pos,r.tie||null])`); // prettier-ignore
        console.log('TIES', JSON.stringify(rows));
        await run(`await RallyResults.open({eventId:HallControl.session().hall.event().id,page:'check'});`);
        await wait(800);
        const check = await run(`return document.querySelector('#view').innerText.replace(/\\s+/g,' ')`);
        console.log('CHECK', check.slice(0, 2500));
        const boxes = await run(`return [...document.querySelectorAll('.rq-tiebox')].map(b=>b.innerText.replace(/\\s+/g,' '))`);
        win.setContentSize(1600, Math.min(3000, await run('return document.documentElement.scrollHeight')));
        await wait(400);
        await shot('5-final-check-ties');
        assert.equal(boxes.length, 2, 'both ties are on the Final check');
        assert.ok(boxes.some((b: string) => /decided/i.test(b)) && boxes.some((b: string) => /shared/i.test(b)));
        const at = (e: string) => rows.find((r: Any[]) => r[0] === e)![1];
        assert.ok(at('e9') < at('e10'), 'stage 1 decides');
        assert.equal(at('e19'), at('e20'), 'they share the place');
        assert.deepEqual(errors, []);
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        app.exit(0);
      } catch (error) {
        console.error(error, errors);
        await shot('failure-' + phase).catch(() => {});
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main'));
}
