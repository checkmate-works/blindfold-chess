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
import { useShakeUndoSettings } from "../ai-game/shake-undo/settings";
import { MOBILE_MOVE_INPUT_MODES } from "./mobile-move-input-modes";
import { perGameSettingRows } from "./per-game-setting-rows";
import { VoiceSettingsSections } from "../voice-input/VoiceSettingsSections";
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
 *
 * The board block ends with the shake-to-take-back switch. Like the spoken
 * move input's settings, it is a store of this device's own, so "Reset to
 * defaults" (which resets the shared game preferences) leaves it alone.
 */
export function BoardPreferencesSection() {
  const { t } = useTranslation();
  const { preferences, updatePreferences, resetPreferences } =
    useGamePreferences();
  const { settings: voiceSettings, updateSettings: updateVoiceSettings } =
    useVoiceInputSettings();
  const { settings: shakeUndoSettings, updateSettings: updateShakeUndo } =
    useShakeUndoSettings();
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
        <SwitchRow
          label={t("settings.board.shakeUndo")}
          description={t("settings.board.shakeUndoDescription")}
          value={shakeUndoSettings.enabled}
          onChange={(enabled) => updateShakeUndo({ enabled })}
        />
      </ListSection>
      {(voiceAvailability.kind === "available" ||
        (voiceAvailability.kind === "unavailable" &&
          voiceAvailability.retryable)) && (
        <VoiceSettingsSections
          settings={voiceSettings}
          onChange={updateVoiceSettings}
          onPractice={
            voiceAvailability.kind === "available"
              ? () => setPractice(true)
              : undefined
          }
        />
      )}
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
