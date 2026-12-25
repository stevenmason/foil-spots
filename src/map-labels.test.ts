import { describe, expect, it } from 'vitest';
import { placeLabels, type LabelCandidate, type LabelItem } from './map-labels';

const cand = (x: number, y: number, cost = 0): LabelCandidate =>
  ({ anchorX: x, anchorY: y, offsetX: 0, offsetY: -24, cost });
const item = (id: string, priority: number, candidates: LabelCandidate[]): LabelItem =>
  ({ id, width: 180, height: 31, priority, candidates });
const view = { x: 8, y: 64, w: 374, h: 600 };

describe('placeLabels', () => {
  it('separates the Coromandel cluster instead of stacking pills', () => {
    // Screenshot case: three long labels anchored within ~40px.
    const out = placeLabels([
      item('tairua-beach', 1048, [cand(195, 340), cand(195, 300, 10), cand(120, 380, 20)]),
      item('pauanui-beach', 1043, [cand(195, 370), cand(195, 410, 10), cand(270, 430, 20)]),
      item('tairua-pauanui', 1030, [cand(210, 385), cand(210, 445, 10), cand(300, 350, 20)]),
    ], view);
    const rects = [...out.values()].filter(Boolean).map((c) => ({
      x: c!.anchorX + c!.offsetX - 90, y: c!.anchorY + c!.offsetY - 15.5,
    }));
    expect(rects).toHaveLength(3);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const overlapX = Math.min(rects[i].x + 180, rects[j].x + 180) - Math.max(rects[i].x, rects[j].x);
        const overlapY = Math.min(rects[i].y + 31, rects[j].y + 31) - Math.max(rects[i].y, rects[j].y);
        expect(overlapX <= 0 || overlapY <= 0).toBe(true);
      }
    }
  });

  it('selected/highest priority keeps the natural spot, lower moves', () => {
    const out = placeLabels([
      item('low', 10, [cand(195, 300), cand(195, 360, 10)]),
      item('high', 20, [cand(195, 300), cand(195, 240, 10)]),
    ], view);
    expect(out.get('high')?.anchorY).toBe(300);
    expect(out.get('low')?.anchorY).toBe(360);
  });

  it('hides a label only when every candidate overlaps badly', () => {
    const out = placeLabels([
      item('a', 20, [cand(195, 300)]),
      item('b', 10, [cand(195, 305), cand(200, 295, 5)]),
    ], view);
    expect(out.get('a')).not.toBeNull();
    expect(out.get('b')).toBeNull();
  });

  it('prefers candidates inside the usable viewport', () => {
    const out = placeLabels([
      item('a', 10, [cand(40, 300), cand(195, 300, 10)]),
    ], view);
    expect(out.get('a')?.anchorX).toBe(195);
  });
});
