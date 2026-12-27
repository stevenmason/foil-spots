/* Persisted player preferences + best run (local only, no account).
   Every read/write is guarded: private mode / blocked storage must
   never break the game. */
import { SUITS } from './suits';
import { AREA_IDS } from './areas';
const KEY='foil-game:prefs-v1';
export interface Prefs{foilIdx:number;startType:string;camMode:string;comfort:string;
  controlMode:string;muted:boolean;bestTime:number;bestDist:number;suitIdx:number}
export const DEFAULT_PREFS:Prefs={foilIdx:1,startType:'dock',camMode:'chase',
  comfort:'dynamic',controlMode:'joystick',muted:false,bestTime:0,bestDist:0,suitIdx:0};
export function parsePrefs(raw:string|null):Prefs{
  const out={...DEFAULT_PREFS};
  if(!raw)return out;
  try{
    const v=JSON.parse(raw);
    if(Number.isInteger(v.foilIdx)&&v.foilIdx>=0&&v.foilIdx<=2)out.foilIdx=v.foilIdx;
    if(['dock','surf','checkpoint'].includes(v.startType)||
       (typeof v.startType==='string'&&v.startType.startsWith('area:')&&
        AREA_IDS.includes(v.startType.slice(5) as never)))out.startType=v.startType;
    if(['chase','board','eyes'].includes(v.camMode))out.camMode=v.camMode;
    if(v.comfort==='calm'||v.comfort==='dynamic')out.comfort=v.comfort;
    if(v.controlMode==='joystick'||v.controlMode==='buttons')out.controlMode=v.controlMode;
    if(typeof v.muted==='boolean')out.muted=v.muted;
    if(Number.isFinite(v.bestTime)&&v.bestTime>0)out.bestTime=v.bestTime;
    if(Number.isFinite(v.bestDist)&&v.bestDist>0)out.bestDist=v.bestDist;
    if(Number.isInteger(v.suitIdx)&&v.suitIdx>=0&&v.suitIdx<SUITS.length)out.suitIdx=v.suitIdx;
  }catch{/* corrupt prefs: defaults */}
  return out;
}
export const prefs:Prefs=(()=>{try{return parsePrefs(localStorage.getItem(KEY));}catch{return {...DEFAULT_PREFS};}})();
export function savePrefs(patch:Partial<Prefs>){
  Object.assign(prefs,patch);
  try{localStorage.setItem(KEY,JSON.stringify(prefs));}catch{/* private mode */}
}
/** Record a finished run; returns true when it beats the stored best time. */
export function recordBest(time:number,dist:number):boolean{
  const isBest=time>prefs.bestTime&&time>3;
  savePrefs({bestTime:Math.max(prefs.bestTime,time),bestDist:Math.max(prefs.bestDist,dist)});
  return isBest;
}
