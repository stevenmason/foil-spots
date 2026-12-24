import { Link } from 'react-router-dom';

// Foil Spots mark (Steven's pick, 24 Dec 2026): a map pin over two
// wave lines — "spots" + water, nothing else. Recreated as inline
// SVG from the generated raster so it stays crisp at favicon size
// and recolours from the design tokens; index.html's favicon is the
// same geometry with the token values inlined (data URI can't read
// CSS variables). Placement (Option B): icon beside the centred tab
// bar on mobile, icon + wordmark on desktop, no logo on the mobile
// map (cog + tabs only there).
export default function Logo({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`logo-link ${className}`.trim()} aria-label="Foil Spots home">
      <svg className="logo-mark" viewBox="0 0 64 64" aria-hidden focusable="false">
        <rect className="logo-tile" width="64" height="64" rx="14" />
        <path className="logo-pin"
          d="M32 42s-13-12.2-13-23a13 13 0 1 1 26 0c0 10.8-13 23-13 23Z" />
        <circle className="logo-pin-hole" cx="32" cy="19" r="6" />
        <path className="logo-wave" d="M14 48c6-5 12-5 18 0s12 5 18 0" />
        <path className="logo-wave" d="M14 56c6-5 12-5 18 0s12 5 18 0" />
      </svg>
      <span className="logo-wordmark">Foil <span>Spots</span></span>
    </Link>
  );
}
