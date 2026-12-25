const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:800,height:500}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  for(const mode of (process.env.MODES||'cold,warm,fallback').split(',')){
   await page.goto('http://127.0.0.1:8000/?quality=balance&turbo=1&diagnostics'+(mode==='fallback'?'&wasm=0&cache=0':''));
   const t=Date.now();
   await page.click('#mlIntroPlay');
   await page.waitForSelector('#modertonBoot',{state:'hidden',timeout:150000});
   const data=await page.evaluate(()=>({title:document.title,stats:modertonBoot.stats,wasm:modertonDebug.renderStats().rustStreets}));
   console.log(mode,Date.now()-t,data);
   assert.deepEqual(errors,[]);
   if(data.stats){
    assert.equal(data.wasm,mode!=='fallback');
    assert.equal(data.stats.meshes>0,mode!=='fallback');
    assert.equal(data.stats.packed>0,mode!=='fallback');
    if(mode==='warm')assert.equal(data.stats.hits,12);
   }
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
