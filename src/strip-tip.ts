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
        <span aria-hidden>slide to compare hours</span>
        <button type="button" data-tip-step="1" aria-label="Next hour">1h ›</button>
      </div>`;

export function useStripTooltip() {
  const tipRef = useRef<HTMLDivElement>(null);
  // Cell the tooltip currently describes, and the in-flight touch
  // scrub (pointer id + card, so moves map within that card only).
  const currentRef = useRef<HTMLButtonElement | null>(null);
  const scrubRef = useRef<{ id: number; card: Element; moved: boolean;
    rows: { top: number; bottom: number; left: number; width: number;
      cols: Element[]; present: boolean[] }[] } | null>(null);
  const hideTimerRef = useRef<number | undefined>(undefined);
  const tipPressTimerRef = useRef<number | undefined>(undefined);
  const suppressClickRef = useRef(false);
  // True while pressing a tooltip step button: focusing it blurs
  // the cell, whose onBlur would hide the tooltip mid-tap.
  const tipPressRef = useRef(false);

  const moveTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (el) {
      const half = el.offsetWidth / 2 + 4;
      const cx = Math.min(Math.max(x, half), Math.max(half, window.innerWidth - half));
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
    window.clearTimeout(hideTimerRef.current);
    if (tipRef.current) tipRef.current.style.display = 'none';
    currentRef.current?.classList.remove('tip-current');
  }, []);
  // Blur only: pressing a step button blurs the cell first, and that
  // one hide must be suppressed. Outside tap / Escape / wheel still
  // dismiss immediately even right after a step press.
  const hideTipOnBlur = useCallback(() => {
    if (!tipPressRef.current) hideTip();
  }, [hideTip]);
  // Mouse-leave only: the step buttons sit across a gap from the
  // cell, so an instant hide makes them unreachable by mouse. A
  // short hover-intent delay, cancelled by entering the tooltip or
  // another cell (finishTip), lets the pointer cross.
  const hideTipSoon = useCallback(() => {
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(hideTip, 350);
  }, [hideTip]);

  // Called by each page's showTip after setting innerHTML: show,
  // mark the described cell, grey out a step button at the card's
  // first/last hour, then position.
  const finishTip = useCallback((x: number, y: number) => {
    const el = tipRef.current;
    if (!el) return;
    window.clearTimeout(hideTimerRef.current);
    el.style.display = 'block';
    const cur = currentRef.current?.isConnected ? currentRef.current : null;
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

    // Geometry is captured once at scrub start: pointermove then
    // does no DOM queries or layout reads. Rects stay valid for the
    // gesture — a vertical scroll takeover fires pointercancel and
    // ends the scrub, resize clears it below.
    const captureRows = (card: Element) =>
      [...card.querySelectorAll('.strip')].map((strip) => {
        const r = strip.getBoundingClientRect();
        const cols = [...strip.children].filter((c) => c.classList.contains('cell'));
        return { top: r.top, bottom: r.bottom, left: r.left, width: r.width,
          cols, present: cols.map((c) => c.tagName === 'BUTTON') };
      });
    const cellAtPoint = (rows: ReturnType<typeof captureRows>, x: number, y: number) => {
      if (!rows.length) return null;
      // Row by y, clamped to the nearest row so slight vertical
      // drift can compare day rows — but only slight: drifting well
      // away from the strips must not keep changing the day.
      let row = rows[0];
      let best = Infinity;
      for (const r of rows) {
        const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
        if (d < best) { best = d; row = r; }
      }
      if (best > 28) return null;
      const col = nearestColumn(scrubColumn(x, row.left, row.width), row.present);
      return col >= 0 ? (row.cols[col] as HTMLButtonElement) : null;
    };

    const onPointerDown = (e: PointerEvent) => {
      // A second finger (or palm) mid-scrub must not hide the
      // tooltip or steal the gesture; pinch-zoom still works via
      // the browser's own pointercancel.
      if (scrubRef.current && e.pointerId !== scrubRef.current.id) return;
      const target = e.target as Element | null;
      // Step buttons handle their own click; taps elsewhere dismiss.
      if (target?.closest?.('.tooltip')) {
        tipPressRef.current = true;
        window.clearTimeout(tipPressTimerRef.current);
        tipPressTimerRef.current = window.setTimeout(() => { tipPressRef.current = false; }, 600);
        return;
      }
      if (e.pointerType === 'mouse') {
        const cell = cellOf(e);
        if (!cell) { hideTip(); return; }
        record(cell);
        return; // hover already covers it
      }
      // Touch/pen: start on a cell, or on a missing-hour gap in the
      // strip (nearest real hour), so the whole strip is scrub-able.
      const strip = target?.closest?.('.strip');
      const card = (cellOf(e) ?? strip)?.closest('.card');
      if (!card) { hideTip(); return; }
      const rows = captureRows(card);
      const cell = cellOf(e) ?? cellAtPoint(rows, e.clientX, e.clientY);
      if (!cell) { hideTip(); return; }
      scrubRef.current = { id: e.pointerId, card, moved: false, rows };
      // Show immediately on touch-down (not waiting for click on
      // lift) so the readout is there before the slide starts.
      showCell(cell);
    };
    const onPointerMove = (e: PointerEvent) => {
      const scrub = scrubRef.current;
      if (!scrub || e.pointerId !== scrub.id) return;
      const cell = cellAtPoint(scrub.rows, e.clientX, e.clientY);
      if (cell && cell !== currentRef.current) {
        scrub.moved = true;
        showCell(cell);
      }
    };
    const endScrub = (cancelled: boolean) => (e: PointerEvent) => {
      const scrub = scrubRef.current;
      if (!scrub || e.pointerId !== scrub.id) return;
      scrubRef.current = null;
      // No click follows a cancel (scroll takeover), so suppressing
      // one would only swallow the user's next genuine tap.
      if (scrub.moved && !cancelled) {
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
      const cur = currentRef.current?.isConnected ? currentRef.current : null;
      if (!cur) { hideTip(); return; }
      const cells = cur.closest('.card')
        ? [...cur.closest('.card')!.querySelectorAll<HTMLButtonElement>('button.cell')]
        : [];
      const next = cells[cells.indexOf(cur) + Number(btn.dataset.tipStep)];
      if (next) showCell(next);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') hideTip(); };
    // Page scroll moves the cell but not the fixed tooltip — except
    // mid-scrub, where touchmove IS the gesture (touch-action: pan-y
    // on the strip lets vertical drags scroll natively, which fires
    // pointercancel and ends the scrub; those scrolls still dismiss
    // via the touchmove that follows).
    const onTouchMove = () => { if (!scrubRef.current) hideTip(); };
    // Capture: React's onFocus/onMouseEnter run at the root during
    // bubbling, before a window bubble listener — record must land
    // first or finishTip marks/disables against the previous cell.
    window.addEventListener('mouseover', onOver, true);
    window.addEventListener('focusin', onFocusIn, true);
    const onTipOver = (e: Event) => {
      if ((e.target as Element | null)?.closest?.('.tooltip'))
        window.clearTimeout(hideTimerRef.current);
    };
    window.addEventListener('pointerover', onTipOver);
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    const onPointerUp = endScrub(false);
    const onPointerCancel = endScrub(true);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('click', onClickCapture, true);
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('wheel', hideTip, { passive: true });
    const onResize = () => { scrubRef.current = null; hideTip(); };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mouseover', onOver, true);
      window.removeEventListener('focusin', onFocusIn, true);
      window.removeEventListener('pointerover', onTipOver);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('click', onClickCapture, true);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('wheel', hideTip);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
    };
  }, [hideTip]);

  return { tipRef, moveTip, hideTip, hideTipOnBlur, hideTipSoon, finishTip };
}
