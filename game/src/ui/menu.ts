import { applyAudioSettings, audio, initAudio, tone } from '../audio';
import { FOILS } from '../config';
import { buildFoilVisual, setSuit } from '../render/rider';
import { SUITS, suitCss } from '../suits';
import { placePreview, setPaused, startRun, toMenu } from '../run-control';
import { S, foil } from '../state';
import { prefs, savePrefs } from '../prefs';
import { MAX_LEVEL, UPGRADE_INFO, areaUnlocked, buyUpgrade, foilWithUpgrades, progress, progressSaveFailed, setCheckpoint, setSwellReversed, upgradeCost, type UpgradeId } from '../progress';
import { AREAS } from '../areas';
import { ISLANDS, maxUpgradeTier, swellFlipUnlocked } from '../islands';
import { setSwellTarget } from '../waves';
import { comboMultiplier } from '../scoring';
import { difficultyAt, difficultyLabel, totalUpgradeLevels } from '../difficulty';
import { clearRecords, records } from '../records';

/* ============================== UI ============================== */
export function fmtTime(s){
  const m=Math.floor(s/60),ss=Math.floor(s%60);
  return m+':'+(ss<10?'0':'')+ss;
}
export function fmtDist(m){
  return m<1000?Math.round(m)+' m':(m/1000).toFixed(2)+' km';
}
/* lifetime totals run past an hour: 62:00 reads as a broken clock */
export function fmtDuration(s){
  if(s<3600)return fmtTime(s);
  const h=Math.floor(s/3600),m=Math.floor(s%3600/60);
  return h+'h '+(m<10?'0':'')+m+'m';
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

/* ---------- wetsuit colour picker (persisted, preview is live) ---------- */
export const suitRow=document.getElementById('suitRow');
export function renderSuitRow(){
  const nameEl=document.getElementById('suitName');
  if(nameEl)nameEl.textContent=SUITS[S.suitIdx].name;
  if(!suitRow)return;
  Array.prototype.forEach.call(suitRow.children,function(c,j){
    c.classList.toggle('sel',j===S.suitIdx);
    c.setAttribute('aria-pressed',j===S.suitIdx?'true':'false');
  });
}
SUITS.forEach(function(suit,i){
  const b=document.createElement('button');
  b.className='suitBtn'+(i===S.suitIdx?' sel':'');
  b.style.background='linear-gradient(135deg,'+suitCss(suit.suit)+' 55%,'+
    suitCss(suit.accent)+' 55%)';
  b.title=suit.name;
  b.setAttribute('aria-label','Wetsuit: '+suit.name);
  b.setAttribute('aria-pressed',i===S.suitIdx?'true':'false');
  b.addEventListener('click',function(){
    S.suitIdx=i; savePrefs({suitIdx:i}); setSuit(i); renderSuitRow();
    initAudio(); tone(720,0.07,0.05,'sine');
  });
  suitRow.appendChild(b);
});
renderSuitRow();

/* ---------- progression: shop, stats, run summary ---------- */
export function renderProgress(){
  /* challenge label: progression-only pressure (run pressure is
     per-run), in plain words so the tightening is never invisible */
  const dNote=document.getElementById('difficultyNote');
  if(dNote){
    const d=difficultyAt({islands:progress.discovered.length,
      areas:progress.areas.length,
      upgradeLevels:totalUpgradeLevels(progress.upgrades),
      runTime:0,runScore:0});
    dNote.textContent='🌊 Challenge: '+difficultyLabel(d.progression)+
      ' — it tightens gradually as you discover, upgrade and score. '+
      'Upgrades still help.';
  }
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
      card.innerHTML='<b>'+info.icon+' '+info.name+
        ' <span class="shopLevel">Lv '+lv+'/'+MAX_LEVEL+'</span></b>'+
        '<span class="pips" aria-hidden="true">'+pips+'</span>'+
        '<span class="shopGain">'+info.gain+'</span>'+
        '<span class="shopTrade">'+info.tradeoff+'</span>';
      const btn=document.createElement('button');
      btn.className='buyBtn';
      const tierCap=maxUpgradeTier(progress.discovered.length);
      if(cost===null){btn.textContent='Maxed';btn.disabled=true;}
      else if(lv>=tierCap){
        btn.textContent='🔒 Tier '+(lv+1)+' — discover an island';
        btn.disabled=true;
        btn.setAttribute('aria-label','Tier '+(lv+1)+' locked: discover an island to unlock');
      }else{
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
  renderIslands();
  renderAreas();
  renderRecords();
  /* Ride tab: one concrete next goal instead of dead space under
     the start cards on tall phones */
  const goal=document.getElementById('nextGoal');
  if(goal){
    const islLeft=ISLANDS.length-progress.discovered.length;
    const areaLeft=AREAS.filter(function(a){return !areaUnlocked(a.id);}).length;
    goal.innerHTML='<b>🧭 Next goal</b><span>'+
      (islLeft>0
        ?'Discover '+(islLeft===1?'the last island':islLeft+' more islands')+
         ' ('+progress.discovered.length+'/'+ISLANDS.length+') — follow the compass down-swell.'
        :areaLeft>0
        ?'Unlock the last '+areaLeft+' area'+(areaLeft===1?'':'s')+' and chase the multipliers.'
        :'Everything discovered — chase your ghost and the leaderboard.')+
      '</span>';
    goal.classList.remove('hidden');
  }
  const grid=document.getElementById('statsGrid');
  if(grid){
    const st=progress.stats;
    const rows:[string,string][]=[
      ['Runs',String(st.runs)],['Best score',Math.floor(st.bestScore).toLocaleString()],
      ['Time on foil',fmtDuration(st.foilTime)],['Distance',fmtDist(st.distance)],
      ['Waves linked',String(st.links)],['Pocket carves',String(st.pocketCarves)],
      ['Big turns',String(st.bigTurns)],['Jumps landed',String(st.jumps)],
      ['Air time',st.airTime.toFixed(1)+' s'],['Perfect pumps',String(st.perfectPumps)],
      ['Stall saves',String(st.stallSaves)],['🦈 Shark near misses',String(st.sharkNearMisses)],['Motor boosts',String(st.motorBoosts)],
      ['Parawing deploys',String(st.parawingDeploys)],['Parawing time',fmtTime(st.parawingTime)],
      ['Top speed',(st.topSpeed*1.944).toFixed(1)+' kn'],
      ['Points earned',Math.floor(st.pointsEarned).toLocaleString()],
      ['Points balance',progress.points.toLocaleString()],
      ['Islands discovered',progress.discovered.length+'/'+ISLANDS.length],
      ['Areas unlocked',AREAS.filter(function(a){return areaUnlocked(a.id);}).length+'/'+AREAS.length]];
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
    (S.lastRecord&&S.lastRecord.rank?' <span class="bestTag">🏆 #'+S.lastRecord.rank+' local</span>':'')+
    (S.lastRecord&&S.lastRecord.newGhost?' <span class="bestTag">👻 new ghost</span>':'')+
    '<span class="bankLine">Banked · balance '+progress.points.toLocaleString()+' pts'+
    (progressSaveFailed()?' · ⚠ not saved — storage full':'')+'</span>';
  const bd=document.getElementById('scoreBreakdown');
  if(bd){
    const parts:[string,number][]=[['Time',rs.timePts],['Distance',rs.distPts],
      ['Style',rs.stylePts],['Speed',rs.speedPts]];
    bd.innerHTML=parts.filter(function(x){return Math.floor(x[1])>0;})
      .map(function(x){return '<span>'+x[0]+' +'+Math.floor(x[1])+'</span>';}).join('')+
      (rs.bestCombo>1?'<span>Best combo ×'+comboMultiplier(rs.bestCombo-1).toFixed(1)+'</span>':'');
  }
  const counts=document.getElementById('runCounts');
  if(counts){
    const items:[string,number][]=[['🌊 links',rs.links],['🌀 pocket carves',rs.pocketCarves],
      ['↩️ big turns',rs.bigTurns],['🕊️ air',rs.jumps],['🎯 perfect pumps',rs.perfectPumps],
      ['🛟 stall saves',rs.stallSaves],['🦈 shark near miss',rs.sharkNearMisses],['🚩 lake gates',rs.gates],
      ['💨 downwind 250 m',rs.downwindBonuses],['🔋 motor boost',rs.motorBoosts],
      ['🪂 parawing save',rs.parawingDeploys]];
    const shown=items.filter(function(x){return x[1]>0;});
    const found=(S.discoveredThisRun||[]) as string[];
    counts.innerHTML=shown.map(function(x){
      return '<span>'+x[0]+' <b>'+x[1]+'</b></span>';}).join('')+
      found.map(function(n){return '<span>🏝 '+n+' discovered</span>';}).join('');
  }
  renderProgress();
}
export function selectStart(type){
  if(type==='checkpoint'&&!progress.checkpoint)type='dock';
  if(type.startsWith('area:')&&!areaUnlocked(type.slice(5)))type='dock';
  S.startType=type; savePrefs({startType:type});
  for(const t of ['dock','surf']){
    const el=document.getElementById(t+'Start');
    el.classList.toggle('sel',type===t);
    el.setAttribute('aria-pressed',type===t?'true':'false');
  }
  renderIslands();
  renderAreas();
  renderRecords();
  if(S.mode==='menu')placePreview();
}
/** Discovered-island list + map. Undiscovered land shows as ??? with its
 *  ring and rough distance from home — a reason to explore, not a GPS. */
/** Swell-direction toggle: locked until the second-to-last island,
 *  then a persisted menu choice (never mid-run — flipping under a
 *  rider to dodge a stall would cheapen both). The wave field
 *  rotates over ~6 s behind the menu; starts/checkpoints follow. */
export function renderSwellBox(){
  const box=document.getElementById('swellBox');
  if(!box)return;
  const unlocked=swellFlipUnlocked(progress.discovered.length)||progress.swellReversed;
  if(!unlocked){
    box.innerHTML='<p class="shopNote">🌊 Swell runs toward the down-swell islands. '+
      'Discover '+(ISLANDS.length-1)+' islands to reverse it for the final run.</p>';
    return;
  }
  box.innerHTML='<div class="groupLabel">Swell direction</div>'+
    '<div class="segRow two" role="group" aria-label="Swell direction">'+
    '<button data-swell="default" aria-pressed="'+(!progress.swellReversed)+'">🌊 Toward the islands</button>'+
    '<button data-swell="reversed" aria-pressed="'+progress.swellReversed+'">🌈 Toward Paradise</button></div>';
  box.querySelectorAll('button').forEach(function(btn){
    const rev=(btn as HTMLElement).dataset.swell==='reversed';
    btn.classList.toggle('on',rev===progress.swellReversed);
    btn.addEventListener('click',function(){
      if(rev===progress.swellReversed)return;
      initAudio();tone(523,0.2,0.08,'sine');tone(392,0.3,0.08,'sine',0.12);
      setSwellReversed(rev);
      setSwellTarget(rev,S.pos.x,S.pos.z);
      showFeedback(rev?'🌊 Swell reversing — toward Paradise':'🌊 Swell reversing — toward the islands','#7dd3fc');
      renderSwellBox();renderIslands();
      if(S.mode==='menu')placePreview();
    });
  });
}
export function renderIslands(){
  renderSwellBox();
  const count=document.getElementById('islandCount');
  if(count)count.textContent=progress.discovered.length+'/'+ISLANDS.length+' discovered';
  const list=document.getElementById('islandList');
  if(list){
    list.innerHTML='';
    for(const isl of ISLANDS){
      const known=progress.discovered.includes(isl.id);
      const row=document.createElement('div');row.className='islandRow';
      const homeD=Math.round(Math.hypot(isl.x,isl.z)/50)*50;
      row.innerHTML='<div class="iInfo'+(known?'':' iUnknown')+'"><b>'+
        (known?(isl.paradise?'🌈 ':isl.storm?'⛈ ':'🏝 ')+isl.name:'??? undiscovered land')+'</b><span>'+
        (known?isl.blurb:'Ring '+isl.ring+' · about '+(homeD>=1000?(homeD/1000).toFixed(1)+' km':homeD+' m')+' from home · +'+isl.reward+' pts')+
        '</span></div>';
      if(known){
        const btn=document.createElement('button');
        const active=S.startType==='checkpoint'&&progress.checkpoint===isl.id;
        btn.className='dockBtn'+(active?' sel':'');
        btn.textContent=active?'✓ Start here':'Start here';
        btn.setAttribute('aria-pressed',active?'true':'false');
        btn.addEventListener('click',function(){
          initAudio();setCheckpoint(isl.id);selectStart('checkpoint');
          showFeedback('Checkpoint: '+isl.name+' dock','#a3e635');
        });
        row.appendChild(btn);
      }
      list.appendChild(row);
    }
  }
  const cv=document.getElementById('islandMap') as HTMLCanvasElement|null;
  if(cv){
    const g=cv.getContext('2d');
    if(g){
      g.clearRect(0,0,cv.width,cv.height);
      const scale=340/2/2050,cx=cv.width/2,cy=cv.height/2;
      /* exploration rings */
      g.strokeStyle='rgba(255,255,255,.22)';g.setLineDash([5,6]);g.lineWidth=1.5;
      for(const r of [600,1250,1950]){
        g.beginPath();g.arc(cx,cy,r*scale,0,Math.PI*2);g.stroke();
      }
      g.setLineDash([]);
      /* swell direction arrow: up-map = toward the down-swell
         islands (default), down-map = reversed toward Paradise */
      const dirZ=progress.swellReversed?1:-1;
      const ax=44;
      g.strokeStyle='rgba(56,189,248,.85)';g.lineWidth=3;
      g.beginPath();g.moveTo(ax,cy-dirZ*62);g.lineTo(ax,cy+dirZ*62);g.stroke();
      g.fillStyle='rgba(56,189,248,.95)';
      g.beginPath();
      g.moveTo(ax,cy+dirZ*80);g.lineTo(ax-9,cy+dirZ*54);g.lineTo(ax+9,cy+dirZ*54);
      g.closePath();g.fill();
      g.font='700 15px system-ui,sans-serif';g.textAlign='center';
      g.fillText('swell',ax,cy-dirZ*86);
      const dot=function(x:number,z:number,r:number,fill:string,label:string,dx=0,below=false){
        g.beginPath();g.arc(cx+x*scale,cy+z*scale,r,0,Math.PI*2);
        g.fillStyle=fill;g.fill();
        g.font='700 17px system-ui,sans-serif';g.textAlign='center';
        /* halo so labels stay readable where they cross rings/dots */
        g.lineWidth=4;g.strokeStyle='rgba(4,38,60,.85)';
        const lx=cx+x*scale+dx,ly=cy+z*scale+(below?r+18:-r-6);
        g.strokeText(label,lx,ly);
        g.fillStyle='#fff';
        g.fillText(label,lx,ly);
      };
      dot(0,0,9,'#22c55e','Home',26,true);
      /* Sunset Reef / Harbour sit either side of Home: push their
         labels out so the three names never collide */
      const areaOff:Record<string,{dx:number,below:boolean}>={
        'sunset-reef':{dx:-34,below:false},'harbour':{dx:58,below:false},
        'lake':{dx:0,below:false}};
      for(const area of AREAS){
        if(area.id!=='storm-island'&&area.id!=='foil-paradise'&&areaUnlocked(area.id)){
          const o=areaOff[area.id]||{dx:0,below:false};
          dot(area.x,area.z,9,'#38bdf8',area.icon+' '+area.name,o.dx,o.below);
        }
      }
      for(const isl of ISLANDS){
        const known=progress.discovered.includes(isl.id);
        if(known){
          const off:Record<string,number>={'tui-cay':-10,'koru-isle':-16,'mako-rock':14,'whaleback':20};
          dot(isl.x,isl.z,isl.storm?13:isl.paradise?11:8,
            isl.storm?'#ef4444':isl.paradise?'#f472b6':'#ffd23f',isl.name,off[isl.id]||0);
        }
        else if(isl.storm)dot(isl.x,isl.z,11,'rgba(239,68,68,.75)','⛈ ?');
        /* undiscovered land is not plotted: rings only, go find it */
      }
    }
  }
}
/** Area list: discovered areas get a start button; undiscovered show
 *  as ??? with rough distance — the compass leads you there. */
export function renderAreas(){
  const unlocked=AREAS.filter(function(a){return areaUnlocked(a.id);}).length;
  const count=document.getElementById('areaCount');
  if(count)count.textContent=unlocked+'/'+AREAS.length+' unlocked';
  const list=document.getElementById('areaList');
  if(!list)return;
  list.innerHTML='';
  for(const area of AREAS){
    const known=areaUnlocked(area.id);
    const row=document.createElement('div');row.className='islandRow';
    const homeD=Math.round(Math.hypot(area.x,area.z)/50)*50;
    row.innerHTML='<div class="iInfo'+(known?'':' iUnknown')+'"><b>'+
      (known?area.icon+' '+area.name+' · ×'+area.scoreMult.toFixed(1)
            :'??? undiscovered area')+'</b><span>'+
      (known?area.blurb
            :(area.id==='storm-island'
              ?'Discover Storm Island to unlock its storm swell'
              :area.id==='foil-paradise'
              ?'Something lovely lies beyond the second-to-last island…'
              :'About '+(homeD>=1000?(homeD/1000).toFixed(1)+' km':homeD+' m')+
               ' from home · +'+area.reward+' pts'))+
      '</span></div>';
    if(known){
      const btn=document.createElement('button');
      const active=S.startType==='area:'+area.id;
      btn.className='dockBtn'+(active?' sel':'');
      btn.textContent=active?'✓ Start here':'Start here';
      btn.title=area.start.label;
      btn.setAttribute('aria-pressed',active?'true':'false');
      btn.addEventListener('click',function(){
        initAudio();selectStart('area:'+area.id);
        showFeedback('Start: '+area.name,'#a3e635');
      });
      row.appendChild(btn);
    }
    list.appendChild(row);
  }
}
document.getElementById('dockStart').addEventListener('click',function(){initAudio();selectStart('dock');});
document.getElementById('surfStart').addEventListener('click',function(){initAudio();selectStart('surf');});
document.getElementById('goBtn').addEventListener('click',startRun);
/* fullscreen: browser chrome eats the top of the game on phones.
   Offered in the menu only (never mid-run), hidden where unsupported
   (iPhone Safari) or already fullscreen. */
(function(){
  const fsBtn=document.getElementById('fsBtn') as HTMLButtonElement|null;
  if(!fsBtn||!document.documentElement.requestFullscreen)return;
  const sync=function(){fsBtn.classList.toggle('hidden',!!document.fullscreenElement);};
  sync(); document.addEventListener('fullscreenchange',sync);
  fsBtn.addEventListener('click',function(){
    const el=document.documentElement as any;
    const req=el.requestFullscreen({navigationUI:'hide'}).catch(function(){
      return el.requestFullscreen();
    });
    if(req&&req.catch)req.catch(function(){});
  });
})();
document.getElementById('againBtn').addEventListener('click',startRun);
/* menu tabs: Ride / Upgrades / Explore / More replace one long
   scroll; header (tabs) and Start footer stay sticky in the card,
   so starting is reachable from every tab */
export function showMenuTab(name:string){
  document.querySelectorAll('#menuTabs button').forEach(function(b){
    const on=(b as HTMLElement).dataset.tab===name;
    b.classList.toggle('on',on);
    b.setAttribute('aria-selected',on?'true':'false');
    /* roving tabindex: one Tab stop for the tablist, arrows move */
    (b as HTMLElement).tabIndex=on?0:-1;
  });
  document.querySelectorAll('.tabPanel').forEach(function(panel){
    panel.classList.toggle('hidden',
      (panel as HTMLElement).dataset.panel!==name);
  });
  const card=document.querySelector('#menuOverlay .card') as HTMLElement|null;
  if(card)card.scrollTop=0;
}
const menuTabBtns=Array.from(
  document.querySelectorAll('#menuTabs button')) as HTMLElement[];
menuTabBtns.forEach(function(b,i){
  b.addEventListener('click',function(){
    initAudio();tone(660,0.06,0.04,'sine');
    showMenuTab(b.dataset.tab||'ride');
  });
  /* tablist keyboard pattern: arrows/Home/End move + activate.
     stopPropagation so the global handler doesn't also carve. */
  b.addEventListener('keydown',function(e){
    const k=(e as KeyboardEvent).key;
    let j=-1;
    if(k==='ArrowRight')j=(i+1)%menuTabBtns.length;
    else if(k==='ArrowLeft')j=(i-1+menuTabBtns.length)%menuTabBtns.length;
    else if(k==='Home')j=0;
    else if(k==='End')j=menuTabBtns.length-1;
    if(j<0)return;
    e.preventDefault(); e.stopPropagation();
    initAudio();tone(660,0.06,0.04,'sine');
    showMenuTab(menuTabBtns[j].dataset.tab||'ride');
    menuTabBtns[j].focus();
  });
});
showMenuTab('ride'); /* initial roving tabindex */
document.getElementById('changeBtn').addEventListener('click',function(){
  /* "Upgrades" lands on the shop tab, not the top of the menu */
  toMenu();
  showMenuTab('upgrades');
  const shop=document.getElementById('shopLabel');
  if(shop)shop.focus({preventScroll:true});
});
document.getElementById('resumeBtn').addEventListener('click',function(){setPaused(false);});
document.getElementById('pauseRestartBtn').addEventListener('click',function(){
  initAudio(); startRun(); /* banks the paused run, fresh start */
});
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
  /* Setup section mirrors the riding mute toggle */
  for(const [id,on] of [['soundOn',!audio.muted],['soundOff',audio.muted]] as const){
    const seg=document.getElementById(id);
    if(seg){seg.classList.toggle('on',on);seg.setAttribute('aria-pressed',on?'true':'false');}
  }
}
function setMuted(muted:boolean){
  initAudio(); audio.muted=muted; savePrefs({muted:audio.muted}); applyAudioSettings();
  syncMuteBtn();
  if(audio.windGain)audio.windGain.gain.value=0;
}
document.getElementById('muteBtn').addEventListener('click',function(){setMuted(!audio.muted);});
document.getElementById('soundOn')?.addEventListener('click',function(){setMuted(false);});
document.getElementById('soundOff')?.addEventListener('click',function(){setMuted(true);});
/* ⚙️ in the menu header opens Setup & settings (More tab) — the
   menu carries no floating HUD controls of its own */
document.getElementById('menuSettingsBtn')?.addEventListener('click',function(){
  initAudio(); tone(660,0.06,0.04,'sine');
  showMenuTab('more');
  const box=document.getElementById('settingsBox') as HTMLDetailsElement|null;
  if(box){
    box.open=true;
    box.scrollIntoView({block:'start'});
    box.querySelector('summary')?.focus({preventScroll:true});
  }
});
syncMuteBtn();
/** Local leaderboard (top 10 by score) + ghost toggle. */
export function renderRecords(){
  const count=document.getElementById('recordsCount');
  const board=records.leaderboard;
  if(count)count.textContent=board.length
    ?'best '+board[0].score.toLocaleString()+' pts':'no runs yet';
  const list=document.getElementById('leaderboard');
  if(list){
    list.innerHTML=board.length?board.map(function(r,i){
      const medal=i===0?'🥇':i===1?'🥈':i===2?'🥉':'#'+(i+1);
      const when=r.date?new Date(r.date).toLocaleDateString('en-NZ',{day:'numeric',month:'short'}):'';
      return '<div class="statRow boardRow"><span>'+medal+' '+r.start+' · '+r.foil+
        (when?' · '+when:'')+'<small>'+fmtTime(r.foilTime)+' · '+
        fmtDist(r.distance)+'</small></span><b>'+r.score.toLocaleString()+' pts</b></div>';
    }).join('')
    :'<p class="shopNote">No runs recorded yet — finish a run and it lands here, with a ghost to race from that start.</p>';
  }
  const clear=document.getElementById('clearRecords') as HTMLButtonElement|null;
  if(clear)clear.disabled=board.length===0&&
    Object.keys(records.ghosts).length===0;
  const on=document.getElementById('ghostOn'),off=document.getElementById('ghostOff');
  if(on&&off){
    on.classList.toggle('on',prefs.ghost);off.classList.toggle('on',!prefs.ghost);
    on.setAttribute('aria-pressed',prefs.ghost?'true':'false');
    off.setAttribute('aria-pressed',!prefs.ghost?'true':'false');
  }
}
for(const [id,val] of [['ghostOn',true],['ghostOff',false]] as const){
  const el=document.getElementById(id);
  if(el)el.addEventListener('click',function(){
    initAudio();savePrefs({ghost:val});renderRecords();
    showFeedback(val?'👻 Ghost on — race your best run':'Ghost off','#a5f3fc');
  });
}
(function(){
  const el=document.getElementById('clearRecords');
  if(!el)return;
  let armed=false;
  el.addEventListener('click',function(){
    if(!armed){armed=true;el.textContent='Tap again to clear records';return;}
    armed=false;el.textContent='Clear leaderboard & ghosts';
    clearRecords();S.ghost=null;renderRecords();
    showFeedback('Records cleared','#fca5a5');
  });
})();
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
/* storage-full surface: progress/records saves dispatch these when
   persisting fails even after evicting ghosts (see progress.ts) */
(function(){
  const warn=document.getElementById('saveWarn');
  if(!warn)return;
  window.addEventListener('foil:save-failed',function(){
    warn.textContent='⚠ Couldn\'t save — device storage is full. '+
      'Points and records may not survive a reload.';
    warn.classList.remove('hidden');
    showFeedback('⚠ Storage full — progress not saved','#fca5a5');
  });
  window.addEventListener('foil:save-ok',function(){
    warn.classList.add('hidden');
  });
})();
