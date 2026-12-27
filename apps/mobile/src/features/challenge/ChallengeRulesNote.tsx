import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { ChallengeMenuType } from "@blindfold-chess/features/practice-registry";

import { useAuth } from "../../auth/use-auth";
import { ListIcon, ListRow, ListSection } from "../../components";
import { useTheme } from "../../theme";
import { ChallengeSignInRow } from "./ChallengeSignInRow";
import { ChallengeLeaderboardSheet } from "./ChallengeLeaderboardSheet";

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
 * not banned, a tap opens `ChallengeLeaderboardSheet`: the top of the board
 * this challenge is recorded on, and the setting to change that.
 * A build without accounts (and the moment before the session is known)
 * shows nothing: there is no sign-in to offer.
 */
export function ChallengeRulesNote({
  module,
  boardKey = "default",
}: {
  /** The challenge's registry menu (`legal_moves`, …). */
  readonly module: ChallengeMenuType;
  /**
   * The board a run with the settings on screen lands on: the challenge
   * definition's `leaderboardKey`, i.e. the orientation or piece. Left out
   * by a practice with a single board.
   */
  readonly boardKey?: string;
}) {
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
        <ChallengeLeaderboardSheet
          module={module}
          boardKey={boardKey}
          visible={sheetOpen}
          hidden={hidden}
          onClose={() => setSheetOpen(false)}
        />
      ) : null}
    </>
  );
}
