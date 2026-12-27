import * as THREE from 'three';
import { scene } from './scene';
import { BREAK, waveHeight } from '../waves';
import { ISLANDS, dockPoint, islandTerrain, type IslandDef } from '../islands';
import { AREAS, HARBOUR_HEADLANDS, LAKE_GATES, LAKE_RING, SUNSET_ISLET,
  areaTerrain, type AreaDef } from '../areas';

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
export function buildIsland(cx,cz,r,peak,seed,storm?:boolean,paradise?:boolean){
  const seg=44,rings=16,pos=[],col=[],idx=[];
  const sand=new THREE.Color(storm?0x6b6259:paradise?0xfbe8b8:0xf6d38a),
      grass=new THREE.Color(storm?0x3d4a42:paradise?0x34d977:0x2fbf5a),
      grass2=new THREE.Color(storm?0x232b33:paradise?0x12b76a:0x1e9e4a),
      rock=new THREE.Color(storm?0x2e343c:0x8a7f72),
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
  return Math.max(h,areaTerrain(x,z));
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
   up biggest, smaller ones on the shoulders of the wider reef shelf.
   They mark the ACTIVE reef: when the swell reverses, the reef mirrors
   to the north shore and the buoys move with it (setReefBuoySide). */
export const reefBuoys:any[]=[];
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
  const entry={g:g,x:p[0],z:p[1]};
  buoys.push(entry); reefBuoys.push(entry);
});
let reefBuoySide=1;
export function setReefBuoySide(sign:number){
  if(sign===reefBuoySide)return;
  reefBuoySide=sign;
  for(const b of reefBuoys){b.z=Math.abs(b.z)*sign;b.g.position.z=b.z;}
}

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
  g.fillStyle=isl.paradise?'#fde68a':isl.storm?'#fda4af':'#ffffff';
  g.fillText((isl.paradise?'🌈 ':isl.storm?'⛈ ':'🏝 ')+isl.name,256,50);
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
  g.add(buildIsland(isl.x,isl.z,isl.r,isl.peak,isl.seed,isl.storm,isl.paradise));
  if(!isl.storm){
    for(let i=0;i<(isl.paradise?14:7);i++){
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
    islandGroups[isl.id].visible=!!isl.storm||d<(isl.paradise?950:760);
    islandLabels[isl.id].visible=discovered.includes(isl.id)&&d<950;
  }
}

/* ================= areas: sunset reef / harbour / lake / storm props =================
   Each area's props live in a group shown only when the rider is within
   ~950 m (fog does the soft edge), so the extra geometry costs nothing
   at home. Terrain collision matches areaTerrain() in areas.ts. */
export const areaGroups:Record<string,THREE.Group>={};
export const areaLabels:Record<string,THREE.Sprite>={};
export const windFlags:THREE.Group[]=[];
function areaLabel(area:AreaDef){
  const c=document.createElement('canvas');c.width=640;c.height=96;
  const g=c.getContext('2d') as CanvasRenderingContext2D;
  g.font='900 50px system-ui,sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.shadowColor='rgba(0,30,50,.85)';g.shadowBlur=12;
  g.fillStyle=area.id==='foil-paradise'?'#fde68a':area.id==='storm-island'?'#fda4af':'#ffffff';
  g.fillText(area.icon+' '+area.name,320,50);
  const tex=new THREE.CanvasTexture(c);tex.colorSpace=THREE.SRGBColorSpace;
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,transparent:true,depthWrite:false}));
  sp.scale.set(64,64*96/640,1);
  sp.position.set(area.x,27,area.z);
  sp.visible=false;
  return sp;
}
function genericDock(x:number,z:number,heading:number,len:number){
  const g=new THREE.Group();
  const ux=Math.sin(heading),uz=Math.cos(heading);
  const plankMat=mat(0xb07a4a,0.9),postMat=mat(0x6e4c2c,0.95);
  for(let d=0;d<len;d+=2.1){
    const plank=new THREE.Mesh(new THREE.BoxGeometry(3.4,0.14,1.95),plankMat);
    plank.position.set(x+ux*d,1.15,z+uz*d);
    plank.rotation.y=heading;plank.castShadow=true;plank.receiveShadow=true;g.add(plank);
    if(Math.round(d)%6===0)for(const sd of [-1,1]){
      const post=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.18,3.6,7),postMat);
      post.position.set(x+ux*d+uz*sd*1.4,-0.4,z+uz*d-ux*sd*1.4);
      g.add(post);
    }
  }
  return g;
}
function markerBuoy(x:number,z:number,color:number,scale=1){
  const g=new THREE.Group();
  const body=new THREE.Mesh(new THREE.CylinderGeometry(0.55,0.85,1.1,10),mat(color,0.5));
  body.position.y=0.45;body.castShadow=true;g.add(body);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,2.6,6),mat(0xffffff,0.5));
  pole.position.y=2.0;g.add(pole);
  const top=new THREE.Mesh(new THREE.SphereGeometry(0.42,12,10),mat(color,0.45));
  top.position.y=3.45;top.castShadow=true;g.add(top);
  g.scale.setScalar(scale);
  g.position.set(x,0,z);
  buoys.push({g:g,x:x,z:z});
  return g;
}
function windFlag(x:number,y:number,z:number,heading:number,color:number){
  const g=new THREE.Group();
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.06,4.6,6),mat(0xe8e8e8,0.5));
  pole.position.y=2.3;pole.castShadow=true;g.add(pole);
  const flag=new THREE.Mesh(new THREE.ConeGeometry(0.55,2.6,6),mat(color,0.6,true));
  flag.rotation.z=-Math.PI/2; /* cone points +X locally */
  flag.position.set(1.35,4.35,0);flag.castShadow=true;g.add(flag);
  g.position.set(x,y,z);
  g.rotation.y=heading-Math.PI/2; /* local +X -> wind heading */
  /* flutter is set absolutely from sim time around this base yaw in
     the main loop — accumulating += per frame made it frame-rate
     dependent and spun the flags while paused (frozen t, constant
     increment every frame) */
  g.userData.baseYaw=g.rotation.y;
  windFlags.push(g);
  return g;
}

/* --- Sunset Reef: low palm islet, peak buoys, warm rocks --- */
(function(){
  const g=new THREE.Group();
  g.add(buildIsland(SUNSET_ISLET.x,SUNSET_ISLET.z,SUNSET_ISLET.r,SUNSET_ISLET.peak,3.7));
  for(let i=0;i<6;i++){
    const a=3.7+i*2.2,rr=SUNSET_ISLET.r*(0.35+((i*37)%10)/24);
    const px=SUNSET_ISLET.x+Math.cos(a)*rr,pz=SUNSET_ISLET.z+Math.sin(a)*rr;
    const gy=areaTerrain(px,pz);
    if(gy>0.7)g.add(palm(px,pz,1.0,(i%3-1)*0.12,i*1.9,gy));
  }
  g.add(markerBuoy(-720,190,0xff6a00,1.15));
  g.add(markerBuoy(-790,205,0xff6a00,0.8));
  g.add(markerBuoy(-650,205,0xff6a00,0.8));
  areaGroups['sunset-reef']=g;scene.add(g);
})();

/* --- Harbour: headlands, dock, containers + crane, boats, channel --- */
(function(){
  const g=new THREE.Group();
  for(const hd of HARBOUR_HEADLANDS)
    g.add(buildIsland(hd.x,hd.z,hd.r,hd.peak,hd.x*0.01));
  g.add(genericDock(560,520,Math.atan2(0.66,0.75),34));
  g.add(windFlag(560,1.15,520,Math.atan2(0.66,0.75),0x38bdf8));
  g.add(windFlag(700,2,640,Math.atan2(0.66,0.75),0x38bdf8));
  /* containers + crane on the north-east headland */
  const contColors=[0xef4444,0x0ea5c6,0xf59e0b,0x22c55e,0x8b5cf6];
  for(let i=0;i<8;i++){
    const cx=930+(i%4)*14,cz=505+Math.floor(i/4)*9;
    const box=new THREE.Mesh(new THREE.BoxGeometry(12,4.2,5),mat(contColors[i%5],0.7));
    box.position.set(cx,areaTerrain(cx,cz)+2.1,cz);
    box.rotation.y=0.7;box.castShadow=true;g.add(box);
  }
  const craneMat=mat(0xf59e0b,0.6);
  const crane=new THREE.Group();
  for(const sd of [-1,1]){
    const leg=new THREE.Mesh(new THREE.BoxGeometry(1.4,26,1.4),craneMat);
    leg.position.set(sd*8,13,0);leg.castShadow=true;crane.add(leg);
  }
  const boom=new THREE.Mesh(new THREE.BoxGeometry(34,1.6,1.6),craneMat);
  boom.position.set(-6,26.5,0);boom.castShadow=true;crane.add(boom);
  const cable=new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.06,15,5),mat(0x334155,0.6));
  cable.position.set(-19,18.5,0);crane.add(cable);
  crane.position.set(905,areaTerrain(905,540),540);
  crane.rotation.y=0.7;
  g.add(crane);
  /* moored boats bobbing in the channel margins */
  const boatSpots=[[660,760,0.8],[850,640,2.4],[730,860,1.9],[900,760,0.3]];
  for(const bs of boatSpots){
    const boat=new THREE.Group();
    const hull=new THREE.Mesh(new THREE.BoxGeometry(2.6,1.1,7.5),mat(0xf8fafc,0.55));
    hull.position.y=0.45;hull.castShadow=true;boat.add(hull);
    const stripe=new THREE.Mesh(new THREE.BoxGeometry(2.7,0.35,7.6),mat(0x0ea5c6,0.55));
    stripe.position.y=0.85;boat.add(stripe);
    const mast=new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.09,8.5,6),mat(0xe8e8e8,0.5));
    mast.position.y=4.6;mast.castShadow=true;boat.add(mast);
    const sail=new THREE.Mesh(new THREE.ConeGeometry(1.7,6.5,4),mat(0xffffff,0.7,true));
    sail.position.set(0,4.4,-1.1);sail.scale.set(0.18,1,1);boat.add(sail);
    boat.position.set(bs[0],0,bs[1]);boat.rotation.y=bs[2];
    buoys.push({g:boat,x:bs[0],z:bs[1]});
    g.add(boat);
  }
  /* channel markers: green/red pairs down the downwind line */
  for(let i=0;i<4;i++){
    const cx=620+i*95,cz=580+i*108;
    g.add(markerBuoy(cx-42,cz+37,0x22c55e,0.85));
    g.add(markerBuoy(cx+42,cz-37,0xef4444,0.85));
  }
  areaGroups['harbour']=g;scene.add(g);
})();

/* --- Lake: hill ring, dock, hut, numbered-feel gate buoys --- */
export const gateBuoyMats:THREE.MeshStandardMaterial[][]=[];
(function(){
  const g=new THREE.Group();
  /* hill ring as a custom band mesh matching areaTerrain's ring */
  const seg=72,pos:number[]=[],col:number[]=[],idx:number[]=[];
  const grass=new THREE.Color(0x2f8f4e),grass2=new THREE.Color(0x1e6e3e),
        sand=new THREE.Color(0xe8cf92),cTmp=new THREE.Color();
  for(let j=0;j<=4;j++){
    const rr=LAKE_RING.r-78+j*42;
    for(let i=0;i<=seg;i++){
      const a=i/seg*Math.PI*2;
      const x=LAKE_RING.x+Math.cos(a)*rr,z=LAKE_RING.z+Math.sin(a)*rr;
      const y=Math.max(areaTerrain(x,z),-2.4);
      pos.push(x,y,z);
      if(y<0.6)cTmp.copy(sand);
      else cTmp.copy(grass).lerp(grass2,Math.min(1,y/LAKE_RING.peak));
      col.push(cTmp.r,cTmp.g,cTmp.b);
    }
  }
  for(let j=0;j<4;j++)for(let i=0;i<seg;i++){
    const a0=j*(seg+1)+i,b0=a0+seg+1;
    idx.push(a0,a0+1,b0,b0,a0+1,b0+1);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  const hills=new THREE.Mesh(geo,new THREE.MeshStandardMaterial(
    {vertexColors:true,roughness:0.95,flatShading:true}));
  hills.receiveShadow=true;hills.castShadow=true;
  g.add(hills);
  for(let i=0;i<10;i++){
    const a=0.6+i*0.62;
    const px=LAKE_RING.x+Math.cos(a)*(LAKE_RING.r-18),
          pz=LAKE_RING.z+Math.sin(a)*(LAKE_RING.r-18);
    const gy=areaTerrain(px,pz);
    if(gy>1.2)g.add(palm(px,pz,1.05,(i%3-1)*0.08,i*2.3,gy));
  }
  g.add(genericDock(-180,818,0,30));
  g.add(windFlag(-183,1.15,846,0,0xa3e635));
  /* gates: buoy pairs either side of each course point */
  LAKE_GATES.forEach(function(gate,gi){
    const next=LAKE_GATES[(gi+1)%LAKE_GATES.length];
    const dx=next.x-gate.x,dz=next.z-gate.z,dl=Math.hypot(dx,dz)||1;
    const px=-dz/dl,pz=dx/dl;
    const mats:THREE.MeshStandardMaterial[]=[];
    for(const sd of [-1,1]){
      const bx=gate.x+px*sd*11,bz=gate.z+pz*sd*11;
      const bg=new THREE.Group();
      const bodyMat=mat(0xffd23f,0.5);mats.push(bodyMat);
      const body=new THREE.Mesh(new THREE.ConeGeometry(0.85,1.7,10),bodyMat);
      body.position.y=0.6;body.castShadow=true;bg.add(body);
      const band=new THREE.Mesh(new THREE.CylinderGeometry(0.62,0.75,0.4,10),mat(0xffffff,0.5));
      band.position.y=0.28;bg.add(band);
      bg.position.set(bx,0,bz);
      buoys.push({g:bg,x:bx,z:bz});
      g.add(bg);
    }
    gateBuoyMats.push(mats);
  });
  areaGroups['lake']=g;scene.add(g);
})();
/** Highlight the next lake gate (green), others yellow, cleared grey. */
export function updateGateHighlight(nextIdx:number){
  gateBuoyMats.forEach(function(mats,i){
    const color=i===nextIdx?0x22c55e:(i<nextIdx?0x94a3b8:0xffd23f);
    for(const m of mats)m.color.set(color);
  });
}

/* --- Storm props: sea stacks + warning buoys around the island --- */
(function(){
  const g=new THREE.Group();
  const stackMat=mat(0x2e343c,0.95,true);
  /* offsets from the storm centre, so props follow the island if
     the layout moves again */
  const sc=AREAS[0];
  const stacks=[[220,210,26],[-230,220,34],[160,-210,22],[-210,-190,30]];
  for(const st of stacks){
    const rock=new THREE.Mesh(new THREE.ConeGeometry(st[2]*0.55,st[2],7),stackMat);
    rock.position.set(sc.x+st[0],st[2]*0.28,sc.z+st[1]);
    rock.rotation.y=st[0]*0.01;rock.castShadow=true;g.add(rock);
  }
  g.add(markerBuoy(sc.x+210,sc.z+260,0xef4444,1.3));
  g.add(markerBuoy(sc.x+110,sc.z+330,0xef4444,1.1));
  areaGroups['storm-island']=g;scene.add(g);
})();


/* --- Foil Paradise: rainbow, dolphins, flowers, bay buoys ---
   The reward island. Rainbow arcs over the island (double arc,
   fog-free so it beckons once discovered); a pod of dolphins leaps
   in the bay on looping arcs, bobbing on the same wave field. */
export const rainbowGroup=new THREE.Group();
(function(){
  const pc=AREAS[4];
  const bands=[0xef4444,0xf97316,0xfacc15,0x22c55e,0x38bdf8,0x818cf8,0xe879f9];
  const arc=function(radius:number,tube:number,opacity:number,reverse:boolean){
    bands.forEach(function(color,i){
      const mat=new THREE.MeshBasicMaterial({color:color,transparent:true,
        opacity:opacity,side:THREE.DoubleSide,fog:false,depthWrite:false});
      const band=new THREE.Mesh(
        new THREE.TorusGeometry(radius+(reverse?-i:i)*tube*1.55,tube,8,64,Math.PI),mat);
      rainbowGroup.add(band);
    });
  };
  arc(250,6.5,0.5,false);
  arc(315,5,0.22,true); /* fainter outer double-rainbow, colours flipped */
  rainbowGroup.position.set(pc.x,-6,pc.z);
  /* arc plane faces home (north-east), so the approach ride sees it */
  rainbowGroup.rotation.y=Math.atan2(0.64,-0.77);
  rainbowGroup.visible=false;
  scene.add(rainbowGroup);
})();
interface Dolphin{g:THREE.Group;splash:THREE.Mesh;cx:number;cz:number;
  radius:number;a0:number;orbit:number;period:number;phase:number}
export const dolphins:Dolphin[]=[];
function buildDolphin(scale:number){
  const g=new THREE.Group();
  const top=mat(0x5b8db8,0.45),belly=mat(0xf1f8fc,0.5);
  const body=new THREE.Mesh(new THREE.SphereGeometry(0.55,14,10),top);
  body.scale.set(0.72,0.78,2.6);body.castShadow=true;g.add(body);
  const underside=new THREE.Mesh(new THREE.SphereGeometry(0.5,14,10),belly);
  underside.scale.set(0.66,0.66,2.45);underside.position.y=-0.14;g.add(underside);
  const snout=new THREE.Mesh(new THREE.ConeGeometry(0.2,0.85,10),top);
  snout.rotation.x=Math.PI/2;snout.position.set(0,-0.05,1.65);g.add(snout);
  const dorsal=new THREE.Mesh(new THREE.ConeGeometry(0.34,0.85,4),top);
  dorsal.scale.set(0.22,1,1);dorsal.rotation.x=-0.5;
  dorsal.position.set(0,0.62,-0.15);g.add(dorsal);
  for(const sd of [-1,1]){
    const fin=new THREE.Mesh(new THREE.ConeGeometry(0.3,1.05,4),top);
    fin.scale.set(0.2,1,1);
    fin.rotation.z=sd*1.15;fin.rotation.x=0.35;
    fin.position.set(sd*0.55,-0.3,0.55);g.add(fin);
    const fluke=new THREE.Mesh(new THREE.ConeGeometry(0.42,1.15,4),top);
    fluke.scale.set(1,0.18,1);
    fluke.rotation.z=sd*1.35;
    fluke.position.set(sd*0.5,0.08,-1.72);g.add(fluke);
  }
  g.scale.setScalar(scale);
  return g;
}
(function(){
  const g=new THREE.Group();
  const pc=AREAS[4];
  /* flower dots on the slopes + turquoise/pink bay buoys */
  const flowerColors=[0xf472b6,0xfacc15,0xfb923c,0xe879f9,0xffffff];
  const isl=ISLANDS[ISLANDS.length-1];
  for(let i=0;i<46;i++){
    const a=i*2.39996,rr=isl.r*(0.3+((i*37)%10)/17);
    const px=isl.x+Math.cos(a)*rr,pz=isl.z+Math.sin(a)*rr;
    const gy=islandTerrain(isl,px,pz);
    if(gy<0.7)continue;
    const f=new THREE.Mesh(new THREE.SphereGeometry(0.42,8,6),
      mat(flowerColors[i%flowerColors.length],0.6));
    f.position.set(px,gy+0.35,pz);g.add(f);
  }
  g.add(markerBuoy(pc.x+150,pc.z+120,0x2dd4bf,1.15));
  g.add(markerBuoy(pc.x-40,pc.z+215,0xf472b6,1.0));
  g.add(markerBuoy(pc.x+235,pc.z-60,0x2dd4bf,1.0));
  /* dolphin pod leaping around the bay, north-east of the island */
  const splashMat=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,
    opacity:0,depthWrite:false});
  for(let i=0;i<6;i++){
    const d=buildDolphin(1.15+((i*29)%10)/22);
    const splash=new THREE.Mesh(new THREE.TorusGeometry(1.6,0.22,6,20),
      splashMat.clone());
    splash.rotation.x=Math.PI/2;
    g.add(d);g.add(splash);
    dolphins.push({g:d,splash:splash,
      cx:pc.x+120+((i*53)%90)-45,cz:pc.z-150+((i*71)%110)-55,
      radius:26+((i*37)%30),a0:i*1.13,orbit:0.10+((i*17)%10)/160,
      period:3.6+((i*23)%10)/6,phase:i*0.37});
  }
  areaGroups['foil-paradise']=g;scene.add(g);
})();
/** Animate the pod: looping leap arcs over the live wave surface,
 *  splash ring where each dolphin leaves/enters. Cheap: six models. */
export function updateParadise(t:number){
  for(const d of dolphins){
    const a=d.a0+t*d.orbit;
    const x=d.cx+Math.cos(a)*d.radius,z=d.cz+Math.sin(a)*d.radius;
    const u=((t/d.period+d.phase)%1+1)%1;
    const leap=u<0.45?Math.sin(Math.PI*u/0.45):0;
    const y=waveHeight(x,z,t)-0.55+leap*3.1;
    d.g.position.set(x,y,z);
    /* heading tangent to the orbit; pitch follows the leap arc */
    d.g.rotation.y=Math.atan2(-Math.sin(a),Math.cos(a))+Math.PI/2;
    d.g.rotation.x=u<0.45?-Math.cos(Math.PI*u/0.45)*0.85:0.15;
    const splashK=u<0.08?1-u/0.08:(u>0.37&&u<0.5?1-Math.abs(u-0.45)/0.05:0);
    const sm=d.splash.material as THREE.MeshBasicMaterial;
    sm.opacity=Math.max(0,splashK)*0.75;
    d.splash.position.set(x,waveHeight(x,z,t)+0.12,z);
    const sc=1+Math.max(0,splashK)*1.6;
    d.splash.scale.set(sc,sc,1);
  }
}

for(const area of AREAS){
  const label=areaLabel(area);
  areaLabels[area.id]=label;
  scene.add(label);
  if(areaGroups[area.id])areaGroups[area.id].visible=false;
}
/** Reveal area props as the rider nears them; labels once unlocked. */
export function updateAreaVisibility(x:number,z:number,unlocked:(id:string)=>boolean){
  for(const area of AREAS){
    const d=Math.hypot(x-area.x,z-area.z);
    if(areaGroups[area.id])areaGroups[area.id].visible=d<area.r+650;
    areaLabels[area.id].visible=unlocked(area.id)&&d<1050;
    if(area.id==='foil-paradise')
      rainbowGroup.visible=unlocked(area.id)&&d<2100;
  }
}
