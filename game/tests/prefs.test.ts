import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS, parsePrefs } from '../src/prefs';

describe('persisted prefs parsing', () => {
  it('defaults when nothing stored or corrupt', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs('{nope')).toEqual(DEFAULT_PREFS);
  });
  it('keeps valid choices, rejects invalid ones field by field', () => {
    const p = parsePrefs(JSON.stringify({ foilIdx: 2, startType: 'surf', camMode: 'eyes',
      comfort: 'calm', controlMode: 'buttons', muted: true, bestTime: 83, bestDist: 640, suitIdx: 3 }));
    expect(p).toEqual({ foilIdx: 2, startType: 'surf', camMode: 'eyes', comfort: 'calm',
      controlMode: 'buttons', muted: true, bestTime: 83, bestDist: 640, suitIdx: 3 });
    const bad = parsePrefs(JSON.stringify({ foilIdx: 9, camMode: 'drone', bestTime: -5, suitIdx: 42 }));
    expect(bad.suitIdx).toBe(0);
    expect(bad.foilIdx).toBe(DEFAULT_PREFS.foilIdx);
    expect(bad.camMode).toBe('chase');
    expect(bad.bestTime).toBe(0);
  });
});
