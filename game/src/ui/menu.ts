import { audio, initAudio, tone } from '../audio';
import { FOILS } from '../config';
import { buildFoilVisual } from '../render/rider';
import { placePreview, setPaused, startRun, toMenu } from '../run-control';
import { S, foil } from '../state';
import { prefs, savePrefs } from '../prefs';

/* ============================== UI ============================== */
export function fmtTime(s){
  const m=Math.floor(s/60),ss=Math.floor(s%60);
  return m+':'+(ss<10?'0':'')+ss;
}
export function fmtDist(m){
  return m<1000?Math.round(m)+' m':(m/1000).toFixed(2)+' km';
}
export const feedbackEl=document.getElementById('feedback'),feedbackTimer=0;
export function showFeedback(text,color){
  feedbackEl.textContent=text;
  feedbackEl.style.color=color||'#fff';
  feedbackEl.classList.remove('pop');
  void feedbackEl.offsetWidth;
  feedbackEl.classList.add('pop');
}
export const foilRow=document.getElementById('foilRow');
FOILS.forEach(function(f,i){
  const b=document.createElement('button');
  b.className='foilCard'+(i===S.foilIdx?' sel':'');
  b.setAttribute('aria-label','Choose '+f.name+' foil');
  b.setAttribute('aria-pressed',i===S.foilIdx?'true':'false');
  const hex='#'+f.color.toString(16).padStart(6,'0');
  b.innerHTML='<span class="fname" style="color:'+hex+'">'+f.name+'</span>'+
    '<span class="fdesc">'+f.desc+'</span>'+
    ['turn','glide','speed'].map(function(k){
      return '<span class="barRow"><span>'+k+'</span><span class="bar"><i style="width:'+f.bars[k]+'%;background:'+hex+'"></i></span></span>';
    }).join('')+
    '<span class="barRow"><span>stall</span><span style="text-transform:none;letter-spacing:0;opacity:.9">'+(f.stallSpeed*1.944).toFixed(1)+' kn</span></span>';
  b.addEventListener('click',function(){
    S.foilIdx=i; savePrefs({foilIdx:i}); initAudio(); tone(660,0.08,0.06,'sine');
    Array.prototype.forEach.call(foilRow.children,function(c,j){c.classList.toggle('sel',j===i);c.setAttribute('aria-pressed',j===i?'true':'false');});
    buildFoilVisual(foil());
    document.getElementById('foilName').textContent=foil().name;
    if(S.mode==='menu')placePreview();
  });
  foilRow.appendChild(b);
});
export function selectStart(type){
  S.startType=type; savePrefs({startType:type});
  for(const t of ['dock','surf']){
    const el=document.getElementById(t+'Start');
    el.classList.toggle('sel',type===t);
    el.setAttribute('aria-pressed',type===t?'true':'false');
  }
  if(S.mode==='menu')placePreview();
}
document.getElementById('dockStart').addEventListener('click',function(){initAudio();selectStart('dock');});
document.getElementById('surfStart').addEventListener('click',function(){initAudio();selectStart('surf');});
document.getElementById('goBtn').addEventListener('click',startRun);
document.getElementById('againBtn').addEventListener('click',startRun);
document.getElementById('changeBtn').addEventListener('click',toMenu);
document.getElementById('resumeBtn').addEventListener('click',function(){setPaused(false);});
document.getElementById('quitBtn').addEventListener('click',toMenu);
document.getElementById('pauseBtn').addEventListener('click',function(){initAudio();setPaused(!S.paused);});
document.getElementById('resetBtn').addEventListener('click',function(){
  initAudio();
  if(S.mode==='riding'||S.mode==='crashed')startRun();
});
export function syncMuteBtn(){
  const b=document.getElementById('muteBtn');
  b.textContent=audio.muted?'🔇':'🔊';
  b.setAttribute('aria-pressed',audio.muted?'true':'false');
  b.setAttribute('aria-label',audio.muted?'Sound off — tap to unmute':'Sound on — tap to mute');
}
document.getElementById('muteBtn').addEventListener('click',function(){
  initAudio(); audio.muted=!audio.muted; savePrefs({muted:audio.muted});
  syncMuteBtn();
  if(audio.windGain)audio.windGain.gain.value=0;
});
syncMuteBtn();
/* reflect persisted start choice + best run on the menu */
selectStart(S.startType);
export function syncBestLine(){
  const el=document.getElementById('bestLine');
  if(!el)return;
  el.textContent=prefs.bestTime>0
    ?'Best run: '+fmtTime(prefs.bestTime)+' on foil · '+fmtDist(prefs.bestDist)
    :'';
  el.classList.toggle('hidden',!(prefs.bestTime>0));
}
syncBestLine();