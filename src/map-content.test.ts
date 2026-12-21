import { describe, expect, it } from 'vitest';
import { downwindPopup, pumpPopup, surfPopup } from './map-content';
import { RUNS } from './runs';
import { scoreRun } from './scoring';
import { SPOTS } from './pump-scoring';
import { SURF_SPOTS } from './surf-spots';
import { scoreSurfSpot } from './surf-scoring';
import { makeHour } from './test-helpers';

// Unified-map popups: each discipline names its kind (so the All
// view is readable), links back to its own card, and scores at the
// timeline hour it was built for.
describe('unified map popups', () => {
  const hour = makeHour({
    swells: [{ kind: 'primary', heightM: 0.9, dir: 60, periodS: 10 }],
    seaLevelM: 1.1,
  });

  it('downwind popup names the kind and links to the run card', () => {
    const run = RUNS[0];
    const html = downwindPopup(run, scoreRun(run, hour));
    expect(html).toContain('Downwind run ·');
    expect(html).toContain(`#/tauranga/downwind?view=list&amp;run=${run.id}`);
  });

  it('pump popup names the kind and links to the spot card', () => {
    const html = pumpPopup(SPOTS[0], hour, 42);
    expect(html).toContain('Pump foil spot ·');
    expect(html).toContain('#/tauranga/dock-start?view=spots&amp;spot=tauranga-marina');
    expect(html).toContain('>42<');
  });

  it('surf popup names the kind and links to the spot card', () => {
    const spot = SURF_SPOTS[2];
    const html = surfPopup(spot, scoreSurfSpot(spot, hour));
    expect(html).toContain('Surf foil spot ·');
    expect(html).toContain('#/tauranga/surf-foil?view=spots&amp;spot=tay-street');
  });
});

// Steven's KMZ (22 Dec 2026): names/pins are his, exactly.
describe('surf spots from Steven KMZ', () => {
  it('carries his four spots at his coordinates', () => {
    expect(SURF_SPOTS.map((s) => [s.name, s.lat, s.lng])).toEqual([
      ['Playgrounds (Shark Alley)', -37.6340917, 176.1875596],
      ['Mount Main Beach', -37.6317002, 176.1824062],
      ['Tay Street', -37.6461484, 176.2001773],
      ['Papamoa Domain', -37.6948406, 176.2860603],
    ]);
  });
});
