import { audio, initAudio, tone } from '../audio';
import { FOILS } from '../config';
import { buildFoilVisual } from '../render/rider';
import { placePreview, setPaused, startRun, toMenu } from '../run-control';
import { S, foil } from '../state';
import { prefs, savePrefs } from '../prefs';
import { MAX_LEVEL, UPGRADE_INFO, buyUpgrade, foilWithUpgrades, progress, upgradeCost, type UpgradeId } from '../progress';
import { comboMultiplier } from '../scoring';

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
FOILS.forEach(function(base,i){
  const f=foilWithUpgrades(i);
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

/* ---------- progression: shop, stats, run summary ---------- */
export function renderProgress(){
  const bal=document.getElementById('pointsBal');
  if(bal)bal.textContent=progress.points.toLocaleString()+' pts';
  const row=document.getElementById('shopRow');
  if(row){
    row.innerHTML='';
    (Object.keys(UPGRADE_INFO) as UpgradeId[]).forEach(function(id){
      const info=UPGRADE_INFO[id],lv=progress.upgrades[id],cost=upgradeCost(id);
      const card=document.createElement('div');card.className='shopCard';
      const pips=Array.from({length:MAX_LEVEL},function(_,i){
        return '<i class="'+(i<lv?'on':'')+'"></i>';}).join('');
      card.innerHTML='<b>'+info.icon+' '+info.name+'</b>'+
        '<span class="pips" aria-label="Level '+lv+' of '+MAX_LEVEL+'">'+pips+'</span>'+
        '<span class="shopGain">'+info.gain+'</span>'+
        '<span class="shopTrade">'+info.tradeoff+'</span>';
      const btn=document.createElement('button');
      btn.className='buyBtn';
      if(cost===null){btn.textContent='Maxed';btn.disabled=true;}
      else{
        btn.textContent='Upgrade · '+cost+' pts';
        btn.disabled=progress.points<cost;
        btn.setAttribute('aria-label','Upgrade '+info.name+' to level '+(lv+1)+' for '+cost+' points');
        btn.addEventListener('click',function(){
          if(buyUpgrade(id)){initAudio();tone(784,0.14,0.08,'sine');tone(1175,0.18,0.07,'sine',0.08);
            buildFoilVisual(foil());renderProgress();refreshFoilCards();
            showFeedback(info.name+' level '+progress.upgrades[id]+'!','#ffd23f');}
        });
      }
      card.appendChild(btn);row.appendChild(card);
    });
  }
  const grid=document.getElementById('statsGrid');
  if(grid){
    const st=progress.stats;
    const rows:[string,string][]=[
      ['Runs',String(st.runs)],['Best score',Math.floor(st.bestScore).toLocaleString()],
      ['Time on foil',fmtTime(st.foilTime)],['Distance',fmtDist(st.distance)],
      ['Waves linked',String(st.links)],['Pocket carves',String(st.pocketCarves)],
      ['Big turns',String(st.bigTurns)],['Jumps landed',String(st.jumps)],
      ['Air time',st.airTime.toFixed(1)+' s'],['Perfect pumps',String(st.perfectPumps)],
      ['Stall saves',String(st.stallSaves)],
      ['Top speed',(st.topSpeed*1.944).toFixed(1)+' kn'],
      ['Points earned',Math.floor(st.pointsEarned).toLocaleString()],
      ['Points balance',progress.points.toLocaleString()]];
    grid.innerHTML=rows.map(function(r){
      return '<div class="statRow"><span>'+r[0]+'</span><b>'+r[1]+'</b></div>';}).join('');
  }
}
export function refreshFoilCards(){
  Array.prototype.forEach.call(foilRow.children,function(card,i){
    const f=foilWithUpgrades(i);
    const bars=card.querySelectorAll('.bar i');
    ['turn','glide','speed'].forEach(function(k,j){
      if(bars[j])bars[j].style.width=f.bars[k]+'%';});
    const stall=card.querySelector('.barRow:last-child span:last-child');
    if(stall)stall.textContent=(f.stallSpeed*1.944).toFixed(1)+' kn';
  });
}
export function renderRunSummary(){
  const rs=S.score,bank=S.lastBank;
  const scoreEl=document.getElementById('runScore');
  if(scoreEl)scoreEl.innerHTML='<b>'+Math.floor(rs.score).toLocaleString()+'</b> pts'+
    (bank&&bank.isBestScore?' <span class="bestTag">★ best score</span>':'')+
    '<span class="bankLine">Banked · balance '+progress.points.toLocaleString()+' pts</span>';
  const bd=document.getElementById('scoreBreakdown');
  if(bd)bd.innerHTML=
    '<span>Time +'+Math.floor(rs.timePts)+'</span><span>Distance +'+Math.floor(rs.distPts)+'</span>'+
    '<span>Style +'+Math.floor(rs.stylePts)+'</span><span>Speed +'+Math.floor(rs.speedPts)+'</span>'+
    (rs.bestCombo>1?'<span>Best combo ×'+comboMultiplier(rs.bestCombo-1).toFixed(1)+'</span>':'');
  const counts=document.getElementById('runCounts');
  if(counts){
    const items:[string,number][]=[['🌊 links',rs.links],['🌀 pocket carves',rs.pocketCarves],
      ['↩️ big turns',rs.bigTurns],['🕊️ air',rs.jumps],['🎯 perfect pumps',rs.perfectPumps],
      ['🛟 stall saves',rs.stallSaves]];
    const shown=items.filter(function(x){return x[1]>0;});
    counts.innerHTML=shown.length?shown.map(function(x){
      return '<span>'+x[0]+' <b>'+x[1]+'</b></span>';}).join(''):'';
  }
  renderProgress();
}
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
renderProgress();
