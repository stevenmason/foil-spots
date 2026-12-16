import { useEffect, useMemo, useRef, useState } from 'react';
import { RUNS, type Run } from './runs';
import { fetchForecast, type Hour } from './weather';
import { scoreRun, light, type ScoredHour } from './scoring';
import MapView from './MapView';

const compass = (deg: number) =>
  ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][
    Math.round((deg % 360) / 22.5) % 16
  ];

const fmtHour = (d: Date) =>
  d.toLocaleTimeString('en-NZ', { hour: 'numeric', hour12: true, timeZone: 'Pacific/Auckland' }).replace(' ', '');
const dayKey = (d: Date) => d.toLocaleDateString('en-NZ', { timeZone: 'Pacific/Auckland' });

function fmtDayLabel(d: Date): string {
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 86400_000));
  if (dayKey(d) === today) return 'Today';
  if (dayKey(d) === tomorrow) return 'Tomorrow';
  return d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Pacific/Auckland' });
}

const verdict = (score: number) => (score >= 70 ? 'On' : score >= 40 ? 'Marginal' : 'Off');

// Arrow pointing where the wind/swell is heading (from-direction + 180).
// Length/opacity scale with strength.
function DirArrow({ fromDeg, strength, max, color }: { fromDeg: number; strength: number; max: number; color: string }) {
  const scale = 0.6 + Math.min(1, strength / max) * 0.7;
  return (
    <svg className="dir-arrow" width="22" height="22" viewBox="0 0 24 24" aria-hidden
      style={{ transform: `rotate(${(fromDeg + 180) % 360}deg) scale(${scale})`, opacity: 0.45 + Math.min(1, strength / max) * 0.55 }}>
      <path d="M12 2 L17 14 L12 11 L7 14 Z" fill={color} />
      <rect x="11" y="11" width="2" height="9" fill={color} />
    </svg>
  );
}

function TideGauge({ levelM, tide }: { levelM: number; tide: 'incoming' | 'outgoing' }) {
  const pct = Math.max(4, Math.min(96, ((levelM + 1.1) / 2.2) * 100));
  return (
    <span className="tide-gauge" aria-hidden>
      <span className="tide-fill" style={{ height: `${pct}%` }} />
      <span className="tide-arrow">{tide === 'incoming' ? '▲' : '▼'}</span>
    </span>
  );
}

const nzHour = (d: Date) =>
  Number(d.toLocaleString('en-NZ', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Pacific/Auckland' })) % 24;
const nzMinutes = (d: Date) =>
  Number(d.toLocaleString('en-NZ', { minute: 'numeric', timeZone: 'Pacific/Auckland' }));

function groupByDay(hours: ScoredHour[]): [string, ScoredHour[]][] {
  const groups = new Map<string, ScoredHour[]>();
  for (const h of hours) {
    const label = fmtDayLabel(h.hour.time);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label)!.push(h);
  }
  return [...groups.entries()];
}

interface Window { start: ScoredHour; end: ScoredHour; peak: ScoredHour }

function bestWindow(hours: ScoredHour[]): Window {
  // Daylight hours only: a 2am "best window" helps nobody. Night stays
  // visible (dimmed) in the strip for context.
  const day = hours.filter((h) => h.hour.isDay);
  const pool = day.length ? day : hours;
  const peak = pool.reduce((a, b) => (b.score > a.score ? b : a), pool[0]);
  const threshold = Math.max(40, peak.score - 15);
  const idx = hours.indexOf(peak);
  let s = idx, e = idx;
  while (s > 0 && hours[s - 1].score >= threshold && hours[s - 1].hour.isDay) s--;
  while (e < hours.length - 1 && hours[e + 1].score >= threshold && hours[e + 1].hour.isDay) e++;
  return { start: hours[s], end: hours[e], peak };
}

function Segmented<T extends string>({ options, value, onChange, label }: {
  options: readonly T[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div className="segmented" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button key={o} role="tab" aria-selected={value === o}
          className={value === o ? 'active' : ''} onClick={() => onChange(o)}>
          {o[0].toUpperCase() + o.slice(1)}
        </button>
      ))}
    </div>
  );
}

interface RunBoard { run: Run; hours: ScoredHour[]; window: Window; now: ScoredHour }
interface Tip { run: Run; s: ScoredHour; x: number; y: number }

const partWord = (v: number) => (v >= 80 ? 'ideal' : v >= 60 ? 'good' : v >= 40 ? 'okay' : v >= 20 ? 'poor' : 'wrong');

function whyText(run: Run, s: ScoredHour): string[] {
  const h = s.hour;
  const out: string[] = [];
  out.push(`Direction ${partWord(s.parts.direction)} — ${Math.round(h.windDir)}° ${compass(h.windDir)} vs ideal window`);
  out.push(`Strength ${partWord(s.parts.strength)} — ${Math.round(h.windKn)} kn (gusting ${Math.round(h.gustKn)})`);
  const since = h.tide === 'incoming' ? h.hoursSinceLow : h.hoursSinceHigh;
  out.push(`Tide ${partWord(s.parts.tide)} — ${h.tide}, ~${since}h after ${h.tide === 'incoming' ? 'low' : 'high'}`);
  if (!h.isDay) out.push('Night — excluded from best windows');
  if (run.area === 'coast') out.push(`Swell ${h.swellM.toFixed(1)} m ${compass(h.swellDir)} @ ${Math.round(h.swellPeriodS)}s`);
  return out;
}

export default function App() {
  const [data, setData] = useState<{ harbour: Hour[]; coast: Hour[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const params = new URLSearchParams(window.location.search);
  const [filter, setFilter] = useState<'all' | 'harbour' | 'coast'>(
    params.get('filter') === 'harbour' || params.get('filter') === 'coast' ? (params.get('filter') as 'harbour' | 'coast') : 'all',
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>(params.get('view') === 'map' ? 'map' : 'list');
  const [tip, setTip] = useState<Tip | null>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const moveTip = (x: number, y: number) => {
    const el = tipRef.current;
    if (el) {
      el.style.left = `${Math.min(Math.max(x, 140), window.innerWidth - 140)}px`;
      el.style.top = `${y}px`;
    }
  };

  useEffect(() => { fetchForecast().then(setData).catch((e) => setError(String(e))); }, []);

  const board = useMemo<RunBoard[]>(() => {
    if (!data) return [];
    const now = Date.now();
    return RUNS.map((run) => {
      const src = run.area === 'coast' ? data.coast : data.harbour;
      const hours = src
        .filter((h) => h.time.getTime() >= now - 3600_000 && h.time.getTime() < now + 72 * 3600_000)
        .map((h) => scoreRun(run, h));
      return { run, hours, window: bestWindow(hours), now: hours[0] };
    }).sort((a, b) => b.window.peak.score - a.window.peak.score);
  }, [data]);

  const current = data?.harbour.find((h) => Math.abs(h.time.getTime() - Date.now()) < 3600_000) ?? data?.harbour[24];
  const shown = board.filter((b) => filter === 'all' || b.run.area === filter);
  const top = shown[0];

  return (
    <main>
      <header>
        <h1>Tauranga Downwind Runs</h1>
        {current && top && (
          <section className="overview" aria-label="Right now overview">
            <div className="ov-head">
              <span>Right now</span>
              <span className={`pill ${light(Math.max(...shown.map((b) => b.now.score)))}`}>
                {Math.max(...shown.map((b) => b.now.score))}<small>best now</small>
              </span>
            </div>
            <div className="ov-grid">
              <div><label>Wind</label><strong><DirArrow fromDeg={current.windDir} strength={current.windKn} max={30} color="#4db6d6" /> {Math.round(current.windKn)} kn {compass(current.windDir)}</strong><small>{Math.round(current.windDir)}° · gusting {Math.round(current.gustKn)} kn</small></div>
              <div><label>Swell</label><strong><DirArrow fromDeg={current.swellDir} strength={current.swellM} max={2} color="#2ecc71" /> {current.swellM.toFixed(1)} m {compass(current.swellDir)}</strong><small>@ {Math.round(current.swellPeriodS)}s</small></div>
              <div><label>Tide</label><strong><TideGauge levelM={current.seaLevelM} tide={current.tide} /> {current.tide}</strong><small>~{current.tide === 'incoming' ? current.hoursSinceLow : current.hoursSinceHigh}h after {current.tide === 'incoming' ? 'low' : 'high'} (modelled)</small></div>
              <div><label>Best right now</label><strong>{shown.reduce((a, b) => (b.now.score > a.now.score ? b : a), shown[0]).run.name}</strong><small>score {Math.max(...shown.map((b) => b.now.score))} · {verdict(Math.max(...shown.map((b) => b.now.score)))}</small></div>
            </div>
            <p className="best-bet">
              Best upcoming: <strong>{top.run.name}</strong> — {fmtDayLabel(top.window.peak.hour.time)}{' '}
              {fmtHour(top.window.start.hour.time)}–{fmtHour(new Date(top.window.end.hour.time.getTime() + 3600_000))},
              score {top.window.peak.score}
            </p>
          </section>
        )}
        <nav>
          <Segmented options={['all', 'harbour', 'coast'] as const} value={filter} onChange={setFilter} label="Area filter" />
          <Segmented options={['list', 'map'] as const} value={view} onChange={setView} label="View" />
        </nav>
      </header>

      {error && <p className="error">Couldn't load forecast: {error}</p>}
      {!data && !error && <p>Loading forecast…</p>}

      {view === 'map' && data && (
        <MapView
          runs={shown.map((b) => ({
            run: b.run,
            bestScore: b.window.peak.score,
            bestLabel: `${fmtDayLabel(b.window.peak.hour.time)} ${fmtHour(b.window.start.hour.time)}–${fmtHour(new Date(b.window.end.hour.time.getTime() + 3600_000))}`,
          }))}
          onSelect={(id) => { setOpenId(id); setView('list'); }}
        />
      )}

      {view === 'list' && shown.map(({ run, hours, window: w, now }) => {
        const peak = w.peak;
        const open = openId === run.id;
        return (
          <article key={run.id} className={`card ${light(peak.score)}`}>
            <button className="card-head" aria-expanded={open} onClick={() => setOpenId(open ? null : run.id)}>
              <span className="name">
                {run.name}
                {run.distanceKm && <small> {run.distanceKm} km</small>}
                <span className="meta">
                  {fmtDayLabel(peak.hour.time)} {fmtHour(w.start.hour.time)}–
                  {fmtHour(new Date(w.end.hour.time.getTime() + 3600_000))} ·{' '}
                  <DirArrow fromDeg={peak.hour.windDir} strength={peak.hour.windKn} max={30} color="#4db6d6" /> {Math.round(peak.hour.windKn)} kn {compass(peak.hour.windDir)} · tide {peak.hour.tide} {peak.hour.tide === 'incoming' ? '▲' : '▼'}
                  {peak.variantLabel && <> · {peak.variantLabel}</>}
                </span>
              </span>
              <span className={`pill ${light(peak.score)}`}>
                {peak.score}<small>{verdict(peak.score)}</small>
              </span>
              <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
            </button>
            <div className="day-strips">
              {groupByDay(hours).map(([label, dayHours]) => (
                <div className="day-row" key={label}>
                  <span className="day-label">{label}</span>
                  <div className="strip">
                    {Array.from({ length: 24 }, (_, h) => {
                      const s = dayHours.find((x) => nzHour(x.hour.time) === h);
                      return s ? (
                        <button key={h} type="button" aria-label={`${run.name} ${label} ${fmtHour(s.hour.time)} score ${s.score}`}
                          className={`cell ${light(s.score)}${s.hour.isDay ? '' : ' night'}`}
                          onMouseEnter={(e) => setTip({ run, s, x: e.clientX, y: e.clientY })}
                          onMouseMove={(e) => moveTip(e.clientX, e.clientY)}
                          onMouseLeave={() => setTip(null)}
                          onFocus={(e) => { const r = e.currentTarget.getBoundingClientRect(); setTip({ run, s, x: r.left + r.width / 2, y: r.top }); }}
                          onBlur={() => setTip(null)}
                          onClick={(e) => setTip({ run, s, x: e.clientX, y: e.clientY })} />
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
              ))}
              <div className="strip-labels" aria-hidden>
                <span style={{ left: '0%' }}>12am</span>
                <span style={{ left: '25%' }}>6am</span>
                <span style={{ left: '50%' }}>12pm</span>
                <span style={{ left: '75%' }}>6pm</span>
                <span style={{ left: '100%' }}>12am</span>
              </div>
              <p className="now-note">White line = now · score {now.score}</p>
            </div>
            {open && (
              <div className="detail">
                <p>{run.notes}</p>
                <p>
                  Ideal: {run.variants.map((v) =>
                    `${v.label ? v.label + ': ' : ''}wind ${v.windMin % 360}–${v.windMax % 360}° (best ${v.windOptMin % 360}–${v.windOptMax % 360}°), ${v.minWindKn}+ kn, tide ${v.tide}${v.tideOffsetH ? ` ~${v.tideOffsetH}h after ${v.tide === 'incoming' ? 'low' : 'high'}` : ''}`,
                  ).join(' · ')}
                </p>
                <p>
                  At peak ({fmtDayLabel(peak.hour.time)} {fmtHour(peak.hour.time)}): direction{' '}
                  {Math.round(peak.parts.direction)}, strength {Math.round(peak.parts.strength)},
                  tide {Math.round(peak.parts.tide)} · gusts {Math.round(peak.hour.gustKn)} kn ·
                  swell {peak.hour.swellM.toFixed(1)} m {compass(peak.hour.swellDir)}
                </p>
              </div>
            )}
          </article>
        );
      })}

      {tip && (
        <div className="tooltip" role="tooltip" ref={tipRef} style={{
          left: Math.min(Math.max(tip.x, 130), window.innerWidth - 130),
          top: tip.y,
        }}>
          <div className="tip-head">
            <strong>{tip.run.name}</strong>
            <span className={`pill ${light(tip.s.score)}`}>{tip.s.score}<small>{verdict(tip.s.score)}</small></span>
          </div>
          <p className="tip-time">{fmtDayLabel(tip.s.hour.time)} {fmtHour(tip.s.hour.time)}{tip.s.variantLabel ? ` · ${tip.s.variantLabel}` : ''}</p>
          <ul>
            <li><DirArrow fromDeg={tip.s.hour.windDir} strength={tip.s.hour.windKn} max={30} color="#4db6d6" /> Wind {Math.round(tip.s.hour.windKn)} kn {compass(tip.s.hour.windDir)} ({Math.round(tip.s.hour.windDir)}°), gusting {Math.round(tip.s.hour.gustKn)} kn</li>
            <li><DirArrow fromDeg={tip.s.hour.swellDir} strength={tip.s.hour.swellM} max={2} color="#2ecc71" /> Swell {tip.s.hour.swellM.toFixed(1)} m {compass(tip.s.hour.swellDir)} @ {Math.round(tip.s.hour.swellPeriodS)}s</li>
            <li><TideGauge levelM={tip.s.hour.seaLevelM} tide={tip.s.hour.tide} /> Tide {tip.s.hour.tide} · ~{tip.s.hour.tide === 'incoming' ? tip.s.hour.hoursSinceLow : tip.s.hour.hoursSinceHigh}h after {tip.s.hour.tide === 'incoming' ? 'low' : 'high'}</li>
          </ul>
          <div className="tip-bars">
            {([['Direction', tip.s.parts.direction], ['Strength', tip.s.parts.strength], ['Tide', tip.s.parts.tide]] as const).map(([name, v]) => (
              <div className="tip-bar" key={name}>
                <span>{name}</span>
                <span className="bar"><span className={light(v)} style={{ width: `${Math.round(v)}%` }} /></span>
                <span>{Math.round(v)}</span>
              </div>
            ))}
          </div>
          <ul className="tip-why">
            {whyText(tip.run, tip.s).map((w) => <li key={w}>{w}</li>)}
          </ul>
        </div>
      )}

      <footer>
        Best windows use daylight hours only (sunrise–sunset); night hours are dimmed in the strip.
        Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is
        non-commercial). Tide timing is modelled, not official LINZ predictions. Scores are
        estimates from the Tauranga DW Spot Guide — tune them against your sessions. Not for navigation.
      </footer>
    </main>
  );
}
