import Ionicons from "@react-native-vector-icons/ionicons";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { getLegalMoves } from "@blindfold-chess/features/chess-core";

import { BottomSheet } from "../../../components/BottomSheet";
import { useLiveRegion } from "../../../lib/live-region";
import {
  borderRadius,
  controlSize,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
  withAlpha,
} from "../../../theme";

type Props = {
  /** The position whose legal moves the sheet lists. */
  fen: string;
  /**
   * Called on every tap, before the sheet opens: the screen counts the
   * first one in a position as a hint.
   */
  onOpen: () => void;
  /**
   * Told when the sheet opens and closes, or leaves with the row while
   * open: the screen keeps a shake from opening a dialog over it.
   */
  onOpenChange?: (open: boolean) => void;
};

/**
 * The web's "Show legal moves", for a player whose moves keep being
 * refused: a row under the keypad that opens a sheet listing every legal
 * move of the position, in SAN and in alphabetical order, as the web's
 * list is.
 *
 * The screen decides when the row is there and whether a tap costs a hint
 * (`onOpen`); this only draws it. The list is read-only: a move from it is
 * still typed, so the player enters it themselves.
 *
 * A sheet rather than a list laid under the keypad, as on the web: the
 * board and the keypad fill a phone's screen, and a list below them would
 * be scrolled to and then scrolled away from to type the move.
 */
export function LegalMovesHint({ fen, onOpen, onOpenChange }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  // Reported as an effect so that the sheet's leaving with this row (the
  // screen stops offering it while the sheet is up) reports it closed too.
  useEffect(() => {
    if (!open || !onOpenChange) return;
    onOpenChange(true);
    return () => onOpenChange(false);
  }, [open, onOpenChange]);
  // The row is mounted only when the screen offers it, so its appearing is
  // the news: announced on mount.
  const liveRegion = useLiveRegion(t("aiGame.session.legalMoves.show"), {
    announceOnMount: true,
  });
  const moves = useMemo(
    () => (open ? [...getLegalMoves(fen)].sort() : []),
    [open, fen],
  );

  return (
    <>
      <Pressable
        onPress={() => {
          onOpen();
          setOpen(true);
        }}
        accessibilityRole="button"
        {...liveRegion}
        testID="legal-moves-hint"
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: withAlpha(
              colors.linkPrimary,
              pressed ? 0.16 : 0.08,
            ),
          },
        ]}
      >
        <Ionicons name="list-outline" size={20} color={colors.linkPrimary} />
        <Text style={[styles.rowText, { color: colors.linkPrimary }]}>
          {t("aiGame.session.legalMoves.show")}
        </Text>
      </Pressable>
      <BottomSheet
        visible={open}
        onClose={() => setOpen(false)}
        title={t("aiGame.session.legalMoves.title")}
      >
        <View style={styles.body}>
          {moves.map((move) => (
            <View
              key={move}
              style={[
                styles.chip,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.panelBorder,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: colors.foreground }]}>
                {move}
              </Text>
            </View>
          ))}
        </View>
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: controlSize.sm.minHeight,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.button,
    marginTop: spacing.sm,
  },
  rowText: {
    flex: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  body: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    paddingBottom: spacing.lg,
  },
  chip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
  },
  chipText: {
    fontFamily: monoFont,
    fontSize: fontSize.md,
  },
});
