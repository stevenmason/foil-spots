import { useId, useRef, useState, type ReactNode } from 'react';
import { fetchActuals, type Actuals } from './actuals';
import { DirArrow, LiveHarbourLink, compass } from './conditions';
import { fmtClock } from './nztime';
import type { LiveHarbour } from './locations';

// Live harbour card, two kinds from the location config:
// 'readings' fetches and shows station readings (Windicator /
// Port of Tauranga Potsum); 'link' shows which external station
// to trust per run and links out, fetching nothing (Wellington —
// CentrePort's dashboard cannot be read cross-origin and its
// terms require approval to reproduce). Either way the card is
// auto-closed every visit and costs nothing on page load, and
// nothing here feeds scores.

type IconKind = 'wind' | 'wave' | 'tide' | 'current' | 'temp' | 'clock';

function Icon({ kind }: { kind: IconKind }) {
  const paths: Record<IconKind, ReactNode> = {
    wind: <><path d="M3 8h9a3 3 0 1 0-3-3" /><path d="M2 12h13a3 3 0 1 1-3 3" /><path d="M3 16h6" /></>,
    wave: <><path d="M2 9c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5-.5" /><path d="M2 15c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5-.5" /></>,
    tide: <><path d="M12 3v13" /><path d="m7 11 5 5 5-5" /><path d="M4 21h16" /></>,
    current: <><path d="M3 7h13" /><path d="m13 3 4 4-4 4" /><path d="M21 17H8" /><path d="m11 13-4 4 4 4" /></>,
    temp: <><path d="M10 4a2 2 0 0 1 4 0v9.3a4.5 4.5 0 1 1-4 0Z" /><circle cx="12" cy="18" r="1.6" fill="currentColor" stroke="none" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  };
  return (
    <svg className="live-icon" width="20" height="20" viewBox="0 0 24 24" aria-hidden
      fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {paths[kind]}
    </svg>
  );
}

function Row({ icon, label, value, sub, muted }: {
  icon: ReactNode; label: string; value: string; sub?: string; muted?: boolean;
}) {
  return (
    <li className={muted ? 'live-row live-row-muted' : 'live-row'}>
      <span className="live-row-icon">{icon}</span>
      <span className="live-row-label">{label}{sub && <small>{sub}</small>}</span>
      <strong>{value}</strong>
    </li>
  );
}

const num = (v: number | null, unit: string, digits = 1) =>
  v === null ? 'no data' : `${v.toFixed(digits)} ${unit}`;

function ageText(ageMin: number): string {
  if (ageMin < 1) return 'just now';
  if (ageMin < 60) return `${Math.round(ageMin)} min ago`;
  return `${Math.floor(ageMin / 60)}h ${Math.round(ageMin % 60)}m ago`;
}

export default function LiveHarbourCard({ liveHarbour }: { liveHarbour: LiveHarbour }) {
  return liveHarbour.kind === 'link'
    ? <LiveHarbourLinkCard liveHarbour={liveHarbour} />
    : <LiveHarbourReadingsCard liveHarbour={liveHarbour} />;
}

// Link-out card: same shell and rows as the readings card, but the
// readings live on the source's site — the subline says so while
// closed, and opening fetches nothing.
function LiveHarbourLinkCard({ liveHarbour }: {
  liveHarbour: Extract<LiveHarbour, { kind: 'link' }>;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <section className="overview collapsible-card" aria-label="Live harbour readings">
      <button type="button" className="wg-toggle" aria-expanded={open} aria-controls={panelId}
        onClick={() => setOpen((prev) => !prev)}>
        <span>Live harbour readings<small className="live-subline">{liveHarbour.subline}</small></span>
        <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div id={panelId} className="live-panel">
          <ul className="live-list">
            {liveHarbour.guidance.map((g) => (
              <li key={g.run} className="live-row">
                <span className="live-row-label">{g.run}{g.note && <small>{g.note}</small>}</span>
                <strong>{g.station}</strong>
              </li>
            ))}
          </ul>
          <p className="live-attrib">{liveHarbour.caution}</p>
          <p className="live-source">
            <LiveHarbourLink href={liveHarbour.href} label={liveHarbour.label} />
          </p>
        </div>
      )}
    </section>
  );
}

function LiveHarbourReadingsCard({ liveHarbour }: {
  liveHarbour: Extract<LiveHarbour, { kind: 'readings' }>;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<
    | { kind: 'idle' } | { kind: 'loading' }
    | { kind: 'ready'; data: Actuals } | { kind: 'error'; message: string }
  >({ kind: 'idle' });
  const panelId = useId();
  const loadSeq = useRef(0);

  const load = () => {
    const seq = ++loadSeq.current;
    setState({ kind: 'loading' });
    fetchActuals()
      .then((data) => { if (loadSeq.current === seq) setState({ kind: 'ready', data }); })
      .catch((e: unknown) => {
        if (loadSeq.current === seq) {
          setState({ kind: 'error', message: e instanceof Error ? e.message : 'Could not load live readings' });
        }
      });
  };

  const toggle = () => {
    setOpen((prev) => {
      if (!prev && state.kind === 'idle') load(); // fetch on first open only
      return !prev;
    });
  };

  const data = state.kind === 'ready' ? state.data : null;
  const byId = new Map(data?.stations.map((s) => [s.id, s]));
  const stationRows = [
    { id: 'a-beacon' as const, label: 'A Beacon' },
    { id: 'pilot-bay' as const, label: 'Pilot Bay (Tug Berth)' },
    { id: 'crane-6' as const, label: 'Crane 6 (Berth 8)' },
  ];

  return (
    <section className="overview collapsible-card" aria-label="Live harbour readings">
      <button type="button" className="wg-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <span>Live harbour readings</span>
        <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div id={panelId} className="live-panel">
          {state.kind === 'loading' && (
            <div aria-live="polite" aria-busy="true">
              <p className="live-status">Loading live readings…</p>
              <div className="live-skeleton" aria-hidden>
                {[0, 1, 2, 3].map((i) => <span key={i} />)}
              </div>
            </div>
          )}
          {state.kind === 'error' && (
            <div role="alert">
              <p className="error">Couldn't load live readings: {state.message}</p>
              <p className="live-actions">
                <button type="button" className="retry-btn" onClick={load}>Retry</button>
                <a href="https://www.windicator.app" target="_blank" rel="noreferrer">Windicator ↗</a>
                <a href="https://www.port-tauranga.co.nz/operations/harbour-conditions/" target="_blank" rel="noreferrer">Port of Tauranga ↗</a>
              </p>
            </div>
          )}
          {data && (
            <div className={data.stale ? 'live-stale' : undefined}>
              <p className="live-status">
                <Icon kind="clock" /> Read {fmtClock(data.observedAt)} · {ageText(data.ageMin)}
                {data.stale && <strong className="live-stale-note"> — stale, treat with caution</strong>}
                <button type="button" className="live-refresh" onClick={load}>Refresh</button>
              </p>

              <h3 className="live-group">Wind stations</h3>
              <ul className="live-list">
                {stationRows.map(({ id, label }) => {
                  const s = byId.get(id);
                  return s ? (
                    <Row key={id} label={label}
                      icon={<DirArrow fromDeg={s.dirDeg} strength={s.windKn} max={30} token="accent-2" size={20} />}
                      value={`${Math.round(s.windKn)} kn ${compass(s.dirDeg)}`}
                      sub={`${Math.round(s.dirDeg)}° · gusts ${Math.round(s.gustKn)} kn`} />
                  ) : (
                    <Row key={id} label={label} icon={<Icon kind="wind" />} value="no data" muted
                      sub="station not reporting" />
                  );
                })}
              </ul>

              <h3 className="live-group">Sea</h3>
              <ul className="live-list">
                <Row icon={<Icon kind="wave" />} label="Significant wave height" value={num(data.sea.sigWaveM, 'm')} />
                <Row icon={<Icon kind="wave" />} label="Maximum wave height" value={num(data.sea.maxWaveM, 'm')} />
                <Row icon={<Icon kind="clock" />} label="Mean wave period" value={num(data.sea.meanPeriodS, 's')} />
              </ul>

              <h3 className="live-group">Tide &amp; current</h3>
              <ul className="live-list">
                <Row icon={<Icon kind="current" />} label="Entrance current"
                  value={data.current ? `${data.current.kn.toFixed(1)} kn ${data.current.flow}` : 'no data'} />
                <Row icon={<Icon kind="current" />} label="Predicted current" value={num(data.predictedCurrentKn, 'kn')} />
                <Row icon={<Icon kind="tide" />} label="Tide height" value={num(data.tideM, 'm', 2)} />
                <Row icon={<Icon kind="tide" />} label="Harbour tide height" value={num(data.harbourTideM, 'm', 2)} />
              </ul>

              <h3 className="live-group">Temperature</h3>
              <ul className="live-list">
                <Row icon={<Icon kind="temp" />} label="Air" value={num(data.airTempC, '°C')} />
                <Row icon={<Icon kind="temp" />} label="Water" value={num(data.waterTempC, '°C')} />
              </ul>

              <p className="live-attrib">
                Live harbour readings via <a href="https://www.windicator.app" target="_blank" rel="noreferrer">Windicator</a> /{' '}
                <a href="https://www.port-tauranga.co.nz/operations/harbour-conditions/" target="_blank" rel="noreferrer">Port of Tauranga</a>.
                Display only — scores use the forecast.
              </p>
            </div>
          )}
          <p className="live-source">
            <LiveHarbourLink href={liveHarbour.href} cacheBust={liveHarbour.cacheBust}
              label={liveHarbour.cardLinkLabel} />
          </p>
        </div>
      )}
    </section>
  );
}
