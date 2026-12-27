import { describe, expect, it } from 'vitest';
import src from '../src/render/ocean.ts?raw';

/* The ocean vertex shader cannot be imported in Node (scene.ts touches
   the DOM), so guard its gradient maths at source level: these exact
   terms were the review bugs, and a silent revert would tilt normals
   wrong with no CPU-side test failing. Gameplay QA renders the result. */

describe('ocean shader gradient terms', () => {
  it('shoal/fall gradients carry reefLocal and its x derivative', () => {
    expect(src).toContain('dShoalDz=sShoal*dReefLocalDz+reefLocal*6.0*tShoal');
    expect(src).toContain('dFallDz=sFall*dReefLocalDz+reefLocal*6.0*tFall');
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
    expect(src).toContain('areaW.y*0.24+paradiseW*0.12)'); /* difficulty-pass whitewater, CPU-identical */
    expect(src).not.toContain('areaW.y*0.24*peak');
  });
});

describe('ocean shader swell reversal terms', () => {
  it('phase offsets and reef sign reach the vertex shader', () => {
    expect(src).toContain('uniform float uPhase[7];');
    expect(src).toContain('float ph=k*dot(d,p.xz)-om*uTime+uPhase[i];');
    expect(src).toContain('float reefU=uBreakC.w*p.z;');
    expect(src).toContain('dShoalDz=sShoal*dReefLocalDz+reefLocal*6.0*tShoal*(1.0-tShoal)*(-uBreakC.w/');
    expect(src).toContain('dFallDz=sFall*dReefLocalDz+reefLocal*6.0*tFall*(1.0-tFall)*(-uBreakC.w/');
    expect(src).toContain('export function syncOceanSwell()');
  });
});

describe('ocean shader paradise terms', () => {
  it('paradise weight, mask 3 and shore reach the shader', () => {
    expect(src).toContain('uniform vec4 uAreas[5];');
    expect(src).toContain('float paradiseW=s01((uAreas[4].z-pd)/(uAreas[4].z*0.45));');
    expect(src).toContain('uMask[i]<2.5?areaW.z:paradiseW');
    expect(src).toContain('mSin3*dParadiseW.x');
    expect(src).toContain('vec2(-1450.0,1750.0)');
    expect(src).toContain('vParadise*0.55');
  });
});

describe('ocean swell sync + lagoon locality', () => {
  it('syncOceanSwell pushes envelope phases, not just directions', () => {
    expect(src).toContain('oceanUniforms.uSet2.value.w=SET.phase');
    expect(src).toContain('oceanUniforms.uBomb.value.w=BOMB.phase');
  });
  it('reef locality is 2D in the shader, gradient included', () => {
    expect(src).toContain('reefAz=max(abs(p.z)-230.0,0.0)');
    expect(src).toContain('dReefLocalDz=reefLocal*');
    expect(src).toContain('max(abs(p.y)-230.0,0.0)'); /* seabed local */
  });
});
