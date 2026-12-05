(()=>{'use strict';
const screen=document.getElementById('modertonBoot'),status=document.getElementById('mlBootStatus'),percent=document.getElementById('mlBootPercent'),fill=document.getElementById('mlBootFill'),track=document.getElementById('mlBootTrack'),step=document.getElementById('mlBootStep'),detail=document.getElementById('mlBootDetail'),errorBox=document.getElementById('mlBootError');
const modules=[{"src":"./config/graphics.js","label":"Настройки графики"},{"src":"./src/rendering/world-shaders.js?v=136","label":"Шейдеры и освещение"},{"src":"./src/data/storefront-art.js","label":"Материалы города"},{"src":"./src/data/dialogue.js","label":"База диалогов"},{"src":"./assets/audio/voice/index.js","label":"Библиотека голосов"},{"src":"./src/audio/voice.js","label":"Звуковой движок"},{"src":"./src/rendering/furniture.js?v=129","label":"Модели мебели"},{"src":"./src/rendering/interior-trim.js?v=129","label":"Интерьеры зданий"},{"src":"./src/rendering/church.js?v=141","label":"Архитектура церкви"},{"src":"./src/ai/dialogue.js?v=168","label":"Память и нейросеть"},{"src":"./dist/game.js?v=170","label":"Игровой движок"}];
let phase=0,finished=false,failed=false;

// Loading soundtrack is independent of the engine and never delays boot.
function createBootSound(button,media=new Audio('./assets/audio/loading.mp3')){
 let stopped=false,muted=false,pending=null,fadeTimer=0,serial=0,unavailable=false;
 const targetVolume=1,fadeMs=2200;
 media.preload='auto';media.loop=true;media.autoplay=false;media.volume=targetVolume;
 function label(text,pressed){button.textContent=text;button.setAttribute('aria-pressed',String(pressed));}
 function stop(){serial++;pending=null;media.pause();media.volume=0;try{media.currentTime=0;}catch{}}
 function play(){
  if(stopped||muted||unavailable)return Promise.resolve('silent');
  if(pending)return pending;
  if(!media.paused){label('Звук: включён',true);return Promise.resolve('playing');}
  const token=++serial;media.volume=targetVolume;
  let run;try{run=media.play();}catch(e){run=Promise.reject(e);}
  pending=Promise.resolve(run).then(()=>{if(stopped||muted||token!==serial)return 'silent';label('Звук: включён',true);return 'playing';},error=>{if(stopped||muted||token!==serial)return 'silent';label('Включить звук',false);return error?.name==='NotAllowedError'?'blocked':'unavailable';}).finally(()=>{if(token===serial)pending=null;});
  return pending;
 }
 function retry(e){if(e?.target&&(e.target===button||button.contains?.(e.target)))return;if(!stopped&&!muted&&media.paused)void play();}
 function visibility(){if(!document.hidden)retry();}
 function silence(){muted=true;stop();label('Звук: выключен',false);}
 function toggle(event){event.stopPropagation();if(stopped)return;if(!media.paused||pending&&!muted){silence();}else{muted=false;void play();}}
 function fade(){
  if(stopped)return;stopped=true;serial++;pending=null;button.disabled=true;button.removeEventListener('click',toggle);
  document.removeEventListener('pointerup',retry,true);document.removeEventListener('keydown',retry,true);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('focus',visibility);
  if(media.paused){stop();return;}
  const initial=media.volume,started=performance.now();
  fadeTimer=setInterval(()=>{const t=Math.min(1,(performance.now()-started)/fadeMs);media.volume=Math.max(0,initial*(1-t));if(t>=1){clearInterval(fadeTimer);stop();}},35);
  setTimeout(()=>{clearInterval(fadeTimer);stop();},fadeMs+200);
 }
 media.addEventListener('error',()=>{unavailable=true;if(!stopped){label('Звук недоступен',false);button.disabled=true;}});
 button.addEventListener('click',toggle);
 document.addEventListener('pointerup',retry,true);document.addEventListener('keydown',retry,true);document.addEventListener('visibilitychange',visibility);window.addEventListener('focus',visibility);
 label('Включить звук',false);
 return {play,fade};
}
const bootSound=createBootSound(document.getElementById('mlBootSound'),document.getElementById('mlBootAudio'));
const intro=document.getElementById('mlBootIntro');

function stage(n,label,description){if(finished||failed)return;phase=Math.max(phase,n);const p=Math.round(phase/14*100);status.textContent=label;percent.firstChild.nodeValue=String(p).padStart(2,'0');fill.style.width=p+'%';track.setAttribute('aria-valuenow',String(p));step.textContent=String(phase).padStart(2,'0')+' / 14';detail.textContent=description||'Подготовка компонентов';}
function fail(message){if(finished||failed)return;failed=true;intro.hidden=true;bootSound.fade();screen.setAttribute('aria-busy','false');status.textContent='Не удалось запустить город';detail.textContent='Ошибка запуска';document.getElementById('mlBootErrorText').textContent=message;errorBox.hidden=false;}
document.getElementById('mlBootRetry').addEventListener('click',()=>location.reload());
window.modertonBoot={stage,fail,ready(){if(finished||failed)return;stage(14,'Город готов','Первый кадр отрисован');finished=true;bootSound.fade();screen.setAttribute('aria-busy','false');screen.classList.add('ml-boot-out');setTimeout(()=>{screen.hidden=true;},450);}};
window.addEventListener('error',e=>{if(finished||failed)return;if(e.target instanceof HTMLScriptElement||e instanceof ErrorEvent)fail('Не удалось загрузить или выполнить компонент игры. Попробуйте перезапуск.');},true);
window.addEventListener('unhandledrejection',()=>{if(!finished&&!failed)fail('Ошибка при подготовке игрового мира. Попробуйте перезапуск.');});
function load(module){return new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=module.src;el.async=false;el.onload=resolve;el.onerror=()=>reject(Error(module.label));document.body.appendChild(el);});}
async function boot(){try{for(let i=0;i<modules.length;i++){if(failed)return;stage(i+1,modules[i].label,'Загрузка компонента');await load(modules[i]);}if(!finished&&!failed&&phase<13)stage(12,'Подготовка симуляции','Ожидание готовности движка');}catch(e){fail('Не удалось загрузить компонент: '+e.message);}}
stage(0,'Запуск симуляции','Подключение компонентов');
// Give the browser one opportunity to paint the loading screen before synchronous world construction.
// A background tab does not depend on requestAnimationFrame to start.
// Audio begins immediately, independent of permission and world initialization.
void bootSound.play();
const INTRO_MS=3000;
intro.classList.add('ml-intro-active');
setTimeout(()=>{
 intro.hidden=true;
 if(failed)return;
 if(document.hidden)boot();else requestAnimationFrame(()=>requestAnimationFrame(boot));
},INTRO_MS);
})();
