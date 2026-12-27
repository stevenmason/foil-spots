/* Ocean wildlife: occasional fish jumps out to sea and a rare,
 * harmless shark encounter — a fin circling the rider for a scare,
 * with a one-off near-miss bonus for foiling close past it.
 * Pure state machine (rng injectable) — unit tested; rendering in
 * render/wildlife.ts, feedback/scoring glue in main.ts. */
export interface Fish{x:number;z:number;heading:number;delay:number;scale:number}
export interface Shark{cx:number;cz:number;angle:number;radius:number;
  t:number;duration:number;bonusPaid:boolean}
export interface WildlifeState{
  fishTimer:number;fish:Fish[];fishT:number;
  sharkTimer:number;shark:Shark|null;
}
export interface WildlifeCtx{x:number;z:number;heading:number;speed:number;
  riding:boolean;distHome:number;lake:number;powered:boolean}
export type WildlifeEvent='fishJump'|'sharkStart'|'sharkNearMiss'|'sharkEnd';

export const FISH_MIN_DIST_HOME=220;
export const SHARK_MIN_DIST_HOME=500;
export const SHARK_NEAR_MISS_PTS=100;

export function createWildlife():WildlifeState{
  return {fishTimer:14,fish:[],fishT:0,sharkTimer:170,shark:null};
}
export function sharkFinPos(s:Shark):{x:number;z:number;heading:number}{
  return {x:s.cx+Math.cos(s.angle)*s.radius,
    z:s.cz+Math.sin(s.angle)*s.radius,
    /* tangent to the circle, in heading convention atan2(x,z) */
    heading:Math.atan2(-Math.sin(s.angle),Math.cos(s.angle))};
}
export function spawnFishSchool(w:WildlifeState,ctx:WildlifeCtx,
    rng:()=>number=Math.random):void{
  const ahead=18+rng()*18, side=(rng()-0.5)*36;
  const fx=Math.sin(ctx.heading),fz=Math.cos(ctx.heading);
  const rx=-fz,rz=fx;
  const cx=ctx.x+fx*ahead+rx*side, cz=ctx.z+fz*ahead+rz*side;
  /* school crosses the rider's line, either direction */
  const cross=ctx.heading+(rng()<0.5?1:-1)*(1.1+rng()*0.7);
  w.fish=[];
  const n=3+Math.floor(rng()*3);
  for(let i=0;i<n;i++){
    w.fish.push({x:cx+(rng()-0.5)*7,z:cz+(rng()-0.5)*7,heading:cross,
      delay:i*(0.14+rng()*0.12),scale:1.15+rng()*0.6});
  }
  w.fishT=0;
}
export function spawnShark(w:WildlifeState,ctx:WildlifeCtx,
    rng:()=>number=Math.random):void{
  w.shark={cx:ctx.x,cz:ctx.z,angle:rng()*Math.PI*2,
    radius:20+rng()*8,t:0,duration:20,bonusPaid:false};
}
export function updateWildlife(w:WildlifeState,dt:number,ctx:WildlifeCtx,
    rng:()=>number=Math.random):WildlifeEvent[]{
  const events:WildlifeEvent[]=[];
  if(!ctx.riding){
    w.fish=[]; w.shark=null;
    return events;
  }
  /* --- fish: occasional schools jumping offshore --- */
  if(w.fish.length){
    w.fishT+=dt;
    if(w.fishT>1.9)w.fish=[];
  }else{
    w.fishTimer-=dt;
    if(w.fishTimer<=0){
      if(ctx.speed>3&&ctx.distHome>FISH_MIN_DIST_HOME&&ctx.lake<0.3){
        spawnFishSchool(w,ctx,rng);
        events.push('fishJump');
        w.fishTimer=18+rng()*27;
      }else w.fishTimer=4;
    }
  }
  /* --- shark: rare, far out, harmless --- */
  if(w.shark){
    const s=w.shark;
    s.t+=dt;
    /* centre drifts after the rider so the fin keeps circling them;
       slower than foil speed, so you can always ride away */
    const follow=Math.min(1,dt*0.22);
    s.cx+=(ctx.x-s.cx)*follow;
    s.cz+=(ctx.z-s.cz)*follow;
    s.angle+=dt*4.6/s.radius;
    const fin=sharkFinPos(s);
    const d=Math.hypot(ctx.x-fin.x,ctx.z-fin.z);
    if(!s.bonusPaid&&!ctx.powered&&ctx.speed>5&&d>=3&&d<=11){
      s.bonusPaid=true;
      events.push('sharkNearMiss');
    }
    if(s.t>=s.duration){
      w.shark=null;
      w.sharkTimer=240+rng()*180;
      events.push('sharkEnd');
    }
  }else{
    /* timer only burns far out to sea: rarity is by expedition,
       not by waiting near the dock */
    if(ctx.distHome>SHARK_MIN_DIST_HOME&&ctx.speed>3)w.sharkTimer-=dt;
    if(w.sharkTimer<=0){
      spawnShark(w,ctx,rng);
      events.push('sharkStart');
    }
  }
  return events;
}
