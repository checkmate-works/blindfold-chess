import { useCallback, useRef, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Stack, useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { challengeSetupParams } from "@blindfold-chess/features/challenge-records";

import { useAuth } from "../../auth/use-auth";
import {
  BottomBar,
  Button,
  FilterChips,
  ListRow,
  ListSection,
} from "../../components";
import { practiceModuleRoute } from "../../navigation/practice-modules";
import { openWebPage } from "../../lib/web-pages";
import { spacing } from "../../theme";
import { RecordCtaCard } from "../account/RecordCtaCard";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../moderation";
import { practiceModuleOf } from "../records/menu-name";
import { RANK_PERIODS, type RankPeriod } from "../records/records-api";
import {
  fetchLeaderboardPage,
  hasNextPage,
  type LeaderboardEntry,
  type LeaderboardPage,
} from "./leaderboard-api";
import {
  appendPage,
  keyedRows,
  withoutPlayer,
  type LeaderboardListRow,
} from "./leaderboard-list";
import { boardTitle, type LeaderboardRoute } from "./leaderboard-route";
import { LeaderboardRow, LeaderboardRowSkeleton } from "./LeaderboardRow";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 8;

type Loaded = {
  status: "loaded";
  rows: LeaderboardListRow[];
  /** The last page read, whose counts say whether there is another. */
  last: LeaderboardPage;
  /**
   * The viewer's own row, from page 1 or sent apart when it is on a later
   * page, and whether they are hidden.
   */
  viewerEntry: LeaderboardEntry | null;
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
 * Leaderboard (ランキング): one challenge leaderboard with every member's
 * rank, name and score, and on each other member's row a "⋯" button to
 * report or block them. Opened from Your Rankings and from a recorded
 * run's result card; pushed on the root stack, titled with the board's
 * name.
 *
 * @description
 * Open only to a member with a username who is not suspended: the server
 * answers anyone else with 401 or 403. Reporting and blocking need an
 * account, and a screen of other members' names that a viewer could see but
 * not report would put content in front of someone with no way to object to
 * it. The way in (mypage's ranks, a recorded run's result) is a member's
 * already. A signed-out player, or a member without a username, sees the
 * account offer (`RecordCtaCard`) in place of the board; a suspended one
 * sees the load failure, as mypage hides the way in from them.
 *
 * Reporting and blocking start from the row's "⋯" (`LeaderboardRow`), in
 * `PlayerActionsSheet`. A block runs at once with no question asked, since
 * its Undo can take it back: the member's row goes from the list at once,
 * and `ModerationSnackbar` (the last child of this view) says so with Undo.
 * An Undo that unblocks reloads from page 1, where the server puts the row
 * back in its place. Removing a block for good is on mypage's blocked
 * members screen.
 *
 * At the foot, "Try This Challenge" opens the practice's setup on this
 * board's setting (`challengeSetupParams`: the orientation or piece), as
 * the web's board page does, so a player can go for a place on it.
 *
 * Under the list, the note on names and reports, and the contact page,
 * opened in the browser: App Store Guideline 1.2 asks for a published way to
 * reach the developer, and it is reachable from the very screen that shows
 * other members, as it is from the report's confirmation.
 *
 * Pages: "Show more" asks for the next page while `page * pageSize <
 * totalCount`, not while a page comes back full, as rows of blocked members
 * are left out of a page. A change of period reads page 1 again; an answer
 * for a period or a page no longer asked for is dropped (`generation`). The
 * first page loads behind row-shaped skeletons; a further page only
 * disables the button, and if it fails the rows already drawn stay, with
 * the failure under them and the button to try again.
 */
export function LeaderboardScreen({
  route,
}: {
  /** The board, or `null` when the route named none the app knows. */
  route: LeaderboardRoute | null;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  // The viewer's own row draws the account's avatar as this device holds it:
  // the server sends that row without a player (`LeaderboardRow`).
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;
  const [period, setPeriod] = useState<RankPeriod>(route?.period ?? "all-time");
  const [state, setState] = useState<ListState>(
    route ? { status: "loading" } : { status: "failed" },
  );
  const [refreshing, setRefreshing] = useState(false);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  /**
   * Bumped by every read of page 1 and when the screen loses the focus. A request remembers the
   * value it started under and drops its answer when it has moved on: a
   * slow "all time" answer would otherwise land under "This week", and a
   * "Show more" answer for the old period would append to the new list.
   */
  const generation = useRef(0);

  const module = route?.module;
  const key = route?.key;

  const loadFirst = useCallback(async () => {
    if (!module || !key) return;
    generation.current += 1;
    const started = generation.current;
    const result = await fetchLeaderboardPage({ module, key, period, page: 1 });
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
      // The server sends the viewer's row apart only when it falls on
      // another page; on page 1 it is one of the entries. "Your rank"
      // shows it either way, as the web does.
      viewerEntry:
        result.viewerEntry ??
        result.entries.find((entry) => entry.self) ??
        null,
      viewerHidden: result.viewerHidden,
      more: "idle",
    });
  }, [module, key, period]);

  // Read on focus, not only on mount: a player who signs up or picks a
  // username from the account offer comes back to this screen, which then
  // has the board to show. Losing the focus drops any answer in flight.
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
    if (!module || !key) return;
    if (state.status !== "loaded" || state.more === "loading") return;
    const started = generation.current;
    const page = state.last.page + 1;
    setState((current) =>
      current.status === "loaded" ? { ...current, more: "loading" } : current,
    );
    const result = await fetchLeaderboardPage({ module, key, period, page });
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

  const title = route ? boardTitle(t, route.module, route.key) : "";
  // The practice whose challenge the board ranks, when the app has it.
  const practice = route ? practiceModuleOf(route.module) : undefined;
  const openChallenge = () => {
    if (!route || !practice) return;
    router.push({
      pathname: `/practice/${practiceModuleRoute(practice)}`,
      params: challengeSetupParams(route.module, route.key),
    });
  };
  // The offer only when the device agrees the account lacks something;
  // otherwise `RecordCtaCard` draws nothing, and the failure is said.
  const offersAccount =
    auth.status === "signedOut" ||
    (auth.status === "signedIn" && auth.account?.username === null);

  return (
    <View style={styles.root}>
      <Stack.Screen options={{ title }} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          route ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await loadFirst();
                setRefreshing(false);
              }}
            />
          ) : undefined
        }
      >
        {state.status === "signUp" && offersAccount ? (
          <RecordCtaCard placement="home" />
        ) : (
          <>
            {route && (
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
                  testID="leaderboard-period"
                />
              </View>
            )}
            {state.status === "loaded" && state.viewerHidden ? (
              <ListSection title={t("leaderboard.yourRow")}>
                <ListRow title={t("leaderboard.hiddenNote")} />
              </ListSection>
            ) : state.status === "loaded" && state.viewerEntry ? (
              <ListSection title={t("leaderboard.yourRow")}>
                <LeaderboardRow
                  entry={state.viewerEntry}
                  onActions={setActionsFor}
                  selfAvatarUrl={selfAvatarUrl}
                />
              </ListSection>
            ) : null}
            <ListSection>{listRows(state)}</ListSection>
            {state.status === "loaded" && hasNextPage(state.last) && (
              <Button
                title={t("leaderboard.loadMore")}
                variant="secondary"
                disabled={state.more === "loading"}
                onPress={() => void loadMore()}
                testID="leaderboard-load-more"
              />
            )}
            <ListSection footer={t("leaderboard.note")}>
              <ListRow
                title={t("leaderboard.contact")}
                accessory="external"
                onPress={() => openWebPage("/contact", i18n.language)}
                testID="leaderboard-contact"
              />
            </ListSection>
          </>
        )}
      </ScrollView>
      {practice && state.status !== "signUp" ? (
        // The bar pads the home indicator itself, as My Records' does.
        <BottomBar>
          <Button
            title={t("leaderboard.tryChallenge")}
            icon="play"
            size="lg"
            fullWidth
            onPress={openChallenge}
            testID="leaderboard-try-challenge"
          />
        </BottomBar>
      ) : null}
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
        <LeaderboardRowSkeleton key={i} index={i} />
      ));
    }
    if (current.status !== "loaded") {
      return <ListRow title={t("leaderboard.loadFailed")} />;
    }
    const rows = current.rows.map((row) => (
      <LeaderboardRow
        key={row.key}
        entry={row.entry}
        onActions={setActionsFor}
        selfAvatarUrl={selfAvatarUrl}
      />
    ));
    if (rows.length === 0) {
      rows.push(<ListRow key="empty" title={t("leaderboard.empty")} />);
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
