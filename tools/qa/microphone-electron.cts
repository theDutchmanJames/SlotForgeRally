// Recording how a name is said, in the real app with Chromium's made-up microphone (a beep): no real microphone is ever opened.
//   node tools/node-ts.cts --electron tools/qa/microphone-electron.cts
const { app } = require('electron'),
  path = require('node:path'),
  assert = require('node:assert/strict');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/microphone-' + process.pid));
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
let begun = false;
setTimeout(() => app.exit(2), 150000).unref();
const REC = '[data-name-record="j"]';
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (begun || !win.webContents.getURL().endsWith('index.html')) return;
    begun = true;
    const run = (s: string) => win.webContents.executeJavaScript('(async()=>{' + s + '})()');
    const until = async (s: string, what: string, ms = 15000) => {
      for (const end = Date.now() + ms; Date.now() < end; await wait(50)) if (await run('return ' + s)) return;
      throw Error('Too slow: ' + what + ' ' + (await run(`return document.querySelector('dialog[open]')?.innerText||''`)));
    };
    // a real press: the mouse, not el.click()
    const press = async (sel: string) => {
      const p = await run(
        `const e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,150));const r=e.getBoundingClientRect();return{x:Math.round(r.left+r.width/2),y:Math.round(r.top+r.height/2)}`
      );
      for (const type of ['mouseDown', 'mouseUp'] as const) win.webContents.sendInputEvent({ type, ...p, button: 'left', clickCount: 1 });
    };
    const ask = (c: string) =>
      `navigator.mediaDevices.getUserMedia(${c}).then(s=>{s.getTracks().forEach(t=>t.stop());return'allowed'},e=>e.name)`;
    const live = `qaTracks.filter(t=>t.readyState==='live').length`,
      on = `!!document.querySelector('${REC}.rec-on')`,
      file = `audEd.draft.names?.j?.file||''`;
    try {
      await wait(800);
      win.setContentSize(1280, 1000);
      await run(`state.settings=await api.setSettings({setupGuide:'skipped'});window.qaTracks=[];window.qaFail='';
        const md=navigator.mediaDevices,real=md.getUserMedia.bind(md);
        md.getUserMedia=async c=>{if(qaFail)throw new DOMException('technical text',qaFail);const s=await real(c);qaTracks.push(...s.getTracks());return s};
        window.qaOpen=async()=>{state.tab='custom';state.customSub='audio';audDrivers=[{id:'j',name:'Jo Example'}];audEd={id:null,draft:Sound.defaultSet('Club night'),dirty:true};audioView.tab='names';await render()};await qaOpen()`);
      assert.match(
        await run(`return (await navigator.mediaDevices.enumerateDevices()).map(d=>d.kind).join()`),
        /audioinput/,
        'the made-up microphone is there'
      );

      assert.equal(await run(`return ${ask('{audio:true}')}`), 'NotAllowedError', 'without Record');
      assert.deepEqual(await run(`return api.micOpen()`), { ok: false, why: 'press' }, 'a script cannot press');

      await press(REC);
      await until(on, 'recording');
      assert.equal(await run(`return ${live}`), 1);
      assert.equal(await run(`return ${ask('{audio:true}')}`), 'NotAllowedError', 'a second request during the recording');
      await wait(900);
      await press(REC);
      await until(`${live}===0`, 'the microphone off after Stop', 1000);
      await until(`/^data:audio\\/webm/.test(${file})`, 'the recorded name');
      const secs = await run(
        `const c=new AudioContext(),b=await c.decodeAudioData(await(await fetch(${file})).arrayBuffer());await c.close();let top=0;for(const v of b.getChannelData(0))top=Math.max(top,Math.abs(v));return{secs:b.duration,top}`
      );
      assert(secs.secs > 0.4 && secs.top > 0.01, 'there is sound in it ' + JSON.stringify(secs));
      assert.equal(await run(`return ${ask('{audio:true}')}`), 'NotAllowedError', 'after the recording');

      await run('await qaOpen()');
      await press(REC);
      await until(on, 'recording again');
      const t0 = Date.now();
      await until(`${live}===0`, 'off by itself', 6000);
      assert(Date.now() - t0 < 5500, 'at most 4 seconds');
      await until(`!!(${file})`, 'the name of the full time');

      await run('await qaOpen()');
      await press(REC);
      await until(on, 'recording a third time');
      await run(`audioView.tab='mix';audioSelect(audBooth.box,audEd.draft)`);
      await until(`${live}===0`, 'off when the names are left', 1000);

      // during a turn: no video, and nothing for a live window
      for (const c of ['{video:true}', '{audio:true,video:true}']) {
        const got = await win.webContents.executeJavaScript(
          `(async()=>{const a=await api.micOpen();const r=await ${ask(c)};await api.micClose();return a.ok+' '+r})()`,
          true
        );
        assert.equal(got, 'true NotAllowedError', c);
      }
      await run(
        `await LiveHost.change(s=>s.screens.push(ScreenSet.clean({id:'qa2',no:2,full:false,auto:true,on:true,layout:'rally-standings'})))`
      );
      let second: Electron.BrowserWindow | undefined;
      for (let i = 0; i < 200 && !second; i++, await wait(100))
        second = require('electron')
          .BrowserWindow.getAllWindows()
          .find((w: Electron.BrowserWindow) => /#live=/.test(w.webContents.getURL()) && !w.webContents.isLoading());
      if (!second) throw Error('No live window');
      assert.equal((await win.webContents.executeJavaScript('api.micOpen()', true)).ok, true);
      assert.equal(
        await second.webContents.executeJavaScript(ask('{audio:true}'), true),
        'NotAllowedError',
        'a live window during the turn'
      );
      assert.match(
        await second.webContents.executeJavaScript(`Promise.resolve().then(()=>api.micOpen()).then(()=>'open',e=>e.message)`, true),
        /main app window|not a function/
      );
      await run('await api.micClose()');

      // what the person reads when it does not work
      for (const [fail, text] of [
        ['NotFoundError', /No microphone was found/],
        ['NotAllowedError', /may not use the microphone/],
        ['NotReadableError', /could not be used/]
      ] as const) {
        // prettier-ignore
        await run(`await qaOpen();qaFail='${fail}'`);
        await press(REC);
        await until(`!!document.querySelector('dialog[open]')`, 'the message for ' + fail);
        const said = await run(
          `const d=document.querySelector('dialog[open]'),t=d.innerText;d.close();d.dispatchEvent(new Event('cancel'));return t`
        );
        assert.match(said, text);
        assert.match(said, /sound file/);
        assert.doesNotMatch(said, /technical text|Error/);
      }
      console.log('MICROPHONE PASS ' + JSON.stringify(secs));
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  })
);
require('../../main/main');
