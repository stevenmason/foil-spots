import * as THREE from 'three';
import { scene } from './scene';
import { mat } from './scenery';
import { computePose, type Pose, type PoseInput, type Vec } from '../pose';
import { suitByIdx } from '../suits';
import { prefs } from '../prefs';
import { progress } from '../progress';
import { MAST_LENGTH } from '../config';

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
  const mast=new THREE.Mesh(new THREE.BoxGeometry(0.035,MAST_LENGTH-0.02,0.13),carbonMat);
  mast.position.set(0,-(MAST_LENGTH/2)-0.01,-0.12); mast.castShadow=true; foilGroup.add(mast);
  const fuse=new THREE.Mesh(new THREE.CylinderGeometry(0.032,0.026,0.92,8),carbonMat);
  fuse.rotation.x=Math.PI/2; fuse.position.set(0,-MAST_LENGTH,-0.05); foilGroup.add(fuse);
  const front=wingMesh(f.wingSpan,f.wingChord,f.color);
  front.position.set(0,-MAST_LENGTH,0.30); foilGroup.add(front);
  const tail=wingMesh(f.wingSpan*0.42,f.wingChord*0.62,0x1c2733);
  tail.position.set(0,-MAST_LENGTH+0.04,-0.48); foilGroup.add(tail);
  board.material.color.set(f.color);
  /* motor pod on the mast (task 5): visible once bought, prop spins
     under thrust. Rebuilt with the foil so buying shows immediately. */
  motorProp=null;
  if(progress.upgrades.motor>0){
    const pod=new THREE.Mesh(new THREE.CapsuleGeometry(0.055,0.30,4,10),
      new THREE.MeshStandardMaterial({color:0xf59e0b,roughness:0.35,metalness:0.3}));
    pod.rotation.x=Math.PI/2; pod.position.set(0,-0.72,-0.30);
    pod.castShadow=true; foilGroup.add(pod);
    const prop=new THREE.Group(); prop.position.set(0,-0.72,-0.52);
    for(let i=0;i<3;i++){
      const blade=new THREE.Mesh(new THREE.BoxGeometry(0.035,0.34,0.012),carbonMat);
      blade.rotation.z=i*Math.PI*2/3; prop.add(blade);
    }
    foilGroup.add(prop); motorProp=prop;
  }
}
export let motorProp:THREE.Group|null=null;

/* parawing canopy + lines (task 5): an arc wing flown ahead/above,
   scaled in by the deploy animation. Lines run to the rider's hands
   area; exact hand tracking would fight the pose system for little
   visual gain at chase distance. */
export const wingGroup=new THREE.Group(); boardGroup.add(wingGroup);
const canopyMat=new THREE.MeshStandardMaterial({color:0xff5a4e,roughness:0.5,
  side:THREE.DoubleSide,transparent:true,opacity:0.96});
/* arc band extruded along Z: reads as a parawing canopy from chase */
function canopyMesh(mat:THREE.Material,rOut:number,rIn:number,depth:number){
  const shape=new THREE.Shape();
  shape.absarc(0,0,rOut,Math.PI*0.12,Math.PI*0.88,false);
  shape.absarc(0,0,rIn,Math.PI*0.88,Math.PI*0.12,true);
  shape.closePath();
  const g=new THREE.ExtrudeGeometry(shape,{depth:depth,bevelEnabled:true,
    bevelThickness:0.03,bevelSize:0.03,bevelSegments:1,curveSegments:24});
  const m=new THREE.Mesh(g,mat);
  m.scale.set(1,0.52,1);
  m.position.set(0,1.55,0.95);
  m.rotation.x=-0.18;
  m.castShadow=true;
  return m;
}
const canopy=canopyMesh(canopyMat,2.15,1.88,0.72);
wingGroup.add(canopy);
const canopyStripe=canopyMesh(
  new THREE.MeshStandardMaterial({color:0xffffff,roughness:0.5,side:THREE.DoubleSide}),
  2.02,1.96,0.74);
wingGroup.add(canopyStripe);
(function(){
  const pts:number[]=[];
  const handL=new THREE.Vector3(-0.28,1.15,0.25),handR=new THREE.Vector3(0.28,1.15,0.25);
  for(let i=0;i<=8;i++){
    const a=-1+i/4; /* -1..1 across the span */
    const ang=Math.PI*(0.5-a*0.38);
    const top=new THREE.Vector3(Math.cos(ang)*2.0,
      1.55+Math.sin(ang)*2.0*0.52,1.30);
    const hand=a<0?handL:handR;
    pts.push(top.x,top.y,top.z,hand.x,hand.y,hand.z);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pts,3));
  const lines=new THREE.LineSegments(g,
    new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.65}));
  wingGroup.add(lines);
})();
wingGroup.visible=false;
/** Per-frame gear visuals: canopy scale/sway by deploy amount, prop
 *  spin under thrust. Called from main with sim time. */
export function updateGearVisual(t:number,wingK:number,motorOn:boolean,dt:number){
  wingGroup.visible=wingK>0.02;
  if(wingGroup.visible){
    const k=0.25+0.75*wingK;
    wingGroup.scale.set(k,k,k);
    wingGroup.position.y=Math.sin(t*1.7)*0.07*wingK-(1-wingK)*1.4;
    wingGroup.rotation.z=Math.sin(t*1.3)*0.05*wingK;
    canopyMat.color.copy(accentMat.color);
  }
  if(motorProp&&motorOn)motorProp.rotation.z+=dt*55;
}

/* ================= articulated rider =================
   No external assets: tapered limb segments with joint spheres, an
   elliptical torso in a vest, head with cap/sunglasses, hands and
   booties — all posed from the pure IK maths in ../pose.ts. Segment
   count is ~45 small meshes, phone-friendly, and every part is built
   once; posing only moves transforms. */
export const skinMat=mat(0xd99a68,0.6);
export const suitMat=mat(0x0e7490,0.55);
export const suitDarkMat=mat(0x083344,0.6);
export const accentMat=mat(0xff5a4e,0.55);
export const bootieMat=mat(0x1f2937,0.8);
export const hairMat=mat(0x3b2a1e,0.85);
export const shadeMat=mat(0x111827,0.35);
export let currentSuitIdx=prefs.suitIdx;
export function setSuit(idx:number){
  const s=suitByIdx(idx);
  currentSuitIdx=Math.max(0,Math.min(5,Math.floor(idx)||0));
  suitMat.color.set(s.suit);
  suitDarkMat.color.set(s.dark);
  accentMat.color.set(s.accent);
  return s;
}

const _va=new THREE.Vector3(),_vb=new THREE.Vector3(),
      _up=new THREE.Vector3(0,1,0),_m4=new THREE.Matrix4(),
      _xa=new THREE.Vector3(),_ya=new THREE.Vector3(),_za=new THREE.Vector3();
function setSegment(mesh:THREE.Mesh,a:Vec,b:Vec){
  _va.set(a.x,a.y,a.z); _vb.set(b.x,b.y,b.z);
  mesh.position.addVectors(_va,_vb).multiplyScalar(0.5);
  const len=_va.distanceTo(_vb);
  mesh.scale.set(1,Math.max(len,0.001),1);
  _vb.sub(_va).normalize();
  mesh.quaternion.setFromUnitVectors(_up,_vb);
}
/* tapered segment: radius at the a (proximal) end -> radius at b */
function segment(rA:number,rB:number,material:THREE.Material){
  const m=new THREE.Mesh(new THREE.CylinderGeometry(rB,rA,1,10),material);
  m.castShadow=true; boardGroup.add(m); return m;
}
function joint(r:number,material:THREE.Material,sx=1,sy=1,sz=1){
  const m=new THREE.Mesh(new THREE.SphereGeometry(r,12,10),material);
  m.scale.set(sx,sy,sz); m.castShadow=true; boardGroup.add(m); return m;
}
function place(mesh:THREE.Object3D,p:Vec){mesh.position.set(p.x,p.y,p.z);}

const thighLead=segment(0.088,0.066,suitMat), thighTrail=segment(0.088,0.066,suitMat);
const shinLead=segment(0.062,0.044,suitMat), shinTrail=segment(0.062,0.044,suitMat);
const upperArmLead=segment(0.060,0.048,suitMat), upperArmTrail=segment(0.060,0.048,suitMat);
const forearmLead=segment(0.046,0.036,suitMat), forearmTrail=segment(0.046,0.036,suitMat);
const kneeLeadJ=joint(0.066,suitDarkMat), kneeTrailJ=joint(0.066,suitDarkMat);
const elbowLeadJ=joint(0.048,suitMat), elbowTrailJ=joint(0.048,suitMat);
const shoulderLeadJ=joint(0.075,suitMat,1,1.1,1), shoulderTrailJ=joint(0.075,suitMat,1,1.1,1);
const hipLeadJ=joint(0.085,suitMat), hipTrailJ=joint(0.085,suitMat);
const neckSeg=segment(0.045,0.05,skinMat);

/* torso group: local +Y along the spine, +Z is chest facing.
   Pelvis, abdomen, elliptical vest chest, zip, belt, shoulder bar. */
export const torsoGroup=new THREE.Group(); boardGroup.add(torsoGroup);
function torsoPart(geo:THREE.BufferGeometry,material:THREE.Material,
                   x:number,y:number,z:number,sx=1,sy=1,sz=1){
  const m=new THREE.Mesh(geo,material);
  m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.castShadow=true;
  torsoGroup.add(m); return m;
}
torsoPart(new THREE.SphereGeometry(0.155,14,11),suitMat,0,0.03,0,1.18,0.82,0.88);      /* pelvis */
torsoPart(new THREE.CylinderGeometry(0.145,0.13,0.07,12),accentMat,0,0.13,0,1.15,1,0.85); /* belt */
torsoPart(new THREE.CylinderGeometry(0.15,0.132,0.24,12),suitDarkMat,0,0.26,0,1.18,1,0.82); /* abdomen */
torsoPart(new THREE.SphereGeometry(0.165,16,12),accentMat,0,0.43,0.005,1.28,1.12,0.86);  /* vest chest */
torsoPart(new THREE.BoxGeometry(0.035,0.30,0.02),suitDarkMat,0,0.42,0.145);               /* zip */
torsoPart(new THREE.BoxGeometry(0.30,0.055,0.10),accentMat,0,0.545,0);                    /* shoulder bar */
torsoPart(new THREE.SphereGeometry(0.13,12,10),accentMat,0,0.30,-0.055,1.3,1.25,0.75);    /* vest back */

/* head group: local +Z is where the rider looks */
export const headGroup=new THREE.Group(); headGroup.rotation.order='YXZ';
boardGroup.add(headGroup);
function headPart(geo:THREE.BufferGeometry,material:THREE.Material,
                  x:number,y:number,z:number,sx=1,sy=1,sz=1){
  const m=new THREE.Mesh(geo,material);
  m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.castShadow=true;
  headGroup.add(m); return m;
}
headPart(new THREE.SphereGeometry(0.115,16,13),skinMat,0,0,0,0.92,1.08,0.98);        /* skull */
headPart(new THREE.SphereGeometry(0.085,12,10),skinMat,0,-0.075,0.035,0.9,0.8,0.9);  /* jaw */
headPart(new THREE.SphereGeometry(0.028,8,7),skinMat,0,-0.02,0.115,0.8,1.1,1);       /* nose */
headPart(new THREE.SphereGeometry(0.032,8,7),skinMat,-0.105,-0.01,0,0.45,1,0.7);     /* ears */
headPart(new THREE.SphereGeometry(0.032,8,7),skinMat,0.105,-0.01,0,0.45,1,0.7);
headPart(new THREE.SphereGeometry(0.118,14,10),hairMat,0,0.025,-0.028,0.96,1.02,0.96); /* hair */
export const capGroup=new THREE.Group(); headGroup.add(capGroup);
const capDome=new THREE.Mesh(
  new THREE.SphereGeometry(0.126,16,9,0,Math.PI*2,0,Math.PI*0.52),accentMat);
capDome.position.y=0.028; capDome.castShadow=true; capGroup.add(capDome);
const capBrimMesh=new THREE.Mesh(new THREE.CylinderGeometry(0.105,0.115,0.018,14),accentMat);
capBrimMesh.position.set(0,0.055,0.135); capBrimMesh.scale.set(1,1,1.25);
capBrimMesh.castShadow=true; capGroup.add(capBrimMesh);
headPart(new THREE.BoxGeometry(0.17,0.045,0.03),shadeMat,0,0.015,0.105);             /* sunglasses */
headPart(new THREE.BoxGeometry(0.20,0.018,0.02),shadeMat,0,0.03,0.02);               /* strap */

/* hands: palm + fingers + thumb, oriented along the forearm */
function makeHand(side:1|-1){
  const g=new THREE.Group();
  const palm=new THREE.Mesh(new THREE.SphereGeometry(0.048,10,8),skinMat);
  palm.scale.set(0.85,0.55,1.25); palm.castShadow=true; g.add(palm);
  const fingers=new THREE.Mesh(new THREE.BoxGeometry(0.062,0.026,0.085),skinMat);
  fingers.position.set(0,-0.004,0.085); fingers.castShadow=true; g.add(fingers);
  const thumb=new THREE.Mesh(new THREE.SphereGeometry(0.02,8,6),skinMat);
  thumb.position.set(side*0.045,0,0.035); thumb.scale.set(0.8,0.7,1.6); g.add(thumb);
  boardGroup.add(g); return g;
}
const handLead=makeHand(1), handTrail=makeHand(-1);
function poseHand(g:THREE.Group,elbow:Vec,wrist:Vec){
  place(g,wrist);
  _va.set(wrist.x-elbow.x,wrist.y-elbow.y,wrist.z-elbow.z).normalize();
  g.quaternion.setFromUnitVectors(_za.set(0,0,1),_va);
}

/* booties: sole, upper, toe, ankle cuff; local +Z is toe direction */
function makeFoot(){
  const g=new THREE.Group();
  const sole=new THREE.Mesh(new THREE.BoxGeometry(0.105,0.032,0.27),bootieMat);
  sole.position.set(0,-0.115,0.035); sole.castShadow=true; g.add(sole);
  const upper=new THREE.Mesh(new THREE.SphereGeometry(0.062,11,9),bootieMat);
  upper.position.set(0,-0.085,0.02); upper.scale.set(0.88,0.72,2.0);
  upper.castShadow=true; g.add(upper);
  const toe=new THREE.Mesh(new THREE.SphereGeometry(0.052,10,8),accentMat);
  toe.position.set(0,-0.095,0.145); toe.scale.set(0.95,0.7,1); g.add(toe);
  const cuff=new THREE.Mesh(new THREE.CylinderGeometry(0.052,0.058,0.11,10),suitDarkMat);
  cuff.position.set(0,-0.01,-0.03); cuff.castShadow=true; g.add(cuff);
  boardGroup.add(g); return g;
}
const footLead=makeFoot(), footTrail=makeFoot();

export let lastPose:Pose|null=null;
export function poseRider(inp:PoseInput){
  const p=computePose(inp);
  lastPose=p;
  setSegment(thighLead,p.hipLead,p.kneeLead);
  setSegment(shinLead,p.kneeLead,p.ankleLead);
  setSegment(thighTrail,p.hipTrail,p.kneeTrail);
  setSegment(shinTrail,p.kneeTrail,p.ankleTrail);
  setSegment(upperArmLead,p.shoulderLead,p.elbowLead);
  setSegment(forearmLead,p.elbowLead,p.wristLead);
  setSegment(upperArmTrail,p.shoulderTrail,p.elbowTrail);
  setSegment(forearmTrail,p.elbowTrail,p.wristTrail);
  setSegment(neckSeg,p.shoulderC,p.head);
  place(kneeLeadJ,p.kneeLead); place(kneeTrailJ,p.kneeTrail);
  place(elbowLeadJ,p.elbowLead); place(elbowTrailJ,p.elbowTrail);
  place(shoulderLeadJ,p.shoulderLead); place(shoulderTrailJ,p.shoulderTrail);
  place(hipLeadJ,p.hipLead); place(hipTrailJ,p.hipTrail);
  poseHand(handLead,p.elbowLead,p.wristLead);
  poseHand(handTrail,p.elbowTrail,p.wristTrail);
  place(footLead,p.ankleLead); footLead.rotation.set(0,p.footYawLead,0);
  place(footTrail,p.ankleTrail); footTrail.rotation.set(0,p.footYawTrail,0);
  /* torso basis: X shoulder axis, Y spine, Z chest facing */
  _ya.set(p.spineDir.x,p.spineDir.y,p.spineDir.z);
  _xa.set(p.shoulderAxis.x,p.shoulderAxis.y,p.shoulderAxis.z);
  _xa.addScaledVector(_ya,-_xa.dot(_ya)).normalize();
  _za.crossVectors(_xa,_ya).normalize();
  _m4.makeBasis(_xa,_ya,_za);
  torsoGroup.quaternion.setFromRotationMatrix(_m4);
  place(torsoGroup,p.hipC);
  torsoGroup.scale.set(1,Math.max(0.7,p.spineLen/0.55),1);
  place(headGroup,p.head);
  headGroup.rotation.y=p.headYaw;
  headGroup.rotation.x=p.headPitch;
  headGroup.rotation.z=-Math.sin(inp.rollDeg*Math.PI/180)*0.18;
  /* crash: the cap comes off and tumbles back */
  capGroup.position.set(0,p.capFly*0.35,-p.capFly*0.55);
  capGroup.rotation.x=-p.capFly*2.4;
  capGroup.rotation.z=p.capFly*1.2;
}
/** Eyes camera is a first-person view from above/behind the head.
 *  Hide everything between the camera and the board that would fill
 *  the frame at that distance — head, neck, torso/vest, shoulder
 *  joints and upper arms (the pink vest + purple shoulders filled
 *  the lower half of the phone screenshot). Arms/forearms/hands are
 *  hidden entirely too (Steven: floating purple forearm in frame);
 *  legs, feet and the board stay as the body reference. */
export function setRiderEyesMode(eyes:boolean){
  headGroup.visible=!eyes;
  neckSeg.visible=!eyes; /* no headless neck stump in first person */
  torsoGroup.visible=!eyes;
  shoulderLeadJ.visible=!eyes;
  shoulderTrailJ.visible=!eyes;
  upperArmLead.visible=!eyes;
  upperArmTrail.visible=!eyes;
  elbowLeadJ.visible=!eyes; /* elbow balls read as floating joints */
  elbowTrailJ.visible=!eyes;
  forearmLead.visible=!eyes;
  forearmTrail.visible=!eyes;
  handLead.visible=!eyes;
  handTrail.visible=!eyes;
}
setSuit(currentSuitIdx);

/* blob shadow on water */
export const blobShadow=new THREE.Mesh(new THREE.CircleGeometry(0.78,24).rotateX(-Math.PI/2),
  new THREE.MeshBasicMaterial({color:0x00334d,transparent:true,opacity:0.35,depthWrite:false}));
blobShadow.renderOrder=2; scene.add(blobShadow);
