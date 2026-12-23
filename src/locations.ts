// Location configuration: everything that differs between locations
// in one place — forecast points, tide station, runs,
// spots, map framing. Pages/components take a LocationConfig and
// stay location-agnostic; adding a location is a new entry here
// (routes, cards and map options all derive from LOCATIONS).
import { RUNS, WELLINGTON_RUNS, AUCKLAND_RUNS, TAUPO_RUNS, QUEENSTOWN_RUNS, type Run } from './runs';
import { SURF_SPOTS, WELLINGTON_SURF_SPOTS, AUCKLAND_SURF_SPOTS, type SurfSpot } from './surf-spots';
import { SPOTS, AUCKLAND_PUMP_SPOTS, type Spot } from './pump-scoring';
import type { TideStation } from './tide';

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
  // Port of Tauranga live harbour readings card (Windicator).
  liveHarbour: boolean;
  downwindNote: string; // footer provenance for the run scores
  mapCentre: [number, number];
  // Wind-particle grid, deliberately coarse (~15-20 km spacing,
  // 9-16 points): Open-Meteo weights every grid point as an API
  // call, and the old ~10 km grids (25-42 points) cost ~10x the
  // scored forecast per map open for a decorative layer the
  // model (~11 km cells) could not resolve anyway. Particles
  // bilinearly interpolate, so the field stays smooth.
  windGridLats: number[];
  windGridLons: number[];
  // Approximate water polygon clipping the swell wavefronts.
  swellMask: [number, number][];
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
  liveHarbour: true,
  downwindNote: 'Scores are estimates from the Tauranga DW Spot Guide — tune them against your sessions.',
  mapCentre: [-37.68, 176.25],
  windGridLats: [-37.45, -37.583, -37.717, -37.85],
  windGridLons: [176.0, 176.2, 176.4, 176.6],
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
  liveHarbour: false,
  downwindNote: 'Scores are beta estimates from public Wellington run guides — tune them against your sessions.',
  mapCentre: [-41.29, 174.85],
  windGridLats: [-41.05, -41.25, -41.45],
  windGridLons: [174.65, 174.85, 175.05],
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
  // Lake Pupuke pump wind); coast point off the Hibiscus Coast
  // (Whangaparāoa runs, Orewa/Hatfields/Long Bay swell). Takapuna
  // Reef carries its own Gulf point in surf-spots.ts — Auckland
  // spans ~35 km of coast, so one point would mislead somewhere.
  harbourPoint: { lat: -36.84, lon: 174.78 },
  coastPoint: { lat: -36.60, lon: 174.78 },
  tideStation: 'auckland',
  tideHatM: 3.74, // LINZ standard-port HAT, Auckland
  runs: AUCKLAND_RUNS,
  surfSpots: AUCKLAND_SURF_SPOTS,
  pumpSpots: AUCKLAND_PUMP_SPOTS,
  liveHarbour: false,
  downwindNote: 'Scores are beta estimates from public Auckland run guides — tune them against your sessions.',
  mapCentre: [-36.72, 174.76],
  windGridLats: [-36.50, -36.667, -36.833, -37.00],
  windGridLons: [174.55, 174.717, 174.883, 175.05],
  // Rough water outline: Hauraki Gulf + Waitematā, clipped at the
  // North Shore / Hibiscus Coast shoreline (approximate).
  swellMask: [
    [-36.40, 174.60], [-36.40, 175.20], [-37.10, 175.20], [-37.05, 174.95],
    [-36.92, 174.88], [-36.86, 174.86], [-36.845, 174.82], [-36.84, 174.76],
    [-36.82, 174.70], [-36.80, 174.64], [-36.78, 174.72], [-36.79, 174.77],
    [-36.76, 174.76], [-36.72, 174.745], [-36.685, 174.74], [-36.65, 174.71],
    [-36.62, 174.695], [-36.60, 174.72], [-36.595, 174.80], [-36.57, 174.80],
    [-36.55, 174.72], [-36.50, 174.68], [-36.40, 174.60],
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
  liveHarbour: false,
  downwindNote: 'Scores are beta estimates — runs labelled unconfirmed are inferred from public spot guides and lake geography, not logged local runs; tune them against your sessions. Wind is modelled per area (north / east shore / south-east; the crossing mid-lake), and lake-breeze wind can differ from shore to shore — check live wind before you go.',
  mapCentre: [-38.79, 175.99],
  windGridLats: [-38.55, -38.717, -38.883, -39.05],
  windGridLons: [175.65, 175.85, 176.05, 176.25],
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
  liveHarbour: false,
  downwindNote: 'Scores are beta estimates from logged runs and public guides. Wind is modelled per arm (north/central/south) with the ICON model, which picks up some afternoon thermal build — but lake thermals are local and can be stronger than forecast on hot afternoons, especially up the north arm and at Kingston. Check live wind before you go.',
  mapCentre: [-45.0, 168.55],
  windGridLats: [-44.8, -44.967, -45.133, -45.3],
  windGridLons: [168.3, 168.467, 168.633, 168.8],
  swellMask: [],
};

export const LOCATIONS: LocationConfig[] = [TAURANGA, WELLINGTON, AUCKLAND, TAUPO, QUEENSTOWN];
