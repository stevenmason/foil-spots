import { describe, expect, it } from 'vitest';
import { downwindPopup, pumpIdealText, pumpPopup, pumpTideTiming, surfPopup } from './map-content';
import { RUNS } from './runs';
import { scoreRun } from './scoring';
import { SPOTS, AUCKLAND_PUMP_SPOTS } from './pump-scoring';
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
    const html = downwindPopup(run, scoreRun(run, hour), 'tauranga');
    expect(html).toContain('Downwind run ·');
    expect(html).toContain(`#/tauranga/downwind?view=list&amp;run=${run.id}`);
  });

  it('pump popup names the kind and links to the spot card', () => {
    const html = pumpPopup(SPOTS[0], hour, 42, 'tauranga');
    expect(html).toContain('Pump foil spot ·');
    expect(html).toContain('#/tauranga/dock-start?view=spots&amp;spot=tauranga-marina');
    expect(html).toContain('>42<');
  });

  it('surf popup names the kind and links to the spot card', () => {
    const spot = SURF_SPOTS[2];
    const html = surfPopup(spot, scoreSurfSpot(spot, hour, 2.2), 'tauranga', 2.2);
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

// Pump parity wording: ideal line from spot fields, verdict
// sub-line slack/tide timing instead of the generic phrase.
describe('pump ideal + tide timing', () => {
  it('derives ideal conditions from spot fields', () => {
    const strand = SPOTS.find((sp) => sp.name === 'Tauranga Strand')!;
    expect(pumpIdealText(strand)).toBe('Ideal: little or no wind · SW–NW wind if it blows · slack tide');
    const marina = SPOTS.find((sp) => sp.name === 'Tauranga Marina')!;
    expect(pumpIdealText(marina)).toContain('avoid SW–NW wind');
    expect(pumpIdealText(marina)).toContain('near high best, any tide works');
    const salisbury = SPOTS.find((sp) => sp.name === 'Salisbury Wharf')!;
    expect(pumpIdealText(salisbury)).toContain('high tide (too shallow at low)');
    const leisure = SPOTS.find((sp) => sp.name === 'Leisure Island Rock Start')!;
    expect(pumpIdealText(leisure)).toContain('any tide');
  });

  it('names slack and time to slack', () => {
    expect(pumpTideTiming(SPOTS[0], makeHour({ tide: 'incoming', hoursSinceLow: 0.4, hoursSinceHigh: 8 })))
      .toBe('slack tide near low');
    expect(pumpTideTiming(SPOTS[0], makeHour({ tide: 'outgoing', hoursSinceHigh: 5.8, hoursSinceLow: 8 })))
      .toBe('slack tide approaching near low');
    expect(pumpTideTiming(SPOTS[0], makeHour({ tide: 'incoming', hoursSinceLow: 2, hoursSinceHigh: 8 })))
      .toBe('tide incoming, ~2h after low · slack in ~4h');
    expect(pumpTideTiming(SPOTS[0], makeHour({ hoursSinceLow: 99, hoursSinceHigh: 99 })))
      .toBe('tide unknown');
  });

  it('pump popup carries the conditions list like surf/downwind', () => {
    const html = pumpPopup(SPOTS[0], makeHour({ seaLevelM: 1.1 }), 42, 'tauranga');
    expect(html).toContain('Wind 22 kn WSW (250°), gusting 26 kn');
    expect(html).toContain('Tide incoming');
  });
});

describe('lake pump wording', () => {
  it('Lake Pupuke wording never names a tide (a lake)', () => {
    const pupuke = AUCKLAND_PUMP_SPOTS[0];
    const hour = makeHour({ tide: 'outgoing', hoursSinceHigh: 1, hoursSinceLow: 8 });
    expect(pumpTideTiming(pupuke, hour)).toBe('no tide or current');
    expect(pumpIdealText(pupuke)).toContain('no tide (lake)');
    const html = pumpPopup(pupuke, hour, 42, 'auckland');
    expect(html).toContain('No tide or current (lake)');
    expect(html).not.toContain('Tide outgoing');
  });
});
