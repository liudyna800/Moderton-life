(()=>{'use strict';
const screen=document.getElementById('modertonBoot'),status=document.getElementById('mlBootStatus'),percent=document.getElementById('mlBootPercent'),fill=document.getElementById('mlBootFill'),track=document.getElementById('mlBootTrack'),step=document.getElementById('mlBootStep'),detail=document.getElementById('mlBootDetail'),errorBox=document.getElementById('mlBootError');
const modules=[{"src":"./config/graphics.js","label":"Настройки графики"},{"src":"./src/rendering/world-shaders.js?v=136","label":"Шейдеры и освещение"},{"src":"./src/data/storefront-art.js","label":"Материалы города"},{"src":"./src/data/dialogue.js","label":"База диалогов"},{"src":"./assets/audio/voice/index.js","label":"Библиотека голосов"},{"src":"./src/audio/voice.js","label":"Звуковой движок"},{"src":"./src/rendering/furniture.js?v=129","label":"Модели мебели"},{"src":"./src/rendering/interior-trim.js?v=129","label":"Интерьеры зданий"},{"src":"./src/rendering/church.js?v=141","label":"Архитектура церкви"},{"src":"./src/ai/dialogue.js?v=168","label":"Память и нейросеть"},{"src":"./dist/game.js?v=170","label":"Игровой движок"}];
let phase=0,finished=false,failed=false;

// Loading soundtrack is independent of the engine and never delays boot.
function createBootSound(button,media=new Audio('./assets/audio/loading.mp3')){
 let stopped=false,muted=false,pending=null,fadeTimer=0,serial=0;
 const targetVolume=1,fadeMs=2200;
 media.preload='auto';media.loop=true;media.volume=targetVolume;
 function label(text,pressed){button.textContent=text;button.setAttribute('aria-pressed',String(pressed));}
 function stop(){serial++;pending=null;media.pause();media.volume=0;try{media.currentTime=0;}catch{}}
 function play(){
  if(stopped||muted)return Promise.resolve('silent');
  if(!media.paused&&!pending)return Promise.resolve('playing');
  if(pending)return pending;
  const token=++serial;media.volume=targetVolume;
  const run=Promise.resolve().then(()=>media.play());
  pending=run.then(()=>{if(stopped||muted||token!==serial)return 'silent';label('Звук: включён',true);return 'playing';},error=>{if(stopped||muted||token!==serial)return 'silent';label('Включить звук',false);return error?.name==='NotAllowedError'?'blocked':'unavailable';}).finally(()=>{if(token===serial)pending=null;});
  return pending;
 }
 // Call play directly within a trusted click, even on browsers requiring transient activation.
 function gesturePlay(){
  if(stopped)return Promise.resolve('silent');
  muted=false;serial++;pending=null;media.volume=targetVolume;
  const token=serial;
  let run;try{run=media.play();}catch(e){return Promise.resolve('unavailable');}
  pending=Promise.resolve(run).then(()=>{if(stopped||muted||token!==serial)return 'silent';label('Звук: включён',true);return 'playing';},()=>{if(token===serial)label('Включить звук',false);return 'unavailable';}).finally(()=>{if(token===serial)pending=null;});
  return pending;
 }
 function silence(){muted=true;stop();label('Звук: выключен',false);}
 function toggle(event){event.stopPropagation();if(stopped)return;if(!media.paused||pending&&!muted){silence();}else void gesturePlay();}
 function fade(){
  if(stopped)return;stopped=true;serial++;pending=null;button.disabled=true;button.removeEventListener('click',toggle);
  if(media.paused){stop();return;}
  const initial=media.volume,started=performance.now();
  fadeTimer=setInterval(()=>{const t=Math.min(1,(performance.now()-started)/fadeMs);media.volume=Math.max(0,initial*(1-t));if(t>=1){clearInterval(fadeTimer);stop();}},35);
  // A background tab may throttle intervals. Stop audio even if the animation is delayed.
  setTimeout(()=>{clearInterval(fadeTimer);stop();},fadeMs+200);
 }
 media.addEventListener('error',()=>{if(!stopped){label('Звук недоступен',false);button.disabled=true;}});
 button.addEventListener('click',toggle);
 label('Включить звук',false);
 return {play,gesturePlay,silence,fade};
}
const bootSound=createBootSound(document.getElementById('mlBootSound'));

function stage(n,label,description){if(finished||failed)return;phase=Math.max(phase,n);const p=Math.round(phase/14*100);status.textContent=label;percent.firstChild.nodeValue=String(p).padStart(2,'0');fill.style.width=p+'%';track.setAttribute('aria-valuenow',String(p));step.textContent=String(phase).padStart(2,'0')+' / 14';detail.textContent=description||'Подготовка компонентов';}
function fail(message){if(finished||failed)return;failed=true;bootSound.fade();screen.setAttribute('aria-busy','false');status.textContent='Не удалось запустить город';detail.textContent='Ошибка запуска';document.getElementById('mlBootErrorText').textContent=message;errorBox.hidden=false;}
document.getElementById('mlBootRetry').addEventListener('click',()=>location.reload());
window.modertonBoot={stage,fail,ready(){if(finished||failed)return;stage(14,'Город готов','Первый кадр отрисован');finished=true;bootSound.fade();screen.setAttribute('aria-busy','false');screen.classList.add('ml-boot-out');setTimeout(()=>{screen.hidden=true;},450);}};
window.addEventListener('error',e=>{if(finished||failed)return;if(e.target instanceof HTMLScriptElement||e instanceof ErrorEvent)fail('Не удалось загрузить или выполнить компонент игры. Попробуйте перезапуск.');},true);
window.addEventListener('unhandledrejection',()=>{if(!finished&&!failed)fail('Ошибка при подготовке игрового мира. Попробуйте перезапуск.');});
function load(module){return new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=module.src;el.async=false;el.onload=resolve;el.onerror=()=>reject(Error(module.label));document.body.appendChild(el);});}
async function boot(){try{for(let i=0;i<modules.length;i++){if(failed)return;stage(i+1,modules[i].label,'Загрузка компонента');await load(modules[i]);}if(!finished&&!failed&&phase<13)stage(12,'Подготовка симуляции','Ожидание готовности движка');}catch(e){fail('Не удалось загрузить компонент: '+e.message);}}
stage(0,'Запуск симуляции','Подключение компонентов');
// Give the browser one opportunity to paint the loading screen before synchronous world construction.
// A background tab does not depend on requestAnimationFrame to start.
let bootStarted=false;
function begin(){if(bootStarted||failed)return;bootStarted=true;document.getElementById('mlBootAudioChoice').hidden=true;document.getElementById('mlBootSound').disabled=false;if(document.hidden)boot();else requestAnimationFrame(()=>requestAnimationFrame(boot));}
async function prepareAudio(){
 const choice=document.getElementById('mlBootAudioChoice'),soundButton=document.getElementById('mlBootSound');
 const outcome=await Promise.race([bootSound.play(),new Promise(resolve=>setTimeout(()=>resolve('slow'),1800))]);
 if(failed)return;
 if(outcome!=='blocked'){begin();return;}
 // Autoplay permission is controlled by the browser, not by stored game settings.
 soundButton.disabled=true;choice.hidden=false;
 status.textContent='Готов к запуску';detail.textContent='Выберите режим звука';
 document.getElementById('mlBootStartSound').onclick=()=>{if(bootStarted)return;void bootSound.gesturePlay();begin();};
 document.getElementById('mlBootStartSilent').onclick=()=>{if(bootStarted)return;bootSound.silence();begin();};
}
void prepareAudio();
})();
