import { useMemo } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Stack, useRouter } from "expo-router";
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
import { practiceModuleOf } from "../records/menu-name";
import { RANK_PERIODS, type RankPeriod } from "../records/records-api";
import { fetchLeaderboardPage, type LeaderboardEntry } from "./leaderboard-api";
import { hasNextPage } from "./leaderboard-page";
import { boardTitle, type LeaderboardRoute } from "./leaderboard-route";
import { LeaderboardRow, LeaderboardRowSkeleton } from "./LeaderboardRow";
import {
  useLeaderboardPages,
  type LeaderboardListState,
} from "./use-leaderboard-pages";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 8;

/**
 * Leaderboard (ランキング): one challenge leaderboard with every member's
 * rank, name and score, where tapping another member opens their profile.
 * Opened from Your Rankings and from a recorded run's result card; pushed on
 * the root stack, titled with the board's name.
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
 * Report and Block are on each member's profile, which their row opens
 * (`RankedPlayerRow` says why the row has no button for them). A block made
 * there shows here through the read on focus alone: the server sends no row
 * of a blocked member, so coming back reads a board without them, and after
 * an Undo one with them in their place. The screen has no snackbar to say
 * "Blocked": the profile stays open after a block and says so itself, and no
 * screen that closes on a block (as a published game's page does) returns
 * here.
 *
 * At the foot, "Try This Challenge" opens the practice's setup on this
 * board's setting (`challengeSetupParams`: the orientation or piece), as
 * the web's board page does, so a player can go for a place on it.
 *
 * Under the list, a note says that members chose the names themselves and
 * that a tap on one leads to where it can be reported or its member blocked,
 * since nothing on a row says so. How soon a report is reviewed is left to
 * the report's confirmation, where it answers something the player just did.
 * With the note is the contact page, opened in the browser: App Store
 * Guideline 1.2 asks for a published way to reach the developer, and it is
 * reachable from the very screen that shows other members, as it is from the
 * report's confirmation.
 *
 * Pages: "Show more" asks for the next page while `page * pageSize <
 * totalCount`, not while a page comes back full, as rows of blocked members
 * are left out of a page. A change of period reads page 1 again; an answer
 * for a period or a page no longer asked for is dropped (`useLeaderboardPages`). The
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
  const module = route?.module;
  const key = route?.key;
  const fetchPage = useMemo(
    () =>
      module && key
        ? (period: RankPeriod, page: number) =>
            fetchLeaderboardPage({ module, key, period, page })
        : null,
    [module, key],
  );
  const { period, changePeriod, state, loadFirst, loadMore } =
    useLeaderboardPages(fetchPage, route?.period ?? "all-time");
  const pullToRefresh = usePullToRefresh(loadFirst);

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
          route ? <RefreshControl {...pullToRefresh} /> : undefined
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
    </View>
  );

  function listRows(current: LeaderboardListState<LeaderboardEntry>) {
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
