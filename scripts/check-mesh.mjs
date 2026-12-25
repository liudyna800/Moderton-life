import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read=file=>readFileSync(new URL('../'+file,import.meta.url));
const create=Function(read('src/engine/moderton-engine.js')+';return ModertonEngine');
const js=create(),rust=create(),stats={meshes:0};
rust.useMeshKernel(new WebAssembly.Module(read('dist/visibility.wasm')),stats);
const retained=[];
for(const [count,distinct] of [[89,1],[90,90],[180,20],[9000,5000],[99000,65536],[99000,65537],[270000,9000]]){
 const data=new Float32Array(count*10+1).subarray(1);
 const bits=new Uint32Array(data.buffer,4);
 for(let i=0;i<count;i++){
  const k=i%distinct;
  bits.set([k,k*17,k*3,0x80000000,0x7fc00001,1,2,3,4,k],10*i);
 }
 for(const wide of [true,false]){
  const before=data.slice();
  retained.push([js.indexMesh(data,wide),rust.indexMesh(data,wide)]);
  assert.ok(Buffer.from(data.buffer,4).equals(Buffer.from(before.buffer)));
 }
}
for(const [a,b] of retained){
 assert.equal(a?.byteLength,b?.byteLength);
 assert.deepEqual(a?.indices,b?.indices);
 if(a)assert.deepEqual(Buffer.from(a.vertices.buffer,0,a.vertices.byteLength),Buffer.from(b.vertices.buffer,0,b.vertices.byteLength));
}
assert.equal(stats.meshes,8);
console.log('Mesh indexing matches JS, including 16/32-bit boundary and fallback');
const houses=read('src/game/04-commercial-buildings-and-city-layout.js.part').toString();
const pack=Function(houses.slice(houses.indexOf('function packHouseVertices'),houses.indexOf('function unpackHouseVertices'))+';return packHouseVertices')();
for(const [n,unique] of [[90,1],[5000,75],[120000,65536],[120000,65537]]){
 const data=new Float32Array(10*n);
 for(let i=0;i<n;i++)data.set([i,2,-i,i%unique,-0,0.35,1,0,1,2],10*i);
 for(const input of n<10000?[data,Array.from(data)]:[data]){
  const expected=pack(input),actual=rust.packHouse(input);
  assert.equal(actual.byteLength,expected.byteLength);
  for(const key of ['xyz','ids','attributes'])if(expected[key])assert.ok(Buffer.from(actual[key].buffer).equals(Buffer.from(expected[key].buffer)));
  if(expected instanceof Float32Array)assert.equal(actual,input);
 }
}
console.log('Packed positions, attributes and indices match JS');
