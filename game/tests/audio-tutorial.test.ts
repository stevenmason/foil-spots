import { describe, expect, it } from 'vitest';
import { MUSIC_CHORDS, chordForBar, musicLevelFor } from '../src/audio';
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
    expect(musicLevelFor('crashed', 0, 0, 0)).toBeLessThan(0.4);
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
