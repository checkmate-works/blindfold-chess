import type { ComponentType, ReactNode } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { viewerAvatarUrl } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { Button, ListRow, ListSection } from "../../components";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { openWebPage } from "../../lib/web-pages";
import { spacing } from "../../theme";
import { RecordCtaCard } from "../account/RecordCtaCard";
import { RankPeriodChips } from "../records/RankPeriodChips";
import { hasNextPage } from "./leaderboard-page";
import {
  RankedPlayerRowSkeleton,
  type RankedRowEntry,
} from "./RankedPlayerRow";
import type {
  LeaderboardListState,
  LeaderboardPages,
} from "./use-leaderboard-pages";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 8;

type Props<E extends RankedRowEntry> = {
  /** The screen's title. */
  title: string;
  /** The list, as `useLeaderboardPages` holds it. */
  pages: LeaderboardPages<E>;
  /** One row; `selfAvatarUrl` is for the viewer's own. */
  Row: ComponentType<{ entry: E; selfAvatarUrl?: string | null }>;
  /** Said in place of the rows of a board nobody is on. */
  emptyText: string;
  /** Said under the rows. */
  listNote?: string;
  /** Starts the `testID` of each control. */
  testIDPrefix: string;
  /** Under the scrolled list, at the foot of the screen. */
  footer?: ReactNode;
};

/**
 * The body of a leaderboard screen, a challenge board's or the Exp
 * ranking's: the period, the viewer's own place, the ranked members page by
 * page, and the note on their names with the contact page. `LeaderboardScreen`
 * says why each is there.
 */
export function RankedList<E extends RankedRowEntry>({
  title,
  pages,
  Row,
  emptyText,
  listNote,
  testIDPrefix,
  footer,
}: Props<E>) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const { period, changePeriod, state, loadFirst, loadMore, hasBoard } = pages;
  const pullToRefresh = usePullToRefresh(loadFirst);

  // The viewer's own row draws the account's avatar as this device holds it:
  // the server sends that row without a player (`RankedPlayerRow`).
  const selfAvatarUrl = viewerAvatarUrl(auth);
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
          hasBoard ? <RefreshControl {...pullToRefresh} /> : undefined
        }
      >
        {state.status === "signUp" && offersAccount ? (
          <RecordCtaCard placement="home" />
        ) : (
          <>
            {hasBoard && (
              <View style={styles.chips}>
                <RankPeriodChips
                  selected={period}
                  onSelect={changePeriod}
                  accessibilityLabel={t("leaderboard.period")}
                  testID={`${testIDPrefix}-period`}
                />
              </View>
            )}
            {state.status === "loaded" && state.viewerHidden ? (
              <ListSection title={t("leaderboard.yourRow")}>
                <ListRow title={t("leaderboard.hiddenNote")} />
              </ListSection>
            ) : state.status === "loaded" && state.viewerEntry ? (
              <ListSection title={t("leaderboard.yourRow")}>
                <Row entry={state.viewerEntry} selfAvatarUrl={selfAvatarUrl} />
              </ListSection>
            ) : null}
            <ListSection footer={listNote}>{listRows(state)}</ListSection>
            {state.status === "loaded" && hasNextPage(state.last) && (
              <Button
                title={t("leaderboard.loadMore")}
                variant="secondary"
                disabled={state.more === "loading"}
                onPress={() => void loadMore()}
                testID={`${testIDPrefix}-load-more`}
              />
            )}
            <ListSection footer={t("leaderboard.note")}>
              <ListRow
                title={t("leaderboard.contact")}
                accessory="external"
                onPress={() => openWebPage("/contact", i18n.language)}
                testID={`${testIDPrefix}-contact`}
              />
            </ListSection>
          </>
        )}
      </ScrollView>
      {footer}
    </View>
  );

  function listRows(current: LeaderboardListState<E>) {
    if (current.status === "loading") {
      return Array.from({ length: SKELETON_ROWS }, (_, i) => (
        <RankedPlayerRowSkeleton key={i} index={i} />
      ));
    }
    if (current.status !== "loaded") {
      return <ListRow title={t("leaderboard.loadFailed")} />;
    }
    const rows = current.rows.map((row) => (
      <Row key={row.key} entry={row.entry} selfAvatarUrl={selfAvatarUrl} />
    ));
    if (rows.length === 0) {
      rows.push(<ListRow key="empty" title={emptyText} />);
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
