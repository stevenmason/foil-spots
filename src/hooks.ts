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
