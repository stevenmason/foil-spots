# Tauranga Downwind Runs

Standalone React + TypeScript (Vite) app scoring Tauranga downwind foil runs
against free forecast data. No backend needed — the browser calls Open-Meteo
directly.

## Run it

```bash
npm install
npm run dev      # local dev server
npm run build    # production build into dist/ (deploy anywhere static)
```

## How it works

- `src/runs.ts` — the 14 runs from the Tauranga DW Spot Guide, each with wind
  window, optimal angle, minimum wind, and tide preference/offset.
- `src/weather.ts` — fetches Open-Meteo weather (wind) + marine (swell,
  modelled sea level) APIs for a harbour point and a coast point; derives
  tide state and hours since high/low from sea-level extrema.
- `src/scoring.ts` — scores each run hourly (0–100) from direction, strength
  and tide; green ≥70, amber ≥40.
- `src/App.tsx` — current conditions, run cards sorted by best upcoming
  window, 72-hour score strip, expandable ideal conditions.

## Data & licensing

- Open-Meteo free tier: non-commercial use, CC BY 4.0 attribution required.
  Commercial use needs a paid plan (from ~€29/month).
- Tide timing is modelled from sea level, not official LINZ predictions.
  For production, compute tides from LINZ harmonic constituents (CC BY 4.0).
- Scores are estimates — tune thresholds in `src/scoring.ts` / `src/runs.ts`
  against real sessions.

## Roadmap ideas

- Surf foiling + dock starting spot types.
- Session logging to calibrate scores.
- Port of Tauranga live actuals (needs their permission; no public API).
- Map view from the Spot Guide KML export.
