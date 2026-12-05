function modertonTrimEdges(rects,bounds){
 const snap=v=>Math.round(v*10000)/10000,eps=.0002;
 const rs=rects.map(r=>({a:snap(r.a),b:snap(r.b),c:snap(r.c),d:snap(r.d)})).filter(r=>r.b-r.a>eps&&r.d-r.c>eps);
 const lines=new Map();
 for(const r of rs)for(const [axis,k,a,b,n] of [['x',r.c,r.a,r.b,-1],['x',r.d,r.a,r.b,1],['z',r.a,r.c,r.d,-1],['z',r.b,r.c,r.d,1]]){
  // Test the face on the free side of the masonry, not the original wall box.
  const k1=k+n*eps,lo=axis==='x'?bounds.c:bounds.a,hi=axis==='x'?bounds.d:bounds.b;
  if(k1<lo+.025||k1>hi-.025)continue;
  const key=[axis,k,n].join(':');if(!lines.has(key))lines.set(key,{axis,k,n,ranges:[]});lines.get(key).ranges.push([a,b]);
 }
 const output=[];
 for(const e of lines.values()){
  const {axis,k,n}=e,probe=k+n*eps;
  const cuts=rs.filter(r=>axis==='x'?probe>r.c&&probe<r.d:probe>r.a&&probe<r.b).map(r=>axis==='x'?[r.a,r.b]:[r.c,r.d]);
  const lo=axis==='x'?bounds.a+.079:bounds.c+.079,hi=axis==='x'?bounds.b-.079:bounds.d-.079;
  const events=[lo,hi,...e.ranges.flat(),...cuts.flat()].filter(x=>x>=lo-eps&&x<=hi+eps).map(snap).sort((a,b)=>a-b);
  const unique=[...new Set(events)];let cur=null;
  for(let i=1;i<unique.length;i++){const a=unique[i-1],b=unique[i],m=(a+b)/2;if(b-a<eps)continue;
   const covered=e.ranges.some(r=>m>r[0]-eps&&m<r[1]+eps),blocked=cuts.some(r=>m>r[0]+eps&&m<r[1]-eps);
   if(covered&&!blocked){if(cur&&Math.abs(cur.b-a)<eps)cur.b=b;else{cur={axis,k,n,a,b};output.push(cur);}}else cur=null;
  }
 }
 return output;
}
function modertonInteriorTrim(b,f,emit,rgb){
 const y=f.y, bounds={a:b.x-b.w/2,b:b.x+b.w/2,c:b.z-b.d/2,d:b.z+b.d/2};
 const publicSpace=!!(b.bank||b.aurora||b.kiosk||b.mcd),baseCol=rgb(b.type==='gym'?'4e6063':b.bank?'9aa9a0':b.aurora?'b0b7b2':b.mcd?'74665a':b.civic?'bcb3a4':'e0d6c6'),capCol=rgb(b.type==='gym'?'819391':'f2ece2'),shadow=baseCol.map(v=>v*.82);
 const walls=(h)=>f.opaqueBoxes.filter(o=>o.kind==='wall'&&o.y-o.h<=y+h+.0001&&o.y+o.h>=y+h-.0001).map(o=>({a:o.x-o.w,b:o.x+o.w,c:o.z-o.d,d:o.z+o.d}));
 const endpoint=(e,u)=>e.axis==='x'?[u,e.k]:[e.k,u];
 const normal=e=>e.axis==='x'?[0,e.n]:[e.n,0];
 const near=(a,b)=>Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1])<.001;
 const trimAt=(height,profile,colors)=>{
  const edges=modertonTrimEdges(walls(height),bounds);
  const vertices=new Map(),key=p=>p.map(v=>Math.round(v*1000)).join(':');
  for(const e of edges)for(const u of [e.a,e.b]){const k=key(endpoint(e,u));if(!vertices.has(k))vertices.set(k,[]);vertices.get(k).push(e);}
  for(const e of edges){
   const same=e.axis==='x',n=normal(e);let runs=[[e.a,e.b]];
   if(height<.25){
    const cut=(a,b)=>{runs=runs.flatMap(([l,r])=>b<=l||a>=r?[[l,r]]:[[l,Math.min(a,r)],[Math.max(b,l),r]].filter(([u,v])=>v-u>.001));};
    for(const d of f.doors){const center=same?d.x:d.z,cross=same?d.z:d.x;
     if(d.axis===e.axis&&Math.abs(e.k-cross)<.25)cut(center-d.width/2-.065,center+d.width/2+.065);
     else if(d.axis!==e.axis&&Math.abs(e.k-cross)<d.width/2+.12)cut(center-.17,center+.17);
    }
    if(!publicSpace&&same&&Math.abs(e.k-(b.z-b.front*b.d/2))<.32)cut(b.x-.81,b.x+.81);
   }
   for(const [a,c] of runs){if(c-a<.025)continue;
    const corner=(u,original)=>{if(Math.abs(u-original)>.001)return null;const p=endpoint(e,u),others=(vertices.get(key(p))||[]).filter(o=>o!==e&&o.axis!==e.axis&&[o.a,o.b].some(v=>near(p,endpoint(o,v))));return others.length===1?normal(others[0]):null;};
    const ca=corner(a,e.a),cb=corner(c,e.b);
    const P=(u,h,t,other)=>{const p=endpoint(e,u);return [p[0]+t*(n[0]+(other?.[0]||0)),y+h,p[1]+t*(n[1]+(other?.[1]||0))];};
    for(let i=1;i<profile.length;i++){
     const [h0,t0]=profile[i-1],[h1,t1]=profile[i],A=P(a,h0,t0,ca),B=P(c,h0,t0,cb),C=P(c,h1,t1,cb),D=P(a,h1,t1,ca);
     const len=Math.hypot(h1-h0,t1-t0)||1,nn=[n[0]*(h1-h0)/len,-(t1-t0)/len,n[1]*(h1-h0)/len];
     emit(A,B,C,D,nn,colors[i-1]||colors[0]);
    }
    for(const [u,m,sgn] of [[a,ca,-1],[c,cb,1]])if(!m){
     const P0=P(u,profile[0][0],0,null),N=same?[sgn,0,0]:[0,0,sgn];
     for(let i=1;i<profile.length;i++)emit(P0,P(u,...profile[i-1],null),P(u,...profile[i],null),null,N,baseCol);
    }
   }
  }
 };
 trimAt(.105,[[.044,0],[.044,.021],[.056,.027],[.127,.027],[.147,.016],[.152,0]],[shadow,baseCol,baseCol,capCol,capCol]);
 if(!publicSpace)trimAt(2.73,[[2.64,0],[2.65,.018],[2.67,.028],[2.75,.028],[2.795,.012],[2.795,0]],[capCol,capCol,capCol,capCol,capCol]);
}
