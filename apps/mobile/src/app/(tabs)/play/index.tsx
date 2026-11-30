import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  Button,
  ListRow,
  ListSection,
  SkeletonListRow,
  TabScrollView,
} from "../../../components";
import { GameRow } from "../../../features/game-history/GameRow";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { useSignUpOffer } from "../../../features/onboarding/hooks/useSignUpOffer";

/** Rows of recent games shown before "see all". */
const RECENT_COUNT = 5;

/**
 * The play tab: a new game against the engine and the games played on
 * this device (the web's `/games` list, which the web also keeps in the
 * browser). Recall is reached from the practice tab only.
 *
 * It is also where onboarding's first AI game closes onto, so the account
 * offer that ends onboarding opens here for that game (`useSignUpOffer`),
 * as it does on practice for a first training run. An unfinished game's "Game
 * saved" waits under the offer and shows once it is closed.
 */
export default function PlayTab() {
  const { t } = useTranslation();
  const router = useRouter();
  const { games, reload } = useSavedGames();
  useSignUpOffer({ showsNotices: true });

  // The snackbar is the scroll view's sibling, not its child: the scroll
  // view stays the screen's first view, which the native header and the
  // tab bar look for to inset it and to collapse on scroll.
  return (
    <>
      <TabScrollView>
        <ListSection title={t("gameHistory.title")}>
          {games === null ? (
            // The first read has not answered: neither the rows nor "no
            // games" yet, so the list does not flash the wrong one.
            <SkeletonListRow subtitle />
          ) : games.length > 0 ? (
            [
              ...games
                .slice(0, RECENT_COUNT)
                .map((game) => (
                  <GameRow key={game.id} game={game} onDeleted={reload} />
                )),
              ...(games.length > RECENT_COUNT
                ? [
                    <ListRow
                      key="all"
                      title={t("gameHistory.seeAll", { count: games.length })}
                      onPress={() => router.push("/play/games")}
                    />,
                  ]
                : []),
            ]
          ) : (
            <ListRow title={t("gameHistory.empty")} />
          )}
        </ListSection>

        {/* The tab's one action, on its own and under the list it adds
            to, as every other screen puts its main action after the
            content (a setup's or My Records' footer). The tab's name
            already says what it plays, so it needs no card with a title
            and a description. It waits for the first read of the games:
            under a one-row skeleton it would jump down when the rows
            arrive, and as the last thing on the screen it pushes nothing
            when it appears. The games are on the device, so the wait is
            a frame or two. */}
        {games !== null && (
          <Button
            title={t("aiGame.setup.startGame")}
            onPress={() => router.push("/play/ai-game")}
            size="lg"
            fullWidth
          />
        )}
      </TabScrollView>
      <ScreenNoticeSnackbar />
    </>
  );
}
