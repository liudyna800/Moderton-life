function modertonFurnitureShape(point,emit,cx,cy,cz,w,h,d,color,radius,bowl=false,wall=.045){
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const R=Math.min(radius,w*.24,d*.24,h*.24);
 const ring=(W,D,Y,r)=>{const a=W/2,b=D/2,k=clamp(r,.001,Math.min(a,b)*.95);return [[-a+k,-b],[a-k,-b],[a,-b+k],[a,b-k],[a-k,b],[-a+k,b],[-a,b-k],[-a,-b+k]].map(([x,z])=>[cx+x,cy+Y,cz+z]);};
 const origin=point(0,0,0);
 const face=(a,b,c,e,hint,col=color)=>{let u=b.map((v,i)=>v-a[i]),v=c.map((v,i)=>v-a[i]),n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],L=Math.hypot(...n);if(L<1e-9)return;n=n.map(x=>x/L);if(n.reduce((s,x,i)=>s+x*hint[i],0)<0)n=n.map(x=>-x);const N=point(...n).map((x,i)=>x-origin[i]);emit(point(...a),point(...b),point(...c),e?point(...e):null,N,col);};
 const bridge=(a,b,inside=false,col=color)=>{for(let i=0;i<8;i++){let j=(i+1)%8,xx=(a[i][0]+a[j][0])/2-cx,zz=(a[i][2]+a[j][2])/2-cz;face(a[i],a[j],b[j],b[i],[inside?-xx:xx,inside?.5:0,inside?-zz:zz],col);}};
 const cap=(a,sign,col=color)=>{for(let i=1;i<7;i++)face(a[0],a[i],a[i+1],null,[0,sign,0],col);};
 if(!bowl){const rings=[ring(w-2*R,d-2*R,-h/2,R*.35),ring(w,d,-h/2+R,R),ring(w,d,h/2-R,R),ring(w-2*R,d-2*R,h/2,R*.35)];cap(rings[0],-1);for(let i=0;i<3;i++)bridge(rings[i],rings[i+1]);cap(rings[3],1);return;}
 const t=Math.min(wall,w*.18,d*.18),outerBottom=ring(w*.82,d*.82,-h/2,R),outerTop=ring(w,d,h/2,R*1.4),innerTop=ring(w-2*t,d-2*t,h/2,R),innerFloor=ring((w-2*t)*.72,(d-2*t)*.72,-h/2+Math.min(h*.28,.075),R*.8);
 cap(outerBottom,-1);bridge(outerBottom,outerTop);for(let i=0;i<8;i++){const j=(i+1)%8;face(outerTop[i],outerTop[j],innerTop[j],innerTop[i],[0,1,0]);}bridge(innerTop,innerFloor,true,color.map(v=>v*.91));cap(innerFloor,1,color.map(v=>v*.86));
}
function modertonFurnitureModel(label,p,w,d,h,colors,office=false){
 const {timber,fabric,cream,stone,steel,black}=colors;
 const rgb=h=>[0,2,4].map(i=>parseInt(h.slice(i,i+2),16)/255);
 const tint=(c,k)=>c.map(v=>Math.max(0,Math.min(1,v*k)));
 const oak=tint(timber,1.12),edge=tint(timber,.74),seam=tint(fabric,.72),soft=tint(fabric,1.20),white=rgb('f4f2ec'),metal=rgb('aeb9ba'),dark=rgb('333a3c'),linen=rgb('e9e4d9');
 const R=(x,y,z,W,H,D,c,r=.035)=>Math.min(W,H,D)<.075||r<.012?p(x,y,z,W,H,D,c):p.r(x,y,z,W,H,D,c,r);
 const B=(x,y,z,W,H,D,c,r=.04,t=.045)=>p.b(x,y,z,W,H,D,c,r,t);
 const legs=(W,D,Y=.12)=>{for(const a of [-1,1])for(const b of [-1,1])R(a*(W/2-.075),Y/2,b*(D/2-.075),.075,Y,.075,steel,.012);};
 const pulls=(x,y,z,W=.13)=>{p(x-W*.36,y,z-.015,.025,.035,.028,steel);p(x+W*.36,y,z-.015,.025,.035,.028,steel);R(x,y,z,W,.027,.027,metal,.008);};
 const cabinet=(W,D,H,c=timber)=>{p(0,.050,0,W-.09,.10,D-.075,dark);R(0,(H+.054)/2,0,W-.016,H-.146,D-.018,c,.018);p(0,H-.023,0,W,.046,D,stone);const count=Math.max(1,Math.round(W/.48)),panel=W/count;for(let i=0;i<count;i++){const x=-W/2+panel*(i+.5);R(x,(H+.10)/2,D/2-.004,panel-.022,H-.17,.022,tint(c,1.08),.007);pulls(x,H*.73,D/2+.012,Math.min(.17,panel*.55));}};
 if(label==='Кровать'){
  legs(w,d,.13);R(0,.22,0,w-.04,.22,d-.035,timber,.035);
  R(0,.405,0,w-.07,.20,d-.08,linen,.045);
  R(0,.526,.22,w-.085,.10,d*.64,fabric,.032);
  p(0,.58,.59,w-.15,.012,.038,soft);
  for(const a of [-1,1]){R(a*w*.235,.56,-.58,w*.42,.14,.37,white,.055);p(a*w*.235,.634,-.58,w*.31,.006,.25,linen);}
  R(0,.53,-d/2+.066,w,.98,.13,edge,.04);R(0,.69,-d/2+.137,w-.13,.50,.045,fabric,.019);
  for(const a of [-1,1])p(a*w*.25,.69,-d/2+.162,.008,.44,.008,seam);
  return true;
 }
 if(label==='Диван'){
  legs(w,d,.12);R(0,.255,0,w-.04,.29,d-.04,seam,.055);
  R(0,.67,-d*.33,w-.08,.53,.23,fabric,.065);
  for(const a of [-1,1]){
   R(a*(w/2-.115),.53,0,.23,.37,d-.045,fabric,.055);
   R(a*(w-.45)/4,.465,.055,(w-.48)/2,.15,d*.65,soft,.06);
   R(a*(w-.40)/4,.705,-d*.25,(w-.44)/2,.37,.15,soft,.05);
   R(a*w*.28,.65,-.125,.28,.24,.15,a<0?rgb('c3a77c'):cream,.045);
  }
  p(0,.34,d/2-.008,w-.28,.018,.012,seam);return true;
 }
 if(label==='Шкаф'){
  p(0,.065,0,w-.10,.13,d-.09,dark);R(0,(h+.11)/2,0,w-.025,h-.11,d-.025,timber,.018);
  for(const a of [-1,1]){R(a*w/4,(h+.11)/2,d/2-.004,w/2-.028,h-.19,.028,oak,.009);p(a*w/4,h*.83,d/2+.012,w/2-.12,.014,.009,edge);p(a*.055,h*.51,d/2+.023,.027,.23,.034,metal);}
  p(0,h-.035,0,w,.07,d,edge);return true;
 }
 if(['Комод','Тумбочка','Полотенца','Шкаф документов'].includes(label)){
  let H=label==='Тумбочка'?.55:h;legs(w,d,.085);R(0,(H+.043)/2,0,w-.025,H-.127,d-.025,timber,.019);
  let count=label==='Тумбочка'?2:3,dh=(H-.12)/count;
  for(let i=0;i<count;i++){const Y=.085+dh*(i+.5);R(0,Y,d/2-.004,w-.035,dh-.018,.028,oak,.008);pulls(0,Y,d/2+.013,Math.min(.21,w*.43));}
  p(0,H-.018,0,w,.036,d,stone);
  if(label==='Тумбочка'){p.t(0,H+.002,0,[[0,.076],[.015,.076],[.026,.058]],steel,16);p.t(0,H+.029,0,[[0,.014],[.14,.014]],metal,10);p.t(0,H+.159,0,[[0,.105],[.014,.105],[.13,.065],[.14,.064]],cream,20);p.t(0,H+.155,0,[[0,.077],[.003,.077]],white,16,1.2);}
  if(label==='Полотенца')for(let i=0;i<2;i++)R(0,H+.033+i*.05,0,w*.77,.055,d*.77,i?cream:fabric,.015);
  return true;
 }
 if(label==='Обеденный стол'||label==='Журнальный стол'){
  const top=label==='Журнальный стол'?.44:.755;
  for(const a of [-1,1])for(const b of [-1,1])R(a*(w/2-.08),(top-.06)/2,b*(d/2-.08),.062,top-.06,.062,edge,.009);
  p(0,top-.095,0,w-.11,.085,d-.11,timber);
  R(0,top,0,w,.075,d,oak,.025);p(0,top+.041,0,w-.11,.006,d-.10,tint(oak,1.04));
  if(label==='Журнальный стол'){R(.10,.492,0,.25,.026,.17,cream,.008);p(.10,.507,0,.21,.004,.13,edge);}
  else {R(0,.806,0,.24,.023,.24,white,.011);R(.13,.84,-.12,.09,.09,.09,fabric,.016);}
  return true;
 }
 if(['Стул','Кресло','Стул заседаний'].includes(label)){
  const cush=label==='Кресло'||office;
  R(0,.46,0,w-.012,.10,d-.013,cush?fabric:oak,.028);
  if(cush){R(0,.74,-d*.37,w-.025,.46,.09,fabric,.027);p(0,.24,0,.07,.38,.07,steel);for(const a of [-1,1]){R(a*.13,.065,0,.25,.045,.055,steel,.012);R(0,.065,a*.13,.055,.045,.25,steel,.012);R(a*.17,.034,0,.065,.07,.045,black,.012);R(0,.034,a*.17,.045,.07,.065,black,.012);}}
  else {R(0,.73,-d*.39,w-.025,.45,.07,oak,.021);for(const a of [-1,1])for(const b of [-1,1])R(a*(w/2-.055),.21,b*(d/2-.055),.045,.42,.045,edge,.008);}
  return true;
 }
 if(label==='Холодильник'){
  R(0,.915,0,w-.025,1.83,d-.032,cream,.04);
  R(0,.69,d/2-.008,w-.035,1.32,.044,white,.013);R(0,1.59,d/2-.008,w-.035,.43,.044,white,.013);
  p(0,1.365,d/2+.004,w-.075,.021,.016,dark);
  for(const y of [1.13,1.57])R(w*.31,y,d/2+.025,.027,.23,.038,metal,.009);
  p(-w*.23,1.64,d/2+.018,.13,.10,.008,steel);p(-w*.23,1.65,d/2+.024,.095,.028,.004,rgb('80c0b8'));
  p(0,.045,0,w-.08,.09,d-.08,dark);return true;
 }
 if(label==='Кухонная плита'){
  cabinet(w,d,.89);p(0,.92,0,w,.058,d,stone);
  const x=w*.23;R(x,.955,0,w*.43,.026,d*.80,black,.013);
  for(const a of [-1,1])for(const b of [-1,1]){R(x+a*.125,.977,b*.12,.17,.02,.17,steel,.008);p(x+a*.125,.989,b*.12,.115,.009,.115,black);}
  R(x,.44,d/2-.003,w*.40,.46,.045,dark,.014);R(x,.44,d/2+.023,w*.32,.31,.012,rgb('45515a'),.005);pulls(x,.69,d/2+.030,w*.31);
  for(let i=0;i<3;i++)R(x-.15+i*.15,.81,d/2+.016,.055,.045,.032,metal,.012);
  return true;
 }
 if(label==='Кухонная мойка'||label==='Раковина'){
  const kitchen=label==='Кухонная мойка',Y=kitchen?.92:.86;
  cabinet(w,d,Y-.07);
  B(0,Y-.015,0,w-.035,.17,d-.025,kitchen?metal:white,.065,.085);
  const rim=Y+.07,rear=-d/2+.052;
  p.t(0,Y-.051,0,[[0,.033],[.008,.033]],steel,12);
  p.t(0,rim+.001,rear,[[0,.032],[.015,.032]],metal,12);
  p.t(0,rim+.016,rear,[[0,.019],[.14,.019]],metal,12);
  p(0,rim+.145,rear+.075,.038,.035,.188,metal);p(0,rim+.121,rear+.15,.032,.035,.032,steel);
  p(.048,rim+.024,rear,.067,.022,.030,steel);
  if(!kitchen){R(0,1.46,-d/2+.023,w-.09,.65,.046,steel,.012);p(0,1.46,-d/2+.05,w-.15,.59,.014,rgb('b3cbd2'));p(-w*.26,1.54,-d/2+.059,.035,.28,.004,rgb('e7eff0'));}
  return true;
 }
 if(label==='Ванна / душ'){
  R(0,.095,0,w-.08,.19,d-.08,cream,.035);
  B(0,.405,0,w,.43,d,white,.09,.12);
  p.t(w*.24,.267,0,[[0,.038],[.008,.038]],steel,14);
  const end=-w/2+.061,rim=.62;
  p.t(end,rim+.001,0,[[0,.037],[.015,.037]],metal,14);
  p.t(end,rim+.016,0,[[0,.021],[.15,.021]],metal,14);
  p(end+.104,rim+.155,0,.245,.042,.042,metal);
  p(end+.211,rim+.125,0,.034,.049,.034,steel);
  for(const side of [-1,1]){p.t(end,rim+.001,side*.11,[[0,.029],[.045,.024]],metal,12);p(end,rim+.048,side*.11,.025,.015,.052,steel);}
  return true;
 }
 if(label==='Унитаз'){
  R(0,.115,.07,w*.70,.23,d*.55,cream,.055);
  B(0,.37,.08,w,.22,d*.68,white,.065,.065);
  R(0,.585,-d*.31,w*.84,.44,d*.31,white,.035);p(0,.80,-d*.31,w*.85,.028,d*.31,cream);
  R(.08,.821,-d*.31,.065,.013,.045,steel,.004);return true;
 }
 if(label==='Телевизор'){
  cabinet(w,d,.51);R(0,.58,0,.44,.055,.24,black,.014);p(0,.68,0,.08,.16,.08,steel);
  R(0,.96,0,w-.15,.69,.065,black,.013);p(0,.96,.036,w-.21,.61,.009,rgb('334953'));p(0,.645,.042,w-.18,.015,.007,dark);p(w*.32,.652,.047,.018,.012,.007,rgb('87c1a5'));return true;
 }
 return false;
}

function modertonPublicFurniture(label,p,w,d,h,C,options={}){
 const {timber,fabric,cream,stone,steel,black}=C;
 const rgb=s=>[0,2,4].map(i=>parseInt(s.slice(i,i+2),16)/255);
 const tint=(c,k)=>c.map(x=>Math.min(1,x*k));
 const dark=rgb('283238'),alloy=rgb('a2afb1'),rubber=rgb('363e41'),accent=rgb('4f817e'),oak=tint(timber,1.08);
 const r=(x,y,z,W,H,D,c,k=.025)=>Math.min(W,H,D)<.065?p(x,y,z,W,H,D,c):p.r(x,y,z,W,H,D,c,k);
 const leg=(x,z,Y=.70)=>r(x,Y/2,z,.065,Y,.065,steel,.012);
 const top=(Y=.755)=>{r(0,Y,0,w,.072,d,oak,.017);p(0,Y-.07,0,w-.13,.065,d-.12,timber);for(const a of [-1,1])for(const b of [-1,1])leg(a*(w/2-.09),b*(d/2-.09),Y-.036);};
 const monitor=(x,z,W=.62)=>{p.t(x,.792,z,[[0,.105],[.015,.105],[.025,.085]],black,14);r(x,.925,z,.065,.22,.065,steel);p(x,1.105,z-.036,W*.20,.13,.04,steel);p.r(x,1.105,z-.025,W,.38,.057,black,.012);p(x,1.11,z+.009,W-.044,.328,.008,rgb('426779'));p(x,1.255,z+.015,W-.055,.027,.003,rgb('b9d2dc'));for(let i=0;i<4;i++)p(x-W*.18,1.21-i*.043,z+.018,W*.45,.011,.003,rgb('d1e0e3'));p(x+W*.26,1.095,z+.017,W*.20,.155,.003,rgb('527f92'));p(x, .969,z+.017,W-.055,.022,.003,rgb('263b47'));for(let i=0;i<5;i++)p(x-W*.16+i*.036,.97,z+.020,.023,.012,.003,rgb(['729fa4','b9b382','74929f','93ac9a','ad8578'][i]));p(x+W*.43,.932,z+.010,.012,.008,.008,rgb('85c8a7'),.5);};
 if(label==='Рабочий стол'){
  top();monitor(0,-d*.20,Math.min(.74,w*.48));
  const xx=-w*.12,zz=d*.22;r(xx,.815,zz,.41,.027,.15,black);
  for(let i=0;i<3;i++)for(let j=0;j<10;j++)p(xx-.171+j*.038,.833,zz-.047+i*.043,.029,.008,.031,alloy);
  r(w*.25,.826,zz,.077,.045,.112,black,.014);p(w*.25,.849,zz+.014,.011,.007,.022,steel);
  const pc=w*.32;r(pc,.34,-d*.16,.19,.57,.37,dark,.018);p(pc,.43,-d*.16+.19,.14,.29,.012,black);
  for(let i=0;i<5;i++)p(pc,.39+i*.033,-d*.16+.20,.10,.009,.005,steel);
  p(pc,.56,-d*.16+.202,.026,.018,.008,rgb('8abda6'),.4);
  if(options.civic){r(-w*.33,.32,-d*.12,.25,.53,.39,timber,.02);for(let i=0;i<3;i++){p(-w*.33,.16+i*.15,-d*.12+.198,.22,.13,.012,oak);p(-w*.33,.18+i*.15,-d*.12+.209,.09,.022,.021,alloy);}}
  return true;
 }
 if(label==='Стол заседаний'){
  top(.78);
  for(const a of [-1,1]){r(a*w*.29,.38,0,.10,.68,d*.68,timber,.018);p(a*w*.29,.06,0,.20,.035,d*.8,steel);}
  for(let i=-2;i<=2;i++){const x=i*w*.17;p(x,.827,.12,.20,.014,.25,cream);p(x,.837,.12,.13,.006,.16,rgb('abb7b6'));r(x,.855,-.19,.10,.045,.10,black);p(x,.929,-.19,.022,.11,.022,steel);r(x,.982,-.14,.032,.033,.105,black,.008);}
  return true;
 }
 if(label==='Стойка приёма'){
  r(0,.48,d*.35,w-.07,.88,.13,fabric,.025);
  for(const a of [-1,1])r(a*(w/2-.065),.46,0,.13,.88,d-.05,timber,.018);
  r(0,.90,0,w,.072,d,oak,.018);r(0,1.025,d*.32,w,.065,d*.30,stone,.015);
  p(0,.10,d*.43,w-.13,.09,.025,steel);for(let i=0;i<6;i++)p((i-2.5)*w*.13,.50,d*.43,.018,.55,.014,tint(fabric,.72));
  r(-w*.30,.95,-d*.18,.25,.026,.18,cream);r(w*.26,.97,-d*.10,.21,.10,.19,black);
  return true;
 }
 if(label==='Скамья ожидания'){
  for(const a of [-1,1])for(const b of [-1,1])leg(a*(w/2-.11),b*(d/2-.075),.40);
  p(0,.37,0,w-.11,.07,d-.10,steel);for(let i=0;i<3;i++){const x=(i-1)*w/3;r(x,.46,.025,w/3-.023,.105,d-.035,fabric,.025);r(x,.69,-d*.35,w/3-.023,.34,.10,tint(fabric,1.13),.023);}
  return true;
 }
 if(label==='Экран презентаций'){
  r(0,.068,0,w*.70,.075,d*.88,dark);r(0,.70,0,.095,1.27,.09,steel);r(0,1.40,0,w,.65,.065,black,.014);
  p(0,1.40,.038,w-.075,.575,.009,rgb('83a7b2'));p(0,1.60,.044,w*.86,.046,.004,cream);
  for(let i=0;i<5;i++)p(-w*.28+i*w*.12,1.24+i*.028,.045,w*.067,.10+i*.056,.005,accent);
  return true;
 }
 if(label==='Тренажёр'){
  if(options.variant%2===0){
   modertonTreadmill(p,w,d,{dark,alloy,rubber,steel,black});
  }else{
   // exercise bench: stable base, separate padded seat/back, frame and end grips
   for(const z of [-d*.35,d*.35])r(0,.065,z,w-.035,.095,.14,steel,.017);
   r(0,.14,0,.10,.12,d*.80,dark,.012);for(const z of [-d*.29,d*.24])r(0,.29,z,.105,.38,.105,steel,.015);
   r(0,.49,-d*.18,w*.68,.13,d*.54,black,.035);r(0,.49,d*.27,w*.61,.13,d*.29,black,.032);
   for(const a of [-1,1]){r(a*w*.43,.42,-d*.35,.075,.65,.075,steel,.014);r(a*w*.43,.75,-d*.35,.10,.08,.19,rubber,.015);}
   p(0,.45,.11,w*.46,.018,.022,accent);
  }
  return true;
 }
 return false;
}

function modertonLathe(point,emit,x,y,z,rings,color,N=12){
 const origin=point(0,0,0);
 const norm=(a)=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l);};
 const vertex=(ring,j)=>{const a=j*Math.PI*2/N;return point(x+ring[1]*Math.cos(a),y+ring[0],z+ring[1]*Math.sin(a));};
 const normal=(a,b,c)=>point(a,b,c).map((v,i)=>v-origin[i]);
 for(let k=0;k<rings.length-1;k++){const A=rings[k],B=rings[k+1];if(B[0]<=A[0])throw Error("Lathe rings must increase");const slope=(A[1]-B[1])/(B[0]-A[0]);for(let j=0;j<N;j++){let a=(j+.5)*Math.PI*2/N;const n=norm([Math.cos(a),slope,Math.sin(a)]);emit(vertex(A,j),vertex(A,j+1),vertex(B,j+1),vertex(B,j),normal(...n),color);}}
 for(const [k,sign] of [[0,-1],[rings.length-1,1]]){const R=rings[k],center=point(x,y+R[0],z);for(let j=0;j<N;j++)emit(center,vertex(R,j),vertex(R,j+1),null,normal(0,sign,0),color);}
}

function modertonTreadmill(p,w,d,C){
 const {dark,alloy,rubber,steel,black}=C;
 const r=(x,y,z,W,H,D,c,k=.025)=>Math.min(W,H,D)<.065?p(x,y,z,W,H,D,c):p.r(x,y,z,W,H,D,c,k);
 const railX=w*.38,postZ=-d*.35;
 r(0,.118,0,w-.025,.19,d-.025,dark,.035);
 r(0,.226,.075,w*.72,.032,d*.76,rubber,.008);
 for(const a of [-1,1]){
  r(a*w*.435,.227,0,w*.12,.056,d-.055,alloy,.012);
  r(a*railX,.64,postZ,.085,.89,.09,steel,.016);
  r(a*railX,1.09,postZ+.16,.09,.09,.42,dark,.018);
  r(a*railX,.045,d*.37,.12,.09,.13,rubber,.014);
  r(a*railX,.045,-d*.37,.12,.09,.13,rubber,.014);
 }
 r(0,.257,-d*.40,w*.88,.19,d*.17,dark,.025);
 r(0,1.09,postZ,w*.83,.09,.10,steel,.012);
 r(0,1.20,postZ,w*.83,.19,.22,black,.025);
 p(0,1.22,postZ+.113,w*.63,.106,.006,[.45,.65,.66]);
 for(let i=0;i<3;i++)p((i-1)*.105,1.147,postZ+.114,.049,.022,.008,i===1?[.72,.25,.20]:alloy);
 p(0,.245,.075,w*.69,.004,.015,alloy);
}
