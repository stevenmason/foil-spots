import * as THREE from 'three';
import { haptic, initAudio, noiseBurst, tone } from './audio';
import { G, MASS, MAST_LENGTH, RHO, WEIGHT, railCatch, rollSpring } from './config';
import { pitchInput, rollInput } from './input';
import { DOCK, terrainHeight } from './render/scenery';
import { ISLANDS, isDiscoveredAt, maxUpgradeTier, remainingIsland, shouldAutoReverseSwell, swellFlipUnlocked } from './islands';
import { discoverArea, discoverIsland, progress, setSwellReversed } from './progress';
import { DISCOVERABLE_AREAS, GATE_RADIUS, HARBOUR_WIND, LAKE_GATES, STORM_WIND,
  areaScoreMult, dominantArea, isAreaDiscoveredAt } from './areas';
import { emitSpray } from './render/spray';
import { REDUCED, S, clamp, foil, lerpAngle } from './state';
import { fmtDist, fmtTime, renderRunSummary, showFeedback, syncBestLine } from './ui/menu';
import { recordBest } from './prefs';
import { POINTS, accrue, awardStyle, bankRun, checkSpeedTier, detectStyle, primeSpeedTiers } from './scoring';
import { finishRecording } from './records';
import { SET, WAVES, _brk, bombPulse, breakFactor, setEnvelope, setSwellTarget, waveHeight, waveSlope, waveVelocity } from './waves';
import { capLift, heightAssistDeg, pitchInputDeg, pumpLiftBoost as pumpLiftBoostAt,
  pumpPitchOscDeg, speedTrimDeg, submersionFactor, sweetClearance } from './height';
import { difficultyAt, totalUpgradeLevels } from './difficulty';
import { turnBlend, turnHeightDrop, yawVelocity } from './turn';
import { isGearPowered, motorBoostSeconds, motorThrust, parawingDrive,
  parawingDuration, parawingTurnFactor, parawingUpwindDrag, poweredFactor, windAt } from './gear';

/* ============================== PHYSICS ============================== */
export const _fwd=new THREE.Vector3(),_right=new THREE.Vector3(),_f3=new THREE.Vector3(),
    _rel=new THREE.Vector3(),_wvel=new THREE.Vector3(),_acc=new THREE.Vector3(),
    _liftDir=new THREE.Vector3(),_span=new THREE.Vector3(),_slope={x:0,z:0};
export const DEG=Math.PI/180;

/** Live difficulty from progression + this run + local water.
 *  Refreshes S.difficulty and the scoring factors; called at step
 *  start, after area weights update, on pump and on discovery, so
 *  every consumer reads the same pressure. Pure maths in
 *  difficulty.ts — this is only the wiring. */
export function currentDifficulty(){
  const d=difficultyAt({islands:progress.discovered.length,
    areas:progress.areas.length,
    upgradeLevels:totalUpgradeLevels(progress.upgrades),
    runTime:S.runTime,runScore:S.score.score,areaW:S.areaW});
  S.difficulty=d;
  S.score.comboWindow=d.comboWindow;
  S.score.passiveIncome=d.passiveIncome;
  S.score.styleIncome=d.styleIncome;
  return d;
}
export function pumpPhase(){
  if(S.pumpT<0)return -1;
  return S.pumpT/(foil().pumpInterval*0.92);
}
export function doPump(){
  if(S.mode!=='riding'||S.paused)return;
  initAudio();
  const f=foil(), now=S.simTime, dt=now-S.lastPumpAt;
  let quality;
  if(S.pumpCount===0||dt>2.2)quality=0.85;
  else quality=clamp(1-Math.abs(dt-f.pumpInterval)/f.pumpInterval*0.85,0.30,1);
  const diff=currentDifficulty();
  const tired=S.stamina<f.staminaMax*diff.tiredFrac;
  /* cooked legs barely drive: 0.45 still pumped out of most stalls,
     so stamina never really bit (review pass) */
  if(tired)quality*=0.25;
  const lastChance=S.stallLevel===2&&!tired;
  if(lastChance)quality=Math.max(quality,0.9);
  S.pumpBoost=(quality>0.93?1.18:1)*(lastChance?diff.pumpRescue:1);
  /* a "perfect" pump only counts on foil at speed: rhythm-tapping
     while sunk/stalled used to farm the award + combo refresh */
  const perfect=quality>0.93&&S.clearance>0.12&&S.submersion>0.35&&
    Math.hypot(S.vel.x,S.vel.z)>=f.stallSpeed;
  if(perfect&&!isGearPowered(S.motorBoostT,S.wingUp,S.wingK)){S.score.perfectPumps++;awardStyle(S.score,POINTS.perfectPump,undefined,{refreshCombo:false});S.pumpFlash=0.35;tone(988,0.14,0.07,'sine');tone(1319,0.18,0.06,'sine',0.07);haptic(18);}
  S.pumpQuality=quality;
  S.pumpT=0; S.lastPumpAt=now; S.pumpCount++;
  S.stamina=Math.max(0,S.stamina-f.pumpCost*diff.pumpCost);
  noiseBurst(0.32,900,240,0.10+0.13*quality);
  if(tired)showFeedback('Legs cooked — glide to recover','#fca5a5');
  else if(lastChance)showFeedback('Last chance — drive!','#fda4af');
  else if(perfect)showFeedback('Perfect pump!','#a3e635');
  else if(quality<0.45&&S.pumpCount>2)showFeedback(dt<f.pumpInterval?'Too fast — find the rhythm':'Too slow — keep the beat','#fde68a');
}

/* ---- gear controls: one clutch save each per run ---- */
/** Tap MOTOR: the run's single 4 s boost. No holding, no battery,
 *  no recharge, no auto-rescue — timing the one shot is the skill. */
export function fireMotorBoost(){
  if(S.mode!=='riding'||S.paused)return;
  initAudio();
  const lv=progress.upgrades.motor;
  if(lv<=0){
    if(S.gearMsgCooldown<=0){showFeedback('No motor yet — buy one in Upgrades 🔋','#fde68a');S.gearMsgCooldown=4;}
    return;
  }
  if(S.motorUsed){
    if(S.gearMsgCooldown<=0){showFeedback('Motor boost already used this run 🔋','#fca5a5');S.gearMsgCooldown=4;}
    return;
  }
  S.motorUsed=true;
  S.motorBoostT=motorBoostSeconds(lv);
  S.score.motorBoosts++;
  showFeedback('🔋 Motor boost! 4 s · 0 pts while powered','#ffd23f');
  tone(392,0.16,0.09,'triangle');tone(587,0.2,0.09,'triangle',0.08);
  noiseBurst(0.45,600,1600,0.18);
}
/** Tap WING: the run's single extra-life deploy (~10 s, then gone —
 *  no stowing early to save it, no second deploy). Deployed slow
 *  (stall/lull) it relaunches you downwind and the combo resets:
 *  the mistake is felt, the run survives. Deployed at speed it's a
 *  downwind push with the combo frozen. Either way powered seconds
 *  pay 0. Manual only — deploy too late, after the crash, and
 *  nothing saves you. */
export function deployParawing(){
  if(S.mode!=='riding'||S.paused)return;
  initAudio();
  const lv=progress.upgrades.parawing;
  if(lv<=0){
    if(S.gearMsgCooldown<=0){showFeedback('No parawing yet — buy one in Upgrades 🪂','#fde68a');S.gearMsgCooldown=4;}
    return;
  }
  if(S.wingUsed){
    if(S.gearMsgCooldown<=0){showFeedback('Parawing already used this run 🪂','#fca5a5');S.gearMsgCooldown=4;}
    return;
  }
  S.wingUsed=true;
  S.wingUp=true;
  S.wingTimeLeft=parawingDuration(lv);
  S.score.parawingDeploys++;
  const f=foil();
  const speedH=Math.hypot(S.vel.x,S.vel.z);
  if(speedH<f.stallSpeed*1.25){
    /* extra life: relaunch blended toward downwind, stronger and
       faster at higher levels. Combo resets — a save, not a chain. */
    S.score.combo=0; S.score.comboTimer=0;
    let dx=Math.sin(S.heading)+S.wind.dx*0.55;
    let dz=Math.cos(S.heading)+S.wind.dz*0.55;
    const dl=Math.hypot(dx,dz)||1; dx/=dl; dz/=dl;
    const sp=f.stallSpeed*(1.28+0.04*lv);
    S.vel.set(dx*sp,Math.max(S.vel.y,0.4),dz*sp);
    S.pos.y=Math.max(S.pos.y,waveHeight(S.pos.x,S.pos.z,S.simTime)+0.78);
    S.touchTime=0; S.stallLevel=0;
    /* relaunch legs scale with pressure too, but the save itself
       (one deploy, relaunch speed) never does */
    S.stamina=Math.max(S.stamina,f.staminaMax*(0.50-0.15*currentDifficulty().pressure));
    showFeedback('🪂 Parawing save — extra life! 0 pts while up','#ffd23f');
  }else{
    const rel=S.windRel;
    showFeedback(rel>0.35?'🪂 Parawing up — running downwind · 0 pts':
      (rel<-0.35?'🪂 Parawing up — wind is ahead, it will drag!':'🪂 Parawing up · 0 pts'),
      rel<-0.35?'#fca5a5':'#7dd3fc');
  }
  tone(587,0.16,0.07,'sine');tone(880,0.18,0.06,'sine',0.08);
}

export function stepRiding(dt){
  const f=foil(), t=S.simTime;
  S.runTime+=dt;
  currentDifficulty(); /* scoring factors fresh from step start */
  S.score.powered=isGearPowered(S.motorBoostT,S.wingUp,S.wingK);
  let speedH=Math.hypot(S.vel.x,S.vel.z);
  /* --- pump cycle --- */
  const phase=pumpPhase();
  let pumpThrust=0, pumpLiftBoost=0, pumpPitchOsc=0;
  if(phase>=0){
    const ph=Math.min(phase,1);
    /* surge: brief load-up dip, then a concentrated drive pulse */
    const prof=Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(ph,0.82))),1.9);
    /* pumping fades as speed builds — full drive at stall-rescue speeds,
       little left by 11 m/s, so legs alone can't pump to warp speed and
       the glide that follows stays honest */
    const pumpFade=clamp(1-Math.max(0,speedH-6)*0.13,0.35,1);
    pumpThrust=f.pumpThrust*1.22*S.pumpQuality*S.pumpBoost*prof*pumpFade;
    pumpLiftBoost=pumpLiftBoostAt(prof,S.pumpQuality,speedH,S.clearance);
    pumpPitchOsc=pumpPitchOscDeg(ph,S.pumpQuality,speedH,S.clearance);
    S.pumpT+=dt;
    if(pumpPhase()>=1)S.pumpT=-1;
  }
  /* --- roll / pitch dynamics --- */
  const rIn=rollInput();
  if(Math.abs(rIn)>0.55)S.hasCarved=true;
  /* progressive bank: gentle at first, commits hard as you hold it */
  const turn=turnBlend(rIn,f.maxRoll,f.yawRate,speedH,parawingTurnFactor(S.wingK));
  const rollTarget=turn.rollTargetDeg;
  const spring=rollSpring(f.rollRate,rIn); /* foil + Turn upgrades set response */
  S.rollVel+=((rollTarget-S.roll)*spring.stiffness-S.rollVel*spring.damping)*dt;
  S.roll=clamp(S.roll+S.rollVel*dt,-64,64);
  /* carve load builds in a committed turn, releases as a slingshot */
  const loadTarget=clamp(Math.abs(S.roll)/f.maxRoll,0,1.2)*clamp(speedH/8,0,1.15);
  S.carveLoad+=(loadTarget-S.carveLoad)*Math.min(1,dt*(loadTarget>S.carveLoad?1.6:3.2));
  /* track speed entering the carve: the release slingshot only gives back
     speed the carve actually bled — no free-energy farming by wiggling */
  if(S.carveLoad>0.3)S.carvePeakSpeed=Math.max(S.carvePeakSpeed,speedH);
  else if(S.carveLoad<0.15)S.carvePeakSpeed=speedH;
  if(Math.abs(S.prevRollIn)>0.6&&Math.abs(rIn)<0.18&&S.carveLoad>0.55&&speedH>f.stallSpeed&&S.slingTimer<=0){
    S.slingTimer=1.6;
    const slingTarget=Math.min(S.carvePeakSpeed,speedH+0.55+S.carveLoad*0.75);
    const sling=Math.max(0,slingTarget-speedH);
    if(sling>0.12){
      S.vel.x+=Math.sin(S.heading)*sling; S.vel.z+=Math.cos(S.heading)*sling;
      if(sling>0.3)showFeedback('Slingshot out of the carve!','#7dd3fc');
      noiseBurst(0.4,500,1400,0.16);
    }
    S.carveLoad=0.25;
  }
  S.prevRollIn=rIn; S.slingTimer=Math.max(0,S.slingTimer-dt);
  /* height assist: PD control toward the sweet spot; player input nudges
     the target and partially overrides the assist rather than fighting it */
  S.clearanceVel+=( ((S.clearance-S.prevClearance)/Math.max(dt,0.001))-S.clearanceVel)*Math.min(1,dt*7);
  S.prevClearance=S.clearance;
  const pIn=pitchInput();
  /* on a steep reef face the water falls away under the board, so ride a
     touch lower and assist harder or the foil breaches at speed */
  const sweet=sweetClearance(S.onWave,pIn)-turnHeightDrop(turn.turnLoad,S.roll);
  const heightAssist=heightAssistDeg(S.clearance,S.clearanceVel,sweet,
    S.onWave,pIn,speedH,f.stallSpeed);
  const speedTrim=speedTrimDeg(speedH);
  /* match the board to the face slope when on a wave: descending a steep
     reef face with a level board spikes angle of attack and stalls the
     foil at speed; pitching down the face keeps lift and reads clearly */
  const facePitch=clamp(S.slopeAlong,-0.32,0.32)*52*S.onWave;
  const pitchTarget=f.trimPitch+speedTrim+pitchInputDeg(pIn,S.clearance)-heightAssist+pumpPitchOsc+facePitch;
  S.pitchVel+=((pitchTarget-S.pitch)*30-S.pitchVel*10.5)*dt;
  S.pitch=clamp(S.pitch+S.pitchVel*dt,-22,30);

  const h=S.heading, pitchR=S.pitch*DEG, rollR=S.roll*DEG;
  _fwd.set(Math.sin(h),0,Math.cos(h));
  _right.set(-Math.cos(h),0,Math.sin(h)); /* forward x up */
  _f3.set(_fwd.x*Math.cos(pitchR),Math.sin(pitchR),_fwd.z*Math.cos(pitchR));

  /* foil wing position (MAST_LENGTH below board, tilted by pitch/roll) */
  /* front wing sits 0.30 m ahead of the mast foot (rider.ts), so
     pitch raises it toward the surface — physics samples there,
     not at the mast foot, or the visual wing breaches first */
  const foilX=S.pos.x+_fwd.x*(Math.sin(pitchR)*MAST_LENGTH+0.30*Math.cos(pitchR))-_right.x*Math.sin(rollR)*MAST_LENGTH;
  const foilZ=S.pos.z+_fwd.z*(Math.sin(pitchR)*MAST_LENGTH+0.30*Math.cos(pitchR))-_right.z*Math.sin(rollR)*MAST_LENGTH;
  const foilY=S.pos.y-MAST_LENGTH*Math.cos(rollR)*Math.cos(pitchR)+0.30*Math.sin(pitchR);
  const waterYFoil=waveHeight(foilX,foilZ,t);
  const submersion=submersionFactor(waterYFoil-foilY);
  S.submersion=submersion;
  const waterYBoard=waveHeight(S.pos.x,S.pos.z,t);
  S.clearance=S.pos.y-waterYBoard;

  waveVelocity(foilX,foilZ,t,Math.min(0,foilY-waterYFoil),_wvel);
  _rel.copy(S.vel).sub(_wvel);
  const relSpeed=Math.max(0.001,_rel.length());
  const fwdSpeed=_rel.x*_fwd.x+_rel.z*_fwd.z;
  const flowAngle=Math.atan2(_rel.y,Math.max(0.4,fwdSpeed))/DEG;
  const alpha=S.pitch-flowAngle+1.5;
  S.alpha=alpha;
  /* lift curve with stall break */
  let cl;
  if(alpha<=14)cl=Math.min(f.clMax,0.068*(alpha+2.2));
  else cl=Math.max(0.22,f.clMax-(alpha-14)*0.055);
  cl=Math.max(-0.55,cl);
  let cd=f.cd0+(cl*cl)/(Math.PI*f.ar*0.82);
  if(alpha>14)cd+=(alpha-14)*0.012;
  const bankFrac=clamp(Math.abs(S.roll)/f.maxRoll,0,1.25);
  cd+=bankFrac*bankFrac*0.011; /* hard carves bleed speed — release to get it back */
  if(submersion>0&&submersion<1)cd+=0.02*(1-submersion); /* ventilation drag */
  const q=0.5*RHO*relSpeed*relSpeed;
  const lift=capLift(q*f.area*cl*submersion*(1+pumpLiftBoost));
  S.liftRatio=lift/WEIGHT;
  const drag=q*f.area*cd*submersion;

  _acc.set(0,-G,0);
  /* lift perpendicular to relative flow, tilted by bank */
  _span.copy(_right).multiplyScalar(Math.cos(rollR));
  _span.y-=Math.sin(rollR);
  _liftDir.crossVectors(_span,_rel).normalize();
  if(_liftDir.y<0&&Math.abs(S.roll)<80)_liftDir.negate();
  _acc.addScaledVector(_liftDir,lift/MASS);
  /* foil + mast + air drag opposing motion */
  const mastDrag=f.mastDrag*relSpeed*relSpeed*submersion;
  const airDrag=0.30*speedH*speedH;
  _acc.addScaledVector(_rel,-(drag+mastDrag)/(MASS*relSpeed));
  if(speedH>0.1){
    _acc.x-=S.vel.x/speedH*airDrag/MASS;
    _acc.z-=S.vel.z/speedH*airDrag/MASS;
  }
  /* pump thrust along heading */
  if(pumpThrust>0){
    const eff=pumpThrust*(0.3+0.7*submersion)/MASS;
    _acc.x+=_fwd.x*eff; _acc.z+=_fwd.z*eff; _acc.y+=eff*0.03; /* mostly forward: vertical pump thrust breached the foil */
  }
  /* wave-face pressure gradient: the moving swell pushes the foil
     downhill on a face — this is what makes catching a wave work.
     On top of the slope push, the face carries you: while you're on a
     front face travelling with the swell and the wave is catching you
     (along-swell speed below phase speed), the moving water mass drives
     you up toward matching its speed, then lets go — so the pocket is
     stable instead of the crest rolling over you. */
  let slopeAlongRide=0, onWaveRaw=0;
  S.vSwell=S.vel.x*SET.dx+S.vel.z*SET.dz;
  if(submersion>0.05){
    waveSlope(foilX,foilZ,t,_slope);
    slopeAlongRide=_slope.x*_fwd.x+_slope.z*_fwd.z;
    const wavePush=(slopeAlongRide<0?1.30:0.50)*submersion;
    _acc.x+=-G*_slope.x*wavePush;
    _acc.z+=-G*_slope.z*wavePush;
    const slopeSwell=_slope.x*SET.dx+_slope.z*SET.dz;
    const swellDotNow=_fwd.x*SET.dx+_fwd.z*SET.dz;
    S.faceSlope=-slopeSwell;
    if(slopeSwell<-0.025&&swellDotNow>0.15){
      const faceF=clamp((-slopeSwell-0.025)/0.085,0,1)
               *clamp((swellDotNow-0.15)/0.5,0,1);
      /* on-the-face factor: drives camera, HUD tag, spray and audio so
         being in the pocket is unmistakable, not just faster */
      onWaveRaw=faceF*clamp(speedH/(f.stallSpeed*1.25),0,1)*submersion;
      const carry=Math.min(0.85,Math.max(0,WAVES[0].c-S.vSwell)*0.65*faceF)*submersion;
      _acc.x+=SET.dx*carry;
      _acc.z+=SET.dz*carry;
    }
  }
  S.onWave+=(onWaveRaw-S.onWave)*Math.min(1,dt*(onWaveRaw>S.onWave?3.2:1.8));
  S.slopeAlong=slopeAlongRide;
  S.swellDot=_fwd.x*SET.dx+_fwd.z*SET.dz;
  S.env=setEnvelope(S.pos.x,S.pos.z,t);
  S.bomb=bombPulse(S.pos.x,S.pos.z,t);
  breakFactor(S.pos.x,S.pos.z,_brk);
  S.shoalAmp=_brk.amp; S.peakZone=_brk.peakZone;
  S.inBreak=_brk.zone>0.45&&_brk.peak>0.5;
  /* call the reef and the big ones, sparingly */
  S.breakMsgCooldown=Math.max(0,S.breakMsgCooldown-dt);
  S.bigWaveCooldown=Math.max(0,S.bigWaveCooldown-dt);
  if(S.inBreak&&S.breakMsgCooldown<=0&&S.runTime>2&&S.stallLevel<2){
    showFeedback(S.bomb>0.5?'Reef peak + big set — biggest waves here!':
      (S.env>0.92?'Reef peak + set — biggest waves here!':'Reef peak — waves stand up steep here'),'#6ee7b7');
    S.breakMsgCooldown=26;
  }
  const nowOnWave=S.onWave>0.62;
  if(nowOnWave&&!S.wasOnWave&&S.bigWaveCooldown<=0&&S.shoalAmp>1.22&&(S.env>0.92||S.bomb>0.5)){
    showFeedback('Big set wave — carve it!','#6ee7b7');
    tone(659,0.16,0.08,'sine'); tone(988,0.2,0.07,'sine',0.09);
    S.bigWaveCooldown=20;
  }
  S.wasOnWave=nowOnWave;
  /* bomb set arrival: bigger waves everywhere, not just on the reef */
  S.bombMsgCooldown=Math.max(0,S.bombMsgCooldown-dt);
  const nowBomb=S.bomb>0.55;
  if(nowBomb&&!S.wasBomb&&S.bombMsgCooldown<=0&&S.runTime>3&&S.stallLevel<2){
    showFeedback('Big set rolling through — everywhere!','#7dd3fc');
    tone(587,0.16,0.07,'sine'); tone(880,0.2,0.07,'sine',0.09);
    S.bombMsgCooldown=45;
  }
  S.wasBomb=nowBomb;
  /* ---- areas: scoring multiplier, discovery, gates, downwind ----
     Weights come from breakFactor (same field the shader draws). */
  S.areaW={storm:_brk.storm,sunset:_brk.sunset,harbour:_brk.harbour,lake:_brk.lake,paradise:_brk.paradise};
  const diff=currentDifficulty(); /* local water pressure now current */
  S.score.areaMult=areaScoreMult(S.pos.x,S.pos.z);
  S.areaMsgCooldown=Math.max(0,S.areaMsgCooldown-dt);
  const dom=dominantArea(S.pos.x,S.pos.z);
  const domId=dom&&dom.weight>0.5?dom.area.id:null;
  if(domId&&domId!==S.currentAreaId&&S.runTime>2&&S.areaMsgCooldown<=0){
    /* actual continuous multiplier here, not the area maximum */
    showFeedback(dom!.area.icon+' '+dom!.area.name+' — points ×'+
      S.score.areaMult.toFixed(2).replace(/0$/,''),'#fde68a');
    S.areaMsgCooldown=20;
  }
  S.currentAreaId=domId;
  for(const area of DISCOVERABLE_AREAS){
    if(!progress.areas.includes(area.id)&&isAreaDiscoveredAt(area,S.pos.x,S.pos.z)){
      const reward=discoverArea(area.id);
      if(reward>0){ /* 0 = another tab discovered it first */
        /* discovery legs: near-full early, a partial refill late —
           recompute first so the new discovery counts in pressure */
        S.stamina=Math.max(S.stamina,
          f.staminaMax*currentDifficulty().discoveryRefill);
        showFeedback(area.icon+' '+area.name+' discovered! +'+reward+
          ' pts · start unlocked','#ffd23f');
        tone(659,0.2,0.09,'sine');tone(880,0.22,0.09,'sine',0.12);tone(1319,0.3,0.08,'sine',0.24);
        S.discoveredThisRun=(S.discoveredThisRun||[]).concat(area.name);
      }
    }
  }
  /* lake pump course gates, in order */
  if(_brk.lake>0.3&&speedH>2&&!S.score.powered){
    const gate=LAKE_GATES[S.gateIdx%LAKE_GATES.length];
    if(Math.hypot(S.pos.x-gate.x,S.pos.z-gate.z)<GATE_RADIUS){
      S.gateIdx++;S.score.gates++;
      awardStyle(S.score,POINTS.gate);
      const n=((S.gateIdx-1)%LAKE_GATES.length)+1;
      showFeedback('Gate '+n+'/'+LAKE_GATES.length+'! +points'+
        (n===LAKE_GATES.length?' · course complete — go again!':''),'#a3e635');
      tone(880,0.14,0.07,'sine');tone(1175,0.16,0.06,'sine',0.08);
      S.stamina=Math.min(f.staminaMax,S.stamina+7*diff.staminaReward);
    }
  }
  /* harbour downwind: distance made good with the wind pays out */
  if(_brk.harbour>0.4&&!S.score.powered){
    const along=S.vel.x*HARBOUR_WIND.dx+S.vel.z*HARBOUR_WIND.dz;
    if(along>0)S.downwindAcc+=along*dt*_brk.harbour;
    if(S.downwindAcc>=250){
      S.downwindAcc-=250;S.score.downwindBonuses++;
      awardStyle(S.score,POINTS.downwind);
      showFeedback('250 m downwind! +points','#7dd3fc');
      tone(784,0.14,0.06,'sine');
    }
  }
  /* board water contact: buoyancy spring + planing + spray drag */
  const touching=S.clearance<0.06;
  if(touching){
    const pen=0.06-S.clearance;
    waveSlope(S.pos.x,S.pos.z,t,_slope);
    const buoy=pen*9500+Math.max(0,-S.vel.y)*850;
    const planing=speedH*speedH*5.5*Math.max(0,Math.sin((S.pitch+5)*DEG));
    const nLen=Math.hypot(_slope.x,1,_slope.z);
    _acc.x+=(-_slope.x/nLen)*(buoy+planing)/MASS;
    _acc.y+=(1/nLen)*(buoy+planing)/MASS;
    _acc.z+=(-_slope.z/nLen)*(buoy+planing)/MASS;
    const contactDrag=(150+pen*3600)/MASS;
    _acc.x-=S.vel.x*contactDrag*0.018;
    _acc.z-=S.vel.z*contactDrag*0.018;
    S.touchTime+=dt;
    if(speedH>3&&Math.random()<0.75)
      emitSpray(S.pos.x,waterYBoard+0.15,S.pos.z,
        -S.vel.x*0.35,1.6+speedH*0.14,-S.vel.z*0.35,3,0.7,0.55);
    if(S.vel.y<-2.2)S.shake=Math.min(0.5,S.shake+0.22);
  }else{
    S.touchTime=Math.max(0,S.touchTime-dt*2);
  }
  /* carve spray off the foil */
  if(Math.abs(S.roll)>15&&speedH>5&&submersion>0.45&&Math.random()<0.95){
    const side=S.roll>0?-1:1; /* spray flies off the outside of the carve */
    const sprayN=1+Math.round(bankFrac*bankFrac*4);
    emitSpray(foilX,waterYFoil+0.12,foilZ,
      -S.vel.x*0.25+_right.x*side*(2.0+bankFrac*2.6),1.6+Math.abs(S.roll)*0.075,
      -S.vel.z*0.25+_right.z*side*(2.0+bankFrac*2.6),sprayN,0.4+bankFrac*0.35,0.6);
  }
  /* speed spray: density, throw and life all grow with speed, so pace is
     visible in every camera without reading the HUD. Side sheets off the
     mast are what you see streaking past in Eyes. */
  if(speedH>6.5&&submersion>0.45){
    const spK=clamp((speedH-6.5)/6.5,0,1);
    if(Math.random()<dt*(14+speedH*5)){
      emitSpray(foilX,waterYFoil+0.1,foilZ,
        -S.vel.x*(0.35+spK*0.45),1.1+spK*1.7,-S.vel.z*(0.35+spK*0.45),
        2+Math.round(spK*4),0.3+spK*0.3,0.45+spK*0.55);
      const sheetSide=Math.random()<0.5?-1:1;
      emitSpray(foilX+_right.x*sheetSide*0.25,waterYFoil+0.16,foilZ+_right.z*sheetSide*0.25,
        -S.vel.x*0.3+_right.x*sheetSide*(1.2+spK*2.4),0.9+spK*1.2,
        -S.vel.z*0.3+_right.z*sheetSide*(1.2+spK*2.4),
        1+Math.round(spK*3),0.22,0.4+spK*0.4);
    }
  }
  /* rooster tail on a steep face: spray off the foil even running straight,
     scaled by how steep the face is — speed you can see */
  if(S.onWave>0.45&&speedH>6&&submersion>0.45&&Math.random()<0.9){
    const tailN=1+Math.round(S.onWave*clamp(S.faceSlope/0.16,0,1.4)*3);
    emitSpray(foilX,waterYFoil+0.14,foilZ,
      -S.vel.x*0.32,1.5+speedH*0.13+S.faceSlope*4,-S.vel.z*0.32,tailN,0.35,0.55);
  }
  /* wind push: harbour breeze and storm gusts shove the rider downwind
     (the same wind field the parawing will read later). Force fades as
     rider speed approaches wind speed, and brakes a headwind ride. */
  if(_brk.harbour>0.03){
    const along=S.vel.x*HARBOUR_WIND.dx+S.vel.z*HARBOUR_WIND.dz;
    const push=_brk.harbour*clamp(HARBOUR_WIND.speed-along,-3,HARBOUR_WIND.speed)*0.085;
    _acc.x+=HARBOUR_WIND.dx*push;_acc.z+=HARBOUR_WIND.dz*push;
  }
  if(_brk.storm>0.03){
    const gust=0.65+0.35*Math.sin(t*0.9)+0.25*Math.sin(t*2.7+1.3);
    const along=S.vel.x*STORM_WIND.dx+S.vel.z*STORM_WIND.dz;
    const push=_brk.storm*clamp(STORM_WIND.speed*gust-along,-4,STORM_WIND.speed)*0.07;
    _acc.x+=STORM_WIND.dx*push;_acc.z+=STORM_WIND.dz*push;
    _acc.x+=Math.sin(t*1.7)*0.26*_brk.storm; /* lateral gust shove */
  }
  /* ---- gear drive: wind field, one-shot boost + wing timers ---- */
  S.gearMsgCooldown=Math.max(0,S.gearMsgCooldown-dt);
  windAt(S.areaW,S.wind);
  S.windRel=_fwd.x*S.wind.dx+_fwd.z*S.wind.dz;
  /* wing clock: ~10 s up, then gone for the run (collapse animates
     via wingK; drive and the powered flag follow it down) */
  if(S.wingUp){
    S.wingTimeLeft-=dt;
    if(S.wingTimeLeft<=0){
      S.wingUp=false; S.wingTimeLeft=0;
      showFeedback('Parawing gone — back to foiling 🪂','#a3e635');
      tone(880,0.12,0.06,'sine');tone(587,0.14,0.06,'sine',0.07);
    }
  }
  S.wingK=clamp(S.wingK+(S.wingUp?dt/0.8:-dt/0.55),0,1);
  if(S.wingK>0.5)S.score.parawingTime+=dt;
  const motorLv=progress.upgrades.motor, wingLv=progress.upgrades.parawing;
  /* boost clock burns whether or not the foil is submerged — firing
     it airborne wastes the one shot, that's the timing call */
  if(S.motorBoostT>0)S.motorBoostT=Math.max(0,S.motorBoostT-dt);
  S.motorOn=!!(S.motorBoostT>0&&motorLv>0&&submersion>0.2);
  if(S.motorOn){
    const thrust=motorThrust(motorLv,speedH);
    _acc.x+=_fwd.x*thrust; _acc.z+=_fwd.z*thrust;
    if(Math.random()<0.6)
      emitSpray(S.pos.x-_fwd.x*0.8,waterYBoard+0.1,S.pos.z-_fwd.z*0.8,
        -S.vel.x*0.4,1.2,-S.vel.z*0.4,2,0.35,0.5);
  }
  if(S.wingK>0&&wingLv>0){
    const drive=parawingDrive(wingLv,S.wind,S.vel.x,S.vel.z,_fwd.x,_fwd.z,S.wingK);
    _acc.x+=_fwd.x*drive; _acc.z+=_fwd.z*drive;
    /* wing lift unweights the foil a little downwind */
    _acc.y+=0.38*S.wingK*clamp(S.wind.speed/9,0,1)*clamp(S.windRel+0.4,0,1);
    const upDrag=parawingUpwindDrag(wingLv,S.wind,_fwd.x,_fwd.z,S.wingK);
    if(upDrag>0&&speedH>0.1){
      _acc.x-=S.vel.x/speedH*upDrag*speedH*speedH;
      _acc.z-=S.vel.z/speedH*upDrag*speedH*speedH;
    }
  }
  S.score.powered=isGearPowered(S.motorBoostT,S.wingUp,S.wingK);
  /* gear just ended: tiers the powered speed already meets are
     primed away, or coasting out of a boost/wing at 24 kn paid
     every milestone the gear earned on the first unpowered step */
  if(S.wasPowered&&!S.score.powered)
    primeSpeedTiers(S.score,Math.hypot(S.vel.x,S.vel.z)*1.944);
  S.wasPowered=S.score.powered;
  /* integrate */
  S.vel.addScaledVector(_acc,dt);
  /* lateral grip: foil resists sideways slip */
  const latV=S.vel.x*_right.x+S.vel.z*_right.z;
  const grip=Math.min(1,dt*(1.1+ (f.maxRoll-33)*0.045))*submersion;
  S.vel.x-=_right.x*latV*grip; S.vel.z-=_right.z*latV*grip;
  S.pos.addScaledVector(S.vel,dt);

  /* heading: banked lift turns velocity; heading follows + direct yaw */
  speedH=Math.hypot(S.vel.x,S.vel.z);
  S.speed=speedH;
  if(speedH>1.4){
    const velHeading=Math.atan2(S.vel.x,S.vel.z);
    S.heading=lerpAngle(S.heading,velHeading,Math.min(1,dt*2.6));
  }
  /* front-foot yaw: rotate velocity+heading; lean lift adds carve.
     Only while foil engaged, scaled by submersion. */
  const yawStep=turn.yawRateRad*dt*clamp(submersion,0,1);
  if(yawStep!==0&&speedH>1.4){
    const yv=yawVelocity(S.vel.x,S.vel.z,yawStep);
    S.vel.x=yv.x;S.vel.z=yv.z;S.heading+=yawStep;
  }

  /* stats */
  if(S.clearance>0.12&&submersion>0.35)S.foilTime+=dt;
  S.distance+=speedH*dt;
  S.topSpeed=Math.max(S.topSpeed,speedH);
  if(S.clearance>0.35&&submersion<0.15)S.airTime+=dt; else S.airTime=0;
  /* scoring: steady time/distance, style detectors, speed milestones */
  accrue(S.score,dt,speedH,S.clearance>0.12&&submersion>0.35,
    poweredFactor(S.score.powered));
  const styleEvents=detectStyle(S.score,{dt:dt,roll:S.roll,onWave:S.onWave,
    heading:S.heading,clearance:S.clearance,submersion:submersion});
  for(const ev of styleEvents){
    if(ev==='pocketCarve')showFeedback('Pocket carve! +points','#6ee7b7');
    else if(ev==='bigTurn')showFeedback('Big turn! +points','#7dd3fc');
    else showFeedback('Air — landed it! +points','#f0abfc');
    tone(ev==='jump'?1047:784,0.14,0.06,'sine');
  }
  const tierPts=checkSpeedTier(S.score,speedH*1.944);
  if(tierPts>0)showFeedback('Top speed bonus +'+tierPts,'#ffd23f');

  /* stamina: regen when gliding, faster surfing down a face */
  const sincePump=t-S.lastPumpAt;
  if(sincePump>0.9){
    let regen=6.0;
    if(slopeAlongRide<-0.045&&speedH>f.stallSpeed)regen=13; /* free energy from wave */
    S.stamina=Math.min(f.staminaMax,S.stamina+regen*f.staminaRegen*diff.staminaRegen*dt);
  }
  /* wave linking: climb the back of one wave travelling with the swell,
     then drop onto the next face without pumping — legs back as reward */
  S.linkCooldown=Math.max(0,S.linkCooldown-dt);
  if(slopeAlongRide>0.035&&speedH>f.stallSpeed*0.95&&S.swellDot>0.35)S.linkArmed=true;
  if(S.linkArmed&&slopeAlongRide<-0.055&&speedH>f.stallSpeed&&sincePump>0.7
     &&S.linkCooldown<=0&&S.swellDot>0.35&&S.clearance>0.15&&!S.score.powered){
    S.linkCount++; S.score.links++; awardStyle(S.score,POINTS.link); S.linkArmed=false; S.linkCooldown=4;
    S.stamina=Math.min(f.staminaMax,S.stamina+9*diff.staminaReward);
    showFeedback('Linked the next wave! +legs','#a3e635');
    tone(880,0.15,0.07,'sine'); tone(1175,0.18,0.06,'sine',0.08);
  }
  if(slopeAlongRide<-0.09)S.linkArmed=false;
  /* set / lull arrivals: call them so the rider can plan the route */
  S.setMsgCooldown=Math.max(0,S.setMsgCooldown-dt);
  const envState=S.env>0.92?'set':(S.env<0.68?'lull':'mid');
  if(envState!==S.setState){
    if(S.runTime>3&&S.setMsgCooldown<=0&&S.stallLevel<2){
      if(envState==='set'){showFeedback('Set arriving — turn and catch it!','#7dd3fc');S.setMsgCooldown=18;}
      else if(envState==='lull'){showFeedback('Lull — smaller ones, pump out to meet the next set','#fde68a');S.setMsgCooldown=18;}
    }
    S.setState=envState;
  }
  /* stall warning state */
  const ratio=speedH/f.stallSpeed;
  const prevStall=S.stallLevel;
  S.stallLevel=0;
  if(S.runTime>1.2&&S.airTime<0.35){
    /* alpha alone only warns near stall speed: dropping down a steep reef
       face at 18 kn spikes angle of attack while lift is plentiful, and
       "stall — pump" there is a false alarm */
    if(ratio<1.10||(alpha>16&&ratio<1.7))S.stallLevel=2;
    else if(ratio<1.45||(alpha>13.5&&ratio<1.7))S.stallLevel=1;
  }
  if(S.stallLevel===2&&prevStall<2&&!REDUCED)S.shake=Math.min(0.4,S.shake+0.18);
  if(prevStall===2&&S.stallLevel===0&&ratio>1.5&&S.savedTimer<=0&&!S.score.powered){
    S.score.stallSaves++; awardStyle(S.score,POINTS.stallSave,undefined,{refreshCombo:false}); showFeedback('Saved it! +points','#a3e635'); tone(784,0.16,0.08,'sine'); S.savedTimer=6;
  }
  S.savedTimer=Math.max(0,S.savedTimer-dt);
  S.pumpFlash=Math.max(0,S.pumpFlash-dt);
  /* ---- island discovery: approach reveals name, pays reward, unlocks
     the next upgrade tier and sets the dock checkpoint ---- */
  for(const isl of ISLANDS){
    if(!progress.discovered.includes(isl.id)&&isDiscoveredAt(isl,S.pos.x,S.pos.z)){
      const hadCheckpoint=!!progress.checkpoint;
      const reward=discoverIsland(isl.id);
      if(reward>0){ /* 0 = another tab discovered it first */
        S.stamina=Math.max(S.stamina,
          f.staminaMax*currentDifficulty().discoveryRefill);
        /* second-to-last island: the swell turns. Auto-reverse only
           when the final island is up-swell (normal route: Storm);
           either way the menu toggle unlocks from here. The turn
           rotates over ~6 s, phase-continuous at the rider. */
        let swellMsg='';
        if(swellFlipUnlocked(progress.discovered.length)
           &&progress.discovered.length===ISLANDS.length-1){
          if(shouldAutoReverseSwell(progress.discovered)&&!progress.swellReversed){
            setSwellReversed(true);
            setSwellTarget(true,S.pos.x,S.pos.z);
            const last=remainingIsland(progress.discovered);
            swellMsg=' · 🌊 THE SWELL IS REVERSING — '+(last?last.name:'the final island')+' is down-swell now!';
          }else{
            swellMsg=' · 🌊 Swell direction unlocked — toggle it in the menu';
          }
        }
        /* first discovery sets the dock checkpoint (menu-selectable);
           later ones never hijack the chosen checkpoint/start */
        showFeedback((isl.paradise?'🌈 ':isl.storm?'⛈ ':'🏝 ')+isl.name+' discovered! +'+reward+
          ' pts · tier '+maxUpgradeTier(progress.discovered.length)+' unlocked'+
          (hadCheckpoint?'':' · dock checkpoint in menu')+swellMsg,'#ffd23f');
        tone(659,0.2,0.09,'sine');tone(880,0.22,0.09,'sine',0.12);tone(1319,0.3,0.08,'sine',0.24);haptic([25,45,25]);
        if(swellMsg){tone(523,0.3,0.09,'sine',0.36);tone(392,0.4,0.09,'sine',0.55);}
        S.discoveredThisRun=(S.discoveredThisRun||[]).concat(isl.name);
      }
    }
  }
  /* ---- crash checks ---- */
  const noseY=S.pos.y+Math.sin(pitchR)*0.95;
  const noseX=S.pos.x+_fwd.x*0.95,noseZ=S.pos.z+_fwd.z*0.95;
  if(touching&&S.pitch<-5&&noseY<waveHeight(noseX,noseZ,t)-0.16)
    return crash('Pearled it','The nose dug in and stopped you dead. Ease off the front foot as you drop in.');
  if(touching&&railCatch(S.roll,f.maxRoll,S.vel.y))
    return crash('Caught a rail','Banked hard at touchdown and the board tripped over its rail. Level off before you land.');
  if(touching&&S.vel.y<-5.4)
    return crash('Slammed down','You breached, fell out of the sky and landed flat. Keep the foil deeper in the water.');
  if(S.runTime>2&&S.touchTime>((t-S.lastPumpAt)<1.1?diff.stallGracePumped:diff.stallGrace)&&speedH<f.stallSpeed*0.92){
    return crash('Stalled off foil','Speed dropped below the '+f.name+' foil\'s stall speed ('+(f.stallSpeed*1.944).toFixed(1)+' kn) and the lift gave up. Pump earlier, catch a steeper face — or spend your parawing save / motor boost before it\'s too late.');
  }
  const islH=terrainHeight(S.pos.x,S.pos.z);
  if(islH>S.pos.y-0.15){
    const near=ISLANDS.find(function(i){return Math.hypot(S.pos.x-i.x,S.pos.z-i.z)<i.r*1.3;});
    return crash(near?'Beached on '+near.name:'Beached on the island',
      'You foiled straight into '+(near?near.name:'the island')+
      '. Carve earlier — the dock is on the home-facing shore.');
  }
  /* shallows warning before the beach does it for you */
  S.shallowCooldown=Math.max(0,(S.shallowCooldown||0)-dt);
  if(islH>-0.6&&S.shallowCooldown<=0&&S.runTime>2){
    showFeedback('Shallows — land close ahead','#fde68a');S.shallowCooldown=8;
  }
  if(Math.abs(S.pos.x-DOCK.x)<2.4&&S.pos.z>DOCK.z0-1&&S.pos.z<DOCK.z1+4.2&&S.pos.y<DOCK.deckY+0.25)
    return crash('Into the dock','The dock wins that one. Give it a wider berth on the way back in.');
  if(S.pos.y<-1.6)
    return crash('Swallowed by a wave','A crest closed over the board. More speed before the section, or turn off earlier.');
  /* no soft boundary any more: islands ring the ocean out to ~1.9 km,
     and the compass hint points at the nearest undiscovered one */
}

export function crash(title,reason){
  if(S.mode!=='riding')return;
  S.mode='crashed'; S.crashTimer=0; S.crashShown=false;
  S.motorBoostT=0; S.motorOn=false; S.wingUp=false; S.wingTimeLeft=0;
  S.crashTitle=title; S.crashReason=reason;
  S.shake=REDUCED?0:0.55;
  const wy=waveHeight(S.pos.x,S.pos.z,S.simTime);
  emitSpray(S.pos.x,wy+0.3,S.pos.z,-S.vel.x*0.2,3.2,-S.vel.z*0.2,90,1.4,0.95);
  noiseBurst(0.7,1400,180,0.5,'lowpass');haptic(70);
  tone(160,0.35,0.12,'triangle');
  document.getElementById('crashTitle').textContent=title;
  document.getElementById('crashReason').textContent=reason;
  document.getElementById('cTime').textContent=fmtTime(S.foilTime);
  document.getElementById('cDist').textContent=fmtDist(S.distance);
  document.getElementById('cTop').textContent=(S.topSpeed*1.944).toFixed(1)+' kn';
  const isBest=recordBest(S.foilTime,S.distance); syncBestLine();
  const bank=bankRun(S.score,{foilTime:S.foilTime,distance:S.distance,topSpeed:S.topSpeed});
  if(bank)S.lastBank=bank;
  const rec=finishRecording({score:S.score.score,foilTime:S.foilTime,
    distance:S.distance,topSpeed:S.topSpeed,foil:foil().name,
    links:S.score.links,pocketCarves:S.score.pocketCarves,
    bigTurns:S.score.bigTurns,jumps:S.score.jumps});
  if(rec)S.lastRecord=rec;
  renderRunSummary();
  const bestEl=document.getElementById('crashBest');
  bestEl.textContent=isBest?'★ New best run!':'';
  bestEl.classList.toggle('hidden',!isBest);
}

export function stepCrashed(dt){
  S.crashTimer+=dt;
  S.wingK=Math.max(0,S.wingK-dt/0.55); /* wing collapses into the water */
  S.vel.y-=G*dt;
  S.vel.x*=Math.max(0,1-dt*2.2); S.vel.z*=Math.max(0,1-dt*2.2);
  S.pos.addScaledVector(S.vel,dt);
  const wy=waveHeight(S.pos.x,S.pos.z,S.simTime);
  if(S.pos.y<wy+0.12){S.pos.y=wy+0.12;S.vel.y=Math.max(0,S.vel.y);}
  S.pitch+=(4-S.pitch)*Math.min(1,dt*3);
  S.roll+=(38-S.roll)*Math.min(1,dt*2.4);
  if(S.crashTimer>0.95&&!S.crashShown){
    S.crashShown=true;
    document.getElementById('crashOverlay').classList.remove('hidden');
    document.getElementById('controls').classList.add('hidden');
  }
}