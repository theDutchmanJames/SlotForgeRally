// What the editors show: every widget draws the sample rally, by the same code as on a screen.
const assert=require('assert/strict');
const W=require('../renderer/widgets'),P=require('../renderer/widgetpreview'),T=require('../renderer/timing'),R=require('../renderer/rows'),C=require('../renderer/chartwidgets'),B=require('../renderer/widgetcompose'),RW=require('../renderer/rallywidgets.js');
RW.register(W);require('../renderer/rallyadapt.js').register(W);
let checks=0;const eq=(a: unknown,b: unknown,m: string)=>{assert.deepEqual(a,b,m);checks++;};
const kinds=W.REGISTRY.filter((d: SF.WidgetKind)=>!d.gone);assert(kinds.length>80);
for(const d of kinds){
 const w=W.newWidget(d.type,1,0,0),before=JSON.stringify(w);
 assert(P.TYPES.has(d.type),d.type);
 eq(W.sampleOf(d,1,w),T.content(w,P.state(w)).html,d.type+' is drawn as on a screen');
 eq(JSON.stringify(w),before,d.type+' saved widget unchanged');
}
for(const d of W.REGISTRY.filter((x: SF.WidgetKind)=>x.gone))eq(P.TYPES.has(d.type),false,d.type+' has no picture');
const row={...R.defaultDesign(),id:'row'},chart={...C.clean({name:'Timing'}),id:'chart'};
const assets={rowDesigns:[row],chartDesigns:[chart],imageSets:[],layout:{laneColors:[]}};
for(const from of [1,3,7]){
 const w={type:'leaderboard',opt:{design:'row',from,to:from+1,scale:60,gaps:0,fill:'rows'},previewContext:assets};
 eq((P.content(w).html.match(/class="rrow /g)||[]).length,2,'the places from and to limit the rows');
}
for(const style of ['trend','position','delta']){
 const draft={...chart,style,name:'Changed '+style};
 const h=P.content({type:'racechart',opt:{chartDesign:'chart'},chartSize:{width:400,height:260},previewContext:{...assets,chartDesigns:[draft]}}).html;
 assert(h.includes('<svg')&&h.includes('Changed '+style),'a change of the design is seen at once');checks++;
}
for(const scope of ['race','lane'])eq(B.sampleValues(scope),T.composeValues(P.state(),scope==='lane'),'Builder values '+scope);
const w={type:'textlane',lane:1,opt:{composition:B.freeTemplate('stagecard')},previewContext:assets};eq(W.sampleOf(W.def(w.type),1,w),T.content(w,P.state(w)).html,'Builder placed content uses live values');
// the moment and the stage that the Widget Builder asks for
const at=(moment: string,stage: number)=>P.content({type:'textlane',opt:{text:'{stage} {state}'},previewContext:{rallyState:RW.sampleState(moment,stage)}}).html;
eq([at('now',4).slice(0,1),at('finish',2).slice(0,1)],['4','2'],'the stage');assert.notEqual(at('now',4).slice(2),at('dnf',3).slice(2));checks++;
const picture='data:image/png;base64,aA==';eq(P.content({type:'logo',opt:{},previewContext:{clubLogo:picture}}).html.includes(picture),true,'club logo passed through');
eq(P.content({type:'racechart',opt:{chartDesign:'deleted'}}).html.includes('Choose a saved design'),true,'deleted design guidance matches live');
eq(P.values('lane','missing').name,null,'missing-data rule test remains available');
console.log('widgetpreview.test.js: '+checks+' checks passed');
