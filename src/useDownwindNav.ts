import { useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Run } from './runs';
import { scrollCardIntoView, useStoredState } from './hooks';
import type { SortMode } from './daylogic';

// Downwind navigation state: view/filter/sort/layer/open-card live in
// the URL (hash search) with persisted prefs as the clean-URL seed,
// plus the history writing, URL canonicalisation, legacy-link merge
// and scroll restoration (deep link + verdict jump) that go with
// them. Extracted verbatim from Downwind.tsx, which keeps rendering
// and the forecast/board state; `dataReady` tells the scroll effects
// the cards exist to scroll to.

// Default sort (Steven, 20 Dec 2026): the verdict's today/tomorrow
// logic, not best overall — "what's best for the rest of today, or
// tomorrow once today's daylight is done" is the question the list
// opens with. The 'today' value is kept for URL/stored-pref
// compatibility (?sort=today still works; as the default it now
// canonicalises out of the URL, and ?sort=overall is written instead).
const DEFAULT_SORT: SortMode = 'today';


export function useDownwindNav(dataReady: boolean, runs: Run[], hasSwell = true) {
  // Navigation state in the URL (hash search), persisted prefs as
  // fallback. History policy: view toggle PUSHES (Back from the map
  // returns to the list — the platform norm for a major view change);
  // filter/sort/layer/open-card REPLACE (faceted state; pushing each
  // tweak would bury the previous page under history entries).
  const [searchParams, setSearchParams] = useSearchParams();
  const [storedFilter, setStoredFilter] = useStoredState<'all' | 'harbour' | 'coast' | 'lake'>(
    'foil-spots:filter', 'all', ['all', 'harbour', 'coast', 'lake']);
  // Migrate the retired 'distance' (best match for ability) persisted
  // sort to shortest-first so existing users keep a distance sort
  // instead of silently falling back to overall.
  try {
    if (localStorage.getItem('foil-spots:sort') === 'distance') {
      localStorage.setItem('foil-spots:sort', 'distance-asc');
    }
    // Soonest best window was retired for Best tomorrow (Steven,
    // 24 Dec 2026): a stored 'soonest' migrates to the default
    // rather than silently keeping a sort that no longer exists.
    // A shared ?sort=soonest link likewise falls back to the
    // default below and canonicalises out of the URL.
    if (localStorage.getItem('foil-spots:sort') === 'soonest') {
      localStorage.setItem('foil-spots:sort', DEFAULT_SORT);
    }
    // One-time migration to the today/tomorrow default (Steven,
    // 20 Dec 2026): a stored 'overall' was the old default, written
    // whenever the dropdown was touched, so it can't be told apart
    // from a deliberate choice — switch it once, flag it, and anyone
    // who re-chooses Best overall afterwards keeps it. Other stored
    // sorts are untouched.
    if (!localStorage.getItem('foil-spots:sort-today-default-migrated')) {
      if (localStorage.getItem('foil-spots:sort') === 'overall') {
        localStorage.setItem('foil-spots:sort', DEFAULT_SORT);
      }
      localStorage.setItem('foil-spots:sort-today-default-migrated', '1');
    }
  } catch { /* private mode */ }
  // Initial value is only for new users (no stored pref); an existing
  // stored choice is respected (post-migration above).
  const [storedSort, setStoredSort] = useStoredState<SortMode>(
    'foil-spots:sort', DEFAULT_SORT, ['overall', 'today', 'tomorrow', 'next2h', 'distance-asc', 'distance-desc']);
  const [storedView, setStoredView] = useStoredState<'list' | 'map'>('foil-spots:view', 'list', ['list', 'map']);
  const [storedLayer, setStoredLayer] = useStoredState<'wind' | 'swell' | 'off'>('foil-spots:layer', 'wind', ['wind', 'swell', 'off']);

  const param = <T extends string>(name: string, allowed: readonly T[]): T | null => {
    const v = searchParams.get(name) as T | null;
    return v && allowed.includes(v) ? v : null;
  };
  // Stored prefs seed only a clean-URL first mount (a fresh visit or
  // plain bookmark), then canonicalisation writes them into the URL.
  // If the URL carries any state, an absent param means the default:
  // otherwise Back to the pre-toggle entry (no view param) would
  // resurrect the stored 'map' and trap the user there, reloading a
  // ?filter=coast list link would flip it to the stored map view, and
  // a shared link would leak the recipient's prefs into the gaps.
  const [booted, setBooted] = useState(false);
  const seed = !booted && searchParams.toString() === '';
  const view = param('view', ['list', 'map'] as const) ?? (seed ? storedView : 'list');
  const rawFilter = param('filter', ['all', 'harbour', 'coast', 'lake'] as const) ?? (seed ? storedFilter : 'all');
  const sort = param('sort', ['overall', 'today', 'tomorrow', 'next2h', 'distance-asc', 'distance-desc'] as const) ?? (seed ? storedSort : DEFAULT_SORT);
  // Animation layer is the exception to seed-only-on-clean-URL: it
  // is a personal map preference shared by the unified map's three
  // disciplines, and surf/pump already apply the remembered choice
  // on arrival. Seeding it only on a clean URL here meant setting
  // Swell on the surf map, then opening the downwind map (view=map
  // in the URL), silently reset to Wind. An explicit ?layer= in a
  // shared link still wins; canonicalisation below writes a
  // remembered non-default into the URL so a copied link matches.
  const rawLayer = param('layer', ['wind', 'swell', 'off'] as const) ?? storedLayer;
  // No swell layer at a lake: a remembered/shared swell reads as
  // wind here and canonicalises out of the URL below, without
  // touching the stored preference sea locations still use.
  const layer = !hasSwell && rawLayer === 'swell' ? 'wind' : rawLayer;
  const openId = runs.some((r) => r.id === searchParams.get('run')) ? searchParams.get('run') : null;
  // A deep-linked run must be visible on arrival: if the effective
  // filter would hide it, show all areas for this link (stored pref
  // untouched). An explicit filter tap after arrival instead closes
  // the card (setFilter below), so this guard never eats a tap.
  const openRun = runs.find((r) => r.id === openId);
  // A stored/URL area filter this location has no runs for (Coast
  // in Wellington, all harbour) falls back to all rather than an
  // empty list.
  const areaExists = rawFilter === 'all' || runs.some((r) => r.area === rawFilter);
  // A single-area location (Coromandel all coast, Wellington all
  // harbour, the lakes) has nothing to filter: effective filter is
  // always all, so a stored/URL area pref canonicalises out instead
  // of silently changing card meta with no control to change it
  // back (the list hides the segmented control there). The stored
  // pref itself is untouched for locations it belongs to.
  const singleArea = new Set(runs.map((r) => r.area)).size <= 1;
  const filter = singleArea || !areaExists || (openRun && rawFilter !== 'all' && openRun.area !== rawFilter)
    ? 'all' : rawFilter;

  // Write state changes to the URL; null removes the param (defaults
  // stay out of the URL so the common link stays clean).
  const writeParams = useCallback((updates: Record<string, string | null>, replace: boolean) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(updates)) {
        if (v === null) next.delete(k); else next.set(k, v);
      }
      return next;
    }, { replace });
  }, [setSearchParams]);

  // A jump waiting for its card to open. `from` is the card open when
  // the jump was requested, so the scroll effect below can tell "the
  // URL update hasn't rendered yet" (openId still `from`) from "the
  // user opened/closed something else meanwhile" (openId neither).
  const [pendingJump, setPendingJump] = useState<{ id: string; from: string | null } | null>(null);
  const setFilter = useCallback((v: 'all' | 'harbour' | 'coast' | 'lake') => {
    setStoredFilter(v);
    // An explicit filter tap wins over the open card: if the new
    // filter would hide it, close it in the same URL write. The
    // deep-link guard above (open run forces filter 'all') is for
    // arrival — a shared/Best-summary link must land on its card —
    // but applied to a tap it silently undid the tap: the guard
    // read the new filter as 'all', canonicalisation stripped it
    // back out of the URL, and the segmented control never moved
    // (Steven, 25 Dec 2026), while the stored pref still recorded
    // the tap. Same path serves the map's Downwind area filter, so
    // a hidden run's popup/selection closes there too. A card the
    // filter keeps visible stays open.
    const hidesOpen = openRun && v !== 'all' && openRun.area !== v;
    if (hidesOpen) setPendingJump(null);
    writeParams({ filter: v === 'all' ? null : v, ...(hidesOpen ? { run: null } : {}) }, true);
  }, [openRun, setStoredFilter, writeParams]);
  const setSort = useCallback((v: SortMode) => {
    setStoredSort(v);
    writeParams({ sort: v === DEFAULT_SORT ? null : v }, true);
  }, [setStoredSort, writeParams]);
  const setLayer = useCallback((v: 'wind' | 'swell' | 'off') => {
    setStoredLayer(v);
    writeParams({ layer: v === 'wind' ? null : v }, true);
  }, [setStoredLayer, writeParams]);
  const toggleCard = useCallback((id: string) => {
    writeParams({ run: openId === id ? null : id }, true);
  }, [openId, writeParams]);
  // Map line selection writes the same ?run= (open popup <-> open card).
  const setOpenRun = useCallback((id: string | null) => {
    writeParams({ run: id }, true);
  }, [writeParams]);
  // "Best today/upcoming" jump: open the card and scroll to it. From
  // the map this is a view change, so it pushes like the toggle does.
  const jumpToRun = useCallback((id: string) => {
    setPendingJump({ id, from: openId });
    if (view !== 'list') { setStoredView('list'); writeParams({ run: id, view: 'list' }, false); }
    else writeParams({ run: id }, true);
  }, [view, openId, setStoredView, writeParams]);

  // Canonicalise the URL (replace, no history entry) so a copied link
  // always reproduces this screen: reflect non-default effective state
  // that came from stored prefs, and strip malformed/default params
  // instead of letting them linger and override later choices.
  useEffect(() => {
    const desired = new URLSearchParams(searchParams);
    const put = (k: string, v: string | null) => { if (v === null) desired.delete(k); else desired.set(k, v); };
    put('view', view === 'map' || searchParams.has('view') ? view : null);
    put('filter', filter === 'all' ? null : filter);
    put('sort', sort === DEFAULT_SORT ? null : sort);
    put('layer', layer === 'wind' ? null : layer);
    put('run', openId);
    if (desired.toString() !== searchParams.toString()) {
      setSearchParams(desired, { replace: true });
      // Don't boot yet: seed must stay alive until the canonical URL
      // actually lands. Booting in the same commit re-rendered with
      // the old (clean) searchParams but seed off, so view/filter/
      // sort fell back to defaults and this effect overwrote the
      // pending canonicalisation — a stored map view + stored
      // swell layer (the layer exception keeps writing) landed on
      // the list with only ?layer=swell in the URL.
      return;
    }
    if (!booted) setBooted(true);
  }, [searchParams, view, filter, sort, layer, openId, setSearchParams, booted]);

  // Legacy pre-router links carry state in the real search string
  // (/?view=map#/tauranga/downwind). Merge into the hash params (hash
  // wins) and strip it, so it can't override later toggles on reload
  // or bounce a later visit home back here.
  useEffect(() => {
    if (!window.location.search) return;
    const legacy = new URLSearchParams(window.location.search);
    const merged: Record<string, string> = {};
    for (const k of ['view', 'filter', 'sort', 'layer', 'run']) {
      const v = legacy.get(k);
      if (v && !searchParams.has(k)) merged[k] = v;
    }
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (Object.keys(merged).length) writeParams(merged, true);
    // Once on mount; searchParams identity changes would re-merge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Deep link (?run=…): open is derived from the URL; scroll the card
  // into view once forecast data renders it. Once only — expanding a
  // card by hand must not yank the scroll position.
  const deepLinkRef = useRef(openId);
  useEffect(() => {
    if (deepLinkRef.current && dataReady && view === 'list') {
      setPendingJump({ id: deepLinkRef.current, from: deepLinkRef.current });
      deepLinkRef.current = null;
    }
  }, [dataReady, view]);
  // Map -> list with a run open: the popup's "Open run card" is a
  // plain hash anchor, so this component never remounts and the
  // mount-only deep-link scroll above never fires — the card
  // expanded below the fold and the list stayed at the top
  // (Steven, 24 Dec 2026). Any map-to-list transition carrying an
  // open run (popup link, Runs tab, Back) lands scrolled to that
  // card, matching the tab hrefs' intent. Manual expansion in the
  // list doesn't change view, so it still never yanks scroll.
  const prevViewRef = useRef(view);
  useEffect(() => {
    const prev = prevViewRef.current;
    prevViewRef.current = view;
    if (prev === 'map' && view === 'list' && openId) {
      setPendingJump({ id: openId, from: openId });
    }
  }, [view, openId]);
  useEffect(() => {
    if (!pendingJump || view !== 'list' || !dataReady) return;
    // Scroll only once the jump's own expansion has rendered.
    // setPendingJump is an urgent update, but the ?run= change goes
    // through React Router's startTransition, so this effect first
    // runs against the pre-jump layout: scrolling then aimed the
    // smooth scroll at where the card sat while the previously open
    // card above it was still expanded, and the collapse landing
    // mid-scroll shifted the target ~380px up — the tapped verdict
    // card ended above the viewport. Waiting for openId to become
    // the target means the collapse/expand layout is settled before
    // the destination is computed. If openId moved somewhere else
    // entirely, the user intervened; drop the jump rather than
    // scrolling later when they happen to open that card by hand.
    if (openId !== pendingJump.id) {
      if (openId !== pendingJump.from) setPendingJump(null);
      return;
    }
    scrollCardIntoView(document.getElementById(`run-${pendingJump.id}`));
    setPendingJump(null);
  }, [pendingJump, view, dataReady, openId]);
  return {
    searchParams, view, filter, sort, layer, openId,
    setFilter, setSort, setLayer, toggleCard, setOpenRun, jumpToRun, setStoredView,
  };
}
