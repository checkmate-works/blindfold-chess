import type { Square } from "@blindfold-chess/types";

import type { AnnotationColor, BoardAnnotations } from "./types";

/**
 * Three-state toggle semantics matching lichess's drawing UX:
 *
 *  1. The element does not exist for this slot (from→to or square) → add it.
 *  2. It exists with the same color → remove it (idempotent toggle off).
 *  3. It exists with a different color → replace the color.
 *
 * The same rule applies to both arrows (slotted by `from`+`to`) and
 * circles (slotted by `square`). Self-consistent toggling is the
 * difference between a single-color picker and a four-color picker
 * collapsing onto the same UI: re-pressing the same color clears,
 * pressing a different color recolors, never accidentally stacking
 * two duplicate marks.
 */
export function toggleArrow(
  curr: BoardAnnotations,
  from: Square,
  to: Square,
  color: AnnotationColor,
): BoardAnnotations {
  const idx = curr.arrows.findIndex((a) => a.from === from && a.to === to);
  if (idx === -1) {
    return { ...curr, arrows: [...curr.arrows, { from, to, color }] };
  }
  const existing = curr.arrows[idx];
  if (existing.color === color) {
    const next = curr.arrows.slice();
    next.splice(idx, 1);
    return { ...curr, arrows: next };
  }
  const next = curr.arrows.slice();
  next[idx] = { from, to, color };
  return { ...curr, arrows: next };
}

/** The circle counterpart of {@link toggleArrow}, slotted by `square`; same three-state rule. */
export function toggleCircle(
  curr: BoardAnnotations,
  square: Square,
  color: AnnotationColor,
): BoardAnnotations {
  const idx = curr.circles.findIndex((c) => c.square === square);
  if (idx === -1) {
    return { ...curr, circles: [...curr.circles, { square, color }] };
  }
  const existing = curr.circles[idx];
  if (existing.color === color) {
    const next = curr.circles.slice();
    next.splice(idx, 1);
    return { ...curr, circles: next };
  }
  const next = curr.circles.slice();
  next[idx] = { square, color };
  return { ...curr, circles: next };
}
