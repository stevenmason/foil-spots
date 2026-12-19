import { useEffect } from 'react';
import { HashRouter, Routes, Route, Link, Navigate, useLocation } from 'react-router-dom';
import Downwind from './Downwind';
import Pump from './Pump';

// Future-proof structure:
//   /                      locations list
//   /tauranga              disciplines at a location
//   /tauranga/downwind     downwind runs (live)
//   /tauranga/surf-foil    (future)
//   /tauranga/dock-start   (future)
// HashRouter because GitHub Pages has no server-side rewrites for SPA routes.

const LOCATIONS = [
  { slug: 'tauranga', name: 'Tauranga', region: 'Bay of Plenty, NZ', disciplines: ['Downwind', 'Dock start / pump foil'] },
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
      <Link to="/tauranga/downwind" className="location-card">
        <span className="name">
          Downwind
          <span className="meta">14 harbour &amp; coast runs · wind, swell and tide scoring</span>
        </span>
        <span className="chevron" aria-hidden>›</span>
      </Link>
      <div className="location-card disabled" aria-disabled>
        <span className="name">
          Surf foil
          <span className="meta">Coming later</span>
        </span>
      </div>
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

// React Router doesn't reset scroll or title on navigation: going
// downwind (scrolled mid-list) -> home -> back would land mid-list,
// and every page shared the downwind title in tabs/history.
function RouteChrome() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title =
      pathname === '/tauranga/downwind' ? 'Tauranga Downwind — Foil Spots'
      : pathname === '/tauranga/dock-start' ? 'Tauranga Dock Start — Foil Spots'
      : pathname === '/tauranga' ? 'Tauranga — Foil Spots'
      : 'Foil Spots';
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <HashRouter>
      <RouteChrome />
      <Routes>
        <Route path="/" element={<HomeOrLegacy />} />
        <Route path="/tauranga" element={<Tauranga />} />
        <Route path="/tauranga/downwind" element={<Downwind />} />
        <Route path="/tauranga/dock-start" element={<Pump />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}
