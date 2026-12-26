// Run with node scripts/check-performance.mjs, no browser or dependencies needed.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const engine=Function(read('src/engine/moderton-engine.js')+';return ModertonEngine')();
const governor=engine.createResolutionGovernor(45);
assert.equal(governor.residentBudget(1/60,false),4);
assert.ok(governor.residentBudget(.1,false)<=16);
assert.ok(governor.residentBudget(.1,true)<=16);
let now=1;
function frames(n,dt){for(let i=0;i<n;i++) governor.sample(now+=dt);}
frames(40,40);
assert.ok(governor.range<1 && governor.scale<1);
governor.reset();
frames(500,16.7);
assert.equal(governor.range,1);
assert.equal(governor.scale,1);
const files=readdirSync(new URL('../src/game/',import.meta.url));
const section=id=>read('src/game/'+files.find(f=>f.startsWith(id+'-')));
const houses=section('04'),gpu=section('05');
const {pack,unpack,split,reuse}=Function(
 houses.slice(houses.indexOf('function packHouseVertices'),houses.indexOf('function packHouseFloor'))+
 gpu.split('\n').find(line=>line.startsWith('function meshBounds('))+
 gpu.slice(gpu.indexOf('function splitRoomMeshes'),gpu.indexOf('function createRoomRenderBuffers'))+
 'return {pack:packHouseVertices,unpack:unpackHouseVertices,split:splitRoomMeshes,reuse:splitPackedFloor};'
)();
const data=Float32Array.from({length:3000},(_,i)=>i%10<3?i/7:Math.floor(i/30)%4);
const packed=pack(data);
assert.ok(packed.ids);
for(const spans of [[],[[0,300],[300,660],[900,3000]],[[60,120],[180,210]],[[0,3000]]]){
 const parts=split(data,spans.map(([renderStart,renderEnd])=>({renderStart,renderEnd})));
 const common=reuse(packed,parts);
 assert.deepEqual(unpack(common),parts?.common??data);
 for(const part of parts?.parts??[])assert.deepEqual(unpack(part.privateInteriorData),part.data);
}
console.log('Adaptive rendering and packed floor equivalence OK');

// Compare grid candidates with a full scan, including negative cell boundaries.
const signals=section('16');
const nearby=Function('ModertonEngine','trafficHeads',signals.slice(signals.indexOf('const signalCells='),signals.indexOf('  if(d2>max*max'))
 .replace('function renderTrafficSignals(planes){','return function(player,max){const visible=[];')
 .replace(/const visible=\[\],max=.*?;/,'')+
 'if(d2<=max*max)visible.push(h.id); }return visible.sort((a,b)=>a-b);}')(engine,
 Array.from({length:512},(_,id)=>({id,x:id%32*8-128,z:Math.floor(id/32)*16-128})));
for(const x of [-32,-16.01,-16,-.1,0,15.99,16,64])for(const max of [48,68,94,160]){
 const expected=[];
 for(let i=0;i<512;i++)if((i%32*8-128-x)**2+(Math.floor(i/32)*16-128+x)**2<=max**2)expected.push(i);
 assert.deepEqual(nearby({x,z:-x},max),expected);
}
console.log('Signal visibility matches full scan');

// GPU staging must preserve every position and material tag, including
// negative foliage tags, and preserve the original triangle order.
const fixture=[];
for(let q=0;q<32;q++){
 for(const [x,y] of [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]){
  fixture.push(q+x,y,-q*.3,-.6,.8,0,.2,.96,.58,[-2,.125,3.65,14.61][q%4]);
 }
}
const raw=new Float32Array(fixture);
const staged=engine.compileScenery(raw,false);
assert.ok(staged.compact&&staged.byteLength<raw.byteLength);
assert.equal(staged.indices.length,raw.length/10);
const floats=new Float32Array(staged.vertices.buffer),normals=new Int8Array(staged.vertices.buffer);
for(let i=0;i<staged.indices.length;i++){
 const j=staged.indices[i];
 for(let k=0;k<3;k++){
  assert.equal(floats[j*6+k],raw[i*10+k]);
  assert.ok(Math.abs(normals[j*24+12+k]/127-raw[i*10+3+k])<=.5/127);
  assert.ok(Math.abs(staged.vertices[j*24+16+k]/255-raw[i*10+6+k])<=.5/255);
 }
 assert.equal(floats[j*6+5],raw[i*10+9]);
}
raw[6]=1.25;
assert.equal(engine.compileScenery(raw,false),null);
console.log('Compact scenery positions, tags, colours, normals and fallback OK');

// Even an expensive begin() must allow forward progress without granting
// another entire budget. Every resident is visited once, in order.
let time=0,begun=0;
const clockEngine=Function('performance',read('src/engine/moderton-engine.js')+';return ModertonEngine')({now:()=>time});
const scheduler=clockEngine.createResidentScheduler(),visited=[];
function begin(){time+=8;begun++;return {count:700,start:13};}
function update(start,from,to,dt){
 assert.equal(start,13);assert.equal(dt,.05);
 for(let i=from;i<to;i++)visited.push(i);
 time+=.2;
}
assert.equal(scheduler.advance(.05,.05,4,begin,update),false);
assert.equal(visited.length,8);
for(let i=0;i<20&&scheduler.pending();i++)scheduler.advance(.016,.05,4,begin,update);
assert.equal(begun,1);assert.equal(scheduler.pending(),false);
assert.deepEqual(visited,Array.from({length:700},(_,i)=>i));
console.log('Simulation deadline and all 700 resident updates OK');

// Idle checkpoints cannot overwrite a newer immediate save.
const saves=section('06');
const idleCallbacks=new Map();
let writes=0,request=0;
const idle=Function('window','localStorage',`
 const tabletGeometry=true,resetting=false,SAVE_KEY='test';let saveStatus;
 const updateSaveStatus=()=>{},snapshot=()=>({version:98});
 ${saves.slice(saves.indexOf('let queuedCheckpoint='),saves.indexOf('function updateSaveStatus'))}
 return {queueAutosave,save};
`)({
 requestIdleCallback(callback){idleCallbacks.set(++request,callback);return request;},
 cancelIdleCallback(id){idleCallbacks.delete(id);}
},{setItem(){writes++;},getItem(){return '{"version":98}';}});
idle.queueAutosave();idle.queueAutosave();
assert.equal(idleCallbacks.size,1);
assert.ok(idle.save());assert.equal(idleCallbacks.size,0);
idle.queueAutosave();idleCallbacks.get(request)();
assert.equal(writes,2);
console.log('Idle and immediate save coordination OK');

// A skipped display refresh must not skip the next deadline on a 90 Hz
// tablet. The frame following a long stall starts a new cadence.
for(const refresh of [60,90,120]){
 const pace=engine.createFramePacer(30),frames=[];
 for(let i=0;i<refresh*10;i++){
  const t=Math.round(i*10000/refresh)/10;
  if(pace.due(t))frames.push(t);
 }
 assert.equal(frames.length,300);
 for(let i=1;i<frames.length;i++)assert.ok(Math.abs(frames[i]-frames[i-1]-1000/30)<.2);
 assert.ok(pace.due(10500));
 assert.ok(!pace.due(10510));
 pace.reset();assert.ok(pace.due(10511));
}
console.log('30 Hz frame pacing on 60, 90 and 120 Hz displays OK');

// A resident walking at 1.6 m/s receives a new simulation position every
// other frame. Exercise every displayed pose, including uneven sampling,
// stopping and changing floor. No position can go beyond a simulated step.
for(const hz of [15,20,30,45,60]){
 const motion=engine.createResidentScheduler(),pose={};
 let x=0,previous=0,worst=0;
 for(let f=1;f<=hz*6;f++){
  const dt=1/hz;
  motion.advance(dt,1/15,Infinity,()=>({start:0,count:1}),(_s,_i,_j,step)=>{
   x=Math.min(8,x+step*1.6);
  });
  engine.sampleWalk(pose,x,-2,0,motion.tickTime,motion.clock-.12,false);
  assert.ok(pose.motionX<=x+1e-8&&pose.motionX>=previous-1e-8);
  if(f>hz&&f<=5*hz)worst=Math.max(worst,Math.abs((pose.motionX-previous)/dt-1.6));
  previous=pose.motionX;
 }
 assert.ok(worst<.00001);
 assert.equal(pose.motionX,8);
 engine.sampleWalk(pose,8.15,-2,1,6.1,5.98,false);
 assert.equal(pose.motionX,8.15);
 engine.sampleWalk(pose,41,20,1,6.2,6.08,false);
 assert.equal(pose.motionX,41);
 assert.equal(pose.motionZ,20);
}
const recovery=engine.createResidentScheduler();
let walked=0;
for(const dt of [.033,.21,.033,.033,.033,.033,.033,.033]){
 recovery.advance(dt,1/15,Infinity,()=>({start:0,count:1}),(_s,_i,_j,step)=>{
  assert.ok(step<=.1);walked+=step;
 });
}
assert.ok(Math.abs(recovery.clock-(.21+7*.033))<1e-6);
assert.ok(recovery.clock-walked<1/15);
console.log('Walking speed, stops, teleports and bounded hitch recovery OK');

// Full Balance must never round a non-representable normal or tint.
const curved=new Float32Array(fixture);
const full=engine.compileScenery(curved,false,true);
assert.ok(full.vertices instanceof Float32Array);
for(const [i,index] of full.indices.entries()){
 assert.deepEqual(full.vertices.subarray(index*10,index*10+10),curved.subarray(i*10,i*10+10));
}
for(let j=0;j<curved.length;j+=10)curved.set([0,1,0,1,128/255,0],j+3);
assert.ok(engine.compileScenery(curved,false,true).compact);
console.log('Lossless Balance scenery packing OK');

// Joining rows may remove internal edges only, including after blank rows.
const signs=Function(houses.slice(houses.indexOf('function signRectangles'),houses.indexOf('function buildShawarmaKiosk'))+
 'return signRectangles;')();
const scan=['001110010','001110010','000000000','001110010','001111011'];
const pixels=scan.map(row=>Array(row.length).fill(0));
let rectangles=0;
signs(0,8,0,8,(x,y)=>Number(scan[y/2][x])*255,(l,r,t,b)=>{
 rectangles++;
 for(let y=t;y<b;y+=2)for(let x=l;x<r;x++)pixels[y/2][x]++;
});
assert.deepEqual(pixels.map(row=>row.join('')),scan);
assert.equal(rectangles,6);
console.log('Sign coverage and gaps preserved');

// Compare the queue lookahead with an exhaustive search, including the
// outer 10 cm of a seven-metre apron and the non-indexed fallback.
const traffic=section('14');
const cross=Function('makeSurfaceIndex','trafficCrossingList',
 'let trafficCrossingIndex=null;'+traffic.slice(traffic.indexOf('function trafficCrossingFor('),traffic.indexOf('function crossingAhead('))+
 'return trafficCrossingFor;');
const crossings=Array.from({length:64},(_,i)=>({x:i%8*16-60,z:(i>>3)*16-60,axis:i%3?'z':'x'}));
const fastCross=cross(items=>engine.indexRectangles(items,16),crossings);
const fullCross=cross(items=>()=>items,crossings);
for(const c of crossings)for(const apron of [0,.5,6,7,8]){
 for(const delta of [-12.1,-12.01,-5,0,5,12.01,12.1]){
  const p={x:c.x+(c.axis==='z'?delta:0),z:c.z+(c.axis==='x'?delta:0)};
  assert.equal(fastCross(p,apron),fullCross(p,apron));
 }
}
console.log('Pedestrian queue lookahead matches the full crossing list');

const people=Array.from({length:700},(_,id)=>({id,pose:{frameSeen:id%13===1?10:4}}));
const order=[],waiting=[];
for(const start of [0,13,351,699]){
 const rotated=people.slice(start).concat(people.slice(0,start));
 const visible=n=>n.pose.frameSeen===10;
 engine.orderResidents(people,start,10,order,waiting);
 assert.deepEqual(order,[...rotated.filter(visible),...rotated.filter(n=>!visible(n))]);
 assert.equal(new Set(order).size,700);
}
console.log('All 700 residents scheduled once, visible group first');
