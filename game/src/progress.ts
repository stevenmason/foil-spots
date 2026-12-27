import { FOILS, WEIGHT, RHO, type Foil } from './config';
import { ISLAND_IDS, islandById, maxUpgradeTier } from './islands';
import { AREA_IDS, areaById } from './areas';

/* Persistent progression: points currency, upgrade levels, lifetime stats.
   Local only; every storage access guarded like prefs. */
export type UpgradeId='speed'|'glide'|'turn';
export interface Upgrades{speed:number;glide:number;turn:number}
export interface LifetimeStats{runs:number;foilTime:number;distance:number;links:number;
  pocketCarves:number;bigTurns:number;jumps:number;airTime:number;perfectPumps:number;
  stallSaves:number;topSpeed:number;pointsEarned:number;bestScore:number}
export interface Progress{points:number;upgrades:Upgrades;stats:LifetimeStats;
  discovered:string[];checkpoint:string|null;areas:string[]}
export const MAX_LEVEL=5;
export const UPGRADE_COSTS=[150,300,550,900,1400];
export const UPGRADE_INFO:Record<UpgradeId,{name:string;icon:string;gain:string;tradeoff:string}>={
  speed:{name:'Speed',icon:'⚡',gain:'Less foil + mast drag, quicker pump cadence',
    tradeoff:'Smaller wing — stall speed rises'},
  glide:{name:'Glide',icon:'🪽',gain:'Higher aspect + more lift — pumps and waves carry further',
    tradeoff:'Stiffer wing — max bank falls'},
  turn:{name:'Turn',icon:'↩️',gain:'More bank, faster roll response, a touch more lift',
    tradeoff:'Draggier setup — top speed bleeds sooner'},
};
export const DEFAULT_PROGRESS:Progress={points:0,upgrades:{speed:0,glide:0,turn:0},
  stats:{runs:0,foilTime:0,distance:0,links:0,pocketCarves:0,bigTurns:0,jumps:0,
    airTime:0,perfectPumps:0,stallSaves:0,topSpeed:0,pointsEarned:0,bestScore:0},discovered:[],checkpoint:null,areas:[]};
const KEY='foil-game:progress-v1';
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
    if(v.upgrades)for(const k of ['speed','glide','turn'] as UpgradeId[])
      out.upgrades[k]=level(v.upgrades[k]);
    if(v.stats)for(const k of Object.keys(out.stats) as (keyof LifetimeStats)[])
      out.stats[k]=num(v.stats[k]);
    out.stats.runs=Math.floor(out.stats.runs);
    if(Array.isArray(v.discovered))
      out.discovered=[...new Set<string>(v.discovered.filter(
        (id:unknown):id is string=>typeof id==='string'&&ISLAND_IDS.includes(id)))];
    out.checkpoint=typeof v.checkpoint==='string'&&out.discovered.includes(v.checkpoint)
      ?v.checkpoint:null;
    if(Array.isArray(v.areas))
      out.areas=[...new Set<string>(v.areas.filter(
        (id:unknown):id is string=>typeof id==='string'&&AREA_IDS.includes(id as never)))];
  }catch{/* corrupt progress: defaults */}
  return out;
}
export const progress:Progress=(()=>{
  try{return parseProgress(localStorage.getItem(KEY));}
  catch{return JSON.parse(JSON.stringify(DEFAULT_PROGRESS));}
})();
export function saveProgress(){
  try{localStorage.setItem(KEY,JSON.stringify(progress));}catch{/* private mode */}
}
export function upgradeCost(id:UpgradeId):number|null{
  const lv=progress.upgrades[id];
  return lv>=MAX_LEVEL?null:UPGRADE_COSTS[lv];
}
export function buyUpgrade(id:UpgradeId):boolean{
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
  f.cd0*=Math.pow(0.94,s)*Math.pow(1.03,t);
  f.mastDrag*=Math.pow(0.95,s);
  f.pumpInterval*=Math.pow(0.99,s);
  f.area*=Math.pow(0.985,s)*Math.pow(1.02,g)*Math.pow(1.01,t);
  f.ar*=Math.pow(1.08,g);
  f.maxRoll*=Math.pow(0.98,g)*Math.pow(1.04,t);
  f.rollRate*=Math.pow(1.08,t);
  f.pumpThrust*=Math.pow(1.02,g);
  f.bars.speed=Math.min(100,base.bars.speed+s*8-t*2);
  f.bars.glide=Math.min(100,base.bars.glide+g*8-s*2);
  f.bars.turn=Math.min(100,base.bars.turn+t*8-g*3);
  f.stallSpeed=Math.sqrt(2*WEIGHT/(RHO*f.area*f.clMax));
  return f;
}
let cacheKey='',cacheFoil:Foil|null=null;
export function foilWithUpgrades(idx:number):Foil{
  const u=progress.upgrades;
  const key=idx+':'+u.speed+','+u.glide+','+u.turn;
  if(key!==cacheKey){cacheKey=key;cacheFoil=effectiveFoil(FOILS[idx],u);}
  return cacheFoil as Foil;
}

/** Record a discovery: pays the island reward once, sets the dock
 *  checkpoint, persists immediately. Returns reward paid (0 if known). */
export function discoverIsland(id:string):number{
  const isl=islandById(id);
  if(!isl||progress.discovered.includes(id))return 0;
  progress.discovered.push(id);
  progress.checkpoint=id;
  progress.points+=isl.reward;
  progress.stats.pointsEarned+=isl.reward;
  saveProgress();
  return isl.reward;
}
export function setCheckpoint(id:string|null){
  progress.checkpoint=id&&progress.discovered.includes(id)?id:null;
  saveProgress();
}

/** Record an area discovery: pays the reward once, persists immediately.
 *  Storm Island's area unlocks through its island, not here. */
export function discoverArea(id:string):number{
  const area=areaById(id);
  if(!area||progress.areas.includes(id))return 0;
  progress.areas.push(id);
  progress.points+=area.reward;
  progress.stats.pointsEarned+=area.reward;
  saveProgress();
  return area.reward;
}
/** Is an area start unlocked? Storm needs its island discovered. */
export function areaUnlocked(id:string):boolean{
  return id==='storm-island'?progress.discovered.includes(id)
    :progress.areas.includes(id);
}
