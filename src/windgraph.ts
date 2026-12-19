// Pure helpers for the wind-by-hour graph (WindGraph.tsx): day grouping,
// axis scale, SVG paths and tide extrema. Kept React-free so the maths
// can be probed directly, like scoring.
import type { Hour } from './weather';

const nzDateFmt = new Intl.DateTimeFormat('en-NZ', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Pacific/Auckland',
});
const nzHourFmt = new Intl.DateTimeFormat('en-NZ', {
  hour: 'numeric', hourCycle: 'h23', timeZone: 'Pacific/Auckland',
});
const nzMinuteFmt = new Intl.DateTimeFormat('en-NZ', {
  minute: 'numeric', timeZone: 'Pacific/Auckland',
});
const dayLabelFmt = new Intl.DateTimeFormat('en-NZ', {
  weekday: 'short', day: 'numeric', timeZone: 'Pacific/Auckland',
});

// NZ calendar-day key (YYYY-MM-DD), so "today" is Tauranga's today even
// on a device in another timezone (same approach as Downwind/Pump).
export function nzDayKey(d: Date): string {
  const parts = Object.fromEntries(nzDateFmt.formatToParts(d).map((x) => [x.type, x.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Clock position within the NZ day, 0–24. On the autumn DST fall-back
// the repeated hour maps to the same x twice; the line just doubles
// back over one hour slot rather than shifting the whole day.
export function nzDayFraction(d: Date): number {
  return (Number(nzHourFmt.format(d)) % 24) + Number(nzMinuteFmt.format(d)) / 60;
}

export interface WindDay {
  key: string;
  label: string; // "Today" / "Tomorrow" / "Mon 22"
  hours: Hour[]; // that NZ calendar day, time order
}

// Today onward, at most `maxDays` panels. The forecast carries a past
// day (for tide extrema / strip context) that must not become a panel,
// and the full today is kept — past hours give the curve its shape and
// the now-marker something to sit on.
export function groupWindDays(hours: Hour[], now: Date, maxDays = 4): WindDay[] {
  const todayKey = nzDayKey(now);
  const [y, m, dd] = todayKey.split('-').map(Number);
  const tomorrowKey = new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
  const byKey = new Map<string, Hour[]>();
  for (const h of [...hours].sort((a, b) => a.time.getTime() - b.time.getTime())) {
    const key = nzDayKey(h.time);
    if (key < todayKey) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key)!.push(h);
  }
  return [...byKey.entries()].slice(0, maxDays).map(([key, dayHours]) => ({
    key,
    label: key === todayKey ? 'Today' : key === tomorrowKey ? 'Tomorrow' : dayLabelFmt.format(dayHours[0].time),
    hours: dayHours,
  }));
}

// One fixed scale for every day panel so flicking between days compares
// honestly: 0–30 kn normally, stepping up in 10s only when a gust in
// the shown days would clip. Per-day auto-scaling would make a calm
// day look like a blow.
export function axisMaxKn(days: WindDay[]): number {
  const peak = Math.max(0, ...days.flatMap((d) => d.hours.map((h) => Math.max(h.windKn, h.gustKn))));
  return Math.max(30, Math.ceil(peak / 10) * 10);
}

export interface Pt { x: number; y: number }

// Straight segments between hourly points: smoothing splines can
// overshoot and invent peaks the forecast never said.
export function linePath(points: Pt[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

// Filled area under a line, closed along the baseline. The caller
// extends the last point to the right edge first if it wants the fill
// to reach midnight.
export function areaPath(points: Pt[], baseY: number): string {
  if (!points.length) return '';
  const last = points[points.length - 1];
  return `${linePath(points)} L${last.x.toFixed(1)},${baseY.toFixed(1)} L${points[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;
}

export interface TideMark { time: Date; type: 'high' | 'low' }

// High/low turning points from modelled sea level, detected over the
// full series (neighbours outside the shown days still count) with the
// same plateau rule as weather.ts. Flat/absent sea level (all zeros
// when marine data is missing) yields no marks rather than fake tides.
export function tideExtrema(hours: Hour[]): TideMark[] {
  const sorted = [...hours].sort((a, b) => a.time.getTime() - b.time.getTime());
  const sea = sorted.map((h) => h.seaLevelM);
  if (!sea.some((v) => v !== 0)) return [];
  const marks: TideMark[] = [];
  for (let i = 1; i < sea.length - 1; i++) {
    if (sea[i] >= sea[i - 1] && sea[i] > sea[i + 1]) marks.push({ time: sorted[i].time, type: 'high' });
    else if (sea[i] <= sea[i - 1] && sea[i] < sea[i + 1]) marks.push({ time: sorted[i].time, type: 'low' });
  }
  return marks;
}
