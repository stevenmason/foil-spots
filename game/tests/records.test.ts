import { describe, expect, it } from 'vitest';
import {
  MAX_LEADERBOARD, ghostContext, ghostPoseAt, insertRecord, mergeRecords,
  parseRecords, type GhostData, type RunRecord,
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
