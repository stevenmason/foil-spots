import { useEffect, useRef } from 'react';
import L from 'leaflet';
// Own CSS import: this component is lazy-loaded separately from MapView,
// so expanding a card before ever opening the map must not depend on
// MapView's stylesheet having been loaded first.
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { resolveToken, type TokenName } from './theme';

// Small static map shown in an expanded run card: the run line with
// start/finish markers, fitted to the run. Non-interactive so it
// doesn't fight page scrolling on touch devices.
export default function MiniMap({ run, token }: { run: Run; token: TokenName }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, {
      zoomControl: true,
      attributionControl: false,
      // Pan with mouse on desktop; on touch, dragging would hijack page scroll
      dragging: window.matchMedia('(pointer: fine)').matches,
      scrollWheelZoom: false,
      doubleClickZoom: true,
      touchZoom: true,
      keyboard: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);
    const color = resolveToken(token); // Leaflet needs a concrete colour, not var()
    const line = L.polyline(run.path, { color, weight: 4, opacity: 0.95 }).addTo(map);
    L.circleMarker(run.path[0], { radius: 5, color, fillColor: color, fillOpacity: 1 }).addTo(map);
    L.circleMarker(run.path[run.path.length - 1], {
      radius: 5, color: resolveToken('bg'), fillColor: resolveToken('white'), fillOpacity: 1, weight: 2,
    }).addTo(map);
    map.fitBounds(line.getBounds(), { padding: [18, 18] });
    return () => { map.remove(); };
  }, [run, token]);

  return (
    <div className="mini-map-wrap">
      <div ref={ref} className="mini-map" role="img" aria-label={`Map of ${run.name}`} />
      <span className="mini-map-attr">© OpenStreetMap</span>
    </div>
  );
}
