// Collision-aware placement for permanent map name labels.
//
// UX rules (Steven, 25 Dec 2026, Coromandel screenshot: the
// Pāuanui Beach label sat underneath Tairua → Pāuanui):
// - A label must never cover another label. Overlap hides the
//   name/score the label exists to show, and the covered pill
//   still looks tappable while the pill on top takes the tap.
// - Priority decides who keeps the obvious spot: the selected
//   item first, then higher scores. Lower-priority labels move
//   along their run / around their pin before they disappear.
// - Moving beats shrinking or truncating: the full name + score
//   stays readable, anchored to a different point on the same
//   line, so association with the run is preserved.
// - Hiding is the last resort, only when every candidate still
//   overlaps badly (dense pin clusters at low zoom). A hidden
//   label returns on zoom-in, when candidates separate; the
//   line/pin itself stays tappable either way.

export interface LabelRect { x: number; y: number; w: number; h: number }

export interface LabelCandidate {
  // Anchor point in container pixels (a point on the run line or
  // the pin), plus where the label centre sits relative to it.
  anchorX: number;
  anchorY: number;
  offsetX: number;
  offsetY: number;
  // Preference cost: lower is more natural (path midpoint, above
  // the line). Overlap/edge penalties dwarf this, so cost only
  // breaks ties between equally clear candidates — which also
  // keeps placement stable across timeline scrubs.
  cost: number;
}

export interface LabelItem {
  id: string;
  width: number;
  height: number;
  priority: number;
  candidates: LabelCandidate[];
}

const rectOf = (item: LabelItem, c: LabelCandidate): LabelRect => ({
  x: c.anchorX + c.offsetX - item.width / 2,
  y: c.anchorY + c.offsetY - item.height / 2,
  w: item.width,
  h: item.height,
});

const overlapArea = (a: LabelRect, b: LabelRect, pad: number): number => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) + pad;
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) + pad;
  return w > 0 && h > 0 ? w * h : 0;
};

// Place labels greedily in priority order. `viewport` is the
// usable container area (controls/timeline already excluded by
// the caller); `obstacles` are rects labels should avoid where
// possible (score pins). Returns the chosen candidate per id,
// or null when the label is hidden rather than overlapped.
export function placeLabels(
  items: LabelItem[],
  viewport: LabelRect,
  obstacles: LabelRect[] = [],
): Map<string, LabelCandidate | null> {
  const placed: LabelRect[] = [];
  const out = new Map<string, LabelCandidate | null>();
  const ordered = [...items].sort((a, b) => b.priority - a.priority);
  for (const item of ordered) {
    let best: { c: LabelCandidate; score: number; overlap: number } | null = null;
    for (const c of item.candidates) {
      const r = rectOf(item, c);
      // 4px breathing room between pills: touching pills read as
      // one merged blob even without true overlap.
      const overlap = placed.reduce((s, p) => s + overlapArea(r, p, 4), 0);
      const obstacleHit = obstacles.reduce((s, p) => s + overlapArea(r, p, 0), 0);
      const edge = Math.max(0, viewport.x - r.x)
        + Math.max(0, r.x + r.w - (viewport.x + viewport.w))
        + Math.max(0, viewport.y - r.y)
        + Math.max(0, r.y + r.h - (viewport.y + viewport.h));
      const score = overlap * 10 + obstacleHit * 2 + edge * 200 + c.cost;
      if (!best || score < best.score) best = { c, score, overlap };
    }
    // Hide only when even the best candidate covers a large share
    // of this label (or is covered by one): a slight kiss at a
    // corner is better than losing the name entirely, a pill
    // buried under another is worse than none.
    if (!best || best.overlap > item.width * item.height * 0.35) {
      out.set(item.id, null);
    } else {
      out.set(item.id, best.c);
      placed.push(rectOf(item, best.c));
    }
  }
  return out;
}
