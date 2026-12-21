import type { Hour } from './weather';

// Pump foil / dock start spots around Tauranga (Steven's map, Dec 2026).
// All work best in no/little wind; mid wind from a good direction can
// still rate well, very high wind rates low everywhere.
export interface Spot {
  name: string; lat: number; lng: number; notes: string;
  // Wind directions (from, degrees) that shelter/help; empty = any.
  goodWind?: [number, number][];
  badWind?: [number, number][];
  tide: 'high-best' | 'high-only' | 'any';
}
export const SPOTS: Spot[] = [
  { name: 'Tauranga Marina', lat: -37.673862, lng: 176.1775893, tide: 'high-best',
    badWind: [[225, 315]],
    notes: 'Well sheltered spot on non-westerly wind. Works on any tide, 1 hour either side of high is best. Start from the long dock wrapping the marina.' },
  { name: 'Tauranga Strand', lat: -37.682666, lng: 176.171151, tide: 'high-best',
    goodWind: [[225, 315]],
    notes: 'Beginner friendly dock start. Best on westerly wind and slack tide; 1 hour either side of high best, low works but water can be murky. Busy in summer with people jumping off the wharf. Four wharfs to foil between.' },
  { name: 'Salisbury Wharf', lat: -37.6402702, lng: 176.1809562, tide: 'high-only',
    goodWind: [[45, 135]],
    notes: 'Best at high tide, too shallow at low. Drop start works best, difficult for beginners. Best on easterly wind. Very busy with kids swimming in summer.' },
  { name: 'Leisure Island Rock Start', lat: -37.6313901, lng: 176.1840826, tide: 'any',
    badWind: [[315, 405]],
    notes: 'Very difficult start, difficulty changes with tide; spots on both sides of the island. Fun during small swell. Non-northerly wind best. Any tide, change which rock you start from.' },
  { name: 'Sulphur Point Boat Ramp', lat: -37.6707459, lng: 176.1644089, tide: 'high-best',
    badWind: [[270, 405]],
    notes: 'Best on slack tide as tide rips through here; high best for water clarity. Best on non north/west wind.' },
];

// How strongly a direction counts as in a good/bad range: full inside
// the stated range, tapering to nothing 20° outside it. Shelter doesn't
// switch on at a compass point — a binary in/out dropped Marina 18
// points when the wind crossed 224° → 225° at 12 kn (and lifted Strand
// 12 points at the same crossing), the direction twin of the 5 kn
// cliff the dirFactor ramp below already smooths. Scores inside the
// stated ranges are unchanged; only the approach to the edge softens.
function rangeWeight(dir: number, ranges?: [number, number][]): number {
  if (!ranges) return 0;
  let best = 0;
  for (const [a, b] of ranges) {
    // Ranges may wrap past 360 (315–405 = NW through N to NE), so try
    // the direction either side of the wrap and keep the nearest:
    // shifting only when dir < a put 314° at 674°, 269° outside that
    // range instead of 1° below its start.
    for (const d of [dir, dir + 360, dir - 360]) {
      const outside = d < a ? a - d : d > b ? d - b : 0;
      best = Math.max(best, Math.max(0, 1 - outside / 20));
    }
  }
  return best;
}

// How strongly the tide counts as "near" an extremum `distH` hours
// away: full within the stated 1h either side, tapering linearly to
// nothing `taperEndH` hours away. Same shape as rangeWeight above —
// the stated window keeps its full effect, only the approach softens.
function tideWeight(distH: number, taperEndH: number): number {
  if (distH <= 1) return 1;
  if (distH >= taperEndH) return 0;
  return (taperEndH - distH) / (taperEndH - 1);
}

export function scoreSpot(spot: Spot, h: Hour): number {
  // Calm is king: full marks to ~5 kn, fading through mid wind,
  // poor in very high wind.
  let score = h.windKn <= 5 ? 100
    : h.windKn <= 12 ? 100 - (h.windKn - 5) * 4
    : h.windKn <= 20 ? 72 - (h.windKn - 12) * 4
    : Math.max(5, 40 - (h.windKn - 20) * 3);
  // Mid wind from a good direction helps (shelter/assist); bad direction
  // hurts. Ramp the modifier in from 5 to 10 kn: applying it in full the
  // moment wind passes 5 kn dropped a bad-direction spot ~18 points for
  // a 0.1 kn change (Marina in a westerly: 100 at 5.0 kn, 82 at 5.1).
  const dirFactor = Math.max(0, Math.min(1, (h.windKn - 5) / 5));
  if (dirFactor > 0) {
    score += 12 * dirFactor * rangeWeight(h.windDir, spot.goodWind);
    score -= 18 * dirFactor * rangeWeight(h.windDir, spot.badWind);
  }
  // Tide: near high best; high-only spots are unusable near low.
  // The adjustment used to be binary inside/outside 1h of high/low,
  // which cliffed hard now that LINZ tide gives accurate fractional
  // hours: calm Salisbury jumped 15 → 100 between 1h and 1.5h after
  // low, calm Strand 88 → 100, and at 12 kn Strand stepped 60 → 72
  // leaving low and 72 → 77 entering the near-high window. Depth and
  // clarity don't switch at a clock boundary, so weight the stated
  // +5 / −12 (and Salisbury's 15 cap) by proximity instead: full
  // within 1h of the extremum as before, tapering to nothing 2.5h
  // away. Endpoints are unchanged; only the transitions smooth.
  //
  // Distance to each extremum comes from the one "since" the tide
  // direction makes relevant — hoursSinceLow keeps counting past
  // high (and vice versa), so the other extremum is ~6.2h (half a
  // semidiurnal cycle) minus the relevant since. The 99 sentinel on
  // the relevant since means the tide state is unknown, so no tide
  // adjustment applies, as before.
  const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  if (spot.tide !== 'any' && since < 99) {
    const distNear = Math.max(0, since);
    const distFar = Math.max(0, 6.2 - since);
    const distLow = h.tide === 'incoming' ? distNear : distFar;
    const distHigh = h.tide === 'incoming' ? distFar : distNear;
    const wHigh = tideWeight(distHigh, 2.5);
    if (spot.tide === 'high-only') {
      // Salisbury's cap rises with the returning depth instead of
      // lifting in one step: 15 within 1h of low, full score from
      // 3h away (calm: 36 at 1.5h, 58 at 2h, 79 at 2.5h, 100 at
      // 3h). The 3h depth-recovery ramp is a tuning assumption for
      // Steven to adjust — his notes only say best at high, too
      // shallow at low, with no timing for when it becomes usable.
      // The near-high +5 still applies on top, as before; the cap
      // taper and the bonus window can't overlap (3 + 2.5 < 6.2).
      const cap = 15 + 85 * (1 - tideWeight(distLow, 3));
      score = Math.min(score + 5 * wHigh, cap);
    } else {
      // At most one weight is materially non-zero (the windows are
      // 2.5h each on a 6.2h half-cycle), but apply the net so the
      // formula stays honest if the tapers are ever widened.
      score += 5 * wHigh - 12 * tideWeight(distLow, 2.5);
    }
  }
  return Math.max(0, Math.min(100, Math.round(score)));
}

// URL slug for ?spot= deep links (shared by the list's expanded card
// and the map's open popup, so one link names the same spot in both).
export const spotSlug = (name: string): string =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, '-');

// Short label for map pins, where the full name collides with its
// neighbours at the fitted zoom: "Tauranga Marina" → "Marina",
// "Leisure Island Rock Start" → "Leisure Island".
export const spotShortName = (name: string): string =>
  name.replace(/^Tauranga /, '').replace(/ (Rock Start|Boat Ramp)$/, '');

// Whether a wind direction is one the spot's notes call good or bad,
// for popup/tooltip wording. Uses the same tapered range weight as
// scoring, thresholded at half strength so the words don't claim
// "good direction" for a direction only just entering the taper —
// and only when the wind is strong enough for direction to matter
// in the score at all (the modifier ramps in from 5 kn).
export function windDirectionNote(spot: Spot, h: Hour): 'good' | 'bad' | null {
  if (h.windKn <= 5) return null;
  if (rangeWeight(h.windDir, spot.goodWind) >= 0.5) return 'good';
  if (rangeWeight(h.windDir, spot.badWind) >= 0.5) return 'bad';
  return null;
}
