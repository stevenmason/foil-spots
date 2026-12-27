/* Ride-height / anti-breach control.
 *
 * Why the foil kept jumping out (flat-water replica sim, 120 Hz,
 * perfect pumping): the old equilibrium sat at ~1.00-1.04 m board
 * clearance on every foil — foil only 1-5 cm under the surface —
 * because pump lift boost (+26%), pump pitch-up (+2.8 deg), pump
 * thrust's vertical component and a height assist capped at
 * 5.6 deg of pitch-down could not counter lift growing with
 * speed^2 at a fixed +4 deg trim. Worse, the assist switched OFF
 * once submersion fell below 0.35, exactly when it was needed,
 * and lift stayed at 100% until the foil was 12 cm from the
 * surface. Any trough, wave slope, banked wing tip or the visual
 * pump bob (+7 cm, render-only) then poked it out.
 *
 * Fixes, all asymmetric toward staying in the water:
 * - assist gains/clamp much stronger when high or rising, and it
 *   stays on while breaching (only low speed / big air disable it);
 * - speed trim goes negative at speed instead of stopping at 0;
 * - lift fades from 28 cm depth (ventilation), so rising toward
 *   the surface is self-limiting, and total lift is capped;
 * - pump lift/pitch-up fade with speed and height, so pumping
 *   fast or already high drives forward, not up;
 * - player pitch-up authority and target height fade near the
 *   surface, so holding "up" cannot park the foil out of the water.
 * Sim A/B (20 s, pump/glide, 6-12 m/s, all foils): max clearance
 * 1.00-1.04 -> 0.87-0.93 m, min foil depth 0.01-0.05 -> 0.12-0.18 m,
 * time at submersion<0.35 up to 10.3 s -> 0, low-speed pump-up
 * and end speed unchanged or better. */
import { WEIGHT } from './config';

const clamp=(v:number,a:number,b:number)=>v<a?a:(v>b?b:v);

/** Lift fraction vs foil depth (m below surface, negative = out).
 *  Full lift from 28 cm down, fading to zero just above surface. */
export function submersionFactor(depth:number):number{
  return clamp((depth+0.02)/0.30,0,1);
}

/** Total lift cap: enough for a hard carve (1/cos44 = 1.39) plus
 *  pump, not enough to launch off a face or a pump pulse. */
export const LIFT_CAP=WEIGHT*1.65;
export function capLift(lift:number):number{
  return Math.min(lift,LIFT_CAP);
}

/** Pitch trim vs speed: nose-up help near stall, nose-down trim
 *  as speed builds so lift ~speed^2 does not climb the mast. */
export function speedTrimDeg(speedH:number):number{
  return clamp((6.5-speedH)*0.55,-3.4,4);
}

/** Sweet-spot clearance: pitch-up input raises it, but never to
 *  mast length — holding up used to target 1.06 m, foil out. */
export function sweetClearance(onWave:number,pitchInput:number):number{
  return Math.min(0.72-onWave*0.11+pitchInput*0.34,0.86);
}

/** Height-assist pitch-down (deg, subtracted from pitch target).
 *  Stronger when high/rising; player input only partly overrides;
 *  NOT disabled by low submersion — that is the breach it must fix. */
export function heightAssistDeg(clearance:number,clearanceVel:number,
    sweet:number,onWave:number,pitchInput:number,
    speedH:number,stallSpeed:number):number{
  if(speedH<stallSpeed*0.8||clearance>1.85)return 0;
  const err=clearance-sweet;
  const kp=err>0?5.2:3.4;
  const kd=clearanceVel>0?2.0:1.15;
  let assist=clamp((err*kp+clearanceVel*kd)*(1+onWave*0.75),-6.8,9.5);
  if(Math.abs(pitchInput)>0.05)assist*=0.75;
  return assist;
}

/** Player pitch-up authority (deg) fading near the surface. */
export function pitchInputDeg(pitchInput:number,clearance:number):number{
  return pitchInput*6.5*clamp((1.02-clearance)/0.35,0.15,1);
}

/** Pump lift boost fraction: full at stall-rescue speed/height,
 *  fading when fast or already high. */
export function pumpLiftBoost(prof:number,quality:number,
    speedH:number,clearance:number):number{
  const pumpFade=clamp(1-Math.max(0,speedH-6)*0.13,0.35,1);
  return 0.26*prof*quality*pumpFade*clamp((0.95-clearance)/0.35,0.15,1);
}

/** Pump pitch oscillation (deg): dip then drive; the drive's
 *  pitch-up fades at speed/height so it cannot breach the foil. */
export function pumpPitchOscDeg(ph:number,quality:number,
    speedH:number,clearance:number):number{
  let osc=(ph<0.3?-2.2*(1-ph/0.3):2.8*Math.sin((ph-0.3)/0.7*Math.PI))*quality;
  if(osc>0)osc*=clamp(1-Math.max(0,speedH-7)*0.12,0.35,1)
    *clamp((1.0-clearance)/0.4,0.2,1);
  return osc;
}
