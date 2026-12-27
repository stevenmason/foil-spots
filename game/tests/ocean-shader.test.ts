import { describe, expect, it } from 'vitest';
import src from '../src/render/ocean.ts?raw';

/* The ocean vertex shader cannot be imported in Node (scene.ts touches
   the DOM), so guard its gradient maths at source level: these exact
   terms were the review bugs, and a silent revert would tilt normals
   wrong with no CPU-side test failing. Gameplay QA renders the result. */

describe('ocean shader gradient terms', () => {
  it('shoal/fall gradients carry reefLocal and its x derivative', () => {
    expect(src).toContain('dShoalDz=reefLocal*6.0*tShoal');
    expect(src).toContain('dFallDz=reefLocal*6.0*tFall');
    expect(src).toContain('dReefLocalDx=reefLocal*');
    expect(src).toContain('dShoalDx=sShoal*dReefLocalDx');
    expect(src).toContain('dFallDx=sFall*dReefLocalDx');
  });

  it('envSin/shoalSin carry mScale (and shoalFactor)', () => {
    expect(src).toContain('envSin+=ew*a*s*shoalFactor*mScale');
    expect(src).toContain('shoalSin+=a*es*sw*s*mScale');
  });

  it('area-weight gradient feeds the normal (mSin per mask type)', () => {
    expect(src).toContain('vec2 zoneGrad');
    expect(src).toContain('mSin0*dAreaAmp.x+mSin1*dStormW.x+mSin2*dHarbourW.x');
    expect(src).toContain('mSin0*dAreaAmp.y+mSin1*dStormW.y+mSin2*dHarbourW.y');
  });

  it('sunset whitewater is not scaled by the home-reef peak', () => {
    expect(src).toContain('areaW.y*0.22)');
    expect(src).not.toContain('areaW.y*0.22*peak');
  });
});

describe('ocean shader swell reversal terms', () => {
  it('phase offsets and reef sign reach the vertex shader', () => {
    expect(src).toContain('uniform float uPhase[6];');
    expect(src).toContain('float ph=k*dot(d,p.xz)-om*uTime+uPhase[i];');
    expect(src).toContain('float reefU=uBreakC.w*p.z;');
    expect(src).toContain('dShoalDz=reefLocal*6.0*tShoal*(1.0-tShoal)*(-uBreakC.w/');
    expect(src).toContain('dFallDz=reefLocal*6.0*tFall*(1.0-tFall)*(-uBreakC.w/');
    expect(src).toContain('export function syncOceanSwell()');
  });
});
