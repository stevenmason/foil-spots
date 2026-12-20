import { Link } from 'react-router-dom';
import type { KeyboardEvent } from 'react';

// Top tab bar shared by Runs / Weather / Map (and Spots / Weather on
// dock start, which has no map yet). One component so the bar sits in
// exactly the same spot at the same size in every view — Steven's
// rule from the List/Map toggle days. Tabs are links (real routes /
// shareable URLs, Back works), with tab semantics + arrow-key travel.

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
    const tabs = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>('[role="tab"]')];
    const i = tabs.indexOf(document.activeElement as HTMLAnchorElement);
    if (i < 0) return;
    e.preventDefault();
    tabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length]?.focus();
  };
  return (
    <div className="segmented tab-bar" role="tablist" aria-label={label} onKeyDown={onKeyDown}>
      {items.map((t) => (
        <Link key={t.id} to={t.to} role="tab" aria-selected={t.active}
          aria-current={t.active ? 'page' : undefined}
          className={t.active ? 'active' : ''} onClick={t.onClick}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}
