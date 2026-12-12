import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  LIST_ICON_SIZE,
  ListRow,
  ListSection,
  OptionsField,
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
 */
export default function RanksScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const [period, setPeriod] = useState<RankPeriod>("all-time");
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
        {/* ownRanks.periods.{all-time,weekly,monthly} */}
        <OptionsField
          label={t("ownRanks.period")}
          options={RANK_PERIODS}
          value={period}
          onChange={setPeriod}
          formatOption={(p) => t(`ownRanks.periods.${p}`)}
        />
        <ListSection footer={t("leaderboard.listNote")}>
          {failed ? (
            <ListRow title={t("records.loadFailed")} />
          ) : rows === null ? (
            [0, 1, 2].map((i) => (
              <SkeletonListRow key={i} index={i} leadingSize={LIST_ICON_SIZE} />
            ))
          ) : rows.length === 0 ? (
            <ListRow title={t("ownRanks.empty")} />
          ) : (
            rows.map(({ module, key, rank }) => (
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
});
