import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { PageDots } from "../../components/PageDots";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";

/** One page of a `PagedSheet`: a title, an optional picture, a paragraph. */
export type SheetPage = {
  /** Unique within the sheet; also remounts the picture between pages. */
  key: string;
  title: string;
  body: string;
  /** Shown between the title and the text. */
  visual?: ReactNode;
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
 * (`moduleHelpSheetPages`) and a screen's tour (`ScreenTourSheet`). The web shows the
 * same texts as a spotlight tour that points at parts of the page; a native
 * screen has no counterpart to that, so a tour here names the part in its
 * page title instead.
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

  // Only on opening: a parent that changes `initialIndex` while the sheet
  // is up must not turn the page under the reader.
  useEffect(() => {
    if (visible) setIndex(initialIndex);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (pages.length === 0) return null;
  const current = Math.min(index, pages.length - 1);
  const page = pages[current];
  const isLast = current >= pages.length - 1;
  const visual = visible ? page.visual : undefined;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("common.help")}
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
                onPress={() => setIndex(current - 1)}
                style={styles.button}
              />
            )}
            <Button
              title={isLast ? t("common.close") : t("common.next")}
              onPress={isLast ? onClose : () => setIndex(current + 1)}
              style={styles.button}
              testID="help-sheet-next"
            />
          </View>
        </View>
      }
    >
      <Text style={[styles.title, { color: colors.foreground }]}>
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
