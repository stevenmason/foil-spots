import { describe, expect, it } from 'vitest';
import { nearestColumn, scrubColumn, tipNavHtml } from './strip-tip';

describe('scrubColumn', () => {
  it('maps x across a strip to 0–23', () => {
    expect(scrubColumn(100, 100, 240)).toBe(0);
    expect(scrubColumn(109, 100, 240)).toBe(0);
    expect(scrubColumn(110, 100, 240)).toBe(1);
    expect(scrubColumn(220, 100, 240)).toBe(12);
    expect(scrubColumn(339, 100, 240)).toBe(23);
  });
  it('clamps past either edge to first/last hour', () => {
    expect(scrubColumn(0, 100, 240)).toBe(0);
    expect(scrubColumn(9999, 100, 240)).toBe(23);
  });
});

describe('nearestColumn', () => {
  const present = Array.from({ length: 24 }, (_, i) => i >= 6);
  it('keeps a present column', () => {
    expect(nearestColumn(12, present)).toBe(12);
  });
  it('lands on the closest real hour over missing hours', () => {
    expect(nearestColumn(0, present)).toBe(6);
    expect(nearestColumn(5, present)).toBe(6);
  });
  it('returns -1 when the row has no hours', () => {
    expect(nearestColumn(12, Array(24).fill(false))).toBe(-1);
  });
});

describe('tipNavHtml', () => {
  it('has both step buttons with labels', () => {
    expect(tipNavHtml).toContain('data-tip-step="-1"');
    expect(tipNavHtml).toContain('data-tip-step="1"');
    expect(tipNavHtml).toContain('aria-label="Previous hour"');
    expect(tipNavHtml).toContain('aria-label="Next hour"');
  });
  it('uses plain slide wording, not scrub jargon', () => {
    expect(tipNavHtml).toContain('slide to compare hours');
    expect(tipNavHtml).not.toContain('scrub');
  });
});
