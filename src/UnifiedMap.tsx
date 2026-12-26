import { Suspense, lazy, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { scoreRun } from './scoring';
import { scoreSpot, spotShortName, spotSlug } from './pump-scoring';
import type { LocationConfig } from './locations';
import { scoreSurfSpot } from './surf-scoring';
import { pumpSpotHours, runHours, surfSpotHours, type ForecastData } from './weather';
import { HOUR_MS, compactDayFmt, fmtDayLabel, fmtHour } from './nztime';
import { compass, tideKnown } from './conditions';
import { fetchWindGrid } from './windgrid';
import { pathPointAtFraction } from './run-path';
import { useStoredState } from './hooks';
import Tabs, { type TabItem } from './Tabs';
import Logo from './Logo';
import MapBoundary from './MapBoundary';
import {
  MAP_SHOW_LABELS, downwindPopup, mapReadoutTide, pumpPopup, surfPopup,
  type MapDiscipline, type MapShow,
} from './map-content';
import { MapLoading } from './Loading';

// Leaflet is ~150 kB and only the map view / expanded-card mini-maps
// need it, so load on demand instead of taxing every list visit.
const MapView = lazy(() => import('./MapView'));

type Area = 'all' | 'harbour' | 'coast' | 'lake';
type Layer = 'wind' | 'swell' | 'off';

function Segmented<T extends string>({ options, value, onChange, label, labels }: {
  options: readonly T[]; value: T; onChange: (v: T) => void; label: string;
  labels?: Record<T, string>;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={value === o}
          className={value === o ? 'active' : ''} onClick={() => onChange(o)}>
          {labels?.[o] ?? (o[0].toUpperCase() + o.slice(1))}
        </button>
      ))}
    </div>
  );
}

const surfShortName = (name: string) =>
  name.replace(' (Shark Alley)', '').replace(/^Mount /, '');

// The one map experience for all three disciplines (Steven, 22 Dec
// 2026): whichever page you arrive from, the map opens showing that
// discipline's spots; the Show control switches to Downwind / Surf /
// Pump / All. It started as a visible row under the tab bar, but
// Steven moved it into the map options the same day to give the map
// the screen space back — it leads the options card / cog popover,
// and the cog carries a badge whenever Show differs from the
// arrival discipline or the focus area differs from its default
// (Steven moved focus into settings 26 Dec 2026), so a
// non-default map never looks unexplained.
// Arrival context wins over any remembered choice: landing on the
// surf map to find pump pins because of a choice made last week
// would read as a bug, so Show lives in the URL (?show=all) for
// sharing/Back, defaults to the arrival discipline, and is
// deliberately not persisted.
export default function UnifiedMap({ location, discipline, tabItems, data, area: areaProp, onArea, layer: layerProp, onLayer, selectedId, onSelect }: {
  location: LocationConfig;
  discipline: MapDiscipline;
  tabItems: TabItem[];
  data: ForecastData;
  // Downwind owns area/layer in its nav hook (list filter + stored
  // prefs); surf/pump let this component own them via URL params.
  area?: Area;
  onArea?: (v: Area) => void;
  layer?: Layer;
  onLayer?: (v: Layer) => void;
  selectedId: string | null;
  onSelect: (id: string | null, closedId?: string) => void;
}) {
  const [searchParams, setSearchParams] = useSearchParams();
  const writeParams = (updates: Record<string, string | null>) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(updates)) {
        if (v === null) next.delete(k); else next.set(k, v);
      }
      return next;
    }, { replace: true });
  };
  const param = <T extends string>(name: string, allowed: readonly T[]): T | null => {
    const v = searchParams.get(name) as T | null;
    return v && allowed.includes(v) ? v : null;
  };

  const rawShow = param('show', ['downwind', 'surf', 'pump', 'all'] as const) ?? discipline;
  // No pump/surf spots at this location (Wellington pump, Taupō
  // both): a shared ?show=pump/surf link falls back to the arrival
  // discipline, canonicalised below.
  // 'all' with neither surf nor pump spots (Coromandel, Taupō,
  // Queenstown) shows the identical runs minus their labels, so
  // it falls back too and the Show control is hidden below.
  const show = (rawShow === 'pump' && location.pumpSpots.length === 0)
    || (rawShow === 'surf' && location.surfSpots.length === 0)
    || (rawShow === 'all' && location.surfSpots.length === 0 && location.pumpSpots.length === 0)
    ? discipline : rawShow;
  const setShow = (v: MapShow) => writeParams({ show: v === discipline ? null : v });

  const [storedLayer, setStoredLayer] = useStoredState<Layer>(
    'foil-spots:layer', 'wind', ['wind', 'swell', 'off']);
  const rawLayer = layerProp ?? param('layer', ['wind', 'swell', 'off'] as const) ?? storedLayer;
  // No ocean swell on a lake: a remembered/shared swell layer reads
  // as wind here (stored pref untouched for sea locations).
  const layer = !location.tideStation && rawLayer === 'swell' ? 'wind' : rawLayer;
  const setLayer = (v: Layer) => {
    if (onLayer) { onLayer(v); return; }
    setStoredLayer(v);
    writeParams({ layer: v === 'wind' ? null : v });
  };

  // Area options this location actually has runs for (Wellington is
  // all harbour): offering Coast there was a no-op click that still
  // wrote the stored filter, and a shared ?filter=coast on the surf
  // map silently hid every downwind run in the All view.
  const areaOptions = (['all',
    ...(location.runs.some((r) => r.area === 'harbour') ? ['harbour'] : []),
    ...(location.runs.some((r) => r.area === 'coast') ? ['coast'] : []),
    ...(location.runs.some((r) => r.area === 'lake') ? ['lake'] : []),
  ] as readonly Area[]);
  const rawArea = areaProp ?? param('filter', ['all', 'harbour', 'coast', 'lake'] as const) ?? 'all';
  // Single-area location: nothing to filter (see useDownwindNav),
  // so a stored/URL area reads as all and canonicalises out below.
  const area = areaOptions.length > 2 && areaOptions.includes(rawArea) ? rawArea : 'all';
  const setArea = (v: Area) => {
    if (onArea) { onArea(v); return; }
    writeParams({ filter: v === 'all' ? null : v });
  };

  // Map focus presets (Auckland): framing only, nothing filtered
  // out. Default comes from location data; ?focus= deep-links.
  const focuses = location.mapFocuses ?? [];
  const defaultFocus = location.defaultMapFocus ?? focuses[0]?.id ?? 'all';
  const focusIds = focuses.map((f) => f.id);
  const focus = focusIds.includes(searchParams.get('focus') ?? '')
    ? searchParams.get('focus')! : defaultFocus;
  const focusBounds = focuses.find((f) => f.id === focus)?.bounds ?? null;
  const focusLabel = focuses.find((f) => f.id === focus)?.label;
  // The selected item's representative point (run midpoint / pin):
  // the frame widens to include it on a deep link (below), and an
  // explicit focus change that would leave it outside clears the
  // selection instead — the widening otherwise nullified the tap,
  // framing focus ∪ selected run and only jumping to the chosen
  // focus when the popup was closed (QA 26 Dec 2026). Same rule
  // as the area filter closing a card it hides: explicit tap wins.
  const selectedAnchor: [number, number] | null = (() => {
    if (!selectedId) return null;
    if (selectedId.startsWith('downwind:')) {
      const run = location.runs.find((r) => r.id === selectedId.slice('downwind:'.length));
      return run ? pathPointAtFraction(run.path, 0.5) : null;
    }
    if (selectedId.startsWith('pump:')) {
      const spot = location.pumpSpots.find((s) => spotSlug(s.name) === selectedId.slice('pump:'.length));
      return spot ? [spot.lat, spot.lng] : null;
    }
    if (selectedId.startsWith('surf:')) {
      const spot = location.surfSpots.find((s) => s.id === selectedId.slice('surf:'.length));
      return spot ? [spot.lat, spot.lng] : null;
    }
    return null;
  })();
  const anchorOutside = (bounds: [[number, number], [number, number]] | null): boolean =>
    !!bounds && !!selectedAnchor
    && (selectedAnchor[0] < bounds[0][0] || selectedAnchor[0] > bounds[1][0]
      || selectedAnchor[1] < bounds[0][1] || selectedAnchor[1] > bounds[1][1]);
  const setFocus = (v: string) => {
    const bounds = focuses.find((f) => f.id === v)?.bounds ?? null;
    // Clear the selection in the same URL write: two sequential
    // setSearchParams calls each derive from the same prev, so
    // the second overwrites the first (QA 26 Dec 2026). The
    // selection param is the arrival discipline's (?run= / ?spot=).
    const clearSelection = !!selectedId && anchorOutside(bounds);
    writeParams({
      focus: v === defaultFocus ? null : v,
      ...(clearSelection ? { [discipline === 'downwind' ? 'run' : 'spot']: null } : {}),
    });
  };

  // Strip malformed/default params rather than letting them linger
  // and override later choices (same rule as the list nav).
  useEffect(() => {
    const updates: Record<string, string | null> = {};
    if (searchParams.has('show') && (param('show', ['downwind', 'surf', 'pump', 'all'] as const) === null
      || searchParams.get('show') === discipline
      || (searchParams.get('show') === 'pump' && location.pumpSpots.length === 0)
      || (searchParams.get('show') === 'surf' && location.surfSpots.length === 0)
      || (searchParams.get('show') === 'all' && location.surfSpots.length === 0 && location.pumpSpots.length === 0))) updates.show = null;
    if (searchParams.has('layer')
      && (param('layer', ['wind', 'swell', 'off'] as const) === null
        || (!location.tideStation && searchParams.get('layer') === 'swell'))) updates.layer = null;
    // A remembered non-default animation layer applies on arrival
    // (surf/pump); write it into the URL so a copied link shows the
    // recipient the same layer, as downwind's nav canonicalisation
    // already does.
    if (!layerProp && !searchParams.has('layer') && layer !== 'wind') updates.layer = layer;
    if (!areaProp && searchParams.has('filter')
      && (param('filter', ['all', 'harbour', 'coast', 'lake'] as const) === null
        || searchParams.get('filter') === 'all'
        || areaOptions.length <= 2
        || !areaOptions.includes(searchParams.get('filter') as Area))) updates.filter = null;
    if (searchParams.has('focus')
      && (!focusIds.includes(searchParams.get('focus') ?? '')
        || searchParams.get('focus') === defaultFocus)) updates.focus = null;
    if (Object.keys(updates).length) writeParams(updates);
    // writeParams/param are recreated per render; the params are the input.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, discipline]);

  const [hourIdx, setHourIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Legend hides while a popup is open (see MapView's
  // onPopupOpenChange): the bottom stack renders above Leaflet's
  // popup pane, so the legend sat over popup text on phones.
  // Removing it from the stack doesn't move the timeline — the
  // stack is bottom-anchored and the timeline/attribution below
  // the legend keep their place.
  const [popupOpen, setPopupOpen] = useState(false);
  const onPopupOpenChange = useCallback((open: boolean) => setPopupOpen(open), []);
  const [optionsOpen, setOptionsOpen] = useState(false);
  // One-time cog hint: nothing said the cog holds Show/Focus/Area/
  // Animation until tapped. The word rides beside it until the
  // options have been opened once, then never again.
  const [cogHint, setCogHint] = useState(() => {
    try { return localStorage.getItem('foil-spots:map-options-seen') !== '1'; }
    catch { return false; }
  });
  const optionsBtnRef = useRef<HTMLButtonElement>(null);
  // Mobile options: non-modal popover anchored to the cog, outside
  // tap / Esc dismisses, focus returns to the cog. Desktop shows
  // the options card inline and never opens this.
  useEffect(() => {
    if (!optionsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.options-btn, .map-options')) {
        setOptionsOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOptionsOpen(false); optionsBtnRef.current?.focus(); }
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [optionsOpen]);

  const windGrid = useQuery({
    queryKey: ['wind-grid', location.slug],
    queryFn: () => fetchWindGrid(location),
    enabled: layer === 'wind',
    // Decorative layer: an hour-old particle field is fine, and
    // the grid is the priciest request in the app (one weighted
    // API call per grid point), so it refreshes half as often
    // as the scored forecast.
    staleTime: 60 * 60_000,
    refetchInterval: 60 * 60_000,
  });

  // 72-hour timeline window, same as the downwind board's.
  const hours = useMemo(() => {
    const now = Date.now();
    return data.harbour.filter(
      (h) => h.time.getTime() >= now - HOUR_MS && h.time.getTime() < now + 72 * HOUR_MS);
  }, [data]);
  const maxIdx = Math.max(0, hours.length - 1);
  const idx = Math.min(hourIdx, maxIdx);
  const sel = hours[idx];
  const maxIdxRef = useRef(maxIdx);
  maxIdxRef.current = maxIdx;
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(
      () => setHourIdx((i) => (i + 1) % (maxIdxRef.current + 1 || 72)), 700);
    return () => clearInterval(t);
  }, [playing]);
  // First map open starts at the nearest forecast hour (index 0 is
  // the current clock hour's start, up to 59 minutes stale). Once
  // only, so scrubbing back keeps the chosen hour.
  const hourInitRef = useRef(false);
  useEffect(() => {
    if (hourInitRef.current || !hours.length) return;
    hourInitRef.current = true;
    const now = Date.now();
    let best = 0;
    hours.forEach((h, i) => {
      if (Math.abs(h.time.getTime() - now) < Math.abs(hours[best].time.getTime() - now)) best = i;
    });
    if (best) setHourIdx(best);
  }, [hours]);

  const coastByTime = useMemo(
    () => new Map(data.coast.map((h) => [h.time.getTime(), h])), [data]);
  const harbourByTime = useMemo(
    () => new Map(data.harbour.map((h) => [h.time.getTime(), h])), [data]);
  // Per-spot series (Titahi Bay) indexed the same way; spots
  // without their own point fall back to the coast map above.
  const spotByTime = useMemo(() => new Map(
    location.surfSpots.map((spot) => [
      spot.id,
      new Map(surfSpotHours(data, spot).map((h) => [h.time.getTime(), h])),
    ])), [data, location]);
  // Per-run series (Queenstown arms) indexed the same way; runs
  // without their own point fall back via runHours.
  const pumpByTime = useMemo(() => new Map(
    location.pumpSpots.map((spot) => [
      spotSlug(spot.name),
      new Map(pumpSpotHours(data, spot).map((h) => [h.time.getTime(), h])),
    ])), [data, location]);
  const runByTime = useMemo(() => new Map(
    location.runs.map((run) => [
      run.id,
      new Map(runHours(data, run).map((h) => [h.time.getTime(), h])),
    ])), [data, location]);

  // Score everything shown at the timeline hour. Each discipline
  // reads its own forecast series (coast swell for surf/coast runs,
  // harbour for pump/harbour runs, a spot's own point where it has
  // one) at the same instant.
  const { runs, pins } = useMemo(() => {
    if (!sel) return { runs: [], pins: [] };
    const t = sel.time.getTime();
    const coastHour = coastByTime.get(t);
    const harbourHour = harbourByTime.get(t) ?? sel;
    const showRuns = show === 'downwind' || show === 'all';
    const showSurf = show === 'surf' || show === 'all';
    const showPump = show === 'pump' || show === 'all';
    return {
      runs: showRuns
        ? location.runs.filter((r) => area === 'all' || r.area === area).flatMap((run) => {
            const h = runByTime.get(run.id)?.get(t)
              ?? (run.area === 'coast' ? coastHour : harbourHour);
            if (!h) return [];
            const s = scoreRun(run, h);
            return [{ run, score: s.score, reversed: /reverse/i.test(s.variantLabel ?? ''), popupHtml: downwindPopup(run, s, location.slug) }];
          })
        : [],
      pins: [
        ...(showPump ? location.pumpSpots.flatMap((spot) => {
          const spotHour = pumpByTime.get(spotSlug(spot.name))?.get(t) ?? harbourHour;
          const score = scoreSpot(spot, spotHour);
          return [{
            id: `pump:${spotSlug(spot.name)}`, kind: 'pump' as const,
            name: spot.name, shortName: spotShortName(spot.name),
            lat: spot.lat, lng: spot.lng, score,
            popupHtml: pumpPopup(spot, spotHour, score, location.slug),
          }];
        }) : []),
        ...(showSurf ? location.surfSpots.flatMap((spot) => {
          const h = spotByTime.get(spot.id)?.get(t);
          if (!h) return [];
          const s = scoreSurfSpot(spot, h, location.tideHatM);
          return [{
            id: `surf:${spot.id}`, kind: 'surf' as const,
            name: spot.name, shortName: surfShortName(spot.name),
            lat: spot.lat, lng: spot.lng, score: s.score,
            popupHtml: surfPopup(spot, s, location.slug, location.tideHatM),
          }];
        }) : []),
      ],
    };
  }, [sel, show, area, coastByTime, harbourByTime, spotByTime, pumpByTime, runByTime, location]);

  // Day segments under the slider, sized by hour count. Later days
  // use the compact "Fri 25" label: the full "Fri, 25 Dec" clipped
  // in the partial last segment at phone widths (its segment is
  // only the hours left in the 72 h window), reading as a cut-off
  // label rather than a day boundary.
  const timelineDays: { label: string; count: number }[] = [];
  for (const h of hours) {
    const full = fmtDayLabel(h.time);
    const label = full === 'Today' || full === 'Tomorrow' ? full : compactDayFmt.format(h.time);
    const last = timelineDays[timelineDays.length - 1];
    if (last && last.label === label) last.count++;
    else timelineDays.push({ label, count: 1 });
  }

  if (!sel) return null;
  // Timeline readout follows the series the shown spots are scored
  // from: surf pins read the coast point, so a harbour-wind readout
  // above them contradicted their scores (Wellington: 22 kn harbour
  // vs 8 kn coast in the same northerly). All/downwind keep harbour.
  // A selected surf spot with its own point (Titahi Bay) reads that
  // series, so the readout matches its pin/popup.
  const selectedSurfId = selectedId?.startsWith('surf:') ? selectedId.slice('surf:'.length) : null;
  const selectedPumpId = selectedId?.startsWith('pump:') ? selectedId.slice('pump:'.length) : null;
  const selectedRunId = selectedId?.startsWith('downwind:') ? selectedId.slice('downwind:'.length) : null;
  const selectedRun = selectedRunId
    ? location.runs.find((r) => r.id === selectedRunId) : undefined;
  // A selected run/spot with its own point (Queenstown arm, Lake
  // Pupuke, upper-harbour pump spots) reads that series, so the
  // readout matches its line/pin/popup — Auckland pump pins score
  // off three different points, and a harbour-wind readout above
  // a Pupuke popup contradicted it (QA 26 Dec 2026). Unselected,
  // the readout is the harbour/Weather series and is labelled as
  // such where that point does not speak for the whole location.
  const readout = show === 'surf'
    ? (selectedSurfId ? spotByTime.get(selectedSurfId)?.get(sel.time.getTime()) : undefined)
      ?? coastByTime.get(sel.time.getTime()) ?? sel
    : (selectedRunId ? runByTime.get(selectedRunId)?.get(sel.time.getTime()) : undefined)
      ?? (selectedPumpId ? pumpByTime.get(selectedPumpId)?.get(sel.time.getTime()) : undefined)
      ?? sel;
  const readoutLabel = selectedRun?.forecastPoint?.label
    ?? (show === 'surf' ? undefined : location.weatherPointLabel);
  // …but a selected lake pump spot (Pupuke, tideWeight 0) must not
  // get a tide readout over its "No tide or current" popup, even
  // though Auckland's harbour pump spots make the pump view
  // tide-scored overall.
  const selectedPumpSpot = selectedPumpId
    ? location.pumpSpots.find((s) => spotSlug(s.name) === selectedPumpId) : undefined;
  const readoutTide = mapReadoutTide(location, show, area)
    && selectedPumpSpot?.tideWeight !== 0;
  // Compact timeline readout (Steven, 25 Dec 2026): the full
  // "Tomorrow 10pm / 18 kn NNW · tide outgoing · night" wrapped
  // under the day on phones, and the 10px row gap made the card
  // jump ~26px taller mid-scrub (worse with Queenstown/Taupō arm
  // labels). One line, always: compact day (the day segments under
  // the slider spell it out), place label cut to its first name
  // ("Waitetoko/Motutere · south-east" -> "Waitetoko"), "tide
  // rising/falling" (not in/out: that reads as full/low tide —
  // Steven, 25 Dec 2026; arrows alone clash too, ▲ means high
  // tide in the graphs). Only the place label may ellipsize at
  // 320px — wind, tide and night are the readout's job and never
  // truncate.
  const dayLabel = fmtDayLabel(sel.time);
  const compactDay = dayLabel === 'Tomorrow' ? 'Tmrw'
    : dayLabel === 'Today' ? dayLabel : compactDayFmt.format(sel.time);
  const shortReadoutLabel = readoutLabel?.split(' · ')[0].split('/')[0];
  // A deep-linked/selected item whose anchor sits outside the
  // focus frame widens the frame to include that anchor, rather
  // than opening its popup off-screen or silently switching the
  // user's focus. Anchor only, not the whole path: widening by
  // the full path refit the map on every tap of a run that merely
  // leaves the frame (Shakespear → Takapuna in Hibiscus) and
  // jumped back on popup close, discarding any pan (QA 26 Dec
  // 2026). An in-frame anchor leaves the frame untouched.
  const effectiveFocusBounds = focusBounds && selectedAnchor && anchorOutside(focusBounds)
    ? [[Math.min(focusBounds[0][0], selectedAnchor[0]),
        Math.min(focusBounds[0][1], selectedAnchor[1])],
       [Math.max(focusBounds[1][0], selectedAnchor[0]),
        Math.max(focusBounds[1][1], selectedAnchor[1])]] as [[number, number], [number, number]]
    : focusBounds;
  const tideText = readoutTide && tideKnown(readout)
    ? ` · tide ${readout.tide === 'incoming' ? 'rising' : 'falling'}` : '';
  return (
    <div className="map-mode">
      <MapBoundary fallback={<div className="map-full map-unavailable">Map unavailable — reload the page to retry, or switch back to the list.</div>}>
        <Suspense fallback={<MapLoading />}>
          <MapView
            centre={location.mapCentre}
            focusBounds={effectiveFocusBounds}
            swellMask={location.swellMask}
            runs={runs}
            pins={pins}
            showLabels={show !== 'all'}
            selectedId={selectedId}
            onSelect={onSelect}
            onPopupOpenChange={onPopupOpenChange}
            grid={windGrid.data ?? null}
            gridHour={(() => {
              if (!windGrid.data) return 0;
              const i = windGrid.data.times.findIndex((t) => new Date(t).getTime() >= sel.time.getTime());
              return i === -1 ? windGrid.data.times.length - 1 : i;
            })()}
            layer={layer}
            swells={coastByTime.get(sel.time.getTime())?.swells ?? sel.swells}
          />
        </Suspense>
      </MapBoundary>
      <div className="map-controls">
        {/* Desktop-only logo, top-left above the options card; the
            mobile map keeps just cog + tabs (Steven, 24 Dec 2026). */}
        <Logo className="map-logo" />
        <div className="map-controls-row">
          <Tabs items={tabItems} label="Views" />
          <button type="button" ref={optionsBtnRef} className="options-btn" aria-expanded={optionsOpen}
            aria-controls="map-options" aria-haspopup="true"
            aria-label={`Map options, showing ${MAP_SHOW_LABELS[show]}${focusLabel ? `, focus ${focusLabel}` : ''}`}
            title={`Map options — showing ${MAP_SHOW_LABELS[show]}${focusLabel ? `, focus ${focusLabel}` : ''}`}
            onClick={() => {
              setOptionsOpen(!optionsOpen);
              if (cogHint) {
                setCogHint(false);
                try { localStorage.setItem('foil-spots:map-options-seen', '1'); } catch { /* private mode */ }
              }
            }}>
            {cogHint && <span className="options-hint" aria-hidden>Options</span>}
            {(show !== discipline || focus !== defaultFocus) && <span className="options-badge" aria-hidden />}
            <svg className="cog-icon" width="20" height="20" viewBox="0 0 24 24" aria-hidden
              fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3.2" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.51 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.6.86 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.51 1Z" />
            </svg>
          </button>
        </div>
        <div id="map-options" className={`map-options${optionsOpen ? ' open' : ''}`} aria-label="Map options">
          {(location.surfSpots.length > 0 || location.pumpSpots.length > 0) && (<>
          <span className="map-options-label">Show</span>
          <Segmented options={(['downwind',
              ...(location.surfSpots.length ? ['surf'] : []),
              ...(location.pumpSpots.length ? ['pump'] : []),
              'all']) as readonly MapShow[]} value={show}
            onChange={(v) => startTransition(() => setShow(v))}
            label="Spots to show" labels={MAP_SHOW_LABELS} />
          </>)}
          {focuses.length > 1 && (
            <>
              <span className="map-options-label">Focus area</span>
              <Segmented options={focusIds} value={focus}
                onChange={(v) => startTransition(() => setFocus(v))}
                label="Map focus area"
                labels={Object.fromEntries(focuses.map((f) => [f.id, f.label]))} />
            </>
          )}
          {(show === 'downwind' || show === 'all') && areaOptions.length > 2 && (
            <>
              <span className="map-options-label">Downwind area</span>
              <Segmented options={areaOptions} value={area}
                onChange={(v) => startTransition(() => setArea(v))} label="Downwind area filter" />
            </>
          )}
          <span className="map-options-label">Animation</span>
          <Segmented options={(location.tideStation ? ['wind', 'swell', 'off'] : ['wind', 'off']) as readonly Layer[]} value={layer}
            onChange={setLayer} label="Animation layer" />
        </div>
        {layer === 'wind' && windGrid.isError && (
          <button type="button" className="map-note" onClick={() => windGrid.refetch()}
            disabled={windGrid.isFetching}>
            Wind animation unavailable — {windGrid.isFetching ? 'retrying…' : 'tap to retry'}
          </button>
        )}
      </div>
      {/* Legend + timeline in one bottom stack: the legend used to
          sit at a fixed offset above the timeline, but the timeline
          grows when its label wraps (narrow phones, long day labels)
          and the legend wraps too at 320px, so the two overlapped
          and the timeline covered the legend's second row. In flow,
          they cannot overlap at any width or label length. */}
      <div className="map-bottom">
      {/* Score legend in every view, not just All: line/pin colours
          meant nothing to a newcomer without it. Shape keys only
          where that shape is actually shown. Hidden while a popup
          is open — it would overlay the popup (bottom stack is
          above Leaflet's popup pane) and the popup already carries
          the score and its word. */}
      {!popupOpen && (
      <div className="map-legend" aria-label="Map legend">
        <span><span className="legend-swatch green" aria-hidden /> 70+ On</span>
        <span><span className="legend-swatch amber" aria-hidden /> 40–69</span>
        <span><span className="legend-swatch red" aria-hidden /> &lt;40 Off</span>
        {(show === 'downwind' || show === 'all') && (
          <span><span className="legend-line" aria-hidden /> Run</span>)}
        {(show === 'surf' || show === 'all') && location.surfSpots.length > 0 && (
          <span><span className="legend-pin surf" aria-hidden /> Surf</span>)}
        {(show === 'pump' || show === 'all') && location.pumpSpots.length > 0 && (
          <span><span className="legend-pin pump" aria-hidden /> Pump</span>)}
        <span className="map-legend-note">score at timeline hour</span>
      </div>
      )}
      <div className="timeline">
        <button type="button" className="play-btn" aria-label={playing ? 'Pause' : 'Play'}
          onClick={() => setPlaying(!playing)}>{playing ? '❚❚' : '▶'}</button>
        <div className="timeline-main">
          <div className="timeline-label"
            title={`${dayLabel} ${fmtHour(sel.time)} · ${Math.round(readout.windKn)} kn ${compass(readout.windDir)}${readoutLabel ? ` · ${readoutLabel}` : ''}${readoutTide && tideKnown(readout) ? ` · tide ${readout.tide}` : ''}${readout.isDay ? '' : ' · night'}`}>
            <strong>{compactDay} {fmtHour(sel.time)}</strong>
            <span className="timeline-readout">
              <span>{Math.round(readout.windKn)}kn {compass(readout.windDir)}</span>
              {shortReadoutLabel && (
                <span className="timeline-readout-label">{` · ${shortReadoutLabel}`}</span>)}
              <span>{tideText}{readout.isDay ? '' : ' · night'}</span>
            </span>
          </div>
          <input type="range" min={0} max={maxIdx} value={idx} aria-label="Forecast time"
            aria-valuetext={`${fmtDayLabel(sel.time)} ${fmtHour(sel.time)}`}
            onChange={(e) => { setHourIdx(Number(e.target.value)); setPlaying(false); }} />
          <div className="timeline-days" aria-hidden>
            {timelineDays.map((d, i) => (
              <span key={d.label} style={{ flex: d.count }}
                className={i === 0 ? 'first' : i === timelineDays.length - 1 ? 'last' : undefined}>
                {d.count >= 4 ? d.label : ''}
              </span>
            ))}
          </div>
        </div>
      </div>
      {/* Tiny credit line at the very bottom, in flow under the
          timeline so it never floats over labels (Steven, 24 Dec
          2026). Required OSM + Open-Meteo attribution. */}
      <div className="map-attribution">
        <a href="https://leafletjs.com" target="_blank" rel="noreferrer">Leaflet</a>
        {' | © '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
        {' contributors · Weather by '}
        <a href="https://open-meteo.com" target="_blank" rel="noreferrer">Open-Meteo</a>
      </div>
      </div>
    </div>
  );
}
