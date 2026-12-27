import * as THREE from 'three';
import { scene } from './scene';
import { boardMesh } from './rider';
import type { GhostPose } from '../records';
import { MAST_LENGTH } from '../config';

/* Translucent best-run ghost: simplified rider + board + mast, cyan
   and see-through so it reads as a recording, never a rival you can
   hit. No collision, no shadow. */
const ghostMat=new THREE.MeshStandardMaterial({color:0x67e8f9,transparent:true,
  opacity:0.42,roughness:0.4,depthWrite:false,emissive:0x155e75,emissiveIntensity:0.7});
export const ghostGroup=new THREE.Group();      /* position + heading */
const ghostBoard=new THREE.Group();             /* pitch + roll */
ghostGroup.add(ghostBoard);
ghostGroup.visible=false;
scene.add(ghostGroup);
(function build(){
  const board=boardMesh(0x67e8f9);
  board.material=ghostMat; board.castShadow=false;
  ghostBoard.add(board);
  const mast=new THREE.Mesh(new THREE.BoxGeometry(0.035,MAST_LENGTH-0.02,0.13),ghostMat);
  mast.position.set(0,-(MAST_LENGTH/2)-0.01,-0.12); ghostBoard.add(mast);
  const wing=new THREE.Mesh(new THREE.BoxGeometry(1.05,0.03,0.22),ghostMat);
  wing.position.set(0,-MAST_LENGTH,0.30); ghostBoard.add(wing);
  /* rider: legs, torso, arms, head — proportions close enough at
     chase distance, pose comes from recorded roll/pitch */
  const legGeo=new THREE.CapsuleGeometry(0.075,0.62,4,8);
  for(const [x,z,tilt] of [[-0.11,0.28,0.18],[0.11,-0.34,-0.22]] as const){
    const leg=new THREE.Mesh(legGeo,ghostMat);
    leg.position.set(x,0.46,z); leg.rotation.x=tilt;
    ghostBoard.add(leg);
  }
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(0.17,0.52,4,10),ghostMat);
  torso.position.set(0,1.08,-0.03); torso.rotation.x=0.16;
  ghostBoard.add(torso);
  const armGeo=new THREE.CapsuleGeometry(0.055,0.5,4,8);
  for(const side of [-1,1]){
    const arm=new THREE.Mesh(armGeo,ghostMat);
    arm.position.set(side*0.34,1.12,0.02);
    arm.rotation.z=side*0.85; arm.rotation.x=-0.25;
    ghostBoard.add(arm);
  }
  const head=new THREE.Mesh(new THREE.SphereGeometry(0.13,14,12),ghostMat);
  head.position.set(0,1.62,0.04);
  ghostBoard.add(head);
})();
const DEG=Math.PI/180;
export function updateGhost(pose:GhostPose|null){
  if(!pose||pose.done){ghostGroup.visible=false;return;}
  ghostGroup.visible=true;
  ghostGroup.position.set(pose.x,pose.y,pose.z);
  ghostGroup.rotation.y=pose.heading;
  ghostBoard.rotation.order='ZXY';
  ghostBoard.rotation.x=-pose.pitch*DEG;
  ghostBoard.rotation.z=pose.roll*DEG;
}
export function hideGhost(){ghostGroup.visible=false;}
