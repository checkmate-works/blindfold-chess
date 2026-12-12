/**
 * The arithmetic of the help spotlight, kept free of React and React Native
 * so it can be tested on its own: how much of the window the help sheet
 * covers, where the hole goes, and the path the scrim is drawn with.
 *
 * Every rectangle is in one coordinate space — the scrim's, which covers the
 * whole window — so the callers subtract the scrim's own window origin from
 * what they measure before passing it in.
 */

import type { SheetPlacement } from "../../../components/sheet-frame";

/** A rectangle in window coordinates (points). */
export type Rect = { x: number; y: number; width: number; height: number };

/** The size of the area the scrim covers. */
export type Size = { width: number; height: number };

/** How far the hole reaches past the target on every side. */
export const HOLE_PADDING = 6;

/** The corner radius of the hole, before it is capped to the hole's size. */
export const HOLE_RADIUS = 12;

/**
 * What the OS adds to a sheet beyond its React Native content and the
 * bottom safe-area inset: the grabber, and on iOS 26 the gap a floating
 * sheet leaves under itself. None of it can be measured from React Native.
 */
export const SHEET_CHROME_ALLOWANCE = 24;

/** Two measurements closer than this (points) count as the same. */
const BAND_TOLERANCE = 1;

/**
 * How tall a strip of the window, from its bottom edge up, the help sheet
 * covers: its measured React Native content, the bottom inset, and
 * `SHEET_CHROME_ALLOWANCE` for what the OS draws around it.
 *
 * Deliberately an overestimate. Too much only leaves a little more room
 * between the target and the sheet; too little leaves the target under the
 * sheet's edge.
 */
export function obscuredHeight(
  sheetContentHeight: number,
  bottomInset: number,
): number {
  return sheetContentHeight + bottomInset + SHEET_CHROME_ALLOWANCE;
}

/**
 * How tall a strip of the window, from its bottom edge up, a centred sheet
 * covers: everything from the window's bottom edge to the sheet's top edge.
 *
 * @description
 * A centred sheet (the iPad's form card) lies in the middle of the window,
 * not on its bottom edge, and its position cannot be measured from React
 * Native (`measureInWindow` reports (0, 0) inside a sheet). It sits at the
 * exact centre, though, as tall as its content: on an iPad at 1180pt with a
 * 235pt card the top edge was measured at y 472–473, against
 * (1180 − 235) / 2 = 472.5. So its top edge is `(windowHeight −
 * sheetContentHeight) / 2`, and the strip from there down is
 * `(windowHeight + sheetContentHeight) / 2`.
 *
 * The strip includes the band of window under the card, which the card does
 * not cover. `holeFor` reads only where the strip's top edge is, so it
 * points at nothing below the card; the stage's lift by this much moves a
 * footer target above the card, where a hole can show it.
 */
export function centredObscuredHeight(
  windowHeight: number,
  sheetContentHeight: number,
): number {
  return (windowHeight + sheetContentHeight) / 2;
}

/**
 * The strip of the window, from its bottom edge to the sheet's top edge,
 * that the help sheet covers, for the way the OS placed it: `obscuredHeight`
 * for a sheet on the bottom edge, `centredObscuredHeight` for the centred
 * card. The only place the spotlight tells the two placements apart; the
 * lift and `holeFor` take the result as it comes.
 */
export function obscuredFor({
  placement,
  sheetContentHeight,
  bottomInset,
  windowHeight,
}: {
  placement: SheetPlacement;
  sheetContentHeight: number;
  bottomInset: number;
  windowHeight: number;
}): number {
  return placement === "centred"
    ? centredObscuredHeight(windowHeight, sheetContentHeight)
    : obscuredHeight(sheetContentHeight, bottomInset);
}

/**
 * The hole to cut for `target`, or `null` when the target cannot be shown.
 *
 * @description
 * The hole is the target grown by `HOLE_PADDING` on every side, its left
 * and right edges clipped to the window.
 *
 * A target that cannot be shown whole gets no hole, and the page falls back
 * to the plain sheet with nothing lifted and nothing shaded. "Shown whole"
 * means the unpadded target lies, top and bottom, inside the band between
 * the top of the screen that holds it (`stage.y`, below the header) and the
 * top of the sheet (`windowHeight - obscured`), with 1pt of slack for
 * rounding. When large text grows the sheet to most of the window there is
 * no room left for the target, and a hole half under the sheet would point
 * at nothing; the page's text alone is better. An empty target (zero width
 * or height, not laid out yet) gets no hole either.
 *
 * A target in the native header (`aboveStage`, a header button) lies above
 * the stage by its nature, so for it the band starts at the top of the
 * window instead; the sheet still bounds it from below.
 */
export function holeFor({
  target,
  stage,
  windowWidth,
  windowHeight,
  obscured,
  aboveStage = false,
}: {
  target: Rect;
  stage: Rect;
  windowWidth: number;
  windowHeight: number;
  obscured: number;
  aboveStage?: boolean;
}): Rect | null {
  if (target.width <= 0 || target.height <= 0) return null;

  const bandTop = aboveStage ? 0 : stage.y;
  const bandBottom = windowHeight - obscured;
  if (target.y < bandTop - BAND_TOLERANCE) return null;
  if (target.y + target.height > bandBottom + BAND_TOLERANCE) return null;

  const left = Math.max(0, target.x - HOLE_PADDING);
  const right = Math.min(windowWidth, target.x + target.width + HOLE_PADDING);
  if (right <= left) return null;

  return {
    x: left,
    y: target.y - HOLE_PADDING,
    width: right - left,
    height: target.height + HOLE_PADDING * 2,
  };
}

/**
 * The corner radius a hole is drawn with: `radius`, capped at half the
 * hole's shorter side so a short hole ends in round caps rather than corners
 * that cross. The scrim's cut-out and the ring around it both use it, so the
 * two outlines coincide.
 */
export function holeCornerRadius(hole: Rect, radius: number): number {
  return Math.max(0, Math.min(radius, hole.width / 2, hole.height / 2));
}

/**
 * The SVG path data of the scrim: the whole window, then the rounded hole,
 * as one path. Filled with `fillRule="evenodd"`, the hole's inside is
 * covered twice and so left unpainted.
 *
 * `radius` is capped by `holeCornerRadius`.
 */
export function scrimPath(window: Size, hole: Rect, radius: number): string {
  const r = holeCornerRadius(hole, radius);
  const { x, y, width, height } = hole;
  const outer = `M0 0H${window.width}V${window.height}H0Z`;
  const inner =
    `M${x + r} ${y}` +
    `H${x + width - r}` +
    `A${r} ${r} 0 0 1 ${x + width} ${y + r}` +
    `V${y + height - r}` +
    `A${r} ${r} 0 0 1 ${x + width - r} ${y + height}` +
    `H${x + r}` +
    `A${r} ${r} 0 0 1 ${x} ${y + height - r}` +
    `V${y + r}` +
    `A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
  return outer + inner;
}

/**
 * Whether two measurements are the same rectangle, to within `epsilon`
 * points on each of x, y, width and height.
 *
 * The spotlight places its hole only once the target has stopped moving:
 * after every trigger it measures once a frame, and two frames in a row
 * that agree under this test count as at rest. The tolerance absorbs the
 * sub-point jitter of layout rounding, which would otherwise keep a target
 * that has settled from ever counting as still.
 */
export function sameRect(a: Rect, b: Rect, epsilon = 0.5): boolean {
  return (
    Math.abs(a.x - b.x) <= epsilon &&
    Math.abs(a.y - b.y) <= epsilon &&
    Math.abs(a.width - b.width) <= epsilon &&
    Math.abs(a.height - b.height) <= epsilon
  );
}
