import { describe, expect, it } from 'vitest';
import {
  MAX_GHOSTS, MAX_GHOST_BYTES, MAX_LEADERBOARD, ghostBytes, ghostContext,
  ghostPoseAt, ghostsBytes, insertRecord, mergeRecords, parseRecords,
  pruneGhosts, saveRecords, records, type GhostData, type RunRecord,
  type StorageLike,
} from '../src/records';

function rec(id:string,score:number,foilTime=60):RunRecord{
  return {id,score,foilTime,distance:800,topSpeed:9,foil:'Mid',start:'Dock start',
    links:1,pocketCarves:2,bigTurns:1,jumps:0,date:1700000000000};
}
function ghost(context:string,score:number):GhostData{
  return {context,label:'Dock start',score,foilTime:60,distance:800,date:1,
    samples:Array.from({length:20},(_,i)=>[i*0.5,i*4,1,-i*3,3.1,10,2,i*10] as never)};
}

describe('leaderboard',()=>{
  it('sorts by score, caps at 10, reports rank',()=>{
    let board:RunRecord[]=[];
    for(let i=0;i<12;i++)board=insertRecord(board,rec('r'+i,i*100)).board;
    expect(board).toHaveLength(MAX_LEADERBOARD);
    expect(board[0].score).toBe(1100);
    expect(insertRecord(board,rec('new',550)).rank).toBe(7);
    expect(insertRecord(board,rec('low',1)).rank).toBe(0);
  });
  it('never duplicates an id',()=>{
    const once=insertRecord([],rec('a',100)).board;
    const twice=insertRecord(once,rec('a',100)).board;
    expect(twice).toHaveLength(1);
  });
});

describe('parseRecords',()=>{
  it('survives corrupt storage',()=>{
    expect(parseRecords(null).leaderboard).toEqual([]);
    expect(parseRecords('{nope').ghosts).toEqual({});
    expect(parseRecords('{"leaderboard":[{"id":"x","score":-5}]}').leaderboard).toEqual([]);
  });
  it('round-trips leaderboard and ghosts, drops mismatched ghost keys',()=>{
    const data={leaderboard:[rec('a',500)],
      ghosts:{'dock|std':ghost('dock|std',500),'surf|std':ghost('dock|std',900)}};
    const parsed=parseRecords(JSON.stringify(data));
    expect(parsed.leaderboard[0].score).toBe(500);
    expect(Object.keys(parsed.ghosts)).toEqual(['dock|std']);
  });
  it('rejects ghosts with backwards time',()=>{
    const g=ghost('dock|std',500);
    g.samples[5]=[0.1,0,1,0,0,0,0,0] as never;
    const parsed=parseRecords(JSON.stringify({ghosts:{'dock|std':g}}));
    expect(parsed.ghosts).toEqual({});
  });
});

describe('mergeRecords',()=>{
  it('unions boards and keeps the best ghost per context',()=>{
    const a={leaderboard:[rec('a',500)],ghosts:{'dock|std':ghost('dock|std',500)}};
    const b={leaderboard:[rec('b',700)],ghosts:{'dock|std':ghost('dock|std',300),
      'surf|std':ghost('surf|std',300)}};
    const m=mergeRecords(a,b);
    expect(m.leaderboard.map(r=>r.id)).toEqual(['b','a']);
    expect(m.ghosts['dock|std'].score).toBe(500);
    expect(m.ghosts['surf|std'].score).toBe(300);
  });
});

describe('ghost playback',()=>{
  it('interpolates pose and score, done after the last sample',()=>{
    const g=ghost('dock|std',190);
    const mid=ghostPoseAt(g,2.25);
    expect(mid.x).toBeCloseTo(18);
    expect(mid.score).toBeCloseTo(45);
    expect(mid.done).toBe(false);
    expect(ghostPoseAt(g,99).done).toBe(true);
    expect(ghostPoseAt(g,-1).x).toBe(0);
  });
  it('heading interpolates the short way across ±π',()=>{
    const g=ghost('dock|std',100);
    g.samples=g.samples.map((s,i)=>[i*0.5,0,1,0,i<10?3.1:-3.1,0,0,0] as never);
    const pose=ghostPoseAt(g,4.75);
    expect(Math.abs(pose.heading)).toBeGreaterThan(3.0);
  });
  it('context separates starts, checkpoints and swell direction',()=>{
    expect(ghostContext('dock',null,false)).not.toBe(ghostContext('surf',null,false));
    expect(ghostContext('checkpoint','tui-cay',false))
      .not.toBe(ghostContext('checkpoint','koru-isle',false));
    expect(ghostContext('dock',null,true)).not.toBe(ghostContext('dock',null,false));
  });
});

describe('ghost storage budget', () => {
  function bigGhost(context:string,score:number,samples=4000,date=1):GhostData{
    return {context,label:context,score,foilTime:400,distance:3000,date,
      samples:Array.from({length:samples},(_,i)=>[i*0.1,i,1,-i,3.1,10,2,i] as never)};
  }
  it('prunes lowest scores to the byte + count budget, protects the new ghost',()=>{
    const ghosts:Record<string,GhostData>={};
    for(let i=0;i<20;i++)ghosts['c'+i]=bigGhost('c'+i,(i+1)*100,4000,i);
    expect(ghostsBytes(ghosts)).toBeGreaterThan(MAX_GHOST_BYTES);
    const pruned=pruneGhosts(ghosts,'c0'); /* lowest score, but just recorded */
    expect(Object.keys(pruned).length).toBeLessThanOrEqual(MAX_GHOSTS);
    expect(ghostsBytes(pruned)).toBeLessThanOrEqual(MAX_GHOST_BYTES);
    expect(pruned['c0']).toBeDefined();        /* protected */
    expect(pruned['c19']).toBeDefined();       /* best kept */
    expect(pruned['c1']).toBeUndefined();      /* next-lowest evicted */
    expect(ghostBytes(bigGhost('x',1,6000))).toBeLessThan(300_000);
  });
  it('parse + merge shrink legacy over-budget stores',()=>{
    const ghosts:Record<string,GhostData>={};
    for(let i=0;i<20;i++)ghosts['c'+i]=bigGhost('c'+i,(i+1)*100,4000,i);
    const parsed=parseRecords(JSON.stringify({leaderboard:[],ghosts}));
    expect(ghostsBytes(parsed.ghosts)).toBeLessThanOrEqual(MAX_GHOST_BYTES);
    const merged=mergeRecords(parsed,{leaderboard:[],ghosts});
    expect(ghostsBytes(merged.ghosts)).toBeLessThanOrEqual(MAX_GHOST_BYTES);
  });
  it('saveRecords evicts ghosts under quota and keeps the leaderboard',()=>{
    records.leaderboard=[rec('keep',900)];
    records.ghosts={'dock|std':bigGhost('dock|std',100),
      'surf|std':bigGhost('surf|std',500)};
    let stored='';
    const quota:StorageLike={
      getItem:()=>null,
      setItem:(_k,v)=>{ if(v.length>4000)throw new Error('quota'); stored=v; },
      removeItem:()=>{stored='';},
    };
    expect(saveRecords(quota)).toBe(true);
    const saved=JSON.parse(stored);
    expect(saved.leaderboard).toHaveLength(1);
    expect(Object.keys(saved.ghosts)).toHaveLength(0); /* both evicted to fit */
    records.leaderboard=[]; records.ghosts={};
  });
  it('saveRecords reports failure when even the leaderboard cannot fit',()=>{
    records.leaderboard=[rec('keep',900)]; records.ghosts={};
    const dead:StorageLike={getItem:()=>null,
      setItem:()=>{throw new Error('quota');},removeItem:()=>{}};
    expect(saveRecords(dead)).toBe(false);
    records.leaderboard=[];
  });
});
