import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { ListRow, ListSection } from "../../components";
import { BeltBadge } from "../dojo/BeltBadge";
import { parseHighestRank } from "../dojo/requirements";
import type { SavedGame } from "./game-history";
import { publishNudgeOf } from "./publish-nudge";

type Props = {
  /** The saved games, as the list beside it reads them; null until read. */
  games: readonly SavedGame[] | null;
};

/**
 * The play tab's suggestion to publish a win that would promote the
 * player (`publishNudgeOf`): one row, at the head of the player's own
 * games, naming the rank with its belt and opening that game's publish
 * form. The web shows the same suggestion as a banner over `/games`.
 *
 * @description
 * Drawn only when there is something to promise, and nothing at all
 * otherwise, so the tab can mount it unconditionally and a player with
 * nothing to publish never sees room kept for it. It is not held with a
 * skeleton while the games or the account load: it is absent for most
 * players, and a placeholder that then vanishes would move the list more
 * often than the row appearing does. Both answers are usually there on the
 * first frame anyway (the last read of the games, the stored account).
 *
 * Shown only to a member who can be promoted: signed in, with a username
 * and not banned, and only once the account has answered with its highest
 * rank. That is stricter than the dojo's `rankKnown`, which also turns true
 * when the account could not be read, when the rank is then unknown and a
 * promise could name a rank the player holds; a server too old to send the
 * rank leaves it unknown the same way. Signed out, nothing is shown, as on
 * the web: the finish sheet already names the rank a guest's win met and
 * offers sign-up, and a game published without an account grants nothing.
 *
 * The form is a root-stack screen, pushed from the tab as a saved game's
 * page pushes it.
 */
export function PublishNudge({ games }: Props) {
  const { t } = useTranslation();
  const router = useRouter();
  const { status, account } = useAuth();
  const member =
    status === "signedIn" &&
    account !== undefined &&
    account.username !== null &&
    !account.banned &&
    account.highestRank !== undefined
      ? { highest: parseHighestRank(account.highestRank) }
      : null;
  const nudge = games === null ? null : publishNudgeOf(games, member);
  if (nudge === null) return null;

  return (
    <ListSection>
      <ListRow
        leading={<BeltBadge slug={nudge.rank} />}
        // gameHistory.publishNudge.title.{1kyu,1dan}
        title={t(`gameHistory.publishNudge.title.${nudge.rank}`)}
        // gameHistory.publishNudge.body.{1kyu,1dan}
        subtitle={t(`gameHistory.publishNudge.body.${nudge.rank}`)}
        onPress={() =>
          router.push({
            pathname: "/play/games/publish",
            params: { gameId: nudge.gameId },
          })
        }
        testID="publish-nudge"
      />
    </ListSection>
  );
}
