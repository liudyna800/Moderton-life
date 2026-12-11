(()=>{'use strict';
const screen=document.getElementById('modertonBoot'),status=document.getElementById('mlBootStatus'),percent=document.getElementById('mlBootPercent'),fill=document.getElementById('mlBootFill'),track=document.getElementById('mlBootTrack'),step=document.getElementById('mlBootStep'),detail=document.getElementById('mlBootDetail'),errorBox=document.getElementById('mlBootError');
const modules=[{"src":"./config/graphics.js","label":"Настройки графики"},{"src":"./src/rendering/world-shaders.js?v=231","label":"Шейдеры и освещение"},{"src":"./src/data/storefront-art.js","label":"Материалы города"},{"src":"./src/data/dialogue.js","label":"База диалогов"},{"src":"./assets/audio/voice/index.js","label":"Библиотека голосов"},{"src":"./src/audio/voice.js","label":"Звуковой движок"},{"src":"./src/rendering/furniture.js?v=231","label":"Модели мебели"},{"src":"./src/rendering/interior-trim.js?v=231","label":"Интерьеры зданий"},{"src":"./src/rendering/church.js?v=141","label":"Архитектура церкви"},{"src":"./src/ai/dialogue.js?v=232","label":"Память и нейросеть"},{"src":"./dist/game.js?v=245","label":"Moderton Engine"}];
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
function preloadModules(){
 for(const {src} of modules){
  const link=document.createElement('link');
  link.rel='preload';link.as='script';link.href=src;
  document.head.appendChild(link);
 }
}
function load(module){return new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=module.src;el.async=false;el.onload=resolve;el.onerror=()=>reject(Error(module.label));document.body.appendChild(el);});}
async function boot(){try{for(let i=0;i<modules.length;i++){if(failed)return;stage(i+1,modules[i].label,'Загрузка компонента');await load(modules[i]);}}catch(e){fail('Не удалось загрузить компонент: '+e.message);}}
stage(0,'Запуск симуляции','');
const playButton=document.getElementById('mlIntroPlay');
let started=false;
intro.classList.add('ml-intro-active');
playButton.addEventListener('click',()=>{
 if(started||failed)return;
 started=true;playButton.disabled=true;screen.setAttribute('aria-busy','true');screen.classList.remove('ml-await-play');scheduleFit();
 // Do not await play() before invoking it; the trusted activation must be preserved.
 void bootSound.play();
 preloadModules();
 intro.classList.add('ml-intro-finish');
 setTimeout(()=>{
  intro.hidden=true;
  if(failed)return;
  if(document.hidden)boot();else requestAnimationFrame(()=>requestAnimationFrame(boot));
 },350);
});
})();
