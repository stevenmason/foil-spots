// Live harbour actuals from Windicator's raw Potsum JSON
// (https://windicator.app/potsum-latest.json), verified live
// 21 Dec 2026: { "potsum-live-fetch": { Wind, Gust, Direction,
// Timestamp, TugBerth*, Berth8*, Velocity, FlowDirection, ... } }
// with every value a display string ("23 knts", "257° WSW").
//
// This is an undocumented endpoint (permission not yet asked), so
// everything here fails silent: any shape/range surprise returns
// null and the Weather card renders exactly as before. Display
// only — actuals never feed scores or verdicts.
//
// Honesty rules, from Windicator's own docs: a 0/0 wind/gust pair
// is a dead/no-data station (never calm), and their UI swaps in
// Open-Meteo forecast once Potsum is >20 min old. We deliberately
// do the opposite: raw live JSON only, stale data labelled stale,
// dead stations marked unavailable, forecast never dressed as an
// observation.

export interface ActualStation {
  id: 'a-beacon' | 'pilot-bay' | 'crane-6';
  label: string;
  windKn: number;
  gustKn: number;
  dirDeg: number; // degrees from, like the forecast
}

export interface Actuals {
  observedAt: Date;
  ageMin: number;
  stale: boolean; // source older than STALE_AFTER_MIN
  stations: ActualStation[]; // valid stations only, display order
  unavailable: string[]; // labels of dead/invalid stations
  current: { kn: number; flow: 'incoming' | 'outgoing' } | null;
  predictedCurrentKn: number | null;
  sea: { sigWaveM: number | null; maxWaveM: number | null; meanPeriodS: number | null };
  tideM: number | null;
  harbourTideM: number | null;
  airTempC: number | null;
  waterTempC: number | null;
}

// Windicator's own live/forecast boundary. Past it we keep showing
// the reading, greyed and labelled stale, until it is so old that
// showing it at all would mislead — then it hides (fail silent).
export const STALE_AFTER_MIN = 20;
export const HIDE_AFTER_MIN = 120;
// A timestamp this far in the future is a parse/clock error, not
// fresh data. Small future skew (source clock ahead) is tolerated
// and clamped to age 0.
const FUTURE_TOLERANCE_MIN = 10;

// Sanity ranges. Tauranga harbour wind above 80 kn sustained /
// 100 kn gust, or entrance current above 6 kn, is an OCR/parse
// error until proven otherwise — drop that station, not the page.
const MAX_WIND_KN = 80;
const MAX_GUST_KN = 100;
const MAX_CURRENT_KN = 6;

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
  'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

// "23 knts" / "2.5 knts" / 23 → 23. Anything else (null, "—", "23
// mph", objects) is null: guessing units would fake a reading.
function parseKn(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(?:knts|knots|kn)?\s*$/i.exec(value);
  return m ? Number(m[1]) : null;
}

// "257° WSW" / "257" / 257 → 257. When a compass suffix is present
// it must roughly agree with the degrees (within one 22.5° point);
// a mismatch means one of the two was misread, and either could be
// the wrong one, so the station is dropped rather than guessed.
function parseDirection(value: unknown): number | null {
  let deg: number;
  let suffix: string | null = null;
  if (typeof value === 'number' && Number.isFinite(value)) {
    deg = value;
  } else if (typeof value === 'string') {
    const m = /^\s*(-?\d+(?:\.\d+)?)\s*°?\s*([A-Z]{1,3})?\s*$/i.exec(value);
    if (!m) return null;
    deg = Number(m[1]);
    suffix = m[2]?.toUpperCase() ?? null;
  } else {
    return null;
  }
  if (deg < 0 || deg > 360) return null;
  deg = deg % 360;
  if (suffix) {
    const idx = COMPASS.indexOf(suffix);
    if (idx < 0) return null;
    const diff = Math.abs(((deg - idx * 22.5 + 540) % 360) - 180);
    if (diff > 22.5) return null;
  }
  return deg;
}

// "21/12/2026 22:13" is Tauranga local time with no offset. Convert
// via Intl so NZST/NZDT is handled on any device timezone: guess
// UTC, read back what that instant is in Pacific/Auckland, shift by
// the difference (twice, so a guess landing across a DST boundary
// still converges). Impossible dates (31/02) are rejected by
// round-tripping the components.
const nzPartsFmt = new Intl.DateTimeFormat('en-NZ', {
  timeZone: 'Pacific/Auckland', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export function parseNzTimestamp(value: unknown): Date | null {
  if (typeof value !== 'string') return null;
  const m = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/.exec(value);
  if (!m) return null;
  const [day, month, year, hour, minute, second] =
    [m[1], m[2], m[3], m[4], m[5], m[6] ?? '0'].map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const wanted = Date.UTC(year, month - 1, day, hour, minute, second);
  // Reject overflow dates Date.UTC would silently roll over.
  const check = new Date(wanted);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day) {
    return null;
  }
  let utc = wanted;
  for (let i = 0; i < 2; i++) {
    const parts = Object.fromEntries(
      nzPartsFmt.formatToParts(new Date(utc)).map((p) => [p.type, p.value]));
    const asNz = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour) % 24, Number(parts.minute), Number(parts.second));
    utc += wanted - asNz;
  }
  return new Date(utc);
}

interface StationSpec {
  id: ActualStation['id'];
  label: string;
  wind: string;
  gust: string;
  direction: string;
}

const STATIONS: StationSpec[] = [
  { id: 'a-beacon', label: 'A Beacon', wind: 'Wind', gust: 'Gust', direction: 'Direction' },
  { id: 'pilot-bay', label: 'Pilot Bay (Tug Berth)', wind: 'TugBerthWind', gust: 'TugBerthGust', direction: 'TugBerthDirection' },
  { id: 'crane-6', label: 'Crane 6 (Berth 8)', wind: 'Berth8Wind', gust: 'Berth8Gust', direction: 'Berth8Direction' },
];

function parseStation(
  spec: StationSpec, src: Record<string, unknown>,
): ActualStation | null {
  const windKn = parseKn(src[spec.wind]);
  const gustKn = parseKn(src[spec.gust]);
  const dirDeg = parseDirection(src[spec.direction]);
  if (windKn === null || gustKn === null || dirDeg === null) return null;
  // 0/0 is Windicator's dead/no-data marker, never calm.
  if (windKn === 0 && gustKn === 0) return null;
  if (windKn < 0 || windKn > MAX_WIND_KN || gustKn < 0 || gustKn > MAX_GUST_KN) return null;
  // A gust well below the sustained wind is a misread digit.
  // Within 1 kn is rounding/averaging, shown as gust = wind.
  if (gustKn < windKn - 1) return null;
  return {
    id: spec.id, label: spec.label,
    windKn, gustKn: Math.max(gustKn, windKn), dirDeg,
  };
}

// Entrance current: Velocity + FlowDirection. Only shown when both
// agree and are in range — a negative velocity, an unknown flow
// word, or >6 kn drops the current line, nothing else.
function parseCurrent(src: Record<string, unknown>): Actuals['current'] {
  const kn = parseKn(src.Velocity);
  const flowRaw = typeof src.FlowDirection === 'string'
    ? src.FlowDirection.trim().toLowerCase() : '';
  const flow = flowRaw === 'incoming' || flowRaw === 'outgoing' ? flowRaw : null;
  if (kn === null || flow === null || kn < 0 || kn > MAX_CURRENT_KN) return null;
  return { kn, flow };
}

export function parseActuals(payload: unknown, now: Date = new Date()): Actuals | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const src = (payload as Record<string, unknown>)['potsum-live-fetch'];
  if (typeof src !== 'object' || src === null) return null;
  const record = src as Record<string, unknown>;

  const observedAt = parseNzTimestamp(record.Timestamp);
  if (!observedAt) return null;
  const ageMin = (now.getTime() - observedAt.getTime()) / 60_000;
  if (ageMin < -FUTURE_TOLERANCE_MIN || ageMin > HIDE_AFTER_MIN) return null;

  const stations: ActualStation[] = [];
  const unavailable: string[] = [];
  for (const spec of STATIONS) {
    const station = parseStation(spec, record);
    if (station) stations.push(station);
    else unavailable.push(spec.label);
  }

  return {
    observedAt,
    ageMin: Math.max(0, ageMin),
    stale: ageMin > STALE_AFTER_MIN,
    stations,
    unavailable,
    current: parseCurrent(record),
    predictedCurrentKn: ranged(parseKn(record.PredictedVelocity), 0, MAX_CURRENT_KN),
    sea: {
      sigWaveM: ranged(parseUnit(record.SigWaveHeight, 'm'), 0, 8),
      maxWaveM: ranged(parseUnit(record.MaxWaveHeight, 'm'), 0, 12),
      meanPeriodS: ranged(parseUnit(record.MeanPeriod, 's'), 0, 30),
    },
    tideM: ranged(parseUnit(record.Tide, 'm'), -2, 4),
    harbourTideM: ranged(parseUnit(record.HarbourTide, 'm'), -2, 4),
    airTempC: ranged(parseUnit(record.AirTemp, '°C'), -10, 45),
    waterTempC: ranged(parseUnit(record.WaterTemp, '°C'), 0, 35),
  };
}

function parseUnit(value: unknown, unit: string): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const esc = unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = new RegExp(`^\\s*(-?\\d+(?:\\.\\d+)?)\\s*(?:${esc})?\\s*$`, 'i').exec(value);
  return m ? Number(m[1]) : null;
}

function ranged(v: number | null, lo: number, hi: number): number | null {
  return v !== null && v >= lo && v <= hi ? v : null;
}

export const ACTUALS_URL = 'https://www.windicator.app/potsum-latest.json';

// Fetched only when the user opens the card — never on page load.
export async function fetchActuals(now: Date = new Date()): Promise<Actuals> {
  const res = await fetch(ACTUALS_URL, {
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Live readings request failed (${res.status})`);
  const parsed = parseActuals(await res.json(), now);
  if (!parsed) throw new Error('Live readings were unavailable or out of date');
  return parsed;
}
