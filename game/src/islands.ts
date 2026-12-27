/* Discoverable islands in widening rings around home. Pure data + geometry
   helpers (unit tested); rendering lives in render/scenery, discovery
   state in progress. Distances are centre-to-centre from home (0,0):
   ring 1 ~570 m (a good minute's foil), ring 2 ~1.2 km, ring 3 ~1.6 km,
   and the storm island ~1.9 km — visible from home as a dark landmark
   under its own cloud, but a serious expedition to reach. The full storm
   area (massive waves, weather) is a later task; here it is discoverable,
   beachable and checkpointable like the rest. */
export interface IslandDef{
  id:string; name:string; x:number; z:number; r:number; peak:number;
  seed:number; ring:number; reward:number; blurb:string; storm?:boolean;
}
export const ISLANDS:IslandDef[]=[
  {id:'tui-cay',name:'Tui Cay',x:430,z:380,r:44,peak:12,seed:4.1,ring:1,reward:250,
   blurb:'A palm cay south-east of home. First landfall for most riders.'},
  {id:'koru-isle',name:'Koru Isle',x:-520,z:-260,r:52,peak:16,seed:2.7,ring:1,reward:250,
   blurb:'Green and quiet north-west, past the back of home island.'},
  {id:'mako-rock',name:'Mako Rock',x:950,z:-620,r:58,peak:22,seed:5.9,ring:2,reward:500,
   blurb:'A shark-fin rock far east. The swell wraps both sides.'},
  {id:'paua-bay',name:'Pāua Bay',x:-980,z:760,r:64,peak:19,seed:0.4,ring:2,reward:500,
   blurb:'A sheltered bay south-west, a long pump from anywhere.'},
  {id:'whaleback',name:'Whaleback',x:1550,z:-350,r:78,peak:27,seed:7.3,ring:3,reward:1000,
   blurb:'A long low back of an island on the eastern horizon.'},
  {id:'storm-island',name:'Storm Island',x:-1250,z:-1450,r:175,peak:125,seed:9.1,ring:3,
   reward:2000,storm:true,
   blurb:'The dark peak under its own cloud. Massive waves live here.'},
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
  return {island:best,dist:bestD,bearing:Math.atan2(best.x-x,best.z-z)};
}
/** Upgrade tiers unlocked by discoveries: tiers 1–2 are open to everyone,
 *  each discovered island opens the next tier (3 islands → all 5). */
export function maxUpgradeTier(discoveredCount:number):number{
  return Math.min(5,2+Math.max(0,discoveredCount));
}
