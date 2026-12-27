import * as THREE from 'three';
import { scene } from './scene';
import { BREAK } from '../waves';

/* ============================== SCENERY ============================== */
export function mat(color:number,rough?:number,flat?:boolean){
  return new THREE.MeshStandardMaterial({color:color,roughness:rough==null?0.85:rough,metalness:0,flatShading:!!flat});
}
export const ISLAND={x:0,z:0,r:36,peak:8.5};
export function islandHeight(x,z){
  const d=Math.hypot(x-ISLAND.x,z-ISLAND.z);
  if(d>ISLAND.r*1.25)return -3;
  const t=Math.max(0,1-d/ISLAND.r);
  return -2.2+ (ISLAND.peak+2.2)*Math.pow(t,1.55)
       + Math.sin(Math.atan2(z,x)*5+1.3)*1.1*t;
}
export function buildIsland(cx,cz,r,peak,seed){
  const seg=44,rings=16,pos=[],col=[],idx=[];
  const sand=new THREE.Color(0xf6d38a),grass=new THREE.Color(0x2fbf5a),
      grass2=new THREE.Color(0x1e9e4a),rock=new THREE.Color(0x8a7f72),
      cTmp=new THREE.Color();
  for(let j=0;j<=rings;j++){
    const rr=r*1.28*j/rings;
    for(let i=0;i<=seg;i++){
      const a=i/seg*Math.PI*2;
      const wob=1+0.14*Math.sin(a*3+seed)+0.09*Math.sin(a*7+seed*2);
      const x=cx+Math.cos(a)*rr*wob, z=cz+Math.sin(a)*rr*wob;
      const t=Math.max(0,1-(rr*wob)/r);
      let y=-2.4+(peak+2.4)*Math.pow(t,1.55)+Math.sin(a*5+seed)*Math.min(1.2,peak*0.14)*t;
      if(j===0)y=peak;
      pos.push(x,y,z);
      if(y<0.55)cTmp.copy(sand);
      else if(y<1.4)cTmp.copy(sand).lerp(grass,(y-0.55)/0.85);
      else cTmp.copy(grass).lerp(grass2,Math.min(1,(y-1.4)/Math.max(2,peak*0.55)));
      if(Math.sin(a*9+seed*3)>0.82&&y>1)cTmp.lerp(rock,0.55);
      col.push(cTmp.r,cTmp.g,cTmp.b);
    }
  }
  for(let j=0;j<rings;j++)for(let i=0;i<seg;i++){
    const a0=j*(seg+1)+i,b0=a0+seg+1;
    idx.push(a0,a0+1,b0,b0,a0+1,b0+1);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(idx); g.computeVertexNormals();
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.95,flatShading:true}));
  m.receiveShadow=true;m.castShadow=true;
  return m;
}
scene.add(buildIsland(ISLAND.x,ISLAND.z,ISLAND.r,ISLAND.peak,1.3));
scene.add(buildIsland(-260,-300,95,26,4.1));
scene.add(buildIsland(310,-210,80,20,2.7));
scene.add(buildIsland(-340,230,110,30,5.9));
scene.add(buildIsland(380,300,90,18,0.4));

/* palms */
export const trunkMat=mat(0x9a6a44,0.9), frondMat=mat(0x16a34a,0.8,true), frondMat2=mat(0x22c55e,0.8,true);
export function palm(x,z,s,lean,rot){
  const g=new THREE.Group();
  const y0=islandHeight(x,z);
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(0.13*s,0.22*s,3.4*s,6),trunkMat);
  trunk.position.y=1.7*s; trunk.castShadow=true; g.add(trunk);
  const top=new THREE.Group(); top.position.y=3.4*s; g.add(top);
  for(let i=0;i<7;i++){
    const frond=new THREE.Mesh(new THREE.ConeGeometry(0.20*s,3.1*s,4),i%2?frondMat:frondMat2);
    const a=i/7*Math.PI*2;
    frond.position.set(Math.cos(a)*1.25*s,0.18*s,Math.sin(a)*1.25*s);
    frond.rotation.z=Math.cos(a)*1.38; frond.rotation.x=-Math.sin(a)*1.38;
    frond.scale.y=1; frond.castShadow=true;
    top.add(frond);
  }
  const nut=new THREE.Mesh(new THREE.SphereGeometry(0.24*s,8,6),mat(0x6b4a2a,0.9));
  nut.position.y=-0.12*s; top.add(nut);
  g.position.set(x,y0-0.15,z); g.rotation.z=lean; g.rotation.y=rot;
  scene.add(g); return g;
}
export const palmSpots=[[14,-8,1.15],[-16,-4,1.0],[8,16,1.25],[-10,14,0.9],[20,6,0.95],[-22,8,1.1],
 [4,-20,1.05],[-6,-16,0.85],[24,-14,0.8],[-26,-12,0.9],[16,20,0.85],[-18,20,0.8],[0,24,1.0],[26,14,0.75]];
palmSpots.forEach(function(p,i){palm(p[0],p[1],p[2],(i%3-1)*0.09,i*1.7);});

/* huts */
export function hut(x,z,rot,wallColor,roofColor){
  const g=new THREE.Group(); const y=islandHeight(x,z);
  const base=new THREE.Mesh(new THREE.BoxGeometry(4.4,2.6,3.6),mat(wallColor,0.85));
  base.position.y=1.3; base.castShadow=true; base.receiveShadow=true; g.add(base);
  const roof=new THREE.Mesh(new THREE.ConeGeometry(3.6,2.0,4),mat(roofColor,0.85,true));
  roof.position.y=3.6; roof.rotation.y=Math.PI/4; roof.scale.set(1.15,1,0.95); roof.castShadow=true; g.add(roof);
  const door=new THREE.Mesh(new THREE.BoxGeometry(0.9,1.7,0.08),mat(0x5b3a24,0.9));
  door.position.set(0,0.85,1.84); g.add(door);
  g.position.set(x,y-0.1,z); g.rotation.y=rot; scene.add(g);
}
hut(-7,-9,0.5,0xfff3d6,0xff5a4e);
hut(9,-14,-0.4,0xd6f3ff,0x0ea5c6);

/* rocks around shore */
export const rockMat=mat(0x7d7468,0.95,true);
for(let ri=0;ri<16;ri++){
  const ra=ri/16*Math.PI*2+0.35, rr2=ISLAND.r*(0.98+((ri*37)%10)/55);
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(0.9+((ri*53)%10)/6,0),rockMat);
  rock.position.set(Math.cos(ra)*rr2,-0.4+((ri*29)%10)/14,Math.sin(ra)*rr2);
  rock.rotation.set(ri*1.3,ri*2.1,ri*0.7); rock.castShadow=true; scene.add(rock);
}

/* dock: from shore (10,24) out to (10,58), deck y=1.15 */
export const DOCK={x:10,z0:22,z1:59,deckY:1.15,width:3.2};
(function buildDock(){
  const g=new THREE.Group();
  const plankMat=mat(0xb07a4a,0.9), plankMat2=mat(0x9c6a3e,0.9), postMat=mat(0x6e4c2c,0.95);
  for(let z=DOCK.z0;z<DOCK.z1;z+=1.05){
    const plank=new THREE.Mesh(new THREE.BoxGeometry(DOCK.width,0.14,0.92),((z*10)|0)%2?plankMat:plankMat2);
    plank.position.set(DOCK.x,DOCK.deckY,z); plank.castShadow=true; plank.receiveShadow=true; g.add(plank);
  }
  for(let z=DOCK.z0+1;z<DOCK.z1;z+=4.2){
    [-1,1].forEach(function(s){
      const post=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.18,3.6,7),postMat);
      post.position.set(DOCK.x+s*(DOCK.width/2-0.25),DOCK.deckY-1.6,z);
      post.castShadow=true; g.add(post);
    });
  }
  /* end platform */
  const plat=new THREE.Mesh(new THREE.BoxGeometry(5.4,0.16,4.6),plankMat);
  plat.position.set(DOCK.x,DOCK.deckY,DOCK.z1+1.6); plat.castShadow=true; plat.receiveShadow=true; g.add(plat);
  /* crates + barrels */
  const crate=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),mat(0xd9a05b,0.9));
  crate.position.set(DOCK.x-1.8,DOCK.deckY+0.58,DOCK.z1+0.6); crate.rotation.y=0.4; crate.castShadow=true; g.add(crate);
  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(0.42,0.42,1.0,10),mat(0x0ea5c6,0.6));
  barrel.position.set(DOCK.x+1.9,DOCK.deckY+0.58,DOCK.z1+2.4); barrel.castShadow=true; g.add(barrel);
  const barrel2=new THREE.Mesh(new THREE.CylinderGeometry(0.42,0.42,1.0,10),mat(0xff5a4e,0.6));
  barrel2.position.set(DOCK.x+1.15,DOCK.deckY+0.58,DOCK.z1+3.1); barrel2.castShadow=true; g.add(barrel2);
  scene.add(g);
})();
/* flag on dock end */
export const flagGroup=new THREE.Group();
(function(){
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,4.4,6),mat(0xe8e8e8,0.5));
  pole.position.y=2.2; pole.castShadow=true; flagGroup.add(pole);
  const flagShape=new THREE.Shape();
  flagShape.moveTo(0,0); flagShape.lineTo(1.7,-0.42); flagShape.lineTo(0,-0.85); flagShape.closePath();
  const flag=new THREE.Mesh(new THREE.ShapeGeometry(flagShape),
    new THREE.MeshStandardMaterial({color:0xffd23f,side:THREE.DoubleSide,roughness:0.7}));
  flag.position.y=4.3; flagGroup.add(flag);
  flagGroup.position.set(DOCK.x-2.3,DOCK.deckY,DOCK.z1+3.4);
  scene.add(flagGroup);
})();

/* channel buoys bobbing on the swell */
export const buoys=[];
[[24,74],[24,104],[24,134],[-16,84],[-16,118]].forEach(function(p,i){
  const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.ConeGeometry(0.75,1.5,10),mat(i%2?0xffd23f:0xff5a4e,0.55));
  body.position.y=0.55; body.castShadow=true; g.add(body);
  const band=new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.68,0.4,10),mat(0xffffff,0.55));
  band.position.y=0.25; g.add(band);
  g.position.set(p[0],0,p[1]); scene.add(g);
  buoys.push({g:g,x:p[0],z:p[1]});
});
/* reef markers: tall orange buoys at the two peaks where the break stands
   up biggest, smaller ones on the shoulders of the wider reef shelf */
[[BREAK.peakAx,96,1],[BREAK.peakBx,96,1],[-82,100,0.72],[92,100,0.72]].forEach(function(p){
  const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.85,1.1,10),mat(0xff6a00,0.5));
  body.position.y=0.45; body.castShadow=true; g.add(body);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,2.6,6),mat(0xffffff,0.5));
  pole.position.y=2.0; pole.castShadow=true; g.add(pole);
  const top=new THREE.Mesh(new THREE.SphereGeometry(0.42,12,10),mat(0xff6a00,0.45));
  top.position.y=3.45; top.castShadow=true; g.add(top);
  const band=new THREE.Mesh(new THREE.CylinderGeometry(0.68,0.76,0.35,10),mat(0xffffff,0.5));
  band.position.y=0.75; g.add(band);
  g.scale.setScalar(p[2]);
  g.position.set(p[0],0,p[1]); scene.add(g);
  buoys.push({g:g,x:p[0],z:p[1]});
});

/* clouds */
export const clouds=[];
(function(){
  const cm=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.88});
  for(let i=0;i<14;i++){
    const g=new THREE.Group();
    const n=3+(i%3);
    for(let j=0;j<n;j++){
      const s=new THREE.Mesh(new THREE.IcosahedronGeometry(6+((i*7+j*13)%9),0),cm);
      s.position.set(j*8-n*4,((i+j)%3)*1.6,((i*3+j)%5)*2.4);
      s.scale.y=0.45; g.add(s);
    }
    const a=i/14*Math.PI*2, d=380+((i*97)%320);
    g.position.set(Math.cos(a)*d,95+((i*53)%55),Math.sin(a)*d);
    scene.add(g); clouds.push(g);
  }
})();
