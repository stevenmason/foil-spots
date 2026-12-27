/* Motor + parawing — pure maths (unit tested). Gear is a clutch
   save, not transport: the parawing is ONE manual extra-life deploy
   per run (~10 s, then gone), the motor is ONE 4 s boost tap per
   run. Upgrades improve quality (drive, relaunch, duration a
   little), never quantity — always one use each, so the stall/lull
   tension that makes the game stays. Powered seconds pay 0 points
   and freeze the combo (see poweredFactor / scoring.ts). */
import { HARBOUR_WIND, STORM_WIND, type AreaWeights } from './areas';
import { SET } from './waves';

export interface WindVec{dx:number;dz:number;speed:number}
/* Ambient wind travels with the swell: pumping back out is upwind
   work, riding in is downwind — and when the swell reverses, the
   ambient wind turns with it (read live from SET in windAt). Areas
   bend the field: harbour blows SE down the channel, storm gusts
   harder, sunset is a fresh sea breeze, the lake is sheltered. */
export const BASE_WIND_SPEED=7.0;
export const SUNSET_WIND:WindVec={dx:-0.55,dz:-0.835,speed:8.5};
export const LAKE_WIND:WindVec={dx:0.2,dz:-0.98,speed:2.6};
/** Blended wind at a point from area weights. Vector blend, so zone
 *  edges veer smoothly instead of snapping direction. Pure. */
export function windAt(w:AreaWeights,out:WindVec):WindVec{
  let vx=SET.dx*BASE_WIND_SPEED,vz=SET.dz*BASE_WIND_SPEED;
  const mix=(wind:WindVec,weight:number)=>{
    /* sharpen the blend: harbour wind opposes the ambient onshore,
       and a plain lerp cancels to near-calm at the harbour dock
       (zone weight ~0.57) where the downwind run starts */
    const t=Math.max(0,Math.min(1,weight*1.35));
    const k=0.95*t*t*(3-2*t);
    vx+=(wind.dx*wind.speed-vx)*k; vz+=(wind.dz*wind.speed-vz)*k;};
  /* order matters little — zones barely overlap; strongest last */
  mix(SUNSET_WIND,w.sunset);
  mix(LAKE_WIND,w.lake);
  mix(HARBOUR_WIND,w.harbour);
  mix(STORM_WIND,w.storm);
  /* paradise: the same swell-following breeze, eased right down —
     glassy faces, just enough air for the parawing to breathe */
  if(w.paradise>0){
    const t=Math.max(0,Math.min(1,w.paradise*1.35));
    const k=0.9*t*t*(3-2*t);
    vx+=(SET.dx*4.8-vx)*k; vz+=(SET.dz*4.8-vz)*k;
  }
  const sp=Math.hypot(vx,vz);
  out.speed=sp;
  out.dx=sp>0.01?vx/sp:SET.dx;
  out.dz=sp>0.01?vz/sp:SET.dz;
  return out;
}

/* ---- motor: one boost tap per run ---- */
/** Boost length in seconds. Fixed at every level — upgrades buy a
 *  stronger boost, never a second one. 0 = not owned. */
export const MOTOR_BOOST_SECONDS=4;
export function motorBoostSeconds(level:number):number{
  return level<=0?0:MOTOR_BOOST_SECONDS;
}
/** Full-thrust acceleration (m/s²) before speed fade. Stronger than
 *  the old hold-to-thrust motor: one shot has to feel like a boost
 *  (catch the set, escape the shallows, link the wave). */
export function motorAccel(level:number):number{
  /* difficulty pass: ~8% softer — still a real boost, less of a
     get-out-of-anything card at high levels. One use, always. */
  return level<=0?0:1.55+0.32*level; /* L1 1.87 … L5 3.15 */
}
/** Boost thrust fades out above this speed — a restart/clutch tool,
 *  never a top-speed engine. Higher levels fade later. */
export function motorFadeSpeed(level:number):number{
  return 8.8+0.55*level; /* L1 9.35 m/s (18 kn) … L5 11.55 (22 kn) */
}
/** Accel actually delivered at a rider speed (linear fade to 0 at
 *  1.22× the fade speed). */
export function motorThrust(level:number,speed:number):number{
  if(level<=0)return 0;
  const fade=motorFadeSpeed(level);
  const k=Math.max(0,Math.min(1,(fade*1.22-speed)/(fade*0.22)));
  return motorAccel(level)*k;
}

/* ---- parawing: one extra-life deploy per run ---- */
/** Deploy length in seconds (~10 s, then it's gone for the run).
 *  Levels stretch it a little; they never add a second deploy. */
export function parawingDuration(level:number):number{
  return level<=0?0:8+0.4*level; /* L1 8.4 s … L5 10 s */
}
/** Downwind target speed as a multiple of wind speed. A parawing
 *  foil can run a touch faster than the wind on apparent wind. */
export function parawingSpeedFactor(level:number):number{
  return level<=0?0:1.0+0.06*level; /* L1 1.06 … L5 1.30 */
}
/** Parawing drive accel (m/s²) along heading. Apparent-wind model:
 *  drive ∝ how much wind is still coming over the stern; heading
 *  upwind (apparent wind from ahead) gives nothing but drag, handled
 *  by the caller. `deployK` 0..1 is the deploy animation. Pure. */
export function parawingDrive(level:number,wind:WindVec,velX:number,velZ:number,
    headX:number,headZ:number,deployK:number):number{
  if(level<=0||deployK<=0)return 0;
  const dot=headX*wind.dx+headZ*wind.dz; /* 1 downwind, -1 upwind */
  const speedAlong=velX*headX+velZ*headZ;
  /* stern push plus crosswind lift: a parawing reaches across the
     wind on apparent-wind lift, weaker than running dead downwind,
     and gives nothing once the wind is ahead of the beam */
  const along=wind.speed*dot-speedAlong
    +0.32*wind.speed*(1-Math.abs(dot));
  if(along<=0||dot<-0.25)return 0;
  const efficiency=Math.max(0,Math.min(1,(dot+0.25)/1.25));
  const cap=wind.speed*parawingSpeedFactor(level);
  const headroom=Math.max(0,Math.min(1,(cap-speedAlong)/2.5));
  /* x1.6 review pass: the wing felt like a suggestion, not an
     extra life — drive (cap included) scaled so a deploy visibly
     hauls you back up to speed inside its ~10 s */
  return Math.min(2.9,0.246*along*(0.75+0.10*level))
    *efficiency*deployK*headroom;
}
/** Roll authority while the wing is up: you steer a parawing, you
 *  don't carve it. Stow to surf. */
export function parawingTurnFactor(deployK:number):number{
  return 1-0.58*Math.max(0,Math.min(1,deployK)); /* full: 0.42 */
}
/** Extra air drag (accel per (m/s)²) of a deployed wing headed
 *  upwind — the wing fights you, so stow it to pump out. */
export function parawingUpwindDrag(level:number,wind:WindVec,
    headX:number,headZ:number,deployK:number):number{
  if(level<=0||deployK<=0)return 0;
  const dot=headX*wind.dx+headZ*wind.dz; /* -1 = dead upwind */
  return dot<0?-dot*0.010*deployK*(0.7+0.12*level):0;
}

/* ---- scoring balance ---- */
/** Points rate while gear is driving: zero. The save/boost is its
 *  own reward; time, distance and style pay nothing until you're
 *  back on unpowered foil, and the combo clock freezes (neither
 *  grows nor decays) so a clutch save doesn't erase a chain. */
export const POWERED_SCORE_FACTOR=0;
export function poweredFactor(powered:boolean):number{
  return powered?POWERED_SCORE_FACTOR:1;
}
/** Is gear driving right now? Boost timer running, wing deployed,
 *  or wing still collapsing after its time ran out (drive follows
 *  wingK, so the tail is powered too — no free-points leak). */
export function isGearPowered(motorBoostT:number,wingUp:boolean,wingK:number):boolean{
  return motorBoostT>0||wingUp||wingK>0.05;
}
