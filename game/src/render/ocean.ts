import * as THREE from 'three';
import { FOG_COLOR, camera, scene } from './scene';
import { BOMB, BREAK, SET, WAVES, WAVE_AMP_SUM, swellSign } from '../waves';
import { AREAS } from '../areas';

/* ============================== OCEAN ============================== */
export function waveUniforms(){
  const arr=[];
  for(let i=0;i<WAVES.length;i++){const w=WAVES[i];
    arr.push(new THREE.Vector4(w.dx,w.dz,w.k,w.amp));}
  const arr2=[];
  for(let i=0;i<WAVES.length;i++){const w=WAVES[i];
    arr2.push(new THREE.Vector4(w.omega,w.q,w.env,w.shoal));}
  const masks=WAVES.map(function(w){return w.mask;});
  return {dirKamp:arr,omQ:arr2,masks:masks};
}
export const wu=waveUniforms();
export const oceanUniforms: Record<string,{value:any}> = {
  uTime:{value:0},
  uWaves:{value:wu.dirKamp},
  uWave2:{value:wu.omQ},
  uMask:{value:wu.masks}, /* per-component area mask: 0/1 storm/2 harbour/3 paradise */
  /* area zones x,z,r — mirrors AREAS in areas.ts (storm,sunset,harbour,lake,paradise) */
  uAreas:{value:AREAS.map(function(a){return new THREE.Vector4(a.x,a.z,a.r,0);})},
  /* set envelope: dx,dz,kg,cg and lull,peak,power,phase — mirrors SET in JS */
  uSet:{value:new THREE.Vector4(SET.dx,SET.dz,SET.kg,SET.cg)},
  uSet2:{value:new THREE.Vector4(SET.lull,SET.peak,SET.power,SET.phase)},
  /* bomb set: kg,gain,power,phase — mirrors BOMB in JS (soft cap 1.26/0.22
     is hardcoded in both setEnvelope() and the vertex shader) */
  uBomb:{value:new THREE.Vector4(BOMB.kg,BOMB.gain,BOMB.power,BOMB.phase)},
  /* reef break: zOff,zReef,zFallTop,zFallBot, peakAx,peakBx,peakW,peakB and
     shelfX,shelfW,shelfAmp — mirrors BREAK in JS; gains match breakFactor() */
  uBreakA:{value:new THREE.Vector4(BREAK.zOff,BREAK.zReef,BREAK.zFallTop,BREAK.zFallBot)},
  uBreakB:{value:new THREE.Vector4(BREAK.peakAx,BREAK.peakBx,BREAK.peakW,BREAK.peakB)},
  uBreakC:{value:new THREE.Vector4(BREAK.shelfX,BREAK.shelfW,BREAK.shelfAmp,1)},
  /* per-component phase offset (swell-reversal continuity) */
  uPhase:{value:WAVES.map(function(){return 0;})},
  uSunDir:{value:new THREE.Vector3(-0.45,0.62,0.3).normalize()},
  uCamPos:{value:camera.position},
  uFogColor:{value:FOG_COLOR},
  uFogDensity:{value:0.0016},
  /* reference crest height: set crests read bright/foamy, lull crests muted */
  uAmpSum:{value:WAVE_AMP_SUM*0.92},
  uSpeedK:{value:0}, /* 0..1 rider speed: surface detail flows faster */
  uDetail:{value:1}  /* 1 = full micro-normal/caustic/foam detail; adaptive
                        quality drops this on phones that cannot hold frame */
};
/** Push live swell direction into the shader: wave dirs, phase
 *  offsets, set-envelope dir and reef-band sign. Called every frame
 *  (a handful of uniform writes) so the ~6 s reversal rotation and
 *  menu toggles are reflected without event wiring. CPU sampling in
 *  waves.ts reads the same values — the match is the point. */
export function syncOceanSwell(){
  const dirs=oceanUniforms.uWaves.value;
  const phases=oceanUniforms.uPhase.value;
  for(let i=0;i<WAVES.length;i++){
    dirs[i].x=WAVES[i].dx; dirs[i].y=WAVES[i].dz;
    phases[i]=WAVES[i].phaseOff;
  }
  oceanUniforms.uSet.value.x=SET.dx;
  oceanUniforms.uSet.value.y=SET.dz;
  /* envelope phases move during the reversal (continuity at the
     rider) — without these the shader's set/bomb bands sat at the
     pre-turn phase while CPU sampling used the new one */
  oceanUniforms.uSet2.value.w=SET.phase;
  oceanUniforms.uBomb.value.w=BOMB.phase;
  oceanUniforms.uBreakC.value.w=swellSign();
}
export const oceanVertexShader=[
   'uniform float uTime;',
   'uniform vec4 uWaves[7];',   /* dx,dz,k,amp */
   'uniform vec4 uWave2[7];',   /* omega,q,env,shoal */
   'uniform float uMask[7];',
   'uniform vec4 uAreas[5];',   /* area x,z,r,- */
   'uniform vec4 uSet;',        /* dx,dz,kg,cg */
   'uniform vec4 uSet2;',       /* lull,peak,power,phase */
   'uniform vec4 uBomb;',       /* kg,gain,power,phase */
   'uniform vec4 uBreakA;',     /* zOff,zReef,zFallTop,zFallBot */
   'uniform vec4 uBreakB;',     /* peakAx,peakBx,peakW,peakB */
   'uniform vec4 uBreakC;',     /* shelfX,shelfW,shelfAmp,swellSign */
   'uniform float uPhase[7];',  /* per-component phase offset */
   'uniform vec2 uSkirtCenter;', /* near-ocean centre xz (far layer only) */
   'uniform float uSkirtHalf;',  /* near-ocean half size */
   'uniform float uSkirtDepth;', /* 0 = near layer; >0 sinks under it */
   'varying vec3 vWorld; varying vec3 vNormal; varying float vH; varying float vSteep; varying float vEnv;',
   'varying float vAmp; varying float vPeakZone; varying float vWhite;',
   'varying float vJac; varying vec3 vReef;', /* Jacobian + shoal,fall,peak */
   'varying vec4 vArea;', /* storm,sunset,harbour,lake weights */
   'varying float vParadise;',
   'float s01(float t){ t=clamp(t,0.0,1.0); return t*t*(3.0-2.0*t); }',
   /* gradient (d/dx, d/dz) of an area zone weight s01((r-d)/(0.45r)) */
   'vec2 zoneGrad(vec2 p,vec4 area){ vec2 rel=p-area.xy;',
   ' float d=max(length(rel),1e-4);',
   ' float t=clamp((area.z-d)/(area.z*0.45),0.0,1.0);',
   ' return (6.0*t*(1.0-t)*(-1.0/(area.z*0.45)))*(rel/d); }',
   'void main(){',
   ' vec4 wp=modelMatrix*vec4(position,1.0);',
   ' vec3 p=wp.xyz;',
   /* set/lull group envelope — identical maths to setEnvelope() in JS */
   ' float psi=uSet.z*((dot(uSet.xy,p.xz))-uSet.w*uTime+uSet2.w);',
   ' float ec=0.5+0.5*cos(psi);',
   /* bomb set + soft cap — identical to setEnvelope() in JS */
   ' float psiB=uBomb.x*((dot(uSet.xy,p.xz))-uSet.w*uTime+uBomb.w);',
   ' float ecB=0.5+0.5*cos(psiB);',
   ' float envRaw=uSet2.x+(uSet2.y-uSet2.x)*pow(ec,uSet2.z)+uBomb.y*pow(ecB,uBomb.z);',
   ' float env=envRaw>1.26?1.26+0.22*(1.0-exp(-(envRaw-1.26)/0.22)):envRaw;',
   ' float dEds=(uSet2.y-uSet2.x)*uSet2.z*pow(max(ec,1e-6),uSet2.z-1.0)*(-0.5*sin(psi))*uSet.z',
   '           +uBomb.y*uBomb.z*pow(max(ecB,1e-6),uBomb.z-1.0)*(-0.5*sin(psiB))*uBomb.x;',
   ' if(envRaw>1.26)dEds*=exp(-(envRaw-1.26)/0.22);',
   /* reef-break shoaling — identical maths to breakFactor() in JS, plus its
      spatial gradient so normals/steepness include the wave standing up.
      shoal/fall are s01(t)*reefLocal, so their gradients carry reefLocal
      (z terms) and d(reefLocal)/dx (x terms) — both were missing, which
      tilted normals as if the reef extended infinitely sideways. */
   /* 2D locality, identical to reefLocality() in waves.ts: full
      along the reef band (|z|<=230), Gaussian falloff beyond, so
      the lagoon collapse is a place, not an infinite x~5 strip */
   ' float reefAz=max(abs(p.z)-230.0,0.0);',
   ' float reefLocal=exp(-pow((p.x-uBreakC.x)/240.0,2.0)-pow(reefAz/120.0,2.0));',
   ' float dReefLocalDx=reefLocal*(-2.0*(p.x-uBreakC.x)/(240.0*240.0));',
   ' float dReefLocalDz=reefLocal*(-2.0*reefAz/(120.0*120.0))*sign(p.z);',
   ' float reefU=uBreakC.w*p.z;', /* offshore-positive, mirrors with swell */
   ' float tShoal=clamp((uBreakA.x-reefU)/(uBreakA.x-uBreakA.y),0.0,1.0);',
   ' float sShoal=s01(tShoal);',
   ' float shoal=sShoal*reefLocal;',
   ' float dShoalDx=sShoal*dReefLocalDx;',
   ' float dShoalDz=sShoal*dReefLocalDz+reefLocal*6.0*tShoal*(1.0-tShoal)*(-uBreakC.w/(uBreakA.x-uBreakA.y));',
   ' float tFall=clamp((uBreakA.z-reefU)/(uBreakA.z-uBreakA.w),0.0,1.0);',
   ' float sFall=s01(tFall);',
   ' float fall=sFall*reefLocal;',
   ' float dFallDx=sFall*dReefLocalDx;',
   ' float dFallDz=sFall*dReefLocalDz+reefLocal*6.0*tFall*(1.0-tFall)*(-uBreakC.w/(uBreakA.z-uBreakA.w));',
   ' float lagoon=1.0-0.52*fall;',
   ' float ga=exp(-pow((p.x-uBreakB.x)/uBreakB.z,2.0));',
   ' float gb=uBreakB.w*exp(-pow((p.x-uBreakB.y)/uBreakB.z,2.0));',
   ' float shelf=uBreakC.z*exp(-pow((p.x-uBreakC.x)/uBreakC.y,2.0));',
   ' float peak=1.0-(1.0-ga)*(1.0-gb)*(1.0-shelf);',
   ' float dGaDx=ga*(-2.0*(p.x-uBreakB.x)/(uBreakB.z*uBreakB.z));',
   ' float dGbDx=gb*(-2.0*(p.x-uBreakB.y)/(uBreakB.z*uBreakB.z));',
   ' float dShelfDx=shelf*(-2.0*(p.x-uBreakC.x)/(uBreakC.y*uBreakC.y));',
   ' float dPeakDx=(1.0-gb)*(1.0-shelf)*dGaDx+(1.0-ga)*(1.0-shelf)*dGbDx',
   '              +(1.0-ga)*(1.0-gb)*dShelfDx;',
   ' float ampGain=-0.02+0.46*peak;',
   ' float gainFade=1.0-0.65*fall;',
   ' float ampMult=lagoon*(1.0+shoal*ampGain*gainFade);',
   ' float steepMult=1.0+shoal*(0.12+0.48*peak)*(1.0-0.55*fall);',
   /* area weights + multipliers — identical maths to breakFactor() */
   ' vec4 areaW;',
   ' for(int ai=0;ai<4;ai++){',
   '   float ad=length(p.xz-uAreas[ai].xy);',
   '   areaW[ai]=s01((uAreas[ai].z-ad)/(uAreas[ai].z*0.45));',
   ' }',
   ' float pd=length(p.xz-uAreas[4].xy);',
   ' float paradiseW=s01((uAreas[4].z-pd)/(uAreas[4].z*0.45));',
   ' float areaAmp=(1.0+areaW.x*0.82+areaW.y*0.42+paradiseW*0.36)*(1.0-areaW.z*0.55)*(1.0-areaW.w*0.93);',
   ' steepMult*=(1.0+areaW.x*0.62+areaW.y*0.38)*(1.0-areaW.w*0.45)*(1.0-paradiseW*0.05);',
   ' vArea=areaW; vParadise=paradiseW;',
   /* gradients of the area weights and of areaAmp (product rule), so
      normals tilt where waves grow into storm/sunset or die into the
      lake/harbour instead of only where the phase term tilts them */
   ' vec2 dStormW=zoneGrad(p.xz,uAreas[0]);',
   ' vec2 dSunsetW=zoneGrad(p.xz,uAreas[1]);',
   ' vec2 dHarbourW=zoneGrad(p.xz,uAreas[2]);',
   ' vec2 dLakeW=zoneGrad(p.xz,uAreas[3]);',
   ' vec2 dParadiseW=zoneGrad(p.xz,uAreas[4]);',
   ' vec2 dAreaAmp=(0.82*dStormW+0.42*dSunsetW+0.36*dParadiseW)*(1.0-areaW.z*0.55)*(1.0-areaW.w*0.93)',
   '   +(1.0+areaW.x*0.82+areaW.y*0.42+paradiseW*0.36)*(-0.55*dHarbourW)*(1.0-areaW.w*0.93)',
   '   +(1.0+areaW.x*0.82+areaW.y*0.42+paradiseW*0.36)*(1.0-areaW.z*0.55)*(-0.93*dLakeW);',
   /* full gradient of ampMult=lagoon*(1+shoal*ampGain*gainFade):
      lagoon/gainFade move with fall, ampGain with peak, shoal with
      both reefLocal (x) and the reef band (z) */
   ' float ampInner=1.0+shoal*ampGain*gainFade;',
   ' float dAmpDx=(-0.52*dFallDx)*ampInner',
   '   +lagoon*(dShoalDx*ampGain*gainFade+shoal*0.46*dPeakDx*gainFade',
   '            +shoal*ampGain*(-0.65*dFallDx));',
   ' float dAmpDz=(-0.52*dFallDz)*ampInner',
   '   +lagoon*(dShoalDz*ampGain*gainFade+shoal*ampGain*(-0.65*dFallDz));',
   ' float dhx=0.0; float dhz=0.0; float h=0.0; float envSin=0.0; float shoalSin=0.0;',
   ' float mSin0=0.0; float mSin1=0.0; float mSin2=0.0; float mSin3=0.0;',
   /* Gerstner Jacobian accumulators: where horizontal displacement pinches
      the surface (det -> low) the crest is compressing and about to foam */
   ' float jxx=0.0; float jxz=0.0; float jzz=0.0;',
   ' for(int i=0;i<7;i++){',
   '   vec2 d=uWaves[i].xy; float k=uWaves[i].z; float a=uWaves[i].w;',
   '   float om=uWave2[i].x; float q=uWave2[i].y; float ew=uWave2[i].z; float sw=uWave2[i].w;',
   '   float es=1.0-ew+ew*env;',
   '   float mScale=uMask[i]<0.5?areaAmp:(uMask[i]<1.5?areaW.x:(uMask[i]<2.5?areaW.z:paradiseW));',
   '   float shoalFactor=1.0+(ampMult-1.0)*sw;',
   '   float scale=es*shoalFactor*mScale;',
   '   float qe=q*(1.0+(steepMult-1.0)*sw);',
   '   float ph=k*dot(d,p.xz)-om*uTime+uPhase[i];',
   '   float s=sin(ph); float c=cos(ph);',
   '   p.x+=d.x*qe*a*scale*c; p.z+=d.y*qe*a*scale*c; p.y+=a*scale*s; h+=a*scale*s;',
   '   dhx+=a*scale*k*d.x*c; dhz+=a*scale*k*d.y*c;',
   '   float jc=qe*a*scale*k*s;',
   '   jxx-=jc*d.x*d.x; jxz-=jc*d.x*d.y; jzz-=jc*d.y*d.y;',
   /* amplitude-gradient coefficients: h_i = a*es*shoalFactor*mScale*s,
      so d(h)/d(env) carries shoalFactor*mScale, d(h)/d(ampMult)
      carries mScale, and d(h)/d(mScale) is accumulated per mask type
      (areaAmp / storm weight / harbour weight gradients differ).
      envSin/shoalSin previously omitted mScale (and shoalFactor),
      understating the tilt wherever an area scaled the waves. */
   '   envSin+=ew*a*s*shoalFactor*mScale;',
   '   shoalSin+=a*es*sw*s*mScale;',
   '   float mCoeff=a*es*shoalFactor*s;',
   '   if(uMask[i]<0.5)mSin0+=mCoeff;',
   '   else if(uMask[i]<1.5)mSin1+=mCoeff;',
   '   else if(uMask[i]<2.5)mSin2+=mCoeff;',
   '   else mSin3+=mCoeff;',
   ' }',
   /* envelope + shoaling + area gradients tilt the surface where a set
      is growing/fading, where the wave stands up over the reef, and
      where area weights scale the whole spectrum */
   ' dhx+=envSin*dEds*uSet.x+shoalSin*dAmpDx',
   '     +mSin0*dAreaAmp.x+mSin1*dStormW.x+mSin2*dHarbourW.x+mSin3*dParadiseW.x;',
   ' dhz+=envSin*dEds*uSet.y+shoalSin*dAmpDz',
   '     +mSin0*dAreaAmp.y+mSin1*dStormW.y+mSin2*dHarbourW.y+mSin3*dParadiseW.y;',
   ' vH=h; vEnv=env; vSteep=length(vec2(dhx,dhz));',
   ' vAmp=ampMult; vPeakZone=shoal*(1.0-fall)*peak;',
   /* sunset term scales with the sunset weight, not the home-reef
      `peak` factor (~0 at Sunset Reef) — matches breakFactor() */
   ' vWhite=min(1.0,4.0*fall*(1.0-fall)*(0.22+0.78*peak)+areaW.x*0.52+areaW.y*0.24+paradiseW*0.12);',
   ' vJac=(1.0+jxx)*(1.0+jzz)-jxz*jxz;',
   ' vReef=vec3(shoal,fall,peak);',
   ' vNormal=normalize(vec3(-dhx,1.0,-dhz));',
   /* far-layer skirt: dive smoothly below the near surface inside its
      footprint so coarse far triangles can never poke through a trough.
      Inside-distance is measured on the undisplaced grid position. */
   ' if(uSkirtDepth>0.0){',
   '   vec2 rel=abs(wp.xz-uSkirtCenter);',
   '   float inside=uSkirtHalf-max(rel.x,rel.y);',
   '   p.y-=uSkirtDepth*s01(inside/22.0);',
   ' }',
   ' vWorld=p;',
   ' gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);',
   '}'].join('\n');
export const oceanFragmentShader=[
   'uniform vec3 uSunDir; uniform vec3 uCamPos; uniform float uTime; uniform float uSpeedK;',
   'uniform vec3 uFogColor; uniform float uFogDensity; uniform float uAmpSum; uniform float uDetail;',
   'uniform vec4 uSet;',
   'varying vec3 vWorld; varying vec3 vNormal; varying float vH; varying float vSteep; varying float vEnv;',
   'varying float vAmp; varying float vPeakZone; varying float vWhite;',
   'varying float vJac; varying vec3 vReef; varying vec4 vArea; varying float vParadise;',
   'float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }',
   'float vnoise(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);',
   ' return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x),',
   '            mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x),f.y); }',
   /* Worley F1 for lacy foam: bubbles/holes instead of a solid white cap */
   'float worley(vec2 p){ vec2 ip=floor(p); vec2 fp=fract(p); float f1=8.0;',
   ' for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){',
   '  vec2 g=vec2(float(i),float(j));',
   '  vec2 o=vec2(hash(ip+g),hash(ip+g+19.19));',
   '  vec2 r=g+o-fp; f1=min(f1,dot(r,r)); }',
   ' return sqrt(f1); }',
   /* same gradient as the sky dome, so Fresnel reflection matches the sky */
   'vec3 skyColor(vec3 dir){',
   ' float h=clamp(dir.y,-0.08,1.0);',
   ' vec3 col=mix(vec3(0.78,0.93,0.97),vec3(0.30,0.72,0.92),smoothstep(0.0,0.22,h));',
   ' col=mix(col,vec3(0.08,0.45,0.82),smoothstep(0.2,0.75,h));',
   ' float s=max(dot(normalize(dir),uSunDir),0.0);',
   ' col+=vec3(1.0,0.85,0.55)*pow(s,240.0)*1.6;',
   ' col+=vec3(1.0,0.8,0.5)*pow(s,8.0)*0.16;',
   ' return col; }',
   /* analytic seabed depth (m) under the surface point: deep offshore,
      shallow over the reef peaks, turquoise lagoon, shelving to every
      island shore. Drives Beer-Lambert depth colour, shoreline foam
      and lagoon caustics. Shading only — physics never reads this. */
   'float seabedDepth(vec2 p){',
   ' float depth=17.0;',
   ' float shoal=vReef.x; float fall=vReef.y; float peak=vReef.z;',
   ' float local=exp(-pow((p.x-5.0)/185.0,2.0)',
   '                -pow(max(abs(p.y)-230.0,0.0)/120.0,2.0));',
   ' float reefDepth=mix(8.0,3.1,peak);',
   ' depth=mix(depth,reefDepth,shoal*(1.0-fall)*local);',
   ' float lagoonMask=local*smoothstep(-110.0,0.0,p.y);',
   ' depth=mix(depth,mix(6.8,4.4,peak),fall*lagoonMask);',
   ' depth=min(depth,clamp((length(p)-22.5)*0.28,0.0,17.0));',
   /* discoverable island shores (mirrors islands.ts layout) */
   ' depth=min(depth,clamp((length(p-vec2(430.0,-380.0))-27.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(-520.0,-260.0))-32.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(950.0,-620.0))-36.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(-980.0,-760.0))-40.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(1550.0,-350.0))-48.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(1250.0,1550.0))-108.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(-1450.0,1750.0))-58.0)*0.28,0.0,17.0));',
   /* area shores: sunset islet, harbour headlands, lake ring */
   ' depth=min(depth,clamp((length(p-vec2(-790.0,95.0))-24.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(560.0,880.0))-68.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((length(p-vec2(980.0,560.0))-76.0)*0.28,0.0,17.0));',
   ' depth=min(depth,clamp((abs(length(p-vec2(-180.0,980.0))-265.0)-18.0)*0.28,0.0,17.0));',
   ' return depth; }',
   'void main(){',
   ' float hn=clamp(vH/uAmpSum*0.5+0.5,0.0,1.0);',
   ' float dist=length(uCamPos-vWorld);',
   /* depth colour (Beer-Lambert): red dies first, so sand shallows read
      pale turquoise, reef/lagoon emerald-teal, offshore deep blue. A
      crest is thinner water, so it lightens over the same seabed. */
   ' float depth=seabedDepth(vWorld.xz);',
   /* smooth max(vH,0): a hard kink here drew a faint contour line along
      the zero-crossing of every face where crest lightening switched on */
   ' float hPos=0.5*(vH+sqrt(vH*vH+0.02));',
   ' float effDepth=max(depth-hPos*0.85,0.12);',
   ' vec3 absorb=vec3(0.42,0.155,0.082);',
   ' vec3 trans=exp(-effDepth*absorb);',
   ' float patchN=vnoise(vWorld.xz*0.07);',
   ' vec3 bottom=mix(vec3(0.78,0.73,0.52),vec3(0.16,0.40,0.34),',
   '                 clamp(vPeakZone*1.15,0.0,1.0));',
   ' bottom*=0.82+0.36*patchN;',
   ' vec3 scatter=mix(vec3(0.03,0.56,0.62),vec3(0.008,0.30,0.52),',
   '                  1.0-exp(-effDepth*0.13));',
   ' vec3 col=mix(bottom*trans*1.28,scatter,clamp(1.0-trans.g,0.0,1.0));',
   ' col=mix(col,vec3(0.35,0.90,0.88),smoothstep(0.72,1.0,hn)*0.42);',
   /* face shading: the rideable front face (normal tilted along swell travel)
      reads bright emerald, the back reads deep navy — from behind/above you
      can see at a glance whether you are on the face, and pick the next one.
      Steeper (reef/set) faces saturate harder, so big waves advertise. */
   ' float face=clamp(dot(vNormal.xz,uSet.xy)*2.8,-1.0,1.0);',
   ' float faceAmt=smoothstep(0.05,0.85,face);',
   ' col=mix(col,vec3(0.04,0.80,0.72),faceAmt*0.58);',
   ' col=mix(col,vec3(0.01,0.70,0.48),faceAmt*smoothstep(0.10,0.26,vSteep)*0.55);',
   ' col=mix(col,vec3(0.005,0.20,0.44),smoothstep(0.05,0.85,-face)*0.52);',
   /* reef peaks read as richer emerald water even between waves, so the
      shallow spots are findable from offshore; lagoon reads pale/calm */
   ' col=mix(col,vec3(0.02,0.62,0.58),vPeakZone*0.30);',
   ' col=mix(col,vec3(0.30,0.78,0.80),(1.0-smoothstep(0.45,0.85,vAmp))*0.22);',
   /* set water reads richer, lull water paler — the band is visible ahead */
   ' col=mix(col,col*vec3(0.82,1.03,1.06),smoothstep(0.80,1.25,vEnv)*0.55);',
   ' col=mix(col,vec3(0.25,0.72,0.78),(1.0-smoothstep(0.50,0.78,vEnv))*0.16);',
   /* lagoon caustics: ridged-noise light webs on the shallow floor,
      strongest at 1.5-5 m, fading with depth and distance so the
      horizon never boils. Two scrolling layers at full detail. */
   ' float shallowK=exp(-depth*0.30)*smoothstep(0.25,1.4,depth)',
   '               *exp(-dist*0.016);',
   ' if(shallowK>0.02){',
   '   vec2 cp=vWorld.xz*1.15;',
   '   float cn=vnoise(cp+vec2(uTime*0.45,-uTime*0.32));',
   '   float ca=pow(1.0-abs(2.0*cn-1.0),5.0);',
   '   if(uDetail>0.75){',
   '     float cn2=vnoise(cp*1.9-vec2(uTime*0.60,uTime*0.38));',
   '     ca=max(ca,pow(1.0-abs(2.0*cn2-1.0),6.0)*0.85);',
   '   }',
   '   col+=vec3(0.45,0.90,0.88)*ca*shallowK*0.30*smoothstep(0.02,0.07,shallowK);',
   ' }',
   ' float crestLine=smoothstep(0.74,0.95,hn)*smoothstep(0.05,0.16,vSteep);',
   ' col=mix(col,vec3(0.82,0.99,0.98),crestLine*0.65);',
   /* micro-normal detail: two scrolling directional octaves (chop +
      sparkle grain), each faded with distance — fine grain dies first,
      so near water glitters and the horizon stays glassy, no moire.
      Amplitude grows a little with rider speed (surface rushing past). */
   ' vec2 mp=vWorld.xz;',
   ' float oct1=exp(-dist*0.014)*(0.75+0.45*uSpeedK);',
   ' float oct2=exp(-dist*0.055)*uDetail;',
   ' vec2 pert=vec2(0.0);',
   ' pert+=vec2(0.83,0.55)*cos(dot(mp,vec2(0.83,0.55))*2.1+uTime*1.6)*0.030*oct1;',
   ' pert+=vec2(-0.45,0.89)*cos(dot(mp,vec2(-0.45,0.89))*2.9-uTime*1.25)*0.024*oct1;',
   ' pert+=vec2(0.98,-0.20)*cos(dot(mp,vec2(0.98,-0.20))*4.3+uTime*2.1)*0.016*oct1;',
   ' pert+=vec2(0.31,0.95)*cos(dot(mp,vec2(0.31,0.95))*7.6-uTime*2.7)*0.013*oct2;',
   ' pert+=vec2(-0.88,0.47)*cos(dot(mp,vec2(-0.88,0.47))*10.8+uTime*3.4)*0.009*oct2;',
   ' pert+=vec2(0.64,-0.77)*cos(dot(mp,vec2(0.64,-0.77))*15.0-uTime*4.2)*0.006*oct2;',
   ' vec3 n=normalize(vNormal+vec3(pert.x,0.0,pert.y));',
   ' vec3 viewDir=normalize(uCamPos-vWorld);',
   /* Fresnel sky reflection (Schlick, F0=0.02, stylised boost): grazing
      angles mirror the actual sky gradient + sun glow, steep angles
      see into the water. Capped and eased on the rideable face so the
      emerald readability cue is never washed out at eye level. */
   ' float ndv=max(dot(viewDir,n),0.0);',
   ' float fres=0.02+0.98*pow(1.0-ndv,5.0);',
   ' vec3 refl=reflect(-viewDir,n);',
   ' refl.y=max(refl.y,0.015); refl=normalize(refl);',
   ' float fresAmt=clamp(fres*1.30,0.0,0.80)*(1.0-0.32*faceAmt);',
   ' col=mix(col,skyColor(refl),fresAmt);',
   /* subsurface scattering fake: sun shining through a thin crest
      toward the camera glows emerald — strongest on high, steep,
      pinching (low-Jacobian) set/reef faces looking toward the sun */
   ' vec2 sunH=normalize(uSunDir.xz);',
   ' vec2 viewH=normalize(viewDir.xz+vec2(1e-4));',
   ' float towardSun=pow(clamp(-dot(viewH,sunH),0.0,1.0),3.0);',
   ' float thin=1.0-smoothstep(0.80,0.97,vJac);',
   ' float sss=towardSun*smoothstep(0.52,0.95,hn)',
   '          *(0.30+0.70*faceAmt)*(0.45+0.55*thin)',
   '          *smoothstep(0.65,1.20,vEnv);',
   ' col+=vec3(0.04,0.82,0.52)*sss*0.50;',
   /* sun glitter: broad sheen + tight sparkle on the micro normals */
   ' vec3 hv=normalize(viewDir+uSunDir);',
   ' float ndh=max(dot(n,hv),0.0);',
   ' float spec=pow(ndh,160.0)*0.85+pow(ndh,720.0)*2.4;',
   ' col+=vec3(1.0,0.92,0.75)*spec;',
   /* foam masks, combined then laced (below) so no cap is solid white:
      Jacobian compression where the Gerstner surface pinches at a crest,
      steepness, face streaks, broken whitewater, shoreline wash */
   ' vec2 crestDir=vec2(-uSet.y,uSet.x);',
   ' float jacFoam=(1.0-smoothstep(0.79,0.94,vJac))',
   '              *smoothstep(0.35,0.78,hn);',
   ' float steepFoam=smoothstep(0.12,0.27,vSteep)*smoothstep(0.45,0.85,hn);',
   ' float streakN=vnoise(vec2(dot(vWorld.xz,crestDir)*1.4,dot(vWorld.xz,uSet.xy)*0.35-uTime*0.9));',
   ' float streak=smoothstep(0.16,0.30,vSteep)*faceAmt*smoothstep(0.58,0.90,streakN);',
   ' float whiteN=vnoise(vWorld.xz*0.45+vec2(uTime*0.55,-uTime*0.8));',
   ' float whiteN2=vnoise(vWorld.xz*1.5-vec2(uTime*0.9,uTime*1.3));',
   ' float white=vWhite*smoothstep(0.30,0.88,0.55*whiteN+0.45*whiteN2+0.25*hn);',
   /* shoreline foam: lacy wash bands crawling up the shelving beach */
   ' float shoreBand=0.5+0.5*sin(depth*8.0-uTime*1.7+whiteN*3.0);',
   ' float shore=(1.0-smoothstep(0.10,1.15,depth))',
   '            *smoothstep(0.30,0.85,shoreBand);',
   ' float foamMask=max(max(jacFoam,steepFoam*0.85),',
   '                max(max(streak*0.55,white*0.92),shore*0.9));',
   ' foamMask=clamp(foamMask,0.0,1.0);',
   /* lacy Worley breakup, stretched along the crest line and drifting
      with the swell; holes let the emerald face show through the cap.
      Far away the lace fades to the plain mask (no shimmer). */
   ' float foam=0.0;',
   ' if(foamMask>0.015){',
   '   vec2 fp=vec2(dot(vWorld.xz,crestDir)*1.35,',
   '                dot(vWorld.xz,uSet.xy)*3.6-uTime*0.85);',
   '   float lace;',
   '   if(uDetail>0.75){',
   '     lace=0.55*(1.0-worley(fp))',
   '         +0.45*vnoise(fp*2.6+vec2(0.0,-uTime*0.8));',
   '   }else{',
   '     lace=vnoise(fp*2.2+vec2(0.0,-uTime*0.8));',
   '   }',
   '   foam=smoothstep(0.95-foamMask*0.75,1.25-foamMask*0.75,lace);',
   '   foam*=(0.55+0.45*foamMask)*smoothstep(0.01,0.09,foamMask);',
   '   foam=mix(foam,foamMask*0.82,smoothstep(90.0,240.0,dist));',
   ' }',
   ' vec3 foamCol=mix(vec3(0.80,0.92,0.96),vec3(0.98,0.995,1.0),foam);',
   ' col=mix(col,foamCol,clamp(foam,0.0,1.0)*0.92);',
   /* speed flow: fine surface streaks stream past faster as pace builds */
   ' float flowN=vnoise(vec2(dot(vWorld.xz,crestDir)*2.3,dot(vWorld.xz,uSet.xy)*0.16-uTime*(0.5+uSpeedK*2.2)));',
   ' col=mix(col,vec3(0.85,0.97,1.0),smoothstep(0.76,0.96,flowN)*uSpeedK*0.08);',
   /* area water character: storm slate-dark, sunset warm-lit,
      harbour green-brown, lake pale and glassy, paradise clear
      turquoise with a golden warmth */
   ' col=mix(col,col*vec3(0.55,0.62,0.70),vArea.x*0.75);',
   ' col=mix(col,col*vec3(1.18,0.92,0.78)+vec3(0.10,0.04,0.0),vArea.y*0.55);',
   ' col=mix(col,vec3(0.10,0.42,0.38),vArea.z*0.35);',
   ' col=mix(col,vec3(0.35,0.72,0.74),vArea.w*0.45);',
   ' col=mix(col,col*vec3(0.82,1.12,1.10)+vec3(0.05,0.06,0.0),vParadise*0.55);',
   ' float fogF=1.0-exp(-uFogDensity*uFogDensity*dist*dist);',
   ' col=mix(col,uFogColor,clamp(fogF,0.0,1.0));',
   ' gl_FragColor=vec4(col,1.0);',
   '}'].join('\n');
/* Two layers, one surface: a detailed near ocean follows the rider and a
   coarse far ocean fills the horizon. They share every uniform object
   (time, waves, detail) so shading is identical; the far layer alone
   carries the skirt that sinks it under the near footprint (see vertex
   shader) — without it, its coarse triangles intersect the near surface
   in troughs and draw straight lines across the bumps. */
export function makeOceanMaterial(skirtDepth:number){
  const u: Record<string,{value:any}>={};
  for(const k in oceanUniforms)u[k]=oceanUniforms[k];
  u.uSkirtCenter={value:new THREE.Vector2(0,0)};
  u.uSkirtHalf={value:230};
  u.uSkirtDepth={value:skirtDepth};
  return new THREE.ShaderMaterial({
    uniforms:u,vertexShader:oceanVertexShader,fragmentShader:oceanFragmentShader});
}
export const oceanMat=makeOceanMaterial(0);
export const farOceanMat=makeOceanMaterial(2.6);
/* near ocean wide enough to read the next set/lull band ahead and to push
   the near/far seam 230 m out into the fog; far ocean at 10 m cells so
   set bands still show at distance and the seam mismatch stays ~cm */
export const OCEAN_SIZE=460,OCEAN_SEG=300,OCEAN_SNAP=OCEAN_SIZE/OCEAN_SEG;
export const oceanGeo=new THREE.PlaneGeometry(OCEAN_SIZE,OCEAN_SIZE,OCEAN_SEG,OCEAN_SEG);
oceanGeo.rotateX(-Math.PI/2);
export const ocean=new THREE.Mesh(oceanGeo,oceanMat);
ocean.frustumCulled=false;
scene.add(ocean);
export const FAR_SIZE=2200,FAR_SEG=220,FAR_SNAP=FAR_SIZE/FAR_SEG;
export const farOcean=new THREE.Mesh(new THREE.PlaneGeometry(FAR_SIZE,FAR_SIZE,FAR_SEG,FAR_SEG).rotateX(-Math.PI/2),farOceanMat);
farOcean.frustumCulled=false;
scene.add(farOcean);
