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
