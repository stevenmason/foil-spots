import { applyAudioSettings, haptic, initAudio, tone } from '../audio';
import { prefs, savePrefs, type GraphicsMode } from '../prefs';
import { S } from '../state';
import { selectStart, showFeedback, syncMuteBtn } from './menu';
import { startRun } from '../run-control';

/* Settings UI: menu section + pause quick sliders, one source of
   truth in prefs. Graphics application lives in main (renderer),
   injected here to avoid an import cycle. */
let applyGraphics:(mode:GraphicsMode)=>void=()=>{};
export function setGraphicsApplier(fn:(mode:GraphicsMode)=>void){
  applyGraphics=fn; applyGraphics(prefs.graphics);
}
function el<T extends HTMLElement>(id:string){return document.getElementById(id) as T|null;}
function seg(idOn:string,idOff:string,on:boolean){
  const a=el(idOn),b=el(idOff);
  if(a){a.classList.toggle('on',on);a.setAttribute('aria-pressed',on?'true':'false');}
  if(b){b.classList.toggle('on',!on);b.setAttribute('aria-pressed',!on?'true':'false');}
}
export function renderSettings(){
  for(const [slider,out,val] of [
    ['musicVol','musicVolOut',prefs.musicVol],['pauseMusicVol','pauseMusicVolOut',prefs.musicVol],
    ['sfxVol','sfxVolOut',prefs.sfxVol],['pauseSfxVol','pauseSfxVolOut',prefs.sfxVol],
  ] as const){
    const input=el<HTMLInputElement>(slider),output=el<HTMLOutputElement>(out);
    if(input)input.value=String(Math.round(val*100));
    if(output)output.textContent=Math.round(val*100)+'%';
  }
  seg('musicOn','musicOff',prefs.music);
  seg('hapticsOn','hapticsOff',prefs.haptics);
  seg('promptsOn','promptsOff',prefs.prompts);
  document.querySelectorAll('[data-graphics]').forEach(function(b){
    const on=(b as HTMLElement).dataset.graphics===prefs.graphics;
    b.classList.toggle('on',on);b.setAttribute('aria-pressed',on?'true':'false');
  });
  const banner=el('tutorialBanner');
  if(banner)banner.classList.toggle('hidden',prefs.tutorialDone||!prefs.prompts);
  syncMuteBtn();
}
function bindVolume(id:string,key:'musicVol'|'sfxVol'){
  const input=el<HTMLInputElement>(id);
  if(!input)return;
  input.addEventListener('input',function(){
    initAudio();
    /* adjusting a volume implies wanting to hear it: unmute, and
       the music slider also switches music on */
    savePrefs({[key]:Number(input.value)/100,muted:false,
      ...(key==='musicVol'?{music:true}:{})});
    applyAudioSettings(); renderSettings();
  });
  input.addEventListener('change',function(){
    if(key==='sfxVol')tone(784,0.12,0.07,'sine');
  });
}
bindVolume('musicVol','musicVol'); bindVolume('pauseMusicVol','musicVol');
bindVolume('sfxVol','sfxVol'); bindVolume('pauseSfxVol','sfxVol');

function toggle(id:string,patch:()=>Record<string,unknown>,msg:string){
  const b=el(id);
  if(b)b.addEventListener('click',function(){
    initAudio(); savePrefs(patch()); applyAudioSettings(); renderSettings();
    showFeedback(msg,'#a5f3fc');
  });
}
toggle('musicOn',()=>({music:true,muted:false}),'🎵 Music on');
toggle('musicOff',()=>({music:false}),'Music off');
toggle('hapticsOn',()=>({haptics:true}),'📳 Haptics on');
toggle('hapticsOff',()=>({haptics:false}),'Haptics off');
toggle('promptsOn',()=>({prompts:true}),'Tutorial prompts on');
toggle('promptsOff',()=>({prompts:false}),'Tutorial prompts off');
el('hapticsOn')?.addEventListener('click',function(){haptic(25);});

document.querySelectorAll('[data-graphics]').forEach(function(b){
  b.addEventListener('click',function(){
    const mode=(b as HTMLElement).dataset.graphics as GraphicsMode;
    initAudio(); savePrefs({graphics:mode}); applyGraphics(mode); renderSettings();
    tone(660,0.08,0.06,'sine');
    showFeedback('Graphics: '+mode,'#a5f3fc');
  });
});

export function startTutorial(){
  savePrefs({tutorialDone:false,prompts:true});
  S.tutorialActive=true;
  selectStart('dock');
  renderSettings();
  startRun();
}
el('tutorialStart')?.addEventListener('click',startTutorial);
el('replayTutorial')?.addEventListener('click',startTutorial);
el('tutorialSkip')?.addEventListener('click',function(){
  savePrefs({tutorialDone:true});
  S.tutorialActive=false;
  renderSettings();
  showFeedback('Tutorial skipped — replay it in Settings','#bae6fd');
});
renderSettings();
