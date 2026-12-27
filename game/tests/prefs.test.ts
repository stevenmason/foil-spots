import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, mergePrefs, parsePrefs } from '../src/prefs';

describe('persisted prefs parsing', () => {
  it('defaults when nothing stored or corrupt', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{nope')).toEqual(DEFAULT_PREFS);
  });
  it('keeps valid choices, rejects invalid ones field by field', () => {
    const p = parsePrefs(JSON.stringify({ foilIdx: 2, startType: 'surf', camMode: 'eyes',
      comfort: 'calm', controlMode: 'buttons', muted: true, bestTime: 83, bestDist: 640, suitIdx: 3, ghost: false }));
    expect(p).toMatchObject({ foilIdx: 2, startType: 'surf', camMode: 'eyes', comfort: 'calm',
      controlMode: 'buttons', muted: true, bestTime: 83, bestDist: 640, suitIdx: 3, ghost: false });
    expect(p.tutorialDone).toBe(true); /* returning rider: no prompts */
    const bad = parsePrefs(JSON.stringify({ foilIdx: 9, camMode: 'drone', bestTime: -5, suitIdx: 42 }));
    expect(bad.suitIdx).toBe(0);
    expect(bad.foilIdx).toBe(DEFAULT_PREFS.foilIdx);
    expect(bad.camMode).toBe('chase');
    expect(bad.bestTime).toBe(0);
  });

  it('multi-tab merge: patch wins its fields, other tab fields and bests survive', () => {
    /* stored = what another tab wrote since this tab loaded */
    const stored = { ...DEFAULT_PREFS, foilIdx: 2, camMode: 'eyes', bestTime: 120, bestDist: 900 };
    /* this stale tab only changed mute and recorded a worse best */
    const merged = mergePrefs(stored, { muted: true, bestTime: 60, bestDist: 400 });
    expect(merged.muted).toBe(true);
    expect(merged.foilIdx).toBe(2);      /* not reverted to stale 1 */
    expect(merged.camMode).toBe('eyes'); /* not reverted to stale chase */
    expect(merged.bestTime).toBe(120);   /* bests only grow */
    expect(merged.bestDist).toBe(900);
    const better = mergePrefs(stored, { bestTime: 150 });
    expect(better.bestTime).toBe(150);
    expect(better.bestDist).toBe(900);
  });
});

describe('task 8 settings prefs', () => {
  it('parses music/sfx/haptics/graphics/tutorial, clamps volumes', () => {
    const p = parsePrefs(JSON.stringify({ music: false, musicVol: 2, sfxVol: -1,
      haptics: false, graphics: 'battery', tutorialDone: false, prompts: false, bestTime: 99 }));
    expect(p).toMatchObject({ music: false, musicVol: 1, sfxVol: 0, haptics: false,
      graphics: 'battery', tutorialDone: false, prompts: false });
    const bad = parsePrefs(JSON.stringify({ graphics: 'ultra', musicVol: 'loud' }));
    expect(bad.graphics).toBe('auto');
    expect(bad.musicVol).toBe(DEFAULT_PREFS.musicVol);
  });
});
