import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Hour } from './weather';
import { DirArrowGlyph, arrowScaleOpacity, compass, ft, periodText } from './conditions';
import {
  areaPath, axisMaxFt, axisMaxKn, bandPath, combinedSwellFt, dominantSwell,
  groupWindDays, linePath, swellComponent,
  swellStackFt, SWELL_KINDS, tideExtrema, type Pt, type WindDay,
} from './windgraph';
import { dayKey, fmtHour, nzDayFraction } from './nztime';

// By-hour graphs for the Weather tab: Wind by hour (sustained area,
// gust line above, gap shaded — the gap is the gustiness story) and
// Swell by hour (stacked component areas in feet). Both share one
// shell — hidable toggle, one panel per day in a scroll-snap strip so
// days flick/swipe like Windy, day tabs/arrows/keyboard, imperative
// tap/hover tooltip — and differ only in series config, so the two
// can't drift apart. One fixed y-scale across days so comparison
// stays honest. Custom SVG, no chart package: token colours, viewBox
// scaling, pure path helpers in windgraph.ts.

// Two geometries: one viewBox for both would shrink axis text to ~5px
// on a phone (720 units into ~290px) or balloon it on desktop. The
// phone box is narrower/taller so text lands near its CSS size.
interface Geo { w: number; h: number; left: number; right: number; top: number; bottom: number }
const GEO_DESKTOP: Geo = { w: 720, h: 244, left: 36, right: 12, top: 34, bottom: 44 };
const GEO_PHONE: Geo = { w: 380, h: 264, left: 32, right: 8, top: 34, bottom: 44 };
const plotW = (g: Geo) => g.w - g.left - g.right;
const plotH = (g: Geo) => g.h - g.top - g.bottom;
const baseY = (g: Geo) => g.top + plotH(g);

const xFor = (d: Date, g: Geo) => g.left + (nzDayFraction(d) / 24) * plotW(g);
const yFor = (v: number, axisMax: number, g: Geo) =>
  baseY(g) - (Math.min(v, axisMax) / axisMax) * plotH(g);

// What a series config gets to draw with: point mapping on the shared
// axes, plus the flat-to-midnight extension so fills reach the edge
// instead of dropping at the 11pm point.
interface SeriesCtx {
  geo: Geo;
  axisMax: number;
  baseY: number;
  pts: (day: WindDay, pick: (h: Hour) => number) => Pt[];
  extend: (p: Pt[]) => Pt[];
}

interface GraphConfig {
  title: string;
  className: string;
  storageKey: string;
  unit: string;
  gridStep: number;
  axisMax: (days: WindDay[]) => number;
  stripLabel: string;
  // hasTide false at a lake: no tide marks are drawn, so the
  // legend must not name them.
  legend: (hasTide: boolean) => ReactNode;
  summary: (day: WindDay) => string;
  // Direction arrow every 3h: from-direction, 0–1 strength for
  // size/opacity, extra class for colour. Null = no arrow that hour.
  arrow: (h: Hour, axisMax: number) => { fromDeg: number; strength: number; className: string } | null;
  series: (day: WindDay, ctx: SeriesCtx) => ReactNode;
  // Crosshair dots, top first; classes fixed so the imperative
  // pointer handler can move them without re-rendering.
  dotClasses: string[];
  dots: (h: Hour) => number[];
  tooltip: (day: WindDay, h: Hour) => string;
}

function DayPanel({ config, day, axisMax, marks, isToday, now, geo, registerSvg }: {
  config: GraphConfig;
  day: WindDay;
  geo: Geo;
  axisMax: number;
  marks: { time: Date; type: 'high' | 'low' }[];
  isToday: boolean;
  now: Date;
  registerSvg: (key: string, el: SVGSVGElement | null) => void;
}) {
  const LEFT = geo.left, TOP = geo.top, PLOT_W = plotW(geo), PLOT_H = plotH(geo), BASE_Y = baseY(geo);
  const ctx: SeriesCtx = {
    geo, axisMax, baseY: BASE_Y,
    pts: (d, pick) => d.hours.map((h) => ({ x: xFor(h.time, geo), y: yFor(pick(h), axisMax, geo) })),
    extend: (p) => (p.length ? [...p, { x: LEFT + PLOT_W, y: p[p.length - 1].y }] : p),
  };
  // Contiguous night runs (is_day), each hour spanning to the next.
  const nightRects: { x: number; w: number }[] = [];
  for (const h of day.hours) {
    if (h.isDay) continue;
    const x = xFor(h.time, geo), w = PLOT_W / 24;
    const prev = nightRects[nightRects.length - 1];
    if (prev && Math.abs(prev.x + prev.w - x) < 1) prev.w += w;
    else nightRects.push({ x, w });
  }
  return (
    <svg ref={(el) => registerSvg(day.key, el)} className="wg-svg" viewBox={`0 0 ${geo.w} ${geo.h}`}
      role="img" aria-label={config.summary(day)} data-day={day.key}>
      {nightRects.map((r, i) => (
        <rect key={i} className="wg-night" x={r.x} y={TOP - 14} width={r.w} height={PLOT_H + 14} />
      ))}
      {Array.from({ length: axisMax / config.gridStep + 1 }, (_, i) => i * config.gridStep).map((v) => (
        <g key={v}>
          <line className="wg-grid" x1={LEFT} x2={LEFT + PLOT_W} y1={yFor(v, axisMax, geo)} y2={yFor(v, axisMax, geo)} />
          <text className="wg-axis" x={LEFT - 6} y={yFor(v, axisMax, geo) + 4} textAnchor="end">{v}</text>
        </g>
      ))}
      <text className="wg-axis wg-unit" x={LEFT - 6} y={TOP - 22} textAnchor="end">{config.unit}</text>
      {config.series(day, ctx)}
      {/* Direction arrows every 3h: the shared DirArrowGlyph,
          pointing where it heads (from + 180), sized/faded by the
          shared strength scale. 0.85 converts the glyph's 24-unit
          box to graph units (phone viewBox ≈ CSS px). */}
      {day.hours.filter((h) => { const hr = Math.round(nzDayFraction(h.time)); return hr % 3 === 0 && hr > 0; }).map((h) => {
        const a = config.arrow(h, axisMax);
        if (!a) return null;
        const { scale, opacity } = arrowScaleOpacity(a.strength, 1);
        return (
          <g key={h.time.getTime()} className={`wg-dir ${a.className}`}
            transform={`translate(${xFor(h.time, geo)},${TOP - 22}) rotate(${(a.fromDeg + 180) % 360}) scale(${0.85 * scale})`}
            opacity={opacity}>
            <DirArrowGlyph />
          </g>
        );
      })}
      {isToday && (
        <g className="wg-now">
          <line x1={xFor(now, geo)} x2={xFor(now, geo)} y1={TOP - 14} y2={BASE_Y} />
          <text x={xFor(now, geo)} y={TOP - 18}
            textAnchor={nzDayFraction(now) > 22 ? 'end' : nzDayFraction(now) < 2 ? 'start' : 'middle'}>now</text>
        </g>
      )}
      {[0, 6, 12, 18, 24].map((hr) => (
        <text key={hr} className="wg-axis" x={LEFT + (hr / 24) * PLOT_W} y={BASE_Y + 18}
          textAnchor={hr === 0 ? 'start' : hr === 24 ? 'end' : 'middle'}>
          {hr === 0 || hr === 24 ? '12am' : hr === 6 ? '6am' : hr === 12 ? '12pm' : '6pm'}
        </text>
      ))}
      {marks.map((m) => (
        <text key={m.time.getTime()} className="wg-tide"
          x={Math.max(LEFT + 16, Math.min(LEFT + PLOT_W - 16, xFor(m.time, geo)))} y={BASE_Y + 36} textAnchor="middle">
          {m.type === 'high' ? '▲' : '▼'} {fmtHour(m.time)}
        </text>
      ))}
      {/* Imperative crosshair, moved by pointer handlers — no re-render. */}
      <g className="wg-cross" style={{ display: 'none' }}>
        <line className="wg-cross-line" y1={TOP - 14} y2={BASE_Y} />
        {config.dotClasses.map((cls) => <circle key={cls} className={cls} r={4} />)}
      </g>
    </svg>
  );
}

function HourGraph({ config, hours, defaultOpen = false, tideStation }: {
  config: GraphConfig; hours: Hour[]; defaultOpen?: boolean;
  tideStation: import('./tide').TideStation | null;
}) {
  // On the Weather tab the graph is the point of the page, so it starts
  // expanded — but only until the user hides it: a remembered choice
  // (open or closed) always wins over the default, otherwise the
  // toggle's stored 'closed' was written then ignored on reload.
  const [open, setOpen] = useState(() => {
    try {
      const stored = localStorage.getItem(config.storageKey);
      if (stored === 'open' || stored === 'closed') return stored === 'open';
    } catch { /* private mode */ }
    return defaultOpen;
  });
  const toggle = () => {
    setOpen((prev) => {
      try { localStorage.setItem(config.storageKey, prev ? 'closed' : 'open'); } catch { /* private mode */ }
      return !prev;
    });
  };
  const panelId = useId();
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = (e: MediaQueryListEvent) => setPhone(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  const geo = phone ? GEO_PHONE : GEO_DESKTOP;
  // 'open' is a deliberate dep despite not being read in the callback:
  // reopening the graph must refresh "now" (now-marker, day grouping),
  // not reuse the moment it was first opened.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => new Date(), [open]);
  const days = useMemo(() => (open ? groupWindDays(hours, now) : []), [hours, now, open]);
  const axisMax = useMemo(() => config.axisMax(days), [config, days]);
  const marksByDay = useMemo(() => {
    const map = new Map<string, { time: Date; type: 'high' | 'low' }[]>();
    if (open && tideStation) for (const m of tideExtrema(hours, tideStation)) {
      const key = dayKey(m.time);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(m);
    }
    return map;
  }, [hours, open, tideStation]);

  const stripRef = useRef<HTMLDivElement>(null);
  const panelRefs = useRef<(HTMLElement | null)[]>([]);
  const svgRefs = useRef(new Map<string, SVGSVGElement>());
  const tipRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const dragRef = useRef<{ x: number; left: number; moved: boolean } | null>(null);

  // Highlight the tab for whichever panel is mostly in view, however
  // the user got there (flick, drag, tabs, arrows, keyboard).
  useEffect(() => {
    if (!open || !stripRef.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.intersectionRatio >= 0.6) {
            const idx = panelRefs.current.indexOf(e.target as HTMLElement);
            if (idx >= 0) setActive(idx);
          }
        }
      },
      { root: stripRef.current, threshold: [0.6] },
    );
    panelRefs.current.forEach((p) => p && io.observe(p));
    return () => io.disconnect();
  }, [open, days.length]);

  const scrollToDay = (idx: number) => {
    const strip = stripRef.current, panel = panelRefs.current[idx];
    if (!strip || !panel) return;
    strip.scrollTo({
      left: panel.offsetLeft - strip.offsetLeft,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  };

  const hideTip = () => {
    if (tipRef.current) tipRef.current.style.display = 'none';
    svgRefs.current.forEach((svg) => {
      const cross = svg.querySelector<SVGGElement>('.wg-cross');
      if (cross) cross.style.display = 'none';
    });
  };

  // A touch tap's pointer leaves the strip the moment the finger lifts,
  // so pointerleave must not dismiss the tooltip (see below) — instead
  // a tap outside the graph or a page scroll does, mirroring the hour
  // tooltip in Downwind. The tip is position:fixed, so without this it
  // would float over the cards while the page scrolls under it.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.wind-graph')) hideTip();
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', hideTip, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', hideTip);
    };
    // hideTip only touches refs, so it needs no dep; re-binding the
    // listeners per render would churn.
  }, [open]);

  // Tap/hover crosshair + tooltip, fully imperative like the strip
  // tooltip in Downwind: moving across hours never re-renders.
  const onPointer = (day: WindDay) => (e: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current?.moved) return;
    const svg = svgRefs.current.get(day.key);
    const tip = tipRef.current;
    if (!svg || !tip || !day.hours.length) return;
    const rect = svg.getBoundingClientRect();
    const vx = ((e.clientX - rect.left) / rect.width) * geo.w;
    const frac = Math.max(0, Math.min(23.99, ((vx - geo.left) / plotW(geo)) * 24));
    const hour = day.hours.reduce((a, b) =>
      Math.abs(nzDayFraction(b.time) - frac) < Math.abs(nzDayFraction(a.time) - frac) ? b : a, day.hours[0]);
    const cross = svg.querySelector<SVGGElement>('.wg-cross');
    if (cross) {
      cross.style.display = '';
      const x = xFor(hour.time, geo);
      const line = cross.querySelector('.wg-cross-line');
      line?.setAttribute('x1', String(x)); line?.setAttribute('x2', String(x));
      const dots = cross.querySelectorAll('circle');
      config.dots(hour).forEach((v, i) => {
        dots[i]?.setAttribute('cx', String(x));
        dots[i]?.setAttribute('cy', String(yFor(v, axisMax, geo)));
      });
    }
    tip.innerHTML = config.tooltip(day, hour);
    tip.style.display = 'block';
    const cx = Math.min(Math.max(e.clientX, 84), Math.max(84, window.innerWidth - 84));
    const top = e.clientY - tip.offsetHeight - 14 >= 8
      ? e.clientY - tip.offsetHeight - 14 : e.clientY + 16;
    tip.style.transform = `translate(${cx}px, ${top}px) translate(-50%, 0)`;
  };

  // Desktop drag-to-scroll (touch/trackpad already scroll natively).
  const onDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !stripRef.current) return;
    dragRef.current = { x: e.clientX, left: stripRef.current.scrollLeft, moved: false };
  };
  const onDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current, strip = stripRef.current;
    if (!drag || !strip) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 4) { drag.moved = true; hideTip(); }
    if (drag.moved) strip.scrollLeft = drag.left - dx;
  };
  const onDragEnd = () => { dragRef.current = null; };

  return (
    <div className={`wind-graph ${config.className}`}>
      <button type="button" className="wg-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <span>{config.title}</span>
        <span className="chevron" aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && days.length > 0 && (
        <div id={panelId} className="wg-body">
          <div className="wg-controls">
            <div className="wg-tabs" role="group" aria-label="Forecast day">
              {days.map((d, i) => (
                <button key={d.key} type="button" className={i === active ? 'active' : ''}
                  aria-pressed={i === active} onClick={() => scrollToDay(i)}>
                  {d.label}
                </button>
              ))}
            </div>
            <div className="wg-arrows">
              <button type="button" aria-label="Previous day" disabled={active === 0}
                onClick={() => scrollToDay(active - 1)}>‹</button>
              <button type="button" aria-label="Next day" disabled={active >= days.length - 1}
                onClick={() => scrollToDay(active + 1)}>›</button>
            </div>
          </div>
          <div ref={stripRef} className="wg-strip" tabIndex={0}
            aria-label={config.stripLabel}
            onScroll={hideTip}
            onPointerDown={onDragStart} onPointerMove={onDragMove}
            onPointerUp={onDragEnd} onPointerCancel={onDragEnd}
            onPointerLeave={(e) => { onDragEnd(); if (e.pointerType === 'mouse') hideTip(); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' && active < days.length - 1) { e.preventDefault(); scrollToDay(active + 1); }
              if (e.key === 'ArrowLeft' && active > 0) { e.preventDefault(); scrollToDay(active - 1); }
            }}>
            {days.map((day, i) => (
              <section key={day.key} className="wg-panel"
                ref={(el) => { panelRefs.current[i] = el; }}
                aria-label={day.label}
                onPointerMove={onPointer(day)} onPointerDown={onPointer(day)}>
                <DayPanel config={config} day={day} axisMax={axisMax} marks={marksByDay.get(day.key) ?? []}
                  isToday={day.key === dayKey(now)} now={now} geo={geo}
                  registerSvg={(key, el) => { if (el) svgRefs.current.set(key, el); else svgRefs.current.delete(key); }} />
              </section>
            ))}
          </div>
          <p className="wg-legend">{config.legend(!!tideStation)}</p>
          <div ref={tipRef} className="wg-tip" style={{ display: 'none' }} />
        </div>
      )}
    </div>
  );
}

const windConfig: GraphConfig = {
  title: 'Wind by hour',
  className: '',
  storageKey: 'foil-spots:wind-graph',
  unit: 'kn',
  gridStep: 10,
  axisMax: axisMaxKn,
  stripLabel: 'Wind by hour, one panel per day. Use left and right arrow keys to change day.',
  legend: (hasTide) => (
    <>
      <span className="wg-key wg-key-wind" /> Wind
      <span className="wg-key wg-key-gust" /> Gusts
      <span className="wg-legend-note">arrows head where the wind blows{hasTide ? ' · ▲▼ tide high/low (LINZ harmonic)' : ''}</span>
    </>
  ),
  summary: (day) => {
    const peak = day.hours.reduce((a, b) => (b.windKn > a.windKn ? b : a), day.hours[0]);
    return peak
      ? `${day.label}: wind up to ${Math.round(peak.windKn)} knots ${compass(peak.windDir)} at ${fmtHour(peak.time)}, gusting ${Math.round(Math.max(...day.hours.map((h) => h.gustKn)))} knots`
      : day.label;
  },
  arrow: (h) => ({ fromDeg: h.windDir, strength: Math.min(1, h.windKn / 30), className: '' }),
  series: (day, { pts, extend, baseY: base }) => {
    const windPts = pts(day, (h) => h.windKn);
    const gustPts = pts(day, (h) => h.gustKn);
    return (
      <>
        {gustPts.length > 0 && <path className="wg-gust-band" d={bandPath(extend(gustPts), extend(windPts))} />}
        {windPts.length > 0 && <path className="wg-wind-area" d={areaPath(extend(windPts), base)} />}
        {gustPts.length > 0 && <path className="wg-gust-line" d={linePath(extend(gustPts))} />}
        {windPts.length > 0 && <path className="wg-wind-line" d={linePath(extend(windPts))} />}
      </>
    );
  },
  dotClasses: ['wg-cross-gust', 'wg-cross-wind'],
  dots: (h) => [h.gustKn, h.windKn],
  tooltip: (day, hour) =>
    `<strong>${day.label} ${fmtHour(hour.time)}</strong><br>` +
    `Wind ${Math.round(hour.windKn)} kn ${compass(hour.windDir)} (${Math.round(hour.windDir)}°)<br>` +
    `Gusting ${Math.round(hour.gustKn)} kn${hour.isDay ? '' : ' · night'}`,
};

const SWELL_LABEL = { primary: 'Swell', secondary: 'Swell 2', wind: 'Wind wave' } as const;

const swellConfig: GraphConfig = {
  title: 'Swell by hour',
  className: 'swell-graph',
  storageKey: 'foil-spots:swell-graph',
  unit: 'ft',
  gridStep: 2,
  axisMax: axisMaxFt,
  stripLabel: 'Swell by hour, one panel per day. Use left and right arrow keys to change day.',
  legend: (hasTide) => (
    <>
      {SWELL_KINDS.map((kind) => (
        <span key={kind} className="wg-legend-item">
          <span className={`wg-key sg-key sg-key-${kind}`} /> {SWELL_LABEL[kind]}
        </span>
      ))}
      <span className="wg-legend-note">stacked heights · arrows head where the swell travels{hasTide ? ' · ▲▼ tide high/low (LINZ harmonic)' : ''}</span>
    </>
  ),
  summary: (day) => {
    const peak = day.hours.reduce((a, b) => (combinedSwellFt(b) > combinedSwellFt(a) ? b : a), day.hours[0]);
    const dom = peak ? dominantSwell(peak) : null;
    if (!peak || !dom || combinedSwellFt(peak) <= 0) return `${day.label}: no swell forecast`;
    return `${day.label}: swell up to ${combinedSwellFt(peak).toFixed(1)} feet ${compass(dom.dir)}` +
      `${periodText(dom.periodS)} at ${fmtHour(peak.time)}`;
  },
  arrow: (h, axisMax) => {
    const dom = dominantSwell(h);
    return dom
      ? { fromDeg: dom.dir, strength: Math.min(1, combinedSwellFt(h) / axisMax), className: `sg-dir-${dom.kind}` }
      : null;
  },
  series: (day, { pts, extend }) => {
    // One band per component between successive cumulative boundaries;
    // a top line per boundary keeps layers readable where a component
    // is thin. Primary at the bottom, wind wave on top.
    const bounds = SWELL_KINDS.map((_, i) => extend(pts(day, (h) => swellStackFt(h)[i])));
    const zero = extend(pts(day, () => 0));
    return (
      <>
        {SWELL_KINDS.map((kind, i) => (
          <path key={`area-${kind}`} className={`sg-area sg-area-${kind}`}
            d={bandPath(bounds[i], i === 0 ? zero : bounds[i - 1])} />
        ))}
        {SWELL_KINDS.map((kind, i) => (
          <path key={`line-${kind}`} className={`sg-line sg-line-${kind}`} d={linePath(bounds[i])} />
        ))}
      </>
    );
  },
  dotClasses: ['sg-cross sg-cross-wind', 'sg-cross sg-cross-secondary', 'sg-cross sg-cross-primary'],
  dots: (h) => { const s = swellStackFt(h); return [s[2], s[1], s[0]]; },
  tooltip: (day, hour) => {
    const lines = SWELL_KINDS.flatMap((kind) => {
      const c = swellComponent(hour, kind);
      return c
        ? [`${SWELL_LABEL[kind]} ${ft(c.heightM)} ${compass(c.dir)} (${Math.round(c.dir)}°)${periodText(c.periodS)}`]
        : [];
    });
    return `<strong>${day.label} ${fmtHour(hour.time)}</strong><br>` +
      (lines.length ? `${lines.join('<br>')}<br>` : 'No swell components<br>') +
      `Combined ${combinedSwellFt(hour).toFixed(1)} ft${hour.isDay ? '' : ' · night'}`;
  },
};

export default function WindGraph({ hours, defaultOpen = false, tideStation }: {
  hours: Hour[]; defaultOpen?: boolean; tideStation: import('./tide').TideStation | null;
}) {
  return <HourGraph config={windConfig} hours={hours} defaultOpen={defaultOpen} tideStation={tideStation} />;
}

export function SwellGraph({ hours, defaultOpen = false, tideStation }: {
  hours: Hour[]; defaultOpen?: boolean; tideStation: import('./tide').TideStation | null;
}) {
  return <HourGraph config={swellConfig} hours={hours} defaultOpen={defaultOpen} tideStation={tideStation} />;
}
