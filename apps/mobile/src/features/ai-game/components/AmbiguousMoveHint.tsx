import Ionicons from "@react-native-vector-icons/ionicons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "../../../components/BottomSheet";
import { useLiveRegion } from "../../../lib/live-region";
import {
  borderRadius,
  controlSize,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
  withAlpha,
} from "../../../theme";

type Props = {
  /** The move as typed, e.g. `Nd2`. */
  move: string;
  /** The legal moves it could have meant (`findDisambiguations`). */
  candidates: readonly string[];
  /** Called once the sheet is closed: the hint has been read. */
  onRead: () => void;
  /**
   * Told when the sheet opens and closes, or leaves with the row while
   * open: the screen keeps a shake from opening a dialog over it.
   */
  onOpenChange?: (open: boolean) => void;
};

/**
 * A light-bulb row under the keypad that opens why a move such as `Nd2`
 * was refused although a knight can go there: two knights can, so the
 * move has to name which one (`Nbd2`, `Nfd2`). The sheet lists the moves
 * the player could have meant in this position.
 *
 * The session shows it only once the player has been refused this way
 * more than once, so a slip is just the snackbar and the explanation
 * comes when it is evidently needed — the FAQ entry the app used to open
 * from Help & About, brought to the moment it applies.
 */
export function AmbiguousMoveHint({
  move,
  candidates,
  onRead,
  onOpenChange,
}: Props) {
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
  const liveRegion = useLiveRegion(t("aiGame.session.ambiguousHint.prompt"), {
    announceOnMount: true,
  });

  const close = () => {
    setOpen(false);
    onRead();
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        {...liveRegion}
        testID="ambiguous-move-hint"
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: pressed
              ? withAlpha(colors.primary, 0.16)
              : withAlpha(colors.primary, 0.08),
          },
        ]}
      >
        <Ionicons name="bulb-outline" size={20} color={colors.primary} />
        <Text style={[styles.rowText, { color: colors.primary }]}>
          {t("aiGame.session.ambiguousHint.prompt")}
        </Text>
      </Pressable>
      <BottomSheet
        visible={open}
        onClose={close}
        title={t("aiGame.session.ambiguousHint.title")}
      >
        <View style={styles.body}>
          <Text style={[styles.paragraph, { color: colors.foreground }]}>
            {t("aiGame.session.ambiguousHint.body")}
          </Text>
          <Text style={[styles.paragraph, { color: colors.foreground }]}>
            {t("aiGame.session.ambiguousHint.candidates", {
              move,
              candidates: candidates.join(" / "),
            })}
          </Text>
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
    gap: spacing.md,
    paddingBottom: spacing.lg,
  },
  paragraph: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
});
