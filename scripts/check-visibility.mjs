import {readFileSync} from 'node:fs';

import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const engine=Function(read('src/engine/moderton-engine.js')+';return ModertonEngine')();
const {instance}=await WebAssembly.instantiate(read('dist/visibility.wasm'));
let seed=252;
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
const xyz=fn=>Array.from({length:3},fn);
const items=Array.from({length:2048},(_,id)=>{
 const a=xyz(()=>rand()*240-120);
 return {id,bounds:{a,b:a.map(v=>v+rand()*20)}};
});
const query=engine.streetBatch(instance.exports,items);
const tree=engine.createVisibilityTree(items);
for(let frame=0;frame<300;frame++){
 const x=rand()*100,z=rand()*100,r2=(rand()*150)**2;
 const planes=Array.from({length:6},()=>[...xyz(()=>rand()*2-1),rand()*100]);
 const expected=[],actual=[];
 tree(({a,b})=>Math.max(0,a[0]-x,x-b[0])**2+Math.max(0,a[2]-z,z-b[2])**2<=r2&&
  planes.every(p=>p.slice(0,3).reduce((d,c,k)=>d+c*(c>0?b:a)[k],0)+p[3]>=0),
  item=>expected.push(item.id));
 query(planes,x,z,r2,item=>actual.push(item.id));
 assert.deepEqual(actual,expected);
}
console.log('300 visibility queries match the JS tree, including order');
// Synthetic moving 90-degree camera, city-sized radius. No rendering or GPU work.
const cameras=Array.from({length:360},(_,i)=>{
 const a=i*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 return [[c+s,0,s-c,0],[c-s,0,s+c,0],[c,0,s,-.1],[-c,0,-s,155],
  [c,1,s,0],[c,-1,s,0]];
});
function measure(wasm){
 let total=0;
 const visit=item=>{total+=item.id;};
 const start=performance.now();
 for(const planes of cameras){
  if(wasm)query(planes,0,0,155*155,visit);
  else tree(({a,b})=>{
   const x=Math.max(0,a[0],-b[0]),z=Math.max(0,a[2],-b[2]);
   if(x*x+z*z>155*155)return false;
   for(const p of planes){
    if(p[0]*(p[0]>0?b:a)[0]+p[1]*(p[1]>0?b:a)[1]+p[2]*(p[2]>0?b:a)[2]+p[3]<0)return false;
   }
   return true;
  },visit);
 }
 return {total,ms:(performance.now()-start)/cameras.length};
}
const js=[],rust=[];
for(let i=0;i<6;i++){
 const a=measure(false),b=measure(true);
 assert.equal(a.total,b.total);
 if(i){js.push(a.ms);rust.push(b.ms);}
}
const median=a=>a.sort((x,y)=>x-y)[2].toFixed(4);
console.log('Synthetic ms/query (2048 boxes): JS',median(js),'Rust',median(rust));
