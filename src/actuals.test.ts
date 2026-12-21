import { describe, expect, it } from 'vitest';
import { parseActuals, parseNzTimestamp } from './actuals';

// Fixture mirrors the live payload verified 21 Dec 2026 22:13 NZDT
// (A Beacon 0/0 dead, Tug Berth 23/28 at 257°, Berth 8 8/19 at
// 217°, current 2.5 kn outgoing). "Now" is 4 minutes after the
// read unless a test says otherwise. NZDT is UTC+13 in December.
const NOW = new Date('2026-12-21T09:17:00Z'); // 22:17 NZDT

const payload = (overrides: Record<string, unknown> = {}) => ({
  'potsum-live-fetch': {
    Wind: '0 knts', Gust: '0 knts', Direction: '0° N',
    MaxWaveHeight: '0.6', SigWaveHeight: '0.5', MeanPeriod: '7.9',
    Tide: '0.45', HarbourTide: '0.54',
    Timestamp: '21/12/2026 22:13',
    TugBerthWind: '23 knts', TugBerthGust: '28 knts', TugBerthDirection: '257° WSW',
    Berth8Wind: '8 knts', Berth8Gust: '19 knts', Berth8Direction: '217° SW',
    Velocity: '2.5 knts', PredictedVelocity: '2.4 knts', FlowDirection: 'Outgoing',
    AirTemp: '17.5 °C', WaterTemp: '16.8 °C',
    ...overrides,
  },
});

describe('parseActuals', () => {
  it('parses the verified live string schema', () => {
    const a = parseActuals(payload(), NOW);
    expect(a).not.toBeNull();
    expect(a!.stale).toBe(false);
    expect(a!.ageMin).toBeCloseTo(4);
    expect(a!.observedAt.toISOString()).toBe('2026-12-21T09:13:00.000Z');
    expect(a!.stations).toEqual([
      { id: 'pilot-bay', label: 'Pilot Bay (Tug Berth)', windKn: 23, gustKn: 28, dirDeg: 257 },
      { id: 'crane-6', label: 'Crane 6 (Berth 8)', windKn: 8, gustKn: 19, dirDeg: 217 },
    ]);
    expect(a!.current).toEqual({ kn: 2.5, flow: 'outgoing' });
  });

  it('treats 0/0 as a dead station, never calm', () => {
    const a = parseActuals(payload(), NOW);
    expect(a!.stations.map((s) => s.id)).not.toContain('a-beacon');
    expect(a!.unavailable).toEqual(['A Beacon']);
  });

  it('includes A Beacon when it is alive again', () => {
    const a = parseActuals(payload({
      Wind: '31 knts', Gust: '38 knts', Direction: '260° W',
    }), NOW);
    expect(a!.stations.map((s) => s.label)).toEqual(['A Beacon', 'Pilot Bay (Tug Berth)', 'Crane 6 (Berth 8)']);
    expect(a!.unavailable).toEqual([]);
  });

  it('marks a dead harbour station unavailable but keeps the rest', () => {
    const a = parseActuals(payload({ TugBerthWind: '0 knts', TugBerthGust: '0 knts' }), NOW);
    expect(a!.stations.map((s) => s.label)).toEqual(['Crane 6 (Berth 8)']);
    expect(a!.unavailable).toEqual(['A Beacon', 'Pilot Bay (Tug Berth)']);
  });

  it('keeps other readings when every wind station is dead', () => {
    const a = parseActuals(payload({
      TugBerthWind: '0 knts', TugBerthGust: '0 knts',
      Berth8Wind: '0 knts', Berth8Gust: '0 knts',
    }), NOW);
    expect(a!.stations).toEqual([]);
    expect(a!.unavailable).toHaveLength(3);
    expect(a!.sea.sigWaveM).toBe(0.5);
  });

  it('parses every other reading, nulling out-of-range values', () => {
    const a = parseActuals(payload(), NOW)!;
    expect(a.predictedCurrentKn).toBe(2.4);
    expect(a.sea).toEqual({ sigWaveM: 0.5, maxWaveM: 0.6, meanPeriodS: 7.9 });
    expect(a.tideM).toBe(0.45);
    expect(a.harbourTideM).toBe(0.54);
    expect(a.airTempC).toBe(17.5);
    expect(a.waterTempC).toBe(16.8);
    const bad = parseActuals(payload({ SigWaveHeight: '99', AirTemp: 'hot' }), NOW)!;
    expect(bad.sea.sigWaveM).toBeNull();
    expect(bad.airTempC).toBeNull();
  });

  it('accepts numeric values if the feed ever stops stringifying', () => {
    const a = parseActuals(payload({
      TugBerthWind: 23, TugBerthGust: 28.4, TugBerthDirection: 257,
    }), NOW);
    expect(a!.stations[0]).toMatchObject({ windKn: 23, gustKn: 28.4, dirDeg: 257 });
  });

  it('drops a station with out-of-range or unparseable values', () => {
    for (const bad of [
      { TugBerthWind: '230 knts' }, // OCR digit
      { TugBerthWind: '-3 knts' },
      { TugBerthGust: '180 knts' },
      { TugBerthDirection: '457° WSW' },
      { TugBerthDirection: '-10° N' },
      { TugBerthWind: '23 mph' }, // wrong units: never guess
      { TugBerthWind: null },
      { TugBerthWind: '—' },
    ]) {
      const a = parseActuals(payload(bad), NOW);
      expect(a!.stations.map((s) => s.label), JSON.stringify(bad)).toEqual(['Crane 6 (Berth 8)']);
    }
  });

  it('drops a station whose compass suffix disagrees with degrees', () => {
    const a = parseActuals(payload({ TugBerthDirection: '257° NE' }), NOW);
    expect(a!.stations.map((s) => s.label)).toEqual(['Crane 6 (Berth 8)']);
  });

  it('drops a gust well below the sustained wind, tolerates rounding', () => {
    const bad = parseActuals(payload({ TugBerthGust: '8 knts' }), NOW);
    expect(bad!.stations.map((s) => s.label)).toEqual(['Crane 6 (Berth 8)']);
    const rounded = parseActuals(payload({ TugBerthGust: '22 knts' }), NOW);
    expect(rounded!.stations[0].gustKn).toBe(23); // shown as gust = wind
  });

  it('labels data older than 20 min stale, hides it after 2 h', () => {
    const at = (iso: string) => parseActuals(payload(), new Date(iso));
    expect(at('2026-12-21T09:33:00Z')!.stale).toBe(false); // exactly 20 min
    expect(at('2026-12-21T09:34:00Z')!.stale).toBe(true); // 21 min
    expect(at('2026-12-21T11:13:00Z')).not.toBeNull(); // exactly 2 h, stale
    expect(at('2026-12-21T11:14:00Z')).toBeNull(); // hidden, not grey forever
  });

  it('tolerates small future clock skew, rejects implausible futures', () => {
    const soon = parseActuals(payload(), new Date('2026-12-21T09:10:00Z')); // 3 min ahead
    expect(soon!.ageMin).toBe(0);
    expect(soon!.stale).toBe(false);
    expect(parseActuals(payload(), new Date('2026-12-21T08:00:00Z'))).toBeNull();
  });

  it('drops only the current line when current is unreliable', () => {
    for (const bad of [
      { Velocity: '-2.5 knts' }, // sign conflict with FlowDirection
      { Velocity: '25 knts' }, // out of range
      { Velocity: 'fast' },
      { FlowDirection: 'Sideways' },
      { FlowDirection: null },
    ]) {
      const a = parseActuals(payload(bad), NOW);
      expect(a!.current, JSON.stringify(bad)).toBeNull();
      expect(a!.stations).toHaveLength(2);
    }
    expect(parseActuals(payload({ FlowDirection: 'Incoming' }), NOW)!.current)
      .toEqual({ kn: 2.5, flow: 'incoming' });
    expect(parseActuals(payload({ Velocity: '0.0 knts' }), NOW)!.current)
      .toEqual({ kn: 0, flow: 'outgoing' });
  });

  it('fails silent on any unexpected top-level shape', () => {
    for (const bad of [null, undefined, 'nope', 42, {}, { 'potsum-live-fetch': null },
      { 'potsum-live-fetch': 'x' }, { other: {} }]) {
      expect(parseActuals(bad, NOW)).toBeNull();
    }
    expect(parseActuals(payload({ Timestamp: 'not a time' }), NOW)).toBeNull();
    expect(parseActuals(payload({ Timestamp: null }), NOW)).toBeNull();
  });
});

describe('parseNzTimestamp', () => {
  it('converts NZDT (UTC+13) and NZST (UTC+12) local times', () => {
    expect(parseNzTimestamp('21/12/2026 22:13')!.toISOString())
      .toBe('2026-12-21T09:13:00.000Z');
    expect(parseNzTimestamp('15/06/2026 12:00')!.toISOString())
      .toBe('2026-06-15T00:00:00.000Z');
  });

  it('rejects impossible dates and malformed strings', () => {
    for (const bad of ['31/02/2026 10:00', '21/13/2026 10:00', '21/12/2026 25:00',
      '2026-12-21 22:13', '21/12/2026', '', null, 123]) {
      expect(parseNzTimestamp(bad), String(bad)).toBeNull();
    }
  });
});
