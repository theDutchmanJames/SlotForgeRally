'use strict';
// Help in the real app, on a fresh temporary profile with the demo rally: every page has its "?" and its Shift+F1 article, the article is the one of the page,
// "Open ..." goes to the page, and the search and the Help home look right in dark and light. No real port is opened. Run with: npm run test:help:electron
const { app, dialog } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..'),
  out = require('./pictures.cjs').folder('help');
fs.mkdirSync(out, { recursive: true });
fs.mkdirSync(path.join(repo, '.tmp-test'), { recursive: true });
const data = fs.mkdtempSync(path.join(repo, '.tmp-test', 'help-'));
app.setPath('appData', data);
process.env.LOCALAPPDATA = path.join(data, 'local');
app.disableHardwareAcceleration();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const timer = setTimeout(() => (console.error('Too slow'), app.exit(2)), 480000);
let started = false;
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  const errors: string[] = [];
  win.webContents.on('console-message', (e: Electron.Event & { level?: string; message?: string }) => {
    if (e.level === 'error') errors.push(String(e.message));
  });
  win.webContents.on('did-finish-load', async () => {
    if (started || !win.webContents.getURL().endsWith('index.html')) return;
    started = true;
    const run = (code: string) => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
    const until = async (code: string, what: string, ms = 15000) => {
      for (const t = Date.now(); Date.now() - t < ms; await wait(80)) if (await run(`return !!(${code})`)) return;
      assert.fail('waited too long for ' + what);
    };
    const shot = async (name: string) => fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    const titleOf = (id: string) => run(`return Help.folders().find(f=>f.id===${JSON.stringify(id)})?.title || ''`);
    const bad: string[] = [];
    // what the "?" and Shift+F1 of the page on screen open
    const check = async (page: string, id: string) => {
      const title = await titleOf(id);
      // (helpdesk.ts puts the "?" of a page beside its title within 600 ms)
      for (
        let n = 0;
        n < 15 && !(await run(`return [...document.querySelectorAll('#view [data-hlp-open]:not(.hlp-more)')].some(b=>b.offsetParent)`));
        n++
      )
        await wait(100);
      assert.ok(title, 'the article ' + id);
      const has = await run(`const b=[...document.querySelectorAll('#view [data-hlp-open]:not(.hlp-more)')].filter(b=>b.offsetParent); if(b[0]) b[0].click(); return b.length;`); // prettier-ignore
      await wait(120);
      const byButton = has ? await run(`return document.querySelector('.hlp-drawer[open] #help-reader h3')?.textContent || ''`) : '';
      if (has !== 1)
        bad.push(
          `${page}: ${has} "?" on the page ${await run(`return [...document.querySelectorAll('#view h1,#view h2,#view h3')].slice(0,4).map(h=>h.outerHTML.slice(0,90)+(h.offsetParent?'':' hidden')).join(' ')`)}`
        );
      else if (byButton !== title) bad.push(`${page}: "?" opens “${byButton}”, not “${title}”`);
      if (has && !(await run(`return !!document.querySelector('.hlp-drawer .help-here')`)))
        bad.push(`${page}: the drawer does not say About this page`);
      await run(`HelpDesk.close();`);
      await run(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'F1',shiftKey:true,bubbles:true,cancelable:true}));`);
      await wait(120);
      const byKey = await run(`return document.querySelector('.hlp-drawer[open] #help-reader h3')?.textContent || ''`);
      if (byKey !== title) bad.push(`${page}: Shift+F1 opens “${byKey}”, not “${title}”`);
      await run(`HelpDesk.close();`);
    };
    const to = async (dest: Record<string, string>) => {
      await run(`Object.assign(state, ${JSON.stringify(dest)}); await render();`);
      await wait(450);
    };
    try {
      await until("typeof state!=='undefined'&&!!state.schema&&!!document.querySelector('.wz-card')", 'the guide on a fresh profile');
      await wait(900);
      win.setMinimumSize(0, 0);
      // (an error in a page names its place, not only its message)
      await run(
        `addEventListener('unhandledrejection',e=>console.error('at: '+String(e.reason&&e.reason.stack).split('\\n').slice(0,4).join(' | ')));`
      );
      win.setContentSize(1500, 1000);
      await run(`document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'F1',shiftKey:true,bubbles:true,cancelable:true}));`);
      await wait(200);
      assert.equal(
        await run(`return document.querySelector('.hlp-drawer[open] #help-reader h3')?.textContent`),
        await titleOf('setupguide'),
        'the setup guide'
      );
      await run(`HelpDesk.close(); state.settings=await api.setSettings({setupGuide:'skipped'}); state.tab='home'; await render();`);
      await wait(600);
      await check('home', 'home');
      await shot('home');
      const pages: [string, string][] = await run(`return HelpView.PAGE_LIST.map(([k,id])=>[k,id])`);
      for (const [key, id] of pages) {
        if (['home', 'hall', 'results', 'custom/results'].includes(key)) continue;
        const [tab, sub] = key.split('/');
        await to({ tab, hwSub: 'desk', ...(sub ? { [({ database: 'sub', setup: 'setupSub', custom: 'customSub', settings: 'settingsSub' } as Record<string, string>)[tab]]: sub } : {}) }); // prettier-ignore
        await check(key, id);
      }
      await run(`await LiveScreens.open('network');`);
      await wait(700);
      await check('live screens, network', 'network');
      // ---- the demo rally: Hall Control, its windows, the event pages, Results ----
      await run(`await SetupWizard.demo();`);
      await until(`state.tab==='hall'&&!!HallControl.session()&&!!document.querySelector('.rh-hb')`, 'Hall Control');
      await wait(900);
      await check('hall', 'hallcontrol');
      await run(`HelpDesk.open('hallkeys');`);
      await wait(250);
      await shot('hall-drawer');
      await run(`HelpDesk.close();`);
      const eventId = await run(`return HallControl.session().hall.event().id`);
      for (const [page, id] of [
        ['dashboard', 'rallies'],
        ['entries', 'entries'],
        ['checkin', 'entries'],
        ['groups', 'groups'],
        ['parc', 'entries']
      ]) {
        await run(`await RallySetup.open({eventId:${JSON.stringify(eventId)},page:${JSON.stringify(page)}});`);
        await wait(700);
        await check('event ' + page, id);
        if (page === 'dashboard' || page === 'groups') await shot('event-' + page);
      }
      for (const page of ['standings', 'matrix', 'stage', 'awards', 'check', 'championship', 'export']) {
        await run(`await RallyResults.open({eventId:${JSON.stringify(eventId)},page:${JSON.stringify(page)}});`);
        await wait(600);
        await check('results ' + page, page === 'check' ? 'finalcheck' : 'results');
        if (page === 'check') await shot('results-check');
      }
      await run(`await HallControl.close();`);
      assert.deepEqual(bad, []);
      // ---- "Open ..." of every article that has a page goes there ----
      const routes: [string, string][] = await run(`return Object.keys(HelpView.ROUTE_LABEL).filter(id=>!['hallcontrol','results'].includes(id)).map(id=>[id,JSON.stringify(HelpView.ROUTES[id])])`); // prettier-ignore
      for (const [id, route] of routes) {
        await run(`state.tab='home'; await render(); HelpDesk.open(${JSON.stringify(id)});`);
        await wait(80);
        const ok = await run(`const b=document.querySelector('.hlp-drawer[open] [data-help-route=${JSON.stringify(id)}]'); if(!b) return ${id === 'home' ? 'true' : 'false'}; b.click(); return true;`); // prettier-ignore
        assert.ok(ok, 'the button of ' + id);
        await wait(350);
        assert.ok(
          await run(
            `const r=${id === 'stagetest' ? "{tab:'settings',settingsSub:'hardware',hwSub:'test'}" : route}; return Object.entries(r).every(([k,v])=>state[k]===v);`
          ),
          `${id} opens ${route}`
        );
        await run(`HelpDesk.close();`);
      }
      // ---- Help itself: the home, an article, the search ----
      for (const theme of ['dark', 'light']) {
        await run(`state.settings.theme='${theme}'; applyTheme(); Help.view().state.query=''; Help.view().select('help-home'); state.tab='settings'; state.settingsSub='help'; await render(); scrollTo(0,0);`); // prettier-ignore
        await wait(600);
        win.setContentSize(1500, 1700);
        await wait(300);
        await shot('help-home-' + theme);
        for (const id of ['start-guide', 'firstnight', 'wrongnight', 'defaultrules', 'hallkeys', 'laphighlights']) {
          await run(`Help.view().select(${JSON.stringify(id)}); await render(); scrollTo(0,0);`);
          await wait(250);
          if (theme === 'dark' || id === 'wrongnight') await shot(`help-${id}-${theme}`);
        }
        await run(`const v=Help.view(); v.state.query='re-run'; await render();`);
        await wait(250);
        if (theme === 'light') await shot('help-search');
        for (const width of [900]) {
          await run(`Help.view().state.query=''; Help.view().select('help-home'); await render();`);
          win.setContentSize(width, 1700);
          await wait(300);
          assert.ok(await run('return document.documentElement.scrollWidth<=innerWidth+1'), 'not wider than ' + width);
          await shot(`help-home-${width}-${theme}`);
        }
        win.setContentSize(1500, 1000);
      }
      // ---- the two sheets for the first club night: the button in the article makes a PDF of two pages ----
      const sheet = path.join(data, 'night.pdf');
      let offered = '';
      dialog.showSaveDialog = (async (...a: unknown[]) => {
        offered = String((a[a.length - 1] as { defaultPath?: string }).defaultPath);
        return { canceled: false, filePath: sheet };
      }) as typeof dialog.showSaveDialog;
      await run(`Help.view().select('wrongnight'); await render(); document.querySelector('#view [data-help-nightsheet]').click();`);
      for (const t = Date.now(); !fs.existsSync(sheet) && Date.now() - t < 90000;) await wait(200);
      assert.equal(offered, 'First club night.pdf');
      assert.equal(fs.readFileSync(sheet, 'latin1').match(/\/Type \/Page\b(?!s)/g)?.length, 2, 'two sheets');
      fs.copyFileSync(sheet, path.join(out, 'first-club-night.pdf'));
      assert.deepEqual(
        errors.filter(e => !/Electron Security Warning/.test(e)),
        []
      );
      console.log('PASS Help on every page, pictures in ' + out);
      clearTimeout(timer);
      require('./qa-completion.cts').complete();
      app.exit(0);
    } catch (e) {
      console.error(e, bad, errors);
      fs.writeFileSync(path.join(out, 'failure.png'), (await win.webContents.capturePage()).toPNG());
      app.exit(1);
    }
  });
});
require(path.join(repo, 'main/main'));
