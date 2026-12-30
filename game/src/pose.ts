/* Procedural rider pose — pure maths, no Three.js, unit tested.
   Board-local space: nose is +Z, up is +Y, rider's right rail is -X
   (so +X is the left rail). The rider stands in a surf stance: lead
   foot forward, chest turned part-way toward the right rail, head
   looking up the board. Joint positions come from two-bone IK, so limb
   lengths stay anatomically constant in every pose — pumping, carving,
   air, stall and crash only move the targets, never stretch the body. */

export interface Vec{x:number;y:number;z:number}
export function vec(x=0,y=0,z=0):Vec{return {x,y,z};}
function add(a:Vec,b:Vec):Vec{return vec(a.x+b.x,a.y+b.y,a.z+b.z);}
function sub(a:Vec,b:Vec):Vec{return vec(a.x-b.x,a.y-b.y,a.z-b.z);}
function scale(a:Vec,s:number):Vec{return vec(a.x*s,a.y*s,a.z*s);}
function dot(a:Vec,b:Vec):number{return a.x*b.x+a.y*b.y+a.z*b.z;}
function cross(a:Vec,b:Vec):Vec{
  return vec(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x);
}
function len(a:Vec):number{return Math.hypot(a.x,a.y,a.z);}
function norm(a:Vec):Vec{const l=len(a)||1;return scale(a,1/l);}
function clamp(v:number,a:number,b:number):number{return v<a?a:(v>b?b:v);}

/* Human proportions (m) for a ~1.78 m rider: head ~1/7.7 of height,
   shoulder joints 0.40 m apart, hips 0.20 m, wrist at mid-thigh. */
export const PROPORTIONS={
  thigh:0.435, shin:0.435, upperArm:0.295, forearm:0.265,
  hipHalfWidth:0.10, shoulderHalfWidth:0.20,
  spine:0.54, neck:0.09, headCentre:0.15, headRadius:0.11,
  hipHeight:0.92, ankleHeight:0.14,
};

/** How committed a carve is, 0..1: nothing below ~27° of board bank,
 *  fully committed by ~44° (the biggest foil's maxRoll). Pure. */
export function carveCommit(rollDeg:number):number{
  const t=clamp((Math.abs(rollDeg)-27)/17,0,1);
  return t*t*(3-2*t);
}
/** Signed body inclination (deg from vertical, same sign convention as
 *  rollDeg) for a given board bank. In a normal turn the rider
 *  counter-leans — hips and torso stay mostly over the board while the
 *  board/mast banks under them (angulation), so the body only takes
 *  ~38% of the board's roll. Only a big, committed carve throws the
 *  mass into the turn, taking the body to the full bank angle. Pure. */
export function bodyLeanDeg(rollDeg:number):number{
  return rollDeg*(0.38+0.62*carveCommit(rollDeg));
}

/** Middle joint of a two-bone chain a->joint->b with bone lengths
 *  l1/l2, bent toward poleDir. Distance is clamped inside reach so the
 *  joint is always well defined. */
export function twoBoneIK(a:Vec,b:Vec,l1:number,l2:number,poleDir:Vec):Vec{
  const ab=sub(b,a);
  const d=clamp(len(ab),Math.abs(l1-l2)+0.01,l1+l2-0.005);
  const dir=norm(ab);
  const along=(l1*l1-l2*l2+d*d)/(2*d);
  const h=Math.sqrt(Math.max(0,l1*l1-along*along));
  /* pole direction with the along-chain component removed */
  let pole=sub(poleDir,scale(dir,dot(poleDir,dir)));
  if(len(pole)<1e-4)pole=cross(dir,vec(0,0,1));
  pole=norm(pole);
  return add(add(a,scale(dir,along)),scale(pole,h));
}

/** Arm swing for a pump stroke phase (0..1): arms drive down/back
 *  through the load-up dip (first half, swing -1) and sweep up/forward
 *  through the drive (second half, swing +1). Main previously wired
 *  +sin(2π·phase), which put arms up in the dip and down in the drive —
 *  exactly inverted against the crouch and board dip. Pure. */
export function pumpArmSwing(phase:number):number{
  return -Math.sin(clamp(phase,0,1)*Math.PI*2);
}

export interface PoseInput{
  mode:string;            /* 'menu' | 'riding' | 'crashed' */
  crouch:number;          /* 0 tall … 1 deep pump crouch */
  rollDeg:number;         /* board bank; + = turning right (inside = -X) */
  armSwing:number;        /* -1 dip … +1 drive, synced to the pump */
  pumpPhase:number;       /* -1 idle, 0..1 through a pump stroke */
  air:number;             /* 0 on water … 1 fully airborne */
  stallLevel:number;      /* 0, 1 warning, 2 about to stall */
  crashT:number;          /* seconds since crash (mode 'crashed') */
  t:number;               /* sim time, for idle/shudder motion */
  reducedMotion?:boolean;
}
export interface Pose{
  hipC:Vec; hipLead:Vec; hipTrail:Vec;
  kneeLead:Vec; kneeTrail:Vec; ankleLead:Vec; ankleTrail:Vec;
  shoulderC:Vec; shoulderLead:Vec; shoulderTrail:Vec;
  elbowLead:Vec; elbowTrail:Vec; wristLead:Vec; wristTrail:Vec;
  neck:Vec; head:Vec; headYaw:number; headPitch:number;
  hipAxis:Vec; shoulderAxis:Vec; facing:Vec; spineDir:Vec; spineLen:number;
  footYawLead:number; footYawTrail:number; capFly:number; crashK:number;
  /* lean diagnostics: signed body inclination vs board bank, carve
     commitment 0..1, and head roll that stabilises the gaze */
  bodyLeanDeg:number; carveCommit:number; headRoll:number;
}

/* shoulder/hip axis for a chest turned `yaw` from facing the nose toward
   the right rail (-X); facing is the matching chest direction. */
function axisFor(yaw:number):Vec{return vec(Math.cos(yaw),0,Math.sin(yaw));}
function facingFor(yaw:number):Vec{return vec(-Math.sin(yaw),0,Math.cos(yaw));}

export function computePose(inp:PoseInput):Pose{
  const P=PROPORTIONS;
  const menu=inp.mode==='menu';
  const crashK=inp.mode==='crashed'?clamp(inp.crashT/0.9,0,1):0;
  const air=clamp(inp.air,0,1);
  const stall=clamp(inp.stallLevel,0,2);
  const rollRad=inp.rollDeg*Math.PI/180;
  /* inside of the carve: turning right (roll>0) leans toward -X */
  const insideX=-Math.sin(rollRad);
  let crouch=clamp(inp.crouch,0,1)+air*0.14+stall*0.07;
  if(menu)crouch=Math.min(crouch,0.35);
  crouch=clamp(crouch,0,1);
  const t=inp.t;
  const shudder=(stall>0&&!inp.reducedMotion)
    ?Math.sin(t*(stall===2?47:31))*(stall===2?0.014:0.008):0;
  const breathe=menu?Math.sin(t*1.6)*0.008:0;
  const sway=menu?Math.sin(t*0.7)*0.02:0;

  /* --- lean: counter-lean in normal turns, commit in big carves ---
     Pose coordinates are board-local and the whole boardGroup rolls by
     rollDeg, so a body that stayed world-vertical would sit at local
     lateral offset +y*tan(roll) (toward the OUTSIDE rail). The body
     instead inclines by bodyLeanDeg in the world: local offset is
     y*tan(roll-bodyLean), toward the outside — hips/torso counter-lean
     against the board, mass over the board. As commitment rises past
     ~27° the difference closes and the shoulders additionally dive
     toward the inside, throwing weight into the carve. */
  const commit=carveCommit(inp.rollDeg);
  const leanDeg=bodyLeanDeg(inp.rollDeg);
  const counterRad=rollRad-leanDeg*Math.PI/180; /* signed, outside + */
  const counterTan=Math.tan(clamp(counterRad,-0.42,0.42));

  /* --- pelvis --- */
  const hipY=P.hipHeight-crouch*0.33+air*0.02+breathe-crashK*0.48;
  const hipC=vec(
    counterTan*hipY+insideX*commit*commit*0.05+sway+shudder+crashK*0.55,
    hipY,
    -0.02-crouch*0.09+air*0.03-crashK*0.38);
  const hipYaw=0.52-Math.sin(rollRad)*0.16-crashK*0.5;
  const hipAxis=axisFor(hipYaw);
  const hipLead=add(hipC,scale(hipAxis,P.hipHalfWidth));
  const hipTrail=add(hipC,scale(hipAxis,-P.hipHalfWidth));

  /* --- shoulders: hinge forward in the crouch, counter-lean with the
         hips (spine stays over the board), dive inside only when the
         carve is committed, recline and twist away in a crash --- */
  const shoulderY=hipC.y+P.spine-crouch*0.08+breathe-crashK*0.16;
  const shoulderC=vec(
    hipC.x+counterTan*(shoulderY-hipC.y)+insideX*commit*commit*0.11
      +shudder*1.6,
    shoulderY,
    hipC.z+0.12+crouch*0.11+air*0.02-crashK*0.34);
  const shoulderYaw=(menu?0.34:0.40)-Math.sin(rollRad)*0.20
    -Math.sign(rollRad)*commit*0.10-crashK*0.7
    +(inp.pumpPhase>=0?Math.sin(inp.pumpPhase*Math.PI*2)*0.08:0);
  const shoulderAxis=axisFor(shoulderYaw);
  const facing=facingFor(shoulderYaw);
  const shoulderLead=add(shoulderC,scale(shoulderAxis,P.shoulderHalfWidth));
  const shoulderTrail=add(shoulderC,scale(shoulderAxis,-P.shoulderHalfWidth));
  const spineDir=norm(sub(shoulderC,hipC));
  const spineLen=len(sub(shoulderC,hipC));

  /* --- feet stay planted on the deck (until a crash throws them off) --- */
  const ankleLead=vec(0.02+crashK*0.30,P.ankleHeight+crashK*0.28,0.32-crashK*0.22);
  const ankleTrail=vec(-0.02+crashK*0.42,P.ankleHeight+crashK*0.16,-0.42-crashK*0.10);
  /* knees track over the toes (foot yaw direction), blended with the
     chest facing so they never splay or cave across the stance */
  const kneePoleLead=vec(facing.x*0.30-0.45,-0.12,facing.z*0.30+0.55);
  const kneePoleTrail=vec(facing.x*0.30-0.55,-0.12,facing.z*0.30+0.38);
  const kneeLead=twoBoneIK(hipLead,ankleLead,P.thigh,P.shin,kneePoleLead);
  const kneeTrail=twoBoneIK(hipTrail,ankleTrail,P.thigh,P.shin,kneePoleTrail);

  /* --- hands: balance pose, then pump swing, carve reach, air, stall
         windmill, idle relaxation and crash flail layered on top --- */
  const swing=clamp(inp.armSwing,-1,1);
  /* windmill is a stall-only panic move; everywhere else the arms stay
     in a natural balance pose with a gentle counter-swing */
  const windmill=stall>0&&!inp.reducedMotion?Math.sin(t*13)*0.10*stall/2:0;
  const windmillZ=stall>0&&!inp.reducedMotion?Math.cos(t*13)*0.07*stall/2:0;
  /* torso-twist counter-swing through a pump stroke: lead and trail
     arms oppose each other around the common drive, like a runner's */
  const counter=inp.pumpPhase>=0?Math.sin(inp.pumpPhase*Math.PI*2)*0.03:0;
  function handTarget(side:1|-1):Vec{
    /* side +1 = lead arm (forward shoulder), -1 = trail arm.
       Natural foil stance (30 Dec review): hands hover just above
       hip height, close to the body — upper arms hang, elbows soft
       and tucked back, forearms carry the hands a little forward of
       the torso. Not the old wide, chest-high, fencing split
       (hands 1.0 m apart, lead hand past the front foot, trail hand
       8 cm higher for no reason). */
    const out=0.34+Math.abs(swing)*0.035+air*0.12+stall*0.02+crashK*0.08-(menu?0.04:0);
    let p=add(shoulderC,scale(shoulderAxis,side*out));
    p=add(p,scale(facing,side>0?0.10:-0.07));
    p.z+=side>0?0.04:-0.06;                    /* gentle fore-aft stagger */
    p.y+=side>0?-0.42:-0.38;                   /* hip height, trail a touch up */
    /* pump: both arms drive down/back on the dip, sweep up/forward on
       the drive, with a small counter-swing against the torso twist
       (kept small so neither hand jams into the reach clamp) */
    p.y+=swing*0.08+side*counter+side*swing*0.01;
    p.z+=swing*0.12-side*counter*0.8-side*swing*0.015;
    /* carve counterbalance: outside hand lifts and opens out,
       inside hand drops toward the water — visible even in a normal
       turn, stronger as the carve commits; inside hand reaches
       forward, outside hand trails back. Balance, not windmill. */
    const sinRoll=Math.sin(rollRad);
    const carveAmp=0.13+0.07*commit;
    p.y+=side*sinRoll*carveAmp;
    const outside=Math.max(0,side*sinRoll);    /* 0 inside … ~0.7 outside */
    p=add(p,scale(shoulderAxis,side*outside*0.06));
    const insideHand=-side*Math.sign(sinRoll||1);
    p.z+=insideHand*Math.abs(sinRoll)*(0.03+0.07*commit);
    p.x+=insideX*commit*commit*0.07;           /* mass thrown in, hands follow */
    p.y+=air*0.55;                             /* air: arms up, elbows still bent */
    p.z+=air*0.04;
    p.y+=side*windmill;                        /* stall only: windmill */
    p.z+=side*windmillZ;
    if(menu)p.y-=0.05;                         /* idle: relaxed low, close in */
    if(crashK>0){                              /* crash: flail up */
      p.y+=crashK*0.82+(inp.reducedMotion?0:Math.sin(t*17+side*2.1)*0.14*crashK);
      p.x+=crashK*0.25; p.z-=crashK*0.20;
    }
    return p;
  }
  /* keep hand targets inside a comfortable arm reach: never so far
     the elbow locks straight (and flips), never so close the IK
     elbow shoots out sideways */
  function clampReach(shoulder:Vec,hand:Vec):Vec{
    const max=P.upperArm+P.forearm-0.055, min=0.32;
    const d=len(sub(hand,shoulder));
    if(d>max)return add(shoulder,scale(sub(hand,shoulder),max/d));
    if(d<min&&d>1e-4)return add(shoulder,scale(sub(hand,shoulder),min/d));
    return hand;
  }
  const wristLead=clampReach(shoulderLead,handTarget(1));
  const wristTrail=clampReach(shoulderTrail,handTarget(-1));
  /* elbow poles: down, back and out along the shoulder axis — the
     full axis (not just its x) so the pole tracks the chest twist
     and the elbow bend plane never snaps through a flip */
  /* elbows tucked down/back near the ribs (less out to the sides),
     so forearms angle naturally forward to the hands */
  const elbowPoleLead=vec(shoulderAxis.x*0.35-facing.x*0.8,-1,
                          shoulderAxis.z*0.35-facing.z*0.8);
  const elbowPoleTrail=vec(-shoulderAxis.x*0.35-facing.x*0.8,-1,
                           -shoulderAxis.z*0.35-facing.z*0.8);
  const elbowLead=twoBoneIK(shoulderLead,wristLead,P.upperArm,P.forearm,elbowPoleLead);
  const elbowTrail=twoBoneIK(shoulderTrail,wristTrail,P.upperArm,P.forearm,elbowPoleTrail);

  /* --- head: looks up the board, into the carve; drops in a stall,
         lifts in the air, thrown back in a crash, wanders at idle --- */
  const neck=add(shoulderC,scale(spineDir,P.neck));
  const head=add(add(neck,scale(spineDir,P.headCentre)),scale(facing,0.02));
  const lookX=menu?Math.sin(t*0.45)*0.55:insideX*0.45;
  const headYaw=Math.atan2(lookX,1);
  const headPitch=menu?0.06:0.20+stall*0.09-air*0.24-crashK*0.55;

  return {
    hipC,hipLead,hipTrail,kneeLead,kneeTrail,ankleLead,ankleTrail,
    shoulderC,shoulderLead,shoulderTrail,elbowLead,elbowTrail,
    wristLead,wristTrail,neck,head,headYaw,headPitch,
    hipAxis,shoulderAxis,facing,spineDir,spineLen,
    footYawLead:Math.atan2(-0.72,0.50),footYawTrail:Math.atan2(-0.85,0.30),
    capFly:crashK,crashK,
    bodyLeanDeg:leanDeg,carveCommit:commit,
    /* head stabilises against the board bank: local roll cancels most
       of the counter-lean difference so the gaze stays near level */
    headRoll:-counterRad*0.85,
  };
}
