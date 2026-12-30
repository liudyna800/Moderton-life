// Moderton Engine. The city supplies its existing meshes, collision shapes and
// resident rules. These systems own the scheduling and storage of that data.
const ModertonEngine = (() => {
 const emptyCell = [];
 const cellKey = (x, z) => x * 65536 + z;

 function indexRectangles(items, size, factor = .5, padding = 0) {
  const cells = new Map();
  for (const item of items) {
   const halfWidth = item.w * factor + padding;
   const halfDepth = item.d * factor + padding;
   const minX = Math.floor((item.x - halfWidth) / size);
   const maxX = Math.floor((item.x + halfWidth) / size);
   const minZ = Math.floor((item.z - halfDepth) / size);
   const maxZ = Math.floor((item.z + halfDepth) / size);
   for (let x = minX; x <= maxX; x++) for (let z = minZ; z <= maxZ; z++) {
    const key = cellKey(x, z);
    let cell = cells.get(key);
    if (!cell) cells.set(key, cell = []);
    cell.push(item);
   }
  }
  return (x, z) => cells.get(cellKey(Math.floor(x / size), Math.floor(z / size))) || emptyCell;
 }

 function createCollisionIndex() {
  const indices = new WeakMap();
  return (items, x, z, factor = 1, padding = .215) => {
   let variants = indices.get(items);
   if (!variants || variants.length !== items.length) {
    variants = { length: items.length, entries: [] };
    indices.set(items, variants);
   }
   for (const entry of variants.entries) {
    if (entry.factor === factor && entry.padding === padding) return entry.at(x, z);
   }
   const at = indexRectangles(items, factor === .5 ? 6 : 2, factor, padding);
   variants.entries.push({ factor, padding, at });
   return at(x, z);
  };
 }

 function createBootScheduler(budget = 18) {
  let deadline = performance.now() + budget;
  const callbacks = [];
  // A posted task yields without the timer clamp on deeply nested setTimeout.
  const channel = typeof MessageChannel === 'function' ? new MessageChannel() : null;
  if (channel) channel.port1.onmessage = () => callbacks.shift()?.();
  return function yieldBoot(force = false) {
   if (!force && performance.now() < deadline) return;
   return new Promise(resolve => {
    const resume = () => {
     deadline = performance.now() + budget;
     resolve();
    };
    if (channel) {
     callbacks.push(resume);
     channel.port2.postMessage(null);
    } else setTimeout(resume, 0);
   });
  };
 }

 // Keep the 30 Hz deadlines on the display clock, including 60/90/120 Hz
 // panels. After a missed deadline draw at the next opportunity. Never queue
 // extra frames to pay for time lost during a stall or pause.
 function createFramePacer(rate){
  const period=1000/rate;
  let next=null;
  return {
   reset(){next=null;},
   due(now){
    if(next===null||now-next>=period){next=now+period;return true;}
    if(now+.75<next)return false;
    next+=period;
    return true;
   }
  };
 }

 // Draw a short distance behind the simulation, along the actual path. Samples
 // are on the simulation clock, even when a tick spans several display frames.
 // Never extrapolate through a closed door or blend across a teleport.
 function sampleWalk(p,x,z,floor,stamp,viewTime,reset){
  let trail=p.trail;
  if(!trail)trail=p.trail={times:new Float64Array(8),xs:new Float64Array(8),zs:new Float64Array(8),head:0,count:0};
  const {times,xs,zs}=trail;
  let h=trail.head;
  if(reset||trail.floor!==floor||stamp-times[h]>.42||stamp<times[h]||
     (xs[h]-x)**2+(zs[h]-z)**2>.9**2)trail.count=0;
  if(!trail.count||stamp!==times[h]){
   h=trail.head=(h+1)&7;
   trail.count=Math.min(8,trail.count+1);
   trail.floor=floor;
   times[h]=stamp;xs[h]=x;zs[h]=z;
  }
  let end=h;
  for(let i=1;i<trail.count&&times[end]>viewTime;i++){
   const start=(end+7)&7;
   if(times[start]<=viewTime){
    const t=(viewTime-times[start])/(times[end]-times[start]);
    p.motionX=xs[start]+(xs[end]-xs[start])*t;
    p.motionZ=zs[start]+(zs[end]-zs[start])*t;
    return;
   }
   end=start;
  }
  p.motionX=xs[end];p.motionZ=zs[end];
 }

 function orderResidents(actors,start,visibleFrame,order,waiting){
  let near=0,far=0;
  for(let i=0;i<actors.length;i++){
   const actor=actors[(start+i)%actors.length];
   if(actor.pose.frameSeen===visibleFrame)order[near++]=actor;
   else waiting[far++]=actor;
  }
  for(let i=0;i<far;i++)order[near+i]=waiting[i];
  return order;
 }

 function createResidentScheduler() {
  let elapsed = 0, tickTime = 0;
  let active = null;
  // Playback clock for drawing. It follows completed ticks at their measured
  // average rate, so late or uneven ticks change speed slightly, never jump.
  let view = 0, done = 0, rate = 1, stepMean = 1/24, sinceDone = 0, stepLimit = .10;
  function finishStep(step){
   if(sinceDone>0)rate+=(Math.min(1.5,step/sinceDone)-rate)*.12;
   stepMean+=(step-stepMean)*.12;
   // A processor that cannot keep up takes longer steps, so people do not walk in slow motion.
   stepLimit=rate<.9?Math.min(.15,stepLimit+.01):rate>.98?Math.max(.10,stepLimit-.002):stepLimit;
   done=tickTime;sinceDone=0;
  }
  function moveView(dt){
   if(!(dt>0))return;
   const lag=stepMean*1.6+.012;
   const target=done+Math.min(stepMean,sinceDone*rate)-lag;
   const error=target-view;
   if(error>.6||error<-.6)view=target;
   else view+=dt*rate*Math.max(.55,Math.min(1.6,1+error*4));
   view=Math.min(view,done);
  }
  return {
   advance(dt,interval,budget,begin,update){
    sinceDone+=dt;
    const completed=this.run(dt,interval,budget,begin,update);
    moveView(dt);
    return completed;
   },
   run(dt, interval, budget, begin, update) {
    const deadline = budget === Infinity ? Infinity : performance.now() + budget;
    elapsed = Math.min(.35, elapsed + dt);
    if (!active) {
     if (elapsed + .0005 < interval) return false;
     const step = Math.min(stepLimit, elapsed);
     elapsed -= step;
     tickTime += step;
     active = { ...begin(step), step, next: 0 };
    }
    // Count tick setup against the budget, including the crowd and business
    // passes. Always advance at least one group to prevent starvation.
    const group=budget===Infinity?16:8;
    do {
     const end = Math.min(active.count, active.next + group);
     update(active.start, active.next, end, active.step);
     active.next = end;
     if (end === active.count) {
      finishStep(active.step);
      active = null;
      return true;
     }
    } while (performance.now() < deadline);
    return false;
   },
   get tickTime(){return tickTime;},
   get clock(){return tickTime+elapsed;},
   get viewClock(){return view;},
   pending() { return active !== null; }
  };
 }

 function createGridRouter(width,min,blocked,canJoin=null,canStep=null){
  const parent=new Int32Array(blocked.length),cost=new Int32Array(blocked.length);
  const seen=new Uint32Array(blocked.length);
  // 0 unknown, 1 clear, 2 blocked. Static unit edges are shared in both directions.
  const edgeState=canStep?new Uint8Array(blocked.length*2):null;
  const edgeKey=(i,j)=>Math.min(i,j)*2+Number(Math.abs(i-j)===width);
  let nodes=new Int32Array(1024),priorities=new Int32Array(nodes.length);
  let generation=0,heapLength=0,poppedPriority=0;
  const column=i=>i%width;
  const row=i=>(i/width)|0;
  const clampCoord=value=>Math.min(width-1,Math.max(0,value));
  const index=(x,z)=>clampCoord(Math.round(z-min))*width+clampCoord(Math.round(x-min));
  const point=i=>({x:column(i)+min,z:row(i)+min});
  function snap(p){
   if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.z)||p.x<min-.5||p.z<min-.5||p.x>min+width-.5||p.z>min+width-.5)return -1;
   const origin=index(p.x,p.z);
   if(!blocked[origin]&&(!canJoin||canJoin(p,point(origin))))return origin;
   const {x,z}=point(origin);
   let best=-1,score=Infinity;
   for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
    const cx=x+i,cz=z+j;
    if(cx<min||cz<min||cx>=min+width||cz>=min+width)continue;
    const candidate=index(cx,cz);
    if(blocked[candidate])continue;
    const distance=Math.hypot(cx-p.x,cz-p.z);
    // The nearest free cell can still be on the other side of a fence or road.
    if(distance<score&&(!canJoin||canJoin(p,{x:cx,z:cz}))){best=candidate;score=distance;}
   }
   return best;
  }
  function push(node,priority){
   let i=heapLength++;
   if(i===nodes.length){
    const nextNodes=new Int32Array(i*2),nextPriorities=new Int32Array(i*2);
    nextNodes.set(nodes);nextPriorities.set(priorities);
    nodes=nextNodes;priorities=nextPriorities;
   }
   while(i>0){
    const p=(i-1)>>1;
    if(priorities[p]<=priority)break;
    nodes[i]=nodes[p];priorities[i]=priorities[p];i=p;
   }
   nodes[i]=node;priorities[i]=priority;
  }
  function pop(){
   const result=nodes[0];
   poppedPriority=priorities[0];
   const last=--heapLength;
   if(last){
    const tail=nodes[last],priority=priorities[last];
    let i=0;
    while(i*2+1<last){
     const left=i*2+1,right=left+1;
     const child=right<last&&priorities[right]<priorities[left]?right:left;
     if(priorities[child]>=priority)break;
     nodes[i]=nodes[child];priorities[i]=priorities[child];i=child;
    }
    nodes[i]=tail;priorities[i]=priority;
   }
   return result;
  }
  return (a,b)=>{
   const start=snap(a),end=snap(b);
   if(start<0||end<0)return [];
   // Check only edges on a proposed path, not every neighbor explored by A*.
   // Reject all invalid links on it and try another path without cutting through them.
   for(let attempt=0;attempt<12;attempt++){
    if(++generation===0xffffffff){seen.fill(0);generation=1;}
    heapLength=0;
    const gx=column(end),gz=row(end);
    const estimate=i=>Math.abs(column(i)-gx)+Math.abs(row(i)-gz);
    seen[start]=generation;cost[start]=0;push(start,estimate(start));
    while(heapLength){
     const i=pop();
     if(poppedPriority>cost[i]+estimate(i))continue;
     if(i===end)break;
     const x=column(i),z=row(i),nextCost=cost[i]+1;
     for(let d=0;d<4;d++){
      const j=d===0?(x>0?i-1:-1):d===1?(x<width-1?i+1:-1):d===2?(z>0?i-width:-1):(z<width-1?i+width:-1);
      if(j<0||blocked[j]||edgeState?.[edgeKey(i,j)]===2||(seen[j]===generation&&nextCost>=cost[j]))continue;
      seen[j]=generation;cost[j]=nextCost;parent[j]=i;
      push(j,nextCost+estimate(j));
     }
    }
    if(seen[end]!==generation)return [];
    if(edgeState){
     let good=true;
     for(let i=end;i!==start;i=parent[i]){
      const j=parent[i],k=edgeKey(i,j);
      if(!edgeState[k])edgeState[k]=canStep(point(i),point(j))?1:2;
      if(edgeState[k]===2)good=false;
     }
     if(!good)continue;
    }
    const points=[];
    let previousDelta=0;
    for(let i=end;i!==start;){
     const previous=parent[i],delta=i-previous;
     if(!points.length||delta!==previousDelta)points.push(point(i));
     previousDelta=delta;i=previous;
    }
    points.push(point(start));points.reverse();
    const last=points[points.length-1];
    if(Math.hypot(last.x-b.x,last.z-b.z)>.03)points.push({x:b.x,z:b.z});
    return points;
   }
   return [];
  };
 }

 // Keep triangle references until a page is ready. Allocating a float mesh for
 // every busy cell at once makes the transient boot heap larger than the city.
 async function compileStreetPages(sources, cellSize, pageSize, emit, yieldBoot){
  const bins=new Map(),finished=[],records=[];
  const capacity=pageSize/30;
  let nextTriangle=0,staged=0,peak=0;
  for(let sourceIndex=0;sourceIndex<sources.length;sourceIndex++){
   const source=sources[sourceIndex];
   if(!source?.length)continue;
   const stride=source.xyz?3:10,positions=source.xyz||source;
   const count=Math.floor(positions.length/(stride*3));
   if(!count)continue;
   records.push({source,stride,start:nextTriangle,end:nextTriangle+count,remaining:count});
   for(let i=0,j=0;j<count;i+=stride*3,j++){
    const ax=positions[i],bx=positions[i+stride],cx=positions[i+stride*2];
    const az=positions[i+2],bz=positions[i+stride+2],cz=positions[i+stride*2+2];
    const x=Math.floor((ax+bx+cx)/(cellSize*3)),z=Math.floor((az+bz+cz)/(cellSize*3));
    const wide=Math.max(ax,bx,cx)-Math.min(ax,bx,cx)>cellSize||
      Math.max(az,bz,cz)-Math.min(az,bz,cz)>cellSize;
    const key=cellKey(x,z)*2+Number(wide);
    let bin=bins.get(key);
    if(!bin){
     bin={refs:new Uint32Array(Math.min(64,capacity)),length:0};
     staged+=bin.refs.byteLength;
     bins.set(key,bin);
    }
    if(bin.length===bin.refs.length){
     const expanded=new Uint32Array(Math.min(bin.length*2,capacity));
     expanded.set(bin.refs);
     staged+=expanded.byteLength-bin.refs.byteLength;
     bin.refs=expanded;
    }
    bin.refs[bin.length++]=nextTriangle+j;
    if(bin.length===capacity){
     finished.push(bin);
     bins.delete(key);
    }
    if(staged>peak)peak=staged;
   }
   nextTriangle+=count;
   sources[sourceIndex]=null;
   if(yieldBoot&&sourceIndex%4===0)await yieldBoot();
  }
  finished.push(...bins.values());
  bins.clear();
  const page=new Float32Array(pageSize);
  for(let pageIndex=0;pageIndex<finished.length;pageIndex++){
   const bin=finished[pageIndex];
   let sourceIndex=0,record=records[0];
   for(let i=0;i<bin.length;i++){
    const triangle=bin.refs[i];
    while(triangle>=record.end)record=records[++sourceIndex];
    const {source}=record,offset=i*30;
    if(source.xyz){
     const {xyz,ids,attributes}=source;
     let vertex=(triangle-record.start)*3;
     for(let k=0;k<3;k++,vertex++){
      const pos=vertex*3,attr=ids[vertex]*7,out=offset+k*10;
      page[out]=xyz[pos];
      page[out+1]=xyz[pos+1];
      page[out+2]=xyz[pos+2];
      for(let a=0;a<7;a++)page[out+3+a]=attributes[attr+a];
     }
    }else{
     const input=(triangle-record.start)*30;
     for(let k=0;k<30;k++)page[offset+k]=source[input+k];
    }
    if(--record.remaining===0)record.source=null;
   }
   emit(page.subarray(0,bin.length*30));
   finished[pageIndex]=null;
   if(yieldBoot&&pageIndex%4===0)await yieldBoot();
  }
  return {peak:peak+page.byteLength,emitted:finished.length,triangles:nextTriangle};
 }

 let meshKernel=null,houseKernel=null;
 function useMeshKernel(module,stats){
  const {memory,index_mesh,pack_house}=new WebAssembly.Instance(module).exports;
  const start=memory.buffer.byteLength;
  function prepare(src,count,extra=0){
   let slots=1;
   while(slots<count*1.5)slots*=2;
   const required=start+(11*count+slots+extra)*4;
   if(required>memory.buffer.byteLength)memory.grow(Math.ceil((required-memory.buffer.byteLength)/65536));
   const words=new Uint32Array(memory.buffer,start);
   if(src instanceof Float32Array)words.set(new Uint32Array(src.buffer,src.byteOffset,src.length));
   else new Float32Array(memory.buffer,start,src.length).set(src);
   return {words,slots};
  }
  houseKernel=(src,count)=>{
   const {words,slots}=prepare(src,count,7*Math.min(count,65536));
   const used=pack_house(start,count,slots);
   stats.packed=(stats.packed||0)+1;
   const byteLength=count*14+used*28;
   if(!used||byteLength>=src.length*4)return src instanceof Float32Array?src:new Float32Array(src);
   const xyz=new Float32Array(words.slice(0,count*3).buffer);
   const ids=new Uint16Array(memory.buffer,start+count*40,count).slice();
   const attributes=new Float32Array(memory.buffer,start+(count*11+slots)*4,used*7).slice();
   return {xyz,ids,attributes,length:src.length,byteLength};
  };
  meshKernel=(src,count)=>{
   const {words,slots}=prepare(src,count);
   const used=index_mesh(start,count,slots);
   stats.meshes++;
   const byteLength=used*40+count*(used<=65536?2:4);
   if(byteLength>=src.byteLength)return null;
   const ids=words.subarray(src.length,src.length+count);
   return {vertices:new Float32Array(words.slice(0,used*10).buffer),
    indices:used<=65536?new Uint16Array(ids):ids.slice(),byteLength};
  };
 }
 function packHouse(src){
  const n=src.length/10;
  if(houseKernel&&n>=90&&n<=262144&&Number.isInteger(n)){
   try{return houseKernel(src,n);}catch{houseKernel=null;}
  }
  return null;
 }
 function indexMesh(src, allowWideIndices) {
  const stride = 10, count = src.length / stride;
  if (count < 90 || (!allowWideIndices && count > 65535)) return null;
  if(meshKernel&&Number.isInteger(count)&&count<=262144){
   try{return meshKernel(src,count);}catch{meshKernel=null;}
  }
  const bits = new Uint32Array(src.buffer, src.byteOffset, src.length);
  const unique = new Float32Array(src.length);
  const uniqueBits = new Uint32Array(unique.buffer);
  const indices = new Uint32Array(count);
  let tableSize = 1;
  while (tableSize < count * 1.5) tableSize *= 2;
  const heads = new Uint32Array(tableSize), mask = tableSize - 1;
  let used = 0;
  for (let i = 0; i < count; i++) {
   const offset = i * stride;
   let hash = 2166136261;
   for (let k = 0; k < stride; k++) hash = Math.imul(hash ^ bits[offset + k], 16777619);
   let slot = (hash ^ (hash >>> 16)) & mask;
   let index = -1;
   while (heads[slot]) {
    const candidate = heads[slot] - 1;
    const start = candidate * stride;
    let k = 0;
    while (k < stride && uniqueBits[start + k] === bits[offset + k]) k++;
    if (k === stride) {
     index = candidate;
     break;
    }
    slot = (slot + 1) & mask;
   }
   if (index < 0) {
    index = used++;
    heads[slot] = index + 1;
    const start = index * stride;
    for (let k = 0; k < stride; k++) uniqueBits[start + k] = bits[offset + k];
   }
   indices[i] = index;
  }
  const use16 = used <= 65536;
  const byteLength = used * stride * 4 + count * (use16 ? 2 : 4);
  if (byteLength >= src.byteLength || (!use16 && !allowWideIndices)) return null;
  return {
   vertices: unique.subarray(0, used * stride),
   indices: use16 ? new Uint16Array(indices) : indices,
   byteLength
  };
 }

 // Conservative software occlusion. A tile is usable only if an opaque
 // quadrilateral covers all four corners. Testing every tile along a bounding
 // rectangle lets adjoining walls hide an object together without filling gaps.
 function createOcclusionMask(columns,rows){
  const coverage=new Float32Array(columns*rows);
  let matrix,near,covered;
  const gridX=x=>(x+1)*columns*.5,gridY=y=>(y+1)*rows*.5;
  const clamp=(n,min,max)=>Math.max(min,Math.min(n,max));
  function reset(viewProjection,nearPlane){
   matrix=viewProjection;near=nearPlane;covered=0;
   coverage.fill(Infinity);
  }
  function stamp(corners){
   const points=[];
   let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,depth=-Infinity;
   for(const [x,y,z] of corners){
    const w=matrix[3]*x+matrix[7]*y+matrix[11]*z+matrix[15];
    if(w<=near)return;
    const u=gridX((matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])/w);
    const v=gridY((matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])/w);
    points.push([u,v]);
    minX=Math.min(u,minX);maxX=Math.max(u,maxX);
    minY=Math.min(v,minY);maxY=Math.max(v,maxY);depth=Math.max(depth,w);
   }
   depth+=.07;
   const x0=Math.max(0,Math.ceil(minX)),x1=Math.min(columns,Math.floor(maxX));
   const y0=Math.max(0,Math.ceil(minY)),y1=Math.min(rows,Math.floor(maxY));
   if(x0>=x1||y0>=y1)return;
   const [p,q,r]=points;
   const sign=Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));
   if(!sign)return;
   const edges=points.map(([u,v],i)=>{
    const next=points[(i+1)%4],a=(v-next[1])*sign,b=(next[0]-u)*sign;
    // Minimum signed distance at any point of a one-by-one tile.
    return [a,b,-a*u-b*v+Math.min(0,a)+Math.min(0,b)];
   });
   for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
    const k=y*columns+x;
    if(depth>=coverage[k])continue;
    if(edges.some(([a,b,c])=>a*x+b*y+c<=1e-5))continue;
    if(!Number.isFinite(coverage[k]))covered++;
    coverage[k]=depth;
   }
  }
  function hides({a,b}){
   if(!covered)return false;
   let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,depth=Infinity;
   for(let i=0;i<8;i++){
    const x=i&1?b[0]:a[0],y=i&2?b[1]:a[1],z=i&4?b[2]:a[2];
    const w=matrix[3]*x+matrix[7]*y+matrix[11]*z+matrix[15];
    if(w<=near)return false;
    const u=gridX((matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])/w);
    const v=gridY((matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])/w);
    minX=Math.min(u,minX);maxX=Math.max(u,maxX);
    minY=Math.min(v,minY);maxY=Math.max(v,maxY);depth=Math.min(depth,w);
   }
   if(maxX<0||maxY<0||minX>=columns||minY>=rows)return false;
   const x0=clamp(Math.floor(minX),0,columns-1),x1=clamp(Math.floor(maxX),0,columns-1);
   const y0=clamp(Math.floor(minY),0,rows-1),y1=clamp(Math.floor(maxY),0,rows-1);
   if((x1-x0+1)*(y1-y0+1)>covered)return false;
   for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)if(coverage[y*columns+x]>=depth)return false;
   return true;
  }
  return {reset,stamp,hides,fullyCovered:()=>covered===coverage.length};
 }

 function streetBatch({memory,visible},items){
  const n=items.length, size=24+6*n;
  const offset=65536*memory.grow(Math.ceil((size*8+n*4)/65536));
  const data=new Float64Array(memory.buffer,offset,size);
  const ids=new Uint32Array(memory.buffer,offset+size*8,n);
  items.forEach(({bounds:{a,b}},i)=>{
   data.set(a,24+i*6);
   data.set(b,27+i*6);
  });
  return (planes,x,z,radius2,visit)=>{
   for(let i=0;i<6;i++)data.set(planes[i],4*i);
   const count=visible(offset,n,x,z,radius2);
   for(let i=0;i<count;i++)visit(items[ids[i]]);
  };
 }
 function createVisibilityTree(items){
  const leaves=items.map((item,order)=>({item,order,bounds:item.bounds}));
  function build(list){
   const a=[Infinity,Infinity,Infinity],b=[-Infinity,-Infinity,-Infinity];
   for(const leaf of list)for(let axis=0;axis<3;axis++){
    a[axis]=Math.min(a[axis],leaf.bounds.a[axis]);
    b[axis]=Math.max(b[axis],leaf.bounds.b[axis]);
   }
   const bounds={a,b};
   if(list.length<=8)return {bounds,list};
   const axis=b[0]-a[0]>=b[2]-a[2]?0:2;
   list.sort((p,q)=>(p.bounds.a[axis]+p.bounds.b[axis])-(q.bounds.a[axis]+q.bounds.b[axis]));
   const middle=list.length>>1;
   return {bounds,left:build(list.slice(0,middle)),right:build(list.slice(middle))};
  }
  const root=leaves.length?build(leaves):null;
  const found=[];
  return (visible,visit)=>{
   found.length=0;
   function scan(node){
    if(!visible(node.bounds))return;
    if(node.list){
     for(const leaf of node.list)if(visible(leaf.bounds))found.push(leaf);
     return;
    }
    scan(node.left);scan(node.right);
   }
   if(root)scan(root);
   // Reorder the leaves to match the original submission at equal depths.
   found.sort((a,b)=>a.order-b.order);
   for(const leaf of found)visit(leaf.item);
  };
 }

 function screenCopyRect({a,b},m,width,height){
  let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
  for(let i=0;i<8;i++){
   const x=i&1?b[0]:a[0],y=i&2?b[1]:a[1],z=i&4?b[2]:a[2];
   const w=m[3]*x+m[7]*y+m[11]*z+m[15];
   if(w<=.01)return {x:0,y:0,width,height};
   const u=((m[0]*x+m[4]*y+m[8]*z+m[12])/w+1)*width*.5;
   const v=((m[1]*x+m[5]*y+m[9]*z+m[13])/w+1)*height*.5;
   left=Math.min(left,u);right=Math.max(right,u);
   bottom=Math.min(bottom,v);top=Math.max(top,v);
  }
  // Refraction shifts samples by at most 1.21% on either axis. The extra
  // pixels cover bilinear filtering and rounding at the edge of the pool.
  const padX=Math.ceil(width*.015)+4,padY=Math.ceil(height*.015)+4;
  const x=Math.max(0,Math.floor(left)-padX),y=Math.max(0,Math.floor(bottom)-padY);
  const r=Math.min(width,Math.ceil(right)+padX),t=Math.min(height,Math.ceil(top)+padY);
  return {x,y,width:Math.max(0,r-x),height:Math.max(0,t-y)};
 }

 // Change resolution at most once per sample window. Fast decreases make
 // pixel-bound scenes playable, and slower increases avoid visible oscillation.
 function createResolutionGovernor(target=30){
  // Use discrete distance bands to keep visibility caches stable between changes.
  const range=[1,.92,.82,.72,.63,.55,.5];
  const levels=[1,.90,.80,.70,.60,.50,.42];
  const frameBudget=1000/target;
  let level=0,samples=0,total=0,goodWindows=0,lastFrame=0;
  function reset(){
   samples=0;total=0;goodWindows=0;lastFrame=0;
  }
  return {
   get scale(){return levels[level];},
   get range(){return range[level];},
   // A slow frame must not grant the next simulation slice the entire budget.
   // Allow extra time for a pending tick so the queue can drain.
   residentBudget(dt,pending){
    const cap=frameBudget*(pending ? .42 : .30);
    // A long frame leaves time while the GPU draws; use a share of it to keep people moving.
    return Math.max(4,Math.min(dt*240,Math.max(cap,Math.min(16,dt*(pending?210:150)))));
   },
   reset,
   sample(now){
    const delta=now-lastFrame;
    const wasRunning=lastFrame!==0;
    lastFrame=now;
    if(!wasRunning||delta<=0||delta>1000)return false;
    samples++;
    total+=delta;
    if(total<600||samples<4)return false;
    const average=total/samples;
    total=0;samples=0;
    const previous=level;
    if(average>frameBudget*1.12){
     goodWindows=0;
     level=Math.min(levels.length-1,level+(average>frameBudget*1.65?2:1));
    }else if(average<frameBudget*.87){
     if(++goodWindows>=3){
      level=Math.max(0,level-1);
      goodWindows=0;
     }
    }else goodWindows=0;
    return previous!==level;
   }
  };
 }

 // Tablet scenery can be uploaded directly on first use. Do the hashing
 // once during boot, while the source page is still in the staging buffer.
 // XYZ and material IDs remain float32. Normals and colours use normalized
 // bytes, padded to four bytes for aligned reads. Out-of-range materials
 // stay on the original float path.
 function compileScenery(src,wide,lossless=false){
  const indexed=indexMesh(src,wide);
  if(!indexed)return null;
  const {vertices,indices}=indexed;
  const count=vertices.length/10;
  if(lossless){
   for(let j=0;j<vertices.length;j+=10){
    for(let k=0;k<3;k++){
     const n=vertices[j+k+3],c=vertices[j+k+6];
     if(Math.fround(Math.round(n*127)/127)!==n||Math.fround(Math.round(c*255)/255)!==c||
        Math.abs(n)>1||c<0||c>1)return indexed;
    }
   }
  }
  const data=new ArrayBuffer(count*24);
  const bytes=new Uint8Array(data),signed=new Int8Array(data),floats=new Float32Array(data);
  for(let i=0;i<count;i++){
   const j=i*10,b=i*24,k=i*6;
   for(let c=0;c<3;c++){
    const n=vertices[j+c+3],color=vertices[j+c+6];
    if(Math.abs(n)>1.00001||color<0||color>1)return null;
    floats[k+c]=vertices[j+c];
    signed[b+12+c]=Math.round(n*127);
    bytes[b+16+c]=Math.round(color*255);
   }
   floats[k+5]=vertices[j+9];
  }
  return {compact:true,vertices:bytes,indices,byteLength:data.byteLength+indices.byteLength};
 }

 function createWebGLMeshStore(gl,hasContext,locations){
  const indexExtension=hasContext?gl.getExtension('OES_element_index_uint'):null;
  // Multi-draw varied across drivers in testing. Keep the measured
  // ordinary draw path as default and allow explicit comparison.
  const multi=hasContext&&typeof location!=='undefined'&&new URLSearchParams(location.search).get('multi')==='1'
   ?gl.getExtension('WEBGL_multi_draw'):null;
  const vaoExtension=hasContext?gl.getExtension('OES_vertex_array_object'):null;
  const indices=new WeakMap(),vaos=new WeakMap();
  const attributes=[['aPos',3,0],['aNormal',3,12],['aColor',3,24],['aGlow',1,36]];
  const audit={originalVertices:0,uniqueVertices:0,indexedMeshes:0,bytesSaved:0,drawCalls:0,submittedVertices:0};
  const compactLayout=[['aPos',3,0,gl.FLOAT],['aNormal',3,12,gl.BYTE],['aColor',3,16,gl.UNSIGNED_BYTE],['aGlow',1,20,gl.FLOAT]];
  let dynamicVertices=new Float32Array(0),elementOffsets=new Int32Array(0);

  function uploadDynamic(buffer,vertices){
   if(!hasContext)return;
   if(dynamicVertices.length<vertices.length){
    dynamicVertices=new Float32Array(Math.max(vertices.length,dynamicVertices.length*2,4096));
   }
   dynamicVertices.set(vertices);
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   gl.bufferData(gl.ARRAY_BUFFER,dynamicVertices.subarray(0,vertices.length),gl.DYNAMIC_DRAW);
  }

  function uploadStatic(data,compiled){
   const buffer=gl.createBuffer();
   if(!hasContext)return buffer;
   const source=compiled?.vertices??(data instanceof Float32Array?data:new Float32Array(data));
   const mesh=compiled===undefined?indexMesh(source,!!indexExtension):compiled;
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
   gl.bufferData(gl.ARRAY_BUFFER,mesh?.vertices||source,gl.STATIC_DRAW);
   if(!mesh)return buffer;
   const index=mesh.indices,ib=gl.createBuffer();
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);
   gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,index,gl.STATIC_DRAW);
   gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
   indices.set(buffer,{ib,compact:!!mesh.compact,n:index.length,type:index instanceof Uint16Array?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT});
   audit.originalVertices+=index.length;
   audit.uniqueVertices+=mesh.vertices.byteLength/(mesh.compact?24:40);
   audit.indexedMeshes++;
   audit.bytesSaved+=index.length*40-mesh.byteLength;
   return buffer;
  }

  function deleteStaticBuffer(buffer){
   if(!buffer)return;
   const index=indices.get(buffer),vao=vaos.get(buffer);
   if(vao)vaoExtension.deleteVertexArrayOES(vao);
   if(index)gl.deleteBuffer(index.ib);
   gl.deleteBuffer(buffer);
   vaos.delete(buffer);
   indices.delete(buffer);
  }

  function draw(buffer,count,ranges=null){
   if(!count||!buffer||!hasContext)return;
   const index=indices.get(buffer);
   const vao=vaos.get(buffer);
   if(vao)vaoExtension.bindVertexArrayOES(vao);
   else{
    if(vaoExtension){
     const handle=vaoExtension.createVertexArrayOES();
     if(handle){
      vaoExtension.bindVertexArrayOES(handle);
      vaos.set(buffer,handle);
     }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    for(const [name,size,offset,type=gl.FLOAT] of index?.compact?compactLayout:attributes){
     const location=locations[name];
     if(location<0)continue;
     gl.enableVertexAttribArray(location);
     gl.vertexAttribPointer(location,size,type,type!==gl.FLOAT,index?.compact?24:40,offset);
    }
    if(index)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index.ib);
   }
   if(ranges){
    const {starts,counts,length}=ranges;
    // A range may be cached by a stationary view. Do not mutate
    // vertex offsets; only indexed draws need byte offsets.
    const bytes=index?.type===gl.UNSIGNED_SHORT?2:4;
    if(multi&&length>1){
     if(index){
      if(elementOffsets.length<length)elementOffsets=new Int32Array(Math.max(length,elementOffsets.length*2));
      for(let i=0;i<length;i++)elementOffsets[i]=starts[i]*bytes;
      multi.multiDrawElementsWEBGL(gl.TRIANGLES,counts,0,index.type,elementOffsets,0,length);
     }else multi.multiDrawArraysWEBGL(gl.TRIANGLES,starts,0,counts,0,length);
    }else{
     for(let i=0;i<length;i++){
      if(index)gl.drawElements(gl.TRIANGLES,counts[i],index.type,starts[i]*bytes);
      else gl.drawArrays(gl.TRIANGLES,starts[i],counts[i]);
     }
     audit.drawCalls+=length-1;
    }
   }else if(index)gl.drawElements(gl.TRIANGLES,Math.min(index.n,count/10),index.type,0);
   else gl.drawArrays(gl.TRIANGLES,0,count/10);
   if(vaoExtension)vaoExtension.bindVertexArrayOES(null);
   if(index&&!vaos.has(buffer))gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
   audit.drawCalls++;
   audit.submittedVertices+=count/10;
  }

  return {indexExtension,vaoExtension,indices,audit,uploadDynamic,uploadStatic,deleteStaticBuffer,draw};
 }

 return Object.freeze({ version: '1.0', indexRectangles, createCollisionIndex, createBootScheduler, createFramePacer, sampleWalk, orderResidents, createResidentScheduler, createGridRouter, compileStreetPages, useMeshKernel, packHouse, indexMesh, compileScenery, createOcclusionMask, streetBatch, createVisibilityTree, screenCopyRect, createResolutionGovernor, createWebGLMeshStore });
})();
