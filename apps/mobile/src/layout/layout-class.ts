/**
 * The layout class of the window: `compact` (a phone, or a tablet window
 * as narrow as one) or `regular` (room for a second column).
 *
 * **Only shared parts read it**: the parts in `src/components/` that decide
 * how many columns a collection has and how a practice session is framed.
 * A feature's screen never does (lint `ban/layout-class`). The reason is the
 * one `content-width.ts` gives for keeping the window's size from feature
 * code: a class a screen can read becomes an `if (regular)` on that screen,
 * then on the next, each arranging itself its own way. A screen instead
 * says what it holds (a collection, a board and its controls) to a shared
 * part, and the part arranges it for the class, so every screen of a kind
 * changes together.
 *
 * **The boundary is 600**, the width at which Android's window size class
 * turns from compact to medium. An iPad in full screen, the wider side of
 * an iPad Split View, an Android tablet and an unfolded foldable are
 * `regular`; every phone in portrait, Slide Over and the narrow side of a
 * split are `compact`. iOS draws its own boundary elsewhere: an iPad window
 * between 600 and about 700 wide is horizontally compact to UIKit (a sheet
 * there rises from the bottom edge) while it is `regular` here. Nothing in
 * the app depends on the two agreeing: a sheet measures itself
 * (`components/BottomSheet.tsx`), and the parts that read the class only
 * choose between arrangements that both hold at 600.
 *
 * It is the window's class, not the device's: an `isTablet` flag is wrong
 * for a tablet showing the app in a phone-sized window. Like the hooks of
 * `content-width.ts`, the hook derives from `useWindowDimensions`, so a
 * resize, a rotation, a fold or a split re-renders its caller, and there is
 * no provider.
 */
import { useWindowDimensions } from "react-native";

export type LayoutClass = "compact" | "regular";

/** The narrowest window, in points / dp, that is `regular`. */
export const REGULAR_MIN_WIDTH = 600;

/** The layout class of a window `windowWidth` wide. */
export function layoutClassFor(windowWidth: number): LayoutClass {
  return windowWidth >= REGULAR_MIN_WIDTH ? "regular" : "compact";
}

/** The layout class of the current window. */
export function useLayoutClass(): LayoutClass {
  const { width } = useWindowDimensions();
  return layoutClassFor(width);
}
