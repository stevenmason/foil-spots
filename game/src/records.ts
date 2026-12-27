/* Local records: best-run ghost per start context + top-10 leaderboard.
   No backend — everything lives in localStorage on this device.
   A ghost only makes sense against the same start (dock / surf /
   island checkpoint / area) and swell direction, so ghosts are keyed
   by that context; upgrades/foil may differ, that's the progression
   you race against. Samples are compact rounded arrays:
   [t, x, y, z, heading, rollDeg, pitchDeg, score] at 10 Hz. */
export const RECORDS_KEY='foil-game:records-v1';
export const MAX_LEADERBOARD=10;
export const GHOST_SAMPLE_DT=0.1;
/* 10 min of ghost at 10 Hz; beyond that recording stops (the run
   still counts for the leaderboard, it just can't become a ghost
   longer than this — storage stays bounded per context). */
export const MAX_GHOST_SAMPLES=6000;
export type GhostSample=[number,number,number,number,number,number,number,number];
export interface GhostData{context:string;label:string;score:number;
  foilTime:number;distance:number;date:number;samples:GhostSample[]}
export interface RunRecord{id:string;score:number;foilTime:number;distance:number;
  topSpeed:number;foil:string;start:string;links:number;pocketCarves:number;
  bigTurns:number;jumps:number;date:number}
export interface Records{leaderboard:RunRecord[];ghosts:Record<string,GhostData>}
export const DEFAULT_RECORDS:Records={leaderboard:[],ghosts:{}};
/* Ghost storage budget. Contexts multiply (dock/surf/checkpoints/
   areas x swell direction ~28) and a 10 min ghost serialises to
   ~250 KB, so unbounded ghosts blow the ~5 MB localStorage quota
   and then EVERY save (progress included) starts failing. Cap the
   total and prune the lowest-scoring ghosts first. */
export const MAX_GHOSTS=16;
export const MAX_GHOST_BYTES=1_200_000;
/** Serialised-size estimate (chars ~ bytes): a rounded sample is
 *  ~40 chars; 46 keeps the estimate safely above the real string. */
export function ghostBytes(g:GhostData):number{
  return 160+g.samples.length*46;
}
export function ghostsBytes(ghosts:Record<string,GhostData>):number{
  return Object.values(ghosts).reduce((s,g)=>s+ghostBytes(g),0);
}
/** Prune to the count + byte budget, lowest score (then oldest)
 *  first. `protect` (the ghost just recorded) is evicted last.
 *  Pure: returns a new record, input untouched. */
export function pruneGhosts(ghosts:Record<string,GhostData>,
    protect?:string,budget=MAX_GHOST_BYTES,maxCount=MAX_GHOSTS):
    Record<string,GhostData>{
  const out={...ghosts};
  const evictable=()=>Object.keys(out)
    .filter(k=>k!==protect)
    .sort((a,b)=>out[a].score-out[b].score||out[a].date-out[b].date);
  while(Object.keys(out).length>maxCount||ghostsBytes(out)>budget){
    const cand=evictable();
    if(cand.length){delete out[cand[0]];continue;}
    if(protect&&out[protect]&&ghostsBytes(out)>budget){
      delete out[protect]; /* single ghost over budget: cannot keep */
    }
    break;
  }
  return out;
}
export interface StorageLike{
  getItem(k:string):string|null;
  setItem(k:string,v:string):void;
  removeItem(k:string):void;
}
export function defaultStorage():StorageLike|null{
  try{return localStorage;}catch{return null;}
}
function surfaceSaveFailure(what:string){
  try{
    if(typeof window!=='undefined')
      window.dispatchEvent(new CustomEvent('foil:save-failed',
        {detail:{what}}));
  }catch{/* no window (tests) */}
}

function num(v:unknown,max=1e9):number{
  return typeof v==='number'&&Number.isFinite(v)&&v>0?Math.min(v,max):0;
}
function str(v:unknown,max=80):string{
  return typeof v==='string'?v.slice(0,max):'';
}
function parseSample(v:unknown):GhostSample|null{
  if(!Array.isArray(v)||v.length<8)return null;
  const out:number[]=[];
  for(let i=0;i<8;i++){
    if(typeof v[i]!=='number'||!Number.isFinite(v[i]))return null;
    out.push(v[i]);
  }
  return out as GhostSample;
}
export function parseGhost(v:unknown):GhostData|null{
  if(!v||typeof v!=='object')return null;
  const g=v as Record<string,unknown>;
  if(!Array.isArray(g.samples))return null;
  const samples:GhostSample[]=[];
  for(const s of g.samples.slice(0,MAX_GHOST_SAMPLES)){
    const p=parseSample(s); if(p)samples.push(p);
  }
  if(samples.length<10||num(g.score)<=0)return null;
  /* samples must run forward in time or interpolation breaks */
  for(let i=1;i<samples.length;i++)
    if(samples[i][0]<samples[i-1][0])return null;
  return {context:str(g.context,120),label:str(g.label),score:Math.floor(num(g.score)),
    foilTime:num(g.foilTime),distance:num(g.distance),date:num(g.date,1e13),samples};
}
export function parseRecord(v:unknown):RunRecord|null{
  if(!v||typeof v!=='object')return null;
  const r=v as Record<string,unknown>;
  if(num(r.score)<=0||!str(r.id,40))return null;
  return {id:str(r.id,40),score:Math.floor(num(r.score)),foilTime:num(r.foilTime),
    distance:num(r.distance),topSpeed:num(r.topSpeed),foil:str(r.foil,40),
    start:str(r.start),links:Math.floor(num(r.links)),
    pocketCarves:Math.floor(num(r.pocketCarves)),bigTurns:Math.floor(num(r.bigTurns)),
    jumps:Math.floor(num(r.jumps)),date:num(r.date,1e13)};
}
export function parseRecords(raw:string|null):Records{
  const out:Records={leaderboard:[],ghosts:{}};
  if(!raw)return out;
  try{
    const v=JSON.parse(raw);
    if(Array.isArray(v.leaderboard)){
      const seen=new Set<string>();
      for(const r of v.leaderboard){
        const p=parseRecord(r);
        if(p&&!seen.has(p.id)){seen.add(p.id);out.leaderboard.push(p);}
      }
      out.leaderboard.sort((a,b)=>b.score-a.score);
      out.leaderboard=out.leaderboard.slice(0,MAX_LEADERBOARD);
    }
    if(v.ghosts&&typeof v.ghosts==='object')
      for(const k of Object.keys(v.ghosts)){
        const g=parseGhost(v.ghosts[k]);
        if(g&&g.context===k)out.ghosts[k]=g;
      }
    /* legacy stores may already be over budget: shrink on load so
       the next save writes the pruned set */
    out.ghosts=pruneGhosts(out.ghosts);
  }catch{/* corrupt records: defaults */}
  return out;
}
/** Insert into the leaderboard. Returns 1-based rank, or 0 if the run
 *  didn't make the board. Same id never appears twice. Pure. */
export function insertRecord(board:RunRecord[],rec:RunRecord):{board:RunRecord[];rank:number}{
  const next=board.filter(r=>r.id!==rec.id);
  next.push(rec);
  next.sort((a,b)=>b.score-a.score||b.foilTime-a.foilTime);
  const trimmed=next.slice(0,MAX_LEADERBOARD);
  const idx=trimmed.findIndex(r=>r.id===rec.id);
  return {board:trimmed,rank:idx<0?0:idx+1};
}
/** Multi-tab merge: union of leaderboard entries, best ghost per
 *  context wins. Neither tab can erase the other's records. Pure. */
export function mergeRecords(a:Records,b:Records):Records{
  const byId=new Map<string,RunRecord>();
  for(const r of [...a.leaderboard,...b.leaderboard])
    if(!byId.has(r.id))byId.set(r.id,r);
  const board=[...byId.values()]
    .sort((x,y)=>y.score-x.score||y.foilTime-x.foilTime)
    .slice(0,MAX_LEADERBOARD);
  const ghosts:Record<string,GhostData>={...a.ghosts};
  for(const k of Object.keys(b.ghosts))
    if(!ghosts[k]||b.ghosts[k].score>ghosts[k].score)ghosts[k]=b.ghosts[k];
  return {leaderboard:board,ghosts:pruneGhosts(ghosts)};
}
export const records:Records=(()=>{
  try{return parseRecords(localStorage.getItem(RECORDS_KEY));}
  catch{return {leaderboard:[],ghosts:{}};}
})();
function assignRecords(src:Records){
  records.leaderboard=src.leaderboard; records.ghosts=src.ghosts;
}
/** Save, shrinking under quota pressure: merge, prune to budget,
 *  then evict lowest-scoring ghosts one at a time and retry, and
 *  finally save the leaderboard alone. Returns whether anything
 *  was persisted; failure is surfaced (menu warning), not silent. */
export function saveRecords(store:StorageLike|null=defaultStorage()):boolean{
  if(!store){surfaceSaveFailure('records');return false;}
  try{
    const raw=store.getItem(RECORDS_KEY);
    if(raw)assignRecords(mergeRecords(records,parseRecords(raw)));
  }catch{/* unreadable storage: still try the write below */}
  records.ghosts=pruneGhosts(records.ghosts);
  for(;;){
    try{
      store.setItem(RECORDS_KEY,JSON.stringify(records));
      return true;
    }catch{
      const keys=Object.keys(records.ghosts)
        .sort((a,b)=>records.ghosts[a].score-records.ghosts[b].score||
                     records.ghosts[a].date-records.ghosts[b].date);
      if(!keys.length){surfaceSaveFailure('records');return false;}
      delete records.ghosts[keys[0]]; /* evict lowest, retry smaller */
    }
  }
}
/** Free space for a higher-priority save (progress): drop every
 *  stored ghost, keep the leaderboard. In-memory ghosts go too, so
 *  the session never races a ghost storage no longer holds.
 *  Returns true when space was actually freed. */
export function evictStoredGhosts(
    store:StorageLike|null=defaultStorage()):boolean{
  if(!store)return false;
  let stored:Records;
  try{stored=parseRecords(store.getItem(RECORDS_KEY));}
  catch{return false;}
  if(!Object.keys(stored.ghosts).length&&
     !Object.keys(records.ghosts).length)return false;
  records.ghosts={};
  try{
    store.setItem(RECORDS_KEY,
      JSON.stringify({leaderboard:stored.leaderboard,ghosts:{}}));
    return true;
  }catch{
    try{store.removeItem(RECORDS_KEY);return true;}
    catch{return false;}
  }
}
export function syncRecordsFromStorage(raw:string|null):boolean{
  if(!raw)return false;
  assignRecords(mergeRecords(records,parseRecords(raw)));
  return true;
}
export function clearRecords(){
  records.leaderboard=[]; records.ghosts={};
  try{localStorage.removeItem(RECORDS_KEY);}catch{/* private mode */}
}
/** Context key for ghost matching: start identity + swell direction. */
export function ghostContext(startType:string,checkpoint:string|null,
    swellReversed:boolean):string{
  const start=startType==='checkpoint'?'checkpoint:'+(checkpoint||'none'):startType;
  return start+'|'+(swellReversed?'rev':'std');
}
export function ghostFor(context:string):GhostData|null{
  return records.ghosts[context]||null;
}
/* ---------- recording the current run ---------- */
export interface Recorder{context:string;label:string;samples:GhostSample[];
  lastT:number;finalized:boolean}
export let recorder:Recorder|null=null;
export function beginRecording(context:string,label:string){
  recorder={context,label,samples:[],lastT:-1,finalized:false};
}
const r2=(v:number)=>Math.round(v*100)/100;
const r3=(v:number)=>Math.round(v*1000)/1000;
export function recordSample(t:number,x:number,y:number,z:number,
    heading:number,roll:number,pitch:number,score:number){
  if(!recorder||recorder.finalized)return;
  if(recorder.samples.length>=MAX_GHOST_SAMPLES)return;
  if(t-recorder.lastT<GHOST_SAMPLE_DT-1e-6&&recorder.samples.length)return;
  recorder.lastT=t;
  recorder.samples.push([r2(t),r2(x),r2(y),r2(z),r3(heading),
    Math.round(roll),Math.round(pitch),Math.floor(score)]);
}
export interface FinishMeta{score:number;foilTime:number;distance:number;
  topSpeed:number;foil:string;links:number;pocketCarves:number;
  bigTurns:number;jumps:number}
export interface FinishResult{rank:number;newGhost:boolean;ghostScore:number;saved:boolean}
/** Finish the recorded run: leaderboard entry + ghost replacement if
 *  it beat the stored ghost for this start. Idempotent per run, and
 *  trivial/short runs (restart spam) record nothing. */
export function finishRecording(meta:FinishMeta):FinishResult|null{
  if(!recorder||recorder.finalized)return null;
  recorder.finalized=true;
  const score=Math.floor(meta.score);
  if(score<=0||meta.foilTime<3)return {rank:0,newGhost:false,ghostScore:0,saved:true};
  const rec:RunRecord={id:Date.now().toString(36)+'-'+Math.floor(Math.random()*1e6).toString(36),
    score,foilTime:meta.foilTime,distance:meta.distance,topSpeed:meta.topSpeed,
    foil:meta.foil,start:recorder.label,links:meta.links,
    pocketCarves:meta.pocketCarves,bigTurns:meta.bigTurns,jumps:meta.jumps,
    date:Date.now()};
  const ins=insertRecord(records.leaderboard,rec);
  records.leaderboard=ins.board;
  let newGhost=false;
  const existing=records.ghosts[recorder.context];
  if(recorder.samples.length>=50&&(!existing||score>existing.score)){
    records.ghosts[recorder.context]={context:recorder.context,label:recorder.label,
      score,foilTime:meta.foilTime,distance:meta.distance,date:Date.now(),
      samples:recorder.samples};
    newGhost=true;
  }
  records.ghosts=pruneGhosts(records.ghosts,recorder.context);
  if(newGhost&&!records.ghosts[recorder.context])newGhost=false;
  const saved=saveRecords();
  return {rank:ins.rank,newGhost,saved,
    ghostScore:records.ghosts[recorder.context]?.score||0};
}
/* ---------- ghost playback ---------- */
function wrapPi(a:number){while(a>Math.PI)a-=Math.PI*2;while(a<-Math.PI)a+=Math.PI*2;return a;}
export interface GhostPose{x:number;y:number;z:number;heading:number;
  roll:number;pitch:number;score:number;done:boolean}
/** Interpolated ghost pose at run-time t. Before the first sample the
 *  ghost waits at the start; after the last it is done (hidden).
 *  Heading interpolates the short way round. Pure. */
export function ghostPoseAt(g:GhostData,t:number):GhostPose{
  const s=g.samples;
  const first=s[0],last=s[s.length-1];
  if(t<=first[0])return {x:first[1],y:first[2],z:first[3],heading:first[4],
    roll:first[5],pitch:first[6],score:first[7],done:false};
  if(t>=last[0])return {x:last[1],y:last[2],z:last[3],heading:last[4],
    roll:last[5],pitch:last[6],score:last[7],done:true};
  let lo=0,hi=s.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(s[mid][0]<=t)lo=mid;else hi=mid;}
  const a=s[lo],b=s[hi],span=b[0]-a[0]||1,k=(t-a[0])/span;
  const mix=(i:number)=>a[i]+(b[i]-a[i])*k;
  return {x:mix(1),y:mix(2),z:mix(3),
    heading:a[4]+wrapPi(b[4]-a[4])*k,
    roll:mix(5),pitch:mix(6),score:mix(7),done:false};
}
