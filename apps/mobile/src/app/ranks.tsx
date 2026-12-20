import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  FilterChips,
  LIST_ICON_SIZE,
  ListIcon,
  ListRow,
  ListSection,
  PracticeListIcon,
  Screen,
  SkeletonListRow,
} from "../components";
import { boardTitle } from "../features/leaderboard/leaderboard-route";
import {
  RANK_PERIODS,
  fetchOwnRanks,
  type OwnRanks,
  type RankPeriod,
} from "../features/records/records-api";
import { spacing } from "../theme";

/** The practice chip that lists every board. */
const ALL = "all";

/**
 * Leaderboards (ランキング): every challenge leaderboard with the user's own
 * rank on it in the chosen period, a row of mypage. Each row opens that
 * board in the app (`app/leaderboard/[module]/[key].tsx`), for the same
 * period.
 *
 * @description
 * Every board is listed, a dash standing in for the rank on one the user
 * has no place on, so a member without a recorded run (and an App Store
 * reviewer's account) can still open the boards. The list of boards is the
 * server's (`boards` of `GET /leaderboard/ranks`, in display order), so the
 * app keeps no copy of the key table. From a server that does not send it
 * yet, only the boards the user is ranked on are listed, as before.
 *
 * Above the list, chips choose the period and narrow the list to one
 * practice's boards, as the web's leaderboard list does. The practice chips
 * are drawn once the boards are in, from the practices they name.
 *
 * Between the period chips and the practice chips, a section of one row
 * opens the Exp ranking (`app/leaderboard/exp.tsx`) for the same period,
 * with the user's place in it. It sits above the practice chips because it
 * belongs to no practice, and the web's list has the same row in the same
 * place.
 */
export default function RanksScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [period, setPeriod] = useState<RankPeriod>("all-time");
  /** The practice whose boards are listed, or `ALL` for every board. */
  const [practice, setPractice] = useState<string>(ALL);
  const [ranks, setRanks] = useState<OwnRanks | null>(null);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  /**
   * Loads the ranks of `p`. `isCurrent` is asked once the response is in;
   * when it says no, the response is dropped so it cannot overwrite the
   * ranks of a period chosen after the request went out.
   */
  const load = useCallback(
    async (p: RankPeriod, isCurrent: () => boolean = () => true) => {
      const result = await fetchOwnRanks(p);
      if (!isCurrent()) return;
      if ("error" in result) {
        setFailed(true);
        setRanks(null);
      } else {
        setFailed(false);
        setRanks(result);
      }
    },
    [],
  );

  // Switching the period re-runs this effect while the previous period's
  // request may still be in flight; a slow "all-time" answer arriving after
  // "weekly" would otherwise show all-time ranks under the weekly label. The
  // cleanup marks that earlier request stale (also on blur).
  useFocusEffect(
    useCallback(() => {
      let active = true;
      void load(period, () => active);
      return () => {
        active = false;
      };
    }, [load, period]),
  );

  /** The rows: every board when the server lists them, else the ranked ones. */
  const rows = ranks
    ? (ranks.boards ?? ranks.ranks).map(({ module, key }) => ({
        module,
        key,
        rank: ranks.ranks.find((r) => r.module === module && r.key === key)
          ?.rank,
      }))
    : null;

  /** Every practice with a board, in the boards' order, for the chips. */
  const practices = rows ? [...new Set(rows.map((row) => row.module))] : [];
  // A practice no longer among the boards (a period read from an older
  // server lists only the ranked ones) falls back to every board.
  const selected = practices.includes(practice) ? practice : ALL;
  const shownRows =
    rows && selected !== ALL
      ? rows.filter((row) => row.module === selected)
      : rows;

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load(period);
              setRefreshing(false);
            }}
          />
        }
      >
        <View style={styles.chips}>
          <FilterChips
            options={RANK_PERIODS.map((p) => ({
              value: p,
              // ownRanks.periods.{all-time,weekly,monthly}
              label: t(`ownRanks.periods.${p}`),
            }))}
            selected={period}
            onSelect={(value) => {
              const next = RANK_PERIODS.find((p) => p === value);
              if (next) setPeriod(next);
            }}
            accessibilityLabel={t("ownRanks.period")}
            testID="ranks-period"
          />
        </View>
        <ListSection>
          {/* The row opens the ranking even when the ranks failed to load,
              since the ranking reads its own page; only the place is then
              unknown. */}
          {ranks === null && !failed ? (
            <SkeletonListRow index={0} leadingSize={LIST_ICON_SIZE} />
          ) : (
            <ListRow
              title={t("expLeaderboard.title")}
              leading={<ListIcon ionicon="sparkles" tone="purple" />}
              value={
                ranks?.expRank == null
                  ? t("leaderboard.noRank")
                  : t("ownRanks.rank", { rank: ranks.expRank })
              }
              onPress={() =>
                router.push({
                  pathname: "/leaderboard/exp",
                  params: { period },
                })
              }
              testID="ranks-exp"
            />
          )}
        </ListSection>
        {practices.length > 1 && (
          <View style={styles.chips}>
            <FilterChips
              options={[
                { value: ALL, label: t("practice.filter.all") },
                ...practices.map((module) => ({
                  value: module,
                  // A single-board key names the practice alone.
                  label: boardTitle(t, module, "default"),
                })),
              ]}
              selected={selected}
              onSelect={setPractice}
              accessibilityLabel={t("leaderboard.filterLabel")}
              testID="ranks-practice"
            />
          </View>
        )}
        <ListSection footer={t("leaderboard.listNote")}>
          {failed ? (
            <ListRow title={t("records.loadFailed")} />
          ) : shownRows === null ? (
            [0, 1, 2].map((i) => (
              <SkeletonListRow key={i} index={i} leadingSize={LIST_ICON_SIZE} />
            ))
          ) : shownRows.length === 0 ? (
            <ListRow title={t("ownRanks.empty")} />
          ) : (
            shownRows.map(({ module, key, rank }) => (
              <ListRow
                key={`${module}/${key}`}
                title={boardTitle(t, module, key)}
                leading={<PracticeListIcon module={module} />}
                value={
                  rank === undefined
                    ? t("leaderboard.noRank")
                    : t("ownRanks.rank", { rank })
                }
                onPress={() =>
                  router.push({
                    pathname: "/leaderboard/[module]/[key]",
                    params: { module, key, period },
                  })
                }
                testID={`ranks-board-${module}-${key}`}
              />
            ))
          )}
        </ListSection>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  /** The chip row runs to the screen's edges, past the content's padding. */
  chips: {
    marginHorizontal: -spacing.md,
  },
});
