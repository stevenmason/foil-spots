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
//   forecastPoint     optional own Open-Meteo point for spots whose
//                      coast faces a different way from the location's
//                      coast point (Titahi Bay vs Wellington's south
//                      coast); omit to share the coast series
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
  // Own forecast point (wind + marine) when the location's coast
  // point would mislead for this spot; see weather.ts fetchForecast.
  forecastPoint?: { lat: number; lon: number };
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
// Titahi Bay (added at Steven's request, 22 Dec 2026) faces NW on
// the Porirua west coast, ~20 km from the south-coast spots, so it
// carries its own forecast point off that coast — scoring it off
// the Lyall Bay series would mislead. Plimmerton/Whitireia could
// now join the same way (own point); not included yet.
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
  {
    id: 'titahi-bay',
    name: 'Titahi Bay',
    // Beach pin (12 Beach Rd area); the bay is ~1 km end to end.
    lat: -41.1047, lng: 174.8360,
    notes: 'NW-facing Porirua beach break — catches west-coast swell the south coast misses, so check it when Lyall Bay is flat. Sandy peaks along the beach; the northern point (Fishermans / Slipperies) is rockier and hollower on bigger days. Hazards: rips, rocks at the point, cold water, busy patrolled beach in summer.',
    // Sources: Coworksurf guide — faces NW, swell W/SW (NW swell +
    // SE offshore "the recipe"), E/SE wind, mid tide, typical
    // 0.6–2.5 m, sand and reef, rocks/rips/cold. Surfnerd: best NW
    // swell, SE offshore, any tide (rising better), beach break.
    // Window below spans the two (SW–NW); heights shifted down for
    // foil like the Tauranga spots; tide kept weak because the
    // sources disagree (mid vs any). All assumptions to tune.
    // https://www.coworksurf.com/surf/new-zealand/titahi-bay/
    // https://www.surfnerd.com/surf-forecast/titahi-bay
    swellDirIdealDeg: [255, 330],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.4, maxM: 2.2 },
    swellScale: 1,
    idealPeriodS: 9,
    offshoreDirDeg: 135, // SE offshore
    strongOffshoreKn: 18,
    tidePreference: 'mid',
    tideStrength: 0.3,
    // Offshore of the bay on the west coast, clear of the harbour
    // entrance — its own wind/marine series (see weather.ts).
    forecastPoint: { lat: -41.10, lon: 174.80 },
    source: { label: 'Coworksurf — Titahi Bay surf guide', url: 'https://www.coworksurf.com/surf/new-zealand/titahi-bay/' },
  },
];

// Auckland surf-foil spots (beta, Dec 2026): public-guide spots on
// the Hibiscus Coast / North Shore. All face the Hauraki Gulf and
// wake up on NE swell with W/SW offshore; flat most of the time.
// Orewa/Hatfields/Long Bay share the location coast point off the
// Hibiscus Coast; Takapuna Reef carries its own Gulf point ~25 km
// south, where swell is more shadowed (swellScale < 1 as well).
// Heights shifted down for foil like the other locations.
export const AUCKLAND_SURF_SPOTS: SurfSpot[] = [
  {
    id: 'orewa',
    name: 'Orewa',
    lat: -36.585, lng: 174.695,
    notes: 'Sheltered 3 km beach/bar break, the handiest east-coast surf beach for the northern suburbs. Best on a NE swell that has run for a day; soft peaks suit foil, busy in summer, river-mouth current at the south end.',
    // SurfCheck/Surfnerd: best swell NE/E, offshore W/SW, works
    // 0.3–1.5 m, low-to-mid incoming tide.
    swellDirIdealDeg: [20, 100],
    swellHeightM: { minM: 0.25, idealMinM: 0.5, idealMaxM: 1.1, maxM: 1.8 },
    swellScale: 0.9,
    idealPeriodS: 9,
    offshoreDirDeg: 250,
    strongOffshoreKn: 18,
    tidePreference: 'low-mid',
    tideStrength: 0.5,
    source: { label: 'SurfCheck NZ — Orewa', url: 'https://surfcheck.nz/spots/orewa/' },
  },
  {
    id: 'hatfields-beach',
    name: 'Hatfields Beach',
    lat: -36.573, lng: 174.690,
    notes: 'Just north of Orewa, mainly popular for waves in easterlies and flat water in offshore winds. Protected from all but easterly winds; shallow shelving beach.',
    swellDirIdealDeg: [30, 110],
    swellHeightM: { minM: 0.25, idealMinM: 0.5, idealMaxM: 1.1, maxM: 1.8 },
    swellScale: 0.9,
    idealPeriodS: 9,
    offshoreDirDeg: 250,
    strongOffshoreKn: 18,
    tidePreference: 'any',
    tideStrength: 0,
    source: { label: 'Water Nomads — Best places to wing foil in NZ', url: 'https://waternomads.co.nz/best-places-to-wingfoil-in-new-zealand/' },
  },
  {
    id: 'long-bay',
    name: 'Long Bay',
    lat: -36.685, lng: 174.740,
    notes: 'Sheltered reef break on the North Shore, inconsistent like the rest of this coast. Opens up in easterly/northerly swell; further from the Hibiscus Coast forecast point, so treat scores as indicative.',
    swellDirIdealDeg: [20, 100],
    swellHeightM: { minM: 0.3, idealMinM: 0.55, idealMaxM: 1.2, maxM: 2.0 },
    swellScale: 0.8,
    idealPeriodS: 9,
    offshoreDirDeg: 250,
    strongOffshoreKn: 18,
    tidePreference: 'any',
    tideStrength: 0,
  },
  {
    id: 'takapuna-reef',
    name: 'Takapuna Reef',
    lat: -36.787, lng: 174.773,
    notes: 'Urban reef in front of the Takapuna boat ramp. Needs a NE swell pushing through the Hauraki Gulf — flat most days, crowded and competitive when it fires, shallow uneven reef. Confident riders only.',
    // Surfnerd: swell N–E ideally NE, 0.6–2.4 m, W offshore,
    // low-to-mid tide. Gulf shadowing in swellScale.
    swellDirIdealDeg: [0, 90],
    swellHeightM: { minM: 0.4, idealMinM: 0.7, idealMaxM: 1.4, maxM: 2.2 },
    swellScale: 0.75,
    idealPeriodS: 10,
    offshoreDirDeg: 270,
    strongOffshoreKn: 18,
    tidePreference: 'low-mid',
    tideStrength: 0.6,
    // Channel point west of Rangitoto. Elevation audit 24 Dec
    // 2026: the point as first placed (174.85) sat on Rangitoto
    // at 109 m; 174.82 reads 0 m with the same model grid cell
    // and identical wind series, so scores are unchanged.
    forecastPoint: { lat: -36.79, lon: 174.82 },
    source: { label: 'Surfnerd — Takapuna Reef', url: 'https://www.surfnerd.com/surf-forecast/takapuna-reef' },
  },
];

// Coromandel surf-foil spots (beta, Jan 2027, Steven-requested):
// public surf guides, heights shifted down for foil like other
// locations. Sources (accessed 2 Jan 2027):
// - SurfCheck Tairua: E/NE swell, W/SW offshore, 0.8–2.5 m,
//   low-to-mid tide; harbour bar best outgoing tide, strong
//   currents, hollow/heavy above 1.5 m. surfcheck.nz/spots/tairua/
// - Spotfarer guides: Tairua/Pāuanui/Te Karo/Opoutere/Whiritoa
//   NNE–E swell, SSW–WNW offshore; Te Karo mid-high incoming,
//   Opoutere mid-high, Whiritoa low-mid incoming, Pāuanui low-mid.
// - Whangamatā Bar: NE swell (20–80°), 0.8–2.5 m, period 12 s+,
//   SW offshore, low tide 0.2–1 m, experienced only, harbour
//   currents (Strike Mission / CamJam / Spotfarer).
// - Waikato Regional Council surf breaks report: Opoutere NE/SW
//   mid tide, Onemana NE/W mid tide.
// Bar tide-current direction (outgoing/incoming) is not scored —
// model scores tide height only; notes carry the current warning.
export const COROMANDEL_SURF_SPOTS: SurfSpot[] = [
  {
    id: 'sailors-grave', name: 'Sailors Grave (Te Karo Bay)',
    lat: -36.964, lng: 175.853,
    notes: 'Sandy bay north of Tairua, powerful hollow peaks, right at south end, left at north. Unpatrolled, rocks at ends, heavy shorebreak on bigger swells near high tide. Guides: NNE–E swell, SW offshore, mid-to-high incoming tide.',
    swellDirIdealDeg: [20, 95],
    swellHeightM: { minM: 0.35, idealMinM: 0.6, idealMaxM: 1.3, maxM: 2.0 },
    swellScale: 1, idealPeriodS: 10, offshoreDirDeg: 245, strongOffshoreKn: 18,
    tidePreference: 'mid-high', tideStrength: 0.6,
    source: { label: 'Spotfarer — Te Karo Bay guide', url: 'https://spotfarer.com/new-zealand/waikato/tairua/te-karo-bay/guide' },
  },
  {
    id: 'tairua-ocean-beach', name: 'Tairua Ocean Beach',
    lat: -36.992, lng: 175.862,
    notes: 'Long sandy beach north of harbour mouth, peaks both ways, faces a little more north so a magnet for N/NE swell. Heavy hollow shorebreak above ~1.5 m; current pulls harder toward harbour (south) end. Guides: E/NE swell, W/SW offshore, low-to-mid tide (mid-high on big swells).',
    swellDirIdealDeg: [15, 95],
    swellHeightM: { minM: 0.35, idealMinM: 0.65, idealMaxM: 1.4, maxM: 2.2 },
    swellScale: 1.05, idealPeriodS: 10, offshoreDirDeg: 250, strongOffshoreKn: 18,
    tidePreference: 'low-mid', tideStrength: 0.5,
    source: { label: 'SurfCheck NZ — Tairua', url: 'https://surfcheck.nz/spots/tairua/' },
  },
  {
    id: 'tairua-pauanui-bar', name: 'Tairua / Pāuanui Bar',
    lat: -37.002, lng: 175.870,
    notes: 'Harbour-entrance bar between Tairua and Pāuanui — critical, fast hollow wave, experienced riders only. Fires best on outgoing tide but rip/current runs hard then; boat traffic and ferry cross the mouth. Watch it from headland before committing; stay clear if not confident in moving water.',
    swellDirIdealDeg: [20, 90],
    swellHeightM: { minM: 0.5, idealMinM: 0.8, idealMaxM: 1.5, maxM: 2.2 },
    swellScale: 1.1, idealPeriodS: 11, offshoreDirDeg: 260, strongOffshoreKn: 16,
    tidePreference: 'low', tideStrength: 0.8,
    source: { label: 'SurfCheck NZ — Tairua', url: 'https://surfcheck.nz/spots/tairua/' },
  },
  {
    id: 'pauanui-beach-surf', name: 'Pāuanui Beach',
    lat: -37.016, lng: 175.872,
    notes: 'Long straight white-sand beach, left off river mouth at north end, more sheltered right under Mt Pāuanui at south end (look there when big). Rips around banks any tide, patrolled area in summer. Guides: NNE–E swell, W offshore (SW–NW), low-to-mid / mid tide.',
    swellDirIdealDeg: [20, 95],
    swellHeightM: { minM: 0.3, idealMinM: 0.55, idealMaxM: 1.3, maxM: 2.0 },
    swellScale: 0.95, idealPeriodS: 10, offshoreDirDeg: 265, strongOffshoreKn: 18,
    tidePreference: 'low-mid', tideStrength: 0.45,
    source: { label: 'Surfnerd — Pāuanui', url: 'https://www.surfnerd.com/surf-forecast/pauanui' },
  },
  {
    id: 'opoutere-beach', name: 'Ōpoutere Beach',
    lat: -37.100, lng: 175.895,
    notes: 'Long quiet 5 km beach, peaks along its length, right-hand bar at Wharekawa mouth south end. Unpatrolled, powerful rips, strong tidal current at harbour mouth. Guides: NNE–E swell, SSW–WNW offshore, mid-to-high tide most reliable.',
    swellDirIdealDeg: [20, 95],
    swellHeightM: { minM: 0.3, idealMinM: 0.55, idealMaxM: 1.3, maxM: 2.0 },
    swellScale: 1, idealPeriodS: 10, offshoreDirDeg: 255, strongOffshoreKn: 18,
    tidePreference: 'mid-high', tideStrength: 0.4,
    source: { label: 'Spotfarer — Opoutere Beach guide', url: 'https://spotfarer.com/new-zealand/waikato/onemana/opoutere-beach/guide' },
  },
  {
    id: 'onemana-beach', name: 'Onemana Beach',
    lat: -37.150, lng: 175.883,
    notes: 'Curved golden-sand beach north of Whangamatā, several punchy hollow peaks, quieter than neighbours, patrolled in summer. Waikato surf report: NE swell, W offshore, mid tide.',
    swellDirIdealDeg: [25, 95],
    swellHeightM: { minM: 0.3, idealMinM: 0.55, idealMaxM: 1.25, maxM: 1.9 },
    swellScale: 0.95, idealPeriodS: 10, offshoreDirDeg: 270, strongOffshoreKn: 18,
    tidePreference: 'mid', tideStrength: 0.45,
    source: { label: 'Waikato Regional Council — Surf breaks of regional significance', url: 'https://www.waikatoregion.govt.nz/assets/WRC/TR201719.pdf' },
  },
  {
    id: 'whangamata-bar', name: 'Whangamatā Bar',
    lat: -37.198, lng: 175.885,
    notes: 'Harbour-mouth sandbar long left, steep drop into barrel section — experienced riders only, tight pack. Tidal flow through entrance makes paddle-out hard on big swell; keep boat channel clear. Guides: NE swell 20–80°, 0.8–2.5 m surf range, long period, SW/WNW offshore, low tide.',
    swellDirIdealDeg: [20, 80],
    swellHeightM: { minM: 0.5, idealMinM: 0.85, idealMaxM: 1.6, maxM: 2.3 },
    swellScale: 1.05, idealPeriodS: 12, offshoreDirDeg: 240, strongOffshoreKn: 16,
    tidePreference: 'low', tideStrength: 0.85,
    source: { label: 'Strike Mission — Whangamata Bar', url: 'https://www.strikemission.app/surf-spots/new-zealand/whangamata-bar-254' },
  },
  {
    id: 'whangamata-beach', name: 'Whangamatā Beach',
    lat: -37.212, lng: 175.875,
    notes: 'Long east-facing town beach, A-frame peaks spread along it, more room than the Bar, shorebreak close in on bigger days, rips around banks. Guides: NE–E swell, W/SW offshore, breaks through tide, low-to-mid / mid generally best.',
    swellDirIdealDeg: [25, 100],
    swellHeightM: { minM: 0.3, idealMinM: 0.55, idealMaxM: 1.3, maxM: 2.0 },
    swellScale: 1, idealPeriodS: 10, offshoreDirDeg: 250, strongOffshoreKn: 18,
    tidePreference: 'low-mid', tideStrength: 0.3,
    source: { label: 'Spotfarer — Whangamatā guide', url: 'https://spotfarer.com/new-zealand/waikato/whangamata/whangamata/guide' },
  },
  {
    id: 'whiritoa-beach', name: 'Whiritoa Beach',
    lat: -37.284, lng: 175.905,
    notes: 'Short steep sandy beach south of Whangamatā, needs little size to break, strong rips, heavy shorebreak at high tide / big swell. Guides: NNE–E swell, S–W offshore, low-to-mid incoming tide.',
    swellDirIdealDeg: [20, 95],
    swellHeightM: { minM: 0.25, idealMinM: 0.5, idealMaxM: 1.15, maxM: 1.8 },
    swellScale: 0.95, idealPeriodS: 10, offshoreDirDeg: 245, strongOffshoreKn: 18,
    tidePreference: 'low-mid', tideStrength: 0.55,
    source: { label: 'Spotfarer — Whiritoa Beach guide', url: 'https://spotfarer.com/new-zealand/waikato/whiritoa/whiritoa-beach/guide' },
  },
];
