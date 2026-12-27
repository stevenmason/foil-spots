/* Persisted player preferences + best run (local only, no account).
   Every read/write is guarded: private mode / blocked storage must
   never break the game. */
import { SUITS } from './suits';
import { AREA_IDS } from './areas';
export const PREFS_KEY='foil-game:prefs-v1';
const KEY=PREFS_KEY;
export type GraphicsMode='auto'|'high'|'battery';
export interface Prefs{foilIdx:number;startType:string;camMode:string;comfort:string;
  controlMode:string;muted:boolean;bestTime:number;bestDist:number;suitIdx:number;ghost:boolean;
  music:boolean;musicVol:number;sfxVol:number;haptics:boolean;
  graphics:GraphicsMode;tutorialDone:boolean;prompts:boolean}
export const DEFAULT_PREFS:Prefs={foilIdx:1,startType:'dock',camMode:'chase',
  comfort:'dynamic',controlMode:'joystick',muted:false,bestTime:0,bestDist:0,suitIdx:0,ghost:true,
  music:true,musicVol:0.65,sfxVol:0.9,haptics:true,graphics:'auto',
  tutorialDone:false,prompts:true};
export function clampVolume(v:unknown,fallback:number):number{
  return typeof v==='number'&&Number.isFinite(v)?Math.min(1,Math.max(0,v)):fallback;
}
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
    if(typeof v.ghost==='boolean')out.ghost=v.ghost;
    if(typeof v.music==='boolean')out.music=v.music;
    out.musicVol=clampVolume(v.musicVol,out.musicVol);
    out.sfxVol=clampVolume(v.sfxVol,out.sfxVol);
    if(typeof v.haptics==='boolean')out.haptics=v.haptics;
    if(['auto','high','battery'].includes(v.graphics))out.graphics=v.graphics;
    if(typeof v.tutorialDone==='boolean')out.tutorialDone=v.tutorialDone;
    else if(Number.isFinite(v.bestTime)&&v.bestTime>25)out.tutorialDone=true; /* returning rider */
    if(typeof v.prompts==='boolean')out.prompts=v.prompts;
    if(Number.isFinite(v.bestTime)&&v.bestTime>0)out.bestTime=v.bestTime;
    if(Number.isFinite(v.bestDist)&&v.bestDist>0)out.bestDist=v.bestDist;
    if(Number.isInteger(v.suitIdx)&&v.suitIdx>=0&&v.suitIdx<SUITS.length)out.suitIdx=v.suitIdx;
  }catch{/* corrupt prefs: defaults */}
  return out;
}
export const prefs:Prefs=(()=>{try{return parsePrefs(localStorage.getItem(KEY));}catch{return {...DEFAULT_PREFS};}})();
/** Multi-tab merge: this tab's patch wins field-by-field over what
 *  storage currently holds (another tab may have changed other fields
 *  since we loaded — writing our whole stale object would revert
 *  them); bests only ever grow. Pure. */
export function mergePrefs(stored:Prefs,patch:Partial<Prefs>):Prefs{
  const out={...stored};
  for(const k of Object.keys(patch) as (keyof Prefs)[])
    if(patch[k]!==undefined)(out as Record<string,unknown>)[k]=patch[k];
  out.bestTime=Math.max(stored.bestTime,patch.bestTime??0);
  out.bestDist=Math.max(stored.bestDist,patch.bestDist??0);
  return out;
}
export function savePrefs(patch:Partial<Prefs>){
  try{
    const raw=localStorage.getItem(KEY);
    /* re-read + merge so a stale tab cannot revert another tab's
       choices or best run with its whole-object write */
    Object.assign(prefs,raw?mergePrefs(parsePrefs(raw),patch)
                           :mergePrefs(prefs,patch));
    localStorage.setItem(KEY,JSON.stringify(prefs));
  }catch{Object.assign(prefs,patch);/* private mode */}
}
/** Adopt another tab's prefs write as the merge base. The live UI in
 *  this tab keeps its current choices until reload; what matters is
 *  the next savePrefs patch no longer reverts the other tab. */
export function syncPrefsFromStorage(raw:string|null):boolean{
  if(!raw)return false;
  Object.assign(prefs,parsePrefs(raw));
  return true;
}
/** Record a finished run; returns true when it beats the stored best
 *  time (re-read first: another tab may hold a better best). */
export function recordBest(time:number,dist:number):boolean{
  let storedBest=prefs.bestTime;
  try{
    const raw=localStorage.getItem(KEY);
    if(raw)storedBest=Math.max(storedBest,parsePrefs(raw).bestTime);
  }catch{/* private mode */}
  const isBest=time>storedBest&&time>3;
  savePrefs({bestTime:Math.max(prefs.bestTime,time),
             bestDist:Math.max(prefs.bestDist,dist)});
  return isBest;
}
