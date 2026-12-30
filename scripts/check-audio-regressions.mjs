import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const file=process.argv[2]||new URL('../src/game/21-spatial-audio.js.part',import.meta.url);
const baseline=process.argv.includes('--baseline');
const code=fs.readFileSync(file,'utf8');
let contexts=[],nodes=[];
class Param{constructor(){this.value=0}setTargetAtTime(v){this.value=v}cancelScheduledValues(){}}
class Node{constructor(){this.gain=new Param();this.frequency=new Param();this.Q=new Param();this.pan=new Param();this.playbackRate=new Param();this.threshold=new Param();this.knee=new Param();this.ratio=new Param();this.attack=new Param();this.release=new Param();this.disconnected=false;nodes.push(this)}connect(){}disconnect(){this.disconnected=true}start(){}stop(){}}
class AC{constructor(){this.state='running';this.destination={};this.currentTime=0;contexts.push(this)}createGain(){return new Node}createDynamicsCompressor(){return new Node}createBiquadFilter(){return new Node}createStereoPanner(){return new Node}createBufferSource(){return new Node}createBuffer(c,l,r){let samples=new Float32Array(l);return{length:l,numberOfChannels:c,sampleRate:r,duration:l/r,getChannelData(){return samples}}}resume(){this.state='running';return Promise.resolve()}close(){this.state='closed';return Promise.resolve()}}
const recover={dataset:{}};const document={hidden:false,addEventListener(){},getElementById(){return recover}};
const sandbox={cityAudio:null,document,window:{AudioContext:AC},AudioContext:AC,$:()=>recover,localStorage:{getItem:()=>null,setItem(){}},addEventListener(){},setTimeout,clearTimeout,performance,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),dist:(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),player:{x:0,z:0},buildingAt:()=>null,modertonVoice:{count:0},speechSynthesis:{cancel(){}}};
vm.createContext(sandbox);vm.runInContext(code+(baseline?'':'\nglobalThis.__spatial=modertonAudioSpatial;'),sandbox);
const audio=sandbox.cityAudio;audio.unlock(true);assert.equal(audio.status().context,'running');
audio.event('uiClick',null,'ui',1);assert.equal(audio.status().activeShots,1);const oldNodes=nodes.slice();contexts[0].state='closed';audio.unlock(true);
assert.equal(contexts.length,2);
if(baseline){assert.equal(audio.status().activeShots,1);console.log('BASELINE reproduced: old closed audio context left a live shot in the new voice budget');process.exit(0)}
assert.equal(audio.status().activeShots,0);audio.event('uiClick',null,'ui',1);assert.equal(audio.status().activeShots,1);assert.ok(oldNodes.some(n=>n.disconnected));console.log('PASS closed audio context releases old nodes and new events play');
const spatial=sandbox.__spatial;let seed=123456;const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const spread=(n)=>Array.from({length:n},(_,i)=>({id:i,x:(rng()-.5)*430,z:(rng()-.5)*430,liftRide:i%31===0}));const doors=spread(1372),people=spread(700),visitors=spread(100).map((n,i)=>({...n,id:i+700})),groups=[people,visitors];const listeners=Array.from({length:1000},()=>({x:(rng()-.5)*390,z:(rng()-.5)*390}));listeners.push({x:16,z:0},{x:-16,z:-16});
doors[0]={id:0,x:33,z:0};doors[1]={id:1,x:-33,z:-16};people[1]={id:1,x:1,z:0};people[2]={id:2,x:-1,z:0};
const index=spatial.doorIndex(doors);let checks=0;
const oldDoors=(p)=>doors.filter(d=>Math.hypot(d.x-p.x,d.z-p.z)<=17);
const oldPeople=(p,k)=>[...people,...visitors].filter(n=>!n.liftRide&&Math.hypot(n.x-p.x,n.z-p.z)<15).sort((a,b)=>Math.hypot(a.x-p.x,a.z-p.z)-Math.hypot(b.x-p.x,b.z-p.z)).slice(0,k);
for(const p of listeners){const probe={checked:0};assert.deepEqual(Array.from(index.find(p,17,probe),n=>n.id),oldDoors(p).map(n=>n.id));checks+=probe.checked;for(const k of [12,22])assert.deepEqual(Array.from(spatial.nearestPeople(groups,p,15,k),n=>n.id),oldPeople(p,k).map(n=>n.id));}
let a=performance.now();for(const p of listeners)oldDoors(p);const scan=performance.now()-a;a=performance.now();for(const p of listeners)index.find(p,17);const indexed=performance.now()-a;
console.log('PASS exact door/actor candidate order and distance (including ties and boundaries)',JSON.stringify({queries:listeners.length,oldDoorChecks:listeners.length*doors.length,indexedDoorChecks:checks,fullDoorScanMs:+scan.toFixed(3),indexedDoorScanMs:+indexed.toFixed(3)}));
