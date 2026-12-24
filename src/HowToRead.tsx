import { useEffect, useRef, useState } from 'react';

// First-scored-screen "how to read this" strip (fresh-eyes review
// 24 Dec 2026; placement review same day): the first scored screen
// otherwise opens in expert shorthand ("98 ON · 17 kn WSW · beta ·
// unconfirmed · hard access · ranked 60") with the definitions
// buried in footers. It used to sit on home + location, but home
// has no scores to explain and the strip then repeated on the
// location page 30 seconds later. Now it shows once, on whichever
// scored screen comes first — location (above Best today) or a
// Runs/Spots list (below the verdict, above the cards, which is
// where deep-link arrivals land). Map/Weather render no strip, so
// arriving there defers it to the first list. Seen is marked on
// display, not just on dismiss, so it never repeats; the quiet
// "How scores work" footer link (HowScoresWorkLink below, on the
// same scored screens) reopens it for anyone who scrolled past or
// dismissed it. The dismissed key predates the seen key: users who
// dismissed the old home/location strip stay dismissed.
const DISMISSED_KEY = 'foil-spots:how-to-read-dismissed';
const SEEN_KEY = 'foil-spots:how-to-read-seen';
const REOPEN_EVENT = 'foil-spots:how-to-read-reopen';

function stored(key: string): boolean {
  try { return localStorage.getItem(key) === '1'; } catch { return false; }
}
function store(key: string) {
  try { localStorage.setItem(key, '1'); } catch { /* private mode */ }
}

export default function HowToRead() {
  // Visible on first display only: captured at mount, so marking
  // seen below doesn't hide the strip being read; the next scored
  // screen (a fresh mount) finds the seen flag and stays quiet.
  const [visible, setVisible] = useState(
    () => !stored(DISMISSED_KEY) && !stored(SEEN_KEY),
  );
  const [reopens, setReopens] = useState(0);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    if (visible) store(SEEN_KEY);
  }, [visible]);

  useEffect(() => {
    const reopen = () => {
      setVisible(true);
      setReopens((n) => n + 1);
    };
    window.addEventListener(REOPEN_EVENT, reopen);
    return () => window.removeEventListener(REOPEN_EVENT, reopen);
  }, []);

  // The footer link sits a page below the strip; bring the strip
  // to the reader instead of leaving them at the footer wondering
  // whether the tap did anything.
  useEffect(() => {
    if (reopens === 0 || !visible) return;
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  }, [reopens, visible]);

  if (!visible) return null;
  const dismiss = () => {
    setVisible(false);
    store(DISMISSED_KEY);
    store(SEEN_KEY);
  };
  return (
    <section className="how-to-read" aria-label="How to read the scores"
      ref={ref} tabIndex={-1}>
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

// Quiet footer link on scored screens; reopens the strip above
// (scrolling it into view) after seen/dismissed suppression.
export function HowScoresWorkLink() {
  return (
    <button type="button" className="how-scores-link"
      onClick={() => window.dispatchEvent(new Event(REOPEN_EVENT))}>
      How scores work
    </button>
  );
}
