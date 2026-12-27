import { FOILS, WEIGHT, RHO, type Foil } from './config';
import { ISLAND_IDS, islandById, maxUpgradeTier } from './islands';
import { AREA_IDS, areaById } from './areas';
import { defaultStorage, evictStoredGhosts, type StorageLike } from './records';

/* Persistent progression: points currency, upgrade levels, lifetime stats.
   Local only; every storage access guarded like prefs. */
export type UpgradeId='speed'|'glide'|'turn'|'stamina'|'motor'|'parawing';
export const UPGRADE_IDS:UpgradeId[]=['speed','glide','turn','stamina','motor','parawing'];
export interface Upgrades{speed:number;glide:number;turn:number;stamina:number;motor:number;parawing:number}
export interface LifetimeStats{runs:number;foilTime:number;distance:number;links:number;
  pocketCarves:number;bigTurns:number;jumps:number;airTime:number;perfectPumps:number;
  stallSaves:number;sharkNearMisses:number;topSpeed:number;pointsEarned:number;bestScore:number;
  motorBoosts:number;parawingDeploys:number;parawingTime:number}
export interface Progress{points:number;upgrades:Upgrades;stats:LifetimeStats;
  discovered:string[];checkpoint:string|null;areas:string[];
  /* swell direction choice once the reversal unlocks (5 islands):
     false = default toward the down-swell islands, true = reversed
     toward Foil Paradise. Persisted; toggled in the menu only. */
  swellReversed:boolean}
export const MAX_LEVEL=5;
/* Difficulty pass: level 1 stays cheap (a first upgrade inside the
   first session or two), later levels steepen ~30% in total so late
   income — even storm farming — has to be earned over many runs
   instead of maxing a track in an afternoon. Grand total 32,300
   against 8,700 of one-time discovery rewards. */
export const UPGRADE_COSTS=[150,350,700,1200,1900];
/* gear unlocks cost more than foil tweaks: level 1 IS the equipment */
export const UPGRADE_COSTS_BY_ID:Record<UpgradeId,number[]>={
  speed:UPGRADE_COSTS,glide:UPGRADE_COSTS,turn:UPGRADE_COSTS,stamina:UPGRADE_COSTS,
  motor:[400,850,1400,2100,3000],parawing:[350,800,1300,2000,2900]};
export const UPGRADE_INFO:Record<UpgradeId,{name:string;icon:string;gain:string;tradeoff:string}>={
  speed:{name:'Speed',icon:'⚡',gain:'Less foil + mast drag, quicker pump cadence',
    tradeoff:'Smaller wing — stall speed rises'},
  glide:{name:'Glide',icon:'🪽',gain:'Higher aspect + more lift — pumps and waves carry further',
    tradeoff:'Stiffer wing — max bank falls'},
  turn:{name:'Turn',icon:'↩️',gain:'Tighter yaw turns, faster roll response, a touch more lift',
    tradeoff:'Draggier setup — top speed bleeds sooner'},
  stamina:{name:'Pump Stamina',icon:'🦵',gain:'Bigger tank, cheaper pumps, faster recovery — pump further between waves',
    tradeoff:'Heavier setup — each pump drives a touch less'},
  motor:{name:'Motor',icon:'🔋',gain:'Tap MOTOR for ONE 4 s boost per run — catch the set, escape the shallows. Stronger thrust per level, never a second boost',
    tradeoff:'Motor pod drag on the mast; powered seconds earn 0 points'},
  parawing:{name:'Parawing',icon:'🪂',gain:'Tap WING for ONE extra-life deploy per run (~10 s): relaunches you from a stall and drives downwind. Longer + faster per level, never a second deploy',
    tradeoff:'Barely turns while up and drags upwind; powered seconds earn 0 points'},
};
export const DEFAULT_PROGRESS:Progress={points:0,upgrades:{speed:0,glide:0,turn:0,stamina:0,motor:0,parawing:0},
  stats:{runs:0,foilTime:0,distance:0,links:0,pocketCarves:0,bigTurns:0,jumps:0,
    airTime:0,perfectPumps:0,stallSaves:0,sharkNearMisses:0,topSpeed:0,pointsEarned:0,bestScore:0,motorBoosts:0,parawingDeploys:0,parawingTime:0},discovered:[],checkpoint:null,areas:[],swellReversed:false};
export const PROGRESS_KEY='foil-game:progress-v1';
const KEY=PROGRESS_KEY;
function num(v:unknown,max=1e12):number{
  return typeof v==='number'&&Number.isFinite(v)&&v>0?Math.min(v,max):0;
}
function level(v:unknown):number{
  return Number.isInteger(v)?Math.max(0,Math.min(MAX_LEVEL,v as number)):0;
}
export function parseProgress(raw:string|null):Progress{
  const out:Progress=JSON.parse(JSON.stringify(DEFAULT_PROGRESS));
  if(!raw)return out;
  try{
    const v=JSON.parse(raw);
    out.points=Math.floor(num(v.points));
    if(v.upgrades)for(const k of UPGRADE_IDS)
      out.upgrades[k]=level(v.upgrades[k]);
    if(v.stats)for(const k of Object.keys(out.stats) as (keyof LifetimeStats)[])
      out.stats[k]=num(v.stats[k]);
    /* pre-rework saves counted auto motor rescues; carry the tally
       into motor boosts so lifetime stats don't reset */
    if(v.stats&&typeof v.stats.motorBoosts!=='number')
      out.stats.motorBoosts=num(v.stats.motorRescues);
    out.stats.runs=Math.floor(out.stats.runs);
    if(Array.isArray(v.discovered))
      out.discovered=[...new Set<string>(v.discovered.filter(
        (id:unknown):id is string=>typeof id==='string'&&ISLAND_IDS.includes(id)))];
    out.checkpoint=typeof v.checkpoint==='string'&&out.discovered.includes(v.checkpoint)
      ?v.checkpoint:null;
    if(Array.isArray(v.areas))
      out.areas=[...new Set<string>(v.areas.filter(
        (id:unknown):id is string=>typeof id==='string'&&AREA_IDS.includes(id as never)))];
    out.swellReversed=v.swellReversed===true;
  }catch{/* corrupt progress: defaults */}
  return out;
}
export const progress:Progress=(()=>{
  try{return parseProgress(localStorage.getItem(KEY));}
  catch{return JSON.parse(JSON.stringify(DEFAULT_PROGRESS));}
})();
function cloneProgress(p:Progress):Progress{return JSON.parse(JSON.stringify(p));}
function assignProgress(dst:Progress,src:Progress){
  dst.points=src.points; dst.upgrades={...src.upgrades};
  dst.stats={...src.stats}; dst.discovered=[...src.discovered];
  dst.checkpoint=src.checkpoint; dst.areas=[...src.areas];
  dst.swellReversed=src.swellReversed;
}
/** Multi-tab merge. `base` is the last snapshot this tab knows storage
 *  held, `local` this tab's state, `incoming` what storage holds now
 *  (possibly written by another tab). This tab's delta since base —
 *  points earned or spent, upgrade levels bought, stat increments — is
 *  applied on top of incoming, discoveries union, checkpoint follows
 *  whichever tab actually changed it. Max()-only merging would let a
 *  stale tab resurrect spent points beside the upgrade they bought;
 *  wholesale overwrite would lose the other tab's earnings. Pure. */
export function mergeProgress(base:Progress,local:Progress,incoming:Progress):Progress{
  const out=cloneProgress(incoming);
  out.points=Math.max(0,Math.floor(incoming.points+(local.points-base.points)));
  for(const k of UPGRADE_IDS)
    out.upgrades[k]=Math.max(0,Math.min(MAX_LEVEL,
      incoming.upgrades[k]+(local.upgrades[k]-base.upgrades[k])));
  for(const k of Object.keys(out.stats) as (keyof LifetimeStats)[]){
    out.stats[k]=(k==='topSpeed'||k==='bestScore')
      ?Math.max(incoming.stats[k],local.stats[k])
      :Math.max(0,incoming.stats[k]+(local.stats[k]-base.stats[k]));
  }
  out.stats.runs=Math.floor(out.stats.runs);
  out.discovered=[...new Set([...incoming.discovered,...local.discovered])];
  out.areas=[...new Set([...incoming.areas,...local.areas])];
  out.checkpoint=local.checkpoint!==base.checkpoint
    ?local.checkpoint:incoming.checkpoint;
  out.swellReversed=local.swellReversed!==base.swellReversed
    ?local.swellReversed:incoming.swellReversed;
  if(out.checkpoint&&!out.discovered.includes(out.checkpoint))out.checkpoint=null;
  return out;
}
/* last snapshot known to be in storage, for the delta merge above */
let lastSaved:Progress=cloneProgress(progress);
/** Adopt another tab's write (storage event) without writing back.
 *  lastSaved tracks what storage holds, not the merged state, so any
 *  unsaved local delta still applies on the next save. */
export function syncProgressFromStorage(raw:string|null):boolean{
  if(!raw)return false;
  const incoming=parseProgress(raw);
  assignProgress(progress,mergeProgress(lastSaved,progress,incoming));
  lastSaved=cloneProgress(incoming);
  return true;
}
/** Re-read storage before a check-then-mutate (discovery reward, shop):
 *  another tab may already have discovered/bought since we loaded. */
function refreshProgress(){
  try{
    const raw=localStorage.getItem(KEY);
    if(raw)syncProgressFromStorage(raw);
  }catch{/* private mode */}
}
let saveFailed=false;
/** True when the last progress save could not be persisted even
 *  after evicting ghosts — the UI warns instead of silently
 *  losing points/upgrades on reload. */
export function progressSaveFailed():boolean{return saveFailed;}
function surfaceSave(ok:boolean){
  try{
    if(typeof window!=='undefined')
      window.dispatchEvent(new CustomEvent(
        ok?'foil:save-ok':'foil:save-failed',{detail:{what:'progress'}}));
  }catch{/* no window (tests) */}
}
/** Persist progress. On quota failure, evict stored ghosts (the
 *  leaderboard and progress outrank them) and retry once. Returns
 *  success; failure is surfaced via progressSaveFailed() + event,
 *  and lastSaved is kept so the delta retries on the next save. */
export function saveProgress(
    store:StorageLike|null=defaultStorage()):boolean{
  if(!store){
    if(!saveFailed){saveFailed=true;surfaceSave(false);}
    return false;
  }
  const write=(merge:boolean)=>{
    if(merge){
      const raw=store.getItem(KEY);
      if(raw)assignProgress(progress,
        mergeProgress(lastSaved,progress,parseProgress(raw)));
    }
    store.setItem(KEY,JSON.stringify(progress));
    lastSaved=cloneProgress(progress);
  };
  try{
    write(true);
  }catch{
    /* storage full (usually ghosts): free them and retry once.
       Retry writes the already-merged state WITHOUT merging again,
       or the delta since lastSaved would apply twice. */
    if(!evictStoredGhosts(store)){
      if(!saveFailed){saveFailed=true;surfaceSave(false);}
      return false;
    }
    try{write(false);}
    catch{
      if(!saveFailed){saveFailed=true;surfaceSave(false);}
      return false;
    }
  }
  if(saveFailed){saveFailed=false;surfaceSave(true);}
  return true;
}
export function upgradeCost(id:UpgradeId):number|null{
  const lv=progress.upgrades[id];
  return lv>=MAX_LEVEL?null:UPGRADE_COSTS_BY_ID[id][lv];
}
export function buyUpgrade(id:UpgradeId):boolean{
  refreshProgress();
  const cost=upgradeCost(id);
  if(cost===null||progress.points<cost)return false;
  /* tiers 3-5 are locked behind island discoveries */
  if(progress.upgrades[id]>=maxUpgradeTier(progress.discovered.length))return false;
  progress.points-=cost;
  progress.upgrades[id]++;
  saveProgress();
  return true;
}
/** Base foil with upgrade levels applied. Every gain carries a physical
 *  tradeoff, so maxing one track bends the foil's character rather than
 *  simply making it better at everything. Pure — unit tested. */
export function effectiveFoil(base:Foil,up:Upgrades):Foil{
  const f:Foil={...base,bars:{...base.bars}};
  const s=up.speed,g=up.glide,t=up.turn;
  f.cd0*=Math.pow(0.95,s)*Math.pow(1.035,t);
  f.mastDrag*=Math.pow(0.96,s);
  f.pumpInterval*=Math.pow(0.99,s);
  f.area*=Math.pow(0.987,s)*Math.pow(1.018,g)*Math.pow(1.008,t);
  f.ar*=Math.pow(1.06,g);
  f.yawRate*=Math.pow(0.96,g)*Math.pow(1.09,t); /* turn upgrade = yaw, not bank */
  f.rollRate*=Math.pow(1.06,t);
  f.pumpThrust*=Math.pow(1.015,g);
  /* pump stamina: tank +10/level, pump cost and regen scale;
     tradeoff is a heavier setup driving less per pump. Trimmed in
     the difficulty pass (was +12 / 0.92 / 1.07): maxed stamina alone
     used to more than double pumps-to-empty before difficulty
     pressure even applied. */
  f.staminaMax=base.staminaMax+10*up.stamina;
  f.pumpCost=base.pumpCost*Math.pow(0.94,up.stamina);
  f.staminaRegen=Math.pow(1.05,up.stamina);
  f.pumpThrust*=Math.pow(0.99,up.stamina);
  /* gear weight/drag: motor pod on the mast, stowed wing on the back */
  f.mastDrag*=1+0.045*up.motor;
  f.cd0*=1+0.018*up.parawing;
  f.bars.speed=Math.min(100,base.bars.speed+s*7-t*2);
  f.bars.glide=Math.min(100,base.bars.glide+g*7-s*2);
  f.bars.turn=Math.min(100,base.bars.turn+t*7-g*3);
  f.stallSpeed=Math.sqrt(2*WEIGHT/(RHO*f.area*f.clMax));
  return f;
}
let cacheKey='',cacheFoil:Foil|null=null;
export function foilWithUpgrades(idx:number):Foil{
  const u=progress.upgrades;
  const key=idx+':'+u.speed+','+u.glide+','+u.turn+','+u.stamina+','+u.motor+','+u.parawing;
  if(key!==cacheKey){cacheKey=key;cacheFoil=effectiveFoil(FOILS[idx],u);}
  return cacheFoil as Foil;
}

/** Record a discovery: pays the island reward once, persists
 *  immediately. Returns reward paid (0 if known). The first discovery
 *  becomes the dock checkpoint so the start exists; later discoveries
 *  never hijack a checkpoint/start the player already chose — picking
 *  the new dock is an explicit menu action, and discovery alone does
 *  not change the selected start type either. */
export function discoverIsland(id:string):number{
  const isl=islandById(id);
  if(!isl)return 0;
  refreshProgress();
  if(progress.discovered.includes(id))return 0;
  progress.discovered.push(id);
  if(!progress.checkpoint)progress.checkpoint=id;
  progress.points+=isl.reward;
  progress.stats.pointsEarned+=isl.reward;
  saveProgress();
  return isl.reward;
}
export function setCheckpoint(id:string|null){
  refreshProgress();
  progress.checkpoint=id&&progress.discovered.includes(id)?id:null;
  saveProgress();
}

/** Record an area discovery: pays the reward once, persists immediately.
 *  Storm Island's area unlocks through its island, not here. */
export function discoverArea(id:string):number{
  const area=areaById(id);
  if(!area)return 0;
  refreshProgress();
  if(progress.areas.includes(id))return 0;
  progress.areas.push(id);
  progress.points+=area.reward;
  progress.stats.pointsEarned+=area.reward;
  saveProgress();
  return area.reward;
}
/** Is an area start unlocked? Storm needs its island discovered. */
export function areaUnlocked(id:string):boolean{
  return (id==='storm-island'||id==='foil-paradise')
    ?progress.discovered.includes(id)
    :progress.areas.includes(id);
}

/** Persist the swell-direction choice (menu toggle / auto-reverse
 *  event). The caller drives the actual wave-field turn. */
export function setSwellReversed(reversed:boolean){
  refreshProgress();
  progress.swellReversed=reversed;
  saveProgress();
}
