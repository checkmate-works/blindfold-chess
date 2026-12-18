import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  AccessibilityInfo,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type TextInstance,
} from "react-native";
import { useTranslation } from "react-i18next";

import { BottomSheet, useSheetWidth } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { PageDots } from "../../components/PageDots";
import type { SheetFrame } from "../../components/sheet-frame";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";
import { useSpotlightRequest } from "./spotlight";
import { HelpPageShownContext } from "./use-frame-loop";

/** One page of a `PagedSheet`: a title, an optional picture, a paragraph. */
export type SheetPage = {
  /** Unique within the sheet. */
  key: string;
  title: string;
  body: string;
  /** Shown between the title and the text. */
  visual?: ReactNode;
  /**
   * The id of the part of the screen under the sheet that this page is
   * about (registered with `useSpotlightTarget`). While the page is open,
   * that part is lifted above the sheet and cut out of a dimmed screen. A
   * page whose target is not on the screen opens as a plain page.
   */
  spotlight?: string;
};

type Props = {
  /** A follow-up view in the same native sheet, without a dismiss/reopen. */
  detail?: { title: string; content: ReactNode };
  pages: readonly SheetPage[];
  /**
   * The page the sheet opens on, from 0 (the first by default). Read each
   * time the sheet opens.
   */
  initialIndex?: number;
  visible: boolean;
  onClose: () => void;
};

/**
 * Help read one page at a time in a bottom sheet: the page's title, its
 * picture if it has one, its text, and under them the dots, Previous and
 * Next (Close on the last page). A sideways swipe turns the page too. It
 * opens on `initialIndex` every time.
 *
 * @description
 * Both kinds of help in the app are this sheet: a practice module's pages
 * (`moduleHelpSheetPages`) and a screen's tour (`ScreenTourSheet`).
 *
 * The pages lie side by side in a paging scroll view, as the introduction's
 * slides do, because the dots under them say they can be swiped: that is
 * what a row of dots means in every app, and the player has just swiped
 * through the introduction's. The buttons stay for whoever does not know
 * the gesture or does not use it. The swipe is sideways and the sheet's own
 * drag is downward, so the two do not compete.
 *
 * A page is as wide as the sheet (`useSheetWidth`), not the window: on an
 * iPad the sheet is a 580pt card and on an Android tablet a 640dp sheet, so
 * pages as wide as the window would show a slice of the next one and turn
 * past the page. The sheet's width is known only inside the `BottomSheet`,
 * so the pager (`SheetPager`) and its buttons (`SheetPagerControls`) are
 * components rendered as its children. The width first stands in as the
 * window's and changes once the sheet is laid out, and again on a rotation
 * or a resize of the window, so each change scrolls the pager back to the
 * page shown.
 *
 * Every page is mounted while the sheet is shown, so the next one is
 * already there to slide in. The row is as tall as its tallest page and
 * every page takes that height, so the sheet's top edge stays put as the
 * pages turn instead of jumping when a swipe lands on a shorter page. The
 * cost is room under a short page. A picture that moves runs only on the
 * page shown (`HelpPageShownContext`) and starts over when its page comes
 * round, so the pages beside it do not tick out of sight.
 *
 * A page with a `spotlight` target points at that part of the screen under
 * the sheet, as the web's spotlight tour does: it hands the target's id and
 * the sheet's height and placement (`onFrame`: on the bottom edge, or the
 * iPad's card in the middle of the window) to the spotlight
 * (`useSpotlightRequest`), which lifts the screen's footer above the sheet
 * and cuts the part out of a dimmed screen. The page's title still names the part, as it did before there
 * was a spotlight, because a screen reader user cannot see the hole. The
 * request is dropped the moment `visible` turns false, so the lift and the
 * scrim go back while the sheet is still sliding away.
 *
 * The scrim takes no touches and is hidden from screen readers: the OS's
 * own backdrop behind the sheet already blocks the screen and keeps the
 * reader inside the sheet. Only the shown page is open to the screen
 * reader; the others are a swipe away. Turning the page, by a button or a
 * swipe, moves the reader's focus to the new page's title, so it reads the
 * title, the text, the page position and the buttons in that order;
 * without the move, Next changed the page without the reader hearing
 * anything new. Not on opening: the OS puts the focus at the top of the
 * sheet then, and moving it as well would race the OS. This holds on every
 * screen that uses the sheet, the home and dojo tours included.
 *
 * The pictures are mounted only while the sheet is shown, so an animated
 * one does not keep ticking behind the screen.
 */
export function PagedSheet({
  detail,
  pages,
  initialIndex = 0,
  visible,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const [index, setIndex] = useState(initialIndex);
  // The page the pager starts on. Not `current`: an offset that followed the
  // page would pull the pager back to it in the middle of a swipe.
  const [openedAt, setOpenedAt] = useState(initialIndex);
  const [frame, setFrame] = useState<SheetFrame | null>(null);
  const pager = useRef<ScrollViewInstance>(null);
  const titleRefs = useRef<(TextInstance | null)[]>([]);
  // Set when the player turns the page, so the reset to `initialIndex` on
  // opening does not move the screen reader's focus.
  const focusTitleOnTurn = useRef(false);

  const last = Math.max(pages.length - 1, 0);
  const current = Math.min(index, last);
  const target = pages.at(current)?.spotlight;

  // Only on opening: a parent that changes `initialIndex` while the sheet
  // is up must not turn the page under the reader. The pager scrolls itself
  // there (`SheetPager`).
  useEffect(() => {
    if (!visible) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setIndex(initialIndex);
    setOpenedAt(initialIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  useSpotlightRequest(
    visible &&
      !detail &&
      target !== undefined &&
      frame !== null &&
      frame.height > 0
      ? {
          targetId: target,
          sheetContentHeight: frame.height,
          sheetPlacement: frame.placement,
        }
      : null,
  );

  useEffect(() => {
    if (!focusTitleOnTurn.current) return;
    focusTitleOnTurn.current = false;
    const title = titleRefs.current[current];
    if (title) AccessibilityInfo.sendAccessibilityEvent(title, "focus");
  }, [current]);

  if (pages.length === 0) return null;

  const onTurned = (next: number) => {
    focusTitleOnTurn.current = true;
    setIndex(next);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={detail?.title ?? t("common.help")}
      onFrame={setFrame}
      edgeToEdge={!detail}
      footer={
        detail ? undefined : (
          <SheetPagerControls
            count={pages.length}
            current={current}
            pager={pager}
            onClose={onClose}
          />
        )
      }
    >
      {detail ? (
        detail.content
      ) : (
        <SheetPager
          pages={pages}
          pager={pager}
          titleRefs={titleRefs}
          visible={visible}
          initialIndex={initialIndex}
          openedAt={openedAt}
          current={current}
          onTurned={onTurned}
        />
      )}
    </BottomSheet>
  );
}

/**
 * The pages of a `PagedSheet` side by side, each as wide as the sheet.
 * Rendered inside the `BottomSheet`, where the sheet's width is known.
 */
function SheetPager({
  pages,
  pager,
  titleRefs,
  visible,
  initialIndex,
  openedAt,
  current,
  onTurned,
}: {
  pages: readonly SheetPage[];
  pager: RefObject<ScrollViewInstance | null>;
  titleRefs: RefObject<(TextInstance | null)[]>;
  visible: boolean;
  initialIndex: number;
  openedAt: number;
  current: number;
  /** A swipe or a button has landed on page `next`. */
  onTurned: (next: number) => void;
}) {
  const { colors } = useTheme();
  const width = useSheetWidth();
  const last = pages.length - 1;
  // The page shown, for the width effect below, which must not run again
  // on every page turn.
  const currentRef = useRef(current);
  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  // On opening, for a pager kept from the last opening; a new one starts at
  // `contentOffset`.
  useEffect(() => {
    if (!visible) return;
    pager.current?.scrollTo({ x: initialIndex * width, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // The sheet's width changed (laid out at last, rotated, resized): the
  // pages have the new width but the offset is still the old one, between
  // pages, so it is put back on the page shown.
  useEffect(() => {
    pager.current?.scrollTo({ x: currentRef.current * width, animated: false });
  }, [pager, width]);

  // The page under the middle of the sheet, as the dots and the introduction
  // count it; the buttons scroll there too, so both ways land here.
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
      testID="help-sheet-pager"
      horizontal
      pagingEnabled
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={16}
      contentOffset={{ x: openedAt * width, y: 0 }}
      onScroll={onScroll}
    >
      {pages.map((page, i) => {
        const shown = i === current;
        return (
          <View
            key={page.key}
            testID={`help-sheet-page-${i}`}
            accessibilityElementsHidden={!shown}
            importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
            style={[styles.page, { width }]}
          >
            <Text
              ref={(title) => {
                titleRefs.current[i] = title;
              }}
              style={[styles.title, { color: colors.foreground }]}
            >
              {page.title}
            </Text>
            {visible && page.visual != null && (
              <HelpPageShownContext.Provider value={shown}>
                <View style={styles.visual}>{page.visual}</View>
              </HelpPageShownContext.Provider>
            )}
            <Text style={[styles.body, { color: colors.foreground }]}>
              {page.body}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

/**
 * The dots, Previous and Next (Close on the last page) under a
 * `PagedSheet`'s pages. A button scrolls the pager by the sheet's width, and
 * the pager's scroll turns the page, as a swipe does.
 */
function SheetPagerControls({
  count,
  current,
  pager,
  onClose,
}: {
  count: number;
  current: number;
  pager: RefObject<ScrollViewInstance | null>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const width = useSheetWidth();
  const isLast = current >= count - 1;
  const turnTo = (next: number) => pager.current?.scrollTo({ x: next * width });

  return (
    <View style={styles.footer}>
      {count > 1 && <PageDots count={count} index={current} />}
      <View style={styles.buttons}>
        {current > 0 && (
          <Button
            title={t("common.previous")}
            variant="outline"
            onPress={() => turnTo(current - 1)}
            style={styles.button}
          />
        )}
        <Button
          title={isLast ? t("common.close") : t("common.next")}
          onPress={isLast ? onClose : () => turnTo(current + 1)}
          style={styles.button}
          testID="help-sheet-next"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    paddingHorizontal: spacing.lg,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
  },
  visual: {
    marginBottom: spacing.md,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  footer: {
    gap: spacing.md,
  },
  buttons: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  button: {
    flex: 1,
  },
});
