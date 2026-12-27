/* Difficulty scaling — pure maths (unit tested).
 *
 * The old game was flat: identical stamina, stall grace, combo window
 * and point income for a first run and for a maxed-out endgame rider,
 * while upgrades only ever made everything easier. This module turns
 * progression into one smooth pressure value:
 *
 *   progression  islands (48%) + discoverable areas (17%)
 *                + total upgrade levels (35%), each 0..1
 *   run pressure time on this run (after a 40 s grace, full by 5 min)
 *                + this run's score (log scale, 250 -> 3500 pts)
 *   pressure     0.78 * progression + 0.34 * run pressure, capped 1
 *
 * Every factor below is linear (or smoothstep) in pressure, so one
 * island, one area or one upgrade level moves any factor by at most
 * a few percent — challenge rises, never cliffs. At pressure 0 a
 * beginner is measurably forgiven versus the old flat tuning (cheaper
 * pumps, faster regen, longer stall grace and combo window, richer
 * income); at pressure 1 a maxed rider on a long high-scoring run is
 * measurably squeezed on all of them. Upgrades still help net: their
 * physical gains (progress.ts) outrun the 35%-weighted pressure they
 * add, they just no longer trivialise stamina/stall/combo.
 *
 * Gear is untouched by design: one motor boost and one parawing
 * deploy per run at every pressure (gear.ts). Difficulty must never
 * ration or multiply the clutch saves.
 */
export interface DifficultyInput{
  islands:number;        /* discovered islands, 0..7 */
  areas:number;          /* discovered ride-in areas, 0..3 */
  upgradeLevels:number;  /* total levels across all tracks, 0..30 */
  runTime:number;        /* seconds into this run */
  runScore:number;       /* points scored so far this run */
  /* live area weights (areas.ts) for local water pressure; optional
     so menu/labels can ask for the progression-only value */
  areaW?:{storm:number;sunset:number;harbour:number;lake:number;paradise:number};
}
export interface Difficulty{
  progression:number;    /* 0 fresh … 1 everything found + maxed */
  runPressure:number;    /* 0 short/low run … 1 long/high run */
  pressure:number;       /* combined 0..1 driving every factor */
  pumpCost:number;       /* × foil pump stamina cost */
  staminaRegen:number;   /* × stamina regen rate */
  staminaReward:number;  /* × link/gate stamina refunds */
  discoveryRefill:number;/* fraction of tank a discovery restores to */
  stallGrace:number;     /* s touching below stall speed before crash */
  stallGracePumped:number;/* same, just after a pump (you're fighting) */
  pumpRescue:number;     /* last-chance pump boost multiplier */
  tiredFrac:number;      /* stamina fraction where legs count as cooked */
  comboWindow:number;    /* s a style chain stays alive after an event */
  passiveIncome:number;  /* × time/distance points */
  styleIncome:number;    /* × style/gate/downwind/speed-tier points */
}
const clamp01=(v:number)=>v<0?0:(v>1?1:v);
function smooth01(t:number):number{
  t=clamp01(t); return t*t*(3-2*t);
}
export function progressionOf(islands:number,areas:number,upgradeLevels:number):number{
  return 0.48*clamp01(islands/7)
       + 0.17*clamp01(areas/3)
       + 0.35*clamp01(upgradeLevels/30);
}
export function runPressureOf(runTime:number,runScore:number):number{
  /* 40 s of grace so a beginner's whole first run can be pressure-
     free; full endurance pressure at 5 minutes. Score on a log
     scale so the first few hundred points don't bite and a huge
     farm run asymptotically caps instead of cliffing. */
  const timeK=smooth01((runTime-40)/260);
  const scoreK=smooth01(
    (Math.log1p(Math.max(0,runScore))-Math.log1p(250))/
    (Math.log1p(3500)-Math.log1p(250)));
  return 0.62*timeK+0.38*scoreK;
}
export function difficultyAt(inp:DifficultyInput):Difficulty{
  const progression=progressionOf(inp.islands,inp.areas,inp.upgradeLevels);
  const runPressure=runPressureOf(inp.runTime,inp.runScore);
  const pressure=clamp01(0.78*progression+0.34*runPressure);
  const p=pressure;
  /* local water: storm gusts and steep sunset faces cost extra legs,
     paradise is a reward (only a whisper), the flat lake gives a
     little back. Weights fade radially, so entering/leaving an area
     is gradual by construction. */
  const w=inp.areaW;
  const local=w?1+0.16*w.storm+0.05*w.sunset+0.03*w.paradise-0.04*w.lake:1;
  return {
    progression,runPressure,pressure,
    pumpCost:(0.90+0.38*p)*local,
    staminaRegen:(1.18-0.42*p)/local,
    staminaReward:1.15-0.45*p,
    discoveryRefill:1-0.35*p,
    stallGrace:0.72-0.34*p,
    stallGracePumped:1.18-0.48*p,
    pumpRescue:1.50-0.35*p,
    tiredFrac:0.07+0.09*p,
    comboWindow:8.6-3.4*p,
    passiveIncome:1.12-0.38*p,
    styleIncome:1.08-0.30*p,
  };
}
/** Total upgrade levels owned, for the progression input. */
export function totalUpgradeLevels(up:object):number{
  return Object.values(up).reduce((a,b)=>a+(typeof b==='number'&&Number.isFinite(b)?b:0),0);
}
/** Plain-words challenge label for the menu. Bands are labels only —
 *  the factors above move continuously inside and across them. */
export function difficultyLabel(progression:number):string{
  if(progression<0.08)return 'Fresh legs';
  if(progression<0.28)return 'Settling in';
  if(progression<0.50)return 'Seasoned';
  if(progression<0.72)return 'Expedition';
  if(progression<0.90)return 'Storm-ready';
  return 'Foil master';
}
