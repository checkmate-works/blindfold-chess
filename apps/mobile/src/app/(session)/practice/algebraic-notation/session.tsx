import { useCallback, useRef } from "react";
import { Text, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import {
  ALGEBRAIC_NOTATION_QUESTIONS,
  type AlgebraicNotationResult,
  getQuestionDescription,
  isCorrectAnswer,
} from "@blindfold-chess/features/algebraic-notation";
import { useAlgebraicNotationSession } from "@blindfold-chess/features/algebraic-notation/client";

import {
  BottomBar,
  Button,
  ProgressBar,
  SessionPanes,
  SessionScreen,
} from "../../../../components";
import {
  AnswerFeedback,
  AnswerOptions,
  MoveBoard,
  MoveReplayLink,
} from "../../../../features/algebraic-notation/components";
import {
  useMovePlayback,
  useQuestionLocale,
} from "../../../../features/algebraic-notation/hooks";
import { serializeAnswers } from "../../../../features/algebraic-notation/lib/result-params";
import { answerHaptics } from "../../../../lib/haptics";
import { useTheme, fontSize, spacing } from "../../../../theme";

/**
 * The web's free-play session under the module's header (the × asks before
 * leaving): the progress bar, the question, the board (the move played
 * when the player presses its play button, `MoveBoard`) and the choices in
 * two columns, as the setup's demo shows them, with Next pinned in the
 * footer.
 *
 * The web stacks full-width choices and puts the verdict, the explanation
 * and Next under them. On a phone that ran past the screen, so a tap only
 * recoloured the choice and nothing said that there was more below. Here
 * the board is capped and the choices take two rows, so the question fits
 * on one screen; Next waits in the footer, greyed until the answer; and an
 * answer scrolls the body down to the verdict and the explanation that
 * appear under the choices.
 *
 * Untimed, so it does not use `PracticeSessionScreen` (whose frame is the
 * countdown, the clock and the running score). The body returns to the
 * top for each new question, as the web realigns its panel.
 *
 * The parts are handed to `SessionPanes`: on a tablet on its side the
 * board stands alone on the left, and the progress, the question, the
 * replay link, the choices and the verdict scroll beside it over Next.
 * The side margins are therefore each part's own and not the column's,
 * whose style is not applied there.
 */
export default function AlgebraicNotationSession() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const locale = useQuestionLocale();
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Set by an answer, consumed once the feedback has laid out and grown the
  // body: scrolling at the tap itself would run before it exists.
  const revealPending = useRef(false);
  // Each pick in order, for the result's problem details: `onComplete`
  // carries only the totals.
  const answers = useRef<{ questionId: number; selected: string }[]>([]);

  const handleComplete = useCallback(
    ({ score, total }: AlgebraicNotationResult) => {
      router.replace({
        pathname: "/practice/algebraic-notation/result",
        params: {
          score: score.toString(),
          total: total.toString(),
          data: serializeAnswers(answers.current),
        },
      });
    },
    [router],
  );

  const {
    question,
    currentIndex,
    total,
    selectedAnswer,
    answered,
    isLastQuestion,
    selectOption,
    next,
  } = useAlgebraicNotationSession({
    questions: ALGEBRAIC_NOTATION_QUESTIONS,
    onComplete: handleComplete,
  });

  // Kept here rather than in the board: the replay link is drawn apart
  // from it, and a turned window draws the board anew.
  const playback = useMovePlayback(question.id);

  const handleSelect = (option: string) => {
    if (answered) return;
    answerHaptics(isCorrectAnswer(question, option));
    revealPending.current = true;
    answers.current.push({ questionId: question.id, selected: option });
    selectOption(option);
  };

  const handleContentSizeChange = () => {
    if (!revealPending.current) return;
    revealPending.current = false;
    scrollRef.current?.scrollToEnd({ animated: true });
  };

  const handleNext = () => {
    next();
    if (!isLastQuestion) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  };

  return (
    <SessionScreen edges={["left", "right"]}>
      <SessionPanes
        scroll={{
          ref: scrollRef,
          onContentSizeChange: handleContentSizeChange,
        }}
        style={styles.content}
        boardStyle={styles.board}
        lead={
          <View style={styles.lead}>
            <ProgressBar current={currentIndex + 1} total={total} />

            <Text
              style={[styles.description, { color: colors.mutedForeground }]}
            >
              {getQuestionDescription(question, locale)}
            </Text>
          </View>
        }
        board={
          <MoveBoard
            fenBefore={question.fenBefore}
            fenAfter={question.fenAfter}
            move={question.move}
            phase={playback.phase}
            onPlay={playback.play}
          />
        }
        footer={
          <BottomBar>
            <Button
              title={
                isLastQuestion
                  ? t("algebraicNotation.session.complete")
                  : t("algebraicNotation.session.next")
              }
              onPress={handleNext}
              disabled={!answered}
              size="lg"
              fullWidth
              testID="algebraic-notation-next"
            />
          </BottomBar>
        }
      >
        <View style={styles.answer}>
          <MoveReplayLink phase={playback.phase} onPlay={playback.play} />

          <AnswerOptions
            question={question}
            selectedAnswer={selectedAnswer}
            answered={answered}
            onSelect={handleSelect}
            compact
          />

          {answered && (
            <AnswerFeedback
              question={question}
              selectedAnswer={selectedAnswer}
            />
          )}
        </View>
      </SessionPanes>
    </SessionScreen>
  );
}

/**
 * The column's rhythm: `spacing.lg` around it and `spacing.md` between its
 * rows, tighter than the web's `gap-6` so the question fits above the
 * footer; the replay link sits `spacing.sm` under the board.
 */
const styles = StyleSheet.create({
  content: {
    paddingVertical: spacing.lg,
  },
  lead: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  // `text-lg text-muted-foreground`.
  description: {
    fontSize: fontSize.lg,
    lineHeight: 26,
  },
  board: {
    marginTop: spacing.md,
  },
  answer: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
});
