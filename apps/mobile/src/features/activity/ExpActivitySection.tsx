import Ionicons from "@react-native-vector-icons/ionicons";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { DatePeriod } from "@blindfold-chess/features/utils";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import {
  Button,
  Card,
  LIST_ICON_SIZE,
  PracticeListIcon,
  SectionTitle,
  SkeletonBlock,
  SkeletonText,
} from "../../components";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { StreakLabel } from "../streak/StreakLabel";
import { useStreakSummary } from "../streak/use-streak-summary";
import type { ExpActivity } from "./activity-api";
import {
  activityChallengeOf,
  activityDays,
  activityPracticeOf,
  activityRecordsPeriod,
  activityShares,
  type ActivityDay,
  type ActivityShare,
} from "./activity-week";
import { useExpActivity } from "./use-exp-activity";

/** The bars' drawing height; a day with Exp is never drawn under the floor. */
const CHART_HEIGHT = 120;
const BAR_FLOOR = 4;

/** The tappable rows' chevron, whose width the plain rows leave empty. */
const CHEVRON_SIZE = 16;

/**
 * Mypage's activity section: the web mypage's "Activity", the Exp earned
 * per day over the last week.
 *
 * @description
 * The web gives a phone a seven-day bar chart with a breakdown that opens
 * under it when a bar is tapped (its year-long heatmap is for wide
 * screens), and this keeps that layout. What changes is how it reads, after
 * the phone's own activity summaries (the Health and Fitness apps): the
 * heading always holds a figure — the week's total, or the tapped day's —
 * so the panel never opens empty, and the breakdown is always there, for
 * the week or for the day. A second tap on the same bar goes back to the
 * week. Each bar is a button a screen reader names with its date and Exp.
 *
 * The streak (連続練習日数) sits at the end of the title's line, as on the
 * web: smaller than the title, so arriving late moves nothing below it.
 */
export function ExpActivitySection() {
  const { t } = useTranslation();
  const { state, retry } = useExpActivity();

  return (
    <View style={styles.section} testID="mypage-activity">
      <View style={styles.titleRow}>
        <SectionTitle>{t("mypage.activity.title")}</SectionTitle>
        <StreakSummaryText />
      </View>
      <Card>
        {state.status === "loading" ? (
          <ActivitySkeleton />
        ) : state.status === "failed" ? (
          <LoadFailed onRetry={retry} />
        ) : (
          <ActivityBody activity={state.activity} />
        )}
      </Card>
    </View>
  );
}

/**
 * The section drawn from a week given to it rather than read from the
 * server: mypage's faded sample for a player without a username or an
 * account (`sampleExpActivity`), who has no week of their own to ask for.
 * The caller makes it take no taps and hides it from screen readers.
 */
export function ExpActivitySectionPreview({
  activity,
}: {
  activity: ExpActivity;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      <SectionTitle>{t("mypage.activity.title")}</SectionTitle>
      <Card>
        <ActivityBody activity={activity} />
      </Card>
    </View>
  );
}

/**
 * The whole section as a placeholder, for a page that does not know yet
 * whether it will show the section (mypage while the account loads).
 */
export function ExpActivitySectionSkeleton() {
  const { t } = useTranslation();
  return (
    <View style={styles.section}>
      <SectionTitle>{t("mypage.activity.title")}</SectionTitle>
      <Card>
        <ActivitySkeleton />
      </Card>
    </View>
  );
}

/**
 * A flame and "3-day streak · best 10 days", or nothing when `streakSummary` has no
 * figure worth showing.
 */
function StreakSummaryText() {
  const { t } = useTranslation();
  const summary = useStreakSummary();
  if (!summary) return null;
  const parts = [
    summary.current !== null
      ? t("streak.note", { days: summary.current })
      : null,
    summary.longest !== null
      ? t("streak.longest", { days: summary.longest })
      : null,
  ].filter((part) => part !== null);
  return (
    <StreakLabel
      text={parts.join(" · ")}
      style={styles.streak}
      textStyle={styles.streakText}
      testID="mypage-streak"
    />
  );
}

/** Bar heights of the placeholder chart, as shares of the chart's height. */
const SKELETON_BARS = [0.35, 0.6, 0.2, 0.8, 0.45, 0.3, 0.55];

/**
 * The panel's placeholder while the week loads: `ActivityBody`'s heading,
 * seven bars on the chart's height with their labels, the divider and one
 * share row at the rows' height (also the empty line's), so the rows under
 * the panel stay where they will be for a breakdown of one row or none.
 */
function ActivitySkeleton() {
  const { colors } = useTheme();
  return (
    <View style={styles.body}>
      <View>
        <SkeletonText width="35%" lineHeight={19} />
        <SkeletonText width="45%" lineHeight={30} />
      </View>
      <View style={styles.chart}>
        {SKELETON_BARS.map((share, i) => (
          <View key={i} style={styles.barColumn}>
            <View style={styles.barTrack}>
              <SkeletonBlock height={CHART_HEIGHT * share} radius={4} />
            </View>
            <SkeletonText width="70%" lineHeight={16} />
          </View>
        ))}
      </View>
      <View
        style={[styles.divider, { backgroundColor: colors.rowSeparator }]}
      />
      <View style={[styles.shareRow, styles.shareRowInset]}>
        <SkeletonBlock
          width={LIST_ICON_SIZE}
          height={LIST_ICON_SIZE}
          radius={borderRadius.md}
        />
        <SkeletonText
          width="60%"
          lineHeight={20}
          style={styles.skeletonShare}
        />
      </View>
    </View>
  );
}

function ActivityBody({ activity }: { activity: ExpActivity }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const [selected, setSelected] = useState<string | null>(null);

  const days = useMemo(() => activityDays(activity), [activity]);
  // A reload whose week no longer has the tapped day (past midnight UTC)
  // falls back to the week instead of naming a day the chart left out.
  const selectedDay = days.find((d) => d.day === selected) ?? null;
  const shownDays = useMemo(
    () => (selectedDay ? [selectedDay.day] : days.map((d) => d.day)),
    [days, selectedDay],
  );
  const shares = useMemo(
    () => activityShares(activity, shownDays),
    [activity, shownDays],
  );
  const total = selectedDay
    ? selectedDay.exp
    : days.reduce((sum, d) => sum + d.exp, 0);
  const max = Math.max(0, ...days.map((d) => d.exp));
  const locale = i18n.language;

  return (
    <View style={styles.body}>
      <View>
        <Text style={[styles.caption, { color: colors.mutedForeground }]}>
          {selectedDay
            ? formatDay(selectedDay.day, locale, "long")
            : t("mypage.activity.lastDays", { days: days.length })}
        </Text>
        <Text
          style={[styles.total, { color: colors.foreground }]}
          testID="mypage-activity-total"
        >
          {t("mypage.activity.exp", { exp: total.toLocaleString(locale) })}
        </Text>
      </View>

      <View style={styles.chart}>
        {days.map((d) => (
          <Bar
            key={d.day}
            day={d}
            max={max}
            locale={locale}
            selected={d.day === selectedDay?.day}
            dimmed={selectedDay !== null && d.day !== selectedDay.day}
            onPress={() =>
              setSelected((prev) => (prev === d.day ? null : d.day))
            }
          />
        ))}
      </View>

      <View
        style={[styles.divider, { backgroundColor: colors.rowSeparator }]}
      />

      {shares.length === 0 ? (
        <View style={styles.emptyRow}>
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>
            {selectedDay
              ? t("mypage.activity.noActivityDay")
              : t("mypage.activity.noActivityWeek")}
          </Text>
        </View>
      ) : (
        <View style={styles.shares}>
          {shares.map((s) => (
            <ShareRow
              key={s.module}
              share={s}
              locale={locale}
              recordsPeriod={() =>
                activityRecordsPeriod(activity, s.module, shownDays)
              }
            />
          ))}
        </View>
      )}
    </View>
  );
}

/**
 * One practice's line of the breakdown. A practice with a challenge mode
 * opens My Records on that challenge (its `menu` param), in the period
 * holding the challenge's newest Exp among the days shown (`recordsPeriod`,
 * asked at the tap so a screen left open over midnight still picks the
 * right week), drawn as a tappable row: semibold name, a chevron, and the
 * pressed `colors.muted` of the app's list rows. Practices without a
 * challenge, and "Other", stay plain text: My Records lists challenge
 * results only, so it would have nothing of theirs to show. A plain row
 * keeps the tappable row's insets and an empty chevron slot, so every
 * row's Exp ends at the same edge. Each row leads with its practice's
 * icon, as the practice is drawn in My Records and Your Rankings.
 */
function ShareRow({
  share,
  locale,
  recordsPeriod,
}: {
  share: ActivityShare;
  locale: string;
  recordsPeriod: () => DatePeriod;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const challenge = activityChallengeOf(share.module);
  const name = moduleName(share.module, t);
  const exp = t("mypage.activity.exp", {
    exp: share.exp.toLocaleString(locale),
  });

  const texts = (
    <>
      {/* "Other" has no icon; its empty slot keeps every name in one column. */}
      <View style={styles.iconSlot}>
        <PracticeListIcon module={share.module} />
      </View>
      <Text
        style={[
          styles.shareName,
          challenge && styles.shareNamePressable,
          { color: colors.foreground },
        ]}
        numberOfLines={1}
      >
        {name}
      </Text>
      <Text style={[styles.shareExp, { color: colors.mutedForeground }]}>
        {exp}
      </Text>
    </>
  );

  if (!challenge) {
    // Laid out as a tappable row, with an empty slot where the chevron
    // would be, so the Exp figures of both kinds stand in one column.
    return (
      <View style={[styles.shareRow, styles.shareRowInset]}>
        {texts}
        <View style={styles.chevronSlot} />
      </View>
    );
  }
  return (
    <Pressable
      onPress={() =>
        router.push({
          pathname: "/records",
          params: { menu: challenge, period: recordsPeriod() },
        })
      }
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${exp}`}
      accessibilityHint={t("mypage.activity.openRecordsHint")}
      testID={`mypage-activity-share-${share.module}`}
      style={({ pressed }) => [
        styles.shareRow,
        styles.shareRowInset,
        styles.sharePressable,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      {texts}
      <Ionicons
        accessible={false}
        importantForAccessibility="no"
        name="chevron-forward"
        size={CHEVRON_SIZE}
        color={colors.mutedForeground}
      />
    </Pressable>
  );
}

function Bar({
  day,
  max,
  locale,
  selected,
  dimmed,
  onPress,
}: {
  day: ActivityDay;
  max: number;
  locale: string;
  selected: boolean;
  dimmed: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const height =
    day.exp > 0 && max > 0
      ? Math.max(BAR_FLOOR, Math.round((day.exp / max) * CHART_HEIGHT))
      : BAR_FLOOR;
  const fill = day.exp === 0 || dimmed ? colors.muted : colors.chart1;

  return (
    <Pressable
      onPress={onPress}
      style={styles.barColumn}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={t("mypage.activity.barLabel", {
        day: formatDay(day.day, locale, "long"),
        exp: day.exp.toLocaleString(locale),
      })}
      testID={`mypage-activity-bar-${day.day}`}
    >
      <View style={styles.barTrack}>
        <View
          style={[
            styles.bar,
            {
              height,
              backgroundColor: fill,
              borderColor: selected ? colors.foreground : "transparent",
            },
          ]}
        />
      </View>
      <Text
        style={[
          styles.barLabel,
          {
            color: selected ? colors.foreground : colors.mutedForeground,
            fontWeight: selected ? fontWeight.semibold : fontWeight.normal,
          },
        ]}
        numberOfLines={1}
      >
        {formatDay(day.day, locale, "short")}
      </Text>
    </Pressable>
  );
}

function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.placeholder}>
      <Text style={{ color: colors.destructive }}>
        {t("mypage.activity.loadFailed")}
      </Text>
      <Button
        title={t("mypage.retry")}
        variant="ghost"
        size="sm"
        onPress={onRetry}
      />
    </View>
  );
}

/**
 * A day key in the app's language: "11/28" under a bar, "Saturday,
 * November 28" in the heading. Formatted in UTC, the zone the key is a day
 * of, or a phone west of Greenwich would label every bar with the day
 * before.
 */
function formatDay(day: string, locale: string, style: "short" | "long") {
  const date = new Date(`${day}T00:00:00Z`);
  return date.toLocaleDateString(
    locale,
    style === "short"
      ? { month: "numeric", day: "numeric", timeZone: "UTC" }
      : { weekday: "short", month: "long", day: "numeric", timeZone: "UTC" },
  );
}

/**
 * A module's name as the practice tab writes it. Exp with no module (an AI
 * game) or from a practice the app does not have is "Other", as the web's
 * `menuTypes.unknown`.
 */
function moduleName(module: string, t: TFunction): string {
  const practice = activityPracticeOf(module);
  return practice
    ? t(`practice.${practice.i18nKey}.title`)
    : t("mypage.activity.other");
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.sm + 4,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  streak: {
    flexShrink: 1,
  },
  streakText: {
    textAlign: "right",
    fontSize: fontSize.sm,
  },
  placeholder: {
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.lg,
  },
  body: {
    gap: spacing.md,
  },
  caption: {
    fontSize: fontSize.sm,
  },
  total: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    fontVariant: ["tabular-nums"],
  },
  chart: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  barColumn: {
    flex: 1,
    alignItems: "center",
    gap: spacing.xs,
    // The bar is narrow, so the whole column takes the tap.
    minHeight: 44,
  },
  barTrack: {
    height: CHART_HEIGHT,
    width: "100%",
    justifyContent: "flex-end",
  },
  bar: {
    width: "100%",
    borderRadius: 4,
    borderWidth: 2,
  },
  barLabel: {
    fontSize: fontSize.xs,
    fontVariant: ["tabular-nums"],
  },
  divider: {
    height: 1,
  },
  emptyRow: {
    minHeight: touchTarget.minSize,
    justifyContent: "center",
  },
  empty: {
    fontSize: fontSize.sm,
  },
  skeletonShare: {
    flex: 1,
  },
  shares: {
    // Rows carry their own padding (the pressed tint needs room), so the
    // list keeps its old spacing with a smaller gap.
    gap: spacing.xs,
  },
  shareRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    // One height for plain and tappable rows (a tappable one needs the
    // touch target), so the skeleton's row and the empty line can match
    // the first row whichever kind it turns out to be.
    minHeight: touchTarget.minSize,
  },
  shareRowInset: {
    // The tint of a tappable row reaches a little past the texts on each
    // side, while the texts stay aligned with the heading. Plain rows take
    // the same insets, so both kinds lay their texts out alike.
    marginHorizontal: -spacing.sm,
    paddingHorizontal: spacing.sm,
    gap: spacing.sm,
  },
  sharePressable: {
    borderRadius: borderRadius.md,
  },
  chevronSlot: {
    width: CHEVRON_SIZE,
  },
  iconSlot: {
    width: LIST_ICON_SIZE,
  },
  shareName: {
    flex: 1,
    fontSize: 15,
    fontWeight: fontWeight.medium,
  },
  shareNamePressable: {
    fontWeight: fontWeight.semibold,
  },
  shareExp: {
    fontSize: 15,
    fontVariant: ["tabular-nums"],
  },
});
