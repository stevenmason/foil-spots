import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useForecast } from './useForecast';
import type { LocationConfig } from './locations';
import { bestSummary } from './best-summary';
import { light } from './scoring';
import { verdictWord } from './verdict';
import { clockFmt, dayFmt, dayKey } from './nztime';
import { LoadingMark } from './Loading';

// "Best today" summary above a location's discipline list: the
// best option per discipline, each row deep-linking to that card
// open on its discipline page. Shares the one forecast query (and
// its persisted cache) with every other page, so arriving here
// first warms the cache instead of adding a second fetch, and the
// discipline list below renders immediately either way.
export default function BestSummary({ location }: { location: LocationConfig }) {
  const forecast = useForecast(location);
  const summary = useMemo(
    () => (forecast.data ? bestSummary(forecast.data, Date.now(), location) : null),
    [forecast.data, location],
  );
  const fetchedAt = forecast.dataUpdatedAt ? new Date(forecast.dataUpdatedAt) : null;
  const updated = fetchedAt && summary
    ? `updated ${dayKey(fetchedAt) === dayKey(new Date()) ? clockFmt.format(fetchedAt) : `${dayFmt.format(fetchedAt)} ${clockFmt.format(fetchedAt)}`}`
    : null;

  return (
    <section className="best-summary" aria-label="Best options summary"
      aria-busy={forecast.isLoading || undefined}>
      <div className="best-head">
        {/* While loading the day isn't known yet (after sunset this
            becomes "Best tomorrow"), so don't promise "today". */}
        <h2>{summary ? `Best ${summary.day}` : 'Best options'}</h2>
        {updated && <span className="updated">{updated}</span>}
      </div>

      {forecast.isLoading && (
        <>
          <p className="best-status loading-status" aria-live="polite"><LoadingMark size={30} />Loading forecast…</p>
          {/* Placeholder rows hold the card's height so the discipline
              list doesn't jump when the picks land. */}
          <div className="best-grid" aria-hidden>
            {['Downwind', ...(location.surfSpots.length ? ['Surf foil (beta)'] : []), ...(location.pumpSpots.length ? ['Dock start / pump foil'] : [])].map((label) => (
              <div key={label} className="best-row best-row-skeleton">
                <span className="best-discipline">{label}</span>
                <span className="best-skeleton-line" />
                <span className="best-skeleton-line" />
                <span className="best-skeleton-line short" />
              </div>
            ))}
          </div>
        </>
      )}

      {!forecast.isLoading && summary && summary.entries.length > 0 && (
        <div className="best-grid">
          {summary.entries.map((e) => (
            <Link key={e.discipline} to={e.href} className="best-row"
              aria-label={`${e.discipline}: ${e.name}, score ${e.score} (${verdictWord(e.score)}), ${e.when}, ${e.conditions}${e.daylightWind ? `, ${e.daylightWind}` : ''}${e.note ? `, ${e.note}` : ''}. View card.`}>
              <span className="best-row-top">
                <span className="best-discipline">{e.discipline}</span>
                <span className={`pill ${light(e.score)}`} aria-hidden>
                  {e.score}<small>{verdictWord(e.score)}</small>
                </span>
              </span>
              <span className="best-name">{e.name}</span>
              <span className="meta">
                {/* When and peak conditions on separate lines, as
                    the cards: "2pm–8pm · At peak:" read as a time. */}
                <span className={`best-when ${light(e.score)}`}>{e.when}</span>
                {e.conditions}
                {e.daylightWind && <> · {e.daylightWind}</>}
                {e.note && <> · <span className="access-note">{e.note}</span></>}
              </span>
              <span className="chevron best-chevron" aria-hidden>›</span>
            </Link>
          ))}
        </div>
      )}

      {!forecast.isLoading && (!summary || summary.entries.length === 0) && (
        <p className="best-status" role={forecast.isError ? 'alert' : undefined}>
          {forecast.isError
            ? <>Couldn't load forecast{forecast.error instanceof Error ? `: ${forecast.error.message}` : ''}. </>
            : 'This forecast no longer covers the coming daylight hours. '}
          <button type="button" className="retry-btn" onClick={() => forecast.refetch()}
            disabled={forecast.isFetching}>
            {forecast.isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </p>
      )}

      {/* Stale data with a failed refresh: picks stay, labelled, like
          the discipline pages' error banner. */}
      {forecast.isError && summary && summary.entries.length > 0 && (
        <p className="best-status">
          Couldn't refresh — showing the last forecast received.{' '}
          <button type="button" className="retry-btn" onClick={() => forecast.refetch()}
            disabled={forecast.isFetching}>
            {forecast.isFetching ? 'Retrying…' : 'Retry'}
          </button>
        </p>
      )}
    </section>
  );
}
