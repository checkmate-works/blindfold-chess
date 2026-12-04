import { useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  DASHBOARD_PERIODS,
  ORIENTATION_FILTER_MENUS,
  PIECE_FILTER_MENUS,
  getComparisonLabelKey,
  getNavigablePreviousPeriod,
  getPreviousPeriodLabel,
} from "@blindfold-chess/features/challenge-records";
import {
  LEGAL_MOVES_PIECE_OF,
  LEGAL_MOVES_PIECE_SELECTIONS,
} from "@blindfold-chess/features/legal-moves";
import { CHALLENGE_MENU_TYPES } from "@blindfold-chess/features/practice-registry";
import { PracticeIcon, isPracticeIconName } from "@blindfold-chess/icons";
import type { BoardOrientation, PieceType } from "@blindfold-chess/types";

import {
  BoardOrientationSelector,
  BottomBar,
  Button,
  FilterChips,
  ListIcon,
  ListRow,
  ListSection,
  PieceSelector,
  Screen,
  SelectRow,
  SkeletonBlock,
  SkeletonListSection,
  SkeletonText,
} from "../components";
import { practiceModuleRoute } from "../navigation/practice-modules";
import { routeBelow } from "../navigation/route-below";
import { challengeKeyParams } from "../features/records/challenge-key-params";
import { RecordColumnsHeader, RecordRow } from "../features/records/RecordRow";
import { RecordStats } from "../features/records/RecordStats";
import { SCORE_CHART_HEIGHT, ScoreChart } from "../features/records/ScoreChart";
import { menuNameOf, practiceModuleOf } from "../features/records/menu-name";
import { useRecordsDashboard } from "../features/records/use-records-dashboard";
import { fontSize, spacing, useTheme, withAlpha } from "../theme";

/**
 * The shared selection-to-piece table, looked up by the key filter, which is
 * any stored key: one that is not a selection draws no piece.
 */
const PIECE_OF: Readonly<Record<string, PieceType | null>> =
  LEGAL_MOVES_PIECE_OF;

/**
 * My Records (the web's `/mypage/challenges`): the player's own challenge
 * results for one period and one challenge.
 *
 * @description
 * The web's sections in the web's order, in the app's parts:
 * - the period as filter chips (the web's select), then the challenge as a
 *   select row listing only the challenges played in the period, then the
 *   key a keyed challenge is split by (coordinate quiz's orientation, legal
 *   moves' piece) with the setup screens' own pickers;
 * - best and average score, each with its change from the period before;
 * - the score trend, this period over the one before (tap the previous
 *   period's legend entry to open it, as on the web);
 * - the five newest runs, with a row into every result (`records-results`);
 * - Take the Challenge, pinned in a `BottomBar` under the scrolling
 *   dashboard as the setup screens pin their start buttons, so it is in
 *   reach however far the history is scrolled. It opens the challenge's
 *   setup on top, so the back button returns here (or goes back to that
 *   setup when it is the screen underneath).
 *
 * A `menu` param opens on that challenge (a result screen's link names the
 * one just played), as the web's `?menu=`; a `period` param (one of
 * `DASHBOARD_PERIODS`) opens on that period instead of This Week, for
 * mypage's activity rows, whose Exp may be from last week.
 *
 * Pull to refresh reads everything again; it is also read again whenever
 * the screen comes back into view. The web's help tour is not ported: each
 * section is labelled, and the web's tour only says what the labels do.
 * Nor is the web's grid of related practices, which carries an ad slot.
 */
export default function RecordsScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const locale = i18n.language;
  const params = useLocalSearchParams<{ menu?: string; period?: string }>();
  const initialMenu =
    CHALLENGE_MENU_TYPES.find((m) => m === params.menu) ?? null;
  const initialPeriod =
    DASHBOARD_PERIODS.find((p) => p === params.period) ?? "thisWeek";
  const dashboard = useRecordsDashboard(locale, initialMenu, initialPeriod);
  const [refreshing, setRefreshing] = useState(false);

  const {
    period,
    selectedMenu,
    availableMenuTypes,
    keyFilter,
    failed,
    loading,
  } = dashboard;

  // records.periods.{thisWeek,lastWeek,thisMonth,lastMonth,twoWeeksAgo,twoMonthsAgo}
  const periodLabel = t(`records.periods.${period}`);
  const previousLabel = t(`records.periods.${getPreviousPeriodLabel(period)}`);
  const navigablePrevious = getNavigablePreviousPeriod(period);

  const openChallenge = () => {
    const module = selectedMenu ? practiceModuleOf(selectedMenu) : undefined;
    if (!module) return;
    const route = `practice/${practiceModuleRoute(module)}`;
    // The key the dashboard shows (orientation, piece) is the one the player
    // means to take on, so the setup opens on it, as the web's link does.
    const params = challengeKeyParams(selectedMenu, keyFilter);
    const below = routeBelow(navigation.getState());
    // Opened from that challenge's setup (its result's "View My Records"),
    // the setup is right below: go back to it rather than stacking a copy,
    // handing it the key through its own params first.
    if (below?.name === `${route}/index`) {
      if (below.key && Object.keys(params).length > 0) {
        navigation.dispatch({
          type: "SET_PARAMS",
          payload: { params },
          source: below.key,
        });
      }
      router.back();
    } else {
      router.push({ pathname: `/${route}`, params });
    }
  };

  const body = () => {
    if (availableMenuTypes === null) {
      return failed ? (
        <ListSection>
          <ListRow title={t("records.loadFailed")} />
        </ListSection>
      ) : (
        <RecordsSkeleton />
      );
    }
    if (availableMenuTypes.length === 0) {
      return (
        <View style={styles.empty}>
          <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
            {t("records.noData")}
          </Text>
          <Button
            title={t("records.goToPractice")}
            size="lg"
            fullWidth
            onPress={() => router.dismissTo("/practice")}
            testID="records-go-to-practice"
          />
        </View>
      );
    }
    return (
      <>
        <ListSection>
          <SelectRow
            label={t("records.menu")}
            options={availableMenuTypes}
            value={selectedMenu}
            onChange={dashboard.selectMenu}
            formatOption={(menu) => menuNameOf(menu, t)}
            // Each challenge's own icon, on the row and in the sheet, so the
            // challenge the numbers below belong to is told by a picture as
            // well as by its name. A pale primary tile with a primary glyph,
            // as the web's My Records draws it, not a solid primary one: a
            // solid tile reads as a filled primary button, and this row is a
            // picker, not the screen's main action.
            renderLeading={(menu) =>
              isPracticeIconName(menu) ? (
                <ListIcon tint={withAlpha(colors.primary, 0.1)}>
                  <PracticeIcon name={menu} size={20} color={colors.primary} />
                </ListIcon>
              ) : undefined
            }
            optionTestID="records-menu"
            testID="records-menu"
          />
        </ListSection>

        {selectedMenu && ORIENTATION_FILTER_MENUS.has(selectedMenu) ? (
          <ListSection>
            <View style={styles.panelBody}>
              <BoardOrientationSelector
                label={t("records.filters.boardOrientation")}
                value={(keyFilter ?? "white") as BoardOrientation}
                onChange={dashboard.setKey}
                // records.keys.{white,black,random}
                formatOption={(o) => t(`records.keys.${o}`)}
              />
            </View>
          </ListSection>
        ) : null}
        {selectedMenu && PIECE_FILTER_MENUS.has(selectedMenu) ? (
          <ListSection>
            <View style={styles.panelBody}>
              <PieceSelector
                label={t("records.filters.piece")}
                options={LEGAL_MOVES_PIECE_SELECTIONS}
                value={keyFilter ?? "random"}
                onChange={dashboard.setKey}
                pieceOf={(piece) => PIECE_OF[piece] ?? null}
                // records.keys.{king,queen,rook,bishop,knight,random}
                formatOption={(piece) => t(`records.keys.${piece}`)}
              />
            </View>
          </ListSection>
        ) : null}

        {failed ? (
          <Text style={[styles.note, { color: colors.destructive }]}>
            {t("records.loadFailed")}
          </Text>
        ) : null}

        <View style={loading && styles.stale}>
          <RecordStats
            bestLabel={t("records.bestScore")}
            averageLabel={t("records.avgScore")}
            best={{
              value: dashboard.stats.bestScore,
              change: dashboard.bestScoreChange,
            }}
            average={{
              value: dashboard.stats.avgCompletionScore,
              change: dashboard.avgScoreChange,
            }}
            // records.comparison.{vsLastWeek,vs2WeeksAgo,vsLastMonth,vs2MonthsAgo}
            comparisonLabel={t(
              `records.comparison.${getComparisonLabelKey(period)}`,
            )}
          />
        </View>

        <ListSection
          title={t("records.scoreTrend")}
          style={loading && styles.stale}
        >
          <View style={styles.panelBody}>
            <ScoreChart
              data={dashboard.chartData}
              emptyMessage={t("records.noData")}
              currentLabel={periodLabel}
              previousLabel={previousLabel}
              accessibilityLabel={t("records.chartLabel", {
                current: periodLabel,
                previous: previousLabel,
              })}
              onPreviousLabelPress={
                navigablePrevious
                  ? () => dashboard.setPeriod(navigablePrevious)
                  : undefined
              }
            />
          </View>
        </ListSection>

        <ListSection
          title={t("records.sessionHistory")}
          style={loading && styles.stale}
        >
          {dashboard.history.length === 0 ? (
            <ListRow title={t("records.noData")} />
          ) : (
            [
              <RecordColumnsHeader key="header" />,
              ...dashboard.history.map((record) => (
                <RecordRow key={record.id} record={record} locale={locale} />
              )),
            ]
          )}
          {dashboard.hasMoreResults ? (
            <ListRow
              title={t("records.viewAllResults")}
              onPress={() =>
                router.push({
                  pathname: "/records-results",
                  params: {
                    menu: selectedMenu ?? "",
                    key: keyFilter ?? "",
                  },
                })
              }
              testID="records-view-all"
            />
          ) : null}
        </ListSection>
      </>
    );
  };

  // Only once there is a challenge to open: not while loading, after a
  // failed read, or when nothing was played (the empty state's own button
  // leads to the practice tab instead).
  const canTakeChallenge =
    (availableMenuTypes?.length ?? 0) > 0 &&
    selectedMenu !== null &&
    practiceModuleOf(selectedMenu) !== undefined;

  // The bar pads the home indicator itself, so the screen leaves "bottom"
  // out of its edges and the scroll view adds no inset of its own.
  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await dashboard.refresh();
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.chips}>
          <FilterChips
            options={DASHBOARD_PERIODS.map((p) => ({
              value: p,
              label: t(`records.periods.${p}`),
            }))}
            selected={period}
            onSelect={(value) => {
              const next = DASHBOARD_PERIODS.find((p) => p === value);
              if (next) dashboard.setPeriod(next);
            }}
            accessibilityLabel={t("records.period")}
            testID="records-period"
          />
        </View>
        {body()}
      </ScrollView>
      {canTakeChallenge ? (
        <BottomBar>
          <Button
            title={t("records.takeChallenge")}
            icon="play"
            size="lg"
            fullWidth
            onPress={openChallenge}
            testID="records-take-challenge"
          />
        </BottomBar>
      ) : null}
    </Screen>
  );
}

/**
 * The dashboard's placeholder while the challenges played are read: the
 * challenge row, the two score panels, the trend chart's panel and a few
 * history rows, each where the dashboard draws it.
 */
function RecordsSkeleton() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  return (
    <>
      <SkeletonListSection rows={1} />
      <View style={styles.skeletonStats}>
        {[0, 1].map((i) => (
          <View
            key={i}
            style={[
              styles.skeletonStat,
              { backgroundColor: colors.card, borderColor: colors.panelBorder },
            ]}
          >
            <SkeletonText width="50%" lineHeight={16} />
            <SkeletonText width="35%" lineHeight={30} />
          </View>
        ))}
      </View>
      <ListSection title={t("records.scoreTrend")}>
        <View style={styles.panelBody}>
          <SkeletonBlock height={SCORE_CHART_HEIGHT} />
        </View>
      </ListSection>
      <SkeletonListSection
        title={t("records.sessionHistory")}
        rows={3}
        subtitle
      />
    </>
  );
}

const styles = StyleSheet.create({
  // RecordStats' row and panels.
  skeletonStats: {
    flexDirection: "row",
    gap: spacing.md,
  },
  skeletonStat: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.md,
    gap: 2,
  },
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  chips: {
    marginHorizontal: -spacing.md,
  },
  panelBody: {
    padding: spacing.md,
  },
  /** The previous answer, while the next period or challenge loads. */
  stale: {
    opacity: 0.5,
  },
  note: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  empty: {
    gap: spacing.lg,
    paddingVertical: spacing.xl,
    alignItems: "center",
  },
  emptyText: {
    fontSize: fontSize.md,
  },
});
