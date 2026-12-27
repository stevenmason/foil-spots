import { describe, expect, it } from 'vitest';
import {
  ISLANDS, discoveryRadius, dockPoint, islandById, islandTerrain,
  isDiscoveredAt, maxUpgradeTier, nearestUndiscovered,
} from '../src/islands';
import { parseProgress } from '../src/progress';

describe('islands', () => {
  it('rings widen and storm island is the far landmark', () => {
    const d = (id: string) => {
      const i = islandById(id)!;
      return Math.hypot(i.x, i.z);
    };
    expect(d('tui-cay')).toBeGreaterThan(450);
    expect(d('tui-cay')).toBeLessThan(700);
    expect(d('mako-rock')).toBeGreaterThan(d('tui-cay') + 400);
    expect(d('whaleback')).toBeGreaterThan(d('mako-rock') + 300);
    expect(d('storm-island')).toBeGreaterThan(1800);
    expect(islandById('storm-island')!.storm).toBe(true);
    expect(ISLANDS).toHaveLength(6);
    /* no island sits in the home reef/lagoon play area */
    for (const isl of ISLANDS) expect(Math.hypot(isl.x, isl.z)).toBeGreaterThan(400);
  });

  it('discovery triggers on approach, not at home', () => {
    const tui = islandById('tui-cay')!;
    expect(isDiscoveredAt(tui, 0, 0)).toBe(false);
    expect(isDiscoveredAt(tui, tui.x, tui.z)).toBe(true);
    expect(isDiscoveredAt(tui, tui.x + discoveryRadius(tui) - 1, tui.z)).toBe(true);
    expect(isDiscoveredAt(tui, tui.x + discoveryRadius(tui) + 40, tui.z)).toBe(false);
  });

  it('terrain rises above water at centre and is sea at the dock', () => {
    for (const isl of ISLANDS) {
      expect(islandTerrain(isl, isl.x, isl.z)).toBeGreaterThan(2);
      const dp = dockPoint(isl);
      expect(islandTerrain(isl, dp.x, dp.z)).toBeLessThan(0.4);
      /* dock is on the home-facing side */
      expect(Math.hypot(dp.x, dp.z)).toBeLessThan(Math.hypot(isl.x, isl.z));
    }
  });

  it('compass points at nearest undiscovered and skips known land', () => {
    const first = nearestUndiscovered([], 0, 60)!;
    expect(first.island.ring).toBe(1);
    const after = nearestUndiscovered([first.island.id], 0, 60)!;
    expect(after.island.id).not.toBe(first.island.id);
    expect(nearestUndiscovered(ISLANDS.map(i => i.id), 0, 0)).toBeNull();
  });

  it('discoveries unlock upgrade tiers 3, 4, 5', () => {
    expect(maxUpgradeTier(0)).toBe(2);
    expect(maxUpgradeTier(1)).toBe(3);
    expect(maxUpgradeTier(2)).toBe(4);
    expect(maxUpgradeTier(3)).toBe(5);
    expect(maxUpgradeTier(6)).toBe(5);
  });

  it('progress parses discoveries/checkpoint and rejects junk', () => {
    const p = parseProgress(JSON.stringify({
      points: 100, discovered: ['tui-cay', 'tui-cay', 'atlantis', 7],
      checkpoint: 'tui-cay',
    }));
    expect(p.discovered).toEqual(['tui-cay']);
    expect(p.checkpoint).toBe('tui-cay');
    const q = parseProgress(JSON.stringify({ discovered: [], checkpoint: 'tui-cay' }));
    expect(q.checkpoint).toBeNull(); /* checkpoint must be discovered */
    expect(parseProgress('junk').discovered).toEqual([]);
  });
});
