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
  if(dock&&s.pumpCount<3)
    return {index:1,total:TUTORIAL_TOTAL,done:false,
      text:'Tap PUMP as the ring lands — feel the surge'};
  if(!s.hasCarved)
    return {index:dock?2:1,total:TUTORIAL_TOTAL,done:false,
      text:s.controlMode==='joystick'
        ?'Push the stick sideways to carve — further = harder turn'
        :'Hold ◀ ▶ to carve — release to straighten up'};
  if(s.onWave<=0.55&&s.runTime<18)
    return {index:3,total:TUTORIAL_TOTAL,done:false,
      text:dock?'Pump out the channel, turn onto an orange-buoy reef peak'
               :'Find an emerald face — bright water carries you'};
  if(s.runTime<24)
    return {index:4,total:TUTORIAL_TOTAL,done:false,
      text:'Kick out before the whitewater, pump back out, link the next wave'};
  return {index:TUTORIAL_TOTAL,total:TUTORIAL_TOTAL,done:true,text:''};
}
