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
// - Labels sit beside, not on, their line/pin (Steven, 26 Dec
//   2026, Auckland screenshot): run pills offset perpendicular
//   to the line at the anchor, so a north-south run's pill no
//   longer centres over and hides the line it names. The pill
//   is small (24px visual) inside a 44px transparent hit area;
//   placement maths uses the hit size so taps can't be stolen
//   by a neighbouring label's invisible margin.
// - Hiding is the last resort, only when every candidate still
//   overlaps badly (dense pin clusters at low zoom). A hidden
//   label returns on zoom-in, when candidates separate; the
//   line/pin itself stays tappable either way.
// - A label must stay associated with its pin: a candidate whose
//   pill sits beside another pin reads as that pin's name (QA
//   2 Jan 2027, Coromandel surf at fit zoom: the Whangamatā Bar
//   pill landed beside the Whiritoa pin at 320px). Such a
//   candidate is worse than hiding, so it is penalised out and
//   hides the label if nothing associated remains. A pill merely
//   detached over open water, beside no pin, still reads by
//   order — hiding those too left the Tairua cluster unnamed.
//   Closeness to the pin also outranks compass preference for
//   the outer ring: a near pill on the unfavoured side still
//   reads as its pin's.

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
    let best: { c: LabelCandidate; score: number; overlap: number; edge: number; misassociated: boolean } | null = null;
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
      // Misassociation: the pill (hit rect) sits beside a foreign
      // pin — an obstacle that is not the anchor pin itself —
      // within the same 6px gap a pill keeps from its own pin,
      // so it reads as that pin's name.
      const misassociated = obstacles.some((p) => {
        const px = p.x + p.w / 2;
        const py = p.y + p.h / 2;
        if (Math.hypot(px - c.anchorX, py - c.anchorY) <= 4) return false;
        return overlapArea(r, p, 12) > 0;
      });
      // Covering a score pin hides the number the pin exists to
      // show, so obstacles weigh as heavily as another pill
      // (at ×2 the Auckland pump cluster's labels sat on pins).
      // A misassociated pill names the wrong pin, which is worse
      // than any overlap, so it outweighs every other term.
      const score = overlap * 10 + obstacleHit * 10 + edge * 200 + c.cost
        + (misassociated ? 1_000_000 : 0);
      if (!best || score < best.score) best = { c, score, overlap, edge, misassociated };
    }
    // Hide when even the best candidate overlaps another pill
    // materially, or spills past the usable viewport: at 320px
    // the Auckland pump labels overlapped each other, clipped
    // off the left edge ("obsonville") and slid under the
    // legend rather than hide (QA 26 Dec 2026). The pin/line
    // stays tappable and its popup carries the name. A slight
    // kiss at a corner is still better than losing the name.
    if (!best || best.misassociated || best.overlap > item.width * item.height * 0.12 || best.edge > 10) {
      out.set(item.id, null);
    } else {
      out.set(item.id, best.c);
      placed.push(rectOf(item, best.c));
    }
  }
  return out;
}

// Rendered pill size (styles.css .map-name-label) and hit size.
// Keep in sync: labelWidth in MapView measures text at this
// font plus horizontal padding and border.
export const MAP_LABEL_FONT_PX = 10.6;
export const MAP_LABEL_VISUAL_H = 24;
export const MAP_LABEL_HIT_H = 44;
export const MAP_LABEL_PAD_X = 8;

const support = (dirX: number, dirY: number, width: number): number =>
  Math.abs(dirX) * width / 2 + Math.abs(dirY) * MAP_LABEL_VISUAL_H / 2;

// Candidate offsets for one anchor. Run labels go beside the
// line: offset perpendicular by the pill's extent in that
// direction plus a gap, so the pill edge clears the line
// whatever its bearing, with along-line shifts as fallbacks.
// Pin labels ring the pin the same way (pin radius 17px).
export function labelOffsets(
  kind: 'run' | 'pin',
  width: number,
  tangent?: [number, number],
): { offsetX: number; offsetY: number; cost: number }[] {
  if (kind === 'pin') {
    const dirs: [number, number][] = [
      [1, 0], [-1, 0], [0, -1], [0, 1],
      [0.707, -0.707], [-0.707, -0.707], [0.707, 0.707], [-0.707, 0.707],
    ];
    // Outer ring only 18px out, and priced above every inner-ring
    // direction (max i*6 = 42): at +34 with cost 34 the outer
    // east pill beat inner west/north pills and floated detached
    // over the sea at Coromandel fit zoom (QA 2 Jan 2027).
    return dirs.flatMap(([dx, dy], i) => [0, 18].map((extra) => {
      const d = support(dx, dy, width) + 23 + extra;
      return { offsetX: dx * d, offsetY: dy * d, cost: i * 6 + extra * 3 };
    }));
  }
  const [tx0, ty0] = tangent ?? [1, 0];
  const len = Math.hypot(tx0, ty0) || 1;
  const tx = tx0 / len; const ty = ty0 / len;
  // Preferred side: east of a north-south line, north of an
  // east-west line (reads as beside/above, not underneath).
  let px = -ty; let py = tx;
  if (px < 0 || (px === 0 && py > 0)) { px = -px; py = -py; }
  const out: { offsetX: number; offsetY: number; cost: number }[] = [];
  for (const side of [1, -1]) {
    const d = support(px, py, width) + 8;
    for (const along of [0, -56, 56, -112, 112]) {
      out.push({
        offsetX: px * side * d + tx * along,
        offsetY: py * side * d + ty * along,
        cost: (side === 1 ? 0 : 14) + Math.abs(along) / 4,
      });
    }
  }
  return out;
}
