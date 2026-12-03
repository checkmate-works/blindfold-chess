import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { formatMoveAnchor } from "@blindfold-chess/features/chess-core/move-numbering";

import {
  borderRadius,
  fontSize,
  monoFont,
  spacing,
  touchTarget,
  useTheme,
  withAlpha,
} from "../../../theme";
import type { MoveLogEntry } from "@blindfold-chess/features/recall";

type IndividualStatus = Exclude<MoveLogEntry["status"], "autoFilled">;

/** Legend label per square marker (wrong tries have their own). */
const SQUARE_LABEL_KEY = {
  correct: "recall.summary.nailed",
  skipped: "recall.summary.missed",
  auto: "recall.summary.legendAuto",
} as const;

/**
 * The web's `RecallMoveStrip`: one marker per log entry — a green square for
 * a first-try move, amber for "I don't know", grey for the opponent's
 * auto-played move, and a red pill carrying the wrong SAN for each wrong
 * try. The run "Auto-fill All" resolved folds into one "+N auto-filled"
 * chip. Tapping a marker calls `onEntryPress` with its index in the log.
 */
export function RecallMoveStrip({
  log,
  onEntryPress,
}: {
  log: readonly MoveLogEntry[];
  onEntryPress: (entryIndex: number) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const markerColor: Record<IndividualStatus, string> = {
    correct: withAlpha(colors.success, 0.7),
    incorrect: withAlpha(colors.destructive, 0.7),
    skipped: withAlpha(colors.warning, 0.7),
    auto: withAlpha(colors.mutedForeground, 0.4),
  };

  const firstAutoFilled = log.findIndex((e) => e.status === "autoFilled");
  const autoFilledCount = log.filter((e) => e.status === "autoFilled").length;

  const legend: {
    key: string;
    color: string;
    round: boolean;
    label: string;
  }[] = (["correct", "incorrect", "skipped", "auto"] as const)
    .filter((status) => log.some((e) => e.status === status))
    .map((status) => ({
      key: status,
      color: markerColor[status],
      round: false,
      label:
        status === "incorrect"
          ? t("recall.summary.legendIncorrect")
          : t(SQUARE_LABEL_KEY[status]),
    }));
  if (autoFilledCount > 0) {
    legend.push({
      key: "autoFilled",
      color: colors.muted,
      round: true,
      label: t("recall.logAutoFilled"),
    });
  }

  return (
    <View style={styles.container}>
      <View style={styles.strip}>
        {log.map((entry, index) => {
          const status = entry.status;
          if (status === "autoFilled") return null;
          const prefix = formatMoveAnchor(entry.moveNumber, entry.isWhiteMove);
          if (status === "incorrect") {
            const label = `${prefix} ${t("recall.summary.triedMove", {
              move: entry.incorrectMove ?? "",
              correct: entry.move,
            })}`;
            return (
              <Pressable
                key={index}
                onPress={() => onEntryPress(index)}
                accessibilityRole="button"
                accessibilityLabel={label}
                style={styles.hitCell}
              >
                {({ pressed }) => (
                  <View
                    style={[
                      styles.pill,
                      { backgroundColor: markerColor.incorrect },
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={styles.pillText}>{entry.incorrectMove}</Text>
                  </View>
                )}
              </Pressable>
            );
          }
          return (
            <Pressable
              key={index}
              onPress={() => onEntryPress(index)}
              accessibilityRole="button"
              accessibilityLabel={`${prefix} ${entry.move} — ${t(
                SQUARE_LABEL_KEY[status],
              )}`}
              style={styles.hitCell}
            >
              {({ pressed }) => (
                <View
                  style={[
                    styles.square,
                    { backgroundColor: markerColor[status] },
                    pressed && styles.pressed,
                  ]}
                />
              )}
            </Pressable>
          );
        })}
        {autoFilledCount > 0 && (
          <Pressable
            onPress={() => onEntryPress(firstAutoFilled)}
            accessibilityRole="button"
            accessibilityLabel={t("recall.logAutoFilled")}
            style={styles.hitCell}
          >
            {({ pressed }) => (
              <View
                style={[
                  styles.chip,
                  { backgroundColor: colors.muted },
                  pressed && styles.pressed,
                ]}
              >
                <Text
                  style={[styles.chipText, { color: colors.mutedForeground }]}
                >
                  {t("recall.summary.autoFilledCount", {
                    count: autoFilledCount,
                  })}
                </Text>
              </View>
            )}
          </Pressable>
        )}
      </View>
      <View style={styles.legend}>
        {legend.map((item) => (
          <View key={item.key} style={styles.legendItem}>
            <View
              style={[
                styles.legendSwatch,
                {
                  backgroundColor: item.color,
                  borderRadius: item.round ? borderRadius.full : 2,
                },
              ]}
            />
            <Text
              style={[styles.legendText, { color: colors.mutedForeground }]}
            >
              {item.label}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  // No gap: the cells' own transparent margins space the markers apart, and
  // two cells touching edge to edge still never share a point of hit area.
  strip: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  // Every marker sits in a 44pt touch cell of its own. The markers run side
  // by side in a wrapping strip, so a `hitSlop` around a small marker would
  // overlap its neighbours' and a tap between two would land on either;
  // the cell is the hit area, and the marker is drawn inside it.
  hitCell: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
    // Keeps two pills wider than the cell from touching each other.
    paddingHorizontal: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  // 28pt markers, up from the web's 20pt `h-5 w-5 rounded-sm`, so a marker
  // reads as the thing to tap inside its 44pt cell.
  square: {
    width: 28,
    height: 28,
    borderRadius: 3,
  },
  // The pill and chip carry text, so they grow with the system text size
  // (`minHeight`) instead of clipping it at 28pt.
  pill: {
    minHeight: 28,
    borderRadius: 3,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    justifyContent: "center",
  },
  pillText: {
    color: "#ffffff",
    fontFamily: monoFont,
    fontSize: fontSize.xs,
  },
  chip: {
    minHeight: 28,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    justifyContent: "center",
  },
  chipText: {
    fontSize: fontSize.xs,
  },
  pressed: {
    transform: [{ scale: 1.1 }],
  },
  legend: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 12,
    rowGap: spacing.xs,
  },
  legendItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  legendSwatch: {
    width: 12,
    height: 12,
  },
  // The web's `text-[0.65rem]`, rounded up to stay legible.
  legendText: {
    fontSize: 11,
  },
});
