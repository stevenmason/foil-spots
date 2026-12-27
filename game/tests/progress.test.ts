import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROGRESS, discoverIsland, mergeProgress, progress, setCheckpoint,
  type Progress,
} from '../src/progress';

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
    const incoming = prog({ points: 850, upgrades: { speed: 1, glide: 0, turn: 0, motor: 0, parawing: 0 } });
    const merged = mergeProgress(base, local, incoming);
    expect(merged.points).toBe(850);
    expect(merged.upgrades.speed).toBe(1);
  });

  it('both tabs buying applies both purchases and both costs', () => {
    const base = prog({ points: 1000 });
    const local = prog({ points: 850, upgrades: { speed: 1, glide: 0, turn: 0, motor: 0, parawing: 0 } });
    const incoming = prog({ points: 850, upgrades: { speed: 1, glide: 0, turn: 0, motor: 0, parawing: 0 } });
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
      checkpoint: 'tui-cay', upgrades: { speed: 0, glide: 1, turn: 0, motor: 0, parawing: 0 } });
    const merged = mergeProgress(base, local, base);
    expect(merged.points).toBe(640);
    expect(merged.upgrades.glide).toBe(1);
    expect(merged.discovered).toContain('koru-isle');
    expect(merged.checkpoint).toBe('tui-cay');
  });
});
