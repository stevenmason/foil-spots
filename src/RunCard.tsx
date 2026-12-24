import { Suspense, lazy, memo } from 'react';
import { UNCONFIRMED_LABEL, UNCONFIRMED_NOTE, type Run } from './runs';
import { HOUR_MS, compactDayFmt, fmtDayLabel, fmtHour, fmtWindowRange, nzHour, nzMinutes } from './nztime';
import { light, type ScoredHour } from './scoring';
import { INCONVENIENT_PENALTY, accessNote, distanceKmValue, type RunBoard } from './daylogic';
import { verdictWord } from './verdict';
import { DirArrow, compass, ft, tideKnown } from './conditions';
import { scoreToken } from './theme';
import MapBoundary from './MapBoundary';
import { makeStripCellTabbable, stripCellKeyDown } from './strip-keys';

// Leaflet is ~150 kB of the bundle and only an expanded card (or the
// map view, lazy in Downwind.tsx) needs it, so load the mini-map on
// demand instead of making every list-view visit (the common case,
// often on a phone) download it.
const MiniMap = lazy(() => import('./MiniMap'));

// One run's card in the Runs list: header (window, meta, score pill),
// the hourly day strips, and the expanded detail with mini-map.
// Memoised (below) and driven entirely by props — the imperative
// tooltip callbacks come from Downwind, which owns the single
// tooltip node so hovering never re-renders the board.

// Day-row label: "Sat 20 Dec" overflows the fixed label column on phones
// and spills into the strip; weekday + day number fits and the card meta
// already carries the full date.
function compactDayLabel(label: string, d: Date): string {
  return label === 'Today' || label === 'Tomorrow' ? label : compactDayFmt.format(d);
}

// The Ability slider's job is the estimated completion time on each
// card — distance ordering itself is explicit shortest/longest, not a
// blended "match" score (Steven's UX call, 19 Dec 2026).

// Estimated completion time, compact and scannable: "~45 min" under an
// hour, "~1h 25m" over it, "~2h" exactly on the hour (no trailing 0m).
// Round total minutes first, then split, so 59.6 min reads "~1h" and
// never "1h 60m".
function fmtDuration(totalMinutes: number): string {
  const m = Math.round(totalMinutes);
  if (m < 60) return `~${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem === 0 ? `~${h}h` : `~${h}h ${rem}m`;
}

// Memoised so expanding one card (or changing the filter) doesn't
// re-render all 14 cards and their ~1,000 hour cells — the board,
// day groups and callbacks are all stable identities between renders.
export const RunCard = memo(function RunCard({ board, groups, open, onToggle, showTip, moveTip, hideTipSoon, hideTipOnBlur, pillScore, pillLabel, speedKmh, ranked, showArea }: {
  board: RunBoard;
  groups: [string, ScoredHour[]][] | undefined;
  open: boolean;
  onToggle: (id: string) => void;
  showTip: (run: Run, s: ScoredHour, x: number, y: number) => void;
  moveTip: (x: number, y: number) => void;
  hideTipSoon: () => void;
  hideTipOnBlur: () => void;
  pillScore: number;
  pillLabel: string;
  speedKmh: number;
  // True in the score sorts, where list order is the penalised
  // score; false in the distance sorts, whose order the penalty
  // doesn't decide (daylogic isScoreSort/accessNote).
  ranked: boolean;
  // False when the Harbour/Coast filter is active: the active filter
  // already states every card's area, so repeating it in each meta
  // line is noise. In All it stays, where it distinguishes cards.
  showArea: boolean;
}) {
  const { run, window: w, now } = board;
  const peak = w.peak;
  const access = accessNote(run, ranked, pillScore);
  // Combined swell (by energy), matching the Right-now overview.
  const peakSwellM = Math.sqrt(peak.hour.swells.reduce((a, c) => a + c.heightM ** 2, 0));
  return (
    <article id={`run-${run.id}`} className={`card ${light(peak.score)}`}>
      <button className="card-head" aria-expanded={open} aria-controls={`run-detail-${run.id}`} onClick={() => onToggle(run.id)}>
        {/* Title + green best-window line stacked beside the pill
            (Steven, 24 Dec 2026), meta full width below both. */}
        <span className="card-title-block">
          <span className="name">{run.name}</span>
          {/* Labelled "Best window": this is the best daylight window
              overall, while the pill may be today's/next-2h score —
              unlabelled, the two read as the same moment. */}
          <span className={`window-line ${light(peak.score)}`}>
            Best window {fmtDayLabel(peak.hour.time)}{' '}
            {fmtWindowRange(w.start.hour.time, new Date(w.end.hour.time.getTime() + HOUR_MS), peak.hour.time)}
          </span>
        </span>
        <span className="meta">
          {/* Facts and peak conditions on separate lines (Steven,
              24 Dec 2026): inline, "~23 min · at peak: 18 kn" read
              as the duration peaking; label-at-end orphaned and
              scoped backwards. Own line, label first at the left
              edge, groups the conditions and scans card to card —
              same height, the meta already wrapped to two lines. */}
          {(showArea || run.distanceKm || access || run.unconfirmed) && (
            <span className="meta-line">
              {showArea && <>{run.area === 'coast' ? 'Coast' : run.area === 'lake' ? 'Lake' : 'Harbour'}</>}
              {run.distanceKm && <>{showArea ? ' · ' : ''}{run.distanceKm} km · {fmtDuration((distanceKmValue(run) ?? 0) / speedKmh * 60)}</>}
              {access && <>{(showArea || run.distanceKm) ? ' · ' : ''}<span className="access-note">{access}</span></>}
              {run.unconfirmed && <>{(showArea || run.distanceKm || access) ? ' · ' : ''}<span className="unconfirmed-note">{UNCONFIRMED_LABEL}</span></>}
            </span>
          )}
          {/* Conditions are the peak hour's, not now. */}
          <span className="meta-line">
            At peak: <DirArrow fromDeg={peak.hour.windDir} strength={peak.hour.windKn} max={30} token="accent-2" thin /> {Math.round(peak.hour.windKn)} kn {compass(peak.hour.windDir)}{run.area === 'lake'
              ? ''
              : run.area === 'coast'
              ? <> · swell {ft(peakSwellM)}</>
              : tideKnown(peak.hour)
                ? <> · tide {peak.hour.tide} {peak.hour.tide === 'incoming' ? '▲' : '▼'}</>
                : <> · tide unknown</>}
            {peak.variantLabel && <> · {peak.variantLabel}</>}
          </span>
        </span>
        <span className={`pill ${light(pillScore)}`} title={access
          ? `${pillLabel}: ${pillScore} actual · hard access, ranked ${pillScore - INCONVENIENT_PENALTY}${ranked ? '' : ' in Best sorts'}`
          : `${pillLabel}: ${pillScore}`}>
          {pillScore}<small>{verdictWord(pillScore)}</small><small className="pill-context">{pillLabel}</small>
        </span>
        <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      <div className="day-strips">
        {(groups ?? []).map(([label, dayHours], dayIdx) => {
          // One tab stop per card (roving tabindex + arrow keys,
          // strip-keys.ts): every hour cell focusable would be
          // ~1,000 stops on this page.
          const firstH = dayHours.length ? Math.min(...dayHours.map((x) => nzHour(x.hour.time))) : -1;
          return (
          <div className="day-row" key={label}>
            <span className="day-label">{dayHours[0] ? compactDayLabel(label, dayHours[0].hour.time) : label}</span>
            <div className="strip">
              {Array.from({ length: 24 }, (_, h) => {
                const s = dayHours[h]?.hour && nzHour(dayHours[h].hour.time) === h ? dayHours[h] : dayHours.find((x) => nzHour(x.hour.time) === h);
                return s ? (
                  <button key={h} type="button" data-hour={h} tabIndex={dayIdx === 0 && h === firstH ? 0 : -1}
                    aria-label={`${run.name} ${label} ${fmtHour(s.hour.time)} score ${s.score}. Arrow keys move between hours and days.`}
                    className={`cell ${light(s.score)}${s.hour.isDay ? '' : ' night'}`}
                    onMouseEnter={(e) => showTip(run, s, e.clientX, e.clientY)}
                    onMouseMove={(e) => moveTip(e.clientX, e.clientY)}
                    onMouseLeave={hideTipSoon}
                    onFocus={(e) => { makeStripCellTabbable(e.currentTarget); const r = e.currentTarget.getBoundingClientRect(); showTip(run, s, r.left + r.width / 2, r.top); }}
                    onBlur={hideTipOnBlur}
                    onKeyDown={stripCellKeyDown}
                    onClick={(e) => showTip(run, s, e.clientX, e.clientY)} />
                ) : (
                  <span key={h} className="cell empty" />
                );
              })}
              {label === 'Today' && (
                <span className="now-marker" title={`Now — ${now.score}`}
                  style={{ left: `${((nzHour(new Date()) + nzMinutes(new Date()) / 60) / 24) * 100}%` }} />
              )}
            </div>
          </div>
          );
        })}
        <div className="strip-labels" aria-hidden>
          <span style={{ left: '0%' }}>12am</span>
          <span style={{ left: '25%' }}>6am</span>
          <span style={{ left: '50%' }}>12pm</span>
          <span style={{ left: '75%' }}>6pm</span>
          <span style={{ left: '100%' }}>12am</span>
        </div>
        <p className="now-note">Now score {now.score}</p>
      </div>
      {open && (
        <div className="detail" id={`run-detail-${run.id}`}>
          <MapBoundary fallback={<div className="mini-map-wrap"><div className="mini-map map-unavailable">Map unavailable — reload the page to retry.</div></div>}>
            <Suspense fallback={<div className="mini-map-wrap"><div className="mini-map" aria-hidden /></div>}>
              <MiniMap run={run} token={scoreToken(light(peak.score))} />
            </Suspense>
          </MapBoundary>
          <p>{run.notes}</p>
          {run.unconfirmed && (
            <p className="unconfirmed-detail"><strong>Unconfirmed run.</strong> {UNCONFIRMED_NOTE}</p>
          )}
          <p>
            Ideal: {run.variants.map((v) => {
              // Windows may run past 360 (350–380 = 350–20), but an
              // exact 360 should stay 360, not collapse to 0.
              const deg = (d: number) => (d === 360 ? 360 : d % 360);
              return `${v.label ? v.label + ': ' : ''}wind ${deg(v.windMin)}–${deg(v.windMax)}° (best ${deg(v.windOptMin)}–${deg(v.windOptMax)}°), ${v.minWindKn}+ kn${run.area === 'lake' ? '' : `, tide ${v.tide}${v.tideOffsetH ? ` ~${v.tideOffsetH}h after ${v.tide === 'incoming' ? 'low' : 'high'}` : ''}`}`;
            }).join(' · ')}
          </p>
          <p>
            At peak ({fmtDayLabel(peak.hour.time)} {fmtHour(peak.hour.time)}): direction{' '}
            {Math.round(peak.parts.direction)}, strength {Math.round(peak.parts.strength)}
            {run.area === 'lake' ? '' : run.area === 'coast' ? `, swell ${Math.round(peak.parts.swell)}` : `, tide ${Math.round(peak.parts.tide)}`} · gusts {Math.round(peak.hour.gustKn)} kn
            {peak.hour.gustKn - peak.hour.windKn >= 8 ? ' (score uses sustained wind)' : ''}
            {run.area === 'coast' && <> · swell {ft(peakSwellM)} combined</>}
          </p>
        </div>
      )}
    </article>
  );
});

