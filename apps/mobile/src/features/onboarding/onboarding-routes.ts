/**
 * Where each answer of the onboarding chat leads, as plain data: the tab put
 * underneath, the screen opened over it, and whether the account offer is
 * armed. `app/onboarding.tsx` only carries these out with the router, so the
 * mapping is tested here without one.
 */
import type { Href } from "expo-router";
import { GETTING_STARTED_ENDGAME_FEN } from "@blindfold-chess/features/chess-core/fen";

import type { OnboardingDestination } from "./data/script";

/**
 * The AI's weakest setting: the first game is for getting used to playing
 * without the board, not for losing.
 */
export const FIRST_GAME_SKILL_LEVEL = "1";

/** The tabs a finished onboarding can land on. */
export type OnboardingTab = "/" | "/play" | "/practice" | "/learn";

/**
 * The tab the chat leaves underneath whatever it opens.
 *
 * - **An AI game** goes over the play tab: its × lands where the game is
 *   listed, marked in progress, and the play tab draws the "Game saved"
 *   snackbar with Resume that every other closed game gets. Over home,
 *   which draws no snackbar, the closed game would be out of sight and its
 *   notice would wait out the claim window, so a tap on the play tab
 *   straight after would show "Game saved" there, seemingly about nothing
 *   just done.
 * - **Training** returns to practice, where another drill can be chosen.
 *   Skipping stays on home.
 * - **The practice list** is the practice tab itself, opened with nothing
 *   over it: the player said they would pick for themselves.
 * - **The guide** is the learn tab itself, opened with nothing over it, as
 *   the practice list is. The unranked guide used to be pushed over it, on
 *   the grounds that the player had already said "read the guide" and
 *   should not choose twice. But that dropped them on a page of a guide
 *   with no word on where they were, and its back button led to a tab they
 *   had never seen. Landing on the contents, with the mentor pointing at
 *   the first guide (`OnboardingWelcome`), shows where the guides live
 *   first; the first guide is the top row.
 */
export function tabUnderFirstSession(
  destination: OnboardingDestination | null,
): OnboardingTab {
  switch (destination?.kind) {
    case "ai-game":
      return "/play";
    case "practice-list":
      return "/practice";
    case "guide":
      return "/learn";
    case "training":
      return "/practice";
    case undefined:
      return "/";
  }
}

/**
 * The value of the `onboarding` param a tab is opened with when it is the
 * destination itself, read by `useOnboardingWelcome` to show the mentor's
 * word about the tab.
 */
export const ONBOARDING_WELCOME_PARAM = "welcome";

/**
 * The href of `tabUnderFirstSession`, carrying the welcome param for the
 * two destinations that open nothing over their tab (the practice list,
 * the learn tab): with no session to explain itself, the tab says what it
 * is. A tab that goes under a session gets no welcome, and neither does
 * home after a skip.
 */
export function tabHrefFor(destination: OnboardingDestination | null): Href {
  const tab = tabUnderFirstSession(destination);
  return destination?.kind === "practice-list" || destination?.kind === "guide"
    ? { pathname: tab, params: { onboarding: ONBOARDING_WELCOME_PARAM } }
    : tab;
}

/**
 * The screen opened over `tabUnderFirstSession`, or `null` when the tab is
 * the destination itself (the practice list, the learn tab, or a skip).
 *
 * The AI game's "full device" fallback (its setup instead of a session) is
 * decided at the call site, since it needs the saved games.
 */
export function sessionRouteFor(
  destination: OnboardingDestination | null,
): Href | null {
  switch (destination?.kind) {
    case "ai-game":
      // White against the weakest AI from either start. The endgame start
      // is the getting-started page's K+Q vs K: three pieces can be
      // followed without looking, so the first game can end in a mate the
      // player finds. The session already takes `startingFen` (a guide's
      // link card plays from one), so no setup screen is involved; the
      // standard start passes none.
      return {
        pathname: "/play/ai-game/session",
        params:
          destination.start === "endgame"
            ? {
                playerColor: "white",
                skillLevel: FIRST_GAME_SKILL_LEVEL,
                startingFen: GETTING_STARTED_ENDGAME_FEN,
              }
            : { playerColor: "white", skillLevel: FIRST_GAME_SKILL_LEVEL },
      };
    case "training":
      // Training, not the timed challenge: no clock and no mistake limit,
      // which is too much for a first run. Each opens on the setting its
      // setup would start from for a newcomer: the board from White's side,
      // routes for the knight.
      switch (destination.practice) {
        case "coordinate-quiz":
          return {
            pathname: "/practice/coordinate-quiz/training",
            params: { orientation: "white" },
          };
        case "square-colors":
          return "/practice/square-colors/training";
        case "route-planner":
          return {
            pathname: "/practice/route-planner/training",
            params: { piece: "knight" },
          };
      }
      break;
    case "guide":
    case "practice-list":
    case undefined:
      return null;
  }
  return null;
}

/**
 * Whether finishing with `destination` arms the one-time account offer.
 *
 * Only the destinations that open a session do. The offer is shown when the
 * first session closes back onto practice or the play tab (`useSignUpOffer`);
 * a destination with no session never triggers it, so the flag would stay
 * set and the offer would pop up out of nowhere on some later visit to
 * home. A skip arms nothing either.
 */
export function armsSignUpOffer(
  destination: OnboardingDestination | null,
): boolean {
  return destination?.kind === "ai-game" || destination?.kind === "training";
}
