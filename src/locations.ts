// Location configuration: everything that differs between locations
// in one place — forecast points, tide station, runs,
// spots, map framing. Pages/components take a LocationConfig and
// stay location-agnostic; adding a location is a new entry here
// (routes, cards and map options all derive from LOCATIONS).
import { RUNS, WELLINGTON_RUNS, AUCKLAND_RUNS, TAUPO_RUNS, QUEENSTOWN_RUNS, COROMANDEL_RUNS, type Run } from './runs';
import { SURF_SPOTS, WELLINGTON_SURF_SPOTS, AUCKLAND_SURF_SPOTS, type SurfSpot } from './surf-spots';
import { SPOTS, AUCKLAND_PUMP_SPOTS, type Spot } from './pump-scoring';
import type { TideStation } from './tide';

// Live harbour data, as data: 'readings' locations fetch and show
// station readings in the Weather card (Tauranga, via Windicator);
// 'link' locations cannot — Wellington's CentrePort stations sit
// behind a Grafana dashboard with no CORS headers and terms that
// require approval to reproduce (checked 25 Dec 2026) — so the
// card instead says which station to trust per run and links out.
// href is the verdict-row "Live harbour data ↗" target either way;
// cacheBust stamps the click time on an image the source
// regenerates at a fixed URL, so "live" cannot serve a cached copy.
// Absent = no live card and no verdict link.
export interface LiveHarbourGuidance {
  run: string;
  station: string;
  note?: string;
}
export type LiveHarbour =
  | { kind: 'readings'; href: string; cacheBust?: boolean; cardLinkLabel: string }
  | {
      kind: 'link'; href: string; cacheBust?: boolean;
      label: string; subline: string;
      guidance: LiveHarbourGuidance[]; caution: string;
    };

export interface MapFocus {
  id: string;
  label: string;
  // Null bounds = fit everything shown (the All focus).
  bounds: [[number, number], [number, number]] | null;
}

export interface LocationConfig {
  slug: string;
  name: string;
  region: string;
  // Open-Meteo points: harbour (wind for harbour runs/pump/weather)
  // and coast (swell for coast runs/surf).
  harbourPoint: { lat: number; lon: number };
  coastPoint: { lat: number; lon: number };
  // Open-Meteo model override (models= param). Absent = best_match.
  // Queenstown uses ICON: it showed the strongest afternoon thermal
  // build and channelled directions on Wakatipu and sat closest to
  // airport actuals (24 Dec 2026 investigation). Per-location data,
  // so no slug branch decides the model.
  forecastModel?: string;
  // Label for the harbour/Weather series where one point does not
  // speak for the whole location (Queenstown: Frankton, central arm;
  // runs are scored per arm from their own points).
  weatherPointLabel?: string;
  // Footer sentence explaining that the Weather series is one
  // point while runs score from their own area points.
  weatherSeriesNote?: string;
  // Null at a lake (Taupō): no tide exists, so no tide is fetched,
  // scored or named anywhere for the location.
  tideStation: TideStation | null;
  // Approx highest astronomical tide, metres above chart datum —
  // scales tide-height displays/preferences to the local range.
  tideHatM: number;
  runs: Run[];
  surfSpots: SurfSpot[];
  // Empty = no dock-start spots known yet (Wellington): the
  // discipline shows as coming later and the map Show control
  // omits Pump.
  pumpSpots: Spot[];
  liveHarbour?: LiveHarbour;
  downwindNote: string; // footer provenance for the run scores
  mapCentre: [number, number];
  // Optional map focus presets for locations spanning several
  // distinct areas (Auckland: Leigh to Hobsonville is ~70 km, so
  // fit-everything makes the Hibiscus cluster unreadable on a
  // phone — Steven's screenshot, 26 Dec 2026). Data, not a slug
  // branch: UnifiedMap renders the segmented control only where
  // focuses exist, defaults to defaultMapFocus, and ?focus=
  // deep-links the rest. Focus only frames the map; every run
  // stays drawn and tappable.
  mapFocuses?: MapFocus[];
  defaultMapFocus?: string;
  // Wind-particle grid: the original ~0.08-0.1 degree spacing
  // (~9-11 km) retained over the runs/spots bounding box, with
  // outer rows/columns that only covered empty map margin
  // dropped (12-30 points vs 25-42 originally). A coarser
  // 15-20 km grid was tried 24 Dec 2026 and rejected: the map
  // was working nicely and local detail around runs/spots is
  // the point of the layer. Open-Meteo weights every grid
  // point as an API call, so trimming the margin is the saving
  // that does not cost detail where anyone foils; outside the
  // grid particles clamp to the edge wind. A locations test
  // pins coverage + spacing so this cannot silently coarsen.
  windGridLats: number[];
  windGridLons: number[];
  // Open-Meteo cell_selection for the particle grid. Default
  // ('land') drags near-coast grid points onto inland cells;
  // Coromandel's grid columns at 175.85/175.95 mostly snapped to
  // the same land cells (up to 250 m), so particles over the runs
  // showed land-sheltered wind ~20% slower than the ocean column
  // (25 Dec 2026 QA, one batched check). 'sea' snaps them to the
  // nearest ocean cell instead. Never set at a lake — the nearest
  // sea cell is the actual ocean.
  windGridCellSelection?: 'sea';
  // Approximate water polygon clipping the swell wavefronts.
  swellMask: [number, number][];
}

// Area wording from the areas actually present, shared by the
// location page and the NotFound list so the two cannot drift:
// Coromandel is all coast, which a coast-implies-harbour shortcut
// misnamed "harbour & coast" on one of them (25 Dec 2026 QA).
export function runAreaLabel(runs: Run[]): string {
  const has = (a: Run['area']) => runs.some((r) => r.area === a);
  return has('lake') ? 'lake'
    : has('harbour') && has('coast') ? 'harbour & coast'
    : has('coast') ? 'coast' : 'harbour';
}

export const TAURANGA: LocationConfig = {
  slug: 'tauranga',
  name: 'Tauranga',
  region: 'Bay of Plenty, NZ',
  harbourPoint: { lat: -37.65, lon: 176.18 },
  coastPoint: { lat: -37.62, lon: 176.25 },
  tideStation: 'tauranga',
  tideHatM: 2.2,
  runs: RUNS,
  surfSpots: SURF_SPOTS,
  pumpSpots: SPOTS,
  liveHarbour: {
    kind: 'readings',
    href: 'https://www.port-tauranga.co.nz/cameras/potsum.jpg',
    cacheBust: true,
    cardLinkLabel: 'Tauranga harbour data ↗',
  },
  downwindNote: 'Scores are estimates from the Tauranga DW Spot Guide — tune them against your sessions.',
  mapCentre: [-37.68, 176.25],
  windGridLats: [-37.53, -37.61, -37.69, -37.77, -37.85],
  windGridLons: [176.0, 176.1, 176.2, 176.3, 176.4, 176.5],
  swellMask: [
    [-37.30, 175.80], [-37.30, 176.95], [-37.95, 176.95], [-37.85, 176.60], [-37.80, 176.50],
    [-37.76, 176.45], [-37.73, 176.36], [-37.70, 176.29], [-37.665, 176.24],
    [-37.645, 176.20], [-37.63, 176.185], [-37.625, 176.17], [-37.64, 176.16],
    [-37.655, 176.165], [-37.67, 176.17], [-37.69, 176.165], [-37.695, 176.15],
    [-37.68, 176.12], [-37.66, 176.10], [-37.64, 176.12], [-37.63, 176.14],
    [-37.615, 176.13], [-37.60, 176.10], [-37.58, 176.02], [-37.50, 175.90], [-37.30, 175.80],
  ],
};

export const WELLINGTON: LocationConfig = {
  slug: 'wellington',
  name: 'Wellington',
  region: 'Wellington, NZ',
  // Harbour point mid-harbour; coast point off the south coast
  // (Lyall Bay/Breaker Bay swell). Titahi Bay carries its own
  // west-coast point in surf-spots.ts.
  harbourPoint: { lat: -41.28, lon: 174.85 },
  coastPoint: { lat: -41.36, lon: 174.79 },
  tideStation: 'wellington',
  tideHatM: 1.95,
  runs: WELLINGTON_RUNS,
  surfSpots: WELLINGTON_SURF_SPOTS,
  pumpSpots: [],
  // CentrePort readings cannot be fetched in-app (see LiveHarbour
  // above), so: per-run station guidance + link out, no fetch.
  liveHarbour: {
    kind: 'link',
    href: 'https://www.centreport.co.nz/home/weather',
    label: 'CentrePort Wellington Harbour weather ↗',
    subline: 'CentrePort live stations — which one to trust per run',
    guidance: [
      { run: 'Kau Bay → Seatoun', station: 'Front Lead' },
      { run: 'Petone → Eastbourne', station: 'Seaview', note: 'Check Front Lead / Burnham Wharf for build down the run' },
      { run: 'Eastbourne → Petone (southerly)', station: 'Seaview', note: 'Front Lead for the exposed start' },
      { run: 'Petone → Seatoun', station: 'Seaview → Front Lead', note: 'One station only: Front Lead' },
    ],
    caution: 'Crane B (~86 m crane) and Baring Head (~80 m) read high — treat as an upper bound, not water-level wind.',
  },
  downwindNote: 'Scores are beta estimates from public Wellington run guides — tune them against your sessions.',
  mapCentre: [-41.29, 174.85],
  windGridLats: [-41.05, -41.15, -41.25, -41.35],
  windGridLons: [174.75, 174.85, 174.95],
  // Rough water outline: Cook Strait + harbour + south coast.
  swellMask: [
    [-41.00, 174.50], [-41.00, 175.30], [-41.85, 175.30], [-41.85, 174.40],
    [-41.50, 174.55], [-41.38, 174.68], [-41.345, 174.76], [-41.335, 174.82],
    [-41.32, 174.845], [-41.29, 174.905], [-41.21, 174.90], [-41.20, 174.83],
    [-41.24, 174.80], [-41.29, 174.78], [-41.33, 174.74], [-41.42, 174.62],
    [-41.50, 174.55],
  ],
};

export const AUCKLAND: LocationConfig = {
  slug: 'auckland',
  name: 'Auckland',
  region: 'Auckland, NZ',
  // Harbour point in the Waitematā (inner-harbour run, weather,
  // Ōkahu/Ōrākei/Westhaven pump wind); coast point off the
  // Hibiscus Coast (Whangaparāoa runs, Orewa/Hatfields/Long Bay
  // swell, Manly pump wind). Takapuna Reef, Lake Pupuke and the
  // upper-harbour pump spots carry their own points — Auckland
  // spans ~35 km of coast, so one point would mislead somewhere.
  harbourPoint: { lat: -36.84, lon: 174.78 },
  coastPoint: { lat: -36.60, lon: 174.78 },
  tideStation: 'auckland',
  tideHatM: 3.74, // LINZ standard-port HAT, Auckland
  runs: AUCKLAND_RUNS,
  surfSpots: AUCKLAND_SURF_SPOTS,
  pumpSpots: AUCKLAND_PUMP_SPOTS,
  downwindNote: 'Scores are beta estimates from public Auckland run guides and local rider evidence — tune them against your sessions. North Auckland runs score from Leigh/Omaha and outer-Gulf forecast points.',
  mapCentre: [-36.64, 174.80],
  // Default Hibiscus: 8 of 13 runs live there; North and Harbour
  // are one tap away on the visible focus control, All restores
  // the full Leigh-to-Hobsonville span.
  defaultMapFocus: 'hibiscus',
  mapFocuses: [
    { id: 'all', label: 'All', bounds: null },
    { id: 'north', label: 'North', bounds: [[-36.56, 174.68], [-36.26, 174.98]] },
    { id: 'hibiscus', label: 'Hibiscus', bounds: [[-36.72, 174.68], [-36.50, 174.92]] },
    { id: 'harbour', label: 'Harbour', bounds: [[-36.88, 174.62], [-36.74, 174.86]] },
  ],
  // Extended north/east 26 Dec 2026 for the North Auckland runs
  // (Leigh to Takapuna); the 174.55 column only covered empty
  // margin west of Hobsonville and was dropped to offset it.
  windGridLats: [-36.25, -36.35, -36.45, -36.55, -36.65, -36.75, -36.85, -36.95],
  windGridLons: [174.63, 174.71, 174.79, 174.87, 174.95],
  // Rough water outline: Hauraki Gulf + Waitematā, clipped at the
  // North Shore / Hibiscus Coast shoreline (approximate).
  swellMask: [
    [-36.20, 174.75], [-36.20, 175.20], [-37.10, 175.20], [-37.05, 174.95],
    [-36.92, 174.88], [-36.86, 174.86], [-36.845, 174.82], [-36.84, 174.76],
    [-36.82, 174.70], [-36.80, 174.64], [-36.78, 174.72], [-36.79, 174.77],
    [-36.76, 174.76], [-36.72, 174.745], [-36.685, 174.74], [-36.65, 174.71],
    [-36.62, 174.695], [-36.60, 174.72], [-36.595, 174.80], [-36.57, 174.80],
    [-36.55, 174.72], [-36.50, 174.72], [-36.45, 174.75], [-36.40, 174.78],
    [-36.38, 174.83], [-36.36, 174.87], [-36.32, 174.82], [-36.28, 174.82],
    [-36.20, 174.75],
  ],
};

export const TAUPO: LocationConfig = {
  slug: 'taupo',
  name: 'Taupō',
  region: 'Lake Taupō, Waikato, NZ',
  // Weather/harbour series = mid-lake (also the crossing run's
  // point). Other runs carry per-area points (runs.ts TP_NORTH/
  // EAST/SE): the network spans ~28 km, so one point scored the
  // north and SE shores from the same wind. Best_match model —
  // no ICON override (unvalidated at Taupō).
  harbourPoint: { lat: -38.80, lon: 175.97 },
  coastPoint: { lat: -38.80, lon: 175.97 },
  weatherPointLabel: 'Mid-lake',
  weatherSeriesNote: 'Wind above is the mid-lake series; downwind runs are scored per area (north / east shore / south-east, crossing mid-lake), and lake-breeze wind can differ from shore to shore — check live wind before you go.',
  tideStation: null,
  tideHatM: 0, // no tide at a lake; never displayed (guarded by tideStation)
  runs: TAUPO_RUNS,
  // No surf on a lake and no documented dock-start spots: both
  // disciplines show as coming later, with no routes (App.tsx).
  surfSpots: [],
  pumpSpots: [],
  downwindNote: 'Scores are beta estimates — runs labelled unconfirmed are inferred from public spot guides and lake geography, not logged local runs; tune them against your sessions. Wind is modelled per area (north / east shore / south-east; the crossing mid-lake), and lake-breeze wind can differ from shore to shore — check live wind before you go.',
  mapCentre: [-38.79, 175.99],
  windGridLats: [-38.65, -38.75, -38.85, -38.95],
  windGridLons: [175.65, 175.75, 175.85, 175.95, 176.05, 176.15],
  swellMask: [], // no ocean swell layer on a lake
};

export const QUEENSTOWN: LocationConfig = {
  slug: 'queenstown',
  name: 'Queenstown',
  region: 'Lake Wakatipu, Otago, NZ',
  // Weather/harbour series = Frankton (central arm). Runs carry
  // their own per-arm points (runs.ts QT_NORTH/CENTRAL/SOUTH):
  // the previous single mid-lake point snapped to an 827 m
  // mountain cell and scored every arm from near-calm.
  harbourPoint: { lat: -45.025, lon: 168.720 },
  coastPoint: { lat: -45.025, lon: 168.720 },
  forecastModel: 'icon_seamless',
  weatherPointLabel: 'Frankton · central arm',
  weatherSeriesNote: 'Wind above is the Frankton · central arm series; downwind runs are scored per arm, and lake thermals can be stronger than forecast on hot afternoons — check live wind before you go.',
  tideStation: null,
  tideHatM: 0,
  runs: QUEENSTOWN_RUNS,
  surfSpots: [],
  pumpSpots: [],
  downwindNote: 'Scores are beta estimates from logged runs and public guides. Wind is modelled per arm (north/central/south) with the ICON model, which picks up some afternoon thermal build — but lake thermals are local and can be stronger than forecast on hot afternoons, especially up the north arm and at Kingston. Check live wind before you go.',
  mapCentre: [-45.0, 168.55],
  windGridLats: [-44.8, -44.9, -45.0, -45.1, -45.2],
  windGridLons: [168.3, 168.4, 168.5, 168.6, 168.7, 168.8],
  swellMask: [],
};

export const COROMANDEL: LocationConfig = {
  slug: 'coromandel',
  name: 'Coromandel',
  region: 'Coromandel Peninsula, Waikato, NZ',
  // One offshore coast point for the whole Tairua–Whiritoa coast:
  // requested -37.15, 176.05 snaps to a 0 m ocean cell (checked
  // 25 Dec 2026; a point at 175.95 snapped west onto a 66 m land
  // cell). Harbour and coast are the same point — every run is a
  // coast run — so the fetch dedupes to one series.
  harbourPoint: { lat: -37.15, lon: 176.05 },
  coastPoint: { lat: -37.15, lon: 176.05 },
  // Tairua/Pāuanui/Whangamatā are LINZ secondary ports worked
  // from Tauranga (standard port); high waters sit within about
  // 10 minutes of Tauranga's, low waters up to ~18 minutes later
  // at the Tairua end (checked 25 Dec 2026), and coast-run
  // scoring ignores tide, so the Tauranga harmonic series is
  // shown with that caveat in the Weather footer.
  tideStation: 'tauranga',
  tideHatM: 2.2,
  runs: COROMANDEL_RUNS,
  // No surf-foil or dock-start spots documented yet: both show
  // as coming later, with no routes (App.tsx).
  surfSpots: [],
  pumpSpots: [],
  downwindNote: 'Scores are beta estimates — the long Tairua lines and Onemana → Whangamatā are logged runs, runs labelled unconfirmed are inferred beach-length and beach-to-beach segments; tune them against your sessions.',
  weatherSeriesNote: 'Tide is the Tauranga standard-port series; Tairua, Pāuanui and Whangamatā are LINZ secondary ports — high water within about 10 minutes of Tauranga\'s, low water up to about 18 minutes later at the Tairua end — and the heights shown are Tauranga\'s, so treat them as approximate here.',
  mapCentre: [-37.14, 175.92],
  windGridLats: [-36.95, -37.05, -37.15, -37.25, -37.35],
  windGridLons: [175.85, 175.95, 176.05],
  windGridCellSelection: 'sea',
  // Rough water outline: Pacific east of the Tairua–Whiritoa coast.
  swellMask: [
    [-36.85, 175.95], [-36.85, 176.40], [-37.50, 176.40], [-37.50, 176.00],
    [-37.38, 175.95], [-37.30, 175.925], [-37.24, 175.90], [-37.20, 175.885],
    [-37.15, 175.885], [-37.10, 175.895], [-37.04, 175.89], [-36.99, 175.87],
    [-36.92, 175.85], [-36.85, 175.95],
  ],
};

export const LOCATIONS: LocationConfig[] = [TAURANGA, WELLINGTON, AUCKLAND, TAUPO, QUEENSTOWN, COROMANDEL];

