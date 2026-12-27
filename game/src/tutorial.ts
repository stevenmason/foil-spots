/* Guided first ride: four short steps, shown only until completed
   (or skipped). Replayable from Settings. Pure step logic so the
   sequence is unit-tested without a browser. */
export interface TutorialState{
  pumpCount:number;hasCarved:boolean;onWave:number;runTime:number;
  startType:string;controlMode:string;stallLevel:number;
}
export interface TutorialStep{index:number;total:number;text:string;done:boolean}
export const TUTORIAL_TOTAL=4;

export function tutorialStep(s:TutorialState):TutorialStep{
  const dock=s.startType==='dock';
  /* surf/drop-in starts skip the pump step, so their sequence is
     1..3 of 3 — not 1,3,4 of 4 with a step that never appears */
  const total=dock?TUTORIAL_TOTAL:TUTORIAL_TOTAL-1;
  if(dock&&s.pumpCount<3)
    return {index:1,total:total,done:false,
      text:'Tap PUMP as the ring lands'};
  if(!s.hasCarved)
    return {index:dock?2:1,total:total,done:false,
      text:s.controlMode==='joystick'
        ?'Push the stick sideways to carve'
        :'Hold ◀ ▶ to carve'};
  if(s.onWave<=0.55&&s.runTime<18)
    return {index:dock?3:2,total:total,done:false,
      text:dock?'Pump out to an orange-buoy reef peak'
               :'Find a bright emerald face'};
  if(s.runTime<24)
    return {index:total,total:total,done:false,
      text:'Kick out, pump back, link the next wave'};
  return {index:total,total:total,done:true,text:''};
}
