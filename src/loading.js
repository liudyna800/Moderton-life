(()=>{'use strict';
const screen=document.getElementById('modertonBoot'),status=document.getElementById('mlBootStatus'),percent=document.getElementById('mlBootPercent'),fill=document.getElementById('mlBootFill'),track=document.getElementById('mlBootTrack'),step=document.getElementById('mlBootStep'),detail=document.getElementById('mlBootDetail'),errorBox=document.getElementById('mlBootError');
const modules=[{"src":"./config/graphics.js","label":"Настройки графики"},{"src":"./src/rendering/world-shaders.js?v=136","label":"Шейдеры и освещение"},{"src":"./src/data/storefront-art.js","label":"Материалы города"},{"src":"./src/data/dialogue.js","label":"База диалогов"},{"src":"./assets/audio/voice/index.js","label":"Библиотека голосов"},{"src":"./src/audio/voice.js","label":"Звуковой движок"},{"src":"./src/rendering/furniture.js?v=129","label":"Модели мебели"},{"src":"./src/rendering/interior-trim.js?v=129","label":"Интерьеры зданий"},{"src":"./src/rendering/church.js?v=141","label":"Архитектура церкви"},{"src":"./src/ai/dialogue.js?v=168","label":"Память и нейросеть"},{"src":"./dist/game.js?v=170","label":"Игровой движок"}];
let phase=0,finished=false,failed=false;

// Loading soundtrack is independent of the engine and never delays boot.
function createBootSound(button,media){
 let stopped=false,muted=false,attempt=0,pending=null,fadeTimer=0,unavailable=false,state='buffering';
 const targetVolume=1,fadeMs=2200;
 const introStatus=document.getElementById('mlIntroAudioStatus'),loadingStatus=document.getElementById('mlLoadingAudioStatus');
 media.preload='auto';media.loop=true;media.autoplay=false;media.muted=false;media.volume=targetVolume;
 const messages={buffering:'Подготовка аудио…',ready:'Аудио готово · запуск…',playing:'Музыка воспроизводится',blocked:'Автозвук заблокирован браузером · коснитесь экрана',unavailable:'Не удалось воспроизвести MP3',muted:'Звук отключён',timeout:'Аудио не успело загрузиться',finished:'Музыка завершена'};
 function report(next,extra=''){
  if(stopped&&next!=='finished')return;
  state=next;const text=messages[next]+(extra?' · '+extra:'');
  introStatus.textContent=loadingStatus.textContent=text;
  button.textContent=next==='playing'?'Звук: включён':next==='muted'?'Звук: выключен':'Включить звук';
  button.setAttribute('aria-pressed',String(next==='playing'));
 }
 function stop(){attempt++;pending=null;media.autoplay=false;media.pause();media.volume=0;try{media.currentTime=0;}catch{}}
 function play(force=false){
  if(stopped||muted||unavailable)return Promise.resolve('silent');
  if(pending&&!force)return pending;
  if(!media.paused&&state==='playing')return Promise.resolve('playing');
  const token=++attempt;media.muted=false;media.volume=targetVolume;
  let run;try{run=media.play();}catch(e){run=Promise.reject(e);}
  pending=Promise.resolve(run).then(()=>{
   if(stopped||muted||token!==attempt)return 'silent';
   if(!media.paused)report('playing');
   return 'playing';
  },error=>{
   if(stopped||muted||token!==attempt)return 'silent';
   const blocked=error?.name==='NotAllowedError';
   report(blocked?'blocked':'unavailable',blocked?'':String(error?.name||'MediaError').slice(0,50));
   return blocked?'blocked':'unavailable';
  }).finally(()=>{if(token===attempt)pending=null;});
  return pending;
 }
 function gesture(e){if(e.target===button||button.contains?.(e.target))return;if(!stopped&&!muted&&state!=='playing')void play(true);}
 function toggle(e){e.stopPropagation();if(stopped)return;if(state==='playing'){muted=true;stop();report('muted');}else{muted=false;void play(true);}}
 function onPlaying(){if(!stopped&&!muted)report('playing');}
 function onError(){unavailable=true;report('unavailable','MediaError '+(media.error?.code||'?'));}
 function onReady(){if(state==='buffering'||state==='timeout')report('ready');}
 function fade(){
  if(stopped)return;stopped=true;attempt++;pending=null;button.disabled=true;media.autoplay=false;
  document.removeEventListener('click',gesture,true);document.removeEventListener('keydown',gesture,true);button.removeEventListener('click',toggle);
  if(media.paused){stop();return;}
  const initial=media.volume,started=performance.now();
  fadeTimer=setInterval(()=>{const t=Math.min(1,(performance.now()-started)/fadeMs);media.volume=Math.max(0,initial*(1-t));if(t>=1){clearInterval(fadeTimer);stop();}},35);
  setTimeout(()=>{clearInterval(fadeTimer);stop();},fadeMs+200);
 }
 media.addEventListener('playing',onPlaying);media.addEventListener('error',onError);media.addEventListener('canplay',onReady);
 button.addEventListener('click',toggle);
 document.addEventListener('click',gesture,true);document.addEventListener('keydown',gesture,true);
 report('buffering');
 function readyFirst(timeoutMs=8000){
  return new Promise(resolve=>{
   let done=false,timer;
   const finish=result=>{if(done)return;done=true;clearTimeout(timer);for(const name of ['canplay','canplaythrough','playing','error'])media.removeEventListener(name,check);if(result==='timeout'&&state==='buffering')report('timeout');resolve(result);};
   const check=()=>{if(media.error||unavailable){finish('unavailable');return;}if(media.readyState>=3)finish('ready');};
   for(const name of ['canplay','canplaythrough','playing','error'])media.addEventListener(name,check);
   timer=setTimeout(()=>finish('timeout'),timeoutMs);check();
  });
 }
 return {play,fade,readyFirst,state:()=>state};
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
// Prioritize the actual media buffer before starting any game module.
// Autoplay rejection must not be confused with a network/decoding failure.
async function audioFirstBoot(){
 const minimumIntro=new Promise(resolve=>setTimeout(resolve,3000));
 void bootSound.play();
 const audioReady=await bootSound.readyFirst(8000);
 if(failed)return;
 // Preserve real playback status, including autoplay denial.
 // Once enough media is buffered, retry immediately if allowed. No user action is required to boot.
 if(audioReady==='ready'&&bootSound.state()!=='blocked')void bootSound.play();
 await minimumIntro;
 if(failed)return;
 intro.classList.add('ml-intro-finish');
 setTimeout(()=>{
  intro.hidden=true;
  if(failed)return;
  if(document.hidden)boot();else requestAnimationFrame(()=>requestAnimationFrame(boot));
 },350);
}
intro.classList.add('ml-intro-active');
void audioFirstBoot();
})();
