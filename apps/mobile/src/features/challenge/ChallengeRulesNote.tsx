import { useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { ListIcon, ListRow, ListSection } from "../../components";
import { useTheme } from "../../theme";
import { ChallengeSignInRow } from "./ChallengeSignInRow";
import { LeaderboardVisibilitySheet } from "./LeaderboardVisibilitySheet";

/**
 * Whether a challenge on this setup screen will be recorded (part of the
 * web's `StandardChallengeRules`), as a grouped row. The rules themselves —
 * the time limit and mistake limit shared by every challenge — sit in the
 * setup footer's hint, right above the Challenge button, so they are not
 * repeated here.
 *
 * Signed out, the row is the way to sign in (`ChallengeSignInRow`). Signed
 * in, it states that the score will be recorded — and, when the player has
 * opted out of the leaderboards, that they will not appear there. With a
 * username (without one the player is on no leaderboard to hide from) and
 * not banned, a tap opens `LeaderboardVisibilitySheet` to change that.
 * A build without accounts (and the moment before the session is known)
 * shows nothing: there is no sign-in to offer.
 */
export function ChallengeRulesNote() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const [sheetOpen, setSheetOpen] = useState(false);

  if (auth.status === "unavailable" || auth.status === "loading") return null;
  if (auth.status !== "signedIn") return <ChallengeSignInRow />;

  const account = auth.account;
  const hidden = account?.hiddenFromLeaderboard ?? false;
  // An older server leaves the field out and has no endpoint to set it.
  const canChange =
    account !== undefined &&
    account.username !== null &&
    !account.banned &&
    account.hiddenFromLeaderboard !== undefined;

  return (
    <>
      <ListSection>
        <ListRow
          leading={<ListIcon ionicon="trophy" tint={colors.success} />}
          title={t(
            hidden ? "challenge.willRecordHidden" : "challenge.willRecord",
          )}
          onPress={canChange ? () => setSheetOpen(true) : undefined}
          testID="challenge-will-record"
        />
      </ListSection>
      {canChange ? (
        <LeaderboardVisibilitySheet
          visible={sheetOpen}
          hidden={hidden}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </>
  );
}
