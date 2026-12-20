import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { light } from './scoring';
import { meanWindSpeed, sampleWind, windParticleDensity, type WindGrid } from './windgrid';
import { resolveToken, scoreToken, tokenAlpha, type TokenName } from './theme';

export interface MapRun {
  run: Run;
  score: number; // score at the selected timeline hour
  popupHtml: string;
}

// Leaflet evaluates function popup content when the popup opens, and
// setPopupContent accepts the same function at runtime — but its
// types only admit that for bindPopup, not setPopupContent. This
// wrapper is the one place that bridges the gap, typed to exactly
// the lazy-content shape used here instead of `as any`.
type LazyPopupLayer = L.Polyline & {
  setPopupContent(content: string | (() => string)): L.Polyline;
};
const setLazyPopupContent = (layer: L.Polyline, content: () => string): void => {
  (layer as LazyPopupLayer).setPopupContent(content);
};

// Per-run Leaflet layers kept together, rather than stashing extra
// properties on the polyline objects with `as any`.
interface RunLayers {
  line: L.Polyline;
  hit: L.Polyline;
  start: L.CircleMarker;
  html: string;
}

export default function MapView({ runs, grid, gridHour, layer, swells }: {
  runs: MapRun[];
  grid?: WindGrid | null;
  gridHour: number;
  layer: 'wind' | 'swell' | 'off';
  swells: { kind: string; heightM: number; dir: number; periodS: number }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const linesRef = useRef<Map<string, RunLayers>>(new Map());
  const fittedFor = useRef<string>('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef({ grid, gridHour, layer, swells });
  animRef.current = { grid, gridHour, layer, swells };

  useEffect(() => {
    if (!ref.current) return;
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current, { zoomControl: false,
        // No CSS zoom animation: leaving for the list mid-animation
        // (Back button) let Leaflet's transition-end handler fire on
        // the removed map and throw. Particles pause on zoom anyway.
        zoomAnimation: false }).setView([-37.68, 176.25], 11);
      L.control.zoom({ position: 'topright' }).addTo(mapRef.current);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 17,
      }).addTo(mapRef.current);
      // Container is fixed full-screen; Leaflet's own resize listener
      // handles orientation/window changes after this first settle.
      setTimeout(() => mapRef.current?.invalidateSize(), 50);
    }
    const map = mapRef.current;
    if (canvasRef.current && canvasRef.current.parentElement !== map.getContainer()) {
      const pane = map.getPane('windPane') ?? map.createPane('windPane');
      pane.style.zIndex = '450';
      pane.style.pointerEvents = 'none';
      pane.appendChild(canvasRef.current);
    }
    const seen = new Set<string>();
    for (const { run, score, popupHtml } of runs) {
      seen.add(run.id);
      const color = resolveToken(scoreToken(light(score)));
      let entry = linesRef.current.get(run.id);
      if (!entry) {
        const line = L.polyline(run.path, { weight: 5, opacity: 0.95 }).addTo(map);
        const bindLazy = (layer: L.Polyline) => {
          const content = (): string => linesRef.current.get(run.id)?.html ?? '';
          // Autopan clear of the centred controls (top) and timeline
          // (bottom); Leaflet's default 5px padding happily parks the
          // popup underneath both.
          layer.bindPopup(content, {
            autoPanPaddingTopLeft: L.point(12, 120),
            autoPanPaddingBottomRight: L.point(12, 140),
          });
          // Widths depend on the viewport at open time, not creation:
          // rotating the phone after lines are created otherwise leaves
          // a popup sized for the other orientation.
          layer.on('popupopen', () => {
            const popup = layer.getPopup();
            if (popup) {
              popup.options.maxWidth = Math.min(300, window.innerWidth - 48);
              popup.options.minWidth = Math.min(240, window.innerWidth - 64);
              popup.update(); // popupopen fires after first layout
            }
          });
          // Reset to the lazy function on close so the next open
          // re-evaluates it (see setLazyPopupContent above).
          layer.on('popupclose', () => setLazyPopupContent(layer, content));
        };
        bindLazy(line);
        // A 5px line is a hard tap target on a phone; an invisible wider
        // line underneath carries the same popup.
        const hit = L.polyline(run.path, { weight: 22, opacity: 0 }).addTo(map);
        bindLazy(hit);
        // Non-interactive: the start dot sits on top of the hit line and
        // would otherwise swallow taps meant to open the popup.
        const start = L.circleMarker(run.path[0], { radius: 5, fillOpacity: 1, interactive: false });
        start.addTo(map);
        entry = { line, hit, start, html: popupHtml };
        linesRef.current.set(run.id, entry);
      }
      entry.html = popupHtml;
      entry.line.setStyle({ color });
      entry.start.setStyle({ color, fillColor: color });
      if (entry.line.isPopupOpen()) entry.line.setPopupContent(popupHtml);
      if (entry.hit.isPopupOpen()) entry.hit.setPopupContent(popupHtml);
    }
    for (const [id, entry] of linesRef.current) {
      if (!seen.has(id)) {
        entry.line.remove();
        entry.hit.remove();
        entry.start.remove();
        linesRef.current.delete(id);
      }
    }
    const key = runs.map((r) => r.run.id).sort().join(',');
    if (runs.length && key !== fittedFor.current) {
      fittedFor.current = key;
      // Keep fitted runs clear of the centred controls (top) and the
      // timeline bar (bottom), not just 30px from the screen edges.
      map.fitBounds(L.latLngBounds(runs.flatMap((r) => r.run.path)), {
        paddingTopLeft: [30, 110],
        paddingBottomRight: [30, 140],
      });
    }
  }, [runs]);

  useEffect(() => {
    let raf = 0;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let particles: { x: number; y: number; vx: number; vy: number; age: number }[] = [];
    let lastTs = 0;
    let cleared = false;
    const step = (ts: number) => {
      raf = requestAnimationFrame(step);
      // Frame-rate independence: movement/age/trail-fade are tuned per
      // 60fps frame, so scale by elapsed frames (a 120Hz phone otherwise
      // runs particles at double speed with half-length trails).
      const dt = lastTs ? Math.max(0.25, Math.min(3, (ts - lastTs) / 16.7)) : 1;
      lastTs = ts;
      const map = mapRef.current;
      const canvas = canvasRef.current;
      if (!map || !canvas) return;
      const { grid, gridHour, layer, swells } = animRef.current;
      const size = map.getSize();
      // Canvas lives in a Leaflet pane inside the transformed map pane,
      // but we draw in container coordinates. Counter-translate by the
      // pane offset or everything shifts by that amount after pan/zoom
      // (swell wavefronts visibly landed inland when zoomed out).
      const panePos = L.DomUtil.getPosition(map.getPanes().mapPane);
      canvas.style.transform = `translate(${-panePos.x}px, ${-panePos.y}px)`;
      if (canvas.width !== size.x || canvas.height !== size.y) {
        canvas.width = size.x;
        canvas.height = size.y;
        particles = [];
        cleared = true; // resizing blanks the canvas
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      // Wind layer with the grid still loading, or swell layer with no
      // drawable components, would otherwise fade a blank canvas at
      // 60fps until data arrives.
      const nothingToDraw =
        (layer === 'wind' && !grid) ||
        (layer === 'swell' && !swells.some((c) => c.periodS > 0 && c.heightM > 0));
      if (document.hidden || layer === 'off' || moving || reducedMotion.matches || nothingToDraw) {
        // Clear once, then idle: fading an already-blank canvas every
        // frame for as long as the map is open is wasted battery.
        if (!cleared) { ctx.clearRect(0, 0, size.x, size.y); cleared = true; }
        return;
      }
      cleared = false;
      // Fade previous frame for trails.
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = tokenAlpha('shadow', 1 - Math.pow(1 - 0.055, dt));
      ctx.fillRect(0, 0, size.x, size.y);
      ctx.globalCompositeOperation = 'source-over';

      if (layer === 'swell') {
        // Mask to water: clip wavefronts to an approximate Tauranga
        // harbour + coast water polygon so they don't draw over land.
        const WATER: [number, number][] = [
          [-37.30, 175.80], [-37.30, 176.95], [-37.95, 176.95], [-37.85, 176.60], [-37.80, 176.50],
          [-37.76, 176.45], [-37.73, 176.36], [-37.70, 176.29], [-37.665, 176.24],
          [-37.645, 176.20], [-37.63, 176.185], [-37.625, 176.17], [-37.64, 176.16],
          [-37.655, 176.165], [-37.67, 176.17], [-37.69, 176.165], [-37.695, 176.15],
          [-37.68, 176.12], [-37.66, 176.10], [-37.64, 176.12], [-37.63, 176.14],
          [-37.615, 176.13], [-37.60, 176.10], [-37.58, 176.02], [-37.50, 175.90], [-37.30, 175.80],
        ];
        ctx.save();
        ctx.beginPath();
        WATER.forEach(([lat, lon], i) => {
          const p = map.latLngToContainerPoint([lat, lon]);
          if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
        ctx.clip();
        // One wavefront set per swell component: colour by kind, spacing by
        // period, opacity by height, moving in that component's direction.
        const colors: Record<string, TokenName> = {
          primary: 'swell-primary', secondary: 'swell-secondary', wind: 'swell-wind',
        };
        for (const c of swells) {
          // A missing period arrives as 0; spacing/speed would divide by it.
          if (!(c.periodS > 0) || !(c.heightM > 0)) continue;
          const spacing = 40 + c.periodS * 9;
          const speed = spacing / (c.periodS * 2.2);
          const t = ((performance.now() / 1000) * speed) % spacing;
          const rad = ((c.dir + 180) * Math.PI) / 180;
          ctx.strokeStyle = tokenAlpha(colors[c.kind] ?? colors.primary, 0.3 + Math.min(0.5, c.heightM * 0.45));
          ctx.lineWidth = c.kind === 'primary' ? 2.4 : 1.6;
          const diag = Math.hypot(size.x, size.y);
          for (let offset = -diag; offset < diag; offset += spacing) {
            const o = offset + t;
            const cx = size.x / 2 + Math.sin(rad) * o;
            const cy = size.y / 2 - Math.cos(rad) * o;
            const px = Math.cos(rad), py = Math.sin(rad);
            ctx.beginPath();
            ctx.moveTo(cx - px * diag, cy - py * diag);
            ctx.lineTo(cx + px * diag, cy + py * diag);
            ctx.stroke();
          }
        }
        ctx.restore();
        return;
      }

      if (!grid) return;
      // Windy-style density: fewer particles when it's calm, full pool
      // once it's properly windy (see windParticleDensity). The count
      // eases toward the target rather than jumping — excess particles
      // retire as they age out below, new ones trickle in — so scrubbing
      // the timeline across hours doesn't pop.
      const MAX = size.x < 640 ? 350 : 700;
      const target = Math.round(MAX * windParticleDensity(meanWindSpeed(grid, gridHour)));
      // First fill (mount, pan/zoom resume, resize) goes straight to the
      // target; after that, cap spawns per frame so a calm→windy scrub
      // fills in over ~half a second instead of all at once.
      const spawnCap = particles.length === 0 ? target : Math.max(2, Math.round((MAX * dt) / 45));
      for (let spawned = 0; particles.length < target && spawned < spawnCap; spawned++) {
        particles.push({ x: Math.random() * size.x, y: Math.random() * size.y, vx: 0, vy: 0, age: Math.random() * 90 });
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = tokenAlpha('particle-halo', 0.35);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (const p of particles) { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx, p.y + p.vy); }
      ctx.stroke();
      ctx.strokeStyle = tokenAlpha('white', 0.85);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      // Backwards so retiring particles can be spliced out mid-loop.
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        const ll = map.containerPointToLatLng([p.x, p.y]);
        const [u, v] = sampleWind(grid, ll.lat, ll.lng, gridHour);
        const scale = 0.06 * dt; // px per 60fps frame per knot (slow wind = slow particles, by design)
        const nx = p.x + u * scale;
        const ny = p.y - v * scale;
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(nx, ny);
        p.vx = nx - p.x; p.vy = ny - p.y;
        p.x = nx; p.y = ny; p.age += dt;
        // No low-speed respawn: below 0.5 kn it fired every frame, so
        // in a calm every particle teleported to a random spot 60x a
        // second and the map flickered with activity exactly when the
        // wind was still (and 0.49 vs 0.50 kn was a cliff). Slow wind
        // should look slow; the age limit already recycles particles
        // that barely move, about every 1.5 s.
        if (p.age > 90 || nx < 0 || ny < 0 || nx > size.x || ny > size.y) {
          if (particles.length > target) {
            // Above the density target (wind dropped / scrubbed to a
            // calmer hour): retire instead of respawning. The trail
            // fade takes care of the visual exit, so nothing vanishes
            // abruptly; the pool settles within one particle lifetime.
            particles.splice(i, 1);
          } else {
            p.x = Math.random() * size.x;
            p.y = Math.random() * size.y;
            p.vx = 0; p.vy = 0; // don't draw the old step as a halo at the new spot
            p.age = 0;
          }
        }
      }
      ctx.stroke();
    };
    let moving = false;
    const clear = () => { moving = true; particles = []; };
    const resume = () => { moving = false; particles = []; };
    mapRef.current?.on('movestart zoomstart', clear);
    mapRef.current?.on('moveend zoomend', resume);
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); mapRef.current?.off('movestart zoomstart', clear); mapRef.current?.off('moveend zoomend', resume); };
  }, []);

  // Tear the Leaflet map down on unmount (list/map toggle, route change)
  // so tile layers and listeners don't leak; refs reset so a remount —
  // including StrictMode's double-effect — builds a fresh map and refits.
  useEffect(() => () => {
    mapRef.current?.stop();
    mapRef.current?.remove();
    mapRef.current = null;
    linesRef.current.clear();
    fittedFor.current = '';
  }, []);

  return (
    <>
      <div ref={ref} className="map-full" />
      <canvas ref={canvasRef} className="wind-canvas" aria-hidden />
    </>
  );
}
