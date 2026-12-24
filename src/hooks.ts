import { useEffect, useState } from 'react';

// Small shared hooks. Page-specific state logic stays in its page;
// only genuinely duplicated hooks live here.

// Desktop list layout breakpoint, matching the CSS in styles.css.
export function useWideLayout(): boolean {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1024px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const onChange = (e: MediaQueryListEvent) => setWide(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return wide;
}

// Scroll an expanded card into view, with one settle-retry. The
// smooth scroll can be interrupted by the layout settling around it
// (map unmounting, mini-map lazy-loading, column reflow): on desktop
// the map -> list jump stopped at scrollY 80 with the card top at
// 553px, while a second identical scroll landed correctly. Retry
// once after the animation should have finished if the card is
// still well below the top (or above it) and the page can scroll
// further that way — a card near the document end legitimately
// can't reach the top, so that case is left alone. Skipped if the
// card was closed meanwhile, and cancelled by any user scroll
// intent in the retry window (wheel, touch, pointer, key): the
// retry exists for layout settling, not to override the reader —
// without this, scrolling back up right after a verdict/map jump
// landed was yanked back down to the card ~550ms later (QA,
// 25 Dec 2026). The listeners are added after the tap that
// started the scroll, so that tap can't cancel its own retry.
export function scrollCardIntoView(el: HTMLElement | null): void {
  if (!el) return;
  const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  el.scrollIntoView({ behavior, block: 'start' });
  let userTookOver = false;
  const cancel = () => { userTookOver = true; };
  const opts = { passive: true, once: true } as const;
  window.addEventListener('wheel', cancel, opts);
  window.addEventListener('touchmove', cancel, opts);
  window.addEventListener('pointerdown', cancel, opts);
  window.addEventListener('keydown', cancel, opts);
  window.setTimeout(() => {
    window.removeEventListener('wheel', cancel);
    window.removeEventListener('touchmove', cancel);
    window.removeEventListener('pointerdown', cancel);
    window.removeEventListener('keydown', cancel);
    if (userTookOver) return;
    if (!el.isConnected || !el.querySelector('[aria-expanded="true"]')) return;
    const top = el.getBoundingClientRect().top;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const tooLow = top > Math.min(180, window.innerHeight * 0.3) && window.scrollY < maxScroll - 2;
    if (tooLow || top < -2) el.scrollIntoView({ behavior, block: 'start' });
  }, 550);
}

// Persisted preference (localStorage) used as the fallback when the
// URL doesn't specify a value. The URL is the shareable source of
// truth for view/filter/sort/layer/open-card: a copied link must
// reproduce what the sender was looking at, which localStorage alone
// never could (the recipient got their own stored choices, and
// toggling after arriving on a ?view=map link was undone by reload
// because the stale param still won). Ability speed stays
// localStorage-only by design: it's a personal attribute, not
// content state a shared link should impose.
export function useStoredState<T extends string>(
  key: string, initial: T, allowed: readonly T[],
): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const stored = localStorage.getItem(key) as T | null;
      return stored && allowed.includes(stored) ? stored : initial;
    } catch { return initial; }
  });
  const set = (v: T) => {
    setValue(v);
    try { localStorage.setItem(key, v); } catch { /* private mode */ }
  };
  return [value, set];
}
