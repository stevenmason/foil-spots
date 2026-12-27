import * as THREE from 'three';
import { foilWithUpgrades } from './progress';
import { createRunScore } from './scoring';
import { DOCK } from './render/scenery';
import { prefs } from './prefs';
import { createWildlife } from './wildlife';

/* ============================== GAME STATE ============================== */
export const REDUCED=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const S: any = {
  mode:'menu', paused:false, foilIdx:prefs.foilIdx, startType:prefs.startType,
  suitIdx:prefs.suitIdx,
  pos:new THREE.Vector3(DOCK.x,DOCK.deckY+0.12,DOCK.z1+1.6),
  vel:new THREE.Vector3(), heading:0, camHeading:0, viewHeading:0,
  compassArrowDeg:null, homeArrowDeg:null,
  camYawOff:0, camPitchOff:0, camReturnDelay:0,
  /* camera mode: chase (default) / board / eyes. Persisted across visits; comfort calms FOV kick + horizon roll. */
  camMode:prefs.camMode, comfort:prefs.comfort,
  lookYaw:0, lookPitch:0, lookReturnDelay:0,
  camBlendT:1, crouch:0.3, dipY:0, boardHeading:0, desat:1, desatShown:1,
  pitch:0, roll:0, pitchVel:0, rollVel:0,
  stamina:100, pumpT:-1, pumpQuality:1, lastPumpAt:-10, pumpCount:0,
  simTime:0, runTime:0, foilTime:0, distance:0, topSpeed:0,
  speed:0, alpha:0, liftRatio:0, clearance:0, submersion:0, stallLevel:0,
  touchTime:0, airTime:0, crashTimer:0, crashShown:false, beepTimer:0,
  hintTimer:0, shake:0, menuAngle:0.6,
  prevClearance:0.72, clearanceVel:0, carveLoad:0, prevRollIn:0, slingTimer:0,
  pumpBoost:1, pumpFlash:0, promptStep:0, hasCarved:false, stallWarned:0, savedTimer:0,
  env:1, slopeAlong:0, swellDot:0, carvePeakSpeed:0, vSwell:0,
  linkArmed:false, linkCooldown:0, linkCount:0, setState:'', setMsgCooldown:0,
  onWave:0, faceSlope:0, shoalAmp:1, peakZone:0, inBreak:false,
  breakMsgCooldown:0, bigWaveCooldown:0, wasOnWave:false,
  bomb:0, bombMsgCooldown:0, wasBomb:false,
  score:createRunScore(), lastBank:null, previewOnWater:false,
  difficulty:null, /* live difficulty factors (difficulty.ts), set each step */
  areaW:{storm:0,sunset:0,harbour:0,lake:0,paradise:0},currentAreaId:null,areaMsgCooldown:0,
  gateIdx:0,downwindAcc:0,
  /* gear: ONE motor boost + ONE parawing deploy per run. Timers
     count down the active seconds; used flags ration them. */
  motorUsed:false,motorBoostT:0,motorOn:false,
  wingUsed:false,wingUp:false,wingK:0,wingTimeLeft:0,gearMsgCooldown:0,wasPowered:false,
  wind:{dx:-0.14,dz:-0.99,speed:7},windRel:0,
  /* best-run ghost for this start (records.ts); null = none yet */
  ghost:null,ghostScoreDelta:null,lastRecord:null,tutorialActive:false,
  wildlife:createWildlife(),fishMsgCooldown:0
};
export function foil(){return foilWithUpgrades(S.foilIdx);}
export function wrapPi(a){while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a;}
export function clamp(v,a,b){return v<a?a:(v>b?b:v);}
export function lerpAngle(a,b,t){return a+wrapPi(b-a)*t;}