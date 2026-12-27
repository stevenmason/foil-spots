import { initAudio, tone } from '../audio';
import { setCamDrag } from '../input';
import { blendFromPos, blendFromQuat } from '../render/camera';
import { setRiderEyesMode } from '../render/rider';
import { camera } from '../render/scene';
import { REDUCED, S } from '../state';
import { showFeedback } from './menu';
import { savePrefs } from '../prefs';

/* ---- camera modes: Chase / Board / Eyes ----
   Chase is the default because it reads wave + mast height best. Board is
   the compromise Steven asked about: low and close, offset so board, mast
   and the waterline crossing it stay in frame — height stays readable.
   Eyes is true first-person for wave feel; mast height there comes from
   the gauge, board-tip pitch, spray and shadow. Choice is remembered
   across runs/menu for the session. */
export const CAM_MODES=['chase','board','eyes'];
export const CAM_MSG={
  chase:'Chase cam — best for reading the wave',
  board:'Board cam — mast + waterline in frame',
  eyes:'Eyes — first person, watch the mast gauge'
};
export function snapshotCamBlend(){
  blendFromPos.copy(camera.position);
  blendFromQuat.copy(camera.quaternion);
  S.camBlendT=0;
}
export function setCamMode(mode:string,announce?:boolean){
  if(CAM_MODES.indexOf(mode)<0)mode='chase';
  const changed=mode!==S.camMode;
  S.camMode=mode; savePrefs({camMode:mode});
  S.lookYaw=0; S.lookPitch=0; S.lookReturnDelay=0;
  S.camYawOff=0; S.camPitchOff=0; S.camReturnDelay=0; setCamDrag(null);
  S.boardHeading=S.heading;
  Array.prototype.forEach.call(document.querySelectorAll('[data-cam]'),function(b){
    const on=b.getAttribute('data-cam')===mode;
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',on?'true':'false');
  });
  /* in Eyes the camera sits at the head — hide the head, keep the
     torso/arms/hands/legs/feet/board as body reference. The main
     loop re-asserts this every frame gated on riding mode, so menu
     orbit and crash chase never show a headless rider. */
  setRiderEyesMode(mode==='eyes'&&S.mode==='riding');
  if(changed&&S.mode!=='menu')snapshotCamBlend();
  if(announce!==false&&changed)showFeedback(CAM_MSG[mode],'#bae6fd');
}
export function cycleCam(dir){
  const i=CAM_MODES.indexOf(S.camMode);
  setCamMode(CAM_MODES[(i+(dir||1)+CAM_MODES.length)%CAM_MODES.length]);
}
Array.prototype.forEach.call(document.querySelectorAll('[data-cam]'),function(b){
  b.addEventListener('click',function(){
    initAudio(); tone(660,0.08,0.06,'sine');
    setCamMode(b.getAttribute('data-cam'));
  });
});
export function setComfort(c){
  S.comfort=c==='calm'?'calm':'dynamic'; savePrefs({comfort:S.comfort});
  Array.prototype.forEach.call(document.querySelectorAll('[data-comfort]'),function(b){
    const on=b.getAttribute('data-comfort')===S.comfort;
    b.classList.toggle('on',on);
    b.setAttribute('aria-pressed',on?'true':'false');
  });
}
Array.prototype.forEach.call(document.querySelectorAll('[data-comfort]'),function(b){
  b.addEventListener('click',function(){
    initAudio(); tone(660,0.08,0.06,'sine');
    setComfort(b.getAttribute('data-comfort'));
    showFeedback(S.comfort==='calm'
      ?'Calm: gentler FOV, levelled horizon'
      :'Dynamic: speed FOV, board roll','#bae6fd');
  });
});
export function calmCam(){return S.comfort==='calm'||REDUCED;}