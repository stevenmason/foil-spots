import { describe, expect, it } from 'vitest';
import { downwindPopup, downwindWhy, mapReadoutTide, pumpIdealText, pumpPopup, pumpTideTiming, surfPopup } from './map-content';
import { LOCATIONS } from './locations';
import { RUNS, TAUPO_RUNS } from './runs';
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

  // Steven, 25 Dec 2026: subtitle inline with the score below the
  // heading, not its own row under the pill — title + subtitle in
  // one block inside .tip-head, pill after it, for every discipline.
  it('subtitle sits in the head block beside the pill, all disciplines', () => {
    const run = RUNS[0];
    const spot = SURF_SPOTS[2];
    for (const html of [
      downwindPopup(run, scoreRun(run, hour), 'tauranga'),
      pumpPopup(SPOTS[0], hour, 42, 'tauranga'),
      surfPopup(spot, scoreSurfSpot(spot, hour, 2.2), 'tauranga', 2.2),
    ]) {
      const headEnd = html.indexOf('</div>', html.indexOf('class="pill'));
      const subtitle = html.indexOf('class="tip-time"');
      const pill = html.indexOf('class="pill');
      expect(html).toContain('<div class="tip-head"><div class="tip-head-text"><strong>');
      expect(subtitle).toBeGreaterThan(-1);
      expect(subtitle).toBeLessThan(pill);
      expect(pill).toBeLessThan(headEnd);
    }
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
    expect(pumpIdealText(salisbury)).toContain('high tide ±1h');
    const leisure = SPOTS.find((sp) => sp.name === 'Leisure Island Rock Start')!;
    expect(pumpIdealText(leisure)).toContain('any tide');
    // Auckland (QA 26 Dec 2026): Manly's NW–N–E span reads as one
    // range, Hobsonville's window is high ±1h, not slack.
    const manly = AUCKLAND_PUMP_SPOTS.find((sp) => sp.name === 'Manly Pontoon')!;
    expect(pumpIdealText(manly)).toContain('avoid NW–E wind');
    const hobsonville = AUCKLAND_PUMP_SPOTS.find((sp) => sp.name === 'Hobsonville Point')!;
    expect(pumpIdealText(hobsonville)).toContain('high tide ±1h');
    expect(pumpIdealText(hobsonville)).not.toContain('slack');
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

// One fact, once (Steven, 22 Dec 2026): conditions list carries
// the facts, why-lines only the judgement — no restated wind/tide.
describe('popup dedupe', () => {
  const count = (html: string, needle: string) => html.split(needle).length - 1;

  it('Lake Pupuke popup names wind and no-tide once each', () => {
    const pupuke = AUCKLAND_PUMP_SPOTS[0];
    const html = pumpPopup(pupuke, makeHour({
      windKn: 6, gustKn: 15, windDir: 213, isDay: false,
      tide: 'outgoing', hoursSinceHigh: 1, hoursSinceLow: 8,
    }), 75, 'auckland');
    expect(count(html, '6 kn SSW')).toBe(1);
    expect(count(html, 'gusting 15 kn')).toBe(1);
    expect(count(html, 'No tide or current')).toBe(1);
    expect(html).toContain('Wind light');
    expect(html).toContain('Night — excluded from best windows');
  });

  it('pump popup why-line judges the tide, not restates it', () => {
    const strand = SPOTS.find((sp) => sp.name === 'Tauranga Strand')!;
    const html = pumpPopup(strand, makeHour({ seaLevelM: 1.1 }), 42, 'tauranga');
    expect(count(html, 'Wind 22 kn')).toBe(1);
    expect(count(html, 'Tide incoming')).toBe(1);
    expect(html).toContain('Running tide — hurts here, slack is best');
  });

  it('downwind popup why-lines judge, conditions carry facts', () => {
    const run = RUNS[0];
    const html = downwindPopup(run, scoreRun(run, makeHour({ seaLevelM: 1.1 })), 'tauranga');
    expect(count(html, '22 kn WSW')).toBe(1);
    expect(count(html, 'gusting 26 kn')).toBe(1);
    expect(html).toContain('Direction ideal — inside ideal');
    expect(html).toContain('Strength ideal');
  });

  it('coast downwind popup names swell, never tide', () => {
    const coast = RUNS.find((r) => r.area === 'coast')!;
    const html = downwindPopup(coast, scoreRun(coast, makeHour({
      swells: [{ kind: 'primary', heightM: 0.9, dir: 60, periodS: 10 }],
    })), 'tauranga');
    expect(html).not.toContain('Tide incoming');
    expect(html).not.toContain('Tide unknown');
    expect(html).toContain('Swell');
  });

  it('surf popup names wind once, why-line judges the face', () => {
    const spot = SURF_SPOTS[2];
    const html = surfPopup(spot, scoreSurfSpot(spot, makeHour({
      swells: [{ kind: 'primary', heightM: 0.9, dir: 60, periodS: 10 }],
      seaLevelM: 1.1,
    }), 2.2), 'tauranga', 2.2);
    expect(count(html, '22 kn WSW')).toBe(1);
    expect(count(html, 'gusting 26 kn')).toBe(1);
    expect(html).toContain('effective');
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

describe('lake run popup (Taupō)', () => {
  it('names neither tide nor swell, in popup or why-lines', () => {
    const run = TAUPO_RUNS[0];
    const scored = scoreRun(run, makeHour({
      windKn: 20, gustKn: 26, windDir: 215,
      swells: [{ kind: 'primary', heightM: 1, dir: 215, periodS: 8 }],
    }));
    const html = downwindPopup(run, scored, 'taupo');
    expect(html).toContain('Downwind run');
    expect(html).not.toMatch(/tide/i);
    expect(html).not.toMatch(/swell/i);
    expect(downwindWhy(run, scored).join(' ')).not.toMatch(/tide|swell/i);
  });

  it('labels inferred runs unconfirmed; logged runs carry their source instead', () => {
    const hour = makeHour({ windKn: 20, gustKn: 26, windDir: 215 });
    const inferred = TAUPO_RUNS.find((r) => r.id === 'hatepe-four-mile')!;
    const html = downwindPopup(inferred, scoreRun(inferred, hour), 'taupo');
    expect(html).toContain('unconfirmed run');
    expect(html).toContain('not a logged local run');
    const logged = TAUPO_RUNS.find((r) => r.id === 'motutere-taupo')!;
    const loggedHtml = downwindPopup(logged, scoreRun(logged, hour), 'taupo');
    expect(loggedHtml).toContain('Logged run on race.downwind.app');
    expect(loggedHtml).not.toContain('unconfirmed');
  });
});

describe('map timeline tide readout', () => {
  const loc = (slug: string) => LOCATIONS.find((l) => l.slug === slug)!;
  it('never names tide over coast-only runs (Coromandel, coast filter)', () => {
    expect(mapReadoutTide(loc('coromandel'), 'downwind', 'all')).toBe(false);
    expect(mapReadoutTide(loc('coromandel'), 'all', 'all')).toBe(true); // surf spots shown are tide-scored
    expect(mapReadoutTide(loc('tauranga'), 'downwind', 'coast')).toBe(false);
  });
  it('names tide where something shown is tide-scored', () => {
    expect(mapReadoutTide(loc('tauranga'), 'downwind', 'all')).toBe(true);
    expect(mapReadoutTide(loc('tauranga'), 'downwind', 'harbour')).toBe(true);
    expect(mapReadoutTide(loc('wellington'), 'downwind', 'all')).toBe(true);
    expect(mapReadoutTide(loc('tauranga'), 'surf', 'all')).toBe(true);
    expect(mapReadoutTide(loc('tauranga'), 'pump', 'all')).toBe(true);
    expect(mapReadoutTide(loc('tauranga'), 'all', 'coast')).toBe(true); // surf/pump still shown
  });
  it('no tide at lakes', () => {
    expect(mapReadoutTide(loc('taupo'), 'downwind', 'all')).toBe(false);
    expect(mapReadoutTide(loc('queenstown'), 'downwind', 'all')).toBe(false);
    expect(mapReadoutTide(loc('auckland'), 'pump', 'all')).toBe(true); // harbour pump spots are tide-scored
  });
});
