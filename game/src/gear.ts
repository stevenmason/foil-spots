/* Motor + parawing — pure maths (unit tested). The motor is a
   battery-limited second life / restart assist; the parawing is a
   deployable downwind sail that trades carving for free travel.
   Neither is a points engine: scoring.ts pays a reduced rate while
   either is driving (see poweredFactor), so the fastest way to earn
   stays unpowered wave riding. */
import { HARBOUR_WIND, STORM_WIND, type AreaWeights } from './areas';

export interface WindVec{dx:number;dz:number;speed:number}
/* Ambient wind travels with the swell (onshore, toward -Z): pumping
   back out is upwind work, riding in is downwind. Areas bend the
   field: harbour blows SE down the channel, storm gusts harder,
   sunset is a fresh sea breeze, the lake is sheltered. */
export const BASE_WIND:WindVec=(()=>{const m=Math.hypot(-0.14,-0.99);
  return {dx:-0.14/m,dz:-0.99/m,speed:7.0};})();
export const SUNSET_WIND:WindVec={dx:-0.55,dz:-0.835,speed:8.5};
export const LAKE_WIND:WindVec={dx:0.2,dz:-0.98,speed:2.6};
/** Blended wind at a point from area weights. Vector blend, so zone
 *  edges veer smoothly instead of snapping direction. Pure. */
export function windAt(w:AreaWeights,out:WindVec):WindVec{
  let vx=BASE_WIND.dx*BASE_WIND.speed,vz=BASE_WIND.dz*BASE_WIND.speed;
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
  const sp=Math.hypot(vx,vz);
  out.speed=sp;
  out.dx=sp>0.01?vx/sp:BASE_WIND.dx;
  out.dz=sp>0.01?vz/sp:BASE_WIND.dz;
  return out;
}

/* ---- motor ---- */
/** Battery capacity in seconds of full-thrust running. 0 = not owned. */
export function motorCapacity(level:number):number{
  return level<=0?0:7+3.2*level; /* L1 10.2 s … L5 23 s */
}
/** Full-thrust acceleration (m/s²) before speed fade. */
export function motorAccel(level:number):number{
  return level<=0?0:1.15+0.28*level; /* L1 1.43 … L5 2.55 */
}
/** Motor thrust fades out above this speed — a restart/second-life
 *  tool, never a top-speed engine. */
export function motorFadeSpeed(level:number):number{
  return 8.2+0.55*level; /* L1 8.75 m/s (17 kn) … L5 10.95 (21 kn) */
}
/** Accel actually delivered at a rider speed (linear fade to 0 at
 *  1.35× the fade speed). */
export function motorThrust(level:number,speed:number):number{
  if(level<=0)return 0;
  const fade=motorFadeSpeed(level);
  const k=Math.max(0,Math.min(1,(fade*1.22-speed)/(fade*0.22)));
  return motorAccel(level)*k;
}
/** Battery seconds a stall rescue costs: a big bite, so rescues are
 *  rationed by charge, not spammable. */
export function rescueCost(level:number):number{
  return motorCapacity(level)*0.34;
}
/** Rescues available per run at a level (battery may allow fewer). */
export function maxRescues(level:number):number{
  return level<=0?0:1+Math.floor((level-1)/2); /* L1-2:1, L3-4:2, L5:3 */
}
/** Battery recharge (seconds of charge per second): wave faces feed
 *  it back (regen braking on the pocket), discoveries refill fully
 *  in physics. No trickle at rest — sitting still must not refill a
 *  rescue. */
export function batteryRecharge(onWave:number,speed:number,stallSpeed:number):number{
  return onWave>0.55&&speed>stallSpeed?0.55*onWave:0;
}

/* ---- parawing ---- */
/** Downwind target speed as a multiple of wind speed. A parawing
 *  foil can run a touch faster than the wind on apparent wind. */
export function parawingSpeedFactor(level:number):number{
  return level<=0?0:1.02+0.07*level; /* L1 1.09 … L5 1.37 */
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
  return Math.min(1.9,0.16*along*(0.75+0.11*level))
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
/** Points rate while gear is driving. Motor/parawing travel is for
 *  reaching waves and islands, not farming: time/distance/style pay
 *  at this fraction, combo does not grow, speed tiers do not pay. */
export const POWERED_SCORE_FACTOR=0.25;
export function poweredFactor(motorOn:boolean,parawingK:number):number{
  return (motorOn||parawingK>0.35)?POWERED_SCORE_FACTOR:1;
}
