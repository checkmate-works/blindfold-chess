import { useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  Card,
  SkeletonBlock,
  SkeletonListSection,
  SkeletonText,
} from "../../components";
import { useLiveRegion } from "../../lib/live-region";
import { useTheme, borderRadius, fontSize, spacing } from "../../theme";
import { refreshAccount, useAuth as useAuthState } from "../../auth/use-auth";
import { useArmSignUpOffer } from "../account/use-arm-sign-up-offer";
import { markGuestAttempt } from "../dojo/progress-store";
import { RankUpSheet } from "../dojo/RankUpSheet";
import { challengeRequirementMet } from "../dojo/requirement-met";
import { RequirementMetSheet } from "../dojo/RequirementMetSheet";
import { useDojoJourney } from "../dojo/use-dojo-journey";
import { finishChallenge, type ChallengeResultSummary } from "./challenge-api";
import { ChallengeSignInRow } from "./ChallengeSignInRow";
import { EXP_ROW_LINE, ExpGainCard } from "./ExpGainCard";
import { RecordCard } from "./RecordCard";
import { takeSignedOutRunKey } from "./useChallengeAttempt";

type Status = "saving" | "recorded" | "notRecorded" | "failed" | "interrupted";

/**
 * The result screen's line about the leaderboard: for a recorded run it
 * finishes the attempt on the server (once) and says whether the score was
 * recorded; for an unrecorded run by a signed-out player it invites them to
 * sign in, as the web's result page does, with the setup screen's sign-in
 * row (`ChallengeSignInRow`) so the invitation looks the same before and
 * after a run.
 *
 * A recorded run then shows what the web's result page shows of it, in the
 * web's order: the EXP card, then the player's record against it with the
 * way into My Records (`summary` of the finish). When the server could not
 * read those, the line saying the score was recorded stands in for them.
 * A rank the run granted is announced over the result by `RankUpSheet`;
 * a requirement it met for the first time without granting the rank, by
 * `RequirementMetSheet`.
 *
 * A run that ended because its answers stopped reaching the server
 * (`interrupted`, see `attempt-result-params.ts`) is not finished; the line
 * says the connection was lost and nothing was recorded.
 */
export function ChallengeRecordStatus({
  attemptId,
  interrupted = false,
}: {
  attemptId: string | undefined;
  interrupted?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const auth = useAuthState();
  const [status, setStatus] = useState<Status>(
    interrupted ? "interrupted" : "saving",
  );
  const [promoted, setPromoted] = useState<string[]>([]);
  const [summary, setSummary] = useState<ChallengeResultSummary | null>(null);
  const { highest } = useDojoJourney();
  const requirementMet = useMemo(
    () =>
      summary
        ? challengeRequirementMet({
            menuType: summary.menuType,
            leaderboardKey: summary.leaderboardKey,
            currentScore: summary.record.currentScore,
            previousBestScore: summary.record.previousBestScore,
            highest,
            granted: promoted,
          })
        : undefined,
    [summary, highest, promoted],
  );

  // A signed-out run that reached its result marks its challenge as
  // practised on this device. The dojo's "practice" stage asks, per
  // `challenge_score` requirement, whether the player has finished that
  // challenge at least once, counted per `(menuType, leaderboardKey)` — the
  // unit the server's best scores are kept in, so a signed-in player's
  // `challenge_best_scores` rows answer the same question without anything
  // new being stored. A signed-out run never reaches the server, so the
  // device keeps the mark instead.
  const signedOut =
    auth.status === "signedOut" || auth.status === "unavailable";
  useEffect(() => {
    if (attemptId || !signedOut) return;
    const key = takeSignedOutRunKey();
    if (key) void markGuestAttempt(key);
  }, [attemptId, signedOut]);

  // An unrecorded run of a signed-out player is the moment an account
  // would have changed something: leaving the result offers one
  // (`useArmSignUpOffer`). The sign-in row below says the same thing in
  // place, for a player who wants it now.
  useArmSignUpOffer("challenge", !attemptId);

  useEffect(() => {
    if (!attemptId || interrupted) return;
    let cancelled = false;
    void finishChallenge(attemptId).then((result) => {
      if (cancelled) return;
      setStatus(result.kind);
      if (result.kind === "recorded") {
        setPromoted(result.grantedRanks.map((rank) => rank.slug));
        setSummary(result.summary);
        // The EXP and any new rank show on the home tab's progress card.
        void refreshAccount();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [attemptId, interrupted]);

  // The status line, when one is drawn: not for a run with no attempt, not
  // while saving (the skeleton speaks then), and not where the recorded
  // run's cards stand in for it. A line there from the first frame (an
  // interrupted run) is news on a result screen that just opened, so it is
  // announced on mount too.
  const statusLineShown =
    !!attemptId && status !== "saving" && !(status === "recorded" && summary);
  const statusRegion = useLiveRegion(
    // challenge.record.{recorded,notRecorded,failed,interrupted}
    statusLineShown ? t(`challenge.record.${status}`) : null,
    { announceOnMount: true },
  );

  if (!attemptId) {
    if (auth.status !== "signedOut") return null;
    return (
      <View style={styles.signInRow}>
        <ChallengeSignInRow />
      </View>
    );
  }

  if (status === "saving") return <RecordedCardsSkeleton />;

  // challenge.record.{recorded,notRecorded,failed,interrupted}
  const color =
    status === "recorded" ? feedbackColors.success : feedbackColors.error;
  return (
    <>
      {status === "recorded" && summary ? (
        <View style={styles.cards}>
          {summary.exp && <ExpGainCard exp={summary.exp} />}
          <RecordCard
            record={summary.record}
            menuType={summary.menuType}
            leaderboardKey={summary.leaderboardKey}
            placements={summary.placements}
          />
        </View>
      ) : (
        <View
          style={[styles.box, styles.row, { backgroundColor: colors.card }]}
          {...statusRegion}
        >
          <Text style={[styles.text, { color }]}>
            {t(`challenge.record.${status}`)}
          </Text>
        </View>
      )}
      {/* A granted rank comes up over the result in a sheet of its own
          rather than as a box among the cards: the skeleton above could
          hold room for that box only by holding it on every run. The sheet
          sits outside the cards so it adds no gap to their column. */}
      <RankUpSheet granted={promoted} />
      <RequirementMetSheet met={requirementMet} />
    </>
  );
}

/**
 * `RecordCard`'s rows while nothing is known of the placements: this run,
 * the last run, the best before it, and the row into My Records.
 */
const RECORD_CARD_ROWS = 4;

/**
 * What a recorded run shows (`ExpGainCard`, then `RecordCard`) as
 * placeholders of the same shape, drawn while the finish request is out.
 * A one-line "saving" row here was replaced by both cards when the answer
 * came, which pushed everything under it (the problem details, the related
 * articles) down by the cards' height.
 *
 * Only the wrapper speaks, with the line the row used to show, since the
 * skeleton blocks are hidden from screen readers.
 */
function RecordedCardsSkeleton() {
  const { t } = useTranslation();
  const label = t("challenge.record.saving");
  // Mounted only while the finish request is out, so appearing is the news.
  const liveRegion = useLiveRegion(label, { announceOnMount: true });
  return (
    <View
      style={styles.cards}
      accessible
      accessibilityLabel={label}
      {...liveRegion}
      testID="challenge-record-saving"
    >
      <Card padding="md" style={styles.expSkeleton}>
        <SkeletonText width={36} lineHeight={EXP_CAPTION_ROW} />
        <View style={styles.expRow}>
          <SkeletonText width={44} lineHeight={EXP_ROW_LINE} />
          <SkeletonText width={72} lineHeight={EXP_ROW_LINE} />
        </View>
        <View style={styles.expBarRow}>
          <View style={styles.expTrack}>
            <SkeletonBlock height={8} radius={borderRadius.full} />
          </View>
          <SkeletonText width={32} lineHeight={EXP_PERCENT_LINE} />
        </View>
      </Card>
      <SkeletonListSection
        eyebrow={t("challenge.recordCard.title")}
        rows={RECORD_CARD_ROWS}
      />
    </View>
  );
}

/**
 * `ExpGainCard`'s line heights as React Native lays its text out: the
 * caption row, as tall as the "?" glyph beside the 12pt caption; the 15pt
 * level and earned Exp (`EXP_ROW_LINE`); the 12pt percentage.
 */
const EXP_CAPTION_ROW = 18;
const EXP_PERCENT_LINE = 15;

const styles = StyleSheet.create({
  box: {
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
    alignItems: "center",
    marginTop: spacing.md,
  },
  cards: {
    gap: spacing.md,
    marginTop: spacing.md,
  },
  // ExpGainCard's own card, row and bar-row styles.
  expSkeleton: {
    gap: 12,
  },
  expRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  expBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  expTrack: {
    flex: 1,
  },
  signInRow: {
    marginTop: spacing.md,
  },
  row: {
    flexDirection: "row",
    justifyContent: "center",
  },
  text: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
});
