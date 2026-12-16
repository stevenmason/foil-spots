import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { light } from './scoring';

export interface MapRun {
  run: Run;
  bestScore: number;
  bestLabel: string;
}

const COLORS = { green: '#2ecc71', amber: '#f5b041', red: '#e74c3c' };

export default function MapView({ runs, onSelect }: { runs: MapRun[]; onSelect: (id: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const fittedFor = useRef<string>('');

  useEffect(() => {
    if (!ref.current) return;
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current).setView([-37.68, 176.25], 11);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 17,
      }).addTo(mapRef.current);
    }
    const map = mapRef.current;
    const layers: L.Layer[] = [];
    for (const { run, bestScore, bestLabel } of runs) {
      const color = COLORS[light(bestScore)];
      const line = L.polyline(run.path, { color, weight: 4, opacity: 0.9 }).addTo(map);
      line.bindPopup(`<strong>${run.name}</strong>${run.distanceKm ? ` · ${run.distanceKm} km` : ''}<br/>Best: ${bestLabel} · score ${bestScore}<br/>${run.notes}`);
      line.on('click', () => onSelect(run.id));
      const start = L.circleMarker(run.path[0], { color, fillColor: color, fillOpacity: 1, radius: 5 }).addTo(map);
      start.bindPopup(`<strong>${run.name}</strong> — start`);
      layers.push(line, start);
    }
    // Frame the runs actually shown (so the Harbour/Coast filter zooms in),
    // but only when the set of runs changes — not on every re-render.
    const key = runs.map((r) => r.run.id).sort().join(',');
    if (runs.length && key !== fittedFor.current) {
      fittedFor.current = key;
      map.fitBounds(L.latLngBounds(runs.flatMap((r) => r.run.path)), { padding: [24, 24] });
    }
    return () => layers.forEach((l) => l.remove());
  }, [runs, onSelect]);

  return <div ref={ref} className="map" />;
}
