import { progress, saveProgress } from './progress';

/* Run scoring. Style events feed a combo multiplier; time/distance accrue
   steadily. Score = points banked into the upgrade currency at run end.
   Pure state machine over a plain object — unit tested. */
export interface RunScore{
  score:number; timePts:number; distPts:number; stylePts:number; speedPts:number;
  combo:number; comboTimer:number; bestCombo:number;
  links:number; pocketCarves:number; bigTurns:number; jumps:number; airTime:number;
  gates:number; downwindBonuses:number; areaMult:number;
  perfectPumps:number; stallSaves:number; speedTier:number; banked:boolean;
  /* detectors */
  carveTime:number; carveHeading:number; pocketTime:number; pocketCooldown:number;
  airEpisode:number; airPeak:number; wasAirborne:boolean;
}
export function createRunScore():RunScore{
  return {score:0,timePts:0,distPts:0,stylePts:0,speedPts:0,
    combo:0,comboTimer:0,bestCombo:0,
    links:0,pocketCarves:0,bigTurns:0,jumps:0,airTime:0,gates:0,downwindBonuses:0,areaMult:1,
    perfectPumps:0,stallSaves:0,speedTier:0,banked:false,
    carveTime:0,carveHeading:0,pocketTime:0,pocketCooldown:0,
    airEpisode:0,airPeak:0,wasAirborne:false};
}
export const POINTS={perSecond:2,perMetre:0.04,link:50,pocketCarve:40,bigTurn:60,
  jumpBase:35,perfectPump:10,stallSave:75,gate:60,downwind:50};
export const SPEED_TIERS=[{kn:14,pts:25},{kn:17,pts:50},{kn:20,pts:90},
  {kn:23,pts:140},{kn:26,pts:200}];
export function comboMultiplier(combo:number):number{
  return 1+0.2*Math.min(combo,8); /* x1.0 … x2.6 */
}
/** Award a style event: combo multiplier applies, combo grows + refreshes. */
export function awardStyle(rs:RunScore,base:number):number{
  const pts=Math.round(base*comboMultiplier(rs.combo)*rs.areaMult);
  rs.score+=pts; rs.stylePts+=pts;
  rs.combo=Math.min(rs.combo+1,12);
  rs.bestCombo=Math.max(rs.bestCombo,rs.combo);
  rs.comboTimer=7;
  return pts;
}
export function accrue(rs:RunScore,dt:number,speed:number,onFoil:boolean){
  if(onFoil){const p=POINTS.perSecond*dt*rs.areaMult;rs.score+=p;rs.timePts+=p;}
  const d=POINTS.perMetre*speed*dt*rs.areaMult; rs.score+=d; rs.distPts+=d;
  if(rs.comboTimer>0){rs.comboTimer-=dt;if(rs.comboTimer<=0)rs.combo=0;}
  rs.pocketCooldown=Math.max(0,rs.pocketCooldown-dt);
}
/** Top-speed milestone tiers, each paid once per run. Returns pts or 0. */
export function checkSpeedTier(rs:RunScore,speedKn:number):number{
  let paid=0;
  while(rs.speedTier<SPEED_TIERS.length&&speedKn>=SPEED_TIERS[rs.speedTier].kn){
    paid+=SPEED_TIERS[rs.speedTier].pts; rs.speedTier++;
  }
  if(paid>0){rs.score+=paid;rs.speedPts+=paid;}
  return paid;
}
export interface StyleSample{dt:number;roll:number;onWave:number;heading:number;
  clearance:number;submersion:number}
export type StyleEvent='pocketCarve'|'bigTurn'|'jump';
function wrapPi(a:number){while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a;}
/** Detect pocket carves, big turns and landed jumps from the ride state.
 *  Awards points and returns events fired this step for feedback. */
export function detectStyle(rs:RunScore,s:StyleSample):StyleEvent[]{
  const events:StyleEvent[]=[];
  const banked=Math.abs(s.roll)>22;
  /* pocket carve: committed bank while on the face, sustained */
  if(banked&&s.onWave>0.55&&s.submersion>0.35){
    rs.pocketTime+=s.dt;
    if(rs.pocketTime>=0.7&&rs.pocketCooldown<=0){
      rs.pocketCarves++; awardStyle(rs,POINTS.pocketCarve);
      rs.pocketCooldown=3.5; rs.pocketTime=0; events.push('pocketCarve');
    }
  }else rs.pocketTime=Math.max(0,rs.pocketTime-s.dt*2);
  /* big turn: heading swung >=60° inside one banked episode */
  if(banked){
    if(rs.carveTime===0)rs.carveHeading=s.heading;
    rs.carveTime+=s.dt;
    if(Math.abs(wrapPi(s.heading-rs.carveHeading))>=Math.PI/3){
      rs.bigTurns++; awardStyle(rs,POINTS.bigTurn);
      rs.carveHeading=s.heading; events.push('bigTurn');
    }
  }else rs.carveTime=0;
  /* jump: foil fully out, then back in the water still riding */
  const airborne=s.clearance>0.35&&s.submersion<0.15;
  if(airborne){
    rs.airEpisode+=s.dt; rs.airPeak=Math.max(rs.airPeak,s.clearance);
    rs.wasAirborne=true;
  }else if(rs.wasAirborne){
    if(rs.airEpisode>=0.35&&s.submersion>0.35){
      rs.jumps++; rs.airTime+=rs.airEpisode;
      awardStyle(rs,POINTS.jumpBase+Math.round(rs.airEpisode*40)+
        Math.round(Math.max(0,rs.airPeak-0.8)*30));
      events.push('jump');
    }
    rs.wasAirborne=false; rs.airEpisode=0; rs.airPeak=0;
  }
  return events;
}
export interface RunTotals{foilTime:number;distance:number;topSpeed:number}
export interface BankResult{points:number;balance:number;isBestScore:boolean}
/** Bank a finished run into currency + lifetime stats. Idempotent per run
 *  score object, so crash → restart → menu can never double-pay. */
export function bankRun(rs:RunScore,totals:RunTotals):BankResult|null{
  if(rs.banked)return null;
  rs.banked=true;
  const points=Math.floor(rs.score);
  const st=progress.stats;
  const isBestScore=points>st.bestScore&&points>0;
  progress.points+=points;
  st.runs++; st.foilTime+=totals.foilTime; st.distance+=totals.distance;
  st.links+=rs.links; st.pocketCarves+=rs.pocketCarves; st.bigTurns+=rs.bigTurns;
  st.jumps+=rs.jumps; st.airTime+=rs.airTime; st.perfectPumps+=rs.perfectPumps;
  st.stallSaves+=rs.stallSaves; st.topSpeed=Math.max(st.topSpeed,totals.topSpeed);
  st.pointsEarned+=points; st.bestScore=Math.max(st.bestScore,points);
  saveProgress();
  return {points,balance:progress.points,isBestScore};
}
