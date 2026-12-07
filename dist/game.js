(()=>{'use strict';
var cityAudio=null,cityLife=null;
const npcDialogueAI=modertonDialogueAI();
// Chrome on Windows can pay an extra resolve cost when compositing the game canvas.
function useDesktopCanvasAntialiasing(mobile,navigator){
 if(mobile||!/Windows NT/.test(navigator.userAgent))return !mobile;
 const brands=navigator.userAgentData?.brands;
 const chrome=brands?.length?brands.some(({brand})=>brand==='Google Chrome'):
  /Chrome\//.test(navigator.userAgent)&&!/(?:Edg|OPR|Vivaldi|YaBrowser|SamsungBrowser)\//.test(navigator.userAgent);
 return !chrome;
}
const $=id=>document.getElementById(id),mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0,cv=$('world'),realGL=cv.getContext('webgl',{antialias:useDesktopCanvasAntialiasing(mobile,navigator),alpha:false, powerPreference:'high-performance'}),fallback=!realGL,ctx=fallback?cv.getContext('2d'):null,gl=realGL||new Proxy({}, {get:(o,k)=>k==='getShaderParameter'||k==='getProgramParameter'?()=>true:k==='createShader'||k==='createProgram'||k==='createBuffer'?()=>({}):()=>{}});
const {VS, FS, shadowUniforms, shadowLighting, waterUniforms, waterHelpers}=modertonWorldShaders;
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s;}const fullFragmentPrecision=!realGL||Boolean(gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision);
let supportsSunShadows=Boolean(realGL&&fullFragmentPrecision);
let supportsRainMirror=Boolean(realGL);
function worldProgram(shadows, water){
 let fragmentSource=shadows?FS:FS.replace(shadowUniforms,'').replace(shadowLighting,'float sunVisibility(vec3 normal,float sunFacing){return 1.;}');
 if(!water)fragmentSource=fragmentSource.replace(waterUniforms,'').replace(waterHelpers,`
  bool clippedWaterMirror(vec3 p,vec3 n){return false;}
  float rainAmount(){return 0.;}
  vec2 fountainCenter(){return vec2(0.);}
  bool hasWaterDetail(){return false;}
  bool drawingWaterMirror(){return false;}
  vec4 reflectedStreet(vec2 ripple,bool walkway,float grazing){return vec4(0.);}
 `);
 if(!fullFragmentPrecision)fragmentSource=fragmentSource.replace('highp','mediump');
 const vertex=shader(gl.VERTEX_SHADER,VS),fragment=shader(gl.FRAGMENT_SHADER,fragmentSource);
 const program=gl.createProgram();
 gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
 gl.deleteShader(vertex);gl.deleteShader(fragment);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS)){
  const reason=gl.getProgramInfoLog(program);gl.deleteProgram(program);throw Error(reason);
 }
 return program;
}
let prog;
try{prog=worldProgram(supportsSunShadows,supportsRainMirror);}
catch(e){
 supportsRainMirror=false;
 try{prog=worldProgram(supportsSunShadows,false);}
 catch(error){if(!supportsSunShadows)throw error;supportsSunShadows=false;prog=worldProgram(false,false);}
}
gl.useProgram(prog);const loc={};for(const n of ['aPos','aNormal','aColor','aGlow'])loc[n]=gl.getAttribLocation(prog,n);for(const n of ['uVP','uEye','uFog','uSun','uDay','uIndoor','uGlass','uLamp','uSunTint','uSkyTint','uDirect','uLite','uHigh','uCityLights','uStreetContact','uSunShadow','uPrevSunShadow','uShadowOptions','uShadowMatrix','uPrevShadowMatrix','uInteriorBox','uRoomHalf','uBuildingPower','uActor','uBones[0]','uFace','uEyeMotion','uVehicle','uCarPose','uWheelRoll','uWaterTime','uWet','uPuddleScene','uWalkMirror','uRainMirror','uFountainCenter','uMirrorTexel'])loc[n]=gl.getUniformLocation(prog,n);gl.enable(gl.DEPTH_TEST);
// Sky is rendered as an infinitely distant spherical panorama, never as a world box.
const skyVS=`attribute vec2 p;varying vec2 uv;void main(){uv=p;gl_Position=vec4(p,1.,1.);}`;
const skyFS=`precision highp float;varying vec2 uv;uniform vec3 forward,right,up,sunDir,moonDir;uniform vec2 lens;uniform float daylight,twilight,clockTime,cloudCover,skyQuality;uniform sampler2D cloudTex;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){vec3 d=normalize(forward+right*uv.x*lens.x+up*uv.y*lens.y);float y=max(d.y,0.);float horizon=pow(1.-y,4.);float sd=max(dot(d,sunDir),0.);float warm=twilight*(.42+.58*pow(sd,3.));
vec3 day=mix(vec3(.13,.38,.73),vec3(.68,.82,.94),horizon);vec3 night=mix(vec3(.020,.030,.090),vec3(.19,.16,.30),pow(horizon,.72));vec3 c=mix(night,day,daylight);c=mix(c,vec3(.98,.41,.20),warm*pow(1.-y,5.)*.80);c+=vec3(.22,.10,.04)*twilight*pow(sd,18.);
if(skyQuality<.5){
 float disc=smoothstep(.99970,.99992,sd)*smoothstep(-.035,.015,sunDir.y);
 float moonDisc=smoothstep(.99973,.99993,dot(d,moonDir))*smoothstep(-.03,.02,moonDir.y);
 c+=vec3(1.,.84,.58)*disc+vec3(.65,.74,.90)*moonDisc*(1.-daylight);
 c=mix(c,vec3(.36,.43,.48)*(.20+.80*daylight),cloudCover*.72);
 gl_FragColor=vec4(clamp(c,0.,1.),1.);return;
}
// A spherical star field stays fixed when the camera rotates.
vec2 st=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5)*vec2(760.,380.);vec2 cell=floor(st),f=fract(st);float r=h(cell);vec2 center=vec2(.22+.56*h(cell+7.),.22+.56*h(cell+19.));float star=(1.-smoothstep(.04,.15,length(f-center)))*step(.982,r);float nightVis=(1.-smoothstep(.01,.35,daylight))*(1.-.8*twilight)*smoothstep(.0,.16,y);c+=vec3(.84,.90,1.)*star*nightVis*(.8+.45*h(cell+27.));
// Moving cumulus texture: multiple scales, directional illuminated edges.
vec2 p=d.xz/(max(y,0.)+.26)*.24+vec2(clockTime*.028,clockTime*.009);float n=texture2D(cloudTex,p).r;float detail=texture2D(cloudTex,p*2.71+vec2(.31,.12)).r;float density=n*.78+detail*.22;float cloud=smoothstep(.49,.69,density)*smoothstep(.005,.12,y);float edge=texture2D(cloudTex,p+sunDir.xz*.024).r;float shading=clamp(.54+1.9*(n-edge),.24,1.);vec3 cloudDay=mix(vec3(.56,.65,.76),vec3(1.,.98,.93),shading);vec3 cloudNight=mix(vec3(.085,.095,.17),vec3(.23,.18,.30),shading);vec3 clouds=mix(cloudNight,cloudDay,daylight);clouds=mix(clouds,vec3(.98,.47,.26)*(.65+.35*shading),warm*.67);
if(skyQuality>1.5){
 vec2 cirrusUV=d.xz/(y+.32)*.49+vec2(-clockTime*.013,clockTime*.012);
 float cirrus=texture2D(cloudTex,cirrusUV*vec2(.84,2.85)).r;
 cirrus*=.66+.34*texture2D(cloudTex,cirrusUV*2.6).r;
 float veil=smoothstep(.32,.64,cirrus)*smoothstep(.015,.30,y);
 c=mix(c,mix(vec3(.12,.16,.26),vec3(.95,.89,.82),daylight),veil*(.18+.15*warm));
 float rim=smoothstep(.42,.70,n-edge+.46)*smoothstep(.05,.57,sd);
 clouds+=vec3(1.,.60,.31)*rim*(twilight*.53+daylight*.21);
 c+=vec3(1.,.58,.32)*pow(sd,9.)*warm*.21*(1.-cloudCover*.65);
}
if(skyQuality>2.5){
 float horizonBand=exp(-y*9.)*smoothstep(-.025,.04,d.y);
 float sunHaze=pow(sd,5.)*(.14+.28*twilight)*(1.-cloudCover*.75);
 c+=vec3(.93,.52,.26)*horizonBand*sunHaze;
 clouds+=vec3(.12,.15,.26)*pow(max(dot(d,moonDir),0.),18.)*(1.-daylight)*shading;
}
if(skyQuality>3.5&&d.y>-.015){
 // Integrate cloud opacity from several planes and light each one from the sun side.
 float t=clockTime*.019;
 vec3 cloudAccum=vec3(0.);
 float transmittance=1.;
 float coverage=mix(.57,.37,cloudCover);
 for(int layer=0;layer<8;layer++){
  float hgt=float(layer)/7.;
  vec2 uvLayer=d.xz/(y+.18)*(.16+.14*hgt)+vec2(t,t*.38)+vec2(0.24,0.37)*hgt;
  float cell=texture2D(cloudTex,uvLayer).r;
  float fine=texture2D(cloudTex,uvLayer*2.8+vec2(.21,.07)).r;
  float density3=cell*.78+fine*.22;
  float falloff=sin((.12+hgt*.76)*3.14159);
  float opacity=smoothstep(coverage,coverage+.14,density3)*falloff*.36;
  float towardSun=texture2D(cloudTex,uvLayer+sunDir.xz*(.047+.018*hgt)).r;
  float silver=smoothstep(.06,.49,density3-towardSun+.11*sd);
  vec3 shaded=mix(vec3(.32,.40,.53),vec3(.71,.74,.78),hgt);
  vec3 brightCloud=mix(vec3(.96,.98,1.),vec3(1.,.70,.49),warm);
  vec3 layerColor=mix(shaded,brightCloud,clamp(.35+.71*silver,0.,1.));
  layerColor=mix(vec3(.085,.115,.19)*(1.+.65*silver),layerColor,daylight);
  cloudAccum+=layerColor*opacity*transmittance;
  transmittance*=1.-opacity;
 }
 float cloudHorizon=smoothstep(.015,.18,y);
 float opacityTotal=1.-transmittance;
 clouds=mix(clouds,cloudAccum/max(opacityTotal,.001),.92);
 cloud=max(cloud*.37,opacityTotal*cloudHorizon);
 c=mix(c,c*vec3(.84,.99,1.13),daylight*(1.-cloudCover)*smoothstep(.06,.55,y)*.72);
}
if(skyQuality>4.5){
 float backlight=pow(sd,4.)*daylight;
 clouds=mix(clouds*vec3(.83,.90,1.03),clouds*vec3(1.07,1.04,.99),clamp(shading+backlight*.28,0.,1.));
 c=mix(c,c*vec3(.87,.98,1.12),daylight*smoothstep(.06,.62,y)*.52);
}
float moonDot=dot(d,moonDir);float moon= smoothstep(.99984,.99994,moonDot)*smoothstep(-.035,.04,moonDir.y);float moonHalo=pow(max(moonDot,0.),24.);float crater=.82+.18*texture2D(cloudTex,d.xz*53.).r;c+=vec3(.76,.86,1.)*(moon*crater+pow(max(moonDot,0.),170.)*.10)*nightVis;c+=vec3(.10,.14,.24)*moonHalo*nightVis*.55;
float sunVisible=smoothstep(-.035,.015,sunDir.y);float sunDisc=smoothstep(.99978,.99994,sd)*sunVisible;float glow=(pow(sd,24.)*.12+pow(sd,250.)*.30)*sunVisible;vec3 sunColor=mix(vec3(1.,.56,.25),vec3(1.,.98,.80),smoothstep(.0,.38,sunDir.y));c+=sunColor*(glow+sunDisc*1.7);c=mix(c,clouds,cloud*.92);c=mix(vec3(.07,.09,.14)*(0.45+.55*daylight)+vec3(.10,.06,.10)*nightVis*.35,c,smoothstep(-.13,.018,d.y));c=mix(c,vec3(.40,.47,.52)*(.18+.82*daylight)*(.83+.25*density),cloudCover*.82);gl_FragColor=vec4(clamp(c,0.,1.),1.);}`;
let skyProgram=null,skyBuffer=null,cloudTexture=null,skyLoc={};
function setupSky(){if(!realGL)return;try{skyProgram=gl.createProgram();gl.attachShader(skyProgram,shader(gl.VERTEX_SHADER,skyVS));gl.attachShader(skyProgram,shader(gl.FRAGMENT_SHADER,gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision===0?skyFS.replace('highp','mediump'):skyFS));gl.linkProgram(skyProgram);if(!gl.getProgramParameter(skyProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(skyProgram));skyBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);skyLoc.p=gl.getAttribLocation(skyProgram,'p');for(const k of ['forward','right','up','sunDir','moonDir','lens','daylight','twilight','clockTime','cloudTex','cloudCover','skyQuality'])skyLoc[k]=gl.getUniformLocation(skyProgram,k);
// Seamless, embedded fractal texture. No network or image loading is required.
const size=256,bytes=new Uint8Array(size*size);let seed=1729;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};const grids=[4,8,16,32,64,128].map(n=>({n,a:Float32Array.from({length:n*n},rand)}));const weights=[.33,.25,.18,.12,.075,.045];function sample(g,x,y){let a=x*g.n,b=y*g.n,i=Math.floor(a),j=Math.floor(b),u=a-i,v=b-j;u=u*u*(3-2*u);v=v*v*(3-2*v);let get=(p,q)=>g.a[((q%g.n+g.n)%g.n)*g.n+((p%g.n+g.n)%g.n)];return (get(i,j)*(1-u)+get(i+1,j)*u)*(1-v)+(get(i,j+1)*(1-u)+get(i+1,j+1)*u)*v;}for(let y=0;y<size;y++)for(let x=0;x<size;x++){let v=0;for(let i=0;i<grids.length;i++)v+=weights[i]*sample(grids[i],x/size,y/size);bytes[y*size+x]=Math.round(Math.max(0,Math.min(1,(v-.5)*1.7+.5))*255);}cloudTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,cloudTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,size,size,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,bytes);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.REPEAT);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.REPEAT);gl.generateMipmap(gl.TEXTURE_2D);gl.useProgram(prog);}catch(e){console.warn('Sky shader unavailable:',e);skyProgram=null;gl.useProgram(prog);}}
function atmosphere(t){let angle=(t-360)/1440*2*Math.PI;const sun=norm([Math.cos(angle)*.9,Math.sin(angle),.30]),moon=norm([-sun[0],-sun[1],-.35]);let elevation=sun[1],daylight=clamp((elevation+.15)/.35,0,1);daylight=daylight*daylight*(3-2*daylight);let direct=clamp((elevation+.02)/.32,0,1);direct=direct*direct*(3-2*direct);let twilight=Math.exp(-Math.pow((elevation+.02)/.17,2));let moonGlow=clamp((moon[1]+.12)/.28,0,1)*(1-daylight);let tint=[.78+.22*daylight+.18*twilight,.70+.28*daylight+.08*twilight,.86+.14*daylight];let skyTint=[.16+.57*daylight+.10*moonGlow,.24+.55*daylight+.14*moonGlow,.34+.66*daylight+.28*moonGlow];let fog=[.025+.56*daylight+.10*twilight+.03*moonGlow,.038+.62*daylight+.08*twilight+.05*moonGlow,.090+.72*daylight+.16*twilight+.16*moonGlow];return {sun,moon,daylight,direct,twilight,tint:tint.map(v=>clamp(v,0,1)),skyTint:skyTint.map(v=>clamp(v,0,1)),fog:fog.map(v=>clamp(v,0,1))};}
function drawSky(a,puddleReflection=false){if(!skyProgram)return;const f=[Math.sin(player.yaw)*Math.cos(player.pitch),Math.sin(player.pitch),Math.cos(player.yaw)*Math.cos(player.pitch)],r=norm(cross(f,[0,1,0])),u=cross(r,f),q=Math.tan(Math.PI/5.5);gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(false);gl.useProgram(skyProgram);gl.bindBuffer(gl.ARRAY_BUFFER,skyBuffer);gl.enableVertexAttribArray(skyLoc.p);gl.vertexAttribPointer(skyLoc.p,2,gl.FLOAT,false,0,0);for(const [k,v] of Object.entries({forward:f,right:r,up:u,sunDir:a.sun,moonDir:a.moon}))gl.uniform3fv(skyLoc[k],puddleReflection&&(k==='forward'||k==='right'||k==='up')?[v[0],-v[1],v[2]]:v);gl.uniform2f(skyLoc.lens,q*cv.width/cv.height,q);gl.uniform1f(skyLoc.cloudCover,weather.cloud);gl.uniform1f(skyLoc.skyQuality,fastMode?0:megaMaxMode?5:megaMode?4:maxMode?3:highMode?2:1);gl.uniform1f(skyLoc.daylight,a.daylight);gl.uniform1f(skyLoc.twilight,a.twilight);gl.uniform1f(skyLoc.clockTime,a.clock/60);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,cloudTexture);gl.uniform1i(skyLoc.cloudTex,0);gl.drawArrays(gl.TRIANGLES,0,3);gl.disableVertexAttribArray(skyLoc.p);gl.depthMask(true);gl.depthFunc(gl.LESS);gl.useProgram(prog);}
setupSky();
let seed=923;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296},clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),pick=a=>a[Math.floor(rnd()*a.length)],dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z),rgb=h=>[parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255];
const S=[],D=[],colliders=[],places=[],roads=[-90,-45,0,45,90];
const roadEdge=95,carLimit=92;let trafficReady=false;const trafficParking=[{id:0,x:114,z:51.8,owner:null},{id:1,x:126,z:51.8,owner:null}];const trafficBay=(x,z)=>x>=110&&x<=130&&z>=50&&z<=53.6;
const eastConnections=[-45,0,45];
const mainRoadAt=(x,z)=>(Math.abs(x)<=roadEdge&&Math.abs(z)<=roadEdge&&roads.some(r=>Math.abs(x-r)<=5||Math.abs(z-r)<=5))||(x>=roadEdge&&x<=100&&eastConnections.some(r=>Math.abs(z-r)<=5));const col={road:rgb('343e47'),walk:rgb('a2a4a2'),grass:rgb('577a51'),white:rgb('dfdfd1'),yellow:rgb('d6bb6c'),dark:rgb('24323c'),window:rgb('83b4c1'),lit:rgb('ffe5a1')};
function tri(a,b,c,n,color,g=0,out=S){for(const p of [a,b,c])out.push(...p,...n,...color,g)}function quad(a,b,c,d,n,color,g=0,out=S){tri(a,b,c,n,color,g,out);tri(a,c,d,n,color,g,out)}
function box(x,y,z,w,h,d,c,g=0,out=S,angle=0){const co=Math.cos(angle),si=Math.sin(angle),v=(a,b,k)=>[x+a*co-k*si,y+b,z+a*si+k*co],n=(a,b,k)=>[a*co-k*si,b,a*si+k*co],a=w/2,b=h/2,k=d/2;const p=[v(-a,-b,-k),v(a,-b,-k),v(a,b,-k),v(-a,b,-k),v(-a,-b,k),v(a,-b,k),v(a,b,k),v(-a,b,k)];for(const [ids,nn] of [[[0,1,2,3],n(0,0,-1)],[[5,4,7,6],n(0,0,1)],[[4,0,3,7],n(-1,0,0)],[[1,5,6,2],n(1,0,0)],[[3,2,6,7],n(0,1,0)],[[4,5,1,0],n(0,-1,0)]])quad(...ids.map(i=>p[i]),nn,c,g,out)}
// Continuous window frame: only exposed surfaces, with two individually fitted panes.
// u = horizontal along facade; v = height; depth = outward from the wall centre.
function emitBuildingWindow(level,axis,side,x,z,y,a,b,lo,hi,wallThickness,t,frameColor,sillColor,glassColor,panoramic=false){
 const m=(a+b)/2,mullion=.030,embed=.009,depth=wallThickness/2+.039;
 const mesh=level.mesh,glass=level.glassMesh,start=mesh.length,glassStart=glass.length;
 const point=(u,v,k)=>axis==='x'?[x+u,y+v,z+side*k]:[x+side*k,y+v,z+u];
 const normal=(u,v,k)=>axis==='x'?[u,v,side*k]:[side*k,v,u];
 const face=(p,n,c,out=mesh,g=0)=>quad(...p.map(a=>point(...a)),normal(...n),c,g,out);
 const aa=a-embed,bb=b+embed,ll=lo-embed,hh=hi+embed,L=lo+t,H=hi-t;
 const spans=[[a+t,m-mullion],[m+mullion,b-t]];
 // Outer faces have no seams across the sill, header, or jambs.
 for(const k of [-depth,depth]){
  const r=(u0,u1,v0,v1)=>face([[u0,v0,k],[u1,v0,k],[u1,v1,k],[u0,v1,k]],[0,0,Math.sign(k)],frameColor);
  r(aa,bb,ll,L);r(aa,bb,H,hh);r(aa,a+t,L,H);r(m-mullion,m+mullion,L,H);r(b-t,bb,L,H);
 }
 const vertical=(u,v0,v1,n)=>face([[u,v0,-depth],[u,v0,depth],[u,v1,depth],[u,v1,-depth]],[n,0,0],frameColor);
 const horizontal=(v,u0,u1,n)=>face([[u0,v,-depth],[u1,v,-depth],[u1,v,depth],[u0,v,depth]],[0,n,0],frameColor);
 // Perimeter is slightly embedded in masonry; no coplanar wall/frame interface.
 vertical(aa,ll,hh,-1);vertical(bb,ll,hh,1);horizontal(ll,aa,bb,-1);horizontal(hh,aa,bb,1);
 for(const [A,B] of spans){vertical(A,L,H,1);vertical(B,L,H,-1);horizontal(L,A,B,1);horizontal(H,A,B,-1);
  // Pane edges extend 2 mm into the solid frame and cannot leave pinholes.
  const e=.002;face([[A-e,L-e,0],[B+e,L-e,0],[B+e,H+e,0],[A-e,H+e,0]],[0,0,1],glassColor,glass,.2);
 }
 // One exterior sill, embedded into the wall and lower frame, with a sloped top.
 // All surfaces are at distinct coordinates; no decorative strips or floating ends.
 if(!panoramic){const u0=a-.045,u1=b+.045,k0=wallThickness/2-.012,k1=depth+.075;
 const bot=lo-.044,v0=lo+.017,v1=lo-.004;
 face([[u0,bot,k0],[u1,bot,k0],[u1,bot,k1],[u0,bot,k1]],[0,-1,0],sillColor);
 face([[u0,bot,k1],[u1,bot,k1],[u1,v1,k1],[u0,v1,k1]],[0,0,1],sillColor);
 face([[u0,bot,k0],[u0,bot,k1],[u0,v1,k1],[u0,v0,k0]],[-1,0,0],sillColor);
 face([[u1,bot,k1],[u1,bot,k0],[u1,v0,k0],[u1,v1,k1]],[1,0,0],sillColor);
 face([[u0,v0,k0],[u1,v0,k0],[u1,v1,k1],[u0,v1,k1]],norm([0,k1-k0,v0-v1]),sillColor);
 // The rear face is buried in the masonry, so it is deliberately omitted.
 }
 const center=point(m,(lo+hi)/2,0);
 level.windows.push({axis,side,x:center[0],y:center[1],z:center[2],width:b-a,lo:y+lo,hi:y+hi,glassStart,glassEnd:glass.length,frameStart:start,frameEnd:mesh.length,frameDepth:depth,wallThickness,frameWidth:t,mullion,spanCount:spans.length});
}

// Shared finished surface heights, used by scenery, NPCs and camera.
const roadY=.005,paveY=.22,parkY=paveY,pathY=paveY;
const publicSeats=[],publicBins=[];let fountainWaterCenter=null;const fountainSurface=[];
const parks=[],parkSpots=[],parkGeometryAudit={tiles:[],flowers:[],courts:[]};
const courtLayout={a:-7.1,b:-7.1,w:5.5,d:5.5};
function onCourt(a,b){return Math.abs(a-courtLayout.a)<courtLayout.w/2&&Math.abs(b-courtLayout.b)<courtLayout.d/2;}
function parkPath(a,b){const x=Math.abs(a),z=Math.abs(b);return x<=1.3||z<=1.3||(x<=4&&z<=4)||(x<=12&&z<=12&&(x>=10||z>=10));}
function parkAt(a){return parks.find(p=>Math.abs(a.x-p.x)<=14.5&&Math.abs(a.z-p.z)<=14.5)||null;}

// Extension of the existing 10 m streets, not a road hidden beneath the square.
const civicRoadRects=[{x:120,z:-45,w:40,d:10},{x:120,z:0,w:40,d:10},{x:135,z:-22.5,w:10,d:35}];
// Continuous pedestrian connection between the bank apron and the north sidewalk of McDonald’s.
const bankSouthLink={x:112.5,z:33.5,w:35,d:7};
const civicPaveRects=[{x:112.5,z:-22.5,w:35,d:35},{x:141.5,z:-22.5,w:3,d:61},{x:117.5,z:-51.5,w:45,d:3},{x:117.5,z:6.5,w:45,d:3},bankSouthLink];
// Crossings are derived from the completed road graph below.
function inSurface(x,z,r){return Math.abs(x-r.x)<=r.w/2&&Math.abs(z-r.z)<=r.d/2;}
function civicRoadAt(x,z){return civicRoadRects.some(r=>inSurface(x,z,r));}
const bankPave={x:112.5,z:19,w:35,d:22},officePave={x:112.5,z:-66,w:35,d:26},mcdPave={x:112.5,z:67.5,w:35,d:35},mcdNorthWalk={x:112.5,z:38.5,w:35,d:3},auroraPave={x:147.5,z:67.5,w:35,d:35},auroraNorthWalk={x:147.5,z:38.5,w:35,d:3};
function civicPaveAt(x,z){return civicPaveRects.some(r=>inSurface(x,z,r))||inSurface(x,z,bankPave)||inSurface(x,z,officePave)||inSurface(x,z,mcdPave)||inSurface(x,z,mcdNorthWalk)||inSurface(x,z,auroraPave)||inSurface(x,z,auroraNorthWalk);}

// Four residential outskirts, at the same height as the existing sidewalks.
// Shared residential lanes are pedestrian surfaces; existing motor traffic graph is unchanged.

// Two complete suburban block rings, preserving the established commercial district.
const suburbBlocks=[],suburbEdges=[],suburbJunctions=[],suburbCrossings=[],suburbRoadRects=[];
const suburbNodeMap=new Map(),suburbEdgeKeys=new Set(),suburbKey=(x,z)=>x+','+z;
function suburbNode(x,z){const k=suburbKey(x,z);if(!suburbNodeMap.has(k)){const n={x,z,arms:[]};suburbNodeMap.set(k,n);suburbJunctions.push(n);}return suburbNodeMap.get(k);}
function suburbEdge(x,z,X,Z){
 const key=[suburbKey(x,z),suburbKey(X,Z)].sort().join('|');if(suburbEdgeKeys.has(key))return;suburbEdgeKeys.add(key);
 const a=suburbNode(x,z),b=suburbNode(X,Z),dx=Math.sign(X-x),dz=Math.sign(Z-z);
 a.arms.push([dx,dz]);b.arms.push([-dx,-dz]);
 if([x,X,z,Z].every(v=>v>=-90&&v<=90))return;
 suburbEdges.push({x,z,X,Z});suburbRoadRects.push({x:(x+X)/2,z:(z+Z)/2,w:dx?Math.abs(X-x)-10:10,d:dz?Math.abs(Z-z)-10:10});
}
for(let z=-180;z<180;z+=45)for(let x=-180;x<270;x+=45){
 if(x>=-90&&x<180&&z>=-90&&z<90)continue;
 suburbBlocks.push({x:x+22.5,z:z+22.5,w:35,d:35,ring:x===-180||x===225||z===-180||z===135?2:1});
 suburbEdge(x,z,x+45,z);suburbEdge(x,z+45,x+45,z+45);suburbEdge(x,z,x,z+45);suburbEdge(x+45,z,x+45,z+45);
}
// Eastern civic infill. Append edges to preserve every existing traffic edge ID.
const eastInfillEdges=[[135,-90,135,-45],[135,-45,180,-45],[135,0,180,0],[160,45,180,45]];
for(const e of eastInfillEdges)suburbEdge(...e);
// Existing civic links participate in signal placement, without duplicating
// their geometry or their already registered traffic links.
for(const [x,z,dx,dz] of [[135,-45,-1,0],[135,-45,0,1],[135,0,-1,0],[135,0,0,-1],[160,45,-1,0]]){
 const n=suburbNode(x,z);if(!n.arms.some(a=>a[0]===dx&&a[1]===dz))n.arms.push([dx,dz]);
}
for(const n of suburbJunctions){
 if(!(Math.abs(n.x)<=90&&Math.abs(n.z)<=90)&&!civicRoadAt(n.x,n.z)&&!(n.x===160&&n.z===45))suburbRoadRects.push({x:n.x,z:n.z,w:10,d:10});
}

// Cut pavement rectangles at the road edges instead of laying roads beneath
// a higher sidewalk. Rectangles tile the remaining land without overlapping.
function subtractSurface(a,b){
 const l=a.x-a.w/2,r=a.x+a.w/2,t=a.z-a.d/2,d=a.z+a.d/2,L=Math.max(l,b.x-b.w/2),R=Math.min(r,b.x+b.w/2),T=Math.max(t,b.z-b.d/2),D=Math.min(d,b.z+b.d/2);
 if(R-L<1e-7||D-T<1e-7)return [a];
 const out=[];function add(x0,x1,z0,z1){if(x1-x0>1e-7&&z1-z0>1e-7)out.push({x:(x0+x1)/2,z:(z0+z1)/2,w:x1-x0,d:z1-z0});}
 add(l,L,t,d);add(R,r,t,d);add(L,R,t,T);add(L,R,D,d);return out;
}
function subtractSurfaces(areas,cuts){for(const cut of cuts)areas=areas.flatMap(a=>subtractSurface(a,cut));return areas;}
const eastInfillRoads=eastInfillEdges.map(([x,z,X,Z])=>({x:(x+X)/2,z:(z+Z)/2,w:x===X?10:Math.abs(X-x)-10,d:z===Z?10:Math.abs(Z-z)-10}));
const eastOldSidewalks=civicPaveRects.slice(1);
civicPaveRects.splice(1,civicPaveRects.length-1,...subtractSurfaces(eastOldSidewalks,eastInfillRoads));
const outerWalks=[{x:45,z:-186.5,w:460,d:3},{x:45,z:186.5,w:460,d:3},{x:-186.5,z:0,w:3,d:376},{x:276.5,z:0,w:3,d:376}];
const oldEastWalks=subtractSurfaces([{x:135,z:-83,w:80,d:4},{x:172.5,z:0,w:5,d:170},{x:167.5,z:82.5,w:5,d:5}],eastInfillRoads);
// Reserve the complete existing plots; the four new streets connect to them,
// and no new building or household is created.
const eastOccupied=[...civicRoadRects,...civicPaveRects,...oldEastWalks,
 {x:112.5,z:-66,w:35,d:26},{x:112.5,z:22.4,w:35,d:29.2},{x:147.5,z:22.4,w:35,d:29.2},
 {x:130,z:45,w:70,d:10},{x:130,z:38.5,w:70,d:3},{x:130,z:67.5,w:70,d:35}];
const eastVacantPlots=subtractSurfaces([{x:135,z:0,w:80,d:170}],[...eastOccupied,...eastInfillRoads]);
const suburbAreas=[...suburbBlocks,...outerWalks,...oldEastWalks,...eastVacantPlots];
// Static geometry index: exact rectangle tests, with no coordinate rounding of the result.
function makeSurfaceIndex(rects,size=16){
 const bins=new Map(),key=(i,j)=>i*65536+j;
 for(const p of rects)for(let i=Math.floor((p.x-p.w/2)/size);i<=Math.floor((p.x+p.w/2)/size);i++)for(let j=Math.floor((p.z-p.d/2)/size);j<=Math.floor((p.z+p.d/2)/size);j++){
  const k=key(i,j);let list=bins.get(k);if(!list)bins.set(k,list=[]);list.push(p);
 }
 return (x,z)=>bins.get(key(Math.floor(x/size),Math.floor(z/size)))||EMPTY_SURFACE;
}
const EMPTY_SURFACE=[];
const suburbRoadIndex=makeSurfaceIndex(suburbRoadRects),suburbAreaIndex=makeSurfaceIndex(suburbAreas);
const suburbRoadAt=(x,z)=>suburbRoadIndex(x,z).some(p=>inSurface(x,z,p));
// One shared crossing layout. A straight-through graph subdivision is not a junction.
function makeCityCrossings(){
 const nodes=new Map(),get=(x,z)=>{const key=suburbKey(x,z);if(!nodes.has(key))nodes.set(key,{x,z,arms:new Map()});return nodes.get(key);};
 function connect(x,z,X,Z){const dx=Math.sign(X-x),dz=Math.sign(Z-z);get(x,z).arms.set(dx+','+dz,[dx,dz]);get(X,Z).arms.set(-dx+','+-dz,[-dx,-dz]);}
 for(const x of roads)for(const z of roads){if(x<90)connect(x,z,x+45,z);if(z<90)connect(x,z,x,z+45);}
 for(const e of [[90,-45,135,-45],[135,-45,135,0],[135,0,90,0],[90,45,160,45]])connect(...e);
 for(const e of suburbEdges)connect(e.x,e.z,e.X,e.Z);
 const out=[];
 for(const n of nodes.values()){
  const arms=[...n.arms.values()];
  if(arms.length<2||(arms.length===2&&arms[0][0]+arms[1][0]===0&&arms[0][1]+arms[1][1]===0))continue;
  for(const [dx,dz] of arms)out.push({x:n.x+dx*6.25,z:n.z+dz*6.25,axis:dx?'x':'z',junctionX:n.x,junctionZ:n.z});
 }
 return out;
}
const cityCrossings=makeCityCrossings();
const crossingStripes=c=>Array.from({length:9},(_,i)=>({x:c.x+(c.axis==='z'?(i-4)*1.05:0),z:c.z+(c.axis==='x'?(i-4)*1.05:0),w:c.axis==='x'?1.7:.55,d:c.axis==='x'?.55:1.7}));
const civicCrossings=cityCrossings.filter(c=>c.x>90&&c.x<180&&Math.abs(c.z)<90);
suburbCrossings.push(...cityCrossings.filter(c=>!mainRoadAt(c.x,c.z)));
const suburbAt=(x,z)=>suburbRoadAt(x,z)||suburbAreaIndex(x,z).some(p=>inSurface(x,z,p));
function suburbSignalArms(x,z,base=[]){return [...new Map([...base,...(suburbNodeMap.get(suburbKey(x,z))?.arms||[])].map(a=>[a.join(','),a])).values()];}

function cityBounds(x,z){return suburbAt(x,z)||(Math.abs(x)<=98&&Math.abs(z)<=98)||(x>=95&&x<=142.8&&z>=-52.8&&z<=7.8)||(x>=95&&x<=130&&z>=7.8&&z<=37)||(x>=95&&x<=130&&z>=-79&&z<=-52.8)||(x>=95&&x<=165&&z>=37&&z<=85)||(x>=130&&x<=165&&z>=7.8&&z<=37);}
function groundHeight(x,z){if(trafficBay(x,z))return roadY;if(civicRoadAt(x,z)||eastInfillRoads.some(r=>inSurface(x,z,r)))return roadY;if(civicPaveAt(x,z))return paveY;if(mainRoadAt(x,z)||suburbRoadAt(x,z))return roadY;if(suburbAt(x,z))return paveY;const i=Math.floor((x+90)/45),j=Math.floor((z+90)/45);if(i<0||i>3||j<0||j>3)return -.04;const a=x-(roads[i]+22.5),b=z-(roads[j]+22.5);if(((i===0&&j===2)||(i===3&&j===1))&&Math.abs(a)<=14.5&&Math.abs(b)<=14.5){if(parkPath(a,b))return pathY;return parkY;}return paveY;}
let pharmacyGround=null;
function actorGround(a){const b=buildingAt(a);if(b?.mcd&&a.stairActive){const st=b.stair,t=clamp((a.z-st.z0)/(st.z1-st.z0),0,1);return base+.044+floorH*(a===player?t:(t<=0?0:Math.min(st.steps,Math.floor(t*st.steps)+1)/st.steps));}if(b?.pharmacy)return b.floors[0].y+.044;const p=pharmacyGround;if(!b&&p&&Math.abs(a.x-p.x)<p.half&&a.z>=p.z&&a.z<=p.edge){const j=clamp(Math.floor((a.z-p.z-p.landing)/p.run),0,p.steps-1);return base+p.rise-j*p.rise/p.steps+.044;}return b?base+(a.floor||0)*floorH+.044:groundHeight(a.x,a.z);}
const groundAudit=[];
function support(kind,x,z,g){groundAudit.push({kind,x,z,bottom:g});}
function bench(x,z,g=groundHeight(x,z)){g=groundHeight(x,z);support("bench",x,z,g);registerPublicSeats(x,z,0,-.035,.4875,"bench",[-.64,.64],-.86);streetSolids.push({x,z,w:1.15,d:.38});const steel=rgb('41494e'),wood=rgb('a37b51');for(const a of [-.83,.83]){box(x+a,g+.21,z,.13,.42,.46,steel);box(x+a,g+.52,z+.24,.09,.75,.09,steel);box(x+a,g+.09,z,.19,.08,.55,steel);}for(let k=0;k<4;k++)box(x,g+.45,z-.235+k*.15,2.3,.075,.125,wood);for(let k=0;k<3;k++)box(x,g+.65+k*.13,z+.29,2.3,.095,.065,wood);box(x,g+.007,z,2.48,.01,.70,rgb('8b908b'));}
function registerPublicSeats(x,z,rot,v,h,kind,slots,front){const c=Math.cos(rot),s=Math.sin(rot);for(const u of slots){const seat={x:x+u*c-v*s,z:z+u*s+v*c,yaw:kind==='buswait'?-rot:Math.PI-rot,relax:true,hipY:h+.075,public:true,id:publicSeats.length,kind};publicSeats.push({x:x+u*c-front*s,z:z+u*s+front*c,seat});}}
const treeRecords=[];
function tree(x,z){const g=groundHeight(x,z);support('tree',x,z,g);streetSolids.push({x,z,w:.24,d:.24});let state=(Math.imul(Math.round(x*100),73856093)^Math.imul(Math.round(z*100),19349663)^98317)>>>0;const rand=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};const H=4.0+rand()*1.25, R=1.25+rand()*.40;const bark=rgb('795d43'),greens=['416c37','557b3e','6e9148','72994f','355e34'].map(rgb);treeRecords.push({x,z,g,H,R});
 function cylinder(a,b,r0,r1,N=9){let axis=norm(b.map((v,i)=>v-a[i])),u=norm(cross(axis,Math.abs(axis[1])>.94?[1,0,0]:[0,1,0])),v=cross(axis,u);const ring=(p,r,t)=>p.map((q,i)=>q+r*(u[i]*Math.cos(t)+v[i]*Math.sin(t)));for(let j=0;j<N;j++){let t=j*2*Math.PI/N,t2=(j+1)*2*Math.PI/N,nn=norm(u.map((q,i)=>q*Math.cos((t+t2)/2)+v[i]*Math.sin((t+t2)/2)));quad(ring(a,r0,t),ring(a,r0,t2),ring(b,r1,t2),ring(b,r1,t),nn,bark,-1,S);}}
 function clump(cx,cy,cz,rx,ry,rz,c){const N=10,M=7;let pts=[],norms=[];for(let i=0;i<=M;i++){let lat=-Math.PI/2+i*Math.PI/M;for(let j=0;j<N;j++){let ang=j*2*Math.PI/N,dx=Math.cos(lat)*Math.cos(ang),dy=Math.sin(lat),dz=Math.cos(lat)*Math.sin(ang),q=1+(rand()-.5)*.25;pts.push([cx+dx*rx*q,cy+dy*ry*q,cz+dz*rz*q]);norms.push(norm([dx/rx,dy/ry,dz/rz]));}}let emit=(a,b,d)=>{for(const i of [a,b,d])S.push(...pts[i],...norms[i],...c,-2);};for(let i=0;i<M;i++)for(let j=0;j<N;j++){let k=i*N+j,l=i*N+(j+1)%N;emit(k,l,k+N);emit(l,l+N,k+N);}}
 const lean=(rand()-.5)*.25;const mid=[x+lean,g+H*.54,z],top=[x+lean*.6,g+H*.88,z+.12];cylinder([x,g,z],mid,.205,.115,12);cylinder(mid,top,.115,.035,10);
 for(let j=0;j<5;j++){let a=j*2*Math.PI/5+rand()*.45,cx=x+Math.cos(a)*R*.58,cz=z+Math.sin(a)*R*.58,cy=g+H*(.68+rand()*.10);cylinder([x+lean*.6,g+H*.45,z],[cx,cy,cz],.075,.025,7);clump(cx,cy,cz,R*.72,H*.20,R*.70,greens[j]);}
 clump(x+lean,g+H*.91,z,R*.76,H*.19,R*.75,greens[2]);
 // Separate little leaf clusters break the spherical silhouette.
 for(let j=0;j<105;j++){let a=rand()*Math.PI*2,h=rand()*2-1,rr=Math.sqrt(1-h*h),dx=Math.cos(a)*rr,dz=Math.sin(a)*rr;let cx=x+dx*R*(.77+rand()*.29),cy=g+H*.77+h*H*.22,cz=z+dz*R*(.77+rand()*.29);let n=norm([dx,.35+h,dz]),u=norm(cross(n,[0,1,0])),v=cross(n,u),sz=.10+rand()*.13,c=greens[Math.floor(rand()*greens.length)];let p=(a,b)=>[cx+u[0]*a+v[0]*b,cy+u[1]*a+v[1]*b,cz+u[2]*a+v[2]*b];quad(p(-sz,0),p(0,-sz*.58),p(sz,0),p(0,sz*.58),n,c,-2,S);}}
const shadeMesh=[];function treeShadows(a,planes=null){
 shadeMesh.length=0;
 const steps=maxMode?36:highMode?28:16,range=highMode?62:38;
 for(const t of treeRecords){
  if(dist(t,player)>range)continue;
  const len=a.direct>.05?Math.min(t.H*(maxMode?.68:highMode?.54:.35)/Math.max(highMode?.28:.4,a.sun[1]),maxMode?11:highMode?8:3):0,dx=-a.sun[0]*len,dz=-a.sun[2]*len;
  const cx=t.x+dx*(highMode?.74:.52),cz=t.z+dz*(highMode?.74:.52),rx=t.R*.84+Math.abs(dx)*.28,rz=t.R*.84+Math.abs(dz)*.28;
  // Bounds enclose the entire projected shadow, not merely the trunk.
  if(planes&&!boxInFrustum(planes,cx-rx,-1,cz-rz,cx+rx,2,cz+rz))continue;
  const center=[cx,groundHeight(cx,cz)+.003,cz],inner=[],outer=[];
  const p=(ang,k)=>{const x=cx+Math.cos(ang)*rx*k,z=cz+Math.sin(ang)*rz*k;return [x,groundHeight(x,z)+.003,z];};
  // Shared ring vertices: identical output, but terrain is sampled once per vertex.
  for(let i=0;i<=steps;i++){const angle=i*2*Math.PI/steps;inner.push(p(angle,.60));outer.push(p(angle,1));}
  for(let i=0;i<steps;i++){
   const A=inner[i],B=inner[i+1],C=outer[i],E=outer[i+1];
   const v=(p,alpha)=>shadeMesh.push(p[0],p[1],p[2],0,1,0,alpha,0,0,-3);
   v(center,.8);v(A,.5);v(B,.5);v(A,.5);v(C,0);v(E,0);v(A,.5);v(E,0);v(B,.5);
  }
 }
}
// Each street lamp is placed on a real pavement and points toward its own carriageway.
const lampRecords=[],streetLampLens=3.65;
function lamp(x,z,dx,dz,road,axis){
 const g=groundHeight(x,z),angle=Math.atan2(dz,dx),reach=1.88;
 const hx=x+dx*reach,hz=z+dz*reach;
 support('lamp',x,z,g);streetSolids.push({x,z,w:.22,d:.22});
 const steel=rgb('53616a'), trim=rgb('36434b'), zinc=rgb('89969d'), baseSteel=rgb('737d83'), lens=rgb('e3e9e7');
 // All geometry uses this local coordinate frame: u points toward the carriageway.
 const point=(u,y,v=0)=>[x+dx*u-dz*v,g+y,z+dz*u+dx*v];
 // Smooth, capped, tapered round sections, with an independently oriented axis.
 function tube(a,b,r0,r1,color,N=12){
  const axis=norm(b.map((v,i)=>v-a[i])),u=norm(cross(axis,Math.abs(axis[1])>.95?[1,0,0]:[0,1,0])),v=cross(axis,u),slope=(r0-r1)/Math.hypot(...b.map((q,i)=>q-a[i]));
  const rad=t=>u.map((q,i)=>q*Math.cos(t)+v[i]*Math.sin(t));
  const ring=(p,r,t)=>p.map((q,i)=>q+r*rad(t)[i]);
  const emit=(p,n)=>S.push(...p,...n,...color,2.2);
  for(let i=0;i<N;i++){const t=i*2*Math.PI/N,t2=(i+1)*2*Math.PI/N,p=ring(a,r0,t),q=ring(a,r0,t2),r=ring(b,r1,t2),w=ring(b,r1,t),n0=norm(rad(t).map((q,k)=>q+axis[k]*slope)),n1=norm(rad(t2).map((q,k)=>q+axis[k]*slope));emit(p,n0);emit(q,n1);emit(r,n1);emit(p,n0);emit(r,n1);emit(w,n0);tri(a,q,p,axis.map(q=>-q),color,2.2,S);tri(b,w,r,axis,color,2.2,S);}
 }
 // Elliptical die-cast housing: several bevel rings, not a rectangular block.
 function housing(rings,color,glow=2.2,N=20){
  const p=(r,t)=>point(reach+r[3]+r[1]*Math.cos(t),r[0],r[2]*Math.sin(t));
  for(let k=0;k<rings.length-1;k++){let a=rings[k],b=rings[k+1];for(let i=0;i<N;i++){let t=2*Math.PI*i/N,t2=2*Math.PI*(i+1)/N;let p0=p(a,t),p1=p(a,t2),p2=p(b,t2),p3=p(b,t);let nn=norm(cross(p1.map((v,j)=>v-p0[j]),p3.map((v,j)=>v-p0[j])));let rad=[dx*Math.cos((t+t2)/2)-dz*Math.sin((t+t2)/2),0,dz*Math.cos((t+t2)/2)+dx*Math.sin((t+t2)/2)];if(dot(nn,rad)<0)nn=nn.map(v=>-v);quad(p0,p1,p2,p3,nn,color,glow,S);}}
  for(let j of [0,rings.length-1]){let r=rings[j],n=[0,j===0?-1:1,0];for(let i=0;i<N;i++)tri(point(reach+r[3],r[0]),p(r,2*Math.PI*i/N),p(r,2*Math.PI*(i+1)/N),n,color,glow,S);}
 }
 // Flush plinth, anchor plate, four nuts and tapered shaft with service cover.
 tube(point(0,0),point(0,.065),.22,.22,baseSteel,16);
 tube(point(0,.065),point(0,.12),.17,.15,trim,16);
 for(let i=0;i<4;i++){let a=Math.PI/4+i*Math.PI/2,u=.165*Math.cos(a),v=.165*Math.sin(a);tube(point(u,.065,v),point(u,.105,v),.023,.023,zinc,6);}
 tube(point(0,.10),point(0,.50),.125,.109,steel,16);
 tube(point(0,.50),point(0,4.05),.109,.060,steel,16);
 box(x-dx*.105,g+.65,z-dz*.105,.024,.34,.115,trim,2.2,S,angle);
 // Swept gooseneck arm: a quarter-circle flowing into a horizontal tube.
 const R=.63,curve=[];for(let i=0;i<=8;i++){let t=i*Math.PI/16;curve.push(point(R*(1-Math.cos(t)),4.05+R*Math.sin(t)));}
 for(let i=0;i<curve.length-1;i++)tube(curve[i],curve[i+1],.062,.062,steel,12);
 tube(curve[curve.length-1],point(reach-.26,4.68),.062,.052,steel,12);
 tube(point(reach-.40,4.68),point(reach-.22,4.68),.071,.071,trim,12);
 housing([[4.595,.335,.135,-.025],[4.625,.41,.185,0],[4.73,.43,.20,0],[4.80,.35,.15,-.018],[4.82,.27,.10,-.025]],steel);
 housing([[4.585,.322,.135,.025],[4.604,.345,.149,.025],[4.625,.345,.149,.025]],trim);
 housing([[4.570,.28,.105,.035],[4.583,.30,.119,.035],[4.596,.30,.119,.035]],lens,streetLampLens,20);
 // Rear cooling ribs, individual service panel and visible LED modules.
 for(let i=0;i<5;i++){const at=point(reach-.20+i*.087,4.795,0);box(...at,.032,.026,.21,trim,2.2,S,angle);}
 for(const v of [-.078,.078]){const at=point(reach+.03,4.563,v);box(...at,.39,.012,.045,lens,streetLampLens,S,angle);}
 lampRecords.push({x,z,g,dx,dz,road,axis,headX:hx,headZ:hz,headY:g+4.57,reach,model:'LED-curve'});
}
function streetLamps(){
 for(let i=0;i<roads.length;i++)for(const side of [-1,1]){
  // At the city boundary only the built-up side has a sidewalk.
  if((i===0&&side===-1)||(i===roads.length-1&&side===1))continue;
  const r=roads[i];
  for(let j=0;j<roads.length-1;j++)for(const t of [11.5,33.5]){
   const along=roads[j]+t,offset=side*6.2;
   lamp(r+offset,along,-side,0,r,'z');
   lamp(along,r+offset,0,-side,r,'x');
  }
 }
}

const facadeMaterial=.125;
const buildings=[],roomObjects=[],doors=[],streetSolids=[],visited=new Set(),floorH=3.05,base=.22;
// Door aperture, animated pocket leaves, and collision all share one geometric definition.
function registerDoor(b,level,axis,x,z,width,label,entry=false){const d={id:`${b.id}:${level.f}:${level.doors.length}`,building:b,f:level.f,axis,x,z,width,name:label,entry,open:0,target:0,hold:0};doors.push(d);level.doors.push(d);return d;}
// The jamb defines the clear aperture; each sliding panel overlaps the jamb when shut.
const doorLeafMemo=new WeakMap();
function doorLeaves(d,open=d.open){const prev=doorLeafMemo.get(d);if(prev&&prev.open===open)return prev.leaves;const leaves=makeDoorLeaves(d,open);doorLeafMemo.set(d,{open,leaves});return leaves;}
function makeDoorLeaves(d,open=d.open){const a=d.width/2,t=clamp(open,0,1),overlap=.020;if(t>.999)return [];const make=(lo,hi)=>({x:d.x+(d.axis==='x'?(lo+hi)/2:0),z:d.z+(d.axis==='z'?(lo+hi)/2:0),w:d.axis==='x'?(hi-lo)/2:.045,d:d.axis==='z'?(hi-lo)/2:.045});return d.entry?[make(-a-overlap,-a*t),make(a*t,a+overlap)]:[make(-a-overlap,a-2*a*t+overlap*(1-t))];}
function hitRect(x,z,o,r=.19){return Math.abs(x-o.x)<o.w+r&&Math.abs(z-o.z)<o.d+r;}
function occupiedDoor(d,amount){const actors=[player,...nearbyActors(d.x,d.z,d.f,d.width+1)],leaves=doorLeaves(d,amount);return actors.some(a=>!a.liftRide&&((a.floor||0)===d.f)&&leaves.some(o=>hitRect(a.x,a.z,o,.24)));}
function animateDoors(dt){for(const d of doors){if(d.hold>0){d.hold-=dt;if(d.hold<=0){d.hold=0;if(!d.playerOpen)d.target=0;}}const next=d.open+clamp(d.target-d.open,-dt*2.5,dt*2.5);if(next<d.open&&occupiedDoor(d,next)){d.target=1;d.playerOpen=false;d.hold=2.5;continue;}d.open=next;}}
function toggleDoor(d){const unit=listedDoors.get(d);if(unit&&!cityLife?.housingAccess(unit,player)&&!(buildingAt(player)===unit.b&&player.floor===unit.f&&housingInside(unit,player.x,player.z))){notify('Квартира №'+unit.number+' закрыта · проверьте адрес и срок аренды в «Жильё»');return;}if(d.entry&&d.building.business&&!publicHours(d.building)&&buildingAt(player)!==d.building){businessAudit.rejected++;cityAudio?.event('doorLocked',d,'world',.8,9);notify('Закрыто · '+businessHours(d.building));return;}if(d.target===1){if(occupiedDoor(d,0)){notify('Освободите дверной проём');return;}d.target=0;d.hold=0;d.playerOpen=false;}else{d.target=1;d.playerOpen=!d.building.business;d.hold=d.entry&&d.building.business&&!publicHours(d.building)?4:0;}notify(d.target?'Открывается · '+d.name:'Закрывается · '+d.name);save();}
function emitDoor(d,out){if(d.building.station&&d.axis==='z'&&d.entry){const y=d.building.floors[d.f].y,H=d.panelTop-d.panelBottom,mid=y+(d.panelTop+d.panelBottom)/2,c=rgb('394548');for(const l of doorLeaves(d)){const W=l.d*2,D=l.w*2,t=Math.min(.055,W*.24),q=(u,h,v,w,hh,dep,col)=>box(l.x+v,h,l.z+u,dep,hh,w,col,0,out);q(0,mid,0,W,H,D,rgb('527077'));for(const sign of [-1,1]){q(sign*(W-t)/2,mid,0,t,H,D+.018,c);q(0,mid+sign*(H-t)/2,0,Math.max(.001,W-2*t),t,D+.018,c);q(0,mid-.08,sign*(D/2+.009),Math.max(.001,W-2*t),.09,.012,rgb('d0d8d4'));if(W>.22)q(Math.sign(d.z-l.z)*W*.30,mid,sign*(D/2+.04),.038,.28,.058,rgb('d3d9d5'));}}return;}if((d.building.mcd||d.building.aurora||d.building.pharmacy||d.building.centralRetail||d.building.station)&&d.entry){const y=d.building.floors[d.f].y;for(const leaf of doorLeaves(d)){const w=leaf.w*2,dep=leaf.d*2,t=Math.min(.055,w*.24),H=d.panelTop-d.panelBottom,mid=y+(d.panelTop+d.panelBottom)/2,c=rgb(d.building.pharmacy?'edc22a':d.building.aurora?'f5f5ed':'394548');box(leaf.x,mid,leaf.z,w,H,dep,rgb('527077'),0,out);for(const sign of [-1,1]){box(leaf.x+sign*(w-t)/2,mid,leaf.z,t,H,dep+.018,c,0,out);box(leaf.x,mid+sign*(H-t)/2,leaf.z,Math.max(.001,w-2*t),t,dep+.018,c,0,out);box(leaf.x,mid-.08,leaf.z+sign*(dep/2+.009),Math.max(.001,w-2*t),.09,.012,rgb('d0d8d4'),0,out);if(w>.22)box(leaf.x+Math.sign(d.x-leaf.x)*w*.30,mid,leaf.z+sign*(dep/2+.04),.038,.28,.058,rgb('d3d9d5'),0,out);}}return;}if(d.name==='Вход · ПриватБанк'){const y=base+d.f*floorH;for(const l of doorLeaves(d)){const w=l.w*2,dep=l.d*2,bot=d.panelBottom??.001,top=d.panelTop??2.23,H=top-bot,mid=y+(top+bot)/2,t=Math.min(.065,w*.24),c=rgb('e7eee4'),g=rgb('3f6250');box(l.x,mid,l.z,w,H,dep,g,0,out);for(const s of [-1,1]){box(l.x+s*(w-t)/2,mid,l.z,t,H,dep+.02,c,0,out);box(l.x,y+bot+t/2+(s===1?H-t:0),l.z,Math.max(.001,w-2*t),t,dep+.02,c,0,out);}for(const s of [-1,1]){box(l.x,mid+.10,l.z+s*(dep/2+.009),Math.max(.001,w-2*t),.07,.015,rgb('71b534'),0,out);if(w>.24)box(l.x+w*.22,mid,l.z+s*(dep/2+.05),.045,.29,.055,c,0,out);}}return;}const y=base+d.f*floorH,c=rgb(d.entry?'52636b':d.name.startsWith('Квартира')?'88674c':'b49a7c');for(const leaf of doorLeaves(d)){const w=leaf.w*2,dep=leaf.d*2;const bottom=d.panelBottom??.046,top=d.panelTop??(d.entry?2.148:2.205);box(leaf.x,y+(bottom+top)/2,leaf.z,w,top-bottom,dep,c,0,out);const len=d.axis==='x'?w:dep;if(len>.25){const face=(u,h,v,W,H,T,col)=>box(leaf.x+(d.axis==='x'?u:v),y+h,leaf.z+(d.axis==='z'?u:v),d.axis==='x'?W:T,H,d.axis==='z'?W:T,col,0,out);const trim=c.map(v=>v*.78),inset=c.map(v=>Math.min(1,v*1.12)),chrome=rgb('b9c5cb');for(const side of [-1,1]){const v=side*.045;for(const [h,H] of [[.64,.77],[1.63,.80]]){face(0,h,v+side*.002,len-.12,H,.009,trim);face(0,h,v+side*.008,len-.15,H-.035,.008,inset);}const sign=d.entry?(Math.sign(d[d.axis]-leaf[d.axis])||1):1;const u=sign*Math.max(0,len/2-Math.min(.16,len*.25));const lever=Math.min(.14,len*.30);face(u,1.01,v+side*.008,.062,.16,.024,trim);face(u,1.01,v+side*.036,.043,.043,.055,chrome);face(u-sign*lever*.35,1.01,v+side*.061,lever,.036,.035,chrome);face(u,.94,v+side*.021,.024,.028,.012,chrome);}}}}
function renderDoors(visibleFloors){for(const {b,f} of visibleFloors){interiorLight(b);let cache=f.doorCache;let changed=!cache||f.doors.some((d,i)=>d.open!==cache.states[i]);if(changed){const data=[];for(const d of f.doors)emitDoor(d,data);if(!cache)cache=f.doorCache={buffer:gl.createBuffer(),states:[],count:0};cache.states=f.doors.map(d=>d.open);cache.count=data.length;uploadDynamic(cache.buffer,data);renderStats.doorUploads++;}if(cache.count)draw(cache.buffer,cache.count);}}


function building(x,z,w,d,h,typ,name,front=1){
 w=d>10?18.4:16.2; typ=typ||'residence'; name=typ==='residence'?`Дом №${buildings.length+1}`:name;
 const residential=typ==='residence'||typ==='home',civic=name==='Міська рада',panoramic=name==='Skyline · Бизнес-центр';
 const b={id:buildings.length,x,z,w,d,front,type:typ,name,civic,panoramic,levels:typ==='residence'?3+Math.floor(rnd()*2):typ==='home'?4:typ==='work'?3:2,floors:[],entryZ:z+front*d/2};buildings.push(b);
 const wall=panoramic?rgb('465964'):civic?rgb('d5cbb7'):pick(['b8aa98','9eaaa9','b99c86','8d9ba6','c6b9a2','b2a6a4'].map(rgb)), wood=rgb('97765a'), dark=rgb('38444a'), white=rgb('e8e3d8'), metal=rgb('9ba6a7'), green=rgb('63916c'), softBlue=rgb('8ea7b7');
 const p={x,z:b.entryZ+front*.85,type:typ,name,front,building:b};places.push(p);b.place=p;
 colliders.push({x,z,w:w/2,d:d/2,building:b});
 const corridor=2.65,half=corridor/2,rows=residential?(d>12?4:3):(d>10?3:2);
 const privateWidth=residential?1.5:0,roomEdge=half+privateWidth,roomW=w/2-roomEdge,roomD=d/rows;
 const nonResLayouts={work:['Ресепшен','Офис','Переговорная','Кухня','Офис','Санузел'],cafe:['Кафе','Кухня кафе','Кафе','Санузел','Склад','Кафе'],shop:['Магазин','Магазин','Склад','Касса','Магазин','Санузел'],gym:['Спортзал','Раздевалка','Спортзал','Душевая','Спортзал','Ресепшен'],library:['Библиотека','Читальный зал','Библиотека','Кабинет','Библиотека','Санузел']};
 const homePlans=[['Прихожая','Ванная','Кухня','Гостиная','Спальня','Гардероб','Детская','Лоджия'],['Спальня','Ванная','Детская','Лоджия','Спальня','Гардероб','Детская','Прачечная']];
 const resPlans=[['Прихожая','Ванная','Кухня','Гостиная','Спальня','Гардероб','Детская','Прачечная'],['Спальня','Ванная','Детская','Лоджия','Спальня','Гардероб','Детская','Ванная']];
 for(let f=0;f<b.levels;f++){
  const mesh=[],glassMesh=[],solids=[],shapes=[],rooms=[],objects=[],y=base+f*floorH;const level={f,y,mesh,glassMesh,solids,shapes,rooms,objects,apartments:[],doors:[],windows:[],opaqueBoxes:[],workstations:[]};b.floors.push(level);
  function q(lx,ly,lz,ww,hh,dd,c,solid=false,g=0,kind='furniture',round=0){const xx=x+lx,zz=z+lz;if(round>0)modertonFurnitureShape((a,b,c)=>[xx+a,y+ly+b,zz+c],(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,g,mesh):tri(a,b,c,n,col,g,mesh),0,0,0,ww,hh,dd,c,round);else box(xx,y+ly,zz,ww,hh,dd,c,g,mesh);level.opaqueBoxes.push({x:xx,y:y+ly,z:zz,w:ww/2,h:hh/2,d:dd/2,kind});if(kind==='wall'&&!round)registerOccludingWall(b,level,xx,y+ly,zz,ww,hh,dd);if(solid&&ly-hh/2<1.82&&ly+hh/2>.10){const o={x:xx,z:zz,w:ww/2,d:dd/2};solids.push(o);shapes.push({...o,color:`rgb(${c.map(v=>Math.round(v*255)).join(',')})`,kind})}}
  function wallX(lx,lz,len,c=wall){if(len>.03)q(lx,1.4,lz,len,2.8,.16,c,true,.18,'wall')}
  function wallZ(lx,lz,len,c=wall){if(len>.03)q(lx,1.4,lz,.16,2.8,len,c,true,.18,'wall')}
  function obj(label,lx,lz,actions,description){const o={name:label,x:x+lx,z:z+lz,building:b,f,actions,description};objects.push(o);roomObjects.push(o);return o}
  function lampIn(lx,lz){if(panoramic||civic){const W=panoramic?1.32:.74,D=.38;q(lx,2.768,lz,W,.060,D,metal,false,0,'detail',.012);for(const s of [-1,1])q(lx,2.73,lz+s*(D/2-.04),W-.04,.026,.065,dark);q(lx,2.729,lz,W-.10,.024,D-.15,white,false,1.2);}else{const pt=(a,b,c)=>[x+lx+a,y+b,z+lz+c],emit=(glow)=>(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,glow,mesh):tri(a,b,c,n,col,glow,mesh);modertonLathe(pt,emit(0),0,2.72,0,[[0,.255],[.022,.29],[.065,.30],[.08,.27]],metal,16);modertonLathe(pt,emit(1.2),0,2.675,0,[[0,.205],[.018,.247],[.045,.25]],rgb('fff4de'),16);}}
  function plant(lx,lz){q(lx,.22,lz,.32,.44,.32,wood,true);q(lx,.62,lz,.5,.46,.5,green);q(lx,.86,lz,.32,.25,.32,rgb('79a375'))}
  function table(lx,lz,ww=1.4,dd=.8){q(lx,.77,lz,ww,.10,dd,wood,true,0,'furniture',.024);q(lx,.685,lz,ww-.16,.07,dd-.16,dark);for(const a of[-1,1])for(const k of[-1,1])q(lx+a*(ww/2-.1),.38,lz+k*(dd/2-.1),.07,.75,.07,dark)}
  function chair(lx,lz,dir=1){q(lx,.46,lz,.46,.10,.47,wood,true,0,'furniture',.024);q(lx,.78,lz-dir*.21,.46,.57,.07,wood,false,0,'detail',.015);q(lx,.50,lz,.40,.05,.40,rgb('7f9492'),false,0,'detail',.012);for(const a of[-1,1])for(const k of[-1,1])q(lx+a*.17,.22,lz+k*.17,.055,.44,.055,dark)}
  function couch(lx,lz,ww=2.2){q(lx,.29,lz,ww,.57,.9,rgb('637f8b'),true,0,'furniture',.06);q(lx,.69,lz-.35,ww,.55,.2,rgb('526b77'),false,0,'detail',.047);for(let a of[-1,1]){q(lx+a*(ww/2-.12),.59,lz,.23,.32,.86,rgb('526b77'),false,0,'detail',.045);q(lx+a*(ww-.48)/4,.59,lz+.02,(ww-.5)/2,.10,.57,rgb('849da4'),false,0,'detail',.024);q(lx+a*.45,.72,lz-.13,.32,.23,.23,rgb('d2ad78'),false,0,'detail',.05);}}
  function cabinet(lx,lz,ww=1.7,dd=.55,hh=.92){q(lx,hh/2,lz,ww,hh,dd,wood,true,0,'furniture',.018);q(lx,hh+.035,lz,ww+.06,.07,dd+.05,white,false,0,'detail',.015);const n=Math.max(1,Math.round(ww/.48)),s=ww/n;for(let i=0;i<n;i++){const a=lx-ww/2+s*(i+.5);q(a,hh*.5,lz+dd/2+.006,s-.028,hh-.15,.022,wood.map(v=>Math.min(1,v*1.12)));q(a,hh*.76,lz+dd/2+.022,.15,.028,.035,metal)}}
  function shelf(lx,lz,ww=1.8){q(lx,1.06,lz,ww,2.12,.42,wood,true);for(let k=0;k<4;k++){q(lx,.34+k*.46,lz+.05,ww,.065,.46,white);for(let a=-ww/2+.12;a<ww/2-.1;a+=.18){let hh=.19+rnd()*.18;q(lx+a,.40+k*.46+hh/2,lz+.25,.13,hh,.09,pick([rgb('9b5653'),green,rgb('d4b574'),softBlue,white]));}}}
  function rug(lx,lz,ww,dd,c=rgb('c6b28a')){q(lx,.036,lz,ww,.012,dd,c)}
  // Real masonry openings. Glass is a separate blended surface, not an opaque box.
  function facade(axis,side,withDoor=false){
   const length=axis==='x'?w+.16:d-.16, fixed=side*(axis==='x'?d:w)/2, wallTop=floorH;
   const openings=[];
   if(withDoor)openings.push({a:-.95,b:.95,door:true});
   const centers=axis==='x'?[-(roomEdge+roomW*.52),roomEdge+roomW*.52]:Array.from({length:rows},(_,i)=>-d/2+(i+.5)*roomD);
   for(const c of centers){const width=panoramic?(axis==='x'?roomW-.75:roomD-.65):(axis==='x'?Math.min(2.0,roomW*.42):Math.min(1.9,roomD-.85));openings.push({a:c-width/2,b:c+width/2});}
   openings.sort((a,b)=>a.a-b.a);
   function piece(a,b,lo,hi,c=wall,solid=true,depth=.16,offset=0){if(b-a<.002||hi-lo<.002)return;const m=(a+b)/2,cy=(lo+hi)/2,finish=c===wall?facadeMaterial:0;if(axis==='x')q(m,cy,fixed+offset,b-a,hi-lo,depth,c,solid,finish,'wall');else q(fixed+offset,cy,m,depth,hi-lo,b-a,c,solid,finish,'wall');if(c===wall){const t=fixed+offset-side*(depth/2+.0015),P=(u,h)=>axis==='x'?[x+u,y+h,z+t]:[x+t,y+h,z+u],n=axis==='x'?[0,0,-side]:[-side,0,0],paint=rgb(panoramic?'e5eaeb':civic?'e6e0d5':typ==='gym'?'d6e1df':'eee2d1');quad(P(a,lo),P(b,lo),P(b,hi),P(a,hi),n,paint,.18,mesh);}}
   let cursor=-length/2;
   for(const o of openings){piece(cursor,o.a,0,wallTop);const m=(o.a+o.b)/2;
    if(o.door){registerDoor(b,level,axis,x,z+fixed,o.b-o.a-.18,"Входная дверь",true);piece(o.a,o.b,2.22,wallTop,wall,false);piece(o.a,o.a+.09,0,2.22,dark);piece(o.b-.09,o.b,0,2.22,dark);piece(o.a+.09,o.b-.09,2.15,2.22,civic?dark:white,false,civic?.18:.24);}
    else{const lo=panoramic?.22:1.04,hi=panoramic?2.71:2.28;piece(o.a,o.b,0,lo);piece(o.a,o.b,hi,wallTop);emitBuildingWindow(level,axis,side,axis==='x'?x:x+fixed,axis==='x'?z+fixed:z,y,o.a,o.b,lo,hi,.16,panoramic?.085:.065,panoramic?rgb('425b68'):white,rgb('e2ded4'),rgb('b7d8eb'),panoramic);if(panoramic){const p={x:axis==='x'?x+m:x+fixed,z:axis==='x'?z+fixed:z+m,w:axis==='x'?(o.b-o.a)/2:.08,d:axis==='x'?.08:(o.b-o.a)/2};solids.push(p);}}
    cursor=o.b;
   }piece(cursor,length/2,0,wallTop);
  }
  q(0,-.125,0,w-(civic?.10:.16),.25,d-(civic?.10:.16),white,false,0,"slab");if(civic||panoramic){q(0,.022,0,w-.10,.044,d-.10,panoramic?rgb(f===0?'d8dedf':'c8d2d5'):rgb(f===0?'d5d7d4':'c7b69d'),false,0,'finish');}else q(0,.022,0,corridor,.044,d,rgb('c7c5bd'),false,.20,'finish');if(f===b.levels-1)q(0,2.925,0,w-(civic?.10:.16),.25,d-(civic?.10:.16),white,false,0,"slab");for(let l=-d/2+.7;l<d/2;l+=2.2)lampIn(0,l);
  for(const side of [-1,1]){facade('x',side,f===0&&side===front);facade('z',side);}
  // Continuous narrow cornices above all window and door openings.
  if(residential)for(const side of [-1,1]){
   q(0,2.82,side*(d/2+.105),w+.12,.09,.055,rgb('e1d7c7'),false,0,'facade-detail');
   q(side*(w/2+.105),2.82,0,.055,.09,d-.16,rgb('e1d7c7'),false,0,'facade-detail');
  }
  level.shellEnd=mesh.length;
  // An apartment has one entrance and its own private hallway.

  for(let si=0;si<2;si++){
   const side=si===0?-1:1;const aptNo=f*2+si+1;const plan=residential?(rows===4?(si===0?['Гостиная','Кухня','Спальня','Ванная']:['Кухня','Гостиная','Ванная','Спальня']):['Кухня-гостиная','Ванная','Спальня']):panoramic?([['Офис','Зал заседаний','Ресепшен','Открытый офис','Офис','Зона отдыха'],['Открытый офис','Офис','Зал заседаний','Офис','Архив','Открытый офис'],['Кабинет','Зал заседаний','Открытый офис','Кабинет','Офис','Зона отдыха']][f]):civic?([['Ресепшен','Зал приёма громадян','Отдел справок','Открытый офис','Кабинет','Секретариат'],['Кабинет мера','Приёмная','Зал заседаний','Юридический отдел','Архив','Финансовый отдел'],['Открытый офис','Кадровый отдел','Переговорная','Архив','Открытый офис','Кабинет']][f]):(nonResLayouts[typ]||nonResLayouts.work);
   if(residential){const wc=rgb('d9d3c6'),door=1.22,mid=0,seg=(d-door)/2;wallZ(side*half,-door/2-seg/2,seg,wc);wallZ(side*half,door/2+seg/2,seg,wc);q(side*half,2.51,mid,.16,.58,door,wc,false,.18,'wall');for(const a of [-1,1])q(side*half,1.1,a*door/2,.22,2.2,.065,wood);q(side*half,2.23,0,.23,.08,door+.1,wood);q(side*(half+privateWidth/2),.022,0,privateWidth,.044,d,rgb('c5a37e'),false,.19,'finish');q(side*half,.0435,0,.19,.003,door-.065,rgb('ad987e'),false,0,'threshold');for(let l=-d/2+1;l<d/2;l+=3)lampIn(side*(half+privateWidth/2),l);level.apartments.push({number:aptNo,side});registerDoor(b,level,"z",x+side*half,z,door-.065,"Квартира №"+aptNo);}
   for(let r=0;r<rows;r++){
    const z0=-d/2+r*roomD,z1=z0+roomD,rz=(z0+z1)/2,rx=side*(roomEdge+roomW/2),door=1.18,seg=(roomD-door)/2,idx=si*rows+r;
    let kind=plan[Math.min(residential?r:idx,plan.length-1)]||'Комната';
    const room={name:kind,apartment:residential?aptNo:null,x:x+rx,z:z+rz,w:roomW/2,d:roomD/2,f}; rooms.push(room);
    const tile=['Ванная','Санузел','Душевая','Кухня','Кухня-гостиная','Кухня кафе','Прачечная'].includes(kind), oldFloor=panoramic?rgb(f===0?'d8dedf':'c8d2d5'):civic?rgb(f===0?'d5d6d1':'b9a78e'):tile?rgb('c9ceca'):pick([rgb('c6b195'),rgb('b89978'),rgb('cbb69a'),rgb('d1c2a7')]), gym=kind==='Спортзал', floor=gym?rgb('59676a'):tile?rgb('d7d9d3'):oldFloor.map((v,i)=>Math.min(1,v*[1.04,.94,.85][i]));
    if(!civic&&!panoramic)q(rx,.022,rz,roomW,.044,roomD,floor,false,gym?.21:tile?.20:.19,'finish'); shapes.push({x:x+rx,z:z+rz,w:roomW/2-.1,d:roomD/2-.1,color:`rgb(${floor.map(v=>Math.round(v*255)).join(',')})`,kind:'floor'});
    const oldWC=panoramic?rgb('e1e7e8'):civic?rgb('e3e1d9'):pick([rgb('ddd7cc'),rgb('d7ddd7'),rgb('e3d7ca'),rgb('d6e0e3')]), wc=tile?rgb('d9e3e2'):gym?rgb('c7d7d3'):oldWC.map(v=>Math.min(1,v*1.06));
    wallZ(side*roomEdge,rz-door/2-seg/2,seg,wc); wallZ(side*roomEdge,rz+door/2+seg/2,seg,wc); q(side*roomEdge,2.49,rz,.16,.62,door,wc,false,.18,'wall'); for(const a of[-1,1])q(side*roomEdge,1.1,rz+a*door/2,.21,2.2,.075,wood); q(side*roomEdge,2.23,rz,.21,.08,door+.1,wood);
    registerDoor(b,level,"z",x+side*roomEdge,z+rz,door-.075,kind);if(r>0)wallX(rx,z0,roomW,wc);
    lampIn(rx,rz);
    // Furnishing coordinates are relative to the room, with independently validated footprints.
    room.renderStart=mesh.length;
    const furnishing=[],U=roomW,V=roomD,edge=.14;room.furnishings=furnishing;
    const palette=panoramic?['d8e1e2','f5f6f3','366475']:civic?['947354','f0eee7','45636d']:pick([['a68663','e9e4da','486b70'],['b89c76','f0eee7','718697'],['876952','e8dfcb','8c735e'],['b49f88','ece8e1','667d69']]);
    const timber=rgb(palette[0]),fabric=rgb(palette[2]),cream=rgb(palette[1]),stone=rgb('d1d0c7'),steel=rgb('58666b'),black=rgb('242a30');
    const wx=u=>side*(roomEdge+u),wz=v=>rz+v;
    function navigable(items){const step=.22,nx=Math.ceil(U/step),nz=Math.ceil(V/step),cells=[],seen=new Uint8Array(nx*nz);function visit(i,j){if(i<0||j<0||i>=nx||j>=nz)return;let k=j*nx+i;if(seen[k])return;seen[k]=1;let u=.20+i*(U-.40)/Math.max(1,nx-1),v=-V/2+.20+j*(V-.40)/Math.max(1,nz-1);if(items.some(o=>Math.abs(o.u-u)<o.w/2+.20&&Math.abs(o.v-v)<o.d/2+.20))return;cells.push({i,j,u,v});}visit(0,Math.round((nz-1)/2));for(let k=0;k<cells.length;k++){let c=cells[k];visit(c.i+1,c.j);visit(c.i-1,c.j);visit(c.i,c.j+1);visit(c.i,c.j-1);}return cells.length>0&&items.every(o=>cells.some(c=>Math.hypot(Math.max(0,Math.abs(c.u-o.u)-o.w/2),Math.max(0,Math.abs(c.v-o.v)-o.d/2))<.58))&&cells.some(c=>c.u>U*.60);}
    // Furniture uses an explicit rear face and a wall-local mounting transform.
    // Local front is +v before rotation; quarter turns are allowed on all four walls.
    const roomWindows=level.windows.filter(win=>Math.abs(win.x-room.x)<=room.w+.09&&Math.abs(win.z-room.z)<=room.d+.09);
    const wallOnly=new Set(['Кровать','Шкаф','Комод','Тумбочка','Ванна / душ','Унитаз','Раковина','Полотенца','Кухонная плита','Холодильник','Кухонная мойка','Диван','Телевизор','Стеллаж','Книжный стеллаж','Товары','Рабочий стол']);if(civic)for(const name of ['Архив документов','Шкаф документов','Скамья ожидания'])wallOnly.add(name);if(panoramic)for(const name of ['Шкаф документов','Скамья ожидания','Экран презентаций'])wallOnly.add(name);
    room.skipped=[];
    function clearFront(o,items){
      if(!panoramic||o.name!=='Скамья ожидания')return true;
      const du=Math.round(o.fu),dv=Math.round(o.fv),depth=.90,reach=Math.abs(du)*o.w/2+Math.abs(dv)*o.d/2;
      const area={u:o.u+du*(reach+depth/2),v:o.v+dv*(reach+depth/2),w:du?depth:o.w,d:dv?depth:o.d};
      return area.u-area.w/2>=edge&&area.u+area.w/2<=U-edge&&Math.abs(area.v)+area.d/2<=V/2-edge&&!items.some(p=>p!==o&&Math.abs(p.u-area.u)<(p.w+area.w)/2+.015&&Math.abs(p.v-area.v)<(p.d+area.d)/2+.015);
    }
    function fit(o,items=furnishing){
      if(panoramic&&o.name==='Экран презентаций'){
        // Use solid partitions only; do not face the glass or block the entrance.
        if(!o.mount||o.mount==='outer'||o.mount==='north'&&r===0||o.mount==='south'&&r===rows-1)return false;
        const table=items.find(p=>p.name==='Стол заседаний');
        if(table){const dx=table.u-o.u,dz=table.v-o.v,L=Math.hypot(dx,dz)||1;if((dx*o.fu+dz*o.fv)/L<.75)return false;}
      }
      if(panoramic&&(!clearFront(o,items)||items.some(p=>!clearFront(p,[...items,o]))))return false;
      if(o.u-o.w/2<edge-.001||o.u+o.w/2>U-edge+.001||Math.abs(o.v)+o.d/2>V/2-edge+.001)return false;
      // Reserve the entry and a standing area on the room side of it.
      if(o.u-o.w/2<1.10&&Math.abs(o.v)<o.d/2+.75)return false;
      const X=x+wx(o.u),Z=z+wz(o.v);
      if(o.h>1.01&&roomWindows.some(win=>win.axis==='x'?
        Math.abs(Z-win.z)<o.d/2+.45&&Math.abs(X-win.x)<o.w/2+win.width/2+.08:
        Math.abs(X-win.x)<o.w/2+.45&&Math.abs(Z-win.z)<o.d/2+win.width/2+.08))return false;
      if(items.some(p=>Math.abs(p.u-o.u)<(p.w+o.w)/2+.085&&Math.abs(p.v-o.v)<(p.d+o.d)/2+.085))return false;
      return navigable([...items,o]);
    }
    function item(label,ww,dd,hh,preferU,preferV,model,actions=null,description='',rot=0){
      const fixed=wallOnly.has(label),cs=[];
      function push(u,v,k,mount){const W=k%2?dd:ww,Dep=k%2?ww:dd;
        if(u-W/2<edge-.001||u+W/2>U-edge+.001||Math.abs(v)+Dep/2>V/2-edge+.001)return;
        const ang=k*Math.PI/2,fu=-Math.sin(ang),fv=Math.cos(ang);
        cs.push({name:label,u,v,w:W,d:Dep,h:hh,rot:k,mount,fu,fv});}
      if(fixed){
        // Back touches the finished wall with a narrow skirting clearance, never the room centre.
        const lo=ww/2+edge,hiU=U-ww/2-edge,loV=-V/2+ww/2+edge,hiV=V/2-ww/2-edge;
        function along(lo,hi,preferred,fn){if(hi<lo)return;fn(clamp(preferred,lo,hi));for(let t=lo;t<=hi+.0001;t+=.18)fn(t);fn(hi);}
        along(lo,hiU,preferU,t=>{push(t,-V/2+edge+dd/2,0,'north');push(t,V/2-edge-dd/2,2,'south');});
        along(loV,hiV,preferV,t=>{push(U-edge-dd/2,t,1,'outer');push(edge+dd/2,t,3,'inner');});
      }else{
        for(const k of (label==='Стул заседаний'?[rot]:[rot, (rot+1)%4])){let W=k%2?dd:ww,Dep=k%2?ww:dd;
          push(clamp(preferU,W/2+edge,U-W/2-edge),clamp(preferV,-V/2+Dep/2+edge,V/2-Dep/2-edge),k,null);
          if(label!=='Стул заседаний')for(let u=W/2+edge;u<=U-W/2-edge+.001;u+=.24)for(let v=-V/2+Dep/2+edge;v<=V/2-Dep/2-edge+.001;v+=.24)push(u,v,k,null);}
      }
      const sofaRef=label==='Телевизор'?furnishing.find(o=>o.name==='Диван'):null;
      function score(o){let score=Math.hypot(o.u-preferU,o.v-preferV);if(o.mount==='outer')score+=.32;if(o.mount==='inner')score+=.18;
        if(panoramic&&o.name==='Скамья ожидания'&&o.mount==='outer')score-=3;
        if(panoramic&&o.name==='Шкаф документов'&&kind==='Ресепшен'&&o.mount==='outer')score+=6;
        if(panoramic&&o.name==='Экран презентаций'){const table=furnishing.find(p=>p.name==='Стол заседаний');if(table){const dx=table.u-o.u,dz=table.v-o.v,L=Math.hypot(dx,dz)||1;score+=5*(1-(dx*o.fu+dz*o.fv)/L);}}
        if(sofaRef){let dx=sofaRef.u-o.u,dz=sofaRef.v-o.v,L=Math.hypot(dx,dz)||1;score+=3*(1-(dx*o.fu+dz*o.fv)/L)+2*(1-(-dx*sofaRef.fu-dz*sofaRef.fv)/L);}
        return score;}
      // A seating group is allocated as one unit. Its partner's reserved footprint
      // participates in every subsequent collision and navigation test.
      const groupSpecs={'Обеденный стол':{name:'Стул',w:.43,d:.43,h:.99,faces:[0,2,1,3],gaps:[.13,.18,.24]},'Рабочий стол':{name:'Кресло',w:.43,d:.43,h:.99,faces:[0],gaps:[.13,.18,.24]},'Диван':{name:'Журнальный стол',w:.92,d:.48,h:.50,faces:[0],gaps:[.42,.49,.56]}};
      const dependent=new Set(['Стул','Кресло','Журнальный стол']);
      function partner(anchor,spec){
        for(const face of spec.faces){const k=(anchor.rot+face)%4,ang=k*Math.PI/2,du=Math.round(-Math.sin(ang)),dv=Math.round(Math.cos(ang));
          const rot=spec.name==='Журнальный стол'?anchor.rot:(k+2)%4;
          const W=rot%2?spec.d:spec.w,Dep=rot%2?spec.w:spec.d;
          const extent=Math.abs(du)*(anchor.w+W)/2+Math.abs(dv)*(anchor.d+Dep)/2;
          for(const gap of spec.gaps){const p={name:spec.name,u:anchor.u+du*(extent+gap),v:anchor.v+dv*(extent+gap),w:W,d:Dep,h:spec.h,rot,mount:null,fu:Math.round(-Math.sin(rot*Math.PI/2)),fv:Math.round(Math.cos(rot*Math.PI/2)),linkedTo:anchor.name,deskU:anchor.u,deskV:anchor.v,gap,pending:true};
            if(fit(p,[...furnishing,anchor]))return p;}
        }return null;
      }
      let o=null;
      if(dependent.has(label)){
        o=furnishing.find(p=>p.name===label&&p.pending);if(o){delete o.pending;}else{room.skipped.push(label);return false;}
      }else{
        cs.sort((a,b)=>score(a)-score(b));const spec=groupSpecs[label];let companion=null;
        if(spec){for(const candidate of cs){if(!fit(candidate))continue;const p=partner(candidate,spec);if(p){o=candidate;companion=p;break;}}}
        // A sofa or desk remains useful even if the room is too narrow for a partner.
        // A dining table without a usable seat is omitted rather than creating an orphan chair.
        if(!o&&label!=='Обеденный стол'&&label!=='Рабочий стол')o=cs.find(c=>fit(c));
        if(!o){room.skipped.push(label);return false;}
        furnishing.push(o);if(companion)furnishing.push(companion);
      }
      const angle=o.rot*Math.PI/2,co=Math.cos(angle),sn=Math.sin(angle);
      function p(a,hy,c,w1,h1,d1,color,glow=0){let du=a*co-c*sn,dv=a*sn+c*co;q(wx(o.u+du),hy+.044,wz(o.v+dv),o.rot%2?d1:w1,h1,o.rot%2?w1:d1,color,false,glow,'detail');}
      const worldPoint=(a,hy,c)=>[x+wx(o.u+a*co-c*sn),y+hy+.044,z+wz(o.v+a*sn+c*co)];
      const emitFurniture=(a,b,c,d,n,col)=>{if(d)quad(a,b,c,d,n,col,0,mesh);else tri(a,b,c,n,col,0,mesh);};
      p.r=(a,hy,c,W,H,D,col,r=.03)=>modertonFurnitureShape(worldPoint,emitFurniture,a,hy,c,W,H,D,col,r);
      p.b=(a,hy,c,W,H,D,col,r=.04,t=.045)=>modertonFurnitureShape(worldPoint,emitFurniture,a,hy,c,W,H,D,col,r,true,t);
      p.t=(a,hy,c,rings,col,N=12,glow=0)=>modertonLathe(worldPoint,(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,glow,mesh):tri(a,b,c,n,col,glow,mesh),a,hy,c,rings,col,N);
      const palette3D={timber,fabric,cream,stone,steel,black};
      const upgraded=modertonFurnitureModel(label,p,ww,dd,hh,palette3D,panoramic||civic)||modertonPublicFurniture(label,p,ww,dd,hh,palette3D,{civic,panoramic,variant:furnishing.filter(v=>v.name===label).length-1});
      if(!upgraded){
       // Keep the original model and random sequence for books and shop stock;
       // bevel only substantial visible components, never tiny labels or controls.
       const polished=(a,hy,c,W,H,D,col,glow=0)=>{if(!glow&&Math.min(W,H,D)>=.075&&Math.max(W,H,D)<2.8)p.r(a,hy,c,W,H,D,col,Math.min(.028,Math.min(W,H,D)*.19));else p(a,hy,c,W,H,D,col,glow);};
       model(polished);
      }
      // Apartment detailing stays inside the already validated furniture footprint.
      // It adds no new colliders or random choices and preserves the city layout.
      if(residential&&!upgraded){
       const accent=rgb('b99a71'),shadow=rgb('695747'),pale=rgb('f4eee4');
       if(label==='Кровать'){
        p(0,.615,.60,1.30,.018,.045,pale);
        p(0,.624,.78,1.22,.016,.035,accent);
        p(0,.43,-.924,1.28,.34,.018,shadow);
       }else if(label==='Шкаф'){
        p(0,1.04,.299,.018,1.76,.018,shadow);
        p(0,1.97,.299,1.08,.024,.018,accent);
       }else if(label==='Комод'||label==='Тумбочка'){
        for(let k=0;k<2;k++)p(0,.18+k*.24,dd/2+.016,Math.max(.12,ww-.12),.018,.012,shadow);
       }else if(label==='Диван'){
        p(0,.565,.05,.025,.012,.55,fabric);
        for(const a of [-.55,.55])p(a,.77,-.195,.23,.025,.012,pale);
       }else if(label==='Телевизор'){
        p(0,.65,.05,.10,.08,.08,steel);
        p(.47,.95,.067,.035,.035,.008,accent);
       }else if(label==='Холодильник'){
        p(0,.61,.341,.57,.015,.012,shadow);
        p(-.21,1.63,.349,.12,.10,.009,pale);
       }else if(label==='Кухонная плита'){
        for(const a of [-.18,.18])p(.31+a,.80,.356,.055,.045,.018,steel);
        p(-.35,.98,.13,.20,.025,.13,pale);
       }else if(label==='Кухонная мойка'){
        p(0,.965,0,.10,.008,.10,steel);
       }else if(label==='Ванна / душ'){
        p(.62,.55,0,.13,.018,.13,steel);
       }else if(label==='Раковина'){
        p(0,.917,0,.075,.008,.075,steel);
       }
      }
      const solid={x:x+wx(o.u),z:z+wz(o.v),w:o.w/2,d:o.d/2};solids.push(solid);
      (room.furniture||(room.furniture=[])).push({name:label,...solid,fx:side*o.fu,fz:o.fv,yaw:Math.atan2(side*o.fu,o.fv),width:ww,depth:dd});
      if(label==='Кресло'&&o.linkedTo==='Рабочий стол'){const sx=solid.x,sz=solid.z,dx=x+wx(o.deskU)-sx,dz=z+wz(o.deskV)-sz,L=Math.hypot(dx,dz)||1;level.workstations.push({id:`${b.id}:${f}:${level.workstations.length}`,x:sx,z:sz,fx:dx/L,fz:dz/L,yaw:Math.atan2(dx,dz),deskX:sx+dx,deskZ:sz+dz,room,chair:solid,approaches:[]});}shapes.push({...solid,color:`rgb(${timber.map(v=>Math.round(v*255)).join(',')})`,kind:'furniture'});
      if(actions){const reach=dd/2+.34,au=o.u+o.fu*reach,av=o.v+o.fv*reach;const object=obj(label,wx(clamp(au,.21,U-.21)),wz(clamp(av,-V/2+.21,V/2-.21)),actions,description||label);object.room=room;object.fixture=room.furniture[room.furniture.length-1];}
      return true;
    }
    const near=V/2-.14, farU=U-.6;
    function unit(p,w1,d1,h1,c=timber){p(0,h1/2,0,w1,h1,d1,c);p(0,h1-.025,0,w1,.05,d1,cream);for(let i=-w1/2+.23;i<w1/2-.12;i+=.48){p(i,h1*.68,d1/2+.012,.13,.025,.028,steel);}}
    function wardrobe(p,w1=1.2,d1=.57,h1=2.03){p(0,h1/2,0,w1,h1,d1,timber);for(const a of [-1,1]){p(a*w1/4,h1/2,d1/2+.009,w1/2-.025,h1-.085,.018,cream);p(a*.065,h1*.52,d1/2+.034,.025,.23,.038,steel);}p(0,.045,0,w1-.08,.09,d1-.035,steel);}
    function worktop(p,w1=1.55,d1=.62){unit(p,w1,d1,.90);p(0,.905,0,w1+.02,.06,d1+.02,stone);}
    function bed(p){p(0,.15,0,1.44,.22,2.02,timber);for(let a of [-.56,.56])for(let b of [-.84,.84])p(a,.08,b,.10,.16,.10,steel);p(0,.40,0,1.42,.28,1.99,cream);p(0,.55,.27,1.44,.12,1.36,fabric);for(let a of [-.35,.35])p(a,.57,-.65,.58,.16,.40,rgb('f3eee4'));p(0,.52,-.97,1.48,.98,.08,timber);}
    function sofa(p){p(0,.26,0,1.95,.4,.81,fabric);for(let a of [-.80,.80])for(let b of [-.32,.32])p(a,.075,b,.08,.15,.08,steel);p(0,.67,-.34,1.95,.56,.16,fabric);for(let a of [-.88,.88])p(a,.53,0,.18,.28,.8,fabric);for(let a of [-.4,.4])p(a,.49,.05,.76,.13,.58,cream);for(let a of [-.49,.49])p(a,.68,-.21,.31,.25,.15,rgb('c6aa7a'));}
    function desk(p,w1=1.4,d1=.65){p(0,.755,0,w1,.07,d1,timber);for(let a of [-1,1])for(let b of [-1,1])p(a*(w1/2-.08),.365,b*(d1/2-.08),.065,.73,.065,steel);}
    function stool(p){if(panoramic){p(0,.46,0,.43,.08,.43,fabric);p(0,.74,-.18,.42,.49,.075,fabric);p(0,.245,0,.075,.41,.075,steel);p(0,.075,0,.39,.065,.06,steel);p(0,.075,0,.06,.065,.39,steel);for(const a of [-1,1]){p(a*.17,.045,0,.075,.09,.07,black);p(0,.045,a*.17,.07,.09,.075,black);}return;}p(0,.46,0,.43,.08,.43,timber);p(0,.73,-.18,.42,.48,.065,timber);for(let a of [-.16,.16])for(let b of [-.16,.16])p(a,.21,b,.045,.42,.045,steel);}
    function bookcase(p){p(0,1.02,-.17,1.2,2.04,.06,timber);for(let a of [-.58,.58])p(a,1.02,0,.055,2.04,.4,timber);for(let k=0;k<5;k++){p(0,.08+k*.46,0,1.2,.06,.4,timber);if(k<4)for(let j=0;j<6;j++){let h=.20+rnd()*.13;p(-.48+j*.17,.12+k*.46+h/2,0,.13,h,.25,pick([fabric,cream,rgb('a9624b'),rgb('7c9274'),rgb('b79c56')]));}}}
    function flower(p){p(0,.16,0,.30,.32,.30,rgb('c18d6b'));p(0,.40,0,.06,.40,.06,rgb('557b53'));for(let a of [-1,1]){p(a*.12,.49,0,.30,.16,.23,rgb('638952'));p(0,.65,a*.09,.23,.18,.25,rgb('81a36b'));}}
    const sleep=[['Поспать до утра',0,-1,{energy:100,mood:12}],['Отдохнуть 1 час',0,60,{energy:30,mood:5}]],relax=[['Отдохнуть',0,20,{energy:15,mood:6}],['Посмотреть телевизор',0,30,{mood:20,energy:8}]],wash=[['Принять душ',0,15,{hygiene:80}],['Умыться',0,5,{hygiene:22}]],food=[['Приготовить обед',20,30,{food:58,mood:5}],['Сделать чай',5,10,{mood:8,food:5}]],shop=[['Купить продукты',55,15,{food:65}],['Купить перекус',25,5,{food:28}],['Купить средства гигиены',35,10,{hygiene:40}]],read=[['Почитать книгу',0,45,{mood:25,energy:-3}]],work=typ==='work'?[['Работать 1 час (+₴ 90)',-90,60,{energy:-12,food:-8,mood:-3}],['Работать 4 часа (+₴ 360)',-360,240,{energy:-35,food:-24,mood:-10}]]:[['Почитать',0,35,{mood:20}],['Поработать за компьютером',0,30,{mood:8,energy:-4}]];
    if(kind==='Спальня'||kind==='Детская'){
      item('Кровать',1.48,2.02,1.02,U*.65,-near+.75,bed,sleep,'Кровать с матрасом, бельём и изголовьем.',1);
      item('Шкаф',1.2,.57,2.03,U*.23,near-.30,p=>wardrobe(p,1.2,.57,2.03));
      item('Тумбочка',.43,.42,.59,U*.30,-near+.22,p=>{unit(p,.43,.42,.55);p(0,.72,0,.17,.32,.17,rgb('e6cc95'));});
      item('Комод',.84,.45,.82,U*.83,near-.25,p=>unit(p,.84,.45,.82));
    }else if(['Ванная','Санузел','Душевая','Раздевалка'].includes(kind)){
      item('Ванна / душ',1.72,.78,.65,U*.71,-near+.40,p=>{p(0,.28,0,1.72,.56,.78,cream);p(0,.53,0,1.53,.03,.59,rgb('9eb9bd'));for(let a of [-1,1])p(a*.81,.55,0,.10,.16,.78,cream);for(let a of [-1,1])p(0,.55,a*.34,1.72,.16,.10,cream);p(-.68,.72,0,.06,.30,.07,steel);p(-.58,.87,0,.24,.04,.06,steel);},wash,'Ванна с бортиками и краном.');
      item('Унитаз',.49,.70,.81,U*.23,-near+.36,p=>{p(0,.18,.08,.35,.36,.47,cream);p(0,.38,.08,.49,.11,.50,cream);p(0,.435,.08,.32,.024,.33,rgb('91adb2'));p(0,.53,-.23,.43,.49,.21,cream);p(.1,.79,-.23,.065,.02,.04,steel);},[['Воспользоваться туалетом',0,5,{mood:3}]]);
      item('Раковина',.85,.54,1.77,U*.67,near-.28,p=>{unit(p,.85,.51,.81);p(0,.85,0,.85,.10,.54,cream);p(0,.906,0,.50,.016,.30,rgb('9eb9bd'));p(0,1.00,-.17,.05,.25,.05,steel);p(0,1.48,-.286,.70,.62,.10,steel);p(0,1.48,-.247,.76,.68,.035,steel);p(0,1.48,-.223,.70,.62,.012,rgb('b8d2d9'));p(-.24,1.60,-.214,.055,.32,.006,rgb('e1e9eb'));},[['Умыться',0,5,{hygiene:22}]]);
      item('Полотенца',.55,.35,.83,U*.23,near-.18,p=>{unit(p,.55,.35,.80);p(0,.87,0,.44,.10,.30,fabric);});
    }else if(['Кухня','Кухня-гостиная','Кухня кафе'].includes(kind)){
      item('Кухонная плита',1.35,.64,.94,U*.68,-near+.34,p=>{worktop(p,1.35,.64);p(.31,.95,0,.58,.035,.52,black);for(let a of [-.13,.13])for(let b of [-.12,.12])p(.31+a,.977,b,.15,.02,.15,steel);p(.31,.45,.335,.49,.44,.028,black);p(.31,.70,.36,.38,.035,.05,steel);p(-.35,.98,-.12,.27,.18,.24,rgb('a6aaa5'));},food,'Плита, духовка и столешница.');
      item('Холодильник',.67,.66,1.83,U*.19,-near+.34,p=>{p(0,.92,0,.67,1.83,.66,cream);p(0,1.36,.339,.64,.019,.015,steel);p(.24,1.12,.36,.034,.32,.052,steel);p(.24,1.59,.36,.034,.22,.052,steel);});
      item('Кухонная мойка',1.15,.63,.95,U*.72,near-.33,p=>{worktop(p,1.15,.63);p(0,.943,0,.53,.018,.43,steel);p(0,.953,0,.42,.012,.32,rgb('91a6ad'));p(0,1.05,-.20,.05,.25,.05,steel);p(0,1.15,-.10,.05,.04,.20,steel);},[['Помыть посуду',0,10,{hygiene:4,mood:3}]]);
      item('Обеденный стол',1.05,.62,.82,U*.33,near-.33,p=>{desk(p,1.05,.62);p(0,.81,0,.26,.025,.26,cream);p(.12,.85,-.13,.12,.10,.12,fabric);});
      item('Стул',.43,.43,.99,U*.40,0,stool);
    }else if(['Гостиная','Кафе','Зона отдыха'].includes(kind)){
      item('Диван',1.95,.81,.95,U*.70,-near+.43,sofa,kind==='Гостиная'||kind==='Зона отдыха'?relax:kind==='Кафе'?[['Пообедать',65,25,{food:65,mood:12}],['Кофе и десерт',35,15,{food:22,mood:18}]]:[['Отдохнуть',0,10,{energy:6}]],'Диван с отдельными подушками.');
      item('Телевизор',1.4,.44,1.35,U*.70,near-.24,p=>{unit(p,1.4,.44,.52);p(0,.59,0,.45,.06,.26,black);p(0,.95,0,1.24,.70,.10,black);p(0,.95,.056,1.15,.61,.018,rgb('334957'));},relax);
      item('Журнальный стол',.92,.48,.50,U*.67,0,p=>{p(0,.44,0,.92,.07,.48,timber);for(let a of [-.37,.37])for(let b of [-.17,.17])p(a,.20,b,.06,.4,.06,steel);p(.13,.50,0,.26,.025,.18,cream);});
      item('Растение',.32,.32,.75,U*.22,near-.18,flower);
    }else if(kind==='Кабинет мера'){
      function mayorComputer(p){desk(p,1.55,.78);p(0,.83,-.13,.34,.06,.24,black);p(0,.96,-.14,.06,.24,.06,steel);p(0,1.13,-.18,.74,.42,.07,black);p(0,1.13,-.13,.67,.35,.013,rgb('7ea3bb'));p(0,1.28,-.12,.62,.025,.008,rgb('dce8ef'));p(.34,.37,-.18,.18,.58,.40,black);p(.34,.48,.04,.10,.03,.014,steel);p(-.42,.82,.18,.44,.03,.16,black);for(let i=0;i<3;i++)for(let j=0;j<10;j++)p(-.61+j*.040,.835,.12+i*.045,.028,.008,.028,steel);}
      if(item('Рабочий стол',1.55,.78,1.34,U*.71,-near+.37,mayorComputer,work,'Кабинет мера с большим рабочим столом и компьютером.'))item('Кресло',.43,.43,.99,U*.71,-near+.98,stool);
      if(item('Диван',1.95,.81,.95,U*.30,near-.34,sofa,[['Подождать приём',0,10,{energy:4,mood:4}]],'Небольшая зона ожидания для посетителей.'))item('Журнальный стол',.92,.48,.50,U*.30,0,p=>{p(0,.44,0,.92,.07,.48,timber);for(const a of [-.37,.37])for(const c of [-.17,.17])p(a,.20,c,.06,.4,.06,steel);},null);
      item('Стеллаж',1.2,.4,2.04,U*.21,near-.22,bookcase,[['Просмотреть документы',0,12,{mood:3}]]);
      item('Растение',.32,.32,.75,U*.86,near-.18,flower);
    }else if(kind==='Зал заседаний'){
      item('Стол заседаний',2.6,1.05,.86,U*.58,0,p=>{desk(p,2.6,1.05);for(let i=-2;i<=2;i++){p(i*.44,.83,0,.20,.018,.25,cream);p(i*.44,.88,-.23,.035,.10,.035,steel);}},[['Посидеть на заседании',0,20,{mood:6}]],'Стол для заседаний совета с документами и микрофонами.');
      const meeting=furnishing.find(o=>o.name==='Стол заседаний');if(meeting){for(const sideV of [-1,1])for(const off of [-.83,0,.83]){const co=Math.cos(meeting.rot*Math.PI/2),sn=Math.sin(meeting.rot*Math.PI/2),u=meeting.u+off*co-sideV*.94*sn,v=meeting.v+off*sn+sideV*.94*co;item('Стул заседаний',.43,.43,.99,u,v,stool,null,'', (meeting.rot+(sideV>0?2:0))%4);}}
      if(panoramic){item('Экран презентаций',1.6,.36,1.75,U*.82,near-.21,p=>{p(0,.10,0,1.30,.12,.33,steel);p(0,.70,0,.12,1.28,.10,steel);p(0,1.40,0,1.6,.70,.065,black);p(0,1.40,.039,1.49,.59,.012,rgb('7ca9b8'));p(0,1.59,.047,1.39,.075,.004,cream);for(let j=0;j<5;j++)p(-.34+j*.16,1.23+j*.038,.047,.075,.12+j*.076,.004,fabric);},[['Посмотреть презентацию',0,15,{mood:6}]]);}else item('Стеллаж',1.2,.4,2.04,U*.85,near-.22,bookcase);
    }else if(kind==='Архив'){
      for(let i=0;i<3;i++)item('Архив документов',1.2,.4,2.04,U*(.22+i*.28),near-.22,p=>{p(0,1.02,-.17,1.2,2.04,.06,timber);for(const a of [-.57,.57])p(a,1.02,0,.06,2.04,.40,timber);for(let k=0;k<5;k++){p(0,.08+k*.46,0,1.12,.06,.40,timber);if(k<4)for(let j=0;j<7;j++){const c=rgb(['577888','b6a47c','78816e','9c6d55'][((k+j+i)%4)]);p(-.46+j*.15,.26+k*.46,.025,.115,.30,.26,c);p(-.46+j*.15,.31+k*.46,.159,.074,.052,.008,cream);}}},[['Просмотреть документы',0,15,{mood:4}]]);
      if(item('Обеденный стол',1.05,.62,.82,U*.57,0,p=>{desk(p,1.05,.62);p(-.18,.813,0,.25,.045,.30,cream);p(.18,.82,-.06,.22,.06,.27,fabric);},[['Разобрать документы',0,20,{mood:5}]],'Стол для работы с архивными папками.'))item('Стул',.43,.43,.99,U*.57,.7,stool);
    }else if(['Офис','Кабинет','Переговорная','Читальный зал','Приёмная','Ресепшен','Открытый офис','Зал приёма громадян','Отдел справок','Секретариат','Юридический отдел','Финансовый отдел','Кадровый отдел'].includes(kind)){
      function computer(p){desk(p,1.28,.68);p(0,.823,-.12,.28,.06,.23,black);p(0,.94,-.13,.055,.23,.06,steel);p(0,1.105,-.16,.61,.38,.06,black);p(0,1.105,-.124,.56,.33,.012,rgb('739db4'));p(0,1.25,-.116,.55,.022,.008,rgb('c0d7e1'));for(let i=0;i<4;i++)p(-.11,1.19-i*.052,-.115,.25-i*.024,.013,.008,rgb('d0e0e7'));p(.17,1.07,-.114,.13,.15,.009,rgb('456c83'));p(-.07,.81,.16,.40,.027,.15,black);for(let i=0;i<3;i++)for(let j=0;j<10;j++)p(-.245+j*.038,.828,.11+i*.045,.028,.008,.027,steel);p(.25,.825,.16,.075,.045,.11,black);p(.44,.36,-.16,.18,.55,.38,black);p(.44,.47,.034,.105,.025,.012,steel);p(.44,.55,.034,.025,.025,.013,rgb('79c5a6'),.6);}
      const spots=typ==='work'?[[U*.73,-near+.35],[U*.73,near-.35],[U*.30,-near+.35]]:[[U*.68,-near+.35]];
      for(const [pu,pv] of spots){if(item('Рабочий стол',1.28,.68,1.31,pu,pv,computer,kind==='Читальный зал'?read:work,'Компьютер, клавиатура, мышь и системный блок.'))item('Кресло',.43,.43,.99,pu,pv+.65,stool);}
      if((civic||panoramic)&&['Ресепшен','Зал приёма громадян','Приёмная'].includes(kind)){
 item('Стойка приёма',1.64,.72,1.08,U*.40,0,p=>{p(0,.42,.28,1.58,.84,.10,fabric);for(const a of [-.76,.76])p(a,.42,0,.10,.84,.66,timber);p(0,.875,0,1.64,.07,.72,timber);p(0,.98,.27,1.56,.14,.12,fabric);p(0,1.07,.24,1.64,.04,.24,timber);p(-.45,.93,-.08,.23,.04,.29,cream);p(.42,.965,-.09,.18,.11,.20,black);},[[panoramic?'Узнать об офисах':'Получить справку о городе',0,5,{mood:4}]],panoramic?'Стойка администратора бизнес-центра.':'Стойка для обращений граждан.');
 item('Скамья ожидания',1.45,.50,.86,panoramic?U-.45:U*.25,panoramic?-near*.50:near-.32,p=>{p(0,.46,0,1.45,.10,.50,fabric);p(0,.68,-.20,1.45,.42,.10,fabric);for(const a of [-.61,.61])for(const c of [-.16,.16])p(a,.22,c,.065,.44,.065,steel);},[['Подождать приём',0,10,{energy:5}]]);
 }else if(civic){item('Шкаф документов',1.1,.42,1.25,U*.25,near-.24,p=>{unit(p,1.1,.42,1.25);for(let i=0;i<3;i++)p(0,.23+i*.35,.225,.85,.024,.025,steel);});}
 if(panoramic)item('Шкаф документов',1.1,.42,.91,kind==='Ресепшен'?U*.65:U*.25,kind==='Ресепшен'?-near+.24:near-.24,p=>unit(p,1.1,.34,.91,cream));else item('Стеллаж',1.2,.4,2.04,U*.25,near-.22,bookcase);item('Растение',.32,.32,.75,U*.86,near-.18,flower);
    }else if(['Магазин','Склад','Касса','Библиотека'].includes(kind)){
      item(typ==='library'?'Книжный стеллаж':'Товары',1.2,.4,2.04,U*.67,-near+.22,bookcase,typ==='library'?read:shop);
      item('Стеллаж',1.2,.4,2.04,U*.26,near-.22,bookcase);item('Стеллаж',1.2,.4,2.04,U*.78,near-.22,bookcase);
      if(kind==='Касса')item('Касса',1.15,.58,1.22,U*.35,-near+.32,p=>{unit(p,1.15,.58,.94);p(0,1.08,-.04,.40,.22,.30,black);},shop);
    }else if(kind==='Спортзал'){
      for(let n=0;n<2;n++)item('Тренажёр',.78,1.65,1.45,U*(n?.74:.37),n?near-.85:-near+.85,p=>{p(0,.15,0,.78,.24,1.65,black);for(let a of [-.34,.34])p(a,.70,-.65,.055,1.35,.055,steel);p(0,1.35,-.65,.70,.10,.24,black);},n?null:[['Лёгкая тренировка',20,35,{mood:23,energy:-15,hygiene:-10}]]);
    }else{item('Шкаф',1.2,.55,1.6,U*.7,-near+.29,p=>wardrobe(p,1.2,.55,1.6));item('Растение',.32,.32,.75,U*.75,near-.18,flower);}
    room.renderEnd=mesh.length;
    if(!civic&&!panoramic)q(side*roomEdge,.0435,rz,.19,.003,door-.075,rgb('ad987e'),false,0,'threshold');

   }
  }
  const liftZ=-front*(d/2-1.03),portal=-front*(d/2-.15),face=portal+front*.072;
  q(0,1.11,portal,1.62,2.22,.09,dark);for(const a of [-1,1]){q(a*.365,1.105,face,.716,2.105,.044,rgb('adb6b9'));q(a*.725,1.13,face,.13,2.25,.10,metal);q(a*.68,1.11,face+front*.026,.025,2.06,.013,rgb('dbe1e1'));}q(0,2.20,face,1.58,.15,.10,metal);q(0,.050,face+front*.028,1.45,.012,.17,metal);for(const a of [-1,1])q(a*.18,.057,face+front*.04,.016,.004,.135,dark);
  q(0,2.39,face, .40,.21,.05,dark);const segs=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'];const on=segs[(f+1)%10];for(const [id,a,h,W,H] of [['a',0,.065,.069,.012],['g',0,0,.069,.012],['d',0,-.065,.069,.012],['f',-.038,.035,.012,.061],['b',.038,.035,.012,.061],['e',-.038,-.035,.012,.061],['c',.038,-.035,.012,.061]])if(on.includes(id))q(a,2.39+h,face+front*.028,W,H,.006,green,false,.9);
  q(.98,1.27,face,.17,.32,.065,metal,false,0,'detail',.012);for(const a of [-1,1]){q(.98,1.27+a*.073,face+front*.04,.085,.085,.018,dark);q(.98,1.27+a*.073,face+front*.051,.038,.036,.006,green,false,.65);}obj('Лифт · этаж '+(f+1),0,liftZ,null,'Выберите этаж');
  if(!civic&&!panoramic)q(0,2.5,front*(d/2-.19),1.38,.27,.05,rgb('6c9c85'),false,.6);
  level.shellTail=mesh.length;if(f===b.levels-1){q(0,3.10,0,w+.26,.12,d+.26,dark); q(0,3.28,0,2.8,.43,2.2,metal)}
  if(f===0&&!civic&&!panoramic){q(0,2.59,front*(d/2+.55),3.1,.20,1.35,dark); q(0,2.85,front*(d/2+.07),2.7,.29,.12,residential?wood:green,false,.6); q(0,.025,front*(d/2+.35),1.65,.045,.72,rgb('898b83'))}
 }
}
// Static broad-phase grid: exact collision tests are unchanged.
const EMPTY_SPATIAL=[];
function spatialCandidates(items, x, z, factor = 1, pad = 0.215) {
  const cache = spatialCandidates.cache || (spatialCandidates.cache = new WeakMap());
  let entry = cache.get(items);
  const size = factor===0.5?6:2;
  const key = (i, j) => i*65536+j;
  if (!entry || entry.length !== items.length || entry.factor !== factor || entry.pad !== pad) {
    const cells = new Map();
    for (const o of items) {
      const loX = Math.floor((o.x - o.w * factor - pad) / size);
      const hiX = Math.floor((o.x + o.w * factor + pad) / size);
      const loZ = Math.floor((o.z - o.d * factor - pad) / size);
      const hiZ = Math.floor((o.z + o.d * factor + pad) / size);
      for (let i = loX; i <= hiX; i++) for (let j = loZ; j <= hiZ; j++) {
        const k = key(i, j);
        let cell = cells.get(k);
        if (!cell) cells.set(k, (cell = []));
        cell.push(o);
      }
    }
    entry = { length: items.length, factor, pad, cells };
    cache.set(items, entry);
  }
  return entry.cells.get(key(Math.floor(x / size), Math.floor(z / size))) || EMPTY_SPATIAL;
}
function buildingAt(a) {
  return spatialCandidates(buildings, a.x, a.z, 0.5, 0.4).find(
    b => Math.abs(a.x - b.x) < b.w / 2 && Math.abs(a.z - b.z) < b.d / 2
  ) || null;
}

// 4 x 4 городских квартала, улицы и пешеходные зоны.
box(0,-.24,0,222,.4,222,col.grass);quad([-450,-.085,-450],[-450,-.085,450],[450,-.085,450],[450,-.085,-450],[0,1,0],rgb('607b57'));
const roadSegments=[];
function roadRect(x,z,w,d){roadSegments.push({x,z,w,d});box(x,roadY-.04,z,w,.08,d,col.road);}
// Preserve the full five-by-five street grid. Trim only dead-end tails.
for(const r of roads){
 roadRect(r,0,10,roadEdge*2);
 let start=-roadEdge;
 for(const q of roads){if(q-5>start)roadRect((start+q-5)/2,r,q-5-start,10);start=q+5;}
 if(eastConnections.includes(r))roadRect((roadEdge+100)/2,r,100-roadEdge,10);
 for(let j=-96;j<=96;j+=5){
  if(roads.some(a=>Math.abs(j-a)<=8.5))continue;
  if(Math.abs(j)+1.25<=roadEdge){box(r,roadY+.012,j,.11,.02,2.5,col.yellow);box(j,roadY+.012,r,2.5,.02,.11,col.yellow);}
 }
}
const crossingRecords=[];
function drawCityCrossing(c){for(const q of crossingStripes(c)){streetDecalQuad(q.x,q.z,q.w,q.d,col.white,roadY+.017);crossingRecords.push(q);}}
for(const c of cityCrossings)if(mainRoadAt(c.x,c.z))drawCityCrossing(c);
streetLamps();
function pavement(x,z){box(x,paveY-.12,z,35,.24,35,col.walk);}

const decorAudit={manholes:0,drains:0,bins:0,mailboxes:0,hydrants:0,busStops:0,signs:0,ads:0,cabinets:0,placements:[]};
// Surface-only geometry: no raised slabs, square backing or bark shader.
function streetDecalQuad(x,z,w,d,c,y=roadY+.008){quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[0,1,0],c,0);}
function disk(x,z,y,r,c,n=32){for(let i=0;i<n;i++){let a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n;tri([x,y,z],[x+r*Math.cos(b),y,z+r*Math.sin(b)],[x+r*Math.cos(a),y,z+r*Math.sin(a)],[0,1,0],c);}}
function roadRing(x,z,y,r1,r2,c,n=32){for(let i=0;i<n;i++){let a=i*2*Math.PI/n,b=(i+1)*2*Math.PI/n,p=(r,t)=>[x+r*Math.cos(t),y,z+r*Math.sin(t)];quad(p(r1,a),p(r1,b),p(r2,b),p(r2,a),[0,1,0],c);}}
function manhole(x,z){const y=roadY+.008;disk(x,z,y,.365,rgb('43484b'));roadRing(x,z,y,.365,.405,rgb('676c70'));roadRing(x,z,y,.405,.42,rgb('32383b'));
 // Cast-iron raised diamond pattern contained entirely within the circle.
 for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){let a=i*.085,b=j*.085;if(Math.hypot(a,b)>.315)continue;const h=y+.0016,r=.027;quad([x+a-r,h,z+b],[x+a,h,z+b+r*.58],[x+a+r,h,z+b],[x+a,h,z+b-r*.58],[0,1,0],rgb('73797b'));}decorAudit.manholes++;}
function drain(x,z,axis){const y=roadY+.008,metal=rgb('747b7f'),black=rgb('252c31');let horiz=axis==='x';const rect=(u,v,w,d,c,h=y)=>streetDecalQuad(x+(horiz?u:v),z+(horiz?v:u),horiz?w:d,horiz?d:w,c,h);rect(0,0,.72,.30,metal);rect(0,0,.66,.24,black,y+.001);for(let i=-4;i<=4;i++)rect(i*.067,0,.027,.24,metal,y+.002);rect(0,0,.66,.024,metal,y+.003);decorAudit.drains++;}
function decorFrame(x,z,rot){const g=groundHeight(x,z),c=Math.cos(rot),s=Math.sin(rot);return {g,p:(u,v,y)=>[x+u*c-v*s,g+y,z+u*s+v*c],b:(u,v,y,w,h,d,col)=>box(x+u*c-v*s,g+y,z+u*s+v*c,w,h,d,col,0,S,rot)};}
function trashBin(x,z,rot=0){const {g,p,b}=decorFrame(x,z,rot),body=rgb('456052'),rim=rgb('2c3a35'),lid=rgb('34423a'),rubber=rgb('202527'),hub=rgb('788080');
 // The body tapers toward its bottom; bevelled corners and integral lid.
 const rings=[[.14,.47,.40],[.22,.49,.42],[.83,.59,.49],[.90,.59,.49]];const ring=(r)=>{let [h,w,d]=r,a=w/2,k=d/2,e=.045;return [[-a+e,-k],[a-e,-k],[a,-k+e],[a,k-e],[a-e,k],[-a+e,k],[-a,k-e],[-a,-k+e]].map(([u,v])=>p(u,v,h));};
 for(let i=0;i<rings.length-1;i++){let a=ring(rings[i]),q=ring(rings[i+1]);for(let j=0;j<8;j++){let k=(j+1)%8,nn=norm(cross(q[j].map((v,t)=>v-a[j][t]),a[k].map((v,t)=>v-a[j][t])));quad(a[j],a[k],q[k],q[j],nn,body);}}let top=ring(rings[3]);for(let i=0;i<8;i++)tri(p(0,0,.90),top[(i+1)%8],top[i],[0,1,0],rim);
 b(0,0,.91,.63,.055,.53,rim);b(0,-.015,.953,.58,.045,.48,lid);b(0,.18,.984,.25,.025,.055,rim);
 // Real axle and round wheels, attached to the rear sides.
 const wheel=(u)=>{let a=p(u-.047,-.205,.114),q=p(u+.047,-.205,.114);parkTube(a,q,.113,rubber,14);for(let end of [a,q]){let sign=end===a?-1:1;for(let i=0;i<14;i++){let t=i*2*Math.PI/14,t2=(i+1)*2*Math.PI/14;tri(end,p(u+sign*.047,-.205+.113*Math.cos(t),.114+.113*Math.sin(t)),p(u+sign*.047,-.205+.113*Math.cos(t2),.114+.113*Math.sin(t2)),[sign*Math.cos(rot),0,sign*Math.sin(rot)],rubber);}}b(u,-.205,.114,.10,.055,.055,hub);};wheel(-.243);wheel(.243);parkTube(p(-.24,-.205,.114),p(.24,-.205,.114),.023,hub,8);
 // Feet, moulded strengthening ribs and joined rear handle.
 for(let u of [-.17,.17]){b(u,.15,.074,.09,.148,.10,rim);b(u,-.257,.79,.06,.055,.08,rim);}b(0,-.291,.79,.38,.045,.045,rim);
 for(let u of [-.16,.16])b(u,.246,.56,.045,.48,.018,body);b(0,.253,.63,.15,.12,.008,rgb('d0d8c8'));b(0,.259,.63,.095,.018,.009,rgb('536e59'));
 decorAudit.bins++;
}
function mailbox(x,z,rot=0){const {b}=decorFrame(x,z,rot),red=rgb('ad3d36'),steel=rgb('39444a');b(0,0,.30,.10,.60,.10,steel);b(0,0,.035,.25,.07,.23,steel);b(0,0,.83,.40,.55,.33,red);b(0,0,1.12,.42,.05,.35,red);b(0,.17,.93,.25,.038,.025,steel);b(0,.174,.79,.19,.095,.012,rgb('e6e1d5'));decorAudit.mailboxes++;}
function hydrant(x,z){const g=groundHeight(x,z),red=rgb('b7463c'),cap=rgb('9eaaad');parkCylinder(x,z,g,g+.07,.155,.155,cap,12,0,true);parkCylinder(x,z,g+.07,g+.60,.105,.105,red,14,0,true);parkCylinder(x,z,g+.60,g+.70,.15,.095,red,14,0,true);parkCylinder(x,z,g+.70,g+.75,.07,.07,cap,10,0,true);parkTube([x-.19,g+.43,z],[x+.19,g+.43,z],.068,red,10);for(let a of[-1,1])box(x+a*.185,g+.43,z,.065,.135,.135,cap);decorAudit.hydrants++;}
function noticeBoard(x,z,rot=0){const {b}=decorFrame(x,z,rot),steel=rgb('435159'),paper=rgb('e4e1d3'),blue=rgb('608aa0');for(let u of[-.43,.43]){b(u,0,.69,.07,1.38,.07,steel);b(u,0,.04,.17,.08,.16,steel);}b(0,0,1.46,1.02,1.02,.11,steel);for(let v of[-.063,.063]){b(0,v,1.46,.88,.88,.012,paper);b(0,v*1.2,1.76,.80,.16,.009,blue);b(-.20,v*1.2,1.39,.33,.42,.009,rgb('9eb8a3'));for(let j=0;j<5;j++)b(.22,v*1.2,1.55-j*.07,.30,.018,.009,rgb('8d9995'));}decorAudit.ads++;}
function utilityCabinet(x,z,rot=0){const {b}=decorFrame(x,z,rot),body=rgb('9ea7ab'),door=rgb('7e888e');b(0,0,.06,.74,.12,.44,rgb('5f6b70'));b(0,0,.72,.72,1.22,.42,body);b(0,0,1.35,.76,.055,.46,body);for(let u of[-.18,.18]){b(u,.218,.72,.33,1.12,.016,door);b(u-.11,.234,.73,.025,.09,.018,rgb('3b4348'));for(let i=0;i<4;i++)b(u,.229,1.12-i*.045,.18,.013,.012,rgb('59676c'));}decorAudit.cabinets++;}
function signPost(x,z,rot=0,kind='parking'){const {g,p,b}=decorFrame(x,z,rot),steel=rgb('526169'),blue=rgb('3977b9'),white=rgb('efefeb');parkCylinder(x,z,g,g+1.97,.035,.035,steel,8,0,true);b(0,0,1.83,.46,.48,.045,blue);for(let v of[-.026,.026]){b(0,v,1.83,.39,.40,.006,white);b(0,v*1.3,1.83,.35,.36,.006,blue);if(kind==='crossing'){b(0,v*1.6,1.90,.065,.065,.012,white);b(0,v*1.6,1.81,.055,.12,.012,white);b(-.037,v*1.6,1.73,.035,.055,.012,white);b(.037,v*1.6,1.73,.035,.055,.012,white);}else{b(-.065,v*1.6,1.84,.045,.24,.012,white);b(.027,v*1.6,1.94,.14,.045,.012,white);b(.027,v*1.6,1.84,.14,.045,.012,white);b(.085,v*1.6,1.89,.04,.10,.012,white);}}decorAudit.signs++;}
function busStop(x,z,rot=0){const {g,p,b}=decorFrame(x,z,rot),steel=rgb('43545d'),roof=rgb('39474e'),wood=rgb('a78b66'),panel=rgb('bccbd0');
 // Local +v is the open front facing the road. Fully supported canopy, open entrance.
 for(let u of[-1.23,1.23]){for(let v of[-.52,.52]){b(u,v,.045,.16,.09,.16,steel);b(u,v,1.08,.07,2.16,.07,steel);}b(u,0,2.12,.08,.10,1.26,steel);b(u,-.20,.94,.065,.075,.65,steel);}
 b(0,0,2.19,2.75,.12,1.43,roof);b(0,.70,2.10,2.77,.11,.06,rgb('6c7e86'));b(0,-.52,1.04,2.40,.85,.075,panel);b(0,-.52,1.48,2.40,.06,.09,steel);b(0,-.52,2.06,2.40,.065,.09,steel);
 for(let u of[-.79,.79]){b(u,-.25,.22,.09,.44,.34,steel);b(u,-.45,.65,.075,.45,.07,steel);}for(let j=0;j<3;j++){b(0,-.43+j*.11,.47,1.85,.055,.09,wood);b(0,-.45,.68+j*.095,1.85,.07,.045,wood);}b(-.91,-.50,1.72,.48,.47,.09,steel);b(-.91,-.446,1.72,.41,.40,.012,rgb('e7e5d9'));for(let j=0;j<4;j++)b(-.91,-.433,1.82-j*.058,.32,.015,.01,rgb('718791'));decorAudit.busStops++;
}
// Reject the entire generated footprint before committing it to the city mesh.
// Street furniture is subjected to the same pavement and doorway checks as the original props.
const streetEditions=[], stopClocks=[];
function blockNumber(x,z){return 1+4*Math.floor((x+90)/45)+Math.floor((z+90)/45);}
function streetFurniture(x,z,rot,kind){
 const {p,b}=decorFrame(x,z,rot), dark=rgb('304447'),steel=rgb('879397'),cream=rgb('f6eacb'),red=rgb('b95439');
 const rod=(a,c,r,color)=>parkTube(p(...a),p(...c),r,color,6);
 const digit=(value,u,v,y,size)=>{const font=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
  [...String(value)].forEach((ch,i)=>[...font[Number(ch)]].forEach((row,j)=>{for(let k=0;k<3;k++)if(Number(row)&(4>>k))b(u+(i*4+k)*size,v,y-j*size,size*.93,size*.93,.007,cream);}));};
 if(kind==='plates'){
  b(0,0,1.1,.07,2.2,.07,steel);b(0,0,2.13,1.09,.32,.07,dark);
  for(const v of [-.04,.04]){digit(blockNumber(x,z),-.19,v,2.22,.046);b(.26,v,2.13,.21,.03,.008,cream);
   for(let j=0;j<3;j++)b(.29+j*.033,v,2.13,.03,.16-j*.05,.008,cream);}
 }else if(kind==='bollards'){
  for(const u of [-.69,0,.69]){const q=p(u,0,0);parkCylinder(q[0],q[2],q[1],q[1]+.63,.083,.074,dark,8);
   parkCylinder(q[0],q[2],q[1]+.48,q[1]+.55,.081,.081,cream,8);}
 }else if(kind==='news'){
  b(0,0,.07,.67,.14,.50,dark);b(0,0,.57,.60,.95,.44,red);b(0,0,1.08,.68,.10,.51,red);
  b(0,.225,.75,.47,.41,.02,dark);b(-.025,.242,.76,.34,.33,.012,cream);
  for(let j=0;j<5;j++)b(-.025,.252,.855-j*.044,j? .22:.29,j?.013:.032,.009,dark);
  b(0,.227,.40,.43,.048,.024,dark);
 }else if(kind==='racks'||kind==='bicycles'){
  for(const v of (kind==='racks'?[-.35,.35]:[0])){
   for(const u of [-.42,.42]){b(u,v,.03,.14,.06,.14,steel);rod([u,v,.03],[u,v,.72],.032,steel);}
   rod([-.42,v,.72],[.42,v,.72],.032,steel);
  }
  if(kind==='bicycles'){
   const v=.12,c=rgb('df9b51');
   for(const u of [-.55,.55])for(let j=0;j<16;j++){
    const pt=k=>[u+.335*Math.cos(k*Math.PI/8),v,.345+.335*Math.sin(k*Math.PI/8)];
    rod(pt(j),pt(j+1),.024,dark);if(j%2===0)rod([u,v,.345],pt(j),.007,steel);
   }
   const nodes=[[-.55,v,.345],[-.19,v,.81],[0,v,.31],[.38,v,.81],[.55,v,.345]];
   for(const [a,d] of [[0,1],[0,2],[1,2],[1,3],[2,3],[3,4]])rod(nodes[a],nodes[d],.024,c);
   rod(nodes[3],[.33,v,.99],.023,steel);rod([.33,-.09,.99],[.33,.32,.99],.022,dark);
   b(-.19,v,.84,.24,.055,.11,dark);rod([0,v-.13,.31],[0,v+.16,.31],.015,steel);
  }
 }else if(kind==='chalk'){
  for(let j=0;j<5;j++)for(const u of (j%2?[ -.20,.20]:[0])){
   const v=(j-2)*.41;for(const side of [-1,1]){b(u+side*.19,v,.003,.018,.006,.40,cream);b(u,v+side*.195,.003,.38,.006,.016,cream);}
   for(let k=0;k<=j;k++)b(u-.09+(k%3)*.08,v-.04+Math.floor(k/3)*.09,.003,.035,.006,.035,rgb('e9ac92'));
  }
 }
 decorAudit[kind]++;
}
function installStreetDetails(nearby,place){
 for(const key of ['plates','racks','bicycles','news','bollards','chalk'])decorAudit[key]=0;
 const model=kind=>(x,z,rot)=>streetFurniture(x,z,rot,kind);
 for(let i=0;i<4;i++)for(let j=0;j<4;j++){
  if((i===0&&j===2)||(i===3&&j===1))continue;
  const x=roads[i]+22.5,z=roads[j]+22.5,rot=Math.PI/2;
  const kind=['bicycles','news','racks'][(i+2*j)%3];
  nearby(kind,model(kind),x-15.85,z-6.1,rot);
  nearby('plates',model('plates'),x+15.8,z+13.6,-rot);
  if((i+j)%2===0)nearby('bollards',model('bollards'),x+15.7,z-13,rot);
  else nearby('chalk',model('chalk'),x-15.55,z+1.2,rot);
 }
 for(const q of decorAudit.placements){
  if(q.kind==='news'){const f=decorFrame(q.originX,q.originZ,q.rot),a=f.p(0,.90,0);
   streetEditions.push({x:a[0],z:a[2],name:'Газетный автомат',type:'newspaper'});}
  if(q.kind==='busStops'){
   const f=decorFrame(q.originX,q.originZ,q.rot);f.b(.92,.64,2.38,.50,.50,.11,rgb('364646'));f.b(.92,.706,2.38,.44,.44,.022,rgb('f8eed6'));
   for(let i=0;i<12;i++){const a=i*Math.PI/6;f.b(.92+.174*Math.sin(a),.723,2.38+.174*Math.cos(a),.022,.022,.008,rgb('455452'));}
   stopClocks.push({x:q.originX,z:q.originZ,frame:f,rot:q.rot});
  }
 }
}

function streetDecor(){
 const isPave=(x,z)=>groundHeight(x,z)===paveY&&x>-85&&x<85&&z>-85&&z<85;
 const isRoad=(x,z)=>groundHeight(x,z)===roadY&&Math.abs(x)<99&&Math.abs(z)<99;
 function footprint(start){let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=start;i<S.length;i+=10)for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],S[i+j]);hi[j]=Math.max(hi[j],S[i+j]);}return {x:(lo[0]+hi[0])/2,z:(lo[2]+hi[2])/2,w:(hi[0]-lo[0])/2,d:(hi[2]-lo[2])/2,lo,hi};}
 function overlap(a,b,pad=0){return Math.abs(a.x-b.x)<a.w+b.w+pad&&Math.abs(a.z-b.z)<a.d+b.d+pad;}
 function place(kind,fn,x,z,args=[],road=false){let start=S.length;fn(x,z,...args);let a=footprint(start),sample=[-1,0,1],surface=road?isRoad:isPave;let ok=Number.isFinite(a.w)&&sample.every(i=>sample.every(j=>surface(a.x+i*(a.w+.025),a.z+j*(a.d+.025))));if(!road){ok=ok&&Math.abs(a.lo[1]-paveY)<.012&&!streetSolids.some(o=>overlap(a,o,.36))&&!buildings.some(b=>overlap(a,{x:b.x,z:b.z,w:b.w/2,d:b.d/2},.55))&&!buildings.some(b=>overlap(a,{x:b.x,z:b.entryZ+b.front*.9,w:1.3,d:1.2},.4));}else{ok=ok&&a.lo[1]>=roadY&&a.hi[1]<=roadY+.014&&!crossingRecords.some(o=>overlap(a,{...o,w:o.w/2,d:o.d/2},.2));}
 if(!ok){S.length=start;decorAudit[kind]--;return false;}decorAudit.placements.push({kind,...a,road,rot:args[0]||0,originX:x,originZ:z});if(!road){if(kind==='busStops'){// Collision only at physical supports and back wall; front remains walkable.
 let rot=args[0]||0,c=Math.cos(rot),s=Math.sin(rot);for(let u of[-1.23,1.23])for(let v of[-.52,.52])streetSolids.push({x:x+u*c-v*s,z:z+u*s+v*c,w:.09,d:.09});streetSolids.push({x:x+.42*s,z:z-.42*c,w:Math.abs(c)*1.20+Math.abs(s)*.18,d:Math.abs(s)*1.20+Math.abs(c)*.18});}else if(kind!=='chalk')streetSolids.push({x:a.x,z:a.z,w:a.w,d:a.d});}return true;}
 // All drains are on the asphalt, length parallel to the curb. Skip city outer shoulders.
 for(let i=0;i<roads.length;i++){let r=roads[i];for(let j=0;j<4;j++){let a=roads[j]+15,b=roads[j]+30;place('manholes',manhole,r-2.05,a,[],true);place('manholes',manhole,b,r+2.05,[],true);for(let side of[-1,1]){if((i===0&&side<0)||(i===4&&side>0))continue;place('drains',drain,r+side*4.70,a,['z'],true);place('drains',drain,b,r+side*4.70,['x'],true);}}}
 function nearby(kind,fn,x,z,rot=0){for(let d of[0,1,-1,2,-2,3,-3]){let c=Math.cos(rot),s=Math.sin(rot);if(place(kind,fn,x+d*c,z+d*s,[rot]))return true;}return false;}
 // Use block-relative coordinates, not arbitrary world positions.
 for(let i=0;i<4;i++)for(let j=0;j<4;j++){let x=roads[i]+22.5,z=roads[j]+22.5,isPark=(i===0&&j===2)||(i===3&&j===1),typ=(specialMap[`${i},${j}`]||['residence'])[0];
 if(isPark){nearby('bins',trashBin,x-15.8,z+7.4,Math.PI/2);nearby('bins',trashBin,x+15.8,z-7.4,-Math.PI/2);continue;}
 nearby('bins',trashBin,x-15.8,z+8.2,Math.PI/2);nearby('bins',trashBin,x+15.8,z-8.2,-Math.PI/2);if((i+j)%2===0)nearby('mailboxes',mailbox,x+15.8,z+3.8,-Math.PI/2);else nearby('hydrants',hydrant,x-15.8,z-3.8,Math.PI/2);
 if(['shop','cafe'].includes(typ))nearby('signs',signPost,x+15.8,z+7.5,-Math.PI/2);if(['work','library'].includes(typ))nearby('cabinets',utilityCabinet,x+12.2,z-3.6,-Math.PI/2);
 }
 for(const [i,j,side] of [[0,0,-1],[1,2,1],[2,0,1],[3,2,-1]]){let x=roads[i]+22.5,z=roads[j]+22.5;nearby('busStops',busStop,x+side*15.2,z+5.2,-side*Math.PI/2);}
 for(const [i,j,side] of [[0,3,-1],[3,0,1]]){let x=roads[i]+22.5,z=roads[j]+22.5;nearby('ads',noticeBoard,x+side*15.7,z-3.8,-side*Math.PI/2);}
 installStreetDetails(nearby,place);
}

function parkCylinder(x,z,y0,y1,r0,r1,color,N=12,glow=0,cap=true){
 const ring=(r,y,t)=>[x+r*Math.cos(t),y,z+r*Math.sin(t)];
 for(let i=0;i<N;i++){let a=i*2*Math.PI/N,b=(i+1)*2*Math.PI/N,m=(a+b)/2,nn=norm([Math.cos(m),(r0-r1)/Math.max(.001,y1-y0),Math.sin(m)]);quad(ring(r0,y0,a),ring(r0,y0,b),ring(r1,y1,b),ring(r1,y1,a),nn,color,glow);if(cap)tri([x,y1,z],ring(r1,y1,a),ring(r1,y1,b),[0,1,0],color,glow);}
}
function parkTube(a,b,r,c,N=6,g=0){const axis=norm(b.map((v,i)=>v-a[i])),u=norm(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),v=cross(axis,u);const p=(q,t)=>q.map((x,i)=>x+r*(u[i]*Math.cos(t)+v[i]*Math.sin(t)));for(let i=0;i<N;i++){let t=i*2*Math.PI/N,h=(i+1)*2*Math.PI/N,n=norm(u.map((x,j)=>x*Math.cos((t+h)/2)+v[j]*Math.sin((t+h)/2)));quad(p(a,t),p(a,h),p(b,h),p(b,t),n,c,g);}}
function parkRing(x,z,y0,y1,inner,outer,c,N=32){for(let i=0;i<N;i++){const a=i*2*Math.PI/N,b=(i+1)*2*Math.PI/N,m=(a+b)/2,p=(r,y,t)=>[x+r*Math.cos(t),y,z+r*Math.sin(t)],n=[Math.cos(m),0,Math.sin(m)];quad(p(outer,y0,a),p(outer,y0,b),p(outer,y1,b),p(outer,y1,a),n,c);quad(p(inner,y0,b),p(inner,y0,a),p(inner,y1,a),p(inner,y1,b),n.map(v=>-v),c);quad(p(inner,y1,a),p(outer,y1,a),p(outer,y1,b),p(inner,y1,b),[0,1,0],c);}}
function buildPark(x,z,garden){
 const p={x,z,name:garden?'Сад «Северный»':'Сквер «Фонтанный»',garden,paths:[],features:[],spots:[],walkNodes:[]};parks.push(p);
 const stone=rgb('bdbaa9'),paving=rgb(garden?'a9aaa0':'c5bdb0'),grass=rgb(garden?'527c44':'608346'),wood=rgb('a17a52'),steel=rgb('35494b'),flowerColors=['d16c80','f3d7a0','bd87cf','e69d5a'].map(rgb);
 const rect=(a,b,w,d,c,kind)=>{p.features.push({x:x+a,z:z+b,w,d,color:c,kind});};
 const block=(a,b,w,d)=>streetSolids.push({x:x+a,z:z+b,w:w/2,d:d/2});
 const spot=(name,a,b,description,actions)=>{let q={name,x:x+a,z:z+b,type:'park',description,actions};p.spots.push(q);parkSpots.push(q);};
 const y=(a,b)=>groundHeight(x+a,z+b);
 // One height for sidewalks, grass, paths and court. No overlapping top faces.
 const surface=parkY;
 box(x,surface-.15,z,35,.22,35,col.walk); // foundation ends below every finished surface
 for(const [a,b,w,d] of [[-16,0,3,35],[16,0,3,35],[0,-16,29,3],[0,16,29,3]])box(x+a,surface-.02,z+b,w,.04,d,col.walk);
 function flat(a,b,w,d,c,g=0,raise=0){const xx=x+a,zz=z+b,yy=surface+raise;quad([xx-w/2,yy,zz-d/2],[xx-w/2,yy,zz+d/2],[xx+w/2,yy,zz+d/2],[xx+w/2,yy,zz-d/2],[0,1,0],c,g);}
 const cuts=[-14.5,-12,-10,-4,-1.3,1.3,4,10,12,14.5];
 const cx=courtLayout.a,cz=courtLayout.b;
 if(garden)cuts.push(cx-courtLayout.w/2,cx+courtLayout.w/2,cz-courtLayout.d/2,cz+courtLayout.d/2);
 const bounds=[...new Set(cuts)].sort((a,b)=>a-b);
 for(let i=0;i<bounds.length-1;i++)for(let j=0;j<bounds.length-1;j++){
  let a=(bounds[i]+bounds[i+1])/2,b=(bounds[j]+bounds[j+1])/2,w=bounds[i+1]-bounds[i],d=bounds[j+1]-bounds[j];
  const court=garden&&onCourt(a,b),path=parkPath(a,b),kind=court?'court':path?'path':'grass';
  flat(a,b,w,d,court?rgb('557c74'):path?paving:grass,court?0:path?0:-2);
  parkGeometryAudit.tiles.push({park:p.name,a,b,w,d,kind,y:surface});
  if(path){p.paths.push({x:x+a,z:z+b,w,d});for(let t=bounds[i]+.72;t<bounds[i+1]-.15;t+=.72)flat(t,b,.009,d-.025,rgb('a3a19a'),0,.0018);}
 }
 // Small benches face the actual view; colliders match their rotation.
 function seat(a,b,ang){const yy=y(a,b),c=Math.cos(ang),s=Math.sin(ang),q=(u,v,h,w,hh,d,col)=>box(x+a+u*c-v*s,yy+h,z+b+u*s+v*c,w,hh,d,col,0,S,ang);for(let u of [-.71,.71]){q(u,0,.20,.10,.40,.46,steel);q(u,.24,.63,.085,.75,.085,steel);}for(let j=0;j<4;j++)q(0,-.21+j*.14,.45,1.86,.07,.125,wood);for(let j=0;j<3;j++)q(0,.24,.64+j*.13,1.86,.10,.065,wood);const w=Math.abs(c)*1.86+Math.abs(s)*.64,d=Math.abs(s)*1.86+Math.abs(c)*.64;block(a,b,w,d);rect(a,b,w,d,'#906d47','bench');support('park bench',x+a,z+b,yy);registerPublicSeats(x+a,z+b,ang,-.035,.485,'bench',[-.53,.53],-.87);spot('Скамейка',a+.78*s,b-.78*c,'Тихое место для отдыха с видом на парк.',[['Посидеть 20 минут',0,20,{energy:17,mood:16}],['Почитать на скамейке',0,35,{mood:24,energy:9}]]);}
 function post(a,b){const yy=y(a,b),xx=x+a,zz=z+b;parkCylinder(xx,zz,yy,yy+.13,.20,.17,steel);parkCylinder(xx,zz,yy+.13,yy+2.56,.09,.045,steel);parkCylinder(xx,zz,yy+2.55,yy+2.83,.18,.25,rgb('e3dec1'),10,streetLampLens);parkCylinder(xx,zz,yy+2.83,yy+2.97,.28,.05,steel,10);block(a,b,.38,.38);support('park lamp',xx,zz,yy);lampRecords.push({x:xx,z:zz,g:yy,headX:xx,headY:yy+2.7,headZ:zz,model:'park'});rect(a,b,.38,.38,'#e3d19a','lamp');}
 function bin(a,b){let yy=y(a,b);parkCylinder(x+a,z+b,yy,yy+.70,.20,.24,steel,10);parkRing(x+a,z+b,yy+.69,yy+.75,.13,.25,rgb('626e66'),10);block(a,b,.50,.50);rect(a,b,.5,.5,'#52615a','bin');publicBins.push({x:x+a,z:z+b,h:.74});}
 // Curved, closed low-poly petals and leaves, baked into the static street mesh.
 function petal(root,angle,len,width,lift,c){
  const u=[Math.cos(angle),0,Math.sin(angle)],v=[-u[2],0,u[0]];
  const P=(along,side,h)=>[root[0]+u[0]*along+v[0]*side,root[1]+h,root[2]+u[2]*along+v[2]*side];
  const ring=[P(0,0,0),P(len*.43,width*.5,lift*.38),P(len*.82,width*.37,lift*.85),P(len,0,lift),P(len*.82,-width*.37,lift*.85),P(len*.43,-width*.5,lift*.38)];
  const center=P(len*.56,0,lift*.60+width*.19),bottom=P(len*.56,0,lift*.60-width*.10);
  const shade=c.map(n=>n*.74);for(let j=0;j<6;j++){let a=ring[j],b=ring[(j+1)%6];let n=norm(cross(a.map((q,k)=>q-center[k]),b.map((q,k)=>q-center[k])));if(n[1]<0)n=n.map(q=>-q);tri(center,a,b,n,c);tri(bottom,b,a,n.map(q=>-q),shade);}
 }
 function flowers(a,b,ww,dd){
  const yy=y(a,b),soilY=yy+.23;
  box(x+a,yy+.10,z+b,ww,.20,dd,stone);box(x+a,yy+.21,z+b,ww-.14,.04,dd-.14,rgb('685642'));
  block(a,b,ww,dd);rect(a,b,ww,dd,'#a38d69','flower');let i=0;
  for(let u=-ww/2+.25;u<ww/2-.19;u+=.44)for(let v=-dd/2+.25;v<dd/2-.19;v+=.46){
   const index=i++,phase=index*2.399963,xx=x+a+u+.035*Math.sin(phase),zz=z+b+v+.035*Math.cos(phase),t=.25+.075*(.5+.5*Math.sin(index*1.7)),top=[xx+.025*Math.sin(phase),soilY+t,zz+.025*Math.cos(phase)];
   let stem=[xx,soilY-.008,zz],c=flowerColors[(index+Math.round(a+b+50))%4],leaf=rgb(index%2?'5b8941':'397142');
   parkTube(stem,top,.010,rgb('47733e'),5);
   for(let k=0;k<2;k++){let root=[xx,soilY+t*(.3+k*.28),zz];petal(root,phase+k*2.8,.105,.056,.055,leaf);}
   const tulip=index%3===0,N=tulip?5:6;
   for(let k=0;k<N;k++){const ang=phase+k*2*Math.PI/N;petal(top,ang,tulip?.063:.095,tulip?.065:.055,tulip?.080:.020,c.map(q=>Math.min(1,q*(k%2?1.04:.94))));}
   parkCylinder(top[0],top[2],top[1]-.007,top[1]+.023,.027,.022,rgb('e8b64f'),7);
   parkGeometryAudit.flowers.push({x:xx,z:zz,bottom:soilY-.008,top:top[1],type:tulip?'tulip':'daisy'});
  }
 }
 function shrub(a,b){let yy=y(a,b);parkCylinder(x+a,z+b,yy,yy+.35,.25,.58,rgb('4b733b'),8,-2);parkCylinder(x+a,z+b,yy+.35,yy+.73,.58,.25,rgb('67944d'),8,-2);block(a,b,.94,.94);rect(a,b,1,1,'#4f8247','shrub');}
 // Paths retain clear central walking lanes. Lamps and flower beds are on their edges.
 for(const a of [-1,1])for(const b of [-1,1]){seat(a*2.8,b*3.08,b===1?0:Math.PI);post(a*9.65,b*9.65);post(a*2.1,b*12.7);bin(a*4.52,b*3.05);flowers(a*6.8,b*2.45,3.8,1.05);shrub(a*13.3,b*9.3);}
 for(let a of [-13,-6,6,13])for(let b of [-13,13])tree(x+a,z+b);
 // Entrance signs, away from the walkable central axis.
 for(let b of [-1,1]){let yy=y(2.7,b*13.9);for(let u of [-.72,.72])box(x+2.7+u,yy+.64,z+b*13.9,.09,1.28,.09,steel);box(x+2.7,yy+1.31,z+b*13.9,1.68,.58,.12,steel);box(x+2.7,yy+1.31,z+b*13.9-b*.071,1.52,.44,.018,rgb('78915f'));block(2.7,b*13.9,1.68,.18);}
 if(!garden){
  const yy=pathY;
  fountainWaterCenter={x,z,y:yy+.43};parkCylinder(x,z,yy,yy+.16,2.14,2.14,stone,36);parkRing(x,z,yy+.16,yy+.53,1.82,2.06,stone,36);parkRing(x,z,yy+.50,yy+.60,1.77,2.12,rgb('ddd7c6'),36);// The floor of the bowl renders before the separate water surface.
  parkCylinder(x,z,yy+.160,yy+.175,1.81,1.81,rgb('688b88'),36);
  for(let j=0;j<48;j++){
   const a=j*Math.PI/24,b=(j+1)*Math.PI/24;
   const point=(radius,angle,y)=>[x+radius*Math.cos(angle),y,z+radius*Math.sin(angle)];
   const floor=yy+.178;
   const sector=rgb(j%2?'91a9a0':'809b93');
   tri([x,floor,z],point(1.47,b,floor),point(1.47,a,floor),[0,1,0],sector);
   quad(point(1.47,a,floor),point(1.47,b,floor),point(1.811,b,floor),point(1.811,a,floor),[0,1,0],rgb(j%2?'536f71':'54777a'));
   tri([x,yy+.43,z],point(1.819,b,yy+.43),point(1.819,a,yy+.43),[0,1,0],rgb('3c9eac'),7.5,fountainSurface);
  }
  parkCylinder(x,z,yy+.16,yy+.79,.37,.29,stone,16);parkCylinder(x,z,yy+.79,yy+.88,.42,.42,stone,16);
  // Arcing jets are static meshes; the shader moves highlights along them.
  const water=rgb('b5dde4');for(let j=0;j<8;j++){let a=j*Math.PI/4;let prev=[x+.20*Math.cos(a),yy+.88,z+.20*Math.sin(a)];for(let k=1;k<=10;k++){let t=k/10,r=.20+t*1.42,q=[x+r*Math.cos(a),yy+.88+.83*Math.sin(t*Math.PI)-.43*t,z+r*Math.sin(a)];parkTube(prev,q,.026,water,5,8.5);prev=q;}}parkTube([x,yy+.88,z],[x,yy+1.95,z],.037,water,7,8.5);
  block(0,0,4.24,4.24);rect(0,0,4.24,4.24,'#499eaf','fountain');spot('Фонтан',0,2.78,'Водные струи, каменная чаша и отражения неба.',[['Полюбоваться фонтаном',0,15,{mood:19}],['Отдохнуть у воды',0,25,{mood:23,energy:7}]]);
  // Picnic tables on two spacious lawn islands.
  for(let a of [-7.1,7.1]){let b=-7.05,yy=y(a,b);box(x+a,yy+.74,z+b,1.75,.085,.84,wood);for(let u of [-.67,.67])for(let v of [-.28,.28])box(x+a+u,yy+.35,z+b+v,.10,.70,.10,steel);for(let side of [-1,1]){box(x+a,yy+.44,z+b+side*.78,1.75,.09,.32,wood);for(let u of [-.68,.68])box(x+a+u,yy+.21,z+b+side*.78,.12,.42,.12,steel);}block(a,b,1.85,1.90);rect(a,b,1.85,1.90,'#99774f','picnic');spot('Столик для пикника',a,b+1.5,'Деревянный стол со скамейками.',[['Перекусить',12,15,{food:24,mood:13}],['Устроить пикник',25,40,{food:38,mood:28}]]);}
 }else{
  // Open pavilion: only posts are solid at player height, no invisible wall.
  let yy=pathY;for(let a of [-1,1])for(let b of [-1,1]){box(x+a*2.12,yy+1.3,z+b*2.12,.20,2.6,.20,wood);block(a*2.12,b*2.12,.23,.23);}
  for(let a of [-1,1]){box(x+a*2.12,yy+2.58,z,.22,.22,4.55,wood);box(x,yy+2.58,z+a*2.12,4.55,.22,.22,wood);}
  // Hipped roof with four triangular panels and raised ridge.
  const top=[x,yy+3.44,z], corners=[[x-2.48,yy+2.69,z-2.48],[x+2.48,yy+2.69,z-2.48],[x+2.48,yy+2.69,z+2.48],[x-2.48,yy+2.69,z+2.48]];for(let i=0;i<4;i++){let a=corners[i],b=corners[(i+1)%4],n=norm(cross(b.map((v,j)=>v-a[j]),top.map((v,j)=>v-a[j])));if(n[1]<0)n=n.map(v=>-v);tri(a,b,top,n,rgb(i%2?'62766a':'74877a'));}box(x,yy+2.62,z,4.96,.10,4.96,wood);box(x,yy+2.54,z,.45,.08,.45,rgb('eae3c6'),3.2);rect(0,0,4.96,4.96,'#8c9f85','pavilion');spot('Беседка',0,0,'Открытая садовая беседка для встреч и отдыха.',[['Отдохнуть в тени',0,30,{mood:24,energy:20}],['Почитать',0,45,{mood:29,energy:5}]]);
  // The recreation court is part of the ground mesh, not a floating overlay.
  let {a,b,w,d}=courtLayout,gg=y(a,b);const line=rgb('f1e9d5'),lineY=.003;
  const mark=(u,v,ww,dd)=>flat(a+u,b+v,ww,dd,line,0,lineY);
  const hw=w/2-.14,hd=d/2-.14;
  for(let side of [-1,1]){mark(side*hw,0,.045,2*hd-.045);mark(0,side*hd,2*hw+.045,.045);}
  mark(0,.65,2*hw-.07,.045);
  // Small key with non-overlapping line corners.
  for(let side of [-1,1])mark(side*.92,-1.72,.045,1.62);
  mark(0,-.89,1.885,.045);
  const poleZ=b-2.4,poleX=a,px=x+poleX,pz=z+poleZ;
  parkCylinder(px,pz,gg,gg+.09,.17,.17,steel,10);parkTube([px,gg+.09,pz],[px,gg+2.6,pz],.057,steel,10);
  parkTube([px,gg+2.6,pz],[px,gg+2.6,pz+.26],.046,steel,8);
  box(px,gg+2.62,pz+.30,1.05,.68,.075,rgb('dce4df'));box(px,gg+2.57,pz+.345,.48,.27,.016,rgb('7b9694'));
  const rimZ=pz+.61,rimY=gg+2.42,rimR=.205,rimC=rgb('c46e35');
  parkTube([px,rimY,pz+.34],[px,rimY,rimZ-.18],.023,rimC,7);
  for(let k=0;k<16;k++){let t=k*Math.PI/8,tt=(k+1)*Math.PI/8;let r=[px+Math.cos(t)*rimR,rimY,rimZ+Math.sin(t)*rimR],rr=[px+Math.cos(tt)*rimR,rimY,rimZ+Math.sin(tt)*rimR];parkTube(r,rr,.018,rimC,6);if(k%2===0){let q=[px+Math.cos(tt)*.12,rimY-.25,rimZ+Math.sin(tt)*.12];parkTube(r,q,.006,line,4);parkTube(rr,q,.006,line,4);}}
  block(poleX,poleZ,.34,.34);support('sport hoop',px,pz,gg);
  // Side exercise bar: supports are grounded and do not obstruct the court entrance.
  for(let u of [-1,1]){let xx=x+a+u*.65,zz=z+b+2.15;parkCylinder(xx,zz,gg,gg+.075,.13,.13,steel,8);parkTube([xx,gg+.075,zz],[xx,gg+1.85,zz],.043,steel,8);block(a+u*.65,b+2.15,.26,.26);support('sport bar',xx,zz,gg);}
  parkTube([x+a-.65,gg+1.85,z+b+2.15],[x+a+.65,gg+1.85,z+b+2.15],.037,steel,8);
  rect(a,b,w,d,'#557c74','sport');parkGeometryAudit.courts.push({x:x+a,z:z+b,w,d,y:gg});
  spot('Спортивная площадка',a,b+.4,'Мини-площадка с резиновым покрытием, баскетбольным кольцом и турником.',[['Лёгкая разминка',0,15,{mood:15,energy:-5}],['Поиграть с мячом',0,25,{mood:25,energy:-10,hygiene:-4}]]);
  for(let a of [7.1,-7.1]){flowers(a,7.0,3.7,2.2);}
 }
 for(let a of [-1,1])for(let b of [-1,1]){p.walkNodes.push({x:x+a*11,z:z+b*11},{x:x+a*11,z:z+b*6},{x:x+a*6,z:z+b*11});}
 // Main NPC destination is on a wide path, outside all colliders.
 const entry={x,z:z+6,type:'park',name:p.name,park:p};places.push(entry);p.entry=entry;
}

const groceryCatalog=[{id:'bread',name:'Хлеб',price:24,food:24,color:'c49555',accent:'f0d8a6',shape:'loaf'},{id:'milk',name:'Молоко',price:32,food:19,color:'f4f7fb',accent:'6ea6da',shape:'carton'},{id:'apple',name:'Яблоки',price:18,food:16,color:'c55345',accent:'7bc15e',shape:'fruit'},{id:'veg',name:'Овощи',price:38,food:32,color:'6c9b55',accent:'e58a4c',shape:'veg'},{id:'cheese',name:'Сыр',price:52,food:38,color:'e4c764',accent:'fff0b8',shape:'wedge'},{id:'water',name:'Вода',price:12,food:7,color:'7ab8d0',accent:'dff4fb',shape:'bottle'},{id:'rice',name:'Рис',price:39,food:42,color:'dfd8ca',accent:'b99c64',shape:'bag'},{id:'tea',name:'Чай',price:27,food:8,color:'527e62',accent:'d8e8d3',shape:'box'}];
const groceryAudit={purchases:0,npcPurchases:0,committed:0,fulfilled:0,postponed:0};
function grocery(x,z){
 const w=11.2,d=8.8,y=base,front=1,mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[],level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'shop',name:'Продукты №'+(1+buildings.filter(q=>q.kiosk).length),levels:1,floors:[level],entryZ:z+d/2,kiosk:true,stock:Object.fromEntries(groceryCatalog.map(g=>[g.id,72])),revenue:0};
 buildings.push(b);
 const place={x,z:b.entryZ+.9,type:'shop',name:b.name,front,building:b};places.push(place);b.place=place;colliders.push({x,z,w:w/2,d:d/2,building:b});
 const C={wall:rgb('e8e1d4'),green:rgb('2f785d'),dark:rgb('21343a'),white:rgb('f6f1e8'),steel:rgb('7d8a90'),wood:rgb('ad8e67'),floor:rgb('cfd2cc'),glass:rgb('b9dce8'),trim:rgb('d4cab8'),fruit:rgb('cb7840')};
 function q(a,h,c,ww,hh,dd,col,solid=false,g=0,kind='detail'){box(x+a,y+h,z+c,ww,hh,dd,col,g,mesh);level.opaqueBoxes.push({x:x+a,y:y+h,z:z+c,w:ww/2,h:hh/2,d:dd/2,kind});if(solid){const o={x:x+a,z:z+c,w:ww/2,d:dd/2};solids.push(o);shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')',kind});}}
 const wall=(a,h,c,ww,hh,dd,solid=true)=>q(a,h,c,ww,hh,dd,C.wall,solid,facadeMaterial,'wall');
 const deco=(a,h,c,ww,hh,dd,col)=>q(a,h,c,ww,hh,dd,col,false,0,'decor');
 q(0,-.10,0,w,.20,d,C.floor); q(0,.022,0,w-.16,.044,d-.16,rgb('d9ddd7'));
 // One facade coordinate system. Masonry ends exactly at each aperture.
 const fz=d/2,half=w/2,th=.18;
 wall(0,1.5,-fz,w+th,3,th);wall(-half,1.5,0,th,3,d-th);wall(half,1.5,0,th,3,d-th);
 const openings=[{a:-4.575,b:-1.825,lo:.86,hi:2.28},{a:-1.075,b:1.075,lo:0,hi:2.30,door:true},{a:1.825,b:4.575,lo:.86,hi:2.28}];
 function masonry(a,b,lo,hi,solid=true){if(b-a>1e-6&&hi-lo>1e-6)wall((a+b)/2,(lo+hi)/2,fz,b-a,hi-lo,th,solid);}
 function framePiece(a,b,lo,hi,solid=false){q((a+b)/2,(lo+hi)/2,fz,b-a,hi-lo,.205,C.dark,solid,0,'frame');}
 let cursor=-half-th/2;
 for(const o of openings){masonry(cursor,o.a,0,3);masonry(o.a,o.b,o.hi,3,false);const m=(o.a+o.b)/2;
  if(o.door){const t=.10;framePiece(o.a,o.a+t,0,o.hi,true);framePiece(o.b-t,o.b,0,o.hi,true);framePiece(o.a+t,o.b-t,2.20,o.hi);const door=registerDoor(b,level,'x',x+m,z+fz,o.b-o.a-2*t,'Вход · Продукты',true);door.panelTop=2.22;door.panelBottom=.001;}
  else{masonry(o.a,o.b,0,o.lo);emitBuildingWindow(level,'x',1,x,z+fz,y,o.a,o.b,o.lo,o.hi,th,.075,C.dark,C.trim,C.glass);}
  cursor=o.b;
 }
 masonry(cursor,half+th/2,0,3);
 q(0,3.09,0,w+.20,.18,d+.20,C.dark);q(0,2.70,fz+.28,w+.02,.56,.42,C.green);q(0,2.39,fz+.39,w+.02,.10,.48,C.dark);
 // sign
 const glyphs={'П':['11111','10001','10001','10001','10001','10001','10001'],'Р':['11110','10001','10001','11110','10000','10000','10000'],'О':['01110','10001','10001','10001','10001','10001','01110'],'Д':['01110','01010','01010','01010','10001','11111','10001'],'У':['10001','10001','01010','00100','01000','10000','10000'],'К':['10001','10010','10100','11000','10100','10010','10001'],'Т':['11111','00100','00100','00100','00100','00100','00100'],'Ы':['10001','10001','10001','11101','10101','10101','11101']};
 [...'ПРОДУКТЫ'].forEach((ch,i)=>glyphs[ch].forEach((row,j)=>[...row].forEach((v,k)=>{if(v==='1')q((i*6+k-23)*.074,2.92-j*.055,fz+.49,.070,.053,.024,C.white,false,.20)})));
 // Interior ceiling lining meets the roof slab; its underside is at 2.94 m.
 const ceilingBottom=2.94;
 q(0,(ceilingBottom+3.012)/2,0,w-.14,3.012-ceilingBottom,d-.14,rgb('e5e5de'),false,.08,'ceiling');
 level.shellEnd=mesh.length;
 // Flush-mounted fixtures: housing overlaps ceiling by 5 mm; diffuser overlaps housing by 5 mm.
 // Both visible parts use the same horizontal center and have a continuous connection.
 for(const ax of [-3.0,0,3.0]){
  q(ax,ceilingBottom-.030,-.2,1.10,.070,.46,rgb('aeb7ba'),false,0,'lightHousing');
  q(ax,ceilingBottom-.075,-.2,1.02,.030,.38,rgb('fff8e7'),false,1.0,'lightDiffuser');
 }
 rooms.push({name:'Торговый зал',x,z,w:5.50,d:4.30,f:0,apartment:null,furniture:[]});
 // Open display fixtures. The collision footprint is separate from the visible geometry.
 b.displayProducts=[];b.displayFixtures=[];
 const ivory=rgb('f0eee6'),metal=rgb('52605e'),lightWood=rgb('c4a47c');
 function footprint(u,v,w,d){const o={x:x+u,z:z+v,w:w/2,d:d/2,kind:'fixture'};solids.push(o);shapes.push({...o,color:'#bba58a'});}
 function transform(cx,cz,angle,u,v){const c=Math.cos(angle),s=Math.sin(angle);return [cx+u*c-v*s,cz+u*s+v*c];}
 function block(cx,cz,angle,u,v,h,w,hh,d,col,kind='fixture'){const [a,c]=transform(cx,cz,angle,u,v);box(x+a,y+h,z+c,w,hh,d,col,0,mesh,angle);level.opaqueBoxes.push({x:x+a,y:y+h,z:z+c,w:(Math.abs(Math.cos(angle))*w+Math.abs(Math.sin(angle))*d)/2,h:hh/2,d:(Math.abs(Math.sin(angle))*w+Math.abs(Math.cos(angle))*d)/2,kind});}
 // Each product is built in coordinates whose origin is the exact shelf top.
 function prod(g,u,v,h,rot=0,variation=0){const first=mesh.length,main=rgb(g.color),accent=rgb(g.accent),white=rgb('f8f6ee'),dark=rgb('66452c');const T=(a,b,c)=>{const p=transform(u,v,rot,a,c);return [x+p[0],y+h+b,z+p[1]];};const add=(a,b,c,w,hh,d,col)=>{const p=T(a,b,c);box(...p,w,hh,d,col,0,mesh,rot);};
  function lathe(rings,col,N=10,stretch=1){const P=(r,dy,t)=>T(Math.cos(t)*r*stretch,dy,Math.sin(t)*r);for(let j=0;j<rings.length-1;j++){const [h0,r0]=rings[j],[h1,r1]=rings[j+1];for(let i=0;i<N;i++){let a=i*2*Math.PI/N,k=(i+1)*2*Math.PI/N,m=(a+k)/2;const n=norm([Math.cos(m+rot),(r0-r1)/Math.max(.001,h1-h0),Math.sin(m+rot)]);quad(P(r0,h0,a),P(r0,h0,k),P(r1,h1,k),P(r1,h1,a),n,col,0,mesh);}}const [hi,ri]=rings.at(-1);for(let i=0;i<N;i++)tri(T(0,hi,0),P(ri,hi,(i+1)*2*Math.PI/N),P(ri,hi,i*2*Math.PI/N),[0,1,0],col,0,mesh);}
  if(g.shape==='loaf'){lathe([[0,.063],[.025,.077],[.09,.08],[.14,.06],[.15,.025]],main,10,1.35);for(let i of [-.05,0,.05])add(i,.145,0,.018,.009,.065,accent);}
  else if(g.shape==='carton'){add(0,.102,0,.117,.204,.105,white);add(0,.09,.055,.118,.095,.008,accent);add(0,.22,0,.105,.032,.085,white);add(0,.246,0,.052,.026,.05,accent);add(0,.15,.059,.08,.023,.004,white);}
  else if(g.shape==='fruit'){lathe([[0,.024],[.022,.062],[.075,.078],[.13,.066],[.15,.032]],variation%3===0?rgb('a5b94e'):main,10);add(0,.158,0,.014,.028,.014,dark);add(.023,.166,0,.045,.009,.026,rgb('588646'));}
  else if(g.shape==='veg'){lathe([[0,.024],[.02,.055],[.08,.063],[.125,.043],[.14,.018]],variation%2?rgb('d87945'):main,10);add(0,.143,0,.06,.025,.037,rgb('457c42'));}
  else if(g.shape==='wedge'){const p=[T(-.09,0,-.06),T(.09,0,-.06),T(-.09,0,.065),T(-.09,.115,-.06),T(.09,.115,-.06),T(-.09,.115,.065)];const n0=[0,1,0];tri(p[3],p[4],p[5],n0,accent,0,mesh);tri(p[0],p[2],p[1],[0,-1,0],main,0,mesh);for(const [i,j] of [[0,1],[1,2],[2,0]]){const d=p[j].map((v,k)=>v-p[i][k]);quad(p[i],p[j],p[j+3],p[i+3],norm([-d[2],0,d[0]]),main,0,mesh);} }
  else if(g.shape==='bottle'){lathe([[0,.038],[.015,.045],[.19,.045],[.224,.028],[.25,.023]],main,10);lathe([[.25,.024],[.27,.024]],rgb('397fb0'),10);lathe([[.074,.046],[.135,.046]],accent,10);}
  else if(g.shape==='bag'){add(0,.105,0,.128,.21,.083,main);add(0,.016,0,.14,.032,.09,accent);add(0,.216,0,.14,.024,.083,accent);add(0,.12,.044,.093,.09,.007,rgb('f7eee0'));}
  else{add(0,.095,0,.14,.19,.098,main);add(0,.13,.05,.105,.078,.007,accent);add(0,.04,.051,.10,.014,.008,rgb('d7bb7b'));}
  let lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];for(let i=first;i<mesh.length;i+=10)for(let k=0;k<3;k++){lo[k]=Math.min(lo[k],mesh[i+k]);hi[k]=Math.max(hi[k],mesh[i+k]);}b.displayProducts.push({id:g.id,lo,hi,support:y+h});
 }
 function shelf(cx,cz,angle,width,depth,rows,kind){const height=2.02,back=-depth/2+.035,front=depth/2;const side=rgb(kind==='cooler'?'a6b5b9':'52635e'),board=kind==='cooler'?ivory:lightWood;const put=(u,v,h,w,hh,d,col)=>block(cx,cz,angle,u,v,h,w,hh,d,col);
  put(0,back,height/2,width,height,.065,kind==='cooler'?rgb('c8d7d9'):rgb('bba687'));for(const u of [-width/2+.035,width/2-.035]){put(u,0,height/2,.07,height,depth,side);}
  put(0,0,.07,width,.14,depth,side);put(0,0,height-.035,width,.07,depth,side);footprint(cx,cz,Math.abs(Math.cos(angle))*width+Math.abs(Math.sin(angle))*depth,Math.abs(Math.sin(angle))*width+Math.abs(Math.cos(angle))*depth);
  const levels=[.20,.65,1.10,1.55];for(let r=0;r<levels.length;r++){const h=levels[r];put(0,0,h-.028,width-.12,.056,depth-.04,board);put(0,front-.017,h-.025,width-.10,.055,.036,ivory);const ids=rows[r],cols=Math.floor((width-.30)/.24);for(let i=0;i<cols;i++){const id=ids[Math.min(ids.length-1,Math.floor(i*ids.length/cols))],g=groceryCatalog.find(g=>g.id===id),u=(i-(cols-1)/2)*.24;const pos=transform(cx,cz,angle,u,.045);prod(g,pos[0],pos[1],h,angle,i);if(i%3===1)put(u,front+.003,h-.022,.105,.037,.012,rgb('faf5e4'));}}
  b.displayFixtures.push({kind,cx:x+cx,cz:z+cz,angle,width,depth,levels:levels.map(h=>y+h)});
 }
 shelf(-4.94,-2.10,-Math.PI/2,2.95,.60,[['rice','tea'],['bread'],['tea','rice'],['bread','tea']],'dry');
 shelf(4.94,-2.10,Math.PI/2,2.95,.60,[['water'],['rice','tea'],['bread'],['tea']],'dry');
 shelf(0,-3.92,0,3.50,.63,[['rice','tea'],['bread'],['rice','tea'],['bread','tea']],'dry');
 shelf(4.87,1.02,Math.PI/2,2.12,.78,[['water'],['milk'],['cheese'],['milk','water']],'cooler');
 // Low promo table: fully supported rows and broad surrounding aisles.
 q(.10,.43,-1.38,2.10,.78,.86,C.wood,true);q(.10,.86,-1.38,2.18,.08,.94,ivory);
 for(let r=0;r<2;r++)for(let i=0;i<8;i++){const g=groceryCatalog.find(g=>g.id===['bread','tea','rice','cheese'][Math.floor(i/2)]);prod(g,.10+(i-3.5)*.24,-1.38+(r-.5)*.29,.90,0,i);}
 // Separate shallow produce bins, no solid blocks hiding the produce.
 q(2.20,.43,1.18,1.50,.78,.92,C.wood,true);q(2.20,.85,1.18,1.58,.06,1.00,lightWood);
 for(let j=0;j<3;j++){const cx=2.20+(j-1)*.50;for(const side of [-1,1])q(cx+side*.23,.94,1.18,.035,.12,.92,C.wood);for(const side of [-1,1])q(cx,.94,1.18+side*.45,.46,.12,.035,C.wood);for(let r=0;r<4;r++)for(let i=0;i<2;i++){const g=groceryCatalog.find(g=>g.id=== (j===0?'apple':'veg'));prod(g,cx+(i-.5)*.20,1.18+(r-1.5)*.205,.88,0,r+i+j);}}
 // Preserve procedural city random sequence from the previous shop implementation.
 for(let i=0;i<3;i++)pick([rgb('b94d40'),rgb('d8b453'),rgb('6ea464')]);
 // checkout zone
 q(-3.15,.52,.65,2.90,1.04,.92,C.green,true); q(-3.15,1.07,.65,2.98,.08,1.00,C.white); q(-4.02,1.20,.67,.44,.26,.30,C.dark); q(-3.42,1.10,.66,.60,.05,.30,rgb('6b2220')); q(-2.18,1.22,.48,.34,.20,.28,rgb('f0df9a')); q(-2.16,1.18,.82,.44,.08,.26,rgb('d9d0c7'));
 q(-2.15,.68,-.58,.48,.76,.38,rgb('ded7ca'),true); q(-2.15,1.08,-.58,.40,.06,.30,rgb('bc8f68')); q(-2.15,1.14,-.58,.08,.03,.08,rgb('f4eee0'));
 const obj=(name,a,c,role,desc='Продуктовый павильон · '+name)=>{const o={name,x:x+a,z:z+c,building:b,f:0,actions:[],description:desc,shopRole:role};objects.push(o);roomObjects.push(o);return o;};
 b.checkout=obj('Касса · продукты',-2.95,1.48,'checkout','Касса с терминалом, лентой и пакетами.');
 b.staffPoint=obj('Рабочее место продавца',-3.30,-.25,'staff','Продавец обслуживает покупателей и следит за товаром.');
 obj('Товары · центральный стеллаж',.10,-.28,'browse','Большой стеллаж с бакалеей и напитками.');
 obj('Товары · холодильник',3.95,1.02,'browse','Холодильник с молоком, водой и охлаждёнными продуктами.');
 obj('Товары · овощи и фрукты',2.20,2.20,'browse','Свежие овощи и фрукты на отдельной витрине.');
 obj('Товары · боковая полка',-4.05,-2.10,'browse','Стеллаж с повседневными продуктами и чаем.');
 obj('Товары · задняя полка',0,-3.10,'browse','Хлеб и бакалея.');
 obj('Товары · правая полка',4.03,-2.10,'browse','Напитки и бакалея.');
 level.shellTail=mesh.length;
 return b;
}

const specialMap={'1,1':['home','Ваш дом'],'2,1':['work','Офис Northline'],'1,2':['cafe','Кафе «Утро»'],'2,2':['shop','Маркет «Сити»'],'0,1':['gym','Фитнес-центр'],'3,2':['library','Библиотека'],'3,0':['cafe','Кофейня на углу'],'0,3':['shop','Продуктовый магазин']};
const special=specialMap;
for(let i=0;i<4;i++)for(let j=0;j<4;j++){let x=roads[i]+22.5,z=roads[j]+22.5;if((i===0&&j===2)||(i===3&&j===1)){buildPark(x,z,i===3);continue;}pavement(x,z);let sp=special[`${i},${j}`]||['residence','Жилой квартал'];if(sp[0]==='shop')grocery(x,z-7.35);else building(x,z-7.35,23,17,8+Math.floor(rnd()*5)*3,sp[0],sp[1],1);building(x,z+11.35,23,9,6+Math.floor(rnd()*5)*3,null,null,-1);for(let zz of [-12,0,12]){tree(x-14,z+zz);tree(x+14,z+zz)}for(let side of [-1,1]){bench(x+side*11,z+4,.22);}}
streetDecor();
const civicSeed=seed;
// Eastern civic block. Non-overlapping road, pavement and building footprints.
building(112.5,-24,23,17,9,'work','Міська рада',1);
const cityHall=buildings[buildings.length-1];
{const a=cityHall.x-cityHall.w/2,c=cityHall.x+cityHall.w/2,l=cityHall.z-cityHall.d/2,r=cityHall.z+cityHall.d/2;
 const rect=(x0,x1,z0,z1)=>box((x0+x1)/2,paveY-.12,(z0+z1)/2,x1-x0,.24,z1-z0,col.walk);
 rect(95,a,-40,-5);rect(c,130,-40,-5);rect(a,c,-40,l);rect(a,c,r,-5);
 for(const p of civicPaveRects.slice(1))rect(p.x-p.w/2,p.x+p.w/2,p.z-p.d/2,p.z+p.d/2);
 for(const r of civicRoadRects)roadRect(r.x,r.z,r.w,r.d);
 // Markings terminate before the corners and crossings.
 for(const z of [-45,0])for(const x of [102.5,107.5,119,124])streetDecalQuad(x,z,2.5,.11,col.yellow,roadY+.012);
 for(const z of [-34,-29,-15,-10])streetDecalQuad(135,z,.11,2.5,col.yellow,roadY+.012);
 // Eastern stripes are generated once after street extensions.
}
for(let u=0;u<5;u++)for(let v=0;v<3;v++)streetDecalQuad(103.5+u*4.5,-13.8+v*3.0,4.43,2.93,rgb((u+v)%2?'b1b5b2':'b9bcb7'),paveY+.002);
for(const x of [100.2,124.8]){tree(x,-34.5);tree(x,-20);bench(x,-10.4);}
// Every lamp is on the inner sidewalk with its arm pointed at the adjacent carriageway.
for(const z of [-28,-14]){lamp(96.2,z,-1,0,90,'z');lamp(128.8,z,1,0,135,'z');}
for(const x of [105,120]){lamp(x,-38.8,0,-1,-45,'x');lamp(x,-6.2,0,1,0,'x');}
// Flagpole and Ukrainian flag beside the entrance, attached at the pole.
const flagX=118.3,flagZ=-12.7;
box(flagX,paveY+.12,flagZ,.55,.24,.55,rgb('9b9f9e'));parkCylinder(flagX,flagZ,paveY+.24,paveY+5.1,.052,.035,rgb('8d9da5'),8);streetSolids.push({x:flagX,z:flagZ,w:.28,d:.28});
// The cloth is drawn with the moving street details.
// Civic facade: single supported canopy, plaque above it, and grounded planters.
const civicGlyph={М:['10001','11011','10101','10101','10001','10001','10001'],І:['111','010','010','010','010','010','111'],С:['01111','10000','10000','10000','10000','10000','01111'],Ь:['10000','10000','10000','11110','10001','10001','11110'],К:['10001','10010','10100','11000','10100','10010','10001'],А:['01110','10001','10001','11111','10001','10001','10001'],Р:['11110','10001','10001','11110','10000','10000','10000'],Д:['01110','01010','01010','01010','10001','11111','10001']};
const label='МІСЬКА РАДА',sz=.074,signZ=cityHall.entryZ+.115,signY=base+3.35;
const totalWidth=[...label].reduce((sum,ch)=>sum+(ch===' '?sz*4:((civicGlyph[ch][0].length+1)*sz)),0)-sz;
let cursor=-totalWidth/2+sz/2;
box(cityHall.x,signY,signZ,4.75,.73,.07,rgb('334a5a'));
for(const ch of label){if(ch===' '){cursor+=sz*4;continue;}const glyph=civicGlyph[ch];glyph.forEach((r,j)=>{let k=0;while(k<r.length){if(r[k]!=='1'){k++;continue;}let end=k+1;while(end<r.length&&r[end]==='1')end++;box(cityHall.x+cursor+(k+end-1)*sz/2,signY+(3-j)*sz,signZ+.043,(end-k)*sz,.074,.016,rgb('f3ebd3'),.12);k=end;}});cursor+=(glyph[0].length+1)*sz;}
const civicCanopyY=base+2.58,civicCanopyZ=cityHall.entryZ+.961;
box(cityHall.x,civicCanopyY,civicCanopyZ,4.65,.20,1.76,rgb('354b59'));
box(cityHall.x,civicCanopyY-.125,civicCanopyZ,4.60,.05,1.70,rgb('dedad0'));
box(cityHall.x,civicCanopyY-.17,civicCanopyZ,.66,.04,.30,rgb('fff0cb'),1.2);
box(cityHall.x,paveY+.014,cityHall.entryZ+.83,4.65,.028,1.66,rgb('b6b5ad'));
for(const side of [-1,1]){const cx=cityHall.x+side*2.12,cz=cityHall.entryZ+1.38,top=civicCanopyY-.15;box(cx,(paveY+top)/2,cz,.27,top-paveY,.27,rgb('ddd2c3'));streetSolids.push({x:cx,z:cz,w:.135,d:.135});const px=cityHall.x+side*3.55,pz=cityHall.entryZ+1.40;box(px,paveY+.20,pz,.88,.40,.88,rgb('968c76'));box(px,paveY+.40,pz,.72,.025,.72,rgb('584d3a'));box(px,paveY+.60,pz,.63,.40,.63,rgb('6f9a68'));streetSolids.push({x:px,z:pz,w:.44,d:.44});}
seed=civicSeed;

// Independent bank, one accessible floor, real masonry openings and shared window module.
const bankSeed=seed;
let privatBankATMModel;
function buildBank(){
 const x=112.5,z=17,w=16.6,d=11,front=-1,y=base,mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[];
 const level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'work',name:'ПриватБанк',bank:true,levels:1,floors:[level],entryZ:z-d/2};buildings.push(b);colliders.push({x,z,w:w/2,d:d/2,building:b});const place={x,z:b.entryZ-.85,type:'work',name:b.name,front,building:b};places.push(place);b.place=place;
 const white=rgb('f2f3ed'),wall=rgb('e3e7df'),green=rgb('73b92e'),dark=rgb('39443f'),grey=rgb('a6afa9'),floor=rgb('d8ddd7'),wood=rgb('f0f1eb'),black=rgb('263138');
 const room={name:'Зал обслуживания клиентов',x,z,w:w/2-.08,d:d/2-.08,f:0,furniture:[]};rooms.push(room);
 function q(a,h,c,ww,hh,dd,col,solid=false,glow=0,kind='detail',round=0){if(round>0)modertonFurnitureShape((u,v,k)=>[x+a+u,y+h+v,z+c+k],(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,glow,mesh):tri(a,b,c,n,col,glow,mesh),0,0,0,ww,hh,dd,col,round);else box(x+a,y+h,z+c,ww,hh,dd,col,glow,mesh);const o={x:x+a,y:y+h,z:z+c,w:ww/2,h:hh/2,d:dd/2,kind};level.opaqueBoxes.push(o);if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({x:o.x,z:o.z,w:o.w,d:o.d,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')',kind});}return o;}
 function object(name,a,c,bankService=false){const o={name,x:x+a,z:z+c,building:b,f:0,bankService,actions:[['Получить консультацию',0,5,{mood:3}]],description:'Обслуживание клиентов в игровом банке.'};objects.push(o);roomObjects.push(o);return o;}
 const half=w/2,fz=-d/2,th=.16;
 q(0,-.12,0,w,.24,d,floor);q(0,.022,0,w-.15,.044,d-.15,floor);q(0,2.925,0,w,.25,d,white);q(0,3.11,0,w+.18,.12,d+.18,dark);
 // Back and side walls, each side window has its own aperture.
 q(0,1.525,d/2,w+th,3.05,th,wall,true,0,'wall');
 for(const side of [-1,1]){let cur=-d/2+.08;for(const c of [-2.5,2.5]){const A=c-1.1,B=c+1.1;const piece=(a,k,l,h,solid=true)=>q(side*half,(l+h)/2,(a+k)/2,th,h-l,k-a,wall,solid,0,'wall');piece(cur,A,0,3.05);piece(A,B,0,1.02);piece(A,B,2.3,3.05,false);emitBuildingWindow(level,'z',side,x+side*half,z,y,A,B,1.02,2.3,th,.075,white,grey,rgb('b7d8eb'));cur=B;}q(side*half,1.525,(cur+d/2-.08)/2,th,3.05,d/2-.08-cur,wall,true,0,'wall');}
 const openings=[{a:-7.15,b:-4.55},{a:-3.95,b:-1.55},{a:-1.05,b:1.05,door:true},{a:1.55,b:3.95},{a:4.55,b:7.15}];
 function masonry(a,k,l,h,solid=true){if(k>a&&h>l)q((a+k)/2,(l+h)/2,fz,k-a,h-l,th,l===0&&h<1?grey:wall,solid,facadeMaterial,'wall');}
 let cur=-half-.08;for(const o of openings){masonry(cur,o.a,0,3.05);masonry(o.a,o.b,2.34,3.05,false);if(o.door){q(o.a+.055,1.17,fz,.11,2.34,.19,white,true);q(o.b-.055,1.17,fz,.11,2.34,.19,white,true);q(0,2.285,fz,1.88,.11,.19,white);const door=registerDoor(b,level,'x',x,z+fz,1.88,'Вход · ПриватБанк',true);door.panelTop=2.23;door.panelBottom=.001;}else{masonry(o.a,o.b,0,.64);emitBuildingWindow(level,'x',-1,x,z+fz,y,o.a,o.b,.64,2.34,th,.075,white,grey,rgb('b7d8eb'));}cur=o.b;}masonry(cur,half+.08,0,3.05);
 // Raised white fascia, green accent band and vector wordmark, based on the supplied storefront photo.
 const brand=rgb('73b92e'),brandDark=rgb('242a26'),faceZ=z+fz-.171;
 q(0,2.995,fz-.124,w+.06,1.00,.088,white);q(0,2.463,fz-.124,w+.06,.064,.088,brand);q(0,3.527,fz-.124,w+.10,.064,.12,dark);
 // Thin green cladding on solid piers only. No panels cover the clear apertures.
 for(const [a,k] of [[-half-.05,-7.15],[-4.55,-3.95],[-1.55,-1.05],[1.05,1.55],[3.95,4.55],[7.15,half+.05]]){q((a+k)/2,1.54,fz-.091,k-a-.018,1.78,.024,brand);q((a+k)/2,.30,fz-.091,k-a-.018,.60,.024,grey);}
 for(const o of openings)if(!o.door){q((o.a+o.b)/2,.30,fz-.091,o.b-o.a-.022,.60,.024,grey);}
 const {word,emblem}=modertonStorefrontArt;
 const scale=.70,wordW=6.608505997818975*scale,emblemW=.75,gap=.19,left=-((wordW+emblemW+gap)/2),baseline=y+2.645
 function artPoint(u,v){return [x-u,v,faceZ];}
 function artTriangle(t,ox,oy,s,c){const p=[0,2,4].map(i=>artPoint(ox+t[i]*s,oy+t[i+1]*s));tri(p[0],p[1],p[2],[0,0,-1],c,.08,mesh);}
 for(const t of emblem)artTriangle(t,left,baseline,emblemW,brand);
 const a=left,bx=left+.365*emblemW,by=baseline,ty=baseline+.365*emblemW;quad(artPoint(a,by),artPoint(bx,by),artPoint(bx,ty),artPoint(a,ty),[0,0,-1],brandDark,.04,mesh);
 for(const t of word)artTriangle(t,left+emblemW+gap,baseline,scale,brand);
 // Advertising inserts behind two front panes, fixed to the glass rather than floating outside.
 for(const u of [-6.45,2.22]){q(u,1.48,fz+.029,.82,1.03,.014,white);q(u,1.90,fz+.018,.79,.15,.008,brand);q(u,1.06,fz+.018,.79,.13,.008,brand);for(let j=0;j<4;j++)q(u,1.73-j*.07,fz+.018,.58-j*.045,.018,.008,grey);q(u,1.32,fz+.018,.35,.24,.008,brand);}
 level.shellEnd=mesh.length;
 // Fine ceramic tile joints at a distinct elevation; no furniture-sized patches.
 for(let a=-7.75;a<8;a+=.65)q(a,.045,0,.009,.002,10.70,rgb('b6bdb7'));for(let c=-5.15;c<5.2;c+=.65)q(0,.047,c,16.30,.002,.009,rgb('b6bdb7'));
 // The public aisle runs down the centre, with four independent teller workstations.
 for(const a of [-5.4,-2.7,2.7,5.4]){
  const c=2.4,chairZ=c+.84;
  const desk=q(a,.76,c,1.72,.09,.78,wood,true,0,'furniture',.018);q(a,.688,c,1.48,.055,.64,grey);
  for(const u of [-.76,.76])for(const v of [-.28,.28])q(a+u,.38,c+v,.07,.76,.07,grey);
  q(a,.38,c-.365,1.56,.65,.055,green);q(a,.70,c-.402,1.56,.085,.022,dark);q(a,.84,c-.24,1.66,.075,.12,white);q(a,.50,c-.399,.42,.14,.012,white);q(a,.50,c-.408,.30,.055,.009,green);
  // Paper tray, customer card terminal and privacy wing, all on the existing desk footprint.
  q(a-.58,.825,c-.04,.27,.04,.22,grey);q(a-.58,.85,c-.04,.23,.013,.18,white);q(a+.58,.86,c-.29,.16,.11,.17,black);q(a+.58,.925,c-.29,.13,.018,.12,rgb('91b7a2'),false,.14);q(a-.83,.99,c,.035,.34,.70,rgb('b9cbbd'));
  q(a,.82,c-.12,.28,.04,.23,black);q(a,.95,c-.13,.065,.23,.06,grey);q(a,1.105,c-.16,.61,.36,.065,black);q(a,1.105,c-.118,.56,.31,.015,rgb('74999b'));for(let k=0;k<4;k++)q(a-.08,1.20-k*.05,c-.107,.29,.014,.008,white);
  q(a-.12,.815,c+.20,.40,.026,.15,black);q(a+.25,.83,c+.20,.08,.045,.12,black);q(a+.62,.35,c-.16,.20,.57,.37,black);
  const seat=q(a,.46,chairZ,.46,.10,.46,dark,true,0,'furniture',.023);q(a,.78,chairZ+.205,.46,.54,.08,dark,false,0,'detail',.019);q(a,.72,chairZ+.159,.38,.29,.025,rgb('4c5a51'));q(a,.506,chairZ,.39,.018,.39,rgb('4c5a51'));q(a,.26,chairZ,.08,.40,.08,grey);for(let k=0;k<5;k++){const t=k*Math.PI*2/5;box(x+a+Math.sin(t)*.15,y+.085,z+chairZ+Math.cos(t)*.15,.065,.055,.30,dark,0,mesh,-t);q(a+Math.sin(t)*.20,.042,chairZ+Math.cos(t)*.20,.075,.084,.075,black);}
  level.workstations.push({id:`${b.id}:0:${level.workstations.length}`,x:x+a,z:z+chairZ,fx:0,fz:-1,yaw:Math.PI,deskX:x+a,deskZ:z+c,room,chair:seat,approaches:[]});object('Стойка обслуживания',a,c-.84,true);
 }
 // 0.96: detailed inward-facing self-service terminals. Separate steel, plastic, glass and illuminated elements.
 b.atms=[];
 for(const side of [-1,1]){const a=side*(half-.60),c=-2.2,pos=u=>a-side*u;
  const modelStart=mesh.length;
  const graphite=rgb('30383b'),al=rgb('b6c0be'),pale=rgb('eff2ef'),slot=rgb('121a1b'),screen=rgb('bce4d2'),lime=rgb('74bb35');
  const face=(u,h,v,W,H,D,C,g=0)=>q(pos(u),h,c+side*v,D,H,W,C,false,g,'atm-detail');
  q(a,.88,c,.68,1.76,.86,graphite,true,0,'furniture');q(a,.055,c,.74,.11,.94,slot);
  q(a,1.795,c,.70,.07,.88,al);q(a,1.86,c,.72,.09,.89,lime);q(a,1.923,c,.72,.035,.89,pale);
  // Front moulded shell with distinct side cheeks, inset bezel and top brand panel.
  face(.355,1.43,0,.80,.76,.08,pale);for(const v of [-.385,.385])face(.405,1.43,v,.045,.70,.12,lime);
  face(.408,1.766,0,.72,.178,.024,pale);face(.424,1.680,0,.70,.014,.008,lime);
  const P=(u,v)=>[x+pos(.424),y+v,z+c+side*u];
  const T=(t,ox,oy,scale,C)=>tri(...[0,2,4].map(i=>P(ox+t[i]*scale,oy+t[i+1]*scale)),[-side,0,0],C,.08,mesh);
  const h=.085,left=-.329,oy=1.731;for(const t of emblem)T(t,left,oy,h,lime);
  quad(P(left,oy),P(left+h*.365,oy),P(left+h*.365,oy+h*.365),P(left,oy+h*.365),[-side,0,0],brandDark,.04,mesh);
  for(const t of word)T(t,left+h+.014,oy,h,brandDark);
  face(.411,1.445,0,.655,.415,.055,graphite);face(.443,1.445,0,.585,.345,.014,slot);face(.453,1.445,0,.553,.316,.008,screen,.24);
  face(.459,1.568,0,.55,.064,.004,lime,.15);face(.459,1.565,-.213,.036,.036,.005,pale,.16);for(let i=0;i<3;i++)face(.459,1.50-i*.046,-.085,.295-i*.04,.014,.005,rgb('476a61'),.08);for(const v of [-.139,.139])face(.460,1.336,v,.247,.048,.006,lime,.18);
  // PIN pad on a projecting console, 12 numeric keys + separate function buttons.
  face(.453,1.138,0,.63,.105,.185,al);face(.485,1.194,0,.43,.017,.17,graphite);
  for(let row=0;row<4;row++)for(let k=0;k<3;k++)q(pos(.429+row*.039),1.209,c+side*(-.129+k*.086),.030,.016,.067,pale);
  for(let k=0;k<3;k++)q(pos(.44+k*.043),1.21,c+side*.181,.033,.018,.065,[rgb('c75048'),rgb('d7b85c'),lime][k]);
  // card reader, contactless symbol, receipt outlet and recessed cash aperture.
  face(.369,1.022,.244,.19,.16,.066,graphite);face(.408,1.043,.244,.148,.039,.013,slot);face(.418,1.074,.244,.125,.017,.008,lime,.65);face(.416,.993,.244,.057,.024,.008,pale);
  for(let k=0;k<3;k++)face(.374,1.013+k*.019,-.25,.034+k*.028,.007,.006,lime,.16);
  face(.369,.944,-.15,.23,.046,.035,al);face(.392,.945,-.15,.198,.019,.007,slot);face(.399,.925,-.15,.177,.015,.009,pale);
  face(.362,.773,0,.55,.17,.046,al);face(.391,.779,0,.49,.119,.013,slot);face(.400,.731,0,.47,.022,.019,lime,.30);
  face(.358,.38,0,.72,.52,.033,graphite);face(.379,.38,-.29,.018,.46,.007,slot);face(.379,.38,.29,.018,.46,.007,slot);for(let i=0;i<6;i++)face(.38,.17+i*.022,0,.35,.008,.006,slot);
  for(const v of [-.37,.37])for(const h of [.13,.65,1.24])face(.36,h,v,.017,.017,.007,al);
  // Reuse the full indoor model, with its original materials and lettering.
  if(side===-1){
   privatBankATMModel=mesh.slice(modelStart);
   for(let i=0;i<privatBankATMModel.length;i+=10){
    privatBankATMModel[i]-=x+a;
    privatBankATMModel[i+1]-=y;
    privatBankATMModel[i+2]-=z+c;
   }
  }
  // Physical collider covers the protruding console but not the access position.
  solids.push({x:x+pos(.455),z:z+c,w:.10,d:.33});
  const o=object('Банкомат',pos(1.02),c,true);o.atm=true;o.service=side<0?4:5;b.atms.push(o);
 }

 // Waiting seats on both side walls, safe approach from the central aisle.
 for(const side of [-1,1]){const a=side*6.75,c=.10; q(a,.43,c,.53,.06,2.10,dark,true,0,'furniture');for(const v of [-.70,0,.70]){q(a,.485,c+v,.49,.07,.64,green);q(a+side*.22,.74,c+v,.09,.44,.64,green);q(a+side*.17,.74,c+v,.025,.33,.54,rgb('81c348'));}for(const v of [-.85,.85])q(a,.22,c+v,.43,.44,.07,grey);object('Зона ожидания',a-side*.68,c);}
 for(const a of [-5.4,0,5.4])for(const c of [-3,0,3]){q(a,2.779,c,1.04,.046,.46,grey);q(a,2.731,c,.96,.054,.38,white,false,1.2);}
 // Rear document cabinets, outside the work aisle.
 for(const a of [-6.2,-3.3,3.3,6.2]){q(a,.88,4.97,1.12,1.76,.50,white,true,0,'furniture');q(a,.86,4.709,.014,1.64,.012,grey);for(let j=0;j<4;j++){q(a,.23+j*.43,4.704,1.05,.022,.015,grey);for(const u of [-.18,.18])q(a+u,.34+j*.43,4.68,.14,.035,.035,dark);}}
 // Wall-mounted information display behind service desks and wall notices.
 q(0,1.86,5.38,2.35,.86,.07,dark);q(0,1.86,5.337,2.23,.75,.016,rgb('cbded1'),false,.18);q(0,2.14,5.325,2.22,.16,.008,green);for(let j=0;j<5;j++)q(-.19,1.99-j*.105,5.325,1.64-j*.11,.027,.009,grey);
 level.shellTail=mesh.length;return b;
}
const privatBank=buildBank();
// Pavement stops at the existing sidewalk and surrounds the actual bank footprint.
{const b=privatBank,a=b.x-b.w/2,c=b.x+b.w/2,l=b.z-b.d/2,u=b.z+b.d/2;const rect=(x0,x1,z0,z1)=>box((x0+x1)/2,paveY-.12,(z0+z1)/2,x1-x0,.24,z1-z0,col.walk);rect(95,a,8,30);rect(c,130,8,30);rect(a,c,8,l);rect(a,c,u,30);}
for(const a of [100.2,124.8]){tree(a,20);bench(a,27);lamp(a,9.2,0,-1,0,'x');}
function placeStreetATM(x,z,dx,dz){
 // The console protrudes farther than the cabinet, so include it in the clearance.
 const footprint={x:x+dx*.09,z:z+dz*.09,w:.48,d:.48};
 const approach={x:x+dx*1.16,z:z+dz*1.16};
 const access={x:x+dx*.90,z:z+dz*.90,w:dx?.87:.64,d:dx?.64:.87};
 const pavementAt=(a,b)=>cityBounds(a,b)&&groundHeight(a,b)===paveY&&
  !roadSegments.some(r=>inSurface(a,b,r));
 const supported=[footprint,access].every(r=>[-1,0,1].every(i=>[-1,0,1].every(j=>
  pavementAt(r.x+i*(r.w+.10),r.z+j*(r.d+.10)))));
 const overlaps=(a,b,pad)=>Math.abs(a.x-b.x)<a.w+b.w+pad&&Math.abs(a.z-b.z)<a.d+b.d+pad;
 const obstructed=[footprint,access].some(r=>streetSolids.some(o=>overlaps(r,o,.16))||
  colliders.some(o=>overlaps(r,o,.25))||
  buildings.some(b=>overlaps(r,{x:b.x,z:b.entryZ+b.front*.9,w:1.3,d:1.2},.35)));
 if(!supported||obstructed)return false;

 const g=groundHeight(x,z);
 for(let i=0;i<privatBankATMModel.length;i+=10){
  const [px,py,pz,nx,ny,nz,r,green,b,glow]=privatBankATMModel.slice(i,i+10);
  S.push(x+px*dx-pz*dz,g+py,z+px*dz+pz*dx,
   nx*dx-nz*dz,ny,nx*dz+nz*dx,r,green,b,glow);
 }
 support('atm',x,z,g);
 streetSolids.push(footprint);
 roomObjects.push({name:'Банкомат ПриватБанка',...approach,atmX:x,atmZ:z,outdoorATM:true,building:privatBank,f:0,bankService:true,atm:true,service:6,actions:[['Открыть банкомат',0,5,{mood:1}]],description:'Игровой уличный банкомат · Visa / MasterCard · наличные и счёт.'});
 return true;
}
seed=bankSeed;
const skylineSeed=seed;
building(112.5,-65.5,18.4,17,9.15,'work','Skyline · Бизнес-центр',1);
const skyline=buildings[buildings.length-1];
{
 const b=skyline,a=b.x-b.w/2,c=b.x+b.w/2,l=b.z-b.d/2,u=b.z+b.d/2;
 const pave=(x0,x1,z0,z1)=>box((x0+x1)/2,paveY-.12,(z0+z1)/2,x1-x0,.24,z1-z0,col.walk);
 pave(95,a,-79,-53);pave(c,130,-79,-53);pave(a,c,-79,l);pave(a,c,u,-53);
 const frame=rgb('394c57'),silver=rgb('b6c5cb'),aqua=rgb('6bb9cb');
 // Thin horizontal architectural bands on spandrels, never over glazing.
 for(let f=0;f<3;f++){const yy=base+f*floorH+.105;for(const s of [-1,1]){box(b.x,yy,b.z+s*(b.d/2+.10),b.w+.20,.16,.04,silver);box(b.x+s*(b.w/2+.10),yy,b.z,.04,.16,b.d-.10,silver);}}
 // Compact canopy supported by posts, independent of facade/door geometry.
 const z=b.entryZ+.80,yy=base+2.57;
 box(b.x,yy,z,3.55,.15,1.46,frame);box(b.x,yy-.09,z,3.47,.03,1.39,silver);box(b.x,yy-.112,z,.80,.023,.29,rgb('f0f7f3'),1.2);
 for(const side of [-1,1]){const x=b.x+side*1.65,zz=b.entryZ+1.40;box(x,(paveY+yy-.105)/2,zz,.12,yy-.105-paveY,.12,frame);streetSolids.push({x,z:zz,w:.06,d:.06});}
 // Sign on the solid central spandrel above the canopy; letters face the street.
 const glyph={S:['111','100','111','001','111'],K:['101','110','100','110','101'],Y:['101','101','010','010','010'],L:['100','100','100','100','111'],I:['111','010','010','010','111'],N:['1001','1101','1011','1001','1001'],E:['111','100','110','100','111']};
 const label='SKYLINE',step=.104,W=[...label].reduce((n,c)=>n+glyph[c][0].length+1,0)*step-step;
 box(b.x,base+2.835,b.entryZ+.135,3.55,.32,.09,frame);
 // 5 rows at .048 m fit inside the plaque, with separate depth for the lettering.
 let cursor=-W/2;for(const ch of label){const g=glyph[ch];for(let j=0;j<5;j++)for(let k=0;k<g[j].length;k++)if(g[j][k]==='1')box(b.x+cursor+k*step,base+2.931-j*.048,b.entryZ+.189,step*.88,.043,.012,rgb('e5f5f4'),.22);cursor+=(g[0].length+1)*step;}
 // Path lighting and seating lie on the apron, outside the pedestrian gate.
 for(const x of [99,126]){tree(x,-72.5);bench(x,-55.5);lamp(x,-51.4,0,1,-45,'x');}
 for(const x of [106.6,118.4]){const z=b.entryZ+1.65;box(x,paveY+.24,z,1.16,.48,.64,frame);box(x,paveY+.49,z,1.03,.025,.51,rgb('4d5949'));for(let k=-1;k<=1;k++)box(x+k*.30,paveY+.67,z,.32,.34,.41,rgb('60866a'));streetSolids.push({x,z,w:.58,d:.32});}
}
seed=skylineSeed;
// Completely new restaurant, no geometry reused from v66.
const mcdSeed=seed;
const mcdRoad={x:115,z:45,w:30,d:10};civicRoadRects.push(mcdRoad);roadRect(mcdRoad.x,mcdRoad.z,mcdRoad.w,mcdRoad.d);
// Restaurant crossings follow the common junction layout.
for(const a of [100,105,121,126])streetDecalQuad(a,45,2.3,.11,col.yellow,roadY+.012);
const restaurantAudit={meshes:[],fixtures:[],apertures:[],lights:[]};
function buildMcDonalds(){
 const x=112.5,z=67.5,w=23,d=18,hw=w/2,hd=d/2,front=-1,th=.16;
 const b={id:buildings.length,x,z,w,d,front,type:'cafe',name:"McDonald's · МакДональдз",mcd:true,levels:2,floors:[],entryZ:z-hd,staffPoints:[],tables:[]};buildings.push(b);colliders.push({x,z,w:hw,d:hd,building:b});b.place={x,z:b.entryZ-.85,type:'cafe',name:b.name,front,building:b};places.push(b.place);
 b.stair={x:x-8.45,z0:z-5.65,z1:z-.25,width:2.30,steps:18,lower:{x:x-8.45,z:z-6.35},upper:{x:x-8.45,z:z+.48}};
 const C=Object.fromEntries(Object.entries({wall:'f0ebe1',dark:'282d2d',frame:'303536',glass:'a2c9d3',floor:'d1c7b6',white:'fff9ef',wood:'b88650',gold:'ffbc0d',red:'b52d30',green:'526d60',steel:'a2aeb0',black:'202426',sand:'e6c79b',grey:'666e70'}).map(([k,v])=>[k,rgb(v)]));
 const menu=[['Біг Мак · меню',185,12,{food:48,mood:12}],['Чізбургер',75,8,{food:24,mood:5}],['Картопля фрі',65,7,{food:18,mood:5}],['МакФлурі',85,7,{food:15,mood:10}],['Кава',55,5,{energy:12,mood:5}],['МакЧікен',115,10,{food:30,mood:7}],['Чікен МакНагетс',110,8,{food:25,mood:6}],['Капучино',65,6,{energy:10,mood:7}],['Яблучний пиріг',55,6,{food:14,mood:7}]];
 function level(f){const y=base+f*floorH;const l={f,y,mesh:[],glassMesh:[],solids:[],shapes:[],objects:[],rooms:[],doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};l.rooms.push({name:f?'Панорамна зала':'Зал ресторану',x,z,w:hw-.15,d:hd-.15,f,furniture:[]});b.floors.push(l);return l;}
 function q(l,a,h,c,W,H,D,col,solid=false,glow=0,kind='detail',round=0){if(![a,h,c,W,H,D].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Invalid restaurant box');if(round>0)modertonFurnitureShape((u,v,k)=>[x+a+u,l.y+h+v,z+c+k],(a,b,c,d,n,col)=>d?quad(a,b,c,d,n,col,glow,l.mesh):tri(a,b,c,n,col,glow,l.mesh),0,0,0,W,H,D,col,round);else box(x+a,l.y+h,z+c,W,H,D,col,glow,l.mesh);const o={x:x+a,y:l.y+h,z:z+c,w:W/2,h:H/2,d:D/2,kind};if(kind==='wall'||solid)l.opaqueBoxes.push(o);if(solid){l.solids.push({x:o.x,z:o.z,w:o.w,d:o.d});l.shapes.push({x:o.x,z:o.z,w:o.w,d:o.d,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')',kind});}return o;}
 function obj(l,name,a,c,actions,description){const o={name,x:x+a,z:z+c,building:b,f:l.f,actions,description};l.objects.push(o);roomObjects.push(o);return o;}
 function text(l,str,a,y,c,W,H,color,side=-1,glow=.35){const cv=document.createElement('canvas');const CW=W>2?480:224,CH=W>2?80:48;cv.width=CW;cv.height=CH;const g=cv.getContext('2d');g.font=`bold ${Math.round(CH*.78)}px Arial, sans-serif`;g.textAlign='center';g.textBaseline='middle';g.fillStyle='white';g.fillText(str,CW/2,CH/2,CW-4);const pixels=g.getImageData(0,0,CW,CH).data;let left=CW,right=-1,top=CH,bot=-1;const alpha=(i,j)=>pixels[(j*CW+i)*4+3];for(let j=0;j<CH;j++)for(let i=0;i<CW;i++)if(alpha(i,j)>140){left=Math.min(left,i);right=Math.max(right,i);top=Math.min(top,j);bot=Math.max(bot,j);}if(right<=left)return;const step=2;for(let j=top;j<=bot;j+=step){let i=left;while(i<=right){if(alpha(i,j)<=140){i++;continue;}let k=i+1;while(k<=right&&alpha(k,j)>140)k++;const px=t=>x+a+side*((t-left)/(right-left+1)-.5)*W,py=t=>l.y+y+(.5-(t-top)/(bot-top+step))*H;quad([px(i),py(j),z+c],[px(k),py(j),z+c],[px(k),py(j+step),z+c],[px(i),py(j+step),z+c],[0,0,side],color,glow,l.mesh);i=k;}}}
 function round(l,a,c,lo,hi,r0,r1,col,N=10,glow=0){const P=(r,h,i)=>[x+a+Math.cos(i*2*Math.PI/N)*r,l.y+h,z+c+Math.sin(i*2*Math.PI/N)*r];for(let i=0;i<N;i++){const j=i+1,t=(i+.5)*2*Math.PI/N,n=norm([Math.cos(t),(r0-r1)/(hi-lo),Math.sin(t)]);quad(P(r0,lo,i),P(r0,lo,j),P(r1,hi,j),P(r1,hi,i),n,col,glow,l.mesh);tri([x+a,l.y+hi,z+c],P(r1,hi,i),P(r1,hi,j),[0,1,0],col,glow,l.mesh);tri([x+a,l.y+lo,z+c],P(r0,lo,j),P(r0,lo,i),[0,-1,0],col,glow,l.mesh);}}
 function burger(l,a,h,c,k=1){const layers=[[.052,.14,.15,'cb9148'],[.025,.15,.15,'74462c'],[.012,.16,.16,'e6b83b'],[.015,.155,.15,'638b42'],[.017,.14,.14,'b9523b'],[.043,.15,.12,'d79d53'],[.020,.12,.065,'e4b96b']];let yy=h,prev=0;const N=10,P=(r,v,i)=>[x+a+Math.cos(i*2*Math.PI/N)*r*k,l.y+v,z+c+Math.sin(i*2*Math.PI/N)*r*k];
  for(const [height,r0,r1,color] of layers){const col=rgb(color),top=yy+height*k;for(let i=0;i<N;i++){const j=i+1,t=(i+.5)*2*Math.PI/N;if(prev===0)tri([x+a,l.y+yy,z+c],P(r0,yy,j),P(r0,yy,i),[0,-1,0],col,0,l.mesh);else if(Math.abs(prev-r0)>1e-8)quad(P(prev,yy,i),P(prev,yy,j),P(r0,yy,j),P(r0,yy,i),[0,prev>r0?1:-1,0],col,0,l.mesh);quad(P(r0,yy,i),P(r0,yy,j),P(r1,top,j),P(r1,top,i),norm([Math.cos(t),(r0-r1)/height,Math.sin(t)]),col,0,l.mesh);}yy=top;prev=r1;}
  for(let i=0;i<N;i++)tri([x+a,l.y+yy,z+c],P(prev,yy,i),P(prev,yy,i+1),[0,1,0],rgb('e4b96b'),0,l.mesh);for(const [u,v] of [[-.035,-.025],[.023,-.04],[-.015,.025],[.04,.018],[0,0]])q(l,a+u*k,yy+.002,c+v*k,.015*k,.004,.009*k,rgb('f4dfac'));}
 function fries(l,a,h,c,k=1){q(l,a,h+.065*k,c,.16*k,.13*k,.105*k,C.red);q(l,a,h+.09*k,c-.055*k,.055*k,.048*k,.008,C.gold);for(let i=0;i<6;i++)q(l,a+(i%3-1)*.047*k,h+(.16+(i%2)*.014)*k,c+(i<3?-.026:.026)*k,.023*k,.105*k,.024*k,C.gold);}
 function cup(l,a,h,c,k=1){round(l,a,c,h,h+.18*k,.042*k,.058*k,C.white);round(l,a,c,h+.18*k,h+.194*k,.062*k,.061*k,C.dark);q(l,a,h+.23*k,c,.009*k,.08*k,.009*k,C.red);}
 // Twin golden arches, each smoothly tessellated; front plane faces the street.
 function arches(l,a,h,c,W,H,side=-1){const p=(u,v)=>[x+a+u*W,l.y+h+v*H,z+c];for(const mid of [-.25,.25])for(let i=0;i<28;i++){const t=i*Math.PI/28,t2=(i+1)*Math.PI/28;const P=(t,inner)=>p(mid+(inner?.155:.25)*Math.cos(t),(inner?.73:1)*Math.sin(t));quad(P(t,false),P(t2,false),P(t2,true),P(t,true),[0,0,side],C.gold,1.1,l.mesh);}}
 // Wall surfaces are generated from one elevation grid per facade. No stacked boxes or internal coincident faces.
 function facade(l,axis,side,openings){
  const extent=axis==='x'?hw+th/2:hd-th/2,fixed=side*(axis==='x'?hd:hw),outer=rgb('3c4544');
  const holes=openings.map(o=>({...o,lo:o.door?0:o.lo}));
  const us=[...new Set([-extent,extent,...holes.flatMap(o=>[o.a,o.b])])].sort((a,b)=>a-b),vs=[...new Set([0,floorH,...holes.flatMap(o=>[o.lo,o.hi])])].sort((a,b)=>a-b);
  const filled=(u,v)=>u>=0&&v>=0&&u<us.length-1&&v<vs.length-1&&!holes.some(o=>(us[u]+us[u+1])/2>o.a&&(us[u]+us[u+1])/2<o.b&&(vs[v]+vs[v+1])/2>o.lo&&(vs[v]+vs[v+1])/2<o.hi);
  const P=(u,v,k)=>axis==='x'?[x+u,l.y+v,z+fixed+side*k]:[x+fixed+side*k,l.y+v,z+u],N=(u,v,k)=>axis==='x'?[u,v,side*k]:[side*k,v,u];
  const face=(points,n,col)=>quad(...points.map(p=>P(...p)),N(...n),col,n[2]===1?facadeMaterial:0,l.mesh);
  const solid=(a,k,lo,hi)=>{if(k-a<1e-6||hi-lo<1e-6)return;const mid=(a+k)/2,o={x:axis==='x'?x+mid:x+fixed,z:axis==='x'?z+fixed:z+mid,y:l.y+(lo+hi)/2,w:axis==='x'?(k-a)/2:th/2,d:axis==='x'?th/2:(k-a)/2,h:(hi-lo)/2,kind:'wall'};l.opaqueBoxes.push(o);if(lo<1.85&&hi>.10){l.solids.push({x:o.x,z:o.z,w:o.w,d:o.d});l.shapes.push({...o,color:'#eee8de'});}};
  for(let i=0;i<us.length-1;i++)for(let j=0;j<vs.length-1;j++){if(!filled(i,j))continue;const A=us[i],B=us[i+1],L=vs[j],H=vs[j+1],e=th/2;
   face([[A,L,e],[B,L,e],[B,H,e],[A,H,e]],[0,0,1],outer);
   face([[A,L,-e],[B,L,-e],[B,H,-e],[A,H,-e]],[0,0,-1],C.wall);
   if(!filled(i-1,j)&&(i>0||axis==='x'))face([[A,L,-e],[A,L,e],[A,H,e],[A,H,-e]],[-1,0,0],i===0?outer:C.wall);
   if(!filled(i+1,j)&&(i<us.length-2||axis==='x'))face([[B,L,-e],[B,L,e],[B,H,e],[B,H,-e]],[1,0,0],i===us.length-2?outer:C.wall);
   if(j>0&&!filled(i,j-1))face([[A,L,-e],[B,L,-e],[B,L,e],[A,L,e]],[0,-1,0],C.wall);
   if(j<vs.length-2&&!filled(i,j+1))face([[A,H,-e],[B,H,-e],[B,H,e],[A,H,e]],[0,1,0],C.wall);
  }
  // Use the same aperture coordinates for collision geometry and the frames.
  let last=-extent;for(const o of holes){solid(last,o.a,0,floorH);solid(o.a,o.b,o.hi,floorH);if(o.door){const t=.075;q(l,o.a+t/2,o.hi/2,fixed,t,o.hi,.20,C.frame,true,0,'wall');q(l,o.b-t/2,o.hi/2,fixed,t,o.hi,.20,C.frame,true,0,'wall');const door=registerDoor(b,l,'x',x,z+fixed,o.b-o.a-2*t,"Вхід · McDonald's",true);door.panelTop=o.hi-.002;door.panelBottom=.044;}
   else{solid(o.a,o.b,0,o.lo);emitBuildingWindow(l,axis,side,axis==='x'?x:x+fixed,axis==='x'?z+fixed:z,l.y,o.a,o.b,o.lo,o.hi,th,.065,C.frame,C.steel,C.glass,true);if(axis==='x')l.solids.push({x:x+(o.a+o.b)/2,z:z+fixed,w:(o.b-o.a)/2,d:th/2});else l.solids.push({x:x+fixed,z:z+(o.a+o.b)/2,w:th/2,d:(o.b-o.a)/2});restaurantAudit.apertures.push({f:l.f,axis,side,a:o.a,b:o.b,lo:o.lo,hi:o.hi});}last=o.b;}
  solid(last,extent,0,floorH);
 }
 const f0=level(0),f1=level(1);
 const st=b.stair,ax=st.x-x,za=st.z0-z,zb=st.z1-z,edge=st.width/2+.11,ox1=ax-edge,ox2=ax+edge;
 for(const l of b.floors){
 const slab=(a,k,c,d)=>q(l,(a+k)/2,-.098,(c+d)/2,k-a,.284,d-c,C.floor);
 if(l.f===0)slab(-hw,hw,-hd,hd);else{slab(-hw,hw,-hd,za);slab(-hw,hw,zb,hd);slab(-hw,ox1,za,zb);slab(ox2,hw,za,zb);q(l,0,2.94,0,w,.22,d,C.white);}
 const window=(a,b)=>({a,b,lo:l.f?.48:.55,hi:l.f?2.58:2.30});
 const frontWindows=l.f?[window(-10.5,-7.0),window(-6.7,-3.2),window(-2.9,2.9),window(3.2,6.7),window(7,10.5)]:[window(-10.5,-6.8),window(-6.45,-2.0),{a:-1.4,b:1.4,hi:2.30,door:true},window(2,6.45),window(6.8,10.5)];
 facade(l,'x',-1,frontWindows);facade(l,'x',1,[-9,-4.5,1,5.5].map(a=>window(a,a+3.5)));for(const s of [-1,1])facade(l,'z',s,[-7.6,-3.4,.8,5].map(a=>window(a,a+3.2)));
 // Continuous cladding with a single face per panel. No strips on narrow, staggered window piers.
 // The two corner panels run uninterrupted from the plinth to the roof.
 if(l.f===0){for(const a of [-11.05,11.05]){q(l,a,floorH,-hd-.113,.88,2*floorH-.12,.078,C.dark);for(let i=-3;i<=3;i++)q(l,a+i*.105,floorH,-hd-.176,.068,2*floorH-.16,.043,i%2?C.wood:C.sand);}}
 // No overlaid horizontal cladding: the same continuous masonry material surrounds all windows.
 // A single gold detail on the solid header, clearly separated from the canopy and glazing.
 if(l.f===0)q(l,0,2.89,-hd-.101,20.9,.045,.038,C.gold,false,.13);
 if(l.f===0){q(l,0,2.63,-hd-.75,4.9,.14,1.48,C.dark);q(l,0,2.53,-hd-.75,4.77,.04,1.44,C.wood);q(l,0,2.502,-hd-.82,3.9,.016,.12,C.white,false,1.25);q(l,0,2.63,-hd-1.50,4.9,.12,.028,C.gold,false,.55);
 // Signs have back faces embedded in the opaque wall header, not the glazing.
 for(const [a,label] of [[-5.7,'McCafé'],[5.7,'РЕСТОРАН']]){q(l,a,2.66,-hd-.125,3.25,.40,.11,C.dark);text(l,label,a,2.66,-hd-.183,2.66,.20,C.white,-1,.40);}
 for(const a of [-1.92,1.92]){q(l,a,2.49,-hd-.38,.12,.12,.61,C.steel);}
 }
 if(l.f===1){q(l,0,3.14,0,w+.35,.18,d+.35,C.dark);q(l,0,3.33,0,w+.38,.20,d+.38,C.frame);q(l,0,2.79,-hd-.142,12.0,.35,.134,C.dark);text(l,"McDonald's",.35,2.79,-hd-.212,6.6,.29,C.white,-1,.7);arches(l,4.65,2.64,-hd-.212,.87,.28);
 // Rooftop HVAC units: each rests on a concrete plinth, below the main sign silhouette.
 for(const a of [-5.0,1.5]){q(l,a,3.46,3.4,2.16,.06,1.32,C.steel);q(l,a,3.82,3.4,2.03,.66,1.20,C.grey);q(l,a,4.165,3.4,2.12,.03,1.25,C.steel);for(let k=-5;k<=5;k++)q(l,a+k*.16,3.82,2.793,.085,.48,.012,C.dark);round(l,a,3.4,4.18,4.21,.37,.37,C.dark,16);for(let k=-3;k<=3;k++)q(l,a+k*.083,4.224,3.4,.024,.02,.57,C.steel);}
 
 // Large rooftop emblem on a structurally attached sign, above rather than over the windows.
 q(l,8.1,3.92,-hd+.08,3.20,1.28,.24,C.dark);arches(l,8.1,3.43,-hd-.046,2.65,1.10);arches(l,8.1,3.43,-hd+.206,2.65,1.10,1);
 }
 l.shellEnd=l.mesh.length;
 // Tile joints lie on the floor only, never across the opening.
 const line=(a,c,W,D)=>{if(W>.002&&D>.002)q(l,a,.047,c,W,.003,D,rgb('b7afa1'));};
 for(let a=-10;a<=10;a+=1){if(l.f===1&&a>ox1&&a<ox2){line(a,(-hd+.09+za)/2,.022,za+hd-.09);line(a,(zb+hd-.09)/2,.022,hd-.09-zb);}else line(a,0,.022,d-.18);}
 for(let c=-8;c<=8;c+=1){const spans=l.f===1&&c>za&&c<zb?[[-hw+.09,ox1],[ox2,hw-.09]]:[[-hw+.09,hw-.09]];for(const [a,k] of spans){let cur=a;for(let j=-10;j<=10;j++){if(j<=a||j>=k)continue;line((cur+j-.011)/2,c,j-.011-cur,.022);cur=j+.011;}line((cur+k)/2,c,k-cur,.022);}}
 const cy=l.f?2.83:floorH-.24;
 for(const a of [-7.5,0,7.5])for(const c of [-5,0,5]){if((!l.f&&a>ox1-.6&&a<ox2+.6&&c>za-.25&&c<zb+.25)||(a===7.5&&c===-5))continue; q(l,a,cy-.025,c,1.12,.05,.40,C.grey);q(l,a,cy-.078,c,1.03,.056,.32,C.white,false,1.3);restaurantAudit.lights.push({f:l.f,a,c});}
 // Solid stairwell is excluded from ordinary flat-floor pathfinding. The stair controller alone crosses it.
 l.solids.push({x:st.x,z:(st.z0+st.z1)/2,w:edge,d:(st.z1-st.z0)/2,stairVoid:true});
 l.shapes.push({x:st.x,z:(st.z0+st.z1)/2,w:edge,d:(st.z1-st.z0)/2,color:l.f?'#343c3e':'#b28a5e',kind:'stairs'});
 // Sloped rail beam: true rectangular prism between endpoints, not a giant box across the stairs.
 function rail(a,y1,c1,y2,c2,thick,color){const dy=y2-y1,dz=c2-c1,len=Math.hypot(dy,dz),ny=dz/len*thick/2,nz=-dy/len*thick/2;const p=(i,j,k)=>[x+a+i*thick/2,l.y+(k?y2:y1)+j*ny,z+(k?c2:c1)+j*nz];const P=[p(-1,-1,0),p(1,-1,0),p(1,1,0),p(-1,1,0),p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1)];for(const ids of [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]]){const v=ids.map(i=>P[i]),n=norm(cross(v[1].map((u,i)=>u-v[0][i]),v[2].map((u,i)=>u-v[0][i])));quad(...v,n,color,0,l.mesh);}}
 if(!l.f){const run=(zb-za)/st.steps,rise=floorH/st.steps,low=.044,half=edge;
 // A single stepped solid: each tread, exposed riser and side section emitted once.
 const P=(u,h,v)=>[x+ax+u,l.y+h,z+v];
 const F=(p,n,c)=>quad(...p.map(v=>P(...v)),n,c,0,l.mesh);
 for(let i=0;i<st.steps;i++){const A=za+i*run,B=A+run,H=low+(i+1)*rise,L=low+i*rise;
  F([[-half,H,A],[half,H,A],[half,H,B],[-half,H,B]],[0,1,0],C.floor);
  F([[-half,L,A],[half,L,A],[half,H,A],[-half,H,A]],[0,0,-1],C.wood);
  for(const side of [-1,1]){const top=Math.min(H,floorH-.24);F([[side*half,low,A],[side*half,low,B],[side*half,top,B],[side*half,top,A]],[side,0,0],C.wood);}
  q(l,ax,H+.004,A+.025,st.width-.06,.008,.045,C.dark);
 }
 F([[-half,low,zb],[half,low,zb],[half,floorH-.24,zb],[-half,floorH-.24,zb]],[0,0,1],C.wood);
 // Posts sit on a real stepped side curb, not beside an unsupported tread.
 for(const side of [-1,1]){const a=ax+side*(st.width/2-.052);
  for(const i of [...Array.from({length:Math.ceil(st.steps/3)},(_,i)=>i*3),st.steps-1]){const c=za+i*run+.065,y=low+(i+1)*rise;q(l,a,y+.025,c,.10,.05,.115,C.steel);q(l,a,y+.482,c,.05,.93,.05,C.steel);}
  rail(a,low+rise+.94,za+.065,low+floorH+.94,zb,.075,C.dark);
  rail(a,low+rise+.48,za+.065,low+floorH+.48,zb,.038,C.steel);
 }
 }else{
 // Upper-floor guard surrounds the void; upper landing remains completely open.
 for(const side of [-1,1]){const a=ax+side*(edge+.045);for(let i=0;i<=6;i++){const c=za+(zb-za)*i/6;q(l,a,.064,c,.11,.04,.11,C.steel);q(l,a,.55,c,.055,.94,.055,C.steel);}q(l,a,1.053,(za+zb)/2,.075,.075,zb-za,C.dark);q(l,a,.56,(za+zb)/2,.04,.04,zb-za,C.steel);}
 const c=za-.065;for(const a of [ox1-.045,ax,ox2+.045]){q(l,a,.064,c,.11,.04,.11,C.steel);q(l,a,.55,c,.055,.94,.055,C.steel);}q(l,ax,1.053,c,2*edge+.09,.075,.075,C.dark);q(l,ax,.56,c,2*edge+.09,.04,.04,C.steel);
 }
 const p=l.f?st.upper:st.lower;const marker=obj(l,l.f?'Сходи · вниз':'Сходи · вгору',p.x-x,p.z-z,null,'Идите по ступеням. Этаж меняется автоматически.');marker.transport='stairs';
 }
 function furniture(l,a,c,W,D,name){const r={x:x+a,z:z+c,w:W/2,d:D/2,name,f:l.f};restaurantAudit.fixtures.push(r);return r;}
 function table(l,a,c){
  furniture(l,a,c,2.42,1.18,'table');
  const seatColor=l.f?(a<0?rgb('a96b4e'):rgb('46615b')):(a<0?rgb('c58b39'):a>6?rgb('a45b45'):rgb('526d60'));
  const tableColor=l.f?rgb('d3ac76'):rgb('e2c79e');
  q(l,a,.76,c,1.16,.075,.92,tableColor,true,0,'furniture',.017);q(l,a,.706,c,1.12,.033,.88,C.dark);
  q(l,a,.38,c,.10,.66,.10,C.dark);q(l,a,.07,c,.63,.052,.56,C.dark);
  const seats=[];for(const s of [-1,1]){const u=a+s*.88;
   q(l,u,.455,c,.47,.09,.46,seatColor,true,0,'furniture',.020);q(l,u,.511,c,.43,.022,.40,seatColor);
   q(l,u+s*.205,.77,c,.066,.53,.46,C.dark,false,0,'detail',.014);q(l,u+s*.160,.80,c,.024,.45,.41,seatColor);q(l,u+s*.235,.80,c,.012,.43,.39,tableColor);
   for(const du of [-.17,.17])for(const dc of [-.16,.16])q(l,u+du,.227,c+dc,.043,.366,.043,C.dark);
   seats.push({id:`m:${l.f}:${a}:${c}:${s}`,x:x+u,z:z+c,yaw:s>0?-Math.PI/2:Math.PI/2,relax:true,point:{x:x+u,z:z+c+.61}});
  }
  // Only selected tables carry a tray; every model rests on the tray or tabletop.
  if((Math.round(a*10)+Math.round(c*10)+l.f)%3===0){q(l,a,.812,c,.56,.024,.43,C.dark);q(l,a,.826,c,.50,.004,.37,C.white);burger(l,a-.12,.828,c,.80);fries(l,a+.14,.828,c-.085,.76);cup(l,a+.15,.828,c+.11,.70);}
  else if((Math.round(a*10)+Math.round(c*10))%2===0){q(l,a,.804,c,.25,.012,.19,C.white);q(l,a-.05,.824,c,.085,.028,.10,C.red);}
  const o=obj(l,'Столик кафе',a,c+.89,menu,'Українське меню · ціни в ігрових гривнях.');b.tables.push({f:l.f,seats,o});
 }
 for(const a of [-3.9,3.9,7.7])for(const c of [-5.3,-1.8])table(f0,a,c);
 for(const pos of [[-3.9,-5.3],[-3.9,-1.6],[-3.9,2.1],[-7.7,3.2],[3.9,-5.3],[3.9,-1.6],[3.9,2.1],[7.7,-5.3],[7.7,-1.6],[7.7,2.1]])table(f1,pos[0],pos[1]);
 // Ground floor counter, actual walkable kitchen behind it, separate staff access to the right and left.
 const l=f0;furniture(l,0,1.7,13.2,.86,'counter');q(l,0,.54,1.7,13.2,1.08,.86,C.dark,true,0,'furniture');q(l,0,1.105,1.7,13.28,.05,.94,C.white);q(l,0,.54,1.258,12.95,.83,.025,C.wood);q(l,0,.23,1.24,13.0,.10,.012,C.gold);for(let i=-31;i<=31;i++){if(Math.abs(i*.20+.1)<1.15)continue;q(l,i*.20,.60,1.237,.073,.65,.017,i%2?C.wood:C.sand);}q(l,0,.975,1.226,12.8,.028,.012,C.white,false,.85);
 q(l,-.1,.67,1.213,2.2,.33,.022,C.dark);text(l,'ЗАМОВЛЕННЯ',-.1,.67,1.197,1.94,.18,C.white);
 for(const a of [-4.6,-1.6,1.6,4.6]){q(l,a,1.18,1.72,.39,.10,.32,C.black);q(l,a,1.265,1.82,.075,.08,.075,C.steel);q(l,a,1.40,1.86,.47,.35,.07,C.dark);q(l,a,1.40,1.904,.40,.28,.012,C.glass,false,.23);q(l,a-.31,1.16,1.48,.17,.07,.15,C.dark);q(l,a-.31,1.199,1.48,.12,.009,.10,C.glass,false,.22);for(let k=0;k<3;k++)q(l,a-.35+k*.04,1.207,1.51,.018,.007,.017,C.white);q(l,a+.35,1.142,1.74,.28,.022,.22,C.red);const p=obj(l,'Каса · замовлення',a,.78,menu,'Закажите блюдо за игровые гривны.');b.staffPoints.push({x:x+a,z:z+2.63,f:0,yaw:Math.PI});}
 // Kitchen line, with fryers, grills, shelves, drink dispenser and clear aisles.
 for(const a of [-8,-4.8,4.8,8]){furniture(l,a,6.7,2.25,.85,'kitchen');q(l,a,.50,6.7,2.25,1,.85,C.steel,true,0,'furniture');q(l,a,1.04,6.7,2.28,.08,.90,C.white);q(l,a,1.17,6.70,1.7,.18,.62,C.black);for(const s of [-1,1])q(l,a+s*.45,1.29,6.70,.56,.07,.38,C.steel);q(l,a,2.42,7.45,2.28,.38,.46,C.steel);q(l,a,2.60,7.45,2.34,.08,.50,C.dark);for(const s of [-1,1]){q(l,a+s*.55,.52,6.259,1.02,.74,.025,C.grey);q(l,a+s*.55,.78,6.236,.37,.045,.045,C.dark);q(l,a+s*.62,1.34,6.70,.08,.12,.33,C.dark);}for(let j=0;j<4;j++)q(l,a-.66+j*.44,2.20,7.19,.31,.05,.03,C.white);for(const u of [-.86,.86])q(l,a+u,2.725,7.45,.065,.17,.065,C.steel);}
 q(l,8,1.63,6.73,.90,.66,.56,C.dark);q(l,8,1.88,6.425,.84,.14,.035,C.red);for(let j=0;j<4;j++){q(l,7.70+j*.20,1.55,6.405,.07,.12,.06,C.steel);q(l,7.70+j*.20,1.39,6.41,.10,.035,.13,C.black);}
 for(let j=0;j<3;j++)round(l,-8.65+j*.19,7.08,1.08,1.27,.049,.067,C.white,10);
 const boards=[{a:-5,label:'БУРГЕРИ',items:[['Біг Мак',185,'burger'],['Чізбургер',75,'burger'],['МакЧікен',115,'burger']]},{a:0,label:'КАРТОПЛЯ ТА КУРКА',items:[['Фрі',65,'fries'],['Нагетси',110,'nuggets'],['Пиріг',55,'pie']]},{a:5,label:'McCAFÉ',items:[['Кава',55,'coffee'],['Капучино',65,'coffee'],['МакФлурі',85,'coffee']]}];
 for(const {a,label,items} of boards){
  q(l,a,2.31,2.28,2.75,.61,.11,C.black);q(l,a,2.31,2.212,2.65,.53,.022,C.white,false,.36);
  for(const u of [-1.02,1.02])q(l,a+u,2.71,2.28,.055,.20,.055,C.dark);
  q(l,a,2.535,2.195,2.65,.077,.012,C.dark,false,.15);text(l,label,a,2.535,2.187,2.39,.057,C.white,-1,.45);
  items.forEach(([label,price,kind],i)=>{const u=a-.86+i*.86;const pz=2.182;
   if(i<2)q(l,u+.43,2.28,2.195,.009,.41,.010,rgb('d1c8b9'));
   if(kind==='burger'){for(const [dy,W,H,col] of [[.07,.34,.07,rgb('d6a15f')],[.02,.38,.022,C.green],[-.003,.36,.022,rgb('ecb53b')],[-.034,.36,.04,rgb('73462b')],[-.077,.34,.044,rgb('d6a15f')]])q(l,u,2.37+dy,pz,W,H,.009,col,false,.28);}
   else if(kind==='fries'){for(let j=0;j<5;j++)q(l,u-.10+j*.05,2.438+(j%2)*.018,pz,.032,.114,.008,C.gold,false,.28);q(l,u,2.34,pz-.009,.24,.12,.008,C.red,false,.28);}
   else if(kind==='coffee'){q(l,u,2.366,pz,.21,.18,.008,rgb('c6a477'),false,.28);q(l,u,2.462,pz,.26,.032,.009,C.dark,false,.28);q(l,u,2.37,pz-.008,.18,.038,.008,C.white,false,.28);}
   else{for(let j=0;j<3;j++)q(l,u-.105+j*.105,2.39+(j%2)*.035,pz,.09,.09,.008,rgb('dba050'),false,.28);q(l,u,2.33,pz-.008,.35,.035,.008,C.red,false,.28);}
   text(l,label,u,2.242,2.18,.70,.063,C.black,-1,.20);text(l,price+' ₴',u,2.151,2.18,.41,.078,C.black,-1,.22);
  });
 }
 for(const a of [-4.7,9.4]){furniture(l,a,-.1,.75,.50,'kiosk');q(l,a,.922,-.1,.56,1.756,.42,C.dark,true,0,'furniture');q(l,a,.075,-.1,.65,.062,.46,C.steel);q(l,a,1.35,-.324,.46,.69,.025,C.white);q(l,a,1.35,-.344,.40,.59,.015,C.white,false,.42);q(l,a,1.59,-.355,.40,.098,.008,C.gold,false,.4);text(l,'МЕНЮ',a,1.59,-.361,.28,.055,C.black,-1,.35);for(let i=0;i<3;i++){const cy=1.48-i*.115;q(l,a-.107,cy,-.355,.13,.084,.008,i===1?C.red:C.wood,false,.25);q(l,a+.077,cy+.019,-.355,.16,.018,.008,C.grey,false,.25);q(l,a+.077,cy-.019,-.355,.16,.025,.008,C.gold,false,.25);}q(l,a,1.107,-.355,.25,.06,.008,C.red,false,.4);q(l,a,.91,-.325,.23,.10,.025,C.steel);q(l,a,.91,-.342,.14,.046,.01,C.black);obj(l,'Термінал самообслуговування',a,-.91,menu,'Электронное меню ресторана.');}
 // Full menu typography is built on the three supported boards above.
 // Back wall feature above the central aisle, on an opaque section between rear windows.
 for(const fl of b.floors){q(fl,0,1.48,hd-.108,1.68,2.55,.055,C.wood);for(let k=-6;k<=6;k++)q(fl,k*.12,1.48,hd-.146,.043,2.49,.026,C.sand);q(fl,0,1.81,hd-.184,1.42,.80,.05,C.dark);text(fl,fl.f?'СМАЧНО!':'ВІТАЄМО!',0,1.61,hd-.213,1.16,.16,C.white);arches(fl,0,1.84,hd-.213,.62,.30);}
 // Ceiling accents and warm pendant lights above seating, not the staircase.
 for(const fl of b.floors){const ceiling=fl.f?2.83:floorH-.24;for(const a of [-3.9,3.9,7.7]){q(fl,a,ceiling-.036,-3.55,1.35,.072,5.0,C.dark);for(let j=-3;j<=3;j++)q(fl,a+j*.17,ceiling-.089,-3.55,.065,.035,4.94,C.wood);for(const c of [-5.3,-1.8]){round(fl,a,c,ceiling-.40,ceiling-.105,.017,.017,C.dark,8);round(fl,a,c,ceiling-.46,ceiling-.39,.22,.14,C.dark,12);round(fl,a,c,ceiling-.475,ceiling-.458,.19,.19,C.white,12,1.2);}}}
 // Continuous suspended tracks over public zones. On the ground level avoid the stair opening.
 for(const fl of b.floors){const ceiling=fl.f?2.83:floorH-.24;for(const a of [-5.6,5.7]){q(fl,a,ceiling-.035,3.5,.075,.07,3.6,C.dark);for(const c of [2.15,3.45,4.75]){q(fl,a,ceiling-.095,c,.075,.06,.075,C.dark);q(fl,a,ceiling-.143,c,.16,.046,.16,C.white,false,1.1);}}}
 // Two low tray-return units, outside seat approach paths. Each stands on the finished floor.
 for(const fl of b.floors){const a=10.48,c=-6.85;furniture(fl,a,c,.80,.65,'tray return');q(fl,a,.524,c,.76,.96,.62,C.dark,true,0,'furniture');q(fl,a,1.028,c,.80,.048,.65,C.wood);q(fl,a,.79,c-.314,.53,.22,.014,C.black);q(fl,a,.48,c-.323,.53,.22,.012,C.gold);text(fl,'ТАЦІ',a,.48,c-.331,.30,.095,C.black,-1,.03);}
 // Upper floor lounge counter and waiting point, away from the stairs.
 for(const a of [-7.5,7.5]){furniture(f1,a,6.6,4.0,.78,'sofa');q(f1,a,.254,6.6,4.0,.42,.78,C.dark,true,0,'furniture');q(f1,a,.82,6.91,4.0,.76,.16,C.wood);for(let i=-1;i<=1;i++){q(f1,a+i*1.30,.52,6.57,1.25,.11,.66,C.sand);q(f1,a+i*1.30,.87,6.78,1.25,.57,.12,C.green);}q(f1,a,.464,6.61,3.96,.045,.76,C.wood);obj(f1,'Диван · відпочинок',a,5.65,[['Отдохнуть',0,8,{mood:8,energy:8}]],'Зона отдыха на втором этаже.');}
 b.staffPoints.push({x:x-3.0,z:z+5.1,f:0,yaw:0},{x:x+2.8,z:z+5.1,f:1,yaw:0});
 for(const l of b.floors){l.shellTail=l.mesh.length;if(new URLSearchParams(location.search).has('diagnostics'))restaurantAudit.meshes.push({f:l.f,mesh:l.mesh,glass:l.glassMesh});}
 return b;
}
const mcdonalds=buildMcDonalds();
// Dedicated plot: paving cannot cover the road or the building slab.
{const b=mcdonalds;const a=b.x-b.w/2,c=b.x+b.w/2,l=b.z-b.d/2,r=b.z+b.d/2;const p=(x0,x1,z0,z1)=>box((x0+x1)/2,paveY-.12,(z0+z1)/2,x1-x0,.24,z1-z0,col.walk);p(95,110,50,l);p(110,130,53.6,l);p(95,a,l,85);p(c,130,l,85);p(a,c,r,85);p(95,130,37,40);roadRect(120,51.8,20,3.6);for(const slot of trafficParking){for(const x of [slot.x-2.85,slot.x+2.85])streetDecalQuad(x,slot.z,.085,3.2,col.white,roadY+.017);streetDecalQuad(slot.x,53.4,5.7,.085,col.white,roadY+.017);}}
for(const a of [99,126]){tree(a,79.5);bench(a,54.3);lamp(a===126?129.3:a,a===126?54.6:51.2,0,-1,45,'x');}for(const c of [61,75])lamp(96.5,c,-1,0,90,'z');
// Restaurant entry forecourt: inlaid paving, not a collision object.
{const b=mcdonalds,origin=b.entryZ-2.2;for(let i=0;i<8;i++)for(let j=0;j<3;j++){const ax=b.x+(i-3.5)*.61,cz=origin+(j-1)*.61;streetDecalQuad(ax,cz,.594,.594,rgb((i+j)%2?'b8b5aa':'c3bfb3'),paveY+.004);}}
// Sign pylon on actual pavement, not in the building.
{const px=126.7,pz=56.5;box(px,paveY+.15,pz,.85,.30,.85,rgb('83877e'));box(px,paveY+1.9,pz,.18,3.5,.18,rgb('41484b'));box(px,paveY+3.7,pz,1.65,1.30,.20,rgb('303638'));const gold=rgb('ffbc0d');for(const side of [-1,1])for(const mid of [-.34,.34])for(let i=0;i<24;i++){const a=i*Math.PI/24,b=(i+1)*Math.PI/24,P=(t,inr)=>[px+mid+(inr?.21:.34)*Math.cos(t),paveY+3.18+(inr?.82:1.03)*Math.sin(t),pz+side*.105];quad(P(a,false),P(b,false),P(b,true),P(a,true),[0,0,side],gold,1.2);}streetSolids.push({x:px,z:pz,w:.425,d:.425});}

seed=mcdSeed;

// The same departments drive signage, shelf interactions and NPC shopping.
const auroraDepartments=[
 {id:'care',name:'Побутова хімія',sign:'ДОГЛЯД',color:'197a78'},
 {id:'beauty',name:'Косметика',sign:'КОСМЕТИКА',color:'9e4269'},
 {id:'home',name:'Для дому',sign:'ДЛЯ ДОМУ',color:'366aa0'},
 {id:'paper',name:'Канцелярія',sign:'КАНЦЕЛЯРІЯ',color:'6553a4'},
 {id:'toys',name:'Іграшки',sign:'ІГРАШКИ',color:'ad5425'},
 {id:'sweets',name:'Солодощі',sign:'СОЛОДОЩІ',color:'ba343b'},
 {id:'drinks',name:'Напої',sign:'НАПОЇ',color:'277c9f'},
 {id:'kitchen',name:'Кухня',sign:'КУХНЯ',color:'517545'}
];
const auroraGoods=[
 {id:'soap',name:'мыло',label:'Мыло',department:'care',price:29,hygiene:12,capacity:28,shape:'bar'},
 {id:'sponge',name:'губки',label:'Набор губок',department:'care',price:26,hygiene:7,capacity:24,shape:'bar'},
 {id:'wipes',name:'салфетки',label:'Влажные салфетки',department:'beauty',price:32,hygiene:9,capacity:24,shape:'bar'},
 {id:'shampoo',name:'шампунь',label:'Шампунь',department:'beauty',price:69,hygiene:23,capacity:20,shape:'bottle'},
 {id:'batteries',name:'батарейки',label:'Батарейки',department:'home',price:49,capacity:24,shape:'pack'},
 {id:'candle',name:'свеча',label:'Ароматическая свеча',department:'home',price:59,mood:8,capacity:18,shape:'jar'},
 {id:'notebook',name:'блокнот',label:'Блокнот',department:'paper',price:39,mood:6,capacity:30,shape:'book'},
 {id:'pens',name:'ручки',label:'Набор ручек',department:'paper',price:34,capacity:22,shape:'pack'},
 {id:'toy',name:'игрушка',label:'Игрушка',department:'toys',price:89,mood:12,capacity:16,shape:'box'},
 {id:'puzzle',name:'пазл',label:'Пазл',department:'toys',price:75,mood:10,capacity:16,shape:'box'},
 {id:'chocolate',name:'шоколад',label:'Шоколад',department:'sweets',price:24,food:15,mood:3,capacity:36,shape:'bar'},
 {id:'cookies',name:'печенье',label:'Печенье',department:'sweets',price:38,food:22,mood:2,capacity:26,shape:'box'},
 {id:'water',name:'вода',label:'Вода',department:'drinks',price:15,food:6,capacity:40,shape:'bottle'},
 {id:'juice',name:'сок',label:'Яблочный сок',department:'drinks',price:34,food:12,mood:2,capacity:26,shape:'pack'},
 {id:'mug',name:'кружка',label:'Кружка',department:'kitchen',price:55,capacity:20,shape:'jar'},
 {id:'container',name:'контейнер',label:'Контейнер для еды',department:'kitchen',price:45,capacity:20,shape:'box'}
];
const auroraGoodsById=new Map(auroraGoods.map(g=>[g.id,g]));
const auroraGoodsByDept=new Map(auroraDepartments.map(d=>[d.id,auroraGoods.filter(g=>g.department===d.id)]));

const auroraSeed=seed;
function buildAurora(){
 const x=147.5,z=67.5,w=23.8,d=15.6,hw=w/2,hd=d/2,y=base,front=-1,th=.18,mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[];
 const level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'shop',name:'Аврора · мультимаркет',aurora:true,levels:1,floors:[level],entryZ:z-hd,fixtures:[],products:[],staffPoints:[],queuePoints:[]};
 buildings.push(b);colliders.push({x,z,w:hw,d:hd,building:b});b.place={x,z:b.entryZ-.9,type:'shop',name:b.name,front,building:b};places.push(b.place);
 const C=Object.fromEntries(Object.entries({yellow:'ffc600',red:'d92328',white:'f8f8f3',black:'292b2d',grey:'a4a9a7',steel:'777e80',wall:'e9e8e0',wood:'79573c',wood2:'99734f',floor:'cbd0ce',glass:'b5d5df',green:'63a263',blue:'428bbd',pink:'e88ca4',orange:'ed923c',purple:'8564ab'}).map(([k,v])=>[k,rgb(v)]));
 rooms.push({name:'Торговый зал',x,z,w:hw-.10,d:hd-.10,f:0,furniture:[]});
 function q(a,h,c,W,H,D,col,solid=false,g=0,kind='detail'){if(![a,h,c,W,H,D,...col].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Aurora geometry');box(x+a,y+h,z+c,W,H,D,col,g,mesh);let r={x:x+a,y:y+h,z:z+c,w:W/2,h:H/2,d:D/2,kind};if(solid||kind==='wall')level.opaqueBoxes.push(r);if(kind==='wall')registerOccludingWall(b,level,x+a,y+h,z+c,W,H,D);if(solid){solids.push({x:r.x,z:r.z,w:r.w,d:r.d});shapes.push({...r,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});}return r;}
 function obj(name,a,c,actions,description,role){const o={name,x:x+a,z:z+c,f:0,building:b,actions,description,shopRole:role};objects.push(o);roomObjects.push(o);return o;}
 const textCache=new Map();
 function text(str,a,h,c,W,H,col,side=-1,glow=.15){const key=str+(H<.24?':small':'');let bits=textCache.get(key);if(!bits){const cv=document.createElement('canvas');cv.width=640;cv.height=128;const ctx=cv.getContext('2d');ctx.font='900 100px Arial, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText(str,320,64,630);const d=ctx.getImageData(0,0,640,128).data;let L=640,R=0,T=128,B=0;for(let j=0;j<128;j++)for(let i=0;i<640;i++)if(d[(j*640+i)*4+3]>140){L=Math.min(L,i);R=Math.max(R,i);T=Math.min(T,j);B=Math.max(B,j);}bits=[];const stride=H<.24?5:3;for(let j=T;j<=B;j+=stride){for(let i=L;i<=R;){if(d[(j*640+i)*4+3]<=140){i++;continue;}let k=i+1;while(k<=R&&d[(j*640+k)*4+3]>140)k++;bits.push([(i-L)/(R-L+1)-.5,(k-L)/(R-L+1)-.5,.5-(j-T)/(B-T+stride),.5-(j+stride-T)/(B-T+stride)]);i=k;}}textCache.set(key,bits);}for(const [u,v,t,k] of bits){const P=(s,r)=>[x+a+side*s*W,y+h+r*H,z+c];quad(P(u,t),P(v,t),P(v,k),P(u,k),[0,0,side],col,glow,mesh);}}
 function circle(a,h,c,r,col,side=-1){for(let i=0;i<32;i++){const P=t=>[x+a+Math.cos(t)*r,y+h+Math.sin(t)*r,z+c];tri([x+a,y+h,z+c],P(i*Math.PI/16),P((i+1)*Math.PI/16),[0,0,side],col,.12,mesh);}}
 q(0,-.10,0,w,.20,d,C.floor);q(0,.022,0,w-.16,.044,d-.16,C.floor);q(0,2.925,0,w+.18,.25,d+.18,C.white);q(0,3.10,0,w+.24,.10,d+.24,C.black);
 // Full height back and side walls with exact, non-overlapping corner joins.
 q(0,1.5,hd,w+th,3,th,C.wall,true,0,'wall');for(const side of [-1,1]){q(side*hw,1.5,0,th,3,d-th,C.wall,true,0,'wall');}
 const opens=[{a:-8.9,b:-6.1},{a:-4.4,b:-2.1},{a:-1.40,b:1.40,door:true},{a:2.1,b:4.4},{a:6.1,b:8.9}];
 function piece(a,k,lo,hi,solid=true,col=C.wall){if(k>a&&hi>lo)q((a+k)/2,(lo+hi)/2,-hd,k-a,hi-lo,th,col,solid,col===C.wall?facadeMaterial:0,'wall');}
 let last=-hw-th/2;for(const o of opens){piece(last,o.a,0,3);piece(o.a,o.b,2.36,3,false);if(o.door){piece(o.a,o.a+.10,0,2.36,true,C.white);piece(o.b-.10,o.b,0,2.36,true,C.white);piece(o.a+.10,o.b-.10,2.25,2.36,false,C.white);const dr=registerDoor(b,level,'x',x,z-hd,2.60,'Вход · Аврора',true);dr.panelTop=2.25;dr.panelBottom=.002;}else{piece(o.a,o.b,0,.35,true,C.grey);emitBuildingWindow(level,'x',-1,x,z-hd,y,o.a,o.b,.35,2.36,th,.065,C.white,C.grey,C.glass,true);solids.push({x:x+(o.a+o.b)/2,z:z-hd,w:(o.b-o.a)/2,d:th/2});}last=o.b;}piece(last,hw+th/2,0,3);
 // Photo-based yellow fascia, red wordmark, white bubbles and promotion discs.
 q(0,2.985,-hd-.150,w+.18,1.05,.120,C.yellow,false,.24);
 q(0,3.53,-hd-.15,w+.20,.04,.14,C.black);
 for(const a of [-10,-5,0,5,10])q(a,2.79,-hd-.099,.19,.25,.026,C.steel);
 // A lintel-mounted entrance sign and slim night markers stay outside the glazing.
 text('ВХІД',0,2.42,-hd-.195,.48,.073,C.black);
 for(const a of [-1.54,1.54])q(a,2.27,-hd-.196,.061,.23,.014,C.white,false,3.25);
 const face=-hd-.214;circle(2.9,3.04,face,.43,C.white);text('АВРОРА',.65,3.06,face-.006,5.4,.60,C.black,-1,0);text('АВРОРА',.65,3.08,face-.024,5.4,.60,C.red,-1,1.10);text('МУЛЬТИМАРКЕТ',-.10,2.67,face-.016,4.65,.20,C.black);
 for(const [a,word] of [[-10.4,'ДІМ'],[-5.7,'КУХНЯ'],[5.7,'ІГРИ'],[10.4,'СМАК']]){
  circle(a,2.99,face-.008,.33,C.red);text(word,a,2.99,face-.016,.47,.12,C.white);
 }
 for(const a of [-8,-4.5,4.4,8.0])circle(a,3.22,face,.09,C.white);
 // Timber cladding stays on solid wall piers, never in glass openings.
 for(const [a,k] of [[-hw,-8.9],[-6.1,-4.4],[-2.1,-1.4],[1.4,2.1],[4.4,6.1],[8.9,hw]]){q((a+k)/2,1.41,-hd-.105,k-a-.02,2.07,.03,C.wood);for(let t=a+.09;t<k-.08;t+=.18)q(t,1.41,-hd-.132,.10,2.05,.02,C.wood2);q((a+k)/2,.18,-hd-.103,k-a-.02,.34,.025,C.grey);}
 for(const a of [-1.54,1.54])q(a,1.23,-hd-.14,.14,2.46,.10,C.yellow);q(0,2.42,-hd-.14,3.22,.12,.10,C.yellow);
 for(const [a,caption] of [[-7.5,'ДЛЯ ДОМУ'],[7.5,'ЩОДНЯ']]){
  q(a,.45,-hd+.154,.048,.19,.034,C.steel);
  q(a,.84,-hd+.154,1.12,.64,.032,C.yellow);
  q(a,.875,-hd+.130,.97,.42,.013,C.white);
  text(caption,a,.88,-hd+.122,.85,.12,C.black);
 }
 level.shellEnd=mesh.length;
 // Open gondolas. One collision footprint per fixture, products sit directly on shelves.
 const palette=[C.blue,C.red,C.orange,C.green,C.pink,C.purple,C.yellow];
 function printedLabel(a,h,c,W,H,col,side){
  const left=x+a-W/2,right=x+a+W/2,bottom=y+h-H/2,top=y+h+H/2,face=z+c;
  quad([left,bottom,face],[right,bottom,face],[right,top,face],[left,top,face],[0,0,side],col,0,mesh);
 }
 function product(a,h,c,i,side,department){
  const goods=auroraGoodsByDept.get(department.id),g=goods[i%goods.length];
  const W=g.shape==='bottle'?.115:g.shape==='bar'?.22:.185;
  const H=g.shape==='bottle'?.225:g.shape==='bar'?.09:.16+(i%3)*.025,D=g.shape==='book'?.09:.138;
  const col=palette[(i+g.price)%palette.length];
  q(a,h+H/2,c,W,H,D,col);
  printedLabel(a,h+H*.57,c+side*(D/2+.001),W*.72,H*.38,C.white,side);
  if(g.shape==='bottle'||g.shape==='jar')q(a,h+H+.017,c,W*.67,.034,D*.76,C.black);
  b.products.push({a,h,c,W,H:H+(g.shape==='bottle'||g.shape==='jar'?.034:0),D,item:g.id});
 }
 function fixture(a,c,W,D,name){
  const p={x:x+a,z:z+c,w:W/2,d:D/2,kind:'fixture',name};
  b.fixtures.push(p);solids.push(p);shapes.push({...p,color:'#e4ca48'});return p;
 }
 function shelf(a,c,W,D,double,department){
  const color=rgb(department.color);
  fixture(a,c,W,D,'Стеллаж '+department.name);
  q(a,.08,c,W,.16,D,C.black);
  q(a,1.13,c+(double?0:D/2-.04),W-.10,1.94,.073,C.white);
  for(const u of [-W/2+.039,W/2-.039])q(a+u,1.105,c,.078,2.21,D,C.steel);
  const sides=double?[-1,1]:[-1];
  for(const h of [.22,.62,1.02,1.42,1.82]){
   q(a,h-.023,c,W-.156,.046,D-.016,C.white);
   for(const side of sides){
    const edge=c+side*(D/2-.012),count=Math.floor((W-.34)/.32);
    q(a,h-.024,edge,W-.164,.057,.024,color);
    for(let i=0;i<count;i++){
     const u=a+(i-(count-1)/2)*.32;
     product(u,h,c+side*D*.27,i+Math.round(h*100),side,department);
     printedLabel(u,h-.022,edge+side*.0135,.09,.027,C.white,side);
    }
   }
  }
  q(a,2.18,c,W-.156,.22,D-.022,color);
  for(const side of sides)text(department.sign,a,2.18,c+side*D/2,Math.min(2.35,W-.4),.12,C.white,side);
  for(const side of sides){
   const pos=c+side*(D/2+.59);
   const point=obj('Товары · '+department.name,a,pos,[],'Каталог выбранного отдела.','browse');
   point.department=department.id;
  }
 }
 // The central aisle stays clear. Shelf approaches sit outside the fixtures.
 const layout=[[-4.2,-2.3,0],[4.2,-2.3,1],[-4.2,.35,2],[4.2,.35,3],[-4.2,3,4],[4.2,3,5]];
 for(const [a,c,i] of layout)shelf(a,c,5,.92,true,auroraDepartments[i]);
 for(const [a,i] of [[-7.6,6],[-2.55,7],[2.55,2],[7.6,5]])shelf(a,7.2,4.65,.82,false,auroraDepartments[i]);
 // Two checkout counters with public approaches and separate staff area.
 for(const a of [-8.7,8.7]){const c=-4.8;fixture(a,c,2.75,.94,'Касса');q(a,.49,c,2.75,.98,.94,C.yellow);q(a,1.025,c,2.75,.09,.94,C.steel);q(a-.53,1.08,c,1.30,.02,.70,C.black);q(a+.85,1.23,c,.42,.32,.25,C.black);q(a+.85,1.25,c-.134,.35,.23,.014,C.glass,false,.2);q(a+.31,1.13,c-.24,.23,.12,.17,C.black);q(a+.31,1.20,c-.24,.17,.02,.11,C.blue);q(a,2.5675,c,.025,.465,.025,C.steel);q(a,2.19,c,1.78,.29,.09,C.yellow);text('КАСА',a,2.19,c-.05,.74,.15,C.black);const lane=a<0?1:2;
  text(String(lane),a+.64,2.19,c-.052,.16,.16,C.black);
  const o=obj('Касса №'+lane,a,c+.98,[],'Оплата товаров из корзины.','checkout');
  for(const offset of [2.12,3.23]){
   b.queuePoints.push({x:x+a,z:z+c+offset});
   q(a,.059,c+offset,1.02,.001,.52,C.yellow);
   q(a,.060,c+offset,1.00,.001,.48,C.black);
   q(a,.061,c+offset-.08,.48,.001,.045,C.yellow);
  }
  o.cashierStation={x:x+a,z:z+c-1.02,yaw:0,lane};
  b.staffPoints.push(o.cashierStation);
  if(!b.checkout)b.checkout=o;
 }
 b.staffPoints.push({x:x-8.6,z:z+1.5,yaw:Math.PI/2},{x:x+8.6,z:z+1.5,yaw:-Math.PI/2});
 b.staffPoint=obj('Рабочее место продавца',-8.7,-5.82,[['Работать продавцом',-60,35,{energy:-8,food:-5}]],'Работа за кассой.','staff');
 // Yellow shopping baskets at entrance, open tops and stacked bases.
 for(const a of [-3.3,3.3]){fixture(a,-6.5,.64,.46,'Корзины');for(let i=0;i<4;i++){const h=.12+i*.12;q(a,h,-6.5,.56,.04,.38,C.yellow);for(const s of [-1,1]){q(a+s*.27,h+.06,-6.5,.035,.12,.38,C.yellow);q(a,h+.06,-6.5+s*.18,.52,.12,.035,C.yellow);}}}
 // Suspended sale signs use supports reaching the ceiling; no invisible blocking collision.
 for(const a of [-4.2,4.2])for(const c of [-2.3,3]){q(a,2.66,c,.018,.28,.018,C.steel);q(a,2.42,c,.88,.32,.06,C.red);text('ВИГІДНО',a,2.42,c-.035,.76,.14,C.white);}
 for(const a of [-8,-4,0,4,8])for(const c of [-5.2,-1.7,1.8,5.3]){q(a,2.779,c,1.4,.042,.18,C.steel);q(a,2.746,c,1.36,.024,.145,C.white,false,2.2);}
 // Ceiling fixtures attached to the 2.80 m ceiling underside. Single floor finish, no coplanar tile overlays.
 function floorMark(a,c,W,D,color){
  const h=y+.045;
  quad([x+a-W/2,h,z+c-D/2],[x+a-W/2,h,z+c+D/2],[x+a+W/2,h,z+c+D/2],[x+a+W/2,h,z+c-D/2],[0,1,0],color,0,mesh);
 }
 const tileColor=rgb('bfc4bf');
 for(let a=-10.8;a<=10.81;a+=.9)floorMark(a,0,.009,15.38,tileColor);
 for(let c=-7.2;c<=7.21;c+=.9)for(let a=-11.25;a<=11.26;a+=.9)floorMark(a,c,.890,.009,tileColor);
 q(0,.050,-6.53,2.34,.012,1.24,C.black);
 for(const a of [-1.06,1.06])q(a,.057,-6.53,.044,.002,1.12,C.yellow);
 for(const a of [-1.52,1.52])q(a,.047,1.50,.06,.002,12,C.yellow);
 level.shellTail=mesh.length;b.auditMesh= new URLSearchParams(location.search).has('diagnostics')?mesh.slice():null;b.auditGlass=new URLSearchParams(location.search).has('diagnostics')?glassMesh.slice():null;return b;
}
const auroraMarket=buildAurora();
const auroraRoad={x:147.5,z:45,w:35,d:10};civicRoadRects.push(auroraRoad);roadRect(auroraRoad.x,auroraRoad.z,auroraRoad.w,auroraRoad.d);
for(const a of [134,139,155,160])streetDecalQuad(a,45,2.5,.11,col.yellow,roadY+.012);
// Aurora crossings follow the common junction layout.
{const b=auroraMarket,a=b.x-b.w/2,c=b.x+b.w/2,l=b.z-b.d/2,r=b.z+b.d/2;const p=(x0,x1,z0,z1)=>box((x0+x1)/2,paveY-.12,(z0+z1)/2,x1-x0,.24,z1-z0,col.walk);p(130,a,50,85);p(c,165,50,85);p(a,c,50,l);p(a,c,r,85);p(130,165,37,40);}
for(const x of [136.5,158.5]){tree(x,79.5);bench(x,54.3);lamp(x,51.2,0,-1,45,'x');}
for(const z of [61,74])lamp(131.5,z,-1,0,90,'z');
seed=auroraSeed;
const {buildModertonChurch,modertonOrganPanel}=createModertonChurch({base,buildings,colliders,places,roomObjects,rgb,box,quad,tri,norm,emitBuildingWindow,registerDoor,modertonLathe,panel,hidePanel,$});
const churchPlot={x:147.5,z:22.4,w:35,d:29.2};civicPaveRects.push(churchPlot);
{const keepSeed=seed;const church=buildModertonChurch();const p=(a,b,c,d)=>box((a+b)/2,paveY-.12,(c+d)/2,b-a,.24,d-c,col.walk);p(130,137,7.8,37);p(158,165,7.8,37);p(137,158,7.8,10.5);p(137,158,34.5,37);for(const a of [133.2,161.8]){tree(a,12);tree(a,30);bench(a,34.8);lamp(a,36.0,0,-1,45,'x');}seed=keepSeed;}


// Podorozhnyk: photo-based storefront on the free plot south of PrivatBank.
function buildPodorozhnyk(){
 const x=112.5,z=28,w=17.4,d=9.4,hw=w/2,hd=d/2,front=1,rise=.90,y=base+rise,th=.16;
 const mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[],level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'shop',name:'Аптека Подорожник',pharmacy:true,levels:1,floors:[level],entryZ:z+hd,staffPoints:[],visitorPoints:[],queuePoints:[]};
 buildings.push(b);colliders.push({x,z,w:hw,d:hd,building:b});b.place={x,z:b.entryZ+.9,type:'shop',name:b.name,front,building:b};places.push(b.place);
 rooms.push({name:'Торговый зал аптеки',x,z,w:hw-.10,d:hd-.10,f:0,furniture:[]});
 const C=Object.fromEntries(Object.entries({green:'25845a',dark:'176747',mint:'c8ece1',white:'f4f6f0',black:'202426',charcoal:'303638',steel:'6f7778',glass:'8eaea9',yellow:'edc22a',floor:'d9dedb',wall:'edf0e8',wood:'c5c6b8',blue:'467ba1',red:'b94f44',grey:'a6aaa6',navy:'293d52'}).map(([k,v])=>[k,rgb(v)]));
 function q(a,h,c,W,H,D,col,solid=false,g=0,wall=false){
  if(![a,h,c,W,H,D].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Pharmacy geometry');
  box(x+a,y+h,z+c,W,H,D,col,g,mesh);const o={x:x+a,y:y+h,z:z+c,w:W/2,h:H/2,d:D/2,kind:wall?'wall':'detail'};
  if(solid||wall)level.opaqueBoxes.push(o);if(wall)registerOccludingWall(b,level,o.x,o.y,o.z,W,H,D);
  if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});}
 }
 const cv=document.createElement('canvas');cv.width=640;cv.height=96;const ctx=cv.getContext('2d',{willReadFrequently:true});
 function text(str,a,h,c,W,H,col,g=.15,side=1){
  ctx.clearRect(0,0,640,96);ctx.font='bold 73px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText(str,320,48,630);
  const p=ctx.getImageData(0,0,640,96).data,alpha=(i,j)=>p[(j*640+i)*4+3];let L=640,R=-1,T=96,B=-1;
  for(let j=0;j<96;j++)for(let i=0;i<640;i++)if(alpha(i,j)>140){L=Math.min(L,i);R=Math.max(R,i);T=Math.min(T,j);B=Math.max(B,j);}
  if(R<=L||B<=T)return;const P=(i,j)=>[x+a+side*((i-L)/(R-L+1)-.5)*W,y+h+(.5-(j-T)/(B-T+2))*H,z+c];
  for(let j=T;j<=B;j+=2)for(let i=L;i<=R;){if(alpha(i,j)<=140){i++;continue;}let k=i+1;while(k<=R&&alpha(k,j)>140)k++;quad(P(i,j),P(k,j),P(k,j+2),P(i,j+2),[0,0,side],col,g,mesh);i=k;}
 }
 function disk(a,h,c,r,col,g=0){for(let i=0;i<36;i++){const p=t=>[x+a+Math.cos(t)*r,y+h+Math.sin(t)*r,z+c];tri([x+a,y+h,z+c],p(i*Math.PI/18),p((i+1)*Math.PI/18),[0,0,1],col,g,mesh);}}
 function logo(a,h,c,r){disk(a,h,c,r,C.dark,.12);disk(a,h,c+.004,r*.92,C.white,.65);q(a-r*.20,h+r*.14,c+.014,r*.27,r*1.04,.025,C.green,false,.55);q(a-r*.16,h+r*.23,c+.016,r*1.04,r*.27,.025,C.green,false,.55);for(let i=0;i<20;i++){const t=i*Math.PI/20,t2=(i+1)*Math.PI/20,P=(v,k)=>[x+a+r*.24+Math.cos(v)*r*k,y+h-r*.12-Math.sin(v)*r*k,z+c+.032];quad(P(t,.52),P(t2,.52),P(t2,.22),P(t,.22),[0,0,1],C.green,.55,mesh);}}
 // Raised foundation, structural dark facade, roof and correctly framed openings.
 q(0,-rise/2,0,w,rise,d,C.charcoal);q(0,.022,0,w-.14,.044,d-.14,C.floor);q(0,1.55,-hd,w+th,3.1,th,C.wall,true,0,true);
 for(const s of [-1,1])q(s*hw,1.55,0,th,3.1,d-th,C.charcoal,true,0,true);
 q(0,3.11,0,w+.16,.22,d+.18,C.charcoal);q(0,2.97,0,w-.16,.06,d-.16,C.white);for(const s of [-1,1])q(s*(hw-.091),1.51,0,.024,3.02,d-.19,C.wall);
 const openings=[[-6.65,-4.83],[-4.69,-2.87],[-1.02,1.02],[1.16,3.17],[3.31,5.32],[5.46,7.47]];
 const panel=(a,k,lo,hi,solid=true)=>{if(k>a&&hi>lo)q((a+k)/2,(lo+hi)/2,hd,k-a,hi-lo,th,C.charcoal,solid,0,true);};
 let last=-hw-th/2;
 for(let i=0;i<openings.length;i++){const [a,k]=openings[i];panel(last,a,0,3.02);panel(a,k,2.48,3.02,false);
  if(i===2){q(a+.04,1.24,hd,.08,2.48,.21,C.yellow,true);q(k-.04,1.24,hd,.08,2.48,.21,C.yellow,true);q(0,2.42,hd,k-a,.12,.22,C.yellow);const dr=registerDoor(b,level,'x',x,z+hd,1.86,'Вход · Подорожник',true);dr.panelTop=2.36;dr.panelBottom=.044;}
  else{panel(a,k,0,.10);emitBuildingWindow(level,'x',1,x,z+hd,y,a,k,.10,2.48,th,.046,C.black,C.black,C.glass,true);solids.push({x:x+(a+k)/2,z:z+hd,w:(k-a)/2,d:th/2});}last=k;}
 panel(last,hw+th/2,0,3.02);
 // Deep canopy, thin structural posts and green fascia.
 q(0,2.83,hd+.56,w+.4,.13,1.35,C.black);for(let a=-8.4;a<8.5;a+=1.05)q(a,2.747,hd+.56,.027,.022,1.30,C.steel);
 for(const a of [-8.05,8.05]){q(a,1.40,hd+1.08,.08,2.80,.08,C.steel);streetSolids.push({x:x+a,z:z+hd+1.08,w:.05,d:.05});}
 q(0,3.12,hd+1.19,w+.52,.70,.17,C.green,false,.20);q(0,3.484,hd+1.19,w+.54,.035,.19,C.dark);
 const face=hd+1.28;text('АПТЕКА',-3.18,3.12,face+.004,2.45,.39,C.dark,0);text('АПТЕКА',-3.18,3.14,face+.025,2.45,.39,C.white,.65);logo(-1.30,3.13,face+.028,.43);
 text('ПОДОРОЖНИК',1.66,3.12,face+.004,4.75,.39,C.dark,0);text('ПОДОРОЖНИК',1.66,3.14,face+.025,4.75,.39,C.white,.65);
 // Green projecting pharmacy cross with illuminated insets on both faces.
 for(const [a,h,W,H] of [[8.96,3.49,.38,1.30],[8.96,3.49,1.04,.38]]){q(a,h,hd+1.15,W,H,.19,C.dark,false,.24);q(a,h,hd+1.15,W*.72,H*.72,.21,C.mint,false,.7);}
 // Reference window posters: two blue discount cards, three green campaign panels.
 for(const a of [-5.74,-3.78]){q(a,1.30,hd+.135,1.05,1.12,.014,C.blue);q(a,1.73,hd+.145,.94,.18,.009,C.navy);text('ЗНИЖКИ',a,1.73,hd+.152,.75,.10,C.white);text('-30%',a,1.32,hd+.153,.86,.31,C.white,.25);text('ЩОДНЯ',a,.90,hd+.154,.66,.09,C.white);}
 for(const [a,k,heading,sub,col] of [[2.165,1,'КОРИСТУЙТЕСЬ','ПРОГРАМОЮ',C.red],[4.315,2,'ПРОГРАМА','ДОСТУПНІ ЛІКИ',C.blue],[6.465,3,'ОТРИМУЙТЕ','БЕЗКОШТОВНО',C.yellow]]){
  q(a,1.29,hd+.137,1.84,2.20,.014,C.green);text(heading,a,2.08,hd+.150,1.53,.105,C.white);text(k===3?'У МЕРЕЖІ АПТЕК':sub,a,1.91,hd+.151,1.45,.12,C.white);
  if(k!==3){disk(a,1.23,hd+.154,.47,col);disk(a-.20,1.43,hd+.155,.25,col);disk(a+.20,1.43,hd+.155,.25,col);text(k===1?'ПОДОРОЖНИК':'ТУТ Є',a,1.26,hd+.163,.80,.10,C.white);for(let i=0;i<3;i++)q(a,1.12-i*.12,hd+.162,.56-i*.11,.038,.007,C.white);}
  else{q(a,1.23,hd+.156,1.44,.34,.015,C.white);text('ІНСУЛІНИ',a,1.23,hd+.169,1.13,.16,C.red);text(sub,a,.83,hd+.151,1.50,.12,C.yellow);}
  for(let i=0;i<3;i++)q(a,.46+i*.054,hd+.152,1.12-i*.12,.012,.008,C.mint);}
 // Full-width six-step tiled stair and real walkable elevations.
 const stairW=16.5,landing=1.14,run=.43,steps=6,stepH=rise/steps,edge=hd+landing+steps*run;
 q(0,-rise/2+.022,hd+landing/2,stairW,rise+.044,landing,C.charcoal);
 for(let j=0;j<steps;j++){const top=rise-j*stepH,cc=hd+landing+(j+.5)*run;q(0,top/2-rise,cc,stairW,top,run,C.charcoal);
  for(let i=0;i<82;i++){const a=-stairW/2+(i+.5)*stairW/82;for(let k=0;k<2;k++){const shade=['b9bdb8','777e7d','d8dbd5','4b5355'][(i*13+j*7+k*3)%4];q(a,top-rise+.007,cc+(k-.5)*run/2,stairW/82-.006,.014,run/2-.008,rgb(shade));}}
  q(0,top-rise+.010,cc+run/2-.025,stairW,.021,.052,j===0||j===steps-1?C.yellow:C.white);}
 q(0,.051,hd+landing-.035,stairW,.025,.070,C.yellow);q(0,-rise+.018,edge+.18,stairW,.036,.29,C.yellow);
 for(let i=0;i<82;i++)for(let j=0;j<2;j++)q(-stairW/2+(i+.5)*stairW/82,-rise+.041,edge+.10+j*.14,.042,.012,.045,C.yellow);
 function rail(a,h1,c1,h2,c2){const dy=h2-h1,dz=c2-c1,len=Math.hypot(dy,dz),t=.052,ny=dz/len*t/2,nz=-dy/len*t/2;const p=(i,j,k)=>[x+a+i*t/2,y+(k?h2:h1)+j*ny,z+(k?c2:c1)+j*nz],v=[p(-1,-1,0),p(1,-1,0),p(1,1,0),p(-1,1,0),p(-1,-1,1),p(1,-1,1),p(1,1,1),p(-1,1,1)];for(const ids of [[0,1,2,3],[4,7,6,5],[0,4,5,1],[3,2,6,7],[0,3,7,4],[1,5,6,2]]){const a=ids.map(i=>v[i]);quad(...a,norm(cross(a[1].map((u,i)=>u-a[0][i]),a[2].map((u,i)=>u-a[0][i]))),C.green,0,mesh);}}
 for(const a of [-8.20,8.20]){for(let j=0;j<=steps;j++){const c=hd+landing+j*run,h=-j*stepH;q(a,h+.51,c,.06,1.02,.06,C.green);}for(const h of [.57,1.0]){rail(a,h,hd+.13,h,hd+landing);rail(a,h,hd+landing,h-rise,edge);}streetSolids.push({x:x+a,z:z+hd+(landing+steps*run)/2,w:.065,d:(landing+steps*run)/2});}
 pharmacyGround={x,z:b.entryZ,half:stairW/2,landing,run,steps,rise,edge:z+edge};
 level.shellEnd=mesh.length;
 // Interior: shelves with individually modelled cartons, two counters and ceiling lamps.
 function obj(name,a,c,actions,description){const o={name,x:x+a,z:z+c,building:b,f:0,actions,description};objects.push(o);roomObjects.push(o);return o;}
 const palette=[C.white,C.mint,C.blue,C.green,C.yellow,C.red,C.grey];
 function shelf(a,c,W,D,back=false){
  // Actual open shelving: full footprint collision, rear divider, shelf boards and inset products.
  const depth=back?.39:.74,baseH=.18;
  solids.push({x:x+a,z:z+c,w:W/2+.025,d:depth/2+.025});
  shapes.push({x:x+a,z:z+c,w:W/2,d:depth/2,color:'#e2e8e0',kind:'shelf'});
  q(a,baseH/2+.044,c,W,baseH,depth,C.green);
  q(a,1.16,c-(back?depth/2-.025:0),W,1.95,.045,C.white);
  for(const s of [-1,1])q(a+s*(W/2-.025),1.16,c,.05,1.95,depth,C.white);
  for(let j=0;j<5;j++){const h=.28+j*.38;q(a,h,c,W-.10,.045,depth-.035,C.white);
   for(const s of (back?[1]:[-1,1]))q(a,h+.004,c+s*(depth/2-.025),W-.10,.035,.018,C.steel);
   for(let i=0;i<Math.floor((W-.16)/.18);i++){const u=a-W/2+.13+i*.18,H=.12+((i+j*3)%4)*.036;
    for(const s of (back?[1]:[-1,1])){const zz=c+s*(back?.055:.155),pdepth=.13,col=palette[(i*3+j+s+8)%palette.length];
     q(u,h+.0225+H/2,zz,.14,H,pdepth,col);
     q(u,h+.0225+H*.32,zz+s*(pdepth/2+.003),.104,.026,.006,C.white);
    }
   }
  }
  q(a,2.135,c,W,.065,depth,C.white);
 }
 for(const a of [-6.55,-3.75,0,3.75,6.55])shelf(a,-4.37,2.35,.36,true);
 for(const a of [-6.10,6.10])for(const c of [-1.05,1.62])shelf(a,c,2.55,.46);
 for(const [lane,a] of [-2.05,2.05].entries()){
  // Counter base, attached plinth, worktop, correctly supported and staff-facing POS.
  q(a,.54,-1.15,2.0,.992,.78,C.white,true);q(a,.13,-1.15,1.90,.16,.70,C.grey);
  q(a,.54,-.75,1.83,.76,.032,C.green);q(a,1.076,-1.15,2.08,.08,.86,C.wood);
  q(a+.42,1.15,-1.25,.26,.066,.23,C.steel);q(a+.42,1.24,-1.25,.065,.12,.065,C.steel);
  q(a+.42,1.39,-1.25,.44,.29,.065,C.black);q(a+.42,1.39,-1.287,.388,.24,.008,C.navy);
  q(a-.45,1.15,-.99,.30,.068,.24,C.black);
  const staff=obj('Касса · рабочее место',a,-2.12,[['Работать в аптеке',-55,45,{energy:-5,food:-4}]],'Рабочее место сотрудника аптеки.');
  staff.lane=lane;staff.yaw=0;b.staffPoints.push(staff);
  const guest=obj('Касса · обслуживание',a,-.15,[['Уточнить наличие товаров',0,3,{mood:1}]],'Спросите сотрудника о наличии товаров.');
  guest.lane=lane;guest.service=lane;guest.yaw=Math.PI;b.visitorPoints.push(guest);
  for(let j=0;j<3;j++){const zz=.85+j*.95;b.queuePoints.push({x:x+a,z:z+zz,f:0,lane,order:j,yaw:Math.PI});
   q(a,.046,zz,.76,.003,.032,C.green);
  }
 }
 obj('Товары для ухода',-4.05,1.6,[['Посмотреть ассортимент',0,3,{mood:1}]],'Витрина товаров повседневного ухода.');obj('Товары для ухода',4.05,1.6,[['Посмотреть ассортимент',0,3,{mood:1}]],'Витрина товаров повседневного ухода.');
 for(const a of [-6,-2,2,6])for(const c of [-3,0,3]){q(a,2.908,c,1.45,.064,.18,C.steel);q(a,2.868,c,1.40,.016,.14,C.white,false,2.2);}
 for(let i=-8;i<=8;i++)q(i,.045,0,.009,.002,d-.25,C.grey);for(let j=-4;j<=4;j++)for(let i=-8;i<8;i++)q(i+.5,.045,j,.991,.002,.009,C.grey);
 level.shellTail=mesh.length;return b;
}
const podorozhnyk=buildPodorozhnyk();

// Three independent takeaway kiosks; use actual world geometry to select free plots.
const shawarmaMenu=[['Класична шаурма',85,54],['Сирна шаурма',105,64],['Шаурма XL',135,80],['Айран',35,12]];
const shawarmaKiosks=[],shawarmaSiteAudit=[];
function findShawarmaSite(zones){
 const W=5.2,D=4.8,overlap=(a,b,p=0)=>Math.abs(a.x-b.x)<a.w+b.w+p&&Math.abs(a.z-b.z)<a.d+b.d+p;
 for(const [i,j] of zones){const cx=roads[i]+22.5,cz=roads[j]+22.5;if(parks.some(p=>Math.abs(p.x-cx)<1&&Math.abs(p.z-cz)<1))continue;
  for(const sign of [1,-1])for(const ox of [12.8,13.2,12.4,13.6])for(const oz of [-6,-7,-5,-4,6,7,8,-8,5]){
   const x=cx+sign*ox,z=cz+oz,body={x,z,w:W/2+.18,d:D/2+.15},porch={x,z:z+D/2+1.25,w:1.12,d:1.25};
   if(shawarmaKiosks.some(b=>Math.hypot(x-b.x,z-b.z)<32))continue;
   if(![body,porch].every(a=>[-1,0,1].every(s=>[-1,0,1].every(t=>groundHeight(a.x+s*(a.w+.15),a.z+t*(a.d+.15))===paveY&&!onRoadForKiosk(a.x+s*a.w,a.z+t*a.d)))))continue;
   if([body,porch].some(a=>buildings.some(b=>overlap(a,{x:b.x,z:b.z,w:b.w/2,d:b.d/2},.52))||streetSolids.some(b=>overlap(a,b,.30))))continue;
   if(buildings.some(b=>overlap(body,{x:b.x,z:b.entryZ+b.front*.9,w:1.4,d:1.5},.4)))continue;
   if(decorAudit.placements.some(p=>!p.road&&overlap(body,p,.28)))continue;
   return {x,z,w:W,d:D};
  }
 }
 return null;
}
function onRoadForKiosk(x,z){return civicRoadAt(x,z)||mainRoadAt(x,z);}
function buildShawarmaKiosk(site,index){
 const {x,z,w,d}=site,hw=w/2,hd=d/2,y=base,front=1,th=.15,mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[],level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const brands=[['Шаурма · Street Grill','STREET GRILL','b05d2b'],['Шаурма · Лаваш','ЛАВАШ','47754b'],['Шаурма · Urban Kebab','URBAN KEBAB','a43e32']],brand=brands[index],accent=rgb(brand[2]);
 const b={id:buildings.length,x,z,w,d,front,type:'cafe',name:brand[0],shawarma:true,levels:1,floors:[level],entryZ:z+hd,staffPoints:[],queuePoints:[],visitorPoints:[]};
 buildings.push(b);colliders.push({x,z,w:hw,d:hd,building:b});rooms.push({name:'Кухня и зона заказов',x,z,w:hw-.08,d:hd-.08,f:0,furniture:[]});
 const actions=shawarmaMenu.map(([name,price,food])=>['Купить '+name,price,8,{food,mood:5}]);
 b.place={x,z:b.entryZ+.9,type:'cafe',name:b.name,front,building:b,actions,description:'Свежая шаурма, открытая кухня и напитки.'};places.push(b.place);
 const C=Object.fromEntries(Object.entries({dark:'24292b',black:'171c1e',white:'f2f1e7',steel:'9aa4a5',steelDark:'667275',tile:'d2d7d3',floor:'9da39f',glass:'a6c6ca',wood:'b48c5b',bread:'d6ad71',meat:'91623e',toast:'62422b',red:'bc4f3d',green:'6c9447',yellow:'edbb52',cream:'e6dfcc'}).map(([k,v])=>[k,rgb(v)]));
 function q(a,h,c,W,H,D,col,solid=false,g=0,wall=false){if(![a,h,c,W,H,D,...col].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Invalid kiosk geometry');box(x+a,y+h,z+c,W,H,D,col,g,mesh);const o={x:x+a,y:y+h,z:z+c,w:W/2,h:H/2,d:D/2,kind:wall?'wall':'detail'};if(solid||wall)level.opaqueBoxes.push(o);if(wall)registerOccludingWall(b,level,o.x,o.y,o.z,W,H,D);if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});}}
 function tube(a,c,lo,hi,r0,r1,col,N=12,g=0){const P=(t,v,R)=>[x+a+Math.cos(t)*R,y+v,z+c+Math.sin(t)*R];for(let i=0;i<N;i++){const t=i*2*Math.PI/N,k=(i+1)*2*Math.PI/N,n=norm([Math.cos((t+k)/2),(r0-r1)/(hi-lo),Math.sin((t+k)/2)]);quad(P(t,lo,r0),P(k,lo,r0),P(k,hi,r1),P(t,hi,r1),n,col,g,mesh);tri([x+a,y+hi,z+c],P(k,hi,r1),P(t,hi,r1),[0,1,0],col,g,mesh);}}
 const cv=document.createElement('canvas');cv.width=480;cv.height=80;const ctx=cv.getContext('2d',{willReadFrequently:true});
 function text(str,a,h,c,W,H,col,side=1,g=.18){ctx.clearRect(0,0,480,80);ctx.font='bold 60px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText(str,240,40,470);const data=ctx.getImageData(0,0,480,80).data,alpha=(i,j)=>data[(j*480+i)*4+3];let L=480,R=-1,T=80,B=-1;for(let j=0;j<80;j++)for(let i=0;i<480;i++)if(alpha(i,j)>140){L=Math.min(L,i);R=Math.max(R,i);T=Math.min(T,j);B=Math.max(B,j);}if(R<=L||B<=T)return;const P=(i,j)=>[x+a+side*((i-L)/(R-L+1)-.5)*W,y+h+(.5-(j-T)/(B-T+2))*H,z+c];for(let j=T;j<=B;j+=2)for(let i=L;i<=R;){if(alpha(i,j)<=140){i++;continue;}let k=i+1;while(k<=R&&alpha(k,j)>140)k++;quad(P(i,j),P(k,j),P(k,j+2),P(i,j+2),[0,0,side],col,g,mesh);i=k;}}
 // Sealed shell with structural window apertures and a centered working entrance.
 q(0,-.10,0,w,.20,d,C.dark);q(0,.022,0,w-.15,.044,d-.15,C.floor);
 q(0,1.4,-hd,w+th,2.8,th,C.tile,true,0,true);
 for(const s of [-1,1])q(s*hw,1.4,0,th,2.8,d-th,C.dark,true,0,true);
 q(0,2.84,0,w+.13,.18,d+.13,C.dark);q(0,2.725,0,w-.15,.05,d-.15,C.white);
 const openings=[[-2.35,-.89],[-.77,.77],[.89,2.35]],wall=(a,k,lo,hi,solid=true)=>{if(k>a&&hi>lo)q((a+k)/2,(lo+hi)/2,hd,k-a,hi-lo,th,C.dark,solid,0,true);};
 let last=-hw-th/2;for(let i=0;i<3;i++){const [a,k]=openings[i];wall(last,a,0,2.8);wall(a,k,2.25,2.8,false);
  if(i===1){const dr=registerDoor(b,level,'x',x,z+hd,1.42,'Вход · '+brand[1],true);dr.panelTop=2.23;dr.panelBottom=.044;q(a+.02,1.14,hd,.04,2.25,.19,accent,true);q(k-.02,1.14,hd,.04,2.25,.19,accent,true);}
  else{wall(a,k,0,.42);emitBuildingWindow(level,'x',1,x,z+hd,y,a,k,.42,2.25,th,.044,C.steelDark,C.dark,C.glass,true);solids.push({x:x+(a+k)/2,z:z+hd,w:(k-a)/2,d:th/2});}last=k;}
 wall(last,hw+th/2,0,2.8);
 // Exterior cladding, soffit, illuminated brand lettering and individual menu panels.
 for(const s of [-1,1]){for(let j=0;j<16;j++)q(s*(hw+.083),.43,-hd+.20+j*.28,.023,.76,.20,C.steelDark);q(s*(hw+.08),2.51,0,.024,.19,d,accent);}
 q(0,2.51,hd+.27,w+.14,.12,.65,C.black);q(0,2.82,hd+.56,w+.20,.57,.15,accent);q(0,3.125,hd+.56,w+.23,.045,.17,C.dark);
 text('ШАУРМА',0,2.92,hd+.646,2.10,.24,C.white,1,.85);text(brand[1],0,2.68,hd+.648,2.65,.125,C.white,1,.5);
 for(const a of [-1.82,1.82]){q(a,2.416,hd+.34,.60,.035,.15,C.white,false,2.2);}
 for(const [a,k] of [[-1.62,0],[1.62,1]]){q(a,1.52,hd+.102,1.05,.92,.018,C.black);q(a,1.88,hd+.116,.96,.12,.014,accent);text(k?'НАПОЇ':'МЕНЮ',a,1.88,hd+.127,.68,.075,C.white);const items=k?[['АЙРАН',35],['ВОДА',25],['XL',135]]:[['КЛАСИКА',85],['СИРНА',105],['XL',135]];for(let i=0;i<items.length;i++){text(items[i][0],a-.14,1.70-i*.19,hd+.127,.55,.065,C.white);text('₴'+items[i][1],a+.34,1.70-i*.19,hd+.129,.22,.066,C.yellow);}}
 for(let i=0;i<10;i++)for(let j=0;j<2;j++)q(-2.4+(i+.5)*.48,-.005,hd+.20+j*.34,.47,.014,.33,rgb((i+j)%2?'a5a6a0':'c0c2bb'));
 level.shellEnd=mesh.length;
 // Kitchen: rear steel bench, sink, extraction hood, vertical rotisserie, panini press and cold cabinet.
 q(-.5,.49,-1.94,3.85,.90,.65,C.steelDark,true);q(-.5,.96,-1.94,3.89,.06,.69,C.steel);
 for(const a of [-1.9,-.6,.7]){q(a,.50,-1.603,1.18,.71,.018,C.steel);q(a,.76,-1.58,.31,.038,.048,C.black);}
 q(1.82,1.08,-1.92,1.19,2.08,.80,C.steelDark,true);q(1.82,1.35,-1.506,1.08,1.42,.025,C.steel);q(1.82,.29,-1.50,1.08,.46,.025,C.dark);q(1.36,1.35,-1.467,.042,.36,.055,C.black);
 // Stainless vertical cooking machine with layered irregular meat geometry.
 q(-1.68,1.00,-1.93,.78,.08,.59,C.steel);q(-1.68,1.69,-2.20,.74,1.31,.13,C.steelDark);
 for(let j=0;j<6;j++)q(-1.68,1.19+j*.19,-2.12,.58,.095,.033,rgb(j%2?'d28b46':'ab5b32'),false,.8);
 tube(-1.68,-1.84,1.05,2.27,.023,.023,C.steel,8);
 for(let j=0;j<19;j++){const h=1.12+j*.054,r=.19+.10*Math.sin(Math.PI*(j+2)/23),c=rgb(['9c603a','b6804b','7e4c30','aa7444'][j%4]);tube(-1.68,-1.84,h,h+.056,r,r*(.94+((j*7)%5)*.022),c,13);}
 q(-1.68,2.40,-1.90,.96,.19,.77,C.steel);q(-1.68,2.58,-2.13,.32,.19,.27,C.steelDark);
 // Sink bowl uses separate bottom and four walls; faucet is physically supported.
 q(-.50,.994,-1.95,.68,.016,.47,C.steelDark);for(const s of [-1,1]){q(-.50+s*.33,1.026,-1.95,.035,.08,.47,C.steel);q(-.50,1.026,-1.95+s*.22,.65,.08,.035,C.steel);}q(-.50,1.20,-2.18,.045,.36,.045,C.steel);q(-.50,1.36,-2.04,.045,.045,.28,C.steel);q(-.50,1.31,-1.92,.045,.11,.045,C.steel);
 q(.63,1.047,-1.90,.72,.13,.47,C.dark);q(.63,1.15,-1.90,.70,.08,.47,C.steelDark);q(.63,1.19,-1.70,.43,.036,.055,C.black);for(let k=0;k<8;k++)q(.63-.28+k*.08,1.197,-1.9,.028,.012,.31,C.dark);
 // Customer counter and protected ingredients; keep right-side staff passage at least 1.2 m.
 q(-1.02,.52,-.17,2.85,.95,.64,C.dark,true);q(-1.02,.55,.163,2.69,.72,.025,accent);q(-1.02,1.035,-.17,2.93,.08,.72,C.wood);
 q(-.12,1.105,-.26,.24,.06,.23,C.steel);q(-.12,1.23,-.26,.07,.19,.07,C.steel);q(-.12,1.37,-.26,.36,.22,.065,C.black);q(-.12,1.37,-.297,.31,.175,.008,C.steelDark);q(.12,1.10,.07,.20,.055,.15,C.black);
 for(let k=0;k<3;k++){const a=-2.00+k*.42;q(a,1.101,-.17,.37,.052,.43,C.steel);q(a,1.138,-.17,.30,.024,.35,[C.green,C.red,C.cream][k]);for(let i=0;i<6;i++)q(a-.12+(i%3)*.11,1.16,-.27+Math.floor(i/3)*.20,.077,.037,.065,[C.green,C.red,C.cream][k]);}
 for(const a of [-2.21,-.94])q(a,1.32,.10,.035,.40,.035,C.steel);q(-1.58,1.51,.10,1.30,.035,.055,C.steel);
 // Glass shield is translucent via the engine's glass pass, not an opaque placeholder.
 quad([x-2.21,y+1.12,z+.10],[x-.94,y+1.12,z+.10],[x-.94,y+1.49,z+.10],[x-2.21,y+1.49,z+.10],[0,0,1],C.glass,.2,glassMesh);
 // Paper wrap, sauce bottles, takeaway bag and wall-mounted kitchen details.
 for(let i=0;i<5;i++)q(.75,1.00+i*.013,-1.70,.28,.012,.26,C.cream);
 for(const [i,col] of [C.red,C.cream,C.yellow].entries()){tube(.04+i*.14,-1.77,.99,1.18,.055,.047,col,10);tube(.04+i*.14,-1.77,1.18,1.23,.029,.014,C.white,8);}
 q(-2.43,1.66,-.97,.09,.38,.44,C.steel);q(-2.37,1.66,-.97,.025,.31,.37,C.white);
 for(const a of [-1.25,1.25])q(a,2.683,0,1.05,.045,.17,C.white,false,2.2);
 for(let i=-2;i<=2;i++)q(i,.046,0,.008,.002,d-.18,C.steelDark);for(let i=-2;i<=2;i++)q(0,.045,i,w-.18,.008,.008,C.steelDark);
 const obj=(name,a,c,actions,description)=>{const o={name,x:x+a,z:z+c,building:b,f:0,actions,description};objects.push(o);roomObjects.push(o);return o;};
 const staff=obj('Рабочее место · шаурма',-1.10,-.99,[['Работать поваром',-70,45,{energy:-6,food:-4}]],'Приготовление и выдача заказов.');staff.yaw=0;b.staffPoints.push(staff);
 const guest=obj('Касса · заказать шаурму',-1.05,.76,actions,'Выберите шаурму или напиток.');guest.yaw=Math.PI;b.visitorPoints.push(guest);
 b.queuePoints.push({x:x-1.05,z:z+1.66,f:0,yaw:Math.PI,order:0},{x:x-1.96,z:z+1.66,f:0,yaw:Math.PI,order:1});
 for(const p of b.queuePoints)q(p.x-x,.047,p.z-z,.65,.004,.035,accent);
 level.shellTail=mesh.length;
 // Direct geometry assertions before any GPU upload. All service anchors must be free.
 for(const p of [...b.staffPoints,...b.visitorPoints,...b.queuePoints])if(solids.some(o=>hitRect(p.x,p.z,o,.22)))throw Error('Kiosk station overlaps a fixture: '+b.name);
 return b;
}
const shawarmaZones=[[[0,0],[1,0],[0,1],[1,1]],[[3,0],[2,0],[2,1],[3,2]],[[0,3],[1,3],[2,3],[1,2],[2,2],[3,3]]];
for(let i=0;i<3;i++){const site=findShawarmaSite(shawarmaZones[i])||findShawarmaSite(shawarmaZones.flat());if(site){const b=buildShawarmaKiosk(site,i);shawarmaKiosks.push(b);shawarmaSiteAudit.push({name:b.name,x:b.x,z:b.z});}}



// Build 208 — 32 individual one-storey homes, four distinct districts.
const privateHouses=[],suburbLots=[],suburbLanes=[],suburbAudit={houses:0,rooms:0,windows:0,doors:0,fixtures:0,packedHouseBytes:0,packedStreetBytes:0};
const packedSuburbStreet=[];
function packSuburbStreet(start=0){
 if(S.length<=start)return;
 const data=new Float32Array(S.length-start);
 for(let i=0;i<data.length;i++)data[i]=S[start+i];
 packedSuburbStreet.push(data);suburbAudit.packedStreetBytes+=data.byteLength;S.length=start;
}
function packHouseFloor(b,f){
 // Complete trim before packing; future GPU preparation must not append to typed arrays.
 modertonInteriorTrim(b,f,(a,c,d,e,n,col)=>e?quad(a,c,d,e,n,col,0,f.mesh):tri(a,c,d,n,col,0,f.mesh),rgb);
 f.mesh=new Float32Array(f.mesh);
 f.packedHouse=true;suburbAudit.packedHouseBytes+=f.mesh.byteLength;
}

function suburbSurface(x,z,w,d,color){box(x,paveY-.12,z,w,.24,d,color);}
for(const a of suburbAreas)suburbSurface(a.x,a.z,a.w,a.d,eastVacantPlots.includes(a)?col.walk:rgb('a9aba4'));
// Low, flat vacant lots within the new blocks. Their surrounding sidewalks
// remain continuous, and no collisions or buildings are added.
const eastFutureSites=[];
for(const [x,z,w,d] of [[112.5,-82,25,4],[157.5,-67.5,25,25],[157.5,-22.5,25,25],[170,22.5,6,25],[170,67.5,6,25]]){
 if(w<10||d<10)continue;
 const area={x,z,w,d};
 if(!eastInfillRoads.some(r=>Math.abs(x-r.x)<(w+r.w)/2&&Math.abs(z-r.z)<(d+r.d)/2)&&!buildings.some(b=>Math.abs(x-b.x)<(w+b.w)/2+1&&Math.abs(z-b.z)<(d+b.d)/2+1)){
  eastFutureSites.push(area);streetDecalQuad(x,z,w,d,rgb('737f70'),paveY+.003);
 }
}
for(const p of suburbRoadRects){roadRect(p.x,p.z,p.w,p.d);suburbLanes.push(p);}
for(const e of suburbEdges){
 const dx=Math.sign(e.X-e.x),dz=Math.sign(e.Z-e.z),len=Math.hypot(e.X-e.x,e.Z-e.z);
 for(let k=11;k<len-10;k+=5)streetDecalQuad(e.x+dx*k,e.z+dz*k,dx?2.5:.11,dx?.11:2.5,col.yellow,roadY+.013);
 for(const side of [-1,1]){const x=(e.x+e.X)/2-dz*side*6.5,z=(e.z+e.Z)/2+dx*side*6.5;
 if(suburbAt(x,z)&&!suburbRoadAt(x,z)&&!mainRoadAt(x,z)&&!civicRoadAt(x,z)&&!buildings.some(b=>Math.abs(x-b.x)<b.w/2+1&&Math.abs(z-b.z)<b.d/2+1))lamp(x,z,dz*side,-dx*side,dx?e.z:e.x,dx?'x':'z');}
}
for(const c of cityCrossings)if(!mainRoadAt(c.x,c.z))drawCityCrossing(c);
function buildPrivateHouse(x,z,index,region){
 const streetStart=S.length;
 const w=9.8,d=9,hw=w/2,hd=d/2,y=base,front=1,mesh=[],glassMesh=[],solids=[],shapes=[],rooms=[],objects=[];
 const level={f:0,y,mesh,glassMesh,solids,shapes,rooms,objects,apartments:[{number:1,side:1}],doors:[],windows:[],opaqueBoxes:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'home',privateHouse:true,name:'Частный дом · '+region+' '+(index+1),levels:1,floors:[level],entryZ:z+hd};
 buildings.push(b);privateHouses.push(b);colliders.push({x,z,w:hw,d:hd,building:b});
 b.place={x,z:b.entryZ+.85,type:'home',name:b.name,front,building:b};places.push(b.place);
 const palette=[['d7c7b1','7b4138','eae0ce'],['a8b7ae','3c5052','f2eee2'],['c39b80','454c54','ebddd1'],['c8c9bf','785846','e9e5dc'],['d3bda2','4f5554','f4e9d7'],['b4a59c','8a4e43','e7d9d2']];
 const [wall,roof,paint]=palette[(index*5+Math.floor(index/8))%palette.length].map(rgb);
 const white=rgb('f0eee4'),dark=rgb('3d4548'),wood=rgb(['ad8a64','a17a53','b6a18a','89694f','c0a27a','9c8068'][index%6]),steel=rgb('9ba5a5'),cloth=rgb(['687e80','8e9276','79738b','b38b74','8794a0','b8ab92'][index%6]),tile=rgb('d3d7d3');
 const themes=[
  ['245b63','c3a178','f4e6d2','e6e4df','b8c7c2'],
  ['a15f46','76553d','fff0db','d9ded9','d5b7a0'],
  ['384d77','ae875a','f2ebdd','ece8e3','b4c0d1'],
  ['466c4c','b79a76','fcf2e0','dedbd4','bac9a9'],
  ['825d78','886344','efe4da','e2e3e1','d2c2d3'],
  ['354c51','c0a686','faf4e7','e4e8e4','c0ccc7']
 ];
 const [upholstery,timber,cream,stone,accent]=themes[index%themes.length].map(rgb);
 const colors={timber,fabric:upholstery,cream,stone,steel,black:dark};
 b.interiorRevision=214;b.interiorStyle=['Морской','Тёплый','Сканди','Зелёный','Лавандовый','Современный'][index%6];
 const furnitureGeometry=[];
 function q(a,h,c,W,H,D,col,solid=false,kind='detail',glow=0){
  if(![a,h,c,W,H,D,...col].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Invalid house geometry');
  box(x+a,y+h,z+c,W,H,D,col,glow,mesh);
  const p={x:x+a,y:y+h,z:z+c,w:W/2,h:H/2,d:D/2,kind};
  level.opaqueBoxes.push(p);
  if(kind==='wall')registerOccludingWall(b,level,p.x,p.y,p.z,W,H,D);
  if(solid){solids.push({x:p.x,z:p.z,w:p.w,d:p.d});shapes.push({...p,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});}
 }
 const wallH=2.75,th=.18;
 function facade(axis,side,openings){
  const length=axis==='x'?w+th:d-th,fixed=side*(axis==='x'?hd:hw);
  function piece(a,c,lo,hi,solid=true){if(c-a<.002||hi-lo<.002)return;const m=(a+c)/2,h=(lo+hi)/2;if(axis==='x')q(m,h,fixed,c-a,hi-lo,th,wall,solid,'wall');else q(fixed,h,m,th,hi-lo,c-a,wall,solid,'wall');}
  let cursor=-length/2;
  for(const o of openings){piece(cursor,o.a,0,wallH);
   if(o.door){piece(o.a,o.b,2.22,wallH,false);const dr=registerDoor(b,level,axis,x,z+fixed,o.b-o.a-.02,'Входная дверь',true);dr.panelTop=2.20;dr.panelBottom=.044;}
   else{
    piece(o.a,o.b,0,.91);piece(o.a,o.b,2.16,wallH,false);
    emitBuildingWindow(level,axis,side,axis==='x'?x:x+fixed,axis==='x'?z+fixed:z,y,o.a,o.b,.91,2.16,th,.055,white,white,rgb('a8ced7'),false);
    solids.push(axis==='x'?{x:x+(o.a+o.b)/2,z:z+fixed,w:(o.b-o.a)/2,d:th/2}:{x:x+fixed,z:z+(o.a+o.b)/2,w:th/2,d:(o.b-o.a)/2});
    suburbAudit.windows++;
   }
   cursor=o.b;
  }
  piece(cursor,length/2,0,wallH);
 }
 const win=(a,b)=>({a,b});
 facade('x',1,[win(-3.65,-2.05),{a:-.84,b:.84,door:true},win(2.05,3.65)]);
 facade('x',-1,[win(-3.65,-2.05),win(2.05,3.65)]);
 for(const s of [-1,1])facade('z',s,[win(-3.05,-1.50),win(1.50,3.05)]);
 q(0,-.105,0,w,.21,d,rgb('8a8880'));
 q(0,.022,0,w-.18,.044,d-.18,wood);
 q(0,2.765,0,w-.16,.10,d-.16,white);
 // Solid gable roof with overhangs, fascia and individual standing seams.
 const e=hw+.36,l=hd+.38,low=2.85,ridge=3.78+(index%3)*.25;
 const P=(a,h,c)=>[x+a,y+h,z+c],normal=norm([ridge-low,e,0]);
 quad(P(-e,low,-l),P(-e,low,l),P(0,ridge,l),P(0,ridge,-l),[-normal[0],normal[1],0],roof,0,mesh);
 quad(P(0,ridge,-l),P(0,ridge,l),P(e,low,l),P(e,low,-l),normal,roof,0,mesh);
 for(const s of [-1,1]){
  tri(P(-hw,wallH,s*hd),P(hw,wallH,s*hd),P(0,ridge,s*hd),[0,0,s],wall,0,mesh);
  q(s*e,low-.035,0,.085,.14,2*l,white);
  q(s*(hw+.23),low-.13,0,.13,.12,2*l,steel);
  q(s*(hw-.22),1.30,s*(hd+.13),.105,2.60,.105,steel);
 }
 for(let j=0;j<=12;j++){const zz=-l+j*2*l/12;for(const s of [-1,1]){
  const A=P(0,ridge+.017,zz),B=P(s*e,low+.017,zz),C=P(s*e,low+.017,zz+.035),D=P(0,ridge+.017,zz+.035);
  quad(A,B,C,D,[s*normal[0],normal[1],0],roof.map(v=>v*.76),0,mesh);
 }}
 q(1.68,3.72,-1.6,.49,1.10,.60,rgb('8e8176'));q(1.68,4.31,-1.6,.65,.12,.75,dark);
 // Entry step, porch and rain canopy.
 q(0,-.025,hd+.52,2.15,.14,1.04,tile);
 q(0,2.35,hd+.46,2.35,.12,1.03,roof);
 for(const s of [-1,1])q(s*.98,1.20,hd+.85,.10,2.28,.10,white);
 q(.99,1.55,hd+.11,.13,.24,.08,dark,false,'detail',.7);
 level.shellEnd=mesh.length;
 // Four real rooms opening into a continuous central hall.
 const inner=1.03,roomX=(inner+hw-.12)/2,roomW=(hw-.12-inner)/2,roomD=hd/2-.07;
 const definitions=[['Гостиная',-1,1],['Кухня',1,1],['Спальня',-1,-1],['Ванная',1,-1]];
 for(const s of [-1,1]){
  q(s*(inner+hw)/2,1.37,0,hw-inner,2.74,.13,paint,true,'wall');
  for(const zc of [-hd/2,hd/2]){
   const half=hd/2,door=.66,seg=half-door;
   for(const k of [-1,1])q(s*inner,1.37,zc+k*(door+seg/2),.13,2.74,seg,paint,true,'wall');
   q(s*inner,2.49,zc,.13,.50,door*2,paint,false,'wall');
   registerDoor(b,level,'z',x+s*inner,z+zc,door*2-.025,'Межкомнатная дверь');
  }
 }
 // Build with the same bevelled models and ceramic bowls as the apartments.
 // Collision uses a single conservative footprint, not each decorative component.
 function furnish(label,a,c,W,D,H,fx=1,fz=0){
  const rightX=fz,rightZ=-fx;
  const point=(u,v,t)=>[x+a+u*rightX+t*fx,y+.048+v,z+c+u*rightZ+t*fz];
  const emit=(A,B,C,E,n,col,g=0)=>E?quad(A,B,C,E,n,col,g,mesh):tri(A,B,C,n,col,g,mesh);
  function p(u,v,t,ww,hh,dd,col,g=0){const P=point(u,v,t);box(P[0],P[1],P[2],fx?dd:ww,hh,fx?ww:dd,col,g,mesh);}
  p.r=(u,v,t,ww,hh,dd,col,R=.03)=>modertonFurnitureShape(point,emit,u,v,t,ww,hh,dd,col,R);
  p.b=(u,v,t,ww,hh,dd,col,R=.04,T=.045)=>modertonFurnitureShape(point,emit,u,v,t,ww,hh,dd,col,R,true,T);
  p.t=(u,v,t,rings,col,N=12,g=0)=>modertonLathe(point,(A,B,C,E,n,color)=>emit(A,B,C,E,n,color,g),u,v,t,rings,col,Math.min(N,12));
  const before=mesh.length;
  // Strongly differentiated upholstery, cabinets, and ceramic fixtures.
  const C=label==='Кухонная плита'||label==='Кухонная мойка'?{...colors,timber:accent,stone:rgb('343d40')}:colors;
  if(!modertonFurnitureModel(label,p,fx?D:W,fx?W:D,H,C,false))throw Error('Missing private house furniture: '+label);
  if(label==='Диван'){
   p.r(0,.52,.16,(fx?D:W)*.43,.12,.25,cream,.025);
   p.r(-.61,.76,-.12,.28,.29,.16,accent,.045);
   p.r(.61,.76,-.12,.28,.29,.16,cream,.045);
  }
  if(label==='Кровать'){
   p.r(0,.59,.38,(fx?D:W)-.15,.065,.64,accent,.025);
   for(let k=-2;k<=2;k++)p(k*.25,.625,.38,.009,.005,.55,cream);
  }
  if(label==='Шкаф'){
   p(0,.92,(fx?W:D)/2+.018,.028,1.64,.015,steel);
  }
  // Check real generated geometry, including handles and model bevels.
  let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity,minY=Infinity;
  for(let i=before;i<mesh.length;i+=10){minX=Math.min(minX,mesh[i]);maxX=Math.max(maxX,mesh[i]);minY=Math.min(minY,mesh[i+1]);minZ=Math.min(minZ,mesh[i+2]);maxZ=Math.max(maxZ,mesh[i+2]);}
  const sx=Math.min(1,W/(maxX-minX)),sz=Math.min(1,D/(maxZ-minZ)),cx=(minX+maxX)/2,cz=(minZ+maxZ)/2;
  for(let i=before;i<mesh.length;i+=10){mesh[i]=x+a+(mesh[i]-cx)*sx;mesh[i+2]=z+c+(mesh[i+2]-cz)*sz;mesh[i+1]+=y+.048-minY;
   const n=norm([mesh[i+3]/sx,mesh[i+4],mesh[i+5]/sz]);mesh[i+3]=n[0];mesh[i+4]=n[1];mesh[i+5]=n[2];}
  furnitureGeometry.push({label,vertices:(mesh.length-before)/10,x:x+a,z:z+c,w:W/2,d:D/2,begin:before,end:mesh.length});
 }
 function validFurniture(r,a,c,W,D){
  const p={x:x+a,z:z+c,w:W/2,d:D/2};
  if(Math.abs(p.x-r.x)+p.w>r.w-.065||Math.abs(p.z-r.z)+p.d>r.d-.065)return false;
  if(solids.some(o=>Math.abs(p.x-o.x)<p.w+o.w+.035&&Math.abs(p.z-o.z)<p.d+o.d+.035))return false;
  return !level.doors.some(o=>{const door=o.axis==='z'?{w:.82,d:o.width/2+.23}:{w:o.width/2+.23,d:.82};return Math.abs(p.x-o.x)<p.w+door.w&&Math.abs(p.z-o.z)<p.d+door.d;});
 }
 function fixture(r,name,a,c,W,D,H,actions,fx,fz=0){
  if(!validFurniture(r,a,c,W,D))throw Error('Invalid private furniture layout: '+name);
  furnish(name==='Ванна'?'Ванна / душ':name,a,c,W,D,H,fx,fz);
  const bound={x:x+a,z:z+c,w:W/2,d:D/2};
  const flatColor=name==='Диван'||name==='Кровать'?upholstery:name==='Ванна'||name==='Раковина'||name==='Унитаз'||name==='Холодильник'?white:timber;
  solids.push(bound);shapes.push({...bound,y:y+H/2,h:H/2,color:'rgb('+flatColor.map(v=>Math.round(v*255)).join(',')+')',kind:'furniture',furnitureLabel:name});
  const m={name,...bound,width:fx?D:W,depth:fx?W:D,h:H,fx,fz,yaw:Math.atan2(fx,fz),room:r};
  r.furniture.push(m);
  const p={name,x:m.x+fx*(m.depth/2+.46),z:m.z+fz*(m.depth/2+.46),building:b,f:0,room:r,actions,fixture:m,description:name+' · частный дом'};
  if(name==='Кровать'){p.x=m.x+W/2+.32;p.z=m.z+.15;}
  objects.push(p);roomObjects.push(p);suburbAudit.fixtures++;return m;
 }
 function extra(r,label,a,c,W,D,H,fx,fz){
  if(!validFurniture(r,a,c,W,D))return false;
  furnish(label,a,c,W,D,H,fx,fz);
  const p={x:x+a,z:z+c,w:W/2,d:D/2};
  solids.push(p);shapes.push({...p,y:y+H/2,h:H/2,color:'#a69882',kind:'furniture'});
  r.furniture.push({name:label,...p,width:fx?D:W,depth:fx?W:D,h:H,fx,fz,yaw:Math.atan2(fx,fz),room:r});
  return true;
 }
 function leaf(A,B,width,col,emit){
  const dx=B[0]-A[0],dz=B[2]-A[2],l=Math.hypot(dx,dz)||1;
  const M=[(A[0]+B[0])/2,(A[1]+B[1])/2+.025,(A[2]+B[2])/2],L=[M[0]-dz/l*width,M[1]-.018,M[2]+dx/l*width],R=[M[0]+dz/l*width,M[1]-.018,M[2]-dx/l*width];
  for(const [p,q] of [[A,L],[L,B],[B,R],[R,A]]){emit(M,p,q,[0,1,0],col);emit(M,q,p,[0,-1,0],col.map(v=>v*.75));}
 }
 function plant(a,c,h=.46){
  const px=x+a,pz=z+c,g=y+.048,p={x:px,z:pz,w:.17,d:.17};
  if(solids.some(o=>Math.abs(p.x-o.x)<p.w+o.w+.14&&Math.abs(p.z-o.z)<p.d+o.d+.14)||level.doors.some(o=>Math.hypot(p.x-o.x,p.z-o.z)<1.1))return;
  const point=(u,v,t)=>[px+u,g+v,pz+t],emit=(A,B,C,D,n,col)=>D?quad(A,B,C,D,n,col,0,mesh):tri(A,B,C,n,col,0,mesh);
  modertonLathe(point,emit,0,0,0,[[0,.10],[.025,.115],[.20,.15],[.23,.15]],rgb(['c6a58e','c5c7bd','9c8270'][index%3]),10);
  modertonLathe(point,emit,0,0,0,[[.229,.132],[.234,.132]],rgb('61503d'),10);
  for(let j=0;j<7;j++){const phase=j*2.39996+index*.19,reach=.15+(j%3)*.055;
   const A=point(0,.23,0),B=point(Math.cos(phase)*reach,.29+h*(.50+(j%3)*.20),Math.sin(phase)*reach);
   leaf(A,B,.055,rgb(['4f7843','67944c','385e3d'][j%3]),(M,P,Q,n,col)=>tri(M,P,Q,n,col,0,mesh));
  }
  solids.push(p);
 }
 function wallArt(a,c,s,h=1.65){
  q(a,h,c,.035,.48,.69,wood);q(a-s*.023,h,c,.014,.414,.618,white);
  q(a-s*.032,h,c,.009,.33,.52,rgb(['829b98','b6a58a','8c9c75'][index%3]));
  for(let j=0;j<3;j++)q(a-s*.039,h-.10+j*.065,c-.12+j*.09,.006,.12,.16,rgb(['d6c7aa','647e72','b3b6a0'][j]));
 }
 function rug(a,c,W,D){q(a,.054,c,W,.01,D,accent);q(a,.061,c,W-.12,.006,D-.12,upholstery);for(const t of [-1,1]){q(a,.065,c+t*(D/2-.085),W-.14,.003,.026,cream);q(a+t*(W/2-.08),.065,c,.025,.003,D-.14,cream);}for(let j=-2;j<=2;j++)q(a,.066,c+j*D/8,W*.45,.003,.018,accent);}
 function flowerVase(a,c,g=.05){
  const point=(u,v,t)=>[x+a+u,y+g+v,z+c+t],emit=(A,B,C,E,n,col)=>E?quad(A,B,C,E,n,col,0,mesh):tri(A,B,C,n,col,0,mesh);
  modertonLathe(point,emit,0,0,0,[[0,.071],[.03,.093],[.12,.105],[.19,.055],[.21,.06]],cream,10);
  for(let k=0;k<5;k++){const angle=k*2.4+index,h=.28+(k%3)*.045,u=Math.cos(angle)*.09,t=Math.sin(angle)*.09;
   const A=point(0,.19,0),B=point(u,h,t);const v=B.map((n,j)=>n-A[j]);const normv=norm(v);const axis=norm(cross(normv,[1,0,0]));const perp=norm(cross(normv,axis));
   for(let j=0;j<5;j++){const P=(a,V)=>V.map((n,l)=>n+.006*(axis[l]*Math.cos(a)+perp[l]*Math.sin(a)));const a=j*Math.PI*2/5,b=(j+1)*Math.PI*2/5;quad(P(a,A),P(b,A),P(b,B),P(a,B),axis,rgb('527f40'),0,mesh);}
   for(let j=0;j<5;j++){const ang=j*Math.PI*2/5;leaf(B,[B[0]+Math.cos(ang)*.055,B[1]+.017,B[2]+Math.sin(ang)*.055],.022,rgb(['d16a8e','f2cf65','efe9dd'][k%3]),(M,P,Q,n,col)=>tri(M,P,Q,n,col,0,mesh));}
  }
 }
 function windowCurtains(s,c){
  // curtains at front/rear windows; leave the glass aperture and entry clear.
  const zz=c>0?hd-.17:-hd+.17,a=s*2.85;
  q(a,2.35,zz,1.92,.045,.045,steel);for(const side of [-1,1])q(a+side*.90,2.35,zz+(c>0?.09:-.09),.055,.055,.18,steel);
  for(const side of [-1,1])for(let j=0;j<5;j++){
   const xx=a+side*(.51+j*.075),depth=.065+(j%2)*.028;
   q(xx,1.56,zz,.084,1.54,depth,upholstery.map(v=>v*(j%2?.88:1.08)));
  }
 }
 for(const [name,s,k] of definitions){
  const c=k*hd/2,r={name,apartment:1,x:x+s*roomX,z:z+c,w:roomW,d:roomD,f:0,furniture:[]};rooms.push(r);
  r.renderStart=mesh.length;
  const wet=name==='Ванная'||name==='Кухня',floorColor=wet?stone:timber.map(v=>v*.97);
  q(s*roomX,.045,c,roomW*2-.04,.006,roomD*2-.06,floorColor);
  // Thin floor seams, not raised geometry or new collisions.
  for(let j=1;j<8;j++){const zz=c-roomD+j*roomD/4;q(s*roomX,.049,zz,roomW*2-.055,.002,.012,floorColor.map(v=>v*.86));}
  if(wet)for(let j=1;j<7;j++){const xx=s*roomX-roomW+j*roomW/3.5;q(xx,.05,c,.012,.002,roomD*2-.06,floorColor.map(v=>v*.86));}
  if(name==='Гостиная'){
   fixture(r,'Диван',-3.0,3.64,2.05,.88,.43,[['Отдохнуть',0,25,{energy:15,mood:5}]],0,-1);
   extra(r,'Телевизор',-3.0,.40,1.46,.48,1.32,0,1);
   rug(-3.0,2.02,1.65,1.54);
   if(extra(r,'Журнальный стол',-4.30,1.75,.54,.70,.44,0,1))flowerVase(-4.30,1.75,.49);
   plant(-4.34,.53,.50);
   windowCurtains(s,c);wallArt(-4.79,3.85,-1,1.65);
  }else if(name==='Кухня'){
   fixture(r,'Кухонная плита',4.28,.79,.72,.82,.87,[['Приготовить еду',20,30,{food:45}]],-1);
   fixture(r,'Кухонная мойка',4.28,2.02,.72,.90,.87,[['Помыть посуду',0,10,{mood:3}]],-1);
   fixture(r,'Холодильник',4.26,3.76,.78,.80,1.83,[['Взять продукты',0,2,{food:5}]],-1);
   for(const zz of [.77,1.58]){q(4.58,2.46,zz,.45,.48,.74,accent);q(4.344,2.46,zz,.025,.43,.69,cream);q(4.321,2.30,zz,.029,.026,.17,steel);}
   q(4.54,2.207,1.175,.36,.026,1.54,white,false,'detail',1.1);
   if(extra(r,'Обеденный стол',2.44,3.68,.76,.78,.755,0,1)){flowerVase(2.44,3.68,.84);extra(r,'Стул',2.44,2.78,.42,.42,.86,0,1);}
  }else if(name==='Спальня'){
   fixture(r,'Кровать',-3.40,-1.25,1.60,2.12,.39,[['Спать до утра',0,-1,{energy:100}]],0,-1);
   fixture(r,'Шкаф',-4.34,-3.55,.62,1.12,1.96,[['Переодеться',0,5,{mood:2}]],1);
   extra(r,'Тумбочка',-2.20,-.48,.44,.43,.55,0,-1);
   windowCurtains(s,c);rug(-2.23,-2.66,.80,1.10);wallArt(-4.79,-3.84,-1);
  }else{
   fixture(r,'Ванна',4.23,-2.29,.83,1.66,.54,[['Принять ванну',0,20,{hygiene:75}]],-1);
   fixture(r,'Раковина',2.68,-.52,.76,.62,.84,[['Умыться',0,5,{hygiene:25}]],0,-1);
   fixture(r,'Унитаз',2.48,-3.76,.46,.70,.82,[['Воспользоваться туалетом',0,4,{hygiene:2}]],0,1);
   q(4.79,1.27,-3.83,.035,.035,.45,steel);q(4.73,1.10,-3.83,.085,.29,.35,upholstery);
   rug(2.73,-2.19,.68,.98);
  }
  q(s*roomX,2.68,c,.68,.044,.39,dark);q(s*roomX,2.65,c,.60,.037,.32,white,false,'detail',1.8);
  r.renderEnd=mesh.length;
 }
 rooms.push({name:'Прихожая',apartment:1,x,z,w:inner-.07,d:hd-.12,f:0,furniture:[]});
 q(0,2.68,1.9,.65,.035,.35,white,false,'detail',1.6);
 q(0,2.68,-1.9,.65,.035,.35,white,false,'detail',1.6);
 rug(0,3.1,1.25,1.05);
 level.shellTail=mesh.length;
 b.furnitureGeometry=furnitureGeometry;
 suburbAudit.interiorVertices=(suburbAudit.interiorVertices||0)+(level.shellTail-level.shellEnd)/10;
 // Fenced plot. Front opening is wider than both existing gate waiting slots.
 const lot={x,z,w:15.4,d:16,house:b};suburbLots.push(lot);
 streetDecalQuad(x,z,lot.w,lot.d,rgb('6d8b5e'),paveY+.012);
 streetDecalQuad(x,z+6.20,3.15,3.65,rgb('c4b8a5'),paveY+.018);
 for(let i=0;i<6;i++)streetDecalQuad(x,z+4.67+i*.57,3.03,.035,rgb('9b9388'),paveY+.020);
 function fence(a,c,W,D){
  box(x+a,paveY+.54,z+c,W,1.08,D,rgb('787b72'));streetSolids.push({x:x+a,z:z+c,w:W/2,d:D/2});
  box(x+a,paveY+1.10,z+c,W+.025,.055,D+.025,rgb('484f4d'));
 }
 for(const s of [-1,1]){fence(s*7.50,0,.13,15.6);fence(s*5.35,7.8,4.30,.13);}
 fence(0,-7.8,15,.13);
 for(const a of [-7.50,-3.19,3.19,7.50]){box(x+a,paveY+.62,z+7.8,.28,1.24,.28,wall);box(x+a,paveY+1.27,z+7.8,.36,.06,.36,white);}
 box(x+3.23,paveY+1.01,z+7.63,.32,.24,.19,dark);box(x+3.23,paveY+1.06,z+7.52,.21,.028,.013,steel);
 // Low garden beds, stepping stones and a small lawn tree outside the main walking aisle.
 for(const s of [-1,1]){
  streetDecalQuad(x+s*5.95,z+3.8,1.38,2.00,rgb('846c51'),paveY+.020);
  for(const a of [-1,1]){box(x+s*5.95+a*.68,paveY+.045,z+3.8,.065,.09,2.06,rgb('a59c8c'));box(x+s*5.95,paveY+.045,z+3.8+a,1.36,.09,.065,rgb('a59c8c'));}
  for(let j=0;j<4;j++)for(let i=0;i<2;i++){
   const xx=x+s*5.95+(i-.5)*.55,zz=z+3.12+j*.45;
   const phase=(j*2+i+index)*2.39996,h=.29+.065*((i+j+index)%3),g=paveY+.024;
   const stem=[xx,g+h,zz],color=rgb(['d97b9a','e6be59','8e85c9','f1e5d5','b85b64'][(i+j+index)%5]);
   parkTube([xx,g,zz],stem,.009,rgb('47733e'),5);
   for(let k=0;k<2;k++){const ang=phase+k*2.7,root=[xx,g+h*(.32+k*.22),zz];leaf(root,[xx+Math.cos(ang)*.11,root[1]+.055,zz+Math.sin(ang)*.11],.026,rgb('598c45'),(A,B,C,n,col)=>tri(A,B,C,n,col));}
   for(let k=0;k<5;k++){const ang=phase+k*Math.PI*2/5;leaf(stem,[xx+Math.cos(ang)*.075,stem[1]+.035,zz+Math.sin(ang)*.075],.029,color,(A,B,C,n,col)=>tri(A,B,C,n,col));}
   parkCylinder(xx,zz,stem[1],stem[1]+.025,.023,.019,rgb('e5b746'),6);

  }
 }
 tree(x-6.03,z-5.82);
 suburbAudit.houses++;suburbAudit.rooms+=rooms.length;suburbAudit.doors+=level.doors.length;
 // Release each large ordinary JS vertex array before constructing the next house.
 packHouseFloor(b,level);mesh.length=0;
 packSuburbStreet(streetStart);
 return b;
}

// Build 230 — reserve one southern block. Retain the two existing house IDs.
const stationBlock=suburbBlocks.find(p=>p.x===67.5&&p.z===112.5);
function reserveStationHomes(){
 const result=[],overlap=(a,b,p=0)=>Math.abs(a.x-b.x)<a.w+b.w+p&&Math.abs(a.z-b.z)<a.d+b.d+p;
 for(const p of eastFutureSites){
  if(p.w<19||p.d<20)continue;
  let best=null;
  for(let u=-p.w/2+8.1;u<=p.w/2-8.1;u+=.5)for(let v=-p.d/2+8.6;v<=p.d/2-8.6;v+=.5){
   const x=p.x+u,z=p.z+v,lot={x,z,w:7.8,d:8.1},approach={x,z:z+9.2,w:1.65,d:1.05};
   if(![lot,approach].every(q=>[-1,0,1].every(i=>[-1,0,1].every(j=>groundHeight(q.x+i*q.w,q.z+j*q.d)===paveY&&cityBounds(q.x+i*q.w,q.z+j*q.d)))))continue;
   if([lot,approach].some(q=>buildings.some(b=>overlap(q,{x:b.x,z:b.z,w:b.w/2,d:b.d/2},.5))||streetSolids.some(b=>overlap(q,b,.35))||decorAudit.placements.some(b=>!b.road&&overlap(q,b,.25))||result.some(b=>overlap(q,b,.5))))continue;
   if(treeRecords.some(t=>overlap(lot,{x:t.x,z:t.z,w:t.R,d:t.R},.1)))continue;
   const score=Math.hypot(u,v);if(!best||score<best.score)best={...lot,score};
  }
  if(best)result.push(best);if(result.length===2)break;
 }
 return result.length===2?result:[];
}
const stationHomeSites=stationBlock?reserveStationHomes():[];
const stationCompact=stationHomeSites.length!==2;
const stationLayout=stationBlock?{blockX:stationBlock.x,blockZ:stationBlock.z,x:stationBlock.x,z:stationBlock.z+(stationCompact?-13:9.4),w:stationCompact?24:26,d:stationCompact?5.0:8.4,front:stationCompact?-1:1,compact:stationCompact,relocated:stationHomeSites.map(p=>({x:p.x,z:p.z}))}:null;
// Compact the preexisting street geometry once before the large suburban loop.
packSuburbStreet();
for(const slot of [-1,1])for(const block of suburbBlocks){
 const region=block.z<-90?'Север':block.z>90?'Юг':block.x<-90?'Запад':'Восток';
 if(block===stationBlock&&stationHomeSites.length===2){const site=stationHomeSites[slot===-1?0:1];buildPrivateHouse(site.x,site.z,privateHouses.length,'Восток · перенесённый квартал');}
 else buildPrivateHouse(block.x+slot*9.2,block.z+(block===stationBlock?8.5:0),privateHouses.length,region+' · '+block.ring+' кольцо');
}

// 210: working suburban services, using the same city systems and existing house IDs.
const suburbShops=[],suburbWalkNodes=[];
const suburbServiceBlocks=[[-157.5,-22.5],[202.5,22.5],[-22.5,-157.5],[22.5,157.5]];
for(const [x,z] of suburbServiceBlocks){
 const block=suburbBlocks.find(p=>p.x===x&&p.z===z);if(!block)continue;
 // Northern strip: preserves both fenced plots and their existing entrance paths.
 const b=grocery(x,z-12.5);b.suburbShop=true;suburbShops.push(b);
}
for(const e of suburbEdges){
 const dx=Math.sign(e.X-e.x),dz=Math.sign(e.Z-e.z),x=(e.x+e.X)/2,z=(e.z+e.Z)/2;
 const mx=x-dz*2.05,mz=z+dx*2.05;
 if(groundHeight(mx,mz)===roadY)manhole(mx,mz);
 const ax=x+dx*5-dz*4.55,az=z+dz*5+dx*4.55;
 if(groundHeight(ax,az)===roadY)drain(ax,az,dx?'x':'z');
}
function suburbPavementClear(x,z,w=.45,d=.45){
 return [-1,0,1].every(i=>[-1,0,1].every(j=>cityBounds(x+i*w,z+j*d)&&groundHeight(x+i*w,z+j*d)===paveY))
 &&!streetSolids.some(o=>Math.abs(x-o.x)<w+o.w+.35&&Math.abs(z-o.z)<d+o.d+.35)
 &&!buildings.some(b=>Math.abs(x-b.x)<w+b.w/2+.4&&Math.abs(z-b.z)<d+b.d/2+.4)
 &&!buildings.some(b=>Math.abs(x-b.x)<w+2&&Math.abs(z-b.entryZ-b.front*2)<d+2);
}
for(const block of suburbBlocks){
 if(block===stationBlock)continue;
 for(const side of [-1,1]){
  // Front sidewalk, away from each home's front gate and the carriageway.
  const x=block.x+side*15,z=block.z+10.4;
  if(suburbPavementClear(x,z)){trashBin(x,z,0);streetSolids.push({x,z,w:.34,d:.36});decorAudit.placements.push({kind:'bins',x,z,w:.34,d:.36,originX:x,originZ:z,rot:0,road:false});}
 }
 for(const dx of [-12,-5,5,12])for(const dz of [11.8,15.2]){
  const x=block.x+dx,z=block.z+dz;if(suburbPavementClear(x,z,.26,.26))suburbWalkNodes.push({x,z});
 }
}
let suburbATMCount=0;
for(const b of suburbShops){
 const block=suburbBlocks.find(p=>p.x===b.x&&Math.abs(p.z-b.z-12.5)<.01);
 if(!block)continue;
 for(const dx of [5,-5,12,-12])if(placeStreetATM(block.x+dx,block.z+12.5,0,1)){suburbATMCount++;break;}
}
Object.assign(suburbAudit,{shops:suburbShops.length,atms:suburbATMCount,walkNodes:suburbWalkNodes.length});

// Build 228 — retail architecture, sculpted furniture and larger destinations.
const centralRetailShops=[],centralRetailAudit={sites:[],skipped:0};
function findCentralRetailSite(){
 const w=4.8,d=4.2,overlap=(a,b,p=0)=>Math.abs(a.x-b.x)<a.w+b.w+p&&Math.abs(a.z-b.z)<a.d+b.d+p,choices=[];
 for(const [i,j] of [[1,1],[2,1],[1,2],[2,2],[1,0],[2,0],[1,3],[2,3],[0,1],[3,2]]){
  const cx=roads[i]+22.5,cz=roads[j]+22.5;
  for(let ax=-14.75;ax<=14.75;ax+=.5)for(let az=-14.5;az<=12;az+=.5){
   const x=cx+ax,z=cz+az,body={x,z,w:w/2+.15,d:d/2+.15},porch={x,z:z+d/2+1.05,w:1.15,d:1.05};
   if(Math.abs(x)>64||Math.abs(z)>64||centralRetailShops.some(b=>dist(b,{x,z})<10))continue;
   if(![body,porch].every(a=>[-1,0,1].every(u=>[-1,0,1].every(v=>groundHeight(a.x+u*(a.w+.2),a.z+v*(a.d+.2))===paveY))))continue;
   if([body,porch].some(a=>buildings.some(b=>overlap(a,{x:b.x,z:b.z,w:b.w/2,d:b.d/2},.55))||streetSolids.some(b=>overlap(a,b,.38))||decorAudit.placements.some(b=>!b.road&&overlap(a,b,.25))))continue;
   if(buildings.some(b=>overlap(body,{x:b.x,z:b.entryZ+b.front*1.2,w:1.5,d:1.5},.45)))continue;
   if(treeRecords.some(t=>overlap(body,{x:t.x,z:t.z,w:t.R,d:t.R},.08))||centralRetailShops.some(b=>overlap(body,b.retailPorch,.4)))continue;
   const core=(i===1||i===2)&&(j===1||j===2),score=(core?120:0)-Math.hypot(x,z)*.5+Math.min(24,...centralRetailShops.map(b=>dist(b,{x,z})))*.55;
   choices.push({x,z,w,d,porch,score});
  }
 }
 return choices.sort((a,b)=>b.score-a.score||a.x-b.x||a.z-b.z)[0]||null;
}
function locateRetail(w,d,near=null,expanded=false){
 const overlap=(a,b,p=0)=>Math.abs(a.x-b.x)<a.w+b.w+p&&Math.abs(a.z-b.z)<a.d+b.d+p;
 const zones=[[1,1],[2,1],[1,2],[2,2],[1,0],[2,0],[1,3],[2,3],[0,1],[3,2],[0,0],[3,0],[0,3],[3,3]].map(([i,j])=>({x:roads[i]+22.5,z:roads[j]+22.5,w:30,d:30}));
 if(expanded)for(const p of eastFutureSites)zones.push(p);
 let best=null;
 for(const zone of zones){
  if(near&&Math.hypot(zone.x-near.x,zone.z-near.z)>32)continue;
  for(let ax=-zone.w/2;ax<=zone.w/2;ax+=.75)for(let az=-zone.d/2;az<=zone.d/2;az+=.75){
   const x=zone.x+ax,z=zone.z+az,body={x,z,w:w/2+.19,d:d/2+.19},porch={x,z:z+d/2+1.15,w:1.3,d:1.15};
   if(near&&Math.hypot(x-near.x,z-near.z)>12)continue;
   if(!expanded&&(Math.abs(x)>76||Math.abs(z)>76))continue;
   if(![body,porch].every(a=>[-1,0,1].every(u=>[-1,0,1].every(v=>cityBounds(a.x+u*(a.w+.2),a.z+v*(a.d+.2))&&groundHeight(a.x+u*(a.w+.2),a.z+v*(a.d+.2))===paveY))))continue;
   if([body,porch].some(a=>buildings.some(b=>overlap(a,{x:b.x,z:b.z,w:b.w/2,d:b.d/2},.55))||streetSolids.some(b=>overlap(a,b,.35))||decorAudit.placements.some(b=>!b.road&&overlap(a,b,.25))))continue;
   if(buildings.some(b=>overlap(body,{x:b.x,z:b.entryZ+b.front*1.2,w:1.5,d:1.5},.45)))continue;
   if(treeRecords.some(t=>overlap(body,{x:t.x,z:t.z,w:t.R,d:t.R},.08))||centralRetailShops.some(b=>overlap(body,b.retailPorch,.40)||overlap(porch,b.retailPorch,.25)))continue;
   const score=-(near?Math.hypot(x-near.x,z-near.z)*2:Math.hypot(x,z)*.75)+Math.min(24,...centralRetailShops.map(b=>dist(b,{x,z})))*.20;
   if(!best||score>best.score)best={x,z,w,d,porch,score};
  }
 }
 return best;
}
function buildCentralRetail(site,index){
 const specs=[
 ['bakery','Пекарня · Теплий хліб','ТЕПЛИЙ ХЛІБ','ПЕКАРНЯ  •  КАВА','9a5632','e5d3b9','b9a78d',[['Круасан',42,15],['Свіжий хліб',36,12],['Кава',49,5]]],
 ['health','Аптека · Зелена лінія','ЗЕЛЕНА ЛІНІЯ','АПТЕКА','287965','e3ebe5','cbd7d1',[['Пластирі',25,0],['Бинт',32,0],['Засоби гігієни',65,0]]],
 ['flowers','Квіти · Flora','FLORA','КВІТИ  •  БУКЕТИ','79516c','e7dcd9','c2b3a3',[['Букет тюльпанів',120,0],['Кімнатна рослина',160,0],['Листівка',24,0]]],
 ['tech','Електроніка · Pixel','PIXEL','ТЕХНІКА  •  АКСЕСУАРИ','365a82','d4dce2','a8b4bb',[['Кабель USB',95,0],['Чохол',145,0],['Навушники',240,0]]],
 ['clothing','Одяг · Forma','FORMA','ОДЯГ  •  СТИЛЬ','645a4b','e5ded1','b5a89a',[['Футболка',180,0],['Кепка',110,0],['Шарф',135,0]]],
 ['books','Книгарня · Літера','ЛІТЕРА','КНИГИ  •  КАНЦЕЛЯРІЯ','435c62','e6dfcd','b5a38b',[['Книга',180,0],['Блокнот',75,0],['Олівець',20,0]]],
 ['homeware','Дім · Misto','MISTO','ДЕКОР  •  ДІМ','8a7359','e8e0d2','bcb9a8',[['Чашка',95,0],['Ваза',180,0],['Подушка',155,0]]]
 ];
 const [kind,name,brand,subtitle,aColor,wColor,fColor,items]=specs[index],{x,z,w,d}=site,hw=w/2,hd=d/2,y=base,th=.16,mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[],level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[]};
 const b={id:buildings.length,x,z,w,d,front:1,type:'shop',name,levels:1,floors:[level],entryZ:z+hd,centralRetail:true,retailKind:kind,retailPorch:site.porch,retailItems:items,revenue:0};
 const accent=rgb(aColor),wallColor=rgb(wColor),floorColor=rgb(fColor),dark=rgb('303b40'),white=rgb('f5f1e7'),wood=rgb('b48f65'),metal=rgb('8b999b'),glass=rgb('b3d3dc'),palette=['c66d49','e1c172','6f9c8b','8799bb','b86f86'].map(rgb);
 function q(a,h,c,W,H,D,col,solid=false,g=0,kind='detail'){
  if(![a,h,c,W,H,D,...col].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Invalid retail geometry');
  box(x+a,y+h,z+c,W,H,D,col,g,mesh);const o={x:x+a,y:y+h,z:z+c,w:W/2,h:H/2,d:D/2,kind};
  if(solid||kind==='wall')level.opaqueBoxes.push(o);if(kind==='wall')registerOccludingWall(b,level,o.x,o.y,o.z,W,H,D);
  if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});}
 }
 const wall=(a,h,c,W,H,D,solid=true)=>q(a,h,c,W,H,D,wallColor,solid,facadeMaterial,'wall');
 // Same bevelled mesh generator used by the furnished apartments and public buildings.
 function rounded(a,h,c,W,H,D,col,r=.055,solid=false,g=0){
  modertonFurnitureShape((u,v,k)=>[x+u,y+v,z+k],(A,B,C,E,n,col)=>E?quad(A,B,C,E,n,col,g,mesh):tri(A,B,C,n,col,g,mesh),a,h,c,W,H,D,col,r);
  if(solid){const o={x:x+a,z:z+c,w:W/2,d:D/2};solids.push(o);shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});level.opaqueBoxes.push({...o,y:y+h,h:H/2,kind:'furniture'});}
 }
 const tint=(c,k)=>c.map(v=>Math.max(0,Math.min(1,v*k)));
 function revolve(a,c,h,rings,col,N=14){for(let j=1;j<rings.length;j++)tube(a,c,h+rings[j-1][0],h+rings[j][0],rings[j-1][1],rings[j][1],col,N,j===rings.length-1);}
 function beam(A,B,r,col,N=8){
  const v=B.map((k,i)=>k-A[i]),len=Math.hypot(...v);if(len<.001)return;
  const axis=v.map(k=>k/len),U=norm(cross(axis,Math.abs(axis[1])>.9?[1,0,0]:[0,1,0])),V=cross(axis,U),P=(p,t)=>[x+p[0]+r*(U[0]*Math.cos(t)+V[0]*Math.sin(t)),y+p[1]+r*(U[1]*Math.cos(t)+V[1]*Math.sin(t)),z+p[2]+r*(U[2]*Math.cos(t)+V[2]*Math.sin(t))];
  for(let i=0;i<N;i++){const t=i*2*Math.PI/N,k=(i+1)*2*Math.PI/N,m=(t+k)/2,n=U.map((u,j)=>u*Math.cos(m)+V[j]*Math.sin(m));quad(P(A,t),P(A,k),P(B,k),P(B,t),n,col,0,mesh);}
 }
 function ellipsoid(a,h,c,R,H,D,col,N=12){
  const P=(t,p)=>[x+a+R*Math.cos(p)*Math.cos(t),y+h+H*Math.sin(p),z+c+D*Math.cos(p)*Math.sin(t)];
  for(let j=0;j<6;j++){const p=-Math.PI/2+j*Math.PI/6,k=p+Math.PI/6;for(let i=0;i<N;i++){const t=i*2*Math.PI/N,u=(i+1)*2*Math.PI/N,m=(t+u)/2,l=(p+k)/2,n=norm([Math.cos(l)*Math.cos(m)/R,Math.sin(l)/H,Math.cos(l)*Math.sin(m)/D]);if(j===0)tri(P(t,p),P(u,k),P(t,k),n,col,0,mesh);else if(j===5)tri(P(t,p),P(u,p),P(u,k),n,col,0,mesh);else quad(P(t,p),P(u,p),P(u,k),P(t,k),n,col,0,mesh);}}
 }
 function glassPanel(a0,c0,a1,c1,lo,hi){const dx=a1-a0,dz=c1-c0,L=Math.hypot(dx,dz);if(!L)return;quad([x+a0,y+lo,z+c0],[x+a1,y+lo,z+c1],[x+a1,y+hi,z+c1],[x+a0,y+hi,z+c0],[dz/L,0,-dx/L],glass,.2,glassMesh);}
 function planter(a,c,h=0,r=.18){revolve(a,c,h,[[0,r*.70],[.06,r*.74],[.30,r],[.33,r*.96]],rgb('b78a6a'));tube(a,c,h+.30,h+.34,r*.90,r*.88,rgb('655044'));for(let i=0;i<7;i++){const t=i*2.39996,dx=Math.cos(t)*r*.70,dz=Math.sin(t)*r*.70;beam([a,h+.31,c],[a+dx,h+.63+(i%3)*.055,c+dz],.011,rgb('507844'));ellipsoid(a+dx,h+.64+(i%3)*.055,c+dz,r*.56,.095,r*.38,rgb(i%2?'719857':'527c4e'),8);}}
 function pendant(a,c){beam([a,2.94,c],[a,2.56,c],.012,dark);revolve(a,c,2.38,[[0,.20],[.035,.22],[.12,.15],[.18,.055]],accent);tube(a,c,2.37,2.39,.17,.17,white,16);}
 function roundTable(a,c,r=.39){tube(a,c,.045,.095,r*.68,r*.58,metal,18);tube(a,c,.09,.72,.045,.035,metal,12);tube(a,c,.72,.78,r,r,wood,24);solids.push({x:x+a,z:z+c,w:r,d:r});}
 function stool(a,c){tube(a,c,.045,.08,.18,.16,metal,14);tube(a,c,.08,.43,.035,.035,metal,10);rounded(a,.46,c,.39,.10,.39,accent,.05,true);}

 function tube(a,c,lo,hi,r0,r1,color,N=8,cap=true){
  const P=(t,v,R)=>[x+a+Math.cos(t)*R,y+v,z+c+Math.sin(t)*R];
  for(let i=0;i<N;i++){const t=i*2*Math.PI/N,k=(i+1)*2*Math.PI/N,n=norm([Math.cos((t+k)/2),(r0-r1)/(hi-lo),Math.sin((t+k)/2)]);quad(P(t,lo,r0),P(k,lo,r0),P(k,hi,r1),P(t,hi,r1),n,color,0,mesh);if(cap)tri([x+a,y+hi,z+c],P(k,hi,r1),P(t,hi,r1),[0,1,0],color,0,mesh);}
 }
 const cv=document.createElement('canvas');cv.width=300;cv.height=48;const ctx=cv.getContext('2d',{willReadFrequently:true});
 function sign(str,h,W,H){
  ctx.clearRect(0,0,300,48);ctx.font='bold 37px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText(str,150,24,288);
  const data=ctx.getImageData(0,0,300,48).data,alpha=(a,j)=>data[(j*300+a)*4+3];let L=300,R=-1,T=48,B=-1;
  for(let j=0;j<48;j++)for(let i=0;i<300;i++)if(alpha(i,j)>140){L=Math.min(L,i);R=Math.max(R,i);T=Math.min(T,j);B=Math.max(B,j);}
  if(R<=L||B<=T)return;const P=(a,j)=>[x+((a-L)/(R-L+1)-.5)*W,y+h+(.5-(j-T)/(B-T+2))*H,z+hd+.204];
  for(let j=T;j<=B;j+=2)for(let i=L;i<=R;){if(alpha(i,j)<=140){i++;continue;}let k=i+1;while(k<=R&&alpha(k,j)>140)k++;quad(P(i,j),P(k,j),P(k,j+2),P(i,j+2),[0,0,1],white,.6,mesh);i=k;}
 }
 q(0,-.1,0,w,.2,d,dark);q(0,.022,0,w-.16,.044,d-.16,floorColor);wall(0,1.5,-hd,w+th,3,th);
 for(const a of [-hw,hw])wall(a,1.5,0,th,3,d-th);
 const openings=[[-hw+.24,-.84],[-.72,.72],[.84,hw-.24]];
 function facade(a,k,lo,hi,solid=true){if(k>a&&hi>lo)wall((a+k)/2,(lo+hi)/2,hd,k-a,hi-lo,th,solid);}
 let last=-hw-th/2;
 for(let i=0;i<3;i++){const [a,k]=openings[i];facade(last,a,0,3);facade(a,k,2.26,3,false);
  if(i===1){const dr=registerDoor(b,level,'x',x,z+hd,1.34,'Вход · '+brand,true);dr.panelTop=2.22;dr.panelBottom=.044;for(const u of [a+.035,k-.035])q(u,1.13,hd,.07,2.26,.20,dark,true);}
  else{facade(a,k,0,.35);emitBuildingWindow(level,'x',1,x,z+hd,y,a,k,.35,2.26,th,.055,dark,accent,glass,true);solids.push({x:x+(a+k)/2,z:z+hd,w:(k-a)/2,d:th/2});}last=k;
 }
 facade(last,hw+th/2,0,3);
 // Layered roof cornice, facade pilasters, recessed sign and individual cladding.
 rounded(0,3.06,0,w+.19,.18,d+.19,dark,.03);
 q(0,3.185,0,w-.05,.075,d-.05,tint(accent,.78));
 rounded(0,2.68,hd+.12,w+.08,.58,.16,accent,.045);
 rounded(0,2.355,hd+.23,w+.12,.11,.55,dark,.025);
 sign(brand,2.79,Math.min(w-.6,brand.length*.26),.23);sign(subtitle,2.52,Math.min(w-.7,subtitle.length*.17),.115);
 for(const a of [-hw+.35,hw-.35]){rounded(a,1.35,hd+.10,.19,2.62,.16,tint(accent,.78),.025);q(a,2.31,hd+.23,.13,.035,.19,white,false,1.5);}
 for(const a of [-hw,hw]){
  q(a,2.68,0,.025,.27,d-.08,accent);
  for(let c=-hd+.24;c<hd-.16;c+=kind==='bakery'?.30:.53)q(a+Math.sign(a)*.084,1.18,c,.025,2.15,.035,tint(wallColor,.80));
 }
 for(let a=-hw+.45;a<hw-.25;a+=.72)q(a,2.30,hd+.25,.28,.028,.11,white,false,1.4);
 if(kind==='bakery'||kind==='flowers'){
  // Individually shaped fabric awning strips with rounded front valance.
  for(let i=0;i<18;i++){const a=-hw+(i+.5)*w/18,col=i%2?tint(accent,1.12):accent;
   const z0=hd+.10,z1=hd+.48,lo=2.29,hi=2.53;quad([x+a-w/36,y+hi,z+z0],[x+a+w/36,y+hi,z+z0],[x+a+w/36,y+lo,z+z1],[x+a-w/36,y+lo,z+z1],[0,.85,.5],col,0,mesh);
   rounded(a,2.25,z1,w/18+.006,.10,.045,col,.014);
  }
 }
 q(0,2.955,0,w-.12,.06,d-.12,white);
 level.shellEnd=mesh.length;level.exteriorGlassEnd=glassMesh.length;
 // Record independent, contiguous furnishing regions without adding fake gameplay rooms.
 level.retailRenderSpans=[];let detailStart=mesh.length;
 function finishDetail(name){if(mesh.length>detailStart){level.retailRenderSpans.push({name,renderStart:detailStart,renderEnd:mesh.length});detailStart=mesh.length;}}
 rooms.push({name:'Торговый зал',x,z,w:hw-.10,d:hd-.10,f:0,furniture:[]});
 for(const a of [-hw*.55,hw*.55]){
  if(kind==='bakery'||kind==='flowers'||kind==='homeware')pendant(a,0);
  else {rounded(a,2.895,0,.98,.065,.25,white,.014,false,1.6);q(a,2.935,0,1.02,.045,.29,metal);}
 }
 for(let i=Math.ceil(-hw+.25);i<hw-.2;i++)q(i,.045,0,.009,.002,d-.18,metal);
 for(let i=Math.ceil(-hd+.25);i<hd-.2;i++)q(0,.045,i,w-.18,.002,.009,metal);
 finishDetail('lighting and floor');
 const counterA=-1.15,displayA=hw-.57;
 // Curved, layered counter with recessed toe kick, separate panels and readable terminal.
 rounded(counterA,.085,-.05,1.59,.08,.49,dark,.025);
 rounded(counterA,.50,-.05,1.75,.78,.58,accent,.12,true);
 rounded(counterA,.94,-.05,1.83,.085,.67,wood,.04);
 for(let i=0;i<12;i++)rounded(counterA-.72+i*.13,.49,.245,.055,.60,.035,tint(accent,1.12),.008);
 rounded(-.69,1.02,-.10,.24,.06,.19,dark,.014);beam([-.69,1.03,-.10],[-.69,1.15,-.13],.025,metal);
 rounded(-.69,1.23,-.13,.32,.22,.052,dark,.012);rounded(-.69,1.23,-.10,.28,.175,.009,rgb('83a7bb'),.003,false,.20);
 rounded(-1.40,1.014,.09,.20,.065,.14,dark,.012);q(-1.40,1.05,.10,.13,.006,.07,glass);
 for(let i=0;i<3;i++)q(-1.44+i*.04,1.052,.145,.02,.008,.018,white);
 for(const a of [-1.91,-.39])rounded(a,.49,-.35,.05,.58,.04,metal,.008);

 // Open shelf geometry, thin backboard and upright supports.
 finishDetail('checkout');
 const backZ=-hd+.37,heights=[.25,.76,1.27,1.78],shelfW=w-.68;
 rounded(0,1.05,backZ-.15,shelfW,2.05,.09,tint(wallColor,.83),.02);
 const bays=Math.max(3,Math.round(shelfW/1.1));
 for(let i=0;i<=bays;i++){const a=-shelfW/2+i*shelfW/bays;for(const c of [backZ-.17,backZ+.17])beam([a,.055,c],[a,2.13,c],.022,metal);}
 solids.push({x,z:z+backZ,w:shelfW/2,d:.23});
 for(const h of heights){rounded(0,h,backZ,shelfW,.065,.42,wood,.018);q(0,h-.012,backZ+.205,shelfW-.06,.025,.012,metal);q(0,h+.025,backZ-.19,shelfW-.08,.009,.02,white,false,.35);}
 rounded(0,2.13,backZ,shelfW,.085,.43,accent,.025);
 finishDetail('shelf frames');
 function product(a,c,h,k){
  const color=palette[k%palette.length];
  if(kind==='bakery'){
   if(k%3===0){ellipsoid(a,h+.09,c,.16,.09,.075,rgb('c99352'));for(const u of [-.07,0,.07])rounded(a+u,h+.168,c,.018,.014,.065,rgb('efcb91'),.004);}
   else if(k%3===1){for(let j=0;j<6;j++){const t=(j-2.5)*.40;ellipsoid(a+Math.sin(t)*.12,h+.06,c+Math.cos(t)*.055,.055,.056,.052,rgb(j%2?'dca465':'b98142'),8);}}
   else{revolve(a,c,h,[[0,.055],[.025,.08],[.10,.10],[.15,.085]],rgb('b77948'));ellipsoid(a,h+.15,c,.074,.045,.074,rgb('e7cda1'),10);}
  }else if(kind==='health'){
   if(k%3===0){revolve(a,c,h,[[0,.045],[.12,.045],[.145,.028],[.17,.028]],rgb('f1f1e8'));tube(a,c,h+.17,h+.195,.035,.035,color,12);tube(a,c,h+.043,h+.10,.046,.046,color,12);}
   else{rounded(a,h+.095,c,.145,.19,.108,white,.009);q(a,h+.095,c+.055,.142,.065,.008,color);q(a,h+.153,c+.056,.085,.014,.008,metal);}
  }else if(kind==='flowers'){
   revolve(a,c,h,[[0,.06],[.04,.075],[.12,.10],[.145,.095]],rgb('a78168'));tube(a,c,h+.138,h+.15,.086,.086,rgb('645348'));
   for(let j=0;j<3;j++){const dx=(j-1)*.041;beam([a,h+.145,c],[a+dx,h+.32,c+(j%2)*.03],.008,rgb('54834b'));ellipsoid(a+dx,h+.27,c,.040,.018,.022,rgb('769450'),8);for(let t=0;t<5;t++)ellipsoid(a+dx+Math.cos(t*1.256)*.025,h+.34,c+Math.sin(t*1.256)*.025,.023,.026,.023,color,8);}
  }else if(kind==='tech'){
   if(k%3===0){rounded(a,h+.09,c,.125,.18,.04,dark,.012);rounded(a,h+.09,c+.021,.108,.154,.008,color,.004,false,.12);q(a,h+.15,c+.027,.035,.006,.006,metal);}
   else if(k%3===1){for(const v of [-1,1])rounded(a+v*.062,h+.052,c,.073,.10,.075,dark,.024);for(let j=0;j<10;j++){const t=j*Math.PI/10,u=(j+1)*Math.PI/10;beam([a+Math.cos(t)*.073,h+.075+Math.sin(t)*.09,c],[a+Math.cos(u)*.073,h+.075+Math.sin(u)*.09,c],.016,metal,6);}}
   else{rounded(a,h+.055,c,.16,.11,.12,white,.025);q(a,h+.065,c+.061,.075,.007,.008,color);}
  }else if(kind==='clothing'){
   for(let j=0;j<3;j++){rounded(a,h+.031+j*.055,c,.24,.064,.19,palette[(k+j)%5],.015);q(a,h+.033+j*.055,c+.093,.18,.006,.008,tint(palette[(k+j)%5],.72));}
  }else if(kind==='books'){
   const H=.18+(k%3)*.025;rounded(a,h+H/2,c,.095,H,.13,color,.008);q(a+.008,h+H/2,c+.067,.070,H*.88,.008,white);q(a,h+H*.72,c+.073,.06,.012,.005,color);
  }else{
   if(k%2){revolve(a,c,h,[[0,.055],[.035,.09],[.13,.10],[.21,.045],[.25,.05]],color);tube(a,c,h+.245,h+.255,.052,.052,tint(color,.62),12);}
   else{revolve(a,c,h,[[0,.05],[.02,.065],[.13,.075]],white);for(let j=0;j<8;j++){const t=j*Math.PI/4,u=(j+1)*Math.PI/4;beam([a+.078+Math.sin(t)*.035,h+.07+Math.cos(t)*.04,c],[a+.078+Math.sin(u)*.035,h+.07+Math.cos(u)*.04,c],.009,color,6);}}
  }
 }
 const shelfCount=Math.max(7,Math.floor((shelfW-.28)/.38));
 // Spatially coherent groups; preserve every visible product and its silhouette.
 for(let first=0;first<shelfCount;first+=4){
  for(let k=first;k<Math.min(shelfCount,first+4);k++)for(let j=0;j<heights.length;j++)product(-shelfW/2+.20+k*(shelfW-.40)/Math.max(1,shelfCount-1),backZ+.025,heights[j]+.0325,k+j);
  finishDetail('products '+first);
 }
 // Separate rounded display bases and fixture geometry for each business.
 rounded(displayA,.10,.25,.60,.11,1.69,dark,.03);
 rounded(displayA,.43,.25,.69,.66,1.85,accent,.11,true);
 rounded(displayA,.83,.25,.76,.07,1.92,wood,.025);
 if(kind==='bakery'){
  for(let k=0;k<4;k++)product(displayA,-.43+k*.43,.865,k+2);
  // Glazed pastry case, inclined front and rounded vertical corner profiles.
  for(const zz of [-.66,1.16]){beam([displayA-.36,.865,zz],[displayA-.30,1.35,zz],.024,metal);beam([displayA-.30,1.35,zz],[displayA+.33,1.50,zz],.024,metal);beam([displayA+.33,.865,zz],[displayA+.33,1.50,zz],.024,metal);}
  glassPanel(displayA-.36,-.66,displayA-.36,1.16,.865,1.34);glassPanel(displayA+.33,-.66,displayA+.33,1.16,.865,1.50);for(const zz of [-.66,1.16])glassPanel(displayA-.33,zz,displayA+.33,zz,.865,1.34);
  quad([x+displayA-.36,y+1.34,z-.66],[x+displayA-.36,y+1.34,z+1.16],[x+displayA+.33,y+1.50,z+1.16],[x+displayA+.33,y+1.50,z-.66],[0,1,0],glass,.2,glassMesh);
  for(const c of [-.66,1.16])beam([displayA-.35,1.34,c],[displayA+.33,1.50,c],.018,metal);
 }else if(kind==='flowers'){
  for(let i=0;i<3;i++)planter(displayA,-.34+i*.56,.865,.16);
 }else if(kind==='tech'){
  for(let k=0;k<4;k++)product(displayA,-.45+k*.43,.865,k+1);
  rounded(displayA,1.27,.25,.065,.56,.85,dark,.016);rounded(displayA-.037,1.27,.25,.012,.48,.76,rgb('5685b0'),.004,false,.25);beam([displayA,.87,.25],[displayA,1.06,.25],.035,metal);
 }else if(kind==='clothing'){
  // Standing garment rack, curved hangers and shaped sleeves.
  for(const zz of [-.55,1.05])beam([displayA,.865,zz],[displayA,2.0,zz],.035,metal);
  beam([displayA,1.98,-.55],[displayA,1.98,1.05],.031,metal);
  for(let i=0;i<5;i++){const zz=-.39+i*.32,col=palette[i];beam([displayA,1.98,zz],[displayA,1.88,zz],.012,metal);beam([displayA-.17,1.77,zz],[displayA,1.88,zz],.012,wood);beam([displayA,1.88,zz],[displayA+.17,1.77,zz],.012,wood);rounded(displayA,1.51,zz,.32,.50,.095,col,.04);rounded(displayA-.185,1.70,zz,.12,.20,.09,col,.028);rounded(displayA+.185,1.70,zz,.12,.20,.09,col,.028);}
 }else if(kind==='health'){
  for(let k=0;k<4;k++)product(displayA,-.43+k*.43,.865,k);
  rounded(displayA,1.45,.25,.065,.41,.41,white,.025);q(displayA-.036,1.45,.25,.012,.32,.10,accent);q(displayA-.036,1.45,.25,.012,.10,.32,accent);
 }else{
  for(let k=0;k<4;k++)product(displayA,-.43+k*.43,.865,k);
  beam([displayA,.87,-.55],[displayA,1.48,-.55],.022,metal);beam([displayA,.87,1.05],[displayA,1.48,1.05],.022,metal);rounded(displayA,1.48,.25,.60,.07,1.72,wood,.02);for(let k=0;k<4;k++)product(displayA,-.43+k*.43,1.515,k+1);
 }
 finishDetail('display furniture');
 // Larger rooms get a separate furnishing zone, compact stores keep a clear passage.
 if(w>=6.0){
  const a=-hw+.66,c=.97;
  if(kind==='bakery'&&w>=7.2&&d>=5.7){roundTable(a,c,.33);stool(a,c-.62);stool(a,c+.62);}
  else if(kind==='clothing'){
   // Display mannequin with sculpted torso, head and stand.
   tube(a,c,.045,.095,.30,.28,metal,18);tube(a,c,.095,.88,.035,.035,metal,12);ellipsoid(a,1.24,c,.23,.36,.13,white,14);ellipsoid(a,1.73,c,.12,.16,.11,white,14);beam([a-.21,1.43,c],[a-.34,1.06,c],.055,white,10);beam([a+.21,1.43,c],[a+.34,1.06,c],.055,white,10);solids.push({x:x+a,z:z+c,w:.34,d:.31});
  }else if(kind==='flowers'){planter(a,c,.045,.25);solids.push({x:x+a,z:z+c,w:.29,d:.29});}
  else{roundTable(a,c,.39);for(let k=0;k<3;k++)product(a+(k-1)*.16,c,.78,k+1);}
 }
 finishDetail('side furniture');
 if(d>=6.0){
  const c=-hd+.99;
  // Low island at back, away from the counter and entry aisle.
  if(kind==='bakery'&&d>=7.0){roundTable(0,c+.60,.34);stool(.60,c+.60);}
  else if(d>=7.4){rounded(0,.47,-1.66,.90,.84,.69,accent,.10,true);rounded(0,.94,-1.66,.99,.075,.77,wood,.025);for(let k=0;k<3;k++)product((k-1)*.25,-1.66,.978,k);}
 }
 if(w>=6.0&&d>=6.0){planter(hw-.42,hd-.45,.045,.17);solids.push({x:x+hw-.42,z:z+hd-.45,w:.19,d:.19});}
 finishDetail('rear furniture');
 const actions=items.map(([n,price,food])=>['Купить '+n,price,6,{food,mood:food?4:2}]);
 function obj(name,a,c,actions,description){const o={name,x:x+a,z:z+c,building:b,f:0,actions,description};objects.push(o);roomObjects.push(o);return o;}
 b.staffPoint=obj('Рабочее место продавца',-1.15,-.91,[],'Касса и обслуживание посетителей.');
 b.checkout=obj('Касса · '+brand,-1.15,.72,actions,'Ассортимент магазина и цены.');
 b.visitorPoints=[b.checkout,obj('Витрина · '+brand,displayA-.93,.25,actions,'Выберите товар.')];
 b.place={x,z:b.entryZ+.9,type:'shop',name:b.name,front:1,building:b,actions,description:subtitle};
 level.shellTail=mesh.length;
 if(level.retailRenderSpans.some(p=>p.renderStart%30||p.renderEnd%30)||level.retailRenderSpans.reduce((n,p)=>n+p.renderEnd-p.renderStart,0)!==level.shellTail-level.shellEnd)throw Error('Invalid retail mesh partition');
 for(const p of [b.staffPoint,...b.visitorPoints])if(solids.some(o=>hitRect(p.x,p.z,o,.22)))throw Error('Retail station overlaps fixture: '+b.name);
 buildings.push(b);places.push(b.place);colliders.push({x,z,w:hw,d:hd,building:b});return b;
}
// Reserve the original v227 sites first, then upgrade each without consuming another shop's plot.
const retailReservations=[];
for(let i=0;i<5;i++){const site=findCentralRetailSite();if(!site){centralRetailAudit.skipped++;continue;}
 const reservation={...site,front:1,entryZ:site.z+site.d/2,retailPorch:site.porch};buildings.push(reservation);centralRetailShops.push(reservation);retailReservations.push({site,index:i,reservation});
}
const retailBuilt=[];
for(const {site,index,reservation} of retailReservations){
 buildings.splice(buildings.indexOf(reservation),1);centralRetailShops.splice(centralRetailShops.indexOf(reservation),1);
 // Prefer proper shop proportions; narrow deep stores fit the dense central side streets.
 const sizes=index===0||index===3||index===4?[[8.4,7.5],[6.8,7.2],[5.0,7.5],[6.8,4.2]]:[[6.8,6.0],[5.0,6.5],[6.0,4.2]];
 const expanded=sizes.map(([w,d])=>()=>locateRetail(w,d,site)).reduce((found,trySite)=>found||trySite(),null)||site;
 // Remove the temporary placeholders from the ID calculation, then restore their position.
 const temporary=buildings.filter(b=>!b.floors);for(const b of temporary)buildings.splice(buildings.indexOf(b),1);
 const b=buildCentralRetail(expanded,index);retailBuilt.push(b);buildings.push(...temporary);centralRetailShops.push(b);
 centralRetailAudit.sites.push({name:b.name,x:b.x,z:b.z,w:b.w,d:b.d});
}
// Distinct full-size destinations, not additional miniature kiosks.
// Prefer the old centre, then use the neighbouring eastern development plots if it is full.
for(let i=5;i<7;i++){
 let site=null;for(const [w,d] of [[9.2,8.0],[7.5,6.8],[5.2,8.0]]){site=locateRetail(w,d);if(site)break;}
 if(!site)for(const [w,d] of [[10,9],[8,7]]){site=locateRetail(w,d,null,true);if(site)break;}
 if(site){const b=buildCentralRetail(site,i);centralRetailShops.push(b);centralRetailAudit.sites.push({name:b.name,x:b.x,z:b.z,w:b.w,d:b.d});}else centralRetailAudit.skipped++;
}
function orientStationNorthSouth(b,level,audit,layout,streetStart,solidStart,lampStart){
 const {blockX,blockZ,compact}=layout,scale=compact?.46:1,shift=compact?-9.1:0;
 const tx=z=>blockX+z-blockZ,tz=x=>blockZ+shift-(x-blockX)*scale;
 const rotateMesh=(data,start=0)=>{for(let i=start;i<data.length;i+=10){const x=data[i],z=data[i+2],nx=data[i+3],ny=data[i+4],nz=data[i+5],L=Math.hypot(nz,ny,nx/scale)||1;data[i]=tx(z);data[i+2]=tz(x);data[i+3]=nz/L;data[i+4]=ny/L;data[i+5]=-nx/scale/L;}};
 const visited=new Set();
 const point=o=>{if(!o||visited.has(o))return;visited.add(o);const x=o.x,z=o.z;o.x=tx(z);o.z=tz(x);if(Number.isFinite(o.w)&&Number.isFinite(o.d)){const w=o.w;o.w=o.d;o.d=w*scale;}};
 const oldEntry=b.entryZ,oldCenterX=b.x;
 rotateMesh(level.mesh);rotateMesh(level.glassMesh);rotateMesh(S,streetStart);
 for(const o of [b,b.place,...level.solids,...level.shapes,...level.opaqueBoxes,...level.rooms,...level.objects,...(b.ticketStaffPoints||[]).flatMap(p=>[p,p.approach,p.customer]),...colliders.filter(c=>c.building===b),...streetSolids.slice(solidStart),...audit.tracks,...audit.platforms,...audit.fences,...audit.walkways])point(o);
 for(const d of level.doors){point(d);d.axis='z';d.width*=scale;}
 for(const w of level.windows){point(w);w.axis='z';w.width*=scale;}
 for(const wall of b.occludingWalls||[]){const {axis,center,minU,maxU}=wall;if(axis===0){wall.axis=2;wall.center=tz(center);wall.minU=tx(minU);wall.maxU=tx(maxU);wall.depth*=scale;}else{wall.axis=0;wall.center=tx(center);wall.minU=tz(maxU);wall.maxU=tz(minU);}}
 for(const l of lampRecords.slice(lampStart)){const hx=l.headX,hz=l.headZ;point(l);l.headX=tx(hz);l.headZ=tz(hx);}
 for(const p of b.ticketStaffPoints||[]){p.fx=layout.front;p.fz=0;}
 b.entryAxis='x';b.entryX=tx(oldEntry);b.entryZ=tz(oldCenterX);b.place.x=b.entryX+b.front*1.95;b.place.z=b.entryZ;audit.vertical=true;
}
function buildRailStation(layout){
 const {x,z,w,d,front,blockX,blockZ,compact}=layout,hw=w/2,hd=d/2,y=base,th=.19,mesh=[],glassMesh=[],solids=[],shapes=[],objects=[],rooms=[],level={f:0,y,mesh,glassMesh,solids,shapes,objects,rooms,doors:[],windows:[],opaqueBoxes:[],apartments:[],workstations:[],retailRenderSpans:[]};
 const b={id:buildings.length,x,z,w,d,front,type:'station',station:true,name:'Залізничний вокзал · Джонсон-Південний',levels:1,floors:[level],entryZ:z+front*hd};
 const C=Object.fromEntries(Object.entries({stone:'d9d4c9',plinth:'53616a',cream:'f4f0e7',roof:'30434e',dark:'20343e',glass:'a4cbd4',metal:'87989d',blue:'254f69',gold:'d7ab62',floor:'b8b6ac',tile:'e1ddd1',wood:'b18d66',cloth:'346478',green:'63806a',white:'fff7dc',steel:'aab3b7',rail:'70665c',gravel:'8d8980',sleeper:'a4a39c',yellow:'ddbc60'}).map(([k,v])=>[k,rgb(v)]));
 const P=(a,h,c)=>[x+a,y+h,z+front*c];
 const bronze=rgb('a68b5d'),granite=rgb('8c989b'),ivory=rgb('e8e2d5'),navy=rgb('294352'),rubber=rgb('303b3e');
 function q(a,h,c,W,H,D,col,solid=false,g=0,kind='detail'){
  if(![a,h,c,W,H,D,...col].every(Number.isFinite)||Math.min(W,H,D)<=0)throw Error('Invalid station geometry');
  box(x+a,y+h,z+front*c,W,H,D,col,g,mesh);
  const o={x:x+a,y:y+h,z:z+front*c,w:W/2,h:H/2,d:D/2,kind};
  if(solid||kind==='wall')level.opaqueBoxes.push(o);
  if(kind==='wall')registerOccludingWall(b,level,o.x,o.y,o.z,W,H,D);
  if(solid){solids.push({x:o.x,z:o.z,w:o.w,d:o.d});shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});}
 }
 const wall=(a,h,c,W,H,D,solid=true)=>q(a,h,c,W,H,D,C.stone,solid,facadeMaterial,'wall');
 function rounded(a,h,c,W,H,D,col,r=.04,solid=false,g=0){
  // The shape helper expects a proper orientation; only the placement is reflected.
  const zz=z+front*c;
  modertonFurnitureShape((u,v,k)=>[x+a+u,y+h+v,zz+k],(A,B,D,E,n,col)=>E?quad(A,B,D,E,n,col,g,mesh):tri(A,B,D,n,col,g,mesh),0,0,0,W,H,D,col,r);
  if(solid){const o={x:x+a,z:zz,w:W/2,d:D/2};solids.push(o);shapes.push({...o,color:'rgb('+col.map(v=>Math.round(v*255)).join(',')+')'});level.opaqueBoxes.push({...o,y:y+h,h:H/2,kind:'furniture'});}
 }
 function cylinder(a,c,lo,hi,r0,r1,col,N=12,g=0){
  const zz=z+front*c,T=(r,h,t)=>[x+a+r*Math.cos(t),y+h,zz+r*Math.sin(t)];
  for(let i=0;i<N;i++){let t=i*2*Math.PI/N,k=(i+1)*2*Math.PI/N,m=(t+k)/2;quad(T(r0,lo,t),T(r0,lo,k),T(r1,hi,k),T(r1,hi,t),norm([Math.cos(m),(r0-r1)/(hi-lo),Math.sin(m)]),col,g,mesh);tri([x+a,y+hi,zz],T(r1,hi,k),T(r1,hi,t),[0,1,0],col,g,mesh);}
 }
 // Shared geometry kit for contoured upholstery and bent metal frames.
 const modelAudit={tubes:0,contours:0};
 function tube(points,radius,col,N=10,out=mesh,glow=0){
  const pts=points.map(p=>P(...p)),rings=[];
  for(let i=0;i<pts.length;i++){
   const a=pts[Math.max(0,i-1)],b=pts[Math.min(pts.length-1,i+1)],v=norm(b.map((x,k)=>x-a[k])),axis=Math.abs(v[1])>.9?[1,0,0]:[0,1,0];
   const U=norm([v[1]*axis[2]-v[2]*axis[1],v[2]*axis[0]-v[0]*axis[2],v[0]*axis[1]-v[1]*axis[0]]);
   const V=[v[1]*U[2]-v[2]*U[1],v[2]*U[0]-v[0]*U[2],v[0]*U[1]-v[1]*U[0]];
   rings.push(Array.from({length:N},(_,j)=>{const t=j*2*Math.PI/N,n=U.map((u,k)=>u*Math.cos(t)+V[k]*Math.sin(t));return {p:pts[i].map((x,k)=>x+n[k]*radius),n};}));
  }
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<N;j++){
   const k=(j+1)%N,A=rings[i][j],B=rings[i][k],D=rings[i+1][k],E=rings[i+1][j];
   quad(A.p,B.p,D.p,E.p,norm(A.n.map((x,k)=>x+B.n[k]+D.n[k]+E.n[k])),col,glow,out);
  }
  modelAudit.tubes++;
 }
 function cushion(a,c,face,rows,col){
  const N=16,rings=rows.map(([h,ww,dd,offset])=>Array.from({length:N},(_,j)=>{
   const t=j*Math.PI*2/N,f=v=>Math.sign(v)*Math.pow(Math.abs(v),.42);
   return P(a+ww*f(Math.cos(t)),h,c+face*(offset+dd*f(Math.sin(t))));
  }));
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<N;j++){
   const k=(j+1)%N,t=(j+.5)*Math.PI*2/N;
   quad(rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j],norm([Math.cos(t),0,front*face*Math.sin(t)]),col,0,mesh);
  }
  for(const [idx,ny] of [[0,-1],[rows.length-1,1]]){const row=rows[idx],center=P(a,row[0],c+face*row[3]);for(let j=0;j<N;j++)tri(center,rings[idx][j],rings[idx][(j+1)%N],[0,ny,0],col,0,mesh);}
  modelAudit.contours++;
 }
 const cv=document.createElement('canvas');cv.width=512;cv.height=64;const ctx=cv.getContext('2d',{willReadFrequently:true});
 function lettering(str,a,h,c,W,H,col,side=1,axis='z',out=mesh){
  ctx.clearRect(0,0,512,64);ctx.font='bold 48px Arial,sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='white';ctx.fillText(str,256,32,500);
  const data=ctx.getImageData(0,0,512,64).data,alpha=(i,j)=>data[(j*512+i)*4+3];let L=512,R=-1,T=64,B=-1;
  for(let j=0;j<64;j++)for(let i=0;i<512;i++)if(alpha(i,j)>140){L=Math.min(L,i);R=Math.max(R,i);T=Math.min(T,j);B=Math.max(B,j);}
  if(R<=L||B<=T)return;
  const K=(i,j)=>{const u=((i-L)/(R-L+1)-.5)*W,v=h+(.5-(j-T)/(B-T+2))*H;return axis==='x'?P(a,v,c-front*side*u):P(a+front*side*u,v,c);};
  for(let j=T;j<=B;j+=2)for(let i=L;i<=R;){if(alpha(i,j)<=140){i++;continue;}let k=i+1;while(k<=R&&alpha(k,j)>140)k++;quad(K(i,j),K(k,j),K(k,j+2),K(i,j+2),axis==='x'?[side,0,0]:[0,0,front*side],col,.4,out);i=k;}
 }
 function clockFace(a,h,c,side){
  const T=(r,t)=>P(a+r*Math.cos(t),h+r*Math.sin(t),c);
  for(let i=0;i<32;i++){const t=i*Math.PI/16,k=(i+1)*Math.PI/16;tri(P(a,h,c),T(.49,t),T(.49,k),[0,0,side*front],C.cream,0,mesh);quad(T(.49,t),T(.55,t),T(.55,k),T(.49,k),[0,0,side*front],C.dark,0,mesh);}
  for(let i=0;i<12;i++){let t=i*Math.PI/6;const R0=.39,R1=.46,n=.018;const F=(r,u)=>P(a+r*Math.cos(t)-u*Math.sin(t),h+r*Math.sin(t)+u*Math.cos(t),c+side*.003);quad(F(R0,-n),F(R1,-n),F(R1,n),F(R0,n),[0,0,side*front],C.dark,0,mesh);}
  for(const [t,R,W] of [[Math.PI*.67,.27,.026],[Math.PI*.12,.39,.017]]){const F=(r,u)=>P(a+r*Math.cos(t)-u*Math.sin(t),h+r*Math.sin(t)+u*Math.cos(t),c+side*.006);quad(F(-.035,-W),F(R,-W),F(R,W),F(-.035,W),[0,0,side*front],C.blue,0,mesh);}
 }
 // Solid envelope, matching openings and structural pillars. Both station faces
 // are accessible: city entrance on one side, platform exit on the other.
 q(0,-.105,0,w,.21,d,C.plinth);q(0,.021,0,w-.12,.042,d-.12,C.floor);
 const H=4.75,openings=[[-hw+.55,-hw+3.75],[-hw+4.3,-hw+7.5],[-2.1,2.1],[hw-7.5,hw-4.3],[hw-3.75,hw-.55]].filter(o=>o[1]-o[0]>.4).sort((a,b)=>a[0]-b[0]);
 for(const side of [1,-1]){
  const cz=side*hd,face=(a,k,lo,hi,solid=true)=>{if(k-a>.001&&hi-lo>.001)wall((a+k)/2,(lo+hi)/2,cz,k-a,hi-lo,th,solid);};
  let last=-hw-th/2;
  for(const [a,k] of openings){
   face(last,a,0,H);face(a,k,3.28,H,false);
   if(a===-2.1){const width=k-a-.22,dr=registerDoor(b,level,'x',x,z+front*cz,width,side===1?'Вход · Вокзал':'Выход · Платформы',true);dr.panelTop=2.64;dr.panelBottom=.044;for(const u of [a+.055,k-.055])q(u,1.34,cz,.11,2.68,.23,C.dark,true);q(0,2.72,cz,k-a,.08,.24,C.dark);emitBuildingWindow(level,'x',front*side,x,z+front*cz,y,a,k,2.77,3.28,th,.05,C.dark,C.plinth,C.glass,true);}
   else{face(a,k,0,.57);emitBuildingWindow(level,'x',front*side,x,z+front*cz,y,a,k,.57,3.28,th,.07,C.dark,C.plinth,C.glass,true);solids.push({x:x+(a+k)/2,z:z+front*cz,w:(k-a)/2,d:th/2});}
   last=k;
  }
  face(last,hw+th/2,0,H);
  q(0,4.58,cz+side*.115,w+.12,.25,.21,C.cream);q(0,3.40,cz+side*.115,w+.12,.12,.18,C.plinth);
  for(const a of [-hw+.24,-hw+4.03,-3.05,3.05,hw-4.03,hw-.24]){
   q(a,.21,cz+side*.12,.40,.42,.22,C.plinth);q(a,2.35,cz+side*.11,.29,3.86,.18,C.cream);q(a,4.34,cz+side*.12,.43,.19,.22,C.plinth);
  }
 }
 for(const s of [-1,1])wall(s*hw,H/2,0,th,H,d-th);
 // End elevations: layered masonry panels, dark granite base, bronze horizontal joints.
 for(const side of [-1,1]){
  q(side*(hw+.13),.40,0,.09,.80,d+.05,granite);
  q(side*(hw+.13),3.42,0,.095,.14,d+.05,bronze);
  q(side*(hw+.13),4.49,0,.10,.29,d+.08,C.cream);
  for(let c=-hd+.42;c<hd-.32;c+=.80){
   q(side*(hw+.13),2.08,c,.075,2.40,.035,C.plinth);
   q(side*(hw+.14),3.23,c,.10,.08,.58,ivory);
  }
  for(const c of [-hd+.24,hd-.24])q(side*(hw+.18),2.58,c,.14,3.46,.25,C.cream);
 }
 // Limestone panel joints and dark stone plinth below window sills.
 for(const side of [-1,1]){
  for(const sign of [-1,1]){
   const W=hw-2.22,a=sign*(hw+2.22)/2;
   q(a,.24,side*(hd+.13),W,.44,.09,granite);
   q(a,.49,side*(hd+.13),W,.065,.12,bronze);
   for(let u=2.55;u<hw-.15;u+=.85)q(sign*u,.24,side*(hd+.181),.018,.40,.008,C.plinth);
  }
 }
 // Tall main nave, two flat-roofed wings, real open vaulted interior.
 const arW=compact?7.8:9.2,arR=arW/2,roofBase=H+.05,rise=1.75;
 const wingW=hw-arR+.12;
 for(const side of [-1,1]){
  q(side*(arR+wingW/2-.06),H+.045,0,wingW,.14,d+.24,C.roof);
  q(side*(arR+wingW/2-.06),H-.07,0,wingW,.085,d-.12,C.cream);
 }
 const arch=(t,c,inner=false)=>P(arR*Math.cos(t),roofBase+rise*Math.sin(t)-(inner?.09:0),c);
 for(let i=0;i<32;i++){
  const t=i*Math.PI/32,k=(i+1)*Math.PI/32,m=(t+k)/2,n=norm([Math.cos(m)/arR,Math.sin(m)/rise,0]);
  const skylight=i>=11&&i<21;
  if(skylight){
   // Actual transparent glazing instead of opaque blue-painted roof.
   quad(arch(t,-hd-.14),arch(k,-hd-.14),arch(k,hd+.14),arch(t,hd+.14),n,C.glass,.08,glassMesh);
  }else{
   quad(arch(t,-hd-.14),arch(k,-hd-.14),arch(k,hd+.14),arch(t,hd+.14),n,C.roof,0,mesh);
   quad(arch(t,-hd,true),arch(t,hd,true),arch(k,hd,true),arch(k,-hd,true),n.map(v=>-v),C.cream,0,mesh);
  }
  for(const side of [-1,1])tri(P(0,roofBase-.01,side*hd),arch(t,side*hd),arch(k,side*hd),[0,0,front*side],C.stone,0,mesh);
 }
 // Raised ribs along vault and transverse steel frames.
 for(let i=0;i<=32;i+=4){const t=i*Math.PI/32;const a=arR*Math.cos(t),h=roofBase+rise*Math.sin(t);q(a,h+.02,0,.07,.08,d+.31,C.steel);}
 for(const c of [-hd*.66,-hd*.33,0,hd*.33,hd*.66]){
  for(let i=11;i<21;i++){const t=i*Math.PI/32,k=(i+1)*Math.PI/32,A=arch(t,c),B=arch(k,c),u=.032;
   quad([A[0],A[1]+.02,A[2]-u],[B[0],B[1]+.02,B[2]-u],[B[0],B[1]+.02,B[2]+u],[A[0],A[1]+.02,A[2]+u],[0,1,0],C.steel,0,mesh);}
 }
 for(const c of [-hd*.76,0,hd*.76]){
  for(let i=0;i<24;i++){
   const t=i*Math.PI/24,k=(i+1)*Math.PI/24,A=arch(t,c,true),B=arch(k,c,true),u=.065;
   quad([A[0],A[1]-.14,A[2]-u],[B[0],B[1]-.14,B[2]-u],[B[0],B[1]-.14,B[2]+u],[A[0],A[1]-.14,A[2]+u],[0,-1,0],C.dark,0,mesh);
   quad([A[0],A[1],A[2]-u],[B[0],B[1],B[2]-u],[B[0],B[1]-.14,B[2]-u],[A[0],A[1]-.14,A[2]-u],[0,0,-1],C.metal,0,mesh);
   quad([A[0],A[1]-.14,A[2]+u],[B[0],B[1]-.14,B[2]+u],[B[0],B[1],B[2]+u],[A[0],A[1],A[2]+u],[0,0,1],C.metal,0,mesh);
  }
 }
 // Prominent stone entrance portal, large station name and clock.
 for(const side of [-1,1]){
  const c=side*(hd+.16);
  for(const a of [-2.52,2.52]){
   q(a,2.30,c,.48,4.60,.52,C.plinth);q(a,.24,c,.65,.48,.64,C.dark);q(a,4.42,c,.65,.25,.66,C.cream);
  }
  q(0,3.78,c,5.65,.68,.42,C.blue);
  lettering(side===1?'ДЖОНСОН-ПІВДЕННИЙ':'ВИХІД ДО ПЛАТФОРМ',0,3.83,side*(hd+.385),5.18,.30,C.white,side);
  lettering(side===1?'ЗАЛІЗНИЧНИЙ ВОКЗАЛ':'ПЛАТФОРМИ  1  •  2',0,3.57,side*(hd+.386),3.65,.13,C.gold,side);
  clockFace(0,5.30,side*(hd+.025),side);
  // Deep entrance canopy with fascia, soffit panels and structural brackets.
  q(0,2.99,side*(hd+.60),5.6,.16,1.12,C.dark);
  q(0,2.91,side*(hd+1.14),5.62,.13,.09,bronze);
  q(0,2.905,side*(hd+.58),5.26,.035,.94,ivory);
  for(const a of [-2.40,2.40]){
   q(a,3.07,side*(hd+.58),.12,.12,1.12,C.steel);
   const A=P(a,3.04,side*(hd+.99)),B=P(a,3.62,side*(hd+.24));
   for(let i=0;i<7;i++){const t=(i+.5)/7;q(a,3.04+t*.58,side*(hd+.99-t*.75),.08,.11,.13,C.steel);}
  }
  for(const a of [-1.85,0,1.85]){
   rounded(a,2.867,side*(hd+.60),1.04,.065,.35,C.dark,.02);
   q(a,2.825,side*(hd+.60),.93,.026,.25,C.white,false,1.8);
  }
 }
 level.shellEnd=mesh.length;level.exteriorGlassEnd=glassMesh.length;
 let detailStart=mesh.length;
 function section(name){if(mesh.length>detailStart){level.retailRenderSpans.push({name,renderStart:detailStart,renderEnd:mesh.length});detailStart=mesh.length;}}
 rooms.push({name:'Зал ожидания',x,z,w:hw-.12,d:hd-.12,f:0,furniture:[]});
 // Terrazzo, stone perimeter bands, central route and architectural interior lighting.
 const inlay=rgb('8c9da0'),lineCol=rgb('38515a');
 q(0,.0435,0,3.9,.003,d-.16,rgb('d6ded9'));
 for(const a of [-2.03,2.03])q(a,.046,0,.075,.003,d-.16,lineCol);
 for(const c of [-hd+.24,hd-.24])q(0,.0455,c,w-.20,.003,.32,inlay);
 for(let a=Math.ceil(-hw+.40);a<hw-.32;a++)if(Math.abs(a)>2.1)q(a,.0465,0,.012,.002,d-.20,C.plinth);
 for(let c=Math.ceil(-hd+.35);c<hd-.28;c++)for(const side of [-1,1])q(side*(hw+2.12)/2,.048,c,hw-2.12,.002,.014,C.plinth);
 for(const side of [-1,1]){
  const c=side*(hd-.12);
  for(const sign of [-1,1])q(sign*(hw+2.13)/2,.18,c,hw-2.13,.26,.14,C.plinth);
  // Break skirting at the two real doorways.
  // Perimeter cornice and concealed warm line light.
  q(0,4.41,c,w-.18,.18,.22,C.cream);
  q(0,4.29,c,w-.22,.038,.13,C.white,false,1.6);
  for(const a of [-hw+.33,-hw+4.0, -3.08,3.08,hw-4.0,hw-.33]){
   q(a,2.35,c,.25,3.94,.19,C.cream);q(a,.30,c,.35,.46,.24,C.plinth);
  }
 }
 // Three layered pendant rings in the high central volume.
 for(const c of [-hd*.50,0,hd*.50]){
  q(0,5.76,c,.045,1.42,.045,C.metal);
  const R=compact?.60:.82;
  for(let i=0;i<20;i++){
   const t=i*Math.PI/10,k=(i+1)*Math.PI/10,F=(r,h,a)=>P(r*Math.cos(a),h,c+r*Math.sin(a));
   quad(F(R,5.04,t),F(R,5.04,k),F(R-.12,5.04,k),F(R-.12,5.04,t),[0,-1,0],C.white,2.0,mesh);
   quad(F(R,5.04,t),F(R,5.12,t),F(R,5.12,k),F(R,5.04,k),norm([Math.cos((t+k)/2),0,front*Math.sin((t+k)/2)]),C.dark,0,mesh);
  }
 }
 for(const side of [-1,1])for(let a=arR+1.2;a<hw-.8;a+=2.8){
  const c=0;q(side*a,H-.23,c,.05,.32,.05,C.metal);rounded(side*a,H-.43,c,1.55,.09,compact?.62:1.02,C.dark,.04);q(side*a,H-.49,c,1.39,.035,compact?.51:.89,C.white,false,1.75);
 }
 // Architectural end-wall cladding and illuminated passenger wayfinding.
 for(const side of [-1,1]){
  q(side*(hw-.12),.51,0,.075,.94,d-.26,ivory);
  q(side*(hw-.165),.99,0,.045,.045,d-.26,bronze);
  for(let c=-hd+.35;c<hd-.24;c+=.58)q(side*(hw-.164),.51,c,.008,.92,.018,granite);
  q(side*(hw-.135),4.37,0,.19,.22,d-.22,C.cream);
  q(side*(hw-.25),4.22,0,.045,.045,d-.36,C.white,false,1.55);
 }
 for(const side of [-1,1]){
  const c=side*(hd-.32);
  q(-1.55,3.88,c,.05,.64,.06,C.metal);q(1.55,3.88,c,.05,.64,.06,C.metal);
  q(0,3.47,c,3.75,.42,.12,navy);
  q(0,3.47,c-side*.073,3.52,.33,.024,C.blue);
  lettering(side===1?'ВИХІД  •  МІСТО':'ПЛАТФОРМИ  1  •  2',0,3.47,c-side*.089,3.26,.19,C.white,-side);
 }
 // Flush entrance mats, surface-only and free of physical obstacles.
 for(const side of [-1,1]){
  const c=side*(hd-.48);q(0,.050,c,3.65,.009,.62,rubber);
  for(let u=-1.72;u<=1.73;u+=.14)q(u,.056,c,.024,.003,.55,granite);
 }
 // Decorative brass-and-stone center compass, flat with the walkway.
 for(let i=0;i<40;i++){
  const t=i*Math.PI/20,k=(i+1)*Math.PI/20,F=(r,a)=>P(r*Math.cos(a),.053,r*Math.sin(a));
  quad(F(.74,t),F(.74,k),F(.70,k),F(.70,t),[0,1,0],bronze,0,mesh);
  const A=F(.58,t),B=F(.58,k);tri(P(0,.052,0),A,B,[0,1,0],i%2?ivory:granite,0,mesh);
 }
 section('terrazzo and lighting');
 function bench(a,c,face=1){
  for(const u of [-.91,.91]){
   rounded(a+u,.068,c,.31,.055,.46,C.dark,.045);
   for(const k of [-.15,.15]){cylinder(a+u,c+k,.096,.108,.018,.016,C.steel,8);q(a+u,.110,c+k,.020,.003,.004,rubber);}
   tube([[a+u,.09,c-face*.13],[a+u,.19,c-face*.10],[a+u,.34,c],[a+u,.39,c+face*.03]],.044,C.steel,12);
  }
  tube([[a-1.02,.37,c],[a+1.02,.37,c]],.049,navy,12);
  for(let i=0;i<3;i++){
   const u=a+(i-1)*.69;
   cushion(u,c,face,[[.408,.22,.17,0],[.427,.30,.225,0],[.469,.312,.237,0],[.515,.30,.23,.006],[.548,.25,.19,.012]],navy);
   cushion(u,c,face,[[.492,.25,.19,.009],[.512,.287,.216,.012],[.546,.28,.209,.015],[.568,.235,.165,.019]],C.cloth);
   cushion(u,c,face,[[.55,.24,.035,-.19],[.63,.294,.057,-.226],[.79,.305,.066,-.263],[.99,.29,.060,-.284],[1.075,.24,.045,-.294],[1.094,.19,.023,-.292]],navy);
   cushion(u,c,face,[[.60,.21,.023,-.174],[.68,.265,.034,-.185],[.83,.273,.041,-.213],[1.00,.25,.035,-.243],[1.055,.19,.020,-.253]],C.cloth);
   tube([[u,.41,c-face*.12],[u,.58,c-face*.24],[u,.84,c-face*.33]],.032,C.steel,10);
  }
  for(const u of [-1.04,-.345,.345,1.04]){
   tube([[a+u,.40,c-face*.13],[a+u,.55,c-face*.17],[a+u,.67,c-face*.12],[a+u,.70,c+face*.11]],.028,C.steel,10);
   rounded(a+u,.705,c+face*.015,.086,.054,.28,rubber,.025);
  }
  const o={x:x+a,z:z+front*(c-face*.04),w:1.10,d:.36};
  solids.push(o);shapes.push({...o,color:'#346478'});
 }
 const rowZ=compact?.74:1.48;
 // Leave the cross-axis entrance and ticket counter approach unobstructed.
 for(const a of [4.10,6.75,9.40])if(a+1.15<hw-.72){
  bench(a,rowZ,-1);if(!compact)bench(a,-rowZ,1);
 }
 // Keep the entire ticket hall approach and the employee-side entrance clear.
 for(const a of [-4.10,-6.75])if(!compact&&Math.abs(a)+1.15<hw-.72)bench(a,hd-.77,-1);
 section('waiting lounge');
 // Ticket windows with curved counter, individual glazed service partitions and
 // terminals. Sales are deliberately inactive until the rail system is added.
 // Customer-facing counter with a real working aisle behind it, not against glass.
 const ticketX=-hw+3.0,ticketZ=-hd+(compact?1.70:2.15);
 const deskW=5.10,deskD=.78,deskHalf=deskD/2,staffZ=ticketZ-.83;
 b.ticketStaffPoints=[];
 // Solid public-facing fascia, open knee space on the staff side, three individual bays.
 rounded(ticketX,.98,ticketZ,deskW,.10,deskD,C.wood,.045,true);
 rounded(ticketX,.926,ticketZ,deskW-.03,.035,deskD-.02,navy,.012);
 rounded(ticketX,1.022,ticketZ+.353,deskW-.08,.026,.055,bronze,.012);
 q(ticketX,.48,ticketZ+.31,5.02,.89,.12,C.blue);
 for(let j=0;j<3;j++){const a=ticketX+(j-1)*1.64;rounded(a,.52,ticketZ+.38,1.48,.63,.034,navy,.035);rounded(a,.52,ticketZ+.402,1.36,.51,.022,C.blue,.026);}
 q(ticketX,.075,ticketZ+.38,5.02,.11,.055,C.plinth);
 for(let i=0;i<4;i++){
  const u=ticketX-2.46+i*1.64;
  q(u,.48,ticketZ,.07,.89,.63,C.dark);
  q(u,1.48,ticketZ+.21,.06,.96,.09,C.dark);
 }
 q(ticketX,1.94,ticketZ+.21,5.04,.10,.09,C.dark);
 for(let i=0;i<3;i++){
  const u=ticketX+(i-1)*1.64,zz=ticketZ+.21;
  // Glazing above counter with an actual opening for exchanging tickets.
  for(const [lo,hi] of [[1.31,1.90]])quad(P(u-.77,lo,zz),P(u+.77,lo,zz),P(u+.77,hi,zz),P(u-.77,hi,zz),[0,0,front],C.glass,.09,glassMesh);
  q(u,1.31,zz,1.54,.045,.055,C.metal);
  q(u,2.07,zz,.42,.22,.09,C.dark);lettering('0'+(i+1),u,2.07,zz+.055,.24,.12,C.white);
  // Thin display, curved support, individual keycaps, mouse and receipt printer.
  const mx=u-.20,mz=ticketZ-.045;
  rounded(mx,1.044,mz,.24,.032,.18,C.dark,.022);
  tube([[mx,1.06,mz],[mx,1.15,mz+.024],[mx,1.27,mz+.005]],.027,C.metal,10);
  rounded(mx,1.32,mz,.44,.31,.072,C.dark,.031);
  rounded(mx,1.32,mz-.041,.404,.275,.012,navy,.005);
  q(mx,1.33,mz-.049,.371,.237,.009,rgb('83a9b1'),false,.25);
  q(mx,1.428,mz-.055,.352,.028,.005,C.blue);
  for(let j=0;j<5;j++){q(mx-.104,1.391-j*.036,mz-.055,.120,.012,.004,ivory);q(mx+.089,1.391-j*.036,mz-.055,.18,.012,.004,rgb('496d7c'));}
  q(mx+.175,1.184,mz-.049,.012,.008,.006,rgb('8cc9a0'),false,.3);
  rounded(mx,1.045,ticketZ-.246,.405,.024,.172,rubber,.012);
  for(let row=0;row<4;row++)for(let col=0;col<12;col++)q(mx-.173+col*.0315,1.063,ticketZ-.307+row*.038,.025,.009,.027,row===3&&col===5?C.metal:navy);
  rounded(mx+.27,1.056,ticketZ-.262,.073,.045,.108,C.dark,.02);
  q(mx+.27,1.080,ticketZ-.28,.006,.006,.023,C.steel);
  const px=u+.38,pz=ticketZ-.098;
  rounded(px,1.118,pz,.32,.178,.29,navy,.035);
  rounded(px,1.203,pz+.015,.28,.034,.23,C.metal,.015);
  q(px,1.155,pz-.151,.235,.025,.012,rubber);
  q(px,1.146,pz-.185,.20,.009,.077,ivory);
  q(px+.11,1.222,pz+.035,.018,.006,.018,rgb('8fc8a4'),false,.45);
  rounded(u+.48,1.062,ticketZ-.317,.11,.070,.106,navy,.015);
  q(u+.48,1.105,ticketZ-.317,.080,.006,.060,rgb('799f97'),false,.12);
  // Five-spoke chair base, casters, gas lift, molded seat and curved back.
  const chairZ=staffZ;
  for(let j=0;j<5;j++){
   const t=j*Math.PI*2/5,dx=Math.cos(t),dz=Math.sin(t);
   tube([[u,.145,chairZ],[u+dx*.13,.105,chairZ+dz*.13],[u+dx*.22,.090,chairZ+dz*.22]],.025,C.steel,8);
   rounded(u+dx*.22,.060,chairZ+dz*.22,.082,.079,.080,rubber,.03);
  }
  cylinder(u,chairZ,.10,.20,.048,.049,C.metal,14);
  cylinder(u,chairZ,.20,.42,.032,.050,C.steel,14);
  cushion(u,chairZ,1,[[.425,.17,.15,0],[.447,.239,.216,0],[.50,.25,.22,.004],[.535,.21,.18,.006]],navy);
  cushion(u,chairZ,1,[[.493,.20,.175,.005],[.515,.238,.204,.008],[.55,.23,.195,.010],[.565,.18,.15,.011]],C.cloth);
  tube([[u,.42,chairZ-.13],[u,.64,chairZ-.24],[u,.91,chairZ-.25]],.032,C.steel,10);
  cushion(u,chairZ,1,[[.61,.15,.035,-.18],[.70,.218,.054,-.21],[.91,.236,.054,-.25],[1.04,.18,.042,-.26],[1.065,.12,.022,-.255]],navy);
  cushion(u,chairZ,1,[[.67,.14,.019,-.151],[.75,.20,.027,-.16],[.93,.21,.035,-.196],[1.02,.15,.022,-.22]],C.cloth);
  for(const k of [-1,1]){
   tube([[u+k*.18,.46,chairZ],[u+k*.255,.57,chairZ-.02],[u+k*.255,.67,chairZ+.04]],.019,C.steel,8);
   rounded(u+k*.255,.675,chairZ+.025,.075,.047,.23,rubber,.02);
  }
  solids.push({x:x+u,z:z+front*chairZ,w:.29,d:.31});
  // Retain exact seat, public queue point and staff approach for the future ticket AI.
  b.ticketStaffPoints.push({number:i+1,x:x+u,z:z+front*chairZ,f:0,fx:0,fz:front,
   approach:{x:x+u,z:z+front*(staffZ-.34),f:0},customer:{x:x+u,z:z+front*(ticketZ+.88),f:0}});
 }
 // Employee passage is at the right end of the counter; no side gate or invisible collider.
 const rearClear=ticketZ-deskHalf-(-hd+th/2);
 if(rearClear<1.15||b.ticketStaffPoints.length!==3)throw Error('Station ticket staff clearance');
 q(ticketX,2.50,ticketZ+.21,5.1,.42,.16,C.blue);
 q(ticketX,2.285,ticketZ+.21,5.12,.045,.18,bronze);
 q(ticketX,2.73,ticketZ+.21,5.12,.045,.18,bronze);lettering('КВИТКОВІ КАСИ',ticketX,2.56,ticketZ+.30,4.55,.19,C.white);
 lettering('ТИМЧАСОВО ЗАЧИНЕНО',ticketX,2.39,ticketZ+.301,3.85,.105,C.gold);
 // Direction label on the unobstructed employee-side approach.
 // Staff sign mounted on the existing counter frame, not floating.
 q(ticketX+2.46,1.82,ticketZ+.21,.40,.20,.075,C.dark);
 lettering('ПЕРСОНАЛ',ticketX+2.46,1.82,ticketZ+.254,.35,.075,C.white);
 // Floor queue markers: entirely outside the protected employee aisle.
 for(let i=0;i<3;i++){const a=ticketX+(i-1)*1.64,c=ticketZ+.88;
  q(a,.055,c,.58,.004,.055,bronze);
  q(a,.055,c+.19,.055,.004,.28,bronze);
 }
 section('ticket hall');
 // Suspended timetable, clear of glazing, with distinct information rows.
 const boardX=hw-3.35,boardZ=-hd+.30;
 q(boardX-2.05,4.10,boardZ,.055,1.0,.06,C.metal);
 q(boardX+2.05,4.10,boardZ,.055,1.0,.06,C.metal);
 rounded(boardX,3.36,boardZ,5.36,1.08,.18,C.dark,.04);
 q(boardX,3.75,boardZ+.10,5.12,.22,.025,C.blue);
 lettering('ВІДПРАВЛЕННЯ  /  DEPARTURES',boardX,3.75,boardZ+.12,4.65,.12,C.white);
 for(let i=0;i<3;i++)q(boardX,3.46-i*.23,boardZ+.10,5.06,.014,.01,C.metal);
 lettering('ПОЇЗД    НАПРЯМОК    КОЛІЯ',boardX,3.57,boardZ+.12,4.62,.09,C.gold);
 lettering('РУХ ПОЇЗДІВ ПРИЗУПИНЕНО',boardX,3.29,boardZ+.12,4.60,.12,C.white);
 lettering('СТЕЖТЕ ЗА ОГОЛОШЕННЯМИ',boardX,3.08,boardZ+.12,4.53,.10,C.gold);
 // Self-service information terminal and end-wall luggage lockers: no inaccessible fake counter.
 const infoX=hw-.64,infoZ=0;
 rounded(infoX,.60,infoZ,.47,1.10,.66,navy,.045,true);
 rounded(infoX,.10,infoZ,.59,.11,.76,C.plinth,.025);
 rounded(infoX-.02,1.33,infoZ,.25,.66,.62,C.dark,.045);
 q(infoX-.153,1.39,infoZ,.015,.48,.49,rgb('7299a5'),false,.48);
 lettering('INFO',infoX-.164,1.54,infoZ,.33,.12,C.white,-1,'x');
 for(let j=0;j<4;j++)q(infoX-.166,1.36-j*.075,infoZ,.006,.015,.36,ivory);
 q(infoX-.17,1.10,infoZ,.035,.08,.25,C.steel);
 rounded(infoX-.19,1.08,infoZ,.08,.075,.34,navy,.02);
 q(infoX-.235,1.085,infoZ,.008,.015,.23,rubber);
 for(let j=0;j<5;j++)q(infoX-.25,.66+j*.038,infoZ,.008,.012,.22,C.plinth);
 for(const side of [-1,1]){
  const c=side*(hd-.73),a=hw-.40;
  rounded(a,1.09,c,.46,2.08,.72,navy,.025,true);
  q(a,.10,c,.52,.10,.77,C.plinth);
  for(let i=0;i<4;i++){
   const h=.38+i*.47;
   q(a-.241,h,c,.018,.425,.63,granite);
   rounded(a-.255,h,c+front*.22,.024,.083,.085,C.dark,.012);
   for(const k of [-1,1])q(a-.255,h+k*.158,c-.25,.026,.055,.034,C.steel);
   q(a-.271,h,c+front*.22,.009,.025,.04,bronze);
   q(a-.278,h-.014,c+front*.22,.006,.011,.004,rubber);
   tube([[a-.253,h+.066,c+.10],[a-.306,h+.066,c+.10],[a-.306,h+.066,c-.10],[a-.253,h+.066,c-.10]],.010,C.steel,8);
   lettering('0'+(i+1+(side===1?4:0)),a-.255,h+.105,c-.07,.14,.075,C.white,-1,'x');
  }
 }
 q(hw-.17,2.56,0,.13,.34,Math.min(d-.8,3.4),navy);
 lettering('КАМЕРА СХОВУ  /  LOCKERS',hw-.245,2.56,0,Math.min(d-1.1,3.1),.145,C.white,-1,'x');
 // Planter at the city-side corner, away from the cashier access and the cross-axis corridor.
 const plantX=-hw+.70,plantZ=hd-1.20;
 cylinder(plantX,plantZ,.045,.43,.24,.28,C.plinth,14);cylinder(plantX,plantZ,.43,.47,.28,.28,C.dark,14);
 for(let j=0;j<11;j++){const t=j*2.39996,dx=Math.cos(t),dz=Math.sin(t),h=.66+(j%4)*.10,reach=.17+(j%3)*.035;
  tube([[plantX,.45,plantZ],[plantX+dx*.08,h-.12,plantZ+dz*.08],[plantX+dx*reach,h,plantZ+dz*reach]],.009,C.green,6);
  const A=P(plantX+dx*.08,h-.12,plantZ+dz*.08),M=P(plantX+dx*reach*.70,h+.05,plantZ+dz*reach*.70),T=P(plantX+dx*(reach+.06),h-.025,plantZ+dz*(reach+.06));
  const L=P(plantX+dx*reach*.6-dz*.065,h,plantZ+dz*reach*.6+dx*.065),R=P(plantX+dx*reach*.6+dz*.065,h,plantZ+dz*reach*.6-dx*.065);
  for(const [p0,p1,p2] of [[A,L,M],[L,T,M],[A,M,R],[M,T,R]]){tri(p0,p1,p2,[0,1,0],j%2?C.green:rgb('779758'),0,mesh);tri(p2,p1,p0,[0,-1,0],C.green,0,mesh);}
 }
 solids.push({x:x+plantX,z:z+front*plantZ,w:.29,d:.29});
 // Waste and recycling bins against the wall, outside the main walking aisle.
 for(const [a,c] of [[-hw+.60,hd-.65],[hw-.58,hd-.65]]){
  // Lathed steel bin, recessed mouth and rolled rim.
  cylinder(a,c,.045,.085,.17,.19,C.metal,20);cylinder(a,c,.085,.60,.19,.20,C.metal,20);
  cylinder(a,c,.60,.65,.20,.21,C.dark,20);
  for(let j=0;j<24;j++){const t=j*Math.PI/12,k=(j+1)*Math.PI/12,F=(r,h,a0)=>P(a+r*Math.cos(a0),h,c+r*Math.sin(a0));
   quad(F(.21,.65,t),F(.21,.65,k),F(.208,.70,k),F(.208,.70,t),[Math.cos((t+k)/2),0,front*Math.sin((t+k)/2)],C.dark,0,mesh);
   quad(F(.208,.70,t),F(.208,.70,k),F(.145,.70,k),F(.145,.70,t),[0,1,0],C.steel,0,mesh);
   quad(F(.145,.70,t),F(.145,.70,k),F(.145,.65,k),F(.145,.65,t),[-Math.cos((t+k)/2),0,-front*Math.sin((t+k)/2)],rubber,0,mesh);}
  cylinder(a,c,.65,.652,.14,.14,rubber,20);
  for(let j=0;j<10;j++)for(let row=0;row<3;row++){const t=j*Math.PI/5,xx=a+.201*Math.cos(t),zz=c+.201*Math.sin(t);q(xx,.27+row*.09,zz,.013,.026,.013,rubber);}
  solids.push({x:x+a,z:z+front*c,w:.22,d:.22});
 }
 section('information and plants');
 const info={name:'Информация · Вокзал',x:x+hw-1.50,z,building:b,f:0,actions:[],description:'Вокзал Джонсон-Південний: центральный зал, кассы, информационный терминал, камеры хранения, две колеи и две платформы. Движение поездов пока не запущено.'};objects.push(info);roomObjects.push(info);
 level.shellTail=mesh.length;
 if(level.retailRenderSpans.some(p=>p.renderStart%30||p.renderEnd%30)||level.retailRenderSpans.reduce((n,p)=>n+p.renderEnd-p.renderStart,0)!==level.shellTail-level.shellEnd)throw Error('Invalid station mesh partition');
 b.place={x,z:b.entryZ+front*1.95,type:'station',name:b.name,front,building:b,actions:[],description:info.description};
 buildings.push(b);places.push(b.place);colliders.push({x,z,w:hw,d:hd,building:b});
 // All railway elements are static, batched with street chunks. The tracks
 // terminate inside the block, leaving existing roads completely unchanged.
 const railLength=29,trackOffsets=compact?[6.8,10.1]:[13.3,18.1],platformOffsets=compact?[4.6,12.2]:[8.5,22.6];
 const tracks=trackOffsets.map(v=>z-front*v),platforms=platformOffsets.map(v=>z-front*v),platformWidths=compact?[1.35,1.45]:[3.35,2.8],stationAudit={tracks:[],platforms:[],fences:[],walkways:[],sleepers:0,relocated:layout.relocated,compact,models:modelAudit};
 const g=paveY,streetStart=S.length,solidStart=streetSolids.length,lampStart=lampRecords.length;
 const B=(a,h,c,W,H,D,col,glow=0)=>box(blockX+a,g+h,c,W,H,D,col,glow);
 const ground=(a,c,W,D,col,offset=.007)=>streetDecalQuad(blockX+a,c,W,D,col,g+offset);
 // Reuse the swept model kit in the street batch, in original (pre-rotation) coordinates.
 const ST=(pts,r,col,N=10)=>tube(pts.map(([a,h,c])=>[blockX+a-x,g+h-y,(c-z)/front]),r,col,N,S);
 const SC=(a,h,c,W,H,D,col,r=.02,glow=0)=>modertonFurnitureShape((u,v,k)=>[blockX+a+u,g+h+v,c+k],(A,B,D,E,n,col)=>E?quad(A,B,D,E,n,col,glow,S):tri(A,B,D,n,col,glow,S),0,0,0,W,H,D,col,r);
 const textStreet=(str,a,h,c,W,H,col,side=1)=>lettering(str,blockX+a-x,g+h-y,(c-z)/front,W,H,col,side*front,'z',S);
 const outsideAudit={canopyBays:0,platformClocks:0,platformSigns:0,forecourtFixtures:0,ballastFacets:0,bufferStops:0,roofPanels:0};
 stationAudit.exterior=outsideAudit;
 // Decorative paving remains flat; objects are placed only within the rotated block's pavement.
 const stationScale=compact?.46:1,stationShift=compact?-9.1:0;
 function plazaClear(a,c,W,D){
  const px=blockX+c-blockZ,pz=blockZ+stationShift-a*stationScale,rx=D/2,rz=W*stationScale/2;
  for(const i of [-1,0,1])for(const j of [-1,0,1])if(!cityBounds(px+i*(rx+.12),pz+j*(rz+.12))||groundHeight(px+i*(rx+.12),pz+j*(rz+.12))!==paveY)return false;
  return !buildings.some(o=>o!==b&&Math.abs(o.x-px)<o.w/2+rx+.35&&Math.abs(o.z-pz)<o.d/2+rz+.35)&&!streetSolids.slice(0,solidStart).some(o=>Math.abs(o.x-px)<o.w+rx+.25&&Math.abs(o.z-pz)<o.d+rz+.25)&&!treeRecords.some(o=>Math.abs(o.x-px)<(o.R||.4)+rx+.25&&Math.abs(o.z-pz)<(o.R||.4)+rz+.25);
 }
 function binStreet(a,c){
  parkCylinder(blockX+a,c,g+.025,g+.085,.17,.19,C.plinth,14);
  parkCylinder(blockX+a,c,g+.085,g+.62,.19,.21,C.metal,18);
  const F=(r,h,t)=>[blockX+a+r*Math.cos(t),g+h,c+r*Math.sin(t)];
  for(let j=0;j<18;j++){const t=j*Math.PI/9,k=(j+1)*Math.PI/9;
   quad(F(.21,.62,t),F(.21,.62,k),F(.21,.69,k),F(.21,.69,t),[Math.cos((t+k)/2),0,Math.sin((t+k)/2)],navy);
   quad(F(.21,.69,t),F(.21,.69,k),F(.145,.69,k),F(.145,.69,t),[0,1,0],C.steel);
   quad(F(.145,.69,t),F(.145,.69,k),F(.145,.63,k),F(.145,.63,t),[-Math.cos((t+k)/2),0,-Math.sin((t+k)/2)],rubber);
  }
  parkCylinder(blockX+a,c,g+.621,g+.63,.142,.142,rubber,14);
  for(let j=0;j<8;j++){const t=j*Math.PI/4;B(a+.205*Math.cos(t),.37,c+.205*Math.sin(t),.016,.28,.016,navy);}
  streetSolids.push({x:blockX+a,z:c,w:.22,d:.22});
 }
 function clockStreet(a,h,c,R){
  const F=(r,t,depth)=>[blockX+a+r*Math.cos(t),g+h+r*Math.sin(t),c+depth];
  for(let j=0;j<24;j++){
   const t=j*Math.PI/12,k=(j+1)*Math.PI/12;
   quad(F(R,t,-.045),F(R,k,-.045),F(R,k,.045),F(R,t,.045),[Math.cos((t+k)/2),Math.sin((t+k)/2),0],navy);
   for(const side of [-1,1]){
    tri(F(0,0,side*.047),F(R*.87,t,side*.047),F(R*.87,k,side*.047),[0,0,side],ivory);
    quad(F(R*.87,t,side*.048),F(R,t,side*.048),F(R,k,side*.048),F(R*.87,k,side*.048),[0,0,side],bronze);
   }
  }
  for(const side of [-1,1]){
   for(let j=0;j<12;j++){const t=j*Math.PI/6,dx=Math.cos(t),dy=Math.sin(t),r=R*.72,u=.009;
    const A=[blockX+a+dx*r-dy*u,g+h+dy*r+dx*u,c+side*.051],D=[blockX+a+dx*R*.83-dy*u,g+h+dy*R*.83+dx*u,c+side*.051],E=[blockX+a+dx*R*.83+dy*u,g+h+dy*R*.83-dx*u,c+side*.051],F=[blockX+a+dx*r+dy*u,g+h+dy*r-dx*u,c+side*.051];quad(A,D,E,F,[0,0,side],navy);}
   B(a,h+R*.24,c+side*.054,.018,R*.55,.009,navy);
   B(a+side*R*.26,h,c+side*.058,R*.58,.018,.009,navy);
   B(a,h,c+side*.065,.027,.027,.014,bronze);
  }
  outsideAudit.platformClocks++;
 }

 // Actual individual textured ballast pieces, concrete sleepers and two
 // rail profiles per track. Avoid placing hidden box geometry on every stone.
 for(let t=0;t<2;t++){
  const zz=tracks[t],bedW=2.55;
  // Stone bed is a dark continuous base plus separate faceted aggregate.
  ground(0,zz,railLength+.5,bedW,rgb('77746d'),.008);
  for(const k of [-1,1])ground(0,zz+k*(bedW/2-.085),railLength+.46,.16,rgb('8a857b'),.010);
  for(let k=0;k<1000;k++){
   const h=(k*1664525+t*1013904223+1729)>>>0,a=(h%1009)/1009*(railLength-.22)-railLength/2+.11,cc=zz+((Math.imul(h,69069)>>>0)%997)/997*(bedW-.18)-bedW/2+.09,r=.039+(k%5)*.014;
   const col=rgb(['77766f','a3a098','918c83','6c6c67','b3ada0'][k%5]),A=[blockX+a-r,g+.013,cc-r*.55],D=[blockX+a+r,g+.013,cc-r*.30],E=[blockX+a+r*.2,g+.013,cc+r],top=[blockX+a,g+.032+(k%4)*.008,cc];
   tri(A,D,top,[0,.8,-.6],col);tri(D,E,top,[.7,.7,0],col.map(v=>v*.86));tri(E,A,top,[-.6,.8,0],col.map(v=>v*.93));outsideAudit.ballastFacets+=3;
  }
  for(let a=-railLength/2+.32;a<railLength/2-.10;a+=.62){
   SC(a,.049,zz,.238,.078,2.28,C.sleeper,.018);
   B(a,.092,zz,.205,.009,2.19,rgb('b5b4ae'));
   for(const v of [-.99,.99])B(a,.094,zz+v,.19,.005,.18,granite);
   for(const side of [-1,1]){B(a,.092,zz+side*.76,.26,.026,.27,C.rail);for(const j of [-1,1]){B(a+j*.078,.118,zz+side*.76,.038,.025,.23,C.dark);B(a+j*.078,.137,zz+side*.76+j*.095,.044,.018,.045,C.steel);}}
   stationAudit.sleepers++;
  }
  for(const side of [-1,1]){
   const qz=zz+side*.76;
   // One closed extruded rail cross-section, no layered coplanar box faces.
   const profile=[[-.065,.091],[.065,.091],[.065,.118],[.025,.135],[.025,.184],[.047,.196],[.047,.224],[.034,.236],[-.034,.236],[-.047,.224],[-.047,.196],[-.025,.184],[-.025,.135],[-.065,.118]];
   const R=(a,p)=>[blockX+a,g+p[1],qz+p[0]];
   for(let j=0;j<profile.length;j++){
    const p=profile[j],v=profile[(j+1)%profile.length],n=norm([0,-(v[0]-p[0]),v[1]-p[1]]);
    const col=p[1]>=.224&&v[1]>=.224?rgb('bec5c7'):p[1]>.18&&v[1]>.18?C.steel:C.rail;
    quad(R(-railLength/2,p),R(railLength/2,p),R(railLength/2,v),R(-railLength/2,v),n,col);
    for(const side of [-1,1])tri([blockX+side*railLength/2,g+.16,qz],R(side*railLength/2,p),R(side*railLength/2,v),[side,0,0],C.rail);
   }
   for(let a=-10;a<=10;a+=10)B(a,.158,qz,.055,.06,.052,C.dark);
  }
  // Three-dimensional open-frame railway buffer models, with a clearly visible
  // crossbeam and round faces instead of a solid wall. All geometry stays inside the track ends.
  for(const sign of [-1,1]){
   const a=sign*(railLength/2-.43),foot=a-sign*(compact?1.50:1.12),head=.86;
   for(const v of [-.76,.76]){
    const cc=zz+v;
    B(a,.128,cc,.35,.07,.22,navy);B(foot,.128,cc,.31,.07,.22,navy);
    // Triangular steel frame: sloping brace plus upright, visible open space.
    ST([[foot,.17,cc],[a-sign*.06,head-.04,cc]],.052,C.steel,12);
    ST([[a,.17,cc],[a,head,cc]],.057,navy,12);
    ST([[foot,.18,cc],[a,.18,cc]],.036,C.rail,10);
    for(const u of [a-sign*.10,foot-sign*.07])B(u,.174,cc,.045,.027,.045,C.steel);
    // Cylindrical buffer pads with front face oriented toward the track.
    const F=(radius,t,dep)=>[blockX+a-sign*dep,g+head+radius*Math.cos(t),cc+radius*Math.sin(t)];
    for(let j=0;j<20;j++){
     const t=j*Math.PI/10,k=(j+1)*Math.PI/10,m=(t+k)/2;
     quad(F(.14,t,.075),F(.14,k,.075),F(.14,k,.19),F(.14,t,.19),[0,Math.cos(m),Math.sin(m)],C.dark);
     tri(F(0,0,.192),F(.14,t,.192),F(.14,k,.192),[-sign,0,0],rubber);
     quad(F(.105,t,.195),F(.105,k,.195),F(.133,k,.195),F(.133,t,.195),[-sign,0,0],C.steel);
    }
   }
   SC(a,head,zz,.19,.20,1.84,navy,.025);
   // Paint strips on the front face only, not intersecting the round pads.
   for(let j=0;j<5;j++)B(a-sign*.103,head,zz-.48+j*.24,.012,.13,.225,j%2?navy:C.gold);
   B(a,head+.135,zz,.11,.065,.12,C.steel);
   // Compact reflector at the crossbeam center.
   SC(a-sign*.111,head+.135,zz,.025,.065,.10,rgb('e8c9a0'),.009,.20);
   const min=Math.min(a,foot)-.19,max=Math.max(a,foot)+.19;
   streetSolids.push({x:blockX+(min+max)/2,z:zz-.76,w:(max-min)/2,d:.16});
   streetSolids.push({x:blockX+(min+max)/2,z:zz+.76,w:(max-min)/2,d:.16});
   streetSolids.push({x:blockX+a,z:zz,w:.13,d:.92});
   outsideAudit.bufferStops++;
  }
  stationAudit.tracks.push({x:blockX,z:zz,w:railLength,d:bedW,gauge:1.52});
 }
 for(let i=0;i<2;i++){
  const zz=platforms[i],pw=platformWidths[i],length=31.3;
  ground(0,zz,length,pw,C.tile,.023);
  // Alternating large-format stone panels and drainage lines, without raised trip edges.
  for(let a=-length/2+.55;a<length/2-.40;a+=1.12){ground(a,zz,1.09,pw-.26,Math.round((a+length/2)/1.12)%2?rgb('c7c9c4'):rgb('d5d6d0'),.024);}
  ground(0,zz+(i===0?front:-front)*(pw/2-.15),length-.4,.085,C.plinth,.028);
  for(const k of [-1,1])ground(0,zz+k*(pw/2-.035),length,.065,granite,.025);
  for(let a=-length/2+.42;a<length/2-.30;a+=1.4)ground(a,zz,.035,pw-.18,ivory,.027);
  // Surface joint grid and continuous tactile safety strips at the track side.
  for(let a=-length/2+.35;a<length/2-.1;a+=.7)ground(a,zz,.014,pw-.03,C.plinth,.026);
  const side=i===0?-front:front,edge=zz+side*(pw/2-.19);
  ground(0,edge,length-.22,.23,C.yellow,.029);
  for(let k=0;k<80;k++){const a=-length/2+.20+k*(length-.40)/79;ground(a,edge,.075,.14,rgb('d3a84b'),.031);}
  // Closed, thick profiled roof shell: one surface per side, separate edge closures.
  // A cosine profile gives a gentle continuous curve without the steep edge singularity.
  const shelterW=compact?1.06:2.35,roofZ=zz-side*(pw*.11),L=23;
  const roofY=t=>2.79+.29*Math.cos(t*Math.PI/2),thick=.075,N=18;
  const RP=(a,t,off=0)=>[blockX+a,g+roofY(t)+off,roofZ+t*shelterW/2];
  const roofNormal=t=>norm([0,1,.29*Math.PI/shelterW*Math.sin(t*Math.PI/2)]);
  const roofCol=rgb('435965'),soffit=rgb('c6cdca'),edgeCol=rgb('263c49');
  for(let j=0;j<N;j++){
   const t=-1+2*j/N,k=-1+2*(j+1)/N,n=roofNormal((t+k)/2);
   quad(RP(-L/2,t),RP(L/2,t),RP(L/2,k),RP(-L/2,k),n,roofCol);
   quad(RP(-L/2,k,-thick),RP(L/2,k,-thick),RP(L/2,t,-thick),RP(-L/2,t,-thick),n.map(v=>-v),soffit);
   for(const a of [-L/2,L/2]){
    quad(RP(a,t),RP(a,k),RP(a,k,-thick),RP(a,t,-thick),[Math.sign(a),0,0],edgeCol);
   }
   outsideAudit.roofPanels++;
  }
  for(const k of [-1,1]){
   quad(RP(-L/2,k),RP(L/2,k),RP(L/2,k,-thick),RP(-L/2,k,-thick),[0,0,k],edgeCol);
   const c=roofZ+k*(shelterW/2+.041);
   // Distinct gutter and fascia are outside the skin, not coplanar with it.
   ST([[-L/2,2.735,c],[L/2,2.735,c]],.037,navy,12);
   B(0,2.659,c,L,.075,.075,bronze);
  }
  // Raised standing seams run up the actual roof contour, rather than a second overlapping roof.
  for(let a=-10.8;a<=10.81;a+=1.2){
   ST(Array.from({length:19},(_,j)=>{const t=-1+j/9;return [a,roofY(t)+.024,roofZ+t*shelterW/2];}),.013,rgb('536e79'),8);
  }
  // Substantial curved ribs are attached to the underside and continuous longitudinal beams.
  for(const k of [-1,1]){
   const t=k*.66,c=roofZ+t*shelterW/2;
   B(0,roofY(t)-thick-.075,c,L,.11,.095,navy);
  }
  for(let a=-10.5;a<=10.51;a+=1.5){
   ST(Array.from({length:19},(_,j)=>{const t=-1+j/9;return [a,roofY(t)-thick-.025,roofZ+t*shelterW/2];}),.025,C.steel,10);
   outsideAudit.canopyBays++;
  }
  for(let a=-9;a<=9;a+=4.5){
   const postZ=zz-side*(pw*.30);
   parkCylinder(blockX+a,postZ,g+.025,g+.14,.15,.12,granite,12);
   parkCylinder(blockX+a,postZ,g+.14,g+2.52,.075,.065,C.metal,16);
   SC(a,2.51,postZ,.22,.14,.22,navy,.025);
   for(const k of [-1,1]){
    const t=k*.66,edgeZ=roofZ+t*shelterW/2,top=roofY(t)-thick-.12;
    ST([[a,2.19,postZ],[a,2.43,postZ+(edgeZ-postZ)*.45],[a,top,edgeZ]],.035,C.steel,12);
   }
   // Lighting housing and suspension, mounted below the beam with no floating parts.
   for(const u of [-.30,.30])ST([[a+u,2.90,roofZ],[a+u,2.65,roofZ]],.014,C.steel,8);
   SC(a,2.63,roofZ,.96,.095,.23,navy,.03);
   SC(a,2.568,roofZ,.84,.029,.16,C.white,.012,1.8);
   for(const k of [-1,1])B(a+k*.082,.145,postZ,.028,.015,.028,C.steel);
   streetSolids.push({x:blockX+a,z:postZ,w:.15,d:.15});
  }
  for(const a of [-9,9]){
   const c=zz-side*(pw*.30),out=roofZ-side*(shelterW/2+.041);
   ST([[a+.095,2.735,out],[a+.095,2.60,out],[a+.095,2.48,c],[a+.095,.20,c],[a+.16,.12,c]],.024,navy,10);
  }
  if(!compact){
   for(const a of [-6.75,2.25,6.75]){
    const cc=zz-side*.64;
    for(const u of [-.75,.75]){const xx=blockX+a+u,localA=xx-x,localC=(cc-z)/front;
     tube([[localA,g-y+.07,localC-side*.14/front],[localA,g-y+.24,localC],[localA,g-y+.46,localC],[localA,g-y+.70,localC-side*.21/front]],.035,C.steel,10,S);
     B(a+u,.055,cc,.22,.07,.34,C.dark);}
    for(let j=0;j<4;j++){B(a,.47,cc+(j-1.5)*.092,1.88,.062,.082,C.wood);for(const k of [-.75,.75])B(a+k,.506,cc+(j-1.5)*.092,.022,.009,.022,C.steel);}
    for(let j=0;j<3;j++)B(a,.65+j*.103,cc-side*(.20+j*.014),1.88,.085,.059,C.wood);
    streetSolids.push({x:blockX+a,z:cc,w:.96,d:.30});
   }
  }
  for(const a of [-13.25,13.25]){
   const cc=zz-side*(pw*.28);parkCylinder(blockX+a,cc,g+.025,g+.15,.14,.10,C.plinth,14);parkCylinder(blockX+a,cc,g+.15,g+2.35,.054,.039,C.metal,16);
   parkCylinder(blockX+a,cc,g+2.35,g+2.41,.11,.16,navy,16);
   parkCylinder(blockX+a,cc,g+2.41,g+2.53,.155,.13,C.white,20,streetLampLens);
   parkCylinder(blockX+a,cc,g+2.53,g+2.59,.165,.095,navy,16);
   lampRecords.push({x:blockX+a,z:cc,g,headX:blockX+a,headY:g+2.47,headZ:cc,model:'park'});
   streetSolids.push({x:blockX+a,z:cc,w:.12,d:.12});
  }
  // Readable double-sided platform signs and circular clocks, supported by the canopy.
  const signPostZ=zz-side*(pw*.30);
  clockStreet(0,2.19,signPostZ,.24);
  const a=11.9,cc=zz-side*(pw*.24);
  parkCylinder(blockX+a,cc,g+.025,g+.12,.12,.09,granite,12);
  parkCylinder(blockX+a,cc,g+.12,g+2.6,.055,.045,C.metal,12);
  SC(a,2.17,cc,1.30,.55,.12,navy,.045);
  for(const k of [-1,1]){
   const c=cc+k*.067;
   B(a,2.33,c,1.20,.18,.008,C.blue);
   textStreet('ПЛАТФОРМА '+(i+1),a,2.33,c+k*.006,1.04,.105,C.white,k);
   textStreet('ДЖОНСОН',a,2.07,c+k*.006,1.02,.135,ivory,k);
   textStreet('ПІВДЕННИЙ',a,1.94,c+k*.006,.90,.075,C.gold,k);
  }
  outsideAudit.platformSigns++;
  if(!compact){
   // Small litter bin at the end of the canopy, aligned with the furniture strip.
   binStreet(-11.9,zz-side*(pw*.30));
   // A second hanging route marker along the central canopy bay.
   const c=roofZ;
   ST([[-4.95,2.72,c],[-4.95,2.38,c]],.018,C.metal,8);
   ST([[-4.05,2.72,c],[-4.05,2.38,c]],.018,C.metal,8);
   SC(-4.5,2.28,c,1.02,.23,.08,navy,.02);
   for(const k of [-1,1])textStreet('КОЛІЯ '+(i+1),-4.5,2.28,c+k*.048,.78,.12,C.white,k);
  }
  streetSolids.push({x:blockX+a,z:cc,w:.09,d:.09});stationAudit.platforms.push({x:blockX,z:zz,w:length,d:pw,number:i+1});
 }
 // Both end walkways connect the platforms without crossing track geometry.
 const minZ=Math.min(...platforms)-platformWidths[platforms.indexOf(Math.min(...platforms))]/2,maxZ=Math.max(...platforms)+platformWidths[platforms.indexOf(Math.max(...platforms))]/2;
 const rear=z-front*hd,far=front===1?minZ:maxZ,pathStart=rear-front*.20,pathEnd=far+front*.12;
 for(const sign of [-1,1]){
  const a=sign*16.0,ww=2.0,cz=(pathStart+pathEnd)/2,dd=Math.abs(pathStart-pathEnd);
  ground(a,cz,ww,dd,C.tile,.033);stationAudit.walkways.push({x:blockX+a,z:cz,w:ww,d:dd});
  for(let k=-dd/2+.45;k<dd/2-.25;k+=.75)ground(a,cz+k,ww-.12,.025,granite,.035);
  ground(a,cz,.29,dd-.12,ivory,.0355);
  for(const u of [-.87,.87])ground(a+u,cz,.035,dd,C.yellow,.036);
 }
 const apronEnd=platforms[0],apronCenter=(rear+apronEnd)/2,apronDepth=Math.abs(rear-apronEnd)+.4;
 ground(0,apronCenter,4.5,apronDepth,C.tile,.034);stationAudit.walkways.push({x:blockX,z:apronCenter,w:4.5,d:apronDepth});
 for(const a of [-2.05,2.05])ground(a,apronCenter,.09,apronDepth-.08,bronze,.037);
 for(let c=-apronDepth/2+.35;c<apronDepth/2-.25;c+=.68)ground(0,apronCenter+c,4.25,.015,granite,.036);
 const nearEdge=platforms[0]+front*(platformWidths[0]/2-.23),crossWidth=compact?.72:1.20;
 ground(0,nearEdge,33.5,crossWidth,C.tile,.034);stationAudit.walkways.push({x:blockX,z:nearEdge,w:33.5,d:crossWidth});
 if(!compact){
  ground(0,z+front*(hd+1.3),w+1.0,2.5,C.tile,.013);
  for(const side of [-1,1]){const cc=z+front*(hd+1.43),a=side*(hw-2.2);ground(a,cc,2.8,.72,granite,.018);for(let j=0;j<5;j++)ground(a-1.1+j*.55,cc,.025,.64,ivory,.021);}
  for(let a=-hw+.5;a<hw;a+=1.25)ground(a,z+front*(hd+2.44),.76,.07,bronze,.022);
  for(let a=-hw-.5;a<hw+.5;a+=1.0)ground(a,z+front*(hd+1.3),.016,2.48,C.plinth,.016);
  for(const s of [-1,1])ground(s*15.7,z-front*hd*.7,2.3,d+3.2,C.tile,.014);
  // Forecourt: low stone planters at the edges, never across doors or public route.
  for(const k of [-1,1]){
   const a=k*(hw-1.55),c=z+front*(hd+1.70);
   if(!plazaClear(a,c,1.55,.56))continue;
   SC(a,.20,c,1.50,.35,.54,granite,.06);SC(a,.38,c,1.54,.085,.58,ivory,.025);
   B(a,.43,c,1.34,.032,.40,rgb('655843'));
   for(let j=0;j<7;j++){
    const u=a-.55+j*.18,cc=c+Math.sin(j*2.4)*.10,h=.58+(j%3)*.07;
    ST([[u,.44,cc],[u+.04,h-.04,cc],[u,h+.10,cc]],.008,C.green,6);
    for(let m=0;m<4;m++){const t=m*Math.PI/2+j*.7,dx=Math.cos(t),dz=Math.sin(t),A=[blockX+u,g+h-.04,cc],D=[blockX+u+dx*.15-dz*.035,g+h+.06,cc+dz*.15+dx*.035],E=[blockX+u+dx*.19,g+h+.02,cc+dz*.19],F=[blockX+u+dx*.15+dz*.035,g+h+.06,cc+dz*.15-dx*.035];quad(A,D,E,F,[0,1,0],m%2?C.green:rgb('779758'));}
   }
   streetSolids.push({x:blockX+a,z:c,w:.78,d:.30});outsideAudit.forecourtFixtures++;
  }
  // Slim station direction pylons by the facade, away from the main entrance.
  for(const k of [-1,1]){
   const a=k*(hw-4.3),c=z+front*(hd+1.85);
   if(!plazaClear(a,c,.48,.45))continue;
   SC(a,.10,c,.48,.15,.45,granite,.03);SC(a,1.00,c,.34,1.78,.16,navy,.045);
   for(const side of [-1,1]){const cc=c+side*.086;B(a,1.67,cc,.29,.22,.012,C.blue);textStreet('ВОКЗАЛ',a,1.67,cc+side*.01,.25,.07,ivory,side);textStreet('1 • 2',a,1.28,cc+side*.01,.22,.12,C.gold,side);}
   streetSolids.push({x:blockX+a,z:c,w:.24,d:.23});outsideAudit.forecourtFixtures++;
  }
 }
 orientStationNorthSouth(b,level,stationAudit,layout,streetStart,solidStart,lampStart);
 packSuburbStreet(streetStart);
 return {building:b,...stationAudit};
}
const railStation=stationLayout?buildRailStation(stationLayout):null;
const graffitiAssets=[{"name": "STAY", "url": "https://3d-api.freegameui.net/files/decals/graffiti-bubble-style-stay-restaurant-overlay-104320/512db557d5f2/image.png?dl=1"}, {"name": "STYLE", "url": "https://3d-api.freegameui.net/files/decals/graffiti-wildstyle-style-restaurant-overlay-104320/7331829b8e96/image.png?dl=1"}, {"name": "ECHO", "url": "https://3d-api.freegameui.net/files/decals/streetart-tagname-echo-bubble-teal-white-night-20261021-170042/8412af3980d6/image.png?dl=1"}, {"name": "FLUX", "url": "https://3d-api.freegameui.net/files/decals/streetart-tagname-flux-wildstyle-lime-purple-night-20261022-005855/f6a2db066089/image.png?dl=1"}, {"name": "GLOW", "url": "https://3d-api.freegameui.net/files/decals/graffiti-bubble-style-glow-restaurant-overlay-104320/132bf4086df7/image.png?dl=1"}, {"name": "HUSTLE", "url": "https://3d-api.freegameui.net/files/decals/graffiti-script-cursive-hustle-restaurant-overlay-145035/277efd318bcb/image.png?dl=1"}, {"name": "RIPPLE", "url": "https://3d-api.freegameui.net/files/decals/graffiti-drip-letters-ripple-restaurant-overlay-145035/ce7bbc45bf82/image.png?dl=1"}, {"name": "FLEX", "url": "https://3d-api.freegameui.net/files/decals/graffiti-handstyle-tag-crown-flex-restaurant-overlay-104320/cff3ae7ef375/image.png?dl=1"}, {"name": "SMILE", "url": "https://3d-api.freegameui.net/files/decals/stage-graffiti-lettering-smile-spraytag-orange-purple-night-20261013-134643/3229f5cb04c2/image.png?dl=1"}, {"name": "FLOW", "url": "https://3d-api.freegameui.net/files/decals/graffiti-wildstyle-flow-restaurant-overlay-104320/1655f7b7b988/image.png?dl=1"}];

// CC0 PNG decals: choose only real, full-height exterior masonry panels.
const graffitiRecords=[];
function chooseGraffitiWalls(){
 const candidates=[];
 for(const b of buildings){if(b.kiosk||b.civic||b.bank||b.panoramic||b.mcd||b.church)continue;let best=null;const f=b.floors[0];
  for(const wall of f.opaqueBoxes){if(wall.kind!=='wall'||wall.h<1.3||Math.abs(wall.y-f.y-floorH/2)>.12)continue;
   for(const axis of ['x','z'])for(const side of [-1,1]){
    const normalCoord=axis==='x'?wall.z:wall.x, center=axis==='x'?b.z:b.x, extent=axis==='x'?b.d/2:b.w/2, thick=axis==='x'?wall.d:wall.w;
    if(Math.abs(normalCoord-center-side*extent)>.005||Math.abs(thick-.08)>.005)continue;
    const span=2*(axis==='x'?wall.w:wall.d);if(span<1.65)continue;
    const u=axis==='x'?wall.x:wall.z, x=axis==='x'?u:normalCoord+side*(thick+.012), z=axis==='x'?normalCoord+side*(thick+.012):u;
    const approach={x:x+(axis==='z'?side*1.1:0),z:z+(axis==='x'?side*1.1:0)};
    if(groundHeight(approach.x,approach.z)!==paveY||buildings.some(q=>q!==b&&Math.abs(q.x-approach.x)<q.w/2+.4&&Math.abs(q.z-approach.z)<q.d/2+.4))continue;
    const width=Math.min(3.4,span-.38), height=Math.min(1.6,wall.h*2-.55), score=width+height*.2;
    if(!best||score>best.score)best={b:b.id,axis,side,x,z,y:f.y+1.28,width,height,score,span,wall:{...wall}};
   }
  }if(best)candidates.push(best);
 }
 // Farthest-point placement, one design per building, spread across the city.
 while(candidates.length&&graffitiRecords.length<graffitiAssets.length){let index=0,score=-Infinity;for(let i=0;i<candidates.length;i++){let p=candidates[i],d=graffitiRecords.length?Math.min(...graffitiRecords.map(q=>Math.hypot(q.x-p.x,q.z-p.z))):Math.hypot(p.x,p.z);if(d>score){score=d;index=i;}}const p=candidates.splice(index,1)[0];graffitiRecords.push({...p,...graffitiAssets[graffitiRecords.length],status:'pending'});}
}
chooseGraffitiWalls();
function makeGraffitiMesh(p,aspect){const w=Math.min(p.width,p.height*aspect),h=w/aspect,sign=p.axis==='x'?p.side:-p.side;const at=(u,v)=>[p.x+(p.axis==='x'?sign*u*w:0),p.y+v*h,p.z+(p.axis==='z'?sign*u*w:0)];const n=p.axis==='x'?[0,0,p.side]:[p.side,0,0],out=[];for(const [u,v] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,-.5],[.5,.5],[-.5,.5]])out.push(...at(u,v),...n,u+.5,.5-v,0,0);return out;}
// Separate lightweight decal program; the world shader is identical to the clean edition.
const paintAudit={ready:0,failed:0,draws:0,visible:0,uploads:0,shader:false};
let paintProgram=null,paintAtlas=null,paintBuffer=null,paintLoc={},paintSignature='',paintCount=0,paintLoading=false;
const PAINT_TILE=256,PAINT_SIZE=1024;
function setupPaint(){if(!realGL||fallback)return false;try{
 const vs=`attribute vec3 pos,norm;attribute vec2 uv;uniform mat4 vp;varying mediump vec3 world,normal;varying mediump vec2 tex;void main(){world=pos;normal=norm;tex=uv;gl_Position=vp*vec4(pos,1.);}`;
 const fs=`precision mediump float;varying vec3 world,normal;varying vec2 tex;uniform sampler2D atlas,city;uniform vec3 eye,fog,sun,tint,sky;uniform float day,direct;void main(){vec4 ink=texture2D(atlas,tex);float night=1.-smoothstep(.10,.48,day);vec3 base=ink.rgb*.84;vec3 n=normal;vec3 light=sky*(.18+.48*day)*.50+vec3(.026,.034,.056)+vec3(.10,.13,.19)*night*.50+tint*max(dot(n,sun),0.)*direct*.82;vec2 illum=texture2D(city,clamp((world.xz+110.)/280.,0.,1.)).rg*2.;float h=max(world.y-.22,0.);light+=night*(vec3(1.,.83,.60)*illum.r*(1.-smoothstep(3.8,9.,h))*.36+vec3(1.,.69,.36)*illum.g*(1.-smoothstep(1.5,7.,h))*.52);vec3 c=pow(clamp(base*light,0.,1.3),vec3(.83));float f=1.-exp(-length(world-eye)*(.0021+.0024*(1.-day)));gl_FragColor=vec4(mix(clamp(c,0.,1.),fog,min(f,.95)),ink.a*.94);}`;
 paintProgram=gl.createProgram();gl.attachShader(paintProgram,shader(gl.VERTEX_SHADER,vs));gl.attachShader(paintProgram,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(paintProgram);if(!gl.getProgramParameter(paintProgram,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(paintProgram));for(const k of ['pos','norm','uv'])paintLoc[k]=gl.getAttribLocation(paintProgram,k);for(const k of ['vp','atlas','city','eye','fog','sun','tint','sky','day','direct'])paintLoc[k]=gl.getUniformLocation(paintProgram,k);
 paintAtlas=gl.createTexture();gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,paintAtlas);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,PAINT_SIZE,PAINT_SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(PAINT_SIZE*PAINT_SIZE*4));paintBuffer=gl.createBuffer();paintAudit.shader=true;return true;
 }catch(e){paintProgram=null;return false;}finally{gl.activeTexture(gl.TEXTURE0);gl.useProgram(prog);}}
function paintTile(p,img){const tile=document.createElement('canvas');tile.width=tile.height=PAINT_TILE;const ctx=tile.getContext('2d',{willReadFrequently:true});const width=img.naturalWidth||img.width,height=img.naturalHeight||img.height,scale=Math.min((PAINT_TILE-8)/width,(PAINT_TILE-8)/height);const w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));ctx.drawImage(img,4,4,w,h);const data=ctx.getImageData(4,4,w,h).data;let x0=w,y0=h,x1=-1,y1=-1,clear=0;for(let y=0;y<h;y++)for(let x=0;x<w;x++){if(data[(y*w+x)*4+3]<16){clear++;continue;}x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}if(x1<x0||clear<w*h*.04)throw Error('No transparent decal');const i=graffitiRecords.indexOf(p),tx=(i%4)*PAINT_TILE,ty=Math.floor(i/4)*PAINT_TILE;const cw=x1-x0+1,ch=y1-y0+1;const mesh=makeGraffitiMesh(p,cw/ch);for(let k=0;k<mesh.length;k+=10){mesh[k+6]=(tx+4+x0+.5+mesh[k+6]*(cw-1))/PAINT_SIZE;mesh[k+7]=(ty+4+y0+.5+mesh[k+7]*(ch-1))/PAINT_SIZE;}gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,paintAtlas);gl.texSubImage2D(gl.TEXTURE_2D,0,tx,ty,gl.RGBA,gl.UNSIGNED_BYTE,tile);gl.activeTexture(gl.TEXTURE0);p.mesh=mesh;p.bounds=meshBounds(mesh);p.status='ready';paintAudit.ready++;paintAudit.uploads++;}
function localPaint(p){
 const tile=document.createElement('canvas');tile.width=320;tile.height=144;
 const c=tile.getContext('2d'),i=graffitiRecords.indexOf(p),colors=['#6bceb9','#d992aa','#a49bd7','#e7b769'];
 c.translate(161,87);c.rotate(-.055);c.transform(1,0,-.14,1,0,0);
 c.font='italic 900 76px system-ui,sans-serif';c.lineJoin='round';c.textAlign='center';
 c.lineWidth=12;c.strokeStyle='#293640';c.strokeText(p.name,0,2,272);
 c.lineWidth=5;c.strokeStyle='#f0e8d6';c.strokeText(p.name,0,0,272);
 c.fillStyle=colors[i%colors.length];c.fillText(p.name,0,0,272);
 c.beginPath();c.moveTo(-118,13);c.quadraticCurveTo(-8,8,118,14);c.quadraticCurveTo(9,17,-105,23);c.fill();
 return tile;
}

function loadNextPaint(){if(!paintProgram||paintLoading)return;const p=graffitiRecords.find(p=>p.status==='pending');if(!p)return;paintLoading=true;p.status='loading';const img=new Image();img.crossOrigin='anonymous';let done=false;const finish=()=>{if(done)return;done=true;clearTimeout(timer);if(p.status!=='ready'){try{paintTile(p,localPaint(p));}catch{p.status='unavailable';paintAudit.failed++;gl.activeTexture(gl.TEXTURE0);}}paintLoading=false;img.onload=img.onerror=null;setTimeout(loadNextPaint,350);};const timer=setTimeout(finish,12000);img.onload=()=>{if(done)return;try{paintTile(p,img);}catch(e){gl.activeTexture(gl.TEXTURE0);}finish();};img.onerror=finish;img.src=p.url;}
function drawGraffiti(planes,m,atm,eye){paintAudit.draws=0;paintAudit.visible=0;if(!paintProgram||!paintAudit.ready)return;const visible=graffitiRecords.filter(p=>p.status==='ready'&&dist(p,player)<(fastMode?42:75)&&inFrustum(p.bounds,planes)&&(p.axis==='x'?(player.z-p.z)*p.side:(player.x-p.x)*p.side)>0);if(!visible.length)return;paintAudit.visible=visible.length;const signature=visible.map(p=>p.b).join(',');gl.bindBuffer(gl.ARRAY_BUFFER,paintBuffer);if(signature!==paintSignature){const mesh=visible.flatMap(p=>p.mesh);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(mesh),gl.DYNAMIC_DRAW);paintCount=mesh.length/10;paintSignature=signature;}
 gl.useProgram(paintProgram);for(const [k,size,off] of [['pos',3,0],['norm',3,12],['uv',2,24]]){gl.enableVertexAttribArray(paintLoc[k]);gl.vertexAttribPointer(paintLoc[k],size,gl.FLOAT,false,40,off);}gl.uniformMatrix4fv(paintLoc.vp,false,m);for(const [k,v] of Object.entries({eye,fog:atm.fog,sun:atm.sun,tint:atm.tint,sky:atm.skyTint}))gl.uniform3fv(paintLoc[k],v);gl.uniform1f(paintLoc.day,atm.daylight);gl.uniform1f(paintLoc.direct,atm.direct);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,paintAtlas);gl.uniform1i(paintLoc.atlas,2);gl.uniform1i(paintLoc.city,1);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);gl.drawArrays(gl.TRIANGLES,0,paintCount);paintAudit.draws=1;gl.depthMask(true);gl.disable(gl.BLEND);for(const k of ['pos','norm','uv'])gl.disableVertexAttribArray(paintLoc[k]);gl.activeTexture(gl.TEXTURE0);gl.useProgram(prog);
}

for(const p of decorAudit.placements){if(p.kind==='busStops'){registerPublicSeats(p.originX,p.originZ,p.rot,-.32,.4975,'buswait',[-.52,.52],.50); // Add a real bench collision, approach remains open.
 const c=Math.cos(p.rot),t=Math.sin(p.rot);streetSolids.push({x:p.originX+.32*t,z:p.originZ-.32*c,w:Math.abs(c)*.94+Math.abs(t)*.18,d:Math.abs(t)*.94+Math.abs(c)*.18});}else if(p.kind==='bins')publicBins.push({x:p.originX,z:p.originZ,h:1.0});}
const streetActivitySpots={bus:publicSeats.filter(p=>p.seat.kind==='buswait'),bench:publicSeats.filter(p=>p.seat.kind==='bench'),bins:publicBins};
// Repair interaction anchors using a per-floor navigation flood from the lift corridor.
function repairAnchors(){for(const b of buildings)for(const f of b.floors){const step=.25,x0=b.x-b.w/2,z0=b.z-b.d/2,nx=Math.floor(b.w/step)+1,nz=Math.floor(b.d/step)+1,seen=new Uint8Array(nx*nz),queue=[];function add(i,j){if(i<0||j<0||i>=nx||j>=nz)return;const k=j*nx+i;if(seen[k])return;seen[k]=1;const x=x0+i*step,z=z0+j*step;if(x<=x0+.18||z<=z0+.18||x>=x0+b.w-.18||z>=z0+b.d-.18||f.solids.some(o=>hitRect(x,z,o,.20)))return;queue.push({i,j,x,z});}add(Math.round((b.x-x0)/step),Math.round((b.z-z0)/step));for(let i=0;i<queue.length;i++){const v=queue[i];add(v.i+1,v.j);add(v.i-1,v.j);add(v.i,v.j+1);add(v.i,v.j-1);}for(const o of f.objects){if(!o.actions)continue;const room=o.room||f.rooms.find(r=>Math.abs(o.x-r.x)<r.w+.01&&Math.abs(o.z-r.z)<r.d+.01);if(!room)continue;let best=null,score=Infinity;for(const v of queue){if(Math.abs(v.x-room.x)>room.w-.3||Math.abs(v.z-room.z)>room.d-.3)continue;const d=dist(v,o);if(d<score){best=v;score=d;}}if(best){o.originalX=o.x;o.originalZ=o.z;o.x=best.x;o.z=best.z;}}}}
repairAnchors();
for(const b of buildings)for(const f of b.floors)for(const seat of f.workstations){const r=seat.room;for(const back of [0,.13,-.10,.32])for(const lateral of [-.49,.49,-.64,.64,0]){if(!lateral&&back<.32)continue;const p={x:seat.x-seat.fx*back+seat.fz*lateral,z:seat.z-seat.fz*back-seat.fx*lateral,seat};if(Math.abs(p.x-r.x)>r.w-.30||Math.abs(p.z-r.z)>r.d-.30||f.solids.some(o=>hitRect(p.x,p.z,o,.225))||f.doors.some(d=>dist(p,d)<.70))continue;seat.approaches.push(p);}}
const db=gl.createBuffer(),shadowBuffer=gl.createBuffer();
const gpuIndexExt=realGL?gl.getExtension('OES_element_index_uint'):null, gpuVaoExt=realGL?gl.getExtension('OES_vertex_array_object'):null;
const gpuIndexRecords=new WeakMap(),gpuVaos=new WeakMap();
// Reuse CPU staging memory. bufferData still snapshots exactly the used prefix.
let dynamicVertices=new Float32Array(0);
function uploadDynamic(buffer, vertices){
 if(dynamicVertices.length<vertices.length){
  dynamicVertices=new Float32Array(Math.max(vertices.length,dynamicVertices.length*2,4096));
 }
 dynamicVertices.set(vertices);
 gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 gl.bufferData(gl.ARRAY_BUFFER,dynamicVertices.subarray(0,vertices.length),gl.DYNAMIC_DRAW);
}
function deleteStaticBuffer(buffer){if(!buffer)return;const index=gpuIndexRecords.get(buffer),vao=gpuVaos.get(buffer);if(vao&&gpuVaoExt)gpuVaoExt.deleteVertexArrayOES(vao);if(index?.ib)gl.deleteBuffer(index.ib);gl.deleteBuffer(buffer);gpuVaos.delete(buffer);gpuIndexRecords.delete(buffer);}const gpuAudit={originalVertices:0,uniqueVertices:0,indexedMeshes:0,bytesSaved:0,drawCalls:0,submittedVertices:0};
function uploadStatic(data){const buffer=gl.createBuffer();if(fallback)return buffer;const src=data instanceof Float32Array?data:new Float32Array(data),n=src.length/10;gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
 if(n<90||(!gpuIndexExt&&n>65535)){gl.bufferData(gl.ARRAY_BUFFER,src,gl.STATIC_DRAW);return buffer;}
 const bits=new Uint32Array(src.buffer,src.byteOffset,src.length),out=new Float32Array(src.length),ob=new Uint32Array(out.buffer),indices=new Uint32Array(n),heads=new Map(),next=new Int32Array(n);let u=0;
 for(let i=0;i<n;i++){let off=i*10,h=2166136261;for(let k=0;k<10;k++)h=Math.imul(h^bits[off+k],16777619);let j=heads.get(h);while(j!==undefined&&j>=0){let equal=true;for(let k=0;k<10;k++)if(ob[j*10+k]!==bits[off+k]){equal=false;break;}if(equal)break;j=next[j];}if(j===undefined||j<0){j=u++;next[j]=heads.get(h)??-1;heads.set(h,j);for(let k=0;k<10;k++)ob[j*10+k]=bits[off+k];}indices[i]=j;}
 const use16=u<=65536,idx=use16?new Uint16Array(indices):indices;const cost=u*40+idx.byteLength;if(cost>=src.byteLength||(!use16&&!gpuIndexExt)){gl.bufferData(gl.ARRAY_BUFFER,src,gl.STATIC_DRAW);return buffer;}
 gl.bufferData(gl.ARRAY_BUFFER,out.subarray(0,u*10),gl.STATIC_DRAW);const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,idx,gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);gpuIndexRecords.set(buffer,{ib,n,type:use16?gl.UNSIGNED_SHORT:gl.UNSIGNED_INT});gpuAudit.originalVertices+=n;gpuAudit.uniqueVertices+=u;gpuAudit.indexedMeshes++;gpuAudit.bytesSaved+=src.byteLength-cost;return buffer;
}
function meshBounds(data){let a=[Infinity,Infinity,Infinity],b=[-Infinity,-Infinity,-Infinity];for(let i=0;i<data.length;i+=10)for(let j=0;j<3;j++){a[j]=Math.min(a[j],data[i+j]);b[j]=Math.max(b[j],data[i+j]);}return {a,b};}
// World-space illumination atlas: all lamps are baked once, never chosen by camera position.
const businessBuildings=buildings.filter(b=>['work','shop','cafe','library','gym'].includes(b.type)||b.kiosk||b.bank||b.mcd||b.church);
const hoursByType={work:[480,1080],shop:[480,1260],cafe:[480,1320],library:[540,1140],gym:[420,1320]};
const businessAudit={opened:0,closed:0,staffOpened:0,staffClosed:0,automaticOpened:0,automaticClosed:0,rejected:0,evacuations:0,atlasUpdates:0};
for(const b of businessBuildings){const k=b.id%3*30;let [open,close]=b.church?[480,1200]:b.aurora?[480,1260]:b.civic?[540,1020]:b.bank?[510,1050]:b.mcd?[420,1380]:b.panoramic?[480,1140]:b.kiosk?[420+k,1260+k]:hoursByType[b.type]||[480,1140];if(!b.aurora&&!b.civic&&!b.bank&&!b.mcd&&!b.panoramic&&!b.kiosk&&!b.church){open+=k;close-=k;}if(b.name==='Офис Northline'){open=450;close=1200;}if(b.name==='Кофейня на углу'){open=480;close=1290;}b.business={open,close,phase:'open',lights:true,staff:[],keeper:null,lastEmployee:null};}
function businessHours(b){return b?.business?fmtNpcTime(b.business.open)+'–'+fmtNpcTime(b.business.close):'';}
function publicHours(b){return !b?.business||(minutes>=b.business.open&&minutes<b.business.close&&b.business.phase==='open');}
function businessEntry(b,n){if(!b?.business)return true;const h=b.business;if(publicHours(b))return true;return !!(n&&n.work?.building===b&&minutes>=h.open-15&&minutes<h.open&&(h.phase==='staff'||h.keeper===n));}
function businessPlan(b,n){if(!b?.business||publicHours(b))return true;const h=b.business;return !!(n&&n.work?.building===b&&minutes>=h.open-100&&minutes<h.open);}
const LIGHT_SIZE=512,LIGHT_WORLD=280,LIGHT_MIN=-110;
const lightAudit={lamps:lampRecords.length,windows:0,litWindows:0,windowQuads:0,textureSize:LIGHT_SIZE};
function windowPower(b,f,i){const v=((Math.imul(b.id+11,73)^Math.imul(f.f+3,137)^Math.imul(i+5,193))>>>0)%100;if(b.kiosk||b.bank||b.mcd||b.aurora||b.station)return .94;if(b.privateHouse)return v<68?(.68+(v%7)*.045):(.30+(v%5)*.025);return v<(b.type==='residence'||b.type==='home'?68:83)?(.68+(v%7)*.045):0;}
let cachedStreetLight=null,cachedLampCores=null;
function buildCityLightAtlas(initial=true){
 const street=cachedStreetLight||new Float32Array(LIGHT_SIZE*LIGHT_SIZE);
 const cores=cachedLampCores||new Float32Array(street.length);
 const windows=new Float32Array(street.length),windowSpill=new Float32Array(street.length),step=LIGHT_WORLD/LIGHT_SIZE;
 function splat(arr,x,z,r,power,dx=0,dz=0){const i0=Math.max(0,Math.floor((x-r-LIGHT_MIN)/step)),i1=Math.min(LIGHT_SIZE-1,Math.ceil((x+r-LIGHT_MIN)/step)),j0=Math.max(0,Math.floor((z-r-LIGHT_MIN)/step)),j1=Math.min(LIGHT_SIZE-1,Math.ceil((z+r-LIGHT_MIN)/step));for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){let a=LIGHT_MIN+(i+.5)*step-x,c=LIGHT_MIN+(j+.5)*step-z,q=Math.hypot(a,c)/r;if(q>=1)continue;let dir=dx||dz?clamp((a*dx+c*dz+.8)/1.6,0,1):1;let fall=(1-q*q);arr[j*LIGHT_SIZE+i]+=power*fall*fall*dir;}}
 if(!cachedStreetLight){
  for(const l of lampRecords){
   const park=l.model==='park',dx=l.dx||0,dz=l.dz||0;
   splat(street,l.headX,l.headZ,park?7.8:13,park?1.05:1.42);
   splat(cores,l.headX+dx*.95,l.headZ+dz*.95,park?3.6:5.8,park?.96:1.20);
  }
  cachedStreetLight=street;
  cachedLampCores=cores;
 }
 for(const b of buildings)for(const f of b.floors){for(let i=0;i<f.windows.length;i++){const w=f.windows[i];if(initial){w.light=windowPower(b,f,i);lightAudit.windows++;if(w.light)lightAudit.litWindows++;}if(!w.light||b.business?.lights===false)continue;const dx=w.axis==='z'?w.side:0,dz=w.axis==='x'?w.side:0;const y=w.y-base;const power=w.light*(b.kiosk?.83:.62)/(1+y*.35);splat(windows,w.x+dx*.22,w.z+dz*.22,4.8+Math.min(y,8)*.35,power,dx,dz);
  if(y<4) splat(windowSpill,w.x+dx*.72,w.z+dz*.72,2.8,power*1.2,dx,dz);
 }
 // Each pane gets the same light as its own window, including distant opaque LOD.
 if(initial)for(const w of f.windows){for(let j=w.glassStart+9;j<w.glassEnd;j+=10)f.glassMesh[j]=(b.privateHouse?14:b.mcd||b.aurora?12:10)+w.light;lightAudit.windowQuads+=(w.glassEnd-w.glassStart)/60;}}

 const bytes=new Uint8Array(street.length*4);for(let k=0;k<street.length;k++){bytes[k*4]=Math.round(clamp(street[k]/2,0,1)*255);bytes[k*4+1]=Math.round(clamp(windows[k]/2,0,1)*255);bytes[k*4+2]=Math.round(clamp(cores[k]/2,0,1)*255);bytes[k*4+3]=Math.round(clamp(windowSpill[k]/2,0,1)*255);}
 return bytes;
}
const cityLightData=buildCityLightAtlas();let cityLightTexture=null;
if(realGL){cityLightTexture=gl.createTexture();gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,LIGHT_SIZE,LIGHT_SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,cityLightData);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0);}
function sampleCityLight(x,z){const i=clamp(Math.floor((x-LIGHT_MIN)/LIGHT_WORLD*LIGHT_SIZE),0,LIGHT_SIZE-1),j=clamp(Math.floor((z-LIGHT_MIN)/LIGHT_WORLD*LIGHT_SIZE),0,LIGHT_SIZE-1),k=(j*LIGHT_SIZE+i)*4;return [cityLightData[k]*2/255,cityLightData[k+1]*2/255];}
function refreshBusinessLighting(){cityLightData.set(buildCityLightAtlas(false));businessAudit.atlasUpdates++;if(realGL){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,LIGHT_SIZE,LIGHT_SIZE,gl.RGBA,gl.UNSIGNED_BYTE,cityLightData);gl.activeTexture(gl.TEXTURE0);}}
let lastLightBuilding=undefined,lastLightPower=-1;function interiorLight(b){const power=b?.business?.lights===false?0:1;if(lastLightBuilding!==b){gl.uniform4f(loc.uInteriorBox,b?.x||0,b?.z||0,b?b.w/2:0,b?b.d/2:0);lastLightBuilding=b;}if(lastLightPower!==power){gl.uniform1f(loc.uBuildingPower,power);lastLightPower=power;}}
// Signal infrastructure: every regulated incoming road has a facing motor signal
// and a pair of pedestrian heads at the actual crossing. All model parts share a local frame.
const trafficHeads=[],signalPoles=[],signalApproaches=[],signalAudit={missing:[],staticTriangles:0,uploads:0,activeTriangles:0};
const signalMetal=rgb('606a70'),signalDark=rgb('20272b'),signalTrim=rgb('343e43'),signalRubber=rgb('11191c');
function signalTube(x,z,y0,y1,r0,r1,color,N=12,out=S){for(let i=0;i<N;i++){const a=i*2*Math.PI/N,b=(i+1)*2*Math.PI/N,point=(t,y,r)=>[x+r*Math.cos(t),y,z+r*Math.sin(t)],p=point(a,y0,r0),q=point(b,y0,r0),r=point(b,y1,r1),s=point(a,y1,r1);quad(p,q,r,s,norm([Math.cos((a+b)/2),(r0-r1)/(y1-y0),Math.sin((a+b)/2)]),color,0,out);tri([x,y1,z],s,r,[0,1,0],color,0,out);}}
function signalHead(x,y,z,fx,fz,axis,nx,nz,arm,side){
 const ped=axis==='ped',w=ped?.32:.36,h=ped?.66:1.06,depth=.27,angle=Math.atan2(-fx,fz),u=[fz,0,-fx],f=[fx,0,fz];
 const point=(a,b,c)=>[x+a*u[0]+c*f[0],y+b,z+a*u[2]+c*f[2]],normal=(a,b,c)=>[a*u[0]+c*f[0],b,a*u[2]+c*f[2]];
 const block=(a,b,c,W,H,D,col)=>{const p=point(a,b,c);box(...p,W,H,D,col,0,S,angle);};
 // Moulded chamfered polycarbonate housing and a continuous gasket, not stacked boxes.
 const oct=(W,H,r)=>[[-W/2+r,-H/2],[W/2-r,-H/2],[W/2,-H/2+r],[W/2,H/2-r],[W/2-r,H/2],[-W/2+r,H/2],[-W/2,H/2-r],[-W/2,-H/2+r]];
 function shell(W,H,r,d0,d1,col){const p=oct(W,H,r);for(let i=0;i<p.length;i++){const a=p[i],b=p[(i+1)%p.length],nn=norm(normal(b[1]-a[1],a[0]-b[0],0));quad(point(...a,d0),point(...b,d0),point(...b,d1),point(...a,d1),nn,col);tri(point(0,0,d0),point(...b,d0),point(...a,d0),normal(0,0,-1),col);tri(point(0,0,d1),point(...a,d1),point(...b,d1),normal(0,0,1),col);}}
 if(!ped)shell(w+.13,h+.13,.055,-.103,-.075,signalRubber);
 shell(w,h,.038,-depth/2,depth/2,signalDark);shell(w-.026,h-.026,.029,depth/2+.002,depth/2+.012,signalTrim);
 // Rear bracket, cable entry and two stainless fasteners.
 block(0,-h*.30,-.178,.16,.09,.10,signalMetal);block(0,h*.30,-.178,.16,.09,.10,signalMetal);
 block(0,0,-depth/2-.009,w-.065,h-.10,.018,signalRubber);
 for(const a of [-1,1])for(const b of [-1,1])block(a*(w/2-.048),b*(h/2-.075),-depth/2-.022,.026,.026,.014,signalMetal);
 for(let j=0;j<4;j++)block(0,-h*.15+j*.042,-depth/2-.022,w*.46,.015,.012,signalTrim);
 const colors=ped?['red','green']:['red','yellow','green'],active={},detail={};
 const ring=(out,cy,r0,r1,d0,d1,c,N=20)=>{for(let j=0;j<N;j++){const a=j*2*Math.PI/N,b=(j+1)*2*Math.PI/N,p=(t,r,d)=>point(Math.cos(t)*r,cy+Math.sin(t)*r,d);quad(p(a,r0,d0),p(b,r0,d0),p(b,r1,d1),p(a,r1,d1),norm(normal(Math.cos((a+b)/2),Math.sin((a+b)/2),.5)),c,0,out);}};
 function disk(out,a,cy,r,d,col,glow=0,N=18){for(let j=0;j<N;j++){const t=j*2*Math.PI/N,k=(j+1)*2*Math.PI/N;tri(point(a,cy,d+.002),point(a+r*Math.cos(t),cy+r*Math.sin(t),d),point(a+r*Math.cos(k),cy+r*Math.sin(k),d),normal(0,0,1),col,glow,out);}}
 function line(out,a,b,W,c,d){const dx=b[0]-a[0],dy=b[1]-a[1],l=Math.hypot(dx,dy),ox=-dy/l*W/2,oy=dx/l*W/2;quad(point(a[0]+ox,a[1]+oy,d),point(a[0]-ox,a[1]-oy,d),point(b[0]-ox,b[1]-oy,d),point(b[0]+ox,b[1]+oy,d),normal(0,0,1),c,-6,out);}
 for(let i=0;i<colors.length;i++){const c=colors[i],cy=(colors.length-1-2*i)*(ped?.15:.172),r=ped?.115:.137,front=depth/2+.013,glass=front+.028,dim=rgb(c==='red'?'4b2527':c==='yellow'?'514623':'224438');active[c]=[];detail[c]=[];
  if(!ped){ring(S,cy,r+.014,r+.010,front,front+.027,signalRubber);ring(S,cy,r+.010,r-.006,front+.027,glass,signalTrim);disk(S,0,cy,r-.006,glass,dim);}
  else {block(0,cy,front+.009,.255,.255,.018,signalRubber);block(0,cy,front+.021,.226,.226,.008,dim);}
  // Visor wraps around the upper half; its inner and outer skins close at the lip and sides.
  const len=ped?.145:.22,rad=r+.012,N=10;for(let j=0;j<N;j++){const a=-.12+j*(Math.PI+.24)/N,b=-.12+(j+1)*(Math.PI+.24)/N,p=(t,R,D)=>point(R*Math.cos(t),cy+R*Math.sin(t),D),v=(t)=>normal(Math.cos(t),Math.sin(t),0);quad(p(a,rad,front),p(b,rad,front),p(b,rad,front+len),p(a,rad,front+len),v((a+b)/2),signalDark);quad(p(b,rad-.014,front),p(a,rad-.014,front),p(a,rad-.014,front+len),p(b,rad-.014,front+len),v((a+b)/2).map(v=>-v),signalRubber);quad(p(a,rad-.014,front+len),p(a,rad,front+len),p(b,rad,front+len),p(b,rad-.014,front+len),normal(0,0,1),signalTrim);if(j===0||j===N-1){const t=j===0?a:b;quad(p(t,rad-.014,front),p(t,rad,front),p(t,rad,front+len),p(t,rad-.014,front+len),normal(0,-1,0),signalDark);}}
  const lit=rgb(c==='red'?'ff3b32':c==='yellow'?'ffd239':'46f582');
  if(!ped){disk(active[c],0,cy,r-.007,glass+.005,lit,-6,20);const bright=rgb(c==='red'?'ffaba0':c==='yellow'?'fff4a6':'b1ffca');for(let a=-4;a<=4;a++)for(let b=-4;b<=4;b++){const px=a*.025,py=b*.025;if(px*px+py*py>(r-.024)**2)continue;disk(detail[c],px,cy+py,.006,glass+.010,bright,-6,5);}}
  else {const d=front+.03,head=[0,cy+.073];disk(active[c],head[0],head[1],.019,d,lit,-6,12);line(active[c],[0,cy+.046],[0,cy-.018],.030,lit,d);if(c==='red'){for(const sign of [-1,1]){line(active[c],[0,cy+.038],[sign*.041,cy-.006],.017,lit,d);line(active[c],[0,cy-.012],[sign*.022,cy-.087],.019,lit,d);}}else{line(active[c],[0,cy+.04],[-.045,cy+.007],.017,lit,d);line(active[c],[0,cy+.035],[.044,cy+.014],.017,lit,d);line(active[c],[0,cy-.012],[-.052,cy-.082],.019,lit,d);line(active[c],[0,cy-.012],[.053,cy-.061],.019,lit,d);}}
 }
 const head={id:trafficHeads.length,x,y,z,fx,fz,axis,nx,nz,arm,side,active,detail};trafficHeads.push(head);return head;
}
function signalPole(x,z,g,height){const p={x,z,g,height};signalPoles.push(p);const steel=signalMetal;
 box(x,g+.045,z,.36,.09,.36,rgb('969f9c'));signalTube(x,z,g+.09,g+.20,.116,.094,signalDark);signalTube(x,z,g+.20,g+height,.067,.046,steel);signalTube(x,z,g+height,g+height+.04,.046,.027,signalTrim);box(x,g+.43,z+.058,.092,.23,.016,signalTrim);
 for(const a of [-1,1])for(const b of [-1,1]){box(x+a*.125,g+.105,z+b*.125,.035,.027,.035,steel);}
 streetSolids.push({x,z,w:.18,d:.18});return p;}
const signalGeometryStart=S.length;
const signalSites=new Map();for(const x of roads)for(const z of roads)signalSites.set(suburbKey(x,z),{x,z});for(const n of suburbJunctions)signalSites.set(suburbKey(n.x,n.z),n);
for(const {x,z} of signalSites.values()){const baseArms=roads.includes(x)&&roads.includes(z)?[[1,0],[-1,0],[0,1],[0,-1]].filter(([dx,dz])=>dx===1?(x<90||x===90&&eastConnections.includes(z)):dx===-1?x>-90:dz===1?z<90:z>-90):[];const arms=suburbSignalArms(x,z,baseArms);if(arms.length<3)continue;
 for(const [dx,dz] of arms){const arm=dx+','+dz,rx=-dz,rz=dx,heads=[],poles=[];
  for(const side of [1,-1]){let pos=null;for(const along of [8.7,9.5,10.5,11.5]){for(const lateral of [6.15,6.7,7.25]){const px=x+dx*along+rx*lateral*side,pz=z+dz*along+rz*lateral*side;if(!cityBounds(px,pz)||mainRoadAt(px,pz)||civicRoadAt(px,pz)||suburbRoadAt(px,pz)||streetSolids.some(o=>hitRect(px,pz,o,.39))||buildings.some(b=>Math.abs(px-b.x)<b.w/2+.65&&Math.abs(pz-b.z)<b.d/2+.65))continue;pos={x:px,z:pz,g:groundHeight(px,pz)};break;}if(pos)break;}
   if(!pos){signalAudit.missing.push({x,z,arm,side});continue;}
   const {x:px,z:pz,g}=pos;const pole=signalPole(px,pz,g,side===1?4.12:2.64);pole.side=side;pole.arm=arm;poles.push(pole);
   if(side===1){const fx=dx,fz=dz;const hx=px+fx*.19,hz=pz+fz*.19;heads.push(signalHead(hx,g+3.51,hz,fx,fz,dx?'x':'z',x,z,arm,side));}
   const fx=-rx*side,fz=-rz*side;heads.push(signalHead(px+fx*.19,g+2.14,pz+fz*.19,fx,fz,'ped',x,z,arm,side));
  }
  // Stop line across the incoming lane only; lies before the existing zebra.
  const sx=x+dx*7.52+rx*2.5,sz=z+dz*7.52+rz*2.5;streetDecalQuad(sx,sz,dx?.18:4.7,dx?4.7:.18,col.white,roadY+.022);
  signalApproaches.push({x,z,arm,heads,poles,dx,dz});
 }
}
// Each incoming lane has a near head AND an independently oriented far-side repeater.
// Four-way approaches share back-to-back housings on the existing tall poles.
// At T junctions a repeater uses a far-side transverse pole, never an imaginary road arm.
for(const a of signalApproaches){
 const others=signalApproaches.filter(b=>b.x===a.x&&b.z===a.z),opposite=others.find(b=>b.dx===-a.dx&&b.dz===-a.dz),primary=a.heads.find(h=>h.axis!=='ped');
 let pole=opposite?.poles.find(p=>p.side===1);
 if(!pole){const candidates=others.flatMap(b=>b.poles).filter(p=>(p.x-a.x)*a.dx+(p.z-a.z)*a.dz<-5);candidates.sort((p,q)=>(q.height-p.height)||((p.x-a.x)*a.dx+(p.z-a.z)*a.dz)-((q.x-a.x)*a.dx+(q.z-a.z)*a.dz));pole=candidates[0];}
 if(!pole||!primary){signalAudit.missing.push({x:a.x,z:a.z,arm:a.arm,repeater:true});continue;}
 if(pole.height<4.12){signalTube(pole.x,pole.z,pole.g+pole.height,pole.g+4.12,.049,.046,signalMetal);signalTube(pole.x,pole.z,pole.g+4.12,pole.g+4.16,.046,.027,signalTrim);pole.height=4.12;}
 const off=opposite?.poles.includes(pole) ? .21 : .35,hy=pole.g+3.51;
 const hx=pole.x+a.dx*off,hz=pole.z+a.dz*off;
 if(off>.25){const mx=(hx+pole.x)/2,mz=(hz+pole.z)/2;box(mx,hy,mz,a.dx?off:.10,.105,a.dz?off:.10,signalMetal);}
 const h=signalHead(hx,hy,hz,a.dx,a.dz,a.dx?'x':'z',a.x,a.z,a.arm,2);h.repeater=true;a.heads.push(h);a.repeater=h;
}
signalAudit.repeaters=trafficHeads.filter(h=>h.repeater).length;
signalAudit.staticTriangles=(S.length-signalGeometryStart)/30;
// Choose ATM sites after parking, roads, buildings and other street fixtures have been placed.
for(const [x,z,dx,dz] of [
 [-83.3,-66,1,0],[-51.7,65,-1,0],[-6.7,-65,-1,0],[6.7,24,1,0],
 [83.3,66,-1,0],[97.2,16,1,0],[127.4,-19,-1,0],[154,52.1,0,1]
]){
 for(const shift of [0,1.5,-1.5,3,-3,4.5,-4.5]){
  if(placeStreetATM(x+shift*dz,z+shift*dx,dx,dz))break;
 }
}
// Count and allocate exact-sized typed chunks; avoid another huge array of JS numbers.
const streetChunks=[];
function packStreetChunks(sources){
 const bins=new Map();
 const keyFor=(a,i)=>Math.floor((a[i]+a[i+10]+a[i+20])/67.5)+','+Math.floor((a[i+2]+a[i+12]+a[i+22])/67.5);
 for(const a of sources)for(let i=0;i<a.length;i+=30){const key=keyFor(a,i);let b=bins.get(key);if(!b)bins.set(key,b={length:0,offset:0,data:null});b.length+=30;}
 for(const b of bins.values())b.data=new Float32Array(b.length);
 for(const a of sources)for(let i=0;i<a.length;i+=30){const b=bins.get(keyFor(a,i));for(let k=0;k<30;k++)b.data[b.offset+k]=a[i+k];b.offset+=30;}
 return bins;
}
if(!fallback){
 const bins=packStreetChunks([...packedSuburbStreet,S]);
 packedSuburbStreet.length=0;S.length=0;
 for(const [key,b] of bins){const ar=b.data;streetChunks.push({buffer:uploadStatic(ar),count:ar.length,bounds:meshBounds(ar)});bins.delete(key);}
}else{packedSuburbStreet.length=0;S.length=0;}
function appendShellGlass(out,glass){
 const seen=new Set();
 for(let i=0;i+29<glass.length;i+=30){
  const corners=[i,i+10,i+20];
  const key=corners.map(k=>glass.slice(k,k+3).map(x=>Math.round(x*100000)).join(',')).sort().join('|');
  if(seen.has(key))continue;
  seen.add(key);
  for(const k of corners)out.push(glass[k],glass[k+1],glass[k+2],glass[k+3],glass[k+4],glass[k+5],.32,.40,.46,glass[k+9]);
 }
}
// Suburban interiors use a bounded GPU cache. The full, unchanged mesh stays
// available in typed CPU memory; only currently nearby houses occupy GPU memory.
const privateInteriorCache=new Map();
const privateInteriorAudit={uploads:0,evictions:0,bytes:0,shellDraws:0,fullDraws:0};
// Retail has a separate bounded lazy buffer cache, so a large storefront
// cannot evict all the nearby house interiors or monopolize GPU memory.
const retailInteriorCache=new Map(),retailRenderAudit={uploads:0,evictions:0,bytes:0,sourceTriangles:0,detailTriangles:0,sections:0,shellDraws:0,fullDraws:0,hiddenSections:0,hiddenTriangles:0};
function retailInteriorBuffer(part){
 if(!part.retailData)return part.buffer;
 if(retailInteriorCache.has(part)){retailInteriorCache.delete(part);retailInteriorCache.set(part,part.buffer);return part.buffer;}
 const data=part.retailData,cap=fastMode?12*1048576:32*1048576,limit=fastMode?18:42;
 while(retailInteriorCache.size&&(retailInteriorCache.size>=limit||retailRenderAudit.bytes+data.byteLength>cap)){
  const victim=retailInteriorCache.keys().next().value;deleteStaticBuffer(victim.buffer);victim.buffer=null;retailInteriorCache.delete(victim);retailRenderAudit.bytes-=victim.retailData.byteLength;retailRenderAudit.evictions++;
 }
 part.buffer=uploadStatic(data);retailInteriorCache.set(part,part.buffer);retailRenderAudit.bytes+=data.byteLength;retailRenderAudit.uploads++;return part.buffer;
}
function retailDetailDistance(){return fastMode?8:megaMode?44:maxMode?36:highMode?30:22;}
function retailShellOnly(b,inside,eye,edgeDist){
 if(b===inside)return false;
 // All retail entrances and windows face +Z; the other three faces are solid.
 // Use the actual camera eye, not its heading or the player's body position.
 if(!b.station&&eye[2]<b.entryZ-.10)return true;
 if(b.station&&Math.abs(eye[0]-b.x)<b.w/2-.10&&Math.abs(eye[2]-b.z)>b.d/2+.10)return true;
 return edgeDist>retailDetailDistance();
}
function privateInteriorLimit(){return fastMode?20:48;}
function privateInteriorBuffer(f){
 if(!f.privateInteriorData)return f.buffer;
 if(privateInteriorCache.has(f)){privateInteriorCache.delete(f);privateInteriorCache.set(f,f.buffer);return f.buffer;}
 while(privateInteriorCache.size>=privateInteriorLimit()){
  const victim=privateInteriorCache.keys().next().value;
  deleteStaticBuffer(victim.buffer);privateInteriorAudit.bytes-=victim.privateInteriorData.byteLength;
  victim.buffer=null;privateInteriorCache.delete(victim);privateInteriorAudit.evictions++;
 }
 // Avoid expensive per-frame index construction on a newly visible house.
 f.buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,f.buffer);
 gl.bufferData(gl.ARRAY_BUFFER,f.privateInteriorData,gl.STATIC_DRAW);
 privateInteriorCache.set(f,f.buffer);privateInteriorAudit.uploads++;privateInteriorAudit.bytes+=f.privateInteriorData.byteLength;
 return f.buffer;
}
function privateHouseDetailDistance(){return fastMode?5:megaMode||maxMode||highMode?14:10;}
// Separate only explicitly recorded furnishing spans. Structural walls, ceilings,
 // exterior glass and shared halls remain in the common mesh.
function splitRoomMeshes(data,rooms){
 const spans=rooms.filter(r=>Number.isInteger(r.renderStart)&&Number.isInteger(r.renderEnd)&&r.renderEnd>r.renderStart).sort((a,b)=>a.renderStart-b.renderStart);
 if(!spans.length)return null;
 let prev=0,used=0;
 for(const r of spans){if(r.renderStart<prev||r.renderEnd>data.length||r.renderStart%30||r.renderEnd%30)throw Error('Invalid room mesh span');prev=r.renderEnd;used+=r.renderEnd-r.renderStart;}
 const source=data instanceof Float32Array?data:new Float32Array(data),common=new Float32Array(source.length-used),parts=[];
 let read=0,write=0;
 for(const r of spans){
  const gap=source.subarray(read,r.renderStart);common.set(gap,write);write+=gap.length;
  const detail=source.subarray(r.renderStart,r.renderEnd);
  parts.push({room:r,data:detail,count:detail.length,bounds:meshBounds(detail),buffer:null});read=r.renderEnd;
 }
 common.set(source.subarray(read),write);
 return {common,parts};
}
function createRoomRenderBuffers(b,f,data){
 const split=splitRoomMeshes(data,(b.centralRetail||b.station)?(f.retailRenderSpans||[]):f.rooms);
 if(!split)return data;
 f.roomRenderParts=split.parts;f.commonCount=split.common.length;
 for(const part of split.parts){
  if(b.privateHouse){part.privateInteriorData=part.data;}else if((b.centralRetail||b.station)){part.retailData=part.data;retailRenderAudit.sections++;retailRenderAudit.detailTriangles+=part.count/30;}else part.buffer=uploadStatic(part.data);
  part.data=null;
 }
 return split.common;
}
for(const b of buildings)for(const f of b.floors){
 const trimStart=f.mesh.length;
 if(!b.church&&!f.packedHouse)modertonInteriorTrim(b,f,(a,c,d,e,n,col)=>e?quad(a,c,d,e,n,col,0,f.mesh):tri(a,c,d,n,col,0,f.mesh),rgb);
 if((b.centralRetail||b.station)&&f.mesh.length>trimStart)f.retailRenderSpans.push({name:'interior trim',renderStart:trimStart,renderEnd:f.mesh.length});
 f.bounds=meshBounds(f.mesh);f.count=f.mesh.length;if((b.centralRetail||b.station))retailRenderAudit.sourceTriangles+=f.count/30;
const common=!fallback?createRoomRenderBuffers(b,f,f.mesh):f.mesh;
if(b.privateHouse&&!fallback){f.privateInteriorData=common instanceof Float32Array?common:new Float32Array(common);f.buffer=null;}else f.buffer=uploadStatic(common);if(!fallback){const shell=f.packedHouse?Array.from(f.mesh.subarray(0,f.shellEnd)).concat(Array.from(f.mesh.subarray(f.shellTail))):f.mesh.slice(0,f.shellEnd).concat((b.centralRetail||b.station)?[]:f.mesh.slice(f.shellTail));appendShellGlass(shell,(b.centralRetail||b.station)?f.glassMesh.slice(0,f.exteriorGlassEnd):f.glassMesh);for(const d of f.doors)if(d.entry)emitDoor(d,shell);f.shellCount=shell.length;f.shellBounds=meshBounds(shell);f.shellBuffer=uploadStatic(shell);}f.mesh=null;
 if((b.centralRetail||b.station)&&!fallback){
  const exterior=f.glassMesh.slice(0,f.exteriorGlassEnd),detail=f.glassMesh.slice(f.exteriorGlassEnd);
  f.glassBuffer=uploadStatic(exterior);f.glassCount=exterior.length;
  if(detail.length)f.retailGlassPart={retailData:new Float32Array(detail),count:detail.length,bounds:meshBounds(detail),buffer:null};
 }else{f.glassBuffer=uploadStatic(f.glassMesh);f.glassCount=f.glassMesh.length;}
 f.glassMesh=null;}
for(const b of buildings)if(b.occludingWalls)b.occludingWalls=mergeOccludingWalls(b.occludingWalls);
function frustum(m){const result=[];for(const k of [0,1,2])for(const sign of [-1,1])result.push([m[3]+sign*m[k],m[7]+sign*m[k+4],m[11]+sign*m[k+8],m[15]+sign*m[k+12]]);return result;}
// Opaque facade rectangles are separate from gameplay geometry.
function registerOccludingWall(building,floor,x,y,z,w,h,d){
 if(fallback||floor.shellEnd!==undefined)return;
 const axis=w<d?0:2, depth=axis===0?w:d, span=axis===0?d:w;
 if(depth>.32||span<2||h<1.25)return;
 const along=axis===0?z:x,center=axis===0?x:z;
 (building.occludingWalls??=[]).push({
  axis,center,depth,minU:along-span/2,maxU:along+span/2,minY:y-h/2,maxY:y+h/2
 });
}
function mergeOccludingWalls(walls){
 const groups=new Map();
 for(const wall of walls){
  const key=[wall.axis,wall.center,wall.depth,wall.minU,wall.maxU].join(',');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(wall);
 }
 const merged=[];
 for(const group of groups.values()){
  group.sort((a,b)=>a.minY-b.minY);
  let previous=null;
  for(const wall of group){
   if(previous&&wall.minY<=previous.maxY)previous.maxY=Math.max(previous.maxY,wall.maxY);
   else{previous={...wall};merged.push(previous);}
  }
 }
 return merged;
}
const OCCLUSION_MARGIN=.06;
function cameraOccluders(eye,m,planes,inside=null){
 const result=[];
 for(const building of buildings){
  if(building!==inside&&dist(building,player)>28)continue;
  const walls=building.occludingWalls||[];
  // Use actual opaque interior wall boxes, not a room's bounding box.
  // Door/window openings were emitted as separate wall segments and stay open.
  let candidates=walls;
  if(building===inside){
   const floor=building.floors[player.floor||0];
   const internal=[];
   for(const o of floor?.opaqueBoxes||[]){
    if(o.kind!=='wall')continue;
    const W=o.w*2,D=o.d*2,H=o.h*2,axis=W<D?0:2,depth=axis===0?W:D,span=axis===0?D:W,along=axis===0?o.z:o.x;
    if(depth>.32||span<.45||H<.25)continue;
    internal.push({axis,center:axis===0?o.x:o.z,depth,minU:along-span/2,maxU:along+span/2,minY:o.y-o.h,maxY:o.y+o.h});
   }
   // A closed leaf can occlude objects but never assumes the whole doorway is closed.
   for(const d of floor?.doors||[]){
    if(d.open>.001||d.target!==0)continue;
    for(const o of doorLeaves(d)){
     const axis=d.axis==='z'?0:2,along=axis===0?o.z:o.x,span=axis===0?o.d:o.w;
     if(span<.10)continue;
     internal.push({axis,center:axis===0?o.x:o.z,depth:.09,minU:along-span,maxU:along+span,minY:floor.y+(d.panelBottom??.044),maxY:floor.y+(d.panelTop??2.12)});
    }
   }
   candidates=walls.concat(internal);
  }
  for(const wall of candidates){
   const {axis,center,depth,minU,maxU,minY,maxY}=wall;
   const along=2-axis,direction=Math.sign(center-eye[axis]);
   const plane=center-direction*depth/2,distance=(plane-eye[axis])*direction;
   if(distance<.4||maxU-minU<=OCCLUSION_MARGIN*2||maxY-minY<=OCCLUSION_MARGIN*2)continue;
   if(!boxInFrustum(planes,axis===0?plane:minU,minY,axis===0?minU:plane,
                               axis===0?plane:maxU,maxY,axis===0?maxU:plane))continue;
   // Reject faces cut by the camera near plane.
   const nearDepth=m[axis*4+3]*plane+m[along*4+3]*(m[along*4+3]>0?minU:maxU)
     +m[7]*(m[7]>0?minY:maxY)+m[15];
   if(nearDepth<=VIEW_NEAR+.04)continue;
   result.push({...wall,along,direction,distance,score:(maxU-minU)*(maxY-minY)/(distance*distance)});
  }
 }
 result.sort((a,b)=>b.score-a.score);
 return result.slice(0,inside?48:24);
}
function projectedIntervalFits(min,max,origin,near,far,wallMin,wallMax){
 const lower=origin+(min-origin)*(min<origin?near:far);
 const upper=origin+(max-origin)*(max>origin?near:far);
 return lower>=wallMin+OCCLUSION_MARGIN&&upper<=wallMax-OCCLUSION_MARGIN;
}
function wallHidesBounds(wall,bounds,eye){
 const {axis,along,direction,distance}=wall;
 const {a,b}=bounds;
 const closest=((direction>0?a[axis]:b[axis])-eye[axis])*direction;
 if(closest<=distance+.05)return false;
 const furthest=((direction>0?b[axis]:a[axis])-eye[axis])*direction;
 const near=distance/closest,far=distance/furthest;
 return projectedIntervalFits(a[along],b[along],eye[along],near,far,wall.minU,wall.maxU)
     && projectedIntervalFits(a[1],b[1],eye[1],near,far,wall.minY,wall.maxY);
}
function inFrustum(bounds,planes){
 const {a,b}=bounds;
 return boxInFrustum(planes,a[0],a[1],a[2],b[0],b[1],b[2]);
}
function boxInFrustum(planes,minX,minY,minZ,maxX,maxY,maxZ){
 for(const p of planes){
  const distance=p[0]*(p[0]>0?maxX:minX)+p[1]*(p[1]>0?maxY:minY)+p[2]*(p[2]>0?maxZ:minZ)+p[3];
  if(!(distance>=0))return false;
 }
 return true;
}
// Buildings can be rejected as a group before testing their individual floors.
const buildingRenderBounds=new WeakMap();
function renderBoundsFor(b){
 if(!buildingRenderBounds.has(b)){
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const f of b.floors)for(let axis=0;axis<3;axis++){
   min[axis]=Math.min(min[axis],f.bounds.a[axis]);
   max[axis]=Math.max(max[axis],f.bounds.b[axis]);
  }
  buildingRenderBounds.set(b,{a:min,b:max});
 }
 return buildingRenderBounds.get(b);
}
let renderStats={chunks:0,floors:0,triangles:0,doorUploads:0};
const worldAttributes=[['aPos',3,0],['aNormal',3,12],['aColor',3,24],['aGlow',1,36]];
function draw(buf,count){if(!count||fallback)return;const index=gpuIndexRecords.get(buf);let vao=gpuVaoExt&&gpuVaos.get(buf);if(gpuVaoExt&&vao){gpuVaoExt.bindVertexArrayOES(vao);}else{if(gpuVaoExt){vao=gpuVaoExt.createVertexArrayOES();gpuVaoExt.bindVertexArrayOES(vao);gpuVaos.set(buf,vao);}gl.bindBuffer(gl.ARRAY_BUFFER,buf);for(const [n,size,offset] of worldAttributes){gl.enableVertexAttribArray(loc[n]);gl.vertexAttribPointer(loc[n],size,gl.FLOAT,false,40,offset)}if(index)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index.ib);}if(index)gl.drawElements(gl.TRIANGLES,index.n,index.type,0);else gl.drawArrays(gl.TRIANGLES,0,count/10);if(gpuVaoExt)gpuVaoExt.bindVertexArrayOES(null);else if(index)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);gpuAudit.drawCalls++;gpuAudit.submittedVertices+=count/10;}
const homeSpawn=buildings.find(b=>b.type==='home');const player={x:homeSpawn.x,z:homeSpawn.entryZ+homeSpawn.front*1.65,yaw:homeSpawn.front===1?Math.PI:0,pitch:0,floor:0};const stats={food:82,energy:88,mood:76,hygiene:90};let cash=350,minutes=480,day=1,worked=0,met=0,started=false,paused=true,runToggle=false,activeAction=null,toastUntil=0,near=null;let relationships={},inventory={};const SAVE_KEY='modertonlife-save',SAVE_KEYS=['modertonlife-save', 'modertonlife-v75', 'modertonlife-v74', 'modertonlife-v73', 'modertonlife-v72', 'modertonlife-v71', 'modertonlife-v70', 'modertonlife-v69', 'modertonlife-v68', 'modertonlife-v67', 'modertonlife-v66', 'modertonlife-v65', 'modertonlife-v64', 'modertonlife-v63', 'modertonlife-v62', 'modertonlife-v61', 'modertonlife-v60', 'modertonlife-v59', 'modertonlife-v58', 'modertonlife-v57', 'modertonlife-v56', 'modertonlife-v55', 'modertonlife-v54', 'modertonlife-v53', 'modertonlife-v52', 'modertonlife-v51', 'modertonlife-v50', 'modertonlife-v49', 'modertonlife-v48', 'modertonlife-v47', 'modertonlife-v46', 'modertonlife-v45', 'modertonlife-v44', 'modertonlife-v43', 'modertonlife-v42', 'modertonlife-v41', 'modertonlife-v40', 'modertonlife-v39', 'modertonlife-v38', 'modertonlife-v37', 'modertonlife-v36', 'modertonlife-v35', 'modertonlife-v34', 'modertonlife-v33', 'modertonlife-v32', 'modertonlife-v31', 'modertonlife-v28', 'modertonlife-v27', 'modertonlife-v26', 'modertonlife-v25', 'modertonlife-v24', 'modertonlife-v23', 'modertonlife-v22', 'modertonlife-v21', 'modertonlife-v10', 'modertonlife-v9', 'modertonlife-v8', 'modertonlife-v7', 'modertonlife-v6', 'modertonlife-v5', 'modertonlife-v4'];function cleanRelations(v){const out=Object.create(null);if(v&&typeof v==='object'&&!Array.isArray(v))for(const [k,n] of Object.entries(v).slice(0,400))if(k.length<100&&Number.isFinite(n))out[k]=clamp(n,0,10000);return out;}function validSave(v){return !!(v&&typeof v==='object'&&v.stats&&typeof v.stats==='object'&&!Array.isArray(v.stats)&&Number.isFinite(v.minutes)&&v.minutes>=0&&v.minutes<1440&&Number.isInteger(v.day)&&v.day>=1&&v.day<=1000000&&Number.isFinite(v.cash)&&v.cash>=0);}function readSave(){for(const k of SAVE_KEYS){try{const v=JSON.parse(localStorage.getItem(k));if(validSave(v))return v;}catch{}}return null;}let saved=readSave(),bankBalance=0,bankCards=[],saveStatus='pending',resetting=false;
const playerDefaults={...player},statDefaults={...stats};
function restorePlayerState(data){
 day=data?.day??1;minutes=data?.minutes??480;cash=data?.cash??350;
 bankBalance=safeCitizenNumber(data?.bankBalance,0,0,1e9);
 bankCards=Array.isArray(data?.bankCards)?data.bankCards.filter(c=>c&&typeof c.type==='string').slice(0,6).map(c=>({
  type:c.type.toLowerCase()==='mastercard'?'mastercard':'visa',
  number:typeof c.number==='string'?c.number.slice(0,32):'',
  holder:typeof c.holder==='string'?c.holder.slice(0,80):''
 })):[];
 for(const k of Object.keys(stats))stats[k]=safeCitizenNumber(data?.stats[k],statDefaults[k],0,100);
 worked=Math.floor(safeCitizenNumber(data?.worked,0,0,1e6));
 met=Math.floor(safeCitizenNumber(data?.met,0,0,1e6));
 relationships=cleanRelations(data?.relationships);
 for(const g of groceryCatalog)inventory[g.id]=Math.floor(safeCitizenNumber(data?.inventory?.[g.id],0,0,999));
 for(const b of buildings.filter(b=>b.kiosk)){
  for(const g of groceryCatalog)b.stock[g.id]=Math.floor(safeCitizenNumber(data?.stocks?.[b.id]?.[g.id],72,0,72));
  b.stockDay=day;b.lastDelivery=undefined;
 }
 Object.assign(player,playerDefaults,{stairActive:false});
 const p=data?.player;
 if(Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&cityBounds(p.x,p.z)){
  player.x=p.x;player.z=p.z;
  player.floor=Math.floor(safeCitizenNumber(p.floor,0,0,(buildingAt(player)?.levels||1)-1));
  if(Number.isFinite(p.yaw))player.yaw=p.yaw%(2*Math.PI);
  player.pitch=safeCitizenNumber(p.pitch,0,-1.05,1.05);
 }
 visited.clear();
 if(Array.isArray(data?.visited))for(const id of data.visited)if(Number.isInteger(id)&&buildings[id])visited.add(id);
 const compatible=!Number.isFinite(data?.version)||(data.version>=34&&data.version<=98);
 for(const d of doors){
  d.open=d.target=compatible&&data?.doors?.[d.id]===1?1:0;
  d.hold=d.target?safeCitizenNumber(data?.doorHolds?.[d.id],0,0,6):0;
  d.playerOpen=d.target===1&&!d.hold&&!d.building.business;
 }
 repairPlayer();
}
function repairPlayer(){
 player.stairActive=false;
 const b=buildingAt(player);
 player.floor=clamp(Math.floor(Number.isFinite(player.floor)?player.floor:0),0,(b?.levels||1)-1);
 // Cars can be cleared by walking out. A solid wall requires repositioning.
 const clear=(x,z)=>buildingAt({x,z})===b&&!blocked(x,z,player,false,true);
 if(clear(player.x,player.z))return;
 const limit=b?Math.max(b.w,b.d):3;
 for(let r=.35;r<=limit;r+=.35)for(let i=0;i<24;i++){
  const x=player.x+r*Math.cos(i*Math.PI/12),z=player.z+r*Math.sin(i*Math.PI/12);
  if(clear(x,z)){player.x=x;player.z=z;return;}
 }
 Object.assign(player,playerDefaults);
}
restorePlayerState(saved);

function residentSavePosition(n){
 const b=buildingAt(n);
 if(n.liftRide){const ride=n.liftRide,p=liftPoint(ride.b,ride.to);return {x:p.x,z:p.z,floor:ride.to,angle:n.angle};}
 if(n.stairWalk){const r=n.stairWalk,p=stairLanding(r.b,r.to,true);return {x:p.x,z:p.z,floor:r.to,angle:n.angle};}
 return {x:n.x,z:n.z,floor:n.floor||0,angle:n.angle};
}
const residentPlacementVersion=3;
let residentSpawnPositions=null;
function restoreResidentPositions(data){
 const initialLoad=residentSpawnPositions===null;
 residentSpawnPositions??=new Map(npcs.map(n=>[n.id,residentSavePosition(n)]));
 if(!data)return 0;
 const legacy=!(data.residentPlacementVersion>=residentPlacementVersion);
 // Older saves can retain a stranded crowd. Keep their progression and use the normal resident spawns.
 if(initialLoad&&legacy&&!(data.residentPlacementVersion>=1))return 0;
 let restored=0;
 for(const n of npcs){
  const spawn=residentSpawnPositions.get(n.id);
  let p=legacy&&(!(data.residentPlacementVersion>=1)||n.household.b.privateHouse)?null:data.citizens?.[n.id]?.position;
  const valid=p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&cityBounds(p.x,p.z)&&Number.isInteger(p.floor)&&p.floor>=0&&p.floor<(buildingAt(p)?.levels||1);
  if(!valid){if(initialLoad)continue;p=spawn;}
  const b=buildingAt(p);
  const allowed=(x,z)=>{const unit=b?.playerHousing?.[p.floor];if(unit&&housingInside(unit,x,z)&&!cityLife?.housingAccess(unit,n))return false;return buildingAt({x,z})===b&&!blocked(x,z,{x,z,floor:p.floor},true);};
  let point=allowed(p.x,p.z)?p:null;
  if(!point)for(const r of [.18,.36,.55,.8,1.1]){for(let i=0;i<12;i++){const x=p.x+Math.cos(i*Math.PI/6)*r,z=p.z+Math.sin(i*Math.PI/6)*r;if(allowed(x,z)){point={x,z};break;}}if(point)break;}
  if(!point){if(initialLoad)continue;p=point=spawn;}
  resetResidentNavigation(n);Object.assign(n,{x:point.x,z:point.z,floor:p.floor,angle:Number.isFinite(p.angle)?p.angle:n.angle,state:'Продолжает свой день'});
  if(n.pose){Object.assign(n.pose,{x:n.x,rx:n.x,motionX:n.x,z:n.z,rz:n.z,motionZ:n.z,heading:n.angle,ground:actorGround(n),walk:0,sit:0,sitTime:0,seat:null,lying:null});}restored++;
 }
 rebuildCrowd();return restored;
}
function snapshot(){return {version:98,residentPlacementVersion,dialogueAI:npcDialogueAI.snapshot(),bankCards,cityLife:cityLife?.snapshot()??saved?.cityLife,traffic:trafficSnapshot(),aurora:marketSaveData(),neighbors:rememberedPairs(),papersRead,lastPaperDay,bankBalance,savedAt:Date.now(),citizens:npcs.map(n=>({position:residentSavePosition(n),brain:smartSnapshot(n),civicNext:n.civicNext||0,civicFile:n.civicFile||null,encounter:n.encounter,postponed:n.postponed,food:n.food,energy:n.energy,social:n.social,hygiene:n.hygiene,wallet:n.wallet,npcBank:n.npcBank||0,nextBank:n.nextBank||0,nextMcd:n.nextMcd||0,mcdPending:n.mcdPending||null,lastPaid:n.lastPaid,daysWorked:n.daysWorked,mood:n.life.mood,clean:n.life.clean,nextShop:n.life.nextShop,lastMeal:n.life.lastMeal,memory:n.life.memory,groceries:n.groceries})),inventory,stocks:Object.fromEntries(buildings.filter(b=>b.kiosk).map(b=>[b.id,b.stock])),stats,cash,minutes,day,worked,met,relationships,player:player.stairActive?{...player,...(player.z<(mcdonalds.stair.z0+mcdonalds.stair.z1)/2?mcdonalds.stair.lower:mcdonalds.stair.upper),floor:player.z<(mcdonalds.stair.z0+mcdonalds.stair.z1)/2?0:1,stairActive:false}:player,visited:[...visited],doors:Object.fromEntries(doors.filter(d=>d.target===1).map(d=>[d.id,1])),doorHolds:Object.fromEntries(doors.filter(d=>d.target===1&&d.hold>0).map(d=>[d.id,d.hold]))};}
function save(){if(resetting)return false;try{const data=JSON.stringify(snapshot());localStorage.setItem(SAVE_KEY,data);if(localStorage.getItem(SAVE_KEY)!==data)throw Error('verification');saveStatus='ok';return true;}catch{saveStatus='blocked';return false;}finally{updateSaveStatus();}}
function updateSaveStatus(){const el=$('saveStatus');if(el)el.textContent=saveStatus==='ok'?'Автосохранение работает · день '+day+', '+fmtNpcTime(Math.floor(minutes)).replace('NaN','00'):saveStatus==='blocked'?'Браузер не разрешает сохранять. Используйте «Экспорт сохранения».':'Автосохранение: проверяется';}
function exportSave(){const data=JSON.stringify(snapshot());const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'application/json'}));a.download='moderton-save-day'+day+'-'+String(Math.floor(minutes/60)).padStart(2,'0')+String(Math.floor(minutes%60)).padStart(2,'0')+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),15000);notify('Файл сохранения подготовлен');}
function resetResidentNavigation(n){
 releaseGates(n);clearCrossingWait(n);
 Object.assign(n,{
  path:[],task:null,goal:null,arrived:false,seated:null,lying:null,liftRide:null,stairWalk:null,stairActive:false,
  crossingExit:null,crossingFlow:null,exitYield:null,yieldExitCooldown:0,pedestrianRescue:null,deferredMeetingCancel:null,activityUnavailable:null,serviceTicket:null,motionWatch:null,waitFacing:null,idleLookSlot:null,idleLookYaw:null,rescueRetryAt:0,crossingRetryAt:0,crossingStall:0,crowdWatch:null,crowdPass:null,crowdPocket:null,crowdHeading:null,
  crowdYieldUntil:0,pocketWaitUntil:0,streetYieldUntil:0,crowdWaitAge:0,walkVelocity:0,badCrowdPoint:null,motionSample:null,shortcutAt:0,goalRetryAt:0,gateRequest:null,
  streetGesture:null,idleGesture:null,phoneTask:null,socialGesture:null,gateCooldown:null,
  gateWait:0,gridlock:0,stuck:0,idleFor:0,standWait:0,speech:null,chat:0,yielding:false,
  changeStation:false,stairWait:0,talkYieldPoint:null,nextRainBreak:0,nextPublic:speechClock+5+n.id%40,nextHabit:speechClock+10+n.id%50,
  activity:0,think:1.2+n.id%23*.12,shoppingIntent:null,doneAt:{}
 });
 Object.assign(n.life,{follow:null,returnHome:false,shopPhase:null,shopId:null,shoppingList:[],failed:{},breakDay:-1,breakShift:-1,walkRemaining:0});
 if(n.pose){n.pose.glance=null;n.pose.phoneTilt=n.pose.eyeX=n.pose.eyeY=0;}
}
function importSave(v){
 if(!validSave(v))throw Error('Некорректное сохранение');
 resetJump();selectMapPin(null);closeCitizenTalk();
 for(const c of [...conversations])endConversation(c);
 speechLog.length=0;streetMarks.length=0;
 restorePlayerState(v);restockTick=-1;saved=v;
 npcDialogueAI.restore(v.dialogueAI);
 cityLife?.restore(v.cityLife);
 for(const n of npcs)restoreResidentProgress(n,v.citizens?.[n.id]);
 restoreResidentPositions(v);restoreTraffic(v.traffic);
 cityLife?.enforceHousing();restoreMarket(v.aurora);restoreEditions(v);restoreNeighborhood(v);
 weather=weatherAt(day,minutes);updateBusinesses(0,true);
 showMenu();
 if(!started)save();
 notify('Сохранение загружено · день '+day);
}
const firstNames=['Марина','Алексей','София','Даниил','Ирина','Артём','Олег','Анна','Максим','Лиза','Никита','Вера','Павел','Мила','Роман','Юлия','Лев','Нина','Илья','Кира','Ева','Саша','Марк','Оля','Михаил','Таисия','Сергей','Виктор','Лена','Алиса','Андрей','Богдан','Владислав','Глеб','Денис','Егор','Женя','Захар','Иван','Йосип','Костя','Лука','Матвей','Назар','Остап','Пётр','Руслан','Степан','Тимофей','Филипп','Ярослав','Адам','Арсен','Василий','Георгий','Давид','Елисей','Жора','Игнат','Кирилл','Леонид','Мирон','Платон','Ростислав','Святослав','Тарас','Устим','Фёдор','Эмиль','Юрий','Ян','Анатолий','Антон','Артур','Борис','Валентин','Валерий','Вадим','Виталий','Владимир','Вячеслав','Геннадий','Григорий','Евгений','Ермолай','Игорь','Константин','Лаврентий','Любомир','Марат','Мстислав','Олександр','Орест','Осип','Ратмир','Семён','Станислав','Тихон','Федот','Яков','Агата','Богдана','Валерия','Галина','Дарина','Екатерина','Жанна','Злата','Инна','Карина','Лилия','Марта','Надежда','Оксана','Полина','Раиса','Светлана','Тамара','Ульяна','Фаина','Христина','Элина','Яна','Арина','Вероника','Диана','Есения','Жасмин','Илона','Ксения','Людмила','Мирослава','Наталия','Олеся','Руслана','Соломия','Татьяна','Юлиана','Ярослава','Алёна','Алла','Анастасия','Ангелина','Антонина','Белла','Валентина','Василиса','Виктория','Гелена','Дина','Динара','Евгения','Елизавета','Зинаида','Иванна','Клавдия','Кристина','Лариса','Лидия','Любовь','Маргарита','Марьяна','Милана','Надина','Прасковья','Рада','Рената','Роксолана','Снежана','Стефания','Эмилия'];
const surnames=['Коваленко','Бондаренко','Шевченко','Мельник','Кравченко','Ткаченко','Лисенко','Савченко','Петренко','Онищенко','Романенко','Соколенко','Гончаренко','Мороз','Левченко','Павленко','Дорошенко','Поліщук','Ковальчук','Бойко','Клименко','Марченко','Баранов','Козак','Хоменко','Черненко','Яременко','Білик','Гриценко','Терещенко','Бабенко','Пархоменко','Захарченко','Руденко','Семенюк','Мазур','Горобець','Яковенко','Гордієнко','Чумак','Колесник','Тимошенко','Сирота','Пономаренко','Міщенко','Нечипоренко','Яценко','Федоренко','Карпенко','Безуглий','Андрущенко','Багрий','Барабаш','Береза','Бойчук','Бондар','Боровик','Борисенко','Буряк','Вербицкий','Винник','Власенко','Вовк','Волошин','Гаврилюк','Гайдук','Галушка','Гнатенко','Гончар','Гребенюк','Гук','Даниленко','Демченко','Деркач','Дрозд','Дяченко','Жук','Завгородний','Задорожный','Зинченко','Зозуля','Иваненко','Калиниченко','Капустин','Карпюк','Кириченко','Климчук','Ковтун','Козаченко','Костенко','Коцюбинский','Краснов','Кривенко','Кулик','Кучер','Лазаренко','Литвин','Луценко','Макаренко','Маслов','Матвиенко','Мельничук','Мищенко','Науменко','Нестеренко','Новак','Олейник','Орлик','Остапенко','Пасечник','Пилипенко','Плетень','Приходько','Резник','Рудик','Рыбак','Сахно','Сергиенко','Симоненко','Синица','Скрипник','Слюсар','Соболь','Сорока','Стадник','Степаненко','Струк','Таран','Терещук','Ткач','Толочко','Троян','Удовиченко','Федорчук','Хижняк','Хмель','Харченко','Чайка','Шаповал','Шульга','Щербак','Юрченко','Ярош','Яценюк'];
function residentName(index){
 const count=firstNames.length;
 // Keep the existing full names at their original positions in the roster.
 if(index<count)return firstNames[index]+' '+surnames[(index*17+1)%surnames.length];
 const fullIndex=index-count,cycle=Math.floor(fullIndex/count),slot=fullIndex%count;
 return firstNames[(slot+cycle*29)%count]+' '+surnames[(slot*17+cycle*53)%surnames.length];
}
const jobs=['дизайнер','курьер','программист','студент','бариста','архитектор','продавец','библиотекарь'];const personalities=['общительный','спокойный','любознательный','деловой'];const clothes=['547b9e','ba805d','657e5c','9e6b8c','8a8b9a','c8b580','394d63'];const npcs=[];
function onRoad(x,z){if(suburbRoadAt(x,z)||civicRoadAt(x,z))return true;if(civicPaveAt(x,z))return false;return mainRoadAt(x,z);}
const suburbAllCrossings=cityCrossings;
const suburbCrossingIndex=makeSurfaceIndex(suburbAllCrossings.map(c=>({...c,w:24,d:24})));
function crosswalkAt(x,z,tolerance=.85){return (tolerance<=12?suburbCrossingIndex(x,z):suburbAllCrossings).some(c=>c.axis==='x'?Math.abs(x-c.x)<=tolerance&&Math.abs(z-c.z)<=5.05:Math.abs(z-c.z)<=tolerance&&Math.abs(x-c.x)<=5.05);}
const navN=469,navMin=-189,navGrid=new Uint8Array(navN*navN);for(let iz=0;iz<navN;iz++)for(let ix=0;ix<navN;ix++){const x=ix+navMin,z=iz+navMin;navGrid[iz*navN+ix]=!cityBounds(x,z)||(onRoad(x,z)&&!crosswalkAt(x,z,.50))||spatialCandidates(buildings,x,z,.5,.45).some(b=>Math.abs(x-b.x)<b.w/2+.45&&Math.abs(z-b.z)<b.d/2+.45)||spatialCandidates(streetSolids,x,z,1,.35).some(o=>hitRect(x,z,o,.35))?1:0;}
const routeCache=new Map();function route(a,b){if(dist(a,b)<1.8){let clear=true;for(let i=0;i<=12;i++){let x=a.x+(b.x-a.x)*i/12,z=a.z+(b.z-a.z)*i/12;if(blocked(x,z,{x:a.x,z:a.z,floor:0},true)||onRoad(x,z)&&!crosswalkAt(x,z,.80)){clear=false;break;}}if(clear)return [{x:b.x,z:b.z}];}const key=[a.x,a.z,b.x,b.z].map(v=>v.toFixed(2)).join(",");if(routeCache.has(key))return routeCache.get(key).map(p=>({...p}));const p=computeRoute(a,b);if(p.length){if(routeCache.size>=300)routeCache.delete(routeCache.keys().next().value);routeCache.set(key,p);}return p.map(q=>({...q}));}
const outdoorParent=new Int32Array(navGrid.length),outdoorCost=new Float32Array(navGrid.length),outdoorStamp=new Uint32Array(navGrid.length);let outdoorGeneration=0;
function computeRoute(a,b){const idx=(x,z)=>clamp(Math.round(z-navMin),0,navN-1)*navN+clamp(Math.round(x-navMin),0,navN-1),pt=i=>({x:i%navN+navMin,z:Math.floor(i/navN)+navMin});function snap(p){let k=idx(p.x,p.z);if(!navGrid[k])return k;let best=-1,score=Infinity;for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){let x=pt(k).x+i,z=pt(k).z+j,q=idx(x,z),d=Math.hypot(x-p.x,z-p.z);if(!navGrid[q]&&d<score){best=q;score=d;}}return best;}const start=snap(a),end=snap(b);if(start<0||end<0)return [];const parent=outdoorParent,cost=outdoorCost,heap=[];if(++outdoorGeneration>=4294967295){outdoorStamp.fill(0);outdoorGeneration=1;}const generation=outdoorGeneration;const goal=pt(end),h=i=>{return Math.abs(i%navN+navMin-goal.x)+Math.abs(Math.floor(i/navN)+navMin-goal.z)};function push(i,v){let n=heap.length;heap.push([i,v]);while(n>0){let p=(n-1)>>1;if(heap[p][1]<=v)break;heap[n]=heap[p];n=p;heap[n]=[i,v];}}function pop(){let top=heap[0],tail=heap.pop();if(heap.length){let n=0;heap[0]=tail;while(true){let l=n*2+1,r=l+1;if(l>=heap.length)break;let k=r<heap.length&&heap[r][1]<heap[l][1]?r:l;if(heap[k][1]>=tail[1])break;heap[n]=heap[k];n=k;heap[n]=tail;}}return top;}outdoorStamp[start]=generation;cost[start]=0;push(start,h(start));while(heap.length){let [i,v]=pop();if(v>cost[i]+h(i)+.01)continue;if(i===end)break;let col=i%navN,row=Math.floor(i/navN);for(let d=0;d<4;d++){const j=d===0?(col>0?i-1:-1):d===1?(col<navN-1?i+1:-1):d===2?(row>0?i-navN:-1):(row<navN-1?i+navN:-1);if(j<0||navGrid[j]||(outdoorStamp[j]===generation&&cost[i]+1>=cost[j]))continue;outdoorStamp[j]=generation;cost[j]=cost[i]+1;parent[j]=i;push(j,cost[j]+h(j));}}if(outdoorStamp[end]!==generation)return [];let points=[];for(let k=end;k!==start&&k>=0;k=parent[k])points.push(pt(k));points.push(pt(start));points.reverse();const simplified=points.filter((p,i)=>i===0||i===points.length-1||(p.x-points[i-1].x!==points[i+1].x-p.x||p.z-points[i-1].z!==points[i+1].z-p.z));if(dist(simplified[simplified.length-1],b)>.03)simplified.push({x:b.x,z:b.z});return simplified;}
// Citizens have a fixed household and a job appropriate to a real venue.
const citizenAudit={plans:0,failedPlans:0,doorUses:0,liftTrips:0,completed:0,crossings:0,trafficWaits:0,shifts:0};
const jobProfiles=[['программист','work','Работает над программой',540,1020],['дизайнер','work','Создаёт дизайн',540,1020],['бариста','cafe','Готовит кофе',450,930],['продавец','shop','Обслуживает покупателей',480,1020],['библиотекарь','library','Разбирает книги',540,1050],['тренер','gym','Проводит тренировку',600,1140],['архитектор','work','Проектирует здания',570,1050],['повар','cafe','Готовит обеды',600,1140],['кассир','shop','Работает на кассе',660,1200],['студент','library','Учится и читает',540,900]];
const homes=buildings.filter(b=>b.type==='residence'||b.type==='home').flatMap(b=>b.floors.flatMap(f=>f.apartments.map(a=>({b,f:f.f,number:a.number,side:a.side}))));
// Lazy indoor grid. Cache only used floors, share navigation maps across residents.
const stabilityAudit={cacheHits:0,cacheMisses:0,gateExpirations:0,liftRescues:0,trafficStops:0,failedStationRetries:0,planningTicks:0};
function indoorRoute(b,f,a,dest){const floor=b.floors[f];if(!floor||!a||!dest)return null;const cache=floor.pathCache||(floor.pathCache=new Map()),key=[a.x,a.z,dest.x,dest.z].join(',');if(cache.has(key)){stabilityAudit.cacheHits++;const p=cache.get(key);return p&&p.map(q=>({...q}));}stabilityAudit.cacheMisses++;const path=computeIndoorRoute(b,f,a,dest);if(cache.size>=100)cache.delete(cache.keys().next().value);cache.set(key,path);return path&&path.map(q=>({...q}));}
function computeIndoorRoute(b,f,a,dest){const floor=b.floors[f],step=.25;let nav=floor.aiNav;if(!nav){const nx=Math.ceil(b.w/step/2),nz=Math.ceil(b.d/step/2),W=nx*2+1,H=nz*2+1,ox=b.x-nx*step,oz=b.z-nz*step,free=new Uint8Array(W*H);const points=Array.from({length:free.length},(_,k)=>({x:ox+(k%W)*step,z:oz+Math.floor(k/W)*step})),point=k=>points[k];for(let k=0;k<free.length;k++){const p=point(k);free[k]=Math.abs(p.x-b.x)<b.w/2-.18&&Math.abs(p.z-b.z)<b.d/2-.18&&!spatialCandidates(floor.solids,p.x,p.z).some(o=>hitRect(p.x,p.z,o,.215))?1:0;}nav=floor.aiNav={W,H,ox,oz,free,point,edges:new Uint8Array(free.length*2),parent:new Int32Array(free.length),queue:new Int32Array(free.length),pairs:new Map()};}const {W,H,ox,oz,free,point}=nav;const safe=(a,c)=>{const l=dist(a,c);for(let t=0;t<=1.001;t+=1/Math.max(1,Math.ceil(l/.08))){const x=a.x+(c.x-a.x)*t,z=a.z+(c.z-a.z)*t;if(spatialCandidates(floor.solids,x,z).some(o=>hitRect(x,z,o,.20)))return false;}return true;};function snap(p){let ix=Math.round((p.x-ox)/step),iz=Math.round((p.z-oz)/step),best=-1,score=Infinity;for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){let x=ix+dx,z=iz+dz,k=z*W+x;if(x<0||x>=W||z<0||z>=H||!free[k])continue;let q=point(k),d=dist(p,q);if(d<score&&safe(p,q)){best=k;score=d;}}return best;}const edgeSafe=(k,j)=>{const key=Math.min(k,j)*2+Number(Math.abs(k-j)===W);let v=nav.edges[key];if(!v){v=safe(point(k),point(j))?1:2;nav.edges[key]=v;}return v===1;};const from=snap(a),to=snap(dest);if(from<0||to<0)return null;const pairKey=from*free.length+to;let cached=nav.pairs.get(pairKey);if(cached){if(!safe(cached[cached.length-1],dest))return null;return [...cached,{x:dest.x,z:dest.z}];}const parent=nav.parent,queue=nav.queue;parent.fill(-1);let read=0,write=1;queue[0]=from;parent[from]=from;while(read<write&&parent[to]<0){let k=queue[read++],x=k%W,z=Math.floor(k/W);for(let d=0;d<4;d++){const j=d===0?(x>0?k-1:-1):d===1?(x<W-1?k+1:-1):d===2?(z>0?k-W:-1):(z<H-1?k+W:-1);if(j>=0&&free[j]&&parent[j]<0&&edgeSafe(k,j)){parent[j]=k;queue[write++]=j;}}}if(parent[to]<0)return null;let chain=[];for(let k=to;k!==from;k=parent[k])chain.push(point(k));chain.push(point(from));chain.reverse();let result=chain.filter((p,i)=>i===0||i===chain.length-1||(p.x-chain[i-1].x!==chain[i+1].x-p.x||p.z-chain[i-1].z!==chain[i+1].z-p.z));if(nav.pairs.size>=100)nav.pairs.delete(nav.pairs.keys().next().value);nav.pairs.set(pairKey,result);if(!safe(result[result.length-1],dest))return null;return [...result,{x:dest.x,z:dest.z}];}
const liftPoint=(b,f)=>b.floors[f].objects.find(o=>!o.actions)||{x:b.x,z:b.z};
const entryPoint=(b,offset=0,lateral=0)=>b.entryAxis==='x'?{x:b.entryX+b.front*offset,z:b.entryZ+lateral}:{x:b.x+lateral,z:b.entryZ+b.front*offset};
const innerEntry=b=>entryPoint(b,-.75);
const outerEntry=b=>entryPoint(b,.85);
function roomTarget(b,f,apt,pattern){let floor=b.floors[f];let candidates=floor.objects.filter(o=>o.actions&&pattern.test(o.name)&&(!apt||floor.rooms.some(r=>r.apartment===apt&&Math.abs(o.x-r.x)<r.w&&Math.abs(o.z-r.z)<r.d)));return candidates.find(o=>!floor.solids.some(q=>hitRect(o.x,o.z,q,.20)))||null;}
const homePatterns={sleep:/^Кровать$/,eat:/^Кухонная плита$/,wash:/^Раковина$|^Ванна/,rest:/^Диван$|^Стул$/,tidy:/^Кухонная мойка$|^Комод$/,dress:/^Шкаф$|^Комод$/};
Object.assign(homePatterns,{tv:/^Диван$|^Кресло$|^Стул$/,readhome:/^Кресло$|^Диван$|^Стул$/,phone:/^Диван$|^Кресло$|^Стул$/,shower:/^Ванна/,dishes:/^Кухонная мойка$/,plants:/^Растение$/,breakfast:/^Кухонная плита$/,tea:/^Кухонная плита$/});
const homeRooms={sleep:/Спальня|Детская/,eat:/Кухня/,wash:/Ванная/,rest:/Гостиная|Кухня/,tidy:/Кухня|Гостиная/,dress:/Спальня/};
Object.assign(homeRooms,{tv:/Гостиная|Кухня-гостиная/,readhome:/Гостиная|Спальня|Кухня-гостиная/,phone:/Гостиная|Спальня|Кухня/,shower:/Ванная/,dishes:/Кухня/,plants:/Гостиная|Спальня/,breakfast:/Кухня/,tea:/Кухня/});
function homeFixture(h,mode){const rooms=h.b.floors[h.f].rooms.filter(r=>r.apartment===h.number&&homeRooms[mode]?.test(r.name));for(const r of rooms){const m=(r.furniture||[]).find(o=>homePatterns[mode]?.test(o.name));if(m)return {room:r,m};}return rooms.length?{room:rooms[0],m:null}:null;}
function apartmentTarget(h,mode){const v=homeFixture(h,mode);if(v){if(v.m){const m=v.m;return {x:m.x+m.fx*(m.depth/2+.36),z:m.z+m.fz*(m.depth/2+.36)};}return{x:v.room.x,z:v.room.z};}return{x:h.b.x+h.side*2.1,z:h.b.z};}
const jobPattern={work:/Рабочий стол/,cafe:/Кухня кафе|Столик кафе|Кухня/,shop:/Касса|Товары/,library:/Книжные|чтения/i,gym:/Тренажёр/};
function jobTarget(n){const b=n.work.building;if(b.centralRetail)return b.staffPoint;if(b.mcd&&n.mcdStation)return n.mcdStation;if(b.bank&&n.bankStation)return n.bankStation;if(b.aurora&&n.auroraStation)return n.auroraStation;if(b.shawarma)return b.staffPoints[0];if(b.pharmacy)return n.pharmacyStation||b.staffPoints[n.id%b.staffPoints.length];if(b.kiosk)return b.staffPoint;if(n.desk?.approaches.length)return n.desk.approaches[0];return roomTarget(b,n.workFloor,null,jobPattern[n.work.type])||roomTarget(b,n.workFloor,null,/./)||liftPoint(b,n.workFloor);}
const crowdAudit={reservations:0,reroutes:0,yields:0,liftWaits:0,pockets:0,recoveries:0};
const BODY_SPACE=.50,STATION_SPACE=.86;
function modertonCrowdGap(before,after,gap=.50){
 // Existing overlap can resolve monotonically, including coincident spawn points.
 return after>=gap-.00001||after>before+.000001;
}
function modertonCrowdPriority(a,b){
 const weight=n=>n.path?.some(p=>p.kind==='gateEnd'&&p.gate&&n.gateHeld>0)?3:n.path?.[0]?.kind==='stairs'?2:n.path?.length?1:0;
 const pa=weight(a),pb=weight(b);
 if(pa!==pb)return pa>pb;const wa=Math.min(8,a.crowdWaitAge||0),wb=Math.min(8,b.crowdWaitAge||0);return Math.abs(wa-wb)>.65?wa>wb:(a.id??0)<(b.id??0);
}

const crowdCells=new Map(),CELL=2;let crowdReady=false,planningBudget=2;const cellKey=(x,z,f)=>f*1048576+(Math.floor(x/CELL)+512)*1024+Math.floor(z/CELL)+512;
function rebuildCrowd(){crowdCells.clear();for(const n of (trafficReady?npcs.concat(trafficVisitors):npcs)){n.crowdKey=null;updateCrowdCell(n);}crowdReady=true;}
// Bounded, occupancy-aware A* on the same collision-checked floor grid.
// Congestion is transient: never store these routes in the static route cache.
function adaptiveFloorPath(b,f,n,dest,limit=1900){
 const floor=b.floors[f];if(!floor||dist(n,dest)>12)return null;
 if(!floor.aiNav)computeIndoorRoute(b,f,n,dest);
 const nav=floor.aiNav;if(!nav)return null;
 const {W,H,ox,oz,free,point}=nav,step=.25;
 const peers=crowdPeers(n,n.x,n.z,f,Math.min(15,dist(n,dest)+4)).filter(o=>buildingAt(o)===b).map(o=>{const p=crowdBody(o);return {x:p.x,z:p.z,solid:o===player||o.seated||o.lying||activeTalk?.n===o||!o.path?.length};});
 const costs=new Map(),unit=b.playerHousing?.[f];
 function cost(k){
  if(costs.has(k))return costs.get(k);
  const p=point(k);let value=0;
  if(unit&&housingEntryBlocked(unit,n,p.x,p.z))value=Infinity;
  else for(const o of peers){const d=dist(p,o),before=dist(n,o);if(d<.47&&(d<=before+.001||before>=.47)){value=Infinity;break;}if(d<1.05)value+=Math.pow(1.05-d,2)*(o.solid?12:6);}
  costs.set(k,value);return value;
 }
 function clear(a,p,people=true){
  const l=dist(a,p),steps=Math.max(1,Math.ceil(l/.085));
  for(let i=1;i<=steps;i++){const t=i/steps,x=a.x+(p.x-a.x)*t,z=a.z+(p.z-a.z)*t;if(blocked(x,z,n,true))return false;
   if(people)for(const o of peers){const d=Math.hypot(x-o.x,z-o.z),before=dist(n,o);if(d<.47&&(before>=.47||d<before-.001))return false;}
  }return true;
 }
 function snap(p,start){
  const ix=Math.round((p.x-ox)/step),iz=Math.round((p.z-oz)/step);let best=-1,score=Infinity;
  for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){const x=ix+dx,z=iz+dz,k=z*W+x;if(x<0||x>=W||z<0||z>=H||!free[k]||!Number.isFinite(cost(k)))continue;const q=point(k),d=dist(p,q);if(d<score&&clear(start?p:q,start?q:p)){score=d;best=k;}}
  return best;
 }
 const from=snap(n,true),to=snap(dest,false);if(from<0||to<0)return null;
 const heap=[],scores=new Map([[from,0]]),parent=new Map([[from,from]]);
 const heuristic=k=>dist(point(k),point(to))/step;
 function push(v){let i=heap.length;heap.push(v);while(i){const p=(i-1)>>1;if(heap[p].rank<=v.rank)break;heap[i]=heap[p];i=p;}heap[i]=v;}
 function pop(){const first=heap[0],last=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].rank<heap[j].rank)j++;if(heap[j].rank>=last.rank)break;heap[i]=heap[j];i=j;}heap[i]=last;}return first;}
 push({k:from,g:0,rank:heuristic(from)});let expanded=0,found=false;
 while(heap.length&&expanded<limit){
  const {k,g}=pop();if(g!==scores.get(k))continue;if(k===to){found=true;break;}expanded++;
  const x=k%W,z=Math.floor(k/W);
  for(const j of [x>0?k-1:-1,x<W-1?k+1:-1,z>0?k-W:-1,z<H-1?k+W:-1]){
   if(j<0||!free[j])continue;const penalty=cost(j);if(!Number.isFinite(penalty))continue;
   const ng=g+1+penalty;if(ng>=(scores.get(j)??Infinity))continue;
   // Recheck short segments against current collision geometry and actor occupancy.
   if(!clear(point(k),point(j)))continue;
   scores.set(j,ng);parent.set(j,k);push({k:j,g:ng,rank:ng+heuristic(j)});
  }
 }
 if(!found)return null;
 const chain=[];for(let k=to;;k=parent.get(k)){chain.push(point(k));if(k===from)break;}chain.reverse();
 const result=chain.filter((p,i)=>i===0||i===chain.length-1||Math.abs((p.x-chain[i-1].x)-(chain[i+1].x-p.x))>.001||Math.abs((p.z-chain[i-1].z)-(chain[i+1].z-p.z))>.001);
 if(!clear(result[result.length-1],dest))return null;
 return [...result.map(p=>({x:p.x,z:p.z})),{x:dest.x,z:dest.z}].filter((p,i)=>i!==0||dist(n,p)>.07);
}

function crowdBody(n){return n.seated&&Number.isFinite(n.seated.x)&&Number.isFinite(n.seated.z)?n.seated:n;}
function crowdDistance(a,b){return dist(crowdBody(a),crowdBody(b));}
function updateCrowdCell(n){const p=crowdBody(n),k=n.liftRide?null:cellKey(p.x,p.z,n.floor||0);if(n.crowdKey===k)return;if(n.crowdKey){const old=crowdCells.get(n.crowdKey);if(old){const i=old.indexOf(n);if(i>=0)old.splice(i,1);if(!old.length)crowdCells.delete(n.crowdKey);}}n.crowdKey=k;if(k){let a=crowdCells.get(k);if(!a)crowdCells.set(k,a=[]);a.push(n);}}
function nearbyActors(x,z,f,r){if(!crowdReady)return npcs;const result=[];let a=Math.floor((x-r-.3)/CELL),b=Math.floor((x+r+.3)/CELL),c=Math.floor((z-r-.3)/CELL),d=Math.floor((z+r+.3)/CELL);for(let i=a;i<=b;i++)for(let j=c;j<=d;j++){const ar=crowdCells.get(f*1048576+(i+512)*1024+j+512);if(ar)result.push(...ar);}return result;}

function sameLayer(a,b){return (a.floor||0)===(b.floor||0);}
function crowdPeers(n,x,z,f,r){const peers=nearbyActors(x,z,f,r).filter(a=>a!==n&&!a.liftRide&&(a.floor||0)===f&&dist(crowdBody(a),{x,z})<r);if(n!==player&&(player.floor||0)===f&&!player.stairActive&&dist(player,{x,z})<r)peers.push(player);return peers;}
function freeOfActors(n,x,z,f=n.floor||0,gap=BODY_SPACE){for(const a of crowdPeers(n,x,z,f,gap)){if(a===n||a.liftRide||(a.floor||0)!==f)continue;const body=crowdBody(a),dx=x-body.x,dz=z-body.z;if(dx*dx+dz*dz<gap*gap-1e-8)return false;}return true;}
function stationFree(n,task,p){for(const a of npcs){const t=a.task;if(a!==n&&t&&t.b===task.b&&t.f===task.f&&!(dist(t.point,p)>=STATION_SPACE))return false;}if(trafficReady)for(const a of trafficVisitors){const t=a.task;if(a!==n&&t&&t.b===task.b&&t.f===task.f&&!(dist(t.point,p)>=STATION_SPACE))return false;}return freeOfActors(n,p.x,p.z,task.f,STATION_SPACE);}
function roomForPoint(f,p){return f.rooms.find(r=>Math.abs(p.x-r.x)<r.w&&Math.abs(p.z-r.z)<r.d);}
function taskSpots(n,task){const point=task.point;if(task.b?.church)return [point,...(task.alternatives||[])].filter(p=>stationFree(n,task,p)&&!blocked(p.x,p.z,{...p,floor:0},true)&&(n.priest||!n.badCrowdPoint||n.badCrowdPoint.until<=speechClock||dist(p,n.badCrowdPoint)>.5));if(task.queue||task.serviceKind||task.mode==='civicVisit'||task.meeting||['auroraBrowse','auroraVisit','pharmacyVisit','centralRetail'].includes(task.mode))return [point,...(task.alternatives||[])].filter(p=>stationFree(n,task,p)&&!blocked(p.x,p.z,{...p,floor:task.f},true));if(task.id==='work'&&(task.b?.mcd&&n.mcdStation||task.b?.bank&&n.bankStation||task.b?.aurora&&n.auroraStation||task.b?.pharmacy&&n.pharmacyStation||task.b?.shawarma||task.b?.centralRetail))return stationFree(n,task,point)?[point]:[];if(['mcdOrder','bankVisit'].includes(task.mode))return [point,...(task.alternatives||[])].filter(p=>stationFree(n,task,p));if(task.b?.mcd&&['coffee','mcdMeal'].includes(task.mode)){const seats=task.b.tables.filter(t=>t.f===task.f).flatMap(t=>t.seats).filter(s=>!npcs.some(a=>a!==n&&(a.task?.point?.diningSeat===s||a.seated===s))).sort((a,b)=>dist(a,point)-dist(b,point));return seats.map(s=>({...s.point,diningSeat:s})).filter(p=>stationFree(n,task,p));}if(['bench','buswait','trash','spit'].includes(task.mode)){return [point,...(task.alternatives||[])].filter(p=>!buildingAt(p)&&!onRoad(p.x,p.z)&&!blocked(p.x,p.z,{...p,floor:0},true)&&stationFree(n,task,p)&&(!p.seat||!npcs.some(a=>a!==n&&(a.task?.point?.seat?.id===p.seat.id||a.seated?.public&&a.seated.id===p.seat.id))));}if(task.b?.kiosk&&(['shop','selectgoods','work','browse'].includes(task.mode))){const b=task.b,staff=task.mode==='work',c=staff?b.staffPoint:b.checkout;let pts=[];if(task.mode==='shop'){pts=[{x:c.x,z:c.z}];}else if(staff){for(const dz of [0,-.55,-1.1])for(const dx of [0,-.65,.65,-1.15,1.15])pts.push({x:c.x+dx,z:c.z+dz});}else{for(const [dx,dz] of [[0,0],[.65,0],[-.65,0],[0,.65],[0,-.65]])pts.push({x:point.x+dx,z:point.z+dz});}return pts.filter(p=>Math.abs(p.x-b.x)<b.w/2-.28&&Math.abs(p.z-b.z)<b.d/2-.28&&!b.floors[0].solids.some(o=>hitRect(p.x,p.z,o,.24))&&stationFree(n,task,p));}if(task.id.startsWith('home:'))return homeCandidates(n.household,task.mode,n.homeSlot).filter(p=>stationFree(n,task,p)&&!(n.badCrowdPoint&&n.badCrowdPoint.until>speechClock&&dist(n.badCrowdPoint,p)<.50));let candidates=[];const add=p=>{if(p&&Number.isFinite(p.x)&&Number.isFinite(p.z)&&!candidates.some(q=>dist(p,q)<.1))candidates.push(p);};
 if(task.id==='work'&&n.work.type==='work'){const floor=task.b.floors[task.f];const seats=(task.b.civic||task.b.bank||task.b.panoramic)?(n.desk&&floor.workstations.includes(n.desk)?[n.desk]:[]):n.desk&&floor.workstations.includes(n.desk)?[n.desk,...floor.workstations.filter(s=>s!==n.desk)]:floor.workstations;for(const seat of seats){if(npcs.some(a=>a!==n&&a.task?.point?.seat===seat))continue;for(const p of seat.approaches){if(stationFree(n,task,p))add(p);}}return candidates;}
 if(task.b){const floor=task.b.floors[task.f],pattern=task.pattern||(task.id==='work'?jobPattern[n.work.type]:task.id==='errand'?/Касса|Товары/:/Столик кафе|Диван/);let objects=floor.objects.filter(o=>o.actions&&pattern?.test(o.name));if(!objects.length)objects=[point];objects.sort((a,b)=>dist(a,point)-dist(b,point));
  for(const o of objects){const room=roomForPoint(floor,o);if(!room)continue;for(const radius of [0,.65,1.05,1.45,1.85])for(let k=0;k<(radius?8:1);k++){const a=(k+(n.id%4)*.25)*Math.PI/4,p={x:o.x+radius*Math.cos(a),z:o.z+radius*Math.sin(a),anchor:o};if(Math.abs(p.x-room.x)>room.w-.33||Math.abs(p.z-room.z)>room.d-.33||floor.solids.some(q=>hitRect(p.x,p.z,q,.24))||floor.doors.some(d=>dist(d,p)<.72))continue;let clear=true;for(let t=.1;t<.95;t+=.15)if(floor.solids.some(q=>hitRect(p.x+(o.x-p.x)*t,p.z+(o.z-p.z)*t,q,.12))){clear=false;break;}if(clear)add(p);}}
 }else{add(point);for(const p of task.place?.park?.walkNodes||[])add(p);}
 return candidates.filter(p=>stationFree(n,task,p));}
// Player listings are reserved before citizens receive their permanent households.
const housingListings=[];
const listedDoors=new Map();
for(const b of new Set(homes.map(h=>h.b))){
 if(housingListings.length>=8)break;
 const units=homes.filter(h=>h.b===b);
 const floor=housingListings.length%Math.min(3,b.levels);
 const unit=units.find(h=>h.f===floor&&h.side===(housingListings.length%2?-1:1))||units[0];
 if(!unit)continue;
 const door=b.floors[unit.f].doors.find(d=>d.name==='Квартира №'+unit.number);
 if(!door)continue;
 const id='h'+b.id+'-'+unit.number;
 const listing={...unit,id,door,price:1650+unit.f*180+housingListings.length*160,rent:150+unit.f*20+housingListings.length*15};
 housingListings.push(listing);listedDoors.set(door,listing);
 (b.playerHousing??=[])[unit.f]=listing;
}
// Preserve the original eight listings and add the first-floor unit in House 2.
const extraUnit=homes.find(h=>h.b.name==='Дом №2'&&h.f===0&&h.number===2);
if(extraUnit&&!housingListings.some(h=>h.b===extraUnit.b&&h.f===extraUnit.f&&h.number===extraUnit.number)){
 const door=extraUnit.b.floors[extraUnit.f].doors.find(d=>d.name==='Квартира №'+extraUnit.number);
 if(door){const listing={...extraUnit,id:'h'+extraUnit.b.id+'-'+extraUnit.number,door,price:1650+housingListings.length*160,rent:150+housingListings.length*15};housingListings.push(listing);listedDoors.set(door,listing);(extraUnit.b.playerHousing??=[])[extraUnit.f]=listing;}
}
const listedHousingIds=new Set(housingListings.map(h=>h.b.id+':'+h.f+':'+h.number));
const suburbanHouseholds=homes.filter(h=>h.b.privateHouse);
const householdOrder=homes.filter(h=>!h.b.privateHouse&&!listedHousingIds.has(h.b.id+':'+h.f+':'+h.number))
 .sort((a,b)=>a.f-b.f||a.b.id-b.b.id||a.number-b.number);
const homeUse=new Map();
function housingInside(unit,x,z){
 return (x-unit.door.x)*unit.side>.045&&Math.abs(x-unit.b.x)<unit.b.w/2&&Math.abs(z-unit.b.z)<unit.b.d/2;
}
function housingUnitAt(b,f,x,z){const unit=b?.playerHousing?.[f];return unit&&housingInside(unit,x,z)?unit:null;}
function housingEntryBlocked(unit,actor,x,z){
 return !!unit&&housingInside(unit,x,z)&&!(buildingAt(actor)===unit.b&&housingInside(unit,actor.x,actor.z))&&!cityLife?.housingAccess(unit,actor);
}
function modertonFixtureApproach(m,p,solids){
 const dx=p.x-m.x,dz=p.z-m.z,front=dx*m.fx+dz*m.fz,side=Math.abs(dx*m.fz-dz*m.fx);
 const gap=front-m.depth/2;
 if(gap<.23||gap>.91||side>m.width/2+.18)return false;
 const target={x:m.x+m.fx*(m.depth/2+.035),z:m.z+m.fz*(m.depth/2+.035)};
 for(let t=0;t<.99;t+=.1){const x=p.x+(target.x-p.x)*t,z=p.z+(target.z-p.z)*t;if(solids.some(o=>o!==m&&!(Math.abs(o.x-m.x)<.001&&Math.abs(o.z-m.z)<.001&&Math.abs(o.w-m.w)<.001&&Math.abs(o.d-m.d)<.001)&&Math.abs(x-o.x)<o.w+.045&&Math.abs(z-o.z)<o.d+.045))return false;}
 return true;
}
// Household spots are cached, reserved independently, and kept clear of doors.
function homeCandidates(h,mode,slot){
 const cache=h.stations||(h.stations=new Map()),key=mode+':'+slot;if(cache.has(key))return cache.get(key);
 const fl=h.b.floors[h.f],rooms=fl.rooms.filter(r=>r.apartment===h.number&&homeRooms[mode]?.test(r.name)),out=[];
 const strict=['sleep','eat','wash','shower','dishes','breakfast','tea','dress'].includes(mode);
 function add(p,r,m=null){
  if(!r||Math.abs(p.x-r.x)>r.w-.34||Math.abs(p.z-r.z)>r.d-.34||fl.solids.some(q=>hitRect(p.x,p.z,q,.225))||fl.doors.some(d=>dist(d,p)<.70)||out.some(q=>dist(q,p)<.20))return;
  if(m&&!modertonFixtureApproach(m,p,fl.solids))return;
  out.push({x:p.x,z:p.z,fixture:m,faceX:m?.x??r.x,faceZ:m?.z??r.z});
 }
 for(const r of rooms)for(const m of r.furniture||[]){
  if(!homePatterns[mode]?.test(m.name))continue;
  for(const gap of [.36,.49,.64,.82])for(const ratio of [0,slot%2?-.35:.35,slot%2?.35:-.35,-.65,.65]){
   const off=ratio*m.width/2,front=m.depth/2+gap;
   add({x:m.x+m.fx*front+m.fz*off,z:m.z+m.fz*front-m.fx*off},r,m);
  }
  if(m.name==='Кровать')for(const sign of [-1,1])for(const z of [-.22,.15,.42]){
   const p={x:m.x+m.fz*sign*(m.width/2+.35)+m.fx*z,z:m.z-m.fx*sign*(m.width/2+.35)+m.fz*z};
   if(Math.abs(p.x-r.x)<r.w-.34&&Math.abs(p.z-r.z)<r.d-.34&&!fl.solids.some(q=>hitRect(p.x,p.z,q,.225))&&!fl.doors.some(d=>dist(d,p)<.70)&&!out.some(q=>dist(q,p)<.20))out.push({...p,fixture:m,faceX:m.x,faceZ:m.z});
  }
 }
 if(!strict&&!out.length)for(const r of rooms){
  for(const dx of [0,-.4,.4,-.8,.8])for(const dz of [0,-.4,.4,-.8,.8])add({x:r.x+dx,z:r.z+dz},r);
 }
 cache.set(key,out);return out;
}
function homeSpot(h,mode,slot){for(const key of [...new Set([mode,'rest','eat','wash','dress','sleep'])])for(const p of homeCandidates(h,key,slot)){if(npcs.some(n=>n.floor===h.f&&dist(n,p)<.60))continue;if(indoorRoute(h.b,h.f,liftPoint(h.b,h.f),p))return p;}const p=liftPoint(h.b,h.f);return {x:p.x,z:p.z};}
function spawnLegacyCitizen(i){const h=householdOrder[(i+5)%householdOrder.length],slot=homeUse.get(h)||0;homeUse.set(h,slot+1);const profile=jobProfiles[i%jobProfiles.length],workplaces=places.filter(p=>p.type===profile[1]);const oldWork=workplaces.filter(p=>!p.building.civic&&!p.building.bank&&!p.building.panoramic&&!p.building.mcd&&!p.building.aurora&&!p.building.shawarma&&!p.building.suburbShop&&!p.building.centralRetail),civicJob=profile[1]==='work'&&(i%18===0||i%41===0),work=civicJob?cityHall.place:oldWork[Math.floor(i/jobProfiles.length)%oldWork.length],workFloor=(i+1)%work.building.levels;const start=homeSpot(h,['eat','wash','rest','dress','tidy'][i%5],slot);npcs.push({id:i,name:residentName(i),job:civicJob?'сотрудник міської ради':profile[0],workAction:civicJob?'Работает с документами':profile[2],shiftStart:((Math.floor(i/10)%2)?840:440)+(i%5)*7,shiftEnd:((Math.floor(i/10)%2)?1280:840)+(i%5)*5,personality:pick(personalities),home:h.b.place,household:h,homeSlot:slot,work,workFloor,x:start.x,z:start.z,floor:h.f,angle:0,speed:1.45+rnd()*.45,food:58+rnd()*34,energy:70+rnd()*28,social:55+rnd()*40,hygiene:68+rnd()*29,offset:(i%17)*2,color:rgb(pick(clothes)),skin:rgb(pick(['d7aa88','b98765','eed0ac','9a725a'])),goal:null,task:null,path:[],state:'Дома',phase:rnd()*6.28,think:(i%50)*.18,chat:0,wait:0,stuck:0,activity:0,wallet:200+i*12,daysWorked:0,lastPaid:0});}
for(let i=0;i<200;i++)spawnLegacyCitizen(i);
{const mayorHome=householdOrder[9%householdOrder.length],mayorSlot=homeUse.get(mayorHome)||0;homeUse.set(mayorHome,mayorSlot+1);const mayorStart=homeSpot(mayorHome,'dress',mayorSlot);npcs.push({id:200,name:'Олег Гнатюк',job:'мер міста',workAction:'Проводит приём жителей и совещания',shiftStart:520,shiftEnd:1080,personality:personalities[0],home:mayorHome.b.place,household:mayorHome,homeSlot:mayorSlot,work:cityHall.place,workFloor:1,x:mayorStart.x,z:mayorStart.z,floor:mayorHome.f,angle:0,speed:1.58,food:78,energy:87,social:82,hygiene:84,offset:0,color:rgb('4e638e'),skin:rgb('d7aa88'),goal:null,task:null,path:[],state:'Дома',phase:1.2,think:.06,chat:0,wait:0,stuck:0,activity:0,wallet:1600,daysWorked:0,lastPaid:0,mayor:true});}
// New residents share existing apartments, with balanced households and independent routines.
const POPULATION=700;
const previousPopulation=400;
for(let i=201;i<POPULATION;i++){
 // Preserve the 210 roster and household IDs; allocate two thirds of the new residents to the center.
 const suburbResidentCount=Math.min(previousPopulation-201,suburbanHouseholds.length);
 const assignedSuburb=i<previousPopulation&&i>=previousPopulation-suburbResidentCount?suburbanHouseholds[(i-(previousPopulation-suburbResidentCount)+Math.floor(suburbResidentCount/2))%suburbResidentCount]:null;
 const newSuburb=i>=previousPopulation&&(i-previousPopulation)%3===2&&suburbanHouseholds.length>0;
 const pool=assignedSuburb?[assignedSuburb,...householdOrder]:newSuburb?[...suburbanHouseholds,...householdOrder]:householdOrder;
 const preferred=assignedSuburb||(newSuburb?suburbanHouseholds[Math.floor((i-previousPopulation)/3)%suburbanHouseholds.length]:householdOrder[(i*37+5)%householdOrder.length]);
 const ranked=pool.map((h,k)=>({h,k,load:homeUse.get(h)||0})).sort((a,b)=>(assignedSuburb?Number(b.h===assignedSuburb)-Number(a.h===assignedSuburb):0)||(newSuburb?Number(!!b.h.b.privateHouse)-Number(!!a.h.b.privateHouse):0)||a.load-b.load||Number(b.h===preferred)-Number(a.h===preferred)||((a.k+i*37)%householdOrder.length)-((b.k+i*37)%householdOrder.length));
 let h=null,slot=0,start=null;
 for(const entry of ranked){const candidate=entry.h,ss=entry.load;const p=homeSpot(candidate,['eat','wash','rest','dress','tidy'][i%5],ss);if(npcs.some(n=>n.floor===candidate.f&&dist(n,p)<.60)||candidate.b.floors[candidate.f].solids.some(o=>hitRect(p.x,p.z,o,.215)))continue;h=candidate;slot=ss;start=p;break;}
 // In the unlikely event that all normal furniture stations are occupied, use a
 // clear indoor position connected to the entrance instead of stacking residents.
 if(!h&&i>=previousPopulation){
  for(const entry of ranked){
   const candidate=entry.h,fl=candidate.b.floors[candidate.f];
   for(const room of fl.rooms.filter(room=>room.apartment===candidate.number)){
    for(let dx=-room.w+.4;dx<=room.w-.4;dx+=.7)for(let dz=-room.d+.4;dz<=room.d-.4;dz+=.7){
     if(h)continue;const p={x:room.x+dx,z:room.z+dz};
     if(fl.solids.some(o=>hitRect(p.x,p.z,o,.23))||fl.doors.some(d=>dist(p,d)<.7)||npcs.some(n=>n.floor===candidate.f&&dist(n,p)<.6)||!indoorRoute(candidate.b,candidate.f,liftPoint(candidate.b,candidate.f),p))continue;
     h=candidate;slot=entry.load;start=p;
    }
    if(h)break;
   }
   if(h)break;
  }
 }
 if(!h)throw Error('No safe residential spawn for citizen '+i);
 homeUse.set(h,slot+1);
 // These residents are not added to the already full fixed workstations.
 const kind=i%5,job=kind===0?'пенсионер':kind<=2?'студент':'самозанятый';
 npcs.push({id:i,name:residentName(i-1),job,workAction:'Свободный график',flexible:true,shiftStart:0,shiftEnd:0,personality:pick(personalities),home:h.b.place,household:h,homeSlot:slot,work:h.b.place,workFloor:h.f,x:start.x,z:start.z,floor:h.f,angle:0,speed:1.38+rnd()*.48,food:58+rnd()*34,energy:70+rnd()*28,social:55+rnd()*40,hygiene:68+rnd()*29,offset:(i%17)*2,color:rgb(pick(clothes)),skin:rgb(pick(['d7aa88','b98765','eed0ac','9a725a'])),goal:null,task:null,path:[],state:'Дома',phase:rnd()*6.28,think:1+(i%91)*.22,chat:0,wait:0,stuck:0,activity:0,wallet:300+(i*37)%650,daysWorked:0,lastPaid:0});
}
// Citizen life: compact, deterministic profiles and persistent state.
const lifeAudit={decisions:0,completed:0,shoppingTrips:0,baskets:0,checkout:0,meals:0,homeReturns:0,workBreaks:0,memories:0,preferences:0,byMode:{}};
const lifeTraits=[{name:'Домосед',home:23,out:0,social:4,fitness:0,study:5,thrift:12},{name:'Общительный',home:0,out:15,social:23,fitness:4,study:0,thrift:0},{name:'Активный',home:0,out:12,social:9,fitness:25,study:0,thrift:0},{name:'Любознательный',home:6,out:9,social:6,fitness:0,study:24,thrift:4},{name:'Практичный',home:13,out:2,social:2,fitness:3,study:8,thrift:22}];
const lifeNow=()=>day*1440+minutes;
function recordLife(n,text){const a=n.life.memory;a.push({text,at:Math.floor(lifeNow())});if(a.length>24)a.shift();lifeAudit.memories++;}
function safeCitizenNumber(v,def,lo,hi){return Number.isFinite(v)?clamp(v,lo,hi):def;}
const residentProgressDefaults=new Map();
for(const n of npcs){
 const p=lifeTraits[n.id%lifeTraits.length];
 n.life={p,shopPhase:null,shopId:null,shoppingList:[],returnHome:false,breakDay:-1,breakShift:-1,failed:{},lastChoice:null,follow:null,walkRemaining:0};
 const groceries={bread:1+n.id%2,milk:n.id%3===0?1:0,apple:n.id%4===0?1:0,water:1};
 residentProgressDefaults.set(n,{food:n.food,energy:n.energy,social:n.social,hygiene:n.hygiene,wallet:n.wallet,groceries});
 n.groceries={};
 restoreResidentProgress(n,saved?.citizens?.[n.id]);
}
function restoreResidentProgress(n,old){
 const initial=residentProgressDefaults.get(n),now=lifeNow();
 for(const k of ['food','energy','social','hygiene'])n[k]=safeCitizenNumber(old?.[k],initial[k],0,100);
 n.wallet=safeCitizenNumber(old?.wallet,initial.wallet,0,1e7);
 n.npcBank=safeCitizenNumber(old?.npcBank,0,0,1e7);
 n.nextBank=safeCitizenNumber(old?.nextBank,0,0,now+2000);
 n.nextMcd=safeCitizenNumber(old?.nextMcd,0,0,now+2000);
 const order=old?.mcdPending;
 n.mcdPending=Number.isFinite(order?.until)&&order.until>now?{
  until:Math.min(order.until,now+120),dish:Math.floor(safeCitizenNumber(order.dish,0,0,3)),collected:!!order.collected,readyAt:0
 }:null;
 n.lastPaid=safeCitizenNumber(old?.lastPaid,0,0,day);
 n.daysWorked=safeCitizenNumber(old?.daysWorked,0,0,1e5);
 n.life.mood=safeCitizenNumber(old?.mood,72+n.id%23,0,100);
 n.life.clean=safeCitizenNumber(old?.clean,65+n.id%24,0,100);
 n.life.nextShop=safeCitizenNumber(old?.nextShop,now+15+(n.id*13)%105,0,now+1440);
 n.life.lastMeal=safeCitizenNumber(old?.lastMeal,now-n.id%90,0,now);
 n.life.memory=Array.isArray(old?.memory)?old.memory.filter(m=>typeof m?.text==='string'&&Number.isFinite(m.at)).slice(-24).map(m=>({text:m.text.slice(0,110),at:m.at})):[];
 for(const g of groceryCatalog)n.groceries[g.id]=Math.floor(safeCitizenNumber(old?.groceries?.[g.id],initial.groceries[g.id]||0,0,99));
}
// Office desks are shared by three non-overlapping shifts; each worker has a fixed seat.
for(const b of buildings.filter(b=>b.type==='work')){const staff=npcs.filter(n=>n.work.building===b),lists=b.floors.map(f=>f.workstations.filter(s=>s.approaches.length)),seats=[];for(let k=0;k<Math.max(...lists.map(l=>l.length));k++)for(const l of lists)if(l[k])seats.push(l[k]);for(let i=0;i<staff.length;i++){const n=staff[i],shift=Math.floor(i/Math.ceil(staff.length/3)),seat=seats[(i%Math.ceil(staff.length/3))%seats.length];if(!seat)continue;n.desk=seat;n.workFloor=lists.findIndex(l=>l.includes(seat));const cohort=Math.floor(i/Math.ceil(staff.length/3));n.shiftStart=450+cohort*290;n.shiftEnd=n.shiftStart+265;}}
const bankStaff=npcs.filter(n=>n.work.type==='work'&&!n.work.building.civic&&!n.mayor).slice(0,4);const bankRoles=['кассир','консультант','специалист по обслуживанию','менеджер отделения'];for(let i=0;i<bankStaff.length;i++){const n=bankStaff[i];n.work=privatBank.place;n.workFloor=0;n.desk=privatBank.floors[0].workstations[i];n.shiftStart=510+i*4;n.shiftEnd=1050+i*4;n.job=bankRoles[i];n.workAction='Обслуживает клиентов';}
const skylineStaff=npcs.filter(n=>n.work.type==='work'&&!n.work.building.civic&&!n.work.building.bank&&!n.mayor).slice(4,16);
const skylineRoles=['администратор','дизайнер','аналитик','программист','инженер','менеджер','архитектор','бухгалтер','разработчик','руководитель проекта','специалист по кадрам','координатор'];
for(let i=0;i<skylineStaff.length;i++){const n=skylineStaff[i],f=i%3,list=skyline.floors[f].workstations.filter(s=>s.approaches.length);const ordered=f===0?[...list.filter(s=>s.room.name==='Ресепшен'),...list.filter(s=>s.room.name!=='Ресепшен')]:list;const seat=ordered[Math.floor(i/3)];if(!seat)continue;n.work=skyline.place;n.workFloor=f;n.desk=seat;n.job=skylineRoles[i];n.workAction='Работает · '+seat.room.name;n.shiftStart=510+i%4*9;n.shiftEnd=1050+i%4*9;}
const mcdStaff=npcs.filter(n=>n.work.type==='cafe'&&!n.work.building.mcd).filter((n,i)=>i%3===0).slice(0,6);for(const [i,n] of mcdStaff.entries()){const p=mcdonalds.staffPoints[i];n.work=mcdonalds.place;n.workFloor=p.f;n.mcdStation=p;n.desk=null;n.shiftStart=480+i*12;n.shiftEnd=1140+i*8;n.job=['кассир','кассир','сотрудник выдачи','бариста','повар','администратор зала'][i];n.workAction=['Принимает заказы','Обслуживает гостей','Выдаёт заказы','Готовит напитки','Работает на кухне','Следит за залом'][i];}
// Increase staffing without increasing city population; preserve existing key public service jobs.
const mcdExtra=npcs.filter(n=>n.work.type==='cafe'&&!n.work.building.mcd).sort((a,b)=>a.id-b.id).slice(0,6);
for(const [i,n] of mcdExtra.entries()){const p=mcdonalds.staffPoints[i];n.work=mcdonalds.place;n.workFloor=p.f;n.mcdStation=p;n.desk=null;n.job=mcdStaff[i].job;n.workAction=mcdStaff[i].workAction;mcdStaff.push(n);}
const bankExtra=npcs.filter(n=>n.work.type==='work'&&!n.work.building.civic&&!n.work.building.bank&&!n.work.building.panoramic&&!n.mayor).slice(0,2);
for(const [i,n] of bankExtra.entries()){n.work=privatBank.place;n.workFloor=0;n.desk=null;n.bankStation={x:privatBank.x+(i?3.5:-3.5),z:privatBank.z-3.4,yaw:0};n.job=i?'консультант банкоматов':'администратор зала банка';n.workAction=i?'Помогает клиентам с банкоматом':'Встречает посетителей банка';bankStaff.push(n);}
const auroraStaff=npcs.filter(n=>n.work.building===auroraMarket);const auroraPool=buildings.filter(b=>b.kiosk).flatMap(b=>npcs.filter(n=>n.work.building===b&&!n.mayor).slice(-2));while(auroraStaff.length<4&&auroraPool.length){const n=auroraPool.pop();n.work=auroraMarket.place;n.workFloor=0;n.desk=null;auroraStaff.push(n);}for(let i=0;i<auroraStaff.length;i++){const n=auroraStaff[i];n.workFloor=0;n.desk=null;n.auroraStation=auroraMarket.staffPoints[i%4];const lane=n.auroraStation.lane;n.job=lane?'кассир Авроры':'продавец Авроры';n.workAction=lane?'Работает на кассе №'+lane:'Помогает покупателям в зале';}
// Pharmacy: two counters, two shifts, fixed positions rather than generic shop targets.
const pharmacyStaff=npcs.filter(n=>n.work.building===podorozhnyk);
const pharmacyPool=npcs.filter(n=>!n.mayor&&!n.flexible&&n.work.building.kiosk&&!auroraStaff.includes(n));
while(pharmacyStaff.length<4&&pharmacyPool.length){const n=pharmacyPool.pop();n.work=podorozhnyk.place;pharmacyStaff.push(n);}
while(pharmacyStaff.length>4){const n=pharmacyStaff.pop(),b=buildings.filter(b=>b.kiosk).sort((a,b)=>npcs.filter(n=>n.work.building===a).length-npcs.filter(n=>n.work.building===b).length)[0];if(b){n.work=b.place;n.workFloor=0;n.job='Продавец';n.workAction='Обслуживает покупателей';}}
for(const [i,n] of pharmacyStaff.entries()){n.workFloor=0;n.desk=null;n.pharmacyStation=podorozhnyk.staffPoints[i%2];n.job='Фармацевт';n.workAction='Обслуживает покупателей в аптеке';}
 // Existing residents are assigned to the new kitchens, with staggered shifts.
const shawarmaStaff=[],shawarmaPool=npcs.filter(n=>!n.flexible&&!n.mayor&&n.work.type==='cafe'&&!n.work.building.mcd&&!n.work.building.shawarma);
const shawarmaReserve=npcs.filter(n=>n.flexible&&n.job==='самозанятый').slice(0,12);
for(const b of shawarmaKiosks){for(let i=0;i<2;i++){const n=shawarmaPool.shift()||shawarmaReserve.shift();if(!n)break;n.flexible=false;n.work=b.place;n.workFloor=0;n.desk=null;n.job='Повар шаурмичной';n.workAction='Готовит и выдаёт шаурму';shawarmaStaff.push(n);}}
 // Civic employees work during overlapping public opening hours, with reserved desks.
const civicStaff=npcs.filter(n=>n.work.building===cityHall),civicSeats=cityHall.floors.flatMap(f=>f.workstations.filter(s=>s.approaches.length).map(seat=>({seat,f:f.f})));
const civicJobs=[['секретарь','Секретариат','Регистрирует обращения'],['администратор','Ресепшен','Принимает посетителей'],['специалист','Отдел справок','Готовит справки'],['юрист','Юридический отдел','Проверяет документы'],['бухгалтер','Финансовый отдел','Проверяет бюджет'],['кадровик','Кадровый отдел','Обновляет кадровые записи'],['помощник мера','Приёмная','Ведёт запись на приём'],['сотрудник','Открытый офис','Обрабатывает заявления']];
const civicUsed=new Set();for(const [i,n] of [...civicStaff].sort((a,b)=>Number(!!b.mayor)-Number(!!a.mayor)).entries()){const j=n.mayor?['мер міста','Кабинет мера','Работает с обращениями и документами']:civicJobs[(i-1+civicJobs.length)%civicJobs.length];const entry=civicSeats.find(v=>!civicUsed.has(v.seat)&&v.seat.room.name===j[1])||civicSeats.find(v=>!civicUsed.has(v.seat));if(!entry)continue;civicUsed.add(entry.seat);n.desk=entry.seat;n.workFloor=entry.f;n.job=j[0];n.workAction=j[2];n.shiftStart=510+i%4*8;n.shiftEnd=1050+i%4*8;}
// Saved games restore the civic workforce to their scheduled workplace because positions were not stored in prior versions.
const churchVenue=buildings.find(b=>b.church);
// Audio remains a separate binary file, never embedded in game.js.
const churchConcertAudio=(function createChurchConcertAudio(){
 const PATH='./assets/audio/church-organ.mp3';
 let audio=null,graph=null,localURL=null,fileName='',preview=false,lastError='',pending=false,serial=0,nextTry=0,failures=0,endedDay=-1,activeDay=-1,needsSync=true,lastClock=null,elapsed=1,smoothed=0,lastMix=null;
 const audit={seeks:0,plays:0,mixUpdates:0,errors:0,streams:0};
 function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('moderton-church-audio',1);r.onupgradeneeded=()=>r.result.createObjectStore('tracks');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
 async function restore(){try{const d=await db(),r=d.transaction('tracks').objectStore('tracks').get('daily');r.onsuccess=()=>{if(r.result?.blob&&!localURL){localURL=URL.createObjectURL(r.result.blob);fileName=r.result.name;resetTrack();}d.close();};r.onerror=()=>d.close();}catch{}}
 function resetTrack(){serial++;pending=false;failures=0;nextTry=0;endedDay=-1;activeDay=-1;needsSync=true;lastClock=null;lastError='';if(audio){audio.pause();audio.src=localURL||PATH;audio.load();}}
 async function importTrack(file){if(!file||file.size>30000000||!(/audio/.test(file.type)||/\.mp3$/i.test(file.name)))throw Error('Выберите MP3 до 30 МБ');if(localURL)URL.revokeObjectURL(localURL);localURL=URL.createObjectURL(file);fileName=file.name;resetTrack();let persistent=false;try{const d=await db();await new Promise((resolve,reject)=>{const tx=d.transaction('tracks','readwrite');tx.objectStore('tracks').put({blob:file,name:file.name},'daily');tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});d.close();persistent=true;}catch{}return persistent;}
 function element(){
  if(graph?.context.state==='closed'){try{audio?.pause();graph.dispose();}catch{}audio=null;graph=null;pending=false;serial++;needsSync=true;lastMix=null;}
  if(!audio){const a=new Audio();a.preload='metadata';a.volume=0;a.src=localURL||PATH;audio=a;audit.streams++;
   a.addEventListener('ended',()=>{if(audio!==a)return;if(!preview)endedDay=day;else preview=false;});
   a.addEventListener('error',()=>{if(audio!==a)return;lastError='Ошибка загрузки MP3';pending=false;failures=Math.max(failures,1);nextTry=performance.now()+15000;audit.errors++;});
  }
  if(!graph){const attached=cityAudio?.attachChurchMedia?.(audio);if(attached){graph=attached;audio.volume=1;lastMix=null;}}
  return audio;
 }
 function pause(){preview=false;serial++;pending=false;if(audio&&!audio.paused)audio.pause();lastClock=null;lastMix=null;}
 function play(a,force=false){if(pending||!a.paused||!force&&(failures>=3||performance.now()<nextTry))return;pending=true;nextTry=performance.now()+3500;const id=++serial;audit.plays++;try{Promise.resolve(a.play()).then(()=>{if(id!==serial)return;lastError='';failures=0;}).catch(e=>{if(id!==serial)return;lastError=e.name==='NotAllowedError'?'Нажмите на экран для разрешения звука':String(e.name||e);if(e.name!=='NotAllowedError')failures++;nextTry=performance.now()+5000;}).finally(()=>{if(id===serial)pending=false;});}catch(e){pending=false;lastError=String(e);failures++;nextTry=performance.now()+5000;}}
 function acoustics(){
  const dx=Math.abs(player.x-churchVenue.x)-churchVenue.w/2,dz=Math.abs(player.z-churchVenue.z)-churchVenue.d/2;
  const signed=Math.max(dx,dz)>0?-Math.hypot(Math.max(dx,0),Math.max(dz,0)):Math.min(-dx,-dz);
  const s=clamp((signed+1.8)/4.0,0,1),inside=s*s*(3-2*s),d=Math.hypot(player.x-(churchVenue.x+6.65),player.z-(churchVenue.z-9.8));
  const outer=Math.max(0,1-d/42),gain=(.11*outer*(1-inside)+.53*inside)/(1+d*.016);
  return {gain,cut:1800+inside*6600,echo:.025+inside*.075};
 }
 function mix(a,m,dt){
  if(graph){if(!lastMix||Math.abs(m.gain-lastMix.gain)>.002||Math.abs(m.cut-lastMix.cut)>45||Math.abs(m.echo-lastMix.echo)>.002){graph.mix(m.gain,m.cut,m.echo);lastMix={...m};audit.mixUpdates++;}}
  else{const target=clamp(m.gain*(cityAudio?.config?.master??.75)*.74,0,1);smoothed+=(target-smoothed)*(1-Math.exp(-Math.max(.08,dt)*4));a.volume=clamp(smoothed,0,1);}
 }
 function align(a,pos){if(!needsSync||a.readyState<1||a.seeking||!Number.isFinite(a.duration))return;if(pos>=a.duration){endedDay=day;needsSync=false;if(!a.paused)a.pause();return;}try{if(Math.abs(a.currentTime-pos)>.75){a.currentTime=Math.max(0,pos);audit.seeks++;}needsSync=false;}catch{needsSync=false;}}
 function tick(dt=.18,force=false){
  try{
   if(preview)return;
   elapsed+=Number.isFinite(dt)?Math.max(0,dt):.18;if(!force&&elapsed<.18)return;const step=Math.min(.5,elapsed);elapsed=0;
   const enabled=cityAudio?.config?.enabled!==false,playing=churchVenue&&minutes>=720&&minutes<950&&publicHours(churchVenue)&&!paused&&!document.hidden&&enabled;
   if(!playing){if(audio&&!audio.paused)audio.pause();lastClock=null;return;}
   const pos=(minutes-720)/.65,m=acoustics(),clock=day*1440+minutes;
   if(activeDay!==day){activeDay=day;endedDay=-1;needsSync=true;lastClock=null;failures=0;nextTry=0;}
   if(lastClock!==null&&Math.abs(clock-lastClock)>4){needsSync=true;endedDay=-1;}lastClock=clock;
   if(endedDay===day)return;
   // Start only when audible. Once started, keep the same stream even outside.
   if((!audio||audio.paused)&&m.gain<.002)return;
   const a=element();mix(a,m,step);align(a,pos);if(endedDay===day)return;
   if(a.error){if(force&&performance.now()>=nextTry&&failures<3){failures++;a.load();nextTry=performance.now()+15000;}return;}
   if(a.paused)play(a,force);
  }catch(e){audit.errors++;lastError=String(e);nextTry=performance.now()+10000;if(audio&&!audio.paused)try{audio.pause();}catch{}}
 }
 function togglePreview(){try{if(preview){pause();return false;}const a=element();preview=true;failures=0;nextTry=0;needsSync=true;if(a.error)a.load();if(a.readyState>=1&&!a.seeking)a.currentTime=0;mix(a,{gain:.48,cut:8400,echo:.10},.5);if(!graph){smoothed=.45;a.volume=.45;}play(a,true);return true;}catch(e){lastError=String(e);preview=false;return false;}}
 function gesture(){if(!preview&&!paused&&!document.hidden)tick(.18,true);}
 document.addEventListener('pointerdown',gesture,{capture:true,passive:true});document.addEventListener('keydown',gesture,true);document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});restore();
 return {tick,pause,importTrack,togglePreview,description:()=>fileName||'church-organ.mp3 · запись из файлов игры',status:()=>({error:lastError,ready:audio?.readyState||0,playing:!!audio&&!audio.paused,graph:!!graph,...audit})};
})();
function churchProgramPanel(){
 panel('<div class="brand">ЦЕРКОВЬ · РАСПИСАНИЕ</div><h2>Приход и органный зал</h2><p>Открыто ежедневно 08:00–20:00</p><p>09:00–10:20 · Утренняя молитва<br>12:00–15:50 · Органный концерт<br>16:00–17:30 · Вечерняя служба</p><p>Священник: <span id="churchPriestName"></span></p><p>Музыкальная запись: <span id="churchFileName"></span></p><label>Импорт MP3 для ежедневного концерта <input type="file" accept="audio/mpeg,.mp3" id="churchFile"></label><p id="churchImportStatus" class="small">Запись находится в файлах игры.</p><button id="churchAudioTest">Проверить музыку</button><p id="churchLiveStatus" class="small"></p><button id="churchBack">Назад</button>');
 $('churchPriestName').textContent=churchPriest?.name||'Священник';$('churchFileName').textContent=churchConcertAudio.description();$('churchFile').onchange=async e=>{try{const persistent=await churchConcertAudio.importTrack(e.target.files[0]);if($('churchFileName'))$('churchFileName').textContent=churchConcertAudio.description();if($('churchImportStatus'))$('churchImportStatus').textContent=persistent?'Запись сохранена. Прозвучит на концерте.':'Запись загружена на текущий сеанс.';}catch(err){if($('churchImportStatus'))$('churchImportStatus').textContent=err.message;}};$('churchLiveStatus').textContent='Священник: '+(churchPriest?.state||'нет данных')+' · внутри: '+npcs.filter(n=>buildingAt(n)===churchVenue).length+' · направляются: '+npcs.filter(n=>n.task?.b===churchVenue&&buildingAt(n)!==churchVenue).length;$('churchAudioTest').onclick=()=>{const on=churchConcertAudio.togglePreview();$('churchAudioTest').textContent=on?'Остановить музыку':'Проверить музыку';setTimeout(()=>{if($('churchImportStatus')){const s=churchConcertAudio.status();$('churchImportStatus').textContent=s.error||(s.playing?'MP3 воспроизводится':'Запись готова');}},800);};$('churchBack').onclick=()=>{churchConcertAudio.pause();hidePanel();};
}
const churchPriest=npcs.filter(n=>n.flexible&&n.job==='самозанятый').sort((a,b)=>dist(a,churchVenue)-dist(b,churchVenue))[0]||npcs.find(n=>n.flexible);
if(churchPriest&&churchVenue){churchPriest.flexible=false;churchPriest.priest=true;churchPriest.job='Священник';churchPriest.workAction='Служит в церкви';churchPriest.work=churchVenue.place;churchPriest.workFloor=0;churchPriest.shiftStart=480;churchPriest.shiftEnd=1200;churchPriest.desk=null;churchPriest.food=Math.max(churchPriest.food,45);churchPriest.energy=Math.max(churchPriest.energy,45);churchPriest.hygiene=Math.max(churchPriest.hygiene,40);}
// Two local workers per grocery, with ordinary shifts and existing checkout service.
const suburbShopWorkers=new Set();
for(const b of suburbShops){
 const available=npcs.filter(n=>n.flexible&&!n.priest&&n.household.b.privateHouse&&!suburbShopWorkers.has(n)).sort((a,c)=>dist(a.household.b,b)-dist(c.household.b,b)||a.id-c.id);
 for(const n of available.slice(0,2)){suburbShopWorkers.add(n);n.flexible=false;n.work=b.place;n.workFloor=0;n.desk=null;n.job='Продавец продуктов';n.workAction='Обслуживает покупателей';}
}
// Existing residents staff the central shops, with ordinary schedules.
const retailWorkers=new Set();
for(const b of centralRetailShops){const pool=npcs.filter(n=>n.flexible&&!n.priest&&!n.mayor&&!retailWorkers.has(n)).sort((a,c)=>dist(a.household.b,b)-dist(c.household.b,b)||a.id-c.id);for(const n of pool.slice(0,2)){retailWorkers.add(n);n.flexible=false;n.work=b.place;n.workFloor=0;n.desk=null;n.job=b.retailKind==='bakery'?'Продавец пекарни':'Продавец';n.workAction='Обслуживает покупателей · '+b.name;}}
for(const n of npcs)n.originalOfficeShift=n.shiftStart;for(const b of businessBuildings){const h=b.business;h.staff=npcs.filter(n=>n.work.building===b).sort((a,c)=>Number(a.mayor||false)-Number(c.mayor||false)||(b.name==='Офис Northline'?a.originalOfficeShift-c.originalOfficeShift:0)||a.workFloor-c.workFloor||a.id-c.id);h.keeper=h.staff[0]||null;const long=h.close-h.open>650;for(let i=0;i<h.staff.length;i++){const n=h.staff[i],late=long&&i%2===1;n.shiftStart=late?h.open+Math.floor((h.close-h.open)*.40):h.open+(i?Math.min(30,i*4):0);n.shiftEnd=long&&!late&&h.staff.length>1?h.open+Math.floor((h.close-h.open)*.65):h.close;if(b.name==='Офис Northline'){const cohort=clamp(Math.round((n.originalOfficeShift-450)/290),0,2);const slice=Math.floor((h.close-h.open)/3);n.shiftStart=h.open+cohort*slice;n.shiftEnd=cohort===2?h.close:n.shiftStart+slice;}n.offset=0;n.keyholder=i===0||i===h.staff.length-1;}}
for(const [i,n] of mcdStaff.entries()){const h=mcdonalds.business,late=i>=6,mid=h.open+Math.floor((h.close-h.open)/2);n.shiftStart=late?mid:h.open+(i%6)*2;n.shiftEnd=late?h.close:mid;n.keyholder=i===0||i===mcdStaff.length-1;}mcdonalds.business.keeper=mcdStaff[0];
const phHours=podorozhnyk.business,phMid=Math.floor((phHours.open+phHours.close)/2);
for(const [i,n] of pharmacyStaff.entries()){n.shiftStart=i<2?phHours.open:phMid;n.shiftEnd=pharmacyStaff.length<=2?phHours.close:i<2&&pharmacyStaff.length>i+2?phMid:phHours.close;n.keyholder=true;}
phHours.keeper=pharmacyStaff[0]||phHours.keeper;
for(const b of shawarmaKiosks){const h=b.business;h.open=480;h.close=1320;const workers=shawarmaStaff.filter(n=>n.work.building===b),mid=Math.floor((h.open+h.close)/2);for(const [i,n] of workers.entries()){n.shiftStart=i===0?h.open:mid;n.shiftEnd=i===0&&workers.length>1?mid:h.close;n.keyholder=true;}h.keeper=workers[0]||null;}
 // Counter shifts overlap through the handover. Sales still require a cashier at the counter.
const auroraHours=auroraMarket.business;
const auroraHandover=Math.floor((auroraHours.open+auroraHours.close)/2);
for(const n of auroraStaff){
 const lane=n.auroraStation.lane;
 if(!lane)continue;
 n.shiftStart=lane===1?auroraHours.open:auroraHandover-30;
 n.shiftEnd=lane===1?auroraHandover+30:auroraHours.close;
 n.keyholder=true;
}
auroraHours.keeper=auroraStaff.find(n=>n.auroraStation.lane===1)||auroraHours.keeper;
if(saved)for(const n of [...civicStaff,...bankStaff,...skylineStaff]){const t=(minutes+n.offset)%1440;if(!n.desk||t<n.shiftStart||t>=n.shiftEnd||n.energy<18||n.hygiene<24||n.food<26)continue;const point=n.desk.approaches.find(p=>Math.hypot(p.x-player.x,p.z-player.z)>.8||player.floor!==n.workFloor);if(!point)continue;n.x=point.x;n.z=point.z;n.floor=n.workFloor;n.angle=n.desk.yaw;n.task={id:'work',b:n.work.building,f:n.workFloor,point,place:n.work,mode:'work',state:n.workAction,duration:Infinity};n.arrived=true;n.seated=n.desk;n.state=n.workAction;n.activity=0;n.think=3;}
// Building entrance traffic: approach slots are reserved before a journey starts.
const gateAudit={entered:0,exited:0,waiting:0,diverted:0,timeouts:0,peakIncoming:0,peakOutgoing:0};
const gateOwners=new Map();
function gateTrips(b,dir,n){return (trafficReady?npcs.concat(trafficVisitors):npcs).filter(a=>a!==n&&a.path.some(p=>p.kind==='gateEnd'&&p.gate===b&&p.direction===dir));}
function gateAvailable(n,task){const current=buildingAt(n),target=task.b||null;if(target?.business&&current!==target&&!businessPlan(target,n))return false;if(current===target)return true;if(current&&gateTrips(current,'out',n).length>=2)return false;if(target&&(target.bank||target.mcd)&&n.work.building!==target&&gateTrips(target,'in',n).filter(a=>a.work.building!==target).length>=4)return false;if(target&&(gateTrips(target,'in',n).length>=(target.mcd||target.bank?6:target.civic||target.aurora||target.church?4:2)||n.gateCooldown?.b===target&&n.gateCooldown.left>0))return false;return true;}
function gateStage(b,slot){if(b.entryAxis==='x')return entryPoint(b,1.95,slot===0?-1.65:1.65);if(b.suburbShop)return {x:b.x+(slot===0?-.65:.65),z:b.entryZ+b.front*1.95};if(b.church)return {x:b.x+(slot===0?-1.25:slot===1?1.25:slot===2?-2.6:2.6),z:b.entryZ+b.front*(slot<2?1.75:2.1)};if((b.mcd||b.bank)&&slot>=4)return {x:b.x+(slot===4?-1:1)*4.65,z:b.entryZ+b.front*2.80};if((b.civic||b.mcd||b.bank||b.aurora)&&slot>=2)return {x:b.x+(slot===2?-1:1)*3.05,z:b.entryZ+b.front*2.80};return {x:b.x+(slot===0?-1:1)*1.65,z:b.entryZ+b.front*1.95};}
function gateClearIn(b){return entryPoint(b,-1.85);}
function gateClearOut(b){return entryPoint(b,1.95);}
function gateAcquire(n,p){const b=p.gate;if(p.direction==='in'&&!businessEntry(b,n))return false;if(p.direction==='in'&&b.business?.phase==='closed'&&n===b.business.keeper){setBusinessPhase(b,'staff',n);refreshBusinessLighting();}let owner=gateOwners.get(b);if(owner&&(!owner.path.some(q=>q.gate===b&&q.kind==='gateEnd')||owner.liftRide||dist(owner,entryPoint(b))>4.5)){gateOwners.delete(b);owner=null;stabilityAudit.gateExpirations++;}if(owner&&owner!==n)return false;
 if(n.gateRequest?.b!==b||n.gateRequest?.direction!==p.direction)n.gateRequest={b,direction:p.direction,at:speechClock};
 const ready=[...gateTrips(b,'out',n),...gateTrips(b,'in',n)].filter(a=>a.path[0]?.kind==='gateStart'&&dist(a,a.path[0])<.28);
 const outranks=a=>{const other=a.path[0],at=a.gateRequest?.b===b?a.gateRequest.at:speechClock,age=speechClock-n.gateRequest.at,otherAge=speechClock-at;const own=age+(p.direction==='out'?4:0),theirs=otherAge+(other.direction==='out'?4:0);return theirs>own+.001||Math.abs(theirs-own)<=.001&&a.id<n.id;};
 if(ready.some(outranks))return false;
 // Never initiate an inward crossing while another person is in the doorway.
 const doorway=entryPoint(b);if((player.floor||0)===0&&dist(player,doorway)<.63)return false;if((trafficReady?npcs.concat(trafficVisitors):npcs).some(a=>a!==n&&!a.liftRide&&a.floor===0&&dist(a,doorway)<.53))return false;
 gateOwners.set(b,n);n.gateWait=0;n.gateHeld=0;n.gateRequest=null;locomotionAudit.gateGrants++;return true;}
function releaseGates(n){for(const [b,a] of gateOwners)if(a===n)gateOwners.delete(b);n.gateHeld=0;n.gateRequest=null;}
function retreatGate(n,b){releaseGates(n);n.gateCooldown={b,left:18+n.id%13};n.gateWait=0;n.stuck=0;n.gridlock=0;n.arrived=false;n.seated=null;n.lying=null;n.task=null;n.path=[];n.think=2+n.id%5*.3;n.state='Освобождает вход';gateAudit.timeouts++;
 const here=buildingAt(n);if(here){if(!recoverCitizen(n)){const p=liftPoint(here,n.floor||0),path=indoorRoute(here,n.floor||0,n,p);if(path)n.path=path;}return;}
 const opts=[];for(const dx of [-3.5,3.5,-5,5])for(const dz of [2.1,2.8]){let p=entryPoint(b,dz,dx);if(!onRoad(p.x,p.z)&&!blocked(p.x,p.z,n,true)&&!buildingAt(p)&&freeOfActors(n,p.x,p.z,0,.85))opts.push(p);}opts.sort((a,c)=>dist(n,a)-dist(n,c));for(const p of opts){let r=route(n,p);if(r.length){n.path=r;n.think=1;return;}}}
// Replace a right-angle waypoint with a short quadratic arc only when its
// complete sampled path stays on the same floor, clear of walls and crossings.
function softenCitizenPath(start,path,building,f){
 if(path.length<2)return path;
 const result=[];let rounded=0;
 for(let i=0;i<path.length;i++){
  const corner=path[i],next=path[i+1],prev=result[result.length-1]||start;
  if(rounded>=12||!next||corner.kind||next.kind||prev.kind){result.push(corner);continue;}
  const a=dist(prev,corner),b=dist(corner,next),radius=Math.min(.48,a*.31,b*.31);
  if(radius<.18){result.push(corner);continue;}
  const ux=(prev.x-corner.x)/a,uz=(prev.z-corner.z)/a;
  const vx=(next.x-corner.x)/b,vz=(next.z-corner.z)/b;
  const angle=ux*vx+uz*vz;
  if(angle<-.94||angle>.64||building?.floors[f]?.doors.some(d=>dist(d,corner)<1.35)){
   result.push(corner);continue;
  }
  const arc=[0,1/3,2/3,1].map(t=>({x:corner.x+radius*((1-t)**2*ux+t*t*vx),z:corner.z+radius*((1-t)**2*uz+t*t*vz)}));
  const points=[prev,...arc,next];
  if(!building&&[corner,...arc].some(p=>onRoad(p.x,p.z))){
   result.push(corner);continue;
  }
  const clear=points.every((p,j)=>!j||crowdSegmentClear(points[j-1],p,building,f));
  if(clear){result.push(...arc);rounded++;}else result.push(corner);
 }
 return result;
}
function planCitizen(n,task){const current=buildingAt(n),target=task.b||null;const unit=target&&housingUnitAt(target,task.f,task.point.x,task.point.z);if(unit&&task.mode!=='playerGuest'&&!cityLife?.housingAccess(unit,n))return null;let f=n.floor||0,at={x:n.x,z:n.z},path=[];if(!gateAvailable(n,task))return null;const add=p=>path.push({...p});const walk=(b,f,a,d)=>{let p=indoorRoute(b,f,a,d);if(!p)return false;for(const q of softenCitizenPath(a,p,b,f))add(q);return true;};const lift=(b,to)=>{const p=b.mcd?stairLanding(b,f,false):liftPoint(b,f);if(!walk(b,f,at,p))return false;add({kind:b.mcd?'stairs':'lift',b,to,x:p.x,z:p.z});f=to;at=b.mcd?stairLanding(b,f,true):liftPoint(b,f);return true;};
 if(current===target&&current){if(f!==task.f&&!lift(current,task.f))return null;if(!walk(current,task.f,at,task.point))return null;return path;}
 if(current){if(f!==0&&!lift(current,0))return null;const hold=gateClearIn(current);if(!walk(current,0,at,hold))return null;add({...hold,kind:'gateStart',gate:current,direction:'out'});add(innerEntry(current));add(outerEntry(current));at=gateClearOut(current);add({...at,kind:'gateEnd',gate:current,direction:'out'});}
 if(target){const other=gateTrips(target,'in',n),used=new Set(other.flatMap(a=>a.path.filter(p=>p.kind==='gateEnd'&&p.gate===target&&p.direction==='in').map(p=>p.slot))),slot=Array.from({length:target.mcd||target.bank?6:target.civic||target.aurora||target.church?4:2},(_,i)=>i).find(i=>!used.has(i))??0,hold=gateStage(target,slot);const street=route(at,hold);if(!street.length)return null;for(const p of softenCitizenPath(at,street,null,0))add(p);add({...hold,kind:'gateStart',gate:target,direction:'in'});add(outerEntry(target));add(innerEntry(target));at=gateClearIn(target);add({...at,kind:'gateEnd',gate:target,direction:'in',slot});f=0;if(task.f!==0&&!lift(target,task.f))return null;if(!walk(target,task.f,at,task.point))return null;}
 else{const street=route(at,task.point);if(!street.length)return null;for(const p of softenCitizenPath(at,street,null,0))add(p);}
 return path;
}
const {dialogueBank,greetings,farewells,replyGreetings,expandedDialogue,everydayDialogue,everydayAliases}=modertonDialogue;
const worldLocation=Object.freeze({city:'Джонсон',state:'Модертон'});
for(const n of npcs){n.city=worldLocation.city;n.stateName=worldLocation.state;}
const dialogueTopics=Object.fromEntries(Object.entries(dialogueBank).map(([k,v])=>[k,v.split('\n').map(l=>l.split('|'))]));
for(const [topic,pairs] of Object.entries(expandedDialogue)){dialogueTopics[topic]=(dialogueTopics[topic]||[]).concat(pairs);}
for(const topic of ['street','general','neighbors','travel']){(dialogueTopics[topic]||=[]).push(['Мы ведь в Джонсоне?','Да, Джонсон — город в штате Модертон.'],['Ты местный житель?','Да, я живу в Джонсоне.']);}

const speechAudit={started:0,completed:0,lines:0,topics:{},activityKinds:{}};let speechClock=0,socialCursor=0;const conversations=new Set(),speechLog=[];let speechSerial=0;
const speechPick=a=>a[Math.floor(Math.random()*a.length)];
const diaryActivities=new Set(['work','breakfast','sleep','shop','eat','study','read','exercise','rest','civicVisit','bankVisit','mcdMeal','auroraVisit','bench','coffee']);
function recordDialogueActivity(n){
 if(!diaryActivities.has(n.task?.mode)||!n.task.state)return;
 const line='Занятие: '+n.task.state+' · '+(buildingAt(n)?.name||parkAt(n)?.name||'улица');
 if(!n.life.memory.slice(-4).some(event=>event.text===line&&lifeNow()-event.at<75))recordLife(n,line);
}
function citizenGender(n){return feminineFirstNames.has(String(n.name||'').split(' ')[0])?'женщина':'мужчина';}
function citizenIdentity(n){
 const h=n.household,work=n.work?.building,brain=n.brain,room=buildingAt(n)?.floors[n.floor||0]?.rooms.find(r=>Math.abs(n.x-r.x)<r.w&&Math.abs(n.z-r.z)<r.d);
 return {id:n.id,name:n.name,city:worldLocation.city,state:worldLocation.state,gender:citizenGender(n),job:n.job,character:n.life?.p?.name||n.personality,
  home:h?{building:h.b.name,apartment:h.number,floor:h.f+1}:null,
  work:work?{building:work.name,floor:(n.workFloor||0)+1,role:n.workAction,shift:n.shiftEnd>n.shiftStart?fmtNpcTime(n.shiftStart)+'–'+fmtNpcTime(n.shiftEnd):'свободный график',daysWorked:n.daysWorked||0}:null,
  current:{building:buildingAt(n)?.name||parkAt(n)?.name||'улица',floor:(n.floor||0)+1,room:room?.name||null,state:n.state,task:n.task?.state||null,plan:h?actualPlan(n):n.state},
  needs:{mood:Math.round(n.life?.mood||0),energy:Math.round(n.energy||0),food:Math.round(n.food||0),hygiene:Math.round(n.hygiene||0),social:Math.round(n.social||0)},
  finances:{currency:'UAH (игровые гривны)',cash:Math.floor(n.wallet||0),balance:Math.floor(n.npcBank||0),bank:'ПриватБанк',paymentSystem:n.id%2?'MasterCard':'Visa',cardType:'виртуальная игровая дебетовая карта'},
  groceries:Object.entries(n.groceries||{}).filter(([k,v])=>v>0).map(([k,v])=>({name:groceryCatalog.find(g=>g.id===k)?.name||k,count:v})),
  recentEvents:(n.life?.memory||[]).slice(-24).map(e=>({day:Math.floor(e.at/1440),time:fmtNpcTime(Math.floor(e.at%1440)),event:e.text.slice(0,110)})),
  doneToday:brain?.day===day?Object.keys(brain.done||{}).filter(k=>brain.done[k]).slice(0,18):[],
  lastTalk:n.encounter??null};
}
function dialogueCityFacts(n){
 const venues=buildings.filter(b=>b.type!=='home'&&b.type!=='residence').map(b=>({name:b.name,type:b.type,open:b.business?publicHours(b):null,hours:b.business?businessHours(b):null,floors:b.levels}));
 const homesNear=buildings.filter(b=>b.type==='home'||b.type==='residence').sort((a,b)=>dist(a,n)-dist(b,n)).slice(0,6).map(b=>b.name);
 return {name:worldLocation.city,state:worldLocation.state,day,time:fmtNpcTime(Math.floor(minutes)),weather:weather?.name||null,population:npcs.length,venues,nearbyResidentialBuildings:homesNear,
  parks:parks.map(p=>p.name||'Городской парк'),bank:{name:'ПриватБанк',services:['счёт','наличные','банкоматы','карты Visa и MasterCard','игровые кредиты и ипотека для игрока']},
  restaurant:{name:mcdonalds.name,menu:citizenMenu.map(x=>({name:x.name,price:x.price}))},
  shops:{groceryPrices:groceryCatalog.map(g=>({name:g.name,price:g.price})),multimarket:auroraMarket?.name||'Аврора'},
  facts:'Джонсон — город, Модертон — штат. Все постоянные жители живут в Джонсоне. Только вымышленный игровой город; не выдумывать реальные адреса, номера карт или неподтверждённые события.'};
}
function fullDialogueFacts(n,question,baseline,other=null){
 const here=buildingAt(n)?.name||parkAt(n)?.name||'улица';
 const contacts=npcs.filter(m=>m!==n&&(m.household===n.household||acquaintance.has(pairKey(n,m)))).map(m=>({name:m.name,gender:citizenGender(m),job:m.job,relation:m.household===n.household?'сосед по квартире':'знакомый',meetings:acquaintance.get(pairKey(n,m))||0})).sort((a,b)=>b.meetings-a.meetings).slice(0,20);
 return {id:n.id,day,time:fmtNpcTime(Math.floor(minutes)),mode:n.task?.mode||n.state,place:here,stamp:n.life?.memory?.at(-1)?.at??0,question,baseline,
  person:citizenIdentity(n),city:dialogueCityFacts(n),contacts,other:other?{id:other.id,name:other.name,gender:citizenGender(other),job:other.job,activity:other.task?.state||other.state,meetings:acquaintance.get(pairKey(n,other))||0}:{name:'Игрок'},
  conversationMemory:npcDialogueAI.historyFor(n.id,other?.id??null,question)};
}
function dialogueFacts(n,question,baseline,other=null){
 try{return fullDialogueFacts(n,question,baseline,other);}catch(error){console.warn('NPC context fallback:',error?.name||'Error');return {id:n.id,day,time:fmtNpcTime(Math.floor(minutes)),question,baseline,city:{name:worldLocation.city,state:worldLocation.state},person:{name:n.name,city:worldLocation.city,homeState:worldLocation.state,job:n.job,gender:citizenGender(n),state:n.state,cash:Math.floor(n.wallet||0),balance:Math.floor(n.npcBank||0)},other:other?{id:other.id,name:other.name}:null,conversationMemory:npcDialogueAI.historyFor(n.id,other?.id??null,question)};}
}
// Generate each conversational turn in sequence, using the actual previous utterance.
function quietChurch(n){const b=buildingAt(n);return Boolean(b?.church&&['concert','prayer','service'].includes(churchPeriod(minutes)));}
function ambientAnswerValid(line,previous,expectsQuestion){if(typeof line!=='string'||!line.trim())return false;const norm=s=>s.toLowerCase().replace(/[^а-яёa-z0-9]/gi,'');if(previous&&norm(line)===norm(previous))return false;if(expectsQuestion&&!line.trim().endsWith('?'))return false;if(/(?:потом|после|скоро|позже|дальше|а затем|а там|может быть|может,)[^.!?]{0,100}(?:пойду|зайду|схожу|отправлюсь|прогуляюсь|поеду|загляну|куплю|посещу|вернусь|побегу|буду работать)/i.test(line))return false;return true;}
function prepareAmbientLine(c){
 if(c.aiPending||c.aiTurns>=5||c.index>=c.lines.length||quietChurch(c.a)||quietChurch(c.b))return;
 const info=npcDialogueAI.info();
 if(!info.ambient||info.provider==='off'||!info.hasKey||dist(c.a,player)>14||buildingAt(c.a)!==buildingAt(player)||c.a.floor!==player.floor)return;
 const index=c.index,[n,baseline]=c.lines[index],other=n===c.a?c.b:c.a;
 const isQuestion=index%2===0;
 const previous=c.lastLine||'';
 const question=isQuestion?'Задай '+other.name+' естественный вопрос по теме разговора: '+c.topic+'.'+(previous?' Отреагируй на его ответ: '+previous:''):previous;
 const facts=dialogueFacts(n,question,baseline,other);facts.dialogueTurn={kind:'npc',role:isQuestion?'question':'answer',speaker:n.name,recipient:other.name,lastSpeaker:c.lastSpeaker?.name||null,lastUtterance:previous,topic:c.topic};
 const result=npcDialogueAI.reply(facts,true);
 if(ambientAnswerValid(result.cached,previous,isQuestion))c.lines[index]=[n,result.cached];
 if(!result.pending)return;
 const pending=c.aiPending={index,deadline:performance.now()+36000,done:false};
 c.aiTurns++;result.pending.then(line=>{if(conversations.has(c)&&c.index===index&&c.aiPending===pending&&ambientAnswerValid(line,previous,isQuestion))c.lines[index]=[n,line];pending.done=true;});
}
function speak(n,text,seconds=4,recipient=null){if(!text)return;const interlocutor=recipient||(activeTalk?.n===n?player:null);if(!interlocutor||interlocutor===n)return; if(interlocutor!==player&&(!n.conversation||!conversations.has(n.conversation)||!(n.conversation.a===interlocutor||n.conversation.b===interlocutor)))return;
 if(/(?:я |скоро |потом )?(?:пойду|зайду|отправлюсь) (?:в магазин|за покупками|за продуктами)/i.test(text)&&n.task?.mode!=='shop')text='Надо будет купить продукты, когда появится время.';
 if(/пойдём|пойдем|зайдём|зайдем|давай,|посмотрим на спортивную/i.test(text))text='Здесь приятно пообщаться.';
 if(/скоро (?:приготовлю|поем|сделаю перерыв)|сделаю это после завтрака|сделаю копию|сделаю паузу/i.test(text))text='Нужно найти для этого время.';
const expression=/(?:^|\s)рад(?:[ао])?(?:[\s,.!?]|$)|отличн|спасибо|здорово|класс|приятно|доброе утро/i.test(text)?1:
 /устал|груст|жалко|боюсь|плохо|тревож|опозда/i.test(text)?-1:/[!?]/.test(text)?2:0;
 if(!n.seated&&!n.lying){const kind=/до свидания|до встречи|пока[!.]|увидимся|счастливо/i.test(text)?'farewell':/^(привет|здравствуйте|добрый день|доброе утро)/i.test(text)?'hello':expression===1?'joy':expression===-1?'concern':/^(да[,.!]|согласен|верно|конечно)/i.test(text)?'agree':expression===2&&text.includes('!')?'surprise':null;if(kind)n.socialGesture={kind,since:speechClock,until:speechClock+Math.min(seconds,2.1)};}
 n.speech={text,expression,recipient:interlocutor===player?'Вы':interlocutor.name,since:speechClock,until:speechClock+seconds};speechLog.push({id:++speechSerial,n,text,recipient:n.speech.recipient,time:speechClock,x:n.x,z:n.z,f:n.floor,b:buildingAt(n)});if(speechLog.length>100)speechLog.shift();speechAudit.lines++;cityAudio?.say(n,text,interlocutor===player);return text;}
function speechContext(n,other){const b=buildingAt(n);if(b){if(b.type==='home'||b.type==='residence'){if(other&&n.household===other.household)return 'family';const room=roomForPoint(b.floors[n.floor||0],n);return room&&room.apartment?'home':'neighbors';}if(b.type==='work')return n.seated||other?.seated?'colleagues':'work';if(b.type==='cafe')return 'food';if(b.type==='shop')return 'shop';if(b.type==='library')return 'library';if(b.type==='gym')return 'sport';}if(parkAt(n))return 'parkFriends';return 'street';}
function topicFor(a,b){
 const main=speechContext(a,b),opts=[main,main,main],modes=[a.task?.mode,b.task?.mode];
 const alternatives={family:['home','food'],home:['home','chores'],neighbors:['general','travel'],colleagues:['computer','work'],work:['colleagues','work'],street:['street','travel','general'],parkFriends:['park','leisure','weather'],food:['food','service'],shop:['shop','service'],library:['library'],sport:['sport']};
 opts.push(...(alternatives[main]||[]));
 if(['family','home'].includes(main)){const house=buildingAt(a),room=house&&roomForPoint(house.floors[a.floor||0],a);if(room?.name==='Кухня'||modes.some(m=>['eat','mealprep','unpack','dishes','tea','breakfast'].includes(m)))opts.push('kitchen','kitchen','kitchen');if(modes.some(m=>['tidy','laundry','cleanroom','dress','plants'].includes(m)))opts.push('chores','chores','chores');}
 if(main==='shop'&&modes.includes('shop'))opts.push('checkout','checkout','checkout');
 if(['work','colleagues'].includes(main)&&modes.includes('workbreak'))opts.push('workbreak','workbreak','workbreak');
 if(['street','parkFriends','neighbors','home','family'].includes(main)){if(minutes>=360&&minutes<660)opts.push('morning');else if(minutes>=1080&&minutes<1370)opts.push('evening');}
 return speechPick(opts);
}
// A ray through actual wall geometry, not a movement collision ray through desks and chairs.
function speechClear(a,b){if(a.stairActive||b.stairActive)return false;const f=a.floor||0;if((b.floor||0)!==f)return false;const A=buildingAt(a),B=buildingAt(b);if(A!==B)return false;if(!A)return !buildings.some(v=>{const dx=b.x-a.x,dz=b.z-a.z;return segmentBox(a.x,a.z,dx,dz,v.x,v.z,v.w/2,v.d/2);});const level=A.floors[f];if(!level)return false;const dx=b.x-a.x,dz=b.z-a.z;for(const w of level.opaqueBoxes){if(w.kind!=='wall'||w.y-w.h>level.y+1.3||w.y+w.h<level.y+.95)continue;if(segmentBox(a.x,a.z,dx,dz,w.x,w.z,w.w,w.d))return false;}for(const d of level.doors){if(dist(d,a)>dist(a,b)+1)continue;for(const w of doorLeaves(d))if(segmentBox(a.x,a.z,dx,dz,w.x,w.z,w.w,w.d))return false;}return true;}
function segmentBox(x,z,dx,dz,cx,cz,w,d){let lo=.06,hi=.94;for(const [p,v,c,r] of [[x,dx,cx,w],[z,dz,cz,d]]){if(Math.abs(v)<1e-7){if(p<c-r||p>c+r)return false;continue;}let a=(c-r-p)/v,b=(c+r-p)/v;if(a>b)[a,b]=[b,a];lo=Math.max(lo,a);hi=Math.min(hi,b);if(lo>hi)return false;}return true;}
let activeTalk=null,lastSocialTick=0;const acquaintance=new Map();
function pairKey(a,b){return a.id<b.id?a.id+':'+b.id:b.id+':'+a.id;}
function endConversation(c){if(!conversations.delete(c))return;for(const n of [c.a,c.b]){if(n.conversation===c)n.conversation=null;if(c.index>=c.lines.length&&!n.seated&&!n.lying&&!n.path.length)n.socialGesture={kind:'farewell',since:speechClock,until:speechClock+1.45};n.greetCooldown=12+n.id%16;n.social=clamp(n.social+5,0,100);}speechAudit.completed++;if(c.index>=2){const key=pairKey(c.a,c.b);acquaintance.delete(key);acquaintance.set(key,Math.min(99,(c.previousMeetings||0)+1));for(const [n,m] of [[c.a,c.b],[c.b,c.a]]){n.life.mood=clamp(n.life.mood+2+n.life.p.social*.05,0,100);recordLife(n,'Общался с '+m.name);}}}
const pedestrianAudit={blockedChats:0,chatInterrupts:0,detours:0,stationMoves:0,escapeMoves:0,holdReleased:0,habitCancelled:0};
function streetPeers(n,r=2.0){return nearbyActors(n.x,n.z,0,r).filter(o=>o!==n&&!o.liftRide&&!buildingAt(o)&&dist(n,o)<r);}
function streetChatRisk(n){if(buildingAt(n))return false;if(n.pedestrianRescue||n.crossingFlow||n.exitYield||n.trafficWait||onRoad(n.x,n.z)||crosswalkAt(n.x,n.z,1.25)||n.path[0]?.kind||n.streetGesture||n.streetYieldUntil>speechClock)return true;const near=streetPeers(n,1.85);return near.length>=3||near.some(o=>o.stuck>1.1||o.gridlock>2);}
function serviceConversationBlocked(n){const t=n.task,b=buildingAt(n);if(t?.queue||t?.serviceKind||['shop','pharmacyVisit','mcdOrder','bankVisit','civicVisit','auroraVisit'].includes(t?.mode))return true;if(t?.mode==='work'&&t.b===b&&(b?.type==='shop'||b?.type==='cafe'||b?.bank||b?.civic))return true;return false;}
function canTalk(n){if(serviceConversationBlocked(n))return false;const b=buildingAt(n),f=n.floor||0;if(b&&!n.seated){const near=crowdPeers(n,n.x,n.z,f,1.45);if(near.some(o=>o!==player&&o.path?.length&&dist(n,o.path[0])<dist(o,o.path[0])+.25))return false;}return !(n.crowdYieldUntil>speechClock)&&!(n.stuck>.35)&&!quietChurch(n)&&!n.stairActive&&!streetChatRisk(n)&&!n.conversation&&activeTalk?.n!==n&&!n.liftRide&&!n.lying&&!n.gateCooldown?.left&&!n.greetCooldown&&n.chat<=0&&!onRoad(n.x,n.z)&&!doors.some(d=>d.f===n.floor&&dist(d,n)<1.10);}
function actualPlan(n){return n.task?.brainReason?smartPlanText(n):taskExplanation(n);}
function realDialogue(a,b,topic){const L=b.life,plan=actualPlan(b),mem=L.memory.length?L.memory[L.memory.length-1].text+'.':plan,pantry=groceryCount(b),items=L.shoppingList.map(id=>groceryCatalog.find(g=>g.id===id)?.name).filter(Boolean).join(', ');const wellbeing=b.energy<40?'Сегодня устал.':b.food<45?'Нужно перекусить.':b.social<40?'Хочется пообщаться.':L.mood<45?'День выдался непростой.':'В целом всё в порядке.';let variants;
 if(topic==='shop'||['shop','selectgoods'].includes(b.task?.mode)){variants=[['Что сегодня покупаешь?',items?'В списке: '+items+'.':plan],['Есть что-нибудь в холодильнике?',pantry?'Дома осталось '+pantry+' порций продуктов.':'Запасы закончились.'],['Уже выбрал продукты?',items?'Да, выбрал: '+items+'.':b.lastPurchase?'Последняя покупка: '+b.lastPurchase+'.':plan],['Как дела с покупками?',plan]];}
 else if(['family','home','neighbors'].includes(topic)){variants=[['Как дела дома?',L.clean<45?'Дома накопились дела.': 'Дома сейчас порядок.'],['Что на сегодня?',plan],['Хватает продуктов?',pantry<2?'Запасы почти закончились.':'Есть запас на несколько приёмов пищи.'],['Как настроение?',wellbeing],['Чем занимался сегодня?',mem]];}
 else if(['work','colleagues','computer'].includes(topic)){variants=[['Чем сейчас занимаешься?',plan],['До которого часа смена?', 'Моя смена до '+fmtNpcTime(niceShift(b.shiftEnd))+'.'],['Как самочувствие?',wellbeing],['Как прошёл день?',mem],['Ты уже на перерыве?',b.task?.mode==='workbreak'?'Да, отдыхаю немного.':plan]];}
 else if(['park','parkFriends','leisure','sport'].includes(topic)){variants=[['Как проходит прогулка?',plan],['Как настроение?',wellbeing],['Что любишь делать в свободное время?',L.p.name==='Активный'?'Прогулки и спорт.':L.p.name==='Любознательный'?'Книги и занятия.':L.p.name==='Домосед'?'Отдых дома.':'Приятно встретить знакомых.'],['Давно вышел из дома?',plan]];}
 else if(topic==='library'){variants=[['Что изучаешь?',plan],['Часто читаешь?',L.p.study>10?'Чтение — одно из любимых занятий.':'Иногда захожу в библиотеку.'],['Как проходит день?',wellbeing]];}
 else if(['street','travel'].includes(topic)){variants=[['Куда направляешься?',plan],['Как проходит день?',wellbeing],['Что нового?',mem],['Много дел сегодня?',plan]];}
 else{variants=[['Что нового?',mem],['Чем занят?',plan],['Как настроение?',wellbeing],['Как проходит день?',plan]];}
 const prepared=dialogueTopics[topic]||dialogueTopics.general;
 const recent=b.dialogueRecent||(b.dialogueRecent=[]);
 // Contextual answers about plans, shopping lists, needs and memories stay dynamic.
 const usePrepared=Math.random()<.55;
 const pool=usePrepared?prepared:variants;
 const fresh=pool.filter(pair=>!recent.includes(pair[0]));
 const pair=speechPick(fresh.length?fresh:pool);
 recent.push(pair[0]);if(recent.length>12)recent.shift();return pair;}

// Additional context-specific prepared exchanges.

for(const [topic,[questions,subjects,replies]] of Object.entries(everydayDialogue)){
 const target=dialogueTopics[topic]||(dialogueTopics[topic]=[]);
 for(const q of questions)for(const subject of subjects)for(const answer of replies)
  target.push([q+' '+subject+'?',answer]);
}
for(const [alias,source] of Object.entries(everydayAliases))
 dialogueTopics[alias]=(dialogueTopics[alias]||[]).concat(dialogueTopics[source].slice(-500));

function niceShift(t){return Math.max(0,Math.floor(t%1440));}
function startConversation(a,b,walking=false){if(a===b||a.id===b.id||a.conversation||b.conversation||quietChurch(a)||quietChurch(b)||serviceConversationBlocked(a)||serviceConversationBlocked(b))return null;if(streetChatRisk(a)||streetChatRisk(b)){pedestrianAudit.blockedChats++;return null;}const topic=topicFor(a,b),pair=realDialogue(a,b,topic);let other=realDialogue(b,a,topic);for(let i=0;i<3&&other[0]===pair[0];i++)other=realDialogue(b,a,topic);const key=pairKey(a,b);
 // Alternating turns: one resident asks, the other answers, then the first asks a follow-up.
 const lines=walking?[[a,pair[0]],[b,pair[1]]]:[[a,pair[0]],[b,pair[1]],[a,'А как у тебя с остальными делами?'],[b,b.energy<40?'Усталость немного мешает, но справляюсь.':b.food<45?'Надо будет перекусить.':'Пока всё нормально, спасибо, что спросил.']];
 if(!walking&&Math.random()<.5){lines.push([a,'Увидимся ещё сегодня?'],[b,'Если встретимся, с удовольствием поговорим.']);}
 const c={a,b,lines,index:0,next:speechClock,walking,topic,previousMeetings:acquaintance.get(key)||0,aiTurns:0,aiPending:null,aiAttempted:-1,lastLine:null,lastSpeaker:null};a.conversation=b.conversation=c;conversations.add(c);speechAudit.started++;speechAudit.topics[topic]=(speechAudit.topics[topic]||0)+1;if(!walking){if(!a.seated)a.angle=Math.atan2(b.x-a.x,b.z-a.z);if(!b.seated)b.angle=Math.atan2(a.x-b.x,a.z-b.z);}return c;}
function socialUpdate(dt){speechClock+=dt;updateCitizenTalk();noticePlayer();for(const c of [...conversations]){const {a,b}=c;if(streetChatRisk(a)||streetChatRisk(b)||serviceConversationBlocked(a)||serviceConversationBlocked(b)){endConversation(c);pedestrianAudit.chatInterrupts++;continue;}if(quietChurch(a)||quietChurch(b)||a.floor!==b.floor||dist(a,b)>(c.walking?3.2:2.8)||a.liftRide||b.liftRide||a.lying||b.lying||!speechClear(a,b)||onRoad(a.x,a.z)||onRoad(b.x,b.z)){endConversation(c);continue;}if(speechClock<c.next)continue;if(c.index>=c.lines.length){endConversation(c);continue;}if(c.aiAttempted!==c.index){c.aiAttempted=c.index;prepareAmbientLine(c);}
 if(c.aiPending&&!c.aiPending.done&&performance.now()<c.aiPending.deadline)continue;c.aiPending=null;
 const [n,line]=c.lines[c.index++],other=n===a?b:a;const hold=clamp(1.7+line.length*.048,2.2,5.5);const spoken=speak(n,line,hold,other);if(!spoken){endConversation(c);continue;}c.lastLine=spoken;c.lastSpeaker=n;
 // Keep both participants' shared thread, including local fallback turns.
 if(npcDialogueAI.info().ambient||c.aiTurns>0)npcDialogueAI.remember(n.id,other.id,n.id,spoken,lifeNow());c.next=speechClock+hold;}
 if(speechClock-lastSocialTick<.32)return;lastSocialTick=speechClock;
 // Budgeted local search. At work or home, conversation runs alongside activities; walking exchanges never block routes.
 const candidates=[];for(let j=0;j<16;j++){const n=npcs[(socialCursor+j)%npcs.length];if(n)candidates.push(n);}socialCursor=(socialCursor+16)%npcs.length;for(const n of nearbyActors(player.x,player.z,player.floor||0,8).slice(0,12))if(!candidates.includes(n))candidates.push(n);
 for(const n of candidates){if(conversations.size>=24)break;if(!canTalk(n))continue;const b=buildingAt(n),stationary=!n.path.length,prob=dist(n,player)<12?.48:.23; if(Math.random()>prob)continue;const mate=nearbyActors(n.x,n.z,n.floor||0,2.55).filter(a=>a!==n&&a.floor===n.floor&&canTalk(a)&&buildingAt(a)===b&&dist(a,n)>.48&&dist(a,n)<(stationary?2.55:1.65)).sort((a,b)=>familiarDistance(n,a)-familiarDistance(n,b)).find(a=>speechClear(a,n));if(mate)startConversation(n,mate,!stationary||!!mate.path.length);}}

const activityAudit={finished:0,homeVisits:0,changes:0,bedPoses:0,sofaPoses:0,errands:0};
const extraActivities={tv:['Смотрит телевизор','Идёт смотреть телевизор',24,0,.32,.05,0],readhome:['Читает дома','Идёт почитать',20,0,.15,.08,0],phone:['Смотрит телефон','Идёт проверить телефон',12,0,.10,.32,0],shower:['Принимает душ','Идёт в душ',13,0,0,0,1.5],dishes:['Моет посуду','Идёт мыть посуду',10,0,-.04,0,.15],plants:['Ухаживает за растениями','Идёт поливать цветы',12,0,.02,.10,0],breakfast:['Готовит завтрак','Идёт готовить завтрак',14,1.05,0,0,0],tea:['Заваривает чай','Идёт приготовить чай',9,.35,.15,.08,0],read:['Читает в библиотеке','Идёт в библиотеку',30,0,.10,.18,0],study:['Изучает материалы','Идёт заниматься',28,0,-.04,.12,0],exercise:['Занимается спортом','Идёт тренироваться',22,-.18,-.33,.15,-.22],coffee:['Пьёт кофе в кафе','Идёт выпить кофе',14,.60,.12,.25,0],picnic:['Отдыхает на пикнике','Идёт на пикник',20,.25,.25,.45,0],fountain:['Любуется фонтаном','Идёт к фонтану',12,0,.15,.32,0],garden:['Гуляет по саду','Идёт гулять по саду',16,0,.12,.28,0],bench:['Сидит на скамейке','Идёт отдохнуть в парке',18,0,.35,.35,0],browse:['Рассматривает товары','Идёт посмотреть товары',17,0,-.04,.14,0]};
Object.assign(extraActivities,{cleanroom:['Убирает комнату','Идёт убирать комнату',13,0,-.06,.03,.08],laundry:['Разбирает и складывает одежду','Идёт разбирать одежду',15,0,-.04,.02,.08],mealprep:['Готовит продукты к обеду','Идёт готовить обед',12,0,-.04,.02,0],checklist:['Проверяет список покупок','Идёт проверить список покупок',7,0,.04,.04,0],journal:['Записывает планы на день','Идёт записывать планы',10,0,.04,.11,0],stretch:['Разминается дома','Идёт сделать разминку',12,-.05,-.07,.12,0],quiet:['Отдыхает в тишине','Идёт отдохнуть',15,0,.45,.05,0],walklong:['Прогуливается по парку','Идёт прогуляться',12,0,.10,.35,0],observe:['Наблюдает за городом','Идёт подышать воздухом',14,0,.14,.24,0],research:['Изучает книги по профессии','Идёт искать книги',23,0,-.03,.14,0],workbreak:['Отдыхает во время перерыва','Идёт на перерыв',12,0,.60,.10,0],unpack:['Разбирает покупки дома','Несёт покупки домой',10,0,-.02,.06,0],selectgoods:['Выбирает продукты на полке','Идёт выбирать продукты',7,0,-.01,.02,0],buswait:['Сидит на остановке','Идёт посидеть на остановке',16,0,.28,.14,0],trash:['Выбрасывает мусор','Идёт к урне',6,0,.03,.02,0],spit:['Смотрит под ноги','Остановился у тротуара',4,0,-.03,0,0]});
Object.assign(homeRooms,{cleanroom:/Гостиная|Спальня/,laundry:/Спальня|Гардероб/,mealprep:/Кухня/,checklist:/Кухня|Гостиная/,journal:/Гостиная|Спальня/,stretch:/Гостиная|Спальня/,quiet:/Гостиная|Спальня/,unpack:/Кухня/});Object.assign(homePatterns,{cleanroom:/^Комод$|^Диван$/,laundry:/^Шкаф$|^Комод$/,mealprep:/^Кухонная плита$|^Кухонная мойка$/,checklist:/^Стол$|^Диван$/,journal:/^Стул$|^Диван$/,stretch:/^Диван$|^Стул$/,quiet:/^Диван$|^Кресло$|^Стул$/,unpack:/^Холодильник$|^Кухонная плита$|^Кухонная мойка$/});
const homeState={sleep:'Идёт спать',eat:'Идёт на кухню',wash:'Идёт умываться',rest:'Идёт отдыхать',tidy:'Идёт заниматься домом',dress:'Идёт переодеваться'};
function homeTask(n,mode){const h=n.household;return {id:'home:'+mode,b:h.b,f:h.f,point:homeCandidates(h,mode,n.homeSlot)[0]||apartmentTarget(h,mode),place:n.home,mode,state:homeState[mode]||extraActivities[mode]?.[1]||'Идёт по делам',duration:extraActivities[mode]?extraActivities[mode][2]+n.id%7:mode==='sleep'?Infinity:mode==='rest'?12+n.id%13:mode==='eat'?10+n.id%9:mode==='wash'?7+n.id%7:8+n.id%8};}
function parkTask(n,t){
 if(n.household?.b.privateHouse){
  const home=n.household.b,near=suburbWalkNodes.filter(p=>dist(home,p)<30&&dist(n,p)>3&&!blocked(p.x,p.z,{...p,floor:0},true)).sort((a,b)=>dist(n,a)-dist(n,b));
  if(near.length){const point=near[(n.id+(n.homeCycle||0)*3+Math.floor(t/45))%Math.min(near.length,10)],place={x:home.x,z:home.z,type:'park',name:'Прогулка по пригороду',park:{walkNodes:near}};
   return {id:'park',b:null,f:0,point,place,mode:'park',state:'Гуляет по пригороду',duration:12+n.id%12};}
 }
 const p=places.filter(p=>p.type==='park').sort((a,b)=>dist(n,a)-dist(n,b))[0],nodes=p.park?.walkNodes||[];return {id:'park',b:null,f:0,point:nodes[(n.id+(n.homeCycle||0)*3+Math.floor(t/45))%nodes.length]||p,place:p,mode:'park',state:'Идёт в парк',duration:20+n.id%19};}
function purchaseProduct(b,id,buyer=null){const g=groceryCatalog.find(g=>g.id===id);if(!b?.kiosk||!publicHours(b)||!g||!Number.isFinite(b.stock[id])||b.stock[id]<1){fixAudit.invalidPurchases++;return false;}const balance=buyer?buyer.wallet:cash;if(!Number.isFinite(balance)||balance<g.price){fixAudit.invalidPurchases++;return false;}const bag=buyer?(buyer.groceries||(buyer.groceries={})):inventory;if((bag[id]||0)>=999)return false;if(buyer)buyer.wallet-=g.price;else cash-=g.price;b.stock[id]--;b.revenue+=g.price;bag[id]=(bag[id]||0)+1;groceryAudit.purchases++;if(buyer){groceryAudit.npcPurchases++;cityAudio?.event("scanner",buyer,"people",.65,9);}else{cityLife?.money(-g.price,g.name);save();cityAudio?.event("register",null,"ui",.85);}return true;}
let restockTick=-1;function restockGroceries(){const tick=Math.floor(lifeNow()/120);if(tick===restockTick)return;restockTick=tick;for(const b of buildings.filter(b=>b.kiosk)){if(b.stockDay!==day){b.stockDay=day;for(const g of groceryCatalog)b.stock[g.id]=72;}else if(b.lastDelivery!==undefined){for(const g of groceryCatalog)b.stock[g.id]=Math.min(72,b.stock[g.id]+12);}b.lastDelivery=tick;}}
function groceryCount(n){return groceryCatalog.reduce((s,g)=>s+Math.max(0,Math.floor(n.groceries?.[g.id]||0)),0);}
function makeShoppingList(n,b){let budget=n.wallet,items=[],stock={...b.stock};const desired=['bread','milk','apple','veg','cheese','water','rice','tea'];const count=2+(n.id%3);for(let i=0;i<count;i++){const available=groceryCatalog.filter(g=>stock[g.id]>0&&budget>=g.price&&!items.includes(g.id));available.sort((a,b)=>((n.groceries?.[a.id]||0)*20-a.food*.18+a.price*n.life.p.thrift*.012)-((n.groceries?.[b.id]||0)*20-b.food*.18+b.price*n.life.p.thrift*.012)||desired.indexOf(a.id)-desired.indexOf(b.id));if(!available.length)break;const g=available[(n.id+i)%Math.min(3,available.length)];items.push(g.id);stock[g.id]--;budget-=g.price;}return items;}
function npcBuy(n,b){if(buildingAt(n)!==b||n.floor!==0||dist(n,b.checkout)>.30)return false;let got=[];const list=n.life.shoppingList.length?n.life.shoppingList:makeShoppingList(n,b);for(const id of list)if(purchaseProduct(b,id,n))got.push(groceryCatalog.find(g=>g.id===id).name);if(!got.length)return false;n.lastPurchase=got.join(', ');n.life.shoppingList=[];n.life.shopPhase=null;n.life.shopId=null;n.life.returnHome=true;n.life.nextShop=lifeNow()+100+n.id%90;lifeAudit.checkout++;recordLife(n,'Купил продукты: '+n.lastPurchase);speak(n,'Покупки готовы: '+got.join(', ')+'.',4.8);return true;}
const weatherKinds=[
 {name:'Ясно',wind:.20,cloud:.06,rain:0,icon:'☀'},
 {name:'Ветрено',wind:1,cloud:.30,rain:0,icon:'≋'},
 {name:'Пасмурно',wind:.48,cloud:.74,rain:0,icon:'☁'},
 {name:'Дождь',wind:.70,cloud:.95,rain:1,icon:'☂'}
];
const weatherCycle=[0,1,2,3,2,0,1,0,0,2,3,1,0,0,1,2,0];
function weatherAt(d,t){
 const hour=(d-1)*24+Math.floor(t/60);
 const at=k=>weatherKinds[weatherCycle[((k%weatherCycle.length)+weatherCycle.length)%weatherCycle.length]];
 const prev=at(hour-1),now=at(hour),next=at(hour+1),fraction=(t%60)/60;
 const blend=clamp((fraction-0.875)*8,0,1),mix=k=>now[k]+(next[k]-now[k])*blend;
 return {...now,cloud:mix('cloud'),wind:mix('wind'),rain:mix('rain'),wet:Math.max(mix('rain'),prev.rain*Math.max(0,1-fraction*1.65))};
}
let weather=weatherAt(1,480);
function underCanopy(x,z){
 return stopClocks.some(q=>{const dx=x-q.x,dz=z-q.z,c=Math.cos(q.rot),s=Math.sin(q.rot);
  return Math.abs(dx*c+dz*s)<1.38&&Math.abs(-dx*s+dz*c)<.72;});
}
function commuteLead(n){
 if(n.task?.mode==='work')return 90;
 const metres=dist(n,n.work.building)*1.3;
 return clamp(12+metres*.65/Math.max(.65,n.speed)+3*(n.floor+n.workFloor),16,90);
}
function weatherBreak(n){
 if(weather.rain<.35||n.shoppingIntent||n.life.returnHome||buildingAt(n)||onRoad(n.x,n.z)||n.energy<26||n.food<37||n.hygiene<30||speechClock<(n.nextRainBreak||0))return null;
 n.nextRainBreak=speechClock+20+n.id%13;
 const seats=streetActivitySpots.bus.filter(p=>dist(n,p)<28&&stationFree(n,{b:null,f:0},p)).sort((a,b)=>dist(n,a)-dist(n,b));
 if(!seats.length)return null;
 return {id:'weather:shelter',mode:'buswait',b:null,f:0,point:seats[0],alternatives:seats.slice(1),place:null,state:'Спешит под навес',duration:18+n.id%12,shelter:true};
}
function shopCost(n,p){
 const b=p.building;
 const queue=npcs.reduce((count,other)=>count+Number(other!==n&&other.task?.b===b&&['shop','selectgoods'].includes(other.task.mode)),0);
 return dist(n,p)+queue*7+(gateAvailable(n,{b})?0:14);
}
// Only optional activities can be postponed. Paid orders, shopping baskets and
// journeys through a doorway have their own completion and reservation rules.
const leisureNames={
 read:'чтение',study:'занятие в библиотеке',exercise:'тренировку',bench:'отдых на скамейке',
 walklong:'прогулку',observe:'наблюдение за городом',readhome:'чтение дома',stretch:'разминку',
 journal:'запись в дневнике',tv:'просмотр телевизора',garden:'прогулку',phone:'перерыв с телефоном'
};
const talkSubjects=['самочувствие','планы','работу','городские новости','любимые занятия','дела в городе','перекус','городские службы'];
let nextHello=0,nextAttention=0;
const inGreetingRange=new Set();
function restoreNeighborhood(v){
 smartRestore(v);acquaintance.clear();inGreetingRange.clear();nextHello=nextAttention=0;
 if(Array.isArray(v?.neighbors))for(const pair of v.neighbors.slice(0,1500)){
  if(!Array.isArray(pair)||pair.length!==3)continue;
  const [a,b,count]=pair;
  if(Number.isInteger(a)&&Number.isInteger(b)&&a>=0&&a<b&&b<npcs.length&&Number.isSafeInteger(count)&&count>0)
   acquaintance.set(a+':'+b,Math.min(99,count));
 }
 for(const n of npcs){
  const data=v?.citizens?.[n.id],met=data?.encounter,plan=data?.postponed;
  n.encounter=met&&Number.isInteger(met.topic)&&talkSubjects[met.topic]&&Number.isFinite(met.at)&&met.at>=0&&met.at<=lifeNow()?{topic:met.topic,at:met.at}:null;
  n.postponed=plan&&Object.hasOwn(leisureNames,plan.mode)&&Number.isFinite(plan.until)&&plan.until>lifeNow()&&plan.until<=lifeNow()+680?{mode:plan.mode,until:plan.until}:null;
  n.reviewAfter=speechClock+(n.id%13)*.17;n.waveUntil=0;n.nextBenchVisit=0;if(n.pose)n.pose.gaze=0;
 }
}
function rememberedPairs(){
 return [...acquaintance].slice(-1500).map(([key,count])=>[...key.split(':').map(Number),count]);
}
function workDue(n){
 return minutes>=n.shiftStart-commuteLead(n)&&minutes<n.shiftEnd&&businessPlan(n.work.building,n);
}
function reconsiderLeisure(n){
 if(npcTransitLocked(n)||speechClock<n.reviewAfter)return;
 n.reviewAfter=speechClock+2.6+(n.id%6)*.22;
 const mode=n.task?.mode;
 if(!Object.hasOwn(leisureNames,mode)||n.task.duration<=n.activity||activeTalk?.n===n||n.stairWalk||n.liftRide||n.streetGesture)return;
 let reason='';
 if(n.energy<18)reason='Сил почти не осталось, пора домой.';
 else if(n.food<26&&groceryCount(n)>0)reason='Сначала надо поесть.';
 else if(workDue(n))reason='Если выйду сейчас, успею на смену.';
 if(!reason||onRoad(n.x,n.z)||n.path[0]?.kind||[...gateOwners.values()].includes(n))return;
 n.postponed={mode,until:lifeNow()+660};
 recordLife(n,'Пришлось отложить '+leisureNames[mode]+'. '+reason);
 if(n.conversation)endConversation(n.conversation);
 if(n.seated)n.standWait=.72;
 releaseGates(n);n.path=[];n.task=null;n.seated=n.lying=null;n.arrived=false;n.activity=0;n.gridlock=n.stuck=0;n.think=0;
 n.state=reason;
}
function resumeLeisure(n,t){
 const plan=n.postponed;
 if(!plan)return null;
 if(plan.until<lifeNow()){n.postponed=null;return null;}
 if(n.energy<42||n.food<45||n.hygiene<35||n.shoppingIntent||n.life.returnHome||n.life.failed[plan.mode]>speechClock)return null;
 const task=leisureTask(n,plan.mode,t);
 return task&&task.mode===plan.mode&&gateAvailable(n,task)?{...task,resuming:true}:null;
}
function sharedBench(n){
 if(n.floor||n.energy<33||n.food<40||n.shoppingIntent||n.life.returnHome||n.social>76&&n.life.p.social<16||speechClock<(n.nextBenchVisit||0))return null;
 n.nextBenchVisit=speechClock+14+n.id%9;
 if(buildingAt(n)||onRoad(n.x,n.z))return null;
 const friends=nearbyActors(n.x,n.z,0,14).filter(m=>m!==n&&m.seated?.public&&m.task&&m.activity+3<m.task.duration&&dist(n,m)<14&&
  (n.household===m.household||acquaintance.has(pairKey(n,m)))).sort((a,b)=>familiarDistance(n,a)-familiarDistance(n,b));
 for(const m of friends){
  const mode=m.seated.kind;
  if(mode==='bench'&&weather.wet>.3||n.life.failed[mode]>speechClock)continue;
  const pts=mode==='buswait'?streetActivitySpots.bus:streetActivitySpots.bench;
  const point=pts.find(p=>p.seat!==m.seated&&dist(p.seat,m.seated)<1.5&&p.seat.yaw===m.seated.yaw&&stationFree(n,{b:null,f:0},p));
  if(point)return {id:'visit:'+mode,mode,b:null,f:0,point,place:null,host:m.id,state:'Идёт к свободному месту. Рядом — '+m.name,duration:16+n.id%8};
 }
 return null;
}
function greetingFor(n){
 if(n.encounter){
  if(n.encounter.topic===6&&n.life.memory.some(m=>m.text.startsWith('Вы поделились перекусом')))return 'Привет! Спасибо за угощение в прошлый раз.';
  const then=Math.floor(n.encounter.at/1440),topic=talkSubjects[n.encounter.topic];
  if(then<day)return (day-then===1?'Вчера':'В прошлый раз')+' мы говорили про '+topic+'. Как дела?';
  return 'Снова привет! Помню наш разговор про '+topic+'.';
 }
 return relationships[n.name]?'Привет, давно знакомы!':'Привет! Я '+n.name+'.';
}
function noticePlayer(){
 if(speechClock<nextAttention)return;
 nextAttention=speechClock+.55;
 for(const n of inGreetingRange)if(n.floor!==player.floor||dist(n,player)>8||buildingAt(n)!==buildingAt(player))inGreetingRange.delete(n);
 if(activeTalk||speechClock<nextHello||onRoad(player.x,player.z))return;
 const nearby=nearbyActors(player.x,player.z,player.floor||0,4.7);
 // Prefer someone the player knows. Strangers with a sociable disposition can also introduce themselves.
 const eligible=nearby.filter(n=>!inGreetingRange.has(n)&&dist(n,player)<4.7&&(n.encounter||relationships[n.name]||n.life.p.social>=20)&&
  !(n.speech?.until>speechClock)&&!['work','sleep'].includes(n.task?.mode)&&canTalk(n)&&speechClear(n,player));
 eligible.sort((a,b)=>Number(Boolean(b.encounter))-Number(Boolean(a.encounter))||dist(a,player)-dist(b,player));
 const n=eligible[0];if(!n)return;
 speak(n,greetingFor(n),3.8,player);n.waveUntil=speechClock+1.65;n.greetCooldown=12;
 inGreetingRange.add(n);nextHello=speechClock+(n.encounter?10:32);
}
function passingGlance(n,p){
 const {heading}=p,x=p.rx??n.x,z=p.rz??n.z;
 const angleTo=target=>{
  const body=crowdBody(target),turn=Math.atan2(body.x-x,body.z-z)-heading;
  return Math.atan2(Math.sin(turn),Math.cos(turn));
 };
 const g=p.glance;
 if(g&&speechClock<g.until&&sameLayer(n,g.target)&&!g.target.liftRide&&dist(n,g.target)<5.8){
  const eye=angleTo(g.target);
  if(Math.abs(eye)<1.42)return {eye,head:speechClock>=g.follow?eye*.73:0};
 }
 p.glance=null;
 if(speechClock<(p.nextGlance??n.id%12*.23))return null;
 p.nextGlance=speechClock+1.25+(n.id+Math.floor(speechClock))%8*.38;
 const candidates=crowdPeers(n,x,z,n.floor||0,5.3).filter(o=>!o.lying&&dist(n,o)>.78&&
  (!o.seated||o===player)&&Math.abs(angleTo(o))<1.18);
 candidates.sort((a,b)=>dist(n,a)-dist(n,b));
 const target=candidates.slice(0,3).find(o=>speechClear(n,o));
 if(!target)return null;
 const eyeOnly=(n.id+Math.floor(speechClock*2))%3===0;
 p.glance={target,until:speechClock+(eyeOnly?.44:.85+n.id%5*.095),follow:eyeOnly?Infinity:speechClock+.16};
 p.nextGlance=p.glance.until+2.7+n.id%9*.53;
 return {eye:angleTo(target),head:0};
}
function phoneAttention(n){
 const g=n.idleGesture;
 if(g?.kind!=='phone')return n.seated&&n.task?.mode==='phone'?1:0;
 if(g.puttingAway)return 0;
 const weight=gestureWeight(g,.46,.38);
 if(!g.walking)return weight;
 // A moving resident reads in short bursts and looks up between them.
 const scan=(g.t+(n.id%5)*.16)%2.65;
 const reading=clamp(scan/.28,0,1)*clamp((1.94-scan)/.42,0,1);
 return weight*reading;
}
function gazeAt(n,p,dt){
 if(p.lying){p.gaze=p.eyeX=p.eyeY=0;p.glance=null;return;}
 let target=activeTalk?.n===n||n.waveUntil>speechClock?player:null;
 if(!target&&n.conversation)target=n.conversation.a===n?n.conversation.b:n.conversation.a;
 const phone=phoneAttention(n);
 p.phoneTilt=(p.phoneTilt||0)+(phone-(p.phoneTilt||0))*(1-Math.exp(-dt*9));
 let head=0,eye=0,eyeY=0;
 if(target){
  const dx=target.x-(p.rx??n.x),dz=target.z-(p.rz??n.z);
  if(dx*dx+dz*dz>.16){
   const turn=Math.atan2(dx,dz)-p.heading;
   eye=Math.atan2(Math.sin(turn),Math.cos(turn));head=eye*.82;
  }
 }else if(phone>.15||n.streetGesture){
  eyeY=n.streetGesture?-1:-phone;
  if(phone>.15)eye=.085*Math.sin(speechClock*2.3+n.id);
 }else if(n.trafficWait>0){
  const scan=n.trafficWait%4;
  head=scan<1.35?-.47:scan<2?0:scan<3.35?.47:0;eye=head*1.3;
 }else{
  const glance=passingGlance(n,p);
  if(glance){head=glance.head;eye=glance.eye;}
  else if(p.walk>.22){
   const [corner,next]=n.path;
   if(corner&&!corner.kind&&next&&!next.kind&&dist(n,corner)<1.8&&dist(corner,next)>.45){
    const turn=Math.atan2(next.x-corner.x,next.z-corner.z)-p.heading;
    eye=clamp(Math.atan2(Math.sin(turn),Math.cos(turn))*.30,-.22,.22);head=eye*.66;
   }
  }
 }
 p.gaze=(p.gaze||0)+(clamp(head,-.78,.78)-(p.gaze||0))*(1-Math.exp(-dt*(target?6:4.2)));
 const eyeBlend=1-Math.exp(-dt*19);
 p.eyeX=(p.eyeX||0)+(clamp((eye-p.gaze)/.39,-1,1)-(p.eyeX||0))*eyeBlend;
 p.eyeY=(p.eyeY||0)+(eyeY-(p.eyeY||0))*eyeBlend;
}
function taskExplanation(n){
 const task=n.task;
 if(n.stairActive)return n.stairWalk?.to===1?'Поднимаюсь по лестнице.':'Спускаюсь по лестнице.';
 if(n.liftRide)return 'Еду в лифте на '+(n.liftRide.to+1)+' этаж.';
 if(!task)return n.postponed?'Пришлось отложить '+leisureNames[n.postponed.mode]+'. Сейчас выберу, куда идти.':'Пока решаю, за что взяться.';
 if(task.mode==='work')return n.arrived?'Я на смене до '+fmtNpcTime(n.shiftEnd)+'.':'Иду на работу в «'+n.work.name+'». Смена с '+fmtNpcTime(n.shiftStart)+', а до входа ещё '+Math.round(dist(n,n.work.building))+' м.';
 if(task.resuming)return 'Снова есть время на '+leisureNames[task.mode]+'.';
 const host=npcs[task.host];if(host?.seated?.public&&dist(host.seated,task.point.seat||task.point)<1.5)return 'Здесь '+host.name+'. '+(n.arrived?'Сидим рядом.':'Рядом есть свободное место.');
 if(task.shelter)return n.arrived?'Под навесом сухо. Подожду, пока дождь ослабеет.':'Хочу переждать дождь под крышей остановки.';
 if(n.life.returnHome&&task.mode==='unpack')return 'Несу продукты домой. Надо разобрать покупки.';
 if(task.mode==='shop'||task.mode==='selectgoods')return n.arrived?'Сверяюсь со списком покупок.':'Иду за продуктами в «'+task.b.name+'».';
 if(task.mode==='eat'&&n.food<35)return 'Пора поесть. Дома ещё есть продукты.';
 if(task.mode==='sleep'&&n.energy<28)return 'Очень хочется спать. Дома отдохну.';
 if(task.place&&!n.arrived)return task.state+' · '+task.place.name+'.';
 return (n.state||task.state)+'.';
}

function familiarDistance(n,m){return dist(n,m)-.76*Math.min(2,acquaintance.get(pairKey(n,m))||0);}
function cityArms(n,p,side,shoulder,elbow,wrist,kind){
 const t=speechClock+n.id*.37,w=Math.sin(t*3),base=shoulder[1],right=side===1;
 const pose=(ex,ey,ez,wx,wy,wz)=>{
  elbow.splice(0,3,side*ex,base+ey,ez);wrist.splice(0,3,side*wx,base+wy,wz);
 };
 if(kind==='read'){const turn=Math.pow(Math.max(0,Math.sin(t*1.4)),6);pose(.23,-.22,.11,.105-(right?.11*turn:0),-.17+(right?.04*turn:0),.30);}
 if(kind==='phone'){
  const g=n.idleGesture?.kind==='phone'?n.idleGesture:null;
  const f=g?gestureWeight(g,.48,.50):1;
  if(g?.walking){
   if(side===g.side){
    const tap=.012*Math.sin(g.t*8)*phoneAttention(n);
    const lift=.055*phoneAttention(n);
    reachCitizenHand(shoulder,elbow,wrist,[side*.115,base-.245+lift+tap,.31],side,f);
   }
  }else{
   const scroll=right?.023*Math.sin((g?.t??t)*6)*Math.max(0,Math.sin((g?.t??t)*2.2)):0;
   const e=[side*.22,base-.23,.14],hand=[side*(right?.035:.087),base-.17+scroll,right?.32:.28];
   for(let k=0;k<3;k++){elbow[k]+=(e[k]-elbow[k])*f;wrist[k]+=(hand[k]-wrist[k])*f;}
  }
 }
 if(kind==='drink'&&right){const sip=(Math.sin(t*1.5)+1)/2;pose(.24,-.16+.09*sip,.13,.075,-.20+.39*sip,.24-.12*sip);}
 if(kind==='stretch'){const lift=(Math.sin(t*1.7)+1)/2;pose(.38+.07*(1-lift),-.10+.27*lift,.03,.53-.16*lift,-.27+.66*lift,.06);}
 if(kind==='wave'&&right){const a=clamp((1.65-(n.waveUntil-speechClock))/.24,0,1)*clamp((n.waveUntil-speechClock)/.24,0,1);pose(.22+.1*a,-.26+.28*a,.06,.23+a*(.14+.08*Math.sin(t*12)),-.50+.78*a,.07+.05*a);}
 if(kind==='chat'){
  const line=n.speech,age=Math.max(0,speechClock-(line?.since??speechClock));
  const beat=clamp(age/.24,0,1)*clamp(((line?.until??speechClock)-speechClock)/.28,0,1);
  const emphasis=beat*(.42+.58*Math.pow(Math.max(0,Math.sin(age*4.7+side*.8)),2));
  const main=(n.id%2===0)===right?1:.48;
  const a=emphasis*main;
  const e=[side*(.233+.066*a),base-.274+.080*a,.041+.105*a];
  const w=[side*(.217+.118*a),base-.492+.258*a,.071+.215*a];
  for(let k=0;k<3;k++){
   elbow[k]+=(e[k]-elbow[k])*beat;wrist[k]+=(w[k]-wrist[k])*beat;
  }
 }
 if(kind==='carry'&&right){pose(.235,-.26,.025,.25,-.5,.04+.04*Math.sin(p.phase)*p.walk);}
 // Use the actual keyboard surfaces, not offsets from the lowered seated shoulder.
 if((kind==='organ'||kind==='type')&&p.sit>.05){
  const H=n.appearance.height,W=n.appearance.build,seat=p.seat,cs=Math.cos(p.heading),sn=Math.sin(p.heading);
  let target=null;
  if(kind==='organ'&&n.task?.b?.church){const b=n.task.b,row=side===1&&Math.sin(t*.5)>.68?1:0;target={x:b.x+6.65+side*(.25+.12*Math.sin(t*1.3+side)),z:b.z-9.8+1.49-row*.23,y:1.10+row*.20+.012*Math.sin(t*9+side)};}
  else if(seat&&Number.isFinite(seat.deskX)&&Number.isFinite(seat.deskZ)&&!n.task?.b?.bank){
   const fx=seat.fx,fz=seat.fz,lateral=side*.10,forward=.15;
   target={x:seat.deskX-fx*forward+fz*lateral,z:seat.deskZ-fz*forward-fx*lateral,y:.875+.012*Math.sin(t*10+side*1.8)};
  }
  if(target){
   const dx=target.x-p.rx,dz=target.z-p.rz,hand=[(dx*cs-dz*sn)/W,target.y/H,(dx*sn+dz*cs)/W];
   const e=[(shoulder[0]+hand[0])*.5+side*.055,(shoulder[1]+hand[1])*.5-.08,(shoulder[2]+hand[2])*.5-.055];
   for(let k=0;k<3;k++){elbow[k]+=(e[k]-elbow[k])*p.sit;wrist[k]+=(hand[k]-wrist[k])*p.sit;}
  }
 }
 if(['hello','farewell','joy','surprise','agree','concern'].includes(kind)){
  const g=n.socialGesture,age=speechClock-g.since,remaining=g.until-speechClock;
  const blend=clamp(age/.28,0,1)*clamp(remaining/.32,0,1);
  let e=null,h=null;
  if((kind==='hello'||kind==='farewell')&&right){e=[.30,base+.07,.12];h=[.38+.075*Math.sin(age*11),base+.30,.16];}
  if(kind==='joy'){e=[side*.33,base-.02,.14];h=[side*.30,base+.24+.055*Math.sin(age*8+side),.26];}
  if(kind==='surprise'){e=[side*.26,base-.10,.16];h=[side*.16,base+.14,.33];}
  if(kind==='agree'&&right){e=[.23,base-.18,.13];h=[.13,base-.10,.34];}
  if(kind==='concern'){e=[side*.22,base-.22,.12];h=[side*.11,base-.17,.25];}
  if(e)for(let k=0;k<3;k++){elbow[k]+=(e[k]-elbow[k])*blend;wrist[k]+=(h[k]-wrist[k])*blend;}
 }

}
function cityPoseKind(n,p){
 if(p.lying||n.streetGesture)return '';
 if(n.idleGesture?.kind==='phone'&&(n.idleGesture.walking||p.sit>.05))return 'phone';
 if(n.socialGesture?.until>speechClock&&p.walk<.35&&!n.seated)return n.socialGesture.kind;
 if(activeTalk?.n===n)return n.speech?.until>speechClock?'chat':'';
 if((n.life.returnHome||n.mcdPending?.collected||n.car&&n.collected&&!n.ate)&&n.path.length)return 'carry';
 if(n.waveUntil>speechClock)return 'wave';
 if(n.conversation&&n.speech?.until>speechClock&&!n.path.length)return 'chat';
 if(!n.arrived||n.path.length)return '';
 const mode=n.task?.mode;
 if(mode==='churchOrgan'&&churchPeriod(minutes)==='concert')return 'organ';
 if(['read','readhome','research'].includes(mode))return 'read';
 if(mode==='phone'||mode==='buswait'&&n.id%2===0)return 'phone';
 if(mode==='mcdMeal')return 'drink';
 if(n.task?.serviceKind&&!n.task.queue&&['bankVisit','civicVisit','mcdOrder'].includes(mode))return 'chat';
 if(['tea','coffee'].includes(mode)&&n.task.mealPaid)return 'drink';
 if(mode==='stretch'||mode==='exercise')return 'stretch';
 if(mode==='work'&&n.seated&&!n.seated.relax&&Number.isFinite(n.seated.deskX)&&!n.task?.b?.bank)return 'type';
 return '';
}
const streetProps=[];
function handProp(n,p,side,wrist,kind){
 if(dist(player,n)>15)return;
 const right=side===1;
 const lookingAtPhone=n.idleGesture?.kind==='phone'?n.idleGesture:null;
 const phoneHand=lookingAtPhone?.walking?lookingAtPhone.side:-1;
 if(!(kind==='read'&&!right||kind==='phone'&&side===phoneHand||kind==='drink'&&right||kind==='carry'&&right))return;
 const a=p.heading,c=Math.cos(a),s=Math.sin(a),w=n.appearance.build,h=n.appearance.height;
 const x=p.rx+w*(wrist[0]*c+wrist[2]*s),z=p.rz+w*(-wrist[0]*s+wrist[2]*c),y=p.ground+h*wrist[1];
 const piece=(u,v,k,dx,dy,dz,color)=>box(x+c*u+s*v,y+k,z-s*u+c*v,dx,dy,dz,rgb(color),0,streetProps,-a);
 if(kind==='phone'&&(!lookingAtPhone||gestureWeight(lookingAtPhone,.48,.50)>.36)){piece(0,0,.035,.086,.125,.019,'303b40');piece(0,-.012,.039,.066,.094,.006,'92c0cb');}
 if(kind==='read'){piece(.09,.025,.016,.27,.035,.17,'884f3c');piece(.09,.026,.039,.254,.012,.16,'eedfba');piece(.09,.026,.048,.009,.007,.15,'867958');}
 if(kind==='drink'){piece(0,0,.065,.077,.13,.077,'f1d6ac');piece(0,0,.134,.086,.012,.086,'724d40');}
 if(kind==='carry'){piece(0,0,-.21,.24,.25,.14,n.mcdPending?.collected||n.car&&n.collected?'d5b47b':'b88a54');for(const u of [-.048,.048])piece(u,0,-.042,.014,.09,.022,'795638');piece(0,0,.002,.11,.012,.022,'795638');}
}

function shopTask(n){const opts=places.filter(p=>p.building?.kiosk&&publicHours(p.building)&&groceryCatalog.some(g=>p.building.stock[g.id]>0&&g.price<=n.wallet));const costs=new Map(opts.map(p=>[p,shopCost(n,p)]));opts.sort((a,b)=>costs.get(a)-costs.get(b));const p=opts.find(p=>p.building.id===n.life.shopId)||opts.find(p=>gateAvailable(n,{b:p.building}))||opts[0];if(!p)return null;const b=p.building,phase=n.life.shopPhase==='checkout'&&n.life.shopId===b.id?'checkout':'browse',points=b.floors[0].objects.filter(o=>o.shopRole==='browse');const point=phase==='checkout'?b.checkout:(points[(n.id+(n.homeCycle||0))%points.length]||b.checkout);if(phase==='checkout')return serviceOffer(n,b,'kioskCheckout','shop',[point],5+n.id%3,{state:'Идёт к кассе'});return {id:'shop:select',b,f:0,point,place:p,mode:'selectgoods',state:'Идёт за продуктами',duration:7+n.id%5};}
function leisureTask(n,mode,t){if(mode==='bench'&&weather.wet>.3)return null;const spec=extraActivities[mode];if(mode==='walklong'||mode==='observe'){const a=parkTask(n,t);if(mode==='walklong'){const nodes=a.place.park?.walkNodes||[],near=nodes.filter(v=>dist(n,v)>4&&dist(n,v)<17);a.point=near[(n.id+(n.homeCycle||0)*3)%near.length]||a.point;return {...a,id:'leisure:'+mode,mode,state:spec[1],duration:2+n.id%3};}return {...a,id:'leisure:'+mode,mode,state:spec[1],duration:spec[2]+n.id%5};}if(mode==='research'){const a=leisureTask(n,'read',t);if(!a)return null;return {...a,id:'leisure:research',mode,state:spec[1],duration:spec[2]};}if(mode==='bench'||mode==='buswait'||mode==='trash'||mode==='spit'){let points=[];if(mode==='bench'||mode==='buswait'){points=(mode==='bench'?streetActivitySpots.bench:streetActivitySpots.bus).filter(p=>!npcs.some(a=>a!==n&&a.task?.point?.seat===p.seat));}else if(mode==='trash'){for(const bin of publicBins)for(let k=0;k<8;k++){const a=k*Math.PI/4;points.push({x:bin.x+Math.sin(a)*.72,z:bin.z+Math.cos(a)*.72,bin});}}else{if(buildingAt(n)||onRoad(n.x,n.z))return null;const mark=spitTarget(n);if(mark)points.push({x:n.x,z:n.z,...mark});}
 points=points.filter(p=>!buildingAt(p)&&!onRoad(p.x,p.z)&&!blocked(p.x,p.z,{...p,floor:0},true)&&stationFree(n,{b:null,f:0},p)).sort((a,b)=>dist(n,a)-dist(n,b));if(!points.length)return null;return {id:'leisure:'+mode,b:null,f:0,point:points[0],alternatives:points.slice(1,12),place:null,mode,state:spec[1],duration:mode==='trash'?3.1:mode==='spit'?2.1:spec[2]+n.id%8};}if(mode==='workbreak'){const b=n.work.building,f=n.workFloor;const p=roomTarget(b,f,null,/Диван|Столик|Кухонная|Книжные|Товары/)||jobTarget(n);return {id:'break',b,f,point:p,place:n.work,mode,state:spec[1],duration:spec[2]+n.id%5,pattern:/Диван|Столик|Кухонная|Книжные|Товары/};}if(['read','study','exercise','coffee','browse'].includes(mode)){const type={read:'library',study:'library',exercise:'gym',coffee:'cafe',browse:'shop'}[mode],choices=places.filter(p=>p.type===type&&!p.building.shawarma&&publicHours(p.building)).sort((a,b)=>dist(n,a)-dist(n,b));const p=(mode==='coffee'&&(n.id+(n.homeCycle||0))%4===0?choices.find(v=>v.building.mcd&&venueLoad(v.building,n)<16):null)||choices[(n.id+(n.homeCycle||0))%Math.min(choices.length,2)]||choices[0];if(!p)return parkTask(n,t);const f=(n.id+(n.homeCycle||0))%p.building.levels,pattern={read:/Книжные|Книжный|чтени/i,study:/чтени|Книжн/i,exercise:/Тренажёр/,coffee:/Столик кафе|Диван/,browse:/Товары|Витрина/}[mode];let point=roomTarget(p.building,f,null,pattern)||roomTarget(p.building,0,null,pattern);if(!point)return parkTask(n,t);return {id:'leisure:'+mode,b:p.building,f:point.f??f,point,place:p,mode,state:spec[1],duration:spec[2]+n.id%8,pattern};}
 if(['picnic','fountain','garden','bench'].includes(mode)){const p=places.filter(p=>p.type==='park').sort((a,b)=>dist(n,a)-dist(n,b))[0],pattern={picnic:/пикник/i,fountain:/фонтан/i,garden:/Беседка|Скамейка/,bench:/Скамейка/}[mode],spots=(p.park?.spots||[]).filter(o=>pattern.test(o.name)),point=spots[(n.id+(n.homeCycle||0))%spots.length]||p.park?.walkNodes?.[(n.id+Math.floor(t/25))%p.park.walkNodes.length]||p;return {id:'leisure:'+mode,b:null,f:0,point,place:p,mode,state:spec[1],duration:spec[2]+n.id%8};}
 return mode==='park'?parkTask(n,t):mode==='shop'?shopTask(n):homeTask(n,mode);}
const venueAudit={orders:0,meals:0,bankVisits:0,deposits:0,withdrawals:0,consultations:0};
const citizenMenu=[{name:'Чізбургер',price:75,food:24},{name:'Картопля фрі',price:65,food:18},{name:'Біг Мак · меню',price:185,food:48},{name:'Кава',price:55,food:8}];
function venueLoad(b,n){return npcs.reduce((c,a)=>c+Number(a!==n&&a.work.building!==b&&(a.task?.b===b||Math.abs(a.x-b.x)<b.w/2&&Math.abs(a.z-b.z)<b.d/2)),0);}
function legacyVenueTask(n,mode){const b=mode==='bankVisit'?privatBank:mcdonalds;if(!publicHours(b)||minutes>b.business.close-35||n.work.building===b)return null;const cap=b.bank?6:16;if(mode!=='mcdMeal'&&venueLoad(b,n)>=cap)return null;
 if(mode==='mcdMeal'){if(!n.mcdPending)return null;const floors=[(n.id+(n.homeCycle||0))%2,1-(n.id+(n.homeCycle||0))%2];for(const f of floors){const seat=b.tables.filter(t=>t.f===f).flatMap(t=>t.seats).find(s=>stationFree(n,{b,f},s.point)&&!npcs.some(a=>a!==n&&(a.task?.point?.diningSeat===s||a.seated===s)));if(!seat)continue;const task={id:'visit:meal',b,f,point:seat.point,place:b.place,mode,state:'Идёт к столику с заказом',duration:24+n.id%14};if(gateAvailable(n,task))return task;}return null;}
 const coords=b.bank?[[ -5.4,1.35],[-2.7,1.35],[2.7,1.35],[5.4,1.35],[-6.68,-2.2],[6.68,-2.2]]:[[-4.6,.78],[-1.6,.78],[1.6,.78],[4.6,.78]];
 const points=coords.map(([x,z],i)=>({x:b.x+x,z:b.z+z,service:i})).filter(p=>!blocked(p.x,p.z,{...p,floor:0},true)&&stationFree(n,{b,f:0},p));if(!points.length)return null;const i=(n.id+(n.homeCycle||0))%points.length;const task={id:'visit:'+mode,b,f:0,point:points[i],alternatives:points.filter((_,j)=>j!==i),place:b.place,mode,state:b.bank?'Идёт в ПриватБанк':'Идёт за заказом в McDonald’s',duration:b.bank?12+n.id%9:5+n.id%4};return gateAvailable(n,task)?task:null;}
function selectVenueTask(n,t){const now=lifeNow();if(n.mcdPending){if(n.mcdPending.until<=now||!publicHours(mcdonalds)){n.wallet+=citizenMenu[n.mcdPending.dish]?.price||0;n.mcdPending=null;}else{const meal=venueTask(n,'mcdMeal');if(meal)return meal;}}
 const mealDue=minutes>=510+(n.id*37)%620,bankDue=minutes>=535+(n.id*53)%390;
 const mcd=mealDue&&n.wallet>=55&&n.food<85&&now>=(n.nextMcd||0)&&!(n.life.failed.mcdOrder>speechClock),bank=bankDue&&now>=(n.nextBank||0)&&!(n.life.failed.bankVisit>speechClock)&&(n.wallet>=100||(n.npcBank||0)>=50);
 for(const mode of (n.id%3===0?['bankVisit','mcdOrder']:['mcdOrder','bankVisit'])){if(mode==='bankVisit'?!bank:!mcd)continue;const b=mode==='bankVisit'?privatBank:mcdonalds;const distance=dist(n,b);if(distance>95&&minutes<(b.bank?850:1020))continue;const task=venueTask(n,mode);if(task)return task;}return null;}

// 0.96: real service stages, shared waiting areas and staffed service counters.
const serviceAudit={queues:0,staffWaits:0,abandoned:0,prepared:0,pickups:0,bankOperations:0,auroraItems:0,auroraBaskets:0,civicRegistered:0,civicCompleted:0};
const serviceReady=(n,b)=>!!(n&&n.task?.mode==='work'&&n.task.b===b&&n.arrived&&!n.path.length&&minutes>=n.shiftStart&&minutes<n.shiftEnd&&buildingAt(n)===b);
function mcdServer(i){return mcdStaff.find(n=>n.mcdStation===mcdonalds.staffPoints[i]&&serviceReady(n,mcdonalds));}
function bankServer(i){return bankStaff.find(n=>n.desk===privatBank.floors[0].workstations[i]&&serviceReady(n,privatBank));}
function servicePoints(b,kind){const key='service96:'+kind;if(b[key])return b[key];let pts=[];
 if(b.mcd){for(const z of [-.8,-2.0,-3.2])for(const x of [-4.6,-1.6,1.6,4.6])pts.push({x:b.x+x,z:b.z+z,f:0});}
 else if(b.bank){for(const z of [-.4,-1.7,-3.0])for(const x of [-4.6,-2.3,2.3,4.6])pts.push({x:b.x+x,z:b.z+z,f:0});}
 else if(b.aurora||b.pharmacy||b.shawarma)pts=b.queuePoints.map(p=>({...p,f:0}));
 else if(b.kiosk&&b.checkout&&b.staffPoint){const c=b.checkout,s=b.staffPoint,dx=c.x-s.x,dz=c.z-s.z,len=Math.hypot(dx,dz)||1;for(let i=1;i<=3;i++)for(const side of [0,-.8,.8])pts.push({x:c.x+dx/len*i*.85-dz/len*side,z:c.z+dz/len*i*.85+dx/len*side,f:0,yaw:Math.atan2(-dx,-dz)});}
 else if(b.civic){for(const x of [-2.2,2.2,-3.3,3.3])for(const z of [-1.7,-2.8,-3.9])pts.push({x:b.x+x,z:b.entryZ+b.front*z,f:0});}
 // Only connected, collision-free waiting positions outside the actual doorway.
 const entry=gateClearIn(b);return b[key]=pts.filter(p=>!blocked(p.x,p.z,{...p,floor:0},true)&&dist(p,{x:b.x,z:b.entryZ})>2.4&&!!indoorRoute(b,0,entry,p));}
function serviceTicket(n,b,kind){if(!npcTicketLive(n,b,kind)){if(n.serviceTicket?.until<=speechClock)npcConflictAudit.expiredTickets++;n.serviceTicket={b,kind,at:speechClock,until:speechClock+150};}return n.serviceTicket;}
function serviceAhead(n,b,kind){const t=n.serviceTicket;if(!npcTicketLive(n,b,kind))return false;return npcs.some(a=>a!==n&&a.serviceTicket?.b===b&&a.serviceTicket.kind===kind&&a.serviceTicket.until>speechClock&&(a.task?.b===b&&a.task.queue||!a.task&&buildingAt(a)===b)&&(a.serviceTicket.at<t.at||a.serviceTicket.at===t.at&&a.id<n.id));}
function serviceQueue(n,b,kind,mode){if(!publicHours(b))return null;const pts=servicePoints(b,kind).filter(p=>stationFree(n,{b,f:0},p));if(!pts.length)return null;pts.sort((a,c)=>(b.pharmacy||b.shawarma)?(a.order-c.order||dist(n,a)-dist(n,c)):dist(n,a)-dist(n,c));return {id:'service96:'+kind+':queue',b,f:0,point:pts[0],alternatives:b.pharmacy||b.shawarma?[]:pts.slice(1),place:b.place,mode,queue:true,serviceKind:kind,state:'Идёт в зону ожидания',duration:9+n.id%4};}
function serviceOffer(n,b,kind,mode,points,duration,extra={}){const earlier=npcs.some(a=>a!==n&&a.serviceTicket?.b===b&&a.serviceTicket.kind===kind&&a.serviceTicket.until>speechClock&&(a.task?.b===b&&a.task.queue||!a.task&&buildingAt(a)===b)&&(!npcTicketLive(n,b,kind)||a.serviceTicket.at<n.serviceTicket.at||a.serviceTicket.at===n.serviceTicket.at&&a.id<n.id));const pts=points.filter(p=>!blocked(p.x,p.z,{...p,floor:p.f||0},true)&&stationFree(n,{b,f:p.f||0},p));if(!earlier&&!serviceAhead(n,b,kind)&&pts.length){pts.sort((a,c)=>dist(n,a)-dist(n,c));const f=pts[0].f||0;return {id:'service96:'+kind,b,f,point:pts[0],alternatives:pts.filter(p=>(p.f||0)===f).slice(1),place:b.place,mode,state:extra.state||'Идёт к сотруднику',duration,serviceKind:kind,...extra};}return serviceQueue(n,b,kind,mode);}
function venueTask(n,mode){const b=mode==='bankVisit'?privatBank:mcdonalds;if(!publicHours(b)||n.work.building===b||(!n.mcdPending&&minutes>b.business.close-35))return null;
 if(mode==='mcdMeal'){if(!n.mcdPending)return null;if(!n.mcdPending.collected){if(n.mcdPending.readyAt>speechClock)return serviceQueue(n,b,'mcdPickup','mcdOrder');const points=[-4.6,-1.6,1.6,4.6].map((x,i)=>({x:b.x+x,z:b.z+.78,service:i})).filter(p=>mcdServer(p.service));return serviceOffer(n,b,'mcdPickup','mcdOrder',points,3,{pickup:true,state:'Идёт за готовым заказом'});}return legacyVenueTask(n,mode);}
 if(venueLoad(b,n)>=(b.bank?10:18)&&buildingAt(n)!==b)return null;
 if(b.mcd){const points=[-4.6,-1.6,1.6,4.6].map((x,i)=>({x:b.x+x,z:b.z+.78,service:i})).filter(p=>mcdServer(p.service));return serviceOffer(n,b,'mcdOrder',mode,points,7+n.id%4,{state:'Идёт сделать заказ'});}
 const operation=n.npcBank>=50&&n.wallet<150?'withdraw':n.wallet>=240?'deposit':'consult';const coords=[[-5.4,1.35],[-2.7,1.35],[2.7,1.35],[5.4,1.35],[-6.68,-2.2],[6.68,-2.2]];let pts=coords.map(([x,z],i)=>({x:b.x+x,z:b.z+z,service:i})).filter(p=>p.service>=4||bankServer(p.service));if(operation==='consult')pts=pts.filter(p=>p.service<4);else if(n.id%3!==0&&pts.some(p=>p.service>=4))pts=pts.filter(p=>p.service>=4);return serviceOffer(n,b,'bank:'+operation,mode,pts,11+n.id%6,{operation,state:operation==='consult'?'Идёт на консультацию':'Идёт выполнить банковскую операцию'});}
const civicServices=['Справка о месте проживания','Регистрация обращения','Консультация по документам','Заявление на городскую услугу'];
function civicClientPoints(kind){const key='client96:'+kind;if(cityHall[key])return cityHall[key];const b=cityHall,out=[];for(const n of civicStaff){if(n.mayor||!n.desk)continue;const r=n.desk.room.name;if(kind==='register'&&!/Ресепшен|Секретариат|Приёмная/.test(r))continue;if(kind==='process'&&!/справок|Юридический|Открытый офис/.test(r))continue;const f=n.workFloor,desk=n.desk;const from=f?liftPoint(b,f):gateClearIn(b);const candidates=[];for(const radius of [1.1,1.35,1.65,2.0])for(let i=0;i<16;i++){const angle=i*Math.PI/8,p={x:desk.deskX+radius*Math.cos(angle),z:desk.deskZ+radius*Math.sin(angle),f,worker:n};if(Math.abs(p.x-desk.room.x)>desk.room.w-.30||Math.abs(p.z-desk.room.z)>desk.room.d-.30||dist(p,desk)<1.05||desk.approaches.some(a=>dist(a,p)<.90)||blocked(p.x,p.z,{...p,floor:f},true)||b.floors[f].doors.some(d=>dist(d,p)<.85))continue;candidates.push(p);}candidates.sort((p,q)=>dist(p,desk)-dist(q,desk));const point=candidates.find(p=>indoorRoute(b,f,from,p));if(point)out.push(point);}return b[key]=out;}
function civicVisit(n){const b=cityHall,now=lifeNow();if(!publicHours(b)||n.work.building===b||minutes>b.business.close-45||n.civicNext>now)return null;const kind=n.civicFile?.registered?'process':'register';if(!n.civicFile&&venueLoad(b,n)>=6)return null;const pts=civicClientPoints(kind).filter(p=>serviceReady(p.worker,b));return serviceOffer(n,b,'civic:'+kind,'civicVisit',pts,14+n.id%8,{civicStage:kind,state:kind==='register'?'Идёт зарегистрировать обращение':'Идёт в отдел за документами'});}
function shawarmaServer(b){return shawarmaStaff.find(n=>n.work.building===b&&serviceReady(n,b));}
function shawarmaVisit(n,preferred=null){const opts=shawarmaKiosks.filter(b=>(!preferred||preferred===b)&&publicHours(b)&&n.work.building!==b&&minutes<b.business.close-25&&n.wallet>=85&&(buildingAt(n)===b||venueLoad(b,n)<3)).sort((a,c)=>dist(n,a)-dist(n,c));for(const b of opts){const task=serviceOffer(n,b,'shawarma','shawarmaVisit',shawarmaServer(b)?b.visitorPoints:[],11+n.id%3,{state:'Идёт заказать шаурму'});if(task)return task;}return null;}
function pharmacyServer(i){return pharmacyStaff.find(n=>n.pharmacyStation?.lane===i&&serviceReady(n,podorozhnyk));}
function pharmacyVisit(n){const b=podorozhnyk;if(!publicHours(b)||n.work.building===b||minutes>b.business.close-25||venueLoad(b,n)>=8&&buildingAt(n)!==b)return null;const pts=b.visitorPoints.filter(p=>pharmacyServer(p.lane));return serviceOffer(n,b,'pharmacy','pharmacyVisit',pts,9+n.id%4,{state:'Идёт к свободной кассе аптеки'});}
function serviceActivity(n){const t=n.task,b=t.b;if(!publicHours(b)){n.serviceTicket=null;t.duration=n.activity;return;}if(t.queue){if(Number.isFinite(t.point.yaw))n.angle=t.point.yaw;if(n.serviceTicket?.until<=speechClock){n.serviceTicket=null;serviceAudit.abandoned++;n.life.failed[t.mode]=speechClock+30;t.duration=n.activity;return;}if(!t.ticketed){t.ticketed=true;const q=serviceTicket(n,b,t.serviceKind);if(q.until<=speechClock){n.serviceTicket=null;serviceAudit.abandoned++;n.life.failed[t.mode]=speechClock+30;t.duration=n.activity;return;}serviceAudit.queues++;}n.state=t.serviceKind==='mcdPickup'?'Ждёт готовности заказа':'Ждёт своей очереди';if(n.activity>=5)t.duration=n.activity;return;}
 if(b.shawarma){const server=shawarmaServer(b);if(!server&&!t.served){serviceTicket(n,b,t.serviceKind);t.retryCheckout=true;t.duration=n.activity;return;}n.angle=Math.PI;n.serviceTicket=null;n.state=n.activity<3?'Заказывает шаурму':n.activity<8?'Ждёт приготовления заказа':'Забирает заказ';if(n.activity>=8&&!t.served){t.served=true;const choices=shawarmaMenu.slice(0,3).filter(v=>v[1]<=n.wallet);const dish=choices[(n.id+day)%choices.length];if(dish){n.wallet-=dish[1];n.food=clamp(n.food+dish[2],0,100);n.life.lastMeal=lifeNow();n.waste=Math.min(4,(n.waste||0)+1);brainOf(n).nextShawarma=lifeNow()+300+n.id%130;recordLife(n,'Купил '+dish[0]+' в '+b.name);}}return;}
 if(b.pharmacy){const server=pharmacyServer(t.point.lane);if(!server&&!t.served){serviceTicket(n,b,t.serviceKind);t.retryCheckout=true;t.duration=n.activity;return;}n.angle=Math.PI;n.serviceTicket=null;n.state=n.activity<3?'Уточняет ассортимент у фармацевта':n.activity<6?'Фармацевт проверяет наличие':'Завершает обслуживание';if(n.activity>=6&&!t.served){t.served=true;brainOf(n).nextPharmacy=lifeNow()+480+n.id%70;recordLife(n,'Посетил аптеку Подорожник');}return;}
 if(b.kiosk&&t.mode==='shop'){n.serviceTicket=null;n.state=n.task.purchased?'Забирает покупки':'Оплачивает продукты';if(n.activity>=3&&!t.purchaseAttempted){t.purchaseAttempted=true;t.purchased=npcBuy(n,b);if(t.purchased){groceryAudit.fulfilled++;n.shoppingIntent=null;}else{groceryAudit.postponed++;n.shoppingIntent=null;n.life.shopPhase=null;n.life.shopId=null;n.life.shoppingList=[];n.life.nextShop=lifeNow()+45;}}return;}
 const server=b.mcd?mcdServer(t.point.service):b.bank&&t.point.service<4?bankServer(t.point.service):b.civic?t.point.worker:null;
 if((b.mcd||b.bank&&t.point.service<4||b.civic)&&!serviceReady(server,b)){if(!t.served){serviceAudit.staffWaits++;serviceTicket(n,b,t.serviceKind);t.retryCheckout=true;t.duration=n.activity;n.state='Сотрудник отошёл, ищет свободное окно';}return;}
 n.serviceTicket=null;
 if(b.mcd){n.angle=0;if(t.pickup){n.state='Забирает готовый заказ';if(n.activity>=2&&!t.served&&n.mcdPending){t.served=true;n.mcdPending.collected=true;serviceAudit.pickups++;speak(n,'Заказ готов, пора за столик.',3);}return;}
  n.state=n.activity<2?'Изучает меню':n.activity<4?'Выбирает блюдо':'Оплачивает заказ';if(n.activity<4||t.served)return;t.served=true;if(n.mcdPending)return;const choices=citizenMenu.map((d,i)=>({d,i,score:Math.abs(d.food-Math.max(8,85-n.food))+d.price/(Math.max(100,n.wallet))*20+(n.id+i*7)%5})).filter(v=>v.d.price<=n.wallet).sort((a,c)=>a.score-c.score);const item=choices[0];if(!item){n.nextMcd=lifeNow()+60;return;}n.wallet-=item.d.price;n.mcdPending={dish:item.i,until:lifeNow()+120,readyAt:speechClock+10+n.id%9,collected:false};n.nextMcd=lifeNow()+230+n.id%95;venueAudit.orders++;serviceAudit.prepared++;recordLife(n,'Оплатил заказ: '+item.d.name);speak(n,'Заказал '+item.d.name+'. Жду приготовления.',4);return;}
 if(b.bank){n.angle=t.point.service>=4?(t.point.service===4?-Math.PI/2:Math.PI/2):0;n.state=t.point.service>=4?(n.activity<2?'Вставляет карту':n.activity<5?'Выбирает операцию на банкомате':'Получает чек'):(n.activity<4?'Обсуждает банковскую услугу':'Сотрудник проводит операцию');if(n.activity<6||t.served)return;t.served=true;n.npcBank=n.npcBank||0;let amount=0;if(t.operation==='withdraw'){amount=Math.min(100,n.npcBank);if(amount>0){n.npcBank-=amount;n.wallet+=amount;venueAudit.withdrawals++;}}else if(t.operation==='deposit'){amount=Math.max(0,Math.min(150,Math.floor(n.wallet-150)));if(amount>0){n.wallet-=amount;n.npcBank+=amount;venueAudit.deposits++;}}else venueAudit.consultations++;serviceAudit.bankOperations++;venueAudit.bankVisits++;n.nextBank=lifeNow()+420+n.id%240;recordLife(n,t.operation==='consult'?'Получил банковскую консультацию':(t.operation==='withdraw'?'Снял ':'Внёс ')+'₴'+amount);speak(n,'Всё готово, спасибо.',3);return;}
 if(b.civic){n.angle=Math.atan2(server.x-n.x,server.z-n.z);n.state=t.civicStage==='register'?(n.activity<4?'Объясняет причину визита':'Регистрирует заявление'):(n.activity<5?'Передаёт документы':'Получает готовую справку');if(n.activity<8||t.served)return;t.served=true;if(t.civicStage==='register'){n.civicFile={registered:true,type:civicServices[n.id%4],until:lifeNow()+160};serviceAudit.civicRegistered++;recordLife(n,'Зарегистрировал обращение в мэрии');}else{n.civicFile=null;n.civicNext=lifeNow()+1440*(2+n.id%4);n.life.mood=clamp(n.life.mood+7,0,100);serviceAudit.civicCompleted++;recordLife(n,'Получил документы в мэрии');}speak(n,t.civicStage==='register'?'Теперь в нужный отдел.':'Спасибо, документы получил.',3);}
}

// 82: bounded, persistent citizen planning. All plans use the original route and collision systems.
const smartAudit={reviews:0,choices:0,urgent:0,interrupts:0,learned:0,failed:0,meetingsPlanned:0,meetingsCompleted:0,meetingsCancelled:0,auroraPurchases:0,auroraBaskets:0,duties:0,byGoal:{}};
const smartModes=['shawarmaVisit','pharmacyVisit','civicVisit','eat','wash','shower','rest','sleep','breakfast','tea','read','readhome','study','journal','exercise','park','walklong','bench','coffee','shop','selectgoods','mcdOrder','mcdMeal','bankVisit','auroraVisit','auroraBrowse','tidy','cleanroom','phone','work','unpack','mealprep','dishes','quiet','dress','tv','stretch','research','browse','garden','fountain','picnic','buswait','observe','trash','laundry','checklist','plants','workbreak','spit'];
const smartLabels={shawarmaVisit:'купить шаурму',pharmacyVisit:'посетить аптеку',civicVisit:'получить городскую услугу',eat:'поесть',wash:'помыться',shower:'принять душ',rest:'отдохнуть',sleep:'поспать',breakfast:'позавтракать',read:'почитать',readhome:'почитать дома',study:'заняться учёбой',journal:'поработать над заказом',exercise:'потренироваться',park:'погулять',walklong:'пройтись',bench:'посидеть',coffee:'выпить кофе',shop:'купить продукты',selectgoods:'выбрать продукты',mcdOrder:'заказать еду',mcdMeal:'поесть в ресторане',bankVisit:'пополнить счёт или снять деньги',auroraVisit:'оплатить покупки',auroraBrowse:'выбрать бытовые товары',tidy:'убраться',phone:'проверить сообщения',work:'выйти на смену',unpack:'разобрать покупки',mealprep:'приготовить еду',quiet:'отдохнуть дома',tv:'посмотреть телевизор'};
const smartMeetings=new Map(),smartHouseholds=new Map();for(const n of npcs){let a=smartHouseholds.get(n.household);if(!a)smartHouseholds.set(n.household,a=[]);a.push(n);}let smartMeetingSerial=0,smartNextMeeting=0,smartMeetingCursor=0;
function brainOf(n){if(n.brain)return n.brain;return n.brain={day:-1,agenda:[],done:{},habit:{},places:{},reason:'',nextReview:0,nextMeet:0,meeting:null,nextAurora:0,nextPharmacy:0,nextShawarma:0,auroraBasket:null,items:{},dutyDay:-1};}
function smartRestore(v){for(const n of npcs){const old=v?.citizens?.[n.id];n.serviceTicket=null;n.auroraPlan=null;n.civicNext=Number.isFinite(old?.civicNext)?old.civicNext:0;n.civicFile=old?.civicFile?.registered&&Number.isFinite(old.civicFile.until)&&old.civicFile.until>lifeNow()?{registered:true,type:civicServices[n.id%4],until:old.civicFile.until}:null;}smartMeetings.clear();smartNextMeeting=0;smartMeetingCursor=0;for(const n of npcs){n.brain=null;const b=brainOf(n),old=v?.citizens?.[n.id]?.brain;if(!old||typeof old!=='object')continue;b.day=Number.isInteger(old.day)?old.day:-1;b.done={};for(const k of smartModes)if(Number.isFinite(old.done?.[k]))b.done[k]=clamp(old.done[k],0,100);b.habit={};for(const k of smartModes)if(Number.isFinite(old.habit?.[k]))b.habit[k]=clamp(old.habit[k],-24,18);b.places={};for(const k of Object.keys(old.places||{}).slice(0,40))if(/^\d+$/.test(k)&&buildings[Number(k)]&&Number.isFinite(old.places[k]))b.places[k]=clamp(old.places[k],-24,12);b.nextAurora=safeCitizenNumber(old.nextAurora,0,0,lifeNow()+2500);b.nextPharmacy=safeCitizenNumber(old.nextPharmacy,0,0,lifeNow()+2500);b.nextShawarma=safeCitizenNumber(old.nextShawarma,0,0,lifeNow()+2500);b.dutyDay=safeCitizenNumber(old.dutyDay,-1,-1,day);for(const k of ['мыло','блокнот','батарейки','игрушка'])if(Number.isFinite(old.items?.[k]))b.items[k]=clamp(Math.floor(old.items[k]),0,99);}}
function smartSnapshot(n){const b=brainOf(n);return {day:b.day,done:b.done,habit:b.habit,places:b.places,nextAurora:b.nextAurora,nextPharmacy:b.nextPharmacy,nextShawarma:b.nextShawarma,dutyDay:b.dutyDay,items:b.items};}
function smartAgenda(n){const b=brainOf(n);if(b.day!==day){b.day=day;b.done={};b.agenda=[];}if(b.agenda.length)return b.agenda;const p=n.life.p,offset=n.id%35,free=n.flexible;const a=[{mode:'breakfast',at:420+offset,until:660,why:'Утренний завтрак'}, {mode:'wash',at:410+offset,until:720,why:'Утренние дела'}];if(!free)a.push({mode:'work',at:n.shiftStart,until:n.shiftEnd,why:'Рабочая смена'});else if(n.job==='студент')a.push({mode:'study',at:540+offset,until:1000,why:'Учебный план'});else if(n.job==='самозанятый')a.push({mode:'journal',at:540+offset,until:1080,why:'Самостоятельная работа'});a.push({mode:'eat',at:690+offset,until:920,why:'Обед'}, {mode:p.fitness>15?'exercise':p.study>15?'read':p.out>8?'park':'rest',at:900+offset,until:1270,why:'Личное время'}, {mode:'eat',at:1080+offset,until:1360,why:'Ужин'}, {mode:'sleep',at:1300+offset,until:1440,why:'Ночной отдых'});b.agenda=a.sort((a,c)=>a.at-c.at);return b.agenda;}
function smartLearn(n,task,success){if(!task)return;const b=brainOf(n),mode=task.mode;if(!smartModes.includes(mode))return;b.habit[mode]=clamp((b.habit[mode]||0)*.82+(success?2.4:-5),-24,18);if(task.b){const k=task.b.id;b.places[k]=clamp((b.places[k]||0)*.85+(success?1.6:-4),-24,12);}if(success){smartAgenda(n);b.done[mode]=(b.done[mode]||0)+1;smartAudit.learned++;if(task.brainDuty&&b.dutyDay!==day){b.dutyDay=day;if(n.job==='самозанятый'){if(n.lastPaid!==day)n.wallet+=180+n.id%5*15;n.lastPaid=day;recordLife(n,'Закончил самостоятельную работу, получил оплату');}else recordLife(n,'Выполнил учебный план');smartAudit.duties++;}}else smartAudit.failed++;}
function smartReady(n,mode){return !(n.life.failed[mode]>speechClock);}
function smartTravel(n,task){const d=dist(n,task.point),vertical=task.b===buildingAt(n)?Math.abs(task.f-n.floor)*7:(n.floor+task.f)*7;return d/Math.max(.8,n.speed)+vertical;}
function smartChooseGoods(n){const b=brainOf(n);const options=auroraGoods.filter(g=>marketStock[g.id]>0&&g.price<=n.wallet&&(b.items[g.name]||0)<3).map((g,i)=>({g,score:(g.hygiene?(100-n.hygiene)*1.2:0)+(g.food?(100-n.food)*g.food*.06:0)+(g.mood||0)*3+(n.job==='студент'&&g.name==='блокнот'?40:0)+(n.id+i*7+day)%13-g.price*.13-(b.items[g.name]||0)*25})).sort((a,b)=>b.score-a.score);return options[0]?.g;}
function auroraCashier(point){
 const station=point?.cashierStation,shop=point?.building;
 if(!station||!publicHours(shop))return null;
 return auroraStaff.find(n=>n.auroraStation===station&&n.floor===point.f&&n.arrived&&!n.path.length&&
  n.task?.mode==='work'&&n.task.b===shop&&minutes>=n.shiftStart&&minutes<n.shiftEnd&&dist(n,station)<=.30)||null;
}
function auroraCheckoutSpots(n,b){
 return b.floors[0].objects.filter(o=>o.shopRole==='checkout'&&auroraCashier(o)&&stationFree(n,{b,f:0},o)).sort((a,c)=>dist(n,a)-dist(n,c));
}
function smartShopVisit(n){const b=auroraMarket,B=brainOf(n),now=lifeNow();if(B.auroraBasket&&(!publicHours(b)||now>B.auroraBasket.until)){B.auroraBasket=null;n.auroraPlan=null;}if(!publicHours(b)||n.work.building===b||minutes>b.business.close-30||n.wallet<15||!B.auroraBasket&&B.nextAurora>now)return null;const load=npcs.filter(a=>a!==n&&a.task?.b===b&&a.work.building!==b).length;if(load>=12&&buildingAt(n)!==b)return null;
 if(!n.auroraPlan&&!B.auroraBasket){let budget=Math.min(n.wallet,65+n.id%125),preferred=smartChooseGoods(n),goods=auroraGoods.filter(g=>marketStock[g.id]>0&&(B.items[g.name]||0)<3).sort((a,c)=>Number(c===preferred)-Number(a===preferred)||((n.id+auroraGoods.indexOf(a)*7)%17)-((n.id+auroraGoods.indexOf(c)*7)%17));const list=[];for(const g of goods){if(g.price>budget)continue;list.push(g.id);budget-=g.price;if(list.length>=1+n.id%3)break;}if(!list.length)return null;n.auroraPlan=list;}
 const basket=B.auroraBasket,ids=basket?.ids||(basket?[auroraGoods.find(g=>g.name===basket.name)?.id].filter(Boolean):[]);if(n.auroraPlan?.length){while(n.auroraPlan.length&&!marketStock[n.auroraPlan[0]])n.auroraPlan.shift();const g=auroraGoodsById.get(n.auroraPlan[0]);if(g){const pts=b.floors[0].objects.filter(o=>o.shopRole==='browse'&&g.department===o.department&&stationFree(n,{b,f:0},o));if(pts.length){pts.sort((a,c)=>dist(n,a)-dist(n,c));return {id:'visit:aurora:browse:'+g.id,mode:'auroraBrowse',b,f:0,point:pts[0],alternatives:pts.slice(1),place:b.place,good:g.name,goodId:g.id,state:'Идёт в отдел за товаром',duration:6+n.id%4,brainReason:'Выбирает '+g.name};}if(!ids.length)return null;n.auroraPlan=[];}}
 if(!ids.length){n.auroraPlan=null;return null;}const pts=auroraCheckoutSpots(n,b);return serviceOffer(n,b,'auroraCheckout','auroraVisit',pts,6+ids.length*3,{state:'Идёт оплачивать корзину'});}
function smartBrowseActivity(n){const t=n.task,B=brainOf(n);n.state='Сравнивает товары · '+t.good;if(n.activity<4||t.served)return;t.served=true;const g=auroraGoodsById.get(t.goodId)||auroraGoods.find(g=>g.name===t.good);let ids=B.auroraBasket?.ids||[];if(g&&marketStock[g.id]>0&&publicHours(t.b)&&ids.reduce((a,id)=>a+(auroraGoodsById.get(id)?.price||0),0)+g.price<=n.wallet&&!ids.includes(g.id)){ids=[...ids,g.id];B.auroraBasket={name:g.name,ids,until:lifeNow()+115};smartAudit.auroraBaskets++;recordLife(n,'Положил в корзину: '+g.name);speak(n,'Возьму '+g.name+'.',3);}if(n.auroraPlan)n.auroraPlan=n.auroraPlan.filter(id=>id!==g?.id);t.duration=Math.min(t.duration,n.activity+.6);}

function smartMeetingEligible(n){return !brainOf(n).meeting&&(n.flexible||!workDue(n)&&!(minutes<n.shiftStart&&minutes+commuteLead(n)+50>n.shiftStart))&&smartMeetingFree(n);}
function smartMeetingFree(n){return !npcTransitLocked(n)&&activeTalk?.n!==n&&!n.liftRide&&!n.stairWalk&&!n.streetGesture&&!n.conversation&&!n.shoppingIntent&&!n.mcdPending&&!n.life.returnHome&&(!buildingAt(n)||buildingAt(n)===n.household.b)&&!onRoad(n.x,n.z)&&n.food>48&&n.energy>42&&n.hygiene>35&&n.social<95&&!n.path.length&&(!n.task||n.arrived&&(n.activity>=n.task.duration||['park','bench','walklong','observe','garden','tv','rest','quiet','tidy','phone','readhome','journal'].includes(n.task.mode)&&!n.task.brainDuty&&n.task.duration-n.activity<30))&&speechClock>=brainOf(n).nextMeet;}
function smartMeetingTick(){if(speechClock<smartNextMeeting)return;smartNextMeeting=speechClock+2.1;for(const [id,m] of smartMeetings){if(lifeNow()>m.until||weather.rain>.35||m.people.some(n=>n.food<28||n.energy<24||(!n.flexible&&workDue(n))))smartEndMeeting(m,false);}if(smartMeetings.size>=6||minutes<510||minutes>1180||weather.rain>.25)return;for(let i=0;i<24;i++){const n=npcs[(smartMeetingCursor+i)%npcs.length];if(!smartMeetingEligible(n))continue;const mates=[...new Set([...(smartHouseholds.get(n.household)||[]),...nearbyActors(n.x,n.z,n.floor||0,14)])].filter(m=>m!==n&&dist(n,m)<36&&smartMeetingEligible(m)&&(n.household===m.household||(acquaintance.get(pairKey(n,m))||0)>0));mates.sort((a,b)=>familiarDistance(n,a)-familiarDistance(n,b));const m=mates[0];if(!m)continue;const park=parks.slice().sort((a,b)=>dist(a,n)-dist(b,n))[0];if(!park||dist(park,n)>47||dist(park,m)>47)continue;let pair=null;for(const p of park.walkNodes){if(dist(n,p)>43||dist(m,p)>43||blocked(p.x,p.z,{...p,floor:0},true)||!stationFree(n,{b:null,f:0},p)||[...smartMeetings.values()].some(v=>v.points.some(q=>dist(q,p)<3)))continue;for(const [dx,dz] of [[1.2,0],[-1.2,0],[0,1.2],[0,-1.2]]){const q={x:p.x+dx,z:p.z+dz};if(parkAt(q)!==park||buildingAt(q)||onRoad(q.x,q.z)||blocked(q.x,q.z,{...q,floor:0},true)||!stationFree(m,{b:null,f:0},q))continue;pair=[p,q];break;}if(pair)break;}if(!pair)continue;const meeting={id:++smartMeetingSerial,people:[n,m],points:pair,place:park.entry,until:lifeNow()+100,started:0};smartMeetings.set(meeting.id,meeting);for(const a of meeting.people){brainOf(a).meeting=meeting.id;a.think=0;recordLife(a,'Договорился встретиться в парке с '+meeting.people.find(v=>v!==a).name);}smartAudit.meetingsPlanned++;break;}smartMeetingCursor=(smartMeetingCursor+24)%npcs.length;}
function smartEndMeeting(m,success){if(!smartMeetings.delete(m.id))return;for(const n of m.people){const b=brainOf(n);if(b.meeting===m.id)b.meeting=null;b.nextMeet=speechClock+80+n.id%50;if(n.task?.meeting===m.id){if(npcTransitLocked(n)){n.deferredMeetingCancel=m.id;npcConflictAudit.deferredMeeting++;}else if(n.arrived)n.task.duration=n.activity;else if(!n.liftRide&&!n.stairWalk&&!onRoad(n.x,n.z)&&!n.path[0]?.kind&&!n.path.some(q=>q.kind==='gateEnd'&&gateOwners.get(q.gate)===n)){releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.think=.4+n.id%5*.2;}}if(success){n.social=clamp(n.social+10,0,100);recordLife(n,'Встретился в парке с '+m.people.find(v=>v!==n).name);}}smartAudit[success?'meetingsCompleted':'meetingsCancelled']++;}
function smartMeetingTask(n){const m=smartMeetings.get(brainOf(n).meeting);if(!m)return null;const i=m.people.indexOf(n),other=m.people[1-i];if(i<0)return null;return {id:'meeting:'+m.id,mode:'park',b:null,f:0,point:m.points[i],place:m.place,meeting:m.id,state:'Идёт на встречу с '+other.name,duration:75,brainReason:'Договорился встретиться с '+other.name};}
function smartMeetingActivity(n){const m=smartMeetings.get(n.task.meeting);if(!m){n.task.duration=n.activity;return;}const other=m.people.find(v=>v!==n);if(other.task?.meeting===m.id&&other.arrived&&dist(n,other)<2.3){n.state='Встреча с '+other.name;n.angle=Math.atan2(other.x-n.x,other.z-n.z);if(!m.started){if(!n.conversation&&!other.conversation){const c=startConversation(n,other);if(c){m.started=speechClock;}}if(!m.started)return;}if(speechClock-m.started>18)smartEndMeeting(m,true);}else n.state='Ждёт знакомого в парке';}
function smartSelect(n,t,shift,night,recent){const B=brainOf(n),agenda=smartAgenda(n),pantry=groceryCount(n);smartAudit.reviews++;
 if(night||shift||n.mcdPending||n.shoppingIntent||n.life.returnHome||n.life.follow||n.postponed||buildingAt(n)?.business?.phase==='closing')return null;
 if(n.task&&n.arrived&&n.activity<n.task.duration)return null;
 const meeting=smartMeetingTask(n);if(meeting&&n.food>35&&n.energy>30)return meeting;
 const opts=[],p=n.life.p,now=lifeNow(),urgent=n.food<36||n.energy<31||n.hygiene<33;
 const add=(mode,score,why,make=()=>leisureTask(n,mode,t),duty=false)=>{if(!smartReady(n,mode)||recent(mode,urgent?7:35))return;score+=(B.habit[mode]||0)*.65-(B.done[mode]||0)*4;const due=agenda.find(a=>a.mode===mode&&minutes>=a.at&&minutes<a.until);if(due&&!B.done[mode])score+=16;opts.push({mode,score,why,make,duty});};
 if(pantry>0&&minutes<660&&!B.done.breakfast&&n.food<84)add('breakfast',45+(85-n.food)*1.35,'По плану пора завтракать',()=>homeTask(n,'breakfast'));
 if(pantry>0)add('eat',Math.max(0,77-n.food)*2.25,'Проголодался, дома есть продукты',()=>homeTask(n,'eat'));
 if(n.energy<78)add('rest',(82-n.energy)*1.75,'Нужно восстановить силы',()=>homeTask(n,'rest'));
 if(n.hygiene<75)add('wash',(80-n.hygiene)*1.85,'Нужно привести себя в порядок',()=>homeTask(n,'wash'));
 if(pantry<4&&n.wallet>=12)add('selectgoods',30+(4-pantry)*17+(100-n.food)*.42,'Запасы продуктов заканчиваются',()=>shopTask(n));
 if(n.wallet>=85&&n.food<88&&now>=(B.nextShawarma||0))add('shawarmaVisit',36+(92-n.food)*1.55+(n.id%7)*3+(pantry===0?20:0),'Хочется свежей шаурмы',()=>shawarmaVisit(n));
 if(n.wallet>=55&&n.food<82&&now>=(n.nextMcd||0))add('mcdOrder',15+(86-n.food)*1.4+(pantry===0?36:0)+p.social*.4,'Хочется поесть вне дома',()=>venueTask(n,'mcdOrder'));
 if((n.wallet>=240||(n.wallet<110&&n.npcBank>=50))&&now>=(n.nextBank||0))add('bankVisit',28+(n.wallet<110?75:Math.min(20,n.wallet/80))+p.thrift*.55,'Нужно распорядиться деньгами',()=>venueTask(n,'bankVisit'));
 if(now>=(n.civicNext||0)&&minutes>=540+(n.id*37)%360&&n.id%4===day%4)add('civicVisit',42+(n.civicFile?85:0)+p.thrift*.4,'Нужно получить городскую услугу',()=>civicVisit(n));
 if(!urgent&&n.id%9===day%9&&now>=(B.nextPharmacy||0)&&publicHours(podorozhnyk)&&n.work.building!==podorozhnyk)add('pharmacyVisit',49+p.thrift*.4,'Нужно посетить аптеку',()=>pharmacyVisit(n));
 if(n.wallet>=15&&now>=B.nextAurora)add('auroraVisit',21+p.thrift*.7+(n.hygiene<65?14:0)+(n.id%9),'Нужны бытовые мелочи',()=>smartShopVisit(n));
 if(n.flexible&&B.dutyDay!==day&&minutes>=540+n.id%35&&minutes<1080){if(n.job==='студент'){add('study',82+p.study*.7,'Сегодня нужно выполнить учебный план',()=>{const a=leisureTask(n,'study',t);return a?.mode==='study'?a:null;},true);add('readhome',64,'Библиотека занята, можно учиться дома',()=>homeTask(n,'readhome'),true);}if(n.job==='самозанятый')add('journal',78,'Нужно выполнить самостоятельную работу',()=>homeTask(n,'journal'),true);}
 if(!urgent){add('park',16+p.out+(100-n.social)*.65,'Хочется прогуляться и пообщаться',()=>parkTask(n,t));add('bench',25+p.out+(85-n.energy)*.35+(85-n.social)*.35,'Хочется немного отдохнуть на улице');add('exercise',16+p.fitness+(n.energy>72?16:-30),'Хочется заниматься спортом');add('read',20+p.study,'Хочется почитать');add('coffee',20+p.social+(90-n.social)*.32,'Хочется кофе и общения');add('tidy',(100-n.life.clean)*1.1+p.home,'Пора навести порядок',()=>homeTask(n,'tidy'));add('tv',20+p.home,'Хочется спокойно отдохнуть дома',()=>homeTask(n,'tv'));}
 // Limit expensive destination generation to the most promising goals. Reserve the existing gate/station logic.
 opts.sort((a,b)=>b.score-a.score);let best=null;for(const o of opts.slice(0,4)){if(o.score<24)continue;const task=o.make();if(!task||!task.point||!gateAvailable(n,task))continue;if(task.b?.business&&task.mode!=='work'&&!publicHours(task.b))continue;const travel=smartTravel(n,task),estimate=travel*.65+task.duration*.65;const cutoff=task.b?.business?.close??1440;if(minutes+estimate+8>cutoff)continue;if(!n.flexible&&minutes<n.shiftStart&&minutes+estimate+commuteLead(n)>n.shiftStart&&!urgent)continue;let value=o.score-Math.min(65,travel*.45)+(task.b?B.places[task.b.id]||0:0);if(weather.rain>.25&&!task.b)value-=22;if(task.mode!==o.mode&&o.mode!=='selectgoods'&&!(o.mode==='auroraVisit'&&task.mode==='auroraBrowse'))continue;if(value<15)continue;if(!best||value>best.value)best={task,o,value};}
 if(!best)return null;const {task,o,value}=best;smartAudit.choices++;if(urgent)smartAudit.urgent++;smartAudit.byGoal[o.mode]=(smartAudit.byGoal[o.mode]||0)+1;B.reason=o.why;return {...task,brainReason:o.why,brainScore:Math.round(value),brainDuty:o.duty};}
function smartReview(n){if(npcTransitLocked(n))return;const b=brainOf(n);if(speechClock<b.nextReview)return;b.nextReview=speechClock+3.8+(n.id%11)*.21;const t=n.task;if(!t||!t.brainReason||!n.path.length||n.liftRide||n.stairWalk||n.streetGesture||n.shoppingIntent||n.mcdPending||n.life.returnHome||t.meeting||onRoad(n.x,n.z)||n.path[0]?.kind||activeTalk?.n===n||['work','sleep','eat','wash','shower','rest','mcdOrder','mcdMeal','bankVisit','auroraVisit','unpack'].includes(t.mode))return;if(n.path.some(q=>q.kind==='gateEnd'&&gateOwners.get(q.gate)===n))return;const reason=n.energy<22?'Слишком устал, пора отдохнуть':n.food<27&&groceryCount(n)>0?'Сильный голод, сначала поем':n.hygiene<22?'Нужно вернуться домой и помыться':!n.flexible&&workDue(n)?'Пора идти на работу':'';if(!reason)return;if(Object.hasOwn(leisureNames,t.mode))n.postponed={mode:t.mode,until:lifeNow()+660};if(n.conversation)endConversation(n.conversation);releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.seated=n.lying=null;n.activity=0;n.gridlock=n.stuck=0;n.think=0;n.state=reason;b.reason=reason;smartAudit.interrupts++;}
function smartAuroraActivity(n){const t=n.task,b=brainOf(n);if(t.queue){if(!t.ticketed){t.ticketed=true;const q=serviceTicket(n,t.b,'auroraCheckout');if(q.until<=speechClock){n.serviceTicket=null;b.auroraBasket=null;n.auroraPlan=null;b.nextAurora=lifeNow()+40;serviceAudit.abandoned++;t.duration=n.activity;return;}serviceAudit.queues++;}n.state='Ждёт свободную кассу в Авроре';if(n.activity>=5)t.duration=n.activity;return;}if(t.served)return;if(!auroraCashier(t.point)){n.state='Кассир отошёл, ищет действующую кассу';t.retryCheckout=true;t.duration=n.activity;return;}n.serviceTicket=null;const ids=b.auroraBasket?.ids||[auroraGoods.find(g=>g.name===b.auroraBasket?.name)?.id].filter(Boolean);n.state=n.activity<2?'Выкладывает товары на кассу':n.activity<2+ids.length*2?'Кассир сканирует товары':'Оплачивает и складывает покупки';if(n.activity<3+ids.length*2)return;t.served=true;let spent=0,count=0;for(const id of ids){const g=auroraGoodsById.get(id);if(!g||marketStock[id]<=0||n.wallet<g.price||!publicHours(t.b))continue;marketStock[id]--;n.wallet-=g.price;spent+=g.price;count++;if(g.food){b.items[g.name]=(b.items[g.name]||0)+1;}n.hygiene=clamp(n.hygiene+(g.hygiene||0),0,100);n.life.mood=clamp(n.life.mood+(g.mood||0),0,100);if(!g.food)b.items[g.name]=(b.items[g.name]||0)+1;smartAudit.auroraPurchases++;serviceAudit.auroraItems++;}if(count){t.bought=true;serviceAudit.auroraBaskets++;recordLife(n,'Купил '+count+' товар(а) в Авроре за ₴'+spent);speak(n,'Покупки оплачены.',3);n.life.returnHome=true;}b.auroraBasket=null;n.auroraPlan=null;b.nextAurora=lifeNow()+(count?480+n.id%260:40);}

function smartPlanText(n){const b=brainOf(n);const next=smartAgenda(n).find(a=>a.at>minutes&&(!b.done[a.mode]||a.mode==='work'||a.mode==='sleep'));return (n.task?.brainReason||taskExplanation(n))+(next?' Следующее дело: '+next.why.toLowerCase()+' около '+fmtNpcTime(next.at)+'.':'');}
function smartPanel(){const groups={};for(const n of npcs){const k=n.task?.mode||'Ожидание';groups[k]=(groups[k]||0)+1;}const rows=Object.entries(groups).sort((a,b)=>b[1]-a[1]);panel(`<div class="journalTag">МОДЕРТОН · ЖИВАЯ СИМУЛЯЦИЯ</div><h2>Жизнь города</h2><p>${npcs.length} жителей · день ${day}, ${fmtNpcTime(Math.floor(minutes))}. Данные из текущей симуляции, не случайные числа.</p><p>Принятые решения: ${smartAudit.choices} · обучение: ${smartAudit.learned} · встречи: ${smartAudit.meetingsCompleted}/${smartAudit.meetingsPlanned} · покупки в Авроре: ${smartAudit.auroraPurchases} · учёба и самостоятельная работа: ${smartAudit.duties}</p><p>Посещения 0.96: очередь ${serviceAudit.queues} · выдано заказов ${serviceAudit.pickups} · банковские операции ${serviceAudit.bankOperations} · корзины Авроры ${serviceAudit.auroraBaskets} · обращения мэрии ${serviceAudit.civicRegistered}/${serviceAudit.civicCompleted}</p><h3>Чем заняты жители</h3>${rows.map(([k,v])=>`<div style="display:flex;justify-content:space-between;border-bottom:1px solid #ffffff20;padding:4px"><span>${smartLabels[k]||k}</span><b>${v}</b></div>`).join('')}<h3>Планы жителей</h3><div id="smartPeople"></div><button id="back">Назад</button>`);const out=$('smartPeople');for(const n of npcs.slice().sort((a,b)=>dist(a,player)-dist(b,player)).slice(0,12)){const item=document.createElement('p');item.textContent=n.name+' · '+n.job+' — '+smartPlanText(n);out.appendChild(item);}$('back').onclick=showMenu;}

// Parish activities use reserved navigation points and existing building entry queues.
function churchPeriod(t){return t>=700&&t<950?'concert':t>=540&&t<620?'prayer':t>=960&&t<1050?'service':'visit';}
function churchEventKey(t){return t>=700&&t<950?'concert':t>=960&&t<1050?'evening':t>=520&&t<620?'morning':'visit';}
function churchTask(n,shift,initial=false){
 const b=churchVenue;if(!b||!churchPriest)return null;
 const period=churchPeriod(minutes),p=n.task,event=day+':'+churchEventKey(minutes);
 if(n.priest){
  if(minutes<b.business.open-100||minutes>=b.business.close||!businessPlan(b,n))return null;
  const concert=period==='concert',mode=concert?'churchOrgan':'churchDuty',id='church:'+mode;
  const point=concert?{x:b.x+6.65,z:b.z-9.8+2.75,seat:{x:b.x+6.65,z:b.z-9.8+2.02,yaw:Math.PI,hipY:.60,organSeat:true}}:{x:b.x-2.1,z:b.z-7.4,yaw:0};
  if(p?.id===id&&n.arrived&&dist(n,p.point)<.24&&n.activity<p.duration)return p;
  return {id,b,f:0,point,place:b.place,mode,state:concert?'Идёт к органу':'Идёт к алтарю',duration:Infinity};
 }
 if(shift||!publicHours(b)||n.energy<25||n.food<25||n.hygiene<24||!initial&&(n.shoppingIntent||n.life.returnHome))return null;
 const mode=period==='concert'?'churchConcert':period==='prayer'||period==='service'?'churchPrayer':'churchVisit';
 if(p?.b===b&&p.mode===mode&&n.arrived&&n.activity<p.duration)return p;
 if(!initial&&(n.churchVisitEvent===event||n.life.failed[mode]>speechClock||n.churchInvitation!==event&&((n.id*13+day*7)%17)>=(period==='concert'?6:3)))return null;
 if(!initial&&(period==='concert'&&minutes>=900||period==='prayer'&&minutes>=605||period==='service'&&minutes>=1030))return null;
 if(npcs.filter(a=>a!==n&&a.task?.b===b&&!a.priest).length>=18)return null;
 const points=[];
 for(let i=0;i<8;i++)for(const side of [-1,1]){
  const row=7.85-i*1.62,x=b.x+side*4.65,z=b.z+row-.81;
  const point={x,z,seat:{x,z:b.z+row,yaw:Math.PI,hipY:.54,relax:true,churchSeat:true}};
  if(stationFree(n,{b,f:0},point)&&!blocked(x,z,{...point,floor:0},true))points.push(point);
 }
 if(!points.length)return null;
 points.sort((a,c)=>dist(n,a)-dist(n,c));return {id:'church:'+mode,b,f:0,point:points[0],alternatives:points.slice(1,12),place:b.place,mode,churchEvent:event,state:mode==='churchConcert'?'Идёт на органный концерт':mode==='churchPrayer'?'Идёт на молитву':'Идёт в церковь',duration:mode==='churchConcert'?Infinity:35+n.id%30};
}
function centralRetailVisit(n){
 if((n.nextCentralRetail||0)>lifeNow()||n.id%5!==day%5||n.wallet<24||n.energy<30||n.food<30||n.shoppingIntent||n.mcdPending)return null;
 n.nextCentralRetail=lifeNow()+90+n.id%80;
 const options=centralRetailShops.filter(b=>b!==n.work.building&&publicHours(b)&&minutes<b.business.close-25).sort((a,b)=>dist(n,a)-dist(n,b));
 for(const b of options){const task={id:'visit:centralRetail:'+b.id,mode:'centralRetail',b,f:0,point:b.checkout,alternatives:b.visitorPoints.slice(1),place:b.place,state:'Посещает '+b.name,duration:5+n.id%3};if(stationFree(n,task,task.point)&&gateAvailable(n,task))return task;}
 return null;
}
function selectLifeTask(n,t,shift,night,recent){const L=n.life,p=L.p,now=lifeNow(),pantry=groceryCount(n),home=buildingAt(n)===n.household.b&&n.floor===n.household.f,atWork=buildingAt(n)===n.work.building;
 const work=()=>({id:'work',b:n.work.building,f:n.workFloor,point:jobTarget(n),place:n.work,mode:'work',state:'Идёт на работу',duration:Infinity});
 if(buildingAt(n)?.business?.phase==='closing')return homeTask(n,'rest');if(n.priest){const church=churchTask(n,shift);if(church&&(n.energy>=12&&n.food>=14&&n.hygiene>=12||buildingAt(n)===churchVenue&&churchPeriod(minutes)==='concert'))return church;}if(n===n.work.building.business?.keeper&&minutes>=n.work.building.business.open-100&&minutes<n.work.building.business.open&&n.energy>=18)return work();if(night||n.energy<18)return homeTask(n,'sleep');
 if(n.hygiene<24)return homeTask(n,'wash');
 if(n.food<26&&pantry>0)return homeTask(n,'eat');if(n.food<26&&!pantry&&!n.mcdPending&&!n.shoppingIntent&&n.wallet>=12&&!(L.failed.selectgoods>speechClock)){const shop=shopTask(n);if(shop&&gateAvailable(n,shop)){return {...shop,brainReason:'Сильный голод, нужно пополнить запасы'};}}
 // Short activities finish before reassessment; work/sleep can be interrupted by genuine needs.
 if(n.task&&n.arrived&&n.activity<n.task.duration&&n.task.mode!=='work'&&n.task.mode!=='sleep')return n.task;
 if(n.task?.mode==='sleep'&&n.lying&&n.energy<82&&(n.flexible?t<480:t<n.shiftStart-25))return n.task;
 if(n.mcdPending&&(n.mcdPending.until<=now||!publicHours(mcdonalds))){n.wallet+=citizenMenu[n.mcdPending.dish]?.price||0;n.mcdPending=null;}if(!shift&&n.energy>=18&&n.food>=18){if(n.civicFile?.until<now)n.civicFile=null;if(n.mcdPending&&publicHours(mcdonalds)&&n.mcdPending.until>now){const m=venueTask(n,'mcdMeal');if(m&&gateAvailable(n,m))return m;}if(n.civicFile&&smartReady(n,'civicVisit')){const c=civicVisit(n);if(c&&gateAvailable(n,c))return c;}if(n.serviceTicket?.until>speechClock&&n.serviceTicket.b===buildingAt(n)&&publicHours(n.serviceTicket.b)){const b=n.serviceTicket.b;const next=b.shawarma?shawarmaVisit(n,b):b.pharmacy?pharmacyVisit(n):b.kiosk?shopTask(n):b.bank?venueTask(n,'bankVisit'):b.mcd?venueTask(n,n.mcdPending?'mcdMeal':'mcdOrder'):b.civic?civicVisit(n):null;if(next&&gateAvailable(n,next))return next;}}if(!shift&&!n.priest){const church=churchTask(n,shift);if(church&&gateAvailable(n,church))return church;}if(L.returnHome&&!(L.failed.unpack>speechClock)){return homeTask(n,'unpack');}if(!shift&&(brainOf(n).auroraBasket||n.auroraPlan)&&smartReady(n,'auroraVisit')){const a=smartShopVisit(n);if(a&&gateAvailable(n,a))return a;}if(!shift&&!n.shoppingIntent&&!n.mcdPending&&n.food>35&&n.energy>30){const meeting=smartMeetingTask(n);if(meeting)return meeting;}if(!shift){
  const shelter=weatherBreak(n);if(shelter)return shelter;
  if(!n.shoppingIntent&&!n.mcdPending&&groceryCount(n)>1){
   const resumed=resumeLeisure(n,t);if(resumed)return resumed;
   const visit=sharedBench(n);if(visit)return visit;
  }
 }if(!shift){const retail=centralRetailVisit(n);if(retail)return retail;const smart=smartSelect(n,t,shift,night,recent);if(smart)return smart;}if(!shift&&n.energy>25&&n.food>15){if(n.id%4===day%4&&minutes>=540+(n.id*37)%360&&!(L.failed.civicVisit>speechClock)){const c=civicVisit(n);if(c&&gateAvailable(n,c))return c;}if(n.food<80&&n.wallet>=85&&now>=(brainOf(n).nextShawarma||0)&&n.id%3===day%3){const s=shawarmaVisit(n);if(s&&gateAvailable(n,s))return s;}const visit=selectVenueTask(n,t);if(visit)return visit;}if(!shift&&t>460&&t<1280&&n.energy>24&&n.food>30&&speechClock>=(n.nextPublic||0)){
 const due=mode=>!(L.failed[mode]>speechClock),outside=!buildingAt(n)&&!onRoad(n.x,n.z),group=n.id%5;
 const modes=(n.waste>0&&outside)?['trash','bench','buswait']:group===0?['buswait','bench']:group===1||group===2?['bench','buswait']:group===3&&n.waste>0?['trash','bench']:['bench','buswait'];
 for(const mode of modes){if(!due(mode))continue;const a=leisureTask(n,mode,t);if(a&&dist(n,a.point)<(outside?35:48)&&gateAvailable(n,a)){return a;}}
 n.nextPublic=speechClock+12+n.id%11;
}if(L.follow&&L.follow.until<now)L.follow=null;if(L.follow&&!shift&&!(L.failed[L.follow.mode]>speechClock)){const next=leisureTask(n,L.follow.mode,t);if(next)return next;L.follow=null;}
 const money=n.wallet>=12,stock=places.some(v=>v.building?.kiosk&&publicHours(v.building)&&groceryCatalog.some(g=>v.building.stock[g.id]>0&&n.wallet>=g.price));
 if(!n.shoppingIntent&&money&&stock&&t>420&&t<1280&&now>=L.nextShop&&(!shift||n.food<35)&&(pantry<2||pantry<5&&t>=960||pantry<3&&n.food<60)){n.shoppingIntent={until:speechClock+260,announced:false};}
 if(n.shoppingIntent&&money&&stock&&!(L.failed.shop>speechClock)&&!(L.failed.selectgoods>speechClock)){const a=shopTask(n);if(a&&gateAvailable(n,a))return a;}
 if(n.shoppingIntent&&(!money||!stock)){n.shoppingIntent=null;L.shopPhase=null;L.shopId=null;L.nextShop=now+40;groceryAudit.postponed++;}
 if(shift&&n.work.building.shawarma&&n.food>=35&&n.energy>=24&&n.hygiene>=26){return work();}if(shift){const mid=(n.shiftStart+n.shiftEnd)/2;const breakDue=t>=mid-8&&t<=mid+40&&atWork&&!(L.failed.workbreak>speechClock)&&(L.breakDay!==day||L.breakShift!==n.shiftStart);if(breakDue){return leisureTask(n,'workbreak',t);}if(n.food<35&&pantry>0)return homeTask(n,'eat');return work();}
 // Score personal choices, with cooldown, distance bias, and deterministic small variation.
 const opts=[];const offer=(mode,score)=>{if(recent(mode,mode==='shop'?75:mode==='eat'?23:32))score-=70;if(n.lastMode===mode)score-=36;if((L.failed[mode]||0)>speechClock)return;const val=((n.id*17+Math.floor(now/10)*13+mode.length*7)%19)-9;opts.push({mode,score:score+val+(brainOf(n).habit[mode]||0)*.65});};
 offer('eat',(78-n.food)*1.7+(pantry>0?18:-45));offer('wash',(82-n.hygiene)*1.25);offer('shower',(75-n.hygiene)*1.45);offer('rest',(85-n.energy)*1.45+p.home);offer('quiet',(82-n.energy)*1.3+p.home);offer('breakfast',t<610&&pantry>0?48+(65-n.food)*.5:-30);offer('tea',(n.groceries?.tea||n.groceries?.water)?23+p.home*.35:-35);offer('dishes',33+(n.lastMode==='eat'?20:0));offer('cleanroom',(100-L.clean)*1.5+p.home*.5);offer('laundry',25+p.home*.4);offer('mealprep',pantry>0?34:4);offer('checklist',pantry<4?34:6);offer('journal',22+p.study*.65);offer('stretch',20+p.fitness);offer('tv',22+p.home);offer('readhome',22+p.study);offer('phone',22+(90-n.social)*.24);offer('plants',18+p.home*.5);offer('dress',t<650?35:13);offer('tidy',18+p.home*.6);
 if(t>460&&t<1260){offer('park',18+p.out+(90-n.social)*.7);offer('walklong',18+p.out+p.fitness*.6);offer('observe',16+p.out);offer('bench',30+p.out+(85-n.energy)*.40);offer('buswait',24+p.out+(82-n.energy)*.24);if(n.waste>0)offer('trash',44+p.home*.3);if(!buildingAt(n)&&n.id%13===0&&!recent('spit',130))offer('spit',10+p.out*.35);offer('garden',17+p.out);offer('fountain',18+p.out);offer('picnic',pantry>0?18+p.social:5);offer('read',18+p.study);offer('research',16+p.study);offer('study',20+p.study);offer('exercise',15+p.fitness+(n.energy>65?12:-35));if(n.wallet>=35)offer('coffee',20+p.social);if(n.wallet>=12&&stock&&now>=L.nextShop)offer('shop',pantry<3?68:pantry<6?26+p.thrift*.35:-50);}
 opts.sort((a,b)=>b.score-a.score);let mode=opts[0]?.mode;for(const o of opts){const task=leisureTask(n,o.mode,t);if(task&&gateAvailable(n,task)){mode=o.mode;L.lastChoice={mode,score:Math.round(o.score)};lifeAudit.preferences++;return task;}}return homeTask(n,'rest');}

function idleSidewalkPlan(n){
 if(n.floor||n.liftRide||buildingAt(n)||onRoad(n.x,n.z)||n.trafficWait||n.crossingFlow||n.crossingExit||n.pedestrianRescue||n.exitYield)return false;
 const people=crowdPeers(n,n.x,n.z,0,6),opts=[];
 for(const radius of [1.2,2.1,3.3,4.5])for(let k=0;k<12;k++){
  const a=(k* Math.PI/6+n.id*2.39996323+(n.homeCycle||0)*.77),p={x:n.x+Math.sin(a)*radius,z:n.z+Math.cos(a)*radius};
  if(!cityBounds(p.x,p.z)||buildingAt(p)||onRoad(p.x,p.z)||trafficCrossingFor(p,1.8)||blocked(p.x,p.z,n)||!freeOfActors(n,p.x,p.z,0,.78))continue;
  let clear=true;for(let j=1;j<=Math.ceil(radius/.2);j++){const t=j/Math.ceil(radius/.2),q={x:n.x+(p.x-n.x)*t,z:n.z+(p.z-n.z)*t};if(onRoad(q.x,q.z)||buildingAt(q)||blocked(q.x,q.z,n)||people.some(o=>!modertonCrowdGap(dist(n,crowdBody(o)),dist(q,crowdBody(o)),o===player?.58:BODY_SPACE))){clear=false;break;}}
  if(clear)opts.push({p,score:Math.min(2,...people.map(o=>dist(p,o)))-radius*.11});
 }
 opts.sort((a,b)=>b.score-a.score);
 if(!opts.length)return false;
 n.path=[opts[0].p];n.task=null;n.arrived=false;n.think=1+n.id%5*.2;n.state='Прогуливается, выбирает занятие';n.crowdWatch=n.crowdPass=null;n.stuck=n.gridlock=0;return true;
}


// Build 203: a failed activity is a reason to choose another, not to wait at the same spot.
const activityFallbackAudit={alternatives:0,failed:0,localWalks:0,indoorMoves:0,skippedCooldown:0,noTask:0};
function activityFailureKey(task){return task.mode+'|'+(task.b?.id??'out')+'|'+(task.f??0);}
function activityFailureRemember(n,task){
 if(!task)return;
 const key=activityFailureKey(task),map=n.activityUnavailable||(n.activityUnavailable={});
 map[key]=speechClock+18+(n.id%7);
 n.life.failed[task.mode]=Math.max(n.life.failed[task.mode]||0,speechClock+12+n.id%7);
 for(const k of Object.keys(map))if(map[k]<=speechClock)delete map[k];
}
function activityCooling(n,task){return !!task&&(n.activityUnavailable?.[activityFailureKey(task)]||0)>speechClock;}
function activityAlternativeFactories(n,t,shift,night,primary){
 const here=buildingAt(n),home=n.household.b,pantry=groceryCount(n),choices=[];
 const add=(make,score)=>choices.push({make,score});
 const domestic=(mode,score)=>add(()=>homeTask(n,mode),score+(here===home?22:0));
 if(n.energy<45||night){domestic('sleep',95);domestic('rest',85);}
 if(n.hygiene<48)domestic('wash',82);
 if(n.food<65&&pantry>0)domestic('eat',90);
 if(n.food<65&&pantry===0&&n.wallet>=12&&!night)add(()=>shopTask(n),85);
 if(n.food<65&&n.wallet>=85&&!night)add(()=>shawarmaVisit(n),75);
 if(shift)add(()=>({id:'work',b:n.work.building,f:n.workFloor,point:jobTarget(n),place:n.work,mode:'work',state:'Идёт на работу',duration:Infinity}),80);
 if(night){domestic('rest',62);domestic('quiet',54);}
 else{
  domestic('rest',39+(100-n.energy)*.23);domestic('wash',30+(100-n.hygiene)*.25);
  domestic('tidy',36);domestic('readhome',34);domestic('dress',25);
  add(()=>parkTask(n,t),here?30:53);
  if(n.energy>24)add(()=>leisureTask(n,'bench',t),here?20:48);
  add(()=>leisureTask(n,'observe',t),here?20:40);
 }
 // Nearby alternatives in the current building beat long unnecessary detours.
 if(here===home)domestic('journal',35);
 return choices.sort((a,b)=>b.score-a.score);
}
function tryActivityAlternatives(n,t,shift,night,primary,attempt){
 const seen=new Set(primary?[activityFailureKey(primary)]:[]);
 let tries=0;
 for(const item of activityAlternativeFactories(n,t,shift,night,primary)){
  if(tries>=4)break;
  const task=item.make();
  if(!task?.point||!Number.isFinite(task.point.x)||!Number.isFinite(task.point.z))continue;
  const key=activityFailureKey(task);
  if(seen.has(key))continue;seen.add(key);
  if(activityCooling(n,task)){activityFallbackAudit.skippedCooldown++;continue;}
  if(!gateAvailable(n,task))continue;
  tries++;
  if(attempt(task)){activityFallbackAudit.alternatives++;return true;}
  activityFailureRemember(n,task);
 }
 activityFallbackAudit.failed++;return false;
}
function activityLocalFallback(n){
 // Only valid walkable routes, never a fake "arrived" activity or teleported actor.
 if(n.liftRide||n.stairWalk||n.crossingFlow||n.crossingExit||n.trafficWait||n.pedestrianRescue||n.exitYield||activeTalk?.n===n)return false;
 const b=buildingAt(n);
 if(!b){
  if(idleSidewalkPlan(n)){activityFallbackAudit.localWalks++;return true;}
  return false;
 }
 if(recoverCitizen(n)){activityFallbackAudit.indoorMoves++;return true;}
 return false;
}

function choose(n){if(n.path.length||n.liftRide)return;const t=(minutes+n.offset)%1440,shift=minutes>=n.shiftStart-commuteLead(n)&&minutes<n.shiftEnd&&businessPlan(n.work.building,n),night=t<360||t>1370;let task;const L=n.life,current=n.task,wasSeated=!!n.seated,done=current&&n.arrived&&n.activity>=current.duration;
 if(done){const success=current.mode==='shawarmaVisit'?!!current.served:current.mode==='pharmacyVisit'?!!current.served:current.mode==='auroraVisit'?!!current.bought:current.mode==='mcdOrder'?!!current.served&&!!n.mcdPending:current.mode==='shop'?!!current.purchased:true;if(!current.queue&&!current.retryCheckout)smartLearn(n,current,success);if(['bench','buswait','trash'].includes(current.mode))n.nextPublic=speechClock+55+n.id%45;n.lastMode=current.mode;n.homeCycle=(n.homeCycle||0)+1;n.lastDone=lifeNow();n.doneAt=n.doneAt||{};n.doneAt[current.mode]=n.lastDone;n.task=null;n.arrived=false;n.seated=null;n.lying=null;n.activity=0;activityAudit.finished++;lifeAudit.completed++;lifeAudit.byMode[current.mode]=(lifeAudit.byMode[current.mode]||0)+1;if(current.mode==='workbreak'){L.breakDay=day;L.breakShift=n.shiftStart;lifeAudit.workBreaks++;}if(current.mode==='unpack'){L.returnHome=false;lifeAudit.homeReturns++;recordLife(n,'Разобрал продукты дома');}if(current.mode==='cleanroom'||current.mode==='tidy')L.clean=clamp(L.clean+27,0,100);if(L.follow?.mode===current.mode)L.follow=null;if(['eat','breakfast'].includes(current.mode)&&current.mealPaid&&current.id.startsWith('home:'))L.follow={mode:'dishes',until:lifeNow()+40};if(current.mode==='mealprep'&&groceryCount(n)>0)L.follow={mode:'eat',until:lifeNow()+40};if(current.mode==='wash'&&t<630)L.follow={mode:'dress',until:lifeNow()+35};if(current.mode==='walklong'&&L.walkRemaining>0){L.follow={mode:'walklong',until:lifeNow()+35};}else if(current.mode==='walklong'){L.walkRemaining=0;}}
 const now=lifeNow();if(n.shoppingIntent&&speechClock>n.shoppingIntent.until){n.shoppingIntent=null;L.shopPhase=null;L.shopId=null;L.shoppingList=[];L.nextShop=now+35;groceryAudit.postponed++;speak(n,'Покупки отложу: пока не получилось.',4);}const recent=(mode,delta)=>now-(n.doneAt?.[mode]??-1e6)<delta;
 task=selectLifeTask(n,t,shift,night,recent);if(task&&task===n.task&&n.arrived)return;lifeAudit.decisions++;
 if(!task){activityFallbackAudit.noTask++;n.think=.8+n.id%5*.16;activityLocalFallback(n);return;}
 if(n.task?.id===task.id&&n.task.b===task.b&&n.task.f===task.f){if(n.arrived&&dist(n,n.task.point)<.24&&(n.floor||0)===task.f)return;if(stationFree(n,task,n.task.point)&&!n.changeStation)task.point=n.task.point;}
 if(!gateAvailable(n,task)){gateAudit.diverted++;if(task.b?.church&&n.priest){n.think=1;n.state='Ожидает вход в церковь';return;}if(task.id==='work'&&task.b.civic){n.think=2+n.id%5*.4;n.state='Ожидает свободного входа в раду';return;}if(n.shoppingIntent&&['shop','selectgoods'].includes(task.mode)){n.think=3+n.id%7*.35;n.state='Ждёт возможности продолжить покупки';return;}if(n.task&&n.arrived&&n.activity<n.task.duration&&n.task.mode!=='sleep'&&n.task.mode!=='work'){n.think=3+n.id%7*.35;return;}const here=buildingAt(n);if(here===n.household.b){const modes=['tidy','dress','rest','wash','eat'];task=homeTask(n,modes[(n.id+(n.homeCycle||0))%modes.length]);}else if(!here){task=parkTask(n,t);}else{n.think=2.5+n.id%11*.25;n.state='Ожидает свободный выход';return;}if(!gateAvailable(n,task)){n.think=3+n.id%9*.25;return;}}
 let points=activityCooling(n,task)?[]:taskSpots(n,task),path=null,routeAttempts=0;function tryPoints(candidate,opts,limit=6){const bad=n.badCrowdPoint;const ranked=opts.filter(p=>!bad||bad.until<=speechClock||dist(bad,p)>.48).map((p,i)=>({p,score:i*.12+Math.min(8,dist(n,p))*.06+crowdPeers(n,p.x,p.z,candidate.f,1.15).length*.55})).sort((a,b)=>a.score-b.score);for(const {p} of ranked.slice(0,limit)){if(routeAttempts>=14)return false;routeAttempts++;const attempt={...candidate,point:p};const planned=planCitizen(n,attempt);if(planned&&(planned.length||dist(n,p)<.20&&n.floor===attempt.f)){task=attempt;path=planned.length?planned:[{x:p.x,z:p.z}];return true;}}return false;}
 tryPoints(task,points);
 if(!path&&!activityCooling(n,task)&&task.id==='work'&&!task.b.civic&&!task.b.mcd&&!task.b.bank&&!task.b.pharmacy&&!task.b.shawarma){const old=task;for(let k=1;k<old.b.levels;k++){const f=(old.f+k)%old.b.levels,point=roomTarget(old.b,f,null,jobPattern[n.work.type]);if(!point)continue;const alt={...old,f,point},opts=taskSpots(n,alt);if(tryPoints(alt,opts)){n.workFloor=f;break;}}}
 if(!path&&!activityCooling(n,task)&&task.id.startsWith('home:')&&task.mode!=='sleep'){for(const mode of ['rest','tidy','wash','dress','eat']){if(mode===task.mode||recent(mode,10))continue;const alt=homeTask(n,mode),opts=taskSpots(n,alt);if(tryPoints(alt,opts,2))break;}}
 if(!path){const failed=task;activityFailureRemember(n,failed);if(failed.meeting){const meeting=smartMeetings.get(failed.meeting);if(meeting)smartEndMeeting(meeting,false);}smartLearn(n,failed,false);tryActivityAlternatives(n,t,shift,night,failed,alt=>tryPoints(alt,taskSpots(n,alt),2));}
 if(!path){citizenAudit.failedPlans++;crowdAudit.noStation=(crowdAudit.noStation||0)+Number(!points.length);crowdAudit.noRoute=(crowdAudit.noRoute||0)+Number(!!points.length);n.planFailures=points.length?(n.planFailures||0)+1:0;if(n.planFailures>=3&&buildingAt(n)&&recoverCitizen(n)){n.planFailures=0;return;}n.think=.8+(n.id%9)*.14;n.noSpotStreak=(n.noSpotStreak||0)+1;stabilityAudit.failedStationRetries++;n.state='Выбирает другое занятие';n.arrived=false;n.task=null;n.seated=null;n.lying=null;n.homeCycle=(n.homeCycle||0)+1;activityLocalFallback(n);return;}
 if(task.brainReason)brainOf(n).reason=task.brainReason;if(task.resuming){recordLife(n,'Вернулся к отложенному занятию: '+leisureNames[task.mode]);n.postponed=null;}n.planFailures=0;n.noSpotStreak=0;if(['bench','buswait','trash'].includes(task.mode))n.nextPublic=speechClock+70+n.id%40;if(task.mode==='walklong'){if(L.follow?.mode!=='walklong')L.walkRemaining=2+n.id%2;else L.walkRemaining=Math.max(0,L.walkRemaining-1);}if(wasSeated)n.standWait=.72;if(task.queue&&task.serviceKind)serviceTicket(n,task.b,task.serviceKind);else if(n.serviceTicket&&(task.b!==n.serviceTicket.b||!task.serviceKind))n.serviceTicket=null;if(serviceConversationBlocked({...n,task})&&n.conversation)endConversation(n.conversation);n.task=task;n.goal=task.place;n.path=path;n.state=task.state;n.arrived=false;n.changeStation=false;n.activity=0;n.seated=null;n.lying=null;updateCrowdCell(n);citizenAudit.plans++;crowdAudit.reservations++;activityAudit.changes++;for(const p of path)if(p.kind==='gateEnd'){const k=p.direction==='in'?'peakIncoming':'peakOutgoing';gateAudit[k]=Math.max(gateAudit[k],1+gateTrips(p.gate,p.direction,n).length);}if(['shop','selectgoods'].includes(task.mode)){activityAudit.errands++;L.shopId=task.b.id;L.shopPhase=task.mode==='shop'?'checkout':'browse';if(!n.shoppingIntent)n.shoppingIntent={until:speechClock+260,announced:false};if(!n.shoppingIntent.announced){n.shoppingIntent.announced=true;groceryAudit.committed++;lifeAudit.shoppingTrips++;speak(n,'Иду за продуктами в «'+task.b.name+'».',5);}}else if(task.mode==='unpack'){speak(n,'Несу покупки домой.',3.5);}else if(task.mode==='workbreak'){speak(n,'Время рабочего перерыва.',3);} 
}

function blocked(x,z,a=player,ignoreDoors=false,ignoreTraffic=false){if(!Number.isFinite(x)||!Number.isFinite(z)||!cityBounds(x,z))return true;const radius=.19,f=a.floor||0,old=buildingAt(a);if(trafficReady&&!ignoreDoors&&!ignoreTraffic&&!f&&!old){if(parkingCarAt({x,z},a))return true;if((a===player||onRoad(x,z))&&trafficWalkBlocked(x,z,a))return true;}if(f>0&&(!old||Math.abs(x-old.x)>old.w/2-.15||Math.abs(z-old.z)>old.d/2-.15))return true;if(f===0&&spatialCandidates(streetSolids,x,z).some(o=>hitRect(x,z,o,radius)))return true;for(const b of spatialCandidates(buildings,x,z,0.5,0.4)){if(Math.abs(x-b.x)>b.w/2+.4||Math.abs(z-b.z)>b.d/2+.4)continue;const level=b.floors[f];if(!level)return true;if((a===player||Number.isInteger(a.id))&&housingEntryBlocked(b.playerHousing?.[f],a,x,z))return true;if(spatialCandidates(level.solids,x,z).some(o=>hitRect(x,z,o,radius)))return true;if(!ignoreDoors&&old!==b&&b.business&&!businessEntry(b,a)&&Math.abs(x-b.x)<b.w/2&&Math.abs(z-b.z)<b.d/2)return true;if(!ignoreDoors&&level.doors.some(d=>Math.abs(x-d.x)<2&&Math.abs(z-d.z)<2&&doorLeaves(d).some(o=>hitRect(x,z,o,radius))))return true;}return false}
// Continuous, reversible stair travel. Ordinary collision remains enabled everywhere else.
const stairAudit={up:0,down:0,npcUp:0,npcDown:0};
function stairLanding(b,f,exit){const p=f?b.stair.upper:b.stair.lower;return {x:p.x+(exit?.65:-.65),z:p.z};}
function stairStep(a,nx,nz){const b=buildingAt(a);if(!b?.mcd)return false;const st=b.stair,f=a.floor||0,insideX=Math.abs(nx-st.x)<=st.width/2-.25;
 if(!a.stairActive){if(!insideX)return false;const enter=f===0?a.z<=st.z0&&nz>=st.z0-.22&&nz>a.z:a.z>=st.z1&&nz<=st.z1+.22&&nz<a.z;if(!enter)return false; if(a===player&&npcs.some(n=>n.stairActive&&buildingAt(n)===b))return true;a.stairActive=true;}
 // Keep the player between the rails; prevent stepping out sideways into the void.
 if(!insideX)return true;
 if(nz<st.z0-.23||nz>st.z1+.23){const dest=nz>st.z1?1:0;if(blocked(nx,nz,{x:a.x,z:a.z,floor:dest},true))return true;const old=a.floor||0;a.x=nx;a.z=nz;a.floor=dest;a.stairActive=false;if(dest!==old)stairAudit[dest?'up':'down']++;return true;}
 a.x=nx;a.z=nz;return true;
}
function updateStairCitizen(n,dt){const r=n.stairWalk,b=r.b,st=b.stair,end=stairLanding(b,r.to,true),dir=r.to?1:-1;const dz=end.z-n.z,dx=end.x-n.x,len=Math.hypot(dx,dz);if(len<.07){n.x=end.x;n.z=end.z;n.floor=r.to;n.stairActive=false;n.stairWalk=null;n.state='Поднялся по лестнице';n.stuck=n.gridlock=0;updateCrowdCell(n);stairAudit[r.to?'npcUp':'npcDown']++;return;}const v=Math.min(len,dt*1.18);n.x+=dx/len*v;n.z+=dz/len*v;n.angle=Math.atan2(dx,dz);n.phase+=v*6;n.state=dir>0?'Поднимается по лестнице':'Спускается по лестнице';updateCrowdCell(n);}
function move(a,dx,dz){const px=a.x,pz=a.z;const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.09));for(let i=0;i<n;i++){if(!stairStep(a,a.x+dx/n,a.z)&&!blocked(a.x+dx/n,a.z,a))a.x+=dx/n;if(!stairStep(a,a.x,a.z+dz/n)&&!blocked(a.x,a.z+dz/n,a))a.z+=dz/n;}if(a===player){cityLife?.moved(Math.hypot(a.x-px,a.z-pz),wantsToRun()&&stats.energy>10);let b=buildingAt(player);if(b){visited.add(b.id);cityLife?.visit(b);player.floor=clamp(player.floor||0,0,b.levels-1)}else player.floor=0;}}
// Crowd avoidance is local, with no extra whole-city route searches per frame.
// Predict collisions before contact; maintain a consistent side while passing.
function crowdProjectedGap(x,z,vx,vz,ox,oz,ovx,ovz,horizon){
 const rx=x-ox,rz=z-oz,dx=vx-ovx,dz=vz-ovz;
 const t=clamp(-(rx*dx+rz*dz)/(dx*dx+dz*dz+1e-8),0,horizon);
 return Math.hypot(rx+dx*t,rz+dz*t);
}

// Build 206: coherent local locomotion with measured velocity and persistent route intent.
const locomotionAudit={samples:0,avoids:0,following:0,shortcuts:0,outdoorReplans:0,goalRecovered:0,gateGrants:0};
function locomotionSample(a,dt){
 const p=crowdBody(a),last=a.motionSample,valid=last&&last.floor===(a.floor||0)&&!a.liftRide&&!a.seated&&!a.lying&&dist(p,last)<Math.max(.35,dt*4.5);
 const k=1-Math.exp(-dt*14),vx=valid?(p.x-last.x)/Math.max(.001,dt):0,vz=valid?(p.z-last.z)/Math.max(.001,dt):0;
 a.motionSample={x:p.x,z:p.z,floor:a.floor||0,vx:valid?last.vx+(vx-last.vx)*k:0,vz:valid?last.vz+(vz-last.vz)*k:0};locomotionAudit.samples++;
}
function locomotionSampleAll(dt){locomotionSample(player,dt);for(const n of npcs)locomotionSample(n,dt);if(trafficReady)for(const n of trafficVisitors)locomotionSample(n,dt);}
function locomotionFollowSpeed(speed,lead,narrow){
 if(!lead||lead.forward<=0)return speed;
 return Math.min(speed,Math.max(0,lead.parallel)+Math.max(0,lead.forward-lead.gap-(narrow?.065:.13))*(narrow?3.2:2.25));
}
function locomotionOrdinary(p){return p&&!p.kind&&!p.crowdDetour&&!p.streetDetour&&!p.parkingDetour&&!p.habitStop&&!p.yieldPocket;}
function locomotionSafeSegment(n,a,p,b,people=[]){
 const len=dist(a,p),steps=Math.max(1,Math.ceil(len/.14));
 for(let i=1;i<=steps;i++){const t=i/steps,q={x:a.x+(p.x-a.x)*t,z:a.z+(p.z-a.z)*t};
  if(buildingAt(q)!==b||blocked(q.x,q.z,n)||!b&&onRoad(q.x,q.z))return false;
  if(people.some(o=>!modertonCrowdGap(dist(a,crowdBody(o)),dist(q,crowdBody(o)),o===player?.58:BODY_SPACE)))return false;
 }return true;
}
let shortcutBudget=0;
function locomotionShortcut(n){
 if(n.shortcutAt>speechClock||npcTransitLocked(n)||n.path.length<3||!locomotionOrdinary(n.path[0]))return;
 if(shortcutBudget<=0)return;shortcutBudget--;n.shortcutAt=speechClock+.9+n.id%7*.07;const b=buildingAt(n),people=crowdPeers(n,n.x,n.z,n.floor||0,5);
 if(b?.floors[n.floor||0]?.doors.some(d=>dist(d,n)<1.3))return;
 let max=0;
 for(let i=0;i<Math.min(7,n.path.length-1);i++){const p=n.path[i];if(!locomotionOrdinary(p)||buildingAt(p)!==b||dist(n,p)>3.7||!b&&onRoad(p.x,p.z))break;max=i;}
 for(let i=max;i>0;i--){if(locomotionSafeSegment(n,n,n.path[i],b,people)){n.path.splice(0,i);n.crowdWatch=null;locomotionAudit.shortcuts++;return;}}
}
// Search locally around a crowded sidewalk, with no entry into roads or buildings.
function locomotionOutdoorPath(n,dest){
 if(dist(n,dest)>7||buildingAt(n)||buildingAt(dest)||onRoad(n.x,n.z)||onRoad(dest.x,dest.z))return null;
 const N=37,R=18,step=.40,origin={x:n.x,z:n.z},start=R*N+R,parents=new Int16Array(N*N).fill(-1),queue=[start];
 const people=crowdPeers(n,n.x,n.z,0,9);parents[start]=start;
 const point=k=>({x:origin.x+(k%N-R)*step,z:origin.z+(Math.floor(k/N)-R)*step});
 let end=-1;
 for(let i=0;i<queue.length&&i<850;i++){
  const k=queue[i],p=point(k);if(k!==start&&dist(p,dest)<.66&&locomotionSafeSegment(n,p,dest,null,people)){end=k;break;}
  const offsets=[1,-1,N,-N,N+1,N-1,-N+1,-N-1].sort((a,b)=>dist(point(k+a),dest)-dist(point(k+b),dest));
  for(const off of offsets){const j=k+off;if(j<0||j>=parents.length||parents[j]>=0||Math.abs(j%N-k%N)>1)continue;const q=point(j);if(!locomotionSafeSegment(n,p,q,null,people))continue;parents[j]=k;queue.push(j);}
 }
 if(end<0)return null;const path=[dest];for(let k=end;k!==start;k=parents[k])path.push(point(k));path.reverse();
 const result=[];let from=n,i=0;
 while(i<path.length){let best=i;for(let j=Math.min(path.length-1,i+6);j>i;j--)if(locomotionSafeSegment(n,from,path[j],null,people)){best=j;break;}result.push(path[best]);from=path[best];i=best+1;}
 return result;
}
function locomotionRetryGoal(n){
 if(!n.task?.point||npcTransitLocked(n)||n.goalRetryAt>speechClock||n.car)return false;
 n.goalRetryAt=speechClock+12+n.id%5;const path=planCitizen(n,n.task);if(!path?.length)return false;
 n.path=path;n.arrived=false;n.stuck=n.gridlock=0;n.crowdWatch=n.crowdPass=null;n.state='Продолжает путь к цели';locomotionAudit.goalRecovered++;return true;
}

function crowdStep(n,dx,dz,goal,dt=.05,crossingRecovery=false){
 const length=Math.hypot(dx,dz);if(length<1e-7)return 0;
 const a=Math.atan2(dx,dz),b=buildingAt(n),f=n.floor||0;
 const near=crowdPeers(n,n.x,n.z,f,3.2).filter(o=>buildingAt(o)===b||dist(n,crowdBody(o))<.8);
 const narrow=Boolean(goal.kind||b?.floors[f]?.doors.some(d=>dist(d,n)<1.1));
 const horizon=narrow?.48:1.05;
 const bodies=near.map(o=>{
  const p=crowdBody(o),target=o.crossingExit||o.path?.[0],wantsToMove=target&&!o.trafficWait&&!o.seated&&!o.lying&&activeTalk?.n!==o&&!(o.pocketWaitUntil>speechClock);
  const remaining=wantsToMove?dist(p,target):0,pace=remaining>.16?Math.min(o.speed||1.45,remaining/horizon):0;
  const measured=o.motionSample;const live=o===player||wantsToMove;const vx=live?(measured?measured.vx:pace*(target?.x-p.x||0)/(remaining||1)):0,vz=live?(measured?measured.vz:pace*(target?.z-p.z||0)/(remaining||1)):0;
  return {id:o.id,actor:o,x:p.x,z:p.z,vx,vz,before:dist(n,p),gap:o===player?.58:BODY_SPACE};
 });
 const rider=b?.mcd?npcs.find(o=>o!==n&&o.stairWalk?.b===b&&o.stairWalk.to===f):null;
 const exit=rider?stairLanding(b,rider.stairWalk.to,true):null;
 const speed=length/dt,fx=dx/length,fz=dz/length;
 for(const p of bodies){p.forward=(p.x-n.x)*fx+(p.z-n.z)*fz;p.lateral=(p.x-n.x)*fz-(p.z-n.z)*fx;p.parallel=p.vx*fx+p.vz*fz;}
 const follower=bodies.filter(p=>p.forward>0&&p.parallel>=-.13&&Math.abs(p.lateral)<p.gap+.07).sort((a,b)=>a.forward-b.forward)[0];
 const followSpeed=locomotionFollowSpeed(speed,follower,narrow);
 const directGap=p=>crowdProjectedGap(n.x,n.z,fx*speed,fz*speed,p.x,p.z,p.vx,p.vz,horizon);
 const lead=bodies.filter(p=>(p.x-n.x)*fx+(p.z-n.z)*fz>-.12&&directGap(p)<p.gap+.12)
                  .reduce((best,p)=>!best||p.before<best.before?p:best,null);
 let pass=n.crowdPass;
 if(pass&&(!bodies.some(p=>p.actor===pass.actor&&p.forward>-.55)||pass.until<=speechClock&&lead?.id!==pass.id))pass=null;
 if(!pass&&lead){
  const lateral=(lead.x-n.x)*fz-(lead.z-n.z)*fx;
  pass={id:lead.id,actor:lead.actor,side:lead.parallel<-.22||Math.abs(lateral)<.30?1:-Math.sign(lateral),until:speechClock+2.8,blockedFor:0};
 }
 if(pass&&lead&&lead.actor===pass.actor)pass.until=speechClock+1.6;
 n.crowdPass=pass;
 function test(offset,amount){
  if(amount<.001)return null;
  const angle=a+offset,ux=Math.sin(angle),uz=Math.cos(angle),x=n.x+ux*amount,z=n.z+uz*amount;
  const steps=Math.max(1,Math.ceil(amount/.075));
  for(let i=1;i<=steps;i++){
   const t=i/steps,X=n.x+(x-n.x)*t,Z=n.z+(z-n.z)*t;
   if(blocked(X,Z,n)||crossingRecovery&&trafficWalkBlocked(X,Z,n))return null;
   if(!f&&!b&&onRoad(X,Z)&&(!crosswalkAt(X,Z,.83)&&
      !(crossingRecovery&&n.crossingExit&&withinCrossingRecovery(n.crossingExit,X,Z))||trafficReady&&trafficPedWait(n,{x:X,z:Z})))return null;
   if(exit&&dist({x:X,z:Z},exit)<.75&&dist({x:X,z:Z},exit)<dist(n,exit)-1e-5)return null;
   for(const p of bodies)if(!modertonCrowdGap(p.before,Math.hypot(X-p.x,Z-p.z),p.gap))return null;
  }
  let risk=0;
  for(const p of bodies){
   const gap=crowdProjectedGap(n.x,n.z,ux*amount/dt,uz*amount/dt,p.x,p.z,p.vx,p.vz,horizon);
   const urgency=clamp(1-(p.before-1)*1.1,.42,1);
   risk+=Math.max(0,p.gap+(narrow?.07:.16)-gap)*urgency;
  }
  const inertia=Number.isFinite(n.crowdHeading)?Math.abs(Math.atan2(Math.sin(angle-n.crowdHeading),Math.cos(angle-n.crowdHeading))):0;
  const wrongSide=pass&&offset*pass.side<-.10?(pass.blockedFor>1.1?.04:.26):0;
  const preview=Math.min(.48,dist(n,goal));const wallRisk=!goal.kind&&!crossingRecovery&&preview>amount+.08&&blocked(n.x+ux*preview,n.z+uz*preview,n)?.20:0;
  return {x,z,angle,offset,amount,score:(dist(n,goal)-Math.hypot(x-goal.x,z-goal.z))/length-2.35*risk-Math.abs(offset)*.10-.075*inertia-wrongSide-wallRisk};
 }
 let best=test(0,Math.min(length,followSpeed*dt));
 if(lead||!best||best.score<.84){
  const turns=narrow?[.24,.48,.78,1.12]:[.22,.44,.70,1.0,1.30];
  const side=pass?.side||1;
  const options=[test(0,length*.45),test(0,length*.72)];
  for(const turn of turns)options.push(test(turn*side,length*.86));
  // Once committed, hold the passing side until the other resident is clear.
  for(const turn of turns)options.push(test(-turn*side,length*.82));
  for(const q of options)if(q&&(!best||q.score>best.score))best=q;
 }
 if(!best||best.score<-.05){
  n.walkVelocity=0;if(pass)pass.blockedFor=(pass.blockedFor||0)+dt;crowdAudit.yields++;return 0;
 }
 const moved=dist(n,best);
 if(pass&&pass.blockedFor>1.1&&Math.abs(best.offset)>.15&&best.offset*pass.side<0){pass.side=Math.sign(best.offset);pass.blockedFor=0;}
 n.angle=n.crowdHeading=best.angle;n.x=best.x;n.z=best.z;n.walkVelocity=moved/dt;updateCrowdCell(n);if(Math.abs(best.offset)>.15)locomotionAudit.avoids++;if(follower&&best.amount<length*.8)locomotionAudit.following++;return moved;
}
function crowdWalkable(n,q,b,people,allowOverlap=true){
 const len=dist(n,q),steps=Math.max(1,Math.ceil(len/.085));
 for(let i=1;i<=steps;i++){
  const t=i/steps,x=n.x+(q.x-n.x)*t,z=n.z+(q.z-n.z)*t;
  if(buildingAt({x,z})!==b||blocked(x,z,n)||!b&&onRoad(x,z))return false;
  for(const o of people){const body=crowdBody(o),before=dist(n,body),after=Math.hypot(x-body.x,z-body.z);if(after<BODY_SPACE-.005&&(!allowOverlap||after<=before+.00001))return false;}
 }
 return true;
}
function crowdSegmentClear(a,b,building,f){
 const len=dist(a,b),steps=Math.max(1,Math.ceil(len/.085));if(len>18)return false;
 for(let i=0;i<=steps;i++){const t=i/steps,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,p={x,z,floor:f};if(buildingAt(p)!==building||blocked(x,z,p,true)||!building&&onRoad(x,z)&&!crosswalkAt(x,z,.58))return false;}return true;
}
function reconnectCrowdRoute(n,q,b){
 const first=n.path[0];if(!first)return [];
 if(crowdSegmentClear(q,first,b,n.floor||0))return [];
 if(!b||buildingAt(first)!==b)return null;
 const r=indoorRoute(b,n.floor||0,q,first);if(!r||r.length>12)return null;
 let length=0,prev=q;for(const p of r){length+=dist(prev,p);prev=p;}
 if(length>Math.max(5,dist(q,first)*2+2))return null;
 return r.slice(0,-1).filter((p,i)=>i>0||dist(p,q)>.065);
}
function waitForCrowdPass(n){
 if(n.pocketWaitUntil>speechClock){
  const other=nearbyActors(n.x,n.z,n.floor||0,2.4).find(o=>o.id===n.yieldRequester);
  if(other&&dist(n,other)<1.9){n.walkVelocity=0;n.state='Пропускает прохожего';return true;}
 }
 n.pocketWaitUntil=0;return false;
}
function beginCrowdPocketWait(n){
 n.pocketWaitUntil=speechClock+2.1;n.crowdYieldUntil=speechClock+3.1;n.walkVelocity=0;
}
function crowdYieldWalk(n,goal,requester=null){
 if(n.pedestrianRescue||n.crossingFlow||n.exitYield||n.trafficWait||n.task?.queue&&n.arrived||n.task?.serviceKind&&n.arrived||n.car&&n.arrived||n.liftRide||n.stairWalk||n.stairActive||n.seated||n.lying||n.crowdYieldUntil>speechClock||!buildingAt(n)&&onRoad(n.x,n.z))return false;
 if(n.path?.[0]?.kind&&n.path[0].kind!=='gateStart'||n.path?.[0]?.crowdDetour||n.path?.[0]?.streetDetour||n.path?.some(p=>p.kind==='gateEnd'&&gateOwners.get(p.gate)===n))return false;
 const b=buildingAt(n),f=n.floor||0,people=crowdPeers(n,n.x,n.z,f,3.1),talking=activeTalk?.n===n;
 const angle=Math.atan2(goal.x-n.x,goal.z-n.z),opts=[];
 for(const radius of [.65,1.0,1.45,2.0])for(const off of [1.57,-1.57,2.35,-2.35,Math.PI,.85,-.85]){
  const q={x:n.x+Math.sin(angle+off)*radius,z:n.z+Math.cos(angle+off)*radius};
  if(buildingAt(q)!==b||!freeOfActors(n,q.x,q.z,f,.64)||b&&b.floors[f]?.doors.some(d=>dist(d,q)<.64)||people.some(o=>o.crowdPocket&&o.crowdYieldUntil>speechClock&&dist(o.crowdPocket,q)<.66))continue;
  if(requester&&dist(q,requester)<.77)continue;if(talking&&(dist(q,player)>2.85||dist(q,player)<.85||!speechClear({...n,x:q.x,z:q.z},player)))continue;
  if(!crowdWalkable(n,q,b,people))continue;
  const clearance=Math.min(1.6,...people.map(o=>dist(q,o)));
  opts.push({q,score:clearance*.7-radius*.19+(off>0?.12:0)+(requester?Math.min(2,dist(q,requester))*.18:0)});
 }
 opts.sort((a,b)=>b.score-a.score);let q=null,join=null;for(const opt of opts.slice(0,4)){const r=reconnectCrowdRoute(n,opt.q,b);if(r!==null){q=opt.q;join=r;break;}}if(!q)return false;
 if(n.conversation){endConversation(n.conversation);if(!b)pedestrianAudit.chatInterrupts++;}
 if(!b){
  pedestrianAudit.detours++;
  if(!n.path.length)pedestrianAudit.stationMoves++;
  n.streetYieldUntil=speechClock+4.2;
 }
 n.streetGesture=null;n.chat=0;n.crowdPocket=q;n.crowdYieldUntil=speechClock+4.2;n.crowdHeading=n.crowdPass=null;
 n.yieldRequester=requester?.id??null;n.path.unshift({...q,crowdDetour:true,streetDetour:!b,yieldPocket:true},...join);if(talking)n.talkYieldPoint=q;
 n.stuck=n.gridlock=0;n.crowdWatch=null;n.state='Уступает дорогу';crowdAudit.pockets++;return true;
}
function resolveCrowdJam(n,p){
 if(!p||n.liftRide||n.stairWalk||n.stairActive||!buildingAt(n)&&onRoad(n.x,n.z))return false;
 if(n.crowdResolveAt>speechClock)return false;n.crowdResolveAt=speechClock+.7+(n.id%5)*.08;
 const b=buildingAt(n);
 if(p.crowdDetour||p.streetDetour){
  if(n.stuck<=2.5)return false;
  n.path.shift();
  const join=reconnectCrowdRoute(n,n,b);
  if(join===null){releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.think=.6;}
  else n.path.unshift(...join);
  n.crowdWatch=n.crowdPocket=n.crowdPass=null;n.crowdYieldUntil=n.streetYieldUntil=0;n.stuck=0;
  return true;
 }
 const near=crowdPeers(n,n.x,n.z,n.floor||0,1.65).filter(o=>o!==player&&
  buildingAt(o)===b&&dist(crowdBody(o),p)<dist(n,p)+.30);
 near.sort((a,b)=>crowdDistance(n,a)-crowdDistance(n,b));
 const other=near[0];
 if(!other)return false;
 if(other.crowdYieldUntil>speechClock||other.pocketWaitUntil>speechClock)return false;
 const priority=n.crowdRightOfWay?.other===other.id&&n.crowdRightOfWay.until>speechClock?
  n.crowdRightOfWay.first:modertonCrowdPriority(n,other)?n.id:other.id;
 const until=speechClock+3;
 n.crowdRightOfWay={other:other.id,first:priority,until};
 other.crowdRightOfWay={other:n.id,first:priority,until};
 if(priority===other.id)return crowdYieldWalk(n,p,other);
 const target=other.path[0]||{x:other.x+p.x-n.x,z:other.z+p.z-n.z};
 if(crowdYieldWalk(other,target,n))return true;
 // A stationary obstacle may be unable to move, for example a seated resident.
 return !other.path.length&&crowdYieldWalk(n,p,other);
}
// Emergency reset to a reachable, unoccupied cell on the same floor, only after persistent gridlock.
const fixAudit={trafficReroutes:0,relocations:0,taskRepairs:0,clockReplans:0,invalidPurchases:0};
function relocateCitizen(n,allowIndoor=false){const b=buildingAt(n),f=n.floor||0;if(b&&!allowIndoor)return false;const candidates=[];for(const radius of [.65,1.1,1.7,2.4,3.2,4.5,6])for(let k=0;k<16;k++){const a=(k+n.id%4*.25)*Math.PI/8,p={x:n.x+Math.cos(a)*radius,z:n.z+Math.sin(a)*radius};if(buildingAt(p)!==b||(!b&&onRoad(p.x,p.z))||blocked(p.x,p.z,n)||!freeOfActors(n,p.x,p.z,f,.66))continue;if(b&&b.floors[f]?.doors.some(d=>dist(d,p)<.65))continue;candidates.push(p);}if(!candidates.length)return false;const peers=crowdPeers(n,n.x,n.z,f,6.8);const p=candidates.find(q=>crowdWalkable(n,q,b,peers));if(!p)return false;releaseGates(n);n.path=[{...p,crowdDetour:true}];n.task=null;n.seated=n.lying=null;n.arrived=false;n.gridlock=n.stuck=n.idleFor=n.trafficWait=0;n.think=.3+n.id%9*.14;n.state='Восстанавливает маршрут';n.crowdWatch=null;n.crowdYieldUntil=speechClock+4;fixAudit.relocations++;return true;}
function recoverCitizen(n){const b=buildingAt(n);if(!b||n.liftRide)return false;const f=n.floor||0,fl=b.floors[f],candidates=[];if(!fl)return false;for(const p of n.path.slice(0,12)){if(p.kind)break;if(buildingAt(p)===b&&dist(n,p)>.55&&dist(n,p)<6)candidates.push(p);}for(let z=b.z-b.d/2+.8;z<b.z+b.d/2-.8;z+=.65)for(let x of [b.x,b.x-.65,b.x+.65])candidates.push({x,z});candidates.sort((a,c)=>dist(n,a)-dist(n,c));let attempts=0;for(const q of candidates){if(blocked(q.x,q.z,n,true)||!freeOfActors(n,q.x,q.z,f,.70)||fl.doors.some(d=>dist(d,q)<.65)||dist(n,q)<.55)continue;if(attempts++>=8)break;const path=indoorRoute(b,f,n,q);if(!path)continue;let length=0;for(let i=1;i<path.length;i++)length+=dist(path[i-1],path[i]);if(length>18)continue;releaseGates(n);n.path=path.slice();while(n.path.length&&dist(n,n.path[0])<=.065)n.path.shift();n.task=null;n.seated=null;n.lying=null;n.arrived=false;n.think=.1+(n.id%11)*.10;n.stuck=0;n.gridlock=0;n.yielding=false;n.state='Продолжает маршрут';n.crowdWatch=null;n.crowdResolveAt=0;crowdAudit.recoveries++;return true;}return false;}
function rescueLift(n,ride){const b=ride.b,f=ride.to,land=liftPoint(b,f),opts=[];for(let z=b.z-b.d/2+.55;z<b.z+b.d/2-.55;z+=.45)for(const dx of [0,-.55,.55])opts.push({x:b.x+dx,z});opts.sort((a,c)=>dist(a,land)-dist(c,land));for(const p of opts){if(blocked(p.x,p.z,{x:land.x,z:land.z,floor:f},true)||!freeOfActors(n,p.x,p.z,f,.65)||b.floors[f].doors.some(d=>dist(d,p)<.65)||!indoorRoute(b,f,land,p))continue;n.floor=f;n.x=p.x;n.z=p.z;n.liftRide=null;n.path=[];n.task=null;n.arrived=false;n.seated=null;n.lying=null;n.think=.2+(n.id%11)*.1;n.stuck=n.gridlock=0;releaseGates(n);updateCrowdCell(n);stabilityAudit.liftRescues++;return true;}return false;}
function leaveLift(n,ride){const b=ride.b,f=ride.to,land=liftPoint(b,f),next=n.path[0]||land;const candidates=[{x:land.x,z:land.z}];for(const r of [.55,.85,1.15])for(const a of [0,Math.PI/2,Math.PI,-Math.PI/2,Math.PI/4,-Math.PI/4,3*Math.PI/4,-3*Math.PI/4])candidates.push({x:land.x+r*Math.cos(a),z:land.z+r*Math.sin(a)});for(const p of candidates){if(!freeOfActors(n,p.x,p.z,f,.55)||blocked(p.x,p.z,{x:land.x,z:land.z,floor:f},true))continue;const floor=b.floors[f];let clear=true;for(let t=0;t<=1;t+=.1)if(floor.solids.some(o=>hitRect(land.x+(p.x-land.x)*t,land.z+(p.z-land.z)*t,o,.20))){clear=false;break;}if(!clear)continue;let lead=dist(p,land)<.05?[]:indoorRoute(b,f,p,next);if(!lead)continue;n.floor=f;n.x=p.x;n.z=p.z;n.liftRide=null;updateCrowdCell(n);if(lead.length){if(!next.kind)n.path.shift();n.path.unshift(...lead);}return true;}return false;}
// Only doors on the resident's current floor and path are opened. Hold and close safely.
function openPathDoors(n,p){const b=buildingAt(n)||buildingAt(p);if(!b)return false;let waiting=false;for(const d of b.floors[n.floor||0]?.doors||[]){if(dist(n,d)>1.05)continue;const axis=d.axis==='x'?'z':'x',other=axis==='x'?'z':'x';const da=n[axis]-d[axis],db=p[axis]-d[axis];if(da*db>0&&Math.abs(da)>.22)continue;if(Math.abs(n[other]-d[other])>d.width/2+.26)continue;const unit=listedDoors.get(d);if(unit&&!housingInside(unit,n.x,n.z)&&!cityLife?.housingAccess(unit,n))return true;if(d.entry&&buildingAt(n)!==b&&!businessEntry(b,n))return true;if(d.target===0){d.target=1;d.playerOpen=false;citizenAudit.doorUses++;}if(!d.playerOpen)d.hold=2.4;if(d.open<.93)waiting=true;}return waiting;}
function churchActivity(n,dt){
 const t=n.task,b=t.b,mode=t.mode,period=churchPeriod(minutes);
 if(!publicHours(b)&&!(n.priest&&businessPlan(b,n))){t.duration=n.activity;return;}
 if(!n.arrived){n.arrived=true;citizenAudit.completed++;n.activity=0;if(!n.priest){n.churchVisitEvent=t.churchEvent||day+':'+churchEventKey(minutes);recordLife(n,mode==='churchConcert'?'Пришёл на органный концерт':mode==='churchPrayer'?'Пришёл на молитву':'Посетил церковь');}}
 n.activity+=dt;
 if(t.point.seat){n.seated=t.point.seat;n.angle=n.seated.yaw;updateCrowdCell(n);}else n.angle=t.point.yaw||0;
 if(n.priest){const playing=mode==='churchOrgan'&&minutes>=720&&minutes<950&&publicHours(b);n.state=playing?'Играет на трубном органе':mode==='churchOrgan'?'Готовится к органному концерту':period==='prayer'||period==='service'?'Проводит богослужение':'Служит в церкви';if((period==='concert')!==(mode==='churchOrgan')){t.duration=n.activity;n.think=0;}if(minutes>=n.shiftStart&&n.activity>10&&n.lastPaid!==day){n.wallet+=320;n.lastPaid=day;n.daysWorked++;citizenAudit.shifts++;}n.food=clamp(n.food-dt*.018,0,100);n.energy=clamp(n.energy-dt*.018,0,100);}
 else {n.state=mode==='churchConcert'?(minutes>=720&&churchPriest?.task?.mode==='churchOrgan'&&churchPriest.arrived&&!churchPriest.path.length?'Слушает органную музыку':'Ожидает органный концерт'):mode==='churchPrayer'?'Молится':'Отдыхает в тишине';n.life.mood=clamp(n.life.mood+dt*.14,0,100);n.energy=clamp(n.energy+dt*.05,0,100);if(mode==='churchConcert'&&period!=='concert'||mode!=='churchConcert'&&t.churchEvent!==day+':'+churchEventKey(minutes)){t.duration=n.activity;n.think=0;}}
}
function centralRetailActivity(n){
 const task=n.task,b=task.b;if(!publicHours(b)){task.duration=n.activity;return;}
 n.state='Выбирает товары · '+b.name;
 if(n.activity>=2&&!task.retailPaid){task.retailPaid=true;const goods=b.retailItems.filter(g=>g[1]<=n.wallet);if(goods.length){const g=goods[(n.id+day)%goods.length];n.wallet-=g[1];b.revenue+=g[1];n.food=clamp(n.food+g[2],0,100);n.lastPurchase=g[0];recordLife(n,'Купил '+g[0]+' · '+b.name);n.state='Оплатил '+g[0];}}
}
function finishTask(n,dt){if(!n.task||dist(n,n.task.point)>.24||n.floor!==n.task.f){if(n.task){n.task=null;n.think=Math.min(n.think,.4);fixAudit.taskRepairs++;}n.arrived=false;n.seated=null;n.lying=null;return;}if(n.task.mode==='sleep'&&n.arrived&&!n.lying&&n.activity>12){n.task.duration=n.activity;return;}if(['coffee','mcdMeal'].includes(n.task.mode)&&n.task.point.diningSeat){n.seated=n.task.point.diningSeat;n.angle=n.seated.yaw;}if(n.task.mode==='work'&&n.task.point.seat){n.seated=n.task.point.seat;n.angle=n.seated.yaw;updateCrowdCell(n);}if(n.task.id?.startsWith('home:')&&!n.seated&&!n.lying){const p=n.task.point,m=p.fixture,tx=m?.x??p.faceX,tz=m?.z??p.faceZ;if(Number.isFinite(tx)&&Number.isFinite(tz)&&Math.hypot(tx-n.x,tz-n.z)>.08)n.angle=Math.atan2(tx-n.x,tz-n.z);}
 if(n.task.b?.church){churchActivity(n,dt);return;}
 n.activity+=dt;if(n.task.mode==='work'&&(n.task.b?.pharmacy||n.task.b?.shawarma))n.angle=0;if(!n.arrived){n.arrived=true;recordDialogueActivity(n);citizenAudit.completed++;speechAudit.activityKinds[n.task.mode]=(speechAudit.activityKinds[n.task.mode]||0)+1;if(n.task.id.startsWith('home:')){activityAudit.homeVisits++;const m=n.task.point.fixture;if(m){n.angle=Math.atan2(m.x-n.x,m.z-n.z);if(n.task.mode==='sleep'&&m.name==='Кровать'&&dist(m,n)<2.1){const side=n.homeSlot%2?.33:-.33;n.lying={x:m.x+m.fz*side,z:m.z-m.fx*side,yaw:m.yaw,fx:m.fx,fz:m.fz};activityAudit.bedPoses++;}else if(['rest','tv','readhome','phone','quiet','journal','checklist'].includes(n.task.mode)&&m.name==='Диван'&&dist(m,n)<1.5){const side=n.homeSlot%2?.39:-.39;n.seated={x:m.x+m.fz*side,z:m.z-m.fx*side,yaw:m.yaw,relax:true};n.angle=m.yaw;activityAudit.sofaPoses++;}else if(['rest','tv','readhome','phone','quiet','journal','checklist'].includes(n.task.mode)&&['Стул','Кресло'].includes(m.name)&&dist(m,n)<1.25&&!npcs.some(a=>a!==n&&a.floor===n.floor&&a.seated&&dist(a.seated,m)<.4)){n.seated={x:m.x,z:m.z,yaw:m.yaw,relax:true};n.angle=m.yaw;activityAudit.sofaPoses++;}}}if(['bench','buswait'].includes(n.task.mode)&&n.task.point.seat){n.seated=n.task.point.seat;n.angle=n.seated.yaw;streetAnimationAudit.seated++;}if(n.task.mode==='trash'){const b=n.task.point.bin;n.angle=Math.atan2(b.x-n.x,b.z-n.z);}if(n.task.mode==='spit')n.angle=n.task.point.yaw; }if(n.task.mode==='selectgoods'&&n.activity>=3&&!n.task.selected){n.task.selected=true;n.life.shoppingList=makeShoppingList(n,n.task.b);if(n.life.shoppingList.length){n.life.shopPhase='checkout';lifeAudit.baskets++;speak(n,'Выбрал продукты, теперь к кассе.',3.5);}else{n.life.shopPhase=null;n.life.shopId=null;n.shoppingIntent=null;n.life.nextShop=lifeNow()+40;groceryAudit.postponed++;}n.task.duration=Math.min(n.task.duration,n.activity+.6);}
 if(['eat','breakfast','tea','picnic','coffee'].includes(n.task.mode)&&!n.task.mealChecked&&n.activity>=1){n.task.mealChecked=true;let g;if(n.task.mode==='coffee'&&n.task.b?.type==='cafe'){if(n.wallet>=35){n.wallet-=35;n.task.mealPaid=true;n.waste=Math.min(4,(n.waste||0)+1);recordLife(n,'Выпил кофе в кафе');}}else if(n.task.id.startsWith('home:')||n.task.mode==='picnic'){const items=groceryCatalog.filter(g=>(n.groceries?.[g.id]||0)>0);g=n.task.mode==='tea'?(items.find(g=>g.id==='tea')||items.find(g=>g.id==='water')):(items.slice().sort((a,b)=>Math.abs(a.food-Math.max(12,90-n.food))-Math.abs(b.food-Math.max(12,90-n.food)))[0]);if(g){n.groceries[g.id]--;n.food=clamp(n.food+g.food,0,100);n.life.lastMeal=lifeNow();n.task.mealPaid=true;n.waste=Math.min(4,(n.waste||0)+1);lifeAudit.meals++;recordLife(n,'Использовал продукт: '+g.name);}else if(n.task.mode!=='mealprep'){n.life.nextShop=Math.min(n.life.nextShop,lifeNow());}}}
 if(n.task.mode==='centralRetail'){centralRetailActivity(n);return;}if(n.task.serviceKind&&n.task.mode!=='auroraVisit'){serviceActivity(n);return;}if(n.task.meeting){smartMeetingActivity(n);return;}if(n.task.mode==='auroraBrowse'){smartBrowseActivity(n);return;}if(n.task.mode==='auroraVisit'){smartAuroraActivity(n);return;}if(n.task.mode==='mcdOrder'||n.task.mode==='mcdMeal'||n.task.mode==='bankVisit'){const task=n.task;if(!publicHours(task.b)){task.duration=n.activity;return;}if(task.mode==='mcdOrder'){n.angle=0;n.state='Заказывает еду у кассы';if(n.activity>=2&&!task.served){task.served=true;const choices=citizenMenu.map((d,i)=>({d,i})).filter(v=>v.d.price<=n.wallet);const entry=choices[(n.id+(n.homeCycle||0))%choices.length];if(entry){n.wallet-=entry.d.price;n.mcdPending={dish:entry.i,until:lifeNow()+120};n.nextMcd=lifeNow()+230+n.id%95;venueAudit.orders++;speak(n,'Заказал '+entry.d.name+', теперь к столику.',4);recordLife(n,'Заказ в McDonald’s: '+entry.d.name);}else n.nextMcd=lifeNow()+70;}return;}
 if(task.mode==='mcdMeal'){n.state='Ест в McDonald’s';if(n.activity>=2&&!task.served){task.served=true;if(n.mcdPending){const dish=citizenMenu[n.mcdPending.dish]||citizenMenu[0];n.food=clamp(n.food+dish.food,0,100);n.life.lastMeal=lifeNow();n.waste=Math.min(4,(n.waste||0)+1);n.mcdPending=null;venueAudit.meals++;recordLife(n,'Поел в McDonald’s');}}n.energy=clamp(n.energy+dt*.15,0,100);n.social=clamp(n.social+dt*.20,0,100);return;}
 n.angle=task.point.service>=4?(task.point.service===4?-Math.PI/2:Math.PI/2):0;n.state=task.point.service>=4?'Пользуется банкоматом':'Обслуживается в банке';if(n.activity>=3&&!task.served){task.served=true;n.npcBank=n.npcBank||0;let amount=0;if(n.npcBank>=50&&(n.wallet<150||n.food<38&&n.wallet<240)){amount=Math.min(n.npcBank,100);n.npcBank-=amount;n.wallet+=amount;venueAudit.withdrawals++;recordLife(n,'Снял ₴'+amount+' в ПриватБанке');speak(n,'Снял деньги со счёта.',3);}else if(n.wallet>=240){amount=Math.min(150,Math.floor(n.wallet-150));n.wallet-=amount;n.npcBank+=amount;venueAudit.deposits++;recordLife(n,'Пополнение счёта: ₴'+amount);speak(n,'Пополнил банковский счёт.',3);}else{venueAudit.consultations++;recordLife(n,'Посетил ПриватБанк');}n.nextBank=lifeNow()+420+n.id%240;venueAudit.bankVisits++;}return;}
 if(n.task.mode==='unpack'&&n.activity>=3&&!n.task.auroraUnpacked){n.task.auroraUnpacked=true;const B=brainOf(n);const snack=auroraGoods.find(g=>g.food&&(B.items[g.name]||0)>0&&n.food<85);if(snack){B.items[snack.name]--;n.food=clamp(n.food+snack.food,0,100);recordLife(n,'Использовал покупку из Авроры: '+snack.name);}}if(n.task.shelter){n.state='Пережидает дождь под навесом';n.energy=clamp(n.energy+dt*.22,0,100);if(weather.rain<.12)n.task.duration=n.activity;return;}if(n.task.mode==='trash'&&n.activity>=1.65&&!n.task.binDone){n.task.binDone=true;n.waste=Math.max(0,(n.waste||0)-1);streetAnimationAudit.trash++;}if(n.task.mode==='spit'&&n.activity>=1.05&&!n.task.spitDone){n.task.spitDone=true;const p=n.task.point.mark;if(p)addStreetMark(p.x,p.z);streetAnimationAudit.spit++;}const extra=extraActivities[n.task.mode];if(extra){n.state=n.idleGesture?.kind==='phone'?'Смотрит в телефон':n.task.mode==='trash'&&n.task.binDone?'Выбрасывает мусор в урну':n.task.mode==='spit'&&n.task.spitDone?'Отошёл после плевка':extra[0];for(const [i,k] of ['food','energy','social','hygiene'].entries())n[k]=clamp(n[k]+dt*(k==='food'&&extra[i+3]>0&&!n.task.mealPaid?0:extra[i+3]),0,100);return;}switch(n.task.mode){case 'sleep':n.state=n.lying?'Спит в кровати':'Отдыхает в спальне';n.energy=clamp(n.energy+dt*.85,0,100);break;case 'wash':n.state='Умывается дома';n.hygiene=clamp(n.hygiene+dt*1.1,0,100);break;case 'eat':if(n.task.id==='lunch'&&!n.task.mealChecked&&n.activity>=1){n.task.mealChecked=true;if(n.wallet>=65){n.wallet-=65;n.task.mealPaid=true;n.food=clamp(n.food+38,0,100);lifeAudit.meals++;}}n.state=n.task.mealPaid?'Готовит и ест дома':'Проверяет запасы еды';if(n.task.mealPaid)n.food=clamp(n.food+dt*.22,0,100);break;case 'work':n.state=n.seated?(n.work.building.civic?n.workAction:'Работает за компьютером'):(minutes+n.offset)%1440<n.shiftStart?'Готовится к рабочей смене':n.workAction;n.food=clamp(n.food-dt*.035,0,100);n.energy=clamp(n.energy-dt*.025,0,100);n.social=clamp(n.social+dt*.025,0,100);if((minutes+n.offset)%1440>=n.shiftStart&&n.activity>18&&n.lastPaid!==day){n.wallet+=280+n.id%5*30;n.lastPaid=day;n.daysWorked++;citizenAudit.shifts++;}break;case 'tidy':n.state='Занимается домашними делами';n.hygiene=clamp(n.hygiene+dt*.07,0,100);break;case 'dress':n.state='Собирается и переодевается';break;case 'shop':n.state=n.task.purchased?'Забирает покупки':'Выбирает продукты';if(n.activity>=3&&!n.task.purchaseAttempted){n.task.purchaseAttempted=true;n.task.purchased=npcBuy(n,n.task.b);if(n.task.purchased){groceryAudit.fulfilled++;n.shoppingIntent=null;}else{groceryAudit.postponed++;n.shoppingIntent=null;n.life.shopPhase=null;n.life.shopId=null;n.life.shoppingList=[];n.life.nextShop=lifeNow()+45;speak(n,'Покупку пока отложу.',3);}}break;case 'park':n.state='Отдыхает в парке';n.social=clamp(n.social+dt*.55,0,100);n.energy=clamp(n.energy+dt*.12,0,100);break;default:n.state=n.seated?'Отдыхает на диване':'Отдыхает дома';n.energy=clamp(n.energy+dt*.35,0,100);n.social=clamp(n.social+dt*.07,0,100);}}
const publicAudit={recovered:0,habitStarts:0,habitEnds:0};
const streetGestures={
 laces:{duration:4.65,state:'Завязывает шнурки'},
 spit:{duration:2.25,state:'Сплёвывает на асфальт'}
};
const smallGestures={hair:1.65,nose:1.35,collar:1.65,yawn:2.25,phone:9};
function spitTarget(n,facing=n.angle){
 for(const offset of [0,.65,-.65,1.25,-1.25,1.85,-1.85,2.5,-2.5,Math.PI]){
  const yaw=facing+offset;
  for(const reach of [.68,.97,1.24,1.48]){
   const mark={x:n.x+Math.sin(yaw)*reach,z:n.z+Math.cos(yaw)*reach};
   if(onRoad(mark.x,mark.z)&&!crosswalkAt(mark.x,mark.z,1.15)&&!buildingAt(mark)&&
      freeOfActors(n,mark.x,mark.z,0,.8))return {yaw,mark};
  }
 }
 return null;
}
function canPauseForStreetHabit(n){
 return !(n.floor||buildingAt(n)||onRoad(n.x,n.z)||n.liftRide||n.stairActive||n.seated||n.trafficWait||
  n.conversation||activeTalk?.n===n||n.life.returnHome||n.mcdPending?.collected||n.path[0]?.kind||n.path[0]?.crowdDetour||n.streetYieldUntil>speechClock||
  trafficCrossingFor(n,1.2)||doors.some(d=>d.entry&&dist(d,n)<2));
}
function openLaceSpot(n,yaw){
 const ahead={x:n.x+Math.sin(yaw)*.57,z:n.z+Math.cos(yaw)*.57};
 return !onRoad(ahead.x,ahead.z)&&!buildingAt(ahead)&&!blocked(ahead.x,ahead.z,n);
}
function beginStreetHabit(n,kind,yaw){
 if(!canPauseForStreetHabit(n)||!freeOfActors(n,n.x,n.z,0,1.12))return false;
 const mark=kind==='spit'?spitTarget(n,yaw):null;
 if(kind==='spit'&&!mark||kind==='laces'&&!openLaceSpot(n,yaw))return false;
 n.angle=mark?.yaw??yaw;
 n.streetGesture={kind,t:0,mark:mark?.mark,done:false};
 n.nextHabit=speechClock+44+n.id%27;
 n.state=streetGestures[kind].state;n.walkVelocity=0;
 publicAudit.habitStarts++;
 return true;
}
function streetHabitSpot(n,kind){
 const first=n.path[0],heading=Math.atan2(first.x-n.x,first.z-n.z),people=crowdPeers(n,n.x,n.z,0,4.6);
 // Take a short step out of the flow. Both legs of the small diversion have to be walkable.
 for(const radius of (kind==='spit'?[.85,1.45,2.1,2.8,3.35]:[.72,1.08,1.48])){
  for(const off of [1.06,-1.06,1.55,-1.55,.62,-.62,2.18,-2.18]){
   const yaw=heading+off,q={x:n.x+Math.sin(yaw)*radius,z:n.z+Math.cos(yaw)*radius};
   if(!cityBounds(q.x,q.z)||onRoad(q.x,q.z)||buildingAt(q)||crosswalkAt(q.x,q.z,1.25)||
      doors.some(d=>d.entry&&dist(d,q)<2)||blocked(q.x,q.z,n)||!freeOfActors(n,q.x,q.z,0,1.12))continue;
   const facing=kind==='spit'?spitTarget({...q,angle:yaw,id:n.id}):openLaceSpot(q,heading);
   if(!facing||!crowdWalkable(n,q,null,people)||reconnectCrowdRoute(n,q,null)===null)continue;
   return {...q,streetDetour:true,habitStop:kind,habitYaw:facing.yaw??heading};
  }
 }
 return null;
}
function streetHabit(n,dt){
 const a=n.streetGesture;
 if(a){
  if(!canPauseForStreetHabit(n)||!freeOfActors(n,n.x,n.z,0,.78)){
   n.streetGesture=null;pedestrianAudit.habitCancelled++;return false;
  }
  a.t+=dt;
  if(a.kind==='spit'&&a.t>=1.38&&!a.done){
   a.done=true;addStreetMark(a.mark.x,a.mark.z);streetAnimationAudit.spit++;
  }
  if(a.t>=streetGestures[a.kind].duration){
   n.streetGesture=null;publicAudit.habitEnds++;return false;
  }
  n.state=streetGestures[a.kind].state;n.walkVelocity=0;return true;
 }
 if(!n.path.length||n.path[0].streetDetour||n.idleGesture||speechClock<(n.nextHabit||0)||!canPauseForStreetHabit(n))return false;
 n.nextHabit=speechClock+8+n.id%8;
 if(!freeOfActors(n,n.x,n.z,0,1.0))return false;
 const wantsSpit=(n.id+Math.floor(speechClock/26))%3!==1;
 const kind=wantsSpit?'spit':'laces';
 const point=streetHabitSpot(n,kind);
 if(point){n.path.unshift(point);return false;}
 if(wantsSpit&&beginStreetHabit(n,'spit',n.angle))return true;
 return beginStreetHabit(n,'laces',n.angle);
}
function canWalkWithPhone(n){
 const next=n.path[0];
 if(!next||next.kind||next.streetDetour||next.crowdDetour||n.floor||n.seated||n.trafficWait||
    n.life.returnHome||n.mcdPending?.collected||buildingAt(n)||onRoad(n.x,n.z)||
    trafficCrossingFor(n,.85)||onRoad(next.x,next.z))return false;
 const distance=dist(n,next);
 for(const lead of [.55,1.10,1.65]){
  if(lead>=distance)break;
  const t=lead/distance;
  if(onRoad(n.x+(next.x-n.x)*t,n.z+(next.z-n.z)*t))return false;
 }
 return true;
}
function citizenFidget(n,dt){
 const a=n.idleGesture;
 const interrupted=n.lying||n.liftRide||n.stairWalk||n.stairActive||n.streetGesture||
  n.crossingExit||n.conversation||activeTalk?.n===n||n.waveUntil>speechClock||n.socialGesture?.until>speechClock;
 const canPhone=n.seated?.relax&&n.arrived&&!n.path.length&&['bench','buswait','rest','quiet'].includes(n.task?.mode);
 if(a){
  a.t+=dt;
  if(a.kind==='phone'&&a.walking&&(interrupted||!canWalkWithPhone(n))){
   a.puttingAway=true;a.duration=Math.min(a.duration,a.t+.28);
  }
  if(a.t>=a.duration||interrupted&&!a.puttingAway||a.kind==='phone'&&!a.walking&&!canPhone)n.idleGesture=null;
  return;
 }
 if(interrupted)return;
 const phoneDue=canPhone&&n.id%4!==1&&n.phoneTask!==n.task&&n.activity>2+n.id%6;
 const walkPhoneDue=!canPhone&&speechClock>=(n.nextWalkPhone??4+n.id%17);
 if(walkPhoneDue)n.nextWalkPhone=speechClock+8+n.id%5;
 const walking=walkPhoneDue&&canWalkWithPhone(n);
 if(!phoneDue&&!walking&&speechClock<(n.nextFidget??2+n.id%31))return;
 n.nextFidget=speechClock+(!n.path.length||n.trafficWait?4+(n.id*7+Math.floor(speechClock))%9:12+(n.id*7+Math.floor(speechClock))%26);
 if(!n.floor&&onRoad(n.x,n.z))return;
 if(n.trafficWait&&n.id%3===0&&n.idleGesture?.kind==='phone')return;
 const choice=(n.id*7+Math.floor(speechClock/5))%6;
 const kind=phoneDue||walking?'phone':n.energy<64&&choice===3?'yawn':['hair','nose','collar','hair','collar','nose'][choice];
 if(phoneDue)n.phoneTask=n.task;
 if(walking)n.nextWalkPhone=speechClock+27+n.id%23;
 const leftHand=n.id%3===0||n.life.returnHome||n.mcdPending?.collected;
 n.idleGesture={kind,t:0,duration:smallGestures[kind]+(kind==='phone'?n.id%8:0),side:leftHand?-1:1,walking};
}
let citizenCursor=0,planCredit=2;let businessTick=0;
function setBusinessPhase(b,phase,actor=null){const h=b.business;if(h.phase===phase)return false;const was=h.lights;h.phase=phase;h.lights=phase!=='closed';if(phase==='open'||phase==='staff'){if(phase==='staff'||!was){businessAudit.opened++;businessAudit[actor?'staffOpened':'automaticOpened']++;if(actor){h.lastEmployee=actor;speak(actor,'Открываю «'+b.name+'», включаю свет.',4);}}}if(phase==='closed'){businessAudit.closed++;businessAudit[actor?'staffClosed':'automaticClosed']++;if(actor){speak(actor,'Свет выключен, здание закрыто до '+fmtNpcTime(h.open)+'.',4);}for(const d of b.floors[0].doors.filter(d=>d.entry)){d.target=0;d.hold=0;}h.closingKeeper=null;h.lastEmployee=null;}return was!==h.lights;}

// Build 205: route ownership is shared by all subsystems that can interrupt a resident.
const npcConflictAudit={deferredBusiness:0,deferredMeeting:0,meetingCancelled:0,protectedEvacuation:0,expiredTickets:0,duplicateTicksPrevented:0};
function npcTransitLocked(n){
 return !!(n.crossingFlow||n.crossingExit||n.exitYield||n.pedestrianRescue||n.trafficWait||n.liftRide||n.stairWalk||n.stairActive||
  (!(n.floor||0)&&onRoad(n.x,n.z))||
  n.path?.some(p=>p.kind==='gateEnd'&&gateOwners.get(p.gate)===n));
}
function npcLeavingBuilding(n,b){
 if(!n.path?.length)return false;
 const gate=n.path.find(p=>p.gate===b&&(p.kind==='gateStart'||p.kind==='gateEnd'));
 if(gate)return gate.direction==='out';
 // The destination is outside: retain a valid collision-checked evacuation/recovery route.
 const last=n.path[n.path.length-1];
 return !last.kind&&buildingAt(last)!==b&&(!n.task||n.task.b!==b);
}
function npcApplyDeferredMeeting(n){
 if(n.deferredMeetingCancel==null||npcTransitLocked(n))return;
 const id=n.deferredMeetingCancel;n.deferredMeetingCancel=null;
 if(n.task?.meeting!==id)return;
 if(n.arrived){n.task.duration=n.activity;return;}
 releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.think=.4+n.id%5*.2;npcConflictAudit.meetingCancelled++;
}
function npcTicketLive(n,b,kind){
 const t=n.serviceTicket;return !!(t&&t.b===b&&t.kind===kind&&t.until>speechClock);
}

function clearBusinessTask(n){if(npcTransitLocked(n)){npcConflictAudit.deferredBusiness++;return false;}if(n.task?.b?.aurora){brainOf(n).auroraBasket=null;n.auroraPlan=null;}n.serviceTicket=null;if(n.task?.mode==='work'&&n.arrived&&n.activity>18&&minutes>=n.shiftEnd){const b=brainOf(n);smartAgenda(n);if(!b.done.work)smartLearn(n,n.task,true);}if(n.conversation)endConversation(n.conversation);if(activeTalk?.n===n)closeCitizenTalk();releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.seated=n.lying=null;n.activity=0;n.think=0;n.chat=0;n.gridlock=n.stuck=0;n.shoppingIntent=null;n.life.shopPhase=null;n.life.shopId=null;n.life.follow=null;return true;}
function updateBusinesses(dt=0,force=false){businessTick+=dt;if(!force&&businessTick<.45)return;businessTick=0;let dirty=false;const occupants=new Map();for(const n of npcs){if(n.task?.b?.business&&['work','workbreak'].includes(n.task.mode)&&minutes>=n.shiftEnd&&!n.liftRide&&!n.stairWalk&&!n.path.some(q=>q.kind==='gateEnd'&&gateOwners.get(q.gate)===n))clearBusinessTask(n);const b=buildingAt(n);if(!b?.business)continue;let a=occupants.get(b);if(!a)occupants.set(b,a=[]);a.push(n);}for(const b of businessBuildings){const h=b.business,inside=occupants.get(b)||[],inHours=minutes>=h.open&&minutes<h.close,prep=minutes>=h.open-15&&minutes<h.open;if(trafficReady&&b.mcd)inside.push(...trafficVisitors.filter(n=>buildingAt(n)===b));const employees=inside.filter(n=>n.work.building===b);if(employees.length)h.lastEmployee=employees[employees.length-1];
 if(inHours){if(h.phase!=='open'){const actor=h.keeper&&dist(h.keeper,{x:b.x,z:b.entryZ})<3.5?h.keeper:employees[0]||null;dirty=setBusinessPhase(b,'open',actor)||dirty;h.closingKeeper=null;}continue;}
 if(prep&&h.phase!=='closing'){const keeper=h.keeper;if(h.phase==='closed'&&keeper&&dist(keeper,{x:b.x,z:b.entryZ})<2.6){dirty=setBusinessPhase(b,'staff',keeper)||dirty;}if(h.phase==='staff')continue;}
 if(h.phase==='open'||h.phase==='staff'){h.phase='closing';h.closingKeeper=employees.find(n=>n.keyholder&&!n.liftRide&&!n.stairActive&&dist(n,{x:b.x,z:b.entryZ})>2.0)||employees.find(n=>!n.liftRide&&!n.stairActive&&dist(n,{x:b.x,z:b.entryZ})>2.0)||null;if(h.closingKeeper)speak(h.closingKeeper,'Рабочий день окончен. Закрываем здание.',4);}
 if(h.phase==='closing'||inside.length&&!prep){h.phase='closing';for(const n of inside){if(n.car||n.liftRide||n.stairWalk)continue;if(npcLeavingBuilding(n,b)){npcConflictAudit.protectedEvacuation++;continue;}if(n.task?.b===b||!n.task||n.path.some(p=>p.gate===b&&p.direction==='in')){if(n.task||n.path.length){if(clearBusinessTask(n))businessAudit.evacuations++;}}}if(!inside.length){const actor=h.lastEmployee&&dist(h.lastEmployee,{x:b.x,z:b.entryZ})<12?h.lastEmployee:null;dirty=setBusinessPhase(b,'closed',actor)||dirty;}}
 // Cancel inbound journeys before they can open a locked door; allow morning staff to commute.
 for(const n of npcs){if(n.task?.b!==b||buildingAt(n)===b||n.liftRide||n.stairWalk||businessPlan(b,n))continue;if(clearBusinessTask(n))businessAudit.evacuations++;}
 if(h.phase==='closed'){for(const d of b.floors[0].doors.filter(d=>d.entry)){if(d.hold<=0||buildingAt(player)!==b){d.target=0;d.hold=0;}}}
 }if(dirty)refreshBusinessLighting();if(force)syncUniforms();}
let churchDispatchClock=0;
function dispatchChurch(dt){
 churchDispatchClock+=dt;if(churchDispatchClock<4)return;churchDispatchClock=0;
 if(!churchVenue||!publicHours(churchVenue)||!churchPriest)return;
 const event=churchEventKey(minutes),active=npcs.filter(n=>n.task?.b===churchVenue&&!n.priest).length,goal=event==='concert'?14:event==='visit'?4:9;
 if(!npcTransitLocked(churchPriest)&&activeTalk?.n!==churchPriest&&churchPriest.task?.b!==churchVenue&&!churchPriest.liftRide&&!churchPriest.stairWalk&&!churchPriest.path.length&&!churchPriest.conversation){churchPriest.think=0;if(churchPriest.task&&churchPriest.arrived)churchPriest.task.duration=churchPriest.activity;}
 if(active>=goal||gateTrips(churchVenue,'in',null).length>=3)return;
 const candidates=npcs.filter(n=>!npcTransitLocked(n)&&activeTalk?.n!==n&&!n.priest&&n.flexible&&n.task?.b!==churchVenue&&!n.path.length&&!n.liftRide&&!n.stairWalk&&!n.conversation&&!n.shoppingIntent&&!n.life.returnHome&&n.energy>=30&&n.food>=30&&n.hygiene>=25&&n.churchVisitEvent!==day+':'+event&&!(n.life.failed[event==='concert'?'churchConcert':event==='visit'?'churchVisit':'churchPrayer']>speechClock)&&!['eat','wash','sleep'].includes(n.task?.mode)).sort((a,b)=>dist(a,churchVenue)-dist(b,churchVenue));
 for(const n of candidates.slice(0,1)){n.churchInvitation=day+':'+event;if(n.task&&n.arrived)n.task.duration=n.activity;n.think=0;}
}
let crowdRepathBudget=0;
function replanCrowdTask(n){
 if(crowdRepathBudget<=0||n.repathAt>speechClock||!n.path.length||n.path[0].kind||n.path[0].crowdDetour||n.path.some(q=>q.kind==='gateEnd'&&gateOwners.get(q.gate)===n))return false;
 const b=buildingAt(n),f=n.floor||0;
 if(npcTransitLocked(n)||!locomotionOrdinary(n.path[0]))return false;
 crowdRepathBudget--;crowdRepairCredit=Math.max(0,crowdRepairCredit-1);n.repathAt=speechClock+4+n.id%5*.15;
 const candidates=[];
 for(let i=0;i<Math.min(n.path.length,18);i++){
  const p=n.path[i];if(!locomotionOrdinary(p)||buildingAt(p)!==b||!b&&onRoad(p.x,p.z))break;
  const d=dist(n,p);if(d>(b?12:7))break;if(d>=1.15&&freeOfActors(n,p.x,p.z,f,.58))candidates.push({i,p,d});
 }
 // Rejoin beyond the blocked corner without skipping lifts, stairs or door gates.
 candidates.sort((a,b)=>Math.abs(a.d-3.4)-Math.abs(b.d-3.4));
 for(const {i,p} of candidates.slice(0,3)){
  const route=b?adaptiveFloorPath(b,f,n,p):locomotionOutdoorPath(n,p);if(!route?.length)continue;
  const first=route[0];if(dist(first,n.path[0])<.12&&route.length===1)continue;
  n.path=[...route.slice(0,-1),p,...n.path.slice(i+1)];if(!b)locomotionAudit.outdoorReplans++;n.crowdWatch=null;n.stuck=n.gridlock=0;n.crowdResolveAt=0;n.state='Обходит затор';crowdAudit.reroutes++;return true;
 }
 return false;
}
let crowdRepairCredit=1;
function npcUpdate(dt){shortcutBudget=simulationMs>12?8:18;crowdRepairCredit=Math.min(2,crowdRepairCredit+dt*(fastMode?2:4));crowdRepathBudget=Math.floor(crowdRepairCredit);restockMarket();updateBusinesses(dt);dispatchChurch(dt);syncUniforms();restockGroceries();rebuildCrowd();locomotionSampleAll(dt);socialUpdate(dt);smartMeetingTick();planCredit=Math.min(5,planCredit+dt*(fastMode?27:42));planningBudget=Math.min(3,Math.floor(planCredit));const start=citizenCursor;citizenCursor=(citizenCursor+13)%npcs.length;for(let i=0;i<npcs.length;i++){const n=npcs[(start+i)%npcs.length];citizenFidget(n,dt);
if(activeTalk?.n===n)n.streetGesture=null;
if(stablePedestrianTick(n,dt))continue;
npcApplyDeferredMeeting(n);
if(holdCitizenForTalk(n)||waitForCrowdPass(n)){n.walkVelocity=0;continue;}if(n.flexible&&n.job!=='самозанятый'&&n.lastPaid!==day&&minutes>=480+(n.id%120)){n.wallet=Math.min(1e7,n.wallet+180+n.id%5*15);n.lastPaid=day;}if(n.gateCooldown)n.gateCooldown.left=Math.max(0,n.gateCooldown.left-dt);const held=n.path.find(q=>q.kind==='gateEnd'&&gateOwners.get(q.gate)===n);if(held){n.gateHeld=(n.gateHeld||0)+dt;if(n.gateHeld>14){stabilityAudit.gateExpirations++;retreatGate(n,held.gate);continue;}}n.greetCooldown=Math.max(0,(n.greetCooldown||0)-dt);n.food=clamp(n.food-dt*.024,0,100);n.energy=clamp(n.energy-dt*.015,0,100);n.social=clamp(n.social-dt*.018,0,100);n.hygiene=clamp(n.hygiene-dt*.014,0,100);n.life.clean=clamp(n.life.clean-dt*.012,0,100);n.life.mood=clamp(n.life.mood+dt*((n.food+n.energy+n.social+n.hygiene)/400-.65)*.20,0,100);n.chat=Math.max(0,n.chat-dt);if(n.stairWalk){if(n.conversation)endConversation(n.conversation);updateStairCitizen(n,dt);continue;}if(n.liftRide){n.liftRide.left-=dt;if(n.liftRide.left<=0){const ride=n.liftRide;if(leaveLift(n,ride)){n.state='Вышел из лифта';citizenAudit.liftTrips++;}else{ride.left=.35;ride.waited=(ride.waited||0)+.35;crowdAudit.liftWaits++;if(ride.waited>10)rescueLift(n,ride);}}continue;}const businessHere=buildingAt(n),h=businessHere?.business;if(h?.phase==='closing'&&h.closingKeeper===n&&npcs.some(o=>o!==n&&buildingAt(o)===businessHere)){n.state='Проверяет здание перед закрытием';n.think=0;continue;}if(!n.trafficWait){smartReview(n);reconsiderLeisure(n);}if(streetHabit(n,dt))continue;
 const idle=!n.path.length&&(!n.task||!n.arrived||n.task.mode==='sleep'&&!n.lying||n.task.mode==='work'&&buildingAt(n)!==n.work.building);n.idleFor=idle?(n.idleFor||0)+dt:0;
 if(n.idleFor>18+(n.id%9)){const old=n.task?.mode;if(old)n.life.failed[old]=speechClock+25;n.life.follow=null;n.shoppingIntent=null;n.life.shopPhase=null;n.life.shopId=null;n.life.returnHome=false;if(recoverCitizen(n)||relocateCitizen(n,blocked(n.x,n.z,n))){n.idleFor=0;publicAudit.recovered++;continue;}n.task=null;n.arrived=false;n.seated=null;n.lying=null;n.think=0;n.idleFor=0;}
 if(n.task?.mode==='bench'&&n.arrived&&weather.rain>.28)n.task.duration=n.activity;n.think-=dt;if(!n.path.length&&n.yielding){n.yielding=false;n.think=.65+(n.id%7)*.15;}if(!n.path.length&&n.task&&!n.arrived&&n.floor===n.task.f&&dist(n,n.task.point)<=.24){finishTask(n,dt);continue;}if(!n.path.length&&n.think<=0&&planningBudget>0&&!(n.arrived&&n.task&&Number.isFinite(n.task.duration)&&n.activity<n.task.duration&&n.energy>=18&&n.hygiene>=24&&n.food>=26)){planningBudget--;planCredit=Math.max(0,planCredit-1);stabilityAudit.planningTicks++;choose(n);n.think=n.path.length||n.task?Math.max(n.think,2.5+(n.id%23)*.14):Math.max(.35,Math.min(n.think,1.3+(n.id%5)*.15));}locomotionShortcut(n);const p=n.path[0];if(!p){clearCrossingWait(n);n.walkVelocity=0;n.crowdPass=null;n.crowdWatch=null;n.crowdWaitAge=0;finishTask(n,dt);if(n.arrived){n.gridlock=0;if(n.activity>=n.task?.duration)n.think=Math.min(n.think,.12);}continue;}if(n.seated){n.seated=null;updateCrowdCell(n);n.standWait=.72;}if(n.standWait>0){n.standWait-=dt;continue;}let dx=p.x-n.x,dz=p.z-n.z,l=Math.hypot(dx,dz);
 const destination=n.path.length===1&&!p.kind&&!p.crowdDetour&&!p.streetDetour&&!p.parkingDetour;
 const arrivalRadius=destination?.19:.065;
 if(l<arrivalRadius){if(p.kind==='gateStart'){if(!gateAcquire(n,p)){n.gateWait=(n.gateWait||0)+dt;n.state='Ожидает очереди у входа';gateAudit.waiting++;if(n.gateWait>4&&gateOwners.get(p.gate)!==n)resolveCrowdJam(n,p);if(n.gateWait>22)retreatGate(n,p.gate);continue;}}if(p.kind==='gateEnd'){releaseGates(n);n.gateWait=0;gateAudit[p.direction==='in'?'entered':'exited']++;}if(p.kind==='stairs'){const st=p.b.stair,end=stairLanding(p.b,p.to,true);if((player.stairActive&&buildingAt(player)===p.b)||npcs.some(o=>o!==n&&o.stairWalk?.b===p.b)||!freeOfActors(n,end.x,end.z,p.to,.55)){n.state='Ожидает свободную лестницу';n.stairWait=(n.stairWait||0)+dt;if(n.stairWait>32){n.stairWait=0;n.path=[];n.task=null;n.arrived=false;n.think=1+n.id%5*.3;}continue;}n.stairWait=0;n.path.shift();n.stairWalk=p;n.stairActive=true;n.x=p.x;n.z=p.z;continue;}n.path.shift();if(p.habitStop&&beginStreetHabit(n,p.habitStop,p.habitYaw))continue;if(p.yieldPocket){beginCrowdPocketWait(n);continue;}if(p.kind==='lift'){clearCrossingWait(n);n.liftRide={...p,left:1.8+Math.abs(p.to-n.floor)*.65};updateCrowdCell(n);n.state='Едет в лифте · этаж '+(p.to+1);}continue;}if(waitAtCrossing(n,p,dt)){
  if(!n.trafficWaitPoint.node&&n.trafficWaitPoint.reason==='vehicle'&&n.trafficWait>70+n.id%5){
   releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.think=1+n.id%9*.35;
   clearCrossingWait(n);fixAudit.trafficReroutes++;
  }
  continue;
 }
 const heading=Math.atan2(dx,dz);if(openPathDoors(n,p)){n.walkVelocity=0;n.state='Открывает дверь';n.gridlock=(n.gridlock||0)+dt;if(n.gridlock>8){const gate=n.path.find(q=>q.kind==='gateEnd'&&dist(n,{x:q.gate.x,z:q.gate.entryZ})<3.6);if(gate)retreatGate(n,gate.gate);else recoverCitizen(n);}continue;}const turn=Number.isFinite(n.crowdHeading)?Math.abs(Math.atan2(Math.sin(heading-n.crowdHeading),Math.cos(heading-n.crowdHeading))):0;const usingPhone=n.idleGesture?.kind==='phone'&&n.idleGesture.walking&&!n.idleGesture.puttingAway;const pace=(usingPhone?.84:1)*(weather.rain>.15&&!buildingAt(n)&&!underCanopy(n.x,n.z)?1+.22*weather.rain:1)*(1+.065*Math.sin(speechClock*1.25+n.id*.71))*(1-.16*Math.min(1,turn/1.3));const nextWaypoint=n.path[1],approachingStop=!!p.kind||!nextWaypoint||!!nextWaypoint.kind||p.yieldPocket||p.habitStop;const desired=Math.min(n.speed*pace,approachingStop?Math.max(.24,Math.sqrt(2.6*Math.max(0,l-.05))):n.speed*pace);n.walkVelocity=(n.walkVelocity||0)+(desired-(n.walkVelocity||0))*(1-Math.exp(-dt*5));const step=Math.min(l,dt*n.walkVelocity),next={x:n.x+dx/l*step,z:n.z+dz/l*step};if(steerAroundParking(n,step,p))continue;if(trafficPedWait(n,next)){n.walkVelocity=0;continue;}const before=onRoad(n.x,n.z);const previousDistance=l;const traveled=crowdStep(n,dx/l*step,dz/l*step,p,dt);const remaining=dist(n,p),progressed=previousDistance-remaining;
 if(!before&&onRoad(n.x,n.z))citizenAudit.crossings++;
 n.phase+=traveled*5;
 n.state=p.habitStop?'Отходит к краю тротуара':usingPhone?'Идёт и смотрит в телефон':p.streetDetour?'Уступает дорогу':onRoad(n.x,n.z)?'Переходит по зебре':n.task?.state||'Идёт';
 n.crowdWaitAge=progressed/dt>.25?Math.max(0,(n.crowdWaitAge||0)-dt*1.3):Math.min(12,(n.crowdWaitAge||0)+dt);
 if(n.crowdWatch?.point!==p)n.crowdWatch={point:p,best:previousDistance,age:0};
 const watch=n.crowdWatch;
 watch.age+=dt;
 if(remaining<watch.best-.14){watch.best=remaining;watch.age=0;}
 n.stuck=watch.age;n.gridlock=0;
 if(watch.age>1.65&&!p.kind&&replanCrowdTask(n))continue;
 if(watch.age>2.3&&resolveCrowdJam(n,p))continue;
 if(watch.age<6.5||onRoad(n.x,n.z))continue;
 const gate=n.path.find(q=>q.kind==='gateEnd'&&dist(n,{x:q.gate.x,z:q.gate.entryZ})<3.6);
 if(gate){retreatGate(n,gate.gate);continue;}
 if(n.task?.point&&watch.age<11&&locomotionRetryGoal(n))continue;
 if(n.task?.point){
  n.badCrowdPoint={x:n.task.point.x,z:n.task.point.z,until:speechClock+30};
  if(n.task.mode)n.life.failed[n.task.mode]=speechClock+12;
 }
 if(recoverCitizen(n))continue;
 if(relocateCitizen(n,false)){pedestrianAudit.escapeMoves++;continue;}
 smartLearn(n,n.task,false);releaseGates(n);n.path=[];n.arrived=false;
 n.think=1.2+(n.id%23)*.19;n.stuck=0;n.changeStation=true;n.task=null;n.seated=null;
 n.yielding=false;n.state='Ищет свободный маршрут';crowdAudit.reroutes++;
 }}
// Persistent city traffic: directed lane graph, arc-length curves, signals and non-resident drivers.
const trafficAudit={turns:0,straight:0,redStops:0,pedestrianStops:0,parking:0,orders:0,meals:0,departures:0,merges:0,routeChoices:0,blockedExits:0};
let trafficClock=0;const trafficNodes=[],trafficEdges=[],trafficNodeMap=new Map(),trafficEdgeMap=new Map(),trafficVisitors=[];
const trafficKey=(x,z)=>x+','+z;
function trafficNode(x,z){let n=trafficNodeMap.get(trafficKey(x,z));if(!n){n={id:trafficNodes.length,x,z,out:[],owner:null,offset:((Math.round((x+90)/45)*7+Math.round((z+90)/45)*5)%8)*2.1};trafficNodes.push(n);trafficNodeMap.set(trafficKey(x,z),n);}return n;}
function trafficLink(a,b){for(const [u,v] of [[a,b],[b,a]]){const len=dist(u,v),dx=(v.x-u.x)/len,dz=(v.z-u.z)/len,cut=Math.min(9.8,len*.33),p0={x:u.x+dx*cut+dz*2.4,z:u.z+dz*cut-dx*2.4},p1={x:v.x-dx*cut+dz*2.4,z:v.z-dz*cut-dx*2.4},e={id:trafficEdges.length,a:u,b:v,dx,dz,p0,p1,len:len-2*cut,yaw:Math.atan2(dx,dz)};u.out.push(e);trafficEdges.push(e);trafficEdgeMap.set(u.id+':'+v.id,e);}}
for(const x of roads)for(const z of roads)trafficNode(x,z);
for(const x of roads)for(const z of roads){const a=trafficNode(x,z);if(x<90)trafficLink(a,trafficNode(x+45,z));if(z<90)trafficLink(a,trafficNode(x,z+45));}
trafficLink(trafficNode(90,-45),trafficNode(135,-45));trafficLink(trafficNode(135,-45),trafficNode(135,0));trafficLink(trafficNode(135,0),trafficNode(90,0));trafficLink(trafficNode(90,45),trafficNode(160,45));
for(const e of suburbEdges){const a=trafficNode(e.x,e.z),b=trafficNode(e.X,e.Z);if(!trafficEdgeMap.has(a.id+':'+b.id))trafficLink(a,b);}
const parkingEdge=trafficEdgeMap.get(trafficNode(160,45).id+':'+trafficNode(90,45).id);
function trafficRandom(c){c.rng=(Math.imul(c.rng,1664525)+1013904223)>>>0;return c.rng/4294967296;}
function trafficCurve(a,b,c,d){const pts=[],N=48;let length=0,prev=null;for(let i=0;i<=N;i++){const t=i/N,u=1-t,p={x:u*u*u*a.x+3*u*u*t*b.x+3*u*t*t*c.x+t*t*t*d.x,z:u*u*u*a.z+3*u*u*t*b.z+3*u*t*t*c.z+t*t*t*d.z};const dx=3*u*u*(b.x-a.x)+6*u*t*(c.x-b.x)+3*t*t*(d.x-c.x),dz=3*u*u*(b.z-a.z)+6*u*t*(c.z-b.z)+3*t*t*(d.z-c.z);if(prev)length+=dist(prev,p);p.s=length;p.yaw=Math.atan2(dx,dz);pts.push(p);prev=p;}return {pts,len:length};}
function trafficSample(curve,s){const a=curve.pts;let lo=0,hi=a.length-1;while(hi-lo>1){const m=(lo+hi)>>1;if(a[m].s<s)lo=m;else hi=m;}const p=a[lo],q=a[hi],t=clamp((s-p.s)/Math.max(.0001,q.s-p.s),0,1),angle=Math.atan2(Math.sin(q.yaw-p.yaw),Math.cos(q.yaw-p.yaw));return {x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,yaw:p.yaw+angle*t};}
const trafficTurns=new Map();for(const e of trafficEdges)for(const next of e.b.out){const reverse=next.b===e.a;if(reverse&&e.b.out.length>1)continue;const a=e.p1,d=next.p0,handle=reverse?13.1:Math.abs(e.dx*next.dx+e.dz*next.dz)>.9?6.5:8.8;trafficTurns.set(e.id+':'+next.id,trafficCurve(a,{x:a.x+e.dx*handle,z:a.z+e.dz*handle},{x:d.x-next.dx*handle,z:d.z-next.dz*handle},d));}
// All heads and admission decisions share this one controller. Long pedestrian window,
// followed by clearance; an occupied crossing extends all-red rather than displaying false green.
function trafficScheduledSignal(n){const t=(trafficClock+n.offset)%48;if(t<7)return {axis:'z',color:'green',left:7-t};if(t<9)return {axis:'z',color:'yellow',left:9-t};if(t<10)return {axis:null,color:'red',left:10-t};if(t<17)return {axis:'x',color:'green',left:17-t};if(t<19)return {axis:'x',color:'yellow',left:19-t};if(t<20)return {axis:null,color:'red',left:20-t};if(t<44)return {axis:'ped',color:'green',left:44-t};return {axis:null,color:'red',left:48-t};}
function trafficSignal(n){
 const sig=trafficScheduledSignal(n);
 if(n.out.length<3)return sig;
 if(sig.axis==='ped'&&(n.pedClearing||n.owner)){
  const crossings=trafficCrossingsByNode.get(n);
  if(crossings?.some(c=>!trafficCrossingHold(n,c)))return sig;
  return {axis:null,color:'red',left:sig.left,hold:n.owner?'vehicle':'pedestrian'};
 }
 if((sig.axis==='x'||sig.axis==='z')&&(n.pedOccupied||n.owner&&trafficAxis(n.owner.edge)!==sig.axis)){
  return {axis:null,color:'red',left:sig.left,hold:n.pedOccupied?'pedestrian':'vehicle'};
 }
 return sig;
}
function trafficAxis(e){return e.dx?'x':'z';}
function trafficNearNode(p){let best=null,d=11;for(const n of trafficNodes){const k=dist(n,p);if(n.out.length>=3&&k<d){d=k;best=n;}}return best;}
function trafficLanePose(e,s){return {x:e.p0.x+e.dx*s,z:e.p0.z+e.dz*s,yaw:e.yaw};}
const trafficPoseMemo=new WeakMap();
function trafficCarPose(c){const a=trafficPoseMemo.get(c);if(a&&a.mode===c.mode&&a.s===c.s&&a.curve===c.curve&&a.edge===c.edge&&a.slot===c.slot)return a.pose;const pose=c.mode==='parked'?{x:c.slot.x,z:c.slot.z,yaw:-Math.PI/2}:c.curve?trafficSample(c.curve,c.s):trafficLanePose(c.edge,c.s);trafficPoseMemo.set(c,{mode:c.mode,s:c.s,curve:c.curve,edge:c.edge,slot:c.slot,pose});return pose;}
function trafficPlan(c,goal){
 // Snapshot congestion once, rather than scanning 100 vehicles at every graph edge.
 const counts=new Map();for(const car of cars){const e=car.mode==='lane'?car.edge:car.mode==='turn'?car.next:null;if(e)counts.set(e,(counts.get(e)||0)+1);}
 const first=c.edge,heap=[],best=new Map([[first.id,0]]);
 function push(a){let i=heap.length;heap.push(a);while(i){const p=(i-1)>>1;if(heap[p].cost<=a.cost)break;heap[i]=heap[p];i=p;}heap[i]=a;}
 function pop(){const root=heap[0],tail=heap.pop();if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].cost<heap[j].cost)j++;if(heap[j].cost>=tail.cost)break;heap[i]=heap[j];i=j;}heap[i]=tail;}return root;}
 push({node:first.b,prev:first,cost:0,parent:null});
 while(heap.length){const a=pop();if(a.cost!==best.get(a.prev.id))continue;
  if(a.node===goal&&a.parent){const path=[];for(let p=a;p.parent;p=p.parent)path.push(p.prev);return path.reverse();}
  for(const e of a.node.out){if(!trafficTurns.has(a.prev.id+':'+e.id))continue;
   const cost=a.cost+e.len+13+(counts.get(e)||0)*9;if(cost>=(best.get(e.id)??Infinity))continue;
   best.set(e.id,cost);push({node:e.b,prev:e,cost,parent:a});
  }
 }return [];
}
function trafficLaneCount(e){return cars.reduce((n,c)=>n+Number(c.edge===e&&c.mode==='lane'||c.next===e&&c.mode==='turn'),0);}
function trafficChoose(c){if(c.slot&&c.edge===parkingEdge&&parkingEdge.p0.x-(c.slot.x+10)>=c.s-.03){c.plan=[];return;}let goal=c.slot?parkingEdge.a:null;if(!goal){const choices=trafficNodes.filter(n=>n.out.length>1&&dist(n,c.edge.b)>65);const local=(c.id>=50&&c.id<66||c.id>=66&&c.id%3===0)?choices.filter(n=>Math.abs(n.z)>90||n.x< -90||n.x>180):[];const pool=local.length&&trafficRandom(c)<.8?local:choices;goal=pool[Math.floor(trafficRandom(c)*pool.length)]||trafficNodes[0];}let plan=trafficPlan(c,goal);if(c.slot&&goal===parkingEdge.a)plan.push(parkingEdge);c.plan=plan;trafficAudit.routeChoices++;}
function trafficNext(c){let e=c.plan[0];if(!e||e.a!==c.edge.b||!trafficTurns.has(c.edge.id+':'+e.id)){trafficChoose(c);e=c.plan[0];}return e&&e.a===c.edge.b&&trafficTurns.has(c.edge.id+':'+e.id)?e:c.edge.b.out.filter(n=>trafficTurns.has(c.edge.id+':'+n.id)).sort((a,b)=>trafficLaneCount(a)-trafficLaneCount(b)||a.id-b.id)[0];}
const suburbanTrafficEdges=trafficEdges.filter(e=>Math.abs(e.a.z)>90||Math.abs(e.b.z)>90||e.a.x< -90||e.b.x< -90||e.a.x>180||e.b.x>180);
const cityTrafficEdges=trafficEdges.filter(e=>!suburbanTrafficEdges.includes(e));
const cars=[];for(let i=0;i<100;i++){let e=trafficEdges[(i*17)%trafficEdges.length];if(i>=50){const pool=i<66||i%3===0?suburbanTrafficEdges:cityTrafficEdges;const start=((i-50)*19)%Math.max(1,pool.length);for(const list of [pool,trafficEdges]){let found=false;for(let j=0;j<list.length;j++){const candidate=list[(start+j)%list.length];if(!cars.some(c=>c.edge===candidate)){e=candidate;found=true;break;}}if(found)break;}}cars.push({id:i,edge:e,s:e.len*(.20+(i%5)*.12),mode:'lane',curve:null,next:null,plan:[],actualSpeed:3.5,speed:5.7+(i%7)*.36,color:rgb(['a9b8bf','587d9a','b04d4e','d7d9d2','37434d','b79a65','394b57','886c78'][i%8]),type:i%3,passengers:i%5===1?1:0,cache:[],emptyCache:[],smoke:[],emit:0,roll:0,rng:(9183+i*7817)>>>0,slot:null,nextMeal:8+i*4.8,driverWallet:300+i*11,driverFood:40+(i%6)*8,visitor:null,brake:false});}
// Dynamic spatial buckets, refreshed after each vehicle's movement.
const trafficCellSize=12,trafficCarCells=new Map(),trafficCarCellKeys=new WeakMap();
let trafficCarIndexReady=false;
function trafficCellKey(x,z){return Math.floor(x/trafficCellSize)*65536+Math.floor(z/trafficCellSize);}
function indexTrafficCar(c){const p=trafficCarPose(c),k=trafficCellKey(p.x,p.z),old=trafficCarCellKeys.get(c);if(old===k&&trafficCarCells.has(k)&&trafficCarCells.get(k).has(c))return;if(old!==undefined){const cell=trafficCarCells.get(old);if(cell){cell.delete(c);if(!cell.size)trafficCarCells.delete(old);}}let cell=trafficCarCells.get(k);if(!cell)trafficCarCells.set(k,cell=new Set());cell.add(c);trafficCarCellKeys.set(c,k);}
function rebuildTrafficCarIndex(){trafficCarCells.clear();for(const c of cars)indexTrafficCar(c);trafficCarIndexReady=true;}
function nearbyTrafficCars(p,radius){
 if(!trafficCarIndexReady)return cars;
 const out=[];for(let i=Math.floor((p.x-radius)/trafficCellSize);i<=Math.floor((p.x+radius)/trafficCellSize);i++)for(let j=Math.floor((p.z-radius)/trafficCellSize);j<=Math.floor((p.z+radius)/trafficCellSize);j++){const cell=trafficCarCells.get(i*65536+j);if(cell)for(const c of cell)out.push(c);}
 return out;
}
function trafficOccupied(e,except){return cars.some(c=>c!==except&&((c.edge===e&&c.mode==='lane'&&c.s<6.4)||(c.next===e&&c.mode==='turn')||(c.edge===e&&c.mode==='parkOut'&&c.mergeS<6.4)));}
let trafficCrossers=[],trafficOccupancyTick=0;function trafficPedestrians(p,r){return trafficCrossers.filter(n=>Math.abs(n.x-p.x)<=r&&Math.abs(n.z-p.z)<=r&&dist(n,p)<=r);}
function trafficPedInJunction(n){return trafficPedestrians(n,11).some(p=>p!==player&&onRoad(p.x,p.z)&&(p.crossingExit?.node===n||crosswalkAt(p.x,p.z,1.2)||Math.abs(p.x-n.x)<=5.1&&Math.abs(p.z-n.z)<=5.1));}
function trafficRefreshCrossers(){
 trafficOccupancyTick++;
 trafficCrossers=[player,...npcs,...trafficVisitors].filter(n=>!n.floor&&!n.liftRide&&onRoad(n.x,n.z)&&!buildingAt(n));
 for(const n of trafficNodes)if(n.out.length>=3){
  n.pedClearing=trafficCrossers.some(p=>p.crossingExit?.node===n&&p.crossingExit.recovering);
  n.pedOccupied=n.pedClearing||trafficPedInJunction(n);
 }
}
function trafficAhead(c,pose){let gap=Infinity;const sn=Math.sin(pose.yaw),cs=Math.cos(pose.yaw);for(const o of cars){if(o===c||o.mode==='parked')continue;if(c.mode==='lane'&&o.mode==='lane'&&c.edge===o.edge&&o.s>c.s)gap=Math.min(gap,o.s-c.s-5.35);else if(c.mode==='lane'&&o.mode==='turn'&&c.edge===o.edge&&c.edge.b.owner===o)gap=Math.min(gap,c.edge.len-c.s-5.02);else if(c.mode==='lane'&&o.mode==='turn'&&o.next===c.edge&&c.s<2)gap=Math.min(gap,0);else if(o.mode==='parkIn'||o.mode==='parkOut'||c.mode==='parkIn'||c.mode==='parkOut'){const p=trafficCarPose(o),dx=p.x-pose.x,dz=p.z-pose.z,forward=dx*sn+dz*cs,lateral=dx*cs-dz*sn;if(forward>0&&forward<10&&Math.abs(lateral)<2.0)gap=Math.min(gap,forward-5.0);}}return gap;}
function trafficBrake(c,limit,dt){const old=c.actualSpeed;c.actualSpeed=old>limit?Math.max(limit,old-dt*7):Math.min(limit,old+dt*2.25);c.brake=c.actualSpeed<old-.01||limit<.1;return c.actualSpeed*dt;}
function trafficOverlapDepth(a,b,aw,al,bw,bl){
 const dx=b.x-a.x,dz=b.z-a.z,ac=Math.cos(a.yaw),as=Math.sin(a.yaw),bc=Math.cos(b.yaw),bs=Math.sin(b.yaw);
 const dot=Math.abs(ac*bc+as*bs),cross=Math.abs(ac*bs-as*bc);
 return Math.min(aw+bw*dot+bl*cross-Math.abs(dx*ac-dz*as),al+bl*dot+bw*cross-Math.abs(dx*as+dz*ac),
                 bw+aw*dot+al*cross-Math.abs(dx*bc-dz*bs),bl+al*dot+aw*cross-Math.abs(dx*bs+dz*bc));
}
function trafficBodyOverlapDepth(a,b){
 const dx=b.x-a.x,dz=b.z-a.z;
 return dx*dx+dz*dz>25?0:Math.max(0,trafficOverlapDepth(a,b,1.01,2.25,1.01,2.25));
}
function trafficBodiesOverlap(a,b){return trafficBodyOverlapDepth(a,b)>0;}
function trafficPointInCar(p,q,margin=.24){const dx=p.x-q.x,dz=p.z-q.z;if(Math.abs(dx)>3||Math.abs(dz)>3)return false;const co=Math.cos(q.yaw),si=Math.sin(q.yaw);return Math.abs(dx*co-dz*si)<1.01+margin&&Math.abs(dx*si+dz*co)<2.25+margin;}
function trafficMove(c,ds){if(!ds){c.actualSpeed=0;c.brake=true;return;}const old=c.s,sample=v=>c.curve?trafficSample(c.curve,v):trafficLanePose(c.edge,v),pose=sample(old+ds),mid=sample(old+ds*.5);if(nearbyTrafficCars(pose,6+Math.abs(ds)).some(o=>{if(o===c)return false;const q=trafficCarPose(o),after=trafficBodyOverlapDepth(pose,q),half=trafficBodyOverlapDepth(mid,q);
 if(!after&&!half)return false;
 // Allow previously overlapping cars (including older saves) to separate without deepening contact.
 const previous=trafficCarPose(c),before=trafficBodyOverlapDepth(previous,q);
 if(!before||!half)return true;
 const separating=(a,depthA,b,depthB)=>depthB<depthA-.00001||
  depthB<=depthA+.00001&&dist(b,q)>dist(a,q)+.00001;
 return !separating(previous,before,mid,half)||after>0&&!separating(mid,half,pose,after);})){c.actualSpeed=0;c.brake=true;trafficAudit.bodyStops=(trafficAudit.bodyStops||0)+1;return;}const walkers=c.mode==='parkIn'||c.mode==='parkOut'?nearbyActors(pose.x,pose.z,0,4).concat(player.floor===0?[player]:[]):trafficPedestrians(pose,4);if(walkers.some(p=>!p.liftRide&&(trafficPointInCar(p,pose)||trafficPointInCar(p,mid)))){c.actualSpeed=0;c.brake=true;trafficAudit.pedBodyStops=(trafficAudit.pedBodyStops||0)+1;return;}c.s+=ds;c.roll=(c.roll+ds/.345)%(2*Math.PI);}

function trafficReserveParking(c){if(c.slot||trafficClock<c.nextMeal||!publicHours(mcdonalds)||minutes>mcdonalds.business.close-25)return;const slot=trafficParking.find(p=>!p.owner);if(!slot)return;slot.owner=c;c.slot=slot;trafficChoose(c);}
function trafficParkCurve(c,leaving){const p=c.slot,z=47.4;return leaving?trafficCurve(p,{x:p.x-3.1,z:p.z},{x:p.x-5.9,z},{x:p.x-10,z}):trafficCurve({x:p.x+10,z},{x:p.x+6.2,z},{x:p.x+3.4,z:p.z},p);}
function trafficParkingClear(c,leaving){
 const x=c.slot.x+(leaving?-5:5);
 if(trafficParking.some(p=>p.owner!==c&&['parkIn','parkOut'].includes(p.owner?.mode)))return false;
 return !cars.some(o=>o!==c&&o.mode!=='parked'&&Math.abs(trafficCarPose(o).x-x)<8&&Math.abs(trafficCarPose(o).z-47.4)<3.4);
}
function cancelParkingReservation(c){
 if(c.slot?.owner===c)c.slot.owner=null;
 c.slot=null;c.parkingWait=0;c.nextMeal=trafficClock+28+c.id%13;
 trafficChoose(c);trafficAudit.parkingRetries=(trafficAudit.parkingRetries||0)+1;
}
function parkingFootprintDepth(p,car,margin=.24){
 const dx=p.x-car.x,dz=p.z-car.z;
 if(Math.abs(dx)>3.1||Math.abs(dz)>3.1)return -1;
 const co=Math.cos(car.yaw),si=Math.sin(car.yaw);
 return Math.min(1.01+margin-Math.abs(dx*co-dz*si),2.25+margin-Math.abs(dx*si+dz*co));
}
function parkingCarAt(point,actor){
 if(point.x<99||point.x>140||point.z<44||point.z>56)return null;
 for(const {owner} of trafficParking){
  if(!owner||!['parked','parkIn','parkOut'].includes(owner.mode))continue;
  const pose=trafficCarPose(owner),depth=parkingFootprintDepth(point,pose);
  if(depth>0&&(!actor||depth>=parkingFootprintDepth(actor,pose)-.001))return pose;
 }
 return null;
}
function steerAroundParking(n,step,target){
 if(n.floor||target.kind||target.parkingDetour||buildingAt(n))return false;
 const d=dist(n,target);
 if(d<.06)return false;
 const next={x:n.x+(target.x-n.x)*step/d,z:n.z+(target.z-n.z)*step/d};
 const car=parkingCarAt(next,n);
 if(!car)return false;
 const co=Math.cos(car.yaw),si=Math.sin(car.yaw);
 const corners=[[-1.48,-2.73],[1.48,-2.73],[1.48,2.73],[-1.48,2.73]].map(([x,z])=>({
  x:car.x+x*co+z*si,z:car.z-x*si+z*co,parkingDetour:true
 }));
 const clear=(a,b)=>{
  const count=Math.ceil(dist(a,b)/.17);
  for(let i=1;i<=count;i++){
   const x=a.x+(b.x-a.x)*i/count,z=a.z+(b.z-a.z)*i/count;
   if(blocked(x,z,n)||onRoad(x,z)&&!trafficBay(x,z)&&!crosswalkAt(x,z,.58))return false;
  }
  return true;
 };
 const rejoin=d>8?{x:n.x+(target.x-n.x)*8/d,z:n.z+(target.z-n.z)*8/d,parkingDetour:true}:target;
 const paths=[];
 for(let i=0;i<4;i++){
  const a=corners[i];
  if(!clear(n,a))continue;
  for(const j of [i,(i+1)%4,(i+3)%4]){
   const b=corners[j],length=dist(n,a)+dist(a,b)+dist(b,rejoin);
   if(!clear(a,b)||!clear(b,rejoin))continue;
   const points=j===i?[a]:[a,b];
   if(rejoin!==target)points.push(rejoin);
   paths.push({length,points});
  }
 }
 paths.sort((a,b)=>a.length-b.length);
 if(!paths.length)return false;
 n.path.unshift(...paths[0].points);
 trafficAudit.pedParkingDetours=(trafficAudit.pedParkingDetours||0)+1;return true;
}
function canHoldTurnForPedestrians(n){
 const car=n.owner;
 return car?.mode==='turn'&&!car.retreating&&car.actualSpeed<=.05&&car.turnStopped>1.6;
}
function playerBlocksTurn(n,curve){
 if(!curve||!trafficCrossers.includes(player)||dist(n,player)>14)return false;
 return curve.pts.some(p=>trafficPointInCar(player,p,.38));
}
function chooseOpenTurn(c,n,next){
 const usable=e=>e&&!trafficOccupied(e,c)&&!playerBlocksTurn(n,trafficTurns.get(c.edge.id+':'+e.id));
 if(usable(next))return next;
 return n.out.filter(e=>trafficTurns.has(c.edge.id+':'+e.id)&&usable(e))
  .sort((a,b)=>trafficLaneCount(a)-trafficLaneCount(b)||a.id-b.id)[0]||null;
}
function canRetreatTurn(c){
 const now=trafficCarPose(c),nearCars=cars.filter(o=>o!==c&&dist(now,trafficCarPose(o))<c.s+6);
 const walkers=trafficPedestrians(now,c.s+6);
 const steps=Math.ceil(c.s/.28);
 for(let i=1;i<=steps;i++){
  const p=trafficSample(c.curve,c.s*(1-i/steps));
  if(nearCars.some(o=>trafficBodiesOverlap(p,trafficCarPose(o)))||walkers.some(o=>trafficPointInCar(o,p)))return false;
 }
 return true;
}
function makeRoomForRetreat(owner){
 const edge=owner.edge,queue=cars.filter(c=>c.mode==='lane'&&c.edge===edge).sort((a,b)=>b.s-a.s);
 let target=edge.len-5.02;
 const moves=[];
 for(const car of queue){
  if(car.s<=target)break;
  if(target<.2)return;
  moves.push({car,target});target-=5.02;
 }
 for(const {car,target} of moves)car.turnBackoff={owner,target};
}
function backOffForRetreat(c,dt){
 const backoff=c.turnBackoff;
 if(!backoff)return false;
 if(c.mode!=='lane'||c.edge.b.owner!==backoff.owner){c.turnBackoff=null;return false;}
 trafficMove(c,-Math.min(Math.max(0,c.s-backoff.target),.65*dt));
 c.actualSpeed=0;c.brake=true;
 return true;
}
function retreatTurn(c,dt){
 // Back up along the same curve only when its swept path is clear.
 const old=c.s;
 trafficMove(c,-Math.min(c.s,.72*dt));
 c.actualSpeed=0;c.brake=true;
 if(c.s<=.002){
  const n=c.edge.b;
  if(n.owner===c)n.owner=null;
  if(c.next&&c.plan[0]!==c.next)c.plan.unshift(c.next);
  c.mode='lane';c.curve=null;c.next=null;c.s=c.edge.len;
  c.retreating=false;c.turnStopped=0;c.reentryAt=trafficClock+1.5;
  trafficAudit.turnRetreats=(trafficAudit.turnRetreats||0)+1;
 }else if(old-c.s<.001){
  c.retreating=false;c.retryRetreatAt=trafficClock+1.5;
 }
}
function advanceCar(c,dt){if(c.mode==='parked'){c.actualSpeed=0;c.brake=false;if(!c.visitor&&c.parkWait>0){c.parkWait-=dt;return;}if(!c.visitor&&c.returnReady&&trafficParkingClear(c,true)){c.mode='parkOut';c.curve=trafficParkCurve(c,true);c.s=0;c.mergeS=parkingEdge.p0.x-(c.slot.x-10);c.returnReady=false;trafficAudit.departures++;}return;}
 if(backOffForRetreat(c,dt))return;
 if(c.mode==='turn'){
  const n=c.edge.b,pedestrianPhase=n.out.length>=3&&trafficScheduledSignal(n).axis==='ped';
  if(c.holdingForWalkers&&(pedestrianPhase||n.pedOccupied)||pedestrianPhase&&canHoldTurnForPedestrians(n)&&trafficSignal(n).axis==='ped'){
   c.holdingForWalkers=true;c.actualSpeed=0;c.brake=true;return;
  }
  c.holdingForWalkers=false;
  if(c.retreating){retreatTurn(c,dt);return;}
 }
 const pose=trafficCarPose(c);let limit=c.speed*(1-.32*weather.rain),gap=trafficAhead(c,pose),remaining=(c.curve?c.curve.len:c.edge.len)-c.s;limit=Math.min(limit,Math.sqrt(Math.max(0,2*4.0*gap)));const pedestrians=trafficPedestrians(pose,11);const sn=Math.sin(pose.yaw),cs=Math.cos(pose.yaw);for(const p of pedestrians){const dx=p.x-pose.x,dz=p.z-pose.z,f=dx*sn+dz*cs,l=dx*cs-dz*sn;if(f>-.5&&f<10&&Math.abs(l)<(p===player?1.39:1.65)&&onRoad(p.x,p.z)){limit=Math.min(limit,Math.sqrt(Math.max(0,7*(f-3.1))));trafficAudit.pedestrianStops++;}}
 if(c.mode==='lane'){
  if(c.slot&&c.edge===parkingEdge){const target=c.edge.p0.x-(c.slot.x+10);if(target>=c.s-.03){remaining=Math.min(remaining,Math.max(0,target-c.s));if(remaining<.12){if(trafficParkingClear(c,false)){c.parkingWait=0;c.s=target;c.actualSpeed=0;c.mode='parkIn';c.curve=trafficParkCurve(c,false);c.s=0;return;}c.parkingWait=(c.parkingWait||0)+dt;if(c.parkingWait>9){cancelParkingReservation(c);remaining=c.edge.len-c.s;}}}else{cancelParkingReservation(c);}}
  const n=c.edge.b,isParking=c.slot&&c.edge===parkingEdge&&c.edge.p0.x-(c.slot.x+10)>=c.s-.03;
  const signal=trafficSignal(n),green=n.out.length<3||signal.axis===trafficAxis(c.edge)&&signal.color==='green';
  if(!isParking){
   const preferred=trafficNext(c);
   const clear=green&&!n.owner&&!trafficPedInJunction(n)&&!(c.reentryAt>trafficClock);
   const next=remaining<.09&&clear?chooseOpenTurn(c,n,preferred):null;
   if(!green&&remaining<8)trafficAudit.redStops++;
   if(preferred&&trafficOccupied(preferred,c)&&remaining<5)trafficAudit.blockedExits++;
   if(next){
    n.owner=c;c.next=next;c.mode='turn';c.curve=trafficTurns.get(c.edge.id+':'+next.id);c.s=0;
    c.turnStopped=0;c.retryRetreatAt=0;
    if(c.plan[0]===next)c.plan.shift();else c.plan.length=0;
    if(Math.abs(c.edge.dx-next.dx)+Math.abs(c.edge.dz-next.dz)>.1)trafficAudit.turns++;
    else trafficAudit.straight++;
    return;
   }
   if(!clear||remaining<2)limit=Math.min(limit,Math.sqrt(Math.max(0,7*remaining)));
  }
  else limit=Math.min(limit,Math.sqrt(Math.max(0,5*remaining)));
 }else if(c.mode==='turn'){limit=Math.min(limit,Math.abs(c.edge.dx-c.next.dx)+Math.abs(c.edge.dz-c.next.dz)>.1?4.0:6.0);}else limit=Math.min(limit,2.7);
 const ds=Math.min(remaining,Math.max(0,gap),trafficBrake(c,limit,dt)),old=c.s;
 trafficMove(c,Math.max(0,ds));
 if(c.mode==='turn'){
  c.turnStopped=c.s-old>.001?0:(c.turnStopped||0)+dt;
  if(c.turnStopped>4&&!(c.retryRetreatAt>trafficClock)){
   if(c.s<=.002){retreatTurn(c,0);return;}
   c.retryRetreatAt=trafficClock+1.5;
   if(canRetreatTurn(c))c.retreating=true;else makeRoomForRetreat(c);
  }
 }
 if(c.curve&&c.s>=c.curve.len-.001){if(c.mode==='turn'){const n=c.edge.b;if(n.owner===c)n.owner=null;c.edge=c.next;c.next=null;c.curve=null;c.s=0;c.mode='lane';}else if(c.mode==='parkIn'){c.curve=null;c.mode='parked';c.s=0;c.actualSpeed=0;c.parkWait=1.1;trafficAudit.parking++;beginTrafficVisit(c);}else if(c.mode==='parkOut'){c.edge=parkingEdge;c.s=c.mergeS;c.mode='lane';c.curve=null;c.slot.owner=null;c.slot=null;c.plan=[];c.nextMeal=trafficClock+95+c.id%55;trafficAudit.merges++;}}}
function trafficWalkBlocked(x,z,a){const q={x,z};for(const c of nearbyTrafficCars(q,3.1)){const p=trafficCarPose(c);if(!trafficPointInCar(q,p,.20))continue;if(a&&trafficPointInCar(a,p,.20)&&dist(q,p)>dist(a,p)+.001)continue;return true;}return false;}
function trafficPedestrianBlock(n,p){
 if(n.floor||n.liftRide||onRoad(n.x,n.z)||!onRoad(p.x,p.z))return null;
 const crossing=trafficCrossingFor(p);
 const node=crossing?trafficCrossingNodes.get(crossing):trafficNearNode(p);
 if(node){
  const signal=trafficCrossingSignal(node,crossing);
  if(signal.axis!=='ped'||signal.left<1.2)return {reason:signal.hold==='vehicle'?'vehicle':'red',node};
 }
 // A car stopped behind the line is clear of the zebra.
 const occupied=cars.some(c=>{
  const q=trafficCarPose(c);
  if(trafficPointInCar(p,q,.24))return true;
  if(c.mode==='parked'||c.actualSpeed<.15)return false;
  const dx=p.x-q.x,dz=p.z-q.z,f=dx*Math.sin(q.yaw)+dz*Math.cos(q.yaw);
  const lateral=dx*Math.cos(q.yaw)-dz*Math.sin(q.yaw);
  return Math.abs(lateral)<1.32&&f>0&&f<2.5+c.actualSpeed*.85;
 });
 return occupied?{reason:'vehicle',node}:null;
}
function trafficPedWait(n,p){return Boolean(trafficPedestrianBlock(n,p));}
// When there is no marked crossing nearby the normal collision checks still guard the road.
const trafficCrossingList=cityCrossings.slice();
let trafficCrossingIndex=null;
const trafficCrossingNodes=new Map(),trafficCrossingsByNode=new Map();
for(const crossing of trafficCrossingList){
 const node=trafficNearNode(crossing);
 if(!node)continue;
 trafficCrossingNodes.set(crossing,node);
 if(!trafficCrossingsByNode.has(node))trafficCrossingsByNode.set(node,[]);
 trafficCrossingsByNode.get(node).push(crossing);
}
function trafficCrossingHold(node,crossing){
 if(node.owner&&!canHoldTurnForPedestrians(node))return 'vehicle';
 if(node.pedClearing&&trafficCrossers.some(p=>{
  const exit=p.crossingExit;
  return exit?.recovering&&exit.node===node&&(exit.crossing===crossing||trafficCrossingFor(p,.35)===crossing);
 }))return 'pedestrian';
 const stamp=trafficOccupancyTick;
 if(crossing.occupancyAt!==stamp){
  const stripe={x:crossing.x,z:crossing.z,yaw:crossing.axis==='x'?0:Math.PI/2};
  crossing.occupied=cars.some(c=>{
   const p=trafficCarPose(c);
   return Math.abs(p.x-stripe.x)<8&&Math.abs(p.z-stripe.z)<8&&trafficOverlapDepth(p,stripe,1.18,2.43,.98,5.04)>0;
  });
  crossing.occupancyAt=stamp;
 }
 return crossing.occupied?'vehicle':null;
}
function trafficCrossingSignal(node,crossing){
 if(!crossing)return trafficSignal(node);
 const sig=trafficScheduledSignal(node);
 if(sig.axis!=='ped')return sig;
 const hold=trafficCrossingHold(node,crossing);
 return hold?{axis:null,color:'red',left:sig.left,hold}:sig;
}
function trafficHeadCrossing(n,h){
 if(h.crossing!==undefined)return h.crossing;
 const [dx,dz]=h.arm.split(',').map(Number);
 h.crossing=trafficCrossingsByNode.get(n)?.find(c=>Math.abs(c.x-(n.x+dx*6.25))<.01&&Math.abs(c.z-(n.z+dz*6.25))<.01)??null;
 return h.crossing;
}
function trafficCrossingFor(p,apron=0){
 let best=null,score=Infinity;
 const candidates=apron<=6?(trafficCrossingIndex??=makeSurfaceIndex(trafficCrossingList.map(c=>({...c,w:24,d:24,original:c})) ))(p.x,p.z).map(c=>c.original):trafficCrossingList;
 for(const c of candidates){
  const along=c.axis==='x'?Math.abs(p.x-c.x):Math.abs(p.z-c.z);
  const across=c.axis==='x'?Math.abs(p.z-c.z):Math.abs(p.x-c.x);
  if(along<=1.25+apron*.35&&across<=5.1+apron&&along<score){best=c;score=along;}
 }
 return best;
}
function crossingAhead(n,goal){
 const crossing=trafficCrossingFor(n,2.7);
 if(!crossing)return null;
 let from=n,covered=0;
 const next=n.path[1];
 const segments=next&&!goal.kind&&!next.kind?[goal,next]:[goal];
 for(const to of segments){
  const length=dist(from,to);
  if(length<.001)continue;
  const limit=Math.min(length,2.5-covered),steps=Math.ceil(limit/.11);
  for(let i=1;i<=steps;i++){
   const distance=limit*i/steps,t=distance/length;
   const p={x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t};
   if(onRoad(p.x,p.z))return {p,distance:covered+distance,crossing:trafficCrossingFor(p)||crossing};
  }
  if(length>=limit)break;
  from=to;covered+=length;
 }
 return null;
}


// Build 199: lane-based crossing with actual route detection and FIFO approach rows.
const crossingFlowAudit={joined:0,entered:0,completed:0,greenReleased:0,physicalWait:0,signalWait:0,rejoined:0,abandoned:0,queueMoves:0};
function crossingFlowPoint(c,axis,u,v){const along=axis==='z'?'x':'z';return {x:c.x,z:c.z,[axis]:c[axis]+u,[along]:c[along]+v};}
function crossingFlowIntent(n){
 if(!n.path?.length||n.floor||n.liftRide||buildingAt(n)||onRoad(n.x,n.z)||!trafficCrossingFor(n,6))return null;
 let from=n,look=0,c=null,axis=null,along=null,sign=0,entry=null,exitIndex=-1;
 for(let i=0;i<Math.min(24,n.path.length);i++){
  const p=n.path[i];if(p.kind)break;const len=dist(from,p);if(look+len>28)break;
  const steps=Math.max(1,Math.ceil(len/.24));
  for(let j=1;j<=steps;j++){const t=j/steps,q={x:from.x+(p.x-from.x)*t,z:from.z+(p.z-from.z)*t};
   if(!entry&&onRoad(q.x,q.z)){
    c=trafficCrossingFor(q);if(!c||!crosswalkAt(q.x,q.z,.85))return null;
    axis=c.axis==='x'?'z':'x';along=axis==='z'?'x':'z';sign=-Math.sign(n[axis]-c[axis]);
    if(!sign||Math.abs(n[axis]-c[axis])<4.95||Math.abs(n[axis]-c[axis])>10.5||Math.abs(n[along]-c[along])>3.0||sign*(q[axis]-n[axis])<=0)return null;entry=q;
   }
   if(entry&&sign*(q[axis]-c[axis])>=5.03&&!onRoad(q.x,q.z)){exitIndex=i;break;}
  }
  if(exitIndex>=0)break;look+=len;from=p;
 }
 if(!entry||exitIndex<0||dist(n,entry)>6)return null;return {c,axis,along,sign,exitIndex,entry};
}
function crossingFlowLaneValid(n,f,lane){
 const {c,axis,sign}=f;
 for(let u=-5.65;u<=5.651;u+=.20){const p=crossingFlowPoint(c,axis,u,lane);if(blocked(p.x,p.z,n,true)||onRoad(p.x,p.z)&&!crosswalkAt(p.x,p.z,.83))return false;}
 const p=crossingFlowPoint(c,axis,-sign*5.28,lane),exit=crossingFlowPoint(c,axis,sign*6.05,lane);
 return !onRoad(p.x,p.z)&&!onRoad(exit.x,exit.z)&&!blocked(p.x,p.z,n,true)&&!blocked(exit.x,exit.z,n,true);
}

// Build 204: one owner of pedestrian movement and a monotone queue target.
// Approach coordinates advance toward the curb, never away from it as the rank changes.
const crossingStabilityAudit={backwardTargetsPrevented:0,stableWaits:0,keptDirection:0,routeResumes:0,stalledExits:0};
function stableCrossingQueueTarget(n,f,ahead){
 const {c,axis,along,sign,lane}=f;
 const progress=sign*(n[axis]-c[axis]),requested=-(5.28+Math.min(ahead,8)*.68);
 const previous=Number.isFinite(f.queueProgress)?f.queueProgress:progress;
 const next=Math.min(-5.28,Math.max(progress,previous,requested));
 if(requested<progress-.10)crossingStabilityAudit.backwardTargetsPrevented++;
 f.queueProgress=next;
 // Don't march back from an already occupied curb position.
 const u=Math.max(progress,next);
 return crossingFlowPoint(c,axis,sign*u,lane);
}
function crossingStepForward(n,f,X,Z){
 const p=f.axis==='x'?X:Z,previous=n[f.axis];
 return f.sign*(p-previous)>=-0.00001;
}
function stablePedestrianTick(n,dt){
 // Exactly one attempt per controller per simulation tick.
 if(n.pedestrianRescue&&pedestrianRecoveryTick(n,dt))return true;
 const committed=!!(n.crossingFlow||n.exitYield||onRoad(n.x,n.z)||n.crossingExit);
 if(committed)n.motionWatch=null;
 if(crossingFlowTick(n,dt)||trafficFinishCrossing(n,dt))return true;
 if(committed){npcConflictAudit.duplicateTicksPrevented++;return false;}
 if(n.pedestrianRescue||!n.path?.length||n.trafficWait||activeTalk?.n===n||n.conversation||n.liftRide||n.stairWalk||n.pocketWaitUntil>speechClock||n.streetGesture){n.motionWatch=null;return false;}
 // Car visitors have a separate stage machine, so general resident task replanning must not control them.
 if(n.car&&!onRoad(n.x,n.z))return false;
 return pedestrianRecoveryTick(n,dt);
}

function crossingFlowStart(n,intent){
 const {c,axis,along,sign}=intent,side=axis==='z'?sign:-sign,peers=crowdPeers(n,n.x,n.z,0,12);
 const choices=[.25,.76].map(v=>side*v).filter(lane=>crossingFlowLaneValid(n,intent,lane)).map(lane=>{
  const count=peers.filter(o=>o.crossingFlow?.c===c&&o.crossingFlow.sign===sign&&!o.crossingFlow.entered&&Math.abs(o.crossingFlow.lane-lane)<.12).length;
  return {lane,score:count*.7+Math.abs(n[along]-c[along]-lane)*1.2};
 }).sort((a,b)=>a.score-b.score);
 if(!choices.length)return false;
 n.crossingFlow={...intent,lane:choices[0].lane,path:n.path,startedAt:speechClock,lastProgress:speechClock,entered:false,queueProgress:intent.sign*(n[intent.axis]-intent.c[intent.axis]),resume:n.path[intent.exitIndex],forwardBest:intent.sign*(n[intent.axis]-intent.c[intent.axis])};n.motionWatch=null;
 crossingFlowAudit.joined++;if(n.conversation)endConversation(n.conversation);
 n.streetGesture=null;n.idleGesture=null;n.pocketWaitUntil=n.crowdYieldUntil=n.streetYieldUntil=0;n.crowdPass=n.crowdWatch=null;n.stuck=n.gridlock=0;return true;
}
function crossingFlowStep(n,f,goal,dt){
 const dx=goal.x-n.x,dz=goal.z-n.z,len=Math.hypot(dx,dz);if(len<.015)return 0;
 const length=Math.min(len,dt*Math.max(1.40,n.speed||1.45)),a=Math.atan2(dx,dz),near=crowdPeers(n,n.x,n.z,0,1.8);
 const bodies=near.map(o=>({p:crowdBody(o),gap:o===player?.58:BODY_SPACE,before:dist(n,crowdBody(o))}));
 const options=f.entered?[0,.18,-.18,.34,-.34]:[0,.30,-.30,.60,-.60,.92,-.92,1.26,-1.26,1.50,-1.50];
 let best=null;
 for(const angle of options)for(const scale of [1,.65,.35]){
  const h=a+angle,m=length*scale,X=n.x+Math.sin(h)*m,Z=n.z+Math.cos(h)*m,road=onRoad(X,Z);
  if(!crossingStepForward(n,f,X,Z))continue;
  if(blocked(X,Z,n)||trafficWalkBlocked(X,Z,n)||road&&(!crosswalkAt(X,Z,.83)||!f.entered&&!f.admit||trafficPedWait(n,{x:X,z:Z})))continue;
  if(road&&Math.abs((f.along==='x'?X:Z)-f.c[f.along])>.825)continue;
  if(bodies.some(o=>!modertonCrowdGap(o.before,Math.hypot(X-o.p.x,Z-o.p.z),o.gap)))continue;
  const progress=len-Math.hypot(X-goal.x,Z-goal.z),score=progress/Math.max(length,.001)-Math.abs(angle)*.055;
  if(score>.001&&(!best||score>best.score))best={x:X,z:Z,angle:h,score};
 }
 if(!best)return 0;const moved=dist(n,best);n.x=best.x;n.z=best.z;n.angle=n.crowdHeading=best.angle;updateCrowdCell(n);return moved;
}

// Dedicated far-curb evacuation: priority over waiting queues, no teleporting or collision bypass.
const crossingExitAudit={cleared:0,detours:0,yields:0,blocked:0};
function crossingExitGeometry(n,f,p,from){
 const c=f.c,axis=f.axis,along=f.along,u=f.sign*(p[axis]-c[axis]),v=p[along]-c[along];
 if(u<3.6||u>12||Math.abs(v)>6||buildingAt(p)||blocked(p.x,p.z,n,true)||trafficWalkBlocked(p.x,p.z,n))return false;
 if(onRoad(p.x,p.z))return onRoad(from.x,from.z)&&crosswalkAt(p.x,p.z,.83)&&u>=f.sign*(from[axis]-c[axis])-.12;
 return true;
}
function crossingExitOpen(n,f,p,from,peers){
 if(!crossingExitGeometry(n,f,p,from))return false;
 return peers.every(o=>modertonCrowdGap(dist(from,crowdBody(o)),dist(p,crowdBody(o)),o===player?.58:BODY_SPACE));
}
function crossingExitSearch(n,f,peers){
 const origin={x:n.x,z:n.z},step=.27,N=47,R=(N-1)/2,start=R*N+R,parents=new Int16Array(N*N).fill(-1),queue=[start];
 parents[start]=start;
 const pt=k=>({x:origin.x+(k%N-R)*step,z:origin.z+(Math.floor(k/N)-R)*step});
 const goal=p=>!onRoad(p.x,p.z)&&f.sign*(p[f.axis]-f.c[f.axis])>=7.25&&Math.abs(p[f.along]-f.c[f.along])>=1.05&&peers.every(o=>dist(p,crowdBody(o))>.66);
 let end=-1;
 const forward=f.axis==='x'?f.sign:f.sign*N,side=f.axis==='x'?N:1;
 for(let i=0;i<queue.length&&i<1150;i++){
  const k=queue[i],p=pt(k);if(k!==start&&goal(p)){end=k;break;}
  for(const off of [forward,side,-side,-forward]){
   const j=k+off;if(j<0||j>=parents.length||parents[j]>=0||Math.abs(off)===1&&Math.floor(k/N)!==Math.floor(j/N))continue;
   const q=pt(j),mid={x:(p.x+q.x)*.5,z:(p.z+q.z)*.5};
   if(!crossingExitOpen(n,f,q,p,peers)||!crossingExitOpen(n,f,mid,p,peers))continue;
   parents[j]=k;queue.push(j);
  }
 }
 if(end<0)return null;
 const path=[];for(let k=end;k!==start;k=parents[k])path.push(pt(k));return path.reverse();
}
function crossingExitStep(n,f,p,dt){
 const len=dist(n,p);if(len<.035)return 0;const m=Math.min(len,Math.max(1.45,n.speed||1.45)*dt),angle=Math.atan2(p.x-n.x,p.z-n.z),near=crowdPeers(n,n.x,n.z,0,1.5);
 for(const off of [0,.22,-.22,.45,-.45,.8,-.8]){
  const a=angle+off,q={x:n.x+Math.sin(a)*m,z:n.z+Math.cos(a)*m};
  if(dist(q,p)>=len||!crossingExitOpen(n,f,q,n,near)||!crossingExitOpen(n,f,{x:(n.x+q.x)*.5,z:(n.z+q.z)*.5},n,near))continue;
  n.x=q.x;n.z=q.z;n.angle=n.crowdHeading=a;n.phase+=m*5;n.walkVelocity=m/dt;updateCrowdCell(n);return m;
 }
 n.walkVelocity=0;return 0;
}
function crossingExitYieldRequest(n,f){
 const c=f.c,axis=f.axis,along=f.along;
 for(const o of crowdPeers(n,n.x,n.z,0,2.9)){
  if(o===player||o.crossingExit||o.crossingFlow||o.exitYield||o.pedestrianRescue||o.yieldExitCooldown>speechClock||o.liftRide||o.seated||o.lying||buildingAt(o)||onRoad(o.x,o.z)||activeTalk?.n===o)continue;
  if(f.sign*(o[axis]-c[axis])<5||f.sign*(o[axis]-c[axis])>8.4)continue;
  const peers=crowdPeers(o,o.x,o.z,0,3.8),opts=[];
  for(const radius of [.85,1.25,1.75,2.25])for(let i=0;i<16;i++){
   const a=i*Math.PI/8,p={x:o.x+Math.cos(a)*radius,z:o.z+Math.sin(a)*radius};
   if(onRoad(p.x,p.z)||buildingAt(p)||blocked(p.x,p.z,o,true)||trafficWalkBlocked(p.x,p.z,o)||dist(p,n)<dist(o,n)+.25||!freeOfActors(o,p.x,p.z,0,.64))continue;
   let clear=true;for(let j=1;j<=Math.ceil(radius/.14);j++){const t=j/Math.ceil(radius/.14),q={x:o.x+(p.x-o.x)*t,z:o.z+(p.z-o.z)*t};if(onRoad(q.x,q.z)||!crossingExitOpen(o,f,q,o,peers)){clear=false;break;}}
   if(clear)opts.push({p,score:Math.abs(p[along]-c[along])*.65+f.sign*(p[axis]-c[axis])*.18-radius*.15});
  }
  opts.sort((a,b)=>b.score-a.score);
  if(opts.length){o.exitYield={f,p:opts[0].p,until:speechClock+4};o.yieldExitCooldown=speechClock+12;if(o.conversation)endConversation(o.conversation);o.pocketWaitUntil=0;o.streetGesture=null;crossingExitAudit.yields++;break;}
 }
}
function crossingExitYieldTick(n,dt){
 const y=n.exitYield;if(!y)return false;
 if(speechClock>y.until||dist(n,y.p)<.12||onRoad(n.x,n.z)){n.exitYield=null;return false;}
 if(n.crossingFlow?.entered){n.exitYield=null;return false;}
 crossingExitStep(n,y.f,y.p,dt);n.state='Освобождает выход с перехода';return true;
}
function crossingFinishRoute(n,f){
 const {c,axis,sign}=f;
 // Consume only the portion of the original route that belongs to THIS crossing.
 // Later turns and other crosswalks must never be discarded.
 if(Number.isInteger(f.exitIndex)&&f.path===n.path){
  const idx=Math.min(f.exitIndex,n.path.length);if(idx>0)n.path.splice(0,idx);
 }else{
  while(n.path?.length&&!n.path[0].kind&&trafficCrossingFor(n.path[0],.15)===c&&onRoad(n.path[0].x,n.path[0].z))n.path.shift();
 }
 while(n.path?.length&&!n.path[0].kind&&dist(n,n.path[0])<.7)n.path.shift();
 const p=n.path?.[0];
 if(p&&!p.kind){
  const join=route(n,p);
  if(join.length&&!join.some(q=>onRoad(q.x,q.z)&&trafficCrossingFor(q,.15)===c)){
   n.path.splice(0,1,...join);crossingStabilityAudit.routeResumes++;
  }else if(n.task?.point){
   const replanned=planCitizen(n,n.task);
   if(replanned?.length&&!replanned.slice(0,5).some(q=>onRoad(q.x,q.z)&&trafficCrossingFor(q,.15)===c))n.path=replanned;
  }
 }
 n.crossingFlow=null;n.crossingExit=null;n.crossingStall=0;n.motionWatch=null;n.crossingRetryAt=speechClock+4;clearCrossingWait(n);crossingExitAudit.cleared++;crossingFlowAudit.completed++;trafficAudit.completedCrossings=(trafficAudit.completedCrossings||0)+1;
}
function crossingFarExitTick(n,f,dt){
 const {c,axis,sign,lane}=f,u=sign*(n[axis]-c[axis]),road=onRoad(n.x,n.z);
 f.evacuating=true;f.entered=true;clearCrossingWait(n);
 if(road)n.crossingExit={crossing:c,node:trafficCrossingNodes.get(c),x:n.x,z:n.z,flow:true};else n.crossingExit=null;
 n.state='Освобождает выход с перехода';n.stuck=n.gridlock=0;
 if(!road&&u>=6.15&&(Math.abs(n[f.along]-c[f.along])>=.9||u>=7.25||f.exitStall>2.5)){crossingFinishRoute(n,f);return true;}
 if(!f.exitPath?.length||f.exitRetryAt<=speechClock&&f.exitStall>1.1){
  if(!(f.exitRetryAt>speechClock)){
   f.exitRetryAt=speechClock+.9+(n.id%5)*.12;f.exitStall=0;
   f.exitPath=crossingExitSearch(n,f,crowdPeers(n,n.x,n.z,0,8));
   if(f.exitPath?.length)crossingExitAudit.detours++;
   else{crossingExitAudit.blocked++;crossingExitYieldRequest(n,f);}
  }
 }
 while(f.exitPath?.length&&dist(n,f.exitPath[0])<.075)f.exitPath.shift();
 const p=f.exitPath?.[0];
 let moved=p?crossingExitStep(n,f,p,dt):0;
 if(!moved){
  f.exitStall=(f.exitStall||0)+dt;f.totalExitStall=(f.totalExitStall||0)+dt;n.walkVelocity=0;
  if(!road&&u>=5.15&&f.totalExitStall>5){crossingStabilityAudit.stalledExits++;crossingFinishRoute(n,f);return true;}
  if(f.exitStall>.55&&!(f.yieldRetry>speechClock)){f.yieldRetry=speechClock+.8;crossingExitYieldRequest(n,f);}
 }else{f.exitStall=0;f.totalExitStall=0;}
 return true;
}


// Build 201: a motion-based watchdog, independent of the current task and crossing state.
// A real red light is not a jam. All recovery movement is collision checked.
const pedestrianRecoveryAudit={started:0,finished:0,searchFailed:0,taskReplans:0,roadEscapes:0,staleCleared:0};
let pedestrianRecoveryFrame=-1,pedestrianRecoveryBudget=0;
function pedestrianRecoveryClear(n,p,from,people,roadStart){
 if(buildingAt(p)||blocked(p.x,p.z,n,true)||trafficWalkBlocked(p.x,p.z,n))return false;
 if(onRoad(p.x,p.z)&&(!roadStart||!onRoad(from.x,from.z)))return false;
 return people.every(o=>modertonCrowdGap(dist(from,crowdBody(o)),dist(p,crowdBody(o)),o===player?.58:BODY_SPACE));
}
function pedestrianRecoverySearch(n,c,people,roadStart){
 const step=.26,N=49,R=24,start=R*N+R,origin={x:n.x,z:n.z},parents=new Int16Array(N*N).fill(-1),queue=[start];
 const pt=k=>({x:origin.x+(k%N-R)*step,z:origin.z+(Math.floor(k/N)-R)*step});
 parents[start]=start;
 const axis=c?.axis==='x'?'z':'x',along=axis==='x'?'z':'x';
 const sign=c?Math.sign(n[axis]-c[axis])||1:0;
 let best=-1,bestScore=-Infinity;
 for(let i=0;i<queue.length&&i<1550;i++){
  const k=queue[i],p=pt(k),d=dist(origin,p);
  if(k!==start&&!onRoad(p.x,p.z)&&d>=.85&&people.every(o=>dist(p,crowdBody(o))>=.68)){
   const clearance=c?Math.max(0,sign*(p[axis]-c[axis])-5)+.45*Math.abs(p[along]-c[along]):d;
   const score=Math.min(clearance,4)*1.5-d*.35;
   if(score>bestScore){best=k;bestScore=score;}
   if(d>=1.4&&(!c||clearance>=2.4)&&(!roadStart||!onRoad(p.x,p.z))){best=k;break;}
  }
  for(const off of [1,-1,N,-N]){
   const j=k+off;if(j<0||j>=parents.length||parents[j]>=0||Math.abs(off)===1&&Math.floor(k/N)!==Math.floor(j/N))continue;
   const q=pt(j),mid={x:(p.x+q.x)*.5,z:(p.z+q.z)*.5};
   if(!pedestrianRecoveryClear(n,q,p,people,roadStart)||!pedestrianRecoveryClear(n,mid,p,people,roadStart))continue;
   parents[j]=k;queue.push(j);
  }
 }
 if(best<0)return null;
 const result=[];for(let k=best;k!==start;k=parents[k])result.push(pt(k));return result.reverse();
}
function pedestrianRecoveryFinish(n){
 const old=n.pedestrianRescue,task=old?.task;
 n.pedestrianRescue=null;n.crossingFlow=null;n.crossingExit=null;n.exitYield=null;n.crossingStall=0;
 n.crossingRetryAt=speechClock+2.5;clearCrossingWait(n);n.motionWatch=null;n.crowdWatch=n.crowdPass=null;
 n.stuck=n.gridlock=n.crowdWaitAge=0;n.pocketWaitUntil=n.crowdYieldUntil=n.streetYieldUntil=0;
 releaseGates(n);
 if(task?.point&&typeof planCitizen==='function'){
  const planned=planCitizen(n,task);
  if(planned?.length){n.path=planned;n.task=task;n.arrived=false;n.think=1;pedestrianRecoveryAudit.taskReplans++;}
  else{n.path=[];n.task=null;n.arrived=false;n.think=.2+(n.id%9)*.08;}
 }else{n.path=[];n.task=null;n.arrived=false;n.think=.2+(n.id%9)*.08;}
 n.state='Продолжает маршрут';pedestrianRecoveryAudit.finished++;
}
function pedestrianRecoveryTick(n,dt){
 if(n.floor||n.liftRide||n.stairWalk||n.seated||n.lying||buildingAt(n)||activeTalk?.n===n){n.motionWatch=null;n.pedestrianRescue=null;return false;}
 const road=onRoad(n.x,n.z),c=n.crossingFlow?.c||n.crossingExit?.crossing||trafficCrossingFor(n,3.8);
 if(!c&&!road&&!n.pedestrianRescue){n.motionWatch=null;return false;}
 const f=n.crossingFlow,wait=n.trafficWaitPoint;
 // Red and genuinely occupied crossings can wait; completed walkers and unassigned pedestrians cannot.
 const legalWait=!road&&!f?.entered&&(wait?.entry?!!trafficPedestrianBlock(n,wait.entry):false);
 if(legalWait&&!n.pedestrianRescue){n.motionWatch=null;return false;}
 if(!n.motionWatch)n.motionWatch={x:n.x,z:n.z,at:speechClock};
 const w=n.motionWatch;if(dist(n,w)>.32){w.x=n.x;w.z=n.z;w.at=speechClock;}
 if(!n.pedestrianRescue){
  const threshold=road?3.8:f?.entered?2.8:5.5;
  if(speechClock-w.at<threshold)return false;
  if(pedestrianRecoveryFrame!==speechClock){pedestrianRecoveryFrame=speechClock;pedestrianRecoveryBudget=2;}
  if(pedestrianRecoveryBudget<=0||n.rescueRetryAt>speechClock)return false;
  pedestrianRecoveryBudget--;n.rescueRetryAt=speechClock+.8+n.id%7*.12;
  const path=pedestrianRecoverySearch(n,c,crowdPeers(n,n.x,n.z,0,8),road);
  if(!path){
   pedestrianRecoveryAudit.searchFailed++;
   if(!road){ // Release a frozen sidewalk task, then let the normal scheduler select a new route.
    n.crossingFlow=null;n.crossingExit=null;n.exitYield=null;n.crossingRetryAt=speechClock+3;clearCrossingWait(n);
    n.pocketWaitUntil=n.crowdYieldUntil=n.streetYieldUntil=0;n.streetGesture=null;n.crowdWatch=null;
    if(n.conversation)endConversation(n.conversation);
    releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.think=0;n.motionWatch=null;pedestrianRecoveryAudit.staleCleared++;
   }
   return false;
  }
  n.pedestrianRescue={path,task:n.task,c,roadStart:road,lastMove:speechClock};n.crossingFlow=null;n.exitYield=null;
  if(!road)n.crossingExit=null;else pedestrianRecoveryAudit.roadEscapes++;
  clearCrossingWait(n);if(n.conversation)endConversation(n.conversation);
  n.pocketWaitUntil=n.crowdYieldUntil=n.streetYieldUntil=0;n.streetGesture=n.idleGesture=null;n.seated=n.lying=null;
  pedestrianRecoveryAudit.started++;
 }
 const rescue=n.pedestrianRescue;
 if(road)n.crossingExit={crossing:rescue.c,node:rescue.c?trafficCrossingNodes.get(rescue.c):trafficNearNode(n),recovering:true,x:n.x,z:n.z};
 else n.crossingExit=null;
 while(rescue.path.length&&dist(n,rescue.path[0])<.065)rescue.path.shift();
 if(!rescue.path.length){if(!road){pedestrianRecoveryFinish(n);return true;}n.pedestrianRescue=null;n.motionWatch=null;return false;}
 const p=rescue.path[0],len=dist(n,p),m=Math.min(len,dt*Math.max(1.40,n.speed||1.45)),a=Math.atan2(p.x-n.x,p.z-n.z);
 const people=crowdPeers(n,n.x,n.z,0,1.8);let moved=false;
 for(const off of [0,.18,-.18,.36,-.36,.7,-.7]){
  const h=a+off,q={x:n.x+Math.sin(h)*m,z:n.z+Math.cos(h)*m};
  if(dist(q,p)>=len||!pedestrianRecoveryClear(n,q,n,people,rescue.roadStart)||!pedestrianRecoveryClear(n,{x:(n.x+q.x)*.5,z:(n.z+q.z)*.5},n,people,rescue.roadStart))continue;
  n.x=q.x;n.z=q.z;n.angle=n.crowdHeading=h;n.phase+=m*5;n.walkVelocity=m/dt;updateCrowdCell(n);rescue.lastMove=speechClock;moved=true;break;
 }
 if(!moved){
  n.walkVelocity=0;
  if(speechClock-rescue.lastMove>1.2){n.pedestrianRescue=null;n.motionWatch={x:n.x,z:n.z,at:speechClock-5};if(!road)n.crossingExit=null;return false;}
 }
 n.state='Обходит затор';return true;
}


// Build 207: explicitly reach the sidewalk approach before stepping onto the zebra.
// Unlike on the road, a planned approach may briefly step back to get around a pole.
const crossingApproachAudit={searches:0,detours:0,aligned:0,waits:0,alternativeLanes:0};
let crossingApproachFrame=-1,crossingApproachBudget=0;
function crossingApproachAligned(n,f){
 const u=f.sign*(n[f.axis]-f.c[f.axis]);
 return u>=-5.43&&u<=-4.95&&Math.abs(n[f.along]-f.c[f.along]-f.lane)<=.14;
}
function crossingApproachClear(n,a,b,people){
 const len=dist(a,b),steps=Math.max(1,Math.ceil(len/.075));
 for(let i=1;i<=steps;i++){
  const t=i/steps,p={x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t};
  if(onRoad(p.x,p.z)||buildingAt(p)||blocked(p.x,p.z,n)||trafficWalkBlocked(p.x,p.z,n))return false;
  for(const o of people){const q=crowdBody(o);if(!modertonCrowdGap(dist(a,q),dist(p,q),o===player?.58:BODY_SPACE))return false;}
 }
 return true;
}
function crossingApproachSearch(n,f,goal,people){
 const step=.24,N=45,R=22,start=R*N+R,origin={x:n.x,z:n.z},prev=new Int16Array(N*N).fill(-1),queue=[start];
 prev[start]=start;
 const pt=k=>({x:origin.x+(k%N-R)*step,z:origin.z+(Math.floor(k/N)-R)*step});
 let end=-1;
 for(let i=0;i<queue.length&&i<1250;i++){
  const k=queue[i],p=pt(k);
  if(dist(p,goal)<=.48&&crossingApproachClear(n,p,goal,people)){end=k;break;}
  for(const off of [1,-1,N,-N,N+1,N-1,-N+1,-N-1]){
   const j=k+off;if(j<0||j>=prev.length||prev[j]>=0||Math.abs(j%N-k%N)>1)continue;
   const q=pt(j);if(!crossingApproachClear(n,p,q,people))continue;prev[j]=k;queue.push(j);
  }
 }
 if(end<0)return null;
 const path=[];for(let k=end;k!==start;k=prev[k])path.push(pt(k));path.reverse();path.push(goal);
 const result=[];let a=n,i=0;
 while(i<path.length){let best=i;for(let j=Math.min(path.length-1,i+8);j>i;j--)if(crossingApproachClear(n,a,path[j],people)){best=j;break;}result.push(path[best]);a=path[best];i=best+1;}
 return result;
}
function crossingApproachWalk(n,f,target,dt){
 const near=crowdPeers(n,n.x,n.z,0,7);
 if(dist(n,target)<.045){f.approachPath=null;n.walkVelocity=0;return 0;}
 if(f.approachGoal&&dist(f.approachGoal,target)>.48){f.approachPath=null;f.approachGoal=null;}
 while(f.approachPath?.length&&dist(n,f.approachPath[0])<.06)f.approachPath.shift();
 if(!f.approachPath?.length){
  if(crossingApproachClear(n,n,target,near))f.approachPath=[target];
  else if(!(f.approachRetry>speechClock)){
   if(crossingApproachFrame!==speechClock){crossingApproachFrame=speechClock;crossingApproachBudget=2;}
   if(crossingApproachBudget>0){
    crossingApproachBudget--;f.approachRetry=speechClock+.65+(n.id%5)*.13;crossingApproachAudit.searches++;
    f.approachPath=crossingApproachSearch(n,f,target,near);
    if(f.approachPath?.length)crossingApproachAudit.detours++;
   }
  }
  f.approachGoal={...target};
 }
 const p=f.approachPath?.[0];
 if(!p){crossingApproachAudit.waits++;return 0;}
 const len=dist(n,p),m=Math.min(len,Math.max(1.15,n.speed||1.45)*dt);
 if(m<.001)return 0;
 const angle=Math.atan2(p.x-n.x,p.z-n.z),q={x:n.x+Math.sin(angle)*m,z:n.z+Math.cos(angle)*m};
 if(!crossingApproachClear(n,n,q,near)){
  f.approachPath=null;crossingApproachAudit.waits++;return 0;
 }
 n.x=q.x;n.z=q.z;n.angle=n.crowdHeading=angle;updateCrowdCell(n);
 return m;
}

function crossingFlowTick(n,dt){
 let f=n.crossingFlow;
 if(crossingExitYieldTick(n,dt))return true;
 if(n.floor||n.liftRide||buildingAt(n)||!n.path?.length&&!f?.entered){n.crossingFlow=null;clearCrossingWait(n);return false;}
 if(f&&f.path!==n.path&&!f.entered){n.crossingFlow=null;f=null;}
 if(!f){if(n.crossingRetryAt>speechClock||n.crossingExit&&onRoad(n.x,n.z))return false;const intent=crossingFlowIntent(n);if(!intent||!crossingFlowStart(n,intent))return false;f=n.crossingFlow;}
 const {c,axis,along,sign,lane}=f,node=trafficCrossingNodes.get(c);
 if(activeTalk?.n===n&&!f.entered){n.crossingFlow=null;return false;}
 if(n.conversation)endConversation(n.conversation);
 n.pocketWaitUntil=n.crowdYieldUntil=n.streetYieldUntil=0;n.crowdPass=n.crowdWatch=null;n.stuck=n.gridlock=n.crowdWaitAge=0;
 if(onRoad(n.x,n.z)&&!f.entered){f.entered=true;crossingFlowAudit.entered++;citizenAudit.crossings++;}
 if(f.entered&&(f.evacuating||sign*(n[axis]-c[axis])>=4.35))return crossingFarExitTick(n,f,dt);
 const exit=crossingFlowPoint(c,axis,sign*6.05,lane),edge=crossingFlowPoint(c,axis,-sign*4.92,lane);
 if(f.entered)n.crossingExit={crossing:c,node,x:exit.x,z:exit.z,flow:true};
 const signal=node?trafficCrossingSignal(node,c):null,blockedEntry=trafficPedestrianBlock(n,edge);
 const green=(!signal||signal.axis==='ped'&&signal.left>=1.2)&&!blockedEntry;
 let target,approaching=false;
 if(f.entered){target=exit;clearCrossingWait(n);n.state='Переходит по зебре';f.admit=true;}
 else{
  const peers=crowdPeers(n,n.x,n.z,0,12).filter(o=>o.crossingFlow?.c===c&&o.crossingFlow.sign===sign&&!o.crossingFlow.entered&&Math.abs(o.crossingFlow.lane-lane)<.12);
  const ahead=peers.filter(o=>sign*(o[axis]-n[axis])>.15||Math.abs(o[axis]-n[axis])<=.15&&o.id<n.id).length;
  const p=stableCrossingQueueTarget(n,f,ahead);
  const aligned=crossingApproachAligned(n,f);f.admit=green&&ahead===0&&aligned;
  if(f.admit){target=exit;f.approachPath=null;if(n.trafficWait)crossingFlowAudit.greenReleased++;clearCrossingWait(n);n.state='Выходит на зебру';crossingApproachAudit.aligned++;}
  else{approaching=true;target=p;
   if(ahead===0){const u=Math.min(-5.08,Math.max(-5.28,sign*(n[axis]-c[axis])));target=crossingFlowPoint(c,axis,sign*u,lane);}
   if(blocked(target.x,target.z,n,true)||onRoad(target.x,target.z)){target={x:n.x,z:n.z};crossingStabilityAudit.stableWaits++;}
   n.trafficWait=(n.trafficWait||0)+dt;n.trafficWaitPoint={crossing:c,node,entry:edge,reason:green?'queue':blockedEntry?.reason||'red'};
   n.state=green?(ahead?'Продвигается в очереди':'Подходит к зебре'):blockedEntry?.reason==='vehicle'?'Пропускает машины':'Ожидает зелёный свет';if(!green)crossingFlowAudit.signalWait++;}
 }
 const moved=approaching?crossingApproachWalk(n,f,target,dt):crossingFlowStep(n,f,target,dt);n.phase+=moved*5;n.walkVelocity=moved/Math.max(dt,.001);
 if(!f.entered&&moved<.001&&green&&f.admit){n.state='Ищет проход к зебре';}
 if(!f.entered&&moved>.001&&approaching)f.lastProgress=speechClock;
 if(moved<.008)pedestrianWaitFacing(n,c,edge,sign);else n.waitFacing=null;
 const forward=sign*(n[axis]-c[axis]);if(forward>(f.forwardBest??-Infinity)+.08){f.forwardBest=forward;f.lastProgress=speechClock;}if(moved>.002){if(!f.entered)crossingFlowAudit.queueMoves++;}else crossingFlowAudit.physicalWait++;
 if(!f.entered&&onRoad(n.x,n.z)){f.entered=true;n.crossingExit={crossing:c,node,x:exit.x,z:exit.z,flow:true};clearCrossingWait(n);crossingFlowAudit.entered++;citizenAudit.crossings++;}
 if(f.entered&&speechClock-f.lastProgress>7&&onRoad(n.x,n.z)){n.crossingFlow=null;n.crossingExit={crossing:c,node,x:exit.x,z:exit.z,recovering:true,sign,resumeFlow:f};n.crossingStall=2;crossingStabilityAudit.keptDirection++;return trafficFinishCrossing(n,dt);}
 if(!f.entered&&green&&speechClock-f.lastProgress>10&&!(f.nextLaneCheck>speechClock)){f.nextLaneCheck=speechClock+8;const alternate=(Math.abs(lane)<.5?.76:.25)*Math.sign(lane);const q=crossingFlowPoint(c,axis,sign*Math.max(-5.28,sign*(n[axis]-c[axis])),alternate);if(crossingFlowLaneValid(n,f,alternate)&&freeOfActors(n,q.x,q.z,0,.64)&&dist(n,q)<1.5){f.lane=alternate;f.approachPath=null;f.approachGoal=null;f.lastProgress=speechClock;crossingApproachAudit.alternativeLanes++;}}
 if(!f.entered&&speechClock-f.startedAt>160&&green&&speechClock-f.lastProgress>20){n.crossingFlow=null;clearCrossingWait(n);n.crossingRetryAt=speechClock+8;crossingFlowAudit.abandoned++;return false;}
 return true;
}

function clearCrossingWait(n){
 n.trafficWait=0;n.trafficWaitPoint=null;n.waitFacing=null;
}

// Face the actual crossing direction. Body turns smoothly in humanPose; the head can scan traffic.
function pedestrianWaitFacing(n,c,entry,sign=0){
 if(!c)return;
 const axis=c.axis==='x'?'z':'x';
 const direction=sign||-Math.sign(n[axis]-c[axis])||Math.sign((entry?.[axis]??c[axis])-n[axis])||1;
 n.angle=axis==='x'?(direction>0?Math.PI/2:-Math.PI/2):(direction>0?0:Math.PI);
 n.waitFacing=n.angle;
}

function waitAtCrossing(n,goal,dt){
 if(n.floor||n.liftRide||buildingAt(n)||onRoad(n.x,n.z)){
  clearCrossingWait(n);return false;
 }
 const ahead=crossingAhead(n,goal);
 const block=ahead?trafficPedestrianBlock(n,ahead.p):null;
 let wait=block&&ahead.distance<=.45?{...block,crossing:ahead.crossing,entry:ahead.p}:null;
 // A queue can extend beyond this actor's lookahead. Match the crossing and the direction of travel.
 if(!wait&&(!ahead||block)){
  const crossing=ahead?.crossing||trafficCrossingFor(n,7);
  if(crossing){
   const forward=ahead?.p||goal,dx=forward.x-n.x,dz=forward.z-n.z,len=Math.hypot(dx,dz)||1;
   for(const other of crowdPeers(n,n.x,n.z,0,1.18)){
    const queued=other.trafficWaitPoint;
    if(!queued?.entry||queued.crossing!==crossing||!other.trafficWait)continue;
    const x=other.x-n.x,z=other.z-n.z;
    if((x*dx+z*dz)/len<=.23||Math.abs(x*dz-z*dx)/len>=.58)continue;
    const stillBlocked=trafficPedestrianBlock(n,queued.entry);
    if(stillBlocked){wait={...stillBlocked,crossing,entry:ahead?.p||queued.entry};break;}
   }
  }
 }
 if(!wait){clearCrossingWait(n);return false;}
 n.trafficWait=(n.trafficWait||0)+dt;n.trafficWaitPoint=wait;
 n.walkVelocity=0;n.crowdPass=null;n.crowdWatch=null;n.stuck=n.gridlock=n.crowdWaitAge=0;
 pedestrianWaitFacing(n,wait.crossing,wait.entry);n.state=wait.reason==='red'?'Ожидает зелёный свет':'Пропускает машины';
 citizenAudit.trafficWaits++;
 return true;
}
function crossingLanding(n,c,sign,previous=null){
 const across=c.axis==='x'?'z':'x',along=across==='z'?'x':'z',turn=across==='z'?sign:-sign;
 for(const lane of [.52,.68,.35,.18,0,-.35,-.52]){
  const p={x:c.x,z:c.z};
  p[along]+=turn*lane;p[across]+=sign*5.46;
  if(previous&&dist(p,previous)<.18||onRoad(p.x,p.z)||blocked(p.x,p.z,n))continue;
  const edge={...p,[across]:c[across]+sign*4.94};
  if(blocked(edge.x,edge.z,n)||!crosswalkAt(edge.x,edge.z,.83))continue;
  if(previous&&(!freeOfActors(n,p.x,p.z,0,.60)||!freeOfActors(n,edge.x,edge.z,0,.52)))continue;
  return p;
 }
 return null;
}
function withinCrossingRecovery(e,x,z){
 const center=e.crossing||e.origin,dx=Math.abs(x-center.x),dz=Math.abs(z-center.z);
 return e.crossing?.axis==='x'?dx<=4.5&&dz<=7.8:e.crossing?.axis==='z'?dz<=4.5&&dx<=7.8:dx<=7.8&&dz<=7.8;
}
let crossingSearchAt=-1,crossingSearches=0;
function crossingRecoveryPath(n,e){
 const step=.34,range=24,size=range*2+1,start=range*size+range;
 const queue=[start],parents=new Int16Array(size*size).fill(-1),origin={x:n.x,z:n.z};
 parents[start]=start;
 const point=k=>({x:origin.x+(k%size-range)*step,z:origin.z+(Math.floor(k/size)-range)*step});
 // Keep only physical obstacles near this short diversion. The movement step checks the live scene again.
 const carsNear=cars.map(trafficCarPose).filter(p=>dist(p,origin)<13);
 const people=crowdPeers(n,n.x,n.z,0,10).filter(o=>o===player||!o.crossingExit||o.crossingStall>1.2)
  .map(o=>({body:crowdBody(o),gap:o===player?.58:BODY_SPACE}));
 function clear(p){
  if(!withinCrossingRecovery(e,p.x,p.z)||buildingAt(p)||blocked(p.x,p.z,n,true))return false;
  for(const car of carsNear)if(trafficPointInCar(p,car,.28)&&
     (!trafficPointInCar(origin,car,.28)||dist(p,car)<=dist(origin,car)+.002))return false;
  return people.every(o=>modertonCrowdGap(dist(origin,o.body),dist(p,o.body),o.gap));
 }
 const priority=[];
 // Prefer completing the original crossing when two curbs are equally reachable.
 const dx=e.x-origin.x,dz=e.z-origin.z;
 const x=dx<0?-1:1,z=dz<0?-size:size;
 if(Math.abs(dx)>Math.abs(dz))priority.push(x,z,-z,-x);else priority.push(z,x,-x,-z);
 let end=-1;
 for(let i=0;i<queue.length&&i<950;i++){
  const k=queue[i],p=point(k);
  if(k!==start&&!onRoad(p.x,p.z)){end=k;break;}
  for(const off of priority){
   const j=k+off;
   if(j<0||j>=parents.length||parents[j]>=0||
      Math.abs(off)===1&&Math.floor(k/size)!==Math.floor(j/size))continue;
   const q=point(j);
   if(!clear(q)||!clear({x:(p.x+q.x)*.5,z:(p.z+q.z)*.5}))continue;
   parents[j]=k;queue.push(j);
  }
 }
 if(end<0)return null;
 const result=[];
 for(let k=end;k!==start;k=parents[k])result.push(point(k));
 return result.reverse();
}
function recoverCrossing(n,e){
 if(e.retryAt>speechClock)return;
 if(crossingSearchAt!==speechClock){crossingSearchAt=speechClock;crossingSearches=0;}
 if(crossingSearches>=2)return;
 crossingSearches++;
 e.recovering=true;
 e.retryAt=speechClock+.8+n.id%5*.1;
 const path=crossingRecoveryPath(n,e);
 if(!path)return;
 e.escape=path;e.progress=null;n.crowdPass=null;
 trafficAudit.crossingDetours=(trafficAudit.crossingDetours||0)+1;
}
function trafficFinishCrossing(n,dt){
 if(n.floor||n.liftRide||!onRoad(n.x,n.z)){n.crossingExit=null;return false;}
 let e=n.crossingExit;
 if(!e){
  const c=trafficCrossingFor(n);
  if(c){
   const across=c.axis==='x'?'z':'x',offset=n[across]-c[across];
   const routePoint=n.path.find(p=>!p.kind&&Math.abs(p[across]-n[across])>.18);
   const direction=routePoint?Math.sign(routePoint[across]-n[across]):0;
   const sign=direction||(Math.abs(offset)>4.2?Math.sign(offset):0)||
    Math.sign(c.axis==='x'?Math.cos(n.angle||0):Math.sin(n.angle||0))||1;
   const p=crossingLanding(n,c,sign)||{x:c.x+(c.axis==='z'?sign*5.46:sign*.52),z:c.z+(c.axis==='x'?sign*5.46:-sign*.52)};
   e=n.crossingExit={crossing:c,node:trafficNearNode(c),...p,sign};
  }else{
   // A resident stranded outside the paint, including from a restored save, also needs a way off the road.
   e=n.crossingExit={origin:{x:n.x,z:n.z},node:trafficNearNode(n),x:n.x,z:n.z,recovering:true};
  }
  n.crossingStall=0;
 }
 if(e.crossing){const c=e.crossing,axis=c.axis==='x'?'z':'x',along=axis==='z'?'x':'z',sign=e.sign||Math.sign(e[axis]-c[axis]);if(sign&&sign*(n[axis]-c[axis])>=4.0){n.crossingFlow={...e.resumeFlow,c,axis,along,sign,lane:Math.max(-.76,Math.min(.76,n[along]-c[along])),path:e.resumeFlow?.path||n.path,entered:true,evacuating:true};return crossingFarExitTick(n,n.crossingFlow,dt);}}
 clearCrossingWait(n);
 if(e.recovering&&!e.escape?.length||!e.recovering&&n.crossingStall>=1.35)recoverCrossing(n,e);
 while(e.escape?.length&&dist(n,e.escape[0])<.071&&onRoad(e.escape[0].x,e.escape[0].z))e.escape.shift();
 const goal=e.escape?.[0]||e,len=dist(n,goal);
 if(len>.015){
  const step=Math.min(len,Math.max(1.25,n.speed||1.45)*dt);
  const moved=crowdStep(n,(goal.x-n.x)/len*step,(goal.z-n.z)/len*step,goal,dt,Boolean(e.escape?.length));
  n.phase+=moved*5;
 }
 const left=dist(n,goal);
 if(e.progress?.goal!==goal)e.progress={goal,best:len};
 n.crossingStall+=dt;
 if(left<e.progress.best-.105){e.progress.best=left;n.crossingStall=0;}
 if(e.escape?.length&&n.crossingStall>1.7)recoverCrossing(n,e);
 n.state=e.recovering?'Освобождает проезжую часть':'Завершает переход';
 n.stuck=n.gridlock=0;
 if(!onRoad(n.x,n.z)){
  n.crossingExit=null;n.crossingStall=0;
  while(n.path.length&&!n.path[0].kind){
   const next=n.path[0];
   if(!(e.crossing&&trafficCrossingFor(next)===e.crossing||
        e.recovering&&onRoad(next.x,next.z)||dist(n,next)<.75))break;
   n.path.shift();
  }
  if(e.recovering&&n.path[0]&&!n.path[0].kind){
   const reconnect=route(n,n.path[0]);
   if(reconnect.length)n.path.splice(0,1,...reconnect);
  }
  trafficAudit.completedCrossings=(trafficAudit.completedCrossings||0)+1;
 }
 return true;
}
function trafficGuest(c){const n={id:10000+c.id,name:'Гость · водитель '+(c.id+1),color:rgb(['657e8e','765f52','65745c','3e4c66'][c.id%4]),skin:rgb(['bf9473','936b51','d1a88d','b67e59'][c.id%4]),x:c.slot.x,z:c.slot.z+2.0,floor:0,angle:Math.PI/2,speed:1.35+c.id%4*.09,phase:0,life:{returnHome:false},work:{building:null},path:[],task:null,seated:null,arrived:false,stage:'order',wait:0,retry:0,stuck:0,state:'Приехал из другого города',car:c,paid:false,ate:false};n.appearance=citizenProfile(n,c.id+401);n.appearance.hair=rgb(['3b302b','604b37','342b29','6e5039'][c.id%4]);n.pose={x:n.x,z:n.z,heading:n.angle,walk:0,phase:n.appearance.phase,ground:actorGround(n)};n.civilianAppearance=n.appearance;citizenModels.set(n,[[],[]]);return n;}
function trafficGuestPlan(n,stage){const b=mcdonalds;let task=null;if(stage==='order'||stage==='pickup'){if(!publicHours(b))return false;const pts=[-4.6,-1.6,1.6,4.6].map((x,i)=>({x:b.x+x,z:b.z+.78,service:i}));const p=pts.find(p=>mcdServer(p.service)&&!blocked(p.x,p.z,{...p,floor:0},true)&&stationFree(n,{b,f:0},p));if(!p)return false;task={b,f:0,point:p,mode:'mcdOrder',state:stage==='order'?'Заказывает еду':'Забирает заказ'};}else if(stage==='wait'){const pts=servicePoints(b,'mcdPickup').filter(p=>stationFree(n,{b,f:0},p)).sort((a,c)=>dist(n,a)-dist(n,c));if(!pts.length)return false;task={b,f:0,point:pts[0],mode:'mcdOrder',state:'Ждёт приготовления заказа'};}else if(stage==='meal'){if(!publicHours(b))return false;const seat=b.tables.filter(t=>t.f===0).flatMap(t=>t.seats).find(s=>stationFree(n,{b,f:0},s.point));if(!seat)return false;task={b,f:0,point:{...seat.point,diningSeat:seat},mode:'mcdMeal',state:'Ест в McDonald’s'};}else{task={b:null,f:0,point:{x:n.car.slot.x,z:n.car.slot.z+2.0},mode:'return',state:'Возвращается к автомобилю'};}
 const p=planCitizen(n,task);if(!p)return false;n.task=task;n.path=p.length?p:[{x:task.point.x,z:task.point.z}];n.stage=stage;n.arrived=false;n.wait=0;n.nextSeatTry=0;n.stuck=0;n.retry=0;n.state=task.state;return true;}
function beginTrafficVisit(c){if(!publicHours(mcdonalds)){c.returnReady=true;return;}const n=trafficGuest(c);c.visitor=n;trafficVisitors.push(n);updateCrowdCell(n);trafficGuestPlan(n,'order');}
function endTrafficVisit(n){const c=n.car;if(n.paid&&!n.ate)c.driverWallet+=citizenMenu[n.dish]?.price||0;releaseGates(n);const idx=trafficVisitors.indexOf(n);if(idx>=0)trafficVisitors.splice(idx,1);n.liftRide=true;updateCrowdCell(n);const cache=gpuCitizens.get(n);if(cache)for(const models of cache)for(const m of models)if(m)releaseCitizenMesh(m);gpuCitizens.delete(n);citizenModels.delete(n);c.visitor=null;c.returnReady=true;c.parkWait=1;}
function trafficVisitorTick(n,dt){
 if(stablePedestrianTick(n,dt)||holdCitizenForTalk(n)||waitForCrowdPass(n))return;
 if(n.stage==='return'){
  const last=n.returnProgress;
  if(!last||dist(n,last)>.75)n.returnProgress={x:n.x,z:n.z,at:trafficClock};
  else if(trafficClock-last.at>80&&!onRoad(n.x,n.z)){endTrafficVisit(n);return;}
 }if(!publicHours(mcdonalds)&&n.stage!=='return'){n.seated=null;releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.stage='return';}if(n.arrived){n.wait+=dt;
 if(n.stage==='order'&&n.wait>4){if(!n.paid){if(!mcdServer(n.task?.point?.service)){n.arrived=false;n.task=null;n.retry=1;return;}const choices=citizenMenu.map((dish,i)=>({dish,i})).filter(v=>v.dish.price<=n.car.driverWallet).sort((a,b)=>Math.abs(a.dish.food-(90-n.car.driverFood))-Math.abs(b.dish.food-(90-n.car.driverFood)));const item=choices[0];if(!item){n.arrived=false;n.task=null;n.stage='return';return;}n.car.driverWallet-=item.dish.price;n.dish=item.i;n.paid=true;n.readyAt=trafficClock+10+n.car.id%9;trafficAudit.orders++;venueAudit.orders++;cityAudio?.event('register',n,'people',.7,10);}if(n.wait>=(n.nextSeatTry||0)){n.nextSeatTry=n.wait+1.5;if(trafficGuestPlan(n,'wait'))return;if(trafficClock>=(n.readyAt||0)&&trafficGuestPlan(n,'pickup'))return;}}
 else if(n.stage==='wait'&&trafficClock>=(n.readyAt||0)){if(n.wait>=(n.nextSeatTry||0)){n.nextSeatTry=n.wait+1.5;if(trafficGuestPlan(n,'pickup'))return;}}
 else if(n.stage==='pickup'&&n.wait>2){if(!n.collected){if(!mcdServer(n.task?.point?.service)){n.arrived=false;n.task=null;n.retry=1;return;}n.collected=true;serviceAudit.pickups++;}if(n.wait>=(n.nextSeatTry||0)){n.nextSeatTry=n.wait+1.5;if(trafficGuestPlan(n,'meal'))return;}}
 else if(n.stage==='meal'&&n.wait>20+n.car.id%9){if(!n.ate){n.car.driverFood=clamp(n.car.driverFood+(citizenMenu[n.dish]?.food||25),0,100);n.ate=true;trafficAudit.meals++;venueAudit.meals++;cityAudio?.event('dish',n,'people',.65,9);}n.seated=null;if(trafficGuestPlan(n,'return'))return;n.arrived=false;n.task=null;n.stage='return';}
 else if(n.stage==='return'){endTrafficVisit(n);return;}if(['order','wait','pickup'].includes(n.stage)&&n.wait>80){n.arrived=false;n.task=null;n.stage='return';}return;}
 if(!n.path.length){clearCrossingWait(n);n.retry-=dt;if(n.retry<=0){n.retry=1.8;if(!trafficGuestPlan(n,n.stage)){n.stuck+=1.8;if(n.stuck>100&&n.stage!=='return'){n.stage='return';n.stuck=0;}}}return;}
 locomotionShortcut(n);const p=n.path[0],l=dist(n,p),arrivalRadius=n.path.length===1&&!p.kind&&!p.crowdDetour&&!p.parkingDetour?.16:.075;if(l<arrivalRadius){if(p.kind==='gateStart'&&!gateAcquire(n,p))return;if(p.kind==='gateEnd')releaseGates(n);n.path.shift();if(p.yieldPocket){beginCrowdPocketWait(n);return;}if(!n.path.length){n.arrived=true;n.wait=0;if(n.stage==='meal')n.seated=n.task.point.diningSeat||null;}return;}
 if(waitAtCrossing(n,p,dt)||openPathDoors(n,p))return;const step=Math.min(l,n.speed*dt),dx=(p.x-n.x)/l*step,dz=(p.z-n.z)/l*step;if(steerAroundParking(n,step,p))return;if(trafficPedWait(n,{x:n.x+dx,z:n.z+dz}))return;const moved=crowdStep(n,dx,dz,p,dt);n.phase+=moved*5;n.stuck=(l-dist(n,p))/dt<.08?n.stuck+dt:Math.max(0,n.stuck-dt*2);if(n.stuck>1.65&&!p.kind&&replanCrowdTask(n))return;if(n.stuck>2.3&&resolveCrowdJam(n,p))return;if(n.stuck>10){releaseGates(n);n.path=[];n.retry=1;n.stuck=0;} }
let trafficPlanTick=0;function trafficUpdate(dt){if(dt<=0)return;trafficClock+=dt;trafficRefreshCrossers();trafficPlanTick+=dt;if(trafficPlanTick>=.6){trafficPlanTick=0;for(const c of cars)c.driverFood=Math.max(0,c.driverFood-.02);const candidates=cars.filter(c=>c.mode==='lane'&&!c.slot&&c.edge!==parkingEdge&&trafficClock>=c.nextMeal).sort((a,b)=>dist(trafficCarPose(a),mcdonalds)-dist(trafficCarPose(b),mcdonalds));for(const c of candidates){if(trafficParking.every(p=>p.owner))break;trafficReserveParking(c);}}rebuildTrafficCarIndex();for(const c of cars){advanceCar(c,dt);indexTrafficCar(c);}for(const n of [...trafficVisitors])trafficVisitorTick(n,dt);}
function trafficSnapshot(){
 return {clock:trafficClock,cars:cars.map(c=>({
  id:c.id,edge:c.edge.id,next:c.next?.id??null,s:c.s,mode:c.mode,slot:c.slot?.id??null,
  actualSpeed:c.actualSpeed,roll:c.roll,rng:c.rng,nextMeal:c.nextMeal,wallet:c.driverWallet,food:c.driverFood,
  returnReady:c.returnReady,parkWait:c.parkWait,parkingWait:c.parkingWait,plan:c.plan.map(e=>e.id),
  retreating:c.retreating,turnStopped:c.turnStopped,reentryAt:c.reentryAt,retryRetreatAt:c.retryRetreatAt,
  holdingForWalkers:c.holdingForWalkers,backoff:c.turnBackoff?{owner:c.turnBackoff.owner.id,target:c.turnBackoff.target}:null,
  guest:c.visitor?{
   x:c.visitor.x,z:c.visitor.z,stage:c.visitor.stage,paid:c.visitor.paid,collected:!!c.visitor.collected,
   readyAt:c.visitor.readyAt||0,ate:c.visitor.ate,dish:c.visitor.dish
  }:null
 }))};
}
const initialTraffic=trafficSnapshot();
function restoreTrafficGuest(c,g){
 if(!g||typeof g!=='object'){c.returnReady=true;return;}
 const n=trafficGuest(c);
 if(Number.isFinite(g.x)&&Number.isFinite(g.z)&&!blocked(g.x,g.z,{x:g.x,z:g.z,floor:0},true)){
  n.x=g.x;n.z=g.z;
 }
 n.stage=['order','wait','pickup','meal','return'].includes(g.stage)?g.stage:'return';
 n.paid=g.paid===true;n.collected=g.collected===true||n.stage==='meal';n.ate=g.ate===true;
 n.readyAt=safeCitizenNumber(g.readyAt,trafficClock,0,trafficClock+30);
 n.dish=Math.floor(safeCitizenNumber(g.dish,0,0,citizenMenu.length-1));
 c.visitor=n;trafficVisitors.push(n);
}
function restoreTraffic(data){
 trafficCarIndexReady=false;
 for(const n of [...trafficVisitors])endTrafficVisit(n);
 for(const n of trafficNodes)n.owner=null;
 for(const p of trafficParking)p.owner=null;
 const entries=Array.isArray(data?.cars)?data.cars:[];
 trafficClock=safeCitizenNumber(data?.clock,0,0,1e9);trafficPlanTick=0;
 const records=[];
 for(const c of cars){
  const raw=entries[c.id],initial=initialTraffic.cars[c.id];
  const v=raw?.id===c.id&&Number.isInteger(raw.edge)&&trafficEdges[raw.edge]?raw:initial;
  const edge=trafficEdges[v.edge],slot=Number.isInteger(v.slot)?trafficParking[v.slot]:null;
  records[c.id]=v;
  Object.assign(c,{
   edge,mode:'lane',curve:null,next:null,slot:null,visitor:null,returnReady:false,turnBackoff:null,
   retreating:false,holdingForWalkers:false,turnStopped:0,retryRetreatAt:0,mergeS:0,brake:false,
   reentryAt:safeCitizenNumber(v.reentryAt,0,0,trafficClock+2),
   s:safeCitizenNumber(v.s,Math.min(initial.s,edge.len),0,edge.len),actualSpeed:safeCitizenNumber(v.actualSpeed,0,0,c.speed),
   roll:safeCitizenNumber(v.roll,0,-1e9,1e9),rng:Number.isInteger(v.rng)?v.rng>>>0:initial.rng,
   nextMeal:safeCitizenNumber(v.nextMeal,trafficClock+initial.nextMeal,0,trafficClock+360),
   driverWallet:safeCitizenNumber(v.wallet,initial.wallet,0,1e7),driverFood:safeCitizenNumber(v.food,initial.food,0,100),
   parkWait:safeCitizenNumber(v.parkWait,0,0,10),parkingWait:safeCitizenNumber(v.parkingWait,0,0,9),
   plan:(Array.isArray(v.plan)?v.plan.slice(0,trafficEdges.length):[]).filter(Number.isInteger).map(i=>trafficEdges[i]).filter(Boolean)
  });
  c.smoke.length=0;c.emit=0;
  if(slot&&!slot.owner){c.slot=slot;slot.owner=c;}
  if(v.mode==='turn'&&Number.isInteger(v.next)&&!edge.b.owner){
   const curve=trafficTurns.get(edge.id+':'+v.next);
   if(curve){
    c.mode='turn';c.next=trafficEdges[v.next];c.curve=curve;c.s=safeCitizenNumber(v.s,0,0,curve.len);
    c.retreating=v.retreating===true;c.holdingForWalkers=v.holdingForWalkers===true;
    c.turnStopped=safeCitizenNumber(v.turnStopped,0,0,60);
    c.retryRetreatAt=safeCitizenNumber(v.retryRetreatAt,0,0,trafficClock+2);
    edge.b.owner=c;
   }
  }else if(c.slot&&['parked','parkIn','parkOut'].includes(v.mode)){
   c.edge=parkingEdge;c.mode=v.mode;
   if(v.mode==='parked'){c.s=0;c.actualSpeed=0;restoreTrafficGuest(c,v.guest);}
   else{
    c.curve=trafficParkCurve(c,v.mode==='parkOut');c.s=safeCitizenNumber(v.s,0,0,c.curve.len);
    if(v.mode==='parkOut')c.mergeS=parkingEdge.p0.x-(c.slot.x-10);
   }
  }
 }
 // An old save contains fewer vehicles. Place newly introduced cars on clear
 // lanes after restoring the existing traffic; do not overlap a saved vehicle.
 if(entries.length&&entries.length<cars.length){
  const placed=cars.filter(c=>c.id<entries.length);
  for(const c of cars.filter(c=>c.id>=entries.length)){
   const pool=[c.edge,...(c.id%3===0?suburbanTrafficEdges:cityTrafficEdges),...trafficEdges];
   let chosen=null;
   for(const e of pool){for(const ratio of [.35,.65,.5,.2,.8]){
    const s=e.len*ratio,p=trafficLanePose(e,s);
    if(placed.every(other=>dist(p,trafficCarPose(other))>=6.5)){chosen={e,s};break;}
   }if(chosen)break;}
   if(chosen){c.edge=chosen.e;c.s=chosen.s;c.plan=[];c.actualSpeed=0;}
   placed.push(c);
  }
 }
 for(const c of cars){
  const saved=records[c.id].backoff;
  if(c.mode!=='lane'||!Number.isInteger(saved?.owner))continue;
  const owner=cars[saved.owner];
  if(owner&&owner===c.edge.b.owner&&owner.edge===c.edge&&Number.isFinite(saved.target))
   c.turnBackoff={owner,target:clamp(saved.target,0,c.edge.len)};
 }
 rebuildCrowd();trafficRefreshCrossers();
}
function trafficPanel(){panel(`<h2>Транспорт · ИИ</h2><p>Постоянных машин: ${cars.length} · приезжие водители: ${cars.length} · жителей города: ${npcs.length}</p><p>В движении: ${cars.filter(c=>c.actualSpeed>.1).length} · парковка: ${trafficParking.filter(p=>p.owner).length}/${trafficParking.length} · гостей в ресторане: ${trafficVisitors.length}</p><p>Повороты: ${trafficAudit.turns} · проезды прямо: ${trafficAudit.straight}<br>Парковки: ${trafficAudit.parking} · заказы: ${trafficAudit.orders} · обеды: ${trafficAudit.meals} · выезды: ${trafficAudit.merges}</p><p>Светофоры: ${trafficNodes.filter(n=>n.out.length>=3).length} перекрёстков, ${trafficHeads.filter(h=>h.axis!=='ped').length} автомобильных и ${trafficHeads.filter(h=>h.axis==='ped').length} пешеходных головок. Мигающий зелёный предупреждает о завершении перехода.</p><button id="backTraffic">Назад</button>`);$('backTraffic').onclick=showMenu;}

// Character models: local-space smooth meshes, deterministic wardrobe and articulated gait.
const citizenModels=new Map();
const uniformAudit={putOn:0,takenOff:0,cpuModels:0,gpuModels:0};
const uniformStaff=[...mcdStaff,...bankStaff,...auroraStaff,...pharmacyStaff,...shawarmaStaff];
function uniformProfile(n){
 const p=n.civilianAppearance,b=n.work.building;
 if(b.shawarma)return {...p,uniform:'shawarma',shirt:rgb('333b3d'),accent:rgb('dba65c'),pants:rgb('232a2b'),shoe:rgb('1f2526'),kind:3,bag:false,garment:'plain'};
 if(b.pharmacy)return {...p,uniform:'pharmacy',shirt:rgb('f4f5f1'),accent:rgb('25845a'),pants:rgb('344d45'),shoe:rgb('e4e9e5'),kind:3,bag:false,garment:'plain'};
 if(b.aurora){
  return {...p,uniform:'aurora',cashier:Boolean(n.auroraStation.lane),
   shirt:rgb('ffc528'),accent:rgb('bd2434'),pants:rgb('282b30'),shoe:rgb('20232a'),
   kind:3,bag:false};
 }
 if(b.mcd){const manager=n.job==='администратор зала';return {...p,uniform:manager?'mcdManager':'mcd',shirt:rgb(manager?'7a3136':'353c3b'),pants:rgb('292d31'),shoe:rgb('202528'),accent:rgb('ffbc0d'),kind:manager?0:3,bag:false};}return {...p,uniform:'bank',shirt:rgb(n.job==='менеджер отделения'?'263341':'303e48'),pants:rgb('303841'),shoe:rgb('24282c'),accent:rgb('73b844'),kind:0,bag:false};}
function syncUniform(n){if(!n.workAppearance)return false;const b=n.work.building,h=b.business,inside=buildingAt(n)===b,shift=minutes>=n.shiftStart&&minutes<n.shiftEnd,opening=n.keyholder&&h.phase==='staff'&&minutes<n.shiftStart;const on=inside&&(shift||opening)&&h.phase!=='closed';if(on===n.inUniform)return false;n.inUniform=on;n.appearance=on?n.workAppearance:n.civilianAppearance;uniformAudit[on?'putOn':'takenOff']++;return true;}
function syncUniforms(){for(const n of uniformStaff)syncUniform(n);}

const shadeColor=(c,k)=>c.map(v=>clamp(v*k,0,1));
function baseCitizenProfile(n,i){let h=0;for(const ch of n.name)h=(Math.imul(h,31)+ch.charCodeAt(0))>>>0;const r=()=>{h=(Math.imul(h,1664525)+1013904223)>>>0;return h/4294967296};const pickLocal=a=>a[Math.floor(r()*a.length)];return {height:.94+r()*.13,build:.91+r()*.15,hair:rgb(pickLocal(['382b26','5b4030','302c2a','947650','6b5142','211e20','a68c69'])),style:i%5,pants:rgb(pickLocal(['344456','424748','59574c','304456','696b70','3d5053'])),shoe:rgb(pickLocal(['34383b','53504b','b9b9af','26323b'])),eye:rgb(pickLocal(['574633','4d645e','657988','473b32'])),shirt:n.color,skin:n.skin,kind:i%4,glasses:i%7===1||i%7===4,bag:i%6===3,phase:r()*6.28};}
// 35 authored looks: seven garment constructions, five palettes and face profiles each.
const citizenLooks=[
 ['Рубашка и жилет','vest',['596d83','84694e','476c65','685b82','8b5d5a']],
 ['Спортивная куртка','track',['395e8b','a34f47','4e7962','6a607f','b08548']],
 ['Свитер с высоким воротом','knit',['ad8a6d','4d6c77','936b86','727e52','b6a183']],
 ['Джинсовая куртка','denim',['537fa0','5b6c83','46667b','758c9a','40546c']],
 ['Поло','polo',['e0d8c1','537d70','975b59','637ca0','a88c4d']],
 ['Куртка с карманами','utility',['827451','5c7365','4c5566','976e54','797986']],
 ['Кардиган','cardigan',['7c6460','657e89','8d7796','6c8262','b29977']]
].flatMap(([name,garment,colors],group)=>colors.map((color,j)=>({id:group*5+j+1,name,garment,color,accent:['e0d6c6','405566','d4bda0','b8c8be','eee0c9'][(j+group)%5],style:(j+group)%5,hair:['362923','78553a','29272b','ac8b60','63463d'][(j+2*group)%5],face:j,glasses:(j+group)%3===0,bag:(j+2*group)%5===1,beard:(j===3&&group%2===0),shoe:['343b40','a9a79d','59463b','3c4f62','d1c8b6'][(j+group)%5]})));
function classicCitizenProfile(n,i){const p=baseCitizenProfile(n,i);const k=i>=201?i-201:i;const idx=Math.floor((k+1)*35/200)-1;if(Math.floor((k+1)*35/200)===Math.floor(k*35/200)||!citizenLooks[idx])return p;const v=citizenLooks[idx];return {...p,lookId:v.id,lookName:v.name,garment:v.garment,accent:rgb(v.accent),shirt:rgb(v.color),hair:rgb(v.hair),style:v.style,face:v.face,glasses:v.glasses,bag:false,beard:v.beard,shoe:rgb(v.shoe),kind:v.garment==='polo'?3:0};}
// Smooth elliptical cross sections. rings = [height, half-width, half-depth, front offset].
const hairCuts=[
 [0,.005,.012,0,.12],[0,.009,.031,.010,.34],[1,.012,.045,.027,.30],[1,.014,.025,-.022,.26],
 [2,.016,.037,.009,.67],[2,.011,.023,.014,.40],[1,.010,.048,-.034,.16],[3,.013,.029,0,.38],
 [3,.016,.043,.033,.55],[3,.018,.027,-.025,.68],[4,.011,.016,.008,.29],[4,.017,.031,-.025,.51]
];
const outfitCuts=[
 ['denim',1.07,1.02,0],['hood',1.12,1.13,0],['cardigan',.98,.99,0],['polo',.95,.92,3],
 ['knit',1.06,1.04,0],['track',1.00,.92,0],['vest',1.08,.98,3],['utility',1.12,1.07,0],
 ['linen',1.03,1.08,3],['overshirt',1.16,1.09,0],['henley',.94,1.02,0],['tunic',1.09,1.04,0],
 ['bomber',1.15,1.00,0],['sweater',1.11,1.06,0],['blazer',1.04,.96,0],['jersey',.96,.90,3]
];
const outfitColors=['48677c','6a7461','ac805b','7b5252','b67c77','596286','8a7959','556462','446d68','5f4c73','9b9e86','685d50','b28956','384b62','88604c','596344','91727d','5e7789','866267','486065'];
// Distinct silhouettes share the scalp geometry and use a small number of
// coarse shapes, so hairstyles stay recognizable at all model detail levels.
const feminineFirstNames=new Set([
 'Марина','София','Ирина','Анна','Лиза','Вера','Мила','Юлия','Нина','Кира','Ева','Оля','Таисия','Лена','Алиса',
 ...firstNames.slice(firstNames.indexOf('Агата'))
]);
const shortHairShapes=['buzz','fade','part','quiff','crop','curls','slick','undercut','waves','tail','shag','bun'];
const longHairShapes=['bob','lob','layers','pixie','curls','pony','highPony','braid','twinBraids','bun','doubleBun','swept','waves','long'];
function citizenProfile(n,i){
 const p=classicCitizenProfile(n,i);
 const hairId=(i*137+23)%300,outfitId=(i*149+11)%320;
 const shapes=feminineFirstNames.has(n.name.split(' ')[0])?longHairShapes:shortHairShapes;
 const hairShape=shapes[(i*29+Math.floor(i/7))%shapes.length];
 const h=hairCuts[hairId%12],variation=Math.floor(hairId/12);
 const taper=variation%5,length=Math.floor(variation/5);
 const [style,thickness,rise,part,wave]=h;
 const cut=outfitCuts[outfitId%16],tone=Math.floor(outfitId/16);
 const [garment,shoulders,legFit,kind]=cut;
 return {...p,hairId,outfitId,style,hairShape,garment,shoulders,legFit,kind,
  face:p.face??(i%5),hairFit:{thickness:thickness+taper*.0019,rise:rise+length*.0045,
   part:part+((taper-2)*.0045),wave:wave+length*.066,drop:length*.008+taper*.0024},
  shirt:rgb(outfitColors[(tone+(outfitId%16)*7)%20]),
  accent:rgb(outfitColors[(tone*3+(outfitId%16)*3+8)%20]),
  pants:rgb(['323c48','4c4d4a','576067','454d44','766754','55505e'][(tone+outfitId%16)%6])};
}
function humanLoft(out,rings,c,N=12){const p=[],ns=[];for(let i=0;i<rings.length;i++){const [y,rx,rz,cz=0]=rings[i],lo=rings[Math.max(0,i-1)],hi=rings[Math.min(rings.length-1,i+1)],dy=hi[0]-lo[0]||1;for(let j=0;j<N;j++){let a=j*2*Math.PI/N,co=Math.cos(a),si=Math.sin(a),dx=(hi[1]-lo[1])*co/dy,dz=((hi[2]-lo[2])*si+(hi[3]||0)-(lo[3]||0))/dy,nx=co/Math.max(rx,.001),nz=si/Math.max(rz,.001);p.push([rx*co,y,rz*si+cz]);ns.push(norm([nx,-(nx*dx+nz*dz),nz]));}}const emit=(a,b,d)=>{for(const i of [a,b,d])out.push(...p[i],...ns[i],...c,0)};for(let i=0;i<rings.length-1;i++)for(let j=0;j<N;j++){let a=i*N+j,b=i*N+(j+1)%N;emit(a,b,a+N);emit(b,b+N,a+N);}}
function humanOval(out,x,y,z,rx,ry,rz,c,N=12,M=8){const p=[],ns=[];for(let i=0;i<=M;i++){let a=-Math.PI/2+Math.PI*i/M;for(let j=0;j<N;j++){let b=j*2*Math.PI/N,dx=Math.cos(a)*Math.cos(b),dy=Math.sin(a),dz=Math.cos(a)*Math.sin(b);p.push([x+rx*dx,y+ry*dy,z+rz*dz]);ns.push(norm([dx/rx,dy/ry,dz/rz]));}}const emit=(a,b,d)=>{for(const i of [a,b,d])out.push(...p[i],...ns[i],...c,0)};for(let i=0;i<M;i++)for(let j=0;j<N;j++){let a=i*N+j,b=i*N+(j+1)%N;emit(a,b,a+N);emit(b,b+N,a+N);}}
// Hair and skin share a single skull profile and angular grid at every LOD.
const skullRings=[[1.485,.006,.015,.018],[1.50,.040,.045,.013],[1.53,.073,.072,.005],[1.57,.091,.085,.001],[1.62,.096,.088,-.002],[1.67,.089,.083,-.008],[1.71,.062,.061,-.01],[1.733,.014,.018,-.008],[1.736,.001,.001,-.008]];
function hairline(style,az){const front=Math.sin(az),f=Math.max(0,front),back=Math.max(0,-front);const sides=1-f;const sideY=[1.620,1.615,1.607,1.558,1.613][style],frontY=[1.674,1.675,1.662,1.671,1.678][style];return sideY+(frontY-sideY)*Math.pow(f,.65)-[.038,.045,.04,.045,.046][style]*back+(style===1?.010*Math.cos(az)*f:style===2?.008*Math.cos(az*2)*f:0);}
function skullSection(y){for(let i=1;i<skullRings.length;i++){const a=skullRings[i-1],b=skullRings[i];if(y<=b[0]){const t=clamp((y-a[0])/(b[0]-a[0]),0,1);return a.slice(1).map((v,j)=>v+(b[j+1]-v)*t);}}return skullRings.at(-1).slice(1);}
function citizenHairCut(style,fit,N,az){
 const f=Math.sin(az),cx=Math.cos(az),front=Math.max(0,f),back=Math.max(0,-f);
 const flow=fit?.wave??.22,sweep=fit?.part||0;
 const temple=Math.pow(Math.abs(cx),5)*(.32+.68*front);
 const fringe=Math.pow(front,4)*Math.max(0,Math.sin(az*3.3+sweep*55))*(.005+flow*.012);
 return clamp(hairline(style,az)+.011+temple*.010-fringe-(fit?.drop||0)*back*.90
  +sweep*cx*front+(N>12?Math.sin(az*11+sweep*170)*.0035:0),1.495,1.709);
}
function humanScalp(out,p,rings,N,col){
 const base=[];
 humanLoft(base,rings,col,N);
 const [style,fit]=hairDimensions(p);
 const cuts=Array.from({length:N},(_,j)=>citizenHairCut(style,fit,N,j*2*Math.PI/N)+.003);
 const hair=p.hair.map((c,i)=>clamp(c*.93+(i===0?.012:.007),0,1));
 const push=(poly,color)=>{
  for(let i=1;i+1<poly.length;i++)for(const v of [poly[0],poly[i],poly[i+1]])out.push(...v.slice(0,6),...color,0);
 };
 function slice(poly,distances,sign){
  const loop=[];
  for(let i=0;i<3;i++){
   const j=(i+1)%3,a=distances[i]*sign,b=distances[j]*sign;
   if(a>=0)loop.push(poly[i]);
   if(a*b<0){
    const t=a/(a-b);
    loop.push(poly[i].map((v,k)=>v+(poly[j][k]-v)*t));
   }
  }
  return loop;
 }
 for(let i=0;i<base.length;i+=30){
  const cell=Math.floor(i/60)%N,next=(cell+1)%N;
  const columns=i%60===0?[cell,next,cell]:[next,next,cell];
  const d=columns.map((column,j)=>base[i+j*10+1]-cuts[column]);
  if(d.every(v=>v<0)){
   out.push(...base.slice(i,i+30));
   continue;
  }
  const poly=[base.slice(i,i+10),base.slice(i+10,i+20),base.slice(i+20,i+30)];
  if(d.every(v=>v>=0))push(poly,hair);
  else{push(slice(poly,d,-1),col);push(slice(poly,d,1),hair);}
 }
}
const hairShapeFits={
  buzz:[0,.004,.005,0],fade:[0,.007,.011,0],part:[1,.013,.021,0],quiff:[1,.023,.062,0],
  crop:[2,.014,.014,0],curls:[2,.025,.035,.010],slick:[1,.012,.012,0],
  undercut:[0,.012,.048,0],waves:[2,.019,.035,.020],tail:[1,.012,.021,0],
  shag:[3,.019,.026,.027],bun:[4,.013,.02,0],bob:[3,.016,.024,.028],lob:[3,.018,.028,.033],
  layers:[3,.021,.028,.033],pixie:[1,.011,.018,0],pony:[1,.013,.021,0],
  highPony:[1,.014,.028,0],braid:[1,.013,.022,0],twinBraids:[1,.013,.020,0],
  doubleBun:[1,.013,.022,0],swept:[2,.014,.038,.006],long:[3,.018,.029,.038]
};
function hairDimensions(p){
 const shape=p.hairShape,shapeFit=hairShapeFits[shape];
 if(p.uniform==='mcd')return [0,null];
 if(!shapeFit)return [p.style??0,p.hairFit];
 const [style,thickness,rise,drop]=shapeFit;
 return [style,{...p.hairFit,thickness,rise,drop,part:shape==='slick'?-.025:p.hairFit?.part}];
}
function humanHair(out,p,N,M){
 const capped=p.uniform==='mcd',[style,fit]=hairDimensions(p);
 const thickness=fit?.thickness??[.010,.016,.014,.016,.012][style];
 const rise=fit?.rise??[.010,.026,.020,.016,.013][style];
 const sweep=fit?.part||0,flow=fit?.wave??.22,backLength=fit?.drop||0;
 const rows=N<=7?[0,.53,.86]:N<=12?[0,.21,.55,.87]:[0,.08,.30,.56,.77,.92];
 const verts=[],colors=[],normals=[];
 const profile=N<=7?skullRings.filter((_,i)=>[0,2,4,6,8].includes(i)):skullRings;
 function section(y){
  if(N>7)return skullSection(y);
  for(let i=1;i<profile.length;i++)if(y<=profile[i][0]){
   const a=profile[i-1],b=profile[i],t=clamp((y-a[0])/(b[0]-a[0]),0,1);
   return a.slice(1).map((v,j)=>v+(b[j+1]-v)*t);
  }
  return profile.at(-1).slice(1);
 }
 function vertex(t,az){
  const f=Math.sin(az),cx=Math.cos(az),front=Math.max(0,f);
  const edge=citizenHairCut(style,fit,N,az);
  const y=edge+(1.736-edge)*t;
  const [rx,rz,cz]=section(y);
  const crown=Math.sin(t*Math.PI*.72),lock=Math.sin(az*(style===2?7:5)-t*(2.6+sweep*32)+.75*style);
  const lift=mixHair(.0018,Math.max(.0048,thickness*(.46+.28*front)*(.83+flow*.26*lock)),clamp(t*3.7,0,1));
  const top=capped?.006:rise*(.20+.61*front+.23*cx*Math.sign(sweep||1));
  const offset=clamp(sweep*crown*t*.40,-lift*.44,lift*.44);
  const pnt=[(rx+lift*(1.-t*.64))*cx+offset,y+top*crown*t,cz+(rz+lift*(1.-t*.64))*f];
  const colorScale=.84+.17*t+.084*lock*(.34+flow)*Math.sin(t*Math.PI*.91);
  const color=p.hair.map((v,i)=>clamp(v*colorScale+(i===0?.018:.012)*t,0,1));
  return [pnt,color,norm([cx*(1.-t*.82),.14+t*t*2.1,f*(1.-t*.82)])];
 }
 for(const t of rows)for(let j=0;j<N;j++){
  const [v,c,n]=vertex(t,j*2*Math.PI/N);
  verts.push(v);colors.push(c);normals.push(n);
 }
 function emit(a,b,c){
  if(Math.hypot(...cross(verts[b].map((v,i)=>v-verts[a][i]),verts[c].map((v,i)=>v-verts[a][i])))<1e-9)return;
  for(const i of [a,b,c])out.push(...verts[i],...normals[i],...colors[i],0);
 }
 for(let r=0;r<rows.length-1;r++)for(let j=0;j<N;j++){
  const a=r*N+j,b=r*N+(j+1)%N;
  emit(a,b,a+N);emit(b,b+N,a+N);
 }
 const last=(rows.length-1)*N,top=verts.length;
 const peak=capped?.006:rise*.57;
 verts.push([clamp(sweep*.25,-.004,.004),1.736+peak,-.007]);colors.push(p.hair.map(v=>clamp(v*1.03+.014,0,1)));normals.push([0,1,0]);
 for(let j=0;j<N;j++)emit(last+j,last+(j+1)%N,top);
 if(!capped)appendHairSilhouette(out,p,N,sweep);
}
function appendHairSilhouette(out,p,N,sweep){
 const shape=p.hairShape;
 const lock=(x,y,z,rx,ry,rz,tone=1)=>humanOval(out,x,y,z,rx,ry,rz,shadeColor(p.hair,tone),N<=7?5:7,3);
 if(['bob','lob','layers','waves','long','shag'].includes(shape)){
  const length={bob:.09,lob:.13,layers:.16,waves:.12,long:.205,shag:.075}[shape];
  lock(0,1.54-length*.33,-.076,.10,length,.050);
  for(const side of [-1,1])lock(side*.077,1.54-length*.29,-.056,.043,length*.86,.052,side===1?1.04:.95);
 }else if(['pony','highPony','tail'].includes(shape)){
  const height=shape==='highPony'?1.68:shape==='pony'?1.60:1.57;
  lock(-sweep*.22,height-.085,-.119,.039,shape==='tail'?.095:.142,.048);
  lock(0,height+.015,-.111,.031,.026,.025,.79);
 }else if(shape==='braid'||shape==='twinBraids'){
  const centers=shape==='braid'?[0]:[-.077,.077];
  for(const x of centers)for(let i=0;i<(N<=7?3:4);i++)lock(x+(i%2?-.009:.009),1.53-i*.063,-.117,.031,.048,.032,i%2?.94:1.07);
 }else if(shape==='bun'||shape==='doubleBun'){
  for(const x of shape==='bun'?[0]:[-.068,.068])lock(x,shape==='bun'?1.658:1.726,-.095,.045,.045,.045);
 }else if(shape==='curls'){
  const count=N<=7?4:7;
  for(let i=0;i<count;i++){const a=i*Math.PI*2/count;lock(.062*Math.cos(a),1.711+.011*(i%2),.057*Math.sin(a),.035,.038,.035,i%2?.94:1.06);}
 }
}
function mixHair(a,b,t){return a+(b-a)*t;}
function makeHuman(p,lod){const N=lod===0?9:lod===1?6:4,M=lod===0?5:lod===1?4:3,body=[],head=[],upperArm=[],lowerArm=[],hand=[],upperLeg=[],lowerLeg=[],shoe=[];const cloth=p.shirt,trim=shadeColor(cloth,.70),skin=p.skin,oval=(o,x,y,z,a,b,c,col,n=N,m=M)=>humanOval(o,x,y,z,a,b,c,col,Math.min(n,lod===0?8:lod===1?5:4),Math.min(m,lod===0?5:lod===1?3:2)),loft=(o,r,c)=>humanLoft(o,lod===2&&r.length>4?r.filter((_,i)=>i===0||i===r.length-1||i===Math.floor(r.length/2)):r,c,N);
 const torso=[[.80,.035,.045],[.83,.133,.090],[.89,.156,.101],[.99,.145,.097],[1.10,.148,.105],[1.25,.181,.111],[1.34,.199,.091],[1.39,.168,.075],[1.43,.073,.054],[1.44,.025,.035]];
 const shoulders=p.uniform?1:p.shoulders||1;
 loft(body,torso.map(([y,x,z])=>[y,x*(1+(shoulders-1)*clamp((y-.93)/.39,0,1)),z]),cloth);
 if(lod===0){
  // Tint the existing vertices around folds and shoulders, with no extra cloth geometry.
  for(let i=0;i<body.length;i+=10){
   const x=body[i],y=body[i+1],z=body[i+2];
   const waist=1-clamp(Math.abs(y-.99)/.21,0,1);
   const gather=Math.sin(x*89+y*27+z*13)*waist*.055;
   const seam=.064*Math.pow(clamp((Math.abs(x)-.095)/.105,0,1),2);
   const shoulder=.068*clamp((y-1.24)/.17,0,1);
   const yStripe=.5+.5*Math.cos(y*113);
   const knit=!p.uniform&&(p.garment==='knit'||p.garment==='sweater');
   const track=!p.uniform&&(p.garment==='track'||p.garment==='jersey');
   const stripe=track&&Math.abs(x)>.132?.13:yStripe*(knit?.073:.009);
   const tone=1+gather+shoulder-seam+stripe;
   for(let c=6;c<9;c++)body[i+c]=clamp(body[i+c]*tone,0,1);
  }
 }
 const torsoEnd=body.length;
 // Clip painted details to each existing triangle, so no floating boxes or rods remain at any LOD.
 function patch(x0,x1,y0,y1,col,depth=.0018,side=1){if(lod===2)return;const clip=(poly,k,v,sign)=>{const res=[];for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length],da=(a[k]-v)*sign,db=(b[k]-v)*sign;if(da>=0)res.push(a);if((da>=0)!==(db>=0)){const t=da/(da-db);res.push(a.map((x,i)=>x+(b[i]-x)*t));}}return res;};for(let i=0;i<torsoEnd;i+=30){let poly=[body.slice(i,i+10),body.slice(i+10,i+20),body.slice(i+20,i+30)];if(side*poly.reduce((a,v)=>a+v[5],0)<.12)continue;for(const [k,v,sign] of [[0,x0,1],[0,x1,-1],[1,y0,1],[1,y1,-1]]){poly=clip(poly,k,v,sign);if(poly.length<3)break;}for(let j=1;j<poly.length-1;j++)for(const v of [poly[0],poly[j],poly[j+1]])body.push(v[0],v[1],v[2]+side*depth,v[3],v[4],v[5],...col,0);}}
 loft(body,[[.79,.025,.035],[.81,.134,.090],[.87,.157,.105],[.94,.145,.097],[.96,.11,.075]],p.pants);oval(body,0,1.455,0,.052,.09,.052,skin);
 const accent=p.accent||trim,garment=p.garment||(['denim','hood','cardigan','polo'][p.kind]||'plain');
 if(p.uniform==='mcd'||p.uniform==='mcdManager'){
 const gold=p.accent;patch(-.057,.057,1.375,1.425,shadeColor(cloth,.65));patch(-.016,.016,1.28,1.375,shadeColor(cloth,.67));
 // Small gold twin arches on left chest: paint follows the actual torso surface.
 for(const cx of [-.111,-.085])for(let k=0;k<5;k++){const xx=cx-.013+k*.0065,yy=1.285+Math.sin(k*Math.PI/4)*.024;patch(xx-.00325,xx+.00325,1.278,yy,gold);}
 patch(.067,.132,1.257,1.285,rgb('dedfd8'));patch(.079,.122,1.267,1.272,rgb('535c59'),.0032);
 if(p.uniform==='mcdManager')patch(-.009,.009,1.05,1.27,shadeColor(cloth,.75));
 }else if(p.uniform==='aurora'){
  const red=p.accent,cream=rgb('fff5dc'),ink=rgb('392028'),badge=p.cashier?red:ink;
  // Collar, sleeve trim, name badge and monogram use the same shirt surface at every detail level.
  patch(-.069,.069,1.385,1.428,red);
  patch(-.017,.017,1.287,1.388,shadeColor(cloth,.80));
  patch(-.006,.006,1.321,1.330,cream,.003);
  patch(.064,.144,1.263,1.307,cream);
  patch(.068,.140,1.291,1.302,badge,.003);
  patch(.079,.129,1.274,1.279,ink,.003);
  for(const side of [-1,1]){
   for(let row=0;row<5;row++){
    const spread=.025-row*.004,y=1.252+row*.013;
    patch(-.098-spread,-.098-spread+.009,y,y+.013,red,.0018,side);
    patch(-.098+spread-.009,-.098+spread,y,y+.013,red,.0018,side);
   }
   patch(-.115,-.081,1.278,1.287,red,.0026,side);
  }
  patch(-.123,.123,1.200,1.219,red,.0018,-1);
 }else if(p.uniform==='shawarma'){
 const a=p.accent;patch(-.145,.145,.96,1.23,rgb('202a2c'));patch(-.075,.075,1.37,1.428,a);patch(-.145,-.118,1.21,1.38,rgb('202a2c'));patch(.118,.145,1.21,1.38,rgb('202a2c'));patch(-.07,.07,1.13,1.19,a);patch(.06,.135,1.27,1.30,rgb('e8e7de'));
 }else if(p.uniform==='pharmacy'){
 const green=p.accent,white=rgb('f8faf6');patch(-.075,.075,1.37,1.428,green);patch(-.012,.012,.99,1.37,shadeColor(cloth,.79));patch(-.145,.145,.975,1.00,green);patch(.065,.143,1.245,1.294,green);patch(.071,.137,1.25,1.289,white,.003);patch(.08,.127,1.27,1.278,green,.004);patch(-.118,-.085,1.25,1.32,green);patch(-.137,-.066,1.27,1.30,green,.003);for(const a of [-.105,.105]){patch(a-.045,a+.045,1.06,1.113,shadeColor(cloth,.87));patch(a-.045,a+.045,1.109,1.12,green,.003);}
 }else if(p.uniform==='bank'){
 const white=rgb('f0f1ec'),green=p.accent,lapel=shadeColor(cloth,1.23);
 for(let i=0;i<(lod===0?12:6);i++){const step=lod===0?.02:.04,y=1.16+i*step,half=.012+i*step*.29;patch(-half,half,y,y+step,white);patch(-half-.021,-half-.001,y,y+step,lapel);patch(half+.001,half+.021,y,y+step,lapel);}
 patch(-.013,.013,1.19,1.355,green,.0034);patch(-.020,.020,1.355,1.377,green,.0034);
 patch(.077,.141,1.255,1.288,rgb('e5e9e4'));patch(.083,.104,1.261,1.282,green,.0034);patch(.111,.135,1.270,1.275,rgb('384940'),.0034);
 patch(-.007,.007,.99,1.14,shadeColor(cloth,.68));
 }else if(['linen','overshirt','tunic','henley','bomber','blazer','jersey','sweater'].includes(garment)){
  const open=garment==='overshirt'||garment==='bomber'||garment==='blazer';
  patch(-.061,.061,1.38,1.43,shadeColor(cloth,.77));
  if(open||garment==='henley')patch(-.010,.010,open?1.01:1.24,1.39,accent);
  if(garment==='jersey')patch(-.145,.145,1.17,1.20,accent);
  if(garment==='linen'||garment==='overshirt'||garment==='blazer')patch(.066,.126,1.22,1.268,shadeColor(cloth,.83));
  if(garment==='bomber'||garment==='sweater'||garment==='tunic')patch(-.18,.18,.97,.998,trim);
 }else if(garment==='knit'){patch(-.20,.20,1.12,1.137,shadeColor(cloth,1.14));patch(-.20,.20,1.25,1.265,shadeColor(cloth,1.14));}
 else if(garment==='hood'){patch(-.038,-.027,1.22,1.39,trim);patch(.027,.038,1.22,1.39,trim);}
 else{patch(-.011,.011,garment==='polo'?1.26:.98,1.38,accent);if(['vest','utility','denim','cardigan'].includes(garment)){for(const side of [-1,1]){const x=side*.09;patch(x-.036,x+.036,garment==='denim'?1.20:1.03,garment==='denim'?1.275:1.105,shadeColor(cloth,.84));}}if(lod===0)for(const y of (garment==='polo'?[1.29,1.34]:[1.04,1.15,1.26,1.34]))patch(-.006,.006,y-.006,y+.006,trim);}
 if(p.uniform!=='aurora'&&(garment==='track'||garment==='knit'||garment==='cardigan'))patch(-.19,.19,.95,.967,trim);
 // Jaw, cheeks, forehead and ears have different cross-sections, not a sphere on a cube.
 const headN=lod===0?20:lod===1?11:7;
 const headRings=lod===2?skullRings.filter((_,i)=>[0,2,4,6,8].includes(i)):skullRings;
 humanScalp(head,p,headRings,headN,skin);
 if(lod<2){
  // Eyelids, lips and brows follow the polygonal face and share its surface.
  function facePoint(x,y,lift){
   const [rx,rz,cz]=skullSection(y),step=2*Math.PI/headN;
   const az=Math.acos(clamp(x/rx,-.98,.98));
   const a=Math.floor(az/step)*step,b=a+step;
   const t=(x-rx*Math.cos(a))/(rx*(Math.cos(b)-Math.cos(a)));
   return [x,y,cz+rz*(Math.sin(a)+(Math.sin(b)-Math.sin(a))*t)+lift];
  }
  function ovalPatch(cx,cy,w,h,col,lift,segments=8,slant=0,morph=0){
   const center=facePoint(cx,cy,lift),n=norm([cx*4,0,1]);
   const ring=i=>{const az=i*Math.PI*2/segments,x=Math.cos(az)*w;return facePoint(cx+x,cy+Math.sin(az)*h+slant*x,lift);};
   for(let i=0;i<segments;i++)tri(center,ring(i),ring(i+1),n,col,morph,head);
  }
  const eyeColor=rgb('dedbd0'),pupil=rgb('252a2b');
  for(const side of [-1,1]){
   const x=side*.039;
   ovalPatch(x,1.624,.022,.010,shadeColor(skin,.68),.004,10,side*.11,.20);
   ovalPatch(x,1.624,.018,.0066,eyeColor,.006,10,side*.11,.20);
   ovalPatch(x,1.624,.0068,.0068,p.eye,.0075,8,0,.225);
   ovalPatch(x,1.624,.0029,.0038,pupil,.009,lod===0?6:5,0,.225);
   if(lod===0){
    ovalPatch(x-.002,1.626,.0016,.0015,rgb('f2eee1'),.010,5,0,.225);
    ovalPatch(x,1.644,.023,.0036,shadeColor(p.hair,1.14),.005,8,side*.12,.30);
    oval(head,side*.091,1.59,-.005,.018,.032,.021,skin,7,4);
    oval(head,side*.103,1.588,.006,.005,.015,.008,shadeColor(skin,.78),5,3);
    if(p.glasses){
     const y=1.625;
     for(let j=0;j<12;j++){
      const a=j*Math.PI/6,b=(j+1)*Math.PI/6;
      const rim=(t,r)=>facePoint(x+Math.cos(t)*.025*r,y+Math.sin(t)*.016*r,.014);
      quad(rim(a,1),rim(b,1),rim(b,.84),rim(a,.84),[0,0,1],rgb('353c40'),0,head);
     }
    }
   }
  }
  if(lod===0&&p.glasses)box(0,1.630,.105,.027,.004,.006,rgb('353c40'),0,head);
  const bridge=facePoint(0,1.620,.006),tip=facePoint(0,1.585,.026),base=facePoint(0,1.575,.005);
  for(const side of [-1,1]){
   const flank=facePoint(side*.016,1.586,.005);
   tri(bridge,flank,tip,norm([side*.57,.18,1]),skin,0,head);
   tri(tip,flank,base,norm([side*.47,-.47,1]),shadeColor(skin,.91),0,head);
   if(lod===0)ovalPatch(side*.009,1.579,.0039,.0022,shadeColor(skin,.60),.013,6);
  }
  ovalPatch(0,1.553,.025,.0046,shadeColor(skin,.32),.008,10,0,.10);
  ovalPatch(0,1.548,.021,.0025,shadeColor(skin,.88),.010,8,0,.12);
  if(lod===0)ovalPatch(0,1.556,.016,.0026,rgb('e7dcc7'),.009,8,0,.14);
 }
 humanHair(head,p,headN,M);
 if(p.garment){if(p.beard){oval(head,0,1.544,.067,.048,.028,.023,shadeColor(p.hair,.93));if(lod===0)for(const side of [-1,1])oval(head,side*.048,1.561,.062,.027,.025,.018,shadeColor(p.hair,.95));}
 const face=p.face??0;
 const sx=[.96,1.04,1.00,.97,1.025][face],sy=[1.025,.98,1.04,1,.985][face],sz=[1.00,.97,1.03,1.015,.99][face];for(let i=0;i<head.length;i+=10){head[i]*=sx;head[i+1]=1.61+(head[i+1]-1.61)*sy;head[i+2]*=sz;const nn=norm([head[i+3]/sx,head[i+4]/sy,head[i+5]/sz]);head[i+3]=nn[0];head[i+4]=nn[1];head[i+5]=nn[2];}}

 if(p.uniform==='mcd'){
 const cap=rgb('303637'),edge=rgb('22282a');
 humanLoft(head,[[1.678,.102,.095,-.007],[1.693,.101,.095,-.007],[1.738,.085,.079,-.008],[1.771,.043,.044,-.008],[1.778,.001,.001,-.008]],cap,headN);
 humanLoft(head,[[1.675,.103,.096,-.007],[1.685,.104,.097,-.007],[1.693,.102,.095,-.007]],edge,headN);
 oval(head,0,1.683,.091,.091,.010,.077,edge,headN,4);
 // Gold emblem on cap front, flush with front crown.
 if(lod<2)for(const cx of [-.018,.018])for(let j=0;j<5;j++){const a=j*Math.PI/5,t=(j+1)*Math.PI/5,P=(v,inner)=>{const xx=cx+(inner?.011:.018)*Math.cos(v),yy=1.703+(inner?.018:.027)*Math.sin(v);const zz=-.008+.091*Math.sqrt(Math.max(.1,1-(xx/.103)**2))-(yy-1.70)*.22+.004;return [xx,yy,zz];};quad(P(a,false),P(t,false),P(t,true),P(a,true),[0,0,1],p.accent,0,head);}
 }
 // Each limb is a skinned-looking tapered mesh along the local +Y axis.
 loft(upperArm,[[0,.043,.039],[.13,.047,.040,.004],[.48,.057,.054,.010],[.74,.071,.061,.005],[.90,.063,.052],[1.025,.032,.029]],cloth);
 const short=p.kind===3;loft(lowerArm,[[-.035,.024,.018],[.16,.030,.022],[.42,.038,.028,.005],[.69,.049,.037,.008],[.91,.044,.033],[1.032,.040,.035]],short?skin:cloth);if(!short)loft(lowerArm,[[0,.031,.033],[.11,.034,.035],[.14,.034,.035]],trim);
 if(p.uniform==='mcd'||p.uniform==='aurora'||p.uniform==='pharmacy'){loft(upperArm,[[.11,.050,.051],[.15,.054,.055],[.19,.056,.056]],p.accent);}else if(!p.uniform&&p.garment){if(p.garment==='polo')loft(upperArm,[[.10,.049,.050],[.14,.052,.053],[.20,.054,.054]],p.accent);else if(p.garment==='track'||p.garment==='knit'||p.garment==='cardigan')loft(lowerArm,[[.02,.031,.034],[.10,.037,.038],[.17,.036,.037]],p.accent);}
 if(lod===0){
  humanLoft(hand,[[-.054,.031,.016,.006],[-.040,.036,.019,.005],[-.016,.030,.020,.005],[.005,.024,.015],[.024,.020,.015]],skin,8);
  for(let f=0;f<4;f++){
   const x=-.024+f*.016,len=[.036,.048,.051,.041][f],r=f===0?.0078:.009;
   oval(hand,x,-.047-len*.40,.010+(f%2)*.002,r,len*.65,.009,skin,5,3);
  }
  oval(hand,.033,-.028,.020,.010,.025,.010,skin,5,3);
 }else oval(hand,0,-.029,.005,.034,.058,.020,skin,5,3);
 const legFit=p.uniform?1:p.legFit||1;
 const leg=(out,rings)=>loft(out,rings.map(([y,x,z,shift=0])=>[y,x*legFit,z*legFit,shift]),p.pants);
 leg(upperLeg,[[-.022,.058,.052,.006],[.16,.061,.054,.006],[.43,.074,.065],[.74,.084,.072,-.006],[.94,.076,.063,-.009],[1.015,.055,.049]]);
 leg(lowerLeg,[[-.024,.032,.028],[.19,.035,.034],[.43,.049,.047,-.010],[.66,.059,.052,-.008],[.86,.052,.047],[1.025,.056,.052,.006]]);
 loft(shoe,[[.012,.062,.126,.045],[.031,.063,.124,.047],[.055,.059,.113,.042],[.075,.048,.087,.022],[.106,.034,.044,.006]],p.shoe);
 loft(shoe,[[.004,.061,.13,.046],[.017,.065,.135,.046],[.027,.064,.134,.046]],rgb('31363a'));if(lod===0){oval(shoe,0,.057,.131,.059,.033,.040,shadeColor(p.shoe,1.15),N,4);for(let i=0;i<3;i++)box(0,.103-i*.003,.022+i*.025,.063,.004,.009,rgb('bcb9ad'),0,shoe);}
 return Object.fromEntries(Object.entries({body,head,upperArm,lowerArm,hand,upperLeg,lowerLeg,shoe}).map(([k,v])=>[k,new Float32Array(v)]));}
for(let i=0;i<npcs.length;i++){const n=npcs[i];n.waste=i%4===0?1:0;n.nextPublic=i%5===4?90+i%35:6+(i*7)%45;n.nextHabit=4+(i*11)%45;n.appearance=citizenProfile(n,i);n.civilianAppearance=n.appearance;n.inUniform=false;if(uniformStaff.includes(n))n.workAppearance=uniformProfile(n);n.pose={x:n.x,z:n.z,heading:n.angle,walk:0,phase:n.appearance.phase,ground:actorGround(n)};citizenModels.set(n,[[],[]]);}syncUniforms();
function getHuman(n,lod){syncUniform(n);const arr=citizenModels.get(n)[n.inUniform?1:0];if(!arr[lod]){arr[lod]=makeHuman(n.appearance,lod);if(n.workAppearance)uniformAudit.cpuModels++;}return arr[lod];}

function citizenIdleStance(n,p,t){
 const weight=(1-p.walk)*(1-p.walk)*(1-(p.sit||0))*(p.lying||n.streetGesture?0:1);
 const seed=n.id*2.399963229728653,slow=Math.sin(t*.53+seed),shift=Math.sin(t*.31+seed*1.7);
 return {weight,hip:weight*(.025*shift+.012*slow),drop:weight*(.009+.008*Math.abs(shift)),twist:weight*(.038*Math.sin(t*.42+seed)),roll:weight*.028*Math.sin(t*.66+seed),pitch:weight*.032*Math.sin(t*.48+seed),stance:weight*(.035+.025*shift),arm:weight*(.045+.035*Math.sin(t*.85+seed)),breathe:weight*Math.sin(t*1.6+seed)*.008};
}
function citizenIdleHeading(n,p,t){
 if(n.waitFacing!=null)return n.waitFacing;
 if(n.path?.length||n.task||n.seated||n.lying||n.conversation||activeTalk?.n===n||n.streetGesture||n.crossingFlow||n.pedestrianRescue)return n.angle;
 const slot=Math.floor((t+n.id*.83)/5.5);
 if(n.idleLookSlot!==slot||!Number.isFinite(n.idleLookYaw)){
  n.idleLookSlot=slot;const base=n.angle,options=[];
  for(const off of [0,.55,-.55,1.15,-1.15,2.1,-2.1,Math.PI]){
   const yaw=base+off,q={x:n.x+Math.sin(yaw)*1.5,z:n.z+Math.cos(yaw)*1.5};
   if(buildingAt(q)!==buildingAt(n)||blocked(q.x,q.z,n,true)||onRoad(q.x,q.z))continue;
   const preference=Math.sin((n.id+1)*2.39996+slot*1.17+yaw)*.65-Math.abs(off)*.08;
   options.push({yaw,preference});
  }
  options.sort((a,b)=>b.preference-a.preference);n.idleLookYaw=options[0]?.yaw??base;
 }
 return n.idleLookYaw;
}

function humanPose(n,dt,ground=actorGround(n)){
 const p=n.pose,H=n.appearance.height,W=n.appearance.build;
 const stairs=n.stairActive?buildingAt(n)?.stair:null;
 if(stairs)ground=base+.044+floorH*clamp((n.z-stairs.z0)/(stairs.z1-stairs.z0),0,1);
 const jumped=Math.hypot(n.x-p.x,n.z-p.z)>.66;
 const oldX=p.motionX??n.x,oldZ=p.motionZ??n.z;
 const blend=jumped||n.lying?1:1-Math.exp(-dt*17);
 p.motionX=oldX+(n.x-oldX)*blend;p.motionZ=oldZ+(n.z-oldZ)*blend;
 const dx=p.motionX-oldX,dz=p.motionZ-oldZ;
 const travel=jumped?0:Math.hypot(dx,dz);
 p.x=n.x;p.z=n.z;
 if(!paused&&dt>0){
  const speed=Math.min(3,travel/dt);
  p.walk+=(clamp((speed-.045)/1.36,0,1)-p.walk)*(1-Math.exp(-dt*(speed>.08?8:12)));
  const desired=citizenIdleHeading(n,p,speechClock);const diff=Math.atan2(Math.sin(desired-p.heading),Math.cos(desired-p.heading));
  p.turn=(p.turn||0)+(clamp(diff,-.8,.8)-(p.turn||0))*(1-Math.exp(-dt*8));
  p.heading+=diff*(1-Math.exp(-dt*(4+9*p.walk)));
  // The stance leg travels backwards at the same speed as the body advances.
  const stride=(.93+(n.id%9)*.024)*(.30+.70*p.walk)*(n.stairActive?.76:1);
  p.stride=stride;
  p.phase=(p.phase+travel*2*Math.PI/(stride*W))%(Math.PI*2);
  const roll=Math.cos(p.phase);
  p.hipDrop=p.walk*(.028+.013*roll*roll);
  p.pelvisX=.019*Math.sin(p.phase)*p.walk;
  p.slope=stairs?Math.cos(p.heading)*Math.min(.65,floorH/(stairs.z1-stairs.z0)):0;
 }
 p.ground=ground;p.lying=n.lying||null;
 const goal=n.seated?1:0;if(n.seated)p.seat=n.seated;
 p.sitTime=clamp((p.sitTime||0)+(goal?1:-1)*dt/.66,0,1);
 p.sit=p.sitTime*p.sitTime*(3-2*p.sitTime);
 if(p.sit<.002&&!goal){p.sit=0;p.seat=null;}
 p.rx=p.motionX+(p.seat?(p.seat.x-p.motionX)*p.sit:0);
 p.rz=p.motionZ+(p.seat?(p.seat.z-p.motionZ)*p.sit:0);
 if(p.seat&&p.sit>.02){
  const d=Math.atan2(Math.sin(p.seat.yaw-p.heading),Math.cos(p.seat.yaw-p.heading));
  p.heading+=d*(1-Math.exp(-dt*18));
 }
 if(p.lying){
  p.walk=0;p.hipDrop=p.pelvisX=0;p.sit=0;p.heading=p.lying.yaw;
  p.rx=p.lying.x+p.lying.fx*.86*H;p.rz=p.lying.z+p.lying.fz*.86*H;p.ground+=.76;
 }
 if(!paused)gazeAt(n,p,dt);
 return p;
}
// Immutable meshes: vertex data stays on the GPU. Only 14 bone transforms per actor change.
const graphicsPresets=modertonGraphicsPresets;
let qualityMode='balance';
try{
 const pref=localStorage.getItem('moderton-quality-v18');
 if(Object.hasOwn(graphicsPresets,pref))qualityMode=pref;
 if(pref==='auto')localStorage.setItem('moderton-quality-v18',qualityMode);
}catch{}
let graphics=graphicsPresets[qualityMode],fastMode=qualityMode==='fast',megaMaxMode=qualityMode==='megaMax',megaMode=megaMaxMode||qualityMode==='mega',ultraMode=megaMode||qualityMode==='ultra',maxMode=ultraMode||qualityMode==='max',highMode=maxMode||qualityMode==='high',fpsValue=0,frameCount=0,measureStart=0,lastRender=0;
let npcAccumulator=0, simulationMs=0, simulationTicks=0;
// Adapt only simulation cadence when CPU time is high, independent of rendering preset.
const simulationRate=()=>Math.min(fastMode?15:24,simulationMs>20?12:simulationMs>12?15:simulationMs>8?20:24);
const qualityLabel=()=>graphics.label;
function setQualityMode(mode){
 if(!Object.hasOwn(graphicsPresets,mode))return;
 qualityMode=mode;
 graphics=graphicsPresets[mode];
 fastMode=mode==='fast';
 megaMaxMode=mode==='megaMax';
 megaMode=megaMaxMode||mode==='mega';
 ultraMode=megaMode||mode==='ultra';
 maxMode=ultraMode||mode==='max';
 highMode=maxMode||mode==='high';
 try{localStorage.setItem('moderton-quality-v18',mode);}catch{}
 resize();
}
const gpuCitizens=new Map(),boneData=new Float32Array(168),actorParts=['body','head','upperLeg','lowerLeg','shoe','upperArm','lowerArm','hand','upperLeg','lowerLeg','shoe','upperArm','lowerArm','hand'];
let actorStats={visible:0,triangles:0,high:0,medium:0,low:0};
const citizenShadowLimit=28,citizenShadowActors=[],citizenShadowBones=new Float32Array(168*citizenShadowLimit);
const residentGpuMeshes=new Set();
const residentGpuLimit=(mobile?52:132)*1024*1024;
let residentGpuBytes=0,residentFrame=0;
function releaseCitizenMesh(mesh){
 deleteStaticBuffer(mesh.buf);
 residentGpuMeshes.delete(mesh);
 residentGpuBytes-=mesh.bytes;
 mesh.cache[mesh.lod]=null;
}
function trimCitizenMeshes(){
 if(residentGpuBytes<=residentGpuLimit)return;
 for(const mesh of residentGpuMeshes){
  if(residentFrame-mesh.lastFrame<2)continue;
  releaseCitizenMesh(mesh);
  if(residentGpuBytes<=residentGpuLimit)return;
 }
}
function gpuHuman(n,lod){syncUniform(n);let caches=gpuCitizens.get(n);if(!caches){caches=[[],[]];gpuCitizens.set(n,caches);}const variant=n.inUniform?1:0,cache=caches[variant];
 if(cache[lod]){
  const mesh=cache[lod];
  if(mesh.lastFrame!==residentFrame){mesh.lastFrame=residentFrame;residentGpuMeshes.delete(mesh);residentGpuMeshes.add(mesh);}
  return mesh;
 }if(n.workAppearance)uniformAudit.gpuModels++;let mesh=getHuman(n,lod),len=actorParts.reduce((sum,k)=>sum+mesh[k].length,0),data=new Float32Array(len),off=0;for(let bone=0;bone<actorParts.length;bone++){let part=mesh[actorParts[bone]];data.set(part,off);for(let j=off;j<off+part.length;j+=10){
   data[j+9]=bone+(bone===1?data[j+9]:0);
   if(bone===13){data[j]=-data[j];data[j+3]=-data[j+3];}
  }
  if(bone===13)for(let j=off;j<off+part.length;j+=30)for(let k=0;k<10;k++){
   const first=data[j+10+k];data[j+10+k]=data[j+20+k];data[j+20+k]=first;
  }off+=part.length;}
 const buf=uploadStatic(data),bytes=data.byteLength+(gpuIndexRecords.has(buf)?len*.4:0);
 const entry={buf,count:len,bytes,cache,lod,lastFrame:residentFrame};
 citizenModels.get(n)[variant][lod]=null; // The uploaded mesh is enough for subsequent draws.
 residentGpuBytes+=bytes;residentGpuMeshes.add(entry);
 return cache[lod]=entry;
}
function actorVisible(n,m){const x=n.pose.rx??n.x,y=n.pose.ground+.9,z=n.pose.rz??n.z,w=m[3]*x+m[7]*y+m[11]*z+m[15],cx=m[0]*x+m[4]*y+m[8]*z+m[12],cy=m[1]*x+m[5]*y+m[9]*z+m[13];const pad=2.8;if(w< -1.1)return false;return Math.abs(cx)<w+pad&&Math.abs(cy)<w+pad;}
function citizenGait(phase,side,walk,stride){
 const cycle=((phase/(Math.PI*2)+(side===1?.5:0))%1+1)%1;
 const support=.61,strike=-.23*walk,push=.33*walk;
 // Fraction of a full stride covered by the body while this foot is planted.
 const range=stride*support*Math.min(1,walk*4);
 if(cycle<support){
  const t=cycle/support;
  const heel=Math.max(0,1-t/.20),toe=Math.max(0,(t-.74)/.26);
  return {z:range*(.52-t),lift:0,pitch:strike*heel*heel+push*toe*toe};
 }
 const t=(cycle-support)/(1-support),arc=Math.sin(Math.PI*t),swing=t*t*(3-2*t);
 // Match the backward velocity of the planted foot at both ends of swing.
 const carry=-(1-support)/support*t*(1-t)*(1-2*t);
 return {z:range*(swing+carry-.48),lift:walk*.116*arc,
  pitch:(push*(1-swing)+strike*swing)-.075*arc*walk};
}
function citizenWalkingLeg(side,step,hipHeight,pelvisX,slope,hipZ=0){
 const angle=step.pitch,sin=Math.sin(angle),cos=Math.cos(angle);
 const sole=.004,ankleHeight=.103;
 const contact=(sin>0?.18*sin:-.085*sin)+(ankleHeight-sole)*(cos-1);
 const hip=[side*.077+pelvisX,hipHeight,hipZ];
 const ankle=[side*.087,ankleHeight+step.lift+contact+step.z*slope,step.z];
 // Solve the knee position with fixed thigh/shin lengths.
 const thigh=.406,shin=.382;
 let delta=ankle.map((v,i)=>v-hip[i]),length=Math.hypot(...delta);
 const axis=delta.map(v=>v/Math.max(.001,length));
 length=clamp(length,Math.abs(thigh-shin)+.001,thigh+shin-.002);
 for(let i=0;i<3;i++)ankle[i]=hip[i]+axis[i]*length;
 const along=(thigh*thigh-shin*shin+length*length)/(2*length);
 const bend=Math.sqrt(Math.max(0,thigh*thigh-along*along));
 const forward=norm([-axis[0]*axis[2],-axis[1]*axis[2],1-axis[2]*axis[2]]);
 const knee=hip.map((v,i)=>v+axis[i]*along+forward[i]*bend);
 return {hip,knee,ankle};
}
function citizenWristAxes(elbow,wrist){
 // Hands are modeled with the fingers toward local -Y.
 const Y=norm(elbow.map((v,i)=>v-wrist[i]));
 if(Math.hypot(...Y)<.5)return [[1,0,0],[0,1,0],[0,0,1]];
 const reference=Math.abs(Y[0])<.94?[1,0,0]:[0,0,1];
 const along=dot(reference,Y);
 const X=norm(reference.map((v,i)=>v-along*Y[i]));
 const Z=cross(X,Y);
 return [X,Y,Z];
}
function gestureWeight(g,inTime=.32,outTime=.35){
 if(!g)return 0;
 const t=Math.min(clamp(g.t/inTime,0,1),clamp((g.duration-g.t)/outTime,0,1));
 return t*t*(3-2*t);
}
function reachCitizenHand(shoulder,elbow,wrist,target,side,weight){
 const upper=.278,lower=.245;
 const delta=target.map((v,i)=>wrist[i]+(v-wrist[i])*weight-shoulder[i]);
 const length=Math.hypot(...delta);
 if(length<.001)return;
 const d=clamp(length,.10,upper+lower-.004),axis=delta.map(v=>v/length);
 const along=(upper*upper+d*d-lower*lower)/(2*d);
 const bend=Math.sqrt(Math.max(0,upper*upper-along*along));
 const pole=[side*.7,-.8,.1],projection=dot(pole,axis);
 const outward=norm(pole.map((v,i)=>v-axis[i]*projection));
 for(let i=0;i<3;i++){
  wrist[i]=shoulder[i]+axis[i]*d;
  elbow[i]=shoulder[i]+axis[i]*along+outward[i]*bend;
 }
}
function citizenHandGesture(n,side,shoulder,elbow,wrist,crouch,frontShoe){
 if(crouch>.002){
  const t=n.streetGesture.t,thread=Math.sin(t*9+side*1.4);
  reachCitizenHand(shoulder,elbow,wrist,[frontShoe*.087+side*(.041+.012*thread),.145+.026*thread,.33+.020*thread],side,crouch);
  return;
 }
 const g=n.idleGesture;
 if(!g||g.side!==side||g.kind==='phone')return;
 const t=g.t,weight=gestureWeight(g,.38,.32);
 if(!weight)return;
 const movement=Math.sin(t*(g.kind==='hair'?7:16));
 const target=g.kind==='hair'?[side*(.107+.019*movement),1.704+.028*movement,.026-.040*movement]:
  g.kind==='collar'?[side*(.092+.026*movement),shoulder[1]+.045+.023*movement,.098]:
  g.kind==='yawn'?[side*.047,1.49,.145]:
  [side*(.029+.010*movement),1.553+.008*movement,.128];
 reachCitizenHand(shoulder,elbow,wrist,target,side,weight);
}
function actorBones(n,p,nearDetail=true){const a=n.appearance,H=a.height,W=a.build,cs=Math.cos(p.heading),sn=Math.sin(p.heading),walk=p.walk,phase=p.phase,bob=-(p.hipDrop||0);const kind=cityPoseKind(n,p),idle=citizenIdleStance(n,p,speechClock);let index=0;const trans=(v)=>p.lying?[v[0]*W*cs-v[1]*H*sn,v[2]*W,-v[0]*W*sn-v[1]*H*cs]:[v[0]*W*cs+v[2]*W*sn,v[1]*H,-v[0]*W*sn+v[2]*W*cs];
 function bone(origin,X=[1,0,0],Y=[0,1,0],Z=[0,0,1],sy=1){const x=trans(X),y=trans(Y.map(v=>v*sy)),z=trans(Z),o=trans(origin);boneData.set([x[0],x[1],x[2],(p.rx??n.x)+o[0],y[0],y[1],y[2],p.ground+o[1],z[0],z[1],z[2],(p.rz??n.z)+o[2]],index*12);index++;}
 function segment(low,high){const delta=high.map((v,i)=>v-low[i]),len=Math.hypot(...delta)||.001,Y=delta.map(v=>v/len),X=norm(cross(Y,[0,0,1])),Z=cross(X,Y);bone(low,X,Y,Z,len);}
 const sit=p.sit||0,seatHip=p.seat?.hipY||.51,drop=(.88-seatHip/H)*sit;const mix=(a,b)=>a+(b-a)*sit,action=n.streetGesture?.kind??(n.arrived&&!n.path.length&&!p.lying?n.task?.mode:null),t=n.streetGesture?.t??n.activity??0;const smooth=x=>{x=clamp(x,0,1);return x*x*(3-2*x);};const gesture=(rise,hold,end)=>smooth(t/rise)*(1-smooth((t-hold)/(end-hold)));const nod=action==='spit'?.27*gesture(.75,1.42,2.05):action==='trash'?.09*gesture(.7,1.8,2.65):0;const breath=.005*Math.sin(citizenRenderTime*.002+n.id*.73)*(1-walk)*(1-sit)*(!p.lying);const by=bob*(1-sit)-drop+breath-idle.drop+idle.breathe,turn=(.074*Math.sin(phase)+(p.turn||0)*.075)*walk*(1-sit)+idle.twist;
 const crouch=action==='laces'?gesture(.98,3.62,4.42):0,frontShoe=n.id%2?1:-1;
 const lean=crouch*1.04,lc=Math.cos(lean),ls=Math.sin(lean);
 const tc=Math.cos(turn),ts=Math.sin(turn),pivot=.882,crouchDrop=.46*crouch,hipZ=-.11*crouch;
 const bodyX=(p.pelvisX||0)*(1-sit)+idle.hip;
 const body=[bodyX-pivot*ts*ls,by-crouchDrop+pivot*(1-lc),hipZ-pivot*tc*ls];
 const torsoY=[ts*ls,lc,tc*ls];
 bone(body,[tc,0,-ts],torsoY,[ts*lc,-ls,tc*lc]);
 const agree=n.socialGesture?.kind==='agree'&&n.socialGesture.until>speechClock;
 const nodTime=agree?clamp((speechClock-n.socialGesture.since)/.50,0,1):0;
 const walkHead=walk*(1-sit)*(p.lying?0:1);
 const phoneTilt=.33*(p.phoneTilt??phoneAttention(n));
 const pitch=nod+lean*.83+phoneTilt+idle.pitch+.09*Math.sin(Math.PI*nodTime)**2*(1-walkHead)+.019*Math.sin(2*phase+.25)*walkHead;
 const roll=-.017*Math.sin(phase-.3)*walkHead+idle.roll;
 const yaw=(p.gaze||0)+turn*.30;
 const sy=Math.sin(yaw),cy=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
 const sr=Math.sin(roll),cr=Math.cos(roll);
 const across=[cy,0,-sy],up=[sy*sp,cp,cy*sp];
 const headX=across.map((v,i)=>v*cr+up[i]*sr);
 const headY=up.map((v,i)=>v*cr-across[i]*sr);
 // Anchor the head to the torso at the neck joint through every rotation.
 const neck=1.47;
 bone(body.map((v,i)=>v+neck*(torsoY[i]-headY[i])),headX,headY,[sy*cp,-sp,cy*cp]);
 for(const side of [-1,1]){const q=phase+(side===1?Math.PI:0),swingPhase=Math.cos(q-.22),step=citizenGait(phase,side,walk,p.stride||.95);
 if(crouch){
  const front=side===frontShoe,delay=front?0:.13;
  const into=Math.sin(Math.PI*clamp((t-.08-delay)/.70,0,1));
  const out=Math.sin(Math.PI*clamp((t-3.68-delay)/.64,0,1));
  step.z+=(front?.218:-.13)*crouch;step.lift=step.lift*(1-crouch)+.062*(into+out);
  step.pitch*=1-crouch;
 }
 step.z+=side*idle.stance;const {hip,knee,ankle}=citizenWalkingLeg(side,step,.882+bob-crouchDrop-idle.drop,(p.pelvisX||0)+idle.hip,(p.slope||0)*W/H,hipZ);
 hip[1]-=drop;hip[2]=mix(hip[2],-.035);
 for(let i=0;i<3;i++){knee[i]=mix(knee[i],[side*.09,(seatHip-.03)/H,.31/W][i]);ankle[i]=mix(ankle[i],[side*.09,.105/H,.38/W][i]);}
 segment(knee,hip);segment(ankle,knee);
 const footPitch=step.pitch*(1-sit),fc=Math.cos(footPitch),fs=Math.sin(footPitch);
 bone([ankle[0],mix(ankle[1]-.103*fc,0),mix(ankle[2]-.103*fs,.36/W)],[1,0,0],[0,fc,fs],[0,-fs,fc]);
 let swing=-swingPhase*walk*(.72+(n.id%11)*.025),elbowFlex=(.075+.23*Math.max(0,swing))*walk+idle.arm;
 let shoulder=[side*.19+(p.pelvisX||0)*.35,1.337+bob,-side*turn*.19],
 elbow=[side*.208,shoulder[1]-.278*Math.cos(swing*.40),shoulder[2]+.278*Math.sin(swing*.40)],
 wrist=[side*.212,elbow[1]-.245*Math.cos(swing*.40+elbowFlex),elbow[2]+.245*Math.sin(swing*.40+elbowFlex)];shoulder[1]-=drop;const active=!n.path.length&&n.arrived&&!p.lying&&['eat','wash','tidy','dress','shop','shower','dishes','plants','breakfast','tea','read','study','coffee','browse','exercise','cleanroom','laundry','mealprep','checklist','journal','stretch','unpack','selectgoods'].includes(n.task?.mode)||(!n.path.length&&!!n.conversation);if(active){const w=Math.sin(n.activity*3.8+side*1.1+n.id);elbow=[side*.22,1.02,.19];wrist=[side*.15,.96+w*.065,.33+w*.045];}if(action==='trash'&&side===1){const q=gesture(.75,1.65,2.65),release=smooth((t-1.12)/.53);elbow=[.225,1.065+q*.025,q*.14];wrist=[.232-q*.12,.825+q*(.32-.12*release),.035+q*(.22+.13*release)];}if(action==='spit'){const q=gesture(.75,1.42,2.05);elbow=[side*.225,1.065,q*.04];wrist=[side*.232,.825,q*.12];}const tap=paused?0:Math.sin(performance.now()*.015+side*1.8+n.id)*.012;for(let i=0;i<3;i++){elbow[i]=mix(elbow[i],[side*.18,.77/H,.18/W][i]);wrist[i]=mix(wrist[i],p.seat?.relax?[side*.16,.66/H,.29/W+Math.sin((n.activity||0)*1.7+side)*.008][i]:[side*.12,(.86+tap)/H,.49/W][i]);}if(crouch){
  const height=1.337-pivot;
  shoulder[1]=by+pivot-crouchDrop+height*lc;shoulder[2]=hipZ+height*ls;
 }
 if(!kind&&!active&&!crouch&&idle.weight>.01){shoulder[0]+=idle.hip*.45;elbow[2]+=idle.arm*.24*(side===1?1:-1);wrist[2]+=idle.arm*.45*(side===1?1:-1);wrist[0]+=side*idle.arm*.15;}
 cityArms(n,p,side,shoulder,elbow,wrist,kind);
 citizenHandGesture(n,side,shoulder,elbow,wrist,crouch,frontShoe);
 if(nearDetail)handProp(n,p,side,wrist,kind);segment(elbow,shoulder);segment(wrist,elbow);bone(wrist,...((kind==='type'||kind==='organ')&&sit>.85?[[1,0,0],[0,0,-1],[0,1,0]]:citizenWristAxes(elbow,wrist)));}return boneData;
}
const distantCitizenBones=new WeakMap();
function renderCitizenBones(n,lod,distance){
 const p=n.pose;
 if(lod!==2||distance<28||p.sit>.02||p.lying||n.stairActive||n.streetGesture)return actorBones(n,p,distance<26);
 const cached=distantCitizenBones.get(n);
 const stamp=Math.floor(citizenRenderTime/68);
 const x=p.rx??n.x,z=p.rz??n.z,y=p.ground;
 if(cached&&cached.stamp===stamp&&Math.hypot(x-cached.x,z-cached.z)<.36){
  const dx=x-cached.x,dy=y-cached.y,dz=z-cached.z;
  boneData.set(cached.bones);
  for(let i=0;i<168;i+=12){boneData[i+3]+=dx;boneData[i+7]+=dy;boneData[i+11]+=dz;}
  return boneData;
 }
 const bones=actorBones(n,p,false);
 if(cached){cached.bones.set(bones);Object.assign(cached,{x,y,z,stamp});}
 else distantCitizenBones.set(n,{bones:new Float32Array(bones),x,y,z,stamp});
 return bones;
}
let citizenRenderTime=0;
const citizenFaceUniform=new Float32Array(4);
function citizenExpression(n,t,out){
 const mood=n.life?.mood??n.mood??67;
 const tired=clamp((34-(n.energy??75))/32,0,1);
 const line=n.speech,spoken=!!line&&line.until>t&&Number.isFinite(line.since);
 const age=spoken?Math.max(0,t-line.since):0;
 const speechFade=spoken?Math.min(1,age*9,(line.until-t)*6):0;
 const expression=spoken?line.expression:0;
 const phase=n.appearance.phase||0;
 const blinkTime=(t+n.id*.613+phase*.76)%(3.1+(n.id%9)*.19);
 const blink=Math.max(0,1-Math.abs(blinkTime-.17)/.095);
 const subtle=.10*Math.sin(t*.48+n.id*2.39996)+.06*Math.sin(t*.83+n.id*.77);const smile=clamp((mood-61)/33+subtle+(n.conversation?.23:0)+
  (line?.expression===1&&spoken?.70*speechFade:0)+
  (spoken&&expression===0&&mood>70?.20*speechFade:0),0,1);
 const concern=clamp((55-mood)/33+tired*.21+(n.trafficWait?Math.min(.22,n.trafficWait*.012):0)+Math.max(0,-subtle)*.6+(expression===-1?.64*speechFade:0),0,1);
 const phrase=spoken?.72+.28*Math.sin(age*3.4+phase):0;
 const syllable=.5+.5*Math.sin(age*23.3+Math.sin(age*9.1)*.8+phase);
 const mouth=spoken?speechFade*phrase*(.13+.87*Math.pow(syllable,1.35)):0;
 const surprise=expression===2?Math.max(0,1-age*1.75)*.62:0;
 out[0]=smile;out[1]=concern;const yawn=n.idleGesture?.kind==='yawn'?gestureWeight(n.idleGesture,.72,.7):0;
 const spit=n.streetGesture?.kind==='spit'?Math.max(0,1-Math.abs(n.streetGesture.t-1.13)/.20):0;
 out[2]=Math.max(yawn*.82,spit*.66,Math.min(1,mouth+surprise));out[3]=Math.max(blink,tired*.32,yawn*.64,n.lying?.96:0);
}
function humanDraw(n,lod,distance){
 const indoor=buildingAt(n);
 interiorLight(indoor);
 const mesh=gpuHuman(n,lod),bones=renderCitizenBones(n,lod,distance);
 if(!fastMode&&citizenShadowActors.length<citizenShadowLimit&&dist(n,player)<(highMode?36:24)){
  citizenShadowBones.set(bones,citizenShadowActors.length*168);
  citizenShadowActors.push({n,indoor});
 }
 if(lod<2&&distance<24)citizenExpression(n,speechClock,citizenFaceUniform);
 else citizenFaceUniform.fill(0);
 gl.uniform4fv(loc.uFace,citizenFaceUniform);
 gl.uniform2f(loc.uEyeMotion,lod<2?n.pose.eyeX||0:0,lod<2?n.pose.eyeY||0:0);
 gl.uniform4fv(loc['uBones[0]'],bones);draw(mesh.buf,mesh.count);actorStats.visible++;actorStats.triangles+=mesh.count/30;actorStats[['high','medium','low'][lod]]++;}
function citizenLOD(distance,rank,fast,high=false){
 if(!fast&&distance<=(high?13:5.5)&&(distance<=3.8||rank<(high?13:8)))return 0;
 return distance<(fast?4:high?29:18)&&rank<(fast?6:high?28:18)?1:2;
}
function renderHumans(dt,m,planes,occluders=[],eye=null){citizenRenderTime=performance.now();citizenShadowActors.length=0;streetProps.length=0;actorStats={visible:0,triangles:0,high:0,medium:0,low:0};const visible=[],playerY=actorGround(player);for(const n of npcs.concat(trafficVisitors)){if(n.liftRide)continue;const flat=Math.hypot(n.x-player.x,n.z-player.z);if(flat>graphics.actors){n.pose.motionX=n.pose.x=n.pose.rx=n.x;n.pose.motionZ=n.pose.z=n.pose.rz=n.z;continue;}const gy=actorGround(n),distance=Math.hypot(flat,gy-playerY);if(distance>graphics.actors){n.pose.motionX=n.pose.x=n.x;n.pose.motionZ=n.pose.z=n.z;continue;}// Reject clearly off-camera actors before animation work.
// Conservative world-space bounds include limbs and the previous smoothed position.
const px=n.pose.rx??n.x,pz=n.pose.rz??n.z;
if(!boxInFrustum(planes,Math.min(n.x,px)-1.4,gy-.4,Math.min(n.z,pz)-1.4,Math.max(n.x,px)+1.4,gy+2.8,Math.max(n.z,pz)+1.4)){
 n.pose.motionX=n.pose.x=n.pose.rx=n.x;n.pose.motionZ=n.pose.z=n.pose.rz=n.z;continue;
}
// Cull residents fully hidden inside opaque walls before animation/mesh work.
 // Include seated/lying offsets and shadow extent in the conservative bounds.
 if(eye&&occluders.length&&buildingAt(n)&&!n.stairActive&&!n.stairWalk){
  const bounds={a:[Math.min(n.x,px)-1.65,gy-.4,Math.min(n.z,pz)-1.65],b:[Math.max(n.x,px)+1.65,gy+2.8,Math.max(n.z,pz)+1.65]};
  if(occluders.some(w=>wallHidesBounds(w,bounds,eye))){n.pose.motionX=n.pose.x=n.pose.rx=n.x;n.pose.motionZ=n.pose.z=n.pose.rz=n.z;continue;}
 }
 humanPose(n,dt,gy);if(actorVisible(n,m))visible.push({n,distance});}visible.sort((a,b)=>a.distance-b.distance);gl.uniform1f(loc.uActor,1);for(let i=0;i<visible.length;i++){const {n,distance}=visible[i],lod=citizenLOD(distance,i,fastMode,highMode);humanDraw(n,lod,distance);}interiorLight(null);gl.uniform1f(loc.uActor,0);}

// Project the animated skeleton onto nearby ground, then feather the silhouette edges.
function modertonIndoorShadow(n,b,f,ground,bones,emit,quality){
 if(n.stairActive||n.stairWalk)return;
 const x=bones(0,.10)[0],z=bones(0,.10)[2];
 const room=f.rooms.find(r=>Math.abs(x-r.x)<r.w&&Math.abs(z-r.z)<r.d);
 const bound={a:b.x-b.w/2+.10,c:b.x+b.w/2-.10,b:b.z-b.d/2+.10,d:b.z+b.d/2-.10};
 if(room&&!b.mcd&&!b.bank&&!b.aurora&&!b.kiosk){bound.a=Math.max(bound.a,room.x-room.w+.10);bound.c=Math.min(bound.c,room.x+room.w-.10);bound.b=Math.max(bound.b,room.z-room.d+.10);bound.d=Math.min(bound.d,room.z+room.d-.10);}
 const on=(X,Z)=>X>=bound.a&&X<=bound.c&&Z>=bound.b&&Z<=bound.d;
 const lit=b.business?.lights!==false;
 function oval(cx,cz,rx,rz,strength,rotation=0){
  if(!on(cx,cz))return;
  // Shrink near walls instead of projecting the decal across rooms or outdoors.
  const safe=Math.min(cx-bound.a,bound.c-cx,cz-bound.b,bound.d-cz),radius=Math.max(rx,rz);
  const scale=Math.max(0,Math.min(1,safe/Math.max(.001,radius)));
  if(scale<.10)return;rx*=scale;rz*=scale;
  const N=quality?16:10,co=Math.cos(rotation),si=Math.sin(rotation);
  const ring=(i,k,a)=>{const t=i*2*Math.PI/N,u=Math.cos(t)*rx*k,v=Math.sin(t)*rz*k;return [cx+u*co-v*si,cz+u*si+v*co,a];};
  for(let i=0;i<N;i++){const a=ring(i,.45,strength*.74),b=ring(i+1,.45,strength*.74),c=ring(i,1,0),d=ring(i+1,1,0);
   for(const p of [[cx,cz,strength],a,b,a,c,d,a,d,b])emit(...p);
  }
 }
 const feet=[bones(4,0),bones(10,0)];
 if(!n.lying)for(const p of feet)if(p[1]-ground<.24)oval(p[0],p[2],.135,.19,lit?.25:.12,n.yaw||0);
 if(!quality)return;
 const lx=room?.x??x,lz=room?.z??z,dx=x-lx,dz=z-lz,L=Math.hypot(dx,dz);
 // A low-opacity soft body shadow supplements the feet. Indoor lights do not follow the sun.
 const shift=Math.min(.29,L*.16),ux=L>.01?dx/L:0,uz=L>.01?dz/L:0;
 oval(x+ux*shift,z+uz*shift,n.lying?.36:.25,n.lying?.62:.37,lit?.15:.07,n.yaw||0);
}
function humanShadows(a){
 const daylight=clamp(a.direct*1.5,0,1);
 const sunDivisor=Math.max(.30,a.sun[1]);
 const parts=[
  [0,.85,0,1.47,.21],[1,1.52,1,1.66,.102],
  [2,0,2,1,.081],[3,0,3,1,.059],[4,.04,4,.10,.071],
  [5,0,5,1,.068],[6,0,6,1,.053],[7,0,7,.08,.041],
  [8,0,8,1,.081],[9,0,9,1,.059],[10,.04,10,.10,.071],
  [11,0,11,1,.068],[12,0,12,1,.053],[13,0,13,.08,.041]
 ];
 for(let i=0;i<citizenShadowActors.length;i++){
  const {n,indoor}=citizenShadowActors[i];
  if(indoor&&(n.floor||0)!==(player.floor||0))continue;
  if(!indoor&&(n.lying||daylight<=.01))continue;
  const ground=actorGround(n),base=i*168;
  const surface=(x,z)=>indoor?ground:groundHeight(x,z);
  const world=(bone,y)=>{
   const k=base+bone*12;
   return [citizenShadowBones[k+3]+citizenShadowBones[k+1]*y,
    citizenShadowBones[k+7]+citizenShadowBones[k+5]*y,
    citizenShadowBones[k+11]+citizenShadowBones[k+9]*y];
  };
  function vertex(p){
   shadeMesh.push(p[0],p[3]+.010,p[1],0,1,0,p[2],0,0,-3.25);
  }
  if(indoor){const f=indoor.floors[n.floor||0];if(f)modertonIndoorShadow(n,indoor,f,ground,world,(x,z,alpha)=>shadeMesh.push(x,ground+.006,z,0,1,0,alpha,0,0,-3.30),highMode);continue;}
  function strip(a,b,r,alpha){
   const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
   const ux=len>.001?dx/len:1,uz=len>.001?dz/len:0;
   const count=Math.min(8,Math.max(2,Math.ceil((len+r)/.32)));
   const sections=[-1,-.54,.54,1];
   function row(t,band){
    const along=(len+r*1.22)*t-r*.61,side=sections[band]*r;
    return [a[0]+along*ux-side*uz,a[1]+along*uz+side*ux,
     (band===1||band===2)&&t>0&&t<1?alpha:0];
   }
   const rows=[];
   for(let j=0;j<=count;j++){
    const points=[];
    for(let band=0;band<4;band++){const p=row(j/count,band);p[3]=surface(p[0],p[1]);points.push(p);}
    rows.push(points);
   }
   for(let j=0;j<count;j++){
    const t0=j/count,t1=(j+1)/count,mid=row((t0+t1)*.5,1),first=rows[j],second=rows[j+1];
    if(!indoor&&(buildingAt({x:mid[0],z:mid[1]})||Math.abs(first[1][3]-second[1][3])>.08))continue;
    for(let band=0;band<3;band++){
     const A=first[band],B=first[band+1],C=second[band+1],D=second[band];
     vertex(A);vertex(B);vertex(C);vertex(A);vertex(C);vertex(D);
    }
   }
  }
  for(const foot of [4,10]){
   const p=world(foot,0);
   if(p[1]-ground<.22)strip([p[0],p[2]-.04],[p[0],p[2]+.10],.16,.30*daylight);
  }
  let reachX=-a.sun[0]/sunDivisor,reachZ=-a.sun[2]/sunDivisor;
  let opacity=daylight*.41;
  if(opacity<.025)continue;
  const scale=Math.min(1,3.5/Math.max(.01,Math.hypot(reachX,reachZ)));
  const projectPoint=(bone,y)=>{
   const p=world(bone,y),height=clamp(p[1]-ground,0,2.1)*scale;
   return [p[0]+reachX*height,p[2]+reachZ*height];
  };
  for(const [a,lo,b,hi,width] of parts){
   strip(projectPoint(a,lo),projectPoint(b,hi),width*(n.appearance?.build||1)+.026,opacity);
  }
 }
}

// Vehicle geometry is built once per detail level, then rigidly transformed by the vertex shader.
function carPosition(c){return trafficCarPose(c)}
function carMesh(c,lod){
 const body=[],glass=[],wheels=[],paint=c.color,black=rgb('242a2f'),rubber=rgb('222428'),metal=rgb('a9b1b8'),trim=rgb('404b53'),seat=rgb(c.id%2?'776c60':'41464c'),white=rgb('dceaf4'),red=rgb('b92225'),darkRed=rgb('682020');
 const B=(x,y,z,w,h,d,col=paint,g=0)=>box(x,y,z,w,h,d,col,g,body);
 const face=(p,col=paint,g=2.7,out=body)=>{const n=norm(cross(p[1].map((v,i)=>v-p[0][i]),p[2].map((v,i)=>v-p[0][i])));quad(...p,n,col,g,out)};
 const beam=(a,b,w,col=paint,g=2.7,out=body)=>{let axis=norm(b.map((v,i)=>v-a[i])),u=norm(cross(axis,Math.abs(axis[1])>.95?[0,0,1]:[0,1,0])),v=cross(axis,u);const r=(p,i)=>p.map((q,j)=>q+w/2*(u[j]*Math.cos(i*Math.PI/2+Math.PI/4)+v[j]*Math.sin(i*Math.PI/2+Math.PI/4)));for(let i=0;i<4;i++)face([r(a,i),r(a,i+1),r(b,i+1),r(b,i)],col,g,out);};
 // Continuous bevelled lower body, sculpted nose, hood, shoulders and rear deck.
 const suv=c.type===1,hatch=c.type===2,L=suv?2.19:2.12,W=suv?.91:.87,roof=suv?1.66:hatch?1.51:1.43,belt=suv?.99:.88;
 const cabFront=1.03,cabRear=hatch?-1.69:suv?-1.60:-1.31,roofFront=.48,roofRear=hatch?-1.39:suv?-1.35:-.87,rx=W*.77,bx=W*.87;
 const profile=[[-L,.73,.38,.70],[-L+.10,.83,.32,.79],[-1.68,W,.30,belt-.05],[-1.13,W,.28,belt],[.95,W,.28,belt],[1.50,W-.015,.30,belt-.06],[L-.15,.80,.34,.72],[L,.70,.40,.65]];
 function sectionAt(z){let i=0;while(i<profile.length-2&&profile[i+1][0]<z)i++;let a=profile[i],b=profile[i+1],t=(z-a[0])/(b[0]-a[0]);return [z,...a.slice(1).map((v,j)=>v+(b[j+1]-v)*t)];}
 const axleZ=[-1.34,1.30],wheelR=.345,archR=.399;
 const zs=new Set([...profile.map(p=>p[0]),cabRear,cabFront]);
 // Sample the arch silhouette rather than leaving the tyre intersecting a solid fender.
 for(const axle of axleZ){for(let i=0;i<=16;i++){let z=axle+archR*Math.cos(i*Math.PI/16);zs.add(z);}zs.add(axle);}
 const sections=[...zs].sort((a,b)=>a-b).filter((z,i,a)=>!i||z-a[i-1]>.00001).map(sectionAt);
 const ring=([z,w,y0,y1])=>{let a=Math.min(...axleZ.map(k=>Math.abs(k-z))),cut=a<archR?.345+Math.sqrt(archR*archR-a*a):0;const edge=Math.max(y0+.14,cut),bottom=Math.max(y0,edge-.055),upper=Math.max(edge+.012,y1-.11);return [[-w*.86,bottom,z],[w*.86,bottom,z],[w,edge,z],[w,upper,z],[w*.87,y1,z],[-w*.87,y1,z],[-w,upper,z],[-w,edge,z]];};
 const rings=sections.map(ring);for(let i=0;i<rings.length-1;i++)for(let j=0;j<8;j++){let k=(j+1)%8;const centerZ=(sections[i][0]+sections[i+1][0])/2;if(j===4&&centerZ>cabRear&&centerZ<cabFront)continue;face([rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j]],paint,2.7);}
 for(const idx of [0,rings.length-1]){const r=rings[idx],cen=[0,(sections[idx][2]+sections[idx][3])/2,sections[idx][0]];for(let j=0;j<8;j++){const k=(j+1)%8;tri(cen,r[idx===0?k:j],r[idx===0?j:k],[0,0,idx===0?-1:1],paint,2.7,body);}}
 // A recessed chassis connects both axles without filling the wheel wells.
 B(0,.30,0,1.10,.16,L*1.78,black);B(0,.445,(cabFront+cabRear)/2,1.28,.12,cabFront-cabRear,trim);
 for(let side of [-1,1]){for(let i=0;i<sections.length-1;i++){let a=sections[i],b=sections[i+1];if(a[0]<cabRear-.00001||b[0]>cabFront+.00001)continue;face([[side*a[1]*.87,a[3],a[0]],[side*.64,a[3]-.025,a[0]],[side*.64,b[3]-.025,b[0]],[side*b[1]*.87,b[3],b[0]]],trim,0);face([[side*.64,.505,a[0]],[side*.64,.505,b[0]],[side*.64,b[3]-.025,b[0]],[side*.64,a[3]-.025,a[0]]],seat,0);}}
 const p=(side,top,z)=>[side*(top?rx:sectionAt(z)[1]*.87),top?roof-.045:sectionAt(z)[3]+.005,z];
 // Window panes: no opaque cabin cube. Thin structural pillars and a separate glass pass.
 for(let side of [-1,1]){const A=p(side,false,cabFront),B1=p(side,true,roofFront),C=p(side,true,roofRear),E=p(side,false,cabRear),T=p(side,true,-.23),U=p(side,false,-.23);face(side===1?[U,T,B1,A]:[A,B1,T,U],white,0,glass);face(side===1?[E,C,T,U]:[U,T,C,E],white,0,glass);for(const [a,b] of [[A,B1],[B1,C],[C,E],[E,A],[T,U]])beam(a,b,.066,paint);}
 const front=[p(-1,false,cabFront),p(1,false,cabFront),p(1,true,roofFront),p(-1,true,roofFront)],rear=[p(1,false,cabRear),p(-1,false,cabRear),p(-1,true,roofRear),p(1,true,roofRear)];face(front,white,0,glass);face(rear,white,0,glass);for(const a of [front,rear]){beam(a[0],a[1],.055,trim);beam(a[2],a[3],.065,paint);}
 // Slightly curved roof surface (center ridge).
 const zz=(roofFront+roofRear)/2;B(0,roof-.025,zz,rx*1.96,.075,roofFront-roofRear+.07,paint,2.7);for(const side of [-1,1]){beam([side*rx,roof-.045,roofRear],[side*rx,roof-.045,roofFront],.075,paint);}
 // Bumpers, radiator grille, license plates, LED optics at both ends.
 B(0,.42,L+.012,1.40,.14,.095,black);B(0,.47,-L-.009,1.43,.15,.10,trim);B(0,.56,L+.027,.78,.15,.045,black);B(0,.55,-L-.055,.38,.115,.028,rgb('dddcd0'));B(0,.43,L+.068,.37,.11,.02,rgb('dddcd0'));
 for(let side of [-1,1]){B(side*.57,.66,L-.006,.36,.15,.115,black);B(side*.57,.67,L+.057,.31,.095,.025,white,5);B(side*.57,.71,L+.06,.30,.022,.028,rgb('e5f4ff'),5);B(side*.62,.70,-L+.015,.34,.17,.11,darkRed);B(side*.62,.70,-L-.05,.30,.10,.025,red,6);B(side*.62,.75,-L-.051,.28,.028,.025,rgb('f04432'),6);B(side*.79,.75,-L+.14,.065,.10,.24,red,6);}
 if(!lod){for(let i=-3;i<=3;i++)B(i*.10,.56,L+.055,.025,.115,.022,metal,2.7);for(let k=0;k<5;k++){B(-.125+k*.057,.55,-L-.071,.022,.055,.005,black);B(-.125+k*.057,.43,L+.081,.022,.055,.005,black);}}
 // Side mirrors, handles and thin inset door lines; wheel housings are dark.
 for(let side of [-1,1]){beam([side*(W-.025),belt+.055,.70],[side*(W+.11),belt+.145,.70],.055,black,0);B(side*(W+.11),belt+.145,.70,.19,.095,.20,paint,2.7);B(side*(W+.11),belt+.145,.595,.15,.068,.015,metal,2.7);for(let z of [.26,-.65])B(side*(W+.006),belt-.14,z,.024,.037,.16,metal,2.7);for(let z of [.84,-.23,-1.32])B(side*(W+.003),belt-.31,z,.009,.39,.014,shadeColor(paint,.55));}
 // Round tyres, alloy wheel faces and inset hubs. All wheels touch the road.
 function wheel(side,z){const N=lod?12:20,cy=wheelR,x=side*(W-.079),R=wheelR,wide=.22,outer=x+side*wide/2,inner=x-side*wide/2;
 const pt=(xx,r,t)=>[xx,cy+Math.cos(t)*r,z+Math.sin(t)*r],normal=[side,0,0];
 for(let j=0;j<N;j++){let a=j*2*Math.PI/N,b=(j+1)*2*Math.PI/N,t=(a+b)/2;
  quad(pt(inner+side*.024,R,a),pt(inner+side*.024,R,b),pt(outer-side*.024,R,b),pt(outer-side*.024,R,a),[0,Math.cos(t),Math.sin(t)],rubber,0,wheels);
  for(const end of [outer,inner]){let sign=Math.sign(end-x),nn=[sign,0,0];quad(pt(end,R-.013,a),pt(end,R-.013,b),pt(end,.235,b),pt(end,.235,a),nn,rubber,0,wheels);tri([end-sign*.014,cy,z],pt(end-sign*.014,.235,a),pt(end-sign*.014,.235,b),nn,trim,0,wheels);}
  // Rounded tread shoulder and contrasting alloy lip.
  for(const end of [outer,inner]){let sign=Math.sign(end-x);quad(pt(end-sign*.024,R,a),pt(end-sign*.024,R,b),pt(end,R-.013,b),pt(end,R-.013,a),norm([sign*.5,Math.cos(t),Math.sin(t)]),rubber,0,wheels);}
  const xx=outer+side*.003;quad(pt(xx,.232,a),pt(xx,.232,b),pt(xx,.202,b),pt(xx,.202,a),normal,metal,2.7,wheels);
 }
 const xx=outer+side*.007;const count=lod?5:7;for(let j=0;j<count;j++){const t=j*2*Math.PI/count;beam([xx,cy+.045*Math.cos(t),z+.045*Math.sin(t)],[xx,cy+.198*Math.cos(t),z+.198*Math.sin(t)],.046,metal,2.7,wheels);}
 // A small valve stem makes even the distant five-spoke wheel visibly rotate.
 box(xx,cy+.222,z,.018,.039,.023,black,0,wheels);box(xx,cy,z,.026,.095,.095,metal,2.7,wheels);
 }
 for(let side of [-1,1])for(let z of axleZ)wheel(side,z);
 // Cabin furniture is positioned from the actual roof and windshield geometry.
 // Sedan rear glass slopes farther forward than the SUV/hatch; keep all occupants inside it.
 const interior=[],I=(x,y,z,w,h,d,col=seat,g=0)=>box(x,y,z,w,h,d,col,g,interior);
 const dashY=belt+.025,seatZ=[.20,Math.max(-1.00,roofRear+.15,cabRear+.49)];
 const seatX=.385,seatTop=.715,backTop=roof-.36,headrestTop=roof-.22;
 I(0,dashY,.695,W*1.35,.115,.26,black);
 I(0,dashY+.067,.67,.25,.025,.15,rgb('536775'));
 I(0,belt-.15,-.12,.17,.15,.83,trim);
 for(let side of [-1,1])for(let row of [0,1]){
  const z=seatZ[row],x=side*seatX;
  I(x,.55,z,.31,.13,.33,trim);
  I(x,.655,z,.40,.12,.42,seat);
  I(x,(seatTop+backTop)/2,z-.205,.40,backTop-seatTop,.115,seat);
  // Headrests are lower than the roof and mounted on the rear of each seat.
  for(let k of [-1,1])I(x+k*.055,(backTop+headrestTop-.12)/2,z-.205,.022,headrestTop-.12-backTop,.022,metal);
  I(x,headrestTop-.067,z-.205,.205,.134,.108,seat);
 }
 // Steering wheel is behind the dashboard and inside the windscreen.
 const steerY=dashY+.065,steerZ=.49;
 for(let j=0;j<(lod?8:14);j++){let n=lod?8:14,a=j*2*Math.PI/n,b=(j+1)*2*Math.PI/n;beam([seatX+.135*Math.cos(a),steerY+.135*Math.sin(a),steerZ],[seatX+.135*Math.cos(b),steerY+.135*Math.sin(b),steerZ],.022,black,0,interior);}
 I(seatX,steerY,steerZ,.083,.083,.05,black);
 I(seatX,steerY,steerZ+.068,.052,.052,.12,trim);
 function person(x,row,i,driver){
  const z=seatZ[row]+.022,ny=roof-.285,torsoY=(.75+ny-.105)/2,torsoH=(ny-.105-.75)/2;
  let skin=rgb(['bf9473','936b51','d1a88d','b67e59'][i%4]),hair=rgb(['3b302b','604b37','342b29','6e5039'][i%4]),shirt=rgb(['657e8e','765f52','65745c','3e4c66'][i%4]);
  humanOval(interior,x,ny,z,.10,.124,.095,skin,lod?6:9,lod?4:6);
  humanOval(interior,x,ny+.071,z-.013,.102,.063,.10,hair,lod?6:9,lod?3:5);
  humanOval(interior,x,ny-.128,z,.048,.068,.048,skin,6,4);
  humanOval(interior,x,torsoY,z-.01,.155,torsoH,.095,shirt,7,4);
  if(!lod){for(let sign of [-1,1]){humanOval(interior,x+sign*.036,ny+.017,z+.089,.011,.007,.005,black,5,3);humanOval(interior,x+sign*.095,ny-.01,z,.016,.029,.018,skin,5,3);}humanOval(interior,x,ny-.012,z+.092,.017,.021,.016,skin,6,4);}
  // Both arms remain in the cabin; hands meet the wheel rather than the windshield.
  const pants=rgb(['344252','494b46','52545a','3e4b59'][i%4]),shoes=rgb('292e32');
  const oval=(p,rx,ry,rz,col)=>humanOval(interior,...p,rx,ry,rz,col,lod?5:7,lod?3:5);
  // Shared anatomical rig: upper arms, forearms, hands, thighs, shins and shoes.
  // Hands rest near the lap on passengers; the driver reaches the steering wheel.
  for(const sign of [-1,1]){const shoulder=[x+sign*.116,ny-.19,z-.015],elbow=[x+sign*.143,Math.max(.785,torsoY-.045),z+.086],hand=driver?[x+sign*.119,steerY+.061,steerZ-.014]:[x+sign*.086,.785,z+.20];
   beam(shoulder,elbow,.085,shirt,0,interior);oval(elbow,.041,.041,.041,shirt);beam(elbow,hand,.066,skin,0,interior);oval(hand,.033,.030,.039,skin);
   const hip=[x+sign*.078,.755,z-.035],knee=[x+sign*.089,.746,z+.275],ankle=[x+sign*.090,.575,z+.35];
   beam(hip,knee,.115,pants,0,interior);oval(knee,.056,.056,.056,pants);beam(knee,ankle,.083,pants,0,interior);oval([ankle[0],.552,ankle[2]+.041],.052,.046,.091,shoes);
  }
 }
 if(!c.empty)person(seatX,0,c.id,true);if(c.passengers>0)person(-seatX,0,c.id+1,false);if(c.passengers>1)person(-seatX,1,c.id+2,false);
 // Audit the same vertices that will actually be uploaded to the GPU, against the
 // sloping front/rear glazing, roof, and a conservative inset side envelope.
 const frontBase=sectionAt(cabFront)[3]+.005,rearBase=sectionAt(cabRear)[3]+.005,roofLine=roof-.045;
 const cabinAudit={vertices:interior.length/10,outside:0,minClearance:Infinity};
 for(let i=0;i<interior.length;i+=10){const x=interior[i],y=interior[i+1],z=interior[i+2];const f=Math.max(0,(y-frontBase)/(roofLine-frontBase)),r=Math.max(0,(y-rearBase)/(roofLine-rearBase));const zMax=cabFront+(roofFront-cabFront)*f,zMin=cabRear+(roofRear-cabRear)*r;const clearance=Math.min(zMax-z,z-zMin,rx-Math.abs(x),roofLine-y);cabinAudit.minClearance=Math.min(cabinAudit.minClearance,clearance);if(clearance<-.00001)cabinAudit.outside++;}
 for(let i=0;i<interior.length;i++)body.push(interior[i]);
 // Exhaust tip behind the rear bumper.
 B(-.58,.29,-L+.02,.16,.10,.21,metal,2.7);B(-.58,.29,-L-.091,.10,.065,.016,black);
 return {body,glass,wheels,cabinAudit,occupants:1+c.passengers,limbs:4*(1+c.passengers)};
}
function vehicleBuffer(a){return {buf:uploadStatic(a),count:a.length};}
function getVehicle(c,lod){const empty=!!c.visitor,cache=empty?c.emptyCache:c.cache;if(!cache[lod]){const a=carMesh({...c,empty},lod);cache[lod]={body:vehicleBuffer(a.body),glass:vehicleBuffer(a.glass),wheels:vehicleBuffer(a.wheels)};}return cache[lod];}
let vehicleVisible=[],vehicleStats={visible:0,triangles:0,particles:0};
function carVisible(p,m){let x=p.x,y=1,z=p.z,w=m[3]*x+m[7]*y+m[11]*z+m[15],cx=m[0]*x+m[4]*y+m[8]*z+m[12],cy=m[1]*x+m[5]*y+m[9]*z+m[13];return w>-4&&Math.abs(cx)<w+5&&Math.abs(cy)<w+5;}
function renderVehicles(m){vehicleVisible=[];vehicleStats={visible:0,triangles:0,particles:0};gl.uniform1f(loc.uVehicle,1);for(const c of cars){const p=carPosition(c),d=dist(p,player);if(d>graphics.cars||!carVisible(p,m))continue;let lod=!fastMode&&d<(megaMode?62:maxMode?49:highMode?40:20)?0:1,a=getVehicle(c,lod);gl.uniform4f(loc.uCarPose,p.x,roadY,p.z,p.yaw);draw(a.body.buf,a.body.count);gl.uniform1f(loc.uVehicle,2);gl.uniform2f(loc.uWheelRoll,Math.cos(c.roll),Math.sin(c.roll));draw(a.wheels.buf,a.wheels.count);gl.uniform1f(loc.uVehicle,1);vehicleVisible.push({c,p,d,a});vehicleStats.visible++;vehicleStats.triangles+=(a.body.count+a.glass.count+a.wheels.count)/30;}gl.uniform1f(loc.uVehicle,0);}
function renderVehicleGlass(){gl.uniform1f(loc.uGlass,2);gl.uniform1f(loc.uVehicle,1);for(const {p,a} of [...vehicleVisible].sort((a,b)=>b.d-a.d)){gl.uniform4f(loc.uCarPose,p.x,roadY,p.z,p.yaw);draw(a.glass.buf,a.glass.count);}gl.uniform1f(loc.uVehicle,0);gl.uniform1f(loc.uGlass,0);}
const effectsBuffer=gl.createBuffer();let exhaustClock=0;const signalBuffer=gl.createBuffer();let signalMesh=new Float32Array(0),signalCount=0,signalLast='';
function signalHeadState(h){const n=trafficNodeMap.get(trafficKey(h.nx,h.nz));if(!n)return 'red';const sig=h.axis==='ped'?trafficCrossingSignal(n,trafficHeadCrossing(n,h)):trafficSignal(n);if(sig.axis!==h.axis)return 'red';if(h.axis==='ped'&&sig.left<3&&Math.floor(trafficClock*3)%2===0)return 'off';return sig.color;}
function renderTrafficSignals(planes){const visible=[],max=fastMode?100:160;for(const h of trafficHeads){const d=Math.hypot(h.x-player.x,h.z-player.z);if(d>max||!boxInFrustum(planes,h.x-1,h.y-1,h.z-1,h.x+1,h.y+1,h.z+1))continue;visible.push([h,signalHeadState(h),d<13&&!fastMode]);}const signature=visible.map(([h,state,detail])=>h.id+':'+state+':'+Number(detail)).join('|');if(signature!==signalLast){signalLast=signature;let count=0;for(const [h,state,detail] of visible){if(state==='off')continue;count+=(h.active[state]?.length||0)+(detail?(h.detail[state]?.length||0):0);}if(signalMesh.length<count)signalMesh=new Float32Array(Math.max(count,signalMesh.length*2));let offset=0;for(const [h,state,detail] of visible){if(state==='off')continue;const active=h.active[state],fine=detail?h.detail[state]:null;if(active){signalMesh.set(active,offset);offset+=active.length;}if(fine){signalMesh.set(fine,offset);offset+=fine.length;}}signalCount=count;gl.bindBuffer(gl.ARRAY_BUFFER,signalBuffer);gl.bufferData(gl.ARRAY_BUFFER,signalMesh.subarray(0,count),gl.DYNAMIC_DRAW);signalAudit.uploads++;signalAudit.activeTriangles=count/30;}if(signalCount)draw(signalBuffer,signalCount);}


function dynamic(dt){D.length=0;for(const c of cars){if(paused)continue;const p=carPosition(c),d=dist(p,player);for(let a of c.smoke){a.age+=dt;a.y+=dt*.22;a.x+=a.dx*dt;a.z+=a.dz*dt;}c.smoke=c.smoke.filter(a=>a.age<1.15&&d<35);if(d>(highMode?39:25)||c.mode==='parked')continue;c.emit+=dt;if(c.emit>(fastMode?.21:.12)){c.emit=0;const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw),L=(c.type===1?2.19:2.12)+.105;c.smoke.push({x:p.x-.58*cs-L*sn,y:roadY+.29,z:p.z+.58*sn-L*cs,dx:-sn*.65,dz:-cs*.65,age:0});}}if(!paused)exhaustClock+=dt;}
function renderVehicleEffects(atm){let out=[];const night=1-atm.daylight;for(const {p,d,c} of vehicleVisible){const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw),point=(x,z)=>[p.x+x*cs+z*sn,roadY+.009,p.z-x*sn+z*cs];if(c.mode!=='parked'&&night>.15&&d<(fastMode?20:45)){for(let side of [-1,1]){let center=point(side*.52,5.0);for(let j=0;j<12;j++){const a=j*Math.PI/6,b=(j+1)*Math.PI/6;for(const [pt,alpha] of [[center,.22],[point(side*.52+1.15*Math.cos(a),5+3.0*Math.sin(a)),0],[point(side*.52+1.15*Math.cos(b),5+3.0*Math.sin(b)),0]])out.push(...pt,0,1,0,alpha,0,0,-4);}}}
 // Small diffuse world-space exhaust puffs, camera-facing and depth-tested.
 if(!fastMode)for(const a of c.smoke){const size=.065+a.age*.22,alpha=.20*Math.pow(1-a.age/1.15,1.4),right=[Math.cos(player.yaw),0,-Math.sin(player.yaw)],up=[-Math.sin(player.yaw)*Math.sin(player.pitch),Math.cos(player.pitch),-Math.cos(player.yaw)*Math.sin(player.pitch)];for(let j=0;j<8;j++){let t=j*Math.PI/4,u=(j+1)*Math.PI/4;const pt=k=>[a.x+size*(right[0]*Math.cos(k)+up[0]*Math.sin(k)),a.y+size*up[1]*Math.sin(k),a.z+size*(right[2]*Math.cos(k)+up[2]*Math.sin(k))];for(const [p2,op] of [[[a.x,a.y,a.z],alpha],[pt(t),0],[pt(u),0]])out.push(...p2,0,1,0,op,0,0,-5);}vehicleStats.particles++;}}
 if(out.length){uploadDynamic(effectsBuffer,out);draw(effectsBuffer,out.length);}}
function norm(a){let l=Math.hypot(...a)||1;return a.map(v=>v/l)}function cross(a,b){return [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]}function dot(a,b){return a.reduce((s,v,i)=>s+v*b[i],0)}function mul(a,b){const c=new Float32Array(16);for(let i=0;i<4;i++)for(let j=0;j<4;j++)for(let k=0;k<4;k++)c[i*4+j]+=a[k*4+j]*b[i*4+k];return c}const VIEW_NEAR=.19,VIEW_FAR=220;function vp(eye,yaw,pitch){let f=[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)],s=norm(cross(f,[0,1,0])),u=cross(s,f);let v=[s[0],u[0],-f[0],0,s[1],u[1],-f[1],0,s[2],u[2],-f[2],0,-dot(s,eye),-dot(u,eye),dot(f,eye),1];let q=1/Math.tan(Math.PI/5.5),asp=cv.width/cv.height,n=VIEW_NEAR,far=VIEW_FAR;return mul([q/asp,0,0,0,0,q,0,0,0,0,(far+n)/(n-far),-1,0,0,2*far*n/(n-far),0],v)}function project(m,x,y,z){let w=m[3]*x+m[7]*y+m[11]*z+m[15];if(w<.2)return null;let a=(m[0]*x+m[4]*y+m[8]*z+m[12])/w,b=(m[1]*x+m[5]*y+m[9]*z+m[13])/w;if(Math.abs(a)>1.1||Math.abs(b)>1.1)return null;return [(a+1)*innerWidth/2,(1-b)*innerHeight/2]}
// Render a soft halo from scene highlights at quarter resolution.
const bloomVS=`attribute vec2 position;varying vec2 uv;
void main(){uv=position*.5+.5;gl_Position=vec4(position,0.,1.);}`;
const bloomFS=`precision highp float;
varying vec2 uv;
uniform sampler2D uImage,uBloom,uLighting,uBlurDepth;
uniform vec2 uStep,uSceneTexel,uBlurRange;
uniform float uStage,uNight,uMega,uUseLighting,uFarBlur,uInteriorPost;
uniform vec3 uRayColor;
vec3 bright(vec2 p){
 vec3 color=texture2D(uImage,p).rgb;
 float luma=dot(color,vec3(.2126,.7152,.0722));
 float peak=max(color.r,max(color.g,color.b));
 float brightness=mix(luma,peak,.28);
 return color*smoothstep(.71-.14*uNight,.96-.06*uNight,brightness);
}
float viewDepth(vec2 p){
 float depth=texture2D(uBlurDepth,clamp(p,.001,.999)).r;
 return uBlurRange.x*uBlurRange.y/(uBlurRange.y-depth*(uBlurRange.y-uBlurRange.x));
}
void smearTap(vec2 offset,float z,float kernel,inout vec3 color,inout float sum){
 vec2 p=clamp(uv+offset,.001,.999);
 float neighbor=viewDepth(p);
 float keepForeground=smoothstep(z*.78,z*.96,neighbor);
 float keepSilhouette=1.-.69*smoothstep(z*1.05,z*1.35,neighbor);
 float weight=kernel*keepForeground*keepSilhouette;
 color+=texture2D(uImage,p).rgb*weight;
 sum+=weight;
}
vec3 blurDistant(vec3 original){
 if(uFarBlur<.5)return original;
 float z=viewDepth(uv);
 if(z<=34.||z>=uBlurRange.y-1.)return original;
 float amount=smoothstep(34.,101.,z);
 // Long, feathered strokes rather than a circular defocus kernel.
 float reach=mix(4.,30.,smoothstep(34.,138.,z));
 vec2 across=vec2(1.,.16+(uv.y-.5)*.30);
 vec2 up=vec2(-across.y,1.);
 vec3 sum=original*.76;
 float total=.76;
 for(int i=1;i<=6;i++){
  float t=float(i)/6.;
  float w=exp(-1.8*t*t);
  vec2 streak=across*(t*reach)*uSceneTexel;
  vec2 feather=up*(sin(t*6.283185)*reach*.055)*uSceneTexel;
  smearTap(streak+feather,z,w,sum,total);
  smearTap(-streak-feather,z,w,sum,total);
 }
 vec2 softEdge=up*reach*.29*uSceneTexel;
 smearTap(softEdge,z,.66,sum,total);
 smearTap(-softEdge,z,.66,sum,total);
 return mix(original,sum/total,amount);
}
void main(){
 vec3 color;
 if(uStage<.5){
  color=(bright(uv+uStep)+bright(uv-uStep)+bright(uv+vec2(uStep.x,-uStep.y))+bright(uv+vec2(-uStep.x,uStep.y)))*.25;
 }else if(uStage<1.5){
  color=texture2D(uImage,uv).rgb*.227027;
  color+=(texture2D(uImage,uv+uStep*1.384615).rgb+texture2D(uImage,uv-uStep*1.384615).rgb)*.316216;
  color+=(texture2D(uImage,uv+uStep*3.230769).rgb+texture2D(uImage,uv-uStep*3.230769).rgb)*.070270;
 }else{
  vec3 scene=blurDistant(texture2D(uImage,uv).rgb);
  vec3 halo=texture2D(uBloom,uv).rgb;
  if(uUseLighting>.5){
   vec2 lighting=texture2D(uLighting,uv).rg;
   scene*=1.-lighting.r*.48;
   scene+=uRayColor*lighting.g*(1.-scene*.56);
  }
  if(uMega>.5){
   vec3 wide=texture2D(uBloom,uv+vec2(uStep.x,0.)).rgb+texture2D(uBloom,uv-vec2(uStep.x,0.)).rgb;
   wide+=texture2D(uBloom,uv+vec2(0.,uStep.y)).rgb+texture2D(uBloom,uv-vec2(0.,uStep.y)).rgb;
   halo=mix(halo,wide*.25,.33);
  }
  // Broad screen-space glow makes close indoor silhouettes look like duplicate outlines.
  float glow=mix(.44+.46*uNight+uMega*.16,.13+.19*uNight,uInteriorPost);
  color=scene+halo*(1.-scene)*glow;
 }
 gl_FragColor=vec4(color,1.);
}`;
const lightingFS=`precision highp float;
varying vec2 uv;
uniform sampler2D uDepth;
uniform vec2 uTexel,uLens,uSunPoint,uViewDepth;
uniform float uSunStrength;
float readDepth(vec2 p){return texture2D(uDepth,clamp(p,vec2(.001),vec2(.999))).r;}
float eyeZ(float depth){return uViewDepth.x*uViewDepth.y/(uViewDepth.y-depth*(uViewDepth.y-uViewDepth.x));}
vec3 positionAt(vec2 p,float z){return vec3((p*2.-1.)*uLens*z,-z);}
float obstruction(vec3 p,vec3 normal,vec2 q,float radius){
 float depth=readDepth(q);
 if(depth>.99998)return 0.;
 vec3 v=positionAt(q,eyeZ(depth))-p;
 float d=length(v);
 float facing=max(dot(normal,v)/max(d,.001)-.10,0.);
 return facing*(1.-smoothstep(radius*.28,radius,d))*smoothstep(.015,.085,d);
}
void main(){
 float ao=0.;
 float depth=readDepth(uv);
 if(depth<.9999){
  float z=eyeZ(depth);
  if(z<38.){
   vec3 p=positionAt(uv,z);
   vec2 dx=vec2(uTexel.x*2.,0.),dy=vec2(0.,uTexel.y*2.);
   float a=eyeZ(readDepth(uv-dx)),b=eyeZ(readDepth(uv+dx));
   float c=eyeZ(readDepth(uv-dy)),d=eyeZ(readDepth(uv+dy));
   vec3 tangent=abs(a-z)<abs(b-z)?p-positionAt(uv-dx,a):positionAt(uv+dx,b)-p;
   vec3 bitangent=abs(c-z)<abs(d-z)?p-positionAt(uv-dy,c):positionAt(uv+dy,d)-p;
   vec3 n=cross(tangent,bitangent);
   n/=max(length(n),.000001);
   if(dot(n,p)>0.)n=-n;
   float radius=mix(.32,.84,smoothstep(2.,18.,z));
   vec2 spread=min(vec2(.045),radius/(2.*max(z,.3)*uLens));
   vec2 small=spread*.39;
   ao+=obstruction(p,n,uv+vec2(small.x,0.),radius)+obstruction(p,n,uv-vec2(small.x,0.),radius);
   ao+=obstruction(p,n,uv+vec2(0.,small.y),radius)+obstruction(p,n,uv-vec2(0.,small.y),radius);
   vec2 diagonal=spread*.69;
   ao+=obstruction(p,n,uv+diagonal,radius)+obstruction(p,n,uv-diagonal,radius);
   ao+=obstruction(p,n,uv+vec2(diagonal.x,-diagonal.y),radius)+obstruction(p,n,uv+vec2(-diagonal.x,diagonal.y),radius);
   ao=clamp(ao*.32,0.,1.)*(1.-smoothstep(22.,38.,z));
  }
 }
 float shafts=0.;
 if(uSunStrength>.001){
  vec2 delta=uSunPoint-uv;
  float aspect=uLens.x/uLens.y;
  float distanceToSun=length(delta*vec2(aspect,1.));
  if(distanceToSun<.66){
   float sky=0.;
   for(int i=1;i<=12;i++){
    float t=float(i)/13.;
    sky+=step(.99998,readDepth(uv+delta*t))*(.46+.54*t);
   }
   float openness=sky/9.24;
   float currentSky=step(.99998,depth);
   float rays=openness*(1.-currentSky*.52)*(1.-smoothstep(.08,.65,distanceToSun));
   shafts=rays*uSunStrength;
  }
 }
 gl_FragColor=vec4(ao,shafts,0.,1.);
}`;
let bloomPipeline=null,bloomUnavailable=false,bloomSize='',bloomTargets=null,lightingPipeline=null,lightingAttempted=false;
const preciseDepthExtension=realGL?gl.getExtension('WEBGL_depth_texture'):null;

function initSceneLighting(){
 if(lightingAttempted)return;
 lightingAttempted=true;
 if(!fullFragmentPrecision||!preciseDepthExtension)return;
 let program,vertex,fragment;
 try{
  vertex=shader(gl.VERTEX_SHADER,bloomVS);fragment=shader(gl.FRAGMENT_SHADER,lightingFS);
  program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const uniforms=Object.fromEntries(['uDepth','uTexel','uLens','uViewDepth','uSunPoint','uSunStrength'].map(k=>[k,gl.getUniformLocation(program,k)]));
  lightingPipeline={program,uniforms,position:gl.getAttribLocation(program,'position')};
 }catch(e){
  if(program)gl.deleteProgram(program);
  console.warn('Depth-based lighting unavailable:',e);
 }finally{if(vertex)gl.deleteShader(vertex);if(fragment)gl.deleteShader(fragment);}
}

function deleteBloomTarget(target){
 if(!target)return;
 gl.deleteFramebuffer(target.frame);
 gl.deleteTexture(target.color);
 if(target.depth)gl.deleteRenderbuffer(target.depth);
 if(target.depthTexture)gl.deleteTexture(target.depthTexture);
 if(target.waterCopy)gl.deleteTexture(target.waterCopy);
}
function makeBloomTarget(w,h,usesDepth,sampleDepth=false){
 const frame=gl.createFramebuffer(),color=gl.createTexture();
 const depth=usesDepth&&!sampleDepth?gl.createRenderbuffer():null;
 const depthTexture=usesDepth&&sampleDepth?gl.createTexture():null;
 const target={frame,color,depth,depthTexture,w,h};
 if(!frame||!color||(usesDepth&&!depth&&!depthTexture)){deleteBloomTarget(target);return null;}
 gl.bindTexture(gl.TEXTURE_2D,color);
 gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
 gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
 gl.bindFramebuffer(gl.FRAMEBUFFER,frame);
 gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
 if(depth){
  gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
 }
 if(depthTexture){
  gl.bindTexture(gl.TEXTURE_2D,depthTexture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT,w,h,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_INT,null);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depthTexture,0);
 }
 if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE)return target;
 deleteBloomTarget(target);
 return null;
}
function beginBloom(){
 if(!realGL||!maxMode){
  if(bloomTargets){for(const target of bloomTargets)deleteBloomTarget(target);bloomTargets=null;bloomSize='';}
  return false;
 }
 if(bloomUnavailable)return false;
 if(!bloomPipeline){
  let program,vertex,fragment,buf;
  try{
   program=gl.createProgram();
   vertex=shader(gl.VERTEX_SHADER,bloomVS);
   const source=gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER,gl.HIGH_FLOAT)?.precision===0?bloomFS.replace('highp','mediump'):bloomFS;
   fragment=shader(gl.FRAGMENT_SHADER,source);
   gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
   if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
   buf=gl.createBuffer();if(!buf)throw Error('Bloom vertex buffer unavailable');
   gl.bindBuffer(gl.ARRAY_BUFFER,buf);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
   const uniforms=Object.fromEntries(['uImage','uBloom','uLighting','uStep','uStage','uNight','uMega','uUseLighting','uRayColor','uBlurDepth','uSceneTexel','uBlurRange','uFarBlur','uInteriorPost'].map(k=>[k,gl.getUniformLocation(program,k)]));
   bloomPipeline={program,buf,position:gl.getAttribLocation(program,'position'),uniforms,
    limit:Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))};
  }catch(e){
   if(program)gl.deleteProgram(program);if(buf)gl.deleteBuffer(buf);
   bloomUnavailable=true;console.warn('Bloom unavailable:',e);return false;
  }finally{if(vertex)gl.deleteShader(vertex);if(fragment)gl.deleteShader(fragment);}
 }
 if(megaMode)initSceneLighting();
 const w=cv.width,h=cv.height,size=w+'x'+h+(megaMaxMode?':megaMax':megaMode?':mega':'');
 if(size!==bloomSize){
  bloomSize=size;
  if(bloomTargets)for(const target of bloomTargets)deleteBloomTarget(target);
  bloomTargets=null;
  if(Math.max(w,h)>bloomPipeline.limit)return false;
  const smallW=Math.max(1,Math.round(w/4)),smallH=Math.max(1,Math.round(h/4));
  const canSample=megaMode&&lightingPipeline;
  const scene=(preciseDepthExtension?makeBloomTarget(w,h,true,true):null)||makeBloomTarget(w,h,true);
  const targets=[scene,makeBloomTarget(smallW,smallH,false),makeBloomTarget(smallW,smallH,false)];
  if(targets.every(Boolean)){
   if(canSample&&scene.depthTexture){
    const lightingScale=Math.min(.46,Math.sqrt((mobile?270000:740000)/(w*h)));
    const light=makeBloomTarget(Math.max(1,Math.round(w*lightingScale)),Math.max(1,Math.round(h*lightingScale)),false);
    if(light)targets.push(light);
   }
   bloomTargets=targets;
  }else for(const target of targets)deleteBloomTarget(target);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
 }
 if(!bloomTargets)return false;
 gl.bindFramebuffer(gl.FRAMEBUFFER,bloomTargets[0].frame);
 return true;
}
function screenSun(atm,m,inside){
 if(inside||atm.sun[1]<.08||atm.direct<.10)return [.5,.5,0];
 const [x,y,z]=atm.sun;
 const forward=m[3]*x+m[7]*y+m[11]*z;
 if(forward<=.15)return [.5,.5,0];
 const u=.5+.5*(m[0]*x+m[4]*y+m[8]*z)/forward;
 const v=.5+.5*(m[1]*x+m[5]*y+m[9]*z)/forward;
 const edge=clamp(1-Math.max(-u,u-1,-v,v-1)/.15,0,1);
 return [clamp(u,0,1),clamp(v,0,1),edge*atm.direct*(.34+.35*atm.twilight)*(1-.60*weather.cloud)];
}
function finishBloom(atm,m,inside){
 const [scene,blur,ping,light]=bloomTargets;
 // SSAO is computed at reduced resolution with a large kernel, which produces
 // displaced furniture halos indoors. Use the existing local lighting/contact
 // shadows instead, and leave the full exterior pass unchanged.
 const useLighting=!!light&&!inside;
 const {program,buf,position,uniforms}=bloomPipeline;
 gl.disable(gl.DEPTH_TEST);
 gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 if(useLighting){
  const lighting=lightingPipeline, q=Math.tan(Math.PI/5.5);
  const [sunU,sunV,strength]=screenSun(atm,m,inside);
  gl.bindFramebuffer(gl.FRAMEBUFFER,light.frame);gl.viewport(0,0,light.w,light.h);
  gl.useProgram(lighting.program);
  gl.enableVertexAttribArray(lighting.position);gl.vertexAttribPointer(lighting.position,2,gl.FLOAT,false,0,0);
  gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,scene.depthTexture);
  gl.uniform1i(lighting.uniforms.uDepth,6);
  gl.uniform2f(lighting.uniforms.uTexel,1/scene.w,1/scene.h);
  gl.uniform2f(lighting.uniforms.uViewDepth,VIEW_NEAR,VIEW_FAR);
  gl.uniform2f(lighting.uniforms.uLens,q*scene.w/scene.h,q);
  gl.uniform2f(lighting.uniforms.uSunPoint,sunU,sunV);gl.uniform1f(lighting.uniforms.uSunStrength,strength);
  gl.drawArrays(gl.TRIANGLES,0,3);
  gl.disableVertexAttribArray(lighting.position);
 }
 gl.useProgram(program);
 gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,2,gl.FLOAT,false,0,0);
 gl.uniform1i(uniforms.uImage,0);gl.uniform1i(uniforms.uBloom,3);
 gl.uniform1f(uniforms.uNight,1-atm.daylight);
 gl.uniform1i(uniforms.uLighting,7);gl.uniform1f(uniforms.uMega,megaMode?1:0);
 gl.uniform1f(uniforms.uUseLighting,useLighting?1:0);
 gl.uniform1f(uniforms.uInteriorPost,inside?1:0);
 gl.uniform1f(uniforms.uFarBlur,!inside&&megaMaxMode&&fullFragmentPrecision&&scene.depthTexture?1:0);
 gl.uniform1i(uniforms.uBlurDepth,2);
 gl.uniform2f(uniforms.uBlurRange,VIEW_NEAR,VIEW_FAR);
 gl.uniform2f(uniforms.uSceneTexel,1/scene.w,1/scene.h);
 gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,scene.depthTexture||scene.color);
 gl.uniform3f(uniforms.uRayColor,atm.tint[0],atm.tint[1]*.91,atm.tint[2]*.76);
 gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,useLighting?light.color:scene.color);
 // Keep both samplers complete and distinct from the current draw attachment.
 gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,scene.color);
 gl.activeTexture(gl.TEXTURE0);
 function pass(target,input,stage,x,y){
  gl.bindFramebuffer(gl.FRAMEBUFFER,target?.frame||null);
  gl.viewport(0,0,target?.w||cv.width,target?.h||cv.height);
  gl.bindTexture(gl.TEXTURE_2D,input.color);
  gl.uniform1f(uniforms.uStage,stage);gl.uniform2f(uniforms.uStep,x,y);
  gl.drawArrays(gl.TRIANGLES,0,3);
 }
 pass(blur,scene,0,1.25/scene.w,1.25/scene.h);
 pass(ping,blur,1,1.40/blur.w,0);
 pass(blur,ping,1,0,1.40/blur.h);
 gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,blur.color);
 gl.activeTexture(gl.TEXTURE0);pass(null,scene,2,megaMode?4.5/blur.w:0,megaMode?4.5/blur.h:0);
 gl.disableVertexAttribArray(position);gl.enable(gl.DEPTH_TEST);gl.useProgram(prog);
}
const depthVS=`attribute vec3 position,normal;uniform mat4 lightVP;
varying highp vec2 groundSurface;
void main(){
 groundSurface=vec2(position.y,normal.y);
 gl_Position=lightVP*vec4(position,1.);
}`;
const depthFS=`precision highp float;
varying highp vec2 groundSurface;
void main(){
 float h=groundSurface.x;
 // Flat pavement, decals and the base plane receive shadows but do not cast them.
 if(groundSurface.y>.94&&(abs(h-.22)<.023||abs(h-.005)<.015||abs(h+.04)<.014||abs(h+.085)<.012))discard;
 float depth=min(gl_FragCoord.z,.99999);
 vec2 packedDepth=fract(depth*vec2(1.,255.));
 packedDepth.x-=packedDepth.y/255.;
 gl_FragColor=vec4(packedDepth,0.,1.);
}`;
let sunShadow=null,shadowUnavailable=false;
let visualClock=null,visualClockFrame=0;
function updateVisualClock(actual,now){
 if(visualClock===null)visualClock=actual;
 else{
  const dt=clamp((now-visualClockFrame)/1000,0,.12);
  const delta=((actual-visualClock+2160)%1440)-720;
  visualClock=(visualClock+delta*(1-Math.exp(-dt/.16))+1440)%1440;
 }
 visualClockFrame=now;
 return visualClock;
}

function sunShadowMatrix(sun,center,size){
 const side=norm(cross([0,1,0],sun)),up=cross(sun,side);
 const radius=67,depth=115,texel=radius*2/size;
 const x=Math.round(dot(side,center)/texel)*texel;
 const y=Math.round(dot(up,center)/texel)*texel;
 return new Float32Array([
  side[0]/radius,up[0]/radius,-sun[0]/depth,0,
  side[1]/radius,up[1]/radius,-sun[1]/depth,0,
  side[2]/radius,up[2]/radius,-sun[2]/depth,0,
  -x/radius,-y/radius,dot(sun,center)/depth,1
 ]);
}
function initSunShadow(){
 const size=Math.min(mobile?1024:megaMode?2560:2048,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
 if(size<512)return null;
 let target,program,vertex,fragment;
 try{
  vertex=shader(gl.VERTEX_SHADER,depthVS);fragment=shader(gl.FRAGMENT_SHADER,depthFS);
  program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.activeTexture(gl.TEXTURE4);
  function createShadowTarget(){
   const result=makeBloomTarget(size,size,true);
   if(result){
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
   }
   return result;
  }
  target=createShadowTarget();
  if(!target)throw Error('Sun shadow framebuffer unavailable');
  const history=createShadowTarget();
  return {target,history,program,mega:megaMode,position:gl.getAttribLocation(program,'position'),normal:gl.getAttribLocation(program,'normal'),vp:gl.getUniformLocation(program,'lightVP')};
 }catch(e){
  deleteBloomTarget(target);if(program)gl.deleteProgram(program);
  console.warn('Sun shadows unavailable:',e);
  return null;
 }finally{
  if(vertex)gl.deleteShader(vertex);if(fragment)gl.deleteShader(fragment);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);gl.activeTexture(gl.TEXTURE0);
 }
}
function updateSunShadow(atm,now){
 if(!supportsSunShadows)return;
 gl.uniform1i(loc.uSunShadow,4);gl.uniform1i(loc.uPrevSunShadow,5);
 gl.uniform3f(loc.uShadowOptions,0,0,1);
 gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);
 gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);
 gl.activeTexture(gl.TEXTURE0);
 if(sunShadow&&(!ultraMode||sunShadow.mega!==megaMode)){
  deleteBloomTarget(sunShadow.target);deleteBloomTarget(sunShadow.history);
  gl.deleteProgram(sunShadow.program);sunShadow=null;
 }
 if(!ultraMode)return;
 if(shadowUnavailable||atm.direct<.09||atm.sun[1]<.065){
  if(sunShadow){sunShadow.matrix=null;sunShadow.previous=null;}
  return;
 }
 if(!sunShadow){sunShadow=initSunShadow();if(!sunShadow){shadowUnavailable=true;return;}}
 const {program,position,normal,vp}=sunShadow;
 if(!sunShadow.matrix||now-sunShadow.last>=170&&
   (Math.hypot(player.x-sunShadow.x,player.z-sunShadow.z)>.85||dot(sunShadow.sun,atm.sun)<.99999996)){
  if(sunShadow.history&&sunShadow.matrix){
   const previousTarget=sunShadow.target;
   sunShadow.target=sunShadow.history;
   sunShadow.history=previousTarget;
   const shortChange=dot(sunShadow.sun,atm.sun)>.995&&Math.hypot(player.x-sunShadow.x,player.z-sunShadow.z)<10;
   sunShadow.previous=shortChange?sunShadow.matrix:null;
  }
  const target=sunShadow.target;
  const matrix=sunShadowMatrix(atm.sun,[player.x,2,player.z],target.w);
  const planes=frustum(matrix);
  gl.bindFramebuffer(gl.FRAMEBUFFER,target.frame);gl.viewport(0,0,target.w,target.h);
  gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.useProgram(program);gl.uniformMatrix4fv(vp,false,matrix);
  if(gpuVaoExt)gpuVaoExt.bindVertexArrayOES(null);
  gl.enableVertexAttribArray(position);gl.enableVertexAttribArray(normal);
  // Move surfaces away from their own light-depth samples, especially at low sun angles.
  gl.enable(gl.POLYGON_OFFSET_FILL);gl.polygonOffset(1.7,6);
  function caster(buffer,count){
   if(!count)return;
   gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.vertexAttribPointer(position,3,gl.FLOAT,false,40,0);gl.vertexAttribPointer(normal,3,gl.FLOAT,false,40,12);
   const index=gpuIndexRecords.get(buffer);
   if(index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index.ib);gl.drawElements(gl.TRIANGLES,index.n,index.type,0);}
   else gl.drawArrays(gl.TRIANGLES,0,count/10);
  }
  for(const chunk of streetChunks)if(inFrustum(chunk.bounds,planes))caster(chunk.buffer,chunk.count);
  for(const b of buildings){
    if((b.floors.length>1&&!inFrustum(renderBoundsFor(b),planes)))continue;
    for(const f of b.floors)if(inFrustum(f.bounds,planes))caster(f.shellBuffer,f.shellCount);
   }
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.disableVertexAttribArray(position);gl.disableVertexAttribArray(normal);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);gl.useProgram(prog);
  Object.assign(sunShadow,{matrix,last:now,x:player.x,z:player.z,sun:atm.sun});
 }
 const previous=sunShadow.previous;
 const blend=previous?clamp((now-sunShadow.last)/155,0,1):1;
 gl.activeTexture(gl.TEXTURE4);gl.bindTexture(gl.TEXTURE_2D,sunShadow.target.color);
 gl.activeTexture(gl.TEXTURE5);gl.bindTexture(gl.TEXTURE_2D,previous?sunShadow.history.color:sunShadow.target.color);
 gl.activeTexture(gl.TEXTURE0);
 gl.uniformMatrix4fv(loc.uShadowMatrix,false,sunShadow.matrix);
 gl.uniformMatrix4fv(loc.uPrevShadowMatrix,false,previous||sunShadow.matrix);
 const strength=clamp((atm.sun[1]-.065)/.10,0,1)*clamp((atm.direct-.09)/.13,0,1);
 gl.uniform3f(loc.uShadowOptions,strength,1/sunShadow.target.w,blend);
}
let puddleTargets=[null,null],puddleSize='';
function puddleVP(view,waterHeight){
 return mul(view,[1,0,0,0,0,-1,0,0,0,0,1,0,0,waterHeight*2,0,1]);
}
// Draw dynamic objects into the reflected scene without advancing animation or
// overwriting the visibility lists used by the main render pass.
function drawPuddleActors(reflected,planes){
 gl.uniform1f(loc.uVehicle,1);
 for(const c of cars){
  const p=carPosition(c),distance=dist(p,player);
  if(distance>66||!carVisible(p,reflected))continue;
  const mesh=getVehicle(c,distance<30?0:1);
  gl.uniform4f(loc.uCarPose,p.x,roadY,p.z,p.yaw);
  draw(mesh.body.buf,mesh.body.count);
  gl.uniform1f(loc.uVehicle,2);
  gl.uniform2f(loc.uWheelRoll,Math.cos(c.roll),Math.sin(c.roll));
  draw(mesh.wheels.buf,mesh.wheels.count);
  gl.uniform1f(loc.uVehicle,1);
 }
 gl.uniform1f(loc.uVehicle,0);
 gl.uniform1f(loc.uActor,1);
 citizenFaceUniform.fill(0);
 gl.uniform4fv(loc.uFace,citizenFaceUniform);
 gl.uniform2f(loc.uEyeMotion,0,0);
 for(const n of npcs.concat(trafficVisitors)){
  if(n.liftRide)continue;
  const distance=dist(n,player);
  if(distance>66||buildingAt(n))continue;
  const x=n.pose.rx??n.x,z=n.pose.rz??n.z,y=n.pose.ground;
  if(!Number.isFinite(y)||!boxInFrustum(planes,x-1.4,y-.4,z-1.4,x+1.4,y+2.8,z+1.4))continue;
  const lod=distance<18?1:2;
  const mesh=gpuHuman(n,lod),bones=actorBones(n,n.pose,distance<26);
  gl.uniform4fv(loc['uBones[0]'],bones);
  draw(mesh.buf,mesh.count);
 }
 gl.uniform1f(loc.uActor,0);
 interiorLight(null);
}
function drawPuddlePlane(target,height,atm,view,eye){
 const reflected=puddleVP(view,height),planes=frustum(reflected);
 gl.bindFramebuffer(gl.FRAMEBUFFER,target.frame);gl.viewport(0,0,target.w,target.h);
 gl.clearColor(...atm.fog,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 gl.uniform4f(loc.uRainMirror,-1,height,0,weather.rain);
 gl.uniformMatrix4fv(loc.uVP,false,reflected);
 gl.uniform3fv(loc.uEye,[eye[0],2*height-eye[1],eye[2]]);
 gl.uniform1f(loc.uIndoor,0);
 interiorLight(null);
 for(const chunk of streetChunks){
  const {a,b}=chunk.bounds;
  const dx=Math.max(0,a[0]-player.x,player.x-b[0]),dz=Math.max(0,a[2]-player.z,player.z-b[2]);
  if(dx*dx+dz*dz<66*66&&inFrustum(chunk.bounds,planes))draw(chunk.buffer,chunk.count);
 }
 for(const b of buildings){
  if(dist(b,player)>84||(b.floors.length>1&&!inFrustum(renderBoundsFor(b),planes)))continue;
  for(const f of b.floors)if(inFrustum(f.bounds,planes)){
   interiorLight(b);draw(f.shellBuffer,f.shellCount);
  }
 }
 interiorLight(null);drawPuddleActors(reflected,planes);drawSky(atm,true);
}
let streetContactTexture=null;
function buildStreetContactMap(size){
 const contact=new Uint8Array(size*size),step=280/size;
 function add(x,z,w,d,r,strength){
  const minX=Math.max(0,Math.floor((x-w-r+110)/step)),maxX=Math.min(size-1,Math.ceil((x+w+r+110)/step));
  const minZ=Math.max(0,Math.floor((z-d-r+110)/step)),maxZ=Math.min(size-1,Math.ceil((z+d+r+110)/step));
  for(let j=minZ;j<=maxZ;j++)for(let i=minX;i<=maxX;i++){
   const dx=Math.max(0,Math.abs((i+.5)*step-x-110)-w),dz=Math.max(0,Math.abs((j+.5)*step-z-110)-d);
   const edge=1-Math.min(1,Math.hypot(dx,dz)/r);
   const k=j*size+i;
   contact[k]=Math.max(contact[k],Math.round(255*strength*edge*edge));
  }
 }
 for(const b of buildings)add(b.x,b.z,b.w/2,b.d/2,1.6,.84);
 for(const p of streetSolids)if(p.w<=2.7&&p.d<=2.7)add(p.x,p.z,p.w*.82,p.d*.79,Math.min(1.1,.31+p.w*.32+p.d*.28),.69);
 return contact;
}
function bindStreetContact(){
 gl.uniform1i(loc.uStreetContact,3);
 gl.activeTexture(gl.TEXTURE3);
 if(megaMaxMode&&!streetContactTexture){
  streetContactTexture=gl.createTexture();
  if(streetContactTexture){
   const size=mobile?512:1024;
   gl.bindTexture(gl.TEXTURE_2D,streetContactTexture);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,size,size,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,buildStreetContactMap(size));
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  }
 }
 gl.bindTexture(gl.TEXTURE_2D,streetContactTexture||cityLightTexture);
 gl.activeTexture(gl.TEXTURE0);
}
function renderPuddleMirror(atm,view,eye,inside){
 if(!supportsRainMirror)return;
 gl.uniform1i(loc.uPuddleScene,6);gl.uniform1i(loc.uWalkMirror,7);
 gl.uniform4f(loc.uRainMirror,0,0,0,weather.rain);
 gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);
 gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);gl.activeTexture(gl.TEXTURE0);
 if(!ultraMode||weather.wet<.15){
  for(const target of puddleTargets)deleteBloomTarget(target);
  puddleTargets=[null,null];puddleSize='';
  return;
 }
 if(eye[1]>=12)return;
 const w=Math.max(1,Math.min(mobile?420:700,Math.round(cv.width*.34)));
 const h=Math.max(1,Math.round(w*cv.height/cv.width));
 const size=w+'x'+h;
 if(size!==puddleSize){
  puddleSize=size;
  for(const target of puddleTargets)deleteBloomTarget(target);
  const allocate=()=> (preciseDepthExtension?makeBloomTarget(w,h,true,true):null)||makeBloomTarget(w,h,true);
  puddleTargets=[allocate(),allocate()];
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.bindRenderbuffer(gl.RENDERBUFFER,null);
 }
 const [road,walk]=puddleTargets;
 if(!road&&!walk)return;
 if(road)drawPuddlePlane(road,roadY,atm,view,eye);
 if(walk)drawPuddlePlane(walk,paveY,atm,view,eye);
 gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,cv.width,cv.height);
 gl.uniformMatrix4fv(loc.uVP,false,view);gl.uniform3fv(loc.uEye,eye);gl.uniform1f(loc.uIndoor,inside?1:0);
 gl.activeTexture(gl.TEXTURE6);gl.bindTexture(gl.TEXTURE_2D,road?.color||cityLightTexture);
 gl.activeTexture(gl.TEXTURE7);gl.bindTexture(gl.TEXTURE_2D,walk?.color||cityLightTexture);gl.activeTexture(gl.TEXTURE0);
 gl.uniform2f(loc.uMirrorTexel,1/w,1/h);
 gl.uniform4f(loc.uRainMirror,(road?1:0)+(walk?2:0),1/cv.width,1/cv.height,weather.rain);
}
const poolVS=`attribute vec3 aPosition;
uniform mat4 uView;
varying vec3 vWorld;
void main(){vWorld=aPosition;gl_Position=uView*vec4(aPosition,1.);}`;
const poolFS=`precision mediump float;
varying vec3 vWorld;
uniform sampler2D uBackdrop;
uniform vec2 uSize;
uniform vec3 uEye,uCenter,uSkyColor,uSun,uTint;
uniform float uTime,uDay,uRain,uDirect;
void main(){
 vec2 p=vWorld.xz-uCenter.xz;
 float radius=length(p);
 float angle=atan(p.y,p.x);
 float sector=floor(angle/.785398+.5)*.785398;
 vec2 delta=p-1.62*vec2(cos(sector),sin(sector));
 float d=max(length(delta),.001);
 float phase=d*43.-uTime*15.;
 float wave=sin(phase)*exp(-d*3.8);
 vec2 ripples=vec2(sin(p.x*13.+p.y*9.-uTime*4.),cos(p.y*17.-p.x*9.+uTime*4.6))*.047;
 ripples+=delta/d*wave*.16;
 ripples+=vec2(cos(p.y*31.+uTime*13.),sin(p.x*29.-uTime*15.))*uRain*.024;
 vec3 normal=normalize(vec3(ripples.x,1.,ripples.y));
 vec3 view=normalize(uEye-vWorld);
 float rim=1.-smoothstep(1.62,1.818,radius);
 vec2 uv=gl_FragCoord.xy*uSize;
 float screenEdge=smoothstep(0.,.026,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
 float waterColumn=.47+.53*smoothstep(.06,.45,dot(view,normal));
 vec2 displaced=uv+ripples*rim*screenEdge*waterColumn*.052;
 vec3 transmitted=texture2D(uBackdrop,clamp(displaced,.001,.999)).rgb*vec3(.73,.90,.88);
 float lens=.5+.5*sin(p.x*31.+p.y*22.-uTime*3.1)*sin(p.y*27.-p.x*19.+uTime*3.7);
 float fineLens=.50+.50*cos(p.x*44.-p.y*32.+uTime*4.2);
 transmitted+=vec3(.17,.19,.14)*pow(lens,3.)*(.58+.42*fineLens)*uDirect*rim;
 vec3 reflected=reflect(-view,normal);
 float fresnel=.05+.70*pow(clamp(1.-dot(view,normal),0.,1.),4.);
 vec3 surface=mix(vec3(.25,.36,.41),uSkyColor,clamp(reflected.y,0.,1.))*(.31+.69*uDay);
 float glint=pow(max(dot(reflected,uSun),0.),74.)*uDirect;
 surface+=uTint*glint*.81;
 vec3 color=mix(transmitted,surface,fresnel);
 float foam=(1.-smoothstep(.035,.135,d))*(.42+.58*pow(max(0.,sin(phase*.57)),2.));
 color=mix(color,vec3(.71,.87,.89)*(.43+.57*uDay),foam*.46);
 gl_FragColor=vec4(color,1.);
}`;
let fountainBuffer=null,poolPipeline=null,poolUnavailable=false;
function initPoolPipeline(){
 let vertex,fragment,program;
 try{
  vertex=shader(gl.VERTEX_SHADER,poolVS);fragment=shader(gl.FRAGMENT_SHADER,poolFS);
  program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const uniforms=Object.fromEntries(['uView','uBackdrop','uSize','uEye','uCenter','uSkyColor','uSun','uTint','uTime','uDay','uRain','uDirect'].map(k=>[k,gl.getUniformLocation(program,k)]));
  return {program,uniforms,position:gl.getAttribLocation(program,'aPosition')};
 }catch(e){
  if(program)gl.deleteProgram(program);
  poolUnavailable=true;
  console.warn('Fountain refraction unavailable:',e);
  return null;
 }finally{if(vertex)gl.deleteShader(vertex);if(fragment)gl.deleteShader(fragment);}
}
function renderFountainSurface(atm,m,eye,bloomActive,planes){
 const pool=fountainWaterCenter;
 if(!pool||dist(pool,player)>graphics.view)return;
 if(!inFrustum({a:[pool.x-1.82,pool.y-.01,pool.z-1.82],b:[pool.x+1.82,pool.y+.01,pool.z+1.82]},planes))return;
 if(!fountainBuffer)fountainBuffer=uploadStatic(fountainSurface);
 if(megaMaxMode&&bloomActive&&!poolUnavailable&&dist(pool,player)<33){
  if(!poolPipeline)poolPipeline=initPoolPipeline();
  if(poolPipeline){
   const [scene]=bloomTargets;
   // Keep the copy with the scene so the existing resize and cleanup handle it.
   let backdrop=scene.waterCopy;
   if(!backdrop){
    backdrop=gl.createTexture();
    if(backdrop){
     scene.waterCopy=backdrop;
     gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,backdrop);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
     gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,scene.w,scene.h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
     gl.activeTexture(gl.TEXTURE0);
    }
   }
   if(backdrop){
    const {program,uniforms,position}=poolPipeline;
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,backdrop);
    gl.copyTexSubImage2D(gl.TEXTURE_2D,0,0,0,0,0,scene.w,scene.h);
    if(gpuVaoExt)gpuVaoExt.bindVertexArrayOES(null);
    gl.useProgram(program);gl.bindBuffer(gl.ARRAY_BUFFER,fountainBuffer);
    gl.enableVertexAttribArray(position);gl.vertexAttribPointer(position,3,gl.FLOAT,false,40,0);
    gl.uniform1i(uniforms.uBackdrop,2);gl.uniform2f(uniforms.uSize,1/scene.w,1/scene.h);
    gl.uniformMatrix4fv(uniforms.uView,false,m);gl.uniform3fv(uniforms.uEye,eye);
    gl.uniform3f(uniforms.uCenter,pool.x,pool.y,pool.z);
    gl.uniform3fv(uniforms.uSkyColor,atm.skyTint);gl.uniform3fv(uniforms.uSun,atm.sun);gl.uniform3fv(uniforms.uTint,atm.tint);
    gl.uniform1f(uniforms.uTime,speechClock%(Math.PI*20));gl.uniform1f(uniforms.uDay,atm.daylight);
    gl.uniform1f(uniforms.uRain,weather.rain);gl.uniform1f(uniforms.uDirect,atm.direct);
    const index=gpuIndexRecords.get(fountainBuffer);
    if(index){gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,index.ib);gl.drawElements(gl.TRIANGLES,index.n,index.type,0);}
    else gl.drawArrays(gl.TRIANGLES,0,fountainSurface.length/10);
    gl.disableVertexAttribArray(position);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,null);
    gl.useProgram(prog);gl.activeTexture(gl.TEXTURE0);
    return;
   }
  }
 }
 draw(fountainBuffer,fountainSurface.length);
}
const keys={},joy={x:0,y:0};let dragging=null;function resize(){const w=Math.max(1,cv.clientWidth||innerWidth),h=Math.max(1,cv.clientHeight||innerHeight),dpr=devicePixelRatio||1;const device=mobile?0:1;let d=Math.min(dpr,graphics.dpr[device])*graphics.scale;// Keep desktop frame cost bounded even in large browser windows.
const pixelCap=mobile?graphics.pixels[device]:Math.min(graphics.pixels[device],1920*1080);d=Math.min(d,Math.sqrt(pixelCap/(w*h)));const ww=Math.max(1,Math.round(w*d)),hh=Math.max(1,Math.round(h*d));if(cv.width!==ww||cv.height!==hh){cv.width=ww;cv.height=hh;}gl.viewport(0,0,ww,hh);}
addEventListener('resize',resize);resize();
const controlMedia=matchMedia('(pointer:coarse)');function syncControls(){const touch=controlMedia.matches||(!matchMedia('(pointer:fine)').matches&&navigator.maxTouchPoints>0);document.body.classList.toggle('desktop-controls',!touch);if(!touch){runToggle=false;$('run').setAttribute('aria-pressed','false');resetTouchMovement();}}controlMedia.addEventListener?.('change',syncControls);document.body.classList.toggle('desktop-controls',!(controlMedia.matches||(!matchMedia('(pointer:fine)').matches&&navigator.maxTouchPoints>0)));
function toggleCompact(id,button,on,off){$(button).onclick=()=>{const expanded=$(id).classList.toggle('expanded');$(button).textContent=expanded?on:off;$(button).setAttribute('aria-expanded',String(expanded));};}
toggleCompact('taskDock','maptoggle','Задачи ▴','Задачи ▾');
const moveCodes=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight','ShiftLeft','ShiftRight']);
const wantsToRun=()=>keys.ShiftLeft||keys.ShiftRight||runToggle;
function clearPlayerInput(){
 for(const key of moveCodes)keys[key]=false;
 dragging=null;resetTouchMovement();
}
addEventListener('keydown',e=>{
 const code=e.code;
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.target instanceof Element&&e.target.closest('input,select,textarea,[contenteditable]:not([contenteditable="false"])')&&code!=='Escape')return;
 if(paused){
  if(e.repeat)return;
  if(code==='KeyP'&&document.body.classList.contains('phone-mode')){e.preventDefault();hidePanel();}
  if(code==='Escape'){
   const close=$('inventoryClose')||$('navClose');
   if(close)close.click();
   else if($('panel').querySelector('.navigationPanel'))hidePanel();
   else if(started&&$('play'))hidePanel();
   else if(started)showMenu();
  }
  return;
 }
 if(moveCodes.has(code)){
  if(code.startsWith('Arrow'))e.preventDefault();
  if(!e.repeat)keys[code]=true;
 }
 if(code==='Space')e.preventDefault();
 if(e.repeat)return;
 if(!activeTalk){
  if(code==='Space')jumpPlayer();
  if(code==='KeyM'){cityMapPanel();return;}
  if(code==='KeyI'){inventoryPanel();return;}
  if(code==='KeyP'){cityLife?.open();return;}
  if(code==='KeyJ'){cityLife?.open('goals');return;}
  if(code==='KeyK'){cityLife?.open('jobs');return;}
  if(code==='KeyB'){cityLife?.open('money');return;}
  if(code==='KeyF'){
   if(!$('cityQuick').hidden)$('cityQuick').click();else notify('Подойдите к мусору или урне');
   return;
  }
 }
 if(code==='KeyE'){interact();return;}
 if(activeTalk&&/^Digit[1-7]$/.test(code)){$('talkChoices').children[Number(code.slice(-1))-1]?.click();return;}
 if(code==='Escape'){if(activeTalk)closeCitizenTalk();else if(started)showMenu();}
});
addEventListener('keyup',e=>{if(moveCodes.has(e.code))keys[e.code]=false;},true);
addEventListener('blur',clearPlayerInput);
document.addEventListener('pointerlockchange',()=>{
 if(document.pointerLockElement!==cv)clearPlayerInput();
});
cv.addEventListener('pointerdown',e=>{if(paused||dragging)return;if(e.pointerType==='mouse'&&cv.requestPointerLock){try{const p=cv.requestPointerLock();if(p&&p.catch)p.catch(()=>{});}catch{}}dragging={id:e.pointerId,x:e.clientX,y:e.clientY};try{cv.setPointerCapture(e.pointerId)}catch{}});cv.addEventListener('pointermove',e=>{if(paused)return;if(document.pointerLockElement===cv)return;if(dragging&&e.pointerId===dragging.id){player.yaw-=(e.clientX-dragging.x)*.004;player.pitch=clamp(player.pitch-(e.clientY-dragging.y)*.003,-1.05,1.05);dragging.x=e.clientX;dragging.y=e.clientY}});cv.addEventListener('pointerup',e=>{if(dragging?.id===e.pointerId)dragging=null;});cv.addEventListener('pointercancel',e=>{if(dragging?.id===e.pointerId)dragging=null;});document.addEventListener('mousemove',e=>{if(!paused&&document.pointerLockElement===cv){player.yaw-=e.movementX*.0024;player.pitch=clamp(player.pitch-e.movementY*.0024,-1.05,1.05)}});let jid=null;function resetTouchMovement(){jid=null;joy.x=joy.y=0;$('stick').style.transform='none';$('joystick').classList.remove('engaged');}
function jmove(e){let r=$('joystick').getBoundingClientRect(),x=e.clientX-r.left-r.width/2,y=e.clientY-r.top-r.height/2,l=Math.hypot(x,y),max=r.width*.30,travel=Math.min(l/max,1),power=travel<.12?0:(travel-.12)/.88;joy.x=l?x/l*power:0;joy.y=l?y/l*power:0;$('stick').style.transform=`translate(${joy.x*max}px,${joy.y*max}px)`}$('joystick').onpointerdown=e=>{if(paused||jid!==null)return;jid=e.pointerId;$('joystick').classList.add('engaged');$('joystick').setPointerCapture(jid);jmove(e)};$('joystick').onpointermove=e=>{if(e.pointerId===jid)jmove(e)};$('joystick').onpointerup=$('joystick').onpointercancel=e=>{if(e.pointerId!==jid)return;resetTouchMovement()};$('joystick').addEventListener('lostpointercapture',e=>{if(e.pointerId===jid)resetTouchMovement();});cv.addEventListener('lostpointercapture',e=>{if(dragging?.id===e.pointerId)dragging=null;});// Secondary fingers do not reliably generate click during joystick capture.
function bindActionControl(id,activate){
 const button=$(id);
 let touchTime=-Infinity;
 button.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch'){touchTime=-Infinity;return;}
  touchTime=performance.now();
  if(e.cancelable)e.preventDefault();
  if(!paused)activate();
 },{passive:false});
 button.addEventListener('click',e=>{
  if(e.pointerType==='touch'||(!e.pointerType&&e.detail>0&&performance.now()-touchTime<750))return;
  if(!paused)activate();
 });
}
bindActionControl('run',()=>{
 runToggle=!runToggle;
 $('run').setAttribute('aria-pressed',String(runToggle));
});
bindActionControl('interact',interact);
bindActionControl('jump',jumpPlayer);
$('menu').onclick=showMenu;
$('mapOpen').onclick=cityMapPanel;
$('inventoryBtn').onclick=()=>inventoryPanel();
const editionGroups=[
 ['Обновление 134 · церковь',['Современная европейская церковь на востоке города','Высокий зал, деревянные скамьи, алтарь и трубный орган','Игровой орган с тремя регистрами и интерактивными клавишами']],
 ['Обновление 133 · подход к мебели',['Жители выбирают доступную сторону мебели вместо случайных углов','Для бытовых действий исключены произвольные точки без предмета','Неудачные точки временно блокируются, направление движения соответствует фактическому шагу']],
 ['Обновление 132 · движение жителей',['Единый приоритет прохода и обход встречных жителей справа','Временные точки уступки с сохранением исходного маршрута','Контроль отсутствия прогресса и восстановление движением без обычных телепортов']],
 ['Обновление 131 · устранение ореолов',['Отключено грубое экранное затенение SSAO в помещениях','Уменьшено свечение вокруг мебели, сохранены контактные тени','Уличная постобработка осталась без изменений']],
 ['Обновление 130 · тени помещений',['Контактные тени жителей внутри зданий больше не зависят от солнца','Мягкие тени ограничены границами комнаты и этажом','Устранено смешивание внешней карты солнечных теней с внутренним освещением']],
 ['Обновление 129 · отделка без швов',['Плинтусы построены по фактическому контуру стен, а не по границам комнат','Стыки и углы соединены, дверные проёмы и лифты не перекрываются','Отделка коридоров, прихожих и специализированных зданий']],
 ['Обновление 128 · ремонт',['Исправлены соединения стоек и поручней беговых дорожек','Новые материалы обоев, паркета, плитки и спортивного пола','Плинтусы и карнизы по стенам без перекрытия дверей']],
 ['Обновление 127 · детали интерьеров',['Исправлены пересекающиеся поверхности тумбочек и краны','Новые плафоны, настольные лампы, дверные полотна и порталы лифтов','Обновлены мониторы и элементы офисной техники']],
 ['Обновление 126 · интерьеры',['Ровные полы и стыки всех квартирных проёмов','Новые тренажёры, рабочие места, стойки и мебель мэрии','Детали общественных зданий и исправления геометрии']],
 ['Обновление 125 · объёмная мебель',['Новые модели кроватей, диванов, шкафов, столов и техники','Объёмная сантехника с углублениями, обновлённые фонари и светофоры','Планировка, коллизии и маршруты сохранены']],
 ['Обновление 124 · квартиры',['Новые детали мебели в спальнях, кухнях и ванных','Обновлённая отделка потолков и жилых фасадов','Планировка и проходы жителей сохранены']],
 ['Детали улиц',['Таблички с номерами кварталов','Ограничительные столбики со светлыми полосами','Металлические велостойки','Припаркованные городские велосипеды','Газетные автоматы у тротуаров','Нарисованные мелом классики','Часы на остановках показывают игровое время']],
 ['Решения жителей и водителей',['В дождь свободные пешеходы ищут место под навесом','Жители откладывают отдых на мокрых скамейках','Под дождём пешеходы ускоряют шаг','Покупатели сравнивают очереди в магазинах','Время выхода на смену зависит от расстояния и этажа','При выборе собеседника жители узнают знакомых','Водители снижают скорость во время дождя','Пешеходы оценивают скорость приближающейся машины и видимость на переходе']],
 ['Жесты и занятия',['Читатели перелистывают раскрытую книгу','Пальцы двигаются над экраном телефона','Чашка поднимается к губам во время чаепития','Во время разминки жители тянутся вверх','Говорящий сопровождает реплику жестом','После покупки житель несёт домой бумажный пакет','Сотрудники печатают за рабочими столами']],
 ['Погода и движение',['Постепенная смена ясной, ветреной, пасмурной и дождливой погоды','Косые капли дождя на улицах','Лужи на асфальте постепенно высыхают','Ветер подхватывает листья вдоль бордюров','Днём над городом пролетают стаи птиц','Флаг у городской рады реагирует на силу ветра']],
 ['Для игрока',['Почасовой прогноз с возможностью дождаться выбранного часа','Местная газета с городской сводкой и учётом прочитанных выпусков']]
];
function neighborNotes(){
 panel('<div class="journalTag">MODERTON LIFE / 83</div><h2 class="journalTitle">Живой город</h2><p>Планы дня, оценка потребностей, расстояния и времени работы. Жители учатся на успехах и ошибках, назначают встречи знакомым, посещают Аврору и выполняют учебные и самостоятельные задания. В меню — реальные показатели симуляции.</p><p>700 самостоятельных жителей: 199 новых NPC, распределённых по жилым квартирам. Прежние сотрудники и знакомые сохранены.</p><ul class="notesList"><li>Знакомые узнают вас на улице, машут рукой и помнят тему беседы. Общительные жители могут представиться первыми.</li><li>Соседи ищут место рядом с домочадцем или знакомым. Во время разговора они поворачивают голову к собеседнику.</li><li>Перед сменой или при сильном голоде и усталости жители могут прервать прогулку и вернуться к ней, когда освободятся.</li><li>У перехода ожидающий пешеход смотрит по сторонам. Спросите, куда он идёт, чтобы услышать о его деле.</li><li>Если в сумке есть хлеб, яблоки или сыр, в разговоре можно предложить перекус.</li></ul><button id="oldNotes">Обновление 76</button><button id="back">В меню</button>');
 $('oldNotes').onclick=editionNotes;$('back').onclick=showMenu;
}
function editionNotes(){
 let offset=0;
 panel('<div class="journalTag">MODERTON LIFE / 76</div><h2 class="journalTitle">Что изменилось</h2>'+
 editionGroups.map(([group,items])=>{const start=offset+1;offset+=items.length;return '<h3 class="sectionTitle">'+group+'</h3><ol class="notesList" start="'+start+'">'+items.map(item=>'<li>'+item+'</li>').join('')+'</ol>';}).join('')+
 '<button id="back">В меню</button>');
 $('back').onclick=showMenu;
}
function forecastPanel(fromMenu=false){
 const nextHour=Math.floor(minutes/60)*60;
 panel('<div class="journalTag">МЕТЕОСЛУЖБА ДЖОНСОНА</div><h2 class="journalTitle">Погода в городе</h2><p>День '+day+' · '+fmtNpcTime(Math.floor(minutes))+' · '+weather.name+'</p><div class="forecastRows" id="forecastRows"></div><button id="back">'+(fromMenu?'В меню':'Вернуться на улицу')+'</button>');
 for(let k=1;k<=5;k++){
  const at=nextHour+k*60,d=day+Math.floor(at/1440),clock=at%1440,w=weatherAt(d,clock+10),btn=document.createElement('button');
  btn.innerHTML='<span>'+fmtNpcTime(clock)+'</span><strong>'+w.icon+' '+w.name+'</strong><small>Подождать</small>';
  btn.title='Подождать до '+fmtNpcTime(clock);btn.onclick=()=>{timeAdd(at-minutes);save();hidePanel();notify('На часах '+fmtNpcTime(clock));};
  $('forecastRows').appendChild(btn);
 }
 $('back').onclick=fromMenu?showMenu:hidePanel;
}
let papersRead=0,lastPaperDay=0;
function restoreEditions(v){
 papersRead=Math.floor(safeCitizenNumber(v?.papersRead,0,0,1e6));
 lastPaperDay=Math.floor(safeCitizenNumber(v?.lastPaperDay,0,0,day));
}
function newspaperPanel(){
 if(lastPaperDay!==day){lastPaperDay=day;papersRead++;save();}
 const busy=npcs.filter(n=>n.arrived&&n.task?.mode==='work').length;
 const open=businessBuildings.filter(b=>publicHours(b)),next=weatherAt(day,Math.floor(minutes/60)*60+70);
 const report=[
 ['Где взять велосипед?','Велостойки появились у тротуаров жилых кварталов. Возле некоторых уже припаркованы велосипеды с янтарными рамами.'],
 ['Встречаемся под часами','На автобусных остановках появились часы. Если начнётся дождь, под тем же навесом можно встретить соседей.'],
 ['Город в мелочах','Номер на зелёном указателе поможет узнать квартал. Присмотритесь к асфальту во дворах — там встречаются классики.']
 ][(day-1)%3];
 panel('<article class="paper"><div class="paperRule">МЕСТНАЯ ПРЕССА <span>ВЫПУСК № '+String(day).padStart(3,'0')+'</span></div><h2>Вестник Джонсона</h2><div class="paperRule">Городская газета <span>День '+day+'</span></div><h3>'+report[0]+'</h3><p>'+report[1]+'</p><h4>Город сейчас · '+fmtNpcTime(Math.floor(minutes))+'</h4><p>На рабочих местах '+busy+' жителей. Открыто заведений — '+open.length+' из '+businessBuildings.length+'.</p><h4>Бюро погоды</h4><p>Сейчас '+weather.name.toLowerCase()+'. Прогноз на следующий час — '+next.name.toLowerCase()+'.</p><div class="paperRule">Прочитано выпусков <span>'+papersRead+'</span></div></article><button id="back">Свернуть газету</button>');
 $('back').onclick=hidePanel;
}

// Shared map layers. The static street plan is rendered once, then reused by both views.
const cityMapTypes={
 station:{label:'Вокзал',color:'#85d7ef',glyph:'M6 4h12a2 2 0 0 1 2 2v10H4V6a2 2 0 0 1 2-2Zm-2 8h16M8 16l-3 5m11-5 3 5M7 19h10M8 14h1m6 0h1'},
 pharmacy:{label:'Аптеки',color:'#67e0ad',glyph:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'},
 church:{label:'Церкви',color:'#e4d6a4',glyph:'M12 2v6m-3-3h6M4 13l8-6 8 6v8H4zM10 21v-5h4v5'},
 home:{label:'Дома',color:'#9ce4b0',glyph:'M3 10 12 3l9 7M5 9v11h14V9M10 20v-6h4v6'},
 shop:{label:'Магазины',color:'#ffd378',glyph:'M4 8h16l1 13H3L4 8Zm4 1V7a4 4 0 0 1 8 0v2'},
 food:{label:'Кафе и рестораны',color:'#ff9c77',glyph:'M4 3v6c0 3 6 3 6 0V3M7 3v18M16 3c-3 4-3 8 2 9m0-9v18'},
 work:{label:'Офисы',color:'#8ecbff',glyph:'M5 21V4h14v17M3 21h18M8 8h2m4 0h2m-8 4h2m4 0h2m-5 9v-5h2v5'},
 park:{label:'Парки',color:'#9ad28a',glyph:'M12 2 6 9h3l-5 7h16l-5-7h3L12 2Zm0 14v5'},
 gym:{label:'Спорт',color:'#f8a8d3',glyph:'M3 9v6m3-8v10m0-5h12m0-5v10m3-8v6'},
 library:{label:'Библиотеки',color:'#baaaff',glyph:'M12 6v14m0-14C9 3 6 3 3 4v14c3-1 6-1 9 2 3-3 6-3 9-2V4c-3-1-6-1-9 2Z'},
 bank:{label:'Банк',color:'#7be0c8',glyph:'M3 8 12 3l9 5H3Zm2 3v6m5-6v6m4-6v6m5-6v6M3 21h18m-16-2h14'},
 civic:{label:'Администрация',color:'#f6e48e',glyph:'M3 21h18M5 21V11h14v10M3 11l9-6 9 6M12 5V2h5M9 21v-5h6v5'},
 bus:{label:'Остановки',color:'#a4c3e2',glyph:'M5 4h14v14H5zM5 11h14M8 18v3m8-3v3M8 15h1m6 0h1'}
};
const mapBounds={left:-193,top:-193,width:476,height:386};
const navigationIcons=new Map();
let cityMapLayer=null,cityMapPlaces=null,mapPin=null;
// Player navigation uses the same walkable grid as the city simulation.
const guidance={points:[],cursor:0,remaining:0,version:0,mode:'',status:'',target:null,nextPlan:0};
function clearGuidance(){
 Object.assign(guidance,{points:[],cursor:0,remaining:0,mode:'',status:'',target:null,nextPlan:0,outdoor:null});
}
function selectMapPin(pin){
 mapPin=pin;clearGuidance();updateGuidance(true);updateGuidanceHUD();if(pin)cityAudio?.event("route",null,"ui",.75);
}
function streetSegmentClear(a,b,leavingRoad=false){
 const length=dist(a,b),steps=Math.max(1,Math.ceil(length/.36));
 let offRoad=!leavingRoad;
 for(let i=1;i<=steps;i++){
  const x=a.x+(b.x-a.x)*i/steps,z=a.z+(b.z-a.z)*i/steps;
  if(!cityBounds(x,z)||blocked(x,z,{...a,floor:0},true))return false;
  if(!onRoad(x,z))offRoad=true;
  else if(offRoad&&!crosswalkAt(x,z,.58))return false;
 }
 return true;
}
function walkingAnchor(point){
 const baseX=Math.round(point.x),baseZ=Math.round(point.z),candidates=[];
 const road=onRoad(point.x,point.z)&&!crosswalkAt(point.x,point.z,.58);
 for(let dx=-7;dx<=7;dx++)for(let dz=-7;dz<=7;dz++){
  const x=baseX+dx,z=baseZ+dz,ix=x-navMin,iz=z-navMin;
  if(ix<0||ix>=navN||iz<0||iz>=navN||navGrid[iz*navN+ix])continue;
  if(road&&onRoad(x,z))continue;
  const p={x,z};candidates.push({p,score:dist(p,point)});
 }
 candidates.sort((a,b)=>a.score-b.score);
 return candidates.find(({p})=>streetSegmentClear(point,p,road))?.p;
}
function guideStreet(a,b){
 const start=walkingAnchor(a),end=walkingAnchor(b);
 if(!start||!end)return null;
 const grid=computeRoute(start,end);
 if(!grid.length)return null;
 const path=[a,...grid,b],clean=[a];
 for(let i=1;i<path.length;){
  let next=i;
  for(let j=Math.min(path.length-1,i+5);j>i;j--){
   if(dist(clean.at(-1),path[j])<=22&&streetSegmentClear(clean.at(-1),path[j])){next=j;break;}
  }
  if(dist(clean.at(-1),path[next])>.035)clean.push(path[next]);
  i=next+1;
 }
 return clean;
}
function pathMeters(points){
 let sum=0;
 for(let i=1;i<points.length;i++)sum+=dist(points[i-1],points[i]);
 return sum;
}
function projection(point,a,b){
 const dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz;
 const t=len2?clamp(((point.x-a.x)*dx+(point.z-a.z)*dz)/len2,0,1):0;
 const x=a.x+t*dx,z=a.z+t*dz;
 return {x,z,t,away:Math.hypot(point.x-x,point.z-z)};
}
function buildGuidance(){
 const here=buildingAt(player),floor=player.floor||0,from={x:player.x,z:player.z};
 if(here&&here===mapPin.building){
  const unit=mapPin.housing;if(!unit)return {mode:'arrived',points:[from],extra:0};
  if(floor===unit.f){const dest={x:unit.door.x-unit.side*.50,z:unit.door.z};const path=indoorRoute(here,floor,player,dest);return path?{mode:'apartment',points:[from,...path,dest],extra:0}:null;}
  const transport=liftPoint(here,floor),landing=liftPoint(here,unit.f),dest={x:unit.door.x-unit.side*.50,z:unit.door.z};
  const path=indoorRoute(here,floor,player,transport),rest=indoorRoute(here,unit.f,landing,dest);
  return path?{mode:'apartmentLift',points:[from,...path,transport],extra:Math.abs(floor-unit.f)*floorH+(rest?pathMeters([landing,...rest,dest]):0)}:null;
 }
 if(player.stairActive)return {mode:'stairs',points:[],extra:guidance.remaining||0,outdoor:guidance.outdoor};
 if(!here){
  const path=guideStreet(from,mapPin.destination);
  return path?{mode:'street',points:path,extra:0}:null;
 }
 const exit=gateClearOut(here),insideExit=gateClearIn(here),outside=guideStreet(exit,mapPin.destination);
 if(!outside)return null;
 const portalMeters=dist(insideExit,exit);
 if(floor===0){
  const indoor=indoorRoute(here,0,player,insideExit);
  return indoor?{mode:'exit',points:[from,...indoor,exit],extra:pathMeters(outside),outdoor:outside}:null;
 }
 const transport=here.mcd?stairLanding(here,floor,false):liftPoint(here,floor);
 const landing=here.mcd?stairLanding(here,0,true):liftPoint(here,0);
 const toTransport=indoorRoute(here,floor,player,transport),ground=indoorRoute(here,0,landing,insideExit);
 if(!toTransport||!ground)return null;
 const vertical=here.mcd?Math.hypot(dist(transport,landing),floorH):floorH*floor;
 return {mode:here.mcd?'stairs':'lift',points:[from,...toTransport],extra:pathMeters(outside)+pathMeters([landing,...ground])+vertical+portalMeters,outdoor:outside};
}
function updateGuidance(force=false){
 if(!mapPin)return;
 const g=guidance,here=buildingAt(player)??null,floor=player.floor||0,time=performance.now();
 const unit=mapPin.housing;
 const terminal=unit?here===unit.b&&floor===unit.f&&(housingInside(unit,player.x,player.z)||dist(player,{x:unit.door.x-unit.side*.50,z:unit.door.z})<.65):mapPin.building&&here===mapPin.building||!here&&dist(player,mapPin.destination)<1.45;
 if(terminal){
  Object.assign(g,{mode:'arrived',status:'Ты на месте',remaining:0,points:[],target:null,b:here,floor,outdoor:null});return;
 }
 const different=g.b!==here||g.floor!==floor||g.mode==='arrived'||g.stair!==Boolean(player.stairActive);
 let p;
 if(!different&&g.points.length>1){
  for(let i=g.cursor;i<Math.min(g.points.length-1,g.cursor+4);i++){
   const near=projection(player,g.points[i],g.points[i+1]);
   if(!p||near.away<p.away-.035)p={...near,i};
  }
 }
 if(force||different||time>=g.nextPlan&&(!p||p.away>4.2)){
  const leg=buildGuidance();
  Object.assign(g,{b:here,floor,stair:Boolean(player.stairActive),nextPlan:time+850,version:g.version+1,cursor:0,points:leg?.points||[],
   remaining:leg?pathMeters(leg.points)+leg.extra:null,extra:leg?.extra||0,outdoor:leg?.outdoor||null,mode:leg?.mode||'missing',target:null});
  if(g.points.length>1)p={...projection(player,g.points[0],g.points[1]),i:0};else p=null;
 }
 if(p&&g.points.length>1){
  g.cursor=p.i;
  if(p.t>.96&&g.cursor<g.points.length-2&&dist(player,g.points[g.cursor+1])<1.45)g.cursor++;
  g.remaining=p.away+pathMeters([p,...g.points.slice(p.i+1)])+g.extra;
  g.target=g.points[g.cursor+1];
  if(g.target&&dist(player,g.target)<1.05&&g.cursor<g.points.length-2)g.target=g.points[g.cursor+2];
 }
 if(g.mode==='missing'){g.status='Маршрут пока недоступен';return;}
 if(g.mode==='apartmentLift'){g.status='К лифту · этаж '+(mapPin.housing.f+1);return;}
 if(g.mode==='apartment'){g.status='К квартире №'+mapPin.housing.number;return;}
 if(g.mode==='lift'){g.status='К лифту · спустись на первый этаж';return;}
 if(g.mode==='stairs'){g.status='По лестнице на первый этаж';return;}
 if(g.mode==='exit'){g.status='Иди к выходу на улицу';return;}
 if(!g.target){g.status='Продолжай движение';return;}
 if(onRoad(g.target.x,g.target.z)&&crosswalkAt(g.target.x,g.target.z)){g.status='Переходи по зебре';return;}
 const a=g.points[g.cursor],b=g.points[g.cursor+1],c=g.points[g.cursor+2];
 if(a&&b&&c&&dist(player,b)<18){
  const dx=b.x-a.x,dz=b.z-a.z,ex=c.x-b.x,ez=c.z-b.z;
  const angle=Math.atan2(dx*ez-dz*ex,dx*ex+dz*ez);
  if(Math.abs(angle)>.55){g.status='Через '+Math.max(1,Math.round(dist(player,b)))+' м · '+(angle>0?'направо':'налево');return;}
 }
 g.status='Иди по маршруту';
}
function guidanceDistance(){
 return Number.isFinite(guidance.remaining)?Math.max(guidance.mode==='arrived'?0:1,Math.ceil(guidance.remaining))+' м':'—';
}
function drawGuidanceLine(c,toX,toY,indoor=false){
 const g=guidance;
 if(indoor&&g.mode==='street')return;
 const preview=!indoor&&g.mode!=='street';
 const points=preview?g.outdoor:g.points;
 if(!points||points.length<2)return;
 const start=preview?points[0]:player;
 c.save();c.beginPath();c.moveTo(toX(start.x),toY(start.z));
 for(let i=preview?1:g.cursor+1;i<points.length;i++)c.lineTo(toX(points[i].x),toY(points[i].z));
 c.lineJoin='round';c.lineCap='round';c.strokeStyle='#10252e';c.lineWidth=7;c.stroke();
 c.strokeStyle='#71f3c0';c.lineWidth=3.7;c.stroke();c.restore();
}
function drawMapPin(c,toX,toY,w,h){
 if(!mapPin)return;
 const p=mapPin.destination,px=toX(p.x),py=toY(p.z);
 const x=clamp(px,13,w-13),y=clamp(py,13,h-13);
 c.save();c.translate(x,y);
 c.beginPath();
 if(x!==px||y!==py){
  c.rotate(Math.atan2(py-y,px-x));c.moveTo(7,0);c.lineTo(-6,-4);c.lineTo(-6,4);
 }else{c.moveTo(0,-9);c.lineTo(7,0);c.lineTo(0,9);c.lineTo(-7,0);}
 c.closePath();c.fillStyle='#a1f6ca';c.strokeStyle='#132833';c.lineWidth=2;c.stroke();c.fill();c.restore();
}
function updateGuidanceHUD(){
 updateGuidance();
 const box=$('guidance');
 box.hidden=!mapPin;
 if(!mapPin){$('mapBadge').textContent='Карта';return;}
 $('guidanceName').textContent=mapPin.name;
 $('guidanceDistance').textContent=guidanceDistance();
 $('guidanceTurn').textContent=guidance.status;
 const target=guidance.target;
 $('guidanceArrow').hidden=!target;
 if(target){
  const angle=player.yaw-Math.atan2(target.x-player.x,target.z-player.z);
  $('guidanceArrow').style.transform='rotate('+angle+'rad)';
 }
 $('mapBadge').textContent=guidance.mode==='arrived'?'На месте':Number.isFinite(guidance.remaining)?guidanceDistance():'Карта';
}

function cityMapData(){
 if(cityMapPlaces)return cityMapPlaces;
 cityMapPlaces=places.map(p=>{
  const b=p.building;
  const type=b?.station?'station':b?.pharmacy?'pharmacy':b?.civic?'civic':b?.bank?'bank':p.type==='cafe'||b?.mcd?'food':p.type==='residence'?'home':p.type;
  const destination=b?gateClearOut(b):{x:p.x,z:p.z};
  return {name:p.name,type:cityMapTypes[type]?type:'work',x:b?.x??p.x,z:b?.z??p.z,building:b,destination};
 });
 for(const p of decorAudit.placements)if(p.kind==='busStops'){
  const destination={x:p.originX-.95*Math.sin(p.rot),z:p.originZ+.95*Math.cos(p.rot)};
  cityMapPlaces.push({name:'Автобусная остановка',type:'bus',x:p.x,z:p.z,destination});
 }
 for(const [i,o] of roomObjects.filter(o=>o.outdoorATM).entries())cityMapPlaces.push({name:'Банкомат · '+(i+1),type:'bank',x:o.atmX,z:o.atmZ,destination:{x:o.x,z:o.z},outdoorATM:true});
 return cityMapPlaces;
}
function streetMapLayer(){
 if(cityMapLayer)return cityMapLayer;
 const canvas=document.createElement('canvas'),r=mapBounds,scale=4;
 canvas.width=r.width*scale;canvas.height=r.height*scale;
 const c=canvas.getContext('2d');
 c.scale(scale,scale);c.translate(-r.left,-r.top);
 const rect=(x,z,w,d,color)=>{c.fillStyle=color;c.fillRect(x-w/2,z-d/2,w,d);};
 rect(r.left+r.width/2,r.top+r.height/2,r.width,r.height,'#13222b');
 rect(0,0,198,198,'#253741');
 for(const p of suburbAreas)rect(p.x,p.z,p.w,p.d,eastVacantPlots.includes(p)?'#39484c':'#293f3b');
 for(const p of eastFutureSites){rect(p.x,p.z,p.w,p.d,'#52685a');c.strokeStyle='#83998a';c.lineWidth=.25;c.strokeRect(p.x-p.w/2,p.z-p.d/2,p.w,p.d);}
 for(const p of suburbLots){rect(p.x,p.z,p.w,p.d,'#314a40');c.strokeStyle='#567264';c.lineWidth=.19;c.strokeRect(p.x-p.w/2,p.z-p.d/2,p.w,p.d);}
 for(const p of [...civicPaveRects,bankPave,officePave,mcdPave,mcdNorthWalk,auroraPave,auroraNorthWalk])rect(p.x,p.z,p.w,p.d,'#34434a');
 for(const p of parks){
  rect(p.x,p.z,29,29,'#2d5646');
  for(const path of p.paths)rect(path.x,path.z,path.w,path.d,'#738b75');
 }
 const streets=[...suburbLanes,...roadSegments];
 for(const p of streets)rect(p.x,p.z,p.w+1.6,p.d+1.6,'#25323c');
 for(const p of streets)rect(p.x,p.z,p.w+.65,p.d+.65,'#75838a');
 for(const p of streets)rect(p.x,p.z,p.w,p.d,'#4b5d68');
 c.strokeStyle='#b5c4bc70';c.lineWidth=.20;c.setLineDash([2.1,2.7]);
 for(const p of streets){if(Math.max(p.w,p.d)<16)continue;c.beginPath();if(p.w>p.d){c.moveTo(p.x-p.w/2+2,p.z);c.lineTo(p.x+p.w/2-2,p.z);}else{c.moveTo(p.x,p.z-p.d/2+2);c.lineTo(p.x,p.z+p.d/2-2);}c.stroke();}
 c.setLineDash([]);
 // Clear the dashed centerline under each zebra, and draw the same stripes as the world.
 for(const p of cityCrossings){
  rect(p.x,p.z,p.axis==='x'?1.9:9.7,p.axis==='x'?9.7:1.9,'#4b5d68');
  for(const q of crossingStripes(p))rect(q.x,q.z,q.w,q.d,'#d3dfe1');
 }
 if(railStation){
  for(const p of railStation.platforms){rect(p.x,p.z,p.w,p.d,'#a1a49e');rect(p.x+(p.number===1?-railStation.building.front:railStation.building.front)*(p.w/2-.18),p.z,.22,p.d,'#dec272');}
  for(const t of railStation.tracks){rect(t.x,t.z,t.w,t.d,'#575b59');const step=railStation.compact?.62*.46:.62;for(let a=t.z-t.d/2+.32*step/.62;a<t.z+t.d/2;a+=step)rect(t.x,a,2.2,.20*step/.62,'#959a98');for(const d of [-.76,.76])rect(t.x+d,t.z,.13,t.d,'#d0d6d5');}
  for(const p of railStation.walkways)rect(p.x,p.z,p.w,p.d,'#aebbb9');
  for(const p of railStation.fences)rect(p.x,p.z,Math.max(.13,p.w),Math.max(.13,p.d),'#263b45');
 }
 for(const b of buildings){
  const home=b.type==='residence'||b.type==='home',meta=cityMapTypes[cityMapData().find(p=>p.building===b)?.type];
  rect(b.x+.45,b.z+.55,b.w,b.d,'#15242c');
  rect(b.x,b.z,b.w,b.d,home?(b.privateHouse?'#82978b':'#6e8792'):'#59717d');
  c.strokeStyle=home?'#adc0b5':meta?.color||'#8ca9b5';c.lineWidth=.28;c.strokeRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
  if(b.privateHouse){c.strokeStyle='#c1cdbb66';c.lineWidth=.25;c.beginPath();c.moveTo(b.x,b.z-b.d/2);c.lineTo(b.x,b.z+b.d/2);c.stroke();}
 }
 cityMapLayer=canvas;return canvas;
}
function drawMapIcon(c,p,x,y,r,selected=false){
 const meta=cityMapTypes[p.type];
 if(!navigationIcons.has(p.type))navigationIcons.set(p.type,new Path2D(meta.glyph));
 c.beginPath();c.arc(x,y,r+2,0,Math.PI*2);c.fillStyle=selected?'#71e7ff':'#10212bb5';c.fill();
 c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle=selected?'#d9f8ff':'#1b303b';c.fill();
 c.strokeStyle=selected?'#f4feff':meta.color;c.lineWidth=1.5;c.stroke();
 c.save();c.translate(x-.67*r,y-.67*r);c.scale(r*1.34/24,r*1.34/24);
 c.strokeStyle=selected?'#183a4a':meta.color;c.lineWidth=2.1;c.lineJoin='round';c.lineCap='round';c.stroke(navigationIcons.get(p.type));c.restore();
}
function drawMapPlayer(c,x,y,r){
 c.save();c.translate(x,y);
 c.beginPath();c.arc(0,0,r*1.55,0,Math.PI*2);c.fillStyle='#39bdff26';c.fill();c.strokeStyle='#6cd9ff88';c.lineWidth=1;c.stroke();
 c.rotate(Math.PI-player.yaw);
 c.beginPath();c.moveTo(0,-r*1.12);c.lineTo(r*.68,r*.78);c.lineTo(0,r*.46);c.lineTo(-r*.68,r*.78);c.closePath();
 c.fillStyle='#effbff';c.strokeStyle='#167cb9';c.lineWidth=2;c.stroke();c.fill();c.restore();
}
function mapMarkers(rows,w,h,zoom,center,filter,query=false,selected=null){
 const mini=w<=240,toX=x=>w/2+(x-center.x)*zoom,toY=z=>h/2+(z-center.z)*zoom;
 const items=[],placed=[],r=mini?7.5:12;
 const ordered=rows.filter(p=>filter==='all'||filter===p.type).sort((a,b)=>Number(b===selected)-Number(a===selected)||Number(a.type==='home')-Number(b.type==='home')||Number(!!a.outdoorATM)-Number(!!b.outdoorATM));
 for(const p of ordered){
  const x=toX(p.x),y=toY(p.z);
  if(x<r+2||x>w-r-2||y<r+2||y>h-r-2)continue;
  const detailed=p===selected||p.type!=='home'||filter==='home'||query||zoom>=(mini?3.5:3.9);
  const rr=detailed?r:2.3;
  if(placed.some(a=>Math.hypot(x-a.x,y-a.y)<rr+a.r+4))continue;
  const item={p,x,y,r:rr,detailed};placed.push(item);items.push(item);
 }
 return items;
}
function paintCityMap(c,w,h,zoom,center,filter='all',matches=null,query=false){
 const toX=x=>w/2+(x-center.x)*zoom,toY=z=>h/2+(z-center.z)*zoom,mini=w<=240;
 c.fillStyle='#13222b';c.fillRect(0,0,w,h);
 const r=mapBounds;
 c.drawImage(streetMapLayer(),toX(r.left),toY(r.top),r.width*zoom,r.height*zoom);
 if(!mini){
  const labels=[['СЕВЕРНЫЙ РАЙОН',0,-171],['ЗАПАДНЫЙ РАЙОН',-158,-70],['ЦЕНТР',-5,-8],['ВОСТОЧНЫЙ РАЙОН',232,-70],['ЮЖНЫЙ РАЙОН',0,171]];
  c.save();c.textAlign='center';c.font='700 12px system-ui';c.strokeStyle='#13242d';c.lineWidth=5;c.fillStyle='#c8dbd6';
  for(const [label,x,z] of labels){const px=toX(x),py=toY(z);if(px>64&&px<w-64&&py>26&&py<h-28){c.strokeText(label,px,py);c.fillText(label,px,py);}}
  c.restore();
 }
 drawGuidanceLine(c,toX,toY);
 const markers=mapMarkers(matches||cityMapData(),w,h,zoom,center,filter,query,mapPin);
 for(const item of markers){
  const {p,x,y,r,detailed}=item;
  if(detailed)drawMapIcon(c,p,x,y,r,p===mapPin);
  else{c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fillStyle='#d2e6d6a0';c.fill();}
 }
 drawMapPin(c,toX,toY,w,h);
 const px=toX(player.x),py=toY(player.z);
 if(px>=0&&px<=w&&py>=0&&py<=h)drawMapPlayer(c,px,py,mini?8:11);
 c.save();c.textAlign='center';c.font='800 '+(mini?11:15)+'px system-ui';c.fillStyle='#e8f5fa';
 c.beginPath();c.arc(mini?14:24,mini?15:25,mini?11:19,0,Math.PI*2);c.fillStyle='#142b36ee';c.fill();c.fillStyle='#e8f5fa';c.fillText('N',mini?14:24,mini?19:30);c.restore();
 if(!mini){
  const length=zoom*50,x=22,y=h-21;c.strokeStyle='#edf6fb';c.lineWidth=2;c.beginPath();c.moveTo(x,y-5);c.lineTo(x,y);c.lineTo(x+length,y);c.lineTo(x+length,y-5);c.stroke();
  c.font='600 12px system-ui';c.textAlign='left';c.fillStyle='#edf6fb';c.fillText('50 м',x,y-9);
 }
 return {toX,toY,markers};
}
let minimapFloorLayer=null,minimapFloor=null;
function drawMiniNavigation(b,level){
 if(!level){paintCityMap(map,220,220,2.12,player);return;}
 const sc=Math.min(190/b.w,190/b.d),xx=x=>110+(x-b.x)*sc,zz=z=>110+(z-b.z)*sc;
 if(minimapFloor!==level){
  if(!minimapFloorLayer){
   minimapFloorLayer=document.createElement('canvas');
   minimapFloorLayer.width=minimapFloorLayer.height=220;
  }
  const layer=minimapFloorLayer.getContext('2d');
  layer.fillStyle='#17232b';layer.fillRect(0,0,220,220);
  layer.fillStyle='#667c7d';layer.fillRect(xx(b.x-b.w/2),zz(b.z-b.d/2),b.w*sc,b.d*sc);
  for(const o of level.shapes){
   layer.fillStyle=o.color;layer.fillRect(xx(o.x-o.w),zz(o.z-o.d),o.w*2*sc,o.d*2*sc);
  }
  minimapFloor=level;
 }
 map.drawImage(minimapFloorLayer,0,0);
 for(const d of level.doors){
  map.fillStyle=d.target?'#7bd6ad':'#d29b67';
  for(const o of doorLeaves(d))map.fillRect(xx(o.x-o.w),zz(o.z-o.d),Math.max(2,o.w*2*sc),Math.max(2,o.d*2*sc));
 }
 map.fillStyle='#acebc1';
 for(const o of level.objects){map.beginPath();map.arc(xx(o.x),zz(o.z),2.5,0,Math.PI*2);map.fill();}
 map.fillStyle='#ffd49d';
 for(const n of npcs)if(!n.liftRide&&n.floor===player.floor&&buildingAt(n)===b){map.beginPath();map.arc(xx(n.x),zz(n.z),2.3,0,Math.PI*2);map.fill();}
 drawGuidanceLine(map,xx,zz,true);
 drawMapPlayer(map,xx(player.x),zz(player.z),9);
 map.fillStyle='#e8f7ec';map.font='bold 10px system-ui';map.textAlign='left';map.fillText('ЭТАЖ '+(player.floor+1),7,13);
}
function cityMapPanel(){
 panel(`<section class="navigationPanel cityAtlas"><div class="atlasHeader"><div><div class="atlasKicker">ДЖОНСОН · ШТАТ МОДЕРТОН</div><h2>Карта Джонсона</h2><span class="atlasSub">Районы, адреса и пешие маршруты</span></div><button id="navClose" aria-label="Закрыть карту">В игру <span>×</span></button></div>
 <div class="atlasLayout"><div class="atlasMapColumn"><div class="cityMapFrame atlasFrame"><canvas id="cityMap" width="960" height="780" aria-label="Интерактивная карта Джонсона"></canvas>
 <div class="navZoom"><button id="navPlus" aria-label="Приблизить">+</button><button id="navMinus" aria-label="Отдалить">−</button><button id="navLocate" aria-label="Моё положение">◎</button><button id="navReset" aria-label="Весь город">▣</button></div><span id="navScale" class="atlasScale"></span><span class="atlasNorth">Север сверху</span></div>
 <div class="atlasRoute"><div><span class="atlasKicker">МАРШРУТ</span><p id="navStatus" role="status"></p></div><button id="removePin">Сбросить</button></div></div>
 <aside class="atlasSidebar"><label class="atlasSearch"><span>Поиск места</span><input id="navSearch" type="search" placeholder="Дом, магазин, банкомат…" autocomplete="off"></label>
 <div class="atlasTabs"><button data-nav="all" aria-pressed="true">Все</button><button data-nav="services" aria-pressed="false">Места</button><button data-nav="home" aria-pressed="false">Дома</button></div>
 <label class="atlasCategory">Категория<select id="navFilter"><option value="all">Все категории</option></select></label>
 <div class="atlasResultsHeader"><strong>Места рядом</strong><span id="navCount"></span></div><div id="navResults" class="atlasResults"></div><button id="navMore" class="atlasMore">Показать ещё</button>
 <div class="atlasHint">Нажми на место, чтобы построить маршрут. Перетаскивай карту и меняй масштаб колесом или двумя пальцами.</div></aside></div></section>`);
 const W=960,H=780,canvas=$('cityMap'),c=canvas.getContext('2d'),filter=$('navFilter'),search=$('navSearch'),rows=cityMapData();
 const midpoint={x:mapBounds.left+mapBounds.width/2,z:mapBounds.top+mapBounds.height/2};
 const center={...midpoint},minZoom=Math.min(W/mapBounds.width,H/mapBounds.height),maxZoom=minZoom*5;
 let zoom=minZoom,matched=rows,mode='all',limit=18,markers=[],query='',gesture=null;
 const pointers=new Map();
 for(const [type,meta] of Object.entries(cityMapTypes))if(rows.some(p=>p.type===type))filter.add(new Option(meta.label,type));
 function clampCenter(){
  const xRoom=Math.max(0,mapBounds.width/2-W/2/zoom),zRoom=Math.max(0,mapBounds.height/2-H/2/zoom);
  center.x=clamp(center.x,midpoint.x-xRoom,midpoint.x+xRoom);
  center.z=clamp(center.z,midpoint.z-zRoom,midpoint.z+zRoom);
 }
 function refresh(){
  markers=paintCityMap(c,W,H,zoom,center,mode==='home'?'home':filter.value,matched,!!query).markers;
  $('navStatus').textContent=mapPin?mapPin.name+' · '+(guidance.mode==='arrived'?'На месте':Number.isFinite(guidance.remaining)?'Пешком '+guidanceDistance():guidance.status):'Выбери место или точку на карте';
  $('removePin').disabled=!mapPin;
  $('navPlus').disabled=zoom>=maxZoom-.0001;$('navMinus').disabled=zoom<=minZoom+.0001;
  $('navScale').textContent=(zoom/minZoom).toFixed(1)+'×';
  for(const el of $('navResults').children)el.setAttribute('aria-pressed',String(rows[Number(el.dataset.index)]===mapPin));
 }
 function setPin(p,focus=false){
  selectMapPin(p);
  if(focus&&p){center.x=p.x;center.z=p.z;zoom=Math.max(zoom,minZoom*2.25);clampCenter();}
  refresh();
 }
 function renderResults(){
  const list=$('navResults');list.replaceChildren();$('navCount').textContent=matched.length+' мест';
  const ordered=matched.slice().sort((a,b)=>dist(player,a)-dist(player,b));
  for(const p of ordered.slice(0,limit)){
   const b=document.createElement('button'),icon=document.createElement('i'),body=document.createElement('span'),name=document.createElement('strong'),detail=document.createElement('small'),distance=document.createElement('b');
   b.className='atlasResult';b.dataset.index=String(rows.indexOf(p));b.setAttribute('aria-pressed',String(p===mapPin));
   icon.style.background=cityMapTypes[p.type].color;icon.setAttribute('aria-hidden','true');
   name.textContent=p.name;detail.textContent=cityMapTypes[p.type].label;
   distance.textContent=Math.round(dist(player,p))+' м';body.append(name,detail);b.append(icon,body,distance);b.onclick=()=>setPin(p,true);list.append(b);
  }
  if(!matched.length){const empty=document.createElement('p');empty.className='atlasEmpty';empty.textContent='Ничего не найдено. Измени поиск или категорию.';list.append(empty);}
  $('navMore').hidden=matched.length<=limit;
 }
 function choices(){
  query=search.value.trim().toLocaleLowerCase('ru');limit=18;
  matched=rows.filter(p=>(mode!=='services'||p.type!=='home')&&(mode!=='home'||p.type==='home')&&(filter.value==='all'||p.type===filter.value)&&(!query||(p.name+' '+cityMapTypes[p.type].label).toLocaleLowerCase('ru').includes(query)));
  renderResults();refresh();
 }
 function canvasPosition(e){
  const box=canvas.getBoundingClientRect(),scale=Math.min(box.width/W,box.height/H);
  return {px:(e.clientX-box.left-(box.width-W*scale)/2)/scale,py:(e.clientY-box.top-(box.height-H*scale)/2)/scale,scale};
 }
 function pinAt(e){
  const {px,py,scale}=canvasPosition(e);
  if(px<0||px>W||py<0||py>H)return;
  const item=markers.reduce((best,a)=>Math.hypot(a.x-px,a.y-py)<=Math.max(a.r+5,9/scale)&&(!best||Math.hypot(a.x-px,a.y-py)<Math.hypot(best.x-px,best.y-py))?a:best,null);
  if(item){setPin(item.p);return;}
  const point={x:center.x+(px-W/2)/zoom,z:center.z+(py-H/2)/zoom};
  const building=matched.find(p=>p.building&&Math.abs(point.x-p.x)<=p.building.w/2&&Math.abs(point.z-p.z)<=p.building.d/2);
  if(building){setPin(building);return;}
  const target=cityBounds(point.x,point.z)&&walkingAnchor(point);
  if(target)setPin({...target,destination:target,name:'Метка на карте'});
 }
 function scaleMap(factor,x=W/2,y=H/2){
  const n=clamp(zoom*factor,minZoom,maxZoom);
  center.x+=(x-W/2)*(1/zoom-1/n);center.z+=(y-H/2)*(1/zoom-1/n);
  zoom=n;clampCenter();refresh();
 }
 function pinchState(){
  const [a,b]=[...pointers.values()];return {x:(a.px+b.px)/2,y:(a.py+b.py)/2,d:Math.max(1,Math.hypot(a.px-b.px,a.py-b.py))};
 }
 canvas.onpointerdown=e=>{
  if(pointers.size>=2)return;
  const p=canvasPosition(e);pointers.set(e.pointerId,p);canvas.setPointerCapture(e.pointerId);
  gesture=pointers.size===2?{pinch:pinchState(),dragging:true}:{id:e.pointerId,x:p.px,y:p.py,initialX:p.px,initialY:p.py,dragging:false};
 };
 canvas.onpointermove=e=>{
  if(!pointers.has(e.pointerId)||!gesture)return;
  const p=canvasPosition(e);pointers.set(e.pointerId,p);
  if(pointers.size===2){
   const g=gesture.pinch||pinchState(),n=pinchState(),nextZoom=clamp(zoom*n.d/g.d,minZoom,maxZoom);
   center.x+=(g.x-W/2)/zoom-(n.x-W/2)/nextZoom;center.z+=(g.y-H/2)/zoom-(n.y-H/2)/nextZoom;
   zoom=nextZoom;gesture={pinch:n,dragging:true};clampCenter();refresh();return;
  }
  const g=gesture;if(!g.dragging&&Math.hypot(p.px-g.initialX,p.py-g.initialY)*p.scale>6)g.dragging=true;
  if(g.dragging){center.x-=(p.px-g.x)/zoom;center.z-=(p.py-g.y)/zoom;clampCenter();refresh();}
  g.x=p.px;g.y=p.py;
 };
 function endPointer(e,tap){
  if(!pointers.has(e.pointerId))return;
  const choose=tap&&pointers.size===1&&gesture&&!gesture.dragging;pointers.delete(e.pointerId);
  if(pointers.size){const [id,p]=[...pointers.entries()][0];gesture={id,x:p.px,y:p.py,initialX:p.px,initialY:p.py,dragging:true};}
  else gesture=null;
  if(choose)pinAt(e);
 }
 canvas.onpointerup=e=>endPointer(e,true);canvas.onpointercancel=e=>endPointer(e,false);canvas.onlostpointercapture=e=>endPointer(e,false);
 canvas.addEventListener('wheel',e=>{e.preventDefault();const p=canvasPosition(e);scaleMap(e.deltaY<0?1.22:1/1.22,p.px,p.py);},{passive:false});
 $('navPlus').onclick=()=>scaleMap(1.4);$('navMinus').onclick=()=>scaleMap(1/1.4);
 $('navLocate').onclick=()=>{center.x=player.x;center.z=player.z;zoom=Math.max(zoom,minZoom*2);clampCenter();refresh();};
 $('navReset').onclick=()=>{Object.assign(center,midpoint);zoom=minZoom;refresh();};
 for(const el of document.querySelectorAll('.atlasTabs [data-nav]'))el.onclick=()=>{
  mode=el.dataset.nav;filter.value='all';for(const b of document.querySelectorAll('.atlasTabs [data-nav]'))b.setAttribute('aria-pressed',String(b===el));choices();
 };
 filter.onchange=()=>{mode='all';for(const b of document.querySelectorAll('.atlasTabs [data-nav]'))b.setAttribute('aria-pressed',String(b.dataset.nav==='all'));choices();};
 search.oninput=choices;$('navMore').onclick=()=>{limit+=24;renderResults();};
 $('removePin').onclick=()=>setPin(null);$('navClose').onclick=hidePanel;choices();
}
function inventoryPanel(fromMenu=false){
 let filter='all';
 panel(`<section class="navigationPanel"><div class="navHeader"><div><h2>Инвентарь</h2><span id="inventoryTotal" class="navCaption"></span></div><button id="inventoryClose">${fromMenu?'В меню':'В игру'}</button></div>
 <div id="inventoryTabs" class="inventoryTabs"><button data-filter="all">Всё</button><button data-filter="food">Продукты</button><button data-filter="aurora">Аврора</button></div>
 <div id="inventoryRows" class="inventoryRows"></div><p id="inventoryStatus" class="navStatus" role="status"></p></section>`);
 const rows=$('inventoryRows'),tabs=$('inventoryTabs');
 function render(){
  const goods=[
   ...groceryCatalog.map(g=>({id:g.id,name:g.name,food:g.food,count:inventory[g.id]||0,group:'food'})),
   ...auroraGoods.map(g=>({...g,name:g.label,count:marketBag[g.id]||0,group:'aurora'}))
  ].filter(g=>g.count>0);
  $('inventoryTotal').textContent='Предметов в сумке · '+goods.reduce((s,g)=>s+g.count,0);
  for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.filter===filter));
  rows.replaceChildren();
  for(const g of goods.filter(g=>filter==='all'||g.group===filter)){
   const row=document.createElement('div');row.className='inventoryRow';
   const title=document.createElement('span');title.textContent=g.name;
   const effects=[['food','Сытость'],['hygiene','Гигиена'],['mood','Настроение']].filter(([k])=>g[k]).map(([k,l])=>l+' +'+g[k]);
   if(effects.length){const small=document.createElement('small');small.textContent=effects.join(' · ');title.append(small);}
   const count=document.createElement('b');count.className='inventoryCount';count.textContent='×'+g.count;row.append(title,count);
   if(effects.length){
    const b=document.createElement('button');b.textContent=g.food?'Съесть / выпить':'Использовать';b.onclick=()=>{
     if(g.group==='food')eatProduct(g.id);else useMarketItem(auroraGoodsById.get(g.id));
     $('inventoryStatus').textContent='Использовано · '+g.name;render();
    };row.append(b);
   }
   rows.append(row);
  }
  if(!rows.children.length){const empty=document.createElement('p');empty.textContent='В этой категории пока пусто.';rows.append(empty);}
 }
 tabs.onclick=e=>{const b=e.target.closest('[data-filter]');if(b){filter=b.dataset.filter;$('inventoryStatus').textContent='';render();}};
 $('inventoryClose').onclick=fromMenu?showMenu:hidePanel;render();
}

// First-person hop with a grounded cooldown and solid horizontal collision.
let jumpHeight=0,jumpVelocity=0,jumpOrigin=null;
function resetJump(){jumpHeight=0;jumpVelocity=0;jumpOrigin=null;}
function jumpPlayer(){
 if(paused||activeTalk||player.stairActive||jumpOrigin)return;
 jumpOrigin={floor:player.floor,ground:actorGround(player)};jumpVelocity=3.45;cityAudio?.event("jump",null,"people",.75);
}
function updateJump(dt){
 if(!jumpOrigin)return;
 if(player.stairActive||player.floor!==jumpOrigin.floor){resetJump();return;}
 const ground=actorGround(player);
 jumpVelocity-=9.8*dt;
 jumpHeight+=jumpVelocity*dt+jumpOrigin.ground-ground;
 jumpOrigin.ground=ground;
 if(jumpHeight<=0){resetJump();cityAudio?.event("land",null,"people",.9);}
}

function notify(s){if(/недостаточно|не удалось|закрыто|заблокирован/i.test(s))cityAudio?.event('error',null,'ui',.65);$('toast').textContent=s;$('toast').style.opacity=1;toastUntil=performance.now()+3500}function hidePanel(){churchConcertAudio.pause();document.body.classList.remove('phone-mode');clearPlayerInput();paused=false;started=true;$('overlay').style.display='none';cityAudio?.unlock();cityAudio?.event('uiClose',null,'ui',.85)}function panel(html){churchConcertAudio.pause();document.body.classList.remove('phone-mode');closeCitizenTalk();paused=true;cityAudio?.silenceWorld();if(document.pointerLockElement)document.exitPointerLock();$('panel').innerHTML=html;$('overlay').style.display='flex';cityAudio?.event('uiOpen',null,'ui',.6);clearPlayerInput()}function dialogueAISettings(){
 const settings=npcDialogueAI.info();
 panel(`<h2>Реплики жителей · нейросеть</h2><p>Провайдер получает контекст вымышленного жителя и историю беседы. Не вводите личные данные, пароли или ключи в чат с жителями. Запросы могут расходовать лимит API. Ключ можно сохранить только в этом браузере. Он не попадёт в файл сохранения. Локальное хранилище не зашифровано; не сохраняйте ключ на общем устройстве.</p>
 <div id="aiDialogueControls">
  <label>Провайдер и модель <select id="aiDialogueProvider"><option value="off">Готовые реплики</option><option value="gemini">Gemini · gemini-3.5-flash-lite</option><option value="deepseek">DeepSeek · deepseek-flash</option></select></label>
  <label>API-ключ <input id="aiDialogueKey" type="password" placeholder="Введите свой ключ" autocomplete="off" spellcheck="false"></label>
  <label><input id="aiRememberKey" type="checkbox"> Запомнить API-ключ на этом устройстве</label><button id="aiForgetKey" type="button">Удалить сохранённый ключ</button>
  <label><input id="aiDialogueAmbient" type="checkbox"> Нейросеть в разговорах жителей друг с другом (до 120 запросов за сеанс)</label>
  <p id="aiDialogueStatus" role="status"></p>
  <button id="aiDialogueApply" class="primary">Сохранить настройки</button><button id="aiDialogueTest">Проверить связь</button><button id="aiDialogueBack">Назад</button>
 </div>`);
 const provider=$('aiDialogueProvider'),secret=$('aiDialogueKey'),ambient=$('aiDialogueAmbient'),status=$('aiDialogueStatus'),test=$('aiDialogueTest');
 provider.value=settings.provider;ambient.checked=settings.ambient;$('aiRememberKey').checked=settings.remember;
 secret.value=npcDialogueAI.keyForSettings(provider.value);
 provider.addEventListener('change',()=>{secret.value=npcDialogueAI.keyForSettings(provider.value);$('aiRememberKey').checked=provider.value!=='off'&&provider.value===npcDialogueAI.info().provider&&npcDialogueAI.info().remember;});
 const report=()=>{const info=npcDialogueAI.info();status.textContent=(info.status||(info.hasKey?'Ключ активен.':'Ключ не введён.'))+' Сохранённых реплик: '+info.memoryCount+' (игрок: '+info.playerMemoryCount+', NPC: '+info.ambientMemoryCount+'). Запросов: '+info.requests+'; фоновых: '+info.ambientRequests+'.';};
 const apply=()=>{
  npcDialogueAI.applySettings(provider.value,secret.value,ambient.checked,$('aiRememberKey').checked);
  secret.value=npcDialogueAI.keyForSettings(provider.value);save();report();
 };
 $('aiDialogueApply').onclick=apply;$('aiForgetKey').onclick=()=>{npcDialogueAI.forgetKey();$('aiRememberKey').checked=false;secret.value='';save();report();};
 test.onclick=async()=>{apply();const pending=npcDialogueAI.test();if(!pending){report();return;}test.disabled=true;status.textContent='Проверяю связь…';await pending;if(status.isConnected){test.disabled=false;report();}};
 $('aiDialogueBack').onclick=showMenu;report();
}
function showMenu(){if(started)save();panel(`<header class="cityCover"><div class="coverMeta"><span>Городской симулятор</span><span>Обновление 231</span></div><h1>MODERTON<span>LIFE</span></h1><p>Городские занятия · 700 жителей · 100 машин</p></header><div class="menuBody"><div class="menuLead"><button class="primary" id="play">${started?'Продолжить':saved?'Продолжить жизнь':'Начать жизнь'} &nbsp; →</button><button id="notes77">Что нового</button><button id="forecast76">Прогноз погоды</button><button id="cityMenu95">Городской телефон</button></div><p class="menuHelp">WASD — движение · Мышь — обзор · E — действие<br>На телефоне используйте джойстик и свайп для обзора.</p><details><summary>Город и настройки</summary><label class="graphicsControl"><span class="graphicsCopy">Графика<small id="qualityHint">${graphics.description}</small></span><select id="quality" aria-describedby="qualityHint">${Object.entries(graphicsPresets).map(([key,preset])=>`<option value="${key}" ${key===qualityMode?'selected':''}>${preset.label}</option>`).join('')}</select></label><div id="menuTools"><button id="save">Сохранить</button><button id="exportSave">Экспорт сохранения</button><button id="importSave">Загрузить сохранение</button><input id="saveFile" type="file" accept=".json,application/json" hidden><p id="saveStatus" class="small" role="status"></p><button id="unstuck">Вернуться к входу</button><button id="reset">Новая жизнь</button></div></details></div>`);$('notes77').onclick=()=>{panel(`<h2>Обновление 226 · Имена жителей</h2><p>У всех жителей теперь отображаются имя и фамилия.</p><h3>Исправления в версии 192</h3><ul><li>Импорт восстанавливает состояние игрока, жителей и транспорта из выбранного файла.</li><li>Машины продолжают освобождать перекрёсток после загрузки сохранения.</li><li>Клавиши движения сбрасываются при открытии меню и потере фокуса.</li></ul><button id="oldNotes83">Предыдущие обновления</button><button id="back83">Назад</button>`);$('oldNotes83').onclick=neighborNotes;$('back83').onclick=showMenu;};$('forecast76').onclick=()=>forecastPanel(true);$('cityMenu95').onclick=()=>cityLife?.open('lock');$('play').onclick=hidePanel;$('quality').onchange=e=>{setQualityMode(e.target.value);$('qualityHint').textContent=graphics.description;};const hoursButton=document.createElement('button');hoursButton.textContent='График заведений';hoursButton.onclick=()=>{panel(`<h2>График заведений</h2><p>Игровое время · каждый день. После окончания работы вход закрывается, выход остаётся доступным.</p>${businessBuildings.map(b=>`<p><b>${b.name}</b> · ${businessHours(b)}<br>${publicHours(b)?'Открыто':b.business.phase==='closing'?'Закрывается':'Закрыто'}${b.business.keeper?' · ответственный: '+b.business.keeper.name:''}</p>`).join('')}<button id="back">Назад</button>`);$('back').onclick=showMenu;};$('menuTools').appendChild(hoursButton);const smartButton=document.createElement('button');smartButton.textContent='Жизнь города · ИИ';smartButton.onclick=smartPanel;$('menuTools').appendChild(smartButton);const dialogueButton=document.createElement('button');dialogueButton.textContent='Реплики NPC · нейросеть';dialogueButton.onclick=dialogueAISettings;$('menuTools').appendChild(dialogueButton);const trafficButton=document.createElement('button');trafficButton.textContent='Транспорт · ИИ';trafficButton.onclick=trafficPanel;$('menuTools').appendChild(trafficButton);const audioButton=document.createElement('button');audioButton.textContent='Звук города';audioButton.onclick=()=>cityAudio?.settings();$('menuTools').appendChild(audioButton);const bagButton=document.createElement('button');bagButton.textContent='Инвентарь';bagButton.onclick=()=>inventoryPanel(true);$('menuTools').appendChild(bagButton);
 $('save').onclick=()=>{notify(save()?'Прогресс сохранён':'Запись заблокирована. Экспортируйте сохранение.');};$('exportSave').onclick=exportSave;$('importSave').onclick=()=>$('saveFile').click();$('saveFile').onchange=async e=>{const input=e.target,f=input.files[0];if(!f)return;input.value='';try{if(f.size>3000000)throw Error('Слишком большой файл');const contents=await f.text();if(input.isConnected)importSave(JSON.parse(contents));}catch{if(input.isConnected)notify('Не удалось загрузить сохранение');} };updateSaveStatus();$('unstuck').onclick=()=>{const b=buildingAt(player)||homeSpawn;resetJump();player.stairActive=false;player.floor=0;const exit=entryPoint(b,1.25);player.x=exit.x;player.z=exit.z;player.yaw=b.entryAxis==='x'?(b.front===1?-Math.PI/2:Math.PI/2):(b.front===1?Math.PI:0);player.pitch=0;repairPlayer();hidePanel();save();notify('Вы у входа в здание');};$('reset').onclick=()=>{if(confirm('Начать новую жизнь? Текущий прогресс будет удалён.')){resetting=true;npcDialogueAI.clearMemory();for(const k of SAVE_KEYS){try{localStorage.removeItem(k);}catch{}}location.reload()}}}
const locActions={home:[['Отдохнуть 2 часа',0,120,{energy:45,mood:8}],['Принять душ',0,20,{hygiene:75}],['Приготовить еду',20,30,{food:45}],['Спать до утра',0,-1,{energy:100,mood:15}]],work:[['Отработать 1 час (+₴ 90)',-90,60,{energy:-14,food:-9,mood:-4}],['Отработать 4 часа (+₴ 360)',-360,240,{energy:-38,food:-26,mood:-13}]],cafe:[['Завтрак / обед',65,25,{food:65,mood:12}],['Чай и десерт',35,15,{food:22,mood:18}]],shop:[['Купить перекус',25,10,{food:30}],['Купить продукты',55,15,{food:70}],['Купить средства гигиены',35,10,{hygiene:40}]],park:[['Отдохнуть в парке',0,35,{mood:32,energy:12}],['Прогуляться',0,30,{mood:20,energy:-4}]],gym:[['Лёгкая тренировка',35,40,{mood:25,energy:-18,hygiene:-13}],['Принять душ',15,15,{hygiene:60}]],library:[['Почитать книгу',0,45,{mood:25,energy:-3}]],residence:[['Посидеть во дворе',0,20,{mood:12,energy:5}]]};
function timeAdd(m){if(!Number.isFinite(m)||m<0)return;minutes+=m;day+=Math.floor(minutes/1440);minutes%=1440;restockMarket();weather=weatherAt(day,minutes);if(m>5)for(const n of npcs){n.think=0;if(n.liftRide||n.stairWalk||[...gateOwners.values()].includes(n))continue;if(n.task?.mode==='work'||n.task?.mode==='sleep'||n.path.length){releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.seated=n.lying=null;n.activity=0;n.gridlock=n.stuck=0;fixAudit.clockReplans++;}}if(m>5)updateBusinesses(0,true);}function doAction(a,p){const venue=p.building||buildingAt(player);if(venue?.business&&!publicHours(venue)){notify('Закрыто · '+businessHours(venue));return;}let [label,cost,m,changes]=a;if(p.type==='work'&&cost<0&&cityLife?.isCareerBuilding(venue)){notify('Оформите трудовой договор через приложение «Работа»');cityLife.open('jobs');return;}if(cost>cash){notify('Недостаточно денег');return}if(p.type==='work'&&(stats.energy<20||stats.food<12)){notify('Сначала поешьте и отдохните');return}cash-=cost;cityLife?.money(-cost,label);if(m===-1)m=(420-minutes+1440)%1440||1440;timeAdd(m);for(let k in changes)stats[k]=clamp(stats[k]+changes[k],0,100);if(p.type==='work')worked++;cityLife?.action(label,cost,p);save();hidePanel();cityAudio?.action(label,cost);notify(label+' · выполнено')}
function locationPanel(p){if(p.building?.church){churchProgramPanel();return;}if(p.type==='newspaper'){newspaperPanel();return;}panel(`<div class="brand">ЗАВЕДЕНИЕ</div><h2>${p.name}</h2><p>${p.type==='work'?'График: '+businessHours(p.building)+'. Зарплата начисляется после смены.':p.type==='home'?'Ваше личное пространство. Здесь можно отдохнуть и восстановить силы.':(p.description||'Выберите действие. Игровое время изменится.')}</p><div id="options"></div><button id="back">Выйти</button>`);for(let a of p.actions||locActions[p.type]||[]){let b=document.createElement('button');b.textContent=a[0]+(a[1]>0?` · ₴ ${a[1]}`:'');b.onclick=()=>doAction(a,p);$('options').appendChild(b)}$('back').onclick=hidePanel}
function fmtNpcTime(t){return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');}function closeCitizenTalk(){
 if(activeTalk){
  const {n,previousState}=activeTalk;
  if(n.state==='Разговаривает с вами')n.state=previousState;
  n.greetCooldown=Math.max(n.greetCooldown||0,8);if(!n.seated&&!n.lying)n.socialGesture={kind:'farewell',since:speechClock,until:speechClock+1.5};n.talkYieldPoint=null;
 }
 activeTalk=null;
 $('citizenTalk').style.display='none';
}
function playerLine(text){speechLog.push({id:++speechSerial,n:{name:'Вы'},text,time:speechClock,x:player.x,z:player.z,f:player.floor,b:buildingAt(player)});if(speechLog.length>100)speechLog.shift();}
function canPauseCitizen(n){
 if(npcTransitLocked(n)||serviceConversationBlocked(n))return false;
 if(n.liftRide||n.stairWalk||n.stairActive||n.lying||onRoad(n.x,n.z))return false;
 if(n.path.some(p=>p.kind==='gateEnd'&&gateOwners.get(p.gate)===n))return false;
 // A doorway remains passable while a conversation is open.
 return !doors.some(d=>d.f===(n.floor||0)&&dist(d,n)<1.25&&doorLeaves(d,0).some(leaf=>hitRect(n.x,n.z,leaf,.28)));
}
function citizenTalkValid(n){
 return canPauseCitizen(n)&&n.floor===(player.floor||0)&&buildingAt(n)===buildingAt(player)&&dist(n,player)<3.4&&speechClear(n,player);
}
function holdCitizenForTalk(n){
 if(activeTalk?.n!==n)return false;
 if(n.talkYieldPoint&&n.path[0]?.crowdDetour&&dist(n,n.talkYieldPoint)>.14)return false;
 n.talkYieldPoint=null;n.angle=Math.atan2(player.x-n.x,player.z-n.z);
 n.state='Разговаривает с вами';
 return true;
}
function updateCitizenTalk(){const t=activeTalk;if(!t)return;if(paused||!citizenTalkValid(t.n)||(!t.pending&&speechClock>t.until)){closeCitizenTalk();return;}if(t.pending&&speechClock>=t.pending.at&&(!t.pending.waiting||performance.now()>=t.pending.deadline)){const line=t.pending.line;t.lastAIProvider=Boolean(t.pending.fromAI);t.lastAIError=t.pending.aiError||(t.pending.waiting?'Истекло время ожидания ИИ.':'');t.n.encounter={topic:t.pending.topic,at:Math.floor(lifeNow())};t.pending=null;const spoken=speak(t.n,line,clamp(2.5+line.length*.045,3,7))||line;npcDialogueAI.remember(t.n.id,null,t.n.id,spoken,lifeNow());refreshCitizenHistory(t.n);save();$('talkLine').textContent=spoken+(t.lastAIError?' · [Обычная реплика: '+t.lastAIError+']':t.lastAIProvider?' · [ИИ]':'');for(const btn of $('talkChoices').children)btn.disabled=false;for(const el of $('citizenTalk').querySelectorAll('.talkComposer input,.talkComposer button'))el.disabled=false;t.until=speechClock+16;}}
function refreshCitizenHistory(n){const rows=npcDialogueAI.threadMessages(n.id);const el=$('citizenTalk').querySelector('.talkHistory div');if(el){el.textContent=rows.slice(-80).map(m=>(m.speaker==='player'?'Вы':n.name)+': '+m.text).join('\n')||'Сохранённых сообщений пока нет.';el.scrollTop=el.scrollHeight;}$('talkIdentity').textContent=n.name+' · '+n.job+' · память: '+rows.length;}
function openCitizenChat(n){if(!canPauseCitizen(n)){notify('Поговорите с жителем, когда он выйдет из прохода или с дороги');return;}if(!citizenTalkValid(n)){notify('Подойдите ближе к жителю');return;}if(activeTalk?.n===n){closeCitizenTalk();return;}closeCitizenTalk();clearPlayerInput();if(n.conversation)endConversation(n.conversation);const greeting=greetingFor(n);inGreetingRange.add(n);activeTalk={n,until:speechClock+16,pending:null,previousState:n.state};holdCitizenForTalk(n);if(!n.seated)n.socialGesture={kind:'hello',since:speechClock,until:speechClock+1.7};if(document.pointerLockElement)document.exitPointerLock();$('talkIdentity').textContent=n.name+' · '+n.job;$('talkLine').textContent=greeting;$('talkChoices').replaceChildren();$('citizenTalk').style.display='block';speak(n,greeting,5);
 const oldHistory=$('citizenTalk').querySelector('.talkHistory');if(oldHistory)oldHistory.remove();const history=document.createElement('details');history.className='talkHistory';const summary=document.createElement('summary');summary.textContent='История разговора';const content=document.createElement('div');content.style.cssText='max-height:130px;overflow:auto;white-space:pre-wrap;font-size:12px;padding:6px;background:#172a37;color:#eef5f7';history.append(summary,content);$('talkLine').after(history);refreshCitizenHistory(n);
 const oldComposer=$('citizenTalk').querySelector('.talkComposer');if(oldComposer)oldComposer.remove();
 if(npcDialogueAI.info().provider!=='off'){
  const form=document.createElement('form');form.className='talkComposer';
  const input=document.createElement('input');input.type='text';input.maxLength=180;input.placeholder='Напиши жителю…';input.setAttribute('aria-label','Сообщение жителю');input.autocomplete='off';
  const button=document.createElement('button');button.type='submit';button.textContent='Отправить';
  form.append(input,button);$('talkLine').after(form);
  for(const eventName of ['keydown','keyup','keypress'])form.addEventListener(eventName,event=>event.stopPropagation());
  form.addEventListener('submit',event=>{
   event.preventDefault();const t=activeTalk,question=input.value.trim();
   if(!question||!t||t.n!==n||t.pending||!citizenTalkValid(n))return;
   playerLine(question);npcDialogueAI.remember(n.id,null,'player',question,lifeNow());refreshCitizenHistory(n);$('talkLine').textContent='Вы: '+question;input.value='';
   const pending=t.pending={at:speechClock+.5,line:'Я тебя услышал. Расскажи ещё.',topic:0,waiting:false};
   const result=npcDialogueAI.reply(dialogueFacts(n,question,pending.line));
   if(result.cached){pending.line=result.cached;pending.fromAI=true;}
   if(result.pending){pending.waiting=true;pending.deadline=performance.now()+36000;$('talkLine').textContent+=' · ИИ думает…';result.pending.then(line=>{if(activeTalk!==t||t.pending!==pending)return;if(line){pending.line=line;pending.fromAI=true;}else pending.aiError=npcDialogueAI.info().lastError||'Нет ответа от API';pending.waiting=false;});}else if(!result.cached){pending.aiError=npcDialogueAI.info().lastError||'Запрос не отправлен. Проверьте настройки ИИ.';}
   t.until=speechClock+16;for(const b of $('talkChoices').children)b.disabled=true;
   input.disabled=button.disabled=true;
   if(!relationships[n.name])met++;relationships[n.name]=(relationships[n.name]||0)+1;cityLife?.contact(n);n.social=clamp(n.social+8,0,100);stats.mood=clamp(stats.mood+2,0,100);save();
  });
 }
 const questions=[['Как дела?',()=>n.energy<35?'Сегодня немного устал, хочу отдохнуть.':n.food<45?'Проголодался, думаю о перекусе.':speechPick(['Всё хорошо, спасибо!','Неплохо, день довольно насыщенный.','Вполне спокойно, занимаюсь делами.'])],['Куда идёшь?',()=>actualPlan(n)],['Расскажи о себе',()=>`Моя профессия — ${n.job}. Живу в Джонсоне, штат Модертон, в доме «${n.household.b.name}», кв. ${n.household.number}.`],['Что нового?',()=>n.life.memory.length?n.life.memory[n.life.memory.length-1].text+'.':actualPlan(n)],['Что любишь делать?',()=>({Домосед:'Люблю домашние дела и спокойный отдых.',Общительный:'Люблю беседы и встречаться с людьми.',Активный:'Люблю прогулки и спорт.',Любознательный:'Люблю книги и узнавать новое.',Практичный:'Люблю порядок и планировать покупки.'})[n.life.p.name]],['Какие планы?',()=>smartPlanText(n)]];questions.push(['В каком городе мы?',()=> 'Мы в Джонсоне, штат Модертон. Я живу здесь.']);if(n.work.building.civic){questions[2]=['Какой у вас отдел?',()=>n.mayor?'Мой кабинет на втором этаже. Занимаюсь городскими вопросами.':`Я — ${n.job}. Мой кабинет: ${n.desk?.room.name||'администрация'}, этаж ${n.workFloor+1}.`];questions[3]=['Когда работает рада?',()=> 'Рабочие часы администрации — '+businessHours(n.work.building)+'.'];questions[4]=['Где получить справку?',()=> 'На первом этаже, в отделе справок или у стойки приёма граждан.'];questions[5]=[n.mayor?'Что обсуждает городской совет?':'Чем сейчас занимаетесь?',()=>n.mayor?'В зале заседаний обсуждают благоустройство, бюджет и обращения горожан.':actualPlan(n)];}
 const snack=groceryCatalog.find(g=>['apple','bread','cheese'].includes(g.id)&&(inventory[g.id]||0)>0);
 if(snack)questions.push(['Предложить перекус · '+snack.name,()=>{
  if(n.food>=64)return 'Спасибо! Я уже поел, оставь себе.';
  if(!(inventory[snack.id]>0))return 'Кажется, перекус уже закончился.';
  inventory[snack.id]--;n.food=clamp(n.food+snack.food,0,100);n.life.lastMeal=lifeNow();
  n.life.mood=clamp(n.life.mood+5,0,100);recordLife(n,'Вы поделились перекусом — '+snack.name);
  return 'Спасибо за перекус! Как раз хотелось есть.';
 }]);
 for(let i=0;i<questions.length;i++){const [q,answer]=questions[i],btn=document.createElement('button');btn.type='button';btn.textContent=(mobile?'':(i+1)+' · ')+q;btn.onclick=()=>{const t=activeTalk;if(!t||t.n!==n||t.pending||!citizenTalkValid(n))return;playerLine(q);npcDialogueAI.remember(n.id,null,'player',q,lifeNow());refreshCitizenHistory(n);$('talkLine').textContent='Вы: '+q;t.pending={at:speechClock+.5,line:answer(),topic:q.startsWith('Предложить перекус')?6:n.work.building.civic&&i>=2&&i<=4?7:Math.min(i,7)};const pending=t.pending;
 if(npcDialogueAI.info().provider!=='off'&&!q.startsWith('Предложить перекус')&&!(n.work.building.civic&&i>=2&&i<=4)){
  const result=npcDialogueAI.reply(dialogueFacts(n,q,pending.line));
  if(result.cached){pending.line=result.cached;pending.fromAI=true;}
  if(result.pending){pending.waiting=true;pending.deadline=performance.now()+36000;$('talkLine').textContent+=' · ИИ думает…';result.pending.then(line=>{if(activeTalk!==t||t.pending!==pending)return;if(line){pending.line=line;pending.fromAI=true;}else pending.aiError=npcDialogueAI.info().lastError||'Нет ответа от API';pending.waiting=false;});}else if(!result.cached){pending.aiError=npcDialogueAI.info().lastError||'Запрос не отправлен. Проверьте настройки ИИ.';}
 }
 t.until=speechClock+16;for(const b of $('talkChoices').children)b.disabled=true;if(!relationships[n.name])met++;relationships[n.name]=(relationships[n.name]||0)+1;cityLife?.contact(n);n.social=clamp(n.social+8,0,100);stats.mood=clamp(stats.mood+2,0,100);save();};$('talkChoices').appendChild(btn);}}
$('talkClose').onclick=closeCitizenTalk;
function visiblePoint(p,a){let length=dist(p,a);for(let t=.18;t<length-.25;t+=.15){let k=t/length;if(blocked(a.x+(p.x-a.x)*k,a.z+(p.z-a.z)*k,a))return false;}return true}
// The bed's visible surface, rather than a single possibly obstructed foot-end anchor.
function nearbyBed(o,b,f){
 if(o.name!=='Кровать'||!o.actions?.some(a=>a[2]===-1)||buildingAt(player)!==b||player.floor!==f)return null;
 const level=b.floors[f],room=o.room||roomForPoint(level,o),m=o.fixture||room?.furniture?.find(m=>m.name==='Кровать');
 if(!room||!m||!['Спальня','Детская'].includes(room.name))return null;
 const current=roomForPoint(level,player);
 if(current!==room)return null;
 // The bed is usable in any accessible bedroom; apartment ownership governs doors, not furniture.
 const dx=player.x-m.x,dz=player.z-m.z;
 const d=Math.hypot(Math.max(0,Math.abs(dx)-m.w),Math.max(0,Math.abs(dz)-m.d));
 if(d>2.25)return null;
 const length=Math.hypot(dx,dz)||1,front=(-dx*Math.sin(player.yaw)-dz*Math.cos(player.yaw))/length;
 return {obj:o,d,score:d-.35-(front>.6?.35:0),kind:'object',front};
}
const outdoorATMs=roomObjects.filter(o=>o.outdoorATM);
// Select the actual doorway before furniture when the player is close and facing it.
function doorInteraction(d,b,f,a=player){
 if(d.f!==f||d.building!==b&&!(d.entry&&f===0&&!b))return null;
 const dx=d.x-a.x,dz=d.z-a.z,dd=Math.hypot(dx,dz);if(dd>2.05)return null;
 const front=dd<.12?1:(dx*Math.sin(a.yaw)+dz*Math.cos(a.yaw))/dd;
 if(front<.10&&dd>.9)return null;
 // Ignore moving door leaves for this short selection ray; the solid walls still occlude it.
 for(let t=.15;t<dd-.30;t+=.12){if(blocked(a.x+dx*t/dd,a.z+dz*t/dd,a,true))return null;}
 return {obj:d,d:dd,score:dd-.32,kind:'door',direct:dd<=1.7&&front>=.72||dd<=.55};
}
function target(){if(player.stairActive)return null;let b=buildingAt(player),f=player.floor||0,opts=[];
 for(const d of doors){const hit=doorInteraction(d,b,f);if(hit)opts.push(hit);}
 const directDoor=opts.filter(x=>x.direct).sort((a,b)=>a.d-b.d)[0];
 if(directDoor){const bed=b?.floors[f]?.objects.map(o=>nearbyBed(o,b,f)).filter(Boolean).sort((a,b)=>a.d-b.d)[0];if(!bed||bed.front<.65||bed.d>1.5)return directDoor;}
 if(b){for(const o of b.floors[f].objects){const bed=nearbyBed(o,b,f);if(bed){opts.push(bed);continue;}if(o.name==='Кровать')continue;let d=dist(o,player);if(d<2.0&&visiblePoint(o,player))opts.push({obj:o,d,score:d,kind:o.transport==='stairs'?'stairs':o.actions?'object':'lift'});}}else {for(const o of outdoorATMs){const d=dist(o,player);if(d<1.75&&visiblePoint(o,player))opts.push({obj:o,d,score:d-.24,kind:'object'});}for(const p of streetEditions){const d=dist(p,player);if(d<1.8&&visiblePoint(p,player))opts.push({obj:p,d,score:d-.28,kind:'place'});}for(let p of parkSpots){const d=dist(p,player);if(d<1.9&&visiblePoint(p,player))opts.push({obj:p,d,score:d-.2,kind:'place'});}if(!opts.length){const p=parkAt(player);if(p&&dist(p.entry,player)<2.3)opts.push({obj:p.entry,d:dist(p.entry,player),score:dist(p.entry,player),kind:'place'});}}for(let n of npcs){if(n.stairActive||n.liftRide||n.floor!==f||buildingAt(n)!==b)continue;let d=dist(n,player);if(d<2.25&&canPauseCitizen(n)&&visiblePoint(n,player))opts.push({obj:n,d,score:d+.15,kind:'npc'});}return opts.sort((a,b)=>a.score-b.score)[0]||null}
function liftPanel(o){let b=o.building,isStairs=o.transport==='stairs';panel(`<div class="brand">${b.name}</div><h2>${isStairs?'Сходи':'Лифт'}</h2><p>${isStairs?`Текущий этаж: ${player.floor+1}. Переход между этажами по лестнице.`:`Текущий этаж: ${player.floor+1}. Все этажи доступны.`}</p><div id="options"></div><button id="back">Назад</button>`);for(let f=0;f<b.levels;f++){let btn=document.createElement('button');btn.textContent=`${isStairs?(f>player.floor?'Подняться':'Спуститься'):'Этаж'} ${f+1}${player.floor===f?' · здесь':''}`;btn.disabled=f===player.floor;btn.onclick=()=>{const landing=liftPoint(b,f);resetJump();player.floor=f;player.x=landing.x;player.z=landing.z;hidePanel();save();notify((isStairs?'Переход по лестнице · этаж ':'Этаж ')+(f+1))};$('options').appendChild(btn)}$('back').onclick=hidePanel}
function shopPanel(b){panel(`<div class="brand">${b.name} · ПРОДУКТЫ</div><h2>Покупки</h2><p id="shopBalance"></p><div id="shopProducts" style="display:grid;grid-template-columns:1fr 1fr;gap:6px"></div><h3>Ваша сумка</h3><div id="shopBag"></div><button id="back">Выйти</button>`);function refresh(){ $('shopBalance').textContent='Баланс: ₴ '+Math.floor(cash)+' · Остаток магазина: '+groceryCatalog.reduce((s,g)=>s+b.stock[g.id],0);const list=$('shopProducts');list.replaceChildren();for(const g of groceryCatalog){const btn=document.createElement('button');btn.innerHTML='<b>'+g.name+'</b> · ₴ '+g.price+'<br><small>Наличие: '+b.stock[g.id]+' · Сытость +'+g.food+'</small>';btn.disabled=b.stock[g.id]<=0||cash<g.price;btn.onclick=()=>{if(purchaseProduct(b,g.id)){notify('Куплено: '+g.name);refresh();}};list.appendChild(btn);}const bag=$('shopBag');bag.replaceChildren();for(const g of groceryCatalog){if(!(inventory[g.id]>0))continue;const btn=document.createElement('button');btn.textContent=g.name+' × '+inventory[g.id]+' · съесть';btn.onclick=()=>{eatProduct(g.id);refresh();};bag.appendChild(btn);}if(!bag.children.length)bag.textContent='Пока пусто';}$('back').onclick=hidePanel;refresh();}
function eatProduct(id){const g=groceryCatalog.find(g=>g.id===id);if(!g||!Number.isFinite(inventory[id])||inventory[id]<1)return false;inventory[id]--;stats.food=clamp(stats.food+g.food,0,100);save();cityAudio?.event('eat',null,'ui',.9);notify('Использовано: '+g.name);return true;}
function bankCardHtml(card,mini=false){const num=card.number||'**** **** **** ****',holder=escapeChat(card.holder||'Житель Джонсона'),type=(card.type||'visa').toLowerCase();const brand=type==='mastercard'?`<span class="cardBrand master"><i></i><b></b><span>mastercard</span></span>`:`<span class="cardBrand visa">VISA</span>`;return mini?`<div class="phoneMiniCard">${type==='mastercard'?'MasterCard':'Visa'} <b>${escapeChat(num.slice(-4))}</b><br><span>${holder}</span></div>`:`<div class="bankCard ${type==='mastercard'?'master':''}"><small>PrivatBank · ${type==='mastercard'?'MasterCard':'Visa'} Debit</small>${brand}<strong>${escapeChat(num)}</strong><em>${holder}</em></div>`;}
function issueBankCard(type='visa'){type=(type||'visa').toLowerCase();const holder='Житель Джонсона';if(bankCards.some(c=>c.type===type))return false;const digits=''+Math.floor(1000+Math.random()*9000);bankCards.push({type,holder,number:(type==='mastercard'?'5346':'4275')+' 19'+digits.slice(0,2)+' '+Math.floor(1000+Math.random()*9000)+' '+Math.floor(1000+Math.random()*9000)});save();cityAudio?.event('register',null,'ui',.72);return true;}
function bankTransfer(amount,deposit){if(!Number.isSafeInteger(amount)||amount<=0||amount>1000000)return false;if(deposit?(cash<amount||bankBalance+amount>1e9):(bankBalance<amount))return false;cash+=deposit?-amount:amount;bankBalance+=deposit?amount:-amount;cityLife?.money(deposit?-amount:amount,deposit?"Пополнение банковского счёта":"Снятие с банковского счёта","transfer");save();cityAudio?.event("coins",null,"ui",.8);return true;}
function bankPanel(o){panel(`<div class="brand" style="color:#8cce69">ПриватБанк · Ігрове відділення</div><h2>${o.name}</h2><p class="small">Игровая банковская система Moderton: наличные, счёт, банкоматы, карты Visa и MasterCard. Реальные данные не требуются.</p><p id="bankInfo"></p><div id="bankCards" class="phoneCardList"></div><div class="bankCardInline"><button id="issueVisa">Оформить Visa</button><button id="issueMaster">Оформить MasterCard</button></div><div id="bankOptions"></div><button id="bankLoans">Кредиты и ипотека</button><button id="back">Выйти</button>`);function refresh(){ $('bankInfo').innerHTML='Наличные: <b>₴ '+Math.floor(cash)+'</b> · Счёт: <b>₴ '+Math.floor(bankBalance)+'</b>';const cards=$('bankCards');cards.innerHTML=bankCards.length?bankCards.map(c=>bankCardHtml(c,false)).join(''):'<p class="small">У вас пока нет игровых банковских карт. Оформите Visa или MasterCard ниже.</p>';const list=$('bankOptions');list.replaceChildren();for(const deposit of [true,false])for(const amount of [50,100,500,1000]){const b=document.createElement('button');b.textContent=(deposit?'Пополнить счёт':'Снять наличные')+' · ₴ '+amount;b.disabled=deposit?cash<amount:bankBalance<amount;b.onclick=()=>{if(bankTransfer(amount,deposit)){notify('Игровая операция выполнена');refresh();}};list.appendChild(b);}const info=document.createElement('div');info.className='bankCardInline';info.innerHTML='<span class="bankChip">Принимаются: VISA</span><span class="bankChip">Принимаются: MasterCard</span><span class="bankChip">Уличные банкоматы доступны по всему городу</span>';list.appendChild(info);$('issueVisa').disabled=bankCards.some(c=>c.type==='visa');$('issueMaster').disabled=bankCards.some(c=>c.type==='mastercard');$('issueVisa').onclick=()=>{if(issueBankCard('visa')){notify('Оформлена карта Visa');refresh();}};$('issueMaster').onclick=()=>{if(issueBankCard('mastercard')){notify('Оформлена карта MasterCard');refresh();}};}$('bankLoans').onclick=()=>cityLife?.open('money');$('back').onclick=hidePanel;refresh();}
let marketStock={},marketBag={},marketCart={},marketReceipt=null,marketStockDay=0;
function marketSnapshot(){
 return {stock:marketStock,bag:marketBag,cart:marketCart,receipt:marketReceipt,stockDay:marketStockDay};
}
function restoreMarket(old){
 old=old&&typeof old==='object'?old:{};
 const count=(v,cap,fallback=0)=>Number.isFinite(v)?Math.floor(clamp(v,0,cap)):fallback;
 marketStock=Object.fromEntries(auroraGoods.map(g=>[g.id,count(old.stock?.[g.id],g.capacity,g.capacity)]));
 marketBag=Object.fromEntries(auroraGoods.map(g=>[g.id,count(old.bag?.[g.id],999)]));
 marketCart=Object.fromEntries(auroraGoods.map(g=>[g.id,count(old.cart?.[g.id],g.capacity)]));
 marketStockDay=count(old.stockDay,day,day);
 marketReceipt=old.receipt?.lines?{
  day:count(old.receipt.day,day,day),minutes:count(old.receipt.minutes,1439),
  lines:auroraGoods.flatMap(g=>{const quantity=count(old.receipt.lines[g.id],g.capacity);return quantity?[{id:g.id,quantity}]:[];})
 }:null;
 restockMarket();
}
function restockMarket(){
 if(marketStockDay===day)return;
 for(const g of auroraGoods)marketStock[g.id]=g.capacity;
 marketStockDay=day;
}
function marketCartLines(){return auroraGoods.filter(g=>marketCart[g.id]>0);}
function payMarketCart(point){
 const lines=marketCartLines();
 if(point?.building!==auroraMarket||buildingAt(player)!==auroraMarket||player.floor!==point.f||dist(player,point)>=2||!publicHours(auroraMarket))
  return {error:'Касса недоступна.'};
 if(!auroraCashier(point))return {error:'На этой кассе нет кассира. Корзина сохранена.'};
 if(!lines.length)return {error:'Корзина пуста.'};
 const total=lines.reduce((sum,g)=>sum+g.price*marketCart[g.id],0);
 const unavailable=lines.find(g=>marketCart[g.id]>marketStock[g.id]||marketBag[g.id]+marketCart[g.id]>999);
 if(unavailable)return {error:'Нельзя оформить этот остаток. Уменьши количество: '+unavailable.label+'.'};
 if(cash<total)return {error:'На оплату не хватает ₴ '+Math.ceil(total-cash)+'.'};
 const quantities={};
 for(const g of lines){
  const quantity=marketCart[g.id];marketStock[g.id]-=quantity;marketBag[g.id]+=quantity;
  quantities[g.id]=quantity;marketCart[g.id]=0;
 }
 cash-=total;cityLife?.money(-total,"Покупки в Авроре");
 marketReceipt={day,minutes:Math.floor(minutes),lines:Object.entries(quantities).map(([id,quantity])=>({id,quantity}))};
 save();cityAudio?.event("register",null,"ui",.9);return {total};
}
function marketSaveData(){
 const {receipt,...data}=marketSnapshot();
 return {...data,receipt:receipt?{day:receipt.day,minutes:receipt.minutes,lines:Object.fromEntries(receipt.lines.map(({id,quantity})=>[id,quantity]))}:null};
}
function useMarketItem(g){
 if(!marketBag[g.id]||!(g.food||g.hygiene||g.mood))return;
 marketBag[g.id]--;
 for(const key of ['food','hygiene','mood'])if(g[key])stats[key]=clamp(stats[key]+g[key],0,100);
 save();cityAudio?.action(g.food?'Съесть':g.hygiene?'Гигиена':'Использовать');notify('Использовано · '+g.label);
}
function marketBagMarkup(){
 const goods=auroraGoods.filter(g=>marketBag[g.id]>0);
 return goods.length?goods.map(g=>`<div class="market-line"><span>${g.label} × ${marketBag[g.id]}</span>${g.food||g.hygiene||g.mood?`<button data-use="${g.id}">Использовать</button>`:''}</div>`).join(''):'<p class="market-muted">В сумке пока ничего нет.</p>';
}
function marketPanel(point){
 const checkout=point.shopRole==='checkout';
 let current=checkout?'cart':point.department||auroraDepartments[0].id,message='';
 const panes=[
  ...(!checkout?auroraDepartments.map(d=>({id:d.id,label:d.name})):[]),
  {id:'cart',label:'Корзина'},{id:'bag',label:'Покупки'},{id:'receipt',label:'Чек'}
 ];
 function render(){
  const dept=auroraDepartments.find(d=>d.id===current),lines=marketCartLines();
  const pieces=lines.reduce((s,g)=>s+marketCart[g.id],0),total=lines.reduce((s,g)=>s+marketCart[g.id]*g.price,0);
  const staffed=checkout&&auroraCashier(point);
  const other=checkout&&!staffed?auroraMarket.floors[0].objects.find(o=>o!==point&&auroraCashier(o)):null;
  const checkoutStatus=checkout?staffed?'Кассир на месте':other?'Кассир работает у стойки «'+other.name+'»':'Сейчас на кассах нет кассиров. Корзина сохранена.':'';
  let content='';
  if(dept){
   content=`<div class="market-products">${auroraGoodsByDept.get(dept.id).map(g=>`
    <article class="market-product" style="--aisle:#${dept.color}">
     <span>${dept.name}</span><strong>${g.label}</strong>
     <div class="market-line"><b>₴ ${g.price}</b><small>${marketStock[g.id]?'В наличии · '+marketStock[g.id]:'Распродано'}</small></div>
     <button data-add="${g.id}" ${(marketCart[g.id]||0)>=marketStock[g.id]?'disabled':''}>В корзину${marketCart[g.id]?' · '+marketCart[g.id]:''}</button>
    </article>`).join('')}</div>`;
  }else if(current==='cart'){
   content=lines.length?lines.map(g=>`<div class="market-line"><span>${g.label}<small>₴ ${g.price} за шт.</small></span><div class="market-qty"><button data-remove="${g.id}" aria-label="Убрать ${g.label}">−</button><b>${marketCart[g.id]}</b><button data-add="${g.id}" aria-label="Добавить ${g.label}" ${marketCart[g.id]>=marketStock[g.id]?'disabled':''}>+</button></div></div>`).join(''):'<p class="market-muted">Корзина пуста. Добавь товары у стеллажа.</p>';
   if(lines.length)content+=`<div class="market-total"><strong>Итого ₴ ${total}</strong>${checkout?`<button data-pay ${staffed?'':'disabled'}>Оплатить</button>`:'<small>Оплата у кассы, где работает кассир.</small>'}</div>`;
  }else if(current==='bag')content=marketBagMarkup();
  else if(marketReceipt){
   const sum=marketReceipt.lines.reduce((s,row)=>s+auroraGoodsById.get(row.id).price*row.quantity,0);
   content=`<div class="market-receipt"><small>День ${marketReceipt.day} · ${fmtNpcTime(marketReceipt.minutes)}</small>${marketReceipt.lines.map(row=>`<div class="market-line"><span>${auroraGoodsById.get(row.id).label} × ${row.quantity}</span><b>₴ ${auroraGoodsById.get(row.id).price*row.quantity}</b></div>`).join('')}<div class="market-total">Оплачено <strong>₴ ${sum}</strong></div></div>`;
  }else content='<p class="market-muted">Здесь появится чек после оплаты.</p>';
  if(checkout)$('marketCheckoutStatus').textContent=checkoutStatus;
  $('marketContent').innerHTML=`<div class="market-tabs" aria-label="Отделы и покупки">${panes.map(p=>`<button data-tab="${p.id}" aria-pressed="${p.id===current}">${p.label}${p.id==='cart'&&pieces?' · '+pieces:''}</button>`).join('')}</div>
   <div class="market-body"><div class="market-line market-heading"><strong>${dept?.name||panes.find(p=>p.id===current)?.label}</strong><small>Баланс · ₴ ${Math.floor(cash)}</small></div>${content}
   <div class="market-status" role="status">${message}</div><button data-back>Вернуться в зал</button></div>`;
 }
 panel(`<section class="market-panel"><header><div>МУЛЬТИМАРКЕТ</div><h2>Аврора</h2><p>${checkout?point.name:'Товары по отделам'}</p></header>${checkout?'<p class="market-checkout-status" id="marketCheckoutStatus" role="status"></p>':''}<div id="marketContent"></div></section>`);
 $('marketContent').onclick=e=>{
  const button=e.target.closest('button');if(!button||button.disabled)return;
  const {tab,add,remove,use,back,pay}=button.dataset;
  if(back!==undefined){hidePanel();return;}
  message='';
  if(tab)current=tab;
  if(add&&auroraGoodsById.has(add)&&marketCart[add]<marketStock[add]){marketCart[add]++;save();}
  if(remove&&marketCart[remove]>0){marketCart[remove]--;save();}
  if(use&&auroraGoodsById.has(use))useMarketItem(auroraGoodsById.get(use));
  if(pay!==undefined){
   const result=payMarketCart(point);
   if(result.error)message=result.error;
   else{current='receipt';message='Покупки в сумке.';}
  }
  render();
  const focus=$('marketContent').querySelector(tab?`[data-tab="${tab}"]`:add?`[data-add="${add}"]`:remove?`[data-remove="${remove}"]`:'[data-back]');
  focus?.focus({preventScroll:true});
 };
 render();
}

function objectPanel(o,normalActions=false){if(o.name==='Кровать'&&!nearbyBed(o,o.building,o.f)){notify('Подойдите к кровати в спальне');return;}if(!normalActions&&cityLife?.careerObject(o))return;if(o.churchInfo){churchProgramPanel();return;}if(o.organ){if(churchPriest?.task?.mode==='churchOrgan'&&churchPriest.arrived&&!churchPriest.path.length&&churchPeriod(minutes)==='concert'){churchProgramPanel();return;}modertonOrganPanel(o);return;}if(!o.outdoorATM&&o.building.business&&!publicHours(o.building)){notify('Закрыто · '+businessHours(o.building));return;}if(o.building.aurora&&['browse','checkout'].includes(o.shopRole)){marketPanel(o);return;}if(o.bankService){bankPanel(o);return;}if(o.building.kiosk){shopPanel(o.building);return;}panel(`<div class="brand">${o.building.name} · ЭТАЖ ${o.f+1}</div><h2>${o.name}</h2><p>${o.description}</p><div id="options"></div><button id="back">Назад</button>`);for(let a of o.actions){let btn=document.createElement('button');btn.textContent=a[0]+(a[1]>0?` · ₴ ${a[1]}`:'');btn.onclick=()=>doAction(a,{type:a[1]<0?'work':'object',building:o.building});$('options').appendChild(btn)}$('back').onclick=hidePanel}
function interact(){if(paused)return;if(activeTalk){closeCitizenTalk();return;}let t=target();if(!t){notify('Подойдите ближе к двери, предмету или жителю');return;}if(t.kind==='door'){toggleDoor(t.obj);return;}if(t.kind==='object')objectPanel(t.obj);else if(t.kind==='stairs')notify('Идите по лестнице — этаж сменится автоматически');else if(t.kind==='lift')liftPanel(t.obj);else if(t.kind==='place')locationPanel(t.obj);else openCitizenChat(t.obj)}
const statNames={food:'Сытость',energy:'Энергия',mood:'Настроение',hygiene:'Гигиена'};
const needIcons={
 food:'M3 4v5a3 3 0 0 0 6 0V4M6 4v17M16 4v9h4V4m0 9v8',
 energy:'M13 2 4 14h7l-1 8 10-12h-7l1-8',
 mood:'M12 21s-9-5.4-9-11a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 5.6-9 11-9 11Z',
 hygiene:'M12 3c3 4 7 8 7 12a7 7 0 0 1-14 0c0-4 4-8 7-12Z'
};
$('stats').innerHTML=Object.entries(statNames).map(([k,v])=>`<div class="hudNeed" role="group" aria-label="${v}" title="${v}"><div class="stat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${needIcons[k]}"/></svg><span>${v}</span><b id="v${k}"></b></div><div class="bar"><i id="b${k}"></i></div></div>`).join('');
const map=$('map').getContext('2d'),mapColors={home:'#79e7bc',work:'#7bb7ff',cafe:'#f1af6c',shop:'#f6d283',park:'#73ba78',gym:'#d88ad4',library:'#abb5e8',residence:'#87939d'};const escapeChat=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));let chatExpanded=true;let chatSignature='';$('chatToggle').onclick=()=>{chatExpanded=!chatExpanded;$('chatToggle').textContent=chatExpanded?'Чат рядом ▾':'Чат рядом ▸';$('chatToggle').setAttribute('aria-expanded',String(chatExpanded));$('chatLog').style.display=chatExpanded?'block':'none';};
const bubbleNodes=new Map();let speechVisible=[];
function speechPoint(m,n){if(fallback){const rect=cv.getBoundingClientRect(),scale=Math.min(rect.width,rect.height)/(buildingAt(player)?15:55),a=Math.PI-player.yaw,dx=n.x-player.x,dz=n.z-player.z;return [rect.left+rect.width/2+(dx*Math.cos(a)-dz*Math.sin(a))*scale,rect.top+rect.height/2+(dx*Math.sin(a)+dz*Math.cos(a))*scale-8];}const sit=n.pose?.sit||0,H=n.appearance?.height||1;return project(m,n.pose?.rx??n.x,actorGround(n)+1.84*H+.16-(.88*H-.51)*sit,n.pose?.rz??n.z);}
function positionSpeech(m){
 const visible=[];
 for(const n of speechVisible){
  const el=bubbleNodes.get(n.id);
  if(!el)continue;
  const p=speechPoint(m,n);
  const hidden=!p||p[0]<-10||p[0]>innerWidth+10||p[1]<-10||p[1]>innerHeight+10;
  if(el.hidden!==hidden)el.hidden=hidden;
  if(!hidden)visible.push({el,p});
 }
 // Measure all bubbles before moving any of them, avoiding a layout per bubble.
 for(const entry of visible){
  entry.w=entry.el.offsetWidth;
  entry.h=entry.el.offsetHeight;
 }
 const used=[];
 for(const {el,p,w,h} of visible){
  const x=clamp(p[0],w/2+5,innerWidth-w/2-5);let y=p[1]-4;
  for(let i=0;i<4;i++){
   const hit=used.find(r=>Math.abs(r.x-x)<(r.w+w)/2+4&&Math.abs(r.y-y)<Math.max(r.h,h)+5);
   if(!hit)break;
   y=hit.y-hit.h-6;
  }
  if(y-h<6){y=p[1]+h+10;if(y>innerHeight-5){el.hidden=true;continue;}}
  el.style.left=x+'px';el.style.top=y+'px';
  el.style.setProperty('--tail',clamp(50+(p[0]-x)/Math.max(w,1)*100,8,92)+'%');
  used.push({x,y,w,h});
 }
}
function renderSpeech(m){const b=buildingAt(player),f=player.floor||0;const nearLines=speechLog.filter(v=>speechClock-v.time<11&&v.f===f&&v.b===b&&dist(v,player)<13&&(v.n.name==='Вы'||speechClear({...v,floor:v.f},player))).slice(-3);const html=nearLines.map(v=>`<div class="chatLine"><b>${escapeChat(v.n.name)}:</b> ${escapeChat(v.text)}</div>`).join('');if(html!==chatSignature){$('chatLog').innerHTML=html;chatSignature=html;}$('streetChat').style.display=nearLines.length&&!paused?'block':'none';speechVisible=paused?[]:npcs.filter(n=>n.speech&&n.speech.until>speechClock&&!n.liftRide&&!n.lying&&n.floor===f&&buildingAt(n)===b&&dist(n,player)<(mobile?17:23)).sort((a,b)=>(a===activeTalk?.n?-1:b===activeTalk?.n?1:dist(a,player)-dist(b,player))).filter(n=>speechPoint(m,n)&&speechClear(n,player)).slice(0,mobile?5:8);const ids=new Set(speechVisible.map(n=>n.id));for(const [id,el] of bubbleNodes)if(!ids.has(id)){el.remove();bubbleNodes.delete(id);}for(const n of speechVisible){let el=bubbleNodes.get(n.id);if(!el){el=document.createElement('div');el.className='speechBubble';el.innerHTML='<b></b><span></span>';$('speechLayer').appendChild(el);bubbleNodes.set(n.id,el);}if(el.dataset.text!==n.speech.text){el.querySelector('b').textContent=n.name;el.querySelector('span').textContent=n.speech.text;el.dataset.text=n.speech.text;}}positionSpeech(m);}let streetMarkSerial=0;const streetMarks=[],streetAnimationAudit={seated:0,trash:0,spit:0};function addStreetMark(x,z){if(buildingAt({x,z})||!Number.isFinite(x+z))return;streetMarks.push({id:++streetMarkSerial,x,z,y:groundHeight(x,z)+.012,born:speechClock,life:110});if(streetMarks.length>40)streetMarks.shift();}
function streetActionMesh(planes){const out=[];
 for(const n of npcs){
  const a=n.streetGesture;
  if(a?.kind!=='spit'||a.t<1.07||a.t>=1.38||dist(n,player)>12)continue;
  const t=clamp((a.t-1.07)/.31,0,1),end=a.mark,H=n.appearance.height;
  const x=n.x+(end.x-n.x)*(.08+.92*t),z=n.z+(end.z-n.z)*(.08+.92*t);
  const y=groundHeight(end.x,end.z)+(actorGround(n)+1.51*H-groundHeight(end.x,end.z))*(1-t*t);
  box(x,y,z,.014,.018,.014,rgb('98a099'),0,out);
 }
for(const v of streetMarks){const age=speechClock-v.born;if(age>v.life||dist(v,player)>22||!inFrustum({a:[v.x-.2,v.y-.1,v.z-.2],b:[v.x+.2,v.y+.1,v.z+.2]},planes))continue;const radius=.095*(1-.2*age/v.life),col=rgb('888f87');for(let k=0;k<10;k++){const a=k*Math.PI/5,b=(k+1)*Math.PI/5,pt=(a,k)=>[v.x+Math.cos(a)*radius*(.8+.2*Math.sin(k*4+v.id)),v.y,v.z+Math.sin(a)*radius*.57];tri([v.x,v.y,v.z],pt(b,k+1),pt(a,k),[0,1,0],col,0,out);}}for(const n of npcs){if(n.task?.mode!=='trash'||!n.arrived||n.path.length||dist(n,player)>18||n.activity>2.12||!inFrustum({a:[n.x-2,actorGround(n)-.5,n.z-2],b:[n.x+2,actorGround(n)+3,n.z+2]},planes))continue;const t=n.activity,b=n.task.point.bin;if(!b)continue;const H=n.appearance.height,angle=n.angle;let x,y,z;const end={x:n.x+Math.sin(angle)*.38+Math.cos(angle)*.12,z:n.z+Math.cos(angle)*.38-Math.sin(angle)*.12,y:actorGround(n)+1.03*H};if(t<1.65){const bones=actorBones(n,n.pose),i=12*12;x=bones[i+3];y=bones[i+7]-.026;z=bones[i+11];}else{const u=clamp((t-1.65)/.47,0,1);x=end.x+(b.x-end.x)*u;z=end.z+(b.z-end.z)*u;y=end.y+(groundHeight(b.x,b.z)+b.h-end.y)*u+.15*Math.sin(Math.PI*u);}box(x,y,z,.085,.105,.06,rgb('e0d3b6'),0,out,t*3);box(x,y+.012,z,.086,.03,.062,rgb('a6b28a'),0,out,t*3);}return out;}
// Share one depth-tested draw call for nearby moving street details and carried objects.
const streetPalette={bird:rgb('394554'),wing:rgb('777e85'),rain:rgb('a2bdc6'),leaf:rgb('b78043'),leafGold:rgb('d1a254'),ink:rgb('344346')};
const cityMod=(x,n)=>((x%n)+n)%n;
function streetParticles(visit,flat=false){
 const t=speechClock,range=fastMode?8:12,center=player;
 if(buildingAt(center))return;
 if(weather.rain>.015&&!underCanopy(center.x,center.z)){
  const count=Math.ceil(weather.rain*(fastMode?12:highMode?190:74));
  for(let i=0;i<count;i++){
   const y=cityMod(11-i*.773-t*8,11),x=center.x-range+cityMod(i*13.79-y*.16-center.x,2*range);
   const z=center.z-range+cityMod(i*8.171+i*i*.041-center.z,2*range);
   visit('rain',x,y+.24,z,i,t);
  }
 }
 const nearestRoad=roads.reduce((a,b)=>Math.abs(a-center.x)<Math.abs(b-center.x)?a:b);
 const curb=nearestRoad+(center.x>nearestRoad?1:-1)*5.7;
 if(Math.abs(curb-center.x)<24&&weather.rain<.4){
  for(let i=0;i<(fastMode?6:12);i++){const a=i*1.73+t*(.38+weather.wind*.7);
   const z=center.z-16+cityMod(i*7.372+t*(.11+weather.wind*.92)-center.z,32);
   if(onRoad(curb,z)||parkAt({x:curb,z}))continue;
   visit('leaf',curb+.45*Math.sin(a),paveY+.10+weather.wind*.45*(.5+.5*Math.sin(a*2)),z,i,t);}
 }
 if(minutes<335||minutes>1200||weather.rain>.45)return;
 for(let j=0;j<3;j++){
  const a=t*.039+j*2.035,bx=70*Math.sin(a),bz=48*Math.cos(a*1.3+j);
  if(Math.hypot(bx-center.x,bz-center.z)>(flat?36:115))continue;
  for(let k=0;k<(fastMode?4:7);k++){const wing=k%2?1:-1,rank=Math.ceil(k/2);
   visit('bird',bx-wing*rank*1.1,24+j*3+.45*Math.sin(a+k),bz-rank*1.25,k,t);}
 }
}
function renderCityDetails(planes){
 const mesh=streetProps,t=speechClock,up=[0,1,0];
 const face=(a,b,c,color)=>tri(a,b,c,up,color,0,mesh);
 if(dist(player,{x:flagX,z:flagZ})<125&&inFrustum({a:[flagX-1,paveY+3,flagZ-1],b:[flagX+3,paveY+6,flagZ+1]},planes)){
  for(let j=0;j<2;j++)for(let i=0;i<10;i++){
   const point=(k,row)=>{const u=k/10;return [flagX+1.36*u,paveY+4.94-.38*row-.09*u*(1-weather.wind),flagZ+u*(.10+.18*weather.wind)*Math.sin(u*7-t*(2+weather.wind*3))];};
   quad(point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),[0,0,1],j?rgb('f3d047'):rgb('2875c9'),0,mesh);
  }
 }
 for(const q of stopClocks){
  if(dist(player,q)>38||!inFrustum({a:[q.x-3,paveY,q.z-3],b:[q.x+3,paveY+4,q.z+3]},planes))continue;
  for(const [angle,len,v] of [[minutes*Math.PI/360,.10,.733],[minutes*Math.PI/30,.16,.742]]){
   const p=q.frame.p,du=Math.sin(angle),dy=Math.cos(angle),base=.92,h=2.38;
   const A=p(base-.014*dy,v,h+.014*du),B=p(base+.014*dy,v,h-.014*du),C=p(base+du*len,v,h+dy*len);
   face(A,B,C,streetPalette.ink);
  }
 }
 streetParticles((kind,x,y,z,i,t)=>{
  if(!boxInFrustum(planes,x-1,y-1,z-1,x+1,y+1,z+1))return;
  if(kind==='rain'){face([x,y,z],[x+.018,y,z+.012],[x-.055,y+.28,z],streetPalette.rain);return;}
  if(kind==='leaf'){const a=t*1.7+i;face([x-.085,y,z],[x+.085,y+.027*Math.cos(a),z+.06],[x,y+.07*Math.sin(a),z+.083],i%2?streetPalette.leaf:streetPalette.leafGold);return;}
  const flap=Math.sin(t*6+i*1.4)*.22;
  for(const side of [-1,1])face([x,y,z+.18],[x+side*.47,y+flap,z-.061],[x,y-.025,z-.19],side===1?streetPalette.wing:streetPalette.bird);
 });
 if(mesh.length){uploadDynamic(effectsBuffer,mesh);draw(effectsBuffer,mesh.length);}
}
function drawFlatCitizen(n){
 const look=n.appearance;
 if(!look.mapColors)look.mapColors=[look.shirt,look.skin,look.hair,look.shoe].map(color=>'rgb('+color.map(c=>Math.round(c*255)).join(',')+')');
 const [shirt,skin,hair,shoe]=look.mapColors;
 const dot=(x,z,w,h,color)=>{ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,z,w,h,0,0,Math.PI*2);ctx.fill();};
 const phase=n.path.length&&!n.seated?Math.sin(n.phase)*.11:0;
 ctx.save();ctx.translate(n.seated?.x??n.x,n.seated?.z??n.z);ctx.rotate(-(n.seated?.yaw??n.angle));
 dot(-.13,phase+.05,.09,.15,shoe);dot(.13,.05-phase,.09,.15,shoe);dot(0,0,.32,.18,shirt);
 dot(-.26,-phase,.072,.075,skin);
 const wave=n.waveUntil>speechClock;
 dot(wave?.38:.26,wave?.16+.10*Math.sin(speechClock*12):phase,.072,.075,skin);
 dot(0,.045,.16,.17,skin);dot(0,-.02,.157,.13,hair);
 ctx.restore();
}

function flatStreetDetails(){
 for(const p of decorAudit.placements){
  if(!['news','racks','bicycles','plates','bollards','chalk'].includes(p.kind)||dist(p,player)>42)continue;
  ctx.fillStyle=({news:'#bf6246',racks:'#708586',bicycles:'#d2a258',plates:'#465e5b',bollards:'#546464',chalk:'#ead5a5'})[p.kind];
  ctx.fillRect(p.x-p.w,p.z-p.d,p.w*2,p.d*2);
 }
 if(weather.wet>.02){ctx.fillStyle='rgba(115,151,165,'+weather.wet*.55+')';for(const r of roads){for(let j=-80;j<=80;j+=12){ctx.beginPath();ctx.ellipse(r+3.8,j,.55,1.4,.12,0,Math.PI*2);ctx.fill();}}}
 streetParticles((kind,x,y,z,i,t)=>{ctx.fillStyle=kind==='bird'?'#38454c':kind==='rain'?'#adc6d3':'#cea061';
  if(kind==='rain')ctx.fillRect(x,z,.045,.29);else {ctx.beginPath();ctx.ellipse(x,z,kind==='bird'?.29:.11,kind==='bird'?.11:.065,Math.sin(t+i),0,Math.PI*2);ctx.fill();}},true);
}

function renderStreetActions(planes){const out=streetActionMesh(planes);if(!out.length)return;uploadDynamic(effectsBuffer,out);draw(effectsBuffer,out.length);}
let hudQuestMarkup=null,hudLabelMarkup=null;
function setHudText(id,text){const el=$(id);if(el.textContent!==text)el.textContent=text;}
function updateUI(m){renderSpeech(m);setHudText('weatherGlyph',weather.icon);setHudText('weatherWord',weather.name+' ›');if($('weatherBtn').title!==weather.name)$('weatherBtn').title=weather.name;let bld=buildingAt(player),level=bld?bld.floors[player.floor||0]:null,room=level?.rooms.find(r=>Math.abs(player.x-r.x)<r.w&&Math.abs(player.z-r.z)<r.d);let locationText=bld?`${bld.name} · этаж ${player.floor+1} · ${room?`${room.apartment?"кв. "+room.apartment+" · ":""}${room.name}`:((bld.type==='home'||bld.type==='residence')&&Math.abs(player.x-bld.x)>1.325?`Квартира №${(player.floor||0)*2+(player.x<bld.x?1:2)} · прихожая`:"Коридор")}`:(parkAt(player)?.name||(player.x>95&&player.z>=-40&&player.z<=-5?"Площадь міської ради":"Улица · Джонсон, штат Модертон"));if(bld?.privateHouse){locationText=bld.name+' · '+(room?.name||'Прихожая')+' · интерьер '+bld.interiorRevision+' · '+bld.interiorStyle;}else if(bld&&(bld.type==='home'||bld.type==='residence')&&(room?.apartment||Math.abs(player.x-bld.x)>1.37)){
 const unit=housingUnitAt(bld,player.floor||0,player.x,player.z);
 locationText+=unit?(cityLife?.housingAccess(unit,player)?' · МОЯ КВАРТИРА':' · СВОБОДНАЯ КВАРТИРА'):' · КВАРТИРА ЖИТЕЛЕЙ';
 }if(bld?.business)locationText+=' · '+(publicHours(bld)?'Открыто':bld.business.phase==='closing'?'Закрывается':'Закрыто')+' '+businessHours(bld);setHudText('where',locationText);let hour=Math.floor(minutes/60),min=Math.floor(minutes%60);setHudText('clock',String(hour).padStart(2,'0')+':'+String(min).padStart(2,'0'));setHudText('date',`День ${day} · ${hour<6?'ночь':hour<12?'утро':hour<18?'день':hour<22?'вечер':'ночь'}`);setHudText('money','₴ '+Math.round(cash));for(let k in stats){setHudText('v'+k,Math.round(stats[k])+'%');$('b'+k).style.width=stats[k]+'%';$('b'+k).style.background=stats[k]<25?'#e88b78':'#80d6c3'}const questMarkup=`<b>Работа и задания</b><br>Смен и подработок: ${worked}<br>Знакомых: ${met}<br>Репутация: ${cityLife?.snapshot().career.rep??0}<br>Цели в телефоне · J<br><br>Жители: ${npcs.length}<br>Здания: ${visited.size}/${buildings.length}<br><span style="color:#a9bacb">${bld?"E — дверь, предмет или переход":(parkAt(player)?"E — отдых и занятия":"E — открыть / закрыть дверь")}</span>`;if(questMarkup!==hudQuestMarkup){$('quest').innerHTML=questMarkup;hudQuestMarkup=questMarkup;}near=target();$('prompt').style.display=near&&!paused?'block':'none';if(activeTalk)$('prompt').style.display='none';if(near)$('prompt').textContent=near.kind==='npc'?`Поговорить · ${near.obj.name}${mobile?'':' · E'}`:near.kind==='door'?`${near.obj.entry&&near.obj.building.business&&!publicHours(near.obj.building)&&buildingAt(player)!==near.obj.building?'Закрыто · '+businessHours(near.obj.building):near.obj.target?'Закрыть':'Открыть'} · ${near.obj.name}${mobile?'':' · E'}`:(near.obj.name==='Кровать'?'Поспать / отдохнуть':near.obj.name)+(mobile?'':' · E / Действие');if(performance.now()>toastUntil)$('toast').style.opacity=0;updateGuidanceHUD();drawMiniNavigation(bld,level);$('jump').setAttribute('aria-disabled',String(!!jumpOrigin||!!player.stairActive));let labels=[];if(level)for(const o of level.objects){if(dist(o,player)>4)continue;let point=project(m,o.x,base+level.f*floorH+1.25,o.z);if(point&&visiblePoint(o,player))labels.push(`<div class="name" style="left:${point[0]}px;top:${point[1]}px;color:#a7f3db">${o.name}</div>`)}for(let p of places){if(bld||dist(p,player)>(mobile?15:22))continue;let point=project(m,p.x,3.4,p.z);if(point&&visiblePoint(p,player))labels.push(`<div class="name" style="left:${point[0]}px;top:${point[1]}px;color:${mapColors[p.type]}">${p.name}</div>`)}if(!bld&&parkAt(player))for(const q of parkSpots){if(dist(q,player)>5||!visiblePoint(q,player))continue;const pt=project(m,q.x,groundHeight(q.x,q.z)+1.05,q.z);if(pt)labels.push(`<div class="name" style="left:${pt[0]}px;top:${pt[1]}px;color:#a7f3db">${q.name}</div>`);}const nameSpots=[],nearbyNames=[];for(const n of npcs.concat(trafficVisitors)){if((n.speech&&n.speech.until>speechClock)||n.liftRide||n.floor!==player.floor)continue;const distance=dist(n,player);if(distance<=(mobile?9:15)&&buildingAt(n)===bld)nearbyNames.push({n,distance});}nearbyNames.sort((a,b)=>a.distance-b.distance);for(const {n} of nearbyNames){let point=project(m,n.pose?.rx??n.x,actorGround(n)+(n.appearance?.height||1)*1.79+.12-(n.pose?.sit||0)*.40,n.pose?.rz??n.z);if(point&&visiblePoint(n,player)&&!nameSpots.some(p=>Math.abs(p[0]-point[0])<125&&Math.abs(p[1]-point[1])<22)){nameSpots.push(point);labels.push(`<div class="name" style="left:${point[0]}px;top:${point[1]}px">${n.name} · ${n.state}</div>`)}}const labelMarkup=fallback?'':labels.slice(0,mobile?5:16).join('')+(cityLife?.marker(m,bld)||'')+(cityLife?.careerMarker(m)||'');if(labelMarkup!==hudLabelMarkup){$('labels').innerHTML=labelMarkup;hudLabelMarkup=labelMarkup;}}
let last=performance.now(),ui=0,saveT=0,bob=0,trafficCpuMs=0,actorCpuMs=0,shadowCpuMs=0,worldCpuMs=0,mirrorCpuMs=0;function fallbackRender(sun){const w=cv.width,h=cv.height,current=buildingAt(player),scale=Math.min(w,h)/(current?15:55);ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#263f36';ctx.fillRect(0,0,w,h);ctx.save();ctx.translate(w/2,h/2);ctx.scale(scale,scale);ctx.rotate(Math.PI-player.yaw);ctx.translate(-player.x,-player.z);ctx.fillStyle='#777f7c';for(const r of roadSegments)ctx.fillRect(r.x-r.w/2,r.z-r.d/2,r.w,r.d);ctx.fillStyle='#a3aaa0';for(const r of civicPaveRects)ctx.fillRect(r.x-r.w/2,r.z-r.d/2,r.w,r.d);ctx.fillRect(95,50,70,35);ctx.fillRect(95,37,70,3);ctx.fillRect(95,8,35,22);ctx.fillRect(95,-79,35,26);ctx.fillStyle='#e0e1dc';for(const r of crossingRecords)ctx.fillRect(r.x-r.w/2,r.z-r.d/2,r.w,r.d);ctx.fillStyle='#a3aaa0';for(let i=0;i<4;i++)for(let j=0;j<4;j++)ctx.fillRect(roads[i]+5,roads[j]+5,35,35);for(let p of parks){ctx.fillStyle='#587b54';ctx.fillRect(p.x-14.5,p.z-14.5,29,29);ctx.fillStyle='#bdb9ad';for(const r of p.paths)ctx.fillRect(r.x-r.w/2,r.z-r.d/2,r.w,r.d);for(const r of p.features){ctx.fillStyle=r.color;ctx.fillRect(r.x-r.w/2,r.z-r.d/2,r.w,r.d);}for(const q of p.spots){ctx.fillStyle='#a6efcf';ctx.beginPath();ctx.arc(q.x,q.z,.16,0,Math.PI*2);ctx.fill();}}for(let b of buildings){if(dist(b,player)>70)continue;let level=b.floors[b===current?(player.floor||0):0];ctx.fillStyle='#b4b2a7';ctx.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);for(let o of level.shapes){ctx.fillStyle=o.color;ctx.fillRect(o.x-o.w,o.z-o.d,o.w*2,o.d*2)}for(const d of level.doors){ctx.fillStyle=d.target?"#7bd6ad":"#936441";for(const o of doorLeaves(d))ctx.fillRect(o.x-o.w,o.z-o.d,o.w*2,o.d*2);}if(b===current)for(let o of level.objects){ctx.fillStyle='#8ce6c6';ctx.beginPath();ctx.arc(o.x,o.z,.19,0,Math.PI*2);ctx.fill();}}for(const t of treeRecords){ctx.fillStyle='#365e35';ctx.beginPath();ctx.arc(t.x,t.z,t.R*.72,0,Math.PI*2);ctx.fill();ctx.fillStyle='#65904e';ctx.beginPath();ctx.arc(t.x-.22,t.z-.25,t.R*.48,0,Math.PI*2);ctx.fill();}for(let p of places){ctx.fillStyle=mapColors[p.type];ctx.beginPath();ctx.arc(p.x,p.z,.7,0,Math.PI*2);ctx.fill()}if(!current)for(const v of streetMarks){if(speechClock-v.born<v.life){ctx.fillStyle='#888f87';ctx.beginPath();ctx.ellipse(v.x,v.z,.10,.06,0,0,Math.PI*2);ctx.fill();}}for(let n of npcs.concat(trafficVisitors)){if(n.liftRide||n.floor!==player.floor||buildingAt(n)!==current)continue;drawFlatCitizen(n)}for(const c of cars){const p=carPosition(c);ctx.save();ctx.translate(p.x,p.z);ctx.rotate(-p.yaw);ctx.fillStyle='#495f73';ctx.fillRect(-.9,-2.1,1.8,4.2);ctx.restore();}for(const h of trafficHeads){const state=signalHeadState(h);ctx.fillStyle=state==='green'?'#54df78':state==='yellow'?'#eabe31':state==='off'?'#384446':'#dc403f';ctx.fillRect(h.x-.15,h.z-.15,.3,.3);}if(!current){flatStreetDetails();cityLife?.flatLitter();}ctx.restore();ctx.fillStyle=`rgba(9,19,39,${(1-sun)*.55})`;ctx.fillRect(0,0,w,h);ctx.fillStyle='#fff';ctx.beginPath();ctx.moveTo(w/2,h/2-12-jumpHeight*18);ctx.lineTo(w/2-7,h/2+8-jumpHeight*18);ctx.lineTo(w/2+7,h/2+8-jumpHeight*18);ctx.fill();ctx.fillStyle='#fff';ctx.font='12px system-ui';}let frameErrors=0,frameStopped=false,contextLost=false;
function frame(now){
 if(frameStopped||contextLost)return;
 requestAnimationFrame(frame);
 try{
  if(!runFrame(now))return;
  lastRender=now;frameErrors=0;
  window.modertonBoot?.ready();
 }catch(error){
  if(realGL?.isContextLost())return;
  console.error('Moderton Life frame',error);
  if(++frameErrors<3){
   if(realGL){
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.useProgram(prog);
    gl.viewport(0,0,cv.width,cv.height);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.activeTexture(gl.TEXTURE0);
    lastLightBuilding=undefined;lastLightPower=-1;
   }
   return;
  }
  frameStopped=true;paused=true;clearPlayerInput();
  if(lastRender)showGraphicsRecovery(save(),'Игровой кадр не удалось восстановить');
  else window.modertonBoot?.fail('Первый игровой кадр не удалось отрисовать. Перезапустите игру.');
 }
}
function runFrame(now){
 if(document.hidden){last=now;return;}
 if(paused&&lastRender&&now-lastRender<200){last=now;return;}
 residentFrame++;const dt=clamp((now-last)/1000,0,.10);last=now;
if(!paused){if(!measureStart)measureStart=now;frameCount++;if(now-measureStart>=2000){fpsValue=Math.round(frameCount*1000/(now-measureStart));$('fps').textContent=`${fpsValue} FPS · ${cv.width}×${cv.height}${fallback?' · 2D':''}`;$('fps').title=`${fallback?'2D fallback':'WebGL'} · ${gpuAudit.drawCalls} draw calls · ${Math.round(gpuAudit.bytesSaved/1048576)} MB mesh savings · ${simulationMs.toFixed(1)} ms AI`;gpuAudit.drawCalls=0;gpuAudit.submittedVertices=0;
$('fps').title=`ИИ: ${simulationRate()} Гц · ${simulationMs.toFixed(1)} мс/тик · Транспорт: ${trafficCpuMs.toFixed(1)} мс/кадр · Люди: ${actorCpuMs.toFixed(1)} · Тени: ${shadowCpuMs.toFixed(1)} · Мир: ${worldCpuMs.toFixed(1)} · Отражения: ${mirrorCpuMs.toFixed(1)} мс · ${qualityLabel()} · Треугольники: ${renderStats.triangles} · Комнаты: ${renderStats.roomsDrawn||0} видимых / ${renderStats.roomsCulled||0} скрытых · Пропущено: ${renderStats.roomTrianglesSkipped||0} треуг. · Интерьеры в GPU: ${privateInteriorCache.size} (${(privateInteriorAudit.bytes/1048576).toFixed(1)} МБ) · Магазины: ${retailRenderAudit.fullDraws} полных / ${retailRenderAudit.shellDraws} фасадов · скрыто ${retailRenderAudit.hiddenTriangles|0} треуг. · кэш магазинов ${(retailRenderAudit.bytes/1048576).toFixed(1)} МБ`;
measureStart=now;frameCount=0;}}else{measureStart=0;frameCount=0;}
if(!paused){let x=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0)+joy.x,z=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0)-joy.y,len=Math.hypot(x,z);if(len>.08){let sprint=wantsToRun()&&stats.energy>10,speed=buildingAt(player)?(sprint?3.2:1.85):(sprint?5.7:2.7),scale=Math.min(1,len)/len;move(player,(Math.sin(player.yaw)*z-Math.cos(player.yaw)*x)*speed*dt*scale,(Math.cos(player.yaw)*z+Math.sin(player.yaw)*x)*speed*dt*scale);bob+=dt*(sprint?13:8);stats.energy=clamp(stats.energy-dt*(sprint?.12:.018),0,100);stats.hygiene=clamp(stats.hygiene-dt*(sprint?.06:.012),0,100)}else bob*=.92;updateJump(dt);timeAdd(dt*.65);stats.food=clamp(stats.food-dt*.018,0,100);stats.mood=clamp(stats.mood-dt*(stats.food<20?.06:.008),0,100);// Independent, bounded NPC clock; player and doors remain per-frame.
npcAccumulator=Math.min(0.2,npcAccumulator+dt);
if(npcAccumulator+1e-6>=1/simulationRate()){
 const step=Math.min(0.1,npcAccumulator);npcAccumulator-=step;
 const t0=performance.now();npcUpdate(step);
 simulationMs=simulationMs*0.9+(performance.now()-t0)*0.1;simulationTicks++;
}
const trafficStart=performance.now();trafficUpdate(dt);trafficCpuMs=trafficCpuMs*.9+(performance.now()-trafficStart)*.1;animateDoors(dt);cityAudio?.tick(dt);churchConcertAudio.tick(dt);cityLife?.tick(dt);if(now-saveT>=12000){saveT=now;save()}}const visualMinutes=updateVisualClock(minutes,now);let atm=atmosphere(visualMinutes);atm.clock=visualMinutes;atm.direct*=1-.73*weather.cloud;atm.fog=atm.fog.map((c,i)=>c*(1-.45*weather.cloud)+[.37,.44,.50][i]*(.14+.86*atm.daylight)*.45*weather.cloud);let sunlight=atm.daylight,fog=atm.fog;updateSunShadow(atm,now);let inside=buildingAt(player),eye=[player.x,actorGround(player)+1.67+jumpHeight+Math.sin(bob)*.025,player.z],m=vp(eye,player.yaw,player.pitch);gl.uniformMatrix4fv(loc.uVP,false,m);gl.uniform3fv(loc.uEye,eye);gl.uniform3fv(loc.uFog,fog);gl.uniform3fv(loc.uSun,atm.sun);gl.uniform3fv(loc.uSunTint,atm.tint);gl.uniform3fv(loc.uSkyTint,atm.skyTint);gl.uniform1f(loc.uDirect,atm.direct);let currentRoom=inside?.floors[player.floor||0]?.rooms.find(r=>Math.abs(player.x-r.x)<r.w&&Math.abs(player.z-r.z)<r.d);gl.uniform3fv(loc.uLamp,[currentRoom?.x??player.x,base+(player.floor||0)*floorH+2.68,currentRoom?.z??player.z]);gl.uniform2f(loc.uRoomHalf,currentRoom?.w||0,currentRoom?.d||0);if(!fallback){gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,cityLightTexture);gl.uniform1i(loc.uCityLights,1);gl.activeTexture(gl.TEXTURE0);interiorLight(null);}gl.uniform1f(loc.uDay,sunlight);gl.uniform1f(loc.uWaterTime,speechClock%4096);gl.uniform1f(loc.uWet,weather.wet);gl.uniform1f(loc.uLite,fastMode?1:0);gl.uniform1f(loc.uHigh,megaMaxMode?5:megaMode?4:ultraMode?3:maxMode?2:highMode?1:0);gl.uniform1f(loc.uIndoor,inside?1:0);gl.uniform1f(loc.uGlass,0);gl.uniform1f(loc.uActor,0);gl.uniform1f(loc.uVehicle,0);gl.uniform2f(loc.uFountainCenter,fountainWaterCenter?.x||0,fountainWaterCenter?.z||0);
if(realGL)bindStreetContact();
const mirrorStart=performance.now();renderPuddleMirror(atm,m,eye,inside);mirrorCpuMs=mirrorCpuMs*.9+(performance.now()-mirrorStart)*.1;
const bloomActive=beginBloom();gl.clearColor(...fog,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
const worldStart=performance.now();retailRenderAudit.shellDraws=retailRenderAudit.fullDraws=retailRenderAudit.hiddenSections=retailRenderAudit.hiddenTriangles=0;renderStats={chunks:0,floors:0,triangles:0,doorUploads:0,occludedFloors:0,occludedTriangles:0,roomsDrawn:0,roomsCulled:0,roomTrianglesSkipped:0};if(!fallback){const planes=frustum(m),visibleFloors=[],occluders=cameraOccluders(eye,m,planes,inside);for(const chunk of streetChunks){if(!inFrustum(chunk.bounds,planes))continue;
{const {a,b}=chunk.bounds;const dx=Math.max(0,a[0]-player.x,player.x-b[0]);const dz=Math.max(0,a[2]-player.z,player.z-b[2]);if(dx*dx+dz*dz>graphics.view*graphics.view)continue;}
draw(chunk.buffer,chunk.count);renderStats.chunks++;renderStats.triangles+=chunk.count/30;}
for(const b of buildings){
 const distance=dist(b,player);
 if((distance>graphics.view&&b!==inside)||(b.floors.length>1&&!inFrustum(renderBoundsFor(b),planes)))continue;
 const edgeDist=Math.hypot(Math.max(0,Math.abs(b.x-player.x)-b.w/2),Math.max(0,Math.abs(b.z-player.z)-b.d/2));
 // Never draw distant furniture hidden behind the exterior of a small house.
 // Keep full detail indoors and through windows at close range.
 const shell=(b.centralRetail||b.station)?retailShellOnly(b,inside,eye,edgeDist):b!==inside&&(b.privateHouse?(!!inside||edgeDist>privateHouseDetailDistance()):edgeDist>(fastMode?9:megaMode?109:maxMode?90:highMode?72:b.mcd?38:44));
 for(const f of b.floors){
  if(!inFrustum(f.bounds,planes))continue;
  const count=shell?f.shellCount:f.count;
  if(b!==inside&&occluders.some(wall=>wallHidesBounds(wall,shell?f.shellBounds:f.bounds,eye))){
   renderStats.occludedFloors++;renderStats.occludedTriangles+=count/30;
   continue;
  }
  if(!shell)visibleFloors.push({b,f,distance});
  interiorLight(b);
  if(b.privateHouse){if(shell)privateInteriorAudit.shellDraws++;else privateInteriorAudit.fullDraws++;}
  if((b.centralRetail||b.station)){if(shell){retailRenderAudit.shellDraws++;retailRenderAudit.hiddenSections+=(f.roomRenderParts||[]).length;retailRenderAudit.hiddenTriangles+=(f.roomRenderParts||[]).reduce((n,p)=>n+p.count/30,0);}else retailRenderAudit.fullDraws++;}
  const commonCount=shell?count:(f.commonCount??count);
  draw(shell?f.shellBuffer:b.privateHouse?privateInteriorBuffer(f):f.buffer,commonCount);
  renderStats.floors++;renderStats.triangles+=commonCount/30;
  if(!shell)for(const part of f.roomRenderParts||[]){
   if(!inFrustum(part.bounds,planes)||occluders.some(wall=>wallHidesBounds(wall,part.bounds,eye))){
    renderStats.roomsCulled++;renderStats.roomTrianglesSkipped+=part.count/30;if((b.centralRetail||b.station)){retailRenderAudit.hiddenSections++;retailRenderAudit.hiddenTriangles+=part.count/30;}continue;
   }
   draw(b.privateHouse?privateInteriorBuffer(part):(b.centralRetail||b.station)?retailInteriorBuffer(part):part.buffer,part.count);
   renderStats.roomsDrawn++;renderStats.triangles+=part.count/30;
  }
 }
}
interiorLight(null);if(!fastMode){drawGraffiti(planes,m,atm,eye);dynamic(dt);}renderDoors(visibleFloors);interiorLight(null);renderVehicles(m);renderTrafficSignals(planes);worldCpuMs=worldCpuMs*.9+(performance.now()-worldStart)*.1;const actorStart=performance.now();renderHumans(dt,m,planes,occluders,eye);actorCpuMs=actorCpuMs*.9+(performance.now()-actorStart)*.1;interiorLight(null);renderStreetActions(planes);renderCityDetails(planes);cityLife?.renderLitter();drawSky(atm);renderFountainSurface(atm,m,eye,bloomActive,planes);
// Only nearby contact shadows, blended after opaque objects.
const shadowStart=performance.now();shadeMesh.length=0;if(!fastMode){if(!(ultraMode&&sunShadow?.matrix))treeShadows(atm,planes);humanShadows(atm);}shadowCpuMs=shadowCpuMs*.9+(performance.now()-shadowStart)*.1;gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);if(shadeMesh.length){uploadDynamic(shadowBuffer,shadeMesh);draw(shadowBuffer,shadeMesh.length);}
gl.uniform1f(loc.uGlass,1);const order=visibleFloors.sort((a,b)=>b.distance-a.distance||Math.abs(b.f.y-eye[1])-Math.abs(a.f.y-eye[1]));
for(const {b,f} of order){interiorLight(b);draw(f.glassBuffer,f.glassCount);const p=f.retailGlassPart;if(p&&inFrustum(p.bounds,planes)&&!occluders.some(w=>wallHidesBounds(w,p.bounds,eye)))draw(retailInteriorBuffer(p),p.count);}
interiorLight(null);renderVehicleGlass();renderVehicleEffects(atm);
gl.depthMask(true);gl.disable(gl.BLEND);
// The exterior depth-aware postprocessor must see the actual residential pane,
// not a mixture of depths from furniture, opposite walls and the sky behind it.
// Write only depth AFTER transparency, preserving all already blended colors.
// Far LOD panes already wrote depth in the opaque shell pass and are excluded.
if(bloomActive&&megaMode&&!inside){
 gl.colorMask(false,false,false,false);
 gl.uniform1f(loc.uGlass,1);
 try{for(const {b,f} of order)if(b.privateHouse&&f.glassCount){interiorLight(b);draw(f.glassBuffer,f.glassCount);}}
 finally{gl.colorMask(true,true,true,true);interiorLight(null);gl.uniform1f(loc.uGlass,0);}
}
gl.uniform1f(loc.uGlass,0);
}if(bloomActive)finishBloom(atm,m,inside);if(fallback)fallbackRender(sunlight);ui+=dt;if(ui>(mobile?.22:.13)){ui=0;updateUI(m)}else if(speechVisible.length)positionSpeech(m);cityLife?.phoneFrame();trimCitizenMeshes();return true;}
function initializeVenuePopulation(){
 updateBusinesses(0,true);rebuildCrowd();
 function position(n,task){const p=task.point;if(!p||blocked(p.x,p.z,{...p,floor:task.f},true)||!stationFree(n,task,p)||dist(p,player)<.85&&player.floor===task.f)return false;releaseGates(n);Object.assign(n,{x:p.x,z:p.z,floor:task.f,task,goal:task.place,path:[],arrived:false,seated:null,lying:null,activity:0,think:4,stuck:0,gridlock:0,state:task.state,angle:p.seat?.yaw??p.yaw??0});if(n.pose){n.pose.x=n.pose.rx=n.x;n.pose.z=n.pose.rz=n.z;n.pose.heading=n.angle;n.pose.walk=0;}updateCrowdCell(n);return true;}
 if(churchPriest&&churchVenue&&publicHours(churchVenue)){
 const task=churchTask(churchPriest,true,true);if(task&&position(churchPriest,task))churchActivity(churchPriest,0);
 let placed=0;const limit=churchPeriod(minutes)==='concert'?10:churchEventKey(minutes)==='visit'?4:7;
 for(const n of npcs.filter(n=>n!==churchPriest&&!n.task&&n.flexible).sort((a,b)=>dist(a,churchVenue)-dist(b,churchVenue))){const t=churchTask(n,false,true);if(!t)continue;for(const p of taskSpots(n,t)){if(!indoorRoute(churchVenue,0,gateClearIn(churchVenue),p))continue;if(position(n,{...t,point:p})){churchActivity(n,0);placed++;break;}}if(placed>=limit)break;}
 }
 for(const n of [...mcdStaff,...bankStaff,...auroraStaff,...civicStaff]){const b=n.work.building;if(!publicHours(b)||minutes<n.shiftStart||minutes>=n.shiftEnd||n.energy<18||n.food<26||n.hygiene<24)continue;const task={id:'work',b,f:n.workFloor,point:jobTarget(n),place:n.work,mode:'work',state:n.workAction,duration:Infinity};for(const p of taskSpots(n,task))if(position(n,{...task,point:p}))break;}
 for(const [b,mode,count] of [[mcdonalds,'mcdOrder',4],[privatBank,'bankVisit',4]]){if(!publicHours(b)||minutes>b.business.close-35)continue;let placed=0;const candidates=npcs.filter(n=>!n.task&&n.work.building!==b&&(minutes<n.shiftStart-45||minutes>=n.shiftEnd)&&n.energy>32&&n.hygiene>=24&&n.food>26&&(b.bank?n.wallet>=100&&lifeNow()>=(n.nextBank||0):n.wallet>=55&&lifeNow()>=(n.nextMcd||0)&&!n.mcdPending)).sort((a,c)=>dist(a,b)-dist(c,b));for(const n of candidates){const task=venueTask(n,mode);if(!task)continue;if(taskSpots(n,task).some(p=>position(n,{...task,point:p}))&&++placed>=count)break;}}
 syncUniforms();
}

 
// Restoring saved coordinates resets tasks. Re-establish the new venues AFTER that restore.
// Startup only: reuse existing residents, never spawn duplicate actors.
function initializeNewFoodPopulation(){
 updateBusinesses(0,true);rebuildCrowd();
 const audit={workers:0,customers:0,kiosks:shawarmaKiosks.length,locations:[]};
 function place(n,task){
  const p=task.point;if(!p||blocked(p.x,p.z,{...p,floor:0},true)||!stationFree(n,task,p)||player.floor===0&&dist(p,player)<.85)return false;
  resetResidentNavigation(n);
  Object.assign(n,{x:p.x,z:p.z,floor:0,task,goal:task.place,path:[],arrived:true,activity:0,think:4,state:task.state,angle:p.yaw??0,walkVelocity:0});
  if(n.pose)Object.assign(n.pose,{x:n.x,rx:n.x,motionX:n.x,z:n.z,rz:n.z,motionZ:n.z,ground:actorGround(n),heading:n.angle,walk:0,sit:0,sitTime:0,seat:null,lying:null});
  updateCrowdCell(n);return true;
 }
 const assigned=new Set();
 for(const b of [...shawarmaKiosks,podorozhnyk]){
  if(!publicHours(b))continue;
  const list=b.shawarma?shawarmaStaff:pharmacyStaff;
  const active=list.filter(n=>n.work.building===b&&minutes>=n.shiftStart&&minutes<n.shiftEnd);
  let workers=0,customers=0;
  for(const n of active){
   if(n.energy<18||n.food<26||n.hygiene<24)continue;
   const task={id:'work',b,f:0,point:jobTarget(n),place:b.place,mode:'work',state:n.workAction,duration:Infinity};
   if(place(n,task)){assigned.add(n);workers++;audit.workers++;}
  }
  // Put one real customer at the staffed counter and one in its queue, using existing wallets.
  if(b.shawarma&&workers&&minutes<b.business.close-25){
   const candidates=npcs.filter(n=>!assigned.has(n)&&!n.priest&&!n.work.building.shawarma&&!n.work.building.pharmacy&&!n.mcdPending&&(n.flexible||minutes<n.shiftStart-45||minutes>=n.shiftEnd)&&(!n.task||!['work','sleep','bankVisit','mcdOrder'].includes(n.task.mode))&&n.wallet>=85&&n.food>=30&&n.food<90&&n.energy>=30&&n.hygiene>=25&&lifeNow()>=(brainOf(n).nextShawarma||0)).sort((a,c)=>dist(a,b)-dist(c,b));
   for(const n of candidates){
    const task=shawarmaVisit(n,b);if(!task)continue;
    if(place(n,task)){if(task.queue)serviceTicket(n,b,task.serviceKind);assigned.add(n);customers++;audit.customers++;}
    if(customers>=2)break;
   }
  }
  audit.locations.push({name:b.name,x:b.x,z:b.z,workers,customers});
 }
 syncUniforms();return audit;
}
// Local, event-driven spatial audio. Recorded speech is loaded on demand.
cityAudio=(()=>{
 const cfg={enabled:true,master:.75,dialogue:1,people:.8,cars:.68,world:.6,ui:.55,voice:true};
 try{const p=JSON.parse(localStorage.getItem('moderton-audio-v1')||'{}');for(const k in cfg)if(typeof cfg[k]===typeof p[k])cfg[k]=typeof p[k]==='number'?clamp(p[k],0,1):p[k];}catch{}
 const store=()=>{try{localStorage.setItem('moderton-audio-v1',JSON.stringify(cfg))}catch{}};
 // duration, synthesis family, frequency, brightness, level; eight deterministic variations per event.
 const bank={
 asphalt:[.19,'step',100,.78,.28],concrete:[.18,'step',132,.95,.27],grass:[.23,'step',77,.37,.24],tile:[.18,'step',205,.92,.28],wood:[.23,'step',115,.58,.29],carpet:[.16,'step',65,.16,.23],stairs:[.22,'step',160,.85,.29],wetStep:[.27,'splash',110,.72,.3],land:[.3,'step',61,.65,.36],jump:[.19,'step',85,.43,.2],breath:[.61,'air',180,.35,.16],
 doorOpen:[.49,'creak',102,.37,.30],doorClose:[.36,'creak',130,.61,.32],doorLatch:[.14,'impact',800,.68,.20],glassSlide:[.56,'slide',390,.83,.25],metalSlide:[.52,'slide',220,.77,.27],doorLocked:[.24,'impact',300,.6,.25],
 brake:[.57,'slide',440,.85,.32],engineStart:[.7,'motor',41,.6,.34],engineStop:[.52,'motor',38,.35,.23],horn:[.39,'horn',295,.58,.26],indicator:[.12,'impact',590,.43,.10],parkingDoor:[.31,'impact',84,.5,.33],tireGravel:[.36,'step',72,.87,.23],pedBeep:[.11,'beep',890,.62,.13],
 bird:[.68,'chirp',1900,.56,.21],sparrow:[.43,'chirp',2850,.82,.16],nightBird:[.85,'chirp',680,.5,.16],insect:[.85,'chirp',3800,.9,.10],leaf:[.47,'air',650,.6,.12],gust:[.92,'air',105,.26,.22],rainDrop:[.16,'splash',630,.86,.12],puddle:[.28,'splash',330,.6,.27],thunder:[2.1,'air',42,.13,.30],
 keyboard:[.24,'rattle',380,.92,.16],mouse:[.12,'impact',530,.83,.14],paper:[.43,'rattle',950,.55,.17],printer:[.69,'slide',190,.77,.21],phone:[.55,'beep',510,.64,.13],cup:[.17,'impact',720,.80,.17],dish:[.34,'rattle',520,.85,.24],bag:[.36,'rattle',440,.87,.19],scanner:[.12,'beep',1250,.9,.19],register:[.38,'beep',680,.65,.23],coins:[.34,'rattle',1100,.8,.21],eat:[.33,'step',117,.53,.17],drink:[.46,'splash',200,.42,.15],cooking:[.79,'air',520,.81,.19],waterTap:[.68,'splash',420,.62,.22],shower:[.92,'air',580,.81,.22],toilet:[.98,'splash',170,.43,.2],chair:[.42,'creak',97,.67,.21],bed:[.42,'step',56,.22,.16],ball:[.25,'impact',140,.37,.29],trash:[.32,'rattle',170,.68,.25],zipper:[.32,'slide',910,.9,.16],
 cough:[.42,'voice',105,.45,.18],laugh:[.61,'voice',170,.52,.19],murmur:[1.05,'voice',137,.44,.27],greeting:[.65,'voice',168,.42,.23],uiClick:[.085,'beep',480,.25,.12],uiOpen:[.21,'beep',370,.37,.15],uiClose:[.17,'beep',260,.30,.12],success:[.31,'beep',620,.60,.18],error:[.24,'beep',160,.35,.15],route:[.33,'beep',790,.68,.14],notification:[.21,'beep',530,.36,.15],
 motorSmall:[1.4,'motor',39,.5,.38],motorSedan:[1.4,'motor',46,.48,.38],motorSUV:[1.4,'motor',32,.35,.42],tire:[1.6,'loopNoise',300,.60,.26],wind:[3,'loopNoise',64,.16,.29],rain:[2.7,'loopNoise',730,.82,.36],city:[3.2,'loopNoise',43,.25,.18],room:[2.4,'loopNoise',56,.11,.13],fountain:[2.1,'loopNoise',420,.66,.26],cafe:[2.6,'loopNoise',170,.36,.17],leaves:[2.5,'loopNoise',1050,.73,.12]
 };
 const loopKeys=new Set(['motorSmall','motorSedan','motorSUV','tire','wind','rain','city','room','fountain','cafe','leaves']);
 const categories={dialogue:'Голоса жителей',people:'Люди и шаги',cars:'Автомобили и светофоры',world:'Окружение и помещения',ui:'Интерфейс'};
 const audit={generated:0,played:0,voiceLines:0,nativeLines:0,murmurs:0,dropped:0,peakOneShots:0,peakLoops:0,errors:0,byKind:{}};
 let ctx=null,master=null,buses={},ready=false,unlocking=false,mutedByPage=false,voiceBusyUntil=0,voiceTicket=0,voiceNative=false,dialogueFocus=false,currentVoice=null,tickClock=0,acc=0,ambientNext=0,uiClock=0,lastUI=0,voiceQueue=[],lastPlayer=null,playerTravel=0,nextSignal=0,playerBreath=0;
 const cache=new Map(),decoded=new Map(),decoding=new Map(),shots=new Set(),loops=new Map(),actors=new WeakMap(),carState=new WeakMap(),doorState=new WeakMap(),eventTime=new Map();
 let randomState=0x91afe;const rand=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
 const smooth=(v,a,b)=>clamp((v-a)/(b-a),0,1),osc=(f,t)=>Math.sin(2*Math.PI*f*t);
 function mixBuses(){
  const now=ctx.currentTime;
  for(const k in buses){
   const duck=dialogueFocus&&(k==='cars'||k==='world'||k==='people');
   buses[k].gain.setTargetAtTime(cfg[k]*(duck?(k==='people'?.58:.48):1),now,duck?.06:.16);
  }
 }
 function setDialogueFocus(focus){
  if(dialogueFocus===focus)return;
  dialogueFocus=focus;if(ctx)mixBuses();
 }
 function sync(){
  if(!ctx)return;
  master.gain.setTargetAtTime(cfg.enabled&&!mutedByPage?cfg.master*.74:0,ctx.currentTime,.045);
  if(!cfg.enabled||!cfg.voice||cfg.dialogue===0||cfg.master===0)stopVoice();
  mixBuses();
 }
 function audioIndicator(){const el=$('audioRecover');if(!el)return;const state=ctx?.state;el.textContent=!cfg.enabled?'Звук выключен':state==='running'?'Звук: вкл.':'Включить звук';el.dataset.state=state||'none';el.title=cfg.enabled?'Нажмите, чтобы проверить и восстановить звук':'Нажмите для включения звука';}
 function unlock(force=false){if(!cfg.enabled||document.hidden)return;mutedByPage=false;if(ctx?.state==='closed'){ctx=null;master=null;buses={};ready=false;unlocking=false;cache.clear();decoded.clear();}if(unlocking&&force!==true)return;try{if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC){audioIndicator();return;}try{ctx=new AC({latencyHint:'interactive'});}catch{ctx=new AC();}master=ctx.createGain();for(const k in categories){buses[k]=ctx.createGain();buses[k].connect(master);}try{const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-18;limiter.knee.value=18;limiter.ratio.value=5;limiter.attack.value=.005;limiter.release.value=.18;master.connect(limiter);limiter.connect(ctx.destination);}catch{master.connect(ctx.destination);}ctx.onstatechange=()=>{ready=ctx.state==='running';if(ready){unlocking=false;sync();}audioIndicator();};master.gain.value=0;sync();}if(ctx.state==='running'){ready=true;unlocking=false;sync();audioIndicator();return;}unlocking=true;const current=ctx;Promise.resolve(ctx.resume()).then(()=>{if(ctx!==current)return;ready=ctx.state==='running';unlocking=false;if(ready)sync();audioIndicator();}).catch(()=>{unlocking=false;audit.errors++;audioIndicator();});}catch(e){audit.errors++;audit.lastError=String(e);unlocking=false;try{ctx?.close();}catch{}ctx=null;master=null;buses={};ready=false;audioIndicator();}}

 function canPlay(k){return !!(ctx&&ctx.state==='running'&&cfg.enabled&&!mutedByPage&&cfg.master>0&&cfg[k]>0);}
 function make(name,v){const key=name+':'+v;if(cache.has(key)){const b=cache.get(key);cache.delete(key);cache.set(key,b);return b;}const r=bank[name];if(!r)return null;let state=(2166136261+v*8191)>>>0;for(const ch of name)state=Math.imul(state^ch.charCodeAt(0),16777619)>>>0;const R=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296;};
 const [duration,family,freq,brightness,amp]=r,isLoop=loopKeys.has(name),sr=22050,dur=duration*(isLoop?1:.88+R()*.25),len=Math.ceil(sr*dur),buf=ctx.createBuffer(1,len,sr),a=buf.getChannelData(0),f=freq*(.91+.18*R()),phase=R()*6.28;let low=0,high=0,res=0,prev=0,peak=0;
 for(let i=0;i<len;i++){const t=i/sr,u=t/dur,w=R()*2-1;low+= (.018+brightness*.085)*(w-low);high=w-low;const n=low*(1-brightness)*2.9+high*brightness*.55;let y=0;const pulse=(at,decay)=>Math.exp(-Math.max(0,t-at)*decay)*Math.min(1,Math.max(0,(t-at)*1800));
  switch(family){case 'step':y=(.65*n+.45*osc(f*(1-.12*u),t))*pulse(.003,15)+.32*(n+osc(f*1.7,t)*.3)*pulse(dur*.31,23);break;
   case 'splash':y=(n*.8+osc(f*(1-.4*u),t)*.12)*pulse(.005,9)*(1+.35*osc(23,t))+.2*high*pulse(dur*.35,17);break;
   case 'impact':y=(.5*n+.45*osc(f,t)+.25*osc(f*1.78,t)+.12*osc(f*2.41,t))*pulse(.002,19);break;
   case 'creak':y=(n*.34+osc(f*(1+.8*u),t)*.26+osc(f*2.15*(1-u*.3),t)*.12)*Math.sin(Math.PI*u)*(.7+.3*osc(9,t))+.42*osc(f*.45,t)*pulse(dur*.84,32);break;
   case 'slide':y=(n*.63+.19*osc(f*(1-.4*u),t))*Math.pow(Math.sin(Math.PI*u),.6)*(.78+.22*osc(17,t));break;
   case 'rattle':y=(n*.73+osc(f,t)*.2+osc(f*1.64,t)*.14)*(.32+.68*Math.pow(Math.max(0,osc(13+v*.9,t)),7))*Math.sin(Math.PI*u);break;
   case 'air':y=(low*2.8*(1-brightness)+high*brightness*.5)*Math.sin(Math.PI*u)*(.7+.3*osc(3.4,t));break;
   case 'beep':{const step=name==='success'||name==='route'||name==='register'?(u>.52?1.5:1):name==='error'?(u>.48?.77:1):1;y=(osc(f*step,t)+.13*osc(f*step*2,t))*(.82+.18*osc(20,t));break;}
   case 'horn':y=(osc(f,t)+.64*osc(f*1.26,t)+.24*osc(f*2,t)+.13*osc(f*3.02,t))*.48;break;
   case 'chirp':{const syll=Math.floor(u*(3+v%3)),p=(u*(3+v%3))%1;y=(osc(f*(.80+.24*Math.sin(p*Math.PI)+syll*.04),t)+.22*osc(f*1.91,t))*Math.pow(Math.sin(Math.PI*p),2)*.67;break;}
   case 'voice':{const syll=Math.max(0,osc(3.2+v*.17,t+phase));const pitch=f*(1+.10*osc(3,t));y=(osc(pitch,t)*.34+osc(pitch*2,t)*.24+osc(pitch*4,t)*.13+osc(pitch*7,t)*.09+low*.7)*syll*Math.sin(Math.PI*u);break;}
   case 'motor':{const rev=isLoop?f:f*(.7+u*.7);y=(osc(rev,t)*.40+osc(rev*2,t)*.23+osc(rev*3,t)*.14+osc(rev*4,t)*.09+n*.23)*(.88+.12*osc(rev*.5,t));if(!isLoop)y*=Math.sin(Math.PI*u);break;}
   case 'loopNoise':y=(low*2.9*(1-brightness)+high*brightness*.6)*(.82+.18*osc(1.2,t+phase));break;
  }
  const fade=isLoop?1:Math.min(1,t/.009,(dur-t)/.025);a[i]=y*fade;peak=Math.max(peak,Math.abs(a[i]));
 }
 if(isLoop){const cross=Math.min(Math.floor(sr*.12),Math.floor(len/4));for(let i=0;i<cross;i++){const u=i/cross;a[len-cross+i]=a[len-cross+i]*(1-u)+a[i]*u;} }
 const norm=amp/Math.max(.12,peak);for(let i=0;i<len;i++)a[i]*=norm;cache.set(key,buf);while(cache.size>96)cache.delete(cache.keys().next().value);audit.generated++;return buf;
 }
 function position(p,r,inside=buildingAt(player)){if(!p)return {gain:1,pan:0,cut:18000};const dx=p.x-player.x,dz=p.z-player.z,d=Math.hypot(dx,dz);if(d>r)return null;const b=p.building??buildingAt(p),floor=p.floor??p.f??0;let wall=1,cut=18000;if(b!==inside){wall=.25;cut=720;}else if(inside&&floor!==(player.floor||0)){wall=.13;cut=460;}const pan=d>.03?clamp((-dx*Math.cos(player.yaw)+dz*Math.sin(player.yaw))/d,-1,1):0;return {gain:wall*Math.pow(1-d/r,1.7)/(1+d*.045),pan,cut};}
 function chain(k){const g=ctx.createGain(),f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=18000;g.connect(f);let p=null;if(ctx.createStereoPanner){p=ctx.createStereoPanner();f.connect(p);p.connect(buses[k]);}else f.connect(buses[k]);return {g,f,p};}
 function setChain(q,s,volume,immediate=false){const t=ctx.currentTime;if(immediate){q.g.gain.value=Math.max(0,volume*s.gain);q.f.frequency.value=s.cut;if(q.p)q.p.pan.value=s.pan;}else{q.g.gain.setTargetAtTime(Math.max(0,volume*s.gain),t,.10);q.f.frequency.setTargetAtTime(s.cut,t,.12);if(q.p)q.p.pan.setTargetAtTime(s.pan,t,.10);}}
 function destroy(q){try{q.src.stop()}catch{}try{q.src.disconnect();q.g.disconnect();q.f.disconnect();q.p?.disconnect()}catch{}shots.delete(q);}
 function bufferShot(buf,k,s,volume,rate=1,kind='voice'){if(!buf||!canPlay(k)||!s||s.gain*volume<.008)return null;if(shots.size>=22){audit.dropped++;return null;}const q=chain(k);q.src=ctx.createBufferSource();q.src.buffer=buf;q.src.playbackRate.value=rate;q.src.connect(q.g);setChain(q,s,volume,true);q.src.onended=()=>{destroy(q);if(q===currentVoice){currentVoice=null;setDialogueFocus(false);}};shots.add(q);q.kind=kind;q.category=k;q.src.start();audit.played++;audit.byKind[kind]=(audit.byKind[kind]||0)+1;audit.peakOneShots=Math.max(audit.peakOneShots,shots.size);return q;}
 function event(name,p=null,k='world',vol=1,r=16,rate=1){try{if(!canPlay(k)||!bank[name])return null;const s=position(p,r);if(!s||s.gain*vol<.013)return null;return bufferShot(make(name,Math.floor(rand()*8)),k,s,vol,rate,name);}catch{audit.errors++;return null;}}
 function loop(id,name,k,s,vol,rate=1){if(!canPlay(k)||!s||s.gain*vol<.003){if(loops.has(id))setChain(loops.get(id),{gain:0,pan:0,cut:18000},0);return;}let q=loops.get(id);if(!q){if(loops.size>=26)return;q=chain(k);q.src=ctx.createBufferSource();q.src.buffer=make(name,0);q.src.loop=true;q.src.loopStart=.12;q.src.connect(q.g);q.g.gain.value=0;q.src.start();loops.set(id,q);q.category=k;audit.peakLoops=Math.max(audit.peakLoops,loops.size);}q.seen=tickClock;setChain(q,s,vol);q.src.playbackRate.setTargetAtTime(rate,ctx.currentTime,.16);}
 function silenceWorld(){for(const [id,q] of loops){destroy(q);loops.delete(id);}for(const q of [...shots])if(q.category!=='ui')destroy(q);voiceQueue=[];stopVoice();acc=0;lastPlayer=null;playerTravel=0;}
 function stopVoice(){
  voiceTicket++;voiceBusyUntil=0;
  if(currentVoice){const q=currentVoice;currentVoice=null;destroy(q);}
  if(voiceNative){voiceNative=false;try{speechSynthesis.cancel()}catch{}}
  setDialogueFocus(false);
 }
 function voicePosition(n,direct){
  const p=position(n,15);
  // Keep the nearby speaker clear without changing voices through walls or on other floors.
  if(p&&direct&&p.cut===18000&&dist(n,player)<3.4){
   p.gain=Math.max(p.gain,.86);p.pan*=.55;
  }
  return p;
 }
 function say(n,text,direct=false){
  if(!canPlay('dialogue')||!cfg.voice||paused||!n||n===player)return;
  const p=voicePosition(n,direct);if(!p||p.gain<.045)return;
  voiceQueue.push({n,text,direct,at:tickClock,priority:activeTalk?.n===n?20:direct?12:p.gain*10});
  if(voiceQueue.length>16)voiceQueue.sort((a,b)=>b.priority-a.priority).length=16;
 }
 function speechClip(buffer){
  const blockSize=Math.round(buffer.sampleRate*.02),levels=[];
  let peak=0;
  for(let start=0;start<buffer.length;start+=blockSize){
   const end=Math.min(buffer.length,start+blockSize);
   let energy=0;
   for(let channel=0;channel<buffer.numberOfChannels;channel++){
    const samples=buffer.getChannelData(channel);
    for(let i=start;i<end;i++){
     const value=samples[i];energy+=value*value;peak=Math.max(peak,Math.abs(value));
    }
   }
   const rms=Math.sqrt(energy/((end-start)*buffer.numberOfChannels));
   if(rms>=.015)levels.push(rms);
  }
  levels.sort((a,b)=>a-b);
  const speechLevel=levels[Math.floor(levels.length*.75)]??.17;
  // Leave transient headroom for the existing master compressor.
  return {buffer,gain:Math.min(clamp(.17/speechLevel,.75,4),1.55/Math.max(peak,.01))};
 }
 function voiceBuffer(text){
  if(decoded.has(text)){
   const audio=decoded.get(text);
   decoded.delete(text);
   decoded.set(text,audio);
   return Promise.resolve(audio);
  }
  if(decoding.has(text))return decoding.get(text);
  const context=ctx;
  const pending=modertonVoice.readClip(text)
   .then(bytes=>bytes&&ctx===context?context.decodeAudioData(bytes):null)
   .then(audio=>{
    if(!audio||ctx!==context)return null;
    const clip=speechClip(audio);
    decoded.set(text,clip);
    if(decoded.size>24)decoded.delete(decoded.keys().next().value);
    return clip;
   })
   .catch(()=>null)
   .finally(()=>{if(decoding.get(text)===pending)decoding.delete(text);});
  decoding.set(text,pending);
  return pending;
 }
 function runVoice(){
  voiceQueue=voiceQueue.filter(q=>tickClock-q.at<1.8);
  if(!cfg.voice||!canPlay('dialogue')||!voiceQueue.length)return;
  voiceQueue.sort((a,b)=>b.priority-a.priority);
  const q=voiceQueue[0];
  if(tickClock<voiceBusyUntil){
   if(q.priority<20||voiceBusyUntil-tickClock<.6)return;
   stopVoice();
  }else if(voiceNative)stopVoice();
  voiceQueue.shift();
  const n=q.n,s=voicePosition(n,q.direct);
  if(!s||s.gain<.045)return;
  if(!speechClear(n,player)){
   event('murmur',n,'dialogue',.24,13,.92+n.id%7*.035);
   audit.murmurs++;voiceBusyUntil=tickClock+.8;return;
  }
  const ticket=++voiceTicket,pitch=.91+(n.id%9)*.033;
  voiceBusyUntil=tickClock+5;
  voiceBuffer(q.text).then(clip=>{
   if(ticket!==voiceTicket||paused||!canPlay('dialogue')||!cfg.voice)return;
   const p=voicePosition(n,q.direct);
   if(!p||!speechClear(n,player)){voiceBusyUntil=tickClock;return;}
   if(clip){
    currentVoice=bufferShot(clip.buffer,'dialogue',p,clip.gain,pitch,'speech');
    if(currentVoice){
     Object.assign(currentVoice,{actor:n,direct:q.direct,level:clip.gain});
     setDialogueFocus(q.direct);audit.voiceLines++;
     voiceBusyUntil=tickClock+clip.buffer.duration/pitch+.18;return;
    }
   }
   try{
    const voices=window.speechSynthesis?.getVoices()?.filter(v=>v.localService&&/^ru/i.test(v.lang));
    if(voices?.length&&window.SpeechSynthesisUtterance){
     const u=new SpeechSynthesisUtterance(q.text);
     u.voice=voices[n.id%voices.length];u.lang='ru-RU';u.rate=.93+n.id%5*.035;u.pitch=.88+n.id%7*.06;
     u.volume=clamp(p.gain*cfg.master*cfg.dialogue*(q.direct?1.65:1.27),0,1);
     u.onend=u.onerror=()=>{if(ticket===voiceTicket){voiceNative=false;voiceBusyUntil=tickClock+.15;setDialogueFocus(false);}};
     voiceNative=true;setDialogueFocus(q.direct);speechSynthesis.speak(u);
     audit.nativeLines++;voiceBusyUntil=tickClock+Math.min(8,1+q.text.length*.074);return;
    }
   }catch{voiceNative=false;setDialogueFocus(false);}
   event('murmur',n,'dialogue',1.25,14,pitch);audit.murmurs++;voiceBusyUntil=tickClock+1.1;
  }).catch(()=>{if(ticket===voiceTicket){audit.errors++;stopVoice();}});
 }
 function surface(n){if(n.stairActive||n.stairWalk)return 'stairs';const b=buildingAt(n);if(b){if(b.mcd||b.aurora||b.bank||b.kiosk)return 'tile';if(b.type==='home'||b.type==='residence'){const floor=b.floors[n.floor||0];const room=floor?roomForPoint(floor,n):null;return room&&/спальн|гостин/i.test(room.name)?'carpet':room&&/кухн|ванн|туалет/i.test(room.name)?'tile':'wood';}return 'concrete';}if(weather.wet>.45)return 'wetStep';if(onRoad(n.x,n.z))return 'asphalt';const p=parkAt(n);if(p&&!parkPath(n.x-p.x,n.z-p.z))return 'grass';return 'concrete';}
 const activitySound={breakfast:['cooking','dish','eat'],tea:['cup','drink'],picnic:['bag','eat','drink'],dishes:['waterTap','dish'],mealprep:['cooking','dish'],unpack:['bag','zipper'],auroraBrowse:['bag','paper'],auroraVisit:['scanner','register'],readhome:['paper'],study:['paper','keyboard'],journal:['paper'],research:['keyboard','paper'],browse:['paper'],checklist:['paper'],exercise:['ball','breath'],stretch:['breath'],plants:['waterTap'],laundry:['waterTap','shower'],cleanroom:['bag','paper'],dress:['zipper'],trash:['trash'],spit:['cough'],workbreak:['cup','chair'],work:['keyboard','mouse','paper','printer'],mcdOrder:['scanner','register','bag'],mcdMeal:['dish','eat','drink'],coffee:['cup','drink'],eat:['eat','dish'],cook:['cooking','dish'],wash:['waterTap'],shower:['shower'],toilet:['toilet'],tidy:['paper','chair'],shop:['bag','scanner'],auroraShop:['bag','scanner'],bankVisit:['keyboard','coins'],read:['paper'],library:['paper'],sport:['ball','breath'],gym:['ball','breath'],phone:['phone'],tv:['chair'],rest:['chair'],sleep:['bed']};
 function scanPeople(){if(currentVoice?.actor&&shots.has(currentVoice)){const p=voicePosition(currentVoice.actor,currentVoice.direct);if(p)setChain(currentVoice,p,currentVoice.level);else stopVoice();}const nearest=[...npcs,...trafficVisitors].filter(n=>!n.liftRide&&dist(n,player)<15).sort((a,b)=>dist(a,player)-dist(b,player)).slice(0,fastMode?12:22);let count=0;for(const n of nearest){let st=actors.get(n);if(!st){st={x:n.x,z:n.z,t:tickClock,travel:0,mode:null,activity:0};actors.set(n,st);continue;}const d=Math.hypot(n.x-st.x,n.z-st.z),elapsed=tickClock-st.t;st.x=n.x;st.z=n.z;st.t=tickClock;if(elapsed<.75&&d<2.1&&!n.seated&&!n.lying){st.travel+=d;if(st.travel>.57){st.travel%=.57;if(count++<5)event(surface(n),n,'people',.37,13,.9+n.id%9*.027);}}else st.travel=0;
 const mode=n.arrived&&!n.path?.length?n.task?.mode:null;if(mode!==st.mode){st.mode=mode;st.activity=tickClock+rand()*1.2;if(n.seated)event('chair',n,'people',.5,8);}if(mode&&activitySound[mode]&&tickClock>st.activity){const list=activitySound[mode];event(list[Math.floor(rand()*list.length)],n,'people',.45,9);st.activity=tickClock+2+rand()*5;}if(n.task?.mode==='trash'&&n.task.binDone&&!st.trash){event('trash',n,'people',.75,9);st.trash=true;}if(n.task?.mode!=='trash')st.trash=false;if(n.streetGesture?.kind==='spit'&&n.streetGesture.done&&!st.gesture){event('cough',n,'people',.38,9);st.gesture=true;}if(!n.streetGesture)st.gesture=false;
 }}
 function scanDoors(){for(const d of doors){if(dist(d,player)>17)continue;let st=doorState.get(d);if(!st){doorState.set(d,{open:d.open,target:d.target,t:tickClock});continue;}if(tickClock-st.t<.6){if(st.target!==d.target&&Math.abs(d.open-d.target)>.05)event(d.entry&&(d.building?.mcd||d.building?.aurora||d.building?.bank)?'glassSlide':/лифт/i.test(d.name)?'metalSlide':d.target?'doorOpen':'doorClose',d,'world',.85,14);if(st.open>.04&&d.open<=.04)event('doorLatch',d,'world',.9,12);}Object.assign(st,{open:d.open,target:d.target,t:tickClock});}}
 function scanCars(){const nearby=[];for(const c of cars){const p=trafficCarPose(c),d=dist(p,player);if(d>42)continue;const speed=c.actualSpeed||0,parked=c.mode==='parked';nearby.push({c,p,d,speed,parked});let prev=carState.get(c);if(!prev){prev={speed,mode:c.mode,at:tickClock,brakeAt:-99,hornAt:-99,wait:0,indAt:-99};carState.set(c,prev);}if(tickClock-prev.at<.6){if((prev.speed-speed>.72||c.brake&&!prev.brake)&&prev.speed>2&&tickClock-prev.brakeAt>2){event('brake',p,'cars',.64,25,.8+c.type*.1);prev.brakeAt=tickClock;}if(c.mode==='parked'&&prev.mode!=='parked'){event('engineStop',p,'cars',.65,18);event('parkingDoor',p,'cars',.7,15);}if(c.mode==='parkOut'&&prev.mode==='parked'){event('engineStart',p,'cars',.7,20);event('parkingDoor',p,'cars',.55,15);}if(['turn','parkIn','parkOut'].includes(c.mode)&&tickClock-prev.indAt>.7&&d<8){event('indicator',p,'cars',.30,9);prev.indAt=tickClock;}if(speed<.12&&!parked&&c.mode==='lane'&&c.s<c.edge.len-12)prev.wait+=.18;else prev.wait=0;if(prev.wait>13&&tickClock-prev.hornAt>30&&d<28&&rand()<.035){event('horn',p,'cars',.75,32,.94+c.type*.06);prev.hornAt=tickClock;}}
 Object.assign(prev,{speed,mode:c.mode,brake:c.brake,at:tickClock});}
 nearby.sort((a,b)=>a.d-b.d);for(const {c,p,d,speed,parked} of nearby.slice(0,fastMode?5:8)){if(parked)continue;const s=position(p,42);const engine=['motorSmall','motorSedan','motorSUV'][c.type%3];loop('car'+c.id,engine,'cars',s,.36+Math.min(.38,speed*.045),.74+speed*.083+c.type*.035);if(speed>1&&d<23)loop('tire'+c.id,'tire','cars',position(p,24),Math.min(.35,speed*.047)*(1+weather.wet*.4),.72+speed*.055);}
 if(tickClock>nextSignal){const n=trafficNodes.filter(n=>n.out.length>=3&&dist(n,player)<14&&trafficSignal(n).axis==='ped'&&trafficSignal(n).color==='green').sort((a,b)=>dist(a,player)-dist(b,player))[0];if(n){event('pedBeep',n,'cars',.63,14);nextSignal=tickClock+.45;}else nextSignal=tickClock+.25;}}
 function ambient(){const b=buildingAt(player),out=!b;const open={gain:1,pan:0,cut:18000};loop('wind','wind','world',open,(out?.34:.055)*weather.wind,1);loop('city','city','world',{gain:1,pan:0,cut:out?1400:430},out?.18:.055,1);loop('rain','rain','world',{gain:1,pan:0,cut:out?10000:750},weather.rain*(out?.45:.13),1);if(b){loop('room','room','world',open,.27,1);if((b.mcd||b.aurora)&&publicHours(b))loop('cafe','cafe','world',open,.23,1);}
 const park=parks.filter(p=>dist(p,player)<25).sort((a,b)=>dist(a,player)-dist(b,player))[0];if(park&&out){const fountain=park.features.find(f=>f.kind==='fountain');if(fountain)loop('fountain','fountain','world',position(fountain,25),.65,1);loop('leaves','leaves','world',position(park,24),.3*weather.wind,1);}
 if(tickClock>ambientNext){ambientNext=tickClock+1.4+rand()*3.5;if(out){const a=rand()*Math.PI*2,p={x:player.x+Math.sin(a)*(4+rand()*9),z:player.z+Math.cos(a)*(4+rand()*9),floor:0};if(weather.rain>.3){event(rand()>.65?'puddle':'rainDrop',p,'world',.7,18);if(rand()<.035)event('thunder',p,'world',.45,55);}else if(park||rand()<.42){event(minutes>420&&minutes<1200?(rand()<.5?'bird':'sparrow'):(rand()<.65?'insect':'nightBird'),p,'world',.7,22);}else if(weather.wind>.45)event(rand()<.5?'leaf':'gust',p,'world',.5,20);}else if(b.type==='work'&&rand()<.35)event('printer',player,'world',.22,9);}}
 function tick(dt){if(!ctx||ctx.state!=='running'||paused||document.hidden||!cfg.enabled)return;try{tickClock+=dt;if(lastPlayer){const d=Math.hypot(player.x-lastPlayer.x,player.z-lastPlayer.z);if(d<1.3&&!jumpOrigin){playerTravel+=d;const run=(keys.ShiftLeft||runToggle)&&stats.energy>10;const stride=run?.93:.57;if(playerTravel>=stride){playerTravel%=stride;event(surface(player),null,'people',run?1.15:.85,1,run?1.08:1);if(run&&tickClock>playerBreath){event('breath',null,'people',.45);playerBreath=tickClock+2.3;}}}else if(d>=1.3)playerTravel=0;}lastPlayer={x:player.x,z:player.z};acc+=dt;if(acc<.18)return;acc=0;for(const scan of [scanPeople,scanDoors,scanCars,ambient,runVoice])try{scan();}catch(e){audit.errors++;audit.lastError=scan.name+": "+String(e);}for(const [id,q] of loops)if(tickClock-(q.seen||0)>.48){destroy(q);loops.delete(id);} }catch{audit.errors++;}}
 function action(label,cost=0){if(/душ|помы|гигиен/i.test(label))event('shower',null,'ui',.85);else if(/съесть|еда|еду|обед|завтрак|перекус|бургер|картоф|десерт/i.test(label))event('eat',null,'ui',.9);else if(/чай|кофе|напит/i.test(label))event('drink',null,'ui',.9);else if(/почитать|книг/i.test(label))event('paper',null,'ui',.9);else if(/спать|отдох/i.test(label))event('bed',null,'ui',.8);else if(cost!==0)event('register',null,'ui',.85);else event('success',null,'ui',.75);}
 function settings(){panel(`<div class="audioPanel"><div class="brand">MODERTON LIFE · SOUND SYSTEM</div><h2>Звук города</h2><p>${Object.keys(bank).length} типов · ${Object.keys(bank).filter(k=>!loopKeys.has(k)).length*8+loopKeys.size} вариаций эффектов · ${modertonVoice.count} встроенных реплик. Звуки синтезируются локально.</p><label class="audioSwitch"><input type="checkbox" id="audioEnabled" ${cfg.enabled?'checked':''}> Включить звук</label><label class="audioSwitch"><input type="checkbox" id="audioVoice" ${cfg.voice?'checked':''}> Озвучивать разговоры жителей</label><div id="audioSliders">${[['master','Общая громкость'],...Object.entries(categories)].map(([k,label])=>`<label class="audioSlider"><span>${label} <b id="audioValue_${k}">${Math.round(cfg[k]*100)}%</b></span><input type="range" min="0" max="100" value="${Math.round(cfg[k]*100)}" id="audio_${k}" aria-label="${label}"></label>`).join('')}</div><h3>Проверка звука</h3><button id="audioRestore96" type="button">Включить / восстановить звук</button><div class="audioTests"><button data-sound="asphalt">Шаги</button><button data-sound="doorOpen">Дверь</button><button data-sound="horn">Автомобиль</button><button data-sound="bird">Птица</button><button data-sound="register">Касса</button><button data-sound="pedBeep">Светофор</button><button id="voiceTest">Речь</button></div><p class="small" id="audioStatus">${ctx?.state==='running'?'Звуковой движок работает':'Нажмите кнопку проверки, чтобы разрешить звук в браузере.'}</p><button id="audioBack">Назад</button></div>`);$('audioRestore96').onclick=()=>{$('audioRecover').click();$('audioEnabled').checked=cfg.enabled;for(const k of ['master',...Object.keys(categories)]){$('audio_'+k).value=Math.round(cfg[k]*100);$('audioValue_'+k).textContent=Math.round(cfg[k]*100)+'%';}setTimeout(()=>{if($('audioStatus'))$('audioStatus').textContent=ctx?.state==='running'?'Звук работает':'Нажмите ещё раз для разрешения звука.';},220);};$('audioEnabled').onchange=e=>{cfg.enabled=e.target.checked;if(!cfg.enabled)silenceWorld();else unlock(true);sync();store();audioIndicator();};$('audioVoice').onchange=e=>{cfg.voice=e.target.checked;sync();store()};for(const k of ['master',...Object.keys(categories)])$('audio_'+k).oninput=e=>{cfg[k]=Number(e.target.value)/100;$('audioValue_'+k).textContent=e.target.value+'%';sync();store();};for(const btn of $('panel').querySelectorAll('[data-sound]'))btn.onclick=()=>{unlock();setTimeout(()=>{const name=btn.dataset.sound;event(name,null,name==='asphalt'?'people':['horn','pedBeep'].includes(name)?'cars':name==='register'?'ui':'world',1);if($('audioStatus'))$('audioStatus').textContent=ctx?.state==='running'?'Проверка: '+btn.textContent:'Браузер не разрешил звук.';},90);};$('voiceTest').onclick=()=>{unlock();setTimeout(async()=>{if(!canPlay('dialogue'))return;const clip=await voiceBuffer('Добрый день!');if(clip&&canPlay('dialogue'))bufferShot(clip.buffer,'dialogue',{gain:1,pan:0,cut:18000},clip.gain,1,'speechTest');else event('greeting',null,'dialogue');},100);};$('audioBack').onclick=showMenu;}
 function pageVisibility(){mutedByPage=document.hidden;if(mutedByPage){silenceWorld();sync();}else{sync();if(started&&cfg.enabled)unlock(true);}audioIndicator();}
 document.addEventListener('visibilitychange',pageVisibility);addEventListener('pagehide',()=>{mutedByPage=true;silenceWorld();sync();});const gestureUnlock=e=>{if(e.isTrusted&&cfg.enabled&&(ctx?.state!=='running'||mutedByPage))unlock(true);};for(const name of ['pointerdown','pointerup','touchend','keydown','click'])document.addEventListener(name,gestureUnlock,{capture:true,passive:true});addEventListener('pageshow',pageVisibility);addEventListener('focus',pageVisibility);$('audioRecover').onclick=()=>{cfg.enabled=true;if(cfg.master===0)cfg.master=.75;if(cfg.ui===0)cfg.ui=.55;store();unlock(true);setTimeout(()=>{event('success',null,'ui',1);audioIndicator();},180);};audioIndicator();
 document.addEventListener('click',e=>{if(e.target.closest?.('button')&&!e.target.closest?.('[data-sound],#voiceTest')){if(performance.now()-lastUI>45){lastUI=performance.now();event('uiClick',null,'ui',.75);}}},true);
 function status(){return {context:ctx?.state||'unavailable',enabled:cfg.enabled,types:Object.keys(bank).length,variants:Object.keys(bank).filter(k=>!loopKeys.has(k)).length*8+loopKeys.size,embeddedVoices:modertonVoice.count,activeShots:shots.size,activeLoops:loops.size,cache:cache.size,decoded:decoded.size,...audit};}
 // One lightweight media graph, sharing the existing audio context and master limiter.
 const churchMediaGraphs=new WeakMap();
 function attachChurchMedia(element){
  if(!ctx||ctx.state!=='running'||!master)return null;
  const old=churchMediaGraphs.get(element);if(old)return old;
  let source=null,filter=null,level=null,delay=null,wet=null;
  try{
   filter=ctx.createBiquadFilter();filter.type='lowpass';filter.frequency.value=2200;filter.Q.value=.3;
   level=ctx.createGain();level.gain.value=0;
   delay=ctx.createDelay(.25);delay.delayTime.value=.135;
   wet=ctx.createGain();wet.gain.value=.035;
   filter.connect(level);level.connect(master);level.connect(delay);delay.connect(wet);wet.connect(master);
   source=ctx.createMediaElementSource(element);source.connect(filter);
   const context=ctx;
   const graph={context,mix(gain,cut,echo){const t=context.currentTime;for(const [p,v,tau] of [[level.gain,gain,.21],[filter.frequency,cut,.24],[wet.gain,echo,.26]]){p.cancelScheduledValues(t);p.setTargetAtTime(v,t,tau);}},dispose(){for(const node of [source,filter,level,delay,wet])try{node.disconnect();}catch{}}};
   churchMediaGraphs.set(element,graph);return graph;
  }catch(e){audit.errors++;audit.lastError='church audio: '+String(e);if(source)try{source.connect(master);}catch{}for(const node of [filter,level,delay,wet])try{node?.disconnect();}catch{}return null;}
 }
 return {tick,event,say,action,unlock,settings,silenceWorld,stopVoice,status,config:cfg,attachChurchMedia,previewAll(){if(!canPlay('ui'))return 0;for(const name in bank)for(let v=0;v<(loopKeys.has(name)?1:8);v++)make(name,v);return audit.generated;}};
})();

// 0.95: optional civic activities and city phone. Uses existing navigation, money and venues.
cityLife=(()=>{
 const finite=(v,d=0,max=1e9)=>Number.isFinite(v)?Math.max(0,Math.min(max,v)):d, esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), fmt=n=>Math.round(n).toLocaleString('ru-RU'), now=()=>day*1440+minutes, dayFmt=t=>`День ${Math.floor(t/1440)} · ${fmtNpcTime(Math.floor(t%1440))}`;
 const defaults=()=>({housing:null,loans:[],career:careerDefaults(),xp:0,meters:0,run:0,visits:{},districts:{},favorites:[],contacts:{},contactStars:[],daily:{day:0,counts:{},claimed:[]},weekly:{week:0,counts:{},claimed:false},streak:0,lastGoalDay:0,medals:[],delivery:null,deliveries:0,failed:0,ledger:[],budget:0,spendDay:0,spent:0,goal:0,reminders:[],itinerary:[],tourActive:false,tourDone:0,chatDay:{},litterDay:0,picked:[],bag:0,recycled:0,clubs:{library:0,gym:0,park:0},clubDays:{},volunteer:0});
 let s=defaults(),last={x:player.x,z:player.z},elapsed=0,tab='home',query='',filter='all',onlyOpen=false,nearLitter=null,noticeDay=0;
 // The career board uses the same buildings, hours, time and ledger as city life.
 const vacancies=[
  {id:'shop',b:auroraMarket,title:'Сотрудник магазина',rep:0,pay:115,desk:/^Касса №/,steps:[[/^Товары ·/, 'Сверить выкладку и остатки',18],[/^Касса №/,'Обслужить очередь',26],[/^Касса №/,'Закрыть кассовую ведомость',14]],question:'Цена на полке отличается от цены в кассе. Что делать?',answers:['Проверить ценник и уточнить цену у ответственного','Попросить покупателя уйти','Провести товар второй раз'],correct:0},
  {id:'cafe',b:mcdonalds,title:'Сотрудник ресторана',rep:0,pay:125,desk:/^Каса ·/,steps:[[/^Термінал самообслуговування/,'Проверить открытые заказы',16],[/^Каса ·/,'Собрать заказы по чекам',27],[/^Каса ·/,'Сверить выдачу за смену',15]],question:'Как проверить заказ перед выдачей?',answers:['По размеру пакета','Сверить состав и номер с чеком','По времени ожидания'],correct:1},
  {id:'office',b:skyline,title:'Помощник аналитика',rep:2,pay:165,desk:/^Стойка приёма$/,steps:[[/^Стойка приёма$/,'Получить задание',12],[/^Рабочий стол$/,'Проверить таблицу и собрать отчёт',32],[/^Стойка приёма$/,'Сдать отчёт администратору',14]],question:'В отчёте расходятся две цифры. Что сделать первым?',answers:['Выбрать большую','Убрать обе','Сверить исходные записи'],correct:2},
  {id:'bank',b:privatBank,title:'Сотрудник отделения',rep:4,pay:195,desk:/^Стойка обслуживания$/,steps:[[/^Стойка обслуживания$/,'Открыть журнал обращений',15],[/^Стойка обслуживания$/,'Разобрать заявки посетителей',30],[/^Стойка обслуживания$/,'Сверить журнал и закрыть смену',15]],question:'Как поступить с личными данными клиента?',answers:['Открывать только нужные документы для его обращения','Делиться ими с посетителями','Оставлять документы у стойки'],correct:0},
  {id:'city',b:cityHall,title:'Сотрудник приёмной',rep:6,pay:225,desk:/^Стойка приёма$/,steps:[[/^Стойка приёма$/,'Зарегистрировать новые обращения',16],[/^Рабочий стол$/,'Подготовить ответы и справки',32],[/^Стойка приёма$/,'Передать документы в канцелярию',16]],question:'Куда направить обращение, если его тема вне вашей компетенции?',answers:['В корзину','Зарегистрировать и передать в профильный отдел','Оставить без ответа'],correct:1}
 ];
 const cityContracts=[
  ['orientation','Освоиться в городе','Посетите три разных здания',3,95,2,()=>Object.keys(s.visits).length],
  ['network','Местные знакомства','Познакомьтесь с четырьмя разными жителями',4,115,2,()=>Object.keys(s.contacts).length],
  ['courier','Надёжный курьер','Доставьте две посылки в срок',2,150,2,()=>s.deliveries],
  ['cleanup','Чистый квартал','Сдайте пять предметов на переработку',5,120,2,()=>s.recycled],
  ['employee','Первые смены','Завершите три официальные смены',3,190,3,()=>Object.values(s.career.shifts).reduce((sum,n)=>sum+n,0)],
  ['mentor','Старший сотрудник','Отработайте семь смен в одной организации',7,330,4,()=>Math.max(0,...Object.values(s.career.shifts))]
 ];
 const vacancy=id=>vacancies.find(v=>v.id===id);
 function careerDefaults(){return {rep:0,claims:[],shifts:{},application:null,employee:null,shift:null,lastShiftDay:0};}
 function restoreCareer(value){
  const result=careerDefaults();
  if(!value||typeof value!=='object')return result;
  result.rep=Math.floor(finite(value.rep,0,10000));result.lastShiftDay=Math.floor(finite(value.lastShiftDay,0,day));
  result.claims=cityContracts.filter(([id])=>Array.isArray(value.claims)&&value.claims.includes(id)).map(([id])=>id);
  for(const {id} of vacancies){const n=Math.floor(finite(value.shifts?.[id],0,10000));if(n)result.shifts[id]=n;}
  const app=value.application,shift=value.shift;
  if(vacancy(value.employee))result.employee=value.employee;
  if(!result.employee&&app&&vacancy(app.id))result.application={id:app.id,passed:app.passed===true,retry:finite(app.retry)};
  if(result.employee&&shift?.id===result.employee&&Number.isInteger(shift.step)&&shift.step>=0&&shift.step<3&&Number.isFinite(shift.end)&&shift.end>now())result.shift={id:shift.id,step:shift.step,end:shift.end};
  return result;
 }
 const isCareerBuilding=b=>vacancies.some(v=>v.b===b);
 const rank=v=>(s.career.shifts[v.id]||0)>=7?2:(s.career.shifts[v.id]||0)>=3?1:0;
 const rankName=v=>['Стажёр','Сотрудник','Старший сотрудник'][rank(v)];
 const salary=v=>Math.round(v.pay*[1,1.2,1.45][rank(v)]);
 const site=v=>get('b'+v.b.id);
 function careerStation(v,pattern,o){
  return o&&o.building===v.b&&o.f===0&&pattern.test(o.name);
 }
 function careerNearby(v,pattern){
  if(buildingAt(player)!==v.b||player.floor!==0||player.stairActive)return false;
  return v.b.floors[0].objects.some(o=>careerStation(v,pattern,o)&&dist(player,o)<2.35&&visiblePoint(o,player));
 }
 function careerReply(text){notify(text);return false;}
 function handleCareer(action,id){
  const c=s.career;
  if(action==='careerClaim'){
   const goal=cityContracts.find(([key])=>key===id);
   if(!goal||c.claims.includes(id)||goal[6]()<goal[3])return false;
   c.claims.push(id);c.rep+=goal[5];reward(goal[4],'Задание: '+goal[1]);save();return true;
  }
  if(action==='careerCancel'){if(c.application){c.application=null;save();}return true;}
  if(action==='careerQuit'){if(c.shift)return careerReply('Сначала завершите текущую смену');c.employee=null;save();return true;}
  const v=vacancy(action==='careerAnswer'?c.application?.id:id);
  if(!v)return false;
  if(action==='careerApply'){
   if(c.employee||c.application||c.rep<v.rep)return careerReply('Проверьте условия вакансии');
   c.application={id:v.id,passed:false,retry:0};save();return careerReply('Отклик отправлен. Подойдите к стойке работодателя.');
  }
  const op=site(v);
  if(!opened(op))return careerReply('Организация закрыта · '+businessHours(v.b));
  if(action==='careerAnswer'||action==='careerSign'){
   const app=c.application;
   if(!app||app.id!==v.id||!careerNearby(v,v.desk))return careerReply('Подойдите к стойке работодателя на первом этаже');
   if(action==='careerAnswer'){
    if(app.passed||now()<app.retry)return false;
    if(Number(id)!==v.correct){app.retry=now()+20;save();return careerReply('Ответ не подошёл. Повтор через 20 игровых минут.');}
    app.passed=true;
   }else{
    if(!app.passed||c.employee)return false;
    c.employee=v.id;c.application=null;notify('Договор подписан. Можно начать первую оплачиваемую смену.');
   }
   save();return true;
  }
  if(c.employee!==v.id)return false;
  if(c.shift&&now()>=c.shift.end){c.shift=null;save();}
  if(action==='careerStart'){
   if(c.shift||c.lastShiftDay===day)return careerReply('Смена уже начата или отработана сегодня');
   if(!careerNearby(v,v.desk))return careerReply('Отметьтесь у стойки работодателя');
   const duration=v.steps.reduce((sum,step)=>sum+step[2],0),close=v.b.business?.close??1440;
   if(minutes+duration>=close)return careerReply('До закрытия недостаточно времени для смены');
   if(stats.energy<25||stats.food<20)return careerReply('Перед сменой поешьте и отдохните');
   c.lastShiftDay=day;c.shift={id:v.id,step:0,end:Math.min(day*1440+close,now()+180)};save();return true;
  }
  if(action!=='careerStep'||!c.shift)return false;
  const [pattern,label,length]=v.steps[c.shift.step];
  if(!careerNearby(v,pattern))return careerReply('Подойдите к рабочему месту на первом этаже');
  if(now()+length>=c.shift.end)return careerReply('На этот этап уже не хватает времени');
  if(stats.energy<12||stats.food<10)return careerReply('Сначала поешьте и отдохните');
  timeAdd(length);stats.energy=Math.max(0,stats.energy-5);stats.food=Math.max(0,stats.food-3);
  c.shift.step++;
  if(c.shift.step===v.steps.length){
   const pay=salary(v);c.shift=null;c.shifts[v.id]=(c.shifts[v.id]||0)+1;c.rep++;worked++;add('work');
   reward(pay,'Зарплата · '+v.title);notify('Смена завершена · +₴ '+pay+' · '+rankName(v));
  }else notify(label+' · выполнено');
  save();return true;
 }
 function careerObject(o){
  const c=s.career,v=vacancy(c.employee||c.application?.id);
  if(!v||!opened(site(v)))return false;
  const pattern=c.shift?v.steps[c.shift.step][0]:v.desk;
  if(!careerStation(v,pattern,o)||!careerNearby(v,pattern))return false;
  panel(`<h2>${esc(o.name)}</h2><div id="careerOptions"></div>`);
  const options=$('careerOptions');
  for(const [label,callback] of [['Работа и собеседование',()=>open('jobs')],['Обычные действия',()=>objectPanel(o,true)],['В игру',hidePanel]]){
   const button=document.createElement('button');button.textContent=label;button.onclick=callback;options.appendChild(button);
  }
  return true;
 }
 function careerMarker(m){
  const c=s.career,v=vacancy(c.employee||c.application?.id);
  if(paused||!v||player.floor!==0||buildingAt(player)!==v.b||!opened(site(v)))return '';
  if(c.employee&&!c.shift&&c.lastShiftDay===day)return '';
  const pattern=c.shift?v.steps[c.shift.step][0]:v.desk;
  let best=null,nearest=12;
  for(const o of v.b.floors[0].objects){
   if(!careerStation(v,pattern,o))continue;
   const d=dist(player,o);
   if(d>=nearest||!visiblePoint(o,player))continue;
   const point=project(m,o.x,v.b.floors[0].y+1.32,o.z);
   if(point){best=point;nearest=d;}
  }
  return best?`<div class="name civicMarker" style="left:${best[0]}px;top:${best[1]}px">${c.shift?'Рабочее место':c.application?'Собеседование':'Начало смены'}</div>`:'';
 }
 function careerMarkup(){
  const c=s.career,app=c.application,v=vacancy(c.employee||app?.id);
  if(c.employee&&v){
   const shift=c.shift,step=shift&&v.steps[shift.step],pattern=step?.[0]??v.desk;
   const station=v.b.floors[0].objects.find(o=>careerStation(v,pattern,o));
   return '<h3>Трудовой договор</h3>'+line(v.title,v.b.name+' · '+rankName(v)+' · ₴ '+salary(v)+' за смену',btn('Маршрут','nav',site(v)?.key))+
    line(step?step[1]:'Начать смену',step?'Этап '+(shift.step+1)+' из 3 · '+station?.name+' · до '+dayFmt(shift.end):'Этаж 1 · '+(station?.name||'стойка')+' · '+businessHours(v.b)+' · смен сегодня: '+Number(c.lastShiftDay===day),
    step?btn('Выполнить','careerStep',v.id,!careerNearby(v,pattern)):btn('Отметиться','careerStart',v.id,!careerNearby(v,pattern)||c.lastShiftDay===day)+btn('Уволиться','careerQuit'))+
    howTo([step?'На первом этаже найди рабочее место: '+(station?.name||'стойка')+'. Подойди к нему вплотную.':'Приди по рабочему адресу и на первом этаже отметься у стойки: '+(station?.name||'стойка')+'.',step?'Нажми E / «Действие» и выбери «Работа и собеседование» или открой «Работа» в телефоне. Нажми «Выполнить».':'Открой «Работа» в телефоне и нажми «Отметиться», или взаимодействуй со стойкой.','Выполни все 3 этапа до конца срока. Зарплата начисляется после последнего этапа.']);
  }
  if(app&&v){
   const near=careerNearby(v,v.desk)&&opened(site(v));
   return '<h3>Собеседование</h3>'+howTo(['Построй маршрут до организации и войди в рабочее время.','Оставайся на первом этаже. Найди стойку: '+(v.b.floors[0].objects.find(o=>careerStation(v,v.desk,o))?.name||'стойка работодателя')+'.','У стойки нажми E / «Действие» или открой «Работа» в телефоне. Ответь на вопрос и подпиши договор.'])+line(v.title,v.b.name+' · этаж 1 · '+businessHours(v.b),btn('Маршрут','nav',site(v)?.key)+btn('Отозвать','careerCancel'))+
    (app.passed?line('Собеседование пройдено','Подпишите договор на месте',btn('Подписать','careerSign',v.id,!near)):
     line(v.question,now()<app.retry?'Повтор после '+dayFmt(app.retry):'Ответьте у стойки работодателя',v.answers.map((answer,i)=>btn(answer,'careerAnswer',i,!near||now()<app.retry)).join('')));
  }
  return '<h3>Вакансии · репутация '+c.rep+'</h3>'+howTo(['Выбери вакансию и нажми «Откликнуться». Магазин и ресторан открыты сразу.','Приди по маршруту, пройди собеседование у стойки на первом этаже и подпиши договор.','Закрытые вакансии открываются за репутацию из городских заданий.'],btn('К заданиям','tab','goals'),'Как устроиться на работу')+vacancies.map(v=>line(v.title,v.b.name+' · ₴ '+v.pay+' за смену · '+businessHours(v.b)+(v.rep?' · репутация '+v.rep:''),btn('Откликнуться','careerApply',v.id,c.rep<v.rep))).join('');
 }
 const findHousing=id=>housingListings.find(h=>h.id===id);
 let housingGuest=null;
 function restoreHousing(value,ledger){
  if(!value||!findHousing(value.id)||!['rent','own'].includes(value.mode))return null;
  if(value.mode==='rent'&&(!Number.isInteger(value.until)||value.until<=day))return null;
  const unit=findHousing(value.id),legacy=Array.isArray(ledger)&&ledger.some(e=>e&&e.amount===-(value.mode==='own'?unit.price:unit.rent)&&e.label===(value.mode==='own'?'Покупка квартиры':'Аренда квартиры на 3 дня'));
  if(!Number.isInteger(value.acquiredDay)&&!legacy)return null;
  if(Number.isInteger(value.acquiredDay)&&(value.acquiredDay<1||value.acquiredDay>day))return null;
  return {id:value.id,mode:value.mode,acquiredDay:value.acquiredDay??day,until:value.mode==='rent'?value.until:0,guests:[...new Set(Array.isArray(value.guests)?value.guests.filter(id=>Number.isInteger(id)&&npcs.some(n=>n.id===id)):[])].slice(0,8)};
 }
 const activeHousing=()=>s.housing&&(s.housing.mode==='own'||day<s.housing.until)?findHousing(s.housing.id):null;
 function housingAccess(unit,actor){
  const owned=activeHousing();if(!unit||!owned||owned.id!==unit.id)return false;
  return actor===player||Boolean(housingGuest?.unit?.id===unit.id&&housingGuest.n===actor&&actor.task?.mode==='playerGuest'&&s.housing.guests.includes(actor.id));
 }
 function guestExit(unit,n){
  if(!unit||buildingAt(n)!==unit.b||n.floor!==unit.f||!housingInside(unit,n.x,n.z))return;
  const exit={x:unit.door.x-unit.side*.60,z:unit.door.z};
  const path=indoorRoute(unit.b,unit.f,n,exit);
  if(!path)return;
  releaseGates(n);n.task=null;n.path=path;n.arrived=false;n.seated=null;n.lying=null;
  n.think=0;n.state='Покидает квартиру';
 }
 function cancelGuest(){
  if(!housingGuest)return;
  const {unit,n}=housingGuest;housingGuest=null;
  if(n.task?.mode==='playerGuest'){releaseGates(n);n.task=null;n.path=[];n.arrived=false;n.think=0;}
  guestExit(unit,n);
 }
 function enforceHousing(){
  for(const unit of housingListings){
   const inside=p=>p&&housingInside(unit,p.x,p.z);
   for(const n of npcs){
    if(n.floor!==unit.f||!(inside(n)||inside(n.lying)||inside(n.seated))||housingAccess(unit,n)||n.liftRide||n.stairWalk)continue;
    // Check several free corridor points, not just one possibly blocked landing.
    const options=[];for(const dx of [.72,1.0,1.28,1.65])for(const dz of [0,.7,-.7,1.4,-1.4,2.1,-2.1,3,-3])options.push({x:unit.door.x-unit.side*dx,z:unit.door.z+dz});
    const free=p=>buildingAt(p)===unit.b&&!inside(p)&&!blocked(p.x,p.z,{...p,floor:unit.f},true)&&freeOfActors(n,p.x,p.z,unit.f,.52)&&!(player.floor===unit.f&&dist(player,p)<.55);
    const p=options.find(free);
    if(n.conversation)endConversation(n.conversation);
    releaseGates(n);n.path=[];n.task=null;n.arrived=false;n.seated=n.lying=null;n.activity=0;n.think=1+n.id%9*.15;n.state='Покидает частную квартиру';
    if(p){n.x=p.x;n.z=p.z;}
    else {const fallback=liftPoint(unit.b,unit.f);if(!inside(fallback)&&!blocked(fallback.x,fallback.z,{...fallback,floor:unit.f},true)){n.x=fallback.x;n.z=fallback.z;}}
    if(n.pose){Object.assign(n.pose,{x:n.x,rx:n.x,z:n.z,rz:n.z,walk:0,sit:0,sitTime:0,seat:null,lying:null});}updateCrowdCell(n);
   }
   if(player.floor===unit.f&&inside(player)&&!housingAccess(unit,player)){const p={x:unit.door.x-unit.side*.72,z:unit.door.z};if(!blocked(p.x,p.z,{...p,floor:unit.f},true)){player.x=p.x;player.z=p.z;}}
   if(!housingAccess(unit,player)){unit.door.target=0;unit.door.hold=0;unit.door.playerOpen=false;}
  }
 }
 function checkHousingGuest(){
  if(housingGuest){
   const {unit,n}=housingGuest;
   if(n.task?.mode!=='playerGuest'||!housingAccess(unit,n)||n.activity>=40){
    if(!n.liftRide&&!n.stairWalk)cancelGuest();
   }
  }
 }
 function inviteHousingGuest(unit,id){
  if(!housingAccess(unit,player)||!s.housing.guests.includes(id)||housingGuest)return false;
  const n=npcs.find(v=>v.id===id);
  if(!n||n.liftRide||n.stairWalk||n.path.some(p=>p.kind==='gateEnd'&&gateOwners.get(p.gate)===n))return false;
  if(n.work.building!==n.home.building&&minutes>=n.shiftStart&&minutes<n.shiftEnd){notify('Житель сейчас на смене');return false;}
  for(const p of homeCandidates(unit,'rest',0).slice(0,8)){
   if(!housingInside(unit,p.x,p.z)||!freeOfActors(n,p.x,p.z,unit.f,.65))continue;
   const task={id:'playerGuest',mode:'playerGuest',b:unit.b,f:unit.f,point:p,place:unit.b.place,state:'Идёт в гости',duration:40};
   const path=planCitizen(n,task);
   if(!path)continue;
   if(n.conversation)endConversation(n.conversation);
   releaseGates(n);n.task=task;n.path=path;n.arrived=false;n.activity=0;n.seated=null;n.lying=null;n.think=6;n.stuck=0;n.gridlock=0;
   housingGuest={unit,n};notify(n.name+' идёт в гости');return true;
  }
  return false;
 }
 function housingAction(action,key){
  const unit=findHousing(key),current=activeHousing(),record=s.housing;
  if(action==='housingRoute'){
   if(unit){const p=get('b'+unit.b.id);if(p)return routeTo({...p,name:housingName(unit)+' · этаж '+(unit.f+1),housing:unit});}
   return false;
  }
  if(action==='housingSleep'){
   const b=buildingAt(player),f=player.floor||0;
   const bed=b?.floors[f]?.objects.find(o=>nearbyBed(o,b,f));
   if(!bed){notify('Подойдите к кровати в спальне');return false;}
   const action=bed.actions.find(a=>a[2]===-1);if(!action)return false;doAction(action,{type:'object',building:b});return true;
  }
  if(action==='housingMortgage')return takeMortgage(unit,current);
  if(action==='housingBuy'||action==='housingRent'){
   if(!unit||current&&current!==unit||record?.mode==='own')return false;
   const buying=action==='housingBuy',price=buying?unit.price:unit.rent;
   if(cash<price){notify('Недостаточно наличных');return false;}
   if(!window.confirm((buying?'Купить':'Арендовать')+' квартиру за ₴ '+price+'?'))return false;
   cash-=price;money(-price,buying?'Покупка квартиры':'Аренда квартиры на 3 дня');
   s.housing={id:unit.id,acquiredDay:day,mode:buying?'own':'rent',until:buying?0:Math.max(day,record?.id===unit.id?record.until:0)+3,guests:record?.id===unit.id?(record.guests||[]):[]};
   enforceHousing();save();notify(buying?'Квартира куплена':'Аренда оплачена на 3 дня');return false;
  }
  if(action==='housingRelease'){
   if(!current)return false;
   if(s.loans.some(l=>l.kind==='mortgage'&&l.unit===current.id&&l.balance>0)){notify('Сначала погасите ипотеку');return false;}
   if(!window.confirm('Подтвердить освобождение квартиры?'))return false;
   if(record.mode==='own'){const payout=Math.floor(current.price*.6);cash+=payout;money(payout,'Продажа квартиры');}
   s.housing=null;cancelGuest();enforceHousing();save();return false;
  }
  if(!current)return false;
  const id=Number(key);
  if(!Number.isInteger(id)||!npcs.some(n=>n.id===id)||!s.contacts[id])return false;
  if(action==='housingAllow'&&!record.guests.includes(id)&&record.guests.length<8){record.guests.push(id);save();}
  if(action==='housingRevoke'&&record.guests.includes(id)){
   record.guests=record.guests.filter(v=>v!==id);
   if(housingGuest?.n.id===id&& !housingGuest.n.liftRide&&!housingGuest.n.stairWalk)cancelGuest();
   enforceHousing();save();
  }
  if(action==='housingInvite'&&!inviteHousingGuest(current,id))notify('Житель пока не может прийти. Попробуйте позже.');
  return false;
 }
 const loanTerms={credit:{days:10,fee:.10},mortgage:{days:30,fee:.15}};
 function restoreLoans(value){
  if(!Array.isArray(value))return [];
  return value.filter(l=>l&&['credit','mortgage'].includes(l.kind)&&Number.isInteger(l.principal)&&l.principal>0&&l.principal<=10000&&Number.isInteger(l.balance)&&l.balance>0&&l.balance<=Math.ceil(l.principal*(1+loanTerms[l.kind].fee))&&Number.isInteger(l.due)&&l.due>=1&&l.due<=1000100&&Number.isInteger(l.next)&&l.next>=1&&l.next<=1000100&&(l.kind!=='mortgage'||findHousing(l.unit))).slice(0,2).map(l=>({kind:l.kind,unit:l.kind==='mortgage'?l.unit:null,principal:l.principal,balance:l.balance,due:l.due,next:l.next,installment:Math.ceil(Math.ceil(l.principal*(1+loanTerms[l.kind].fee))/loanTerms[l.kind].days)}));
 }
 function debitLoan(amount,label){const fromBank=Math.min(bankBalance,amount);bankBalance-=fromBank;cash-=amount-fromBank;money(-amount,label);}
 function createLoan(kind,principal,unit=null){const t=loanTerms[kind],total=Math.ceil(principal*(1+t.fee));s.loans.push({kind,unit,principal,balance:total,due:day+t.days,next:day+1,installment:Math.ceil(total/t.days)});}
 function takeMortgage(unit,current){
  if(!unit||current&&current!==unit||s.housing?.mode==='own'||s.loans.some(l=>l.kind==='mortgage'))return false;
  const down=Math.ceil(unit.price*.25),principal=unit.price-down,total=Math.ceil(principal*1.15);
  if(cash+bankBalance<down){notify('Недостаточно средств для первого взноса');return false;}
  if(!window.confirm('Игровая ипотека: взнос ₴ '+down+', долг ₴ '+total+', 30 игровых дней. Подтвердить?'))return false;
  debitLoan(down,'Первый взнос ипотеки');createLoan('mortgage',principal,unit.id);
  s.housing={id:unit.id,mode:'own',acquiredDay:day,until:0,guests:[]};enforceHousing();save();notify('Квартира приобретена в ипотеку');return false;
 }
 function payLoan(l,amount){amount=Math.min(l.balance,Math.floor(amount),Math.floor(cash+bankBalance));if(amount<=0)return false;debitLoan(amount,l.kind==='credit'?'Погашение кредита':'Погашение ипотеки');l.balance-=amount;if(l.balance===0)s.loans=s.loans.filter(x=>x!==l);return true;}
 function loanTick(){let dirty=false;for(const l of [...s.loans]){if(day<l.next)continue;const due=Math.min(l.balance,day>=l.due?l.balance:l.installment*(day-l.next+1));if(cash+bankBalance<due)continue;if(payLoan(l,due)){l.next=day+1;dirty=true;}}if(dirty)save();}
 function loanAction(action,key){
  if(action==='loanTake'){const amount=Number(key);if(![300,600,1000].includes(amount)||s.loans.some(l=>l.kind==='credit')||!window.confirm('Игровой кредит ₴ '+amount+', вернуть ₴ '+Math.ceil(amount*1.10)+' за 10 игровых дней?'))return;createLoan('credit',amount);bankBalance+=amount;money(amount,'Выдача кредита','transfer');save();notify('Игровой кредит зачислен на счёт');return;}
  const l=s.loans.find(x=>x.kind===key);if(!l)return;
  if(action==='loanPay'){if(!payLoan(l,Math.min(l.installment,l.balance))){notify('Недостаточно средств');return;}save();}
  if(action==='loanClose'){if(cash+bankBalance<l.balance){notify('Недостаточно средств');return;}if(window.confirm('Погасить весь долг ₴ '+l.balance+'?')){payLoan(l,l.balance);save();}}
 }
 function loanMarkup(){return '<h3>Игровые кредиты и ипотека</h3><p>Платежи в игровые дни списываются со счёта, затем из наличных. Просрочка не увеличивает долг. Реальных денег нет.</p>'+s.loans.map(l=>line(l.kind==='credit'?'Кредит':'Ипотека','Остаток ₴ '+fmt(l.balance)+' · платёж ₴ '+fmt(Math.min(l.installment,l.balance))+' · срок до дня '+l.due+(day>=l.next?' · платёж ожидается':''),btn('Внести платёж','loanPay',l.kind,cash+bankBalance<1)+btn('Погасить','loanClose',l.kind,cash+bankBalance<l.balance))).join('')+(s.loans.some(l=>l.kind==='credit')?'': [300,600,1000].map(v=>line('Кредит ₴ '+v,'Всего ₴ '+Math.ceil(v*1.10)+' · 10 дней',btn('Оформить','loanTake',v))).join(''))+btn('Выбрать ипотеку','tab','housing');}
 const housingName=unit=>unit.b.name+' · квартира №'+unit.number;
 function housingMarkup(){
  const unit=activeHousing(),record=s.housing,b=buildingAt(player),f=player.floor||0;
  const bed=b?.floors[f]?.objects.find(o=>nearbyBed(o,b,f));
  const rest=bed?btn('Поспать до утра','housingSleep'):'';
  if(!unit)return rest+'<h3>У вас нет купленной или арендованной квартиры</h3><p>Свободные квартиры пустуют. Отдых доступен у кровати в любой доступной спальне.</p><h3>Свободные квартиры</h3>'+
   (record?.mode==='rent'?'<p>Срок аренды истёк. Квартиру можно снять снова.</p>':'')+
   housingListings.map(h=>line(housingName(h),'Этаж '+(h.f+1)+' · купить ₴ '+h.price+' · 3 дня аренды ₴ '+h.rent,
    btn('Маршрут','housingRoute',h.id)+btn('Снять','housingRent',h.id,cash<h.rent)+btn('Купить','housingBuy',h.id,cash<h.price)+btn('Ипотека · взнос ₴ '+Math.ceil(h.price*.25),'housingMortgage',h.id,cash+bankBalance<Math.ceil(h.price*.25)))).join('');
 const guestRows=Object.keys(s.contacts).map(Number).filter(id=>npcs.some(n=>n.id===id)).sort((a,b)=>Number(record.guests.includes(b))-Number(record.guests.includes(a))).slice(0,60);
  return '<h3>Моя квартира</h3>'+line(housingName(unit),'Этаж '+(unit.f+1)+' · '+(record.mode==='own'?'Собственность':'Аренда до начала дня '+record.until),
   btn('Маршрут','housingRoute',unit.id) +rest+(record.mode==='rent'?btn('Продлить · ₴ '+unit.rent,'housingRent',unit.id,cash<unit.rent)+btn('Выкупить · ₴ '+unit.price,'housingBuy',unit.id,cash<unit.price)+btn('В ипотеку','housingMortgage',unit.id,cash+bankBalance<Math.ceil(unit.price*.25)):''))+
   howTo(['Дойди до дома по маршруту. Если квартира выше первого этажа, вызови лифт.','Найди дверь «Квартира №'+unit.number+'» и нажми E или «Действие».','Разреши доступ знакомому ниже. Кнопка «Пригласить» отправит его в гости, если он свободен.'],'','Как попасть домой')+
   '<h3>Гости · '+record.guests.length+'/8</h3>'+
   (guestRows.length?guestRows.map(id=>{const allowed=record.guests.includes(id),n=npcs.find(o=>o.id===id);return line(n.name,allowed?'Есть доступ':'Доступ закрыт',allowed?btn('Пригласить','housingInvite',id,!!housingGuest)+btn('Отозвать доступ','housingRevoke',id):btn('Разрешить','housingAllow',id,record.guests.length>=8));}).join(''):'<p>Сначала поговори с жителем, чтобы добавить его в знакомые.</p>')+
   `<details class="city95tutorial"><summary>${record.mode==='own'?'Продать квартиру':'Завершить аренду'}</summary>${btn(record.mode==='own'?'Продать за ₴ '+Math.floor(unit.price*.6):'Завершить без возврата оплаты','housingRelease')}</details>`;
 }
 const nums=['xp','meters','run','streak','lastGoalDay','deliveries','failed','budget','spendDay','spent','goal','tourDone','litterDay','bag','recycled','volunteer'];
 function restore(v){cancelGuest();s=defaults();if(v&&typeof v==='object'){
  s.career=restoreCareer(v.career);s.housing=restoreHousing(v.housing,v.ledger);s.loans=restoreLoans(v.loans);
  for(const k of nums)s[k]=finite(v[k]);
  for(const k of ['visits','districts','contacts','clubs','clubDays','chatDay'])if(v[k]&&typeof v[k]==='object'&&!Array.isArray(v[k]))for(const [id,val] of Object.entries(v[k]).slice(0,500))if(/^[\w:-]{1,50}$/.test(id)&&Number.isFinite(val))s[k][id]=finite(val);
  for(const k of ['favorites','contactStars','medals','picked','itinerary'])if(Array.isArray(v[k]))s[k]=[...new Set(v[k].filter(x=>typeof x==='string'&&x.length<80))].slice(0,k==='itinerary'?5:500);
  for(const [k,key] of [['daily','day'],['weekly','week']])if(v[k]&&typeof v[k]==='object'){s[k][key]=finite(v[k][key]);for(const c of ['walk','visit','chat','work','clean','delivery','park','read','sport'])s[k].counts[c]=finite(v[k].counts?.[c]);s[k].claimed=k==='daily'?(Array.isArray(v[k].claimed)?v[k].claimed.filter(x=>typeof x==='string').slice(0,3):[]):v[k].claimed===true;}
  if(Array.isArray(v.ledger))s.ledger=v.ledger.filter(e=>e&&Number.isFinite(e.amount)&&Number.isFinite(e.at)&&typeof e.label==='string').slice(-100).map(e=>({amount:Math.max(-1e9,Math.min(1e9,e.amount)),at:finite(e.at),label:e.label.slice(0,80),kind:e.kind==='transfer'?'transfer':'cash'}));
  if(Array.isArray(v.reminders))s.reminders=v.reminders.filter(e=>e&&typeof e.text==='string'&&Number.isFinite(e.at)&&e.at>=now()).slice(0,12).map(e=>({text:e.text.slice(0,70),at:finite(e.at)}));
  s.tourActive=v.tourActive===true&&s.itinerary.length>0;const d=v.delivery;if(d&&typeof d.source==='string'&&typeof d.dest==='string'&&Number.isFinite(d.until)&&Number.isFinite(d.reward)&&['pickup','drop'].includes(d.stage))s.delivery={source:d.source,dest:d.dest,until:finite(d.until),reward:finite(d.reward,0,180),stage:d.stage};
 }last={x:player.x,z:player.z};roll();}
 function roll(){if(s.daily.day!==day){s.daily={day,counts:{},claimed:[]};s.chatDay={};if(s.lastGoalDay<day-1)s.streak=0;}const w=Math.floor((day-1)/7)+1;if(s.weekly.week!==w)s.weekly={week:w,counts:{},claimed:false};if(s.spendDay!==day){s.spendDay=day;s.spent=0;}if(s.litterDay!==day){s.litterDay=day;s.picked=[];}}
 function add(k,n=1){roll();for(const p of [s.daily,s.weekly])p.counts[k]=(p.counts[k]||0)+n;}
 function xp(n){s.xp+=n;}
 function money(amount,label,kind='cash'){roll();if(!Number.isFinite(amount)||!amount)return;s.ledger.push({at:now(),amount,label:String(label).slice(0,80),kind});if(s.ledger.length>100)s.ledger.shift();if(kind==='cash'&&amount<0){const old=s.spent;s.spent-=amount;if(s.budget>0&&old<s.budget&&s.spent>=s.budget)notify('Городской телефон: дневной бюджет исчерпан');}}
 function reward(n,label){cash+=n;money(n,label);xp(Math.max(5,Math.round(n/3)));}
 const directory=()=>cityMapData().map((p,i)=>({...p,key:p.building?'b'+p.building.id:'p'+i}));
 const get=k=>directory().find(p=>p.key===k), name=k=>get(k)?.name||'Неизвестное место';
 const opened=p=>!!p&&(!p.building?.business||publicHours(p.building));
 function at(p){return !!p&&(p.building?buildingAt(player)===p.building:!buildingAt(player)&&dist(player,p.destination)<2.5);}
 function routeTo(p){if(!p)return false;selectMapPin({...p});hidePanel();notify('Маршрут: '+p.name);return true;}
 function navigate(k){return routeTo(get(k));}
 const district=()=>player.x>95?'Восточный деловой район':(player.z<0?'Северный':'Южный')+' '+(player.x<0?'запад':'восток');
 const districtKey=()=>player.x>95?'east':(player.z<0?'n':'s')+(player.x<0?'w':'e');
 const dailySets=[[['walk','Пройти пешком 120 м',120,45],['visit','Посетить 2 здания',2,35],['chat','Поговорить с 2 жителями',2,30]],[['walk','Пройти 180 м',180,50],['park','Посетить парк',1,30],['clean','Сдать 2 предмета на переработку',2,45]],[['delivery','Завершить доставку',1,60],['chat','Поговорить с жителем',1,20],['walk','Пройти 100 м',100,30]]];
 const goals=()=>dailySets[(day-1)%dailySets.length];
 const medals=[['walk','Первый километр',()=>s.meters>=1000],['tour','Путешественник',()=>s.tourDone>=1],['city','Пять адресов',()=>Object.keys(s.visits).length>=5],['social','Пять знакомых',()=>Object.keys(s.contacts).length>=5],['deliver','Курьер',()=>s.deliveries>=3],['green','Чистый город',()=>s.recycled>=10],['week','Семь дней подряд',()=>s.streak>=7],['club','Городской клуб',()=>Object.values(s.clubs).reduce((a,b)=>a+b,0)>=5],['district','Весь Джонсон',()=>Object.keys(s.districts).length>=5],['save','Копилка',()=>s.goal>0&&bankBalance>=s.goal]];
 function checkMedals(){for(const [key,label,test] of medals)if(!s.medals.includes(key)&&test()){s.medals.push(key);xp(35);notify('Достижение: '+label);cityAudio?.event('success',null,'ui',.6);}}
 function claim(key){roll();const g=goals().find(g=>g[0]===key);if(!g||s.daily.claimed.includes(key)||(s.daily.counts[key]||0)<g[2])return false;s.daily.claimed.push(key);s.career.rep++;reward(g[3],'Ежедневная цель: '+g[1]);if(s.daily.claimed.length===3&&s.lastGoalDay!==day){s.streak=s.lastGoalDay===day-1?s.streak+1:1;s.lastGoalDay=day;xp(25);}save();return true;}
 function claimWeek(){roll();if(s.weekly.claimed||(s.weekly.counts.walk||0)<800||(s.weekly.counts.delivery||0)<2||(s.weekly.counts.clean||0)<5)return false;s.weekly.claimed=true;s.career.rep+=3;reward(300,'Недельный вызов');save();return true;}
 function moved(m,running){if(m<=0||m>2)return;s.meters+=m;if(running)s.run+=m;add('walk',m);}
 function contact(n){if(!n||!Number.isInteger(n.id)||!npcs.includes(n))return;let k=String(n.id);s.contacts[k]=(s.contacts[k]||0)+1;if(s.chatDay[k]!==day){s.chatDay[k]=day;add('chat');}if(s.contacts[k]===1)xp(8);}
 function visit(b){if(!b)return;const k='b'+b.id;if(s.visits[k]!==day){if(!s.visits[k])xp(10);s.visits[k]=day;add('visit');}}
 function action(label,cost,p){if(p.type==='work')add('work');if(/почитать|книг/i.test(label))add('read');if(/трениров/i.test(label))add('sport');}
 function jobs(){const candidates=directory().filter(p=>p.building?.business&&opened(p));const sources=candidates.filter(p=>['shop','food','bank','civic','work','library'].includes(p.type));return sources.flatMap((a,i)=>{const others=candidates.filter(b=>b.key!==a.key&&dist(a,b)>25);if(!others.length)return [];const b=others[(i*3+day)%others.length];return [{source:a.key,dest:b.key,reward:Math.round(45+dist(a,b)*.42),until:now()+180,stage:'pickup'}];}).slice(0,6);}
 function accept(i){if(s.delivery)return false;const j=jobs()[i];if(!j)return false;s.delivery=j;save();return true;}
 function courier(){const d=s.delivery;if(!d)return false;if(now()>d.until){s.delivery=null;s.failed++;save();notify('Срок доставки истёк');return false;}const p=get(d.stage==='pickup'?d.source:d.dest);if(!at(p)||!opened(p)){notify('Подойдите внутрь открытого заведения');return false;}if(d.stage==='pickup'){d.stage='drop';const stop=activeDeliveryStop();if(stop)selectMapPin({...stop});save();notify('Посылка получена. Следуй к получателю.');return true;}s.delivery=null;s.deliveries++;add('delivery');reward(d.reward,'Доставка: '+p.name);save();notify('Доставка завершена · +₴ '+d.reward);return true;}
 // A deterministic set of collectible points near actual city bins. No extra NPCs or geometry.
 let litterCache=null;function litter(){if(litterCache?.day===day)return litterCache.points;const pts=[];for(let i=0;i<publicBins.length;i++){const bin=publicBins[i];if((i+day)%3===0)continue;for(let j=0;j<8;j++){const a=(i*2.4+j*Math.PI/4+day*.2),p={x:bin.x+Math.cos(a)*1.3,z:bin.z+Math.sin(a)*1.3};if(cityBounds(p.x,p.z)&&!buildingAt(p)&&!onRoad(p.x,p.z)&&!blocked(p.x,p.z,{...p,floor:0},true)){pts.push({...p,key:'l'+i,bin:i,name:'Мусор для переработки'});break;}}if(pts.length>=18)break;}litterCache={day,points:pts};return pts;}
 function nearestLitter(){return litter().filter(p=>!s.picked.includes(p.key)).reduce((a,p)=>!a||dist(player,p)<dist(player,a)?p:a,null);}
 function collect(){roll();const p=nearestLitter();if(!p||buildingAt(player)||dist(player,p)>1.8||s.bag>=8)return false;s.picked.push(p.key);s.bag++;xp(2);save();cityAudio?.event('trash',player,'world',.6,8);notify('Подобрано · '+s.bag+'/8');return true;}
 function binNearby(){return !buildingAt(player)&&publicBins.some(b=>dist(player,b)<2.1);}
 function recycle(){if(!binNearby()||!s.bag)return false;const n=s.bag;s.bag=0;s.recycled+=n;add('clean',n);reward(n*8,'Переработка отходов');save();cityAudio?.event('trash',player,'world',.7,8);notify('Сдано: '+n+' · +₴ '+n*8);return true;}
 function nearestBin(){return publicBins.reduce((a,b)=>!a||dist(player,b)<dist(player,a)?b:a,null);}
 function club(k){const b=buildingAt(player),park=parkAt(player);if(k==='library'&&(!b||b.type!=='library'||!publicHours(b))||k==='gym'&&(!b||b.type!=='gym'||!publicHours(b))||k==='park'&&!park||k==='volunteer'&&(!b?.civic||!publicHours(b))||!['library','gym','park','volunteer'].includes(k))return false;if(s.clubDays[k]===day)return false;
  if(k==='gym'&&(stats.energy<25||stats.food<20)){notify('Сначала отдохните и поешьте');return false;}
  s.clubDays[k]=day;if(k==='volunteer'){s.volunteer++;timeAdd(30);stats.energy=clamp(stats.energy-5,0,100);reward(35,'Помощь городской администрации');}else{s.clubs[k]=(s.clubs[k]||0)+1;xp(15);timeAdd(k==='park'?20:30);stats.mood=clamp(stats.mood+(k==='gym'?18:12),0,100);if(k==='gym'){stats.energy=clamp(stats.energy-12,0,100);stats.hygiene=clamp(stats.hygiene-6,0,100);add('sport');}if(k==='library')add('read');if(k==='park')stats.energy=clamp(stats.energy+8,0,100);}save();notify('Занятие завершено');return true;}
 function tick(dt){elapsed+=dt;if(elapsed<.45)return;elapsed=0;roll();checkHousingGuest();loanTick();enforceHousing();const b=buildingAt(player);if(b)visit(b);const dk=districtKey();if(!s.districts[dk]){s.districts[dk]=day;xp(12);}const p=parkAt(player);if(p&&s.clubDays.parkVisit!==day){s.clubDays.parkVisit=day;add('park');}
  if(s.career.shift&&now()>=s.career.shift.end){s.career.shift=null;save();notify('Рабочая смена закончилась до сдачи всех этапов');}
  if(s.delivery&&now()>s.delivery.until){s.delivery=null;s.failed++;notify('Срок доставки истёк');}
  if(s.tourActive&&s.itinerary.length&&at(get(s.itinerary[0]))){const done=s.itinerary.shift();xp(6);if(s.itinerary.length){selectMapPin(get(s.itinerary[0]));notify('Точка посещена · следующая: '+name(s.itinerary[0]));}else{s.tourActive=false;s.tourDone++;xp(20);notify('Маршрут завершён: все точки посещены');}save();}
  const due=s.reminders.filter(r=>r.at<=now());if(due.length){s.reminders=s.reminders.filter(r=>r.at>now());notify('Напоминание: '+due.map(r=>r.text).join(' · '));}
  checkMedals();nearLitter=buildingAt(player)?null:nearestLitter();const q=$('cityQuick');if(q){const ready=nearLitter&&dist(player,nearLitter)<=1.8&&s.bag<8,drop=binNearby()&&s.bag>0;const stop=activeDeliveryStop(),deliveryReady=at(stop)&&opened(stop);q.hidden=!deliveryReady&&!ready&&!drop;q.textContent=deliveryReady?(s.delivery.stage==='pickup'?'Забрать посылку':'Передать посылку'):drop?'Сдать мусор · '+s.bag:'Подобрать мусор';q.dataset.action=deliveryReady?'courier':drop?'recycle':'collect';}
 }
 let trashBuffer=null,trashSignature='',trashCount=0;
 function renderLitter(){if(fallback)return;const sig=day+':'+s.picked.join(',');if(sig!==trashSignature){trashSignature=sig;const out=[];for(const p of litter())if(!s.picked.includes(p.key)){const y=groundHeight(p.x,p.z),i=p.bin%3,rot=(p.bin*1.7+day)%6.28;if(i===0){box(p.x,y+.027,p.z,.22,.045,.15,rgb('eee8d4'),0,out,rot);box(p.x+.035,y+.052,p.z-.028,.09,.026,.07,rgb('c8c7bb'),0,out,rot+.6);}else if(i===1){box(p.x,y+.048,p.z,.25,.09,.085,rgb('699b7c'),0,out,rot);box(p.x+Math.cos(rot)*.14,y+.048,p.z+Math.sin(rot)*.14,.054,.07,.052,rgb('e9e7c9'),0,out,rot);box(p.x,y+.095,p.z,.095,.009,.086,rgb('e6dca8'),0,out,rot);}else{box(p.x,y+.053,p.z,.17,.10,.11,rgb('af5651'),0,out,rot);box(p.x,y+.108,p.z,.17,.01,.11,rgb('bfc3c3'),0,out,rot);}}if(!trashBuffer)trashBuffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,trashBuffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(out),gl.DYNAMIC_DRAW);trashCount=out.length;}if(trashCount)draw(trashBuffer,trashCount);}
 function flatLitter(){for(const p of litter())if(!s.picked.includes(p.key)){ctx.fillStyle=p.bin%3===0?'#e9e3c9':p.bin%3===1?'#75aa83':'#b85c53';ctx.fillRect(p.x-.11,p.z-.08,.22,.16);}}
 function marker(m,building){
  if(paused||fallback||building||!nearLitter||dist(player,nearLitter)>16)return '';
  if(!speechClear({...nearLitter,floor:0},player)||!visiblePoint(nearLitter,player))return '';
  const point=project(m,nearLitter.x,groundHeight(nearLitter.x,nearLitter.z)+.35,nearLitter.z);
  return point?`<div class="name civicMarker" style="left:${point[0]}px;top:${point[1]}px">♻ Подобрать мусор</div>`:'';
 }
 const btn=(label,act,arg='',disabled=false)=>`<button data-city-act="${act}" data-arg="${esc(arg)}" ${disabled?'disabled':''}>${esc(label)}</button>`, line=(title,detail,actions='')=>`<article class="city95row"><div><b>${esc(title)}</b><small>${esc(detail)}</small></div><div class="city95actions">${actions}</div></article>`, bar=(n,max)=>`<div class="city95bar"><i style="width:${clamp(n/max*100,0,100)}%"></i></div>`;
 function howTo(steps,actions='',title='Как выполнить'){
  return `<details class="city95tutorial"><summary>${esc(title)}</summary><ol>${steps.map(step=>`<li>${esc(step)}</li>`).join('')}</ol>${actions}</details>`;
 }
 function tutorial(key){
  const guides={
   walk:[['Выйди на улицу и иди пешком по тротуарам.','Счётчик обновляется по пройденным метрам.']],
   orientation:[['Зайди внутрь трёх разных зданий. Подойдут магазин, библиотека или кафе.','Посещение засчитывается при входе. Затем вернись за наградой.'],btn('К новому зданию','tutorialNav','newBuilding')],
   visit:[['Зайди внутрь нужного количества разных зданий за текущий игровой день.','Повторный вход в то же здание сегодня не добавит прогресс.'],btn('К следующему зданию','tutorialNav','dailyBuilding')],
   network:[['Подойди к жителю на улице или в парке. Нажми E или «Действие», когда появится «Поговорить».','Выбери реплику и познакомься так с четырьмя разными жителями.'],btn('К парку','tutorialNav','park')],
   chat:[['Подойди к жителю и нажми E или «Действие». Выбери реплику в диалоге.','Для счётчика за день выбирай разных жителей.'],btn('К парку','tutorialNav','park')],
   park:[['Построй маршрут до парка и зайди внутрь его территории.','Как только появится название парка, посещение засчитается.'],btn('К ближайшему парку','tutorialNav','park')],
   courier:[['Открой курьерскую службу и нажми «Принять» у заказа. Договор и репутация не нужны.','Войди в первое заведение и нажми «Забрать посылку».','Войди в заведение получателя и нажми «Передать посылку» до конца срока.'],btn('Открыть заказы','tab','courier')],
   cleanup:[['Нажми «Найти мусор». Подойди к предмету и нажми F или «Подобрать мусор».','Дойди до урны по кнопке «К урне» и нажми F или «Сдать мусор».','В задания засчитывается именно сдача, а не подбор.'],btn('Найти мусор','litterNav','',!nearestLitter())+btn('К урне','binNav')],
   employee:[['В разделе «Работа» выбери вакансию и отправь отклик.','Приди к стойке в рабочее время, пройди собеседование и подпиши договор.','Отметься у стойки, выполни все три этапа и получи зарплату. Повтори в другой игровой день.'],btn('Открыть вакансии','tab','jobs')],
   mentor:[['Устройся на работу и заверши семь оплаченных смен у одного работодателя.','После третьей и седьмой смены должность и оплата повышаются автоматически.'],btn('Открыть договор','tab','jobs')]
  };
  const aliases={delivery:'courier',clean:'cleanup'};
  const guide=guides[aliases[key]||key];
  return guide?howTo(...guide):'';
 }
 function tutorialDestination(key){
  const candidates=directory().filter(p=>{
   if(key==='park')return p.type==='park';
   if(!p.building||!opened(p))return false;
   return key==='dailyBuilding'?s.visits[p.key]!==day:!s.visits[p.key];
  });
  return candidates.sort((a,b)=>dist(player,a.destination)-dist(player,b.destination))[0];
 }
 function activeDeliveryStop(){
  const d=s.delivery;
  return d&&get(d.stage==='pickup'?d.source:d.dest);
 }
 function courierMarkup(){
  const d=s.delivery,p=activeDeliveryStop();
  const guide=howTo(['Выбери заказ и нажми «Принять». Можно начать сразу.','Маршрут приведёт к отправителю. Войди внутрь и нажми «Забрать посылку» на экране или в телефоне.','После получения посылки маршрут переключится на получателя. Войди внутрь и нажми «Передать посылку».','Уложись в срок, указанный в заказе. Оплата поступит после передачи.'],'','Как стать курьером');
  return `<h3>Курьерская служба</h3>${guide}${d?line(d.stage==='pickup'?'1 из 2 · Забрать посылку':'2 из 2 · Передать посылку',
   (p?.name||'Точка доставки')+' · '+businessHours(p?.building)+' · до '+dayFmt(d.until)+' · ₴ '+d.reward,
   btn(d.stage==='pickup'?'К отправителю':'К получателю','nav',p?.key)+btn(d.stage==='pickup'?'Забрать посылку':'Передать посылку','courier','',!at(p)||!opened(p))+btn('Отменить','cancel')):
   jobs().map((j,i)=>line(name(j.source)+' → '+name(j.dest),'₴ '+j.reward+' · 3 игровых часа',btn('Принять','accept',i))).join('')||'<p>Заказов пока нет. Зайди сюда, когда заведения откроются.</p>'}
   <p>Доставлено: ${s.deliveries} · не выполнено: ${s.failed}</p>${btn('К вакансиям','tab','jobs')}`;
 }
 const tabs=[['home','Профиль'],['housing','Жильё'],['goals','Цели'],['map','Места'],['jobs','Работа'],['courier','Курьер'],['clubs','Досуг'],['money','Финансы'],['social','Связи'],['news','Город']];
 function body(){roll();if(tab==='housing')return housingMarkup();if(tab==='home')return `<div class="city95hero"><span>ДЖОНСОН · ШТАТ МОДЕРТОН</span><h2>Уровень ${1+Math.floor(s.xp/100)}</h2><p>${fmt(s.xp)} XP · ${fmt(s.xp%100)}/100 до следующего уровня</p>${bar(s.xp%100,100)}</div><div class="city95tiles">${[['Пешком',fmt(s.meters)+' м'],['Бегом',fmt(s.run)+' м'],['Адреса',Object.keys(s.visits).length+' / '+buildings.length],['Районы',Object.keys(s.districts).length+' / 5'],['Доставки',s.deliveries],['Серия дней',s.streak]].map(([a,b])=>`<div><small>${a}</small><strong>${b}</strong></div>`).join('')}</div><h3>Достижения · ${s.medals.length}/${medals.length}</h3>${medals.map(([k,n])=>line(n,s.medals.includes(k)?'Получено · 35 XP':'В процессе')).join('')}<h3>Печати посещений</h3>${Object.keys(s.visits).length?Object.entries(s.visits).map(([k,d])=>line(name(k),'Последний визит: день '+d,btn('Маршрут','nav',k))).join(''):'<p>Зайдите в любое здание, чтобы получить печать.</p>'}`;
 if(tab==='goals')return `<h3>Городские задания · репутация ${s.career.rep}</h3>${cityContracts.map(([id,title,description,target,pay,rep,count])=>{const done=s.career.claims.includes(id),n=count();return line(title,description+' · '+Math.min(n,target)+'/'+target+' · ₴ '+pay+' · +'+rep+' репутации',btn(done?'Получено':'Забрать','careerClaim',id,done||n<target))+bar(n,target)+tutorial(id);}).join('')}<h3>Ежедневные задания · день ${day}</h3>${goals().map(([k,label,target,pay])=>{const count=s.daily.counts[k]||0,claimed=s.daily.claimed.includes(k);return line(label,`${fmt(Math.min(count,target))}/${target} · ₴ ${pay}`,btn(claimed?'Получено':'Забрать','claim',k,claimed||count<target))+bar(count,target)+tutorial(k);}).join('')}<p>Серия: ${s.streak} дней. Выполняйте все три задания каждый игровой день.</p><h3>Недельный вызов · неделя ${s.weekly.week}</h3>${line('800 м пешком',fmt(s.weekly.counts.walk||0)+' / 800')+tutorial('walk')+line('2 доставки',(s.weekly.counts.delivery||0)+' / 2')+tutorial('delivery')+line('5 предметов на переработку',(s.weekly.counts.clean||0)+' / 5')+tutorial('clean')}${btn(s.weekly.claimed?'Награда получена':'Получить ₴ 300','week','',s.weekly.claimed||(s.weekly.counts.walk||0)<800||(s.weekly.counts.delivery||0)<2||(s.weekly.counts.clean||0)<5)}`;
 if(tab==='map'){let list=directory().filter(p=>(filter==='all'||filter==='fav'&&s.favorites.includes(p.key)||p.type===filter)&&(!onlyOpen||opened(p))&&p.name.toLowerCase().includes(query.toLowerCase()));return `<div class="city95tools"><input id="citySearch" placeholder="Поиск места" value="${esc(query)}"><select id="cityFilter">${[['all','Все места'],['fav','Избранное'],...Object.entries(cityMapTypes).map(([k,v])=>[k,v.label])].map(([k,v])=>`<option value="${k}" ${k===filter?'selected':''}>${esc(v)}</option>`).join('')}</select><label><input id="cityOpen" type="checkbox" ${onlyOpen?'checked':''}> Только открытые</label></div>${btn('Применить','filter')}${btn('Домой','homeRoute')}${btn('Ближайшее открытое','nearest')}<h3>Маршрут из нескольких точек · ${s.itinerary.length}/5${s.tourActive?" · активен":""}</h3>${s.itinerary.map(k=>line(name(k),'Следующая остановка',btn('Убрать','tourRemove',k))).join('')}${btn('Начать маршрут','tourStart','',!s.itinerary.length)}${btn('Очистить','tourClear','',!s.itinerary.length)}<h3>Справочник · ${list.length}</h3>${list.sort((a,b)=>dist(player,a)-dist(player,b)).map(p=>line(p.name,`${opened(p)?'Открыто':'Закрыто'} · ${fmt(dist(player,p))} м${p.building?.business?' · '+businessHours(p.building):''}`,btn('Идти','nav',p.key)+btn(s.favorites.includes(p.key)?'★':'☆','favorite',p.key)+btn('+ Маршрут','tourAdd',p.key,s.itinerary.includes(p.key)||s.itinerary.length>=5))).join('')}`;}
 if(tab==='courier')return courierMarkup();
 if(tab==='jobs'){const l=nearestLitter();return `<h3>Быстрый старт</h3>${line('Стать курьером','Заказы доступны сразу',btn('Открыть заказы','tab','courier'))}${careerMarkup()}<h3>Чистый город</h3>${tutorial('clean')}${line('Сбор на переработку',`${s.bag}/8 в сумке · сдано ${s.recycled}`,btn('Найти мусор','litterNav','',!l)+btn('Подобрать','collect','',!l||dist(player,l)>1.8||!!buildingAt(player)||s.bag>=8))}${line('Пункт сбора','₴ 8 за предмет',btn('К урне','binNav')+btn('Сдать','recycle','',!binNearby()||!s.bag))}`;}
 if(tab==='clubs')return `<h3>Городские клубы</h3>${[['library','Читательский клуб','Чтение в библиотеке · 30 мин',p=>p.building?.type==='library'],['gym','Спортивный клуб','Лёгкое занятие · 30 мин',p=>p.building?.type==='gym'],['park','Клуб прогулок','Отдых в парке · 20 мин',p=>p.type==='park'],['volunteer','Волонтёрство','Помощь в администрации · 30 мин · ₴ 35',p=>p.building?.civic]].map(([k,n,d,f])=>{let p=directory().filter(f).sort((a,b)=>dist(player,a)-dist(player,b))[0];return line(n,d+' · посещений '+(k==='volunteer'?s.volunteer:s.clubs[k]||0),btn('Маршрут','nav',p?.key,!p)+btn(s.clubDays[k]===day?'Сегодня выполнено':'Участвовать','club',k,s.clubDays[k]===day));}).join('')}<p>Для участия нужно прийти на место. Каждое занятие доступно один раз в игровой день.</p>`;
 if(tab==='money')return loanMarkup()+`<div class="city95tiles"><div><small>Наличные</small><strong>₴ ${fmt(cash)}</strong></div><div><small>Банк</small><strong>₴ ${fmt(bankBalance)}</strong></div><div><small>Расходы сегодня</small><strong>₴ ${fmt(s.spent)}</strong></div><div><small>Дневной лимит</small><strong>${s.budget?'₴ '+fmt(s.budget):'Не задан'}</strong></div></div><h3>Бюджет и цель накопления</h3><label>Лимит расходов в день<input id="cityBudget" type="number" min="0" max="1000000" value="${s.budget}"></label><label>Цель на банковском счёте<input id="cityGoal" type="number" min="0" max="1000000" value="${s.goal}"></label>${btn('Сохранить цели','budget')}${s.goal?bar(bankBalance,s.goal)+`<p>₴ ${fmt(bankBalance)} / ${fmt(s.goal)}</p>`:''}${btn('К банку','nav',directory().find(p=>p.building?.bank)?.key||'')}${btn('Ближайший банкомат','atmNav')}<div class="phoneSectionTitle">Карты Visa / MasterCard</div><div class="phoneMiniCards">${bankCards.length?bankCards.map(c=>bankCardHtml(c,true)).join(''):'<div class="phoneMiniCard">Нет карт · оформите их в ПриватБанке или банкомате</div>'}</div><h3>История операций</h3>${s.ledger.slice().reverse().map(e=>line(e.label,dayFmt(e.at)+' · '+(e.amount>0?'+':'−')+'₴ '+fmt(Math.abs(e.amount))+(e.kind==='transfer'?' · перевод':''))).join('')||'<p>История пополняется после покупок, работы и подработок.</p>'}`;
 if(tab==='social')return `<h3>Знакомые · ${Object.keys(s.contacts).length}</h3>${Object.keys(s.contacts).sort((a,b)=>Number(s.contactStars.includes(b))-Number(s.contactStars.includes(a))).map(k=>{const n=npcs[Number(k)];return n?line(n.name,n.job+' · бесед: '+s.contacts[k]+' · '+n.state,btn(s.contactStars.includes(k)?'★':'☆','star',k)):''}).join('')||'<p>Ответьте жителю в диалоге, чтобы он появился в контактах.</p>'}<h3>Напоминания по игровому времени</h3><label>Что сделать<input id="cityReminder" maxlength="70" placeholder="Например, зайти в магазин"></label><label>Через сколько игровых минут<input id="cityDelay" type="number" min="1" max="1440" value="30"></label>${btn('Добавить','reminder','',s.reminders.length>=12)}${s.reminders.map((r,i)=>line(r.text,dayFmt(r.at),btn('Удалить','remRemove',i))).join('')}`;
 return `<h3>Город сегодня · ${district()}</h3>${line('Погода',weather.name+' · '+(weather.rain>.3?'Дождь: осторожнее на дороге':'Уличные прогулки доступны'),btn('Прогноз','forecast'))}${line('Транспорт',cars.filter(c=>c.actualSpeed>.1).length+' машин в движении · '+cars.filter(c=>c.mode==='parked').length+' припарковано',btn('Статистика','traffic'))}${line('Заведения',businessBuildings.filter(publicHours).length+' из '+businessBuildings.length+' открыто')}${line('Жители',npcs.length+' постоянных · '+trafficVisitors.length+' гостей ресторана',btn('Симуляция','smart'))}<h3>Открытые места рядом</h3>${directory().filter(p=>p.building?.business&&opened(p)).sort((a,b)=>dist(player,a)-dist(player,b)).slice(0,6).map(p=>line(p.name,fmt(dist(player,p))+' м · '+businessHours(p.building),btn('Маршрут','nav',p.key))).join('')}`;
 }
 let phonePictures=[],cameraPending=false,phoneReturn='launcher';
 const appIcons={housing:['#7259a4','M3 11l9-8 9 8 M5 10v11h14V10 M10 21v-7h4v7'],home:['#3e807b','M5 20v-2a7 7 0 0 1 14 0v2 M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],goals:['#d79d45','M5 4h14v16H5z M8 9l2 2 5-5 M8 15h8'],map:['#568c54','M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z M9 3v15m6-12v15'],jobs:['#5176bc','M3 7h18v13H3z M8 7V4h8v3 M3 12h18 M10 12v2h4v-2'],courier:['#537fa5','M3 8l9-5 9 5v9l-9 5-9-5z M3 8l9 5 9-5 M12 13v9'],clubs:['#a05d9e','M4 10h16 M7 6v8 M17 6v8 M4 8v4m16-4v4 M9 18h6'],money:['#388367','M3 5h18v14H3z M3 10h18 M7 15h4'],social:['#5684ac','M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M4 21v-2a8 8 0 0 1 16 0v2'],news:['#bd675b','M4 4h13v16H4z M17 8h3v12h-3 M7 8h7m-7 4h7m-7 4h7'],camera:['#555c68','M3 7h4l2-3h6l2 3h4v13H3z M12 10a4 4 0 1 0 0 8 4 4 0 0 0 0-8'],gallery:['#9c72bd','M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M16 8h.01'],settings:['#73828c','M12 3v3m0 12v3M3 12h3m12 0h3M5.6 5.6l2 2m8.8 8.8 2 2m0-12.8-2 2m-8.8 8.8-2 2 M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10']};
 function phoneIcon(k){const [color,path]=appIcons[k]||appIcons.home;return `<i class="phoneAppIcon" style="--appcolor:${color}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg></i>`;}
 function phoneApp(k,n){return `<button class="phoneApp" data-phone="${k}">${phoneIcon(k)}<span>${esc(n)}</span></button>`;}
 const phoneSystemKey='moderton-phone-system';
 const phoneSystem={theme:'dark',brightness:100};
 try{
  const savedSystem=JSON.parse(localStorage.getItem(phoneSystemKey)||'{}');
  if(savedSystem?.theme==='light')phoneSystem.theme='light';
  if(Number.isFinite(savedSystem?.brightness))phoneSystem.brightness=clamp(savedSystem.brightness,35,100);
 }catch{}
 const phoneHistory=[],phoneRecents=[];
 let shadeReturn='launcher';
 function savePhoneSystem(){try{localStorage.setItem(phoneSystemKey,JSON.stringify(phoneSystem));}catch{}}
 const appTitle=k=>tabs.find(([key])=>key===k)?.[1]||({camera:'Камера',gallery:'Галерея',settings:'Настройки'}[k]||'Приложение');
 const phoneTile=(symbol,label,key,active=false)=>`<button class="phoneTile" data-phone="${key}"${active?' aria-pressed="true"':''}><b aria-hidden="true">${symbol}</b>${esc(label)}</button>`;
 function phoneAppHeader(key,title=appTitle(key)){
  return `<header class="phoneAppHeader">${phoneIcon(key)}<h2>${esc(title)}</h2></header>`;
 }
 function phoneScreen(t){
  const clock=fmtNpcTime(Math.floor(minutes));
  if(t==='lock')return `<div class="phoneLock"><div class="phoneLockDate">День ${day} · ${esc(weather.name)}</div><div class="phoneLockTime">${clock.replace(':','<span>:</span>')}</div><button data-phone="launcher" class="phoneUnlock">Разблокировать <span aria-hidden="true">↑</span></button></div>`;
  if(t==='shade'){
   const d=s.delivery,shift=s.career.shift;
   return `<section class="phoneShade"><header><strong>${clock}</strong><span>День ${day} · ${esc(weather.name)}</span></header>
   <div class="phoneTiles">${phoneTile('◐',phoneSystem.theme==='dark'?'Тёмная тема':'Светлая тема','theme',phoneSystem.theme==='dark')}${phoneTile('♪','Звук города','sound')}${phoneTile('⌖','Карта','map')}${phoneTile('⚙','Настройки','settings')}</div>
   <label class="phoneBrightness">Яркость экрана <input aria-label="Яркость экрана" type="range" data-phone-brightness min="35" max="100" value="${phoneSystem.brightness}"></label>
   <h3>Уведомления</h3><div class="phoneNotices">${d?`<button data-phone="courier"><b>Курьер</b><span>${d.stage==='pickup'?'Забрать':'Передать'} посылку до ${esc(dayFmt(d.until))}</span></button>`:''}
   ${shift?`<button data-phone="jobs"><b>Рабочая смена</b><span>Этап ${shift.step+1} из 3</span></button>`:''}
   ${s.reminders.slice(0,3).map(r=>`<button data-phone="news"><b>Напоминание</b><span>${esc(r.text)}</span></button>`).join('')}
   ${!d&&!shift&&!s.reminders.length?'<p>Нет новых уведомлений</p>':''}</div>
   <button class="phoneShadeClose" data-phone="shade-close">Свернуть шторку</button></section>`;
  }
  if(t==='recents')return `<div class="phoneAppBody"><h2>Недавние</h2><div class="phoneRecentList">${phoneRecents.length?phoneRecents.map(k=>phoneApp(k,appTitle(k))).join(''):'<p>Открытые приложения появятся здесь.</p>'}</div></div>`;
 if(t==='launcher')return `<div class="phoneWallpaper"><div class="phoneWidget"><small>ДЕНЬ ${day}</small><strong>${clock}</strong><span>${esc(weather.name)} · ₴ ${fmt(cash)}</span></div>
   <button class="phoneSearch" data-phone="apps"><span aria-hidden="true">⌕</span> Все приложения <span aria-hidden="true">↑</span></button>
   <div class="phoneGrid phoneHomeGrid">${[['goals','Задания'],['jobs','Работа'],['courier','Курьер'],['money','Финансы'],['housing','Жильё'],['settings','Настройки']].map(([k,n])=>phoneApp(k,n)).join('')}</div>
   <div class="phoneDock">${phoneApp('social','Связи')}${phoneApp('map','Карта')}${phoneApp('camera','Камера')}${phoneApp('gallery','Галерея')}</div></div>`;
 if(t==='apps')return `<div class="phoneAppBody phoneAppDrawer"><h2>Все приложения</h2><input id="phoneAppSearch" type="search" placeholder="Найти приложение" aria-label="Поиск приложений"><div class="phoneGrid">${tabs.map(([k,n])=>phoneApp(k,n)).join('')}${phoneApp('camera','Камера')}${phoneApp('gallery','Галерея')}${phoneApp('settings','Настройки')}</div><p id="phoneAppEmpty" hidden>Приложения не найдены</p></div>`;
 if(t==='camera')return `<div class="phoneCamera">${phoneAppHeader('camera','Камера')}<div class="phoneCameraView"><canvas id="phoneView" width="480" height="640"></canvas><div class="phoneFocus"></div><span>ИГРОВАЯ КАМЕРА</span></div><div class="phoneCameraMode">ФОТО · 1×</div><div class="phoneCameraControls"><button data-phone="gallery" aria-label="Галерея">${phoneIcon('gallery')}</button><button class="phoneShutter" data-phone="capture" aria-label="Сделать фото"></button><button data-phone="launcher" aria-label="Домой">⌂</button></div><small id="phoneCameraStatus">Камера снимает вид игрока</small></div>`;
 if(t==='gallery')return `<div class="phoneAppBody">${phoneAppHeader('gallery','Галерея')}<p>Снимки текущей сессии · ${phonePictures.length}/12</p><div class="phoneGallery">${phonePictures.map((x,i)=>`<button data-phone="photo:${i}" aria-label="Фото ${i+1}"><img src="${x}" alt="Снимок города ${i+1}"></button>`).join('')}</div>${phonePictures.length?'':'<p>Сделайте первый снимок в приложении «Камера».</p>'}<button data-phone="camera">Открыть камеру</button></div>`;
 if(t.startsWith('photo:')){const i=Number(t.slice(6)),x=phonePictures[i];return `<div class="phoneAppBody">${phoneAppHeader('gallery','Фотография')}${x?`<img class="phoneFullPhoto" src="${x}" alt="Снимок города"><button data-phone="delete:${i}">Удалить снимок</button>`:''}<button data-phone="gallery">Назад в галерею</button></div>`;}
 if(t==='settings')return `<div class="phoneAppBody">${phoneAppHeader('settings','Настройки')}<div class="phoneSettingsList"><button data-phone="theme">Тема экрана <strong>${phoneSystem.theme==='dark'?'Тёмная':'Светлая'}</strong></button><label class="phoneBrightness">Яркость экрана <input aria-label="Яркость экрана" type="range" data-phone-brightness min="35" max="100" value="${phoneSystem.brightness}"></label><button data-phone="sound">Звук города</button><button data-phone="lock">Заблокировать экран</button></div><p>Moderton OS 2</p></div>`;
 return `<div class="phoneAppBody">${phoneAppHeader(t)}<div id="city95content">${body()}</div></div>`;}
 function phoneFrame(){const c=$('phoneView');if(!c||$('overlay').style.display==='none')return;try{const g=c.getContext('2d');const r=c.width/c.height,sw=Math.min(cv.width,cv.height*r),sh=Math.min(cv.height,cv.width/r);g.drawImage(cv,(cv.width-sw)/2,(cv.height-sh)/2,sw,sh,0,0,c.width,c.height);}catch{}if(cameraPending){cameraPending=false;try{phonePictures.unshift(c.toDataURL('image/jpeg',.84));phonePictures=phonePictures.slice(0,12);if($('phoneCameraStatus'))$('phoneCameraStatus').textContent='Снимок сохранён · '+phonePictures.length+'/12';cityAudio?.event('uiClick',null,'ui',.7);}catch{if($('phoneCameraStatus'))$('phoneCameraStatus').textContent='Не удалось сохранить снимок';}}}
 function open(t='lock',record=true){const previous=tab;cameraPending=false;const was=$('panel').querySelector('.phoneDevice')&&$('overlay').style.display!=='none';if(!was)phoneHistory.length=0;else if(record&&previous!==t)phoneHistory.push(previous);if(phoneHistory.length>24)phoneHistory.shift();tab=t;if(tabs.some(([key])=>key===t)||['camera','gallery','settings'].includes(t)){const i=phoneRecents.indexOf(t);if(i>=0)phoneRecents.splice(i,1);phoneRecents.unshift(t);if(phoneRecents.length>7)phoneRecents.pop();}panel(`<section class="navigationPanel city95 phoneDevice ${was?'phoneAlready':''}" aria-label="Смартфон Moderton"><div class="phoneSide sideVolume"></div><div class="phoneSide sidePower"></div><div class="phoneScreen modertonPhoneScreen" data-theme="${phoneSystem.theme}" data-app="${esc(t)}" style="--screen-dim:${1-phoneSystem.brightness/100};--phone-accent:${(appIcons[t]||appIcons.home)[0]}"><div class="phoneTopBar"><button class="phoneStatus" type="button" data-phone="shade" aria-label="Быстрые настройки"><span>${fmtNpcTime(Math.floor(minutes))}</span><span class="phoneIndicators">▂▄▆ <svg viewBox="0 0 24 13"><rect x="1" y="1" width="19" height="11" rx="3" fill="none" stroke="currentColor"/><rect x="3" y="3" width="15" height="7" rx="1" fill="currentColor"/><path d="M22 4v5" stroke="currentColor" stroke-width="2"/></svg></span></button><button id="cityClose" type="button" aria-label="Убрать телефон"><span aria-hidden="true">×</span>Убрать</button></div><div class="phoneBody">${phoneScreen(t)}</div><footer class="phoneNav"><button data-phone="back" aria-label="Назад">‹</button><button class="phoneHome" data-phone="launcher" aria-label="Домой"><i></i></button><button data-phone="recents" aria-label="Недавние приложения">▢</button></footer></div></section>`);document.body.classList.add('phone-mode');$('cityClose').onclick=hidePanel;$('panel').querySelector('.city95').onclick=e=>{const b=e.target.closest('button');if(!b||b.disabled)return;if(b.dataset.phone){const k=b.dataset.phone;if(k==='back'){open(phoneHistory.pop()||(tab==='lock'?'launcher':'lock'),false);return;}if(k==='shade'){if(tab==='shade')open(shadeReturn,false);else{shadeReturn=tab;open('shade',false);}return;}if(k==='shade-close'){open(shadeReturn,false);return;}if(k==='theme'){phoneSystem.theme=phoneSystem.theme==='dark'?'light':'dark';savePhoneSystem();open(tab,false);return;}if(k==='sound'){cityAudio?.settings();return;}if(k==='capture'){cameraPending=true;if($('phoneCameraStatus'))$('phoneCameraStatus').textContent='Снимаю…';return;}if(k.startsWith('delete:')){phonePictures.splice(Number(k.slice(7)),1);open('gallery');return;}open(k);return;}if(b.dataset.cityAct)handle(b.dataset.cityAct,b.dataset.arg);};
  const screen=document.querySelector('.modertonPhoneScreen'),search=$('phoneAppSearch');
  screen.addEventListener('input',event=>{
   if(!event.target.matches('[data-phone-brightness]'))return;
   phoneSystem.brightness=Number(event.target.value);
   screen.style.setProperty('--screen-dim',1-phoneSystem.brightness/100);
  });
  screen.addEventListener('change',event=>{if(event.target.matches('[data-phone-brightness]'))savePhoneSystem();});
  if(search)search.addEventListener('input',()=>{
   const query=search.value.toLocaleLowerCase().trim();
   let matches=0;
   for(const app of screen.querySelectorAll('.phoneAppDrawer .phoneApp')){
    app.hidden=!app.textContent.toLocaleLowerCase().includes(query);
    if(!app.hidden)matches++;
   }
   $('phoneAppEmpty').hidden=matches>0;
  });
  let swipe=null;
  screen.addEventListener('touchstart',event=>{
   const finger=event.changedTouches[0],target=event.target;
   if(tab==='lock'&&!target.closest('button'))swipe={kind:'unlock',x:finger.clientX,y:finger.clientY};
   else if(target.closest('.phoneStatus')&&tab!=='shade')swipe={kind:'shade',x:finger.clientX,y:finger.clientY};
  },{passive:true});
  screen.addEventListener('touchcancel',()=>{swipe=null;},{passive:true});
  screen.addEventListener('touchend',event=>{
   if(!swipe)return;
   const start=swipe,finger=event.changedTouches[0];swipe=null;
   if(Math.abs(finger.clientX-start.x)>55)return;
   const dy=finger.clientY-start.y;
   if(start.kind==='unlock'&&dy< -45)open('launcher');
   else if(start.kind==='shade'&&dy>45){shadeReturn=tab;open('shade',false);}
  },{passive:true});
 }

 function handle(a,k){if(a.startsWith('loan')){loanAction(a,k);open('money');return;}if(a.startsWith('housing')){if(!housingAction(a,k))open(tab);return;}if(a.startsWith('career')){handleCareer(a,k);open(tab);return;}let redraw=true;const p=get(k);switch(a){case 'tab':tab=k;break;case 'tutorialNav':if(routeTo(tutorialDestination(k)))return;notify('Подходящего места сейчас нет. Проверь часы работы.');break;case 'nav':if(navigate(k))return;break;case 'atmNav':{const a=directory().filter(p=>p.outdoorATM).sort((a,b)=>dist(player,a.destination)-dist(player,b.destination))[0];if(routeTo(a))return;notify('Банкоматы недоступны');break;}case 'homeRoute':{const unit=activeHousing();if(!unit){notify('У вас нет жилья. Выберите квартиру в приложении «Жильё».');open('housing');return;}{const p=get('b'+unit.b.id);if(p&&routeTo({...p,name:housingName(unit)+' · этаж '+(unit.f+1),housing:unit}))return;}break;}case 'nearest':{const p=directory().filter(p=>p.building?.business&&opened(p)&&(filter==='all'||filter==='fav'&&s.favorites.includes(p.key)||p.type===filter)).sort((a,b)=>dist(player,a)-dist(player,b))[0];if(routeTo(p))return;notify('Нет открытых заведений');break;}case 'filter':query=$('citySearch').value.slice(0,80);filter=$('cityFilter').value;onlyOpen=$('cityOpen').checked;break;case 'favorite':if(p)s.favorites=s.favorites.includes(k)?s.favorites.filter(x=>x!==k):[...s.favorites,k];save();break;case 'tourAdd':if(p&&!s.itinerary.includes(k)&&s.itinerary.length<5)s.itinerary.push(k);save();break;case 'tourRemove':s.itinerary=s.itinerary.filter(x=>x!==k);s.tourActive=false;save();break;case 'tourClear':s.itinerary=[];s.tourActive=false;selectMapPin(null);save();break;case 'tourStart':if(s.itinerary.length){s.tourActive=true;save();if(navigate(s.itinerary[0]))return;s.tourActive=false;}break;case 'claim':claim(k);break;case 'week':claimWeek();break;case 'accept':if(accept(Number(k))&&routeTo(activeDeliveryStop())){notify('Заказ принят. Войди к отправителю и нажми «Забрать посылку».');return;}break;case 'courier':{const pickup=s.delivery?.stage==='pickup';if(courier()&&pickup&&s.delivery){hidePanel();return;}break;}case 'cancel':if(s.delivery){s.delivery=null;s.failed++;save();}break;case 'litterNav':{const q=nearestLitter();if(q&&routeTo({...q,destination:q}))return;break;}case 'binNav':{const b=nearestBin();if(b){let q=litter().find(p=>publicBins[p.bin]===b);if(!q)for(let i=0;i<8;i++){const a=i*Math.PI/4,v={x:b.x+1.3*Math.cos(a),z:b.z+1.3*Math.sin(a)};if(!onRoad(v.x,v.z)&&!blocked(v.x,v.z,{...v,floor:0},true)){q=v;break;}}if(q&&routeTo({...q,name:'Урна',destination:q}))return;}break;}case 'collect':if(!collect())notify('Подойдите к мусору');break;case 'recycle':if(!recycle())notify('Подойдите к урне с мусором');break;case 'club':if(!club(k))notify('Занятие доступно на месте, в рабочее время, один раз в день');break;case 'budget':s.budget=finite(Number($('cityBudget').value),0,1e6);s.goal=finite(Number($('cityGoal').value),0,1e6);save();break;case 'star':if(s.contacts[k])s.contactStars=s.contactStars.includes(k)?s.contactStars.filter(x=>x!==k):[...s.contactStars,k];save();break;case 'reminder':{const text=$('cityReminder').value.trim().slice(0,70),m=Number($('cityDelay').value);if(text&&m>=1&&m<=1440&&s.reminders.length<12){s.reminders.push({text,at:now()+m});save();}break;}case 'remRemove':s.reminders.splice(Number(k),1);save();break;case 'forecast':forecastPanel(false);return;case 'traffic':trafficPanel();return;case 'smart':smartPanel();return;default:redraw=false;}if(redraw)open(tab);}
 restore(saved?.cityLife);
 $('cityPhone').onclick=()=>open('lock');for(const [id,action] of [['desktopPhone',()=>open('lock')],['desktopGoals',()=>open('goals')],['desktopJobs',()=>open('jobs')],['desktopBank',()=>open('money')],['desktopMap',cityMapPanel],['desktopBag',()=>inventoryPanel()]])$(id).onclick=()=>{if(!paused)action();};$('cityQuick').onclick=()=>{if(paused)return;const action=$('cityQuick').dataset.action;if(action==='courier'){if(courier())$('cityQuick').hidden=true;}else if(action==='recycle')recycle();else collect();};
 return {open,phoneFrame,tick,marker,housingAccess,enforceHousing,isCareerBuilding,careerObject,careerMarker,renderLitter,flatLitter,moved,contact,visit,action,money,restore,snapshot:()=>s,claim,claimWeek,accept,courier,collect,recycle,club,nearestLitter,litter,jobs,handle};
})();

$('weatherBtn').onclick=()=>forecastPanel(false);
let graphicsCheckpoint=false;
function showGraphicsRecovery(saved,message){
 const recovery=$('error');recovery.style.display='grid';
 recovery.innerHTML='<div><h2>'+message+'</h2><p>'+(saved?'Прогресс сохранён.':'Автосохранение недоступно.')+'</p><button type="button" id="resumeGraphics">Перезапустить игру</button></div>';
 $('resumeGraphics').onclick=()=>location.reload();
}
cv.addEventListener('webglcontextlost',event=>{
 event.preventDefault();contextLost=true;paused=true;clearPlayerInput();
 graphicsCheckpoint=save();
 if(lastRender)showGraphicsRecovery(graphicsCheckpoint,'Восстановление графики');
 else window.modertonBoot?.fail('Графика отключилась во время запуска. Перезапустите игру.');
});
cv.addEventListener('webglcontextrestored',()=>{
 // All WebGL resources from the previous context are invalid, including shaders.
 // Reload the checkpoint once. A cooldown prevents a crash/reload loop.
 if(!graphicsCheckpoint)return;
 try{
  const key='moderton-auto-restore';
  if(Date.now()-Number(sessionStorage.getItem(key)||0)<60000)return;
  sessionStorage.setItem(key,String(Date.now()));
  location.reload();
 }catch{}
});
addEventListener('pagehide',()=>{if(started)save();});document.addEventListener('visibilitychange',()=>{if(document.hidden){clearPlayerInput();if(started)save();}});addEventListener('beforeunload',()=>{if(started)save();});document.addEventListener('freeze',()=>{if(started)save();});if(new URLSearchParams(location.search).has('diagnostics'))window.modertonDebug={railStation,stationLayout,stationHomeSites,centralRetailShops,centralRetailAudit,retailRenderAudit,retailInteriorCache,retailShellOnly,suburbBlocks,suburbEdges,suburbJunctions,suburbCrossings,privateHouses,suburbAudit,suburbLots,suburbLanes,crossingApproachAudit,locomotionAudit,npcConflictAudit,crossingStabilityAudit,activityFallbackAudit,pedestrianRecoveryAudit,crossingExitAudit,crossingFlowAudit,crossingFlowIntent,crossingFlowTick,roomObjects,objectPanel,bankPanel,trafficVisitorTick,trafficGuest,serviceAudit,servicePoints,civicClientPoints,civicVisit,serviceActivity,mcdServer,bankServer,serviceReady,cityLife,gpuAudit,computeRoute,computeIndoorRoute,indoorRoute,spatialCandidates,doorLeaves,cityAudio,trafficAudit,trafficUpdate,trafficNodes,trafficEdges,trafficTurns,trafficSignal,trafficScheduledSignal,trafficRefreshCrossers,trafficCrossingList,trafficCrossingFor,trafficFinishCrossing,crowdStep,onRoad,trafficPointInCar,trafficParking,trafficVisitors,trafficHeads,signalPoles,signalApproaches,signalAudit,signalHeadState,renderTrafficSignals,trafficSnapshot,restoreTraffic,trafficCarPose,trafficPedWait,trafficBodiesOverlap,trafficGuestPlan,trafficPanel,guidance,guideStreet,streetSegmentClear,selectMapPin,updateGuidance,cityMapData,inventoryPanel,jumpPlayer,getJumpHeight:()=>jumpHeight,getMapPin:()=>mapPin,auroraCashier,payMarketCart,auroraDepartments,auroraGoods,marketSnapshot,marketPanel,smartAudit,brainOf,smartAgenda,smartSelect,smartLearn,smartMeetingTick,smartMeetings,smartMeetingTask,smartMeetingActivity,smartMeetingEligible,smartEndMeeting,smartReview,smartSnapshot,smartPanel,smartShopVisit,smartAuroraActivity,smartBrowseActivity,smartPlanText,smartRestore,reconsiderLeisure,POPULATION,homes,homeUse,reconsiderLeisure,sharedBench,resumeLeisure,taskExplanation,greetingFor,noticePlayer,endConversation,weatherAt,getWeather:()=>weather,editionGroups,decorAudit,streetEditions,stopClocks,commuteLead,weatherBreak,shopCost,cityPoseKind,streetProps,venueAudit,venueTask,selectVenueTask,venueLoad,citizenMenu,uniformStaff,uniformAudit,syncUniform,syncUniforms,gpuHuman,businessBuildings,businessAudit,updateBusinesses,businessHours,publicHours,businessEntry,businessPlan,gateAcquire,toggleDoor,mcdonalds,mcdStaff,restaurantAudit,stairAudit,stairStep,stairLanding,updateStairCitizen,skyline,skylineStaff,officePave,privatBank,bankStaff,bankTransfer,getBankBalance:()=>bankBalance,bankPave,civicRoadRects,civicPaveRects,civicCrossings,civicRoadAt,civicPaveAt,civicStaff,civicSeats,cityHall,cityBounds,auroraMarket,auroraStaff,pedestrianAudit,streetChatRisk,resolveCrowdJam,rebuildCrowd,paintAudit,paintTile,graffitiRecords,makeGraffitiMesh,fixAudit,relocateCitizen,validSave,repairPlayer,lightAudit,sampleCityLight,cityLightData,publicAudit,streetHabit,publicSeats,publicBins,streetMarks,streetAnimationAudit,streetActionMesh,citizenLooks,citizenProfile,humanHair,humanLoft,skullRings,hairline,makeHuman,emitDoor,lifeAudit,selectLifeTask,actualPlan,makeShoppingList,npcBuy,groceryCount,groceryCatalog,groceryAudit,purchaseProduct,eatProduct,shopTask,shopPanel,citizenLOD,inventory,stats,getCash:()=>cash,finishTask,openCitizenChat,closeCitizenTalk,updateCitizenTalk,speechContext,topicFor,speechClear,positionSpeech,paused:()=>paused,clock:()=>speechClock,activeTalk:()=>activeTalk,speak,speechAudit,dialogueTopics,expandedDialogue,realDialogue,greetings,farewells,replyGreetings,conversations,speechLog,startConversation,socialUpdate,extraActivities,leisureTask,renderSpeech,parks,parkSpots,parkGeometryAudit,places,parkAt,parkPath,buildings,doors,player,blocked,move,doorLeaves,animateDoors,toggleDoor,target,interact,npcs,npcUpdate,route,indoorRoute,planCitizen,choose,citizenAudit,crowdAudit,activityAudit,stabilityAudit,gateAudit,gateOwners,gateTrips,homeFixture,taskSpots,crowdStep,freeOfActors,homeCandidates,recoverCitizen,crosswalkAt,onRoad,streetSolids,save,hidePanel,fallback,bench,groundHeight,actorGround,groundAudit,roadSegments,base,floorH,treeRecords,lampRecords,crossingRecords,atmosphere,skyReady:!!skyProgram,citizenModels,getHuman,humanPose,citizenGait,citizenWalkingLeg,humanDraw,actorBones,gpuHuman,actorStats:()=>actorStats,cars,carMesh,carPosition,advanceCar,vehicleStats:()=>vehicleStats,meshData:()=>D,getGameTime:()=>({minutes,day}),importSave,snapshot,exportSave,saveState:()=>saveStatus,timeAdd,setTime:t=>{minutes=clamp(t,0,1439.99);weather=weatherAt(day,minutes);updateBusinesses(0,true);},renderFrame:frame,renderStats:()=>({...renderStats,fps:fpsValue,resolution:graphics.scale,mode:qualityMode,mobile,renderWidth:cv.width,renderHeight:cv.height}),streetChunks,frustum,inFrustum};window.modertonBoot?.stage(12,'Восстановление города','Загрузка жителей и сохранений');trafficReady=true;npcDialogueAI.restore(saved?.dialogueAI,true);restoreTraffic(saved?.traffic);restoreMarket(saved?.aurora);restoreEditions(saved);restoreNeighborhood(saved);weather=weatherAt(day,minutes);initializeVenuePopulation();restoreResidentPositions(saved);const newFoodPopulationAudit=initializeNewFoodPopulation();if(window.modertonDebug)Object.assign(window.modertonDebug,{shawarmaKiosks,shawarmaStaff,shawarmaSiteAudit,newFoodPopulationAudit});cityLife?.enforceHousing();trafficRefreshCrossers();if(setupPaint())loadNextPaint();save();showMenu();window.modertonBoot?.stage(13,'Мир готовится к показу','Первый игровой кадр');requestAnimationFrame(frame);
})();
