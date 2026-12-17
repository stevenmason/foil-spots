import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { fetchForecast, type Hour } from './weather';
import { light } from './scoring';

// Pump foil / dock start spots around Tauranga (Steven's map, Dec 2026).
// All work best in no/little wind; mid wind from a good direction can
// still rate well, very high wind rates low everywhere.
interface Spot {
  name: string; lat: number; lng: number; notes: string;
  // Wind directions (from, degrees) that shelter/help; empty = any.
  goodWind?: [number, number][];
  badWind?: [number, number][];
  tide: 'high-best' | 'high-only' | 'any';
}
const SPOTS: Spot[] = [
  { name: 'Tauranga Marina', lat: -37.673862, lng: 176.1775893, tide: 'high-best',
    badWind: [[225, 315]],
    notes: 'Well sheltered spot on non-westerly wind. Works on any tide, 1 hour either side of high is best. Start from the long dock wrapping the marina.' },
  { name: 'Tauranga Strand', lat: -37.682666, lng: 176.171151, tide: 'high-best',
    goodWind: [[225, 315]],
    notes: 'Beginner friendly dock start. Best on westerly wind and slack tide; 1 hour either side of high best, low works but water can be murky. Busy in summer with people jumping off the wharf. Four wharfs to foil between.' },
  { name: 'Salisbury Wharf', lat: -37.6402702, lng: 176.1809562, tide: 'high-only',
    goodWind: [[45, 135]],
    notes: 'Best at high tide, too shallow at low. Drop start works best, difficult for beginners. Best on easterly wind. Very busy with kids swimming in summer.' },
  { name: 'Leisure Island Rock Start', lat: -37.6313901, lng: 176.1840826, tide: 'any',
    badWind: [[315, 405]],
    notes: 'Very difficult start, difficulty changes with tide; spots on both sides of the island. Fun during small swell. Non-northerly wind best. Any tide, change which rock you start from.' },
  { name: 'Sulphur Point Boat Ramp', lat: -37.6707459, lng: 176.1644089, tide: 'high-best',
    badWind: [[270, 405]],
    notes: 'Best on slack tide as tide rips through here; high best for water clarity. Best on non north/west wind.' },
];

function inRanges(dir: number, ranges?: [number, number][]) {
  if (!ranges) return false;
  return ranges.some(([a, b]) => { const d = dir < a && b > 360 ? dir + 360 : dir; return d >= a && d <= b; });
}

export function scoreSpot(spot: Spot, h: Hour): number {
  // Calm is king: full marks to ~5 kn, fading through mid wind,
  // poor in very high wind.
  let score = h.windKn <= 5 ? 100
    : h.windKn <= 12 ? 100 - (h.windKn - 5) * 4
    : h.windKn <= 20 ? 72 - (h.windKn - 12) * 4
    : Math.max(5, 40 - (h.windKn - 20) * 3);
  // Mid wind from a good direction helps (shelter/assist); bad direction hurts.
  if (h.windKn > 5) {
    if (inRanges(h.windDir, spot.goodWind)) score += 12;
    if (inRanges(h.windDir, spot.badWind)) score -= 18;
  }
  // Tide: near high best; high-only spots are unusable near low.
  const sinceHigh = h.hoursSinceHigh, sinceLow = h.hoursSinceLow;
  const nearHigh = sinceHigh <= 1 || sinceLow >= 5;
  const nearLow = sinceLow <= 1 || sinceHigh >= 5;
  if (spot.tide === 'high-only' && nearLow) score = Math.min(score, 15);
  else if (spot.tide !== 'any') score += nearHigh ? 5 : nearLow ? -12 : 0;
  return Math.max(0, Math.min(100, Math.round(score)));
}

const fmtHour = (d: Date) => new Intl.DateTimeFormat('en-NZ', { hour: 'numeric', hourCycle: 'h12', timeZone: 'Pacific/Auckland' }).format(d).toLowerCase().replace(' ', '');

export default function Pump() {
  const forecast = useQuery({ queryKey: ['forecast'], queryFn: fetchForecast, staleTime: 30 * 60_000 });
  const hours = forecast.data?.harbour ?? [];
  const now = Date.now();
  const upcoming = hours.filter((h) => h.time.getTime() + 3600_000 > now);
  const current = upcoming[0];
  return (
    <main>
      <p className="crumbs"><Link to="/">Foil Spots</Link> / <Link to="/tauranga">Tauranga</Link> / Dock start / pump foil</p>
      <h1>Tauranga Dock Start / Pump Foil</h1>
      <p className="current">Best in no or little wind. Mid wind from a good direction can still work; very high wind rates low everywhere.</p>
      {forecast.isLoading && <p>Loading forecast…</p>}
      {forecast.isError && <p className="error">Couldn't load forecast.</p>}
      <div className="card-grid">
        {SPOTS.map((spot) => {
          const scored = upcoming.map((h) => ({ h, score: scoreSpot(spot, h) }));
          const nowScore = current ? scoreSpot(spot, current) : 0;
          const bestToday = scored.filter(({ h }) => h.isDay && h.time.getDate() === new Date().getDate())
            .sort((a, b) => b.score - a.score)[0];
          return (
            <article className="card" key={spot.name}>
              <div className="card-head">
                <h2>{spot.name}</h2>
                <span className={`pill ${light(nowScore)}`}>{nowScore}<small>{nowScore >= 70 ? 'ON' : nowScore >= 40 ? 'MARGINAL' : 'OFF'}</small></span>
              </div>
              <p className="meta">
                Now {current ? `${Math.round(current.windKn)} kn` : '—'}
                {bestToday ? ` · best today ${fmtHour(bestToday.h.time)} (${bestToday.score})` : ''}
                {' · '}<a href={`https://www.google.com/maps?q=${spot.lat},${spot.lng}`} target="_blank" rel="noreferrer">Map ↗</a>
              </p>
              <div className="strip" aria-label="Next 24 hours">
                {scored.slice(0, 24).map(({ h, score }) => (
                  <span key={h.time.getTime()} className={`cell ${light(score)}${h.isDay ? '' : ' night'}`}
                    title={`${fmtHour(h.time)} · ${Math.round(h.windKn)} kn · score ${score}`} />
                ))}
              </div>
              <p className="detail">{spot.notes}</p>
            </article>
          );
        })}
      </div>
      <footer>Forecast data by <a href="https://open-meteo.com">Open-Meteo</a> (CC BY 4.0; free tier is non-commercial). Tide timing is modelled, not official LINZ predictions. Scores are estimates — check depth and other water users before starting.</footer>
    </main>
  );
}
