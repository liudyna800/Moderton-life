// Integration regressions. Serve this checkout locally first; set URL / CHROMIUM_PATH as needed.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
 const address=process.env.URL||'http://127.0.0.1:8721/';
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader']});
 try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});
  const origin=new URL(address).origin;
  await context.route('**/*',route=>new URL(route.request().url()).origin!==origin||/\.(?:mp3|bin)$/.test(new URL(route.request().url()).pathname)?route.abort():route.continue());
  const page=await context.newPage(),errors=[];
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>{
    if(fn.name!=='frame')return raf(fn);
    window.testFrame=fn;
    if(!window.initialFrame){window.initialFrame=true;return raf(()=>fn(50000));}
   };
   for(const proto of [window.WebGLRenderingContext?.prototype,window.WebGL2RenderingContext?.prototype]){
    if(!proto)continue;
    const locations=new WeakMap(),original=proto.getUniformLocation,set=proto.uniformMatrix4fv;
    proto.getUniformLocation=function(program,name){const location=original.call(this,program,name);if(location)locations.set(location,name);return location;};
    proto.uniformMatrix4fv=function(location,...args){if(locations.get(location)==='uVP')window.testCameraMatrix=Array.from(args[1]);return set.call(this,location,...args);};
   }
  });
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Moderton Life (frame|boot)/.test(m.text())){errors.push(m.text());console.error(m.text());}});
  await page.goto(address+'?quality=balance&turbo=1&diagnostics&tablet=1&fps=lock30');
  await page.click('#mlIntroPlay');
  console.log('Clicked launch');
  await page.waitForFunction(()=>{const boot=document.querySelector('#modertonBoot');return !boot||boot.hidden||getComputedStyle(boot).display==='none'||boot.getAttribute('aria-busy')==='false';},null,{timeout:120000});
  const bootMessage=await page.locator('#modertonBoot').isVisible()?await page.locator('#modertonBoot').innerText():'';
  if(bootMessage.includes('Ошибка')||errors.length)throw Error(bootMessage+' '+errors.join('; '));
  console.log('WebGL boot complete');
  const timings=await page.evaluate(()=>{
   const d=modertonDebug,w=document.querySelector('#world'),check=(ok,msg)=>{if(!ok)throw Error(msg);};
   check(Boolean(w.getContext('webgl2')||w.getContext('webgl')),'Expected actual WebGL');
   const click=s=>document.querySelector(s).click(),checkPause=p=>check(d.paused()===p,'Unexpected pause state');
   checkPause(true);click('#cityMenu95');click('#cityClose');checkPause(true);
   check(document.querySelector('#play').textContent.includes('Начать жизнь'),'Visiting phone must not start the game');
   click('#cityMenu95');dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}));checkPause(true);check(document.querySelector('#play'),'Escape did not return to title');
   click('#cityMenu95');click('.phoneUnlock');click('[data-phone="apps"]');
   const search=document.querySelector('#phoneAppSearch');search.value='финансы';search.dispatchEvent(new Event('input'));
   check(document.querySelectorAll('.phoneAppDrawer .phoneApp:not([hidden])').length===1,'Phone app search');
   click('#cityClose');click('#play');
   checkPause(false);click('#cityPhone');click('#cityClose');checkPause(false);
   const p=d.player,pitch=p.pitch,yaw=p.yaw,joystick=document.querySelector('#joystick'),r=joystick.getBoundingClientRect();
   const send=(target,type,id,x=0,y=0)=>target.dispatchEvent(new PointerEvent(type,{pointerType:'touch',pointerId:id,clientX:x,clientY:y,button:0,bubbles:true}));
   // Synthetic pointer ids intentionally cannot be captured: the window fallback must work.
   const initial={...d.snapshot().player};
   const eyeHeight=1.67+.044;
   const point=[initial.x+7*Math.sin(yaw)*Math.cos(pitch),eyeHeight+7*Math.sin(pitch),initial.z+7*Math.cos(yaw)*Math.cos(pitch),1];
   const clip=(m,point)=>{const a=[0,0,0,0];for(let row=0;row<4;row++)for(let col=0;col<4;col++)a[row]+=m[col*4+row]*point[col];return [a[0]/a[3],a[1]/a[3]];};
   testFrame(50100);
   const before=clip(testCameraMatrix,point);
   send(joystick,'pointerdown',41,r.left+r.width*.8,r.top+r.height/2);
   check(joystick.classList.contains('engaged'),'Joystick active');
   send(w,'pointerdown',42,195,410);send(window,'pointermove',42,225,430);
   check(Math.abs(p.yaw-(yaw-.12))<1e-6&&Math.abs(p.pitch-(pitch-.06))<1e-6,'Direct right/down look delta');
   testFrame(50200);
   const after=clip(testCameraMatrix,point);
   check(after[0]<before[0]&&after[1]>before[1],'WebGL view moves right/down: fixed point must move left/up on screen');
   check(Math.hypot(p.x-initial.x,p.z-initial.z)>0,'Joystick did not move while swiping camera');
   send(window,'pointercancel',41);check(!joystick.classList.contains('engaged'),'Joystick did not release outside control');
   send(window,'pointerup',42);const endYaw=p.yaw;send(window,'pointermove',42,260,460);check(p.yaw===endYaw,'Camera moved after release');
   send(joystick,'pointerdown',43,r.left+r.width*.8,r.top+r.height/2);click('#menu');
   check(!joystick.classList.contains('engaged'),'Stuck joystick after pause');checkPause(true);
   const save=JSON.parse(JSON.stringify(d.snapshot())),npcs=d.npcs.slice(0,700);
   save.relationships=Object.fromEntries(npcs.map(n=>[n.name,2]));
   save.cityLife.contacts=Object.fromEntries(npcs.map(n=>[n.id,1]));
   save.cityLife.chatDay=Object.fromEntries(npcs.map(n=>[n.id,save.day]));
   save.cityLife.contactStars=npcs.map(n=>String(n.id));
   d.setTime(720);
   const job=d.cityLife.jobs()[0];
   check(Boolean(job),'Need a generated delivery during working hours');
   const today=d.getGameTime().day;
   save.day=today;save.minutes=720;save.cityLife.daily.day=today;
   save.cityLife.chatDay=Object.fromEntries(npcs.map(n=>[n.id,today]));save.cityLife.delivery=job;
   const persisted=d.importSave(save);
   check(persisted===true,'Normal import was not written to local storage');
   const originalStorageWrite=Storage.prototype.setItem;
   Storage.prototype.setItem=function(k,v){
    if(k==='modertonlife-save')throw new DOMException('Test quota','QuotaExceededError');
    return originalStorageWrite.call(this,k,v);
   };
   try{
    check(d.importSave(save)===false,'Blocked local save was reported as persisted');
    check(document.querySelector('#toast').textContent.includes('только на эту сессию'),'Missing session-only import notice');
   }finally{Storage.prototype.setItem=originalStorageWrite;}
   const restored=d.snapshot(),savedContacts=restored.cityLife;
   check(Object.keys(restored.relationships).length===Object.keys(save.relationships).length,'Lost relationship records');
   check(Object.keys(savedContacts.contacts).length===npcs.length,'Lost phone contacts');
   check(Object.keys(savedContacts.chatDay).length===npcs.length,'Lost same-day contacts');
   check(savedContacts.contactStars.length===npcs.length,'Lost starred contacts');
   check(savedContacts.delivery?.reward===job.reward,'Delivery reward reduced when importing save');
   click('#play');
   check(!document.querySelector('#guidance').hidden||d.guidance.points.length,'Delivery navigation was not restored');
   const atBusiness=key=>{
    const b=d.buildings[Number(key.slice(1))];Object.assign(p,{x:b.x,z:b.z,floor:0,stairActive:false});
   };
   atBusiness(job.source);
   check(d.cityLife.courier()&&d.cityLife.snapshot().delivery?.stage==='drop','Pickup did not transition to drop-off');
   const oldCash=d.getCash();
   atBusiness(job.dest);
   check(d.cityLife.courier()&&d.cityLife.snapshot().delivery===null,'Drop-off did not complete order');
   check(d.getCash()-oldCash===job.reward,'Incorrect delivery payout');
   return {residents:npcs.length,deliveryReward:job.reward};
  });
  assert.deepEqual(errors,[]);
  console.log('Player regressions passed',timings);
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
