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
        <p className="how-title">How to read this</p>
        <p className="how-lede">
          Score = best daylight window, 0–100.{' '}
          <span className="how-units">Wind in knots (kn) · swell in feet (ft).</span>
        </p>
        <ul className="how-scale">
          <li><span className="how-dot green" aria-hidden="true" /><strong>70+</strong> On</li>
          <li><span className="how-dot amber" aria-hidden="true" /><strong>40–69</strong> Marginal</li>
          <li><span className="how-dot red" aria-hidden="true" /><strong>&lt;40</strong> Off</li>
        </ul>
        <details>
          <summary>Beta, unconfirmed &amp; hard access?</summary>
          <ul className="how-defs">
            <li><span className="how-term">Beta</span> — early estimates, still being tuned against real sessions.</li>
            <li><span className="how-term">Unconfirmed run</span> — inferred from launch guides and geography, not a logged local run. Check the launch, line and landing locally first.</li>
            <li><span className="how-term">Hard access · ranked 60</span> — awkward to reach, so it ranks as if 20 points lower; the score shown is still its actual score.</li>
          </ul>
        </details>
      </div>
      <button type="button" className="how-to-read-dismiss" onClick={dismiss}
        aria-label="Dismiss how to read this">×</button>
    </section>
  );
}
