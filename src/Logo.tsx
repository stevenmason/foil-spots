import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';

// Foil Spots mark (Steven's pick, 24 Dec 2026): a map pin over one
// wave line — "spots" + water, nothing else (one wave, not two, at
// Steven's preference later that day). No tile in the header
// (option E, Steven leaning E over D card-tile 24 Dec 2026): green
// pin + white wave straight on the dark page, mark at 92% for
// white space, pin hole a true cut-out (evenodd) so it works on
// the page and the desktop map pill alike. The favicon keeps D's
// card-background tile instead — a bare white wave would vanish
// on light browser chrome; index.html inlines --surface /
// --border-strong / --green (data URI can't read CSS variables —
// keep those values in step with styles.css). Placement: beside
// the page heading on tab pages (Runs/Weather/Spots — reviewed
// against beside-tabs and centred-with-tabs 24 Dec 2026; heading
// won: tabs stay centred and unmoved between views including the
// logo-free mobile map, and it matches the location page), lockup
// as the home heading, desktop-only pill on the map.
export default function Logo({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`logo-link ${className}`.trim()} aria-label="Foil Spots home">
      <svg className="logo-mark" viewBox="0 0 64 64" aria-hidden focusable="false">
        <g transform="translate(2.56 2.56) scale(0.92)">
          <path className="logo-pin" fillRule="evenodd"
            d="M32 39s-11.5-10.8-11.5-20.3a11.5 11.5 0 1 1 23 0C43.5 28.2 32 39 32 39ZM26.7 18.7a5.3 5.3 0 1 0 10.6 0a5.3 5.3 0 1 0-10.6 0Z" />
          <path className="logo-wave" d="M12.5 49c6.5-4 13-4 19.5 0s13 4 19.5 0" />
        </g>
      </svg>
      <span className="logo-wordmark">Foil <span>Spots</span></span>
    </Link>
  );
}

// Heading block for tab pages: icon-only logo beside the title,
// crumbs indented under the title so the block is no taller than
// the old heading + crumbs (the 44px tap target spans both lines).
// Wordmark suppressed here at every width — next to a page title
// it would just repeat the brand; home/location/map keep it.
export function TabHeading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="tab-heading">
      <Logo className="heading-logo" />
      <div className="tab-heading-text">
        <h1>{title}</h1>
        <p className="crumbs">{children}</p>
      </div>
    </div>
  );
}
