import { progress, saveProgress } from './progress';

/* Run scoring. Style events feed a combo multiplier; time/distance accrue
   steadily. Score = points banked into the upgrade currency at run end.
   Pure state machine over a plain object — unit tested. */
export interface RunScore{
  score:number; timePts:number; distPts:number; stylePts:number; speedPts:number;
  combo:number; comboTimer:number; bestCombo:number;
  links:number; pocketCarves:number; bigTurns:number; jumps:number; airTime:number;
  gates:number; downwindBonuses:number; areaMult:number;
  motorBoosts:number; parawingDeploys:number; parawingTime:number; powered:boolean;
  perfectPumps:number; stallSaves:number; sharkNearMisses:number; speedTier:number; banked:boolean;
  /* difficulty factors (difficulty.ts), refreshed each physics step;
     defaults are the old flat tuning so a bare RunScore behaves as
     before until the game wires pressure in */
  comboWindow:number; passiveIncome:number; styleIncome:number;
  /* detectors */
  carveTime:number; carveHeading:number; pocketTime:number; pocketCooldown:number;
  bigTurnCooldown:number; bigTurnArmed:boolean;
  airEpisode:number; airPeak:number; wasAirborne:boolean;
}
export function createRunScore():RunScore{
  return {score:0,timePts:0,distPts:0,stylePts:0,speedPts:0,
    combo:0,comboTimer:0,bestCombo:0,
    links:0,pocketCarves:0,bigTurns:0,jumps:0,airTime:0,gates:0,downwindBonuses:0,areaMult:1,
    perfectPumps:0,stallSaves:0,sharkNearMisses:0,speedTier:0,banked:false,motorBoosts:0,parawingDeploys:0,parawingTime:0,powered:false,
    comboWindow:7,passiveIncome:1,styleIncome:1,
    carveTime:0,carveHeading:0,pocketTime:0,pocketCooldown:0,
    bigTurnCooldown:0,bigTurnArmed:true,
    airEpisode:0,airPeak:0,wasAirborne:false};
}
export const POINTS={perSecond:2,perMetre:0.04,link:50,pocketCarve:40,bigTurn:60,
  jumpBase:35,perfectPump:10,stallSave:75,gate:60,downwind:50,sharkNearMiss:100};
export const SPEED_TIERS=[{kn:14,pts:25},{kn:17,pts:50},{kn:20,pts:90},
  {kn:23,pts:140},{kn:26,pts:200}];
export function comboMultiplier(combo:number):number{
  return 1+0.2*Math.min(combo,8); /* x1.0 … x2.6 */
}
/** Award a style event: combo multiplier applies, combo grows + refreshes.
 *  While gear is driving (motor boost / parawing up) style pays 0
 *  and the combo is frozen — neither grows, refreshes nor decays.
 *  The save is the reward, not a combo engine.
 *  `refreshCombo:false` (perfect pumps, stall saves): points still
 *  take the current multiplier, but the chain neither grows nor
 *  refreshes — rhythm taps and recoveries must not keep a combo
 *  alive on their own; links/carves/turns/air do that. */
export function awardStyle(rs:RunScore,base:number,factor?:number,
    opts?:{refreshCombo?:boolean}):number{
  const f=factor??(rs.powered?0:1);
  if(f<=0)return 0;
  const pts=Math.round(base*comboMultiplier(rs.combo)*rs.areaMult*rs.styleIncome*f);
  rs.score+=pts; rs.stylePts+=pts;
  if(f>=1&&opts?.refreshCombo!==false){
    rs.combo=Math.min(rs.combo+1,12);
    rs.bestCombo=Math.max(rs.bestCombo,rs.combo);
    /* window from difficulty: generous early, tighter late. Only the
       NEXT refresh uses a shrunken window — a live chain is never
       retroactively cut, so pressure rising mid-combo is no cliff. */
    rs.comboTimer=rs.comboWindow;
  }
  return pts;
}
export function accrue(rs:RunScore,dt:number,speed:number,onFoil:boolean,factor=1){
  if(onFoil){const p=POINTS.perSecond*dt*rs.areaMult*rs.passiveIncome*factor;rs.score+=p;rs.timePts+=p;}
  const d=POINTS.perMetre*speed*dt*rs.areaMult*rs.passiveIncome*factor; rs.score+=d; rs.distPts+=d;
  /* combo clock freezes while powered (factor 0): a clutch save
     pauses the chain instead of erasing or feeding it */
  if(factor>0&&rs.comboTimer>0){rs.comboTimer-=dt;if(rs.comboTimer<=0)rs.combo=0;}
}
/** Consume (without paying) every tier the launch speed already meets.
 *  Launches start at 7.4 m/s = 14.39 kn, above the 14 kn tier: paying it
 *  made restart-and-bank a free 25 pts every few seconds. Higher tiers
 *  still pay when genuinely reached. */
export function primeSpeedTiers(rs:RunScore,launchKn:number):void{
  while(rs.speedTier<SPEED_TIERS.length&&SPEED_TIERS[rs.speedTier].kn<=launchKn)
    rs.speedTier++;
}
/** Top-speed milestone tiers, each paid once per run, area multiplier
 *  applied like every other point source. Returns pts or 0. */
export function checkSpeedTier(rs:RunScore,speedKn:number):number{
  /* powered speed earns no tier — and does not consume it either:
     reach it again unpowered and it still pays */
  if(rs.powered)return 0;
  let base=0;
  while(rs.speedTier<SPEED_TIERS.length&&speedKn>=SPEED_TIERS[rs.speedTier].kn){
    base+=SPEED_TIERS[rs.speedTier].pts; rs.speedTier++;
  }
  const paid=Math.round(base*rs.areaMult*rs.styleIncome);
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
  /* style under power is not style: detectors freeze (no counts, no
     combo) while the motor/wing is driving. Cooldowns still tick via
     the normal path below on the next unpowered step. */
  if(rs.powered){rs.pocketTime=0;rs.carveTime=0;rs.wasAirborne=false;
    rs.airEpisode=0;rs.airPeak=0;return events;}
  const banked=Math.abs(s.roll)>22;
  /* detector cooldowns tick here, with the sample dt, so the detector is
     self-contained regardless of accrue() call order */
  rs.pocketCooldown=Math.max(0,rs.pocketCooldown-s.dt);
  rs.bigTurnCooldown=Math.max(0,rs.bigTurnCooldown-s.dt);
  /* pocket carve: committed bank while on the face, sustained */
  if(banked&&s.onWave>0.55&&s.submersion>0.35){
    rs.pocketTime+=s.dt;
    if(rs.pocketTime>=0.7&&rs.pocketCooldown<=0){
      rs.pocketCarves++; awardStyle(rs,POINTS.pocketCarve);
      rs.pocketCooldown=3.5; rs.pocketTime=0; events.push('pocketCarve');
    }
  }else rs.pocketTime=Math.max(0,rs.pocketTime-s.dt*2);
  /* big turn: heading swung >=60° inside one banked episode. One award
     per banked episode plus a cooldown: holding one continuous circle
     used to re-fire every 60° and farm combo forever. Re-arming needs a
     clear unbank (<12°, hysteresis under the 22° bank threshold), so
     linked S-turns still count and a single circle counts once. */
  if(Math.abs(s.roll)<12)rs.bigTurnArmed=true;
  if(banked){
    if(rs.carveTime===0)rs.carveHeading=s.heading;
    rs.carveTime+=s.dt;
    if(rs.bigTurnArmed&&rs.bigTurnCooldown<=0&&
       Math.abs(wrapPi(s.heading-rs.carveHeading))>=Math.PI/3){
      rs.bigTurns++; awardStyle(rs,POINTS.bigTurn);
      rs.bigTurnArmed=false; rs.bigTurnCooldown=4;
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
  st.stallSaves+=rs.stallSaves; st.sharkNearMisses+=rs.sharkNearMisses;
  st.motorBoosts+=rs.motorBoosts; st.parawingDeploys+=rs.parawingDeploys; st.parawingTime+=rs.parawingTime; st.topSpeed=Math.max(st.topSpeed,totals.topSpeed);
  st.pointsEarned+=points; st.bestScore=Math.max(st.bestScore,points);
  saveProgress();
  return {points,balance:progress.points,isBestScore};
}
