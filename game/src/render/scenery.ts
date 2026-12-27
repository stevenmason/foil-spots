import * as THREE from 'three';
import { scene } from './scene';
import { BREAK } from '../waves';
import { ISLANDS, dockPoint, islandTerrain, type IslandDef } from '../islands';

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
export function buildIsland(cx,cz,r,peak,seed,storm?:boolean){
  const seg=44,rings=16,pos=[],col=[],idx=[];
  const sand=new THREE.Color(storm?0x6b6259:0xf6d38a),grass=new THREE.Color(storm?0x3d4a42:0x2fbf5a),
      grass2=new THREE.Color(storm?0x232b33:0x1e9e4a),rock=new THREE.Color(storm?0x2e343c:0x8a7f72),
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
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.95,flatShading:true,fog:!storm}));
  m.receiveShadow=true;m.castShadow=true;
  return m;
}
scene.add(buildIsland(ISLAND.x,ISLAND.z,ISLAND.r,ISLAND.peak,1.3));
/** Highest terrain at a point across home + every discoverable island —
 *  the beaching/collision surface. */
export function terrainHeight(x,z){
  let h=islandHeight(x,z);
  for(const isl of ISLANDS)h=Math.max(h,islandTerrain(isl,x,z));
  return h;
}

/* palms */
export const trunkMat=mat(0x9a6a44,0.9), frondMat=mat(0x16a34a,0.8,true), frondMat2=mat(0x22c55e,0.8,true);
export function palm(x,z,s,lean,rot,groundY?:number){
  const g=new THREE.Group();
  const y0=groundY==null?islandHeight(x,z):groundY;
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
  return g;
}
export const palmSpots=[[14,-8,1.15],[-16,-4,1.0],[8,16,1.25],[-10,14,0.9],[20,6,0.95],[-22,8,1.1],
 [4,-20,1.05],[-6,-16,0.85],[24,-14,0.8],[-26,-12,0.9],[16,20,0.85],[-18,20,0.8],[0,24,1.0],[26,14,0.75]];
palmSpots.forEach(function(p,i){scene.add(palm(p[0],p[1],p[2],(i%3-1)*0.09,i*1.7));});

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

/* ================= discoverable islands =================
   Each island is a group (mesh + palms + dock + name label) shown only
   when the rider is near enough for it to emerge from the fog, or once
   discovered and in range — hidden land stays hidden. Storm Island is
   the exception: fog-free dark peak + cloud cap, always visible as the
   distant landmark you earn your way to. */
function nameLabel(isl:IslandDef){
  const c=document.createElement('canvas');c.width=512;c.height=96;
  const g=c.getContext('2d') as CanvasRenderingContext2D;
  g.font='900 52px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.shadowColor='rgba(0,30,50,.85)';g.shadowBlur=12;
  g.fillStyle=isl.storm?'#fda4af':'#ffffff';
  g.fillText((isl.storm?'⛈ ':'🏝 ')+isl.name,256,50);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
  const w=Math.max(46,isl.r*1.15);
  sp.scale.set(w,w*96/512,1);
  sp.position.set(isl.x,isl.peak+16,isl.z);
  sp.visible=false;
  return sp;
}
function islandDock(isl:IslandDef){
  const g=new THREE.Group();
  const dp=dockPoint(isl);
  const ux=Math.sin(dp.heading),uz=Math.cos(dp.heading);
  const plankMat=mat(0xb07a4a,0.9),postMat=mat(0x6e4c2c,0.95);
  for(let i=0;i<9;i++){
    const back=i*2.1;
    const plank=new THREE.Mesh(new THREE.BoxGeometry(3.2,0.14,1.9),plankMat);
    plank.position.set(dp.x-ux*back,1.15,dp.z-uz*back);
    plank.rotation.y=dp.heading;plank.castShadow=true;g.add(plank);
    if(i%3===0)for(const sd of [-1,1]){
      const post=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.18,3.6,7),postMat);
      post.position.set(dp.x-ux*back+uz*sd*1.35,-0.4,dp.z-uz*back-ux*sd*1.35);
      g.add(post);
    }
  }
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.07,5,6),mat(0xe8e8e8,0.5));
  pole.position.set(dp.x+uz*1.6,3.6,dp.z-ux*1.6);g.add(pole);
  const flag=new THREE.Mesh(new THREE.ConeGeometry(0.85,2.2,4),
    mat(isl.storm?0xef4444:0xffd23f,0.6,true));
  flag.rotation.z=-Math.PI/2;flag.position.set(dp.x+uz*1.6+1.1,5.6,dp.z-ux*1.6);g.add(flag);
  return g;
}
export const islandGroups:Record<string,THREE.Group>={};
export const islandLabels:Record<string,THREE.Sprite>={};
for(const isl of ISLANDS){
  const g=new THREE.Group();
  g.add(buildIsland(isl.x,isl.z,isl.r,isl.peak,isl.seed,isl.storm));
  if(!isl.storm){
    for(let i=0;i<7;i++){
      const a=isl.seed+i*2.4,rr=isl.r*(0.35+((i*37)%10)/22);
      const px=isl.x+Math.cos(a)*rr,pz=isl.z+Math.sin(a)*rr;
      const gy=islandTerrain(isl,px,pz);
      if(gy>0.8)g.add(palm(px,pz,0.9+((i*29)%10)/18,(i%3-1)*0.09,i*1.7,gy));
    }
  }else{
    /* storm cloud cap: dark, fog-free, always on the horizon */
    const cm=new THREE.MeshBasicMaterial({color:0x2b3442,transparent:true,opacity:0.92,fog:false});
    const cap=new THREE.Group();
    for(let i=0;i<9;i++){
      const s=new THREE.Mesh(new THREE.IcosahedronGeometry(38+((i*53)%46),0),cm);
      const a=i/9*Math.PI*2;
      s.position.set(Math.cos(a)*70,isl.peak+52+((i*31)%22),Math.sin(a)*70);
      s.scale.y=0.42;cap.add(s);
    }
    const top=new THREE.Mesh(new THREE.IcosahedronGeometry(85,0),cm);
    top.position.y=isl.peak+78;top.scale.y=0.4;cap.add(top);
    cap.position.set(isl.x,0,isl.z);
    g.add(cap);
  }
  g.add(islandDock(isl));
  const label=nameLabel(isl);
  islandLabels[isl.id]=label;
  scene.add(label);
  g.visible=!!isl.storm;
  islandGroups[isl.id]=g;
  scene.add(g);
}
/** Reveal islands as the rider nears them (fog does the soft edge);
 *  name labels only once discovered. Storm Island never hides. */
export function updateIslandVisibility(x:number,z:number,discovered:string[]){
  for(const isl of ISLANDS){
    const d=Math.hypot(x-isl.x,z-isl.z);
    islandGroups[isl.id].visible=!!isl.storm||d<760;
    islandLabels[isl.id].visible=discovered.includes(isl.id)&&d<950;
  }
}
