// Deterministic regression fixtures using the gameplay functions, not reimplementations.
// Pass an alternative checkout to compare the exact same assertions against an older build.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
const root=resolve(process.argv[2]||fileURLToPath(new URL('..',import.meta.url)));
const files=readdirSync(join(root,'src/game'));
const part=n=>readFileSync(join(root,'src/game',files.find(s=>s.startsWith(n+'-'))),'utf8');
const nav=part('07'),staff=part('08'),activities=part('11'),brain=part('12'),ticks=part('13');
const fn=(s,name)=>{const tag='function '+name+'(',a=s.indexOf(tag);if(a<0)return '';
 // All tested declarations use balanced delimiter pairs including nested closures.
 const i=s.indexOf('{',a);let d=1,j=i+1;for(;d&&j<s.length;j++){if(s[j]==='{')d++;if(s[j]==='}')d--;}
 return s.slice(a,j);};
const bind=(src,name,vars)=>Function(...Object.keys(vars),src+'\nreturn '+name)(...Object.values(vars));
const noop=()=>{},clamp=(v,l,h)=>Math.min(h,Math.max(l,v)),dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const engine=Function(readFileSync(join(root,'src/engine/moderton-engine.js'),'utf8')+';return ModertonEngine;')();
let failed=0;function check(name,test){try{test();console.log('PASS '+name);}catch(e){failed++;console.error('FAIL '+name+': '+e.message);}}
check('street route snaps to the reachable side of a thin fence',()=>{
 const shortFence=(a,b)=>!((a.x<1.8&&b.x>1.8||a.x>1.8&&b.x<1.8)&&Math.abs(a.z-3)<.3&&Math.abs(b.z-3)<.3);
 const route=engine.createGridRouter(8,0,new Uint8Array(64),shortFence);
 const a={x:1.66,z:3},b={x:.2,z:3},r=route(a,b);assert.ok(r.length>0);
 assert.ok(shortFence(a,r[0]),JSON.stringify(r[0]));
 const rev=route(b,a);assert.ok(rev.length>1&&shortFence(rev.at(-2),a));
});
check('an obstacle between two valid road-grid nodes is detoured around and cached',()=>{
 const blockedEdge=(a,b)=>a.z===b.z&&a.z===3&&Math.min(a.x,b.x)<3.5&&Math.max(a.x,b.x)>3.5;
 let calls=0;const router=engine.createGridRouter(8,0,new Uint8Array(64),null,(a,b)=>{calls++;return !blockedEdge(a,b);});
 const a={x:2,z:3},b={x:5,z:3},path=router(a,b);
 assert.ok(path.length>2&&path.every((q,i)=>!blockedEdge(i?path[i-1]:a,q)),JSON.stringify(path));
 const first=calls;assert.deepEqual(router(a,b),path);assert.equal(calls,first);assert.ok(first>0);
});
check('no route to a blocked or out-of-world endpoint',()=>{
 const router=engine.createGridRouter(8,0,new Uint8Array(64),(p,q)=>p.x!==3.2);
 assert.deepEqual(router({x:1,z:1},{x:3.2,z:4}),[]);assert.deepEqual(router({x:-20,z:2},{x:3,z:4}),[]);
});
const player={x:0,z:0,floor:0};let actors=[];
const body=bind(fn(nav,'crowdBody'),'crowdBody',{});
const m=bind(fn(ticks,'playerCrowdClear')+'\n'+fn(ticks,'move'),'move',{
 player,nearbyActors:()=>actors,crowdBody:body,modertonCrowdGap:bind(fn(nav,'modertonCrowdGap'),'modertonCrowdGap',{}),
 blocked:()=>false,stairStep:()=>false,cityLife:null,wantsToRun:()=>false,stats:{energy:80},buildingAt:()=>null,visited:new Set(),clamp
});
function reset(n){Object.assign(player,{x:0,z:0,floor:0});actors=[n];}
check('player cannot cross a stationary resident between steps',()=>{
 reset({x:1,z:0,floor:0});m(player,2,0);assert.ok(player.x>0&&player.x<=.421,player.x);
});
check('overlap recovery, another floor and lift passengers do not trap the player',()=>{
 reset({x:-.09,z:0,floor:0});m(player,1,0);assert.ok(player.x>.999);
 for(const a of [{x:1,z:0,floor:1},{x:1,z:0,floor:0,liftRide:{}}]){reset(a);m(player,2,0);assert.ok(player.x>1.99);}
});
check('sleeping collision uses the body on the bed instead of its walking target',()=>{
 const a={x:4,z:5,lying:{x:1,z:0}};assert.equal(body(a),a.lying);
 reset(a);m(player,2,0);assert.ok(player.x<=.421,player.x);
});
check('all 16 real shop purchases persist on save/load, unknown items do not',()=>{
 const catalog=JSON.parse(JSON.stringify(Function(part('04').split('const auroraGoods=')[1].split('const auroraGoodsById')[0].replace(/;\s*$/,'').replace(/^/,'return '))()));
 const n={id:0},npcs=[n],values=Object.fromEntries(catalog.map((g,i)=>[g.name,i+1]));values.unknown=999;
 const restore=bind(fn(brain,'brainOf')+fn(brain,'smartRestore'),'smartRestore',{
  npcs,auroraGoods:catalog,smartModes:[],lifeNow:()=>1500,safeCitizenNumber:(v,otherwise,l,h)=>Number.isFinite(v)?clamp(v,l,h):otherwise,clamp,
  day:1,smartMeetings:new Map(),smartNextMeeting:0,smartMeetingCursor:0,civicServices:[],buildings:[]
 });
 restore({citizens:[{brain:{items:values}}]});for(const [i,g] of catalog.entries())assert.equal(n.brain.items[g.name],i+1,g.name);
 assert.equal(n.brain.items.unknown,undefined);
});
check('groceries above 99 use the same 999-item limit before and after loading',()=>{
 const n={id:0,life:{},groceries:{}},defaults=new Map([[n,{food:1,energy:1,social:1,hygiene:1,wallet:0,groceries:{}}]]);
 const restore=bind(fn(staff,'safeCitizenNumber')+fn(staff,'restoreResidentProgress'),'restoreResidentProgress',{
  residentProgressDefaults:defaults,groceryCatalog:[{id:'bread'},{id:'tea'}],lifeNow:()=>1500,day:1,clamp
 });
 restore(n,{groceries:{bread:140,tea:9e5}});assert.deepEqual(n.groceries,{bread:140,tea:999});
});
check('a paid restaurant meal can still be eaten before closing but not after closing',()=>{
 const mcd={business:{close:1000},tables:[{f:0,seats:[{point:{x:2,z:1}}]}],place:{}};const n={id:0,work:{building:{}},mcdPending:{collected:true}};
 for(const [minutes,open,expect] of [[987,true,true],[999,true,true],[1000,false,false]]){
  const make=bind(fn(activities,'legacyVenueTask'),'legacyVenueTask',{mcdonalds:mcd,privatBank:{},npcs:[n],minutes,publicHours:()=>open,stationFree:()=>true,gateAvailable:()=>true});
  const task=make(n,'mcdMeal');assert.equal(task?.id==='visit:meal',expect);
 }
});
check('a resident who cannot yet request this gate cannot reserve its turn',()=>{
 const b={x:10,z:10},foreign={x:12,z:12},door={x:10,z:10},n={id:2,x:10,z:8},p={x:10,z:8,kind:'gateStart',gate:b,direction:'in'};
 const a={id:1,gateRequest:{b,at:0},path:[]};const gateOwners=new Map();
 const acquire=bind(fn(part('09'),'gateAcquire'),'gateAcquire',{
  gateTrips:(g,dir)=>dir==='in'?[a]:[],gateOwners,businessEntry:(b,r)=>r.allowed!==false,
  speechClock:10,entryPoint:()=>door,dist,npcs:[a,n],trafficReady:false,player:{x:0,z:0},
  stabilityAudit:{gateExpirations:0},locomotionAudit:{gateGrants:0}
 });
 for(const [x,target,allowed,expected] of [[13.2,b,true,true],[13,b,false,true],[13,foreign,true,true],[13,b,true,false]]){
  Object.assign(a,{x,z:8,allowed,path:[{x:13,z:8,kind:'gateStart',gate:target,direction:'in'}]});
  n.gateRequest=null;gateOwners.clear();assert.equal(acquire(n,p),expected);
 }
});
check('rotated station recovery recognizes the physical door, not the center',()=>{
 const body=ticks.match(/const gate=n\.path\.find\(q=>q\.kind==='gateEnd'[^;]+;/)[0];
 const entry=Function(nav.match(/const entryPoint=.*?;\n/)[0]+'return entryPoint;')();
 const b={x:100,z:20,entryX:104.2,entryZ:20,entryAxis:'x',front:1};
 const n={x:104.3,z:20,path:[{kind:'gateEnd',gate:b}]};
 assert.equal(Function('n','dist','entryPoint',body+'return gate;')(n,dist,entry)?.gate,b);
});
check('stair arrival distinguishes ascending and descending',()=>{
 for(const to of [0,1]){
  const n={x:0,z:0,stairWalk:{to,b:{stair:{}}}},stairAudit={npcUp:0,npcDown:0};
  const update=bind(fn(ticks,'updateStairCitizen'),'updateStairCitizen',{stairLanding:()=>({x:0,z:0}),updateCrowdCell:noop,stairAudit});
  update(n,.1);assert.equal(n.floor,to);assert.equal(n.state,to?'Поднялся по лестнице':'Спустился по лестнице');assert.equal(stairAudit[to?'npcUp':'npcDown'],1);
 }
});
if(failed)process.exitCode=1;
