/* ============================== CONFIG ============================== */
export const G=9.81, RHO=1000, MASS=88, WEIGHT=MASS*G;
/** Board-to-foil mast length. Lengthened 0.90 -> 1.05 m: at the top
 *  of the ideal ride-height band (~0.82 m clearance) the old foil sat
 *  only ~8 cm under the surface, so pitch/roll or a wave slope poked
 *  it out. At 1.05 m it stays ~23 cm submerged there. Physics, rider
 *  and ghost visuals, and the mast gauge all read this one value. */
export const MAST_LENGTH=1.05;
/** Mast gauge scale/thresholds (board clearance, metres). Green tops
 *  out 8 cm before the foil reaches the surface; red once clearance
 *  passes mast length and the foil is breaching. */
export const MAST_GAUGE_MAX=1.30;
export const MAST_AMBER_HIGH=MAST_LENGTH-0.08;
export const MAST_RED_HIGH=MAST_LENGTH+0.02;
export interface Foil { id:string; name:string; desc:string; area:number; clMax:number; cd0:number;
  ar:number; maxRoll:number; rollRate:number; yawRate:number; pumpThrust:number; pumpInterval:number; trimPitch:number;
  mastDrag:number; wingSpan:number; wingChord:number; color:number;
  staminaMax:number; pumpCost:number; staminaRegen:number;
  bars:{turn:number;glide:number;speed:number}; stallSpeed:number; }
export const FOILS = [
 {id:'surf', name:'Surf', desc:'Turny & lifty. Forgiving stall, draggy at speed.',
  area:0.125, clMax:1.18, cd0:0.015, ar:5.5, maxRoll:44, rollRate:2.6, yawRate:0.62,
  pumpThrust:425, pumpInterval:0.58, trimPitch:4.0, mastDrag:0.80,
  wingSpan:0.92, wingChord:0.24, color:0xff5a4e, staminaMax:100, pumpCost:4.3, staminaRegen:1,
  bars:{turn:95,glide:45,speed:50}},
 {id:'mid', name:'Mid', desc:'All-rounder. Balanced lift, glide and carve.',
  area:0.098, clMax:1.08, cd0:0.014, ar:7.5, maxRoll:38, rollRate:2.1, yawRate:0.50,
  pumpThrust:357, pumpInterval:0.68, trimPitch:4.2, mastDrag:0.76,
  wingSpan:1.05, wingChord:0.19, color:0xffb020, staminaMax:100, pumpCost:4.3, staminaRegen:1,
  bars:{turn:70,glide:70,speed:70}},
 {id:'glide', name:'Glide', desc:'High-aspect glider. Fast & efficient, stalls sooner, lazy turns.',
  area:0.076, clMax:0.98, cd0:0.011, ar:10.5, maxRoll:30, rollRate:1.6, yawRate:0.38,
  pumpThrust:324, pumpInterval:0.80, trimPitch:4.4, mastDrag:0.58,
  wingSpan:1.22, wingChord:0.135, color:0x2dd4bf, staminaMax:100, pumpCost:4.3, staminaRegen:1,
  bars:{turn:42,glide:95,speed:92}}
] as Foil[];
FOILS.forEach(function(f){ f.stallSpeed=Math.sqrt(2*WEIGHT/(RHO*f.area*f.clMax)); });

/** Roll spring from the foil's rollRate: omega (rad/s) scales with
 *  rollRate and input commitment, damping ratio eases as input
 *  grows. Calibrated so the Mid (rollRate 2.1) keeps its tuned feel
 *  (stiffness ~11 gentle / ~25 full, was 9/24) while Surf rolls
 *  quicker, Glide lazier, and Turn upgrades actually quicken the
 *  response they advertise — rollRate used to be display-only. */
export function rollSpring(rollRate:number,input:number):
    {stiffness:number;damping:number}{
  const a=Math.min(1,Math.abs(input));
  const omega=rollRate*(1.55+0.85*a);
  return {stiffness:omega*omega,damping:2*(0.82-0.12*a)*omega};
}
/** Caught rail: a hard banked touchdown. The old fixed 57° could
 *  never happen — roll targets cap at maxRoll (30-44°) and the
 *  spring overshoots only a few percent. Near-full bank plus a
 *  real downward landing speed is reachable on every foil, while
 *  a gentle banked touchdown (carve bottom turn) stays safe. */
export function railCatch(rollDeg:number,maxRoll:number,velY:number):boolean{
  return Math.abs(rollDeg)>=Math.max(36,maxRoll*0.92)&&velY<-1.6;
}