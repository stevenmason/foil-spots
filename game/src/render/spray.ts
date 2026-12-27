import * as THREE from 'three';
import { scene } from './scene';
import { S, clamp } from '../state';
import { calmCam } from '../ui/camera-controls';

/* ============================== SPRAY ============================== */
export const SPRAY_N=700;
export const sprayPos=new Float32Array(SPRAY_N*3), sprayVel=new Float32Array(SPRAY_N*3),
    sprayLife=new Float32Array(SPRAY_N);
export let sprayHead=0;
for(let si=0;si<SPRAY_N;si++){sprayPos[si*3+1]=-50;}
export const sprayGeo=new THREE.BufferGeometry();
sprayGeo.setAttribute('position',new THREE.BufferAttribute(sprayPos,3));
export function sprayTexture(){
  const c=document.createElement('canvas'); c.width=c.height=64;
  const ctx=c.getContext('2d');
  const grad=ctx.createRadialGradient(32,32,2,32,32,30);
  grad.addColorStop(0,'rgba(255,255,255,1)');
  grad.addColorStop(0.55,'rgba(230,248,255,0.75)');
  grad.addColorStop(1,'rgba(230,248,255,0)');
  ctx.fillStyle=grad; ctx.fillRect(0,0,64,64);
  return new THREE.CanvasTexture(c);
}
export const spray=new THREE.Points(sprayGeo,new THREE.PointsMaterial({
  size:0.34,map:sprayTexture(),transparent:true,opacity:0.9,depthWrite:false,sizeAttenuation:true}));
spray.frustumCulled=false; spray.renderOrder=3; scene.add(spray);
export function emitSpray(x,y,z,vx,vy,vz,count,spread,life){
  for(let i=0;i<count;i++){
    const j=sprayHead; sprayHead=(sprayHead+1)%SPRAY_N;
    sprayPos[j*3]=x+(Math.random()-0.5)*spread;
    sprayPos[j*3+1]=y+(Math.random()-0.5)*spread*0.4;
    sprayPos[j*3+2]=z+(Math.random()-0.5)*spread;
    sprayVel[j*3]=vx+(Math.random()-0.5)*2.2;
    sprayVel[j*3+1]=vy+Math.random()*1.8;
    sprayVel[j*3+2]=vz+(Math.random()-0.5)*2.2;
    sprayLife[j]=life*(0.6+Math.random()*0.7);
  }
}
export function updateSpray(dt){
  for(let i=0;i<SPRAY_N;i++){
    if(sprayLife[i]<=0)continue;
    sprayLife[i]-=dt;
    if(sprayLife[i]<=0){sprayPos[i*3+1]=-50;continue;}
    sprayVel[i*3+1]-=7.5*dt;
    sprayPos[i*3]+=sprayVel[i*3]*dt;
    sprayPos[i*3+1]+=sprayVel[i*3+1]*dt;
    sprayPos[i*3+2]+=sprayVel[i*3+2]*dt;
  }
  sprayGeo.attributes.position.needsUpdate=true;
}

/* wind streaks: air particles streaming past, count/length/opacity grow
   with speed. The main speed cue in Eyes, where spray is behind you. */
export const STREAK_N=90;
export const streakPos=new Float32Array(STREAK_N*6), streakPt=new Float32Array(STREAK_N*3);
export const streakGeo=new THREE.BufferGeometry();
streakGeo.setAttribute('position',new THREE.BufferAttribute(streakPos,3));
export const streakMat=new THREE.LineBasicMaterial({color:0xeaf7ff,transparent:true,opacity:0,depthWrite:false});
export const streaks=new THREE.LineSegments(streakGeo,streakMat);
streaks.frustumCulled=false; streaks.renderOrder=4; streaks.visible=false;
scene.add(streaks);
export function respawnStreak(i){
  const fx=Math.sin(S.heading),fz=Math.cos(S.heading);
  const rx=-fz,rz=fx;
  const ahead=4+Math.random()*17;
  const lat=(0.8+Math.random()*6.5)*(Math.random()<0.5?-1:1);
  streakPt[i*3]=S.pos.x+fx*ahead+rx*lat;
  streakPt[i*3+1]=S.pos.y-0.3+Math.random()*3.6;
  streakPt[i*3+2]=S.pos.z+fz*ahead+rz*lat;
}
for(let sti=0;sti<STREAK_N;sti++){streakPt[sti*3+1]=-60;}
export function updateStreaks(dt){
  const sk=S.mode==='riding'?clamp((S.speed-6)/7,0,1):0;
  streaks.visible=sk>0.03&&dt>0;
  if(!streaks.visible){streakMat.opacity=0;return;}
  const active=Math.floor(18+72*sk);
  const len=0.35+sk*1.7;
  const sp=Math.max(S.speed,0.001);
  const vx=S.vel.x/sp,vz=S.vel.z/sp;
  streakMat.opacity=(calmCam()?0.16:0.34)*sk;
  for(let i=0;i<STREAK_N;i++){
    if(i>=active){streakPos[i*6+1]=-60;streakPos[i*6+4]=-60;continue;}
    /* air is still, rider moves: streaks stream backwards past you */
    streakPt[i*3]-=S.vel.x*dt*0.92;
    streakPt[i*3+2]-=S.vel.z*dt*0.92;
    const dx=streakPt[i*3]-S.pos.x,dz=streakPt[i*3+2]-S.pos.z;
    const ahead=dx*Math.sin(S.heading)+dz*Math.cos(S.heading);
    if(ahead<-5||Math.hypot(dx,dz)>30||streakPt[i*3+1]<-20)respawnStreak(i);
    streakPos[i*6]=streakPt[i*3];
    streakPos[i*6+1]=streakPt[i*3+1];
    streakPos[i*6+2]=streakPt[i*3+2];
    streakPos[i*6+3]=streakPt[i*3]+vx*len;
    streakPos[i*6+4]=streakPt[i*3+1];
    streakPos[i*6+5]=streakPt[i*3+2]+vz*len;
  }
  streakGeo.attributes.position.needsUpdate=true;
}
