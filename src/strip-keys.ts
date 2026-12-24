import type { KeyboardEvent } from 'react';

// Keyboard travel for hourly strips, shared by Runs/Surf/Pump cards.
// One tab stop per card (the first cell; focusing any cell makes it
// the card's stop, true roving tabindex), arrows move hour to hour
// across midnight, up/down move a day at the same hour, Home/End
// jump to the row's ends. Before this each day row was a stop
// (14 runs × 4 rows = 56 stops before the second card's detail);
// the review counted ~1,000 focusable hour cells on the page.

export function makeStripCellTabbable(cell: HTMLButtonElement): void {
  const card = cell.closest('.card');
  if (!card) return;
  card.querySelectorAll<HTMLButtonElement>('button.cell')
    .forEach((c) => { c.tabIndex = c === cell ? 0 : -1; });
}

export function stripCellKeyDown(e: KeyboardEvent<HTMLButtonElement>): void {
  const keys = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];
  if (!keys.includes(e.key)) return;
  const current = e.currentTarget;
  const row = current.closest('.strip');
  const card = current.closest('.card');
  if (!row || !card) return;
  const rowCells = [...row.querySelectorAll<HTMLButtonElement>('button.cell')];
  const cardCells = [...card.querySelectorAll<HTMLButtonElement>('button.cell')];
  let next: HTMLButtonElement | undefined;
  if (e.key === 'Home') next = rowCells[0];
  else if (e.key === 'End') next = rowCells[rowCells.length - 1];
  else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    next = cardCells[cardCells.indexOf(current) + (e.key === 'ArrowRight' ? 1 : -1)];
  } else {
    // Same hour, adjacent day row. Rows can be partial (first/last
    // day of the forecast), so match by data-hour and fall back to
    // the nearest hour that row has.
    const strips = [...card.querySelectorAll('.strip')];
    const target = strips[strips.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
    if (target) {
      const cells = [...target.querySelectorAll<HTMLButtonElement>('button.cell')];
      const hour = Number(current.dataset.hour);
      next = cells.find((c) => Number(c.dataset.hour) === hour)
        ?? cells.reduce<HTMLButtonElement | undefined>((best, c) =>
          !best || Math.abs(Number(c.dataset.hour) - hour) < Math.abs(Number(best.dataset.hour) - hour)
            ? c : best, undefined);
    }
  }
  if (next) {
    e.preventDefault();
    makeStripCellTabbable(next);
    next.focus();
  }
}
