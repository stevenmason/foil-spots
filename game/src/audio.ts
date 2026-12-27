import { clampVolume, prefs } from './prefs';
/* ============================== AUDIO ==============================
   All sound is synthesized (no assets): wind/water + speed tone,
   UI/style effects, and a generative ambient music loop. Routing:
   music -> musicGain, everything else -> sfxGain, both -> master.
   Volumes/mute/music/haptics are player settings (prefs). */
export const audio: any ={ctx:null,muted:prefs.muted,windGain:null,windFilter:null,
  masterGain:null,musicGain:null,sfxGain:null,musicBar:-1,musicNextAt:0,musicLevel:0};

export function haptic(pattern:number|number[]){
  try{
    if(prefs.haptics&&navigator.vibrate)navigator.vibrate(pattern);
  }catch{/* unsupported */}
}

/* Warm coastal progression: Cadd9 – Am7 – Fmaj7 – G6. Frequencies are
   pad voicings; plucks pick from the same chord a register up. */
export const MUSIC_CHORDS:number[][]=[
  [130.81,196.00,293.66,329.63],
  [110.00,164.81,261.63,329.63],
  [87.31,174.61,220.00,329.63],
  [98.00,196.00,246.94,329.63],
];
export const MUSIC_BAR_SECONDS=3.4;
export function chordForBar(bar:number):number[]{
  return MUSIC_CHORDS[((bar%MUSIC_CHORDS.length)+MUSIC_CHORDS.length)%MUSIC_CHORDS.length];
}
/** Music sits under the water: present in menus, lifts a little with
 *  pace/face, ducks in a storm so weather stays dramatic. Pure.
 *  Levels are relative to MUSIC_BUS_GAIN below — measured with an
 *  analyser (game/scripts/music-qa.mjs): the old staging put pads at
 *  ~0.006 RMS (-44 dBFS), inaudible under the waves on a phone.
 *  Defaults now land ~0.018 RMS riding, ~0.025 on the face. */
export function musicLevelFor(mode:string,speed:number,onWave:number,storm:number):number{
  if(mode==='menu')return 0.7;
  if(mode!=='riding')return 0.45; /* crashed summary */
  const pace=Math.min(1,Math.max(0,(speed-3)/8));
  return Math.min(1,0.62+pace*0.22+onWave*0.16-storm*0.28);
}
/* Pause keeps quiet music (wind is ducked there): the pause music
   slider must be audible while it is being adjusted. */
export const PAUSED_MUSIC_LEVEL=0.4;
export const MUSIC_BUS_GAIN=0.4;
export function musicGainFor(vol:number,level:number):number{
  return clampVolume(vol,0.65)*MUSIC_BUS_GAIN*level;
}

export function applyAudioSettings(){
  audio.muted=prefs.muted;
  if(!audio.ctx)return;
  const t=audio.ctx.currentTime;
  if(audio.masterGain)audio.masterGain.gain.setTargetAtTime(prefs.muted?0:1,t,0.05);
  if(audio.musicGain)audio.musicGain.gain.setTargetAtTime(
    prefs.music?musicGainFor(prefs.musicVol,audio.musicLevel):0,t,0.15);
  if(audio.sfxGain)audio.sfxGain.gain.setTargetAtTime(clampVolume(prefs.sfxVol,0.9),t,0.05);
}

export function initAudio(){
  if(audio.ctx){
    if(audio.ctx.state==='suspended')audio.ctx.resume();
    applyAudioSettings();
    return;
  }
  try{
    const AC=window.AudioContext||(window as any).webkitAudioContext;
    if(!AC)return;
    const ctx=new AC(); audio.ctx=ctx;
    audio.masterGain=ctx.createGain(); audio.masterGain.connect(ctx.destination);
    audio.musicGain=ctx.createGain(); audio.musicGain.connect(audio.masterGain);
    audio.sfxGain=ctx.createGain(); audio.sfxGain.connect(audio.masterGain);
    const len=ctx.sampleRate*2, buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
    let last=0;
    for(let i=0;i<len;i++){ /* slightly pink: less hiss, more water */
      const white=Math.random()*2-1;
      last=(last+0.04*white)/1.04;
      d[i]=(last*3.2+white*0.35)*0.72;
    }
    audio.noiseBuf=buf;
    const src=ctx.createBufferSource(); src.buffer=buf; src.loop=true;
    audio.windFilter=ctx.createBiquadFilter(); audio.windFilter.type='bandpass';
    audio.windFilter.frequency.value=500; audio.windFilter.Q.value=0.6;
    audio.windGain=ctx.createGain(); audio.windGain.gain.value=0;
    src.connect(audio.windFilter); audio.windFilter.connect(audio.windGain);
    audio.windGain.connect(audio.sfxGain); src.start();
    /* speed tone: pitch climbs with pace, sags in a stall */
    audio.speedOsc=ctx.createOscillator(); audio.speedOsc.type='triangle';
    audio.speedOsc.frequency.value=170;
    audio.speedGain=ctx.createGain(); audio.speedGain.gain.value=0;
    audio.speedOsc.connect(audio.speedGain); audio.speedGain.connect(audio.sfxGain);
    audio.speedOsc.start();
    audio.musicNextAt=ctx.currentTime+0.1;
    audio.musicBar=0;
    applyAudioSettings();
  }catch{/* audio optional */}
}

function padChord(freqs:number[],at:number,dur:number){
  const ctx=audio.ctx;
  /* brighter than a studio pad: phone speakers reproduce little of
     the 87-330 Hz fundamentals, the harmonics carry the chords */
  const filter=ctx.createBiquadFilter(); filter.type='lowpass';
  filter.frequency.setValueAtTime(950,at);
  filter.frequency.linearRampToValueAtTime(1700,at+dur*0.55);
  filter.frequency.linearRampToValueAtTime(850,at+dur);
  const bus=ctx.createGain();
  bus.gain.setValueAtTime(0,at);
  bus.gain.linearRampToValueAtTime(0.58,at+dur*0.32);
  bus.gain.setValueAtTime(0.58,at+dur*0.68);
  bus.gain.linearRampToValueAtTime(0,at+dur+0.4);
  filter.connect(bus); bus.connect(audio.musicGain);
  freqs.forEach(function(freq,i){
    for(const detune of [-4,4]){
      const o=ctx.createOscillator(); o.type=i===0?'sine':'triangle';
      o.frequency.value=freq; o.detune.value=detune;
      const g=ctx.createGain(); g.gain.value=i===0?0.14:0.085;
      o.connect(g); g.connect(filter); o.start(at); o.stop(at+dur+0.5);
    }
  });
}
function pluck(freq:number,at:number,gain:number){
  const ctx=audio.ctx,o=ctx.createOscillator(),g=ctx.createGain();
  o.type='sine'; o.frequency.value=freq*2;
  g.gain.setValueAtTime(0,at);
  g.gain.linearRampToValueAtTime(gain,at+0.015);
  g.gain.exponentialRampToValueAtTime(0.001,at+1.15);
  o.connect(g); g.connect(audio.musicGain); o.start(at); o.stop(at+1.25);
}
/** Schedule generative music ahead of the audio clock. Called each
 *  frame from main; cheap when nothing is due. Paused = quiet level
 *  (not silent), bars keep their place. */
export function updateMusic(mode:string,speed:number,onWave:number,storm:number,paused:boolean){
  if(!audio.ctx||!audio.musicGain)return;
  audio.musicLevel=paused?PAUSED_MUSIC_LEVEL:musicLevelFor(mode,speed,onWave,storm);
  applyAudioSettings();
  if(!prefs.music||prefs.muted)return;
  const ctx=audio.ctx;
  if(audio.musicNextAt<ctx.currentTime-0.25){
    audio.musicNextAt=ctx.currentTime+0.08; /* tab was hidden */
  }
  while(audio.musicNextAt<ctx.currentTime+0.65){
    const bar=audio.musicBar,at=audio.musicNextAt,chord=chordForBar(bar);
    padChord(chord,at,MUSIC_BAR_SECONDS+0.35);
    /* sparse deterministic plucks: a melody-ish pattern, never busy */
    const picks=[1,-1,3,-1,2,-1,3,1];
    picks.forEach(function(pick,i){
      if(pick>=0&&((bar*3+i)%5!==4))
        pluck(chord[pick],at+i*MUSIC_BAR_SECONDS/8,0.10);
    });
    audio.musicBar++;
    audio.musicNextAt+=MUSIC_BAR_SECONDS;
  }
}

export function noiseBurst(dur:number,freqFrom:number,freqTo:number,gain:number,type?:string){
  if(!audio.ctx||audio.muted)return;
  const ctx=audio.ctx,t=ctx.currentTime;
  const src=ctx.createBufferSource(); src.buffer=audio.noiseBuf;
  src.playbackRate.value=0.9+Math.random()*0.2;
  const f=ctx.createBiquadFilter(); f.type=type||'bandpass'; f.Q.value=0.9;
  f.frequency.setValueAtTime(freqFrom,t);
  f.frequency.exponentialRampToValueAtTime(Math.max(40,freqTo),t+dur);
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(gain,t+dur*0.25);
  g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  src.connect(f);f.connect(g);g.connect(audio.sfxGain||ctx.destination);
  src.start(t);src.stop(t+dur+0.05);
}
export function tone(freq:number,dur:number,gain:number,type?:string,delay?:number){
  if(!audio.ctx||audio.muted)return;
  const ctx=audio.ctx,t=ctx.currentTime+(delay||0);
  const o=ctx.createOscillator(); o.type=type||'sine'; o.frequency.value=freq;
  const g=ctx.createGain();
  g.gain.setValueAtTime(0,t);
  g.gain.linearRampToValueAtTime(gain,t+0.02);
  g.gain.exponentialRampToValueAtTime(0.001,t+dur);
  o.connect(g);g.connect(audio.sfxGain||ctx.destination); o.start(t);o.stop(t+dur+0.05);
}
