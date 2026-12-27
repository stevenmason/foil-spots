import { initAudio, tone } from './audio';
import { deployParawing, doPump, fireMotorBoost } from './physics';
import { camera, renderer } from './render/scene';
import { setPaused, startRun } from './run-control';
import { S, clamp, wrapPi } from './state';
import { cycleCam } from './ui/camera-controls';
import { foilRow, showFeedback } from './ui/menu';
import { prefs, savePrefs } from './prefs';

export const input:{rollBtn:number,pitchBtn:number,rollJoy:number,pitchJoy:number,keys:Record<string,boolean>}={rollBtn:0,pitchBtn:0,rollJoy:0,pitchJoy:0,keys:{}};
export function rollInput(){
  let v=input.rollBtn+input.rollJoy;
  if(input.keys.left)v-=1; if(input.keys.right)v+=1;
  return clamp(v,-1,1);
}
export function pitchInput(){
  let v=input.pitchBtn+input.pitchJoy;
  if(input.keys.up)v+=1; if(input.keys.down)v-=1;
  return clamp(v,-1,1);
}
/* hold buttons */
export function bindHold(id,on,off){
  const el=document.getElementById(id);
  function start(e){e.preventDefault();initAudio();el.classList.add('held');on();}
  function end(){el.classList.remove('held');off();}
  el.addEventListener('pointerdown',start);
  el.addEventListener('pointerup',end);
  el.addEventListener('pointercancel',end);
  el.addEventListener('pointerleave',end);
  el.addEventListener('contextmenu',function(e){e.preventDefault();});
}
bindHold('leftBtn',function(){input.rollBtn=-0.75;},function(){if(input.rollBtn<0)input.rollBtn=0;});
bindHold('rightBtn',function(){input.rollBtn=0.75;},function(){if(input.rollBtn>0)input.rollBtn=0;});
bindHold('pitchUpBtn',function(){input.pitchBtn=1;},function(){if(input.pitchBtn>0)input.pitchBtn=0;});
bindHold('pitchDownBtn',function(){input.pitchBtn=-1;},function(){if(input.pitchBtn<0)input.pitchBtn=0;});
export const pumpBtn=document.getElementById('pumpBtn');
pumpBtn.addEventListener('pointerdown',function(e){e.preventDefault();doPump();});
pumpBtn.addEventListener('contextmenu',function(e){e.preventDefault();});
/* gear: both one tap per run (separate pointers, work alongside
   stick + pump) — MOTOR fires the single 4 s boost, WING spends
   the single extra-life deploy */
export const motorBtn=document.getElementById('motorBtn');
export const wingBtn=document.getElementById('wingBtn');
motorBtn.addEventListener('pointerdown',function(e){e.preventDefault();fireMotorBoost();});
motorBtn.addEventListener('contextmenu',function(e){e.preventDefault();});
wingBtn.addEventListener('pointerdown',function(e){e.preventDefault();deployParawing();});
wingBtn.addEventListener('contextmenu',function(e){e.preventDefault();});

/* ---- virtual joystick: left thumb, proportional carve + pitch ----
   Tracked by pointerId with capture, so it runs simultaneously with a
   camera-drag finger and PUMP taps (separate elements, separate pointers). */
export const joyEl=document.getElementById('joystick'),joyKnob=document.getElementById('joyKnob');
export const joy={id:null,cx:0,cy:0,maxR:40};
export function joyUpdate(e){
  let dx=e.clientX-joy.cx, dy=e.clientY-joy.cy;
  let len=Math.hypot(dx,dy);
  if(len>joy.maxR){dx*=joy.maxR/len;dy*=joy.maxR/len;len=joy.maxR;}
  joyKnob.style.transform='translate(calc(-50% + '+dx.toFixed(1)+'px),calc(-50% + '+dy.toFixed(1)+'px))';
  const nx=dx/joy.maxR, ny=dy/joy.maxR, mag=Math.min(1,len/joy.maxR);
  const DEAD=0.12;
  if(mag<DEAD){input.rollJoy=0;input.pitchJoy=0;return;}
  const scaled=(mag-DEAD)/(1-DEAD), k=scaled/Math.max(mag,1e-6);
  input.rollJoy=clamp(nx*k,-1,1);    /* push right = carve right */
  input.pitchJoy=clamp(-ny*k,-1,1);  /* push up = climb, down = drop */
}
export function joyReset(){
  joy.id=null; input.rollJoy=0; input.pitchJoy=0;
  joyEl.classList.remove('active');
  joyKnob.style.transform='translate(-50%,-50%)';
}
joyEl.addEventListener('pointerdown',function(e){
  e.preventDefault(); initAudio();
  if(joy.id!==null)return;
  const r=joyEl.getBoundingClientRect();
  joy.id=e.pointerId; joy.cx=r.left+r.width/2; joy.cy=r.top+r.height/2;
  joy.maxR=Math.max(24,r.width/2-27);
  joyEl.classList.add('active');
  try{joyEl.setPointerCapture(e.pointerId);}catch{/* capture optional */}
  joyUpdate(e);
});
joyEl.addEventListener('pointermove',function(e){
  if(e.pointerId===joy.id)joyUpdate(e);
});
export function joyEnd(e){if(e.pointerId===joy.id)joyReset();}
joyEl.addEventListener('pointerup',joyEnd);
joyEl.addEventListener('pointercancel',joyEnd);
joyEl.addEventListener('contextmenu',function(e){e.preventDefault();});

/* ---- finger-drag camera swivel ----
   Dragging the scene orbits the chase camera around the rider: sideways
   swings it around (drag right = look toward your right), up/down raises
   or lowers it. On release it holds a beat, then eases back to chase. */
export let camDrag=null;
renderer.domElement.addEventListener('pointerdown',function(e){
  initAudio();
  if(camDrag)return; /* one camera finger at a time; others stay free */
  camDrag={id:e.pointerId,x:e.clientX,y:e.clientY,
           yaw:S.camYawOff,pitch:S.camPitchOff,menuAngle:S.menuAngle,
           lookYaw:S.lookYaw,lookPitch:S.lookPitch};
  try{renderer.domElement.setPointerCapture(e.pointerId);}catch{/* capture optional */}
});
renderer.domElement.addEventListener('pointermove',function(e){
  if(!camDrag||e.pointerId!==camDrag.id)return;
  const dx=e.clientX-camDrag.x, dy=e.clientY-camDrag.y;
  if(S.mode==='menu'){
    S.menuAngle=camDrag.menuAngle-dx*0.008;
    return;
  }
  if(S.camMode==='chase'){
    S.camYawOff=clamp(camDrag.yaw-dx*0.0058,-Math.PI,Math.PI);
    S.camPitchOff=clamp(camDrag.pitch-dy*0.022,-1.9,5.2);
    S.camReturnDelay=0;
  }else{
    /* Board/Eyes: drag to look around — right looks right (check the wave
       behind over your shoulder), up looks up. Holds, then eases back. */
    S.lookYaw=clamp(camDrag.lookYaw+dx*0.0052,-2.65,2.65);
    S.lookPitch=clamp(camDrag.lookPitch-dy*0.0042,-0.85,0.75);
    S.lookReturnDelay=0;
  }
});
export function endCamDrag(e){
  if(camDrag&&e.pointerId===camDrag.id){
    camDrag=null;
    S.camYawOff=wrapPi(S.camYawOff); /* return by the shortest way round */
    S.camReturnDelay=0.30;
    S.lookReturnDelay=0.9; /* longer hold: time to actually read the wave */
  }
}
renderer.domElement.addEventListener('pointerup',endCamDrag);
renderer.domElement.addEventListener('pointercancel',endCamDrag);

/* ---- joystick / buttons toggle (fallback for anyone who prefers taps) ---- */
export let controlMode=prefs.controlMode;
export function setControlMode(m){
  controlMode=m; savePrefs({controlMode:m});
  document.body.dataset.controls=m; /* CSS shrinks the cluster at 320 */
  const stick=m==='joystick';
  joyEl.classList.toggle('hidden',!stick);
  document.getElementById('carveCluster').classList.toggle('hidden',stick);
  document.getElementById('pitchCol').classList.toggle('hidden',stick);
  const btn=document.getElementById('stickBtn');
  btn.classList.toggle('on',stick);
  btn.setAttribute('aria-pressed',stick?'true':'false');
  btn.setAttribute('aria-label',stick
    ?'Joystick controls on — tap for carve buttons'
    :'Button controls on — tap for joystick');
  btn.textContent=stick?'🕹️':'◀▶';
  /* Setup section mirrors the riding toggle */
  for(const [id,on] of [['controlsJoystick',stick],['controlsButtons',!stick]] as const){
    const b=document.getElementById(id);
    if(b){b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');}
  }
  input.rollBtn=0; input.pitchBtn=0; joyReset();
}
function toggleControlMode(){
  initAudio(); tone(660,0.08,0.06,'sine');
  setControlMode(controlMode==='joystick'?'buttons':'joystick');
  showFeedback(controlMode==='joystick'
    ?'Stick: sideways carve, up/down climb/drop'
    :'Buttons: hold ◀ ▶ to carve, ▲ ▼ pitch','#bae6fd');
}
document.getElementById('stickBtn').addEventListener('click',toggleControlMode);
for(const [id,mode] of [['controlsJoystick','joystick'],['controlsButtons','buttons']] as const){
  document.getElementById(id)?.addEventListener('click',function(){
    if(controlMode!==mode)toggleControlMode();
  });
}
/* keyboard. Focus guard: form controls, summaries and buttons own
   their native keys — arrows must move a volume slider (not carve),
   Space must toggle a <summary> / press the focused button (not
   also pump/start), and typing keys must not fire gear. Other
   game keys still work with a button focused (clicking mute
   mid-run must not kill A/D), and startRun blurs focus anyway. */
window.addEventListener('keydown',function(e){
  const k=e.key.toLowerCase();
  const t=e.target as HTMLElement|null;
  if(t&&t.closest){
    if(t.closest('input,textarea,select,[contenteditable]')){
      if(k==='escape')t.blur();
      return;
    }
    if(t.closest('summary'))return; /* Space/Enter toggles natively */
    if(t.closest('button')&&(k===' '||k==='enter'))return;
  }
  if([' ','arrowleft','arrowright','arrowup','arrowdown'].indexOf(k)>=0)e.preventDefault();
  if(e.repeat)return;
  initAudio();
  if(k==='arrowleft'||k==='a')input.keys.left=true;
  else if(k==='arrowright'||k==='d')input.keys.right=true;
  else if(k==='arrowup'||k==='w')input.keys.up=true;
  else if(k==='arrowdown'||k==='s')input.keys.down=true;
  else if(k===' '){
    if(S.mode==='menu'||S.mode==='crashed')startRun();
    else doPump();
  }
  else if(k==='c')cycleCam(e.shiftKey?-1:1);
  else if(k==='m')fireMotorBoost();
  else if(k==='f'||k==='v')deployParawing();
  else if(k==='r'&&(S.mode==='riding'||S.mode==='crashed'))startRun();
  else if(k==='p'||k==='escape')setPaused(!S.paused);
  else if(k>='1'&&k<='3'&&S.mode==='menu')(foilRow.children[+k-1] as HTMLElement).click();
});
window.addEventListener('keyup',function(e){
  const k=e.key.toLowerCase();
  if(k==='arrowleft'||k==='a')input.keys.left=false;
  else if(k==='arrowright'||k==='d')input.keys.right=false;
  else if(k==='arrowup'||k==='w')input.keys.up=false;
  else if(k==='arrowdown'||k==='s')input.keys.down=false;
});
/* stuck-input guard: alt-tab / notification / browser chrome can eat the
   keyup or pointerup, leaving a carve or pitch held forever */
export function resetInputs(){
  input.keys={}; input.rollBtn=0; input.pitchBtn=0; joyReset();
  document.querySelectorAll('.held').forEach(el=>el.classList.remove('held'));
}
window.addEventListener('blur',resetInputs);
document.addEventListener('visibilitychange',function(){
  if(document.hidden){resetInputs();if(S.mode==='riding'&&!S.paused)setPaused(true);}
});
window.addEventListener('resize',function(){
  camera.aspect=window.innerWidth/window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth,window.innerHeight);
});
/** Cross-module setter: imported bindings are read-only in ESM. */
export function setCamDrag(v: typeof camDrag): void { camDrag = v; }
