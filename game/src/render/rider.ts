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
  /* dispose the old foil's geometries/materials (shared carbonMat
     excepted) — this runs on every foil pick, buy and menu return,
     so undisposed GPU buffers would accumulate all session */
  while(foilGroup.children.length){
    const child=foilGroup.children[0];
    foilGroup.remove(child);
    child.traverse(function(o){
      const mesh=o as THREE.Mesh;
      if(mesh.geometry)mesh.geometry.dispose();
      const m=mesh.material as THREE.Material|undefined;
      if(m&&m!==carbonMat)m.dispose();
    });
  }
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
   No external assets: lathe-profiled limb segments (muscle bulge, not
   plain cones) with joint spheres, an elliptical torso in an impact
   vest, a face with hair/cap/sunglasses, fingered hands and booties —
   all posed from the pure IK maths in ../pose.ts. ~95 small meshes,
   phone-friendly, built once; posing only moves transforms.
   Materials are physical: wet neoprene gets a clearcoat sheen, the
   vest stays matte, skin/hair get a soft sheen, lenses are glossy. */
function physical(color:number,roughness:number,clearcoat:number,
                  clearcoatRoughness=0.4){
  return new THREE.MeshPhysicalMaterial({color:color,roughness:roughness,
    metalness:0,clearcoat:clearcoat,clearcoatRoughness:clearcoatRoughness});
}
export const skinMat=physical(0xc98a5e,0.58,0.18,0.55);
const skinShadeMat=physical(0xb87a50,0.62,0.12,0.6);
export const suitMat=physical(0x0e7490,0.42,0.6,0.32);       /* wet neoprene */
export const suitDarkMat=physical(0x083344,0.48,0.45,0.4);
export const accentMat=physical(0xff5a4e,0.62,0.12,0.6);     /* matte vest */
export const bootieMat=physical(0x1f2937,0.72,0.25,0.5);
export const hairMat=physical(0x3b2a1e,0.82,0.08,0.7);
export const shadeMat=physical(0x111827,0.3,0.7,0.2);
const lensMat=new THREE.MeshPhysicalMaterial({color:0x0b2536,roughness:0.12,
  metalness:0.15,clearcoat:1,clearcoatRoughness:0.08});
const lipMat=physical(0x9a5a4a,0.55,0.15,0.5);
const whiteMat=physical(0xf8fafc,0.5,0.2,0.5);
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
      _xa=new THREE.Vector3(),_ya=new THREE.Vector3(),_za=new THREE.Vector3(),
      _ref=new THREE.Vector3();
/* Everything the Eyes camera must not see: head, torso, neck, arms,
   hands and their detail parts. Legs/feet/board stay as reference. */
const eyesHidden:THREE.Object3D[]=[];
function setSegment(mesh:THREE.Mesh,a:Vec,b:Vec){
  _va.set(a.x,a.y,a.z); _vb.set(b.x,b.y,b.z);
  mesh.position.addVectors(_va,_vb).multiplyScalar(0.5);
  const len=_va.distanceTo(_vb);
  mesh.scale.set(1,Math.max(len,0.001),1);
  _vb.sub(_va).normalize();
  mesh.quaternion.setFromUnitVectors(_up,_vb);
}
/* Orient a fixed-size part along a->b at fraction f, offset sideways. */
function placeAlong(mesh:THREE.Mesh,a:Vec,b:Vec,f:number,
                    off?:Vec){
  mesh.position.set(a.x+(b.x-a.x)*f+(off?off.x:0),
                    a.y+(b.y-a.y)*f+(off?off.y:0),
                    a.z+(b.z-a.z)*f+(off?off.z:0));
  _va.set(b.x-a.x,b.y-a.y,b.z-a.z).normalize();
  mesh.quaternion.setFromUnitVectors(_up,_va);
}
const lerpVec=(a:Vec,b:Vec,f:number):Vec=>({
  x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f});
/* Tapered limb with a muscle profile: radius rA at the proximal (a)
   end to rB at b, bulging per the profile multipliers (t 0..1). */
function segment(rA:number,rB:number,material:THREE.Material,
                 profile:number[],hideEyes=false){
  const pts:THREE.Vector2[]=[];
  for(let i=0;i<profile.length;i++){
    const t=i/(profile.length-1);
    pts.push(new THREE.Vector2(
      Math.max(0.008,(rA+(rB-rA)*t)*profile[i]),t-0.5));
  }
  const m=new THREE.Mesh(new THREE.LatheGeometry(pts,14),material);
  m.castShadow=true; boardGroup.add(m);
  if(hideEyes)eyesHidden.push(m);
  return m;
}
function joint(r:number,material:THREE.Material,sx=1,sy=1,sz=1,
               hideEyes=false){
  const m=new THREE.Mesh(new THREE.SphereGeometry(r,14,11),material);
  m.scale.set(sx,sy,sz); m.castShadow=true; boardGroup.add(m);
  if(hideEyes)eyesHidden.push(m);
  return m;
}
function place(mesh:THREE.Object3D,p:Vec){mesh.position.set(p.x,p.y,p.z);}

/* thigh quad bulge, calf high on the shin, bicep/forearm taper */
const thighLead=segment(0.084,0.058,suitMat,[0.9,1.06,1.1,1.0,0.88]);
const thighTrail=segment(0.084,0.058,suitMat,[0.9,1.06,1.1,1.0,0.88]);
const shinLead=segment(0.056,0.034,suitMat,[0.92,1.12,1.05,0.85,0.9]);
const shinTrail=segment(0.056,0.034,suitMat,[0.92,1.12,1.05,0.85,0.9]);
const upperArmLead=segment(0.056,0.044,suitMat,[0.95,1.1,1.05,0.92],true);
const upperArmTrail=segment(0.056,0.044,suitMat,[0.95,1.1,1.05,0.92],true);
const forearmLead=segment(0.044,0.031,suitDarkMat,[0.95,1.08,0.95,0.88],true);
const forearmTrail=segment(0.044,0.031,suitDarkMat,[0.95,1.08,0.95,0.88],true);
const wristCuffLead=segment(0.036,0.033,accentMat,[1,1],true);
const wristCuffTrail=segment(0.036,0.033,accentMat,[1,1],true);
const kneeLeadJ=joint(0.058,suitMat,0.95,1,1.05);
const kneeTrailJ=joint(0.058,suitMat,0.95,1,1.05);
const kneePadLead=joint(0.05,suitDarkMat,0.9,1.05,0.55);
const kneePadTrail=joint(0.05,suitDarkMat,0.9,1.05,0.55);
const calfLead=joint(0.052,suitMat,0.9,1.7,0.95);
const calfTrail=joint(0.052,suitMat,0.9,1.7,0.95);
const elbowLeadJ=joint(0.044,suitDarkMat,1,1,1,true);
const elbowTrailJ=joint(0.044,suitDarkMat,1,1,1,true);
const shoulderLeadJ=joint(0.068,suitMat,1,1.15,1.05,true);  /* deltoids */
const shoulderTrailJ=joint(0.068,suitMat,1,1.15,1.05,true);
const hipLeadJ=joint(0.082,suitMat,1,1.1,1.05);
const hipTrailJ=joint(0.082,suitMat,1,1.1,1.05);
const neckSeg=segment(0.042,0.048,skinMat,[0.95,1.05],true);

/* torso group: local +Y along the spine, +Z is chest facing.
   Pelvis/glutes, waist, abdomen with accent side panels, impact vest
   front+back with a side gap, zip, seam, shoulder yoke, collar. */
export const torsoGroup=new THREE.Group(); boardGroup.add(torsoGroup);
function torsoPart(geo:THREE.BufferGeometry,material:THREE.Material,
                   x:number,y:number,z:number,sx=1,sy=1,sz=1,
                   rx=0,ry=0,rz=0){
  const m=new THREE.Mesh(geo,material);
  m.position.set(x,y,z); m.scale.set(sx,sy,sz);
  m.rotation.set(rx,ry,rz); m.castShadow=true;
  torsoGroup.add(m); return m;
}
torsoPart(new THREE.SphereGeometry(0.145,16,12),suitMat,0,0.02,0,1.12,0.8,0.88); /* pelvis */
torsoPart(new THREE.SphereGeometry(0.075,12,10),suitMat,-0.07,0.0,-0.065,1,1.05,0.9); /* glutes */
torsoPart(new THREE.SphereGeometry(0.075,12,10),suitMat,0.07,0.0,-0.065,1,1.05,0.9);
torsoPart(new THREE.CylinderGeometry(0.128,0.138,0.13,14),suitDarkMat,0,0.13,0,1.12,1,0.84); /* waist */
torsoPart(new THREE.SphereGeometry(0.14,16,12),suitMat,0,0.25,0.005,1.14,1.05,0.82); /* abdomen */
torsoPart(new THREE.SphereGeometry(0.09,12,10),accentMat,-0.145,0.27,0,0.42,1.25,0.95); /* side panels */
torsoPart(new THREE.SphereGeometry(0.09,12,10),accentMat,0.145,0.27,0,0.42,1.25,0.95);
torsoPart(new THREE.SphereGeometry(0.16,18,14),accentMat,0,0.42,0.045,1.18,1.08,0.62); /* vest front */
torsoPart(new THREE.SphereGeometry(0.16,18,14),accentMat,0,0.42,-0.055,1.18,1.1,0.55); /* vest back */
torsoPart(new THREE.SphereGeometry(0.075,12,10),accentMat,-0.075,0.47,0.105,1.05,0.85,0.6); /* pecs */
torsoPart(new THREE.SphereGeometry(0.075,12,10),accentMat,0.075,0.47,0.105,1.05,0.85,0.6);
torsoPart(new THREE.BoxGeometry(0.028,0.30,0.016),suitDarkMat,0,0.42,0.148); /* zip */
torsoPart(new THREE.BoxGeometry(0.09,0.028,0.012),whiteMat,-0.07,0.50,0.152,1,1,1,0,0,0.18); /* logo stripe */
torsoPart(new THREE.TorusGeometry(0.158,0.009,8,28),
  suitDarkMat,0,0.315,0,1.16,0.82,1,Math.PI/2,0,0); /* vest lower seam */
torsoPart(new THREE.SphereGeometry(0.14,16,12),accentMat,0,0.535,0,1.38,0.55,0.88); /* shoulder yoke */
torsoPart(new THREE.TorusGeometry(0.062,0.02,8,18),suitDarkMat,0,0.575,0.01,1,1,1,Math.PI/2,0,0); /* collar */
torsoPart(new THREE.BoxGeometry(0.055,0.035,0.018),shadeMat,0,0.155,0.112); /* belt buckle */

/* head group: local +Z is where the rider looks */
export const headGroup=new THREE.Group(); headGroup.rotation.order='YXZ';
boardGroup.add(headGroup);
function headPart(geo:THREE.BufferGeometry,material:THREE.Material,
                  x:number,y:number,z:number,sx=1,sy=1,sz=1,
                  rx=0,ry=0,rz=0){
  const m=new THREE.Mesh(geo,material);
  m.position.set(x,y,z); m.scale.set(sx,sy,sz);
  m.rotation.set(rx,ry,rz); m.castShadow=true;
  headGroup.add(m); return m;
}
headPart(new THREE.SphereGeometry(0.108,20,16),skinMat,0,0.005,0,0.92,1.06,0.98); /* skull */
headPart(new THREE.SphereGeometry(0.082,16,12),skinMat,0,-0.062,0.028,0.88,0.84,0.9); /* jaw/cheeks */
headPart(new THREE.SphereGeometry(0.038,12,9),skinMat,0,-0.122,0.052,1,0.72,0.85); /* chin */
headPart(new THREE.SphereGeometry(0.032,10,8),skinMat,-0.06,-0.028,0.078,1,0.72,0.62); /* cheekbones */
headPart(new THREE.SphereGeometry(0.032,10,8),skinMat,0.06,-0.028,0.078,1,0.72,0.62);
headPart(new THREE.SphereGeometry(0.026,10,8),skinMat,0,-0.002,0.104,0.55,1.55,0.72); /* nose bridge */
headPart(new THREE.SphereGeometry(0.024,10,8),skinMat,0,-0.04,0.114,0.9,0.85,0.9); /* nose tip */
headPart(new THREE.SphereGeometry(0.028,10,8),skinShadeMat,0,-0.054,0.1,1.3,0.55,0.75); /* nostril base */
headPart(new THREE.SphereGeometry(0.023,12,8),lipMat,0,-0.092,0.09,1.45,0.42,0.55); /* lips */
headPart(new THREE.BoxGeometry(0.042,0.005,0.008),skinShadeMat,0,-0.09,0.104); /* mouth line */
headPart(new THREE.SphereGeometry(0.03,10,8),skinMat,-0.1,-0.012,0.002,0.42,1,0.68); /* ears */
headPart(new THREE.SphereGeometry(0.03,10,8),skinMat,0.1,-0.012,0.002,0.42,1,0.68);
headPart(new THREE.SphereGeometry(0.017,8,7),skinShadeMat,-0.108,-0.012,0.006,0.35,0.8,0.55); /* inner ears */
headPart(new THREE.SphereGeometry(0.017,8,7),skinShadeMat,0.108,-0.012,0.006,0.35,0.8,0.55);
/* hair: main mass swept back (face protrudes in front of it), longer
   at the back below the cap, sideburns and a fringe under the brim */
headPart(new THREE.SphereGeometry(0.112,20,15),hairMat,0,0.028,-0.024,0.97,1.0,0.99);
headPart(new THREE.SphereGeometry(0.092,16,12),hairMat,0,-0.028,-0.058,0.92,0.98,0.76);
headPart(new THREE.SphereGeometry(0.045,10,8),hairMat,-0.096,-0.035,0.032,0.4,1.25,0.75);
headPart(new THREE.SphereGeometry(0.045,10,8),hairMat,0.096,-0.035,0.032,0.4,1.25,0.75);
headPart(new THREE.SphereGeometry(0.055,12,8),hairMat,0,0.072,0.078,1.55,0.42,0.6);
/* sunglasses: two glossy lenses in rims, bridge, temples to the ears */
for(const side of [-1,1]){
  headPart(new THREE.SphereGeometry(0.044,14,10),shadeMat,side*0.052,0.018,0.094,1.18,0.8,0.34);
  headPart(new THREE.SphereGeometry(0.04,14,10),lensMat,side*0.052,0.018,0.1,1.15,0.76,0.3);
  headPart(new THREE.BoxGeometry(0.014,0.012,0.1),shadeMat,side*0.098,0.032,0.045,1,1,1,0,side*0.1,0);
}
headPart(new THREE.BoxGeometry(0.03,0.01,0.014),shadeMat,0,0.03,0.104); /* bridge */
export const capGroup=new THREE.Group(); headGroup.add(capGroup);
function capPart(geo:THREE.BufferGeometry,material:THREE.Material,
                 x:number,y:number,z:number,sx=1,sy=1,sz=1,rx=0){
  const m=new THREE.Mesh(geo,material);
  m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.rotation.x=rx;
  m.castShadow=true; capGroup.add(m); return m;
}
capPart(new THREE.SphereGeometry(0.12,20,12,0,Math.PI*2,0,Math.PI*0.54),
  accentMat,0,0.032,-0.004,0.98,1,1.02);                       /* dome */
capPart(new THREE.SphereGeometry(0.02,10,8),suitDarkMat,0,0.148,-0.004,1,0.55,1); /* button */
capPart(new THREE.SphereGeometry(0.095,16,10),accentMat,0,0.052,0.128,1.02,0.15,1.3,-0.1); /* brim */
capPart(new THREE.SphereGeometry(0.09,16,10),suitDarkMat,0,0.044,0.126,0.98,0.12,1.24,-0.1); /* brim underside */
capPart(new THREE.BoxGeometry(0.09,0.032,0.016),suitDarkMat,0,0.045,-0.112); /* back strap */
capPart(new THREE.BoxGeometry(0.05,0.026,0.01),whiteMat,0,0.085,0.112,1,1,1,-0.35); /* front logo */

/* hands: palm, four curled fingers with knuckles, two-part thumb.
   Local +Z is finger direction, +Y the back of the hand. */
function makeHand(side:1|-1){
  const g=new THREE.Group();
  const add=(geo:THREE.BufferGeometry,x:number,y:number,z:number,
             sx=1,sy=1,sz=1,rx=0,rz=0)=>{
    const m=new THREE.Mesh(geo,skinMat);
    m.position.set(x,y,z); m.scale.set(sx,sy,sz);
    m.rotation.set(rx,0,rz); m.castShadow=true; g.add(m); return m;
  };
  add(new THREE.SphereGeometry(0.045,14,11),0,0,0.028,0.84,0.4,1.18); /* palm */
  add(new THREE.SphereGeometry(0.034,12,9),side*0.02,-0.004,0.0,0.9,0.5,1.1); /* thenar pad */
  const fingerLen=[0.052,0.066,0.07,0.058];
  for(let i=0;i<4;i++){
    const x=-0.033+i*0.022, len=fingerLen[i];
    add(new THREE.SphereGeometry(0.0115,8,7),x,0.006,0.082,1,0.8,1); /* knuckle */
    add(new THREE.CapsuleGeometry(0.0092,len,3,8),
        x,-0.008,0.082+len*0.42,1,1,1,Math.PI/2-0.42);        /* curled finger */
  }
  add(new THREE.CapsuleGeometry(0.011,0.045,3,8),
      side*0.042,-0.006,0.045,1,1,1,Math.PI/2-0.5,side*0.55); /* thumb */
  boardGroup.add(g); eyesHidden.push(g); return g;
}
const handLead=makeHand(1), handTrail=makeHand(-1);
/* Stable hand orientation: fingers along the forearm, back of the hand
   toward up (blending to chest-facing as the arm raises) — a fixed
   basis, so the palm never twists/flips as the arm sweeps. */
function poseHand(g:THREE.Group,elbow:Vec,wrist:Vec,facing:Vec){
  place(g,wrist);
  _za.set(wrist.x-elbow.x,wrist.y-elbow.y,wrist.z-elbow.z).normalize();
  const k=Math.min(1,Math.max(0,(Math.abs(_za.y)-0.45)/0.45));
  _ref.set(facing.x*k,1-k,facing.z*k);
  _ya.copy(_ref).addScaledVector(_za,-_ref.dot(_za));
  if(_ya.lengthSq()<1e-4)_ya.set(0,0,1).addScaledVector(_za,-_za.z);
  _ya.normalize();
  _xa.crossVectors(_ya,_za).normalize();
  _m4.makeBasis(_xa,_ya,_za);
  g.quaternion.setFromRotationMatrix(_m4);
}

/* booties: rounded sole on the deck pad, upper, toe cap, heel, ankle
   cuff and midfoot strap; local +Z is toe direction, ankle at origin
   ~7 cm above the sole like a real ankle joint. */
function makeFoot(){
  const g=new THREE.Group();
  const add=(geo:THREE.BufferGeometry,material:THREE.Material,
             x:number,y:number,z:number,sx=1,sy=1,sz=1,rx=0)=>{
    const m=new THREE.Mesh(geo,material);
    m.position.set(x,y,z); m.scale.set(sx,sy,sz); m.rotation.x=rx;
    m.castShadow=true; g.add(m); return m;
  };
  add(new THREE.SphereGeometry(0.06,14,10),bootieMat,0,-0.052,0.03,0.88,0.3,2.25); /* sole */
  add(new THREE.SphereGeometry(0.058,14,11),bootieMat,0,-0.026,0.012,0.86,0.74,1.95); /* upper */
  add(new THREE.SphereGeometry(0.05,12,9),accentMat,0,-0.038,0.122,0.92,0.64,1.05); /* toe cap */
  add(new THREE.SphereGeometry(0.048,12,9),bootieMat,0,-0.036,-0.082,0.9,0.85,0.9); /* heel */
  add(new THREE.CylinderGeometry(0.048,0.056,0.12,12),suitDarkMat,0,0.032,-0.024,1,1,1,0.14); /* cuff */
  add(new THREE.TorusGeometry(0.056,0.011,8,18),accentMat,0,-0.026,0.018,0.92,1.18,1); /* strap */
  add(new THREE.BoxGeometry(0.012,0.02,0.05),suitDarkMat,0,-0.012,0.085); /* toe seam */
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
  setSegment(wristCuffLead,lerpVec(p.elbowLead,p.wristLead,0.8),p.wristLead);
  setSegment(wristCuffTrail,lerpVec(p.elbowTrail,p.wristTrail,0.8),p.wristTrail);
  setSegment(neckSeg,p.shoulderC,p.head);
  place(kneeLeadJ,p.kneeLead); place(kneeTrailJ,p.kneeTrail);
  /* knee pads sit on the front of the knee, toward chest facing */
  kneePadLead.position.set(p.kneeLead.x+p.facing.x*0.042,
    p.kneeLead.y-0.004,p.kneeLead.z+p.facing.z*0.042);
  kneePadTrail.position.set(p.kneeTrail.x+p.facing.x*0.042,
    p.kneeTrail.y-0.004,p.kneeTrail.z+p.facing.z*0.042);
  const calfOff={x:-p.facing.x*0.02,y:0,z:-p.facing.z*0.02};
  placeAlong(calfLead,p.kneeLead,p.ankleLead,0.3,calfOff);
  placeAlong(calfTrail,p.kneeTrail,p.ankleTrail,0.3,calfOff);
  place(elbowLeadJ,p.elbowLead); place(elbowTrailJ,p.elbowTrail);
  place(shoulderLeadJ,p.shoulderLead); place(shoulderTrailJ,p.shoulderTrail);
  place(hipLeadJ,p.hipLead); place(hipTrailJ,p.hipTrail);
  poseHand(handLead,p.elbowLead,p.wristLead,p.facing);
  poseHand(handTrail,p.elbowTrail,p.wristTrail,p.facing);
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
  torsoGroup.scale.set(1,Math.max(0.7,p.spineLen/0.54),1);
  place(headGroup,p.head);
  headGroup.rotation.y=p.headYaw;
  headGroup.rotation.x=p.headPitch;
  headGroup.rotation.z=p.headRoll;
  /* crash: the cap comes off and tumbles back */
  capGroup.position.set(0,p.capFly*0.35,-p.capFly*0.55);
  capGroup.rotation.x=-p.capFly*2.4;
  capGroup.rotation.z=p.capFly*1.2;
}
/** Eyes camera is a first-person view from above/behind the head.
 *  Hide everything between the camera and the board that would fill
 *  the frame at that distance — head, neck, torso/vest, shoulders,
 *  arms and hands (floating forearms in frame read as broken).
 *  Legs, feet and the board stay as the body reference. */
export function setRiderEyesMode(eyes:boolean){
  headGroup.visible=!eyes;
  torsoGroup.visible=!eyes;
  for(const o of eyesHidden)o.visible=!eyes;
}
setSuit(currentSuitIdx);

/* blob shadow on water */
export const blobShadow=new THREE.Mesh(new THREE.CircleGeometry(0.78,24).rotateX(-Math.PI/2),
  new THREE.MeshBasicMaterial({color:0x00334d,transparent:true,opacity:0.35,depthWrite:false}));
blobShadow.renderOrder=2; scene.add(blobShadow);
