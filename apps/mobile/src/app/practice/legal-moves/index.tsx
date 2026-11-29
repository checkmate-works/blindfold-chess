import { useRouter } from "expo-router";
import { LEGAL_MOVES_PIECE_SELECTIONS } from "@blindfold-chess/features/legal-moves";
import { useTranslation } from "react-i18next";

import { HowToPlaySection, PracticeSetupScreen } from "../../../components";
import { ChallengeRulesNote } from "../../../features/challenge/ChallengeRulesNote";
import { RelatedArticlesSection } from "../../../features/learn/RequiredKnowledgeSection";
import {
  HowToPlayDemo,
  SettingsForm,
} from "../../../features/legal-moves/components";
import { useLegalMovesSettings } from "../../../features/legal-moves/hooks";
import {
  RELATED_ARTICLE_PIECES,
  relatedArticlesFor,
} from "../../../features/legal-moves/lib/related-articles";
import { useSettingParam } from "../../../lib/use-setting-param";

/**
 * Legal moves: how to play, the piece to drill, the movement article of
 * that piece (the web lists all four; one or two keep the setup on one
 * screen) and the sign-in row, then the challenge or untimed training.
 */
export default function LegalMovesSetup() {
  const router = useRouter();
  const { t } = useTranslation();
  const { settings, isLoaded, updateSettings } = useLegalMovesSettings();
  // My Records' Take the Challenge opens on the piece it shows.
  useSettingParam("piece", LEGAL_MOVES_PIECE_SELECTIONS, isLoaded, (piece) =>
    updateSettings({ selectedPiece: piece }),
  );
  const params = { piece: settings.selectedPiece };

  return (
    <PracticeSetupScreen
      isLoaded={isLoaded}
      onStart={() =>
        router.push({ pathname: "/practice/legal-moves/session", params })
      }
      onStartTraining={() =>
        router.push({ pathname: "/practice/legal-moves/training", params })
      }
    >
      <HowToPlaySection
        title={t("moduleHelp.legalMoves.howToPlay.title")}
        description={t("moduleHelp.legalMoves.howToPlay.body")}
      >
        <HowToPlayDemo />
      </HowToPlaySection>
      <SettingsForm
        selectedPiece={settings.selectedPiece}
        onChange={(selectedPiece) => updateSettings({ selectedPiece })}
      />
      <RelatedArticlesSection
        slugs={relatedArticlesFor(settings.selectedPiece)}
        pieces={RELATED_ARTICLE_PIECES}
      />
      <ChallengeRulesNote />
    </PracticeSetupScreen>
  );
}
