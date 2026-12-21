import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";

import { useSheetWidth } from "../../components/BottomSheet";

/** What a `SwipePager`'s owner can ask of it through `ref`. */
export type SwipePagerHandle = {
  /**
   * Scrolls to page `index` (animated unless asked otherwise). Landing there
   * is reported through `onTurned`, the same way a swipe is, so the owner
   * has one place where a page turns.
   */
  turnTo: (index: number, options?: { animated?: boolean }) => void;
};

type Props = {
  count: number;
  /** The page shown. The owner keeps it and updates it from `onTurned`. */
  current: number;
  /**
   * The page the pager opens on, read only when it mounts (it becomes the
   * scroll view's `contentOffset`). Not `current`: an offset that followed
   * the page shown would pull the pager back to it in the middle of a
   * swipe, so later values are ignored and the owner moves a mounted pager
   * with `turnTo`.
   */
  startAt: number;
  /** A swipe or a `turnTo` has landed on another page, `next`. */
  onTurned: (next: number) => void;
  /**
   * Draws page `index`. Called for every page, so the next one is already
   * there to slide in; `shown` is true only for the page shown.
   */
  renderPage: (index: number, shown: boolean) => ReactNode;
  /** The scroll view's testID. */
  testID?: string;
  /** Page `i`'s view gets `${pageTestID}-${i}`. */
  pageTestID?: string;
  ref?: Ref<SwipePagerHandle>;
};

/**
 * Swipe Pager (横めくり): pages side by side in a bottom sheet, one sheet's
 * width each, turned by a sideways swipe or by the owner's buttons.
 *
 * @description
 * Two parts turn pages sideways in a sheet: every help (`PagedSheet`) and
 * the move-input practice's cards (`MovePracticePager`). The mechanics live
 * here once because the sheet's width is the fiddly part: written in both
 * places, a fix for an iPad card or a rotation would land in one and not
 * the other. `PagedSheet`'s tests were kept unchanged when this was taken
 * out of it, as the evidence that the help turns as it did.
 *
 * Use it only inside a `BottomSheet`. A page is as wide as the sheet
 * (`useSheetWidth`), not the window: on an iPad the sheet is a 580pt card
 * and on an Android tablet a 640dp sheet, so pages as wide as the window
 * would show a slice of the next one and turn past the page. The width
 * first stands in as the window's and changes once the sheet is laid out,
 * and again on a rotation or a resize of the window, so each change
 * scrolls the pager back to the page shown: otherwise the pages have the
 * new width while the offset is still the old one, between two pages.
 *
 * The page shown is the one under the middle of the sheet, as dots and the
 * introduction count it. A button scrolls there too (`turnTo`), so a swipe
 * and a button both land in `onTurned`, and the owner cannot tell them
 * apart.
 *
 * The row is as tall as its tallest page and every page takes that height,
 * so the sheet's top edge stays put as the pages turn instead of jumping
 * when a swipe lands on a shorter page. The cost is room under a short
 * page.
 *
 * Only the page shown is open to a screen reader; the others are a swipe
 * away and hidden (`accessibilityElementsHidden` on iOS,
 * `importantForAccessibility` on Android), so the reader does not walk
 * into pages the player cannot see.
 */
export function SwipePager({
  count,
  current,
  startAt,
  onTurned,
  renderPage,
  testID,
  pageTestID,
  ref,
}: Props) {
  const width = useSheetWidth();
  const pager = useRef<ScrollViewInstance>(null);
  const [openedAt] = useState(startAt);
  const last = Math.max(count - 1, 0);
  // The page shown, for the width effect below, which must not run again
  // on every page turn.
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  useImperativeHandle(
    ref,
    () => ({
      turnTo: (index, options) =>
        pager.current?.scrollTo({
          x: index * width,
          animated: options?.animated ?? true,
        }),
    }),
    [width],
  );

  // The sheet's width changed (laid out at last, rotated, resized): the
  // pages have the new width but the offset is still the old one, between
  // pages, so it is put back on the page shown.
  useEffect(() => {
    pager.current?.scrollTo({ x: currentRef.current * width, animated: false });
  }, [width]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width <= 0) return;
    const next = Math.min(
      Math.max(Math.round(event.nativeEvent.contentOffset.x / width), 0),
      last,
    );
    if (next === current) return;
    onTurned(next);
  };

  return (
    <ScrollView
      ref={pager}
      testID={testID}
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={16}
      contentOffset={{ x: openedAt * width, y: 0 }}
      onScroll={onScroll}
    >
      {Array.from({ length: count }, (_, i) => {
        const shown = i === current;
        return (
          <View
            key={i}
            testID={pageTestID === undefined ? undefined : `${pageTestID}-${i}`}
            accessibilityElementsHidden={!shown}
            importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
            style={{ width }}
          >
            {renderPage(i, shown)}
          </View>
        );
      })}
    </ScrollView>
  );
}
