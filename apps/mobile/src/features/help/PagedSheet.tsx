import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Pressable,
  StyleSheet,
  Text,
  View,
  type TextInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { ChevronLeft } from "lucide-react-native";

import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { PageDots } from "../../components/PageDots";
import type { SheetFrame } from "../../components/sheet-frame";
import {
  useTheme,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
} from "../../theme";
import { useSpotlightRequest } from "./spotlight";
import { SwipePager, type SwipePagerHandle } from "./SwipePager";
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
  /**
   * A follow-up view in the same native sheet, without a dismiss/reopen,
   * drawn instead of the pages and their buttons. Its `content` holds its
   * own side margins: the sheet is edge to edge either way. With `onBack`,
   * a "‹ Back to the help" row sits above the content; removing `detail`
   * shows the page the player was on before it.
   */
  detail?: { title: string; content: ReactNode; onBack?: () => void };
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
 * Turning sideways is `SwipePager`'s, shared with the move-input practice's
 * cards: a page is as wide as the sheet, a change of the sheet's width puts
 * the pager back on the page shown, and the pages not shown are hidden from
 * screen readers. The sheet's width is known only inside the `BottomSheet`,
 * so the pager and its buttons (`SheetPagerControls`) are rendered as its
 * children, and the buttons turn the page through the pager's `turnTo`, the
 * same way a swipe lands.
 *
 * Every page is mounted while the sheet is shown, so the next one is
 * already there to slide in. A picture that moves runs only on the page
 * shown (`HelpPageShownContext`) and starts over when its page comes round,
 * so the pages beside it do not tick out of sight.
 *
 * `detail` is how a help leads into its practice in the same sheet: the
 * keyboard's and the voice input's help each open their practice as the
 * detail, with `onBack` drawing "‹ Back to the help" above it. There is one
 * way in to each input's help and practice, so the player moves between
 * the explanation and the practice without closing the sheet; without
 * `onBack`, closing was the only way out of the practice. Back shows the
 * page the player left (`index` is kept while the detail is up, and the
 * pager mounts afresh on it). The back row is part of this sheet rather
 * than of `BottomSheet`'s title row, which every sheet in the app shares.
 * The sheet is edge to edge with a detail too, because the practice draws
 * its row of cards across the whole sheet; the detail's content keeps its
 * own margins.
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
  const [frame, setFrame] = useState<SheetFrame | null>(null);
  const pager = useRef<SwipePagerHandle>(null);
  const titleRefs = useRef<(TextInstance | null)[]>([]);
  // Set when the player turns the page, so the reset to `initialIndex` on
  // opening does not move the screen reader's focus.
  const focusTitleOnTurn = useRef(false);

  const last = Math.max(pages.length - 1, 0);
  const current = Math.min(index, last);
  const target = pages.at(current)?.spotlight;

  // Only on opening: a parent that changes `initialIndex` while the sheet
  // is up must not turn the page under the reader. A pager kept from the
  // last opening is scrolled there; a new one starts there (`startAt`).
  useEffect(() => {
    if (!visible) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setIndex(initialIndex);
    pager.current?.turnTo(initialIndex, { animated: false });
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
      edgeToEdge
      footer={
        detail ? undefined : (
          <SheetPagerControls
            count={pages.length}
            current={current}
            onTurn={(next) => pager.current?.turnTo(next)}
            onClose={onClose}
          />
        )
      }
    >
      {detail ? (
        <>
          {detail.onBack && <BackToHelp onPress={detail.onBack} />}
          {detail.content}
        </>
      ) : (
        <SwipePager
          ref={pager}
          testID="help-sheet-pager"
          pageTestID="help-sheet-page"
          count={pages.length}
          current={current}
          // Read only as the pager mounts: on the first opening that is
          // `initialIndex`, and after a detail it is the page the player
          // left, which `index` has kept.
          startAt={current}
          onTurned={onTurned}
          renderPage={(i, shown) => (
            <SheetPageView
              page={pages[i]}
              shown={shown}
              visible={visible}
              titleRef={(title) => {
                titleRefs.current[i] = title;
              }}
            />
          )}
        />
      )}
    </BottomSheet>
  );
}

/** One page's title, picture and text, inside the pager's page. */
function SheetPageView({
  page,
  shown,
  visible,
  titleRef,
}: {
  page: SheetPage;
  shown: boolean;
  visible: boolean;
  titleRef: (title: TextInstance | null) => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.page}>
      <Text ref={titleRef} style={[styles.title, { color: colors.foreground }]}>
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
}

/**
 * "‹ Back to the help" above a `detail`, in the link colour as text the
 * player taps is everywhere in the app. Its row is at least a touch
 * target tall and grows with the system text size.
 */
function BackToHelp({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={styles.back}
      testID="help-sheet-back"
    >
      <ChevronLeft size={18} color={colors.linkPrimary} />
      <Text style={[styles.backText, { color: colors.linkPrimary }]}>
        {t("common.backToHelp")}
      </Text>
    </Pressable>
  );
}

/**
 * The dots, Previous and Next (Close on the last page) under a
 * `PagedSheet`'s pages. A button asks the pager to turn (`onTurn`), and the
 * pager reports the page it lands on, as a swipe does.
 */
function SheetPagerControls({
  count,
  current,
  onTurn,
  onClose,
}: {
  count: number;
  current: number;
  onTurn: (next: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const isLast = current >= count - 1;

  return (
    <View style={styles.footer}>
      {count > 1 && <PageDots count={count} index={current} />}
      <View style={styles.buttons}>
        {current > 0 && (
          <Button
            title={t("common.previous")}
            variant="outline"
            onPress={() => onTurn(current - 1)}
            style={styles.button}
          />
        )}
        <Button
          title={isLast ? t("common.close") : t("common.next")}
          onPress={isLast ? onClose : () => onTurn(current + 1)}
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
  back: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: spacing.xs,
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.lg,
  },
  backText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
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
