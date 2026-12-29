import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useTranslation } from "react-i18next";

import { FieldHeader } from "../../components";
import { fontSize, spacing, touchTarget, useTheme } from "../../theme";
import type { OpeningRating } from "./topics-api";

const STEPS = [1, 2, 3, 4, 5] as const;

/** The two things an opening's post rates, in the order they are shown. */
const RATING_KINDS = ["preference", "proficiency"] as const;
type RatingKind = (typeof RATING_KINDS)[number];

/**
 * The ratings on a post under an opening: how much its author likes playing
 * the opening and how well they know it, each as its name and five stars.
 * One the author left out is not drawn.
 */
export function OpeningRatingLine({ rating }: { rating: OpeningRating }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.line}>
      {RATING_KINDS.map((kind) => {
        const value = rating[kind];
        if (value === null) return null;
        // topics.rating.{preference,proficiency}
        const label = t(`topics.rating.${kind}`);
        return (
          <View
            key={kind}
            style={styles.item}
            accessible
            accessibilityLabel={t("topics.rating.value", {
              label,
              value,
            })}
          >
            <Text style={[styles.label, { color: colors.mutedForeground }]}>
              {label}
            </Text>
            <View style={styles.stars}>
              {STEPS.map((step) => (
                <Ionicons
                  key={step}
                  name={step <= value ? "star" : "star-outline"}
                  size={14}
                  color={
                    step <= value ? colors.foreground : colors.mutedForeground
                  }
                />
              ))}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/**
 * One rating of the post form: five stars in a row, each a full touch
 * target, the chosen one and those before it filled. Pressing the chosen
 * star again takes the rating back, since a rating is optional. The words
 * for the chosen step stand under the stars ("Like", "Intermediate").
 */
export function OpeningRatingField({
  kind,
  value,
  onChange,
  disabled,
}: {
  kind: RatingKind;
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  // topics.rating.{preferenceQuestion,proficiencyQuestion}
  const label = t(`topics.rating.${kind}Question`);
  // topics.rating.preferenceSteps.{1,2,3,4,5},
  // topics.rating.proficiencySteps.{1,2,3,4,5}
  const stepName = (step: number) => t(`topics.rating.${kind}Steps.${step}`);
  return (
    <View style={styles.field}>
      <FieldHeader label={label} />
      <View style={styles.fieldStars} accessibilityRole="radiogroup">
        {STEPS.map((step) => {
          const on = value !== null && step <= value;
          return (
            <Pressable
              key={step}
              onPress={() => onChange(value === step ? null : step)}
              disabled={disabled}
              accessibilityRole="radio"
              accessibilityLabel={`${label}, ${stepName(step)}`}
              accessibilityState={{ checked: value === step }}
              testID={`topic-post-${kind}-${step}`}
              style={({ pressed }) => [
                styles.star,
                pressed && { backgroundColor: colors.muted },
              ]}
            >
              <Ionicons
                name={on ? "star" : "star-outline"}
                size={26}
                color={on ? colors.foreground : colors.mutedForeground}
              />
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>
        {value === null ? t("topics.rating.none") : stepName(value)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: spacing.md,
    rowGap: spacing.xs,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  stars: {
    flexDirection: "row",
    gap: 1,
  },
  label: {
    fontSize: fontSize.sm,
    lineHeight: 18,
  },
  field: {
    gap: spacing.xs,
  },
  fieldStars: {
    flexDirection: "row",
  },
  star: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: touchTarget.actionSize / 2,
  },
});
