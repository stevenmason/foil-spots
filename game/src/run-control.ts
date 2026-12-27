import { initAudio, tone } from './audio';
import { joyReset, resetInputs, setCamDrag } from './input';
import { _slope, currentDifficulty } from './physics';
import { buildFoilVisual } from './render/rider';
import { DOCK } from './render/scenery';
import { S, foil } from './state';
import { snapshotCamBlend } from './ui/camera-controls';
import { renderProgress, showFeedback, syncBestLine } from './ui/menu';
import { bankRun, createRunScore, primeSpeedTiers } from './scoring';
import { setEnvelope, waveHeight, waveSlope } from './waves';
import { dockPoint, islandById } from './islands';
import { areaById, areaScoreMult } from './areas';
import { areaUnlocked, progress } from './progress';
import { prefs, recordBest } from './prefs';
import { beginRecording, finishRecording, ghostContext, ghostFor } from './records';

/* ============================== RUN CONTROL ============================== */
/* every start launches at this speed (14.39 kn) — speed tiers at or
   below it are primed away, never paid (see primeSpeedTiers) */
export const LAUNCH_SPEED=7.4;
export function checkpointIsland(){
  return S.startType==='checkpoint'?islandById(progress.checkpoint):null;
}
/** Selected area start, or null. Locked areas fall back to home dock. */
export function startArea(){
  if(!S.startType.startsWith('area:'))return null;
  const area=areaById(S.startType.slice(5));
  return area&&areaUnlocked(area.id)?area:null;
}
/** Drop-in starts are authored for the default swell; when the swell
 *  is reversed they rotate 180° around the area centre (surf start
 *  around home) so the drop-in always faces down the faces. Dock
 *  starts are geographic and never move. */
export function dropinStart(area:{x:number;z:number;start:{x:number;z:number;heading:number}}){
  const st=area.start;
  if(!progress.swellReversed)return {x:st.x,z:st.z,heading:st.heading};
  return {x:2*area.x-st.x,z:2*area.z-st.z,heading:st.heading+Math.PI};
}
export function surfStartPoint(){
  return progress.swellReversed?{x:34,z:-152,tx:6,tz:-36}
                               :{x:-34,z:152,tx:-6,tz:36};
}
export function placePreview(){
  const cp=checkpointIsland();
  const area=startArea();
  /* previewOnWater: menu loop floats the board on the swell each frame.
     Deck previews (home/checkpoint/harbour docks) stand on planks;
     water previews (surf, drop-ins, lake past the dock end) must ride
     the waves or they sink into crests and hover over troughs. */
  if(area){
    S.previewOnWater=area.start.preview==='water';
    const ds=area.start.kind==='dropin'?dropinStart(area):area.start;
    S.pos.set(ds.x,1.27,ds.z);
    S.heading=ds.heading;S.pitch=0;S.roll=0;
    if(S.previewOnWater)
      S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.14;
  }else if(cp){
    S.previewOnWater=false;
    const dp=dockPoint(cp);
    S.pos.set(dp.x,1.27,dp.z);S.heading=dp.heading;S.pitch=0;S.roll=0;
  }else if(S.startType==='dock'){
    S.previewOnWater=false;
    S.pos.set(DOCK.x,DOCK.deckY+0.12,DOCK.z1+1.6);
    S.heading=0; S.pitch=0; S.roll=0;
  }else{
    S.previewOnWater=true;
    const sp=surfStartPoint();
    S.pos.set(sp.x,0,sp.z);
    S.heading=Math.atan2(sp.tx-sp.x,sp.tz-sp.z);
    S.pitch=0; S.roll=0;
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.14;
  }
  S.vel.set(0,0,0); S.camHeading=S.heading;
}
function bankCurrentRun(){
  if(S.mode!=='riding')return;
  const bank=bankRun(S.score,{foilTime:S.foilTime,distance:S.distance,topSpeed:S.topSpeed});
  if(bank)S.lastBank=bank;
  finishCurrentRecording();
}
/** Leaderboard + ghost for the run that just ended, however it ended
 *  (crash calls this too). Idempotent via records.ts. */
export function finishCurrentRecording(){
  const res=finishRecording({score:S.score.score,foilTime:S.foilTime,
    distance:S.distance,topSpeed:S.topSpeed,foil:foil().name,
    links:S.score.links,pocketCarves:S.score.pocketCarves,
    bigTurns:S.score.bigTurns,jumps:S.score.jumps});
  if(res)S.lastRecord=res;
  return res;
}
/** Human label for the current start, for leaderboard/ghost rows. */
export function startLabel(){
  const cp=checkpointIsland(),area=startArea();
  const base=area?area.name:cp?cp.name+' dock':S.startType==='dock'?'Dock start':'Surf start';
  return base+(progress.swellReversed?' · swell reversed':'');
}
/** Page going away (close, reload, tab discard) mid-run: bank the
 *  unbanked score and record the best before storage access ends, or
 *  the whole run's points vanish. bankRun is idempotent, so a crash
 *  already banked never double-pays. If the page is restored from
 *  bfcache, main sends the rider to the menu — the run was banked and
 *  ended, it must not keep accruing into a dead score object. */
export function bankOnPageHide():boolean{
  if(S.mode!=='riding'||S.score.banked)return false;
  bankCurrentRun();
  recordBest(S.foilTime,S.distance); syncBestLine();
  return true;
}
export function startRun(){
  bankCurrentRun(); /* restart mid-run still pays out */
  S.score=createRunScore();
  primeSpeedTiers(S.score,LAUNCH_SPEED*1.944);
  /* drop button focus: Space is pump/start, and a focused Go/Again button
     would also fire click on keyup, restarting the run just started */
  if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
  initAudio();
  const f=foil();
  S.stamina=foil().staminaMax;S.pumpT=-1;S.pumpCount=0;S.lastPumpAt=-10;
  S.runTime=0;S.foilTime=0;S.distance=0;S.topSpeed=0;
  S.touchTime=0;S.airTime=0;S.stallLevel=0;S.pitchVel=0;S.rollVel=0;S.roll=0;
  S.carveLoad=0;S.prevRollIn=0;S.pumpBoost=1;S.promptStep=0;S.hasCarved=false;
  /* prompts are Guided-only: plain Start is prompt-free even for a
     fresh rider (the banner offers Guided start). startTutorial
     sets tutorialActive before calling startRun; Go-again after a
     guided crash keeps it, quitting to menu clears it. */
  S.prevClearance=0.8;S.clearanceVel=0;S.savedTimer=0;
  S.linkArmed=false;S.linkCooldown=0;S.linkCount=0;S.setState='';S.setMsgCooldown=0;
  S.carvePeakSpeed=0;S.onWave=0;S.faceSlope=0;S.shoalAmp=1;S.peakZone=0;
  S.inBreak=false;S.breakMsgCooldown=0;S.bigWaveCooldown=0;S.wasOnWave=false;
  S.bomb=0;S.bombMsgCooldown=0;S.wasBomb=false;S.discoveredThisRun=[];S.shallowCooldown=0;
  S.gateIdx=0;S.downwindAcc=0;S.currentAreaId=null;S.areaMsgCooldown=0;
  /* one boost + one wing deploy, refreshed each run */
  currentDifficulty(); /* pressure at launch: progression only, run=0 */
  S.motorUsed=false;S.motorBoostT=0;S.motorOn=false;
  S.wingUsed=false;S.wingUp=false;S.wingK=0;S.wingTimeLeft=0;S.gearMsgCooldown=0;S.wasPowered=false;
  /* record this run; race the stored ghost for the same start +
     swell direction (if the player has ghosts on) */
  const ctx=ghostContext(S.startType,progress.checkpoint,progress.swellReversed);
  beginRecording(ctx,startLabel());
  S.ghost=prefs.ghost?ghostFor(ctx):null;
  S.ghostScoreDelta=null; S.lastRecord=null;
  const cp=checkpointIsland();
  const area=startArea();
  if(area){
    const st=area.start;
    const ds=st.kind==='dropin'?dropinStart(area):st;
    S.heading=ds.heading;
    if(st.kind==='dropin'){
      /* find a descending face along the ride line, like the surf start */
      const dirx=Math.sin(ds.heading),dirz=Math.cos(ds.heading);
      let bestS=0,bestScore=1e9;
      for(let s=-55;s<=25;s+=2){
        const px=ds.x+dirx*s,pz=ds.z+dirz*s;
        waveSlope(px,pz,S.simTime,_slope);
        const score=(_slope.x*dirx+_slope.z*dirz)-0.04*setEnvelope(px,pz,S.simTime);
        if(score<bestScore){bestScore=score;bestS=s;}
      }
      S.pos.set(ds.x+dirx*bestS,0,ds.z+dirz*bestS);
      S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.85;
      S.vel.set(dirx*LAUNCH_SPEED,-0.4,dirz*LAUNCH_SPEED);
      S.pitch=f.trimPitch+1;
    }else{
      S.pos.set(ds.x,0,ds.z);
      S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78;
      S.vel.set(Math.sin(ds.heading)*LAUNCH_SPEED,0,Math.cos(ds.heading)*LAUNCH_SPEED);
      S.pitch=f.trimPitch+0.5;
    }
    showFeedback(area.icon+' '+area.name+' — points ×'+
      areaScoreMult(S.pos.x,S.pos.z).toFixed(2).replace(/0$/,''),'#fde68a');
  }else if(cp){
    const dp=dockPoint(cp);
    S.pos.set(dp.x+Math.sin(dp.heading)*4,0,dp.z+Math.cos(dp.heading)*4);
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78;
    S.heading=dp.heading;
    S.vel.set(Math.sin(dp.heading)*LAUNCH_SPEED,0,Math.cos(dp.heading)*LAUNCH_SPEED);
    S.pitch=f.trimPitch+0.5;
    showFeedback('Launching from '+cp.name+' dock','#fde68a');
  }else if(S.startType==='dock'){
    S.pos.set(DOCK.x,0,DOCK.z1+6.2);
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78;
    S.heading=0.55;
    S.vel.set(Math.sin(0.55)*LAUNCH_SPEED,0,Math.cos(0.55)*LAUNCH_SPEED);
    S.pitch=f.trimPitch+0.5;
    showFeedback('Pump in rhythm!','#fde68a');
  }else{
    /* find a descending wave face along the ride line outside the west reef
       peak, preferring faces inside a set so the drop-in has energy even in
       a lull cycle; the wave then stands up as it crosses the reef */
    const sp=surfStartPoint();
    const tx=sp.tx,tz=sp.tz,bx=sp.x,bz=sp.z;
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
    S.vel.set(dirx*LAUNCH_SPEED,-0.4,dirz*LAUNCH_SPEED);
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
  S.tutorialActive=false; /* plain Start from here is prompt-free */
  renderProgress();
  S.mode='menu'; S.paused=false; S.motorBoostT=0; S.motorOn=false; S.wingUp=false; S.wingK=0; S.wingTimeLeft=0;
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
  if(p)resetInputs(); /* held stick/buttons must not lurch on resume */
  S.paused=p;
  document.getElementById('pauseOverlay').classList.toggle('hidden',!p);
  const b=document.getElementById('pauseBtn');
  b.textContent=p?'▶':'⏸';
  b.setAttribute('aria-pressed',p?'true':'false');
  b.setAttribute('aria-label',p?'Resume':'Pause');
}