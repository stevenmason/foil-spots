import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import App from './App';
import { HttpError } from './weather';
import './styles.css';

// Forecast caching: TanStack Query in memory + persisted to localStorage,
// so refreshes (and brief offline periods) reuse the last forecast instead
// of hitting Open-Meteo again. Stale after 30 min, kept for 6 hours.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 60_000, gcTime: 6 * 3600_000,
      // One retry for transient failures, but never hammer a 429
      // (Open-Meteo rate limit) with an immediate second request.
      retry: (failureCount, error) =>
        failureCount < 1 && !(error instanceof HttpError && error.status === 429),
    },
  },
});

const persister = createSyncStoragePersister({
  storage: window.localStorage,
  key: 'tauranga-downwind-forecast',
  // JSON persistence turns Date objects into strings; revive forecast
  // hour times back into Dates on restore or .getTime() blows up.
  deserialize: (cached) => JSON.parse(cached, (key, value) =>
    key === 'time' && typeof value === 'string' ? new Date(value) : value),
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PersistQueryClientProvider
      client={queryClient}
      // v7: forecast gained per-run series (Queenstown arms) and
      // Queenstown switched to ICON; a v6 copy has no runHours
      // and would score every arm off the old mountain cell.
      persistOptions={{ persister, maxAge: 6 * 3600_000, buster: 'v7' }}
    >
      <App />
    </PersistQueryClientProvider>
  </StrictMode>,
);
