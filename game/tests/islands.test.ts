import { describe, expect, it } from 'vitest';
import {
  ISLANDS, discoveryRadius, dockPoint, islandById, islandTerrain,
  isDiscoveredAt, maxUpgradeTier, nearestUndiscovered, remainingIsland,
  shouldAutoReverseSwell, swellFlipUnlocked,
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
    expect(d('foil-paradise')).toBeGreaterThan(d('storm-island'));
    expect(islandById('foil-paradise')!.paradise).toBe(true);
    expect(islandById('foil-paradise')!.reward).toBe(3000);
    expect(ISLANDS).toHaveLength(7);
    /* no island sits in the home reef/lagoon play area */
    for (const isl of ISLANDS) expect(Math.hypot(isl.x, isl.z)).toBeGreaterThan(400);
  });

  it('layout follows the swell: five down-swell left/right, storm+paradise up-swell', () => {
    /* default swell travels toward -Z: down-swell islands have z<0,
       scattered both sides so cutting left or right both work */
    const down = ISLANDS.filter(i => !i.storm && !i.paradise);
    expect(down).toHaveLength(5);
    for (const isl of down) expect(isl.z).toBeLessThan(0);
    expect(down.some(i => i.x < -300)).toBe(true);  /* left cuts */
    expect(down.some(i => i.x > 300)).toBe(true);   /* right cuts */
    /* storm + paradise far up-swell (+Z), opposite sides so the
       reversed swell offers a long cut either way */
    const storm = islandById('storm-island')!;
    const paradise = islandById('foil-paradise')!;
    expect(storm.z).toBeGreaterThan(1200);
    expect(Math.abs(storm.x)).toBeGreaterThan(600);
    expect(paradise.z).toBeGreaterThan(1400);
    expect(paradise.x).toBeLessThan(-1000);
    expect(Math.sign(paradise.x)).not.toBe(Math.sign(storm.x));
    /* islands do not overlap each other */
    for (let i = 0; i < ISLANDS.length; i++)
      for (let j = i + 1; j < ISLANDS.length; j++) {
        const d = Math.hypot(ISLANDS[i].x - ISLANDS[j].x, ISLANDS[i].z - ISLANDS[j].z);
        expect(d).toBeGreaterThan(ISLANDS[i].r + ISLANDS[j].r + 150);
      }
  });

  it('swell flip unlocks at second-to-last island; auto-reverse only helps', () => {
    expect(swellFlipUnlocked(5)).toBe(false);
    expect(swellFlipUnlocked(6)).toBe(true);
    expect(swellFlipUnlocked(7)).toBe(true);
    /* normal route: five down-swell + Storm -> Paradise remains */
    const sixNormal = ['tui-cay', 'koru-isle', 'mako-rock', 'paua-bay',
      'whaleback', 'storm-island'];
    expect(remainingIsland(sixNormal)!.id).toBe('foil-paradise');
    expect(shouldAutoReverseSwell(sixNormal)).toBe(true);
    /* Paradise found before Storm: reversal still helps Storm */
    const paradiseEarly = ['tui-cay', 'koru-isle', 'mako-rock', 'paua-bay',
      'whaleback', 'foil-paradise'];
    expect(remainingIsland(paradiseEarly)!.id).toBe('storm-island');
    expect(shouldAutoReverseSwell(paradiseEarly)).toBe(true);
    /* both far islands ground out early: final is down-swell, no flip */
    const farEarly = ['storm-island', 'foil-paradise', 'tui-cay',
      'koru-isle', 'mako-rock', 'paua-bay'];
    expect(remainingIsland(farEarly)!.id).toBe('whaleback');
    expect(shouldAutoReverseSwell(farEarly)).toBe(false);
    expect(shouldAutoReverseSwell(sixNormal.slice(0, 5))).toBe(false);
    expect(remainingIsland(ISLANDS.map(i => i.id))).toBeNull();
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
      checkpoint: 'tui-cay', swellReversed: true,
    }));
    expect(p.discovered).toEqual(['tui-cay']);
    expect(p.checkpoint).toBe('tui-cay');
    expect(p.swellReversed).toBe(true);
    expect(parseProgress('{}').swellReversed).toBe(false);
    expect(parseProgress(JSON.stringify({ swellReversed: 'yes' })).swellReversed).toBe(false);
    const q = parseProgress(JSON.stringify({ discovered: [], checkpoint: 'tui-cay' }));
    expect(q.checkpoint).toBeNull(); /* checkpoint must be discovered */
    expect(parseProgress('junk').discovered).toEqual([]);
  });
});
