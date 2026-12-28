import { useTranslation } from "react-i18next";
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import { SharedGamesSignUpOffer } from "../shared-games/SharedGamesList";
import { COMPOSE_KINDS } from "./compose-kinds";

/**
 * Compose Sign-Up Offer (問題作成の登録案内): what stands in place
 * of the screens that write a problem for a player who has no account with a
 * username (`mayHaveUsername`): signing up (or in) when signed out,
 * choosing a username when signed in without one. The published games' offer
 * with the words of the kind, as the chunks' is.
 *
 * It replaces the screens rather than waiting at the Publish button because
 * nothing in them works without the account: the server refuses to keep a
 * draft, and to publish one, for anyone without a username (403
 * `profileRequired`), so a player let in would write a problem that cannot
 * be saved. The other condition for publishing, agreeing to the terms, is
 * asked on the last screen instead: drafts are kept without it, so waiting
 * loses nothing.
 */
export function ComposeSignUpOffer({ kind }: { kind: PositionDraftKind }) {
  const { t } = useTranslation();
  const { words } = COMPOSE_KINDS[kind];
  // puzzleCompose.signUp.{signUpMessage,usernameMessage},
  // memoryCompose.signUp.{signUpMessage,usernameMessage}
  return (
    <SharedGamesSignUpOffer
      messages={{
        signUp: t(`${words}.signUp.signUpMessage`),
        username: t(`${words}.signUp.usernameMessage`),
      }}
    />
  );
}
