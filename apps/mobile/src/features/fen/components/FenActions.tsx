import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { analyzablePosition } from "@blindfold-chess/features/chess-core";
import { fenToLichessUrl } from "@blindfold-chess/features/chess-core/fen";
import { LichessLogoIcon } from "@blindfold-chess/icons";

import { Button, EXTERNAL_LINK_ICON } from "../../../components";
import { openExternalUrl } from "../../../lib/web-pages";
import { fontSize, spacing, useTheme } from "../../../theme";

/** How long "Copied" stands in for "Copy FEN" after a copy. */
const COPIED_MS = 2000;

/**
 * "Copy FEN" and "Analyze on Lichess" side by side, under a result board.
 * The second shows only "Analyze": the Lichess knight before it says where,
 * and the external-link mark at its trailing edge says it leaves the app.
 * Spelled out, the label wrapped onto two lines in a half-width button.
 * Screen readers still hear "Analyze on Lichess".
 *
 * The copy button says "Copied" for a moment (announced to screen readers)
 * rather than raising a snackbar: the confirmation lands where the finger is.
 */
export function FenActions({
  fen,
  testIDPrefix,
}: {
  fen: string;
  testIDPrefix: string;
}) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const copy = () => {
    void Clipboard.setStringAsync(fen).then(() => {
      setCopied(true);
      AccessibilityInfo.announceForAccessibility(
        t("fen.problemResult.fenCopied"),
      );
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), COPIED_MS);
    });
  };

  return (
    <View style={styles.row}>
      <Button
        title={t(
          copied ? "fen.problemResult.fenCopied" : "fen.problemResult.copyFen",
        )}
        icon={copied ? "checkmark" : "copy-outline"}
        onPress={copy}
        variant="secondary"
        style={styles.button}
        testID={`${testIDPrefix}-copy-fen`}
      />
      <Button
        title={t("fen.problemResult.analyze")}
        accessibilityLabel={t("fen.problemResult.analyzeOnLichess")}
        icon={({ color, size }) => (
          <LichessLogoIcon color={color} size={size} />
        )}
        trailingIcon={EXTERNAL_LINK_ICON}
        onPress={() => openExternalUrl(fenToLichessUrl(fen))}
        variant="secondary"
        style={styles.button}
        testID={`${testIDPrefix}-analyze-on-lichess`}
      />
    </View>
  );
}

/**
 * {@link FenActions} for the player's board, offered only when the board is a
 * legal position (`analyzablePosition`), with the FEN that check rebuilds:
 * the original's castling rights and en-passant target cut down to what the
 * rebuilt pieces support. Otherwise one muted line says why there is
 * nothing to copy or analyse, so the buttons are not simply missing.
 */
export function RecreationFenActions({ fen }: { fen: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const result = analyzablePosition(fen);
  if (result.ok) {
    return <FenActions fen={result.fen} testIDPrefix="recreation" />;
  }
  // fen.problemResult.unanalyzable.kings, .pawn_placement, .piece_count,
  // .opponent_in_check, .illegal_position
  return (
    <Text
      style={[styles.note, { color: colors.mutedForeground }]}
      testID="recreation-unanalyzable"
    >
      {t(`fen.problemResult.unanalyzable.${result.reason}`)}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  button: {
    flex: 1,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
