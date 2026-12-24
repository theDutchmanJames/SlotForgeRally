'use strict';
// A complete rally night in the real app, on temporary profiles, through the pages, the way a club uses it. In seven parts, each about a minute or two:
//   guide    first start and setup guide: 5 stages, 16 drivers, 21 cars (one is shared), a test run; Timing Hardware: what times each stage
//   rally    a championship; the wizard with 22 entries and 4 groups; check-in with a no-show; scrutineering with a failed car
//   evening  slots 1 to 3 with a jump start, a max time, a typed time, a re-run, a penalty, a withdrawal, a device that is lost and comes back, a hall
//            screen and a phone that follow; the app is killed while cars are running
//   resume   Resume on Home, and the rest of the night
//   results  the final check with a tie, publish, PDF, CSV, share picture; the rally counts for no championship, record or personal best, because
//            imaginary cars drove in it. Everything is worked out again from the raw crossings by fixtures/night-sums.cts, which knows nothing of the app
//   counts   a short rally of one stage, timed with its key: this one counts; the championship, the record, personal bests, and a backup
//   restore  the backup on a second, empty profile: the same results
// The hall: the virtual hall on stages 2 to 4, a virtual Rally board on stage 1 (that is the device that is lost), the backup key on stage 5 (pressed by
// this check). The clock of Hall Control runs a minute in a second; that is the one thing that
// has no button. Every part starts from a copy of the profile that the part before left, so it can run by itself.
// Everything is kept in .tmp-test/rally-night: pictures, files, the profile after each part, numbers.json.
// The times of the imaginary cars come from a seed, that is printed: --seed=123 gives the same cars again (from the part rally on). When a part fails, its
// profile with the database, its numbers and its last picture are kept in .tmp-test/rally-night-failed, where no other night comes.
// Run with: npm run test:rally-night:electron [-- guide | rally | evening | resume | results | counts | restore] [--seed=123]
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
type Any = any; // any: what the page gives back, looked at by hand here
const repo = path.resolve(__dirname, '../..'),
  home = path.join(repo, '.tmp-test', 'rally-night'),
  PARTS = ['guide', 'rally', 'evening', 'resume', 'results', 'counts', 'restore'],
  after = (part: string) => path.join(home, 'after-' + part),
  numbersFile = path.join(home, 'numbers.json'),
  readJson = (file: string): Any => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {});

if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process'),
    only = process.argv.slice(2).find(a => !a.startsWith('--')),
    given = process.argv.find(a => a.startsWith('--seed='))?.slice(7),
    seed = given === undefined ? 1 + Math.floor(Math.random() * 999983) : Number(given);
  if (!Number.isInteger(seed) || seed < 1) throw Error('A seed is a whole number from 1');
  if (only && !PARTS.includes(only)) throw Error('There is no part ' + only + ': ' + PARTS.join(', '));
  fs.mkdirSync(home, { recursive: true });
  if (!only) fs.rmSync(numbersFile, { force: true });
  // (the seed goes into the rally in the part rally; a part after it drives by the seed of the night it goes on with)
  if (!only || only === 'rally') fs.writeFileSync(numbersFile, JSON.stringify({ ...readJson(numbersFile), seed }, null, 2));
  else if (given !== undefined) throw Error('The seed is given to the whole night, or to the part rally');
  console.log(`The seed of the imaginary cars: ${readJson(numbersFile).seed ?? 'not known'}`);
  for (const part of only ? [only] : PARTS) {
    const data = after(part),
      from = PARTS[PARTS.indexOf(part) - 1];
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    fs.mkdirSync(data, { recursive: true });
    // (the last part has a profile of its own, that is empty)
    if (from && part !== 'restore') {
      if (!fs.existsSync(path.join(after(from), 'night.json'))) throw Error(`Part ${part} goes on after part ${from}: run that first.`);
      fs.cpSync(after(from), data, { recursive: true });
    }
    const t0 = Date.now(),
      go = (step: string) =>
        spawnSync(process.execPath, [path.join(repo, 'tools', 'node-ts.cts'), '--electron', __filename], {
          cwd: repo,
          stdio: 'inherit',
          timeout: 600000,
          env: { ...process.env, SF_NIGHT: part, SF_NIGHT_STEP: step, SF_NIGHT_DATA: data, SF_NIGHT_SEED: String(seed) }
        });
    let r = go('1');
    const killed = path.join(data, 'killed');
    // (the evening ends by being killed; a restore needs the app to start again)
    const ok = part === 'evening' ? fs.existsSync(killed) : r.status === 0;
    fs.rmSync(killed, { force: true });
    if (ok && fs.existsSync(path.join(data, 'again'))) {
      fs.rmSync(path.join(data, 'again'));
      r = go('2');
    }
    if (!ok || (part !== 'evening' && r.status !== 0)) {
      console.error(`Part ${part} failed (${r.status ?? 'too slow'}). Its last picture: ${path.join(home, part + '-failure.png')}`);
      const kept = path.join(repo, '.tmp-test', 'rally-night-failed', `${new Date().toISOString().replace(/[:.]/g, '-')}-${part}`);
      fs.cpSync(data, path.join(kept, 'after-' + part), { recursive: true });
      for (const file of [numbersFile, path.join(home, part + '-failure.png')])
        if (fs.existsSync(file)) fs.copyFileSync(file, path.join(kept, path.basename(file)));
      console.error(`Seed ${readJson(numbersFile).seed}. Its database and numbers are kept in ${kept}`);
      process.exit(1);
    }
    const n = readJson(numbersFile);
    n.seconds = { ...n.seconds, [part]: Math.round((Date.now() - t0) / 1000) };
    fs.writeFileSync(numbersFile, JSON.stringify(n, null, 2));
    console.log(`PART ${part} PASS in ${n.seconds[part]} s`);
  }
  console.log('RALLY NIGHT PASS\n' + fs.readFileSync(numbersFile, 'utf8'));
  require('./qa-completion.cts').complete();
} else {
  const { app, dialog } = require('electron');
  const part = process.env.SF_NIGHT!,
    step = process.env.SF_NIGHT_STEP!,
    data = process.env.SF_NIGHT_DATA!,
    files = path.join(home, 'files'),
    note = path.join(data, 'night.json');
  fs.mkdirSync(files, { recursive: true });
  app.setPath('appData', data);
  // (never the real Documents folder: the automatic backups are written there, and old ones are removed)
  process.env.SF_QA_DOCUMENTS = path.join(data, 'documents');
  fs.mkdirSync(process.env.SF_QA_DOCUMENTS, { recursive: true });
  app.setPath('documents', process.env.SF_QA_DOCUMENTS);
  process.env.LOCALAPPDATA = path.join(data, 'local');
  app.disableHardwareAcceleration();
  // (every save dialog answers with a file in the output folder)
  dialog.showSaveDialog = (async (...a: Any[]) => ({ canceled: false, filePath: path.join(files, path.basename(a[a.length - 1].defaultPath)) })) as Any; // prettier-ignore
  // A TV beside the laptop (made up: full screen is only noted, and every window stays off the desktop), and a server that only this computer reaches
  const PORT = Number(process.env.QA_PORT) || 18791,
    display = (id: number, label: string, x: number, w: number, h: number, internal = false) => ({ id, label, internal, scaleFactor: 1, bounds: { x, y: 0, width: w, height: h }, workArea: { x, y: 0, width: w, height: h - 40 }, size: { width: w, height: h }, workAreaSize: { width: w, height: h - 40 }, rotation: 0 }), // prettier-ignore
    monitors = [display(1, 'Laptop', 0, 1920, 1080, true), display(2, 'TV in the hall', 1920, 1920, 1080)];
  require('node:os').networkInterfaces = () => ({ wifi: [{ family: 'IPv4', internal: false, address: '192.168.1.20' }] });
  const net = require(path.join(repo, 'app', 'main/server.js')),
    create = net.createServer;
  net.createServer = (o: object) => {
    const s = create(o),
      listen = s.listen;
    s.listen = (port: number) => listen(port, '127.0.0.1');
    return s;
  };
  app.whenReady().then(() => {
    const { screen } = require('electron');
    screen.getAllDisplays = () => monitors as Any;
    screen.getPrimaryDisplay = () => monitors[0] as Any;
    screen.getDisplayMatching = () => monitors[0] as Any;
  });
  const live: Electron.BrowserWindow[] = []; // (the live windows)
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const timer = setTimeout(() => (console.error('Rally night: too slow'), app.exit(2)), 560000);
  // the memory of the app: all its processes together, looked at twice a second
  let most = 0,
    mostAt = '',
    doing = '';
  const memory = () => {
    const mb = Math.round(app.getAppMetrics().reduce((s: number, p: Any) => s + p.memory.workingSetSize, 0) / 1024);
    if (mb > most) [most, mostAt] = [mb, doing];
  };
  const numbers = (more: Any) => fs.writeFileSync(numbersFile, JSON.stringify({ ...readJson(numbersFile), ...more }, null, 2));
  const keepMemory = () => numbers({ memoryMB: { ...readJson(numbersFile).memoryMB, [part]: { most, at: mostAt } } });
  let done = false;
  app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
    const errors: string[] = [];
    win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
      if (e.level === 'error' && !/Electron Security Warning/.test(String(e.message))) errors.push(String(e.message));
    });
    let full = false;
    win.setFullScreen = (on: boolean) => void (full = on);
    win.isFullScreen = () => full;
    win.webContents.on('did-finish-load', async () => {
      if (/index\.html#live=\w+$/.test(win.webContents.getURL())) live.push(win);
      if (done || !win.webContents.getURL().endsWith('index.html')) return;
      done = true;
      setInterval(memory, 500);
      const night = readJson(note);
      const kit = require('./fixtures/night-kit.cts').make({
        win,
        app,
        wait,
        home,
        files,
        part,
        live,
        port: PORT,
        seed: Number(process.env.SF_NIGHT_SEED),
        say: (t: string) => ((doing = t), console.log(`  ${part}: ${t}`))
      });
      const { run, shot } = kit;
      try {
        win.webContents.debugger.attach('1.3');
        await win.webContents.debugger.sendCommand('Emulation.setTimezoneOverride', { timezoneId: 'UTC' });
        await kit.until(`typeof state!=='undefined'&&!!state.schema&&typeof HallDevices!=='undefined'`, 'the app');
        await wait(1000);
        win.setMinimumSize(0, 0);
        win.setContentSize(1600, 1000);
        await run(`localStorage.setItem('sf-hall-voice','off');`); // (no voice in the room of whoever runs this)
        await require(`./fixtures/night-${part}.cts`).play({ ...kit, night, step, data, numbers, errors });
        assert.deepEqual(errors, [], 'no errors on the console');
        fs.writeFileSync(note, JSON.stringify(night, null, 1));
        keepMemory();
        if (night.kill) {
          delete night.kill;
          fs.writeFileSync(note, JSON.stringify(night, null, 1));
          fs.writeFileSync(path.join(data, 'killed'), '');
          require('./qa-completion.cts').complete(); // (being killed is what this start is for)
          process.kill(process.pid, 'SIGKILL');
        }
        clearTimeout(timer);
        require('./qa-completion.cts').complete();
        app.quit(); // (as a person closes it, so that everything is written)
      } catch (e) {
        console.error(e, errors);
        await shot('failure').catch(() => {});
        app.exit(1);
      }
    });
  });
  require(path.join(repo, 'main/main'));
}
