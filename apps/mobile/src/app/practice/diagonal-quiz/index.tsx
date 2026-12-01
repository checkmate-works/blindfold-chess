import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { HowToPlaySection, PracticeSetupScreen } from "../../../components";
import { ChallengeRulesNote } from "../../../features/challenge/ChallengeRulesNote";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import {
  DIAGONAL_QUIZ_HELP_VISUALS,
  HowToPlayDemo,
} from "../../../features/diagonal-quiz/components";

/**
 * Diagonal quiz: how to play, the learn article on diagonals and the
 * sign-in row, then the challenge (fixed rules, so no game settings) or
 * untimed training. The web page lists no articles, but the diagonals
 * article is the drill's subject, so the app links it; the ? in the header
 * keeps the web tutorial's two pages on what a diagonal and an
 * anti-diagonal are. It is the one setup whose help points at its
 * Training and Challenge buttons with the spotlight (`spotlightHelp`).
 */
export default function DiagonalQuizSetup() {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <PracticeSetupScreen
      isLoaded
      onStart={() => router.push("/practice/diagonal-quiz/session")}
      onStartTraining={() => router.push("/practice/diagonal-quiz/training")}
      helpVisuals={DIAGONAL_QUIZ_HELP_VISUALS}
      spotlightHelp
    >
      <HowToPlaySection
        title={t("moduleHelp.diagonalQuiz.howToPlay.title")}
        description={t("moduleHelp.diagonalQuiz.howToPlay.body")}
      >
        <HowToPlayDemo />
      </HowToPlaySection>
      <PracticeArticlesSection menuType="diagonal_quiz" placement="setup" />
      <ChallengeRulesNote />
    </PracticeSetupScreen>
  );
}
