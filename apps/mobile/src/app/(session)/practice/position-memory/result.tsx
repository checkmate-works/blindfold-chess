import { Linking } from "react-native";
import { useTranslation } from "react-i18next";
import type { Href } from "expo-router";
import { useLocalSearchParams, useRouter } from "expo-router";

import { fenToLichessUrl } from "@blindfold-chess/features/chess-core/fen";

import {
  Button,
  PracticeResultScreen,
  type ResultExits,
} from "../../../../components";
import { ExamVerdictCard } from "../../../../features/dojo/ExamVerdictCard";
import {
  examProblemOf,
  examRankOf,
} from "@blindfold-chess/features/dojo-journey";
import { ProblemRecreationSections } from "../../../../features/fen/components";
import {
  FeaturedProblemResult,
  useBackToFeaturedList,
} from "../../../../features/position-memory/FeaturedProblemResult";
import { useReturnToGame } from "../../../../navigation/use-return-to-game";
import {
  parseFenResultParams,
  FROM_GUIDE,
  gamePositionCheckSessionParams,
  guideProblemSessionParams,
  parseFenSessionParams,
  type FenResultParams,
} from "../../../../features/fen/lib/route-params";

/**
 * Position memory's result. A run is one problem (see the session), so the
 * result is that problem as the web shows it between problems: the
 * accuracy, the recreation progress, then the answer and the player's
 * board. "Analyze the answer on Lichess" sits under the answer's board and
 * says which position it opens: the player's board is often no legal
 * position (a king left out) and has nothing to analyse. A dojo
 * exam run (`exam` param) leads with the verdict on its one problem — the
 * recreated position is the answer graded — and "Play again" returns to the
 * exam rather than the practice setup. A guide's problem (`from=guide`,
 * opened from a guide's link card over the guide) leads back to the guide,
 * and its "Play again" replays the same problem in place. An AI game's
 * position check (`from=game`, opened over the game) leads back to the game
 * the same way, the × included, and replays the check in place. A featured
 * problem (`id`) ends as a puzzle does: the run recorded for a signed-in
 * player, the like, then Try Again onto the problem's page and Back to List.
 */
export default function PositionMemoryResult() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<
    FenResultParams & {
      exam?: string;
      from?: string;
      problems?: string;
      seconds?: string;
      start?: string;
      id?: string;
    }
  >();
  const backToGame = useReturnToGame({ from: params.from });
  const backToFeaturedList = useBackToFeaturedList();
  const result = parseFenResultParams(params);
  const exam = examRankOf(params.exam);
  const problem = examProblemOf(params.exam, "position_memory");
  const entry = result.results[0];
  // A skipped problem has no recreation; the empty answer grades as a fail.
  const recreatedFen = entry?.recreatedFen ?? "";
  const guideProblems = !exam && params.from === FROM_GUIDE && params.problems;
  const featuredId = !exam && !params.from && params.id ? params.id : null;
  const gameProblem =
    !exam && backToGame
      ? parseFenSessionParams({ problems: params.problems }).fens[0]
      : undefined;
  const exits: ResultExits = exam
    ? { kind: "exam" }
    : backToGame && gameProblem
      ? {
          kind: "game",
          onBackToGame: backToGame,
          onPlayAgain: () =>
            router.replace({
              pathname: "/practice/position-memory/session",
              params: gamePositionCheckSessionParams({
                fen: gameProblem,
                startFen: params.start,
              }),
            }),
        }
      : guideProblems
        ? {
            kind: "guide",
            onPlayAgain: () =>
              router.replace({
                pathname: "/practice/position-memory/session",
                params: guideProblemSessionParams(
                  parseFenSessionParams({ problems: guideProblems }).fens,
                  params.seconds,
                ),
              }),
          }
        : featuredId
          ? { kind: "featuredProblem", onBackToList: backToFeaturedList }
          : { kind: "menu" };

  return (
    <PracticeResultScreen
      setupHref={
        exam ? (`/dojo/exams/${exam}` as Href) : "/practice/position-memory"
      }
      exits={exits}
    >
      {exam && problem && (
        <ExamVerdictCard
          exam={exam}
          kind="position_memory"
          problem={problem}
          answer={{ fen: recreatedFen }}
        />
      )}
      {entry && (
        <ProblemRecreationSections
          accuracy={entry.accuracy}
          counts={entry.skipped ? null : entry}
          originalFen={entry.fen}
          recreatedFen={entry.recreatedFen}
          flipped={entry.isBlackToMove}
          belowOriginal={
            <Button
              title={t("positionMemory.result.analyzeAnswerOnLichess")}
              icon="open-outline"
              onPress={() => void Linking.openURL(fenToLichessUrl(entry.fen))}
              variant="secondary"
              fullWidth
              testID="analyze-on-lichess"
            />
          }
        />
      )}
      {featuredId && (
        <FeaturedProblemResult
          id={featuredId}
          correctCount={result.correct}
          mistakes={result.incorrect + result.missing + result.extra}
        />
      )}
    </PracticeResultScreen>
  );
}
