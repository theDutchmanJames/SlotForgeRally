'use strict';
// Makes the list of renderer/settingsindex.js (the settings search of App Settings, also used by Find) from the App Settings pages themselves: the app is
// opened on a temporary profile, harvest.js opens every page and collects its section titles, settings and buttons, and they are written with the page
// they are on. Run it after settings were added, renamed or moved: npm run settings:index
const fs = require('node:fs'),
  path = require('node:path');
const repo = path.resolve(__dirname, '../..'),
  file = path.join(repo, 'renderer', 'settingsindex.js');
// the pages of Timing Hardware that Find opens, by their name (the page of a board opens under Devices)
const SUBS = {
  desk: 'Timing Desk',
  devices: 'Devices',
  test: 'Sensor test',
  virtual: 'Virtual hall',
  keys: 'Keyboard backup',
  overview: 'Lap timing',
  forgotten: 'Forgotten devices',
  diag: 'Diagnostics',
  trackmate: 'Trackmate Interface',
  ds: 'DS Electronics'
};
const BAD = /\d+ ticked|\.\.\.$|\d{4,} baud|^\d|\d+\.\d+\.\d+|\d:\d\d|[\\/]Users|^(No|Not|Nothing|Every|Only if) | first$| (0|1) /i; // (words made while the page runs: counts, versions, a speed)
type Entry = { t: string; k: string; s: string; hw?: string };

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process');
  fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
  const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'settings-index-')),
    r = spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], { cwd: repo, stdio: 'inherit', timeout: 300000, env: { ...process.env, SF_QA_DATA: data } }); // prettier-ignore
  process.exit(r.status ?? 1);
}
const { app } = require('electron');
app.setPath('appData', process.env.SF_QA_DATA!);
process.env.LOCALAPPDATA = path.join(process.env.SF_QA_DATA!, 'local');
app.disableHardwareAcceleration();
const timer = setTimeout(() => (console.error('Settings index: too slow'), app.exit(2)), 280000);
let done = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    try {
      const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
      await new Promise(r => setTimeout(r, 1500));
      const pages: Record<string, string> = await run(`state.settings=await api.setSettings({setupGuide:'skipped'});return Object.fromEntries(SETTINGS_TABS.filter(t=>t[0]!=='help').map(t=>[t[0],t[1]]));`); // prettier-ignore
      const raw: { text: string; kind: string; sub: string; hwSub?: string }[] = JSON.parse(await run(`const HARDWARE=${JSON.stringify(Object.keys(SUBS))};${fs.readFileSync(path.join(__dirname, 'harvest.js'), 'utf8')}`)); // prettier-ignore
      const seen = new Set<string>(),
        entries: Entry[] = [],
        push = (e: Entry) => {
          const key = e.t.toLowerCase();
          if (!seen.has(key)) entries.push(e);
          seen.add(key);
        };
      for (const [s, t] of Object.entries(pages)) push({ t, k: 'page', s });
      for (const [hw, t] of Object.entries(SUBS)) push({ t, k: 'page', s: 'hardware', hw });
      // (words that are put together while the page runs are left out: tests/interface.test.ts finds every entry in the source)
      const source = ['renderer', 'renderer/database'].flatMap(d => fs.readdirSync(path.join(repo, d)).filter((n: string) => /\.(js|ts|html)$/.test(n) && !n.endsWith('.d.ts') && n !== 'settingsindex.js').map((n: string) => fs.readFileSync(path.join(repo, d, n), 'utf8'))).join('\n'), // prettier-ignore
        inSource = (t: string) => source.includes(t) || source.includes(t.replace(/&/g, '&amp;')) || /^(Edit all|Create) .* system/.test(t);
      for (const x of raw)
        if (!BAD.test(x.text) && inSource(x.text)) push({ t: x.text, k: x.kind[0], s: x.sub, ...(x.hwSub ? { hw: x.hwSub } : {}) });
      const old = fs.readFileSync(file, 'utf8'),
        put = (text: string, from: string, to: string, body: string) => {
          const a = text.indexOf(from) + from.length,
            b = text.indexOf(to, a);
          if (a < from.length || b < 0) throw Error('renderer/settingsindex.js has another form: ' + from);
          return text.slice(0, a) + body + text.slice(b);
        };
      const text = put(put(old, 'const ENTRIES = [', '];', '\n' + entries.map(e => JSON.stringify(e)).join(',\n') + '\n'), 'const PAGE = /** @type {Record<string, string>} */ (', ');', JSON.stringify(pages)); // prettier-ignore
      const pretty = await require('prettier').format(put(text, 'const SUB = /** @type {Record<string, string>} */ (', ');', JSON.stringify(SUBS)), { ...JSON.parse(fs.readFileSync(path.join(repo, '.prettierrc.json'), 'utf8')), parser: 'babel' }); // prettier-ignore
      fs.writeFileSync(file, pretty);
      console.log(entries.length + ' entries');
      clearTimeout(timer);
      app.exit(0);
    } catch (e) {
      console.error(e);
      app.exit(1);
    }
  });
});
require('../../main/main.js');
export type {};
