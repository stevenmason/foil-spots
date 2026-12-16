import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { light } from './scoring';

export interface MapRun {
  run: Run;
  score: number; // score at the selected timeline hour
  popupHtml: string;
}

const COLORS = { green: '#2ecc71', amber: '#f5b041', red: '#e74c3c' };

export default function MapView({ runs }: { runs: MapRun[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const linesRef = useRef<Map<string, L.Polyline>>(new Map());
  const fittedFor = useRef<string>('');

  useEffect(() => {
    if (!ref.current) return;
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current, { zoomControl: false }).setView([-37.68, 176.25], 11);
      L.control.zoom({ position: 'topright' }).addTo(mapRef.current);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 17,
      }).addTo(mapRef.current);
    }
    const map = mapRef.current;
    const seen = new Set<string>();
    for (const { run, score, popupHtml } of runs) {
      seen.add(run.id);
      const color = COLORS[light(score)];
      let line = linesRef.current.get(run.id);
      if (!line) {
        line = L.polyline(run.path, { weight: 5, opacity: 0.95 }).addTo(map);
        line.bindPopup('', { maxWidth: 300 });
        const start = L.circleMarker(run.path[0], { radius: 5, fillOpacity: 1 });
        start.addTo(map);
        (line as any)._start = start;
        linesRef.current.set(run.id, line);
      }
      line.setStyle({ color });
      (line as any)._start?.setStyle({ color, fillColor: color });
      line.setPopupContent(popupHtml);
    }
    for (const [id, line] of linesRef.current) {
      if (!seen.has(id)) {
        line.remove();
        (line as any)._start?.remove();
        linesRef.current.delete(id);
      }
    }
    const key = runs.map((r) => r.run.id).sort().join(',');
    if (runs.length && key !== fittedFor.current) {
      fittedFor.current = key;
      map.fitBounds(L.latLngBounds(runs.flatMap((r) => r.run.path)), { padding: [30, 30] });
    }
    // Full-screen container may have resized.
    setTimeout(() => map.invalidateSize(), 50);
  }, [runs]);

  return <div ref={ref} className="map-full" />;
}
