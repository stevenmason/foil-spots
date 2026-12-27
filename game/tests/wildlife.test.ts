import { describe, expect, it } from 'vitest';
import { createWildlife, sharkFinPos, spawnShark, updateWildlife,
  type WildlifeCtx } from '../src/wildlife';

const ctx=(over:Partial<WildlifeCtx>={}):WildlifeCtx=>({
  x:0,z:-600,heading:Math.PI,speed:8,riding:true,distHome:600,
  lake:0,powered:false,...over});
const rng=()=>0.5;

describe('wildlife', () => {
  it('fish jump offshore only, then clear', () => {
    const w=createWildlife(); w.fishTimer=0;
    expect(updateWildlife(w,0.1,ctx({distHome:100}),rng)).toEqual([]);
    expect(w.fish).toHaveLength(0);
    expect(updateWildlife(w,4.1,ctx(),rng)).toContain('fishJump');
    expect(w.fish.length).toBeGreaterThanOrEqual(3);
    updateWildlife(w,2,ctx(),rng);
    expect(w.fish).toHaveLength(0);
    // lake: no sea fish
    const w2=createWildlife(); w2.fishTimer=0;
    expect(updateWildlife(w2,0.1,ctx({lake:0.9}),rng)).toEqual([]);
  });
  it('shark timer only burns far out to sea', () => {
    const w=createWildlife(); const t0=w.sharkTimer;
    updateWildlife(w,10,ctx({distHome:300}),rng);
    expect(w.sharkTimer).toBe(t0);
    updateWildlife(w,10,ctx(),rng);
    expect(w.sharkTimer).toBeCloseTo(t0-10);
    expect(w.shark).toBeNull();
  });
  it('shark circles, near-miss pays once, then leaves', () => {
    const w=createWildlife(); const c=ctx();
    spawnShark(w,c,rng);
    const fin=sharkFinPos(w.shark!);
    expect(Math.hypot(fin.x-c.x,fin.z-c.z)).toBeCloseTo(w.shark!.radius,0);
    // ride to 8 m from the fin at speed: bonus once only
    const near=ctx({x:fin.x+8,z:fin.z});
    expect(updateWildlife(w,0.016,near,rng)).toContain('sharkNearMiss');
    expect(updateWildlife(w,0.016,near,rng)).not.toContain('sharkNearMiss');
    // powered pass earns nothing on a fresh shark
    const w2=createWildlife(); spawnShark(w2,c,rng);
    const fin2=sharkFinPos(w2.shark!);
    expect(updateWildlife(w2,0.016,
      ctx({x:fin2.x+8,z:fin2.z,powered:true}),rng))
      .not.toContain('sharkNearMiss');
    // encounter ends and re-arms rarely
    w.shark!.t=w.shark!.duration;
    expect(updateWildlife(w,0.1,c,rng)).toContain('sharkEnd');
    expect(w.shark).toBeNull();
    expect(w.sharkTimer).toBeGreaterThan(200);
  });
  it('wildlife clears when not riding', () => {
    const w=createWildlife(); spawnShark(w,ctx(),rng);
    updateWildlife(w,0.1,ctx({riding:false}),rng);
    expect(w.shark).toBeNull();
  });
});
