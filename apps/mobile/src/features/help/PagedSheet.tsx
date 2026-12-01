import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  StyleSheet,
  Text,
  View,
  type TextInstance,
} from "react-native";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { PageDots } from "../../components/PageDots";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";
import { useSpotlightRequest } from "./spotlight";

/** One page of a `PagedSheet`: a title, an optional picture, a paragraph. */
export type SheetPage = {
  /** Unique within the sheet; also remounts the picture between pages. */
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
 * Next (Close on the last page). It opens on `initialIndex` every time.
 *
 * @description
 * Both kinds of help in the app are this sheet: a practice module's pages
 * (`moduleHelpSheetPages`) and a screen's tour (`ScreenTourSheet`).
 *
 * A page with a `spotlight` target points at that part of the screen under
 * the sheet, as the web's spotlight tour does: it hands the target's id and
 * the sheet's height to the spotlight (`useSpotlightRequest`), which lifts
 * the screen's footer above the sheet and cuts the part out of a dimmed
 * screen. The page's title still names the part, as it did before there
 * was a spotlight, because a screen reader user cannot see the hole. The
 * request is dropped the moment `visible` turns false, so the lift and the
 * scrim go back while the sheet is still sliding away.
 *
 * The scrim takes no touches and is hidden from screen readers: the OS's
 * own backdrop behind the sheet already blocks the screen and keeps the
 * reader inside the sheet. Turning the page with Previous or Next moves the
 * screen reader's focus to the new page's title, so it reads the title, the
 * text, the page position and the buttons in that order; without the move,
 * Next changed the page without the reader hearing anything new. Not on
 * opening: the OS puts the focus at the top of the sheet then, and moving
 * it as well would race the OS. This holds on every screen that uses the
 * sheet, the home and dojo tours included.
 *
 * Only the open page's picture is mounted, and only while the sheet is
 * shown, so an animated one does not keep ticking behind the screen.
 */
export function PagedSheet({
  pages,
  initialIndex = 0,
  visible,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [index, setIndex] = useState(initialIndex);
  const [sheetHeight, setSheetHeight] = useState(0);
  const titleRef = useRef<TextInstance | null>(null);
  // Set by Previous / Next only, so the reset to `initialIndex` on opening
  // does not move the screen reader's focus.
  const focusTitleOnTurn = useRef(false);

  // Only on opening: a parent that changes `initialIndex` while the sheet
  // is up must not turn the page under the reader.
  useEffect(() => {
    if (visible) setIndex(initialIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const current = Math.min(index, Math.max(pages.length - 1, 0));
  const page = pages.at(current);
  const target = page?.spotlight;

  useSpotlightRequest(
    visible && target !== undefined && sheetHeight > 0
      ? { targetId: target, sheetContentHeight: sheetHeight }
      : null,
  );

  useEffect(() => {
    if (!focusTitleOnTurn.current) return;
    focusTitleOnTurn.current = false;
    if (titleRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(titleRef.current, "focus");
    }
  }, [current]);

  if (page === undefined) return null;
  const isLast = current >= pages.length - 1;
  const visual = visible ? page.visual : undefined;
  const turnTo = (next: number) => {
    focusTitleOnTurn.current = true;
    setIndex(next);
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("common.help")}
      onContentHeight={setSheetHeight}
      footer={
        <View style={styles.footer}>
          {pages.length > 1 && (
            <PageDots count={pages.length} index={current} />
          )}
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
      }
    >
      <Text ref={titleRef} style={[styles.title, { color: colors.foreground }]}>
        {page.title}
      </Text>
      {visual != null && (
        <View key={page.key} style={styles.visual}>
          {visual}
        </View>
      )}
      <Text style={[styles.body, { color: colors.foreground }]}>
        {page.body}
      </Text>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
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
