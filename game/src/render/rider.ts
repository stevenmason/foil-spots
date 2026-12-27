import * as THREE from 'three';
import { scene } from './scene';
import { mat } from './scenery';

/* ============================== RIDER ============================== */
export const riderGroup=new THREE.Group();       /* position + heading */
export const boardGroup=new THREE.Group();       /* pitch + roll */
riderGroup.add(boardGroup); scene.add(riderGroup);

export function boardMesh(color){
  const s=new THREE.Shape();
  s.moveTo(0,0.95);
  s.bezierCurveTo(0.34,0.75,0.36,0.25,0.34,-0.35);
  s.bezierCurveTo(0.33,-0.75,0.22,-0.92,0,-0.92);
  s.bezierCurveTo(-0.22,-0.92,-0.33,-0.75,-0.34,-0.35);
  s.bezierCurveTo(-0.36,0.25,-0.34,0.75,0,0.95);
  const g=new THREE.ExtrudeGeometry(s,{depth:0.075,bevelEnabled:true,bevelThickness:0.03,bevelSize:0.03,bevelSegments:2,curveSegments:14});
  g.rotateX(Math.PI/2); /* shape Y (length) -> +Z? rotateX(+90): Y->Z... checked visually */
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:color,roughness:0.35,metalness:0.05}));
  m.castShadow=true;
  return m;
}
export const board=boardMesh(0xffb020); boardGroup.add(board);
export const deckStripe=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.02,1.5),mat(0xffffff,0.5));
deckStripe.position.set(0,0.055,0); boardGroup.add(deckStripe);
export const deckPad=new THREE.Mesh(new THREE.BoxGeometry(0.5,0.025,0.85),mat(0x123a4d,0.9));
deckPad.position.set(0,0.06,-0.28); boardGroup.add(deckPad);

/* foil: mast + fuselage + wings (rebuilt per foil choice) */
export const foilGroup=new THREE.Group(); boardGroup.add(foilGroup);
export const carbonMat=new THREE.MeshStandardMaterial({color:0x1c2733,roughness:0.35,metalness:0.55});
export function wingMesh(span,chord,color){
  const s=new THREE.Shape();
  s.moveTo(-span/2,0);
  s.quadraticCurveTo(-span/2,chord*0.55,-span*0.18,chord*0.62);
  s.lineTo(span*0.18,chord*0.62);
  s.quadraticCurveTo(span/2,chord*0.55,span/2,0);
  s.quadraticCurveTo(span*0.2,-chord*0.42,0,-chord*0.42);
  s.quadraticCurveTo(-span*0.2,-chord*0.42,-span/2,0);
  const g=new THREE.ExtrudeGeometry(s,{depth:0.028,bevelEnabled:true,bevelThickness:0.012,bevelSize:0.012,bevelSegments:1,curveSegments:10});
  g.rotateX(Math.PI/2);
  const m=new THREE.Mesh(g,new THREE.MeshStandardMaterial({color:color,roughness:0.3,metalness:0.25}));
  m.castShadow=true;
  return m;
}
export function buildFoilVisual(f){
  while(foilGroup.children.length)foilGroup.remove(foilGroup.children[0]);
  const mast=new THREE.Mesh(new THREE.BoxGeometry(0.035,0.88,0.13),carbonMat);
  mast.position.set(0,-0.46,-0.12); mast.castShadow=true; foilGroup.add(mast);
  const fuse=new THREE.Mesh(new THREE.CylinderGeometry(0.032,0.026,0.92,8),carbonMat);
  fuse.rotation.x=Math.PI/2; fuse.position.set(0,-0.90,-0.05); foilGroup.add(fuse);
  const front=wingMesh(f.wingSpan,f.wingChord,f.color);
  front.position.set(0,-0.90,0.30); foilGroup.add(front);
  const tail=wingMesh(f.wingSpan*0.42,f.wingChord*0.62,0x1c2733);
  tail.position.set(0,-0.86,-0.48); foilGroup.add(tail);
  board.material.color.set(f.color);
}

/* stylised rider with procedural limbs */
export const skinMat=mat(0xd99a68,0.65), suitMat=mat(0x0e7490,0.7), vestMat=mat(0xff5a4e,0.65);
export function limb(r:number,material?:THREE.Material){
  const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r*0.85,1,8),material);
  m.castShadow=true; boardGroup.add(m); return m;
}
export const _va=new THREE.Vector3(),_vb=new THREE.Vector3(),_vm=new THREE.Vector3(),_up=new THREE.Vector3(0,1,0);
export function setLimb(mesh,ax,ay,az,bx,by,bz){
  _va.set(ax,ay,az); _vb.set(bx,by,bz);
  _vm.addVectors(_va,_vb).multiplyScalar(0.5);
  mesh.position.copy(_vm);
  const len=_va.distanceTo(_vb);
  mesh.scale.set(1,len,1);
  _vb.sub(_va).normalize();
  mesh.quaternion.setFromUnitVectors(_up,_vb);
}
export const thighL=limb(0.085,suitMat),thighR=limb(0.085,suitMat),
    shinL=limb(0.065,skinMat),shinR=limb(0.065,skinMat),
    armUL=limb(0.055,skinMat),armUR=limb(0.055,skinMat),
    armFL=limb(0.045,skinMat),armFR=limb(0.045,skinMat),
    torso=limb(0.16,vestMat);
export const head=new THREE.Mesh(new THREE.SphereGeometry(0.145,14,12),skinMat);
head.castShadow=true; boardGroup.add(head);
export const cap=new THREE.Mesh(new THREE.SphereGeometry(0.155,14,8,0,Math.PI*2,0,Math.PI*0.52),mat(0xffd23f,0.6));
boardGroup.add(cap);
export const capBrim=new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.17,0.025,12),mat(0xffd23f,0.6));
boardGroup.add(capBrim);
export const footL=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.05,0.27),skinMat);
footL.position.set(-0.13,0.1,0.28); boardGroup.add(footL);
export const footR=new THREE.Mesh(new THREE.BoxGeometry(0.11,0.05,0.27),skinMat);
footR.position.set(0.13,0.1,-0.42); boardGroup.add(footR);

/* pose: crouch 0..1 (pump), lean = roll lean, armSwing */
export function poseRider(crouch,lean,armSwing,t){
  const hipY=0.98-crouch*0.30, hipZ=-0.05-crouch*0.06, hipX=lean*0.10;
  const shoY=hipY+0.58, shoZ=hipZ+0.10+Math.sin(t*1.7)*0.012, shoX=hipX+lean*0.14;
  /* legs: front foot z .28, back foot z -.42, knees forward */
  const kneeFY=0.52-crouch*0.16, kneeFZ=0.42+crouch*0.10;
  const kneeBY=0.50-crouch*0.18, kneeBZ=-0.16+crouch*0.12;
  setLimb(thighL,hipX-0.11,hipY,hipZ+0.05,-0.15,kneeFY,kneeFZ);
  setLimb(shinL,-0.15,kneeFY,kneeFZ,-0.13,0.13,0.28);
  setLimb(thighR,hipX+0.11,hipY,hipZ-0.05,0.16,kneeBY,kneeBZ);
  setLimb(shinR,0.16,kneeBY,kneeBZ,0.13,0.13,-0.42);
  setLimb(torso,hipX,hipY,hipZ,shoX,shoY,shoZ);
  /* arms out for balance, swinging with pump */
  const sw=armSwing*0.35;
  const handLY=shoY-0.44+sw, handLZ=shoZ+0.18+sw*0.6;
  const handRY=shoY-0.44-sw, handRZ=shoZ-0.22-sw*0.6;
  setLimb(armUL,shoX-0.17,shoY-0.03,shoZ,shoX-0.48,shoY-0.24+sw*0.7,shoZ+0.06);
  setLimb(armFL,shoX-0.48,shoY-0.24+sw*0.7,shoZ+0.06,shoX-0.56,handLY,handLZ);
  setLimb(armUR,shoX+0.17,shoY-0.03,shoZ,shoX+0.48,shoY-0.24-sw*0.7,shoZ-0.06);
  setLimb(armFR,shoX+0.48,shoY-0.24-sw*0.7,shoZ-0.06,shoX+0.56,handRY,handRZ);
  head.position.set(shoX,shoY+0.24,shoZ+0.03);
  cap.position.copy(head.position); cap.position.y+=0.015;
  capBrim.position.set(shoX,shoY+0.30,shoZ+0.14);
}

/* blob shadow on water */
export const blobShadow=new THREE.Mesh(new THREE.CircleGeometry(0.78,24).rotateX(-Math.PI/2),
  new THREE.MeshBasicMaterial({color:0x00334d,transparent:true,opacity:0.35,depthWrite:false}));
blobShadow.renderOrder=2; scene.add(blobShadow);
