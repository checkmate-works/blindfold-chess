import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { HowToPlaySection, PracticeSetupScreen } from "../../../components";
import { ChallengeRulesNote } from "../../../features/challenge/ChallengeRulesNote";
import { RelatedArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import {
  HowToPlayBoard,
  SettingsForm,
} from "../../../features/coordinate-quiz/components";
import { useQuizSettings } from "../../../features/coordinate-quiz/hooks";
import {
  BOARD_ORIENTATIONS,
  type QuizSettings,
} from "../../../features/coordinate-quiz/lib/types";
import { useSettingParam } from "../../../lib/use-setting-param";

/**
 * The two coordinate articles of the web's three "Related Articles" cards.
 * Its third, algebraic notation, has a practice of its own that lists it;
 * leaving it out keeps the setup on one screen above its footer.
 */
const RELATED_ARTICLES = ["coordinate-confusion", "anchor-squares"] as const;

export default function CoordinateQuizSetup() {
  const router = useRouter();
  const { t } = useTranslation();
  const { settings, isLoaded, updateSettings } = useQuizSettings();
  // My Records' Take the Challenge opens on the orientation it shows.
  useSettingParam("orientation", BOARD_ORIENTATIONS, isLoaded, (orientation) =>
    updateSettings({ orientation }),
  );

  const handleStartQuiz = () => {
    router.push({
      pathname: "/practice/coordinate-quiz/session",
      params: { orientation: settings.orientation },
    });
  };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded}
      onStart={handleStartQuiz}
      onStartTraining={() =>
        router.push({
          pathname: "/practice/coordinate-quiz/training",
          params: { orientation: settings.orientation },
        })
      }
    >
      <HowToPlaySection
        title={t("moduleHelp.coordinateQuiz.howToPlay.title")}
        description={t("moduleHelp.coordinateQuiz.howToPlay.body")}
      >
        <HowToPlayBoard />
      </HowToPlaySection>
      <SettingsForm
        settings={settings}
        onUpdateSetting={(key, value) =>
          updateSettings({ [key]: value } as Partial<QuizSettings>)
        }
      />
      <RelatedArticlesSection slugs={RELATED_ARTICLES} />
      <ChallengeRulesNote />
    </PracticeSetupScreen>
  );
}
