// Serve the build locally. Pass a directory for the reference frame files.
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
 try{
 const page=await browser.newPage({viewport:{width:480,height:300},hasTouch:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.text().includes('Moderton Life frame'))errors.push(m.text());});
 await page.addInitScript(noMulti=>{
  if(noMulti){
   const get=WebGLRenderingContext.prototype.getExtension;
   WebGLRenderingContext.prototype.getExtension=function(name){return name==='WEBGL_multi_draw'?null:get.call(this,name);};
  }
  let seed=123;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  Date.now=()=>1700000000000;
  const raf=requestAnimationFrame.bind(window);
  window.requestAnimationFrame=fn=>{
   if(fn.name!=='frame')return raf(fn);
   window.tick=fn;
   if(!window.initial){window.initial=true;return raf(()=>fn(50000));}
  };
 },!!process.env.NO_MULTI);
 await page.goto((process.env.URL||'http://127.0.0.1:8000/')+'?quality=balance&fps=fixed&diagnostics'+(process.env.MULTI?'&multi=1':''));
 await page.click('#mlIntroPlay');
 await page.waitForSelector('#modertonBoot',{state:'hidden',timeout:120000});
 for(const scene of ['shops','houses','inside']){
  const result=await page.evaluate(scene=>{
   const d=modertonDebug,s=scene==='houses'?d.privateHouses[0]:d.centralRetailShops[0];
   Object.assign(d.player,{x:s.x,z:scene==='inside'?s.z:s.entryZ+s.front*4,yaw:Math.PI/2,pitch:0,floor:0});
   const gl=document.querySelector('#world').getContext('webgl'),pixels=new Uint8Array(gl.drawingBufferWidth*gl.drawingBufferHeight*4);
   const times=[];
   for(let i=0;i<4;i++){
    const t=performance.now();window.tick(window.testClock=(window.testClock||50000)+250);
    gl.readPixels(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(i)times.push(Math.round(performance.now()-t));
   }
   const stats=d.renderStats();
   let data='';
   for(let i=0;i<pixels.length;i+=8192)data+=String.fromCharCode(...pixels.subarray(i,i+8192));
   return {data:btoa(data),times,triangles:stats.triangles,skipped:stats.skippedTriangles,error:gl.getError()};
  },scene);
  const pixels=Buffer.from(result.data,'base64');delete result.data;
  assert.equal(result.error,0);assert.ok(result.triangles>0);
  const path=process.argv[2]+'/'+scene+'.rgba';
  if(process.env.RECORD)fs.writeFileSync(path,pixels);
  else{
   const ref=fs.readFileSync(path);assert.equal(ref.length,pixels.length);
   let diff=0;
   for(let i=0;i<ref.length;i+=4)if(ref.readUInt32LE(i)!==pixels.readUInt32LE(i))diff++;
   result.differentPixels=diff;if(diff)process.exitCode=1;
  }
  console.log(scene,result);
 }
 await page.evaluate(()=>{document.querySelector("#play").click();window.tick(window.testClock+250);});
 assert.ok(await page.evaluate(()=>modertonDebug.renderStats().triangles>0&&document.querySelector("#world").getContext("webgl").getError()===0));
 assert.deepEqual(errors,[]);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
