import { Link } from 'react-router-dom';
import type { KeyboardEvent } from 'react';

// Top tab bar shared by Runs / Weather / Map (and Spots / Weather on
// dock start, which has no map yet). One component so the bar sits in
// exactly the same spot at the same size in every view — Steven's
// rule from the List/Map toggle days. Tabs are links to real routes
// (shareable URLs, Back works), so they use nav + aria-current
// semantics rather than role=tab (which promises tabpanels and a
// roving tabindex we don't have); arrow keys still travel the bar.

export interface TabItem {
  id: string;
  label: string;
  to: string;
  active: boolean;
  onClick?: () => void;
}

export default function Tabs({ items, label }: { items: TabItem[]; label: string }) {
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>('a')];
    const i = tabs.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    e.preventDefault();
    tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]?.focus();
  };
  return (
    <nav className="segmented tab-bar" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((t) => (
        <Link key={t.id} to={t.to}
          aria-current={t.active ? 'page' : undefined}
          className={t.active ? 'active' : ''}
          onClick={(e) => {
            // Tapping the current tab must not push a duplicate
            // history entry (Back would land on the same page).
            if (t.active) e.preventDefault();
            t.onClick?.();
          }}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
