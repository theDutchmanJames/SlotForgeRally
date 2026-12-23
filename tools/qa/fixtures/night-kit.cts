'use strict';
// What the parts of the rally night use (rally-night-electron.cts): buttons, fields, windows and pictures of the page, and the hall at speed.
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
type Any = any; // any: what the page gives back, looked at by hand here
const q = JSON.stringify;

function make(o: Any) {
  const { win, wait } = o;
  const run = (code: string): Promise<Any> => win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  // (the window that is open, or else the page)
  const TOP = `([...document.querySelectorAll('dialog[open]')].pop()||document.querySelector('.rh-menu')||document.body)`;
  const text = (sel = '') => run(`return (${sel ? `document.querySelector(${q(sel)})` : TOP})?.innerText.replace(/\\s+/g,' ')||'';`) as Promise<string>;
  async function until(f: string | (() => Promise<Any> | Any), what: string, ms = 30000) {
    for (const t0 = Date.now(); ; await wait(80)) {
      if (typeof f === 'string' ? await run(`return !!(${f});`) : await f()) return;
      if (Date.now() - t0 > ms) assert.fail(`Too slow, or not there: ${what}. On the page: ${(await text()).slice(0, 1200)}`);
    }
  }
  const has = async (...list: string[]) => {
    for (const x of list) await until(async () => (await text()).toLowerCase().includes(x.toLowerCase()), q(x));
  };
  // presses a button that a person can press: it is there, it is seen and it is not grey
  const click = async (sel: string, ms = 250) => {
    await until(`(()=>{const b=${TOP}.querySelector(${q(sel)});return !!b&&!b.disabled&&(b.getClientRects().length||b.closest('label'));})()`, 'the button ' + sel);
    await run(`${TOP}.querySelector(${q(sel)}).click();`);
    await wait(ms);
  };
  // a button by what stands on it
  const press = async (word: string, ms = 350, start = false) => {
    const find = `[...${TOP}.querySelectorAll('button')].find(b=>b.textContent.trim().replace(/\\s+/g,' ')${start ? `.startsWith(${q(word)})` : `===${q(word)}`}&&!b.disabled&&b.getClientRects().length)`;
    await until(find, `the button "${word}"`);
    await run(find + '.click();');
    await wait(ms);
  };
  const pressStart = (word: string, ms = 600) => press(word, ms, true);
  const type = async (sel: string, value: string) => {
    await until(`${TOP}.querySelector(${q(sel)})`, 'the field ' + sel);
    await run(
      `for(const k of ['input','change']){const f=${TOP}.querySelector(${q(sel)});if(!f)break;f.value=${q(value)};f.dispatchEvent(new Event(k,{bubbles:true}));await new Promise(r=>setTimeout(r,60));}`
    );
    await wait(120);
  };
  const closed = () => until(`!document.querySelector('dialog[open]')`, 'the window closed');
  const tab = async (id: string) => {
    await run(`document.querySelector('#tabs [data-id=${id}]').click();`);
    await wait(700);
  };
  const key = async (k: string, more: Any = {}) => {
    await run(`document.dispatchEvent(new KeyboardEvent('keydown',{key:${q(k)},bubbles:true,cancelable:true,...${q(more)}}));`);
    await wait(80);
  };
  const shot = async (name: string, w = win) => {
    for (let i = 0; ; i++)
      try {
        return fs.writeFileSync(path.join(o.home, `${o.part}-${name}.png`), (await w.webContents.capturePage()).toPNG());
      } catch (e) {
        if (i > 4) throw e; // (on a busy computer there is not always a picture ready)
        await wait(400);
      }
  };
  return { ...o, run, text, until, has, click, press, pressStart, type, closed, tab, key, shot, TOP, q };
}
module.exports = { make };
