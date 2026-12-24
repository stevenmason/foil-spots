import { Link } from 'react-router-dom';
import Logo from './Logo';
import type { KeyboardEvent } from 'react';

// Top tab bar shared by Runs / Weather / Map (and Spots / Weather / Map on
// dock start and surf foil). One component so the bar sits in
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

export default function Tabs({ items, label, logo = true }: {
  items: TabItem[]; label: string;
  // The map renders its own desktop-only logo (none on mobile,
  // Steven 24 Dec 2026), so its tab bar opts out here.
  logo?: boolean;
}) {
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const tabs = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>('a')];
    const i = tabs.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    e.preventDefault();
    tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]?.focus();
  };
  const bar = (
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
  if (!logo) return bar;
  // Logo sits absolute at the left of a full-width wrap so the tab
  // bar itself stays centred at exactly its old position/size.
  return (
    <div className="tab-bar-wrap">
      <Logo className="tab-logo" />
      {bar}
    </div>
  );
}
