import { useCallback, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";

import { postScreenNotice } from "../../navigation/screen-notice";
import { deleteSavedGames, type SavedGame } from "./game-history";

const NONE: ReadonlySet<string> = new Set();

export type PickedGames = {
  /** The list is choosing games rather than opening them. */
  readonly picking: boolean;
  readonly start: () => void;
  readonly stop: () => void;
  readonly isPicked: (id: string) => boolean;
  readonly toggle: (id: string) => void;
  readonly count: number;
  readonly allPicked: boolean;
  /** Picks every game, or none when every one is picked already. */
  readonly toggleAll: () => void;
  readonly deletePicked: () => void;
};

/**
 * Choosing several saved games to delete together: whether the list is
 * choosing, which games are picked, and their deletion.
 *
 * @description
 * The deletion does not ask first: the app asks only before what Undo cannot
 * take back, and the notice that follows (`gamesDeleted`) brings every one of
 * them back, as it does for a single deletion. The web confirms its bulk
 * delete because there it is final, and gives it a page of its own
 * (`/games/bulk-delete`); for a list of at most ten games (`MAX_SAVED_GAMES`)
 * that would only be one more screen, so here it is a mode of the list.
 *
 * The mode ends with the deletion, with `stop`, and when the screen is left,
 * so nobody comes back to rows that no longer open. A deletion that failed
 * keeps it, with the choice still made, to try again.
 */
export function usePickedGames(
  games: readonly SavedGame[] | null,
): PickedGames {
  const [started, setStarted] = useState(false);
  const [ids, setIds] = useState(NONE);
  // A second press before the first deletion is written must not post a
  // second notice.
  const deleting = useRef(false);

  const start = useCallback(() => setStarted(true), []);
  const stop = useCallback(() => {
    setStarted(false);
    setIds(NONE);
  }, []);
  useFocusEffect(useCallback(() => stop, [stop]));

  // Read off the list as it is now, so a picked game that has gone from it
  // meanwhile is neither counted nor "restored" by Undo.
  const picked = (games ?? []).filter((game) => ids.has(game.id));
  const allPicked =
    games !== null && games.length > 0 && picked.length === games.length;

  return {
    picking: started && games !== null && games.length > 0,
    start,
    stop,
    isPicked: (id) => ids.has(id),
    toggle: (id) =>
      setIds((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    count: picked.length,
    allPicked,
    toggleAll: () =>
      setIds(allPicked ? NONE : new Set((games ?? []).map((game) => game.id))),
    deletePicked: () => {
      if (deleting.current || picked.length === 0) return;
      deleting.current = true;
      void deleteSavedGames(picked.map((game) => game.id))
        .then(
          () => {
            stop();
            postScreenNotice({ kind: "gamesDeleted", games: picked });
          },
          () => postScreenNotice({ kind: "gameDeleteFailed" }),
        )
        .finally(() => {
          deleting.current = false;
        });
    },
  };
}
