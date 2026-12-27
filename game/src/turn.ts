/* Foil turning: front foot sets direction (yaw), back foot sets radius.
   Normal turns are mostly yaw with small board roll — shoulders stacked,
   knees/ankles roll board. Only committed input becomes lean carve.
   Turn wing/upgrades raise yawRate, never maxRoll, so better turning
   does not push normal turns into rail-catch territory. */
const clamp=(v:number,a:number,b:number)=>v<a?a:(v>b?b:v);
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a),0,1);return t*t*(3-2*t);};
export interface TurnBlend{rollTargetDeg:number;yawRateRad:number;leanFrac:number;turnLoad:number}
export function turnBlend(input:number,maxRoll:number,yawRate:number,speedH:number,wingFactor=1):TurnBlend{
  const a=clamp(Math.abs(input),0,1),sign=Math.sign(input);
  /* lean stays small through normal range, commits late */
  const leanFrac=0.16*a+0.84*Math.pow(smooth(0.55,1,a),1.35);
  const rollTargetDeg=sign*leanFrac*maxRoll*wingFactor;
  /* yaw strongest in normal range; back-foot pressure (a>0.55) tightens
     radius, speed widens it. Wing up: steer mainly by yaw. */
  const speedFactor=clamp(7.5/Math.max(speedH,4),0.62,1.25);
  const radiusPressure=0.72+0.55*smooth(0.35,1,a);
  const yawMag=yawRate*Math.pow(a,0.82)*speedFactor*radiusPressure*(wingFactor<1?0.75:1);
  return {rollTargetDeg,yawRateRad:-sign*yawMag,leanFrac,turnLoad:a};
}
/** Rotate horizontal velocity by yaw (rad), preserving speed. */
export function yawVelocity(vx:number,vz:number,yawRad:number):{x:number;z:number}{
  const c=Math.cos(yawRad),s=Math.sin(yawRad);
  /* heading=atan2(x,z); rotating heading by d: x'=x cos d+z sin d? verify:
     unit heading vector (sin h, cos h) -> (sin(h+d),cos(h+d)) =
     (sin h cos d+cos h sin d, cos h cos d-sin h sin d) */
  return {x:vx*c+vz*s,z:vz*c-vx*s};
}
/** Ride lower in turn so wingtips stay submerged. */
export function turnHeightDrop(turnLoad:number,rollDeg:number):number{
  return clamp(turnLoad,0,1)*0.07+clamp(Math.abs(rollDeg)/44,0,1)*0.07;
}
