import type { Hour } from './weather';

// Pump foil / dock start spots around Tauranga (Steven's map, Dec 2026).
// All work best in no/little wind; mid wind from a good direction can
// still rate okay, high wind rates low everywhere. Recalibrated
// 22 Dec 2026 (Steven: ratings seemed high vs downwind/surf; the
// Strand should only be very high on slack tide with very little/no
// wind) — see scoreSpot for the model.
export interface Spot {
  name: string; lat: number; lng: number; notes: string;
  // Wind directions (from, degrees) that shelter/help; empty = any.
  goodWind?: [number, number][];
  badWind?: [number, number][];
  tide: 'high-best' | 'high-only' | 'slack-best' | 'any';
  // Share of the score the tide/current part carries (wind carries
  // the rest). Slack-critical spots weight tide heavily; any-tide
  // spots barely.
  tideWeight: number;
  // Tide-part points lost at maximum current (mid-tide), and the
  // percentage the whole score is gated down by at maximum current.
  // The gate is what stops a calm-but-ripping hour reading green at
  // a slack spot; multiplicative so wind/direction variation still
  // shows through it instead of flattening at a hard ceiling.
  currentDrop: number;
  currentGateDrop: number;
  // Tide-part points lost near low (murky water / clarity), full
  // within 1h of low tapering to 2.5h. Salisbury's shallowness is a
  // depth cap instead, so its lowDrop is 0.
  lowDrop: number;
  // Tide-part points lost when away from high water (Salisbury depth
  // preference beyond the hard shallow cap); 0 elsewhere.
  awayFromHighDrop: number;
  forecastPoint?: { lat: number; lon: number };
}
export const SPOTS: Spot[] = [
  { name: 'Tauranga Marina', lat: -37.673862, lng: 176.1775893, tide: 'high-best',
    badWind: [[225, 315]],
    tideWeight: 0.25, currentDrop: 12, currentGateDrop: 15, lowDrop: 6, awayFromHighDrop: 0,
    notes: 'Well sheltered spot on non-westerly wind. Works on any tide, 1 hour either side of high is best. Start from the long dock wrapping the marina.' },
  { name: 'Tauranga Strand', lat: -37.682666, lng: 176.171151, tide: 'slack-best',
    goodWind: [[225, 315]],
    tideWeight: 0.4, currentDrop: 58, currentGateDrop: 35, lowDrop: 30, awayFromHighDrop: 0,
    notes: 'Beginner friendly dock start. Best on westerly wind and slack tide; 1 hour either side of high best, low works but water can be murky. Busy in summer with people jumping off the wharf. Four wharfs to foil between.' },
  { name: 'Salisbury Wharf', lat: -37.6402702, lng: 176.1809562, tide: 'high-only',
    goodWind: [[45, 135]],
    tideWeight: 0.4, currentDrop: 18, currentGateDrop: 25, lowDrop: 0, awayFromHighDrop: 30,
    notes: 'Best at high tide, too shallow at low. Drop start works best, difficult for beginners. Best on easterly wind. Very busy with kids swimming in summer.' },
  { name: 'Leisure Island Rock Start', lat: -37.6313901, lng: 176.1840826, tide: 'any',
    badWind: [[315, 405]],
    tideWeight: 0.2, currentDrop: 12, currentGateDrop: 10, lowDrop: 0, awayFromHighDrop: 0,
    notes: 'Very difficult start, difficulty changes with tide; spots on both sides of the island. Fun during small swell. Non-northerly wind best. Any tide, change which rock you start from.' },
  { name: 'Sulphur Point Boat Ramp', lat: -37.6707459, lng: 176.1644089, tide: 'slack-best',
    badWind: [[270, 405]],
    tideWeight: 0.4, currentDrop: 62, currentGateDrop: 40, lowDrop: 28, awayFromHighDrop: 0,
    notes: 'Best on slack tide as tide rips through here; high best for water clarity. Best on non north/west wind.' },
];

// Auckland pump spots (beta, Dec 2026): permanent docks from local
// session evidence approved by Steven 26 Dec 2026; portable/ladder
// beaches deliberately excluded. Pins checked against public
// sources/OSM (boat-ramp/pontoon locations); exact start point and
// access rules still to confirm locally at Westhaven/Hobsonville.
const PUPUKE_POINT = { lat: -36.78, lon: 174.766 };
const UPPER_HARBOUR_POINT = { lat: -36.82, lon: 174.66 };
export const AUCKLAND_PUMP_SPOTS: Spot[] = [
  { name: 'Lake Pupuke — Canoe Club (west)', lat: -36.7827, lng: 174.7603, tide: 'any', forecastPoint: PUPUKE_POINT,
    tideWeight: 0, currentDrop: 0, currentGateDrop: 0, lowDrop: 0, awayFromHighDrop: 0,
    notes: 'Preferred west-side dock (Canoe/Rowing Club), longer run-up, less slippery; dock sits deep, keep board out. Busy Sat mornings with kayaks/rowing. Choose east side when this side is choppy. Check lake rules locally.' },
  { name: 'Lake Pupuke — Sylvan Park (east)', lat: -36.775, lng: 174.773, tide: 'any', forecastPoint: PUPUKE_POINT,
    tideWeight: 0, currentDrop: 0, currentGateDrop: 0, lowDrop: 0, awayFromHighDrop: 0,
    notes: 'East-side Sylvan Park/Madloop dock; often good when west side is lumpy, easier elbow exit. Shallow with a 90 cm mast. Check lake rules locally.' },
  { name: 'Ōkahu Bay Pontoon', lat: -36.850, lng: 174.811, tide: 'any', badWind: [[45, 135]],
    tideWeight: 0.2, currentDrop: 20, currentGateDrop: 15, lowDrop: 10, awayFromHighDrop: 0,
    notes: 'Boat-ramp floating pontoons by Akarana. Local reports good all tides, chest deep at dead low; public ramp guides say shallow at low and difficult in easterlies. Boat traffic at the pontoon.' },
  { name: 'Hobsonville Point', lat: -36.793, lng: 174.657, tide: 'slack-best', forecastPoint: UPPER_HARBOUR_POINT,
    tideWeight: 0.4, currentDrop: 55, currentGateDrop: 35, lowDrop: 35, awayFromHighDrop: 30,
    notes: 'Catalina Bay pontoon area. High tide ±1h only, small window, not beginner: tidal flow, corner bits, rope/cleat hazards, poor parking. New swim pontoon may change access — check locally.' },
  { name: 'Te Atatū — Taipari Strand', lat: -36.8368, lng: 174.6391, tide: 'high-only', forecastPoint: UPPER_HARBOUR_POINT,
    tideWeight: 0.45, currentDrop: 60, currentGateDrop: 40, lowDrop: 40, awayFromHighDrop: 40,
    notes: 'Waitematā Rowing Club dock. High tide ±1h, plenty depth at high, mud/low unusable, tide runs fast after window. Check SafeSwim, avoid after heavy rain; fishing lines on seaward start.' },
  { name: 'Ōrākei Basin', lat: -36.8697, lng: 174.8115, tide: 'any',
    tideWeight: 0.25, currentDrop: 10, currentGateDrop: 10, lowDrop: 20, awayFromHighDrop: 0,
    notes: 'Floating jetty off Ōrākei Rd / St William’s Jetty area. Sheltered but shallow, very muddy, short run-up, posts and a rock hazard reported. Advanced/shallow caution; basin drained monthly.' },
  { name: 'Westhaven', lat: -36.8388, lng: 174.7472, tide: 'any',
    tideWeight: 0.2, currentDrop: 15, currentGateDrop: 10, lowDrop: 0, awayFromHighDrop: 0,
    notes: 'Old west-end dock reported sheltered in all wind directions and fine all tides, short run-up with lower sections. Exact start/access to confirm locally.' },
  { name: 'Manly Pontoon', lat: -36.628, lng: 174.759, tide: 'high-best', badWind: [[315, 405], [45, 90]],
    tideWeight: 0.3, currentDrop: 15, currentGateDrop: 10, lowDrop: 20, awayFromHighDrop: 0,
    notes: 'Big Manly Beach summer swimming pontoon (seasonal — may not be moored year-round). Calm is nicer; busy with kids in summer.' },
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

// Piecewise-linear curve through [x, y] anchors, flat beyond the ends.
function curve(anchors: [number, number][], x: number): number {
  if (x <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    if (x <= anchors[i][0]) {
      const [x0, y0] = anchors[i - 1];
      const [x1, y1] = anchors[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }
  return anchors[anchors.length - 1][1];
}

// Wind part-score on *effective* wind (direction-adjusted, below).
// Pump foiling wants calm: 5 kn is already a noticeable chop on the
// start, 10 kn is hard work, 15+ is poor everywhere. The old curve
// (100 to 5 kn, 72 at 12 kn, +12 for a good direction) read green in
// a 15 kn westerly at the Strand.
const WIND_PART: [number, number][] = [
  [0, 100], [2, 99], [5, 90], [8, 76], [10, 64], [12, 52],
  [15, 38], [20, 20], [25, 8], [30, 0],
];

// Gate from actual (unadjusted) wind, whatever the direction or
// tide: shelter softens the wind part but cannot cancel the gate.
// This is the pump twin of downwind's weak-wind ceiling, inverted —
// very high (85+) needs very little wind, 10 kn lands amber even
// perfectly aligned, 15 kn red. Multiplicative (conditions compound)
// rather than a hard cap, so good/bad direction and tide still move
// the score at every wind speed instead of flattening at a ceiling.
const WIND_GATE: [number, number][] = [
  [0, 1], [2, 1], [5, 0.9], [8, 0.84], [10, 0.74], [12, 0.64],
  [15, 0.5], [20, 0.34], [25, 0.22], [30, 0.14],
];

export function scoreSpot(spot: Spot, h: Hour): number {
  // Direction scales the wind you actually feel: a good (sheltering/
  // assisting) direction ~28% less, a bad direction ~40% more,
  // tapered at range edges by rangeWeight. At calm the multiplier is
  // naturally irrelevant, so no separate ramp-in is needed. Spots
  // whose notes only name bad directions (Marina "sheltered on
  // non-westerly") are sheltered everywhere else, so their good
  // weight is the complement of the bad weight — otherwise they
  // could never earn the shelter their notes promise.
  const badW = rangeWeight(h.windDir, spot.badWind);
  const goodW = spot.goodWind ? rangeWeight(h.windDir, spot.goodWind)
    : spot.badWind ? 1 - badW : 0;
  const effWind = h.windKn * (1 - 0.28 * goodW + 0.4 * badW);
  const windPart = curve(WIND_PART, effWind);

  // Tide/current part. Current strength follows the derivative of
  // the tide height: zero at slack (high or low), maximum mid-tide
  // ~3.1h from an extremum — sin over the 6.2h half-cycle. The old
  // model only nudged +5 near high / −12 near low and gave a running
  // mid-tide no penalty at all, so calm on a ripping tide scored 100
  // at the Strand and Sulphur Point, the two spots whose notes say
  // slack is the whole point.
  //
  // Distance to each extremum comes from the one "since" the tide
  // direction makes relevant — hoursSinceLow keeps counting past
  // high (and vice versa), so the other extremum is ~6.2h minus the
  // relevant since. The 99 sentinel means tide unknown: neutral
  // tide part, no tide ceiling (why-text says scored neutrally).
  const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  let tidePart = 60;
  let currentGate = 1;
  let depthCap = 100;
  if (since < 99) {
    const distNear = Math.max(0, since);
    const distFar = Math.max(0, 6.2 - since);
    const distLow = h.tide === 'incoming' ? distNear : distFar;
    const distHigh = h.tide === 'incoming' ? distFar : distNear;
    const distSlack = Math.min(distLow, distHigh);
    // ^1.2 keeps the first half-hour either side of slack gentle
    // (current genuinely is near zero then) while mid-tide bites.
    const current = Math.pow(Math.sin(Math.PI * Math.min(distSlack, 3.1) / 6.2), 1.2);
    tidePart = 100
      - spot.currentDrop * current
      - spot.lowDrop * tideWeight(distLow, 2.5)
      - spot.awayFromHighDrop * (1 - tideWeight(distHigh, 2.5));
    currentGate = 1 - (spot.currentGateDrop / 100) * current;
    if (spot.tide === 'high-only') {
      // Salisbury depth cap, as before: 15 within 1h of low, rising
      // with returning depth to no cap 3h away (the 3h ramp remains
      // a tuning assumption; notes only say too shallow at low).
      depthCap = 15 + 85 * (1 - tideWeight(distLow, 3));
    }
  }

  const raw = windPart * (1 - spot.tideWeight) + tidePart * spot.tideWeight;
  const gated = raw * curve(WIND_GATE, h.windKn) * currentGate;
  return Math.max(0, Math.min(100, Math.round(Math.min(gated, depthCap))));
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
  const badW = rangeWeight(h.windDir, spot.badWind);
  const goodW = spot.goodWind ? rangeWeight(h.windDir, spot.goodWind)
    : spot.badWind ? 1 - badW : 0;
  if (goodW >= 0.5) return 'good';
  if (badW >= 0.5) return 'bad';
  return null;
}
