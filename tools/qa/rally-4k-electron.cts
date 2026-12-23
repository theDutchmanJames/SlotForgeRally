'use strict';
// The Hall Overview at 3840 x 2160 with every clock driving, on a temporary profile: how long the app's own work per frame takes, how even the frames come,
// and that a frame of a driving car writes text only (no widget is built or measured again). One picture in ../outputs/rally-qa/WP5b.
// Run with: node tools/node-ts.cts --electron tools/qa/rally-4k-electron.cts   (npm run build first)
const { app, BrowserWindow } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  renderer = path.join(repo, 'app', 'renderer'),
  out = path.resolve(repo, '../outputs/rally-qa/WP5b');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'rally-4k-'));
app.setPath('appData', data);
app.setPath('userData', path.join(data, 'profile'));
app.commandLine.appendSwitch('force-device-scale-factor', '1');
const index = fs.readFileSync(path.join(renderer, 'index.html'), 'utf8'),
  scripts = [...index.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]),
  css = [...index.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(m => m[1]);
// (all of the app's scripts in their own order, without those that start it and the pages of the Database, the setup and Practice, which need its window: a list of names here goes out of date)
const need = scripts.filter(s => !/^(app\.js|hall\/hallcontrol\.js|(database|setup|practice)\/)/.test(s));
const page = path.join(data, 'page.html');
fs.writeFileSync(
  page,
  `<!DOCTYPE html><html data-theme="dark"><head><meta charset="utf-8"><base href="file:///${renderer.replace(/\\/g, '/')}/">${css.map(c => `<link rel="stylesheet" href="${c}">`).join('')}</head><body style="margin:0;overflow:hidden;background:var(--bg)"><div id="c" class="canvas live"></div>${[...new Set(need)].map(s => `<script src="${s}"></script>`).join('')}</body></html>`
);
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    show: false,
    width: 3840,
    height: 2160,
    webPreferences: { offscreen: true, backgroundThrottling: false }
  });
  win.webContents.setFrameRate(60);
  win.setContentSize(3840, 2160);
  const errors: string[] = [];
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(String(e.message));
  });
  await win.loadFile(page);
  await new Promise(r => setTimeout(r, 1500));
  try {
    const r = await win.webContents.executeJavaScript(`(async()=>{
      const l=RallyLayouts.get('rally-hall-overview'),f=RallySample.frame('now'),c=document.getElementById('c'),nodes=LiveCanvas.build(c,l,8,{maxH:-4000});c.style.width='3840px';
      const S={eng:{},rally:f.frame,nowUs:f.nowUs,rallyScreen:{...StageBinding.screen(null),classId:null},layout:l};nodes.update(S);await document.fonts.ready;await new Promise(r=>setTimeout(r,600));nodes.update(S);
      let built=0;const which=[];const seen=new MutationObserver(list=>{for(const m of list)for(const n of m.addedNodes)if(n.nodeType===1){built++;which.push(n.outerHTML.slice(0,160)+' in '+m.target.className)}});seen.observe(c,{childList:true,subtree:true});
      const t0=performance.now(),js=[],gap=[];let last=t0;
      await new Promise(done=>{const step=t=>{const a=performance.now();S.nowUs=f.nowUs+(a-t0)*1000;nodes.update(S);js.push(performance.now()-a);gap.push(t-last);last=t;if(a-t0<6000)requestAnimationFrame(step);else done()};requestAnimationFrame(step)});
      const q=(xs,p)=>[...xs].sort((x,y)=>x-y)[Math.floor(xs.length*p)];
      return {size:[innerWidth,innerHeight],frames:js.length,perSecond:Math.round(js.length/6),jsMedian:q(js,.5),js99:q(js,.99),gap95:q(gap.slice(5),.95),built,which,clock:c.innerText.match(/\\d\\d\\.\\d\\d/)[0]};
    })()`);
    console.log(JSON.stringify(r));
    fs.writeFileSync(path.join(out, '11-hall-overview-3840.png'), (await win.webContents.capturePage()).toPNG());
    assert.deepEqual(errors, []);
    assert.deepEqual(r.size, [3840, 2160]);
    assert.ok(r.js99 < 8, 'the work of a frame stays under half of a 60 Hz frame');
    // The standings may turn to their next page meanwhile: one new widget. Nothing else may be built.
    assert.ok(
      r.built <= 1 && r.which.every((w: string) => w.includes('rwk-rastandings')),
      `a driving clock builds nothing: ${r.which.join(' | ')}`
    );
    console.log('Hall Overview at 3840 x 2160: PASS');
    require('./qa-completion.cts').complete();
    app.exit(0);
  } catch (e) {
    console.error(e, errors.slice(0, 5));
    app.exit(1);
  }
});
