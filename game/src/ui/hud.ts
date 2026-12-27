import { controlMode, pumpBtn } from '../input';
import { S, clamp, foil } from '../state';
import { calmCam } from './camera-controls';
import { fmtDist, fmtTime } from './menu';
import { comboMultiplier } from '../scoring';
import { nearestUndiscovered } from '../islands';
import { HARBOUR_WIND, dominantArea, nearestUndiscoveredArea } from '../areas';
import { progress } from '../progress';
import { motorBtn, wingBtn } from '../input';
import { prefs, savePrefs } from '../prefs';
import { tutorialStep } from '../tutorial';
import { showFeedback } from './menu';
import { arrowRotationDeg, bearingTo } from '../navigation';
import { MAST_AMBER_HIGH, MAST_GAUGE_MAX, MAST_RED_HIGH } from '../config';

/* ============================== HUD ============================== */
export const el: any = {
  speed:document.getElementById('speed'),time:document.getElementById('timeVal'),
  dist:document.getElementById('distVal'),height:document.getElementById('heightTag'),
  stamina:document.getElementById('staminaFill'),lift:document.getElementById('liftFill'),
  stall:document.getElementById('stall'),vignette:document.getElementById('vignette'),
  prompt:document.getElementById('prompt'),
  beat:document.getElementById('beatRing'),pumpBtn:pumpBtn,
  swell:document.getElementById('swellTag'),
  mastGauge:document.getElementById('mastGauge'),
  mastMarker:document.getElementById('mastMarker'),
  mastVal:document.getElementById('mastVal'),
  speedVignette:document.getElementById('speedVignette'),
  home:document.getElementById('homeTag'),homeArrow:document.getElementById('homeArrow'),
  homeDist:document.getElementById('homeDist'),
  score:document.getElementById('scoreVal'),combo:document.getElementById('comboVal'),
  compass:document.getElementById('compassTag'),compassArrow:document.getElementById('compassArrow'),
  compassText:document.getElementById('compassText'),
  area:document.getElementById('areaTag'),areaText:document.getElementById('areaText')
};
const motorLabel=motorBtn.querySelector('span');
const wingLabel=wingBtn.querySelector('span');
/* stall/prompt are role="status" live regions: only touch their text
   when it changes, or assistive tech gets a mutation every frame */
let lastStallText='',lastPromptText='';
export let lastSwellText='';
export function updateHUD(){
  const kn=S.speed*1.944;
  el.speed.textContent=kn.toFixed(1);
  el.speed.style.color=S.stallLevel===2?'#fca5a5':(S.stallLevel===1?'#fde68a':'#fff');
  el.time.textContent=fmtTime(S.foilTime);
  el.dist.textContent=fmtDist(S.distance);
  const sc=Math.floor(S.score.score);
  el.score.textContent=sc>=100000?Math.floor(sc/1000)+'k':sc.toLocaleString();
  const mult=comboMultiplier(S.score.combo);
  el.combo.textContent=S.score.combo>0?'combo ×'+mult.toFixed(1):'points';
  el.combo.style.color=S.score.combo>=4?'#ffd23f':'';
  el.height.textContent='▲ '+Math.max(0,S.clearance).toFixed(1)+' m';
  /* mast gauge replaces the waterline you cannot see in Board/Eyes */
  const showGauge=S.camMode!=='chase'&&S.mode==='riding'&&!S.paused;
  el.mastGauge.classList.toggle('hidden',!showGauge);
  if(showGauge){
    const clear=Math.max(0,S.clearance);
    el.mastMarker.style.bottom=(clamp(clear/MAST_GAUGE_MAX,0,1)*100)+'%';
    el.mastVal.textContent=clear.toFixed(1)+' m';
    el.mastVal.style.color=(clear>MAST_RED_HIGH||clear<0.14)?'#fca5a5':
      ((clear>MAST_AMBER_HIGH||clear<0.32)?'#fde68a':'#a3e635');
  }
  el.speedVignette.style.opacity=S.mode==='riding'
    ?String(clamp((S.speed-7)/7,0,1)*(calmCam()?0.28:0.55)):0;
  const onFace=S.mode==='riding'&&S.onWave>0.55;
  const bigSet=S.mode==='riding'&&S.bomb>0.55;
  const swellText=onFace?'🌊 On the face':
    (S.mode==='riding'&&S.inBreak?'Reef peak':
    (bigSet?'🌊 Big set':
    (S.env>0.92?'🌊 Set':(S.env<0.68?'Lull':'Swell'))));
  if(swellText!==lastSwellText){
    lastSwellText=swellText; el.swell.textContent=swellText;
    el.swell.style.color=onFace?'#6ee7b7':
      (S.inBreak?'#fda4af':(bigSet?'#38bdf8':
      (S.env>0.92?'#7dd3fc':(S.env<0.68?'#fde68a':'#a5f3fc'))));
  }
  /* home pointer once far out: open ocean has no landmarks, and the
     soft-boundary hint alone leaves riders unsure which way home is.
     Screen-relative arrow (navigation.ts): up = ahead on screen,
     right = right of frame, down = behind the camera. */
  const homeD=Math.hypot(S.pos.x,S.pos.z);
  const showHome=S.mode==='riding'&&homeD>170;
  el.home.classList.toggle('hidden',!showHome);
  if(showHome){
    S.homeArrowDeg=arrowRotationDeg(bearingTo(-S.pos.x,-S.pos.z),S.viewHeading);
    el.homeArrow.style.transform='rotate('+S.homeArrowDeg+'deg)';
    el.homeDist.textContent='🏠 Home · '+fmtDist(homeD);
  }else S.homeArrowDeg=null;
  /* current area tag: name + points multiplier (and harbour wind) */
  const dom=S.mode==='riding'?dominantArea(S.pos.x,S.pos.z):null;
  el.area.classList.toggle('hidden',!dom);
  if(dom){
    /* label the multiplier actually being paid: areaScoreMult is
       continuous in the zone weight, so at the edge of Storm Island
       the rider earns ~×1.4, not the ×2.2 maximum the tag used to
       claim. S.score.areaMult is that continuous value. */
    let txt=dom.area.icon+' '+dom.area.name+' · ×'+
      S.score.areaMult.toFixed(2).replace(/0$/,'');
    if(dom.area.id==='harbour')
      txt+=' · 💨 '+(HARBOUR_WIND.speed*1.944).toFixed(0)+' kn';
    if(dom.area.id==='lake')txt+=' · gate '+((S.gateIdx%6)+1)+'/6';
    el.areaText.textContent=txt;
  }
  /* compass hint: nearest undiscovered island OR area, name hidden
     until found; distance rounded so it guides without a GPS */
  const nearIsl=S.mode==='riding'?nearestUndiscovered(progress.discovered,S.pos.x,S.pos.z):null;
  const nearArea=S.mode==='riding'?nearestUndiscoveredArea(progress.areas,S.pos.x,S.pos.z):null;
  const near=(nearArea&&(!nearIsl||nearArea.dist<nearIsl.dist))
    ?{dist:nearArea.dist,bearing:nearArea.bearing,label:'??? area',id:nearArea.area.id}
    :(nearIsl?{dist:nearIsl.dist,bearing:nearIsl.bearing,
        label:nearIsl.island.paradise?'🌈 Foil Paradise':nearIsl.island.storm?'⛈ Storm Island':'??? land',id:nearIsl.island.id}:null);
  el.compass.classList.toggle('hidden',!near);
  if(near){
    S.compassArrowDeg=arrowRotationDeg(near.bearing,S.viewHeading);
    el.compassArrow.style.transform='rotate('+S.compassArrowDeg+'deg)';
    const dTxt=near.dist>900?(near.dist/1000).toFixed(1)+' km':
      Math.round(near.dist/50)*50+' m';
    el.compassText.textContent='🧭 '+near.label+' · '+dTxt;
    S.compassDist=near.dist;S.compassId=near.id;
  }else{S.compassDist=null;S.compassId=null;S.compassArrowDeg=null;}
  /* gear: one-shot button states + wind readout. Buttons show
     locked (dim) until bought, count down while active, and grey
     out once spent — the one-use ration reads at a glance. */
  const motorLv=progress.upgrades.motor, wingLv=progress.upgrades.parawing;
  /* unowned gear is hidden, not dimmed: two dead buttons were pure
     screen cost for new riders. Upgrades/how-to teach the gear;
     once bought the button appears (and stays, USED, once spent). */
  motorBtn.classList.toggle('hidden',motorLv<=0);
  wingBtn.classList.toggle('hidden',wingLv<=0);
  motorBtn.classList.toggle('locked',motorLv<=0);
  motorBtn.classList.toggle('on',S.motorBoostT>0);
  motorBtn.classList.toggle('spent',motorLv>0&&S.motorUsed&&S.motorBoostT<=0);
  motorBtn.setAttribute('aria-pressed',S.motorBoostT>0?'true':'false');
  if(motorLabel)motorLabel.textContent=S.motorBoostT>0?S.motorBoostT.toFixed(1)+'s':
    (motorLv>0&&S.motorUsed?'USED':'MOTOR');
  wingBtn.classList.toggle('locked',wingLv<=0);
  wingBtn.classList.toggle('on',!!S.wingUp);
  wingBtn.classList.toggle('spent',wingLv>0&&S.wingUsed&&!S.wingUp);
  wingBtn.setAttribute('aria-pressed',S.wingUp?'true':'false');
  if(wingLabel)wingLabel.textContent=S.wingUp?Math.ceil(S.wingTimeLeft)+'s':
    (wingLv>0&&S.wingUsed?'USED':'WING');
  /* wind/gear-ready and ghost-delta lines removed from gameplay
     (Steven screenshot): buttons already show ready/countdown/USED,
     ghost result lives in menu/summary. Screen is for the wave. */
  const staminaMax=foil().staminaMax;
  el.stamina.style.width=clamp(S.stamina/staminaMax*100,0,100)+'%';
  el.stamina.className='meterFill'+(S.stamina<staminaMax*0.25?' low':'');
  el.lift.style.width=clamp(S.liftRatio/2*100,0,100)+'%';
  el.lift.className='meterFill'+(S.liftRatio<0.92?' weak':'');
  el.pumpBtn.classList.toggle('tired',S.stamina<staminaMax*(S.difficulty?S.difficulty.tiredFrac:0.10));
  if(S.mode==='riding'&&S.stallLevel>0){
    const stallText=S.alpha>13?'⚠ NOSE TOO HIGH — STALLING':
      (S.stallLevel===2?'⚠ STALL — PUMP NOW!':'Speed fading — pump soon');
    if(stallText!==lastStallText){lastStallText=stallText;el.stall.textContent=stallText;}
    el.stall.className='show'+(S.stallLevel===2?' danger':'');
    el.vignette.style.opacity=S.stallLevel===2?0.85:0.32;
  }else{
    if(lastStallText){lastStallText='';el.stall.textContent='';}
    el.stall.className=''; el.vignette.style.opacity=0;
  }
  /* guided first ride: four steps, once — then prompts retire.
     Replay/skip live in Settings; stall warning always wins. */
  let promptText='';
  const skip=document.getElementById('tutorialSkip');
  if(S.mode==='riding'&&!S.paused&&S.tutorialActive&&prefs.prompts&&S.stallLevel<2){
    const step=tutorialStep({pumpCount:S.pumpCount,hasCarved:S.hasCarved,
      onWave:S.onWave,runTime:S.runTime,startType:S.startType,
      controlMode:controlMode,stallLevel:S.stallLevel});
    if(step.done){
      S.tutorialActive=false; savePrefs({tutorialDone:true});
      showFeedback('🎓 Tutorial done — follow the compass to undiscovered land','#a3e635');
      const banner=document.getElementById('tutorialBanner');
      if(banner)banner.classList.add('hidden');
    }else promptText='🎓 '+step.index+'/'+step.total+' · '+step.text;
  }
  if(promptText!==lastPromptText){lastPromptText=promptText;el.prompt.textContent=promptText;}
  el.prompt.className=promptText?'show':'';
  if(skip)skip.classList.toggle('hidden',!promptText);
  /* beat ring: shrinks onto the pump button at the ideal next tap */
  if(S.mode==='riding'){
    const frac=S.pumpCount>0?(S.simTime-S.lastPumpAt)/foil().pumpInterval
                            :(S.runTime%foil().pumpInterval)/foil().pumpInterval;
    if(frac<1.25){
      const sc=1.5-0.5*Math.min(frac,1);
      el.beat.style.transform='scale('+sc+')';
      el.beat.style.opacity=frac>0.55?String(clamp((frac-0.55)/0.3,0,1)*(frac>1?Math.max(0,1-(frac-1)*4):1)):0;
      el.beat.style.borderColor=(Math.abs(frac-1)<0.14||S.pumpFlash>0)?'#a3e635':'#ffd23f';
    }else el.beat.style.opacity=S.pumpFlash>0?1:0;
    el.pumpBtn.classList.toggle('onBeat',Math.abs(frac-1)<0.13||S.pumpFlash>0);
  }else{el.beat.style.opacity=0;el.pumpBtn.classList.remove('onBeat');}
}