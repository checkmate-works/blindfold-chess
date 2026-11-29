import { Pressable, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";

import { borderRadius, controlSize, useTheme } from "../../../theme";

/**
 * The web's `MoveNavigationControls` under a finished board: to the start,
 * one move back, one move on, to the end. `ply` is the position shown (an
 * index into `replayMoves`' list, 0 = the start) and `lastPly` the final one;
 * the buttons that would go nowhere are off.
 */
export function MoveNavigation({
  ply,
  lastPly,
  onChange,
}: {
  ply: number;
  lastPly: number;
  onChange: (ply: number) => void;
}) {
  const { t } = useTranslation();
  const buttons = [
    {
      icon: "play-skip-back",
      label: t("recall.summary.goToStart"),
      target: 0,
      testID: "recall-nav-start",
    },
    {
      icon: "chevron-back",
      label: t("recall.summary.previousMove"),
      target: ply - 1,
      testID: "recall-nav-previous",
    },
    {
      icon: "chevron-forward",
      label: t("recall.summary.nextMove"),
      target: ply + 1,
      testID: "recall-nav-next",
    },
    {
      icon: "play-skip-forward",
      label: t("recall.summary.goToEnd"),
      target: lastPly,
      testID: "recall-nav-end",
    },
  ] as const;

  return (
    <View style={styles.row}>
      {buttons.map((b) => (
        <StepButton
          key={b.testID}
          icon={b.icon}
          label={b.label}
          disabled={b.target === ply || b.target < 0 || b.target > lastPly}
          onPress={() => onChange(b.target)}
          testID={b.testID}
        />
      ))}
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
  testID,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        {
          borderColor: colors.panelBorder,
          backgroundColor: pressed ? colors.muted : colors.card,
        },
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={disabled ? colors.mutedForeground : colors.foreground}
        style={disabled && styles.disabledIcon}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: 8,
  },
  button: {
    flex: 1,
    minHeight: controlSize.sm.minHeight,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderRadius: borderRadius.md,
  },
  disabledIcon: {
    opacity: 0.4,
  },
});
