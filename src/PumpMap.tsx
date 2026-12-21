import { useEffect, useRef } from 'react';
import L from 'leaflet';
// Own CSS import: lazy-loaded separately from MapView, so opening the
// dock-start map (or expanding a spot card) before ever opening the
// downwind map must not depend on MapView's stylesheet.
import 'leaflet/dist/leaflet.css';
import { SPOTS, spotShortName, spotSlug, type Spot } from './pump-scoring';
import { light } from './scoring';
import { resolveToken, type TokenName } from './theme';

export interface MapSpot {
  spot: Spot;
  score: number; // score at the selected timeline hour
  popupHtml: string;
}

// Leaflet evaluates function popup content when the popup opens, and
// setPopupContent accepts the same function at runtime — but its
// types only admit that for bindPopup, not setPopupContent. Same
// bridge as MapView's, typed to the lazy-content shape used here.
type LazyPopupMarker = L.Marker & {
  setPopupContent(content: string | (() => string)): L.Marker;
};
const setLazyPopupContent = (marker: L.Marker, content: () => string): void => {
  (marker as LazyPopupMarker).setPopupContent(content);
};

interface SpotLayers {
  marker: L.Marker;
  html: string;
  score: number;
}

// Score pin: the number is the point (colour alone would need a
// legend and fails colour-blind readers), in the score's traffic
// light. Rebuilt only when the score changes, not every render.
const pinIcon = (score: number): L.DivIcon => L.divIcon({
  className: 'spot-pin-icon',
  html: `<span class="spot-pin ${light(score)}">${score}</span>`,
  iconSize: [34, 34],
  iconAnchor: [17, 17],
  popupAnchor: [0, -20],
});

// Full-screen dock-start map: one pin per spot, coloured/numbered by
// score at the timeline hour, click/tap (or Enter on a focused pin)
// opens the spot popup. No wind-particle layer like downwind: these
// are point spots where calm is the story, and the timeline label +
// pin scores carry the conditions without animating a harbour the
// spots mostly shelter from. `selectedSlug` is the ?spot= deep link:
// its popup opens on arrival, pin clicks write it back (replace, via
// onSelect), and closing the popup clears it — so a copied link
// reproduces this screen, matching downwind's ?run= on the map.
export default function PumpMap({ spots, selectedSlug, onSelect }: {
  spots: MapSpot[];
  selectedSlug: string | null;
  onSelect: (slug: string | null) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layersRef = useRef<Map<string, SpotLayers>>(new Map());
  const fittedRef = useRef(false);
  // Callbacks/props the Leaflet handlers close over: keep the latest
  // in refs so handlers bound once never write a stale selection.
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const selectedRef = useRef(selectedSlug);
  selectedRef.current = selectedSlug;
  // Set during teardown: map.remove() closes any open popup, and
  // that popupclose must not clear ?spot= — the user switching to
  // the Spots tab with a popup open expects that spot's card open,
  // not the selection wiped by the map unmounting.
  const tearingDownRef = useRef(false);

  useEffect(() => {
    if (!ref.current) return;
    tearingDownRef.current = false; // StrictMode remount after teardown
    if (!mapRef.current) {
      mapRef.current = L.map(ref.current, { zoomControl: false,
        // No CSS zoom animation, same reason as MapView: leaving
        // mid-animation let Leaflet's transition-end handler fire on
        // the removed map and throw.
        zoomAnimation: false }).setView([-37.657, 176.174], 13);
      L.control.zoom({ position: 'topright' }).addTo(mapRef.current);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 17,
      }).addTo(mapRef.current);
      setTimeout(() => mapRef.current?.invalidateSize(), 50);
    }
    const map = mapRef.current;
    for (const { spot, score, popupHtml } of spots) {
      const key = spot.name;
      let entry = layersRef.current.get(key);
      if (!entry) {
        const marker = L.marker([spot.lat, spot.lng], {
          icon: pinIcon(score),
          title: `${spot.name} — score ${score}`,
          keyboard: true,
        }).addTo(map);
        const content = (): string => layersRef.current.get(key)?.html ?? '';
        // Autopan clear of the centred tab bar (top) and timeline
        // (bottom), same padding as downwind's run popups.
        marker.bindPopup(content, {
          autoPanPaddingTopLeft: L.point(12, 120),
          autoPanPaddingBottomRight: L.point(12, 140),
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
          // Closing the selected spot's popup clears ?spot=, unless
          // another pin's popup is taking over (Leaflet closes the
          // old popup first; that pin's click already wrote its own
          // slug, so selectedRef no longer names this spot).
          if (!tearingDownRef.current && selectedRef.current === spotSlug(spot.name)) onSelectRef.current(null);
        });
        marker.on('click', () => {
          // Clicking the open pin toggles its popup closed (Leaflet)
          // and popupclose clears the selection; writing the slug
          // again here would resurrect it and reopen the popup.
          if (selectedRef.current !== spotSlug(spot.name)) onSelectRef.current(spotSlug(spot.name));
        });
        // Permanent short-name label beside the pin: five spots a
        // kilometre apart are otherwise five anonymous dots, and
        // hover-only labels don't exist on touch.
        marker.bindTooltip(spotShortName(spot.name), {
          permanent: true,
          direction: 'right',
          offset: L.point(14, 0),
          className: 'spot-label',
        });
        entry = { marker, html: popupHtml, score };
        layersRef.current.set(key, entry);
      }
      entry.html = popupHtml;
      if (entry.score !== score) {
        entry.score = score;
        entry.marker.setIcon(pinIcon(score));
        entry.marker.options.title = `${spot.name} — score ${score}`;
        // setIcon replaces the element; the tooltip rebinds itself,
        // but an open popup needs its content refreshed for the new
        // hour (scrubbing the timeline with a popup open).
        if (entry.marker.isPopupOpen()) entry.marker.setPopupContent(popupHtml);
      } else if (entry.marker.isPopupOpen()) {
        entry.marker.setPopupContent(popupHtml);
      }
    }
    if (spots.length && !fittedRef.current) {
      fittedRef.current = true;
      // Clear of the tab bar (top) and timeline (bottom), and with
      // room on the right for the permanent labels.
      map.fitBounds(L.latLngBounds(spots.map(({ spot }) => [spot.lat, spot.lng] as [number, number])), {
        paddingTopLeft: [40, 110],
        paddingBottomRight: [90, 140],
        // Five harbour spots on a wide desktop otherwise fit at a
        // zoom where they're a cluster in the middle of the bay.
        maxZoom: 14,
      });
    }
  }, [spots]);

  // Deep link / Back-forward: open the selected spot's popup when the
  // URL names one that isn't open. Pin clicks already open theirs via
  // Leaflet, so this only fires for arrivals and history moves.
  useEffect(() => {
    if (!selectedSlug) return;
    for (const { spot } of spots) {
      if (spotSlug(spot.name) !== selectedSlug) continue;
      const entry = layersRef.current.get(spot.name);
      if (entry && !entry.marker.isPopupOpen()) entry.marker.openPopup();
    }
    // spots identity changes on every timeline scrub; only the
    // selection should retrigger the open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSlug]);

  // Tear down on unmount (tab switch, route change) so tile layers
  // and listeners don't leak; refs reset for a clean remount.
  useEffect(() => () => {
    tearingDownRef.current = true;
    mapRef.current?.stop();
    mapRef.current?.remove();
    mapRef.current = null;
    layersRef.current.clear();
    fittedRef.current = false;
  }, []);

  return <div ref={ref} className="map-full" />;
}

// Small map in an expanded spot card: the spot pin at start-level
// zoom, the other spots as faint dots for orientation. Mirrors
// MiniMap's interaction choices (pan with mouse, no scroll-wheel
// zoom, touch drag off so it doesn't hijack page scroll).
export function SpotMiniMap({ spot, token }: { spot: Spot; token: TokenName }) {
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
    for (const other of SPOTS) {
      if (other.name === spot.name) continue;
      L.circleMarker([other.lat, other.lng], {
        radius: 4, color: resolveToken('white'), weight: 1.5,
        fillColor: resolveToken('muted-2'), fillOpacity: 0.9, interactive: false,
      }).addTo(map);
    }
    const color = resolveToken(token);
    L.circleMarker([spot.lat, spot.lng], {
      radius: 9, color: resolveToken('white'), weight: 2.5,
      fillColor: color, fillOpacity: 1, interactive: false,
    }).addTo(map);
    // Fixed zoom rather than fitBounds: a single point has no bounds,
    // and 15 shows the dock/ramp the start happens from.
    map.setView([spot.lat, spot.lng], 15);
    return () => { map.remove(); };
  }, [spot, token]);

  return (
    <div className="mini-map-wrap">
      <div ref={ref} className="mini-map" role="img" aria-label={`Map of ${spot.name}`} />
      <span className="mini-map-attr">© OpenStreetMap</span>
    </div>
  );
}

