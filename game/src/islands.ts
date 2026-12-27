/* Discoverable islands — layout follows the swell. Default swell
   travels toward -Z (from the offshore south, over the home reef),
   so five islands sit DOWN-swell (z<0) scattered left/right: foil
   north-west or north-east cutting across the faces and the ocean
   carries you there. Storm Island is the exception — far south-east,
   cross/up-swell, the hardest expedition in the game, visible from
   home as a dark landmark under its own cloud. Discovering the
   second-to-last island (6 of 7) reverses the swell (see waves.ts),
   turning the final island — Foil Paradise, far south-west under a
   rainbow — into a down-swell run; after that the direction is a
   persisted menu toggle. Distances are centre-to-centre from home
   (0,0): ring 1 ~570 m, ring 2 ~1.15 km, ring 3 ~1.6 km,
   storm ~2.0 km, paradise ~2.3 km. */
import { bearingTo } from './navigation';
export interface IslandDef{
  id:string; name:string; x:number; z:number; r:number; peak:number;
  seed:number; ring:number; reward:number; blurb:string; storm?:boolean;
  paradise?:boolean;
}
export const ISLANDS:IslandDef[]=[
  {id:'tui-cay',name:'Tui Cay',x:430,z:-380,r:44,peak:12,seed:4.1,ring:1,reward:250,
   blurb:'A palm cay down-swell north-east of home. Cut right across the faces to reach it.'},
  {id:'koru-isle',name:'Koru Isle',x:-520,z:-260,r:52,peak:16,seed:2.7,ring:1,reward:250,
   blurb:'Green and quiet down-swell north-west. Cut left across the faces.'},
  {id:'mako-rock',name:'Mako Rock',x:950,z:-620,r:58,peak:22,seed:5.9,ring:2,reward:500,
   blurb:'A shark-fin rock far east, down-swell and across. The swell wraps both sides.'},
  {id:'paua-bay',name:'Pāua Bay',x:-980,z:-760,r:64,peak:19,seed:0.4,ring:2,reward:500,
   blurb:'A sheltered bay far down-swell north-west, a long cut across the faces.'},
  {id:'whaleback',name:'Whaleback',x:1550,z:-350,r:78,peak:27,seed:7.3,ring:3,reward:1000,
   blurb:'A long low back of an island on the eastern horizon, across the swell.'},
  {id:'storm-island',name:'Storm Island',x:1250,z:1550,r:175,peak:125,seed:9.1,ring:3,
   reward:2000,storm:true,
   blurb:'The dark peak under its own cloud, far up-swell south-east. Massive waves live here — discovering it turns the swell.'},
  /* the final island: beyond the reversal, a reward not a boss fight.
     South-west so the reversed swell carries you across to it on a
     long cut; big clean long-period faces, dolphins, a rainbow. */
  {id:'foil-paradise',name:'Foil Paradise',x:-1450,z:1750,r:95,peak:24,seed:11.7,ring:4,
   reward:3000,paradise:true,
   blurb:'🌈 The final island: big, long, clean waves under a rainbow, dolphins in the bay and points ×1.65. You earned this.'},
];
export const ISLAND_IDS=ISLANDS.map(function(i){return i.id;});
export function islandById(id:string|null|undefined):IslandDef|null{
  return ISLANDS.find(function(i){return i.id===id;})||null;
}
export function islandDist(isl:IslandDef,x:number,z:number):number{
  return Math.hypot(x-isl.x,z-isl.z);
}
/** Discovery triggers on approach, not on beaching: close enough to read
 *  the shore and find the dock. */
export function discoveryRadius(isl:IslandDef):number{return isl.r+95;}
export function isDiscoveredAt(isl:IslandDef,x:number,z:number):boolean{
  return islandDist(isl,x,z)<=discoveryRadius(isl);
}
/** Terrain height of one island, matching the rendered mesh profile. */
export function islandTerrain(isl:IslandDef,x:number,z:number):number{
  const d=islandDist(isl,x,z);
  if(d>isl.r*1.28)return -3;
  const t=Math.max(0,1-d/isl.r);
  return -2.4+(isl.peak+2.4)*Math.pow(t,1.55)
       + Math.sin(Math.atan2(z-isl.z,x-isl.x)*5+isl.seed)*Math.min(1.2,isl.peak*0.14)*t;
}
/** Dock sits on the home-facing shore; checkpoint launches just off its
 *  end, heading back toward home water. */
export function dockPoint(isl:IslandDef):{x:number;z:number;heading:number}{
  const d=Math.hypot(isl.x,isl.z)||1;
  const ux=-isl.x/d,uz=-isl.z/d; /* toward home */
  const off=isl.r*0.92+16;
  return {x:isl.x+ux*off,z:isl.z+uz*off,heading:Math.atan2(ux,uz)};
}
/** Nearest island not yet discovered, for the compass hint. */
export function nearestUndiscovered(discovered:string[],x:number,z:number):
    {island:IslandDef;dist:number;bearing:number}|null{
  let best:IslandDef|null=null,bestD=Infinity;
  for(const isl of ISLANDS){
    if(discovered.includes(isl.id))continue;
    const d=islandDist(isl,x,z);
    if(d<bestD){bestD=d;best=isl;}
  }
  if(!best)return null;
  return {island:best,dist:bestD,bearing:bearingTo(best.x-x,best.z-z)};
}
/** Upgrade tiers unlocked by discoveries: tiers 1–2 are open to everyone,
 *  each discovered island opens the next tier (3 islands → all 5). */
export function maxUpgradeTier(discoveredCount:number):number{
  return Math.min(5,2+Math.max(0,discoveredCount));
}

/** Swell reversal unlocks at the second-to-last island (6 of 7):
 *  late enough to be an endgame event, early enough to use it for
 *  the final island and the ride home. */
export function swellFlipUnlocked(discoveredCount:number):boolean{
  return discoveredCount>=ISLANDS.length-1;
}
/** The one island still undiscovered, or null. */
export function remainingIsland(discovered:string[]):IslandDef|null{
  return ISLANDS.find(function(i){return !discovered.includes(i.id);})||null;
}
/** Auto-reverse on the 6th discovery only when it actually helps:
 *  the final island sits up-swell (z>0 — Foil Paradise on the normal
 *  route, Storm Island if Paradise was found first). A rider whose
 *  final island is down-swell keeps the default swell and just gains
 *  the menu toggle — auto-flipping would make their last island harder. */
export function shouldAutoReverseSwell(discovered:string[]):boolean{
  if(discovered.length!==ISLANDS.length-1)return false;
  const last=remainingIsland(discovered);
  return !!last&&last.z>0;
}
