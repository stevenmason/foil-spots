// Run definitions from the "Tauranga DW Spot Guide" (Alan Footit).
// Wind directions are degrees FROM which the wind blows.
// Tide: 'incoming' | 'outgoing' | 'any'; tideOffsetH = ideal hours after low (incoming) or high (outgoing).

export type TidePref = 'incoming' | 'outgoing' | 'any';

export interface RunVariant {
  label?: string;
  windMin: number; // window start, degrees (may wrap past 360 via windMax > 360)
  windMax: number;
  windOptMin: number;
  windOptMax: number;
  minWindKn: number;
  tide: TidePref;
  tideOffsetH?: number;
  // Share of the harbour score the tide part carries (default 0.45,
  // Tauranga harbour where wind-against-tide stacks the bumps).
  // Wellington's range is ~1.3 m springs and its harbour runs are
  // fetch/wind driven, so its variants carry 0.2 — tide still
  // matters at the entrance, it just doesn't dominate.
  tideWeight?: number;
}

export interface ForecastPoint {
  lat: number;
  lon: number;
  // Human label for the series ("25 Mile Creek · north arm"),
  // shown where a readout names the wind it is describing.
  label?: string;
}

export interface Run {
  id: string;
  name: string;
  area: 'harbour' | 'coast' | 'lake';
  // Inconvenient to access (Steven-set 21 Dec 2026): ranks as if
  // 20 points lower, so it only tops a convenient run when its
  // actual score is 20+ higher. Displayed scores stay actual —
  // the penalty lives in ranking only (daylogic rankScore).
  inconvenient?: boolean;
  // Provenance (Steven, 23 Dec 2026): true only for a run we
  // inferred by joining documented launch spots along working
  // winds — not a named run from a guide, race course, or logged
  // GPS upload. Labelled "unconfirmed run" wherever the run is
  // named, so it never reads as an established local line.
  // Documented-but-beta runs (Wellington/Auckland guides, Tauranga
  // Spot Guide) are not unconfirmed: their lines/windows are
  // estimates, but the run itself is sourced.
  unconfirmed?: boolean;
  // Own Open-Meteo point where the location series would mislead
  // (Queenstown's arms: one mid-lake point snapped to a mountain
  // cell and scored every arm from it). Runs sharing a point
  // share one fetch (weather.ts dedupes by coordinates).
  forecastPoint?: ForecastPoint;
  distanceKm?: string;
  notes: string;
  variants: RunVariant[];
  // [lat, lng] line for the map view, from the Spot Guide's KML export
  // (coast lines re-oriented so the first point is the start).
  path: [number, number][];
  // Draw the map line this many screen pixels to the left of travel
  // (run-path.ts displayPath) so it stays visible where it overlaps
  // another run's line. Display only — path stays the true line,
  // and the offset tapers to zero at both endpoints.
  mapOffsetPx?: number;
  // Fraction of the run's length over which the offset ramps
  // in/out at each end (default 0.06 in run-path.ts). Large lane
  // offsets on a curving shore declare a longer taper so the
  // lane fans out from the shared endpoint instead of cutting
  // across the land the shore curves around.
  mapOffsetTaper?: number;
  // Narrower invisible tap-target line (default 22 px). Runs that
  // overlap another line need this: at 22 px wide (±11) the
  // topmost hit line swallows taps meant for a line 9 px away, so
  // one of the pair becomes unclickable where they run together.
  mapHitPx?: number;
}

// Shared wording for the unconfirmed label + explanation, so card,
// tooltip, popup and verdict all say it the same way.
export const UNCONFIRMED_LABEL = 'unconfirmed run';
export const UNCONFIRMED_NOTE =
  'Inferred from documented launch spots and geography, not a logged local run — check the launch, line and landing locally before relying on it.';

const coast = (min = 310): RunVariant[] => [
  { label: 'NW run', windMin: min, windMax: 360, windOptMin: 310, windOptMax: 340, minWindKn: 12, tide: 'any' },
  { label: 'Reverse (SE)', windMin: 70, windMax: 110, windOptMin: 90, windOptMax: 110, minWindKn: 12, tide: 'any' },
];

export const RUNS: Run[] = [
  { id: 'sulphur-point', path: [[-37.65804, 176.163535], [-37.657446, 176.175519]], name: 'Sulphur Point', area: 'harbour', distanceKm: '1.2', notes: 'More wind the better. Watch out for yachts on race days (Wednesday afternoons).',
    variants: [{ windMin: 230, windMax: 290, windOptMin: 240, windOptMax: 260, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 }] },
  { id: 'tongaroa', path: [[-37.637086, 176.168823], [-37.636338, 176.174284], [-37.639465, 176.180217]], name: 'Tongaroa → Pilot Bay', area: 'harbour', notes: 'Needs 20+ kn to be really good. More northerly wind enables longer runs down Stella Channel.',
    variants: [{ windMin: 200, windMax: 280, windOptMin: 240, windOptMax: 260, minWindKn: 20, tide: 'outgoing', tideOffsetH: 1 }] },
  { id: 'maketu-jetty', inconvenient: true, path: [[-37.646229, 176.150432], [-37.641947, 176.134039]], name: 'Matakana Island Jetty', area: 'harbour', notes: 'Can get amazing bumps here.',
    variants: [{ windMin: 250, windMax: 280, windOptMin: 255, windOptMax: 275, minWindKn: 12, tide: 'incoming', tideOffsetH: 1 }] },
  { id: 'down-the-guts', path: [[-37.673949, 176.174212], [-37.658187, 176.178289]], name: 'Down the Guts', area: 'harbour', notes: 'Main harbour channel. Reverse run on incoming tide with southerly wind.',
    variants: [
      { label: 'Outgoing (N wind)', windMin: 350, windMax: 380, windOptMin: 355, windOptMax: 375, minWindKn: 12, tide: 'outgoing', tideOffsetH: 2 },
      { label: 'Reverse (S wind)', windMin: 180, windMax: 200, windOptMin: 185, windOptMax: 195, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 },
    ] },
  { id: 'pink-buoy', inconvenient: true, path: [[-37.647334, 176.153863], [-37.639128, 176.162596]], name: 'Pink Buoy', area: 'harbour', notes: 'Reverse possible on outgoing with NE wind, but minimal fetch, sheltered by the Mount.',
    variants: [
      { windMin: 200, windMax: 250, windOptMin: 215, windOptMax: 235, minWindKn: 12, tide: 'incoming', tideOffsetH: 1 },
      { label: 'Reverse (NE wind)', windMin: 25, windMax: 60, windOptMin: 35, windOptMax: 50, minWindKn: 15, tide: 'outgoing', tideOffsetH: 1 },
    ] },
  { id: 'town-reach', path: [[-37.677858, 176.173879], [-37.691375, 176.173793]], name: 'Town Reach', area: 'harbour', notes: 'Best in a straight southerly on the incoming tide.',
    variants: [{ windMin: 160, windMax: 200, windOptMin: 170, windOptMax: 190, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 }] },
  { id: 'entrance', inconvenient: true, path: [[-37.637104, 176.16556], [-37.631114, 176.163007]], name: 'Entrance DW', area: 'harbour', notes: 'Extreme — experienced riders only. Current ~7 kn, expect wash-outs and paddle-backs along the rocks. Watch vessel movements.',
    variants: [{ windMin: 340, windMax: 370, windOptMin: 345, windOptMax: 360, minWindKn: 15, tide: 'outgoing', tideOffsetH: 1 }] },
  { id: 'speed-creek', path: [[-37.658332, 176.166408], [-37.659058, 176.164181], [-37.661704, 176.164058]], name: 'Speed Creek', area: 'harbour', notes: 'Very fast current, technical close-period bumps. Enter/exit at Sulphur Point yacht club.',
    // tideOffsetH 1 is Steven-confirmed 21 Dec 2026 (peaks earlier
    // than +2h; very fast current), not from the Spot Guide notes,
    // which give no timing for this run.
    variants: [{ windMin: 340, windMax: 380, windOptMin: 350, windOptMax: 370, minWindKn: 18, tide: 'outgoing', tideOffsetH: 1 }] },
  { id: 'te-puna', inconvenient: true, path: [[-37.653529, 176.073781], [-37.642015, 176.12773], [-37.647685, 176.150557], [-37.637626, 176.178366]], name: 'Te Puna → Pilot Bay', area: 'harbour', distanceKm: '10', notes: 'Slow-moving bay run; best bumps in Western Channel. Big paddle if wind drops.',
    variants: [{ windMin: 225, windMax: 270, windOptMin: 235, windOptMax: 260, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 }] },
  { id: 'pg-arataki', path: [[-37.634004, 176.186894], [-37.632101, 176.189555], [-37.633053, 176.192345], [-37.633053, 176.194319], [-37.629654, 176.203116], [-37.666488, 176.236762], [-37.672272, 176.237467]], name: 'Playground → Arataki', area: 'coast', distanceKm: '7.5', notes: 'Paddle 1.5 km+ offshore east of Rabbit Island into the wind line.',
    variants: coast() },
  { id: 'pg-papamoa-domain', path: [[-37.629654, 176.203116], [-37.690156, 176.284731], [-37.694808, 176.284731]], name: 'Playground → Papamoa Domain', area: 'coast', distanceKm: '12–13', notes: 'Paddle 1.5 km+ offshore east of Rabbit Island into the wind line.',
    variants: coast() },
  { id: 'pg-papamoa-east', path: [[-37.629654, 176.203116], [-37.716736, 176.351581], [-37.718832, 176.350841]], name: 'Playground → Papamoa East', area: 'coast', distanceKm: '18–19', notes: 'Paddle 1.5 km+ offshore east of Rabbit Island into the wind line.',
    variants: coast() },
  { id: 'pg-maketu', path: [[-37.629654, 176.203116], [-37.708238, 176.388797], [-37.74354, 176.449222], [-37.753448, 176.455573]], name: 'Playground → Maketu', area: 'coast', distanceKm: '28–30', notes: 'The big one. Paddle 1.5 km+ offshore east of Rabbit Island.',
    variants: coast(280) },
  { id: 'sunbrae', path: [[-37.676128, 176.243958], [-37.671031, 176.25322], [-37.703519, 176.340544], [-37.716736, 176.351581], [-37.718832, 176.350841]], name: 'Sunbrae → Papamoa East', area: 'coast', distanceKm: '11.5', notes: 'Cross-offshore; slow, size up the foil. Very organised when it lines up.',
    // Ideal 280–290° is Steven-set 21 Dec 2026 (was 270–280°; run is
    // more forgiving to the north wind side). Window max moved with it,
    // 290→300, so the ideal keeps a 10° shoulder before the
    // outside-window extra decay on the north side.
    variants: [{ windMin: 250, windMax: 300, windOptMin: 280, windOptMax: 290, minWindKn: 15, tide: 'any' }] },
];

// Wellington downwind runs (beta, Dec 2026): from public guides —
// Water Nomads' NZ downwind overview (Kau Bay → Seatoun/Steeple Rock
// most popular in N/NW, road alongside, no ferry-channel crossing;
// Eastbourne → Petone in a southerly) and DWLeaderboard logged runs
// (Petone → Eastbourne 8.3 km in N/NW; Kau Bay → Steeple Rock
// ~4.5 km). Petone → Seatoun is the Windy City Downwind course
// (~12 km, northerly). Paths are approximate lines between the named
// endpoints, not GPS tracks. Direction windows, minimum wind and
// tide calls are Muse's translation, to tune against sessions:
// minimums sit higher than Tauranga's typical 12 kn because
// Wellington runs are logged in 25 kn+ and the harbour needs wind
// to build fetch bumps; tide weight is lower (see RunVariant).
export const WELLINGTON_RUNS: Run[] = [
  { id: 'kau-bay-seatoun', mapHitPx: 14, path: [[-41.295, 174.838], [-41.305, 174.840], [-41.315, 174.838], [-41.322, 174.836]], name: 'Kau Bay → Seatoun', area: 'harbour', distanceKm: '4.5', notes: 'Most popular Wellington harbour run in a northerly. Road alongside the whole way with bailout options; does not cross the ferry channel.',
    variants: [{ windMin: 300, windMax: 390, windOptMin: 330, windOptMax: 370, minWindKn: 12, tide: 'incoming', tideOffsetH: 1, tideWeight: 0.2 }] },
  { id: 'petone-eastbourne', mapHitPx: 14, path: [[-41.224, 174.875], [-41.240, 174.885], [-41.260, 174.895], [-41.280, 174.898], [-41.290, 174.897]], name: 'Petone → Eastbourne', area: 'harbour', distanceKm: '8.3', notes: 'The classic northerly harbour run, heavily logged on DWLeaderboard in 25 kn+. Crosses ferry routes — watch vessel movements.',
    // Ideal 320–0° (stored 320–360), wider 290–380: Steven-set
    // 25 Dec 2026. The old 300–340 ideal excluded the run's own
    // ~346° tailwind bearing (overall travel SSE) and punished a
    // due-northerly the logs call ideal; the wider window keeps a
    // 30° shoulder each side before the outside-window decay.
    // Session-validated by Steven 25 Dec 2026: worked well in that
    // day's northerly (Seaview 6°, Front Lead 347°).
    variants: [{ windMin: 290, windMax: 380, windOptMin: 320, windOptMax: 360, minWindKn: 15, tide: 'incoming', tideOffsetH: 1, tideWeight: 0.2 }] },
  // mapOffsetPx: this reverse shares its geometry with Petone →
  // Eastbourne, so without an offset one line hides the other
  // entirely. Left of travel here is west, out in the harbour.
  { id: 'eastbourne-petone', mapOffsetPx: 9, mapHitPx: 14, path: [[-41.290, 174.897], [-41.280, 174.898], [-41.260, 174.895], [-41.240, 174.885], [-41.224, 174.875]], name: 'Eastbourne → Petone', area: 'harbour', distanceKm: '8.3', notes: 'Southerly reverse of the classic run. Cold southerlies can build quickly — check the forecast before committing.',
    variants: [{ windMin: 140, windMax: 220, windOptMin: 160, windOptMax: 200, minWindKn: 15, tide: 'outgoing', tideOffsetH: 1, tideWeight: 0.2 }] },
  // mapOffsetPx (Steven, 22 Dec 2026): the approach to Seatoun
  // shares its last stretch with Kau Bay → Seatoun, so this line
  // sits slightly to the side — left of travel is east, out in the
  // harbour — and both stay visible. Tapers onto the beach.
  { id: 'petone-seatoun', mapOffsetPx: 9, mapHitPx: 14, path: [[-41.224, 174.872], [-41.250, 174.855], [-41.280, 174.845], [-41.305, 174.840], [-41.322, 174.836]], name: 'Petone → Seatoun', area: 'harbour', distanceKm: '12', notes: 'Windy City Downwind course in a northerly. Long harbour crossing past the entrance — experienced riders, watch ferries and shipping. In NNW–N the bumps run SSE–S toward Eastbourne and the entrance; making Seatoun means cutting right (west) hard across them — advanced riders. NNE lines up with the course.',
    // Ideal 0–25° (stored 360–385), wider 330–55° (330–415):
    // Steven-set 25 Dec 2026 after testing Petone → Eastbourne in a
    // northerly that day (worked well) and finding Seatoun too east
    // in the same wind unless advanced and cutting right hard. The
    // old 340–20 ideal centred ~15° west of the run's ~15° NNE
    // tailwind bearing (overall travel SSW) and called NNW
    // direction-perfect, when following those bumps finishes
    // kilometres east of Seatoun.
    variants: [{ windMin: 330, windMax: 415, windOptMin: 360, windOptMax: 385, minWindKn: 15, tide: 'incoming', tideOffsetH: 1, tideWeight: 0.2 }] },
];

// Auckland downwind runs (beta, Dec 2026): Water Nomads names the
// Whangaparāoa Peninsula a downwind paradise — Orewa → Army Bay in
// a westerly, Army Bay → Orewa in an easterly (surfski guides put
// Army Bay → Orewa at ~15 km SE-to-NW; the straight beach-to-beach
// line here is ~10 km, riders tack offshore). Shakespear →
// Takapuna is logged on race.downwind.app (18.5 km gate, checked
// 26 Dec 2026). Local-rider evidence Steven supplied 26 Dec 2026
// (not saved beyond these run notes) added Shakespear ↔ Takapuna,
// the south-side Shakespear → Arkles Bay easterly and Winstones
// (Torbay) → Shakespear, and set their direction calls below:
// northerly Shakespear → Takapuna goes crossed-up too far north
// and is poor too far west; the reverse wants 180°, any west in
// it is a hard cut; in an easterly the south side to Arkles is
// the smoother choice at 70–100° while the north side (Army Bay
// → Orewa) is faster/bigger; Winstones → Shakespear wants a
// southerly/SW, very south crossed-up at the start. Hobsonville → Okahu
// Bay is a documented Waitematā harbour downwinder (~16 km) for
// westerlies. Manukau Harbour is deliberately excluded for now:
// guides call it epic but expert-only with a very fast-running
// tide, and no sourced run lines/timing were found — adding it on
// guesses would be irresponsible. Paths are approximate lines
// between named endpoints, not GPS tracks. Windows/minimums/tide
// are Muse's translation: coast runs ignore tide like Tauranga's;
// the harbour run carries tideWeight 0.3 (Auckland's range is big,
// ~2.9 m springs, but the Waitematā is wide and fetch-driven).
// North Auckland forecast points (26 Dec 2026): the runs below
// span Leigh to Takapuna (~55 km), so the Hibiscus coast point
// cannot speak for Omaha/Leigh or the outer Gulf. Both points
// snap to 0 m ocean cells (checked 26 Dec 2026); runs sharing a
// point share one fetch.
const AK_NORTH: ForecastPoint = { lat: -36.40, lon: 174.90, label: 'Leigh/Omaha · north' };
const AK_GULF: ForecastPoint = { lat: -36.55, lon: 174.88, label: 'Kawau/Tiri · outer Gulf' };

export const AUCKLAND_RUNS: Run[] = [
  { id: 'orewa-army-bay', mapHitPx: 14, path: [[-36.585, 174.698], [-36.580, 174.730], [-36.585, 174.765], [-36.597, 174.799], [-36.601, 174.812]], name: 'Orewa → Army Bay', area: 'coast', distanceKm: '10', notes: 'Whangaparāoa Peninsula run in a westerly, along the north side of the peninsula to north-facing Army Bay. Plenty of entry/exit beaches to shorten it; cliffs wrap the wind around points. Meet/finish at Orewa Surf Club; cars at the Army Bay carpark. Bumps start just before Tindalls Reef.',
    variants: [{ windMin: 230, windMax: 320, windOptMin: 250, windOptMax: 295, minWindKn: 12, tide: 'any' }] },
  // mapOffsetPx: reverse shares geometry with Orewa → Army Bay.
  // Negative shifts right of westbound travel = north, offshore
  // (south is the peninsula — the old +9 lane drew over land once
  // the line reached Army Bay Beach, 25 Dec 2026 shoreline check).
  // Long taper so the low-zoom lane stays off the Hatfields coast.
  // Army Bay endpoint is the beach water edge (OSM Army Bay Beach
  // polygon, ~-36.601, 174.812), per Steven 25 Dec 2026.
  { id: 'army-bay-orewa', mapOffsetPx: -9, mapOffsetTaper: 0.25, mapHitPx: 14, path: [[-36.601, 174.812], [-36.597, 174.799], [-36.585, 174.765], [-36.580, 174.730], [-36.585, 174.698]], name: 'Army Bay → Orewa', area: 'coast', distanceKm: '10–15', notes: 'Easterly reverse along the north side of the peninsula — faster and bigger than the south-side Shakespear → Arkles Bay line, which is smoother at 70–100°. Surfski guides log ~15 km with offshore tacking; bumps build further down the track. Finish at Orewa Surf Club.',
    variants: [{ windMin: 50, windMax: 140, windOptMin: 70, windOptMax: 115, minWindKn: 12, tide: 'any' }] },
  // Shakespear endpoint is Te Haruhi Bay (Shakespear Bay) water
  // edge at the peninsula tip; Takapuna endpoint is Takapuna
  // Beach water edge. Overall travel ~192°, tailwind ~12°, but
  // local evidence penalises both flanks: too north crossed-up,
  // too west poor — ideal 355–15° with 25° wider shoulders.
  // Path sampled 0 land vs OSM coastline 26 Dec 2026.
  { id: 'shakespear-takapuna', mapHitPx: 14, path: [[-36.617, 174.826], [-36.645, 174.818], [-36.68, 174.808], [-36.72, 174.797], [-36.76, 174.786], [-36.789, 174.78]], name: 'Shakespear → Takapuna', area: 'coast', distanceKm: '19.5', notes: 'Logged run on race.downwind.app (18.5 km gate-to-gate). The staple northerly from Te Haruhi Bay at Shakespear down the East Coast Bays to Takapuna Beach. Too far north goes crossed-up and too far west is poor — it wants a clean northerly. Long open-Gulf exposure, few bailouts mid-run; experienced riders, carry comms.',
    variants: [{ windMin: 330, windMax: 400, windOptMin: 355, windOptMax: 375, minWindKn: 12, tide: 'any' }] },
  // Reverse lane baked ~350 m east (offshore) of the southbound
  // line so the pair stays separate/tappable; endpoints shared.
  // Ideal 175–190°: local evidence is 180° perfect, any west in
  // it a hard cut. West is the high-degree side (200° = SSW), so
  // the wider window's west edge sits only 15° past ideal
  // (windMax 205, extra decay starts sooner there) while the
  // east shoulder runs 40° (windMin 135), preserving that
  // asymmetry with the standard direction rule. (QA 26 Dec
  // 2026: the shoulders shipped swapped — 160–230 penalised the
  // east side harder, the opposite of the evidence.) The
  // geometric tailwind is ~192°, just past ideal's west edge:
  // evidence (180° perfect) outranks geometry here, so a pure
  // tailwind scores direction 96, not 100.
  { id: 'takapuna-shakespear', mapHitPx: 14, path: [[-36.789, 174.78], [-36.76, 174.79], [-36.72, 174.801], [-36.68, 174.812], [-36.645, 174.822], [-36.617, 174.826]], name: 'Takapuna → Shakespear', area: 'coast', distanceKm: '19.5', notes: 'Southerly reverse to Te Haruhi Bay. Local call: 180° is perfect and any west in it makes a hard cut to lay Shakespear — a narrow, unforgiving angle. Long open-Gulf exposure; experienced riders, carry comms.',
    variants: [{ windMin: 135, windMax: 205, windOptMin: 175, windOptMax: 190, minWindKn: 12, tide: 'any' }] },
  // South-side easterly: overall travel ~248°, tailwind ~68°;
  // local evidence puts the smoother south-side choice at
  // 70–100°, so ideal follows the evidence rather than centring
  // on geometry alone (the 68° tailwind sits 2° below ideal and
  // scores direction 96). Path runs offshore
  // south of the peninsula shore (first shore-hugging cut crossed
  // land at Matakatia/Tindalls); 0 land samples 26 Dec 2026.
  { id: 'shakespear-arkles', mapHitPx: 14, path: [[-36.617, 174.826], [-36.633, 174.802], [-36.64, 174.778], [-36.643, 174.758], [-36.641, 174.752]], name: 'Shakespear → Arkles Bay', area: 'coast', distanceKm: '7.5', notes: 'South-side easterly along the Whangaparāoa Peninsula to Arkles Bay — smoother and more manageable than the north-side Army Bay → Orewa line, which is faster and bigger. Riders parawing out a couple of kilometres to get the angle; weed can cause stops on this side.',
    variants: [{ windMin: 45, windMax: 125, windOptMin: 70, windOptMax: 100, minWindKn: 12, tide: 'any' }] },
  // Winstones Cove (Torbay) water edge to Te Haruhi Bay. Overall
  // travel ~33°, tailwind ~213°; local evidence: southerly/SW,
  // a bit more SW better, very south crossed-up at the start —
  // ideal 205–235° centred on the tailwind, south shoulder
  // penalised by the standard curve. 0 land samples 26 Dec 2026.
  { id: 'winstones-shakespear', mapHitPx: 14, path: [[-36.698, 174.76], [-36.68, 174.784], [-36.655, 174.804], [-36.632, 174.819], [-36.617, 174.826]], name: 'Winstones → Shakespear', area: 'coast', distanceKm: '11', notes: 'From Winstones Cove, Torbay, NE across to Te Haruhi Bay at Shakespear in a southerly to south-westerly. Very south is crossed-up at the start with the energy building in the second half; a bit more SW is better. Open-Gulf crossing — experienced riders, carry comms.',
    variants: [{ windMin: 180, windMax: 260, windOptMin: 205, windOptMax: 235, minWindKn: 12, tide: 'any' }] },
  // North Auckland runs (26 Dec 2026, Steven-approved from local
  // rider evidence; nothing beyond these notes kept). Waiwera →
  // Jones Bay and Leigh → Takapuna are logged on
  // race.downwind.app (21 km and ~65 km gates; Waiwera logged in
  // 20 kn SSW — it runs north to Jones Bay on the south side of
  // the Tāwharanui Peninsula, tailwind ~208°). Wenderholm →
  // Orewa is logged there too (6.1 km gate). Long Bay →
  // Takapuna, Leigh → Omaha and Tāwharanui → Omaha are repeated
  // local runs, not logged lines, but named runs with local
  // direction calls, so no unconfirmed label. Paths sampled
  // against the OSM coastline 26 Dec 2026: 0 land samples raw
  // and Chaikin-smoothed (Motuora Island and Ti Point clips in
  // the first cuts were moved offshore).
  { id: 'waiwera-jones-bay', forecastPoint: AK_GULF, mapHitPx: 14, path: [[-36.545, 174.716], [-36.52, 174.745], [-36.49, 174.775], [-36.455, 174.79], [-36.42, 174.81], [-36.395, 174.825], [-36.38, 174.826]], name: 'Waiwera → Jones Bay', area: 'coast', distanceKm: '21', notes: 'Logged run on race.downwind.app (21 km gate-to-gate). North from Waiwera Beach past Motuora Island and Mahurangi to Jones Bay, south side of the Tāwharanui Peninsula, in a SSW. Long open-water run with thin bailouts past Mahurangi — experienced riders, carry comms, plan the shuttle.',
    variants: [{ windMin: 160, windMax: 260, windOptMin: 190, windOptMax: 230, minWindKn: 15, tide: 'any' }] },
  { id: 'wenderholm-orewa', mapHitPx: 14, path: [[-36.535, 174.716], [-36.55, 174.722], [-36.568, 174.718], [-36.585, 174.71], [-36.594, 174.703]], name: 'Wenderholm → Orewa', area: 'coast', distanceKm: '7', notes: 'Logged run on race.downwind.app (6.1 km gate-to-gate). Short northerly hop from Wenderholm Beach past Waiwera to the Orewa river mouth. River-mouth bar and strong estuary currents at the finish — land clear of the channel; shuttle from Orewa Surf Club/Red Beach.',
    variants: [{ windMin: 320, windMax: 420, windOptMin: 350, windOptMax: 390, minWindKn: 12, tide: 'any' }] },
  { id: 'long-bay-takapuna', mapHitPx: 14, path: [[-36.685, 174.758], [-36.71, 174.768], [-36.74, 174.775], [-36.768, 174.779], [-36.789, 174.78]], name: 'Long Bay → Takapuna', area: 'coast', distanceKm: '11.8', notes: 'East Coast Bays northerly from Long Bay to Takapuna Beach — about three-quarters the foil distance of Shakespear → Takapuna for less than half the drive. Local riders parawing out from Long Bay to get clear of the shore shadow first. Swim areas and reef at both ends.',
    variants: [{ windMin: 300, windMax: 400, windOptMin: 330, windOptMax: 370, minWindKn: 12, tide: 'any' }] },
  { id: 'leigh-omaha', forecastPoint: AK_NORTH, mapHitPx: 14, path: [[-36.29, 174.822], [-36.304, 174.81], [-36.32, 174.805], [-36.333, 174.789], [-36.338, 174.784]], name: 'Leigh → Omaha', area: 'coast', distanceKm: '6.5', notes: 'Short northern run SSW from Leigh Harbour past Ti Point to Omaha Beach in a N–NNE. Goat Island marine reserve and boat traffic near the start; surf break and patrolled swim area at the finish.',
    variants: [{ windMin: 325, windMax: 430, windOptMin: 355, windOptMax: 400, minWindKn: 12, tide: 'any' }] },
  { id: 'tawharanui-omaha', forecastPoint: AK_NORTH, mapHitPx: 14, path: [[-36.362, 174.852], [-36.355, 174.83], [-36.348, 174.81], [-36.342, 174.792], [-36.338, 174.784]], name: 'Tāwharanui → Omaha', area: 'coast', distanceKm: '6.7', notes: 'West along Omaha Bay from Anchor Bay, Tāwharanui, to Omaha Beach in an ESE. Tāwharanui marine reserve at the start — check park access and landing rules; surf break and swim area at the finish.',
    variants: [{ windMin: 65, windMax: 165, windOptMin: 95, windOptMax: 135, minWindKn: 12, tide: 'any' }] },
  { id: 'leigh-takapuna', forecastPoint: AK_GULF, mapHitPx: 14, path: [[-36.288, 174.82], [-36.33, 174.875], [-36.39, 174.905], [-36.46, 174.915], [-36.53, 174.905], [-36.6, 174.875], [-36.67, 174.835], [-36.73, 174.805], [-36.789, 174.78]], name: 'Leigh → Takapuna', area: 'coast', distanceKm: '65', notes: 'Logged run on race.downwind.app (~65 km gate-to-gate; the line drawn here is ~61 km). Expert flagship northerly: Leigh past Kawau Island — big clean bumps off Kawau, crossed-up water before the Tiri Channel, washing-machine current off Tokatu Point. Navigation and comms are critical, bailouts are few and far between, and east swell crossing the wind bumps can shut it down. Experienced riders only, buddy or boat support, file a plan.',
    variants: [{ windMin: 315, windMax: 415, windOptMin: 345, windOptMax: 385, minWindKn: 15, tide: 'any' }] },
  { id: 'hobsonville-okahu', path: [[-36.802, 174.673], [-36.811, 174.681], [-36.820, 174.690], [-36.830, 174.706], [-36.831, 174.733], [-36.834, 174.758], [-36.838, 174.785], [-36.845, 174.815]], name: 'Hobsonville → Okahu Bay', area: 'harbour', distanceKm: '16', notes: 'Waitematā harbour run in a westerly, past the city waterfront. Busy harbour — ferries, shipping and the harbour bridge area; experienced riders.',
    // Path follows the upper-harbour channel south of Hobsonville
    // Point, west/south of Kauri Point, then east past the city —
    // the old 4-point line cut over the Hobsonville peninsula and
    // Kauri Point (Steven, 25 Dec 2026; OSM shoreline sampled
    // 0 land points raw/smoothed). Overall bearing ~111° unchanged.
    // Ideal 270–310°, wider 240–340°: Steven-approved 25 Dec 2026
    // geometry audit. It previously shared Orewa's 250–295 ideal,
    // but travels further south-east (overall ~110°, tailwind
    // ~290°, main segment tailwinds 283–300°), so the old window
    // centred ~18° west of the geometry and under-rated WNW.
    // Sources only say "westerly" — geometry-led beta, to tune.
    variants: [{ windMin: 240, windMax: 340, windOptMin: 270, windOptMax: 310, minWindKn: 15, tide: 'incoming', tideOffsetH: 2, tideWeight: 0.3 }] },
];

// Taupō downwind runs (beta, Dec 2026): two are logged runs on
// race.downwind.app (checked 23 Dec 2026) — Motutere → Taupō
// township (1 upload) and Hapete [Hatepe] → Waihaha, 23.2 km
// (2 uploads), the middle-of-the-lake crossing. The rest join
// documented shores: no other named point-to-point foil run is
// documented publicly — Wharewaka Point/Four Mile Bay
// is the documented wing/kite launch (best S–SW), Waitetoko Beach
// the documented SE-shore kite launch (W best sideshore, N/NE/W/NW
// suitable), and Five Mile Bay/Waitahanui/Hatepe/Kinloch/Whakaipo
// are documented windsurf shores. These runs join those shores
// along the lake's working winds (prevailing W/SW) and are
// inferred from geography, not established local runs — beta until
// Taupō locals confirm lines. Paths are approximate offshore lines
// between named endpoints, not GPS tracks. Every path (and the
// smoothed/offset drawn line) was checked point-in-polygon against
// the OSM Lake Taupō shoreline (relation 1130806) on 23 Dec 2026
// after Steven's screenshot showed the Kinloch/Whakaipo lines
// cutting ~70% over land north of the NE arm and endpoints
// floating 500–800 m offshore; distances are path lengths.
// Steven then found the corrected lines still hugged the shore
// (~200–700 m out) and overlapped into one line on the east
// shore. East-shore runs now each run in their own offshore
// lane (~0.9 / 1.8 / 2.7 / 3.6 km out: Hatepe base, Waitetoko,
// Motutere, reverse west→east is reverse/Motutere/Waitetoko/
// Hatepe), fanning in to the shared beaches; pixel lane offsets
// were tried first but a 27 px parallel curve cusps where the
// shore bends, so the lanes are baked into the paths and
// distances are the lane path lengths. North shore runs ~0.9 km
// out with Kinloch offset 9 px south of Whakaipo. Drawn lines
// re-checked 0 land samples at z8–z12. A lake has no tide and
// no ocean swell: scoring is wind direction + strength only (see
// scoring.ts), and no surface names tide/swell for these runs.
// Steven then flagged the northern lines hooking NE up the bay
// and back down to Four Mile Bay, and ratings that looked broken
// in a correct direction: the northern paths are now the most
// direct water route (SE south of Rangatira Point, ENE finish —
// the hook was unnecessary, that leg is open water), and every
// ideal window is centred on the run's tailwind bearing
// (start→finish bearing + 180°) at ±20°, instead of skewed
// (Hatepe read perfect in a SW but only 86 in a near-tailwind S;
// Whakaipo shared Kinloch's window despite a 9° different
// bearing; Waitetoko → Hatepe stayed green in a W that left the
// longer east-shore runs amber/red).
// Windows/minimums are Muse's translation from geometry, to tune:
// the NE reverse and the Waihaha crossing carry min 15 kn (less
// prevailing wind / long no-bailout exposure). The crossing heads
// WNW, so its tailwind is ESE–SE, not the prevailing W/SW. Safety: cold
// freshwater (10–23 °C), steep chop builds fast over long fetch,
// boat traffic and swim/ski lanes near town bays — carry
// comms/flotation and plan bailouts; eastern SH1 shore bails out
// easily, the western shore mostly does not.
// Per-area forecast points (24 Dec 2026, following Queenstown's
// per-arm change): the runs span ~28 km of lake, so one mid-lake
// point scored the north shore and the SE shore from the same
// wind. North = offshore Kinloch/Whakaipo, east = offshore
// Hatepe/Four Mile, SE = offshore Waitetoko/Motutere, and the
// crossing keeps the mid-lake point (also the Weather series,
// so it dedupes to no extra fetch). Best_match model kept —
// ICON is unvalidated here. Elevation audit 24 Dec 2026 (the
// check the launch-day 429 blocked): east/SE/mid read 356 m
// (lake surface), but the north point as first placed
// (-38.71, 175.97) sat on the 501 m shore hill. Moved south
// over open water to -38.73, 175.96: 356 m, same model grid
// cell and identical wind series, so scores are unchanged.
const TP_NORTH: ForecastPoint = { lat: -38.73, lon: 175.96, label: 'Kinloch/Whakaipo · north' };
const TP_EAST: ForecastPoint = { lat: -38.79, lon: 176.02, label: 'Hatepe/Four Mile · east shore' };
const TP_SE: ForecastPoint = { lat: -38.88, lon: 175.96, label: 'Waitetoko/Motutere · south-east' };
const TP_MID: ForecastPoint = { lat: -38.80, lon: 175.97, label: 'Mid-lake · crossing' };

export const TAUPO_RUNS: Run[] = [
  { id: 'hatepe-four-mile', forecastPoint: TP_EAST, unconfirmed: true, mapHitPx: 14, path: [[-38.854, 176.006], [-38.8499, 176.004], [-38.8344, 176.0173], [-38.8177, 176.0282], [-38.8038, 176.0321], [-38.7951, 176.0458], [-38.7839, 176.0654], [-38.76, 176.0632], [-38.7398, 176.0542], [-38.7269, 176.0552], [-38.729, 176.059]], name: 'Hatepe → Four Mile Bay', area: 'lake', distanceKm: '16.5', notes: 'East-shore run NNE past Waitahanui and Five Mile Bay to Wharewaka Point/Four Mile Bay in a S–SSW. SH1 bailouts and shuttle the whole way; stay clear of ski lanes, swim areas and the Horomatangi Reef sector offshore.',
    variants: [{ windMin: 150, windMax: 250, windOptMin: 180, windOptMax: 220, minWindKn: 12, tide: 'any' }] },
  { id: 'waitetoko-hatepe', forecastPoint: TP_SE, unconfirmed: true, mapHitPx: 14, path: [[-38.903, 175.928], [-38.8936, 175.9369], [-38.8851, 175.9419], [-38.8764, 175.951], [-38.8717, 175.9748], [-38.8511, 176.002], [-38.854, 176.006]], name: 'Waitetoko → Hatepe', area: 'lake', distanceKm: '9.5', notes: 'SE-shore run NE from the documented Waitetoko kite beach (grassy self-launch) in a south-westerly — check the launch angle locally, as Waitetoko guides rate W/NW best. SH1 settlements for bailouts; cold water, steep lake chop in strong wind.',
    variants: [{ windMin: 180, windMax: 280, windOptMin: 210, windOptMax: 250, minWindKn: 12, tide: 'any' }] },
  { id: 'waitetoko-four-mile', forecastPoint: TP_SE, unconfirmed: true, mapHitPx: 14, path: [[-38.903, 175.928], [-38.8927, 175.9346], [-38.8818, 175.9352], [-38.8694, 175.9469], [-38.8643, 175.9694], [-38.844, 175.9944], [-38.8295, 176.0093], [-38.8141, 176.0193], [-38.7989, 176.0242], [-38.7877, 176.0401], [-38.7802, 176.0559], [-38.7612, 176.0534], [-38.7407, 176.0445], [-38.7268, 176.0526], [-38.729, 176.059]], name: 'Waitetoko → Four Mile Bay', area: 'lake', distanceKm: '25.5', notes: 'The long east-shore run: documented kite beach to documented wing beach in a SSW. Long cold-water exposure and a ~40 km road shuttle — experienced riders, buddy or boat support, file a plan.',
    variants: [{ windMin: 160, windMax: 260, windOptMin: 190, windOptMax: 230, minWindKn: 12, tide: 'any' }] },
  { id: 'kinloch-four-mile', forecastPoint: TP_NORTH, unconfirmed: true, mapOffsetPx: -9, mapOffsetTaper: 0.3, mapHitPx: 14, path: [[-38.665, 175.918], [-38.691, 175.8909], [-38.7113, 175.9078], [-38.7179, 175.9564], [-38.7452, 176.0082], [-38.729, 176.059]], name: 'Kinloch → Four Mile Bay', area: 'lake', distanceKm: '21', notes: 'Long north-shore run in a WNW–NW. Out of Kinloch bay SW, then SE past Whakaipo Bay and south of Rangatira Point, finishing ENE across the bay to Four Mile Bay. Bailouts thin out mid-run — experienced riders, carry comms.',
    variants: [{ windMin: 250, windMax: 350, windOptMin: 280, windOptMax: 320, minWindKn: 12, tide: 'any' }] },
  { id: 'whakaipo-four-mile', forecastPoint: TP_NORTH, unconfirmed: true, mapHitPx: 14, path: [[-38.694, 175.942], [-38.7179, 175.9564], [-38.7452, 176.0082], [-38.729, 176.059]], name: 'Whakaipo Bay → Four Mile Bay', area: 'lake', distanceKm: '13', notes: 'North-shore run in a W–NW from Whakaipo Bay (gravel-road access, offshore launch), SE south of Rangatira Point then ENE across the bay to Four Mile Bay. Acacia Bay moorings and town-bay boat traffic near the finish.',
    variants: [{ windMin: 240, windMax: 340, windOptMin: 270, windOptMax: 310, minWindKn: 12, tide: 'any' }] },
  // Outermost east-shore lane (~3.6 km offshore, see header):
  // the reverse shares the Hatepe ↔ Four Mile shore with three
  // northbound runs, so its line runs furthest out.
  { id: 'four-mile-hatepe', forecastPoint: TP_EAST, unconfirmed: true, mapHitPx: 14, path: [[-38.729, 176.059], [-38.726, 176.0518], [-38.7451, 176.0478], [-38.7687, 176.0339], [-38.7762, 176.0215], [-38.7822, 176.0129], [-38.8043, 175.9997], [-38.8205, 175.9919], [-38.8339, 175.9846], [-38.854, 176.006]], name: 'Four Mile Bay → Hatepe', area: 'lake', distanceKm: '17', notes: 'North-easterly reverse down the east shore. NE is documented as usable at Wharewaka and Waitetoko but is not the prevailing wind — check it is established, and mind ski lanes and swim areas at the start.',
    variants: [{ windMin: 330, windMax: 430, windOptMin: 360, windOptMax: 400, minWindKn: 15, tide: 'any' }] },
  // Logged run on race.downwind.app (1 upload, checked 23 Dec 2026).
  { id: 'motutere-taupo', forecastPoint: TP_SE, mapHitPx: 14, path: [[-38.883, 175.953], [-38.8651, 175.9678], [-38.8384, 175.9873], [-38.8223, 176.0032], [-38.8069, 176.0098], [-38.7902, 176.0181], [-38.7795, 176.0383], [-38.7744, 176.0449], [-38.7608, 176.0425], [-38.7341, 176.051], [-38.7161, 176.0575], [-38.7096, 176.0621], [-38.7022, 176.07], [-38.69, 176.063]], name: 'Motutere → Taupō township', area: 'lake', distanceKm: '24.5', notes: 'Logged run on race.downwind.app. Long east-shore run NNE from Motutere Bay past Hatepe, Waitahanui and Four Mile Bay to the Taupō lakefront in a S–SSW. SH1 bailouts and shuttle the whole way; mind ski lanes, swim areas and town-bay boat traffic near the finish.',
    variants: [{ windMin: 155, windMax: 255, windOptMin: 185, windOptMax: 225, minWindKn: 12, tide: 'any' }] },
  // Logged run on race.downwind.app as 'Hapete - Waihaha' 23.2 km
  // (2 uploads, checked 23 Dec 2026): the full-lake crossing.
  { id: 'hatepe-waihaha', forecastPoint: TP_MID, path: [[-38.854, 176.006], [-38.79, 175.88], [-38.723, 175.751]], name: 'Hatepe → Waihaha', area: 'lake', distanceKm: '26.5', notes: 'Logged run on race.downwind.app (spelt Hapete there; its 23.2 km is gate-to-gate, shore-to-shore is ~26.5 km). Expert full-lake crossing WNW to the Waihaha River mouth on the western shore in an ESE–SE. No bailouts mid-lake, cold water and steep chop over the full fetch, remote finish off Western Bay Road — experienced riders only, buddy or boat support, carry comms and file a plan.',
    variants: [{ windMin: 80, windMax: 175, windOptMin: 105, windOptMax: 145, minWindKn: 15, tide: 'any' }] },
];

// Queenstown / Lake Wakatipu downwind runs (beta, Dec 2026).
// Sources checked 23 Dec 2026: race.downwind.app Otago logged
// runs — 25 Mile Stream → Rat Point (43 uploads, 9.7 km gate),
// Lake Face → Rat Point (12 uploads, 17.5 km gate), 12 Mile →
// 1 Mile (4 uploads); Water Nomads' NZ downwind guide —
// Glenorchy → 25 Mile and Pigeon Island boat ramp → 25 Mile in a
// northerly, Wye Creek → Jardines in a southerly (extendable to
// Kelvin Heights); Deep South Downwind race course options —
// 12 Mile Delta → Frankton Beach in a W/SW. No run here is
// inferred by joining shores, so none carries the unconfirmed
// label; lines/windows are still beta estimates. Paths are
// approximate offshore lines between named endpoints, not GPS
// tracks, checked point-in-polygon against the OSM Lake
// Wakatipu shoreline (relation 1636910): 0 land samples on raw
// or smoothed paths (rechecked 24 Dec 2026 at 50 m sampling,
// which also caught the Glenorchy line grazing a shore point —
// nudged east). Four runs are near-subsets of a longer sibling
// (Pigeon Island and 25 Mile inside Lake Face, One Mile inside
// Frankton, Jardines inside Kelvin Heights), so their
// intermediate points carry a ~300 m lane offset (west, west,
// south, west) tapering to the shared endpoints: without it
// 59–100% of each subset line sat within 100 m of its sibling
// and the pair read as one line at the fit zoom, the subset
// untappable wherever the sibling scored higher. Pixel offsets
// (mapOffsetPx) can't do this here — 9 px at the fit zoom is
// ~1 km, across the arm and onto land — so the lane is baked
// into the path, as at Taupō. Lane lines stay ≥250 m off shore
// except at their true endpoints. Rat Point is the
// elbow point at -45.075, 168.462 (LINZ), not the central-arm
// shore further east — an early draft put it there and made
// 25 Mile → Rat Point 17.6 km against the 9.7 km logged gate.
// Distances are path lengths (gate distances differ). Ideal
// windows are centred on each run's tailwind bearing ±20°
// (Taupō lesson, 23 Dec 2026). Safety: big cold lake, rarely
// above 12 °C even in summer (Water Nomads) — warm wetsuit,
// comms/flotation, plan bailouts; past 25 Mile there are no
// exit points before Rat Point and it gets rough.
// Per-arm forecast points (24 Dec 2026 thermal investigation):
// the old single mid-lake point (-45.03, 168.58) snapped to an
// 827 m mountain grid cell reading 0–2 kn while the arms read
// 9–13 kn. North = 25 Mile, central = Frankton (also the Weather
// tab series), south = Wye Creek.
const QT_NORTH: ForecastPoint = { lat: -45.002, lon: 168.430, label: '25 Mile Creek · north arm' };
const QT_CENTRAL: ForecastPoint = { lat: -45.025, lon: 168.720, label: 'Frankton · central arm' };
const QT_SOUTH: ForecastPoint = { lat: -45.128, lon: 168.735, label: 'Wye Creek · south arm' };

export const QUEENSTOWN_RUNS: Run[] = [
  { id: 'glenorchy-25mile', forecastPoint: QT_NORTH, mapHitPx: 14, path: [[-44.857, 168.378], [-44.88, 168.388], [-44.915, 168.403], [-44.95, 168.416], [-44.98, 168.428], [-45.002, 168.43]], name: 'Glenorchy → 25 Mile Creek', area: 'lake', distanceKm: '16.7', notes: 'North-arm run south from Glenorchy in a NNW–N (Water Nomads; Deep South Downwind course). Flat offshore start out of the Rees–Dart valley, bumps build down the lake; road alongside most of the way for bailouts. Cold water — warm wetsuit even in summer.',
    variants: [{ windMin: 296, windMax: 396, windOptMin: 326, windOptMax: 366, minWindKn: 12, tide: 'any' }] },
  { id: 'pigeon-island-25mile', forecastPoint: QT_NORTH, mapHitPx: 14, path: [[-44.94, 168.42], [-44.965, 168.4216], [-44.99, 168.4266], [-45.002, 168.43]], name: 'Pigeon Island → 25 Mile Creek', area: 'lake', distanceKm: '6.9', notes: 'Shorter north-arm start from the Pigeon Island boat ramp in a N, for when you need the bumps already formed to get going (Water Nomads). Road alongside for bailouts.',
    variants: [{ windMin: 303, windMax: 403, windOptMin: 333, windOptMax: 373, minWindKn: 12, tide: 'any' }] },
  { id: 'lake-face-rat-point', forecastPoint: QT_NORTH, mapHitPx: 14, path: [[-44.93, 168.42], [-44.96, 168.426], [-44.99, 168.43], [-45.01, 168.43], [-45.03, 168.434], [-45.04, 168.44], [-45.06, 168.45], [-45.072, 168.458]], name: 'Lake Face → Rat Point', area: 'lake', distanceKm: '16.2', notes: 'Logged run on race.downwind.app (12 uploads; its 17.5 km is gate-to-gate). Long north-arm run south to Rat Point at the elbow of the lake in a NNW–N. Past 25 Mile there are no exit points before Rat Point and it gets rough — experienced riders, carry comms.',
    variants: [{ windMin: 299, windMax: 399, windOptMin: 329, windOptMax: 369, minWindKn: 12, tide: 'any' }] },
  { id: '25mile-rat-point', forecastPoint: QT_NORTH, mapHitPx: 14, path: [[-45.002, 168.43], [-45.03, 168.431], [-45.04, 168.4362], [-45.06, 168.447], [-45.072, 168.458]], name: '25 Mile Creek → Rat Point', area: 'lake', distanceKm: '8.2', notes: 'Logged run on race.downwind.app (43 uploads, the most-logged Otago run; its 9.7 km is gate-to-gate). Committed section south to Rat Point in a NNW–N — no exit points and rough conditions past 25 Mile, do not attempt it unless you know exactly what you are doing (Water Nomads).',
    variants: [{ windMin: 294, windMax: 394, windOptMin: 324, windOptMax: 364, minWindKn: 12, tide: 'any' }] },
  { id: '12mile-onemile', forecastPoint: QT_CENTRAL, mapHitPx: 14, path: [[-45.065, 168.6], [-45.0625, 168.62], [-45.0525, 168.64], [-45.042, 168.648]], name: '12 Mile Delta → One Mile', area: 'lake', distanceKm: '4.8', notes: 'Logged run on race.downwind.app (4 uploads). Short central-arm run ENE to One Mile Creek in a WSW–W. Town-end boat traffic near the finish.',
    variants: [{ windMin: 186, windMax: 286, windOptMin: 216, windOptMax: 256, minWindKn: 12, tide: 'any' }] },
  { id: '12mile-frankton', forecastPoint: QT_CENTRAL, mapHitPx: 14, path: [[-45.065, 168.6], [-45.055, 168.632], [-45.042, 168.655], [-45.04, 168.67], [-45.03, 168.695], [-45.025, 168.72], [-45.024, 168.728]], name: '12 Mile Delta → Frankton Beach', area: 'lake', distanceKm: '11.2', notes: 'Deep South Downwind race course option for a W/SW. Central-arm run ENE past Queenstown Bay to Frankton Beach. Busy town water — ferries, jet boats and swim areas near the finish.',
    variants: [{ windMin: 196, windMax: 296, windOptMin: 226, windOptMax: 266, minWindKn: 12, tide: 'any' }] },
  { id: 'wye-creek-jardines', forecastPoint: QT_SOUTH, mapHitPx: 14, path: [[-45.128, 168.735], [-45.118, 168.7246], [-45.108, 168.7146], [-45.1, 168.71]], name: 'Wye Creek → Jardines', area: 'lake', distanceKm: '3.7', notes: 'Most popular South Arm run in a southerly (Water Nomads), NW across to Jardines (Homestead Bay). Big cold lake — southerly swell builds and a swim can be long; warm wetsuit, carry comms.',
    variants: [{ windMin: 98, windMax: 198, windOptMin: 128, windOptMax: 168, minWindKn: 12, tide: 'any' }] },
  { id: 'wye-creek-kelvin-heights', forecastPoint: QT_SOUTH, mapHitPx: 14, path: [[-45.128, 168.735], [-45.112, 168.722], [-45.09, 168.715], [-45.07, 168.712], [-45.056, 168.708]], name: 'Wye Creek → Kelvin Heights', area: 'lake', distanceKm: '8.4', notes: 'South Arm southerly run extended past Jardines to Kelvin Heights (Water Nomads). Long cold-water exposure — experienced riders, buddy or boat support, file a plan.',
    variants: [{ windMin: 115, windMax: 215, windOptMin: 145, windOptMax: 185, minWindKn: 12, tide: 'any' }] },
];

// Coromandel downwind runs (beta, Dec 2026, Steven-requested).
// Logged on race.downwind.app ("Coro" section, checked 25 Dec
// 2026): Tairua → Whiritoa 28.5 km gate (3 uploads),
// Onemana → Whangamatā 6.0 km gate (2), Tairua → Whangamatā
// 19.7 km gate (1) — gate-to-gate figures, shorter than the
// beach-to-beach lines drawn here, so notes say so. The segment
// runs joining the beaches Steven named (Tairua Beach, Pāuanui
// Beach, Onemana, Whangamatā, Whiritoa) are inferred from those
// documented beaches and the logged lines passing them, so they
// carry the unconfirmed label — as do the two beach-length runs
// Steven asked for the same day (Tairua Beach north → south,
// 1.2 km pocket beach; Pāuanui Beach north → south, ~2.7 km
// Royal Billy Point to South End; endpoints from the OSM beach
// polygons/coastline). The Pāuanui endpoint is the south side of
// the beach at South End, on the water edge — the first cut put
// it ~1.7 km offshore past the beach, which Steven flagged.
// Paths are approximate offshore
// lanes between beach endpoints, not GPS tracks, sampled against
// the OSM coastline 25 Dec 2026: 0 land samples; longer runs sit
// in lanes further offshore so overlapping lines stay separate
// (QA the same day moved the Whiritoa lane west off Slipper
// Island, where it passed 68 m from shore, and the Whangamatā
// lane east on its approach, where it grazed the headland at
// 77 m and crossed the Onemana lane).
// Windows are centred on each run's tailwind bearing ±20°
// (southbound coast, so a NNW–N; reverse variant a S), minimums
// 12 kn (15 for the long logged lines) — geometry-led beta, no
// guide gives degrees. Coast scoring: tide ignored, misaligned
// swell penalises, as Tauranga coast.
const coro = (tailDeg: number, minWindKn = 12): RunVariant[] => {
  // Normalise the tailwind bearing first: coro(362) stored its
  // reverse window at 492-592, wholly past 360, where inWindow's
  // dir/dir+360 candidates overstated outside-degrees near north.
  const tail = ((tailDeg % 360) + 360) % 360;
  // Label by the actual tailwind compass point: Tairua Beach is
  // a NW run (325°), calling it an "N run" contradicted its own
  // ideal window in the popup/card subtitle.
  const compass = (d: number): string =>
    ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
  return [
    { label: `${compass(tail)} run`, windMin: tail - 50, windMax: tail + 50, windOptMin: tail - 20, windOptMax: tail + 20, minWindKn, tide: 'any' },
    { label: `Reverse (${compass(tail + 180)})`, windMin: tail + 130, windMax: tail + 230, windOptMin: tail + 160, windOptMax: tail + 200, minWindKn, tide: 'any' },
  ];
};

export const COROMANDEL_RUNS: Run[] = [
  { id: 'tairua-beach', unconfirmed: true, mapHitPx: 14, path: [[-36.988, 175.858], [-36.992, 175.8615], [-36.9965, 175.8655]], name: 'Tairua Beach north → south', area: 'coast', distanceKm: '1.2', notes: 'Beach-length run down Tairua Ocean Beach in a NW, Pumpkin Hill end to the Paku Hill end. Short pocket beach — surf break and swim area along the way, harbour entrance just past the finish; walk back along the beach.', variants: coro(325) },
  { id: 'pauanui-beach', unconfirmed: true, mapHitPx: 14, path: [[-37.006, 175.865], [-37.011, 175.8675], [-37.016, 175.87], [-37.021, 175.873], [-37.0278, 175.8785]], name: 'Pāuanui Beach north → south', area: 'coast', distanceKm: '2.7', notes: 'Beach-length run down Pāuanui Beach in a NW–NNW, Royal Billy Point to the south end. Harbour entrance and bar at the start, surf breaks and the patrolled swim area along the way; walk or shuttle back.', variants: coro(334) },
  { id: 'tairua-pauanui', unconfirmed: true, mapHitPx: 14, path: [[-36.992, 175.868], [-37.004, 175.878], [-37.016, 175.882], [-37.0278, 175.8785]], name: 'Tairua Beach → Pāuanui Beach', area: 'coast', distanceKm: '4.3', notes: 'Short hop south past the Tairua Harbour entrance to the south end of Pāuanui Beach in a NNW. Harbour-entrance bar and boat traffic at the start; surf breaks and swim areas at both beaches.', variants: coro(347) },
  { id: 'pauanui-onemana', unconfirmed: true, mapHitPx: 14, path: [[-37.0278, 175.8785], [-37.0295, 175.888], [-37.04, 175.894], [-37.06, 175.90], [-37.09, 175.902], [-37.12, 175.90], [-37.15, 175.885]], name: 'Pāuanui Beach → Onemana', area: 'coast', distanceKm: '14.7', notes: 'From the south end of Pāuanui Beach south past Ōpoutere Beach to Onemana in a northerly. Long beach with few exits between Ōpoutere and Onemana — check the landing and shuttle before committing.', variants: coro(358) },
  { id: 'onemana-whangamata', mapHitPx: 14, path: [[-37.15, 175.885], [-37.17, 175.90], [-37.192, 175.902], [-37.205, 175.89]], name: 'Onemana → Whangamatā', area: 'coast', distanceKm: '6.8', notes: 'Logged run on race.downwind.app (2 uploads; its 6.0 km is gate-to-gate). South to Whangamatā Beach in a northerly, finishing clear of the harbour bar and surf club patrol area.', variants: coro(356) },
  { id: 'whangamata-whiritoa', unconfirmed: true, mapHitPx: 14, path: [[-37.205, 175.89], [-37.22, 175.905], [-37.23, 175.905], [-37.255, 175.915], [-37.284, 175.91]], name: 'Whangamatā → Whiritoa', area: 'coast', distanceKm: '9.4', notes: 'South past the Whangamatā harbour entrance to Whiritoa Beach in a NNW. Bar, boat traffic and surf breaks near the start; rocky coast before Whiritoa.', variants: coro(349) },
  { id: 'tairua-whangamata', mapHitPx: 14, path: [[-36.992, 175.868], [-37.01, 175.902], [-37.06, 175.915], [-37.10, 175.915], [-37.14, 175.91], [-37.175, 175.908], [-37.194, 175.9035], [-37.205, 175.89]], name: 'Tairua → Whangamatā', area: 'coast', distanceKm: '26.0', notes: 'Logged run on race.downwind.app (1 upload; its 19.7 km is gate-to-gate, beach-to-beach is longer). The full coast south past Pāuanui, Ōpoutere and Onemana in a northerly — long open-coast exposure, experienced riders, buddy or boat support, file a plan.', variants: coro(355, 15) },
  { id: 'tairua-whiritoa', mapHitPx: 14, path: [[-36.992, 175.868], [-37.01, 175.905], [-37.02, 175.91], [-37.07, 175.92], [-37.12, 175.92], [-37.17, 175.915], [-37.21, 175.91], [-37.25, 175.925], [-37.284, 175.91]], name: 'Tairua → Whiritoa', area: 'coast', distanceKm: '34.9', notes: 'Logged run on race.downwind.app (3 uploads; its 28.5 km is gate-to-gate, beach-to-beach is longer). The big Coromandel coast run south past Whangamatā to Whiritoa in a northerly — expert open-coast run, no easy bailouts for long stretches, carry comms and file a plan.', variants: coro(353, 15) },
];
