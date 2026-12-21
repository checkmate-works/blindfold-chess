import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  EARNED_RANK_SLUGS,
  achievedRankCount,
  rankStanding,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { beltColors } from "./belt";

/**
 * The current rank over the ladder from 5kyu to 1dan: one segment per rank,
 * filled in its belt colour once earned, a faint wash of it for the next
 * goal, grey beyond.
 *
 * Without `onPressRank` (the introduction's preview) the segments are read
 * out as one progress bar. With it (the dojo) each segment and its name
 * is a button that opens that rank, read out as the rank and its standing,
 * and the progress is read from the "0 / 6" count beside the current rank
 * instead, so the bar is not announced twice. A segment is at least 44pt
 * tall by its own drawn box (the bar and the name under it), and six of
 * them across even a 320pt screen are wider than 44pt, so no `hitSlop`
 * reaches into a neighbour. Pressed, a segment changes only its fill.
 */
export function RankLadder({
  highest,
  onPressRank,
}: {
  readonly highest: RankSlug | undefined;
  readonly onPressRank?: (slug: RankSlug) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const done = achievedRankCount(highest);
  const total = EARNED_RANK_SLUGS.length;
  const currentName = t(`ranks.names.${highest ?? "mukyu"}`);
  const progressValue = t("dojo.rankProgressValue", {
    rank: currentName,
    done,
    total,
  });

  return (
    <View style={styles.root}>
      <View style={styles.labels}>
        <View style={styles.current}>
          <Text
            style={[styles.currentLabel, { color: colors.mutedForeground }]}
          >
            {t("dojo.currentRank")}
          </Text>
          <Text style={[styles.currentName, { color: colors.foreground }]}>
            {currentName}
          </Text>
        </View>
        <Text
          style={[styles.count, { color: colors.mutedForeground }]}
          {...(onPressRank && {
            accessibilityRole: "progressbar" as const,
            accessibilityLabel: t("dojo.currentRank"),
            accessibilityValue: {
              min: 0,
              max: total,
              now: done,
              text: progressValue,
            },
          })}
        >
          {t("dojo.rankProgress", { done, total })}
        </Text>
      </View>
      <View
        style={styles.segments}
        {...(!onPressRank && {
          accessible: true,
          accessibilityRole: "progressbar" as const,
          accessibilityLabel: t("dojo.currentRank"),
          accessibilityValue: {
            min: 0,
            max: total,
            now: done,
            text: progressValue,
          },
        })}
      >
        {EARNED_RANK_SLUGS.map((slug) => {
          const standing = rankStanding(slug, highest);
          const belt = beltColors(slug, colors);
          const isCurrent = slug === highest;
          const name = t(`ranks.names.${slug}`);
          const content = (
            <>
              <View
                style={[
                  styles.track,
                  {
                    backgroundColor:
                      standing === "achieved"
                        ? belt.fill
                        : standing === "next"
                          ? belt.tint
                          : colors.muted,
                  },
                ]}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  styles.segmentName,
                  { color: colors.mutedForeground },
                  isCurrent && {
                    color: colors.foreground,
                    fontWeight: fontWeight.bold,
                  },
                ]}
              >
                {name}
              </Text>
            </>
          );
          if (!onPressRank) {
            return (
              <View key={slug} style={styles.segment}>
                {content}
              </View>
            );
          }
          return (
            <Pressable
              key={slug}
              testID={`dojo-ladder-${slug}`}
              accessibilityRole="button"
              // dojo.status.achieved, dojo.status.next, dojo.status.locked
              accessibilityLabel={`${name}, ${t(`dojo.status.${standing}`)}`}
              onPress={() => onPressRank(slug)}
              style={({ pressed }) => [
                styles.segment,
                styles.pressableSegment,
                pressed && { backgroundColor: colors.controlPressed },
              ]}
            >
              {content}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm,
  },
  labels: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  current: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: spacing.sm,
    flexShrink: 1,
  },
  currentLabel: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  currentName: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
  },
  count: {
    fontSize: fontSize.xs,
    fontVariant: ["tabular-nums"],
  },
  segments: {
    flexDirection: "row",
    gap: spacing.xs,
  },
  segment: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: spacing.xs,
  },
  pressableSegment: {
    minHeight: touchTarget.minSize,
    justifyContent: "center",
    paddingVertical: spacing.xs,
    borderRadius: borderRadius.md,
  },
  track: {
    alignSelf: "stretch",
    height: 8,
    borderRadius: borderRadius.full,
  },
  segmentName: {
    fontSize: fontSize.xs,
  },
});
