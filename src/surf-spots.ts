// Surf-foil spots. Names and pins are Steven's (Surf_foil_spots.kmz,
// 22 Dec 2026 — the KMZ carried no descriptions). The scoring numbers
// are still placeholders derived from the public sources cited per
// spot, translated into this file's fields by Muse — none of them is
// Steven's local knowledge yet; the page heading carries a (beta)
// marker.
//
// TO TUNE: edit this list only. Each spot is one object; scoring
// (src/surf-scoring.ts) reads these fields and nothing else
// spot-specific. Fields Steven should confirm per spot:
//   notes,
//   access/crowd/hazards wording,
//   swellDirIdealDeg   [from, to] degrees the swell should come FROM
//                      (may wrap past 360, e.g. [350, 380] = N–NE)
//   swellHeightM       works-from / ideal-from / ideal-to / max,
//                      in metres of forecast (open-water) swell
//   swellScale         how much of the coast forecast reaches the
//                      spot (1 = all of it; <1 sheltered/shadowed)
//   idealPeriodS       period at/above which period scores full marks
//   offshoreDirDeg     wind FROM direction that is dead offshore
//   strongOffshoreKn   offshore wind above this starts to hurt
//                      (hold-up / blown-out faces)
//   tidePreference     'any' | 'low' | 'low-mid' | 'mid' | 'mid-high'
//                      | 'high' (by tide height, LINZ chart datum)
//   tideStrength       0–1, how much tide preference matters here
//   source            keep for anything taken from a public guide;
//                      anything still taken from a public guide.

export type TidePreference = 'any' | 'low' | 'low-mid' | 'mid' | 'mid-high' | 'high';

export interface SurfSpot {
  id: string;
  name: string;
  // Pin from Steven's KMZ (22 Dec 2026).
  lat: number;
  lng: number;
  notes: string;
  swellDirIdealDeg: [number, number];
  swellHeightM: { minM: number; idealMinM: number; idealMaxM: number; maxM: number };
  swellScale: number;
  idealPeriodS: number;
  offshoreDirDeg: number;
  strongOffshoreKn: number;
  tidePreference: TidePreference;
  tideStrength: number; // 0–1; 0 (or preference 'any') = tide not scored
  source?: { label: string; url: string };
}

// Public sources behind the scoring numbers (accessed 21 Dec 2026):
// - Foil Sports NZ, "Where to foil in Tauranga and Mount Maunganui":
//   Playgrounds/Shark Alley, Main Beach and Tay Street/coast as
//   surf-foil / wave-foil locations; Playgrounds best at lower tides
//   with small-to-medium waves; stiff offshore W/SW workable for
//   confident riders. https://foilsports.co.nz/where-to-foil-in-tauranga-and-mount-maunganui/
// - SurfCheck NZ spot pages: Main Beach best swell E/NE, offshore
//   W/SW, works 0.8–2.5 m, all tides; Tay Street E/NE, offshore
//   SW/W, 0.8–2 m, all tides; Pāpāmoa E/NE, offshore SW/W, 0.8–2 m,
//   mid-to-high tide, Mōtītī Island shadows some easterly swell.
//   https://surfcheck.nz/spots/mt-maunganui-nth/
//   https://surfcheck.nz/spots/mt-maunganui-tay/
//   https://surfcheck.nz/spots/papamoa/
// - Bay of Plenty NZ surf guide: Main Beach best mid-to-low tide
//   (fills up at high), coast (Tay St) fun at every tide and more
//   exposed/bigger, Pāpāmoa a foot or two smaller than the Mount.
//   https://bayofplentynz.com/plan/itineraries-and-travel-plans/experiences-and-travel-ideas-for-ocean-and-beach-lovers/the-bays-best-surf-spots/
//
// Translation choices Muse made (all tunable, none sourced as fact):
// surf-foil ideal heights sit below the surf guides' ranges (foil
// works in smaller, softer waves than a surfboard needs), offshore
// direction is the middle of each guide's offshore range, and
// tideStrength is a guess at how much the stated preference matters.

const FOIL_SPORTS = {
  label: 'Foil Sports NZ — Where to foil in Tauranga and Mount Maunganui',
  url: 'https://foilsports.co.nz/where-to-foil-in-tauranga-and-mount-maunganui/',
};

export const SURF_SPOTS: SurfSpot[] = [
  {
    id: 'playgrounds',
    name: 'Playgrounds (Shark Alley)',
    lat: -37.6340917, lng: 176.1875596,
    notes: 'Between Motuotao (Rabbit) Island and Mussel Rock. Foil Sports NZ calls it an amazing surf-foil wave, often easier to access than Tay Street when the swell is big, best at lower tides with small-to-medium waves.',
    // No swell window published for Playgrounds specifically; the
    // Mount coast window (NE–E) is used as a placeholder.
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.25, idealMinM: 0.55, idealMaxM: 1.2, maxM: 2.0 },
    swellScale: 1,
    idealPeriodS: 10,
    offshoreDirDeg: 245, // W/SW offshore per Foil Sports NZ
    strongOffshoreKn: 18,
    tidePreference: 'low-mid',
    tideStrength: 0.6,
    source: FOIL_SPORTS,
  },
  {
    id: 'mount-main-beach',
    name: 'Mount Main Beach',
    lat: -37.6317002, lng: 176.1824062,
    notes: 'Open beach at the base of Mauao. Foil Sports NZ: confident riders only, often busy with surfers, dumpy shore break mid-beach. Surf guides: best swell E/NE, offshore W/SW; Bay of Plenty NZ says mid-to-low tide works best and it fills up at high.',
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.4, maxM: 2.5 },
    swellScale: 1,
    idealPeriodS: 10,
    offshoreDirDeg: 245,
    strongOffshoreKn: 18,
    tidePreference: 'low-mid',
    tideStrength: 0.4,
    source: { label: 'SurfCheck NZ — Mt Maunganui Main Beach', url: 'https://surfcheck.nz/spots/mt-maunganui-nth/' },
  },
  {
    id: 'tay-street',
    name: 'Tay Street',
    lat: -37.6461484, lng: 176.2001773,
    notes: 'Open coast south of Main Beach. Foil Sports NZ: lines of swell for long foil rides, stiff offshore W/SW good for confident riders, any tide. Surf guides: best swell E/NE, offshore SW/W, all tides, more exposed than Main Beach.',
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.5, maxM: 2.2 },
    swellScale: 1.05, // "more exposed, often bigger" (Bay of Plenty NZ) — placeholder factor
    idealPeriodS: 10,
    offshoreDirDeg: 245,
    strongOffshoreKn: 18,
    tidePreference: 'any',
    tideStrength: 0,
    source: { label: 'SurfCheck NZ — Mt Maunganui Tay Street', url: 'https://surfcheck.nz/spots/mt-maunganui-tay/' },
  },
  {
    id: 'papamoa-domain',
    name: 'Papamoa Domain',
    lat: -37.6948406, lng: 176.2860603,
    notes: 'Long open beach south-east of the Mount. Surf guides: best swell E/NE, offshore SW/W, mid-to-high tide; Mōtītī Island shadows some easterly swell so it breaks smaller and quieter than the Mount.',
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.4, maxM: 2.2 },
    swellScale: 0.85, // "a foot or two smaller" (Bay of Plenty NZ) — placeholder factor
    idealPeriodS: 10,
    offshoreDirDeg: 245,
    strongOffshoreKn: 18,
    tidePreference: 'mid-high',
    tideStrength: 0.5,
    source: { label: 'SurfCheck NZ — Pāpāmoa', url: 'https://surfcheck.nz/spots/papamoa/' },
  },
];

// Wellington surf-foil spots (beta, Dec 2026): public-guide spots,
// pins approximate (Lyall Bay from published spot coordinates).
// Plimmerton/Whitireia is deliberately not included yet: it is
// ~27 km north with NW swell exposure, so scoring it off the
// south-coast forecast point would mislead — it needs its own
// forecast series first.
export const WELLINGTON_SURF_SPOTS: SurfSpot[] = [
  {
    id: 'lyall-bay',
    name: 'Lyall Bay',
    lat: -41.337, lng: 174.793,
    notes: 'South-coast beach beside the airport. Southerly swell with northerly offshore is the foil setup; southerly wind makes a heavy shorebreak for experts. Airport airspace rules apply to kites nearby.',
    swellDirIdealDeg: [150, 210],
    swellHeightM: { minM: 0.4, idealMinM: 0.7, idealMaxM: 1.5, maxM: 2.5 },
    swellScale: 1,
    idealPeriodS: 9,
    offshoreDirDeg: 0,
    strongOffshoreKn: 20,
    tidePreference: 'any',
    tideStrength: 0,
    source: { label: 'Water Nomads — Best places to wing foil in NZ', url: 'https://waternomads.co.nz/best-places-to-wingfoil-in-new-zealand/' },
  },
  {
    id: 'breaker-bay',
    name: 'Breaker Bay',
    lat: -41.340, lng: 174.833,
    notes: 'Harbour-entrance bay exposed to Cook Strait swell. Expert spot: powerful waves, strong entrance currents and rocky terrain.',
    swellDirIdealDeg: [140, 210],
    swellHeightM: { minM: 0.5, idealMinM: 0.8, idealMaxM: 1.6, maxM: 2.5 },
    swellScale: 1.05,
    idealPeriodS: 9,
    offshoreDirDeg: 315,
    strongOffshoreKn: 20,
    tidePreference: 'any',
    tideStrength: 0,
  },
];
