import { useEffect, useRef } from 'react';
import L from 'leaflet';
// Own CSS import: this component is lazy-loaded separately from MapView,
// so expanding a card before ever opening the map must not depend on
// MapView's stylesheet having been loaded first.
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { smoothPath } from './run-path';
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
    // Same smoothing as the main map, but no lateral offset: a
    // single run has nothing to separate from, so the mini-map
    // shows the true line (endpoints exact either way).
    const line = L.polyline(smoothPath(run.path), { color, weight: 4, opacity: 0.95 }).addTo(map);
    L.circleMarker(run.path[0], { radius: 5, color, fillColor: color, fillOpacity: 1 }).addTo(map);
    L.circleMarker(run.path[run.path.length - 1], {
      radius: 5, color: resolveToken('bg'), fillColor: resolveToken('white'), fillOpacity: 1, weight: 2,
    }).addTo(map);
    // Finish arrowhead, same language as the main map: dot =
    // start, arrow = finish in the direction of travel.
    const [a, b] = [run.path[run.path.length - 2], run.path[run.path.length - 1]];
    const bearing = (Math.atan2((b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), b[0] - a[0]) * 180) / Math.PI;
    L.marker(b, {
      icon: L.divIcon({
        className: 'run-finish-icon',
        html: `<span class="run-finish-arrow" style="color:${color};transform:rotate(${bearing}deg)">▲</span>`,
        iconSize: [18, 18], iconAnchor: [9, 9],
      }),
      interactive: false, keyboard: false,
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

// Small map in an expanded spot card (surf / pump): the spot pin at
// start-level zoom, sibling spots as faint dots for orientation.
// Same interaction choices as the run MiniMap above.
export function SpotMiniMap({ name, lat, lng, others, token }: {
  name: string; lat: number; lng: number;
  others: { lat: number; lng: number }[];
  token: TokenName;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current) return;
    const map = L.map(ref.current, {
      zoomControl: true,
      attributionControl: false,
      dragging: window.matchMedia('(pointer: fine)').matches,
      scrollWheelZoom: false,
      doubleClickZoom: true,
      touchZoom: true,
      keyboard: false,
    });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
    }).addTo(map);
    for (const other of others) {
      L.circleMarker([other.lat, other.lng], {
        radius: 4, color: resolveToken('white'), weight: 1.5,
        fillColor: resolveToken('muted-2'), fillOpacity: 0.9, interactive: false,
      }).addTo(map);
    }
    const color = resolveToken(token);
    L.circleMarker([lat, lng], {
      radius: 9, color: resolveToken('white'), weight: 2.5,
      fillColor: color, fillOpacity: 1, interactive: false,
    }).addTo(map);
    // Fixed zoom rather than fitBounds: a single point has no
    // bounds, and 15 shows the dock/beach the start happens from.
    map.setView([lat, lng], 15);
    return () => { map.remove(); };
    // others is a fresh array on most parent renders; key the
    // effect on its contents so the map isn't rebuilt for that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, token, others.map((o) => `${o.lat},${o.lng}`).join('|')]);

  return (
    <div className="mini-map-wrap">
      <div ref={ref} className="mini-map" role="img" aria-label={`Map of ${name}`} />
      <span className="mini-map-attr">© OpenStreetMap</span>
    </div>
  );
}
