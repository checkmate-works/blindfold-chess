import { useTranslation } from "react-i18next";

import { type RankPeriod } from "../records/records-api";
import { fetchExpLeaderboardPage } from "./exp-leaderboard-api";
import { ExpLeaderboardRow } from "./ExpLeaderboardRow";
import { RankedList } from "./RankedList";
import { useLeaderboardPages } from "./use-leaderboard-pages";

const fetchPage = (period: RankPeriod, page: number) =>
  fetchExpLeaderboardPage({ period, page });

/**
 * Exp Leaderboard (Exp ランキング): the members who earned the most Exp in
 * the chosen period, with their rank, name, level and Exp, where tapping
 * another member opens their profile. Opened from the first row of the
 * leaderboards list (`app/ranks.tsx`); pushed on the root stack. The web's
 * `/leaderboard/exp/[period]` lists the same 50 members.
 *
 * @description
 * The same list as a challenge board's (`RankedList`), for the reasons the
 * TSDoc of `LeaderboardScreen` gives: open only to a member with a username
 * who is not suspended (others see the account offer, or the load failure);
 * Report and Block on the profile each other member's row opens, a block made
 * there showing here when the screen regains the focus and reads the ranking
 * again, with no snackbar here to say so; the viewer's own place first under
 * "Your rank"; "Show more" while `page * pageSize < totalCount`; an answer
 * for a period no longer asked for dropped (`useLeaderboardPages`); and the note on
 * names with the contact page under the list.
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
  const { t } = useTranslation();
  const pages = useLeaderboardPages(fetchPage, initialPeriod);

  return (
    <RankedList
      title={t("expLeaderboard.title")}
      pages={pages}
      Row={ExpLeaderboardRow}
      emptyText={t("expLeaderboard.empty")}
      listNote={t("expLeaderboard.listNote")}
      testIDPrefix="exp-leaderboard"
    />
  );
}
