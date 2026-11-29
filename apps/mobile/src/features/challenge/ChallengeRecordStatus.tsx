import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  Card,
  SkeletonBlock,
  SkeletonListSection,
  SkeletonText,
} from "../../components";
import { useTheme, borderRadius, fontSize, spacing } from "../../theme";
import { refreshAccount, useAuth as useAuthState } from "../../auth/use-auth";
import { rankLabel } from "../records/rank-label";
import { markGuestAttempt } from "../dojo/progress-store";
import { finishChallenge, type ChallengeResultSummary } from "./challenge-api";
import { ChallengeSignInRow } from "./ChallengeSignInRow";
import { ExpGainCard } from "./ExpGainCard";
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

  if (!attemptId) {
    if (auth.status !== "signedOut") return null;
    return (
      <View style={styles.signInRow}>
        <ChallengeSignInRow />
      </View>
    );
  }

  if (status === "recorded" && summary) {
    return (
      <View style={styles.cards}>
        {summary.exp && <ExpGainCard exp={summary.exp} />}
        {promoted.length > 0 && (
          <View
            style={[
              styles.box,
              styles.promotedBox,
              { backgroundColor: colors.card },
            ]}
            accessibilityLiveRegion="polite"
          >
            <PromotedLines slugs={promoted} />
          </View>
        )}
        <RecordCard
          record={summary.record}
          menuType={summary.menuType}
          leaderboardKey={summary.leaderboardKey}
          placements={summary.placements}
        />
      </View>
    );
  }

  if (status === "saving") return <RecordedCardsSkeleton />;

  // challenge.record.{recorded,notRecorded,failed,interrupted}
  const color =
    status === "recorded" ? feedbackColors.success : feedbackColors.error;
  return (
    <View
      style={[
        styles.box,
        promoted.length === 0 && styles.row,
        { backgroundColor: colors.card },
      ]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.text, { color }]}>
        {t(`challenge.record.${status}`)}
      </Text>
      <PromotedLines slugs={promoted} />
    </View>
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
  return (
    <View
      style={styles.cards}
      accessible
      accessibilityLabel={t("challenge.record.saving")}
      accessibilityLiveRegion="polite"
      testID="challenge-record-saving"
    >
      <Card padding="md" style={styles.expSkeleton}>
        <View style={styles.expRow}>
          <SkeletonText width={36} lineHeight={EXP_LABEL_LINE} />
          <SkeletonText width={88} lineHeight={EXP_EARNED_LINE} />
        </View>
        <View style={styles.expLevel}>
          <View style={styles.expRow}>
            <SkeletonText width={44} lineHeight={EXP_LEVEL_LINE} />
            <SkeletonText width={32} lineHeight={EXP_PERCENT_LINE} />
          </View>
          <SkeletonBlock height={8} radius={borderRadius.full} />
        </View>
      </Card>
      <SkeletonListSection
        title={t("challenge.recordCard.title")}
        rows={RECORD_CARD_ROWS}
      />
    </View>
  );
}

/**
 * `ExpGainCard`'s line heights as React Native lays its text out: the
 * 14pt label, the 18pt earned EXP, the 14pt level and the 12pt percentage.
 */
const EXP_LABEL_LINE = 17;
const EXP_EARNED_LINE = 22;
const EXP_LEVEL_LINE = 17;
const EXP_PERCENT_LINE = 15;

/** "Promoted to <rank>!" for each rank the run granted. */
function PromotedLines({ slugs }: { slugs: string[] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return slugs.map((slug) => (
    <Text key={slug} style={[styles.promoted, { color: colors.foreground }]}>
      {t("challenge.promoted", { rank: rankLabel(slug, t) })}
    </Text>
  ));
}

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
  // ExpGainCard's own card, row and level-block styles.
  expSkeleton: {
    gap: 12,
  },
  expRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  expLevel: {
    gap: 6,
  },
  promotedBox: {
    marginTop: 0,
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
  promoted: {
    fontSize: fontSize.md,
    fontWeight: "700",
    textAlign: "center",
  },
});
