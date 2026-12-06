import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { Side } from "@blindfold-chess/types";
import { formatSkillLevelElo } from "@blindfold-chess/features/ai-game";

import {
  InfoButton,
  ListSection,
  SectionTitle,
  StepperRow,
} from "../../../components";
import { spacing } from "../../../theme";
import type { SkillLevel } from "../lib/types";
import { ColorSwitch } from "./ColorSwitch";
import { EloHelpSheet } from "./EloHelpSheet";

type SettingsFormProps = {
  playerColor: Side;
  skillLevel: SkillLevel;
  onUpdatePlayerColor: (color: Side) => void;
  onUpdateSkillLevel: (level: SkillLevel) => void;
};

const SKILL_LEVELS: readonly SkillLevel[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
];

/**
 * The player's colour and the engine's strength. A level is shown with the
 * rating it is limited to ("Level 5 (1720 ELO)"), as on the web, since the
 * number alone says little about how strong it plays.
 *
 * The "?" beside the opponent heading opens `EloHelpSheet`: the ladder
 * starts at 1320, which reads as a mistake to anyone measuring it against
 * a Chess.com or Lichess rating, so the sheet says what scale it is on.
 */
export function SettingsForm({
  playerColor,
  skillLevel,
  onUpdatePlayerColor,
  onUpdateSkillLevel,
}: SettingsFormProps) {
  const { t } = useTranslation();
  const [eloHelpOpen, setEloHelpOpen] = useState(false);

  return (
    <View style={styles.sections}>
      <View>
        <SectionTitle style={styles.title}>
          {t("aiGame.setup.playerColor")}
        </SectionTitle>
        <ColorSwitch value={playerColor} onChange={onUpdatePlayerColor} />
      </View>
      <View>
        <View style={styles.headingRow}>
          <SectionTitle>{t("aiGame.setup.opponent")}</SectionTitle>
          <InfoButton
            accessibilityLabel={t("aiGame.eloHelp.open")}
            onPress={() => setEloHelpOpen(true)}
            testID="ai-game-elo-help"
          />
        </View>
        <ListSection>
          <StepperRow
            label={t("aiGame.setup.skillLevel")}
            options={SKILL_LEVELS}
            value={skillLevel}
            onChange={onUpdateSkillLevel}
            formatValue={(level) =>
              t("aiGame.setup.levelWithEloShort", {
                level,
                elo: formatSkillLevelElo(level),
              })
            }
            formatSpokenValue={(level) =>
              t("aiGame.setup.levelWithElo", {
                level,
                elo: formatSkillLevelElo(level),
              })
            }
          />
        </ListSection>
      </View>
      <EloHelpSheet
        visible={eloHelpOpen}
        onClose={() => setEloHelpOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sections: {
    gap: spacing.lg,
  },
  title: {
    marginBottom: 12,
  },
  // `ListSection`'s heading spacing, with the "?" beside the title.
  headingRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
});
