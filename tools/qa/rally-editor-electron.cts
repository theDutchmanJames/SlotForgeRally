'use strict';
// The Layout Editor for a rally in the real app, on a temporary profile: the nine ready-made layouts are put in the list once and never overwritten,
// the Rally folder with its sub-folders, the stage choice, Duplicate for next stage, guidelines, Try It at every moment with driving clocks, the amber
// mark, saving the scope; Timing's own widgets, texts, rows and charts with rally values. Pictures at 1600 and 900 px, dark and light, in WP5b.
// Run with: node tools/node-ts.cts --electron tools/qa/rally-editor-electron.cts   (npm run build first)
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('rally-editor');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-editor-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => (console.error('Rally editor check: too slow'), app.exit(2)), 200000);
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
    const looks = async (name: string, height = 1000) => {
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, height);
          await run(`state.settings.theme='${theme}';applyTheme();`);
          await wait(450);
          await shot(`${name}-${width}-${theme}`);
        }
      win.setContentSize(1600, 1000);
      await run(`state.settings.theme='dark';applyTheme();`);
      await wait(250);
    };
    const tryIt = (attr: string) =>
      run(`document.querySelector('#e-try [data-rl-${attr}]').click();await new Promise(r=>setTimeout(r,350));`);
    try {
      await wait(1200);
      win.setMinimumSize(0, 0);
      await run(`state.tab='custom';state.customSub='layouts';state.editing=null;await render();await new Promise(r=>setTimeout(r,700));`);
      // ---- the list, once ----
      const first = await run(`return (await api.list('layouts')).map(l=>[l.name,l.ready,l.scope]);`);
      assert.equal(first.length, 9, 'nine ready-made layouts');
      await looks('1-list', 1500);
      await run(
        `const l=(await api.list('layouts'))[0];await api.update('layouts',l.id,{name:'My own words'});const x=(await api.list('layouts'))[1];await api.remove('layouts',x.id);await render();await new Promise(r=>setTimeout(r,500));`
      );
      const again = await run(`return (await api.list('layouts')).map(l=>l.name);`);
      assert.equal(again.length, 8, 'a removed layout does not come back by itself');
      assert.ok(again.includes('My own words'));
      await run(`document.querySelector('[data-rl-restore]').click();await new Promise(r=>setTimeout(r,700));`);
      const back = await run(`return (await api.list('layouts')).map(l=>l.name);`);
      assert.equal(back.length, 9);
      assert.ok(back.includes('My own words'), 'a changed layout is not overwritten');

      // ---- the editor ----
      await run(`const l=(await api.list('layouts')).find(l=>l.ready==='rally-hall-overview');document.querySelector('[data-try="'+l.id+'"]').click();await new Promise(r=>setTimeout(r,900));
        const i=state.editing.draft.widgets.findIndex(w=>w.type==='raonstage'&&w.opt.stageNo===4);state.editing.ltSelect(i);await new Promise(r=>setTimeout(r,300));`);
      await looks('2-editor');
      const t = () => run(`return document.querySelector('#canvas .lw.sel .lw-val').innerText;`);
      const a = await t();
      await wait(700);
      assert.notEqual(a, await t(), 'the clock of stage 4 drives');
      for (const [m] of await run('return RallyEditor.MOMENTS;')) {
        await tryIt(`moment="${m}"`);
        await shot(`3-try-${m}`);
      }
      await tryIt('moment="run"');
      const before = await run('return state.editing.draft.widgets.length;');
      await run(`document.getElementById('e-nextstage').click();await new Promise(r=>setTimeout(r,250));`);
      assert.deepEqual(await run('return [state.editing.draft.widgets.length,state.editing.sel[0].opt.stageNo];'), [before + 1, 5]);
      // this screen's stage on a whole-hall layout: the amber mark, and words about it
      await run(`document.querySelector('[data-rl-from="screen"]').click();await new Promise(r=>setTimeout(r,300));`);
      assert.ok(
        await run(
          `return !!document.querySelector('#canvas .lw.sel.lt-bad')&&/shows the stage of its screen/.test(document.getElementById('lt-warn').innerText);`
        )
      );
      await shot('4-amber');
      await run(
        `document.querySelector('[data-rl-from="follow"]').click();document.getElementById('e-guides').click();await new Promise(r=>setTimeout(r,250));`
      );
      if (await run(`return !!document.getElementById('gform');`)) {
        await shot('5-guidelines');
        await run(`document.getElementById('gform').requestSubmit();await new Promise(r=>setTimeout(r,250));`);
        assert.equal(await run('return state.editing.draft.guides.v.length;'), 4);
      }
      await run(`await editorSave();`);
      assert.equal(await run(`return (await api.getRecord('layouts',state.editing.id)).scope;`), 'hall');

      // ---- Timing's own widgets in a rally ----
      await run(`await api.add('chartdesigns',{name:'Stage times',style:'trend',metric:'lap',history:'all'});await api.add('chartdesigns',{name:'Places',style:'position',history:'all'});
        await api.add('chartdesigns',{name:'Gap',style:'trend',metric:'total',history:'all'});
        const ch=await api.list('chartdesigns');const kinds=Widgets.REGISTRY.filter(d=>d.palette!==false&&!d.hidden&&d.group!=='Rally'&&!/^(racechart|leaderboard|plugin|logo)/.test(d.type));
        const ws=[];kinds.forEach((d,i)=>{const w=Widgets.newWidget(d.type,0,10+(i%8)*123,6+Math.floor(i/8)*47);Object.assign(w,{w:116,h:43,title:d.label});w.opt={stageFrom:'fixed',stageNo:d.type==='dbestlap'||/^sector/.test(d.type)?4:4};ws.push(w)});
        const y=8+Math.ceil(kinds.length/8)*47;
        ch.forEach((c,i)=>{const w=Widgets.newWidget('racechart',null,10+i*245,y);Object.assign(w,{w:238,h:195,opt:{chartDesign:c.id}});ws.push(w)});
        const b=Widgets.newWidget('leaderboard',null,745,y);Object.assign(b,{w:245,h:195,opt:{orderBy:'class'}});ws.push(b);
        const x=Widgets.newWidget('textlane',0,10,y+201);Object.assign(x,{w:480,h:40});x.opt={text:'{carno} {name} on {stagename}: {time}, P{position}, {total} in all',stageFrom:'fixed',stageNo:4};ws.push(x);
        const z=Widgets.newWidget('textrace',null,500,y+201);Object.assign(z,{w:490,h:40});z.opt={text:'{runs} of {runsof} runs · slot {slot} ends in {slotleft}'};ws.push(z);
        const n=await api.add('layouts',{name:'Own widgets',scope:'hall',ratioW:16,ratioH:9,widgets:ws,guides:{v:[],h:[]},laneColors:[]});
        editorLeave();await render();await new Promise(r=>setTimeout(r,500));document.querySelector('[data-edit="'+n.id+'"]').click();await new Promise(r=>setTimeout(r,900));`);
      await run(
        `document.querySelector('#e-try [data-rl]').click();await new Promise(r=>setTimeout(r,500));document.querySelector('#e-try [data-rl="pause"]').click();`
      );
      await looks('6-timing-widgets');
      const words = await run(`return document.getElementById('canvas').innerText.replace(/\\s+/g,' ');`);
      for (const w of ['12 Sanne de Vries on Snow Pass', 'P2', '74 of 110 runs', '2:02.64', '+0.130', '+2.85'])
        assert.ok(words.includes(w), `${w} is on the canvas`);
      assert.equal(await run(`return document.getElementById('lt-warn')?.innerText||'';`), '', 'none of them is marked');
      // ---- the row designer and a canvas widget ----
      await run(
        `editorLeave();state.customSub='rows';await render();await new Promise(r=>setTimeout(r,500));[...document.querySelectorAll('button')].find(b=>/New row design/.test(b.textContent)).click();await new Promise(r=>setTimeout(r,800));`
      );
      await shot('7-rows');
      assert.match(await run(`return document.querySelector('.rowprev').innerText;`), /Pieter Jansen/);
      // ---- the results screens and the Commentary Booth ----
      await run(`editorLeave();state.customSub='resultscreen';await render();await new Promise(r=>setTimeout(r,600));`);
      await looks('8-results-setting', 1250);
      win.setContentSize(1600, 900);
      await run(
        `window.qaActs=[];RallyOver.show({frame:()=>RallySample.frame('final').frame,saved:'Final · 21:41',actions:[['close','Close the event','primary'],['back','Back to Hall Control','']],act:k=>qaActs.push(k)});await new Promise(r=>setTimeout(r,700));`
      );
      for (const [v] of await run('return RallyOver.VIEWS;')) {
        await run(
          `const b=document.querySelector('.rov-over [data-rov-view="${v}"]');if(b)b.click();else document.querySelector('.rov-over').innerHTML=RallyOver.html(RallySample.frame('now').frame,{view:'${v}'});await new Promise(r=>setTimeout(r,300));`
        );
        assert.equal(
          await run(
            `const p=document.querySelector('.rov-over .rov-page');return p.scrollHeight<=p.clientHeight+2&&p.scrollWidth<=p.clientWidth+2;`
          ),
          true,
          `the page ${v} fits`
        );
        assert.equal(
          await run(`const h=document.querySelector('.rov-over .rov-hero h2');return h.scrollWidth<=h.clientWidth+2;`),
          true,
          `the title of ${v} fits`
        );
        await shot(`9-finished-${v}`);
      }
      await run(`RallyOver.close();`);
      win.setContentSize(1600, 1000);
      await run(
        `state.customSub='audio';await render();await new Promise(r=>setTimeout(r,500));document.getElementById('newaud').click();await new Promise(r=>setTimeout(r,1200));`
      );
      assert.ok(
        await run(`return !!document.querySelector('[data-rally-prefix]')&&/Quiet club night/i.test(document.body.innerText);`),
        'the rally part of the Booth'
      );
      await run(
        `document.querySelector('[data-rally-prefix]').closest('.ab-presetbox').querySelector('details').open=true;document.querySelector('[data-rally-prefix]').scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,300));`
      );
      await looks('10-booth');
      assert.deepEqual(errors, []);
      console.log('Rally editor check: PASS');
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (e) {
      await shot('error').catch(() => {});
      console.error(e, errors.slice(0, 6));
      app.exit(1);
    }
  });
});
require(path.join(repo, 'app', 'main/main.js'));
