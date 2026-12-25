import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useTheme, fontSize, spacing, touchTarget } from "../../../theme";

type StartingPositionSwitchProps = {
  value: boolean;
  onChange: (value: boolean) => void;
};

/**
 * "Show starting position": the labelled switch under the training board
 * that puts the starting position's pieces behind the quiz.
 *
 * The row is one control: pressing the label flips the switch too, and a
 * screen reader meets a single switch named by the label, so the platform
 * switch inside is hidden from it and takes no touches of its own. It is on
 * the training screen rather than in the setup form because it applies to
 * training only; the reason is on `useTrainingBoardSettings`.
 */
export function StartingPositionSwitch({
  value,
  onChange,
}: StartingPositionSwitchProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const label = t("coordinateQuiz.session.showStartingPosition");

  return (
    <View style={styles.row}>
      <Pressable
        onPress={() => onChange(!value)}
        accessible
        accessibilityRole="switch"
        accessibilityLabel={label}
        accessibilityState={{ checked: value }}
        style={styles.control}
        testID="starting-position-switch"
      >
        <Text style={[styles.label, { color: colors.foreground }]}>
          {label}
        </Text>
        <View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Switch
            accessible={false}
            value={value}
            onValueChange={onChange}
            // The brand blue (`ring`) in both schemes rather than `primary`:
            // the OS draws the thumb white, which all but vanishes on dark
            // mode's `primary` (a soft blue).
            trackColor={{ true: colors.ring, false: colors.muted }}
          />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: "center",
    // 12pt under the board and 8pt above the score, as on the web; the
    // spacing scale has no 12pt step.
    paddingTop: 12,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.lg,
  },
  control: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: touchTarget.minSize,
    paddingHorizontal: 12,
  },
  label: {
    flexShrink: 1,
    fontSize: fontSize.md,
  },
});
