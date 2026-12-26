import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const game=new URL('../src/game/',import.meta.url);
const part=n=>readFileSync(new URL(readdirSync(game).find(p=>p.startsWith(n+'-')),game),'utf8');
const source=part('15');
const write=Function(source.slice(source.indexOf('const boneX='),source.indexOf('function actorBones('))+';return writeBone')();
let seed=254;
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const vector=()=>Array.from({length:3},()=>random()*2-1);
for(let i=0;i<10000;i++){
 const n={x:random()*250,z:random()*250},p={ground:random()*30,lying:i%2,rx:i%3?0:undefined,rz:i%5?1:undefined};
 const W=random()+.5,H=random()+.5,cs=Math.cos(i),sn=Math.sin(i),sy=random();
 const origin=vector(),X=vector(),Y=vector(),Z=vector();
 const trans=v=>p.lying?[v[0]*W*cs-v[1]*H*sn,v[2]*W,-v[0]*W*sn-v[1]*H*cs]:[v[0]*W*cs+v[2]*W*sn,v[1]*H,-v[0]*W*sn+v[2]*W*cs];
 const o=trans(origin);
 const ref=new Float32Array([...trans(X),(p.rx??n.x)+o[0],...trans(Y.map(v=>v*sy)),p.ground+o[1],...trans(Z),(p.rz??n.z)+o[2]]);
 const actual=new Float32Array(12);
 write(actual,0,n,p,W,H,cs,sn,origin,X,Y,Z,sy);
 assert.deepEqual(actual,ref);
}
const mesh=part('05');
const {drawVisible,meshBlocks,blockVertices}=Function('boxInFrustum','renderStats','draw','worldMeshStore','resolveWorldStatic',
 mesh.slice(mesh.indexOf('const blockVertices='),mesh.indexOf('function streetChunk('))+';return {drawVisible,meshBlocks,blockVertices}')(
 (_,x,y,z,X)=>X>=0, {skippedTriangles:0},(buf,count)=>buf.push([0,count/10]),
 {draw(buf,count,{starts,counts,length}){
  for(let i=0;i<length;i++)buf.push([starts[i],counts[i]]);
 }},x=>x);
for(const size of [1,2,7,80,200]){
 for(const pattern of ['all','none','mixed']){
  const data=new Float32Array((size*288+3)*10),expected=[],actual=[];
  for(let i=0;i<data.length/10;i+=288){
   const on=pattern==='all'||pattern==='mixed'&&random()>.45;
   for(let j=i;j<Math.min(i+288,data.length/10);j++){
    data[j*10]=on?1:-1;
    if(on||size===1)expected.push(j);
   }
  }
  drawVisible(actual,data.length,meshBlocks(data),[]);
  // Visible vertices keep their order. Extra ones only fill gaps of up to two blocks.
  const sent=actual.flatMap(([i,n])=>Array.from({length:n},(_,k)=>i+k)),wanted=new Set(expected);
  assert.ok(sent.every((v,i)=>!i||v>sent[i-1]));
  assert.deepEqual(sent.filter(v=>wanted.has(v)),expected);
  let extra=0;
  for(const v of sent)assert.ok((extra=wanted.has(v)?0:extra+1)<=blockVertices*2);
 }
}
console.log('10000 bone transforms and ordered visible ranges OK');
