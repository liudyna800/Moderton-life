"use strict";

const modertonWorldShaders = (() => {
const VS=`attribute vec3 aPos,aNormal,aColor;attribute float aGlow;uniform mat4 uVP;uniform float uActor,uVehicle;uniform vec4 uCarPose;uniform vec2 uWheelRoll,uEyeMotion;uniform vec4 uBones[42],uFace;varying vec3 vPos,vNormal,vColor;varying float vGlow;
void main(){vPos=aPos;vNormal=aNormal;vColor=aColor;vGlow=aGlow;if(uActor>.5){int j=int(aGlow+.5)*3;vec4 x=uBones[j],y=uBones[j+1],z=uBones[j+2];vec3 shape=aPos;float morph=fract(aGlow);
if(morph>.05&&morph<.16){
 float corner=smoothstep(.004,.027,abs(shape.x));
 float smile=corner*(.014*uFace.x-.007*uFace.y);
 float opening=smoothstep(.025,.90,uFace.z);
 shape.x*=1.+.26*uFace.x-.09*opening;
 if(morph<.115){
  shape.y=1.553+(shape.y-1.553)*(1.+2.65*opening)+smile-.008*opening;
 }else if(morph<.135){
  shape.y+=smile-.018*opening*(1.-corner*.42);
 }else{
  shape.y=1.557+(shape.y-1.557)*opening+smile;
  shape.z-=.016*(1.-smoothstep(.10,.42,opening));
 }
}else if(morph>.15&&morph<.25){
 if(morph>.215){
  float dx=uEyeMotion.x*.0075;
  // Move the iris along the sloping face, with the eyelids fixed.
  shape.z-=sign(shape.x)*dx*.39+dx*dx*4.9+.006*smoothstep(.72,.98,uFace.w);
  shape.x+=dx;
  shape.y+=uEyeMotion.y*.0021;
 }
 shape.y=1.624+(shape.y-1.624)*(1.-.93*uFace.w+.22*uFace.z-.18*uFace.y);
}else if(morph>.25&&morph<.35){
 float outer=smoothstep(.019,.058,abs(shape.x));
 shape.y+=.009*uFace.z+.003*uFace.x+(outer-.55)*.013*uFace.y;
}
vPos=x.xyz*shape.x+y.xyz*shape.y+z.xyz*shape.z+vec3(x.w,y.w,z.w);vNormal=x.xyz*aNormal.x/max(dot(x.xyz,x.xyz),.0001)+y.xyz*aNormal.y/max(dot(y.xyz,y.xyz),.0001)+z.xyz*aNormal.z/max(dot(z.xyz,z.xyz),.0001);vGlow=0.;}if(uVehicle>.5){vec3 p=aPos,n=aNormal;if(uVehicle>1.5){float axle=aPos.z<0.?-1.34:1.30;vec2 v=vec2(p.y-.345,p.z-axle);float co=uWheelRoll.x,si=uWheelRoll.y;p.y=.345+co*v.x-si*v.y;p.z=axle+si*v.x+co*v.y;vec2 nn=n.yz;n.y=co*nn.x-si*nn.y;n.z=si*nn.x+co*nn.y;}float c=cos(uCarPose.w),s=sin(uCarPose.w);vPos=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z)+uCarPose.xyz;vNormal=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);}gl_Position=uVP*vec4(vPos,1.);}`;
const shadowUniforms='uniform mat4 uShadowMatrix,uPrevShadowMatrix;uniform sampler2D uSunShadow,uPrevSunShadow;uniform vec3 uShadowOptions;';
const shadowLighting=`
float sampleSunShadow(sampler2D shadowTexture, mat4 projection, vec3 world, float bias){
 vec3 p=(projection*vec4(world,1.)).xyz*.5+.5;
 if(p.x<=.012||p.x>=.988||p.y<=.012||p.y>=.988||p.z<=.0||p.z>=1.)return 1.;
 float sum=0.;
 for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
  vec2 depth=texture2D(shadowTexture,p.xy+vec2(float(i),float(j))*uShadowOptions.y*1.75).rg;
  sum+=step(p.z-bias,dot(depth,vec2(1.,1./255.)));
 }
 float samples=9.;
 if(uHigh>4.5){
  // Add two rotated kernels to smooth the shadow edge without enlarging the shadow map.
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
   vec2 cell=vec2(float(i),float(j));
   vec2 rotated=vec2(cell.x-cell.y,cell.x+cell.y)*.707107;
   vec2 d0=texture2D(shadowTexture,p.xy+(rotated*2.45+vec2(.38,.24))*uShadowOptions.y).rg;
   vec2 d1=texture2D(shadowTexture,p.xy+(rotated*3.3+vec2(-.41,-.53))*uShadowOptions.y).rg;
   sum+=step(p.z-bias,dot(d0,vec2(1.,1./255.)))+step(p.z-bias,dot(d1,vec2(1.,1./255.)));
  }
  samples=27.;
 }
 float edge=smoothstep(.012,.10,min(min(p.x,1.-p.x),min(p.y,1.-p.y)));
 return mix(1.,mix(uHigh>4.5?.12:.19,1.,sum/samples),edge);
}
float sunVisibility(vec3 normal,float sunFacing){
 if(uShadowOptions.x<=.001||sunFacing<.001)return 1.;
 vec3 world=vPos+normal*.066;
 float bias=.00044+(1.-sunFacing)*.00057;
 float next=sampleSunShadow(uSunShadow,uShadowMatrix,world,bias);
 if(uShadowOptions.z>=.999)return mix(1.,next,uShadowOptions.x);
 float prev=sampleSunShadow(uPrevSunShadow,uPrevShadowMatrix,world,bias);
 return mix(1.,mix(prev,next,uShadowOptions.z),uShadowOptions.x);
}`;
const waterUniforms='uniform sampler2D uPuddleScene,uWalkMirror;uniform vec4 uRainMirror;uniform vec2 uFountainCenter,uMirrorTexel;';
const waterHelpers=`
bool clippedWaterMirror(vec3 p,vec3 n){
 if(uRainMirror.x>-.5)return false;
 // Keep curbs and walls; exclude the ground layers that would fight in the reflected image.
 return p.y<uRainMirror.y+.012||(n.y>.97&&p.y<.247);
}
float rainAmount(){return uRainMirror.w;}
vec2 fountainCenter(){return uFountainCenter;}
bool hasWaterDetail(){return true;}
bool drawingWaterMirror(){return uRainMirror.x<-.5;}
vec3 filteredMirror(sampler2D image,vec2 p,vec2 stepUV){
 vec3 color=texture2D(image,p).rgb*.40;
 color+=(texture2D(image,p+stepUV).rgb+texture2D(image,p-stepUV).rgb)*.20;
 vec2 crossTap=stepUV*vec2(1.,-1.);
 color+=(texture2D(image,p+crossTap).rgb+texture2D(image,p-crossTap).rgb)*.10;
 return color;
}
vec4 reflectedStreet(vec2 ripple,bool walkway,float grazing){
 float mode=uRainMirror.x;
 if(mode<.5||(walkway?mode<1.5:(mode>1.5&&mode<2.5)))return vec4(0.);
 vec2 screen=gl_FragCoord.xy*uRainMirror.yz;
 vec2 uv=screen+ripple;
 float valid=smoothstep(.005,.048,min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y)));
 vec2 p=clamp(uv,vec2(.005),vec2(.995));
 vec2 stepUV=uMirrorTexel*mix(.7,1.8,grazing);
 vec3 reflected=walkway?filteredMirror(uWalkMirror,p,stepUV):filteredMirror(uPuddleScene,p,stepUV);
 return vec4(pow(reflected,vec3(1.16)),valid*(1.-smoothstep(7.,12.,uEye.y)));
}
`;
const FS=`precision highp float;
varying vec3 vPos,vNormal,vColor;varying float vGlow;
uniform vec3 uEye,uFog,uSun,uLamp,uSunTint,uSkyTint;uniform float uDay,uIndoor,uGlass,uDirect,uLite,uHigh,uWaterTime,uWet;uniform sampler2D uCityLights,uStreetContact;uniform vec4 uInteriorBox;uniform vec2 uRoomHalf;uniform float uBuildingPower;
${shadowUniforms}
${shadowLighting}
${waterUniforms}
${waterHelpers}
float hash(vec3 p){
 p=fract(p*vec3(.1031,.11369,.13787));
 p+=dot(p,p.yzx+19.19);
 return fract((p.x+p.y)*p.z);
}
// At integral z, the upper four corners have zero weight.
float planeNoise(vec3 p){
 vec3 i=floor(p);
 vec2 f=fract(p.xy);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),
            mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y);
}
float noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
// World-space material relief. Fade small features before they can shimmer.
float materialEdge(vec2 cell){
 vec2 f=fract(cell);
 return min(min(f.x,1.-f.x),min(f.y,1.-f.y));
}
float reliefHeight(vec2 uv,float mortarWidth){
 float edge=materialEdge(uv);
 return smoothstep(mortarWidth,mortarWidth+.103,edge);
}
vec2 reliefSlope(vec2 uv,float mortarWidth){
 const float d=.022;
 return vec2(reliefHeight(uv+vec2(d,0.),mortarWidth)-reliefHeight(uv-vec2(d,0.),mortarWidth),
             reliefHeight(uv+vec2(0.,d),mortarWidth)-reliefHeight(uv-vec2(0.,d),mortarWidth));
}
void main(){vec3 n=normalize(vNormal),sun=normalize(uSun);float nd=max(dot(n,sun),0.);vec3 baseColor=vColor;vec3 reliefNormal=n;
if(clippedWaterMirror(vPos,n))discard;
float night=1.-smoothstep(.10,.48,uDay);
bool isStreetLens=vGlow>3.60&&vGlow<3.70;
if(vGlow< -5.5){float fog=1.-exp(-length(vPos-uEye)*.0014);gl_FragColor=vec4(mix(vColor,uFog,min(fog,.20)),1.);return;}
 if(vGlow< -4.5){gl_FragColor=vec4(mix(vec3(.64,.69,.72),uFog,.30),vColor.r);return;}
if(vGlow< -3.5){gl_FragColor=vec4(.84,.91,1.,vColor.r*night);return;}
if(uGlass>1.5){float fres=pow(1.-abs(dot(n,normalize(uEye-vPos))),4.);gl_FragColor=vec4(mix(vec3(.20,.32,.40),uFog,.65),.085+.30*fres);return;}
if(uGlass>.5){
 float facing=dot(n,normalize(uEye-vPos));
 float fres=pow(max(1.-abs(facing),0.),3.);
 float outsidePane=step(.003,dot(n,uEye-vPos));
 vec3 reflection=mix(uFog,uSkyTint,.22);
 if(uHigh>.5){
  vec3 ray=reflect(normalize(vPos-uEye),n);
  float horizon=pow(1.-clamp(ray.y,0.,1.),3.);
  float sunStreak=pow(max(dot(ray,sun),0.),36.)*uDirect;
  reflection=mix(uSkyTint*.80,uFog,horizon)+uSunTint*sunStreak*.52;
 }
 // Window tags are base 10/12/14 + light [0,1]. Classify at the midpoint
 // of the empty gaps, never at the exact base: GPU interpolation of even
 // constant varyings can differ by several ULPs. This previously made an
 // unlit house pane become fully lit storefront glass on random fragments.
 // Separate residential house panes from shop glass and from surface relief.
 float privatePane=step(13.5,vGlow);
 float storefront=step(11.5,vGlow)*(1.-privatePane);
 // House panes stay readable from every exterior angle. The actual room
 // remains visible from inside the house instead of becoming a glowing panel.
 vec2 eyeOffset=abs(uEye.xz-uInteriorBox.xy);
 float insideHouse=step(eyeOffset.x,uInteriorBox.z-.03)*step(eyeOffset.y,uInteriorBox.w-.03);
 float paneExterior=mix(outsidePane,1.-insideHouse,privatePane);
 float lit=clamp(vGlow-10.-2.*storefront-4.*privatePane,0.,1.)*night*uBuildingPower*paneExterior;
 vec3 glass=mix(reflection,vec3(1.,.77,.45),lit*mix(.88,.37,storefront));
 float opacity=mix(.07+.32*fres,.82,lit);
 opacity=mix(opacity,.055+.16*fres+.09*lit,storefront);
 if(privatePane>.5&&paneExterior>.5){
  // Match the distant pane's cool reflection; preserve a visibly dim warm
  // light even in the least illuminated house rooms.
  glass=mix(glass,vec3(.32,.47,.59),.27*(1.-lit));
  opacity=max(opacity,.23+.24*fres+.25*lit);
 }
 if(paneExterior<.5){
  glass=mix(uFog,vec3(.30,.43,.56),.38);
  opacity=.028+.10*fres;
 }
 gl_FragColor=vec4(glass,opacity);return;
}
// The low-detail facade uses the same window brightness as the transparent glass.
if(vGlow>9.5){
 float privatePane=step(13.5,vGlow);
 float storefront=step(11.5,vGlow)*(1.-privatePane);
 vec2 eyeOffset=abs(uEye.xz-uInteriorBox.xy);
 float insideHouse=step(eyeOffset.x,uInteriorBox.z-.03)*step(eyeOffset.y,uInteriorBox.w-.03);
 float paneExterior=mix(step(.003,dot(n,uEye-vPos)),1.-insideHouse,privatePane);
 float lit=clamp(vGlow-10.-2.*storefront-4.*privatePane,0.,1.)*night*uBuildingPower*paneExterior;
 vec3 cold=baseColor*(.30+.70*uDay);vec3 warm=vec3(.86,.65,.38);
 if(privatePane>.5){
  vec3 ray=reflect(normalize(vPos-uEye),n);
  float horizon=pow(1.-clamp(ray.y,0.,1.),3.);
  float fres=pow(1.-abs(dot(n,normalize(uEye-vPos))),3.);
  vec3 sky=mix(uSkyTint*.80,uFog,horizon);
  cold=mix(vec3(.22,.32,.42)*(.78+.22*uDay),sky,.30+.32*fres);
 }
 if(drawingWaterMirror()){
  cold=mix(vec3(.205,.27,.32),uFog,.34)*(.45+.55*uDay);
  warm=vec3(.64,.53,.36);
  lit*=.72;
 }
 float fog=1.-exp(-length(vPos-uEye)*.0026);gl_FragColor=vec4(mix(mix(cold,warm,lit),uFog,fog*.55),1.);return;}
if(vGlow< -3.275&&vGlow> -3.5){gl_FragColor=vec4(vec3(.115,.105,.095),clamp(vColor.r,0.,.40));return;}
if(vGlow< -3.12){
 vec3 citizenShade=mix(vec3(.042,.064,.100),vec3(.082,.104,.125),uDay);
 gl_FragColor=vec4(citizenShade,clamp(vColor.r,0.,.76));return;
}
if(vGlow< -2.5){
 vec3 shade=uHigh>.5?mix(vec3(.031,.055,.087),vec3(.057,.070,.072),uDay):vec3(.045,.066,.052);
 float alpha=uHigh>1.5?.14+.36*uDirect:uHigh>.5?.12+.30*uDirect:.18+.18*uDirect;
 gl_FragColor=vec4(shade,vColor.r*alpha);return;
}
float grain=.5,broad=.5;
float textureRange=length(vPos-uEye);
float facing=abs(dot(n,(uEye-vPos)/max(textureRange,.01)));
float textureFootprint=textureRange/max(.24,facing);
if(uLite<.5){
 // Filter the detail toward a flat value before steep angles turn it into stripes.
 if(textureFootprint<17.)grain=mix(.5,noise3(vPos*19.),1.-smoothstep(4.,17.,textureFootprint));
 if(textureFootprint<75.)broad=mix(.5,noise3(vPos*3.6),1.-smoothstep(22.,75.,textureFootprint));
}
float material=.96+.055*grain+.035*broad;
// Interior finish material IDs: wallpaper, staggered parquet, ceramic, rubber.
if(vGlow>.175&&vGlow<.215){
 float fade=1.-smoothstep(6.,26.,textureFootprint);
 if(vGlow<.185){
  if(abs(n.y)<.2){
   float u=abs(n.x)>.5?vPos.z:vPos.x;
   float stripe=.5+.5*cos(u*6.283185*2.5);
   float weave=sin(u*251.3)*sin(vPos.y*237.1);
   material*=1.+fade*(.045*(stripe-.5)+.010*weave*(1.-smoothstep(2.,7.,textureFootprint)));
  }
 }else if(n.y>.9){
  if(vGlow<.195){
   float row=floor(vPos.x/.23);
   vec2 uv=vec2(vPos.x/.23,vPos.z/1.18+mod(row,3.)*.3333);
   vec2 cell=floor(uv),j=fract(uv);
   float edge=min(min(j.x,1.-j.x),min(j.y,1.-j.y));
   float tone=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
   float grainWood=.5+.5*sin(vPos.x*104.+sin(vPos.z*3.8+row)*1.7+sin(vPos.z*1.7+row*2.1)*1.2);
   material*=1.+fade*(.13*(tone-.5)+.035*(grainWood-.5)-.14*(1.-smoothstep(.004,.015,edge)));
  }else if(vGlow<.205){
   vec2 uv=vPos.xz/.58,cell=floor(uv),j=fract(uv);
   float edge=min(min(j.x,1.-j.x),min(j.y,1.-j.y));
   float tone=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
   material*=1.+fade*(.09*(tone-.5)-.17*(1.-smoothstep(.006,.023,edge)));
  }else{
   vec2 j=fract(vPos.xz/.72);
   float edge=min(min(j.x,1.-j.x),min(j.y,1.-j.y));
   material*=1.+fade*(.07*(grain-.5)-.12*(1.-smoothstep(.005,.019,edge)));
  }
 }
}
if(vGlow>.225&&vGlow<.255){
 float fade=1.-smoothstep(4.,24.,textureFootprint);
 if(vGlow<.235){
  float u=abs(n.x)>.85?vPos.z:vPos.x;
  float v=abs(n.y)>.7?vPos.z:vPos.y;
  float grainline=sin(v*83.+sin(u*4.7)*1.4+sin(u*13.1+v*5.3)*.8);
  float natural=planeNoise(vec3(u*2.3,v*37.,7.));
  material*=1.+fade*(.085*grainline+.14*(natural-.5));
 }else if(vGlow<.245){
  if(abs(n.y)<.3){
   float u=abs(n.x)>.7?vPos.z:vPos.x;
   vec2 uv=vec2(u/.74+mod(floor(vPos.y/.32),2.)*.5,vPos.y/.32);
   vec2 j=fract(uv);float edge=min(min(j.x,1.-j.x),min(j.y,1.-j.y));
   float tone=hash(vec3(floor(uv),3.));
   material*=1.+fade*(.12*(tone-.5)-.17*(1.-smoothstep(.006,.022,edge)));
  }
 }else material*=1.+fade*(.085*(noise3(vPos*6.)-.5)+.045*(grain-.5));
}
if(uHigh>.5 && vGlow>=0. && vGlow<.1){
 float surface=broad;
 float asphalt=step(abs(vPos.y-.005),.002)*step(.98,n.y);
 material*=mix(.95+.095*surface,.90+.16*surface+.06*grain,asphalt);
}
if(uHigh>3.5&&vGlow>=0.&&vGlow<.14){
 float range=length(uEye-vPos);
 vec2 wallPoint=vPos.xz-uInteriorBox.xy;
 vec2 outside=abs(wallPoint)-uInteriorBox.zw;
 // An interior face can be close to the facade but points toward the room.
 bool faceX=abs(n.x)>.95&&n.x*wallPoint.x>0.&&outside.x>.008&&outside.x<.24&&outside.y<=.12;
 bool faceZ=abs(n.z)>.95&&n.z*wallPoint.y>0.&&outside.y>.008&&outside.y<.24&&outside.x<=.12;
 bool concrete=n.y>.97&&abs(vPos.y-.22)<.010&&uInteriorBox.z<.1&&abs(baseColor.r-baseColor.g)<.09;
 bool road=n.y>.97&&abs(vPos.y-.005)<.002&&uInteriorBox.z<.1&&dot(baseColor,vec3(.2126,.7152,.0722))<.39;
 bool facade=abs(vGlow-.125)<.004&&abs(n.y)<.18&&uInteriorBox.z>1.&&(faceX||faceZ)&&vPos.y>.26&&dot(n,uEye-vPos)>.003;
 if(concrete&&range<23.){
  vec2 tile=vPos.xz*vec2(1.58,1.58);
  tile.x+=mod(floor(tile.y),2.)*.5;
  float cellEdge=materialEdge(tile);
  float coverage=1.-smoothstep(7.,23.,range);
  float joint=1.-smoothstep(.013,.032+range*.0014,cellEdge);
  float bevel=smoothstep(.032,.048,cellEdge)*(1.-smoothstep(.05,.075,cellEdge));
  float tone=planeNoise(vec3(floor(tile)*.69,8.));
  if(uHigh>4.5){
   float detailFade=1.-smoothstep(5.,24.,textureFootprint);
   float height=reliefHeight(tile,.035);
   vec2 slope=reliefSlope(tile,.035)*detailFade*1.27;
   reliefNormal=normalize(n-vec3(slope.x,0.,slope.y));
   material*=1.-.30*(1.-height)*detailFade;
   baseColor*=mix(vec3(.90,.94,.99),vec3(1.05,1.025,.965),tone);
  }
  float dust=planeNoise(vec3(vPos.xz*2.8,12.));
  float aggregate=range<10.?planeNoise(vec3(vPos.xz*35.,21.)):.50;
  material*=1.+coverage*(-.31*joint+.13*bevel+.20*(tone-.5)+.19*(dust-.5)+.18*(aggregate-.5));
  baseColor*=mix(vec3(.95,.97,1.01),vec3(1.07,1.02,.94),tone);
 }else if(road&&range<37.){
  vec2 p=vPos.xz;
  float fade=1.-smoothstep(9.,37.,range);
  float tar=planeNoise(vec3(p*.73,11.));
  float oldRepairs=smoothstep(.47,.64,planeNoise(vec3(p*vec2(1.8,.31),4.)));
  float grit=range<13.?planeNoise(vec3(p*31.,8.)):.50;
  material*=1.+fade*(.29*(tar-.5)+.25*(grit-.5)-.16*oldRepairs);
 }else if(facade&&range<42.){
  float fade=1.-smoothstep(12.,42.,textureFootprint);
  float plaster=noise3(vPos*vec3(4.4,4.9,4.4));
  float weathering=noise3(vPos*vec3(1.46,.58,1.46));
  float fine=grain;
  float plinth=1.-smoothstep(.23,.68,vPos.y);
  // Warm masonry gets courses; light plaster and painted panels keep their own finish.
  float clay=smoothstep(.025,.105,baseColor.r-baseColor.b)*smoothstep(.16,.33,baseColor.r);
  vec2 brick=vec2(mix(vPos.x,vPos.z,step(.5,abs(n.x)))*3.2,vPos.y*9.4);
  brick.x+=mod(floor(brick.y),2.)*.5;
  float mortar=(1.-smoothstep(.025,.069+range*.0013,materialEdge(brick)))*
   (1.-smoothstep(6.,19.,textureFootprint));
  float block=planeNoise(vec3(floor(brick)*.65,6.));
  if(uHigh>4.5){
   float chip=noise3(vPos*11.);
   float reliefFade=(1.-smoothstep(7.,22.,textureFootprint))*(.33+.67*clay);
   vec2 slope=reliefSlope(brick,.030)*reliefFade*1.16;
   vec3 alongWall=abs(n.x)>.5?vec3(0.,0.,1.):vec3(1.,0.,0.);
   reliefNormal=normalize(n-alongWall*slope.x-vec3(0.,slope.y,0.));
   material*=1.+reliefFade*(-.185*(1.-reliefHeight(brick,.030))+.14*(chip-.5));
   baseColor*=mix(vec3(.92,.95,1.01),vec3(1.05,1.015,.95),block);
  }
  material*=1.+fade*(.28*(plaster-.5)+.31*(weathering-.5)+.17*(fine-.5)
    -.21*plinth+clay*(-.31*mortar+.24*(block-.5)));
 }
}
if(vGlow<-.5 && vGlow> -1.5){ // Bark: vertical fissures and mottled ridges
 vec3 p=vPos*vec3(17.,1.8,17.);float ridges=.6;if(uLite<.5)ridges=noise3(p)+.35*noise3(p*2.7);else ridges=.55+.2*sin(p.x+p.z);material=.62+.52*ridges+.12*grain;baseColor=mix(baseColor*.65,baseColor*1.15,smoothstep(.25,.85,ridges));
}else if(vGlow< -1.5 && vGlow> -2.5){ // Leaves: small tonal patches and transmission
 float mottles=.5;if(uLite<.5)mottles=noise3(vPos*13.);material=.72+.42*mottles+.16*grain;nd=max(nd,.18*max(dot(-n,sun),0.));
 if(uHigh>3.5){
  float canopy=noise3(vPos*3.8);
  vec3 leafTint=mix(vec3(.71,.85,.76),vec3(1.20,1.12,.74),smoothstep(.28,.73,canopy));
  baseColor*=leafTint;
  nd=max(nd,.34*max(dot(-n,sun),0.)*canopy);
 }
}
float hemi=.50+.31*n.y;vec3 ambient=uSkyTint*(.18+.48*uDay)*hemi+vec3(.026,.034,.056)+vec3(.10,.13,.19)*night*(.50+.50*max(n.y,0.));vec2 interiorClearance=uInteriorBox.zw-abs(vPos.xz-uInteriorBox.xy);float solar=min(interiorClearance.x,interiorClearance.y)>.025?1.:sunVisibility(n,nd);vec3 direct=uSunTint*(nd*uDirect*.82*solar);vec3 c=baseColor*material*(ambient+direct);
if(uHigh>4.5 && uInteriorBox.z<.1 && vGlow>=0.&&vGlow<.1&&vPos.y>.33&&vPos.y<1.22
 &&baseColor.r>baseColor.g*1.17&&baseColor.g>baseColor.b*1.14){
 // Wood slats and street furniture show their grain at pedestrian distance.
 float timberFade=1.-smoothstep(5.,17.,textureFootprint);
 float grainLine=noise3(vPos*vec3(2.5,43.,67.));
 c*=1.+timberFade*(grainLine-.5)*.43;
}
if(uHigh>4.5&&vGlow>=0.&&vGlow<.14){
 // Use the perturbed normal for light on relief, with a separate sky contribution in shade.
 float shadedFacing=max(dot(reliefNormal,sun),0.);
 float outdoorRelief=uInteriorBox.z<.1?1.:step(.003,dot(n,uEye-vPos));
 c+=baseColor*material*uSunTint*(shadedFacing-nd)*uDirect*.82*solar*outdoorRelief;
 c+=baseColor*material*uSkyTint*(reliefNormal.y-n.y)*.16*uDay*outdoorRelief;
 if(vPos.y<1.4&&(uInteriorBox.z<.1||min(uInteriorBox.z-abs(vPos.x-uInteriorBox.x),uInteriorBox.w-abs(vPos.z-uInteriorBox.y))<.012)){
  float contact=texture2D(uStreetContact,clamp((vPos.xz+110.)/280.,0.,1.)).r;
  float groundFade=1.-smoothstep(.23,1.36,vPos.y);
  c*=1.-contact*groundFade*.60;
 }
}
// Interior illumination belongs to the building being rendered, not to the viewer.
vec2 edge=uInteriorBox.zw-abs(vPos.xz-uInteriorBox.xy);float indoor=step(.025,min(edge.x,edge.y));vec3 local=baseColor*material*(vec3(.57,.51,.43)+uDay*vec3(.11,.14,.18)+vec3(.22,.19,.15)*max(n.y,0.));local=mix(baseColor*material*(vec3(.035,.044,.060)+uDay*vec3(.28,.31,.34)),local,uBuildingPower);c=mix(c,local,indoor);
 // Local warm light pools for the four hanging chandeliers and side sconces.
 if(indoor>.5&&abs(uInteriorBox.x-147.5)<.01&&abs(uInteriorBox.y-22.5)<.01&&abs(uInteriorBox.z-10.5)<.01){
  vec3 p=vec3(vPos.x-uInteriorBox.x,vPos.y-.22,vPos.z-uInteriorBox.y);
  float nearestZ=clamp(floor((p.z+8.)/4.)*4.-6.,-6.,6.);
  vec3 L=vec3(0.,5.60,nearestZ)-p;float D=length(L);
  float att=1./(1.+.10*D*D);
  float sideZ=clamp(floor((p.z+12.36)/4.15)*4.15-10.30,-10.30,10.30);
  vec3 W=vec3(sign(p.x)*9.95,3.90,sideZ)-p;float WD=length(W);
  float warm=att*(.20+.80*max(dot(n,L/max(D,.01)),0.))+.48/(1.+.32*WD*WD)*(.25+.75*max(dot(n,W/max(WD,.01)),0.));
  c+=baseColor*material*vec3(1.,.77,.48)*warm*.74*uBuildingPower;
 }
if(uHigh>.5){
 vec3 view=normalize(uEye-vPos);
 float skyFacing=clamp(.48+.47*n.y,0.,1.);
 float groundFacing=max(-n.y,0.);
 vec3 daylightBounce=baseColor*material*uDay*
  (uSkyTint*(.04+.16*skyFacing)+vec3(.17,.129,.089)*groundFacing);
 float moonFacing=max(dot(n,normalize(vec3(-sun.x,max(.12,-sun.y),-.35))),0.);
 vec3 moonlight=baseColor*vec3(.13,.20,.37)*moonFacing*night*(.24+.25*skyFacing);
 float rim=pow(max(1.-abs(dot(n,view)),0.),3.)*skyFacing;
 c+=(daylightBounce+moonlight+baseColor*uSkyTint*rim*.10)*(1.-indoor);

 // The ceiling light fades at the current room's walls and floor.
 if(uIndoor>.5&&indoor>.5&&uBuildingPower>.0&&uRoomHalf.x>.0){
  vec3 lampDelta=uLamp-vPos;
  vec2 roomEdge=uRoomHalf-abs(lampDelta.xz);
  float roomMask=smoothstep(.0,.22,min(roomEdge.x,roomEdge.y));
  float floorMask=smoothstep(-.15,.01,lampDelta.y)*(1.-smoothstep(2.64,2.80,lampDelta.y));
  float lambert=max(dot(n,lampDelta/max(length(lampDelta),.02)),0.);
  float attenuation=1./(1.+.23*dot(lampDelta,lampDelta));
  vec3 lampColor=vec3(1.,.81,.59);
  c+=baseColor*material*lampColor*roomMask*floorMask*attenuation*(.12+.88*lambert)*uBuildingPower*(.30+.58*night);
 }
}
if(vGlow>7.0){
 float t=uWaterTime;float rip=sin(vPos.x*9.+vPos.z*6.+t*2.)*.5+sin(vPos.z*13.-vPos.x*4.-t*2.9)*.5;
 float fres=pow(1.-abs(dot(n,normalize(uEye-vPos))),3.);
 vec3 lake=mix(vec3(.035,.21,.25),vec3(.12,.54,.64),.55+.30*rip);
 if(vGlow>8.){
  c=mix(vec3(.12,.45,.54),vec3(.82,.95,.99),.55+.35*sin(vPos.y*27.+t*7.+vPos.x*4.));c*=.36+.64*uDay;c+=vec3(.09,.18,.20)*night;
  if(uHigh>2.5&&hasWaterDetail()){
   float distanceFromJet=length(vPos.xz-fountainCenter());
   float flow=sin(distanceFromJet*47.+vPos.y*17.-t*16.);
   float threads=sin(vPos.y*61.-distanceFromJet*29.-t*23.);
   float beads=smoothstep(.12,.91,flow*.62+threads*.38);
   float sparkle=pow(max(dot(n,normalize(sun+normalize(uEye-vPos))),0.),22.);
   c=mix(vec3(.10,.32,.38),vec3(.86,.97,1.),.32+beads*.52)*(.40+.60*uDay);
   c+=uSunTint*sparkle*uDirect*(.35+.38*beads);
  }
 }else {
  c=mix(lake,uFog,.22+.37*fres)*(.34+.66*uDay);
  vec3 view=normalize(uEye-vPos);
  vec3 wave=normalize(n+vec3(.12*rip,0.,.10*sin(vPos.x*12.+t)));
  float spec=pow(max(dot(wave,normalize(sun+view)),0.),32.);
  if(uHigh>2.5&&n.y>.65&&hasWaterDetail()){
   vec2 p=vPos.xz-fountainCenter();
   float sector=floor(atan(p.y,p.x)/.785398+.5)*.785398;
   vec2 impactPoint=vec2(cos(sector),sin(sector))*1.62;
   vec2 rippleDelta=p-impactPoint;
   float distanceFromImpact=max(.001,length(rippleDelta));
   float phase=distanceFromImpact*45.-t*13.;
   float rings=sin(phase)*exp(-distanceFromImpact*3.4);
   vec2 tilt=rippleDelta/distanceFromImpact*rings*.15+vec2(rip,sin(p.y*14.-t*3.))*.066;
   wave=normalize(n+vec3(tilt.x,0.,tilt.y));
   vec3 ray=reflect(-view,wave);
   float F=pow(max(1.-abs(dot(wave,view)),0.),4.);
   float foam=(1.-smoothstep(.045,.19,distanceFromImpact))*(.5+.5*sin(phase*.49));
   float caustics=pow(max(0.,sin(p.x*23.+p.y*15.+t*2.)*sin(p.y*22.-p.x*11.-t*2.7)),3.);
   vec3 sky=mix(uFog,uSkyTint,clamp(ray.y,.0,1.));
   c=mix(vec3(.024,.21,.25)+vec3(.10,.19,.13)*caustics*uDirect,sky,.18+.66*F)*(.50+.50*uDay);
   c=mix(c,vec3(.76,.90,.92)*(.44+.56*uDay),foam*.53);
   spec=pow(max(dot(wave,normalize(sun+view)),0.),58.);
  }
  c+=uSunTint*spec*uDirect*.65;
 }
}
else if(vGlow>4.5){float on=night;vec3 glow=vGlow>5.5?vec3(1.,.075,.025):vec3(.90,.96,1.);c=baseColor*(.58+.4*uDay)+glow*(.20+2.35*on);}
else if(isStreetLens){
 // Keep the diffuser visible in daylight, and make the powered lens bright
 // enough to remain visible through night fog and contribute to bloom.
 float lampOn=1.-smoothstep(.22,.53,uDay);
 c=mix(c*.72,vec3(1.50,1.35,1.10),lampOn);
}else if(vGlow>3.){c=baseColor*(.58+.35*uDay)+vec3(1.,.92,.72)*night*2.05*uBuildingPower;}
else if(vGlow>2.){vec3 view=normalize(uEye-vPos);float spec=pow(max(dot(n,normalize(sun+view)),0.),24.);c+=uSunTint*spec*uDirect*.24*solar;}
else if(abs(vGlow-.39)<.004)c+=baseColor*.17*uBuildingPower; // evenly lit interior lining and light boxes
else c+=baseColor*((abs(vGlow-.125)<.004||(vGlow>.175&&vGlow<.215)||(vGlow>.225&&vGlow<.255))?0.:max(vGlow,0.))*(.18+.92*(1.-uDay))*uBuildingPower;
// Local pools of warm light beneath the nearest street luminaires.
if(night>.005 && indoor<.5 && !isStreetLens){
 vec4 illumination=texture2D(uCityLights,clamp((vPos.xz+110.)/280.,0.,1.))*2.;
 float h=max(vPos.y-.22,0.);float response=.36+.64*max(n.y,0.);
 float street=illumination.r*(1.-smoothstep(3.8,9.,h))*response;
 float windows=illumination.g*(1.-smoothstep(1.5,7.,h))*(.52+.48*max(n.y,0.));
 if(uHigh>.5){
  float cone=illumination.b*(1.-smoothstep(2.2,5.4,h))*response;
  float spill=illumination.a*(1.-smoothstep(.6,3.4,h));
  vec3 lampColor=mix(vec3(.79,.88,1.),vec3(1.,.81,.49),clamp(cone*.85,0.,1.));
  float lampSpill=street*.65+cone*.90;
   lampSpill=lampSpill/(1.+.43*lampSpill);
   c+=baseColor*night*(lampColor*lampSpill+vec3(1.,.72,.43)*(windows*.80+spill*.66));
 }else c+=baseColor*night*(vec3(1.,.83,.60)*street/(1.+.24*street)+vec3(1.,.69,.36)*windows);
}
bool wetRoad=abs(vPos.y-.005)<.002;
bool wetWalk=uHigh>2.5&&vGlow>=0.&&vGlow<.1&&uInteriorBox.z<.1
 &&abs(vPos.y-.22)<.009&&dot(baseColor,vec3(.2126,.7152,.0722))>.49
 &&max(baseColor.r,max(baseColor.g,baseColor.b))-min(baseColor.r,min(baseColor.g,baseColor.b))<.17;
if(uLite<.5&&uWet>.01&&n.y>.98&&(wetRoad||wetWalk)){
 vec2 pos=vPos.xz;float patches=sin(pos.x*1.29+sin(pos.y*.57))+sin(pos.y*.97+sin(pos.x*.73));
 if(uHigh>.5)patches+=.55*planeNoise(vec3(pos*.95,3.))+.20*planeNoise(vec3(pos*3.,7.));
 float water=smoothstep(.70,1.60,patches)*uWet;
 float sheen=.28+.62*pow(1.-abs(normalize(uEye-vPos).y),2.);
 vec3 reflectedSky=uFog*(.60+.30*uDay);
 if(uHigh>.5){
  vec3 view=normalize(uEye-vPos);
  vec3 ripples=normalize(vec3(.018*sin(pos.x*17.+pos.y*9.-uWaterTime*5.),1.,.022*sin(pos.y*13.-uWaterTime*4.)));
  vec3 reflected=reflect(-view,ripples);
  float glintI=max(dot(reflected,sun),0.);
  float glint=pow(glintI,30.)*.50+pow(glintI,125.)*.86;
  reflectedSky=mix(uFog,uSkyTint,clamp(reflected.y,.0,1.)*.65)*(.56+.44*uDay);
  reflectedSky+=uSunTint*glint*uDirect*solar;
  if(uHigh>2.5){
   float fine=sin(pos.x*17.+pos.y*11.-uWaterTime*7.)*sin(pos.y*13.-uWaterTime*5.)*(1.-smoothstep(5.,23.,textureFootprint));
   reflectedSky+=uSunTint*pow(glintI,54.)*solar*uDirect*(.08+.23*max(fine,0.));
   float darkPatches=planeNoise(vec3(pos*2.4,11.));
   water=max(water,uWet*smoothstep(.52,.76,darkPatches)*.28);
  }
  vec4 light=texture2D(uCityLights,clamp((vPos.xz+reflected.xz*3.+110.)/280.,0.,1.));
  reflectedSky+=night*((light.r+.40*light.b)*vec3(.97,.62,.34)+(light.g+.70*light.a)*vec3(.86,.52,.24))*sheen;
 }
 if(uHigh>2.5){
  // Irregular connected puddles rather than a uniform mirror over the road.
  float hollow=noise3(vec3(pos*.36,2.7))*.75+noise3(vec3(pos*1.15,4.5))*.25;
  float puddle=smoothstep(.46,.64,hollow+uWet*.12)*smoothstep(.16,.55,uWet);
  if(wetWalk){
   // Compact shallow pools form independently of the road's depressions.
   float walkHollow=planeNoise(vec3(pos*vec2(.64,.52),17.))*.76+planeNoise(vec3(pos*1.75,31.))*.24;
   puddle=smoothstep(.51,.625,walkHollow+uWet*.095)*smoothstep(.24,.64,uWet);
   water*=.21;
   sheen=max(sheen,.70);
   reflectedSky=mix(reflectedSky,uFog*(.66+.27*uDay),.23);
  }
  vec2 dropTile=floor(pos*2.1);
  vec2 center=vec2(hash(vec3(dropTile,6.)),hash(vec3(dropTile,12.)))*.58+.21;
  vec2 dropDelta=fract(pos*2.1)-center;
  float radius=max(.001,length(dropDelta));
  float drop=fract(uWaterTime*1.55+hash(vec3(dropTile,7.)));
  float ringDelta=radius-drop*.63;
  float envelope=smoothstep(0.,.12,drop)*(1.-smoothstep(.63,1.,drop));
  float ring=sin(ringDelta*(wetWalk?52.:63.))*(1.-smoothstep(.025,.105,abs(ringDelta)))*envelope*rainAmount();
  float grazing=1.-smoothstep(.13,.49,facing);
  float rippleFade=(1.-smoothstep(4.,20.,textureFootprint))*(1.-.85*grazing)*smoothstep(0.,.7,puddle);
  vec2 drift=vec2(sin(pos.y*3.6+uWaterTime*2.),sin(pos.x*3.2-uWaterTime*1.8));
  vec2 offset=(dropDelta/radius*ring*(wetWalk?.00085:.0016)+drift*.00040)*rippleFade;
  vec4 street=reflectedStreet(offset,wetWalk,grazing);
  float mask=puddle*street.a;
  reflectedSky=mix(reflectedSky,street.rgb,(wetWalk?.46:.84)*mask);
  if(wetWalk){
   c*=1.-puddle*.24;
   reflectedSky+=vec3(.045,.055,.063)*max(ring,0.)*rippleFade;
  }
  water=max(water,puddle*(wetWalk?.93:.86))*(.98+.045*ring*rippleFade);
 }
 c=mix(c*(1.-.22*uWet),reflectedSky,clamp(water*sheen,0.,.92));
}
float distanceToEye=textureRange;
float fogColorMix=0.;
vec3 scatteringColor=uFog;
float fog=1.-exp(-distanceToEye*(.0021+.0024*(1.-uDay)));
if(uHigh>1.5&&indoor<.5){
 vec3 ray=(vPos-uEye)/max(distanceToEye,.02);
 float lowAir=exp(-max(vPos.y,0.)*.095)*exp(-max(uEye.y,0.)*.03);
 float horizon=pow(max(1.-abs(ray.y),0.),3.);
 float sunward=pow(max(dot(ray,sun),0.),7.);
 fogColorMix=clamp(.36*horizon*sunward*lowAir+.22*night+.16*uWet,0.,.85);
 vec3 warmAir=uSunTint*vec3(.83,.70,.57)*(.41+.59*uDay);
 if(uHigh>3.5){
  fogColorMix+=.16*horizon*smoothstep(34.,120.,distanceToEye);
  warmAir=mix(warmAir,uSkyTint*(.69+.23*uDay),.28);
 }
 vec3 coldAir=mix(vec3(.095,.14,.26),uSkyTint,.29);
 scatteringColor=mix(warmAir,coldAir,night);
 fog=1.-exp(-distanceToEye*(.0017+.0025*night+lowAir*(.0018*horizon+.0014*uWet)));
 if(uHigh>4.5){
  float airPerspective=smoothstep(24.,132.,distanceToEye);
  float haze=airPerspective*(.15+.12*lowAir+.075*uWet);
  fog=1.-(1.-fog)*(1.-haze);
  fogColorMix=mix(fogColorMix,.10+.40*night,airPerspective*.42);
 }
}
// Soft filmic shoulder, retaining the existing material palette.
if(uHigh>.5){
 float luminance=dot(c,vec3(.2126,.7152,.0722));
 c=mix(vec3(luminance),c,1.12);
 c=c*1.17/(1.+.22*max(luminance,0.));
 if(uHigh>3.5){
  float softLight=smoothstep(.025,.38,luminance);
  c=mix(c*vec3(.88,.96,1.075),c*vec3(1.14,1.045,.93),softLight*uDay);
  c*=.92+.16*smoothstep(.045,.52,luminance);
 }
}
c=pow(clamp(c,0.,1.3),vec3(.83));float visibleFog=isStreetLens?fog*(1.-.68*night):fog;gl_FragColor=vec4(mix(clamp(c,0.,1.),mix(uFog,scatteringColor,fogColorMix),min(visibleFog,.95)),1.);}`;
return {VS, FS, shadowUniforms, shadowLighting, waterUniforms, waterHelpers};
})();
