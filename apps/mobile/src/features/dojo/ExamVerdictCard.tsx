import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type {
  ExamAnswer,
  ExamProblem,
} from "@blindfold-chess/features/dojo-journey";
import type {
  EarnedRankSlug,
  ExamProblemKind,
} from "@blindfold-chess/features/dojo-ranks";

import { Button } from "../../components";
import { refreshAccount, useAuth } from "../../auth/use-auth";
import { useLiveRegion } from "../../lib/live-region";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import {
  examRunMode,
  examVerdict,
  runExamProblem,
  type ExamRunOutcome,
} from "./exam-run";
import { RankUpSheet } from "./RankUpSheet";
import { examRequirementMet, type RequirementMet } from "./requirement-met";
import { RequirementMetSheet } from "./RequirementMetSheet";
import { useDojoJourney } from "./use-dojo-journey";

/**
 * The verdict on one exam problem, at the top of its session's result.
 *
 * @description
 * Grades the answer once the account state is known (`runExamProblem`):
 * recorded on the server when the run can be, on the device otherwise. While
 * the answer is on its way it says "Recording…"; a send that fails says so
 * and offers to send the same answer again, rather than falling back to a
 * device verdict that would look recorded. Once the server has answered, the
 * account and the dojo progress are re-read so a granted rank and the passed
 * problem show as soon as the result closes. A rank the pass granted is
 * announced over the result by `RankUpSheet`; a pass that met the problem
 * for the first time without granting the rank, by `RequirementMetSheet`.
 * The card keeps the verdict.
 *
 * `onPassedChange` tells the result screen whether the answer passed, so its
 * footer can lead back to the exam on a pass instead of offering the same
 * problem again: it is called with `true` once a verdict passes, and with
 * `false` while there is none or it failed.
 */
export function ExamVerdictCard({
  exam,
  kind,
  problem,
  answer,
  onPassedChange,
}: {
  readonly exam: EarnedRankSlug;
  readonly kind: ExamProblemKind;
  readonly problem: ExamProblem;
  readonly answer: ExamAnswer;
  readonly onPassedChange?: (passed: boolean) => void;
}) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const auth = useAuth();
  const { highest, refresh, journeyOf } = useDojoJourney();
  const [outcome, setOutcome] = useState<ExamRunOutcome | undefined>();
  const [requirementMet, setRequirementMet] = useState<
    RequirementMet | undefined
  >();
  // The journey as it stood when the answer came back, before the refresh
  // that follows it adds the pass: whether the problem was met already.
  const journeyOfRef = useRef(journeyOf);
  journeyOfRef.current = journeyOf;
  const [sendCount, setSendCount] = useState(0);

  const authResolved = auth.status !== "loading";
  const signedIn = auth.status === "signedIn";
  const accountLoaded = auth.account !== undefined;
  // Decided once per send: a rank arriving mid-flight must not resend.
  const [mode, setMode] = useState<"record" | "practice" | undefined>();
  useEffect(() => {
    if (mode !== undefined || !authResolved) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setMode(examRunMode({ exam, signedIn, accountLoaded, highest }));
  }, [mode, authResolved, exam, signedIn, accountLoaded, highest]);

  useEffect(() => {
    if (mode === undefined) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setOutcome(undefined);
    void runExamProblem({ exam, kind, problem, answer, mode }).then(
      (result) => {
        if (cancelled) return;
        setOutcome(result);
        if (result.kind === "graded") {
          const wasMet = journeyOfRef
            .current(exam)
            .steps.some(
              (step) =>
                step.kind === "requirement" &&
                step.requirement.type === "exam_problem" &&
                step.requirement.problem === kind &&
                step.done,
            );
          setRequirementMet(
            examRequirementMet({
              exam,
              kind,
              passed: result.passed,
              recorded: result.recorded,
              wasMet,
              granted: result.grantedRanks,
            }),
          );
          void refreshAccount();
          void refresh();
        }
      },
    );
    return () => {
      cancelled = true;
    };
    // `answer` and `problem` are fixed for the result screen's lifetime;
    // `sendCount` is the resend.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, sendCount]);

  const outcomePassed =
    outcome !== undefined && outcome.kind !== "sendFailed" && outcome.passed;
  useEffect(() => {
    onPassedChange?.(outcomePassed);
  }, [onPassedChange, outcomePassed]);

  // The card is mounted with the result screen, right after the answer, so
  // its first words ("Recording…") are news too; each state after that
  // replaces them.
  const cardRegion = useLiveRegion(
    outcome === undefined
      ? t("dojo.exam.recording")
      : outcome.kind === "sendFailed"
        ? t("dojo.exam.recordFailed")
        : // dojo.exam.<verdict>: dojo.exam.problemPassed, dojo.exam.problemFailed, dojo.exam.passedUnrecorded
          t(`dojo.exam.${examVerdict(outcome)}`),
    { announceOnMount: true },
  );

  if (outcome === undefined) {
    return (
      <View
        testID="exam-verdict"
        style={[styles.card, styles.row, { backgroundColor: colors.muted }]}
        {...cardRegion}
      >
        <ActivityIndicator color={colors.primary} />
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          {t("dojo.exam.recording")}
        </Text>
      </View>
    );
  }

  if (outcome.kind === "sendFailed") {
    return (
      <View
        testID="exam-verdict"
        style={[styles.card, { backgroundColor: colors.muted }]}
        {...cardRegion}
      >
        <Text style={[styles.body, { color: feedbackColors.error }]}>
          {t("dojo.exam.recordFailed")}
        </Text>
        <Button
          title={t("dojo.exam.resend")}
          icon="refresh"
          variant="secondary"
          onPress={() => setSendCount((n) => n + 1)}
          testID="exam-resend"
        />
      </View>
    );
  }

  const verdict = examVerdict(outcome);
  const passed = outcome.passed;
  const granted = outcome.kind === "graded" ? outcome.grantedRanks : [];
  return (
    <>
      <View
        testID="exam-verdict"
        style={[
          styles.card,
          { backgroundColor: passed ? colors.successSoft : colors.muted },
        ]}
        {...cardRegion}
      >
        <Ionicons
          name={passed ? "ribbon" : "refresh-circle-outline"}
          size={32}
          color={passed ? colors.successSoftForeground : colors.mutedForeground}
        />
        <Text
          accessibilityRole="header"
          style={[
            styles.title,
            {
              color: passed ? colors.successSoftForeground : colors.foreground,
            },
          ]}
        >
          {/* dojo.exam.problemPassed / .problemFailed / .passedUnrecorded */}
          {t(`dojo.exam.${verdict}`)}
        </Text>
      </View>
      <RankUpSheet granted={granted} />
      <RequirementMetSheet met={requirementMet} />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.lg,
  },
  row: {
    flexDirection: "row",
    justifyContent: "center",
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  body: {
    fontSize: fontSize.sm,
    lineHeight: 21,
    textAlign: "center",
  },
});
