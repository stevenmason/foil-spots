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
- `src/weather.ts` — fetches Open-Meteo weather (wind) + marine (swell)
  APIs for a harbour point and a coast point.
- `src/tide.ts` — Tauranga tide height/state computed locally from LINZ
  harmonic constituents (station 073); replaces Open-Meteo modelled sea
  level, which ran ~50 min early against LINZ predictions.
- `src/scoring.ts` — scores each run hourly (0–100) from direction, strength
  and tide; green ≥70, amber ≥40.
- `src/App.tsx` — routes: downwind runs, surf foil (beta) and dock
  start spots, sharing a Weather tab.
- `src/surf-spots.ts` — surf-foil spots (names/pins from Steven's KMZ,
  22 Dec 2026) and the scoring parameters he edits (swell window/size,
  offshore direction, tide preference). Scoring numbers are still
  public-guide placeholders, hence the page's (beta) marker.
- `src/UnifiedMap.tsx` / `src/MapView.tsx` — the one map for all
  disciplines: Show control (Downwind / Surf / Pump / All, defaulting
  to the discipline you arrived from, `?show=` in the URL), run lines
  + score pins, timeline, wind/swell animation layers.
- `src/surf-scoring.ts` — generic surf-foil scoring (swell height/
  direction/period, wind offshore↔onshore, tide preference) over the
  coast forecast series.

## Pocket Carve: Foil Paradise (/game/)

`game/` is a separate Vite entry: Pocket Carve: Foil Paradise, a 3D foiling game
(Three.js, Gerstner swell, lift/drag/stall, reef break) served at
`/game/` and linked subtly from the home footer. It is a separate
bundle — the main app never downloads it. See `game/README.md`.

## Data & licensing

- Open-Meteo free tier: non-commercial use, CC BY 4.0 attribution required.
  Commercial use needs a paid plan (from ~€29/month).
- Tide: this work is based on Toitū Te Whenua Land Information New Zealand
  data which are licensed by Toitū Te Whenua Land Information New Zealand
  for re-use under the Creative Commons Attribution 4.0 International
  licence (harmonic constituents, station 073 Tauranga, analysis
  2006–2025, via https://www.linz.govt.nz/products-services/data/types-linz-data/sea-level-data/tide-constituents).
  Heights are metres above Tauranga chart datum. Astronomical prediction
  only — not for navigation.
- Scores are estimates — tune thresholds in `src/scoring.ts` / `src/runs.ts`
  against real sessions.

## Roadmap ideas

- Surf foil: tune beta scoring numbers against Steven's sessions.
- Session logging to calibrate scores.
- Port of Tauranga live actuals (needs their permission; no public API).
- Map view from the Spot Guide KML export.
