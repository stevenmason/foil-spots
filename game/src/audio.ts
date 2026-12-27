import { prefs } from './prefs';
/* ============================== AUDIO ============================== */
export const audio: any ={ctx:null,muted:prefs.muted,windGain:null,windFilter:null};
export function initAudio(){
  if(audio.ctx){if(audio.ctx.state==='suspended')audio.ctx.resume();return;}
  try{
    const AC=window.AudioContext||(window as any).webkitAudioContext;
    if(!AC)return;
    const ctx=new AC(); audio.ctx=ctx;
    const len=ctx.sampleRate*2, buf=ctx.createBuffer(1,len,ctx.sampleRate), d=buf.getChannelData(0);
    for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
    audio.noiseBuf=buf;
    const src=ctx.createBufferSource(); src.buffer=buf; src.loop=true;
    audio.windFilter=ctx.createBiquadFilter(); audio.windFilter.type='bandpass';
    audio.windFilter.frequency.value=500; audio.windFilter.Q.value=0.6;
    audio.windGain=ctx.createGain(); audio.windGain.gain.value=0;
    src.connect(audio.windFilter); audio.windFilter.connect(audio.windGain);
    audio.windGain.connect(ctx.destination); src.start();
    /* speed tone: pitch climbs with pace, sags in a stall */
    audio.speedOsc=ctx.createOscillator(); audio.speedOsc.type='triangle';
    audio.speedOsc.frequency.value=170;
    audio.speedGain=ctx.createGain(); audio.speedGain.gain.value=0;
    audio.speedOsc.connect(audio.speedGain); audio.speedGain.connect(ctx.destination);
    audio.speedOsc.start();
  }catch{/* audio optional */}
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
  src.connect(f);f.connect(g);g.connect(ctx.destination);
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
  o.connect(g);g.connect(ctx.destination); o.start(t);o.stop(t+dur+0.05);
}