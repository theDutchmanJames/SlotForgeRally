'use strict';
// The Database pages of the rally in the real app, on two temporary profiles with the sample club in SQLite (tools/qa/fixtures/load-rally.cts):
//   now    the night at 20:43: every page beside the approved preview database.html (1600 and 900 px, dark and light), a stage and a class edited and read
//          back from SQLite, the roles of each kind of stage, the way to the sensor test
//   final  after the rally: the Record Book, its CSV and PDF read back, the archive, the championship, statistics; practice and simulated runs left out
//   big    40 stages, 300 cars, 150 drivers, 60 rallies, long names and no pictures (fixtures/big-club.cts): every page fits at 1600 and 900 px, and no
//          step of drawing one keeps the page busy for 50 ms (the best of a few tries: another program on the computer is not the page's doing). It prints
//          the longest task of every step, also below that
//   forms  the big club again: every form of the rally opened, timed in the same way and photographed whole
//   one    a club with one stage and nothing else: every page says what is not there yet
// Run with: npm run test:library:electron [now|final|big|forms|one]
// SF_QA_PICTURES=no: without the pictures (a quick run). SF_QA_TRACE=1: also what the longest tasks were made of; =functions: and in which functions.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('library');
type Any = any; // the records and what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'),
    only = process.argv.slice(2).filter(x => ['now', 'final', 'big', 'forms', 'one'].includes(x));
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  for (const phase of only.length ? only : ['now', 'final', 'big', 'forms', 'one']) {
    const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'library-')),
      made = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), path.join(__dirname, 'fixtures', ['big', 'forms', 'one'].includes(phase) ? 'big-club.cts' : 'load-rally.cts'), path.join(data, 'slotforge-rally'), phase === 'forms' ? 'big' : phase], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
    assert.equal(made.status, 0, 'the sample club is loaded: ' + made.stderr);
    const r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 900000, env: { ...process.env, SF_QA_PHASE: phase, SF_QA_DATA: data } }); // prettier-ignore
    if (r.status !== 0) {
      console.error(`The Database pages (${phase}) failed (${r.status ?? 'too slow'}).`);
      process.exit(1);
    }
  }
  console.log('LIBRARY PASS: ' + out);
  require('./qa-completion.cts').complete();
} else {
  const { app, dialog } = require('electron'),
    W = require('../../tests/fixtures/rally/winter-event.ts');
  const phase = process.env.SF_QA_PHASE!,
    data = process.env.SF_QA_DATA!,
    files = path.join(out, 'files');
  fs.mkdirSync(files, { recursive: true });
  app.setPath('appData', data);
  // (the automatic backups go to the Documents folder: never the person's own)
  fs.mkdirSync(path.join(data, 'documents'), { recursive: true });
  app.setPath('documents', path.join(data, 'documents'));
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  // (every save dialog answers with a file in the output folder)
  dialog.showSaveDialog = (async (...a: Any[]) => ({ canceled: false, filePath: path.join(files, path.basename(a[a.length - 1].defaultPath)) })) as Any; // prettier-ignore
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('The Database pages: too slow'), app.exit(2)), 860000);
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error') errors.push(String(e.message));
    });
    win.webContents.on('did-finish-load', async () => {
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      const run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
      const text = () => run(`return (document.querySelector('#subview')||document.querySelector('#view')).innerText.replace(/\\s+/g,' ');`) as Promise<string>; // prettier-ignore
      // (a busy computer needs its time: what must come is waited for)
      async function until(f: () => Promise<Any>, what: string, ms = 25000) {
        const t0 = Date.now();
        for (;;) {
          if (await f()) return;
          if (Date.now() - t0 > ms) throw Error(`Too slow, or not there: ${what}\n${(await text().catch(() => '')).slice(0, 1500)}`);
          await wait(150);
        }
      }
      const has = async (...list: string[]) => {
        for (const x of list) await until(async () => (await text()).toLowerCase().includes(x.toLowerCase()), x + ' on the page');
      };
      const there = (sel: string) => until(() => run(`return !!document.querySelector(${JSON.stringify(sel)});`), sel);
      const click = async (sel: string) => {
        await there(sel);
        await run(`document.querySelector(${JSON.stringify(sel)}).click();await new Promise(r=>setTimeout(r,350));`);
      };
      const set = async (sel: string, value: string | boolean) => {
        await there(sel);
        await run(`const f=document.querySelector(${JSON.stringify(sel)});${typeof value === 'boolean' ? `f.checked=${value}` : `f.value=${JSON.stringify(value)}`};f.dispatchEvent(new Event('change',{bubbles:true}));await new Promise(r=>setTimeout(r,200));`); // prettier-ignore
      };
      const sub = async (id: string) => {
        await run(`state.tab='database';state.sub=${JSON.stringify(id)};await render();await new Promise(r=>setTimeout(r,250));`);
      };
      // one page at both widths in both themes: nothing wider than the window, at most one red button
      // (Windows can give the page the width of the window's frame as well: the page itself must be as wide as asked)
      async function size(width: number, height: number) {
        // (on a busy computer the page hears of its new size late: it is asked until it stays right)
        let ask = width;
        win.setContentSize(ask, height);
        // (both sides are as asked: the page has heard of it, and nothing more is waited for)
        const heard = async () => (await run('return innerWidth+"x"+innerHeight;')) === `${width}x${height}`;
        for (let i = 0; i < 6 && !(await heard()); i++) await wait(25);
        for (let i = 0, right = (await heard()) ? 2 : 0; i < 20 && right < 2; i++) {
          const has = await run('return innerWidth;'),
            more = has - width;
          right = more ? 0 : right + 1;
          if (more && has === win.getContentSize()[0]) win.setContentSize((ask -= more), height);
          await wait(more ? 150 : 50);
        }
        assert.equal(await run('return innerWidth;'), width);
      }
      // the page stands still: its pictures and letters are there, a form that comes in parts is whole, no colour or place is on its way, and that is drawn
      const still = () =>
        run(`const frames=async n=>{while(n--)await new Promise(r=>requestAnimationFrame(r))};await frames(2);
          await document.fonts.ready;await LibraryDraw.rest();
          const busy=()=>document.querySelector('.fp-wait')||[...document.images].some(i=>!i.complete&&i.loading!=='lazy')||document.getAnimations().some(a=>a.playState==='running'&&a.effect?.getComputedTiming().endTime!==Infinity);
          for(const t=performance.now();busy()&&performance.now()-t<3000;)await frames(1);
          await frames(2);`);
      async function shots(name: string) {
        if (process.env.SF_QA_PICTURES === 'no') return; // (only the figures: a quick run while a step is made faster)
        // (901 to 1060 pixels: the menu is still beside the page)
        await size(960, 1000);
        assert.ok(await run(`const t=document.querySelector('.lib-rbm');return !t||t.parentElement.scrollWidth<=t.parentElement.clientWidth+1;`), 'the Record Book fits beside the menu'); // prettier-ignore
        for (const width of [1600, 900])
          for (const theme of ['dark', 'light']) {
            await size(width, 1000);
            await run(`state.settings.theme='${theme}';applyTheme();`);
            await still();
            const h = Math.min(4200, await run(`window.scrollTo(0,0);return document.documentElement.scrollHeight;`));
            await size(width, h);
            await still();
            assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is wider than ${width} px`);
            assert.ok((await run(`return [...document.querySelectorAll('#subview .btn.primary')].filter(b=>b.offsetParent).length;`)) <= 1, `${name}: one red button`); // prettier-ignore
            fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
          }
        win.setContentSize(1600, 1000);
        await run(`state.settings.theme='dark';applyTheme();`);
      }
      // the longest the page was busy in one go while this ran; the best of a few tries. The page itself reports 'longtask' from 50 ms on: that is the limit.
      // The trace of the browser has every task: its longest is printed too, so a step that comes close to the limit is seen before it fails.
      const slow: Record<string, number> = {},
        longest: Record<string, number> = {};
      // the longest task of the page's own thread between the two marks, in ms; with SF_QA_TRACE=1 also what it was made of
      function inTrace(events: Any[]): { ms: number; parts: string } {
        const pid = win.webContents.getOSProcessId(),
          thread = events.find(e => e.name === 'thread_name' && e.pid === pid && e.args?.name === 'CrRendererMain')?.tid,
          mine = events.filter(e => e.pid === pid && e.tid === thread),
          at = (name: string) => mine.find(e => e.name === name)?.ts as number,
          from = at('qa-from'),
          to = at('qa-to'),
          tasks = mine.filter(e => e.ph === 'X' && e.name === 'RunTask' && e.ts + e.dur > from && e.ts < to).sort((x, y) => y.dur - x.dur);
        assert.ok(from && to && tasks.length, 'the trace has the tasks of the page');
        const [t] = tasks,
          own = (e: Any) => (e.args?.data?.functionName ? `${e.name} ${e.args.data.functionName} ${String(e.args.data.url || '').split('/').pop()}:${e.args.data.lineNumber}` : e.name), // prettier-ignore
          inside = (x: Any) => mine.filter(e => e.ph === 'X' && e !== x && e.ts >= x.ts && e.ts + e.dur <= x.ts + x.dur && e.dur > 1500).sort((x, y) => y.dur - x.dur).slice(0, 9).map(e => `${own(e)} ${(e.dur / 1000).toFixed(1)}${e.args?.elementCount ? ` (${e.args.elementCount} elements)` : ''}`).join(' | '); // prettier-ignore
        // (the functions a task was in, with how long: only with the profiler on)
        const nodes = new Map<string, Any>(),
          hits: { at: number; us: number; id: string }[] = [];
        for (const p of mine.filter(e => e.name === 'Profile')) {
          let clock = p.args.data.startTime;
          for (const c of events.filter(e => e.name === 'ProfileChunk' && e.id === p.id && e.pid === p.pid)) {
            for (const n of c.args.data.cpuProfile?.nodes || []) nodes.set(p.id + n.id, { ...n, up: n.parent && p.id + n.parent });
            (c.args.data.cpuProfile?.samples || []).forEach((id: number, i: number) => hits.push({ at: (clock += c.args.data.timeDeltas[i]), us: c.args.data.timeDeltas[i + 1] || 0, id: p.id + id })); // prettier-ignore
          }
        }
        const busy = (x: Any) => {
          const by = new Map<string, number>();
          for (const h of hits.filter(y => y.at >= x.ts && y.at < x.ts + x.dur)) {
            const seen = new Set<string>();
            for (let n = nodes.get(h.id); n; n = nodes.get(n.up)) seen.add(`${n.callFrame.functionName || '-'} ${String(n.callFrame.url || '').split('/').pop()}:${(n.callFrame.lineNumber ?? -1) + 1}`); // prettier-ignore
            for (const f of seen) by.set(f, (by.get(f) || 0) + h.us);
          }
          return [...by].filter(([f, us]) => us > 1500 && !f.startsWith('(root)')).sort((a, b) => b[1] - a[1]).slice(0, 14).map(([f, us]) => `${f} ${(us / 1000).toFixed(1)}`).join(' | '); // prettier-ignore
        };
        return { ms: t.dur / 1000, parts: tasks.slice(0, 5).map(x => `\n    ${(x.dur / 1000).toFixed(1)}: ${inside(x)}${hits.length ? '\n      ' + busy(x) : ''}`).join('') }; // prettier-ignore
      }
      const cdp = win.webContents.debugger;
      async function traced(work: () => Promise<Any>): Promise<[Any, Any[]]> {
        const events: Any[] = [];
        let ended = () => {};
        const all = new Promise<void>(r => (ended = r)),
          listen = (_: Any, method: string, x: Any) => {
            if (method === 'Tracing.dataCollected') events.push(...x.value);
            if (method === 'Tracing.tracingComplete') ended();
          };
        cdp.on('message', listen);
        await cdp.sendCommand('Tracing.start', { transferMode: 'ReportEvents', categories: '-*,devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing' + (process.env.SF_QA_TRACE === 'functions' ? ',disabled-by-default-v8.cpu_profiler' : '') }); // prettier-ignore
        const answer = await work();
        await cdp.sendCommand('Tracing.end');
        await all;
        cdp.off('message', listen);
        return [answer, events];
      }
      // (back: what puts the page as it was, before the step is tried again)
      async function step(name: string, code: string, back = '') {
        let best = Infinity,
          full = Infinity,
          parts = '';
        for (let i = 0; i < 6 && best >= 50; i++) {
          if (i && back) await run(`${back};await new Promise(r=>setTimeout(r,700));`);
          const [ms, events] = await traced(() =>
              run(
                `const seen=[];const o=new PerformanceObserver(l=>seen.push(...l.getEntries().map(e=>e.duration)));o.observe({entryTypes:['longtask']});performance.mark('qa-from');${code};await new Promise(r=>setTimeout(r,700));for(let i=0;i<100&&(document.querySelector('#subview')?.ariaBusy==='true'||/^\\s*Loading/.test(document.querySelector('#subview')?.textContent||''));i++)await new Promise(r=>setTimeout(r,100));await LibraryDraw.rest();performance.mark('qa-to');seen.push(...o.takeRecords().map(e=>e.duration));o.disconnect();return Math.max(0,...seen);`
              )
            ),
            t = inTrace(events);
          best = Math.min(best, ms);
          if (t.ms < full) ({ ms: full, parts } = t);
        }
        longest[name] = Math.round(full * 10) / 10;
        console.log(`${name}: ${longest[name]} ms in one go${best >= 50 ? ', over the limit' : ''}${process.env.SF_QA_TRACE ? parts : ''}`);
        if (best >= 50) slow[name] = Math.round(best);
      }
      // librarydraw.ts: whatever a box showed before, and however long the list, it ends as the HTML alone would have made it; rows that did not change stay
      async function drawing() {
        const seen = await run(`
          const box=document.createElement('div');document.body.append(box);
          const row=(i,t='')=>'<tr id="r'+i+'"><td><input type="checkbox"'+(t==='x'?' checked':'')+'>'+i+(t==='x'?'':t)+'</td></tr>',
            page=(rows,top='')=>'<div class="p">'+top+'<div class="lib-box"><table><tbody data-parts="7">'+rows.join('')+'</tbody></table></div><p>below</p></div>',
            n=(k,f=i=>'')=>Array.from({length:k},(_,i)=>row(i,f(i))),
            whole=h=>{const t=document.createElement('template');t.innerHTML=h;return t.innerHTML};
          const pages=[page(n(40)),page(n(40,i=>i===30?'x':'')),page(n(40),'<nav>bar</nav>'),page(n(3)),page(n(25,i=>i%2?' odd':'')),page([]),'<p>nothing</p>',page(n(9)),page([...n(20)].reverse()),page(n(60))];
          const wrong=[];let first=0;
          for(const [i,h] of pages.entries()){
            LibraryDraw.put(box,'qa',h);
            if(!i)first=box.querySelectorAll('tr').length;
            await LibraryDraw.rest();
            if(box.innerHTML!==whole(h))wrong.push(i);
            if([...box.querySelectorAll('input')].some(x=>x.checked!==x.hasAttribute('checked')))wrong.push('ticks '+i);
          }
          // a newer page ends the one that was still being drawn; another box and another key begin empty
          LibraryDraw.put(box,'qa',pages[9]);LibraryDraw.put(box,'qa',pages[3]);await LibraryDraw.rest();await new Promise(r=>setTimeout(r,200));
          if(box.innerHTML!==whole(pages[3]))wrong.push('two at once');
          const had=box.firstElementChild;LibraryDraw.put(box,'other',pages[3]);await LibraryDraw.rest();
          if(box.firstElementChild===had)wrong.push('another page is a new one');
          // a page written by something else in between is not drawn over in parts
          LibraryDraw.put(box,'qa',pages[9]);box.innerHTML='<p>mine</p>';await LibraryDraw.rest();await new Promise(r=>setTimeout(r,200));
          if(box.innerHTML!=='<p>mine</p>')wrong.push('drew over another page');
          // what was ticked by hand and is not chosen in the new page is not ticked; a row that stays the same is the same element
          LibraryDraw.put(box,'qa',pages[0]);await LibraryDraw.rest();
          const r=[...box.querySelectorAll('tr')];r[35].querySelector('input').checked=true;
          LibraryDraw.put(box,'qa',pages[1]);await LibraryDraw.rest();
          const x=[...box.querySelectorAll('tr')];
          if(x[35].querySelector('input').checked||!x[30].querySelector('input').checked)wrong.push('ticked by hand');
          if(x.some((e,i)=>e!==r[i]))wrong.push('a row was made again');
          box.remove();return {wrong,first};`); // prettier-ignore
        assert.deepEqual(seen, { wrong: [], first: 7 }, 'a page that is drawn in parts ends as the whole page');
      }
      // the filters, the sort and the figures of a list with pages go over all of it, and what was chosen stays while a record is open
      async function wholeLists(goTo: (id: string) => string) {
        const wanted = await run(`const k=await api.add('raceclasses',{name:'Rare',color:'#22aa88'}),all=(await api.catalogue('slotcars',{light:true})).items,car=all[200];await api.update('slotcars',car.id,{raceClass:k.id});return {id:car.id,klass:k.id};`); // prettier-ignore
        const shown = () => run(`return [...document.querySelectorAll('.gx-card')].map(c=>c.dataset.view);`) as Promise<string[]>,
          pager = () => run(`return document.querySelector('.catalogue-navigation [role=status]')?.textContent||'';`) as Promise<string>,
          settle = `await new Promise(r=>setTimeout(r,200));for(let i=0;i<100&&(document.querySelector('#subview').ariaBusy==='true'||!document.querySelector('#subview .gx,#subview .rh'));i++)await new Promise(r=>setTimeout(r,100));await LibraryDraw.rest()`; // (the list is read again)
        await run(`${goTo('slotcars')};${settle};document.querySelector('#vgrid')?.click();${settle};`);
        assert.equal(await pager(), 'Page 1 of 7 · 1–48 of 300');
        assert.ok(!(await shown()).includes(wanted.id));
        for (let i = 2; i <= 5; i++) await run(`document.querySelector('[data-catalogue-next]').click();${settle};`);
        assert.equal(await pager(), 'Page 5 of 7 · 193–240 of 300');
        assert.ok((await shown()).includes(wanted.id), 'the wanted car is on page 5');
        // the pager is under the list: another page starts at its top again
        await run(`document.querySelector('.catalogue-navigation').scrollIntoView({block:'end'});`);
        assert.ok((await run('return scrollY;')) > 500);
        await run(`document.querySelector('[data-catalogue-next]').click();${settle};`);
        assert.deepEqual([await pager(), await run('return scrollY;')], ['Page 6 of 7 · 241–288 of 300', 0]);
        await run(
          `document.querySelector('.catalogue-navigation').scrollIntoView({block:'end'});document.querySelector('[data-catalogue-prev]').click();${settle};`
        );
        assert.deepEqual([await pager(), await run('return scrollY;')], ['Page 5 of 7 · 193–240 of 300', 0]);
        await shots('big-slotcars-page-5');
        await step(
          'filter the cars on a class',
          `document.querySelector('[data-gx-filter="class:${wanted.klass}"]').click()`,
          `document.querySelector('[data-gx-filter="all"]').click()`
        );
        assert.deepEqual(await shown(), [wanted.id], 'the filter finds the car of page 5');
        await has('300cars', '1Rare');
        await shots('big-slotcars-filter');
        const more = await run(`return document.querySelector('[data-gx-filter]:not([data-gx-filter="all"])').dataset.gxFilter;`);
        await step(
          'filter them on another class',
          `document.querySelector('[data-gx-filter="${more}"]').click()`,
          `document.querySelector('[data-gx-filter="class:${wanted.klass}"]').click()`
        );
        assert.match(await pager(), /^Page 1 of [2-6] /);
        await step(
          'sort them by runs',
          `const s=document.querySelector('[data-gx-sort]');s.value='runs';s.dispatchEvent(new Event('change',{bubbles:true}))`,
          `const s=document.querySelector('[data-gx-sort]');s.value='name';s.dispatchEvent(new Event('change',{bubbles:true}))`
        );
        await step(
          'the next page',
          `document.querySelector('[data-catalogue-next]').click()`,
          `document.querySelector('[data-catalogue-prev]').click()`
        );
        // a car is opened from page 2 and closed again: the same filter, sort and page
        await run(
          `document.querySelector('[data-gx-filter="${more}"]').click();${settle};document.querySelector('[data-catalogue-next]').click();${settle};`
        );
        const was = [await pager(), ...(await shown())];
        assert.match(was[0], /^Page 2 /);
        await run(`document.querySelector('.gx-card h3').click();${settle};`);
        await there('[data-do="close"]');
        await run(`document.querySelector('[data-do="close"]').click();${settle};`);
        assert.deepEqual([await pager(), ...(await shown())], was, 'the list is as it was left');
        assert.equal(await run(`return document.querySelector('[data-gx-sort]').value;`), 'runs');
        // the car with the most runs of all is the first of the whole list, wherever its name puts it
        await run(`document.querySelector('[data-gx-filter="all"]').click();${settle};`);
        const most = await run(`const b=await LibraryBook.load(),all=(await api.catalogue('slotcars',{light:true})).items.map(c=>b.figures('carId',c.id).runs);return [b.figures('carId',document.querySelector('.gx-card').dataset.view).runs,Math.max(...all)];`); // prettier-ignore
        assert.equal(most[0], most[1]);
        await run(
          `const s=document.querySelector('[data-gx-sort]');s.value='name';s.dispatchEvent(new Event('change',{bubbles:true}));${settle};`
        );
        await step('show the cars as a list', `document.querySelector('#vlist').click()`, `document.querySelector('#vgrid').click()`);
        await shots('big-slotcars-rows');
        await step(
          'choose all of a page',
          `document.querySelector('[data-pick-all]').click()`,
          `document.querySelector('[data-pick-all]').click()`
        );
        await has('48 chosen');
        // ticking a row far down the list: the list stays where it is, the box keeps the focus, and no row is made again
        await run(`document.querySelector('[data-bulk="clear"]').click();${settle};`);
        const kept = await run(`const all=[...document.querySelectorAll('.gx-table [data-pick]')],b=all[40],rows=[...document.querySelectorAll('.gx-table>*')];b.scrollIntoView({block:'center'});b.focus({preventScroll:true});const top=()=>Math.round(b.getBoundingClientRect().top),y=scrollY,t=top(),seen=[];let go=true;const look=()=>{seen.push(Math.abs(top()-t)>1||document.activeElement!==b);if(go)requestAnimationFrame(look)};requestAnimationFrame(look);b.click();${settle};go=false;return {y,moved:seen.filter(Boolean).length,ticked:b.isConnected&&b.checked,same:rows.every(x=>x.isConnected),chosen:document.querySelector('.gx').innerText.includes('1 chosen')};`); // prettier-ignore
        assert.ok(kept.y > 500);
        assert.deepEqual(kept, { y: kept.y, moved: 0, ticked: true, same: true, chosen: true });
        await run(`document.querySelector('[data-bulk="clear"]').click();${settle};document.querySelector('#vgrid').click();${settle};`);
        await run(`${goTo('drivers')};${settle};`);
        assert.equal(await pager(), 'Page 1 of 2 · 1–100 of 150');
        await step(
          'filter the drivers',
          `document.querySelector('[data-gx-filter="junior"]').click()`,
          `document.querySelector('[data-gx-filter="all"]').click()`
        );
        await step(
          'sort the drivers',
          `const s=document.querySelector('[data-gx-sort]');s.value='wins';s.dispatchEvent(new Event('change',{bubbles:true}))`,
          `const s=document.querySelector('[data-gx-sort]');s.value='name';s.dispatchEvent(new Event('change',{bubbles:true}))`
        );
        await run(`document.querySelector('[data-gx-filter="all"]').click();${settle};`);
        await step(
          'the next page of the drivers',
          `document.querySelector('[data-catalogue-next]').click()`,
          `document.querySelector('[data-catalogue-prev]').click()`
        );
        // what is searched for in the statistics stays too
        await run(`await LibraryPages.go('statistics',{kind:'drivers'});const f=document.querySelector('[data-find]');f.value='jansen';f.dispatchEvent(new Event('input',{bubbles:true}));${settle};`); // prettier-ignore
        await wait(600);
        await click('[data-stats]');
        await click('[data-do="stats-back"]');
        await there('[data-find]');
        assert.equal(await run(`return document.querySelector('[data-find]').value;`), 'jansen');
        await run(`await LibraryPages.go('statistics',{kind:'cars'});`);
        // Home: the last runs of a car that was driven long before the newest 100 runs
        const old = await run(`let after,rows=[];do{const p=await api.rallyRuns({limit:200,...(after?{after}:{})});rows.push(...p.runs);after=p.next;}while(after);const key=x=>x.stageId+x.driverId+x.carId,ok=rows.filter(x=>x.measuredUs!==null&&x.status==='ok'),r=ok.filter((x,i)=>ok.findIndex(y=>key(y)===key(x))===i).at(-1);localStorage.setItem('sf-home-mode','practice');localStorage.setItem('sf-home-practice',JSON.stringify({stageId:r.stageId,driverId:r.driverId,carId:r.carId}));state.tab='home';await render();await new Promise(x=>setTimeout(x,1500));return {n:rows.length,at:rows.indexOf(r),time:HallText.time(r.measuredUs)};`); // prettier-ignore
        assert.ok(old.at > 100);
        assert.ok(
          (await run(`return document.querySelector('.rm-pick').textContent.split('Last 5 runs')[1];`)).includes(old.time),
          'the last runs of this car'
        );
        await run(`localStorage.removeItem('sf-home-mode');`);
      }
      // every form a person opens, in the big club: how long the page is busy in one go, and the whole form as it is when it is ready
      async function forms() {
        const shut = `document.querySelectorAll('dialog[open]').forEach(d=>d.close());await new Promise(r=>setTimeout(r,300))`,
          top = `[...document.querySelectorAll('dialog[open]')].at(-1)`,
          press = (sel: string) => `(${top}||document).querySelector(${JSON.stringify(sel)}).click()`;
        async function picture(name: string) {
          if (process.env.SF_QA_PICTURES === 'no') return;
          for (const width of [1600, 900])
            for (const theme of ['dark', 'light']) {
              await size(width, 2600);
              await run(`state.settings.theme='${theme}';applyTheme();document.activeElement?.blur();`);
              await still();
              fs.writeFileSync(path.join(out, `form-${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
            }
          win.setContentSize(1600, 1000);
          await run(`state.settings.theme='dark';applyTheme();`);
          await still();
        }
        async function form(name: string, code: string, back = shut) {
          await step('form: ' + name, code, back);
          await until(() => run(`return !!${top};`), name);
          await picture(name.replace(/[^a-z0-9]+/gi, '-'));
        }
        await run(`await api.add('teams',{name:'Night shift',members:(await api.list('drivers')).slice(0,6).map(d=>d.id)});`);
        // the pages of the Database
        for (const [e, what] of [
          ['slotcars', 'car'],
          ['drivers', 'driver'],
          ['teams', 'team'],
          ['tracks', 'stage']
        ]) {
          await sub(e);
          await wait(900);
          await run(
            `window.__item=(await api.list('${e}')).at(${e === 'teams' ? 0 : 3});window.__plain=${e === 'tracks' ? '{plain:true}' : 'undefined'};`
          );
          await form('change a ' + what, `openForm('${e}',window.__item,window.__plain)`);
          await run(shut);
          await form('new ' + what, `openForm('${e}',null,window.__plain)`);
          await run(shut);
          await form('every field of a ' + what, `openView('${e}',window.__item)`);
          await run(shut);
          await form('extra fields of a ' + what, `await openExtra('${e}')`);
          await run(shut);
        }
        const leave = `await LibraryPages.leave();state.tab='database';state.sub='raceclasses';await render();await new Promise(r=>setTimeout(r,700))`;
        await run(leave);
        await step('form: class', `openForm('raceclasses',(await api.list('raceclasses'))[0])`, leave);
        await run(leave);
        await step('form: new class', `openForm('raceclasses',null)`, leave);
        await run('await LibraryPages.leave();');
        // Rally Setup
        await run(`await RallySetup.open({sub:'championships'});await new Promise(r=>setTimeout(r,700));`);
        await form('new championship', press('[data-do="champ-new"]'));
        await run(shut);
        await run(`document.querySelector('[data-do="champ"]')?.click();await new Promise(r=>setTimeout(r,900));`);
        await form('change a championship', press('[data-do="champ-edit"]'));
        await run(shut);
        await run(`await RallySetup.open({sub:'rulebooks'});await new Promise(r=>setTimeout(r,700));`);
        await run(`document.querySelector('[data-do="book-new"]').click();await new Promise(r=>setTimeout(r,1500));${shut};`);
        await form('rulebook', `RallySetup.edit('rulebooks',(await api.list('rulebooks')).at(-1))`);
        await run(shut);
        // a new rally, page by page, and what is asked on its own pages
        await run(`await RallySetup.open({sub:'rallies'});await new Promise(r=>setTimeout(r,700));`);
        await form('new rally', press('[data-do="new-event"]'));
        const fill = (name: string, v: string) => `{const f=${top}.querySelector('[data-in="${name}"]');f.value='${v}';f.dispatchEvent(new Event('change',{bubbles:true}));}`, // prettier-ignore
          back = `${press('[data-do="back"]')};await new Promise(r=>setTimeout(r,500))`;
        await run(`${fill('name', 'Spring Stages')}await new Promise(r=>setTimeout(r,300));${fill('date', '2027-03-20')}`);
        await form('new rally, stages', press('[data-do="next"]'), back);
        for (let i = 1; i <= 5; i++) await run(`${press(`.ru-plist button:nth-child(${i})`)};await new Promise(r=>setTimeout(r,300));`);
        await form('new rally, entries', press('[data-do="next"]'), back);
        await form(
          'new rally, one entry',
          press('[data-do="add"]'),
          `${press('[data-do="close"]')};await new Promise(r=>setTimeout(r,500))`
        );
        await run(`${press('[data-do="close"]')};await new Promise(r=>setTimeout(r,500));`);
        await form('new rally, groups', press('[data-do="next"]'), back);
        await form('new rally, is this right', press('[data-do="next"]'), back);
        await run(`${press('[data-do="create"]')};await new Promise(r=>setTimeout(r,2500));`);
        const page = (id: string) => run(`${press(`[data-do="page"][data-id="${id}"]`)};await new Promise(r=>setTimeout(r,900));`);
        await page('entries');
        await run(`${press('[data-do="copy-entries"]')};await new Promise(r=>setTimeout(r,900));${fill('id', 'winter-3')}await new Promise(r=>setTimeout(r,400));${press('[data-do="ok"]')};await new Promise(r=>setTimeout(r,2500));${press('.btn.primary')};await new Promise(r=>setTimeout(r,900));`); // prettier-ignore
        await form('an entry', press('[data-do="edit-entry"]'));
        await run(shut);
        await form('another entry', press('[data-do="add-entry"]'));
        await run(shut);
        await page('checkin');
        await run(
          `${press('[data-do="scrut-on"]')};await new Promise(r=>setTimeout(r,900));${press('[data-do="all-in"]')};await new Promise(r=>setTimeout(r,900));`
        );
        await until(() => run(`return !!document.querySelector('[data-do="car"]');`), 'the cars can be checked');
        await form('check a car', press('[data-do="car"]'));
        await run(shut);
        await page('groups');
        await form('keep together', press('[data-do="pairs"]'));
        await run(shut);
        await page('dashboard');
        for (const id of ['basics', 'stages', 'classes', 'rules']) {
          await form('rally ' + id, press(`[data-do="${id}"]`));
          await run(shut);
        }
        // a form that comes in parts: nothing of it moves, the focus and what is typed stay, and Save and Escape do not wait for the rest
        for (const [e, field] of [
          ['slotcars', '#f-model'],
          ['drivers', '#f-name'],
          ['tracks', '#f-name']
        ]) {
          await sub(e);
          await wait(900);
          const record = () => run(`const r=(await api.list('${e}')).at(5);delete r.updatedAt;delete r.revision;return r;`),
            open = `openForm('${e}',(await api.list('${e}')).at(5),${e === 'tracks' ? '{plain:true}' : 'undefined'})`,
            before = await record();
          const seen = await run(`const frame=()=>new Promise(r=>requestAnimationFrame(r)),at=()=>[document.querySelector('#dlg'),document.querySelector('${field}'),...document.querySelectorAll('#dlg .rshd,#dlg .rsfoot,#dlg .rsri')].map(x=>{const b=x.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round).join()}).join(' ');
            ${open};const parts=document.querySelectorAll('.fp-wait').length;await frame();await frame();const rest=document.querySelectorAll('.fp-wait').length,places=new Set([at()]),f=document.querySelector('${field}');f.focus();f.setSelectionRange(f.value.length,f.value.length);document.execCommand('insertText',false,' x');
            for(let i=0;i<60;i++){await frame();places.add(at());}
            return {parts,rest,places:places.size,focus:document.activeElement===f,typed:f.value.endsWith(' x'),waits:document.querySelectorAll('.fp-wait').length};`); // prettier-ignore
          if (e === 'slotcars')
            assert.ok(
              seen.parts > seen.rest && seen.rest > 0,
              `the form of a car comes in parts, and is typed in before the last: ${seen.parts}, ${seen.rest}`
            ); // (the others are short)
          assert.deepEqual({ ...seen, parts: 0, rest: 0 }, { parts: 0, rest: 0, places: 1, focus: true, typed: true, waits: 0 }, `${e}: nothing moves while the form comes`); // prettier-ignore
          await run(shut);
          // Escape: closed at once, without a question
          await run(`${open};window.__waits=document.querySelectorAll('.fp-wait').length;`);
          win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
          win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
          await until(() => run(`return !document.querySelector('dialog[open]');`), 'Escape closes the form');
          if (e === 'slotcars') assert.ok((await run('return window.__waits;')) > 0);
          // Save before the rest is there: the whole record is written as it was
          await run(`${open};document.querySelector('#dlg [type=submit]').click();`);
          await until(() => run(`return !document.querySelector('dialog[open]');`), 'the form is saved');
          const after = await record();
          for (const k of Object.keys(before)) assert.deepEqual(after[k], before[k], `${e}: ${k} is the same after a save`);
        }
      }
      async function clubs() {
        const goTo = (id: string) => `state.tab='database';state.sub='${id}';await render()`,
          type = (t: string) => `const f=document.querySelector('[data-find]');f.value='${t}';f.dispatchEvent(new Event('input',{bubbles:true}));await new Promise(r=>setTimeout(r,400))`; // prettier-ignore
        const n = await run(
          `return [(await api.list('tracks')).length,(await api.list('slotcars')).length,(await api.list('drivers')).length];`
        );
        assert.deepEqual(n, phase === 'big' ? [40, 300, 150] : [1, 0, 0]);
        await drawing();
        await sub('tracks');
        await run(`document.querySelector('[data-mode="grid"],#vgrid')?.click();await new Promise(r=>setTimeout(r,900));`);
        for (const id of [
          'tracks',
          'slotcars',
          'drivers',
          'teams',
          'raceclasses',
          'makers',
          'records',
          'rallies',
          'standings',
          'statistics'
        ]) {
          await step('open ' + id, goTo(id));
          await shots(`${phase}-${id}`);
        }
        await step('open the figures of all cars', `await LibraryPages.go('statistics',{kind:'cars'})`);
        await shots(`${phase}-statistics-cars`);
        await step('open the figures of all stages', `await LibraryPages.go('statistics',{kind:'tracks'})`);
        await shots(`${phase}-statistics-stages`);
        await step(
          'sort them',
          `document.querySelector('[data-sort="name"]').click()`,
          `document.querySelector('[data-sort="runs"]').click()`
        );
        const stage = await run(`return (await api.list('tracks')).at(-1).id;`);
        await step('open one stage', `await LibraryPages.go('statistics',{kind:'tracks',id:'${stage}'})`);
        await shots(`${phase}-statistics-stage`);
        await step('open the Stage editor', `await LibraryPages.leave();${goTo('tracks')};await new Promise(r=>setTimeout(r,500));document.querySelector('[data-edit="${stage}"]').click()`); // prettier-ignore
        await has('In plain words');
        await shots(`${phase}-stage-editor`);
        await run(`await LibraryPages.leave();`);
        if (phase === 'one') return;
        await wholeLists(goTo);
        await step('search the Record Book', `${goTo('records')};${type('harbour')}`, type(''));
        await run(type(''));
        await step(
          'open a cell of the Record Book',
          `document.querySelectorAll('.lib-rbc')[9].click()`,
          `document.querySelectorAll('.lib-rbc')[0].click()`
        );
        await step('search the drivers', `await LibraryPages.go('statistics',{kind:'drivers'});${type('jansen')}`, type(''));
        for (const [e, kind] of [
          ['slotcars', 'cars'],
          ['drivers', 'drivers']
        ]) {
          // prettier-ignore
          const id = await run(`return (await api.list('${e}')).at(3).id;`);
          await step('open the card of one of the ' + kind, `await LibraryPages.go('${e}',{id:'${id}'})`);
          await shots(`big-card-${kind}`);
          await step('open the figures of one of the ' + kind, `await LibraryPages.go('statistics',{kind:'${kind}',id:'${id}'})`);
          await shots(`big-statistics-one-${kind}`);
        }
        // every field of a car, to look at and to change: its figures come from the rallies, as in Statistics
        const car = await run(`return (await api.list('slotcars')).at(3).id;`),
          figure = (id: string) => run(`const e=document.querySelector('${id}');return e.value??e.textContent;`) as Promise<string>,
          filled = `for(let i=0;i<100&&/Calculating|^$/.test(document.querySelector('ID')?.textContent||'');i++)await new Promise(r=>setTimeout(r,50))`; // prettier-ignore
        await run(`await LibraryPages.leave();${goTo('slotcars')};await new Promise(r=>setTimeout(r,900));`);
        const [runs, wins] = await run(`const f=(await LibraryBook.load()).figures('carId','${car}');return [f.runs,f.wins].map(String);`);
        assert.ok(Number(runs) > 0);
        const item = `(await api.list('slotcars')).find(c=>c.id==='${car}')`;
        await step('look at every field of a car', `openView('slotcars',${item});${filled.replace('ID', '#vc_byTrack')}`, `document.querySelector('dialog[open]')?.close()`); // prettier-ignore
        assert.deepEqual([await figure('#vc_runs'), await figure('#vc_wins')], [runs, wins]);
        assert.match(await figure('#vc_byTrack'), /Best.*Average.*Practice counts only for the mileage/s);
        await run(`document.querySelector('#vc_byTrack').scrollIntoView({block:'center'});`);
        await shots('big-car-every-field');
        await run(`document.querySelector('dialog[open]')?.close();`);
        // (making the form itself is one task of about 100 ms on a busy computer, for every kind of record: systemsheet.ts; the step is its figures)
        await run(`await openForm('slotcars',${item});${filled.replace('ID', '#f-_byTrack')};await new Promise(r=>setTimeout(r,500));`);
        await step('the figures in the form of a car', `LibraryBook.forget();document.querySelector('#f-_byTrack').innerHTML=carTracksHtml(await loadCarStats(${item}))`); // prettier-ignore
        assert.deepEqual([await figure('#f-_runs'), await figure('#f-_wins')], [runs, wins]);
        await run(`document.querySelectorAll('dialog[open] .fgroup').forEach(e=>{e.open=/Statistics/.test(e.textContent.slice(0,40));});document.querySelector('#f-_byTrack').scrollIntoView({block:'center'});`); // prettier-ignore
        await shots('big-car-form');
        await run(`document.querySelector('dialog[open]')?.close();`);
      }
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' }); // (the times of the sample are UTC)
        await wait(1200);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        const clock = W.at(phase === 'now' ? '20:43' : '21:40');
        await run(`Date.now=()=>${clock};`);

        if (phase === 'now') {
          await sub('tracks');
          await has('Forest Loop', '41.52', 'Quarry Climb', '25.61', 'Lap loop · 3 laps', '13.4 m');
          await run(`document.querySelector('[data-mode="grid"],#vgrid')?.click();await new Promise(r=>setTimeout(r,900));`);
          await there('.gx-card');
          await shots('1-stages');
          // the Stage editor
          await click(`[data-edit="${await run(`return (await api.list('tracks')).find(t=>t.name==='Quarry Climb').id;`)}"]`);
          await has('In plain words', 'point-to-point stage', 'Split 2', 'Records per class', '25.88', '25.70', 'Lap loop');
          await shots('2-stage-editor');
          // (what is on the page follows the type; a change is saved and read back)
          const quarry = await run(`return (await api.list('tracks')).find(t=>t.name==='Quarry Climb').id;`);
          await click('[data-type="crossover"]');
          await has('The two lanes', 'double laps', 'Records count per type, laps, start and length');
          await shots('2-stage-editor-crossover');
          await click('[data-type="pointToPoint"]');
          await set('[data-f="ownMax"]', true);
          await set('[data-f="max"]', '95');
          await set('[data-f="code"]', 'q-x');
          // (leaving with a change that is not saved: asked first, and Keep editing keeps it)
          await run(`[...document.querySelectorAll('#subtabs button')].find(b=>/Drivers/.test(b.textContent)).click();`);
          await until(
            () => run(`return [...document.querySelectorAll('dialog[open] button')].some(b=>/Keep editing/.test(b.textContent));`),
            'the question about unsaved changes'
          );
          await run(
            `[...document.querySelectorAll('dialog[open] button')].find(b=>/Keep editing/.test(b.textContent)).click();await new Promise(r=>setTimeout(r,300));`
          );
          assert.deepEqual(await run(`return [state.sub,document.querySelector('[data-f="max"]').value];`), ['tracks', '95']);
          await click('[data-do="save"]');
          await there('.gx-card');
          const saved = await run(`return (await api.list('tracks')).find(t=>t.id==='${quarry}');`);
          assert.deepEqual([saved.type, saved.code, saved.overrides['run.maxTimeSec'], saved.splits], ['pointToPoint', 'QX', 95, 2]);
          // the way to the sensor test
          await click(`[data-test="${quarry}"]`);
          assert.deepEqual(await run(`return [state.tab,state.settingsSub,state.hwSub];`), ['settings', 'hardware', 'test']);
          // cars
          await sub('slotcars');
          await has('Subaru', 'Classic', '80s & 90s', 'Modern', 'Stage wins', 'Max times');
          await shots('3-cars');
          const car = await run(`return (await api.list('slotcars')).find(c=>/037/.test(c.model)).id;`);
          await click(`.gx-card[data-view="${car}"] h3`);
          await has('Class check', 'First rallied 1982', '41.98', '+0.46', 'record');
          await shots('3-car-card');
          // the way back after the edit dialog is the card
          await click('[data-do="edit"]');
          await there('dialog[open] #cancel, dialog[open] [data-close], dialog[open] button');
          await run(`document.querySelector('dialog[open]').close();await new Promise(r=>setTimeout(r,900));`);
          await has('Class check');
          await click('[data-do="close"]');
          await there('.gx-card');
          // drivers and teams
          await sub('drivers');
          await has('Mila Bos', 'Junior', 'Class wins');
          await shots('4-drivers');
          await run(
            `document.querySelector('.gx-card[data-view="'+(await api.list('drivers')).find(d=>d.name==='Pieter Jansen').id+'"] h3').click();`
          );
          await has('Best per stage', 'Winter Stages', 'Subaru');
          await has('All cars are mixed', 'several cars');
          await shots('4-driver-card');
          await run(
            `const s=document.querySelector('[data-progress]');s.value=[...s.options].find(o=>/Impreza/.test(o.text)).value;s.dispatchEvent(new Event('change',{bubbles:true}));`
          );
          await has('than the month before');
          assert.ok(!(await run(`return document.querySelector('[data-progress-of]').textContent.includes('mixed');`)));
          await shots('4-driver-card-one-car');
          await sub('teams');
          await shots('4-teams');
          // classes
          await sub('raceclasses');
          await has('before 1980', '58 mm', '1980–1999', '2000 and later');
          await click(`[data-edit="${await run(`return (await api.list('raceclasses')).find(c=>c.name==='Classic').id;`)}"]`);
          await has('eligibility', 'Not allowed', 'Inline or angled');
          await shots('5-classes');
          await click('[data-seg="motorType"][data-v="angled"]');
          await set('[data-f="rearAxleMax"]', '57.5');
          await click('[data-do="save"]');
          await has('57.5 mm');
          const cls = await run(`return (await api.list('raceclasses')).find(c=>c.name==='Classic');`);
          assert.deepEqual([cls.magnets, cls.motorType, cls.rearAxleMax, cls.yearTo], ['no', 'angled', 57.5, 1979]);
          // letters on the badge of one class, a picture on that of another, and a picture of a stage: on every page that shows them
          await click(`[data-edit="${cls.id}"]`);
          await set('[data-f="badge"]', ' <C ');
          await shots('5-class-badge');
          await click('[data-do="save"]');
          await run(`const pic=(w,h,c)=>{const e=document.createElement('canvas');e.width=w;e.height=h;const g=e.getContext('2d');g.fillStyle=c;g.fillRect(0,0,w,h);g.fillStyle='#fff';g.beginPath();g.arc(w/2,h/2,h/3,0,7);g.fill();return e.toDataURL('image/png');};
            await api.update('raceclasses',(await api.list('raceclasses')).find(c=>c.name==='Modern').id,{badgePicture:pic(96,96,'#24407f')});
            await api.update('tracks','quarry-climb',{picture:pic(1600,900,'#6b4a2a')});await RallyArt.load();`);
          assert.equal(await run(`return (await api.list('raceclasses')).find(c=>c.name==='Classic').badge;`), '<C');
          assert.ok(await run(`const i=new Image();i.src=RallyArt.stage('quarry-climb');await i.decode();return i.width===512;`), 'the picture is made small once'); // prettier-ignore
          await sub('raceclasses');
          await there('.lib-ct img');
          await shots('5-classes-badges');
          await sub('slotcars');
          await there('.gx-badge.cls i.ra-m');
          await there('.gx-badge.cls img.ra-m');
          await shots('3-cars-badges');
          await run(`await LibraryPages.go('statistics',{kind:'tracks',id:'quarry-climb'});`);
          await there('.lib-hdart img.lib-stpic');
          await shots('8-statistics-stage-picture');
          // Rally Setup: the stages of a rally, on its page and where they are chosen
          await run(`await RallySetup.open({eventId:(await api.list('events'))[0].id});await new Promise(r=>setTimeout(r,800));`);
          await there('.ru-stpic');
          await shots('setup-stage-pictures');
          await run(`void RallySetup.make();await new Promise(r=>setTimeout(r,900));`);
          await set('dialog[open] input[placeholder^="Such as Winter"]', 'Night of the pictures');
          await click('dialog[open] [data-do="next"]');
          await there('dialog[open] .ru-sa img');
          await there('dialog[open] .ru-sa svg');
          await shots('setup-choose-stages');
          await click('dialog[open] [data-do="back"]');
          await click('dialog[open] [data-do="close"]');
          await run(`state.tab='database';state.sub='tracks';await render();`);
          await sub('makers');
          await has('Subaru');
          await shots('7-makers');
          await sub('records');
          await has('42.61', '41.98', '41.52', "Tonight's best in Classic: 42.95 Jeroen Bakker, +0.34 to the record");
          await shots('6-record-book');
          await click('[data-seg="context"][data-v="practice"]');
          await has('Practice times are kept apart');
          await shots('6-practice');
        } else if (phase === 'big' || phase === 'one') await clubs();
        else if (phase === 'forms') await forms();
        else {
          await sub('records');
          await has('42.61', '41.98', '41.52');
          await click('.lib-rbc.all');
          await has('Beaten 2 times', 'stood 27 days', '−0.46');
          await shots('6-record-book-overall');
          await click('[data-do="csv"]');
          await has('Saved:');
          await click('[data-do="pdf"]');
          await until(async () => /pdf/i.test(await text()), 'the PDF', 60000);
          // a PDF is ready after another page was opened: the Record Book is not drawn again, and the page that is still being read comes
          await run(`const real=LibraryBook.load,held=[],old=document.querySelector('#subview');LibraryBook.load=async(...a)=>{await new Promise(r=>held.push(r));return real(...a)};
            const page=LibraryPages.go('rallies');for(let i=0;i<100&&!held.length;i++)await new Promise(r=>setTimeout(r,20));
            const late=LibraryPages.draw(old,'records');LibraryBook.load=real;await new Promise(r=>setTimeout(r,100));for(const go of held)go();await Promise.all([page,late]);`); // prettier-ignore
          await has('Winter Stages', 'Final');
          await sub('rallies');
          await has('Winter Stages', 'Final');
          await shots('7-rallies');
          await sub('standings');
          await has('70', '67', '51', '43', 'The best 4 of 5');
          await shots('7-standings');
          await sub('statistics');
          await has('Pieter Jansen', 'Stage wins');
          await shots('8-statistics');
          await click('[data-stats="drivers"]');
          await has('Per stage', 'Avg gap');
          await shots('8-statistics-driver');
          await run(
            `await LibraryPages.go('statistics',{kind:'tracks',id:(await api.list('tracks')).find(t=>t.name==='Forest Loop').id});`
          );
          await has('How the times are spread', 'Fastest');
          await shots('8-statistics-stage');
          // the stage is made longer: its times start again, and the ones of before are one press away
          await run(
            `await api.update('tracks','forest-loop',{length:15.2});await LibraryPages.go('statistics',{kind:'tracks',id:'forest-loop'});`
          );
          await has('25 older runs on another length are left out', 'No time on this length yet', '15.2 m (now)');
          await shots('8-statistics-longer');
          await click('[data-seg="length"][data-v="13.4"]');
          await has('The stage is 15.2 m now', '41.52', 'in 3 rallies');
          await shots('8-statistics-length-before');
        }
        const list = Object.entries(longest).sort((a, b) => b[1] - a[1]);
        if (list.length) console.log('The slowest first: ' + list.map(([name, ms]) => `${name} ${ms}`).join(', '));
        assert.deepEqual(slow, {}, 'every step under 50 ms');
        assert.deepEqual(errors, [], 'no error in the console');
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        app.exit(0);
      } catch (e: unknown) {
        console.error(e, errors.slice(0, 6));
        fs.writeFileSync(path.join(out, `failed-${phase}.png`), (await win.webContents.capturePage()).toPNG());
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main/main'));
}
export type {};
