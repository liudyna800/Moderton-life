import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

const game=new URL('../src/game/',import.meta.url);
const part=n=>readFileSync(new URL(readdirSync(game).find(p=>p.startsWith(n+'-')),game),'utf8');
const visibility=part('05'),actors=part('15'),vehicles=part('16');

// A single business toggle must update just its affected region and leave
// overlapping street lamps / other windows intact, even after many transitions.
const businessAudit={atlasUpdates:0},base=0,width=512,uploads=[];
const gl=new Proxy({createTexture:()=>null,texSubImage2D(...args){
 const [, , x,z,w,h, , , data]=args;
 uploads.push({x,z,w,h,data:new Uint8Array(data)});
}},{get:(o,k)=>o[k]??(()=>{})});
const buildings=Array.from({length:24},(_,id)=>{
 const x=(id%6)*30-25,z=Math.floor(id/6)*27-18;
 return {id,kiosk:true,...(id%2?{business:{lights:true}}:{}),floors:[{f:0,
  windows:Array.from({length:20},(_,i)=>({x:x+(i%5)*.7,z:z+(i%4)*.6,y:.9+i%3*.45,side:i%2?1:-1,axis:i%2?'x':'z',glassStart:i*60,glassEnd:(i+1)*60})),
  glassMesh:new Float32Array(1200)}]};
});
const businesses=buildings.filter(b=>b.business);
const lampRecords=buildings.map(b=>({headX:b.floors[0].windows[0].x,headZ:b.floors[0].windows[0].z,model:'park'}));
const lib=Function('lampRecords','buildings','businessBuildings','businessAudit','clamp','base','realGL','gl',
 visibility.slice(visibility.indexOf('const LIGHT_SIZE='),visibility.indexOf('let lastLightBuilding='))+
 ';return {cityLightData,refreshBusinessLighting,lightAudit,liveWindowLight,liveWindowSpill,addBuildingWindowLight,writeWindowLight}')(
 lampRecords,buildings,businesses,businessAudit,(x,a,b)=>Math.max(a,Math.min(x,b)),base,true,gl);
const reference=()=>{
 const rolling=new Uint8Array(lib.cityLightData);
 const windowSaved=lib.liveWindowLight.slice(),spillSaved=lib.liveWindowSpill.slice();
 lib.liveWindowLight.fill(0);lib.liveWindowSpill.fill(0);
 for(const b of buildings)if(b.business?.lights!==false)lib.addBuildingWindowLight(b,1);
 lib.writeWindowLight(0,0,width-1,width-1);
 const full=new Uint8Array(lib.cityLightData);
 lib.liveWindowLight.set(windowSaved);lib.liveWindowSpill.set(spillSaved);lib.cityLightData.set(rolling);
 return full;
};
const initial=new Uint8Array(lib.cityLightData);
let toggledPixels=0;
for(let i=0;i<60;i++){
 const before=lib.cityLightData.slice();
 const b=businesses[i%businesses.length];
 b.business.lights=!b.business.lights;
 lib.refreshBusinessLighting();
 const {x,z,w,h,data}=uploads.at(-1);
 toggledPixels+=w*h;
 assert.ok(w*h<width*width/20);
 const applied=before.slice();
 for(let row=0;row<h;row++)applied.set(data.subarray(row*w*4,(row+1)*w*4),4*((z+row)*width+x));
 assert.deepEqual(applied,reference(),'partial upload must equal a full rebake');
 for(let k=0;k<applied.length;k+=4){
  assert.equal(applied[k],initial[k]);assert.equal(applied[k+2],initial[k+2]);
 }
}
lib.refreshBusinessLighting();
assert.equal(uploads.length,60,'unchanged business state does not upload');
for(const b of businesses)b.business.lights=true;
lib.refreshBusinessLighting();
assert.deepEqual(lib.cityLightData,initial,'returning to original hours restores the atlas exactly');
console.log('60 regional light uploads match full rebakes; mean '+Math.round(toggledPixels/60)+' of '+width*width+' texels');

// Shell LOD uses the closed static suffix only when physically closed;
// opening switches without submitting the old door or hidden tail blocks.
const draws=[],stats={triangles:100,doorUploads:0};
const drawWorldMesh=Function('gl','emitDoor','uploadDynamic','draw','drawVisible','worldMeshBuffer','renderStats',
 visibility.slice(visibility.indexOf('const shellDoorMesh='),visibility.indexOf('// The full-distance residential shell'))+';return drawWorldMesh')(
 {createBuffer:()=>'dynamic'},(door,mesh)=>{if(door.open<1)mesh.push(...new Array(30).fill(1));},
 ()=>{},(buffer,count)=>draws.push([buffer,count]),(buffer,count)=>draws.push([buffer,count]),
 ()=> 'shell',stats);
const d={open:0},floor={shellDoors:[d],shellNoDoors:300,shellCount:330};
const mesh={part:floor,shell:true,count:330};
drawWorldMesh(mesh,[]);
assert.deepEqual(draws.splice(0),[['shell',330]]);
d.open=.5;drawWorldMesh(mesh,[]);
assert.deepEqual(draws.splice(0),[['shell',300],['dynamic',30]]);
d.open=1;drawWorldMesh(mesh,[]);
assert.deepEqual(draws.splice(0),[['shell',300]]);

const drawVisible=Function('boxInFrustum','renderStats','draw','worldMeshStore','resolveWorldStatic',
 visibility.slice(visibility.indexOf('const blockVertices='),visibility.indexOf('function streetChunk('))+';return drawVisible')(
 (_,x)=>x>=0,{skippedTriangles:0},(_,count)=>draws.push([0,count/10]),
 {draw(_,count,{starts,counts,length}){for(let i=0;i<length;i++)draws.push([starts[i],counts[i]]);}},x=>x);
drawVisible(null,2880+30,new Float32Array([-10,-1,-1,0,0,0,.2,0,0,1,1,1,.2,0,0,1,1,1]),[]);
assert.deepEqual(draws.splice(0),[[288,3]],'truncated shell cannot submit negative range or tail vertices');
console.log('Shell entrance tracks closed / moving / open state; no out-of-bounds draw range');

// Two reflection passes and the main pass share one walking update. A paused
// menu redraw keeps the pose, but a newly visible resident can initialize.
let ticks=0,paused=false,frame=1;
const sample=Function('humanPose','getFrame','getPaused',actors
 .slice(actors.indexOf('function updateHumanPoseForFrame('),actors.indexOf('function snapHiddenHuman('))
 .replaceAll('residentFrame','getFrame()').replaceAll('paused','getPaused()')+
 ';return updateHumanPoseForFrame')((n,dt,ground)=>{ticks++;Object.assign(n.pose,{dt,ground});},()=>frame,()=>paused);
const n={pose:{}};
for(let i=0;i<3;i++)sample(n,.02,0);
assert.equal(ticks,1);
paused=true;frame++;
sample(n,.08,3);assert.equal(ticks,1);assert.equal(n.pose.ground,0);
const first={pose:{}};
sample(first,.08,2);assert.equal(first.pose.dt,0);assert.equal(first.pose.ground,2);
paused=false;frame++;sample(n,.03,3);assert.equal(n.pose.dt,.03);
console.log('One pose per frame; initialized and stable poses while paused');

const vehicleBounds=Function('roadY',vehicles.slice(vehicles.indexOf('function vehicleBounds('),vehicles.indexOf('function vehicleEffectsInFrustum('))+';return vehicleBounds')(.005);
for(let i=0;i<120;i++){
 const yaw=i*Math.PI/60,p={x:1,z:-2,yaw};
 const bounds=vehicleBounds(p);
 for(const x of [-1.1,1.1])for(const z of [-2.35,2.35]){
  const X=p.x+x*Math.cos(yaw)+z*Math.sin(yaw),Z=p.z-x*Math.sin(yaw)+z*Math.cos(yaw);
  assert.ok(X>=bounds.a[0]&&X<=bounds.b[0]&&Z>=bounds.a[2]&&Z<=bounds.b[2]);
 }
}
console.log('Vehicle frustum bounds enclose all geometry corners at 120 orientations');

// CPU-only draw submission benchmark. Both runs test the same six planes,
// retain identical ranges and submit the same number of vertices in order.
const {drawVisible:cull,beginWorldBlockRanges}=Function('boxInFrustum','renderStats','draw','worldMeshStore','resolveWorldStatic',
 visibility.slice(visibility.indexOf('const blockVertices='),visibility.indexOf('function streetChunk('))+
 ';return {drawVisible,beginWorldBlockRanges}')(
 (_,x,y,z,X,Y,Z)=>x<60&&y<4&&z<40&&X>-70&&Y>-2&&Z>-50,
 {skippedTriangles:0},(buf,count)=>{submitted+=count/10;signature=Math.imul(31,signature)+buf*97+count|0;},
 {draw(buf,count,{starts,counts,length}){
  submitted+=count/10;
  for(let i=0;i<length;i++)signature=Math.imul(31,signature)+buf*97+starts[i]*11+counts[i]|0;
 }},x=>x);
const boxSets=Array.from({length:180},(_,i)=>Float32Array.from({length:80*6},(_,k)=>{
 const j=Math.floor(k/6),axis=k%3;
 const v=axis===0?(j*29+i*11)%183-93:axis===1?(j*5+i*3)%7-2:(j*11+i*31)%172-86;
 return v+(k%6>=3?5:0);
}));
let signature=0,submitted=0;
function drawScene(cached,frames){
 const fixedScene={};
 signature=submitted=0;
 const start=performance.now();
 for(let i=0;i<frames;i++){
  beginWorldBlockRanges(cached?fixedScene:{});
  for(let j=0;j<boxSets.length;j++)cull(j,(288*80-(i%30<15?3:0))*10,boxSets[j],[]);
 }
 return {signature,submitted,time:performance.now()-start};
}
drawScene(false,50);drawScene(true,50);
const fresh=drawScene(false,500),cached=drawScene(true,500);
assert.equal(cached.signature,fresh.signature);
assert.equal(cached.submitted,fresh.submitted);
console.log('Equal draw ranges and '+cached.submitted.toLocaleString('en-US')+' submitted vertices; fixed-view CPU benchmark '+fresh.time.toFixed(1)+' ms → '+cached.time.toFixed(1)+' ms');

// The real mesh store must accept reusable vertex ranges without converting
// their inputs to byte offsets in place. Draw only requested indices after
// truncating a shell's baked door suffix, on both indexed paths.
const engine=readFileSync(new URL('../src/engine/moderton-engine.js',import.meta.url),'utf8');
for(const enableMulti of [false,true])for(const Index of [Uint16Array,Uint32Array]){
 const Engine=Function('location',engine+';return ModertonEngine')({search:enableMulti?'?multi=1':''});
 const commands=[],multi={multiDrawElementsWEBGL(_mode,counts,_start,type,offsets,_off,length){
  for(let i=0;i<length;i++)commands.push([counts[i],type,offsets[i]]);
 }};
 const gl=new Proxy({UNSIGNED_SHORT:5123,UNSIGNED_INT:5125,getExtension(name){return name==='WEBGL_multi_draw'?multi:null;},
  createBuffer(){return {};},drawElements(_mode,count,type,offset){commands.push([count,type,offset]);},
 },{get:(o,k)=>o[k]??(()=>{})});
 const store=Engine.createWebGLMeshStore(gl,true,{aPos:0,aNormal:1,aColor:2,aGlow:3});
 const count=12,indices=new Index(count),vertices=new Float32Array(count*10),range={
  starts:new Int32Array([3,9]),counts:new Int32Array([3,3]),length:2
 };
 const buf=store.uploadStatic(vertices,{vertices,indices,byteLength:vertices.byteLength+indices.byteLength});
 store.draw(buf,60,range);store.draw(buf,60,range);store.draw(buf,90);
 const bytes=Index.BYTES_PER_ELEMENT,type=Index===Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT;
 assert.deepEqual(range.starts,new Int32Array([3,9]));
 assert.deepEqual(commands,[[3,type,3*bytes],[3,type,9*bytes],[3,type,3*bytes],[3,type,9*bytes],[9,type,0]]);
}
console.log('16/32-bit indexed and multi-draw paths leave cached ranges immutable and truncate baked door indices');
