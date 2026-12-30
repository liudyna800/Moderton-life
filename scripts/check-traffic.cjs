// Runs the actual deterministic traffic controller and complete city road graph
// without WebGL. Only external game services are replaced by test doubles.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = process.argv[2] || path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, 'src', file), 'utf8');
const world = read('game/01-engine-and-world-primitives.js.part');
const navigation = read('game/07-navigation-and-resident-spawn.js.part');
const traffic = read('game/14-traffic-simulation.js.part');
const extract = (source, start, end) => {
  const from = source.indexOf(start), to = source.indexOf(end, from + start.length);
  if (from < 0 || to < 0) throw new Error('Missing production source section: ' + start);
  return source.slice(from, to);
};
const context = vm.createContext({ console });
vm.runInContext([
  read('engine/moderton-engine.js'),
  extract(world, 'let seed=923;', 'function tri('),
  extract(world, 'const civicRoadRects=', 'function cityBounds('),
  ...['mcdRoad', 'auroraRoad'].map((name) => {
    const layout = read('game/04-commercial-buildings-and-city-layout.js.part');
    return extract(layout, 'const ' + name + '=', 'roadRect(');
  }),
  extract(navigation, 'const roadSurfaceIndex=', 'const suburbAllCrossings='),
  traffic,
  `
const player={x:500,z:500,floor:0},npcs=[],weather={rain:0};
const mcdonalds={x:112.5,z:67.5,business:{close:1260}};
const trafficAudit={routeChoices:0,parking:0,redStops:0,pedestrianStops:0,blockedExits:0,turns:0,straight:0};
const minutes=900;let restaurantOpen=true;
const publicHours=()=>restaurantOpen,buildingAt=()=>null;
const mcdServer=()=>true,blocked=()=>false,stationFree=()=>true;
const planCitizen=(actor,task)=>task.point.service===0?null:[task.point];
function safeCitizenNumber(value,fallback,min,max){return Number.isFinite(value)?clamp(value,min,max):fallback;}
function rebuildCrowd(){}
const failures=[];
function check(pass,label,count){console.log((pass?'PASS':'FAIL')+' '+label+' ('+count+')');if(!pass)failures.push(label);}
let badLights=0;
for(const n of trafficNodes){
 for(let clock=0;clock<48;clock+=.25){
  trafficClock=clock;const state=trafficScheduledSignal(n);
  const max=state.axis==='ped'?24:state.color==='green'?7:state.color==='yellow'?2:4;
  if(!(state.left>0&&state.left<=max+1e-8))badLights++;
 }
}
check(badLights===0,'legal signal countdown at all full-cycle phases',badLights);
trafficClock=0;
const junction=trafficNodes.find(n=>n.out.length>=3&&n.offset===0);
if(!junction)throw new Error('Missing signal fixture');
junction.pedOccupied=true;
check(trafficSignal(junction).color==='red','occupied junction holds vehicular red',junction.id);
junction.pedOccupied=false;
let invalidRoutes=0;
for(const edge of trafficEdges){
 const c={id:0,edge,s:edge.len,slot:trafficParking[0],plan:[],rng:3};
 trafficChoose(c);
 let previous=edge,bad=false;
 for(const next of c.plan){
  if(!trafficTurns.has(previous.id+':'+next.id)){bad=true;break;}
  previous=next;
 }
 if(bad||!c.plan.length||previous!==parkingEdge)invalidRoutes++;
}
check(invalidRoutes===0,'legal directed routes into parking from every inbound lane',invalidRoutes+'/'+trafficEdges.length);
function checkEnvelope(curve,surface,w,l,substeps=1){
 let outside=0;
 for(let i=0;i<curve.pts.length;i++){
  const a=curve.pts[i],b=curve.pts[i+1];
  for(let j=0;j<(b?substeps:1);j++){
   const p=j===0?a:trafficSample(curve,a.s+(b.s-a.s)*j/substeps),co=Math.cos(p.yaw),si=Math.sin(p.yaw);
   for(const x of [-w,w])for(const z of [-l,l]){
    if(!surface(p.x+x*co+z*si,p.z-x*si+z*co))outside++;
   }
  }
 }
 return outside;
}
let curb=0,wheels=0;
const parkingSurface=(x,z)=>onRoad(x,z)||trafficBay(x,z);
for(const slot of trafficParking)for(const leaving of [false,true]){
 const curve=trafficParkCurve({slot},leaving);
 curb+=checkEnvelope(curve,parkingSurface,1.01,2.25);
 wheels+=checkEnvelope(curve,parkingSurface,.72,1.33);
}
check(curb===0&&wheels===0,'all four parking sweeps avoid raised curbs by wheel and hull',wheels+' wheels, '+curb+' hull corners');
let street=0;for(const c of trafficTurns.values())street+=checkEnvelope(c,onRoad,1.01,2.25);
check(street===0,'turning envelopes remain on the road',trafficTurns.size);
let c=cars[0];trafficClock=20;trafficReserveParking(c);
const saved=trafficSnapshot();
restoreTraffic(saved);const slot=c.slot;
trafficClock=300;advanceCar(c,.05);
check(Boolean(slot)&&!c.slot&&slot.owner===null,'expired parking reservation releases restored slot',slot?.id);
trafficClock=20;c.nextMeal=0;trafficReserveParking(c);const closing=c.slot;restaurantOpen=false;advanceCar(c,.05);
check(Boolean(closing)&&!c.slot&&closing.owner===null,'restaurant closure releases remote reservation',closing?.id);
restaurantOpen=true;const guest={x:mcdonalds.x,z:mcdonalds.z};
check(trafficGuestPlan(guest,'order')&&guest.task.point.service===1,'unreachable staffed counter falls back to next staffed counter',guest.task?.point.service);
restoreTraffic(initialTraffic);restaurantOpen=false;
let overlaps=0,offRoad=0;
const minimumMotion=new Set();
for(let t=0;t<3600;t++){
 trafficUpdate(.1);
 if(t%10)continue;
 const poses=cars.map(trafficCarPose);
 for(let i=0;i<poses.length;i++){
  const p=poses[i];if(cars[i].actualSpeed>.25)minimumMotion.add(i);
  if(!onRoad(p.x,p.z))offRoad++;
  for(let j=i+1;j<poses.length;j++)if(trafficBodiesOverlap(p,poses[j]))overlaps++;
 }
}
check(cars.length===100&&minimumMotion.size===100&&!overlaps&&!offRoad,
 'six minutes of simulated traffic: all vehicles move without sampled overlaps or off-road poses',
 minimumMotion.size+' cars, '+overlaps+' overlaps, '+offRoad+' off-road');
if(failures.length)throw new Error(failures.length+' traffic regression(s) failed: '+failures.join('; '));
`,
].join('\n'), context, {filename:'traffic-regression-fixture',timeout:60000});
