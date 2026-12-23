'use strict';
// The rally night at the stages (rally-night-electron.cts): the keys of Hall Control as the marshals press them, a minute in a second.
const { BrowserWindow } = require('electron'),
  assert = require('node:assert/strict');
type Any = any; // any: the kit of night-kit.cts, and what the page gives back

// in the page: the desks and the keys. `play` presses what the desk itself asks for, until `end` is true; stages in `only` alone when it is given.
// `hand`: the stage without hardware; its key (F5 on stage 5) is pressed at the start beam, the split and the finish, with a pace per car.
const PAGE = `window.Night={
  s:()=>HallControl.session(),
  state:n=>Night.s().hall.desk(n).data.state,
  car:n=>Night.s().hall.desk(n).data.entryId,
  press(k,more={}){document.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true,...more}));},
  focus(n){Night.press(String(n),{ctrlKey:true,code:'Digit'+n});},
  key(n,k){Night.focus(n);Night.press(k);},
  slotDone(){const sc=Night.s().scene(1);return sc.view.desks.every(d=>d.state==='Idle'||d.state==='Closed')&&sc.where.every(w=>!w.group);},
  // what the board of stage 1 said last
  board(){const L=typeof HallDevices==='undefined'?null:HallDevices.boards?.ids?.().map(i=>HallDevices.boards.link(i)).find(l=>l?.connected);
    return L?' | '+L.lastLines.slice(-30).map(l=>(l.out?'> ':'< ')+l.text).join(' | '):'';},
  presses:{},
  f5(stage){
    const s=Night.s(),d=s.hall.desk(stage).data;
    if(d.state!=='Running')return;
    const id=d.entryId+'/'+d.attempt,no=s.scene(stage).entry(d.entryId).no,p=Night.presses[id]||(Night.presses[id]={from:s.clock.nowUs(),n:0}),
      total=8.2+((no*37)%23)/10,at=[0.3,total*0.55,total];
    if(p.n<at.length&&s.clock.nowUs()-p.from>=at[p.n]*1e6){p.n++;Night.press('F'+stage);}
  },
  async play({only=[1,2,3,4,5],hand=5,end,ms=120000,rate=60}){
    const KEY={Space:' ',Esc:'Escape',Enter:'Enter'},t0=Date.now();let last=0;
    Night.s().clock.rate(rate);
    try{
      while(!end()){
        if(Date.now()-t0>ms)throw Error('Too slow: '+only.map(Night.state)+Night.board());
        const dlg=document.querySelector('dialog[open]');if(dlg)throw Error('A window nobody asked for: '+dlg.innerText);
        if(only.includes(hand))Night.f5(hand);
        if(Date.now()-last>40){
          last=Date.now();
          for(const n of only){
            if(end())break;
            const act=StageDesk.caps(Night.s().scene(n),n).find(c=>c.act);
            // (the first cars of Quarry Climb take their practice laps; the others start at once)
            if(!act||(n===2&&hand===5&&Night.state(2)==='Practice'&&Night.s().hall.event().slot<2))continue;
            Night.key(n,KEY[act.key]||act.key.toLowerCase());
          }
        }
        await new Promise(r=>setTimeout(r,8));
      }
    }finally{Night.s().clock.rate(1);}
  }
};`;

function hall(x: Any) {
  const { run, click, type, closed, key, until, wait } = x;
  const install = () => run(PAGE);
  const to = async (n: number, state: string) => {
    await run(`await Night.play({only:[${n}],end:()=>Night.state(${n})==='${state}',rate:20});`);
  };
  const play = (end: string, ms = 170000) => run(`await Night.play({end:()=>${end},ms:${ms}});`);
  const state = (n: number) => run(`return Night.state(${n});`);
  const hit = async (n: number, k: string) => (await run(`Night.key(${n},${JSON.stringify(k)});`), await wait(150));
  const reason = async (t: string, sel = '[data-reason-text]') => type(sel, t);
  const results = () => run(`return Night.s().hall.results().filter(r=>r.status!==null);`);
  // the end of a slot, and the next one with G
  async function slot(n: number) {
    await play('Night.slotDone()');
    assert.equal(await run(`return Night.s().hall.event().slot;`), n);
    if (n < 5) {
      await key('g');
      await until(`Night.s().hall.event().slot===${n + 1}`, 'slot ' + (n + 1));
    }
    await run(`await Night.s().saved();`);
    assert.equal(await run(`return Night.s().unsaved()+Night.s().saveError();`), '0', 'everything of the slot is saved');
  }
  // back to the stages, with the button above every other page
  const back = async () => {
    await click('#hall-strip [data-hall-back]', 700);
    assert.equal(await run('return state.tab;'), 'hall');
  };
  return { install, to, play, state, hit, reason, results, slot, back, closed };
}
// a phone that follows, on the network page of the app
async function phone(x: Any, hash = '') {
  const w = new BrowserWindow({ show: false, width: 390, height: 844, useContentSize: true, webPreferences: { offscreen: true, contextIsolation: true, sandbox: true, partition: 'phone' + Math.random() } }); // prettier-ignore
  w.webContents.setUserAgent('Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36');
  await w.loadURL(`http://127.0.0.1:${x.port}/${hash}`);
  return w;
}
const textOf = (w: Electron.BrowserWindow): Promise<string> => w.webContents.executeJavaScript(`document.body.innerText.replace(/\\s+/g,' ')`);
module.exports = { hall, phone, textOf };
