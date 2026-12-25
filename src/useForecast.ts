import { useQuery } from '@tanstack/react-query';
import { fetchForecast, type ForecastData, type Hour } from './weather';
import type { LocationConfig } from './locations';

// The one forecast query every page shares (Runs, Spots, Weather
// each used to repeat it). Module-level select so its identity is
// stable across renders — an inline select returned fresh arrays
// every render, invalidating downstream memos. The select also
// revives hour times into Dates: JSON persistence turns them into
// strings, and .getTime() on a string blows up.
const reviveHours = (hours: Hour[]) =>
  hours.map((h) => ({ ...h, time: new Date(h.time) }));
const revive = (d: ForecastData): ForecastData => ({
  harbour: reviveHours(d.harbour),
  coast: reviveHours(d.coast),
  ...(d.pumpHours
    ? { pumpHours: Object.fromEntries(
        Object.entries(d.pumpHours).map(([id, hours]) => [id, reviveHours(hours)])) }
    : {}),
  ...(d.spotHours
    ? { spotHours: Object.fromEntries(
        Object.entries(d.spotHours).map(([id, hours]) => [id, reviveHours(hours)])) }
    : {}),
  ...(d.runHours
    ? { runHours: Object.fromEntries(
        Object.entries(d.runHours).map(([id, hours]) => [id, reviveHours(hours)])) }
    : {}),
});

export function useForecast(loc: LocationConfig, enabled = true) {
  return useQuery({
    queryKey: ['forecast', loc.slug],
    queryFn: () => fetchForecast(loc),
    // Home rows pass enabled=false for locations nobody asked to
    // check: the query then only reads the shared/persisted cache
    // (a fresh copy from a recent visit still pills the row) and
    // never fetches. The interval below only runs while enabled.
    enabled,
    // A tab left open all day otherwise keeps showing the morning's
    // conditions until manually refreshed (staleTime is also 30 min,
    // set in main.tsx query defaults).
    refetchInterval: 30 * 60_000,
    select: revive,
  });
}
