import { useTranslation } from "react-i18next";

import { ListSection, SelectRow, StepperRow } from "../../components";
import {
  DISPLAY_MODE_OPTIONS,
  parseDisplayMode,
} from "@blindfold-chess/features/position-memory";
import { MEMORIZE_TIME_OPTIONS, type PositionMemorySettings } from "./settings";

/**
 * The web's position-memory start form as one grouped panel: the display
 * mode (memorise from the board or from the piece list as text) and the
 * memorization time. Every page that starts a position-memory run on a
 * position of its own (a featured problem's, a puzzle's) draws it above its
 * Start, so the two settings read and are kept the same wherever a run
 * begins; the values live in `usePositionMemorySettings`, which the caller
 * owns and passes in.
 */
export function MemorizeSettingsSection({
  settings,
  updateSettings,
}: {
  settings: PositionMemorySettings;
  updateSettings: (patch: Partial<PositionMemorySettings>) => void;
}) {
  const { t } = useTranslation();
  return (
    <ListSection>
      <SelectRow
        label={t("positionMemory.setup.displayMode")}
        options={DISPLAY_MODE_OPTIONS}
        value={parseDisplayMode(settings.displayMode)}
        onChange={(displayMode) => updateSettings({ displayMode })}
        formatOption={(mode) =>
          mode === "text"
            ? t("positionMemory.setup.displayModeText")
            : t("positionMemory.setup.displayModeBoard")
        }
        optionTestID="display-mode-option"
        testID="display-mode"
      />
      <StepperRow
        label={t("positionMemory.setup.memorizeTime")}
        options={MEMORIZE_TIME_OPTIONS}
        value={settings.memorizeSeconds}
        onChange={(memorizeSeconds) => updateSettings({ memorizeSeconds })}
        formatValue={(s) => t("positionMemory.setup.seconds", { count: s })}
        testID="memorize-time"
      />
    </ListSection>
  );
}
