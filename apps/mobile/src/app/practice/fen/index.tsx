import { useState } from "react";
import { useRouter } from "expo-router";
import { validateFenFormat } from "@blindfold-chess/features/chess-core/fen";
import { FEN_PROBLEMS } from "@blindfold-chess/features/fen-practice";

import { PracticeSetupScreen } from "../../../components";
import {
  FEN_HELP_VISUALS,
  FenProblemPicker,
} from "../../../features/fen/components";
import { useFenSettings } from "../../../features/fen/hooks";
import { serializeFenSessionParams } from "../../../features/fen/lib/route-params";
import { PracticeArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";

/**
 * FEN reconstruction, a free-play module: the one problem to play (a
 * built-in one, or a FEN of the player's own) and its "Required Knowledge"
 * article, then a single Start. A run is one problem, as position memory's
 * and a puzzle's are. No challenge, so no training button and no sign-in
 * row.
 */
export default function FenSetup() {
  const router = useRouter();
  const { settings, isLoaded, updateSettings } = useFenSettings();
  const [presetId, setPresetId] = useState(FEN_PROBLEMS[0]?.id ?? "");

  const customFen = settings.customFenInput.trim();
  const customFenInvalid = customFen !== "" && !validateFenFormat(customFen);
  const fen = settings.useCustomFen
    ? customFenInvalid
      ? ""
      : customFen
    : (FEN_PROBLEMS.find((p) => p.id === presetId)?.fen ?? "");

  const handleStart = () => {
    if (!fen) return;
    router.push({
      pathname: "/practice/fen/session",
      params: serializeFenSessionParams(fen),
    });
  };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded}
      onStart={handleStart}
      startDisabled={!fen}
      helpVisuals={FEN_HELP_VISUALS}
    >
      <FenProblemPicker
        settings={settings}
        onUpdate={updateSettings}
        presetId={presetId}
        onSelectPreset={setPresetId}
        customFenInvalid={customFenInvalid}
      />
      <PracticeArticlesSection menuType="fen" placement="setup" />
    </PracticeSetupScreen>
  );
}
