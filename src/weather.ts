// Free data: Open-Meteo (no key; non-commercial free tier, CC BY 4.0)
// for wind and swell. Tide is computed locally from LINZ harmonic
// constituents (src/tide.ts) — Open-Meteo's modelled sea level ran
// ~50 min early against LINZ predictions.
import { tideExtremaBetween, tideStateAt, type TideStation } from './tide';
import type { LocationConfig } from './locations';
import type { SurfSpot } from './surf-spots';
import type { ForecastPoint, Run } from './runs';
import { spotSlug, type Spot } from './pump-scoring';

export interface SwellComponent {
  kind: 'primary' | 'secondary' | 'wind';
  heightM: number;
  dir: number;
  periodS: number;
}

export interface Hour {
  swells: SwellComponent[];
  time: Date;
  windKn: number;
  gustKn: number;
  windDir: number; // degrees from
  swellM: number;
  swellDir: number;
  swellPeriodS: number;
  seaLevelM: number; // tide height, metres above local chart datum (LINZ harmonic)
  tide: 'incoming' | 'outgoing';
  hoursSinceLow: number;
  hoursSinceHigh: number;
  isDay: boolean; // sunrise-sunset at this location (Open-Meteo is_day)
}

// Open-Meteo hourly series as requested below (timeformat=unixtime, so
// `time` is unix seconds). Values can be null where the model has no
// data; `hourly` itself is optional because an error/partial body may
// omit it — buildHours' shape guard is what actually validates these,
// the types just stop `any` leaking past that boundary.
type NumSeries = (number | null)[];

interface WeatherResponse {
  hourly?: {
    time: number[];
    wind_speed_10m: NumSeries;
    wind_direction_10m: NumSeries;
    wind_gusts_10m: NumSeries;
    is_day?: NumSeries;
  };
}

interface MarineResponse {
  hourly?: {
    time: number[];
    swell_wave_height: NumSeries;
    swell_wave_direction: NumSeries;
    swell_wave_period: NumSeries;
    secondary_swell_wave_height: NumSeries;
    secondary_swell_wave_direction: NumSeries;
    secondary_swell_wave_period: NumSeries;
    wind_wave_height: NumSeries;
    wind_wave_direction: NumSeries;
    wind_wave_period: NumSeries;
  };
}

const TZ = 'Pacific/Auckland';

// Without a timeout a hung connection leaves "Loading forecast…" up
// forever (and the retry button never appears). Guarded: older Safari
// has no AbortSignal.timeout.
export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function timeoutSignal(ms = 15_000): AbortSignal | undefined {
  return typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
}

// The cast is the trust boundary: callers shape-guard the fields they
// rely on before use (see buildHours), so a changed API surfaces as
// the clean load error rather than silently mistyped data.
async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: timeoutSignal() });
  // Keep the message short: it is shown in the UI, and the full URL
  // (with coordinates) helps nobody there.
  if (!res.ok) throw new HttpError(res.status, `Open-Meteo request failed (${res.status})`);
  return res.json() as Promise<T>;
}

// One location's forecast: harbour + coast series, plus a series
// per surf spot / run that carries its own forecastPoint (Titahi
// Bay's west coast; Queenstown's north/central/south arms, where
// one point scored every arm from a sheltered mountain cell;
// Taupō's north/east/SE shores across a 28 km network).
// Extra points fetch in parallel inside the same shared query, so
// Best today / Surf / map all read them from the one cached
// result; points are deduped by coordinates, so Queenstown's
// 8 runs on 3 arm points (central = the Weather series) cost
// 3 weighted calls and Taupō's 8 runs on 4 area points
// (mid-lake = the Weather series) cost 4, batched into one
// HTTP request either way.
export interface ForecastData {
  harbour: Hour[];
  coast: Hour[];
  spotHours?: Record<string, Hour[]>;
  pumpHours?: Record<string, Hour[]>;
  runHours?: Record<string, Hour[]>;
}

// The series a surf spot is scored from: its own point's hours when
// it has one, else the location's coast series.
export function surfSpotHours(data: ForecastData, spot: SurfSpot): Hour[] {
  return data.spotHours?.[spot.id] ?? data.coast;
}

// The series a run is scored from: its own point's hours when it
// has one, else coast for coast runs and harbour for the rest
// (the pre-per-arm behaviour everywhere else).
export function pumpSpotHours(data: ForecastData, spot: Spot): Hour[] {
  return data.pumpHours?.[spotSlug(spot.name)] ?? data.harbour;
}

export function runHours(data: ForecastData, run: Run): Hour[] {
  return data.runHours?.[run.id] ?? (run.area === 'coast' ? data.coast : data.harbour);
}

export async function fetchForecast(loc: LocationConfig): Promise<ForecastData> {
  const ownSpots = loc.surfSpots.filter((s) => s.forecastPoint);
  const ownRuns = loc.runs.filter((r) => r.forecastPoint);
  const ownPump = loc.pumpSpots.filter((s) => s.forecastPoint);
  // Unique points across harbour/coast/spots/runs. A lake's
  // harbour and coast are the same point, and a run point equal
  // to it (Taupō crossing, Queenstown central) dedupes away.
  const points = new Map<string, ForecastPoint>();
  const key = (pt: ForecastPoint) => `${pt.lat},${pt.lon}`;
  for (const pt of [loc.harbourPoint, loc.coastPoint,
    ...ownSpots.map((s) => s.forecastPoint!),
    ...ownRuns.map((r) => r.forecastPoint!),
    ...ownPump.map((s) => s.forecastPoint!)]) {
    if (!points.has(key(pt))) points.set(key(pt), pt);
  }
  // Marine only where swell is actually read: the coast series,
  // surf spots with their own point, and coast runs with theirs.
  // Harbour/pump/lake series never name swell, so fetching marine
  // for the harbour point was a wasted weighted API call (and a
  // wasted HTTP request) at every sea location. Lakes: none.
  const marineKeys = new Set<string>();
  if (loc.tideStation) {
    marineKeys.add(key(loc.coastPoint));
    for (const s of ownSpots) marineKeys.add(key(s.forecastPoint!));
    for (const r of ownRuns) if (r.area === 'coast') marineKeys.add(key(r.forecastPoint!));
  }
  const fetched = await fetchPoints([...points.values()], marineKeys, key, loc.tideStation, loc.forecastModel);
  const series = (pt: ForecastPoint) => fetched.get(key(pt))!;
  return {
    harbour: series(loc.harbourPoint),
    coast: series(loc.coastPoint),
    ...(ownSpots.length ? {
      spotHours: Object.fromEntries(ownSpots.map((s) => [s.id, series(s.forecastPoint!)])),
    } : {}),
    ...(ownPump.length ? {
      pumpHours: Object.fromEntries(ownPump.map((s) => [spotSlug(s.name), series(s.forecastPoint!)])),
    } : {}),
    ...(ownRuns.length ? {
      runHours: Object.fromEntries(ownRuns.map((r) => [r.id, series(r.forecastPoint!)])),
    } : {}),
  };
}

// All points in ONE multi-location HTTP request per API (weather,
// plus marine where needed) instead of one request per point.
// Open-Meteo weights by location either way, so this saves round
// trips and connection churn, not weighted calls — the weighted
// saving is skipping marine where swell is never read (above)
// and the trimmed wind-particle grid (locations.ts).
async function fetchPoints(
  points: ForecastPoint[],
  marineKeys: Set<string>,
  key: (pt: ForecastPoint) => string,
  station: TideStation | null,
  model?: string,
): Promise<Map<string, Hour[]>> {
  const lats = (pts: ForecastPoint[]) => pts.map((p) => p.lat).join(',');
  const lons = (pts: ForecastPoint[]) => pts.map((p) => p.lon).join(',');
  // timeformat=unixtime: Open-Meteo's default local-time strings carry no
  // offset, so `new Date(t)` would parse them in the *device's* timezone
  // and shift every hour for anyone outside NZ. Unix seconds are exact.
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${lats(points)}&longitude=${lons(points)}` +
    `&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day&wind_speed_unit=kn` +
    `&timezone=${encodeURIComponent(TZ)}&forecast_days=4&past_days=1&timeformat=unixtime` +
    // Per-location model override (Queenstown ICON); absent keeps
    // Open-Meteo's best_match, byte-identical for other locations.
    (model ? `&models=${encodeURIComponent(model)}` : '');
  const marinePoints = points.filter((p) => marineKeys.has(key(p)));
  const marineUrl = marinePoints.length
    ? `https://marine-api.open-meteo.com/v1/marine?latitude=${lats(marinePoints)}&longitude=${lons(marinePoints)}` +
      `&hourly=swell_wave_height,swell_wave_direction,swell_wave_period,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period,wind_wave_height,wind_wave_direction,wind_wave_period` +
      `&timezone=${encodeURIComponent(TZ)}&forecast_days=4&past_days=1&timeformat=unixtime`
    : null;
  const asList = <T,>(data: T | T[], n: number): T[] => {
    const list = Array.isArray(data) ? data : [data];
    if (list.length !== n) throw new Error('Open-Meteo returned an unexpected response');
    return list;
  };
  const [weather, marine] = await Promise.all([
    getJson<WeatherResponse | WeatherResponse[]>(weatherUrl)
      .then((d) => asList(d, points.length)),
    marineUrl
      ? getJson<MarineResponse | MarineResponse[]>(marineUrl)
        .then((d) => asList(d, marinePoints.length))
      : Promise.resolve<MarineResponse[]>([]),
  ]);
  const marineByKey = new Map(marinePoints.map((p, i) => [key(p), marine[i]]));
  return new Map(points.map((p, i) => [
    key(p),
    buildHours(weather[i], marineByKey.get(key(p)), station, marineKeys.has(key(p))),
  ]));
}

function buildHours(
  w: WeatherResponse,
  m: MarineResponse | undefined,
  station: TideStation | null,
  expectMarine: boolean,
): Hour[] {
  // A 200 with an unexpected shape (API change, partial response) should
  // surface as a clean load error with Retry, not a TypeError crash or
  // a board of NaNs.
  const isNumArray = (a: unknown): a is number[] => Array.isArray(a) && a.length > 0;
  const wh = w?.hourly;
  const mh = m?.hourly;
  if (!wh || !isNumArray(wh.time) || !isNumArray(wh.wind_speed_10m) ||
      !isNumArray(wh.wind_direction_10m) || (expectMarine && (!mh || !isNumArray(mh.time)))) {
    throw new Error('Open-Meteo returned an unexpected response');
  }
  const times = wh.time;
  // Marine and weather series should line up hour-for-hour, but don't
  // assume it: index marine rows by timestamp and look each hour up.
  const marineIdx = new Map<number, number>((mh?.time ?? []).map((t, i) => [t, i]));
  // Harmonic tide extrema bracketing the whole series (±14 h so the
  // first/last hours still have a previous high and low), computed
  // once and shared by every hour's tide state.
  const extrema = station ? tideExtremaBetween(
    new Date((times[0] - 14 * 3600) * 1000),
    new Date((times[times.length - 1] + 14 * 3600) * 1000),
    station,
  ) : [];

  return times.map((t, i) => {
    // No marine row for this timestamp: leave swell missing rather
    // than borrowing the same-index row, which may be a different hour.
    const mi = marineIdx.get(t);
    // No tide at a lake: the 99/99 unknown sentinel, so tideKnown()
    // is false and nothing downstream names a tide.
    const tide = station
      ? tideStateAt(new Date(t * 1000), extrema, station)
      : { heightM: 0, tide: 'incoming' as const, hoursSinceLow: 99, hoursSinceHigh: 99 };
    // Drop a component with no direction rather than defaulting to 0°:
    // a fake northerly swell would be displayed as fact and penalised
    // in coast scoring as misaligned.
    const comp = (
      kind: SwellComponent['kind'],
      h: NumSeries | undefined,
      d: NumSeries | undefined,
      period: NumSeries | undefined,
    ): SwellComponent | null => {
      if (mi === undefined) return null;
      const heightM = h?.[mi];
      const dir = d?.[mi];
      if (heightM == null || dir == null) return null;
      return { kind, heightM, dir, periodS: period?.[mi] ?? 0 };
    };
    const swells = [
      comp('primary', mh?.swell_wave_height, mh?.swell_wave_direction, mh?.swell_wave_period),
      comp('secondary', mh?.secondary_swell_wave_height, mh?.secondary_swell_wave_direction, mh?.secondary_swell_wave_period),
      comp('wind', mh?.wind_wave_height, mh?.wind_wave_direction, mh?.wind_wave_period),
    ].filter((c): c is SwellComponent => c !== null && c.heightM > 0.02);
    return {
      swells,
      time: new Date(t * 1000),
      windKn: wh.wind_speed_10m[i] ?? 0,
      // Missing gust falls back to the wind speed, not 0 ("gusting 0 kn"
      // under a 20 kn wind reads as a bug, and gusts are >= wind).
      gustKn: wh.wind_gusts_10m[i] ?? wh.wind_speed_10m[i] ?? 0,
      windDir: wh.wind_direction_10m[i] ?? 0,
      swellM: mi === undefined ? 0 : mh?.swell_wave_height[mi] ?? 0,
      swellDir: mi === undefined ? 0 : mh?.swell_wave_direction[mi] ?? 0,
      swellPeriodS: mi === undefined ? 0 : mh?.swell_wave_period[mi] ?? 0,
      seaLevelM: tide.heightM,
      tide: tide.tide,
      hoursSinceLow: tide.hoursSinceLow,
      hoursSinceHigh: tide.hoursSinceHigh,
      isDay: (wh.is_day?.[i] ?? 1) === 1,
    };
  });
}
