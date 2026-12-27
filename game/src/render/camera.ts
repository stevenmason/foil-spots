import * as THREE from 'three';
import { camDrag } from '../input';
import { DEG } from '../physics';
import { camera } from './scene';
import { REDUCED, S, clamp, lerpAngle } from '../state';
import { calmCam } from '../ui/camera-controls';
import { waveHeight } from '../waves';

/* ============================== CAMERA + LOOP ============================== */
export const camPos=new THREE.Vector3(24,10,86),_desired=new THREE.Vector3(),_look=new THREE.Vector3();
const _fwd=new THREE.Vector3();
/* Where the camera is actually looking, in heading convention.
   HUD navigation arrows are screen-relative (see navigation.ts),
   so they read this — chase lag, finger swivel, Board/Eyes
   look-around and camera blends all stay truthful instead of the
   arrow silently meaning rider-relative while you look sideways. */
function recordViewHeading(){
  camera.getWorldDirection(_fwd);
  if(Math.hypot(_fwd.x,_fwd.z)>1e-6)
    S.viewHeading=Math.atan2(_fwd.x,_fwd.z);
}
export const blendFromPos=new THREE.Vector3(),blendFromQuat=new THREE.Quaternion();
/* Speed feel without the HUD, in every mode: speedK 0..1 drives FOV,
   spray, wind streaks, water flow, audio pitch, vignette, vibration. */
export function speedK(){return S.mode==='riding'?clamp((S.speed-6)/7,0,1):0;}
export function applyCamBlend(dt){
  if(S.camBlendT>=1)return;
  S.camBlendT=Math.min(1,S.camBlendT+dt/0.5);
  const t=S.camBlendT,e=t*t*(3-2*t);
  camera.position.lerpVectors(blendFromPos,camera.position,e);
  camera.quaternion.slerpQuaternions(blendFromQuat,camera.quaternion,e);
  camPos.copy(camera.position);
}
export function setFov(target,dt){
  if(Math.abs(camera.fov-target)>0.05){
    camera.fov+=(target-camera.fov)*Math.min(1,Math.max(dt,0.001)*3);
    camera.updateProjectionMatrix();
  }
}
export function updateCamera(dt){
  if(S.mode==='menu'){
    S.menuAngle+=dt*(REDUCED?0.03:0.09);
    const r=S.startType==='dock'?14.5:16;
    _desired.set(
      S.pos.x+Math.sin(S.menuAngle)*r,
      S.pos.y+4.6,
      S.pos.z+Math.cos(S.menuAngle)*r);
    camPos.lerp(_desired,Math.min(1,dt*2.2));
    camera.position.copy(camPos);
    _look.set(S.pos.x,S.pos.y+1.2,S.pos.z);
    camera.lookAt(_look);
    setFov(58,dt);
    recordViewHeading();
    return;
  }
  const calm=calmCam(), sk=speedK();
  /* look-around return (Board/Eyes) */
  if(!camDrag&&(S.lookYaw!==0||S.lookPitch!==0)){
    if(S.lookReturnDelay>0)S.lookReturnDelay-=dt;
    else{
      const lDecay=Math.exp(-dt*(calm?2.8:1.9));
      S.lookYaw*=lDecay; S.lookPitch*=lDecay;
      if(Math.abs(S.lookYaw)<0.003&&Math.abs(S.lookPitch)<0.003){
        S.lookYaw=0; S.lookPitch=0;
      }
    }
  }

  /* Eyes/Board are riding cameras. Menu orbits externally (above) and
     a crash falls through to Chase: first-person through the crash
     flail hid the rider's head and the whole point of the animation. */
  if(S.camMode==='eyes'&&S.mode==='riding'){
    /* First-person: 0.42 m behind board centre at ~2.08 m — above
       the head, torso/shoulders/arms hidden (setRiderEyesMode).
       Pitch is -0.50 rad (was -0.62): Steven's screenshot had the
       horizon jammed at ~15% with mostly empty water below it.
       Pitching up ~7° drops the horizon to roughly the top quarter
       so incoming sets/land read ahead, while pulling the eye back
       and widening FOV (below) keeps the board tip in the lower
       third instead of sliding under the meters.
       Head roll/pitch are damped — a real head stabilises — more
       so in Calm. Mast height: gauge + tip pitch + spray/shadow.
       Pump bob is halved so it reads without swimming. */
    const eh=S.heading-S.lookYaw;
    const efx=Math.sin(S.heading),efz=Math.cos(S.heading);
    const erx=-efz,erz=efx;
    const eyeY=2.08-S.crouch*0.14+S.dipY*0.5;
    const vib=calm?0:sk*sk*0.006*Math.sin(S.simTime*63);
    camera.position.set(
      S.pos.x-efx*0.42+erx*(-S.roll*0.004),
      S.pos.y+eyeY+vib,
      S.pos.z-efz*0.42+erz*(-S.roll*0.004));
    const eyeWater=waveHeight(camera.position.x,camera.position.z,S.simTime);
    if(camera.position.y<eyeWater+0.45)camera.position.y=eyeWater+0.45;
    const elev=-0.50+S.pitch*DEG*(calm?0.16:0.30)+S.lookPitch;
    _look.set(camera.position.x+Math.sin(eh)*Math.cos(elev)*10,
              camera.position.y+Math.sin(elev)*10,
              camera.position.z+Math.cos(eh)*Math.cos(elev)*10);
    camera.lookAt(_look);
    camera.rotateZ(-S.roll*DEG*(calm?0.14:0.42));
    if(S.shake>0.003&&!calm){
      camera.position.x+=(Math.random()-0.5)*S.shake*0.10;
      camera.position.y+=(Math.random()-0.5)*S.shake*0.08;
      S.shake*=Math.max(0,1-dt*5);
    }
    camPos.copy(camera.position);
    applyCamBlend(dt);
    /* wider than chase: portrait phones need the vertical spread to
       hold horizon, board tip and feet in one frame */
    setFov(calm?82+sk*3:84+sk*8+S.onWave*2,dt);
    recordViewHeading();
    return;
  }

  if(S.camMode==='board'&&S.mode==='riding'){
    /* Board: low, close and offset to the rider's right, looking past the
       nose. Board, mast and the waterline crossing the mast stay in the
       lower frame, so ride height is directly readable — the compromise
       between chase readability and first-person feel. Drag orbits it
       around the board to look around. */
    S.boardHeading=lerpAngle(S.boardHeading,S.heading,Math.min(1,dt*9));
    const bh=S.boardHeading-S.lookYaw;
    const bfx=Math.sin(bh),bfz=Math.cos(bh);
    const brx=-bfz,brz=bfx; /* rider's right */
    const back=4.3+sk*0.5, sideOff=1.15;
    const camH=1.38-S.lookPitch*1.1+sk*0.12;
    _desired.set(S.pos.x-bfx*back+brx*sideOff,
                 S.pos.y+camH,
                 S.pos.z-bfz*back+brz*sideOff);
    const bw=waveHeight(_desired.x,_desired.z,S.simTime);
    if(_desired.y<bw+0.55)_desired.y=bw+0.55;
    camPos.lerp(_desired,Math.min(1,dt*14));
    camera.position.copy(camPos);
    if(S.shake>0.003&&!calm){
      camera.position.x+=(Math.random()-0.5)*S.shake*0.16;
      camera.position.y+=(Math.random()-0.5)*S.shake*0.13;
      S.shake*=Math.max(0,1-dt*5);
    }
    _look.set(S.pos.x+bfx*5.2-brx*0.25,
              S.pos.y+0.32+S.lookPitch*4.5+S.pitch*DEG*1.2,
              S.pos.z+bfz*5.2-brz*0.25);
    camera.lookAt(_look);
    camera.rotateZ(-S.roll*DEG*(calm?0.20:0.52));
    applyCamBlend(dt);
    setFov(calm?66+sk*3:65+sk*9+S.onWave*2,dt);
    recordViewHeading();
    return;
  }

  /* ---- Chase (default) ---- */
  S.camHeading=lerpAngle(S.camHeading,S.heading,Math.min(1,dt*(REDUCED?2.6:1.85)));
  /* finger swivel: offset orbits around the chase heading; released, it
     holds a beat then eases back behind the rider */
  if(!camDrag&&(S.camYawOff!==0||S.camPitchOff!==0)){
    if(S.camReturnDelay>0)S.camReturnDelay-=dt;
    else{
      const decay=Math.exp(-dt*(REDUCED?3.2:1.65));
      S.camYawOff*=decay; S.camPitchOff*=decay;
      if(Math.abs(S.camYawOff)<0.002&&Math.abs(S.camPitchOff)<0.01){
        S.camYawOff=0; S.camPitchOff=0;
      }
    }
  }
  const effHeading=S.camHeading+S.camYawOff;
  const cf={x:Math.sin(effHeading),z:Math.cos(effHeading)};
  const chaseK=clamp(Math.cos(S.camYawOff),0,1); /* 1 = dead astern */
  /* On a wave face the camera swings to a three-quarter view, higher and a
     little further back, looking less far ahead: the face profile, crest
     behind and trough ahead all stay in frame, so "on the wave" reads
     instantly instead of the wave travelling invisibly with you. The side
     offset eases toward the outside of a carve. */
  const ow=S.mode==='riding'?S.onWave:0;
  const owK=REDUCED?0.45:1;
  const dist=8.1+clamp(S.speed-4.5,0,8.5)*0.38+Math.abs(S.roll)*0.04+ow*1.4*owK
          +Math.abs(S.camYawOff)*0.7+Math.max(0,S.camPitchOff)*0.35;
  const height=2.45+clamp(S.speed-4.5,0,8.5)*0.15+Math.abs(S.roll)*0.012+ow*1.35*owK
            +(S.inBreak?0.7:0)+S.camPitchOff;
  const rightX=-cf.z,rightZ=cf.x; /* rider's right when heading cf (nose +Z) */
  const side=(2.9-clamp(S.roll/38,-1,1)*3.4)*ow*owK*chaseK;
  _desired.set(S.pos.x-cf.x*dist+rightX*side,S.pos.y+height,
               S.pos.z-cf.z*dist+rightZ*side);
  const camWater=waveHeight(_desired.x,_desired.z,S.simTime);
  if(_desired.y<camWater+1.5)_desired.y=camWater+1.5;
  /* track tighter while a finger is swivelling so the orbit feels direct */
  camPos.lerp(_desired,Math.min(1,dt*(camDrag?7.5:(REDUCED?4.4:3.1))));
  camera.position.copy(camPos);
  /* lag must never dip the camera through a set crest behind the rider */
  const camWy=waveHeight(camera.position.x,camera.position.z,S.simTime);
  if(camera.position.y<camWy+1.1)camera.position.y=camWy+1.1;
  if(S.shake>0.003&&!calm){
    camera.position.x+=(Math.random()-0.5)*S.shake*0.35;
    camera.position.y+=(Math.random()-0.5)*S.shake*0.3;
    S.shake*=Math.max(0,1-dt*5);
  }
  const lookTurn=S.roll*DEG*2.2*chaseK;
  /* swivelled away from astern, keep the rider centred instead of
     looking up the track past them */
  const lookAhead=(6.4-ow*3.4*owK)*chaseK;
  _look.set(S.pos.x+cf.x*lookAhead-cf.z*lookTurn,
            S.pos.y+1.05+ow*0.35-clamp(S.camPitchOff,0,5)*0.10,
            S.pos.z+cf.z*lookAhead+cf.x*lookTurn);
  camera.lookAt(_look);
  camera.rotateZ(-S.roll*DEG*(calm?0.08:0.20)*chaseK);
  applyCamBlend(dt);
  setFov(calm?60+sk*4:58+clamp(S.speed-5,0,8.5)*2.1+ow*3,dt);
  recordViewHeading();
}