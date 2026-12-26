import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Run } from './runs';
import { displayPath, metersPerPixel, pathPointAtFraction as pointAtFraction } from './run-path';
import { light } from './scoring';
import { meanWindSpeed, sampleWind, windParticleDensity, type WindGrid } from './windgrid';
import { resolveToken, scoreToken, tokenAlpha, type TokenName } from './theme';
import { labelOffsets, MAP_LABEL_FONT_PX, MAP_LABEL_HIT_H, MAP_LABEL_PAD_X, placeLabels, type LabelCandidate } from './map-labels';

export interface MapRun {
  run: Run;
  score: number; // score at the selected timeline hour
  popupHtml: string;
  // The scoring variant runs the line backwards (reverse wind):
  // start dot / finish arrow swap ends so direction on the map
  // matches the direction being scored at this hour.
  reversed?: boolean;
}

// A point spot on the unified map (surf / pump). `id` is
// kind-prefixed ("surf:tay-street") so selection state can name any
// item on the map without collisions between disciplines.
export interface MapPin {
  id: string;
  kind: 'surf' | 'pump';
  name: string;
  shortName: string;
  lat: number;
  lng: number;
  score: number; // score at the selected timeline hour
  popupHtml: string;
}

// Score pin: the number is the point (colour alone would need a
// legend and fails colour-blind readers), in the score's traffic
// light. Shape distinguishes discipline when several are shown:
// pump is a circle, surf a rounded square (the map legend says so).
const pinIcon = (pin: MapPin): L.DivIcon => L.divIcon({
  className: 'spot-pin-icon',
  html: `<span class="spot-pin ${pin.kind} ${light(pin.score)}">${pin.score}</span>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -20],
});

// Leaflet evaluates function popup content when the popup opens, and
// setPopupContent accepts the same function at runtime — but its
// types only admit that for bindPopup, not setPopupContent. This
// wrapper is the one place that bridges the gap, typed to exactly
// the lazy-content shape used here instead of `as any`.
type LazyPopupLayer<T extends L.Layer> = T & {
  setPopupContent(content: string | (() => string)): T;
};
const setLazyPopupContent = <T extends L.Layer>(layer: T, content: () => string): void => {
  (layer as LazyPopupLayer<T>).setPopupContent(content);
};

// Per-run Leaflet layers kept together, rather than stashing extra
// properties on the polyline objects with `as any`.
interface RunLayers {
  run: Run;
  line: L.Polyline;
  hit: L.Polyline;
  start: L.CircleMarker;
  finish: L.Marker;
  html: string;
  label?: L.Marker;
  labelKey: string;
}

interface PinLayers {
  marker: L.Marker;
  html: string;
  score: number;
  label?: L.Marker;
  labelKey: string;
}

// A permanent name label the layout pass may place. Anchors are
// points the label can attach to (along a run line, or a pin);
// map-labels.ts picks anchor+offset per label so pills never
// cover each other (see its UX rules).
interface DesiredLabel {
  id: string;
  text: string;
  className: string;
  priority: number;
  anchors: [number, number][];
  // Screen-space line tangent per anchor (runs only), so the
  // pill can offset perpendicular beside the line.
  tangents?: [number, number][];
  kind: 'run' | 'pin';
  onClick: () => void;
}

const escHtml = (t: string): string =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Pill width for placement maths, measured the way it renders
// (0.66rem/600 + horizontal padding + border) rather than guessed
// per character: long Coromandel names are exactly where a guess
// under-measures and pills collide.
let measureCtx: CanvasRenderingContext2D | null = null;
const labelWidth = (text: string): number => {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 6.5 + MAP_LABEL_PAD_X * 2 + 2;
  measureCtx.font = `600 ${MAP_LABEL_FONT_PX}px system-ui, sans-serif`;
  return Math.ceil(measureCtx.measureText(text).width) + MAP_LABEL_PAD_X * 2 + 2;
};

// Screen-space tangent at an arc-length fraction (x east,
// y south), for perpendicular label offset.
const tangentAtFraction = (path: [number, number][], f: number): [number, number] => {
  const a = pointAtFraction(path, Math.max(0, f - 0.02));
  const b = pointAtFraction(path, Math.min(1, f + 0.02));
  return [(b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180), -(b[0] - a[0])];
};

// Travel bearing (degrees clockwise from north) of a path end
// segment, for the finish arrowhead.
const endBearing = (path: [number, number][], reversed: boolean): number => {
  const [a, b] = reversed
    ? [path[1], path[0]] : [path[path.length - 2], path[path.length - 1]];
  const dy = b[0] - a[0];
  const dx = (b[1] - a[1]) * Math.cos((a[0] * Math.PI) / 180);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
};

// The one map for every discipline (Steven, 22 Dec 2026): downwind
// run lines and/or surf/pump score pins, chosen by the Show control
// in UnifiedMap. Wind/swell animation layers ride along whichever
// spots are shown.
export default function MapView({ runs, pins = [], showLabels = true, selectedId = null, onSelect, onPopupOpenChange, grid, gridHour, layer, swells, centre = [-37.68, 176.25], swellMask, focusBounds = null }: {
  centre?: [number, number];
  swellMask?: [number, number][];
  // Focus preset frame (Auckland North/Hibiscus/Harbour): fit
  // this instead of every shown item. Null = fit shown set.
  focusBounds?: [[number, number], [number, number]] | null;
  runs: MapRun[];
  pins?: MapPin[];
  // Permanent name labels beside pins. Off when everything is shown:
  // nine labels over the harbour cluster at the all-spots zoom are
  // an unreadable pile; tap a pin for its name instead.
  showLabels?: boolean;
  // Kind-prefixed id ("downwind:<run>", "surf:<id>", "pump:<slug>")
  // whose popup should be open (deep link / Back-forward).
  selectedId?: string | null;
  // Pin/line clicks write selection back; popup close clears it
  // (closedId says whose popup closed, so the page only clears a
  // selection it owns).
  onSelect?: (id: string | null, closedId?: string) => void;
  // Any popup open/closed, whoever it belongs to (a foreign
  // discipline's popup in All view is never the selection, so
  // selectedId can't answer this). UnifiedMap hides the legend
  // while a popup is open: the legend lives in the z-1000 bottom
  // stack above Leaflet's popup pane, so on a phone it sat on top
  // of the popup text whenever the popup reached that far down
  // (Steven, 24 Dec 2026). The timeline stays — scrubbing with a
  // popup open is the point of the popup updating per hour.
  onPopupOpenChange?: (open: boolean) => void;
  grid?: WindGrid | null;
  gridHour: number;
  layer: 'wind' | 'swell' | 'off';
  swells: { kind: string; heightM: number; dir: number; periodS: number }[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const linesRef = useRef<Map<string, RunLayers>>(new Map());
  const pinsRef = useRef<Map<string, PinLayers>>(new Map());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onPopupOpenChangeRef = useRef(onPopupOpenChange);
  onPopupOpenChangeRef.current = onPopupOpenChange;
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  // Set during teardown: map.remove() closes any open popup, and
  // that popupclose must not clear the selection — switching to the
  // list tab with a popup open should land on that item's card.
  const tearingDownRef = useRef(false);
  // Suppress popupclose->clear-selection while we close a popup
  // ourselves (refit after a Show switch, or the selected item
  // leaving the shown set): the selection survives the switch and
  // its popup reopens, autopanned clear of the controls, when the
  // item is shown again.
  const suppressCloseRef = useRef(false);
  const fittedFor = useRef<string>('');
  // Focus bounds arrive as a fresh union array when a selection
  // widens the frame; key the refit on the values, not identity,
  // or every timeline scrub would refit the map.
  const focusKey = focusBounds ? focusBounds.flat().join(',') : 'all';
  const focusBoundsRef = useRef(focusBounds);
  focusBoundsRef.current = focusBounds;
  const desiredLabelsRef = useRef<DesiredLabel[]>([]);
  // Collision-aware label layout (map-labels.ts): runs after every
  // render pass (timeline scrub changes scores/priorities), after
  // pan/zoom settles (anchors move in container pixels), and on
  // resize. During a pan labels ride the map together, so their
  // relative separation cannot change — no per-frame work.
  const layoutLabels = () => {
    const map = mapRef.current;
    if (!map) return;
    const size = map.getSize();
    const desired = desiredLabelsRef.current;
    const items = desired.map((d) => {
      const width = labelWidth(d.text);
      const fractions = d.kind === 'run'
        ? [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86] : [0];
      const candidates: LabelCandidate[] = [];
      d.anchors.forEach((anchor, ai) => {
        const pt = map.latLngToContainerPoint(anchor);
        for (const o of labelOffsets(d.kind, width, d.tangents?.[ai])) {
          candidates.push({
            anchorX: pt.x, anchorY: pt.y,
            offsetX: o.offsetX, offsetY: o.offsetY,
            cost: Math.abs((fractions[ai] ?? 0.5) - 0.5) * 160 + o.cost,
          });
        }
      });
      // Placement uses the 44px hit size, not just the 24px
      // visual pill, so invisible hit margins never overlap.
      return {
        id: d.id, width: Math.max(width, MAP_LABEL_HIT_H),
        height: MAP_LABEL_HIT_H, priority: d.priority, candidates,
      };
    });
    const bottomInset = size.x < 640 ? 150 : 112;
    const placed = placeLabels(items,
      { x: 8, y: 64, w: Math.max(0, size.x - 16), h: Math.max(0, size.y - 64 - bottomInset) },
      [...pinsRef.current.values()].map((e) => {
        const pt = map.latLngToContainerPoint(e.marker.getLatLng());
        return { x: pt.x - 17, y: pt.y - 17, w: 34, h: 34 };
      }));
    for (const d of desired) {
      const entry = d.id.startsWith('downwind:')
        ? linesRef.current.get(d.id.slice('downwind:'.length))
        : pinsRef.current.get(d.id);
      if (!entry) continue;
      const choice = placed.get(d.id);
      if (!choice) {
        entry.label?.remove();
        entry.label = undefined;
        entry.labelKey = '';
        continue;
      }
      const width = labelWidth(d.text);
      const anchorLatLng = map.containerPointToLatLng([choice.anchorX, choice.anchorY]);
      const key = `${d.text}|${anchorLatLng.lat.toFixed(5)},${anchorLatLng.lng.toFixed(5)}|${Math.round(choice.offsetX)},${choice.offsetY}`;
      if (entry.label && entry.labelKey === key) continue;
      entry.labelKey = key;
      const hitW = Math.max(width, MAP_LABEL_HIT_H);
      const icon = L.divIcon({
        className: 'map-label-icon',
        html: `<span class="${d.className} map-name-label" style="width:${width}px">${escHtml(d.text)}</span>`,
        iconSize: [hitW, MAP_LABEL_HIT_H],
        iconAnchor: [hitW / 2 - choice.offsetX, MAP_LABEL_HIT_H / 2 - choice.offsetY],
      });
      if (!entry.label) {
        entry.label = L.marker(anchorLatLng, { icon, keyboard: false, zIndexOffset: 1000 })
          .addTo(map);
        entry.label.on('click', d.onClick);
      } else {
        entry.label.setLatLng(anchorLatLng);
        entry.label.setIcon(icon);
      }
    }
    // Labels no longer desired (score dropped out of top 3, Show
    // switched to All, item left the shown set): remove markers.
    const desiredIds = new Set(desired.map((d) => d.id));
    for (const [id, e] of linesRef.current) {
      if (!desiredIds.has(`downwind:${id}`) && e.label) {
        e.label.remove(); e.label = undefined; e.labelKey = '';
      }
    }
    for (const [id, e] of pinsRef.current) {
      if (!desiredIds.has(id) && e.label) {
        e.label.remove(); e.label = undefined; e.labelKey = '';
      }
    }
  };
  const layoutLabelsRef = useRef(layoutLabels);
  layoutLabelsRef.current = layoutLabels;
  // The popup currently open, whoever it belongs to. In the All view
  // a pin/line from another discipline opens its popup without
  // becoming the page's selection (selectedId only names the arrival
  // discipline's items), so refit/resize handling keyed on
  // selectedId alone left those popups parked wherever the refit
  // moved the map — clipped off the edge or under the controls.
  const openPopupId = (): string | null => {
    for (const [id, entry] of pinsRef.current) {
      if (entry.marker.isPopupOpen()) return id;
    }
    for (const [id, entry] of linesRef.current) {
      if (entry.line.isPopupOpen() || entry.hit.isPopupOpen()) return `downwind:${id}`;
    }
    return null;
  };
  const reopenPopup = (id: string) => {
    const pin = pinsRef.current.get(id);
    if (pin) { pin.marker.openPopup(); return; }
    if (id.startsWith('downwind:')) {
      linesRef.current.get(id.slice('downwind:'.length))?.line.openPopup();
    }
  };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Initial view only (fitBounds takes over once spots render), so
  // centre is read once at map creation, not an effect dependency.
  const centreRef = useRef(centre);
  const animRef = useRef({ grid, gridHour, layer, swells, swellMask });
  animRef.current = { grid, gridHour, layer, swells, swellMask };

  useEffect(() => {
    if (!ref.current) return;
    tearingDownRef.current = false; // StrictMode remount after teardown
    // Offset lines (run.mapOffsetPx) are separated by screen
    // pixels, so their lat/lngs depend on zoom: redraw line + hit
    // line together whenever zoom settles, keeping taps on the
    // line the user sees. Reads refs only, so the handler
    // registered at map creation stays valid across renders.
    const refreshOffsetLines = () => {
      const m = mapRef.current;
      if (!m) return;
      for (const entry of linesRef.current.values()) {
        if (!entry.run.mapOffsetPx) continue;
        const drawn = displayPath(entry.run, metersPerPixel(entry.run.path[0][0], m.getZoom()));
        entry.line.setLatLngs(drawn);
        entry.hit.setLatLngs(drawn);
      }
    };
    if (!mapRef.current) {
      // Attribution is rendered by UnifiedMap as a tiny line in the
      // bottom stack (below the timeline); Leaflet's own control
      // floated up over run labels once the legend joined the stack.
      mapRef.current = L.map(ref.current, { zoomControl: false, attributionControl: false,
        // No CSS zoom animation: leaving for the list mid-animation
        // (Back button) let Leaflet's transition-end handler fire on
        // the removed map and throw. Particles pause on zoom anyway.
        zoomAnimation: false }).setView(centreRef.current, 11);
      L.control.zoom({ position: 'topright' }).addTo(mapRef.current);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 17,
      }).addTo(mapRef.current);
      mapRef.current.on('zoomend', refreshOffsetLines);
      mapRef.current.on('moveend zoomend resize', () => layoutLabelsRef.current());
      // Legend visibility follows the popup (see onPopupOpenChange).
      // A close we suppress (refit/resize close-then-reopen) must
      // not flash the legend back for a frame; the main effect
      // reconciles the true state after every render pass, which
      // also covers a popup whose layer left the shown set.
      mapRef.current.on('popupopen', () => onPopupOpenChangeRef.current?.(true));
      mapRef.current.on('popupclose', () => {
        if (!tearingDownRef.current && !suppressCloseRef.current) {
          onPopupOpenChangeRef.current?.(false);
        }
      });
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
    for (const { run, score, popupHtml, reversed } of runs) {
      seen.add(run.id);
      const color = resolveToken(scoreToken(light(score)));
      let entry = linesRef.current.get(run.id);
      if (!entry) {
        // Smoothed (and sideways-offset where the run declares it)
        // display line; hit line below uses the identical geometry.
        const drawn = displayPath(run, metersPerPixel(run.path[0][0], map.getZoom()));
        const line = L.polyline(drawn, { weight: 5, opacity: 0.95 }).addTo(map);
        const bindLazy = (layer: L.Polyline) => {
          const content = (): string => linesRef.current.get(run.id)?.html ?? '';
          // Autopan clear of the centred controls (top) and timeline
          // (bottom); Leaflet's default 5px padding happily parks the
          // popup underneath both.
          layer.bindPopup(content, {
            autoPanPaddingTopLeft: L.point(12, 120),
            autoPanPaddingBottomRight: L.point(12, 120),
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
          layer.on('popupclose', () => {
            setLazyPopupContent(layer, content);
            const id = `downwind:${run.id}`;
            if (!tearingDownRef.current && !suppressCloseRef.current && selectedRef.current === id) onSelectRef.current?.(null, id);
          });
          layer.on('click', () => {
            const id = `downwind:${run.id}`;
            if (selectedRef.current !== id) onSelectRef.current?.(id);
          });
        };
        bindLazy(line);
        // A 5px line is a hard tap target on a phone; an invisible wider
        // line underneath carries the same popup.
        const hit = L.polyline(drawn, { weight: run.mapHitPx ?? 22, opacity: 0 }).addTo(map);
        bindLazy(hit);
        // Non-interactive: the start dot sits on top of the hit line and
        // would otherwise swallow taps meant to open the popup. The
        // offset tapers to zero at the start, so the dot stays on
        // the true endpoint and on the drawn line.
        const start = L.circleMarker(run.path[0], { radius: 5, fillOpacity: 1, interactive: false });
        start.addTo(map);
        // Finish arrowhead: start dot alone left direction to be
        // guessed from the name (Steven's Coromandel review, 25 Dec
        // 2026). Non-interactive like the dot; updated per hour
        // below because a reverse variant travels the other way.
        const finish = L.marker(run.path[run.path.length - 1], {
          icon: L.divIcon({ className: 'run-finish-icon', html: '', iconSize: [18, 18], iconAnchor: [9, 9] }),
          interactive: false, keyboard: false,
        }).addTo(map);
        entry = { run, line, hit, start, finish, html: popupHtml, labelKey: '' };
        linesRef.current.set(run.id, entry);
      }
      entry.run = run;
      entry.html = popupHtml;
      entry.line.setStyle({ color });
      entry.start.setStyle({ color, fillColor: color });
      entry.start.setLatLng(reversed ? run.path[run.path.length - 1] : run.path[0]);
      entry.finish.setLatLng(reversed ? run.path[0] : run.path[run.path.length - 1]);
      entry.finish.setIcon(L.divIcon({
        className: 'run-finish-icon',
        html: `<span class="run-finish-arrow" style="color:${color};transform:rotate(${endBearing(run.path, !!reversed)}deg)">▲</span>`,
        iconSize: [18, 18], iconAnchor: [9, 9],
      }));
      if (entry.line.isPopupOpen()) entry.line.setPopupContent(popupHtml);
      if (entry.hit.isPopupOpen()) entry.hit.setPopupContent(popupHtml);
    }
    // Name labels for the top few runs (plus the selected one):
    // anonymous coloured lines forced a tap per line to learn what
    // anything was (fresh-eyes review). All 14 Tauranga labels
    // would pile up in the harbour cluster, so only the best three
    // at the timeline hour are named, with the score so the label
    // also ranks them. Hidden in All view (showLabels false),
    // where pin labels are already off. Placement is
    // collision-aware (layoutLabels/map-labels.ts): labels move
    // along their line before they may cover another pill.
    const desired: DesiredLabel[] = [];
    if (showLabels) {
      const labelledIds = new Set<string>();
      // Top 3 among runs intersecting the focus frame: at the
      // Hibiscus default, a top-scoring Leigh run's label would
      // otherwise spend a slot off-screen and leave the visible
      // cluster anonymous.
      const inFrame = ([lat, lng]: [number, number]): boolean => {
        const b = focusBoundsRef.current;
        return !b || (lat >= b[0][0] && lat <= b[1][0] && lng >= b[0][1] && lng <= b[1][1]);
      };
      // Very long expert lines (Leigh → Takapuna, 65 km) pass
      // through every frame; labelling them in a focus view
      // steals a slot from the local runs the focus is for.
      // All view and selection still label them.
      const labelable = [...runs]
        .filter(({ run }) => !focusBoundsRef.current
          || parseFloat(run.distanceKm ?? '0') <= 40)
        .sort((a, b) => b.score - a.score);
      // First pass: label anchor (path midpoint) inside the
      // frame, not merely an endpoint touching it:
      // Shakespear/Long Bay/Leigh all finish at Takapuna, so
      // endpoint-touch put their labels over the Harbour focus
      // instead of the harbour run itself.
      for (const r of labelable) {
        if (labelledIds.size >= 3) break;
        if (inFrame(pointAtFraction(r.run.path, 0.5))) labelledIds.add(r.run.id);
      }
      // Fill pass: a frame whose runs mostly terminate there
      // (Harbour: only Hobsonville's midpoint is inside, and
      // with the Coast area filter none is) would otherwise
      // show anonymous lines. Runs whose path enters the frame
      // take the remaining slots; placement picks an anchor
      // fraction inside the viewport.
      for (const r of labelable) {
        if (labelledIds.size >= 3) break;
        if (r.run.path.some((pt) => inFrame(pt))) labelledIds.add(r.run.id);
      }
      if (selectedRef.current?.startsWith('downwind:')) {
        labelledIds.add(selectedRef.current.slice('downwind:'.length));
      }
      for (const { run, score } of runs) {
        if (!labelledIds.has(run.id)) continue;
        const entry = linesRef.current.get(run.id);
        if (!entry) continue;
        const drawn = displayPath(run, metersPerPixel(run.path[0][0], map.getZoom()));
        const fractions = [0.5, 0.38, 0.62, 0.26, 0.74, 0.14, 0.86];
        const anchors = fractions.map((f) => pointAtFraction(drawn, f));
        const tangents = fractions.map((f) => tangentAtFraction(drawn, f));
        desired.push({
          id: `downwind:${run.id}`,
          text: `${run.name} · ${score}`,
          className: 'run-label',
          // Selected keeps the natural spot; then score order.
          priority: (selectedRef.current === `downwind:${run.id}` ? 10000 : 1000) + score,
          anchors, tangents, kind: 'run',
          // Interactive: a name+score pill reads as a button, so it
          // must behave as one (Steven, 24 Dec 2026).
          onClick: () => {
            const id = `downwind:${run.id}`;
            if (selectedRef.current !== id) onSelectRef.current?.(id);
            entry.line.openPopup(anchors[0]);
          },
        });
      }
    }
    // Best-scoring line on top: Wellington's Petone ↔ Eastbourne
    // pair shares identical geometry in reverse, so draw order
    // decided whether the map showed the green run or the red
    // reverse over it (and which popup a tap opened).
    for (const { run } of [...runs].sort((a, b) => a.score - b.score)) {
      const entry = linesRef.current.get(run.id);
      entry?.line.bringToFront();
      entry?.hit.bringToFront();
      entry?.start.bringToFront();
      entry?.finish.setZIndexOffset(600);
    }
    suppressCloseRef.current = true;
    for (const [id, entry] of linesRef.current) {
      if (!seen.has(id)) {
        entry.line.remove();
        entry.hit.remove();
        entry.start.remove();
        entry.finish.remove();
        entry.label?.remove();
        linesRef.current.delete(id);
      }
    }
    const seenPins = new Set<string>();
    for (const pin of pins) {
      seenPins.add(pin.id);
      let entry = pinsRef.current.get(pin.id);
      if (!entry) {
        const marker = L.marker([pin.lat, pin.lng], {
          icon: pinIcon(pin),
          title: `${pin.name} — score ${pin.score}`,
          keyboard: true,
        }).addTo(map);
        const content = (): string => pinsRef.current.get(pin.id)?.html ?? '';
        marker.bindPopup(content, {
          autoPanPaddingTopLeft: L.point(12, 120),
          autoPanPaddingBottomRight: L.point(12, 120),
        });
        marker.on('popupopen', () => {
          const popup = marker.getPopup();
          if (popup) {
            popup.options.maxWidth = Math.min(300, window.innerWidth - 48);
            popup.options.minWidth = Math.min(240, window.innerWidth - 64);
            popup.update();
          }
        });
        marker.on('popupclose', () => {
          setLazyPopupContent(marker, content);
          if (!tearingDownRef.current && !suppressCloseRef.current && selectedRef.current === pin.id) onSelectRef.current?.(null, pin.id);
        });
        marker.on('click', () => {
          if (selectedRef.current !== pin.id) onSelectRef.current?.(pin.id);
        });
        entry = { marker, html: pin.popupHtml, score: pin.score, labelKey: '' };
        pinsRef.current.set(pin.id, entry);
      }
      entry.html = pin.popupHtml;
      if (entry.score !== pin.score) {
        entry.score = pin.score;
        entry.marker.setIcon(pinIcon(pin));
        entry.marker.options.title = `${pin.name} — score ${pin.score}`;
        // Leaflet copies options.title onto the element only when the
        // marker is created; updating the option alone left the
        // hover/accessible title naming the first hour's score while
        // the pin showed the timeline hour's.
        entry.marker.getElement()?.setAttribute('title', entry.marker.options.title);
      }
      if (entry.marker.isPopupOpen()) entry.marker.setPopupContent(pin.popupHtml);
      // Permanent short-name label beside the pin: anonymous dots a
      // kilometre apart help nobody, and hover-only labels don't
      // exist on touch. Hidden in the All view (see showLabels).
      // Placement is collision-aware like run labels: clustered
      // pins (Playgrounds/Main Beach) move their pills around the
      // pin instead of stacking them.
      if (showLabels) {
        desired.push({
          id: pin.id, text: pin.shortName, className: 'spot-label',
          priority: (selectedRef.current === pin.id ? 10000 : 1000) + pin.score,
          anchors: [[pin.lat, pin.lng]], kind: 'pin',
          onClick: () => {
            if (selectedRef.current !== pin.id) onSelectRef.current?.(pin.id);
            entry.marker.openPopup();
          },
        });
      }
    }
    for (const [id, entry] of pinsRef.current) {
      if (!seenPins.has(id)) {
        entry.marker.remove();
        entry.label?.remove();
        pinsRef.current.delete(id);
      }
    }
    suppressCloseRef.current = false;
    let reopenPending = false;
    const key = [...runs.map((r) => `downwind:${r.run.id}`), ...pins.map((p) => p.id)].sort().join(',')
      + `|focus:${focusKey}`;
    if ((runs.length || pins.length) && key !== fittedFor.current) {
      fittedFor.current = key;
      // A popup left open across the refit ends up parked under the
      // tab bar, or clipped off an edge (autopan only runs on
      // open). Close it for the refit and reopen after, so autopan
      // places it clear. Any open popup, not just the selected
      // item's: a foreign-discipline pin/line in the All view is
      // never the selection, and its popup clipped exactly this
      // way on a Show/area switch.
      const reopenId = openPopupId();
      const wasOpen = reopenId !== null;
      if (wasOpen) {
        suppressCloseRef.current = true;
        map.closePopup();
        suppressCloseRef.current = false;
      }
      // Keep fitted spots clear of the centred controls (top) and
      // the timeline bar (bottom), not just 30px from the edges.
      // Pins-only views cap the zoom so a tight cluster (pump spots)
      // doesn't fill a wide desktop with empty bay; room on the
      // right for permanent labels when they're on.
      map.fitBounds(focusBoundsRef.current ? L.latLngBounds(focusBoundsRef.current) : L.latLngBounds([
        ...runs.flatMap((r) => r.run.path),
        ...pins.map((p) => [p.lat, p.lng] as [number, number]),
      ]), {
        // Top clears just the tab bar now the Show control lives in
        // the options; bottom clears the slim timeline, plus the
        // All-view legend when labels are off.
        paddingTopLeft: [30, 92],
        paddingBottomRight: [showLabels && pins.length ? 90 : 30, showLabels ? 112 : 140],
        maxZoom: runs.length ? undefined : 14,
      });
      // fitBounds may have changed zoom under the offset lines;
      // zoomend will also fire, but refresh now so the first paint
      // at the fitted zoom already has the right separation.
      refreshOffsetLines();
      // Reopen only when the popup's anchor is inside the new
      // frame. A foreign-discipline popup (Show=All pin on the
      // downwind map) is not the selection, so UnifiedMap cannot
      // clear it on a focus change; reopening it outside the
      // frame autopanned the map straight back, and the focus
      // tap appeared to do nothing (QA 26 Dec 2026).
      const reopenAnchor = reopenId
        ? pinsRef.current.get(reopenId)?.marker.getLatLng()
          ?? (reopenId.startsWith('downwind:')
            ? L.latLng(pointAtFraction(
              linesRef.current.get(reopenId.slice('downwind:'.length))?.run.path ?? [[0, 0]], 0.5))
            : undefined)
        : undefined;
      // Compare against the focus frame, not the viewport: a
      // portrait phone shows far beyond the fitted bounds, so
      // the anchor can be on-screen yet outside the chosen
      // focus, and reopening autopans back to it.
      const fb = focusBoundsRef.current;
      const anchorInFrame = !!reopenAnchor && (fb
        ? reopenAnchor.lat >= fb[0][0] && reopenAnchor.lat <= fb[1][0]
          && reopenAnchor.lng >= fb[0][1] && reopenAnchor.lng <= fb[1][1]
        : map.getBounds().contains(reopenAnchor));
      if (wasOpen && reopenId && anchorInFrame) {
        reopenPending = true;
        requestAnimationFrame(() => reopenPopup(reopenId));
      }
    }
    // Reconcile legend visibility with the popup actually open:
    // a suppressed close whose popup never reopens (its layer left
    // the shown set on a Show/area switch) would otherwise leave
    // the legend hidden until the next popup cycle. Runs on every
    // scrub too; the parent's state setter bails out when the
    // value is unchanged. Skipped while a refit reopen is pending:
    // the popup is momentarily closed but coming straight back,
    // and reporting that would flash the legend for a frame.
    desiredLabelsRef.current = desired;
    layoutLabels();
    // fitBounds/invalidateSize can settle after this pass; one
    // frame later the container points are final.
    requestAnimationFrame(() => layoutLabelsRef.current());
    if (!reopenPending) onPopupOpenChangeRef.current?.(openPopupId() !== null);
  }, [runs, pins, showLabels, selectedId, focusKey]);

  // Deep link / Back-forward: open the selected item's popup when
  // the URL names one that isn't open. Clicks already open theirs
  // via Leaflet, so this only fires for arrivals and history moves.
  useEffect(() => {
    if (!selectedId) return;
    const pin = pinsRef.current.get(selectedId);
    if (pin && !pin.marker.isPopupOpen()) { pin.marker.openPopup(); return; }
    if (selectedId.startsWith('downwind:')) {
      const entry = linesRef.current.get(selectedId.slice('downwind:'.length));
      if (entry && !entry.line.isPopupOpen() && !entry.hit.isPopupOpen()) entry.line.openPopup();
    }
    // runs/pins identity changes on every timeline scrub; only the
    // selection (or the shown set changing under it) retriggers.
  }, [selectedId, runs.length, pins.length]);

  // Rotating/resizing with a popup open: Leaflet sized and autopanned
  // it for the old viewport, so it can end up wider than the new one
  // and clipped off an edge. Reopen it (autopan + width rules run on
  // open) only when it actually no longer fits, so ordinary resizes
  // don't make the map jump.
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const onResize = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const map = mapRef.current;
        const id = openPopupId();
        if (!map || !id) return;
        const el = map.getContainer().querySelector('.leaflet-popup');
        if (!el) return;
        const r = el.getBoundingClientRect();
        if (r.left >= 0 && r.right <= window.innerWidth
          && r.top >= 0 && r.bottom <= window.innerHeight) return;
        suppressCloseRef.current = true;
        map.closePopup();
        suppressCloseRef.current = false;
        reopenPopup(id);
      }, 150);
    };
    window.addEventListener('resize', onResize);
    return () => { clearTimeout(t); window.removeEventListener('resize', onResize); };
    // openPopupId/reopenPopup read refs only.
  }, []);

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
      const { grid, gridHour, layer, swells, swellMask } = animRef.current;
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
        // Mask to water: clip wavefronts to the location's
        // approximate water polygon so they don't draw over land.
        const WATER = swellMask ?? [];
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
      // Fewer particles at wide zoom: the same pool spread over
      // 70 km of Auckland read as dense streaks over land and
      // competed with the run lines (26 Dec 2026 screenshot).
      // Density only — particle speed still honestly tracks wind.
      const zoomScale = map.getZoom() <= 9 ? 0.45 : map.getZoom() === 10 ? 0.7 : 1;
      const MAX = Math.round((size.x < 640 ? 350 : 700) * zoomScale);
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
tearingDownRef.current = true;
    mapRef.current?.stop();
    mapRef.current?.remove();
    mapRef.current = null;
    desiredLabelsRef.current = [];
    linesRef.current.clear();
    pinsRef.current.clear();
    fittedFor.current = '';
  }, []);

  return (
    <>
      <div ref={ref} className="map-full" />
      <canvas ref={canvasRef} className="wind-canvas" aria-hidden />
    </>
  );
}
