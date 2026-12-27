import { describe, expect, it } from 'vitest';
import { MUSIC_CHORDS, PAUSED_MUSIC_LEVEL, chordForBar, musicGainFor,
  musicLevelFor } from '../src/audio';
import { tutorialStep } from '../src/tutorial';

describe('generative music', () => {
  it('cycles the four-chord progression, wrapping both ways', () => {
    expect(chordForBar(0)).toBe(MUSIC_CHORDS[0]);
    expect(chordForBar(4)).toBe(MUSIC_CHORDS[0]);
    expect(chordForBar(-1)).toBe(MUSIC_CHORDS[3]);
    for (const chord of MUSIC_CHORDS) {
      expect(chord).toHaveLength(4);
      expect(chord.every(f => f > 60 && f < 500)).toBe(true);
    }
  });
  it('ducks in menus/storm, lifts with pace and face', () => {
    expect(musicLevelFor('menu', 0, 0, 0)).toBeLessThan(musicLevelFor('riding', 8, 1, 0));
    expect(musicLevelFor('riding', 8, 1, 1)).toBeLessThan(musicLevelFor('riding', 8, 1, 0));
    expect(musicLevelFor('crashed', 0, 0, 0)).toBeLessThan(0.5);
  });
  it('default gain staging is audible but under the waves', () => {
    /* analyser-measured pad RMS before the music bus is ~0.098, so
       bus gain 0.19 riding = ~0.019 RMS; the old 0.16 factor gave
       0.077 bus / 0.006 RMS and was inaudible on a phone */
    const riding = musicGainFor(0.65, musicLevelFor('riding', 8, 0, 0));
    expect(riding).toBeGreaterThan(0.17);
    expect(riding).toBeLessThan(0.3);
    expect(musicGainFor(0.65, musicLevelFor('menu', 0, 0, 0))).toBeGreaterThan(0.15);
    /* pause is quiet, not silent: slider feedback while adjusting */
    expect(PAUSED_MUSIC_LEVEL).toBeGreaterThan(0.2);
    expect(musicGainFor(0.65, PAUSED_MUSIC_LEVEL)).toBeGreaterThan(0.08);
    /* slider extremes still mean something */
    expect(musicGainFor(0, 1)).toBe(0);
    expect(musicGainFor(1, 1)).toBeLessThan(0.45);
  });
});

describe('guided first ride', () => {
  const base = { pumpCount: 0, hasCarved: false, onWave: 0, runTime: 0,
    startType: 'dock', controlMode: 'joystick', stallLevel: 0 };
  it('walks pump -> carve -> face -> link -> done', () => {
    expect(tutorialStep(base).index).toBe(1);
    expect(tutorialStep({ ...base, pumpCount: 3 }).index).toBe(2);
    expect(tutorialStep({ ...base, pumpCount: 3, hasCarved: true, runTime: 8 }).index).toBe(3);
    expect(tutorialStep({ ...base, pumpCount: 3, hasCarved: true, onWave: 1, runTime: 12 }).index).toBe(4);
    expect(tutorialStep({ ...base, pumpCount: 3, hasCarved: true, onWave: 1, runTime: 25 }).done).toBe(true);
  });
  it('surf start skips the pump step; buttons wording differs', () => {
    expect(tutorialStep({ ...base, startType: 'surf' }).text).toMatch(/stick/);
    expect(tutorialStep({ ...base, startType: 'surf', controlMode: 'buttons' }).text).toMatch(/◀/);
    /* numbering stays contiguous: 1/3, 2/3, 3/3 — no phantom step 2 */
    const surf = { ...base, startType: 'surf' };
    expect(tutorialStep(surf)).toMatchObject({ index: 1, total: 3 });
    expect(tutorialStep({ ...surf, hasCarved: true, runTime: 8 }))
      .toMatchObject({ index: 2, total: 3 });
    expect(tutorialStep({ ...surf, hasCarved: true, onWave: 1, runTime: 12 }))
      .toMatchObject({ index: 3, total: 3 });
  });
});
