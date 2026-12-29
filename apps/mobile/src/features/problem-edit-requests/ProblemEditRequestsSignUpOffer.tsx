import { useTranslation } from "react-i18next";

import { SharedGamesSignUpOffer } from "../shared-games/SharedGamesList";

/**
 * What stands in place of the suggestions' screens for a player without an
 * account with a username: they could neither report nor block the members
 * whose text is there, and the server would refuse what they send.
 */
export function ProblemEditRequestsSignUpOffer() {
  const { t } = useTranslation();
  return (
    <SharedGamesSignUpOffer
      messages={{
        signUp: t("problemEditRequests.signUp.signUpMessage"),
        username: t("problemEditRequests.signUp.usernameMessage"),
      }}
    />
  );
}
