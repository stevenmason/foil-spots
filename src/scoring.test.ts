import { describe, expect, it } from 'vitest';
import { AUCKLAND_RUNS, RUNS, WELLINGTON_RUNS, type Run, type RunVariant } from './runs';
import {
  directionScore, directionVsIdeal, directionWord, light, scoreRun,
  strengthScore, strengthWord, swellComponentPenalty, swellScore, tideWord,
} from './scoring';
import { makeHour } from './test-helpers';
import type { Hour } from './weather';

const byId = (id: string): Run => RUNS.find((r) => r.id === id)!;
const sulphur = byId('sulphur-point'); // harbour, 230–290° (opt 240–260), 12 kn, incoming +2h
const coast = byId('pg-arataki'); // coast, NW 310–360 / reverse SE 70–110, 12 kn, any tide

// The recurring scoring bug class in this app is a cliff or a flat spot:
// a tiny input change jumping the score (Matakana 93→83 across 0.5°,
// Maketu 55→88 across 0.1 kn, a harbour run 71→32 across the tide turn),
// or different conditions piling up at one identical rating. These
// sweeps pin the maximum step size across the whole input range, for
// every real run, so a formula tweak can't quietly reintroduce one.
function maxStep(values: number[]): number {
  let max = 0;
  for (let i = 1; i < values.length; i++) max = Math.max(max, Math.abs(values[i] - values[i - 1]));
  return max;
}

describe('direction sweep', () => {
  it('no run cliffs as wind direction rotates (≤1 point per 0.5°)', () => {
    for (const run of RUNS) {
      const scores = [];
      for (let dir = 0; dir < 360; dir += 0.5) {
        scores.push(scoreRun(run, makeHour({ windDir: dir })).score);
      }
      expect(maxStep(scores), run.id).toBeLessThanOrEqual(1);
      // Wrap-around is continuous too (windows running past 360°).
      expect(Math.abs(scores[0] - scores[scores.length - 1]), run.id).toBeLessThanOrEqual(1);
    }
  });

  it('historical cliff edges are smooth', () => {
    // Matakana Island Jetty window edge at 250°, coast reverse at 110°.
    const jetty = byId('maketu-jetty');
    const at = (run: Run, windDir: number) =>
      scoreRun(run, makeHour({ windDir, hoursSinceLow: 1 })).score;
    expect(Math.abs(at(jetty, 250) - at(jetty, 249.5))).toBeLessThanOrEqual(1);
    expect(Math.abs(at(coast, 110) - at(coast, 110.5))).toBeLessThanOrEqual(1);
  });

  it('optimal direction scores full marks, opposite scores near zero', () => {
    expect(scoreRun(sulphur, makeHour()).parts.direction).toBe(100);
    expect(scoreRun(sulphur, makeHour({ windDir: 70 })).parts.direction).toBe(0);
  });

  it('every variant scores 100 inside its ideal range', () => {
    for (const run of RUNS) {
      for (const v of run.variants) {
        const mid = ((v.windOptMin + v.windOptMax) / 2) % 360;
        expect(directionScore(mid, v), `${run.id} ${v.label ?? ''}`).toBe(100);
        expect(directionScore(v.windOptMin % 360, v), run.id).toBe(100);
        expect(directionScore(v.windOptMax % 360, v), run.id).toBe(100);
      }
    }
  });

  it('decays by degrees outside ideal: 2/° to 20°, then 1.5/°', () => {
    // Synthetic wide-window variant so the table shows the base rule
    // without the outside-window extra penalty.
    const wide: RunVariant = {
      windMin: 0, windMax: 360, windOptMin: 240, windOptMax: 260,
      minWindKn: 12, tide: 'any',
    };
    const table: [number, number][] = [
      [0, 100], [5, 90], [12, 76], [20, 60], [30, 45], [45, 22.5], [90, 0],
    ];
    for (const [outside, expected] of table) {
      expect(directionScore(260 + outside, wide), `${outside}° out`).toBeCloseTo(expected);
      expect(directionScore(240 - outside, wide), `${outside}° out (low side)`)
        .toBeCloseTo(expected);
    }
    // No flat floor: scores keep falling through the old 60 floor.
    expect(directionScore(290, wide)).toBeLessThan(60);
    expect(directionScore(300, wide)).toBeLessThan(directionScore(290, wide));
  });

  it('outside the wider window decays faster, continuously at the edge', () => {
    // Sulphur Point: ideal 240–260, window 230–290. At the window
    // edge (290°, 30° outside ideal) the base rule gives 45; beyond
    // it the extra −0.5/° stacks on the base −1.5/°.
    const v = sulphur.variants[0];
    expect(directionScore(290, v)).toBeCloseTo(45);
    expect(directionScore(295, v)).toBeCloseTo(45 - 5 * 2);
    expect(directionScore(285, v)).toBeCloseTo(52.5); // inside window: base only
    // No cliff crossing the edge in either direction.
    expect(Math.abs(directionScore(290, v) - directionScore(290.5, v)))
      .toBeLessThanOrEqual(1.5);
    expect(Math.abs(directionScore(230, v) - directionScore(229.5, v)))
      .toBeLessThanOrEqual(1.5);
  });

  it('direction part itself is continuous for every run (≤1.5 per 0.5°)', () => {
    for (const run of RUNS) {
      for (const v of run.variants) {
        const scores = [];
        for (let dir = 0; dir < 360; dir += 0.5) scores.push(directionScore(dir, v));
        expect(maxStep(scores), `${run.id} ${v.label ?? ''}`).toBeLessThanOrEqual(1.5);
        expect(Math.abs(scores[0] - scores[scores.length - 1]), run.id)
          .toBeLessThanOrEqual(1.5);
      }
    }
  });

  it('Sunbrae ideal is 280–290° (Steven-set 21 Dec 2026)', () => {
    // More forgiving to the north wind side than the old 270–280°;
    // window max moved 290→300 with it for a 10° north shoulder.
    const v = byId('sunbrae').variants[0];
    expect([v.windOptMin, v.windOptMax]).toEqual([280, 290]);
    expect(directionScore(270, v)).toBeCloseTo(80); // 10° south of ideal
    expect(directionScore(280, v)).toBe(100);
    expect(directionScore(290, v)).toBe(100);
    expect(directionScore(300, v)).toBeCloseTo(80); // 10° north, in window
  });

  it('Petone → Eastbourne ideal is 320–0° (Steven-set 25 Dec 2026)', () => {
    // Old 300–340 ideal excluded the ~346° tailwind bearing and
    // scored a due-northerly (live Seaview 6°) at 48. Wider window
    // 290–380 keeps a 30° shoulder each side of ideal.
    const v = WELLINGTON_RUNS.find((r) => r.id === 'petone-eastbourne')!.variants[0];
    expect([v.windMin, v.windMax, v.windOptMin, v.windOptMax]).toEqual([290, 380, 320, 360]);
    const table: [number, number][] = [
      [300, 60], // 20° west of ideal, inside wider window
      [320, 100], [346, 100], [0, 100], // ideal incl. tailwind + north
      [6, 88], // live Seaview reading: 6° east of ideal
      [20, 60], // 20° east, at wider-window edge
    ];
    for (const [dir, expected] of table) {
      expect(directionScore(dir, v), `${dir}°`).toBeCloseTo(expected);
    }
    // No cliff just outside either wider-window edge.
    expect(Math.abs(directionScore(290, v) - directionScore(289.5, v))).toBeLessThanOrEqual(1.5);
    expect(Math.abs(directionScore(20, v) - directionScore(20.5, v))).toBeLessThanOrEqual(1.5);
  });

  it('Petone → Seatoun ideal is 0–25° (Steven-set 25 Dec 2026)', () => {
    // Session-validated 25 Dec 2026: Petone → Eastbourne worked well
    // in a northerly, Seatoun was too east unless advanced/cutting
    // right hard. Old 340–20 ideal called NNW perfect despite the
    // ~15° NNE tailwind bearing; wider window 330–55.
    const run = WELLINGTON_RUNS.find((r) => r.id === 'petone-seatoun')!;
    const v = run.variants[0];
    expect([v.windMin, v.windMax, v.windOptMin, v.windOptMax]).toEqual([330, 415, 360, 385]);
    expect(run.notes).toContain('cutting right (west) hard');
    const table: [number, number][] = [
      [330, 45], // wider-window west edge
      [340, 60], [347, 74], [352, 84], [359, 98], // NNW–N penalised
      [0, 100], [6, 100], [15, 100], [25, 100], // ideal incl. tailwind
      [30, 90], [55, 45], // east shoulder to wider-window edge
    ];
    for (const [dir, expected] of table) {
      expect(directionScore(dir, v), `${dir}°`).toBeCloseTo(expected);
    }
    // No cliff just outside either wider-window edge.
    expect(Math.abs(directionScore(330, v) - directionScore(329.5, v))).toBeLessThanOrEqual(1.5);
    expect(Math.abs(directionScore(55, v) - directionScore(55.5, v))).toBeLessThanOrEqual(1.5);
  });

  it('Hobsonville → Okahu Bay ideal is 270–310° (Steven-approved 25 Dec 2026)', () => {
    // Geometry audit: overall travel ~110°, tailwind ~290°, main
    // segment tailwinds 283–300°. Old shared 250–295 ideal centred
    // ~18° west of that; wider window 240–340 keeps 30° shoulders.
    const v = AUCKLAND_RUNS.find((r) => r.id === 'hobsonville-okahu')!.variants[0];
    expect([v.windMin, v.windMax, v.windOptMin, v.windOptMax]).toEqual([240, 340, 270, 310]);
    const table: [number, number][] = [
      [240, 45], [250, 60], [260, 80], // WSW shoulder
      [270, 100], [290, 100], [300, 100], [310, 100], // ideal incl. tailwind/WNW
      [320, 80], [330, 60], [340, 45], // NW shoulder
    ];
    for (const [dir, expected] of table) {
      expect(directionScore(dir, v), `${dir}°`).toBeCloseTo(expected);
    }
    // No cliff just outside either wider-window edge.
    expect(Math.abs(directionScore(240, v) - directionScore(239.5, v))).toBeLessThanOrEqual(1.5);
    expect(Math.abs(directionScore(340, v) - directionScore(340.5, v))).toBeLessThanOrEqual(1.5);
  });

  it('Auckland local-evidence runs: windows and asymmetry (26 Dec 2026)', () => {
    const v = (id: string) => AUCKLAND_RUNS.find((r) => r.id === id)!.variants[0];
    // Shakespear → Takapuna: clean northerly only — too north
    // crossed-up, too west poor, tailwind ~12° inside ideal.
    expect(directionScore(0, v('shakespear-takapuna'))).toBe(100);
    expect(directionScore(12, v('shakespear-takapuna'))).toBe(100);
    expect(directionScore(30, v('shakespear-takapuna'))).toBeCloseTo(70);
    expect(directionScore(330, v('shakespear-takapuna'))).toBeCloseTo(52.5);
    // Takapuna → Shakespear: 180° perfect, any west a hard cut.
    // West is the high-degree side, so at the same distance
    // outside ideal the west direction must score lower: 155°
    // and 210° are both 20° outside ideal 175–190°, but 210° is
    // past the tight west window edge (205°) and takes the extra
    // decay, while 155° is still inside the wide east shoulder.
    // (Shipped 160–230 had this backwards; QA 26 Dec 2026.)
    expect(directionScore(180, v('takapuna-shakespear'))).toBe(100);
    expect(directionScore(165, v('takapuna-shakespear'))).toBeCloseTo(80);
    expect(directionScore(175, v('takapuna-shakespear'))).toBe(100);
    expect(directionScore(190, v('takapuna-shakespear'))).toBe(100);
    expect(directionScore(200, v('takapuna-shakespear'))).toBeCloseTo(80);
    expect(directionScore(155, v('takapuna-shakespear'))).toBeCloseTo(60);
    expect(directionScore(210, v('takapuna-shakespear'))).toBeCloseTo(57.5);
    expect(directionScore(210, v('takapuna-shakespear')))
      .toBeLessThan(directionScore(155, v('takapuna-shakespear')));
    expect(directionScore(220, v('takapuna-shakespear')))
      .toBeLessThan(directionScore(145, v('takapuna-shakespear')));
    // South side easterly ideal follows local 70–100° evidence.
    expect(directionScore(70, v('shakespear-arkles'))).toBe(100);
    expect(directionScore(100, v('shakespear-arkles'))).toBe(100);
    expect(directionScore(45, v('shakespear-arkles'))).toBeCloseTo(52.5);
    // North Auckland (26 Dec 2026): Waiwera → Jones Bay is a
    // SSW-wind northbound run (logged 20 kn SSW), not a northerly.
    expect(directionScore(208, v('waiwera-jones-bay'))).toBe(100);
    expect(directionScore(0, v('waiwera-jones-bay'))).toBeLessThan(40);
    expect(directionScore(10, v('wenderholm-orewa'))).toBe(100);
    expect(directionScore(350, v('long-bay-takapuna'))).toBe(100);
    expect(directionScore(0, v('leigh-omaha'))).toBe(100);
    expect(directionScore(114, v('tawharanui-omaha'))).toBe(100);
    expect(directionScore(4, v('leigh-takapuna'))).toBe(100);
    expect(directionScore(180, v('leigh-takapuna'))).toBeLessThan(40);
    // Winstones → Shakespear: SW ideal, very south crossed-up.
    expect(directionScore(180, v('winstones-shakespear'))).toBeCloseTo(52.5);
    expect(directionScore(213, v('winstones-shakespear'))).toBe(100);
    expect(directionScore(235, v('winstones-shakespear'))).toBe(100);
    for (const id of ['shakespear-takapuna', 'takapuna-shakespear', 'shakespear-arkles', 'winstones-shakespear']) {
      expect(v(id).minWindKn).toBe(12);
      expect(v(id).tide).toBe('any');
    }
  });

  it('word labels match geometry, not the part score', () => {
    expect(directionWord(0)).toBe('ideal');
    expect(directionWord(0.5)).toBe('good');
    expect(directionWord(5)).toBe('good');
    expect(directionWord(5.5)).toBe('okay');
    expect(directionWord(20)).toBe('okay');
    expect(directionWord(20.5)).toBe('poor');
    expect(directionWord(90)).toBe('poor');
  });
});

describe('directionVsIdeal (why-text range)', () => {
  it('inside the ideal range is 0° outside, with the range as stored', () => {
    // Sulphur Point ideal 240–260°.
    expect(directionVsIdeal(258, sulphur.variants[0]))
      .toEqual({ outsideDeg: 0, idealMin: 240, idealMax: 260 });
  });

  it('outside reports degrees to the nearest ideal edge', () => {
    expect(directionVsIdeal(180, sulphur.variants[0]).outsideDeg).toBe(60);
    expect(directionVsIdeal(285, sulphur.variants[0]).outsideDeg).toBe(25);
  });

  it('wrap-around ranges normalise for display and measure across north', () => {
    // Down the Guts north variant: ideal 355–375, displayed 355–15.
    const north = byId('down-the-guts').variants[0];
    expect(directionVsIdeal(5, north))
      .toEqual({ outsideDeg: 0, idealMin: 355, idealMax: 15 });
    expect(directionVsIdeal(340, north).outsideDeg).toBe(15);
    expect(directionVsIdeal(30, north).outsideDeg).toBe(15);
  });

  it('a range ending exactly at 360 displays 360, not 0', () => {
    // Entrance DW ideal 345–360.
    expect(directionVsIdeal(350, byId('entrance').variants[0]))
      .toEqual({ outsideDeg: 0, idealMin: 345, idealMax: 360 });
  });
});

describe('wind strength curve (Steven bands, 21 Dec 2026)', () => {
  it('typical run (min 12) hits the proposed probe table', () => {
    const table: [number, number][] = [
      [0, 0], [4, 15], [8, 35], [10, 55], [12, 75],
      [15, 90], [20, 100], [25, 95], [30, 85], [40, 65],
    ];
    for (const [kn, expected] of table) {
      expect(strengthScore(kn, 12), `${kn} kn`).toBeCloseTo(expected);
    }
    // No flat spots in the usable range: strictly rising to the
    // 20 kn peak, strictly falling after it.
    for (let kn = 0; kn < 20; kn += 0.5) {
      expect(strengthScore(kn + 0.5, 12)).toBeGreaterThan(strengthScore(kn, 12));
    }
    for (let kn = 20; kn < 45; kn += 0.5) {
      expect(strengthScore(kn + 0.5, 12)).toBeLessThan(strengthScore(kn, 12));
    }
  });

  it('per-run minimums shift the whole curve by (minWindKn − 12)', () => {
    // Tongaroa (20): ideal band 23–33, peak at 28.
    expect(strengthScore(20, 20)).toBeCloseTo(75);
    expect(strengthScore(23, 20)).toBeCloseTo(90);
    expect(strengthScore(28, 20)).toBeCloseTo(100);
    expect(strengthScore(33, 20)).toBeCloseTo(95);
    // Speed Creek (18): peak at 26; 28 kn still near-full.
    expect(strengthScore(26, 18)).toBeCloseTo(100);
    expect(strengthScore(28, 18)).toBeCloseTo(98);
    // Entrance / Sunbrae / Pink Buoy reverse (15): ideal 18–28.
    for (const minKn of [15]) {
      expect(strengthScore(15, minKn)).toBeCloseTo(75);
      expect(strengthScore(18, minKn)).toBeCloseTo(90);
      expect(strengthScore(23, minKn)).toBeCloseTo(100);
      expect(strengthScore(28, minKn)).toBeCloseTo(95);
    }
    // Every real variant is just the typical curve shifted.
    for (const run of RUNS) {
      for (const v of run.variants) {
        for (const kn of [6, 10, 14, 18, 24, 32]) {
          expect(strengthScore(kn, v.minWindKn), `${run.id} ${kn}kn`)
            .toBeCloseTo(strengthScore(kn - (v.minWindKn - 12), 12));
        }
      }
    }
  });

  it('strength part is continuous for every minKn (≤1.1 per 0.1 kn)', () => {
    // Steepest segment is 8–12 kn effective at 10 points/kn.
    for (const minKn of [12, 15, 18, 20]) {
      const scores = [];
      for (let kn = 0; kn <= 45; kn += 0.1) scores.push(strengthScore(kn, minKn));
      expect(maxStep(scores), `min ${minKn}`).toBeLessThanOrEqual(1.1);
    }
  });

  it('word labels match Steven bands, shifted per run', () => {
    expect(strengthWord(7.9, 12)).toBe('bad');
    expect(strengthWord(8, 12)).toBe('light');
    expect(strengthWord(10, 12)).toBe('okay');
    expect(strengthWord(12, 12)).toBe('good');
    expect(strengthWord(15, 12)).toBe('ideal');
    expect(strengthWord(25, 12)).toBe('ideal');
    expect(strengthWord(25.1, 12)).toBe('good');
    // Tongaroa needs more: 20 kn is only "good", 23–33 ideal.
    expect(strengthWord(20, 20)).toBe('good');
    expect(strengthWord(23, 20)).toBe('ideal');
    expect(strengthWord(34, 20)).toBe('good');
    expect(strengthWord(15, 20)).toBe('bad');
  });
});

describe('wind strength sweep and the weak-wind ceiling', () => {
  it('no run cliffs as wind rises 0–40 kn (≤2 points per 0.1 kn)', () => {
    for (const run of RUNS) {
      const v = run.variants[0];
      const dir = ((v.windOptMin + v.windOptMax) / 2) % 360;
      const scores = [];
      for (let kn = 0; kn <= 40; kn += 0.1) {
        scores.push(scoreRun(run, makeHour({
          windDir: dir,
          windKn: kn,
          tide: v.tide === 'any' ? 'incoming' : v.tide,
          hoursSinceLow: 2,
          hoursSinceHigh: 2,
        })).score);
      }
      expect(maxStep(scores), run.id).toBeLessThanOrEqual(2);
    }
  });

  it('ceiling crosses green at 11 kn effective, gone at 15 (ideal band)', () => {
    // Steven (21 Dec 2026): perfect direction and tide/swell should
    // border on green all the way down to 11 kn. Perfect direction/
    // tide, so the uncapped score is above the ceiling throughout
    // and the score *is* the ceiling. (Old ratio ceiling rose
    // 12.5/kn here: 10 kn = 60, 11 kn = 73, 12 kn = 85.)
    const at = (windKn: number) => scoreRun(sulphur, makeHour({ windKn })).score;
    expect(at(6)).toBe(42);
    expect(at(8)).toBe(52);
    expect(at(10)).toBe(64); // clearly amber
    expect(at(11)).toBe(70); // borderline green exactly
    expect(light(at(11))).toBe('green');
    expect(at(12)).toBe(78);
    expect(at(14)).toBe(93);
    // 15 kn: ceiling 100, uncapped on Steven's curve
    // (strength 90 → 100·0.3 + 90·0.25 + 100·0.45 = 97.5).
    expect(at(15)).toBe(98);
    expect(Math.abs(at(15) - at(14.9))).toBeLessThanOrEqual(2);
  });

  it('coast perfect-else totals follow the same ceiling', () => {
    // Perfect direction (325°, NW ideal) and perfectly aligned
    // swell, so coast totals are ceiling-bound just like harbour.
    const at = (windKn: number) => scoreRun(coast, makeHour({
      windKn, windDir: 325,
      swells: [{ kind: 'primary', heightM: 0.5, dir: 325, periodS: 8 }],
    })).score;
    expect([6, 8, 10, 11, 12, 14].map(at)).toEqual([42, 52, 64, 70, 78, 93]);
  });

  it('ceiling shifts with per-run minimum like the strength curve', () => {
    // Tongaroa (min 20) borders on green at 19 kn, not 11; Speed
    // Creek (18) at 17; Entrance (15) at 14. Perfect direction/tide
    // for each (outgoing, 1h after high).
    const tongaroa = byId('tongaroa');
    const creek = byId('speed-creek');
    const entrance = byId('entrance');
    const at = (run: Run, windKn: number, windDir: number) => scoreRun(run, makeHour({
      windKn, windDir, tide: 'outgoing', hoursSinceHigh: 1, hoursSinceLow: 7,
    })).score;
    expect(at(tongaroa, 18, 250)).toBe(64);
    expect(at(tongaroa, 19, 250)).toBe(70);
    expect(at(creek, 17, 0)).toBe(70);
    expect(at(entrance, 14, 352)).toBe(70);
    // Far below its minimum a high-minimum run caps red, not amber:
    // Tongaroa at 11 kn is only 3 kn effective.
    expect(at(tongaroa, 11, 250)).toBe(29);
    expect(light(at(tongaroa, 11, 250))).toBe('red');
  });

  it('weak-wind hours do not pile up at one flat rating', () => {
    const scores = [4, 6, 8, 10, 11, 12, 14].map(
      (windKn) => scoreRun(sulphur, makeHour({ windKn })).score,
    );
    for (let i = 1; i < scores.length; i++) expect(scores[i]).toBeGreaterThan(scores[i - 1]);
  });

  it('ceiling keeps light/bad wind from reading green on perfect tide', () => {
    // Why the ceiling stays alongside the strength curve: strength
    // is only 25% of a harbour total, so at 8 kn ("light", part 35)
    // perfect direction+tide would total ~84 without it.
    const at = (windKn: number) => scoreRun(sulphur, makeHour({ windKn })).score;
    expect(light(at(8))).toBe('amber');
    expect(at(10)).toBe(64); // "okay" wind, amber total
    expect(at(12)).toBe(78); // "good" wind at the minimum, green
    expect(at(6)).toBe(42); // "bad" wind caps low-amber even if all else perfect
    expect(light(at(4))).toBe('red');
  });

  it('very strong wind is harder, not better, but stays green', () => {
    const at = (windKn: number) => scoreRun(sulphur, makeHour({ windKn })).score;
    expect(at(20)).toBe(100); // curve peak
    expect(at(22)).toBe(100);
    expect(at(40)).toBeLessThan(at(22));
    expect(at(40)).toBeGreaterThanOrEqual(70);
  });
});

describe('tide', () => {
  it('correct-tide sweep has no cliff (≤6 points per 0.1h since low)', () => {
    // The slack ramp (below) rises steeply but continuously from the
    // turn to the ideal offset — a slope, not a step. 6/0.1h bounds
    // that slope (incl. rounding at the 99.5 peak on Steven's wind
    // curve); the old instant jump at the turn was ~53 points.
    const scores = [];
    for (let t = 0; t <= 6; t += 0.1) {
      scores.push(scoreRun(sulphur, makeHour({
        tide: 'incoming', hoursSinceLow: t, hoursSinceHigh: 6 - t,
      })).score);
    }
    expect(maxStep(scores)).toBeLessThanOrEqual(6);
  });

  it('wrong-tide ramp has no cliff at the turn (≤3 points per 0.1h)', () => {
    const scores = [];
    for (let t = 0; t <= 4; t += 0.1) {
      scores.push(scoreRun(sulphur, makeHour({
        tide: 'outgoing', hoursSinceHigh: t, hoursSinceLow: 6 - t,
      })).score);
    }
    expect(maxStep(scores)).toBeLessThanOrEqual(3);
  });

  it('score is continuous across the tide turn itself', () => {
    // Just before high water (correct tide, far from ideal) vs just
    // after it (wrong tide, current still near zero at slack).
    const before = scoreRun(sulphur, makeHour({
      tide: 'incoming', hoursSinceLow: 6.2, hoursSinceHigh: 99,
    })).score;
    const after = scoreRun(sulphur, makeHour({
      tide: 'outgoing', hoursSinceHigh: 0, hoursSinceLow: 6.2,
    })).score;
    expect(after).toBe(before);
  });

  it('score is also continuous across the wrong→correct turn', () => {
    // The mirror cliff: established wrong tide (part 5, ×0.55) vs the
    // slack hour itself, current still near zero. Before the slack
    // ramp Sulphur jumped 31 → 84 here (perfect wind) and read green
    // at low water; Tongaroa (outgoing, ideal +1h) jumped 28 → 86
    // at high water.
    const beforeLow = scoreRun(sulphur, makeHour({
      tide: 'outgoing', hoursSinceHigh: 5.9, hoursSinceLow: 11.9,
    })).score;
    const atLow = scoreRun(sulphur, makeHour({
      tide: 'incoming', hoursSinceLow: 0, hoursSinceHigh: 6,
    }));
    expect(atLow.score).toBe(beforeLow);
    expect(light(atLow.score)).toBe('red');
    const tongaroa = byId('tongaroa'); // outgoing, ideal +1h
    const beforeHigh = scoreRun(tongaroa, makeHour({
      tide: 'incoming', hoursSinceLow: 5.9, hoursSinceHigh: 11.9,
    })).score;
    const atHigh = scoreRun(tongaroa, makeHour({
      tide: 'outgoing', hoursSinceHigh: 0, hoursSinceLow: 6,
    })).score;
    expect(atHigh).toBe(beforeHigh);
  });

  it('slack ramp reaches the taught peak at the ideal offset', () => {
    // Peak score/timing unchanged: only pre-ideal hours move.
    expect(scoreRun(sulphur, makeHour({ hoursSinceLow: 2 })).score).toBe(100);
    const halfway = scoreRun(sulphur, makeHour({ hoursSinceLow: 1 })).score;
    expect(halfway).toBeGreaterThan(scoreRun(sulphur, makeHour({ hoursSinceLow: 0 })).score);
    expect(halfway).toBeLessThan(100);
  });

  it('Speed Creek peaks 1h after high (Steven-confirmed, not guide timing)', () => {
    // Near-perfect wind for Speed Creek: 0° (ideal 350–10) at 28 kn
    // (strength 98 on Steven's curve, shifted by min 18). With the
    // old assumed +2h offset this read 31 / 58 / 100 at slack / +1h
    // / +2h; the very fast current peaks at +1h, still red at slack.
    const creek = byId('speed-creek');
    const at = (hoursSinceHigh: number) => scoreRun(creek, makeHour({
      windDir: 0, windKn: 28, tide: 'outgoing', hoursSinceHigh, hoursSinceLow: 6,
    })).score;
    expect(at(0)).toBe(31);
    expect(at(1)).toBe(100);
    expect(at(2)).toBe(91);
  });

  it('tide word never says "wrong" inside the slack ramp (fractional LINZ hours)', () => {
    // 11am 21 Dec 2026 is 0.11h after the 10:52 low: Sulphur Point's
    // tide part is ~8, so the part-score word alone read "Tide
    // wrong — incoming, ~0h after low (current still building
    // after slack)". The old slack check needed since === 0, which
    // whole-hour modelled offsets hit and fractional LINZ hours
    // essentially never do (0 of 1,410 first-hours-after-turn in
    // 2026; ideal +2h runs read "wrong" in 632 of them).
    const atLow = scoreRun(sulphur, makeHour({ hoursSinceLow: 0.11, hoursSinceHigh: 6.16 }));
    expect(atLow.parts.tide).toBeLessThan(20);
    expect(tideWord(atLow.parts.tide, true, 0.11)).toBe('slack');
    // Ideal +1h runs (Tongaroa/Speed Creek) at the same fractional
    // offset: part ~15, still slack, not wrong.
    const tongaroa = byId('tongaroa');
    const atHigh = scoreRun(tongaroa, makeHour({
      windKn: 28, tide: 'outgoing', hoursSinceHigh: 0.13, hoursSinceLow: 6.3,
    }));
    expect(atHigh.parts.tide).toBeLessThan(20);
    expect(tideWord(atHigh.parts.tide, true, 0.13)).toBe('slack');
    // Slack matches the "~0h after low/high" rounding boundary;
    // past it the part-score word takes over, floored at "poor"
    // while building so correct direction never reads "wrong".
    expect(tideWord(22, true, 0.5)).toBe('slack');
    expect(tideWord(22, true, 0.51)).toBe('poor');
    expect(tideWord(15, true, 0.9)).toBe('poor');
    expect(tideWord(43.5, true, 1)).toBe('okay');
    expect(tideWord(69.5, true, 1.5)).toBe('good');
    // Outside the ramp the word is the part score as before, and
    // established wrong tide (part 5) still reads "wrong".
    expect(tideWord(5, false, 3)).toBe('wrong');
    expect(tideWord(33, false, 0.13)).toBe('poor');
    expect(tideWord(88, false, 1.1)).toBe('ideal');
  });

  it('established wrong tide scales by 0.55 and still ranks by wind', () => {
    // Perfect wind/direction, tide part floored at 5:
    // (100·0.3 + 100·0.25 + 5·0.45) · 0.55 = 31.5 → 31.
    const wrong = (windKn: number) => scoreRun(sulphur, makeHour({
      windKn, tide: 'outgoing', hoursSinceHigh: 2, hoursSinceLow: 4,
    })).score;
    expect(wrong(22)).toBe(31);
    expect(wrong(22)).toBeGreaterThan(wrong(14)); // scaled, not flat-capped
    expect(light(wrong(22))).toBe('red');
  });

  it('unknown tide (99 sentinel) scores neutrally with no wrong-tide scale', () => {
    const scored = scoreRun(sulphur, makeHour({
      tide: 'outgoing', hoursSinceLow: 99, hoursSinceHigh: 99,
    }));
    expect(scored.parts.tide).toBe(80);
    expect(scored.score).toBe(91); // 100·0.3 + 100·0.25 + 80·0.45
  });

  it('coast runs ignore tide entirely', () => {
    const incoming = scoreRun(coast, makeHour({ windDir: 325, tide: 'incoming' })).score;
    const outgoing = scoreRun(coast, makeHour({ windDir: 325, tide: 'outgoing' })).score;
    expect(outgoing).toBe(incoming);
  });
});

describe('swell', () => {
  const swellHour = (heightM: number, dir: number): Hour => makeHour({
    windDir: 325,
    swells: [{ kind: 'primary', heightM, dir, periodS: 10 }],
  });

  it('penalty is zero aligned, half cross, full opposing', () => {
    expect(swellComponentPenalty(1, 250, 250)).toBe(0);
    const cross = swellComponentPenalty(1, 340, 250);
    const opposing = swellComponentPenalty(1, 70, 250);
    expect(cross).toBeCloseTo(opposing / 2);
    expect(opposing).toBeGreaterThan(70);
  });

  it('even small misaligned swell costs, but the cost ramps in with height', () => {
    // The 0.02 m component filter in weather.ts must not cliff: 1 mm
    // either side of it changes the penalty by a fraction of a point.
    const below = swellComponentPenalty(0.02, 70, 250);
    const above = swellComponentPenalty(0.021, 70, 250);
    expect(below).toBeGreaterThan(0);
    expect(above - below).toBeLessThan(0.5);
    expect(swellComponentPenalty(0.2, 70, 250)).toBeGreaterThan(below * 5);
  });

  it('coast score has no cliff across swell height or direction', () => {
    const byHeight = [];
    for (let h = 0; h <= 2; h += 0.01) byHeight.push(scoreRun(coast, swellHour(h, 145)).score);
    expect(maxStep(byHeight)).toBeLessThanOrEqual(1);
    const byDir = [];
    for (let dir = 0; dir < 360; dir += 1) byDir.push(scoreRun(coast, swellHour(1, dir)).score);
    expect(maxStep(byDir)).toBeLessThanOrEqual(1);
  });

  it('swellScore: none and wind-wave-only are near-full, aligned is full', () => {
    expect(swellScore(makeHour())).toBe(95);
    expect(swellScore(makeHour({
      swells: [{ kind: 'wind', heightM: 1, dir: 70, periodS: 5 }],
    }))).toBe(95); // wind wave is aligned by definition, never penalises
    expect(swellScore(makeHour({
      swells: [{ kind: 'primary', heightM: 2, dir: 250, periodS: 12 }],
    }))).toBe(100);
  });

  it('swellScore: worst component dominates, extras add a smaller penalty', () => {
    const opposing = { kind: 'primary' as const, heightM: 1.2, dir: 70, periodS: 12 };
    const aligned = { kind: 'secondary' as const, heightM: 2, dir: 250, periodS: 9 };
    expect(swellScore(makeHour({ swells: [opposing] }))).toBe(15);
    expect(swellScore(makeHour({ swells: [opposing, aligned] }))).toBe(15);
    expect(swellScore(makeHour({
      swells: [opposing, { ...opposing, kind: 'secondary' as const }],
    }))).toBe(5); // floored
  });
});

describe('scoreRun variants and bounds', () => {
  it('picks the best variant and labels it', () => {
    const guts = byId('down-the-guts');
    const north = scoreRun(guts, makeHour({
      windDir: 5, tide: 'outgoing', hoursSinceHigh: 2, hoursSinceLow: 8,
    }));
    const south = scoreRun(guts, makeHour({ windDir: 190, tide: 'incoming' }));
    expect(north.variantLabel).toBe('Outgoing (N wind)');
    expect(south.variantLabel).toBe('Reverse (S wind)');
    // The chosen variant travels with the score so why-text can name
    // its ideal range (north variant wraps past 360: opt 355–375).
    expect(north.variant.windOptMin).toBe(355);
    expect(south.variant.windOptMin).toBe(185);
    expect(north.score).toBeGreaterThanOrEqual(90);
    expect(south.score).toBeGreaterThanOrEqual(90);
  });

  it('scores and parts stay within 0–100 across a coarse grid', () => {
    for (const run of RUNS) {
      for (const windDir of [0, 45, 90, 180, 270, 359]) {
        for (const windKn of [0, 8, 15, 25, 45]) {
          const scored = scoreRun(run, makeHour({
            windDir,
            windKn,
            swells: [{ kind: 'primary', heightM: 1.5, dir: (windDir + 180) % 360, periodS: 10 }],
          }));
          expect(scored.score).toBeGreaterThanOrEqual(0);
          expect(scored.score).toBeLessThanOrEqual(100);
          for (const part of Object.values(scored.parts)) {
            expect(part).toBeGreaterThanOrEqual(0);
            expect(part).toBeLessThanOrEqual(100);
          }
        }
      }
    }
  });

  it('light thresholds are 70 green / 40 amber', () => {
    expect(light(100)).toBe('green');
    expect(light(70)).toBe('green');
    expect(light(69)).toBe('amber');
    expect(light(40)).toBe('amber');
    expect(light(39)).toBe('red');
    expect(light(0)).toBe('red');
  });
});

describe('directionVsIdeal windows wholly past 360', () => {
  it('measures outside-degrees across the wrap, not the long way', () => {
    // A reverse window stored at 522-562 (162-202 normalised):
    // north (0) is 158 degrees outside it, not 162.
    const v = { windMin: 492, windMax: 592, windOptMin: 522, windOptMax: 562, minWindKn: 12, tide: 'any' as const };
    expect(directionVsIdeal(0, v).outsideDeg).toBe(158);
    expect(directionVsIdeal(182, v).outsideDeg).toBe(0);
  });
});
