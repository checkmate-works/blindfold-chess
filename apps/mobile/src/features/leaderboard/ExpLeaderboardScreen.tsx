import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Stack, useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { Button, FilterChips, ListRow, ListSection } from "../../components";
import { openWebPage } from "../../lib/web-pages";
import { spacing } from "../../theme";
import { RecordCtaCard } from "../account/RecordCtaCard";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../moderation";
import { RANK_PERIODS, type RankPeriod } from "../records/records-api";
import {
  fetchExpLeaderboardPage,
  type ExpLeaderboardEntry,
  type ExpLeaderboardPage,
} from "./exp-leaderboard-api";
import { ExpLeaderboardRow } from "./ExpLeaderboardRow";
import { hasNextPage } from "./leaderboard-api";
import {
  appendPage,
  keyedRows,
  withoutPlayer,
  type LeaderboardListRow,
} from "./leaderboard-list";
import { RankedPlayerRowSkeleton } from "./RankedPlayerRow";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 8;

type Loaded = {
  status: "loaded";
  rows: LeaderboardListRow<ExpLeaderboardEntry>[];
  /** The last page read, whose counts say whether there is another. */
  last: ExpLeaderboardPage;
  /** The viewer's own row, from the page or sent apart, for "Your rank". */
  viewerEntry: ExpLeaderboardEntry | null;
  viewerHidden: boolean;
  /** The "Show more" request: none, in flight, or failed. */
  more: "idle" | "loading" | "failed";
};

type ListState =
  | { status: "loading" }
  | { status: "failed" }
  /** Signed out, or signed in without a username: offer what is missing. */
  | { status: "signUp" }
  | Loaded;

/**
 * Exp Leaderboard (Exp ランキング): the members who earned the most Exp in
 * the chosen period, with their rank, name, level and Exp, and on each other
 * member's row a "⋯" button to report or block them. Opened from the first
 * row of the leaderboards list (`app/ranks.tsx`); pushed on the root stack.
 * The web's `/leaderboard/exp/[period]` lists the same 50 members.
 *
 * @description
 * Built as a challenge board's screen is (`LeaderboardScreen`), and for the
 * same reasons, which its TSDoc gives: open only to a member with a username
 * who is not suspended (others see the account offer, or the load failure);
 * Report and Block on each other member's row through `PlayerActionsSheet`,
 * a block taking the row off at once with Undo in `ModerationSnackbar`; the
 * viewer's own place first under "Your rank"; "Show more" while
 * `page * pageSize < totalCount`; an answer for a period no longer asked for
 * dropped (`generation`); and the note on names with the contact page under
 * the list.
 *
 * Each row shows the level under the name and the Exp at its end
 * (`ExpLeaderboardRow`). In a week or a month the Exp is what the member
 * earned in it, and the level still that of all their Exp.
 */
export function ExpLeaderboardScreen({
  initialPeriod,
}: {
  /** The period the screen opens on: the list's, as a board opens on it. */
  initialPeriod: RankPeriod;
}) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;
  const [period, setPeriod] = useState<RankPeriod>(initialPeriod);
  const [state, setState] = useState<ListState>({ status: "loading" });
  const [refreshing, setRefreshing] = useState(false);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  /**
   * Bumped by every read of page 1 and when the screen loses the focus: a
   * request whose value has moved on drops its answer.
   */
  const generation = useRef(0);

  const loadFirst = useCallback(async () => {
    generation.current += 1;
    const started = generation.current;
    const result = await fetchExpLeaderboardPage({ period, page: 1 });
    if (started !== generation.current) return;
    if ("error" in result) {
      setState(
        result.error === "signedOut" || result.error === "profileRequired"
          ? { status: "signUp" }
          : { status: "failed" },
      );
      return;
    }
    setState({
      status: "loaded",
      rows: keyedRows(result),
      last: result,
      viewerEntry:
        result.viewerEntry ??
        result.entries.find((entry) => entry.self) ??
        null,
      viewerHidden: result.viewerHidden,
      more: "idle",
    });
  }, [period]);

  useFocusEffect(
    useCallback(() => {
      void loadFirst();
      return () => {
        generation.current += 1;
      };
    }, [loadFirst]),
  );

  const changePeriod = (next: RankPeriod) => {
    if (next === period) return;
    setState({ status: "loading" });
    setPeriod(next);
  };

  const loadMore = async () => {
    if (state.status !== "loaded" || state.more === "loading") return;
    const started = generation.current;
    const page = state.last.page + 1;
    setState((current) =>
      current.status === "loaded" ? { ...current, more: "loading" } : current,
    );
    const result = await fetchExpLeaderboardPage({ period, page });
    if (started !== generation.current) return;
    setState((current) => {
      if (current.status !== "loaded") return current;
      return "error" in result
        ? { ...current, more: "failed" }
        : {
            ...current,
            rows: appendPage(current.rows, result),
            last: result,
            more: "idle",
          };
    });
  };

  const onBlocked = (userId: string) =>
    setState((current) =>
      current.status === "loaded"
        ? { ...current, rows: withoutPlayer(current.rows, userId) }
        : current,
    );

  const offersAccount =
    auth.status === "signedOut" ||
    (auth.status === "signedIn" && auth.account?.username === null);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title: t("expLeaderboard.title") }} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await loadFirst();
              setRefreshing(false);
            }}
          />
        }
      >
        {state.status === "signUp" && offersAccount ? (
          <RecordCtaCard placement="home" />
        ) : (
          <>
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
                  if (next) changePeriod(next);
                }}
                accessibilityLabel={t("leaderboard.period")}
                testID="exp-leaderboard-period"
              />
            </View>
            {state.status === "loaded" && state.viewerHidden ? (
              <ListSection title={t("leaderboard.yourRow")}>
                <ListRow title={t("leaderboard.hiddenNote")} />
              </ListSection>
            ) : state.status === "loaded" && state.viewerEntry ? (
              <ListSection title={t("leaderboard.yourRow")}>
                <ExpLeaderboardRow
                  entry={state.viewerEntry}
                  onActions={setActionsFor}
                  selfAvatarUrl={selfAvatarUrl}
                />
              </ListSection>
            ) : null}
            <ListSection footer={t("expLeaderboard.listNote")}>
              {listRows(state)}
            </ListSection>
            {state.status === "loaded" && hasNextPage(state.last) && (
              <Button
                title={t("leaderboard.loadMore")}
                variant="secondary"
                disabled={state.more === "loading"}
                onPress={() => void loadMore()}
                testID="exp-leaderboard-load-more"
              />
            )}
            <ListSection footer={t("leaderboard.note")}>
              <ListRow
                title={t("leaderboard.contact")}
                accessory="external"
                onPress={() => openWebPage("/contact", i18n.language)}
                testID="exp-leaderboard-contact"
              />
            </ListSection>
          </>
        )}
      </ScrollView>
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={onBlocked}
        onUnblocked={() => void loadFirst()}
      />
      <ModerationSnackbar />
    </View>
  );

  function listRows(current: ListState) {
    if (current.status === "loading") {
      return Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <RankedPlayerRowSkeleton key={i} index={i} />
      ));
    }
    if (current.status !== "loaded") {
      return <ListRow title={t("leaderboard.loadFailed")} />;
    }
    const rows = current.rows.map((row) => (
      <ExpLeaderboardRow
        key={row.key}
        entry={row.entry}
        onActions={setActionsFor}
        selfAvatarUrl={selfAvatarUrl}
      />
    ));
    if (rows.length === 0) {
      rows.push(<ListRow key="empty" title={t("expLeaderboard.empty")} />);
    }
    if (current.more === "failed") {
      rows.push(
        <ListRow key="more-failed" title={t("leaderboard.loadFailed")} />,
      );
    }
    return rows;
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  /** The chip row runs to the screen's edges, past the content's padding. */
  chips: {
    marginHorizontal: -spacing.md,
  },
});
