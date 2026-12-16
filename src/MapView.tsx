import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { light } from './scoring';
import { sampleWind, type WindGrid } from './windgrid';

export interface MapRun {
  run: Run;
  score: number; // score at the selected timeline hour
  popupHtml: string;
}

const COLORS = { green: '#2ecc71', amber: '#f5b041', red: '#e74c3c' };

export default function MapView({ runs, grid, gridHour, layer, swellDir, swellM }: {
  runs: MapRun[];
  grid?: WindGrid | null;
  gridHour: number;
  layer: 'wind' | 'swell' | 'off';
  swellDir: number;
  swellM: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const linesRef = useRef<Map<string, L.Polyline>>(new Map());
  const fittedFor = useRef<string>('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef({ grid, gridHour, layer, swellDir, swellM });
  animRef.current = { grid, gridHour, layer, swellDir, swellM };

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

  useEffect(() => {
    let raf = 0;
    let particles: { x: number; y: number; age: number }[] = [];
    const step = () => {
      raf = requestAnimationFrame(step);
      const map = mapRef.current;
      const canvas = canvasRef.current;
      if (!map || !canvas) return;
      const { grid, gridHour, layer, swellDir, swellM } = animRef.current;
      const size = map.getSize();
      if (canvas.width !== size.x || canvas.height !== size.y) {
        canvas.width = size.x;
        canvas.height = size.y;
        particles = [];
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // Fade previous frame for trails.
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, 0, size.x, size.y);
      ctx.globalCompositeOperation = 'source-over';
      if (document.hidden || layer === 'off') return;

      if (layer === 'swell') {
        // Slow wavefront lines offshore, moving in the swell direction.
        const t = (performance.now() / 1000) % 4;
        const rad = ((swellDir + 180) * Math.PI) / 180;
        ctx.strokeStyle = `rgba(120,220,180,${0.25 + Math.min(0.4, swellM * 0.25)})`;
        ctx.lineWidth = 2;
        for (let i = -6; i < 14; i++) {
          const offset = (i + t / 4) * 90;
          const cx = size.x / 2 + Math.sin(rad) * offset;
          const cy = size.y / 2 - Math.cos(rad) * offset;
          const px = Math.cos(rad), py = Math.sin(rad);
          ctx.beginPath();
          ctx.moveTo(cx - px * size.x, cy - py * size.x);
          ctx.lineTo(cx + px * size.x, cy + py * size.x);
          ctx.stroke();
        }
        return;
      }

      if (!grid) return;
      const COUNT = size.x < 640 ? 350 : 700;
      while (particles.length < COUNT) {
        particles.push({ x: Math.random() * size.x, y: Math.random() * size.y, age: Math.random() * 90 });
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      for (const p of particles) {
        const ll = map.containerPointToLatLng([p.x, p.y]);
        const [u, v] = sampleWind(grid, ll.lat, ll.lng, gridHour);
        const speed = Math.hypot(u, v);
        const scale = 0.045; // px per frame per knot
        const nx = p.x + u * scale;
        const ny = p.y - v * scale;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        p.x = nx; p.y = ny; p.age++;
        if (p.age > 90 || speed < 0.5 || nx < 0 || ny < 0 || nx > size.x || ny > size.y) {
          p.x = Math.random() * size.x;
          p.y = Math.random() * size.y;
          p.age = 0;
        }
      }
      ctx.stroke();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <>
      <div ref={ref} className="map-full" />
      <canvas ref={canvasRef} className="wind-canvas" aria-hidden />
    </>
  );
}
