import { BottomSheet as NativeBottomSheet, RNHostView } from "@expo/ui";
import { presentationSizing } from "@expo/ui/swift-ui/modifiers";
import { useFocusEffect } from "expo-router";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";

import { useTheme, fontSize, fontWeight, spacing } from "../theme";
import {
  firstLayoutMaxWidth,
  measuredSheetWidth,
  sheetPlacement,
  type SheetFrame,
} from "./sheet-frame";

/**
 * The tall sheet's height, as a share of the screen, and the cap on a sheet
 * sized to its content. Some of the screen stays visible above it, so it
 * reads as a layer laid over the screen for a moment.
 */
const TALL_HEIGHT_RATIO = 0.85;

/**
 * On iOS, the form presentation sized to its content's height only: the
 * iPad's centred card in a regular-width window, the usual sheet on the
 * bottom edge everywhere else. Built once, as the modifiers are handed to
 * the native sheet on every render.
 */
const SHEET_MODIFIERS =
  Platform.OS === "ios"
    ? [
        presentationSizing("form", {
          fitted: { horizontal: false, vertical: true },
        }),
      ]
    : undefined;

/**
 * `RNHostView` sizes the sheet to its content's height and leaves the width
 * to the sheet. A constant because `matchContents` is read once, on mount: a
 * new object on a later render mounts the host view again.
 */
const MATCH_CONTENT_HEIGHT = { vertical: true } as const;

/** The width of the sheet being rendered; `null` outside any `BottomSheet`. */
const SheetWidthContext = createContext<number | null>(null);

/**
 * The width of the sheet this is rendered in. Call it only below a
 * BottomSheet.
 *
 * @description
 * A sheet can be narrower than the window (the iPad's 580pt card, an
 * Android tablet's 640dp sheet), so content that sizes itself by width
 * (pages side by side in a pager) takes this, not the window's width. It is
 * the window's width until the sheet has been laid out, then the width the
 * sheet's content was measured at.
 *
 * @throws When called outside a `BottomSheet`: there is no sheet to measure,
 * and the window's width would be wrong on exactly the screens this exists
 * for.
 */
export function useSheetWidth(): number {
  const width = useContext(SheetWidthContext);
  if (width === null) {
    throw new Error("useSheetWidth is called outside a BottomSheet");
  }
  return width;
}

type BottomSheetProps = {
  visible: boolean;
  /**
   * A tap on the backdrop, a drag down, the Android back button, or another
   * screen coming up over the one the sheet was opened on.
   */
  onClose: () => void;
  /** Heading in the sheet's top row. */
  title?: string;
  /**
   * - `content` — as tall as the content, up to 85% of the screen. Option
   *   lists and short notes. On Android too it opens at that full height,
   *   never at Material's half state first (a patch to `@expo/ui`; see the
   *   component's TSDoc).
   * - `tall` — a fixed height the body fills, so switching what is inside
   *   (help pages) does not move the top edge. 85% of the screen on iOS,
   *   full screen on Android (a Material 3 sheet rests only at half and
   *   full, and half is too cramped for a page of text).
   */
  size?: "content" | "tall";
  /** Pinned under the scrolling body (e.g. a primary button). */
  footer?: ReactNode;
  /**
   * The size of the sheet's React Native content and how the OS placed the
   * sheet, each time the content is laid out at the sheet's real width (the
   * first layouts, before the sheet has its width, are not reported). The
   * height is the part of the screen the sheet covers, short of the OS's own
   * margins. The help spotlight reads it to keep its target clear of the
   * sheet.
   */
  onFrame?: (frame: SheetFrame) => void;
  /**
   * The body reaches the sheet's sides instead of sitting inside its side
   * margin, for content that brings its own: a pager whose pages slide in
   * from the sheet's edges rather than appearing at the margin.
   */
  edgeToEdge?: boolean;
  children: ReactNode;
};

/**
 * A sheet that slides up from the bottom — the half-modal most apps use for
 * option lists, short explanations and help.
 *
 * @description
 * The sheet is the platform's own (`@expo/ui`'s `BottomSheet`: SwiftUI's
 * `.sheet` on iOS, Material 3's `ModalBottomSheet` on Android), so the drag
 * down, the fling, pulling down once the body has scrolled back to the top,
 * the closing motion, the backdrop and the grabber all behave the way each
 * platform's own sheets do. It replaced a `Modal` + `PanResponder` sheet
 * that only took the drag on its top row (pulling the body did nothing) and
 * closed on a fixed-time easing instead of carrying on at the speed the
 * finger let go.
 *
 * It is a component opened in place with `visible`, not a route: expo-router's
 * `formSheet` presentation is for a screen of its own, and does not suit a
 * picker that opens over its row and hands a value back. It works inside the
 * full-screen session modal too.
 *
 * The React Native content goes into the native sheet through `RNHostView`.
 * Sized to its content, `matchContents` hands the content's Yoga height to
 * the sheet and only the height: the width comes from the sheet. On iOS a
 * fractional detent does not pass its height down to the content (it lays
 * out at full height and the footer falls off the sheet), so the tall sheet
 * also sizes from its content, which fixes its own height. On Android the
 * tall sheet is full screen and the content fills it.
 *
 * **A sheet in a wide window.** In a regular-width iPad window (an iPad Air
 * 11" at 820 x 1180pt, full screen) a plain `.sheet` becomes a page sheet
 * that covers nearly the whole window, and the height asked for with
 * `.presentationDetents([.height])` is ignored, so a short sheet's content
 * floats in a mostly empty page. On iOS the sheet is therefore presented as
 * a form sized to its content's height alone (`presentationSizing("form",
 * { fitted: { horizontal: false, vertical: true } })`): on such an iPad that
 * is a card in the exact middle of the window, 580pt wide and exactly as
 * tall as the content; in a compact window (an iPhone, an iPad window of
 * about 660pt, Split View) it is the usual sheet on the bottom edge.
 * `presentationSizing` needs iOS 18; earlier versions ignore it and an iPad
 * shows the page sheet as before, which is accepted rather than worked
 * around. On an Android tablet (1280 x 800dp) the Material sheet is 640dp
 * wide, centred on the bottom edge, with no modifier. A patch to `@expo/ui`
 * and a centred dialog of our own were both considered and dropped: the
 * modifier was enough, and a dialog of our own would have to rebuild the
 * backdrop, the blocking of touches behind it and the screen reader's
 * confinement that the native sheet already gives.
 *
 * **Content is laid out at the sheet's width, not the window's.** Since a
 * sheet can be narrower than the window, nothing inside it takes the
 * window's width: the content's own width is measured on layout and handed
 * down through `useSheetWidth`. The first layout cannot be trusted (it runs
 * before the sheet has a width: a report of 0, or the content's own width up
 * to the cap below; the next one is the real 580pt or 640dp), so a report of
 * 0 or wider than the window is dropped (`measuredSheetWidth`) and the
 * window's width stands in until a real one arrives. Where the sheet sits cannot be measured: `measureInWindow`
 * on any view inside it returns (0, 0), the origin of its host view. Its
 * placement is worked out from its width instead (`sheetPlacement`) and
 * reported with its size through `onFrame`.
 *
 * **The first layout is capped in width** (`firstLayoutMaxWidth`), because
 * it decides how text wraps in the later ones too. Without a cap the content
 * is laid out with no width at all, and a `flex: 1` column in a row (a
 * `ListRow`'s texts) takes its longest line, unwrapped, as its flex basis.
 * Yoga keeps that basis for as long as the column itself does not change
 * (`computedFlexBasis` is recalculated only when undefined), and `flex: 1`
 * does not shrink below its basis in React Native, so once the sheet's real
 * width arrived the text still ran off the right edge on one line and pushed
 * the row's chevron out of sight. With any definite width to measure against
 * the basis is 0 and the column follows the sheet. Content mounted after the
 * sheet has its width never had the problem, so look at a sheet's first
 * content when checking this. Fixed here and not with a `flexShrink` in
 * `ListRow`, as every row inside a sheet is exposed to it.
 *
 * A sheet may be closed in the same step as its screen is left (a button
 * in it that sets `visible` to false and navigates away). On Android,
 * closing asks the native sheet to hide, and that call reaches it after
 * the screen's views are gone and fails; `@expo/ui` left the failure
 * unhandled, so it reached Sentry as an unhandled rejection.
 * `patches/@expo__ui@58.0.30.patch` handles it by unmounting the sheet as
 * a finished hide does. Carry it to the next `@expo/ui` version until
 * upstream catches the failure itself.
 *
 * **On Android a content-sized sheet has no half state.** It opens at the
 * full height of its content (capped at 85% of the screen) straight away.
 * A content-sized sheet is given no snap points, and unpatched `@expo/ui`
 * turned that into Material 3's `skipPartiallyExpanded = false`, so content taller than half the screen
 * opened at half height and the controls pinned to the sheet's bottom edge
 * (a help pager's next button, the practice keypad) started off screen,
 * although `@expo/ui`'s own type comment promises such a sheet "auto-sizes
 * to its content", as iOS does. Android's documentation offers the half
 * state as an option, not as how a sheet with controls at its bottom should
 * open. The same patch therefore skips the half state when no snap points
 * are given, and leaves `fillMaxHeight` off so a short sheet still stops at
 * its content. Snap points could not get there through `@expo/ui`'s public
 * API: every one of them either keeps the half state (`half`, a fraction
 * below 1, a height) or fills the screen (`full`, a fraction of 1). Carry
 * this change to the next `@expo/ui` version as well.
 *
 * **A sheet does not outlive its screen's turn in front.** When another
 * screen takes the focus while the sheet is up (a link from outside the app,
 * a notification's tap: nothing on the screen itself can be reached past the
 * sheet's backdrop), the sheet asks to be closed through `onClose`. On iOS
 * the sheet would otherwise stay on top of the new screen with no way to put
 * it down: its screen's views leave the window once covered, and a SwiftUI
 * sheet whose presenter is off screen ignores `isPresented` turning false,
 * so the sheet's own close button, the backdrop and the drag all do nothing.
 * It is closed for good rather than brought back on return, as presenting a
 * sheet while the screen above its own is still sliding away attaches it to
 * a view the OS is moving.
 *
 * The sheet leaves room for the home indicator and the navigation bar
 * itself, so adding `useSafeAreaInsets().bottom` would double it. It also
 * moves out of the keyboard's way itself.
 *
 * On iOS 26 a sheet that rests below full height floats: the OS insets it
 * from the bottom and side edges of the screen and rounds its corners to
 * follow the display's, and only a sheet pulled up to full height meets the
 * edges. The gap under the sheet is that system look, not a stray margin in
 * this component, so it is left alone rather than closed with negative
 * margins — the sheet would then stop matching every other app's on the
 * same iOS version. Earlier iOS versions and Android's Material sheet sit
 * flush with the bottom edge.
 *
 * The backdrop is drawn by the OS and takes no accessibility label; closing
 * is the platform's (VoiceOver's two-finger scrub, Android's back), so a
 * sheet's content should still offer a close or done button of its own.
 *
 * The help spotlight (a page that points at a part of the screen underneath)
 * leaves that backdrop alone too. Its own scrim is drawn below the sheet, so
 * the OS's backdrop still lies over everything: inside the spotlight's hole
 * only the OS's dimming shows, outside it both, and an outline around the
 * hole makes up for the hole being less bright than it would be alone. Kept
 * this way because the OS's backdrop is what blocks touches on the screen
 * behind, closes the sheet on a tap outside it, and keeps VoiceOver and
 * TalkBack inside the sheet; replacing it with the scrim alone (on iOS,
 * letting the background take touches) would mean rebuilding all three.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  size = "content",
  footer,
  onFrame,
  edgeToEdge = false,
  children,
}: BottomSheetProps) {
  const { colors } = useTheme();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const sizesFromContent = Platform.OS === "ios" || size === "content";
  // The last width the content reported, kept raw so that a window that has
  // since narrowed (a rotation) falls back to its own width until the sheet
  // is laid out again.
  const [reportedWidth, setReportedWidth] = useState(0);
  const sheetWidth =
    measuredSheetWidth(reportedWidth, windowWidth) ?? windowWidth;

  // Read through a ref, so that the blur handler below is registered once
  // and not on every render that hands in a new `onClose`.
  const closeIfUp = useRef<() => void>(() => {});
  useEffect(() => {
    closeIfUp.current = () => {
      if (visible) onClose();
    };
  }, [visible, onClose]);
  useFocusEffect(useCallback(() => () => closeIfUp.current(), []));

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setReportedWidth(width);
    const measured = measuredSheetWidth(width, windowWidth);
    if (measured === null || !onFrame) return;
    onFrame({
      width: measured,
      height,
      placement: sheetPlacement({
        os: Platform.OS,
        sheetWidth: measured,
        windowWidth,
      }),
    });
  };

  return (
    <NativeBottomSheet
      isPresented={visible}
      onDismiss={onClose}
      snapPoints={sizesFromContent ? undefined : ["full"]}
      contentPadding={0}
      containerColor={colors.card}
      modifiers={SHEET_MODIFIERS}
    >
      <RNHostView
        matchContents={sizesFromContent ? MATCH_CONTENT_HEIGHT : false}
      >
        <View
          accessibilityViewIsModal
          onLayout={onLayout}
          style={[
            styles.sheet,
            { maxWidth: firstLayoutMaxWidth(windowWidth) },
            size === "content"
              ? { maxHeight: windowHeight * TALL_HEIGHT_RATIO }
              : sizesFromContent
                ? { height: windowHeight * TALL_HEIGHT_RATIO }
                : styles.fill,
          ]}
        >
          <SheetWidthContext.Provider value={sheetWidth}>
            {title ? (
              <Text
                accessibilityRole="header"
                style={[styles.title, { color: colors.foreground }]}
              >
                {title}
              </Text>
            ) : null}
            <ScrollView
              style={size === "content" ? styles.bodyContent : styles.fill}
              contentContainerStyle={edgeToEdge ? undefined : styles.body}
            >
              {children}
            </ScrollView>
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </SheetWidthContext.Provider>
        </View>
      </RNHostView>
    </NativeBottomSheet>
  );
}

const styles = StyleSheet.create({
  sheet: {
    // The OS draws the grabber; the title sits under it.
    paddingTop: Platform.OS === "ios" ? spacing.lg : 0,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
    paddingHorizontal: spacing.lg,
  },
  bodyContent: {
    flexGrow: 0,
    flexShrink: 1,
  },
  body: {
    paddingHorizontal: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.lg,
  },
  fill: {
    flex: 1,
  },
});
