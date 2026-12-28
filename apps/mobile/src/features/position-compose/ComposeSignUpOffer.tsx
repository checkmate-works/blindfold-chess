import { useTranslation } from "react-i18next";

import { SharedGamesSignUpOffer } from "../shared-games/SharedGamesList";

/**
 * Puzzle Compose Sign-Up Offer (パズル作成の登録案内): what stands in place
 * of the screens that write a puzzle for a player who has no account with a
 * username (`mayHaveUsername`): signing up (or in) when signed out,
 * choosing a username when signed in without one. The published games' offer
 * with the puzzles' words, as the chunks' is.
 *
 * It replaces the screens rather than waiting at the Publish button because
 * nothing in them works without the account: the server refuses to keep a
 * draft, and to publish one, for anyone without a username (403
 * `profileRequired`), so a player let in would write a puzzle that cannot
 * be saved. The other condition for publishing, agreeing to the terms, is
 * asked on the last screen instead: drafts are kept without it, so waiting
 * loses nothing.
 */
export function ComposeSignUpOffer() {
  const { t } = useTranslation();
  return (
    <SharedGamesSignUpOffer
      messages={{
        signUp: t("puzzleCompose.signUp.signUpMessage"),
        username: t("puzzleCompose.signUp.usernameMessage"),
      }}
    />
  );
}
