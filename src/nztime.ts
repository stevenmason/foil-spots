// NZ time helpers, shared by every page so "today", day labels and
// hour formatting can't drift between Runs, Spots, Weather and the
// graphs (each used to carry its own Intl formatters and day-key
// logic). All dates are Pacific/Auckland: "today" is Tauranga's today
// even on a device in another timezone.

export const NZ_TZ = 'Pacific/Auckland';
export const HOUR_MS = 3600_000;

const dateFmt = new Intl.DateTimeFormat('en-NZ', {
  year: 'numeric', month: '2-digit', day: '2-digit', timeZone: NZ_TZ,
});
const hourFmt = new Intl.DateTimeFormat('en-NZ', {
  hour: 'numeric', hour12: true, timeZone: NZ_TZ,
});
export const clockFmt = new Intl.DateTimeFormat('en-NZ', {
  hour: 'numeric', minute: '2-digit', hour12: true, timeZone: NZ_TZ,
});
const nzHourFmt = new Intl.DateTimeFormat('en-NZ', {
  hour: 'numeric', hourCycle: 'h23', timeZone: NZ_TZ,
});
const nzMinuteFmt = new Intl.DateTimeFormat('en-NZ', {
  minute: 'numeric', timeZone: NZ_TZ,
});
// "Mon, 21 Dec" — full day label for verdicts/cards.
export const dayFmt = new Intl.DateTimeFormat('en-NZ', {
  weekday: 'short', day: 'numeric', month: 'short', timeZone: NZ_TZ,
});
// "Mon 21" — fits the narrow strip label column on phones, where the
// full label overflowed and was clipped by the cells.
export const compactDayFmt = new Intl.DateTimeFormat('en-NZ', {
  weekday: 'short', day: 'numeric', timeZone: NZ_TZ,
});

// NZ calendar-day key (YYYY-MM-DD). Cached by timestamp: sort/verdict
// logic calls this per forecast hour per card, and Intl formatToParts
// is far too slow for that (~1,000 calls a render). Forecast hours
// repeat across runs, so hit rate is high.
const dayKeyCache = new Map<number, string>();
export function dayKey(d: Date): string {
  const t = d.getTime();
  let key = dayKeyCache.get(t);
  if (!key) {
    const parts = Object.fromEntries(dateFmt.formatToParts(d).map((x) => [x.type, x.value]));
    key = `${parts.year}-${parts.month}-${parts.day}`;
    if (dayKeyCache.size > 512) dayKeyCache.clear();
    dayKeyCache.set(t, key);
  }
  return key;
}

// Tomorrow's day key relative to `now`. Calendar arithmetic on the
// key, not now + 24h: that lands on the wrong date late in the
// evening before a DST transition (a 23h day).
export function tomorrowKey(now: number): string {
  const [y, m, dd] = dayKey(new Date(now)).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, dd + 1)).toISOString().slice(0, 10);
}

// "Today" / "Tomorrow" / "Mon, 21 Dec".
export function fmtDayLabel(d: Date): string {
  const key = dayKey(d);
  if (key === dayKey(new Date())) return 'Today';
  if (key === tomorrowKey(Date.now())) return 'Tomorrow';
  return dayFmt.format(d);
}

// "11am" — compact hour for windows, strips and tooltips.
export const fmtHour = (d: Date): string =>
  hourFmt.format(d).replace(' ', '').toLowerCase();

// "9:30pm" — clock time for updated-at lines.
export const fmtClock = (d: Date): string =>
  clockFmt.format(d).replace(' ', '').toLowerCase();

// "11am–1pm", peak-anchored when the near-peak window runs long
// ("10am–9pm · peak 4pm"): a whole-day plateau window otherwise
// reads as placeholder data and gives no timing help. Short
// windows need no anchor — the peak is most of the window.
export function fmtWindowRange(start: Date, endExclusive: Date, peak: Date): string {
  const range = `${fmtHour(start)}–${fmtHour(endExclusive)}`;
  return endExclusive.getTime() - start.getTime() > 3 * HOUR_MS
    ? `${range} · peak ${fmtHour(peak)}` : range;
}

export const nzHour = (d: Date): number => Number(nzHourFmt.format(d)) % 24;
export const nzMinutes = (d: Date): number => Number(nzMinuteFmt.format(d));

// Clock position within the NZ day, 0–24. On the autumn DST fall-back
// the repeated hour maps to the same x twice; graph lines just double
// back over one hour slot rather than shifting the whole day.
export const nzDayFraction = (d: Date): number => nzHour(d) + nzMinutes(d) / 60;
