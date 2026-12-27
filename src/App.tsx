import { useEffect, useMemo, useRef, useState } from 'react';
import { HashRouter, Routes, Route, Link, Navigate, useLocation, useNavigationType } from 'react-router-dom';
import Downwind from './Downwind';
import Pump from './Pump';
import Surf from './Surf';
import Weather from './Weather';
import BestSummary from './BestSummary';
import HowToRead, { HowScoresWorkLink } from './HowToRead';
import Logo from './Logo';
import { LoadingMark } from './Loading';
import { useForecast } from './useForecast';
import { bestSummary, homePick } from './best-summary';
import { light } from './scoring';
import { verdictWord } from './verdict';
import { LOCATIONS, runAreaLabel, type LocationConfig } from './locations';

// Structure:
//   /                      locations list
//   /<location>            disciplines at a location + Best today
//   /<location>/downwind   downwind runs
//   /<location>/surf-foil  surf foil spots (beta)
//   /<location>/dock-start dock start / pump foil (where spots known)
//   /<location>/weather    shared weather tab (circles, graph, tides)
// HashRouter because GitHub Pages has no server-side rewrites for SPA routes.

// Remembered location: the last one visited (any page under it,
// set in RouteChrome). Home pills that location from a live fetch
// and sorts it first; other rows pill only from a fresh (<30 min)
// shared-cache copy, and "Check all locations" fetches the rest on
// demand, staggered. Home used to make zero requests — fetching
// every location forecast on every home visit to pill rows most visits
// never open would spend the request budget the efficiency pass
// just saved, for a signal one remembered location mostly covers.
const LAST_LOCATION_KEY = 'foil-spots:last-location';
function rememberedSlug(): string | null {
  try {
    const slug = localStorage.getItem(LAST_LOCATION_KEY);
    return LOCATIONS.some((l) => l.slug === slug) ? slug : null;
  } catch { return null; }
}

function HomeRow({ loc, remembered, check }: {
  loc: LocationConfig; remembered: boolean; check: boolean;
}) {
  const forecast = useForecast(loc, remembered || check);
  const summary = useMemo(
    () => (forecast.data ? bestSummary(forecast.data, Date.now(), loc) : null),
    [forecast.data, loc],
  );
  const pick = summary ? homePick(summary) : null;
  // A cache-only row older than the 30-min stale window would pill
  // today's row with yesterday's forecast; hide it until checked.
  // Remembered/checked rows refetch when stale, so their pick is
  // either fresh or visibly on its way.
  const fresh = forecast.dataUpdatedAt > 0
    && Date.now() - forecast.dataUpdatedAt < 30 * 60_000;
  const showPick = pick && (remembered || check || fresh);
  return (
    <Link to={`/${loc.slug}`} className="location-card"
      aria-label={showPick
        ? `${loc.name}${remembered ? ', last visited' : ''}. Best ${summary!.day}: ${pick.discipline}, ${pick.name}, score ${pick.score} (${verdictWord(pick.score)}), ${pick.when}${pick.note ? `, ${pick.note}` : ''}.`
        : undefined}>
      <span className="name">
        {loc.name}
        {remembered && <span className="last-visited">Last visited</span>}
        <span className="meta">{loc.region} · Downwind{loc.surfSpots.length ? ', Surf foil' : ''}{loc.pumpSpots.length ? ', Dock start / pump foil' : ''}</span>
        {showPick && (
          <span className="meta home-pick">
            Best {summary!.day}: {pick.discipline} · {pick.name} · {pick.when}
            {/* Unconfirmed / hard-access marker, as the verdict and
                Best today carry it: the home pill is where a
                remembered Coromandel pick first appears, and it
                dropped the label (25 Dec 2026 QA). */}
            {pick.note && <> · <span className="unconfirmed-note">{pick.note}</span></>}
          </span>
        )}
        {!showPick && (remembered || check) && forecast.isFetching && (
          <span className="meta home-pick home-checking"><LoadingMark size={22} />Checking forecast…</span>
        )}
      </span>
      {showPick && (
        <span className={`pill ${light(pick.score)}`} aria-hidden>
          {pick.score}<small>{verdictWord(pick.score)}</small>
          <small className="pill-context">{summary!.day}</small>
        </span>
      )}
      <span className="chevron" aria-hidden>›</span>
    </Link>
  );
}

function Home() {
  const [remembered] = useState(rememberedSlug);
  // "Check all" enables the remaining rows one at a time (400 ms
  // apart) rather than firing every location forecast at once.
  const [checkCount, setCheckCount] = useState(0);
  const ordered = remembered
    ? [...LOCATIONS].sort((a, b) =>
        (b.slug === remembered ? 1 : 0) - (a.slug === remembered ? 1 : 0))
    : LOCATIONS;
  const unchecked = ordered.filter((l) => l.slug !== remembered);
  useEffect(() => {
    if (checkCount === 0 || checkCount > unchecked.length) return;
    const t = setTimeout(() => setCheckCount((c) => c + 1), 400);
    return () => clearTimeout(t);
  }, [checkCount, unchecked.length]);
  return (
    <main>
      <h1 className="home-heading"><Logo className="home-logo" /></h1>
      <p className="current">Which runs are working, based on forecast wind, swell and tide — wind only on the lake.</p>
      {/* No how-to-read strip here: home has no scores to explain
          (fresh visit fetches nothing), and it repeated on the
          location page. It shows once on the first scored screen
          instead — see HowToRead.tsx. */}
      {ordered.map((loc) => (
        <HomeRow key={loc.slug} loc={loc} remembered={loc.slug === remembered}
          check={unchecked.slice(0, checkCount).some((l) => l.slug === loc.slug)} />
      ))}
      {checkCount === 0 && unchecked.length > 0 && (
        <p className="home-check-all">
          <button type="button" className="retry-btn" onClick={() => setCheckCount(1)}>
            Check all locations
          </button>
          <span>Scores load for your last location; the rest check on tap, to save forecast requests.</span>
        </p>
      )}
      <footer>Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>); scores derived from it. · <a href="./game/">Pocket Carve: Foil Paradise</a></footer>
    </main>
  );
}

function LocationPage({ location }: { location: LocationConfig }) {
  const coastRuns = location.runs.filter((r) => r.area === 'coast').length;
  const harbourRuns = location.runs.filter((r) => r.area === 'harbour').length;
  const lakeRuns = location.runs.filter((r) => r.area === 'lake').length;
  // Label from the areas actually present (runAreaLabel, shared
  // with NotFound): Coromandel is all coast, no harbour runs and
  // tide ignored in scoring.
  const areaLabel = runAreaLabel(location.runs);
  const scoringLabel = lakeRuns ? 'wind scoring — no tide or ocean swell'
    : harbourRuns && coastRuns ? 'wind, swell and tide scoring'
    : coastRuns ? 'wind and swell scoring' : 'wind and tide scoring';
  return (
    <main>
      <div className="page-heading"><Logo /><h1>{location.name}</h1></div>
      <HowToRead />
      <BestSummary location={location} />
      <Link to={`/${location.slug}/downwind`} className="location-card">
        <span className="name">
          Downwind
          <span className="meta">{location.runs.length} {areaLabel} runs · {scoringLabel}</span>
        </span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
      {location.surfSpots.length > 0 ? (
        <Link to={`/${location.slug}/surf-foil`} className="location-card">
          <span className="name">
            Surf foil (beta)
            <span className="meta">{location.surfSpots.length} spot{location.surfSpots.length === 1 ? '' : 's'} · swell, wind and tide scoring</span>
          </span>
          <span className="chevron" aria-hidden>›</span>
        </Link>
      ) : (
        <div className="location-card disabled" aria-disabled="true">
          <span className="name">
            Surf foil
            <span className="meta">Coming later — no surf spots mapped yet{lakeRuns ? ' (a lake has no ocean swell)' : ''}</span>
          </span>
        </div>
      )}
      {location.pumpSpots.length > 0 ? (
        <Link to={`/${location.slug}/dock-start`} className="location-card">
          <span className="name">
            Dock start / pump foil
            <span className="meta">{location.pumpSpots.length} spot{location.pumpSpots.length === 1 ? '' : 's'} · best in little or no wind</span>
          </span>
          <span className="chevron" aria-hidden>›</span>
        </Link>
      ) : (
        <div className="location-card disabled" aria-disabled="true">
          <span className="name">
            Dock start / pump foil
            <span className="meta">Coming later — no spots mapped yet</span>
          </span>
        </div>
      )}
      <footer>Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>); scores derived from it. <HowScoresWorkLink /></footer>
    </main>
  );
}

// Pre-router share links looked like /?view=map&filter=coast. Send those
// straight to the downwind page (params preserved) instead of home.
function HomeOrLegacy() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('view') || params.has('filter')) {
    return <Navigate to={`/tauranga/downwind?${params.toString()}`} replace />;
  }
  return <Home />;
}

// Scroll, title and focus on navigation, following platform norms:
// - PUSH to a new page: top of page, focus moves to the heading so
//   keyboard/screen-reader users start at the new content, not on a
//   link that no longer exists.
// - POP (back/forward) or reload: restore the scroll position that
//   history entry had. Positions persist in sessionStorage keyed by
//   history-entry key, which survives reload. The old behaviour
//   (scroll to top on every pathname change) threw away your place
//   in the list whenever you went back.
// - Search-only changes (list/map toggle, filter, sort) touch neither
//   scroll nor focus: they're the same page in a different state.
const SCROLL_KEY = 'foil-spots:scroll';
function loadScroll(): Record<string, number> {
  try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) ?? '{}'); } catch { return {}; }
}
function RouteChrome() {
  const { pathname, search, key } = useLocation();
  const navType = useNavigationType();
  const prevPath = useRef<string | null>(null);
  const scrollMap = useRef<Record<string, number>>(loadScroll());
  const keyRef = useRef(key);
  keyRef.current = key;

  useEffect(() => {
    try { history.scrollRestoration = 'manual'; } catch { /* older browser */ }
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        scrollMap.current[keyRef.current] = window.scrollY;
        try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(scrollMap.current)); } catch { /* private mode */ }
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const loc = LOCATIONS.find((l) => pathname === `/${l.slug}` || pathname.startsWith(`/${l.slug}/`));
    // Only a route that exists remembers the location: a bogus
    // subpath (#/coromandel/surf-foil, NotFound) must not promote
    // that location to home's first, live-fetched row.
    const knownRoute = loc && (pathname === `/${loc.slug}`
      || pathname === `/${loc.slug}/downwind`
      || pathname === `/${loc.slug}/weather`
      || (pathname === `/${loc.slug}/surf-foil` && loc.surfSpots.length > 0)
      || (pathname === `/${loc.slug}/dock-start` && loc.pumpSpots.length > 0));
    if (knownRoute) {
      try { localStorage.setItem(LAST_LOCATION_KEY, loc.slug); } catch { /* private mode */ }
    }
    const view = new URLSearchParams(search).get('view');
    document.title =
      !loc ? (pathname === '/' ? 'Foil Spots' : 'Not found — Foil Spots')
      : pathname === `/${loc.slug}/downwind`
        ? `${loc.name} Downwind${view === 'map' ? ' Map' : ''} — Foil Spots`
      : pathname === `/${loc.slug}/dock-start` && loc.pumpSpots.length > 0
        ? `${loc.name} Dock Start${view === 'map' ? ' Map' : ''} — Foil Spots`
      : pathname === `/${loc.slug}/surf-foil` && loc.surfSpots.length > 0
        ? `${loc.name} Surf Foil${view === 'map' ? ' Map' : ''} (beta) — Foil Spots`
      : pathname === `/${loc.slug}/weather` ? `${loc.name} Weather — Foil Spots`
      : pathname === `/${loc.slug}` ? `${loc.name} — Foil Spots`
      : 'Not found — Foil Spots';
  }, [pathname, search]);

  useEffect(() => {
    const first = prevPath.current === null;
    const pathChanged = prevPath.current !== pathname;
    prevPath.current = pathname;
    if (!pathChanged && !first) return; // search-only: same page, keep place
    if (navType === 'POP') {
      const y = scrollMap.current[key];
      if (y) {
        // Forecast content may render after this effect (cached data is
        // usually instant, a cold fetch isn't), so retry briefly until
        // the page is tall enough to hold the restored position.
        let tries = 0;
        const restore = () => {
          window.scrollTo(0, y);
          if (window.scrollY < y - 2 && tries++ < 40) setTimeout(restore, 50);
        };
        restore();
      } else if (!first) {
        window.scrollTo(0, 0);
      }
      return;
    }
    window.scrollTo(0, 0);
    const h1 = document.querySelector<HTMLElement>('main h1');
    if (h1) { h1.tabIndex = -1; h1.focus({ preventScroll: true }); }
  }, [pathname, key, navType]);
  return null;
}

function NotFound() {
  return (
    <main>
      <div className="page-heading"><Logo /><h1>Page not found</h1></div>
      <p className="current">That link doesn't match a page here — it may be mistyped or from an older version.</p>
      {LOCATIONS.flatMap((loc) => [
        <Link key={`${loc.slug}-dw`} to={`/${loc.slug}/downwind`} className="location-card">
          <span className="name">{loc.name} Downwind<span className="meta">{runAreaLabel(loc.runs).replace(/^./, (c) => c.toUpperCase())} runs</span></span>
          <span className="chevron" aria-hidden>›</span>
        </Link>,
        ...(loc.surfSpots.length > 0 ? [
          <Link key={`${loc.slug}-surf`} to={`/${loc.slug}/surf-foil`} className="location-card">
            <span className="name">{loc.name} Surf foil (beta)<span className="meta">{loc.surfSpots.length} spot{loc.surfSpots.length === 1 ? '' : 's'}</span></span>
            <span className="chevron" aria-hidden>›</span>
          </Link>,
        ] : []),
        ...(loc.pumpSpots.length > 0 ? [
          <Link key={`${loc.slug}-pump`} to={`/${loc.slug}/dock-start`} className="location-card">
            <span className="name">{loc.name} Dock start / pump foil<span className="meta">{loc.pumpSpots.length} spot{loc.pumpSpots.length === 1 ? '' : 's'}</span></span>
            <span className="chevron" aria-hidden>›</span>
          </Link>,
        ] : []),
      ])}
      <Link to="/" className="location-card">
        <span className="name">All locations<span className="meta">Foil Spots home</span></span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
    </main>
  );
}

export default function App() {
  return (
    <HashRouter>
      <RouteChrome />
      <Routes>
        <Route path="/" element={<HomeOrLegacy />} />
        {LOCATIONS.flatMap((loc) => [
          <Route key={loc.slug} path={`/${loc.slug}`} element={<LocationPage location={loc} />} />,
          <Route key={`${loc.slug}-dw`} path={`/${loc.slug}/downwind`} element={<Downwind location={loc} />} />,
          ...(loc.surfSpots.length > 0
            ? [<Route key={`${loc.slug}-surf`} path={`/${loc.slug}/surf-foil`} element={<Surf location={loc} />} />]
            : []),
          <Route key={`${loc.slug}-wx`} path={`/${loc.slug}/weather`} element={<Weather location={loc} />} />,
          ...(loc.pumpSpots.length > 0
            ? [<Route key={`${loc.slug}-pump`} path={`/${loc.slug}/dock-start`} element={<Pump location={loc} />} />]
            : []),
        ])}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </HashRouter>
  );
}
