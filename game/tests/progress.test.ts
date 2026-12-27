import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROGRESS, discoverIsland, mergeProgress, progress,
  progressSaveFailed, saveProgress, setCheckpoint, type Progress,
} from '../src/progress';
import { RECORDS_KEY, records, type StorageLike } from '../src/records';

function prog(patch: Partial<Progress>): Progress {
  const base: Progress = JSON.parse(JSON.stringify(DEFAULT_PROGRESS));
  return { ...base, ...patch,
    upgrades: { ...base.upgrades, ...(patch.upgrades ?? {}) },
    stats: { ...base.stats, ...(patch.stats ?? {}) } };
}

describe('checkpoint discovery', () => {
  it('first discovery sets the checkpoint, later ones never hijack it', () => {
    /* progress singleton starts empty in the test env (no storage) */
    expect(progress.discovered).toEqual([]);
    expect(discoverIsland('tui-cay')).toBeGreaterThan(0);
    expect(progress.checkpoint).toBe('tui-cay');
    /* player explicitly chooses... the same dock, then discovers more:
       the chosen checkpoint (and hence checkpoint start) must stay */
    setCheckpoint('tui-cay');
    expect(discoverIsland('koru-isle')).toBeGreaterThan(0);
    expect(progress.checkpoint).toBe('tui-cay');
    expect(discoverIsland('mako-rock')).toBeGreaterThan(0);
    expect(progress.checkpoint).toBe('tui-cay');
    /* re-discovery pays nothing and changes nothing */
    expect(discoverIsland('tui-cay')).toBe(0);
    expect(progress.checkpoint).toBe('tui-cay');
    /* explicit menu choice still moves it */
    setCheckpoint('mako-rock');
    expect(progress.checkpoint).toBe('mako-rock');
  });
});

describe('multi-tab progress merge', () => {
  it('earnings from both tabs add instead of overwriting', () => {
    const base = prog({ points: 1000 });
    const local = prog({ points: 1100 });          /* this tab banked +100 */
    const incoming = prog({ points: 1250 });       /* other tab banked +250 */
    expect(mergeProgress(base, local, incoming).points).toBe(1350);
  });

  it('spending does not resurrect beside the upgrade it bought', () => {
    const base = prog({ points: 1000 });
    /* this tab changed nothing; other tab spent 150 on speed 1 */
    const local = prog({ points: 1000 });
    const incoming = prog({ points: 850, upgrades: { speed: 1, glide: 0, turn: 0, stamina: 0, motor: 0, parawing: 0 } });
    const merged = mergeProgress(base, local, incoming);
    expect(merged.points).toBe(850);
    expect(merged.upgrades.speed).toBe(1);
  });

  it('both tabs buying applies both purchases and both costs', () => {
    const base = prog({ points: 1000 });
    const local = prog({ points: 850, upgrades: { speed: 1, glide: 0, turn: 0, stamina: 0, motor: 0, parawing: 0 } });
    const incoming = prog({ points: 850, upgrades: { speed: 1, glide: 0, turn: 0, stamina: 0, motor: 0, parawing: 0 } });
    const merged = mergeProgress(base, local, incoming);
    expect(merged.points).toBe(700);
    expect(merged.upgrades.speed).toBe(2);
  });

  it('discoveries union, stats add by delta, bests take max', () => {
    const base = prog({ discovered: ['tui-cay'], areas: [],
      stats: { ...DEFAULT_PROGRESS.stats, runs: 2, links: 3, topSpeed: 9, bestScore: 300 } });
    const local = prog({ discovered: ['tui-cay', 'koru-isle'], areas: ['lake'],
      stats: { ...DEFAULT_PROGRESS.stats, runs: 3, links: 5, topSpeed: 11, bestScore: 300 } });
    const incoming = prog({ discovered: ['tui-cay', 'mako-rock'], areas: ['harbour'],
      stats: { ...DEFAULT_PROGRESS.stats, runs: 4, links: 4, topSpeed: 10, bestScore: 450 } });
    const merged = mergeProgress(base, local, incoming);
    expect(merged.discovered.sort()).toEqual(['koru-isle', 'mako-rock', 'tui-cay']);
    expect(merged.areas.sort()).toEqual(['harbour', 'lake']);
    expect(merged.stats.runs).toBe(5);   /* 4 + (3-2) */
    expect(merged.stats.links).toBe(6);  /* 4 + (5-3) */
    expect(merged.stats.topSpeed).toBe(11);
    expect(merged.stats.bestScore).toBe(450);
  });

  it('checkpoint follows whichever tab actually changed it', () => {
    const base = prog({ discovered: ['tui-cay', 'koru-isle'], checkpoint: 'tui-cay' });
    const unchanged = prog({ discovered: ['tui-cay', 'koru-isle'], checkpoint: 'tui-cay' });
    const otherMoved = prog({ discovered: ['tui-cay', 'koru-isle'], checkpoint: 'koru-isle' });
    expect(mergeProgress(base, unchanged, otherMoved).checkpoint).toBe('koru-isle');
    const localMoved = prog({ discovered: ['tui-cay', 'koru-isle'], checkpoint: 'koru-isle' });
    expect(mergeProgress(base, localMoved, unchanged).checkpoint).toBe('koru-isle');
    /* checkpoint pointing at land neither tab discovered is dropped */
    const bogus = prog({ discovered: [], checkpoint: 'whaleback' });
    expect(mergeProgress(base, unchanged, bogus).checkpoint).toBeNull();
  });

  it('no other-tab write merges to exactly local state', () => {
    const base = prog({ points: 500, discovered: ['tui-cay'], checkpoint: 'tui-cay' });
    const local = prog({ points: 640, discovered: ['tui-cay', 'koru-isle'],
      checkpoint: 'tui-cay', upgrades: { speed: 0, glide: 1, turn: 0, stamina: 0, motor: 0, parawing: 0 } });
    const merged = mergeProgress(base, local, base);
    expect(merged.points).toBe(640);
    expect(merged.upgrades.glide).toBe(1);
    expect(merged.discovered).toContain('koru-isle');
    expect(merged.checkpoint).toBe('tui-cay');
  });
});

describe('progress save under quota pressure', () => {
  function fakeStore(limit:number){
    const map=new Map<string,string>();
    const store:StorageLike={
      getItem:(k)=>map.get(k)??null,
      setItem:(k,v)=>{
        let total=v.length;
        for(const [kk,vv] of map)if(kk!==k)total+=vv.length;
        if(total>limit)throw new Error('quota');
        map.set(k,v);
      },
      removeItem:(k)=>{map.delete(k);},
    };
    return {map,store};
  }
  it('evicts stored ghosts and retries instead of losing progress', () => {
    const {map,store}=fakeStore(6000);
    const ghost={context:'dock|std',label:'Dock',score:100,foilTime:60,
      distance:800,date:1,
      samples:Array.from({length:300},(_,i)=>[i*0.1,i,1,-i,3.1,10,2,i])};
    map.set(RECORDS_KEY,JSON.stringify(
      {leaderboard:[],ghosts:{'dock|std':ghost}}));
    records.ghosts={'dock|std':ghost as never};
    expect(saveProgress(store)).toBe(true);
    expect(progressSaveFailed()).toBe(false);
    const savedRecords=JSON.parse(map.get(RECORDS_KEY) as string);
    expect(savedRecords.ghosts).toEqual({}); /* ghosts evicted */
    expect(records.ghosts).toEqual({});
    expect(map.has('foil-game:progress-v1')).toBe(true);
  });
  it('surfaces failure when storage cannot fit progress at all', () => {
    const {store}=fakeStore(10);
    expect(saveProgress(store)).toBe(false);
    expect(progressSaveFailed()).toBe(true);
    const roomy=fakeStore(1_000_000);
    expect(saveProgress(roomy.store)).toBe(true);
    expect(progressSaveFailed()).toBe(false); /* recovers + clears */
  });
});

describe('pump stamina upgrade', () => {
  it('bigger tank, cheaper pumps, faster regen, weaker drive tradeoff', async () => {
    const { effectiveFoil, parseProgress, UPGRADE_INFO } =
      await import('../src/progress');
    const { FOILS } = await import('../src/config');
    const base = FOILS[1];
    const up = { ...DEFAULT_PROGRESS.upgrades, stamina: 5 };
    const f = effectiveFoil(base, up);
    /* difficulty pass trims: +10/level, 0.94 cost, 1.05 regen */
    expect(f.staminaMax).toBe(150);
    expect(f.pumpCost).toBeLessThan(base.pumpCost * 0.75);
    expect(f.staminaRegen).toBeGreaterThan(1.25);
    expect(f.pumpThrust).toBeLessThan(base.pumpThrust);
    expect(UPGRADE_INFO.stamina.tradeoff).toMatch(/less/);
    // old saves without the track parse at level 0
    const old = parseProgress(JSON.stringify(
      { points: 10, upgrades: { speed: 2 } }));
    expect(old.upgrades.stamina).toBe(0);
    expect(old.upgrades.speed).toBe(2);
  });
});
