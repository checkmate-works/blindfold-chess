import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  ROUTE_PLANNER_CHALLENGE_PIECES,
  type RoutePlannerChallengePiece,
} from "@blindfold-chess/features/route-planner";

import { HowToPlaySection, PracticeSetupScreen } from "../../../components";
import { ChallengeRulesNote } from "../../../features/challenge/ChallengeRulesNote";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import {
  HowToPlayDemo,
  ROUTE_PLANNER_HELP_VISUALS,
  SettingsForm,
} from "../../../features/route-planner/components";
import { useRoutePlannerSettings } from "../../../features/route-planner/hooks";
import { useSettingParam } from "../../../lib/use-setting-param";

const ROUTE_PLANNER_CHALLENGE_PIECE_NAMES = Object.keys(
  ROUTE_PLANNER_CHALLENGE_PIECES,
) as RoutePlannerChallengePiece[];

/**
 * Route planner: how to play, the piece to route, the movement article of
 * that piece (the result shows the same one) and the sign-in row, then the
 * challenge or untimed training.
 */
export default function RoutePlannerSetup() {
  const router = useRouter();
  const { t } = useTranslation();
  const { settings, isLoaded, updateSettings } = useRoutePlannerSettings();
  // A rank requirement ("Route planner (Bishop)") opens on the piece it names.
  useSettingParam(
    "piece",
    ROUTE_PLANNER_CHALLENGE_PIECE_NAMES,
    isLoaded,
    (selectedPiece) => updateSettings({ selectedPiece }),
  );
  const params = { piece: settings.selectedPiece };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded}
      onStart={() =>
        router.push({ pathname: "/practice/route-planner/session", params })
      }
      onStartTraining={() =>
        router.push({ pathname: "/practice/route-planner/training", params })
      }
      helpVisuals={ROUTE_PLANNER_HELP_VISUALS}
    >
      <HowToPlaySection
        title={t("moduleHelp.routePlanner.howToPlay.title")}
        description={t("moduleHelp.routePlanner.howToPlay.body")}
      >
        <HowToPlayDemo />
      </HowToPlaySection>
      <SettingsForm
        selectedPiece={settings.selectedPiece}
        onChange={(selectedPiece) => updateSettings({ selectedPiece })}
      />
      <PracticeArticlesSection
        menuType="route_planner"
        variant={settings.selectedPiece}
        placement="setup"
      />
      <ChallengeRulesNote
        module="route_planner"
        boardKey={settings.selectedPiece}
      />
    </PracticeSetupScreen>
  );
}
