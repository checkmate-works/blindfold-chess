/**
 * The width a screen's content may take, and the only place feature code
 * learns how big the window is.
 *
 * **Feature code does not read the window's size; it goes through this
 * module.** `useWindowDimensions` (and `Dimensions`) is read only in
 * `src/layout/`, in `components/BottomSheet.tsx` (which sizes the sheet it
 * draws) and in `features/help/spotlight/SpotlightProvider.tsx` (which
 * cuts its hole in window coordinates). Everything else takes
 * `useContentWidth` / `useContentSize`, `useFontScale` or
 * `useMeasuredWidth`. The reason is structural: once a screen holds the
 * window's width, the next change is an `if (width >= …)` on that screen,
 * then on the next, each with its own threshold. Without the width there is
 * nothing to branch on, and a layout has to be one style that holds at every
 * width. Handing out an `isTablet` flag instead was rejected: it is wrong for
 * an iPad app in a window or a split screen (a tablet with a phone-sized
 * window), and it invites the same per-screen branches.
 *
 * **There is no compact / regular size class.** The content column below is
 * a single style — `maxWidth: CONTENT_MAX_WIDTH`, centred — that needs no
 * branch: on a window narrower than the cap it is simply full width. No
 * part needs a class today (a sheet measures itself, the tab bar is the
 * operating system's, and no copy refers to where things are on screen),
 * and code without a caller is not kept. When a part does need one, add it
 * here as one pure function of the window's width with its boundary at 600
 * (Android's tablet threshold, 600dp smallest width, which iPads in full
 * screen also exceed), derived from `useWindowDimensions` so it updates on
 * resize, rotation and split screen like the hooks below.
 *
 * **Why 640.** It is the maximum width Material 3 gives a bottom sheet (as
 * measured on Android), and it sits beside iOS's inset form cards (about
 * 580pt) and its readable content width (about 672pt), so a column of this
 * width reads like the platform's own on both. No phone window is that wide,
 * so on a phone nothing changes. The cap is applied by `Screen` and
 * `TabScrollView`, not by each screen: per-screen caps would repeat one line
 * in some fifty files, and a navigator-level `contentStyle` was not tried.
 *
 * **What windows arrive.** On a phone the app is portrait-only. On a tablet
 * it is not, and cannot be made so: the window rotates, can be split with
 * another app, and on iPad can be a freely resized window. Android 16
 * ignores an app's orientation lock on displays whose smallest width is
 * 600dp or more, and iPadOS 26 deprecates an app's request to run only full
 * screen. So no orientation is fixed or configured here. What the layout
 * promises is that tab screens, lists and sheets hold up in landscape; a
 * practice session in a landscape window has not been measured, so it is
 * not promised.
 *
 * Every hook here derives from `useWindowDimensions`, which subscribes to
 * the window: a resize, a split-screen change, a fold or a rotation
 * re-renders the caller. That is why there is no provider or context.
 */
import { useWindowDimensions } from "react-native";
import type { ViewStyle } from "react-native";

/** The widest a screen's content column grows, in points / dp. */
export const CONTENT_MAX_WIDTH = 640;

/** The content column's width in a window `windowWidth` wide. */
export function contentWidthFor(windowWidth: number): number {
  return Math.min(windowWidth, CONTENT_MAX_WIDTH);
}

/** The width a screen's content column has in the current window. */
export function useContentWidth(): number {
  const { width } = useWindowDimensions();
  return contentWidthFor(width);
}

/**
 * `width` as `useContentWidth()`, `height` the window's height. The height
 * is not capped: a column is narrow, not short.
 */
export function useContentSize(): { width: number; height: number } {
  const { width, height } = useWindowDimensions();
  return { width: contentWidthFor(width), height };
}

/**
 * Style of the content column: full width up to `CONTENT_MAX_WIDTH`, then
 * centred. `width: "100%"` must stay beside `alignSelf: "center"`: without
 * it a centred box shrinks to the width of its content.
 */
export const contentColumn: ViewStyle = {
  width: "100%",
  maxWidth: CONTENT_MAX_WIDTH,
  alignSelf: "center",
};
