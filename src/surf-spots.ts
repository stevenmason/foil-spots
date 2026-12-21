// Surf-foil spots — PHASE 1, PROVISIONAL.
//
// Steven has not supplied his surf-foil spots or rules yet (21 Dec
// 2026). The four spots below exist only so the page, cards and
// scoring model can be reviewed with real-shaped data. Every number
// here is a placeholder derived from the public sources cited per
// spot, translated into this file's fields by Muse — none of it is
// Steven's local knowledge, and the UI labels it provisional.
//
// TO REPLACE WITH STEVEN'S SPOTS: edit this list only. Each spot is
// one object; scoring (src/surf-scoring.ts) reads these fields and
// nothing else spot-specific. Fields Steven should confirm/supply
// per spot:
//   name, lat/lng (pin; optional until a map exists), notes,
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
//   provisional/source drop `provisional: true` once Steven confirms
//                      the spot and its numbers; keep `source` for
//                      anything still taken from a public guide.

export type TidePreference = 'any' | 'low' | 'low-mid' | 'mid' | 'mid-high' | 'high';

export interface SurfSpot {
  id: string;
  name: string;
  // Pin for a future map / Google Maps link. Left unset on the
  // provisional spots: a guessed pin presented as the spot would be
  // worse than no pin. Steven to supply.
  lat?: number;
  lng?: number;
  notes: string;
  swellDirIdealDeg: [number, number];
  swellHeightM: { minM: number; idealMinM: number; idealMaxM: number; maxM: number };
  swellScale: number;
  idealPeriodS: number;
  offshoreDirDeg: number;
  strongOffshoreKn: number;
  tidePreference: TidePreference;
  tideStrength: number; // 0–1; 0 (or preference 'any') = tide not scored
  provisional?: boolean;
  source?: { label: string; url: string };
}

// Public sources behind the provisional numbers (accessed 21 Dec 2026):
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
    notes: 'Between Motuotao (Rabbit) Island and Mussel Rock. Foil Sports NZ calls it an amazing surf-foil wave, often easier to access than Tay Street when the swell is big, best at lower tides with small-to-medium waves. Provisional — awaiting Steven\u2019s spots/rules.',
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
    provisional: true,
    source: FOIL_SPORTS,
  },
  {
    id: 'mount-main-beach',
    name: 'Mount Main Beach',
    notes: 'Open beach at the base of Mauao. Foil Sports NZ: confident riders only, often busy with surfers, dumpy shore break mid-beach. Surf guides: best swell E/NE, offshore W/SW; Bay of Plenty NZ says mid-to-low tide works best and it fills up at high. Provisional — awaiting Steven\u2019s spots/rules.',
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.4, maxM: 2.5 },
    swellScale: 1,
    idealPeriodS: 10,
    offshoreDirDeg: 245,
    strongOffshoreKn: 18,
    tidePreference: 'low-mid',
    tideStrength: 0.4,
    provisional: true,
    source: { label: 'SurfCheck NZ — Mt Maunganui Main Beach', url: 'https://surfcheck.nz/spots/mt-maunganui-nth/' },
  },
  {
    id: 'tay-street',
    name: 'Tay Street / Mount coast',
    notes: 'Open coast south of Main Beach. Foil Sports NZ: lines of swell for long foil rides, stiff offshore W/SW good for confident riders, any tide. Surf guides: best swell E/NE, offshore SW/W, all tides, more exposed than Main Beach. Provisional — awaiting Steven\u2019s spots/rules.',
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.5, maxM: 2.2 },
    swellScale: 1.05, // "more exposed, often bigger" (Bay of Plenty NZ) — placeholder factor
    idealPeriodS: 10,
    offshoreDirDeg: 245,
    strongOffshoreKn: 18,
    tidePreference: 'any',
    tideStrength: 0,
    provisional: true,
    source: { label: 'SurfCheck NZ — Mt Maunganui Tay Street', url: 'https://surfcheck.nz/spots/mt-maunganui-tay/' },
  },
  {
    id: 'papamoa',
    name: 'Pāpāmoa (Domain)',
    notes: 'Long open beach south-east of the Mount. Surf guides: best swell E/NE, offshore SW/W, mid-to-high tide; Mōtītī Island shadows some easterly swell so it breaks smaller and quieter than the Mount. Provisional — awaiting Steven\u2019s spots/rules.',
    swellDirIdealDeg: [30, 100],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.4, maxM: 2.2 },
    swellScale: 0.85, // "a foot or two smaller" (Bay of Plenty NZ) — placeholder factor
    idealPeriodS: 10,
    offshoreDirDeg: 245,
    strongOffshoreKn: 18,
    tidePreference: 'mid-high',
    tideStrength: 0.5,
    provisional: true,
    source: { label: 'SurfCheck NZ — Pāpāmoa', url: 'https://surfcheck.nz/spots/papamoa/' },
  },
];
