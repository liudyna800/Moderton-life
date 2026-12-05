function createModertonChurch(dependencies){
const {base,buildings,colliders,places,roomObjects,rgb,box,quad,tri,norm,emitBuildingWindow,registerDoor,modertonLathe,panel,hidePanel,$}=dependencies;
function buildModertonChurch(){
 const x=147.5,z=22.5,w=21,d=24,hw=w/2,hd=d/2,y=base,front=1,H=7.4,th=.32;
 const mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[];
 const level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'church',name:'Церковь · органный зал',church:true,levels:1,floors:[level],entryZ:z+hd};
 const C=Object.fromEntries(Object.entries({stone:'d5c3ae',inside:'eee7da',oak:'805335',lightOak:'ad8056',dark:'36434b',roof:'48515a',darkOak:'61442f',trim:'f2e8d7',brick:'a98a72',stoneDark:'b1a28e',cushion:'655047',bronze:'bc9461',silver:'bac6ca',floor:'d6c9b5',white:'f5f1e8',black:'262d32',glass:'a6c5d4',blue:'668da5',gold:'d6ba78',red:'875d53',green:'789489'}).map(([k,v])=>[k,rgb(v)]));
 buildings.push(b);colliders.push({x,z,w:hw,d:hd,building:b});
 const place={x,z:b.entryZ+1.2,type:'church',name:b.name,front,building:b,description:'Современная европейская церковь с трубным органом.'};b.place=place;places.push(place);
 rooms.push({name:'Церковный зал',x,z,w:hw-.2,d:hd-.2,f:0,furniture:[]});
 const q=(a,h,c,W,T,D,col,solid=false,kind='detail',glow=0)=>{
  if(![a,h,c,W,T,D,...col].every(Number.isFinite)||Math.min(W,T,D)<=0)throw Error('Church invalid geometry');
  const material=glow===0?(col===C.oak||col===C.lightOak||col===C.darkOak?.23:col===C.stone||col===C.stoneDark||col===C.brick?.24:0):glow;
  box(x+a,y+h,z+c,W,T,D,col,material,mesh);
  if(solid||kind==='wall'){const o={x:x+a,y:y+h,z:z+c,w:W/2,h:T/2,d:D/2,kind};level.opaqueBoxes.push(o);if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({...o,color:'#aa9580',kind});}}
 };
 const P=(a,h,c)=>[x+a,y+h,z+c];
 const face=(points,n,col,glow=0)=>quad(...points.map(p=>P(...p)),n,col,glow,mesh);
 const roofTri=(a,b,c,n,col)=>tri(P(...a),P(...b),P(...c),n,col,0,mesh);
 const obj=(name,a,c,actions,description,extra={})=>{const o={name,x:x+a,z:z+c,building:b,f:0,actions,description,...extra};objects.push(o);roomObjects.push(o);return o;};
 function wallPiece(axis,fixed,a,c,lo,hi,sign){
  if(c-a<.001||hi-lo<.001)return;
  const mid=(a+c)/2,h=(lo+hi)/2,solid=lo<1.85&&hi>.08;
  if(axis==='x')q(mid,h,fixed,c-a,hi-lo,th,C.stone,solid,'wall',.24);
  else q(fixed,h,mid,th,hi-lo,c-a,C.stone,solid,'wall',.24);
  const k=fixed-sign*(th/2+.003),pt=(u,h)=>axis==='x'?[u,h,k]:[k,h,u],n=axis==='x'?[0,0,-sign]:[-sign,0,0];
  face([pt(a,lo),pt(c,lo),pt(c,hi),pt(a,hi)],n,C.inside,.25);
 }
 // Foundation and a flush stone floor.
 q(0,-.12,0,w,.24,d,C.stone);q(0,.022,0,w-.30,.044,d-.30,C.floor,false,'finish',.20);
 q(0,.0455,.95,2.36,.003,20.5,C.stoneDark,false,'finish',.20);q(0,.048,.95,2.12,.002,20.25,C.white,false,'finish',.20);
 for(const a of [-1,1])q(a*1.085,.050,.95,.035,.002,20.25,C.brick);
 for(const a of [-1,1]){q(a*(hw-.19),.102,0,.07,.12,d-.38,C.oak);q(a*(hw-.19),.174,0,.08,.024,d-.38,C.lightOak);q(a*(hw-.19),7.12,0,.11,.18,d-.38,C.trim);}
 for(const a of [-1,1])q(a*5.91,.103,hd-.19,8.97,.12,.07,C.oak);
 q(0,.103,-hd+.19,w-.38,.12,.07,C.oak);
 // Each lateral opening is cut in the masonry before inserting the fitted glazing.
 for(const side of [-1,1]){
  let cursor=-hd+.16;
  for(const c of [-8.3,-4.15,0,4.15,8.3]){
   const a=c-.79,k=c+.79,lo=1.30,hi=6.08;
   wallPiece('z',side*hw,cursor,a,0,H,side);
   wallPiece('z',side*hw,a,k,0,lo,side);
   wallPiece('z',side*hw,a,k,hi,H,side);
   emitBuildingWindow(level,'z',side,x+side*hw,z,y,a,k,lo,hi,th,.075,C.dark,C.stone,C.glass,false);
   for(const [n,col] of [[0,C.blue],[1,C.gold],[2,C.green]])for(const s of [-1,1]){
    const top=lo+.48+n*1.37,at=side*(hw-.012);
    const a0=c+s*.37-.24,a1=c+s*.37+.24;
    face([[at,top,a0],[at,top,a1],[at,top+.55,a1],[at,top+.55,a0]],[-side,0,0],col,.15);
   }
   // Horizontal bronze glazing rails.
   for(const h of [2.85,4.5])q(side*hw,h,c,.12,.048,1.42,C.bronze);
   for(const a of [-1,1])q(side*(hw+.17),3.68,c+a*.92,.13,5.02,.22,C.stoneDark);
   q(side*(hw+.19),6.17,c,.18,.19,2.10,C.stoneDark);q(side*(hw+.20),1.21,c,.20,.15,2.08,C.stoneDark);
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
 wallPiece('x',hd,-1.3,1.3,2.67,4.66,1);wallPiece('x',hd,-1.3,1.3,7.02,H,1);
 emitBuildingWindow(level,'x',1,x,z+hd,y,-1.3,1.3,4.66,7.02,th,.06,C.dark,C.stone,C.glass,false);
 const roseY=5.84,N=32;
 for(let i=0;i<N;i++){const a=i*Math.PI*2/N,b=(i+1)*Math.PI*2/N;const ring=(t,R,k)=>[Math.cos(t)*R,roseY+Math.sin(t)*R,k];const outer=t=>{const co=Math.cos(t),si=Math.sin(t),R=Math.min(1.307/Math.max(Math.abs(co),.0001),1.187/Math.max(Math.abs(si),.0001));return ring(t,R,hd+.205);};const inner=t=>ring(t,1.00,hd+.205);face([outer(a),outer(b),inner(b),inner(a)],[0,0,1],C.stone,.24);face([ring(a,1.08,hd+.235),ring(b,1.08,hd+.235),ring(b,.96,hd+.235),ring(a,.96,hd+.235)],[0,0,1],C.stoneDark,.24);const ia=ring(a,.94,hd+.11),ib=ring(b,.94,hd+.11);tri(P(0,roseY,hd+.11),P(...ia),P(...ib),[0,0,1],[C.blue,C.gold,C.green,C.red][Math.floor(i/4)%4],.2,glassMesh);}
 for(let i=0;i<8;i++){const a=i*Math.PI/4,co=Math.cos(a),si=Math.sin(a),u=.043;face([[0-u*si,roseY+u*co,hd+.25],[.96*co-u*si,roseY+.96*si+u*co,hd+.25],[.96*co+u*si,roseY+.96*si-u*co,hd+.25],[u*si,roseY-u*co,hd+.25]],[0,0,1],C.bronze);}
 for(const a of [-1,1])q(a*1.245,1.31,hd,.11,2.62,.40,C.oak,true,'wall');
 q(0,2.625,hd,2.6,.09,.40,C.oak);q(0,.041,hd,2.35,.006,.38,C.bronze);
 const door=registerDoor(b,level,'x',x,z+hd,2.38,'Вход · Церковь',true);door.panelBottom=.046;door.panelTop=2.58;
 // Simple contemporary pitched roof, closed gables and structural ceiling ribs.
 const ridge=13.35,ew=hw+.45,ed=hd+.44;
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
 q(0,9.35,hd+.20,.18,1.60,.16,C.bronze);q(0,9.64,hd+.21,.98,.17,.16,C.bronze);
 for(const a of [-1,1]){q(a*1.61,1.38,hd+.20,.36,2.76,.44,C.stoneDark);q(a*1.61,.13,hd+.23,.51,.26,.50,C.stone);q(a*1.61,2.71,hd+.23,.49,.17,.50,C.trim);}
 q(0,2.91,hd+.20,3.82,.29,.49,C.stone);
 roofTri([-1.99,3.055,hd+.45],[1.99,3.055,hd+.45],[0,4.02,hd+.45],[0,0,1],C.stoneDark);
 roofTri([-1.99,3.055,hd+.01],[0,4.02,hd+.01],[1.99,3.055,hd+.01],[0,0,-1],C.stone);
 for(const a of [-1,1])face([[0,4.02,hd+.01],[a*1.99,3.055,hd+.01],[a*1.99,3.055,hd+.45],[0,4.02,hd+.45]],norm([a*.965,1.99,0]),C.roof);
 // Genuine open belfry, integrated behind the last pew.
 const tx=-7.65,tz=10.65,tw=3.2,td=2.55;
 q(tx,4.65,tz,tw,9.30,td,C.stone,true,'wall');
 for(const a of [-1,1])q(tx+a*1.46,4.65,tz+.10,.21,9.30,td+.18,C.stoneDark);
 q(tx,9.32,tz,tw+.28,.24,td+.28,C.trim);
 for(const a of [-1,1])for(const k of [-1,1])q(tx+a*1.35,10.76,tz+k*1.035,.50,2.65,.50,C.stone);
 for(const a of [-1,1]){q(tx+a*1.45,12.03,tz,.32,.32,td,C.stone);q(tx,12.03,tz+a*1.13,tw,.32,.32,C.stone);}
 modertonLathe(P,(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,0,mesh):tri(a,b,c,n,col,0,mesh),tx,9.68,tz,[[0,.61],[.15,.52],[.56,.35],[.91,.27],[1.00,.15]],C.bronze,20);
 q(tx,11.10,tz,2.55,.14,.18,C.darkOak);q(tx,10.82,tz,.14,.61,.14,C.dark);
 const top=17.10,low=12.20,ax=1.86,az=1.54;
 q(tx,12.18,tz,ax*2,.15,az*2,C.roof);
 for(const a of [-1,1]){roofTri([tx-a*ax,low,tz+a*az],[tx+a*ax,low,tz+a*az],[tx,top,tz],norm([0,az,a*(top-low)]),C.roof);roofTri([tx+a*ax,low,tz-az],[tx+a*ax,low,tz+az],[tx,top,tz],norm([a*(top-low),ax,0]),C.roof);}
 q(tx,17.64,tz,.14,1.1,.14,C.bronze);q(tx,17.87,tz,.84,.14,.14,C.bronze);
 for(const a of [-1,1]){q(a*(hw+.18),.23,0,.16,.42,d-.32,C.stoneDark);for(const k of [-1,1])q(a*(hw+.17),3.70,k*(hd-.35),.19,7.4,.45,C.stoneDark);q(a*(hw+.19),7.22,0,.19,.21,d+.25,C.trim);q(a*(hw/2+.81),.23,hd+.18,hw-1.62,.42,.15,C.stoneDark);}
 // Deep vertical buttresses interrupt the long gym-like facade.
 for(const side of [-1,1])for(const zc of [-10.36,-6.225,-2.075,2.075,6.225,10.36]){
  const inner=side*(hw+.12),outer=side*(hw+1.02);
  q(side*(hw+.49),.19,zc,.94,.38,.89,C.stoneDark);
  q(side*(hw+.39),1.12,zc,.68,1.48,.70,C.stone);
  const a=inner,b=outer;
  for(const k of [-1,1])face([[a,1.86,zc+k*.35],[b,1.86,zc+k*.35],[side*(hw+.40),6.91,zc+k*.35],[a,6.91,zc+k*.35]],[0,0,k],C.stone,.24);
  face([[b,1.86,zc-.35],[b,1.86,zc+.35],[side*(hw+.40),6.91,zc+.35],[side*(hw+.40),6.91,zc-.35]],norm([side*5.05,.62,0]),C.stoneDark,.24);
  q(side*(hw+.26),6.99,zc,.47,.16,.83,C.trim);
 }
 // Roof standing seams follow the slope and terminate at the eaves.
 for(const side of [-1,1])for(let zc=-ed+.5;zc<ed-.30;zc+=.86){
  const N=norm([side*(ridge-H),ew,0]),p=(u,k)=>[side*u+N[0]*.012,ridge-(ridge-H)*u/ew+N[1]*.012,zc+k];
  face([p(.10,-.016),p(ew-.04,-.016),p(ew-.04,.016),p(.10,.016)],N,C.stoneDark);
 }
 // Additional narrow ornamental lancets on the front, cut neither into the doors nor the rose.
 for(const a of [-3.45,3.45,6.55]){
  const Y=4.65,W=.83,T=hd+.17;
  q(a,Y,T,W+.26,3.25,.13,C.stoneDark);
  q(a,Y-.12,T+.08,W,2.65,.035,C.dark);
  const Z=T+.101;
  roofTri([a-W/2,Y+1.20,Z],[a+W/2,Y+1.20,Z],[a,Y+1.85,Z],[0,0,1],C.dark);
  q(a,Y-.17,Z+.009,.055,2.55,.025,C.bronze);
  for(const h of [Y-.90,Y+.14,Y+.93])q(a,h,Z+.009,W,.036,.024,C.bronze);
  for(const k of [-1,1])q(a+k*.20,Y-.34,Z+.006,.31,1.95,.010,k<0?C.blue:C.gold);
 }
 // Large oak entry doors gain a deep stone surround; no panel crosses the opening.
 for(const a of [-1,1])for(let i=0;i<3;i++)q(a*(1.34+i*.125),1.42,hd+.25+i*.035,.105,2.83,.16,C.trim);
 q(0,2.77,hd+.29,3.12,.15,.23,C.trim);
 // Tall clerestory composition on the gable: a cross and three recessed dark panels.
 for(const a of [-1,0,1]){
  const u=a*.55,hh=a===0?1.58:1.14;
  q(u,11.02,hd+.15,.29,hh,.12,C.stoneDark);
  q(u,11.02,hd+.219,.17,hh-.16,.025,C.dark);
 }
 level.shellEnd=mesh.length;
 // Central aisle, eight rows of oak pews on both sides.
 const pewW=6.5,pewD=.78;
 for(let i=0;i<8;i++)for(const s of [-1,1]){
  const a=s*4.65,c=8.0-i*1.48;
  q(a,.48,c,pewW,.095,.51,C.lightOak);
 q(a,.54,c-.015,pewW-.19,.027,.38,C.cushion);
 q(a,.84,c+.25,pewW,.48,.095,C.oak);q(a,.63,c+.194,pewW-.12,.055,.025,C.darkOak);q(a,1.10,c+.25,pewW,.085,.14,C.lightOak);
 for(const u of [-pewW/2+.12,-pewW/4,0,pewW/4,pewW/2-.12]){q(a+u,.255,c,.12,.45,.56,C.darkOak);q(a+u,.67,c+.18,.12,.94,.14,C.oak);q(a+u,.12,c,.19,.13,.64,C.oak);}
 for(const u of [-pewW/2+.08,pewW/2-.08]){q(a+u,.77,c,.13,.57,.46,C.oak);q(a+u,1.07,c,.17,.07,.55,C.lightOak);}
 q(a,.32,c+.29,pewW-.25,.075,.13,C.darkOak);
  const o={x:x+a,z:z+c,w:pewW/2,d:pewD/2};
  solids.push(o);shapes.push({...o,color:'#99744d',kind:'furniture'});
 }
 // Sanctuary furniture is at floor level so the navigation mesh needs no special stairs.
 q(0,.046,-9.25,9.1,.004,4.5,C.white,false,'finish',.20);
 q(0,.52,-8.6,2.20,.95,.82,C.stone,true,'furniture');
 q(0,1.025,-8.6,2.48,.10,1.02,C.white);for(const a of [-1,1]){q(a*.91,.51,-8.6,.13,.84,.85,C.stoneDark);q(a*.91,.12,-8.6,.25,.14,.91,C.trim);}q(0,.62,-8.16,.13,.51,.025,C.bronze);q(0,.72,-8.16,.33,.10,.025,C.bronze);
 q(0,1.085,-8.6,1.25,.014,.51,C.red);
 q(0,3.33,-hd+.33,.19,2.25,.14,C.oak);q(0,3.66,-hd+.34,1.40,.19,.14,C.oak);
 q(-3.45,.55,-7.4,.48,1.01,.48,C.oak,true,'furniture');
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
 // Traditional fittings in the nave. Keep the central aisle and side exits clear.
 const brass=rgb('ad8750'),amber=rgb('ffdc9c'),ivory=rgb('eee3cc'),wax=rgb('f0d7ad'),paint=rgb('a78f78');
 const cylinder=(a,h,c,R,H,col,N=12)=>lathe(a,h-H/2,c,[[0,R],[H,R]],col,N);
 function candle(a,c,Y){
  cylinder(a,Y+.018,c,.045,.036,brass,10);
  cylinder(a,Y+.12,c,.027,.17,wax,10);
  q(a,Y+.212,c,.012,.026,.012,C.dark);
  modertonLathe(P,(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,2.4,mesh):tri(a,b,c,n,col,2.4,mesh),a,Y+.225,c,[[0,.012],[.030,.021],[.063,.009],[.073,.001]],amber,8);
 }
 function candleStand(a,c){
  q(a,.10,c,.54,.12,.54,C.dark,true,'furniture');
  cylinder(a,.53,c,.065,.82,brass);q(a,.99,c,.63,.065,.41,brass);
  for(let i=-2;i<=2;i++)for(const k of [-1,1])candle(a+i*.112,c+k*.085,1.025);
 }
 candleStand(-8.96,-5.1);candleStand(8.96,-4.4);
 // Baptismal font in the entrance vestibule.
 const fx=3.85,fz=10.2;
 q(fx,.095,fz,.75,.10,.75,C.stoneDark,true,'furniture');
 lathe(fx,.145,fz,[[0,.29],[.12,.23],[.50,.17],[.58,.25]],C.stone,16);
 const basinY=.725,R=.46,NF=24;
 for(let i=0;i<NF;i++){
  const a=i*Math.PI*2/NF,b=(i+1)*Math.PI*2/NF,pt=(t,r,h)=>[fx+Math.cos(t)*r,h,fz+Math.sin(t)*r];
  face([pt(a,.24,basinY),pt(b,.24,basinY),pt(b,R,basinY+.22),pt(a,R,basinY+.22)],norm([Math.cos((a+b)/2),-.9,Math.sin((a+b)/2)]),C.stone,.24);
  face([pt(a,R,basinY+.22),pt(b,R,basinY+.22),pt(b,.38,basinY+.22),pt(a,.38,basinY+.22)],[0,1,0],C.trim);
  face([pt(a,.38,basinY+.22),pt(b,.38,basinY+.22),pt(b,.18,basinY+.09),pt(a,.18,basinY+.09)],norm([-Math.cos((a+b)/2),1,-Math.sin((a+b)/2)]),C.stoneDark);
  roofTri([fx,basinY+.105,fz],pt(a,.22,basinY+.105),pt(b,.22,basinY+.105),[0,1,0],C.blue);
 }
 // Lectern and open book; the existing podium is removed below in favor of this one.
 const lx=-3.45,lz=-7.4;
 q(lx,.094,lz,.78,.1,.65,C.darkOak);q(lx,.55,lz,.31,.91,.33,C.oak);q(lx,1.02,lz,.83,.12,.61,C.lightOak);
 for(const a of [-1,1]){q(lx+a*.165,1.098,lz,.32,.035,.42,ivory);for(let i=0;i<6;i++)q(lx+a*.165,1.117,lz-.15+i*.051,.24,.003,.011,paint);}
 // Side shrine and devotional cabinet against the sanctuary wall.
 const sx=-6.55,sz=-10.65;
 q(sx,.51,sz,2.35,.94,.78,C.oak,true,'furniture');q(sx,1.01,sz,2.50,.10,.90,C.lightOak);
 q(sx,2.07,sz-.37,2.07,1.83,.16,C.darkOak);
 q(sx,2.07,sz-.27,1.82,1.57,.026,C.gold);
 q(sx,2.06,sz-.251,1.66,1.40,.016,C.blue);
 q(sx,2.07,sz-.232,.15,1.10,.032,brass);q(sx,2.24,sz-.23,.79,.14,.032,brass);
 for(const a of [-1,1])for(let j=0;j<3;j++)candle(sx+a*(.50+j*.23),sz+.12,1.065);
 // Wall-mounted wood panels, framed symbolic artworks and pilaster bases.
 for(const a of [-1,1])for(const c of [-6.23,-2.075,2.075,6.23]){
  const at=a*(hw-.205);
  q(at,.64,c,.085,.98,1.25,C.oak);q(at-a*.055,.64,c,.03,.78,1.07,C.lightOak);
  q(at-a*.065,2.57,c,.095,1.12,.88,C.darkOak);
  q(at-a*.119,2.57,c,.017,.97,.73,C.gold);
  q(at-a*.135,2.57,c,.016,.85,.61,C.blue);
  q(at-a*.15,2.57,c,.025,.62,.065,brass);q(at-a*.152,2.68,c,.025,.065,.38,brass);
 }
 // Rear-wall storage cabinets, hymn books and freestanding noticeboard.
 q(5.8,.58,11.0,1.48,1.06,.50,C.oak,true,'furniture');q(5.8,1.13,11.0,1.53,.06,.55,C.lightOak);
 for(let i=0;i<6;i++)q(5.8-.54+i*.21,1.18,11.0,.16,.045,.24,i%2?C.red:C.blue);
 // New architectural arches above the seating, supported by the existing side pilasters.
 for(const c of [-6.23,-2.075,2.075,6.23]){
  const N=20,span=hw-.27,rise=3.48,spring=6.45;
  for(let i=0;i<N;i++){const A=i*Math.PI/N,B=(i+1)*Math.PI/N,pt=(t,k,z)=>[Math.cos(t)*(span-k),spring+Math.sin(t)*(rise-k),z];const n=norm([-Math.cos((A+B)/2),-Math.sin((A+B)/2),0]);
   face([pt(A,.17,c-.13),pt(B,.17,c-.13),pt(B,.17,c+.13),pt(A,.17,c+.13)],n,C.trim);
   for(const k of [-1,1])face([pt(A,0,c+k*.13),pt(B,0,c+k*.13),pt(B,.17,c+k*.13),pt(A,.17,c+k*.13)],[0,0,k],C.stone);
  }
 }
 // Warm hanging luminaires and visible suspended cables.
 const lampGlow=(a,h,c,r)=>modertonLathe(P,(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,2.3,mesh):tri(a,b,c,n,col,2.3,mesh),a,h,c,[[0,r*.63],[.035,r],[.14,r*.90],[.18,r*.55]],amber,12);
 for(const c of [-6,-2,2,6]){
  const Y=5.32;
  q(0,(ridge-.14+Y+.65)/2,c,.035,ridge-.14-Y-.65,.035,C.dark);
  cylinder(0,Y+.58,c,.13,.18,brass);
  // Eight radial arms support glass shades rather than a flat luminous block.
  for(let i=0;i<8;i++){
   const t=i*Math.PI/4,dx=Math.cos(t),dz=Math.sin(t),R=.80;
   const a=dx*R,k=c+dz*R;
   box(x+dx*.43,y+Y+.02,z+c+dz*.43,.81,.052,.056,brass,0,mesh,t);
   cylinder(a,Y+.105,k,.065,.22,brass);cylinder(a,Y+.24,k,.125,.045,brass);
   lampGlow(a,Y+.26,k,.12);
   for(let j=0;j<8;j++){const v=j*Math.PI/4,U=.17;const X=a+Math.cos(v)*U,Z=k+Math.sin(v)*U;q(X,Y+.37,Z,.021,.27,.021,brass);}
   lathe(a,Y+.49,k,[[0,.17],[.04,.12],[.10,.025]],brass,12);
  }
  lathe(0,Y-.16,c,[[0,.09],[.07,.16],[.16,.26],[.24,.21]],brass,16);
 }
 // Wall sconces mounted at actual masonry piers, plus entrance lanterns.
 for(const a of [-1,1])for(const c of [-10.30,-6.23,-2.075,2.075,6.23,10.30]){
  const u=a*(hw-.37),Y=3.66;
  q(a*(hw-.24),Y,c,.085,.31,.20,brass);q(u,Y-.08,c,.31,.055,.055,brass);
  cylinder(u-a*.18,Y+.03,c,.12,.04,brass);lampGlow(u-a*.18,Y+.06,c,.095);
  lathe(u-a*.18,Y+.27,c,[[0,.13],[.045,.095],[.09,.026]],brass,12);
 }
 for(const a of [-1,1]){
  const u=a*2.36,k=hd+.36,Y=2.40;
  q(u,Y,hd+.20,.14,.24,.10,brass);q(u,Y-.05,k,.055,.055,.36,brass);
  cylinder(u,Y-.19,k+.12,.16,.06,C.dark);lampGlow(u,Y-.15,k+.12,.13);
  for(const dx of [-.13,.13])for(const dz of [-.13,.13])q(u+dx,Y+.04,k+.12+dz,.025,.31,.025,C.dark);
  lathe(u,Y+.20,k+.12,[[0,.20],[.12,.03]],C.dark,12);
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
