/* Rideable areas beyond the home reef — pure data + geometry helpers
   (unit tested). Each area is a radial zone whose weight fades in from
   its edge to full strength inside 55% of its radius; the wave field
   (waves.ts + ocean shader, identical maths), weather, scoring
   multiplier and discovery all read the same weights, so what you see
   is what you ride and what you are paid for.
   Storm Island and Foil Paradise areas are tied to the islands of
   the same name in islands.ts (discovering the island unlocks the
   area start); the other three are discovered by riding into them. */
import { bearingTo } from './navigation';
export type AreaId='storm-island'|'sunset-reef'|'harbour'|'lake'|'foil-paradise';
export interface AreaDef{
  id:AreaId; name:string; icon:string; x:number; z:number; r:number;
  scoreMult:number; reward:number; blurb:string;
  /* preview: where the menu rider stands — 'deck' on the dock planks,
     'water' floating on the swell (drop-ins, and the lake start which
     launches past the dock end). Menu preview must follow the waves
     for 'water' or the board sinks/floats as swell passes under it. */
  start:{x:number;z:number;heading:number;kind:'dock'|'dropin';label:string;
         preview:'deck'|'water'};
}
export const AREAS:AreaDef[]=[
  /* centre matches the island in islands.ts: far up-swell south-east.
     Start is authored for the DEFAULT swell (drop in south-east of
     the island, ride north-west down-swell); run-control rotates
     drop-in starts 180° around the centre when the swell is reversed,
     so the drop-in always faces down the faces. */
  {id:'storm-island',name:'Storm Island',icon:'⛈',x:1250,z:1550,r:560,
   scoreMult:2.2,reward:0,
   blurb:'Massive steep storm swell under dark cloud and rain, far up-swell. Points ×2.2 — if you survive it.',
   start:{x:1460,z:1810,heading:Math.atan2(-0.55,-0.83),kind:'dropin',label:'Drop in',preview:'water'}},
  {id:'sunset-reef',name:'Sunset Reef',icon:'🌅',x:-720,z:180,r:300,
   scoreMult:1.5,reward:400,
   blurb:'A golden-hour reef west of home. Bigger, steeper faces than home, points ×1.5.',
   start:{x:-735,z:300,heading:Math.atan2(15,-120),kind:'dropin',label:'Drop in',preview:'water'}},
  {id:'harbour',name:'Harbour Downwind',icon:'💨',x:760,z:720,r:330,
   scoreMult:1.3,reward:400,
   blurb:'Wind bumps running down the harbour channel. Ride with the wind at your back, points ×1.3.',
   start:{x:585,z:545,heading:Math.atan2(0.66,0.75),kind:'dock',label:'Harbour dock',preview:'deck'}},
  {id:'lake',name:'Lake Pump Course',icon:'🛶',x:-180,z:980,r:300,
   scoreMult:1.0,reward:400,
   blurb:'Flat water inside the hills. Dock-start and pump the buoy gates in order.',
   start:{x:-180,z:855,heading:0,kind:'dock',label:'Lake dock',preview:'water'}},
  /* centre matches the island: far south-west, the post-reversal
     reward. Start authored for the DEFAULT swell (drop in south-west
     of the island, ride north-east); run-control rotates it 180°
     when reversed, so the Rainbow drop-in then faces south-west
     down the long clean faces past the island. */
  {id:'foil-paradise',name:'Foil Paradise',icon:'🌈',x:-1450,z:1750,r:560,
   scoreMult:1.65,reward:0,
   blurb:'Big, long, clean waves in lovely weather under a rainbow, dolphins jumping in the bay. Points ×1.65.',
   start:{x:-1600,z:2050,heading:Math.atan2(0.45,-0.89),kind:'dropin',label:'Rainbow drop-in',preview:'water'}},
];
export const AREA_IDS=AREAS.map(function(a){return a.id;});
/** Areas discovered by riding in (storm unlocks with its island). */
export const DISCOVERABLE_AREAS=AREAS.filter(function(a){return a.id!=='storm-island'&&a.id!=='foil-paradise';});
export function areaById(id:string|null|undefined):AreaDef|null{
  return AREAS.find(function(a){return a.id===id;})||null;
}
export interface AreaWeights{storm:number;sunset:number;harbour:number;lake:number;paradise:number}
export function smooth01(t:number):number{
  t=t<0?0:(t>1?1:t);return t*t*(3-2*t);
}
/** Radial zone weight: 1 inside 55% of radius, fading to 0 at the edge. */
export function zoneWeight(a:AreaDef,x:number,z:number):number{
  const d=Math.hypot(x-a.x,z-a.z);
  return smooth01((a.r-d)/(a.r*0.45));
}
export function areaWeights(x:number,z:number,out:AreaWeights):AreaWeights{
  out.storm=zoneWeight(AREAS[0],x,z);
  out.sunset=zoneWeight(AREAS[1],x,z);
  out.harbour=zoneWeight(AREAS[2],x,z);
  out.lake=zoneWeight(AREAS[3],x,z);
  out.paradise=zoneWeight(AREAS[4],x,z);
  return out;
}
export const _areaW:AreaWeights={storm:0,sunset:0,harbour:0,lake:0,paradise:0};
/** Continuous scoring multiplier at a point (1 at home). */
export function areaScoreMult(x:number,z:number):number{
  const w=areaWeights(x,z,_areaW);
  return 1+w.storm*(AREAS[0].scoreMult-1)+w.sunset*(AREAS[1].scoreMult-1)
           +w.harbour*(AREAS[2].scoreMult-1)+w.lake*(AREAS[3].scoreMult-1)
           +w.paradise*(AREAS[4].scoreMult-1);
}
/** Dominant area at a point, or null in open/home water. */
export function dominantArea(x:number,z:number):{area:AreaDef;weight:number}|null{
  let best:AreaDef|null=null,bestW=0.35;
  for(const a of AREAS){
    const w=zoneWeight(a,x,z);
    if(w>bestW){bestW=w;best=a;}
  }
  return best?{area:best,weight:bestW}:null;
}
/** Discovery triggers well inside the zone, not at the first ripple. */
export function isAreaDiscoveredAt(a:AreaDef,x:number,z:number):boolean{
  return Math.hypot(x-a.x,z-a.z)<=a.r*0.72;
}
/** Nearest undiscovered discoverable area, for the compass. */
export function nearestUndiscoveredArea(discovered:string[],x:number,z:number):
    {area:AreaDef;dist:number;bearing:number}|null{
  let best:AreaDef|null=null,bestD=Infinity;
  for(const a of DISCOVERABLE_AREAS){
    if(discovered.includes(a.id))continue;
    const d=Math.hypot(x-a.x,z-a.z);
    if(d<bestD){bestD=d;best=a;}
  }
  if(!best)return null;
  return {area:best,dist:bestD,bearing:bearingTo(best.x-x,best.z-z)};
}
/* Harbour wind: blows toward the south-east down the channel. Exposed
   as data so the later parawing task can read the same wind field. */
export const HARBOUR_WIND={dx:0.66,dz:0.75,speed:9.5};
(function(){const m=Math.hypot(HARBOUR_WIND.dx,HARBOUR_WIND.dz);
  HARBOUR_WIND.dx/=m;HARBOUR_WIND.dz/=m;})();
/* Storm wind: gusting onshore push, stronger and less steady. */
export const STORM_WIND={dx:0.45,dz:0.89,speed:14};
(function(){const m=Math.hypot(STORM_WIND.dx,STORM_WIND.dz);
  STORM_WIND.dx/=m;STORM_WIND.dz/=m;})();

/* Lake pump course: gates in order, a loop out from the dock and back.
   Gate = pass within GATE_RADIUS of the buoy pair centre. */
export const GATE_RADIUS=14;
export const LAKE_GATES:{x:number;z:number}[]=[
  {x:-180,z:920},{x:-245,z:985},{x:-205,z:1065},{x:-110,z:1085},
  {x:-95,z:985},{x:-150,z:915},
];

/* ---- area terrain (collision surface, matching rendered props) ----
   Sunset islet, two harbour headlands, and the lake's hill ring with a
   gap on the home side so you can foil in from the sea. */
function bump(x:number,z:number,cx:number,cz:number,r:number,peak:number):number{
  const d=Math.hypot(x-cx,z-cz);
  if(d>r*1.28)return -3;
  const t=Math.max(0,1-d/r);
  return -2.4+(peak+2.4)*Math.pow(t,1.55);
}
export const SUNSET_ISLET={x:-790,z:95,r:34,peak:6.5};
export const HARBOUR_HEADLANDS=[
  {x:560,z:880,r:95,peak:17},{x:980,z:560,r:105,peak:20},
];
export const LAKE_RING={x:-180,z:980,r:265,peak:15};
export function areaTerrain(x:number,z:number):number{
  let h=bump(x,z,SUNSET_ISLET.x,SUNSET_ISLET.z,SUNSET_ISLET.r,SUNSET_ISLET.peak);
  for(const hd of HARBOUR_HEADLANDS)
    h=Math.max(h,bump(x,z,hd.x,hd.z,hd.r,hd.peak));
  /* lake hills: a ring at LAKE_RING.r, fading out toward home (the gap
     faces north, -Z from the lake centre, so the sea entrance is open) */
  const dx=x-LAKE_RING.x,dz=z-LAKE_RING.z;
  const d=Math.hypot(dx,dz);
  if(d>LAKE_RING.r-70&&d<LAKE_RING.r+85){
    const northGap=smooth01((-dz/Math.max(d,1)-0.25)/0.55); /* 1 = due north */
    const ring=Math.exp(-Math.pow((d-LAKE_RING.r)/46,2));
    h=Math.max(h,-2.4+(LAKE_RING.peak+2.4)*ring*(1-northGap*0.92));
  }
  return h;
}
