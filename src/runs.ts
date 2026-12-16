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
  distanceKm?: string;
  notes: string;
  variants: RunVariant[];
  // Approximate [lat, lng] start/end for the map view. Refine from the
  // Spot Guide KML export for exact lines.
  path: [number, number][];
}

const coast = (min = 310): RunVariant[] => [
  { label: 'NW run', windMin: min, windMax: 360, windOptMin: 310, windOptMax: 340, minWindKn: 12, tide: 'any' },
  { label: 'Reverse (SE)', windMin: 70, windMax: 110, windOptMin: 90, windOptMax: 110, minWindKn: 12, tide: 'any' },
];

export const RUNS: Run[] = [
  { id: 'sulphur-point', path: [[-37.662,176.172],[-37.655,176.180]], name: 'Sulphur Point', area: 'harbour', distanceKm: '1.2', notes: 'More wind the better. Watch out for yachts on race days (Wednesday afternoons).',
    variants: [{ windMin: 230, windMax: 290, windOptMin: 240, windOptMax: 260, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 }] },
  { id: 'tongaroa', path: [[-37.640,176.168],[-37.642,176.183]], name: 'Tongaroa → Pilot Bay', area: 'harbour', notes: 'Needs 20+ kn to be really good. More northerly wind enables longer runs down Stella Channel.',
    variants: [{ windMin: 200, windMax: 280, windOptMin: 240, windOptMax: 260, minWindKn: 20, tide: 'outgoing', tideOffsetH: 1 }] },
  { id: 'maketu-jetty', path: [[-37.638,176.140],[-37.632,176.152]], name: 'Maketu Jetty', area: 'harbour', notes: 'Can get amazing bumps here.',
    variants: [{ windMin: 250, windMax: 280, windOptMin: 255, windOptMax: 275, minWindKn: 12, tide: 'incoming', tideOffsetH: 1 }] },
  { id: 'down-the-guts', path: [[-37.665,176.182],[-37.645,176.190]], name: 'Down the Guts', area: 'harbour', notes: 'Main harbour channel. Reverse run on incoming tide with southerly wind.',
    variants: [
      { label: 'Outgoing (N wind)', windMin: 350, windMax: 380, windOptMin: 355, windOptMax: 375, minWindKn: 12, tide: 'outgoing', tideOffsetH: 2 },
      { label: 'Reverse (S wind)', windMin: 180, windMax: 200, windOptMin: 185, windOptMax: 195, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 },
    ] },
  { id: 'pink-buoy', path: [[-37.660,176.175],[-37.650,176.185]], name: 'Pink Buoy', area: 'harbour', notes: 'Reverse possible on outgoing with NE wind, but minimal fetch, sheltered by the Mount.',
    variants: [
      { windMin: 200, windMax: 250, windOptMin: 215, windOptMax: 235, minWindKn: 12, tide: 'incoming', tideOffsetH: 1 },
      { label: 'Reverse (NE wind)', windMin: 25, windMax: 60, windOptMin: 35, windOptMax: 50, minWindKn: 15, tide: 'outgoing', tideOffsetH: 1 },
    ] },
  { id: 'town-reach', path: [[-37.665,176.172],[-37.685,176.166]], name: 'Town Reach', area: 'harbour', notes: 'Best in a straight southerly on the incoming tide.',
    variants: [{ windMin: 160, windMax: 200, windOptMin: 170, windOptMax: 190, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 }] },
  { id: 'entrance', path: [[-37.628,176.180],[-37.640,176.182]], name: 'Entrance DW', area: 'harbour', notes: 'Extreme — experienced riders only. Current ~7 kn, expect wash-outs and paddle-backs along the rocks. Watch vessel movements.',
    variants: [{ windMin: 340, windMax: 370, windOptMin: 345, windOptMax: 360, minWindKn: 15, tide: 'outgoing', tideOffsetH: 1 }] },
  { id: 'speed-creek', path: [[-37.652,176.168],[-37.660,176.178]], name: 'Speed Creek', area: 'harbour', notes: 'Very fast current, technical close-period bumps. Enter/exit at Sulphur Point yacht club.',
    variants: [{ windMin: 340, windMax: 380, windOptMin: 350, windOptMax: 370, minWindKn: 18, tide: 'outgoing', tideOffsetH: 2 }] },
  { id: 'te-puna', path: [[-37.672,176.108],[-37.650,176.140],[-37.642,176.183]], name: 'Te Puna → Pilot Bay', area: 'harbour', distanceKm: '10', notes: 'Slow-moving bay run; best bumps in Western Channel. Big paddle if wind drops.',
    variants: [{ windMin: 225, windMax: 270, windOptMin: 235, windOptMax: 260, minWindKn: 12, tide: 'incoming', tideOffsetH: 2 }] },
  { id: 'pg-arataki', path: [[-37.628,176.200],[-37.650,176.225],[-37.665,176.235]], name: 'Playground → Arataki', area: 'coast', distanceKm: '7.5', notes: 'Paddle 1.5 km+ offshore east of Rabbit Island into the wind line.',
    variants: coast() },
  { id: 'pg-papamoa-domain', path: [[-37.628,176.200],[-37.660,176.245],[-37.695,176.285]], name: 'Playground → Papamoa Domain', area: 'coast', distanceKm: '12–13', notes: 'Paddle 1.5 km+ offshore east of Rabbit Island into the wind line.',
    variants: coast() },
  { id: 'pg-papamoa-east', path: [[-37.628,176.200],[-37.670,176.260],[-37.725,176.345]], name: 'Playground → Papamoa East', area: 'coast', distanceKm: '18–19', notes: 'Paddle 1.5 km+ offshore east of Rabbit Island into the wind line.',
    variants: coast() },
  { id: 'pg-maketu', path: [[-37.628,176.200],[-37.685,176.290],[-37.730,176.375],[-37.762,176.455]], name: 'Playground → Maketu', area: 'coast', distanceKm: '28–30', notes: 'The big one. Paddle 1.5 km+ offshore east of Rabbit Island.',
    variants: coast(280) },
  { id: 'sunbrae', path: [[-37.705,176.305],[-37.725,176.345]], name: 'Sunbrae → Papamoa East', area: 'coast', distanceKm: '11.5', notes: 'Cross-offshore; slow, size up the foil. Very organised when it lines up.',
    variants: [{ windMin: 250, windMax: 290, windOptMin: 270, windOptMax: 280, minWindKn: 15, tide: 'any' }] },
];
