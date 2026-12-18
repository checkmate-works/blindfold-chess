import { useState } from "react";
import { View, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import { BOARD_THEMES } from "@blindfold-chess/types";
import {
  BUTTON_INPUT_PIECE_LABELS,
  type MoveInputMode,
} from "@blindfold-chess/features/game-preferences";

import { ListRow, ListSection, SelectRow, SwitchRow } from "../../components";
import { useGamePreferences } from "../../lib/game-preferences";
import { spacing } from "../../theme";
import { BoardPreview } from "../ai-game/components/BoardPreview";
import { MOBILE_MOVE_INPUT_MODES } from "./mobile-move-input-modes";
import { perGameSettingRows } from "./per-game-setting-rows";
import { VoicePracticeSheet } from "../voice-input/VoicePracticeSheet";
import { useVoiceInputSettings } from "../voice-input/settings";
import { useVoiceAvailability } from "../voice-input/voice-availability";

/**
 * The board-preferences block of the settings tab: everything the mobile
 * boards and move input currently honour: the per-game rows first (the
 * values a new AI game starts from), then what is only ever global. Each
 * option list reads its labels from `settings.board.*`; the keys built from a
 * value are listed beside each field so a grep for the full key finds them.
 *
 * The section opens with the same board preview the AI game's setup screen
 * shows, drawn under every preference below it (theme, coordinates, which
 * pieces are shown and in which colours and shapes), so a choice made in a
 * row's sheet shows its effect as soon as the sheet closes instead of only
 * in the next game. It is seen from White, the side the global preferences
 * have no say in, and is left out when the board is never shown: there is
 * nothing to draw.
 */
export function BoardPreferencesSection() {
  const { t } = useTranslation();
  const { preferences, updatePreferences, resetPreferences } =
    useGamePreferences();
  const { settings: voiceSettings, updateSettings: updateVoiceSettings } =
    useVoiceInputSettings();
  const [practice, setPractice] = useState(false);
  const voiceAvailability = useVoiceAvailability();

  return (
    <View style={styles.section}>
      <VoicePracticeSheet
        visible={practice}
        onClose={() => setPractice(false)}
      />
      <ListSection title={t("settings.board.title")}>
        {preferences.boardVisibility !== "never" && (
          <BoardPreview
            key="preview"
            preferences={preferences}
            playerColor="white"
          />
        )}
        {perGameSettingRows({
          t,
          preferences,
          onChange: updatePreferences,
        })}
        <SwitchRow
          label={t("settings.board.showCoordinates")}
          value={preferences.showCoordinates}
          onChange={(showCoordinates) => updatePreferences({ showCoordinates })}
        />
        {/* settings.board.boardThemes.{monotone,lichess,chesscom} */}
        <SelectRow
          label={t("settings.board.boardTheme")}
          options={BOARD_THEMES}
          value={preferences.boardTheme}
          onChange={(boardTheme) => updatePreferences({ boardTheme })}
          formatOption={(v) => t(`settings.board.boardThemes.${v}`)}
        />
        {/* settings.board.moveInputModes.button */}
        <SelectRow<MoveInputMode>
          label={t("settings.board.moveInput")}
          options={MOBILE_MOVE_INPUT_MODES}
          value={preferences.moveInputMode}
          onChange={(moveInputMode) => updatePreferences({ moveInputMode })}
          formatOption={(v) => t(`settings.board.moveInputModes.${v}`)}
        />
        {/* settings.board.buttonLabels.{text,icon} */}
        <SelectRow
          label={t("settings.board.buttonLabelStyle")}
          options={BUTTON_INPUT_PIECE_LABELS}
          value={preferences.buttonInputPieceLabel}
          onChange={(buttonInputPieceLabel) =>
            updatePreferences({ buttonInputPieceLabel })
          }
          formatOption={(v) => t(`settings.board.buttonLabels.${v}`)}
        />
        {/* Only where the AI game's voice panel, which has the same two
            switches, can work: where voice is available, and where it was
            refused for a reason the player may fix (Siri or Dictation off),
            so the switches are there once it is fixed without a restart.
            A device that can never use it (no microphone, Android before
            13, no on-device recognition) has no use for them. */}
        {(voiceAvailability.kind === "available" ||
          (voiceAvailability.kind === "unavailable" &&
            voiceAvailability.retryable)) && (
          <>
            <SwitchRow
              label={t("voiceInput.autoSubmit")}
              description={t("voiceInput.autoSubmitDescription")}
              value={voiceSettings.autoSubmit}
              onChange={(autoSubmit) => updateVoiceSettings({ autoSubmit })}
            />
            <SwitchRow
              label={t("voiceInput.speakAiMoves")}
              description={t("voiceInput.speakAiMovesDescription")}
              value={voiceSettings.speakAiMoves}
              onChange={(speakAiMoves) => updateVoiceSettings({ speakAiMoves })}
            />
            <SwitchRow
              label={t("voiceInput.spokenGuidance")}
              description={t("voiceInput.spokenGuidanceDescription")}
              value={voiceSettings.spokenGuidance}
              onChange={(spokenGuidance) =>
                updateVoiceSettings({ spokenGuidance })
              }
            />
            <SwitchRow
              label={t("voiceInput.speakOwnMoves")}
              description={t("voiceInput.speakOwnMovesDescription")}
              value={voiceSettings.speakOwnMoves}
              onChange={(speakOwnMoves) =>
                updateVoiceSettings({ speakOwnMoves })
              }
            />
            {voiceAvailability.kind === "available" && (
              <ListRow
                title={t("voiceInput.practice")}
                onPress={() => setPractice(true)}
              />
            )}
          </>
        )}
      </ListSection>
      <ListSection>
        <ListRow
          title={t("settings.board.resetDefaults")}
          accessory="none"
          onPress={resetPreferences}
        />
      </ListSection>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.xs + 2,
  },
});
