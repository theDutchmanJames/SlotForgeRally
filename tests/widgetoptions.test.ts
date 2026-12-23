const assert=require('assert/strict');
const W=require('../renderer/widgets'),T=require('../renderer/timing'),P=require('../renderer/widgetpreview');
let checks=0;const check=(v: boolean,m: string)=>{assert.ok(v,m);checks++;};
// every choice of every option: the picture of the editor is what a screen draws
require('../renderer/rallywidgets.js').register(W);require('../renderer/rallyadapt.js').register(W);
for(const type of P.TYPES){
 const def=W.def(type);
 const lane=1;check(typeof W.sampleOf(def,lane,W.newWidget(type,lane,0,0))==='string',type+' sample');
 for(const option of def.options||[]){
  const values=option.choices?option.choices.map((c: string[])=>c[0]):option.type==='checkbox'?[false,true]:option.type==='color'?['#123456']:option.type==='text'?['Custom <safe>']:[];
  for(const value of values){
   const w={type,lane,opt:{[option.key]:value}},before=JSON.stringify(w),live=T.content(w,P.state(w));
   const own=P.content(w);assert.deepEqual([own.html,own.color,own.bg],[live.html,live.color,live.bg],type+'.'+option.key+' preview/live parity');
   check(JSON.stringify(w)===before,'Preview/formatter does not mutate '+type+'.'+option.key);
  }
 }
}
check(W.layoutOfWidget({type:'name'})==='text'&&W.layoutOfWidget({type:'dbestlap'})==='delta','a widget has the fitting of its kind');
console.log('WIDGET OPTION REGRESSIONS PASSED: '+checks+' checks');
