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
 const cabinet=(W,D,H,c=timber)=>{p(0,.055,0,W-.09,.11,D-.075,dark);R(0,(H+.10)/2,0,W-.016,H-.10,D-.018,c,.018);p(0,H-.025,0,W,.05,D,stone);const count=Math.max(1,Math.round(W/.48)),panel=W/count;for(let i=0;i<count;i++){const x=-W/2+panel*(i+.5);R(x,(H+.10)/2,D/2-.004,panel-.022,H-.17,.022,tint(c,1.08),.007);pulls(x,H*.73,D/2+.012,Math.min(.17,panel*.55));}};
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
  let H=label==='Тумбочка'?.55:h;legs(w,d,.085);R(0,(H+.08)/2,0,w-.025,H-.08,d-.025,timber,.019);
  let count=label==='Тумбочка'?2:3,dh=(H-.12)/count;
  for(let i=0;i<count;i++){const Y=.085+dh*(i+.5);R(0,Y,d/2-.004,w-.035,dh-.018,.028,oak,.008);pulls(0,Y,d/2+.013,Math.min(.21,w*.43));}
  p(0,H-.018,0,w,.036,d,stone);
  if(label==='Тумбочка'){R(0,.58,0,.15,.04,.15,steel,.012);p(0,.665,0,.032,.15,.032,steel);R(0,.765,0,.18,.15,.18,cream,.035);}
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
  B(0,Y-.015,0,w-.035,.17,d-.025,kitchen?metal:white,.065,.075);
  R(0,Y-.065,0,.075,.012,.075,steel,.005);
  R(0,Y+.08,-d*.32,.055,.22,.055,metal,.012);R(0,Y+.18,-d*.19,.055,.055,.22,metal,.012);
  p(.075,Y+.06,-d*.32,.075,.028,.035,steel);
  if(!kitchen){R(0,1.46,-d/2+.023,w-.09,.65,.046,steel,.012);p(0,1.46,-d/2+.05,w-.15,.59,.014,rgb('b3cbd2'));p(-w*.26,1.54,-d/2+.059,.035,.28,.004,rgb('e7eff0'));}
  return true;
 }
 if(label==='Ванна / душ'){
  R(0,.095,0,w-.08,.19,d-.08,cream,.035);
  B(0,.405,0,w,.43,d,white,.09,.085);
  R(w*.33,.26,0,.075,.012,.075,steel,.007);
  R(-w*.37,.68,-d*.18,.06,.18,.06,metal,.01);R(-w*.29,.77,-d*.18,.26,.055,.055,metal,.012);
  p(-w*.40,.65,-d*.25,.10,.037,.08,steel);return true;
 }
 if(label==='Унитаз'){
  R(0,.16,.07,w*.70,.32,d*.55,cream,.07);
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
