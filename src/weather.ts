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

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { signal: timeoutSignal() });
  // Keep the message short: it is shown in the UI, and the full URL
  // (with coordinates) helps nobody there.
  if (!res.ok) throw new HttpError(res.status, `Open-Meteo request failed (${res.status})`);
  return res.json();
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
  const [w, m] = await Promise.all([getJson(weatherUrl), getJson(marineUrl)]);

  // A 200 with an unexpected shape (API change, partial response) should
  // surface as a clean load error with Retry, not a TypeError crash or
  // a board of NaNs.
  const isNumArray = (a: any) => Array.isArray(a) && a.length > 0;
  if (!isNumArray(w?.hourly?.time) || !isNumArray(w.hourly.wind_speed_10m) ||
      !isNumArray(w.hourly.wind_direction_10m) || !isNumArray(m?.hourly?.time) ||
      !isNumArray(m.hourly.sea_level_height_msl)) {
    throw new Error('Open-Meteo returned an unexpected response');
  }

  const times: number[] = w.hourly.time;
  const sea: number[] = m.hourly.sea_level_height_msl;
  // Marine and weather series should line up hour-for-hour, but don't
  // assume it: index marine rows by timestamp and look each hour up.
  const marineIdx = new Map<number, number>((m.hourly.time as number[]).map((t, i) => [t, i]));

  // Tide extrema from modelled sea level.
  const extrema: { i: number; type: 'high' | 'low' }[] = [];
  for (let i = 1; i < sea.length - 1; i++) {
    // Nulls coerce to 0 in comparisons and sea level hovers near 0, so a
    // missing value could otherwise register as a false high/low.
    if (sea[i] == null || sea[i - 1] == null || sea[i + 1] == null) continue;
    if (sea[i] >= sea[i - 1] && sea[i] > sea[i + 1]) extrema.push({ i, type: 'high' });
    if (sea[i] <= sea[i - 1] && sea[i] < sea[i + 1]) extrema.push({ i, type: 'low' });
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
    const comp = (kind: SwellComponent['kind'], h: any, d: any, p: any): SwellComponent | null =>
      mi === undefined || h?.[mi] == null || d?.[mi] == null
        ? null
        : { kind, heightM: h[mi], dir: d[mi], periodS: p?.[mi] ?? 0 };
    const swells = [
      comp('primary', m.hourly.swell_wave_height, m.hourly.swell_wave_direction, m.hourly.swell_wave_period),
      comp('secondary', m.hourly.secondary_swell_wave_height, m.hourly.secondary_swell_wave_direction, m.hourly.secondary_swell_wave_period),
      comp('wind', m.hourly.wind_wave_height, m.hourly.wind_wave_direction, m.hourly.wind_wave_period),
    ].filter((c): c is SwellComponent => c !== null && c.heightM > 0.02);
    return {
      swells,
      time: new Date(t * 1000),
      windKn: w.hourly.wind_speed_10m[i] ?? 0,
      // Missing gust falls back to the wind speed, not 0 ("gusting 0 kn"
      // under a 20 kn wind reads as a bug, and gusts are >= wind).
      gustKn: w.hourly.wind_gusts_10m[i] ?? w.hourly.wind_speed_10m[i] ?? 0,
      windDir: w.hourly.wind_direction_10m[i] ?? 0,
      swellM: mi === undefined ? 0 : m.hourly.swell_wave_height[mi] ?? 0,
      swellDir: mi === undefined ? 0 : m.hourly.swell_wave_direction[mi] ?? 0,
      swellPeriodS: mi === undefined ? 0 : m.hourly.swell_wave_period[mi] ?? 0,
      seaLevelM: mi === undefined ? 0 : sea[mi] ?? 0,
      tide: prev?.type === 'low' ? 'incoming' : 'outgoing',
      hoursSinceLow: sinceLow && mi !== undefined ? mi - sinceLow.i : 99,
      hoursSinceHigh: sinceHigh && mi !== undefined ? mi - sinceHigh.i : 99,
      isDay: (w.hourly.is_day?.[i] ?? 1) === 1,
    };
  });
}
