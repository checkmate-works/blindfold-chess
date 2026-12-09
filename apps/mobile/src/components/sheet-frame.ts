/**
 * Where the OS put a `BottomSheet`, worked out from what React Native can
 * measure: the width of the sheet's content and the size of the window.
 *
 * @description
 * The sheet's position on the screen cannot be measured. Inside the sheet,
 * `measureInWindow` reports (0, 0) for every view on both platforms, because
 * the content lives in a host view of its own, so the window coordinates it
 * returns are that host view's. What can be measured is the content's width
 * (from `onLayout`), and that is enough to tell the two ways the OS places
 * the sheet apart:
 *
 * - `bottom` — along the bottom edge of the window. Every phone, Android at
 *   every size (on a 1280dp-wide tablet the Material sheet is 640dp wide and
 *   still rests on the bottom edge, centred), and an iPad window narrow
 *   enough to be compact (a window of about 660pt, Split View).
 * - `centred` — an iPad window wide enough to be regular: the sheet is the
 *   form card, as tall as its content and placed at the exact centre of the
 *   window. Measured on an iPad Air 11" at 820 × 1180pt, a 235pt card had its
 *   top edge at y 472–473 against (1180 − 235) / 2 = 472.5, with no margin
 *   between the card's edge and the content. So the card's top edge is
 *   `(windowHeight − contentHeight) / 2`, which is how the help spotlight
 *   finds the strip of the window the card covers.
 *
 * Kept free of React and React Native so the decision is tested on its own.
 */

/** How the OS placed a sheet in the window; see the module comment. */
export type SheetPlacement = "bottom" | "centred";

/**
 * What a `BottomSheet` reports about itself once laid out: its content's
 * width and height (the height leaves out what the OS draws around the
 * content: the grabber, a floating sheet's gap) and how it is placed.
 */
export type SheetFrame = {
  width: number;
  height: number;
  placement: SheetPlacement;
};

/**
 * The widest an iOS sheet can be, as a share of the window's width, and
 * still count as the centred form card.
 *
 * @description
 * Measured: the iOS 26 floating sheet along the bottom edge is inset a little
 * from the sides and stays at 0.95 of the window's width or more (386pt of a
 * 402pt iPhone, 644pt of a 660pt iPad window). The iPad form card is 580pt
 * whatever the window: 0.71 of an 820pt window, 0.49 of a 1180pt one. 0.9
 * sits between the two with room on both sides. Android is not compared at
 * all: its sheet is 640dp on a 1280dp tablet (0.5) and still on the bottom
 * edge.
 */
export const CENTRED_SHEET_WIDTH_RATIO = 0.9;

/**
 * How the OS placed a sheet whose content is `sheetWidth` wide in a window
 * `windowWidth` wide: `centred` only on iOS with a measured width under
 * `CENTRED_SHEET_WIDTH_RATIO` of the window's, `bottom` otherwise. A width
 * of 0 (not measured yet) is `bottom`, what the sheet is everywhere but a
 * regular-width iPad window.
 */
export function sheetPlacement({
  os,
  sheetWidth,
  windowWidth,
}: {
  os: string;
  sheetWidth: number;
  windowWidth: number;
}): SheetPlacement {
  if (os !== "ios") return "bottom";
  if (sheetWidth <= 0) return "bottom";
  return sheetWidth < windowWidth * CENTRED_SHEET_WIDTH_RATIO
    ? "centred"
    : "bottom";
}
