(()=>{'use strict';
const screen=document.getElementById('modertonBoot'),status=document.getElementById('mlBootStatus'),percent=document.getElementById('mlBootPercent'),fill=document.getElementById('mlBootFill'),track=document.getElementById('mlBootTrack'),step=document.getElementById('mlBootStep'),detail=document.getElementById('mlBootDetail'),errorBox=document.getElementById('mlBootError');
const modules=[{"src":"./config/graphics.js","label":"Настройки графики"},{"src":"./src/rendering/world-shaders.js?v=257","label":"Шейдеры и освещение"},{"src":"./src/data/storefront-art.js","label":"Материалы города"},{"src":"./src/data/dialogue.js","label":"База диалогов"},{"src":"./assets/audio/voice/index.js","label":"Библиотека голосов"},{"src":"./src/audio/voice.js","label":"Звуковой движок"},{"src":"./src/rendering/furniture.js?v=231","label":"Модели мебели"},{"src":"./src/rendering/interior-trim.js?v=231","label":"Интерьеры зданий"},{"src":"./src/rendering/church.js?v=262","label":"Архитектура церкви"},{"src":"./src/ai/dialogue.js?v=262","label":"Память и нейросеть"},{"src":"./dist/game.js?v=264","label":"Moderton Engine"}];
let phase=0,finished=false,failed=false;

// Loading soundtrack is independent of the engine and never delays boot.
function createBootSound(media){
 let stopped=false,fadeTimer=null;
 media.preload='auto';media.loop=true;media.autoplay=false;media.muted=false;media.volume=1;
 function play(){
  if(stopped)return Promise.resolve();
  media.muted=false;media.volume=1;
  // Invoke immediately inside the Play button's trusted click event.
  try{return Promise.resolve(media.play()).catch(()=>{});}catch{return Promise.resolve();}
 }
 function stop(){clearInterval(fadeTimer);media.pause();media.volume=0;try{media.currentTime=0;}catch{}}
 function fade(){
  if(stopped)return;stopped=true;
  if(media.paused){stop();return;}
  const initial=media.volume,start=performance.now(),duration=2209;
  fadeTimer=setInterval(()=>{const t=Math.min(1,(performance.now()-start)/duration);media.volume=Math.max(0,initial*(1-t));if(t>=1)stop();},35);
  setTimeout(stop,duration+209);
 }
 return {play,fade};
}
const bootSound=createBootSound(document.getElementById('mlBootAudio'));
const intro=document.getElementById('mlBootIntro');

// Measure unscaled content and reserve the safe-area padding. Scale only if necessary.
// offset/scroll dimensions are unaffected by CSS scale, so repeated resizes cannot compound.
function fitRatio(w,h,contentW,contentH){return Math.min(1,Math.max(0,w)/Math.max(1,contentW),Math.max(0,h)/Math.max(1,contentH));}
const bootLayout=document.getElementById('mlBootLayout'),introLockup=intro.querySelector('.ml-intro-lockup');
let fitScheduled=false;
function fitBoot(){
 fitScheduled=false;
 if(screen.hidden)return;
 const style=getComputedStyle(screen),number=v=>parseFloat(v)||0;
 const w=Math.max(1,screen.clientWidth-number(style.paddingLeft)-number(style.paddingRight));
 const h=Math.max(1,screen.clientHeight-number(style.paddingTop)-number(style.paddingBottom));
 bootLayout.style.minHeight=h+'px';
 bootLayout.style.setProperty('--ml-fit',String(fitRatio(w,h,Math.max(bootLayout.scrollWidth,bootLayout.offsetWidth),Math.max(bootLayout.scrollHeight,bootLayout.offsetHeight))));
 if(!intro.hidden)introLockup.style.setProperty('--ml-intro-fit',String(fitRatio(Math.max(1,intro.clientWidth-16),Math.max(1,intro.clientHeight-16),Math.max(introLockup.offsetWidth,introLockup.scrollWidth),Math.max(introLockup.offsetHeight,introLockup.scrollHeight))));
}
function scheduleFit(){if(fitScheduled||screen.hidden)return;fitScheduled=true;requestAnimationFrame(fitBoot);}
window.addEventListener('resize',scheduleFit);
window.visualViewport?.addEventListener('resize',scheduleFit);
if(typeof ResizeObserver==='function'){const observer=new ResizeObserver(scheduleFit);observer.observe(screen);observer.observe(bootLayout);observer.observe(introLockup);}
fitBoot();


function stage(n,label,description){if(finished||failed)return;phase=Math.max(phase,n);const p=Math.round(phase/14*100);status.textContent=phase===14?'Джонсон готов':phase>=12?'Завершаем подготовку':'Загрузка мира';percent.firstChild.nodeValue=String(p).padStart(2,'0');fill.style.width=p+'%';track.setAttribute('aria-valuenow',String(p));step.textContent=phase===14?'Город готов':label||'Подготовка города';detail.textContent=description||'';}
function fail(message){if(finished||failed)return;failed=true;screen.classList.remove('ml-await-play');intro.hidden=true;bootSound.fade();screen.setAttribute('aria-busy','false');status.textContent='Не удалось запустить город';detail.textContent='Ошибка запуска';document.getElementById('mlBootErrorText').textContent=message;errorBox.hidden=false;scheduleFit();}
document.getElementById('mlBootRetry').addEventListener('click',()=>location.reload());
window.modertonBoot={stage,fail,ready(){if(finished||failed)return;stage(14,'Город готов','Первый кадр отрисован');finished=true;bootSound.fade();screen.setAttribute('aria-busy','false');screen.classList.add('ml-boot-out');setTimeout(()=>{screen.hidden=true;},450);}};
window.addEventListener('error',e=>{if(finished||failed)return;if((e.target instanceof HTMLScriptElement&&!e.target.dataset.modertonBootManaged)||e instanceof ErrorEvent)fail('Не удалось загрузить или выполнить компонент игры. Попробуйте перезапуск.');},true);
window.addEventListener('unhandledrejection',()=>{if(!finished&&!failed)fail('Ошибка при подготовке игрового мира. Попробуйте перезапуск.');});
const digests={"./config/graphics.js":"973bdecff6fa70087670895e1a5ab6c121c19c66d3b92787cb00facb4c9307ea","./src/rendering/world-shaders.js":"0a27818947fe543e71a3a921ee6292c46d2d9f99606de547b7c47e26ff772313","./src/data/storefront-art.js":"158fec4985cb16667222db24cf0654edd561e6f438f44bdb9941c6b6b3194740","./src/data/dialogue.js":"72e49c6752c9a5ce4eddebb474d025e3561ad8a7b8579de5659f6d38f22e4576","./assets/audio/voice/index.js":"85f0854f32af3f9c6320ec50f040b81f8888116edac729fd1dad75d768a60dd6","./src/audio/voice.js":"6107094aeb3dc3b9165427597a0fd4784560ed14af0c8497b4990c33cd05cfd3","./src/rendering/furniture.js":"9193244a2ea45775491d3304a949b5887f60340e52638ad5be40191cb71ee5ad","./src/rendering/interior-trim.js":"8e427201681c59b5c8a953480b6b5f4a4983dc43c0aa2f150d6f771da63ac782","./src/rendering/church.js":"c5088b92dab0542264a8e18b18942b90b56090997810050dfdeac134b68a1a02","./src/ai/dialogue.js":"1a70b45605970862414e4d84d2cffbfcfb31e501815d80a12208c85c6c92fab2","./dist/game.js":"61a4c84be5f6b79a7c68528f129cb41d5860188ce255a622d41e0df06eff2e3d","./dist/visibility.wasm":"df06ad92e01d34ab122568d37a960f809cec1d60fa8326f7f7f286d7f8ddcd9d"};
const options=new URLSearchParams(location.search);
const stats=window.modertonBoot.stats={hits:0,meshes:0};
const wasmPath='./dist/visibility.wasm';
const cacheName='moderton-boot-'+location.pathname.replace(/[^/]*$/,'');
// Bound every asynchronous boot stage. A hung network or Cache Storage
// operation cannot leave the loading overlay frozen forever.
function deadline(promise,ms,message){
 let timer;return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error(message)),ms))]).finally(()=>clearTimeout(timer));
}
const cacheReady=options.get('cache')!=='0'&&window.isSecureContext&&'caches' in window
 ? deadline(caches.open(cacheName),2500,'Кеш недоступен').catch(()=>null):Promise.resolve(null);
function assetAddress(src){
 const path=src.split('?')[0],digest=digests[path];
 return {path,digest,url:new URL(digest?path+'?v='+digest:src,location.href).href};
}
async function verifiedBytes(response,digest){
 if(!response?.ok)return null;
 const bytes=await response.arrayBuffer();
 if(!digest||!window.crypto?.subtle)return bytes;
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===digest?bytes:null;
}
async function fetchVerified(address,mode){
 const controller=new AbortController();
 try{
  return await deadline((async()=>{
   const bytes=await verifiedBytes(await fetch(address.url,{signal:controller.signal,cache:mode}),address.digest);
   if(!bytes)throw Error('Файл игры не соответствует текущей сборке');
   return bytes;
  })(),12000,'Превышено время загрузки');
 }finally{controller.abort();}
}
async function asset(src){
 const address=assetAddress(src),cache=await cacheReady;
 if(cache&&address.digest&&window.crypto?.subtle){
  try{
   const bytes=await deadline(verifiedBytes(await deadline(cache.match(address.url),2000,'Кеш недоступен'),address.digest),3000,'Проверка кеша заняла слишком долго');
   if(bytes){stats.hits++;return bytes;}
   // A damaged cached entry is not considered valid, even when its URL matches.
   void cache.delete(address.url).catch(()=>{});
  }catch{}
 }
 // Retry once with a cache-bypassing request. Never silently execute a
 // mismatched old bundle together with current source modules.
 let bytes;
 try{bytes=await fetchVerified(address,'default');}catch{bytes=await fetchVerified(address,'reload');}
 if(cache&&address.digest&&window.crypto?.subtle)void cache.put(address.url,new Response(bytes)).catch(()=>{});
 return bytes;
}
function integrityOf(digest){
 if(!digest)return '';
 return 'sha256-'+btoa(digest.match(/../g).map(x=>String.fromCharCode(parseInt(x,16))).join(''));
}
async function prepare(module){
 const address=assetAddress(module.src);module.url=address.url;module.integrity=integrityOf(address.digest);
 // Older/insecure browsers may have no SubtleCrypto. The browser's script
 // integrity check still guards a same-origin URL when SRI is available.
 if(!window.crypto?.subtle)return;
 try{
  const bytes=await asset(module.src);
  try{module.blob=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));}catch{}
 }catch(error){module.error=error;}
}
async function prepareRust(){
 if(typeof WebAssembly==='undefined'||options.get('wasm')==='0')return;
 const bytes=await asset(wasmPath);
 if(bytes)window.modertonBoot.wasm=await WebAssembly.compile(bytes);
}
function loadScript(module,src,integrity=''){
 return new Promise((resolve,reject)=>{
  const el=document.createElement('script');
  el.src=src;el.async=false;el.dataset.modertonBootManaged='1';
  if(integrity){el.integrity=integrity;el.crossOrigin='anonymous';}
  let done=false;
  const finish=(error)=>{if(done)return;done=true;clearTimeout(timer);el.onload=el.onerror=null;if(error){el.remove();reject(error);}else resolve();};
  const timer=setTimeout(()=>finish(Object.assign(Error('Превышено время исполнения '+module.label),{timeout:true})),18000);
  el.onload=()=>finish();el.onerror=()=>finish(Error(module.label));
  document.body.appendChild(el);
 });
}
async function load(module){
 if(module.error)throw module.error;
 if(module.blob){
  try{await loadScript(module,module.blob);return;}
  catch(error){if(error.timeout||failed)throw error;}
  finally{URL.revokeObjectURL(module.blob);module.blob=null;}
 }
 // Some webviews/CSPs prohibit blob execution. Direct fallback remains tied
 // to the same content digest and uses browser SRI rather than a stale URL.
 await loadScript(module,module.url||module.src,module.integrity);
}
// Retain the latest three content-addressed versions per known resource.
// In-flight older tabs keep their cached modules; unrelated cache entries
// are never deleted. Cache cleanup never delays boot.
cacheReady.then(async cache=>{
 if(!cache)return;
 const groups=new Map(),paths=new Map(Object.keys(digests).map(path=>[new URL(path,location.href).pathname,path]));
 for(const request of await cache.keys()){
  const url=new URL(request.url);const path=paths.get(url.pathname);
  if(url.origin!==location.origin||!path||!url.searchParams.has('v'))continue;
  const rows=groups.get(path)||[];rows.push({request,digest:url.searchParams.get('v')});groups.set(path,rows);
 }
 for(const [path,rows] of groups){
  const old=rows.filter(row=>row.digest!==digests[path]);
  for(const row of old.slice(0,Math.max(0,old.length-2)))await cache.delete(row.request);
 }
}).catch(()=>{});
const rustReady=prepareRust().catch(()=>{});
const pending=modules.map(module=>prepare(module).catch(()=>{}));
async function boot(){
 try{
  for(let i=0;i<modules.length;i++){
   if(failed)return;
   stage(i+1,modules[i].label,'Загрузка компонента');
   await pending[i];
   if(failed)return;
   // Never hold up startup for an unavailable optional accelerator.
   if(i===modules.length-1)await Promise.race([rustReady,new Promise(r=>setTimeout(r,150))]);
   if(failed)return;
   await load(modules[i]);
  }
 }catch(e){fail('Не удалось загрузить компонент: '+e.message);}
}
stage(0,'Запуск симуляции','');
const playButton=document.getElementById('mlIntroPlay');
let started=false;
intro.classList.add('ml-intro-active');

playButton.addEventListener('click',()=>{
 if(started||failed)return;
 started=true;playButton.disabled=true;screen.setAttribute('aria-busy','true');screen.classList.remove('ml-await-play');scheduleFit();
 // Do not await play() before invoking it; the trusted activation must be preserved.
 void bootSound.play();

 intro.classList.add('ml-intro-finish');
 setTimeout(()=>{intro.hidden=true;},350);
 requestAnimationFrame(boot);
});
})();
