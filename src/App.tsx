import { useEffect, useRef } from 'react';
import { HashRouter, Routes, Route, Link, Navigate, useLocation, useNavigationType } from 'react-router-dom';
import Downwind from './Downwind';
import Pump from './Pump';
import Surf from './Surf';
import Weather from './Weather';
import BestSummary from './BestSummary';

// Future-proof structure:
//   /                      locations list
//   /tauranga              disciplines at a location
//   /tauranga/downwind     downwind runs (live)
//   /tauranga/surf-foil    surf foil spots (beta)
//   /tauranga/dock-start   dock start / pump foil spots
//   /tauranga/weather      shared weather tab (circles, graph, tides)
// HashRouter because GitHub Pages has no server-side rewrites for SPA routes.

const LOCATIONS = [
  { slug: 'tauranga', name: 'Tauranga', region: 'Bay of Plenty, NZ', disciplines: ['Downwind', 'Surf foil', 'Dock start / pump foil'] },
];

function Home() {
  return (
    <main>
      <h1>Foil Spots</h1>
      <p className="current">Which runs are working, based on forecast wind, swell and tide.</p>
      {LOCATIONS.map((loc) => (
        <Link key={loc.slug} to={`/${loc.slug}`} className="location-card">
          <span className="name">
            {loc.name}
            <span className="meta">{loc.region} · {loc.disciplines.join(', ')}</span>
          </span>
          <span className="chevron" aria-hidden>›</span>
        </Link>
      ))}
      <footer>More locations coming. Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0).</footer>
    </main>
  );
}

function Tauranga() {
  return (
    <main>
      <p className="crumbs"><Link to="/">Foil Spots</Link> / Tauranga</p>
      <h1>Tauranga</h1>
      <BestSummary />
      <Link to="/tauranga/downwind" className="location-card">
        <span className="name">
          Downwind
          <span className="meta">14 harbour &amp; coast runs · wind, swell and tide scoring</span>
        </span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
      <Link to="/tauranga/surf-foil" className="location-card">
        <span className="name">
          Surf foil (beta)
          <span className="meta">4 spots · swell, wind and tide scoring</span>
        </span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
      <Link to="/tauranga/dock-start" className="location-card">
        <span className="name">
          Dock start / pump foil
          <span className="meta">5 spots · best in little or no wind</span>
        </span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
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
    document.title =
      pathname === '/tauranga/downwind'
        ? (new URLSearchParams(search).get('view') === 'map'
          ? 'Tauranga Downwind Map — Foil Spots' : 'Tauranga Downwind — Foil Spots')
      : pathname === '/tauranga/dock-start'
        ? (new URLSearchParams(search).get('view') === 'map'
          ? 'Tauranga Dock Start Map — Foil Spots' : 'Tauranga Dock Start — Foil Spots')
      : pathname === '/tauranga/surf-foil'
        ? (new URLSearchParams(search).get('view') === 'map'
          ? 'Tauranga Surf Foil Map (beta) — Foil Spots' : 'Tauranga Surf Foil (beta) — Foil Spots')
      : pathname === '/tauranga/weather' ? 'Tauranga Weather — Foil Spots'
      : pathname === '/tauranga' ? 'Tauranga — Foil Spots'
      : pathname === '/' ? 'Foil Spots'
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
      <p className="crumbs"><Link to="/">Foil Spots</Link> / Not found</p>
      <h1>Page not found</h1>
      <p className="current">That link doesn't match a page here — it may be mistyped or from an older version.</p>
      <Link to="/tauranga/downwind" className="location-card">
        <span className="name">Tauranga Downwind<span className="meta">Harbour &amp; coast runs</span></span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
      <Link to="/tauranga/surf-foil" className="location-card">
        <span className="name">Tauranga Surf foil (beta)<span className="meta">4 spots</span></span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
      <Link to="/tauranga/dock-start" className="location-card">
        <span className="name">Tauranga Dock start / pump foil<span className="meta">5 spots</span></span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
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
        <Route path="/tauranga" element={<Tauranga />} />
        <Route path="/tauranga/downwind" element={<Downwind />} />
        <Route path="/tauranga/surf-foil" element={<Surf />} />
        <Route path="/tauranga/dock-start" element={<Pump />} />
        <Route path="/tauranga/weather" element={<Weather />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </HashRouter>
  );
}
