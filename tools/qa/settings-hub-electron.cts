'use strict';
// App Settings in the real app, on a temporary profile (UI-SPEC WP7f): every page opens without an error and is not wider than the window, the search finds and
// marks each setting of the index, Simple and Advanced, the Overview with the hall of DATA.md §9, Scoring explained worked by the engine, Times and units,
// the penalty steps in Run review. Screenshots at 1600 and 900 px, dark and light. No real port is opened. Run with: npm run test:settings-hub:electron
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const Scene = require('./fixtures/hall-scene.cts');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('settings-hub');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'hub-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 280000);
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
    const text = (sel = '#settingsbox') => run(`return document.querySelector(${JSON.stringify(sel)})?.innerText || ''`);
    const click = async (sel: string, ms = 250) => {
      assert.ok(await run(`const b=document.querySelector(${JSON.stringify(sel)}); b?.click(); return !!b;`), 'no button ' + sel);
      await wait(ms);
    };
    const type = async (sel: string, value: string, ms = 250) => {
      assert.ok(await run(`const i=document.querySelector(${JSON.stringify(sel)}); if (!i) return false; i.value=${JSON.stringify(value)}; for (const t of ['input','change']) i.dispatchEvent(new Event(t,{bubbles:true})); return true;`), 'no field ' + sel); // prettier-ignore
      await wait(ms);
    };
    const page = async (id: string) => {
      await run(`document.querySelectorAll('dialog[open]').forEach(d=>d.close()); state.tab='settings'; state.settingsSub='${id}'; await render();`);
      await wait(400);
    };
    const shot = async (name: string) => {
      for (const width of [1600, 900])
        for (const theme of ['dark', 'light']) {
          win.setContentSize(width, 1000);
          await run(`state.settings.theme='${theme}';applyTheme();scrollTo(0,0);`);
          await wait(200);
          const tall = await run('return Math.min(2600,Math.max(1000,document.documentElement.scrollHeight));');
          win.setContentSize(width, tall);
          await wait(250);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${name} is wider than ${width} px`);
          fs.writeFileSync(path.join(out, `${name}-${width}-${theme}.png`), (await win.webContents.capturePage()).toPNG());
        }
      await run(`state.settings.theme='dark';applyTheme();`);
      win.setContentSize(1600, 1000);
      await wait(150);
    };
    try {
      for (let i = 0; i < 100 && !(await run("return typeof state!=='undefined'&&!!state.schema&&typeof ScoringPage!=='undefined'")); i++) await wait(100);
      await wait(1200);
      win.setMinimumSize(0, 0);
      win.setContentSize(1600, 1000);
      // ---- no stages yet ----
      await run('StageSources.setProvider({list:()=>[]});');
      await page('overview');
      assert.match(await text('.so-band'), /Not ready for the rally night/i);
      await shot('hub-empty');
      // ---- the hall of DATA.md, open in Hall Control ----
      await run(Scene.openScene(Scene.at2043()));
      await wait(600);
      await page('overview');
      assert.match(await text('.so-band'), /5 of 5 stages timed/);
      assert.equal(await run(`return document.querySelectorAll('.so-ready>button').length`), 5);
      await shot('hub');
      await click('.so-ready>button', 400);
      assert.deepEqual(await run('return [state.settingsSub,state.hwSub]'), ['hardware', 'desk']);

      // ---- every page opens, Simple and Advanced, at both widths ----
      const pages: string[] = await run('return SETTINGS_TABS.map(t=>t[0])');
      assert.ok(pages.includes('scoring') && !pages.includes('calculations'));
      for (const id of pages)
        for (const width of [1600, 900]) {
          win.setContentSize(width, 1000);
          await page(id);
          assert.ok((await text()).trim().length > 40, id + ' has nothing on it');
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${id} is wider than ${width} px`);
          const adv = await run(`const b=[...document.querySelectorAll('#settingsbox button')].find(x=>x.offsetParent&&x.textContent.trim()==='Advanced'); b?.click(); return !!b;`);
          if (adv) {
            await wait(200);
            assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1;'), `${id}, Advanced, is wider than ${width} px`);
            await run(`[...document.querySelectorAll('#settingsbox button')].find(x=>x.offsetParent&&x.textContent.trim()==='Simple')?.click();`);
          }
          assert.deepEqual(errors, [], id);
        }
      win.setContentSize(1600, 1000);

      // ---- the search finds each setting and marks it on its page ----
      const lost: string[] = [];
      const n = await run('return SettingsIndex.ENTRIES.length');
      for (let i = 0; i < n; i++) {
        const e = await run(`const e=SettingsIndex.ENTRIES[${i}]; if (e.k==='page'||e.s==='hardware') return null;
          const found=SettingsIndex.search(e.t,400).some(x=>x.t===e.t&&x.s===e.s);
          document.querySelectorAll('.search-hit').forEach(x=>x.classList.remove('search-hit'));
          await settingsGo(e); return {t:e.s+' › '+e.t, found, hit:!!document.querySelector('#settingsbox .search-hit')};`);
        if (e && !(e.found && e.hit)) lost.push(e.t);
      }
      console.log(`${n} entries, not marked: ${lost.join(' | ') || 'none'}`);
      // (a QR code is there while sharing is on, a colour with your own colours, the updates once the app has looked for one)
      assert.deepEqual(lost.filter(t => !/Save QR code|^theme › |^updates › /.test(t)), [], 'settings the search does not find');

      // ---- times and units ----
      await page('display');
      await run(`GeneralPage.show('units');`);
      await wait(300);
      assert.match(await text(), /Decimals/);
      await shot('units');
      await run(`await (document.getElementById('speedkind').value='model', document.getElementById('speedkind').onchange({target:document.getElementById('speedkind')}));`);
      await wait(200);
      assert.equal(await run('return state.settings.speedKind'), 'model');
      await run(`state.settings=await api.setSettings({speedKind:'scale'});`);

      // ---- scoring explained: the rules of the open rally, worked by the engine ----
      await page('scoring');
      assert.match(await text('.sx-rules'), /Winter/);
      const cell = (row: number, col: number) => run(`return document.querySelector('.sx-tw tbody').rows[${row}].cells[${col}].innerText`);
      assert.equal(await cell(0, 1), '#3');
      const before = await cell(0, 5);
      await type('.sx-try input[type=text]', '30.00');
      assert.notEqual(await run(`return document.querySelector('.sx-tw').innerText.includes('30.00')`), false);
      await shot('scoring');
      await click('[data-sx-reset]');
      assert.equal(await cell(0, 5), before, 'Reset gives the example back');
      const topics = await run(`return Scoring.TOPICS.map(t=>t.title)`);
      for (const t of topics) {
        assert.ok(await run(`const b=[...document.querySelectorAll('#settingsbox button')].find(x=>x.offsetParent&&x.innerText.includes(${JSON.stringify(t)})); b?.click(); return !!b;`), 'no question ' + t); // prettier-ignore
        await wait(250);
        assert.ok(await run(`return document.querySelector('.sx-tw tbody').rows.length>0`), t);
        if (/season|tie/i.test(t)) await shot('scoring-' + t.toLowerCase().replace(/[^a-z]+/g, '-'));
      }

      // ---- the penalty steps, in Run review ----
      await page('director');
      await run(`[...document.querySelectorAll('[data-sr-sec]')].find(b=>/Penalty steps/.test(b.textContent)).click();`);
      await wait(300);
      assert.ok(await run(`return !!document.getElementById('pad-time').offsetParent`), 'Penalty steps opens');
      await shot('director');
      await type('#pad-time', '3, 7, 15', 400);
      assert.deepEqual(await run('return state.settings.padSeconds'), [3, 7, 15]);
      await run(`state.tab='hall'; await render(); RunReview.open(HallControl.session(),'e14@2');`);
      await wait(400);
      await click('dialog.rh-dlg [data-mode="penalty"]');
      assert.deepEqual(await run(`return [...document.querySelectorAll('dialog.rh-dlg [data-pen]')].map(b=>b.textContent.trim())`), ['+3 s', '+7 s', '+15 s']);
      await click('dialog.rh-dlg [data-pen="7"]');
      assert.equal(await run(`return document.querySelector('dialog.rh-dlg [data-pen="7"]').getAttribute('aria-pressed')`), 'true');
      await shot('penalty-steps');
      await page('sharing');
      await shot('sharing');
      assert.deepEqual(errors, [], 'no errors on the console');
      console.log('SETTINGS HUB PASS: ' + out);
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (error) {
      console.error(error, errors);
      fs.writeFileSync(path.join(out, 'failure.png'), (await win.webContents.capturePage()).toPNG());
      app.exit(1);
    }
  });
});
require(path.join(repo, 'main/main'));
