import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import { HowToPlaySection, PracticeSetupScreen } from "../../../components";
import { HowToPlayDemo } from "../../../features/algebraic-notation/components";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";

/**
 * Algebraic notation's setup: how to play over the session's first
 * question as a demo, then the article it builds on, with Start in the
 * footer. The question set is fixed and untimed, so there is nothing to
 * set and no sign-in row (nothing is recorded).
 *
 * The web's setup is one line of description with no demo. On its own
 * that line did not say what a question looks like, unlike every other
 * module's setup, so this one takes the challenge modules' how-to-play
 * section. The web has no how-to-play text for this module, so the text is
 * the app's own (`algebraicNotation.setup`, not the generated `moduleHelp`).
 */
export default function AlgebraicNotationSetup() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <PracticeSetupScreen
      isLoaded
      onStart={() => router.push("/practice/algebraic-notation/session")}
    >
      <HowToPlaySection
        title={t("algebraicNotation.setup.howToPlayTitle")}
        description={t("algebraicNotation.setup.howToPlay")}
      >
        <HowToPlayDemo />
      </HowToPlaySection>
      <PracticeArticlesSection
        menuType="algebraic_notation"
        placement="setup"
      />
    </PracticeSetupScreen>
  );
}
