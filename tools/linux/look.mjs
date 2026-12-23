// Looks at the app that start.sh started: its pages, the first words on the screen, where it keeps its data, and a picture in /shots/linux-start.png.
import fs from 'node:fs';
const list = await (await fetch('http://127.0.0.1:9333/json')).json();
for (const t of list) console.log('page', t.type, t.title, t.url.split('/').pop());
const page = list.find(t => t.type === 'page' && /index\.html/.test(t.url));
if (!page) throw Error('the main window is not there');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done, no) => ((ws.onopen = done), (ws.onerror = no)));
let last = 0;
const call = (method, params = {}) =>
  new Promise(done => {
    const id = ++last;
    ws.addEventListener('message', function answer(e) {
      const m = JSON.parse(e.data);
      if (m.id !== id) return;
      ws.removeEventListener('message', answer);
      done(m.result);
    });
    ws.send(JSON.stringify({ id, method, params }));
  });
const expression = `(async()=>JSON.stringify({text:document.body.innerText.slice(0,400),schema:!!state.schema,storage:await api.storageStatus?.()}))()`;
const seen = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
console.log(String(seen.result?.value).slice(0, 900));
const shot = await call('Page.captureScreenshot', { format: 'png' });
fs.writeFileSync('/shots/linux-start.png', Buffer.from(shot.data, 'base64'));
process.exit(JSON.parse(seen.result.value).schema ? 0 : 1);
