import Tabs, { type TabItem } from './Tabs';

// Loading states (Steven, 26 Dec 2026: "well designed").
//
// One language everywhere: the logo's pin over its single wave,
// the wave drawing itself while the pin bobs gently — simple,
// same mark as the header/favicon, no spinner cliché. Under it,
// skeletons shaped like the layout that is coming (verdict +
// cards, KPI circles + graph, map + timeline) so content lands
// where the placeholders were and the page doesn't jump.
// Shimmer is a slow sheen across the skeleton blocks; both it
// and the mark stop under prefers-reduced-motion (styles.css).
// The boot splash in index.html is the same mark inline, for
// before this bundle arrives. Error/retry states are untouched:
// loading only replaces the old bare "Loading forecast…" line.

export function LoadingMark({ size = 56 }: { size?: number }) {
  return (
    <svg className="loading-mark" width={size} height={size} viewBox="0 0 64 64"
      aria-hidden focusable="false">
      <g className="loading-pin">
        <path className="logo-pin" fillRule="evenodd"
          d="M32 39s-11.5-10.8-11.5-20.3a11.5 11.5 0 1 1 23 0C43.5 28.2 32 39 32 39ZM26.7 18.7a5.3 5.3 0 1 0 10.6 0a5.3 5.3 0 1 0-10.6 0Z" />
      </g>
      <path className="loading-wave-base" d="M12.5 49c6.5-4 13-4 19.5 0s13 4 19.5 0" />
      <path className="loading-wave" d="M12.5 49c6.5-4 13-4 19.5 0s13 4 19.5 0" />
    </svg>
  );
}

function Line({ w = '100%', h = 12, className = '' }: { w?: string; h?: number; className?: string }) {
  return <span className={`skel ${className}`} style={{ width: w, height: h }} />;
}

function CardSkeleton() {
  return (
    <div className="card card-skeleton" aria-hidden>
      <div className="skel-card-head">
        <div className="skel-card-title">
          <Line w="62%" h={16} />
          <Line w="44%" h={13} />
        </div>
        <span className="skel skel-pill" />
      </div>
      <Line w="88%" />
      <Line w="72%" />
      <div className="skel-strips">
        {[0, 1, 2, 3].map((r) => (
          <div key={r} className="skel-strip-row">
            <Line w="52px" h={10} />
            <span className="skel skel-strip" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Forecast loading for the list views (Runs/Spots): status row,
// verdict-shaped block, then card skeletons in the same grid the
// ranked cards land in.
export function CardsLoading({ label = 'Loading forecast…' }: { label?: string }) {
  return (
    <div className="loading" role="status" aria-live="polite" aria-label={label}>
      <p className="loading-status"><LoadingMark size={34} />{label}</p>
      <div className="verdict verdict-skeleton" aria-hidden>
        <Line w="58%" h={20} />
        <Line w="76%" h={14} />
        <div className="skel-verdict-links"><Line w="34%" h={12} /></div>
      </div>
      <Line w="46%" h={11} className="skel-legend" />
      <div className="loading-grid" aria-hidden>
        <CardSkeleton /><CardSkeleton /><CardSkeleton /><CardSkeleton />
      </div>
    </div>
  );
}

// Weather: Forecast-now circles over a graph-shaped card, matching
// the overview + Wind-by-hour stack that replaces it.
export function WeatherLoading({ lake = false }: { lake?: boolean }) {
  return (
    <div className="loading" role="status" aria-live="polite" aria-label="Loading forecast…">
      <p className="loading-status"><LoadingMark size={34} />Loading forecast…</p>
      <section className="overview" aria-hidden>
        <div className="ov-head"><Line w="130px" h={16} /></div>
        <div className={`ov-grid${lake ? ' two' : ''}`}>
          {[0, 1, ...(lake ? [] : [2])].map((i) => (
            <div key={i} className="kpi">
              <span className="skel skel-circle" />
              <Line w="44px" h={10} />
              <Line w="72px" h={15} />
              <Line w="56px" h={11} />
            </div>
          ))}
        </div>
      </section>
      <section className="overview graph-skeleton" aria-hidden>
        <Line w="120px" h={16} />
        <span className="skel skel-graph" />
        <Line w="52%" h={11} />
      </section>
    </div>
  );
}

// Map: full-screen like the real map — tab bar in its usual spot
// (when arriving before the forecast), centred mark, timeline-
// shaped bar along the bottom. Also the lazy Leaflet chunk's
// Suspense fallback, without tabs (controls already render).
export function MapLoading({ tabItems, label = 'Loading map…' }: {
  tabItems?: TabItem[]; label?: string;
}) {
  const inner = (
    <>
      {tabItems && (
        <div className="map-controls">
          <div className="map-controls-row"><Tabs items={tabItems} label="Views" /></div>
        </div>
      )}
      <div className="map-loading-centre" role="status" aria-live="polite" aria-label={label}>
        <LoadingMark size={72} />
        <p>{label}</p>
      </div>
      <div className="map-bottom" aria-hidden>
        <div className="skel skel-timeline" />
      </div>
    </>
  );
  return tabItems
    ? <div className="map-mode map-loading">{inner}</div>
    : <div className="map-full map-loading">{inner}</div>;
}
