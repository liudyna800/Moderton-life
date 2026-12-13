// Run with node scripts/check-performance.mjs, no browser or dependencies needed.
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const engine=Function(read('src/engine/moderton-engine.js')+';return ModertonEngine')();
const governor=engine.createResolutionGovernor(45);
assert.equal(governor.residentBudget(1/60,false),4);
assert.ok(governor.residentBudget(.1,false)<7);
assert.ok(governor.residentBudget(.1,true)<10);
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
