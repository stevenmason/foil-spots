import { useCallback, useEffect, useRef } from 'react';

// Shared hourly-strip tooltip controller (Downwind / Pump / Surf).
//
// Mobile problem: hour cells are ~13×12 px on a phone, so tapping
// neighbouring hours to compare them is fiddly. The pattern chart
// apps converge on (Windy timeline, Surfline/Apple Weather graph
// scrubbing) is drag-scrubbing: touch the strip and slide, the
// readout follows hour by hour under your finger. Arrows alone
// would mean a tap per hour; swiping the tooltip itself fights
// page scroll and outside-tap dismiss. So: scrub to compare, plus
// ‹ › step buttons in the tooltip for precise ±1 h after lifting
// (crossing midnight into the adjacent day row).
//
// Everything stays imperative — one tooltip node, no React state —
// so scrubbing/hovering never re-renders the board. Stepping and
// scrubbing both work by focusing the target cell, whose existing
// onFocus shows the tooltip anchored to that cell; that keeps the
// three pages' showTip content code untouched.

// Column (0–23) for an x within a strip row, clamped to the ends
// so sliding past either edge holds the first/last hour.
export function scrubColumn(x: number, left: number, width: number): number {
  if (width <= 0) return 0;
  return Math.min(23, Math.max(0, Math.floor(((x - left) / width) * 24)));
}

// Nearest present (button) column to `col`; missing hours render as
// empty spans, and scrubbing over one should land on the closest
// real hour rather than dead-ending.
export function nearestColumn(col: number, present: boolean[]): number {
  for (let d = 0; d < 24; d++) {
    if (present[col - d]) return col - d;
    if (present[col + d]) return col + d;
  }
  return -1;
}

// Step buttons appended to every strip tooltip's HTML. Disabled
// state is set by finishTip once the current cell is known.
export const tipNavHtml = `
      <div class="tip-nav">
        <button type="button" data-tip-step="-1" aria-label="Previous hour">‹ 1h</button>
        <span aria-hidden>drag strip to scrub</span>
        <button type="button" data-tip-step="1" aria-label="Next hour">1h ›</button>
      </div>`;

export function useStripTooltip() {
  const tipRef = useRef<HTMLDivElement>(null);
  // Cell the tooltip currently describes, and the in-flight touch
  // scrub (pointer id + card, so moves map within that card only).
  const currentRef = useRef<HTMLButtonElement | null>(null);
  const scrubRef = useRef<{ id: number; card: Element; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  // True while pressing a tooltip step button: focusing it blurs
  // the cell, whose onBlur would hide the tooltip mid-tap.
  const tipPressRef = useRef(false);

  const moveTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (el) {
      const cx = Math.min(Math.max(x, 140), Math.max(140, window.innerWidth - 140));
      // Prefer above the cell, then below; on a short (landscape phone)
      // viewport neither may fit, so clamp into view instead of letting
      // the fixed tooltip run off the bottom where it can't be scrolled.
      const h = el.offsetHeight;
      const above = y - h - 12;
      const below = y + 12;
      const top = above >= 8 ? above
        : below + h <= window.innerHeight - 8 ? below
        : Math.max(8, Math.min(above, window.innerHeight - h - 8));
      el.style.transform = `translate(${cx}px, ${top}px) translate(-50%, 0)`;
    }
  }, []);

  const hideTip = useCallback(() => {
    if (tipPressRef.current) return;
    if (tipRef.current) tipRef.current.style.display = 'none';
    currentRef.current?.classList.remove('tip-current');
  }, []);

  // Called by each page's showTip after setting innerHTML: show,
  // mark the described cell, grey out a step button at the card's
  // first/last hour, then position.
  const finishTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    el.style.display = 'block';
    const cur = currentRef.current;
    cur?.classList.add('tip-current');
    const cells = cur?.closest('.card')
      ? [...cur.closest('.card')!.querySelectorAll<HTMLButtonElement>('button.cell')]
      : [];
    const i = cur ? cells.indexOf(cur) : -1;
    el.querySelectorAll<HTMLButtonElement>('[data-tip-step]').forEach((b) => {
      const step = Number(b.dataset.tipStep);
      b.disabled = i < 0 || i + step < 0 || i + step >= cells.length;
    });
    moveTip(x, y);
  }, [moveTip]);

  useEffect(() => {
    const record = (cell: HTMLButtonElement | null) => {
      if (!cell || cell === currentRef.current) return;
      currentRef.current?.classList.remove('tip-current');
      currentRef.current = cell;
    };
    const cellOf = (e: Event) =>
      (e.target as Element | null)?.closest?.('button.cell') as HTMLButtonElement | null;

    // Track which cell the tooltip describes however it was opened:
    // hover, tap, keyboard focus, or scrub (focus).
    const onOver = (e: Event) => record(cellOf(e));
    const onFocusIn = (e: Event) => record(cellOf(e));

    const showCell = (cell: HTMLButtonElement) => {
      record(cell);
      // Focus fires the cell's onFocus -> showTip anchored to it.
      // preventScroll: scrubbing/stepping must never yank the page.
      if (document.activeElement !== cell) cell.focus({ preventScroll: true });
    };

    const cellAtPoint = (card: Element, x: number, y: number) => {
      const strips = [...card.querySelectorAll('.strip')];
      if (!strips.length) return null;
      // Row by y, clamped to the nearest row so a slight vertical
      // drift while scrubbing across can still compare day rows.
      let strip = strips[0];
      let best = Infinity;
      for (const s of strips) {
        const r = s.getBoundingClientRect();
        const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        if (d < best) { best = d; strip = s; }
      }
      const r = strip.getBoundingClientRect();
      const cols = [...strip.children].filter((c) => c.classList.contains('cell'));
      const present = cols.map((c) => c.tagName === 'BUTTON');
      const col = nearestColumn(scrubColumn(x, r.left, r.width), present);
      return col >= 0 ? (cols[col] as HTMLButtonElement) : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      // Step buttons handle their own click; taps elsewhere dismiss.
      if (target?.closest?.('.tooltip')) {
        tipPressRef.current = true;
        window.setTimeout(() => { tipPressRef.current = false; }, 600);
        return;
      }
      const cell = cellOf(e);
      if (!cell) { hideTip(); return; }
      record(cell);
      if (e.pointerType === 'mouse') return; // hover already covers it
      const card = cell.closest('.card');
      if (!card) return;
      scrubRef.current = { id: e.pointerId, card, moved: false };
      // Show immediately on touch-down (not waiting for click on
      // lift) so the readout is there before the slide starts.
      showCell(cell);
    };
    const onPointerMove = (e: PointerEvent) => {
      const scrub = scrubRef.current;
      if (!scrub || e.pointerId !== scrub.id) return;
      const cell = cellAtPoint(scrub.card, e.clientX, e.clientY);
      if (cell && cell !== currentRef.current) {
        scrub.moved = true;
        showCell(cell);
      }
    };
    const endScrub = (e: PointerEvent) => {
      const scrub = scrubRef.current;
      if (!scrub || e.pointerId !== scrub.id) return;
      scrubRef.current = null;
      if (scrub.moved) {
        // The click after lift targets the touch-down cell (implicit
        // pointer capture) and would re-show that hour, undoing the
        // scrub. Swallow exactly that click.
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 400);
      }
    };
    const onClickCapture = (e: MouseEvent) => {
      // Only the scrub's own click (on a cell) is swallowed — a fast
      // step-button tap right after lifting must still work.
      if (suppressClickRef.current && (e.target as Element | null)?.closest?.('button.cell')) {
        suppressClickRef.current = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const btn = (e.target as Element | null)?.closest?.('[data-tip-step]') as HTMLButtonElement | null;
      if (!btn || btn.disabled) return;
      const cur = currentRef.current;
      const cells = cur?.closest('.card')
        ? [...cur.closest('.card')!.querySelectorAll<HTMLButtonElement>('button.cell')]
        : [];
      const next = cells[cells.indexOf(cur!) + Number(btn.dataset.tipStep)];
      if (next) showCell(next);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip(); };
    // Page scroll moves the cell but not the fixed tooltip — except
    // mid-scrub, where touchmove IS the gesture (touch-action: pan-y
    // on the strip lets vertical drags scroll natively, which fires
    // pointercancel and ends the scrub; those scrolls still dismiss
    // via the touchmove that follows).
    const onTouchMove = () => { if (!scrubRef.current) hideTip(); };
    window.addEventListener('mouseover', onOver);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerup', endScrub);
    window.addEventListener('pointercancel', endScrub);
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('wheel', hideTip, { passive: true });
    window.addEventListener('resize', hideTip);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mouseover', onOver);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', endScrub);
      window.removeEventListener('pointercancel', endScrub);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('wheel', hideTip);
      window.removeEventListener('resize', hideTip);
      window.removeEventListener('keydown', onKey);
    };
  }, [hideTip]);

  return { tipRef, moveTip, hideTip, finishTip };
}
