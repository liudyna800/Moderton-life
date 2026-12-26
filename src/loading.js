(()=>{'use strict';
const screen=document.getElementById('modertonBoot'),status=document.getElementById('mlBootStatus'),percent=document.getElementById('mlBootPercent'),fill=document.getElementById('mlBootFill'),track=document.getElementById('mlBootTrack'),step=document.getElementById('mlBootStep'),detail=document.getElementById('mlBootDetail'),errorBox=document.getElementById('mlBootError');
const modules=[{"src":"./config/graphics.js","label":"Настройки графики"},{"src":"./src/rendering/world-shaders.js?v=257","label":"Шейдеры и освещение"},{"src":"./src/data/storefront-art.js","label":"Материалы города"},{"src":"./src/data/dialogue.js","label":"База диалогов"},{"src":"./assets/audio/voice/index.js","label":"Библиотека голосов"},{"src":"./src/audio/voice.js","label":"Звуковой движок"},{"src":"./src/rendering/furniture.js?v=231","label":"Модели мебели"},{"src":"./src/rendering/interior-trim.js?v=231","label":"Интерьеры зданий"},{"src":"./src/rendering/church.js?v=262","label":"Архитектура церкви"},{"src":"./src/ai/dialogue.js?v=262","label":"Память и нейросеть"},{"src":"./dist/game.js?v=263","label":"Moderton Engine"}];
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
window.addEventListener('error',e=>{if(finished||failed)return;if(e.target instanceof HTMLScriptElement||e instanceof ErrorEvent)fail('Не удалось загрузить или выполнить компонент игры. Попробуйте перезапуск.');},true);
window.addEventListener('unhandledrejection',()=>{if(!finished&&!failed)fail('Ошибка при подготовке игрового мира. Попробуйте перезапуск.');});
const digests={"./config/graphics.js":"973bdecff6fa70087670895e1a5ab6c121c19c66d3b92787cb00facb4c9307ea","./src/rendering/world-shaders.js":"0a27818947fe543e71a3a921ee6292c46d2d9f99606de547b7c47e26ff772313","./src/data/storefront-art.js":"158fec4985cb16667222db24cf0654edd561e6f438f44bdb9941c6b6b3194740","./src/data/dialogue.js":"72e49c6752c9a5ce4eddebb474d025e3561ad8a7b8579de5659f6d38f22e4576","./assets/audio/voice/index.js":"85f0854f32af3f9c6320ec50f040b81f8888116edac729fd1dad75d768a60dd6","./src/audio/voice.js":"6107094aeb3dc3b9165427597a0fd4784560ed14af0c8497b4990c33cd05cfd3","./src/rendering/furniture.js":"9193244a2ea45775491d3304a949b5887f60340e52638ad5be40191cb71ee5ad","./src/rendering/interior-trim.js":"8e427201681c59b5c8a953480b6b5f4a4983dc43c0aa2f150d6f771da63ac782","./src/rendering/church.js":"c5088b92dab0542264a8e18b18942b90b56090997810050dfdeac134b68a1a02","./src/ai/dialogue.js":"d1aae350d65027f41a54e741c5236df67973e1a4b3f16158f7d7111c96d419ec","./dist/game.js":"39d8cc6517dc235e4d7e605473dcd3ff9e9c6e6c78f411e7ad6cc5782d63b5bd","./dist/visibility.wasm":"df06ad92e01d34ab122568d37a960f809cec1d60fa8326f7f7f286d7f8ddcd9d"};
const options=new URLSearchParams(location.search);
const stats=window.modertonBoot.stats={hits:0,meshes:0};
const wasmPath='./dist/visibility.wasm';
const cacheName='moderton-boot-'+location.pathname.replace(/[^/]*$/,'');
const cacheReady=options.get('cache')!=='0'&&window.isSecureContext&&'caches' in window
 ? caches.open(cacheName).catch(()=>null):Promise.resolve(null);
async function asset(src){
 const path=src.split('?')[0],digest=digests[path];
 if(!digest||!window.crypto?.subtle)return null;
 const url=new URL(path+'?v='+digest,location.href).href;
 const cache=await cacheReady;
 async function verified(response){
  if(!response?.ok)return null;
  const bytes=await response.arrayBuffer();
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')===digest?bytes:null;
 }
 if(cache){
  try{
   const bytes=await verified(await cache.match(url));
   if(bytes){stats.hits++;return bytes;}
  }catch{}
 }
 const bytes=await verified(await fetch(url));
 if(bytes&&cache)cache.put(url,new Response(bytes)).catch(()=>{});
 return bytes;
}
async function prepare(module){
 const bytes=await asset(module.src).catch(()=>null);
 if(bytes)module.blob=URL.createObjectURL(new Blob([bytes],{type:'text/javascript'}));
}
async function prepareRust(){
 if(typeof WebAssembly==='undefined'||options.get('wasm')==='0')return;
 const bytes=window.crypto?.subtle?await asset(wasmPath):await (await fetch(wasmPath+'?v=253')).arrayBuffer();
 if(bytes)window.modertonBoot.wasm=await WebAssembly.compile(bytes);
}
function load(module){
 return new Promise((resolve,reject)=>{
  const el=document.createElement('script');
  el.src=module.blob||module.src;el.async=false;
  el.onload=()=>{if(module.blob)URL.revokeObjectURL(module.blob);resolve();};
  el.onerror=()=>reject(Error(module.label));
  document.body.appendChild(el);
 });
}
// Keep unchanged files across releases, dropping superseded content only.
cacheReady.then(async cache=>{
 if(!cache)return;
 const active=new Set(Object.entries(digests).map(([path,v])=>new URL(path+'?v='+v,location.href).href));
 for(const request of await cache.keys())if(!active.has(request.url))await cache.delete(request);
}).catch(()=>{});
const rustReady=prepareRust().catch(()=>{});
const pending=modules.map(module=>prepare(module).catch(()=>{}));
async function boot(){
 try{
  for(let i=0;i<modules.length;i++){
   if(failed)return;
   stage(i+1,modules[i].label,'Загрузка компонента');
   await pending[i];
   // Never hold up startup for an unavailable optional accelerator.
   if(i===modules.length-1)await Promise.race([rustReady,new Promise(r=>setTimeout(r,150))]);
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
