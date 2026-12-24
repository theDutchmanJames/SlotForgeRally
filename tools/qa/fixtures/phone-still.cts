'use strict';
// The buttons of the Director page of a phone stay where they are (hall-rules-electron.cts): a page of 360 px wide looks at whole runs, and at every change
// of the page the place and the size of each button is compared with the first time it was seen. A lap loop with an early start, the question and a
// penalty; from point to point with the clock from the departure and splits; and a stage with two cars at once.
const assert = require('node:assert/strict');
type Any = any; // the page and the session of the hall, as the check reads them
interface Tools {
  js(w: Electron.BrowserWindow, code: string): Promise<Any>;
  run(code: string): Promise<Any>;
  until(f: () => Promise<Any>, what: string, ms?: number): Promise<void>;
  click(sel: string, w?: Electron.BrowserWindow): Promise<Any>;
  shot(name: string, w?: Electron.BrowserWindow): Promise<Any>;
  phone: Electron.BrowserWindow;
}
// (runs in the phone)
const WATCH = `window.moves=[];window.first={};window.words=new Set();window.look=()=>{
  const on=document.querySelector('.lp-stages [aria-pressed=true]');if(!on)return;const state=on.querySelector('small').textContent;words.add(state);
  if(first.tab===undefined)first.tab=on.dataset.tab;else if(first.tab!==on.dataset.tab){moves.push('the page went from stage '+first.tab+' to '+on.dataset.tab);first.tab=on.dataset.tab;}
  for(const b of document.querySelectorAll('.lp-caps [data-cap],.lp-stages [data-tab],[data-fix],.lp-stages+.lp-next')){
    const r=b.getBoundingClientRect(),k=b.dataset.cap||b.dataset.tab||(b.dataset.fix?'Correct':'the card'),v=[r.left,r.top+scrollY,r.width,r.height].map(x=>Math.round(x)).join(' ');
    if(first[k]===undefined)first[k]=v;else if(first[k]!==v){moves.push(k+': '+first[k]+' -> '+v+' ('+state+')');first[k]=v;}
  }};
  if(!window.eyes){window.eyes=new MutationObserver(()=>look());eyes.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});setInterval(()=>look(),100);}
  await document.fonts.ready;look();`;
async function still(t: Tools) {
  const { js, run, until, click, shot, phone } = t;
  phone.setContentSize(360, 740);
  // a rally on a clock that goes four times as fast; early: the stage whose car leaves before the green, is put back, and leaves late
  const open = (stages: string, early: number) =>
    run(`await HallControl.close();const wall=Date.now(),e=HallDemo.event(wall);e.name='Still '+wall;e.stages=e.stages.map(s=>{${stages}});e.overrides={...e.overrides,run:{...e.overrides?.run,jump:{mode:'penalty'}}};
      window.stillClock=HallRun.clock({wall,us:0});await HallControl.open({event:e,clock:stillClock,voice:false,timing:{noise:{beamMiss:0}}});stillClock.rate(4);document.querySelector('#tabs [data-id=hall]').click();
      const s=HallControl.session(),real=s.hall.crossing,mine=(n,l)=>s.hall.runs().find(r=>r.stage===n&&r.entryId===s.hall.desk(n,l)?.data.entryId)?.attempts.at(-1);
      window.now=(n,l)=>{const d=s.hall.desk(n,l).data,a=mine(n,l);return {state:d.state,flags:a?.timing?.flags||[],was:a?.startWas,jump:!!a?.jump}};
      window.does=(n,c,x)=>{const o=s.command(n,c,x||{});if(o.error)throw Error(c+': '+o.error);};
      window.tooEarly=n=>s.take(real({stage:n,role:n===2?'start':'lap',tUs:s.clock.nowUs(),source:'sim'}));
      let sent=0;s.hall.crossing=c=>{const a=mine(c.stage);if(c.stage!==${early}||!a?.jump||!a.greenUs||c.tUs<a.greenUs)return real(c);
        if(c.tUs-a.greenUs<1e6)return {out:[],notices:[],changed:{stages:[],runs:[]}};
        if(!sent++)s.take(real({...c,role:c.stage===2?'start':'lap',tUs:a.greenUs+3500000}));return real(c);};`); // prettier-ignore
  const is = (n: number, state: string, lane?: number) =>
    until(async () => (await run(`return now(${n},${lane});`)).state === state, `stage ${n} is ${state}`, 60000);
  const watch = async (stage: string, what: string, name: string, press = true) => {
    await until(() => js(phone, `return !!document.querySelector('.lp-stages [data-tab="${stage}"]');`), 'the stage on the phone: ' + what); // prettier-ignore
    if (press) await click(`.lp-stages [data-tab="${stage}"]`, phone);
    await js(phone, WATCH);
    return async (words: string[]) => {
      await shot(name, phone);
      const seen = await js(phone, `look();return {moves,words:[...words],caps:document.querySelectorAll('.lp-caps [data-cap]').length,wide:document.documentElement.scrollWidth};`); // prettier-ignore
      console.log(`phone 360 px, ${what}: ${seen.words.join(', ')}; ${seen.caps} buttons, moved ${seen.moves.length} times`);
      assert.deepEqual(seen.moves, [], what + ': no button moves');
      for (const w of words) assert.ok(seen.words.includes(w), `${what}: the page was looked at while it said "${w}"`);
      assert.ok(seen.caps >= 5 && seen.wide <= 360, 'the buttons are there, and nothing is wider than the phone');
    };
  };
  // called, practice, early, away late, the question, a penalty, finished, accepted, and the next car
  const night = async (stage: number, answer: string) => {
    await run(`does(${stage},'next');`);
    await until(() => js(phone, `return document.querySelector('.lp-stages [aria-pressed=true] small').textContent==='Car called';`), 'called'); // prettier-ignore
    await run(`does(${stage},'practice');`);
    await until(() => js(phone, `return document.querySelector('.lp-stages [aria-pressed=true] small').textContent==='Practice';`), 'practice'); // prettier-ignore
    await run(`does(${stage},'endPractice');does(${stage},'start');`);
    await until(() => js(phone, `return document.querySelector('.lp-stages [aria-pressed=true] small').textContent==='Countdown';`), 'the lights'); // prettier-ignore
    await run(`tooEarly(${stage});`);
    await until(() => js(phone, `return !!document.querySelector('.lp-first');`), 'the question on the phone', 60000);
    // (the answer is given on the phone itself; a press just after the row came is not taken)
    await new Promise(r => setTimeout(r, 900));
    await shot(`15-phone-360-question-${stage}`, phone);
    const words: string = await js(phone, `return document.querySelector('.lp-first').innerText.replace(/\\s+/g,' ');`);
    assert.match(words, stage === 2 ? /crossed the start line again: was that its start\? Yes, time it from there No, time it from green/ : /the start, or a lap\? It was the start It was a lap/); // prettier-ignore
    await click(`.lp-first [data-was="${answer}"]`, phone);
    await until(async () => (await run(`return now(${stage});`)).was === answer, 'the answer');
    await run(`const s=HallControl.session(),d=s.hall.desk(${stage}).data,o=s.hall.correct(d.entryId+"@${stage}",{kind:'penalty',value:{sec:10,label:'Cut the track'},reason:'Cut the track'},s.ctx());if(o.error&&d.state!=='Running')throw Error(o.error);s.take(o);`); // prettier-ignore
    await is(stage, 'Finished');
    await run(`const s=HallControl.session(),d=s.hall.desk(${stage}).data,o=s.take(s.hall.correct(d.entryId+"@${stage}",{kind:'penalty',value:{sec:10,label:'Cut the track'},reason:'Cut the track'},s.ctx()));if(o.error)throw Error(o.error);`); // prettier-ignore
    await until(() => js(phone, `return document.querySelector('.lp-stages [aria-pressed=true] small').textContent==='Finished';`), 'finished'); // prettier-ignore
    await new Promise(r => setTimeout(r, 400));
    await run(`does(${stage},'accept');does(${stage},'next');`);
    await until(() => js(phone, `return !!document.querySelector('[data-fix]');`), 'the last car can be corrected');
  };
  const WORDS = ['Car called', 'Practice', 'Countdown', 'Running', 'Question', 'Finished'];
  // 1 a lap loop; another stage starts meanwhile: the page stays on its own
  await open('return s;', 1);
  // (a page that was just opened, and nobody pressed a tab)
  await js(phone, `setTimeout(()=>location.reload(),50);`);
  await new Promise(r => setTimeout(r, 1500));
  await until(() => js(phone, `return !!document.querySelector('.lp-tile[data-go=director],[data-key],.lp-stages');`), 'the phone again');
  if (await js(phone, `return !!document.querySelector('.lp-tile[data-go=director]');`)) await click('.lp-tile[data-go=director]', phone);
  if (await js(phone, `return !!document.querySelector('[data-key]');`)) await js(phone, `for(const k of ['2','5','8','0','go'])document.querySelector('[data-key="'+k+'"]').click();`); // prettier-ignore
  let end = await watch('1', 'lap loop', '16-phone-360-loop', false);
  await run(`does(4,'next');`);
  await night(1, 'start');
  await end(WORDS);
  // 2 from point to point, the clock from the departure, with splits
  await open(`return s.stage===2?{...s,overrides:{...s.overrides,run:{...s.overrides?.run,standingClockFrom:'departure'}}}:s;`, 2);
  end = await watch('2', 'point to point', '17-phone-360-point');
  await night(2, 'start');
  assert.match(await js(phone, `return document.querySelector('.lp-stages [aria-pressed=true]').dataset.tab;`), /^2$/);
  await end(WORDS);
  // 3 two cars at once, both on the way
  await open(`return s.stage===1?{...s,type:'crossover',laps:2,crossoverMode:'parallel',startFinish:false,splits:0}:s;`, 0);
  end = await watch('1/2', 'two cars at once', '18-phone-360-lanes');
  await run(`const s=HallControl.session(),[a,b]=s.scene(1).view.desks[0].order;for(const [l,id] of [[1,a],[2,b]]){does(1,'call',{entryId:id,override:true,reason:'test',lane:l});does(1,'arm',{lane:l});does(1,'start',{lane:l});}`); // prettier-ignore
  await is(1, 'Finished', 2);
  await until(() => js(phone, `return document.querySelector('.lp-stages [aria-pressed=true] small').textContent==='Finished';`), 'lane 2 is finished'); // prettier-ignore
  await end(['Countdown', 'Running', 'Finished']);
}
module.exports = { still };
