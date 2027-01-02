import { describe, expect, it } from 'vitest';
import { labelOffsets, MAP_LABEL_VISUAL_H, placeLabels, type LabelCandidate, type LabelItem } from './map-labels';

const cand = (x: number, y: number, cost = 0): LabelCandidate =>
  ({ anchorX: x, anchorY: y, offsetX: 0, offsetY: -24, cost });
const item = (id: string, priority: number, candidates: LabelCandidate[]): LabelItem =>
  ({ id, width: 180, height: 44, priority, candidates });
const view = { x: 8, y: 64, w: 374, h: 600 };

describe('placeLabels', () => {
  it('separates the Coromandel cluster instead of stacking pills', () => {
    // Screenshot case: three long labels anchored within ~40px.
    const out = placeLabels([
      item('tairua-beach', 1048, [cand(195, 340), cand(195, 290, 10), cand(120, 390, 20)]),
      item('pauanui-beach', 1043, [cand(195, 370), cand(195, 420, 10), cand(270, 440, 20)]),
      item('tairua-pauanui', 1030, [cand(210, 385), cand(210, 480, 10), cand(300, 340, 20)]),
    ], view);
    const rects = [...out.values()].filter(Boolean).map((c) => ({
      x: c!.anchorX + c!.offsetX - 90, y: c!.anchorY + c!.offsetY - 22,
    }));
    expect(rects).toHaveLength(3);
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const overlapX = Math.min(rects[i].x + 180, rects[j].x + 180) - Math.max(rects[i].x, rects[j].x);
        const overlapY = Math.min(rects[i].y + 44, rects[j].y + 44) - Math.max(rects[i].y, rects[j].y);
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

  it('hides a label whose every candidate spills past the viewport', () => {
    // Auckland pump at 320px: labels clipped off the left edge
    // and under the legend instead of hiding (QA 26 Dec 2026).
    const out = placeLabels([
      item('clipped', 10, [cand(30, 300), cand(20, 360, 5)]),
      item('fine', 9, [cand(195, 300)]),
    ], view);
    expect(out.get('clipped')).toBeNull();
    expect(out.get('fine')).not.toBeNull();
  });

  it('avoids covering a score pin (obstacle) when a clear spot exists', () => {
    const pin = { x: 178, y: 259, w: 34, h: 34 };
    const out = placeLabels([
      item('a', 10, [cand(195, 300), cand(195, 380, 10)]),
    ], view, [pin]);
    expect(out.get('a')?.anchorY).toBe(380);
  });

  it('hides a label whose only clear spot sits beside another pin', () => {
    // Coromandel surf QA 2 Jan 2027: at 320px the Whangamatā Bar
    // pill's only non-overlapping candidate landed beside the
    // Whiritoa pin, reading as Whiritoa's name. Hiding beats
    // naming the wrong pin; the pin stays tappable.
    const ownPin = { x: 178, y: 283, w: 34, h: 34 }; // centre 195,300 = anchor
    const foreignPin = { x: 88, y: 383, w: 34, h: 34 }; // centre 105,400
    const nearForeign: LabelCandidate = { anchorX: 195, anchorY: 300, offsetX: -90, offsetY: 100, cost: 0 };
    const out = placeLabels([item('bar', 10, [nearForeign])], view, [ownPin, foreignPin]);
    expect(out.get('bar')).toBeNull();
  });

  it('moves to an associated spot instead of one beside another pin', () => {
    const ownPin = { x: 178, y: 283, w: 34, h: 34 };
    const foreignPin = { x: 88, y: 383, w: 34, h: 34 };
    const nearForeign: LabelCandidate = { anchorX: 195, anchorY: 300, offsetX: -90, offsetY: 100, cost: 0 };
    const associated: LabelCandidate = { anchorX: 195, anchorY: 300, offsetX: 0, offsetY: -60, cost: 50 };
    const out = placeLabels([item('bar', 10, [nearForeign, associated])], view, [ownPin, foreignPin]);
    expect(out.get('bar')).toBe(associated);
  });

  it('prefers candidates inside the usable viewport', () => {
    const out = placeLabels([
      item('a', 10, [cand(40, 300), cand(195, 300, 10)]),
    ], view);
    expect(out.get('a')?.anchorX).toBe(195);
  });
});

describe('labelOffsets', () => {
  it('run pill sits beside a north-south line, edge clear of it', () => {
    const [first] = labelOffsets('run', 180, [0, 1]);
    // Centre east of the line by half pill + gap: pill edge
    // is 8px from the line, not centred over it.
    expect(first.offsetX).toBe(180 / 2 + 8);
    expect(first.offsetY).toBe(0);
  });

  it('run pill sits above an east-west line', () => {
    const [first] = labelOffsets('run', 180, [1, 0]);
    expect(first.offsetX).toBe(0);
    expect(first.offsetY).toBe(-(MAP_LABEL_VISUAL_H / 2 + 8));
  });

  it('every run candidate clears the line by the gap', () => {
    for (const tangent of [[0, 1], [1, 0], [0.707, 0.707], [-0.5, 0.866]] as [number, number][]) {
      for (const o of labelOffsets('run', 180, tangent)) {
        // Perpendicular distance from line to pill centre must
        // exceed pill extent in that direction + gap.
        const px = -tangent[1]; const py = tangent[0];
        const dist = Math.abs(o.offsetX * px + o.offsetY * py);
        const extent = Math.abs(px) * 90 + Math.abs(py) * MAP_LABEL_VISUAL_H / 2;
        expect(dist).toBeGreaterThanOrEqual(extent + 7.9);
      }
    }
  });

  it('pin pill clears the pin radius', () => {
    const [first] = labelOffsets('pin', 90);
    expect(first.offsetX).toBe(90 / 2 + 23);
    expect(first.offsetY).toBe(0);
  });

  it('every inner-ring pin candidate beats every outer-ring one on cost', () => {
    // Closeness outranks compass preference: a detached outer
    // pill over the sea reads worse than a near pill on the
    // unfavoured side (Coromandel surf QA 2 Jan 2027).
    const offsets = labelOffsets('pin', 120);
    // Candidates come in (inner, outer) pairs per direction.
    const inner = offsets.filter((_, i) => i % 2 === 0);
    const outer = offsets.filter((_, i) => i % 2 === 1);
    expect(inner).toHaveLength(8);
    expect(outer).toHaveLength(8);
    expect(Math.max(...inner.map((o) => o.cost)))
      .toBeLessThan(Math.min(...outer.map((o) => o.cost)));
  });
});
