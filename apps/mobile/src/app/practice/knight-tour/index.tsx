import { useRouter } from "expo-router";
import { resolveStartingSquare } from "@blindfold-chess/features/knight-tour";

import { PracticeSetupScreen } from "../../../components";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import {
  KNIGHT_TOUR_HELP_VISUALS,
  SettingsForm,
} from "../../../features/knight-tour/components";
import { useKnightTourSettings } from "../../../features/knight-tour/hooks";

/**
 * Knight's tour, a free-play module: the web's settings (starting square,
 * blindfold mode) and its two related articles, then one Start. No
 * how-to-play section, sign-in row or training button: the web's free-play
 * page has none of them, and the "?" in the header holds its overview and
 * tutorial, each over a tour replayed on the run's board.
 */
export default function KnightTourSetup() {
  const router = useRouter();
  const { settings, isLoaded, updateSettings } = useKnightTourSettings();

  const handleStart = () => {
    router.push({
      pathname: "/practice/knight-tour/session",
      params: {
        startingSquare: resolveStartingSquare(settings.startingSquare),
        blindfold: settings.blindfoldMode ? "1" : "0",
      },
    });
  };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded}
      onStart={handleStart}
      helpVisuals={KNIGHT_TOUR_HELP_VISUALS}
    >
      <SettingsForm settings={settings} onUpdate={updateSettings} />
      <PracticeArticlesSection menuType="knight_tour" placement="setup" />
    </PracticeSetupScreen>
  );
}
