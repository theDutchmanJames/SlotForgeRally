'use strict';
// Are the pages of a rally the same as before? Used while the lap race is taken out (docs/WP10-REMOVAL.md): every main page of the sample night is opened
// with a clock that stands still, and its picture and its elements are kept in a folder; a second folder is compared with the first one, page by page.
//   npm run test:same-pictures:electron -- save <folder>             make the pictures
//   npm run test:same-pictures:electron -- compare <before> <after>  say which pages differ (exit 1 when one does)
// Two runs of the same code are equal, so every difference comes from the change.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');
type Any = any; // what the page answers

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'),
    [word, first, second] = process.argv.slice(2),
    node = path.join(repo, 'tools', 'node-ts.cts');
  if (!['save', 'compare'].includes(word) || !first || (word === 'compare' && !second))
    throw Error('save <folder>, or compare <before> <after>');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'same-'));
  if (word === 'save') {
    fs.mkdirSync(path.resolve(first), { recursive: true });
    const made = spawnSync(process.execPath, [node, path.join(__dirname, 'fixtures', 'load-rally.cts'), path.join(data, 'slotforge-rally'), 'now'], { cwd: repo, encoding: 'utf8' }); // prettier-ignore
    assert.equal(made.status, 0, 'the sample night is loaded: ' + made.stderr);
  }
  const r = spawnSync(process.execPath, [node, '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 900000, env: { ...process.env, SF_SAME: word, SF_SAME_A: path.resolve(first), SF_SAME_B: path.resolve(second || first), SF_SAME_DATA: data } }); // prettier-ignore
  process.exit(r.status ?? 1);
}
const { app, BrowserWindow, nativeImage } = require('electron');
const A = process.env.SF_SAME_A!,
  B = process.env.SF_SAME_B!,
  data = process.env.SF_SAME_DATA!,
  PORT = Number(process.env.QA_PORT) || 18951;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
app.disableHardwareAcceleration();

// what differs between two runs of the same code: made-up ids, the time the main process wrote, and temporary folders
const same = (html: string) =>
  html
    .replace(/<script[^>]*>\s*<\/script>\s*/g, '') // (the list of scripts is not what the page shows)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, 'ID')
    .replace(/sf-qa-documents-\w+/g, 'DOCS')
    .replace(/same-\w{6}\b/g, 'DATA')
    .replace(/\d+(\.\d+)? GiB/g, 'GiB')
    .replace(/ data-hlp-topic="[^"]*"/g, '') // (written a moment after the page)
    .replace(/(app stopped<\/b>\s*\(|updated )\d\d:\d\d/g, '$1TIME');
function compare() {
  const names = (dir: string) => fs.readdirSync(dir).filter((f: string) => f.endsWith('.png') && !/performance/.test(f)).sort() as string[]; // prettier-ignore
  const before = names(A),
    after = names(B);
  let bad = 0;
  for (const f of new Set([...before, ...after])) {
    if (!before.includes(f) || !after.includes(f)) {
      bad++;
      console.log(`${f}: only in the ${before.includes(f) ? 'first' : 'second'} folder`);
      continue;
    }
    const [x, y] = [A, B].map(d => nativeImage.createFromPath(path.join(d, f))),
      [p, q] = [x, y].map(i => i.toBitmap()),
      size = JSON.stringify(x.getSize()) === JSON.stringify(y.getSize());
    let n = 0;
    if (size)
      for (let i = 0; i < p.length; i += 4)
        if (Math.max(Math.abs(p[i] - q[i]), Math.abs(p[i + 1] - q[i + 1]), Math.abs(p[i + 2] - q[i + 2])) > 40) n++;
    const [h, k] = [A, B].map(d => fs.readFileSync(path.join(d, f.replace('.png', '.html')), 'utf8') as string).map(same);
    if (size && n < (/backups/.test(f) ? 1000 : f === 'home.png' ? 150 : 60) && h === k) continue; // (a letter drawn half a pixel further, a clock time and the name of a folder are not a change)
    bad++;
    let at = 0;
    while (at < h.length && h[at] === k[at]) at++;
    console.log(`${f}: ${size ? n + ' pixels' : 'another size'}${h === k ? '' : `, elements differ: "${h.slice(Math.max(0, at - 60), at + 60)}" / "${k.slice(Math.max(0, at - 60), at + 60)}"`}`.replace(/\n/g, ' ')); // prettier-ignore
  }
  console.log(`${before.length} pages, ${bad} differ`);
  app.exit(bad ? 1 : 0);
}

if (process.env.SF_SAME === 'compare') {
  app.setPath('userData', path.join(data, 'compare'));
  void app.whenReady().then(compare);
} else {
  const Scene = require('./fixtures/hall-scene.cts'),
    scene = Scene.at2043();
  app.setPath('appData', data);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  require('node:os').networkInterfaces = () => ({ wifi: [{ family: 'IPv4', internal: false, address: '192.168.1.20' }] });
  // (the server of the phones only listens on this computer)
  const net = require('../../main/server'),
    create = net.createServer;
  net.createServer = (o: object) => {
    const s = create(o),
      listen = s.listen;
    s.listen = (port: number) => listen(port, '127.0.0.1');
    return s;
  };
  setTimeout(() => (console.error('Same pictures: too slow'), app.exit(2)), 860000);
  // the clock of a page stands still, nothing moves, and chance is not chance
  const STILL = `(()=>{const D=Date,at=${scene.wall};class S extends D{constructor(...a){a.length?super(...a):super(at)}static now(){return at}};globalThis.Date=S;let n=7;Math.random=()=>(n=(n*16807)%2147483647)/2147483647;
    const css=()=>{const s=document.createElement('style');s.textContent='*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;scroll-behavior:auto!important}';document.head.append(s)};
    document.readyState==='loading'?addEventListener('DOMContentLoaded',css):css();})()`; // prettier-ignore
  const still = async (win: Electron.BrowserWindow) => {
    win.webContents.debugger.attach('1.3');
    await win.webContents.debugger.sendCommand('Page.enable');
    await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
    await win.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: STILL });
  };
  const js = (win: Electron.BrowserWindow, code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  let made = 0;
  // until the page has not changed for half a second
  async function shot(win: Electron.BrowserWindow, name: string) {
    const html = () => js(win, `return document.body.outerHTML;`);
    let last = '',
      same = 0;
    for (let i = 0; i < 40 && same < 3; i++) {
      await wait(180);
      const now = await html();
      same = now === last ? same + 1 : 0;
      last = now;
    }
    await js(win, `await Promise.all([...document.fonts].map(f=>f.load().catch(()=>0)));return document.fonts.status;`);
    await wait(120);
    const file = path.join(A, name.replace(/[^\w-]+/g, '-').toLowerCase());
    fs.writeFileSync(file + '.html', last.replace(/></g, '>\n<'));
    fs.writeFileSync(file + '.png', (await win.webContents.capturePage()).toPNG());
    made++;
  }
  let phase = 0;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    win.webContents.on('did-finish-load', async () => {
      if (!win.webContents.getURL().endsWith('index.html') || phase > 1) return;
      phase++;
      if (phase === 1) {
        await still(win);
        await wait(1500);
        await js(win, `await api.setSettings({setupGuide:'skipped',netPassword:'2580',netPort:${PORT},netOn:false});`);
        return win.webContents.reload(); // (from here with the clock that stands still)
      }
      const run = (code: string) => js(win, code);
      try {
        await wait(1500);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 2400);
        await run(`await HallControl.boot();await render();`);
        for (const tab of ['home', 'results', 'database', 'setup', 'custom', 'settings', 'rules']) {
          const RAIL = `[...document.querySelectorAll('${tab === 'settings' ? '#settingstabs button' : '#view nav button'}')].filter(b=>b.offsetParent)`;
          await run(`state.tab='${tab}';await render();`);
          await shot(win, tab);
          if (tab === 'results') {
            await run(`[...document.querySelectorAll('#view button')].find(b=>b.textContent.trim()==='Open the results').click();`);
            await shot(win, 'results-open');
          }
          const names: string[] = tab === 'home' ? [] : await run(`return ${RAIL}.map(b=>b.textContent.trim());`);
          for (let i = 0; i < names.length; i++) {
            await run(`state.tab='${tab}';await render();`);
            let there = false;
            for (let n = 0; n < 30 && !there; n++) {
              await wait(100);
              there = await run(`const b=${RAIL}.find(b=>b.textContent.trim()===${JSON.stringify(names[i])});b?.click();return !!b;`);
            }
            assert.ok(there, `${tab}: "${names[i]}" is in the list`);
            if (/^(plugin pages|final check)/i.test(names[i])) continue;
            await shot(win, `${tab}-${i}-${names[i]}`);
          }
        }
        for (const hw of ['desk', 'devices', 'test', 'virtual', 'keys', 'diag', 'trackmate', 'ds']) {
          await run(`state.tab='settings';state.settingsSub='hardware';state.hwSub='${hw}';await render();`);
          await shot(win, 'hardware-' + hw);
        }
        // the forms of the database, of the first record of each kind
        await run(`state.tab='database';state.sub='drivers';await render();`);
        for (const e of ['tracks', 'drivers', 'slotcars', 'teams', 'raceclasses', 'championships']) {
          await run(`openForm('${e}',(await api.list('${e}')).sort((a,b)=>a.id<b.id?-1:1)[0]||null);`);
          await wait(300);
          await shot(win, 'form-' + e);
          await run(`document.getElementById('dlg').open&&document.getElementById('dlg').close();`);
        }
        // the widget editor on every ready-made layout, with the first widget chosen
        await run(`state.tab='custom';state.customSub='layouts';await render();`);
        await wait(600);
        const CARDS = `[...document.querySelectorAll('#setupbox .lcard')].filter(c=>c.querySelector('[data-edit]'))`,
          layouts: string[] = await run(`return ${CARDS}.map(c=>c.querySelector('h3').textContent.trim());`);
        assert.ok(layouts.length > 5, 'the ready-made layouts are in the list');
        for (const [i, name] of layouts.entries()) {
          await run(`editorLeave();state.editing=null;state.tab='custom';state.customSub='layouts';await render();`);
          await wait(300);
          await run(`${CARDS}[${i}].querySelector('[data-edit]').click();`);
          for (let i = 0; i < 100 && !(await run(`return !!document.getElementById('e-msg');`)); i++) await wait(50);
          await run(
            `document.getElementById('canvas')?.querySelector('[data-id]')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));`
          );
          await shot(win, `editor-${i}-${name}`);
        }
        await run(`editorLeave();state.editing=null;state.tab='home';await render();`);
        // Hall Control at 20:43, and the phones with it
        await run(`state.settings=await api.setSettings({netOn:true});`);
        await run(Scene.openScene(scene));
        await run(`await LiveHost.readNetwork?.();`);
        await shot(win, 'hall');
        await run(`HallControl.setZoom(4);`);
        await shot(win, 'hall-big-desk');
        await run(`HallControl.setZoom(null);RunReview.open(HallControl.session(),'e14@2');`);
        await shot(win, 'hall-run-review');
        await run(`document.querySelector('dialog[open]').close();`);
        const phone = new BrowserWindow({ show: false, width: 375, height: 812, useContentSize: true, webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, partition: 'phone', backgroundThrottling: false } }); // prettier-ignore
        await phone.loadURL('about:blank');
        await still(phone);
        await phone.loadURL(`http://127.0.0.1:${PORT}/`);
        for (let i = 0; i < 100 && !(await js(phone, `return !!document.querySelector('.lp-air');`)); i++) await wait(100);
        await js(phone, `localStorage.setItem('sf-rally-car','7');location.reload();`);
        await wait(2500);
        for (let i = 0; i < 100 && !(await js(phone, `return !!document.querySelector('#view .hlp-q');`)); i++) await wait(100); // (the Help button comes after the page)
        for (const page of ['desk', 'mycar', 'standings', 'matrix', 'next', 'stage', 'hall', 'results', 'director']) {
          await js(
            phone,
            `document.querySelector('.lp-bar [data-go]')?.click();document.querySelector('.lp-tile[data-go="${page}"]')?.click();`
          );
          await shot(phone, 'phone-' + page);
        }
        console.log(`${made} pages in ${A}`);
        app.exit(0);
      } catch (error) {
        console.error(String((error as Error).stack || error));
        app.exit(1);
      }
    });
  });
  require('../../main/main');
}
export type {};
