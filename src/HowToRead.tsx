import { useState } from 'react';

// First-visit "how to read this" strip (fresh-eyes review, 24 Dec
// 2026): the first scored screen otherwise opens in expert shorthand
// ("98 ON · 17 kn WSW · beta · unconfirmed · hard access · ranked
// 60") with the definitions buried in footers. Shown on home and
// location pages until dismissed once, remembered globally — a
// per-location repeat would teach the same lesson five times.
const KEY = 'foil-spots:how-to-read-dismissed';

export default function HowToRead() {
  const [dismissed, setDismissed] = useState(() => {
    try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
  });
  if (dismissed) return null;
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ }
  };
  return (
    <section className="how-to-read" aria-label="How to read the scores">
      <div className="how-to-read-body">
        <p>
          <strong>How to read this:</strong> each score is 0–100 for the best
          daylight window — <span className="how-green">70+ On</span>,{' '}
          <span className="how-amber">40–69 Marginal</span>,{' '}
          <span className="how-red">under 40 Off</span>. Wind is in knots
          (kn); swell height in feet (ft).
        </p>
        <details>
          <summary>What do beta, unconfirmed and hard access mean?</summary>
          <ul>
            <li><strong>Beta</strong> — early estimates, still being tuned against real sessions.</li>
            <li><strong>Unconfirmed run</strong> — inferred from launch guides and geography, not a logged local run. Check the launch, line and landing locally first.</li>
            <li><strong>Hard access · ranked 60</strong> — awkward to reach, so it ranks as if 20 points lower; the score shown is still its actual score.</li>
          </ul>
        </details>
      </div>
      <button type="button" className="how-to-read-dismiss" onClick={dismiss}
        aria-label="Dismiss how to read this">×</button>
    </section>
  );
}
