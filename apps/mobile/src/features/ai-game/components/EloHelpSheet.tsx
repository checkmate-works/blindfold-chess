import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  STOCKFISH_MAX_ELO,
  STOCKFISH_MIN_ELO,
} from "@blindfold-chess/features/ai-game";

import { BottomSheet } from "../../../components/BottomSheet";
import { fontSize, useTheme } from "../../../theme";

type Props = {
  visible: boolean;
  onClose: () => void;
};

/**
 * What the "ELO" beside a Stockfish level means, opened from the "?" next
 * to the opponent picker.
 *
 * A player reads "1320 ELO" against the rating they know from Chess.com or
 * Lichess, and the level ladder starting at 1320 rather than at a
 * beginner's rating looks like a mistake. The sheet says what the number
 * is (Stockfish's own engine scale), why the ladder starts and ends where
 * it does (the range Stockfish accepts), and that the app's short
 * thinking time on a phone makes it a guide rather than a promise. The
 * bounds come from the same constants the engine is configured with, so
 * the text cannot drift from the levels.
 */
export function EloHelpSheet({ visible, onClose }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const text = { color: colors.foreground };

  const paragraphs = [
    t("aiGame.eloHelp.what"),
    t("aiGame.eloHelp.scale"),
    t("aiGame.eloHelp.range", {
      min: STOCKFISH_MIN_ELO,
      max: STOCKFISH_MAX_ELO,
    }),
    t("aiGame.eloHelp.guide"),
  ];

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("aiGame.eloHelp.title")}
    >
      <View style={styles.body}>
        {paragraphs.map((paragraph) => (
          <Text key={paragraph} style={[styles.paragraph, text]}>
            {paragraph}
          </Text>
        ))}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: 12,
    paddingBottom: 16,
  },
  paragraph: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
});
