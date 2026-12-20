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
}

export interface Run {
  id: string;
  name: string;
  area: 'harbour' | 'coast';
  // Inconvenient to access (Steven-set 21 Dec 2026): ranks as if
  // 20 points lower, so it only tops a convenient run when its
  // actual score is 20+ higher. Displayed scores stay actual —
  // the penalty lives in ranking only (daylogic rankScore).
  inconvenient?: boolean;
  distanceKm?: string;
  notes: string;
  variants: RunVariant[];
  // [lat, lng] line for the map view, from the Spot Guide's KML export
  // (coast lines re-oriented so the first point is the start).
  path: [number, number][];
}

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
