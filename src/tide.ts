// Tide predictions from LINZ harmonic constituents (Tauranga,
// Wellington and Auckland stations),
// computed locally — no API call, works offline, DST-safe (all maths
// on UTC instants; NZ local time is only a display concern).
//
// Why: Open-Meteo's modelled sea level ran ~45–52 min early against
// LINZ predictions (checked 21 Dec 2026), and tide is 45% of a
// harbour run's score, so every harbour window was scored ~50 min
// early. The harmonic sum below reproduces LINZ's published 2026
// Tauranga table (1,410 high/low waters) with mean time error
// 0.9 min, max 2.5 min, mean height error 0.04 m (tables print
// heights to 0.1 m and use an older constituent set).
//
// Constituents: LINZ station 073 (Tauranga, analysis of hourly
// heights 01/01/2006–31/12/2025), station 071 (Wellington,
// 01/01/2007–31/12/2025) and station 070 (Auckland,
// 01/01/2004–31/12/2025), from NZ_Tide_Constituents_2025.zip
// (https://www.linz.govt.nz/products-services/data/types-linz-data/
// sea-level-data/tide-constituents). Amplitudes converted cm → m;
// phases converted from NZST (UTC+12, the file's TIME ZONE = 180°)
// to Greenwich g with G = g − speed × 12 h. Heights are metres above
// the station's chart datum (Z0 = mean sea level above chart datum).
// This work is based on Toitū Te Whenua Land Information New Zealand
// data which are licensed by Toitū Te Whenua Land Information New
// Zealand for re-use under the Creative Commons Attribution 4.0
// International licence. Astronomical prediction only — wind and
// pressure move the real water level; not for navigation.
//
// Method: standard harmonic sum h(t) = Z0 + Σ f·H·cos(V0 + u − g),
// V0 from Doodson coefficients over mean astronomical arguments,
// f/u nodal corrections from the IHO TWCWG Annex A formulas for the
// fundamental constituents, compound constituents combining their
// members' corrections (u = Σ factor·u, f = Π f^|factor|).

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

/** Mean sea level above Tauranga chart datum, metres (LINZ Z0). */
export const TIDE_Z0_M = 1.13084;

export type TideStation = 'tauranga' | 'wellington' | 'auckland';

interface Constituent {
  name: string;
  amplitudeM: number;
  /** Greenwich phase lag g, degrees. */
  phaseDeg: number;
  /** Doodson coefficients [τ, s, h, p, N′, p′, 90°]. */
  coefficients: readonly number[];
  /** Compound members for nodal correction: [name, factor]. */
  members?: readonly (readonly [string, number])[];
}

const TAURANGA_CONSTITUENTS: readonly Constituent[] = [
  { name: 'Sa', amplitudeM: 0.043580, phaseDeg: 102.5372, coefficients: [0, 0, 1, 0, 0, 0, 0] },
  { name: 'O1', amplitudeM: 0.012604, phaseDeg: 326.5636, coefficients: [1, -1, 0, 0, 0, 0, 1] },
  { name: 'P1', amplitudeM: 0.016888, phaseDeg: 355.7728, coefficients: [1, 1, -2, 0, 0, 0, 1] },
  { name: 'S1', amplitudeM: 0.009689, phaseDeg: 74.2000, coefficients: [1, 1, -1, 0, 0, 0, 0] },
  { name: 'K1', amplitudeM: 0.053955, phaseDeg: 359.3072, coefficients: [1, 1, 0, 0, 0, 0, -1] },
  { name: 'J1', amplitudeM: 0.004385, phaseDeg: 25.9047, coefficients: [1, 2, 0, -1, 0, 0, -1] },
  { name: 'eps2', amplitudeM: 0.004371, phaseDeg: 171.0340, coefficients: [2, -3, 2, 1, 0, 0, 0], members: [['M2', 1]] },
  { name: '2N2', amplitudeM: 0.017989, phaseDeg: 166.0157, coefficients: [2, -2, 0, 2, 0, 0, 0], members: [['M2', 1]] },
  { name: 'mu2', amplitudeM: 0.018108, phaseDeg: 177.9815, coefficients: [2, -2, 2, 0, 0, 0, 0], members: [['M2', 1]] },
  { name: 'N2', amplitudeM: 0.145178, phaseDeg: 183.3432, coefficients: [2, -1, 0, 1, 0, 0, 0], members: [['M2', 1]] },
  { name: 'nu2', amplitudeM: 0.028151, phaseDeg: 184.7190, coefficients: [2, -1, 2, -1, 0, 0, 0], members: [['M2', 1]] },
  { name: 'M2', amplitudeM: 0.703039, phaseDeg: 210.5408, coefficients: [2, 0, 0, 0, 0, 0, 0] },
  { name: 'M(KS)2', amplitudeM: 0.003716, phaseDeg: 84.8180, coefficients: [2, 0, 1, 0, 0, -1, 0], members: [['M2', 1], ['K2', 1], ['S2', -1]] },
  { name: 'lambda2', amplitudeM: 0.007481, phaseDeg: 221.4525, coefficients: [2, 1, -2, 1, 0, 0, -2], members: [['M2', 1]] },
  { name: 'L2', amplitudeM: 0.024249, phaseDeg: 223.9583, coefficients: [2, 1, 0, -1, 0, 0, -2] },
  { name: 'T2', amplitudeM: 0.008266, phaseDeg: 307.5428, coefficients: [2, 2, -3, 0, 0, 1, 0] },
  { name: 'S2', amplitudeM: 0.088568, phaseDeg: 276.5400, coefficients: [2, 2, -2, 0, 0, 0, 0] },
  { name: 'K2', amplitudeM: 0.020536, phaseDeg: 263.4844, coefficients: [2, 2, 0, 0, 0, 0, 0] },
  { name: 'MO3', amplitudeM: 0.002088, phaseDeg: 237.2441, coefficients: [3, -1, 0, 0, 0, 0, 1], members: [['M2', 1], ['O1', 1]] },
  { name: 'M3', amplitudeM: 0.004537, phaseDeg: 29.6461, coefficients: [3, 0, 0, 0, 0, 0, 0], members: [['M2', 1.5]] },
  { name: 'MK3', amplitudeM: 0.002815, phaseDeg: 343.1381, coefficients: [3, 1, 0, 0, 0, 0, -1], members: [['M2', 1], ['K1', 1]] },
  { name: 'SK3', amplitudeM: 0.003496, phaseDeg: 139.0971, coefficients: [3, 3, -2, 0, 0, 0, -1], members: [['S2', 1], ['K1', 1]] },
  { name: 'MN4', amplitudeM: 0.008215, phaseDeg: 191.5942, coefficients: [4, -1, 0, 1, 0, 0, 0], members: [['M2', 1], ['N2', 1]] },
  { name: 'M4', amplitudeM: 0.017669, phaseDeg: 216.7615, coefficients: [4, 0, 0, 0, 0, 0, 0], members: [['M2', 2]] },
  { name: 'MS4', amplitudeM: 0.003975, phaseDeg: 290.0509, coefficients: [4, 2, -2, 0, 0, 0, 0], members: [['M2', 1], ['S2', 1]] },
  { name: '2MK5', amplitudeM: 0.001503, phaseDeg: 68.5584, coefficients: [5, 1, 0, 0, 0, 0, -1], members: [['M2', 2], ['K1', 1]] },
  { name: '2MN6', amplitudeM: 0.006206, phaseDeg: 266.8550, coefficients: [6, -1, 0, 1, 0, 0, 0], members: [['M2', 2], ['N2', 1]] },
  { name: 'M6', amplitudeM: 0.011565, phaseDeg: 296.2123, coefficients: [6, 0, 0, 0, 0, 0, 0], members: [['M2', 3]] },
  { name: '2MS6', amplitudeM: 0.002746, phaseDeg: 358.8016, coefficients: [6, 2, -2, 0, 0, 0, 0], members: [['M2', 2], ['S2', 1]] },
  { name: 'M8', amplitudeM: 0.002045, phaseDeg: 220.4330, coefficients: [8, 0, 0, 0, 0, 0, 0], members: [['M2', 4]] },
];

// Wellington (LINZ 071): smaller range than Tauranga (M2 0.49 m vs
// 0.70 m; springs ~1.3 m). Same conversion as Tauranga above.
const WELLINGTON_Z0_M = 1.155935;
const WELLINGTON_CONSTITUENTS: readonly Constituent[] = [
  { name: 'Q1', amplitudeM: 0.009363, phaseDeg: 206.8861, coefficients: [1, -2, 0, 1, 0, 0, 1] },
  { name: 'O1', amplitudeM: 0.032801, phaseDeg: 219.7736, coefficients: [1, -1, 0, 0, 0, 0, 1] },
  { name: 'P1', amplitudeM: 0.009580, phaseDeg: 262.7928, coefficients: [1, 1, -2, 0, 0, 0, 1] },
  { name: 'K1', amplitudeM: 0.025618, phaseDeg: 266.9072, coefficients: [1, 1, 0, 0, 0, 0, -1] },
  { name: '2N2', amplitudeM: 0.015862, phaseDeg: 88.8557, coefficients: [2, -2, 0, 2, 0, 0, 0], members: [['M2', 1]] },
  { name: 'mu2', amplitudeM: 0.018583, phaseDeg: 94.5915, coefficients: [2, -2, 2, 0, 0, 0, 0], members: [['M2', 1]] },
  { name: 'N2', amplitudeM: 0.121258, phaseDeg: 115.5932, coefficients: [2, -1, 0, 1, 0, 0, 0], members: [['M2', 1]] },
  { name: 'nu2', amplitudeM: 0.023247, phaseDeg: 119.6790, coefficients: [2, -1, 2, -1, 0, 0, 0], members: [['M2', 1]] },
  { name: 'H1', amplitudeM: 0.005078, phaseDeg: 124.7135, coefficients: [2, 0, -1, 0, 0, 0, 0], members: [['M2', 1]] },
  { name: 'M2', amplitudeM: 0.485869, phaseDeg: 148.3908, coefficients: [2, 0, 0, 0, 0, 0, 0] },
  { name: 'M(KS)2', amplitudeM: 0.005518, phaseDeg: 103.6880, coefficients: [2, 0, 1, 0, 0, 0, 0], members: [['M2', 1], ['K2', 1], ['S2', -1]] },
  { name: 'L2', amplitudeM: 0.007225, phaseDeg: 150.3183, coefficients: [2, 1, 0, -1, 0, 0, -2] },
  { name: 'T2', amplitudeM: 0.006945, phaseDeg: 321.9828, coefficients: [2, 2, -3, 0, 0, 1, 0] },
  { name: 'S2', amplitudeM: 0.024594, phaseDeg: 353.8500, coefficients: [2, 2, -2, 0, 0, 0, 0] },
  { name: 'K2', amplitudeM: 0.009865, phaseDeg: 29.0144, coefficients: [2, 2, 0, 0, 0, 0, 0] },
  { name: 'M3', amplitudeM: 0.006770, phaseDeg: 10.8761, coefficients: [3, 0, 0, 0, 0, 0, 0], members: [['M2', 1.5]] },
  { name: 'SO3', amplitudeM: 0.003813, phaseDeg: 285.3335, coefficients: [3, 1, -2, 0, 0, 0, 1], members: [['S2', 1], ['O1', 1]] },
  { name: 'SK3', amplitudeM: 0.004587, phaseDeg: 34.1671, coefficients: [3, 3, -2, 0, 0, 0, -1], members: [['S2', 1], ['K1', 1]] },
  { name: 'MN4', amplitudeM: 0.002971, phaseDeg: 249.2142, coefficients: [4, -1, 0, 1, 0, 0, 0], members: [['M2', 1], ['N2', 1]] },
  { name: 'M4', amplitudeM: 0.009137, phaseDeg: 278.4215, coefficients: [4, 0, 0, 0, 0, 0, 0], members: [['M2', 2]] },
  { name: 'MS4', amplitudeM: 0.004809, phaseDeg: 327.1209, coefficients: [4, 2, -2, 0, 0, 0, 0], members: [['M2', 1], ['S2', 1]] },
  { name: 'M6', amplitudeM: 0.004326, phaseDeg: 134.0523, coefficients: [6, 0, 0, 0, 0, 0, 0], members: [['M2', 3]] },
  { name: '2MS6', amplitudeM: 0.004172, phaseDeg: 180.9216, coefficients: [6, 2, -2, 0, 0, 0, 0], members: [['M2', 2], ['S2', 1]] },
];

// Auckland (LINZ 070): the big range of the three (M2 1.14 m,
// springs ~2.9 m, HAT 3.74 m). Same conversion as above; the
// file's LDA2 is lambda2 and H2 takes M(KS)2's nodal members.
const AUCKLAND_Z0_M = 1.94345;
const AUCKLAND_CONSTITUENTS: readonly Constituent[] = [
  { name: 'Sa', amplitudeM: 0.049046, phaseDeg: 98.9072, coefficients: [0, 0, 1, 0, 0, 0, 0] },
  { name: 'O1', amplitudeM: 0.017485, phaseDeg: 322.7036, coefficients: [1, -1, 0, 0, 0, 0, 1] },
  { name: 'P1', amplitudeM: 0.023451, phaseDeg: 350.0528, coefficients: [1, 1, -2, 0, 0, 0, 1] },
  { name: 'S1', amplitudeM: 0.004938, phaseDeg: 58.7700, coefficients: [1, 1, -1, 0, 0, 0, 0] },
  { name: 'K1', amplitudeM: 0.070875, phaseDeg: 355.4072, coefficients: [1, 1, 0, 0, 0, 0, -1] },
  { name: 'J1', amplitudeM: 0.005602, phaseDeg: 18.1047, coefficients: [1, 2, 0, -1, 0, 0, -1] },
  { name: 'eps2', amplitudeM: 0.007662, phaseDeg: 174.0340, coefficients: [2, -3, 2, 1, 0, 0, 0], members: [['M2', 1]] },
  { name: '2N2', amplitudeM: 0.030063, phaseDeg: 173.8257, coefficients: [2, -2, 0, 2, 0, 0, 0], members: [['M2', 1]] },
  { name: 'mu2', amplitudeM: 0.032616, phaseDeg: 181.2215, coefficients: [2, -2, 2, 0, 0, 0, 0], members: [['M2', 1]] },
  { name: 'N2', amplitudeM: 0.233332, phaseDeg: 190.3932, coefficients: [2, -1, 0, 1, 0, 0, 0], members: [['M2', 1]] },
  { name: 'nu2', amplitudeM: 0.045285, phaseDeg: 192.8990, coefficients: [2, -1, 2, -1, 0, 0, 0], members: [['M2', 1]] },
  { name: 'H1', amplitudeM: 0.007108, phaseDeg: 141.5135, coefficients: [2, 0, -1, 0, 0, 0, 0], members: [['M2', 1]] },
  { name: 'M2', amplitudeM: 1.141986, phaseDeg: 216.6908, coefficients: [2, 0, 0, 0, 0, 0, 0] },
  { name: 'H2', amplitudeM: 0.003319, phaseDeg: 154.9280, coefficients: [2, 0, 1, 0, 0, 0, 0], members: [['M2', 1], ['K2', 1], ['S2', -1]] },
  { name: 'lambda2', amplitudeM: 0.010286, phaseDeg: 223.0625, coefficients: [2, 1, -2, 1, 0, 0, -2], members: [['M2', 1]] },
  { name: 'L2', amplitudeM: 0.031061, phaseDeg: 232.0583, coefficients: [2, 1, 0, -1, 0, 0, -2] },
  { name: 'T2', amplitudeM: 0.013939, phaseDeg: 311.9228, coefficients: [2, 2, -3, 0, 0, 1, 0] },
  { name: 'S2', amplitudeM: 0.177299, phaseDeg: 275.2400, coefficients: [2, 2, -2, 0, 0, 0, 0] },
  { name: 'K2', amplitudeM: 0.043164, phaseDeg: 263.1944, coefficients: [2, 2, 0, 0, 0, 0, 0] },
  { name: 'M3', amplitudeM: 0.013797, phaseDeg: 40.5761, coefficients: [3, 0, 0, 0, 0, 0, 0], members: [['M2', 1.5]] },
  { name: 'SK3', amplitudeM: 0.013966, phaseDeg: 159.4971, coefficients: [3, 3, -2, 0, 0, 0, -1], members: [['S2', 1], ['K1', 1]] },
  { name: 'M4', amplitudeM: 0.026390, phaseDeg: 137.2415, coefficients: [4, 0, 0, 0, 0, 0, 0], members: [['M2', 2]] },
  { name: 'MS4', amplitudeM: 0.013403, phaseDeg: 223.1909, coefficients: [4, 2, -2, 0, 0, 0, 0], members: [['M2', 1], ['S2', 1]] },
  { name: '2MN6', amplitudeM: 0.006850, phaseDeg: 292.4950, coefficients: [6, -1, 0, 1, 0, 0, 0], members: [['M2', 2], ['N2', 1]] },
  { name: 'M6', amplitudeM: 0.011327, phaseDeg: 324.5123, coefficients: [6, 0, 0, 0, 0, 0, 0], members: [['M2', 3]] },
  { name: '2MS6', amplitudeM: 0.004691, phaseDeg: 329.6516, coefficients: [6, 2, -2, 0, 0, 0, 0], members: [['M2', 2], ['S2', 1]] },
  { name: 'M8', amplitudeM: 0.004676, phaseDeg: 287.8130, coefficients: [8, 0, 0, 0, 0, 0, 0], members: [['M2', 4]] },
];

const STATIONS: Record<TideStation, { z0M: number; constituents: readonly Constituent[] }> = {
  tauranga: { z0M: TIDE_Z0_M, constituents: TAURANGA_CONSTITUENTS },
  wellington: { z0M: WELLINGTON_Z0_M, constituents: WELLINGTON_CONSTITUENTS },
  auckland: { z0M: AUCKLAND_Z0_M, constituents: AUCKLAND_CONSTITUENTS },
};

// Members lookup for nodal corrections: member names are shared
// across stations, so one map over both sets is enough.
const BY_NAME = new Map(
  [...TAURANGA_CONSTITUENTS, ...WELLINGTON_CONSTITUENTS, ...AUCKLAND_CONSTITUENTS].map((c) => [c.name, c]),
);

interface Astro {
  /** Doodson argument values [τ, s, h, p, N′, p′, 90°], degrees. */
  values: number[];
  /** Lunar node longitude N, radians (nodal corrections). */
  nodeRad: number;
  /** Lunar perigee longitude p, radians (L2 correction). */
  perigeeRad: number;
}

// Mean astronomical arguments as polynomials in Julian centuries from
// J2000 (standard tidal polynomials; obliquity not needed for the
// IHO f/u formulas used here, which take N and p only).
function astro(time: Date): Astro {
  const jd = time.getTime() / 86_400_000 + 2440587.5;
  const t = (jd - 2451545) / 36525;
  const poly = (coeffs: readonly number[]) =>
    coeffs.reduce((sum, c, i) => sum + c * t ** i, 0);
  const wrap = (deg: number) => ((deg % 360) + 360) % 360;
  const s = wrap(poly([218.3164591, 481267.88134236, -0.0013268, 1 / 538841 - 1 / 65194000]));
  const h = wrap(poly([280.46645, 36000.76983, 0.0003032]));
  const p = wrap(poly([83.353243, 4069.0137111, -0.0103238, -1 / 80053, 1 / 18999000]));
  const node = wrap(poly([125.044555, -1934.1361849, 0.0020762, 1 / 467410, -1 / 60616000]));
  const pp = wrap(poly([280.46645 - 357.5291, 36000.76932 - 35999.0503, 0.0003032 + 0.0001559, 0.00000048]));
  // Mean lunar time τ = Greenwich hour angle + h − s.
  const tau = (jd - Math.floor(jd)) * 360 + h - s;
  return {
    values: [tau, s, h, p, -node, pp, 90],
    nodeRad: node * D2R,
    perigeeRad: p * D2R,
  };
}

interface NodalCorrection { f: number; uDeg: number }

// IHO TWCWG Annex A f/u for the fundamental constituents in the set;
// compounds combine members. Solar constituents (Sa, P1, S1, T2, S2)
// have no nodal correction.
function correction(name: string, a: Astro): NodalCorrection {
  const N = a.nodeRad;
  const p = a.perigeeRad;
  switch (name) {
    case 'O1':
    case 'Q1': // Q1 takes O1's nodal correction (same species)
      return {
        f: 1.0176 + 0.1871 * Math.cos(N) - 0.0147 * Math.cos(2 * N),
        uDeg: 10.8 * Math.sin(N) - 1.34 * Math.sin(2 * N) + 0.19 * Math.sin(3 * N),
      };
    case 'K1':
      return {
        f: 1.006 + 0.115 * Math.cos(N) - 0.0088 * Math.cos(2 * N) + 0.0006 * Math.cos(3 * N),
        uDeg: -8.86 * Math.sin(N) + 0.68 * Math.sin(2 * N) - 0.07 * Math.sin(3 * N),
      };
    case 'J1':
      return {
        f: 1.1029 + 0.1676 * Math.cos(N) - 0.017 * Math.cos(2 * N) + 0.0016 * Math.cos(3 * N),
        uDeg: -12.94 * Math.sin(N) + 1.34 * Math.sin(2 * N) - 0.19 * Math.sin(3 * N),
      };
    case 'M2':
      return {
        f: 1.0007 - 0.0373 * Math.cos(N) + 0.0002 * Math.cos(2 * N),
        uDeg: -2.14 * Math.sin(N),
      };
    case 'K2':
      return {
        f: 1.0246 + 0.2863 * Math.cos(N) + 0.0083 * Math.cos(2 * N) - 0.0015 * Math.cos(3 * N),
        uDeg: -17.74 * Math.sin(N) + 0.68 * Math.sin(2 * N) - 0.04 * Math.sin(3 * N),
      };
    case 'M3':
      return { f: correction('M2', a).f ** 1.5, uDeg: -3.21 * Math.sin(N) };
    case 'L2': {
      const fSinU = -0.2505 * Math.sin(2 * p) - 0.1102 * Math.sin(2 * p - N)
        - 0.0156 * Math.sin(2 * p - 2 * N) - 0.037 * Math.sin(N);
      const fCosU = 1 - 0.2505 * Math.cos(2 * p) - 0.1102 * Math.cos(2 * p - N)
        - 0.0156 * Math.cos(2 * p - 2 * N) - 0.037 * Math.cos(N);
      return { f: Math.hypot(fSinU, fCosU), uDeg: R2D * Math.atan2(fSinU, fCosU) };
    }
    default: {
      let f = 1;
      let uDeg = 0;
      for (const [member, factor] of BY_NAME.get(name)?.members ?? []) {
        const m = correction(member, a);
        uDeg += factor * m.uDeg;
        f *= m.f ** Math.abs(factor);
      }
      return { f, uDeg };
    }
  }
}

/** Predicted tide height, metres above the station's chart datum. */
export function tideHeightM(time: Date, station: TideStation): number {
  const a = astro(time);
  const { z0M, constituents } = STATIONS[station];
  let height = z0M;
  for (const c of constituents) {
    const v0 = c.coefficients.reduce((sum, k, i) => sum + k * a.values[i], 0);
    const { f, uDeg } = correction(c.name, a);
    height += f * c.amplitudeM * Math.cos((v0 + uDeg - c.phaseDeg) * D2R);
  }
  return height;
}

export interface TideExtreme {
  time: Date;
  type: 'high' | 'low';
  heightM: number;
}

const STEP_MS = 5 * 60_000;

/**
 * High/low waters in [start, end], found by scanning at 5-minute
 * steps and refining each turning point with a parabola through its
 * neighbours (sub-minute timing; a raw 5-min grid would quantise
 * extrema to the step).
 */
export function tideExtremaBetween(start: Date, end: Date, station: TideStation): TideExtreme[] {
  const startMs = start.getTime();
  const endMs = end.getTime();
  if (!(endMs > startMs)) return [];
  // One step of margin either side so an extremum just inside the
  // window still has both neighbours.
  const times: number[] = [];
  const heights: number[] = [];
  for (let ms = startMs - STEP_MS; ms <= endMs + STEP_MS; ms += STEP_MS) {
    times.push(ms);
    heights.push(tideHeightM(new Date(ms), station));
  }
  const extrema: TideExtreme[] = [];
  for (let i = 1; i < heights.length - 1; i++) {
    const [y0, y1, y2] = [heights[i - 1], heights[i], heights[i + 1]];
    const isHigh = y1 >= y0 && y1 > y2;
    const isLow = y1 <= y0 && y1 < y2;
    if (!isHigh && !isLow) continue;
    const denom = y0 - 2 * y1 + y2;
    const offset = denom === 0 ? 0 : 0.5 * (y0 - y2) / denom; // in steps, |offset| ≤ ½
    const timeMs = times[i] + offset * STEP_MS;
    if (timeMs < startMs || timeMs > endMs) continue;
    extrema.push({
      time: new Date(timeMs),
      type: isHigh ? 'high' : 'low',
      heightM: y1 - 0.25 * (y0 - y2) * offset,
    });
  }
  return extrema;
}

export interface TideState {
  heightM: number;
  tide: 'incoming' | 'outgoing';
  /** Fractional hours since the last low/high water. */
  hoursSinceLow: number;
  hoursSinceHigh: number;
}

/**
 * Tide state at an instant, from extrema bracketing it (searched
 * ±14 h, more than a full semidiurnal cycle, so both a previous high
 * and low always exist). Direction is by the most recent turning
 * point: after low = incoming, after high = outgoing.
 */
export function tideStateAt(time: Date, extrema: readonly TideExtreme[] | undefined, station: TideStation): TideState {
  const ms = time.getTime();
  const marks = extrema ?? tideExtremaBetween(
    new Date(ms - 14 * 3_600_000), new Date(ms + 14 * 3_600_000), station,
  );
  let lastLow: number | undefined;
  let lastHigh: number | undefined;
  for (const m of marks) {
    const t = m.time.getTime();
    if (t > ms) break;
    if (m.type === 'low') lastLow = t;
    else lastHigh = t;
  }
  // Callers passing a series-wide extrema list must bracket `time`;
  // the fallback keeps the Hour interface total rather than throwing
  // in a render path. 99 is the existing "unknown" sentinel scoring
  // and the UI already handle.
  const since = (t: number | undefined) => (t === undefined ? 99 : (ms - t) / 3_600_000);
  return {
    heightM: tideHeightM(time, station),
    tide: (lastLow ?? -Infinity) > (lastHigh ?? -Infinity) ? 'incoming' : 'outgoing',
    hoursSinceLow: since(lastLow),
    hoursSinceHigh: since(lastHigh),
  };
}
