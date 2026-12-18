import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../components/Button";
import { VoicePractice } from "./VoicePracticeSheet";
import { PagedSheet, type SheetPage } from "../help/PagedSheet";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
} from "../../theme";
import { VOICE_HELP_PAGES, type VoiceHelpExample } from "./help-examples";

type Props = {
  visible: boolean;
  practicing: boolean;
  onPractice?: () => void;
  onClose: () => void;
};

/**
 * How to say a move (指し手の言い方): the help opened from the "?" of the
 * voice panel, one kind of move per page with the phrases that play it.
 *
 * @description
 * The panel's own line has room for one example, and one example reads as
 * the only way: "caballo f3" tells a Spanish player nothing about
 * captures or castling, and hides that the English names work too. The
 * pages give each kind of move its examples, the ways a move may be
 * shortened, and what to do when the recognizer keeps getting a move
 * wrong.
 *
 * Each example is the phrase and the move it plays, so the player sees
 * what the phrase is taken for. The phrases are checked against the
 * matcher in every language (`help-examples.ts`).
 *
 * The caller closes the microphone while the sheet is up: a player
 * reading an example aloud would otherwise play it.
 */
export function VoiceHelpSheet({
  visible,
  onClose,
  practicing,
  onPractice,
}: Props) {
  const { t } = useTranslation();
  const pages: SheetPage[] = VOICE_HELP_PAGES.map(({ key, examples }) => ({
    key,
    // voiceHelp.pages.basics.title, voiceHelp.pages.captures.title,
    // voiceHelp.pages.special.title, voiceHelp.pages.twoPieces.title,
    // voiceHelp.pages.trouble.title
    title: t(`voiceHelp.pages.${key}.title`),
    // voiceHelp.pages.basics.body, voiceHelp.pages.captures.body,
    // voiceHelp.pages.special.body, voiceHelp.pages.twoPieces.body,
    // voiceHelp.pages.trouble.body
    body: t(`voiceHelp.pages.${key}.body`),
    visual: (
      <View style={{ gap: spacing.xs }}>
        <Examples examples={examples} />
        <Button
          title={t("voiceInput.practice")}
          variant="ghost"
          size="sm"
          disabled={!onPractice}
          onPress={() => onPractice?.()}
        />
      </View>
    ),
  }));
  return (
    <PagedSheet
      detail={
        visible && practicing
          ? { title: t("voiceInput.practice"), content: <VoicePractice /> }
          : undefined
      }
      pages={pages}
      visible={visible}
      onClose={onClose}
    />
  );
}

/** The phrases of one page, each beside the move it plays. */
function Examples({ examples }: { examples: readonly VoiceHelpExample[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.examples,
        { backgroundColor: colors.background, borderColor: colors.panelBorder },
      ]}
    >
      {examples.map(({ key, san }) => {
        // voiceHelp.examples.piece, voiceHelp.examples.pawn,
        // voiceHelp.examples.other, voiceHelp.examples.pieceTo,
        // voiceHelp.examples.pieceTakes, voiceHelp.examples.pawnTakes,
        // voiceHelp.examples.castleShort, voiceHelp.examples.castleLong,
        // voiceHelp.examples.promotion, voiceHelp.examples.byFile,
        // voiceHelp.examples.byRank, voiceHelp.examples.bySquare, voiceHelp.examples.alphabet
        const phrase = t(`voiceHelp.examples.${key}`);
        return (
          <View
            key={key}
            style={styles.example}
            accessible
            accessibilityLabel={t("voiceHelp.exampleLabel", {
              phrase,
              move: san,
            })}
          >
            <Text style={[styles.phrase, { color: colors.foreground }]}>
              {phrase}
            </Text>
            <Text style={[styles.move, { color: colors.mutedForeground }]}>
              {san}
            </Text>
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
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  phrase: {
    flex: 1,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  move: {
    fontSize: fontSize.md,
    fontFamily: monoFont,
  },
});
