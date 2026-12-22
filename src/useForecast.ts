import { useQuery } from '@tanstack/react-query';
import { fetchForecast, type Hour } from './weather';
import type { LocationConfig } from './locations';

// The one forecast query every page shares (Runs, Spots, Weather
// each used to repeat it). Module-level select so its identity is
// stable across renders — an inline select returned fresh arrays
// every render, invalidating downstream memos. The select also
// revives hour times into Dates: JSON persistence turns them into
// strings, and .getTime() on a string blows up.
const revive = (d: { harbour: Hour[]; coast: Hour[] }) => ({
  harbour: d.harbour.map((h) => ({ ...h, time: new Date(h.time) })),
  coast: d.coast.map((h) => ({ ...h, time: new Date(h.time) })),
});

export function useForecast(loc: LocationConfig) {
  return useQuery({
    queryKey: ['forecast', loc.slug],
    queryFn: () => fetchForecast(loc),
    // A tab left open all day otherwise keeps showing the morning's
    // conditions until manually refreshed (staleTime is also 30 min,
    // set in main.tsx query defaults).
    refetchInterval: 30 * 60_000,
    select: revive,
  });
}
