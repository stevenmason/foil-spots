import * as THREE from 'three';
import { scene } from './scene';
import { mat } from './scenery';
import { waveHeight } from '../waves';
import { sharkFinPos, type WildlifeState } from '../wildlife';

/* Fish schools + shark fin visuals. Fish arc out of the wave face
 * with splash rings; the shark is a dark fin + body shadow circling
 * at the surface — all scare, no collision, by design. */
function buildFish(){
  const g=new THREE.Group();
  const silver=mat(0xbfe3f2,0.35),blue=mat(0x2e7fb8,0.4);
  const body=new THREE.Mesh(new THREE.SphereGeometry(0.32,12,8),silver);
  body.scale.set(0.55,0.8,2.1);body.castShadow=true;g.add(body);
  const back=new THREE.Mesh(new THREE.SphereGeometry(0.3,12,8),blue);
  back.scale.set(0.5,0.7,2.0);back.position.y=0.1;g.add(back);
  const tail=new THREE.Mesh(new THREE.ConeGeometry(0.34,0.7,4),blue);
  tail.scale.set(0.18,1,1);tail.rotation.x=-Math.PI/2;
  tail.position.set(0,0,-0.85);g.add(tail);
  const dorsal=new THREE.Mesh(new THREE.ConeGeometry(0.2,0.45,4),blue);
  dorsal.scale.set(0.2,1,1);dorsal.position.set(0,0.32,-0.05);g.add(dorsal);
  g.visible=false;
  scene.add(g);
  return g;
}
const fishMeshes=[buildFish(),buildFish(),buildFish(),buildFish(),buildFish()];
const splashMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,
  opacity:0,depthWrite:false});
const fishSplashes=fishMeshes.map(function(){
  const s=new THREE.Mesh(new THREE.TorusGeometry(0.9,0.14,6,18),splashMat.clone());
  s.rotation.x=Math.PI/2;s.visible=false;scene.add(s);return s;
});

const sharkGroup=new THREE.Group();
(function(){
  const grey=mat(0x475569,0.5);
  /* triangular dorsal fin, flattened, swept back */
  const fin=new THREE.Mesh(new THREE.ConeGeometry(0.55,1.15,4),grey);
  fin.scale.set(0.16,1.45,1.5);fin.rotation.x=-0.38;
  fin.position.y=0.58;fin.castShadow=true;sharkGroup.add(fin);
  const tailFin=new THREE.Mesh(new THREE.ConeGeometry(0.4,0.8,4),grey);
  tailFin.scale.set(0.16,1,1);tailFin.rotation.x=0.5;
  tailFin.position.set(0,0.22,-2.5);sharkGroup.add(tailFin);
  /* body shadow just under the surface */
  const shadow=new THREE.Mesh(new THREE.CircleGeometry(1,20),
    new THREE.MeshBasicMaterial({color:0x0b2a3d,transparent:true,
      opacity:0.42,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.scale.set(0.95,4.2,1);
  shadow.position.y=-0.18;sharkGroup.add(shadow);
  const wake=new THREE.Mesh(new THREE.TorusGeometry(1.5,0.16,6,22),
    new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,
      opacity:0.35,depthWrite:false}));
  wake.rotation.x=Math.PI/2;wake.scale.set(0.7,2.2,1);
  wake.position.y=0.05;sharkGroup.add(wake);
  sharkGroup.visible=false;
  scene.add(sharkGroup);
})();

export function updateWildlifeVisual(w:WildlifeState,t:number){
  fishMeshes.forEach(function(g,i){
    const f=w.fish[i],splash=fishSplashes[i];
    if(!f){g.visible=false;splash.visible=false;return;}
    const u=(w.fishT-f.delay)/0.95;
    if(u<0||u>1){g.visible=false;splash.visible=false;return;}
    const leap=Math.sin(Math.PI*u);
    const travel=(u-0.5)*7;
    const x=f.x+Math.sin(f.heading)*travel;
    const z=f.z+Math.cos(f.heading)*travel;
    const y=waveHeight(x,z,t)-0.25+leap*2.3;
    g.visible=true;
    g.position.set(x,y,z);
    g.rotation.y=f.heading;
    g.rotation.x=-Math.cos(Math.PI*u)*0.95;
    g.scale.setScalar(f.scale);
    const splashK=u<0.12?1-u/0.12:(u>0.86?1-(u-0.86)/0.14:0);
    splash.visible=splashK>0;
    if(splash.visible){
      const sm=splash.material as THREE.MeshBasicMaterial;
      sm.opacity=splashK*0.8;
      splash.position.set(x,waveHeight(x,z,t)+0.1,z);
      const sc=0.7+splashK*1.3;
      splash.scale.set(sc,sc,1);
    }
  });
  if(w.shark){
    const fin=sharkFinPos(w.shark);
    sharkGroup.visible=true;
    sharkGroup.position.set(fin.x,waveHeight(fin.x,fin.z,t)-0.05,fin.z);
    sharkGroup.rotation.y=fin.heading;
    /* fin rises, circles, then sinks away at the end */
    const k=Math.min(1,w.shark.t/1.6,(w.shark.duration-w.shark.t)/2.2);
    sharkGroup.position.y-=(1-Math.max(0,k))*0.85;
    sharkGroup.rotation.z=Math.sin(t*1.4)*0.06;
  }else sharkGroup.visible=false;
}
export const wildlifeVisible=function(){
  return {fish:fishMeshes.filter(function(g){return g.visible;}).length,
    shark:sharkGroup.visible};
};
