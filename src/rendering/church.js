function createModertonChurch(dependencies){
const {base,buildings,colliders,places,roomObjects,rgb,box,quad,tri,norm,emitBuildingWindow,registerDoor,modertonLathe,panel,hidePanel,$}=dependencies;
function buildModertonChurch(){
 const x=147.5,z=22.5,w=21,d=24,hw=w/2,hd=d/2,y=base,front=1,H=7.4,th=.32;
 const mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[];
 const level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'church',name:'Церковь · органный зал',church:true,levels:1,floors:[level],entryZ:z+hd};
 const C=Object.fromEntries(Object.entries({stone:'e0d9cb',inside:'f2ede1',oak:'986b42',lightOak:'c29b70',dark:'36434b',roof:'4e5960',bronze:'bc9461',silver:'bac6ca',floor:'d6c9b5',white:'f5f1e8',black:'262d32',glass:'a6c5d4',blue:'668da5',gold:'d6ba78',red:'875d53',green:'789489'}).map(([k,v])=>[k,rgb(v)]));
 buildings.push(b);colliders.push({x,z,w:hw,d:hd,building:b});
 const place={x,z:b.entryZ+1.2,type:'church',name:b.name,front,building:b,description:'Современная европейская церковь с трубным органом.'};b.place=place;places.push(place);
 rooms.push({name:'Церковный зал',x,z,w:hw-.2,d:hd-.2,f:0,furniture:[]});
 const q=(a,h,c,W,T,D,col,solid=false,kind='detail',glow=0)=>{
  if(![a,h,c,W,T,D,...col].every(Number.isFinite)||Math.min(W,T,D)<=0)throw Error('Church invalid geometry');
  box(x+a,y+h,z+c,W,T,D,col,glow,mesh);
  if(solid||kind==='wall'){const o={x:x+a,y:y+h,z:z+c,w:W/2,h:T/2,d:D/2,kind};level.opaqueBoxes.push(o);if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({...o,color:'#aa9580',kind});}}
 };
 const P=(a,h,c)=>[x+a,y+h,z+c];
 const face=(points,n,col,glow=0)=>quad(...points.map(p=>P(...p)),n,col,glow,mesh);
 const roofTri=(a,b,c,n,col)=>tri(P(...a),P(...b),P(...c),n,col,0,mesh);
 const obj=(name,a,c,actions,description,extra={})=>{const o={name,x:x+a,z:z+c,building:b,f:0,actions,description,...extra};objects.push(o);roomObjects.push(o);return o;};
 function wallPiece(axis,fixed,a,c,lo,hi,sign){
  if(c-a<.001||hi-lo<.001)return;
  const mid=(a+c)/2,h=(lo+hi)/2,solid=lo<1.85&&hi>.08;
  if(axis==='x')q(mid,h,fixed,c-a,hi-lo,th,C.stone,solid,'wall',.125);
  else q(fixed,h,mid,th,hi-lo,c-a,C.stone,solid,'wall',.125);
  const k=fixed-sign*(th/2+.003),pt=(u,h)=>axis==='x'?[u,h,k]:[k,h,u],n=axis==='x'?[0,0,-sign]:[-sign,0,0];
  face([pt(a,lo),pt(c,lo),pt(c,hi),pt(a,hi)],n,C.inside,.18);
 }
 // Foundation and a flush stone floor.
 q(0,-.12,0,w,.24,d,C.stone);q(0,.022,0,w-.30,.044,d-.30,C.floor,false,'finish',.20);
 // Each lateral opening is cut in the masonry before inserting the fitted glazing.
 for(const side of [-1,1]){
  let cursor=-hd+.16;
  for(const c of [-8.3,-4.15,0,4.15,8.3]){
   const a=c-.98,k=c+.98,lo=.95,hi=5.95;
   wallPiece('z',side*hw,cursor,a,0,H,side);
   wallPiece('z',side*hw,a,k,0,lo,side);
   wallPiece('z',side*hw,a,k,hi,H,side);
   emitBuildingWindow(level,'z',side,x+side*hw,z,y,a,k,lo,hi,th,.075,C.dark,C.stone,C.glass,false);
   for(const [n,col] of [[0,C.blue],[1,C.gold],[2,C.green]])for(const s of [-1,1]){
    const top=lo+.70+n*1.53,at=side*(hw-.012);
    const a0=c+s*.48-.32,a1=c+s*.48+.32;
    face([[at,top,a0],[at,top,a1],[at,top+.55,a1],[at,top+.55,a0]],[-side,0,0],col,.15);
   }
   // Horizontal bronze glazing rails.
   for(const h of [2.6,4.25])q(side*hw,h,c,.12,.048,1.83,C.bronze);
   cursor=k;
  }
  wallPiece('z',side*hw,cursor,hd-.16,0,H,side);
  // Deep pilasters align with masonry piers, not windows.
  for(const c of [-10.3,-6.23,-2.075,2.075,6.23,10.3]){
   q(side*(hw-.24),3.68,c,.20,7.25,.24,C.inside);
   q(side*(hw-.28),.19,c,.31,.29,.35,C.stone);
  }
 }
 // Rear sanctuary wall; front entrance with a genuine 2.4 metre opening.
 wallPiece('x',-hd,-hw-.16,hw+.16,0,H,-1);
 wallPiece('x',hd,-hw-.16,-1.3,0,H,1);wallPiece('x',hd,1.3,hw+.16,0,H,1);
 wallPiece('x',hd,-1.3,1.3,2.67,H,1);
 for(const a of [-1,1])q(a*1.245,1.31,hd,.11,2.62,.40,C.oak,true,'wall');
 q(0,2.625,hd,2.6,.09,.40,C.oak);q(0,.041,hd,2.35,.006,.38,C.bronze);
 const door=registerDoor(b,level,'x',x,z+hd,2.38,'Вход · Церковь',true);door.panelBottom=.046;door.panelTop=2.58;
 // Simple contemporary pitched roof, closed gables and structural ceiling ribs.
 const ridge=9.35,ew=hw+.45,ed=hd+.44;
 for(const s of [-1,1]){
  const nn=norm([s*(ridge-H),ew,0]);
  face([[0,ridge,-ed],[s*ew,H,-ed],[s*ew,H,ed],[0,ridge,ed]],nn,C.roof);
  face([[0,ridge-.14,-ed],[0,ridge-.14,ed],[s*ew,H-.14,ed],[s*ew,H-.14,-ed]],nn.map(v=>-v),C.inside);
  face([[s*ew,H-.14,-ed],[s*ew,H-.14,ed],[s*ew,H,ed],[s*ew,H,-ed]],[s,0,0],C.roof);
  for(const t of [-1,1])face([[0,ridge-.14,t*ed],[s*ew,H-.14,t*ed],[s*ew,H,t*ed],[0,ridge,t*ed]],[0,0,t],C.roof);
 }
 for(const s of [-1,1])roofTri([-hw,H,s*hd],[hw,H,s*hd],[0,ridge-.13,s*hd],[0,0,s],C.stone);
 q(0,ridge+.012,0,.17,.08,d+.88,C.roof);
 for(const c of [-9,-4.5,0,4.5,9])for(const s of [-1,1]){
  const a=s*hw*.5,angle=s*Math.atan2(H-ridge,hw);
  // Roof ribs follow the underside in the XY plane.
  const A=[0,ridge-.27,c],B=[s*(hw-.18),H-.22,c],t=.12;
  face([[A[0],A[1]-t,c-.10],[B[0],B[1]-t,c-.10],[B[0],B[1]-t,c+.10],[A[0],A[1]-t,c+.10]],[0,-1,0],C.lightOak);
  for(const k of [-1,1])face([[A[0],A[1]-t,c+k*.1],[A[0],A[1],c+k*.1],[B[0],B[1],c+k*.1],[B[0],B[1]-t,c+k*.1]],[0,0,k],C.oak);
 }
 // A restrained cross on the front gable, stone portal and weather canopy.
 q(0,8.32,hd+.17,.17,1.35,.16,C.bronze);q(0,8.55,hd+.18,.82,.17,.16,C.bronze);
 q(0,3.15,hd+.38,4.0,.15,.92,C.roof);
 for(const a of [-1,1])q(a*1.72,1.50,hd+.11,.25,3,.28,C.stone);
 level.shellEnd=mesh.length;
 // Central aisle, eight rows of oak pews on both sides.
 const pewW=6.5,pewD=.78;
 for(let i=0;i<8;i++)for(const s of [-1,1]){
  const a=s*4.65,c=8.0-i*1.48;
  q(a,.48,c,pewW,.095,.49,C.lightOak);
  q(a,.86,c+.25,pewW,.50,.10,C.oak);
  q(a,1.125,c+.25,pewW,.075,.13,C.lightOak);
  for(const u of [-pewW/2+.11,0,pewW/2-.11]){
   q(a+u,.255,c,.13,.42,.58,C.oak);
   q(a+u,.67,c+.18,.13,.94,.14,C.oak);
  }
  q(a,.32,c+.29,pewW-.25,.075,.13,C.oak);
  const o={x:x+a,z:z+c,w:pewW/2,d:pewD/2};
  solids.push(o);shapes.push({...o,color:'#99744d',kind:'furniture'});
 }
 // Sanctuary furniture is at floor level so the navigation mesh needs no special stairs.
 q(0,.022,-9.25,9.1,.045,4.5,C.white,false,'finish',.20);
 q(0,.52,-8.6,2.20,.95,.82,C.stone,true,'furniture');
 q(0,1.025,-8.6,2.48,.10,1.02,C.white);
 q(0,1.085,-8.6,1.25,.014,.51,C.red);
 q(0,3.33,-hd+.33,.19,2.25,.14,C.oak);q(0,3.66,-hd+.34,1.40,.19,.14,C.oak);
 q(-3.45,.55,-7.4,.48,1.01,.48,C.oak,true,'furniture');q(-3.45,1.12,-7.4,.79,.15,.59,C.lightOak);
 // Independent pipe organ at the rear wall's right side. Every pipe is round and individually sized.
 const ox=6.65,oz=-9.8;
 q(ox,2.20,oz,5.9,4.4,.75,C.oak,true,'furniture');
 q(ox,1.02,oz+.67,2.14,1.96,.78,C.oak,true,'furniture');
 q(ox,.92,oz+1.09,2.30,.10,.61,C.lightOak);
 q(ox,1.18,oz+1.01,2.10,.09,.52,C.dark);
 const lathe=(a,h,c,rings,col,N=12)=>modertonLathe(P,(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,0,mesh):tri(a,b,c,n,col,0,mesh),a,h,c,rings,col,N);
 for(let i=0;i<31;i++){
  const u=(i-15)*.174,L=1.25+2.15*(1-Math.abs(i-15)/16),R=.058+.025*(1-Math.abs(i-15)/16);
  lathe(ox+u,1.53,oz+.47,[[0,R*.60],[.18,R*.60],[.24,R],[L,R]],C.silver,12);
  q(ox+u,1.92,oz+.47+R,.052,.115,.013,C.dark);
 }
 for(const s of [-1,1])for(let i=0;i<4;i++){
  const a=ox+s*(2.26+i*.18),L=3.20+i*.23;
  lathe(a,1.34,oz+.48,[[0,.052],[.21,.052],[.30,.081],[L,.081]],C.silver,14);
 }
 for(const a of [-1,1])q(ox+a*2.88,2.8,oz+.46,.12,5.6,.20,C.lightOak);
 q(ox,5.62,oz+.20,5.94,.17,.98,C.lightOak);
 // Two manuals: keys rest on non-coplanar keyboard trays.
 for(let row=0;row<2;row++){
  const h=1.03+row*.19,c=oz+1.36-row*.20;
  q(ox,h-.048,c,1.84,.07,.36,C.black);
  for(let i=0;i<35;i++)q(ox+(i-17)*.049,h,c,.045,.032,.30,C.white);
  for(let i=0;i<34;i++)if(![2,6].includes(i%7))q(ox+(i-16.5)*.049,h+.033,c-.064,.026,.038,.18,C.black);
 }
 for(const s of [-1,1])for(let i=0;i<6;i++)for(let j=0;j<2;j++)lathe(ox+s*(.99+j*.12),1.28+i*.10,oz+1.09,[[0,.019],[.027,.019]],C.white,8);
 for(let i=0;i<16;i++)q(ox+(i-7.5)*.105,.115,oz+1.57,.071,.06,.68,i%3?C.lightOak:C.dark);
 q(ox,.54,oz+2.02,1.28,.12,.46,C.oak,true,'furniture');
 for(const s of [-1,1])q(ox+s*.49,.28,oz+2.02,.10,.49,.36,C.oak);
 // Warm hanging luminaires and visible suspended cables.
 for(const c of [-6,-2,2,6])for(const a of [-4.8,4.8]){
  q(a,6.60,c,.026,1.22,.026,C.dark);
  lathe(a,5.96,c,[[0,.25],[.045,.34],[.10,.34],[.16,.27]],C.bronze,16);
  q(a,5.94,c,.47,.045,.47,C.white,false,'detail',1.15);
 }
 obj('Трубный орган',ox,oz+2.75,[['Играть на органе',0,0,{}]],'Два мануала, педальная клавиатура и регистры.',{organ:true});
 obj('Церковная скамья',0,5.6,[['Посидеть в тишине',0,15,{mood:12,energy:4}]],'Тихий зал с деревянными скамьями.');
 level.shellTail=mesh.length;
 return b;
}
function modertonOrganPanel(o){
 panel('<div class="brand">ОРГАННЫЙ ЗАЛ</div><h2>Трубный орган</h2><p>Выберите регистр и нажимайте клавиши. Можно играть мышью или клавиатурой.</p><div id="organStops"></div><div id="organKeys" style="display:flex;flex-wrap:wrap;gap:3px;margin:14px 0"></div><button id="organClose">Закрыть</button>');
 let ctx=null,stop='principal';const voices=new Map(),names=['До','До♯','Ре','Ре♯','Ми','Фа','Фа♯','Соль','Соль♯','Ля','Ля♯','Си','До'],keys='awsedftgyhujk';
 const release=i=>{const v=voices.get(i);if(!v)return;voices.delete(i);const t=ctx.currentTime;v.g.gain.cancelScheduledValues(t);v.g.gain.setTargetAtTime(.0001,t,.07);for(const osc of v.osc)osc.stop(t+.38);};
 const play=i=>{if(voices.has(i)||i<0||i>12)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;if(!ctx)ctx=new AC();if(ctx.state==='suspended')ctx.resume().catch(()=>{});const t=ctx.currentTime,f=261.625565*Math.pow(2,i/12),gain=ctx.createGain(),osc=[];gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(.065,t+.075);gain.connect(ctx.destination);const partials=stop==='flute'?[1,.12,.035]:stop==='reed'?[1,.55,.35,.22,.12]:[1,.40,.16,.09];partials.forEach((a,j)=>{const w=ctx.createOscillator(),k=ctx.createGain();w.type='sine';w.frequency.value=f*(j+1);k.gain.value=a/partials.reduce((s,v)=>s+v,0);w.connect(k);k.connect(gain);w.start(t);osc.push(w);});voices.set(i,{g:gain,osc});};
 for(const [id,label] of [['principal','Принципал 8′'],['flute','Флейта 8′'],['reed','Тромпет 8′']]){const b=document.createElement('button');b.textContent=label;b.style.marginRight='4px';b.onclick=()=>{stop=id;for(const c of document.querySelectorAll('#organStops button'))c.style.opacity=c===b?'1':'.65';};$('organStops').appendChild(b);}
 const buttons=[];names.forEach((name,i)=>{const b=document.createElement('button');b.textContent=name;b.style.cssText='min-width:36px;flex:1;padding:10px 5px;touch-action:none;'+(name.includes('♯')?'background:#25313b;color:#fff':'background:#eee8dc;color:#222');b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);play(i);};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>release(i);$('organKeys').appendChild(b);buttons.push(b);});
 const down=e=>{if(!$('organKeys')){cleanup();return;}const i=keys.indexOf(e.key.toLowerCase());if(i>=0){e.preventDefault();e.stopImmediatePropagation();play(i);}},up=e=>{const i=keys.indexOf(e.key.toLowerCase());if(i>=0)release(i);};
 function cleanup(){for(const i of [...voices.keys()])release(i);window.removeEventListener('keydown',down,true);window.removeEventListener('keyup',up,true);window.removeEventListener('blur',blur);observer.disconnect();if(ctx){const old=ctx;setTimeout(()=>old.close().catch(()=>{}),500);ctx=null;}}
 const blur=()=>{for(const i of [...voices.keys()])release(i);};const observer=new MutationObserver(()=>{if(!$('organKeys'))cleanup();});observer.observe(document.body,{childList:true,subtree:true});window.addEventListener('keydown',down,true);window.addEventListener('keyup',up,true);window.addEventListener('blur',blur);$('organClose').onclick=()=>{cleanup();hidePanel();};
}

return {buildModertonChurch,modertonOrganPanel};
}
