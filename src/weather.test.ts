import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchForecast, runHours } from './weather';
import { LOCATIONS, QUEENSTOWN, TAUPO, TAURANGA } from './locations';

// Mock Open-Meteo: wind speed encodes the point's latitude so each
// series is identifiable, and every requested URL is recorded.
function mockFetch() {
  const urls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    urls.push(url);
    const u = new URL(url);
    const lat = Number(u.searchParams.get('latitude'));
    const base = Math.round(Math.abs(lat) * 10) % 40;
    const hourly = url.includes('marine-api')
      ? {
          time: [1766534400, 1766538000],
          swell_wave_height: [0.5, 0.5], swell_wave_direction: [90, 90],
          swell_wave_period: [8, 8],
          secondary_swell_wave_height: [null, null],
          secondary_swell_wave_direction: [null, null],
          secondary_swell_wave_period: [null, null],
          wind_wave_height: [0.2, 0.2], wind_wave_direction: [90, 90],
          wind_wave_period: [4, 4],
        }
      : {
          time: [1766534400, 1766538000],
          wind_speed_10m: [base, base + 1],
          wind_direction_10m: [330, 330],
          wind_gusts_10m: [base + 5, base + 6],
          is_day: [1, 1],
        };
    return { ok: true, status: 200, json: async () => ({ hourly }) };
  }));
  return urls;
}

afterEach(() => vi.unstubAllGlobals());

describe('fetchForecast per-run points', () => {
  it('Queenstown: 3 deduped ICON arm fetches, no marine, runs mapped to arms', async () => {
    const urls = mockFetch();
    const data = await fetchForecast(QUEENSTOWN);
    expect(urls).toHaveLength(3);
    expect(urls.every((u) => u.includes('models=icon_seamless'))).toBe(true);
    expect(urls.some((u) => u.includes('marine-api'))).toBe(false);
    const points = urls.map((u) => {
      const p = new URL(u).searchParams;
      return `${p.get('latitude')},${p.get('longitude')}`;
    }).sort();
    expect(points).toEqual(['-45.002,168.43', '-45.025,168.72', '-45.128,168.735']);
    // Every run has its arm series; runs on one arm share it, and
    // the central arm is the harbour/Weather series itself.
    expect(Object.keys(data.runHours!)).toHaveLength(8);
    const get = (id: string) => QUEENSTOWN.runs.find((r) => r.id === id)!;
    expect(runHours(data, get('glenorchy-25mile')))
      .toBe(runHours(data, get('25mile-rat-point')));
    expect(runHours(data, get('12mile-frankton'))).toBe(data.harbour);
    expect(runHours(data, get('wye-creek-jardines')))
      .not.toBe(runHours(data, get('glenorchy-25mile')));
    expect(data.coast).toBe(data.harbour);
  });

  it('Taupō: 4 deduped best_match area fetches, no marine, runs mapped to areas', async () => {
    const urls = mockFetch();
    const data = await fetchForecast(TAUPO);
    // North / east / SE / mid-lake; harbour = coast = crossing
    // point, so 8 runs cost 4 fetches. No ICON at Taupō.
    expect(urls).toHaveLength(4);
    expect(urls.every((u) => !u.includes('models='))).toBe(true);
    expect(urls.some((u) => u.includes('marine-api'))).toBe(false);
    const points = urls.map((u) => {
      const p = new URL(u).searchParams;
      return `${p.get('latitude')},${p.get('longitude')}`;
    }).sort();
    expect(points).toEqual(['-38.73,175.96', '-38.79,176.02', '-38.8,175.97', '-38.88,175.96']);
    expect(Object.keys(data.runHours!)).toHaveLength(8);
    const get = (id: string) => TAUPO.runs.find((r) => r.id === id)!;
    expect(runHours(data, get('kinloch-four-mile')))
      .toBe(runHours(data, get('whakaipo-four-mile')));
    expect(runHours(data, get('hatepe-four-mile')))
      .toBe(runHours(data, get('four-mile-hatepe')));
    expect(runHours(data, get('waitetoko-hatepe')))
      .toBe(runHours(data, get('motutere-taupo')));
    expect(runHours(data, get('hatepe-waihaha'))).toBe(data.harbour);
    expect(runHours(data, get('kinloch-four-mile')))
      .not.toBe(runHours(data, get('hatepe-four-mile')));
    expect(data.spotHours).toBeUndefined();
    expect(data.coast).toBe(data.harbour);
  });

  it('Tauranga unchanged: harbour + coast, marine each, no model param', async () => {
    const urls = mockFetch();
    const data = await fetchForecast(TAURANGA);
    expect(urls).toHaveLength(4); // 2 points × weather + marine
    expect(urls.every((u) => !u.includes('models='))).toBe(true);
    expect(data.runHours).toBeUndefined();
    expect(data.harbour).not.toBe(data.coast);
  });

  it('only Queenstown carries a model override; run points only at the lakes', () => {
    for (const loc of LOCATIONS) {
      if (loc.slug === 'queenstown') {
        expect(loc.forecastModel).toBe('icon_seamless');
        expect(loc.runs.every((r) => r.forecastPoint?.label)).toBe(true);
        expect(loc.downwindNote).toContain('modelled per arm');
        expect(loc.downwindNote).toContain('thermals are local');
        expect(loc.weatherSeriesNote).toContain('scored per arm');
      } else if (loc.slug === 'taupo') {
        // Per-area points, but best_match: ICON unvalidated here.
        expect(loc.forecastModel).toBeUndefined();
        expect(loc.runs.every((r) => r.forecastPoint?.label)).toBe(true);
        expect(loc.weatherPointLabel).toBe('Mid-lake');
        expect(loc.weatherSeriesNote).toContain('scored per area');
        expect(loc.downwindNote).toContain('modelled per area');
      } else {
        expect(loc.forecastModel).toBeUndefined();
        expect(loc.runs.every((r) => !r.forecastPoint)).toBe(true);
        expect(loc.weatherPointLabel).toBeUndefined();
        expect(loc.weatherSeriesNote).toBeUndefined();
      }
    }
  });
});
