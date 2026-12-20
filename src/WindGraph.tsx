import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Hour } from './weather';
import {
  areaPath, axisMaxKn, groupWindDays, linePath, nzDayFraction, nzDayKey,
  tideExtrema, type WindDay,
} from './windgraph';

// Wind-by-hour graph for the Right-now overview (shared by Downwind and
// Dock start): sustained wind as a filled area, gusts as a line above
// it with the gap shaded — the gap is the gustiness story. One panel
// per day in a scroll-snap strip so days flick/swipe like Windy, on
// one fixed y-scale so the comparison stays honest. Custom SVG, no
// chart package: token colours, viewBox scaling, pure path helpers in
// windgraph.ts. Hidable, collapsed by default, choice remembered.

// Two geometries: one viewBox for both would shrink axis text to ~5px
// on a phone (720 units into ~290px) or balloon it on desktop. The
// phone box is narrower/taller so text lands near its CSS size.
interface Geo { w: number; h: number; left: number; right: number; top: number; bottom: number }
const GEO_DESKTOP: Geo = { w: 720, h: 244, left: 36, right: 12, top: 34, bottom: 44 };
const GEO_PHONE: Geo = { w: 380, h: 264, left: 32, right: 8, top: 34, bottom: 44 };
const plotW = (g: Geo) => g.w - g.left - g.right;
const plotH = (g: Geo) => g.h - g.top - g.bottom;
const baseY = (g: Geo) => g.top + plotH(g);

const hourFmt = new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', hour12: true, timeZone: 'Pacific/Auckland' });
const fmtHour = (d: Date) => hourFmt.format(d).replace(' ', '').toLowerCase();
const compass = (deg: number) =>
  ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][
    Math.round((((deg % 360) + 360) % 360) / 22.5) % 16
  ];

const xFor = (d: Date, g: Geo) => g.left + (nzDayFraction(d) / 24) * plotW(g);
const yFor = (kn: number, axisMax: number, g: Geo) =>
  baseY(g) - (Math.min(kn, axisMax) / axisMax) * plotH(g);

function DayPanel({ day, axisMax, marks, isToday, now, geo, registerSvg }: {
  day: WindDay;
  geo: Geo;
  axisMax: number;
  marks: { time: Date; type: 'high' | 'low' }[];
  isToday: boolean;
  now: Date;
  registerSvg: (key: string, el: SVGSVGElement | null) => void;
}) {
  const LEFT = geo.left, TOP = geo.top, PLOT_W = plotW(geo), PLOT_H = plotH(geo), BASE_Y = baseY(geo);
  const pts = (pick: (h: Hour) => number) =>
    day.hours.map((h) => ({ x: xFor(h.time, geo), y: yFor(pick(h), axisMax, geo) }));
  const windPts = pts((h) => h.windKn);
  const gustPts = pts((h) => h.gustKn);
  // Extend both series flat to midnight so the fill reaches the edge
  // instead of dropping at the 11pm point.
  const extend = (p: { x: number; y: number }[]) =>
    p.length ? [...p, { x: LEFT + PLOT_W, y: p[p.length - 1].y }] : p;
  const gustBand = gustPts.length
    ? `${linePath(extend(gustPts))} ${[...extend(windPts)].reverse().map((p) => `L${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')} Z`
    : '';
  // Contiguous night runs (is_day), each hour spanning to the next.
  const nightRects: { x: number; w: number }[] = [];
  for (const h of day.hours) {
    if (h.isDay) continue;
    const x = xFor(h.time, geo), w = PLOT_W / 24;
    const prev = nightRects[nightRects.length - 1];
    if (prev && Math.abs(prev.x + prev.w - x) < 1) prev.w += w;
    else nightRects.push({ x, w });
  }
  const peak = day.hours.reduce((a, b) => (b.windKn > a.windKn ? b : a), day.hours[0]);
  const summary = peak
    ? `${day.label}: wind up to ${Math.round(peak.windKn)} knots ${compass(peak.windDir)} at ${fmtHour(peak.time)}, gusting ${Math.round(Math.max(...day.hours.map((h) => h.gustKn)))} knots`
    : day.label;
  return (
    <svg ref={(el) => registerSvg(day.key, el)} className="wg-svg" viewBox={`0 0 ${geo.w} ${geo.h}`}
      role="img" aria-label={summary} data-day={day.key}>
      {nightRects.map((r, i) => (
        <rect key={i} className="wg-night" x={r.x} y={TOP - 14} width={r.w} height={PLOT_H + 14} />
      ))}
      {Array.from({ length: axisMax / 10 + 1 }, (_, i) => i * 10).map((kn) => (
        <g key={kn}>
          <line className="wg-grid" x1={LEFT} x2={LEFT + PLOT_W} y1={yFor(kn, axisMax, geo)} y2={yFor(kn, axisMax, geo)} />
          <text className="wg-axis" x={LEFT - 6} y={yFor(kn, axisMax, geo) + 4} textAnchor="end">{kn}</text>
        </g>
      ))}
      <text className="wg-axis wg-unit" x={LEFT - 6} y={TOP - 22} textAnchor="end">kn</text>
      {gustBand && <path className="wg-gust-band" d={gustBand} />}
      {windPts.length > 0 && <path className="wg-wind-area" d={areaPath(extend(windPts), BASE_Y)} />}
      {gustPts.length > 0 && <path className="wg-gust-line" d={linePath(extend(gustPts))} />}
      {windPts.length > 0 && <path className="wg-wind-line" d={linePath(extend(windPts))} />}
      {/* Direction arrows every 3h, pointing where the wind heads
          (from + 180), sized/faded by strength like the KPI arrows. */}
      {day.hours.filter((h) => { const hr = Math.round(nzDayFraction(h.time)); return hr % 3 === 0 && hr > 0; }).map((h) => {
        const scale = 0.7 + Math.min(1, h.windKn / 30) * 0.55;
        return (
          <g key={h.time.getTime()} className="wg-dir"
            transform={`translate(${xFor(h.time, geo)},${TOP - 22}) rotate(${(h.windDir + 180) % 360}) scale(${scale})`}
            opacity={0.55 + Math.min(1, h.windKn / 30) * 0.45}>
            <path d="M0,-9 L4.5,4 L0,1.5 L-4.5,4 Z" />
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
        <circle className="wg-cross-gust" r={4} />
        <circle className="wg-cross-wind" r={4} />
      </g>
    </svg>
  );
}

export default function WindGraph({ hours, defaultOpen = false }: { hours: Hour[]; defaultOpen?: boolean }) {
  // On the Weather tab the graph is the point of the page, so it starts
  // expanded regardless of the remembered list-view preference; the
  // toggle still hides it for this visit.
  const [open, setOpen] = useState(() => {
    if (defaultOpen) return true;
    try { return localStorage.getItem('foil-spots:wind-graph') === 'open'; } catch { return false; }
  });
  const toggle = () => {
    setOpen((prev) => {
      try { localStorage.setItem('foil-spots:wind-graph', prev ? 'closed' : 'open'); } catch { /* private mode */ }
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
  const now = useMemo(() => new Date(), [open]);
  const days = useMemo(() => (open ? groupWindDays(hours, now) : []), [hours, now, open]);
  const axisMax = useMemo(() => axisMaxKn(days), [days]);
  const marksByDay = useMemo(() => {
    const map = new Map<string, { time: Date; type: 'high' | 'low' }[]>();
    if (open) for (const m of tideExtrema(hours)) {
      const key = nzDayKey(m.time);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(m);
    }
    return map;
  }, [hours, open]);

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
    // hideTip only touches refs; re-binding per render would churn.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
      const gust = cross.querySelector('.wg-cross-gust');
      gust?.setAttribute('cx', String(x)); gust?.setAttribute('cy', String(yFor(hour.gustKn, axisMax, geo)));
      const wind = cross.querySelector('.wg-cross-wind');
      wind?.setAttribute('cx', String(x)); wind?.setAttribute('cy', String(yFor(hour.windKn, axisMax, geo)));
    }
    tip.innerHTML = `<strong>${day.label} ${fmtHour(hour.time)}</strong><br>` +
      `Wind ${Math.round(hour.windKn)} kn ${compass(hour.windDir)} (${Math.round(hour.windDir)}°)<br>` +
      `Gusting ${Math.round(hour.gustKn)} kn${hour.isDay ? '' : ' · night'}`;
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
    <div className="wind-graph">
      <button type="button" className="wg-toggle" aria-expanded={open} aria-controls={panelId} onClick={toggle}>
        <span>Wind by hour</span>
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
            aria-label="Wind by hour, one panel per day. Use left and right arrow keys to change day."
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
                <DayPanel day={day} axisMax={axisMax} marks={marksByDay.get(day.key) ?? []}
                  isToday={day.key === nzDayKey(now)} now={now} geo={geo}
                  registerSvg={(key, el) => { if (el) svgRefs.current.set(key, el); else svgRefs.current.delete(key); }} />
              </section>
            ))}
          </div>
          <p className="wg-legend">
            <span className="wg-key wg-key-wind" /> Wind
            <span className="wg-key wg-key-gust" /> Gusts
            <span className="wg-legend-note">arrows head where the wind blows · ▲▼ modelled tide high/low</span>
          </p>
          <div ref={tipRef} className="wg-tip" style={{ display: 'none' }} />
        </div>
      )}
    </div>
  );
}
