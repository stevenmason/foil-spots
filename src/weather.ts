// Free data: Open-Meteo (no key; non-commercial free tier, CC BY 4.0).
// Weather: wind. Marine: swell/waves + modelled sea level for tide timing.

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
  seaLevelM: number;
  tide: 'incoming' | 'outgoing';
  hoursSinceLow: number;
  hoursSinceHigh: number;
  isDay: boolean; // sunrise-sunset at this location (Open-Meteo is_day)
}

// Open-Meteo hourly series as requested below (timeformat=unixtime, so
// `time` is unix seconds). Values can be null where the model has no
// data; `hourly` itself is optional because an error/partial body may
// omit it — fetchPoint's shape guard is what actually validates these,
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
    sea_level_height_msl: NumSeries;
  };
}

const HARBOUR = { lat: -37.65, lon: 176.18 };
const COAST = { lat: -37.62, lon: 176.25 };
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
// rely on before use (see fetchPoint), so a changed API surfaces as
// the clean load error rather than silently mistyped data.
async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { signal: timeoutSignal() });
  // Keep the message short: it is shown in the UI, and the full URL
  // (with coordinates) helps nobody there.
  if (!res.ok) throw new HttpError(res.status, `Open-Meteo request failed (${res.status})`);
  return res.json() as Promise<T>;
}

export async function fetchForecast(): Promise<{ harbour: Hour[]; coast: Hour[] }> {
  const [harbour, coast] = await Promise.all([fetchPoint(HARBOUR), fetchPoint(COAST)]);
  return { harbour, coast };
}

async function fetchPoint(p: { lat: number; lon: number }): Promise<Hour[]> {
  // timeformat=unixtime: Open-Meteo's default local-time strings carry no
  // offset, so `new Date(t)` would parse them in the *device's* timezone
  // and shift every hour for anyone outside NZ. Unix seconds are exact.
  const weatherUrl =
    `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}` +
    `&hourly=wind_speed_10m,wind_direction_10m,wind_gusts_10m,is_day&wind_speed_unit=kn` +
    `&timezone=${encodeURIComponent(TZ)}&forecast_days=4&past_days=1&timeformat=unixtime`;
  const marineUrl =
    `https://marine-api.open-meteo.com/v1/marine?latitude=${p.lat}&longitude=${p.lon}` +
    `&hourly=swell_wave_height,swell_wave_direction,swell_wave_period,secondary_swell_wave_height,secondary_swell_wave_direction,secondary_swell_wave_period,wind_wave_height,wind_wave_direction,wind_wave_period,sea_level_height_msl` +
    `&timezone=${encodeURIComponent(TZ)}&forecast_days=4&past_days=1&timeformat=unixtime`;
  const [w, m] = await Promise.all([
    getJson<WeatherResponse>(weatherUrl),
    getJson<MarineResponse>(marineUrl),
  ]);

  // A 200 with an unexpected shape (API change, partial response) should
  // surface as a clean load error with Retry, not a TypeError crash or
  // a board of NaNs.
  const isNumArray = (a: unknown): a is number[] => Array.isArray(a) && a.length > 0;
  const wh = w?.hourly;
  const mh = m?.hourly;
  if (!wh || !mh || !isNumArray(wh.time) || !isNumArray(wh.wind_speed_10m) ||
      !isNumArray(wh.wind_direction_10m) || !isNumArray(mh.time) ||
      !isNumArray(mh.sea_level_height_msl)) {
    throw new Error('Open-Meteo returned an unexpected response');
  }

  const times = wh.time;
  const sea = mh.sea_level_height_msl;
  // Marine and weather series should line up hour-for-hour, but don't
  // assume it: index marine rows by timestamp and look each hour up.
  const marineIdx = new Map<number, number>(mh.time.map((t, i) => [t, i]));

  // Tide extrema from modelled sea level.
  const extrema: { i: number; type: 'high' | 'low' }[] = [];
  for (let i = 1; i < sea.length - 1; i++) {
    // Nulls coerce to 0 in comparisons and sea level hovers near 0, so a
    // missing value could otherwise register as a false high/low.
    const [prevSea, curSea, nextSea] = [sea[i - 1], sea[i], sea[i + 1]];
    if (curSea == null || prevSea == null || nextSea == null) continue;
    if (curSea >= prevSea && curSea > nextSea) extrema.push({ i, type: 'high' });
    if (curSea <= prevSea && curSea < nextSea) extrema.push({ i, type: 'low' });
  }

  return times.map((t, i) => {
    // No marine row for this timestamp: leave swell/tide missing rather
    // than borrowing the same-index row, which may be a different hour.
    const mi = marineIdx.get(t);
    const prev = mi === undefined ? undefined : [...extrema].reverse().find((e) => e.i <= mi);
    const sinceLow = mi === undefined ? undefined : [...extrema].reverse().find((e) => e.i <= mi && e.type === 'low');
    const sinceHigh = mi === undefined ? undefined : [...extrema].reverse().find((e) => e.i <= mi && e.type === 'high');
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
      comp('primary', mh.swell_wave_height, mh.swell_wave_direction, mh.swell_wave_period),
      comp('secondary', mh.secondary_swell_wave_height, mh.secondary_swell_wave_direction, mh.secondary_swell_wave_period),
      comp('wind', mh.wind_wave_height, mh.wind_wave_direction, mh.wind_wave_period),
    ].filter((c): c is SwellComponent => c !== null && c.heightM > 0.02);
    return {
      swells,
      time: new Date(t * 1000),
      windKn: wh.wind_speed_10m[i] ?? 0,
      // Missing gust falls back to the wind speed, not 0 ("gusting 0 kn"
      // under a 20 kn wind reads as a bug, and gusts are >= wind).
      gustKn: wh.wind_gusts_10m[i] ?? wh.wind_speed_10m[i] ?? 0,
      windDir: wh.wind_direction_10m[i] ?? 0,
      swellM: mi === undefined ? 0 : mh.swell_wave_height[mi] ?? 0,
      swellDir: mi === undefined ? 0 : mh.swell_wave_direction[mi] ?? 0,
      swellPeriodS: mi === undefined ? 0 : mh.swell_wave_period[mi] ?? 0,
      seaLevelM: mi === undefined ? 0 : sea[mi] ?? 0,
      tide: prev?.type === 'low' ? 'incoming' : 'outgoing',
      hoursSinceLow: sinceLow && mi !== undefined ? mi - sinceLow.i : 99,
      hoursSinceHigh: sinceHigh && mi !== undefined ? mi - sinceHigh.i : 99,
      isDay: (wh.is_day?.[i] ?? 1) === 1,
    };
  });
}
