const assert=require('node:assert/strict');
const A=require('../renderer/announcer.js'),C=A.catalogue,S=require('../renderer/sound');
let count=0;function test(name: string,fn: () => void){S.stop();S.resetCool();fn();count++;console.log('ok '+name);}
test('new calls are unique, documented and quiet in new and old audio sets',()=>{
 assert.equal(C.definitions.length,29);assert.equal(new Set(A.CALLS.map((c: SF.AnnouncerTestCall)=>c.id)).size,A.CALLS.length);
 C.definitions.forEach(([id]: [string, ...unknown[]])=>{assert.equal(S.defaultSet().calls[id].on,false);assert.equal(S.choose({calls:{}},id,A.SAMPLE),null);});
 A.CALLS.forEach((c: SF.AnnouncerTestCall)=>c.lines.forEach((t: string)=>assert.deepEqual(C.inspect(t,c,A.SAMPLE),{unknown:[],missing:[]})));
});
test('normalisation preserves recordings, custom wording, conditions and settings',()=>{
 const old={id:'old',name:'Club',futureOption:42,calls:{tyrenew:{on:false,lines:[{text:'Custom tyres!',file:'data:audio/wav;base64,AA',only:{driver:'a'}}]},winner:{on:true,lines:[{text:'{driver} wins the race!'}]}}};
 const d=S.normalize(old);assert.equal(d.futureOption,42);assert.deepEqual(d.calls.tyrenew,old.calls.tyrenew);assert.equal(d.calls.winner.lines[0].text,'{driver} leads the provisional results');assert.equal(old.calls.winner.lines[0].text,'{driver} wins the race!');
 assert.equal(S.profile(d,'Broadcast').calls.tyrenew.lines[0].file,old.calls.tyrenew.lines[0].file);
});
test('unsupported or missing values choose a valid fallback; heat/final concatenation remains compatible',()=>{
 const d=S.defaultSet();d.calls.penalty.lines=[{text:'Bad {time}',only:{driver:'a'}},{text:'Points {points}'}];
 assert.equal(S.choose(d,'penalty',{driver:'Alex',points:3},()=>0,{driverId:'a'}).text,'Points 3');
 d.calls.prerace.lines=[{text:'Heat {heat}{final}'}];assert.equal(S.choose(d,'prerace',{heat:'',final:'B'}).text,'Heat B');
 d.calls.racesummary={on:true,lines:[{text:'Range {fuellaps}'},{text:'{driver} is racing'}]};assert.equal(S.choose(d,'racesummary',{driver:'Alex',fuellaps:''},()=>0).text,'Alex is racing');
});
test('sound then speech completes in order; expired commentary cannot displace a call that waits',()=>{
 const d=S.defaultSet(),played: string[]=[],pending: (() => void)[]=[];let clock=0;S.state.now=()=>clock;S.state.backend={stop(){},file(_u: string,_o: unknown,done: () => void){played.push('file');pending.push(done);},speak(t: string,_o: unknown,done: () => void){played.push(t);pending.push(done);}};
 d.calls.newleader.lines=[{text:'{driver}',file:'data:audio/wav;base64,AA',mode:'both'}];S.say(d,'newleader',{driver:'Alex'});assert.deepEqual(played,['file']);pending.shift()!();assert.deepEqual(played,['file','Alex']);
 S.say(d,'overtake',{driver:'Sam',other:'Alex',position:'first'});S.say(d,'disqualified',{driver:'Alex'});clock=20000;pending.shift()!();assert.match(played.at(-1)!,/[Dd]isqualified/);pending.shift()!();assert.equal(played.length,3);assert.ok(S.diagnostics.some((x: { why: string })=>x.why==='Expired while waiting'));S.state.now=()=>Date.now();
});
test('loop red-flag fade respects opt-in and resumes without starting duplicate players',()=>{
 const d=S.defaultSet();d.calls.ambcrowd={on:true,lines:[{file:'data:audio/wav;base64,AA'}],redPause:true,fadeIn:0,fadeOut:0};let players=0,vol;
 S.state.ambBackend={play(){players++;return{stop(){},volume(v: number){vol=v;}};}};S.ambientFor(d,'lightsout',{});S.ambientFor(d,'redflag',{});assert.equal(vol,0);S.ambientFor(d,'greenflag',{});assert.ok(vol!>0);assert.equal(players,1);
});
test('results finalisation preserves heat-point announcements already waiting',()=>{
 const d=S.defaultSet(),played: string[]=[],next: (() => void)[]=[];['heatpoints','resultsfinal','finalwinner'].forEach(id=>d.calls[id].on=true);
 S.state.backend={stop(){},speak(t: string,_o: unknown,done: () => void){played.push(t);next.push(done);}};
 S.say(d,'heatpoints',{driver:'Alex',heatpoints:10});S.say(d,'heatpoints',{driver:'Sam',heatpoints:8});S.say(d,'resultsfinal',{});S.say(d,'finalwinner',{driver:'Alex'});
 while(next.length)next.shift()!();assert.deepEqual(played,['Alex, 10 heat points.','Sam, 8 heat points.','The results are now final.','The confirmed winner is Alex.']);
});
S.stop();console.log(`${count} audio redesign integration groups passed`);
