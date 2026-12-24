import { Link } from 'react-router-dom';

// Foil Spots mark (Steven's pick, 24 Dec 2026): a map pin over two
// wave lines — "spots" + water, nothing else. Recreated as inline
// SVG from the generated raster so it stays crisp at favicon size
// and recolours from the design tokens; index.html's favicon is the
// same geometry with the token values inlined (data URI can't read
// CSS variables — keep its inlined --logo-tile / --green values in
// step with styles.css if those tokens change). Placement
// (Option B): icon beside the centred tab bar on mobile, icon +
// wordmark on desktop, no logo on the mobile
// map (cog + tabs only there).
export default function Logo({ className = '' }: { className?: string }) {
  return (
    <Link to="/" className={`logo-link ${className}`.trim()} aria-label="Foil Spots home">
      <svg className="logo-mark" viewBox="0 0 64 64" aria-hidden focusable="false">
        <rect className="logo-tile" x="1" y="1" width="62" height="62" rx="13" />
        <path className="logo-pin"
          d="M32 39s-11.5-10.8-11.5-20.3a11.5 11.5 0 1 1 23 0C43.5 28.2 32 39 32 39Z" />
        <circle className="logo-pin-hole" cx="32" cy="18.7" r="5.3" />
        <path className="logo-wave" d="M12.5 44.5c6.5-3.6 13-3.6 19.5 0s13 3.6 19.5 0" />
        <path className="logo-wave" d="M12.5 52c6.5-3.6 13-3.6 19.5 0s13 3.6 19.5 0" />
      </svg>
      <span className="logo-wordmark">Foil <span>Spots</span></span>
    </Link>
  );
}
