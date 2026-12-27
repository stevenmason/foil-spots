import { initAudio, tone } from './audio';
import { joyReset, setCamDrag } from './input';
import { _slope } from './physics';
import { buildFoilVisual } from './render/rider';
import { DOCK } from './render/scenery';
import { S, foil } from './state';
import { snapshotCamBlend } from './ui/camera-controls';
import { renderProgress, showFeedback } from './ui/menu';
import { bankRun, createRunScore } from './scoring';
import { setEnvelope, waveHeight, waveSlope } from './waves';
import { dockPoint, islandById } from './islands';
import { areaById } from './areas';
import { areaUnlocked, progress } from './progress';

/* ============================== RUN CONTROL ============================== */
export function checkpointIsland(){
  return S.startType==='checkpoint'?islandById(progress.checkpoint):null;
}
/** Selected area start, or null. Locked areas fall back to home dock. */
export function startArea(){
  if(!S.startType.startsWith('area:'))return null;
  const area=areaById(S.startType.slice(5));
  return area&&areaUnlocked(area.id)?area:null;
}
export function placePreview(){
  const cp=checkpointIsland();
  const area=startArea();
  if(area){
    S.pos.set(area.start.x,1.27,area.start.z);
    S.heading=area.start.heading;S.pitch=0;S.roll=0;
    if(area.start.kind==='dropin')
      S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.14;
  }else if(cp){
    const dp=dockPoint(cp);
    S.pos.set(dp.x,1.27,dp.z);S.heading=dp.heading;S.pitch=0;S.roll=0;
  }else if(S.startType==='dock'){
    S.pos.set(DOCK.x,DOCK.deckY+0.12,DOCK.z1+1.6);
    S.heading=0; S.pitch=0; S.roll=0;
  }else{
    S.pos.set(-34,0,152);
    S.heading=Math.atan2(-6-(-34),36-152);
    S.pitch=0; S.roll=0;
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.14;
  }
  S.vel.set(0,0,0); S.camHeading=S.heading;
}
function bankCurrentRun(){
  if(S.mode!=='riding')return;
  const bank=bankRun(S.score,{foilTime:S.foilTime,distance:S.distance,topSpeed:S.topSpeed});
  if(bank)S.lastBank=bank;
}
export function startRun(){
  bankCurrentRun(); /* restart mid-run still pays out */
  S.score=createRunScore();
  /* drop button focus: Space is pump/start, and a focused Go/Again button
     would also fire click on keyup, restarting the run just started */
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
  initAudio();
  const f=foil();
  S.stamina=100;S.pumpT=-1;S.pumpCount=0;S.lastPumpAt=-10;
  S.runTime=0;S.foilTime=0;S.distance=0;S.topSpeed=0;
  S.touchTime=0;S.airTime=0;S.stallLevel=0;S.pitchVel=0;S.rollVel=0;S.roll=0;
  S.carveLoad=0;S.prevRollIn=0;S.pumpBoost=1;S.promptStep=0;S.hasCarved=false;
  S.prevClearance=0.8;S.clearanceVel=0;S.savedTimer=0;
  S.linkArmed=false;S.linkCooldown=0;S.linkCount=0;S.setState='';S.setMsgCooldown=0;
  S.carvePeakSpeed=0;S.onWave=0;S.faceSlope=0;S.shoalAmp=1;S.peakZone=0;
  S.inBreak=false;S.breakMsgCooldown=0;S.bigWaveCooldown=0;S.wasOnWave=false;
  S.bomb=0;S.bombMsgCooldown=0;S.wasBomb=false;S.discoveredThisRun=[];S.shallowCooldown=0;
  S.gateIdx=0;S.downwindAcc=0;S.currentAreaId=null;S.areaMsgCooldown=0;
  const cp=checkpointIsland();
  const area=startArea();
  if(area){
    const st=area.start;
    S.heading=st.heading;
    if(st.kind==='dropin'){
      /* find a descending face along the ride line, like the surf start */
      const dirx=Math.sin(st.heading),dirz=Math.cos(st.heading);
      let bestS=0,bestScore=1e9;
      for(let s=-55;s<=25;s+=2){
        const px=st.x+dirx*s,pz=st.z+dirz*s;
        waveSlope(px,pz,S.simTime,_slope);
        const score=(_slope.x*dirx+_slope.z*dirz)-0.04*setEnvelope(px,pz,S.simTime);
        if(score<bestScore){bestScore=score;bestS=s;}
      }
      S.pos.set(st.x+dirx*bestS,0,st.z+dirz*bestS);
      S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.85;
      S.vel.set(dirx*7.4,-0.4,dirz*7.4);
      S.pitch=f.trimPitch+1;
    }else{
      S.pos.set(st.x,0,st.z);
      S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78;
      S.vel.set(Math.sin(st.heading)*7.4,0,Math.cos(st.heading)*7.4);
      S.pitch=f.trimPitch+0.5;
    }
    showFeedback(area.icon+' '+area.name+' — points ×'+area.scoreMult.toFixed(1),'#fde68a');
  }else if(cp){
    const dp=dockPoint(cp);
    S.pos.set(dp.x+Math.sin(dp.heading)*4,0,dp.z+Math.cos(dp.heading)*4);
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78;
    S.heading=dp.heading;
    S.vel.set(Math.sin(dp.heading)*7.4,0,Math.cos(dp.heading)*7.4);
    S.pitch=f.trimPitch+0.5;
    showFeedback('Launching from '+cp.name+' dock','#fde68a');
  }else if(S.startType==='dock'){
    S.pos.set(DOCK.x,0,DOCK.z1+6.2);
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78;
    S.heading=0.55;
    S.vel.set(Math.sin(0.55)*7.4,0,Math.cos(0.55)*7.4);
    S.pitch=f.trimPitch+0.5;
    showFeedback('Pump in rhythm!','#fde68a');
  }else{
    /* find a descending wave face along the ride line outside the west reef
       peak, preferring faces inside a set so the drop-in has energy even in
       a lull cycle; the wave then stands up as it crosses the reef */
    const tx=-6,tz=36,bx=-34,bz=152;
    let dirx=tx-bx,dirz=tz-bz; const dl=Math.hypot(dirx,dirz);dirx/=dl;dirz/=dl;
    let bestS=0,bestScore=1e9;
    for(let s=-55;s<=25;s+=2){
      const px=bx+dirx*s,pz=bz+dirz*s;
      waveSlope(px,pz,S.simTime,_slope);
      const along=_slope.x*dirx+_slope.z*dirz;
      const score=along-0.04*setEnvelope(px,pz,S.simTime);
      if(score<bestScore){bestScore=score;bestS=s;}
    }
    S.pos.set(bx+dirx*bestS,0,bz+dirz*bestS);
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.85;
    S.heading=Math.atan2(dirx,dirz);
    S.vel.set(dirx*7.4,-0.4,dirz*7.4);
    S.pitch=f.trimPitch+1;
    showFeedback('Ride it in — it steepens over the reef!','#fde68a');
  }
  S.camHeading=S.heading;
  S.camYawOff=0; S.camPitchOff=0; S.camReturnDelay=0; setCamDrag(null); joyReset();
  S.lookYaw=0; S.lookPitch=0; S.lookReturnDelay=0; S.boardHeading=S.heading;
  if(S.mode==='menu'&&S.camMode!=='chase')snapshotCamBlend();
  S.mode='riding'; S.paused=false;
  document.getElementById('menuOverlay').classList.add('hidden');
  document.getElementById('crashOverlay').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('controls').classList.remove('hidden');
  tone(523,0.16,0.10,'sine'); tone(784,0.22,0.10,'sine',0.11);
}
export function toMenu(){
  bankCurrentRun();
  renderProgress();
  S.mode='menu'; S.paused=false;
  S.camYawOff=0; S.camPitchOff=0; setCamDrag(null); joyReset();
  S.lookYaw=0; S.lookPitch=0; S.camBlendT=1;
  buildFoilVisual(foil());
  placePreview();
  document.getElementById('menuOverlay').classList.remove('hidden');
  document.getElementById('crashOverlay').classList.add('hidden');
  document.getElementById('pauseOverlay').classList.add('hidden');
  document.getElementById('controls').classList.add('hidden');
  document.getElementById('stall').className='';
  document.getElementById('vignette').style.opacity='0';
}
export function setPaused(p){
  if(S.mode!=='riding')return;
  S.paused=p;
  document.getElementById('pauseOverlay').classList.toggle('hidden',!p);
  const b=document.getElementById('pauseBtn');
  b.textContent=p?'▶':'⏸';
  b.setAttribute('aria-pressed',p?'true':'false');
  b.setAttribute('aria-label',p?'Resume':'Pause');
}