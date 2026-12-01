import { useCallback, useRef } from "react";
import {
  Text,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";

import {
  ALGEBRAIC_NOTATION_QUESTIONS,
  type AlgebraicNotationResult,
  getQuestionDescription,
  isCorrectAnswer,
} from "@blindfold-chess/features/algebraic-notation";
import { useAlgebraicNotationSession } from "@blindfold-chess/features/algebraic-notation/client";

import { BottomBar, Button, ProgressBar, Screen } from "../../../../components";
import {
  AnswerFeedback,
  AnswerOptions,
  MoveBoard,
} from "../../../../features/algebraic-notation/components";
import { useQuestionLocale } from "../../../../features/algebraic-notation/hooks";
import { serializeAnswers } from "../../../../features/algebraic-notation/lib/result-params";
import { useTheme, fontSize, spacing } from "../../../../theme";

/**
 * Share of the window's height the board may take, so the question, the
 * board with its replay link and both rows of choices fit above the footer
 * without scrolling.
 */
const BOARD_HEIGHT_SHARE = 0.32;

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
  const { width, height } = useWindowDimensions();
  const boardMaxSize = Math.min(width, height * BOARD_HEIGHT_SHARE);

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

  const handleSelect = (option: string) => {
    if (answered) return;
    Haptics.notificationAsync(
      isCorrectAnswer(question, option)
        ? Haptics.NotificationFeedbackType.Success
        : Haptics.NotificationFeedbackType.Error,
    );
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
    <Screen edges={["left", "right"]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        onContentSizeChange={handleContentSizeChange}
      >
        <ProgressBar current={currentIndex + 1} total={total} />

        <Text style={[styles.description, { color: colors.mutedForeground }]}>
          {getQuestionDescription(question, locale)}
        </Text>

        <MoveBoard
          key={question.id}
          fenBefore={question.fenBefore}
          fenAfter={question.fenAfter}
          move={question.move}
          maxSize={boardMaxSize}
        />

        <AnswerOptions
          question={question}
          selectedAnswer={selectedAnswer}
          answered={answered}
          onSelect={handleSelect}
          compact
        />

        {answered && (
          <AnswerFeedback question={question} selectedAnswer={selectedAnswer} />
        )}
      </ScrollView>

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
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Tighter than the web's `gap-6`, so the question fits above the footer.
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  // `text-lg text-muted-foreground`.
  description: {
    fontSize: fontSize.lg,
    lineHeight: 26,
  },
});
