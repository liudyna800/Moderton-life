// Optional development check: node scripts/benchmark-tablet.cjs http://127.0.0.1:8000/
// Requires Playwright and Chromium. Each run uses a temporary browser profile.
// The game keeps its own requestAnimationFrame, GPU calls, timing and simulation.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const url=new URL(process.argv[2]||'http://127.0.0.1:8000/');
// BALANCE=1 runs the full mobile preset, without the simplified tablet world.
const balance=process.env.BALANCE==='1';
url.search=balance?'quality=balance&fps=lock30&meter=1&diagnostics':'tablet=1&fps=45&meter=1&diagnostics';
if(process.env.TURBO==='1')url.searchParams.set('turbo','1');
if(process.env.WASM==='0')url.searchParams.set('wasm','0');
const probe=process.env.PROBE||'normal';
assert.ok(['normal','noDraw','smallViewport'].includes(probe));
const legFrames=balance?(probe==='smallViewport'?12:32):80,warmup=balance?4:6;
function report(rows){
 const intervals=rows.map(row=>row.ms).sort((a,b)=>a-b);
 const mean=key=>rows.reduce((s,r)=>s+r[key],0)/rows.length;
 return {
  frames:rows.length, avgMs:+mean('ms').toFixed(1),p95Ms:+intervals[Math.ceil(.95*rows.length)-1].toFixed(1),
  fps:+(1000/mean('ms')).toFixed(1), avgCodeMs:+mean('code').toFixed(1),
  smoothedCpuMs:Object.fromEntries(['worldCpuMs','actorCpuMs','shadowCpuMs','trafficCpuMs'].map(key=>[key,+mean(key).toFixed(2)])),
  averageWorldTriangles:Math.round(mean('triangles')),averageWidth:Math.round(mean('width')),
  compiles:rows.reduce((s,r)=>s+r.compiles,0)
 };
}
async function run(){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
  args:process.env.SOFTWARE_GL?['--enable-unsafe-swiftshader']:[]});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:1200,height:750}});
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{if(m.text().includes('Moderton Life frame')||m.text().includes('Static shader unavailable')||m.text().includes('Using shared Balance shader'))errors.push(m.text());});
  await page.addInitScript(({count,probe})=>{
   // Diagnostic controls only. Neither modified run is a playable FPS result.
   const gl=WebGLRenderingContext.prototype;
   if(probe==='noDraw'){
    gl.drawArrays=gl.drawElements=()=>{};
   }else if(probe==='smallViewport'){
    const viewport=gl.viewport;
    gl.viewport=function(x,y,w,h){return viewport.call(this,x,y,w>>2,h>>2);};
   }
   const request=window.requestAnimationFrame.bind(window);
   const route=window.bench={index:-1,rows:[]};
   let previous=0;
   // Put the camera at identical coordinates just before each game frame.
   window.requestAnimationFrame=callback=>request(now=>{
    if(callback.name!=='frame'||route.index<0)return callback(now);
    const d=window.modertonDebug,leg=Math.floor(route.index/count);
    if(leg>=2){route.done=true;return callback(now);}
    const i=route.index%count,t=i/count,frame=d.engine().renderFrame;
    const site=leg?d.privateHouses[0]:d.centralRetailShops[0];
    Object.assign(d.player,{x:site.x-3+6*t,z:site.entryZ+site.front*4,
     yaw:Math.PI*.5+.75*Math.sin(t*2*Math.PI),pitch:0,floor:0});
    const before=d.worldStaticAudit.indexCompiles,start=performance.now();
    callback(now);
    const code=performance.now()-start;
    // A skipped display refresh is not a game frame.
    if(frame!==undefined&&frame===d.engine().renderFrame)return;
    route.index++;
    const stats=d.renderStats();
    route.rows.push({...stats,leg,i,ms:start-previous,code,triangles:stats.triangles,
     wasm:stats.rustStreets,width:stats.renderWidth,compiles:d.worldStaticAudit.indexCompiles-before});
    previous=start;
   });
  },{count:legFrames,probe});
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const start=Date.now();
  await page.click('#mlIntroPlay');
  await page.waitForSelector('#modertonBoot',{state:'hidden',timeout:120000});
  const bootMs=Date.now()-start;
  assert.ok(await page.evaluate(()=>!!document.getElementById('world').getContext('webgl')));
  await page.evaluate(()=>{document.querySelector('#play').click();window.bench.index=0;});
  await page.waitForFunction(()=>window.bench.done,null,{timeout:balance?720000:240000});
  const {rows,glError,mode}=await page.evaluate(()=>({rows:window.bench.rows,
   glError:document.getElementById('world').getContext('webgl').getError(),mode:modertonDebug.renderStats().mode}));
  assert.equal(mode,balance?'balance':'fast');
  if(balance){
   assert.ok(await page.evaluate(()=>modertonDebug.engine().locked30));
   assert.ok(rows.every(row=>row.width===1200));
  }
  assert.equal(glError,0);
  assert.deepEqual(errors,[]);
  assert.equal(rows.length,legFrames*2);
  console.log(JSON.stringify({probe,wasm:rows.at(-1).wasm,turbo:url.searchParams.has('turbo'),title:await page.title(),bootMs,
   shops:report(rows.filter(r=>!r.leg&&r.i>=warmup)),houses:report(rows.filter(r=>r.leg&&r.i>=warmup))},null,2));
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
