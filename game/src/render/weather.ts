import * as THREE from 'three';
import { areaWeights, type AreaWeights } from '../areas';
import { REDUCED, S } from '../state';
import { FOG_COLOR, fill, hemi, scene, sky, sun } from './scene';
import { oceanUniforms } from './ocean';
import { clouds } from './scenery';
import { noiseBurst } from '../audio';

/* Area weather: lighting, fog, sky and rain follow the same area
   weights as the wave field, so sailing into Storm Island darkens
   gradually and Sunset Reef warms the light — no hard scene swaps.
   Weights are smoothed so gusts of position never flicker the sky. */
export const weatherW:AreaWeights={storm:0,sunset:0,harbour:0,lake:0,paradise:0};
const _target:AreaWeights={storm:0,sunset:0,harbour:0,lake:0,paradise:0};
const _fog=new THREE.Color(),_sunCol=new THREE.Color(),_hemiSky=new THREE.Color();
const FOG_DAY=new THREE.Color(0x9fdcef),FOG_STORM=new THREE.Color(0x5b6b7a),
      FOG_SUNSET=new THREE.Color(0xf6c79b),FOG_LAKE=new THREE.Color(0xbfe8dd),
      FOG_PARADISE=new THREE.Color(0xcdf3ec);
const SUN_DAY=new THREE.Color(0xfff2d8),SUN_STORM=new THREE.Color(0x9fb4c8),
      SUN_SUNSET=new THREE.Color(0xffb066);
let lightningT=6,flash=0,lastWeatherNow=0;

/* rain: points in a box around the rider, slanted by storm wind */
const RAIN_N=900;
const rainPos=new Float32Array(RAIN_N*3);
for(let i=0;i<RAIN_N;i++){
  rainPos[i*3]=(Math.random()-0.5)*80;
  rainPos[i*3+1]=Math.random()*36;
  rainPos[i*3+2]=(Math.random()-0.5)*80;
}
const rainGeo=new THREE.BufferGeometry();
rainGeo.setAttribute('position',new THREE.BufferAttribute(rainPos,3));
const rainMat=new THREE.PointsMaterial({color:0xcfe6f5,size:0.16,transparent:true,
  opacity:0,depthWrite:false,sizeAttenuation:true});
export const rain=new THREE.Points(rainGeo,rainMat);
rain.frustumCulled=false;rain.renderOrder=5;rain.visible=false;
scene.add(rain);

export function updateWeather(dt:number){
  /* real elapsed time, not the capped sim dt: sky transitions should
     take the same wall-clock time on a slow phone as a fast one */
  const now=performance.now();
  if(lastWeatherNow&&dt>0)dt=Math.min(0.25,(now-lastWeatherNow)/1000);
  lastWeatherNow=now;
  areaWeights(S.pos.x,S.pos.z,_target);
  const k=Math.min(1,dt*1.4);
  weatherW.storm+=(_target.storm-weatherW.storm)*k;
  weatherW.sunset+=(_target.sunset-weatherW.sunset)*k;
  weatherW.harbour+=(_target.harbour-weatherW.harbour)*k;
  weatherW.lake+=(_target.lake-weatherW.lake)*k;
  weatherW.paradise+=(_target.paradise-weatherW.paradise)*k;
  const st=weatherW.storm,su=weatherW.sunset,la=weatherW.lake,pa=weatherW.paradise;

  /* lightning: brief sky flash + delayed thunder, never in reduced motion */
  flash=Math.max(0,flash-dt*6);
  if(st>0.55&&S.mode==='riding'&&!REDUCED){
    lightningT-=dt;
    if(lightningT<=0){
      flash=1;lightningT=7+Math.random()*11;
      setTimeout(function(){noiseBurst(1.4,220,55,0.35,'lowpass');},650);
    }
  }

  _fog.copy(FOG_DAY).lerp(FOG_SUNSET,su*0.8).lerp(FOG_LAKE,la*0.5)
    .lerp(FOG_PARADISE,pa*0.85).lerp(FOG_STORM,st*0.9);
  if(flash>0)_fog.lerp(new THREE.Color(0xe8f2ff),flash*0.55);
  FOG_COLOR.copy(_fog);
  if(scene.fog)scene.fog.color.copy(_fog);
  oceanUniforms.uFogDensity.value=0.0016+st*0.0016-su*0.0003-pa*0.00045;
  if(scene.fog)(scene.fog as THREE.FogExp2).density=oceanUniforms.uFogDensity.value;

  _sunCol.copy(SUN_DAY).lerp(SUN_SUNSET,su*0.85).lerp(SUN_STORM,st*0.9);
  sun.color.copy(_sunCol);
  sun.intensity=(2.4-su*0.5-st*1.35+pa*0.35)*(1+flash*1.6);
  _hemiSky.set(0xbfeaff).lerp(new THREE.Color(0xffd9b0),su*0.7)
    .lerp(new THREE.Color(0xd8fbff),pa*0.8)
    .lerp(new THREE.Color(0x72879a),st*0.85);
  hemi.color.copy(_hemiSky);
  hemi.intensity=0.95-su*0.15-st*0.38+pa*0.18+flash*0.7;
  fill.intensity=0.5-st*0.3+pa*0.15;

  const skyU=(sky.material as THREE.ShaderMaterial).uniforms;
  skyU.uStorm.value=st;skyU.uSunset.value=su;skyU.uParadise.value=pa;
  /* sun drops toward the horizon at sunset reef */
  const sd=skyU.sunDir.value as THREE.Vector3;
  sd.set(-0.45-su*0.35,0.62-su*0.44,0.3).normalize();
  oceanUniforms.uSunDir.value.copy(sd);

  /* ordinary clouds darken under the storm */
  for(const c of clouds){
    c.traverse(function(o){
      const m=(o as THREE.Mesh).material as THREE.MeshBasicMaterial|undefined;
      if(m&&m.color)m.color.setRGB(1-st*0.55,1-st*0.52,1-st*0.45);
    });
  }

  /* rain follows the rider, slanted downwind */
  rain.visible=st>0.04;
  if(rain.visible){
    rainMat.opacity=st*(REDUCED?0.25:0.55);
    const fall=dt*(REDUCED?10:26);
    for(let i=0;i<RAIN_N;i++){
      rainPos[i*3+1]-=fall*(0.8+((i*37)%10)/25);
      rainPos[i*3]+=dt*7;rainPos[i*3+2]+=dt*11;
      if(rainPos[i*3+1]<0)rainPos[i*3+1]+=36;
      if(rainPos[i*3]>40)rainPos[i*3]-=80;
      if(rainPos[i*3+2]>40)rainPos[i*3+2]-=80;
    }
    rain.position.set(S.pos.x,S.pos.y-2,S.pos.z);
    rainGeo.attributes.position.needsUpdate=true;
  }
  return weatherW;
}
