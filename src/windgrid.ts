// Gridded wind field for particle animation. One multi-location Open-Meteo
// request; cached/persisted via TanStack Query like the main forecast.
// Model resolution is ~9km, so the grid is coarse — particles are bilinearly
// interpolated between points for a smooth field.

import { timeoutSignal, HttpError } from './weather';
import type { LocationConfig } from './locations';

export interface WindGrid {
  lats: number[];
  lons: number[];
  times: number[]; // epoch ms per hour (unixtime, so device timezone can't shift it)
  // u/v components (kn, blowing toward east/north) per point per hour
  u: number[][][]; // [latIdx][lonIdx][hourIdx]
  v: number[][][];
}

// One location's slice of the multi-location Open-Meteo response
// (timeformat=unixtime). `hourly` is optional because an error/partial
// body may omit it; the shape guard in fetchWindGrid validates it.
interface WindGridPoint {
  hourly?: {
    time: number[];
    wind_speed_10m: (number | null)[];
    wind_direction_10m: (number | null)[];
  };
}

export async function fetchWindGrid(loc: LocationConfig): Promise<WindGrid> {
  const LATS = loc.windGridLats;
  const LONS = loc.windGridLons;
  const points: [number, number][] = [];
  for (const lat of LATS) for (const lon of LONS) points.push([lat, lon]);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${points.map((p) => p[0]).join(',')}` +
    `&longitude=${points.map((p) => p[1]).join(',')}` +
    `&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=kn` +
    `&timezone=Pacific%2FAuckland&forecast_days=4&past_days=1&timeformat=unixtime` +
    // Same per-location model as the scored forecast (Queenstown
    // ICON), so particles and scores describe the same wind.
    (loc.forecastModel ? `&models=${encodeURIComponent(loc.forecastModel)}` : '') +
    // Per-location cell selection (Coromandel 'sea'): the default
    // land selection drags its near-coast columns onto inland
    // cells, sheltering the particles over the runs.
    (loc.windGridCellSelection ? `&cell_selection=${loc.windGridCellSelection}` : '');
  const res = await fetch(url, { signal: timeoutSignal() });
  if (!res.ok) throw new HttpError(res.status, `Wind grid request failed (${res.status})`);
  // Cast at the trust boundary; every point is shape-guarded below.
  const data = (await res.json()) as WindGridPoint | WindGridPoint[];
  const list = Array.isArray(data) ? data : [data];
  // A short response would leave holes that sampleWind would crash on.
  if (list.length !== points.length) throw new Error('Wind grid response incomplete');
  const u: number[][][] = [];
  const v: number[][][] = [];
  let times: number[] = [];
  list.forEach((point, i) => {
    const latIdx = Math.floor(i / LONS.length);
    const lonIdx = i % LONS.length;
    u[latIdx] ??= [];
    v[latIdx] ??= [];
    // Same shape guard as the main forecast: missing/short hourly arrays
    // would crash here or leave NaN holes sampleWind interpolates over.
    const hourly = point?.hourly;
    if (!hourly || !Array.isArray(hourly.time) || !hourly.time.length ||
        hourly.wind_speed_10m?.length !== hourly.time.length ||
        hourly.wind_direction_10m?.length !== hourly.time.length) {
      throw new Error('Wind grid response incomplete');
    }
    times = hourly.time.map((t) => t * 1000);
    const speeds = hourly.wind_speed_10m;
    const dirs = hourly.wind_direction_10m;
    u[latIdx][lonIdx] = speeds.map((sp, h) => -(sp ?? 0) * Math.sin(((dirs[h] ?? 0) * Math.PI) / 180));
    v[latIdx][lonIdx] = speeds.map((sp, h) => -(sp ?? 0) * Math.cos(((dirs[h] ?? 0) * Math.PI) / 180));
  });
  return { lats: LATS, lons: LONS, times, u, v };
}

// Mean wind speed (kn) across the whole grid at a fractional hour index.
// The grid only spans the location's coast/harbour, so this is
// effectively "how windy is it in the area right now" for the hour.
export function meanWindSpeed(grid: WindGrid, hour: number): number {
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const h0 = clamp(Math.floor(hour), 0, grid.times.length - 1);
  const h1 = Math.min(h0 + 1, grid.times.length - 1);
  const th = clamp(hour - h0, 0, 1);
  let sum = 0;
  let count = 0;
  for (let y = 0; y < grid.lats.length; y++) {
    for (let x = 0; x < grid.lons.length; x++) {
      const u = grid.u[y][x][h0] * (1 - th) + grid.u[y][x][h1] * th;
      const v = grid.v[y][x][h0] * (1 - th) + grid.v[y][x][h1] * th;
      sum += Math.hypot(u, v);
      count++;
    }
  }
  return count ? sum / count : 0;
}

// Fraction of the full particle pool to show at a given mean wind speed,
// Windy-style: a calm map is sparser, a windy one is full. Deliberately
// slight — half density at calm, easing up to full by 18 kn (smoothstep,
// so no kink at either end). This only thins the count; particle speed
// stays proportional to wind with no floor, so slow wind still looks slow.
export function windParticleDensity(meanKn: number): number {
  const t = Math.max(0, Math.min(1, meanKn / 18));
  return 0.5 + 0.5 * t * t * (3 - 2 * t);
}

// Bilinear interpolation of u/v at a lat/lon and fractional hour index.
export function sampleWind(grid: WindGrid, lat: number, lon: number, hour: number): [number, number] {
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const fy = clamp((grid.lats[0] - lat) / (grid.lats[0] - grid.lats[1]), 0, grid.lats.length - 1.001);
  const fx = clamp((lon - grid.lons[0]) / (grid.lons[1] - grid.lons[0]), 0, grid.lons.length - 1.001);
  const y0 = Math.floor(fy), x0 = Math.floor(fx);
  const ty = fy - y0, tx = fx - x0;
  const h0 = clamp(Math.floor(hour), 0, grid.times.length - 1);
  const h1 = Math.min(h0 + 1, grid.times.length - 1);
  const th = clamp(hour - h0, 0, 1);
  const interp = (field: number[][][]) => {
    const at = (yy: number, xx: number) => field[yy][xx][h0] * (1 - th) + field[yy][xx][h1] * th;
    return (
      at(y0, x0) * (1 - tx) * (1 - ty) + at(y0, x0 + 1) * tx * (1 - ty) +
      at(y0 + 1, x0) * (1 - tx) * ty + at(y0 + 1, x0 + 1) * tx * ty
    );
  };
  return [interp(grid.u), interp(grid.v)];
}
