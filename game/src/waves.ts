/* Gerstner swell — identical parameters drive the GPU shader and CPU sampling.
   Long, clean, closely-aligned swell lines (58 m primary) so faces are readable
   and linkable, with small chop on top. `env` = how strongly each component
   follows the set/lull group envelope below.
   dir = travel direction, len = wavelength m, amp = amplitude m, q = steepness.
   c = phase speed m/s, deliberately NOT deep-water dispersion: that put the
   primary at 9.5 m/s (18.5 kn), faster than any foil here can cruise, so every
   face overtook the rider and dumped them out the back. Slowed reef-style to
   6.2 m/s (12 kn) — inside the foils' cruise range — a face can actually be
   stayed with: trim across it and the pocket holds. Smaller components are
   slowed less, so the face shape stays coherent instead of morphing away. */
import { areaWeights } from './areas';
/* shoal = how strongly each component grows/steepens over the reef break.
   mask = area-only component: 0 everywhere, 1 storm swell, 2 harbour
   wind chop, 3 paradise long swell (scaled by that area's weight,
   identical in the shader). */
export const WAVES: any =[
 {dx:-0.14,dz:-0.990,len:58,amp:0.92,q:0.40,env:0.88,c:6.2,shoal:1.00},
 {dx: 0.10,dz:-0.995,len:35,amp:0.36,q:0.36,env:0.78,c:5.7,shoal:0.85},
 {dx:-0.30,dz:-0.954,len:18,amp:0.15,q:0.30,env:0.46,c:4.9,shoal:0.55},
 {dx: 0.48,dz:-0.877,len: 9,amp:0.055,q:0.26,env:0.24,c:3.8,shoal:0.30,mask:0},
 /* storm-only long swell: massive faces at Storm Island */
 {dx:-0.20,dz:-0.980,len:88,amp:0.78,q:0.40,env:0.55,c:7.6,shoal:0,mask:1},
 /* harbour-only wind bumps travelling downwind (south-east) */
 {dx: 0.66,dz: 0.75,len:24,amp:0.32,q:0.34,env:0.15,c:5.2,shoal:0,mask:2},
 /* paradise-only long swell: big, clean, consistent (low env so sets
    barely modulate it), long period so faces run forever. Rotates
    with the reversal like the rest of the swell. */
 {dx:-0.12,dz:-0.993,len:115,amp:0.84,q:0.32,env:0.30,c:7.0,shoal:0,mask:3}
];
WAVES.forEach(function(w){ if(w.mask===undefined)w.mask=0; });
WAVES.forEach(function(w){
  const m=Math.hypot(w.dx,w.dz); w.dx/=m; w.dz/=m;
  w.k=2*Math.PI/w.len; w.omega=w.k*w.c;
  /* base direction (default swell, toward -Z) + live phase offset.
     The swell-reversal event rotates dx/dz from the base; phaseOff
     keeps the surface continuous at the rider while it turns. */
  w.bx=w.dx; w.bz=w.dz; w.phaseOff=0;
});
export const WAVE_AMP_SUM=WAVES.reduce(function(s,w){return s+(w.mask?0:w.amp);},0);

/* Sets and lulls: a wave-group envelope travelling at the group velocity
   (half the primary phase speed, as in deep water), so crests grow as they
   enter a set and fade into the lull behind it. Riding in, you overtake the
   group slowly and can link faces inside a set; pumping back out you meet
   the next set head-on. The lull floor is deliberately high (0.56, and the
   components above only partly follow the envelope): off the reef in a lull
   the swell used to flatten to 44% and the waves felt like they disappeared.
   A/B wave-field sampling: time spent near-flat (env<0.70) 54% -> 30%,
   offshore rideable-face time up, set crests barely bigger than before.
   On top of that, a BOMB set: a second, longer group envelope (380 m, so a
   pulse every ~2 minutes at a fixed spot, ~20 s of noticeably bigger waves)
   travelling at the same group velocity, adding up to +0.38 everywhere —
   offshore, channel and shoulders included, not just on the reef. A soft
   cap above 1.26 keeps a bomb landing on a set peak big but rideable
   instead of a monster. Identical maths in the ocean shader. */
export const SET: any ={dx:-0.14,dz:-0.990,bx:-0.14,bz:-0.990,groupLen:140,lull:0.56,peak:1.08,power:1.35,phase:0.9};
export const BOMB: any ={groupLen:380,gain:0.38,power:7,phase:40};
(function(){
  const m=Math.hypot(SET.dx,SET.dz); SET.dx/=m; SET.dz/=m; SET.bx=SET.dx; SET.bz=SET.dz;
  SET.kg=2*Math.PI/SET.groupLen;
  SET.cg=WAVES[0].omega/(2*WAVES[0].k); /* group velocity = phase speed / 2 */
  BOMB.kg=2*Math.PI/BOMB.groupLen;
})();
/* ---- swell direction + the reversal event ----
   Default swell travels toward -Z (offshore south -> home reef ->
   the five down-swell islands). Discovering the second-to-last
   island reverses it 180° so the final island (Foil Paradise)
   becomes a down-swell run; afterwards it's a persisted menu
   toggle. The turn is not a snap: direction rotates over ~6 s
   (through cross-swell) and every component's phase offset is
   adjusted each step so the surface height AT THE RIDER never
   jumps — far water reorganises, the water under your board
   doesn't teleport. Harbour wind bumps (mask 2) are local wind
   chop down the channel and do not rotate with the swell. */
export const swellDir={angle:0,target:0,reversed:false};
const SWELL_TURN_RATE=Math.PI/6; /* 180° in ~6 s */
function rotateDir(bx:number,bz:number,angle:number,out:{dx:number;dz:number}){
  const c=Math.cos(angle),sn=Math.sin(angle);
  out.dx=bx*c-bz*sn; out.dz=bx*sn+bz*c;
}
const _rot={dx:0,dz:0};
/* Wrap a phase into [-period/2, period/2). Every reversal step adds
   up to ~2x the rider's distance from origin to the raw phases;
   unwrapped they grow without bound over repeated toggles and
   float32 shader uniforms lose the fractional part that positions
   the sets. Wrapping by the exact period changes nothing sampled:
   wave phaseOff is radians (2pi), SET/BOMB phase is metres along
   the swell inside kg*(...+phase), so their periods are the group
   lengths. */
export function wrapPhase(v:number,period:number):number{
  return v-period*Math.round(v/period);
}
function applySwellAngle(angle:number,riderX:number,riderZ:number){
  for(const w of WAVES){
    if(w.mask===2)continue;
    rotateDir(w.bx,w.bz,angle,_rot);
    w.phaseOff=wrapPhase(
      w.phaseOff-w.k*((_rot.dx-w.dx)*riderX+(_rot.dz-w.dz)*riderZ),
      Math.PI*2);
    w.dx=_rot.dx; w.dz=_rot.dz;
  }
  rotateDir(SET.bx,SET.bz,angle,_rot);
  const ddx=_rot.dx-SET.dx,ddz=_rot.dz-SET.dz;
  SET.phase=wrapPhase(SET.phase-(ddx*riderX+ddz*riderZ),SET.groupLen);
  BOMB.phase=wrapPhase(BOMB.phase-(ddx*riderX+ddz*riderZ),BOMB.groupLen);
  SET.dx=_rot.dx; SET.dz=_rot.dz;
  swellDir.angle=angle;
}
/** Aim the swell at default (false) or reversed (true). With
 *  `instant` (boot / save load) it snaps with no transition. */
export function setSwellTarget(reversed:boolean,riderX=0,riderZ=0,instant=false){
  swellDir.reversed=reversed;
  swellDir.target=reversed?Math.PI:0;
  if(instant)applySwellAngle(swellDir.target,riderX,riderZ);
}
/** Advance the reversal rotation; call once per physics step.
 *  Returns true while still turning. */
export function updateSwellTransition(dt:number,riderX:number,riderZ:number):boolean{
  const diff=swellDir.target-swellDir.angle;
  if(Math.abs(diff)<1e-4)return false;
  const step=Math.sign(diff)*Math.min(Math.abs(diff),SWELL_TURN_RATE*dt);
  applySwellAngle(swellDir.angle+step,riderX,riderZ);
  return Math.abs(swellDir.target-swellDir.angle)>=1e-4;
}
/** Reef-band sign for breakFactor/shader: +1 default (reef south of
 *  home, z>0 offshore), -1 reversed (reef mirrors to the north
 *  shore, south becomes the lee/lagoon side). Follows the TARGET
 *  direction so the reef is settled by the time the turn finishes;
 *  amp changes are gradual in space, no surface jump. */
export function swellSign():number{return swellDir.reversed?-1:1;}
export function bombPulse(x,z,t){
  const psi=BOMB.kg*((SET.dx*x+SET.dz*z)-SET.cg*t+BOMB.phase);
  const c=0.5+0.5*Math.cos(psi);
  return Math.pow(c,BOMB.power);
}
export function setEnvelope(x,z,t){
  const psi=SET.kg*((SET.dx*x+SET.dz*z)-SET.cg*t+SET.phase);
  const c=0.5+0.5*Math.cos(psi);
  let e=SET.lull+(SET.peak-SET.lull)*Math.pow(c,SET.power)
       +BOMB.gain*bombPulse(x,z,t);
  if(e>1.26)e=1.26+0.22*(1-Math.exp(-(e-1.26)/0.22)); /* soft cap */
  return e;
}
/* d(envelope)/d(distance along swell travel), bomb + soft cap included */
export function setEnvelopeDeriv(x,z,t){
  const psi=SET.kg*((SET.dx*x+SET.dz*z)-SET.cg*t+SET.phase);
  const c=0.5+0.5*Math.cos(psi);
  let d=(SET.peak-SET.lull)*SET.power*Math.pow(Math.max(c,1e-6),SET.power-1)
       *(-0.5*Math.sin(psi))*SET.kg;
  const psiB=BOMB.kg*((SET.dx*x+SET.dz*z)-SET.cg*t+BOMB.phase);
  const cB=0.5+0.5*Math.cos(psiB);
  d+=BOMB.gain*BOMB.power*Math.pow(Math.max(cB,1e-6),BOMB.power-1)
    *(-0.5*Math.sin(psiB))*BOMB.kg;
  const e=SET.lull+(SET.peak-SET.lull)*Math.pow(c,SET.power)
       +BOMB.gain*Math.pow(cB,BOMB.power);
  if(e>1.26)d*=Math.exp(-(e-1.26)/0.22);
  return d;
}

/* Reef break / shoaling: swell travels toward -Z (the island). Offshore
   (z>205) waves are at full ocean size; crossing the reef band they grow and
   steepen (Gerstner q up), most at two peaks (x=-34 and x=44, marked by
   orange buoys) where the reef is shallowest. The reef is wide: shoaling
   starts 205 m out (was 150), the peaks are broader (28 m), and a low reef
   shelf (125 m wide, centred on the channel) lifts the whole frontage, so
   drifting off a peak onto a shoulder or into the channel no longer drops
   you off the reef into flat water — the old -8% off-peak penalty is gone
   too. Peaks stay special: amp x1.44 / steep x1.60 at a peak vs x1.14 /
   x1.29 in the channel and ~x1.00 far lateral. Inside the break (z<84
   falling to 58) the wave has broken: amplitude collapses into the lagoon
   (less completely than before) and whitewater marks the impact zone.
   Identical maths in the ocean vertex shader (uBreakA/B/C + gains). */
export const BREAK: any ={zOff:205,zReef:100,zFallTop:84,zFallBot:58,peakAx:-34,peakBx:44,
           peakW:28,peakB:0.92,shelfX:5,shelfW:125,shelfAmp:0.13};
export function smooth01(t){t=clamp01(t);return t*t*(3-2*t);}
export function clamp01(t){return t<0?0:(t>1?1:t);}
/* 2D locality of the home reef/lagoon: Gaussian across the frontage
   (x), full strength along the reef band, then a Gaussian falloff
   beyond |z|=230 m (the band ends at 205). The old gate was x-only,
   so the lagoon collapse ran in an infinite strip at x~5 — the
   whole northern ocean on that line (and the far south when the
   swell reversed) was flattened. Identical maths + gradient in the
   ocean vertex shader. */
export function reefLocality(x:number,z:number):number{
  const az=Math.max(Math.abs(z)-230,0);
  return Math.exp(-Math.pow((x-BREAK.shelfX)/240,2)-Math.pow(az/120,2));
}
export function breakFactor(x,z,out){
  const local=reefLocality(x,z);
  /* u = offshore-positive coordinate: mirrors the whole reef band to
     the north shore when the swell is reversed */
  const u=swellSign()*z;
  const shoal=smooth01((BREAK.zOff-u)/(BREAK.zOff-BREAK.zReef))*local;
  const fall=smooth01((BREAK.zFallTop-u)/(BREAK.zFallTop-BREAK.zFallBot))*local;
  const lagoon=1-0.52*fall;
  const ga=Math.exp(-Math.pow((x-BREAK.peakAx)/BREAK.peakW,2));
  const gb=BREAK.peakB*Math.exp(-Math.pow((x-BREAK.peakBx)/BREAK.peakW,2));
  const shelf=BREAK.shelfAmp*Math.exp(-Math.pow((x-BREAK.shelfX)/BREAK.shelfW,2));
  const peak=1-(1-ga)*(1-gb)*(1-shelf);
  /* shoaling gain fades inside the fall: broken water dissipates, so the
     lagoon stays mellow even though the reef in front of it is bigger */
  const amp=lagoon*(1+shoal*(-0.02+0.46*peak)*(1-0.65*fall));
  let steep=1+shoal*(0.12+0.48*peak)*(1-0.55*fall);
  let white=4*fall*(1-fall)*(0.22+0.78*peak);
  /* ---- areas (identical maths in the ocean vertex shader) ----
     storm: much bigger + steeper, whitewater everywhere;
     sunset: bigger + steeper reef faces; harbour: swell knocked down
     so the wind bumps (masked component) are the ride; lake: flat;
     paradise: bigger but SMOOTHER (steep eased down, whitewater low)
     so the long masked swell reads clean, not stormy. */
  areaWeights(x,z,out);
  /* areaAmp applies to every unmasked component (via maskScale), unlike
     amp above which is shoal-weighted — the lake must flatten even the
     low-shoal chop, and storm swell must grow the whole spectrum */
  /* difficulty pass: storm/sunset/paradise faces grow a step (storm
     most, paradise least — it stays the reward, just not a farm);
     harbour knock-down and lake flatness unchanged, so early areas
     stay forgiving. Identical constants in the ocean shader. */
  out.areaAmp=(1+out.storm*0.82+out.sunset*0.42+out.paradise*0.36)*(1-out.harbour*0.55)*(1-out.lake*0.93);
  steep*= (1+out.storm*0.62+out.sunset*0.38)*(1-out.lake*0.45)*(1-out.paradise*0.05);
  /* sunset whitewater scales with the sunset weight itself: `peak`
     is the HOME reef peak factor (~0 at x=-720), so sunset*peak was
     always ~0 and Sunset Reef never showed broken water */
  white=Math.min(1,white+out.storm*0.52+out.sunset*0.24+out.paradise*0.12);
  out.amp=amp; out.steep=steep;
  out.peak=peak; out.shoal=shoal; out.fall=fall;
  out.zone=shoal*(1-fall);            /* on the reef band */
  out.peakZone=out.zone*peak;         /* at a shallow peak */
  out.white=white;                    /* broken whitewater */
  return out;
}
export const _brk={amp:1,steep:1,peak:0,shoal:0,fall:0,zone:0,peakZone:0,white:0,
  storm:0,sunset:0,harbour:0,lake:0,paradise:0,areaAmp:1};

/** Area-masked component scale: storm swell / harbour chop only exist
 *  inside their area weights. Mirrored in the vertex shader. */
export function maskScale(w:any,brk:any):number{
  return w.mask===1?brk.storm:(w.mask===2?brk.harbour:
         (w.mask===3?brk.paradise:brk.areaAmp));
}
/* CPU wave sampling: invert the Gerstner horizontal displacement (fixed-point,
   3 iterations) so height matches the displaced surface the shader draws.
   Amplitude of each component is scaled by mix(1, envelope, env) and by the
   reef-break shoaling factor, exactly as in the vertex shader. */
export function waveHeight(x,z,t){
  let ox=x,oz=z,i,w,ph,dx,dz,E,scale,es;
  for(i=0;i<3;i++){
    E=setEnvelope(ox,oz,t); breakFactor(ox,oz,_brk);
    dx=0;dz=0;
    for(let j=0;j<WAVES.length;j++){w=WAVES[j];
      es=1-w.env+w.env*E;
      scale=es*(1+(_brk.amp-1)*w.shoal)*maskScale(w,_brk);
      ph=w.k*(w.dx*ox+w.dz*oz)-w.omega*t+w.phaseOff;
      const c=w.q*(1+(_brk.steep-1)*w.shoal)*w.amp*scale*Math.cos(ph);
      dx+=w.dx*c; dz+=w.dz*c;
    }
    ox=x-dx; oz=z-dz;
  }
  E=setEnvelope(ox,oz,t); breakFactor(ox,oz,_brk);
  let h=0;
  for(i=0;i<WAVES.length;i++){w=WAVES[i];
    es=1-w.env+w.env*E;
    scale=es*(1+(_brk.amp-1)*w.shoal)*maskScale(w,_brk);
    h+=w.amp*scale*Math.sin(w.k*(w.dx*ox+w.dz*oz)-w.omega*t+w.phaseOff);
  }
  return h;
}
export function waveSlope(x,z,t,out){
  const e=0.8;
  out.x=(waveHeight(x+e,z,t)-waveHeight(x-e,z,t))/(2*e);
  out.z=(waveHeight(x,z+e,t)-waveHeight(x,z-e,t))/(2*e);
  return out;
}
/* Orbital water velocity at a point depth d below the surface (d<=0). */
export function waveVelocity(x,z,t,depth,out){
  out.set(0,0,0);
  const E=setEnvelope(x,z,t); breakFactor(x,z,_brk);
  const dEdt=-SET.cg*setEnvelopeDeriv(x,z,t); /* envelope sweeps past at cg */
  for(let i=0;i<WAVES.length;i++){const w=WAVES[i];
    const scale=(1-w.env+w.env*E)*(1+(_brk.amp-1)*w.shoal)*maskScale(w,_brk);
    const ph=w.k*(w.dx*x+w.dz*z)-w.omega*t+w.phaseOff;
    const att=Math.exp(Math.max(-2.5,w.k*depth));
    const uh=w.q*(1+(_brk.steep-1)*w.shoal)*w.amp*scale*w.omega*Math.sin(ph)*att;
    out.x+=w.dx*uh; out.z+=w.dz*uh;
    out.y+=(-w.amp*scale*w.omega*Math.cos(ph)
            +w.env*dEdt*w.amp*Math.sin(ph))*att;
  }
  return out;
}