import { audio, haptic, tone, updateMusic } from './audio';
import { controlMode, input, pitchInput, rollInput, setControlMode } from './input';
import { DEG, _slope, crash, deployParawing, doPump, fireMotorBoost, pumpPhase, stepCrashed, stepRiding } from './physics';
import { speedK, updateCamera } from './render/camera';
import { FAR_SNAP, OCEAN_SNAP, farOcean, farOceanMat, ocean, oceanUniforms, syncOceanSwell } from './render/ocean';
import { blobShadow, boardGroup, buildFoilVisual, foilGroup, currentSuitIdx, headGroup, lastPose, poseRider, riderGroup, setRiderEyesMode, updateGearVisual, wingGroup } from './render/rider';
import { pumpArmSwing } from './pose';
import { MAX_PR, camera, curPR, renderer, scene, setCurPR, sky, sun } from './render/scene';
import { buoys, clouds, flagGroup, setReefBuoySide, updateAreaVisibility, updateGateHighlight, updateParadise,
  updateIslandVisibility, windFlags } from './render/scenery';
import { updateWeather, weatherW } from './render/weather';
import { PROGRESS_KEY, areaUnlocked, progress, syncProgressFromStorage } from './progress';
import { PREFS_KEY, prefs, syncPrefsFromStorage, type GraphicsMode } from './prefs';
import { streaks, updateSpray, updateStreaks } from './render/spray';
import { bankOnPageHide, placePreview, startRun, toMenu } from './run-control';
import { REDUCED, S, clamp, foil } from './state';
import { calmCam, cycleCam, setCamMode, setComfort } from './ui/camera-controls';
import { renderProgress, showFeedback, syncBestLine } from './ui/menu';
import { updateHUD } from './ui/hud';
import { WAVES, bombPulse, breakFactor, setEnvelope, setSwellTarget, swellDir, swellSign, updateSwellTransition, waveHeight, waveSlope } from './waves';
import { RECORDS_KEY, ghostPoseAt, recordSample, recorder, records, syncRecordsFromStorage } from './records';
import { ghostGroup, hideGhost, updateGhost } from './render/ghost';
import { renderSettings, setGraphicsApplier } from './ui/settings';
import { spawnFishSchool, spawnShark, updateWildlife } from './wildlife';
import { updateWildlifeVisual, wildlifeVisible } from './render/wildlife';
import { POINTS, awardStyle } from './scoring';

const errBox=document.getElementById('errBox') as HTMLElement;
buildFoilVisual(foil());
/* apply persisted camera/comfort/control choices to the chrome */
setCamMode(S.camMode,false); setComfort(S.comfort); setControlMode(controlMode);
/* WebGL context loss (GPU reset / too many contexts): say so plainly
   instead of freezing on the last frame */
renderer.domElement.addEventListener('webglcontextlost',function(e){
  e.preventDefault();
  errBox.style.display='block';
  errBox.textContent='Graphics context lost — reload the page to keep foiling.';
});
document.getElementById('foilName').textContent=foil().name;
/* persisted swell direction applies from the first frame */
setSwellTarget(progress.swellReversed,0,0,true);
setReefBuoySide(swellSign());
syncOceanSwell();
placePreview();
/* closing/reloading/discarding the tab mid-run banks the run instead
   of losing it; a bfcache restore after that bank lands in the menu */
window.addEventListener('pagehide',function(){bankOnPageHide();});
window.addEventListener('pageshow',function(e){
  if(e.persisted&&S.mode==='riding'&&S.score.banked)toMenu();
});
/* another tab's progress/prefs writes merge in live (delta merge in
   progress.ts/prefs.ts) instead of being overwritten by this tab's
   next whole-object save */
window.addEventListener('storage',function(e){
  if(e.key===PROGRESS_KEY&&syncProgressFromStorage(e.newValue)){
    renderProgress();
    if(progress.swellReversed!==swellDir.reversed)
      setSwellTarget(progress.swellReversed,S.pos.x,S.pos.z);
    if(S.mode==='menu')placePreview();
  }else if(e.key===PREFS_KEY&&syncPrefsFromStorage(e.newValue)){
    syncBestLine(); renderSettings(); applyGraphics(prefs.graphics);
  }else if(e.key===RECORDS_KEY&&syncRecordsFromStorage(e.newValue)){
    renderProgress();
  }
});
poseRider({mode:'menu',crouch:0.25,rollDeg:0,armSwing:0,pumpPhase:-1,air:0,stallLevel:0,crashT:0,t:0});

let lastNow=performance.now(),accumulator=0;
let frameNo=0,buoyUpdates=0,buoyLastFrame=0;
const STEP=1/120;
const quality={ema:16.7,frames:0,lastAt:0,startedAt:0};
/* Graphics setting: High locks full resolution/detail, Battery caps
   both, Auto starts full and steps down only under sustained load. */
function applyGraphics(mode:GraphicsMode){
  const pr=mode==='battery'?1:MAX_PR;
  setCurPR(pr); renderer.setPixelRatio(pr);
  renderer.setSize(window.innerWidth,window.innerHeight);
  oceanUniforms.uDetail.value=mode==='battery'?0.45:1;
  quality.ema=16.7; quality.frames=0; quality.startedAt=performance.now();
}
setGraphicsApplier(applyGraphics);
function updateQuality(now){
  if(!quality.lastAt){quality.lastAt=now;quality.startedAt=now;return;}
  const interval=now-quality.lastAt; quality.lastAt=now;
  if(interval>1000||interval<=0)return; /* tab switch, not load */
  quality.ema=quality.ema*0.95+Math.min(interval,100)*0.05;
  quality.frames++;
  if(now-quality.startedAt<6000||S.mode!=='riding'||quality.frames<180)return;
  quality.frames=0;
  if(prefs.graphics==='auto'&&quality.ema>23&&curPR>1.15){
    setCurPR(Math.max(1.15,curPR-0.3));
    renderer.setPixelRatio(curPR);
    renderer.setSize(window.innerWidth,window.innerHeight);
    oceanUniforms.uDetail.value=curPR<=1.45?0.55:1;
    quality.ema=16.7;
  }
}
function animate(now){
  requestAnimationFrame(animate);
  try{
    updateQuality(now);
    const dt=Math.min(0.05,(now-lastNow)/1000);
    lastNow=now;
    document.body.dataset.mode=S.mode;
    document.body.classList.toggle('paused',S.paused);
    if(S.paused&&audio.ctx&&audio.windGain){
      /* wind loop must not keep blowing under the pause card */
      audio.windGain.gain.setTargetAtTime(0,audio.ctx.currentTime,0.08);
      if(audio.speedGain)audio.speedGain.gain.setTargetAtTime(0,audio.ctx.currentTime,0.08);
    }
    if(!S.paused){
      accumulator+=dt;
      let guard=0;
      while(accumulator>=STEP&&guard<10){
        S.simTime+=STEP;
        updateSwellTransition(STEP,S.pos.x,S.pos.z);
        if(S.mode==='riding')stepRiding(STEP);
        else if(S.mode==='crashed')stepCrashed(STEP);
        accumulator-=STEP; guard++;
      }
      if(guard>=10)accumulator=0;
      if(S.mode==='riding')
        recordSample(S.runTime,S.pos.x,S.pos.y,S.pos.z,S.heading,S.roll,S.pitch,S.score.score);
      updateSpray(dt);
      /* stall warning beep */
      if(S.mode==='riding'&&S.stallLevel===2){
        S.beepTimer-=dt;
        if(S.beepTimer<=0){tone(760,0.10,0.055,'square');S.beepTimer=0.40;}
      }else if(S.mode==='riding'&&S.stallLevel===1){
        S.beepTimer-=dt;
        if(S.beepTimer<=0){tone(520,0.09,0.028,'sine');S.beepTimer=0.85;}
      }
      /* wind audio follows speed */
      if(audio.ctx&&audio.windGain&&!audio.muted){
        const target=(S.mode==='riding'?clamp((S.speed-2.5)/11,0,1)*0.16+S.onWave*0.055:0.015)
          +weatherW.storm*0.13+weatherW.harbour*0.045; /* storm/harbour wind roar */
        audio.windGain.gain.setTargetAtTime(target,audio.ctx.currentTime,0.12);
        const stallDrop=S.stallLevel===2?0.55:(S.stallLevel===1?0.8:1);
        /* water rush rises on the face — you can hear the pocket */
        audio.windFilter.frequency.setTargetAtTime((380+S.speed*65+S.onWave*320)*stallDrop,audio.ctx.currentTime,0.12);
        if(audio.speedOsc){
          const skA=S.mode==='riding'?clamp((S.speed-6)/7,0,1):0;
          audio.speedOsc.frequency.setTargetAtTime(
            (165+S.speed*34+S.onWave*40)*stallDrop,audio.ctx.currentTime,0.10);
          audio.speedGain.gain.setTargetAtTime(skA*0.014,audio.ctx.currentTime,0.12);
        }
      }else if(audio.ctx&&audio.speedGain){
        audio.speedGain.gain.setTargetAtTime(0,audio.ctx.currentTime,0.08);
      }
    }
    const t=S.simTime;
    oceanUniforms.uTime.value=t;
    syncOceanSwell();
    setReefBuoySide(swellSign());
    /* ocean + sky + sun follow the rider */
    ocean.position.set(Math.round(S.pos.x/OCEAN_SNAP)*OCEAN_SNAP,0,Math.round(S.pos.z/OCEAN_SNAP)*OCEAN_SNAP);
    farOcean.position.x=Math.round(S.pos.x/FAR_SNAP)*FAR_SNAP;
    farOcean.position.z=Math.round(S.pos.z/FAR_SNAP)*FAR_SNAP;
    farOceanMat.uniforms.uSkirtCenter.value.set(ocean.position.x,ocean.position.z);
    sky.position.copy(camera.position);
    sun.position.set(S.pos.x-70,95,S.pos.z+45);
    sun.target.position.copy(S.pos);
    /* buoys + flags + clouds. Buoy sampling used to run waveHeight +
       waveSlope (5 waveHeight calls) for every buoy in the world
       every frame, including hidden area groups a kilometre away and
       while paused. Now: paused = frozen (t is frozen, poses already
       correct), distance-culled to 400 m of the rider, and staggered
       half per frame (30 Hz bobbing at 60 fps is indistinguishable). */
    buoyLastFrame=0;
    if(!S.paused){
      frameNo++;
      for(let i=0;i<buoys.length;i++){
        const b=buoys[i];
        const dx=b.x-S.pos.x,dz=b.z-S.pos.z;
        if(dx*dx+dz*dz>400*400)continue;
        if((i+frameNo)%2)continue;
        b.g.position.y=waveHeight(b.x,b.z,t)-0.12;
        waveSlope(b.x,b.z,t,_slope);
        b.g.rotation.x=_slope.z*0.8; b.g.rotation.z=-_slope.x*0.8;
        buoyUpdates++; buoyLastFrame++;
      }
      for(let i=0;i<clouds.length;i++){
        clouds[i].position.x+=dt*1.1;
        if(clouds[i].position.x>760)clouds[i].position.x=-760;
      }
    }
    flagGroup.rotation.y=Math.sin(t*1.9)*0.35-0.5;
    /* wind-flag flutter absolute from sim time around the base yaw:
       frame-rate independent, and static while paused (t frozen).
       The old += sin(t)*0.0016 per frame spun flags under pause. */
    for(let i=0;i<windFlags.length;i++)
      windFlags[i].rotation.y=(windFlags[i].userData.baseYaw||0)
        +Math.sin(t*3.1+i*1.7)*0.08;
    /* menu water previews float on the swell (surf, area drop-ins,
       lake past the dock end): height plus a damped pitch/roll from
       the local slope, so the board neither sinks into a crest nor
       hovers over a trough. Deck previews stand still on planks. */
    if(S.mode==='menu'&&S.previewOnWater){
      S.pos.y=waveHeight(S.pos.x,S.pos.z,t)+0.14;
      waveSlope(S.pos.x,S.pos.z,t,_slope);
      const fx=Math.sin(S.heading),fz=Math.cos(S.heading);
      const slopeAlong=_slope.x*fx+_slope.z*fz;
      const slopeRight=_slope.x*(-fz)+_slope.z*fx;
      S.pitch=Math.atan(slopeAlong)/DEG*0.75;
      S.roll=-Math.atan(slopeRight)/DEG*0.75;
    }
    /* head hidden only for the riding Eyes camera: menu orbit and the
       crash chase view must show the whole rider, not a headless one */
    setRiderEyesMode(S.mode==='riding'&&S.camMode==='eyes');
    /* rider transform + pose */
    riderGroup.position.copy(S.pos);
    riderGroup.rotation.y=S.heading;
    boardGroup.rotation.order='ZXY';
    boardGroup.rotation.x=-S.pitch*DEG;
    /* bank INTO the turn: positive roll = turning right (heading falls,
       lift tilts to the rider's right), and with the nose along +Z the
       rider's right is -X, so positive rotation.z drops the right rail.
       This was negated — the rider leaned out of every carve. */
    boardGroup.rotation.z=S.roll*DEG;
    /* pump dip/drive + stall shudder, read from the board itself */
    let dipY=0,shudder=0;
    const phNow=pumpPhase();
    if(S.mode==='riding'&&phNow>=0&&phNow<1)
      dipY=phNow<0.3?-0.09*Math.sin(phNow/0.3*Math.PI/2):0.07*Math.sin((phNow-0.3)/0.7*Math.PI);
    if(S.mode==='riding'&&S.stallLevel>0&&!REDUCED)
      shudder=Math.sin(t*(S.stallLevel===2?47:31))*(S.stallLevel===2?0.022:0.010);
    /* high-speed board vibration: felt in the tip (Eyes), seen in Chase/Board */
    const skNow=S.mode==='riding'?clamp((S.speed-6)/7,0,1):0;
    const vibAmp=skNow*skNow*(calmCam()?0.004:0.013);
    const boardVib=Math.sin(t*71)*vibAmp+Math.sin(t*47+1.3)*vibAmp*0.6;
    boardGroup.position.y=dipY+shudder+boardVib;
    /* pump bob is cosmetic: counter it on the foil so the visual
       wing stays at physics depth instead of bobbing +7 cm out */
    foilGroup.position.y=-dipY-boardVib;
    boardGroup.position.x=Math.sin(t*59)*vibAmp*0.5;
    boardGroup.rotation.z+=shudder*1.6+boardVib*1.4;
    S.dipY=dipY;
    const phase=pumpPhase();
    let crouch=0.30+clamp(Math.abs(S.roll)/160,0,0.25);
    let armSwing=Math.sin(t*1.6)*0.25;
    if(S.mode==='riding'&&phase>=0){
      crouch=0.22+0.62*Math.sin(Math.PI*Math.min(phase,1));
      /* pumpArmSwing: arms down/back in the dip, up/forward in the
         drive — the old +sin wiring was inverted (see pose.ts) */
      armSwing=pumpArmSwing(phase);
    }else if(S.mode==='riding'){
      const beatFrac=S.pumpCount>0?clamp((t-S.lastPumpAt)/foil().pumpInterval,0,1.2):0.4;
      crouch+=Math.sin(Math.min(beatFrac,1)*Math.PI)*0.14;
      armSwing=pumpArmSwing(Math.min(beatFrac,1))*0.55;
    }else if(S.mode==='menu'){
      crouch=0.22+Math.sin(t*1.8)*0.05;
    }else if(S.mode==='crashed'){
      crouch=0.75;
    }
    S.crouch=crouch;
    /* air pose once the foil is fully out and the board is high */
    const airK=S.mode==='riding'&&S.submersion<0.2
      ?clamp((S.clearance-0.85)/0.45,0,1):0;
    poseRider({mode:S.mode,crouch:crouch,rollDeg:S.roll,armSwing:armSwing,
      pumpPhase:phase,air:airK,stallLevel:S.mode==='riding'?S.stallLevel:0,
      crashT:S.mode==='crashed'?S.crashTimer:0,t:t,reducedMotion:REDUCED});
    /* blob shadow */
    const wy=waveHeight(S.pos.x,S.pos.z,t);
    blobShadow.position.set(S.pos.x,wy+0.07,S.pos.z);
    const hgt=clamp(S.pos.y-wy,0,3);
    blobShadow.material.opacity=0.30-hgt*0.07;
    const bs=1+hgt*0.22; blobShadow.scale.set(bs,1,bs*1.5);
    blobShadow.rotation.y=S.heading;
    updateStreaks(S.paused?0:dt);
    updateGearVisual(t,S.wingK,S.motorOn&&!S.paused,S.paused?0:dt);
    /* water flow detail + stall desaturation: colour drains as lift dies */
    oceanUniforms.uSpeedK.value=S.mode==='riding'?clamp((S.speed-6)/7,0,1):0;
    const desatTarget=S.mode==='riding'?(S.stallLevel===2?0.45:(S.stallLevel===1?0.78:1)):1;
    S.desat+=(desatTarget-S.desat)*Math.min(1,dt*5);
    if(Math.abs(S.desat-(S.desatShown||1))>0.012){
      S.desatShown=S.desat;
      renderer.domElement.style.filter=
        'saturate('+S.desat.toFixed(2)+') contrast('+(0.94+0.06*S.desat).toFixed(2)+')';
    }
    updateIslandVisibility(S.pos.x,S.pos.z,progress.discovered);
    updateAreaVisibility(S.pos.x,S.pos.z,areaUnlocked);
    updateGateHighlight(S.gateIdx%6);
    updateParadise(S.simTime);
    /* wildlife: fish jumps offshore, rare harmless shark */
    if(!S.paused){
      S.fishMsgCooldown=Math.max(0,S.fishMsgCooldown-dt);
      const wEvents=updateWildlife(S.wildlife,dt,{
        x:S.pos.x,z:S.pos.z,heading:S.heading,speed:S.speed,
        riding:S.mode==='riding',
        distHome:Math.hypot(S.pos.x,S.pos.z),
        lake:S.areaW?S.areaW.lake:0,powered:!!S.score.powered});
      for(const ev of wEvents){
        if(ev==='fishJump'&&S.fishMsgCooldown<=0){
          showFeedback('🐟 Fish jumping!','#7dd3fc');S.fishMsgCooldown=40;
        }else if(ev==='sharkStart'){
          showFeedback('🦈 Shark! It\'s circling — harmless, foil close past the fin for a bonus','#fca5a5');
          tone(196,0.5,0.1,'triangle');tone(147,0.7,0.09,'triangle',0.18);haptic([40,60,40]);
        }else if(ev==='sharkNearMiss'){
          S.score.sharkNearMisses++;
          awardStyle(S.score,POINTS.sharkNearMiss);
          showFeedback('🦈 Shark near miss! +points','#ffd23f');
          tone(880,0.16,0.08,'sine');tone(1319,0.2,0.07,'sine',0.09);haptic(25);
        }else if(ev==='sharkEnd'){
          showFeedback('🦈 The shark sinks away…','#a5f3fc');
        }
      }
    }
    updateWildlifeVisual(S.wildlife,S.simTime);
    updateWeather(S.paused?0:dt);
    updateCamera(S.paused?0:dt);
    /* best-run ghost for this start: same run clock, score delta for HUD */
    if(S.mode==='riding'&&S.ghost){
      const pose=ghostPoseAt(S.ghost,S.runTime);
      updateGhost(pose);
      S.ghostScoreDelta=Math.floor(S.score.score-pose.score);
      S.ghostDone=pose.done;
    }else{hideGhost();S.ghostScoreDelta=null;S.ghostDone=false;}
    updateMusic(S.mode,S.speed,S.onWave,weatherW.storm,S.paused);
    updateHUD();
    renderer.render(scene,camera);
  }catch(err){
    errBox.style.display='block';
    errBox.textContent='Error: '+(err&&err.message||err);
  }
}
requestAnimationFrame(animate);

/* debug handle for automated verification */
(window as any).__foil={
  state:function(){
    return {mode:S.mode,paused:S.paused,foil:foil().id,start:S.startType,
      speed:S.speed,speedKn:S.speed*1.944,heading:S.heading,roll:S.roll,pitch:S.pitch,
      alpha:S.alpha,liftRatio:S.liftRatio,clearance:S.clearance,submersion:S.submersion,
      stamina:S.stamina,stallLevel:S.stallLevel,foilTime:S.foilTime,distance:S.distance,
      x:S.pos.x,y:S.pos.y,z:S.pos.z,pumpCount:S.pumpCount,carveLoad:S.carveLoad,
      clearanceVel:S.clearanceVel,fov:camera.fov,
      env:S.env,slopeAlong:S.slopeAlong,swellDot:S.swellDot,linkCount:S.linkCount,score:S.score.score,combo:S.score.combo,
      pocketCarves:S.score.pocketCarves,bigTurns:S.score.bigTurns,jumps:S.score.jumps,
      setState:S.setState,stallSpeed:foil().stallSpeed,carvePeakSpeed:S.carvePeakSpeed,
      phaseSpeed:WAVES[0].c,vSwell:S.vSwell,boardRollDeg:boardGroup.rotation.z/DEG,
      onWave:S.onWave,faceSlope:S.faceSlope,shoalAmp:S.shoalAmp,
      peakZone:S.peakZone,inBreak:S.inBreak,bomb:S.bomb,
      controlMode:controlMode,rollJoy:input.rollJoy,pitchJoy:input.pitchJoy,
      rollInput:rollInput(),pitchInput:pitchInput(),
      camYawOff:S.camYawOff,camPitchOff:S.camPitchOff,
      camMode:S.camMode,comfort:S.comfort,lookYaw:S.lookYaw,lookPitch:S.lookPitch,
      speedK:speedK(),desat:S.desat,streaksVisible:streaks.visible,
      pixelRatio:curPR,waterDetail:oceanUniforms.uDetail.value,frameMs:quality.ema,
      graphics:prefs.graphics,music:prefs.music,musicVol:prefs.musicVol,sfxVol:prefs.sfxVol,
      tutorialActive:!!S.tutorialActive,tutorialDone:prefs.tutorialDone,prompt:document.getElementById('prompt').textContent,
      camX:camera.position.x,camY:camera.position.y,camZ:camera.position.z,
      discovered:progress.discovered.slice(),checkpoint:progress.checkpoint,
      areas:progress.areas.slice(),areaW:{...S.areaW},currentArea:S.currentAreaId,
      areaMult:S.score.areaMult,gateIdx:S.gateIdx,gates:S.score.gates,
      weather:{...weatherW},
      compassId:S.compassId||null,compassDist:S.compassDist||null,
      viewHeading:S.viewHeading,compassArrowDeg:S.compassArrowDeg,
      suitIdx:currentSuitIdx,headVisible:headGroup.visible,
      previewOnWater:!!S.previewOnWater,scoreBanked:!!S.score.banked,
      speedTier:S.score.speedTier,speedPts:S.score.speedPts,
      buoysTotal:buoys.length,buoyUpdates:buoyUpdates,buoyLastFrame:buoyLastFrame,
      flagYaw:windFlags.length?windFlags[0].rotation.y:null,
      cloudX:clouds.length?clouds[0].position.x:null,
      discoveredThisRun:(S.discoveredThisRun||[]).slice(),
      motorUsed:!!S.motorUsed,motorBoostT:S.motorBoostT,motorOn:!!S.motorOn,
      wingUsed:!!S.wingUsed,wingUp:!!S.wingUp,wingK:S.wingK,wingTimeLeft:S.wingTimeLeft,
      wingVisible:wingGroup.visible,
      wind:{...S.wind},windRel:S.windRel,powered:!!S.score.powered,
      motorBoosts:S.score.motorBoosts,parawingDeploys:S.score.parawingDeploys,
      parawingTime:S.score.parawingTime,comboTimer:S.score.comboTimer,
      swellReversed:swellDir.reversed,swellAngle:swellDir.angle,
      ghost:S.ghost?{score:S.ghost.score,samples:S.ghost.samples.length}:null,
      ghostVisible:ghostGroup.visible,ghostX:ghostGroup.position.x,
      ghostZ:ghostGroup.position.z,ghostDelta:S.ghostScoreDelta,ghostDone:!!S.ghostDone,
      leaderboard:records.leaderboard.map(r=>({score:r.score,start:r.start})),
      lastRecord:S.lastRecord,recordedSamples:recorder?recorder.samples.length:0,
      upgrades:{...progress.upgrades},difficulty:S.difficulty?{...S.difficulty}:null,
      wildlife:{fish:S.wildlife.fish.length,shark:!!S.wildlife.shark,
        sharkTimer:S.wildlife.sharkTimer,...wildlifeVisible()},
      sharkNearMisses:S.score.sharkNearMisses};
  },
  start:startRun,pump:doPump,crash:crash,deployParawing:deployParawing,fireMotorBoost:fireMotorBoost,
  pose:function(){return lastPose?JSON.parse(JSON.stringify(lastPose)):null;},
  progress:function(){return JSON.parse(JSON.stringify(progress));},setControlMode:setControlMode,
  /* QA: drop to stall speed touching the water (save/crash path) */
  forceStall:function(){S.vel.set(Math.sin(S.heading)*1.2,-0.5,Math.cos(S.heading)*1.2);
    S.pos.y=waveHeight(S.pos.x,S.pos.z,S.simTime)+0.02;S.touchTime=1;S.runTime=Math.max(S.runTime,3);},
  teleport:function(x,z,heading){S.pos.set(x,waveHeight(x,z,S.simTime)+0.78,z);
    if(heading!=null){S.heading=heading;S.camHeading=heading;}
    S.vel.set(Math.sin(S.heading)*7.4,0,Math.cos(S.heading)*7.4);},
  setCamMode:setCamMode,cycleCam:cycleCam,setComfort:setComfort,
  forceFish:function(){spawnFishSchool(S.wildlife,{x:S.pos.x,z:S.pos.z,
    heading:S.heading,speed:S.speed,riding:true,
    distHome:999,lake:0,powered:false});},
  forceShark:function(){spawnShark(S.wildlife,{x:S.pos.x,z:S.pos.z,
    heading:S.heading,speed:S.speed,riding:true,
    distHome:999,lake:0,powered:false});},
  audio:function(){return audio;}, /* QA: attach analysers to the buses */
  waveHeight:function(x,z){return waveHeight(x,z,S.simTime);},
  setEnvelope:function(x,z){return setEnvelope(x,z,S.simTime);},
  bombPulse:function(x,z){return bombPulse(x,z,S.simTime);},
  breakFactor:function(x,z){const o={};breakFactor(x,z,o);return o;}
};