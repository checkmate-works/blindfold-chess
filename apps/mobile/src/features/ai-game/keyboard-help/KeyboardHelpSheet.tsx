import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../../components/Button";
import { useFontScale } from "../../../layout/use-font-scale";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import { PagedSheet, type SheetPage } from "../../help/PagedSheet";
import { KEYBOARD_HELP_PAGES, type KeyboardHelpExample } from "./examples";
import { KeyCaps } from "./KeyCaps";
import { KeyboardPractice } from "./KeyboardPractice";

type Props = {
  visible: boolean;
  /** Shows the practice in place of the pages, in the same sheet. */
  practicing: boolean;
  /** Opens the practice; every page has a button for it. */
  onPractice: () => void;
  onClose: () => void;
};

/**
 * How to type a move (キーボードの使い方): the help for the SAN keypad,
 * opened from the closed move-input dock's guide, five pages of one kind
 * of move each, every page with a way into the practice.
 *
 * @description
 * A `PagedSheet`, as every help in the app is, so it pages, closes and
 * reads like the others. One kind of move per page (basics, captures and
 * checks, castling and promotion, two identical pieces, editing and the
 * device keyboard): a single list of examples read as the only way to
 * write a move, where a page of its own can say what may be left out
 * (×, + and #, the = of a promotion) and when an origin is needed. The
 * chapters follow the voice help's (`VoiceHelpSheet`), so a player who
 * reads both finds the same move in the same place.
 *
 * Each example is its description and the keys that type it
 * (`KeyCaps`), not its SAN: what the help teaches is which keys to press.
 * The keys move under the description when they no longer fit beside it,
 * as when the system text size is raised.
 *
 * The practice opens in the same native sheet (`detail`), so going there
 * from a page does not dismiss and reopen the sheet.
 */
export function KeyboardHelpSheet({
  visible,
  practicing,
  onPractice,
  onClose,
}: Props) {
  const { t } = useTranslation();
  const pages: SheetPage[] = KEYBOARD_HELP_PAGES.map(({ key, examples }) => ({
    key,
    // keyboardHelp.pages.basics.title, keyboardHelp.pages.captures.title,
    // keyboardHelp.pages.special.title, keyboardHelp.pages.twoPieces.title,
    // keyboardHelp.pages.editing.title
    title: t(`keyboardHelp.pages.${key}.title`),
    // keyboardHelp.pages.basics.body, keyboardHelp.pages.captures.body,
    // keyboardHelp.pages.special.body, keyboardHelp.pages.twoPieces.body,
    // keyboardHelp.pages.editing.body
    body: t(`keyboardHelp.pages.${key}.body`),
    visual: (
      <View style={{ gap: spacing.xs }}>
        {examples.length > 0 && <Examples examples={examples} />}
        <Button
          title={t("keyboardHelp.practice.title")}
          variant="ghost"
          size="sm"
          onPress={onPractice}
        />
      </View>
    ),
  }));
  return (
    <PagedSheet
      detail={
        visible && practicing
          ? {
              title: t("keyboardHelp.practice.title"),
              content: <KeyboardPractice />,
            }
          : undefined
      }
      pages={pages}
      visible={visible}
      onClose={onClose}
    />
  );
}

/**
 * The width a description asks for before the keys go under it, at the
 * default text size. It grows with the system text size, so larger text
 * wraps the row instead of squeezing the description to a word per line.
 * 112pt beside the longest row of keys (five, 176pt) fits a 390pt-wide
 * phone's page at the default size.
 */
const DESCRIPTION_BASIS = 112;

/** The examples of one page, each its description beside its keys. */
function Examples({ examples }: { examples: readonly KeyboardHelpExample[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const fontScale = useFontScale();
  return (
    <View
      style={[
        styles.examples,
        { backgroundColor: colors.background, borderColor: colors.panelBorder },
      ]}
    >
      {examples.map(({ key, fen, typed }) => {
        // keyboardHelp.examples.piece, keyboardHelp.examples.pawn,
        // keyboardHelp.examples.pieceTakes,
        // keyboardHelp.examples.pieceTakesShort,
        // keyboardHelp.examples.pawnTakes, keyboardHelp.examples.checkOmitted,
        // keyboardHelp.examples.castleShort, keyboardHelp.examples.castleLong,
        // keyboardHelp.examples.promotion, keyboardHelp.examples.byFile,
        // keyboardHelp.examples.byRank, keyboardHelp.examples.bySquare
        const description = t(`keyboardHelp.examples.${key}`);
        return (
          <View
            key={key}
            style={styles.example}
            accessible
            accessibilityLabel={t("keyboardHelp.exampleLabel", {
              description,
              typed,
            })}
          >
            <Text
              style={[
                styles.description,
                {
                  color: colors.foreground,
                  flexBasis: DESCRIPTION_BASIS * fontScale,
                },
              ]}
            >
              {description}
            </Text>
            <KeyCaps typed={typed} fen={fen} />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  examples: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  example: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  description: {
    flexGrow: 1,
    flexShrink: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
});
